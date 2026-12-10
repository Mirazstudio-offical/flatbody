/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import { useEffect, useLayoutEffect, useState } from 'react';

/**
 * Scale of the on-screen touch controls (steering, pedals, light toolbar, joystick).
 * 0 means "auto": derived from the viewport, then shrunk until every control cluster fits.
 * Any other value is a fixed multiplier picked by the player.
 */
export const TOUCH_UI_AUTO = 0;

/** Order the quick badge cycles through. */
export const TOUCH_UI_STEPS: readonly number[] = [TOUCH_UI_AUTO, 1.0, 1.3, 1.6, 0.75];

const STORAGE_KEY = 'urban_sandbox_ui_scale_v2';

/** Smallest control in the cluster is 28 px (w-7); aim for ~40 px like the top HUD buttons. */
const MIN_AUTO = 0.9;
const MAX_AUTO = 1.8;
/** Space kept free above the bottom clusters for the top HUD row (pause / menu / speed). */
const TOP_RESERVED_PX = 72;
/** One side cluster may take at most this share of the screen width. */
const MAX_WIDTH_SHARE = 0.47;

/** Clusters measured by element id; their layout size ignores the CSS transform, so measuring never feeds back. */
const CLUSTER_IDS = ['touch-actions-zone', 'touch-steering-cluster', 'touch-joystick-zone'] as const;

export function loadTouchUiScale(): number {
  if (typeof window === 'undefined') return TOUCH_UI_AUTO;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === null || saved === 'auto') return TOUCH_UI_AUTO;
    const parsed = parseFloat(saved);
    if (!Number.isNaN(parsed) && parsed >= 0.5 && parsed <= 2) return parsed;
  } catch {
    // storage may be unavailable (private mode); fall back to auto
  }
  return TOUCH_UI_AUTO;
}

export function saveTouchUiScale(value: number): void {
  try {
    localStorage.setItem(STORAGE_KEY, value === TOUCH_UI_AUTO ? 'auto' : String(value));
  } catch {
    // ignore
  }
}

export function nextTouchUiScale(prev: number): number {
  const i = TOUCH_UI_STEPS.findIndex((s) => Math.abs(s - prev) < 0.01);
  return TOUCH_UI_STEPS[(i + 1) % TOUCH_UI_STEPS.length];
}

export function formatTouchUiScale(value: number): string {
  return value === TOUCH_UI_AUTO ? 'Авто' : `${Math.round(value * 100)}%`;
}

/** Bigger screens get bigger controls, phones sit at the floor where the fit check does the rest. */
export function desiredAutoScale(vw: number, vh: number): number {
  const short = Math.min(vw, vh);
  const wanted = 1.25 + (short - 320) / 600;
  return Math.min(MAX_AUTO, Math.max(1.35, wanted));
}

function measureAutoScale(): number {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  let scale = desiredAutoScale(vw, vh);
  for (const id of CLUSTER_IDS) {
    const el = document.getElementById(id);
    if (!el || el.offsetWidth === 0 || el.offsetHeight === 0) continue;
    scale = Math.min(scale, (vh - TOP_RESERVED_PX) / el.offsetHeight, (vw * MAX_WIDTH_SHARE) / el.offsetWidth);
  }
  return Math.max(MIN_AUTO, Math.round(scale * 100) / 100);
}

/**
 * Effective scale for the touch controls. `pref` is the stored preference (0 = auto).
 * `layoutKey` should change whenever the set of visible clusters changes (vehicle <-> foot, weapon held ...).
 */
export function useTouchUiScale(pref: number, layoutKey: string): number {
  const [auto, setAuto] = useState<number>(() =>
    typeof window === 'undefined' ? 1.35 : desiredAutoScale(window.innerWidth, window.innerHeight)
  );

  useLayoutEffect(() => {
    if (pref !== TOUCH_UI_AUTO) return;
    const update = () => {
      const next = measureAutoScale();
      setAuto((prev) => (Math.abs(prev - next) < 0.005 ? prev : next));
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    if (ro) {
      for (const id of CLUSTER_IDS) {
        const el = document.getElementById(id);
        if (el) ro.observe(el);
      }
    }
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      ro?.disconnect();
    };
  }, [pref, layoutKey]);

  // Browser chrome (address bar) changes the visual viewport without a window resize on some phones.
  useEffect(() => {
    if (pref !== TOUCH_UI_AUTO || typeof window === 'undefined' || !window.visualViewport) return;
    const vv = window.visualViewport;
    const update = () => {
      const next = measureAutoScale();
      setAuto((prev) => (Math.abs(prev - next) < 0.005 ? prev : next));
    };
    vv.addEventListener('resize', update);
    return () => vv.removeEventListener('resize', update);
  }, [pref]);

  return pref === TOUCH_UI_AUTO ? auto : pref;
}
