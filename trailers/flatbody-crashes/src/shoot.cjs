// SPDX-License-Identifier: PolyForm-Strict-1.0.0
const fs = require('fs');
const path = require('path');
const L = require('./lib.cjs');

const WORK = process.env.WORK;
const OUT = path.join(WORK, 'frames');
const META_PATH = path.join(WORK, 'meta.json');
const group = process.argv[2] || 'grid';
const only = process.argv.slice(3);
const want = n => !only.length || only.includes(n);

const FPS = 60;
const DT_REAL = 1000 / FPS;

function saveMeta(name, data) {
  fs.mkdirSync(WORK, { recursive: true });
  let cur = {};
  if (fs.existsSync(META_PATH)) {
    try { cur = JSON.parse(fs.readFileSync(META_PATH, 'utf8')); } catch {}
  }
  cur[name] = data;
  fs.writeFileSync(META_PATH, JSON.stringify(cur, null, 2));
}

async function clearExtraVehicles(page, keepIds = []) {
  await page.evaluate(keep => {
    const c = window.__cap, w = c.world;
    const set = new Set(keep);
    w.vehicles = w.vehicles.filter(v => set.has(v.id));
    if (w.detachedParts) w.detachedParts.length = 0;
    if (w.stains) w.stains.length = 0;
    if (w.skidMarks) w.skidMarks.length = 0;
    if (w.particles) w.particles.length = 0;
  }, keepIds);
}

async function spawnCar(page, o) {
  return page.evaluate(async o => {
    const c = window.__cap, w = c.world, p = c.player;
    let v;
    for (let tries = 0; tries < 60; tries++) {
      const before = new Set(w.vehicles.map(x => x.id));
      c.host.spawnVehicle(o.type, { color: o.color || '#dc2626', x: o.x, y: o.y, angle: o.angle || 0 });
      v = w.vehicles.find(x => !before.has(x.id));
      if (!v) continue;
      if (o.anyGearbox || v.engineState?.transmissionType === 'MANUAL') break;
      if (tries < 59) w.vehicles.splice(w.vehicles.indexOf(v), 1);
    }
    if (!v) throw new Error('Failed to spawn ' + o.type);

    const a = o.angle || 0;
    const sp = o.speed || 0;
    v.x = o.x; v.y = o.y; v.angle = a;
    v.vx = Math.cos(a) * sp; v.vy = Math.sin(a) * sp; v.speed = sp;
    v.lateralVelocity = 0; v.angularVelocity = 0;
    v.steerAngle = 0; v.targetSteerAngle = 0;
    v.isParked = Boolean(o.parked);
    v.handbrake = Boolean(o.handbrake);
    v.aiState = o.parked ? 'parked' : undefined;
    v.headlightsOn = Boolean(o.headlights);
    v.headlightMode = o.headlights ? 'high' : 'off';

    for (const e of [v.engine, v.engineState]) {
      if (e) {
        e.engineRunning = !o.parked;
        e.engineStalled = false;
        e.isStalled = false;
        if (e.transmissionType === 'MANUAL') e.gear = o.gear ?? 3;
        else if (e.transmissionType === 'AUTO') e.gear = o.parked ? 'P' : 'D';
      }
    }
    if (o.set) Object.assign(v, o.set);
    if (o.fuelLevel !== undefined) {
      v.fuel = v.fuel || {};
      v.fuel.tankLevel = o.fuelLevel;
      v.fuel.maxCapacity = Math.max(v.fuel.maxCapacity || 60, o.fuelLevel);
    }
    if (o.control) {
      const prev = w.vehicles.find(x => x.id === p.currentVehicleId);
      if (prev && prev !== v) prev.isPlayerControlled = false;
      p.isInVehicle = true;
      p.currentVehicleId = v.id;
      v.isPlayerControlled = true;
      p.x = o.x; p.y = o.y;
    } else {
      v.isPlayerControlled = false;
    }
    return v.id;
  }, o);
}

