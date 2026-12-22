/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 */
import puppeteer from 'puppeteer';
import fs from 'node:fs';
import path from 'node:path';

const OUT_ROOT = '/tmp/promo_raw';
const URL = 'http://localhost:3000';
const VIEW_W = 1280;
const VIEW_H = 720;

const scene = process.argv[2];
if (!scene) {
  console.error('Usage: node capture_scene.mjs <scene>');
  process.exit(1);
}

// Hard safety watchdog so no scene can ever hang the container
const watchdog = setTimeout(() => {
  console.error(`[WATCHDOG] Scene ${scene} exceeded 85s, exiting!`);
  process.exit(2);
}, 85000);
watchdog.unref();

function cleanDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

function withTimeout(promise, ms, label) {
  let t;
  const timeout = new Promise((_, rej) => {
    t = setTimeout(() => rej(new Error(`Timeout after ${ms}ms: ${label}`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(t));
}

async function safeShot(cdp, outPath) {
  const { data } = await withTimeout(
    cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 92, optimizeForSpeed: true }),
    8000,
    `screenshot ${outPath}`
  );
  fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
}

async function captureBurst(cdp, dir, count, delayMs = 60, startIdx = 0, clean = true) {
  if (clean) cleanDir(dir);
  else fs.mkdirSync(dir, { recursive: true });
  for (let i = 0; i < count; i++) {
    await safeShot(cdp, path.join(dir, `f_${String(startIdx + i).padStart(3, '0')}.jpg`));
    if (delayMs > 0) await sleep(delayMs);
  }
}

async function clickDeep(page, match, exact = false, timeoutMs = 4500) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await withTimeout(
      page.evaluate((m, ex) => {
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
      }, match, exact),
      5000,
      `clickDeep(${match})`
    ).catch(() => null);
    if (res) return res;
    await sleep(150);
  }
  return null;
}

