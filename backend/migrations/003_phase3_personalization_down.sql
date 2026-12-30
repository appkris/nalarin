-- Migration 003 (DOWN) — Phase 3 Rollback
DELETE FROM schema_migrations WHERE version = '003_phase3_personalization';
