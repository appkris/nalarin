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

test('recovery code dapat dibuat dan digunakan untuk memulihkan akun di perangkat baru', async () => {
  const auth = await fetch(`${baseUrl}/api/v1/auth/session`, { method: 'POST' });
  const authBody = (await auth.json()) as any;
  const hdr = { Authorization: `Bearer ${authBody.token}`, 'Content-Type': 'application/json' };

  const gen = await fetch(`${baseUrl}/api/v1/auth/recovery-code`, { method: 'POST', headers: hdr });
  assert.equal(gen.status, 200);
  const genBody = (await gen.json()) as any;
  assert.match(genBody.recoveryCode, /^NLR-[A-Z0-9]{4}-[A-Z0-9]{4}$/);

  const rec = await fetch(`${baseUrl}/api/v1/auth/recover`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ recoveryCode: genBody.recoveryCode }),
  });
  assert.equal(rec.status, 200);
  const recBody = (await rec.json()) as any;
  assert.equal(recBody.userId, authBody.userId);
  assert.ok(recBody.token && recBody.token !== authBody.token);

  const bad = await fetch(`${baseUrl}/api/v1/auth/recover`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ recoveryCode: 'INVALID' }),
  });
  assert.equal(bad.status, 400);
});
