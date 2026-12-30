import {
  AnswerValidityStatus,
  COGNITIVE_CATEGORIES,
  DifficultyLevel,
  isMainCognitiveCategory,
} from './model';

/**
 * Explicit Session Lifecycle Status (Section 6.2 Phase 2 Directive)
 */
export const SESSION_STATUSES = [
  'CREATED',
  'IN_PROGRESS',
  'SUBMITTED',
  'EVALUATED',
  'COMPLETED',
  'ABANDONED',
] as const;

export type SessionStatus = (typeof SESSION_STATUSES)[number];

const ALLOWED_SESSION_TRANSITIONS: Record<SessionStatus, readonly SessionStatus[]> = {
  CREATED: ['IN_PROGRESS', 'SUBMITTED', 'ABANDONED'],
  IN_PROGRESS: ['IN_PROGRESS', 'SUBMITTED', 'ABANDONED'],
  SUBMITTED: ['EVALUATED'],
  EVALUATED: ['COMPLETED'],
  COMPLETED: ['COMPLETED'], // Idempotent final state
  ABANDONED: ['ABANDONED'], // Terminal state
};

export function canTransitionSessionStatus(from: SessionStatus, to: SessionStatus): boolean {
  return ALLOWED_SESSION_TRANSITIONS[from]?.includes(to) ?? false;
}

export function assertValidSessionTransition(from: SessionStatus, to: SessionStatus): SessionStatus {
  if (!canTransitionSessionStatus(from, to)) {
    throw new Error(`Transisi status session tidak sah dari ${from} ke ${to}.`);
  }
  return to;
}

export function isActiveResumableStatus(status: SessionStatus): boolean {
  return status === 'CREATED' || status === 'IN_PROGRESS';
}

export interface EvaluatedAnswerDetail {
  answerId: string;
  sessionId: string;
  questionId: string;
  questionVersion: string;
  category: string;
  difficulty: DifficultyLevel;
  promptText: string;
  selectedOption: string;
  expectedAnswer: string;
  validity: AnswerValidityStatus;
  isCorrect: boolean;
  responseDurationMs: number;
  answeredAt: string;
  explanation: string;
}

export interface CategoryAssessmentSummary {
  category: string;
  totalQuestions: number;
  validAnswered: number;
  correctCount: number;
  wrongCount: number;
  skippedCount: number;
  invalidCount: number;
  accuracyPct: number | null;
  historicalValidSampleCount: number;
  minRequiredSample: number;
  sampleSufficient: boolean;
  difficultyUsed: DifficultyLevel | null;
  statusMessage: string;
}

export interface AssessmentEvaluationReport {
  totalQuestions: number;
  answeredQuestions: number;
  validAnswers: number;
  correctAnswers: number;
  wrongAnswers: number;
  skippedAnswers: number;
  invalidAnswers: number;
  /**
   * Definisi Konsisten (Section 9.2 Phase 2 Directive):
   * accuracyPct = round(correctAnswers / validAnswers * 100), atau 0 jika validAnswers === 0.
   * Jawaban SKIPPED dan INVALID tidak dimasukkan ke denominator validAnswers.
   */
  accuracyPct: number;
  totalDurationMs: number;
  averageDurationMs: number;
  difficultiesUsed: DifficultyLevel[];
  categoryResults: CategoryAssessmentSummary[];
  feedbackSummary: string;
  nextRecommendation: string;
}

/**
 * Validasi input jawaban tunggal (Section 8 Phase 2 Directive)
 *  - Jawaban kosong / "SKIPPED" -> SKIPPED
 *  - Jawaban di luar daftar opsi pada soal pilihan ganda -> INVALID (tidak masuk akurasi & tidak masuk Adaptive Engine)
 *  - Durasi respons di-sanitasi ke rentang wajar [0 .. 600_000 ms] agar jam perangkat tidak merusak metrik
 */
