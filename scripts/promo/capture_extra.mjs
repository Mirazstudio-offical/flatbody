/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 */
import puppeteer from 'puppeteer';
import fs from 'node:fs';
import path from 'node:path';

const OUT_ROOT = '/tmp/promo_raw';
const URL = 'http://localhost:3000';
const VIEW_W = 1280;
const VIEW_H = 720;

const mode = process.argv[2] || 'crash';

const watchdog = setTimeout(() => {
  console.error(`[WATCHDOG] Extra capture ${mode} exceeded 70s, exiting!`);
  process.exit(2);
}, 70000);
watchdog.unref();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function cleanDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
}

async function safeShot(cdp, outPath) {
  const { data } = await cdp.send('Page.captureScreenshot', {
    format: 'jpeg',
    quality: 92,
    optimizeForSpeed: true,
  });
  fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
}

async function clickDeep(page, match, exact = false, timeoutMs = 4500) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await page.evaluate((m, ex) => {
      const walk = (root) => {
        const els = root.querySelectorAll('button, [role="button"], [role="switch"]');
        for (const el of els) {
          const rect = el.getBoundingClientRect();
          if (rect.width === 0 || rect.height === 0) continue;
          const st = window.getComputedStyle(el);
          if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') continue;
          const txt = (el.innerText || el.textContent || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim();
          if (!txt) continue;
          if (ex ? txt === m : txt.includes(m)) {
            el.click();
            return txt;
          }
        }
        for (const el of root.querySelectorAll('*')) {
          if (el.shadowRoot) {
            const f = walk(el.shadowRoot);
            if (f) return f;
          }
        }
        return null;
      };
      return walk(document);
    }, match, exact).catch(() => null);
    if (res) return res;
    await sleep(120);
  }
  return null;
}

async function setupPrefs(page, extraSettings = {}) {
  await page.evaluateOnNewDocument((extra) => {
    localStorage.setItem('city_sim_gfx_mode_v1', JSON.stringify({ mode: 'manual', summary: 'high' }));
    localStorage.setItem('city_sim_performance_config_v4', JSON.stringify({
      maxVehicles: 16,
      nearbyVehiclesTarget: 6,
      maxActivePedestrians: 40,
      enableMinimap: true,
      enableRainDroplets: true,
      enableBalconyDetails: true,
      enableShadows: true,
      shadowResolutionScale: 0.75,
      shadowIntensity: 100,
      shadowSoftness: 50,
      enableBuildingShadows: true,
      enableRooftopShadows: true,
      enableTreeShadows: true,
      enableVehicleShadows: true,
      enableVehicleDetailShadows: true,
      enablePedestrianShadows: true,
      enablePropShadows: true,
      enableDynamicLighting: true,
      headlightQuality: 2,
      enableAdditiveGlow: true,
      enableHeadlightGlare: true,
      renderScale: 1,
      hiDpi: false,
      imageSmoothing: true,
      enableBirds: true,
      enableAnimals: true,
      enableCloudShadows: false,
      enableDynamicGrass: false,
      enableScreenShake: true,
      enableScreenEffects: true,
      enableLiquidReflections: true,
      enableLiquidShadows: true,
      enableGpuPostFx: false,
      enableGpuFireShader: false,
    }));
    localStorage.setItem('city_sim_game_settings', JSON.stringify({
      fpsLimit: 60,
      autoSaveInterval: 999,
      timeAutoCycle: false,
      mouseSensitivity: 1.0,
      shiftMode: 'auto',
      showSoftbodyMesh: false,
      showPerfBadge: false,
      smokeDensity: 120,
      useGeminiDecisionsTraffic: false,
      ...extra,
    }));
  }, extraSettings);
}

async function waitForMainMenu(page) {
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 25000 });
  for (let i = 0; i < 40; i++) {
    const ok = await page.evaluate(() => {
      for (const el of document.querySelectorAll('*')) {
        if (el.shadowRoot && el.shadowRoot.querySelector('.scr.on button')) return true;
      }
      return false;
    }).catch(() => false);
    if (ok) break;
    await sleep(200);
  }
  await sleep(600);
}

async function waitForWorld(page) {
  for (let i = 0; i < 50; i++) {
    const st = await page.evaluate(() => {
      let hasMenu = false;
      for (const el of document.querySelectorAll('*')) {
        if (el.shadowRoot && el.shadowRoot.querySelector('.scr.on')) { hasMenu = true; break; }
      }
      return { hasMenu, hasHud: !!document.querySelector('#quick-settings-toggle-btn') };
    }).catch(() => ({ hasMenu: true, hasHud: false }));
    if (!st.hasMenu && st.hasHud) {
      await sleep(1800);
      return;
    }
    await sleep(250);
  }
}

async function startFreeroam(page, mapMatch, spawnMatch, catExact, vehMatch, autoAkpp = true) {
  await waitForMainMenu(page);
  console.log(' -> Freeroam:', await clickDeep(page, 'СВОБОДНАЯ ЕЗДА'));
  await sleep(500);
  if (mapMatch) { console.log(' -> Map:', await clickDeep(page, mapMatch)); await sleep(200); }
  console.log(' -> Next1:', await clickDeep(page, 'Далее:'));
  await sleep(500);
  if (spawnMatch) { console.log(' -> Spawn:', await clickDeep(page, spawnMatch)); await sleep(200); }
  console.log(' -> Next2:', await clickDeep(page, 'Далее: Выбор'));
  await sleep(500);
  if (catExact) { console.log(' -> Cat:', await clickDeep(page, catExact, true)); await sleep(300); }
  if (vehMatch) { console.log(' -> Veh:', await clickDeep(page, vehMatch)); await sleep(200); }
  if (autoAkpp) {
    await clickDeep(page, 'СИЛОВАЯ ЧАСТЬ');
    await sleep(150);
    await clickDeep(page, 'КОРОБКА ПЕРЕДАЧ');
    await sleep(150);
    console.log(' -> Trn:', await clickDeep(page, 'АКПП'));
    await sleep(150);
  }
  console.log(' -> Start:', await clickDeep(page, 'Выбрать'));
  await waitForWorld(page);
}

