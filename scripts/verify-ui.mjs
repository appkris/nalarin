import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { app } from '../dist/index.js';
import { db } from '../dist/store.js';

const shotsDir = path.resolve('d:/PROJECT WEB/appvkotest/docs/screenshots');
fs.mkdirSync(shotsDir, { recursive: true });

const server = await new Promise((resolve) => {
  const s = app.listen(0, () => resolve(s));
});
const port = server.address().port;
const baseUrl = `http://127.0.0.1:${port}`;

const browser = await chromium.launch({ headless: true });
const consoleErrors = [];
const smallControls = [];

async function checkControls(page, label) {
  const bad = await page.evaluate(() => {
    const els = Array.from(document.querySelectorAll('button, input:not([type="hidden"]):not([type="checkbox"]), select'));
    return els
      .map((el) => {
        const r = el.getBoundingClientRect();
        return { tag: el.tagName, text: (el.textContent || '').trim().slice(0, 25), w: Math.round(r.width), h: Math.round(r.height) };
      })
      .filter((x) => x.w > 0 && x.h > 0 && x.h < 56);
  });
  if (bad.length > 0) smallControls.push({ label, bad });
}

try {
  const context = await browser.newContext({ viewport: { width: 430, height: 860 } });
  const page = await context.newPage();
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => consoleErrors.push(err.message));

  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.click('button:has-text("Mulai")'); // O1 -> O2
  await page.selectOption('#birthYear', String(new Date().getFullYear() - 20)); // >= 19 -> O4
  await page.click('button:has-text("Lanjut")');
  await page.waitForSelector('text=Kamu di jenjang mana?');

  // Verify reload resumes at O4
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('text=Kamu di jenjang mana?');
  await checkControls(page, 'O4');

  // Capture O4 for all 5 stages (light & dark)
  for (const st of ['SD', 'SMP', 'SMA', 'KULIAH', 'KERJA']) {
    await page.click(`.scale-node:has-text("${st === 'KULIAH' ? 'Kuliah' : st === 'KERJA' ? 'Kerja' : st}")`);
    await page.evaluate(() => { document.body.setAttribute('data-theme', 'light'); });
    await page.screenshot({ path: path.join(shotsDir, `${st}-light-O4.png`), fullPage: true });
    if (st !== 'SMA') {
      await page.evaluate(() => { document.body.setAttribute('data-theme', 'dark'); });
      await page.screenshot({ path: path.join(shotsDir, `${st}-dark-O4.png`), fullPage: true });
    }
  }

  // Finish onboarding on SD
  await page.evaluate(() => { document.body.setAttribute('data-theme', 'light'); });
  await page.click('.scale-node:has-text("SD")');
  await page.click('button:has-text("Lanjut")'); // -> O5
  await page.click('button:has-text("Kelas 1")'); // -> O6
  await page.fill('#nickInput', 'Rani');
  await page.click('button:has-text("Lanjut")'); // -> O7
  await page.click('button:has-text("Lewati")'); // -> O8
  await page.click('button:has-text("Ke Beranda")'); // -> HOME
  await page.waitForSelector('text=Level profil');
  await checkControls(page, 'HOME');

  // Capture Beranda, LevelMap, QuestionScreen, ProjectiveCanvas, ResultScreen, UbahTahap across stages
  const stagesToTest = ['SD', 'SMP', 'SMA', 'KULIAH', 'KERJA'];
  for (let i = 0; i < stagesToTest.length; i++) {
    const st = stagesToTest[i];
    if (i > 0) {
      // Bypass 30-day cooldown in DB for automated multi-stage screenshot sweep
      const past = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000).toISOString();
      db.prepare('UPDATE users SET stage_changed_at = ?').run(past);
      await page.click('.topbar button:last-child'); // Settings
      const label = st === 'KULIAH' ? 'Kuliah' : st === 'KERJA' ? 'Kerja' : st;
      await page.click(`button:has-text("Pindah ke ${label}")`);
      await page.screenshot({ path: path.join(shotsDir, `${st}-light-UbahTahap.png`), fullPage: true });
      await page.click('button:has-text("Ya, pindah")');
      await page.click('button:has-text("Ke Beranda")');
    }

    // Beranda light & dark
    await page.evaluate(() => { document.body.setAttribute('data-theme', 'light'); });
    await page.screenshot({ path: path.join(shotsDir, `${st}-light-Beranda.png`), fullPage: true });
    if (st !== 'SMA') {
      await page.evaluate(() => { document.body.setAttribute('data-theme', 'dark'); });
      await page.screenshot({ path: path.join(shotsDir, `${st}-dark-Beranda.png`), fullPage: true });
      await page.evaluate(() => { document.body.setAttribute('data-theme', 'light'); });
    }

    if (i === 0) {
      // Capture LevelMap, QuestionScreen, ResultScreen, ProjectiveCanvas on SD
      await page.locator('.cat-card').nth(0).locator('button:has-text("Lanjut Level")').click();
      await page.waitForSelector('.levels-grid');
      await checkControls(page, 'LEVELS');
      await page.screenshot({ path: path.join(shotsDir, `${st}-light-LevelMap.png`), fullPage: true });

      await page.click('.lvl-btn:not([disabled])');
      await page.waitForSelector('#btnBaca');
      await checkControls(page, 'TEST');
      await page.screenshot({ path: path.join(shotsDir, `${st}-light-QuestionScreen.png`), fullPage: true });

      for (let q = 0; q < 3; q++) {
        await page.click('.panel > button.btn.soft:not(#btnBaca)');
      }
      await page.waitForSelector('text=Perolehan:');
      await page.screenshot({ path: path.join(shotsDir, `${st}-light-ResultScreen.png`), fullPage: true });
      await page.click('button:has-text("Beranda")');

      // ProjectiveCanvas screenshot
      await page.locator('.cat-card').nth(2).locator('button:has-text("Lanjut Level")').click();
      await page.click('.lvl-btn:not([disabled])');
      await page.waitForSelector('#canvasHost canvas');
      await page.screenshot({ path: path.join(shotsDir, `${st}-light-ProjectiveCanvas.png`), fullPage: true });
      await page.goto(baseUrl, { waitUntil: 'networkidle' });
    }
  }

  console.log(JSON.stringify({
    ok: consoleErrors.length === 0 && smallControls.length === 0,
    consoleErrors,
    smallControlsCount: smallControls.length,
    smallControls,
    screenshotsCount: fs.readdirSync(shotsDir).length,
  }, null, 2));
} finally {
  await browser.close();
  server.close();
}
