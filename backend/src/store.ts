import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import { applyGain, Category, computeAward, EXP_CONFIG, profileFromTotalExp, TIERS } from './exp';
import { generatePlacementPacket, generateQuestionPacket } from './generator';
import {
  compareStages,
  getDefaultStartLevel,
  getTierLabel,
  Stage,
  STAGE_CONFIG,
  STAGE_ORDER,
  suggestStageByAge,
} from './stage-config';
import { Question, ReviewItem, SessionInsight, SessionPurpose, SubmitAnswer, SubmitResult, TestCategory, UserProgress } from './types';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { DatabaseSync } = require('node:sqlite');

const dataDir = path.join(__dirname, '../data');
const dbPath = process.env.DB_PATH ? path.resolve(process.env.DB_PATH) : path.join(dataDir, 'appvkotest.db');
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
export const db = new DatabaseSync(dbPath);
db.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL;');

function backupDatabaseIfNeeded(targetDb: any) {
  const expCols = targetDb.prepare('PRAGMA table_info(exp_events)').all() as Array<{ name: string; type: string; dflt_value: string | null }>;
  const idCol = expCols.find((c) => c.name === 'id');
  const createdCol = expCols.find((c) => c.name === 'created_at');
  const needsExpMigration = Boolean(idCol && (idCol.type.toUpperCase() !== 'INTEGER' || !createdCol?.dflt_value));
  const ulpCols = targetDb.prepare('PRAGMA table_info(user_level_progress)').all() as Array<{ name: string }>;
  const needsUlpMigration = ulpCols.length > 0 && !ulpCols.some((c) => c.name === 'stage');

  if ((needsExpMigration || needsUlpMigration) && targetDb === db && fs.existsSync(dbPath)) {
    fs.copyFileSync(dbPath, `${dbPath}.bak-${Date.now()}`);
  }
}

