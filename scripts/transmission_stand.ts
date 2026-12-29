/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
/**
 * Transmission test stand (roadmap stage 0, docs/ROADMAP_TRANSMISSION.md).
 *
 * Runs the real updateVehiclePhysics headlessly with scripted driver input and
 * prints a table, so gearbox changes can be compared before/after without
 * driving by hand.
 *
 * Execution: npx tsx scripts/transmission_stand.ts [scenario ...]
 *   scenarios: accel, shiftgrind, stop, top, heavy, shiftpause, overrev, clutch, creep,
 *     selector, range, hill, hillhold, parking, cornering, swerve, trailer, enginebrake, coastturn, pulse, hydro, wall, atf, lever, handover, all (default)
 *   --check: run everything and exit with code 1 if the output differs from the golden file
 *   --update: rewrite the golden file after an intentional change
 *   trace <transmissionId> [seconds] [startKmh] [brake]: per-row dump for debugging the stand
 *
 * The powertrain is pinned (same engine, tune, tires) so only the gearbox
 * differs between rows. Results are deterministic: Math.random is seeded.
 */

Object.assign(globalThis, {
  window: globalThis,
  localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  document: {
    createElement: () => ({ appendChild: () => {}, click: () => {} }),
    body: { appendChild: () => {}, removeChild: () => {} },
  },
});

// Deterministic randomness (physics uses Math.random for smoke, sparks, knock...)
let rngState = 123456789;
Math.random = () => {
  rngState = (rngState * 1664525 + 1013904223) >>> 0;
  return rngState / 4294967296;
};

import { readFileSync, writeFileSync } from 'node:fs';
import type { Building, CarType, GameWorld, InputState, RoadSegment, Vehicle } from '../src/types';

// The src modules import each other in a cycle (vehicleHelpers -> items ->
// nodeBeamPhysics -> softbodyDamage -> vehicleHelpers), and softbodyDamage reads
// a constant at load time. The bundler orders this correctly for the game; here
// softbodyDamage must be loaded first. Dynamic imports also let the browser
// polyfills above run before any src module touches localStorage.
await import('../src/softbodyDamage');
const { CAR_CONFIGS, restoreDriverControls, createDefaultEngineState, createDefaultFuelSystem, PX_S_TO_SPEED_KMH } = await import('../src/vehicleHelpers');
const { selectLeverGear, takeOverTrafficGearbox, updateVehiclePhysics, updateVehicleSystems, getSurfaceTypeAt } = await import('../src/physics');
const { getTerrainSlope } = await import('../src/terrainElevation');
const { applyPowertrain, getPowertrainPickByIds } = await import('../src/powertrainVariants');

const DT = 1 / 60;
const VEHICLE_TYPE: CarType = 'sedan';

interface GearboxCase {
  label: string;
  transmissionId: string;
}

const GEARBOXES: GearboxCase[] = [
  { label: 'MT5 (trn_mt5_city)', transmissionId: 'trn_mt5_city' },
  { label: 'AT5 (trn_at5)', transmissionId: 'trn_at5' },
  { label: 'AT8 (trn_at8)', transmissionId: 'trn_at8' },
  { label: 'AMT5 (trn_amt5)', transmissionId: 'trn_amt5' },
  { label: 'DSG6 (trn_dsg6)', transmissionId: 'trn_dsg6' },
  { label: 'CVT (trn_cvt_econ)', transmissionId: 'trn_cvt_econ' },
  { label: 'CVT (trn_cvt_sport)', transmissionId: 'trn_cvt_sport' },
];

function createMockWorld(): GameWorld {
  return {
    vehicles: [],
    props: [],
    buildings: [],
    // A straight asphalt road under the car (x axis), cut into short segments so
    // the surface index covers it end to end. Without it the car would drive on
    // the default grass (extra drag, grip 0.72) and every number would be off.
    roads: Array.from({ length: 30 }, (_, k) => ({
      id: `stand_road_${k}`,
      x1: -1000 + k * 2000,
      y1: 0,
      x2: 1000 + k * 2000,
      y2: 0,
      lanes: 2,
      width: 600, // wide on purpose: the car drifts sideways slightly at speed (no steering input)
      isAvenue: false,
      direction: 'horizontal',
      name: 'stand',
      lanePaths: [],
    })) as unknown as RoadSegment[],
    intersections: [],
    particles: [],
    trafficLights: [],
    time: 12,
    weather: 'clear',
    stains: [],
    groundItems: [],
    puddles: [],
    birds: [],
    critters: [],
    pedestrians: [],
    towingRopes: [],
    guardrails: [],
  } as unknown as GameWorld;
}

function emptyInput(): InputState {
  return {
    forward: false,
    backward: false,
    left: false,
    right: false,
    handbrake: false,
    sprint: false,
    actionE: false,
    hornH: false,
    headlightsL: false,
    timeToggleT: false,
    cameraZoomC: false,
    minimapZoomM: false,
    resetR: false,
    turnLeftQ: false,
    turnRightZ: false,
    shiftUp: false,
    shiftDown: false,
    hazardX: false,
    mouseX: 0,
    mouseY: 0,
    isMouseDown: false,
  };
}

function spawn(world: GameWorld, transmissionId: string, speedKmh = 0, vehicleType: CarType = VEHICLE_TYPE, engineId = 'eng_16_16v'): Vehicle {
  const cfg = CAR_CONFIGS[vehicleType];
  const speedPx = speedKmh / PX_S_TO_SPEED_KMH;
  const veh = {
    id: `stand_${transmissionId}`,
    type: vehicleType,
    nameRu: cfg.name,
    x: 0,
    y: 0,
    angle: 0,
    speed: speedPx,
    vx: speedPx,
    vy: 0,
    angularVelocity: 0,
    steerAngle: 0,
    width: cfg.width,
    length: cfg.length,
    mass: cfg.mass,
    color: '#0284c7',
    isPlayer: false,
    isPlayerControlled: true,
    isDrivingTraffic: false,
    isParked: false,
    engineState: createDefaultEngineState(vehicleType),
    fuelSystem: createDefaultFuelSystem(vehicleType),
  } as unknown as Vehicle;

  const pick = getPowertrainPickByIds({
    engineId,
    transmissionId,
    tuneId: 'tune_stock',
    tireSetId: 'tir_summer_city',
    turboKitId: 'trb_none',
  });
  if (!pick) throw new Error(`powertrain pick failed for ${transmissionId}`);
  applyPowertrain(veh, pick);
  // A diesel engine on petrol would be judged as misfuelled by updateVehicleSystems
  if (veh.fuelSystem && pick.engine.fuel === 'diesel') {
    veh.fuelSystem.fuelType = 'diesel';
    veh.fuelSystem.octaneNumber = 45;
  }

  const eng = veh.engineState;
  if (!eng) throw new Error('engineState missing');
  const idle = eng.idleRPM ?? 850;
  eng.engineRunning = true;
  eng.ignition = true;
  eng.isStalled = false;
  eng.engineStalled = false;
  eng.engineRPM = idle;
  eng.temperature = 88;
  eng.oilPressure = 100;
  if (eng.transmissionType === 'AUTO') {
    eng.autoGearMode = 'D';
    eng.currentGear = 1;
  } else {
    eng.currentGear = speedKmh > 0 ? 3 : 0;
  }
  world.vehicles.push(veh);
  return veh;
}

interface ShiftEvent {
  t: number;
  from: number;
  to: number;
  kmh: number;
  rpm: number;
}

interface StepLog {
  t: number;
  kmh: number;
  rpm: number;
  gear: number;
  health: number;
  stalled: boolean;
  clutch: number;
}

function step(world: GameWorld, veh: Vehicle, input: InputState): void {
  updateVehiclePhysics(veh, input, world, [], [], DT);
}

