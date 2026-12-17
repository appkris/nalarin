# PHASE 1 IMPLEMENTATION REPORT
## Domain Model, 5-Tier (55 Level) Configuration & Rule-Based Adaptive Engine

**Tanggal Penyelesaian:** 11 Desember 2026  
**Prinsip Pelaksanaan:** *EVOLVE, DO NOT REWRITE*  
**Status Definition of Done (Section 14):** **17 / 17 Terpenuhi (SELESAI)**

---

## 1. Ringkasan Kondisi Repository Sebelum Implementasi

Sebelum perubahan kode Phase 1 dilakukan, repository diaudit secara menyeluruh dan kondisi baseline dicatat:
* **Runtime & Stack:** Node.js `v24.14.0` (kompatibel penuh dengan target CI Node `22.x`), TypeScript `5.7.2`, Express `4.21.2`, penyimpanan lokal in-process `node:sqlite` (mode WAL), serta aplikasi Android Kotlin `2.0.21` + Jetpack Compose.
* **Environment MySQL Lokal:** Terdeteksi server `10.4.32-MariaDB` (`C:\xampp\mysql\bin\mysqld.exe`). Pemeriksaan versi ini digunakan untuk memastikan sintaks SQL MySQL tidak memakai fitur eksklusif MySQL 8.0.16+ yang tidak kompatibel dengan MariaDB 10.4 (misal seluruh kolom JSON disimpan menggunakan `TEXT`/`LONGTEXT` tervalidasi aplikasi dan tabel menggunakan `ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`).
* **Baseline Automated Tests:** Dijalankan sebelum perubahan dengan hasil **`32 tests, 32 pass, 0 fail`** (`duration_ms: 3702.16ms`).
* **Komponen Kritis Existing:**
  * Ledger EXP (`exp.ts` & tabel `exp_events`) dengan constraint idempotency `UNIQUE (session_id, source)` dan batas harian `repeatDailyCap = 50`.
  * Generator soal deterministik berbasis PRNG seed (`generator.ts`) untuk 4 kategori awal (`COGNITIVE`, `ACCURACY`, `PROJECTIVE`, `SITUATIONAL`).
  * Admin Console (`public/admin.html`) dan CI/CD GitHub Actions ke Hostinger (`.github/workflows/ci-deploy.yml`).

---

## 2. Arsitektur Existing yang Dipertahankan

