# PHASE 2 API & ARCHITECTURE GAP ANALYSIS

**Tanggal Analisis:** 12 Desember 2026  
**Fokus:** Identifikasi komponen Phase 1 yang siap dipakai ulang (*reusable*) serta celah antara Backend, Domain Android, Persistence Lokal, dan UI Android untuk mewujudkan siklus latihan utuh Phase 2.

---

## 1. Komponen Existing yang Dapat Langsung Dipakai Ulang (Reuse)

1. **Backend Domain & Engine (`backend/src/domain/`):**
   * `model.ts`, `tier-config.ts`, `adaptive-engine.ts`, `cognitive-generator.ts`, dan `exp.ts` sudah matang, teruji, dan memenuhi aturan 5 Tier / 55 Level, 7 Kategori, D1–D4, serta EXP Ledger idempotent.
2. **Android Domain Mirror & UI Foundation (`android/`):**
   * `Phase1CognitiveDomain.kt` sudah menyediakan `CognitiveCategory` (7 kategori), `DifficultyLevel` (`D1–D4`), `CurriculumCatalog` (5 Tier & 55 Level), `RuleBasedAdaptiveEngine`, dan `SequentialLevelProgression`.
   * `KeystoreTokenStore` (Tink AES256-GCM), `NetworkClientFactory` (Retrofit + OkHttp + Kotlinx Serialization), `StageTokens.kt` (design system netral terang/gelap), `QuestionCard`, `ProfileHeaderCard`, dan `TtsController` siap dipakai ulang.

---

## 2. Celah API Backend & Skema Database untuk Kebutuhan Phase 2

Hasil pemeriksaan `backend/src/domain/phase1-service.ts`, `migrations/001_phase1_mysql_up.sql`, dan `index.ts` menunjukkan bahwa Phase 1 baru menyediakan `POST /curriculum/sessions` (buat sesi) dan `POST /curriculum/submit` (kirim batch seluruh jawaban di akhir sesi). Untuk memenuhi spesifikasi penuh Phase 2 (Section 6, 8, 9, 14), terdapat **5 celah API & skema** yang perlu dilengkapi secara incremental:

| Kebutuhan Phase 2 | Kondisi Hasil Phase 1 | Solusi Incremental Phase 2 |
| :--- | :--- | :--- |
| **1. Explicit Session Lifecycle Status (§6.2)** | `curriculum_sessions` hanya menentukan selesai/belum dari `submitted_at IS NULL`. | Tambah kolom backward-compatible `status` (`CREATED`, `IN_PROGRESS`, `SUBMITTED`, `EVALUATED`, `COMPLETED`, `ABANDONED`), `updated_at`, `config_version`, dan metrik ringkas pada `curriculum_sessions` (Migration `002`). |
| **2. Per-Answer Incremental Save & Resume API (§6.4, §8, §14)** | Jawaban hanya dikirim sekaligus saat `POST /curriculum/submit`. Belum ada endpoint simpan per jawaban & ambil sesi aktif untuk *resume*. | Tambah:<br>• `GET /api/v1/curriculum/levels/:levelId`<br>• `GET /api/v1/curriculum/sessions/active`<br>• `GET /api/v1/curriculum/sessions/:sessionId`<br>• `POST /api/v1/curriculum/sessions/:sessionId/answers` (idempotent upsert jawaban saat sesi aktif, tanpa membocorkan kunci jawaban!)<br>• `POST /api/v1/curriculum/sessions/:sessionId/abandon` |
| **3. Assessment Result Engine & Category Breakdown (§9)** | `SubmitCurriculumResult` baru mengembalikan `totalQuestions`, `validAnswers`, `correctAnswers`, `accuracyPct` tanpa rincian salah/dilewati, total waktu, hasil per 7 kategori + penanda sampel belum cukup (`< minSample`), dan pesan non-diagnostik. | Lengkapi **Assessment Result Engine** dengan definisi konsisten `accuracy = correct / valid * 100%` (`0%` jika `valid == 0`), rincian `answeredCount`, `wrongAnswers`, `skippedAnswers`, `totalDurationMs`, `categoryBreakdown` (lengkap flag `sampleSufficient`), `nextRecommendation`, serta endpoint `GET /api/v1/curriculum/sessions/:sessionId/result` dan ringkasan latihan terakhir di `GET /api/v1/curriculum/progress`. |
| **4. Reward Summary & History API (§14)** | EXP sudah masuk ke `exp_events`, tetapi belum ada endpoint khusus ringkasan & riwayat reward kurikulum bagi layar Progress/Profile Android. | Tambah `GET /api/v1/curriculum/rewards` yang membaca langsung dari ledger `exp_events` existing. |
| **5. Android Network DTO & API Interface** | `PsychotestApi.kt` dan `ApiModels.kt` di Android baru memetakan endpoint legacy (`/api/v1/tests/*`), belum memetakan `/api/v1/curriculum/*`. | Perluas `PsychotestApi.kt` dan `CurriculumApiModels.kt` tanpa menghapus kontrak legacy sehingga test lama tetap utuh. |

