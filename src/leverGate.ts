/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */

/**
 * H-gate of the touch lever. Distances are finger travel in screen pixels from the middle of
 * the neutral groove. The finger moves the knob from the slot it is already in, so where the
 * touch lands does not matter, and nothing is engaged until the finger is lifted.
 */
export type GateKind = 'five' | 'six';

export const GATE_COLUMN_PX = 34;
/** Neutral to a gear slot. A gear is picked past half of it, so 1 to 2 takes 45 px of travel. */
export const GATE_ROW_PX = 30;

export interface GateSlot {
  key: string;
  col: number;
  row: -1 | 1;
}

export const GATE_SLOTS: Record<GateKind, GateSlot[]> = {
  five: [
    { key: '1', col: 0, row: -1 }, { key: '2', col: 0, row: 1 },
    { key: '3', col: 1, row: -1 }, { key: '4', col: 1, row: 1 },
    { key: '5', col: 2, row: -1 }, { key: 'R', col: 2, row: 1 },
  ],
  six: [
    { key: 'R', col: 0, row: -1 },
    { key: '1', col: 1, row: -1 }, { key: '2', col: 1, row: 1 },
    { key: '3', col: 2, row: -1 }, { key: '4', col: 2, row: 1 },
    { key: '5', col: 3, row: -1 }, { key: '6', col: 3, row: 1 },
  ],
};

export const gateColumns = (kind: GateKind) => (kind === 'six' ? 4 : 3);

export function gateColumnX(kind: GateKind, col: number): number {
  return (col - (gateColumns(kind) - 1) / 2) * GATE_COLUMN_PX;
}

export function gatePosition(kind: GateKind, key: string): { x: number; y: number } {
  const slot = GATE_SLOTS[kind].find((s) => s.key === key);
  return slot ? { x: gateColumnX(kind, slot.col), y: slot.row * GATE_ROW_PX } : { x: 0, y: 0 };
}

/** Keeps the knob inside the gate, so travel back starts working at once after an overshoot. */
export function clampToGate(kind: GateKind, x: number, y: number): { x: number; y: number } {
  const halfWidth = gateColumnX(kind, gateColumns(kind) - 1);
  return {
    x: Math.max(-halfWidth, Math.min(halfWidth, x)),
    y: Math.max(-GATE_ROW_PX, Math.min(GATE_ROW_PX, y)),
  };
}

export function gearAtGate(kind: GateKind, x: number, y: number): string {
  if (Math.abs(y) <= GATE_ROW_PX / 2) return 'N';
  const col = Math.max(0, Math.min(gateColumns(kind) - 1, Math.round(x / GATE_COLUMN_PX + (gateColumns(kind) - 1) / 2)));
  const row = y < 0 ? -1 : 1;
  return GATE_SLOTS[kind].find((s) => s.col === col && s.row === row)?.key ?? 'N';
}
