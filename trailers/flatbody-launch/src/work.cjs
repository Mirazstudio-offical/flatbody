// SPDX-License-Identifier: PolyForm-Strict-1.0.0
const { L, S, car, cam, env, run, rec } = require('./common.cjs');
const V = process.env.FMT === 'v', OUT = `${S}/frames_${V ? 'v' : 'h'}`, A = V ? 0 : -Math.PI / 2;
const only = process.argv.slice(2), want = n => !only.length || only.includes(n);
const veh = (page, id, fn, arg) => page.evaluate(([id, fn, arg]) => { const v = window.__cap.world.vehicles.find(v => v.id === id); new Function('v', 'a', 'w', fn)(v, arg, window.__cap.world); }, [id, fn, arg]);
(async () => {
  const { browser, page } = await L.open({ map: 'ПОЛИГОН', cat: 'Спорт', veh: 'APEX GT-COUPE' });
  await L.hideHud(page); await env(page, 12, 'clear');
  if (V) { await page.setViewportSize({ width: 1080, height: 1920 }); await L.sleep(400); await run(page, 5); }
  if (want('excav')) {
    await car(page, { type: 'excavator_ek12', x: 2000, y: 1420, set: { isPtoActive: true, exOperatorMode: true, exBoomElev: 0.35, exStickExt: 0.85, exBucketCurl: 0.6 } });
    await cam(page, V ? { x: 2012, y: 1442, zoom: 8, angle: A } : { x: 2015, y: 1442, zoom: 8.5, angle: A });
    await run(page, 20);
    await page.keyboard.down('KeyQ'); await run(page, 12, 50); await page.keyboard.up('KeyQ');
    await rec(page, `${OUT}/excav`, 120, { ms: 50, keys: { KeyS: [[0, 24]], KeyR: [[0, 24]], KeyE: [[24, 40]], KeyD: [[40, 68]], Space: [[68, 88]], KeyA: [[88, 120]] }, zoom: k => (V ? 7.4 : 8) + 0.8 * k });
    console.log('ok excav');
  }
  if (want('crane')) {
    await env(page, 12, 'clear');
    const id = await car(page, { type: 'truck_flatbed', color: '#c0392b', x: 2600, y: 1420, set: { isPtoActive: true, bodyId: 'body_crane_ks3577' } });
    await cam(page, { x: 2590, y: 1420, zoom: V ? 8 : 9, angle: A });
    await run(page, 20);
    await veh(page, id, "v.craneOutriggerMode='beam'; v.craneOutriggerCmd=[1,1,1,1]");
    await rec(page, `${OUT}/crane`, 35, { ms: 50, zoom: k => (V ? 8 : 9) - 0.8 * k });
    await run(page, 110, 50);
    await veh(page, id, "v.craneOutriggerMode='jack'; v.craneOutriggerCmd=[1,1,1,1]"); await run(page, 130, 50);
    await page.evaluate(async id => {
      const c = window.__cap, w = c.world, v = w.vehicles.find(v => v.id === id);
      c.player.craneOperatorActive = true; v.craneOperatorActive = true; v.craneControlMode = true;
      v.craneTurretAngle = Math.PI * 0.62; v.craneBoomExtension = 0.15;
      const g = (await import('/src/truckChassisVariants.ts')).getVehicleCraneGeometry(v);
      const before = new Set(w.vehicles.map(v => v.id));
      c.host.spawnVehicle('sedan', { color: '#2f6fd0', x: g.worldBoomTipX, y: g.worldBoomTipY, angle: 0 });
      const car = w.vehicles.find(v => !before.has(v.id)); Object.assign(car, { x: g.worldBoomTipX, y: g.worldBoomTipY });
      (await import('/src/physics.ts')).toggleCraneHookAttach(v, w);
    }, id);
    await cam(page, { x: 2575, y: 1425, zoom: V ? 5.6 : 6.4, angle: A });
    await run(page, 30);
    // slung cargo currently draws tyre marks on the ground (game bug), wiped here
    const wipe = () => page.evaluate(() => { const w = window.__cap.world; if (w.skidMarks) w.skidMarks.length = 0; });
    for (let i = 0; i < 70; i++) {
      if (i === 0) await page.keyboard.down('KeyR');
      if (i === 16) await page.keyboard.up('KeyR');
      if (i === 8) await page.keyboard.down('KeyD');
      await wipe(); await L.step(page, 60); await wipe(); await L.shot(page, `${OUT}/crane`, 35 + i);
    }
    await page.keyboard.up('KeyD');
    await page.evaluate(() => { window.__cap.player.craneOperatorActive = false; });
    console.log('ok crane');
  }
  if (want('plow')) {
    await env(page, 13, 'snow'); await page.evaluate(() => { window.__cap.world.snowCover = 1; });
    const id = await car(page, { type: 'tractor_mtz82', color: '#2f6fd0', x: 2000, y: 1250, set: { frontAttachmentId: 'blade_dozer', tractorBladePos: 0.68, tractorBladeFloat: true, tractorBladeAngle: 0.8 } });
    await cam(page, { follow: true, zoom: 6, angle: A, dx: 12 });
    await run(page, 40);
    const drive = () => veh(page, id, "v.speed=60; v.vx=60; v.vy=0; v.angle=0");
    for (let i = 0; i < 70; i++) { await drive(); await L.step(page, 40); }
    await rec(page, `${OUT}/plow`, 75, { ms: 40, each: drive, zoom: k => (V ? 6 : 5.6) + 1.4 * k });
    console.log('ok plow');
  }
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
