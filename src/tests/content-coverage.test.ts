import test from 'node:test';
import assert from 'node:assert/strict';
import { generateQuestionPacket } from '../generator';
import { STAGE_ORDER } from '../stage-config';
import { TestCategory } from '../types';

test('setiap tahap memiliki minimal 5 skenario SITUATIONAL unik dan tidak bercampur dengan tahap SD', () => {
  const sdPrompts = new Set(generateQuestionPacket('SITUATIONAL', 0, 10, 'sd-seed', 'SD').map((q) => q.promptText));
  assert.ok(sdPrompts.size >= 5);

  for (const stage of STAGE_ORDER) {
    const qs = generateQuestionPacket('SITUATIONAL', 0, 10, `seed-${stage}`, stage);
    assert.ok(qs.length >= 5, `${stage} harus punya >= 5 skenario SITUATIONAL`);
    if (stage !== 'SD') {
      for (const q of qs) {
        assert.equal(sdPrompts.has(q.promptText), false, `Konten SD tidak boleh muncul di ${stage}`);
      }
    }
  }
});

test('setiap tahap memiliki 11 prompt PROJECTIVE unik (Lv 0-10) dan COGNITIVE tanpa prefix mentah', () => {
  for (const stage of STAGE_ORDER) {
    const cog = generateQuestionPacket('COGNITIVE', 3, 5, `cog-${stage}`, stage);
    assert.equal(cog.length, 5);
    for (const q of cog) {
      assert.equal(q.options?.length, 4);
      assert.equal(q.promptText.startsWith(`[${stage}]`), false, 'Tidak boleh ada prefix mentah [STAGE]');
    }

    const projPrompts = new Set(
      Array.from({ length: 11 }, (_, lv) => generateQuestionPacket('PROJECTIVE', lv, 1, `proj-${stage}-${lv}`, stage)[0].promptText),
    );
    assert.equal(projPrompts.size, 11, `${stage} harus punya 11 prompt PROJECTIVE unik untuk Lv 0-10`);
  }
});

test('seluruh 220 kombinasi (5 stage x 4 category x 11 level 0..10) menghasilkan soal valid', () => {
  const categories: TestCategory[] = ['COGNITIVE', 'ACCURACY', 'PROJECTIVE', 'SITUATIONAL'];
  let totalChecked = 0;

  for (const stage of STAGE_ORDER) {
    for (const category of categories) {
      for (let level = 0; level <= 10; level++) {
        const packet = generateQuestionPacket(category, level, 3, `matrix-${stage}-${category}-${level}`, stage);
        assert.ok(packet.length >= 1, `${stage} ${category} lv ${level} kosong`);
        for (const q of packet) {
          assert.equal(q.stage, stage);
          assert.equal(q.category, category);
          assert.equal(q.level, level);
          assert.ok(q.promptText.length > 5);
          if (category !== 'PROJECTIVE') {
            assert.ok(q.options && q.options.length === 4, `${stage} ${category} lv ${level} opsi != 4`);
            assert.ok(q.correctAnswer && q.options.includes(q.correctAnswer), `${stage} ${category} lv ${level} correctAnswer tidak ada di options`);
          }
        }
        totalChecked++;
      }
    }
  }

  assert.equal(totalChecked, 220);
});
