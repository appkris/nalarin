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
      baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
      resolve();
    });
  });
});

test.after(async () => {
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

test('Phase 6: CMS Question Bank CRUD, Publish Validation, RBAC Least-Privilege & Audit Logs', async () => {
  const adminHeaders = { 'Content-Type': 'application/json', 'X-Admin-Key': 'test-admin-key' };

  // 1. ANALYST tidak boleh membuat soal (403)
  process.env.ADMIN_ROLE = 'ANALYST';
  const forbidden = await fetch(`${baseUrl}/api/v1/admin/cms/questions`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ category: 'NUMERICAL', difficulty: 'D1', promptText: '1+1?', options: ['1', '2'], correctAnswer: '2', explanation: '2' }),
  });
  assert.equal(forbidden.status, 403);

  // 2. CONTENT_MANAGER membuat draft tidak lengkap -> gagal publish (400)
  process.env.ADMIN_ROLE = 'CONTENT_MANAGER';
  const badDraftRes = await fetch(`${baseUrl}/api/v1/admin/cms/questions`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ category: 'NUMERICAL', difficulty: 'D1', promptText: 'Draft kosong', options: [], correctAnswer: '', explanation: '' }),
  });
  assert.equal(badDraftRes.status, 200);
  const badDraft = (await badDraftRes.json()) as any;
  const badPub = await fetch(`${baseUrl}/api/v1/admin/cms/questions/${badDraft.question.questionId}/publish`, {
    method: 'POST',
    headers: adminHeaders,
  });
  assert.equal(badPub.status, 400);

  // 3. CONTENT_MANAGER membuat soal lengkap -> publish -> archive
  const goodRes = await fetch(`${baseUrl}/api/v1/admin/cms/questions`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      category: 'LOGICAL',
      difficulty: 'D2',
      promptText: 'Semua A adalah B. X adalah A. Maka...',
      options: ['X adalah B', 'X bukan B', 'Semua B adalah A', 'Tidak dapat disimpulkan'],
      correctAnswer: 'X adalah B',
      explanation: 'Silogisme kategoris dasar.',
    }),
  });
  assert.equal(goodRes.status, 200);
  const good = (await goodRes.json()) as any;
  const qid = good.question.questionId;

  const pubRes = await fetch(`${baseUrl}/api/v1/admin/cms/questions/${qid}/publish`, {
    method: 'POST',
    headers: adminHeaders,
  });
  assert.equal(pubRes.status, 200);
  assert.equal(((await pubRes.json()) as any).question.status, 'published');

  process.env.ADMIN_ROLE = 'SUPER_ADMIN';
  const archRes = await fetch(`${baseUrl}/api/v1/admin/cms/questions/${qid}/archive`, {
    method: 'POST',
    headers: adminHeaders,
  });
  assert.equal(archRes.status, 200);

  // 4. Audit log tercatat dan dapat dibaca SUPER_ADMIN / ANALYST
  const logsRes = await fetch(`${baseUrl}/api/v1/admin/audit-logs?limit=10`, { headers: adminHeaders });
  assert.equal(logsRes.status, 200);
  const logsBody = (await logsRes.json()) as any;
  assert.ok(logsBody.logs.some((l: any) => l.targetId === qid && l.action === 'PUBLISH_CMS_QUESTION'));
});