function snapshot(veh: Vehicle, t: number): StepLog {
  const eng = veh.engineState;
  return {
    t,
    kmh: Math.abs(veh.speed) * PX_S_TO_SPEED_KMH,
    rpm: eng?.engineRPM ?? 0,
    gear: eng?.currentGear ?? 0,
    health: eng?.transmissionHealth ?? 0,
    stalled: !(eng?.engineRunning ?? false),
    clutch: eng?.clutchPedal ?? 0,
  };
}

function fmt(n: number | undefined, digits = 1): string {
  return n === undefined ? '  -  ' : n.toFixed(digits);
}

// ---------------------------------------------------------------------------
// Scenario 1: full-throttle 0 -> 100 km/h. Manual gearbox is shifted by a bot
// at 90% of the redline, like a competent driver.
// ---------------------------------------------------------------------------
function scenarioAccel(): void {
  console.log('\n=== accel: 0-100 km/h, full throttle (manual shifted by bot at 90% redline) ===');
  console.log('gearbox                | 0-60  | 0-100 | shifts | max rpm | health lost | stalled');
  for (const gb of GEARBOXES) {
    const world = createMockWorld();
    const veh = spawn(world, gb.transmissionId, 0);
    const eng = veh.engineState!;
    const isManual = eng.transmissionType === 'MANUAL';
    const redline = eng.redlineRPM ?? 6500;
    let t0to60: number | undefined;
    let t0to100: number | undefined;
    let shifts = 0;
    let maxRpm = 0;
    let prevGear = eng.currentGear;
    let holdGear: number | null = null;
    let holdFrames = 0;
    const healthStart = eng.transmissionHealth;
    const maxT = 60;
    let started = false;
    for (let i = 0; i * DT < maxT; i++) {
      const t = i * DT;
      const input = emptyInput();
      input.forward = true;
      if (isManual) {
        if (!started && eng.currentGear === 0 && eng.shiftCooldown! <= 0) {
          input.shiftUp = true;
        }
        // Like a player holding the key: keep pressing until the gear changes (max 1.5 s)
        if (holdGear === null && eng.currentGear >= 1 && eng.clutchPedal > 0.95 && eng.engineRPM > redline * 0.9 && eng.currentGear < eng.gearRatios.length - 2) {
          holdGear = eng.currentGear;
          holdFrames = 0;
        }
        if (holdGear !== null) {
          input.shiftUp = true;
          holdFrames++;
          if (eng.currentGear !== holdGear || holdFrames > 90) holdGear = null;
        }
      }
      step(world, veh, input);
      const s = snapshot(veh, t);
      if (s.gear >= 1) started = true;
      if (s.gear !== prevGear) {
        shifts++;
        prevGear = s.gear;
      }
      maxRpm = Math.max(maxRpm, s.rpm);
      if (t0to60 === undefined && s.kmh >= 60) t0to60 = t;
      if (t0to100 === undefined && s.kmh >= 100) {
        t0to100 = t;
        break;
      }
      if (s.stalled) break;
    }
    const end = snapshot(veh, 0);
    console.log(
      `${gb.label.padEnd(22)} | ${fmt(t0to60).padStart(5)} | ${fmt(t0to100).padStart(5)} | ${String(shifts).padStart(6)} | ${fmt(maxRpm, 0).padStart(7)} | ${fmt(healthStart - end.health, 0).padStart(11)} | ${end.stalled ? 'YES' : 'no'}`
    );
  }
}

// ---------------------------------------------------------------------------
// Scenario 2: manual upshifts while moving. The game has no player clutch
// input, so this is exactly what a player does: press shiftUp at speed.
// ---------------------------------------------------------------------------
function scenarioShiftGrind(): void {
  console.log('\n=== shiftgrind: MT5, full throttle, one shiftUp pressed at each speed (no clutch input exists) ===');
  console.log('from -> to | km/h | rpm  | gear after 1st press | health change | outcome');
  const world = createMockWorld();
  const veh = spawn(world, 'trn_mt5_city', 0);
  const eng = veh.engineState!;
  const targets = [
    { from: 1, kmh: 20 },
    { from: 2, kmh: 35 },
    { from: 3, kmh: 55 },
    { from: 4, kmh: 75 },
  ];
  let t = 0;
  const run = (input: InputState): void => {
    step(world, veh, input);
    t += DT;
  };
  // launch: neutral -> 1st at standstill (allowed, not counted)
  while (eng.currentGear === 0 && t < 3) {
    const i = emptyInput();
    i.forward = true;
    i.shiftUp = eng.shiftCooldown! <= 0;
    run(i);
  }
  for (const target of targets) {
    const deadline = t + 25;
    while (eng.currentGear === target.from && snapshot(veh, t).kmh < target.kmh && t < deadline) {
      const i = emptyInput();
      i.forward = true;
      run(i);
    }
    if (eng.currentGear !== target.from) {
      console.log(`${target.from} -> ${target.from + 1}    | gear already ${eng.currentGear}, skipped`);
      continue;
    }
    const before = snapshot(veh, t);
    const press = emptyInput();
    press.forward = true;
    press.shiftUp = true;
    run(press);
    for (let k = 0; k < 90; k++) {
      const i = emptyInput();
      i.forward = true;
      run(i);
    }
    const after = snapshot(veh, t);
    const delta = after.health - before.health;
    const ok = after.gear === target.from + 1 && delta === 0;
    let outcome = ok ? 'clean shift' : after.gear === target.from ? 'REFUSED (gear not engaged)' : 'engaged but gearbox damaged';
    let retryNote = '';
    if (after.gear === target.from) {
      // The player presses again (holds the key for up to 1.5 s)
      for (let k = 0; k < 90 && eng.currentGear === target.from; k++) {
        const i = emptyInput();
        i.forward = true;
        i.shiftUp = true;
        run(i);
      }
      const retry = snapshot(veh, t);
      retryNote = `; second press: gear ${retry.gear}, total health change ${fmt(retry.health - before.health, 0)}`;
      outcome += retryNote;
    }
    console.log(
      `${target.from} -> ${target.from + 1}    | ${fmt(before.kmh, 0).padStart(4)} | ${fmt(before.rpm, 0).padStart(4)} | ${String(after.gear).padStart(11)} | ${fmt(delta, 0).padStart(13)} | ${outcome}`
    );
  }
  console.log(`final: transmissionHealth ${fmt(eng.transmissionHealth, 0)}, jammed ${eng.transmissionJammed ? 'YES' : 'no'}`);
}

// ---------------------------------------------------------------------------
// Scenario 3: roll at 50 km/h, brake to a stop while staying in gear.
// ---------------------------------------------------------------------------
function scenarioStop(): void {
  console.log('\n=== stop: 50 km/h, brake to a stop staying in gear (no neutral, no clutch) ===');
  console.log('gearbox                | stop time | decel g | final gear | engine after 2 s | health');
  for (const gb of GEARBOXES) {
    const world = createMockWorld();
    const veh = spawn(world, gb.transmissionId, 50);
    const eng = veh.engineState!;
    if (eng.transmissionType === 'MANUAL') eng.currentGear = 3;
    const v0 = snapshot(veh, 0).kmh;
    let tStop: number | undefined;
    for (let i = 0; i * DT < 30; i++) {
      const t = i * DT;
      const input = emptyInput();
      input.backward = true; // brake pedal while moving forward
      step(world, veh, input);
      if (snapshot(veh, t).kmh < 0.5) {
        tStop = t;
        break;
      }
    }
    for (let i = 0; i < 120; i++) step(world, veh, emptyInput());
    const end = snapshot(veh, 0);
    const decelG = tStop ? (v0 / 3.6) / tStop / 9.81 : 0;
    console.log(
      `${gb.label.padEnd(22)} | ${fmt(tStop).padStart(9)} | ${fmt(decelG, 2).padStart(7)} | ${String(end.gear).padStart(10)} | ${(end.stalled ? 'STALLED' : 'running').padStart(16)} | ${fmt(end.health, 0).padStart(6)}`
    );
  }
}

