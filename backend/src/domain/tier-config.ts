import {
  CategoryWeight,
  COGNITIVE_CATEGORIES,
  DifficultyLevel,
  isMainCognitiveCategory,
  LevelCompletionDecision,
  LevelCompletionEvaluationInput,
  LevelConfiguration,
  TierDefinition,
} from './model';

export const TIER_CONFIG_VERSION = 'tier-cfg-v1.0';
export const TOTAL_MAIN_LEVELS = 55;

/**
 * Struktur Resmi 5 Tier & 55 Level (Section 5 Directive):
 *  - Tier 1: Foundation   (1-10)
 *  - Tier 2: Exploration  (11-20)
 *  - Tier 3: Analytical   (21-30)
 *  - Tier 4: Strategic    (31-42)
 *  - Tier 5: Professional (43-55)
 */
export const FIVE_TIER_DEFINITIONS: readonly TierDefinition[] = [
  {
    tierId: 1,
    code: 'FOUNDATION',
    name: 'Foundation',
    startLevel: 1,
    endLevel: 10,
    defaultDifficulty: 'D1',
    description: 'Pengenalan pola dasar, ketelitian simbol, dan aritmetika satu langkah.',
  },
  {
    tierId: 2,
    code: 'EXPLORATION',
    name: 'Exploration',
    startLevel: 11,
    endLevel: 20,
    defaultDifficulty: 'D1',
    description: 'Hubungan antarpola, klasifikasi abstrak, dan penalaran verbal dasar.',
  },
  {
    tierId: 3,
    code: 'ANALYTICAL',
    name: 'Analytical',
    startLevel: 21,
    endLevel: 30,
    defaultDifficulty: 'D2',
    description: 'Penalaran numerik, verbal, spasial, dan deduksi logis terstruktur.',
  },
  {
    tierId: 4,
    code: 'STRATEGIC',
    name: 'Strategic',
    startLevel: 31,
    endLevel: 42,
    defaultDifficulty: 'D3',
    description: 'Analisis informasi multi-langkah dan pemecahan masalah strategis.',
  },
  {
    tierId: 5,
    code: 'PROFESSIONAL',
    name: 'Professional',
    startLevel: 43,
    endLevel: 55,
    defaultDifficulty: 'D3',
    description: 'Kombinasi penalaran psikometri tingkat lanjut dengan presisi tinggi.',
  },
];

export function getTierForLevel(levelId: number): TierDefinition {
  const tier = FIVE_TIER_DEFINITIONS.find((t) => levelId >= t.startLevel && levelId <= t.endLevel);
  if (!tier) {
    throw new RangeError(`Level ${levelId} berada di luar rentang valid 1..${TOTAL_MAIN_LEVELS}.`);
  }
  return tier;
}

/**
 * Pola rotasi kombinasi kategori per posisi level dalam suatu Tier
 * sehingga setiap level dapat mengombinasikan beberapa kategori secara terpusat
 * dan tidak mengunci distribusi soal secara hardcoded di banyak service.
 */
function buildDefaultCategoryWeightsForLevel(levelId: number, tier: TierDefinition, isBoss: boolean): CategoryWeight[] {
  if (isBoss) {
    // Boss Exam di akhir Tier menguji kombinasi seluruh 7 kategori kognitif utama
    return COGNITIVE_CATEGORIES.map((category) => ({ category, weight: 1 }));
  }

  const offsetInTier = levelId - tier.startLevel;
  const presets: CategoryWeight[][] = [
    [
      { category: 'NUMERICAL', weight: 3 },
      { category: 'CONCENTRATION', weight: 2 },
    ],
    [
      { category: 'VERBAL', weight: 3 },
      { category: 'LOGICAL', weight: 2 },
    ],
    [
      { category: 'ABSTRACT', weight: 3 },
      { category: 'SPATIAL', weight: 2 },
    ],
    [
      { category: 'PROBLEM_SOLVING', weight: 3 },
      { category: 'NUMERICAL', weight: 2 },
    ],
    [
      { category: 'LOGICAL', weight: 2 },
      { category: 'ABSTRACT', weight: 2 },
      { category: 'CONCENTRATION', weight: 1 },
    ],
    [
      { category: 'VERBAL', weight: 2 },
      { category: 'PROBLEM_SOLVING', weight: 2 },
      { category: 'SPATIAL', weight: 1 },
    ],
    [
      { category: 'NUMERICAL', weight: 2 },
      { category: 'LOGICAL', weight: 2 },
      { category: 'VERBAL', weight: 2 },
    ],
  ];

  return presets[offsetInTier % presets.length];
}

function difficultyBoundsForTier(tierId: number): { min: DifficultyLevel; max: DifficultyLevel } {
  switch (tierId) {
    case 1:
      return { min: 'D1', max: 'D2' };
    case 2:
      return { min: 'D1', max: 'D3' };
    case 3:
      return { min: 'D2', max: 'D3' };
    case 4:
      return { min: 'D2', max: 'D4' };
    default:
      return { min: 'D3', max: 'D4' };
  }
}

