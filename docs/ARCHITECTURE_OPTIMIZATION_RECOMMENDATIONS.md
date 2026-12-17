# Architecture Optimization Recommendations

Dokumen ini berisi rekomendasi optimalisasi arsitektur, keamanan, performa, dan *maintainability* tanpa mengubah stack teknologi utama (Node.js + TypeScript, MySQL, Kotlin + Jetpack Compose + SQLite).

---

## 1. Keamanan & Autentikasi (Prioritas Tertinggi)
1. **Pisahkan Registrasi Cloud & Device Linking:**
   - Hapus `existingUserId` dari `POST /api/v1/auth/register`.
   - Sediakan endpoint `POST /api/v1/account/link-device` yang dilindungi `requireAuth` agar hanya pemilik token perangkat yang sah yang dapat menautkan akunnya ke akun cloud.
2. **Server-Side Admin RBAC:**
   - Jangan pernah membaca role admin dari header `X-Admin-Role`.
   - Gunakan pemetaan `ADMIN_KEY` atau tabel/JWT admin di sisi server untuk menentukan apakah caller adalah `SUPER_ADMIN`, `CONTENT_EDITOR`, atau `VIEWER`.
   - Hapus fallback `'dev-admin-key'` dari kode produksi; wajibkan `ADMIN_KEY` di environment variable.
3. **Sanitasi Error & Input:**
   - Pada `sendError()` (`backend/src/index.ts:106`), log stack trace di server dan kirimkan pesan generik (`"Internal server error"`) ke klien untuk error 500.
   - Validasi parameter `level` pada upload gambar projective sebagai integer `0..10`.

## 2. Integritas Database & Konkurensi MySQL
1. **Locking Konsisten untuk Idempotency & Anti-Deadlock:**
   - Gunakan `SELECT ... FROM curriculum_sessions WHERE session_id = ? FOR UPDATE` di awal transaksi submit sesi pada `mysql-phase1-repository.ts`.
   - Urutkan `categories.sort()` sebelum mengunci `user_skill_stats` dengan `FOR UPDATE` untuk mencegah *lock-order inversion deadlock*.
2. **Efisiensi Query:**
   - Batasi query histori `curriculum_answers` di `mysql-phase1-repository.ts:237-243` dengan `LIMIT` (misalnya `ORDER BY id DESC LIMIT 200`, lalu balikkan urutannya di memori) agar performa tidak menurun seiring bertambahnya data pengguna.
   - Gunakan batched multi-row `INSERT IGNORE` untuk menyimpan `curriculum_answers`.
3. **Konsistensi Migrasi:**
   - Lengkapi `002_phase2_learning_engine_down.sql` agar men-drop 5 kolom yang ditambahkan pada Phase 2.

## 3. Arsitektur Android & Sinkronisasi Offline-First
1. **Perbaikan Outbox Sync:**
   - Simpan payload JSON lengkap (sessionId, levelId, answers, timestamps) ke `sync_outbox` saat offline submit.
   - Pada `syncOutboxBatch()`, periksa `SyncBatchResponse` per `eventId` sehingga hanya event yang benar-benar diterima server yang ditandai `SYNCED`.
2. **Null-Safety & Non-Blocking I/O:**
   - Ganti `.first { ... }` di `LearningEngineRepository.kt` dan `LearningEngineViewModel.kt` dengan `.firstOrNull { ... }` + fallback aman.
   - Ubah `KeystoreTokenStore.logout()` menjadi `suspend fun` di `Dispatchers.IO` untuk menghindari `runBlocking` pada Main thread.
   - Teruskan callback `onCompleted` pada kasus timeout soal terakhir di `TestPlayViewModel.kt`.
3. **Dependency Lifecycle:**
   - Pindahkan inisialisasi `OkHttpClient`, `Retrofit`, `LearningLocalDatabase`, dan Repository dari `MainActivity.onCreate()` ke `Application` class (atau singleton container sederhana) agar tidak dibuat ulang setiap *configuration change* (rotasi layar).

## 4. Performa & Maintainability Backend
1. **Async File I/O & Pagination:**
   - Ganti `fs.*Sync` di `backend/src/index.ts` dengan `fs.promises`.
   - Tambahkan `LIMIT/OFFSET` pada `listCmsQuestions` dan `/api/v1/admin/drawings`.
2. **Modularisasi Router:**
   - Pecah `backend/src/index.ts` (858 baris) menjadi modul router (`auth.routes.ts`, `curriculum.routes.ts`, `admin.routes.ts`, `sync.routes.ts`).
