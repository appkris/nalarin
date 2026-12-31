import express from 'express';
import cors from 'cors';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Stage, STAGE_ORDER } from './stage-config';
import { generateQuestionPacket } from './generator';
import {
  ApiError,
  changeStage,
  createAuthSession,
  createTestSession,
  deleteAdminUser,
  evaluateSessionSubmission,
  generateRecoveryCode,
  getAdminGamificationStats,
  getAdminOverview,
  getAdminSessionReview,
  getAdminSessions,
  getAdminSystemStats,
  getAdminUserDetail,
  getAdminUsers,
  getOrCreateProgress,
  getProfile,
  getSessionHistory,
  getSessionReview,
  handleOnboardingStep,
  recoverAccountByCode,
  updateGrade,
  verifyAuthToken,
} from './store';
import {
  createCurriculumSession,
  getActiveAdaptiveConfiguration,
  getAllLevels,
  getAllTiers,
  getCognitiveCategoriesCatalog,
  getLevelConfiguration,
  getOrCreateUserMainProgress,
  getRecentAdaptiveEvaluationLogs,
  getUserSkillStates,
  saveAndActivateAdaptiveConfiguration,
  submitCurriculumSession,
  updateLevelConfiguration,
} from './domain/phase1-service';
import { generateAdaptiveLevelPacket, generateSingleCognitiveQuestion } from './domain/cognitive-generator';
import {
  getUserCognitiveAnalytics,
  getUserLearningHistory,
  HistoryRange,
  startRemedialSession,
} from './domain/phase3-service';
import {
  getAccountDeletionStatus,
  linkDeviceToCloudAccount,
  loginCloudAccount,
  OutboxSyncItem,
  processOutboxSyncBatch,
  registerCloudAccount,
  requestAccountDeletion,
} from './domain/phase4-sync-service';
import { evaluateAndGetAchievements } from './domain/phase5-gamification';
import {
  AdminRole,
  archiveCmsQuestion,
  createCmsQuestion,
  listAdminAuditLogs,
  listCmsQuestions,
  publishCmsQuestion,
  resolveAdminRole,
} from './domain/phase6-admin-service';
import {
  abandonSession,
  getActiveSession,
  getContentPackage,
  getLevelDetail,
  getProgressOverview,
  getRewardSummary,
  getSessionDetail,
  getSessionResult,
  saveSingleAnswer,
  startOrResumeSession,
  submitSession,
} from './domain/phase2-service';
import { isMainCognitiveCategory, isValidDifficulty } from './domain/model';
import { SessionPurpose, SubmitAnswer, TestCategory } from './types';

interface AuthedRequest extends express.Request {
  authUserId?: string;
}

export const app = express();
const corsOrigins = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(',').map((s) => s.trim()).filter(Boolean)
  : undefined;
app.use(cors(corsOrigins && corsOrigins.length > 0 ? { origin: corsOrigins } : undefined));
app.use(express.json({ limit: '5mb' }));
app.use(express.static(path.join(__dirname, '../public')));

const VALID_CATEGORIES: TestCategory[] = ['COGNITIVE', 'ACCURACY', 'PROJECTIVE', 'SITUATIONAL'];

function sendError(res: express.Response, err: unknown) {
  if (err instanceof ApiError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
    return;
  }
  console.error('[InternalError]', err);
  const message = process.env.NODE_ENV === 'production' ? 'Terjadi kesalahan internal server.' : (err as Error).message;
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message, details: {} } });
}

const authRateMap = new Map<string, number[]>();

function checkAuthRateLimit(ip: string): boolean {
  const now = Date.now();
  const windowMs = 60 * 1000;
  const maxReqs = 30;
  const hits = (authRateMap.get(ip) || []).filter((t) => now - t < windowMs);
  if (hits.length >= maxReqs) return false;
  hits.push(now);
  authRateMap.set(ip, hits);
  return true;
}

