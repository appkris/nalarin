import test from 'node:test';
import assert from 'node:assert/strict';
import { generateQuestionPacket } from '../generator';
import { createTestSession, evaluateSessionSubmission } from '../store';

test('generateQuestionPacket is deterministic for the same seed', () => {
  const p1 = generateQuestionPacket('COGNITIVE', 2, 5, 'fixed-seed-123');
  const p2 = generateQuestionPacket('COGNITIVE', 2, 5, 'fixed-seed-123');
  assert.deepEqual(p1, p2);
});

test('createTestSession and evaluateSessionSubmission return identical cached result on retry', () => {
  const session = createTestSession(`test-child-seeded-${Date.now()}`, 'COGNITIVE', 0, 3);
  assert.equal((session as Record<string, unknown>).seed, undefined);

  const answers = session.questions.map((q) => ({ questionId: q.id, answer: q.options![0] }));

  const first = evaluateSessionSubmission(session.sessionId, answers);
  const second = evaluateSessionSubmission(session.sessionId, answers);

  assert.deepEqual(first, second);
});

test('answers from session A are not valid in session B', () => {
  const sessionA = createTestSession(`test-child-cross-${Date.now()}`, 'COGNITIVE', 0, 3);
  const sessionB = createTestSession(`test-child-cross-${Date.now()}`, 'COGNITIVE', 0, 3);

  const answersFromA = sessionA.questions.map((q) => ({ questionId: q.id, answer: q.options![0] }));
  const resultB = evaluateSessionSubmission(sessionB.sessionId, answersFromA);

  assert.equal(resultB.score, 0);
  assert.equal(resultB.passed, false);
});

test('evaluateSessionSubmission rejects submission from different userId', () => {
  const session = createTestSession('owner-child-1', 'COGNITIVE', 0, 3);
  const answers = session.questions.map((q) => ({ questionId: q.id, answer: q.options![0] }));

  assert.throws(
    () => evaluateSessionSubmission(session.sessionId, answers, undefined, 'other-child-2'),
    /Sesi bukan milik pengguna ini/,
  );
});
