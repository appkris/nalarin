# Kontrak API Aktual — AppVkoTest Backend

Dokumen ini disusun langsung dari implementasi nyata pada [index.ts](file:///d:/PROJECT%20WEB/appvkotest/backend/src/index.ts) dan [store.ts](file:///d:/PROJECT%20WEB/appvkotest/backend/src/store.ts).

* **Base URL:** `http://localhost:3000`
* **Autentikasi:** Semua endpoint `/api/v1/*` (kecuali `POST /api/v1/auth/session`) wajib mengirim header:
  `Authorization: Bearer <token>`
* **Format Error Standar:**
  ```json
  { "error": { "code": "UNAUTHORIZED", "message": "Token autentikasi diperlukan.", "details": {} } }
  ```

---

## 1. `GET /health`
Cek kesehatan layanan (tanpa auth).
* **Response `200`:**
  ```json
  { "status": "ok", "service": "appvkotest-backend" }
  ```

## 2. `POST /api/v1/auth/session`
Membuat akun sementara acak (`userId` UUID) dan token buram 32-byte (`crypto.randomBytes(32)`), disimpan sebagai SHA-256 hash dengan masa berlaku 30 hari. Dibatasi laju (*rate limit*) 30 req/menit/IP (`429 RATE_LIMITED`).
* **Response `200`:**
  ```json
  {
    "userId": "8f2a1c90-...",
    "token": "a4f9...64hex",
    "expiresAt": "2027-01-01T03:25:00.000Z"
  }
  ```

## 3. `GET /api/v1/profile`
Mengambil profil pengguna terautentikasi dan daftar `stageStates`.
* **Response `200`:**
  ```json
  {
    "id": "8f2a1c90-...",
    "displayName": "Rani",
    "avatarId": "🦊",
    "birthYear": 2016,
    "stage": "SD",
    "grade": 4,
    "stageChangedAt": null,
    "onboardingStep": "DONE",
    "onboardingCompletedAt": "2026-12-02T03:26:00.000Z",
    "consentStatus": "GRANTED",
    "stageStates": [{ "stage": "SD", "startLevel": 1, "placementScore": null }]
  }
  ```

## 4. `POST /api/v1/profile/onboarding`
Menyimpan langkah onboarding bertahap (`step`: `'AGE' | 'CONSENT' | 'STAGE' | 'GRADE' | 'PROFILE' | 'COMPLETE'`).
* **Body contoh (`AGE`):** `{ "step": "AGE", "birthYear": 2016 }`
* **Response `200`:** `{ "profile": { ... }, "nextStep": "CONSENT", "suggestedStage": "SD" }`
* **Error `400`:** `INVALID_AGE`, `CONSENT_REQUIRED`, `INVALID_STAGE`, `INVALID_GRADE`, `INVALID_NAME`, `INVALID_STEP`.

## 5. `PATCH /api/v1/profile/grade`
Memperbarui kelas tanpa jeda 30 hari.
* **Body:** `{ "grade": 5 }`
* **Response `200`:** `{ "profile": { ... } }`
* **Error `400`:** `INVALID_GRADE`.

## 6. `POST /api/v1/profile/stage`
Mengubah tahap (`SD` | `SMP` | `SMA` | `KULIAH` | `KERJA`) dengan jeda 30 hari.
* **Body:** `{ "stage": "SMP", "grade": 7, "confirm": true }`
* **Response `200`:**
  ```json
  {
    "profile": { ... },
    "startLevels": { "COGNITIVE": 2, "ACCURACY": 2, "SITUATIONAL": 2, "PROJECTIVE": 0 },
    "direction": "FORWARD",
    "placementOffered": true
  }
  ```
* **Error `409`:** `STAGE_CHANGE_COOLDOWN` dengan `details.nextAllowedAt`.

## 7. `GET /api/v1/progress`
Mengambil progres level (0–10), bintang per level, dan ringkasan profil EXP untuk tahap aktif.
* **Response `200`:**
  ```json
  {
    "userId": "8f2a1c90-...",
    "stage": "SD",
    "levels": { "COGNITIVE": 1, "ACCURACY": 0, "PROJECTIVE": 0, "SITUATIONAL": 0 },
    "levelStars": { "COGNITIVE": { "0": 3 }, "ACCURACY": {}, "PROJECTIVE": {}, "SITUATIONAL": {} },
    "profile": {
      "totalExp": 55,
      "profileLevel": 1,
      "tierIndex": 0,
      "tier": "Pemula Ceria",
      "tierIcon": "🌱",
      "expInLevel": 55,
      "nextLevelExp": 120,
      "streakDays": 1
    }
  }
  ```

## 8. `POST /api/v1/tests/sessions`
Membuat sesi tes (`purpose`: `'LEVEL' | 'PLACEMENT'`). `stage` diambil dari profil di server (mengabaikan input klien). Tidak mengembalikan `seed` maupun `correctAnswer`.
* **Body:** `{ "category": "COGNITIVE", "level": 0, "count": 3, "purpose": "LEVEL" }`
* **Response `200`:**
  ```json
  {
    "sessionId": "d1b0...",
    "stage": "SD",
    "purpose": "LEVEL",
    "category": "COGNITIVE",
    "level": 0,
    "questions": [
      {
        "id": "...-q0",
        "stage": "SD",
        "category": "COGNITIVE",
        "level": 0,
        "type": "MULTIPLE_CHOICE",
        "promptText": "Lanjutkan pola angka berikut: 3, 5, 7, 9, ...",
        "imageUrl": null,
        "options": ["10", "11", "12", "13"]
      }
    ]
  }
  ```

## 9. `POST /api/v1/tests/submit`
Memverifikasi jawaban dari `seed` sesi, mencatat `exp_events` & `user_level_progress` dalam satu transaksi, dan menyimpan `result_json` (idempoten bila diulang pemilik sesi).
* **Body:** `{ "sessionId": "d1b0...", "answers": [{ "questionId": "...-q0", "answer": "11", "responseTimeMs": 1200 }] }`
* **Response `200`:**
  ```json
  {
    "category": "COGNITIVE",
    "level": 0,
    "score": 100,
    "passed": true,
    "unlockedLevel": 1,
    "stars": 3,
    "gainedExp": 55,
    "profileLevel": 1,
    "tierIndex": 0,
    "tier": "Pemula Ceria",
    "leveledUpProfile": false,
    "tierChanged": false,
    "previousTier": "Pemula Ceria",
    "feedback": "Hebat! Kamu berhasil menyelesaikan level ini!",
    "recommendedStartLevel": null,
    "reviewItems": [
      {
        "questionId": "...-q0",
        "promptText": "Lanjutkan pola angka berikut: 3, 5, 7, 9, ...",
        "userAnswer": "11",
        "correctAnswer": "11",
        "isCorrect": true,
        "responseTimeMs": 1200,
        "explanation": "Setiap bilangan bertambah +2, sehingga bilangan berikutnya adalah 9 + 2 = 11."
      }
    ],
    "insight": {
      "title": "Cepat dan Akurat",
      "summary": "Skor 100% dengan rata-rata 1.2 detik per soal menunjukkan pemahaman pola yang sangat baik.",
      "suggestion": "Kamu siap melanjutkan ke level berikutnya."
    }
  }
  ```
* **Error:** `404 SESSION_NOT_FOUND`, `403 SESSION_OWNER_MISMATCH`, `410 SESSION_EXPIRED`.

## 10. `POST /api/v1/tests/projective-drawing`
Menyimpan PNG hasil kanvas proyektif ke `uploads/drawings/`.
* **Body:** `{ "level": 0, "imageDataUrl": "data:image/png;base64,...", "strokeCount": 6, "drawingMs": 12000 }`
* **Response `200`:** `{ "saved": true, "fileName": "8f2a...-lv0-1796181900.png" }`
* **Error `400`:** `INVALID_PNG`, `MIN_DRAWING_REQUIREMENT` (`strokeCount < 5` atau `drawingMs < 10000`).

## 11. `GET /api/v1/history?limit=20`
Mengambil ringkasan analitik 4 kategori (`totalSessions`, `avgScore`, `passCount`) dan daftar sesi selesai milik pengguna terautentikasi.
* **Response `200`:** `{ "summaryByCategory": { "COGNITIVE": { "totalSessions": 1, "avgScore": 100, "passCount": 1 }, ... }, "sessions": [...] }`

## 12. `GET /api/v1/tests/sessions/:sessionId/review`
Mengambil rincian jawaban per soal (`promptText`, `userAnswer`, `correctAnswer`, `isCorrect`, `responseTimeMs`, `explanation`) untuk *Review Mode*.
* **Error:** `404 SESSION_NOT_FOUND`, `403 SESSION_OWNER_MISMATCH`.

## 13. Admin Endpoints (`/api/v1/admin/*`)
Semua endpoint admin wajib mengirim header `X-Admin-Key: <ADMIN_KEY>` (default lokal `dev-admin-key`; di produksi wajib diset di environment).
* `GET /api/v1/admin/overview` — Ringkasan KPI (`totalUsers`, `completedOnboarding`, `consentGranted`, `consentPending`, `totalSessions`, `avgScore`, `overallPassRate`, `totalExpAwarded`), `onboardingFunnel`, `dailySessions` (7 hari terakhir), distribusi pengguna per jenjang, performa per kategori, dan 20 sesi terbaru.
* `GET /api/v1/admin/users?limit=50&search=&stage=&onboarding=&consent=` — Daftar pengguna dengan filter pencarian nama/UUID, jenjang, status onboarding (`DONE` | `INCOMPLETE`), dan status persetujuan orang tua (`GRANTED` | `PENDING` | `NOT_REQUIRED`).
* `GET /api/v1/admin/users/:userId` — Profil lengkap pengguna, `levelProgress`, riwayat perubahan jenjang, ledger EXP terbaru, dan riwayat sesi tes.
* `DELETE /api/v1/admin/users/:userId` — Menghapus permanen seluruh data akun pengguna (sesi, jawaban, EXP, token, dan file gambar proyektif) sesuai hak hapus data UU PDP.
* `GET /api/v1/admin/sessions?limit=50&purpose=&stage=&category=&passed=&search=` — Daftar sesi tes selesai beserta durasi pengerjaan dan filter multi-dimensi.
* `GET /api/v1/admin/sessions/:sessionId/review` — Inspeksi butir soal, jawaban peserta, kunci jawaban, waktu respons (`responseTimeMs`), dan pembahasan untuk suatu sesi.
* `GET /api/v1/admin/questions/preview?stage=SD&category=COGNITIVE&level=0&count=5&seed=` — Generator pratinjau paket soal deterministik beserta kunci jawaban & pembahasan untuk QA kurikulum.
* `GET /api/v1/admin/gamification` — Statistik distribusi sumber EXP, konfigurasi ekonomi EXP aktif, papan peringkat 10 peserta tertinggi, dan 40 mutasi ledger `exp_events` terbaru.
* `GET /api/v1/admin/system` — Metrik kesehatan server (uptime, memori RSS, ukuran database SQLite & folder gambar), jumlah baris per tabel, dan matriks kurikulum jenjang.
* `GET /api/v1/admin/drawings` — Daftar file PNG gambar proyektif di `uploads/drawings/` beserta metadata `userId` & `level`.
* `GET /api/v1/admin/drawings/:fileName` — Mengambil file gambar proyektif terproteksi.
* `DELETE /api/v1/admin/drawings/:fileName` — Moderasi/penghapusan file gambar proyektif tertentu.

## 14. Pemulihan Akun Lintas Perangkat
* `POST /api/v1/auth/recovery-code` (butuh auth) — Membuat kode pemulihan baru (`{ "recoveryCode": "NLR-XXXX-XXXX" }`), disimpan sebagai SHA-256 hash.
* `POST /api/v1/auth/recover` (tanpa auth, *rate-limited*) — Body `{ "recoveryCode": "NLR-XXXX-XXXX" }`, mengembalikan `{ "userId", "token", "expiresAt" }` baru untuk akun tersebut.

---

## 15. Phase 1 Endpoints — 5 Tiers / 55 Levels, 7 Cognitive Categories & Adaptive Engine (`D1–D4`)

Seluruh endpoint di bawah mengimplementasikan pemisahan ketat antara **Level Progression (`1..55`)**, **Adaptive Difficulty (`D1..D4`)**, dan **Reward System (`exp_events`)**, dengan mengecualikan `PROJECTIVE` dari jalur utama.

* `GET /api/v1/curriculum/categories` — Mengambil daftar 7 kategori kognitif jalur utama (`NUMERICAL`, `LOGICAL`, `VERBAL`, `ABSTRACT`, `SPATIAL`, `CONCENTRATION`, `PROBLEM_SOLVING`).
* `GET /api/v1/curriculum/tiers` — Mengambil definisi 5 Tier (`Foundation` 1–10, `Exploration` 11–20, `Analytical` 21–30, `Strategic` 31–42, `Professional` 43–55).
* `GET /api/v1/curriculum/levels?tierId=` — Mengambil konfigurasi terpusat 55 Level (distribusi kategori `categoryWeights`, `questionCount`, `minPassAccuracyPct`, `minDifficulty..maxDifficulty`, `isBossLevel`, `configVersion`).
* `GET /api/v1/curriculum/levels/:levelId` — Detail konfigurasi satu level (`level` & `tier`).
* `GET /api/v1/curriculum/progress` (butuh auth) — Mengambil posisi jalur utama, `skillStats`, `levelStatuses` (`LOCKED`, `AVAILABLE`, `IN_PROGRESS`, `COMPLETED`), `overallProgressPct`, dan `lastSession`.
* `GET /api/v1/curriculum/rewards?limit=30` (butuh auth) — Ringkasan EXP & riwayat mutasi ledger `exp_events`.
* `GET /api/v1/curriculum/content-package?levelId=` (butuh auth) — Mengambil paket konten offline untuk Level yang sudah terbuka beserta metadata evaluasi lokal.
* `GET /api/v1/curriculum/sessions/active` (butuh auth) — Mengambil sesi aktif (`CREATED` / `IN_PROGRESS`) milik pengguna untuk *resume*.
* `GET /api/v1/curriculum/sessions/:sessionId` (butuh auth) — Detail sesi beserta `savedAnswers` (tanpa membocorkan kunci jawaban selama sesi aktif).
* `POST /api/v1/curriculum/sessions` (butuh auth) — Memulai atau melanjutkan (`resumed: true`) sesi latihan `MAIN_LEVEL` atau `CATEGORY_PRACTICE` (otomatis mencegah sesi duplikat kecuali `forceNew: true`).
* `POST /api/v1/curriculum/sessions/:sessionId/answers` (butuh auth, idempoten) — Menyimpan jawaban per soal (`questionId`, `questionVersion`, `answer`, `status`: `VALID`|`SKIPPED`|`INVALID`, `responseDurationMs`) dan mentransisikan status ke `IN_PROGRESS`.
* `POST /api/v1/curriculum/sessions/:sessionId/abandon` (butuh auth) — Menandai sesi aktif sebagai `ABANDONED`.
* `POST /api/v1/curriculum/submit` (butuh auth, idempoten) — Menggabungkan jawaban tersimpan & payload akhir, mengevaluasi **Assessment Result** (`accuracyPct`, `categoryResults` 7 kategori + `sampleSufficient`), memperbarui Adaptive Engine `D1–D4`, Level Progression, dan EXP Ledger.
* `GET /api/v1/curriculum/sessions/:sessionId/result` (butuh auth) — Mengambil kembali hasil evaluasi sesi yang sudah selesai.

### Admin Curriculum & Adaptive Configuration
* `GET /api/v1/admin/curriculum` (`X-Admin-Key`) — Mengambil seluruh kategori (termasuk flag `isMainPath` untuk `PROJECTIVE`), 5 Tier, 55 Level, konfigurasi Adaptive Engine aktif, serta 30 `adaptive_evaluation_logs` terbaru.
* `PATCH /api/v1/admin/curriculum/adaptive-config` (`X-Admin-Key`) — Memperbarui dan mengaktifkan versi baru konfigurasi Adaptive Engine (`configVersion`, `minValidAnswers`, `windowSize`, `promoteThresholdPct`, `remedialThresholdPct`, `cooldownAnswersAfterChange`).
* `PATCH /api/v1/admin/curriculum/levels/:levelId` (`X-Admin-Key`) — Memperbarui parameter konfigurasi Level (`questionCount`, `categoryWeights`, `minPassAccuracyPct`, `minDifficulty`, `maxDifficulty`, `timeLimitSeconds`); menolak penyisipan `PROJECTIVE` ke jalur utama (`400 PROJECTIVE_EXCLUDED_FROM_MAIN_PATH`).
* `GET /api/v1/admin/curriculum/preview` (`X-Admin-Key`) — Simulator paket soal adaptif per `levelId` atau per `(category, difficulty)` beserta kunci jawaban & pembahasan.