function requireAuth(req: AuthedRequest, res: express.Response, next: express.NextFunction) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) {
    res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Token autentikasi diperlukan.', details: {} } });
    return;
  }
  const verified = verifyAuthToken(token);
  if (!verified) {
    res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Token tidak valid.', details: {} } });
    return;
  }
  if ('expired' in verified) {
    res.status(401).json({ error: { code: 'TOKEN_EXPIRED', message: 'Token kedaluwarsa.', details: {} } });
    return;
  }
  req.authUserId = verified.userId;
  next();
}

interface AuthedAdminRequest extends express.Request {
  adminRole?: AdminRole;
}

function getServerAdminRole(): AdminRole {
  const configured = String(process.env.ADMIN_ROLE || 'ANALYST').toUpperCase();
  if (configured === 'SUPER_ADMIN' || configured === 'CONTENT_MANAGER' || configured === 'ANALYST') {
    return configured;
  }
  return 'ANALYST';
}

function requireAdmin(req: AuthedAdminRequest, res: express.Response, next: express.NextFunction) {
  const configuredKey = process.env.ADMIN_KEY || '';
  if (!configuredKey) {
    res.status(503).json({
      error: { code: 'ADMIN_DISABLED', message: 'ADMIN_KEY belum dikonfigurasi pada environment.', details: {} },
    });
    return;
  }
  const provided = String(req.headers['x-admin-key'] || '');
  const a = Buffer.from(provided);
  const b = Buffer.from(configuredKey);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    res.status(401).json({
      error: { code: 'ADMIN_UNAUTHORIZED', message: 'Kunci admin tidak valid.', details: {} },
    });
    return;
  }
  req.adminRole = getServerAdminRole();
  next();
}

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'appvkotest-backend' });
});

app.post('/api/v1/auth/recovery-code', requireAuth, (req: AuthedRequest, res) => {
  try {
    res.json(generateRecoveryCode(req.authUserId!));
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/v1/auth/recover', (req, res) => {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  if (!checkAuthRateLimit(ip)) {
    res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Terlalu banyak permintaan. Coba lagi sebentar.', details: {} } });
    return;
  }
  try {
    const { recoveryCode } = (req.body || {}) as { recoveryCode?: string };
    res.json(recoverAccountByCode(recoveryCode || ''));
  } catch (err) {
    sendError(res, err);
  }
});

if (process.env.NODE_ENV !== 'production') {
  app.get('/api/dev/preview', (req, res) => {
    const stageRaw = String(req.query.stage || 'SD').toUpperCase() as Stage;
    const stage: Stage = STAGE_ORDER.includes(stageRaw) ? stageRaw : 'SD';
    const catRaw = String(req.query.category || 'COGNITIVE').toUpperCase() as TestCategory;
    const category: TestCategory = VALID_CATEGORIES.includes(catRaw) ? catRaw : 'COGNITIVE';
    const level = Math.max(0, Math.min(10, Number(req.query.level ?? 0) || 0));
    const count = Math.max(1, Math.min(10, Number(req.query.count ?? 5) || 5));
    const seed = String(req.query.seed || `dev-${stage}-${category}-${level}-${Date.now()}`);
    const questions = generateQuestionPacket(category, level, count, seed, stage);
    res.json({ stage, category, level, count, seed, questions });
  });
}

app.post('/api/v1/auth/session', (req, res) => {
  const ip = req.ip || 'local';
  if (!checkAuthRateLimit(ip)) {
    res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Terlalu banyak permintaan. Coba sebentar lagi.', details: {} } });
    return;
  }
  res.json(createAuthSession());
});

app.get('/api/v1/profile', requireAuth, (req: AuthedRequest, res) => {
  res.json(getProfile(req.authUserId!));
});

