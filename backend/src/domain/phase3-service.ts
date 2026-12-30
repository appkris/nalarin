import { v4 as uuidv4 } from 'uuid';
import { ApiError, db } from '../store';
import { generateSingleCognitiveQuestion } from './cognitive-generator';
import { DifficultyLevel, isMainCognitiveCategory } from './model';
import {
  AnswerAnalyticsSample,
  buildPersonalizedRecommendations,
  computeAdaptiveSequencing,
  computeCategoryAnalytics,
  selectRemedialPlan,
} from './personalization-engine';
import {
  getActiveAdaptiveConfiguration,
  getOrCreateUserMainProgress,
  getUserSkillStates,
} from './phase1-service';

export type HistoryRange = '7d' | '30d' | 'all';

function cutoffIsoForRange(range: HistoryRange): string | null {
  if (range === 'all') return null;
  const days = range === '7d' ? 7 : 30;
  return new Date(Date.now() - days * 86_400_000).toISOString();
}

export function getUserCognitiveAnalytics(userId: string, range: HistoryRange = 'all') {
  const cutoff = cutoffIsoForRange(range);
  const rows = cutoff
    ? (db
        .prepare(
          `SELECT category, difficulty, is_correct AS isCorrect, validity, response_time_ms AS responseTimeMs, answered_at AS answeredAt
           FROM curriculum_answers WHERE user_id = ? AND answered_at >= ? ORDER BY id ASC`,
        )
        .all(userId, cutoff) as any[])
    : (db
        .prepare(
          `SELECT category, difficulty, is_correct AS isCorrect, validity, response_time_ms AS responseTimeMs, answered_at AS answeredAt
           FROM curriculum_answers WHERE user_id = ? ORDER BY id ASC`,
        )
        .all(userId) as any[]);

  const samples: AnswerAnalyticsSample[] = rows.map((r) => ({
    category: r.category,
    difficulty: r.difficulty as DifficultyLevel,
    isCorrect: r.isCorrect === 1,
    validity: r.validity,
    responseTimeMs: Number(r.responseTimeMs ?? 0),
    answeredAt: r.answeredAt,
  }));

  const skillStates = getUserSkillStates(userId);
  const diffMap: Record<string, DifficultyLevel> = {};
  for (const [cat, st] of Object.entries(skillStates)) {
    diffMap[cat] = st.currentDifficulty;
  }

  const minSample = getActiveAdaptiveConfiguration().minValidAnswers;
  const categories = computeCategoryAnalytics({ samples, difficultyByCategory: diffMap, minSample });
  const recommendations = buildPersonalizedRecommendations(categories);
  const sequencingWeights = computeAdaptiveSequencing(categories);
  const remedialPlan = selectRemedialPlan(categories);

  return {
    range,
    minRequiredSample: minSample,
    categories,
    recommendations,
    sequencingWeights,
    remedialPlan,
  };
}

export function getUserLearningHistory(userId: string, range: HistoryRange = '30d') {
  const cutoff = cutoffIsoForRange(range);
  const sessions = cutoff
    ? (db
        .prepare(
          `SELECT session_id AS sessionId, mode, level_id AS levelId, practice_category AS category,
                  status, created_at AS startedAt, submitted_at AS submittedAt, assessment_json AS assessmentJson
           FROM curriculum_sessions
           WHERE user_id = ? AND submitted_at IS NOT NULL AND submitted_at >= ?
           ORDER BY submitted_at DESC LIMIT 50`,
        )
        .all(userId, cutoff) as any[])
    : (db
        .prepare(
          `SELECT session_id AS sessionId, mode, level_id AS levelId, practice_category AS category,
                  status, created_at AS startedAt, submitted_at AS submittedAt, assessment_json AS assessmentJson
           FROM curriculum_sessions
           WHERE user_id = ? AND submitted_at IS NOT NULL
           ORDER BY submitted_at DESC LIMIT 50`,
        )
        .all(userId) as any[]);

  const items = sessions.map((s) => {
    const a = s.assessmentJson ? JSON.parse(s.assessmentJson) : null;
    return {
      sessionId: s.sessionId,
      mode: s.mode,
      levelId: s.levelId,
      category: s.category,
      status: s.status,
      startedAt: s.startedAt,
      submittedAt: s.submittedAt,
      accuracyPct: a?.accuracyPct ?? null,
      validAnswers: a?.validAnswers ?? 0,
      correctAnswers: a?.correctAnswers ?? 0,
      averageDurationMs: a?.averageDurationMs ?? 0,
    };
  });

  const adaptiveLogs = db
    .prepare(
      `SELECT category, previous_difficulty AS previousDifficulty, new_difficulty AS newDifficulty,
              accuracy_pct AS accuracyPct, decision_code AS decisionCode, evaluated_at AS evaluatedAt
       FROM adaptive_evaluation_logs WHERE user_id = ? ORDER BY id DESC LIMIT 30`,
    )
    .all(userId);

  return {
    range,
    sessions: items,
    adaptiveHistory: adaptiveLogs,
  };
}

/**
 * Memulai sesi Remedial (mode = 'REMEDIAL').
 * Tidak menurunkan level utama dan tidak mengubah aturan EXP Ledger.
 */
export function startRemedialSession(userId: string, preferredCategory?: string) {
  const analytics = getUserCognitiveAnalytics(userId, 'all');
  const plan = selectRemedialPlan(analytics.categories, preferredCategory);
  if (!plan.needed || !plan.category || !plan.difficulty) {
    throw new ApiError(400, 'REMEDIAL_NOT_NEEDED', plan.reason);
  }
  if (!isMainCognitiveCategory(plan.category)) {
    throw new ApiError(400, 'INVALID_COGNITIVE_CATEGORY', 'Kategori remedial tidak valid.');
  }

  const progress = getOrCreateUserMainProgress(userId);
  const sessionId = uuidv4();
  const seed = uuidv4();
  const nowIso = new Date().toISOString();
  const diffSnapshot = { [plan.category]: plan.difficulty };
  const questions = Array.from({ length: plan.questionCount }, (_, i) =>
    generateSingleCognitiveQuestion(plan.category as any, plan.difficulty!, `${seed}-q${i}`, null),
  );

  db.prepare(
    `INSERT INTO curriculum_sessions (
       session_id, user_id, mode, level_id, practice_category, seed,
       difficulty_snapshot_json, level_config_snapshot_json, question_count, created_at, status, config_version, updated_at
     ) VALUES (?, ?, 'REMEDIAL', NULL, ?, ?, ?, NULL, ?, ?, 'CREATED', ?, ?)`,
  ).run(
    sessionId,
    userId,
    plan.category,
    seed,
    JSON.stringify(diffSnapshot),
    questions.length,
    nowIso,
    getActiveAdaptiveConfiguration().configVersion,
    nowIso,
  );

  return {
    sessionId,
    mode: 'REMEDIAL',
    status: 'CREATED',
    category: plan.category,
    difficulty: plan.difficulty,
    highestUnlockedLevel: progress.highestUnlockedLevel,
    reason: plan.reason,
    questions: questions.map(({ correctAnswer: _ca, explanation: _ex, ...pub }) => ({
      ...pub,
      questionVersion: pub.contentVersion,
    })),
  };
}
