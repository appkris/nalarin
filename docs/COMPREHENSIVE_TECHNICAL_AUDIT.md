# Comprehensive Technical Audit — AppVkoTest / Nalarin

**Tanggal Audit:** 2026-12-13  
**Cakupan:** Backend Node.js + TypeScript, MySQL Migrations (001–006) & Repository, Cognitive & Adaptive Engine, Android Kotlin + SQLite, dan Admin Console.  
**Metode:** Static Code Inspection & Architecture Analysis (tanpa mengubah kode produksi, tanpa menjalankan `gradlew`, tanpa menjalankan migrasi destruktif).  
**Baseline Referensi:** Backend `57 pass, 0 fail` (32 baseline regression + Phase 1–6 tests).

---

## 1. Ringkasan Eksekutif

Secara keseluruhan, arsitektur **Modular Monolith** (Node.js + TypeScript + MySQL) dan **Local-First Android** (Kotlin + Jetpack Compose + SQLite) sudah memiliki fondasi yang kuat, terutama pada pemisahan 7 kategori kognitif utama dari `PROJECTIVE`, konsistensi aturan `D1–D4` pada Adaptive Engine, serta mekanisme *idempotency* pada EXP Ledger.

Namun, audit statis menemukan **2 temuan CRITICAL** pada keamanan/otorisasi backend, **5 temuan HIGH** pada konkurensi MySQL, sinkronisasi outbox Android, dan *null-safety* katalog, serta beberapa temuan **MEDIUM/LOW** terkait performa, *error handling*, dan *migration rollback*.

---

## 2. Audit per Area

### A. Backend Architecture & Code Quality
- **Struktur & Modularitas:** Domain logic sudah terpisah dengan baik di `backend/src/domain/` (`model.ts`, `tier-config.ts`, `adaptive-engine.ts`, `personalization-engine.ts`, `phase1-service.ts`, `phase2-service.ts`, `phase4-sync-service.ts`, `phase5-gamification-service.ts`, `phase6-admin-service.ts`).
- **Temuan Utama:**
  - `backend/src/index.ts` (858 baris) menampung seluruh route handler dalam satu file (*Improvement / LOW*).
  - `sendError()` di `backend/src/index.ts:106` mengembalikan `err.message` mentah untuk error non-`ApiError` (*Confirmed issue / MEDIUM*).
  - Operasi file sinkron (`fs.mkdirSync`, `fs.writeFileSync`, `fs.readdirSync`, `fs.statSync`, `fs.unlinkSync`) di `backend/src/index.ts:333-488` memblokir event loop (*Confirmed issue / MEDIUM*).
  - `authRateMap` di `backend/src/index.ts:109-120` tidak memiliki pembersihan berkala (*Confirmed issue / LOW*).

### B. MySQL Database & Data Integrity (Migrations 001–006)
- **Struktur Tabel & Constraint:** Sebagian besar tabel memiliki PK, FK, dan `UNIQUE` constraint yang baik (termasuk `exp_events` untuk idempotency).
- **Temuan Utama:**
  - `backend/src/db/mysql-phase1-repository.ts:177-184`: Pengecekan idempotency `submitted_at IS NOT NULL` tidak menggunakan `FOR UPDATE`, membuka celah *race condition* pada `user_skill_stats` (*Confirmed issue / HIGH*).
  - `backend/src/db/mysql-phase1-repository.ts:227-234`: Lock `FOR UPDATE` pada `user_skill_stats` dilakukan sesuai urutan kemunculan kategori pada jawaban tanpa `sort()`, berpotensi *deadlock* (*Potential issue / HIGH*).
  - `backend/migrations/002_phase2_learning_engine_down.sql:1-6`: Tidak men-drop 5 kolom yang ditambahkan oleh `runMySqlPhase2MigrationUp` (`backend/src/db/mysql-client.ts:283-297`) (*Confirmed issue / MEDIUM*).
  - `backend/src/db/mysql-phase1-repository.ts:237-243`: Query riwayat `curriculum_answers` memuat seluruh histori tanpa `LIMIT` (*Improvement / MEDIUM*).

### C. Cognitive Learning Engine & D. Adaptive Engine
- **7 Kategori Utama & `PROJECTIVE`:**
  - `COGNITIVE_CATEGORIES` (`model.ts:10-18`) dan `EXPERIMENTAL_CATEGORIES = ['PROJECTIVE']` (`model.ts:27`) konsisten di seluruh engine.
  - `PROJECTIVE` dikecualikan secara ketat dari `evaluateLevelCompletion`, `evaluateAdaptiveDifficulty`, `computeCategoryAnalytics`, dan `createCurriculumSession`.
