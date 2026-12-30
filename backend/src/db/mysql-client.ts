import fs from 'fs';
import path from 'path';
import mysql, { Pool, PoolConnection } from 'mysql2/promise';
import { DEFAULT_ADAPTIVE_CONFIG } from '../domain/adaptive-engine';
import {
  DEFAULT_CATEGORY_DEFINITIONS,
  DIFFICULTY_DEFINITIONS,
  DIFFICULTY_LEVELS,
} from '../domain/model';
import { DEFAULT_55_LEVELS, FIVE_TIER_DEFINITIONS } from '../domain/tier-config';

export interface MySqlConnectionConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
}

export function getMySqlConfigFromEnv(): MySqlConnectionConfig | null {
  const host = process.env.MYSQL_HOST?.trim();
  const database = process.env.MYSQL_DATABASE?.trim();
  if (!host || !database) {
    return null;
  }
  return {
    host,
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER?.trim() || 'root',
    password: process.env.MYSQL_PASSWORD ?? '',
    database,
  };
}

let sharedPool: Pool | null = null;

export function getOrCreateMySqlPool(cfg?: MySqlConnectionConfig): Pool {
  if (sharedPool) return sharedPool;
  const resolved = cfg ?? getMySqlConfigFromEnv();
  if (!resolved) {
    throw new Error('Konfigurasi MySQL belum diset di environment (MYSQL_HOST & MYSQL_DATABASE).');
  }
  sharedPool = mysql.createPool({
    host: resolved.host,
    port: resolved.port,
    user: resolved.user,
    password: resolved.password,
    database: resolved.database,
    waitForConnections: true,
    connectionLimit: 10,
    charset: 'utf8mb4',
    timezone: 'Z',
  });
  return sharedPool;
}

export async function closeMySqlPool(): Promise<void> {
  if (sharedPool) {
    await sharedPool.end();
    sharedPool = null;
  }
}

export function splitSqlStatements(sqlContent: string): string[] {
  const withoutComments = sqlContent
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n');

  return withoutComments
    .split(';')
    .map((stmt) => stmt.trim())
    .filter((stmt) => stmt.length > 0);
}

export const PHASE1_MIGRATION_VERSION = '001_phase1_domain_and_adaptive';

