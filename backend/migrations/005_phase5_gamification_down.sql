-- Migration 005 (DOWN) — Phase 5 Rollback
DROP TABLE IF EXISTS user_achievements;
DELETE FROM schema_migrations WHERE version = '005_phase5_gamification';
