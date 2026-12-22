// SPDX-License-Identifier: PolyForm-Strict-1.0.0
const L = require('./lib.cjs');
const OUT = `${process.env.WORK}/frames`;
const only = process.argv.slice(3);
const group = process.argv[2];

// place a vehicle of `type` and put the player behind the wheel with a running engine
async function car(page, o) {
  await page.evaluate(async o => {
    const c = window.__cap, w = c.world, p = c.player;
    let v;
    if (o.type) {
      const before = new Set(w.vehicles.map(v => v.id));
      c.host.spawnVehicle(o.type, { color: o.color || '#c0392b', x: o.x, y: o.y, angle: o.angle || 0 });
      v = w.vehicles.find(v => !before.has(v.id));
    } else v = w.vehicles.find(v => v.id === p.currentVehicleId) || w.vehicles.find(v => v.isPlayerControlled);
    const old = w.vehicles.find(x => x.id === p.currentVehicleId);
    if (old && old !== v) { old.isPlayerControlled = false; old.isParked = true; old.x = -5000; }
    p.isInVehicle = true; p.currentVehicleId = v.id; v.isPlayerControlled = true; v.isParked = false; v.handbrake = false;
    const sp = o.speed || 0, a = o.angle || 0;
    Object.assign(v, { x: o.x, y: o.y, angle: a, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, speed: sp });
    p.x = o.x; p.y = o.y;
    for (const e of [v.engine, v.engineState]) if (e) { e.engineRunning = true; e.engineStalled = false; e.isStalled = false; }
    if (o.headlights !== undefined) v.headlightsOn = o.headlights;
    if (o.plow) v.frontAttachmentId = 'blade_dozer';
    if (o.trailer) {
      const before = new Set(w.vehicles.map(v => v.id));
      c.host.spawnVehicle(o.trailer, { color: '#d9d9d9', x: o.x - 150, y: o.y, angle: a });
      const t = w.vehicles.find(v => !before.has(v.id));
      const ph = await import('/src/physics.ts');
      v.trailerId = null; ph.hitchTrailerToVehicle(v, t, w);
      t.trailerBrakesConnected = true; t.trailerPlugConnected = true; t.trailerParkingBrakeEngaged = false;
    }
  }, o);
}
const cam = (page, o) => page.evaluate(o => { window.__cap.over = o; }, o);
const env = (page, t, w) => page.evaluate(([t, w]) => { const h = window.__cap.host; h.setTime(t); h.setWeather(w); if (window.__cap.world) window.__cap.world.weatherTransition = 1; }, [t, w]);
const run = async (page, n, ms) => { for (let i = 0; i < n; i++) await L.step(page, ms); };

// keys: {KeyW:[from,to]}, slow(i) -> sim ms per video frame
async function rec(page, name, frames, { keys = {}, slow = () => 1000 / 30, zoom } = {}) {
  const dir = `${OUT}/${name}`, held = new Set();
  for (let i = 0; i < frames; i++) {
    for (const [k, [a, b]] of Object.entries(keys)) {
      if (i >= a && i < b && !held.has(k)) { await page.keyboard.down(k); held.add(k); }
      if (i >= b && held.has(k)) { await page.keyboard.up(k); held.delete(k); }
    }
    if (zoom) await page.evaluate(z => { window.__cap.over.zoom = z; }, zoom(i / frames));
    await L.step(page, slow(i));
    await L.shot(page, dir, i);
  }
  for (const k of held) await page.keyboard.up(k);
  console.log('ok', name);
}
const want = n => !only.length || only.includes(n);

