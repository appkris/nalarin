import { v4 as uuidv4 } from 'uuid';
import { applyGain, computeAward, profileFromTotalExp } from '../exp';
import { ApiError, db } from '../store';
import { SubmitAnswer } from '../types';
import {
  DEFAULT_ADAPTIVE_CONFIG,
  evaluateAdaptiveDifficulty,
  resolveAdaptiveConfig,
} from './adaptive-engine';
import {
  CognitiveQuestion,
  generateAdaptiveLevelPacket,
  generateSingleCognitiveQuestion,
} from './cognitive-generator';
import {
  AdaptiveConfiguration,
  AdaptiveEvaluationRecord,
  AnswerValidityStatus,
  CategoryWeight,
  COGNITIVE_CATEGORIES,
  DEFAULT_CATEGORY_DEFINITIONS,
  DIFFICULTY_DEFINITIONS,
  DIFFICULTY_LEVELS,
  DifficultyLevel,
  DomainAnswerSample,
  isMainCognitiveCategory,
  isValidDifficulty,
  LevelCompletionDecision,
  LevelConfiguration,
  TierDefinition,
  UserCategorySkillState,
  UserMainPathProgress,
} from './model';
import {
  DEFAULT_55_LEVELS,
  evaluateLevelCompletion,
  FIVE_TIER_DEFINITIONS,
  getTierForLevel,
  TOTAL_MAIN_LEVELS,
} from './tier-config';

export type CurriculumSessionMode = 'MAIN_LEVEL' | 'CATEGORY_PRACTICE';

