# PHASE 3 API CONTRACT — Adaptive Learning & Personalization

Semua endpoint memerlukan `Authorization: Bearer <token>`.

1. **`GET /api/v1/curriculum/analytics?range=7d|30d|all`**
   * Mengembalikan performa 7 kategori utama (`totalValidAnswers`, `correctAnswers`, `accuracyPct`, `avgResponseTimeMs`, `currentDifficulty`, `sampleSufficient`, `trendLabel`, `consistencyPct`), `recommendations`, `sequencingWeights`, dan `remedialPlan`.
2. **`GET /api/v1/curriculum/recommendations`**
   * Mengembalikan `recommendations`, `remedialPlan`, dan `sequencingWeights`.
3. **`POST /api/v1/curriculum/remedial/sessions`**
   * Body opsional: `{ "category": "SPATIAL" }`. Membuat sesi `mode = 'REMEDIAL'` pada difficulty saat ini tanpa menurunkan `highestUnlockedLevel`.
4. **`GET /api/v1/curriculum/history?range=7d|30d|all`**
   * Mengembalikan riwayat sesi selesai (`sessions`) dan `adaptiveHistory` (`adaptive_evaluation_logs`).