export function buildDefault55LevelConfigurations(version = TIER_CONFIG_VERSION): LevelConfiguration[] {
  const levels: LevelConfiguration[] = [];

  for (let levelId = 1; levelId <= TOTAL_MAIN_LEVELS; levelId++) {
    const tier = getTierForLevel(levelId);
    const isBossLevel = levelId === tier.endLevel;
    const bounds = difficultyBoundsForTier(tier.tierId);
    const baseQuestionCount = isBossLevel
      ? 14
      : tier.tierId <= 2
        ? 8
        : tier.tierId <= 4
          ? 10
          : 12;
    const minPassAccuracyPct = isBossLevel ? 75 : 70;
    const timeLimitSeconds = isBossLevel ? baseQuestionCount * 35 : null;

    levels.push({
      levelId,
      tierId: tier.tierId,
      title: isBossLevel
        ? `${tier.name} — Evaluasi Akhir Tier ${tier.tierId}`
        : `${tier.name} · Level ${levelId}`,
      questionCount: baseQuestionCount,
      categoryWeights: buildDefaultCategoryWeightsForLevel(levelId, tier, isBossLevel),
      minPassAccuracyPct,
      minValidAnswers: baseQuestionCount,
      minDifficulty: bounds.min,
      maxDifficulty: bounds.max,
      isBossLevel,
      timeLimitSeconds,
      configVersion: version,
    });
  }

  return levels;
}

export const DEFAULT_55_LEVELS: readonly LevelConfiguration[] = buildDefault55LevelConfigurations();

/**
 * Mengalokasikan jumlah soal per kategori dari `categoryWeights` dan `totalCount`
 * secara deterministik dan proporsional. Mendukung kategori baru yang ditambahkan di runtime.
 */
export function allocateQuestionsByCategory(
  weights: readonly CategoryWeight[],
  totalCount: number,
): Array<{ category: string; count: number }> {
  const active = weights.filter((w) => w.weight > 0 && w.category.trim().length > 0);
  if (active.length === 0 || totalCount <= 0) {
    return [];
  }

  const weightSum = active.reduce((sum, w) => sum + w.weight, 0);
  const raw = active.map((w, idx) => {
    const exact = (w.weight / weightSum) * totalCount;
    const floored = Math.floor(exact);
    return {
      category: w.category,
      count: floored,
      remainder: exact - floored,
      idx,
    };
  });

  let allocated = raw.reduce((sum, r) => sum + r.count, 0);
  const byRemainder = [...raw].sort((a, b) => b.remainder - a.remainder || a.idx - b.idx);
  let cursor = 0;
  while (allocated < totalCount) {
    byRemainder[cursor % byRemainder.length].count++;
    allocated++;
    cursor++;
  }

  return raw
    .filter((r) => r.count > 0)
    .map(({ category, count }) => ({ category, count }));
}

function computeStarsFromAccuracy(accuracyPct: number, minPassAccuracyPct: number): 0 | 1 | 2 | 3 {
  if (accuracyPct < minPassAccuracyPct) return 0;
  if (accuracyPct >= 95) return 3;
  if (accuracyPct >= 85) return 2;
  return 1;
}

/**
 * Evaluasi murni kelulusan Level (Section 5 & Section 7 Directive):
 *  - Seluruh pengguna mulai dari Level 1.
 *  - Tidak dapat melompati Level atau Tier (`levelId <= currentHighestUnlockedLevel`).
 *  - Kategori di luar jalur utama (misal `PROJECTIVE`) diabaikan dan tidak pernah meluluskan Level.
 *  - Kelulusan murni dari pemenuhan jawaban valid & akurasi Level, BUKAN dari XP atau Adaptive Difficulty.
 */
