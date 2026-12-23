/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import './vehiclePerfEnv';
import { measurePerformance, type PerfSelection, type PerfResult } from './vehiclePerf';
import type { CarType } from './types';

export interface PerfRequest { key: string; type: CarType; selection: PerfSelection }
export interface PerfResponse { key: string; result: PerfResult | null }

self.onmessage = (e: MessageEvent<PerfRequest>) => {
  const { key, type, selection } = e.data;
  let result: PerfResult | null = null;
  // same dice for every run, so "before" and "after" differ only by the selection
  let seed = 1;
  Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  try {
    result = measurePerformance(type, selection);
  } catch (err) {
    console.warn('[perf] test drive failed', err);
  }
  self.postMessage({ key, result } satisfies PerfResponse);
};
