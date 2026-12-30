import {
  AdaptiveConfiguration,
  AdaptiveDecisionCode,
  AdaptiveEvaluationRecord,
  clampDifficulty,
  DifficultyLevel,
  DomainAnswerSample,
  EXPERIMENTAL_CATEGORIES,
  stepDifficulty,
  UserCategorySkillState,
} from './model';

export const DEFAULT_ADAPTIVE_CONFIG: Readonly<AdaptiveConfiguration> = {
  configVersion: 'adaptive-v1.0',
  minValidAnswers: 10,
  windowSize: 10,
  promoteThresholdPct: 90,
  remedialThresholdPct: 70,
  maxStepPerEvaluation: 1,
  cooldownAnswersAfterChange: 5,
  enableRemedialAction: true,
};

export interface AdaptiveEvaluationInput {
  userId: string;
  levelId?: number | null;
  category: string;
  currentDifficulty: DifficultyLevel;
  /**
   * Seluruh sampel jawaban kandidat (engine akan memfilter hanya kategori yang cocok
   * dan hanya jawaban berstatus `VALID`, lalu mengambil `windowSize` jawaban valid terbaru).
   */
  answerHistory: readonly DomainAnswerSample[];
  /**
   * Jumlah jawaban valid yang telah dikerjakan sejak perubahan difficulty terakhir pada kategori ini.
   * Jika bernilai `null` / `undefined`, dianggap belum pernah mengalami perubahan (tidak sedang cooldown).
   */
  answersSinceLastChange?: number | null;
  /**
   * Hash/penanda dari evaluasi terakhir (opsional) untuk mencegah perubahan ganda jika dievaluasi ulang
   * tanpa ada penambahan jawaban valid baru.
   */
  lastEvaluatedSampleCount?: number | null;
  minAllowedDifficulty?: DifficultyLevel;
  maxAllowedDifficulty?: DifficultyLevel;
  config?: Partial<AdaptiveConfiguration>;
  nowIso?: string;
}

export interface AdaptiveEvaluationOutput {
  record: AdaptiveEvaluationRecord;
  updatedSkillState: UserCategorySkillState;
  changed: boolean;
}

export function resolveAdaptiveConfig(override?: Partial<AdaptiveConfiguration>): AdaptiveConfiguration {
  const merged: AdaptiveConfiguration = {
    ...DEFAULT_ADAPTIVE_CONFIG,
    ...(override || {}),
    maxStepPerEvaluation: 1, // Invarian Section 6.1 & 6.2: maksimal berubah 1 tingkat per evaluasi
  };

  if (merged.minValidAnswers < 1) {
    throw new RangeError('minValidAnswers harus >= 1.');
  }
  if (merged.windowSize < merged.minValidAnswers) {
    merged.windowSize = merged.minValidAnswers;
  }
  if (merged.remedialThresholdPct < 0 || merged.promoteThresholdPct > 100 || merged.remedialThresholdPct >= merged.promoteThresholdPct) {
    throw new RangeError('Rentang threshold tidak valid: diperlukan 0 <= remedialThresholdPct < promoteThresholdPct <= 100.');
  }
  if (merged.cooldownAnswersAfterChange < 0) {
    merged.cooldownAnswersAfterChange = 0;
  }

  return merged;
}

function isExperimentalCategory(category: string): boolean {
  return (EXPERIMENTAL_CATEGORIES as readonly string[]).includes(category);
}

/**
 * Rule-Based Adaptive Engine (D1–D4) — Pure Function (tanpa DB / HTTP)
 *
 * Memenuhi seluruh aturan Section 6 & Section 7 Directive:
 *  1. Isolasi kategori ketat: hanya menghitung jawaban pada `input.category`.
 *  2. PROJECTIVE / eksperimental tidak pernah memengaruhi Adaptive Engine.
 *  3. Jawaban INVALID / SKIPPED / TIMEOUT tidak dihitung sebagai jawaban VALID dalam akurasi window adaptif
 *     (hanya `validity === 'VALID'` yang dihitung sesuai Section 6.1 & Test Case #9).
 *  4. Tidak mengevaluasi sebelum `totalValidAnswers >= config.minValidAnswers`.
 *  5. Idempoten terhadap evaluasi berulang pada jumlah sampel yang sama (`lastEvaluatedSampleCount`).
 *  6. Menerapkan cooldown/hysteresis (`answersSinceLastChange < config.cooldownAnswersAfterChange`).
 *  7. Perubahan maksimal 1 tingkat (`D1 <-> D2 <-> D3 <-> D4`), tidak pernah turun di bawah D1 atau naik di atas D4.
 *  8. Tidak pernah mengubah Level Progression pengguna.
 */
