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

test('endpoint admin menolak akses tanpa X-Admin-Key dan menerima key valid', async () => {
  const unauth = await fetch(`${baseUrl}/api/v1/admin/overview`);
  assert.equal(unauth.status, 401);

  const ok = await fetch(`${baseUrl}/api/v1/admin/overview`, {
    headers: { 'X-Admin-Key': 'dev-admin-key' },
  });
  assert.equal(ok.status, 200);
  const body = (await ok.json()) as any;
  assert.equal(typeof body.kpi.totalUsers, 'number');
  assert.equal(typeof body.usersByStage.SD, 'number');

  const usersRes = await fetch(`${baseUrl}/api/v1/admin/users`, {
    headers: { 'X-Admin-Key': 'dev-admin-key' },
  });
  assert.equal(usersRes.status, 200);
  const usersBody = (await usersRes.json()) as any;
  assert.ok(Array.isArray(usersBody.users));

  const badDraw = await fetch(`${baseUrl}/api/v1/admin/drawings/..secret.png`, {
    headers: { 'X-Admin-Key': 'dev-admin-key' },
  });
  assert.equal(badDraw.status, 404);
});