app.post('/api/v1/profile/onboarding', requireAuth, (req: AuthedRequest, res) => {
  const { userId: _ignored, ...body } = req.body;
  try {
    res.json(handleOnboardingStep(req.authUserId!, body));
  } catch (err) {
    sendError(res, err);
  }
});

app.patch('/api/v1/profile/grade', requireAuth, (req: AuthedRequest, res) => {
  const { grade } = req.body as { grade: number };
  try {
    res.json({ profile: updateGrade(req.authUserId!, Number(grade)) });
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/v1/profile/stage', requireAuth, (req: AuthedRequest, res) => {
  const { stage, grade, confirm } = req.body as {
    stage: Stage;
    grade?: number;
    confirm?: boolean;
  };
  if (!confirm) {
    res.status(400).json({ error: { code: 'CONFIRM_REQUIRED', message: 'Konfirmasi diperlukan.', details: {} } });
    return;
  }
  try {
    res.json(changeStage(req.authUserId!, stage, grade));
  } catch (err) {
    sendError(res, err);
  }
});

app.get('/api/v1/progress', requireAuth, (req: AuthedRequest, res) => {
  res.json(getOrCreateProgress(req.authUserId!));
});

app.get('/api/v1/history', requireAuth, (req: AuthedRequest, res) => {
  const limit = Number(req.query.limit || 20);
  res.json(getSessionHistory(req.authUserId!, Number.isNaN(limit) ? 20 : limit));
});

app.get('/api/v1/tests/sessions/:sessionId/review', requireAuth, (req: AuthedRequest, res) => {
  try {
    res.json(getSessionReview(req.authUserId!, String(req.params.sessionId)));
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/v1/tests/sessions', requireAuth, (req: AuthedRequest, res) => {
  const { category = 'COGNITIVE', level = 0, count = 5, purpose = 'LEVEL' } = req.body as {
    category?: TestCategory;
    level?: number;
    count?: number;
    purpose?: SessionPurpose;
  };

  // stage and userId from client body are intentionally ignored
  const upperCat = String(category).toUpperCase() as TestCategory;
  if (!VALID_CATEGORIES.includes(upperCat)) {
    res.status(400).json({ error: { code: 'INVALID_CATEGORY', message: 'Kategori tidak valid.', details: {} } });
    return;
  }

  const session = createTestSession(
    req.authUserId!,
    upperCat,
    Number.isNaN(Number(level)) ? 0 : Number(level),
    Number(count) || 5,
    purpose === 'PLACEMENT' ? 'PLACEMENT' : 'LEVEL',
  );
  res.json(session);
});

app.post('/api/v1/tests/submit', requireAuth, (req: AuthedRequest, res) => {
  const { sessionId, answers = [], idempotencyKey } = req.body as {
    sessionId?: string;
    answers?: SubmitAnswer[];
    idempotencyKey?: string;
  };

  if (!sessionId) {
    res.status(400).json({ error: { code: 'SESSION_ID_REQUIRED', message: 'sessionId wajib diisi.', details: {} } });
    return;
  }

  try {
    const result = evaluateSessionSubmission(sessionId, answers, idempotencyKey, req.authUserId!);
    res.json(result);
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/v1/tests/projective-drawing', requireAuth, (req: AuthedRequest, res) => {
  const { level = 0, imageDataUrl, strokeCount = 0, drawingMs = 0 } = req.body as {
    level?: number;
    imageDataUrl?: string;
    strokeCount?: number;
    drawingMs?: number;
  };

  if (!imageDataUrl || !imageDataUrl.startsWith('data:image/png;base64,')) {
    res.status(400).json({ error: { code: 'INVALID_PNG', message: 'Format PNG tidak valid.', details: {} } });
    return;
  }

  if (Number(strokeCount) < 5 || Number(drawingMs) < 10000) {
    res.status(400).json({
      error: { code: 'MIN_DRAWING_REQUIREMENT', message: 'Minimal 5 goresan dan 10 detik menggambar.', details: {} },
    });
    return;
  }

  const safeLevel = Number.isInteger(Number(level)) ? Math.floor(Number(level)) : NaN;
  if (!Number.isInteger(safeLevel) || safeLevel < 0 || safeLevel > 10) {
    res.status(400).json({ error: { code: 'INVALID_LEVEL', message: 'Level harus berupa bilangan bulat 0-10.', details: {} } });
    return;
  }
  const safeUserId = String(req.authUserId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeUserId) {
    res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'User ID tidak valid.', details: {} } });
    return;
  }
  const uploadsDir = path.resolve(__dirname, '../uploads/drawings');
  fs.mkdirSync(uploadsDir, { recursive: true });
  const fileName = `${safeUserId}-lv${safeLevel}-${Date.now()}.png`;
  const filePath = path.resolve(uploadsDir, fileName);
  if (!filePath.startsWith(uploadsDir + path.sep)) {
    res.status(400).json({ error: { code: 'INVALID_PATH', message: 'Path file tidak valid.', details: {} } });
    return;
  }
  const base64Data = imageDataUrl.replace(/^data:image\/png;base64,/, '');
  if (Buffer.byteLength(base64Data, 'base64') > 2 * 1024 * 1024) {
    res.status(413).json({ error: { code: 'FILE_TOO_LARGE', message: 'Ukuran gambar maksimal 2MB.', details: {} } });
    return;
  }
  fs.writeFileSync(filePath, base64Data, 'base64');

  res.json({ saved: true, fileName });
});

