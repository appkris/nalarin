# PHASE 2 IMPLEMENTATION PLAN — Core Cognitive Learning Engine

**Tanggal Rencana:** 12 Desember 2026  
**Target:** Menyelesaikan satu siklus latihan kognitif utuh dari pemilihan Level 1..55 hingga hasil evaluasi, pembaruan Adaptive Difficulty `D1–D4`, Level Progression, EXP Reward idempotent, serta penyimpanan lokal & dukungan offline/resume.

---

## 1. Urutan Eksekusi Bertahap

### Tahap 1 — Backend Session Lifecycle, Per-Answer Persistence, Assessment Result Engine & Migration 002
1. Buat migrasi MySQL incremental [002_phase2_learning_engine_up.sql](file:///d:/PROJECT%20WEB/appvkotest/backend/migrations/002_phase2_learning_engine_up.sql) dan rollback [002_phase2_learning_engine_down.sql](file:///d:/PROJECT%20WEB/appvkotest/backend/migrations/002_phase2_learning_engine_down.sql) (menambah kolom lifecycle `status`, `updated_at`, `config_version` pada `curriculum_sessions` serta `answer_id` & `question_version` pada `curriculum_answers`, plus indeks performa).
2. Perbarui `mysql-client.ts` dan `phase1-service.ts` (serta modul baru `backend/src/domain/assessment-engine.ts`) untuk mendukung:
   * Transisi lifecycle sesi tervalidasi: `CREATED → IN_PROGRESS → SUBMITTED → EVALUATED → COMPLETED` (atau `ABANDONED`).
   * Penyimpanan jawaban per butir selama sesi berlangsung (`submitCurriculumAnswer`), deteksi & pemulihan sesi aktif (`getActiveCurriculumSession`, `getCurriculumSessionDetail`) tanpa membuat sesi duplikat.
   * **Assessment Result Engine** dengan rumus akurasi konsisten (`correctAnswers / validAnswers * 100%`), rekap per 7 kategori + indikator kecukupan sampel (`sampleSufficient`), bahasa non-diagnostik, dan riwayat/ringkasan reward dari `exp_events`.
3. Ekspos endpoint REST `/api/v1/curriculum/*` yang lengkap di `backend/src/index.ts`.

### Tahap 2 — Android Domain Extensions: Question Delivery, Answer Validation & Assessment Engine
1. Tambahkan `LearningSessionModels.kt`, `CognitiveQuestionDelivery.kt`, dan `AssessmentResultCalculator.kt` di `com.appvkotest.domain.phase2` yang memakai langsung `CognitiveCategory`, `DifficultyLevel`, `CurriculumCatalog`, `RuleBasedAdaptiveEngine`, dan `SequentialLevelProgression` dari `com.appvkotest.domain.phase1` (**tanpa duplikasi domain/algoritma Phase 1**).
2. Implementasikan `LevelUiStatus` (`LOCKED`, `AVAILABLE`, `IN_PROGRESS`, `COMPLETED`), validasi jawaban (`VALID`, `INVALID`, `SKIPPED`), pelacakan durasi aktif (mengabaikan durasi saat app di background), dan kalkulasi hasil + paritas penuh dengan backend.

### Tahap 3 — Android Local-First Persistence, Offline Engine & Outbox Repository
1. Buat `LearningLocalDatabase.kt` (`SQLiteOpenHelper` transaksional ACID, mendukung in-memory DB untuk Robolectric tests) yang menyimpan konfigurasi Tier/Level ter-cache, paket soal ter-cache ber-versi, sesi aktif & urutan soal stabil, jawaban per soal, hasil evaluasi, progres lokal, adaptive state, dan `sync_outbox` (`SESSION_STARTED`, `ANSWER_SUBMITTED`, `SESSION_SUBMITTED`, `ASSESSMENT_EVALUATED`, `ADAPTIVE_EVALUATED`, `LEVEL_COMPLETED`, `REWARD_PENDING`).
2. Perluas `PsychotestApi.kt` & `CurriculumApiModels.kt`, lalu bangun `LearningEngineRepository.kt` (online-capable + automatic offline fallback & pending reward/outbox recording).

### Tahap 4 — Android ViewModel & 8 Layar Learning Journey
1. Bangun `LearningEngineViewModel.kt` dengan state eksplisit (`ScreenLoadState`: `Loading`, `Success`, `Empty`, `Error`, `Offline`, `Submitting`) dan lifecycle observer untuk pause/resume penghitung durasi soal saat background/foreground.
2. Bangun komponen layar Compose di `ui/screens/LearningEngineScreens.kt` menggunakan `StageTokens` existing:
   * `LearningHomeScreen` (Greeting, Current Tier & Level, Overall Progress, Continue/Resume Learning CTA, Last Result summary, EXP summary, Offline banner).
   * `TierOverviewScreen` & `LevelSelectionScreen` (Status `LOCKED`, `AVAILABLE`, `IN_PROGRESS`, `COMPLETED`, filter Tier 1–5).
   * `SessionIntroScreen` (Distribusi kategori, jumlah soal, syarat kelulusan, difficulty saat ini, tombol Mulai / Lanjutkan Sesi Aktif).
   * `CognitiveQuestionScreen` (Nomor soal, progress bar, badge kategori & difficulty, opsi jawaban, tombol Simpan & Lanjut, tombol Lewati, indikator tersimpan lokal, anti double-submit).
   * `SessionSummaryScreen` (Ringkasan jawaban terjawab vs dilewati sebelum konfirmasi submit akhir).
   * `AssessmentResultScreen` (Accuracy, benar/salah/dilewati, waktu pengerjaan, breakdown kategori dengan status kecukupan sampel, update Adaptive Difficulty, status kelulusan Level, EXP diperoleh/pending, pembahasan soal, dan CTA latihan berikutnya).
   * `ProgressDetailScreen` (Kemajuan 5 Tier / 55 Level, profil difficulty `D1–D4` di 7 kategori kognitif, riwayat sesi, dan riwayat EXP).
3. Integrasikan ke `MainActivity.kt` sebagai pengalaman latihan kognitif utama sambil menjaga seluruh rute dan komponen existing tetap kompatibel bagi unit/UI test lama.

### Tahap 5 — Comprehensive Testing & Documentation
1. Backend tests: Unit, Integration, MySQL Migration `002` + Rollback, Cross-Platform Parity vectors, E2E Learning Flow (15 langkah penuh), dan verifikasi seluruh 48 baseline tests tetap lulus.
2. Android tests: Unit tests (Session, Question Delivery, Answer Validation, Assessment Result, Adaptive, Progression, Reward) & Robolectric SQLite Integration + E2E tests (offline session, process death resume, outbox events, result & progress persistence).
3. Update `05-api-contract.md` dan susun `docs/PHASE_2_IMPLEMENTATION_REPORT.md` (20 poin lengkap).
