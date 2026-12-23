// SPDX-License-Identifier: PolyForm-Strict-1.0.0
const { chromium } = require('playwright');
const fs = require('fs');
const S = process.env.WORK;
const V = process.env.FMT === 'v', W = V ? 1080 : 1920, H = V ? 1920 : 1080, OUT = `${S}/out_${process.env.FMT}`;
const dirOf = c => `${S}/frames_${V && c !== 'body' && c !== 'drift' ? 'v' : 'h'}/${c}`; // vertical drift is the landscape take rotated
const b64 = p => fs.readFileSync(p).toString('base64');

// [length in frames, clip, first source frame, caption]
const edl = [
  [90, 'crash', 0], [60, 'crash', 90, 'TITLE'],
  [90, 'drift', 0, 'ДРИФТУЙ'], [60, 'night', 5],
  [120, 'excav', 0, 'РАБОТАЙ'], [105, 'crane', 0], [75, 'plow', 0],
  [60, 'walk', 0, 'ВЫЖИВАЙ'], [60, 'body', 0],
  [15, 'smash', 6], [15, 'drift', 14], [15, 'truck', 30], [15, 'crash', 14],
  [120, 'crash', 30, 'END'],
];
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const faces = ['500', '700'].flatMap(w => ['cyrillic', 'latin'].map(s =>
    `@font-face{font-family:Os;font-weight:${w};src:url(data:font/woff2;base64,${b64(`${S}/font/package/files/oswald-${s}-${w}-normal.woff2`)});unicode-range:${s === 'latin' ? 'U+0000-00FF,U+2000-206F' : 'U+0400-04FF'}}`)).join('');
  await page.setContent(`<style>${faces}</style><canvas id=c width=${W} height=${H}></canvas>`);
  await page.evaluate(async () => { await Promise.all(['500', '700'].map(w => document.fonts.load(`${w} 100px Os`, 'AЯ'))); });
  fs.mkdirSync(OUT, { recursive: true });
  let n = 0;
  for (const [len, clip, from, cap] of edl) {
    const count = fs.readdirSync(dirOf(clip)).length;
    for (let i = 0; i < len; i++, n++) {
      const src = Math.min(count - 1, from + i);
      const img = 'data:image/jpeg;base64,' + b64(`${dirOf(clip)}/${String(src).padStart(4, '0')}.jpg`);
      const url = await page.evaluate(async ({ img, i, len, n, cap, clip, W, H, V }) => {
        const c = document.getElementById('c'), x = c.getContext('2d');
        const im = new Image(); im.src = img; await im.decode();
        const ease = t => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
        let z = 1 + 0.07 * (1 - ease(i / 7)) + 0.025 * (i / len);
        if (clip === 'inv' || clip === 'body') z = 1 + 0.025 * ease(i / len);
        let sx = 0, sy = 0;
        if (n >= 15 && n < 30) { const a = 26 * (1 - (n - 15) / 15); sx = Math.sin(n * 7.3) * a; sy = Math.cos(n * 9.1) * a; z += 0.04; }
        x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
        x.filter = 'contrast(1.08) saturate(1.12)';
        if (V && clip === 'body') { const k = W / 1075 * z; x.drawImage(im, 160, 30, 1075, 1030, (W - 1075 * k) / 2, (H - 1030 * k) / 2, 1075 * k, 1030 * k); }
        else if (V && clip === 'drift') { x.save(); x.translate(W / 2 + sx, H / 2 + sy); x.rotate(-Math.PI / 2); x.drawImage(im, -H * z / 2, -W * z / 2, H * z, W * z); x.restore(); }
        else x.drawImage(im, (W - W * z) / 2 + sx, (H - H * z) / 2 + sy, W * z, H * z);
        x.filter = 'none';
        const g = x.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.62);
        g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.5)');
        x.fillStyle = g; x.fillRect(0, 0, W, H);
        const text = (s, px, py, size, color, align = 'left', scale = 1, alpha = 1, weight = 700) => {
          x.save(); x.globalAlpha = alpha; x.translate(px, py); x.scale(scale, scale);
          x.font = `${weight} ${size}px Os`; x.textAlign = align; x.textBaseline = 'alphabetic';
          x.shadowColor = 'rgba(0,0,0,0.85)'; x.shadowBlur = 36; x.shadowOffsetY = 8;
          x.fillStyle = color; x.fillText(s, 0, 0); x.restore();
        };
        if (cap === 'TITLE') {
          x.fillStyle = `rgba(8,9,11,${0.5 * ease(i / 6)})`; x.fillRect(0, 0, W, H);
          text('FLATBODY', W / 2, H / 2 + 100, V ? 215 : 290, '#f4f1ea', 'center', 1 + 0.35 * (1 - ease(i / 6)) + 0.04 * i / len);
          x.fillStyle = '#e0ab45'; const lw = (V ? 620 : 760) * ease((i - 6) / 12); x.fillRect(W / 2 - lw / 2, H / 2 + 150, lw, 12);
        } else if (cap === 'END') {
          const a = ease(i / 12);
          x.fillStyle = `rgba(8,9,11,${0.74 * a})`; x.fillRect(0, 0, W, H);
          text('FLATBODY', W / 2, V ? 760 : 450, V ? 230 : 240, '#f4f1ea', 'center', 1 + 0.25 * (1 - a), a);
          text('ИГРАЙ В БРАУЗЕРЕ', W / 2, V ? 960 : 640, V ? 100 : 110, '#e0ab45', 'center', 1, ease((i - 12) / 10));
          text('mirazstudio-offical.github.io/flatbody', W / 2, V ? 1110 : 790, V ? 48 : 58, '#f4f1ea', 'center', 1, ease((i - 24) / 10), 500);
        } else if (cap && i < 45) {
          const a = i < 36 ? 1 : 1 - (i - 36) / 9, s = 1 + 0.4 * (1 - ease(i / 6));
          x.fillStyle = '#e0ab45'; x.globalAlpha = a; x.fillRect(110, V ? 1430 : 930, 180 * ease(i / 10), 14); x.globalAlpha = 1;
          text(cap, 104, V ? 1395 : 895, V ? 190 : 220, '#f4f1ea', 'left', s, a);
        }
        if (i === 0 && n > 0) { x.fillStyle = `rgba(255,244,220,${cap ? 0.45 : 0.16})`; x.fillRect(0, 0, W, H); }
        if (n === 15) { x.fillStyle = 'rgba(255,240,210,0.55)'; x.fillRect(0, 0, W, H); }
        return c.toDataURL('image/jpeg', 0.94);
      }, { img, i, len, n, cap, clip, W, H, V });
      fs.writeFileSync(`${OUT}/${String(n).padStart(4, '0')}.jpg`, Buffer.from(url.split(',')[1], 'base64'));
    }
  }
  console.log('frames', n);
  await browser.close();
})();
