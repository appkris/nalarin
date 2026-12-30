import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { app } from '../index';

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

const ADMIN_HEADERS = { 'X-Admin-Key': 'test-admin-key' };

test('endpoint admin menolak akses tanpa X-Admin-Key dan menerima key valid', async () => {
  const unauth = await fetch(`${baseUrl}/api/v1/admin/overview`);
  assert.equal(unauth.status, 401);

  const ok = await fetch(`${baseUrl}/api/v1/admin/overview`, { headers: ADMIN_HEADERS });
  assert.equal(ok.status, 200);
  const body = (await ok.json()) as any;
  assert.equal(typeof body.kpi.totalUsers, 'number');
  assert.equal(typeof body.kpi.overallPassRate, 'number');
  assert.equal(typeof body.usersByStage.SD, 'number');
  assert.ok(body.onboardingFunnel && typeof body.onboardingFunnel.DONE === 'number');
  assert.ok(body.dailySessions && Object.keys(body.dailySessions).length === 7);

  const usersRes = await fetch(`${baseUrl}/api/v1/admin/users`, { headers: ADMIN_HEADERS });
  assert.equal(usersRes.status, 200);
  const usersBody = (await usersRes.json()) as any;
  assert.ok(Array.isArray(usersBody.users));

  const badDraw = await fetch(`${baseUrl}/api/v1/admin/drawings/..secret.png`, { headers: ADMIN_HEADERS });
  assert.equal(badDraw.status, 404);
});

test('endpoint admin baru: preview soal, gamifikasi, sistem, sesi, detail & hapus user', async () => {
  // Buat 1 user + sesi tes selesai untuk diuji dari sisi admin
  const authRes = await fetch(`${baseUrl}/api/v1/auth/session`, { method: 'POST' });
  const auth = (await authRes.json()) as { userId: string; token: string };
  const userHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${auth.token}`,
  };

  await fetch(`${baseUrl}/api/v1/profile/onboarding`, {
    method: 'POST',
    headers: userHeaders,
    body: JSON.stringify({ step: 'AGE', birthYear: 2000 }),
  });
  await fetch(`${baseUrl}/api/v1/profile/onboarding`, {
    method: 'POST',
    headers: userHeaders,
    body: JSON.stringify({ step: 'STAGE', stage: 'KERJA' }),
  });
  await fetch(`${baseUrl}/api/v1/profile/onboarding`, {
    method: 'POST',
    headers: userHeaders,
    body: JSON.stringify({ step: 'PROFILE', displayName: 'AdminTestUser' }),
  });
  await fetch(`${baseUrl}/api/v1/profile/onboarding`, {
    method: 'POST',
    headers: userHeaders,
    body: JSON.stringify({ step: 'COMPLETE' }),
  });

  const sesCreate = await fetch(`${baseUrl}/api/v1/tests/sessions`, {
    method: 'POST',
    headers: userHeaders,
    body: JSON.stringify({ category: 'COGNITIVE', level: 0, count: 3, purpose: 'LEVEL' }),
  });
  const sesData = (await sesCreate.json()) as { sessionId: string; questions: Array<{ id: string; options: string[] }> };
  await fetch(`${baseUrl}/api/v1/tests/submit`, {
    method: 'POST',
    headers: userHeaders,
    body: JSON.stringify({
      sessionId: sesData.sessionId,
      answers: sesData.questions.map((q) => ({ questionId: q.id, answer: q.options[0], responseTimeMs: 1500 })),
    }),
  });

  // 1. Filter users & user detail
  const searchRes = await fetch(`${baseUrl}/api/v1/admin/users?search=AdminTestUser&stage=KERJA`, { headers: ADMIN_HEADERS });
  assert.equal(searchRes.status, 200);
  const searchBody = (await searchRes.json()) as any;
  assert.ok(searchBody.users.some((u: any) => u.id === auth.userId));

  const detailRes = await fetch(`${baseUrl}/api/v1/admin/users/${auth.userId}`, { headers: ADMIN_HEADERS });
  assert.equal(detailRes.status, 200);
  const detailBody = (await detailRes.json()) as any;
  assert.equal(detailBody.user.displayName, 'AdminTestUser');
  assert.ok(Array.isArray(detailBody.levelProgress));

  // 2. Filter sessions & session review
  const listSesRes = await fetch(`${baseUrl}/api/v1/admin/sessions?stage=KERJA&category=COGNITIVE`, { headers: ADMIN_HEADERS });
  assert.equal(listSesRes.status, 200);
  const listSesBody = (await listSesRes.json()) as any;
  assert.ok(listSesBody.sessions.some((s: any) => s.sessionId === sesData.sessionId));

  const revRes = await fetch(`${baseUrl}/api/v1/admin/sessions/${sesData.sessionId}/review`, { headers: ADMIN_HEADERS });
  assert.equal(revRes.status, 200);
  const revBody = (await revRes.json()) as any;
  assert.equal(revBody.sessionId, sesData.sessionId);
  assert.equal(revBody.items.length, 3);

  // 3. Question preview
  const qRes = await fetch(`${baseUrl}/api/v1/admin/questions/preview?stage=SD&category=COGNITIVE&level=2&count=4&seed=fixed-seed`, {
    headers: ADMIN_HEADERS,
  });
  assert.equal(qRes.status, 200);
  const qBody = (await qRes.json()) as any;
  assert.equal(qBody.questions.length, 4);
  assert.ok(qBody.questions[0].correctAnswer);

  // 4. Gamification & System
  const gamRes = await fetch(`${baseUrl}/api/v1/admin/gamification`, { headers: ADMIN_HEADERS });
  assert.equal(gamRes.status, 200);
  const gamBody = (await gamRes.json()) as any;
  assert.equal(typeof gamBody.config.perCorrect, 'number');
  assert.ok(Array.isArray(gamBody.leaderboard));

  const sysRes = await fetch(`${baseUrl}/api/v1/admin/system`, { headers: ADMIN_HEADERS });
  assert.equal(sysRes.status, 200);
  const sysBody = (await sysRes.json()) as any;
  assert.equal(sysBody.service, 'appvkotest-backend');
  assert.equal(sysBody.stageMatrix.length, 5);

  // 5. Delete user (UU PDP right to erasure)
  const delRes = await fetch(`${baseUrl}/api/v1/admin/users/${auth.userId}`, {
    method: 'DELETE',
    headers: ADMIN_HEADERS,
  });
  assert.equal(delRes.status, 200);
  const afterDel = await fetch(`${baseUrl}/api/v1/admin/users/${auth.userId}`, { headers: ADMIN_HEADERS });
  assert.equal(afterDel.status, 404);
});