(async () => {
  if (group === 'poly') {
    const { browser, page } = await L.open({ map: 'ПОЛИГОН', cat: 'Спорт', veh: 'APEX GT-COUPE' });
    await L.hideHud(page);
    if (want('crash')) {
      await car(page, { x: 1790, y: 1725, speed: 1100 });
      await cam(page, { follow: true, zoom: 6, angle: -Math.PI / 2, dx: 25 });
      await rec(page, 'crash', 150, { keys: { KeyW: [0, 8] }, slow: i => i < 6 ? 1000 / 30 : 1000 / 140, zoom: k => 6 + 1.6 * k });
    }
    if (want('drift')) {
      await car(page, { type: 'sports', color: '#e0ab45', x: 1500, y: 1125, speed: 900 });
      await cam(page, { follow: true, zoom: 4.6, angle: -Math.PI / 2 });
      await rec(page, 'drift', 75, { keys: { KeyW: [0, 75], KeyD: [0, 40], Space: [0, 14] }, slow: () => 1000 / 36, zoom: k => 4.4 + 0.9 * k });
    }
    if (want('truck')) {
      await car(page, { type: 'truck_semi', color: '#1f6f8b', x: 1400, y: 1125, speed: 420, trailer: 'trailer_semi_container' });
      await cam(page, { follow: true, zoom: 3.6, angle: -Math.PI / 2, dx: -40 });
      await run(page, 20);
      await rec(page, 'truck', 75, { keys: { KeyW: [0, 75], KeyA: [20, 34], KeyD: [40, 66] }, zoom: k => 3.4 + 0.7 * k });
    }
    if (want('smash')) {
      await car(page, { type: 'truck_semi', color: '#c0392b', x: 3600, y: 1725, speed: 800 });
      await cam(page, { x: 3900, y: 1725, zoom: 4.2, angle: -Math.PI / 2 });
      await rec(page, 'smash', 90, { keys: { KeyW: [0, 90] }, slow: i => i < 8 ? 1000 / 30 : 1000 / 80 });
    }
    await browser.close();
  }
  if (group === 'city') {
    const { browser, page } = await L.open({ map: 'СТЕПНОЙ', spawn: 'Центральный Парк', cat: 'Спорт', veh: 'APEX GT-COUPE' });
    await L.hideHud(page);
    const base = await page.evaluate(() => { const c = window.__cap; const v = c.world.vehicles.find(v => v.id === c.player.currentVehicleId); return { x: v.x, y: v.y, a: v.angle }; });
    console.log(base);
    if (want('night')) {
      await env(page, 23, 'rain');
      await car(page, { x: base.x, y: base.y, angle: base.a, speed: 350, headlights: true });
      await cam(page, { follow: true, zoom: 3.4, angle: base.a });
      await page.keyboard.press('KeyL'); await run(page, 40);
      await car(page, { x: base.x, y: base.y, angle: base.a, speed: 300, headlights: true });
      await rec(page, 'night', 75, { keys: { KeyW: [0, 50] }, zoom: k => 3.2 + 0.9 * k });
    }
    if (want('snow')) {
      await env(page, 13, 'snow'); await page.evaluate(() => { window.__cap.world.snowCover = 1; });
      await car(page, { type: 'tractor_mtz82', color: '#2f6fd0', x: base.x, y: base.y, angle: base.a, speed: 130, plow: true });
      await cam(page, { follow: true, zoom: 6.5, angle: base.a });
      await run(page, 120);
      await car(page, { x: base.x, y: base.y, angle: base.a, speed: 130 });
      await rec(page, 'snow', 75, { keys: { KeyW: [0, 75] }, zoom: k => 6.2 + 1.3 * k });
    }
    if (want('excav')) {
      await env(page, 11, 'clear');
      await car(page, { type: 'excavator_ek12', color: '#e8a317', x: base.x, y: base.y, angle: base.a, speed: 0 });
      await cam(page, { follow: true, zoom: 7, angle: base.a });
      await run(page, 10);
      await rec(page, 'excav', 75, { keys: { KeyW: [0, 75], KeyA: [15, 60] }, zoom: k => 6.6 + 1.2 * k });
    }
    await browser.close();
  }
  if (group === 'life') {
    const { browser, page } = await L.open({ map: 'СТЕПНОЙ', spawn: 'Центральный Парк', cat: 'Спорт', veh: 'APEX GT-COUPE' });
    await env(page, 16, 'clear');
    await run(page, 30);
    await page.evaluate(() => window.__cap.exit()); await run(page, 20);
    console.log(await page.evaluate(() => window.__cap.player.isInVehicle));
    await L.hideHud(page).then(async () => {});
    await cam(page, { x: 0, y: 0, zoom: 6, angle: -Math.PI / 2 });
    await page.evaluate(() => { const c = window.__cap; c.tick = () => { const o = c.over; Object.assign(c.camera, { x: c.player.x, y: c.player.y, targetX: c.player.x, targetY: c.player.y, zoom: o.zoom, targetZoom: o.zoom }); }; });
    await rec(page, 'walk', 75, { keys: { KeyS: [0, 75], ShiftLeft: [20, 75] }, zoom: k => 6 + 1.5 * k });
    await page.evaluate(() => { document.querySelectorAll('style').forEach(s => { if (s.textContent.includes('#game-container >')) s.remove(); }); });
    await page.keyboard.press('Tab'); await run(page, 25);
    await rec(page, 'inv', 45);
    await page.keyboard.press('Escape'); await run(page, 15);
    await page.keyboard.press('KeyC'); await run(page, 30);
    await rec(page, 'body', 45);
    await browser.close();
  }
})().catch(e => { console.error(e); process.exit(1); });