export function migrateSchema(targetDb: any): void {
  backupDatabaseIfNeeded(targetDb);
  targetDb.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT,
      avatar_id TEXT,
      birth_year INTEGER,
      stage TEXT CHECK (stage IN ('SD','SMP','SMA','KULIAH','KERJA')),
      grade INTEGER,
      stage_changed_at TEXT,
      onboarding_step TEXT NOT NULL DEFAULT 'AGE',
      onboarding_completed_at TEXT,
      consent_status TEXT NOT NULL DEFAULT 'PENDING'
        CHECK (consent_status IN ('NOT_REQUIRED','PENDING','GRANTED')),
      consent_method TEXT
    );

    CREATE TABLE IF NOT EXISTS auth_tokens (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_stage_state (
      user_id TEXT NOT NULL,
      stage TEXT NOT NULL,
      start_level INTEGER NOT NULL CHECK (start_level BETWEEN 0 AND 10),
      placement_score INTEGER,
      grade_at_entry INTEGER,
      entered_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, stage)
    );

    CREATE TABLE IF NOT EXISTS stage_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      from_stage TEXT,
      to_stage TEXT NOT NULL,
      changed_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS exp_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      source TEXT NOT NULL CHECK (source IN ('CORRECT_ANSWERS','LEVEL_PASS_BONUS','PARTICIPATION','REPEAT_PRACTICE')),
      amount INTEGER NOT NULL CHECK (amount > 0),
      session_id TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (session_id, source)
    );
    CREATE INDEX IF NOT EXISTS idx_exp_events_user ON exp_events (user_id, created_at);

    CREATE TABLE IF NOT EXISTS test_sessions (
      session_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      stage TEXT NOT NULL DEFAULT 'SD',
      purpose TEXT NOT NULL DEFAULT 'LEVEL',
      category TEXT NOT NULL,
      level INTEGER NOT NULL,
      question_count INTEGER NOT NULL,
      seed TEXT NOT NULL,
      created_at TEXT NOT NULL,
      submitted_at TEXT,
      result_json TEXT
    );

    CREATE TABLE IF NOT EXISTS session_answers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT NOT NULL,
      question_id TEXT NOT NULL,
      prompt_text TEXT NOT NULL,
      user_answer TEXT NOT NULL,
      correct_answer TEXT,
      is_correct INTEGER NOT NULL,
      response_time_ms INTEGER,
      explanation TEXT,
      UNIQUE (session_id, question_id)
    );
  `);

  // Migrate test_sessions & session_answers columns if upgrading from older DB
  const sessionCols = targetDb.prepare('PRAGMA table_info(test_sessions)').all() as Array<{ name: string }>;
  const answerCols = targetDb.prepare('PRAGMA table_info(session_answers)').all() as Array<{ name: string }>;
  const addColIfMissing = (table: string, cols: Array<{ name: string }>, colName: string, def: string) => {
    if (!cols.some((c) => c.name === colName)) {
      try {
        targetDb.exec(`ALTER TABLE ${table} ADD COLUMN ${colName} ${def}`);
      } catch {
        // Ignore if another parallel process added the column first
      }
    }
  };
  addColIfMissing('session_answers', answerCols, 'explanation', 'TEXT');
  const userCols = targetDb.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
  addColIfMissing('users', userCols, 'recovery_code_hash', 'TEXT');
  addColIfMissing('test_sessions', sessionCols, 'stage', "TEXT NOT NULL DEFAULT 'SD'");
  addColIfMissing('test_sessions', sessionCols, 'purpose', "TEXT NOT NULL DEFAULT 'LEVEL'");
  addColIfMissing('test_sessions', sessionCols, 'submitted_at', 'TEXT');
  addColIfMissing('test_sessions', sessionCols, 'result_json', 'TEXT');

  // Migrate auth_tokens to hashed + expires_at if old schema exists
  const authCols = targetDb.prepare('PRAGMA table_info(auth_tokens)').all() as Array<{ name: string }>;
  if (authCols.some((c) => c.name === 'token') && !authCols.some((c) => c.name === 'token_hash')) {
    targetDb.exec(`
      DROP TABLE auth_tokens;
      CREATE TABLE auth_tokens (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        expires_at TEXT NOT NULL
      );
    `);
  }

  // Ensure exp_events matches migration-exp-ledger.sql in a single transaction
  const expCols = targetDb.prepare('PRAGMA table_info(exp_events)').all() as Array<{ name: string; type: string; dflt_value: string | null }>;
  const idCol = expCols.find((c) => c.name === 'id');
  const createdCol = expCols.find((c) => c.name === 'created_at');
  if (idCol && (idCol.type.toUpperCase() !== 'INTEGER' || !createdCol?.dflt_value)) {
    targetDb.exec('BEGIN IMMEDIATE');
    try {
      targetDb.exec(`
        CREATE TABLE exp_events_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id TEXT NOT NULL,
          source TEXT NOT NULL CHECK (source IN ('CORRECT_ANSWERS','LEVEL_PASS_BONUS','PARTICIPATION','REPEAT_PRACTICE')),
          amount INTEGER NOT NULL CHECK (amount > 0),
          session_id TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          UNIQUE (session_id, source)
        );
        DROP TABLE exp_events;
        ALTER TABLE exp_events_new RENAME TO exp_events;
        CREATE INDEX IF NOT EXISTS idx_exp_events_user ON exp_events (user_id, created_at);
      `);
      targetDb.exec('COMMIT');
    } catch (err) {
      targetDb.exec('ROLLBACK');
      throw err;
    }
  }

  // Migrate user_level_progress to include stage in PRIMARY KEY
  const ulpCols = targetDb.prepare('PRAGMA table_info(user_level_progress)').all() as Array<{ name: string }>;
  if (ulpCols.length === 0) {
    targetDb.exec(`
      CREATE TABLE user_level_progress (
        user_id TEXT NOT NULL,
        stage TEXT NOT NULL DEFAULT 'SD',
        category TEXT NOT NULL,
        level INTEGER NOT NULL CHECK (level BETWEEN 0 AND 10),
        best_score REAL NOT NULL DEFAULT 0,
        stars INTEGER NOT NULL DEFAULT 0 CHECK (stars BETWEEN 0 AND 3),
        passed INTEGER NOT NULL DEFAULT 0,
        attempts INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (user_id, stage, category, level)
      );
    `);
  } else if (!ulpCols.some((c) => c.name === 'stage')) {
    const hasPassed = ulpCols.some((c) => c.name === 'passed');
    targetDb.exec(`
      CREATE TABLE user_level_progress_new (
        user_id TEXT NOT NULL,
        stage TEXT NOT NULL DEFAULT 'SD',
        category TEXT NOT NULL,
        level INTEGER NOT NULL CHECK (level BETWEEN 0 AND 10),
        best_score REAL NOT NULL DEFAULT 0,
        stars INTEGER NOT NULL DEFAULT 0 CHECK (stars BETWEEN 0 AND 3),
        passed INTEGER NOT NULL DEFAULT 0,
        attempts INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (user_id, stage, category, level)
      );
      INSERT INTO user_level_progress_new (user_id, stage, category, level, best_score, stars, passed, attempts)
      SELECT user_id, 'SD', category, level, best_score, stars,
        ${hasPassed ? 'passed' : 'CASE WHEN best_score >= 70 THEN 1 ELSE 0 END'},
        attempts
      FROM user_level_progress;
      DROP TABLE user_level_progress;
      ALTER TABLE user_level_progress_new RENAME TO user_level_progress;
    `);
  }
}

migrateSchema(db);

const CATEGORIES: TestCategory[] = ['COGNITIVE', 'ACCURACY', 'PROJECTIVE', 'SITUATIONAL'];
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

function ensureUserRow(userId: string) {
  db.prepare(`INSERT OR IGNORE INTO users (id, stage, onboarding_step) VALUES (?, 'SD', 'AGE')`).run(userId);
  return db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as any;
}

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function createAuthSession(): { userId: string; token: string; expiresAt: string } {
  const userId = uuidv4();
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + THIRTY_DAYS_MS).toISOString();
  ensureUserRow(userId);
  db.prepare('INSERT INTO auth_tokens (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
    .run(hashToken(token), userId, expiresAt);
  return { userId, token, expiresAt };
}

export function verifyAuthToken(rawToken: string): { userId: string } | { expired: true } | null {
  const row = db
    .prepare('SELECT user_id, expires_at FROM auth_tokens WHERE token_hash = ?')
    .get(hashToken(rawToken)) as { user_id: string; expires_at: string } | undefined;
  if (!row) return null;
  if (Date.now() > Date.parse(row.expires_at)) return { expired: true };
  return { userId: row.user_id };
}

function getTotalExp(userId: string): number {
  const row = db
    .prepare('SELECT COALESCE(SUM(amount), 0) AS total FROM exp_events WHERE user_id = ?')
    .get(userId) as { total: number };
  return row?.total ?? 0;
}

function getRepeatExpToday(userId: string): number {
  const row = db
    .prepare(
      `SELECT COALESCE(SUM(amount), 0) AS total FROM exp_events
       WHERE user_id = ? AND source = 'REPEAT_PRACTICE'
         AND date(created_at, '+7 hours') = date('now', '+7 hours')`,
    )
    .get(userId) as { total: number };
  return row?.total ?? 0;
}

function getStartLevelForStage(userId: string, stage: Stage): number {
  const row = db
    .prepare('SELECT start_level FROM user_stage_state WHERE user_id = ? AND stage = ?')
    .get(userId, stage) as { start_level: number } | undefined;
  return row ? row.start_level : 0;
}

export function getProfile(userId: string) {
  const user = ensureUserRow(userId);
  const stageStates = db
    .prepare('SELECT stage, start_level AS startLevel, placement_score AS placementScore FROM user_stage_state WHERE user_id = ?')
    .all(userId);
  return {
    id: user.id,
    displayName: user.name,
    avatarId: user.avatar_id,
    birthYear: user.birth_year,
    stage: (user.stage || 'SD') as Stage,
    grade: user.grade,
    stageChangedAt: user.stage_changed_at,
    onboardingStep: user.onboarding_step,
    onboardingCompletedAt: user.onboarding_completed_at,
    consentStatus: user.consent_status,
    stageStates,
  };
}

export function handleOnboardingStep(
  userId: string,
  body: {
    step: string;
    birthYear?: number;
    stage?: Stage;
    grade?: number;
    displayName?: string;
    avatarId?: string;
    consentAccepted?: boolean;
  },
) {
  const user = ensureUserRow(userId);
  const currentYear = new Date().getUTCFullYear();
  let nextStep = user.onboarding_step;

  if (body.step === 'AGE') {
    const birthYear = Number(body.birthYear);
    const age = currentYear - birthYear;
    if (!Number.isInteger(birthYear) || age < 6 || age > 100) {
      throw new ApiError(400, 'INVALID_AGE', 'Aplikasi ini untuk usia 6 tahun ke atas.');
    }
    const consentStatus = age < 19 ? 'PENDING' : 'NOT_REQUIRED';
    nextStep = age < 19 ? 'CONSENT' : 'STAGE';
    db.prepare('UPDATE users SET birth_year = ?, consent_status = ?, onboarding_step = ? WHERE id = ?')
      .run(birthYear, consentStatus, nextStep, userId);

    return {
      profile: getProfile(userId),
      nextStep,
      suggestedStage: suggestStageByAge(age),
    };
  }

  if (body.step === 'CONSENT') {
    if (!body.consentAccepted) {
      throw new ApiError(400, 'CONSENT_REQUIRED', 'Persetujuan orang tua diperlukan untuk melanjutkan.');
    }
    nextStep = 'STAGE';
    db.prepare("UPDATE users SET consent_status = 'GRANTED', consent_method = 'SIMULATED', onboarding_step = ? WHERE id = ?")
      .run(nextStep, userId);
    return { profile: getProfile(userId), nextStep };
  }

  if (body.step === 'STAGE') {
    const stage = body.stage;
    if (!stage || !STAGE_ORDER.includes(stage)) {
      throw new ApiError(400, 'INVALID_STAGE', 'Tahap tidak valid.');
    }
    const needsGrade = STAGE_CONFIG[stage].grades.length > 0;
    nextStep = needsGrade ? 'GRADE' : 'PROFILE';
    db.prepare('UPDATE users SET stage = ?, grade = NULL, onboarding_step = ? WHERE id = ?')
      .run(stage, nextStep, userId);

    if (!needsGrade) {
      const startLevel = getDefaultStartLevel(stage, null);
      db.prepare(`
        INSERT INTO user_stage_state (user_id, stage, start_level, grade_at_entry)
        VALUES (?, ?, ?, NULL)
        ON CONFLICT(user_id, stage) DO NOTHING
      `).run(userId, stage, startLevel);
    }

    const age = user.birth_year ? currentYear - user.birth_year : null;
    const suggested = age ? suggestStageByAge(age) : null;
    return {
      profile: getProfile(userId),
      nextStep,
      stageMismatchHint: suggested && suggested !== stage ? `Biasanya tahap ini sesuai untuk jenjang ${suggested}.` : null,
    };
  }

  if (body.step === 'GRADE') {
    const stage = (user.stage || 'SD') as Stage;
    const allowed = STAGE_CONFIG[stage].grades;
    const grade = Number(body.grade);
    if (!allowed.includes(grade)) {
      throw new ApiError(400, 'INVALID_GRADE', `Kelas tidak sesuai untuk tahap ${stage}.`);
    }
    nextStep = 'PROFILE';
    const startLevel = getDefaultStartLevel(stage, grade);
    db.prepare('UPDATE users SET grade = ?, onboarding_step = ? WHERE id = ?').run(grade, nextStep, userId);
    db.prepare(`
      INSERT INTO user_stage_state (user_id, stage, start_level, grade_at_entry)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(user_id, stage) DO UPDATE SET start_level = excluded.start_level, grade_at_entry = excluded.grade_at_entry
    `).run(userId, stage, startLevel, grade);

    return { profile: getProfile(userId), nextStep, recommendedStartLevel: startLevel };
  }

  if (body.step === 'PROFILE') {
    const name = String(body.displayName || '').trim();
    if (name.length < 2 || name.length > 20) {
      throw new ApiError(400, 'INVALID_NAME', 'Nama panggilan harus 2–20 karakter.');
    }
    nextStep = 'PLACEMENT';
    db.prepare('UPDATE users SET name = ?, avatar_id = ?, onboarding_step = ? WHERE id = ?')
      .run(name, body.avatarId || null, nextStep, userId);
    return { profile: getProfile(userId), nextStep };
  }

  if (body.step === 'COMPLETE') {
    nextStep = 'DONE';
    db.prepare("UPDATE users SET onboarding_step = 'DONE', onboarding_completed_at = ? WHERE id = ?")
      .run(new Date().toISOString(), userId);
    return { profile: getProfile(userId), nextStep };
  }

  throw new ApiError(400, 'INVALID_STEP', 'Langkah onboarding tidak dikenal.');
}

export function updateGrade(userId: string, grade: number) {
  const user = ensureUserRow(userId);
  const stage = (user.stage || 'SD') as Stage;
  const allowed = STAGE_CONFIG[stage].grades;
  if (!allowed.includes(grade)) {
    throw new ApiError(400, 'INVALID_GRADE', `Kelas ${grade} tidak valid untuk tahap ${stage}.`);
  }
  db.prepare('UPDATE users SET grade = ? WHERE id = ?').run(grade, userId);
  return getProfile(userId);
}

export function changeStage(userId: string, toStage: Stage, grade?: number) {
  if (!STAGE_ORDER.includes(toStage)) {
    throw new ApiError(400, 'INVALID_STAGE', 'Tahap tidak valid.');
  }
  const user = ensureUserRow(userId);
  const fromStage = (user.stage || 'SD') as Stage;

  if (user.stage_changed_at) {
    const elapsed = Date.now() - Date.parse(user.stage_changed_at);
    if (elapsed < THIRTY_DAYS_MS) {
      const nextAllowedAt = new Date(Date.parse(user.stage_changed_at) + THIRTY_DAYS_MS).toISOString();
      throw new ApiError(
        409,
        'STAGE_CHANGE_COOLDOWN',
        'Tahap baru dapat diubah kembali setelah jeda 30 hari.',
        { nextAllowedAt },
      );
    }
  }

  const allowedGrades = STAGE_CONFIG[toStage].grades;
  let finalGrade: number | null = null;
  if (allowedGrades.length > 0) {
    finalGrade = grade && allowedGrades.includes(grade) ? grade : allowedGrades[0];
  }

  const nowIso = new Date().toISOString();
  const existingState = db
    .prepare('SELECT start_level FROM user_stage_state WHERE user_id = ? AND stage = ?')
    .get(userId, toStage) as { start_level: number } | undefined;

  let placementOffered = false;
  let startLevel = existingState?.start_level;

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('INSERT INTO stage_history (user_id, from_stage, to_stage, changed_at) VALUES (?, ?, ?, ?)')
      .run(userId, fromStage, toStage, nowIso);

    db.prepare('UPDATE users SET stage = ?, grade = ?, stage_changed_at = ? WHERE id = ?')
      .run(toStage, finalGrade, nowIso, userId);

    if (!existingState) {
      startLevel = getDefaultStartLevel(toStage, finalGrade);
      db.prepare('INSERT INTO user_stage_state (user_id, stage, start_level, grade_at_entry) VALUES (?, ?, ?, ?)')
        .run(userId, toStage, startLevel, finalGrade);
      placementOffered = true;
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return {
    profile: getProfile(userId),
    startLevels: {
      COGNITIVE: startLevel ?? 0,
      ACCURACY: startLevel ?? 0,
      SITUATIONAL: startLevel ?? 0,
      PROJECTIVE: 0,
    },
    direction: compareStages(fromStage, toStage),
    placementOffered,
  };
}

function computeDailyStreak(userId: string): number {
  const rows = db
    .prepare(
      `SELECT DISTINCT substr(submitted_at, 1, 10) AS day
       FROM test_sessions
       WHERE user_id = ? AND purpose = 'LEVEL' AND submitted_at IS NOT NULL
       ORDER BY day DESC`,
    )
    .all(userId) as Array<{ day: string }>;

  if (rows.length === 0) return 0;

  const toDayNum = (isoDate: string) => Math.floor(Date.parse(`${isoDate}T00:00:00Z`) / 86_400_000);
  const todayNum = toDayNum(new Date().toISOString().slice(0, 10));
  const latestNum = toDayNum(rows[0].day);
  if (todayNum - latestNum > 1) return 0;

  let streak = 1;
  let prev = latestNum;
  for (let i = 1; i < rows.length; i++) {
    const curr = toDayNum(rows[i].day);
    if (prev - curr === 1) {
      streak++;
      prev = curr;
    } else if (curr < prev) {
      break;
    }
  }
  return streak;
}

export function getOrCreateProgress(userId: string): UserProgress {
  const user = ensureUserRow(userId);
  const stage = (user.stage || 'SD') as Stage;
  const startLevel = getStartLevelForStage(userId, stage);

  const levels: Record<TestCategory, number> = {
    COGNITIVE: startLevel,
    ACCURACY: startLevel,
    PROJECTIVE: 0,
    SITUATIONAL: startLevel,
  };
  const levelStars: Record<TestCategory, Record<number, number>> = {
    COGNITIVE: {},
    ACCURACY: {},
    PROJECTIVE: {},
    SITUATIONAL: {},
  };

  const rows = db
    .prepare('SELECT category, level, stars, passed FROM user_level_progress WHERE user_id = ? AND stage = ?')
    .all(userId, stage) as Array<{ category: TestCategory; level: number; stars: number; passed: number }>;

  for (const row of rows) {
    if (!CATEGORIES.includes(row.category)) continue;
    levelStars[row.category][row.level] = row.stars;
    if (row.passed === 1 && row.level >= levels[row.category] && levels[row.category] < 10) {
      levels[row.category] = Math.min(10, row.level + 1);
    }
  }

  const rawProfile = profileFromTotalExp(getTotalExp(userId));
  const stageTierLabel = getTierLabel(stage, rawProfile.tierIndex);
  const icons = STAGE_CONFIG[stage].tierIcons;

  return {
    userId,
    stage,
    levels,
    levelStars,
    profile: {
      totalExp: rawProfile.totalExp,
      profileLevel: rawProfile.profileLevel,
      tierIndex: rawProfile.tierIndex,
      tier: stageTierLabel,
      tierIcon: icons ? icons[rawProfile.tierIndex] : null,
      expInLevel: rawProfile.expInLevel,
      nextLevelExp: rawProfile.nextLevelExp,
      streakDays: computeDailyStreak(userId),
    },
  };
}

export function createTestSession(
  userId: string,
  category: TestCategory,
  level: number,
  count = 5,
  purpose: SessionPurpose = 'LEVEL',
): { sessionId: string; stage: Stage; purpose: SessionPurpose; category: TestCategory; level: number; questions: Omit<Question, 'correctAnswer' | 'explanation'>[] } {
  const user = ensureUserRow(userId);
  const stage = (user.stage || 'SD') as Stage;
  const sessionId = uuidv4();
  const seed = uuidv4();
  const safeLevel = Math.max(0, Math.min(10, level));

  const fullPacket =
    purpose === 'PLACEMENT'
      ? generatePlacementPacket(stage, getDefaultStartLevel(stage, user.grade), seed)
      : generateQuestionPacket(category, safeLevel, count, seed, stage);

  db.prepare(`
    INSERT INTO test_sessions (session_id, user_id, stage, purpose, category, level, question_count, seed, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(sessionId, userId, stage, purpose, purpose === 'PLACEMENT' ? 'COGNITIVE' : category, safeLevel, fullPacket.length, seed, new Date().toISOString());

  const questions = fullPacket.map(({ correctAnswer: _hidden, explanation: _hiddenExp, ...rest }) => rest);
  return { sessionId, stage, purpose, category: purpose === 'PLACEMENT' ? 'COGNITIVE' : category, level: safeLevel, questions };
}

