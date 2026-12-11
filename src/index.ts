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
  evaluateSessionSubmission,
  generateRecoveryCode,
  getAdminOverview,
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
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: (err as Error).message, details: {} } });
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

function requireAdmin(req: express.Request, res: express.Response, next: express.NextFunction) {
  const configuredKey = process.env.ADMIN_KEY || (process.env.NODE_ENV === 'production' ? '' : 'dev-admin-key');
  if (!configuredKey) {
    res.status(503).json({
      error: { code: 'ADMIN_DISABLED', message: 'ADMIN_KEY belum dikonfigurasi pada environment produksi.', details: {} },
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

  const uploadsDir = path.join(__dirname, '../uploads/drawings');
  fs.mkdirSync(uploadsDir, { recursive: true });
  const fileName = `${req.authUserId!}-lv${level}-${Date.now()}.png`;
  const filePath = path.join(uploadsDir, fileName);
  const base64Data = imageDataUrl.replace(/^data:image\/png;base64,/, '');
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
    res.json({ users: getAdminUsers(limit) });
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
        return { fileName, sizeBytes: stat.size, modifiedAt: stat.mtime.toISOString() };
      })
      .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt))
      .slice(0, 60);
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

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  app.listen(port, () => {
    console.log(`appvkotest-backend running on http://localhost:${port}`);
  });
}