app.get('/api/v1/admin/overview', requireAdmin, (_req, res) => {
  try {
    res.json(getAdminOverview());
  } catch (err) {
    sendError(res, err);
  }
});

app.get('/api/v1/admin/users', requireAdmin, (req, res) => {
  try {
    const limit = Number(req.query.limit || 50);
    const filters = {
      search: req.query.search ? String(req.query.search) : undefined,
      stage: req.query.stage ? String(req.query.stage).toUpperCase() : undefined,
      onboarding: req.query.onboarding ? String(req.query.onboarding).toUpperCase() : undefined,
      consent: req.query.consent ? String(req.query.consent).toUpperCase() : undefined,
    };
    res.json({ users: getAdminUsers(Number.isNaN(limit) ? 50 : limit, filters) });
  } catch (err) {
    sendError(res, err);
  }
});

app.get('/api/v1/admin/users/:userId', requireAdmin, (req, res) => {
  try {
    res.json(getAdminUserDetail(String(req.params.userId)));
  } catch (err) {
    sendError(res, err);
  }
});

app.delete('/api/v1/admin/users/:userId', requireAdmin, (req, res) => {
  try {
    res.json(deleteAdminUser(String(req.params.userId)));
  } catch (err) {
    sendError(res, err);
  }
});

app.get('/api/v1/admin/sessions', requireAdmin, (req, res) => {
  try {
    const limit = Number(req.query.limit || 50);
    const filters = {
      stage: req.query.stage ? String(req.query.stage).toUpperCase() : undefined,
      category: req.query.category ? String(req.query.category).toUpperCase() : undefined,
      passed: req.query.passed ? String(req.query.passed).toLowerCase() : undefined,
      purpose: req.query.purpose ? String(req.query.purpose).toUpperCase() : undefined,
      search: req.query.search ? String(req.query.search) : undefined,
    };
    res.json({ sessions: getAdminSessions(Number.isNaN(limit) ? 50 : limit, filters) });
  } catch (err) {
    sendError(res, err);
  }
});

app.get('/api/v1/admin/sessions/:sessionId/review', requireAdmin, (req, res) => {
  try {
    res.json(getAdminSessionReview(String(req.params.sessionId)));
  } catch (err) {
    sendError(res, err);
  }
});