function buildSessionInsight(
  category: TestCategory,
  score: number,
  answers: SubmitAnswer[],
): SessionInsight {
  const times = answers.map((a) => a.responseTimeMs).filter((t): t is number => typeof t === 'number' && t > 0);
  const avgMs = times.length > 0 ? Math.round(times.reduce((s, v) => s + v, 0) / times.length) : null;
  const avgSec = avgMs != null ? (avgMs / 1000).toFixed(1) : null;

  if (category === 'PROJECTIVE') {
    const durText = avgSec ? `Kamu meluangkan sekitar ${avgSec} detik untuk mengekspresikan gambar ini.` : 'Kamu telah menyelesaikan sesi menggambar proyektif.';
    return {
      title: 'Refleksi Ekspresi Visual',
      summary: `${durText} Latihan ini melatih ketekunan, koordinasi visual, dan keberanian menuangkan ide secara bebas.`,
      suggestion: 'Coba eksplorasi variasi warna dan detail lebih kaya pada level berikutnya. (Catatan: ini refleksi latihan, bukan diagnosis psikologis.)',
    };
  }

  if (category === 'SITUATIONAL') {
    if (score >= 80) {
      return {
        title: 'Pengambilan Keputusan Konstruktif',
        summary: 'Pilihan responsmu menunjukkan kecenderungan menyelesaikan masalah secara tenang, terstruktur, dan kolaboratif.',
        suggestion: 'Pertahankan pola pikir ini dan coba skenario pada level lebih tinggi untuk tantangan yang lebih kompleks.',
      };
    }
    return {
      title: 'Refleksi Situasi',
      summary: 'Beberapa skenario memiliki alternatif solusi yang lebih kolaboratif atau terukur.',
      suggestion: 'Buka ringkasan evaluasi di bawah untuk membandingkan pertimbangan di tiap situasi.',
    };
  }

  const timeInfo = avgSec ? ` dengan rata-rata ${avgSec} detik per soal` : '';
  if (score >= 85 && avgMs != null && avgMs < 6000) {
    return {
      title: 'Cepat dan Akurat',
      summary: `Skor ${Math.round(score)}%${timeInfo} menunjukkan pemahaman pola dan ketelitian yang sangat baik.`,
      suggestion: 'Kamu siap melanjutkan ke level berikutnya untuk tantangan lebih tinggi.',
    };
  }
  if (score >= 70) {
    return {
      title: 'Teliti dan Terukur',
      summary: `Skor ${Math.round(score)}%${timeInfo} menunjukkan ketelitian yang baik saat membaca soal.`,
      suggestion: 'Lanjutkan ke level berikutnya, atau ulangi level ini untuk melatih kecepatan dan meraih 3 bintang.',
    };
  }
  if (avgMs != null && avgMs < 4000) {
    return {
      title: 'Perlu Lebih Tenang',
      summary: `Rata-rata waktu jawab cukup cepat (${avgSec} detik/soal), namun akurasi masih ${Math.round(score)}%.`,
      suggestion: 'Luangkan 1–2 detik ekstra untuk memeriksa detail pola sebelum memilih jawaban, lalu pelajari pembahasannya.',
    };
  }
  return {
    title: 'Fokus Penguatan Pola',
    summary: `Skor saat ini ${Math.round(score)}%${timeInfo}. Beberapa pola masih memerlukan latihan tambahan.`,
    suggestion: 'Pelajari pembahasan pada ringkasan evaluasi di bawah, lalu coba ulangi level ini.',
  };
}

