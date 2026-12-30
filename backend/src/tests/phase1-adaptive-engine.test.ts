import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateAdaptiveDifficulty } from '../domain/adaptive-engine';
import { DifficultyLevel, DomainAnswerSample } from '../domain/model';

function makeSamples(
  category: string,
  total: number,
  correct: number,
  difficulty: DifficultyLevel = 'D2',
): DomainAnswerSample[] {
  return Array.from({ length: total }, (_, idx) => ({
    questionId: `q-${category}-${idx}`,
    category,
    difficulty,
    isCorrect: idx < correct,
    validity: 'VALID',
    responseTimeMs: 1800,
    answeredAt: '2026-12-11T10:00:00.000Z',
  }));
}

test('Adaptive #1: Jumlah jawaban valid kurang dari minimum (9 < 10) tidak mengubah difficulty', () => {
  const out = evaluateAdaptiveDifficulty({
    userId: 'u-1',
    levelId: 3,
    category: 'NUMERICAL',
    currentDifficulty: 'D2',
    answerHistory: makeSamples('NUMERICAL', 9, 9, 'D2'),
  });

  assert.equal(out.changed, false);
  assert.equal(out.record.newDifficulty, 'D2');
  assert.equal(out.record.decisionCode, 'INSUFFICIENT_SAMPLE');
  assert.equal(out.record.totalValidAnswers, 9);
});

test('Adaptive #2: Akurasi memenuhi threshold kenaikan (>= 90%) menaikkan 1 tingkat (D2 -> D3)', () => {
  const out = evaluateAdaptiveDifficulty({
    userId: 'u-1',
    levelId: 4,
    category: 'NUMERICAL',
    currentDifficulty: 'D2',
    answerHistory: makeSamples('NUMERICAL', 10, 9, 'D2'), // 90%
  });

  assert.equal(out.changed, true);
  assert.equal(out.record.previousDifficulty, 'D2');
  assert.equal(out.record.newDifficulty, 'D3');
  assert.equal(out.record.accuracyPct, 90);
  assert.equal(out.record.decisionCode, 'PROMOTE_DIFFICULTY');
});

test('Adaptive #3: Akurasi berada pada rentang bertahan (70% - 89%) mempertahankan difficulty', () => {
  for (const correct of [7, 8]) {
    const out = evaluateAdaptiveDifficulty({
      userId: 'u-1',
      levelId: 5,
      category: 'LOGICAL',
      currentDifficulty: 'D2',
      answerHistory: makeSamples('LOGICAL', 10, correct, 'D2'),
    });
    assert.equal(out.changed, false);
    assert.equal(out.record.newDifficulty, 'D2');
    assert.equal(out.record.decisionCode, 'RETAIN_DIFFICULTY');
  }
});

test('Adaptive #4: Akurasi di bawah threshold remedial (< 70%) menurunkan 1 tingkat dan menandai remedial', () => {
  const out = evaluateAdaptiveDifficulty({
    userId: 'u-1',
    levelId: 5,
    category: 'VERBAL',
    currentDifficulty: 'D3',
    answerHistory: makeSamples('VERBAL', 10, 6, 'D3'), // 60%
  });

  assert.equal(out.changed, true);
  assert.equal(out.record.previousDifficulty, 'D3');
  assert.equal(out.record.newDifficulty, 'D2');
  assert.equal(out.record.remedialRecommended, true);
  assert.equal(out.record.decisionCode, 'DEMOTE_FOR_REMEDIAL');
});

test('Adaptive #5: Difficulty D1 tidak turun ke bawah D1 walau akurasi 0%', () => {
  const out = evaluateAdaptiveDifficulty({
    userId: 'u-1',
    levelId: 1,
    category: 'SPATIAL',
    currentDifficulty: 'D1',
    answerHistory: makeSamples('SPATIAL', 10, 0, 'D1'),
  });

  assert.equal(out.changed, false);
  assert.equal(out.record.newDifficulty, 'D1');
  assert.equal(out.record.decisionCode, 'AT_MIN_DIFFICULTY_REMEDIAL');
  assert.equal(out.record.remedialRecommended, true);
});

test('Adaptive #6: Difficulty D4 tidak naik ke atas D4 walau akurasi 100%', () => {
  const out = evaluateAdaptiveDifficulty({
    userId: 'u-1',
    levelId: 45,
    category: 'ABSTRACT',
    currentDifficulty: 'D4',
    answerHistory: makeSamples('ABSTRACT', 10, 10, 'D4'),
  });

  assert.equal(out.changed, false);
  assert.equal(out.record.newDifficulty, 'D4');
  assert.equal(out.record.decisionCode, 'AT_MAX_DIFFICULTY');
});

test('Adaptive #7: Perubahan difficulty maksimal 1 tingkat dalam satu evaluasi (D1 -> D2, bukan D4)', () => {
  const out = evaluateAdaptiveDifficulty({
    userId: 'u-1',
    levelId: 2,
    category: 'CONCENTRATION',
    currentDifficulty: 'D1',
    answerHistory: makeSamples('CONCENTRATION', 20, 20, 'D1'), // 100% pada 20 soal sempurna
  });

  assert.equal(out.record.previousDifficulty, 'D1');
  assert.equal(out.record.newDifficulty, 'D2');
});

