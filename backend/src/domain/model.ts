/**
 * Phase 1 Domain Model — Platform Latihan Kognitif & Persiapan Psikotes Dasar
 *
 * Prinsip pemisahan ketat (Section 7 Directive):
 *  A. Level Progression   -> Posisi pengguna dalam jalur berurutan 5 Tier / 55 Level (1..55).
 *  B. Adaptive Difficulty -> Tingkat kesulitan soal D1..D4 per kategori kognitif.
 *  C. Reward System       -> EXP Ledger existing (`exp.ts`), bukan ukuran kemampuan kognitif.
 */

export const COGNITIVE_CATEGORIES = [
  'NUMERICAL',
  'LOGICAL',
  'VERBAL',
  'ABSTRACT',
  'SPATIAL',
  'CONCENTRATION',
  'PROBLEM_SOLVING',
] as const;

export type CognitiveCategory = (typeof COGNITIVE_CATEGORIES)[number];

/**
 * Kategori eksperimental di luar jalur utama 55 Level.
 * Dipertahankan untuk kompatibilitas backward, namun tidak memengaruhi
 * kelulusan 55 Level, Adaptive Engine, maupun skor kemampuan kognitif utama.
 */
export const EXPERIMENTAL_CATEGORIES = ['PROJECTIVE'] as const;
export type ExperimentalCategory = (typeof EXPERIMENTAL_CATEGORIES)[number];

export interface CognitiveCategoryDefinition {
  code: string;
  name: string;
  description: string;
  isMainPath: boolean;
  displayOrder: number;
}

export const DEFAULT_CATEGORY_DEFINITIONS: readonly CognitiveCategoryDefinition[] = [
  {
    code: 'NUMERICAL',
    name: 'Penalaran Numerik',
    description: 'Deret angka, operasi aritmetika, dan perbandingan kuantitatif.',
    isMainPath: true,
    displayOrder: 1,
  },
  {
    code: 'LOGICAL',
    name: 'Penalaran Logis',
    description: 'Silogisme, deduksi premis, dan penarikan kesimpulan sah.',
    isMainPath: true,
    displayOrder: 2,
  },
  {
    code: 'VERBAL',
    name: 'Penalaran Verbal',
    description: 'Analogi kata, sinonim, antonim, dan relasi makna.',
    isMainPath: true,
    displayOrder: 3,
  },
  {
    code: 'ABSTRACT',
    name: 'Penalaran Abstrak',
    description: 'Pola sekuens simbol, matriks, dan klasifikasi non-verbal.',
    isMainPath: true,
    displayOrder: 4,
  },
  {
    code: 'SPATIAL',
    name: 'Penalaran Spasial',
    description: 'Rotasi objek, pencerminan arah, dan visualisasi ruang.',
    isMainPath: true,
    displayOrder: 5,
  },
  {
    code: 'CONCENTRATION',
    name: 'Konsentrasi & Ketelitian',
    description: 'Pencocokan kode cepat, penghitungan simbol, dan fokus visual.',
    isMainPath: true,
    displayOrder: 6,
  },
  {
    code: 'PROBLEM_SOLVING',
    name: 'Pemecahan Masalah',
    description: 'Analisis informasi cerita, penjadwalan, dan keputusan objektif.',
    isMainPath: true,
    displayOrder: 7,
  },
  {
    code: 'PROJECTIVE',
    name: 'Ekspresi Visual (Eksperimental)',
    description: 'Latihan gambar proyektif di luar jalur kelulusan utama 55 Level.',
    isMainPath: false,
    displayOrder: 99,
  },
];

export function isMainCognitiveCategory(code: string): code is CognitiveCategory {
  return (COGNITIVE_CATEGORIES as readonly string[]).includes(code);
}

export const DIFFICULTY_LEVELS = ['D1', 'D2', 'D3', 'D4'] as const;
export type DifficultyLevel = (typeof DIFFICULTY_LEVELS)[number];

export interface DifficultyDefinition {
  code: DifficultyLevel;
  rank: 1 | 2 | 3 | 4;
  label: 'Easy' | 'Medium' | 'Hard' | 'Advanced';
  description: string;
}

export const DIFFICULTY_DEFINITIONS: Record<DifficultyLevel, DifficultyDefinition> = {
  D1: {
    code: 'D1',
    rank: 1,
    label: 'Easy',
    description: 'Konsep dasar satu langkah langsung.',
  },
  D2: {
    code: 'D2',
    rank: 2,
    label: 'Medium',
    description: 'Penalaran dua langkah dan kombinasi pola sederhana.',
  },
  D3: {
    code: 'D3',
    rank: 3,
    label: 'Hard',
    description: 'Kombinasi multi-konsep dan ketelitian menengah-tinggi.',
  },
  D4: {
    code: 'D4',
    rank: 4,
    label: 'Advanced',
    description: 'Penalaran kompleks bertingkat dan analisis mendalam.',
  },
};

export function isValidDifficulty(code: string): code is DifficultyLevel {
  return (DIFFICULTY_LEVELS as readonly string[]).includes(code);
}

export function stepDifficulty(current: DifficultyLevel, delta: -1 | 0 | 1): DifficultyLevel {
  const idx = DIFFICULTY_LEVELS.indexOf(current);
  const nextIdx = Math.max(0, Math.min(DIFFICULTY_LEVELS.length - 1, idx + delta));
  return DIFFICULTY_LEVELS[nextIdx];
}

