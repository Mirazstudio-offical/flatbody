// SPDX-License-Identifier: PolyForm-Strict-1.0.0
const { chromium } = require('playwright');
const fs = require('fs');
const sleep = ms => new Promise(r => setTimeout(r, ms));

const clock = () => {
  const realNow = performance.now.bind(performance), realRaf = window.requestAnimationFrame.bind(window);
  let manual = false, vt = 0, q = [];
  performance.now = () => manual ? vt : realNow();
  window.requestAnimationFrame = cb => { if (manual) { q.push(cb); return q.length; } return realRaf(t => { if (manual) q.push(cb); else cb(t); }); };
  window.__manual = () => { vt = realNow(); manual = true; };
  window.__step = ms => { vt += ms; const c = q; q = []; c.forEach(f => f(vt)); };
};

async function click(page, match, exact = false, timeout = 5000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const r = await page.evaluate(([m, ex]) => {
      const walk = root => {
        for (const el of root.querySelectorAll('button,[role=button],[role=switch]')) {
          const b = el.getBoundingClientRect(); if (!b.width) continue;
          const t = (el.innerText || '').replace(/\s+/g, ' ').trim();
          if (t && (ex ? t === m : t.includes(m))) { el.click(); return t; }
        }
        for (const el of root.querySelectorAll('*')) if (el.shadowRoot) { const f = walk(el.shadowRoot); if (f) return f; }
        return null;
      };
      return walk(document);
    }, [match, exact]);
    if (r) return r;
    await sleep(150);
  }
  console.log('  miss:', match); return null;
}

async function open({ map = null, spawn = null, cat = null, veh = null, w = 1920, h = 1080 }) {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'] });
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  page.on('pageerror', e => console.log('PAGEERR', e.message));
  await page.addInitScript(clock);
  await page.addInitScript(() => {
    localStorage.setItem('city_sim_gfx_mode_v1', JSON.stringify({ mode: 'manual', summary: 'high' }));
    localStorage.setItem('city_sim_game_settings', JSON.stringify({ fpsLimit: 0, autoSaveInterval: 999, timeAutoCycle: false, shiftMode: 'auto', showPerfBadge: false }));
  });
  await page.goto(`http://localhost:${process.env.PORT || 3111}`, { waitUntil: 'domcontentloaded' });
  await sleep(3000);
  await click(page, 'СВОБОДНАЯ ЕЗДА', false, 20000); await sleep(600);
  if (map) await click(page, map); await sleep(300);
  await click(page, 'Далее:'); await sleep(700);
  if (spawn) await click(page, spawn); await sleep(300);
  await click(page, 'Далее: Выбор'); await sleep(800);
  if (cat) await click(page, cat, true); await sleep(400);
  if (veh) await click(page, veh); await sleep(300);
  await click(page, 'СИЛОВАЯ ЧАСТЬ'); await sleep(200); await click(page, 'КОРОБКА ПЕРЕДАЧ'); await sleep(200); await click(page, 'АКПП', false, 1500); await sleep(150);
  await click(page, 'Выбрать');
  await page.waitForFunction(() => window.__cap?.world?.vehicles?.length >= 0 && window.__cap.camera, null, { timeout: 90000 });
  await sleep(4000);
  await page.evaluate(() => {
    window.__manual();
    const c = window.__cap;
    c.over = null;
    c.tick = () => {
      const o = c.over; if (!o) return;
      const v = c.world.vehicles.find(v => v.id === c.player.currentVehicleId);
      const t = o.follow && v ? v : null;
      const x = (t ? t.x : o.x) + (o.dx || 0), y = (t ? t.y : o.y) + (o.dy || 0);
      Object.assign(c.camera, { x, y, targetX: x, targetY: y, zoom: o.zoom, targetZoom: o.zoom });
      if (o.angle !== undefined) Object.assign(c.camera, { angle: o.angle, targetAngle: o.angle });
    };
  });
  await sleep(100);
  return { browser, page };
}

const hideHud = page => page.addStyleTag({ content: '#game-container > *:not(#main-canvas):not(#gpu-canvas){visibility:hidden!important} #game-container > *:not(#main-canvas):not(#gpu-canvas) *{visibility:hidden!important}' });
const step = (page, ms = 1000 / 30) => page.evaluate(ms => window.__step(ms), ms);
const shot = async (page, dir, i) => { fs.mkdirSync(dir, { recursive: true }); await page.screenshot({ path: `${dir}/${String(i).padStart(4, '0')}.jpg`, type: 'jpeg', quality: 93 }); };
module.exports = { open, click, hideHud, step, shot, sleep };
