import {
  COGNITIVE_CATEGORIES,
  DifficultyLevel,
  isMainCognitiveCategory,
} from './model';

export type PerformanceTrendLabel =
  | 'Menunjukkan Peningkatan'
  | 'Stabil'
  | 'Perlu Latihan'
  | 'Data Belum Cukup';

export interface AnswerAnalyticsSample {
  category: string;
  difficulty: DifficultyLevel;
  isCorrect: boolean;
  validity: 'VALID' | 'SKIPPED' | 'TIMEOUT' | 'INVALID';
  responseTimeMs: number;
  answeredAt: string;
}

export interface CategoryPerformanceAnalytics {
  category: string;
  totalValidAnswers: number;
  correctAnswers: number;
  accuracyPct: number | null;
  avgResponseTimeMs: number;
  currentDifficulty: DifficultyLevel;
  sampleSufficient: boolean;
  minRequiredSample: number;
  trendLabel: PerformanceTrendLabel;
  consistencyPct: number | null;
}

export interface PersonalizedRecommendation {
  id: string;
  category: string;
  priority: 'HIGH' | 'MEDIUM' | 'LOW';
  targetMode: 'REMEDIAL' | 'CATEGORY_PRACTICE' | 'MAIN_LEVEL';
  recommendedDifficulty: DifficultyLevel;
  title: string;
  reason: string;
}

export interface RemedialPlan {
  needed: boolean;
  category: string | null;
  difficulty: DifficultyLevel | null;
  questionCount: number;
  reason: string;
}

export interface SequencingWeight {
  category: string;
  weight: number;
}

/**
 * Menghitung analitik performa kognitif untuk 7 kategori utama.
 * PROJECTIVE dan jawaban non-VALID dikecualikan.
 */
export function computeCategoryAnalytics(params: {
  samples: readonly AnswerAnalyticsSample[];
  difficultyByCategory: Partial<Record<string, DifficultyLevel>>;
  minSample?: number;
}): CategoryPerformanceAnalytics[] {
  const minSample = params.minSample ?? 10;
  const validMain = params.samples.filter(
    (s) => isMainCognitiveCategory(s.category) && s.validity === 'VALID',
  );

  return COGNITIVE_CATEGORIES.map((cat) => {
    const catSamples = validMain.filter((s) => s.category === cat);
    const total = catSamples.length;
    const correct = catSamples.filter((s) => s.isCorrect).length;
    const sampleSufficient = total >= minSample;
    const accuracyPct = total > 0 ? Math.round((correct / total) * 100) : null;
    const avgResponseTimeMs =
      total > 0 ? Math.round(catSamples.reduce((sum, s) => sum + Math.max(0, s.responseTimeMs), 0) / total) : 0;
    const currentDifficulty = params.difficultyByCategory[cat] ?? 'D1';

    let trendLabel: PerformanceTrendLabel = 'Data Belum Cukup';
    let consistencyPct: number | null = null;

    if (sampleSufficient && accuracyPct !== null) {
      const half = Math.floor(total / 2);
      const firstHalf = catSamples.slice(0, half);
      const secondHalf = catSamples.slice(half);
      const firstAcc = (firstHalf.filter((s) => s.isCorrect).length / Math.max(1, firstHalf.length)) * 100;
      const secondAcc = (secondHalf.filter((s) => s.isCorrect).length / Math.max(1, secondHalf.length)) * 100;
      const delta = secondAcc - firstAcc;

      if (accuracyPct < 70) {
        trendLabel = 'Perlu Latihan';
      } else if (delta >= 10) {
        trendLabel = 'Menunjukkan Peningkatan';
      } else {
        trendLabel = 'Stabil';
      }
      consistencyPct = Math.max(0, Math.min(100, Math.round(100 - Math.abs(delta))));
    }

    return {
      category: cat,
      totalValidAnswers: total,
      correctAnswers: correct,
      accuracyPct,
      avgResponseTimeMs,
      currentDifficulty,
      sampleSufficient,
      minRequiredSample: minSample,
      trendLabel,
      consistencyPct,
    };
  });
}

/**
 * Menghasilkan rekomendasi latihan yang dapat dijelaskan dan bebas klaim diagnosis.
 */