export function evaluateSessionSubmission(
  sessionId: string,
  answers: SubmitAnswer[],
  _idempotencyKey?: string,
  requestUserId?: string,
): SubmitResult {
  const session = db
    .prepare('SELECT user_id, stage, purpose, category, level, question_count, seed, created_at, submitted_at, result_json FROM test_sessions WHERE session_id = ?')
    .get(sessionId) as
    | {
        user_id: string;
        stage: Stage;
        purpose: SessionPurpose;
        category: TestCategory;
        level: number;
        question_count: number;
        seed: string;
        created_at: string;
        submitted_at: string | null;
        result_json: string | null;
      }
    | undefined;

  if (!session) {
    throw new ApiError(404, 'SESSION_NOT_FOUND', 'Sesi tidak ditemukan.');
  }
  if (requestUserId && session.user_id !== requestUserId) {
    throw new ApiError(403, 'SESSION_OWNER_MISMATCH', 'Sesi bukan milik pengguna ini.');
  }
  if (session.submitted_at && session.result_json) {
    return JSON.parse(session.result_json) as SubmitResult;
  }

  const SESSION_TTL_MS = 2 * 60 * 60 * 1000;
  if (Date.now() - Date.parse(session.created_at) > SESSION_TTL_MS) {
    throw new ApiError(410, 'SESSION_EXPIRED', 'Sesi sudah kedaluwarsa.');
  }

  const { user_id: userId, stage, purpose, category, level, question_count: count, seed } = session;
  const user = ensureUserRow(userId);
  const baseStart = getDefaultStartLevel(stage, user.grade);

  const reconstructed =
    purpose === 'PLACEMENT'
      ? generatePlacementPacket(stage, baseStart, seed)
      : generateQuestionPacket(category, level, count, seed, stage);

  const answerMap = new Map(reconstructed.map((q) => [q.id, q.correctAnswer]));
  let correctCount = 0;
  for (const ans of answers) {
    const expected = answerMap.get(ans.questionId);
    if (expected && expected === ans.answer) {
      correctCount++;
    }
  }

  if (purpose === 'PLACEMENT') {
    const delta = correctCount <= 2 ? -1 : correctCount <= 4 ? 0 : 1;
    const recommendedStartLevel = Math.max(0, Math.min(10, baseStart + delta));
    const beforeExp = getTotalExp(userId);
    const prof = profileFromTotalExp(beforeExp);

    const result: SubmitResult = {
      category: 'COGNITIVE',
      level: recommendedStartLevel,
      score: Math.round((correctCount / reconstructed.length) * 100),
      passed: true,
      unlockedLevel: recommendedStartLevel,
      stars: 0,
      gainedExp: 0,
      profileLevel: prof.profileLevel,
      tierIndex: prof.tierIndex,
      tier: getTierLabel(stage, prof.tierIndex),
      leveledUpProfile: false,
      tierChanged: false,
      previousTier: getTierLabel(stage, prof.tierIndex),
      feedback: `Rekomendasi level awal kamu adalah Level ${recommendedStartLevel}.`,
      recommendedStartLevel,
    };

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(`
        INSERT INTO user_stage_state (user_id, stage, start_level, placement_score, grade_at_entry)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(user_id, stage) DO UPDATE SET
          start_level = excluded.start_level,
          placement_score = excluded.placement_score
      `).run(userId, stage, recommendedStartLevel, correctCount, user.grade);

      db.prepare('UPDATE test_sessions SET submitted_at = ?, result_json = ? WHERE session_id = ?')
        .run(new Date().toISOString(), JSON.stringify(result), sessionId);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    return result;
  }

  const prevRow = db
    .prepare('SELECT best_score, passed FROM user_level_progress WHERE user_id = ? AND stage = ? AND category = ? AND level = ?')
    .get(userId, stage, category, level) as { best_score: number; passed: number } | undefined;

  const repeatExpUsedToday = getRepeatExpToday(userId);
  const award = computeAward({
    category: category as Category,
    correctCount,
    totalQuestions: reconstructed.length,
    completed: true,
    previous: {
      passedBefore: prevRow ? prevRow.passed === 1 : false,
      bestScorePct: prevRow ? prevRow.best_score : null,
    },
    repeatExpUsedToday,
  });

  const totalBefore = getTotalExp(userId);

  db.exec('BEGIN IMMEDIATE');
  try {
    for (const ev of award.events) {
      db.prepare(`
        INSERT OR IGNORE INTO exp_events (user_id, source, amount, session_id)
        VALUES (?, ?, ?, ?)
      `).run(userId, ev.source, ev.amount, sessionId);
    }

    const scoreForDb = award.scorePct ?? (award.passed ? 100 : 0);
    db.prepare(`
      INSERT INTO user_level_progress (user_id, stage, category, level, best_score, stars, passed, attempts)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1)
      ON CONFLICT(user_id, stage, category, level) DO UPDATE SET
        best_score = MAX(user_level_progress.best_score, excluded.best_score),
        stars = MAX(user_level_progress.stars, excluded.stars),
        passed = MAX(user_level_progress.passed, excluded.passed),
        attempts = user_level_progress.attempts + 1,
        updated_at = datetime('now')
    `).run(userId, stage, category, level, scoreForDb, award.stars, award.passed ? 1 : 0);

    for (const q of reconstructed) {
      const userAns = answers.find((a) => a.questionId === q.id);
      const ansText = userAns?.answer ?? '';
      const isCorrect = category === 'PROJECTIVE' ? 1 : q.correctAnswer === ansText ? 1 : 0;
      db.prepare(`
        INSERT OR IGNORE INTO session_answers (session_id, question_id, prompt_text, user_answer, correct_answer, is_correct, response_time_ms, explanation)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(sessionId, q.id, q.promptText, ansText, q.correctAnswer ?? null, isCorrect, userAns?.responseTimeMs ?? null, q.explanation ?? null);
    }

    const reviewItems: ReviewItem[] = reconstructed.map((q) => {
      const userAns = answers.find((a) => a.questionId === q.id);
      const ansText = userAns?.answer ?? '';
      const isCorrect = category === 'PROJECTIVE' ? true : q.correctAnswer === ansText;
      return {
        questionId: q.id,
        promptText: q.promptText,
        userAnswer: ansText,
        correctAnswer: q.correctAnswer ?? null,
        isCorrect,
        responseTimeMs: userAns?.responseTimeMs ?? null,
        explanation: q.explanation ?? null,
      };
    });

    const gainedActual = getTotalExp(userId) - totalBefore;
    const gainInfo = applyGain(totalBefore, gainedActual);
    const updatedProgress = getOrCreateProgress(userId);

    const result: SubmitResult = {
      category,
      level,
      score: scoreForDb,
      passed: award.passed,
      unlockedLevel: updatedProgress.levels[category],
      stars: award.stars,
      gainedExp: gainedActual,
      profileLevel: gainInfo.profile.profileLevel,
      tierIndex: gainInfo.profile.tierIndex,
      tier: getTierLabel(stage, gainInfo.profile.tierIndex),
      leveledUpProfile: gainInfo.leveledUpProfile,
      tierChanged: gainInfo.tierChanged,
      previousTier: getTierLabel(stage, gainInfo.previousTierIndex),
      feedback: award.passed
        ? 'Level selesai. Level berikutnya telah terbuka.'
        : 'Belum mencapai batas lulus (70%). Anda dapat mengulang kapan saja.',
      reviewItems,
      insight: buildSessionInsight(category, scoreForDb, answers),
    };

    db.prepare('UPDATE test_sessions SET submitted_at = ?, result_json = ? WHERE session_id = ?')
      .run(new Date().toISOString(), JSON.stringify(result), sessionId);

    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function getSessionHistory(userId: string, limit = 20) {
  const rows = db
    .prepare(
      `SELECT session_id, stage, category, level, submitted_at, result_json
       FROM test_sessions
       WHERE user_id = ? AND purpose = 'LEVEL' AND submitted_at IS NOT NULL
       ORDER BY submitted_at DESC
       LIMIT ?`,
    )
    .all(userId, limit) as Array<{
    session_id: string;
    stage: Stage;
    category: TestCategory;
    level: number;
    submitted_at: string;
    result_json: string;
  }>;

  const sessions = rows.map((r) => {
    const parsed = JSON.parse(r.result_json) as SubmitResult;
    return {
      sessionId: r.session_id,
      stage: r.stage,
      category: r.category,
      level: r.level,
      score: parsed.score,
      passed: parsed.passed,
      stars: parsed.stars,
      gainedExp: parsed.gainedExp,
      submittedAt: r.submitted_at,
    };
  });

  const summaryByCategory: Record<TestCategory, { totalSessions: number; avgScore: number; passCount: number }> = {
    COGNITIVE: { totalSessions: 0, avgScore: 0, passCount: 0 },
    ACCURACY: { totalSessions: 0, avgScore: 0, passCount: 0 },
    PROJECTIVE: { totalSessions: 0, avgScore: 0, passCount: 0 },
    SITUATIONAL: { totalSessions: 0, avgScore: 0, passCount: 0 },
  };

  const scoreSums: Record<TestCategory, number> = { COGNITIVE: 0, ACCURACY: 0, PROJECTIVE: 0, SITUATIONAL: 0 };
  for (const s of sessions) {
    const bucket = summaryByCategory[s.category];
    if (!bucket) continue;
    bucket.totalSessions++;
    scoreSums[s.category] += s.score;
    if (s.passed) bucket.passCount++;
  }
  for (const cat of CATEGORIES) {
    const b = summaryByCategory[cat];
    if (b.totalSessions > 0) {
      b.avgScore = Math.round(scoreSums[cat] / b.totalSessions);
    }
  }

  return { summaryByCategory, sessions };
}

export function getSessionReview(userId: string, sessionId: string) {
  const session = db
    .prepare('SELECT session_id, user_id, stage, category, level, submitted_at, result_json FROM test_sessions WHERE session_id = ?')
    .get(sessionId) as
    | { session_id: string; user_id: string; stage: Stage; category: TestCategory; level: number; submitted_at: string | null; result_json: string | null }
    | undefined;

  if (!session) {
    throw new ApiError(404, 'SESSION_NOT_FOUND', 'Sesi tidak ditemukan.');
  }
  if (session.user_id !== userId) {
    throw new ApiError(403, 'SESSION_OWNER_MISMATCH', 'Sesi bukan milik pengguna ini.');
  }

  const items = db
    .prepare(
      `SELECT question_id AS questionId, prompt_text AS promptText, user_answer AS userAnswer,
              correct_answer AS correctAnswer, is_correct AS isCorrectInt, response_time_ms AS responseTimeMs,
              explanation
       FROM session_answers
       WHERE session_id = ?
       ORDER BY id ASC`,
    )
    .all(sessionId) as Array<{
    questionId: string;
    promptText: string;
    userAnswer: string;
    correctAnswer: string | null;
    isCorrectInt: number;
    responseTimeMs: number | null;
    explanation: string | null;
  }>;

  return {
    sessionId: session.session_id,
    stage: session.stage,
    category: session.category,
    level: session.level,
    submittedAt: session.submitted_at,
    result: session.result_json ? (JSON.parse(session.result_json) as SubmitResult) : null,
    items: items.map((it) => ({
      questionId: it.questionId,
      promptText: it.promptText,
      userAnswer: it.userAnswer,
      correctAnswer: it.correctAnswer,
      isCorrect: it.isCorrectInt === 1,
      responseTimeMs: it.responseTimeMs,
      explanation: it.explanation ?? null,
    })),
  };
}

export function getAdminOverview() {
  const userCounts = db
    .prepare(
      `SELECT COUNT(*) AS totalUsers,
              SUM(CASE WHEN onboarding_step = 'DONE' THEN 1 ELSE 0 END) AS completedOnboarding,
              SUM(CASE WHEN consent_status = 'GRANTED' THEN 1 ELSE 0 END) AS consentGranted,
              SUM(CASE WHEN consent_status = 'PENDING' THEN 1 ELSE 0 END) AS consentPending
       FROM users`,
    )
    .get() as {
      totalUsers: number;
      completedOnboarding: number | null;
      consentGranted: number | null;
      consentPending: number | null;
    };

  const onboardingStepsRows = db
    .prepare('SELECT onboarding_step, COUNT(*) AS cnt FROM users GROUP BY onboarding_step')
    .all() as Array<{ onboarding_step: string; cnt: number }>;
  const onboardingFunnel: Record<string, number> = {
    AGE: 0,
    CONSENT: 0,
    STAGE: 0,
    GRADE: 0,
    PROFILE: 0,
    PLACEMENT: 0,
    DONE: 0,
  };
  for (const r of onboardingStepsRows) {
    onboardingFunnel[r.onboarding_step] = r.cnt;
  }

  const stageRows = db
    .prepare('SELECT stage, COUNT(*) AS cnt FROM users GROUP BY stage')
    .all() as Array<{ stage: string; cnt: number }>;

  const usersByStage: Record<Stage, number> = { SD: 0, SMP: 0, SMA: 0, KULIAH: 0, KERJA: 0 };
  for (const r of stageRows) {
    if (r.stage in usersByStage) {
      usersByStage[r.stage as Stage] = r.cnt;
    }
  }

  const sessionRows = db
    .prepare(
      `SELECT ts.session_id, ts.user_id, u.name AS display_name, ts.stage, ts.category, ts.level, ts.submitted_at, ts.result_json
       FROM test_sessions ts
       LEFT JOIN users u ON u.id = ts.user_id
       WHERE ts.purpose = 'LEVEL' AND ts.submitted_at IS NOT NULL AND ts.result_json IS NOT NULL
       ORDER BY ts.submitted_at DESC`,
    )
    .all() as Array<{
    session_id: string;
    user_id: string;
    display_name: string | null;
    stage: Stage;
    category: TestCategory;
    level: number;
    submitted_at: string;
    result_json: string;
  }>;

  const byCategory: Record<TestCategory, { totalSessions: number; avgScore: number; passCount: number; passRate: number }> = {
    COGNITIVE: { totalSessions: 0, avgScore: 0, passCount: 0, passRate: 0 },
    ACCURACY: { totalSessions: 0, avgScore: 0, passCount: 0, passRate: 0 },
    PROJECTIVE: { totalSessions: 0, avgScore: 0, passCount: 0, passRate: 0 },
    SITUATIONAL: { totalSessions: 0, avgScore: 0, passCount: 0, passRate: 0 },
  };
  const scoreSums: Record<TestCategory, number> = { COGNITIVE: 0, ACCURACY: 0, PROJECTIVE: 0, SITUATIONAL: 0 };
  let totalScoreSum = 0;
  let totalPassCount = 0;

  const dailySessions: Record<string, number> = {};
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10);
    dailySessions[d] = 0;
  }

  const recentSessions: Array<{
    sessionId: string;
    userId: string;
    displayName: string;
    stage: Stage;
    category: TestCategory;
    level: number;
    score: number;
    passed: boolean;
    stars: number;
    gainedExp: number;
    submittedAt: string;
  }> = [];

  for (const r of sessionRows) {
    const parsed = JSON.parse(r.result_json) as SubmitResult;
    totalScoreSum += parsed.score;
    if (parsed.passed) totalPassCount++;

    const dayKey = r.submitted_at.slice(0, 10);
    if (dayKey in dailySessions) {
      dailySessions[dayKey]++;
    }

    const bucket = byCategory[r.category];
    if (bucket) {
      bucket.totalSessions++;
      scoreSums[r.category] += parsed.score;
      if (parsed.passed) bucket.passCount++;
    }
    if (recentSessions.length < 20) {
      recentSessions.push({
        sessionId: r.session_id,
        userId: r.user_id,
        displayName: r.display_name || 'Pengguna',
        stage: r.stage,
        category: r.category,
        level: r.level,
        score: parsed.score,
        passed: parsed.passed,
        stars: parsed.stars,
        gainedExp: parsed.gainedExp,
        submittedAt: r.submitted_at,
      });
    }
  }

  for (const cat of CATEGORIES) {
    const b = byCategory[cat];
    if (b.totalSessions > 0) {
      b.avgScore = Math.round(scoreSums[cat] / b.totalSessions);
      b.passRate = Math.round((b.passCount / b.totalSessions) * 100);
    }
  }

  const expTotalRow = db
    .prepare('SELECT COALESCE(SUM(amount), 0) AS totalExpAwarded FROM exp_events')
    .get() as { totalExpAwarded: number };

  return {
    kpi: {
      totalUsers: userCounts.totalUsers || 0,
      completedOnboarding: userCounts.completedOnboarding || 0,
      consentGranted: userCounts.consentGranted || 0,
      consentPending: userCounts.consentPending || 0,
      totalSessions: sessionRows.length,
      avgScore: sessionRows.length > 0 ? Math.round(totalScoreSum / sessionRows.length) : 0,
      overallPassRate: sessionRows.length > 0 ? Math.round((totalPassCount / sessionRows.length) * 100) : 0,
      totalExpAwarded: expTotalRow?.totalExpAwarded || 0,
    },
    onboardingFunnel,
    dailySessions,
    usersByStage,
    byCategory,
    recentSessions,
  };
}

export function getAdminUsers(
  limit = 50,
  filters?: { search?: string; stage?: string; onboarding?: string; consent?: string },
) {
  const safeLimit = Math.max(1, Math.min(200, limit));
  const where: string[] = [];
  const params: Array<string | number> = [];

  if (filters?.stage && STAGE_ORDER.includes(filters.stage as Stage)) {
    where.push('stage = ?');
    params.push(filters.stage);
  }
  if (filters?.onboarding) {
    if (filters.onboarding === 'DONE') {
      where.push("onboarding_step = 'DONE'");
    } else if (filters.onboarding === 'INCOMPLETE') {
      where.push("onboarding_step != 'DONE'");
    }
  }
  if (filters?.consent && ['GRANTED', 'PENDING', 'NOT_REQUIRED'].includes(filters.consent)) {
    where.push('consent_status = ?');
    params.push(filters.consent);
  }
  if (filters?.search && filters.search.trim()) {
    const q = `%${filters.search.trim()}%`;
    where.push('(LOWER(COALESCE(name, \'\')) LIKE LOWER(?) OR LOWER(id) LIKE LOWER(?))');
    params.push(q, q);
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT id, name AS display_name, avatar_id, birth_year, stage, grade, onboarding_step, consent_status, onboarding_completed_at
       FROM users
       ${whereSql}
       ORDER BY rowid DESC
       LIMIT ?`,
    )
    .all(...params, safeLimit) as Array<{
    id: string;
    display_name: string | null;
    avatar_id: string | null;
    birth_year: number | null;
    stage: Stage;
    grade: number | null;
    onboarding_step: string;
    consent_status: string;
    onboarding_completed_at: string | null;
  }>;

  return rows.map((u) => {
    const totalExp = getTotalExp(u.id);
    const prof = profileFromTotalExp(totalExp);
    const stage = (u.stage || 'SD') as Stage;
    return {
      id: u.id,
      displayName: u.display_name || '-',
      avatarId: u.avatar_id || null,
      birthYear: u.birth_year,
      stage,
      grade: u.grade,
      onboardingStep: u.onboarding_step,
      consentStatus: u.consent_status,
      totalExp,
      profileLevel: prof.profileLevel,
      tier: getTierLabel(stage, prof.tierIndex),
      streakDays: computeDailyStreak(u.id),
      onboardingCompletedAt: u.onboarding_completed_at,
    };
  });
}

export function getAdminUserDetail(userId: string) {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as any;
  if (!user) {
    throw new ApiError(404, 'USER_NOT_FOUND', 'Pengguna tidak ditemukan.');
  }

  const progress = getOrCreateProgress(userId);
  const stageStates = db
    .prepare('SELECT stage, start_level AS startLevel, placement_score AS placementScore, grade_at_entry AS gradeAtEntry, entered_at AS enteredAt FROM user_stage_state WHERE user_id = ?')
    .all(userId);
  const stageHistory = db
    .prepare('SELECT from_stage AS fromStage, to_stage AS toStage, changed_at AS changedAt FROM stage_history WHERE user_id = ? ORDER BY id DESC LIMIT 20')
    .all(userId);
  const levelProgress = db
    .prepare('SELECT stage, category, level, best_score AS bestScore, stars, passed, attempts, updated_at AS updatedAt FROM user_level_progress WHERE user_id = ? ORDER BY stage, category, level ASC')
    .all(userId);
  const recentExp = db
    .prepare('SELECT id, source, amount, session_id AS sessionId, created_at AS createdAt FROM exp_events WHERE user_id = ? ORDER BY id DESC LIMIT 20')
    .all(userId);
  const history = getSessionHistory(userId, 20);

  return {
    user: {
      id: user.id,
      displayName: user.name || '-',
      avatarId: user.avatar_id || null,
      birthYear: user.birth_year,
      stage: (user.stage || 'SD') as Stage,
      grade: user.grade,
      stageChangedAt: user.stage_changed_at,
      onboardingStep: user.onboarding_step,
      onboardingCompletedAt: user.onboarding_completed_at,
      consentStatus: user.consent_status,
      consentMethod: user.consent_method || null,
      hasRecoveryCode: Boolean(user.recovery_code_hash),
    },
    progress,
    stageStates,
    stageHistory,
    levelProgress,
    recentExp,
    recentSessions: history.sessions,
  };
}

export function deleteAdminUser(userId: string): { deleted: boolean; userId: string } {
  const user = db.prepare('SELECT id FROM users WHERE id = ?').get(userId) as { id: string } | undefined;
  if (!user) {
    throw new ApiError(404, 'USER_NOT_FOUND', 'Pengguna tidak ditemukan.');
  }

  db.exec('BEGIN IMMEDIATE');
  try {
    const sessions = db
      .prepare('SELECT session_id FROM test_sessions WHERE user_id = ?')
      .all(userId) as Array<{ session_id: string }>;
    for (const s of sessions) {
      db.prepare('DELETE FROM session_answers WHERE session_id = ?').run(s.session_id);
    }
    db.prepare('DELETE FROM test_sessions WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM exp_events WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM user_level_progress WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM user_stage_state WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM stage_history WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM auth_tokens WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM users WHERE id = ?').run(userId);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const uploadsDir = path.join(__dirname, '../uploads/drawings');
  if (fs.existsSync(uploadsDir)) {
    const files = fs.readdirSync(uploadsDir).filter((f) => f.startsWith(`${userId}-`) && f.endsWith('.png'));
    for (const f of files) {
      try {
        fs.unlinkSync(path.join(uploadsDir, f));
      } catch {
        // ignore file unlink race
      }
    }
  }

  return { deleted: true, userId };
}

export function getAdminSessions(
  limit = 50,
  filters?: { stage?: string; category?: string; passed?: string; purpose?: string; search?: string },
) {
  const safeLimit = Math.max(1, Math.min(200, limit));
  const where: string[] = ['ts.submitted_at IS NOT NULL', 'ts.result_json IS NOT NULL'];
  const params: Array<string | number> = [];

  if (filters?.stage && STAGE_ORDER.includes(filters.stage as Stage)) {
    where.push('ts.stage = ?');
    params.push(filters.stage);
  }
  if (filters?.category && CATEGORIES.includes(filters.category as TestCategory)) {
    where.push('ts.category = ?');
    params.push(filters.category);
  }
  if (filters?.purpose && ['LEVEL', 'PLACEMENT'].includes(filters.purpose)) {
    where.push('ts.purpose = ?');
    params.push(filters.purpose);
  } else {
    where.push("ts.purpose = 'LEVEL'");
  }
  if (filters?.search && filters.search.trim()) {
    const q = `%${filters.search.trim()}%`;
    where.push("(LOWER(COALESCE(u.name, '')) LIKE LOWER(?) OR LOWER(ts.session_id) LIKE LOWER(?) OR LOWER(ts.user_id) LIKE LOWER(?))");
    params.push(q, q, q);
  }

  const rows = db
    .prepare(
      `SELECT ts.session_id, ts.user_id, u.name AS display_name, ts.stage, ts.purpose, ts.category, ts.level, ts.question_count, ts.created_at, ts.submitted_at, ts.result_json
       FROM test_sessions ts
       LEFT JOIN users u ON u.id = ts.user_id
       WHERE ${where.join(' AND ')}
       ORDER BY ts.submitted_at DESC
       LIMIT ?`,
    )
    .all(...params, safeLimit * 2) as Array<{
    session_id: string;
    user_id: string;
    display_name: string | null;
    stage: Stage;
    purpose: SessionPurpose;
    category: TestCategory;
    level: number;
    question_count: number;
    created_at: string;
    submitted_at: string;
    result_json: string;
  }>;

  const mapped = rows
    .map((r) => {
      const parsed = JSON.parse(r.result_json) as SubmitResult;
      const durationSec = Math.max(0, Math.round((Date.parse(r.submitted_at) - Date.parse(r.created_at)) / 1000));
      return {
        sessionId: r.session_id,
        userId: r.user_id,
        displayName: r.display_name || 'Pengguna',
        stage: r.stage,
        purpose: r.purpose,
        category: r.category,
        level: r.level,
        questionCount: r.question_count,
        score: parsed.score,
        passed: parsed.passed,
        stars: parsed.stars,
        gainedExp: parsed.gainedExp,
        durationSec,
        submittedAt: r.submitted_at,
      };
    })
    .filter((item) => {
      if (filters?.passed === 'true') return item.passed;
      if (filters?.passed === 'false') return !item.passed;
      return true;
    })
    .slice(0, safeLimit);

  return mapped;
}

export function getAdminSessionReview(sessionId: string) {
  const session = db
    .prepare(
      `SELECT ts.session_id, ts.user_id, u.name AS display_name, ts.stage, ts.purpose, ts.category, ts.level, ts.created_at, ts.submitted_at, ts.result_json
       FROM test_sessions ts
       LEFT JOIN users u ON u.id = ts.user_id
       WHERE ts.session_id = ?`,
    )
    .get(sessionId) as
    | {
        session_id: string;
        user_id: string;
        display_name: string | null;
        stage: Stage;
        purpose: SessionPurpose;
        category: TestCategory;
        level: number;
        created_at: string;
        submitted_at: string | null;
        result_json: string | null;
      }
    | undefined;

  if (!session) {
    throw new ApiError(404, 'SESSION_NOT_FOUND', 'Sesi tidak ditemukan.');
  }

  const items = db
    .prepare(
      `SELECT question_id AS questionId, prompt_text AS promptText, user_answer AS userAnswer,
              correct_answer AS correctAnswer, is_correct AS isCorrectInt, response_time_ms AS responseTimeMs,
              explanation
       FROM session_answers
       WHERE session_id = ?
       ORDER BY id ASC`,
    )
    .all(sessionId) as Array<{
    questionId: string;
    promptText: string;
    userAnswer: string;
    correctAnswer: string | null;
    isCorrectInt: number;
    responseTimeMs: number | null;
    explanation: string | null;
  }>;

  return {
    sessionId: session.session_id,
    userId: session.user_id,
    displayName: session.display_name || 'Pengguna',
    stage: session.stage,
    purpose: session.purpose,
    category: session.category,
    level: session.level,
    createdAt: session.created_at,
    submittedAt: session.submitted_at,
    result: session.result_json ? (JSON.parse(session.result_json) as SubmitResult) : null,
    items: items.map((it) => ({
      questionId: it.questionId,
      promptText: it.promptText,
      userAnswer: it.userAnswer,
      correctAnswer: it.correctAnswer,
      isCorrect: it.isCorrectInt === 1,
      responseTimeMs: it.responseTimeMs,
      explanation: it.explanation ?? null,
    })),
  };
}

export function getAdminGamificationStats() {
  const bySourceRows = db
    .prepare('SELECT source, COUNT(*) AS eventCount, COALESCE(SUM(amount), 0) AS totalExp FROM exp_events GROUP BY source')
    .all() as Array<{ source: string; eventCount: number; totalExp: number }>;

  const recentEvents = db
    .prepare(
      `SELECT e.id, e.user_id AS userId, COALESCE(u.name, '-') AS displayName, u.stage, e.source, e.amount, e.session_id AS sessionId, e.created_at AS createdAt
       FROM exp_events e
       LEFT JOIN users u ON u.id = e.user_id
       ORDER BY e.id DESC
       LIMIT 40`,
    )
    .all();

  const topUsersRows = db
    .prepare(
      `SELECT u.id, COALESCE(u.name, '-') AS displayName, COALESCE(u.stage, 'SD') AS stage, u.grade, COALESCE(SUM(e.amount), 0) AS totalExp
       FROM users u
       LEFT JOIN exp_events e ON e.user_id = u.id
       GROUP BY u.id
       HAVING totalExp > 0
       ORDER BY totalExp DESC
       LIMIT 10`,
    )
    .all() as Array<{ id: string; displayName: string; stage: Stage; grade: number | null; totalExp: number }>;

  const leaderboard = topUsersRows.map((u) => {
    const prof = profileFromTotalExp(u.totalExp);
    return {
      userId: u.id,
      displayName: u.displayName,
      stage: u.stage,
      grade: u.grade,
      totalExp: u.totalExp,
      profileLevel: prof.profileLevel,
      tier: getTierLabel(u.stage, prof.tierIndex),
      streakDays: computeDailyStreak(u.id),
    };
  });

  return {
    config: EXP_CONFIG,
    tiers: TIERS,
    bySource: bySourceRows,
    leaderboard,
    recentEvents,
  };
}

export function getAdminSystemStats() {
  const dbSizeBytes = fs.existsSync(dbPath) ? fs.statSync(dbPath).size : 0;
  const uploadsDir = path.join(__dirname, '../uploads/drawings');
  let drawingsCount = 0;
  let drawingsBytes = 0;
  if (fs.existsSync(uploadsDir)) {
    const files = fs.readdirSync(uploadsDir).filter((f) => f.endsWith('.png'));
    drawingsCount = files.length;
    for (const f of files) {
      drawingsBytes += fs.statSync(path.join(uploadsDir, f)).size;
    }
  }

  const tableCounts = {
    users: (db.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c,
    activeTokens: (db.prepare("SELECT COUNT(*) AS c FROM auth_tokens WHERE expires_at > datetime('now')").get() as { c: number }).c,
    testSessions: (db.prepare('SELECT COUNT(*) AS c FROM test_sessions').get() as { c: number }).c,
    sessionAnswers: (db.prepare('SELECT COUNT(*) AS c FROM session_answers').get() as { c: number }).c,
    expEvents: (db.prepare('SELECT COUNT(*) AS c FROM exp_events').get() as { c: number }).c,
    levelProgressRows: (db.prepare('SELECT COUNT(*) AS c FROM user_level_progress').get() as { c: number }).c,
  };

  return {
    service: 'appvkotest-backend',
    nodeVersion: process.version,
    env: process.env.NODE_ENV || 'development',
    uptimeSeconds: Math.round(process.uptime()),
    memoryRssBytes: process.memoryUsage().rss,
    storage: {
      dbSizeBytes,
      drawingsCount,
      drawingsBytes,
    },
    tableCounts,
    stageMatrix: STAGE_ORDER.map((st) => ({
      stage: st,
      label: STAGE_CONFIG[st].label,
      sub: STAGE_CONFIG[st].sub,
      grades: STAGE_CONFIG[st].grades,
      tiers: STAGE_CONFIG[st].tiers,
    })),
  };
}

export function generateRecoveryCode(userId: string): { recoveryCode: string } {
  ensureUserRow(userId);
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const pick = (len: number) =>
    Array.from({ length: len }, () => alphabet[crypto.randomInt(0, alphabet.length)]).join('');
  const recoveryCode = `NLR-${pick(4)}-${pick(4)}`;
  const hash = crypto.createHash('sha256').update(recoveryCode).digest('hex');
  db.prepare('UPDATE users SET recovery_code_hash = ? WHERE id = ?').run(hash, userId);
  return { recoveryCode };
}

export function recoverAccountByCode(recoveryCode: string): { userId: string; token: string; expiresAt: string } {
  const normalized = String(recoveryCode || '').trim().toUpperCase();
  if (!/^NLR-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(normalized)) {
    throw new ApiError(400, 'INVALID_RECOVERY_CODE', 'Format kode pemulihan tidak valid.');
  }
  const hash = crypto.createHash('sha256').update(normalized).digest('hex');
  const user = db.prepare('SELECT id FROM users WHERE recovery_code_hash = ?').get(hash) as { id: string } | undefined;
  if (!user) {
    throw new ApiError(404, 'RECOVERY_CODE_NOT_FOUND', 'Kode pemulihan tidak ditemukan.');
  }
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  db.prepare('INSERT INTO auth_tokens (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(tokenHash, user.id, expiresAt);
  return { userId: user.id, token, expiresAt };
}
