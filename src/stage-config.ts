export const STAGE_ORDER = ['SD', 'SMP', 'SMA', 'KULIAH', 'KERJA'] as const;
export type Stage = (typeof STAGE_ORDER)[number];

export interface StageConfig {
  label: string;
  sub: string;
  grades: number[];
  startLevelByGrade: Record<number, number> | number;
  tiers: [string, string, string, string];
  tierIcons: [string, string, string, string] | null;
  voice: 'ceria' | 'santai' | 'tegas' | 'tenang' | 'formal';
  ttsDefaultOn: (grade?: number) => boolean;
  celebration: 'besar' | 'sedang' | 'ringan';
}

export const STAGE_CONFIG: Record<Stage, StageConfig> = {
  SD: {
    label: 'SD',
    sub: 'Kelas 1–6',
    grades: [1, 2, 3, 4, 5, 6],
    startLevelByGrade: { 1: 0, 2: 0, 3: 1, 4: 1, 5: 2, 6: 2 },
    tiers: ['Pemula Ceria', 'Penjelajah Cerdas', 'Juara Logika', 'Bintang Jenius'],
    tierIcons: ['🌱', '🧭', '🏆', '⭐'],
    voice: 'ceria',
    ttsDefaultOn: (grade?: number) => grade === 1 || grade === 2,
    celebration: 'besar',
  },
  SMP: {
    label: 'SMP',
    sub: 'Kelas 7–9',
    grades: [7, 8, 9],
    startLevelByGrade: { 7: 2, 8: 3, 9: 3 },
    tiers: ['Pemula', 'Penjelajah', 'Analis', 'Bintang Logika'],
    tierIcons: ['🌱', '🧭', '🏆', '⭐'],
    voice: 'santai',
    ttsDefaultOn: () => false,
    celebration: 'sedang',
  },
  SMA: {
    label: 'SMA',
    sub: 'Kelas 10–12',
    grades: [10, 11, 12],
    startLevelByGrade: { 10: 3, 11: 4, 12: 4 },
    tiers: ['Pemula', 'Penjelajah', 'Stratege', 'Mastermind'],
    tierIcons: null,
    voice: 'tegas',
    ttsDefaultOn: () => false,
    celebration: 'ringan',
  },
  KULIAH: {
    label: 'Kuliah',
    sub: 'Mahasiswa',
    grades: [],
    startLevelByGrade: 4,
    tiers: ['Dasar', 'Menengah', 'Mahir', 'Ahli'],
    tierIcons: null,
    voice: 'tenang',
    ttsDefaultOn: () => false,
    celebration: 'ringan',
  },
  KERJA: {
    label: 'Kerja',
    sub: 'Profesional',
    grades: [],
    startLevelByGrade: 4,
    tiers: ['Dasar', 'Terampil', 'Mahir', 'Ahli'],
    tierIcons: null,
    voice: 'formal',
    ttsDefaultOn: () => false,
    celebration: 'ringan',
  },
};

export function suggestStageByAge(age: number): Stage {
  if (age <= 12) return 'SD';
  if (age <= 15) return 'SMP';
  if (age <= 18) return 'SMA';
  if (age <= 23) return 'KULIAH';
  return 'KERJA';
}

export function getDefaultStartLevel(stage: Stage, grade?: number | null): number {
  const cfg = STAGE_CONFIG[stage];
  if (typeof cfg.startLevelByGrade === 'number') {
    return cfg.startLevelByGrade;
  }
  if (grade && cfg.startLevelByGrade[grade] !== undefined) {
    return cfg.startLevelByGrade[grade];
  }
  const firstGrade = cfg.grades[0];
  return firstGrade ? cfg.startLevelByGrade[firstGrade] : 0;
}

export function getTierLabel(stage: Stage, tierIndex: number): string {
  const cfg = STAGE_CONFIG[stage];
  const idx = Math.max(0, Math.min(3, tierIndex));
  return cfg.tiers[idx];
}

export function compareStages(fromStage: Stage | null, toStage: Stage): 'FORWARD' | 'BACKWARD' | 'SAME_LEVEL' {
  if (!fromStage || fromStage === toStage) return 'SAME_LEVEL';
  return STAGE_ORDER.indexOf(toStage) > STAGE_ORDER.indexOf(fromStage) ? 'FORWARD' : 'BACKWARD';
}
