import { v4 as uuidv4 } from 'uuid';
import { ApiError, db } from '../store';
import { isMainCognitiveCategory, isValidDifficulty } from './model';

export type AdminRole = 'SUPER_ADMIN' | 'CONTENT_MANAGER' | 'ANALYST';

export function migratePhase6Schema(targetDb: any = db): void {
  targetDb.exec(`
    CREATE TABLE IF NOT EXISTS cms_questions (
      question_id TEXT PRIMARY KEY,
      category TEXT NOT NULL,
      difficulty TEXT NOT NULL,
      prompt_text TEXT NOT NULL,
      options_json TEXT NOT NULL,
      correct_answer TEXT NOT NULL,
      explanation TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'draft',
      content_version INTEGER NOT NULL DEFAULT 1,
      created_by TEXT NOT NULL DEFAULT 'SUPER_ADMIN',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_role TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      details_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
  targetDb
    .prepare(`INSERT OR IGNORE INTO schema_migrations (version, description) VALUES (?, ?)`)
    .run('006_phase6_admin_cms_rbac', 'Phase 6: CMS Question Bank, Versioning, RBAC & Admin Audit Logs');
}

migratePhase6Schema(db);

export function resolveAdminRole(rawRole?: string): AdminRole {
  const upper = String(rawRole || 'ANALYST').toUpperCase();
  if (upper === 'SUPER_ADMIN' || upper === 'CONTENT_MANAGER' || upper === 'ANALYST') return upper;
  return 'ANALYST';
}

export function assertAdminRole(role: AdminRole, allowed: readonly AdminRole[]): void {
  if (!allowed.includes(role)) {
    throw new ApiError(403, 'ADMIN_FORBIDDEN', `Role ${role} tidak memiliki izin untuk aksi ini.`);
  }
}

export function recordAdminAuditLog(params: {
  actorRole: AdminRole;
  actorId?: string;
  action: string;
  targetType: string;
  targetId: string;
  details?: unknown;
}) {
  db.prepare(
    `INSERT INTO admin_audit_logs (actor_role, actor_id, action, target_type, target_id, details_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    params.actorRole,
    params.actorId || params.actorRole,
    params.action,
    params.targetType,
    params.targetId,
    JSON.stringify(params.details || {}),
    new Date().toISOString(),
  );
}

export function listCmsQuestions(status?: string, limit = 100, offset = 0) {
  const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
  const safeOffset = Math.max(0, Math.floor(offset));
  const rows = status
    ? db.prepare('SELECT * FROM cms_questions WHERE status = ? ORDER BY updated_at DESC LIMIT ? OFFSET ?').all(status, safeLimit, safeOffset)
    : db.prepare('SELECT * FROM cms_questions ORDER BY updated_at DESC LIMIT ? OFFSET ?').all(safeLimit, safeOffset);
  return (rows as any[]).map((r) => ({
    questionId: r.question_id,
    category: r.category,
    difficulty: r.difficulty,
    promptText: r.prompt_text,
    options: JSON.parse(r.options_json),
    correctAnswer: r.correct_answer,
    explanation: r.explanation,
    status: r.status,
    contentVersion: r.content_version,
    createdBy: r.created_by,
    updatedAt: r.updated_at,
  }));
}

export function createCmsQuestion(
  role: AdminRole,
  body: {
    category?: string;
    difficulty?: string;
    promptText?: string;
    options?: string[];
    correctAnswer?: string;
    explanation?: string;
  },
) {
  assertAdminRole(role, ['SUPER_ADMIN', 'CONTENT_MANAGER']);
  const category = String(body.category || '').toUpperCase();
  if (!isMainCognitiveCategory(category)) {
    throw new ApiError(400, 'INVALID_CATEGORY', 'Kategori harus salah satu dari 7 kategori kognitif utama.');
  }
  const difficulty = String(body.difficulty || 'D1').toUpperCase();
  if (!isValidDifficulty(difficulty)) {
    throw new ApiError(400, 'INVALID_DIFFICULTY', 'Difficulty harus D1..D4.');
  }

  const questionId = uuidv4();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO cms_questions (
       question_id, category, difficulty, prompt_text, options_json,
       correct_answer, explanation, status, content_version, created_by, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, 'draft', 1, ?, ?)`,
  ).run(
    questionId,
    category,
    difficulty,
    String(body.promptText || '').trim(),
    JSON.stringify(Array.isArray(body.options) ? body.options : []),
    String(body.correctAnswer || '').trim(),
    String(body.explanation || '').trim(),
    role,
    now,
  );

  recordAdminAuditLog({
    actorRole: role,
    action: 'CREATE_CMS_QUESTION',
    targetType: 'cms_question',
    targetId: questionId,
    details: { category, difficulty },
  });

  return listCmsQuestions().find((q) => q.questionId === questionId)!;
}

export function publishCmsQuestion(role: AdminRole, questionId: string) {
  assertAdminRole(role, ['SUPER_ADMIN', 'CONTENT_MANAGER']);
  const row = db.prepare('SELECT * FROM cms_questions WHERE question_id = ?').get(questionId) as any;
  if (!row) throw new ApiError(404, 'QUESTION_NOT_FOUND', 'Soal tidak ditemukan.');

  const options = JSON.parse(row.options_json) as string[];
  if (!row.prompt_text || options.length < 2 || !options.includes(row.correct_answer) || !row.explanation) {
    throw new ApiError(
      400,
      'PUBLISH_VALIDATION_FAILED',
      'Soal belum lengkap: prompt, minimal 2 opsi, jawaban benar yang valid, dan pembahasan wajib diisi sebelum publish.',
    );
  }

  const now = new Date().toISOString();
  db.prepare(`UPDATE cms_questions SET status = 'published', updated_at = ? WHERE question_id = ?`).run(
    now,
    questionId,
  );
  recordAdminAuditLog({
    actorRole: role,
    action: 'PUBLISH_CMS_QUESTION',
    targetType: 'cms_question',
    targetId: questionId,
    details: { contentVersion: row.content_version },
  });

  return listCmsQuestions().find((q) => q.questionId === questionId)!;
}

export function archiveCmsQuestion(role: AdminRole, questionId: string) {
  assertAdminRole(role, ['SUPER_ADMIN', 'CONTENT_MANAGER']);
  const row = db.prepare('SELECT question_id FROM cms_questions WHERE question_id = ?').get(questionId);
  if (!row) throw new ApiError(404, 'QUESTION_NOT_FOUND', 'Soal tidak ditemukan.');

  db.prepare(`UPDATE cms_questions SET status = 'archived', updated_at = ? WHERE question_id = ?`).run(
    new Date().toISOString(),
    questionId,
  );
  recordAdminAuditLog({
    actorRole: role,
    action: 'ARCHIVE_CMS_QUESTION',
    targetType: 'cms_question',
    targetId: questionId,
  });
  return { archived: true, questionId };
}

export function listAdminAuditLogs(role: AdminRole, limit = 50) {
  assertAdminRole(role, ['SUPER_ADMIN', 'ANALYST']);
  const safeLimit = Math.max(1, Math.min(200, limit));
  return db
    .prepare(
      `SELECT id, actor_role AS actorRole, actor_id AS actorId, action, target_type AS targetType,
              target_id AS targetId, details_json AS detailsJson, created_at AS createdAt
       FROM admin_audit_logs ORDER BY id DESC LIMIT ?`,
    )
    .all(safeLimit);
}