test('Adaptive #8: Cooldown / hysteresis mencegah perubahan terlalu sering setelah baru berubah', () => {
  const outInCooldown = evaluateAdaptiveDifficulty({
    userId: 'u-1',
    levelId: 6,
    category: 'PROBLEM_SOLVING',
    currentDifficulty: 'D2',
    answerHistory: makeSamples('PROBLEM_SOLVING', 12, 12, 'D2'),
    answersSinceLastChange: 3, // < default cooldown 5
    config: { cooldownAnswersAfterChange: 5 },
  });

  assert.equal(outInCooldown.changed, false);
  assert.equal(outInCooldown.record.newDifficulty, 'D2');
  assert.equal(outInCooldown.record.decisionCode, 'COOLDOWN_ACTIVE');

  // Setelah melewati cooldown (>= 5 jawaban valid baru), evaluasi kembali aktif
  const outAfterCooldown = evaluateAdaptiveDifficulty({
    userId: 'u-1',
    levelId: 6,
    category: 'PROBLEM_SOLVING',
    currentDifficulty: 'D2',
    answerHistory: makeSamples('PROBLEM_SOLVING', 15, 15, 'D2'),
    answersSinceLastChange: 5,
    config: { cooldownAnswersAfterChange: 5 },
  });

  assert.equal(outAfterCooldown.changed, true);
  assert.equal(outAfterCooldown.record.newDifficulty, 'D3');
});

test('Adaptive #9: Jawaban INVALID, SKIPPED, dan TIMEOUT tidak masuk perhitungan sampel valid', () => {
  const valid8 = makeSamples('NUMERICAL', 8, 8, 'D1');
  const nonValid5: DomainAnswerSample[] = [
    { questionId: 'nv1', category: 'NUMERICAL', difficulty: 'D1', isCorrect: true, validity: 'INVALID' },
    { questionId: 'nv2', category: 'NUMERICAL', difficulty: 'D1', isCorrect: false, validity: 'INVALID' },
    { questionId: 'nv3', category: 'NUMERICAL', difficulty: 'D1', isCorrect: false, validity: 'SKIPPED' },
    { questionId: 'nv4', category: 'NUMERICAL', difficulty: 'D1', isCorrect: false, validity: 'TIMEOUT' },
    { questionId: 'nv5', category: 'NUMERICAL', difficulty: 'D1', isCorrect: true, validity: 'INVALID' },
  ];

  const out = evaluateAdaptiveDifficulty({
    userId: 'u-1',
    levelId: 2,
    category: 'NUMERICAL',
    currentDifficulty: 'D1',
    answerHistory: [...valid8, ...nonValid5],
  });

  assert.equal(out.record.totalValidAnswers, 8);
  assert.equal(out.record.decisionCode, 'INSUFFICIENT_SAMPLE');
  assert.equal(out.record.newDifficulty, 'D1');
});

test('Adaptive #10: Custom threshold configurable & configuration version tercatat pada audit record', () => {
  const out = evaluateAdaptiveDifficulty({
    userId: 'u-1',
    levelId: 10,
    category: 'LOGICAL',
    currentDifficulty: 'D1',
    answerHistory: makeSamples('LOGICAL', 8, 7, 'D1'), // 87.5%
    config: {
      configVersion: 'adaptive-exp-2026-B',
      minValidAnswers: 8,
      windowSize: 8,
      promoteThresholdPct: 85,
      remedialThresholdPct: 65,
    },
  });

  assert.equal(out.changed, true);
  assert.equal(out.record.newDifficulty, 'D2');
  assert.equal(out.record.configVersion, 'adaptive-exp-2026-B');
});

test('Adaptive #11: Evaluasi berulang pada jumlah sampel yang sama tidak memicu perubahan ganda', () => {
  const samples = makeSamples('VERBAL', 10, 10, 'D1');
  const first = evaluateAdaptiveDifficulty({
    userId: 'u-1',
    category: 'VERBAL',
    currentDifficulty: 'D1',
    answerHistory: samples,
  });
  assert.equal(first.record.newDifficulty, 'D2');

  // Evaluasi kedua dipanggil lagi tanpa ada jawaban baru (lastEvaluatedSampleCount = 10)
  const duplicate = evaluateAdaptiveDifficulty({
    userId: 'u-1',
    category: 'VERBAL',
    currentDifficulty: first.record.newDifficulty,
    answerHistory: samples,
    answersSinceLastChange: first.updatedSkillState.answersSinceLastChange,
    lastEvaluatedSampleCount: first.updatedSkillState.totalValidAnswers,
  });

  assert.equal(duplicate.changed, false);
  assert.equal(duplicate.record.newDifficulty, 'D2');
  assert.equal(duplicate.record.decisionCode, 'COOLDOWN_ACTIVE');
});

test('Adaptive #12: Statistik kategori terisolasi ketat & PROJECTIVE tidak memengaruhi Adaptive Engine', () => {
  const mixedHistory: DomainAnswerSample[] = [
    ...makeSamples('NUMERICAL', 10, 10, 'D1'), // 100% di NUMERICAL
    ...makeSamples('SPATIAL', 10, 2, 'D2'),    // 20% di SPATIAL
  ];

  const numEval = evaluateAdaptiveDifficulty({
    userId: 'u-1',
    category: 'NUMERICAL',
    currentDifficulty: 'D1',
    answerHistory: mixedHistory,
  });
  const spaEval = evaluateAdaptiveDifficulty({
    userId: 'u-1',
    category: 'SPATIAL',
    currentDifficulty: 'D2',
    answerHistory: mixedHistory,
  });
  const projEval = evaluateAdaptiveDifficulty({
    userId: 'u-1',
    category: 'PROJECTIVE',
    currentDifficulty: 'D2',
    answerHistory: makeSamples('PROJECTIVE', 20, 20, 'D2'),
  });

  assert.equal(numEval.record.newDifficulty, 'D2');
  assert.equal(spaEval.record.newDifficulty, 'D1');
  assert.equal(projEval.changed, false);
  assert.equal(projEval.record.decisionCode, 'NON_MAIN_CATEGORY_IGNORED');
});
