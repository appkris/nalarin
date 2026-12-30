import { db } from '../store';

export interface AchievementDefinition {
  code: string;
  title: string;
  description: string;
}

export const ACHIEVEMENT_CATALOG: readonly AchievementDefinition[] = [
  { code: 'FIRST_SESSION', title: 'Langkah Pertama', description: 'Menyelesaikan sesi latihan kognitif pertama.' },
  { code: 'FIRST_LEVEL_PASSED', title: 'Penakluk Fondasi', description: 'Lulus Level 1 pada jalur utama.' },
  { code: 'FIVE_SESSIONS', title: 'Konsisten Berlatih', description: 'Menyelesaikan 5 sesi latihan.' },
  { code: 'ACCURACY_90', title: 'Presisi Tinggi', description: 'Mencapai akurasi >= 90% dalam satu sesi.' },
  { code: 'BOSS_SLAYER', title: 'Juara Evaluasi Tier', description: 'Lulus Boss Exam di akhir Tier.' },
];

export function migratePhase5Schema(targetDb: any = db): void {
  targetDb.exec(`
    CREATE TABLE IF NOT EXISTS user_achievements (
      user_id TEXT NOT NULL,
      achievement_code TEXT NOT NULL,
      title TEXT NOT NULL,
      unlocked_at TEXT NOT NULL,
      PRIMARY KEY (user_id, achievement_code)
    );
  `);
  targetDb
    .prepare(`INSERT OR IGNORE INTO schema_migrations (version, description) VALUES (?, ?)`)
    .run('005_phase5_gamification', 'Phase 5: User Achievements & Boss Exam Milestones');
}

migratePhase5Schema(db);

export function evaluateAndGetAchievements(userId: string) {
  const sessionsCount = (
    db
      .prepare('SELECT COUNT(*) AS c FROM curriculum_sessions WHERE user_id = ? AND submitted_at IS NOT NULL')
      .get(userId) as { c: number }
  ).c;

  const passedLevels = db
    .prepare('SELECT DISTINCT level_id FROM level_completion_records WHERE user_id = ? AND passed = 1')
    .all(userId) as Array<{ level_id: number }>;
  const passedSet = new Set(passedLevels.map((r) => r.level_id));

  const highAccCount = (
    db
      .prepare('SELECT COUNT(*) AS c FROM level_completion_records WHERE user_id = ? AND accuracy_pct >= 90')
      .get(userId) as { c: number }
  ).c;

  const unlockedChecks: Record<string, boolean> = {
    FIRST_SESSION: sessionsCount >= 1,
    FIRST_LEVEL_PASSED: passedSet.has(1),
    FIVE_SESSIONS: sessionsCount >= 5,
    ACCURACY_90: highAccCount >= 1,
    BOSS_SLAYER: [10, 20, 30, 42, 55].some((b) => passedSet.has(b)),
  };

  const now = new Date().toISOString();
  const ins = db.prepare(
    `INSERT OR IGNORE INTO user_achievements (user_id, achievement_code, title, unlocked_at) VALUES (?, ?, ?, ?)`,
  );
  for (const def of ACHIEVEMENT_CATALOG) {
    if (unlockedChecks[def.code]) {
      ins.run(userId, def.code, def.title, now);
    }
  }

  const rows = db
    .prepare('SELECT achievement_code AS code, unlocked_at AS unlockedAt FROM user_achievements WHERE user_id = ?')
    .all(userId) as Array<{ code: string; unlockedAt: string }>;
  const unlockedMap = new Map(rows.map((r) => [r.code, r.unlockedAt]));

  return ACHIEVEMENT_CATALOG.map((def) => ({
    code: def.code,
    title: def.title,
    description: def.description,
    unlocked: unlockedMap.has(def.code),
    unlockedAt: unlockedMap.get(def.code) ?? null,
  }));
}
