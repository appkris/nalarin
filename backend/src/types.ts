import { Stage } from './stage-config';

export type TestCategory = 'COGNITIVE' | 'ACCURACY' | 'PROJECTIVE' | 'SITUATIONAL';

export type QuestionType = 'MULTIPLE_CHOICE' | 'TIMED_SYMBOL' | 'DRAWING_PROMPT' | 'SCENARIO';

export type SessionPurpose = 'LEVEL' | 'PLACEMENT';

export interface Question {
  id: string;
  stage: Stage;
  category: TestCategory;
  level: number; // 0 to 10
  type: QuestionType;
  promptText: string;
  imageUrl?: string;
  options?: string[];
  correctAnswer?: string;
  explanation?: string;
  timeLimitSeconds?: number;
}

export interface ProfileSummary {
  totalExp: number;
  profileLevel: number;
  tierIndex: number;
  tier: string;
  tierIcon: string | null;
  expInLevel: number;
  nextLevelExp: number;
  streakDays?: number;
}

export interface UserProgress {
  userId: string;
  stage: Stage;
  levels: Record<TestCategory, number>; // 0..10 unlocked level per category
  levelStars: Record<TestCategory, Record<number, number>>; // level -> 1..3 stars
  profile: ProfileSummary;
}

export interface SubmitAnswer {
  questionId: string;
  answer: string;
  responseTimeMs?: number;
}

export interface ReviewItem {
  questionId: string;
  promptText: string;
  userAnswer: string;
  correctAnswer: string | null;
  isCorrect: boolean;
  responseTimeMs: number | null;
  explanation?: string | null;
}

export interface SessionInsight {
  title: string;
  summary: string;
  suggestion: string;
}

export interface SubmitResult {
  category: TestCategory;
  level: number;
  score: number; // 0..100
  passed: boolean;
  unlockedLevel: number;
  stars: number;
  gainedExp: number;
  profileLevel: number;
  tierIndex: number;
  tier: string;
  leveledUpProfile: boolean;
  tierChanged: boolean;
  previousTier: string;
  feedback: string;
  recommendedStartLevel?: number;
  reviewItems?: ReviewItem[];
  insight?: SessionInsight;
}
