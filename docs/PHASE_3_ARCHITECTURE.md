# PHASE 3 ARCHITECTURE — Adaptive Learning & Personalization Engine

**Tanggal:** 12 Desember 2026  
**Prinsip:** *Evolve, Don't Rewrite* — Memanfaatkan data assessment Phase 2 dan Adaptive Engine Phase 1 (`D1–D4`) tanpa menduplikasi algoritma atau mengubah EXP Ledger.

---

## 1. Arsitektur Modular Phase 3

```text
[curriculum_answers + curriculum_sessions + user_skill_stats + adaptive_evaluation_logs]
        │
        ▼
[personalization-engine.ts]  (Pure Domain Functions — tanpa DB/HTTP)
  ├── computeCategoryAnalytics()      -> 7 kategori, sampleSufficient, trend, avgDurationMs
  ├── buildPersonalizedRecommendations() -> Alasan berbasis data, kategori & level tujuan, prioritas
  ├── computeAdaptiveSequencing()     -> Prioritas kategori terlemah tanpa menghilangkan kategori lain
  └── selectRemedialPlan()            -> Pilih kategori butuh remedial, tanpa menurunkan Level utama
        │
        ▼
[phase3-service.ts]  (Integrasi Repository + MySQL/SQLite)
  ├── GET  /api/v1/curriculum/analytics?range=7d|30d|all
  ├── GET  /api/v1/curriculum/recommendations
  ├── POST /api/v1/curriculum/remedial/sessions
  └── GET  /api/v1/curriculum/history?range=7d|30d|all
```

## 2. Aturan Inti Personalisasi & Keamanan Non-Diagnostik
1. **7 Kategori Utama:** `NUMERICAL`, `LOGICAL`, `VERBAL`, `ABSTRACT`, `SPATIAL`, `CONCENTRATION`, `PROBLEM_SOLVING`. `PROJECTIVE` dikecualikan 100%.
2. **Sample Sufficiency:** Kategori dengan `validAnswers < minValidAnswers` (default `10`) ditandai `sampleSufficient = false` dengan label `"Data Belum Cukup"` — tidak boleh disimpulkan sebagai kelemahan permanen.
3. **Label Non-Diagnostik:** Menggunakan label ramah pengguna: `"Menunjukkan Peningkatan"`, `"Stabil"`, `"Perlu Latihan"`, dan `"Data Belum Cukup"`. Tidak ada klaim IQ atau diagnosis klinis.
4. **Independensi Remedial:** Sesi remedial (`mode = 'REMEDIAL'`) melatih kategori yang butuh penguatan pada difficulty `D1–D4` sesuai Adaptive Engine Phase 1, **tanpa** menurunkan `highestUnlockedLevel` dan **tanpa** mengubah aturan EXP Ledger (`exp_events`).