app.get('/api/v1/admin/questions/preview', requireAdmin, (req, res) => {
  try {
    const stageRaw = String(req.query.stage || 'SD').toUpperCase() as Stage;
    const stage: Stage = STAGE_ORDER.includes(stageRaw) ? stageRaw : 'SD';
    const catRaw = String(req.query.category || 'COGNITIVE').toUpperCase() as TestCategory;
    const category: TestCategory = VALID_CATEGORIES.includes(catRaw) ? catRaw : 'COGNITIVE';
    const level = Math.max(0, Math.min(10, Number(req.query.level ?? 0) || 0));
    const count = Math.max(1, Math.min(10, Number(req.query.count ?? 5) || 5));
    const seed = String(req.query.seed || `admin-${stage}-${category}-${level}-${Date.now()}`);
    const questions = generateQuestionPacket(category, level, count, seed, stage);
    res.json({ stage, category, level, count, seed, questions });
  } catch (err) {
    sendError(res, err);
  }
});

app.get('/api/v1/admin/gamification', requireAdmin, (_req, res) => {
  try {
    res.json(getAdminGamificationStats());
  } catch (err) {
    sendError(res, err);
  }
});

app.get('/api/v1/admin/system', requireAdmin, (_req, res) => {
  try {
    res.json(getAdminSystemStats());
  } catch (err) {
    sendError(res, err);
  }
});

app.get('/api/v1/admin/drawings', requireAdmin, (_req, res) => {
  try {
    const uploadsDir = path.join(__dirname, '../uploads/drawings');
    fs.mkdirSync(uploadsDir, { recursive: true });
    const files = fs
      .readdirSync(uploadsDir)
      .filter((f) => f.endsWith('.png'))
      .map((fileName) => {
        const stat = fs.statSync(path.join(uploadsDir, fileName));
        const match = fileName.match(/^(.+)-lv(\d+)-(\d+)\.png$/);
        return {
          fileName,
          userId: match ? match[1] : null,
          level: match ? Number(match[2]) : null,
          sizeBytes: stat.size,
          modifiedAt: stat.mtime.toISOString(),
        };
      })
      .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt))
      .slice(0, 80);
    res.json({ drawings: files });
  } catch (err) {
    sendError(res, err);
  }
});

app.get('/api/v1/admin/drawings/:fileName', requireAdmin, (req, res) => {
  const fileName = String(req.params.fileName || '');
  if (!/^[a-zA-Z0-9._-]+\.png$/.test(fileName)) {
    res.status(400).json({ error: { code: 'INVALID_FILE_NAME', message: 'Nama file tidak valid.', details: {} } });
    return;
  }
  const filePath = path.join(__dirname, '../uploads/drawings', fileName);
  if (!fs.existsSync(filePath)) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Gambar tidak ditemukan.', details: {} } });
    return;
  }
  res.sendFile(filePath);
});

app.delete('/api/v1/admin/drawings/:fileName', requireAdmin, (req, res) => {
  const fileName = String(req.params.fileName || '');
  if (!/^[a-zA-Z0-9._-]+\.png$/.test(fileName)) {
    res.status(400).json({ error: { code: 'INVALID_FILE_NAME', message: 'Nama file tidak valid.', details: {} } });
    return;
  }
  const filePath = path.join(__dirname, '../uploads/drawings', fileName);
  if (!fs.existsSync(filePath)) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Gambar tidak ditemukan.', details: {} } });
    return;
  }
  fs.unlinkSync(filePath);
  res.json({ deleted: true, fileName });
});

// ============================================================================
// Phase 1 Endpoints — 5 Tiers / 55 Levels, 7 Cognitive Categories & Adaptive D1-D4
// ============================================================================

app.get('/api/v1/curriculum/categories', (_req, res) => {
  try {
    res.json({ categories: getCognitiveCategoriesCatalog(false) });
  } catch (err) {
    sendError(res, err);
  }
});

app.get('/api/v1/curriculum/tiers', (_req, res) => {
  try {
    res.json({ tiers: getAllTiers() });
  } catch (err) {
    sendError(res, err);
  }
});

