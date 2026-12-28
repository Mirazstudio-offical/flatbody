// SPDX-License-Identifier: PolyForm-Strict-1.0.0
const fs = require('fs');
const path = require('path');
const { launchBrowser } = require('./lib.cjs');

const WORK = process.env.WORK;
const OUT = path.join(WORK, 'out');
const W = 1920;
const H = 1080;
const FPS = 60;

const b64 = p => fs.readFileSync(p).toString('base64');

function loadMeta() {
  const mp = path.join(WORK, 'meta.json');
  return fs.existsSync(mp) ? JSON.parse(fs.readFileSync(mp, 'utf8')) : {};
}

function buildEdl(meta) {
  const imp = (name, fb) => (typeof meta?.[name]?.events?.firstImpact === 'number' ? meta[name].events.firstImpact : fb);
  const bImp = imp('barrier', 7);
  const bmImp = imp('barrier_mesh', 7);
  const tImp = imp('tbone', 31);
  const gImp = imp('guardrail', 134);
  const pImp = imp('pileup', 6);
  const uImp = imp('bus', 9);
  const rImp = imp('train', 38);

  return [
    // 01 Cold open: red supercar vs striped concrete barriers (pure Ultra cinema)
    { clip: 'barrier', from: 0, len: 165, shakeAt: bImp, flashAt: bImp, label: '01', sub: 'ФРОНТАЛЬНЫЙ УДАР' },
    { clip: 'barrier', from: 95, len: 100, title: true },

    // 01B Selective clean mesh-view replay (NO smoke/fire/dust — pure node-beam deformation)
    { clip: 'barrier_mesh', from: 0, len: 150, shakeAt: bmImp, flashAt: bmImp, label: 'СЕТКА КУЗОВА', sub: 'ДЕФОРМАЦИЯ КАРКАСА', accent: '#38bdf8' },

    // 02 T-Bone: KamAZ vs yellow sedan under midday floodlights (raw Ultra — no mesh)
    { clip: 'tbone', from: 0, len: 200, shakeAt: tImp, flashAt: tImp, label: '02', sub: 'ПЕРЕКРЁСТОК • БОКОВОЙ УДАР' },

    // 03 Rainy blue-hour drift: bends W-beam guardrail then smashes end barrier (raw Ultra — no mesh)
    { clip: 'guardrail', from: 0, len: 195, shakeAt: gImp, flashAt: gImp, label: '03', sub: 'ДОЖДЬ • ОТБОЙНИК И ОГОНЬ' },

    // 04 Chain-reaction 4-car domino pileup & raging Blackbody fire (raw Ultra — no mesh)
    { clip: 'pileup', from: 0, len: 230, shakeAt: pImp, flashAt: pImp, label: '04', sub: 'ЦЕПНАЯ АВАРИЯ И ПОЖАР' },

    // 05 Mass asymmetry: raw impact -> instant clean mesh reveal of PAZ-4234 V-bend
    { clip: 'bus', from: 0, len: 95, shakeAt: uImp, flashAt: uImp, label: '05', sub: 'ПАЗ-4234 • КОНТРАСТ МАСС' },
    { clip: 'bus_mesh', from: 35, len: 145, label: 'СЕТКА КУЗОВА', sub: 'ПАЗ-4234 • БЕЗ ДЫМА', accent: '#38bdf8' },

    // 06 Finale: TEP70BS-0245 express train obliterates SUV at crossing (raw Ultra — no mesh)
    { clip: 'train', from: 0, len: 225, shakeAt: rImp, flashAt: rImp, label: '06', sub: 'Ж/Д ПЕРЕЕЗД • ПОЕЗД' },

    // Rapid-fire impact montage (mix of raw Ultra + selective mesh flashes)
    { clip: 'barrier',      from: Math.max(0, bImp - 3),  len: 26, shakeAt: 3, flashAt: 3 },
    { clip: 'barrier_mesh', from: Math.max(0, bmImp - 2), len: 26, shakeAt: 2, flashAt: 2 },
    { clip: 'tbone',        from: Math.max(0, tImp - 3),  len: 26, shakeAt: 3, flashAt: 3 },
    { clip: 'guardrail',    from: Math.max(0, gImp - 3),  len: 26, shakeAt: 3, flashAt: 3 },
    { clip: 'pileup',       from: 40,                     len: 30, shakeAt: 0, flashAt: 0 },
    { clip: 'bus_mesh',     from: Math.max(0, uImp - 2),  len: 28, shakeAt: 2, flashAt: 2 },
    { clip: 'train',        from: Math.max(0, rImp - 3),  len: 34, shakeAt: 3, flashAt: 3 },

    // Clean End Card over burning highway inferno
    { clip: 'pileup', from: 140, len: 155, end: true },
  ];
}

