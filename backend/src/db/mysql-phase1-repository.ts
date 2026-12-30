import { Pool, PoolConnection, RowDataPacket } from 'mysql2/promise';
import { applyGain, computeAward, profileFromTotalExp } from '../exp';
import {
  evaluateAdaptiveDifficulty,
} from '../domain/adaptive-engine';
import {
  AdaptiveConfiguration,
  AdaptiveEvaluationRecord,
  DifficultyLevel,
  DomainAnswerSample,
  LevelCompletionDecision,
  LevelConfiguration,
  TierDefinition,
  UserCategorySkillState,
  UserMainPathProgress,
} from '../domain/model';
import {
  evaluateLevelCompletion,
  getTierForLevel,
} from '../domain/tier-config';

/**
 * MySQL InnoDB Transactional Repository untuk Phase 1 (ADR-004).
 *
 * Seluruh operasi mutasi yang menyentuh:
 *  - Level Progression (`user_main_progress`, `level_completion_records`)
 *  - Adaptive Difficulty (`user_skill_stats`, `adaptive_evaluation_logs`)
 *  - Existing EXP Ledger (`exp_events` dengan `UNIQUE(session_id, source)`)
 * dieksekusi dalam satu transaksi ACID InnoDB (`conn.beginTransaction()` / `conn.commit()`)
 * dan bersifat idempoten terhadap retry `sessionId`.
 */
export class MySqlPhase1Repository {
  constructor(private readonly pool: Pool) {}

  async getTiers(): Promise<TierDefinition[]> {
    const [rows] = await this.pool.query<RowDataPacket[]>(
      `SELECT tier_id AS tierId, code, name, start_level AS startLevel, end_level AS endLevel,
              default_difficulty AS defaultDifficulty, description
       FROM tiers ORDER BY tier_id ASC`,
    );
    return rows as unknown as TierDefinition[];
  }

  async getLevelConfig(levelId: number): Promise<LevelConfiguration | null> {
    const [rows] = await this.pool.execute<RowDataPacket[]>(
      'SELECT * FROM levels WHERE level_id = ? LIMIT 1',
      [levelId],
    );
    if (rows.length === 0) return null;
    const r = rows[0];
    return {
      levelId: Number(r.level_id),
      tierId: Number(r.tier_id),
      title: String(r.title),
      questionCount: Number(r.question_count),
      categoryWeights: JSON.parse(String(r.category_weights_json)),
      minPassAccuracyPct: Number(r.min_pass_accuracy_pct),
      minValidAnswers: Number(r.min_valid_answers),
      minDifficulty: r.min_difficulty as DifficultyLevel,
      maxDifficulty: r.max_difficulty as DifficultyLevel,
      isBossLevel: Number(r.is_boss_level) === 1,
      timeLimitSeconds: r.time_limit_seconds != null ? Number(r.time_limit_seconds) : null,
      configVersion: String(r.config_version),
    };
  }

  async getActiveAdaptiveConfig(): Promise<AdaptiveConfiguration> {
    const [rows] = await this.pool.query<RowDataPacket[]>(
      'SELECT * FROM adaptive_configurations WHERE is_active = 1 ORDER BY created_at DESC LIMIT 1',
    );
    const r = rows[0];
    return {
      configVersion: String(r.config_version),
      minValidAnswers: Number(r.min_valid_answers),
      windowSize: Number(r.window_size),
      promoteThresholdPct: Number(r.promote_threshold_pct),
      remedialThresholdPct: Number(r.remedial_threshold_pct),
      maxStepPerEvaluation: 1,
      cooldownAnswersAfterChange: Number(r.cooldown_answers),
      enableRemedialAction: Number(r.enable_remedial) === 1,
    };
  }

  async ensureUserAndMainProgress(userId: string, conn?: PoolConnection): Promise<UserMainPathProgress> {
    const executor = conn ?? this.pool;
    await executor.execute(
      `INSERT IGNORE INTO users (id, stage, onboarding_step) VALUES (?, 'SD', 'AGE')`,
      [userId],
    );
    await executor.execute(
      `INSERT IGNORE INTO user_main_progress (user_id, current_level, highest_unlocked_level, current_tier_id, completed_levels_count)
       VALUES (?, 1, 1, 1, 0)`,
      [userId],
    );

    const [pRows] = await executor.execute<RowDataPacket[]>(
      'SELECT * FROM user_main_progress WHERE user_id = ? LIMIT 1',
      [userId],
    );
    const [cRows] = await executor.execute<RowDataPacket[]>(
      'SELECT DISTINCT level_id FROM level_completion_records WHERE user_id = ? AND passed = 1 ORDER BY level_id ASC',
      [userId],
    );
    const p = pRows[0];
    return {
      userId,
      currentLevel: Number(p.current_level),
      highestUnlockedLevel: Number(p.highest_unlocked_level),
      completedLevels: cRows.map((c) => Number(c.level_id)),
      currentTierId: Number(p.current_tier_id),
      updatedAt: new Date(p.updated_at).toISOString(),
    };
  }

