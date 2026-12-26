/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
// Собирает значок (favicon и PWA), обложку меню и превью ссылки.
// Обложка это настоящий кадр аварии из trailers/flatbody-launch. Нужны ffmpeg и playwright:
//   NODE_PATH=$(npm root -g) node scripts/generate_icons.cjs
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const PUB = path.resolve(__dirname, '../public');
const TRAILER = path.resolve(__dirname, '../trailers/flatbody-launch/flatbody-trailer-16x9.mp4');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'brand-'));
const INK = '#111217';
const BG = '#2b2720';

// Знак: машина сверху (носом вверх, до поворота) и одна большая вмятина в правом переднем крыле.
const BODY = 'M200 62 C222 52 250 50 268 54 L258 122 L306 128 L284 178 L346 196 L346 408 C346 440 328 458 298 462 L214 462 C184 458 166 440 166 408 L166 110 C168 86 180 70 200 62 Z';
const wheel = (x, y, r = 0) => `<rect x="${x - 21}" y="${y - 42}" width="42" height="84" rx="14" fill="${INK}" transform="rotate(${r} ${x} ${y})"/>`;
const car = `
  ${wheel(164, 150)}${wheel(364, 140, 38)}${wheel(164, 384)}${wheel(348, 384)}
  <path d="${BODY}" fill="#d99f34" stroke="${INK}" stroke-width="18" stroke-linejoin="round"/>
  <path d="M258 122 L306 128 L284 178 L346 196 L346 214 L262 196 L232 150 Z M258 122 L268 54 L232 92 Z" fill="#8f641c"/>
  <path d="M232 92 L258 122 L232 150 L262 196 M232 150 L284 178" fill="none" stroke="${INK}" stroke-width="9" stroke-linejoin="round" stroke-linecap="round"/>
  <path d="M194 214 C228 194 286 196 320 218 L306 262 L206 262 Z M206 346 L306 346 L320 398 C286 410 226 410 192 398 Z" fill="${INK}"/>`;
const mark = (scale, radius) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="${radius}" fill="${BG}"/>
  <g transform="translate(256 256) rotate(34) scale(${scale}) translate(-256 -258)">${car}</g>
</svg>`;

const frame = (name, crop) => {
  const out = path.join(TMP, name);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', '1.22', '-i', TRAILER, '-frames:v', '1', '-vf', crop, '-q:v', '3', out]);
  return out;
};
const dataUrl = (file, type) => `data:${type};base64,${fs.readFileSync(file).toString('base64')}`;

async function main() {
  // Шрифт игры (Barlow Condensed) берётся из npm, чтобы не зависеть от Google Fonts.
  // У Barlow Condensed нет кириллицы, поэтому слоган набран Oswald, как в трейлере.
  const font = (family, set) => {
    const dir = path.join(TMP, family);
    fs.mkdirSync(dir, { recursive: true });
    const tgz = execFileSync('npm', ['pack', `@fontsource/${family}@5`, '--silent'], { cwd: dir }).toString().trim();
    execFileSync('tar', ['xzf', tgz], { cwd: dir });
    return dataUrl(path.join(dir, `package/files/${family}-${set}-700-normal.woff2`), 'font/woff2');
  };

  // favicon крупнее и со скруглением; PNG во весь квадрат (iOS и Android обрезают сами),
  // машина внутри безопасного круга maskable.
  fs.writeFileSync(path.join(PUB, 'favicon.svg'), mark(1.02, 96) + '\n');
  const browser = await chromium.launch();
  const page = await browser.newPage();
  for (const [name, size] of [['apple-touch-icon.png', 180], ['apple-touch-icon-precomposed.png', 180], ['pwa-192x192.png', 192], ['pwa-512x512.png', 512]]) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<body style="margin:0"><style>svg{display:block;width:${size}px;height:${size}px}</style>${mark(0.9, 0)}`);
    await page.screenshot({ path: path.join(PUB, name) });
  }

  fs.copyFileSync(frame('cover.jpg', 'crop=880:408:390:331'), path.join(PUB, 'cover.jpg'));

  const shot = dataUrl(frame('og.jpg', 'crop=1000:525:370:322,scale=1200:630'), 'image/jpeg');
  await page.setViewportSize({ width: 1200, height: 630 });
  await page.setContent(`<style>
    @font-face{font-family:B;src:url(${font('barlow-condensed', 'latin')})}
    @font-face{font-family:O;src:url(${font('oswald', 'cyrillic')})}
    body{margin:0;width:1200px;height:630px;background:url(${shot});font-family:B;color:#f3efe6}
    .shade{position:absolute;inset:0;background:linear-gradient(0deg,rgba(9,9,10,.92),rgba(9,9,10,0) 48%)}
    .t{position:absolute;left:56px;bottom:40px}
    h1{margin:0;font-size:132px;line-height:1;letter-spacing:4px}
    i{display:block;width:180px;height:8px;background:#e0ab45;margin:6px 0 12px}
    p{margin:0;font-family:O;font-size:40px;color:#e0ab45}
  </style><div class="shade"></div><div class="t"><h1>FLATBODY</h1><i></i><p>Мнётся по-настоящему</p></div>`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(PUB, 'og.jpg'), type: 'jpeg', quality: 86 });
  await browser.close();
  fs.rmSync(TMP, { recursive: true, force: true });
}

main().catch(err => { console.error(err); process.exit(1); });
