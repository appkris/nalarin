import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import http from 'node:http';
import path from 'path';
import { app } from '../index';
import { db } from '../store';
import { splitSqlStatements } from '../db/mysql-client';
import { COGNITIVE_CATEGORIES, DomainAnswerSample } from '../domain/model';
import {
  DEFAULT_55_LEVELS,
  evaluateLevelCompletion,
  FIVE_TIER_DEFINITIONS,
} from '../domain/tier-config';
import { generateAdaptiveLevelPacket, generateSingleCognitiveQuestion } from '../domain/cognitive-generator';
import { migrateAndSeedPhase1Schema } from '../domain/phase1-service';

let server: http.Server;
let baseUrl = '';

test.before(async () => {
  process.env.ADMIN_KEY = 'test-admin-key';
  await new Promise<void>((resolve) => {
    server = app.listen(0, () => {
      const addr = server.address() as { port: number };
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

test('Konfigurasi 5 Tier & 55 Level serta 7 Kategori Kognitif sesuai spesifikasi Phase 1', () => {
  assert.equal(COGNITIVE_CATEGORIES.length, 7);
  assert.deepEqual(COGNITIVE_CATEGORIES, [
    'NUMERICAL',
    'LOGICAL',
    'VERBAL',
    'ABSTRACT',
    'SPATIAL',
    'CONCENTRATION',
    'PROBLEM_SOLVING',
  ]);

  assert.equal(FIVE_TIER_DEFINITIONS.length, 5);
  assert.deepEqual(
    FIVE_TIER_DEFINITIONS.map((t) => [t.tierId, t.name, t.startLevel, t.endLevel]),
    [
      [1, 'Foundation', 1, 10],
      [2, 'Exploration', 11, 20],
      [3, 'Analytical', 21, 30],
      [4, 'Strategic', 31, 42],
      [5, 'Professional', 43, 55],
    ],
  );

  assert.equal(DEFAULT_55_LEVELS.length, 55);
  assert.equal(DEFAULT_55_LEVELS[0].levelId, 1);
  assert.equal(DEFAULT_55_LEVELS[54].levelId, 55);

  // Setiap kombinasi 7 kategori x 4 difficulty (28 kombinasi) menghasilkan soal valid lengkap pembahasan
  for (const cat of COGNITIVE_CATEGORIES) {
    for (const diff of ['D1', 'D2', 'D3', 'D4'] as const) {
      const q = generateSingleCognitiveQuestion(cat, diff, `test-${cat}-${diff}`);
      assert.equal(q.category, cat);
      assert.equal(q.difficulty, diff);
      assert.equal(q.options.length, 4);
      assert.ok(q.options.includes(q.correctAnswer));
      assert.ok(q.explanation.length > 10);
    }
  }
});

test('Progression #1–#7: Aturan berurutan Level 1..55, larangan lompat level, pemisahan dari Adaptive & XP, serta eksklusi PROJECTIVE', async () => {
  // Buat user baru
  const authRes = await fetch(`${baseUrl}/api/v1/auth/session`, { method: 'POST' });
  const auth = (await authRes.json()) as { userId: string; token: string };
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${auth.token}`,
  };

  // Progression #1: Pengguna baru selalu memulai dari Level 1 (Tier 1)
  const progInitRes = await fetch(`${baseUrl}/api/v1/curriculum/progress`, { headers });
  assert.equal(progInitRes.status, 200);
  const progInit = (await progInitRes.json()) as any;
  assert.equal(progInit.progress.currentLevel, 1);
  assert.equal(progInit.progress.highestUnlockedLevel, 1);
  assert.equal(progInit.progress.currentTierId, 1);

  // Progression #5: Pengguna tidak dapat melompati Level (coba buka Level 2 atau Level 11 Tier 2 ditolak 403)
  const jumpRes = await fetch(`${baseUrl}/api/v1/curriculum/sessions`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ mode: 'MAIN_LEVEL', levelId: 2 }),
  });
  assert.equal(jumpRes.status, 403);

  const jumpTierRes = await fetch(`${baseUrl}/api/v1/curriculum/sessions`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ mode: 'MAIN_LEVEL', levelId: 11 }),
  });
  assert.equal(jumpTierRes.status, 403);

  // Progression #6: Perubahan Adaptive Difficulty (via latihan kategori bebas) TIDAK otomatis menaikkan Level
  const pracStartRes = await fetch(`${baseUrl}/api/v1/curriculum/sessions`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ mode: 'CATEGORY_PRACTICE', category: 'NUMERICAL', questionCount: 10 }),
  });
  assert.equal(pracStartRes.status, 200);
  const pracSession = (await pracStartRes.json()) as { sessionId: string; questions: Array<{ id: string }> };

  // Ambil kunci jawaban dari rekonstruksi generator di DB untuk mensimulasikan 10/10 benar (100%)
  const curRow = db
    .prepare('SELECT seed FROM curriculum_sessions WHERE session_id = ?')
    .get(pracSession.sessionId) as { seed: string };
  const perfectPracticeAnswers = pracSession.questions.map((q, idx) => {
    const full = generateSingleCognitiveQuestion('NUMERICAL', 'D1', `${curRow.seed}-q${idx}`);
    return { questionId: q.id, answer: full.correctAnswer, responseTimeMs: 1200 };
  });

  const pracSubRes = await fetch(`${baseUrl}/api/v1/curriculum/submit`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ sessionId: pracSession.sessionId, answers: perfectPracticeAnswers }),
  });
  assert.equal(pracSubRes.status, 200);
  const pracSub = (await pracSubRes.json()) as any;
  // Adaptive difficulty NUMERICAL naik D1 -> D2, TETAPI highestUnlockedLevel tetap 1!
  assert.equal(pracSub.adaptiveEvaluations[0].previousDifficulty, 'D1');
  assert.equal(pracSub.adaptiveEvaluations[0].newDifficulty, 'D2');

  const afterPracProg = await (await fetch(`${baseUrl}/api/v1/curriculum/progress`, { headers })).json();
  assert.equal(afterPracProg.skillStats.NUMERICAL.currentDifficulty, 'D2');
  assert.equal(afterPracProg.progress.highestUnlockedLevel, 1);

  // Progression #7: XP tinggi saja TIDAK membuka Level 2 tanpa kelulusan Level 1
  db.prepare(
    `INSERT INTO exp_events (user_id, source, amount, session_id) VALUES (?, 'PARTICIPATION', 5000, ?)`,
  ).run(auth.userId, `manual-xp-grant-${auth.userId}`);
  const afterXpGrant = await (await fetch(`${baseUrl}/api/v1/curriculum/progress`, { headers })).json();
  assert.equal(afterXpGrant.progress.highestUnlockedLevel, 1);

  // PROJECTIVE tidak memengaruhi kelulusan Level utama
  const projOnlyDecision = evaluateLevelCompletion({
    userId: auth.userId,
    levelConfig: DEFAULT_55_LEVELS[0],
    currentHighestUnlockedLevel: 1,
    alreadyCompletedBefore: false,
    answers: Array.from({ length: 10 }, (_, i): DomainAnswerSample => ({
      questionId: `p-${i}`,
      category: 'PROJECTIVE',
      difficulty: 'D1',
      isCorrect: true,
      validity: 'VALID',
    })),
  });
  assert.equal(projOnlyDecision.passed, false);
  assert.equal(projOnlyDecision.reasonCode, 'NON_COGNITIVE_EXCLUDED');

  // Progression #2: Gagal memenuhi syarat kelulusan Level 1 (jawab salah semua) -> Level 2 tetap terkunci
  const lv1FailStart = await (
    await fetch(`${baseUrl}/api/v1/curriculum/sessions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ mode: 'MAIN_LEVEL', levelId: 1 }),
    })
  ).json();
  const wrongAnswers = lv1FailStart.questions.map((q: any) => ({
    questionId: q.id,
    answer: '__DEFINITELY_WRONG_OPTION__',
    responseTimeMs: 1000,
  }));
  const lv1FailSub = await (
    await fetch(`${baseUrl}/api/v1/curriculum/submit`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ sessionId: lv1FailStart.sessionId, answers: wrongAnswers }),
    })
  ).json();
  assert.equal(lv1FailSub.levelProgression.passed, false);
  assert.equal(lv1FailSub.levelProgression.newHighestUnlockedLevel, 1);

  // Progression #3 & #4: Memenuhi syarat kelulusan Level 1 -> Level 2 terbuka secara berurutan + EXP Ledger idempoten
  const lv1PassStart = await (
    await fetch(`${baseUrl}/api/v1/curriculum/sessions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ mode: 'MAIN_LEVEL', levelId: 1 }),
    })
  ).json();
  const sesRow = db
    .prepare('SELECT seed, difficulty_snapshot_json, level_config_snapshot_json FROM curriculum_sessions WHERE session_id = ?')
    .get(lv1PassStart.sessionId) as { seed: string; difficulty_snapshot_json: string; level_config_snapshot_json: string };
  const reconstructedLv1 = generateAdaptiveLevelPacket({
    levelConfig: JSON.parse(sesRow.level_config_snapshot_json),
    difficultyByCategory: JSON.parse(sesRow.difficulty_snapshot_json),
    defaultDifficulty: 'D1',
    seed: sesRow.seed,
  });
  const correctLv1Answers = reconstructedLv1.map((q) => ({
    questionId: q.id,
    answer: q.correctAnswer,
    responseTimeMs: 1400,
  }));

  const lv1PassSub1 = await (
    await fetch(`${baseUrl}/api/v1/curriculum/submit`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ sessionId: lv1PassStart.sessionId, answers: correctLv1Answers }),
    })
  ).json();

  assert.equal(lv1PassSub1.levelProgression.passed, true);
  assert.equal(lv1PassSub1.levelProgression.newHighestUnlockedLevel, 2);
  assert.ok(lv1PassSub1.reward.gainedExp > 0);

  // Retry submit sesi yang sama TIDAK menggandakan EXP di ledger `exp_events`
  const expBeforeRetry = lv1PassSub1.reward.totalExp;
  const lv1PassSubRetry = await (
    await fetch(`${baseUrl}/api/v1/curriculum/submit`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ sessionId: lv1PassStart.sessionId, answers: correctLv1Answers }),
    })
  ).json();
  assert.equal(lv1PassSubRetry.reward.totalExp, expBeforeRetry);

  // Sekarang Level 2 sudah terbuka dan bisa dimulai, sedangkan Level 3 masih terkunci
  const lv2StartRes = await fetch(`${baseUrl}/api/v1/curriculum/sessions`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ mode: 'MAIN_LEVEL', levelId: 2 }),
  });
  assert.equal(lv2StartRes.status, 200);

  const lv3LockedRes = await fetch(`${baseUrl}/api/v1/curriculum/sessions`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ mode: 'MAIN_LEVEL', levelId: 3 }),
  });
  assert.equal(lv3LockedRes.status, 403);
});

test('Migration & Admin Config Test: Idempotensi migrasi, validasi DDL MySQL/MariaDB, dan update config via Admin', async () => {
  // 1. Jalankan ulang migrasi Phase 1 dua kali untuk memastikan 100% idempoten tanpa merusak data
  migrateAndSeedPhase1Schema(db);
  migrateAndSeedPhase1Schema(db);

  const tierCnt = (db.prepare('SELECT COUNT(*) AS c FROM tiers').get() as { c: number }).c;
  const levelCnt = (db.prepare('SELECT COUNT(*) AS c FROM levels').get() as { c: number }).c;
  const mainCatCnt = (
    db.prepare('SELECT COUNT(*) AS c FROM cognitive_categories WHERE is_main_path = 1').get() as { c: number }
  ).c;
  assert.equal(tierCnt, 5);
  assert.equal(levelCnt, 55);
  assert.equal(mainCatCnt, 7);

  // 2. Validasi file SQL MySQL UP & DOWN (kompatibilitas MariaDB 10.4 / MySQL 5.7+ / 8.0+)
  const upSql = fs.readFileSync(path.join(__dirname, '../../migrations/001_phase1_mysql_up.sql'), 'utf8');
  const downSql = fs.readFileSync(path.join(__dirname, '../../migrations/001_phase1_mysql_down.sql'), 'utf8');
  const upStmts = splitSqlStatements(upSql);
  const downStmts = splitSqlStatements(downSql);

  assert.ok(upStmts.length >= 18);
  assert.ok(downStmts.length >= 11);
  // Pastikan semua statement CREATE TABLE di MySQL memakai ENGINE=InnoDB & utf8mb4 dan IF NOT EXISTS
  for (const stmt of upStmts) {
    assert.ok(stmt.toUpperCase().includes('CREATE TABLE IF NOT EXISTS'));
    assert.ok(stmt.includes('ENGINE=InnoDB'));
    assert.ok(stmt.includes('utf8mb4'));
  }
  // Pastikan rollback DOWN tidak menyentuh tabel existing (`users`, `exp_events`, `test_sessions`)
  assert.equal(downSql.toLowerCase().includes('drop table if exists users'), false);
  assert.equal(downSql.toLowerCase().includes('drop table if exists exp_events'), false);
  assert.equal(downSql.toLowerCase().includes('drop table if exists test_sessions'), false);

  // 3. Test Admin Console API untuk baca & update Adaptive Configuration serta penolakan PROJECTIVE di jalur utama
  const adminHeaders = { 'Content-Type': 'application/json', 'X-Admin-Key': 'test-admin-key' };
  const adminCurRes = await fetch(`${baseUrl}/api/v1/admin/curriculum`, { headers: adminHeaders });
  assert.equal(adminCurRes.status, 200);
  const adminCur = (await adminCurRes.json()) as any;
  assert.equal(adminCur.tiers.length, 5);
  assert.equal(adminCur.levels.length, 55);

  const patchCfgRes = await fetch(`${baseUrl}/api/v1/admin/curriculum/adaptive-config`, {
    method: 'PATCH',
    headers: adminHeaders,
    body: JSON.stringify({
      configVersion: 'adaptive-v1.1-test',
      minValidAnswers: 10,
      promoteThresholdPct: 90,
      remedialThresholdPct: 70,
      cooldownAnswersAfterChange: 5,
    }),
  });
  assert.equal(patchCfgRes.status, 200);
  const patchedCfg = (await patchCfgRes.json()) as any;
  assert.equal(patchedCfg.adaptiveConfig.configVersion, 'adaptive-v1.1-test');

  const rejectProjRes = await fetch(`${baseUrl}/api/v1/admin/curriculum/levels/1`, {
    method: 'PATCH',
    headers: adminHeaders,
    body: JSON.stringify({
      categoryWeights: [{ category: 'PROJECTIVE', weight: 1 }],
    }),
  });
  assert.equal(rejectProjRes.status, 400);
});