(async () => {
  const meta = loadMeta();
  const edl = buildEdl(meta);
  fs.writeFileSync(path.join(WORK, 'edl.json'), JSON.stringify(edl, null, 2));

  const totalFrames = edl.reduce((s, e) => s + e.len, 0);
  console.log(`Composing ${totalFrames} frames (${(totalFrames / FPS).toFixed(2)}s @ ${FPS}fps)...`);

  const browser = await launchBrowser();
  const page = await browser.newPage();

  const fontDir = path.join(WORK, 'font', 'package', 'files');
  const hasOswald = fs.existsSync(path.join(fontDir, 'oswald-cyrillic-700-normal.woff2'));
  const faces = hasOswald
    ? ['500', '700'].flatMap(w => ['cyrillic', 'latin'].map(s =>
      `@font-face{font-family:Os;font-weight:${w};src:url(data:font/woff2;base64,${b64(path.join(fontDir, `oswald-${s}-${w}-normal.woff2`))});unicode-range:${s === 'latin' ? 'U+0000-00FF,U+2000-206F' : 'U+0400-04FF'}}`
    )).join('')
    : '';
  const fontName = hasOswald ? 'Os' : '"Liberation Sans Narrow", "DejaVu Sans", sans-serif';

  await page.setContent(`<style>${faces}</style><canvas id="c" width="${W}" height="${H}"></canvas>`);
  if (hasOswald) {
    await page.evaluate(async () => {
      await Promise.all(['500', '700'].map(w => document.fonts.load(`${w} 100px Os`, 'AЯ')));
    });
  }

  const [rStart, rEnd] = (process.env.SEG_RANGE || `0,${edl.length}`).split(',').map(Number);
  if (rStart === 0) fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });

  let n = 0;
  for (let si = 0; si < edl.length; si++) {
    const seg = edl[si];
    if (si < rStart || si >= rEnd) { n += seg.len; continue; }
    const tSeg = Date.now();
    const dir = path.join(WORK, 'frames', seg.clip);
    if (!fs.existsSync(dir)) {
      console.warn('Skipping missing clip:', seg.clip);
      continue;
    }
    const files = fs.readdirSync(dir).filter(f => f.endsWith('.jpg'));
    const count = files.length;
    if (!count) continue;

    for (let i = 0; i < seg.len; i++, n++) {
      const srcIdx = Math.min(count - 1, Math.max(0, seg.from + i));
      const img = 'data:image/jpeg;base64,' + b64(path.join(dir, `${String(srcIdx).padStart(4, '0')}.jpg`));
      const url = await page.evaluate(async ({ img, i, len, n, seg, W, H, fontName }) => {
        const c = document.getElementById('c');
        const x = c.getContext('2d');
        const im = new Image();
        im.src = img;
        await im.decode();

        const ease = t => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

        let z = 1 + 0.045 * (1 - ease(i / 14)) + 0.02 * (i / len);
        let sx = 0, sy = 0;
        if (typeof seg.shakeAt === 'number' && i >= seg.shakeAt && i < seg.shakeAt + 24) {
          const p = 1 - (i - seg.shakeAt) / 24;
          const amp = 22 * p * p;
          sx = Math.sin(i * 5.7) * amp;
          sy = Math.cos(i * 8.3) * amp;
          z += 0.035 * p;
        }

        x.setTransform(1, 0, 0, 1, 0, 0);
        x.fillStyle = '#060708';
        x.fillRect(0, 0, W, H);
        x.drawImage(im, (W - W * z) / 2 + sx, (H - H * z) / 2 + sy, W * z, H * z);

        // Subtle optical vignette (cached on window for speed)
        if (!window.__vig) {
          const g = x.createRadialGradient(W / 2, H / 2, H * 0.40, W / 2, H / 2, W * 0.62);
          g.addColorStop(0, 'rgba(0,0,0,0)');
          g.addColorStop(1, 'rgba(0,0,0,0.46)');
          window.__vig = g;
        }
        x.fillStyle = window.__vig;
        x.fillRect(0, 0, W, H);

        // Ultra-subtle cinematic letterbox (no UI clutter, just crisp cinema framing)
        const text = (s, px, py, size, color, align = 'left', scale = 1, alpha = 1, weight = 700, blur = 28) => {
          x.save();
          x.globalAlpha = Math.max(0, Math.min(1, alpha));
          x.translate(px, py);
          x.scale(scale, scale);
          x.font = `${weight} ${size}px ${fontName}`;
          x.textAlign = align;
          x.textBaseline = 'alphabetic';
          x.shadowColor = 'rgba(0,0,0,0.88)';
          x.shadowBlur = blur;
          x.shadowOffsetY = 5;
          x.fillStyle = color;
          x.fillText(s, 0, 0);
          x.restore();
        };

        if (seg.title) {
          const a = ease(i / 14);
          x.fillStyle = `rgba(6,7,9,${0.56 * a})`;
          x.fillRect(0, 0, W, H);
          text('FLATBODY', W / 2, H / 2 + 52, 260, '#f4f1ea', 'center', 1 + 0.22 * (1 - a) + 0.03 * (i / len), a);
          const lw = 680 * ease((i - 10) / 18);
          x.fillStyle = '#e0ab45';
          x.fillRect(W / 2 - lw / 2, H / 2 + 88, lw, 9);
          text('АВАРИИ И РАЗРУШЕНИЯ', W / 2, H / 2 + 162, 54, '#e0ab45', 'center', 1, ease((i - 14) / 16), 500, 18);
        } else if (seg.end) {
          const a = ease(i / 22);
          x.fillStyle = `rgba(6,7,9,${0.72 * a})`;
          x.fillRect(0, 0, W, H);
          text('FLATBODY', W / 2, 460, 230, '#f4f1ea', 'center', 1 + 0.16 * (1 - a), a);
          const lw = 560 * ease((i - 12) / 18);
          x.fillStyle = '#e0ab45';
          x.fillRect(W / 2 - lw / 2, 496, lw, 8);
          text('ИГРАЙ В БРАУЗЕРЕ', W / 2, 588, 72, '#e0ab45', 'center', 1, ease((i - 20) / 16), 700, 18);
          text('mirazstudio-offical.github.io/flatbody', W / 2, 668, 42, '#f4f1ea', 'center', 1, ease((i - 32) / 16), 500, 14);
        } else if (seg.sub && i < 110) {
          // Minimal corner chapter caption that fades cleanly
          const fadeIn = ease(i / 10);
          const fadeOut = i < 78 ? 1 : 1 - (i - 78) / 32;
          const a = Math.min(fadeIn, Math.max(0, fadeOut));
          const acc = seg.accent || '#e0ab45';
          x.fillStyle = acc;
          x.globalAlpha = a;
          x.fillRect(82, H - 118, 86 * ease(i / 14), 5);
          x.globalAlpha = 1;
          text(seg.label, 80, H - 134, 34, acc, 'left', 1, a, 700, 12);
          text(seg.sub, 80, H - 62, 58, '#f4f1ea', 'left', 1 + 0.08 * (1 - fadeIn), a, 700, 22);
        }

        // Crisp impact flash
        if (typeof seg.flashAt === 'number' && i === seg.flashAt) {
          x.fillStyle = 'rgba(255,244,218,0.48)';
          x.fillRect(0, 0, W, H);
        } else if (i === 0 && n > 0) {
          x.fillStyle = 'rgba(255,240,210,0.14)';
          x.fillRect(0, 0, W, H);
        }

        return c.toDataURL('image/jpeg', 0.94);
      }, { img, i, len: seg.len, n, seg, W, H, fontName });

      fs.writeFileSync(path.join(OUT, `${String(n).padStart(4, '0')}.jpg`), Buffer.from(url.split(',')[1], 'base64'));
    }
    console.log(`  composed [${si}] ${seg.clip} (+${seg.len} -> ${n}/${totalFrames}) in ${((Date.now() - tSeg) / 1000).toFixed(1)}s`);
  }

  console.log(`Done composing ${n} frames.`);
  await browser.close();
})().catch(err => {
  console.error(err);
  process.exit(1);
});
