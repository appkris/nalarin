import mysql from 'mysql2/promise';
import {
  closeMySqlPool,
  getMySqlConfigFromEnv,
  getOrCreateMySqlPool,
  runMySqlPhase1MigrationDown,
  runMySqlPhase1MigrationUp,
  runMySqlPhase2MigrationDown,
  runMySqlPhase2MigrationUp,
} from './mysql-client';

async function main() {
  const direction = process.argv[2] === 'down' ? 'down' : 'up';
  const cfg = getMySqlConfigFromEnv();
  if (!cfg) {
    console.error(
      'Konfigurasi MySQL belum ditemukan. Set MYSQL_HOST, MYSQL_PORT, MYSQL_USER, MYSQL_PASSWORD, dan MYSQL_DATABASE.',
    );
    process.exit(1);
  }

  const bootstrapConn = await mysql.createConnection({
    host: cfg.host,
    port: cfg.port,
    user: cfg.user,
    password: cfg.password,
  });
  await bootstrapConn.query(
    `CREATE DATABASE IF NOT EXISTS \`${cfg.database.replace(/`/g, '')}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
  );
  await bootstrapConn.end();

  const pool = getOrCreateMySqlPool(cfg);
  try {
    if (direction === 'down') {
      const p2 = await runMySqlPhase2MigrationDown(pool);
      const p1 = await runMySqlPhase1MigrationDown(pool);
      console.log(`[MySQL Rollback OK] Phase2=${p2.droppedStatements} | Phase1=${p1.droppedStatements}`);
    } else {
      const p1 = await runMySqlPhase1MigrationUp(pool);
      const p2 = await runMySqlPhase2MigrationUp(pool);
      console.log(
        `[MySQL Migration OK] Server=${p1.serverVersion} | P1Statements=${p1.appliedStatements} | P2Statements=${p2.appliedStatements} (+${p2.addedColumns} cols) | Tiers=${p1.seededTiers} | Levels=${p1.seededLevels}`,
      );
    }
  } finally {
    await closeMySqlPool();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error('[MySQL Migration Failed]', err);
    process.exit(1);
  });
}
