// SPDX-License-Identifier: PolyForm-Strict-1.0.0
// Кадр аварии из настоящей игры и сборка обложки меню и превью ссылки.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const L = require('../../flatbody-launch/src/lib.cjs');

const PUB = path.join(process.env.REPO, 'public');
const WORK = process.env.WORK;
// Номер шага после старта, на котором берётся кадр: удар уже случился, осколки ещё в воздухе.
const HIT = Number(process.env.HIT || 23);
const data = (file, type) => `data:${type};base64,${fs.readFileSync(file).toString('base64')}`;

// Шрифты из npm: у Barlow Condensed нет кириллицы, поэтому слоган набран Oswald, как в трейлере.
function font(family, set) {
  const dir = path.join(WORK, 'font', family);
  fs.mkdirSync(dir, { recursive: true });
  const tgz = execFileSync('npm', ['pack', `@fontsource/${family}@5`, '--silent'], { cwd: dir }).toString().trim();
  execFileSync('tar', ['xzf', tgz], { cwd: dir });
  return data(path.join(dir, `package/files/${family}-${set}-700-normal.woff2`), 'font/woff2');
}

async function crash() {
  const { browser, page } = await L.open({ map: 'ПОЛИГОН', cat: 'Спорт', veh: 'APEX GT-COUPE' });
  await L.hideHud(page);
  await page.evaluate(() => {
    const c = window.__cap, v = c.world.vehicles.find(v => v.id === c.player.currentVehicleId);
    Object.assign(v, { x: 1790, y: 1725, angle: 0, vx: 1100, vy: 0, speed: 1100, handbrake: false, isParked: false });
    c.player.x = 1790; c.player.y = 1725;
    for (const e of [v.engine, v.engineState]) if (e) { e.engineRunning = true; e.engineStalled = false; e.isStalled = false; }
    c.over = { follow: true, zoom: 8.5, angle: -Math.PI / 2, dx: 0 };
    // Осколки и дым случайны: фиксированное зерно делает кадр повторяемым.
    let seed = 7;
    Math.random = () => ((seed = (seed * 48271) % 2147483647) - 1) / 2147483646;
  });
  await page.keyboard.down('KeyW');
  for (let i = 0; i < HIT; i++) {
    await L.step(page, i < 6 ? 1000 / 30 : 1000 / 140);
    // DUMP=1 сохраняет каждый четвёртый кадр, чтобы подобрать HIT после изменения физики.
    if (process.env.DUMP && i >= 16 && i % 2 === 0) await page.screenshot({ path: path.join(WORK, `f${String(i).padStart(3, '0')}.png`) });
  }
  await page.keyboard.up('KeyW');
  const file = path.join(WORK, 'crash.png');
  await page.screenshot({ path: file });
  await browser.close();
  return file;
}

async function compose(shot) {
  const browser = await require('playwright').chromium.launch();
  const page = await browser.newPage();
  // Кадр 1920x1080, машина в центре. (w, h) размер выхода, cw ширина вырезки, (cx, cy) куда встаёт машина.
  const render = async (name, w, h, cw, cx, cy, overlay) => {
    const k = w / cw;
    await page.setViewportSize({ width: w, height: h });
    await page.setContent(`<style>${overlay.css}
      body{margin:0;width:${w}px;height:${h}px;overflow:hidden;position:relative}
      img{position:absolute;width:${1920 * k}px;left:${cx - 960 * k}px;top:${cy - 540 * k}px}
    </style><img src="${data(shot, 'image/png')}">${overlay.html}`);
    await page.evaluate(async () => { await document.fonts.ready; await document.images[0].decode(); });
    await page.screenshot({ path: path.join(PUB, name), type: 'jpeg', quality: 88 });
  };
  await render('cover.jpg', 992, 460, 1000, 496, 230, { css: '', html: '' });
  await render('og.jpg', 1200, 630, 1100, 640, 250, {
    css: `@font-face{font-family:B;src:url(${font('barlow-condensed', 'latin')})}
      @font-face{font-family:O;src:url(${font('oswald', 'cyrillic')})}
      .shade{position:absolute;inset:0;background:linear-gradient(0deg,rgba(9,9,10,.94),rgba(9,9,10,0) 46%)}
      .t{position:absolute;left:56px;bottom:40px;font-family:B;color:#f3efe6}
      h1{margin:0;font-size:132px;line-height:1;letter-spacing:4px}
      i{display:block;width:180px;height:8px;background:#e0ab45;margin:6px 0 12px}
      p{margin:0;font-family:O;font-size:40px;color:#e0ab45}`,
    html: '<div class="shade"></div><div class="t"><h1>FLATBODY</h1><i></i><p>Мнётся по-настоящему</p></div>',
  });
  await browser.close();
}

crash().then(compose).catch(e => { console.error(e); process.exit(1); });
