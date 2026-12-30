-- Migration 003 (UP) — Phase 3 Adaptive Learning & Personalization
-- Menambahkan konfigurasi kebijakan remedial & bobot sequencing ber-versi secara backward-compatible.
INSERT INTO schema_migrations (version, description)
VALUES ('003_phase3_personalization', 'Phase 3: Personalized Analytics, Sequencing & Remedial Policy Config')
ON DUPLICATE KEY UPDATE description = VALUES(description);
