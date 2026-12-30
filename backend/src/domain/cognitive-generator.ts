import {
  CognitiveCategory,
  COGNITIVE_CATEGORIES,
  DifficultyLevel,
  isMainCognitiveCategory,
  LevelConfiguration,
} from './model';
import { allocateQuestionsByCategory } from './tier-config';

export interface CognitiveQuestion {
  id: string;
  category: CognitiveCategory;
  difficulty: DifficultyLevel;
  levelId: number | null;
  type: 'MULTIPLE_CHOICE' | 'TIMED_CONCENTRATION';
  promptText: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
  estimatedTimeSeconds: number;
  contentVersion: string;
}

export const QUESTION_CONTENT_VERSION = 'qgen-v1.0';

function hashSeed(seed: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createRng(seed: string): () => number {
  let a = hashSeed(seed) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randInt(rng: () => number, min: number, max: number): number {
  return Math.floor(rng() * (max - min + 1)) + min;
}

function shuffle<T>(rng: () => number, arr: readonly T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function numericOptions(rng: () => number, answer: number, spread = 5): string[] {
  const set = new Set<number>();
  let guard = 0;
  while (set.size < 3 && guard < 50) {
    guard++;
    const delta = randInt(rng, -spread, spread);
    if (delta !== 0 && answer + delta >= 0) {
      set.add(answer + delta);
    }
  }
  let fallback = 1;
  while (set.size < 3) {
    set.add(answer + fallback);
    fallback++;
  }
  return shuffle(rng, [String(answer), ...Array.from(set).map(String)]);
}

function diffRank(d: DifficultyLevel): 1 | 2 | 3 | 4 {
  return d === 'D1' ? 1 : d === 'D2' ? 2 : d === 'D3' ? 3 : 4;
}

function genNumerical(rng: () => number, id: string, diff: DifficultyLevel, levelId: number | null): CognitiveQuestion {
  const r = diffRank(diff);
  if (r === 1) {
    const start = randInt(rng, 2, 15);
    const step = randInt(rng, 2, 6);
    const seq = [start, start + step, start + step * 2, start + step * 3];
    const ans = start + step * 4;
    return {
      id,
      category: 'NUMERICAL',
      difficulty: diff,
      levelId,
      type: 'MULTIPLE_CHOICE',
      promptText: `Tentukan bilangan berikutnya pada deret: ${seq.join(', ')}, ...`,
      options: numericOptions(rng, ans, 4),
      correctAnswer: String(ans),
      explanation: `Pola penjumlahan tetap +${step}, sehingga ${seq[3]} + ${step} = ${ans}.`,
      estimatedTimeSeconds: 25,
      contentVersion: QUESTION_CONTENT_VERSION,
    };
  }
  if (r === 2) {
    const start = randInt(rng, 2, 10);
    const base = randInt(rng, 2, 4);
    const seq = [start, start + base, start + base * 3, start + base * 6];
    const ans = start + base * 10;
    return {
      id,
      category: 'NUMERICAL',
      difficulty: diff,
      levelId,
      type: 'MULTIPLE_CHOICE',
      promptText: `Tentukan suku ke-5 dari deret bertingkat: ${seq.join(', ')}, ...`,
      options: numericOptions(rng, ans, 6),
      correctAnswer: String(ans),
      explanation: `Selisih bertambah bertingkat (+${base}, +${base * 2}, +${base * 3}, +${base * 4}), sehingga ${seq[3]} + ${base * 4} = ${ans}.`,
      estimatedTimeSeconds: 35,
      contentVersion: QUESTION_CONTENT_VERSION,
    };
  }
  if (r === 3) {
    const a = randInt(rng, 3, 12);
    const d1 = randInt(rng, 4, 9);
    const d2 = randInt(rng, 2, 5);
    const seq = [a, a + d1, a + d1 - d2, a + 2 * d1 - d2];
    const ans = a + 2 * d1 - 2 * d2;
    return {
      id,
      category: 'NUMERICAL',
      difficulty: diff,
      levelId,
      type: 'MULTIPLE_CHOICE',
      promptText: `Analisis pola bergantian berikut: ${seq.join(', ')}, ...`,
      options: numericOptions(rng, ans, 7),
      correctAnswer: String(ans),
      explanation: `Operasi bergantian +${d1} lalu -${d2}, sehingga bilangan berikutnya adalah ${seq[3]} - ${d2} = ${ans}.`,
      estimatedTimeSeconds: 40,
      contentVersion: QUESTION_CONTENT_VERSION,
    };
  }
  const s = randInt(rng, 2, 5);
  const offset = randInt(rng, 1, 4);
  const n2 = s * 2 + offset;
  const n3 = n2 * 2 + offset;
  const n4 = n3 * 2 + offset;
  const ans = n4 * 2 + offset;
  return {
    id,
    category: 'NUMERICAL',
    difficulty: diff,
    levelId,
    type: 'MULTIPLE_CHOICE',
    promptText: `Tentukan nilai selanjutnya dari deret majemuk: ${s}, ${n2}, ${n3}, ${n4}, ...`,
    options: numericOptions(rng, ans, 12),
    correctAnswer: String(ans),
    explanation: `Setiap suku dikali 2 lalu ditambah ${offset} (${n4} × 2 + ${offset} = ${ans}).`,
    estimatedTimeSeconds: 45,
    contentVersion: QUESTION_CONTENT_VERSION,
  };
}

const LOGICAL_POOL: Record<DifficultyLevel, Array<{ p: string; a: string; d: string[]; e: string }>> = {
  D1: [
    {
      p: 'Semua burung memiliki sayap. Merpati adalah burung. Kesimpulan yang benar adalah...',
      a: 'Merpati memiliki sayap',
      d: ['Semua pemilik sayap adalah merpati', 'Merpati tidak bersayap', 'Merpati hidup di air'],
      e: 'Silogisme kategoris dasar: semua A adalah B; X adalah A; maka X adalah B.',
    },
    {
      p: 'Jika lampu hijau menyala, kendaraan berjalan. Saat ini lampu hijau menyala. Maka...',
      a: 'Kendaraan berjalan',
      d: ['Kendaraan berhenti', 'Lampu merah menyala', 'Tidak dapat disimpulkan'],
      e: 'Modus ponens: jika P maka Q; P terjadi; maka Q terjadi.',
    },
  ],
  D2: [
    {
      p: 'Jika latihan dilakukan konsisten, akurasi meningkat. Akurasi Budi tidak meningkat. Kesimpulan sah adalah...',
      a: 'Budi tidak berlatih secara konsisten',
      d: ['Budi berlatih terlalu keras', 'Soal selalu berubah', 'Budi pasti lulus'],
      e: 'Modus tollens: jika P maka Q; bukan Q; maka bukan P.',
    },
    {
      p: 'Sebagian peneliti adalah dosen. Semua dosen memiliki nomor induk pengajar. Maka...',
      a: 'Sebagian peneliti memiliki nomor induk pengajar',
      d: ['Semua peneliti adalah dosen', 'Tidak ada peneliti yang dosen', 'Semua pemilik nomor induk adalah peneliti'],
      e: 'Peneliti yang berstatus dosen otomatis memiliki nomor induk pengajar.',
    },
  ],
  D3: [
    {
      p: 'Tidak ada sistem terenkripsi yang menyimpan sandi dalam teks polos. Modul Auth adalah sistem terenkripsi. Maka...',
      a: 'Modul Auth tidak menyimpan sandi dalam teks polos',
      d: ['Sebagian sandi di Modul Auth teks polos', 'Semua sistem adalah Modul Auth', 'Modul Auth tidak aman'],
      e: 'Karena himpunan sistem terenkripsi terpisah penuh dari penyimpanan teks polos, Modul Auth tidak menyimpan teks polos.',
    },
    {
      p: 'Jika proyek disetujui maka dana cair. Jika dana cair maka riset dimulai. Riset belum dimulai. Kesimpulan valid adalah...',
      a: 'Proyek belum disetujui',
      d: ['Dana sudah cair', 'Proyek sudah disetujui', 'Riset selesai lebih cepat'],
      e: 'Silogisme hipotetis + modus tollens: P → Q → R dan ¬R menghasilkan ¬P.',
    },
  ],
  D4: [
    {
      p: 'Semua kandidat lolos tahap akhir menguasai logika DAN numerik. Rina tidak menguasai numerik tetapi menguasai logika. Maka...',
      a: 'Rina tidak lolos tahap akhir',
      d: ['Rina lolos tahap akhir karena menguasai logika', 'Semua penguasa logika lolos', 'Rina tidak menguasai logika'],
      e: 'Syarat konjungsi (logika DAN numerik) gagal jika salah satu komponen bernilai salah.',
    },
    {
      p: 'Hanya anggota tim inti yang memegang kunci server. Sebagian analis bukan anggota tim inti. Kesimpulan yang PASTI benar adalah...',
      a: 'Sebagian analis tidak memegang kunci server',
      d: ['Tidak ada analis yang memegang kunci server', 'Semua anggota tim inti adalah analis', 'Semua pemegang kunci adalah analis'],
      e: '"Hanya A yang B" berarti B → A (pemegang kunci pasti tim inti). Analis yang bukan tim inti pasti tidak memegang kunci.',
    },
  ],
};

const VERBAL_POOL: Record<DifficultyLevel, Array<{ p: string; a: string; d: string[]; e: string }>> = {
  D1: [
    {
      p: 'KOMPAS : ARAH = JAM : ...',
      a: 'Waktu',
      d: ['Jarak', 'Suhu', 'Berat'],
      e: 'Hubungan fungsi alat ukur/penunjuk: kompas menunjukkan arah, jam menunjukkan waktu.',
    },
    {
      p: 'Pilih kata yang berlawanan makna (antonim) dengan "STABIL":',
      a: 'Fluktuatif',
      d: ['Konsisten', 'Tetap', 'Seimbang'],
      e: 'Stabil berarti mantap/tidak berubah, sedangkan fluktuatif berarti naik-turun tidak tetap.',
    },
  ],
  D2: [
    {
      p: 'AKAR : TUMBUHAN = FONDASI : ...',
      a: 'Bangunan',
      d: ['Atap', 'Jendela', 'Halaman'],
      e: 'Akar menopang tumbuhan dari bawah, sebagaimana fondasi menopang bangunan.',
    },
    {
      p: 'Pilih persamaan makna (sinonim) yang paling tepat untuk "VALID":',
      a: 'Sahih',
      d: ['Ragu', 'Semu', 'Bias'],
      e: 'Dalam bahasa Indonesia baku, padanan kata valid adalah sahih.',
    },
  ],
  D3: [
    {
      p: 'HIPOTESIS : EKSPERIMEN = RANCANGAN : ...',
      a: 'Implementasi',
      d: ['Arsip', 'Ringkasan', 'Penghapusan'],
      e: 'Hipotesis diuji/dibuktikan melalui eksperimen; rancangan diwujudkan melalui implementasi.',
    },
    {
      p: 'KATALIS : REAKSI = INSENTIF : ...',
      a: 'Motivasi',
      d: ['Hambatan', 'Sanksi', 'Kerugian'],
      e: 'Katalis memacu laju reaksi, sebagaimana insentif memacu motivasi.',
    },
  ],
  D4: [
    {
      p: 'AKSIOMA : TEOREMA = KONSTITUSI : ...',
      a: 'Undang-undang',
      d: ['Editorial', 'Opini', 'Wacana'],
      e: 'Teorema diturunkan secara formal dari dasar aksioma, sebagaimana undang-undang diturunkan dari konstitusi.',
    },
    {
      p: 'MITIGASI : DAMPAK = VERIFIKASI : ...',
      a: 'Kesalahan',
      d: ['Keberhasilan', 'Kapasitas', 'Volume'],
      e: 'Mitigasi bertujuan menekan dampak risiko, sedangkan verifikasi bertujuan mencegah/menekan kesalahan.',
    },
  ],
};

function genAbstract(rng: () => number, id: string, diff: DifficultyLevel, levelId: number | null): CognitiveQuestion {
  const r = diffRank(diff);
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  if (r <= 2) {
    const step = r === 1 ? 2 : 3;
    const start = randInt(rng, 0, alphabet.length - 1 - step * 4);
    const seq = [0, 1, 2, 3].map((i) => alphabet[start + i * step]);
    const ans = alphabet[start + 4 * step];
    const dist = new Set<string>();
    while (dist.size < 3) {
      const pick = alphabet[randInt(rng, 0, alphabet.length - 1)];
      if (pick !== ans) dist.add(pick);
    }
    return {
      id,
      category: 'ABSTRACT',
      difficulty: diff,
      levelId,
      type: 'MULTIPLE_CHOICE',
      promptText: `Tentukan simbol huruf berikutnya pada pola: ${seq.join(' → ')} → ?`,
      options: shuffle(rng, [ans, ...Array.from(dist)]),
      correctAnswer: ans,
      explanation: `Setiap elemen bergeser maju +${step} posisi alfabet, sehingga setelah ${seq[3]} adalah ${ans}.`,
      estimatedTimeSeconds: 25 + r * 5,
      contentVersion: QUESTION_CONTENT_VERSION,
    };
  }

  // D3 & D4: Pola pasangan simbol + rotasi kuantitas
  const shapes = ['▲', '■', '●', '◆'];
  const baseIdx = randInt(rng, 0, shapes.length - 1);
  const stepShape = r === 3 ? 1 : 2;
  const seq = [0, 1, 2, 3].map((i) => {
    const sym = shapes[(baseIdx + i * stepShape) % shapes.length];
    const count = r === 3 ? i + 1 : ((i * 2) % 3) + 1;
    return `${sym.repeat(count)}`;
  });
  const ansSym = shapes[(baseIdx + 4 * stepShape) % shapes.length];
  const ansCount = r === 3 ? 5 : ((4 * 2) % 3) + 1;
  const ans = ansSym.repeat(ansCount);

  const dist = new Set<string>();
  let guard = 0;
  while (dist.size < 3 && guard < 40) {
    guard++;
    const s = shapes[randInt(rng, 0, shapes.length - 1)];
    const c = randInt(rng, 1, 5);
    const cand = s.repeat(c);
    if (cand !== ans) dist.add(cand);
  }

  return {
    id,
    category: 'ABSTRACT',
    difficulty: diff,
    levelId,
    type: 'MULTIPLE_CHOICE',
    promptText: `Lanjutkan matriks pola simbol berikut: [ ${seq.join(' | ')} | ? ]`,
    options: shuffle(rng, [ans, ...Array.from(dist)]),
    correctAnswer: ans,
    explanation: `Simbol bergeser +${stepShape} pada siklus (${shapes.join('→')}) dengan jumlah elemen mengikuti aturan sekuens menjadi ${ans}.`,
    estimatedTimeSeconds: 40,
    contentVersion: QUESTION_CONTENT_VERSION,
  };
}

const SPATIAL_POOL: Record<DifficultyLevel, Array<{ p: string; a: string; d: string[]; e: string }>> = {
  D1: [
    {
      p: 'Sebuah anak panah menunjuk ke UTARA (↑). Jika diputar 90° searah jarum jam, ke arah mana panah menunjuk?',
      a: 'Timur (→)',
      d: ['Barat (←)', 'Selatan (↓)', 'Utara (↑)'],
      e: 'Rotasi 90° searah jarum jam dari Utara berpindah tepat ke Timur.',
    },
    {
      p: 'Anda menghadap ke Barat, lalu berbalik 180°. Ke arah mana Anda menghadap sekarang?',
      a: 'Timur',
      d: ['Utara', 'Selatan', 'Barat'],
      e: 'Berbalik 180° dari Barat menghasilkan arah berlawanan yaitu Timur.',
    },
  ],
  D2: [
    {
      p: 'Panah menunjuk TIMUR (→), diputar 90° searah jarum jam, lalu diputar 180°. Arah akhirnya adalah...',
      a: 'Utara (↑)',
      d: ['Selatan (↓)', 'Barat (←)', 'Timur (→)'],
      e: 'Timur + 90° searah jarum jam = Selatan; Selatan + 180° = Utara.',
    },
    {
      p: 'Jika bentuk huruf "L" dicerminkan secara horizontal (kiri-kanan), bagian kaki mendatarnya akan menunjuk ke arah...',
      a: 'Kiri',
      d: ['Kanan', 'Atas', 'Hilang'],
      e: 'Pada huruf L normal kaki mendatar menunjuk ke kanan; pencerminan kiri-kanan membaliknya ke kiri.',
    },
  ],
  D3: [
    {
      p: 'Sebuah kubus memiliki sisi Atas berwarna Biru dan sisi Depan berwarna Merah. Jika kubus digulingkan 90° ke arah Depan, warna apakah yang kini berada di sisi Atas?',
      a: 'Warna sisi Belakang semula',
      d: ['Merah', 'Biru', 'Warna sisi Kanan semula'],
      e: 'Saat kubus digulingkan ke depan, sisi Atas pindah ke Depan, dan sisi Belakang naik menggantikan posisi Atas.',
    },
    {
      p: 'Robot bergerak dari titik (0,0): maju 3 petak ke Utara, belok kanan 4 petak, lalu belok kanan lagi 3 petak. Posisi akhir robot terhadap titik awal adalah...',
      a: '4 petak di sebelah Timur',
      d: ['3 petak di sebelah Utara', '4 petak di sebelah Barat', 'Kembali di titik (0,0)'],
      e: 'Gerak +3 Utara dan -3 Selatan saling meniadakan pada sumbu vertikal, menyisakan perpindahan +4 ke Timur.',
    },
  ],
  D4: [
    {
      p: 'Objek asimetris diputar 270° searah jarum jam, kemudian diputar lagi 180° berlawanan jarum jam. Transformasi tunggal yang setara adalah...',
      a: 'Rotasi 90° searah jarum jam',
      d: ['Rotasi 90° berlawanan jarum jam', 'Rotasi 180°', 'Tidak berubah posisi (0°)'],
      e: '+270° dikurangi 180° menghasilkan rotasi bersih +90° (searah jarum jam).',
    },
    {
      p: 'Jaring-jaring kubus terdiri dari 4 persegi berurutan mendatar (1-2-3-4), dengan persegi 5 di atas persegi 2 dan persegi 6 di bawah persegi 2. Jika dilipat menjadi kubus, sisi berapakah yang berhadapan dengan sisi 1?',
      a: 'Sisi 3',
      d: ['Sisi 4', 'Sisi 5', 'Sisi 6'],
      e: 'Pada sabuk mendatar 1-2-3-4 yang mengelilingi sisi 2, sisi 1 dan sisi 3 terpisah oleh satu sisi sehingga saling berhadapan.',
    },
  ],
};

function genConcentration(rng: () => number, id: string, diff: DifficultyLevel, levelId: number | null): CognitiveQuestion {
  const r = diffRank(diff);
  const len = 4 + r * 2; // D1=6, D2=8, D3=10, D4=12 karakter
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const target = Array.from({ length: len }, () => chars[randInt(rng, 0, chars.length - 1)]).join('');
  const distractors = new Set<string>();
  while (distractors.size < 3) {
    const pos = randInt(rng, 0, len - 1);
    const rep = chars[randInt(rng, 0, chars.length - 1)];
    if (rep !== target[pos]) {
      distractors.add(target.slice(0, pos) + rep + target.slice(pos + 1));
    }
  }
  const timeLimit = Math.max(12, 26 - r * 3);
  return {
    id,
    category: 'CONCENTRATION',
    difficulty: diff,
    levelId,
    type: 'TIMED_CONCENTRATION',
    promptText: `Manakah rangkaian karakter yang SAMA PERSIS dengan kode acuan "${target}"?`,
    options: shuffle(rng, [target, ...Array.from(distractors)]),
    correctAnswer: target,
    explanation: `Ketelitian karakter demi karakter menunjukkan hanya opsi "${target}" yang identik tanpa selisih huruf/angka.`,
    estimatedTimeSeconds: timeLimit,
    contentVersion: QUESTION_CONTENT_VERSION,
  };
}

const PROBLEM_SOLVING_POOL: Record<DifficultyLevel, Array<{ p: string; a: string; d: string[]; e: string }>> = {
  D1: [
    {
      p: 'Tiga peserta antre pendaftaran: Riko di depan Sari, dan Dina tepat di depan Riko. Siapa yang dilayani paling pertama?',
      a: 'Dina',
      d: ['Riko', 'Sari', 'Bersamaan'],
      e: 'Urutan dari paling depan: Dina → Riko → Sari.',
    },
    {
      p: 'Sebuah sesi latihan dimulai pukul 09.10 dan berdurasi 45 menit. Pukul berapa sesi selesai?',
      a: '09.55',
      d: ['09.45', '10.05', '09.50'],
      e: '10 menit + 45 menit = 55 menit, sehingga berakhir pukul 09.55.',
    },
  ],
  D2: [
    {
      p: 'Tim memproses 18 laporan dalam 3 jam dengan kecepatan tetap. Berapa laporan yang dapat diselesaikan dalam 5 jam?',
      a: '30 laporan',
      d: ['24 laporan', '36 laporan', '28 laporan'],
      e: 'Laju kerja = 18 / 3 = 6 laporan/jam. Dalam 5 jam = 6 × 5 = 30 laporan.',
    },
    {
      p: 'Empat dokumen (P, Q, R, S) diurutkan menurut prioritas: Q lebih mendesak dari R, S paling rendah, dan P lebih mendesak dari Q. Urutan kedua tertinggi adalah...',
      a: 'Dokumen Q',
      d: ['Dokumen P', 'Dokumen R', 'Dokumen S'],
      e: 'Urutan tertinggi ke terendah: P > Q > R > S. Posisi kedua adalah Q.',
    },
  ],
  D3: [
    {
      p: 'Tugas A (2 hari) harus selesai sebelum Tugas B (4 hari). Tugas C (5 hari) dapat dikerjakan paralel sejak hari pertama. Berapa waktu minimum menyelesaikan ketiganya?',
      a: '6 hari',
      d: ['5 hari', '7 hari', '11 hari'],
      e: 'Jalur kritis A → B memakan 2 + 4 = 6 hari, sedangkan C paralel 5 hari. Total waktu minimum adalah max(6, 5) = 6 hari.',
    },
    {
      p: 'Sebuah gudang mengirim 120 paket menggunakan kotak besar (isi 15) dan kotak kecil (isi 10). Jika dipakai 6 kotak besar, berapa kotak kecil yang dibutuhkan?',
      a: '3 kotak kecil',
      d: ['2 kotak kecil', '4 kotak kecil', '6 kotak kecil'],
      e: '6 kotak besar menampung 6 × 15 = 90 paket. Sisa 120 - 90 = 30 paket membutuhkan 30 / 10 = 3 kotak kecil.',
    },
  ],
  D4: [
    {
      p: 'Mesin X menyelesaikan batch dalam 6 jam, sedangkan Mesin Y dalam 12 jam. Jika keduanya bekerja bersama tanpa hambatan, berapa lama 1 batch selesai?',
      a: '4 jam',
      d: ['3 jam', '5 jam', '9 jam'],
      e: 'Laju gabungan = 1/6 + 1/12 = 3/12 = 1/4 batch per jam, sehingga 1 batch selesai dalam 4 jam.',
    },
    {
      p: 'Anggaran proyek dialokasikan 40% untuk pengembangan, 25% untuk pengujian, 20% untuk infrastruktur, dan sisanya cadangan risiko sebesar Rp30 juta. Berapa total anggaran proyek?',
      a: 'Rp200 juta',
      d: ['Rp150 juta', 'Rp180 juta', 'Rp240 juta'],
      e: 'Porsi cadangan = 100% - (40% + 25% + 20%) = 15%. Jika 15% = Rp30 juta, maka 100% = 30 / 0.15 = Rp200 juta.',
    },
  ],
};

function pickFromPool(
  rng: () => number,
  id: string,
  category: CognitiveCategory,
  diff: DifficultyLevel,
  levelId: number | null,
  pool: Record<DifficultyLevel, Array<{ p: string; a: string; d: string[]; e: string }>>,
  estSec: number,
): CognitiveQuestion {
  const list = pool[diff];
  const item = list[randInt(rng, 0, list.length - 1)];
  return {
    id,
    category,
    difficulty: diff,
    levelId,
    type: 'MULTIPLE_CHOICE',
    promptText: item.p,
    options: shuffle(rng, [item.a, ...item.d]),
    correctAnswer: item.a,
    explanation: item.e,
    estimatedTimeSeconds: estSec,
    contentVersion: QUESTION_CONTENT_VERSION,
  };
}

export function generateSingleCognitiveQuestion(
  category: CognitiveCategory,
  difficulty: DifficultyLevel,
  seed: string,
  levelId: number | null = null,
): CognitiveQuestion {
  const rng = createRng(seed);
  const r = diffRank(difficulty);
  switch (category) {
    case 'NUMERICAL':
      return genNumerical(rng, seed, difficulty, levelId);
    case 'LOGICAL':
      return pickFromPool(rng, seed, 'LOGICAL', difficulty, levelId, LOGICAL_POOL, 25 + r * 5);
    case 'VERBAL':
      return pickFromPool(rng, seed, 'VERBAL', difficulty, levelId, VERBAL_POOL, 20 + r * 5);
    case 'ABSTRACT':
      return genAbstract(rng, seed, difficulty, levelId);
    case 'SPATIAL':
      return pickFromPool(rng, seed, 'SPATIAL', difficulty, levelId, SPATIAL_POOL, 30 + r * 5);
    case 'CONCENTRATION':
      return genConcentration(rng, seed, difficulty, levelId);
    case 'PROBLEM_SOLVING':
      return pickFromPool(rng, seed, 'PROBLEM_SOLVING', difficulty, levelId, PROBLEM_SOLVING_POOL, 30 + r * 8);
  }
}

/**
 * Membangkitkan paket soal terdistribusi untuk sebuah Level (1..55) berdasarkan:
 *  - `levelConfig.categoryWeights` (distribusi multi-kategori terkonfigurasi)
 *  - `difficultyByCategory` (hasil Adaptive Engine D1–D4 per kategori pengguna, di-clamp ke min/max level)
 *  - `seed` deterministik sehingga server dapat merekonstruksi kunci jawaban tanpa mengirimkannya ke client.
 */
export function generateAdaptiveLevelPacket(params: {
  levelConfig: LevelConfiguration;
  difficultyByCategory: Partial<Record<string, DifficultyLevel>>;
  defaultDifficulty?: DifficultyLevel;
  seed: string;
}): CognitiveQuestion[] {
  const { levelConfig, difficultyByCategory, seed } = params;
  const fallbackDiff = params.defaultDifficulty ?? levelConfig.minDifficulty;
  const allocations = allocateQuestionsByCategory(levelConfig.categoryWeights, levelConfig.questionCount);
  const rng = createRng(`${seed}-order`);

  const packet: CognitiveQuestion[] = [];
  let qIdx = 0;

  for (const alloc of allocations) {
    const cat: CognitiveCategory = isMainCognitiveCategory(alloc.category)
      ? alloc.category
      : COGNITIVE_CATEGORIES[qIdx % COGNITIVE_CATEGORIES.length];

    const userDiff = difficultyByCategory[cat] ?? fallbackDiff;
    // Hormati batas kesulitan level sambil tetap mengizinkan adaptasi dalam rentang D1..D4
    const rankMin = diffRank(levelConfig.minDifficulty);
    const rankMax = diffRank(levelConfig.maxDifficulty);
    const rankUser = diffRank(userDiff);
    const clampedRank = Math.max(rankMin, Math.min(rankMax, rankUser));
    const effectiveDiff: DifficultyLevel = (['D1', 'D2', 'D3', 'D4'] as const)[clampedRank - 1];

    for (let i = 0; i < alloc.count; i++) {
      const qId = `${seed}-q${qIdx}`;
      packet.push(generateSingleCognitiveQuestion(cat, effectiveDiff, qId, levelConfig.levelId));
      qIdx++;
    }
  }

  return shuffle(rng, packet);
}
