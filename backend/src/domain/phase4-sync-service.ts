import crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import { ApiError, createAuthSession, db, deleteAdminUser } from '../store';

export function migratePhase4Schema(targetDb: any = db): void {
  targetDb.exec(`
    CREATE TABLE IF NOT EXISTS cloud_accounts (
      account_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sync_events (
      event_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      aggregate_id TEXT NOT NULL,
      payload_version TEXT NOT NULL DEFAULT 'v1',
      payload_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PROCESSED',
      processed_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sync_user_agg ON sync_events (user_id, aggregate_id);

    CREATE TABLE IF NOT EXISTS deletion_requests (
      request_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'COMPLETED',
      requested_at TEXT NOT NULL,
      completed_at TEXT
    );
  `);

  targetDb
    .prepare(`INSERT OR IGNORE INTO schema_migrations (version, description) VALUES (?, ?)`)
    .run('004_phase4_hybrid_sync', 'Phase 4: Cloud Accounts, Idempotent Sync Events & Deletion Requests');
}

migratePhase4Schema(db);

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [salt, expectedHex] = stored.split(':');
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
}

function issueTokenForUser(userId: string): { userId: string; token: string; expiresAt: string } {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  db.prepare('INSERT INTO auth_tokens (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(
    tokenHash,
    userId,
    expiresAt,
  );
  return { userId, token, expiresAt };
}

export function registerCloudAccount(emailRaw: string, passwordRaw: string, existingUserId?: string) {
  const email = String(emailRaw || '').trim().toLowerCase();
  const password = String(passwordRaw || '');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new ApiError(400, 'INVALID_EMAIL', 'Format email tidak valid.');
  }
  if (password.length < 8) {
    throw new ApiError(400, 'WEAK_PASSWORD', 'Kata sandi minimal 8 karakter.');
  }

  const existing = db.prepare('SELECT account_id FROM cloud_accounts WHERE email = ?').get(email);
  if (existing) {
    throw new ApiError(409, 'EMAIL_ALREADY_EXISTS', 'Email sudah terdaftar.');
  }

  const userId = existingUserId || createAuthSession().userId;
  const accountId = uuidv4();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO cloud_accounts (account_id, user_id, email, password_hash, created_at)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(accountId, userId, email, hashPassword(password), now);

  const auth = issueTokenForUser(userId);
  return { accountId, email, ...auth };
}

export function loginCloudAccount(emailRaw: string, passwordRaw: string) {
  const email = String(emailRaw || '').trim().toLowerCase();
  const password = String(passwordRaw || '');
  const row = db
    .prepare('SELECT account_id, user_id, password_hash FROM cloud_accounts WHERE email = ?')
    .get(email) as { account_id: string; user_id: string; password_hash: string } | undefined;

  if (!row || !verifyPassword(password, row.password_hash)) {
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Email atau kata sandi tidak sesuai.');
  }

  const auth = issueTokenForUser(row.user_id);
  return { accountId: row.account_id, email, ...auth };
}

export function linkDeviceToCloudAccount(currentUserId: string, emailRaw: string, passwordRaw: string) {
  const email = String(emailRaw || '').trim().toLowerCase();
  const password = String(passwordRaw || '');
  const row = db
    .prepare('SELECT account_id, user_id, password_hash FROM cloud_accounts WHERE email = ?')
    .get(email) as { account_id: string; user_id: string; password_hash: string } | undefined;

  if (!row || !verifyPassword(password, row.password_hash)) {
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Verifikasi kepemilikan akun cloud gagal.');
  }

  const targetUserId = row.user_id;
  if (targetUserId !== currentUserId) {
    // Pindahkan progres lokal yang belum ada di cloud secara idempotent
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('UPDATE OR IGNORE curriculum_sessions SET user_id = ? WHERE user_id = ?').run(targetUserId, currentUserId);
      db.prepare('UPDATE OR IGNORE curriculum_answers SET user_id = ? WHERE user_id = ?').run(targetUserId, currentUserId);
      db.prepare('UPDATE OR IGNORE exp_events SET user_id = ? WHERE user_id = ?').run(targetUserId, currentUserId);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  const auth = issueTokenForUser(targetUserId);
  return { linked: true, accountId: row.account_id, email, ...auth };
}

export interface OutboxSyncItem {
  eventId: string;
  eventType: string;
  aggregateId: string;
  payloadVersion?: string;
  payloadJson?: string;
}

/**
 * Memproses batch sync_outbox dari Android secara idempotent berdasarkan `eventId` UUID.
 */
export function processOutboxSyncBatch(userId: string, events: readonly OutboxSyncItem[]) {
  const now = new Date().toISOString();
  const results: Array<{ eventId: string; status: 'PROCESSED' | 'DUPLICATE_IGNORED' }> = [];

  db.exec('BEGIN IMMEDIATE');
  try {
    const checkStmt = db.prepare('SELECT event_id FROM sync_events WHERE event_id = ?');
    const insertStmt = db.prepare(
      `INSERT INTO sync_events (event_id, user_id, event_type, aggregate_id, payload_version, payload_json, status, processed_at)
       VALUES (?, ?, ?, ?, ?, ?, 'PROCESSED', ?)`,
    );

    for (const ev of events) {
      if (!ev.eventId || !ev.eventType || !ev.aggregateId) continue;
      const exists = checkStmt.get(ev.eventId);
      if (exists) {
        results.push({ eventId: ev.eventId, status: 'DUPLICATE_IGNORED' });
        continue;
      }
      insertStmt.run(
        ev.eventId,
        userId,
        ev.eventType,
        ev.aggregateId,
        ev.payloadVersion || 'v1',
        ev.payloadJson || '{}',
        now,
      );
      results.push({ eventId: ev.eventId, status: 'PROCESSED' });
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return {
    syncedCount: results.filter((r) => r.status === 'PROCESSED').length,
    duplicateCount: results.filter((r) => r.status === 'DUPLICATE_IGNORED').length,
    results,
    serverTime: now,
  };
}

export function requestAccountDeletion(userId: string) {
  const requestId = uuidv4();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO deletion_requests (request_id, user_id, status, requested_at, completed_at)
     VALUES (?, ?, 'COMPLETED', ?, ?)`,
  ).run(requestId, userId, now, now);

  deleteAdminUser(userId);
  return { requestId, status: 'COMPLETED', completedAt: now };
}

export function getAccountDeletionStatus(requestId: string) {
  const row = db
    .prepare('SELECT request_id AS requestId, status, requested_at AS requestedAt, completed_at AS completedAt FROM deletion_requests WHERE request_id = ?')
    .get(requestId);
  if (!row) {
    throw new ApiError(404, 'DELETION_REQUEST_NOT_FOUND', 'Permintaan penghapusan tidak ditemukan.');
  }
  return row;
}