// ---------------------------------------------------------------------------
// Scenario 4: full throttle for 90 s. Reports top speed and shift hunting
// (a downshift within 2 s of an upshift, or an upshift right after a downshift).
// Automatic gearboxes only: the manual bot is covered by accel.
// ---------------------------------------------------------------------------
function scenarioTop(): void {
  console.log('\n=== top: 50 s full throttle on asphalt (automatic gearboxes; the world edge is at x=52000 px, so longer runs hit it) ===');
  console.log('gearbox                | peak km/h | gear at peak | rpm at peak | shifts | hunting shifts');
  for (const gb of GEARBOXES.filter((g) => !g.transmissionId.startsWith('trn_mt'))) {
    const world = createMockWorld();
    const veh = spawn(world, gb.transmissionId, 0);
    const eng = veh.engineState!;
    let prevGear = eng.currentGear;
    let shifts = 0;
    let hunting = 0;
    let lastShiftT = -10;
    let lastDir = 0;
    let peak = snapshot(veh, 0);
    for (let i = 0; i * DT < 50; i++) {
      const t = i * DT;
      const input = emptyInput();
      input.forward = true;
      step(world, veh, input);
      const cur = snapshot(veh, t);
      if (cur.kmh > peak.kmh) peak = cur;
      const g = eng.currentGear;
      if (g !== prevGear) {
        shifts++;
        const dir = Math.sign(g - prevGear);
        if (lastDir !== 0 && dir !== lastDir && t - lastShiftT < 2) hunting++;
        lastDir = dir;
        lastShiftT = t;
        prevGear = g;
      }
    }
    console.log(
      `${gb.label.padEnd(22)} | ${fmt(peak.kmh, 0).padStart(9)} | ${String(peak.gear).padStart(12)} | ${fmt(peak.rpm, 0).padStart(11)} | ${String(shifts).padStart(6)} | ${String(hunting).padStart(14)}`
    );
  }
}

// ---------------------------------------------------------------------------
// trace <transmissionId> [seconds] [startKmh]: per-0.5 s rows under full throttle,
// manual boxes shifted by the same bot. Used to sanity-check the stand itself.
// ---------------------------------------------------------------------------
function scenarioTrace(transmissionId: string, seconds: number, startKmh: number, brake: boolean, everyFrames: number): void {
  console.log(`\n=== trace: ${transmissionId}, full throttle, ${seconds} s, start ${startKmh} km/h ===`);
  const world = createMockWorld();
  const veh = spawn(world, transmissionId, startKmh);
  const eng = veh.engineState!;
  const isManual = eng.transmissionType === 'MANUAL';
  const redline = eng.redlineRPM ?? 6500;
  console.log(`redline ${redline}, idle ${eng.idleRPM}, maxSpeed(cfg) ${CAR_CONFIGS[VEHICLE_TYPE].maxSpeed}, ratios ${JSON.stringify(eng.gearRatios)}, finalDrive ${eng.finalDriveRatio}`);
  console.log('  t   |  km/h |  rpm | gear | clutch | engine |    x    |   y');
  for (let i = 0; i * DT <= seconds; i++) {
    const t = i * DT;
    const input = emptyInput();
    if (brake) input.backward = true; else input.forward = true;
    if (isManual && !brake) {
      if (eng.currentGear === 0 && eng.shiftCooldown! <= 0) input.shiftUp = true;
      if (eng.currentGear >= 1 && eng.clutchPedal > 0.95 && eng.engineRPM > redline * 0.9 && eng.currentGear < eng.gearRatios.length - 2) input.shiftUp = true;
    }
    step(world, veh, input);
    if (i % everyFrames === 0) {
      const s = snapshot(veh, t);
      console.log(`${fmt(t, 2).padStart(5)} | ${fmt(s.kmh).padStart(5)} | ${fmt(s.rpm, 0).padStart(4)} | ${String(s.gear).padStart(4)} | ${fmt(s.clutch, 2).padStart(6)} | ${(s.stalled ? 'OFF' : 'on').padEnd(6)} | ${fmt(veh.x, 0).padStart(7)} | ${fmt(veh.y, 0).padStart(5)}`);
    }
  }
}

// ---------------------------------------------------------------------------
// Scenario 5: the same single-press upshifts on the other manual-type boxes
// (truck and tractor RANGE, motorcycle). Full throttle; shiftUp is pressed once
// when revs pass 75% of the band, or after 8 s in the gear.
// ---------------------------------------------------------------------------
function scenarioHeavy(): void {
  console.log('\n=== heavy: RANGE and moto boxes, one shiftUp press per gear, 4 upshifts ===');
  console.log('vehicle / gearbox                  | clean | refused | health lost | final gear | km/h');
  const cases: Array<[CarType, string]> = [
    ['truck_flatbed', 'trn_range_cam6'],
    ['truck_semi', 'trn_range_9_semi'],
    ['tractor_mtz82', 'trn_range_tr'],
    ['moto_sport', 'trn_moto6'],
  ];
  for (const [type, id] of cases) {
    const world = createMockWorld();
    const veh = spawn(world, id, 0, type);
    const eng = veh.engineState!;
    const idle = eng.idleRPM ?? 850;
    const redline = eng.redlineRPM ?? 6500;
    const healthStart = eng.transmissionHealth ?? 100;
    let clean = 0;
    let refused = 0;
    let inGear = 0;
    let t = 0;
    const run = (shiftUp: boolean): void => {
      const i = emptyInput();
      i.forward = true;
      i.shiftUp = shiftUp;
      step(world, veh, i);
      t += DT;
    };
    while (eng.currentGear === 0 && t < 3) run(eng.shiftCooldown! <= 0);
    while (clean + refused < 4 && t < 60) {
      inGear += DT;
      const ready = eng.shiftCooldown! <= 0 && (eng.engineRPM > idle + (redline - idle) * 0.75 || inGear > 8);
      if (!ready) {
        run(false);
        continue;
      }
      const from = eng.currentGear;
      run(true);
      if (eng.currentGear === from + 1) clean++;
      else refused++;
      for (let k = 0; k < 60; k++) run(false);
      inGear = 0;
    }
    const end = snapshot(veh, t);
    console.log(
      `${`${type} / ${id}`.padEnd(34)} | ${String(clean).padStart(5)} | ${String(refused).padStart(7)} | ${fmt(healthStart - end.health, 0).padStart(11)} | ${String(end.gear).padStart(10)} | ${fmt(end.kmh, 0)}`
    );
  }
}

// ---------------------------------------------------------------------------
// Scenario 6: pause after an automatic upshift per variant, and the speed an
// AMT loses while it has no thrust.
// ---------------------------------------------------------------------------
function scenarioShiftPause(): void {
  console.log('\n=== shiftpause: longest pause after a shift and worst speed loss within 0.5 s of it, full throttle 25 s ===');
  console.log('gearbox         | pause s | worst loss km/h | shifts');
  for (const id of ['trn_at3_retro', 'trn_at5', 'trn_at8', 'trn_at10', 'trn_dsg6', 'trn_dsg8_sport', 'trn_amt5', 'trn_amt6']) {
    const world = createMockWorld();
    const veh = spawn(world, id, 0);
    const eng = veh.engineState!;
    let prevGear = eng.currentGear;
    let pause = 0;
    let loss = 0;
    let shifts = 0;
    let shiftKmh = 0;
    let shiftT = -10;
    for (let i = 0; i * DT < 25; i++) {
      const t = i * DT;
      const input = emptyInput();
      input.forward = true;
      const before = snapshot(veh, t).kmh;
      step(world, veh, input);
      if (eng.currentGear !== prevGear) {
        prevGear = eng.currentGear;
        shifts++;
        shiftKmh = before;
        shiftT = t;
        pause = Math.max(pause, eng.shiftCooldown ?? 0);
      }
      if (t - shiftT <= 0.5) loss = Math.max(loss, shiftKmh - snapshot(veh, t).kmh);
    }
    console.log(`${id.padEnd(15)} | ${fmt(pause, 2).padStart(7)} | ${fmt(loss, 1).padStart(15)} | ${String(shifts).padStart(6)}`);
  }
}