export function migrateAndSeedPhase1Schema(targetDb: any = db): void {
  targetDb.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      description TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS cognitive_categories (
      code TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      is_main_path INTEGER NOT NULL DEFAULT 1,
      is_active INTEGER NOT NULL DEFAULT 1,
      display_order INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS difficulty_levels (
      code TEXT PRIMARY KEY,
      rank_order INTEGER NOT NULL UNIQUE,
      label TEXT NOT NULL,
      description TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tiers (
      tier_id INTEGER PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      start_level INTEGER NOT NULL,
      end_level INTEGER NOT NULL,
      default_difficulty TEXT NOT NULL,
      description TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS levels (
      level_id INTEGER PRIMARY KEY,
      tier_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      question_count INTEGER NOT NULL,
      category_weights_json TEXT NOT NULL,
      min_pass_accuracy_pct INTEGER NOT NULL DEFAULT 70,
      min_valid_answers INTEGER NOT NULL DEFAULT 8,
      min_difficulty TEXT NOT NULL DEFAULT 'D1',
      max_difficulty TEXT NOT NULL DEFAULT 'D4',
      is_boss_level INTEGER NOT NULL DEFAULT 0,
      time_limit_seconds INTEGER,
      config_version TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS adaptive_configurations (
      config_version TEXT PRIMARY KEY,
      min_valid_answers INTEGER NOT NULL DEFAULT 10,
      window_size INTEGER NOT NULL DEFAULT 10,
      promote_threshold_pct REAL NOT NULL DEFAULT 90,
      remedial_threshold_pct REAL NOT NULL DEFAULT 70,
      max_step_per_eval INTEGER NOT NULL DEFAULT 1,
      cooldown_answers INTEGER NOT NULL DEFAULT 5,
      enable_remedial INTEGER NOT NULL DEFAULT 1,
      is_active INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS user_main_progress (
      user_id TEXT PRIMARY KEY,
      current_level INTEGER NOT NULL DEFAULT 1,
      highest_unlocked_level INTEGER NOT NULL DEFAULT 1,
      current_tier_id INTEGER NOT NULL DEFAULT 1,
      completed_levels_count INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS level_completion_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      level_id INTEGER NOT NULL,
      tier_id INTEGER NOT NULL,
      session_id TEXT NOT NULL UNIQUE,
      valid_answers INTEGER NOT NULL,
      correct_answers INTEGER NOT NULL,
      accuracy_pct REAL NOT NULL,
      passed INTEGER NOT NULL,
      stars INTEGER NOT NULL DEFAULT 0,
      config_version TEXT NOT NULL,
      completed_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_lcr_user_level ON level_completion_records (user_id, level_id, passed);

    CREATE TABLE IF NOT EXISTS user_skill_stats (
      user_id TEXT NOT NULL,
      category TEXT NOT NULL,
      current_difficulty TEXT NOT NULL DEFAULT 'D1',
      total_valid_answers INTEGER NOT NULL DEFAULT 0,
      total_correct_answers INTEGER NOT NULL DEFAULT 0,
      answers_since_last_change INTEGER NOT NULL DEFAULT 0,
      last_evaluated_sample_count INTEGER,
      last_evaluated_at TEXT,
      last_config_version TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, category)
    );

    CREATE TABLE IF NOT EXISTS adaptive_evaluation_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      level_id INTEGER,
      session_id TEXT,
      category TEXT NOT NULL,
      previous_difficulty TEXT NOT NULL,
      new_difficulty TEXT NOT NULL,
      total_valid_answers INTEGER NOT NULL,
      correct_answers INTEGER NOT NULL,
      accuracy_pct REAL NOT NULL,
      config_version TEXT NOT NULL,
      decision_code TEXT NOT NULL,
      remedial_recommended INTEGER NOT NULL DEFAULT 0,
      reason TEXT NOT NULL,
      evaluated_at TEXT NOT NULL,
      UNIQUE (session_id, category)
    );
    CREATE INDEX IF NOT EXISTS idx_ael_user_cat ON adaptive_evaluation_logs (user_id, category, evaluated_at);

    CREATE TABLE IF NOT EXISTS curriculum_sessions (
      session_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      mode TEXT NOT NULL DEFAULT 'MAIN_LEVEL',
      level_id INTEGER,
      practice_category TEXT,
      seed TEXT NOT NULL,
      difficulty_snapshot_json TEXT NOT NULL,
      level_config_snapshot_json TEXT,
      question_count INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      submitted_at TEXT,
      result_json TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_cur_sessions_user ON curriculum_sessions (user_id, submitted_at);

    CREATE TABLE IF NOT EXISTS curriculum_answers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      question_id TEXT NOT NULL,
      category TEXT NOT NULL,
      difficulty TEXT NOT NULL,
      prompt_text TEXT NOT NULL,
      user_answer TEXT NOT NULL,
      correct_answer TEXT NOT NULL,
      validity TEXT NOT NULL DEFAULT 'VALID',
      is_correct INTEGER NOT NULL DEFAULT 0,
      response_time_ms INTEGER,
      explanation TEXT,
      answered_at TEXT NOT NULL,
      UNIQUE (session_id, question_id)
    );
    CREATE INDEX IF NOT EXISTS idx_cur_ans_user_cat_valid ON curriculum_answers (user_id, category, validity, id);
  `);

  targetDb.exec('BEGIN IMMEDIATE');
  try {
    const insDiff = targetDb.prepare(
      `INSERT OR IGNORE INTO difficulty_levels (code, rank_order, label, description) VALUES (?, ?, ?, ?)`,
    );
    for (const code of DIFFICULTY_LEVELS) {
      const d = DIFFICULTY_DEFINITIONS[code];
      insDiff.run(d.code, d.rank, d.label, d.description);
    }

    const insCat = targetDb.prepare(
      `INSERT OR IGNORE INTO cognitive_categories (code, name, description, is_main_path, is_active, display_order)
       VALUES (?, ?, ?, ?, 1, ?)`,
    );
    for (const c of DEFAULT_CATEGORY_DEFINITIONS) {
      insCat.run(c.code, c.name, c.description, c.isMainPath ? 1 : 0, c.displayOrder);
    }

    const insTier = targetDb.prepare(
      `INSERT OR IGNORE INTO tiers (tier_id, code, name, start_level, end_level, default_difficulty, description)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const t of FIVE_TIER_DEFINITIONS) {
      insTier.run(t.tierId, t.code, t.name, t.startLevel, t.endLevel, t.defaultDifficulty, t.description);
    }

    const insLevel = targetDb.prepare(
      `INSERT OR IGNORE INTO levels (
         level_id, tier_id, title, question_count, category_weights_json,
         min_pass_accuracy_pct, min_valid_answers, min_difficulty, max_difficulty,
         is_boss_level, time_limit_seconds, config_version
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const lv of DEFAULT_55_LEVELS) {
      insLevel.run(
        lv.levelId,
        lv.tierId,
        lv.title,
        lv.questionCount,
        JSON.stringify(lv.categoryWeights),
        lv.minPassAccuracyPct,
        lv.minValidAnswers,
        lv.minDifficulty,
        lv.maxDifficulty,
        lv.isBossLevel ? 1 : 0,
        lv.timeLimitSeconds,
        lv.configVersion,
      );
    }

    const activeCfgCount = (
      targetDb.prepare('SELECT COUNT(*) AS c FROM adaptive_configurations WHERE is_active = 1').get() as { c: number }
    ).c;
    const ac = DEFAULT_ADAPTIVE_CONFIG;
    targetDb
      .prepare(
        `INSERT OR IGNORE INTO adaptive_configurations (
           config_version, min_valid_answers, window_size, promote_threshold_pct,
           remedial_threshold_pct, max_step_per_eval, cooldown_answers, enable_remedial, is_active
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        ac.configVersion,
        ac.minValidAnswers,
        ac.windowSize,
        ac.promoteThresholdPct,
        ac.remedialThresholdPct,
        ac.maxStepPerEvaluation,
        ac.cooldownAnswersAfterChange,
        ac.enableRemedialAction ? 1 : 0,
        activeCfgCount === 0 ? 1 : 0,
      );

    targetDb
      .prepare(`INSERT OR IGNORE INTO schema_migrations (version, description) VALUES (?, ?)`)
      .run(
        '001_phase1_domain_and_adaptive',
        'Phase 1: 7 Cognitive Categories, 5 Tiers, 55 Levels, and Rule-Based Adaptive Engine D1-D4',
      );

    targetDb.exec('COMMIT');
  } catch (err) {
    targetDb.exec('ROLLBACK');
    throw err;
  }
}

// Auto-initialize schema on module load (safe & idempotent)
migrateAndSeedPhase1Schema(db);

export function getCognitiveCategoriesCatalog(includeExperimental = false) {
  const rows = db
    .prepare(
      `SELECT code, name, description, is_main_path AS isMainPath, is_active AS isActive, display_order AS displayOrder
       FROM cognitive_categories
       WHERE is_active = 1 ${includeExperimental ? '' : 'AND is_main_path = 1'}
       ORDER BY display_order ASC`,
    )
    .all() as Array<{
    code: string;
    name: string;
    description: string;
    isMainPath: number;
    isActive: number;
    displayOrder: number;
  }>;

  return rows.map((r) => ({
    code: r.code,
    name: r.name,
    description: r.description,
    isMainPath: r.isMainPath === 1,
    displayOrder: r.displayOrder,
  }));
}

export function getAllTiers(): TierDefinition[] {
  const rows = db
    .prepare(
      `SELECT tier_id AS tierId, code, name, start_level AS startLevel, end_level AS endLevel,
              default_difficulty AS defaultDifficulty, description
       FROM tiers ORDER BY tier_id ASC`,
    )
    .all() as TierDefinition[];
  return rows;
}

function mapLevelRow(row: any): LevelConfiguration {
  return {
    levelId: row.level_id,
    tierId: row.tier_id,
    title: row.title,
    questionCount: row.question_count,
    categoryWeights: JSON.parse(row.category_weights_json) as CategoryWeight[],
    minPassAccuracyPct: row.min_pass_accuracy_pct,
    minValidAnswers: row.min_valid_answers,
    minDifficulty: row.min_difficulty as DifficultyLevel,
    maxDifficulty: row.max_difficulty as DifficultyLevel,
    isBossLevel: row.is_boss_level === 1,
    timeLimitSeconds: row.time_limit_seconds ?? null,
    configVersion: row.config_version,
  };
}

export function getAllLevels(tierId?: number): LevelConfiguration[] {
  const rows = tierId
    ? db.prepare('SELECT * FROM levels WHERE tier_id = ? ORDER BY level_id ASC').all(tierId)
    : db.prepare('SELECT * FROM levels ORDER BY level_id ASC').all();
  return (rows as any[]).map(mapLevelRow);
}

export function getLevelConfiguration(levelId: number): LevelConfiguration {
  const row = db.prepare('SELECT * FROM levels WHERE level_id = ?').get(levelId) as any;
  if (!row) {
    throw new ApiError(404, 'LEVEL_NOT_FOUND', `Level ${levelId} tidak ditemukan dalam konfigurasi 1..${TOTAL_MAIN_LEVELS}.`);
  }
  return mapLevelRow(row);
}

export function updateLevelConfiguration(
  levelId: number,
  patch: Partial<{
    title: string;
    questionCount: number;
    categoryWeights: CategoryWeight[];
    minPassAccuracyPct: number;
    minValidAnswers: number;
    minDifficulty: DifficultyLevel;
    maxDifficulty: DifficultyLevel;
    isBossLevel: boolean;
    timeLimitSeconds: number | null;
    configVersion: string;
  }>,
): LevelConfiguration {
  const existing = getLevelConfiguration(levelId);
  const nextCount = patch.questionCount ?? existing.questionCount;
  if (!Number.isInteger(nextCount) || nextCount < 1 || nextCount > 50) {
    throw new ApiError(400, 'INVALID_QUESTION_COUNT', 'Jumlah soal level harus antara 1 hingga 50.');
  }
  const nextPass = patch.minPassAccuracyPct ?? existing.minPassAccuracyPct;
  if (nextPass < 10 || nextPass > 100) {
    throw new ApiError(400, 'INVALID_PASS_THRESHOLD', 'Ambang akurasi kelulusan harus antara 10% hingga 100%.');
  }
  const nextWeights = patch.categoryWeights ?? existing.categoryWeights;
  if (!Array.isArray(nextWeights) || nextWeights.length === 0 || nextWeights.some((w) => w.weight <= 0)) {
    throw new ApiError(400, 'INVALID_CATEGORY_WEIGHTS', 'Distribusi kategori tidak boleh kosong dan bobot harus > 0.');
  }
  if (nextWeights.some((w) => w.category === 'PROJECTIVE')) {
    throw new ApiError(400, 'PROJECTIVE_EXCLUDED_FROM_MAIN_PATH', 'PROJECTIVE tidak dapat dimasukkan ke dalam syarat kelulusan jalur utama 55 Level.');
  }

  const nextMinDiff = patch.minDifficulty ?? existing.minDifficulty;
  const nextMaxDiff = patch.maxDifficulty ?? existing.maxDifficulty;
  if (!isValidDifficulty(nextMinDiff) || !isValidDifficulty(nextMaxDiff)) {
    throw new ApiError(400, 'INVALID_DIFFICULTY', 'Difficulty harus berada pada rentang D1..D4.');
  }

  const nextMinValid = patch.minValidAnswers ?? patch.questionCount ?? existing.minValidAnswers;
  const nextVer = patch.configVersion ?? `tier-cfg-v1.${Date.now()}`;

  db.prepare(
    `UPDATE levels
     SET title = ?, question_count = ?, category_weights_json = ?, min_pass_accuracy_pct = ?,
         min_valid_answers = ?, min_difficulty = ?, max_difficulty = ?, is_boss_level = ?,
         time_limit_seconds = ?, config_version = ?, updated_at = datetime('now')
     WHERE level_id = ?`,
  ).run(
    patch.title ?? existing.title,
    nextCount,
    JSON.stringify(nextWeights),
    nextPass,
    nextMinValid,
    nextMinDiff,
    nextMaxDiff,
    (patch.isBossLevel ?? existing.isBossLevel) ? 1 : 0,
    patch.timeLimitSeconds !== undefined ? patch.timeLimitSeconds : existing.timeLimitSeconds,
    nextVer,
    levelId,
  );

  return getLevelConfiguration(levelId);
}

export function getActiveAdaptiveConfiguration(): AdaptiveConfiguration {
  const row = db
    .prepare('SELECT * FROM adaptive_configurations WHERE is_active = 1 ORDER BY created_at DESC LIMIT 1')
    .get() as any;
  if (!row) return { ...DEFAULT_ADAPTIVE_CONFIG };
  return {
    configVersion: row.config_version,
    minValidAnswers: row.min_valid_answers,
    windowSize: row.window_size,
    promoteThresholdPct: row.promote_threshold_pct,
    remedialThresholdPct: row.remedial_threshold_pct,
    maxStepPerEvaluation: 1,
    cooldownAnswersAfterChange: row.cooldown_answers,
    enableRemedialAction: row.enable_remedial === 1,
  };
}

export function saveAndActivateAdaptiveConfiguration(
  input: Partial<AdaptiveConfiguration> & { configVersion?: string },
): AdaptiveConfiguration {
  let resolved: AdaptiveConfiguration;
  try {
    resolved = resolveAdaptiveConfig({
      ...getActiveAdaptiveConfiguration(),
      ...input,
      configVersion: input.configVersion?.trim() || `adaptive-v1.${Date.now()}`,
    });
  } catch (err) {
    throw new ApiError(400, 'INVALID_ADAPTIVE_CONFIG', (err as Error).message);
  }

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('UPDATE adaptive_configurations SET is_active = 0').run();
    db.prepare(
      `INSERT INTO adaptive_configurations (
         config_version, min_valid_answers, window_size, promote_threshold_pct,
         remedial_threshold_pct, max_step_per_eval, cooldown_answers, enable_remedial, is_active
       ) VALUES (?, ?, ?, ?, ?, 1, ?, ?, 1)
       ON CONFLICT(config_version) DO UPDATE SET
         min_valid_answers = excluded.min_valid_answers,
         window_size = excluded.window_size,
         promote_threshold_pct = excluded.promote_threshold_pct,
         remedial_threshold_pct = excluded.remedial_threshold_pct,
         cooldown_answers = excluded.cooldown_answers,
         enable_remedial = excluded.enable_remedial,
         is_active = 1`,
    ).run(
      resolved.configVersion,
      resolved.minValidAnswers,
      resolved.windowSize,
      resolved.promoteThresholdPct,
      resolved.remedialThresholdPct,
      resolved.cooldownAnswersAfterChange,
      resolved.enableRemedialAction ? 1 : 0,
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return getActiveAdaptiveConfiguration();
}

export function getOrCreateUserMainProgress(userId: string): UserMainPathProgress & {
  levelStars: Record<number, number>;
} {
  db.prepare(`INSERT OR IGNORE INTO users (id, stage, onboarding_step) VALUES (?, 'SD', 'AGE')`).run(userId);
  db.prepare(
    `INSERT OR IGNORE INTO user_main_progress (user_id, current_level, highest_unlocked_level, current_tier_id, completed_levels_count)
     VALUES (?, 1, 1, 1, 0)`,
  ).run(userId);

  const row = db.prepare('SELECT * FROM user_main_progress WHERE user_id = ?').get(userId) as {
    user_id: string;
    current_level: number;
    highest_unlocked_level: number;
    current_tier_id: number;
    updated_at: string;
  };

  const completedRows = db
    .prepare(
      `SELECT level_id, MAX(stars) AS best_stars
       FROM level_completion_records
       WHERE user_id = ? AND passed = 1
       GROUP BY level_id
       ORDER BY level_id ASC`,
    )
    .all(userId) as Array<{ level_id: number; best_stars: number }>;

  const levelStars: Record<number, number> = {};
  for (const r of completedRows) {
    levelStars[r.level_id] = r.best_stars;
  }

  return {
    userId,
    currentLevel: row.current_level,
    highestUnlockedLevel: row.highest_unlocked_level,
    completedLevels: completedRows.map((r) => r.level_id),
    currentTierId: row.current_tier_id,
    updatedAt: row.updated_at,
    levelStars,
  };
}

export function getUserSkillStates(userId: string): Record<string, UserCategorySkillState> {
  const rows = db
    .prepare('SELECT * FROM user_skill_stats WHERE user_id = ?')
    .all(userId) as Array<{
    user_id: string;
    category: string;
    current_difficulty: DifficultyLevel;
    total_valid_answers: number;
    total_correct_answers: number;
    answers_since_last_change: number;
    last_evaluated_at: string | null;
    last_config_version: string | null;
  }>;

  const map: Record<string, UserCategorySkillState> = {};
  for (const cat of COGNITIVE_CATEGORIES) {
    map[cat] = {
      userId,
      category: cat,
      currentDifficulty: 'D1',
      totalValidAnswers: 0,
      totalCorrectAnswers: 0,
      answersSinceLastChange: 0,
      lastEvaluatedAt: null,
      lastConfigVersion: null,
    };
  }
  for (const r of rows) {
    map[r.category] = {
      userId,
      category: r.category,
      currentDifficulty: r.current_difficulty,
      totalValidAnswers: r.total_valid_answers,
      totalCorrectAnswers: r.total_correct_answers,
      answersSinceLastChange: r.answers_since_last_change,
      lastEvaluatedAt: r.last_evaluated_at,
      lastConfigVersion: r.last_config_version,
    };
  }
  return map;
}

export function getRecentAdaptiveEvaluationLogs(userId?: string, limit = 30): AdaptiveEvaluationRecord[] {
  const safeLimit = Math.max(1, Math.min(100, limit));
  const rows = userId
    ? db
        .prepare('SELECT * FROM adaptive_evaluation_logs WHERE user_id = ? ORDER BY id DESC LIMIT ?')
        .all(userId, safeLimit)
    : db.prepare('SELECT * FROM adaptive_evaluation_logs ORDER BY id DESC LIMIT ?').all(safeLimit);

  return (rows as any[]).map((r) => ({
    userId: r.user_id,
    levelId: r.level_id ?? null,
    category: r.category,
    previousDifficulty: r.previous_difficulty as DifficultyLevel,
    newDifficulty: r.new_difficulty as DifficultyLevel,
    totalValidAnswers: r.total_valid_answers,
    correctAnswers: r.correct_answers,
    accuracyPct: r.accuracy_pct,
    evaluatedAt: r.evaluated_at,
    configVersion: r.config_version,
    decisionCode: r.decision_code,
    remedialRecommended: r.remedial_recommended === 1,
    reason: r.reason,
  }));
}

export function createCurriculumSession(
  userId: string,
  params: {
    mode?: CurriculumSessionMode;
    levelId?: number;
    category?: string;
    questionCount?: number;
  },
) {
  const mode: CurriculumSessionMode = params.mode === 'CATEGORY_PRACTICE' ? 'CATEGORY_PRACTICE' : 'MAIN_LEVEL';
  const progress = getOrCreateUserMainProgress(userId);
  const skillStates = getUserSkillStates(userId);
  const difficultySnapshot: Record<string, DifficultyLevel> = {};
  for (const [cat, st] of Object.entries(skillStates)) {
    difficultySnapshot[cat] = st.currentDifficulty;
  }

  const sessionId = uuidv4();
  const seed = uuidv4();
  const nowIso = new Date().toISOString();

  if (mode === 'MAIN_LEVEL') {
    const targetLevelId = Number(params.levelId ?? progress.highestUnlockedLevel);
    if (!Number.isInteger(targetLevelId) || targetLevelId < 1 || targetLevelId > TOTAL_MAIN_LEVELS) {
      throw new ApiError(400, 'INVALID_LEVEL_ID', `Level harus berada dalam rentang 1..${TOTAL_MAIN_LEVELS}.`);
    }
    if (targetLevelId > progress.highestUnlockedLevel) {
      throw new ApiError(
        403,
        'LEVEL_LOCKED',
        `Level ${targetLevelId} masih terkunci. Selesaikan Level ${progress.highestUnlockedLevel} terlebih dahulu.`,
        { highestUnlockedLevel: progress.highestUnlockedLevel },
      );
    }

    const levelConfig = getLevelConfiguration(targetLevelId);
    const tier = getTierForLevel(targetLevelId);
    const packet = generateAdaptiveLevelPacket({
      levelConfig,
      difficultyByCategory: difficultySnapshot,
      defaultDifficulty: tier.defaultDifficulty,
      seed,
    });

    db.prepare(
      `INSERT INTO curriculum_sessions (
         session_id, user_id, mode, level_id, practice_category, seed,
         difficulty_snapshot_json, level_config_snapshot_json, question_count, created_at
       ) VALUES (?, ?, 'MAIN_LEVEL', ?, NULL, ?, ?, ?, ?, ?)`,
    ).run(
      sessionId,
      userId,
      targetLevelId,
      seed,
      JSON.stringify(difficultySnapshot),
      JSON.stringify(levelConfig),
      packet.length,
      nowIso,
    );

    return {
      sessionId,
      mode,
      tierId: tier.tierId,
      tierName: tier.name,
      levelId: targetLevelId,
      isBossLevel: levelConfig.isBossLevel,
      minPassAccuracyPct: levelConfig.minPassAccuracyPct,
      timeLimitSeconds: levelConfig.timeLimitSeconds,
      questions: packet.map(({ correctAnswer: _ca, explanation: _ex, ...publicQ }) => publicQ),
    };
  }

  // Mode CATEGORY_PRACTICE (latihan fokus 1 kategori kognitif utama tanpa mengubah Level Progression)
  const catRaw = String(params.category || 'NUMERICAL').toUpperCase();
  if (!isMainCognitiveCategory(catRaw)) {
    throw new ApiError(
      400,
      'INVALID_COGNITIVE_CATEGORY',
      `Kategori latihan harus salah satu dari 7 kategori utama: ${COGNITIVE_CATEGORIES.join(', ')}.`,
    );
  }
  const count = Math.max(1, Math.min(20, Number(params.questionCount || 10) || 10));
  const activeDiff = difficultySnapshot[catRaw] ?? 'D1';
  const packet: CognitiveQuestion[] = Array.from({ length: count }, (_, idx) =>
    generateSingleCognitiveQuestion(catRaw, activeDiff, `${seed}-q${idx}`, null),
  );

  db.prepare(
    `INSERT INTO curriculum_sessions (
       session_id, user_id, mode, level_id, practice_category, seed,
       difficulty_snapshot_json, level_config_snapshot_json, question_count, created_at
     ) VALUES (?, ?, 'CATEGORY_PRACTICE', NULL, ?, ?, ?, NULL, ?, ?)`,
  ).run(sessionId, userId, catRaw, seed, JSON.stringify(difficultySnapshot), packet.length, nowIso);

  return {
    sessionId,
    mode,
    tierId: progress.currentTierId,
    tierName: getTierForLevel(progress.highestUnlockedLevel).name,
    levelId: null,
    category: catRaw,
    difficulty: activeDiff,
    isBossLevel: false,
    minPassAccuracyPct: null,
    timeLimitSeconds: null,
    questions: packet.map(({ correctAnswer: _ca, explanation: _ex, ...publicQ }) => publicQ),
  };
}

function classifySubmittedAnswer(rawAnswer: string | undefined | null): {
  normalizedAnswer: string;
  validity: AnswerValidityStatus;
} {
  if (rawAnswer === undefined || rawAnswer === null) {
    return { normalizedAnswer: '', validity: 'SKIPPED' };
  }
  const trimmed = String(rawAnswer).trim();
  if (trimmed === '' || trimmed === 'SKIPPED') {
    return { normalizedAnswer: trimmed, validity: 'SKIPPED' };
  }
  if (trimmed === 'TIMEOUT') {
    return { normalizedAnswer: 'TIMEOUT', validity: 'TIMEOUT' };
  }
  if (trimmed === '__INVALID__' || trimmed.length > 500) {
    return { normalizedAnswer: trimmed.slice(0, 500), validity: 'INVALID' };
  }
  return { normalizedAnswer: trimmed, validity: 'VALID' };
}

function getTotalExpFromExistingLedger(userId: string): number {
  const row = db
    .prepare('SELECT COALESCE(SUM(amount), 0) AS total FROM exp_events WHERE user_id = ?')
    .get(userId) as { total: number };
  return row?.total ?? 0;
}

function getRepeatExpTodayFromExistingLedger(userId: string): number {
  const row = db
    .prepare(
      `SELECT COALESCE(SUM(amount), 0) AS total FROM exp_events
       WHERE user_id = ? AND source = 'REPEAT_PRACTICE'
         AND date(created_at, '+7 hours') = date('now', '+7 hours')`,
    )
    .get(userId) as { total: number };
  return row?.total ?? 0;
}

export interface SubmitCurriculumResult {
  sessionId: string;
  mode: CurriculumSessionMode;
  levelProgression: LevelCompletionDecision | null;
  adaptiveEvaluations: AdaptiveEvaluationRecord[];
  reward: {
    gainedExp: number;
    stars: number;
    totalExp: number;
    profileLevel: number;
    leveledUpProfile: boolean;
  };
  summary: {
    totalQuestions: number;
    validAnswers: number;
    correctAnswers: number;
    accuracyPct: number;
  };
  reviewItems: Array<{
    questionId: string;
    category: string;
    difficulty: DifficultyLevel;
    promptText: string;
    userAnswer: string;
    correctAnswer: string;
    validity: AnswerValidityStatus;
    isCorrect: boolean;
    responseTimeMs: number | null;
    explanation: string;
  }>;
}

export function submitCurriculumSession(
  userId: string,
  sessionId: string,
  answers: Array<SubmitAnswer & { validity?: AnswerValidityStatus }>,
): SubmitCurriculumResult {
  const session = db
    .prepare('SELECT * FROM curriculum_sessions WHERE session_id = ?')
    .get(sessionId) as
    | {
        session_id: string;
        user_id: string;
        mode: CurriculumSessionMode;
        level_id: number | null;
        practice_category: string | null;
        seed: string;
        difficulty_snapshot_json: string;
        level_config_snapshot_json: string | null;
        question_count: number;
        created_at: string;
        submitted_at: string | null;
        result_json: string | null;
      }
    | undefined;

  if (!session) {
    throw new ApiError(404, 'SESSION_NOT_FOUND', 'Sesi latihan tidak ditemukan.');
  }
  if (session.user_id !== userId) {
    throw new ApiError(403, 'SESSION_OWNER_MISMATCH', 'Sesi bukan milik pengguna ini.');
  }
  // Idempotency penuh: retry mengembalikan hasil identik tanpa duplikasi XP, log adaptif, maupun progres
  if (session.submitted_at && session.result_json) {
    return JSON.parse(session.result_json) as SubmitCurriculumResult;
  }

  const SESSION_TTL_MS = 2 * 60 * 60 * 1000;
  if (Date.now() - Date.parse(session.created_at) > SESSION_TTL_MS) {
    throw new ApiError(410, 'SESSION_EXPIRED', 'Sesi latihan sudah kedaluwarsa.');
  }

  const diffSnapshot = JSON.parse(session.difficulty_snapshot_json) as Record<string, DifficultyLevel>;
  const levelConfigSnapshot = session.level_config_snapshot_json
    ? (JSON.parse(session.level_config_snapshot_json) as LevelConfiguration)
    : null;

  // Rekonstruksi paket soal dari seed deterministik
  let reconstructed: CognitiveQuestion[];
  if (session.mode === 'MAIN_LEVEL' && levelConfigSnapshot) {
    const tier = getTierForLevel(levelConfigSnapshot.levelId);
    reconstructed = generateAdaptiveLevelPacket({
      levelConfig: levelConfigSnapshot,
      difficultyByCategory: diffSnapshot,
      defaultDifficulty: tier.defaultDifficulty,
      seed: session.seed,
    });
  } else {
    const cat = isMainCognitiveCategory(session.practice_category || '')
      ? (session.practice_category as any)
      : 'NUMERICAL';
    const activeDiff = diffSnapshot[cat] ?? 'D1';
    reconstructed = Array.from({ length: session.question_count }, (_, idx) =>
      generateSingleCognitiveQuestion(cat, activeDiff, `${session.seed}-q${idx}`, null),
    );
  }

  const nowIso = new Date().toISOString();
  const submittedMap = new Map(answers.map((a) => [a.questionId, a]));

  const evaluatedSamples: DomainAnswerSample[] = [];
  const reviewItems: SubmitCurriculumResult['reviewItems'] = [];

  for (const q of reconstructed) {
    const sub = submittedMap.get(q.id);
    const classified = sub?.validity
      ? { normalizedAnswer: String(sub.answer ?? ''), validity: sub.validity }
      : classifySubmittedAnswer(sub?.answer);

    const isCorrect = classified.validity === 'VALID' && classified.normalizedAnswer === q.correctAnswer;

    evaluatedSamples.push({
      questionId: q.id,
      category: q.category,
      difficulty: q.difficulty,
      isCorrect,
      validity: classified.validity,
      responseTimeMs: sub?.responseTimeMs ?? null,
      answeredAt: nowIso,
    });

    reviewItems.push({
      questionId: q.id,
      category: q.category,
      difficulty: q.difficulty,
      promptText: q.promptText,
      userAnswer: classified.normalizedAnswer,
      correctAnswer: q.correctAnswer,
      validity: classified.validity,
      isCorrect,
      responseTimeMs: sub?.responseTimeMs ?? null,
      explanation: q.explanation,
    });
  }

  const adaptiveConfig = getActiveAdaptiveConfiguration();
  const currentProgress = getOrCreateUserMainProgress(userId);
  const totalExpBefore = getTotalExpFromExistingLedger(userId);
  const repeatExpUsedToday = getRepeatExpTodayFromExistingLedger(userId);

  // Cek histori kelulusan sebelumnya pada level ini untuk perhitungan EXP Ledger existing (`computeAward`)
  const prevLevelStats =
    session.mode === 'MAIN_LEVEL' && session.level_id != null
      ? (db
          .prepare(
            `SELECT MAX(passed) AS passedBefore, MAX(accuracy_pct) AS bestAccuracy
             FROM level_completion_records
             WHERE user_id = ? AND level_id = ?`,
          )
          .get(userId, session.level_id) as { passedBefore: number | null; bestAccuracy: number | null })
      : null;

  db.exec('BEGIN IMMEDIATE');
  try {
    // 1. Simpan jawaban sesi ke `curriculum_answers`
    const insAns = db.prepare(
      `INSERT OR IGNORE INTO curriculum_answers (
         session_id, user_id, question_id, category, difficulty, prompt_text,
         user_answer, correct_answer, validity, is_correct, response_time_ms, explanation, answered_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const item of reviewItems) {
      insAns.run(
        sessionId,
        userId,
        item.questionId,
        item.category,
        item.difficulty,
        item.promptText,
        item.userAnswer,
        item.correctAnswer,
        item.validity,
        item.isCorrect ? 1 : 0,
        item.responseTimeMs,
        item.explanation,
        nowIso,
      );
    }

    // 2. Evaluasi Adaptive Difficulty D1–D4 per kategori yang muncul di sesi ini (TERPISAH dari Level Progression)
    const touchedCategories = Array.from(new Set(reconstructed.map((q) => q.category)));
    const adaptiveEvaluations: AdaptiveEvaluationRecord[] = [];

    for (const cat of touchedCategories) {
      const prevStatRow = db
        .prepare('SELECT * FROM user_skill_stats WHERE user_id = ? AND category = ?')
        .get(userId, cat) as
        | {
            current_difficulty: DifficultyLevel;
            answers_since_last_change: number;
            last_evaluated_sample_count: number | null;
          }
        | undefined;

      const validNewInCat = evaluatedSamples.filter((s) => s.category === cat && s.validity === 'VALID').length;

      // Ambil histori jawaban valid kategori ini dari DB (termasuk sesi yang baru saja di-insert di atas)
      const historyRows = db
        .prepare(
          `SELECT question_id AS questionId, category, difficulty, is_correct AS isCorrect, validity, response_time_ms AS responseTimeMs, answered_at AS answeredAt
           FROM curriculum_answers
           WHERE user_id = ? AND category = ? AND validity = 'VALID'
           ORDER BY id ASC`,
        )
        .all(userId, cat) as Array<{
        questionId: string;
        category: string;
        difficulty: DifficultyLevel;
        isCorrect: number;
        validity: AnswerValidityStatus;
        responseTimeMs: number | null;
        answeredAt: string;
      }>;

      const catHistory: DomainAnswerSample[] = historyRows.map((r) => ({
        questionId: r.questionId,
        category: r.category,
        difficulty: r.difficulty,
        isCorrect: r.isCorrect === 1,
        validity: r.validity,
        responseTimeMs: r.responseTimeMs,
        answeredAt: r.answeredAt,
      }));

      // Jika sebelumnya sudah pernah berubah difficulty (`last_evaluated_sample_count !== null`),
      // hitung akumulasi jawaban valid sejak perubahan terakhir untuk cooldown/hysteresis.
      const prevChangedBefore = prevStatRow?.last_evaluated_sample_count != null;
      const sinceLastChange = prevChangedBefore
        ? (prevStatRow?.answers_since_last_change ?? 0) + validNewInCat
        : undefined;

      const evalOut = evaluateAdaptiveDifficulty({
        userId,
        levelId: session.level_id,
        category: cat,
        currentDifficulty: prevStatRow?.current_difficulty ?? diffSnapshot[cat] ?? 'D1',
        answerHistory: catHistory,
        answersSinceLastChange: sinceLastChange,
        lastEvaluatedSampleCount: prevStatRow?.last_evaluated_sample_count ?? null,
        config: adaptiveConfig,
        nowIso,
      });

      adaptiveEvaluations.push(evalOut.record);

      db.prepare(
        `INSERT OR IGNORE INTO adaptive_evaluation_logs (
           user_id, level_id, session_id, category, previous_difficulty, new_difficulty,
           total_valid_answers, correct_answers, accuracy_pct, config_version,
           decision_code, remedial_recommended, reason, evaluated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        userId,
        evalOut.record.levelId,
        sessionId,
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
      );

      // Hanya aktifkan penanda cooldown `last_evaluated_sample_count` setelah terjadi perubahan difficulty pertama,
      // atau pertahankan state terbaru dengan akurat.
      const nextLastSampleCount = evalOut.changed
        ? evalOut.updatedSkillState.totalValidAnswers
        : prevStatRow?.last_evaluated_sample_count != null
          ? evalOut.updatedSkillState.totalValidAnswers
          : null;

      db.prepare(
        `INSERT INTO user_skill_stats (
           user_id, category, current_difficulty, total_valid_answers, total_correct_answers,
           answers_since_last_change, last_evaluated_sample_count, last_evaluated_at, last_config_version, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
         ON CONFLICT(user_id, category) DO UPDATE SET
           current_difficulty = excluded.current_difficulty,
           total_valid_answers = excluded.total_valid_answers,
           total_correct_answers = excluded.total_correct_answers,
           answers_since_last_change = excluded.answers_since_last_change,
           last_evaluated_sample_count = excluded.last_evaluated_sample_count,
           last_evaluated_at = excluded.last_evaluated_at,
           last_config_version = excluded.last_config_version,
           updated_at = datetime('now')`,
      ).run(
        userId,
        cat,
        evalOut.updatedSkillState.currentDifficulty,
        evalOut.updatedSkillState.totalValidAnswers,
        evalOut.updatedSkillState.totalCorrectAnswers,
        evalOut.updatedSkillState.answersSinceLastChange,
        nextLastSampleCount,
        evalOut.updatedSkillState.lastEvaluatedAt,
        evalOut.updatedSkillState.lastConfigVersion,
      );
    }

    // 3. Evaluasi Level Progression (1..55) HANYA jika mode === 'MAIN_LEVEL'
    let levelDecision: LevelCompletionDecision | null = null;
    if (session.mode === 'MAIN_LEVEL' && levelConfigSnapshot) {
      const alreadyCompletedBefore = prevLevelStats?.passedBefore === 1;
      levelDecision = evaluateLevelCompletion({
        userId,
        levelConfig: levelConfigSnapshot,
        currentHighestUnlockedLevel: currentProgress.highestUnlockedLevel,
        alreadyCompletedBefore,
        answers: evaluatedSamples,
      });

      db.prepare(
        `INSERT OR IGNORE INTO level_completion_records (
           user_id, level_id, tier_id, session_id, valid_answers, correct_answers,
           accuracy_pct, passed, stars, config_version
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        userId,
        levelDecision.levelId,
        levelDecision.tierId,
        sessionId,
        levelDecision.validAnswersCount,
        levelDecision.correctAnswersCount,
        levelDecision.accuracyPct,
        levelDecision.passed ? 1 : 0,
        levelDecision.stars,
        levelConfigSnapshot.configVersion,
      );

      if (levelDecision.passed) {
        const distinctPassedCount = (
          db
            .prepare('SELECT COUNT(DISTINCT level_id) AS c FROM level_completion_records WHERE user_id = ? AND passed = 1')
            .get(userId) as { c: number }
        ).c;
        const nextTier = getTierForLevel(levelDecision.newHighestUnlockedLevel);

        db.prepare(
          `UPDATE user_main_progress
           SET current_level = ?,
               highest_unlocked_level = ?,
               current_tier_id = ?,
               completed_levels_count = ?,
               updated_at = datetime('now')
           WHERE user_id = ?`,
        ).run(
          levelDecision.nextSequentialLevel,
          levelDecision.newHighestUnlockedLevel,
          nextTier.tierId,
          distinctPassedCount,
          userId,
        );
      }
    }

    // 4. Integrasi Reward System menggunakan EXP Ledger Existing (`exp.ts` & `exp_events`)
    //    Tidak membuat sistem reward baru; menggunakan UNIQUE(session_id, source) existing.
    const validCount = evaluatedSamples.filter((s) => s.validity === 'VALID').length;
    const correctCount = evaluatedSamples.filter((s) => s.validity === 'VALID' && s.isCorrect).length;
    const accuracyPct = reconstructed.length > 0 ? Math.round((correctCount / reconstructed.length) * 100) : 0;

    const expAward =
      session.mode === 'MAIN_LEVEL'
        ? computeAward({
            category: 'COGNITIVE',
            correctCount,
            totalQuestions: reconstructed.length,
            completed: true,
            previous: {
              passedBefore: prevLevelStats?.passedBefore === 1,
              bestScorePct: prevLevelStats?.bestAccuracy ?? null,
            },
            repeatExpUsedToday,
          })
        : computeAward({
            // Latihan kategori bebas menggunakan mekanisme repeat practice ber-cap harian agar tidak memicu LEVEL_PASS_BONUS palsu
            category: 'COGNITIVE',
            correctCount,
            totalQuestions: reconstructed.length,
            completed: true,
            previous: {
              passedBefore: true,
              bestScorePct: 100,
            },
            repeatExpUsedToday,
          });

    const insExp = db.prepare(
      `INSERT OR IGNORE INTO exp_events (user_id, source, amount, session_id) VALUES (?, ?, ?, ?)`,
    );
    for (const ev of expAward.events) {
      insExp.run(userId, ev.source, ev.amount, sessionId);
    }

    const totalExpAfter = getTotalExpFromExistingLedger(userId);
    const gainedActual = totalExpAfter - totalExpBefore;
    const gainInfo = applyGain(totalExpBefore, gainedActual);
    const profAfter = profileFromTotalExp(totalExpAfter);

    const finalResult: SubmitCurriculumResult = {
      sessionId,
      mode: session.mode,
      levelProgression: levelDecision,
      adaptiveEvaluations,
      reward: {
        gainedExp: gainedActual,
        stars: levelDecision ? levelDecision.stars : 0,
        totalExp: totalExpAfter,
        profileLevel: profAfter.profileLevel,
        leveledUpProfile: gainInfo.leveledUpProfile,
      },
      summary: {
        totalQuestions: reconstructed.length,
        validAnswers: validCount,
        correctAnswers: correctCount,
        accuracyPct,
      },
      reviewItems,
    };

    db.prepare('UPDATE curriculum_sessions SET submitted_at = ?, result_json = ? WHERE session_id = ?').run(
      nowIso,
      JSON.stringify(finalResult),
      sessionId,
    );

    db.exec('COMMIT');
    return finalResult;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
