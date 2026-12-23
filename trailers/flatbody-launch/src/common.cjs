// SPDX-License-Identifier: PolyForm-Strict-1.0.0
const L = require('./lib.cjs');
const S = process.env.WORK;
async function car(page, o) {
  return page.evaluate(async o => {
    const c = window.__cap, w = c.world, p = c.player;
    const before = new Set(w.vehicles.map(v => v.id));
    c.host.spawnVehicle(o.type, { color: o.color || '#e8a317', x: o.x, y: o.y, angle: o.angle || 0 });
    const v = w.vehicles.find(v => !before.has(v.id));
    const old = w.vehicles.find(x => x.id === p.currentVehicleId);
    if (old && old !== v) { old.isPlayerControlled = false; old.isParked = true; old.x = -5000; }
    p.isInVehicle = true; p.currentVehicleId = v.id; v.isPlayerControlled = true; v.isParked = false; v.handbrake = false;
    Object.assign(v, { x: o.x, y: o.y, angle: o.angle || 0, vx: 0, vy: 0, speed: 0 }); p.x = o.x; p.y = o.y;
    for (const e of [v.engine, v.engineState]) if (e) { e.engineRunning = true; e.engineStalled = false; e.isStalled = false; }
    Object.assign(v, o.set || {});
    return v.id;
  }, o);
}
const cam = (page, o) => page.evaluate(o => { window.__cap.over = o; }, o);
const env = (page, t, w) => page.evaluate(([t, w]) => { const h = window.__cap.host; h.setTime(t); h.setWeather(w); window.__cap.world.weatherTransition = 1; }, [t, w]);
const run = async (page, n, ms) => { for (let i = 0; i < n; i++) await L.step(page, ms); };
async function rec(page, dir, frames, { keys = {}, ms = 1000 / 30, zoom, each } = {}) {
  const held = new Set();
  for (let i = 0; i < frames; i++) {
    for (const [k, spans] of Object.entries(keys)) {
      const on = spans.some(([a, b]) => i >= a && i < b);
      if (on && !held.has(k)) { await page.keyboard.down(k); held.add(k); }
      if (!on && held.has(k)) { await page.keyboard.up(k); held.delete(k); }
    }
    if (zoom) await page.evaluate(z => { window.__cap.over.zoom = z; }, zoom(i / frames));
    if (each) await each(i);
    await L.step(page, ms);
    await L.shot(page, dir, i);
  }
  for (const k of held) await page.keyboard.up(k);
}
module.exports = { L, S, car, cam, env, run, rec };
