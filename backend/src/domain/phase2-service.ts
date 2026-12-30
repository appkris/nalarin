import { v4 as uuidv4 } from 'uuid';
import { profileFromTotalExp } from '../exp';
import { ApiError, db } from '../store';
import {
  assertValidSessionTransition,
  buildAssessmentEvaluationReport,
  AssessmentEvaluationReport,
  EvaluatedAnswerDetail,
  isActiveResumableStatus,
  SessionStatus,
  validateAndScoreAnswer,
} from './assessment-engine';
import {
  CognitiveQuestion,
  generateAdaptiveLevelPacket,
  generateSingleCognitiveQuestion,
  QUESTION_CONTENT_VERSION,
} from './cognitive-generator';
import { DifficultyLevel, isMainCognitiveCategory, LevelConfiguration } from './model';
import {
  CurriculumSessionMode,
  createCurriculumSession,
  getActiveAdaptiveConfiguration,
  getAllLevels,
  getLevelConfiguration,
  getOrCreateUserMainProgress,
  getUserSkillStates,
  submitCurriculumSession,
  SubmitCurriculumResult,
} from './phase1-service';
import { getTierForLevel, TOTAL_MAIN_LEVELS } from './tier-config';

const SESSION_TTL_MS = 2 * 60 * 60 * 1000;

export type LevelUiStatus = 'LOCKED' | 'AVAILABLE' | 'IN_PROGRESS' | 'COMPLETED';

export function migrateAndSeedPhase2Schema(targetDb: any = db): void {
  const addColIfMissing = (table: string, col: string, def: string) => {
    const cols = targetDb.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
    if (!cols.some((c) => c.name === col)) {
      try {
        targetDb.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
      } catch {
        // kolom mungkin sudah ditambahkan proses paralel
      }
    }
  };
  addColIfMissing('curriculum_sessions', 'status', "TEXT NOT NULL DEFAULT 'CREATED'");
  addColIfMissing('curriculum_sessions', 'config_version', "TEXT NOT NULL DEFAULT 'tier-cfg-v1.0'");
  addColIfMissing('curriculum_sessions', 'updated_at', 'TEXT');
  addColIfMissing('curriculum_sessions', 'assessment_json', 'TEXT');
  addColIfMissing('curriculum_answers', 'answer_id', 'TEXT');
  addColIfMissing('curriculum_answers', 'question_version', "TEXT NOT NULL DEFAULT 'qgen-v1.0'");

  targetDb.exec(`
    CREATE TABLE IF NOT EXISTS learning_session_events (
      event_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      session_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      payload_version TEXT NOT NULL DEFAULT 'v1',
      payload_json TEXT NOT NULL,
      processing_status TEXT NOT NULL DEFAULT 'PROCESSED',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_lse_user_session ON learning_session_events (user_id, session_id, created_at);
  `);
  targetDb
    .prepare(`INSERT OR IGNORE INTO schema_migrations (version, description) VALUES (?, ?)`)
    .run(
      '002_phase2_learning_engine',
      'Phase 2: Session Lifecycle Status, Incremental Answer Persistence, Assessment Engine & Session Events',
    );
}

migrateAndSeedPhase2Schema(db);

interface SessionRow {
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
  status: SessionStatus;
  config_version: string;
  updated_at: string | null;
  assessment_json: string | null;
}

function loadSession(sessionId: string): SessionRow | undefined {
  return db.prepare('SELECT * FROM curriculum_sessions WHERE session_id = ?').get(sessionId) as SessionRow | undefined;
}

function loadOwnedSession(userId: string, sessionId: string): SessionRow {
  const s = loadSession(sessionId);
  if (!s) throw new ApiError(404, 'SESSION_NOT_FOUND', 'Sesi latihan tidak ditemukan.');
  if (s.user_id !== userId) throw new ApiError(403, 'SESSION_OWNER_MISMATCH', 'Sesi bukan milik pengguna ini.');
  return s;
}

function isExpired(s: SessionRow): boolean {
  return Date.now() - Date.parse(s.created_at) > SESSION_TTL_MS;
}

function setStatus(s: SessionRow, to: SessionStatus): void {
  assertValidSessionTransition(s.status, to);
  db.prepare('UPDATE curriculum_sessions SET status = ?, updated_at = ? WHERE session_id = ?').run(
    to,
    new Date().toISOString(),
    s.session_id,
  );
  s.status = to;
}