// ---------------------------------------------------------------------------
// Scenario: presses that would over-rev the engine at speed (downshift spam, neutral -> gear).
// ---------------------------------------------------------------------------
function scenarioOverRev(): void {
  console.log('\n=== overrev: MT5, presses at speed that would over-rev the engine ===');
  console.log('case                          | gear before -> after | km/h | max rpm | gearbox % | engine %');
  const cases = [
    { name: '100 km/h, 5th, 4x down', kmh: 100, gear: 5, key: 'shiftDown', presses: 4 },
    { name: '100 km/h, neutral, 1x up', kmh: 100, gear: 0, key: 'shiftUp', presses: 1 },
    { name: '60 km/h, neutral, 1x down (R)', kmh: 60, gear: 0, key: 'shiftDown', presses: 1 },
    { name: '40 km/h, 4th, 2x down (legal)', kmh: 40, gear: 4, key: 'shiftDown', presses: 2 },
  ] as const;
  for (const c of cases) {
    const world = createMockWorld();
    const veh = spawn(world, 'trn_mt5_city', c.kmh);
    const eng = veh.engineState!;
    eng.currentGear = c.gear;
    let maxRpm = 0;
    for (let p = 0; p < c.presses; p++) {
      for (let k = 0; k < 30; k++) {
        const i = emptyInput();
        if (k === 0) i[c.key] = true;
        step(world, veh, i);
        maxRpm = Math.max(maxRpm, eng.engineRPM);
      }
    }
    console.log(
      `${c.name.padEnd(29)} | ${String(c.gear).padStart(8)} -> ${String(eng.currentGear).padStart(8)} | ${fmt(snapshot(veh, 0).kmh, 0).padStart(4)} | ${fmt(maxRpm, 0).padStart(7)} | ${fmt(eng.transmissionHealth, 0).padStart(9)} | ${fmt(eng.engineHealth, 0).padStart(8)}`
    );
  }
}

// ---------------------------------------------------------------------------
// Scenario: clutch slip. Standing starts, and full throttle with the car held still.
// ---------------------------------------------------------------------------
function scenarioClutch(): void {
  console.log('\n=== clutch: MT5, standing starts and a car held still at full throttle (1st gear unless noted) ===');
  console.log('case                      | rpm 0.2/0.5/1.0 s | km/h 1/2/3 s      | max temp C | wear %');
  const cases = [
    { name: 'start, full throttle', throttle: true, hold: false, seconds: 3 },
    { name: 'held still 5 s', throttle: true, hold: true, seconds: 5 },
    { name: 'held still 20 s', throttle: true, hold: true, seconds: 20 },
    { name: 'held still 45 s', throttle: true, hold: true, seconds: 45 },
    { name: 'start in reverse', throttle: true, hold: false, seconds: 3, gear: -1 },
    { name: 'start in 5th', throttle: true, hold: false, seconds: 10, gear: 5 },
    { name: 'start in 3rd', throttle: true, hold: false, seconds: 3, gear: 3 },
    { name: '1st, no throttle', throttle: false, hold: false, seconds: 3, gear: 1 },
    { name: 'select 1st, wait 3 s, go', throttle: true, hold: false, seconds: 6, gear: 0, selectFirst: true },
  ];
  for (const c of cases) {
    const world = createMockWorld();
    const veh = spawn(world, 'trn_mt5_city', 0);
    const eng = veh.engineState!;
    eng.currentGear = 'gear' in c ? c.gear : 1;
    const rpm: string[] = [];
    const kmh: string[] = [];
    let maxTemp = 0;
    for (let f = 1; f <= c.seconds * 60; f++) {
      const i = emptyInput();
      i.forward = c.throttle;
      if ('selectFirst' in c) {
        i.forward = f > 180;
        i.shiftUp = f === 1;
      }
      step(world, veh, i);
      if (c.hold) {
        veh.speed = 0;
        veh.vx = 0;
        veh.vy = 0;
        veh.x = 0;
      }
      if (f === 12 || f === 30 || f === 60) rpm.push(fmt(eng.engineRPM, 0));
      if (f === 60 || f === 120 || f === 180) kmh.push(fmt(snapshot(veh, 0).kmh));
      maxTemp = Math.max(maxTemp, eng.clutchTemperature ?? 0);
    }
    const state = eng.engineRunning ? 'running' : 'STALLED';
    console.log(
      `${c.name.padEnd(25)} ${state.padEnd(7)} | ${rpm.join('/').padStart(17)} | ${(c.hold ? '-' : kmh.join('/')).padStart(17)} | ${fmt(maxTemp, 0).padStart(10)} | ${fmt(eng.clutchWear ?? 0, 0).padStart(6)}`
    );
  }
}

// ---------------------------------------------------------------------------
// Scenario: automatic in D from a standstill, without pedals (creep) and at full throttle.
// ---------------------------------------------------------------------------
function scenarioCreep(): void {
  console.log('\n=== creep: automatics in D from a standstill ===');
  console.log('gearbox        | no pedals km/h 2/6 s | brake held: moved px | full throttle rpm 0.5 s | km/h 1/2/3 s');
  for (const id of ['trn_at3_retro', 'trn_at5', 'trn_at8', 'trn_dsg6']) {
    const run = (forward: boolean, brake: boolean): { kmh: number[]; rpm: number; moved: number } => {
      const world = createMockWorld();
      const veh = spawn(world, id, 0);
      const kmh: number[] = [];
      let rpm = 0;
      for (let f = 1; f <= 360; f++) {
        const i = emptyInput();
        i.forward = forward;
        i.backward = brake;
        step(world, veh, i);
        if (f % 60 === 0) kmh.push(snapshot(veh, 0).kmh);
        if (f === 30) rpm = veh.engineState!.engineRPM;
      }
      return { kmh, rpm, moved: veh.x };
    };
    const idle = run(false, false);
    const held = run(false, true);
    const full = run(true, false);
    console.log(
      `${id.padEnd(14)} | ${(fmt(idle.kmh[1]) + '/' + fmt(idle.kmh[5])).padStart(20)} | ${fmt(held.moved).padStart(20)} | ${fmt(full.rpm, 0).padStart(23)} | ${full.kmh.slice(0, 3).map((v) => fmt(v)).join('/')}`
    );
  }
}

// ---------------------------------------------------------------------------
// Scenario: shift lock in P, and a blip of the throttle in neutral.
// ---------------------------------------------------------------------------
function scenarioSelector(): void {
  console.log('\n=== selector: leaving P, and revving in neutral ===');
  const press = (brake: boolean): string => {
    const world = createMockWorld();
    const veh = spawn(world, 'trn_at5', 0);
    veh.engineState!.autoGearMode = 'P';
    const i = emptyInput();
    i.shiftUp = true;
    i.backward = brake;
    step(world, veh, i);
    return veh.engineState!.autoGearMode!;
  };
  console.log(`P + up without brake -> ${press(false)}, with brake -> ${press(true)}`);
  const world = createMockWorld();
  const veh = spawn(world, 'trn_mt5_city', 0);
  const marks: string[] = [];
  for (let f = 1; f <= 240; f++) {
    const i = emptyInput();
    i.forward = f <= 90;
    step(world, veh, i);
    if ([30, 90, 120, 150, 240].includes(f)) marks.push(`${fmt(f / 60)} s ${fmt(veh.engineState!.engineRPM, 0)}`);
  }
  console.log(`MT5 neutral, throttle for 1.5 s: ${marks.join(', ')}`);

  // N and back to D on the move: the automatic must take a gear that fits the road speed
  for (const id of ['trn_at3_retro', 'trn_at6', 'trn_at10', 'trn_dsg8_sport']) {
    for (const kmh of [60, 130]) {
      const coast = createMockWorld();
      const car = spawn(coast, id, kmh);
      const e = car.engineState!;
      e.autoGearMode = 'N';
      e.currentGear = 0;
      for (let f = 0; f < 60; f++) stepFull(coast, car, emptyInput());
      const down = emptyInput();
      down.shiftUp = true;
      stepFull(coast, car, down);
      const gear = e.currentGear;
      let peak = 0;
      for (let f = 0; f < 180; f++) {
        stepFull(coast, car, emptyInput());
        peak = Math.max(peak, e.engineRPM);
      }
      console.log(`${id.padEnd(14)} ${String(kmh).padStart(3)} km/h N -> D: gear ${gear}, peak ${fmt(peak, 0)} rpm, engine % ${fmt(e.engineHealth, 0)}, gearbox % ${fmt(e.transmissionHealth, 0)}`);
    }
  }
}

