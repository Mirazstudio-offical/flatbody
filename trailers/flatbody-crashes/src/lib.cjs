// SPDX-License-Identifier: PolyForm-Strict-1.0.0
const fs = require('fs');
const path = require('path');

function loadBrowserLib() {
  try {
    return { kind: 'puppeteer', lib: require('puppeteer') };
  } catch {
    return { kind: 'playwright', lib: require('playwright') };
  }
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

const clockScript = () => {
  const realNow = performance.now.bind(performance);
  const realRaf = window.requestAnimationFrame.bind(window);
  let manual = false, vt = 0, q = [];
  performance.now = () => manual ? vt : realNow();
  window.requestAnimationFrame = cb => {
    if (manual) { q.push(cb); return q.length; }
    return realRaf(t => { if (manual) q.push(cb); else cb(t); });
  };
  window.__manual = () => { vt = realNow(); manual = true; };
  window.__step = ms => {
    vt += ms;
    const c = q; q = [];
    c.forEach(f => f(vt));
  };
};

// Pre-seed localStorage with TRUE ULTRA preset so WebGL2 shaders, shadows, fire, water, wet reflections boot ON
const ultraSeedScript = () => {
  const ultra = {
    maxVehicles: 36, nearbyVehiclesTarget: 12, maxActivePedestrians: 150,
    enableMinimap: false, enableRainDroplets: true, enableBalconyDetails: true,
    enableShadows: true, particleLimit: 450, lowQualityRendering: false,
    shadowResolutionScale: 1, shadowIntensity: 110, shadowLengthScale: 105, shadowSoftness: 80,
    enableBuildingShadows: true, enableRooftopShadows: true, enableTreeShadows: true,
    enableVehicleShadows: true, enableVehicleDetailShadows: true, enablePedestrianShadows: true,
    enablePropShadows: true, enableMicroShadows: true,
    enableDynamicLighting: true, headlightQuality: 2, enableAdditiveGlow: true, enableHeadlightGlare: true,
    renderScale: 1, hiDpi: true, imageSmoothing: true, minimapUpdateMs: 500,
    drawDistance: 1.1, maxVisiblePedestrians: 180, maxVisibleVehicles: 130,
    maxVisibleTrees: 2000, maxVisibleProps: 2000, skidMarksLimit: 3500, stainsLimit: 1500,
    puddlesLimit: 800, litterLimit: 400, renderParticleLimit: 500, rainDensity: 100,
    enableBirds: true, enableAnimals: true, maxActiveAnimals: 72, enableCloudShadows: true, enableDynamicGrass: true, enableSoftShadowBlur: false,
    enableScreenShake: true, enableCameraJitter: true, enableScreenEffects: true,
    enableSpeechBubbles: false, enableNameTags: false,
    enableLiquidReflections: true, liquidReflectionStrength: 80, liquidReflectionLimit: 350,
    enableLiquidShadows: true, liquidShadowStrength: 70,
    enableGpuPostFx: true, gpuBloom: 35, gpuBloomRadius: 120, gpuGrading: 15, gpuClarity: 0, gpuRelief: 45, gpuSharpness: 15,
    gpuVignette: 0, gpuGrain: 0, gpuChromatic: 0, gpuAntiAlias: true, gpuBicubicUpscale: true, gpuGi: 55, gpuWet: 75,
    gpuWaterShader: 100, gpuWaterWakes: 100, gpuHeatShimmer: 115, gpuFireLighting: 115, gpuFogScattering: 110,
    gpuExposure: 100, gpuContrast: 100, gpuSaturation: 105,
    enableGpuFireShader: true, gpuFireScale: 1, gpuFireSmoke: 115,
  };
  localStorage.setItem('city_sim_performance_config_v4', JSON.stringify(ultra));
  localStorage.setItem('city_sim_gfx_mode_v1', JSON.stringify({ mode: 'manual', summary: 'ultra' }));
  localStorage.setItem('city_sim_game_settings', JSON.stringify({
    fpsLimit: 0, autoSaveInterval: 999, timeAutoCycle: false, shiftMode: 'auto', showPerfBadge: false,
  }));
};

async function initOnNewDoc(page, fn) {
  if (page.evaluateOnNewDocument) await page.evaluateOnNewDocument(fn);
  else await page.addInitScript(fn);
}

async function click(page, match, exact = false, timeout = 8000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const r = await page.evaluate(([m, ex]) => {
      const walk = root => {
        for (const el of root.querySelectorAll('button,[role=button],[role=switch]')) {
          const b = el.getBoundingClientRect();
          if (!b.width) continue;
          const t = (el.innerText || '').replace(/\s+/g, ' ').trim();
          const tl = t.toUpperCase(), ml = m.toUpperCase();
          if (t && (ex ? tl === ml : tl.includes(ml))) { el.click(); return t; }
        }
        for (const el of root.querySelectorAll('*')) {
          if (el.shadowRoot) { const f = walk(el.shadowRoot); if (f) return f; }
        }
        return null;
      };
      return walk(document);
    }, [match, exact]);
    if (r) return r;
    await sleep(150);
  }
  console.log('  miss:', match);
  return null;
}

