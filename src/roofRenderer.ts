/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import { Building, GameWorld, Player } from './types';
import { performanceConfig } from './performanceConfig';
import { getCityApartments } from './propertySystem';
import { getCurrentSunShadowState, SunShadowState } from './shadowSystem';
import { getEffectiveWeatherWeights } from './weatherTransition';
import {
  BUILDING_3D_ELEVATION_GAIN,
  BUILDING_3D_PIVOT_DIST,
  Building3DProjection,
} from './building3d';
import { RoofMaterialId, fillRoofMaterialRect } from './buildingMaterials';

/**
 * High-Fidelity Volumetric 2.5D Roof Renderer:
 * - Procedural PBR micro-textures (bitumen ruberoid, PVC/TPO membrane, ballasted gravel,
 *   corrugated asbestos slate, standing seam steel, trapezoidal N-75 metal, clay tile, wood shake)
 * - True 2.5D extruded rooftop structures anchored to the building vanishing pivot (proj.vx, proj.vy)
 * - Hollow extruded parapets with inner/outer faces and galvanized expansion-joint coping rims
 * - Pitched gable roofs with raised ridges, sunlit/shaded slopes, end pediments, gutters, and extruded chimneys
 * - Multi-section elevator penthouses, brick vent shafts, insulated ductwork, spinning HVAC chillers,
 *   clerestory skylight monitors, stepped aviation smokestacks, tilted solar arrays, water towers, and radio masts
 */

const plaqueLabelCache = new WeakMap<Building, string | null>();

function hashCoord(x: number, y: number): number {
  let h = ((Math.round(x) * 374761393) ^ (Math.round(y) * 668265263)) >>> 0;
  h = ((h ^ (h >> 13)) * 1274126177) >>> 0;
  return (h ^ (h >> 16)) >>> 0;
}