// ---------------------------------------------------------------------------
// Helpers for the scenarios that need the thermal/damage tick or a wall.
// ---------------------------------------------------------------------------
function stepFull(world: GameWorld, veh: Vehicle, input: InputState): void {
  updateVehiclePhysics(veh, input, world, world.buildings, [], DT);
  updateVehicleSystems(veh, DT, world);
}

function throttleInput(on: boolean): InputState {
  const input = emptyInput();
  input.forward = on;
  return input;
}

// A road and a car at an arbitrary world point, heading along +x or -x
function spawnAt(x: number, y: number, angle: number, transmissionId: string, speedKmh = 0): { world: GameWorld; veh: Vehicle } {
  const world = createMockWorld();
  world.roads = world.roads.map((r, k) => ({ ...r, x1: x - 30000 + k * 2000, x2: x - 28000 + k * 2000, y1: y, y2: y }));
  const veh = spawn(world, transmissionId, speedKmh);
  veh.x = x;
  veh.y = y;
  veh.angle = angle;
  veh.vx = veh.speed * Math.cos(angle);
  veh.vy = veh.speed * Math.sin(angle);
  return { world, veh };
}

// ---------------------------------------------------------------------------
// Scenario: transfer case / splitter toggle in neutral, under load and at a standstill.
// ---------------------------------------------------------------------------
function scenarioRange(): void {
  console.log('\n=== range: transfer case toggle (hasTransferCase forced on) ===');
  console.log('case                        | result');
  for (const c of [
    { name: 'MT5 neutral, 60 km/h', id: 'trn_mt5_city', kmh: 60, gear: 0, mode: undefined },
    { name: 'MT5 3rd under load, 40 km/h', id: 'trn_mt5_city', kmh: 40, gear: 3, mode: undefined },
    { name: 'MT5 1st standstill', id: 'trn_mt5_city', kmh: 0, gear: 1, mode: undefined },
    { name: 'AT5 N, 60 km/h', id: 'trn_at5', kmh: 60, gear: 0, mode: 'N' as const },
    { name: 'AT5 D under load, 40 km/h', id: 'trn_at5', kmh: 40, gear: 3, mode: 'D' as const },
    { name: 'AT5 P standstill', id: 'trn_at5', kmh: 0, gear: 0, mode: 'P' as const },
  ]) {
    const world = createMockWorld();
    const veh = spawn(world, c.id, c.kmh);
    const eng = veh.engineState!;
    eng.hasTransferCase = true;
    eng.transferCaseMode = 'HIGH';
    eng.currentGear = c.gear;
    if (c.mode) eng.autoGearMode = c.mode;
    const input = throttleInput(c.gear > 0 && c.kmh > 0);
    input.transferCaseToggle = true;
    step(world, veh, input);
    console.log(`${c.name.padEnd(27)} | ${(eng.transferCaseMode as string) === 'LOW' ? 'switched' : 'refused'}`);
  }
}

// ---------------------------------------------------------------------------
// Scenario: the steepest terrain slope inside the world bounds (about 11% at x=8100, y=-4500), up and down, against flat ground.
// ---------------------------------------------------------------------------
const HILL = { x: 8100, y: -4500 };

function scenarioHill(): void {
  console.log('\n=== hill: real terrain slope vs flat ground, 10 s without pedals ===');
  console.log('gearbox        | grade % | uphill moved px | downhill moved px | flat moved px');
  const grade = getTerrainSlope(HILL.x, HILL.y).slopeX * 100;
  for (const id of ['trn_at3_retro', 'trn_at5', 'trn_mt5_city']) {
    const moved = [0, Math.PI].map((angle) => {
      const { world, veh } = spawnAt(HILL.x, HILL.y, angle, id);
      if (veh.engineState!.transmissionType === 'MANUAL') veh.engineState!.currentGear = 0;
      for (let f = 0; f < 600; f++) step(world, veh, emptyInput());
      return (veh.x - HILL.x) * Math.cos(angle);
    });
    const flat = createMockWorld();
    const flatVeh = spawn(flat, id, 0);
    if (flatVeh.engineState!.transmissionType === 'MANUAL') flatVeh.engineState!.currentGear = 0;
    for (let f = 0; f < 600; f++) step(flat, flatVeh, emptyInput());
    console.log(`${id.padEnd(14)} | ${fmt(grade, 1).padStart(7)} | ${fmt(moved[0]).padStart(15)} | ${fmt(moved[1]).padStart(17)} | ${fmt(flatVeh.x).padStart(13)}`);
  }
}

// Automatics in D on the same slope, nose up: how far the car rolls back and how often it changes direction.
function scenarioHillHold(): void {
  console.log('\n=== hillhold: D, nose up the slope, 10 s ===');
  console.log('gearbox        | pedals    | max rollback px | direction changes');
  const uphill = getTerrainSlope(HILL.x, HILL.y).slopeX > 0 ? 0 : Math.PI;
  for (const id of ['trn_at3_retro', 'trn_at5', 'trn_at8']) {
    for (const braking of [false, true]) {
      const { world, veh } = spawnAt(HILL.x, HILL.y, uphill, id);
      const input = emptyInput();
      input.backward = braking;
      let best = 0;
      let rollback = 0;
      let changes = 0;
      let lastSign = 0;
      for (let f = 0; f < 600; f++) {
        step(world, veh, input);
        const along = (veh.x - HILL.x) * Math.cos(uphill);
        best = Math.max(best, along);
        rollback = Math.max(rollback, best - along);
        const sign = Math.abs(veh.speed) < 0.05 ? 0 : Math.sign(veh.speed);
        if (sign !== 0 && lastSign !== 0 && sign !== lastSign) changes++;
        if (sign !== 0) lastSign = sign;
      }
      console.log(`${id.padEnd(14)} | ${(braking ? 'brake' : 'none').padEnd(9)} | ${fmt(rollback).padStart(15)} | ${String(changes).padStart(17)}`);
    }
  }
}

// ---------------------------------------------------------------------------
// Scenario: parking speeds. Creep with full steering, and a parked car shoved sideways.
// ---------------------------------------------------------------------------
function scenarioParking(): void {
  console.log('\n=== parking: AT5 creeping 10 s, and shoved sideways at 20 px/s ===');
  console.log('case        | moved x / y px | heading deg | yaw reversals | side speed after 1 s');
  for (const c of [
    { name: 'creep left', left: true, right: false, mode: 'D' as const, shove: 0 },
    { name: 'creep right', left: false, right: true, mode: 'D' as const, shove: 0 },
    { name: 'shove in N', left: false, right: false, mode: 'N' as const, shove: 20 },
  ]) {
    const world = createMockWorld();
    const veh = spawn(world, 'trn_at5', 0);
    veh.engineState!.autoGearMode = c.mode;
    veh.vy = c.shove;
    const input = emptyInput();
    input.left = c.left;
    input.right = c.right;
    let reversals = 0;
    let lastSign = 0;
    let side = 0;
    for (let f = 1; f <= 600; f++) {
      step(world, veh, input);
      const yaw = veh.angularVelocity ?? 0;
      const sign = Math.abs(yaw) < 0.01 ? 0 : Math.sign(yaw);
      if (sign !== 0 && lastSign !== 0 && sign !== lastSign) reversals++;
      if (sign !== 0) lastSign = sign;
      if (f === 60) side = -(veh.vx ?? 0) * Math.sin(veh.angle) + (veh.vy ?? 0) * Math.cos(veh.angle);
    }
    console.log(`${c.name.padEnd(11)} | ${`${fmt(veh.x, 0)} / ${fmt(veh.y, 0)}`.padStart(14)} | ${fmt((veh.angle * 180) / Math.PI, 0).padStart(11)} | ${String(reversals).padStart(13)} | ${fmt(Math.abs(side), 2)}`);
  }
}