async function setupPrefs(page, extraSettings = {}) {
  await page.evaluateOnNewDocument((extra) => {
    localStorage.setItem('city_sim_gfx_mode_v1', JSON.stringify({ mode: 'manual', summary: 'high' }));
    localStorage.setItem('city_sim_performance_config_v4', JSON.stringify({
      maxVehicles: 22,
      nearbyVehiclesTarget: 10,
      maxActivePedestrians: 60,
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
      enableGpuFireShader: false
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
      ...extra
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
    await sleep(250);
  }
  await sleep(900);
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
      await sleep(1400);
      return;
    }
    await sleep(300);
  }
}

async function startFreeroam(page, mapMatch, spawnMatch, catExact, vehMatch, autoAkpp = true) {
  await waitForMainMenu(page);
  console.log(' -> Freeroam:', await clickDeep(page, 'СВОБОДНАЯ ЕЗДА'));
  await sleep(600);
  if (mapMatch) { console.log(' -> Map:', await clickDeep(page, mapMatch)); await sleep(250); }
  console.log(' -> Next1:', await clickDeep(page, 'Далее:'));
  await sleep(600);
  if (spawnMatch) { console.log(' -> Spawn:', await clickDeep(page, spawnMatch)); await sleep(250); }
  console.log(' -> Next2:', await clickDeep(page, 'Далее: Выбор'));
  await sleep(650);
  if (catExact) { console.log(' -> Cat:', await clickDeep(page, catExact, true)); await sleep(350); }
  if (vehMatch) { console.log(' -> Veh:', await clickDeep(page, vehMatch)); await sleep(250); }
  if (autoAkpp) {
    await clickDeep(page, 'СИЛОВАЯ ЧАСТЬ');
    await sleep(200);
    await clickDeep(page, 'КОРОБКА ПЕРЕДАЧ');
    await sleep(200);
    console.log(' -> Trn:', await clickDeep(page, 'АКПП'));
    await sleep(150);
  }
  console.log(' -> Start:', await clickDeep(page, 'Выбрать'));
  await waitForWorld(page);
}

async function toggleRadial(page) {
  await page.evaluate(() => document.querySelector('#quick-settings-toggle-btn')?.click());
  await sleep(500);
}

async function enableTraffic(page) {
  await toggleRadial(page);
  console.log(' -> Radial Traffic:', await clickDeep(page, 'Трафик'));
  await sleep(350);
  console.log(' -> Toggle Traffic:', await clickDeep(page, 'Трафик', true));
  await sleep(300);
  await toggleRadial(page);
  await sleep(1000);
}

async function setEnv(page, timeLabel, weatherLabel) {
  await toggleRadial(page);
  console.log(' -> Radial Env:', await clickDeep(page, 'Окружение'));
  await sleep(350);
  if (timeLabel) { console.log(' -> Time:', await clickDeep(page, timeLabel)); await sleep(200); }
  if (weatherLabel) { console.log(' -> Weather:', await clickDeep(page, weatherLabel)); await sleep(200); }
  await toggleRadial(page);
  await sleep(500);
}

async function main() {
  let browser;
  try {
    const extra = scene === 'crash' ? { showSoftbodyMesh: true } : {};
    browser = await puppeteer.launch({
      headless: 'new',
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        `--window-size=${VIEW_W},${VIEW_H}`,
        '--mute-audio'
      ]
    });
    const page = await browser.newPage();
    await page.setViewport({ width: VIEW_W, height: VIEW_H, deviceScaleFactor: 1 });
    await setupPrefs(page, extra);
    const cdp = await page.target().createCDPSession();

    if (scene === 'menu') {
      await waitForMainMenu(page);
      await captureBurst(cdp, path.join(OUT_ROOT, 'menu_main'), 5, 80);
      await clickDeep(page, 'СВОБОДНАЯ ЕЗДА');
      await sleep(750);
      await captureBurst(cdp, path.join(OUT_ROOT, 'menu_maps'), 4, 80);
      await clickDeep(page, 'ОТКРЫТЫЕ КАРТЫ');
      await sleep(500);
      await captureBurst(cdp, path.join(OUT_ROOT, 'menu_osm'), 4, 80);
    }
    else if (scene === 'garage') {
      await waitForMainMenu(page);
      await clickDeep(page, 'СВОБОДНАЯ ЕЗДА');
      await sleep(600);
      await clickDeep(page, 'Далее:');
      await sleep(600);
      await clickDeep(page, 'Далее: Выбор');
      await sleep(750);
      const cats = [
        ['Спорт', 'gar_sport'],
        ['4x4', 'gar_suv'],
        ['Грузовые', 'gar_trucks'],
        ['Спецтехника', 'gar_special']
      ];
      for (const [label, dirName] of cats) {
        await clickDeep(page, label, true);
        await sleep(550);
        await captureBurst(cdp, path.join(OUT_ROOT, dirName), 4, 60);
      }
    }
    else if (scene === 'city_drive') {
      await startFreeroam(page, 'FLATBODY', 'Деловой Центр', 'Спорт', 'APEX GT-COUPE', true);
      await enableTraffic(page);
      await page.keyboard.press('KeyL');
      await sleep(200);
      const dir = path.join(OUT_ROOT, 'city_drive');
      cleanDir(dir);
      await page.keyboard.down('KeyW');
      for (let i = 0; i < 24; i++) {
        if (i === 8) await page.keyboard.down('KeyD');
        if (i === 13) await page.keyboard.up('KeyD');
        if (i === 18) await page.keyboard.down('KeyA');
        if (i === 22) await page.keyboard.up('KeyA');
        await safeShot(cdp, path.join(dir, `f_${String(i).padStart(3, '0')}.jpg`));
        await sleep(70);
      }
      await page.keyboard.up('KeyW');
    }
    else if (scene === 'crash') {
      await startFreeroam(page, 'FLATBODY', 'Деловой Центр', 'Спорт', 'APEX GT-COUPE', true);
      await page.mouse.move(VIEW_W / 2, VIEW_H / 2);
      for (let z = 0; z < 4; z++) { await page.mouse.wheel({ deltaY: -120 }); await sleep(50); }
      const dir = path.join(OUT_ROOT, 'crash_live');
      cleanDir(dir);
      await page.keyboard.down('KeyW');
      for (let i = 0; i < 22; i++) {
        if (i === 7) await page.keyboard.down('KeyD');
        if (i === 11) await page.keyboard.up('KeyD');
        if (i === 12) await page.keyboard.press('KeyT'); // slow-mo!
        await safeShot(cdp, path.join(dir, `f_${String(i).padStart(3, '0')}.jpg`));
        await sleep(80);
      }
      await page.keyboard.up('KeyW');
      await page.keyboard.press('KeyT'); // restore normal speed
      await sleep(150);
      await page.keyboard.press('F2');
      await sleep(850);
      console.log(' -> Softbody tab:', await clickDeep(page, 'Софтбоди'));
      await sleep(550);
      await captureBurst(cdp, path.join(OUT_ROOT, 'crash_diag'), 4, 80);
      console.log(' -> Crash test:', await clickDeep(page, 'Фронтальн'));
      await sleep(550);
      await captureBurst(cdp, path.join(OUT_ROOT, 'crash_diag'), 6, 90, 4, false);
    }
    else if (scene === 'board_engine') {
      await startFreeroam(page, 'FLATBODY', 'Автотехцентр', 'Спорт', 'APEX GT-COUPE', true);
      await page.keyboard.press('KeyB');
      await sleep(750);
      const bdir = path.join(OUT_ROOT, 'board');
      cleanDir(bdir);
      for (let i = 0; i < 8; i++) {
        if (i === 2) await clickDeep(page, 'АВАР');
        if (i === 4) await clickDeep(page, 'ДВОРН');
        if (i === 6) await clickDeep(page, 'ФАР');
        await safeShot(cdp, path.join(bdir, `f_${String(i).padStart(3, '0')}.jpg`));
        await sleep(120);
      }
      await page.keyboard.press('KeyB');
      await sleep(400);
      // Try opening Engine Bay / hood
      await page.keyboard.press('KeyF');
      await sleep(400);
      await page.keyboard.down('KeyW');
      await sleep(300);
      await page.keyboard.up('KeyW');
      await page.keyboard.press('KeyE');
      await sleep(750);
      await page.keyboard.press('KeyE');
      await sleep(750);
      await captureBurst(cdp, path.join(OUT_ROOT, 'engine_bay'), 6, 100);
    }
    else if (scene === 'special') {
      await startFreeroam(page, 'FLATBODY', 'Гаражный', 'Спецтехника', 'МТЗ', false);
      await page.keyboard.press('KeyP');
      await sleep(150);
      await page.keyboard.press('Backslash');
      await sleep(150);
      await page.keyboard.press('KeyL');
      await sleep(150);
      await page.keyboard.down('KeyW');
      const tdir = path.join(OUT_ROOT, 'tractor');
      cleanDir(tdir);
      for (let i = 0; i < 16; i++) {
        if (i === 7) await page.keyboard.down('KeyD');
        if (i === 12) await page.keyboard.up('KeyD');
        await safeShot(cdp, path.join(tdir, `f_${String(i).padStart(3, '0')}.jpg`));
        await sleep(80);
      }
      await page.keyboard.up('KeyW');
    }
    else if (scene === 'kamaz') {
      await startFreeroam(page, 'FLATBODY', 'Вокзал', 'Грузовые', 'КАМАЗ', true);
      await page.keyboard.press('KeyL');
      await sleep(150);
      await page.keyboard.down('KeyW');
      const kdir = path.join(OUT_ROOT, 'kamaz');
      cleanDir(kdir);
      for (let i = 0; i < 16; i++) {
        if (i === 6) await page.keyboard.down('KeyA');
        if (i === 11) await page.keyboard.up('KeyA');
        await safeShot(cdp, path.join(kdir, `f_${String(i).padStart(3, '0')}.jpg`));
        await sleep(80);
      }
      await page.keyboard.up('KeyW');
    }
    else if (scene === 'night_map') {
      await startFreeroam(page, 'FLATBODY', 'Центральный Парк', 'Спорт', 'APEX VENOM', true);
      await enableTraffic(page);
      await setEnv(page, 'Ночь', 'Дождь');
      await page.keyboard.press('KeyL');
      await sleep(120);
      await page.keyboard.press('KeyL');
      await sleep(250);
      await page.keyboard.down('KeyW');
      const ndir = path.join(OUT_ROOT, 'night_drive');
      cleanDir(ndir);
      for (let i = 0; i < 18; i++) {
        if (i === 6) await page.keyboard.down('KeyD');
        if (i === 12) await page.keyboard.up('KeyD');
        await safeShot(cdp, path.join(ndir, `f_${String(i).padStart(3, '0')}.jpg`));
        await sleep(80);
      }
      await page.keyboard.up('KeyW');
      await page.keyboard.press('KeyM');
      await sleep(850);
      await captureBurst(cdp, path.join(OUT_ROOT, 'full_map'), 6, 90);
    }
    else if (scene === 'character') {
      await waitForMainMenu(page);
      await clickDeep(page, 'КАРЬЕРА');
      await sleep(650);
      await clickDeep(page, 'Далее:');
      await sleep(550);
      await clickDeep(page, 'Жилой Двор');
      await sleep(250);
      await clickDeep(page, 'Начать карьеру');
      await waitForWorld(page);

      await page.mouse.move(VIEW_W / 2, VIEW_H / 2);
      for (let z = 0; z < 5; z++) { await page.mouse.wheel({ deltaY: -120 }); await sleep(40); }
      const wdir = path.join(OUT_ROOT, 'walk');
      cleanDir(wdir);
      await page.keyboard.down('KeyW');
      for (let i = 0; i < 12; i++) {
        if (i === 5) await page.keyboard.down('KeyD');
        if (i === 9) await page.keyboard.up('KeyD');
        await safeShot(cdp, path.join(wdir, `f_${String(i).padStart(3, '0')}.jpg`));
        await sleep(80);
      }
      await page.keyboard.up('KeyW');

      await page.keyboard.press('Tab');
      await sleep(750);
      await captureBurst(cdp, path.join(OUT_ROOT, 'inventory'), 5, 80);
      await page.keyboard.press('Tab');
      await sleep(300);

      await page.keyboard.press('KeyC');
      await sleep(750);
      await captureBurst(cdp, path.join(OUT_ROOT, 'inspection'), 5, 80);
    }
    else if (scene === 'online_mods') {
      await waitForMainMenu(page);
      await clickDeep(page, 'ОНЛАЙН');
      await sleep(800);
      await captureBurst(cdp, path.join(OUT_ROOT, 'online'), 4, 80);

      await waitForMainMenu(page);
      await clickDeep(page, 'МОДЫ');
      await sleep(800);
      await captureBurst(cdp, path.join(OUT_ROOT, 'mods'), 4, 80);
    }
    else {
      throw new Error(`Unknown scene: ${scene}`);
    }

    console.log(`[DONE] ${scene}`);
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
  console.error(`[FAIL] ${scene}:`, err.message);
  process.exit(1);
});
