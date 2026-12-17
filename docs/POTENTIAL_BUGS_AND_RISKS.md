# Potential Bugs and Risks Register

Daftar temuan berdasarkan tingkat keparahan (**CRITICAL**, **HIGH**, **MEDIUM**, **LOW**, **INFORMATIONAL**) beserta klasifikasi (**Confirmed issue**, **Potential issue**, **Improvement**).

---

## CRITICAL

### [AUD-001] Unauthenticated Account Takeover via `existingUserId`
- **Kategori:** Security / Auth
- **Status:** Confirmed issue
- **Lokasi:** `backend/src/index.ts:637-653`, `backend/src/domain/phase4-sync-service.ts:69-94`
- **Masalah:** `POST /api/v1/auth/register` tidak memerlukan autentikasi dan langsung meneruskan `existingUserId` dari `req.body` ke `registerCloudAccount()`. Penyerang dapat mendaftarkan email/password baru dengan `existingUserId` milik pengguna lain dan langsung mendapatkan token akses untuk akun tersebut.
- **Solusi:** Hapus `existingUserId` dari `/api/v1/auth/register`. Buat endpoint terautentikasi khusus (mis. `POST /api/v1/account/link-device` dengan `requireAuth`) untuk menautkan perangkat lokal ke akun cloud.
- **Risiko Perubahan:** Rendah (hanya memengaruhi alur registrasi/linking).

### [AUD-002] Client-Controlled Admin RBAC (`X-Admin-Role` Privilege Escalation)
- **Kategori:** Security / Admin Console
- **Status:** Confirmed issue
- **Lokasi:** `backend/src/index.ts:724,733,742,751`, `backend/src/domain/phase6-admin-service.ts:41-45`
- **Masalah:** Endpoint Admin CMS dan Audit Log mengambil role dari header `req.headers['x-admin-role']`, dan `resolveAdminRole()` men-default ke `'SUPER_ADMIN'` jika kosong/tidak dikenal. Klien yang memiliki `ADMIN_KEY` dapat memalsukan role apa pun.
- **Solusi:** Tentukan role admin di sisi server (dari sesi/JWT admin atau pemetaan `ADMIN_KEY` ke role), bukan dari header klien.
- **Risiko Perubahan:** Rendah.

---

## HIGH

### [AUD-003] Hardcoded Admin Key Fallback (`dev-admin-key`)
- **Kategori:** Security / Configuration
- **Status:** Confirmed issue
- **Lokasi:** `backend/src/index.ts:143`
- **Masalah:** Jika `NODE_ENV` tidak disetel ke `'production'`, sistem menggunakan `'dev-admin-key'` sebagai kunci admin.
- **Solusi:** Wajibkan `ADMIN_KEY` di environment variable atau fail-closed jika kosong.

### [AUD-004] Non-Locking Idempotency Check pada MySQL Session Submit
- **Kategori:** Database / Concurrency
- **Status:** Confirmed issue
- **Lokasi:** `backend/src/db/mysql-phase1-repository.ts:177-184`
- **Masalah:** Query `SELECT result_json FROM curriculum_sessions WHERE session_id = ? AND submitted_at IS NOT NULL` tidak menggunakan `FOR UPDATE`. Dua request submit bersamaan dapat lolos dari pengecekan dan sama-sama mengeksekusi `evaluateAdaptiveDifficulty` serta menaikkan `answers_since_last_change` dua kali.
- **Solusi:** Kunci baris `curriculum_sessions` dengan `FOR UPDATE` di awal transaksi.

### [AUD-005] Potential Deadlock dari Unsorted `FOR UPDATE` Locks
- **Kategori:** Database / Concurrency
- **Status:** Potential issue
- **Lokasi:** `backend/src/db/mysql-phase1-repository.ts:227-234`
- **Masalah:** `user_skill_stats` dikunci per kategori sesuai urutan kemunculan jawaban. Dua transaksi bersamaan dengan urutan kategori berbeda dapat menyebabkan deadlock.
- **Solusi:** Urutkan array `categories.sort()` sebelum melakukan `SELECT ... FOR UPDATE`.

### [AUD-006] Android Outbox Payloads Kosong (`{}`) & Batch Response Diabaikan
- **Kategori:** Android / Sync
- **Status:** Confirmed issue
- **Lokasi:** `android/app/src/main/java/com/appvkotest/data/LearningEngineRepository.kt:88-90, 499-503`
- **Masalah:** Event outbox (`SESSION_SUBMITTED`, `ASSESSMENT_EVALUATED`, `REWARD_PENDING`) disimpan dengan `payloadJson = "{}"`. Selain itu, `syncOutboxBatch` menandai semua event `SYNCED` tanpa memeriksa status per-event di `SyncBatchResponse`.
- **Solusi:** Serialisasikan payload JSON lengkap (sessionId, levelId, answers, timestamps) ke outbox dan proses `SyncBatchResponse` per `eventId`.

### [AUD-007] `CONFLICT_IGNORE` pada `local_answers` Mengabaikan Update Jawaban
- **Kategori:** Android / SQLite
- **Status:** Confirmed issue
- **Lokasi:** `android/app/src/main/java/com/appvkotest/data/local/LearningLocalDatabase.kt:273, 303`
- **Masalah:** `insertWithOnConflict(..., SQLiteDatabase.CONFLICT_IGNORE)` pada `local_answers` membuat perubahan jawaban untuk soal yang sama diabaikan diam-diam.
- **Solusi:** Gunakan `CONFLICT_REPLACE` atau metode `UPDATE` eksplisit jika jawaban boleh diubah sebelum submit.