// ---------------------------------------------------------------------------
// Scenario: full lock for 1 s at road speed. A car must turn and must not spin.
// ---------------------------------------------------------------------------
function scenarioCornering(): void {
  console.log('\n=== cornering: left held 1 s, full throttle ===');
  console.log('car          | entry km/h | heading change deg | max slip deg');
  for (const type of ['sedan', 'sports', 'supercar', 'muscle'] as CarType[]) {
    for (const kmh of [60, 100, 160]) {
      const world = createMockWorld();
      world.roads = world.roads.map((r) => ({ ...r, width: 20000 }));
      const veh = spawn(world, 'trn_at5', kmh, type);
      const input = throttleInput(true);
      input.left = true;
      let slip = 0;
      for (let f = 0; f < 180; f++) {
        if (f === 60) input.left = false;
        step(world, veh, input);
        let d = Math.atan2(veh.vy ?? 0, veh.vx ?? 0) - veh.angle;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        slip = Math.max(slip, Math.abs(d));
      }
      console.log(`${type.padEnd(12)} | ${String(kmh).padStart(10)} | ${fmt((Math.abs(veh.angle) * 180) / Math.PI, 0).padStart(18)} | ${fmt((slip * 180) / Math.PI, 0).padStart(12)}`);
    }
  }
}

// ---------------------------------------------------------------------------
// Scenario: dodge an obstacle. Stability control must keep the tail in line; cars without it may slide.
// ---------------------------------------------------------------------------
function scenarioSwerve(): void {
  console.log('\n=== swerve: left 0.67 s, right 0.83 s, no pedals; and full braking with left held ===');
  console.log('car           | weather | slip deg, 90/130 km/h | km/h left after 3 s | braking from 60: slip deg');
  for (const type of ['sedan', 'suv', 'supercar', 'muscle'] as CarType[]) {
    for (const weather of ['clear', 'rain'] as const) {
      const run = (kmh: number, frames: number, drive: (f: number, input: InputState) => void) => {
        const world = createMockWorld();
        world.weather = weather;
        world.roads = world.roads.map((r) => ({ ...r, width: 20000 }));
        const veh = spawn(world, 'trn_at5', kmh, type);
        let slip = 0;
        for (let f = 0; f < frames; f++) {
          const input = emptyInput();
          drive(f, input);
          step(world, veh, input);
          const d = Math.atan2(veh.vy ?? 0, veh.vx ?? 0) - veh.angle;
          if (snapshot(veh, 0).kmh > 9) slip = Math.max(slip, Math.abs(Math.atan2(Math.sin(d), Math.cos(d))));
        }
        return { slip: fmt((slip * 180) / Math.PI, 0), kmh: fmt(snapshot(veh, 0).kmh, 0) };
      };
      const dodge = (f: number, input: InputState) => {
        input.left = f < 40;
        input.right = f >= 40 && f < 90;
      };
      const slow = run(90, 180, dodge);
      const fast = run(130, 180, dodge);
      const braking = run(60, 50, (_f, input) => {
        input.left = true;
        input.backward = true;
      });
      console.log(`${type.padEnd(13)} | ${weather.padEnd(7)} | ${`${slow.slip}/${fast.slip}`.padStart(21)} | ${`${slow.kmh}/${fast.kmh}`.padStart(19)} | ${braking.slip.padStart(25)}`);
    }
  }
}

// ---------------------------------------------------------------------------
// Scenario: tractor unit alone, with an empty and with a loaded semi-trailer.
// ---------------------------------------------------------------------------
function scenarioTrailer(): void {
  console.log('\n=== trailer: truck_semi with trn_range_9_semi, full throttle 20 s from standstill ===');
  console.log('load              | km/h 5/10/20 s      | final gear | engine  | clutch max C');
  for (const c of [
    { name: 'no trailer', trailer: false, cargo: 0 },
    { name: 'empty trailer', trailer: true, cargo: 0 },
    { name: 'trailer +20 t', trailer: true, cargo: 20000 },
  ]) {
    const world = createMockWorld();
    const veh = spawn(world, 'trn_range_9_semi', 0, 'truck_semi', 'eng_yamz_238');
    const eng = veh.engineState!;
    if (c.trailer) {
      const trailer = {
        id: 'stand_trailer',
        type: 'trailer_semi_flatbed',
        x: -veh.length,
        y: 0,
        angle: 0,
        speed: 0,
        vx: 0,
        vy: 0,
        cargoMass: c.cargo,
        trailerParkingBrakeEngaged: false,
        towedById: veh.id,
      } as unknown as Vehicle;
      world.vehicles.push(trailer);
      veh.trailerId = trailer.id;
    }
    const kmh: string[] = [];
    let maxTemp = 0;
    let inGear = 0;
    for (let f = 1; f <= 1200; f++) {
      const i = throttleInput(true);
      inGear += DT;
      const idle = eng.idleRPM ?? 650;
      const redline = eng.redlineRPM ?? 2500;
      const ready = eng.shiftCooldown! <= 0 && (eng.currentGear === 0 || eng.engineRPM > idle + (redline - idle) * 0.75 || inGear > 8);
      if (ready) {
        i.shiftUp = true;
        inGear = 0;
      }
      step(world, veh, i);
      maxTemp = Math.max(maxTemp, eng.clutchTemperature ?? 0);
      if (f === 300 || f === 600 || f === 1200) kmh.push(fmt(snapshot(veh, 0).kmh));
    }
    console.log(
      `${c.name.padEnd(17)} | ${kmh.join('/').padStart(19)} | ${String(eng.currentGear).padStart(10)} | ${(eng.engineRunning ? 'running' : 'STALLED').padEnd(7)} | ${fmt(maxTemp, 0).padStart(12)}`
    );
  }
}

// ---------------------------------------------------------------------------
// Scenario: coasting without pedals. Engine braking is the gap to the neutral row.
// ---------------------------------------------------------------------------
function scenarioEngineBrake(): void {
  console.log('\n=== enginebrake: coasting 5 s from 60 km/h, no pedals ===');
  console.log('case            | km/h after 1/3/5 s | rpm at 1 s | gear at end');
  const cases = [
    { name: 'MT5 neutral', id: 'trn_mt5_city', gear: 0 },
    { name: 'MT5 2nd', id: 'trn_mt5_city', gear: 2 },
    { name: 'MT5 3rd', id: 'trn_mt5_city', gear: 3 },
    { name: 'MT5 5th', id: 'trn_mt5_city', gear: 5 },
    { name: 'AT5 D', id: 'trn_at5', gear: 4 },
  ];
  for (const c of cases) {
    const world = createMockWorld();
    const veh = spawn(world, c.id, 60);
    veh.engineState!.currentGear = c.gear;
    const kmh: string[] = [];
    let rpm = 0;
    for (let f = 1; f <= 300; f++) {
      step(world, veh, emptyInput());
      if (f === 60) rpm = veh.engineState!.engineRPM;
      if (f === 60 || f === 180 || f === 300) kmh.push(fmt(snapshot(veh, 0).kmh));
    }
    console.log(`${c.name.padEnd(15)} | ${kmh.join('/').padStart(18)} | ${fmt(rpm, 0).padStart(10)} | ${String(veh.engineState!.currentGear).padStart(11)}`);
  }
}

