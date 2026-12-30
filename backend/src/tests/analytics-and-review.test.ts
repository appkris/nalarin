import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { app } from '../index';

let server: http.Server;
let baseUrl = '';

test.before(async () => {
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

async function apiJson(path: string, opts: RequestInit = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
  });
  return { status: res.status, body: await res.json() };
}

test('submit menyimpan reviewItems & responseTimeMs, history menghitung ringkasan, dan review menolak user lain', async () => {
  const authA = await apiJson('/api/v1/auth/session', { method: 'POST' });
  const authB = await apiJson('/api/v1/auth/session', { method: 'POST' });
  const hdrA = { Authorization: `Bearer ${authA.body.token}` };
  const hdrB = { Authorization: `Bearer ${authB.body.token}` };

  const sess = await apiJson('/api/v1/tests/sessions', {
    method: 'POST',
    headers: hdrA,
    body: JSON.stringify({ category: 'COGNITIVE', level: 0, count: 2 }),
  });

  const answers = sess.body.questions.map((q: any, idx: number) => ({
    questionId: q.id,
    answer: q.options[0],
    responseTimeMs: 1200 + idx * 500,
  }));

  const sub = await apiJson('/api/v1/tests/submit', {
    method: 'POST',
    headers: hdrA,
    body: JSON.stringify({ sessionId: sess.body.sessionId, answers }),
  });
  assert.equal(sub.status, 200);
  assert.equal(sub.body.reviewItems.length, 2);
  assert.equal(sub.body.reviewItems[0].responseTimeMs, 1200);
  assert.ok(sub.body.reviewItems[0].correctAnswer !== null);

  const hist = await apiJson('/api/v1/history', { headers: hdrA });
  assert.equal(hist.status, 200);
  assert.equal(hist.body.summaryByCategory.COGNITIVE.totalSessions, 1);
  assert.equal(hist.body.sessions[0].sessionId, sess.body.sessionId);

  const revA = await apiJson(`/api/v1/tests/sessions/${sess.body.sessionId}/review`, { headers: hdrA });
  assert.equal(revA.status, 200);
  assert.equal(revA.body.items.length, 2);
  assert.equal(revA.body.items[1].responseTimeMs, 1700);

  const revB = await apiJson(`/api/v1/tests/sessions/${sess.body.sessionId}/review`, { headers: hdrB });
  assert.equal(revB.status, 403);
  assert.equal(revB.body.error.code, 'SESSION_OWNER_MISMATCH');
});