app.get('/api/v1/curriculum/levels', (req, res) => {
  try {
    const tierId = req.query.tierId ? Number(req.query.tierId) : undefined;
    res.json({ levels: getAllLevels(tierId && !Number.isNaN(tierId) ? tierId : undefined) });
  } catch (err) {
    sendError(res, err);
  }
});

app.get('/api/v1/curriculum/levels/:levelId', (req, res) => {
  try {
    res.json(getLevelDetail(Number(req.params.levelId)));
  } catch (err) {
    sendError(res, err);
  }
});

app.get('/api/v1/curriculum/progress', requireAuth, (req: AuthedRequest, res) => {
  try {
    res.json(getProgressOverview(req.authUserId!));
  } catch (err) {
    sendError(res, err);
  }
});

app.get('/api/v1/curriculum/content-package', requireAuth, (req: AuthedRequest, res) => {
  try {
    res.json(getContentPackage(req.authUserId!, Number(req.query.levelId)));
  } catch (err) {
    sendError(res, err);
  }
});

app.get('/api/v1/curriculum/rewards', requireAuth, (req: AuthedRequest, res) => {
  try {
    res.json(getRewardSummary(req.authUserId!, Number(req.query.limit || 30)));
  } catch (err) {
    sendError(res, err);
  }
});

app.get('/api/v1/curriculum/sessions/active', requireAuth, (req: AuthedRequest, res) => {
  try {
    res.json({ session: getActiveSession(req.authUserId!) });
  } catch (err) {
    sendError(res, err);
  }
});