export function validateAndScoreAnswer(params: {
  answerId: string;
  sessionId: string;
  question: {
    id: string;
    category: string;
    difficulty: DifficultyLevel;
    type: string;
    promptText: string;
    options?: string[];
    correctAnswer: string;
    explanation: string;
    contentVersion: string;
  };
  rawAnswer: string | null | undefined;
  explicitStatus?: 'VALID' | 'INVALID' | 'SKIPPED';
  rawDurationMs?: number | null;
  questionVersion?: string | null;
  answeredAt: string;
}): EvaluatedAnswerDetail {
  const { question } = params;

  // Validasi versi soal bila dikirim client
  if (params.questionVersion && params.questionVersion !== question.contentVersion) {
    return {
      answerId: params.answerId,
      sessionId: params.sessionId,
      questionId: question.id,
      questionVersion: params.questionVersion,
      category: question.category,
      difficulty: question.difficulty,
      promptText: question.promptText,
      selectedOption: String(params.rawAnswer ?? ''),
      expectedAnswer: question.correctAnswer,
      validity: 'INVALID',
      isCorrect: false,
      responseDurationMs: 0,
      answeredAt: params.answeredAt,
      explanation: question.explanation,
    };
  }

  const safeDurationMs =
    typeof params.rawDurationMs === 'number' && Number.isFinite(params.rawDurationMs) && params.rawDurationMs >= 0
      ? Math.min(600_000, Math.round(params.rawDurationMs))
      : 0;

  if (params.explicitStatus === 'SKIPPED' || params.rawAnswer === null || params.rawAnswer === undefined) {
    return {
      answerId: params.answerId,
      sessionId: params.sessionId,
      questionId: question.id,
      questionVersion: question.contentVersion,
      category: question.category,
      difficulty: question.difficulty,
      promptText: question.promptText,
      selectedOption: '',
      expectedAnswer: question.correctAnswer,
      validity: 'SKIPPED',
      isCorrect: false,
      responseDurationMs: safeDurationMs,
      answeredAt: params.answeredAt,
      explanation: question.explanation,
    };
  }

  const trimmed = String(params.rawAnswer).trim();
  if (trimmed === '' || trimmed === 'SKIPPED') {
    return {
      answerId: params.answerId,
      sessionId: params.sessionId,
      questionId: question.id,
      questionVersion: question.contentVersion,
      category: question.category,
      difficulty: question.difficulty,
      promptText: question.promptText,
      selectedOption: '',
      expectedAnswer: question.correctAnswer,
      validity: 'SKIPPED',
      isCorrect: false,
      responseDurationMs: safeDurationMs,
      answeredAt: params.answeredAt,
      explanation: question.explanation,
    };
  }

  if (params.explicitStatus === 'INVALID' || trimmed === '__INVALID__' || trimmed.length > 500) {
    return {
      answerId: params.answerId,
      sessionId: params.sessionId,
      questionId: question.id,
      questionVersion: question.contentVersion,
      category: question.category,
      difficulty: question.difficulty,
      promptText: question.promptText,
      selectedOption: trimmed.slice(0, 500),
      expectedAnswer: question.correctAnswer,
      validity: 'INVALID',
      isCorrect: false,
      responseDurationMs: safeDurationMs,
      answeredAt: params.answeredAt,
      explanation: question.explanation,
    };
  }

  // Untuk soal berbentuk pilihan (MULTIPLE_CHOICE / TIMED_CONCENTRATION), jawaban harus salah satu dari opsi yang sah
  if (Array.isArray(question.options) && question.options.length > 0 && !question.options.includes(trimmed)) {
    return {
      answerId: params.answerId,
      sessionId: params.sessionId,
      questionId: question.id,
      questionVersion: question.contentVersion,
      category: question.category,
      difficulty: question.difficulty,
      promptText: question.promptText,
      selectedOption: trimmed,
      expectedAnswer: question.correctAnswer,
      validity: 'INVALID',
      isCorrect: false,
      responseDurationMs: safeDurationMs,
      answeredAt: params.answeredAt,
      explanation: question.explanation,
    };
  }

  // Server/engine menentukan correctness (TIDAK PERNAH mempercayai klaim benar/salah dari client)
  const isCorrect = trimmed === question.correctAnswer;

  return {
    answerId: params.answerId,
    sessionId: params.sessionId,
    questionId: question.id,
    questionVersion: question.contentVersion,
    category: question.category,
    difficulty: question.difficulty,
    promptText: question.promptText,
    selectedOption: trimmed,
    expectedAnswer: question.correctAnswer,
    validity: 'VALID',
    isCorrect,
    responseDurationMs: safeDurationMs,
    answeredAt: params.answeredAt,
    explanation: question.explanation,
  };
}

/**
 * Menghitung Assessment Result secara konsisten lintas platform (Android & Backend)
 * dengan bahasa non-diagnostik dan penandaan kecukupan sampel per kategori (Section 9).
 */
