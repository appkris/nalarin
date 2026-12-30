/**
 * AppVkoTest - logika EXP murni (tanpa akses DB) sehingga mudah diuji.
 * Sumber aturan: 03-gamification-and-ui-plan.md.
 * Semua angka yang tidak tertulis di dokumen ditandai [ASUMSI] dan berada di EXP_CONFIG.
 */

export type Category = 'COGNITIVE' | 'ACCURACY' | 'PROJECTIVE' | 'SITUATIONAL';
export type ExpSource =
  | 'CORRECT_ANSWERS'
  | 'LEVEL_PASS_BONUS'
  | 'PARTICIPATION'
  | 'REPEAT_PRACTICE';

export const EXP_CONFIG = {
  perCorrect: 10,
  passThresholdPct: 70,
  twoStarPct: 85,
  threeStarPct: 95,
  passBonus: 25,
  participation: { SITUATIONAL: 20, PROJECTIVE: 30 } as Record<string, number>,
  repeatPerCorrect: 1,
  repeatParticipation: 5,
  repeatDailyCap: 50,
  curve: { base: 100, step: 20 }
} as const;

export const TIERS = [
  { minLevel: 10, name: 'Bintang Jenius', icon: '⭐' },
  { minLevel: 7, name: 'Juara Logika', icon: '🏆' },
  { minLevel: 4, name: 'Penjelajah Cerdas', icon: '🧭' },
  { minLevel: 1, name: 'Pemula Ceria', icon: '🌱' }
] as const;

export function expToNext(level: number): number {
  return EXP_CONFIG.curve.base + EXP_CONFIG.curve.step * level;
}

export function tierIndexForLevel(level: number): number {
  if (level >= 10) return 3;
  if (level >= 7) return 2;
  if (level >= 4) return 1;
  return 0;
}

export function tierForLevel(level: number) {
  return TIERS[TIERS.length - 1 - tierIndexForLevel(level)] ?? TIERS[TIERS.length - 1];
}

export interface Profile {
  totalExp: number;
  profileLevel: number;
  expInLevel: number;
  nextLevelExp: number;
  tierIndex: number;
  tier: string;
  tierIcon: string;
}

export function profileFromTotalExp(totalExp: number): Profile {
  const total = Math.max(0, Math.floor(totalExp));
  let level = 1;
  let remaining = total;
  while (remaining >= expToNext(level)) {
    remaining -= expToNext(level);
    level++;
  }
  const tierIndex = tierIndexForLevel(level);
  const tier = tierForLevel(level);
  return {
    totalExp: total,
    profileLevel: level,
    expInLevel: remaining,
    nextLevelExp: expToNext(level),
    tierIndex,
    tier: tier.name,
    tierIcon: tier.icon
  };
}

export function applyGain(totalBefore: number, gainedExp: number) {
  const before = profileFromTotalExp(totalBefore);
  const after = profileFromTotalExp(totalBefore + gainedExp);
  return {
    profile: after,
    leveledUpProfile: after.profileLevel > before.profileLevel,
    tierChanged: after.tierIndex !== before.tierIndex,
    previousTier: before.tier,
    previousTierIndex: before.tierIndex
  };
}

export interface PreviousAttempt {
  passedBefore: boolean;
  bestScorePct: number | null;
}

export interface AwardInput {
  category: Category;
  correctCount: number;
  totalQuestions: number;
  completed: boolean;
  previous: PreviousAttempt;
  repeatExpUsedToday: number;
}

export interface AwardEvent { source: ExpSource; amount: number }

export interface AwardResult {
  passed: boolean;
  scorePct: number | null;
  stars: number;
  firstClear: boolean;
  events: AwardEvent[];
  gainedExp: number;
}

const meets = (correct: number, total: number, pct: number) =>
  total > 0 && correct * 100 >= pct * total;

export function starsFor(correct: number, total: number): number {
  if (meets(correct, total, EXP_CONFIG.threeStarPct)) return 3;
  if (meets(correct, total, EXP_CONFIG.twoStarPct)) return 2;
  if (meets(correct, total, EXP_CONFIG.passThresholdPct)) return 1;
  return 0;
}

export function computeAward(input: AwardInput): AwardResult {
  const { category, previous } = input;
  const events: AwardEvent[] = [];
  const repeatRoom = Math.max(0, EXP_CONFIG.repeatDailyCap - input.repeatExpUsedToday);
  const pushRepeat = (raw: number) => {
    const amount = Math.min(raw, repeatRoom);
    if (amount > 0) events.push({ source: 'REPEAT_PRACTICE', amount });
  };

  let passed: boolean;
  let scorePct: number | null = null;
  let stars = 0;
  let firstClear: boolean;

  if (category === 'COGNITIVE' || category === 'ACCURACY') {
    const { correctCount: c, totalQuestions: n } = input;
    scorePct = n > 0 ? Math.round((c * 10000) / n) / 100 : 0;
    passed = meets(c, n, EXP_CONFIG.passThresholdPct);
    stars = starsFor(c, n);
    firstClear = passed && !previous.passedBefore;

    const prevBestCorrect =
      previous.bestScorePct === null ? 0 : Math.round((previous.bestScorePct * n) / 100);
    const newCorrect = Math.max(0, c - prevBestCorrect);
    if (newCorrect > 0) {
      events.push({ source: 'CORRECT_ANSWERS', amount: newCorrect * EXP_CONFIG.perCorrect });
    }
    pushRepeat((c - newCorrect) * EXP_CONFIG.repeatPerCorrect);
    if (firstClear) events.push({ source: 'LEVEL_PASS_BONUS', amount: EXP_CONFIG.passBonus });
  } else {
    passed = input.completed;
    firstClear = passed && !previous.passedBefore;
    if (passed) {
      if (firstClear) {
        events.push({ source: 'PARTICIPATION', amount: EXP_CONFIG.participation[category] });
      } else {
        pushRepeat(EXP_CONFIG.repeatParticipation);
      }
    }
  }

  return {
    passed,
    scorePct,
    stars,
    firstClear,
    events,
    gainedExp: events.reduce((s, e) => s + e.amount, 0)
  };
}
