# PROPOSED MIGRATION PLAN — Transisi Bertahap Menuju Arsitektur PRD v1.0

**Tanggal Rencana:** 11 Desember 2026  
**Prinsip Utama (PRD §0.1 & §23):**
1. **Tanpa Big-Bang Rewrite:** Pertahankan fondasi Kotlin/Compose, security Keystore Tink, design tokens netral, dan aset logika yang sudah teruji.
2. **Vertical Slice First:** Bangun dan uji penuh alur *Core Offline Learning Engine* berbasis Room sebelum menyentuh sinkronisasi cloud atau fitur sosial.
3. **Non-Destructive Migration:** Setiap perubahan database memiliki versi skema dan mekanisme backup/migrasi yang dapat diuji.
4. **Satu Fase per Eksekusi:** Setiap fase hanya dianggap selesai jika unit/integration test lulus (backend via `npm test`, Android diverifikasi statis + dijalankan di Android Studio sesuai `AGENTS.md`).

---

## 1. Usulan Pembaruan Architecture Decision Records (ADR)

Sebelum memulai Fase 1, berikut adalah usulan penyesuaian ADR berdasarkan hasil audit nyata pada repository:

| Kode ADR | Keputusan yang Diusulkan | Alasan & Dampak berdasarkan Audit |
| :--- | :--- | :--- |
| **ADR-001** | **Pertahankan Single-Module Android (`:app`) dengan Clean Package Layering** | Sesuai PRD §9.3, project belum membutuhkan pemecahan multi-module Gradle. Kita merapikan paket di dalam `com.appvkotest` menjadi `core/`, `domain/`, `data/`, dan `feature/` (atau `ui/`). |
| **ADR-002** | **Tambahkan Room + KSP sebagai Local Source of Truth; Pertahankan DataStore & Tink Keystore** | Room menangani seluruh data relasional (`local_profiles`, `local_attempts`, `local_answers`, `content_cache`, `sync_outbox`). DataStore tetap untuk preferensi ringan UI, dan `KeystoreTokenStore` (Tink AES256-GCM) dipertahankan untuk token cloud. |
| **ADR-003** | **Pertahankan Manual DI Container (`AppContainer`) untuk MVP (Tunda Hilt)** | Saat ini project menggunakan Kotlin `2.0.21` tanpa KAPT/Hilt dan struktur dependency masih ramping. Menggunakan `AppContainer` tipis menghindari overhead build annotation processor sambil tetap 100% *testable* lewat constructor injection; Hilt dapat dimasukkan jika grafik dependency membesar. |
| **ADR-004 (Revisi?)** | **Opsi A (Direkomendasikan): Modularisasi Backend Node.js/TypeScript Eksisting + Migrasi Skema ke PostgreSQL** *(vs Opsi B: Rewrite ke Laravel + PostgreSQL)* | Repository sudah memiliki backend Node.js/TS dengan 32 automated tests, EXP ledger idempotent, generator soal, Admin Console, dan CI/CD Hostinger. Mempertahankan Node.js/TS mematuhi aturan PRD *"Jangan mengganti framework tanpa alasan/persetujuan"* dan menghemat 3–4 minggu kerja. *(Menunggu konfirmasi pemilik produk).* |
| **ADR-006 & 007** | **Fixed 5-Tier Sequential Path + Rule-Based Adaptive Engine (`D1–D4`) di Domain Layer** | Mesin adaptif ditulis sebagai pure Kotlin class di `domain/adaptive/` (dan mirror TypeScript di backend untuk validasi server) tanpa ketergantungan framework, dilengkapi `algorithmVersion = 1`, `minSample = 10`, dan *hysteresis cooldown*. |
| **ADR-011 (Baru)** | **Pensiunkan Input Usia/Jenjang Sekolah & Kanvas Proyektif dari Jalur Utama** | Seluruh pengguna masuk melalui onboarding universal (Nickname + Avatar) mulai dari **Tier 1 (`Foundation`), Level 1**, dengan pengaturan keamanan *Child-Safe by Default* untuk semua pengguna. |

---