// ---------------------------------------------------------------------------
// Scenario: neutral with the wheel held over. Tyre scrub must stop the car: nothing drives it.
// ---------------------------------------------------------------------------
function scenarioCoastTurn(): void {
  console.log('\n=== coastturn: neutral, left held, no pedals, 20 s ===');
  console.log('car           | entry km/h | km/h after 2/5/10/20 s');
  for (const type of ['sedan', 'suv', 'hatch_hot', 'pickup', 'sedan_classic', 'moto_sport'] as CarType[]) {
    for (const entry of [20, 60]) {
      const world = createMockWorld();
      world.roads = world.roads.map((r) => ({ ...r, width: 20000 }));
      const veh = spawn(world, 'trn_mt5_city', entry, type);
      veh.engineState!.currentGear = 0;
      const input = emptyInput();
      input.left = true;
      const kmh: string[] = [];
      for (let f = 1; f <= 1200; f++) {
        step(world, veh, input);
        if (f === 120 || f === 300 || f === 600 || f === 1200) {
          kmh.push(fmt(Math.hypot(veh.vx ?? 0, veh.vy ?? 0) * PX_S_TO_SPEED_KMH));
        }
      }
      console.log(`${type.padEnd(13)} | ${String(entry).padStart(10)} | ${kmh.join('/').padStart(22)}`);
    }
  }
}

// ---------------------------------------------------------------------------
// Scenario: the game has no analog throttle, so "part throttle" is a tapped key.
// ---------------------------------------------------------------------------
function scenarioPulse(): void {
  console.log('\n=== pulse: automatics, throttle tapped (share of each 0.5 s held), 20 s ===');
  console.log('gearbox   | duty | km/h at 20 s | gear | shifts');
  for (const id of ['trn_at5', 'trn_at8', 'trn_cvt_econ']) {
    for (const duty of [0.3, 0.6]) {
      const world = createMockWorld();
      const veh = spawn(world, id, 0);
      const eng = veh.engineState!;
      let prev = eng.currentGear;
      let shifts = 0;
      for (let f = 0; f < 1200; f++) {
        step(world, veh, throttleInput(f % 30 < duty * 30));
        if (eng.currentGear !== prev) {
          shifts++;
          prev = eng.currentGear;
        }
      }
      console.log(`${id.slice(4).padEnd(9)} | ${fmt(duty, 1).padStart(4)} | ${fmt(snapshot(veh, 0).kmh).padStart(12)} | ${String(eng.currentGear).padStart(4)} | ${String(shifts).padStart(6)}`);
    }
  }
}

// ---------------------------------------------------------------------------
// Scenario: hydrostatic machinery must stay untouched by the clutch models.
// ---------------------------------------------------------------------------
function scenarioHydro(): void {
  console.log('\n=== hydro: roller with trn_hydro_2r, throttle 6 s then released 3 s ===');
  console.log('range | km/h 2/6 s | km/h 3 s after release | engine');
  for (const gear of [1, 2]) {
    const world = createMockWorld();
    const veh = spawn(world, 'trn_hydro_2r', 0, 'roller_compact_sidewalk', 'eng_hydro_d244');
    const eng = veh.engineState!;
    eng.currentGear = gear;
    const kmh: string[] = [];
    for (let f = 1; f <= 540; f++) {
      step(world, veh, throttleInput(f <= 360));
      if (f === 120 || f === 360 || f === 540) kmh.push(fmt(snapshot(veh, 0).kmh));
    }
    console.log(`${String(eng.currentGear).padStart(5)} | ${`${kmh[0]}/${kmh[1]}`.padStart(10)} | ${kmh[2].padStart(22)} | ${eng.engineRunning ? 'running' : 'STALLED'}`);
  }
}

// ---------------------------------------------------------------------------
// Scenario: full throttle into a wall for 60 s with the thermal and damage tick.
// ---------------------------------------------------------------------------
function scenarioWall(): void {
  console.log('\n=== wall: 1st gear or D, full throttle into a building for 60 s ===');
  console.log('powertrain                 | moved px | side px | turned deg | max rpm | engine % | gearbox % | clutch C | wear % | ATF C | engine');
  for (const [engineId, id] of [
    ['eng_16_16v', 'trn_mt5_city'],
    ['eng_16_16v', 'trn_at5'],
    ['eng_44_v8_td', 'trn_mt5_city'],
    ['eng_44_v8_td', 'trn_at5'],
  ]) {
    const world = createMockWorld();
    const veh = spawn(world, id, 0, VEHICLE_TYPE, engineId);
    const eng = veh.engineState!;
    if (eng.transmissionType === 'MANUAL') eng.currentGear = 1;
    world.buildings = [{ id: 'stand_wall', type: 'office', x: veh.length / 2 + 4, y: -200, width: 100, height: 400 } as unknown as Building];
    let maxRpm = 0;
    for (let f = 0; f < 3600; f++) {
      stepFull(world, veh, throttleInput(true));
      maxRpm = Math.max(maxRpm, eng.engineRPM);
    }
    console.log(
      `${`${engineId} / ${id.slice(4)}`.padEnd(26)} | ${fmt(veh.x, 0).padStart(8)} | ${fmt(Math.abs(veh.y), 0).padStart(7)} | ${fmt(Math.abs(veh.angle) * 180 / Math.PI, 0).padStart(10)} | ${fmt(maxRpm, 0).padStart(7)} | ${fmt(eng.engineHealth, 0).padStart(8)} | ${fmt(eng.transmissionHealth, 0).padStart(9)} | ${fmt(eng.clutchTemperature ?? 0, 0).padStart(8)} | ${fmt(eng.clutchWear ?? 0, 0).padStart(6)} | ${fmt(eng.transmissionTemp ?? 0, 0).padStart(5)} | ${eng.engineRunning ? 'running' : 'STALLED'}`
    );
  }
}

// ---------------------------------------------------------------------------
// Scenario: automatic fluid temperature over a long stall.
// ---------------------------------------------------------------------------
function scenarioAtf(): void {
  console.log('\n=== atf: AT5 held still in D at full throttle, fluid temperature ===');
  console.log('seconds | ATF C | gearbox %');
  const world = createMockWorld();
  const veh = spawn(world, 'trn_at5', 0);
  const eng = veh.engineState!;
  for (let f = 1; f <= 180 * 60; f++) {
    stepFull(world, veh, throttleInput(true));
    veh.x = 0;
    veh.speed = 0;
    veh.vx = 0;
    veh.vy = 0;
    if (f % (30 * 60) === 0) console.log(`${String(f / 60).padStart(7)} | ${fmt(eng.transmissionTemp ?? 0, 0).padStart(5)} | ${fmt(eng.transmissionHealth, 0).padStart(9)}`);
  }
}

