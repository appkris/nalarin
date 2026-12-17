# Spesifikasi Onboarding, Tahap (Stage), dan UI/UX per Tahap — AppVkoTest

Dokumen ini melengkapi `01-architecture-blueprint.md`, `02-ui-ux-design-system.md`, dan `03-gamification-and-ui-plan.md`.
**Jika ada konflik, dokumen ini menang** untuk topik: onboarding, tahap (stage), pengaturan tahap, dan tema UI per tahap. Untuk topik lain, dokumen 01–03 tetap berlaku.

---

## 0. Prompt Pembuka untuk Agent

```text
Kamu mengerjakan proyek AppVkoTest (Backend Node.js + TypeScript + SQLite, Web Simulator, Android Kotlin + Jetpack Compose).
Baca berurutan: 01-architecture-blueprint.md, 02-ui-ux-design-system.md, 03-gamification-and-ui-plan.md, lalu 04-onboarding-stage-and-ui-spec.md.
Aturan kerja:
1. Kerjakan HANYA satu fase dari Bagian 11 per sesi, mulai dari Fase A. Jangan lompat fase.
2. Dokumen 04 menang jika bertentangan dengan 01-03 pada topik onboarding/tahap/tema UI.
3. Jangan menambah fitur di luar Bagian 12 (Di Luar Cakupan). Jangan mengumpulkan data gender.
4. Semua logika EXP, bintang, dan anti-farming memakai modul exp.ts yang sudah ada; jangan ditulis ulang.
5. Setiap fase selesai hanya jika semua kriteria penerimaan fase itu lulus dan `npm run build` serta `npm test` hijau.
6. Jika ada ambiguitas, pilih opsi paling sederhana yang sesuai dokumen, lalu catat asumsimu di bagian "Asumsi" pada ringkasan akhir.
Mulai dari Fase <A|B|C|D> sekarang.
```

---

## 1. Keputusan Final

* **Pilihan tahap:** Ditanyakan sekali di onboarding, disimpan di profil, bisa diubah di Pengaturan. Tidak ada pemilih tahap di Beranda.
* **Daftar tahap:** `SD`, `SMP`, `SMA`, `KULIAH`, `KERJA`.
* **Gender:** Tidak dikumpulkan.
* **Usia:** Disimpan sebagai tahun lahir (`birth_year`). Usia `< 19` tahun wajib alur persetujuan orang tua dan parental gate.
* **Progres level:** Disimpan per tahap `(user_id, stage, category, level)`.
* **EXP, lencana, riwayat:** Milik akun, tidak terpisah per tahap.
* **Pindah tahap:** Boleh maju atau mundur dengan jeda 30 hari. Perubahan kelas saja tidak kena jeda.
* **Sumber kebenaran tahap:** Backend. Klien JANGAN mengirim `stage` saat membuat sesi tes.
* **Tema UI:** Satu design system, lima tema tahap.

---

## 2–12. Ringkasan Spesifikasi

* **Bagian 2:** Skema `users`, `user_stage_state`, `stage_history`, migrasi `user_level_progress` PK `(user_id, stage, category, level)`, `test_sessions` (`stage`, `purpose`), serta aturan buka level (`L <= start_level` atau `L - 1` passed; `PROJECTIVE` selalu `start_level = 0`).
* **Bagian 3:** Saran tahap dari usia (6–12 SD, 13–15 SMP, 16–18 SMA, 19–23 KULIAH, ≥24 KERJA; tolak <6 atau >100), `start_level` default per kelas, tes penempatan 6 soal (`purpose = PLACEMENT`, tanpa EXP), jeda 30 hari (`409 STAGE_CHANGE_COOLDOWN`), `tierIndex` (0–3) & label tier per tahap.
* **Bagian 4–6:** Alur onboarding O1–O8, menu Ubah Tahap, dan kontrak API (`POST /api/v1/profile/onboarding`, `GET /api/v1/profile`, `PATCH /api/v1/profile/grade`, `POST /api/v1/profile/stage`, `POST /api/v1/tests/sessions`, `POST /api/v1/tests/submit`, `GET /api/v1/progress`).
* **Bagian 7–8:** `stage-config.ts` dan desain UI/UX per tahap (token terang & gelap, tipografi, nada bahasa, komponen, animasi, aksesibilitas).
* **Bagian 11–12:** Fase A (Backend), Fase B (Web Simulator: tema & onboarding), Fase C (Web Simulator: layar tes), Fase D (Android), serta batasan di luar cakupan.