### [AUD-008] Unsafe `.first { ... }` Crash pada Missing `levelId`
- **Kategori:** Android / Stability
- **Status:** Confirmed issue
- **Lokasi:** `LearningEngineRepository.kt:385`, `LearningEngineViewModel.kt:102, 118`
- **Masalah:** Memanggil `.first { it.levelId == lvId }` akan melempar `NoSuchElementException` jika `levelId` tidak ada di `CurriculumCatalog.levels`.
- **Solusi:** Gunakan `.firstOrNull { ... }` dengan fallback yang aman.

### [AUD-009] Path Traversal / Unvalidated `level` pada Upload Gambar Projective
- **Kategori:** Security / File System
- **Status:** Potential issue
- **Lokasi:** `backend/src/index.ts:332-337`
- **Masalah:** `level` dari `req.body` langsung disisipkan ke nama file `${req.authUserId}-lv${level}-${Date.now()}.png` tanpa validasi integer.
- **Solusi:** Validasi `level` sebagai integer `0..10` sebelum membentuk path file.

### [AUD-010] Missing Pagination pada `/api/v1/admin/drawings` & `listCmsQuestions`
- **Kategori:** Performance / Scalability
- **Status:** Confirmed issue
- **Lokasi:** `backend/src/index.ts:437-461`, `backend/src/domain/phase6-admin-service.ts:75-78`
- **Masalah:** Membaca seluruh direktori `uploads/drawings` + `statSync` semua file, serta `SELECT * FROM cms_questions` tanpa `LIMIT/OFFSET`.
- **Solusi:** Tambahkan parameter `limit` dan `offset` pada query SQL dan batasi pembacaan file sebelum `statSync`.

---

## MEDIUM

### [AUD-011] `KeystoreTokenStore.logout()` Memanggil `runBlocking`
- **Kategori:** Android / Performance (ANR Risk)
- **Status:** Confirmed issue
- **Lokasi:** `android/app/src/main/java/com/appvkotest/data/TokenStore.kt:54-59`
- **Masalah:** `runBlocking` pada `logout()` dapat memblokir Main thread jika dipanggil dari UI.
- **Solusi:** Jadikan `logout()` sebagai `suspend fun` dan jalankan di `Dispatchers.IO`.

### [AUD-012] Duplicate Question Selection dalam Satu Sesi
- **Kategori:** Cognitive Engine
- **Status:** Confirmed issue
- **Lokasi:** `backend/src/domain/cognitive-generator.ts:578-583`, `backend/src/domain/phase1-service.ts:686-688`
- **Masalah:** Soal dari pool (`LOGICAL`, `VERBAL`, `SPATIAL`, `PROBLEM_SOLVING`) dipilih secara independen per `qIdx` tanpa melacak soal yang sudah terpilih di sesi tersebut.
- **Solusi:** Lacak indeks/ID soal yang sudah digunakan dalam satu sesi agar tidak duplikat.

### [AUD-013] Last-Question Timeout di `TestPlayViewModel` Menghilangkan Navigasi
- **Kategori:** Android / UI Flow
- **Status:** Confirmed issue
- **Lokasi:** `android/app/src/main/java/com/appvkotest/ui/TestPlayViewModel.kt:119`
- **Masalah:** `answerCurrentQuestion("TIMEOUT")` dipanggil tanpa callback `onCompleted`, sehingga jika waktu habis di soal terakhir, user tidak otomatis diarahkan ke layar hasil.
- **Solusi:** Simpan atau teruskan callback `onCompleted` saat timer habis.

### [AUD-014] Incomplete Phase 2 Down Migration (`002_phase2_learning_engine_down.sql`)
- **Kategori:** Database / Migration
- **Status:** Confirmed issue
- **Lokasi:** `backend/migrations/002_phase2_learning_engine_down.sql:1-6`
- **Masalah:** Tidak menghapus 5 kolom yang ditambahkan oleh `runMySqlPhase2MigrationUp`.
- **Solusi:** Tambahkan `ALTER TABLE ... DROP COLUMN` pada script down.

### [AUD-015] Internal Error Message Leakage & Sync File I/O
- **Kategori:** Security & Performance
- **Status:** Confirmed issue
- **Lokasi:** `backend/src/index.ts:106, 333-488`
- **Masalah:** `sendError` membocorkan `err.message` ke klien, dan handler menggunakan `fs.*Sync`.
- **Solusi:** Gunakan pesan error generik di production dan ganti ke `fs.promises`.

### [AUD-016] Unbounded Historical Query & Missing FK `current_level`
- **Kategori:** Database / Performance & Integrity
- **Status:** Improvement / Potential issue
- **Lokasi:** `mysql-phase1-repository.ts:237-243`, `001_phase1_mysql_up.sql:206-218`
- **Masalah:** Query seluruh histori jawaban tanpa `LIMIT`, dan `user_main_progress.current_level` belum memiliki FK ke `levels(level_id)`.

---

## LOW & INFORMATIONAL

- **[AUD-017 | LOW]** `backend/src/index.ts` (858 baris) perlu dipecah menjadi router modular.
- **[AUD-018 | LOW]** `authRateMap` di `backend/src/index.ts:109-120` perlu pembersihan berkala.
- **[AUD-019 | LOW]** `generateAdaptiveLevelPacket` (`cognitive-generator.ts:566-568`) diam-diam fallback jika `categoryWeights` berisi kategori non-main.
- **[AUD-020 | LOW]** Tipe kolom timestamp campuran (`DATETIME` vs `VARCHAR(40)`) di beberapa tabel MySQL.
- **[AUD-021 | LOW]** `LearningLocalDatabase.onUpgrade` masih kosong dan belum ada pruning untuk `sync_outbox` yang sudah `SYNCED`.
