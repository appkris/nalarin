window.STAGE_UI_CONFIG = {
  STAGE_ORDER: ['SD', 'SMP', 'SMA', 'KULIAH', 'KERJA'],
  STAGES: {
    SD: { label: 'SD', sub: 'Kelas 1–6', grades: [1, 2, 3, 4, 5, 6], tiers: ['Tingkat 1', 'Tingkat 2', 'Tingkat 3', 'Tingkat 4'], tierIcons: null, celebration: 'ringan' },
    SMP: { label: 'SMP', sub: 'Kelas 7–9', grades: [7, 8, 9], tiers: ['Tingkat 1', 'Tingkat 2', 'Tingkat 3', 'Tingkat 4'], tierIcons: null, celebration: 'ringan' },
    SMA: { label: 'SMA', sub: 'Kelas 10–12', grades: [10, 11, 12], tiers: ['Tingkat 1', 'Tingkat 2', 'Tingkat 3', 'Tingkat 4'], tierIcons: null, celebration: 'ringan' },
    KULIAH: { label: 'Kuliah', sub: 'Mahasiswa', grades: [], tiers: ['Tingkat 1', 'Tingkat 2', 'Tingkat 3', 'Tingkat 4'], tierIcons: null, celebration: 'ringan' },
    KERJA: { label: 'Kerja', sub: 'Profesional', grades: [], tiers: ['Tingkat 1', 'Tingkat 2', 'Tingkat 3', 'Tingkat 4'], tierIcons: null, celebration: 'ringan' }
  },
  VOICE_TEXT: {
    DEFAULT: {
      greeting: (n) => `Selamat datang, ${n}. Pilih modul latihan untuk memulai.`,
      pass: 'Level selesai. Level berikutnya telah terbuka.',
      fail: 'Belum mencapai batas lulus (70%). Anda dapat mengulang kapan saja.',
      tierUp: (t) => `Peringkat profil meningkat: ${t}.`,
      stageUp: (s) => `Tahap latihan diperbarui ke ${s}.`,
      catDesc: {
        COGNITIVE: 'Penalaran logis, pola bilangan, dan analisis',
        ACCURACY: 'Ketelitian pengamatan dan konsistensi fokus',
        PROJECTIVE: 'Ekspresi visual bebas non-evaluatif',
        SITUATIONAL: 'Asesmen pengambilan keputusan dan perilaku'
      }
    }
  },
  AVATARS: ['A', 'B', 'C', 'D', 'E', 'F']
};