export function evaluateLevelCompletion(input: LevelCompletionEvaluationInput): LevelCompletionDecision {
  const { levelConfig, currentHighestUnlockedLevel, alreadyCompletedBefore, answers } = input;
  const safeHighest = Math.max(1, Math.min(TOTAL_MAIN_LEVELS, currentHighestUnlockedLevel));

  if (levelConfig.levelId > safeHighest) {
    return {
      levelId: levelConfig.levelId,
      tierId: levelConfig.tierId,
      eligibleToAttempt: false,
      passed: false,
      validAnswersCount: 0,
      correctAnswersCount: 0,
      accuracyPct: 0,
      stars: 0,
      previousHighestUnlockedLevel: safeHighest,
      newHighestUnlockedLevel: safeHighest,
      nextSequentialLevel: safeHighest,
      reasonCode: 'LEVEL_LOCKED_SEQUENTIAL_RULE',
      reason: `Level ${levelConfig.levelId} belum terbuka. Selesaikan Level ${safeHighest} terlebih dahulu secara berurutan.`,
    };
  }

  // Filter hanya jawaban pada kategori jalur utama (PROJECTIVE / eksperimental dikecualikan)
  const mainPathAnswers = answers.filter((a) => isMainCognitiveCategory(a.category));
  if (answers.length > 0 && mainPathAnswers.length === 0) {
    return {
      levelId: levelConfig.levelId,
      tierId: levelConfig.tierId,
      eligibleToAttempt: true,
      passed: false,
      validAnswersCount: 0,
      correctAnswersCount: 0,
      accuracyPct: 0,
      stars: 0,
      previousHighestUnlockedLevel: safeHighest,
      newHighestUnlockedLevel: safeHighest,
      nextSequentialLevel: safeHighest,
      reasonCode: 'NON_COGNITIVE_EXCLUDED',
      reason: 'Aktivitas di luar 7 kategori kognitif utama (seperti PROJECTIVE) tidak menjadi syarat kelulusan Level.',
    };
  }

  // Untuk evaluasi kelulusan level: jawaban VALID, SKIPPED, dan TIMEOUT dihitung sebagai bagian dari soal level,
  // namun INVALID (mis. data rusak) tidak dihitung sebagai jawaban valid, dan minimal jawaban valid harus terpenuhi.
  const validSubmitted = mainPathAnswers.filter((a) => a.validity === 'VALID');
  const denominator = Math.max(levelConfig.minValidAnswers, mainPathAnswers.filter((a) => a.validity !== 'INVALID').length);

  if (validSubmitted.length < levelConfig.minValidAnswers) {
    const correctPartial = validSubmitted.filter((a) => a.isCorrect).length;
    const partialPct = denominator > 0 ? Math.round((correctPartial / denominator) * 100) : 0;
    return {
      levelId: levelConfig.levelId,
      tierId: levelConfig.tierId,
      eligibleToAttempt: true,
      passed: false,
      validAnswersCount: validSubmitted.length,
      correctAnswersCount: correctPartial,
      accuracyPct: partialPct,
      stars: 0,
      previousHighestUnlockedLevel: safeHighest,
      newHighestUnlockedLevel: safeHighest,
      nextSequentialLevel: safeHighest,
      reasonCode: 'INSUFFICIENT_VALID_ANSWERS',
      reason: `Jumlah jawaban valid (${validSubmitted.length}) belum memenuhi batas minimum level (${levelConfig.minValidAnswers}).`,
    };
  }

  const correctCount = validSubmitted.filter((a) => a.isCorrect).length;
  const accuracyPct = Math.round((correctCount / denominator) * 100);

  if (accuracyPct < levelConfig.minPassAccuracyPct) {
    return {
      levelId: levelConfig.levelId,
      tierId: levelConfig.tierId,
      eligibleToAttempt: true,
      passed: false,
      validAnswersCount: validSubmitted.length,
      correctAnswersCount: correctCount,
      accuracyPct,
      stars: 0,
      previousHighestUnlockedLevel: safeHighest,
      newHighestUnlockedLevel: safeHighest,
      nextSequentialLevel: safeHighest,
      reasonCode: 'BELOW_PASS_ACCURACY',
      reason: `Akurasi ${accuracyPct}% belum mencapai syarat kelulusan Level ${levelConfig.levelId} (${levelConfig.minPassAccuracyPct}%).`,
    };
  }

  const stars = computeStarsFromAccuracy(accuracyPct, levelConfig.minPassAccuracyPct);
  const canAdvance = levelConfig.levelId === safeHighest && safeHighest < TOTAL_MAIN_LEVELS;
  const newHighest = canAdvance ? safeHighest + 1 : safeHighest;
  const isFinal = levelConfig.levelId === TOTAL_MAIN_LEVELS && safeHighest === TOTAL_MAIN_LEVELS;

  return {
    levelId: levelConfig.levelId,
    tierId: levelConfig.tierId,
    eligibleToAttempt: true,
    passed: true,
    validAnswersCount: validSubmitted.length,
    correctAnswersCount: correctCount,
    accuracyPct,
    stars,
    previousHighestUnlockedLevel: safeHighest,
    newHighestUnlockedLevel: newHighest,
    nextSequentialLevel: newHighest,
    reasonCode: alreadyCompletedBefore
      ? 'LEVEL_PASSED_REPEAT'
      : isFinal
        ? 'FINAL_LEVEL_MASTERED'
        : 'LEVEL_PASSED_UNLOCKED_NEXT',
    reason: alreadyCompletedBefore
      ? `Level ${levelConfig.levelId} diselesaikan ulang dengan akurasi ${accuracyPct}%.`
      : isFinal
        ? 'Selamat! Seluruh 55 Level pada 5 Tier utama telah diselesaikan.'
        : `Level ${levelConfig.levelId} lulus (${accuracyPct}%). Level ${newHighest} kini terbuka.`,
  };
}