const cam = (page, o) => page.evaluate(o => { window.__cap.over = o; }, o);
const env = (page, hour, weather) => page.evaluate(([h, we]) => {
  const host = window.__cap.host;
  host.setTime(h);
  host.setWeather(we);
  const w = window.__cap.world;
  if (w) {
    w.weatherTransition = 1;
    if (we === 'rain') w.wetness = 1;
    else w.wetness = 0;
  }
}, [hour, weather]);

const setMeshView = (page, enabled) => page.evaluate(on => {
  const c = window.__cap;
  if (c.camera) c.camera.gridMode = on;
  if (c.world) c.world.cleanMode = on;
  if (typeof c.setDisplaySettings === 'function') {
    c.setDisplaySettings({ showSoftbodyMesh: on, smokeDensity: on ? 0 : 100 });
  }
  if (on && c.world) {
    if (c.world.particles) {
      c.world.particles = c.world.particles.filter(p =>
        p.type !== 'engine_smoke' && p.type !== 'tire_smoke' && p.type !== 'exhaust' &&
        p.type !== 'dust' && p.type !== 'flame' && p.type !== 'water_spray'
      );
    }
    if (c.world.stains) {
      for (const s of c.world.stains) { s.onFire = false; s.fireIntensity = 0; }
    }
    if (c.world.vehicles) {
      for (const v of c.world.vehicles) {
        if (v.damage) {
          v.damage.engineFire = false;
          v.damage.cabinFire = false;
          v.damage.fuelTankFire = false;
        }
      }
    }
  }
}, enabled);

const stripObscuringFx = (page) => page.evaluate(() => {
  const w = window.__cap.world;
  if (!w) return;
  w.cleanMode = true;
  if (w.particles && w.particles.length) {
    w.particles = w.particles.filter(p =>
      p.type !== 'engine_smoke' && p.type !== 'tire_smoke' && p.type !== 'exhaust' &&
      p.type !== 'dust' && p.type !== 'flame' && p.type !== 'water_spray'
    );
  }
  if (w.stains) {
    for (const s of w.stains) {
      if (s.onFire) { s.onFire = false; s.fireIntensity = 0; }
    }
  }
  if (w.vehicles) {
    for (const v of w.vehicles) {
      if (v.damage && (v.damage.engineFire || v.damage.cabinFire || v.damage.fuelTankFire)) {
        v.damage.engineFire = false;
        v.damage.cabinFire = false;
        v.damage.fuelTankFire = false;
      }
    }
  }
});

const warmup = async (page, n = 4, ms = DT_REAL) => {
  for (let i = 0; i < n; i++) await L.step(page, ms);
};

