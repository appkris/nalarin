import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import { app } from '../index';
import { db } from '../store';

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

test('akses tanpa token ditolak 401 dengan format error standar', async () => {
  for (const [method, path] of [
    ['GET', '/api/v1/profile'],
    ['GET', '/api/v1/progress'],
    ['POST', '/api/v1/tests/sessions'],
  ] as const) {
    const r = await apiJson(path, { method, body: method === 'POST' ? '{}' : undefined });
    assert.equal(r.status, 401);
    assert.equal(r.body.error.code, 'UNAUTHORIZED');
  }
});

test('user A tidak bisa membaca/submit sesi milik user B', async () => {
  const authA = await apiJson('/api/v1/auth/session', { method: 'POST' });
  const authB = await apiJson('/api/v1/auth/session', { method: 'POST' });

  const sessA = await apiJson('/api/v1/tests/sessions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${authA.body.token}` },
    body: JSON.stringify({ category: 'COGNITIVE', level: 0 }),
  });

  const steal = await apiJson('/api/v1/tests/submit', {
    method: 'POST',
    headers: { Authorization: `Bearer ${authB.body.token}` },
    body: JSON.stringify({ sessionId: sessA.body.sessionId, answers: [] }),
  });
  assert.equal(steal.status, 403);
  assert.equal(steal.body.error.code, 'SESSION_OWNER_MISMATCH');
});

test('penempatan tidak memberi EXP dan retry submit tidak menggandakan EXP', async () => {
  const auth = await apiJson('/api/v1/auth/session', { method: 'POST' });
  const hdr = { Authorization: `Bearer ${auth.body.token}` };

  const placeSess = await apiJson('/api/v1/tests/sessions', {
    method: 'POST',
    headers: hdr,
    body: JSON.stringify({ purpose: 'PLACEMENT', count: 6 }),
  });
  const placeRes = await apiJson('/api/v1/tests/submit', {
    method: 'POST',
    headers: hdr,
    body: JSON.stringify({ sessionId: placeSess.body.sessionId, answers: [] }),
  });
  assert.equal(placeRes.body.gainedExp, 0);

  // Sesi level biasa + retry submit
  const lvlSess = await apiJson('/api/v1/tests/sessions', {
    method: 'POST',
    headers: hdr,
    body: JSON.stringify({ category: 'SITUATIONAL', level: 0, count: 1 }),
  });
  const sub1 = await apiJson('/api/v1/tests/submit', {
    method: 'POST',
    headers: hdr,
    body: JSON.stringify({ sessionId: lvlSess.body.sessionId, answers: [] }),
  });
  const sub2 = await apiJson('/api/v1/tests/submit', {
    method: 'POST',
    headers: hdr,
    body: JSON.stringify({ sessionId: lvlSess.body.sessionId, answers: [] }),
  });
  assert.equal(sub1.body.gainedExp, 20);
  assert.equal(sub2.body.gainedExp, 20);

  const prog = await apiJson('/api/v1/progress', { headers: hdr });
  assert.equal(prog.body.profile.totalExp, 20);
});

test('SD -> SMP -> SD menjaga progres SD tanpa first clear ulang dan tierChanged tetap false jika tierIndex sama', async () => {
  const auth = await apiJson('/api/v1/auth/session', { method: 'POST' });
  const hdr = { Authorization: `Bearer ${auth.body.token}` };

  // Selesaikan SITUATIONAL lv 0 di SD (20 EXP)
  const s1 = await apiJson('/api/v1/tests/sessions', {
    method: 'POST',
    headers: hdr,
    body: JSON.stringify({ category: 'SITUATIONAL', level: 0 }),
  });
  await apiJson('/api/v1/tests/submit', {
    method: 'POST',
    headers: hdr,
    body: JSON.stringify({ sessionId: s1.body.sessionId, answers: [] }),
  });

  // Pindah SD -> SMP
  const toSmp = await apiJson('/api/v1/profile/stage', {
    method: 'POST',
    headers: hdr,
    body: JSON.stringify({ stage: 'SMP', grade: 7, confirm: true }),
  });
  assert.equal(toSmp.status, 200);

  // Simulasikan 31 hari berlalu lalu kembali ke SD
  const past = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000).toISOString();
  db.prepare('UPDATE users SET stage_changed_at = ? WHERE id = ?').run(past, auth.body.userId);

  const backSd = await apiJson('/api/v1/profile/stage', {
    method: 'POST',
    headers: hdr,
    body: JSON.stringify({ stage: 'SD', grade: 1, confirm: true }),
  });
  assert.equal(backSd.status, 200);

  const prog = await apiJson('/api/v1/progress', { headers: hdr });
  assert.equal(prog.body.levels.SITUATIONAL, 1); // Progres SD utuh

  // Ulangi SITUATIONAL lv 0 di SD -> bukan first clear (dapat 5 EXP repeat, bukan 20)
  const s2 = await apiJson('/api/v1/tests/sessions', {
    method: 'POST',
    headers: hdr,
    body: JSON.stringify({ category: 'SITUATIONAL', level: 0 }),
  });
  const r2 = await apiJson('/api/v1/tests/submit', {
    method: 'POST',
    headers: hdr,
    body: JSON.stringify({ sessionId: s2.body.sessionId, answers: [] }),
  });
  assert.equal(r2.body.gainedExp, 5);
  assert.equal(r2.body.tierChanged, false);
});

test('token tidak valid dan token kedaluwarsa ditolak 401', async () => {
  const invalid = await apiJson('/api/v1/profile', {
    headers: { Authorization: 'Bearer token-palsu-123' },
  });
  assert.equal(invalid.status, 401);
  assert.equal(invalid.body.error.code, 'UNAUTHORIZED');

  const auth = await apiJson('/api/v1/auth/session', { method: 'POST' });
  const hash = crypto.createHash('sha256').update(auth.body.token).digest('hex');
  const expiredAt = new Date(Date.now() - 1000).toISOString();
  db.prepare('UPDATE auth_tokens SET expires_at = ? WHERE token_hash = ?').run(expiredAt, hash);

  const expired = await apiJson('/api/v1/profile', {
    headers: { Authorization: `Bearer ${auth.body.token}` },
  });
  assert.equal(expired.status, 401);
  assert.equal(expired.body.error.code, 'TOKEN_EXPIRED');
});
