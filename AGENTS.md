# AGENTS.md — Project Brain (`appvkotest`)

Dokumen ini adalah **"Otak" (konteks utama)** bagi AI Agent dan developer agar setiap sesi pengembangan selalu selaras, konsisten, dan menghasilkan kode yang *production-ready*.

---

## 0. Aturan Kerja Utama (Agent Rules)
- **Android Build & Compile**: Jangan menjalankan `gradlew` / Gradle build dari terminal. Fokus hanya pada penulisan kode, logika, pengembangan fitur, dan perbaikan. Kompilasi & build Android dilakukan oleh user di **Android Studio**.
- **Backend**: Perubahan di `backend/` dapat diuji langsung menggunakan script/test yang tersedia di `backend/package.json`.
- **Single Source of Truth**: Selalu rujuk dokumen di `docs/` sebelum membuat perubahan arsitektur, UI, atau kontrak API:
  - [01-architecture-blueprint.md](docs/01-architecture-blueprint.md)
  - [02-ui-ux-design-system.md](docs/02-ui-ux-design-system.md)
  - [03-gamification-and-ui-plan.md](docs/03-gamification-and-ui-plan.md)
  - [04-onboarding-stage-and-ui-spec.md](docs/04-onboarding-stage-and-ui-spec.md)
  - [05-api-contract.md](docs/05-api-contract.md)
  - [06-admin-dashboard-plan-and-roadmap.md](docs/06-admin-dashboard-plan-and-roadmap.md)
  - [PRD_Platform_Latihan_Kognitif_Android.md](docs/PRD_Platform_Latihan_Kognitif_Android.md)
  - [PHASE_1_IMPLEMENTATION_REPORT.md](docs/PHASE_1_IMPLEMENTATION_REPORT.md)

---

## 1. Definisi MVP & User Flow
> *Status: Draft / Perlu dilengkapi bersama user*

### Fitur Inti MVP
- [ ] **Onboarding & Auth**: ...
- [ ] **Core Learning / Quiz Flow**: ...
- [ ] **Gamification (XP, Streak, Level, dll.)**: ...
- [ ] **Admin / Content Management (Backend)**: ...

### User Flow Utama
```text
[Splash/Onboarding] -> [Auth] -> [Home/Dashboard] -> [Lesson/Quiz] -> [Result & Gamification]
```

---

## 2. Tech Stack & Konvensi

### Android (`android/`)
- **Bahasa & UI**: Kotlin, Jetpack Compose
- **Struktur Paket**: `com.appvkotest`
  - `data/` — Repository, API client, DTO, local storage
  - `domain/` — Model domain, use case / business logic
  - `ui/` — Screens, components, theme, state/ViewModel
- **Konvensi**:
  - Gunakan *unidirectional data flow* (State + Event/Intent).
  - Pisahkan komponen UI yang reusable di `ui/components/`.
  - Hindari hardcoded string/warna; gunakan theme & design system dari `docs/02-ui-ux-design-system.md`.

### Backend (`backend/`)
- **Runtime & Bahasa**: Node.js, TypeScript (`src/`, `data/`, `public/`)
- **Konvensi**:
  - Semua endpoint harus mengikuti kontrak di `docs/05-api-contract.md`.
  - Validasi input di layer route/controller, logika bisnis di service.
  - Format error & response harus konsisten.

---

## 3. Chunking (Pemecahan Tugas)
Setiap fitur besar dipecah menjadi **chunk kecil yang independen** sebelum dikerjakan:
- **Ukuran Chunk**: 1 screen / 1 endpoint / 1 modul logika.
- **Format Checklist Chunk**:
  1. Tujuan & *Definition of Done* (DoD).
  2. File yang terdampak.
  3. Edge case & validasi yang harus ditangani.

### Backlog Chunk Aktif
- [ ] *(Tambahkan chunk yang sedang/akan dikerjakan di sini)*

---

## 4. Iterasi & Debugging
Alur kerja standar per chunk:
1. **Implementasi**: Tulis kode sesuai konvensi.
2. **Verifikasi**:
   - *Backend*: Jalankan test (`npm test` / test spesifik).
   - *Android*: Review statis (import, tipe data, null-safety, state) lalu serahkan ke user untuk build/run di Android Studio.
3. **Debugging**: Jika ada error dari Android Studio / logcat / test, perbaiki akar masalahnya (bukan workaround).

---

## 5. Refactoring & Pembersihan (The Final Polish)
Dilakukan setelah chunk/fitur selesai dan berjalan:
- [ ] Hapus *dead code*, import tidak terpakai, dan log debug.
- [ ] Ekstrak logika/UI yang terduplikasi menjadi helper/komponen bersama.
- [ ] Pastikan semua edge case (loading, empty state, error state, offline) tertangani.
- [ ] Update `docs/` atau file ini jika ada perubahan kontrak/arsitektur.
