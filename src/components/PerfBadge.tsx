/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import React, { useEffect, useState } from 'react';
import { pingTone } from '../serverPing';

interface PerfReading {
  fps: number;
  /** null = connected as guest but not measured yet; undefined = no ping to show (offline or hosting) */
  pingMs?: number | null;
}

interface PerfBadgeProps {
  /** Must be stable: the badge polls it and re-renders only itself */
  read: () => PerfReading;
}

const fpsTone = (fps: number): 'good' | 'mid' | 'bad' => (fps >= 50 ? 'good' : fps >= 30 ? 'mid' : 'bad');

/** Compact FPS / ping readout under the top-left HUD row. Off by default; toggled in the graphics settings. */
export const PerfBadge: React.FC<PerfBadgeProps> = ({ read }) => {
  const [{ fps, pingMs }, setReading] = useState<PerfReading>(read);
  useEffect(() => {
    const id = window.setInterval(() => {
      const next = read();
      setReading(prev => (prev.fps === next.fps && prev.pingMs === next.pingMs ? prev : next));
    }, 500);
    return () => window.clearInterval(id);
  }, [read]);
  return (
  <div className="hud-perf" role="status" aria-label="Частота кадров и пинг">
    <span className="hud-perf-k">FPS</span>
    <span className={'hud-perf-v ' + fpsTone(fps)}>{fps}</span>
    {pingMs !== undefined && (
      <>
        <span className="hud-perf-sep" />
        <span className="hud-perf-k">Пинг</span>
        <span className={'hud-perf-v ' + pingTone(pingMs)}>{pingMs === null ? '—' : pingMs}</span>
      </>
    )}
  </div>
  );
};
