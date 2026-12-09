import test from 'node:test';
import assert from 'node:assert/strict';
import { applyGain, computeAward, profileFromTotalExp, starsFor } from '../exp';

const fresh = { passedBefore: false, bestScorePct: null as number | null };

test('kurva progresif: ambang naik level kumulatif', () => {
  assert.equal(profileFromTotalExp(0).profileLevel, 1);
  assert.equal(profileFromTotalExp(0).nextLevelExp, 120);
  assert.equal(profileFromTotalExp(119).profileLevel, 1);
  assert.equal(profileFromTotalExp(120).profileLevel, 2);
  assert.equal(profileFromTotalExp(260).profileLevel, 3);
  assert.equal(profileFromTotalExp(419).tier, 'Pemula Ceria');
  assert.equal(profileFromTotalExp(420).tier, 'Penjelajah Cerdas');
  assert.equal(profileFromTotalExp(1800).profileLevel, 10);
  assert.equal(profileFromTotalExp(1800).tier, 'Bintang Jenius');
});

test('applyGain mendeteksi naik level dan ganti tier', () => {
  const r = applyGain(400, 30);
  assert.equal(r.leveledUpProfile, true);
  assert.equal(r.tierChanged, true);
  assert.equal(r.previousTier, 'Pemula Ceria');
  assert.equal(r.profile.tier, 'Penjelajah Cerdas');
  assert.equal(applyGain(0, 10).tierChanged, false);
});

test('bintang berdasarkan ambang 70/85/95', () => {
  assert.equal(starsFor(6, 10), 0);
  assert.equal(starsFor(7, 10), 1);
  assert.equal(starsFor(17, 20), 2);
  assert.equal(starsFor(19, 20), 3);
});

test('percobaan pertama sempurna: EXP penuh + bonus lulus + 3 bintang', () => {
  const r = computeAward({
    category: 'COGNITIVE', correctCount: 10, totalQuestions: 10,
    completed: true, previous: fresh, repeatExpUsedToday: 0
  });
  assert.equal(r.gainedExp, 125);
  assert.equal(r.stars, 3);
  assert.equal(r.firstClear, true);
});

test('mengulang dengan skor sama hanya dapat EXP latihan kecil', () => {
  const r = computeAward({
    category: 'COGNITIVE', correctCount: 10, totalQuestions: 10, completed: true,
    previous: { passedBefore: true, bestScorePct: 100 }, repeatExpUsedToday: 0
  });
  assert.deepEqual(r.events, [{ source: 'REPEAT_PRACTICE', amount: 10 }]);
  assert.equal(r.firstClear, false);
});

test('rekor baru hanya membayar selisih jawaban benar, tanpa bonus lulus ulang', () => {
  const r = computeAward({
    category: 'ACCURACY', correctCount: 9, totalQuestions: 10, completed: true,
    previous: { passedBefore: true, bestScorePct: 70 }, repeatExpUsedToday: 0
  });
  assert.equal(r.gainedExp, 20 + 7);
  assert.equal(r.stars, 2);
});

test('batas harian latihan ulang', () => {
  const r = computeAward({
    category: 'COGNITIVE', correctCount: 10, totalQuestions: 10, completed: true,
    previous: { passedBefore: true, bestScorePct: 100 }, repeatExpUsedToday: 45
  });
  assert.equal(r.gainedExp, 5);
  const capped = computeAward({
    category: 'COGNITIVE', correctCount: 10, totalQuestions: 10, completed: true,
    previous: { passedBefore: true, bestScorePct: 100 }, repeatExpUsedToday: 50
  });
  assert.equal(capped.gainedExp, 0);
});

test('gagal pada percobaan pertama tetap dapat EXP jawaban benar tanpa bonus', () => {
  const r = computeAward({
    category: 'COGNITIVE', correctCount: 4, totalQuestions: 10,
    completed: true, previous: fresh, repeatExpUsedToday: 0
  });
  assert.equal(r.passed, false);
  assert.equal(r.gainedExp, 40);
  assert.equal(r.stars, 0);
});

test('proyektif: tidak lolos syarat minimal = tanpa EXP; pertama kali 30, ulang 5', () => {
  const base = { category: 'PROJECTIVE' as const, correctCount: 0, totalQuestions: 0, repeatExpUsedToday: 0 };
  assert.equal(computeAward({ ...base, completed: false, previous: fresh }).gainedExp, 0);
  assert.equal(computeAward({ ...base, completed: true, previous: fresh }).gainedExp, 30);
  assert.equal(
    computeAward({ ...base, completed: true, previous: { passedBefore: true, bestScorePct: null } }).gainedExp,
    5
  );
});

test('situasi: partisipasi pertama 20 EXP', () => {
  const r = computeAward({
    category: 'SITUATIONAL', correctCount: 0, totalQuestions: 0,
    completed: true, previous: fresh, repeatExpUsedToday: 0
  });
  assert.equal(r.gainedExp, 20);
  assert.equal(r.stars, 0);
});