// ---------------------------------------------------------------------------
// Scenario: the touch lever picks a position directly, it must obey the keyboard rules.
// ---------------------------------------------------------------------------
function scenarioLever(): void {
  console.log('\n=== lever: positions picked on the touch lever ===');
  const start = (id: string, kmh: number): { world: GameWorld; veh: Vehicle } => {
    const world = createMockWorld();
    const veh = spawn(world, id, kmh);
    return { world, veh };
  };

  const launch = start('trn_mt5_city', 0);
  const eng = launch.veh.engineState!;
  selectLeverGear(launch.veh, 1, false);
  for (let f = 0; f < 60; f++) step(launch.world, launch.veh, emptyInput());
  const waited = eng.engineRunning;
  for (let f = 0; f < 180; f++) step(launch.world, launch.veh, throttleInput(true));
  console.log(`MT5 1st, wait 1 s, go: running after wait ${waited ? 'yes' : 'NO'}, km/h after 3 s ${fmt(snapshot(launch.veh, 0).kmh)}`);

  // As the game hands a car over: running, in 1st, nobody has touched the gearbox yet
  const boarded = start('trn_mt5_city', 0);
  const handedOver = createDefaultEngineState('sedan', true); // the state the game creates on boarding
  boarded.veh.engineState!.currentGear = handedOver.currentGear;
  boarded.veh.engineState!.clutchAssistHolding = handedOver.clutchAssistHolding;
  for (let f = 0; f < 120; f++) step(boarded.world, boarded.veh, emptyInput());
  console.log(`MT5 boarded in 1st, 2 s without pedals: running ${boarded.veh.engineState!.engineRunning ? 'yes' : 'NO'}`);

  for (const c of [
    { name: 'MT5 100 km/h N, pick 1st', id: 'trn_mt5_city', kmh: 100, gear: 0, mode: '', target: 1, brake: false },
    { name: 'MT5 60 km/h N, pick R', id: 'trn_mt5_city', kmh: 60, gear: 0, mode: '', target: 'R', brake: false },
    { name: 'AT5 P, pick D, no brake', id: 'trn_at5', kmh: 0, gear: 0, mode: 'P', target: 'D', brake: false },
    { name: 'AT5 P, pick D, brake', id: 'trn_at5', kmh: 0, gear: 0, mode: 'P', target: 'D', brake: true },
    { name: 'AT5 60 km/h D, pick P', id: 'trn_at5', kmh: 60, gear: 3, mode: 'D', target: 'P', brake: false },
    { name: 'AT5 60 km/h N, pick R', id: 'trn_at5', kmh: 60, gear: 0, mode: 'N', target: 'R', brake: false },
    { name: 'AT5 10 km/h D, pick P', id: 'trn_at5', kmh: 10, gear: 1, mode: 'D', target: 'P', brake: false },
    { name: 'AT5 130 km/h D, pick P', id: 'trn_at5', kmh: 130, gear: 4, mode: 'D', target: 'P', brake: false },
    { name: 'AT5 10 km/h N, pick R', id: 'trn_at5', kmh: 10, gear: 0, mode: 'N', target: 'R', brake: false },
  ] as const) {
    const { veh } = start(c.id, c.kmh);
    const e = veh.engineState!;
    e.currentGear = c.gear;
    if (c.mode) e.autoGearMode = c.mode;
    const ok = selectLeverGear(veh, c.target, c.brake);
    console.log(`${c.name.padEnd(26)} -> ${ok ? 'accepted' : 'refused '} | gear ${String(e.currentGear).padStart(2)} | mode ${c.mode ? e.autoGearMode : '-'} | gearbox % ${fmt(e.transmissionHealth, 0)}`);
  }
}

// Scenario: a car taken from a bot (always first gear there) and the engine state after a repair.
function scenarioHandover(): void {
  console.log('\n=== handover: a manual car taken from a bot ===');
  for (const startKmh of [0, 3, 15, 50, 90]) {
    const world = createMockWorld();
    const veh = spawn(world, 'trn_mt5_city', startKmh);
    const eng = veh.engineState!;
    eng.currentGear = 1;
    eng.clutchAssistHolding = true;
    takeOverTrafficGearbox(veh);
    const gear = eng.currentGear;
    // A short dab of throttle, then nothing: the standing car must survive it
    for (let i = 0; i < 9; i++) step(world, veh, { ...emptyInput(), forward: startKmh === 0 });
    for (let i = 0; i < 120; i++) step(world, veh, emptyInput());
    console.log(`${String(startKmh).padStart(3)} km/h: gear ${gear}, after 2 s ${eng.engineRunning ? 'running' : 'STALLED'} at ${fmt(Math.abs(veh.speed) * PX_S_TO_SPEED_KMH)} km/h`);
  }

  console.log('\n=== repair: driver controls survive a new engine state ===');
  for (const transmissionId of ['trn_at5', 'trn_mt5_city']) {
    for (const running of [true, false]) {
      const world = createMockWorld();
      const veh = spawn(world, transmissionId);
      const prev = veh.engineState!;
      prev.engineRunning = running;
      if (prev.transmissionType === 'AUTO') { prev.autoGearMode = 'R'; prev.currentGear = -1; } else { prev.currentGear = -1; }
      const pick = getPowertrainPickByIds(prev)!;
      veh.engineState = createDefaultEngineState(veh.type);
      applyPowertrain(veh, pick);
      restoreDriverControls(veh, prev);
      for (let i = 0; i < 60; i++) step(world, veh, emptyInput());
      const eng = veh.engineState!;
      console.log(`${transmissionId.padEnd(14)} was ${running ? 'running' : 'off    '} in R -> ${eng.engineRunning ? 'running' : 'off    '}, mode ${eng.autoGearMode ?? '-'}, gear ${eng.currentGear}`);
    }
  }
}

const SCENARIOS: Record<string, () => void> = {
  shiftpause: scenarioShiftPause,
  heavy: scenarioHeavy,
  accel: scenarioAccel,
  shiftgrind: scenarioShiftGrind,
  stop: scenarioStop,
  top: scenarioTop,
  overrev: scenarioOverRev,
  clutch: scenarioClutch,
  creep: scenarioCreep,
  selector: scenarioSelector,
  hill: scenarioHill,
  trailer: scenarioTrailer,
  enginebrake: scenarioEngineBrake,
  coastturn: scenarioCoastTurn,
  pulse: scenarioPulse,
  hydro: scenarioHydro,
  range: scenarioRange,
  hillhold: scenarioHillHold,
  parking: scenarioParking,
  cornering: scenarioCornering,
  swerve: scenarioSwerve,
  wall: scenarioWall,
  atf: scenarioAtf,
  lever: scenarioLever,
  handover: scenarioHandover,
};

const argv = process.argv.slice(2);
if (argv[0] === 'trace') {
  scenarioTrace(argv[1] ?? 'trn_mt5_city', Number(argv[2] ?? 20), Number(argv[3] ?? 0), argv[4] === 'brake', argv[4] === 'brake' ? 6 : 30);
  process.exit(0);
}

const GOLDEN = new URL('./transmission_stand.golden.txt', import.meta.url);
const check = argv.includes('--check');
const update = argv.includes('--update');
const printed: string[] = [];
const print = console.log.bind(console);
console.log = (line: string) => {
  printed.push(line);
  print(line);
};

const surface = getSurfaceTypeAt(createMockWorld(), 0, 0);
console.log(`surface under the test vehicle: ${surface.type} (grip ${surface.grip}, extraDrag ${surface.extraDrag})`);

const requested = check || update ? [] : argv;
const toRun = requested.length === 0 || requested.includes('all') ? Object.keys(SCENARIOS) : requested;
for (const name of toRun) {
  const fn = SCENARIOS[name];
  if (!fn) {
    console.error(`unknown scenario: ${name} (available: ${Object.keys(SCENARIOS).join(', ')}, all)`);
    process.exitCode = 1;
    continue;
  }
  // Same random sequence whether a scenario runs alone or with the others
  rngState = 123456789;
  fn();
}

const output = `${printed.join('\n')}\n`;
if (update) {
  writeFileSync(GOLDEN, output);
  print('\ngolden file updated');
} else if (check) {
  const want = readFileSync(GOLDEN, 'utf8').split('\n');
  const got = output.split('\n');
  const diff: string[] = [];
  for (let i = 0; i < Math.max(want.length, got.length); i++) {
    if (want[i] !== got[i]) diff.push(`- ${want[i] ?? ''}\n+ ${got[i] ?? ''}`);
  }
  if (diff.length > 0) {
    print(`\nDIFFERS from the golden file in ${diff.length} lines:\n${diff.join('\n')}`);
    process.exitCode = 1;
  } else {
    print('\nmatches the golden file');
  }
}
