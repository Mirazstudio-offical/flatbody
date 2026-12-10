/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
// После нового деплоя хешированные чанки старой версии пропадают с сервера.
// Автоперезагрузка стёрла бы несохранённый прогресс, поэтому показываем плашку
// и даём игроку перезагрузить страницу самому.
const NOTICE_ID = 'stale-build-notice';

export function showStaleBuildNotice(): void {
  if (document.getElementById(NOTICE_ID)) return;
  const box = document.createElement('div');
  box.id = NOTICE_ID;
  box.setAttribute('role', 'alert');
  box.style.cssText =
    'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:2147483647;' +
    'display:flex;align-items:center;gap:12px;max-width:calc(100vw - 32px);padding:10px 14px;' +
    'background:#14120f;color:#f5f2eb;border:1px solid #c9922b;border-radius:6px;' +
    'font:600 14px Barlow,system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.5)';
  const text = document.createElement('span');
  text.textContent = 'Вышла новая версия игры. Обновите страницу, чтобы продолжить.';
  text.style.cssText = 'min-width:0;overflow:hidden;text-overflow:ellipsis';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = 'Обновить';
  btn.style.cssText =
    'flex:none;padding:6px 12px;background:#c9922b;color:#14120f;border:0;border-radius:4px;' +
    'font:700 13px Barlow,system-ui,sans-serif;cursor:pointer';
  btn.addEventListener('keydown', (e) => e.stopPropagation());
  btn.addEventListener('mousedown', (e) => e.preventDefault());
  btn.addEventListener('click', () => window.location.reload());
  box.append(text, btn);
  document.body.appendChild(box);
}

const CHUNK_ERROR_RE = /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i;

export function isChunkLoadError(err: unknown): boolean {
  const msg = String((err && (err as Error).message) || err || '');
  return CHUNK_ERROR_RE.test(msg);
}

export function installStaleBuildNotice(): void {
  // Vite шлёт это событие, когда не удалось загрузить динамический импорт или его preload.
  window.addEventListener('vite:preloadError', showStaleBuildNotice);
  window.addEventListener('unhandledrejection', (e) => {
    if (isChunkLoadError(e.reason)) showStaleBuildNotice();
  });
}