async function rec(page, name, frames, { keys = {}, slow = () => DT_REAL, onFrame, camFn, trackIds = [] } = {}) {
  const dir = path.join(OUT, name);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const held = new Set();
  const tStart = Date.now();
  const maxFrames = process.env.MAX_FRAMES ? Number(process.env.MAX_FRAMES) : frames;
  frames = Math.min(frames, maxFrames);
  const stats = { frames, events: {} };

  for (let i = 0; i < frames; i++) {
    for (const [k, spans] of Object.entries(keys)) {
      const on = spans.some(([a, b]) => i >= a && i < b);
      if (on && !held.has(k)) { await page.keyboard.down(k); held.add(k); }
      if (!on && held.has(k)) { await page.keyboard.up(k); held.delete(k); }
    }
    if (camFn) {
      const nextCam = camFn(i, i / frames);
      if (nextCam) await page.evaluate(o => { Object.assign(window.__cap.over, o); }, nextCam);
    }
    if (onFrame) await onFrame(i);

    const ms = slow(i);
    await L.step(page, ms);
    await L.shot(page, dir, i);

    if (trackIds.length) {
      const snap = await page.evaluate(ids => {
        const w = window.__cap.world;
        return {
          detached: w.detachedParts?.length || 0,
          fires: (w.stains || []).filter(s => s.onFire).length,
          cars: ids.map(id => {
            const v = w.vehicles.find(x => x.id === id);
            if (!v) return null;
            const d = v.damage || {};
            return {
              id, x: Math.round(v.x), y: Math.round(v.y), sp: Math.round(v.speed || 0),
              fc: +(d.frontCrumple || 0).toFixed(1),
              rc: +(d.rearCrumple || 0).toFixed(1),
              ld: +(d.leftDent || 0).toFixed(1),
              rd: +(d.rightDent || 0).toFixed(1),
              hd: Boolean(d.hoodDetached),
              fb: Boolean(d.frontBumperDetached),
              dl: Boolean(d.leftDoorDetached),
              dr: Boolean(d.rightDoorDetached),
              fire: Boolean(d.engineFire || d.fuelTankFire || d.cabinFire),
            };
          }).filter(Boolean),
        };
      }, trackIds);
      if (!stats.events.firstImpact && (snap.detached > 0 || snap.cars.some(c => c.fc > 0.5 || c.rc > 0.5 || c.ld > 0.5 || c.rd > 0.5))) {
        stats.events.firstImpact = i;
        stats.events.impactSnap = snap;
      }
      if (!stats.events.firstDetach && snap.detached > 0) stats.events.firstDetach = i;
      if (!stats.events.firstFire && (snap.fires > 0 || snap.cars.some(c => c.fire))) stats.events.firstFire = i;
      if (i === frames - 1) stats.events.endSnap = snap;
    }

    if (i === 0 || i === 4 || (i > 0 && i % 25 === 0)) {
      const elapsed = ((Date.now() - tStart) / 1000).toFixed(1);
      const per = ((Date.now() - tStart) / (i + 1)).toFixed(0);
      console.log(`  [${name}] frame ${i + 1}/${frames} (${elapsed}s, ${per}ms/f)`);
    }
  }
  for (const k of held) await page.keyboard.up(k);
  const totalSec = ((Date.now() - tStart) / 1000).toFixed(1);
  console.log(`OK ${name} (${frames} frames in ${totalSec}s) events:`, JSON.stringify(stats.events));
  saveMeta(name, stats);
}

const A_H = -Math.PI / 2;

