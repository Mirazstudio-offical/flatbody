/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */

/**
 * Smooth outlines for axis-aligned paved areas (parking lots, driveways, courtyard paths).
 *
 * The map stores every paved area as a plain rectangle. Drawn as-is, two rectangles that meet
 * at a right angle give a hard L-shaped corner. This module draws a whole group of rectangles
 * as ONE merged shape:
 *   - convex corners that stick out of the union are rounded;
 *   - concave corners where two rectangles meet (the inside of an L or T) get a curb-return fillet;
 *   - corners hidden inside a neighbouring rectangle stay untouched, so there are no seams.
 * Purely a rendering concern: the map data and physics keep using the original rectangles.
 */

export interface PaveRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PaveOptions {
  /** Radius for convex corners of the merged shape. */
  radius: number;
  /** Radius for concave (inside) corners where rectangles meet. */
  fillet: number;
}

const EPS = 0.75;
const PROBE = 1.5;

function inside(rects: PaveRect[], px: number, py: number): boolean {
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    if (px > r.x && px < r.x + r.w && py > r.y && py < r.y + r.h) return true;
  }
  return false;
}

function insideOther(rects: PaveRect[], self: number, px: number, py: number): boolean {
  for (let i = 0; i < rects.length; i++) {
    if (i === self) continue;
    const r = rects[i];
    if (px > r.x && px < r.x + r.w && py > r.y && py < r.y + r.h) return true;
  }
  return false;
}

function roundedRectSubpath(
  ctx: CanvasRenderingContext2D,
  x: number, y: number, w: number, h: number,
  tl: number, tr: number, br: number, bl: number
) {
  ctx.moveTo(x + tl, y);
  ctx.lineTo(x + w - tr, y);
  if (tr > 0) ctx.arcTo(x + w, y, x + w, y + tr, tr); else ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + h - br);
  if (br > 0) ctx.arcTo(x + w, y + h, x + w - br, y + h, br); else ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + bl, y + h);
  if (bl > 0) ctx.arcTo(x, y + h, x, y + h - bl, bl); else ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + tl);
  if (tl > 0) ctx.arcTo(x, y, x + tl, y, tl); else ctx.lineTo(x, y);
  ctx.closePath();
}

/** Adds a single rounded rectangle to the current path (all four corners). */
export function addRoundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, radius: number) {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  roundedRectSubpath(ctx, x, y, w, h, r, r, r, r);
}

/**
 * Adds a curb-return patch to the current path: the area between a right-angle corner at (px, py)
 * and a quarter circle of radius R. (sx, sy) is the direction of the empty quadrant (each -1 or 1).
 */
export function addCurbReturn(ctx: CanvasRenderingContext2D, px: number, py: number, sx: number, sy: number, R: number) {
  const cx = px + sx * R;
  const cy = py + sy * R;
  const a1 = -sy * Math.PI / 2;
  const a2 = sx > 0 ? Math.PI : 0;
  let delta = a2 - a1;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta <= -Math.PI) delta += Math.PI * 2;
  ctx.moveTo(px, py);
  ctx.lineTo(cx, py);
  ctx.arc(cx, cy, R, a1, a2, delta < 0);
  ctx.closePath();
}

/** Adds only the curved edge of a curb return (for a curb line), same geometry as addCurbReturn. */
export function addCurbReturnArc(ctx: CanvasRenderingContext2D, px: number, py: number, sx: number, sy: number, R: number) {
  const cx = px + sx * R;
  const cy = py + sy * R;
  const a1 = -sy * Math.PI / 2;
  const a2 = sx > 0 ? Math.PI : 0;
  let delta = a2 - a1;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta <= -Math.PI) delta += Math.PI * 2;
  ctx.moveTo(cx, py);
  ctx.arc(cx, cy, R, a1, a2, delta < 0);
}

/**
 * Adds the merged, smoothed outline of `rects` to the current path. Caller does beginPath()
 * and then fill / stroke / clip. Use the default non-zero fill rule.
 */
