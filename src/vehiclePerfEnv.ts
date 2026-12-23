/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
/* Browser globals that game modules touch at load time. Imported first by the performance worker. */
Object.assign(globalThis, {
  window: globalThis,
  localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  document: {
    createElement: () => ({ appendChild: () => {}, click: () => {}, getContext: () => null, style: {} }),
    body: { appendChild: () => {}, removeChild: () => {} },
    addEventListener: () => {},
  },
});