(async () => {
  if (group === 'grid') {
    const { browser, page } = await L.open({ map: 'ПОЛИГОН', cat: 'Спорт', veh: 'APEX GT-COUPE' });
    await L.hideHud(page);

    // -----------------------------------------------------------------------
    // 1. BARRIER — Red Supercar frontal offset smash into concrete wall (Sunset)
    //    Outcome: hood & bumper detach flying over roof, concrete chips, glass burst, steam
    // -----------------------------------------------------------------------
    if (want('barrier')) {
      console.log('Shooting: barrier');
      await setMeshView(page, false);
      await clearExtraVehicles(page);
      await env(page, 17.75, 'clear');
      const superId = await spawnCar(page, {
        type: 'supercar', color: '#dc2626', x: 1850, y: 1712, angle: 0, speed: 1180,
        headlights: true, control: true, gear: 4,
      });
      await cam(page, { followId: superId, zoom: 5.5, angle: A_H, dx: 45, dy: 0 });
      await warmup(page, 3, DT_REAL);
      // Speed ramp: real-time approach -> 6x super slow-mo on contact -> gentle ease out
      await rec(page, 'barrier', 210, {
        keys: { KeyW: [[0, 12]] },
        slow: i => i < 11 ? DT_REAL : (i < 130 ? 1000 / 360 : 1000 / 120),
        camFn: (i, k) => {
          if (i < 18) return { followId: superId, zoom: 5.4 + 0.5 * (i / 18), dx: 40 };
          return { followId: null, x: 2088, y: 1718, zoom: 5.9 + 1.1 * ((i - 18) / 192), angle: A_H + Math.sin(k * 2.5) * 0.04 };
        },
        trackIds: [superId],
      });
    }

    // -----------------------------------------------------------------------
    // 1B. BARRIER_MESH — Clean X-Ray softbody mesh replay (NO smoke/fire/dust)
    //     Outcome: crystal-clear frontal crumple, red/amber bent beams, broken hood hinges
    //     Run in a separate `shoot.cjs grid barrier_mesh` process so barriers are intact.
    // -----------------------------------------------------------------------
    if (want('barrier_mesh')) {
      console.log('Shooting: barrier_mesh');
      await clearExtraVehicles(page);
      await env(page, 15.5, 'clear');
      await setMeshView(page, true);
      const superId = await spawnCar(page, {
        type: 'supercar', color: '#dc2626', x: 1850, y: 1712, angle: 0, speed: 1180,
        headlights: false, control: true, gear: 4,
      });
      await cam(page, { followId: superId, zoom: 6.4, angle: A_H, dx: 26, dy: 0 });
      await warmup(page, 3, DT_REAL);
      await rec(page, 'barrier_mesh', 170, {
        keys: { KeyW: [[0, 12]] },
        slow: i => i < 10 ? DT_REAL : (i < 120 ? 1000 / 360 : 1000 / 120),
        onFrame: () => stripObscuringFx(page),
        camFn: (i, k) => ({
          followId: superId,
          zoom: 6.4 + 1.4 * Math.min(1, i / 120),
          dx: i < 14 ? 26 * (1 - i / 14) : 0,
          dy: 0,
          angle: A_H + Math.sin(k * 2.0) * 0.02,
        }),
        trackIds: [superId],
      });
      await setMeshView(page, false);
    }

    // -----------------------------------------------------------------------
    // 2. TBONE — Yellow Sedan T-boned by orange KamAZ 5511 dump truck (Midday)
    //    Outcome: massive side intrusion, door ripped off hinges, violent spinout
    // -----------------------------------------------------------------------
    if (want('tbone')) {
      console.log('Shooting: tbone');
      await setMeshView(page, false);
      await clearExtraVehicles(page);
      await env(page, 13.5, 'clear');
      // Hide static intercept KamAZ if present by clearing vehicles above
      const sedanId = await spawnCar(page, {
        type: 'sedan', color: '#f59e0b', x: 3425, y: 4000, angle: 0, speed: 440,
        control: true, gear: 3,
      });
      const truckId = await spawnCar(page, {
        type: 'truck_semi', color: '#ea580c', x: 3600, y: 3710, angle: Math.PI / 2, speed: 700,
        control: false, gear: 4,
      });
      await cam(page, { followId: null, x: 3600, y: 4050, zoom: 4.85, angle: A_H });
      await warmup(page, 2, DT_REAL);
      await rec(page, 'tbone', 210, {
        slow: i => i < 18 ? DT_REAL : (i < 120 ? 1000 / 320 : 1000 / 90),
        camFn: (i, k) => {
          const z = i < 20 ? 4.85 : (4.85 + 1.0 * Math.min(1, (i - 20) / 140));
          return { x: 3615 + k * 25, y: 4065 + k * 95, zoom: z, angle: A_H };
        },
        trackIds: [sedanId, truckId],
      });
    }

    // -----------------------------------------------------------------------
    // 3. GUARDRAIL — Rainy blue-hour hydroplane & W-beam guardrail spark grind
    //    Outcome: wet asphalt reflections, headlight HDR bloom, deformed guardrail, sparks
    // -----------------------------------------------------------------------
    if (want('guardrail')) {
      console.log('Shooting: guardrail');
      await setMeshView(page, false);
      await clearExtraVehicles(page);
      await env(page, 20.3, 'rain');
      const sportsId = await spawnCar(page, {
        type: 'sports', color: '#38bdf8', x: 3260, y: 1748, angle: -0.38, speed: 980,
        headlights: true, control: true, gear: 4,
      });
      await cam(page, { followId: sportsId, zoom: 4.8, angle: A_H, dx: 45, dy: -16 });
      await warmup(page, 2, DT_REAL);
      await rec(page, 'guardrail', 200, {
        keys: { KeyW: [[0, 22]], KeyA: [[0, 12]], Space: [[10, 20]] },
        slow: i => i < 14 ? DT_REAL : (i < 110 ? 1000 / 280 : 1000 / 110),
        camFn: (i, k) => ({
          followId: sportsId,
          zoom: 4.8 + 0.8 * k,
          dx: 38, dy: -14,
          angle: A_H,
        }),
        trackIds: [sportsId],
      });
    }

    // -----------------------------------------------------------------------
    // 4. PILEUP — Heavy Semi-Truck chains 3 cars -> Fuel Fire spreads (Dusk!)
    //    Outcome: 4-car domino crash, leaking gasoline, WebGL2 Blackbody volumetric fire
    // -----------------------------------------------------------------------
    if (want('pileup')) {
      console.log('Shooting: pileup');
      await setMeshView(page, false);
      await clearExtraVehicles(page);
      await env(page, 19.75, 'clear');
      const car1 = await spawnCar(page, {
        type: 'sedan', color: '#f1f5f9', x: 1845, y: 1125, angle: 0.04, speed: 0,
        parked: true, headlights: true, fuelLevel: 55,
      });
      const car2 = await spawnCar(page, {
        type: 'compact_matiz', color: '#84cc16', x: 1902, y: 1128, angle: -0.06, speed: 0,
        parked: true, fuelLevel: 50,
      });
      const car3 = await spawnCar(page, {
        type: 'suv', color: '#b91c1c', x: 1958, y: 1122, angle: 0.05, speed: 0,
        parked: true, headlights: true, fuelLevel: 65,
      });
      const truck = await spawnCar(page, {
        type: 'truck_semi', color: '#1d4ed8', x: 1620, y: 1125, angle: 0, speed: 940,
        headlights: true, control: true, gear: 4,
      });
      await cam(page, { followId: null, x: 1910, y: 1125, zoom: 4.1, angle: A_H });
      await warmup(page, 2, DT_REAL);

      await rec(page, 'pileup', 260, {
        keys: { KeyW: [[0, 20]] },
        slow: i => i < 14 ? DT_REAL : (i < 110 ? 1000 / 280 : (i < 180 ? 1000 / 60 : 1000 / 30)),
        onFrame: async i => {
          // Right after the violent tank-crushing pileup, if RNG didn't ignite fuel yet, spark the spilled gasoline
          // so the trailer demonstrates the game's real Blackbody volumetric fire lifecycle & puddle spread!
          if (i === 42) {
            await page.evaluate(ids => {
              const w = window.__cap.world;
              if (!w.stains) w.stains = [];
              const c1 = w.vehicles.find(v => v.id === ids[0]);
              const c2 = w.vehicles.find(v => v.id === ids[1]);
              if (c1 && c2) {
                for (const [k, c] of [[0, c1], [1, c2]]) {
                  w.stains.push({
                    id: `trail_fuel_${k}_${Date.now()}`,
                    x: c.x + (k ? -6 : 6), y: c.y + (k ? 4 : -3),
                    radius: 14, maxRadius: 34, type: 'fuel',
                    alpha: 0.9, life: 0, maxLife: 180,
                    onFire: true, fireIntensity: 1.0,
                  });
                  c.damage = c.damage || {};
                  c.damage.fuelTankFire = true;
                  c.damage.fireOrigin = 'rear';
                  c.damage.fireTimer = k === 0 ? 18 : 6;
                  c.damage.fireIntensity = 0.95;
                }
              }
            }, [car1, car2]);
          }
        },
        camFn: (i, k) => ({
          x: 1900 + k * 75,
          y: 1125 + Math.sin(k * 2.0) * 8,
          zoom: i < 120 ? 4.1 + 0.6 * (i / 120) : 4.7 - 0.5 * ((i - 120) / 140),
          angle: A_H,
        }),
        trackIds: [truck, car1, car2, car3],
      });
    }

    // -----------------------------------------------------------------------
    // 5. BUS — New PAZ-4234 city bus vs speeding hot hatch + tire/container yard
    //    Outcome: dramatic mass asymmetry; hatch crushed, bus pushed into tires/containers
    // -----------------------------------------------------------------------
    if (want('bus')) {
      console.log('Shooting: bus');
      await setMeshView(page, false);
      await clearExtraVehicles(page);
      await env(page, 14.5, 'overcast');
      const busId = await spawnCar(page, {
        type: 'bus', color: '#e2e8f0', x: 3060, y: 1770, angle: 0, speed: 300,
        headlights: true, control: false, gear: 2,
      });
      const hatchId = await spawnCar(page, {
        type: 'hatch_hot', color: '#ef4444', x: 3150, y: 1995, angle: -Math.PI / 2, speed: 880,
        headlights: true, control: true, gear: 4,
      });
      await cam(page, { followId: null, x: 3150, y: 1795, zoom: 4.4, angle: A_H });
      await warmup(page, 2, DT_REAL);
      await rec(page, 'bus', 210, {
        slow: i => i < 14 ? DT_REAL : (i < 115 ? 1000 / 300 : 1000 / 90),
        camFn: (i, k) => ({
          x: 3155 + k * 55,
          y: 1795 - k * 35,
          zoom: 4.3 + 0.7 * k,
          angle: A_H,
        }),
        trackIds: [busId, hatchId],
      });
    }

    // -----------------------------------------------------------------------
    // 5B. BUS_MESH — Clean X-Ray softbody mesh of PAZ-4234 V-bend vs crushed hatch
    //     Outcome: zero smoke/fire/dust so chassis bend and intrusion beams read clearly
    // -----------------------------------------------------------------------
    if (want('bus_mesh')) {
      console.log('Shooting: bus_mesh');
      await clearExtraVehicles(page);
      await env(page, 14.5, 'overcast');
      await setMeshView(page, true);
      const busId = await spawnCar(page, {
        type: 'bus', color: '#e2e8f0', x: 3060, y: 1770, angle: 0, speed: 300,
        headlights: false, control: false, gear: 2,
      });
      const hatchId = await spawnCar(page, {
        type: 'hatch_hot', color: '#ef4444', x: 3150, y: 1995, angle: -Math.PI / 2, speed: 880,
        headlights: false, control: true, gear: 4,
      });
      await cam(page, { followId: null, x: 3165, y: 1765, zoom: 4.35, angle: A_H });
      await warmup(page, 2, DT_REAL);
      await rec(page, 'bus_mesh', 210, {
        slow: i => i < 14 ? DT_REAL : (i < 115 ? 1000 / 300 : 1000 / 90),
        onFrame: () => stripObscuringFx(page),
        camFn: (i, k) => ({
          x: 3170 + k * 75,
          y: 1760 - k * 30,
          zoom: 4.35 + 0.35 * k,
          angle: A_H,
        }),
        trackIds: [busId, hatchId],
      });
      await setMeshView(page, false);
    }

    await browser.close();
  }

  // -------------------------------------------------------------------------
  // 6. TRAIN — 250-ton TEP70BS Express vs. stalled SUV at level crossing (Dusk!)
  //    Location: Flatbody — Степной переезд 18 км (x=18321, y=8740)
  // -------------------------------------------------------------------------
  if (group === 'rail') {
    const { browser, page } = await L.open({
      map: 'СТЕПНОЙ',
      spawn: 'Развилка 1',
      cat: 'Спорт',
      veh: 'APEX GT-COUPE',
    });
    await L.hideHud(page);
    await env(page, 18.4, 'clear');

    // Stage a bright yellow SUV dead-center on crossing_canyon_west (18321, 8740)
    // and move the real express train consist to ~240px west so it arrives at full speed
    const CROSS_X = 18321;
    const TRACK_Y = 8740;
    const suvId = await spawnCar(page, {
      type: 'suv', color: '#facc15', x: CROSS_X, y: TRACK_Y, angle: Math.PI / 2, speed: 0,
      parked: true, headlights: true, control: true,
    });

    await cam(page, { followId: null, x: CROSS_X, y: TRACK_Y, zoom: 3.4, angle: A_H });
    await warmup(page, 5, DT_REAL);

    const railInfo = await page.evaluate(({ cx, ty }) => {
      const c = window.__cap, w = c.world, ts = c.TrainSystem;
      if (!ts) return { ok: false, reason: 'no TrainSystem' };
      const consists = ts.getConsists();
      const rs = w.rollingStock || [];
      let chosen = consists.find(x => x.id === 'train_pass_express' || x.id === 'train_pass_12' || (x.name && x.name.includes('Экспресс')));
      if (!chosen) chosen = consists.find(x => x.carIds && x.carIds.length > 0 && !x.isParked);
      if (!chosen) chosen = consists[0];
      if (!chosen) return { ok: false, reason: 'no consists', count: consists.length, rs: rs.length };

      // Ensure train is active & unparked with its cars in world.rollingStock
      if (chosen.isParked && chosen.storedCars && chosen.storedCars.length) {
        for (const sc of chosen.storedCars) {
          if (!rs.some(x => x.id === sc.id)) rs.push(sc);
        }
        chosen.isParked = false;
      }
      const head = rs.find(x => x.id === chosen.headCarId);
      if (!head) return { ok: false, reason: 'no head car', chosenId: chosen.id, rs: rs.length };

      // Shift entire consist so locomotive nose approaches crossing at ~210px west, heading East (+1)
      const desiredHeadX = cx - 210 - (head.length || 160) * 0.5;
      const dx = desiredHeadX - head.x;
      const dy = ty - head.y;
      for (const cid of chosen.carIds) {
        const car = rs.find(x => x.id === cid);
        if (!car) continue;
        car.x += dx;
        car.y += dy;
        car.angle = 0;
        car.isFlipped = false;
        car.isSectionB = false;
      }
      chosen.direction = 1;
      chosen.speed = 460;
      chosen.targetSpeed = 460;
      chosen.maxSpeed = 480;
      chosen.emergencyBrake = false;
      chosen.emergencyBrakeTimer = 0;
      // Clear route stop so it charges straight through crossing without braking
      chosen.routeSteps = [{ id: 'rush', type: 'travel', targetX: cx + 8000, targetY: ty, speedLimit: 480 }];
      chosen.currentStepIndex = 0;

      // Update player/camera position so world streaming keeps crossing & train loaded
      c.player.x = cx; c.player.y = ty;

      return {
        ok: true, id: chosen.id, name: chosen.name, cars: chosen.carIds.length,
        headX: head.x, headY: head.y, headLen: head.length, speed: chosen.speed,
      };
    }, { cx: CROSS_X, ty: TRACK_Y });
    console.log('RAIL STAGE:', JSON.stringify(railInfo));

    await rec(page, 'train', 230, {
      slow: i => i < 24 ? DT_REAL : (i < 130 ? 1000 / 320 : 1000 / 90),
      camFn: (i, k) => ({
        x: CROSS_X + 35 * k,
        y: TRACK_Y + 12 * k,
        zoom: i < 26 ? 3.2 : (3.2 + 0.9 * Math.min(1, (i - 26) / 140)),
        angle: A_H,
      }),
      trackIds: [suvId],
    });

    await browser.close();
  }
})().catch(err => {
  console.error(err);
  process.exit(1);
});
