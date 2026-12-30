import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { app } from '../index';
import { db } from '../store';
import {
  AnswerAnalyticsSample,
  buildPersonalizedRecommendations,
  computeAdaptiveSequencing,
  computeCategoryAnalytics,
  selectRemedialPlan,
} from '../domain/personalization-engine';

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

function makeSamples(cat: string, total: number, correct: number): AnswerAnalyticsSample[] {
  return Array.from({ length: total }, (_, i) => ({
    category: cat,
    difficulty: 'D1',
    isCorrect: i < correct,
    validity: 'VALID',
    responseTimeMs: 1400,
    answeredAt: '2026-12-12T00:00:00Z',
  }));
}

test('Phase 3 Pure Engine: analytics 7 kategori, sample sufficiency, sequencing, recommendation & remedial', () => {
  const samples: AnswerAnalyticsSample[] = [
    ...makeSamples('NUMERICAL', 10, 9),   // 90% -> Stabil/Kuat
    ...makeSamples('VERBAL', 10, 5),      // 50% -> Perlu Latihan -> Remedial
    ...makeSamples('LOGICAL', 4, 4),      // <10 -> Data Belum Cukup
    ...makeSamples('PROJECTIVE', 20, 20), // harus diabaikan
  ];

  const analytics = computeCategoryAnalytics({
    samples,
    difficultyByCategory: { NUMERICAL: 'D2', VERBAL: 'D1' },
    minSample: 10,
  });

  assert.equal(analytics.length, 7);
  const num = analytics.find((a) => a.category === 'NUMERICAL')!;
  const verb = analytics.find((a) => a.category === 'VERBAL')!;
  const log = analytics.find((a) => a.category === 'LOGICAL')!;
  assert.equal(num.sampleSufficient, true);
  assert.equal(num.accuracyPct, 90);
  assert.equal(verb.sampleSufficient, true);
  assert.equal(verb.trendLabel, 'Perlu Latihan');
  assert.equal(log.sampleSufficient, false);
  assert.equal(log.trendLabel, 'Data Belum Cukup');
  assert.equal(analytics.some((a) => a.category === 'PROJECTIVE'), false);

  const recs = buildPersonalizedRecommendations(analytics);
  assert.ok(recs.some((r) => r.category === 'VERBAL' && r.priority === 'HIGH' && r.targetMode === 'REMEDIAL'));

  const seq = computeAdaptiveSequencing(analytics);
  assert.equal(seq.find((s) => s.category === 'VERBAL')!.weight, 4);
  assert.equal(seq.find((s) => s.category === 'NUMERICAL')!.weight, 1);

  const plan = selectRemedialPlan(analytics);
  assert.equal(plan.needed, true);
  assert.equal(plan.category, 'VERBAL');
});

test('Phase 3 Integration: analytics, recommendations, remedial session & history tanpa mengubah level utama', async () => {
  const auth = (await (await fetch(`${baseUrl}/api/v1/auth/session`, { method: 'POST' })).json()) as {
    userId: string;
    token: string;
  };
  const H = { 'Content-Type': 'application/json', Authorization: `Bearer ${auth.token}` };

  // Tanpa data -> semua kategori sampleSufficient = false
  const a0 = (await (await fetch(`${baseUrl}/api/v1/curriculum/analytics?range=7d`, { headers: H })).json()) as any;
  assert.equal(a0.categories.length, 7);
  assert.equal(a0.categories[0].sampleSufficient, false);

  // Simulasikan 10 jawaban salah di SPATIAL melalui DB untuk memicu kebutuhan remedial
  const sesId = `rem-seed-${auth.userId}`;
  db.prepare(
    `INSERT INTO curriculum_sessions (session_id, user_id, mode, level_id, practice_category, seed, difficulty_snapshot_json, question_count, created_at, submitted_at, status)
     VALUES (?, ?, 'CATEGORY_PRACTICE', NULL, 'SPATIAL', 'seed', '{}', 10, datetime('now'), datetime('now'), 'COMPLETED')`,
  ).run(sesId, auth.userId);
  const insAns = db.prepare(
    `INSERT INTO curriculum_answers (session_id, user_id, question_id, category, difficulty, prompt_text, user_answer, correct_answer, validity, is_correct, response_time_ms, answered_at)
     VALUES (?, ?, ?, 'SPATIAL', 'D1', 'p', 'a', 'b', 'VALID', ?, 1000, ?)`,
  );
  for (let i = 0; i < 10; i++) {
    insAns.run(sesId, auth.userId, `q-${i}`, i < 4 ? 1 : 0, new Date().toISOString());
  }

  const recRes = (await (await fetch(`${baseUrl}/api/v1/curriculum/recommendations`, { headers: H })).json()) as any;
  assert.equal(recRes.remedialPlan.needed, true);
  assert.equal(recRes.remedialPlan.category, 'SPATIAL');

  const remStart = await fetch(`${baseUrl}/api/v1/curriculum/remedial/sessions`, {
    method: 'POST',
    headers: H,
    body: JSON.stringify({ category: 'SPATIAL' }),
  });
  assert.equal(remStart.status, 200);
  const remBody = (await remStart.json()) as any;
  assert.equal(remBody.mode, 'REMEDIAL');
  assert.equal(remBody.category, 'SPATIAL');
  assert.equal(remBody.highestUnlockedLevel, 1);

  const hist = (await (await fetch(`${baseUrl}/api/v1/curriculum/history?range=30d`, { headers: H })).json()) as any;
  assert.ok(Array.isArray(hist.sessions));
  assert.ok(hist.sessions.length >= 1);
});
