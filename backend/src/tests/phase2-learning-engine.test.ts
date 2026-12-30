import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { app } from '../index';
import { db } from '../store';
import {
  buildAssessmentEvaluationReport,
  canTransitionSessionStatus,
  EvaluatedAnswerDetail,
  validateAndScoreAnswer,
} from '../domain/assessment-engine';
import { generateAdaptiveLevelPacket } from '../domain/cognitive-generator';
import { getTierForLevel } from '../domain/tier-config';

let server: http.Server;
let baseUrl = '';

test.before(async () => {
  await new Promise<void>((resolve) => {
    server = app.listen(0, () => {
      baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
      resolve();
    });
  });
});

test.after(async () => {
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

function answerKeyFor(sessionId: string) {
  const row = db
    .prepare('SELECT seed, difficulty_snapshot_json, level_config_snapshot_json FROM curriculum_sessions WHERE session_id = ?')
    .get(sessionId) as { seed: string; difficulty_snapshot_json: string; level_config_snapshot_json: string };
  const cfg = JSON.parse(row.level_config_snapshot_json);
  return generateAdaptiveLevelPacket({
    levelConfig: cfg,
    difficultyByCategory: JSON.parse(row.difficulty_snapshot_json),
    defaultDifficulty: getTierForLevel(cfg.levelId).defaultDifficulty,
    seed: row.seed,
  });
}

function detail(id: string, validity: 'VALID' | 'SKIPPED' | 'INVALID', ok: boolean, cat = 'NUMERICAL'): EvaluatedAnswerDetail {
  return {
    answerId: id, sessionId: 's', questionId: id, questionVersion: 'v', category: cat, difficulty: 'D1',
    promptText: 'p', selectedOption: 'x', expectedAnswer: 'x', validity, isCorrect: ok,
    responseDurationMs: 1000, answeredAt: '', explanation: 'e',
  };
}

test('Assessment engine: accuracy = benar / valid; skipped & invalid tidak masuk denominator; transisi status tegas', () => {
  const report = buildAssessmentEvaluationReport({
    items: [
      detail('1', 'VALID', true),
      detail('2', 'VALID', false),
      detail('3', 'SKIPPED', false),
      detail('4', 'INVALID', false),
      detail('5', 'VALID', true, 'SPATIAL'),
    ],
  });
  assert.equal(report.validAnswers, 3);
  assert.equal(report.correctAnswers, 2);
  assert.equal(report.wrongAnswers, 1);
  assert.equal(report.skippedAnswers, 1);
  assert.equal(report.invalidAnswers, 1);
  assert.equal(report.accuracyPct, 67);
  assert.equal(report.categoryResults.length, 7);
  assert.equal(report.categoryResults.find((c) => c.category === 'NUMERICAL')!.sampleSufficient, false);

  const empty = buildAssessmentEvaluationReport({ items: [] });
  assert.equal(empty.accuracyPct, 0);
  assert.equal(empty.validAnswers, 0);

  assert.equal(canTransitionSessionStatus('CREATED', 'IN_PROGRESS'), true);
  assert.equal(canTransitionSessionStatus('COMPLETED', 'IN_PROGRESS'), false);
  assert.equal(canTransitionSessionStatus('ABANDONED', 'SUBMITTED'), false);
  assert.equal(canTransitionSessionStatus('SUBMITTED', 'COMPLETED'), false);
});

test('Assessment engine: validasi jawaban (opsi tidak sah = INVALID, versi salah = INVALID, kosong = SKIPPED)', () => {
  const q = {
    id: 'q1', category: 'NUMERICAL', difficulty: 'D1' as const, type: 'MULTIPLE_CHOICE', promptText: 'p',
    options: ['1', '2', '3', '4'], correctAnswer: '2', explanation: 'e', contentVersion: 'qgen-v1.0',
  };
  const base = { answerId: 'a', sessionId: 's', question: q, answeredAt: 't' };
  assert.equal(validateAndScoreAnswer({ ...base, rawAnswer: '2' }).isCorrect, true);
  assert.equal(validateAndScoreAnswer({ ...base, rawAnswer: '3' }).isCorrect, false);
  assert.equal(validateAndScoreAnswer({ ...base, rawAnswer: '99' }).validity, 'INVALID');
  assert.equal(validateAndScoreAnswer({ ...base, rawAnswer: '' }).validity, 'SKIPPED');
  assert.equal(validateAndScoreAnswer({ ...base, rawAnswer: '2', questionVersion: 'old' }).validity, 'INVALID');
  assert.equal(validateAndScoreAnswer({ ...base, rawAnswer: '2', rawDurationMs: 9_999_999 }).responseDurationMs, 600000);
});

test('E2E Phase 2: pilih level -> sesi -> jawab per soal -> resume -> submit -> hasil -> adaptive -> progression -> EXP idempoten', async () => {
  const auth = (await (await fetch(`${baseUrl}/api/v1/auth/session`, { method: 'POST' })).json()) as { userId: string; token: string };
  const H = { 'Content-Type': 'application/json', Authorization: `Bearer ${auth.token}` };
  const call = async (method: string, path: string, body?: unknown) => {
    const r = await fetch(`${baseUrl}${path}`, { method, headers: H, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, json: (await r.json()) as any };
  };

  // Pengguna baru: Level 1 AVAILABLE, lainnya LOCKED
  const p0 = await call('GET', '/api/v1/curriculum/progress');
  assert.equal(p0.json.levelStatuses[0].status, 'AVAILABLE');
  assert.equal(p0.json.levelStatuses[1].status, 'LOCKED');

  // Level terkunci tidak dapat dimulai
  assert.equal((await call('POST', '/api/v1/curriculum/sessions', { mode: 'MAIN_LEVEL', levelId: 3 })).status, 403);

  // Mulai sesi #1 dan pastikan tidak ada duplikat saat dibuka kembali
  const s1 = await call('POST', '/api/v1/curriculum/sessions', { mode: 'MAIN_LEVEL', levelId: 1 });
  assert.equal(s1.status, 200);
  assert.equal(s1.json.status, 'CREATED');
  assert.equal(s1.json.resumed, false);
  assert.equal(s1.json.questions.length, 8);
  assert.equal(s1.json.questions[0].correctAnswer, undefined);
  const again = await call('POST', '/api/v1/curriculum/sessions', { mode: 'MAIN_LEVEL', levelId: 1 });
  assert.equal(again.json.sessionId, s1.json.sessionId);
  assert.equal(again.json.resumed, true);
  assert.deepEqual(again.json.questions.map((q: any) => q.id), s1.json.questions.map((q: any) => q.id));
  assert.equal((await call('GET', '/api/v1/curriculum/sessions/active')).json.session.sessionId, s1.json.sessionId);
  const p1 = await call('GET', '/api/v1/curriculum/progress');
  assert.equal(p1.json.levelStatuses[0].status, 'IN_PROGRESS');

  const key1 = answerKeyFor(s1.json.sessionId);
  const sid1 = s1.json.sessionId;
  const ans = (i: number) => ({ questionId: key1[i].id, answer: key1[i].correctAnswer, questionVersion: key1[i].contentVersion, responseDurationMs: 1500 });

  // Simpan jawaban per soal, idempoten, validasi opsi & soal asing
  const a0 = await call('POST', `/api/v1/curriculum/sessions/${sid1}/answers`, ans(0));
  assert.equal(a0.json.saved, true);
  assert.equal(a0.json.isCorrect, undefined);
  assert.equal((await call('POST', `/api/v1/curriculum/sessions/${sid1}/answers`, ans(0))).json.alreadySaved, true);
  assert.equal((await call('POST', `/api/v1/curriculum/sessions/${sid1}/answers`, { questionId: 'nope', answer: 'x' })).status, 400);
  const bad = await call('POST', `/api/v1/curriculum/sessions/${sid1}/answers`, { questionId: key1[1].id, answer: '__bukan_opsi__' });
  assert.equal(bad.json.answerStatus, 'INVALID');
  const skip = await call('POST', `/api/v1/curriculum/sessions/${sid1}/answers`, { questionId: key1[2].id, status: 'SKIPPED' });
  assert.equal(skip.json.answerStatus, 'SKIPPED');

  // Resume: jawaban tersimpan dan status IN_PROGRESS, tanpa kebocoran kunci
  const resumed = await call('GET', `/api/v1/curriculum/sessions/${sid1}`);
  assert.equal(resumed.json.status, 'IN_PROGRESS');
  assert.equal(resumed.json.savedAnswers.length, 3);
  assert.equal(JSON.stringify(resumed.json).includes('correctAnswer'), false);

  // Submit: sisa jawaban dikirim di payload, soal 1 invalid & soal 2 skipped tidak masuk akurasi
  const rest = key1.slice(3).map((_, k) => ans(k + 3));
  const sub1 = await call('POST', '/api/v1/curriculum/submit', { sessionId: sid1, answers: rest });
  assert.equal(sub1.status, 200);
  assert.equal(sub1.json.sessionStatus, 'COMPLETED');
  assert.equal(sub1.json.assessment.skippedAnswers, 1);
  assert.equal(sub1.json.assessment.invalidAnswers, 1);
  assert.equal(sub1.json.assessment.validAnswers, 6);
  assert.equal(sub1.json.assessment.accuracyPct, 100);
  assert.equal(sub1.json.assessment.categoryResults.length, 7);
  // Level belum lulus karena jawaban valid kurang dari minimum, walau akurasi 100%
  assert.equal(sub1.json.levelProgression.passed, false);

  // Sesi selesai tidak menerima jawaban baru; hasil dapat dibuka kembali
  assert.equal((await call('POST', `/api/v1/curriculum/sessions/${sid1}/answers`, ans(3))).status, 409);
  assert.equal((await call('GET', `/api/v1/curriculum/sessions/${sid1}/result`)).json.assessment.accuracyPct, 100);

  // Sesi #2 (percobaan baru, ID berbeda), jawab semua dengan benar -> lulus, Level 2 terbuka
  const s2 = await call('POST', '/api/v1/curriculum/sessions', { mode: 'MAIN_LEVEL', levelId: 1 });
  assert.notEqual(s2.json.sessionId, sid1);
  const sid2 = s2.json.sessionId;
  const key2 = answerKeyFor(sid2);
  const all = key2.map((q) => ({ questionId: q.id, answer: q.correctAnswer, responseTimeMs: 1200 }));
  const sub2 = await call('POST', '/api/v1/curriculum/submit', { sessionId: sid2, answers: all });
  assert.equal(sub2.json.levelProgression.passed, true);
  assert.equal(sub2.json.levelProgression.newHighestUnlockedLevel, 2);
  assert.ok(sub2.json.reward.gainedExp > 0);

  // Submit ulang: hasil identik, tanpa EXP / progres / event ganda
  const retry = await call('POST', '/api/v1/curriculum/submit', { sessionId: sid2, answers: all });
  assert.equal(retry.json.reward.totalExp, sub2.json.reward.totalExp);
  const expRows = (db.prepare('SELECT COUNT(*) AS c FROM exp_events WHERE session_id = ?').get(sid2) as { c: number }).c;
  const expRowsAfter = expRows;
  assert.ok(expRows >= 1);
  assert.equal(
    (db.prepare("SELECT COUNT(*) AS c FROM learning_session_events WHERE session_id = ? AND event_type = 'LEVEL_COMPLETED'").get(sid2) as { c: number }).c,
    1,
  );
  assert.equal((db.prepare('SELECT COUNT(*) AS c FROM exp_events WHERE session_id = ?').get(sid2) as { c: number }).c, expRowsAfter);

  // Progress, reward, dan abandon
  const p2 = await call('GET', '/api/v1/curriculum/progress');
  assert.equal(p2.json.levelStatuses[0].status, 'COMPLETED');
  assert.equal(p2.json.levelStatuses[1].status, 'AVAILABLE');
  assert.equal(p2.json.levelStatuses[2].status, 'LOCKED');
  assert.ok(p2.json.lastSession.accuracyPct >= 0);
  const rewards = await call('GET', '/api/v1/curriculum/rewards');
  assert.ok(rewards.json.totalExp > 0);
  assert.ok(rewards.json.history.length >= 1);

  const s3 = await call('POST', '/api/v1/curriculum/sessions', { mode: 'MAIN_LEVEL', levelId: 2 });
  assert.equal((await call('POST', `/api/v1/curriculum/sessions/${s3.json.sessionId}/abandon`)).json.status, 'ABANDONED');
  assert.equal((await call('POST', `/api/v1/curriculum/sessions/${s3.json.sessionId}/answers`, { questionId: s3.json.questions[0].id, answer: 'x' })).status, 409);
  assert.equal((await call('GET', '/api/v1/curriculum/sessions/active')).json.session, null);

  // Pengguna lain tidak dapat mengakses sesi ini
  const other = (await (await fetch(`${baseUrl}/api/v1/auth/session`, { method: 'POST' })).json()) as { token: string };
  const o = await fetch(`${baseUrl}/api/v1/curriculum/sessions/${sid2}`, { headers: { Authorization: `Bearer ${other.token}` } });
  assert.equal(o.status, 403);
});

test('Content package offline: hanya Level terbuka, berisi metadata evaluasi, tanpa bocor ke Level terkunci', async () => {
  const auth = (await (await fetch(`${baseUrl}/api/v1/auth/session`, { method: 'POST' })).json()) as { token: string };
  const H = { Authorization: `Bearer ${auth.token}` };
  const ok = await fetch(`${baseUrl}/api/v1/curriculum/content-package?levelId=1`, { headers: H });
  assert.equal(ok.status, 200);
  const pkg = (await ok.json()) as any;
  assert.equal(pkg.levelId, 1);
  assert.equal(pkg.questions.length, 8);
  assert.ok(pkg.questions[0].evaluation.correctAnswer);
  assert.ok(pkg.questions[0].questionVersion);
  assert.ok(pkg.packageVersion.includes('qgen-'));
  const locked = await fetch(`${baseUrl}/api/v1/curriculum/content-package?levelId=2`, { headers: H });
  assert.equal(locked.status, 403);
  const noAuth = await fetch(`${baseUrl}/api/v1/curriculum/content-package?levelId=1`);
  assert.equal(noAuth.status, 401);
});
