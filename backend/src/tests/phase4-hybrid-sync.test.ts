import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { app } from '../index';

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

test('Phase 4: Idempotent outbox sync, cloud account register/login/link-device, dan account deletion', async () => {
  // 1. Buat sesi lokal anonim
  const anon = (await (await fetch(`${baseUrl}/api/v1/auth/session`, { method: 'POST' })).json()) as {
    userId: string;
    token: string;
  };
  const anonHeaders = { 'Content-Type': 'application/json', Authorization: `Bearer ${anon.token}` };

  // 2. Uji POST /api/v1/sync idempotency
  const events = [
    { eventId: `ev-1-${anon.userId}`, eventType: 'SESSION_STARTED', aggregateId: 's-1', payloadJson: '{}' },
    { eventId: `ev-2-${anon.userId}`, eventType: 'ANSWER_SUBMITTED', aggregateId: 's-1', payloadJson: '{}' },
  ];
  const sync1 = (await (
    await fetch(`${baseUrl}/api/v1/sync`, { method: 'POST', headers: anonHeaders, body: JSON.stringify({ events }) })
  ).json()) as any;
  assert.equal(sync1.syncedCount, 2);
  assert.equal(sync1.duplicateCount, 0);

  // Retry batch yang sama -> harus DUPLICATE_IGNORED
  const sync2 = (await (
    await fetch(`${baseUrl}/api/v1/sync`, { method: 'POST', headers: anonHeaders, body: JSON.stringify({ events }) })
  ).json()) as any;
  assert.equal(sync2.syncedCount, 0);
  assert.equal(sync2.duplicateCount, 2);

  // 3. Register & Login Cloud Account + Link Device
  const email = `user.${Date.now()}@example.com`;
  const password = 'PasswordKuat123!';
  const regRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(regRes.status, 200);
  const reg = (await regRes.json()) as { userId: string; token: string };

  const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(loginRes.status, 200);

  const linkRes = await fetch(`${baseUrl}/api/v1/account/link-device`, {
    method: 'POST',
    headers: anonHeaders,
    body: JSON.stringify({ email, password }),
  });
  assert.equal(linkRes.status, 200);
  const linked = (await linkRes.json()) as any;
  assert.equal(linked.linked, true);
  assert.equal(linked.userId, reg.userId);

  // 4. Account Deletion Request
  const delRes = await fetch(`${baseUrl}/api/v1/account/deletion-request`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${reg.token}` },
  });
  assert.equal(delRes.status, 200);
  const delBody = (await delRes.json()) as { requestId: string; status: string };
  assert.equal(delBody.status, 'COMPLETED');

  const statusRes = await fetch(`${baseUrl}/api/v1/account/deletion-status/${delBody.requestId}`);
  assert.equal(statusRes.status, 200);
});