export function buildAssessmentEvaluationReport(params: {
  items: readonly EvaluatedAnswerDetail[];
  historicalValidByCategory?: Partial<Record<string, number>>;
  minSampleForCategoryConclusion?: number;
}): AssessmentEvaluationReport {
  const minSample = params.minSampleForCategoryConclusion ?? 10;
  const mainItems = params.items.filter((i) => isMainCognitiveCategory(i.category));

  const totalQuestions = mainItems.length;
  const validItems = mainItems.filter((i) => i.validity === 'VALID');
  const skippedItems = mainItems.filter((i) => i.validity === 'SKIPPED');
  const invalidItems = mainItems.filter((i) => i.validity === 'INVALID');

  const validAnswers = validItems.length;
  const correctAnswers = validItems.filter((i) => i.isCorrect).length;
  const wrongAnswers = validAnswers - correctAnswers;
  const skippedAnswers = skippedItems.length;
  const invalidAnswers = invalidItems.length;
  const answeredQuestions = validAnswers;

  const accuracyPct = validAnswers > 0 ? Math.round((correctAnswers / validAnswers) * 100) : 0;

  const totalDurationMs = mainItems.reduce((acc, it) => acc + (it.responseDurationMs || 0), 0);
  const averageDurationMs = validAnswers > 0 ? Math.round(totalDurationMs / validAnswers) : 0;

  const difficultiesUsed = Array.from(new Set(mainItems.map((i) => i.difficulty)));

  const categoryResults: CategoryAssessmentSummary[] = COGNITIVE_CATEGORIES.map((cat) => {
    const catItems = mainItems.filter((i) => i.category === cat);
    const catValid = catItems.filter((i) => i.validity === 'VALID');
    const catCorrect = catValid.filter((i) => i.isCorrect).length;
    const catWrong = catValid.length - catCorrect;
    const catSkipped = catItems.filter((i) => i.validity === 'SKIPPED').length;
    const catInvalid = catItems.filter((i) => i.validity === 'INVALID').length;
    const catAcc = catValid.length > 0 ? Math.round((catCorrect / catValid.length) * 100) : null;

    const historicalValid = params.historicalValidByCategory?.[cat] ?? catValid.length;
    const sampleSufficient = historicalValid >= minSample;
    const diffUsed = catItems.length > 0 ? catItems[catItems.length - 1].difficulty : null;

    let statusMessage: string;
    if (catItems.length === 0) {
      statusMessage = sampleSufficient
        ? `Kategori ${cat} tidak diujikan pada sesi ini.`
        : `Data latihan kategori ${cat} masih perlu ditambah (${historicalValid}/${minSample} jawaban valid).`;
    } else if (!sampleSufficient) {
      statusMessage = `Data latihan kategori ${cat} masih perlu ditambah (${historicalValid}/${minSample} jawaban valid) sebelum menyimpulkan tren.`;
    } else {
      statusMessage = `Akurasi sesi pada kategori ${cat}: ${catAcc ?? 0}%.`;
    }

    return {
      category: cat,
      totalQuestions: catItems.length,
      validAnswered: catValid.length,
      correctCount: catCorrect,
      wrongCount: catWrong,
      skippedCount: catSkipped,
      invalidCount: catInvalid,
      accuracyPct: catAcc,
      historicalValidSampleCount: historicalValid,
      minRequiredSample: minSample,
      sampleSufficient,
      difficultyUsed: diffUsed,
      statusMessage,
    };
  });

  let feedbackSummary: string;
  if (validAnswers === 0) {
    feedbackSummary = 'Belum ada jawaban valid yang tercatat pada sesi latihan ini.';
  } else {
    feedbackSummary = `Jawaban benar Anda mencapai ${accuracyPct}% (${correctAnswers} dari ${validAnswers} soal terjawab valid) pada sesi latihan ini.`;
  }

  const insufficientCats = categoryResults
    .filter((c) => c.totalQuestions > 0 && !c.sampleSufficient)
    .map((c) => c.category);
  const lowestSufficientCat = categoryResults
    .filter((c) => c.sampleSufficient && c.accuracyPct !== null)
    .sort((a, b) => (a.accuracyPct ?? 100) - (b.accuracyPct ?? 100))[0];

  let nextRecommendation: string;
  if (validAnswers === 0) {
    nextRecommendation = 'Ulangi sesi latihan ini dan jawab seluruh soal untuk melihat evaluasi latihan.';
  } else if (lowestSufficientCat && (lowestSufficientCat.accuracyPct ?? 100) < 75) {
    nextRecommendation = `Latihan berikutnya dapat difokuskan pada penguatan kategori ${lowestSufficientCat.category} sambil menyesuaikan tingkat kesulitan.`;
  } else if (insufficientCats.length > 0) {
    nextRecommendation = `Lanjutkan latihan berikutnya untuk menambah sampel data pada kategori ${insufficientCats.slice(0, 2).join(' & ')}.`;
  } else {
    nextRecommendation = 'Performa latihan konsisten. Lanjutkan ke sesi berikutnya; tingkat kesulitan soal akan menyesuaikan secara bertahap.';
  }

  return {
    totalQuestions,
    answeredQuestions,
    validAnswers,
    correctAnswers,
    wrongAnswers,
    skippedAnswers,
    invalidAnswers,
    accuracyPct,
    totalDurationMs,
    averageDurationMs,
    difficultiesUsed,
    categoryResults,
    feedbackSummary,
    nextRecommendation,
  };
}
