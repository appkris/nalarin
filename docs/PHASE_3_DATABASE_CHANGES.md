# PHASE 3 DATABASE CHANGES

**Tanggal:** 12 Desember 2026  
**Strategi:** Memanfaatkan tabel `curriculum_sessions`, `curriculum_answers`, `user_skill_stats`, dan `adaptive_evaluation_logs` yang sudah ada untuk menghitung analitik & tren secara langsung tanpa menyimpan data turunan yang redundan.

## Perubahan Skema (Migration `003_phase3_personalization`)
1. **`adaptive_configurations` (Incremental Columns):**
   * `remedial_policy_json` (`TEXT NULL`) — Kebijakan remedial ber-versi (misal `triggerBelowPct`, `questionCount`, `cooldownHours`).
   * `sequencing_weights_json` (`TEXT NULL`) — Bobot prioritas sequencing kategori ber-versi.
2. **`curriculum_sessions.mode`:** Mendukung nilai `'REMEDIAL'` selain `'MAIN_LEVEL'` dan `'CATEGORY_PRACTICE'` (tanpa perubahan DDL karena bertipe `VARCHAR(24)`/`TEXT`).
3. **Rollback (`003_phase3_personalization_down.sql`):** Menghapus entri `003_phase3_personalization` dari `schema_migrations` tanpa menghapus data historis pengguna.