export function addPavedUnionPath(ctx: CanvasRenderingContext2D, rects: PaveRect[], opts: PaveOptions) {
  // 1. Rectangles with only the corners that are really outside the union rounded
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    if (r.w <= 0 || r.h <= 0) continue;
    const maxR = Math.min(opts.radius, r.w / 2, r.h / 2);
    const corner = (cx: number, cy: number, sx: number, sy: number): number => {
      if (maxR <= 0) return 0;
      // Hidden behind or flush with a neighbour: keep square so that no wedge-shaped gap appears
      if (insideOther(rects, i, cx + sx * PROBE, cy + sy * PROBE)) return 0;
      if (insideOther(rects, i, cx + sx * PROBE, cy - sy * PROBE)) return 0;
      if (insideOther(rects, i, cx - sx * PROBE, cy + sy * PROBE)) return 0;
      return maxR;
    };
    roundedRectSubpath(
      ctx, r.x, r.y, r.w, r.h,
      corner(r.x, r.y, -1, -1),
      corner(r.x + r.w, r.y, 1, -1),
      corner(r.x + r.w, r.y + r.h, 1, 1),
      corner(r.x, r.y + r.h, -1, 1)
    );
  }

  // 2. Concave fillets at the inside of L / T joints
  if (opts.fillet <= 0 || rects.length < 2) return;
  const seen = new Set<string>();
  for (let a = 0; a < rects.length; a++) {
    for (let b = 0; b < rects.length; b++) {
      if (a === b) continue;
      const V = rects[a];
      const H = rects[b];
      for (const px of [V.x, V.x + V.w]) {
        for (const py of [H.y, H.y + H.h]) {
          // The candidate point must lie on the vertical edge of V and on the horizontal edge of H
          if (py < V.y - EPS || py > V.y + V.h + EPS) continue;
          if (px < H.x - EPS || px > H.x + H.w + EPS) continue;
          const key = `${Math.round(px)}_${Math.round(py)}`;
          if (seen.has(key)) continue;
          seen.add(key);

          let filled = 0;
          let emptySx = 0;
          let emptySy = 0;
          for (const sx of [-1, 1]) {
            for (const sy of [-1, 1]) {
              if (inside(rects, px + sx * PROBE, py + sy * PROBE)) filled++;
              else { emptySx = sx; emptySy = sy; }
            }
          }
          if (filled !== 3) continue;

          // Largest radius for which both tangent points stay on the straight edges
          let R = opts.fillet;
          while (R > 5) {
            const tangentX = inside(rects, px + emptySx * R, py - emptySy * PROBE);
            const tangentY = inside(rects, px - emptySx * PROBE, py + emptySy * R);
            const hollow = !inside(rects, px + emptySx * R * 0.5, py + emptySy * R * 0.5);
            if (tangentX && tangentY && hollow) break;
            R -= 2;
          }
          if (R <= 5) continue;

          addCurbReturn(ctx, px, py, emptySx, emptySy, R);
        }
      }
    }
  }
}

export interface PaveStyle extends PaveOptions {
  fill: string | CanvasPattern;
  outline?: string;
  /** Visible width of the outline outside the surface. */
  outlineWidth?: number;
}

/**
 * Draws a merged paved group: outline first (so it is hidden wherever two rectangles overlap),
 * then the surface. Returns nothing; use addPavedUnionPath directly when you need a clip.
 */
export function drawPavedGroup(ctx: CanvasRenderingContext2D, rects: PaveRect[], style: PaveStyle) {
  if (rects.length === 0) return;
  if (style.outline && (style.outlineWidth ?? 0) > 0) {
    ctx.save();
    ctx.strokeStyle = style.outline;
    ctx.lineWidth = (style.outlineWidth as number) * 2;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    addPavedUnionPath(ctx, rects, style);
    ctx.stroke();
    ctx.restore();
  }
  ctx.fillStyle = style.fill;
  ctx.beginPath();
  addPavedUnionPath(ctx, rects, style);
  ctx.fill();
}