export function clampDifficulty(
  target: DifficultyLevel,
  minBound: DifficultyLevel = 'D1',
  maxBound: DifficultyLevel = 'D4',
): DifficultyLevel {
  const tIdx = DIFFICULTY_LEVELS.indexOf(target);
  const minIdx = DIFFICULTY_LEVELS.indexOf(minBound);
  const maxIdx = DIFFICULTY_LEVELS.indexOf(maxBound);
  const lo = Math.min(minIdx, maxIdx);
  const hi = Math.max(minIdx, maxIdx);
  return DIFFICULTY_LEVELS[Math.max(lo, Math.min(hi, tIdx))];
}

export interface TierDefinition {
  tierId: number; // 1..5
  code: 'FOUNDATION' | 'EXPLORATION' | 'ANALYTICAL' | 'STRATEGIC' | 'PROFESSIONAL';
  name: 'Foundation' | 'Exploration' | 'Analytical' | 'Strategic' | 'Professional';
  startLevel: number;
  endLevel: number;
  defaultDifficulty: DifficultyLevel;
  description: string;
}

export interface CategoryWeight {
  category: string; // Mendukung 7 kategori utama + penambahan kategori baru tanpa ubah domain model
  weight: number;   // Proporsi relatif (> 0)
}

export interface LevelConfiguration {
  levelId: number; // 1..55
  tierId: number;  // 1..5
  title: string;
  questionCount: number;
  categoryWeights: CategoryWeight[];
  minPassAccuracyPct: number; // 0..100
  minValidAnswers: number;
  minDifficulty: DifficultyLevel;
  maxDifficulty: DifficultyLevel;
  isBossLevel: boolean;
  timeLimitSeconds: number | null;
  configVersion: string;
}

export type AnswerValidityStatus = 'VALID' | 'SKIPPED' | 'TIMEOUT' | 'INVALID';

export interface DomainAnswerSample {
  questionId: string;
  category: string;
  difficulty: DifficultyLevel;
  isCorrect: boolean;
  validity: AnswerValidityStatus;
  responseTimeMs?: number | null;
  answeredAt?: string;
}

export interface UserCategorySkillState {
  userId: string;
  category: string;
  currentDifficulty: DifficultyLevel;
  totalValidAnswers: number;
  totalCorrectAnswers: number;
  /** Jumlah jawaban valid sejak perubahan difficulty terakhir (untuk cooldown/hysteresis) */
  answersSinceLastChange: number;
  lastEvaluatedAt: string | null;
  lastConfigVersion: string | null;
}

export interface AdaptiveConfiguration {
  configVersion: string;
  minValidAnswers: number;         // default: 10
  windowSize: number;              // default: 10
  promoteThresholdPct: number;     // default: 90
  remedialThresholdPct: number;    // default: 70 (70..89 = retain)
  maxStepPerEvaluation: 1;         // dikunci maksimal 1 tingkat per evaluasi
  cooldownAnswersAfterChange: number; // default: 5 jawaban valid sebelum boleh berubah lagi
  enableRemedialAction: boolean;
}

export type AdaptiveDecisionCode =
  | 'INSUFFICIENT_SAMPLE'
  | 'COOLDOWN_ACTIVE'
  | 'PROMOTE_DIFFICULTY'
  | 'AT_MAX_DIFFICULTY'
  | 'RETAIN_DIFFICULTY'
  | 'DEMOTE_FOR_REMEDIAL'
  | 'AT_MIN_DIFFICULTY_REMEDIAL'
  | 'NON_MAIN_CATEGORY_IGNORED';

export interface AdaptiveEvaluationRecord {
  userId: string;
  levelId: number | null;
  category: string;
  previousDifficulty: DifficultyLevel;
  newDifficulty: DifficultyLevel;
  totalValidAnswers: number;
  correctAnswers: number;
  accuracyPct: number;
  evaluatedAt: string;
  configVersion: string;
  decisionCode: AdaptiveDecisionCode;
  remedialRecommended: boolean;
  reason: string;
}

export interface UserMainPathProgress {
  userId: string;
  currentLevel: number;       // 1..55 (pengguna baru selalu mulai dari Level 1)
  highestUnlockedLevel: number; // 1..55
  completedLevels: number[];
  currentTierId: number;      // 1..5
  updatedAt: string;
}

export interface LevelCompletionEvaluationInput {
  userId: string;
  levelConfig: LevelConfiguration;
  currentHighestUnlockedLevel: number;
  alreadyCompletedBefore: boolean;
  answers: DomainAnswerSample[];
}

export interface LevelCompletionDecision {
  levelId: number;
  tierId: number;
  eligibleToAttempt: boolean;
  passed: boolean;
  validAnswersCount: number;
  correctAnswersCount: number;
  accuracyPct: number;
  stars: 0 | 1 | 2 | 3;
  previousHighestUnlockedLevel: number;
  newHighestUnlockedLevel: number;
  nextSequentialLevel: number;
  reasonCode:
    | 'LEVEL_LOCKED_SEQUENTIAL_RULE'
    | 'NON_COGNITIVE_EXCLUDED'
    | 'INSUFFICIENT_VALID_ANSWERS'
    | 'BELOW_PASS_ACCURACY'
    | 'LEVEL_PASSED_UNLOCKED_NEXT'
    | 'FINAL_LEVEL_MASTERED'
    | 'LEVEL_PASSED_REPEAT';
  reason: string;
}