export function evaluateAdaptiveDifficulty(input: AdaptiveEvaluationInput): AdaptiveEvaluationOutput {
  const cfg = resolveAdaptiveConfig(input.config);
  const nowIso = input.nowIso ?? new Date().toISOString();
  const minBound = input.minAllowedDifficulty ?? 'D1';
  const maxBound = input.maxAllowedDifficulty ?? 'D4';
  const safeCurrent = clampDifficulty(input.currentDifficulty, minBound, maxBound);

  // 1. Pengecualian kategori eksperimental (PROJECTIVE)
  if (isExperimentalCategory(input.category)) {
    const record: AdaptiveEvaluationRecord = {
      userId: input.userId,
      levelId: input.levelId ?? null,
      category: input.category,
      previousDifficulty: safeCurrent,
      newDifficulty: safeCurrent,
      totalValidAnswers: 0,
      correctAnswers: 0,
      accuracyPct: 0,
      evaluatedAt: nowIso,
      configVersion: cfg.configVersion,
      decisionCode: 'NON_MAIN_CATEGORY_IGNORED',
      remedialRecommended: false,
      reason: `Kategori ${input.category} berada di luar jalur kognitif utama dan tidak memengaruhi Adaptive Engine.`,
    };
    return {
      record,
      changed: false,
      updatedSkillState: {
        userId: input.userId,
        category: input.category,
        currentDifficulty: safeCurrent,
        totalValidAnswers: 0,
        totalCorrectAnswers: 0,
        answersSinceLastChange: 0,
        lastEvaluatedAt: nowIso,
        lastConfigVersion: cfg.configVersion,
      },
    };
  }

  // 2. Filter hanya kategori yang bersangkutan dan hanya jawaban VALID
  const validCategorySamples = input.answerHistory.filter(
    (s) => s.category === input.category && s.validity === 'VALID',
  );

  const totalValidAllTime = validCategorySamples.length;
  const totalCorrectAllTime = validCategorySamples.filter((s) => s.isCorrect).length;

  // Window konsisten: ambil N jawaban valid terbaru
  const windowSamples = validCategorySamples.slice(-cfg.windowSize);
  const windowValidCount = windowSamples.length;
  const windowCorrectCount = windowSamples.filter((s) => s.isCorrect).length;
  const accuracyPct =
    windowValidCount > 0 ? Math.round((windowCorrectCount / windowValidCount) * 10000) / 100 : 0;

  const sinceLastChange =
    typeof input.answersSinceLastChange === 'number' ? input.answersSinceLastChange : totalValidAllTime;

  // 3. Cek minimum sampel
  if (windowValidCount < cfg.minValidAnswers) {
    const record: AdaptiveEvaluationRecord = {
      userId: input.userId,
      levelId: input.levelId ?? null,
      category: input.category,
      previousDifficulty: safeCurrent,
      newDifficulty: safeCurrent,
      totalValidAnswers: windowValidCount,
      correctAnswers: windowCorrectCount,
      accuracyPct,
      evaluatedAt: nowIso,
      configVersion: cfg.configVersion,
      decisionCode: 'INSUFFICIENT_SAMPLE',
      remedialRecommended: false,
      reason: `Sampel jawaban valid (${windowValidCount}) belum mencapai minimum evaluasi (${cfg.minValidAnswers}).`,
    };
    return {
      record,
      changed: false,
      updatedSkillState: {
        userId: input.userId,
        category: input.category,
        currentDifficulty: safeCurrent,
        totalValidAnswers: totalValidAllTime,
        totalCorrectAnswers: totalCorrectAllTime,
        answersSinceLastChange: sinceLastChange,
        lastEvaluatedAt: nowIso,
        lastConfigVersion: cfg.configVersion,
      },
    };
  }

  // 4. Cek evaluasi berulang tanpa penambahan sampel baru ATAU cooldown aktif setelah perubahan sebelumnya
  const isDuplicateEvaluation =
    typeof input.lastEvaluatedSampleCount === 'number' && input.lastEvaluatedSampleCount === totalValidAllTime;

  const isInCooldown =
    typeof input.answersSinceLastChange === 'number' &&
    input.answersSinceLastChange < cfg.cooldownAnswersAfterChange;

  if (isDuplicateEvaluation || isInCooldown) {
    const record: AdaptiveEvaluationRecord = {
      userId: input.userId,
      levelId: input.levelId ?? null,
      category: input.category,
      previousDifficulty: safeCurrent,
      newDifficulty: safeCurrent,
      totalValidAnswers: windowValidCount,
      correctAnswers: windowCorrectCount,
      accuracyPct,
      evaluatedAt: nowIso,
      configVersion: cfg.configVersion,
      decisionCode: 'COOLDOWN_ACTIVE',
      remedialRecommended: false,
      reason: isDuplicateEvaluation
        ? 'Tidak ada tambahan jawaban valid baru sejak evaluasi terakhir; difficulty dipertahankan.'
        : `Hysteresis/cooldown aktif (${input.answersSinceLastChange}/${cfg.cooldownAnswersAfterChange} jawaban valid sejak perubahan terakhir).`,
    };
    return {
      record,
      changed: false,
      updatedSkillState: {
        userId: input.userId,
        category: input.category,
        currentDifficulty: safeCurrent,
        totalValidAnswers: totalValidAllTime,
        totalCorrectAnswers: totalCorrectAllTime,
        answersSinceLastChange: sinceLastChange,
        lastEvaluatedAt: nowIso,
        lastConfigVersion: cfg.configVersion,
      },
    };
  }

  // 5. Evaluasi threshold aturan D1–D4
  let newDifficulty: DifficultyLevel = safeCurrent;
  let decisionCode: AdaptiveDecisionCode = 'RETAIN_DIFFICULTY';
  let remedialRecommended = false;
  let reason = '';

  if (accuracyPct >= cfg.promoteThresholdPct) {
    const stepped = clampDifficulty(stepDifficulty(safeCurrent, 1), minBound, maxBound);
    if (stepped !== safeCurrent) {
      newDifficulty = stepped;
      decisionCode = 'PROMOTE_DIFFICULTY';
      reason = `Akurasi ${accuracyPct}% >= ${cfg.promoteThresholdPct}% pada ${windowValidCount} jawaban valid; naik 1 tingkat dari ${safeCurrent} ke ${newDifficulty}.`;
    } else {
      newDifficulty = safeCurrent;
      decisionCode = 'AT_MAX_DIFFICULTY';
      reason = `Akurasi ${accuracyPct}% >= ${cfg.promoteThresholdPct}%, namun sudah berada pada batas kesulitan tertinggi (${safeCurrent}).`;
    }
  } else if (accuracyPct < cfg.remedialThresholdPct) {
    remedialRecommended = cfg.enableRemedialAction;
    const stepped = clampDifficulty(stepDifficulty(safeCurrent, -1), minBound, maxBound);
    if (stepped !== safeCurrent) {
      newDifficulty = stepped;
      decisionCode = 'DEMOTE_FOR_REMEDIAL';
      reason = `Akurasi ${accuracyPct}% < ${cfg.remedialThresholdPct}% pada ${windowValidCount} jawaban valid; turun 1 tingkat dari ${safeCurrent} ke ${newDifficulty} untuk penguatan konsep.`;
    } else {
      newDifficulty = safeCurrent;
      decisionCode = 'AT_MIN_DIFFICULTY_REMEDIAL';
      reason = `Akurasi ${accuracyPct}% < ${cfg.remedialThresholdPct}%, tetap pada batas kesulitan dasar (${safeCurrent}) dengan rekomendasi latihan remedial.`;
    }
  } else {
    newDifficulty = safeCurrent;
    decisionCode = 'RETAIN_DIFFICULTY';
    reason = `Akurasi ${accuracyPct}% berada pada rentang stabil (${cfg.remedialThresholdPct}%–${cfg.promoteThresholdPct - 0.01}%); pertahankan ${safeCurrent}.`;
  }

  const changed = newDifficulty !== safeCurrent;

  const record: AdaptiveEvaluationRecord = {
    userId: input.userId,
    levelId: input.levelId ?? null,
    category: input.category,
    previousDifficulty: safeCurrent,
    newDifficulty,
    totalValidAnswers: windowValidCount,
    correctAnswers: windowCorrectCount,
    accuracyPct,
    evaluatedAt: nowIso,
    configVersion: cfg.configVersion,
    decisionCode,
    remedialRecommended,
    reason,
  };

  return {
    record,
    changed,
    updatedSkillState: {
      userId: input.userId,
      category: input.category,
      currentDifficulty: newDifficulty,
      totalValidAnswers: totalValidAllTime,
      totalCorrectAnswers: totalCorrectAllTime,
      // Reset counter jawaban sejak perubahan jika difficulty berubah
      answersSinceLastChange: changed ? 0 : sinceLastChange,
      lastEvaluatedAt: nowIso,
      lastConfigVersion: cfg.configVersion,
    },
  };
}