export function roofNoise(x: number, y: number, seed: number = 0): number {
  let h =
    (Math.imul(Math.floor(x) ^ 0x27d4eb2d, 0x165667b1) ^
      Math.imul(Math.floor(y) ^ 0x85ebca6b, 0x9e3779b9) ^
      seed) |
    0;
  h = Math.imul(h ^ (h >>> 15), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 13), 0x846ca68b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function roofRelScale(proj: Building3DProjection | undefined, dz: number): number {
  if (!proj || dz === 0) return 1;
  const kTop = Math.min(
    0.245,
    Math.max(0, proj.k + (dz * BUILDING_3D_ELEVATION_GAIN) / BUILDING_3D_PIVOT_DIST)
  );
  return (1 + kTop) / proj.scale;
}

export function projX(proj: Building3DProjection | undefined, x: number, relScale: number): number {
  return proj && relScale !== 1 ? proj.vx + (x - proj.vx) * relScale : x;
}

export function projY(proj: Building3DProjection | undefined, y: number, relScale: number): number {
  return proj && relScale !== 1 ? proj.vy + (y - proj.vy) * relScale : y;
}

function drawQuad(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  x3: number,
  y3: number,
  fill: string,
  stroke?: string,
  lineWidth: number = 0.7
): void {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineTo(x3, y3);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

export interface ExtrudedBoxColors {
  top: string;
  north: string;
  south: string;
  west: string;
  east: string;
  stroke?: string;
}

export interface ExtrudedBoxResult {
  tx0: number;
  ty0: number;
  tx1: number;
  ty1: number;
  tw: number;
  th: number;
  sTop: number;
}

export function drawExtrudedRoofBox(
  ctx: CanvasRenderingContext2D,
  proj: Building3DProjection | undefined,
  x: number,
  y: number,
  w: number,
  h: number,
  z0: number,
  z1: number,
  colors: ExtrudedBoxColors
): ExtrudedBoxResult {
  const s0 = roofRelScale(proj, z0);
  const s1 = roofRelScale(proj, z1);

  const bx0 = projX(proj, x, s0);
  const by0 = projY(proj, y, s0);
  const bx1 = projX(proj, x + w, s0);
  const by1 = projY(proj, y + h, s0);

  const tx0 = projX(proj, x, s1);
  const ty0 = projY(proj, y, s1);
  const tx1 = projX(proj, x + w, s1);
  const ty1 = projY(proj, y + h, s1);

  const stroke = colors.stroke ?? 'rgba(15, 23, 42, 0.55)';

  if (z0 === 0) {
    ctx.fillStyle = 'rgba(2, 6, 23, 0.34)';
    ctx.fillRect(bx0 - 1.2, by0 - 1.2, bx1 - bx0 + 2.4, by1 - by0 + 2.4);
  }

  const vx = proj ? proj.vx : x + w * 0.5;
  const vy = proj ? proj.vy : y + h * 0.5;

  if (proj && s1 > s0 + 0.0005) {
    if (vy < y) {
      drawQuad(ctx, bx0, by0, bx1, by0, tx1, ty0, tx0, ty0, colors.north, stroke, 0.65);
    } else if (vy > y + h) {
      drawQuad(ctx, bx0, by1, bx1, by1, tx1, ty1, tx0, ty1, colors.south, stroke, 0.65);
    }
    if (vx < x) {
      drawQuad(ctx, bx0, by0, bx0, by1, tx0, ty1, tx0, ty0, colors.west, stroke, 0.65);
    } else if (vx > x + w) {
      drawQuad(ctx, bx1, by0, bx1, by1, tx1, ty1, tx1, ty0, colors.east, stroke, 0.65);
    }
  }

  drawQuad(ctx, tx0, ty0, tx1, ty0, tx1, ty1, tx0, ty1, colors.top, stroke, 0.75);

  return { tx0, ty0, tx1, ty1, tw: tx1 - tx0, th: ty1 - ty0, sTop: s1 };
}

export function drawExtrudedCylinderBand(
  ctx: CanvasRenderingContext2D,
  proj: Building3DProjection | undefined,
  cx: number,
  cy: number,
  r0: number,
  r1: number,
  z0: number,
  z1: number,
  sideColor: string,
  topColor: string,
  stroke: string = 'rgba(15, 23, 42, 0.6)'
): { tx: number; ty: number; tr: number } {
  const s0 = roofRelScale(proj, z0);
  const s1 = roofRelScale(proj, z1);

  const bx = projX(proj, cx, s0);
  const by = projY(proj, cy, s0);
  const br = r0 * s0;

  const tx = projX(proj, cx, s1);
  const ty = projY(proj, cy, s1);
  const tr = r1 * s1;

  const dx = tx - bx;
  const dy = ty - by;
  const dist = Math.hypot(dx, dy);

  if (dist > 0.25) {
    const ux = -dy / dist;
    const uy = dx / dist;
    ctx.beginPath();
    ctx.moveTo(bx + ux * br, by + uy * br);
    ctx.lineTo(tx + ux * tr, ty + uy * tr);
    ctx.lineTo(tx - ux * tr, ty - uy * tr);
    ctx.lineTo(bx - ux * br, by - uy * br);
    ctx.closePath();
    ctx.fillStyle = sideColor;
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 0.65;
    ctx.stroke();
  }

  ctx.beginPath();
  ctx.arc(bx, by, br, 0, Math.PI * 2);
  ctx.fillStyle = sideColor;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(tx, ty, tr, 0, Math.PI * 2);
  ctx.fillStyle = topColor;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 0.75;
  ctx.stroke();

  return { tx, ty, tr };
}

function sunSideShades(sun: SunShadowState): {
  north: number;
  south: number;
  west: number;
  east: number;
} {
  const sx = -sun.sunDirX;
  const sy = -sun.sunDirY;
  return {
    north: Math.max(-0.22, Math.min(0.22, -sy * 0.22)),
    south: Math.max(-0.22, Math.min(0.22, sy * 0.22)),
    west: Math.max(-0.22, Math.min(0.22, -sx * 0.22)),
    east: Math.max(-0.22, Math.min(0.22, sx * 0.22)),
  };
}

function shadeRgb(r: number, g: number, b: number, deltaFrac: number): string {
  const f = 1 + deltaFrac;
  const nr = Math.max(0, Math.min(255, Math.round(r * f)));
  const ng = Math.max(0, Math.min(255, Math.round(g * f)));
  const nb = Math.max(0, Math.min(255, Math.round(b * f)));
  return `rgb(${nr},${ng},${nb})`;
}

function boxColorsFromRgb(
  r: number,
  g: number,
  b: number,
  sun: SunShadowState,
  topLift: number = 0.08,
  stroke?: string
): ExtrudedBoxColors {
  const sh = sunSideShades(sun);
  return {
    top: shadeRgb(r, g, b, topLift),
    north: shadeRgb(r, g, b, sh.north - 0.14),
    south: shadeRgb(r, g, b, sh.south - 0.06),
    west: shadeRgb(r, g, b, sh.west - 0.11),
    east: shadeRgb(r, g, b, sh.east - 0.09),
    stroke,
  };
}

export class RoofRenderer {
  public static renderBuildingRoofs(
    ctx: CanvasRenderingContext2D,
    buildings: Building[],
    nightAlpha: number = 0,
    player?: Player,
    world?: GameWorld
  ): void {
    const now = Date.now();

    for (const bld of buildings) {
      const isPlayerInside =
        player &&
        ((player.isInsideBuilding && player.insideBuildingId === bld.id) ||
          (player.x >= bld.x - 4 &&
            player.x <= bld.x + bld.width + 4 &&
            player.y >= bld.y - 4 &&
            player.y <= bld.y + bld.height + 4));
      if (isPlayerInside) continue;

      if (bld.type === 'gas_station_canopy' || bld.type === 'gas_station_island' || bld.type === 'park_monument') {
        continue;
      }
      if (
        bld.type === 'garage_cooperative' ||
        bld.type === 'garage_box' ||
        bld.type === 'garage_workshop' ||
        bld.type === 'garage_gatehouse' ||
        bld.type === 'garage_substation' ||
        bld.type === 'garage_ramp' ||
        (bld.id && bld.id.startsWith('garage_gsk_'))
      ) {
        continue;
      }
      if (
        bld.type === 'railway_station' ||
        bld.type === 'railway_warehouse' ||
        bld.type === 'railway_crossing_post'
      ) {
        continue;
      }

      if (bld.type === 'suburban') {
        RoofRenderer.renderSuburbanGableRoof(ctx, bld, nightAlpha, now, world);
        continue;
      }

      if (bld.type === 'industrial') {
        RoofRenderer.renderIndustrialRoof(ctx, bld, nightAlpha, now, world);
        continue;
      }

      RoofRenderer.renderFlatBuildingRoof(ctx, bld, nightAlpha, now, world);
    }
  }

  public static renderExtrudedParapetFrame(
    ctx: CanvasRenderingContext2D,
    proj: Building3DProjection | undefined,
    bx: number,
    by: number,
    bw: number,
    bh: number,
    parapetW: number,
    parapetZ: number,
    sun: SunShadowState,
    baseRgb: [number, number, number],
    copingRgb: [number, number, number],
    stage: 'inner' | 'outer'
  ): void {
    const innerX = bx + parapetW;
    const innerY = by + parapetW;
    const innerW = bw - parapetW * 2;
    const innerH = bh - parapetW * 2;
    if (innerW <= 4 || innerH <= 4) return;

    const s0 = 1;
    const s1 = roofRelScale(proj, parapetZ);
    const vx = proj ? proj.vx : bx + bw * 0.5;
    const vy = proj ? proj.vy : by + bh * 0.5;
    const sh = sunSideShades(sun);

    const obx0 = projX(proj, bx, s0);
    const oby0 = projY(proj, by, s0);
    const obx1 = projX(proj, bx + bw, s0);
    const oby1 = projY(proj, by + bh, s0);

    const otx0 = projX(proj, bx, s1);
    const oty0 = projY(proj, by, s1);
    const otx1 = projX(proj, bx + bw, s1);
    const oty1 = projY(proj, by + bh, s1);

    const ibx0 = projX(proj, innerX, s0);
    const iby0 = projY(proj, innerY, s0);
    const ibx1 = projX(proj, innerX + innerW, s0);
    const iby1 = projY(proj, innerY + innerH, s0);

    const itx0 = projX(proj, innerX, s1);
    const ity0 = projY(proj, innerY, s1);
    const itx1 = projX(proj, innerX + innerW, s1);
    const ity1 = projY(proj, innerY + innerH, s1);

    if (stage === 'inner') {
      if (proj && s1 > s0 + 0.0005) {
        if (vy > innerY) {
          drawQuad(
            ctx,
            ibx0,
            iby0,
            ibx1,
            iby0,
            itx1,
            ity0,
            itx0,
            ity0,
            shadeRgb(baseRgb[0], baseRgb[1], baseRgb[2], sh.south - 0.12),
            'rgba(15, 23, 42, 0.4)',
            0.55
          );
        }
        if (vy < innerY + innerH) {
          drawQuad(
            ctx,
            ibx0,
            iby1,
            ibx1,
            iby1,
            itx1,
            ity1,
            itx0,
            ity1,
            shadeRgb(baseRgb[0], baseRgb[1], baseRgb[2], sh.north - 0.18),
            'rgba(15, 23, 42, 0.4)',
            0.55
          );
        }
        if (vx > innerX) {
          drawQuad(
            ctx,
            ibx0,
            iby0,
            ibx0,
            iby1,
            itx0,
            ity1,
            itx0,
            ity0,
            shadeRgb(baseRgb[0], baseRgb[1], baseRgb[2], sh.east - 0.14),
            'rgba(15, 23, 42, 0.4)',
            0.55
          );
        }
        if (vx < innerX + innerW) {
          drawQuad(
            ctx,
            ibx1,
            iby0,
            ibx1,
            iby1,
            itx1,
            ity1,
            itx1,
            ity0,
            shadeRgb(baseRgb[0], baseRgb[1], baseRgb[2], sh.west - 0.16),
            'rgba(15, 23, 42, 0.4)',
            0.55
          );
        }
      }
      return;
    }

    if (proj && s1 > s0 + 0.0005) {
      if (vy < by) {
        drawQuad(
          ctx,
          obx0,
          oby0,
          obx1,
          oby0,
          otx1,
          oty0,
          otx0,
          oty0,
          shadeRgb(baseRgb[0], baseRgb[1], baseRgb[2], sh.north - 0.1),
          'rgba(15, 23, 42, 0.5)',
          0.6
        );
      } else if (vy > by + bh) {
        drawQuad(
          ctx,
          obx0,
          oby1,
          obx1,
          oby1,
          otx1,
          oty1,
          otx0,
          oty1,
          shadeRgb(baseRgb[0], baseRgb[1], baseRgb[2], sh.south - 0.04),
          'rgba(15, 23, 42, 0.5)',
          0.6
        );
      }
      if (vx < bx) {
        drawQuad(
          ctx,
          obx0,
          oby0,
          obx0,
          oby1,
          otx0,
          oty1,
          otx0,
          oty0,
          shadeRgb(baseRgb[0], baseRgb[1], baseRgb[2], sh.west - 0.08),
          'rgba(15, 23, 42, 0.5)',
          0.6
        );
      } else if (vx > bx + bw) {
        drawQuad(
          ctx,
          obx1,
          oby0,
          obx1,
          oby1,
          otx1,
          oty1,
          otx1,
          oty0,
          shadeRgb(baseRgb[0], baseRgb[1], baseRgb[2], sh.east - 0.06),
          'rgba(15, 23, 42, 0.5)',
          0.6
        );
      }
    }

    ctx.beginPath();
    ctx.moveTo(otx0, oty0);
    ctx.lineTo(otx1, oty0);
    ctx.lineTo(otx1, oty1);
    ctx.lineTo(otx0, oty1);
    ctx.closePath();
    ctx.moveTo(itx0, ity0);
    ctx.lineTo(itx0, ity1);
    ctx.lineTo(itx1, ity1);
    ctx.lineTo(itx1, ity0);
    ctx.closePath();
    ctx.fillStyle = shadeRgb(copingRgb[0], copingRgb[1], copingRgb[2], 0.06);
    ctx.fill('evenodd');

    ctx.strokeStyle = 'rgba(15, 23, 42, 0.65)';
    ctx.lineWidth = 0.85;
    ctx.strokeRect(otx0, oty0, otx1 - otx0, oty1 - oty0);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 0.7;
    ctx.strokeRect(itx0, ity0, itx1 - itx0, ity1 - ity0);

    if (!performanceConfig.lowQualityRendering) {
      const jointStep = 26;
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      const topW = otx1 - otx0;
      const topH = oty1 - oty0;
      const padX = Math.max(1.5, itx0 - otx0);
      const padY = Math.max(1.5, ity0 - oty0);
      for (let jx = otx0 + 16; jx < otx0 + topW - 14; jx += jointStep) {
        ctx.moveTo(jx, oty0);
        ctx.lineTo(jx, oty0 + padY);
        ctx.moveTo(jx, oty1 - padY);
        ctx.lineTo(jx, oty1);
      }
      for (let jy = oty0 + 16; jy < oty0 + topH - 14; jy += jointStep) {
        ctx.moveTo(otx0, jy);
        ctx.lineTo(otx0 + padX, jy);
        ctx.moveTo(otx1 - padX, jy);
        ctx.lineTo(otx1, jy);
      }
      ctx.stroke();
    }
  }

  public static renderSuburbanGableRoof(
    ctx: CanvasRenderingContext2D,
    bld: Building,
    nightAlpha: number,
    now: number,
    world?: GameWorld,
    proj?: Building3DProjection
  ): void {
    const isAbandoned = bld.id ? bld.id.includes('abandoned') : false;
    const isBarn = bld.id ? bld.id.includes('barn') : false;
    const h = hashCoord(bld.x, bld.y);

    const eX = bld.x - 4;
    const eY = bld.y - 4;
    const eW = bld.width + 8;
    const eH = bld.height + 8;
    const isHorizontal = bld.width >= bld.height;
    const shortSide = Math.min(eW, eH);
    const ridgeZ = isBarn
      ? Math.min(20, Math.max(11, shortSide * 0.18))
      : Math.min(26, Math.max(14, shortSide * 0.24));

    const sun = getCurrentSunShadowState();
    const sRidge = roofRelScale(proj, ridgeZ);

    const matVariant = h % 5;
    const matId: RoofMaterialId = isAbandoned
      ? 'roof_wood_shingle'
      : isBarn
        ? 'roof_metal_corrugated'
        : matVariant === 0
          ? 'roof_metal_seam'
          : matVariant === 1
            ? 'roof_clay_tile'
            : 'roof_shifer';

    const cx = eX + eW * 0.5;
    const cy = eY + eH * 0.5;

    ctx.fillStyle = '#1c120b';
    ctx.fillRect(eX - 0.5, eY - 0.5, eW + 1, eH + 1);

    const r0x = isHorizontal ? projX(proj, eX + 2, sRidge) : projX(proj, cx, sRidge);
    const r0y = isHorizontal ? projY(proj, cy, sRidge) : projY(proj, eY + 2, sRidge);
    const r1x = isHorizontal ? projX(proj, eX + eW - 2, sRidge) : projX(proj, cx, sRidge);
    const r1y = isHorizontal ? projY(proj, cy, sRidge) : projY(proj, eY + eH - 2, sRidge);

    const slopeAngle = isHorizontal ? 0 : Math.PI * 0.5;

    const drawSlope = (
      ax: number,
      ay: number,
      bxp: number,
      byp: number,
      cxp: number,
      cyp: number,
      dxp: number,
      dyp: number,
      baseFill: string,
      solarDot: number
    ) => {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bxp, byp);
      ctx.lineTo(cxp, cyp);
      ctx.lineTo(dxp, dyp);
      ctx.closePath();
      ctx.clip();

      const minX = Math.min(ax, bxp, cxp, dxp);
      const minY = Math.min(ay, byp, cyp, dyp);
      const maxX = Math.max(ax, bxp, cxp, dxp);
      const maxY = Math.max(ay, byp, cyp, dyp);

      ctx.fillStyle = baseFill;
      ctx.fillRect(minX, minY, maxX - minX, maxY - minY);

      fillRoofMaterialRect(
        ctx,
        matId,
        minX,
        minY,
        maxX - minX,
        maxY - minY,
        isAbandoned ? 0.55 : 0.72,
        slopeAngle
      );

      if (solarDot > 0.08 && nightAlpha < 0.7) {
        ctx.fillStyle = `rgba(255, 248, 225, ${(Math.min(0.16, solarDot * 0.14) * (1 - nightAlpha)).toFixed(3)})`;
        ctx.fillRect(minX, minY, maxX - minX, maxY - minY);
      } else if (solarDot < -0.05) {
        ctx.fillStyle = `rgba(10, 16, 30, ${Math.min(0.32, -solarDot * 0.28).toFixed(3)})`;
        ctx.fillRect(minX, minY, maxX - minX, maxY - minY);
      }

      ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
    };

    const drawGablePediment = (
      ax: number,
      ay: number,
      bxp: number,
      byp: number,
      rxp: number,
      ryp: number,
      fill: string
    ) => {
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bxp, byp);
      ctx.lineTo(rxp, ryp);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = '#1e130c';
      ctx.lineWidth = 1.0;
      ctx.stroke();
    };

    const baseFill =
      matId === 'roof_wood_shingle'
        ? '#332316'
        : matId === 'roof_metal_corrugated'
          ? isBarn
            ? '#5c2d17'
            : '#3e4756'
          : matId === 'roof_metal_seam'
            ? bld.roofColor || '#384654'
            : matId === 'roof_clay_tile'
              ? '#7c2d1d'
              : isAbandoned
                ? '#364152'
                : '#4b586e';

    if (isHorizontal) {
      const northDot = -sun.sunDirY;
      const southDot = sun.sunDirY;

      const drawNorthFirst = (proj ? proj.vy : cy + 100) >= cy;
      if (drawNorthFirst) {
        drawSlope(eX, eY, eX + eW, eY, r1x, r1y, r0x, r0y, baseFill, northDot);
        drawSlope(eX, eY + eH, eX + eW, eY + eH, r1x, r1y, r0x, r0y, baseFill, southDot);
      } else {
        drawSlope(eX, eY + eH, eX + eW, eY + eH, r1x, r1y, r0x, r0y, baseFill, southDot);
        drawSlope(eX, eY, eX + eW, eY, r1x, r1y, r0x, r0y, baseFill, northDot);
      }

      if (!proj || proj.vx < eX + eW * 0.5) {
        drawGablePediment(eX, eY, eX, eY + eH, r0x, r0y, '#3c291b');
      }
      if (!proj || proj.vx > eX + eW * 0.5) {
        drawGablePediment(eX + eW, eY, eX + eW, eY + eH, r1x, r1y, '#2d1e13');
      }

      ctx.fillStyle = 'rgba(77, 124, 15, 0.42)';
      for (let mx = eX + 5; mx < eX + eW - 8; mx += 16) {
        const md = 1.8 + roofNoise(mx, eY, 11) * 3.2;
        ctx.fillRect(mx, eY + 0.5, 9, md);
      }

      ctx.fillStyle = '#64748b';
      ctx.fillRect(eX, eY - 1.4, eW, 1.8);
      ctx.fillRect(eX, eY + eH - 0.4, eW, 1.8);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(eX + 1, eY - 1.1, eW - 2, 0.7);
      ctx.fillRect(eX + 1, eY + eH - 0.1, eW - 2, 0.7);
    } else {
      const westDot = -sun.sunDirX;
      const eastDot = sun.sunDirX;

      const drawWestFirst = (proj ? proj.vx : cx + 100) >= cx;
      if (drawWestFirst) {
        drawSlope(eX, eY, eX, eY + eH, r1x, r1y, r0x, r0y, baseFill, westDot);
        drawSlope(eX + eW, eY, eX + eW, eY + eH, r1x, r1y, r0x, r0y, baseFill, eastDot);
      } else {
        drawSlope(eX + eW, eY, eX + eW, eY + eH, r1x, r1y, r0x, r0y, baseFill, eastDot);
        drawSlope(eX, eY, eX, eY + eH, r1x, r1y, r0x, r0y, baseFill, westDot);
      }

      if (!proj || proj.vy < eY + eH * 0.5) {
        drawGablePediment(eX, eY, eX + eW, eY, r0x, r0y, '#3c291b');
      }
      if (!proj || proj.vy > eY + eH * 0.5) {
        drawGablePediment(eX, eY + eH, eX + eW, eY + eH, r1x, r1y, '#2d1e13');
      }

      ctx.fillStyle = '#64748b';
      ctx.fillRect(eX - 1.4, eY, 1.8, eH);
      ctx.fillRect(eX + eW - 0.4, eY, 1.8, eH);
    }

    ctx.lineCap = 'round';
    ctx.strokeStyle = '#0f0a07';
    ctx.lineWidth = 5.4;
    ctx.beginPath();
    ctx.moveTo(r0x, r0y);
    ctx.lineTo(r1x, r1y);
    ctx.stroke();

    ctx.strokeStyle = matId === 'roof_clay_tile' ? '#9a3412' : '#475569';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(r0x, r0y);
    ctx.lineTo(r1x, r1y);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(r0x, r0y - 0.7);
    ctx.lineTo(r1x, r1y - 0.7);
    ctx.stroke();
    ctx.lineCap = 'butt';

    if (isAbandoned) {
      const holeX = isHorizontal ? r0x + (r1x - r0x) * 0.25 : eX + eW * 0.24;
      const holeY = isHorizontal ? eY + eH * 0.24 : r0y + (r1y - r0y) * 0.25;
      const holeW = Math.min(eW * 0.42, 48);
      const holeH = Math.min(eH * 0.42, 30);

      ctx.fillStyle = '#09090b';
      ctx.beginPath();
      ctx.roundRect(holeX, holeY, holeW, holeH, 4);
      ctx.fill();

      ctx.strokeStyle = '#3e2717';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(holeX + 3, holeY);
      ctx.lineTo(holeX + holeW - 4, holeY + holeH);
      ctx.moveTo(holeX + 8, holeY);
      ctx.lineTo(holeX + holeW - 8, holeY + holeH - 2);
      ctx.moveTo(holeX, holeY + holeH * 0.4);
      ctx.lineTo(holeX + holeW, holeY + holeH * 0.6);
      ctx.stroke();

      ctx.fillStyle = '#4d7c0f';
      ctx.beginPath();
      ctx.arc(holeX + 2, holeY + 3, 3.2, 0, Math.PI * 2);
      ctx.arc(holeX + holeW - 2, holeY + 4, 3.6, 0, Math.PI * 2);
      ctx.fill();
    } else if (!isBarn) {
      const chimW = 7;
      const chimH = 7;
      const chimZ = 15;
      const midFootX = bld.x + bld.width * 0.5;
      const midFootY = bld.y + bld.height * 0.5;
      const chimX = isHorizontal
        ? bld.x + bld.width * (0.28 + ((h & 7) / 7) * 0.44) - chimW * 0.5
        : midFootX - chimW * 0.5 + ((h >> 3) & 1 ? -5 : 5);
      const chimY = isHorizontal
        ? midFootY - chimH * 0.5 + ((h >> 3) & 1 ? -5 : 5)
        : bld.y + bld.height * (0.28 + ((h & 7) / 7) * 0.44) - chimH * 0.5;

      const baseSlopeZ = ridgeZ * 0.62;
      drawExtrudedRoofBox(
        ctx,
        proj,
        chimX - 1.5,
        chimY - 1.5,
        chimW + 3,
        chimH + 3,
        baseSlopeZ,
        baseSlopeZ + 1.5,
        boxColorsFromRgb(100, 116, 139, sun, 0.1)
      );
      const chimTop = drawExtrudedRoofBox(
        ctx,
        proj,
        chimX,
        chimY,
        chimW,
        chimH,
        baseSlopeZ + 1.5,
        chimZ,
        boxColorsFromRgb(142, 42, 34, sun, 0.06, '#45120d')
      );
      drawExtrudedRoofBox(
        ctx,
        proj,
        chimX - 0.8,
        chimY - 0.8,
        chimW + 1.6,
        chimH + 1.6,
        chimZ,
        chimZ + 2,
        boxColorsFromRgb(120, 36, 28, sun, 0.05)
      );
      drawExtrudedRoofBox(
        ctx,
        proj,
        chimX - 1.2,
        chimY - 1.2,
        chimW + 2.4,
        chimH + 2.4,
        chimZ + 2.8,
        chimZ + 4.4,
        boxColorsFromRgb(42, 52, 68, sun, 0.15)
      );

      ctx.fillStyle = '#09090b';
      ctx.fillRect(
        chimTop.tx0 + 1.5,
        chimTop.ty0 + 1.5,
        Math.max(2, chimTop.tw - 3),
        Math.max(2, chimTop.th - 3)
      );

      if (bld.id === 'bld_village_izba_1' || bld.id === 'bld_village_izba_3') {
        const smokeTime = now / 1500;
        const scx = chimTop.tx0 + chimTop.tw * 0.5;
        const scy = chimTop.ty0 + chimTop.th * 0.5;
        for (let p = 0; p < 4; p++) {
          const pTime = (smokeTime + p * 1.25) % 5.0;
          const progress = pTime / 5.0;
          const driftX = scx + progress * 32 + Math.sin(smokeTime + p * 1.5) * 4;
          const driftY = scy - progress * 30;
          const size = 3.0 + progress * 8.5;
          const alpha = (1 - progress) * 0.25 * Math.max(0.15, 1 - nightAlpha * 0.75);

          ctx.fillStyle = `rgba(203, 213, 225, ${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(driftX, driftY, size, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    if (world) {
      const wwRoof = getEffectiveWeatherWeights(world);
      if (wwRoof.snowCover > 0.04) {
        RoofRenderer.renderRoofSnowOverlay(ctx, eX, eY, eW, eH, wwRoof.snowCover, true, bld, proj, ridgeZ);
      }
    }
  }

  public static renderIndustrialRoof(
    ctx: CanvasRenderingContext2D,
    bld: Building,
    nightAlpha: number,
    now: number,
    world?: GameWorld,
    proj?: Building3DProjection
  ): void {
    const rx = bld.x;
    const ry = bld.y;
    const rw = bld.width;
    const rh = bld.height;
    const sun = getCurrentSunShadowState();
    const h = hashCoord(bld.x, bld.y);

    ctx.fillStyle = bld.roofColor || '#2d3748';
    ctx.fillRect(rx, ry, rw, rh);
    const isHorizontalProfile = rw >= rh;
    fillRoofMaterialRect(
      ctx,
      'roof_metal_corrugated',
      rx,
      ry,
      rw,
      rh,
      0.72,
      isHorizontalProfile ? 0 : Math.PI * 0.5
    );

    if (!performanceConfig.lowQualityRendering && isHorizontalProfile) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.65)';
      ctx.beginPath();
      for (let py = ry + 14; py < ry + rh - 8; py += 28) {
        ctx.rect(rx + 6, py, rw - 12, 1.1);
      }
      ctx.fill();
    }

    ctx.fillStyle = 'rgba(120, 53, 15, 0.22)';
    for (let ox = rx + 12; ox < rx + rw - 20; ox += 38) {
      const streakW = 6 + roofNoise(ox, ry, 5) * 8;
      ctx.fillRect(ox, ry + 3, streakW, Math.min(rh * 0.4, 28));
    }

    const parapetW = Math.min(6, Math.max(3.5, Math.min(rw, rh) * 0.04));
    const innerX = rx + parapetW;
    const innerY = ry + parapetW;
    const innerW = rw - parapetW * 2;
    const innerH = rh - parapetW * 2;
    const parapetZ = 5.5;

    if (innerW > 12 && innerH > 12) {
      RoofRenderer.renderExtrudedParapetFrame(
        ctx,
        proj,
        rx,
        ry,
        rw,
        rh,
        parapetW,
        parapetZ,
        sun,
        [45, 55, 72],
        [75, 85, 99],
        'inner'
      );

      const longSide = isHorizontalProfile ? innerW : innerH;
      const shortSide = isHorizontalProfile ? innerH : innerW;
      const numBays = Math.max(2, Math.min(5, Math.floor(longSide / 52)));
      for (let b = 0; b < numBays; b++) {
        const bayFrac = (b + 0.5) / numBays;
        const monW = isHorizontalProfile
          ? Math.min(28, (longSide / numBays) * 0.55)
          : Math.min(innerW - 16, shortSide * 0.68);
        const monH = isHorizontalProfile
          ? Math.min(innerH - 16, shortSide * 0.68)
          : Math.min(28, (longSide / numBays) * 0.55);
        const monX = isHorizontalProfile
          ? innerX + longSide * bayFrac - monW * 0.5
          : innerX + (innerW - monW) * 0.5;
        const monY = isHorizontalProfile
          ? innerY + (innerH - monH) * 0.5
          : innerY + longSide * bayFrac - monH * 0.5;

        drawExtrudedRoofBox(
          ctx,
          proj,
          monX,
          monY,
          monW,
          monH,
          0,
          8,
          boxColorsFromRgb(51, 65, 85, sun, 0.08)
        );
        const glassTop = drawExtrudedRoofBox(
          ctx,
          proj,
          monX + 1.5,
          monY + 1.5,
          Math.max(4, monW - 3),
          Math.max(4, monH - 3),
          8,
          14,
          boxColorsFromRgb(14, 116, 144, sun, 0.16, '#38bdf8')
        );

        ctx.strokeStyle = 'rgba(248, 250, 252, 0.42)';
        ctx.lineWidth = 0.85;
        ctx.beginPath();
        if (isHorizontalProfile) {
          for (let mx = glassTop.tx0 + 7; mx < glassTop.tx1 - 3; mx += 7) {
            ctx.moveTo(mx, glassTop.ty0);
            ctx.lineTo(mx, glassTop.ty1);
          }
        } else {
          for (let my = glassTop.ty0 + 7; my < glassTop.ty1 - 3; my += 7) {
            ctx.moveTo(glassTop.tx0, my);
            ctx.lineTo(glassTop.tx1, my);
          }
        }
        ctx.stroke();

        const louverW = isHorizontalProfile ? monW * 0.72 : Math.max(3, monW * 0.22);
        const louverH = isHorizontalProfile ? Math.max(3, monH * 0.22) : monH * 0.72;
        drawExtrudedRoofBox(
          ctx,
          proj,
          monX + (monW - louverW) * 0.5,
          monY + (monH - louverH) * 0.5,
          louverW,
          louverH,
          14,
          16.5,
          boxColorsFromRgb(30, 41, 59, sun, 0.12)
        );
      }

      const isHeavyStack =
        Boolean(
          bld.id &&
            (bld.id.includes('mfg') ||
              bld.id.includes('hub') ||
              bld.id.includes('9_0') ||
              bld.id.includes('8_3') ||
              bld.id.includes('factory'))
        ) || (rw >= 95 && rh >= 65);

      if (isHeavyStack) {
        const stackX = innerX + innerW * ((h & 1) ? 0.82 : 0.18);
        const stackY = innerY + innerH * ((h & 2) ? 0.78 : 0.22);
        const stackR = 7.5;
        const stackZ = 56;

        drawExtrudedCylinderBand(ctx, proj, stackX, stackY, stackR * 1.15, stackR * 0.95, 0, 18, '#5c1818', '#7f1d1d');
        drawExtrudedCylinderBand(ctx, proj, stackX, stackY, stackR * 0.95, stackR * 0.78, 18, 38, '#7f1d1d', '#991b1b');
        drawExtrudedCylinderBand(ctx, proj, stackX, stackY, stackR * 0.78, stackR * 0.7, 38, 47, '#cbd5e1', '#f8fafc');
        const crown = drawExtrudedCylinderBand(
          ctx,
          proj,
          stackX,
          stackY,
          stackR * 0.7,
          stackR * 0.64,
          47,
          stackZ,
          '#b91c1c',
          '#ef4444'
        );

        ctx.fillStyle = '#09090b';
        ctx.beginPath();
        ctx.arc(crown.tx, crown.ty, Math.max(1.8, crown.tr * 0.62), 0, Math.PI * 2);
        ctx.fill();

        const smokeTime = now / 1400;
        for (let p = 0; p < 5; p++) {
          const pTime = (smokeTime + p * 1.1) % 5.5;
          const progress = pTime / 5.5;
          const driftX = crown.tx + progress * 42 + Math.sin(smokeTime + p) * 5;
          const driftY = crown.ty - progress * 32;
          const size = 4.0 + progress * 11;
          const alpha = (1 - progress) * 0.28 * Math.max(0.18, 1 - nightAlpha * 0.72);

          ctx.fillStyle = `rgba(203, 213, 225, ${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(driftX, driftY, size, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      RoofRenderer.renderExtrudedParapetFrame(
        ctx,
        proj,
        rx,
        ry,
        rw,
        rh,
        parapetW,
        parapetZ,
        sun,
        [45, 55, 72],
        [75, 85, 99],
        'outer'
      );
    }

    if (bld.name && rw > 90) {
      const signW = Math.min(210, rw - 28);
      const signH = 14;
      const signX = rx + (rw - signW) / 2;
      const signY = ry + 6;
      const st = drawExtrudedRoofBox(
        ctx,
        proj,
        signX,
        signY,
        signW,
        signH,
        parapetZ,
        parapetZ + 4,
        boxColorsFromRgb(15, 23, 42, sun, 0.04, '#eab308')
      );

      ctx.fillStyle = '#fef08a';
      ctx.font = 'bold 8px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(bld.name.toUpperCase(), st.tx0 + st.tw * 0.5, st.ty0 + st.th * 0.5);
    }

    if (world) {
      const wwInd = getEffectiveWeatherWeights(world);
      if (wwInd.snowCover > 0.04) {
        RoofRenderer.renderRoofSnowOverlay(ctx, rx, ry, rw, rh, wwInd.snowCover, false, bld, proj, 0);
      }
    }
  }

  public static renderFlatBuildingRoof(
    ctx: CanvasRenderingContext2D,
    bld: Building,
    nightAlpha: number,
    now: number,
    world?: GameWorld,
    proj?: Building3DProjection
  ): void {
    const isCommercial =
      bld.shopBrand !== undefined ||
      [
        'commercial',
        'shop',
        'shopping_mall',
        'car_dealership',
        'supermarket_store',
        'pharmacy_store',
        'electronics_store',
        'sports_store',
        'fast_food_restaurant',
        'pizzeria_restaurant',
      ].includes(bld.type);

    const isModernHighrise = bld.type === 'modern_residential' || bld.type === 'business_center';
    const isInstitutional =
      bld.type === 'hospital' ||
      bld.type === 'police_station' ||
      bld.type === 'fire_station' ||
      bld.type === 'school_kindergarten' ||
      bld.type === 'office' ||
      bld.type === 'real_estate_agency';

    const bx = bld.x;
    const by = bld.y;
    const bw = bld.width;
    const bh = bld.height;
    const sun = getCurrentSunShadowState();

    const parapetW = Math.min(8, Math.max(4, Math.min(bw, bh) * 0.055));
    const parapetZ = isModernHighrise ? 7.5 : 6.5;

    const rx = bx + parapetW;
    const ry = by + parapetW;
    const rw = bw - parapetW * 2;
    const rh = bh - parapetW * 2;

    if (rw <= 8 || rh <= 8) return;

    const roofMat: RoofMaterialId =
      isCommercial || isModernHighrise
        ? 'roof_pvc'
        : isInstitutional
          ? 'roof_gravel'
          : 'roof_bitumen';

    ctx.fillStyle = bld.roofColor || (isCommercial || isModernHighrise ? '#262c37' : '#181c24');
    ctx.fillRect(rx, ry, rw, rh);
    fillRoofMaterialRect(ctx, roofMat, rx, ry, rw, rh, 0.78);

    if (roofMat === 'roof_pvc') {
      RoofRenderer.renderPvcMembraneWalkways(ctx, rx, ry, rw, rh);
    } else {
      RoofRenderer.renderBitumenRollDetails(ctx, rx, ry, rw, rh);
    }

    if (sun.shadowOpacity > 0.01) {
      ctx.fillStyle = `rgba(8, 12, 22, ${(sun.shadowOpacity * 0.7).toFixed(3)})`;
      const pOffX = sun.castX * 2.5;
      const pOffY = sun.castY * 2.5;
      if (pOffY > 0) {
        ctx.fillRect(rx, ry, rw, Math.min(rh, pOffY));
      } else if (pOffY < 0) {
        const sh = Math.min(rh, -pOffY);
        ctx.fillRect(rx, ry + rh - sh, rw, sh);
      }
      if (pOffX > 0) {
        ctx.fillRect(rx, ry, Math.min(rw, pOffX), rh);
      } else if (pOffX < 0) {
        const sw = Math.min(rw, -pOffX);
        ctx.fillRect(rx + rw - sw, ry, sw, rh);
      }
    }

    RoofRenderer.renderRooftopWeathering(ctx, rx, ry, rw, rh, bld, world);
    if (world) {
      const wwFlat = getEffectiveWeatherWeights(world);
      if (wwFlat.snowCover > 0.04) {
        RoofRenderer.renderRoofSnowOverlay(ctx, rx, ry, rw, rh, wwFlat.snowCover, false, bld, proj, parapetZ);
      }
    }

    const parapetBaseRgb: [number, number, number] = isCommercial
      ? [51, 65, 85]
      : isModernHighrise
        ? [58, 69, 86]
        : [44, 53, 68];
    const copingRgb: [number, number, number] = isCommercial
      ? [94, 108, 126]
      : isModernHighrise
        ? [100, 116, 139]
        : [74, 85, 104];

    RoofRenderer.renderExtrudedParapetFrame(
      ctx,
      proj,
      bx,
      by,
      bw,
      bh,
      parapetW,
      parapetZ,
      sun,
      parapetBaseRgb,
      copingRgb,
      'inner'
    );

    if (isCommercial || isInstitutional || isModernHighrise) {
      RoofRenderer.renderCommercialRooftopEquipment(ctx, rx, ry, rw, rh, bld, now, sun, proj);
    } else {
      RoofRenderer.renderResidentialPenthousesAndVents(ctx, rx, ry, rw, rh, bld, sun, proj);
    }

    RoofRenderer.renderBuildingRoofDetails(ctx, bld, now, sun, proj);

    RoofRenderer.renderExtrudedParapetFrame(
      ctx,
      proj,
      bx,
      by,
      bw,
      bh,
      parapetW,
      parapetZ,
      sun,
      parapetBaseRgb,
      copingRgb,
      'outer'
    );

    RoofRenderer.renderBrandSignage(ctx, bld, now, sun, proj, parapetZ);
    RoofRenderer.renderAddressPlaque(ctx, bld, proj, parapetZ);
  }

  private static renderBitumenRollDetails(
    ctx: CanvasRenderingContext2D,
    rx: number,
    ry: number,
    rw: number,
    rh: number
  ): void {
    const isHorizontal = rw >= rh;
    const rollWidth = 14;
    ctx.strokeStyle = 'rgba(7, 9, 13, 0.55)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    if (isHorizontal) {
      for (let y = ry + rollWidth; y < ry + rh - 2; y += rollWidth) {
        ctx.moveTo(rx, y);
        ctx.lineTo(rx + rw, y);
      }
    } else {
      for (let x = rx + rollWidth; x < rx + rw - 2; x += rollWidth) {
        ctx.moveTo(x, ry);
        ctx.lineTo(x, ry + rh);
      }
    }
    ctx.stroke();

    const numDrains = Math.max(1, Math.min(4, Math.floor((rw * rh) / 3800)));
    const drainSpacingX = rw / (numDrains + 1);
    for (let d = 1; d <= numDrains; d++) {
      const dx = rx + drainSpacingX * d;
      const dy = ry + rh * 0.5 + (roofNoise(dx, ry, 41) - 0.5) * (rh * 0.4);

      ctx.fillStyle = 'rgba(10, 12, 18, 0.5)';
      ctx.beginPath();
      ctx.arc(dx, dy, 6.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(dx, dy, 3.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 0.9;
      ctx.stroke();

      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.moveTo(dx - 2.3, dy);
      ctx.lineTo(dx + 2.3, dy);
      ctx.moveTo(dx, dy - 2.3);
      ctx.lineTo(dx, dy + 2.3);
      ctx.stroke();
    }
  }

  private static renderPvcMembraneWalkways(
    ctx: CanvasRenderingContext2D,
    rx: number,
    ry: number,
    rw: number,
    rh: number
  ): void {
    if (rw > 45 && rh > 35) {
      const walkW = 9;
      const walkX = rx + rw * 0.28;
      const walkY = ry + 7;
      const walkH = rh - 14;

      ctx.fillStyle = '#3b4250';
      ctx.fillRect(walkX, walkY, walkW, walkH);
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(walkX, walkY, walkW, walkH);

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      for (let wy = walkY + 3; wy < walkY + walkH; wy += 4) {
        ctx.moveTo(walkX + 1, wy);
        ctx.lineTo(walkX + walkW - 1, wy);
      }
      ctx.stroke();
    }
  }

  private static renderRooftopWeathering(
    ctx: CanvasRenderingContext2D,
    rx: number,
    ry: number,
    rw: number,
    rh: number,
    bld: Building,
    world?: GameWorld
  ): void {
    const ww = world ? getEffectiveWeatherWeights(world) : null;
    const wetness = ww ? Math.max(ww.surfaceWetness, ww.rain * 0.9) : 0;
    const freezeProg = ww ? ww.iceFreezeProgress : 0;
    const snowCover = ww ? ww.snowCover : 0;

    const seed = Math.abs(bld.x * 19 + bld.y * 37);
    const numPuddles = 1 + (seed % 3);

    for (let p = 0; p < numPuddles; p++) {
      const px = rx + rw * (0.2 + 0.3 * p) + (roofNoise(rx + p * 30, ry, 13) - 0.5) * (rw * 0.2);
      const py = ry + rh * (0.25 + 0.25 * p) + (roofNoise(rx, ry + p * 30, 23) - 0.5) * (rh * 0.2);
      const prx = 8 + roofNoise(px, py, 51) * 12;
      const pry = 5 + roofNoise(px, py, 61) * 7;

      if (px - prx < rx || px + prx > rx + rw || py - pry < ry || py + pry > ry + rh) continue;

      ctx.fillStyle = `rgba(12, 16, 22, ${(0.12 + wetness * 0.28).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(px, py, prx + 2, pry + 1.5, 0.15, 0, Math.PI * 2);
      ctx.fill();

      if (wetness > 0.12 && snowCover < 0.65) {
        const wAlpha = Math.min(1.0, (wetness - 0.1) / 0.55);
        const scale = 0.55 + 0.45 * wAlpha;
        ctx.fillStyle =
          freezeProg > 0.45
            ? `rgba(203, 226, 248, ${(0.52 * wAlpha).toFixed(3)})`
            : `rgba(15, 30, 48, ${(0.62 * wAlpha).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(px, py, prx * scale, pry * scale, 0.15, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = `rgba(255, 255, 255, ${(0.2 * wAlpha).toFixed(3)})`;
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(px - prx * 0.45 * scale, py - pry * 0.28 * scale);
        ctx.lineTo(px + prx * 0.38 * scale, py - pry * 0.28 * scale);
        ctx.stroke();
      }
    }
  }

  private static renderRoofSnowOverlay(
    ctx: CanvasRenderingContext2D,
    rx: number,
    ry: number,
    rw: number,
    rh: number,
    snowCover: number,
    isGable: boolean,
    bld: Building,
    proj?: Building3DProjection,
    ridgeOrParapetZ: number = 0
  ): void {
    const roofSnow = Math.min(0.92, Math.pow(Math.min(1, snowCover * 1.18), 0.82) * 0.9);
    if (roofSnow <= 0.02) return;

    ctx.save();
    ctx.fillStyle = `rgba(238, 244, 252, ${roofSnow.toFixed(3)})`;
    ctx.fillRect(rx, ry, rw, rh);

    const driftThick = Math.min(12, Math.max(3, Math.min(rw, rh) * 0.14)) * Math.min(1, snowCover * 1.2);
    ctx.fillStyle = `rgba(248, 251, 255, ${(roofSnow * 0.65).toFixed(3)})`;
    ctx.fillRect(rx, ry, rw, driftThick);
    ctx.fillRect(rx, ry, driftThick, rh);

    if (isGable) {
      const isHoriz = rw >= rh;
      const sR = roofRelScale(proj, ridgeOrParapetZ);
      const cx = rx + rw * 0.5;
      const cy = ry + rh * 0.5;
      ctx.fillStyle = `rgba(186, 204, 224, ${(roofSnow * 0.26).toFixed(3)})`;
      if (isHoriz) {
        ctx.fillRect(rx, cy, rw, rh * 0.5);
      } else {
        ctx.fillRect(cx, ry, rw * 0.5, rh);
      }
      ctx.strokeStyle = `rgba(255, 255, 255, ${(roofSnow * 0.78).toFixed(3)})`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      if (isHoriz) {
        ctx.moveTo(projX(proj, rx + 2, sR), projY(proj, cy, sR));
        ctx.lineTo(projX(proj, rx + rw - 2, sR), projY(proj, cy, sR));
      } else {
        ctx.moveTo(projX(proj, cx, sR), projY(proj, ry + 2, sR));
        ctx.lineTo(projX(proj, cx, sR), projY(proj, ry + rh - 2, sR));
      }
      ctx.stroke();
    } else if (snowCover < 0.75) {
      const seed = Math.abs(bld.x * 13 + bld.y * 29);
      const meltAlpha = Math.max(0, (0.75 - snowCover) * 0.45);
      ctx.fillStyle = `rgba(30, 38, 52, ${meltAlpha.toFixed(3)})`;
      for (let i = 0; i < 2; i++) {
        const mx = rx + rw * (0.25 + 0.45 * i) + (roofNoise(rx + i * 17, ry, seed) - 0.5) * rw * 0.12;
        const my = ry + rh * (0.35 + 0.25 * (i & 1));
        const mr = Math.min(rw, rh) * (0.1 + roofNoise(mx, my, 7) * 0.08);
        if (mr > 3) {
          ctx.beginPath();
          ctx.ellipse(mx, my, mr, mr * 0.72, 0.3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  private static renderResidentialPenthousesAndVents(
    ctx: CanvasRenderingContext2D,
    rx: number,
    ry: number,
    rw: number,
    rh: number,
    bld: Building,
    sun: SunShadowState,
    proj?: Building3DProjection
  ): void {
    const h = hashCoord(bld.x, bld.y);
    const isHorizontal = bld.width >= bld.height;
    const longSide = isHorizontal ? rw : rh;
    const shortSide = isHorizontal ? rh : rw;

    const hatchX = rx + 6;
    const hatchY = ry + 6;
    if (rw > 26 && rh > 26) {
      const ht = drawExtrudedRoofBox(
        ctx,
        proj,
        hatchX,
        hatchY,
        8,
        8,
        0,
        4,
        boxColorsFromRgb(71, 85, 105, sun, 0.1)
      );
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(ht.tx0 + 1, ht.ty0 + 1, Math.max(2, ht.tw - 2), Math.max(2, ht.th - 2));
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(ht.tx0 + ht.tw * 0.5 - 1, ht.ty1 - 2, 2, 1.4);
    }

    const numSections = Math.max(1, Math.min(4, Math.floor(longSide / 85)));
    for (let s = 0; s < numSections; s++) {
      const frac = (s + 0.5) / numSections;
      const phW = isHorizontal ? Math.min(26, (longSide / numSections) * 0.38) : Math.min(22, shortSide * 0.42);
      const phH = isHorizontal ? Math.min(22, shortSide * 0.42) : Math.min(26, (longSide / numSections) * 0.38);
      const phX = isHorizontal
        ? rx + longSide * frac - phW * 0.5
        : rx + (rw - phW) * (((h + s) & 1) ? 0.32 : 0.68);
      const phY = isHorizontal
        ? ry + (rh - phH) * (((h + s) & 1) ? 0.32 : 0.68)
        : ry + longSide * frac - phH * 0.5;
      const phZ = 18;

      if (phW < 8 || phH < 8) continue;

      drawExtrudedRoofBox(
        ctx,
        proj,
        phX,
        phY,
        phW,
        phH,
        0,
        phZ - 2,
        boxColorsFromRgb(74, 85, 102, sun, 0.04)
      );

      const cap = drawExtrudedRoofBox(
        ctx,
        proj,
        phX - 1.2,
        phY - 1.2,
        phW + 2.4,
        phH + 2.4,
        phZ - 2,
        phZ,
        boxColorsFromRgb(38, 46, 58, sun, 0.14)
      );

      ctx.fillStyle = '#181c24';
      ctx.fillRect(cap.tx0 + 2, cap.ty0 + 2, Math.max(2, cap.tw - 4), Math.max(2, cap.th - 4));
      ctx.strokeStyle = 'rgba(203, 213, 225, 0.28)';
      ctx.lineWidth = 0.7;
      ctx.strokeRect(cap.tx0 + 2, cap.ty0 + 2, Math.max(2, cap.tw - 4), Math.max(2, cap.th - 4));

      drawExtrudedRoofBox(
        ctx,
        proj,
        phX + phW * 0.3,
        phY + phH * 0.3,
        Math.max(4, phW * 0.4),
        Math.max(4, phH * 0.4),
        phZ,
        phZ + 3,
        boxColorsFromRgb(100, 116, 139, sun, 0.12)
      );

      const ventW = 6;
      const ventH = 6;
      const ventX = isHorizontal ? phX + phW + 8 : phX + (phW - ventW) * 0.5;
      const ventY = isHorizontal ? phY + (phH - ventH) * 0.5 : phY + phH + 8;
      if (ventX + ventW < rx + rw - 2 && ventY + ventH < ry + rh - 2) {
        drawExtrudedRoofBox(
          ctx,
          proj,
          ventX,
          ventY,
          ventW,
          ventH,
          0,
          9.5,
          boxColorsFromRgb(139, 45, 36, sun, 0.05, '#4c1610')
        );
        drawExtrudedRoofBox(
          ctx,
          proj,
          ventX - 1.2,
          ventY - 1.2,
          ventW + 2.4,
          ventH + 2.4,
          10.5,
          12.2,
          boxColorsFromRgb(148, 163, 184, sun, 0.15)
        );
      }
    }
  }

  private static renderCommercialRooftopEquipment(
    ctx: CanvasRenderingContext2D,
    rx: number,
    ry: number,
    rw: number,
    rh: number,
    bld: Building,
    now: number,
    sun: SunShadowState,
    proj?: Building3DProjection
  ): void {
    const h = hashCoord(bld.x, bld.y);

    const mechW = Math.min(44, rw * 0.36);
    const mechH = Math.min(36, rh * 0.36);
    const mechX = rx + (rw - mechW) * 0.5;
    const mechY = ry + (rh - mechH) * 0.5;
    const mechZ =
      bld.type === 'commercial' || bld.type === 'office' || bld.type === 'business_center' ? 24 : 15;

    if (mechW > 10 && mechH > 10) {
      drawExtrudedRoofBox(
        ctx,
        proj,
        mechX,
        mechY,
        mechW,
        mechH,
        0,
        mechZ - 2,
        boxColorsFromRgb(64, 76, 94, sun, 0.06)
      );
      const deck = drawExtrudedRoofBox(
        ctx,
        proj,
        mechX - 1,
        mechY - 1,
        mechW + 2,
        mechH + 2,
        mechZ - 2,
        mechZ,
        boxColorsFromRgb(42, 52, 68, sun, 0.12)
      );

      ctx.fillStyle = '#0f172a';
      ctx.fillRect(deck.tx0 + 3, deck.ty0 + 3, Math.max(4, deck.tw - 6), 3);

      const fanRadius = Math.min(deck.tw * 0.2, deck.th * 0.32, 5.8);
      if (fanRadius >= 2.2) {
        const fan1X = deck.tx0 + deck.tw * 0.32;
        const fan2X = deck.tx0 + deck.tw * 0.68;
        const fanY = deck.ty0 + deck.th * 0.58;

        [fan1X, fan2X].forEach((fx, idx) => {
          ctx.fillStyle = '#090d16';
          ctx.beginPath();
          ctx.arc(fx, fanY, fanRadius, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = 'rgba(148, 163, 184, 0.75)';
          ctx.lineWidth = 0.7;
          ctx.stroke();

          ctx.strokeStyle = '#cbd5e1';
          ctx.lineWidth = 0.85;
          ctx.beginPath();
          const baseAng = now * 0.008 + idx * (Math.PI / 4);
          for (let b = 0; b < 4; b++) {
            const ang = baseAng + b * (Math.PI / 2);
            ctx.moveTo(fx - Math.cos(ang) * (fanRadius - 1), fanY - Math.sin(ang) * (fanRadius - 1));
            ctx.lineTo(fx + Math.cos(ang) * (fanRadius - 1), fanY + Math.sin(ang) * (fanRadius - 1));
          }
          ctx.stroke();
        });
      }
    }

    const hvacCount = mechZ > 20 ? 3 : 2;
    for (let i = 0; i < hvacCount; i++) {
      const hx = rx + 8 + ((i * 29 + (h & 15)) % Math.max(10, Math.floor(rw - 22)));
      const hy = ry + 8 + (((i * 43 + (h >> 4)) & 31) % Math.max(10, Math.floor(rh - 22)));
      if (hx + 12 > mechX - 3 && hx < mechX + mechW + 3 && hy + 10 > mechY - 3 && hy < mechY + mechH + 3) {
        continue;
      }

      if (!performanceConfig.lowQualityRendering) {
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(hx + 5.5, hy + 4.5);
        ctx.lineTo(mechX + mechW * 0.5, hy + 4.5);
        ctx.lineTo(mechX + mechW * 0.5, mechY + mechH * 0.5);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(226, 232, 240, 0.35)';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }

      const hBox = drawExtrudedRoofBox(
        ctx,
        proj,
        hx,
        hy,
        11,
        9,
        0,
        11,
        boxColorsFromRgb(78, 92, 112, sun, 0.14)
      );
      const fr = Math.min(hBox.tw, hBox.th) * 0.32;
      const fcx = hBox.tx0 + hBox.tw * 0.5;
      const fcy = hBox.ty0 + hBox.th * 0.5;
      ctx.fillStyle = '#090d16';
      ctx.beginPath();
      ctx.arc(fcx, fcy, fr, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 0.7;
      const ang = now * 0.007 + i;
      ctx.beginPath();
      ctx.moveTo(fcx - Math.cos(ang) * fr, fcy - Math.sin(ang) * fr);
      ctx.lineTo(fcx + Math.cos(ang) * fr, fcy + Math.sin(ang) * fr);
      ctx.moveTo(fcx - Math.sin(ang) * fr, fcy + Math.cos(ang) * fr);
      ctx.lineTo(fcx + Math.sin(ang) * fr, fcy - Math.cos(ang) * fr);
      ctx.stroke();
    }

    const isRetailOrMall = bld.shopBrand !== undefined || bld.type === 'shopping_mall' || bld.type === 'commercial';
    if (isRetailOrMall) {
      const skylightW = Math.min(26, (rw - mechW) * 0.5 - 12);
      if (skylightW > 12 && rh > 28) {
        const sY = ry + 8;
        const sH = rh - 16;
        [rx + 8, rx + rw - skylightW - 8].forEach((sx) => {
          const sky = drawExtrudedRoofBox(
            ctx,
            proj,
            sx,
            sY,
            skylightW,
            sH,
            0,
            6.5,
            boxColorsFromRgb(14, 116, 144, sun, 0.2, '#38bdf8')
          );
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.38)';
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          for (let my = sky.ty0 + 8; my < sky.ty1 - 2; my += 8) {
            ctx.moveTo(sky.tx0, my);
            ctx.lineTo(sky.tx1, my);
          }
          ctx.stroke();
        });
      }
    }
  }

  private static renderBuildingRoofDetails(
    ctx: CanvasRenderingContext2D,
    bld: Building,
    now: number,
    sun: SunShadowState,
    proj?: Building3DProjection
  ): void {
    if (performanceConfig.lowQualityRendering || !bld.roofDetails) return;

    for (const d of bld.roofDetails) {
      const dx = bld.x + bld.width * d.rx;
      const dy = bld.y + bld.height * d.ry;

      if (d.type === 'ac') {
        const acTop = drawExtrudedRoofBox(
          ctx,
          proj,
          dx,
          dy,
          d.rw,
          d.rh,
          0,
          12,
          boxColorsFromRgb(71, 85, 105, sun, 0.14)
        );
        const numFans = d.rw > d.rh ? 2 : 1;
        for (let f = 0; f < numFans; f++) {
          const fx = acTop.tx0 + acTop.tw / (numFans * 2) + f * (acTop.tw / numFans);
          const fy = acTop.ty0 + acTop.th * 0.5;
          const fr = Math.min(acTop.tw, acTop.th) * 0.34;

          ctx.fillStyle = '#090d16';
          ctx.beginPath();
          ctx.arc(fx, fy, fr, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.8)';
          ctx.lineWidth = 0.6;
          ctx.stroke();

          ctx.strokeStyle = '#cbd5e1';
          ctx.lineWidth = 0.85;
          ctx.beginPath();
          const angleOffset = now * 0.007 + f * (Math.PI / 4);
          for (let b = 0; b < 4; b++) {
            const bAngle = angleOffset + b * (Math.PI / 2);
            ctx.moveTo(fx - Math.cos(bAngle) * fr, fy - Math.sin(bAngle) * fr);
            ctx.lineTo(fx + Math.cos(bAngle) * fr, fy + Math.sin(bAngle) * fr);
          }
          ctx.stroke();
        }
      } else if (d.type === 'helipad') {
        const radius = d.rw * 0.5;
        const cx = dx + radius;
        const cy = dy + d.rh * 0.5;

        const padTop = drawExtrudedCylinderBand(
          ctx,
          proj,
          cx,
          cy,
          radius,
          radius,
          0,
          3.2,
          '#0f172a',
          '#1e293b',
          '#475569'
        );

        ctx.strokeStyle = '#eab308';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(padTop.tx, padTop.ty, Math.max(4, padTop.tr - 1.5), 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(248, 250, 252, 0.32)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padTop.tx - padTop.tr * 0.85, padTop.ty);
        ctx.lineTo(padTop.tx + padTop.tr * 0.85, padTop.ty);
        ctx.moveTo(padTop.tx, padTop.ty - padTop.tr * 0.85);
        ctx.lineTo(padTop.tx, padTop.ty + padTop.tr * 0.85);
        ctx.stroke();

        ctx.fillStyle = '#eab308';
        ctx.font = 'bold 22px "Courier New", Courier, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('H', padTop.tx, padTop.ty);

        const beaconLit = now % 1000 > 500;
        if (beaconLit) {
          ctx.fillStyle = '#ef4444';
          const br = padTop.tr * 0.92;
          ctx.beginPath();
          ctx.arc(padTop.tx - br * 0.7, padTop.ty - br * 0.7, 2.6, 0, Math.PI * 2);
          ctx.arc(padTop.tx + br * 0.7, padTop.ty - br * 0.7, 2.6, 0, Math.PI * 2);
          ctx.arc(padTop.tx - br * 0.7, padTop.ty + br * 0.7, 2.6, 0, Math.PI * 2);
          ctx.arc(padTop.tx + br * 0.7, padTop.ty + br * 0.7, 2.6, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (d.type === 'pool') {
        const rim = drawExtrudedRoofBox(
          ctx,
          proj,
          dx,
          dy,
          d.rw,
          d.rh,
          0,
          3.2,
          boxColorsFromRgb(224, 242, 254, sun, 0.08, '#94a3b8')
        );
        ctx.fillStyle = '#0284c7';
        ctx.fillRect(rim.tx0 + 2, rim.ty0 + 2, Math.max(2, rim.tw - 4), Math.max(2, rim.th - 4));
        ctx.strokeStyle = 'rgba(224, 242, 254, 0.35)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(rim.tx0 + 4, rim.ty0 + rim.th * 0.35);
        ctx.lineTo(rim.tx1 - 5, rim.ty0 + rim.th * 0.35);
        ctx.moveTo(rim.tx0 + 6, rim.ty0 + rim.th * 0.65);
        ctx.lineTo(rim.tx1 - 4, rim.ty0 + rim.th * 0.65);
        ctx.stroke();
      } else if (d.type === 'solar') {
        drawExtrudedRoofBox(
          ctx,
          proj,
          dx + 2,
          dy + 2,
          Math.max(2, d.rw - 4),
          Math.max(2, d.rh - 4),
          0,
          2.5,
          boxColorsFromRgb(100, 116, 139, sun, 0.06)
        );
        const solTop = drawExtrudedRoofBox(
          ctx,
          proj,
          dx,
          dy,
          d.rw,
          d.rh,
          2.5,
          6.5,
          boxColorsFromRgb(30, 58, 138, sun, 0.16, '#60a5fa')
        );
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
        ctx.lineWidth = 0.5;
        ctx.beginPath();
        for (let sx = solTop.tx0 + 4; sx < solTop.tx1; sx += 4) {
          ctx.moveTo(sx, solTop.ty0);
          ctx.lineTo(sx, solTop.ty1);
        }
        for (let sy = solTop.ty0 + 4; sy < solTop.ty1; sy += 4) {
          ctx.moveTo(solTop.tx0, sy);
          ctx.lineTo(solTop.tx1, sy);
        }
        ctx.stroke();
      } else if (d.type === 'skylight') {
        const sky = drawExtrudedRoofBox(
          ctx,
          proj,
          dx,
          dy,
          d.rw,
          d.rh,
          0,
          9,
          boxColorsFromRgb(14, 116, 144, sun, 0.2, '#38bdf8')
        );
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(sky.tx0, sky.ty1);
        ctx.lineTo(sky.tx1, sky.ty0);
        ctx.stroke();
      } else if (d.type === 'antenna') {
        if (bld.type === 'residential') {
          const rad = Math.max(5, d.rw * 0.5);
          const cx = dx + rad;
          const cy = dy + rad;

          drawExtrudedRoofBox(
            ctx,
            proj,
            cx - rad * 0.72,
            cy - rad * 0.72,
            rad * 1.44,
            rad * 1.44,
            0,
            11,
            boxColorsFromRgb(71, 85, 105, sun, 0.05)
          );
          drawExtrudedCylinderBand(ctx, proj, cx, cy, rad, rad, 11, 24, '#92400e', '#b45309', '#451a03');
          drawExtrudedCylinderBand(
            ctx,
            proj,
            cx,
            cy,
            rad * 1.06,
            rad * 0.22,
            24,
            31,
            '#b45309',
            '#d97706',
            '#0f172a'
          );
        } else {
          const mx0 = dx;
          const my0 = dy;
          const sTop = roofRelScale(proj, 38);
          const mx1 = projX(proj, dx, sTop);
          const my1 = projY(proj, dy, sTop);

          drawExtrudedRoofBox(ctx, proj, dx - 3, dy - 3, 6, 6, 0, 2, boxColorsFromRgb(71, 85, 105, sun, 0.1));

          ctx.strokeStyle = 'rgba(148, 163, 184, 0.42)';
          ctx.lineWidth = 0.7;
          ctx.beginPath();
          ctx.moveTo(dx - 8, dy - 6);
          ctx.lineTo(mx1, my1);
          ctx.moveTo(dx + 8, dy - 6);
          ctx.lineTo(mx1, my1);
          ctx.moveTo(dx, dy + 9);
          ctx.lineTo(mx1, my1);
          ctx.stroke();

          ctx.strokeStyle = '#cbd5e1';
          ctx.lineWidth = 2.0;
          ctx.beginPath();
          ctx.moveTo(mx0, my0);
          ctx.lineTo(mx1, my1);
          ctx.stroke();

          const sMid = roofRelScale(proj, 26);
          const dmx = projX(proj, dx, sMid);
          const dmy = projY(proj, dy, sMid);
          ctx.strokeStyle = '#94a3b8';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(dmx - 5, dmy);
          ctx.lineTo(dmx + 5, dmy);
          ctx.stroke();

          if (now % 800 > 400) {
            ctx.fillStyle = '#ef4444';
            ctx.beginPath();
            ctx.arc(mx1, my1, 2.4, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }
  }

  private static renderBrandSignage(
    ctx: CanvasRenderingContext2D,
    bld: Building,
    now: number,
    sun: SunShadowState,
    proj?: Building3DProjection,
    parapetZ: number = 6.5
  ): void {
    if (!bld.shopBrand && bld.type !== 'car_dealership') return;

    const signCx = bld.x + bld.width / 2;
    const signCy = bld.y + Math.min(30, bld.height * 0.35);

    const drawBoxSign = (w: number, h: number, rgb: [number, number, number], border: string) => {
      return drawExtrudedRoofBox(
        ctx,
        proj,
        signCx - w * 0.5,
        signCy - h * 0.5,
        w,
        h,
        parapetZ,
        parapetZ + 4,
        boxColorsFromRgb(rgb[0], rgb[1], rgb[2], sun, 0.04, border)
      );
    };

    if (bld.shopBrand === 'pharmacy_36_6') {
      const s = drawBoxSign(Math.min(140, bld.width - 20), 16, [6, 95, 70], '#10b981');
      const cp = now % 600 > 300;
      ctx.fillStyle = cp ? '#34d399' : '#10b981';
      ctx.fillRect(s.tx0 + 6, s.ty0 + s.th * 0.5 - 5, 3, 10);
      ctx.fillRect(s.tx0 + 2.5, s.ty0 + s.th * 0.5 - 1.5, 10, 3);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 8px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('АПТЕКА ПАНАЦЕЯ', s.tx0 + s.tw * 0.5 + 4, s.ty0 + s.th * 0.5);
    } else if (bld.shopBrand === 'pyaterochka') {
      const s = drawBoxSign(Math.min(150, bld.width - 20), 16, [220, 38, 38], '#facc15');
      const cy = s.ty0 + s.th * 0.5;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(s.tx0 + 10, cy, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#dc2626';
      ctx.font = 'bold 7px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Р', s.tx0 + 10, cy + 0.5);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 8px sans-serif';
      ctx.fillText('РЕГУЛЯР', s.tx0 + s.tw * 0.5 + 6, cy);
    } else if (bld.shopBrand === 'cofix_bakery') {
      const s = drawBoxSign(Math.min(140, bld.width - 20), 16, [24, 24, 27], '#ea580c');
      ctx.fillStyle = '#ea580c';
      ctx.font = 'bold 8px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('УРБАН & БЕЙКЕРИ', s.tx0 + s.tw * 0.5, s.ty0 + s.th * 0.5);
    } else if (bld.shopBrand === 'bean_bistro') {
      const s = drawBoxSign(Math.min(140, bld.width - 20), 16, [41, 17, 4], '#f59e0b');
      ctx.fillStyle = '#f59e0b';
      ctx.font = 'bold 8px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('BEAN & BISTRO', s.tx0 + s.tw * 0.5, s.ty0 + s.th * 0.5);
    } else if (bld.type === 'car_dealership') {
      const s = drawBoxSign(Math.min(220, bld.width - 20), 18, [9, 9, 11], '#38bdf8');
      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 8.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('ПРЕМИУМ АВТО • АВТОСАЛОН', s.tx0 + s.tw * 0.5, s.ty0 + s.th * 0.5);
    } else if (bld.shopBrand === 'pitstop_service') {
      const s = drawBoxSign(Math.min(150, bld.width - 20), 16, [15, 23, 42], '#0284c7');
      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 8px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('PIT-STOP SERVICE', s.tx0 + s.tw * 0.5, s.ty0 + s.th * 0.5);
    } else if (bld.shopBrand === 'splav_gear') {
      const s = drawBoxSign(Math.min(140, bld.width - 20), 16, [30, 41, 59], '#84cc16');
      ctx.fillStyle = '#84cc16';
      ctx.font = 'bold 8px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('СПЛАВ ТУРИЗМ', s.tx0 + s.tw * 0.5, s.ty0 + s.th * 0.5);
    }
  }

  private static renderAddressPlaque(
    ctx: CanvasRenderingContext2D,
    bld: Building,
    proj?: Building3DProjection,
    parapetZ: number = 6.5
  ): void {
    if (!['panel_apartment', 'brick_residential', 'modern_residential', 'suburban'].includes(bld.type)) {
      return;
    }

    let label = plaqueLabelCache.get(bld);
    if (label === undefined) {
      const apartments = getCityApartments();
      const apt = apartments.find((a) => a.buildingId === bld.id);
      if (!apt) {
        plaqueLabelCache.set(bld, null);
        return;
      }
      const parts = apt.address.split(',');
      const cleanAddr = (parts[0] || '').replace('ул. ', '').replace('пр. ', '').trim();
      const houseNum = (parts[1] || '').replace(' д. ', '').replace('д. ', '').trim();
      label = `${cleanAddr}, ${houseNum}`;
      plaqueLabelCache.set(bld, label);
    }
    if (!label) return;

    ctx.save();
    const s = roofRelScale(proj, parapetZ + 0.5);
    const plaqueW = 76;
    const plaqueH = 16;
    const px = projX(proj, bld.x + bld.width * 0.5 - plaqueW * 0.5, s);
    const py = projY(proj, bld.y + bld.height - 24, s);

    if (performanceConfig.enableShadows) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
      ctx.fillRect(px + 2, py + 2, plaqueW, plaqueH);
    }

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(px, py, plaqueW, plaqueH);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.strokeRect(px, py, plaqueW, plaqueH);

    ctx.fillStyle = '#facc15';
    ctx.font = 'bold 8.5px "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, px + plaqueW / 2, py + plaqueH / 2);
    ctx.restore();
  }
}