- **Adaptive Engine (D1–D4) & 5 Tier / 55 Level:**
  - `FIVE_TIER_DEFINITIONS` dan `TOTAL_MAIN_LEVELS = 55` (`tier-config.ts`) konsisten.
  - `evaluateAdaptiveDifficulty` (`adaptive-engine.ts:97-298`) menerapkan minimum sample (`10`), cooldown (`5` jawaban setelah perubahan), batas langkah (`1` tingkat), dan rekomendasi remedial (`< 70%`).
- **Temuan Utama:**
  - `generateAdaptiveLevelPacket` (`cognitive-generator.ts:578-583`) dan `CATEGORY_PRACTICE` (`phase1-service.ts:686-688`) belum melacak prompt/indeks yang sudah dipilih dalam satu sesi sehingga soal dari pool (`LOGICAL`, `VERBAL`, `SPATIAL`, `PROBLEM_SOLVING`) bisa terulang di sesi yang sama (*Confirmed issue / MEDIUM*).

### E. Android Application Architecture & F. Android–Backend Sync
- **Arsitektur & Lifecycle:** ViewModel (`OnboardingViewModel`, `TestPlayViewModel`, `LearningEngineViewModel`) menggunakan `viewModelScope` dan `StateFlow` dengan baik; tidak ada kebocoran `Activity`/`View` context.
- **Temuan Utama:**
  - `LearningEngineRepository.kt:499-503`: Outbox event (`SESSION_SUBMITTED`, `ASSESSMENT_EVALUATED`, `REWARD_PENDING`) disimpan dengan `payloadJson = "{}"` (kosong), dan `syncOutboxBatch` (`LearningEngineRepository.kt:88-90`) menandai semua event `SYNCED` tanpa memeriksa respons per-event dari `SyncBatchResponse` (*Confirmed issue / HIGH*).
  - `LearningLocalDatabase.kt:273, 303`: `CONFLICT_IGNORE` pada `local_answers` mengabaikan update jawaban secara diam-diam (*Confirmed issue / HIGH*).
  - `LearningEngineRepository.kt:385` & `LearningEngineViewModel.kt:102, 118`: Penggunaan `.first { ... }` tanpa fallback `firstOrNull` dapat menyebabkan `NoSuchElementException` crash (*Confirmed issue / HIGH*).
  - `TokenStore.kt:54-59`: `logout()` memanggil `runBlocking` pada caller thread (*Confirmed issue / MEDIUM-HIGH*).
  - `TestPlayViewModel.kt:119`: Timeout pada soal terakhir memanggil `answerCurrentQuestion("TIMEOUT")` tanpa meneruskan callback navigasi (*Confirmed issue / MEDIUM*).

### G. Gamification & EXP System
- EXP Ledger (`exp_events` + `INSERT IGNORE` + `idempotency_key`) menjaga agar reward tidak diberikan dua kali untuk sesi yang sama.
- Namun, karena `mysql-phase1-repository.ts:177-184` belum mengunci baris sesi dengan `FOR UPDATE`, statistik skill (`answers_since_last_change`) tetap berisiko ter-increment ganda jika dua request submit datang bersamaan.

### H. Admin Console & Security
- **Temuan Kritis:**
  - `backend/src/index.ts:637-653` & `phase4-sync-service.ts:69-94`: `POST /api/v1/auth/register` menerima `existingUserId` tanpa autentikasi, memungkinkan pengambilalihan akun (*Account Takeover*) siapa saja (*Confirmed issue / CRITICAL*).
  - `backend/src/index.ts:724,733,742,751` & `phase6-admin-service.ts:41-45`: Endpoint admin membaca role dari header `X-Admin-Role` yang dikendalikan klien dan default ke `SUPER_ADMIN` (*Confirmed issue / CRITICAL*).
  - `backend/src/index.ts:143`: Fallback `dev-admin-key` aktif jika `NODE_ENV !== 'production'` (*Confirmed issue / HIGH*).
  - `backend/src/index.ts:332-337`: Upload gambar projective menggunakan `level` dari `req.body` langsung ke nama file tanpa validasi integer (*Potential issue / HIGH*).