## 2. Urutan Fase Migrasi & Rincian Perubahan per Fase

```mermaid
flowchart TD
  P0["Phase 0: Audit & Approval ADR (SELESAI)"] --> P1["Phase 1: Domain Model, Config 5 Tier & Adaptive Engine"]
  P1 --> P2["Phase 2: Android Room Local-First & Vertical Slice Offline"]
  P2 --> P3["Phase 3: UI/UX 5-Tab Navigation, Onboarding Baru & Analytics"]
  P3 --> P4["Phase 4: Backend Schema v2, Hybrid Account Linking & Outbox Sync"]
  P4 --> P5["Phase 5: Gamification Lengkap (Boss Exam & Achievements)"]
  P5 --> P6["Phase 6: Admin CMS (Question Versioning, Adaptive Config, RBAC & Audit)"]
  P6 --> P7["Phase 7: E2E QA, Child-Safety/UU PDP Review & Release Prep"]
```

---

### Phase 1 — Product & Domain Foundation (Pure Kotlin + Pilot Content Schema)
**Tujuan:** Membangun model domain murni, konfigurasi Tier/Level ber-versi, skema soal 7 kategori (`D1–D4`), dan Rule-Based Adaptive Engine beserta unit test lengkap—sebelum mengubah UI atau database.

* **File Baru yang Akan Dibuat (`android/`):**
  * `domain/model/SkillCategory.kt` — Enum 7 kategori (`NUMERICAL`, `LOGICAL`, `VERBAL`, `ABSTRACT`, `SPATIAL`, `CONCENTRATION`, `PROBLEM_SOLVING`).
  * `domain/model/Difficulty.kt` — Enum `D1`..`D4` beserta helper step naik/turun.
  * `domain/model/TierAndLevel.kt` — Model `TierDefinition` (5 Tier: *Foundation*, *Exploration*, *Analytical*, *Strategic*, *Professional*) & `LevelConfig` (`levelNumber 1..55`, `requiredQuestions`, `allowedCategories`, `minDifficulty`, `maxDifficulty`, `minAccuracy`, `timeLimitMode`, `isBossExam`, `configVersion`).
  * `domain/model/QuestionItem.kt` — Model soal ber-versi (`id` UUID, `categoryId`, `difficulty`, `questionType`, `prompt`, `options`, `correctAnswer`, `explanation`, `estimatedTimeSeconds`, `contentVersion`).
  * `domain/model/AttemptModels.kt` — `Attempt` (`in_progress`, `completed`, `abandoned`, `expired`), `AnswerRecord` (`correct`, `wrong`, `skipped`, `timeout`), `AttemptSummary`.
  * `domain/adaptive/AdaptiveDifficultyEngine.kt` — Implementasi deterministik evaluasi difficulty dengan `minSample = 10`, threshold `>= 0.90` (naik 1), `< 0.70` (turun 1 / remedial), *cooldown/hysteresis* (misal minimal 3 soal pada difficulty baru sebelum berubah lagi), *exposure control* (prioritaskan soal yang belum pernah muncul), dan `algorithmVersion = 1`.
  * `domain/usecase/EvaluateLevelCompletionUseCase.kt` — Validasi kelulusan level, perhitungan practice accuracy, dan bintang (`1–3` berbasis akurasi & konsistensi).
  * `test/.../AdaptiveDifficultyEngineTest.kt` & `LevelCompletionUseCaseTest.kt` — Boundary tests lengkap (9, 10, 11 sampel; akurasi 69.9%, 70.0%, 89.9%, 90.0%; hysteresis; data invalid/timeout).
* **Risiko & Mitigasi:** Risiko nol terhadap fitur berjalan karena seluruh kode berada di paket domain baru dan belum memutus `OnboardingViewModel`/`TestPlayViewModel` lama.

---

### Phase 2 — Core Android Learning Engine (Room Local-First & Vertical Slice)
**Tujuan:** Mengimplementasikan alur vertikal lengkap **`Open App → Local Profile → Load Offline Question → Answer (Immediate Save) → Process Death Recovery → Result & Explanation → Update Local Progress`** menggunakan **Room**.