---

## 3. Celah Arsitektur Android, Local-First Persistence & UI

1. **Local Database & Offline Engine (§13):**
   * Proyek Android saat ini hanya memiliki `DataStoreProfileCache` (menyimpan JSON profil) dan belum memasang plugin KSP/Room di Gradle.
   * **Keputusan Teknis Aman & Tanpa Risiko Build:** Sesuai batasan Section 18 (*"Jangan menambahkan dependency besar tanpa justifikasi"*) dan aturan `AGENTS.md` (kompilasi Gradle dijalankan di Android Studio), kita membangun lapisan database relasional SQLite lokal transaksional (`LearningSqliteDatabase` berbasis `android.database.sqlite.SQLiteOpenHelper` standar Android SDK + DAO terstruktur) yang menyimpan:
     * `cached_tiers` & `cached_levels` (ber-versi)
     * `cached_question_packages` (ber-versi, mendukung latihan offline dengan metadata evaluasi lokal yang tidak diekspos ke API publik)
     * `local_sessions` (status `CREATED`..`COMPLETED`/`ABANDONED`, pointer soal aktif, konfigurasi)
     * `local_session_questions` (urutan stabil)
     * `local_answers` (idempotent per `(session_id, question_id)`, menyimpan durasi aktif foreground)
     * `local_assessment_results`
     * `local_progress` & `local_skill_stats`
     * `pending_sync_outbox` (`SESSION_STARTED`, `ANSWER_SUBMITTED`, `SESSION_SUBMITTED`, `ASSESSMENT_EVALUATED`, `ADAPTIVE_EVALUATED`, `LEVEL_COMPLETED`, `REWARD_PENDING`)
2. **Offline Deterministic Question Delivery (§7, §13.2):**
   * Menambahkan `CognitiveQuestionGenerator.kt` di domain Android yang menggunakan algoritma distribusi `allocateQuestionsByCategory` dan bank soal deterministik 7 kategori × `D1–D4` yang selaras dengan backend, sehingga paket soal yang telah di-cache/disiapkan untuk Level yang tersedia dapat dikerjakan & dievaluasi offline dengan paritas penuh terhadap backend.
3. **Integrasi Layar Learning Journey Android (§15):**
   * Saat ini `MainActivity.kt` masih merender `HomeScreen` berbasis 4 kategori lama (`SD..KERJA`).
   * Kita membangun `LearningEngineViewModel` dengan UI state eksplisit (`Loading`, `Success`, `Empty`, `Error`, `Offline`, `Submitting`) beserta rangkaian layar terintegrasi (`LearningHomeScreen`, `TierOverviewScreen`, `LevelSelectionScreen`, `SessionIntroScreen`, `CognitiveQuestionScreen`, `SessionSummaryScreen`, `AssessmentResultScreen`, dan `ProgressDetailScreen`) yang menggunakan `StageTokens` existing dan terhubung ke navigasi aplikasi secara mulus tanpa merusak test legacy.
