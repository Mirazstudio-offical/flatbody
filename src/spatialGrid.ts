/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
/**
 * High-performance 2D Spatial Hash Grid for broadphase collision detection & viewport culling
 */

export interface SpatialItem {
  id: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  radius?: number;
  _gridQueryId?: number;
}

export interface SpatialGridBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface SpatialGridOptions<T> {
  boundsMode?: 'center' | 'topLeft';
  getBounds?: (item: T) => SpatialGridBounds;
}

interface GridCell<T> {
  frameId: number;
  items: T[];
}

interface TrackedCellRange {
  minCx: number;
  maxCx: number;
  minCy: number;
  maxCy: number;
  frameId: number;
}

export class SpatialGrid<T extends SpatialItem> {
  private cellSize: number;
  private invCellSize: number;
  private grid: Map<number, GridCell<T>> = new Map();
  private frameId: number = 1;
  private currentQueryId: number = 0;
  private boundsMode: 'center' | 'topLeft';
  private getBoundsFn?: (item: T) => SpatialGridBounds;
  private itemCellBounds = new WeakMap<object, TrackedCellRange>();

  constructor(cellSize: number = 200, options?: SpatialGridOptions<T>) {
    this.cellSize = cellSize;
    this.invCellSize = 1 / cellSize;
    this.boundsMode = options?.boundsMode ?? 'center';
    this.getBoundsFn = options?.getBounds;
  }

  private computeCellRange(item: T): { minCx: number; maxCx: number; minCy: number; maxCy: number } {
    let minX: number;
    let maxX: number;
    let minY: number;
    let maxY: number;

    if (this.getBoundsFn) {
      const b = this.getBoundsFn(item);
      minX = b.minX;
      maxX = b.maxX;
      minY = b.minY;
      maxY = b.maxY;
    } else if (this.boundsMode === 'topLeft') {
      minX = item.x;
      maxX = item.x + (item.width || 0);
      minY = item.y;
      maxY = item.y + (item.height || 0);
    } else {
      const anyItem = item as any;
      if (typeof anyItem.length === 'number' && typeof item.width === 'number') {
        const ang = typeof anyItem.angle === 'number' ? anyItem.angle : 0;
        const cosA = Math.abs(Math.cos(ang));
        const sinA = Math.abs(Math.sin(ang));
        const halfL = anyItem.length * 0.5;
        const halfW = item.width * 0.5;
        const extX = halfL * cosA + halfW * sinA + 2;
        const extY = halfL * sinA + halfW * cosA + 2;
        minX = item.x - extX;
        maxX = item.x + extX;
        minY = item.y - extY;
        maxY = item.y + extY;
      } else {
        const halfW = (item.width || (item.radius ? item.radius * 2 : 20)) * 0.5;
        const halfH = (item.height || (item.radius ? item.radius * 2 : 20)) * 0.5;
        minX = item.x - halfW;
        maxX = item.x + halfW;
        minY = item.y - halfH;
        maxY = item.y + halfH;
      }
    }

    if (!Number.isFinite(minX) || !Number.isFinite(maxX) || !Number.isFinite(minY) || !Number.isFinite(maxY)) {
      return { minCx: 0, maxCx: 0, minCy: 0, maxCy: 0 };
    }
    if (maxX < minX) {
      const tmp = minX; minX = maxX; maxX = tmp;
    }
    if (maxY < minY) {
      const tmp = minY; minY = maxY; maxY = tmp;
    }

    const inv = this.invCellSize;
    return {
      minCx: Math.floor(minX * inv),
      maxCx: Math.floor(maxX * inv),
      minCy: Math.floor(minY * inv),
      maxCy: Math.floor(maxY * inv)
    };
  }

  public clear() {
    this.frameId++;
    if (this.frameId > 2000000000) {
      this.frameId = 1;
      for (const cell of this.grid.values()) {
        cell.items.length = 0;
        cell.frameId = 0;
      }
    }
  }

  public remove(item: T | { id: string }) {
    const curFrame = this.frameId;
    if (typeof item === 'object' && item !== null) {
      const tracked = this.itemCellBounds.get(item);
      if (tracked && tracked.frameId === curFrame) {
        for (let cx = tracked.minCx; cx <= tracked.maxCx; cx++) {
          for (let cy = tracked.minCy; cy <= tracked.maxCy; cy++) {
            const key = (((cx & 0xffff) << 16) | (cy & 0xffff)) >>> 0;
            const cell = this.grid.get(key);
            if (cell !== undefined && cell.frameId === curFrame) {
              const idx = cell.items.indexOf(item as T);
              if (idx !== -1) {
                cell.items[idx] = cell.items[cell.items.length - 1];
                cell.items.pop();
              }
            }
          }
        }
        this.itemCellBounds.delete(item);
        return;
      }
    }

    const itemId = typeof item === 'string' ? item : item.id;
    for (const cell of this.grid.values()) {
      if (cell.frameId === curFrame) {
        const idx = cell.items.findIndex(i => i.id === itemId);
        if (idx !== -1) {
          cell.items[idx] = cell.items[cell.items.length - 1];
          cell.items.pop();
        }
      }
    }
  }

