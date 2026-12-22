// SPDX-License-Identifier: PolyForm-Strict-1.0.0
const { chromium } = require('playwright');
const fs = require('fs');
const S = process.env.WORK;
const b64 = p => fs.readFileSync(p).toString('base64');

// [length in frames, clip, first source frame, caption]
const edl = [
  [90, 'crash', 0], [60, 'crash', 90, 'TITLE'],
  [75, 'drift', 0, 'ДРИФТУЙ'], [60, 'night', 5], [45, 'truck', 20],
  [60, 'truck', 4, 'РАБОТАЙ'], [60, 'excav', 5], [60, 'snow', 5],
  [60, 'walk', 0, 'ВЫЖИВАЙ'], [45, 'inv', 0], [45, 'body', 0],
  [15, 'smash', 6], [15, 'drift', 14], [15, 'crash', 14], [15, 'night', 55], [15, 'smash', 22], [15, 'truck', 55], [15, 'drift', 40], [15, 'smash', 40],
  [120, 'crash', 30, 'END'],
];
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const faces = ['500', '700'].flatMap(w => ['cyrillic', 'latin'].map(s =>
    `@font-face{font-family:Os;font-weight:${w};src:url(data:font/woff2;base64,${b64(`${S}/font/package/files/oswald-${s}-${w}-normal.woff2`)});unicode-range:${s === 'latin' ? 'U+0000-00FF,U+2000-206F' : 'U+0400-04FF'}}`)).join('');
  await page.setContent(`<style>${faces}</style><canvas id=c width=1920 height=1080></canvas>`);
  await page.evaluate(async () => { await Promise.all(['500', '700'].map(w => document.fonts.load(`${w} 100px Os`, 'AЯ'))); });
  fs.mkdirSync(`${S}/out`, { recursive: true });
  let n = 0;
  for (const [len, clip, from, cap] of edl) {
    const count = fs.readdirSync(`${S}/frames/${clip}`).length;
    for (let i = 0; i < len; i++, n++) {
      const src = Math.min(count - 1, from + i);
      const img = 'data:image/jpeg;base64,' + b64(`${S}/frames/${clip}/${String(src).padStart(4, '0')}.jpg`);
      const url = await page.evaluate(async ({ img, i, len, n, cap, clip }) => {
        const c = document.getElementById('c'), x = c.getContext('2d'), W = 1920, H = 1080;
        const im = new Image(); im.src = img; await im.decode();
        const ease = t => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
        let z = 1 + 0.07 * (1 - ease(i / 7)) + 0.025 * (i / len);
        if (clip === 'inv' || clip === 'body') z = 1 + 0.025 * ease(i / len);
        let sx = 0, sy = 0;
        if (n >= 15 && n < 30) { const a = 26 * (1 - (n - 15) / 15); sx = Math.sin(n * 7.3) * a; sy = Math.cos(n * 9.1) * a; z += 0.04; }
        x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
        x.filter = 'contrast(1.08) saturate(1.12)';
        x.drawImage(im, (W - W * z) / 2 + sx, (H - H * z) / 2 + sy, W * z, H * z);
        x.filter = 'none';
        const g = x.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.62);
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
          text('FLATBODY', W / 2, H / 2 + 100, 290, '#f4f1ea', 'center', 1 + 0.35 * (1 - ease(i / 6)) + 0.04 * i / len);
          x.fillStyle = '#e0ab45'; const lw = 760 * ease((i - 6) / 12); x.fillRect(W / 2 - lw / 2, H / 2 + 150, lw, 12);
        } else if (cap === 'END') {
          const a = ease(i / 12);
          x.fillStyle = `rgba(8,9,11,${0.74 * a})`; x.fillRect(0, 0, W, H);
          text('FLATBODY', W / 2, 450, 240, '#f4f1ea', 'center', 1 + 0.25 * (1 - a), a);
          text('ИГРАЙ В БРАУЗЕРЕ', W / 2, 640, 110, '#e0ab45', 'center', 1, ease((i - 12) / 10));
          text('mirazstudio-offical.github.io/flatbody', W / 2, 790, 58, '#f4f1ea', 'center', 1, ease((i - 24) / 10), 500);
        } else if (cap && i < 45) {
          const a = i < 36 ? 1 : 1 - (i - 36) / 9, s = 1 + 0.4 * (1 - ease(i / 6));
          x.fillStyle = '#e0ab45'; x.globalAlpha = a; x.fillRect(110, 930, 180 * ease(i / 10), 14); x.globalAlpha = 1;
          text(cap, 104, 895, 220, '#f4f1ea', 'left', s, a);
        }
        if (i === 0 && n > 0) { x.fillStyle = `rgba(255,244,220,${cap ? 0.45 : 0.16})`; x.fillRect(0, 0, W, H); }
        if (n === 15) { x.fillStyle = 'rgba(255,240,210,0.55)'; x.fillRect(0, 0, W, H); }
        return c.toDataURL('image/jpeg', 0.94);
      }, { img, i, len, n, cap, clip });
      fs.writeFileSync(`${S}/out/${String(n).padStart(4, '0')}.jpg`, Buffer.from(url.split(',')[1], 'base64'));
    }
  }
  console.log('frames', n);
  await browser.close();
})();
