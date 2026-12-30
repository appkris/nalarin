import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn, ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import mysql, { Pool } from 'mysql2/promise';
import {
  runMySqlPhase1MigrationDown,
  runMySqlPhase1MigrationUp,
  runMySqlPhase2MigrationDown,
  runMySqlPhase2MigrationUp,
} from '../db/mysql-client';
import { MySqlPhase1Repository } from '../db/mysql-phase1-repository';

const XAMPP_MYSQLD = 'C:\\xampp\\mysql\\bin\\mysqld.exe';
const XAMPP_INSTALL_DB = 'C:\\xampp\\mysql\\bin\\mysql_install_db.exe';

async function waitForMySqlReady(port: number, timeoutMs = 15000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const conn = await mysql.createConnection({
        host: '127.0.0.1',
        port,
        user: 'root',
        password: '',
      });
      await conn.query('SELECT 1');
      await conn.end();
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 300));
    }
  }
  throw new Error(`MySQL test daemon pada port ${port} tidak siap dalam ${timeoutMs}ms.`);
}

test('Live MySQL/MariaDB Migration UP, Seed, ACID Transaction, EXP Idempotency & Rollback DOWN', async (t) => {
  const envHost = process.env.MYSQL_HOST?.trim();
  const hasLocalXampp = process.platform === 'win32' && fs.existsSync(XAMPP_MYSQLD) && fs.existsSync(XAMPP_INSTALL_DB);

  if (!envHost && !hasLocalXampp) {
    t.skip('Melewati live MySQL test karena MYSQL_HOST tidak diset dan binary MySQL lokal tidak ditemukan.');
    return;
  }

  let daemon: ChildProcess | null = null;
  let tempDataDir: string | null = null;
  let pool: Pool | null = null;
  const testPort = envHost ? Number(process.env.MYSQL_PORT || 3306) : 33089;
  const testDbName = 'appvkotest_phase1_test';

  try {
    if (!envHost && hasLocalXampp) {
      tempDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'appvkotest-mysql-p1-'));
      execFileSync(XAMPP_INSTALL_DB, [`--datadir=${tempDataDir}`], { stdio: 'ignore' });
      daemon = spawn(
        XAMPP_MYSQLD,
        [
          `--datadir=${tempDataDir}`,
          `--port=${testPort}`,
          '--bind-address=127.0.0.1',
          '--skip-grant-tables',
          '--console',
        ],
        { stdio: 'ignore' },
      );
      await waitForMySqlReady(testPort);
    }

    const adminConn = await mysql.createConnection({
      host: envHost || '127.0.0.1',
      port: testPort,
      user: process.env.MYSQL_USER || 'root',
      password: process.env.MYSQL_PASSWORD || '',
    });
    await adminConn.query(
      `CREATE DATABASE IF NOT EXISTS \`${testDbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
    await adminConn.end();

    pool = mysql.createPool({
      host: envHost || '127.0.0.1',
      port: testPort,
      user: process.env.MYSQL_USER || 'root',
      password: process.env.MYSQL_PASSWORD || '',
      database: testDbName,
      connectionLimit: 4,
    });

    // 1. Jalankan Migration UP pertama kali
    const up1 = await runMySqlPhase1MigrationUp(pool);
    assert.equal(up1.seededTiers, 5);
    assert.equal(up1.seededLevels, 55);
    assert.equal(up1.seededCategories, 8); // 7 kategori utama + 1 PROJECTIVE (is_main_path = 0)

    // 2. Jalankan Migration UP kedua kali untuk memverifikasi idempotensi penuh
    const up2 = await runMySqlPhase1MigrationUp(pool);
    assert.equal(up2.seededLevels, 55);

    // Migration 002 (Phase 2): kolom lifecycle + tabel event, dua kali untuk memverifikasi idempotensi
    const p2a = await runMySqlPhase2MigrationUp(pool);
    assert.equal(p2a.addedColumns, 5);
    const p2b = await runMySqlPhase2MigrationUp(pool);
    assert.equal(p2b.addedColumns, 0);
    const [statusCol] = await pool.query(
      "SELECT COUNT(*) AS c FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'curriculum_sessions' AND COLUMN_NAME = 'status'",
    );
    assert.equal(Number((statusCol as any)[0].c), 1);

    const repo = new MySqlPhase1Repository(pool);
    const tiers = await repo.getTiers();
    assert.equal(tiers.length, 5);
    assert.equal(tiers[0].name, 'Foundation');
    assert.equal(tiers[4].name, 'Professional');

    // 3. Uji Transaksi MySQL: User baru mulai Level 1 -> Selesaikan Level 1 (10 jawaban benar NUMERICAL)
    //    Verifikasi: Level naik 1 -> 2, Adaptive Difficulty NUMERICAL naik D1 -> D2, EXP tercatat & retry idempoten!
    const initProg = await repo.ensureUserAndMainProgress('mysql-user-1');
    assert.equal(initProg.highestUnlockedLevel, 1);

    const lv1Cfg = await repo.getLevelConfig(1);
    assert.ok(lv1Cfg);
    const sampleCount = Math.max(10, lv1Cfg.questionCount);
    const answers = Array.from({ length: sampleCount }, (_, i) => ({
      questionId: `mq-${i}`,
      category: 'NUMERICAL',
      difficulty: 'D1' as const,
      promptText: `Deret uji #${i}`,
      userAnswer: '10',
      correctAnswer: '10',
      isCorrect: true,
      validity: 'VALID' as const,
      responseTimeMs: 1100,
    }));

    const tx1 = await repo.recordLevelAttemptTransaction({
      sessionId: 'mysql-sess-1',
      userId: 'mysql-user-1',
      levelId: 1,
      answers,
    });

    assert.equal(tx1.levelProgression.passed, true);
    assert.equal(tx1.levelProgression.newHighestUnlockedLevel, 2);
    assert.equal(tx1.adaptiveEvaluations[0].previousDifficulty, 'D1');
    assert.equal(tx1.adaptiveEvaluations[0].newDifficulty, 'D2');
    assert.ok(tx1.gainedExp > 0);

    // Retry session yang sama tidak boleh menggandakan EXP di MySQL `exp_events`
    const txRetry = await repo.recordLevelAttemptTransaction({
      sessionId: 'mysql-sess-1',
      userId: 'mysql-user-1',
      levelId: 1,
      answers,
    });
    assert.equal(txRetry.totalExp, tx1.totalExp);

    // 4. Uji Rollback Migration DOWN: tabel Phase 1 terhapus, sedangkan tabel baseline (`users`, `exp_events`) tetap aman!
    await runMySqlPhase2MigrationDown(pool);
    await runMySqlPhase1MigrationDown(pool);
    const [remUsers] = await pool.query('SELECT COUNT(*) AS cnt FROM users');
    const [remExp] = await pool.query('SELECT COUNT(*) AS cnt FROM exp_events');
    assert.equal(Number((remUsers as any)[0].cnt), 1);
    assert.ok(Number((remExp as any)[0].cnt) >= 1);
  } finally {
    if (pool) {
      await pool.end().catch(() => {});
    }
    if (daemon && !daemon.killed) {
      daemon.kill();
      await new Promise((r) => setTimeout(r, 800));
    }
    if (tempDataDir && fs.existsSync(tempDataDir)) {
      try {
        fs.rmSync(tempDataDir, { recursive: true, force: true });
      } catch {
        // ignore Windows file lock cleanup delay
      }
    }
  }
});