async function main() {
  let browser;
  try {
    const extra = mode === 'crash' ? { showSoftbodyMesh: true } : {};
    browser = await puppeteer.launch({
      headless: 'new',
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        `--window-size=${VIEW_W},${VIEW_H}`,
        '--mute-audio',
      ],
    });
    const page = await browser.newPage();
    await page.setViewport({ width: VIEW_W, height: VIEW_H, deviceScaleFactor: 1 });
    await setupPrefs(page, extra);
    const cdp = await page.target().createCDPSession();

    if (mode === 'diag') {
      await startFreeroam(page, 'FLATBODY', 'Деловой Центр', 'Спорт', 'APEX GT-COUPE', true);
      await page.mouse.click(VIEW_W / 2, VIEW_H / 2);
      await sleep(200);
      await page.keyboard.press('F2');
      await sleep(800);
      const tab = await clickDeep(page, 'Софтбоди');
      console.log(' -> CrashDiag tab:', tab);
      await sleep(500);
      const ddir = path.join(OUT_ROOT, 'crash_diag');
      cleanDir(ddir);
      for (let i = 0; i < 3; i++) {
        await safeShot(cdp, path.join(ddir, `f_${String(i).padStart(3, '0')}.jpg`));
        await sleep(90);
      }
      console.log(' -> CrashDiag frontal:', await clickDeep(page, 'Фронталь'));
      await sleep(350);
      for (let i = 3; i < 9; i++) {
        await safeShot(cdp, path.join(ddir, `f_${String(i).padStart(3, '0')}.jpg`));
        await sleep(90);
      }
    }
    else if (mode === 'crash') {
      await startFreeroam(page, 'ПОЛИГОН', null, 'Спорт', 'APEX GT-COUPE', true);
      await page.mouse.click(VIEW_W / 2, VIEW_H / 2);
      for (let z = 0; z < 5; z++) { await page.mouse.wheel({ deltaY: -120 }); await sleep(35); }
      const dir = path.join(OUT_ROOT, 'crash_impact');
      cleanDir(dir);
      await page.keyboard.down('KeyW');
      await sleep(1200);
      for (let i = 0; i < 18; i++) {
        if (i === 5) await page.keyboard.press('KeyT'); // slow-mo as it nears barrier
        await safeShot(cdp, path.join(dir, `f_${String(i).padStart(3, '0')}.jpg`));
        await sleep(80);
      }
      await page.keyboard.up('KeyW');
      await page.keyboard.press('KeyT');
      await sleep(200);

      // Focus window and dispatch F2 for CrashDiagnosticsModal
      await page.mouse.click(VIEW_W / 2, VIEW_H / 2);
      await page.keyboard.press('F2');
      await sleep(700);
      const tab = await clickDeep(page, 'Софтбоди');
      console.log(' -> CrashDiag tab:', tab);
      await sleep(500);
      const ddir = path.join(OUT_ROOT, 'crash_diag');
      cleanDir(ddir);
      for (let i = 0; i < 4; i++) {
        await safeShot(cdp, path.join(ddir, `f_${String(i).padStart(3, '0')}.jpg`));
        await sleep(90);
      }
      console.log(' -> CrashDiag frontal:', await clickDeep(page, 'Фронталь'));
      await sleep(300);
      for (let i = 4; i < 10; i++) {
        await safeShot(cdp, path.join(ddir, `f_${String(i).padStart(3, '0')}.jpg`));
        await sleep(90);
      }
    }
    else if (mode === 'kamaz') {
      await startFreeroam(page, 'FLATBODY', 'Деловой Центр', 'Грузовые', 'КАМАЗ', true);
      await page.mouse.click(VIEW_W / 2, VIEW_H / 2);
      await page.keyboard.press('KeyL');
      await sleep(200);
      // Accelerate first, verify if moving; toggle Space if handbrake stuck
      await page.keyboard.down('KeyW');
      await sleep(1600);
      const kdir = path.join(OUT_ROOT, 'kamaz_drive');
      cleanDir(kdir);
      for (let i = 0; i < 16; i++) {
        if (i === 7) await page.keyboard.down('KeyA');
        if (i === 12) await page.keyboard.up('KeyA');
        await safeShot(cdp, path.join(kdir, `f_${String(i).padStart(3, '0')}.jpg`));
        await sleep(75);
      }
      await page.keyboard.up('KeyW');
    }
    console.log('[DONE]', mode);
  } finally {
    if (browser) {
      const pid = browser.process()?.pid;
      await browser.close().catch(() => {});
      if (pid) { try { process.kill(pid, 'SIGKILL'); } catch {} }
    }
    clearTimeout(watchdog);
  }
}

main().catch((err) => {
  console.error('[FAIL]', err.message);
  process.exit(1);
});