export function buildPersonalizedRecommendations(
  analytics: readonly CategoryPerformanceAnalytics[],
): PersonalizedRecommendation[] {
  const recs: PersonalizedRecommendation[] = [];

  const needPractice = analytics
    .filter((a) => a.sampleSufficient && (a.accuracyPct ?? 100) < 70)
    .sort((a, b) => (a.accuracyPct ?? 0) - (b.accuracyPct ?? 0));

  for (const item of needPractice) {
    recs.push({
      id: `rec-rem-${item.category}`,
      category: item.category,
      priority: 'HIGH',
      targetMode: 'REMEDIAL',
      recommendedDifficulty: item.currentDifficulty,
      title: `Latihan ${item.category} perlu ditingkatkan`,
      reason: `Akurasi saat ini ${item.accuracyPct}% dari ${item.totalValidAnswers} soal valid. Disarankan sesi remedial pada tingkat ${item.currentDifficulty}.`,
    });
  }

  const improving = analytics.filter((a) => a.sampleSufficient && a.trendLabel === 'Menunjukkan Peningkatan');
  for (const item of improving) {
    recs.push({
      id: `rec-imp-${item.category}`,
      category: item.category,
      priority: 'MEDIUM',
      targetMode: 'MAIN_LEVEL',
      recommendedDifficulty: item.currentDifficulty,
      title: `Performa ${item.category} menunjukkan peningkatan`,
      reason: `Akurasi mencapai ${item.accuracyPct}% (${item.totalValidAnswers} soal valid). Lanjutkan latihan bertahap.`,
    });
  }

  const strong = analytics.filter((a) => a.sampleSufficient && (a.accuracyPct ?? 0) >= 85);
  for (const item of strong.slice(0, 2)) {
    recs.push({
      id: `rec-str-${item.category}`,
      category: item.category,
      priority: 'LOW',
      targetMode: 'MAIN_LEVEL',
      recommendedDifficulty: item.currentDifficulty,
      title: `Pertahankan kemampuan ${item.category}`,
      reason: `Akurasi stabil di ${item.accuracyPct}% pada tingkat ${item.currentDifficulty}.`,
    });
  }

  const insufficient = analytics.filter((a) => !a.sampleSufficient);
  if (recs.length === 0 && insufficient.length > 0) {
    const first = insufficient[0];
    recs.push({
      id: `rec-samp-${first.category}`,
      category: first.category,
      priority: 'MEDIUM',
      targetMode: 'CATEGORY_PRACTICE',
      recommendedDifficulty: first.currentDifficulty,
      title: `Tambah sampel latihan ${first.category}`,
      reason: `Baru terkumpul ${first.totalValidAnswers}/${first.minRequiredSample} soal valid. Selesaikan lebih banyak latihan untuk evaluasi yang lebih akurat.`,
    });
  }

  return recs;
}

/**
 * Adaptive Question Sequencing:
 * Memprioritaskan kategori terlemah (yang sudah cukup sampel) tanpa menghilangkan kategori lainnya.
 */
export function computeAdaptiveSequencing(
  analytics: readonly CategoryPerformanceAnalytics[],
): SequencingWeight[] {
  return analytics.map((a) => {
    if (!a.sampleSufficient || a.accuracyPct === null) {
      return { category: a.category, weight: 2 };
    }
    if (a.accuracyPct < 70) return { category: a.category, weight: 4 };
    if (a.accuracyPct < 85) return { category: a.category, weight: 2 };
    return { category: a.category, weight: 1 };
  });
}

export function selectRemedialPlan(
  analytics: readonly CategoryPerformanceAnalytics[],
  preferredCategory?: string,
): RemedialPlan {
  if (preferredCategory && isMainCognitiveCategory(preferredCategory)) {
    const found = analytics.find((a) => a.category === preferredCategory);
    return {
      needed: true,
      category: preferredCategory,
      difficulty: found?.currentDifficulty ?? 'D1',
      questionCount: 6,
      reason: `Sesi remedial fokus pada kategori ${preferredCategory} tanpa mengubah Level utama.`,
    };
  }

  const weakest = analytics
    .filter((a) => a.sampleSufficient && (a.accuracyPct ?? 100) < 70)
    .sort((a, b) => (a.accuracyPct ?? 0) - (b.accuracyPct ?? 0))[0];

  if (!weakest) {
    return {
      needed: false,
      category: null,
      difficulty: null,
      questionCount: 0,
      reason: 'Seluruh kategori dengan sampel cukup berada pada performa stabil (>= 70%).',
    };
  }

  return {
    needed: true,
    category: weakest.category,
    difficulty: weakest.currentDifficulty,
    questionCount: 6,
    reason: `Kategori ${weakest.category} memiliki akurasi ${weakest.accuracyPct}% dari ${weakest.totalValidAnswers} soal valid.`,
  };
}