export async function runMySqlPhase1MigrationUp(pool: Pool): Promise<{
  serverVersion: string;
  appliedStatements: number;
  seededCategories: number;
  seededTiers: number;
  seededLevels: number;
}> {
  const sqlPath = path.join(__dirname, '../../migrations/001_phase1_mysql_up.sql');
  const rawSql = fs.readFileSync(sqlPath, 'utf8');
  const statements = splitSqlStatements(rawSql);

  const conn: PoolConnection = await pool.getConnection();
  try {
    const [verRows] = await conn.query('SELECT VERSION() AS ver');
    const serverVersion = String((verRows as Array<{ ver: string }>)[0]?.ver || 'unknown');

    for (const stmt of statements) {
      await conn.query(stmt);
    }

    await conn.beginTransaction();
    try {
      // 1. Seed Difficulty D1-D4 (idempotent)
      for (const code of DIFFICULTY_LEVELS) {
        const d = DIFFICULTY_DEFINITIONS[code];
        await conn.execute(
          `INSERT INTO difficulty_levels (code, rank_order, label, description)
           VALUES (?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE label = VALUES(label), description = VALUES(description)`,
          [d.code, d.rank, d.label, d.description],
        );
      }

      // 2. Seed 7 Main Cognitive Categories + PROJECTIVE flag non-main (idempotent)
      for (const cat of DEFAULT_CATEGORY_DEFINITIONS) {
        await conn.execute(
          `INSERT INTO cognitive_categories (code, name, description, is_main_path, is_active, display_order)
           VALUES (?, ?, ?, ?, 1, ?)
           ON DUPLICATE KEY UPDATE
             name = VALUES(name),
             description = VALUES(description),
             is_main_path = VALUES(is_main_path),
             display_order = VALUES(display_order)`,
          [cat.code, cat.name, cat.description, cat.isMainPath ? 1 : 0, cat.displayOrder],
        );
      }

      // 3. Seed 5 Tiers (idempotent)
      for (const t of FIVE_TIER_DEFINITIONS) {
        await conn.execute(
          `INSERT INTO tiers (tier_id, code, name, start_level, end_level, default_difficulty, description)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             name = VALUES(name),
             start_level = VALUES(start_level),
             end_level = VALUES(end_level),
             default_difficulty = VALUES(default_difficulty),
             description = VALUES(description)`,
          [t.tierId, t.code, t.name, t.startLevel, t.endLevel, t.defaultDifficulty, t.description],
        );
      }

      // 4. Seed 55 Levels (idempotent)
      for (const lv of DEFAULT_55_LEVELS) {
        await conn.execute(
          `INSERT INTO levels (
             level_id, tier_id, title, question_count, category_weights_json,
             min_pass_accuracy_pct, min_valid_answers, min_difficulty, max_difficulty,
             is_boss_level, time_limit_seconds, config_version
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             tier_id = VALUES(tier_id),
             title = VALUES(title),
             question_count = VALUES(question_count),
             category_weights_json = VALUES(category_weights_json),
             min_pass_accuracy_pct = VALUES(min_pass_accuracy_pct),
             min_valid_answers = VALUES(min_valid_answers),
             min_difficulty = VALUES(min_difficulty),
             max_difficulty = VALUES(max_difficulty),
             is_boss_level = VALUES(is_boss_level),
             time_limit_seconds = VALUES(time_limit_seconds),
             config_version = VALUES(config_version)`,
          [
            lv.levelId,
            lv.tierId,
            lv.title,
            lv.questionCount,
            JSON.stringify(lv.categoryWeights),
            lv.minPassAccuracyPct,
            lv.minValidAnswers,
            lv.minDifficulty,
            lv.maxDifficulty,
            lv.isBossLevel ? 1 : 0,
            lv.timeLimitSeconds,
            lv.configVersion,
          ],
        );
      }

      // 5. Seed Default Adaptive Configuration (idempotent)
      const ac = DEFAULT_ADAPTIVE_CONFIG;
      await conn.execute(
        `INSERT INTO adaptive_configurations (
           config_version, min_valid_answers, window_size, promote_threshold_pct,
           remedial_threshold_pct, max_step_per_eval, cooldown_answers, enable_remedial, is_active
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
         ON DUPLICATE KEY UPDATE
           min_valid_answers = VALUES(min_valid_answers),
           window_size = VALUES(window_size),
           promote_threshold_pct = VALUES(promote_threshold_pct),
           remedial_threshold_pct = VALUES(remedial_threshold_pct)`,
        [
          ac.configVersion,
          ac.minValidAnswers,
          ac.windowSize,
          ac.promoteThresholdPct,
          ac.remedialThresholdPct,
          ac.maxStepPerEvaluation,
          ac.cooldownAnswersAfterChange,
          ac.enableRemedialAction ? 1 : 0,
        ],
      );

      // 6. Record migration version
      await conn.execute(
        `INSERT INTO schema_migrations (version, description)
         VALUES (?, ?)
         ON DUPLICATE KEY UPDATE description = VALUES(description)`,
        [
          PHASE1_MIGRATION_VERSION,
          'Phase 1: 7 Cognitive Categories, 5 Tiers, 55 Levels, and Rule-Based Adaptive Engine D1-D4',
        ],
      );

      await conn.commit();
    } catch (seedErr) {
      await conn.rollback();
      throw seedErr;
    }

    return {
      serverVersion,
      appliedStatements: statements.length,
      seededCategories: DEFAULT_CATEGORY_DEFINITIONS.length,
      seededTiers: FIVE_TIER_DEFINITIONS.length,
      seededLevels: DEFAULT_55_LEVELS.length,
    };
  } finally {
    conn.release();
  }
}