Sesuai keputusan final **ADR-004** dan prinsip *Evolve, Do Not Rewrite*:
1. **Framework & Bahasa:** Backend tetap menggunakan **Node.js + TypeScript + Express** dalam arsitektur *Modular Monolith* (tanpa migrasi ke Laravel/PHP dan tanpa microservices).
2. **EXP Ledger & Idempotency:** Modul [exp.ts](file:///d:/PROJECT%20WEB/appvkotest/backend/src/exp.ts) dan tabel `exp_events` dipertahankan **tanpa mengubah rumus maupun constraint uniknya**. Seluruh sesi kurikulum baru Phase 1 menyalurkan pemberian XP melalui `computeAward` dan `exp_events` yang sama.
3. **Backward Compatibility API & Data Lama:** Seluruh endpoint `/api/v1/*` lama, generator 220 kombinasi soal lama, serta seluruh kode, tabel, dan galeri `PROJECTIVE` tetap utuh dan lulus 100% regression test.
4. **Admin Console & CI/CD:** [admin.html](file:///d:/PROJECT%20WEB/appvkotest/backend/public/admin.html) dipertahankan dan diperluas dengan menu manajemen **5 Tier & Adaptive D1–D4**; workflow `.github/workflows/ci-deploy.yml` tidak diubah sehingga deployment Hostinger tetap stabil.

---

## 3. Domain Model yang Dibuat / Diperbarui

Domain model ditempatkan secara modular di `backend/src/domain/` (dan mirror 1:1 Kotlin di `android/app/src/main/java/com/appvkotest/domain/phase1/`), memisahkan secara tegas tiga mekanisme independen:
* **A. Level Progression (`UserMainPathProgress`, `LevelConfiguration`, `LevelCompletionDecision`):** Mengatur posisi pengguna pada jalur berurutan `1..55` dan syarat kelulusan per level.
* **B. Adaptive Difficulty (`DifficultyLevel`, `AdaptiveConfiguration`, `UserCategorySkillState`, `AdaptiveEvaluationRecord`):** Mengatur tingkat kesulitan soal `D1..D4` per kategori kemampuan secara terpisah dari posisi Level.
* **C. Reward System (`exp.ts`):** Memberikan XP sebagai penghargaan aktivitas latihan, bukan sebagai penentu kelulusan Level maupun ukuran kemampuan kognitif.

---

## 4. Daftar File Baru dan File yang Dimodifikasi

### File Baru
1. [backend/src/domain/model.ts](file:///d:/PROJECT%20WEB/appvkotest/backend/src/domain/model.ts) — Definisi tipe, entitas domain, 7 kategori kognitif, `PROJECTIVE` flag eksperimental, difficulty `D1–D4`, dan kontrak evaluasi.
2. [backend/src/domain/tier-config.ts](file:///d:/PROJECT%20WEB/appvkotest/backend/src/domain/tier-config.ts) — Konfigurasi terpusat 5 Tier & 55 Level, alokasi soal multi-kategori proporsional (`allocateQuestionsByCategory`), dan evaluator kelulusan level (`evaluateLevelCompletion`).
3. [backend/src/domain/adaptive-engine.ts](file:///d:/PROJECT%20WEB/appvkotest/backend/src/domain/adaptive-engine.ts) — Pure function Rule-Based Adaptive Engine (`evaluateAdaptiveDifficulty`) tanpa ketergantungan DB/HTTP.
4. [backend/src/domain/cognitive-generator.ts](file:///d:/PROJECT%20WEB/appvkotest/backend/src/domain/cognitive-generator.ts) — Generator soal deterministik untuk 7 kategori kognitif × 4 tingkat kesulitan (`D1–D4`) lengkap dengan pembahasan.
5. [backend/src/domain/phase1-service.ts](file:///d:/PROJECT%20WEB/appvkotest/backend/src/domain/phase1-service.ts) — Integrasi repository, transaksi sesi kurikulum, adaptive logging, level completion, dan EXP ledger existing.
6. [backend/migrations/001_phase1_mysql_up.sql](file:///d:/PROJECT%20WEB/appvkotest/backend/migrations/001_phase1_mysql_up.sql) — Skrip DDL MySQL/MariaDB incremental & backward-compatible (`UP`).
7. [backend/migrations/001_phase1_mysql_down.sql](file:///d:/PROJECT%20WEB/appvkotest/backend/migrations/001_phase1_mysql_down.sql) — Skrip rollback aman (`DOWN`) khusus tabel baru Phase 1.
8. [backend/src/db/mysql-client.ts](file:///d:/PROJECT%20WEB/appvkotest/backend/src/db/mysql-client.ts) — Connection pool MySQL (`mysql2/promise`) dan runner migrasi + idempotent seeder.
9. [backend/src/db/mysql-phase1-repository.ts](file:///d:/PROJECT%20WEB/appvkotest/backend/src/db/mysql-phase1-repository.ts) — Repository transaksional ACID MySQL InnoDB (`SELECT ... FOR UPDATE`, `ON DUPLICATE KEY UPDATE`, integrasi `exp_events`).
10. [backend/src/db/migrate-cli.ts](file:///d:/PROJECT%20WEB/appvkotest/backend/src/db/migrate-cli.ts) — CLI `npm run migrate:mysql` & `npm run migrate:mysql:rollback`.
11. [backend/src/tests/phase1-adaptive-engine.test.ts](file:///d:/PROJECT%20WEB/appvkotest/backend/src/tests/phase1-adaptive-engine.test.ts) — 12 unit test skenario Adaptive Engine.
12. [backend/src/tests/phase1-progression-and-migration.test.ts](file:///d:/PROJECT%20WEB/appvkotest/backend/src/tests/phase1-progression-and-migration.test.ts) — Test 5 Tier/55 Level, 7 skenario Progression, EXP idempotency, Admin config, dan DDL validation.
13. [backend/src/tests/phase1-mysql-live.test.ts](file:///d:/PROJECT%20WEB/appvkotest/backend/src/tests/phase1-mysql-live.test.ts) — Integration test langsung terhadap daemon MySQL/MariaDB nyata (`UP` → `Seed` → `ACID Transaction` → `Retry Dedup` → `Rollback DOWN`).
14. [android/app/src/main/java/com/appvkotest/domain/phase1/Phase1CognitiveDomain.kt](file:///d:/PROJECT%20WEB/appvkotest/android/app/src/main/java/com/appvkotest/domain/phase1/Phase1CognitiveDomain.kt) — Mirror domain model, 5 Tier/55 Level, dan Adaptive Engine murni di Kotlin Android.
15. [android/app/src/test/java/com/appvkotest/Phase1AdaptiveAndProgressionTest.kt](file:///d:/PROJECT%20WEB/appvkotest/android/app/src/test/java/com/appvkotest/Phase1AdaptiveAndProgressionTest.kt) — Unit test JUnit domain Phase 1 Android.

### File yang Dimodifikasi
1. [backend/src/index.ts](file:///d:/PROJECT%20WEB/appvkotest/backend/src/index.ts) — Menambahkan endpoint `/api/v1/curriculum/*` dan `/api/v1/admin/curriculum*`.
2. [backend/public/admin.html](file:///d:/PROJECT%20WEB/appvkotest/backend/public/admin.html) — Menambahkan menu **5 Tier & Adaptive D1–D4** untuk konfigurasi threshold live, inspeksi 55 Level, status 7 kategori vs `PROJECTIVE`, dan tabel audit log evaluasi adaptif.
3. [backend/package.json](file:///d:/PROJECT%20WEB/appvkotest/backend/package.json) & [backend/.env.example](file:///d:/PROJECT%20WEB/appvkotest/backend/.env.example) — Menambahkan driver `mysql2`, variabel koneksi MySQL, dan script migrasi.
4. [docs/05-api-contract.md](file:///d:/PROJECT%20WEB/appvkotest/docs/05-api-contract.md) & [backend/README.md](file:///d:/PROJECT%20WEB/appvkotest/backend/README.md) — Pembaruan kontrak API dan panduan migrasi/testing.

---

## 5. Perubahan Skema Database dan Migration (MySQL)

Skema dirancang kompatibel dengan **MySQL 5.7+ / 8.0+ dan MariaDB 10.4+** menggunakan `ENGINE=InnoDB` dan `utf8mb4`:
* **Tabel Baseline yang Dipertahankan:** `users`, `auth_tokens`, `exp_events` (`UNIQUE(session_id, source)`), `user_stage_state`, `stage_history`, `user_level_progress`, `test_sessions`, `session_answers`.
* **Tabel Domain Baru Phase 1:**
  1. `schema_migrations` — Pencatat versi migrasi yang telah diaplikasikan.
  2. `cognitive_categories` — Master kategori dengan kolom `is_main_path` (`1` untuk 7 kategori utama, `0` untuk `PROJECTIVE`).
  3. `difficulty_levels` — Master `D1`..`D4` dengan `UNIQUE(rank_order)`.
  4. `tiers` — Definisi 5 Tier (`tier_id` 1..5, rentang level, `default_difficulty` FK).
  5. `levels` — Konfigurasi data-driven 55 Level (`category_weights_json`, `min_pass_accuracy_pct`, `min_valid_answers`, `min_difficulty`, `max_difficulty`, `is_boss_level`, `config_version`).
  6. `adaptive_configurations` — Penyimpanan parameter threshold Adaptive Engine ber-versi (`config_version` PK, `is_active`).
  7. `user_main_progress` — Posisi pengguna pada jalur utama (`current_level` & `highest_unlocked_level` default `1`).
  8. `level_completion_records` — Rekor percobaan kelulusan level (`UNIQUE(session_id)`).
  9. `user_skill_stats` — State kesulitan adaptif per `(user_id, category)` beserta counter hysteresis `answers_since_last_change`.
  10. `adaptive_evaluation_logs` — Jejak audit lengkap setiap keputusan evaluasi D1–D4 (`UNIQUE(session_id, category)`).
  11. `curriculum_sessions` & `curriculum_answers` — Penyimpanan sesi latihan multi-kategori dan klasifikasi validitas jawaban (`VALID`, `SKIPPED`, `TIMEOUT`, `INVALID`).

---

## 6. Implementasi Konfigurasi 5 Tier dan 55 Level

Seluruh 55 Level dikonfigurasi secara terpusat dan di-seed secara idempotent ke tabel `tiers` dan `levels`:
* **Tier 1 — Foundation (`Level 1–10`):** Fokus fondasi pola & ketelitian, rentang `D1–D2`, 8 soal/level (Level 10 Boss Exam: 14 soal lintas 7 kategori, syarat lulus 75%).
* **Tier 2 — Exploration (`Level 11–20`):** Hubungan pola & klasifikasi, rentang `D1–D3`, 8 soal/level (Level 20 Boss Exam).
* **Tier 3 — Analytical (`Level 21–30`):** Penalaran numerik, verbal, spasial, & logis, rentang `D2–D3`, 10 soal/level (Level 30 Boss Exam).
* **Tier 4 — Strategic (`Level 31–42`):** Analisis multi-langkah & problem solving, rentang `D2–D4`, 10 soal/level (Level 42 Boss Exam).
* **Tier 5 — Professional (`Level 43–55`):** Kombinasi penalaran kompleks, rentang `D3–D4`, 12 soal/level (Level 55 Final Boss Exam).

**Aturan Sekuensial:** Pengguna baru otomatis diinisialisasi pada `Level 1`. Permintaan membuka `levelId > highestUnlockedLevel` ditolak dengan `403 LEVEL_LOCKED`. Konfigurasi tiap level dapat diperbarui melalui Admin API (`PATCH /api/v1/admin/curriculum/levels/:levelId`) tanpa mengubah kode.

---

## 7. Implementasi Tujuh Kategori Kognitif & Pemisahan `PROJECTIVE`

* **7 Kategori Resmi Jalur Utama (`is_main_path = 1`):** `NUMERICAL`, `LOGICAL`, `VERBAL`, `ABSTRACT`, `SPATIAL`, `CONCENTRATION`, dan `PROBLEM_SOLVING`.
* Distribusi soal per level dihitung secara dinamis menggunakan `allocateQuestionsByCategory(categoryWeights, questionCount)` sehingga mendukung kombinasi multi-kategori maupun penambahan kategori baru di masa depan.
* **Isolasi `PROJECTIVE` (`is_main_path = 0`):** Seluruh kode, endpoint, dan galeri gambar `PROJECTIVE` tetap berfungsi seperti semula, namun:
  1. Ditolak oleh validator jika coba dimasukkan ke `categoryWeights` jalur 55 Level (`400 PROJECTIVE_EXCLUDED_FROM_MAIN_PATH`).
  2. Diabaikan oleh `evaluateLevelCompletion` (`NON_COGNITIVE_EXCLUDED`).
  3. Diabaikan oleh `evaluateAdaptiveDifficulty` (`NON_MAIN_CATEGORY_IGNORED`).

---

## 8 & 9. Implementasi Adaptive Engine & Penjelasan Aturan Evaluasi `D1–D4`

Fungsi `evaluateAdaptiveDifficulty` di [adaptive-engine.ts](file:///d:/PROJECT%20WEB/appvkotest/backend/src/domain/adaptive-engine.ts) beroperasi secara murni dan deterministik:
1. **Filter Sampel Valid & Isolasi Kategori:** Hanya mengambil jawaban dengan `category === targetCategory` dan `validity === 'VALID'` (jawaban `INVALID`, `SKIPPED`, dan `TIMEOUT` tidak mencemari window akurasi adaptif).
2. **Window & Minimum Sample:** Mengambil `windowSize` (default `10`) jawaban valid terbaru. Jika jumlah jawaban valid `< minValidAnswers` (default `10`), mengembalikan `INSUFFICIENT_SAMPLE` dan mempertahankan difficulty.
3. **Cooldown / Hysteresis & Anti-Duplicate:** Jika `lastEvaluatedSampleCount === totalValidAllTime` (evaluasi berulang tanpa sampel baru) atau `answersSinceLastChange < cooldownAnswersAfterChange` (default `5` jawaban valid pasca-perubahan), mengembalikan `COOLDOWN_ACTIVE`.
4. **Aturan Transisi Maksimal 1 Tingkat:**
   * `accuracyPct >= promoteThresholdPct` (default `90%`): Naik `+1` tingkat (`PROMOTE_DIFFICULTY`), atau `AT_MAX_DIFFICULTY` jika sudah di `D4`.
   * `remedialThresholdPct <= accuracyPct < promoteThresholdPct` (default `70%–89.99%`): Pertahankan difficulty (`RETAIN_DIFFICULTY`).
   * `accuracyPct < remedialThresholdPct` (default `< 70%`): Turun `-1` tingkat dengan flag `remedialRecommended = true` (`DEMOTE_FOR_REMEDIAL`), atau `AT_MIN_DIFFICULTY_REMEDIAL` jika sudah di `D1`.
5. **Auditability:** Setiap evaluasi menghasilkan objek lengkap (`userId`, `levelId`, `category`, `previousDifficulty`, `newDifficulty`, `totalValidAnswers`, `correctAnswers`, `accuracyPct`, `evaluatedAt`, `configVersion`, `decisionCode`, `reason`) yang disimpan ke `adaptive_evaluation_logs`.

---

## 10. Integrasi dengan EXP Ledger dan Question Generator

* **Question Generator:** [cognitive-generator.ts](file:///d:/PROJECT%20WEB/appvkotest/backend/src/domain/cognitive-generator.ts) mendukung penuh 28 matriks `(7 Kategori × D1..D4)` dengan `seed` deterministik, opsi teracak unik, estimasi waktu, dan `explanation`. Generator lama [generator.ts](file:///d:/PROJECT%20WEB/appvkotest/backend/src/generator.ts) tetap utuh untuk endpoint legacy.
* **EXP Ledger:** Saat `submitCurriculumSession` dijalankan, penilaian jawaban, evaluasi Adaptive Engine, pembaruan Level Progression, dan pencatatan `exp_events` (`computeAward`) dieksekusi dalam **satu transaksi database**. Constraint `UNIQUE (session_id, source)` dan pengecekan `submitted_at` memastikan pengiriman ulang request (*retry*) tidak pernah menggandakan XP.

---

## 11 & 12. Hasil Automated Tests (Sebelum & Sesudah) dan Hasil Migration Test

| Tahap Pengujian | Total Test | Lulus | Gagal | Rincian |
| :--- | :---: | :---: | :---: | :--- |
| **Baseline (Sebelum Implementasi)** | **32** | **32** | **0** | Seluruh 8 file test existing lulus (`3.70s`). |
| **Setelah Implementasi Phase 1** | **48** | **48** | **0** | **32** regression tests existing + **12** Adaptive Engine unit tests + **3** Progression/DDL/Admin integration tests + **1** Live MySQL/MariaDB test (`7.59s`). |

### Hasil Live MySQL / MariaDB Migration Test (`phase1-mysql-live.test.ts`)
Diuji secara langsung terhadap binary server nyata **`10.4.32-MariaDB`** pada instance data terisolasi:
1. **Migration UP Pertama:** Seluruh 19 tabel (baseline + Phase 1) berhasil dibuat dengan InnoDB + `utf8mb4`, serta men-seed `5` Tier, `55` Level, `8` Kategori (`7` utama + `1` `PROJECTIVE` non-utama), `4` Difficulty, dan konfigurasi adaptif aktif.
2. **Migration UP Kedua (Idempotency Check):** Berjalan tanpa error dan tidak menduplikasi baris seed.
3. **ACID Transaction & Retry Test di MySQL:** Penyelesaian Level 1 meningkatkan `highest_unlocked_level` menjadi `2`, menaikkan difficulty `NUMERICAL` dari `D1` ke `D2`, mencatat XP ke `exp_events`, dan percobaan *retry* `sessionId` yang sama terbukti tidak menggandakan XP.
4. **Migration Rollback (`DOWN`):** Menghapus bersih tabel-tabel baru Phase 1 sambil membiarkan tabel baseline (`users` dan `exp_events`) tetap utuh tanpa kehilangan data.

---

## 13. Risiko atau Keterbatasan yang Ditemukan

1. **Dual-Runtime Persistence pada Transisi Endpoint Lama:** Endpoint legacy (`/api/v1/tests/*`, `/api/v1/profile/*`) pada `store.ts` masih menggunakan API sinkron `node:sqlite` agar ke-32 test existing tidak mengalami *breaking change* tanda tangan fungsi, sementara repositori asinkron MySQL (`MySqlPhase1Repository`) dan skema migrasi MySQL sudah siap penuh di `src/db/`. Pada fase sinkronisasi cloud berikutnya, endpoint legacy yang masih diperlukan dapat diarahkan sepenuhnya ke repositori MySQL terpadu.
2. **Daemon MySQL Lokal User:** Secara default service MySQL XAMPP pada mesin pengembangan sedang dalam kondisi *stopped* (`port 3306` tertutup); pastikan menyalakan MySQL di XAMPP Control Panel atau server Hostinger sebelum menjalankan `npm run migrate:mysql`.

---

## 14. Rekomendasi Pekerjaan Berikutnya (Phase 2)

1. **Android Core Offline Learning Engine (Room Local-First):** Mengintegrasikan `Phase1CognitiveDomain.kt` yang sudah dibuat ke dalam database lokal **Room** (`local_profiles`, `local_attempts`, `local_answers`, `content_cache`, `sync_outbox`) agar pengerjaan soal di Android tersimpan per butir jawaban dan tahan terhadap *process death* maupun kondisi offline.
2. **Transisi UI Android ke Jalur Universal 5 Tier (55 Level):** Menghubungkan layar peta Mastery 55 Level dan onboarding ringkas (Nickname + Avatar) ke endpoint `/api/v1/curriculum/*` serta menyiapkan mekanisme sinkronisasi *Outbox* ke MySQL backend.