  public insert(item: T) {
    const { minCx, maxCx, minCy, maxCy } = this.computeCellRange(item);
    const curFrame = this.frameId;

    const tracked = this.itemCellBounds.get(item);
    if (tracked) {
      tracked.minCx = minCx;
      tracked.maxCx = maxCx;
      tracked.minCy = minCy;
      tracked.maxCy = maxCy;
      tracked.frameId = curFrame;
    } else {
      this.itemCellBounds.set(item, { minCx, maxCx, minCy, maxCy, frameId: curFrame });
    }

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const key = (((cx & 0xffff) << 16) | (cy & 0xffff)) >>> 0;
        let cell = this.grid.get(key);
        if (cell === undefined) {
          cell = { frameId: curFrame, items: [item] };
          this.grid.set(key, cell);
        } else if (cell.frameId !== curFrame) {
          cell.frameId = curFrame;
          cell.items.length = 0;
          cell.items.push(item);
        } else {
          cell.items.push(item);
        }
      }
    }
  }

  public relocate(item: T) {
    const curFrame = this.frameId;
    const prev = this.itemCellBounds.get(item);
    if (!prev || prev.frameId !== curFrame) {
      this.insert(item);
      return;
    }

    const { minCx, maxCx, minCy, maxCy } = this.computeCellRange(item);
    if (
      prev.minCx === minCx &&
      prev.maxCx === maxCx &&
      prev.minCy === minCy &&
      prev.maxCy === maxCy
    ) {
      return;
    }

    for (let cx = prev.minCx; cx <= prev.maxCx; cx++) {
      for (let cy = prev.minCy; cy <= prev.maxCy; cy++) {
        const key = (((cx & 0xffff) << 16) | (cy & 0xffff)) >>> 0;
        const cell = this.grid.get(key);
        if (cell !== undefined && cell.frameId === curFrame) {
          const idx = cell.items.indexOf(item);
          if (idx !== -1) {
            cell.items[idx] = cell.items[cell.items.length - 1];
            cell.items.pop();
          }
        }
      }
    }

    prev.minCx = minCx;
    prev.maxCx = maxCx;
    prev.minCy = minCy;
    prev.maxCy = maxCy;

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const key = (((cx & 0xffff) << 16) | (cy & 0xffff)) >>> 0;
        let cell = this.grid.get(key);
        if (cell === undefined) {
          cell = { frameId: curFrame, items: [item] };
          this.grid.set(key, cell);
        } else if (cell.frameId !== curFrame) {
          cell.frameId = curFrame;
          cell.items.length = 0;
          cell.items.push(item);
        } else {
          cell.items.push(item);
        }
      }
    }
  }

  public queryRect(x: number, y: number, width: number, height: number, out?: T[]): T[] {
    const inv = this.invCellSize;
    const minCx = Math.floor(x * inv);
    const maxCx = Math.floor((x + width) * inv);
    const minCy = Math.floor(y * inv);
    const maxCy = Math.floor((y + height) * inv);

    this.currentQueryId++;
    if (this.currentQueryId > 2000000000) this.currentQueryId = 1;
    const qId = this.currentQueryId;
    const curFrame = this.frameId;

    const result: T[] = (out && Array.isArray(out)) ? (out.length = 0, out) : [];

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const key = (((cx & 0xffff) << 16) | (cy & 0xffff)) >>> 0;
        const cell = this.grid.get(key);
        if (cell !== undefined && cell.frameId === curFrame) {
          const items = cell.items;
          const len = items.length;
          for (let i = 0; i < len; i++) {
            const item = items[i];
            if (item._gridQueryId !== qId) {
              item._gridQueryId = qId;
              result.push(item);
            }
          }
        }
      }
    }

    return result;
  }

  public queryRadius(x: number, y: number, radius: number, out?: T[]): T[] {
    return this.queryRect(x - radius, y - radius, radius * 2, radius * 2, out);
  }

  public queryCallback(x: number, y: number, width: number, height: number, callback: (item: T) => void): void {
    const inv = this.invCellSize;
    const minCx = Math.floor(x * inv);
    const maxCx = Math.floor((x + width) * inv);
    const minCy = Math.floor(y * inv);
    const maxCy = Math.floor((y + height) * inv);

    this.currentQueryId++;
    if (this.currentQueryId > 2000000000) this.currentQueryId = 1;
    const qId = this.currentQueryId;
    const curFrame = this.frameId;

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const key = (((cx & 0xffff) << 16) | (cy & 0xffff)) >>> 0;
        const cell = this.grid.get(key);
        if (cell !== undefined && cell.frameId === curFrame) {
          const items = cell.items;
          const len = items.length;
          for (let i = 0; i < len; i++) {
            const item = items[i];
            if (item._gridQueryId !== qId) {
              item._gridQueryId = qId;
              callback(item);
            }
          }
        }
      }
    }
  }
}
