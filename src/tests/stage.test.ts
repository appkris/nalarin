import test from 'node:test';
import assert from 'node:assert/strict';
import { suggestStageByAge } from '../stage-config';
import {
  ApiError,
  changeStage,
  createTestSession,
  db,
  evaluateSessionSubmission,
  getOrCreateProgress,
  handleOnboardingStep,
  migrateSchema,
} from '../store';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { DatabaseSync } = require('node:sqlite');

test('saran tahap dari usia dan validasi batas usia', () => {
  assert.equal(suggestStageByAge(8), 'SD');
  assert.equal(suggestStageByAge(14), 'SMP');
  assert.equal(suggestStageByAge(17), 'SMA');
  assert.equal(suggestStageByAge(20), 'KULIAH');
  assert.equal(suggestStageByAge(28), 'KERJA');

  const uid = `age-test-${Date.now()}`;
  const currentYear = new Date().getUTCFullYear();
  assert.throws(
    () => handleOnboardingStep(uid, { step: 'AGE', birthYear: currentYear - 4 }),
    (err: unknown) => err instanceof ApiError && err.code === 'INVALID_AGE',
  );
  assert.throws(
    () => handleOnboardingStep(uid, { step: 'AGE', birthYear: currentYear - 105 }),
    (err: unknown) => err instanceof ApiError && err.code === 'INVALID_AGE',
  );
});

test('jeda 30 hari perubahan tahap dan reuse user_stage_state saat kembali', () => {
  const uid = `stage-cd-${Date.now()}`;
  handleOnboardingStep(uid, { step: 'STAGE', stage: 'SD' });
  handleOnboardingStep(uid, { step: 'GRADE', grade: 4 });

  const firstChange = changeStage(uid, 'SMP', 7);
  assert.equal(firstChange.direction, 'FORWARD');
  assert.equal(firstChange.placementOffered, true);

  // Kedua dalam < 30 hari ditolak 409 STAGE_CHANGE_COOLDOWN
  assert.throws(
    () => changeStage(uid, 'SMA', 10),
    (err: unknown) => err instanceof ApiError && err.status === 409 && err.code === 'STAGE_CHANGE_COOLDOWN',
  );

  // Simulasikan sudah lewat 31 hari, lalu kembali ke SD -> pakai kembali state lama
  const past = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000).toISOString();
  db.prepare('UPDATE users SET stage_changed_at = ? WHERE id = ?').run(past, uid);

  const backToSd = changeStage(uid, 'SD', 4);
  assert.equal(backToSd.direction, 'BACKWARD');
  assert.equal(backToSd.placementOffered, false);
  assert.equal(backToSd.startLevels.COGNITIVE, 1);
});

test('penempatan memetakan skor ke start_level dengan batas 0-10 dan tanpa EXP', () => {
  const uid = `place-${Date.now()}`;
  handleOnboardingStep(uid, { step: 'STAGE', stage: 'SD' });
  handleOnboardingStep(uid, { step: 'GRADE', grade: 1 }); // default start_level = 0

  const session = createTestSession(uid, 'COGNITIVE', 0, 6, 'PLACEMENT');
  assert.equal(session.questions.length, 6);

  // Jawab 0 benar -> clamp minimal 0
  const res = evaluateSessionSubmission(session.sessionId, []);
  assert.equal(res.recommendedStartLevel, 0);
  assert.equal(res.gainedExp, 0);
});

test('sesi mengabaikan stage dari klien dan memakai stage profil', () => {
  const uid = `srv-stage-${Date.now()}`;
  handleOnboardingStep(uid, { step: 'STAGE', stage: 'SMP' });
  handleOnboardingStep(uid, { step: 'GRADE', grade: 7 });

  const session = createTestSession(uid, 'COGNITIVE', 2, 3, 'LEVEL');
  assert.equal(session.stage, 'SMP');
  assert.equal(session.questions[0].stage, 'SMP');
});

test('tierChanged berbasis tierIndex sehingga ganti tahap tidak memicu perayaan palsu', () => {
  const uid = `tier-idx-${Date.now()}`;
  handleOnboardingStep(uid, { step: 'STAGE', stage: 'SD' });
  handleOnboardingStep(uid, { step: 'GRADE', grade: 1 });

  const s1 = createTestSession(uid, 'SITUATIONAL', 0, 1, 'LEVEL');
  const r1 = evaluateSessionSubmission(s1.sessionId, []);
  assert.equal(r1.tierChanged, false);
  assert.equal(r1.tier, 'Pemula Ceria');

  changeStage(uid, 'SMA', 10);
  const progressAfter = getOrCreateProgress(uid);
  assert.equal(progressAfter.profile.tierIndex, 0);
  assert.equal(progressAfter.profile.tier, 'Pemula');
});

test('migrasi user_level_progress memindahkan data lama ke stage SD', () => {
  const memDb = new DatabaseSync(':memory:');
  memDb.exec(`
    CREATE TABLE user_level_progress (
      user_id TEXT NOT NULL,
      category TEXT NOT NULL,
      level INTEGER NOT NULL,
      best_score INTEGER NOT NULL DEFAULT 0,
      stars INTEGER NOT NULL DEFAULT 0,
      attempts INTEGER NOT NULL DEFAULT 1,
      PRIMARY KEY (user_id, category, level)
    );
    INSERT INTO user_level_progress (user_id, category, level, best_score, stars, attempts)
    VALUES ('legacy-u1', 'COGNITIVE', 0, 90, 2, 1);
  `);

  migrateSchema(memDb);

  const row = memDb
    .prepare('SELECT stage, passed, best_score, stars FROM user_level_progress WHERE user_id = ?')
    .get('legacy-u1') as { stage: string; passed: number; best_score: number; stars: number };

  assert.equal(row.stage, 'SD');
  assert.equal(row.passed, 1);
  assert.equal(row.best_score, 90);
  assert.equal(row.stars, 2);
});
