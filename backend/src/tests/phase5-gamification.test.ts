import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { app } from '../index';
import { db } from '../store';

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

test('Phase 5: Achievements evaluasi idempotent untuk sesi pertama, lulus Level 1, dan Boss Slayer', async () => {
  const auth = (await (await fetch(`${baseUrl}/api/v1/auth/session`, { method: 'POST' })).json()) as {
    userId: string;
    token: string;
  };
  const H = { Authorization: `Bearer ${auth.token}` };

  // Awal: semua achievement belum terbuka
  const a0 = (await (await fetch(`${baseUrl}/api/v1/curriculum/achievements`, { headers: H })).json()) as any;
  assert.equal(a0.achievements.length, 5);
  assert.equal(a0.achievements.every((x: any) => !x.unlocked), true);

  // Simulasikan selesai sesi + lulus Level 1 akurasi 95%
  const sid = `p5-s1-${auth.userId}`;
  db.prepare(
    `INSERT INTO curriculum_sessions (session_id, user_id, mode, level_id, seed, difficulty_snapshot_json, question_count, created_at, submitted_at, status)
     VALUES (?, ?, 'MAIN_LEVEL', 1, 's', '{}', 8, datetime('now'), datetime('now'), 'COMPLETED')`,
  ).run(sid, auth.userId);
  db.prepare(
    `INSERT INTO level_completion_records (user_id, level_id, tier_id, session_id, valid_answers, correct_answers, accuracy_pct, passed, stars, config_version)
     VALUES (?, 1, 1, ?, 8, 8, 95, 1, 3, 'tier-cfg-v1.0')`,
  ).run(auth.userId, sid);

  const a1 = (await (await fetch(`${baseUrl}/api/v1/curriculum/achievements`, { headers: H })).json()) as any;
  const unlockedCodes = a1.achievements.filter((x: any) => x.unlocked).map((x: any) => x.code);
  assert.ok(unlockedCodes.includes('FIRST_SESSION'));
  assert.ok(unlockedCodes.includes('FIRST_LEVEL_PASSED'));
  assert.ok(unlockedCodes.includes('ACCURACY_90'));
  assert.equal(unlockedCodes.includes('BOSS_SLAYER'), false);
});
