# Final Validation Checklist

Daftar pemeriksaan yang wajib dijalankan setelah seluruh perbaikan pada `PREVENTIVE_FIX_ROADMAP.md` selesai diimplementasikan.

## 1. Security & Access Control
- [ ] `POST /api/v1/auth/register` menolak atau mengabaikan `existingUserId` dari request tanpa autentikasi.
- [ ] Endpoint admin CMS/Audit Log menentukan role dari server-side, bukan dari header `X-Admin-Role`.
- [ ] Server gagal start atau menolak request admin jika `ADMIN_KEY` tidak dikonfigurasi.
- [ ] Upload gambar projective memvalidasi `level` sebagai integer `0..10`.
- [ ] Error 500 tidak membocorkan stack trace atau detail SQL ke klien.

## 2. Backend & MySQL Concurrency
- [ ] `npm run build` (`tsc`) lulus tanpa error.
- [ ] Seluruh `57+` automated tests backend lulus (`0 fail`).
- [ ] Uji submit sesi bersamaan (concurrent requests dengan `sessionId` sama) hanya memproses Adaptive Engine dan EXP Ledger **tepat satu kali**.
- [ ] Tidak ada deadlock saat dua transaksi mengunci beberapa kategori `user_skill_stats` secara bersamaan.
- [ ] Script rollback `002_phase2_learning_engine_down.sql` bersih mengembalikan skema Phase 2.

## 3. Cognitive & Adaptive Engine
- [ ] Tidak ada soal duplikat dalam satu sesi untuk kategori berbasis pool (`LOGICAL`, `VERBAL`, `SPATIAL`, `PROBLEM_SOLVING`).
- [ ] `PROJECTIVE` tetap dikecualikan dari kelulusan 55 level, Adaptive Engine, dan analytics utama.

## 4. Android & Offline Sync (di Android Studio)
- [ ] Gradle Sync & Build (`AssembleDebug`) berhasil tanpa error.
- [ ] Seluruh unit test Android (`Phase1AdaptiveAndProgressionTest`, `Phase2LearningEngineTest`, `Phase3PersonalizationTest`) lulus.
- [ ] Outbox sync menyimpan payload JSON lengkap dan hanya menandai `SYNCED` untuk event yang dikonfirmasi sukses oleh backend.
- [ ] Aplikasi tidak crash jika `levelId` tidak ditemukan di katalog lokal.
- [ ] Timeout pada soal terakhir tetap mengarahkan pengguna ke layar hasil.
- [ ] `logout()` tidak memblokir Main thread.