export async function runMySqlPhase1MigrationDown(pool: Pool): Promise<{ droppedStatements: number }> {
  const sqlPath = path.join(__dirname, '../../migrations/001_phase1_mysql_down.sql');
  const rawSql = fs.readFileSync(sqlPath, 'utf8');
  const statements = splitSqlStatements(rawSql);

  const conn = await pool.getConnection();
  try {
    for (const stmt of statements) {
      await conn.query(stmt);
    }
    return { droppedStatements: statements.length };
  } finally {
    conn.release();
  }
}

export const PHASE2_MIGRATION_VERSION = '002_phase2_learning_engine';

async function ensureMySqlColumn(
  conn: PoolConnection,
  tableName: string,
  columnName: string,
  columnDefSql: string,
): Promise<boolean> {
  const [rows] = await conn.execute(
    `SELECT COUNT(*) AS cnt
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [tableName, columnName],
  );
  const exists = Number((rows as Array<{ cnt: number }>)[0]?.cnt || 0) > 0;
  if (!exists) {
    await conn.query(`ALTER TABLE \`${tableName}\` ADD COLUMN \`${columnName}\` ${columnDefSql}`);
    return true;
  }
  return false;
}

export async function runMySqlPhase2MigrationUp(pool: Pool): Promise<{
  appliedStatements: number;
  addedColumns: number;
}> {
  const sqlPath = path.join(__dirname, '../../migrations/002_phase2_learning_engine_up.sql');
  const rawSql = fs.readFileSync(sqlPath, 'utf8');
  const statements = splitSqlStatements(rawSql);

  const conn = await pool.getConnection();
  try {
    for (const stmt of statements) {
      await conn.query(stmt);
    }

    let addedColumns = 0;
    if (await ensureMySqlColumn(conn, 'curriculum_sessions', 'status', "VARCHAR(24) NOT NULL DEFAULT 'CREATED'")) {
      addedColumns++;
    }
    if (await ensureMySqlColumn(conn, 'curriculum_sessions', 'config_version', "VARCHAR(32) NOT NULL DEFAULT 'tier-cfg-v1.0'")) {
      addedColumns++;
    }
    if (await ensureMySqlColumn(conn, 'curriculum_sessions', 'updated_at', 'VARCHAR(40) NULL')) {
      addedColumns++;
    }
    if (await ensureMySqlColumn(conn, 'curriculum_answers', 'answer_id', 'VARCHAR(64) NULL')) {
      addedColumns++;
    }
    if (await ensureMySqlColumn(conn, 'curriculum_answers', 'question_version', "VARCHAR(32) NOT NULL DEFAULT 'qgen-v1.0'")) {
      addedColumns++;
    }

    await conn.execute(
      `INSERT INTO schema_migrations (version, description)
       VALUES (?, ?)
       ON DUPLICATE KEY UPDATE description = VALUES(description)`,
      [
        PHASE2_MIGRATION_VERSION,
        'Phase 2: Session Lifecycle Status, Incremental Answer Persistence, Assessment Engine & Session Events',
      ],
    );

    return { appliedStatements: statements.length, addedColumns };
  } finally {
    conn.release();
  }
}

export async function runMySqlPhase2MigrationDown(pool: Pool): Promise<{ droppedStatements: number }> {
  const sqlPath = path.join(__dirname, '../../migrations/002_phase2_learning_engine_down.sql');
  const rawSql = fs.readFileSync(sqlPath, 'utf8');
  const statements = splitSqlStatements(rawSql);

  const conn = await pool.getConnection();
  try {
    for (const stmt of statements) {
      await conn.query(stmt);
    }
    return { droppedStatements: statements.length };
  } finally {
    conn.release();
  }
}