* **Perubahan Build & Dependency:**
  * Tambahkan plugin `ksp` (`com.google.devtools.ksp` yang kompatibel dengan Kotlin `2.0.21`) serta library `androidx.room:room-runtime`, `room-ktx`, dan `room-testing` di [libs.versions.toml](file:///d:/PROJECT%20WEB/appvkotest/android/gradle/libs.versions.toml) dan [app/build.gradle.kts](file:///d:/PROJECT%20WEB/appvkotest/android/app/build.gradle.kts).
* **File Baru / Diubah (`android/`):**
  * `core/database/AppDatabase.kt` beserta Entity & DAO untuk 8 tabel wajib PRD §10.2:
    1. `local_profiles` (`profile_id` UUID, `nickname`, `avatar_id`, `cloud_user_id` nullable, `sync_state`, `created_at`)
    2. `local_progress` (`profile_id`, `level_id`, `best_accuracy`, `stars`, `is_completed`, `unlocked_at`, `config_version`)
    3. `local_attempts` (`attempt_id` UUID, `profile_id`, `mode`, `level_id`, `status`, `started_at_utc`, `completed_at_utc`, `question_set_version`, `adaptive_version`)
    4. `local_answers` (`answer_id` UUID, `attempt_id`, `question_id`, `content_version`, `selected_option`, `answer_state`, `is_correct`, `response_time_ms`, `answered_at_utc`)
    5. `local_skill_stats` (cache statistik per kategori yang dapat di-rebuild dari `local_answers`)
    6. `content_cache` (paket soal pilot yang di-seed dari JSON asset lokal `assets/seed_questions_v1.json` + update dari server)
    7. `sync_outbox` (`event_id` UUID, `aggregate_type`, `aggregate_id`, `event_type`, `payload_json`, `sync_status`, `attempt_count`, `last_error`, `created_at_utc`)
    8. `schema_metadata`
  * **Migrasi Non-Destruktif Profil Lama:** Jika `DataStoreProfileCache` (`ProfileCache.kt`) sudah menyimpan profil pengguna lama (`displayName`, `avatarId`), migrasikan otomatis satu kali menjadi baris `local_profiles` di Room tanpa menghapus token Keystore yang ada.
  * `data/repository/OfflineFirstLearningRepository.kt` — Mengimplementasikan interface domain; menyimpan setiap jawaban ke `local_answers` + menulis event ke `sync_outbox` dalam satu transaksi Room (`db.withTransaction`).
  * **Pilot Seed Content (`assets/seed_questions_v1.json`):** Ekstrak dan kurasi soal pilot berkualitas untuk ketujuh kategori (`D1–D4`) dan Tier 1–2 + Boss Exam Tier 1 agar aplikasi 100% berfungsi offline sejak instalasi pertama.
* **Exit Criteria & Pengujian:**
  * Robolectric + Room in-memory tests memverifikasi: (1) sesi latihan berjalan penuh tanpa internet, (2) menutup ViewModel di soal ke-5 lalu membukanya kembali memulihkan attempt di soal ke-6 tanpa kehilangan jawaban 1–5, (3) retry penyelesaian tidak menggandakan XP/progres lokal.

---

### Phase 3 — Universal Onboarding, 5-Tab Navigation & Skill Analytics UI
**Tujuan:** Merombak pengalaman pengguna Android agar netral-modern lintas usia, menghapus pertanyaan usia/jenjang sekolah, dan menerapkan 5 menu navigasi utama PRD §3.1.

* **File yang Diubah / Dibuat (`android/ui/`):**
  * **Onboarding Baru (3 langkah cepat):**
    1. `WelcomeScreen` (posisi produk sebagai latihan kognitif & persiapan psikotes, disclaimer non-diagnostik).
    2. `CreateLocalProfileScreen` (pilih `VectorAvatar` + input `Nickname` 2–20 karakter).
    3. `LocalPrivacyNoticeScreen` (penjelasan singkat bahwa progres disimpan lokal di perangkat dan dapat dihubungkan ke akun cloud kapan saja).
  * **5 Menu Bottom Navigation (`MainScaffold`):**
    1. **Home:** Kartu *Continue Learning*, Peta Mastery Tier 1–5 (Level 1–55 berurutan dengan indikator terkunci/aktif/bintang/Boss Exam), & rekomendasi latihan.
    2. **Practice:** Latihan terfokus per kategori (7 kategori kognitif) menggunakan difficulty adaptif terkini.
    3. **Challenge:** *Tier Boss Exam* di akhir setiap Tier (dan slot tantangan terjadwal).
    4. **Progress:** Analitik *Practice Performance* (total sesi, jumlah soal, akurasi per kategori disertai konteks jumlah sampel, rata-rata waktu, & riwayat sesi + pembahasan).
    5. **Profile:** Status profil Lokal vs Cloud, *Link Cloud Account*, *Recovery Code*, pengaturan ukuran teks/aksesibilitas/TTS/Mode Santai, Kebijakan Privasi, dan **Hapus Data Lokal / Ajukan Hapus Akun Cloud**.
* **Pembersihan Kode Lama:** Menonaktifkan rute onboarding sekolah lama (`O2` BirthYear, `O3` ParentalGate sekolah, `O4` Stage, `O5` Grade, `O7` Placement, banner Juli, dan `STAGE_CONFIRM`).

---

### Phase 4 — Backend Schema v2, Hybrid Account Linking & Outbox Sync
**Tujuan:** Menyelaraskan backend dan mekanisme sinkronisasi hybrid idempotent dengan kontrak REST API PRD §12–§13.

* **Perubahan Backend (`backend/`):**
  * **Modularisasi & Skema Database v2 (Non-Destructive Migration):**
    * Menambahkan tabel `user_profiles`, `user_devices`, `tiers`, `levels`, `categories`, `questions`, `question_options`, `question_versions`, `user_attempts`, `user_answers`, `user_skill_stats`, `sync_events` (idempotency log), `reward_ledger`, `achievements`, `user_achievements`, `audit_logs`, dan `deletion_requests` (dengan jalur konfigurasi PostgreSQL untuk produksi).
  * **Endpoint Baru `/api/v1/*`:**
    * Auth & Linking: `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `POST /account/link-device` (menautkan `local_profile_id` ke `cloud_user_id` tanpa duplikasi attempt).
    * Content & Sync: `GET /tiers`, `GET /levels`, `GET /content/manifest`, `POST /sync` (memproses batch `sync_outbox` secara idempotent berdasarkan `event_id`, memvalidasi ulang jawaban terhadap `question_version` di server sebelum menerbitkan `reward_ledger`).
    * Privacy & Deletion: `POST /account/deletion-request`, `GET /account/deletion-status` (mencabut semua token, menghapus/menganonimkan data sesuai kebijakan retensi), serta halaman web penghapusan akun untuk kepatuhan Google Play User Data Policy.
* **Perubahan Android (`android/`):**
  * Menambahkan `androidx.work:work-runtime-ktx` (**WorkManager**).
  * Membuat `SyncWorker` dengan constraint `NetworkType.CONNECTED` dan `BackoffPolicy.EXPONENTIAL` untuk menguras `sync_outbox` dan memperbarui `content_cache` bila `content/manifest` memiliki versi baru.

---

### Phase 5 — Gamification Lengkap (XP Ledger Sync, Achievements & Boss Exam)
**Tujuan:** Menyempurnakan elemen motivasi tanpa mencampuradukkan XP dengan skor kemampuan kognitif.

* Sinkronisasi `reward_ledger` lokal & server (anti double-claim pada retry).
* Implementasi `Boss Exam` di ujung tiap Tier (misal Level 10, 20, 30, 42, 55) yang menggabungkan beberapa kategori dengan aturan durasi jelas dan layar pembahasan menyeluruh.
* Implementasi sistem *Achievements* dasar (*First Session*, *First Level Completed*, *Five Sessions Completed*, *Accuracy Milestone*, *Category Explorer*).
* Penyempurnaan *Daily Streak* berbasis zona waktu perangkat yang jelas tanpa notifikasi manipulatif (*dark patterns*).

---

### Phase 6 — Admin Dashboard Upgrade (CMS Versioning, Adaptive Config & RBAC)
**Tujuan:** Meningkatkan **Nalarin Console** ([admin.html](file:///d:/PROJECT%20WEB/appvkotest/backend/public/admin.html)) yang sudah kita bangun agar memenuhi seluruh 9 modul PRD §14.

1. **Tier & Level Management:** Editor konfigurasi level ber-versi (jumlah soal, kategori, syarat lulus, boss exam).
2. **Question Bank CMS:** Form pembuatan & edit soal 7 kategori (`D1–D4`), upload aset gambar, preview soal, workflow status `draft → review → published → archived`, serta pembuatan `question_versions` otomatis saat soal yang sudah dipublish diedit.
3. **Adaptive Engine Configuration:** Pengaturan `min_sample`, `upper/lower threshold`, `cooldown`, dan `algorithm_version` dengan kemampuan *rollback* tanpa mengubah histori attempt lama.
4. **RBAC & Audit Log:** Mengganti `X-Admin-Key` tunggal menjadi autentikasi staf 3 role (`Super Admin`, `Content Manager`, `Analyst` dengan prinsip *least privilege*—Analyst tidak melihat identitas pengguna) dan mencatat setiap aksi ke tabel `audit_logs`.
5. **Privacy / Deletion Queue & Drop-off Analytics:** Modul pemrosesan `deletion_requests` serta metrik DAU/MAU, *session completion rate*, dan *drop-off per level*.

---

### Phase 7 — End-to-End QA, Privacy/Compliance Review & Release Preparation
**Tujuan:** Memastikan seluruh *Definition of Done* (PRD §21) terpenuhi sebelum publikasi Play Store.

* Pengujian 9 skenario E2E PRD §18.4 (install baru offline → force close mid-attempt → sync online → retry dedup → link akun → restore di perangkat kedua → resolusi konflik → hapus akun → versioning soal).
* Content QA terhadap seluruh butir soal pilot (bebas ambiguitas, kunci & pembahasan terverifikasi, lisensi aset aman).
* Peninjauan kepatuhan UU PDP No. 27/2022, PP No. 17/2025 (Pelindungan Anak), Google Play Families Policy, deklarasi Data Safety Play Console, dan penyediaan dokumen Kebijakan Privasi publik yang sesuai dengan praktik kode aktual.

---

## 3. Langkah Persetujuan Sebelum Memulai Fase 1

Tahap **Phase 0 (Audit & Perencanaan)** telah selesai dengan dihasilkannya ketiga dokumen wajib:
1. [PROJECT_AUDIT.md](file:///d:/PROJECT%20WEB/appvkotest/docs/PROJECT_AUDIT.md)
2. [IMPLEMENTATION_GAP_ANALYSIS.md](file:///d:/PROJECT%20WEB/appvkotest/docs/IMPLEMENTATION_GAP_ANALYSIS.md)
3. [PROPOSED_MIGRATION_PLAN.md](file:///d:/PROJECT%20WEB/appvkotest/docs/PROPOSED_MIGRATION_PLAN.md)

**Pertanyaan Konfirmasi untuk Memulai Eksekusi Kode:**
1. Apakah Anda menyetujui **ADR-004 Opsi A** (mempertahankan & memodularisasi backend **Node.js + TypeScript** yang sudah ada beserta penambahan dukungan PostgreSQL), atau Anda ingin pindah membangun backend baru dengan **Laravel + PostgreSQL** pada Fase 4?
2. Apakah Anda setuju untuk memensiunkan kategori menggambar bebas (`PROJECTIVE`) dari jalur kelulusan utama 55 Level agar fokus penuh pada **7 kategori latihan kognitif objektif** sesuai PRD §4.2?
3. Apakah kita dapat langsung memulai **Phase 1 (Product & Domain Foundation + Adaptive Difficulty Engine + Unit Tests)** sekarang?
