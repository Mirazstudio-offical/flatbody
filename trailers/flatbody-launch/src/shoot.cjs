// SPDX-License-Identifier: PolyForm-Strict-1.0.0
const L = require('./lib.cjs');
const V = process.env.FMT === 'v';
const OUT = `${process.env.WORK}/frames_${V ? 'v' : 'h'}`;
const A = V ? 0 : -Math.PI / 2;
const orient = async page => { if (V) { await page.setViewportSize({ width: 1080, height: 1920 }); await L.sleep(400); for (let i = 0; i < 5; i++) await L.step(page); } };
const only = process.argv.slice(3);
const group = process.argv[2];

// place a vehicle of `type` and put the player behind the wheel with a running engine
async function car(page, o) {
  await page.evaluate(async o => {
    const c = window.__cap, w = c.world, p = c.player;
    let v;
    if (o.type) {
      // the game rolls a random gearbox; an automatic spawns in P and stops dead, so roll until it is a manual
      for (let tries = 0; tries < 60; tries++) {
        const before = new Set(w.vehicles.map(v => v.id));
        c.host.spawnVehicle(o.type, { color: o.color || '#c0392b', x: o.x, y: o.y, angle: o.angle || 0 });
        v = w.vehicles.find(v => !before.has(v.id));
        if (v.engineState?.transmissionType === 'MANUAL') break;
        if (tries < 59) w.vehicles.splice(w.vehicles.indexOf(v), 1);
      }
      if (v.engineState?.transmissionType !== 'MANUAL') console.warn('no manual gearbox for ' + o.type);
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
    await L.hideHud(page); await orient(page);
    if (want('crash')) {
      await car(page, { x: 1790, y: 1725, speed: 1100 });
      await cam(page, { follow: true, zoom: 6, angle: A, dx: 25 });
      await rec(page, 'crash', 150, { keys: { KeyW: [0, 8] }, slow: i => i < 6 ? 1000 / 30 : 1000 / 140, zoom: k => 6 + 1.6 * k });
    }
    if (want('drift')) {
      await car(page, { type: 'sports', color: '#e0ab45', x: 1500, y: 1125, speed: 900 });
      await cam(page, { follow: true, zoom: 4.6, angle: A });
      await rec(page, 'drift', 75, { keys: { KeyW: [0, 75], KeyD: [0, 40], Space: [0, 14] }, slow: () => 1000 / 36, zoom: k => 4.4 + 0.9 * k });
    }
    if (want('truck')) {
      await car(page, { type: 'truck_semi', color: '#1f6f8b', x: 1400, y: 1125, speed: 420, trailer: 'trailer_semi_container' });
      await cam(page, { follow: true, zoom: 3.6, angle: A, dx: -40 });
      await run(page, 20);
      await rec(page, 'truck', 75, { keys: { KeyW: [0, 75], KeyA: [20, 34], KeyD: [40, 66] }, zoom: k => 3.4 + 0.7 * k });
    }
    if (want('smash')) {
      await car(page, { type: 'truck_semi', color: '#c0392b', x: 3600, y: 1725, speed: 800 });
      await cam(page, { x: 3900, y: 1725, zoom: 4.2, angle: A });
      await rec(page, 'smash', 90, { keys: { KeyW: [0, 90] }, slow: i => i < 8 ? 1000 / 30 : 1000 / 80 });
    }
    await browser.close();
  }
  if (group === 'city') {
    const { browser, page } = await L.open({ map: 'СТЕПНОЙ', spawn: 'Центральный Парк', cat: 'Спорт', veh: 'APEX GT-COUPE' });
    await L.hideHud(page); await orient(page);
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
    await browser.close();
  }
  if (group === 'life') {
    const { browser, page } = await L.open({ map: 'СТЕПНОЙ', spawn: 'Центральный Парк', cat: 'Спорт', veh: 'APEX GT-COUPE' });
    await env(page, 16, 'clear');
    await run(page, 30);
    await page.evaluate(() => window.__cap.exit()); await run(page, 20);
    console.log(await page.evaluate(() => window.__cap.player.isInVehicle));
    await L.hideHud(page); await orient(page);
    await cam(page, { x: 0, y: 0, zoom: 6, angle: A });
    await page.evaluate(() => { const c = window.__cap; c.tick = () => { const o = c.over; Object.assign(c.camera, { x: c.player.x, y: c.player.y, targetX: c.player.x, targetY: c.player.y, zoom: o.zoom, targetZoom: o.zoom }); }; });
    await rec(page, 'walk', 75, { keys: { KeyS: [0, 75], ShiftLeft: [20, 75] }, zoom: k => 6 + 1.5 * k });
    // the self-inspection screen is shot in landscape only; the vertical cut crops it
    if (!V) {
      await page.evaluate(() => { document.querySelectorAll('style').forEach(s => { if (s.textContent.includes('#game-container >')) s.remove(); }); });
      await page.keyboard.press('KeyC');
      // the screen mounts in real time, the game clock is virtual: wait for it before recording
      for (let i = 0; i < 100 && !(await page.getByText('ЧТО Я ЧУВСТВУЮ').first().isVisible()); i++) { await L.step(page); await L.sleep(100); }
      await page.getByText('ЧТО Я ЧУВСТВУЮ').first().waitFor({ timeout: 10000 });
      await run(page, 30); await L.sleep(1500); await run(page, 10);
      await rec(page, 'body', 60);
    }
    await browser.close();
  }
})().catch(e => { console.error(e); process.exit(1); });
