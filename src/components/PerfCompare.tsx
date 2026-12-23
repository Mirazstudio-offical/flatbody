/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import React, { useEffect, useRef, useState } from 'react';
import type { CarType } from '../types';
import type { PerfResult, PerfSelection } from '../vehiclePerf';
import type { PerfRequest, PerfResponse } from '../vehiclePerf.worker';

const sec = (v?: number) => (v === undefined ? '-' : `${v.toFixed(1)} с`);

/** "Now -> after" test drive numbers for the configurator. */
export const PerfCompare: React.FC<{ type: CarType; current: PerfSelection; next: PerfSelection }> = ({ type, current, next }) => {
  const curKey = JSON.stringify([type, current]);
  const nextKey = JSON.stringify([type, next]);
  const [results, setResults] = useState<Record<string, PerfResult | null>>({});
  const workerRef = useRef<Worker | null>(null);
  const asked = useRef(new Set<string>());

  useEffect(() => {
    const w = new Worker(new URL('../vehiclePerf.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<PerfResponse>) => setResults((r) => ({ ...r, [e.data.key]: e.data.result }));
    workerRef.current = w;
    const seen = asked.current;
    return () => {
      w.terminate();
      workerRef.current = null;
      seen.clear();
    };
  }, []);

  useEffect(() => {
    ([[curKey, current], [nextKey, next]] as const).forEach(([key, selection]) => {
      if (asked.current.has(key) || !workerRef.current) return;
      asked.current.add(key);
      workerRef.current.postMessage({ key, type, selection } satisfies PerfRequest);
    });
  }, [curKey, nextKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const before = results[curKey];
  const after = results[nextKey];
  if (before === null) return null;
  const changed = curKey !== nextKey;

  const cell = (label: string, get: (r: PerfResult) => number | undefined, fmt: (v?: number) => string, lowerIsBetter: boolean) => {
    const a = before ? get(before) : undefined;
    const b = after ? get(after) : undefined;
    const better = a !== undefined && b !== undefined ? (lowerIsBetter ? b < a : b > a) : b !== undefined;
    const differs = changed && !!after && fmt(a) !== fmt(b);
    return (
      <div>
        <div className="lbl">{label}</div>
        {!before || !after ? <b className="mut">...</b> : (
          <>
            <b className={differs ? (better ? 'up' : 'down') : ''}>{fmt(b)}</b>
            {differs && <span className="mut">было {fmt(a)}</span>}
          </>
        )}
      </div>
    );
  };

  return (
    <div className="perf">
      {cell('0-60', (r) => r.zeroTo60, sec, true)}
      {cell('0-100', (r) => r.zeroTo100, sec, true)}
      {cell('Макс. км/ч', (r) => Math.round(r.topKmh), (v) => (v === undefined ? '-' : String(v)), false)}
    </div>
  );
};