function recordEvent(userId: string, sessionId: string, type: string, payload: unknown): void {
  db.prepare(
    `INSERT INTO learning_session_events (event_id, user_id, session_id, event_type, payload_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(uuidv4(), userId, sessionId, type, JSON.stringify(payload), new Date().toISOString());
}

/** Tandai sesi aktif yang sudah kedaluwarsa sebagai ABANDONED (lazy cleanup). */
function expireStaleSessions(userId: string): void {
  const rows = db
    .prepare(
      `SELECT * FROM curriculum_sessions
       WHERE user_id = ? AND submitted_at IS NULL AND status IN ('CREATED','IN_PROGRESS')`,
    )
    .all(userId) as SessionRow[];
  for (const r of rows) {
    if (isExpired(r)) setStatus(r, 'ABANDONED');
  }
}

function rebuildPacket(s: SessionRow): CognitiveQuestion[] {
  const diffSnapshot = JSON.parse(s.difficulty_snapshot_json) as Record<string, DifficultyLevel>;
  if (s.mode === 'MAIN_LEVEL' && s.level_config_snapshot_json) {
    const cfg = JSON.parse(s.level_config_snapshot_json) as LevelConfiguration;
    return generateAdaptiveLevelPacket({
      levelConfig: cfg,
      difficultyByCategory: diffSnapshot,
      defaultDifficulty: getTierForLevel(cfg.levelId).defaultDifficulty,
      seed: s.seed,
    });
  }
  const cat = isMainCognitiveCategory(s.practice_category || '') ? (s.practice_category as any) : 'NUMERICAL';
  const diff = diffSnapshot[cat] ?? 'D1';
  return Array.from({ length: s.question_count }, (_, i) =>
    generateSingleCognitiveQuestion(cat, diff, `${s.seed}-q${i}`, null),
  );
}

function publicQuestion(q: CognitiveQuestion) {
  const { correctAnswer: _c, explanation: _e, ...rest } = q;
  return { ...rest, questionVersion: q.contentVersion };
}

function savedAnswersOf(sessionId: string) {
  // Sengaja TIDAK mengembalikan correctness / kunci jawaban sebelum sesi selesai.
  return (
    db
      .prepare(
        `SELECT question_id AS questionId, user_answer AS selectedOption, validity, response_time_ms AS responseDurationMs,
                answered_at AS answeredAt
         FROM curriculum_answers WHERE session_id = ? ORDER BY id ASC`,
      )
      .all(sessionId) as any[]
  ).map((r) => ({ ...r, answerStatus: r.validity }));
}

function buildSessionPayload(s: SessionRow, resumed: boolean) {
  const packet = rebuildPacket(s);
  const cfg = s.level_config_snapshot_json ? (JSON.parse(s.level_config_snapshot_json) as LevelConfiguration) : null;
  const saved = savedAnswersOf(s.session_id);
  const tier = s.level_id ? getTierForLevel(s.level_id) : null;
  return {
    sessionId: s.session_id,
    mode: s.mode,
    status: s.status,
    resumed,
    levelId: s.level_id,
    tierId: tier?.tierId ?? null,
    tierName: tier?.name ?? null,
    category: s.practice_category,
    isBossLevel: cfg?.isBossLevel ?? false,
    minPassAccuracyPct: cfg?.minPassAccuracyPct ?? null,
    timeLimitSeconds: cfg?.timeLimitSeconds ?? null,
    configVersion: s.config_version,
    questionCount: packet.length,
    answeredCount: saved.length,
    startedAt: s.created_at,
    difficultySnapshot: JSON.parse(s.difficulty_snapshot_json),
    questions: packet.map(publicQuestion),
    savedAnswers: saved,
  };
}

export function startOrResumeSession(
  userId: string,
  params: { mode?: CurriculumSessionMode; levelId?: number; category?: string; questionCount?: number; forceNew?: boolean },
) {
  expireStaleSessions(userId);
  const mode: CurriculumSessionMode = params.mode === 'CATEGORY_PRACTICE' ? 'CATEGORY_PRACTICE' : 'MAIN_LEVEL';
  const progress = getOrCreateUserMainProgress(userId);

  if (!params.forceNew) {
    let existing: SessionRow | undefined;
    if (mode === 'MAIN_LEVEL') {
      const lv = Number(params.levelId ?? progress.highestUnlockedLevel);
      existing = db
        .prepare(
          `SELECT * FROM curriculum_sessions
           WHERE user_id = ? AND mode = 'MAIN_LEVEL' AND level_id = ? AND submitted_at IS NULL
             AND status IN ('CREATED','IN_PROGRESS') ORDER BY created_at DESC LIMIT 1`,
        )
        .get(userId, lv) as SessionRow | undefined;
    } else {
      const cat = String(params.category || 'NUMERICAL').toUpperCase();
      existing = db
        .prepare(
          `SELECT * FROM curriculum_sessions
           WHERE user_id = ? AND mode = 'CATEGORY_PRACTICE' AND practice_category = ? AND submitted_at IS NULL
             AND status IN ('CREATED','IN_PROGRESS') ORDER BY created_at DESC LIMIT 1`,
        )
        .get(userId, cat) as SessionRow | undefined;
    }
    if (existing && isActiveResumableStatus(existing.status)) {
      return buildSessionPayload(existing, true);
    }
  }

  const created = createCurriculumSession(userId, params);
  const row = loadSession(created.sessionId)!;
  const cfgVersion = row.level_config_snapshot_json
    ? (JSON.parse(row.level_config_snapshot_json) as LevelConfiguration).configVersion
    : getActiveAdaptiveConfiguration().configVersion;
  db.prepare('UPDATE curriculum_sessions SET config_version = ?, updated_at = ? WHERE session_id = ?').run(
    cfgVersion,
    row.created_at,
    row.session_id,
  );
  row.config_version = cfgVersion;
  recordEvent(userId, row.session_id, 'SESSION_STARTED', { mode, levelId: row.level_id });
  return buildSessionPayload(row, false);
}

export function getActiveSession(userId: string) {
  expireStaleSessions(userId);
  const row = db
    .prepare(
      `SELECT * FROM curriculum_sessions WHERE user_id = ? AND submitted_at IS NULL
       AND status IN ('CREATED','IN_PROGRESS') ORDER BY created_at DESC LIMIT 1`,
    )
    .get(userId) as SessionRow | undefined;
  return row ? buildSessionPayload(row, true) : null;
}

export function getSessionDetail(userId: string, sessionId: string) {
  const s = loadOwnedSession(userId, sessionId);
  if (isActiveResumableStatus(s.status) && isExpired(s)) setStatus(s, 'ABANDONED');
  return buildSessionPayload(s, isActiveResumableStatus(s.status));
}

export function saveSingleAnswer(
  userId: string,
  sessionId: string,
  body: {
    questionId?: string;
    questionVersion?: string;
    answer?: string | null;
    status?: 'VALID' | 'INVALID' | 'SKIPPED';
    responseDurationMs?: number;
  },
) {
  const s = loadOwnedSession(userId, sessionId);
  if (isActiveResumableStatus(s.status) && isExpired(s)) setStatus(s, 'ABANDONED');
  if (!isActiveResumableStatus(s.status)) {
    throw new ApiError(409, 'SESSION_NOT_ACTIVE', `Sesi berstatus ${s.status} dan tidak menerima jawaban baru.`, {
      status: s.status,
    });
  }
  if (!body.questionId) throw new ApiError(400, 'QUESTION_ID_REQUIRED', 'questionId wajib diisi.');

  const q = rebuildPacket(s).find((x) => x.id === body.questionId);
  if (!q) throw new ApiError(400, 'QUESTION_NOT_IN_SESSION', 'Soal tidak termasuk dalam sesi ini.');

  const existing = db
    .prepare('SELECT validity FROM curriculum_answers WHERE session_id = ? AND question_id = ?')
    .get(sessionId, q.id) as { validity: string } | undefined;
  if (existing) {
    return { saved: false, alreadySaved: true, questionId: q.id, answeredCount: savedAnswersOf(sessionId).length };
  }

  const nowIso = new Date().toISOString();
  const scored = validateAndScoreAnswer({
    answerId: uuidv4(),
    sessionId,
    question: { ...q, options: q.options },
    rawAnswer: body.answer,
    explicitStatus: body.status,
    rawDurationMs: body.responseDurationMs,
    questionVersion: body.questionVersion,
    answeredAt: nowIso,
  });

  db.prepare(
    `INSERT OR IGNORE INTO curriculum_answers (
       session_id, user_id, question_id, category, difficulty, prompt_text, user_answer, correct_answer,
       validity, is_correct, response_time_ms, explanation, answered_at, answer_id, question_version
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    sessionId,
    userId,
    q.id,
    q.category,
    q.difficulty,
    q.promptText,
    scored.selectedOption,
    q.correctAnswer,
    scored.validity,
    scored.isCorrect ? 1 : 0,
    scored.responseDurationMs,
    q.explanation,
    nowIso,
    scored.answerId,
    q.contentVersion,
  );

  if (s.status === 'CREATED') setStatus(s, 'IN_PROGRESS');
  recordEvent(userId, sessionId, 'ANSWER_SUBMITTED', { questionId: q.id, status: scored.validity });
  return {
    saved: true,
    alreadySaved: false,
    questionId: q.id,
    answerStatus: scored.validity,
    answeredCount: savedAnswersOf(sessionId).length,
  };
}

export function abandonSession(userId: string, sessionId: string) {
  const s = loadOwnedSession(userId, sessionId);
  if (s.status === 'ABANDONED') return { sessionId, status: s.status };
  if (!isActiveResumableStatus(s.status)) {
    throw new ApiError(409, 'SESSION_NOT_ACTIVE', `Sesi berstatus ${s.status} tidak dapat ditinggalkan.`);
  }
  setStatus(s, 'ABANDONED');
  return { sessionId, status: s.status };
}

export interface Phase2SubmitResult extends SubmitCurriculumResult {
  sessionStatus: SessionStatus;
  assessment: AssessmentEvaluationReport;
}

function buildAssessment(userId: string, result: SubmitCurriculumResult, sessionId: string): AssessmentEvaluationReport {
  const durations = new Map(
    (
      db
        .prepare('SELECT question_id, response_time_ms, answered_at FROM curriculum_answers WHERE session_id = ?')
        .all(sessionId) as any[]
    ).map((r) => [r.question_id, r]),
  );
  const items: EvaluatedAnswerDetail[] = result.reviewItems.map((r) => ({
    answerId: '',
    sessionId,
    questionId: r.questionId,
    questionVersion: 'qgen-v1.0',
    category: r.category,
    difficulty: r.difficulty,
    promptText: r.promptText,
    selectedOption: r.userAnswer,
    expectedAnswer: r.correctAnswer,
    validity: r.validity,
    isCorrect: r.isCorrect,
    responseDurationMs: Number(durations.get(r.questionId)?.response_time_ms ?? r.responseTimeMs ?? 0),
    answeredAt: String(durations.get(r.questionId)?.answered_at ?? ''),
    explanation: r.explanation,
  }));
  const skill = getUserSkillStates(userId);
  const historical: Record<string, number> = {};
  for (const [cat, st] of Object.entries(skill)) historical[cat] = st.totalValidAnswers;
  return buildAssessmentEvaluationReport({
    items,
    historicalValidByCategory: historical,
    minSampleForCategoryConclusion: getActiveAdaptiveConfiguration().minValidAnswers,
  });
}

export function submitSession(
  userId: string,
  sessionId: string,
  payloadAnswers: Array<{ questionId: string; answer?: string; responseTimeMs?: number; responseDurationMs?: number }> = [],
): Phase2SubmitResult {
  const s = loadOwnedSession(userId, sessionId);

  // Idempotent: sudah selesai -> kembalikan hasil tersimpan (tanpa reward/progres ganda)
  if (s.submitted_at && s.result_json) {
    return finalizeIfNeeded(userId, s);
  }
  if (s.status === 'ABANDONED') {
    throw new ApiError(409, 'SESSION_ABANDONED', 'Sesi sudah ditinggalkan dan tidak dapat disubmit.');
  }

  // Gabungkan jawaban tersimpan (first-write-wins) dengan payload tambahan yang divalidasi server
  const packet = rebuildPacket(s);
  const saved = new Map(
    (
      db
        .prepare('SELECT question_id, user_answer, validity, response_time_ms FROM curriculum_answers WHERE session_id = ?')
        .all(sessionId) as any[]
    ).map((r) => [r.question_id, r]),
  );
  const merged: Array<{ questionId: string; answer: string; responseTimeMs?: number; validity?: any }> = [];
  for (const q of packet) {
    const sv = saved.get(q.id);
    if (sv) {
      merged.push({ questionId: q.id, answer: sv.user_answer, responseTimeMs: sv.response_time_ms ?? undefined, validity: sv.validity });
      continue;
    }
    const p = payloadAnswers.find((a) => a.questionId === q.id);
    if (p) {
      const scored = validateAndScoreAnswer({
        answerId: uuidv4(),
        sessionId,
        question: { ...q, options: q.options },
        rawAnswer: p.answer,
        rawDurationMs: p.responseDurationMs ?? p.responseTimeMs,
        answeredAt: new Date().toISOString(),
      });
      merged.push({
        questionId: q.id,
        answer: scored.selectedOption,
        responseTimeMs: scored.responseDurationMs,
        validity: scored.validity,
      });
    }
  }

  if (s.status === 'CREATED') setStatus(s, 'IN_PROGRESS');
  setStatus(s, 'SUBMITTED');
  submitCurriculumSession(userId, sessionId, merged as any);
  const fresh = loadSession(sessionId)!;
  return finalizeIfNeeded(userId, fresh);
}

function finalizeIfNeeded(userId: string, s: SessionRow): Phase2SubmitResult {
  const result = JSON.parse(s.result_json as string) as SubmitCurriculumResult;
  if (s.assessment_json && s.status === 'COMPLETED') {
    return { ...result, sessionStatus: 'COMPLETED', assessment: JSON.parse(s.assessment_json) };
  }
  const assessment = buildAssessment(userId, result, s.session_id);
  if (s.status === 'IN_PROGRESS' || s.status === 'CREATED') {
    setStatus(s, 'SUBMITTED');
  }
  if (s.status === 'SUBMITTED') setStatus(s, 'EVALUATED');
  db.prepare('UPDATE curriculum_sessions SET assessment_json = ? WHERE session_id = ?').run(
    JSON.stringify(assessment),
    s.session_id,
  );
  recordEvent(userId, s.session_id, 'SESSION_SUBMITTED', { accuracyPct: assessment.accuracyPct });
  recordEvent(userId, s.session_id, 'ASSESSMENT_EVALUATED', { accuracyPct: assessment.accuracyPct });
  for (const ev of result.adaptiveEvaluations) {
    recordEvent(userId, s.session_id, 'ADAPTIVE_EVALUATED', {
      category: ev.category,
      from: ev.previousDifficulty,
      to: ev.newDifficulty,
      decision: ev.decisionCode,
    });
  }
  if (result.levelProgression?.passed) {
    recordEvent(userId, s.session_id, 'LEVEL_COMPLETED', { levelId: result.levelProgression.levelId });
  }
  if (s.status === 'EVALUATED') setStatus(s, 'COMPLETED');
  return { ...result, sessionStatus: 'COMPLETED', assessment };
}

export function getSessionResult(userId: string, sessionId: string): Phase2SubmitResult {
  const s = loadOwnedSession(userId, sessionId);
  if (!s.submitted_at || !s.result_json) {
    throw new ApiError(409, 'SESSION_NOT_COMPLETED', 'Hasil belum tersedia karena sesi belum disubmit.', {
      status: s.status,
    });
  }
  return finalizeIfNeeded(userId, s);
}

/**
 * Paket konten offline untuk satu Level yang sudah terbuka milik pengguna terautentikasi.
 * Berisi metadata evaluasi (kunci + pembahasan) agar sesi dapat dinilai lokal saat offline.
 * Hanya tersedia untuk pemilik akun & Level yang sudah terbuka; hasil lokal bersifat provisional
 * dan reward/progres tervalidasi tetap ditentukan backend saat sinkronisasi.
 */
export function getContentPackage(userId: string, levelId: number) {
  if (!Number.isInteger(levelId) || levelId < 1 || levelId > TOTAL_MAIN_LEVELS) {
    throw new ApiError(400, 'INVALID_LEVEL_ID', `Level harus berada dalam rentang 1..${TOTAL_MAIN_LEVELS}.`);
  }
  const progress = getOrCreateUserMainProgress(userId);
  if (levelId > progress.highestUnlockedLevel) {
    throw new ApiError(403, 'LEVEL_LOCKED', `Level ${levelId} masih terkunci.`, {
      highestUnlockedLevel: progress.highestUnlockedLevel,
    });
  }
  const cfg = getLevelConfiguration(levelId);
  const snapshot: Record<string, DifficultyLevel> = {};
  for (const [cat, st] of Object.entries(getUserSkillStates(userId))) snapshot[cat] = st.currentDifficulty;
  const seed = uuidv4();
  const packet = generateAdaptiveLevelPacket({
    levelConfig: cfg,
    difficultyByCategory: snapshot,
    defaultDifficulty: getTierForLevel(levelId).defaultDifficulty,
    seed,
  });
  return {
    packageId: seed,
    packageVersion: `${cfg.configVersion}/${QUESTION_CONTENT_VERSION}`,
    levelId,
    tierId: cfg.tierId,
    levelConfigVersion: cfg.configVersion,
    difficultySnapshot: snapshot,
    generatedAt: new Date().toISOString(),
    questions: packet.map((q) => ({
      ...publicQuestion(q),
      evaluation: { correctAnswer: q.correctAnswer, explanation: q.explanation },
    })),
  };
}

export function getLevelDetail(levelId: number) {
  const cfg = getLevelConfiguration(levelId);
  const tier = getTierForLevel(levelId);
  return { level: cfg, tier };
}

export function getProgressOverview(userId: string) {
  expireStaleSessions(userId);
  const progress = getOrCreateUserMainProgress(userId);
  const skillStats = getUserSkillStates(userId);
  const completed = new Set(progress.completedLevels);
  const activeRows = db
    .prepare(
      `SELECT level_id FROM curriculum_sessions WHERE user_id = ? AND mode = 'MAIN_LEVEL'
       AND submitted_at IS NULL AND status IN ('CREATED','IN_PROGRESS')`,
    )
    .all(userId) as Array<{ level_id: number }>;
  const inProgress = new Set(activeRows.map((r) => r.level_id));

  const levelStatuses = getAllLevels().map((lv) => {
    let status: LevelUiStatus;
    if (completed.has(lv.levelId)) status = 'COMPLETED';
    else if (lv.levelId > progress.highestUnlockedLevel) status = 'LOCKED';
    else if (inProgress.has(lv.levelId)) status = 'IN_PROGRESS';
    else status = 'AVAILABLE';
    return {
      levelId: lv.levelId,
      tierId: lv.tierId,
      title: lv.title,
      status,
      stars: progress.levelStars[lv.levelId] ?? 0,
      isBossLevel: lv.isBossLevel,
    };
  });

  const last = db
    .prepare(
      `SELECT session_id, mode, level_id, submitted_at, assessment_json FROM curriculum_sessions
       WHERE user_id = ? AND submitted_at IS NOT NULL ORDER BY submitted_at DESC LIMIT 1`,
    )
    .get(userId) as any;
  let lastSession: unknown = null;
  if (last) {
    const a = last.assessment_json ? (JSON.parse(last.assessment_json) as AssessmentEvaluationReport) : null;
    lastSession = {
      sessionId: last.session_id,
      mode: last.mode,
      levelId: last.level_id,
      submittedAt: last.submitted_at,
      accuracyPct: a?.accuracyPct ?? null,
    };
  }

  return {
    progress,
    skillStats,
    levelStatuses,
    overallProgressPct: Math.round((progress.completedLevels.length / TOTAL_MAIN_LEVELS) * 100),
    lastSession,
    adaptiveConfigVersion: getActiveAdaptiveConfiguration().configVersion,
  };
}

export function getRewardSummary(userId: string, limit = 30) {
  const total = (
    db.prepare('SELECT COALESCE(SUM(amount),0) AS t FROM exp_events WHERE user_id = ?').get(userId) as { t: number }
  ).t;
  const prof = profileFromTotalExp(total);
  const history = db
    .prepare(
      `SELECT source, amount, session_id AS sessionId, created_at AS createdAt
       FROM exp_events WHERE user_id = ? ORDER BY id DESC LIMIT ?`,
    )
    .all(userId, Math.max(1, Math.min(100, limit)));
  return {
    totalExp: total,
    profileLevel: prof.profileLevel,
    expInLevel: prof.expInLevel,
    nextLevelExp: prof.nextLevelExp,
    history,
  };
}