app.get('/api/v1/curriculum/sessions/:sessionId', requireAuth, (req: AuthedRequest, res) => {
  try {
    res.json(getSessionDetail(req.authUserId!, String(req.params.sessionId)));
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/v1/curriculum/sessions/:sessionId/answers', requireAuth, (req: AuthedRequest, res) => {
  try {
    res.json(saveSingleAnswer(req.authUserId!, String(req.params.sessionId), req.body || {}));
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/v1/curriculum/sessions/:sessionId/abandon', requireAuth, (req: AuthedRequest, res) => {
  try {
    res.json(abandonSession(req.authUserId!, String(req.params.sessionId)));
  } catch (err) {
    sendError(res, err);
  }
});

app.get('/api/v1/curriculum/sessions/:sessionId/result', requireAuth, (req: AuthedRequest, res) => {
  try {
    res.json(getSessionResult(req.authUserId!, String(req.params.sessionId)));
  } catch (err) {
    sendError(res, err);
  }
});

// Phase 3 Endpoints — Cognitive Analytics, Recommendations, Remedial & History
app.get('/api/v1/curriculum/analytics', requireAuth, (req: AuthedRequest, res) => {
  try {
    const rawRange = String(req.query.range || 'all');
    const range: HistoryRange = rawRange === '7d' || rawRange === '30d' ? rawRange : 'all';
    res.json(getUserCognitiveAnalytics(req.authUserId!, range));
  } catch (err) {
    sendError(res, err);
  }
});

app.get('/api/v1/curriculum/recommendations', requireAuth, (req: AuthedRequest, res) => {
  try {
    const analytics = getUserCognitiveAnalytics(req.authUserId!, 'all');
    res.json({
      recommendations: analytics.recommendations,
      remedialPlan: analytics.remedialPlan,
      sequencingWeights: analytics.sequencingWeights,
    });
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/v1/curriculum/remedial/sessions', requireAuth, (req: AuthedRequest, res) => {
  try {
    const { category } = (req.body || {}) as { category?: string };
    res.json(startRemedialSession(req.authUserId!, category ? String(category).toUpperCase() : undefined));
  } catch (err) {
    sendError(res, err);
  }
});

app.get('/api/v1/curriculum/history', requireAuth, (req: AuthedRequest, res) => {
  try {
    const rawRange = String(req.query.range || '30d');
    const range: HistoryRange = rawRange === '7d' || rawRange === 'all' ? rawRange : '30d';
    res.json(getUserLearningHistory(req.authUserId!, range));
  } catch (err) {
    sendError(res, err);
  }
});

// Phase 4 Endpoints — Hybrid Cloud Sync, Account Linking & Deletion
app.post('/api/v1/auth/register', (req, res) => {
  const ip = req.ip || 'local';
  if (!checkAuthRateLimit(ip)) {
    res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Terlalu banyak permintaan.', details: {} } });
    return;
  }
  try {
    const { email, password } = (req.body || {}) as {
      email?: string;
      password?: string;
    };
    res.json(registerCloudAccount(email || '', password || ''));
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/v1/auth/login', (req, res) => {
  const ip = req.ip || 'local';
  if (!checkAuthRateLimit(ip)) {
    res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Terlalu banyak permintaan.', details: {} } });
    return;
  }
  try {
    const { email, password } = (req.body || {}) as { email?: string; password?: string };
    res.json(loginCloudAccount(email || '', password || ''));
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/v1/account/link-device', requireAuth, (req: AuthedRequest, res) => {
  try {
    const { email, password } = (req.body || {}) as { email?: string; password?: string };
    res.json(linkDeviceToCloudAccount(req.authUserId!, email || '', password || ''));
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/v1/sync', requireAuth, (req: AuthedRequest, res) => {
  try {
    const { events = [] } = (req.body || {}) as { events?: OutboxSyncItem[] };
    res.json(processOutboxSyncBatch(req.authUserId!, Array.isArray(events) ? events : []));
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/v1/account/deletion-request', requireAuth, (req: AuthedRequest, res) => {
  try {
    res.json(requestAccountDeletion(req.authUserId!));
  } catch (err) {
    sendError(res, err);
  }
});

app.get('/api/v1/account/deletion-status/:requestId', (req, res) => {
  try {
    res.json(getAccountDeletionStatus(String(req.params.requestId)));
  } catch (err) {
    sendError(res, err);
  }
});

// Phase 5 Endpoints — Achievements
app.get('/api/v1/curriculum/achievements', requireAuth, (req: AuthedRequest, res) => {
  try {
    res.json({ achievements: evaluateAndGetAchievements(req.authUserId!) });
  } catch (err) {
    sendError(res, err);
  }
});

// Phase 6 Endpoints — Admin CMS, RBAC & Audit Logs
app.get('/api/v1/admin/cms/questions', requireAdmin, (req, res) => {
  try {
    const status = req.query.status ? String(req.query.status) : undefined;
    res.json({ questions: listCmsQuestions(status) });
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/v1/admin/cms/questions', requireAdmin, (req: AuthedAdminRequest, res) => {
  try {
    const role = req.adminRole || 'ANALYST';
    res.json({ question: createCmsQuestion(role, req.body || {}) });
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/v1/admin/cms/questions/:questionId/publish', requireAdmin, (req: AuthedAdminRequest, res) => {
  try {
    const role = req.adminRole || 'ANALYST';
    res.json({ question: publishCmsQuestion(role, String(req.params.questionId)) });
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/v1/admin/cms/questions/:questionId/archive', requireAdmin, (req: AuthedAdminRequest, res) => {
  try {
    const role = req.adminRole || 'ANALYST';
    res.json(archiveCmsQuestion(role, String(req.params.questionId)));
  } catch (err) {
    sendError(res, err);
  }
});

app.get('/api/v1/admin/audit-logs', requireAdmin, (req: AuthedAdminRequest, res) => {
  try {
    const role = req.adminRole || 'ANALYST';
    res.json({ logs: listAdminAuditLogs(role, Number(req.query.limit || 50)) });
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/v1/curriculum/sessions', requireAuth, (req: AuthedRequest, res) => {
  try {
    const { mode, levelId, category, questionCount, forceNew } = (req.body || {}) as {
      mode?: 'MAIN_LEVEL' | 'CATEGORY_PRACTICE';
      levelId?: number;
      category?: string;
      questionCount?: number;
      forceNew?: boolean;
    };
    res.json(startOrResumeSession(req.authUserId!, { mode, levelId, category, questionCount, forceNew }));
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/v1/curriculum/submit', requireAuth, (req: AuthedRequest, res) => {
  try {
    const { sessionId, answers = [] } = (req.body || {}) as {
      sessionId?: string;
      answers?: SubmitAnswer[];
    };
    if (!sessionId) {
      res.status(400).json({ error: { code: 'SESSION_ID_REQUIRED', message: 'sessionId wajib diisi.', details: {} } });
      return;
    }
    res.json(submitSession(req.authUserId!, sessionId, answers as any));
  } catch (err) {
    sendError(res, err);
  }
});

// Admin Phase 1 Configuration & Audit Endpoints
app.get('/api/v1/admin/curriculum', requireAdmin, (_req, res) => {
  try {
    res.json({
      categories: getCognitiveCategoriesCatalog(true),
      tiers: getAllTiers(),
      levels: getAllLevels(),
      adaptiveConfig: getActiveAdaptiveConfiguration(),
      recentAdaptiveLogs: getRecentAdaptiveEvaluationLogs(undefined, 30),
    });
  } catch (err) {
    sendError(res, err);
  }
});

app.patch('/api/v1/admin/curriculum/adaptive-config', requireAdmin, (req, res) => {
  try {
    const updated = saveAndActivateAdaptiveConfiguration(req.body || {});
    res.json({ adaptiveConfig: updated });
  } catch (err) {
    sendError(res, err);
  }
});

app.patch('/api/v1/admin/curriculum/levels/:levelId', requireAdmin, (req, res) => {
  try {
    const levelId = Number(req.params.levelId);
    const updated = updateLevelConfiguration(levelId, req.body || {});
    res.json({ level: updated });
  } catch (err) {
    sendError(res, err);
  }
});

app.get('/api/v1/admin/curriculum/preview', requireAdmin, (req, res) => {
  try {
    const seed = String(req.query.seed || `admin-p1-${Date.now()}`);
    if (req.query.levelId) {
      const levelConfig = getLevelConfiguration(Number(req.query.levelId));
      const diffRaw = String(req.query.difficulty || levelConfig.minDifficulty).toUpperCase();
      const diff = isValidDifficulty(diffRaw) ? diffRaw : levelConfig.minDifficulty;
      const questions = generateAdaptiveLevelPacket({
        levelConfig,
        difficultyByCategory: {},
        defaultDifficulty: diff,
        seed,
      });
      res.json({ mode: 'MAIN_LEVEL', levelConfig, seed, questions });
      return;
    }
    const catRaw = String(req.query.category || 'NUMERICAL').toUpperCase();
    const category = isMainCognitiveCategory(catRaw) ? catRaw : 'NUMERICAL';
    const diffRaw = String(req.query.difficulty || 'D1').toUpperCase();
    const difficulty = isValidDifficulty(diffRaw) ? diffRaw : 'D1';
    const count = Math.max(1, Math.min(15, Number(req.query.count || 5) || 5));
    const questions = Array.from({ length: count }, (_, i) =>
      generateSingleCognitiveQuestion(category, difficulty, `${seed}-q${i}`, null),
    );
    res.json({ mode: 'CATEGORY_PRACTICE', category, difficulty, count, seed, questions });
  } catch (err) {
    sendError(res, err);
  }
});

if (require.main === module || process.env.NODE_ENV === 'production' || Boolean(process.env.PORT)) {
  const port = process.env.PORT || 3000;
  app.listen(port, () => {
    console.log(`appvkotest-backend running on port ${port}`);
  });
}