  async getUserSkillState(userId: string, category: string, conn?: PoolConnection): Promise<UserCategorySkillState> {
    const executor = conn ?? this.pool;
    const [rows] = await executor.execute<RowDataPacket[]>(
      'SELECT * FROM user_skill_stats WHERE user_id = ? AND category = ? LIMIT 1',
      [userId, category],
    );
    if (rows.length === 0) {
      return {
        userId,
        category,
        currentDifficulty: 'D1',
        totalValidAnswers: 0,
        totalCorrectAnswers: 0,
        answersSinceLastChange: 0,
        lastEvaluatedAt: null,
        lastConfigVersion: null,
      };
    }
    const r = rows[0];
    return {
      userId,
      category,
      currentDifficulty: r.current_difficulty as DifficultyLevel,
      totalValidAnswers: Number(r.total_valid_answers),
      totalCorrectAnswers: Number(r.total_correct_answers),
      answersSinceLastChange: Number(r.answers_since_last_change),
      lastEvaluatedAt: r.last_evaluated_at ? String(r.last_evaluated_at) : null,
      lastConfigVersion: r.last_config_version ? String(r.last_config_version) : null,
    };
  }

  /**
   * Mencatat hasil evaluasi Level, Adaptive Difficulty D1-D4, dan Reward EXP Ledger
   * dalam satu transaksi MySQL InnoDB yang aman terhadap retry (`sessionId`).
   */
  async recordLevelAttemptTransaction(params: {
    sessionId: string;
    userId: string;
    levelId: number;
    answers: Array<DomainAnswerSample & { promptText: string; userAnswer: string; correctAnswer: string; explanation?: string }>;
    nowIso?: string;
  }): Promise<{
    levelProgression: LevelCompletionDecision;
    adaptiveEvaluations: AdaptiveEvaluationRecord[];
    gainedExp: number;
    totalExp: number;
    profileLevel: number;
  }> {
    const nowIso = params.nowIso ?? new Date().toISOString();
    const levelConfig = await this.getLevelConfig(params.levelId);
    if (!levelConfig) {
      throw new Error(`Konfigurasi Level ${params.levelId} tidak ditemukan di MySQL.`);
    }
    const adaptiveCfg = await this.getActiveAdaptiveConfig();

    const conn = await this.pool.getConnection();
    try {
      await conn.beginTransaction();

      const currentProgress = await this.ensureUserAndMainProgress(params.userId, conn);

      // Cek apakah session sudah pernah dicatat sebelumnya (idempotency guard dengan row lock)
      const [existingSes] = await conn.execute<RowDataPacket[]>(
        'SELECT result_json FROM curriculum_sessions WHERE session_id = ? AND submitted_at IS NOT NULL LIMIT 1 FOR UPDATE',
        [params.sessionId],
      );
      if (existingSes.length > 0 && existingSes[0].result_json) {
        await conn.commit();
        return JSON.parse(String(existingSes[0].result_json));
      }

      await conn.execute(
        `INSERT IGNORE INTO curriculum_sessions (
           session_id, user_id, mode, level_id, seed, difficulty_snapshot_json,
           level_config_snapshot_json, question_count, created_at
         ) VALUES (?, ?, 'MAIN_LEVEL', ?, ?, '{}', ?, ?, ?)`,
        [
          params.sessionId,
          params.userId,
          params.levelId,
          `mysql-${params.sessionId}`,
          JSON.stringify(levelConfig),
          params.answers.length,
          nowIso,
        ],
      );

      for (const a of params.answers) {
        await conn.execute(
          `INSERT IGNORE INTO curriculum_answers (
             session_id, user_id, question_id, category, difficulty, prompt_text,
             user_answer, correct_answer, validity, is_correct, response_time_ms, explanation, answered_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            params.sessionId,
            params.userId,
            a.questionId,
            a.category,
            a.difficulty,
            a.promptText,
            a.userAnswer,
            a.correctAnswer,
            a.validity,
            a.isCorrect ? 1 : 0,
            a.responseTimeMs ?? null,
            a.explanation ?? null,
            nowIso,
          ],
        );
      }

      // 1. Adaptive Engine per kategori (urutkan kategori untuk mencegah lock-order deadlock)
      const categories = Array.from(new Set(params.answers.map((a) => a.category))).sort();
      const adaptiveEvaluations: AdaptiveEvaluationRecord[] = [];

      for (const cat of categories) {
        const [statRows] = await conn.execute<RowDataPacket[]>(
          'SELECT * FROM user_skill_stats WHERE user_id = ? AND category = ? FOR UPDATE',
          [params.userId, cat],
        );
        const prevRow = statRows[0];

        const [histRows] = await conn.execute<RowDataPacket[]>(
          `SELECT question_id AS questionId, category, difficulty, is_correct AS isCorrect, validity
           FROM curriculum_answers
           WHERE user_id = ? AND category = ? AND validity = 'VALID'
           ORDER BY id DESC LIMIT 200`,
          [params.userId, cat],
        );
        histRows.reverse();

        const catHistory: DomainAnswerSample[] = histRows.map((h) => ({
          questionId: String(h.questionId),
          category: String(h.category),
          difficulty: h.difficulty as DifficultyLevel,
          isCorrect: Number(h.isCorrect) === 1,
          validity: 'VALID',
        }));

        const validNew = params.answers.filter((x) => x.category === cat && x.validity === 'VALID').length;
        const prevChanged = prevRow && prevRow.last_evaluated_sample_count != null;
        const sinceLastChange = prevChanged
          ? Number(prevRow.answers_since_last_change) + validNew
          : undefined;

        const evalOut = evaluateAdaptiveDifficulty({
          userId: params.userId,
          levelId: params.levelId,
          category: cat,
          currentDifficulty: (prevRow?.current_difficulty as DifficultyLevel) ?? 'D1',
          answerHistory: catHistory,
          answersSinceLastChange: sinceLastChange,
          lastEvaluatedSampleCount: prevRow?.last_evaluated_sample_count != null ? Number(prevRow.last_evaluated_sample_count) : null,
          config: adaptiveCfg,
          nowIso,
        });

        adaptiveEvaluations.push(evalOut.record);

        await conn.execute(
          `INSERT IGNORE INTO adaptive_evaluation_logs (
             user_id, level_id, session_id, category, previous_difficulty, new_difficulty,
             total_valid_answers, correct_answers, accuracy_pct, config_version,
             decision_code, remedial_recommended, reason, evaluated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            params.userId,
            params.levelId,
            params.sessionId,
            cat,
            evalOut.record.previousDifficulty,
            evalOut.record.newDifficulty,
            evalOut.record.totalValidAnswers,
            evalOut.record.correctAnswers,
            evalOut.record.accuracyPct,
            evalOut.record.configVersion,
            evalOut.record.decisionCode,
            evalOut.record.remedialRecommended ? 1 : 0,
            evalOut.record.reason,
            evalOut.record.evaluatedAt,
          ],
        );

        const nextSampleMarker = evalOut.changed
          ? evalOut.updatedSkillState.totalValidAnswers
          : prevChanged
            ? evalOut.updatedSkillState.totalValidAnswers
            : null;

        await conn.execute(
          `INSERT INTO user_skill_stats (
             user_id, category, current_difficulty, total_valid_answers, total_correct_answers,
             answers_since_last_change, last_evaluated_sample_count, last_evaluated_at, last_config_version
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             current_difficulty = VALUES(current_difficulty),
             total_valid_answers = VALUES(total_valid_answers),
             total_correct_answers = VALUES(total_correct_answers),
             answers_since_last_change = VALUES(answers_since_last_change),
             last_evaluated_sample_count = VALUES(last_evaluated_sample_count),
             last_evaluated_at = VALUES(last_evaluated_at),
             last_config_version = VALUES(last_config_version),
             updated_at = CURRENT_TIMESTAMP`,
          [
            params.userId,
            cat,
            evalOut.updatedSkillState.currentDifficulty,
            evalOut.updatedSkillState.totalValidAnswers,
            evalOut.updatedSkillState.totalCorrectAnswers,
            evalOut.updatedSkillState.answersSinceLastChange,
            nextSampleMarker,
            evalOut.updatedSkillState.lastEvaluatedAt,
            evalOut.updatedSkillState.lastConfigVersion,
          ],
        );
      }

      // 2. Level Progression (1..55)
      const [prevLvRows] = await conn.execute<RowDataPacket[]>(
        `SELECT MAX(passed) AS passedBefore, MAX(accuracy_pct) AS bestAccuracy
         FROM level_completion_records WHERE user_id = ? AND level_id = ?`,
        [params.userId, params.levelId],
      );
      const passedBefore = Number(prevLvRows[0]?.passedBefore || 0) === 1;
      const bestAccuracyBefore = prevLvRows[0]?.bestAccuracy != null ? Number(prevLvRows[0].bestAccuracy) : null;

      const levelProgression = evaluateLevelCompletion({
        userId: params.userId,
        levelConfig,
        currentHighestUnlockedLevel: currentProgress.highestUnlockedLevel,
        alreadyCompletedBefore: passedBefore,
        answers: params.answers,
      });

      await conn.execute(
        `INSERT IGNORE INTO level_completion_records (
           user_id, level_id, tier_id, session_id, valid_answers, correct_answers,
           accuracy_pct, passed, stars, config_version
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          params.userId,
          levelProgression.levelId,
          levelProgression.tierId,
          params.sessionId,
          levelProgression.validAnswersCount,
          levelProgression.correctAnswersCount,
          levelProgression.accuracyPct,
          levelProgression.passed ? 1 : 0,
          levelProgression.stars,
          levelConfig.configVersion,
        ],
      );

      if (levelProgression.passed) {
        const [cntRows] = await conn.execute<RowDataPacket[]>(
          'SELECT COUNT(DISTINCT level_id) AS cnt FROM level_completion_records WHERE user_id = ? AND passed = 1',
          [params.userId],
        );
        const nextTier = getTierForLevel(levelProgression.newHighestUnlockedLevel);
        await conn.execute(
          `UPDATE user_main_progress
           SET current_level = ?, highest_unlocked_level = ?, current_tier_id = ?,
               completed_levels_count = ?, updated_at = CURRENT_TIMESTAMP
           WHERE user_id = ?`,
          [
            levelProgression.nextSequentialLevel,
            levelProgression.newHighestUnlockedLevel,
            nextTier.tierId,
            Number(cntRows[0]?.cnt || 1),
            params.userId,
          ],
        );
      }

      // 3. Existing EXP Ledger Integration (`exp_events` + `UNIQUE(session_id, source)`)
      const [expBeforeRows] = await conn.execute<RowDataPacket[]>(
        'SELECT COALESCE(SUM(amount), 0) AS total FROM exp_events WHERE user_id = ?',
        [params.userId],
      );
      const totalBefore = Number(expBeforeRows[0]?.total || 0);

      const correctCount = params.answers.filter((a) => a.validity === 'VALID' && a.isCorrect).length;
      const award = computeAward({
        category: 'COGNITIVE',
        correctCount,
        totalQuestions: params.answers.length,
        completed: true,
        previous: {
          passedBefore,
          bestScorePct: bestAccuracyBefore,
        },
        repeatExpUsedToday: 0,
      });

      for (const ev of award.events) {
        await conn.execute(
          `INSERT IGNORE INTO exp_events (user_id, source, amount, session_id) VALUES (?, ?, ?, ?)`,
          [params.userId, ev.source, ev.amount, params.sessionId],
        );
      }

      const [expAfterRows] = await conn.execute<RowDataPacket[]>(
        'SELECT COALESCE(SUM(amount), 0) AS total FROM exp_events WHERE user_id = ?',
        [params.userId],
      );
      const totalAfter = Number(expAfterRows[0]?.total || 0);
      const gainedExp = totalAfter - totalBefore;
      applyGain(totalBefore, gainedExp);
      const prof = profileFromTotalExp(totalAfter);

      const summaryOut = {
        levelProgression,
        adaptiveEvaluations,
        gainedExp,
        totalExp: totalAfter,
        profileLevel: prof.profileLevel,
      };

      await conn.execute(
        'UPDATE curriculum_sessions SET submitted_at = ?, result_json = ? WHERE session_id = ?',
        [nowIso, JSON.stringify(summaryOut), params.sessionId],
      );

      await conn.commit();
      return summaryOut;
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }
}