async function launchBrowser() {
  const { kind, lib } = loadBrowserLib();
  const args = [
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu-sandbox',
    '--use-gl=angle',
    '--use-angle=swiftshader-webgl',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    '--mute-audio',
    '--js-flags=--max-old-space-size=1024',
  ];
  if (kind === 'puppeteer') {
    const execPath = process.env.CHROME_PATH || lib.executablePath();
    return lib.launch({ headless: 'new', executablePath: execPath, protocolTimeout: 180000, args });
  }
  return lib.launch({ args });
}

async function open({ map = null, spawn = null, cat = null, veh = null, w = 1920, h = 1080 }) {
  const browser = await launchBrowser();
  const page = await browser.newPage();
  if (page.setViewport) await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
  else await page.setViewportSize({ width: w, height: h });

  page.on('pageerror', e => {
    if (String(e.message || '').includes('WebSocket')) return;
    console.log('PAGEERR', e.message);
  });

  if (process.env.HOOK_APP === '1' && page.setRequestInterception) {
    await page.setRequestInterception(true);
    page.on('request', async req => {
      const url = req.url();
      if (url.includes('/src/App.tsx') && !url.includes('__hooked=1')) {
        try {
          const sep = url.includes('?') ? '&' : '?';
          const resp = await fetch(url + sep + '__hooked=1');
          let body = await resp.text();
          const target = 'camera.zoom += (camera.targetZoom - camera.zoom) * 4.5 * dt;';
          if (body.includes(target)) {
            body = body.replace(target, target + `\n{ const cap = (window.__cap ??= {}); cap.host = modHostImpl; cap.exit = handleEnterExitVehicle; cap.world = worldRef.current; cap.player = playerRef.current; cap.camera = camera; cap.input = inputRef.current; cap.TrainSystem = TrainSystem; if (cap.tick) cap.tick(); }\n`);
            console.log('HOOKED /src/App.tsx via interception');
          } else {
            console.log('HOOK WARN: camera.zoom target not found in App.tsx');
          }
          await req.respond({ status: 200, contentType: 'application/javascript; charset=utf-8', body });
          return;
        } catch (err) {
          console.log('HOOK FETCH ERR:', err.message);
        }
      }
      await req.continue();
    });
  }

  await initOnNewDoc(page, clockScript);
  await initOnNewDoc(page, ultraSeedScript);

  const port = process.env.PORT || 3112;
  await page.goto(`http://localhost:${port}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await sleep(3000);
  await click(page, 'СВОБОДНАЯ ЕЗДА', false, 25000); await sleep(700);
  if (map) await click(page, map); await sleep(400);
  await click(page, 'Далее:'); await sleep(800);
  if (spawn) await click(page, spawn); await sleep(400);
  await click(page, 'Далее: Выбор'); await sleep(900);
  if (cat) await click(page, cat, true); await sleep(400);
  if (veh) await click(page, veh); await sleep(300);
  await click(page, 'СИЛОВАЯ ЧАСТЬ'); await sleep(200);
  await click(page, 'КОРОБКА ПЕРЕДАЧ'); await sleep(200);
  await click(page, 'АКПП', false, 1500); await sleep(150);
  await click(page, 'Выбрать');

  await page.waitForFunction(() => window.__cap?.world?.vehicles && window.__cap.camera, { timeout: 120000 });
  await sleep(3500);

  // Confirm TRUE ULTRA preset is live and silence speech bubbles/name tags for pure cinema
  const gfxInfo = await page.evaluate(async () => {
    const perf = await import('/src/performanceConfig.ts');
    const gfx = await import('/src/graphicsSettings.ts');
    const disp = await import('/src/displaySettings.ts');
    gfx.applyGfxPreset('ultra');
    disp.setDisplaySettings({ showSoftbodyMesh: false, smokeDensity: 100 });
    window.__cap.setDisplaySettings = disp.setDisplaySettings;
    Object.assign(perf.performanceConfig, {
      enableMinimap: false,
      enableSpeechBubbles: false,
      enableNameTags: false,
      enableRainDroplets: false,
    });
    const glCanvas = document.getElementById('gpu-canvas');
    return {
      enableGpuPostFx: perf.performanceConfig.enableGpuPostFx,
      enableGpuFireShader: perf.performanceConfig.enableGpuFireShader,
      gpuFireScale: perf.performanceConfig.gpuFireScale,
      gpuWaterShader: perf.performanceConfig.gpuWaterShader,
      gpuWet: perf.performanceConfig.gpuWet,
      shadowResolutionScale: perf.performanceConfig.shadowResolutionScale,
      renderScale: perf.performanceConfig.renderScale,
      headlightQuality: perf.performanceConfig.headlightQuality,
      hasGpuCanvas: Boolean(glCanvas),
    };
  });
  console.log('GFX ULTRA:', JSON.stringify(gfxInfo));

  await page.evaluate(() => {
    window.__manual();
    const c = window.__cap;
    c.over = null;
    c.tick = () => {
      const o = c.over;
      if (!o) return;
      let x = o.x || 0, y = o.y || 0;
      if (o.followId) {
        const v = c.world.vehicles.find(v => v.id === o.followId);
        if (v) { x = v.x; y = v.y; }
      } else if (o.follow) {
        const v = c.world.vehicles.find(v => v.id === c.player.currentVehicleId);
        if (v) { x = v.x; y = v.y; }
      }
      x += (o.dx || 0);
      y += (o.dy || 0);
      Object.assign(c.camera, {
        x, y, targetX: x, targetY: y,
        zoom: o.zoom, targetZoom: o.zoom,
      });
      if (o.angle !== undefined) Object.assign(c.camera, { angle: o.angle, targetAngle: o.angle });
    };
  });
  await sleep(150);
  return { browser, page };
}

async function hideHud(page) {
  await page.addStyleTag({
    content: `
      #game-container > *:not(#main-canvas):not(#gpu-canvas) { visibility: hidden !important; opacity: 0 !important; pointer-events: none !important; }
      #game-container > *:not(#main-canvas):not(#gpu-canvas) * { visibility: hidden !important; opacity: 0 !important; }
      body > *:not(#root) { visibility: hidden !important; opacity: 0 !important; }
    `,
  });
}

const step = (page, ms = 1000 / 60) => page.evaluate(ms => window.__step(ms), ms);

async function shot(page, dir, i) {
  fs.mkdirSync(dir, { recursive: true });
  const filePath = path.join(dir, `${String(i).padStart(4, '0')}.jpg`);
  await page.screenshot({ path: filePath, type: 'jpeg', quality: 92 });
}

module.exports = { launchBrowser, open, click, hideHud, step, shot, sleep };
