/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import { renderPropCemeteryArch, renderPropCemeteryMazar, renderPropCemeterySign, renderPropGraveBlock } from './cemeteryRenderer';
import { StreetProp, RailwaySignal } from './types';
import { RailwaySignalingSystem } from './railwaySignalingSystem';
import {
  getBulbSpectralColor,
  getCameraBaseAngle,
  getCameraCurrentAngle,
  getPropEffectiveAngle,
  hasPoleCamera
} from './cameraPoleSystem';

/**
 * High-fidelity vector rendering for all street props (intact & broken states).
 * Every prop has detailed textures, physical materials, and realistic damage states.
 */

// --- WORLD SCALE NORMALIZATION FOR PROPS (matched to 0.74x adult human & vehicle scale) ---
export function getPropRenderScale(type: string): { sx: number; sy: number } {
  switch (type) {
    case 'bench': return { sx: 0.84, sy: 0.74 };
    case 'dumpster': return { sx: 0.72, sy: 0.72 };
    case 'flowerbed': return { sx: 0.80, sy: 0.76 };
    case 'bollard': return { sx: 0.72, sy: 0.72 };
    case 'cone': return { sx: 0.70, sy: 0.70 };
    case 'trash_can': return { sx: 0.68, sy: 0.68 };
    case 'hydrant': return { sx: 0.70, sy: 0.70 };
    case 'tire_flowerbed': return { sx: 0.72, sy: 0.72 };
    case 'playground_swing': return { sx: 0.90, sy: 0.90 };
    case 'sandbox': return { sx: 0.88, sy: 0.88 };
    case 'bus_stop': return { sx: 0.88, sy: 0.86 };
    case 'kiosk': return { sx: 0.84, sy: 0.84 };
    case 'mailbox': return { sx: 0.72, sy: 0.72 };
    case 'garage_sofa': return { sx: 0.92, sy: 0.82 };
    case 'garage_workbench': return { sx: 0.84, sy: 0.76 };
    case 'pallet_stack': return { sx: 0.74, sy: 0.70 };
    case 'cable_spool': return { sx: 0.80, sy: 0.80 };
    case 'industrial_tires': return { sx: 0.86, sy: 0.86 };
    case 'industrial_sign':
    case 'village_sign': return { sx: 0.80, sy: 0.80 };
    case 'woodpile': return { sx: 0.85, sy: 0.85 };
    case 'water_standpipe': return { sx: 0.78, sy: 0.78 };
    case 'pipeline_valve': return { sx: 0.88, sy: 0.88 };
    default: return { sx: 1.0, sy: 1.0 };
  }
}

// --- STATIONARY FOUNDATIONS (ОСТАЮТСЯ НА МЕСТЕ ПРИ СДВИГЕ ИЛИ ОТРЫВЕ ПРОПА) ---
export function renderStreetPropFoundation(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  const { sx, sy } = getPropRenderScale(prop.type as string);
  ctx.save();
  if (sx !== 1 || sy !== 1) ctx.scale(sx, sy);
  switch (prop.type as string) {
    case 'bench': {
      // Concrete foundation pad always stays embedded in the ground at (originX, originY)
      ctx.fillStyle = prop.isBroken ? '#475569' : '#64748b';
      ctx.fillRect(-13, -8, 26, 16);
      ctx.strokeStyle = prop.isBroken ? '#334155' : '#94a3b8';
      ctx.lineWidth = 1.1;
      ctx.strokeRect(-13, -8, 26, 16);

      // Expansion joint cut in concrete pad
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(0, -8);
      ctx.lineTo(0, 8);
      ctx.stroke();

      if (prop.isBroken) {
        // Sheared anchor bolt studs left in concrete slab
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(-9.5, -5, 1.3, 1.3);
        ctx.fillRect(-9.5, 4, 1.3, 1.3);
        ctx.fillRect(8.2, -5, 1.3, 1.3);
        ctx.fillRect(8.2, 4, 1.3, 1.3);
      }
      break;
    }
    case 'dumpster': {
      // Concrete Waste Platform (Площадка ТБО) stays fixed in the ground while wheeled container rolls
      ctx.fillStyle = '#475569';
      ctx.fillRect(-18, -13, 36, 26);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-18, -13, 36, 26);

      // Yellow safety boundary curb border
      ctx.strokeStyle = '#eab308';
      ctx.lineWidth = 1;
      ctx.strokeRect(-17, -12, 34, 24);
      break;
    }
    case 'trash_can': {
      // Bolted ground base flange stays fixed in pavement
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(0, 0, 5.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(-3.5, -0.6, 1.2, 1.2);
      ctx.fillRect(2.3, -0.6, 1.2, 1.2);
      ctx.fillRect(-0.6, 2.8, 1.2, 1.2);
      break;
    }
    case 'mailbox': {
      // Bolted steel base flange pedestal stays in pavement
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-3.2, -1.5, 6.4, 3);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(-2.4, -0.6, 1.0, 1.0);
      ctx.fillRect(1.4, -0.6, 1.0, 1.0);
      break;
    }
    case 'hydrant': {
      // 8-bolt octagonal underground water main flange stays at (originX, originY)
      ctx.fillStyle = '#7f1d1d';
      ctx.beginPath();
      ctx.arc(0, 0, 5.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#cbd5e1';
      for (let b = 0; b < 8; b++) {
        const bAngle = (b * Math.PI) / 4;
        ctx.fillRect(Math.cos(bAngle) * 4.4 - 0.5, Math.sin(bAngle) * 4.4 - 0.5, 1, 1);
      }

      if (prop.isBroken) {
        // Exposed open water main pipe bore
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
        ctx.fill();

        // High-pressure foaming water geyser plume erupts from the underground pipe while timer is active
        if ((prop.waterFountainTimer ?? 0) > 0) {
          const now = performance.now() * 0.005;
          const pulse1 = Math.sin(now * 3) * 2;
          const pulse2 = Math.cos(now * 4) * 2;

          ctx.fillStyle = 'rgba(186, 230, 253, 0.45)';
          ctx.beginPath();
          ctx.arc(0, 0, 12 + pulse1, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = 'rgba(56, 189, 248, 0.75)';
          ctx.beginPath();
          ctx.arc(0, 0, 7 + pulse2, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(0, 0, 4 + pulse1 * 0.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    }
  }
  ctx.restore();
}

// --- 1. BENCH (СКАМЕЙКА) ---
export function renderPropBench(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  const dmg = prop.isBroken ? 1.0 : (prop.damageLevel ?? 0);

  // Ambient ground shadow under bench body
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.fillRect(-10, -4, 20, 9);

  // Cast iron side frames & ornate armrests
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-10, -6, 3, 12);
  ctx.fillRect(7, -6, 3, 12);

  // Armrest curved scroll highlights
  ctx.fillStyle = '#334155';
  ctx.fillRect(-9.5, -5.5, 1, 10);
  ctx.fillRect(7.5, -5.5, 1, 10);

  // Central anti-sag support brace
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(-1, -5.5, 2, 11);

  // Polished teak hardwood slats with progressive distortion when damaged
  const slatColors = ['#78350f', '#92400e', '#b45309', '#d97706'];
  const slatYs = [-5, -2, 1, 4];
  for (let s = 0; s < 4; s++) {
    const sy = slatYs[s];
    const skew = dmg > 0.15 ? ((s % 2 === 0 ? 1 : -1) * dmg * 0.14) : 0;
    ctx.save();
    if (skew !== 0) ctx.rotate(skew);

    ctx.fillStyle = slatColors[s];
    ctx.fillRect(-8, sy, 16, 2.2);

    ctx.fillStyle = 'rgba(254, 243, 199, 0.2)';
    ctx.fillRect(-7, sy + 0.4, 14, 0.5);

    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.fillRect(-8, sy + 1.8, 16, 0.4);

    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(-8.5, sy + 0.6, 1, 1);
    ctx.fillRect(-0.5, sy + 0.6, 1, 1);
    ctx.fillRect(7.5, sy + 0.6, 1, 1);
    ctx.restore();
  }
}

// --- 2. DUMPSTER (МУСОРНЫЙ КОНТЕЙНЕР ТБО 1100L НА КОЛЁСАХ) ---
export function renderPropDumpster(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  const dmg = prop.isBroken ? 0.85 : (prop.damageLevel ?? 0);
  const dentX = Math.max(-10, Math.min(10, prop.dentLocalX ?? 0));
  const dentY = Math.max(-7, Math.min(7, prop.dentLocalY ?? 0));

  // Contact shadow under the wheeled bin
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.fillRect(-13.5, -8.5, 28, 19);

  // 4 Caster Wheels with rubber tires & brake locks
  const wheelCoords = [
    [-14, -10],
    [11, -10],
    [-14, 7],
    [11, 7],
  ];
  for (const [wx, wy] of wheelCoords) {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(wx, wy, 3, 3);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(wx + 0.8, wy + 0.8, 1.4, 1.4);
  }

  // Main Container Body (Galvanized / Municipal Emerald Green)
  ctx.fillStyle = '#15803d';
  ctx.fillRect(-13, -9, 26, 18);
  ctx.strokeStyle = '#166534';
  ctx.lineWidth = 1;
  ctx.strokeRect(-13, -9, 26, 18);

  // Vertical corrugated stiffening ribs (6 deep metal channels)
  for (let rib = -10; rib <= 10; rib += 4) {
    ctx.fillStyle = '#166534';
    ctx.fillRect(rib, -9, 1.2, 18);
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(rib + 1.2, -9, 0.6, 18);
  }

  // Side Lifting Trunnions (Studs for garbage truck hydraulic arms)
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(-14.5, -3, 1.8, 6);
  ctx.fillRect(12.7, -3, 1.8, 6);
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(-14.8, -1, 1.2, 2);
  ctx.fillRect(13.6, -1, 1.2, 2);

  // Split Molded Plastic Lids (Top and Bottom hinged, skewing slightly when dented)
  ctx.save();
  if (dmg > 0.2) {
    ctx.rotate(dmg * 0.08);
  }
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(-12, -8, 24, 7.5);
  ctx.fillRect(-12, 0.5, 24, 7.5);

  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(-10, -4.2); ctx.lineTo(10, -4.2);
  ctx.moveTo(-10, 4.2); ctx.lineTo(10, 4.2);
  ctx.stroke();

  ctx.fillStyle = '#64748b';
  ctx.fillRect(-4, -6.5, 8, 1.5);
  ctx.fillRect(-4, 2, 8, 1.5);
  ctx.restore();

  // Localized impact dent & paint scrape when hit by a vehicle
  if (dmg > 0.08) {
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(dentX - 4 * dmg, dentY - 3 * dmg);
    ctx.lineTo(dentX + 3 * dmg, dentY + 4 * dmg);
    ctx.stroke();

    ctx.fillStyle = 'rgba(203, 213, 225, 0.45)';
    ctx.fillRect(dentX - 2, dentY - 1, 4 * dmg, 1.5);
  }

  // Yellow Warning Hazard Triangle Decal
  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.moveTo(0, -2);
  ctx.lineTo(-2.5, 2);
  ctx.lineTo(2.5, 2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#000000';
  ctx.fillRect(-0.4, -0.5, 0.8, 1.4);
  ctx.fillRect(-0.4, 1.2, 0.8, 0.6);
}

// --- 3. FLOWERBED (ГОРОДСКАЯ БЕТОННАЯ КЛУМБА) ---
export function renderPropFlowerbed(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  const dmg = prop.isBroken ? 1.0 : (prop.damageLevel ?? 0);

  // Shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
  ctx.fillRect(-13, -9, 26, 18);

  // Dressed granite curb border with mitered 45-degree corner joints
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(-12, -8, 24, 16);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1;
  ctx.strokeRect(-12, -8, 24, 16);

  // Corner miters & inner curb bevel
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(-12, -8); ctx.lineTo(-10, -6);
  ctx.moveTo(12, -8); ctx.lineTo(10, -6);
  ctx.moveTo(-12, 8); ctx.lineTo(-10, 6);
  ctx.moveTo(12, 8); ctx.lineTo(10, 6);
  ctx.stroke();

  // Dark rich damp compost loam soil
  ctx.fillStyle = '#271c19';
  ctx.fillRect(-10, -6, 20, 12);

  // Soil texture flecks
  ctx.fillStyle = '#3e2723';
  ctx.fillRect(-8, -4, 2, 2);
  ctx.fillRect(4, 2, 2, 2);
  ctx.fillRect(-2, 3, 2, 2);

  // Multi-layered lush green foliage
  ctx.fillStyle = '#15803d';
  ctx.beginPath();
  ctx.arc(-5, -2, 4.5, 0, Math.PI * 2);
  ctx.arc(5, -2, 4.5, 0, Math.PI * 2);
  ctx.arc(0, 2, 5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#22c55e';
  ctx.beginPath();
  ctx.arc(-2, -1, 3.5, 0, Math.PI * 2);
  ctx.arc(3, 1, 3.5, 0, Math.PI * 2);
  ctx.fill();

  // Colorful perennial flower blossoms (deterministic positions — zero frame jitter)
  const blossomColors = ['#ef4444', '#f59e0b', '#ec4899', '#a855f7', '#ffffff', '#e11d48'];
  const blossomOffsets = [
    [-6, -3], [-2, -4], [3, -3], [6, -2],
    [-5, 2], [-1, 3], [4, 2], [1, -1]
  ];
  for (let i = 0; i < blossomOffsets.length; i++) {
    const [bx, by] = blossomOffsets[i];
    ctx.fillStyle = blossomColors[i % blossomColors.length];
    ctx.beginPath();
    ctx.arc(bx, by, 1.8 * (1 - dmg * 0.25), 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(bx, by, 0.6, 0, Math.PI * 2);
    ctx.fill();
  }

  // Curb fracture cracks & spilled soil near impact point when damaged
  if (dmg > 0.1) {
    const dx = Math.max(-10, Math.min(10, prop.dentLocalX ?? 0));
    const dy = Math.max(-6, Math.min(6, prop.dentLocalY ?? 5));
    ctx.fillStyle = '#271c19';
    ctx.beginPath();
    ctx.ellipse(dx, dy, 4 + dmg * 4, 2.5 + dmg * 2.5, 0.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(dx - 4, dy - 2);
    ctx.lineTo(dx + 3, dy + 3);
    ctx.stroke();
  }
}

// --- 4. BOLLARD (СТОЛБИК ОГРАЖДЕНИЯ) ---
export function renderPropBollard(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  if (prop.isBroken) {
    // Sheared base collar stays anchored in ground
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(0, 0, 3.5, 0, Math.PI * 2);
    ctx.fill();

    // Fallen scratched post lying along impact direction
    ctx.save();
    ctx.rotate(prop.breakAngle ?? prop.tiltAngle ?? 0);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.fillRect(1, -1.5, 14, 4);
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, -2, 14, 4);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(4, -2, 2.5, 4);
    ctx.fillStyle = '#eab308';
    ctx.fillRect(8, -2, 2.5, 4);
    ctx.restore();
    return;
  }

  const tilt = prop.tiltAmount ?? 0;
  const tiltDir = prop.tiltAngle ?? 0;
  const tipX = Math.cos(tiltDir) * tilt * 5.5;
  const tipY = Math.sin(tiltDir) * tilt * 5.5;

  // Drop shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
  ctx.beginPath();
  ctx.arc(2 + tipX * 0.5, 2 + tipY * 0.5, 4, 0, Math.PI * 2);
  ctx.fill();

  // Heavy stepped base flange at (0,0)
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.arc(0, 0, 3.8, 0, Math.PI * 2);
  ctx.fill();

  if (tilt > 0.05) {
    // Leaning bollard shaft when plastically bent
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 5.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();
  }

  // Cylindrical post top (shifted by tilt)
  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.arc(tipX, tipY, 2.8, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(tipX, tipY, 2.0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#eab308';
  ctx.beginPath();
  ctx.arc(tipX, tipY, 1.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(tipX, tipY, 0.9, 0, Math.PI * 2);
  ctx.fill();
}

// --- 5. TRAFFIC CONE (ДОРОЖНЫЙ КОНУС) ---
export function renderPropCone(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  const dmg = prop.isBroken ? 1.0 : (prop.damageLevel ?? 0);
  if (dmg > 0.65) {
    // Tipped over rubber cone
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.ellipse(2, 1.5, 6.5, 3, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-3.5, -3.5, 3, 7);
    ctx.fillStyle = '#ea580c';
    ctx.beginPath();
    ctx.moveTo(-1, -3);
    ctx.lineTo(7, -0.8);
    ctx.lineTo(7, 0.8);
    ctx.lineTo(-1, 3);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(1.5, -2.1, 2.2, 4.2);
    return;
  }

  // Upright State:
  ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
  ctx.beginPath();
  ctx.arc(2, 2, 4.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#1e293b';
  ctx.fillRect(-4, -4, 8, 8);
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 0.8;
  ctx.strokeRect(-4, -4, 8, 8);

  ctx.fillStyle = '#ea580c';
  ctx.beginPath();
  ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(0, 0, 2.3, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#f97316';
  ctx.beginPath();
  ctx.arc(0, 0, 1.6, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(0, 0, 1.1, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#9a3412';
  ctx.beginPath();
  ctx.arc(0, 0, 0.6, 0, Math.PI * 2);
  ctx.fill();
}

// --- 6. TRASH CAN (УЛИЧНАЯ УРНА) ---
export function renderPropTrashCan(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  if (prop.isBroken) {
    // Toppled cylindrical steel can lying at its current position (prop.x, prop.y)
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(-5, -2.5, 12, 6);

    ctx.fillStyle = '#334155';
    ctx.fillRect(-6, -3, 12, 6);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1;
    ctx.strokeRect(-6, -3, 12, 6);

    // Dark open mouth at end of cylinder
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.ellipse(6, 0, 1.4, 3, 0, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  const tilt = prop.tiltAmount ?? 0;
  const tiltDir = prop.tiltAngle ?? 0;
  const offX = Math.cos(tiltDir) * tilt * 3;
  const offY = Math.sin(tiltDir) * tilt * 3;

  // Directional shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.beginPath();
  ctx.arc(2 + offX, 3 + offY, 6, 0, Math.PI * 2);
  ctx.fill();

  // Outer perforated/ribbed steel cylinder (graphite grey)
  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.arc(offX, offY, 5.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(offX, offY, 3.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#64748b';
  ctx.beginPath();
  ctx.arc(offX, offY, 1.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(offX - 1.4, offY); ctx.lineTo(offX + 1.4, offY);
  ctx.moveTo(offX, offY - 1.4); ctx.lineTo(offX, offY + 1.4);
  ctx.stroke();

  ctx.fillStyle = '#22c55e';
  ctx.beginPath();
  ctx.arc(offX, offY, 0.6, 0, Math.PI * 2);
  ctx.fill();
}

// --- 7. FIRE HYDRANT (ПОЖАРНЫЙ ГИДРАНТ) ---
export function renderPropHydrant(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  if (prop.isBroken) {
    // Sheared cast-iron red hydrant barrel lying on its side at (prop.x, prop.y).
    // (The underground pipe flange and water geyser are rendered at (originX, originY) via renderStreetPropFoundation!)
    ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
    ctx.beginPath();
    ctx.ellipse(1, 1.5, 6.5, 4.2, 0, 0, Math.PI * 2);
    ctx.fill();

    // Cylindrical red cast-iron barrel on its side
    ctx.fillStyle = '#b91c1c';
    ctx.beginPath();
    ctx.roundRect(-6, -3.6, 12, 7.2, 3);
    ctx.fill();
    ctx.strokeStyle = '#7f1d1d';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Brass side & steamer nozzles on fallen barrel
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(-1, -5.2, 2.6, 1.8);
    ctx.fillRect(-1, 3.4, 2.6, 1.8);
    ctx.beginPath();
    ctx.arc(1.5, 0, 1.8, 0, Math.PI * 2);
    ctx.fill();

    // Domed bonnet & pentagon nut at barrel head
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(5, 0, 3.2, -Math.PI / 2, Math.PI / 2);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(6.5, -1.2, 1.5, 2.4);
    return;
  }

  const tilt = prop.tiltAmount ?? 0;
  const tiltDir = prop.tiltAngle ?? 0;
  const offX = Math.cos(tiltDir) * tilt * 3.5;
  const offY = Math.sin(tiltDir) * tilt * 3.5;

  // Drop shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.beginPath();
  ctx.arc(2 + offX, 3 + offY, 6, 0, Math.PI * 2);
  ctx.fill();

  // Fire-engine red cylindrical barrel body
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.arc(offX, offY, 4.4, 0, Math.PI * 2);
  ctx.fill();

  // Dual 2.5" side nozzle outlets with knurled brass caps & chains
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(offX - 6.5, offY - 1.5, 2.2, 3);
  ctx.fillRect(offX + 4.3, offY - 1.5, 2.2, 3);
  ctx.fillStyle = '#78350f';
  ctx.fillRect(offX - 7.2, offY - 0.8, 1, 1.6);
  ctx.fillRect(offX + 6.2, offY - 0.8, 1, 1.6);

  // Brass chain links to side caps
  ctx.strokeStyle = '#d97706';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(offX - 5, offY + 1.5);
  ctx.quadraticCurveTo(offX - 3, offY + 3, offX, offY + 3);
  ctx.quadraticCurveTo(offX + 3, offY + 3, offX + 5, offY + 1.5);
  ctx.stroke();

  // Large front 4.5" steamer port cap
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(offX - 1.4, offY + 4.2, 2.8, 1.8);

  // Domed red bonnet cap
  ctx.fillStyle = '#ef4444';
  ctx.beginPath();
  ctx.arc(offX, offY, 3.2, 0, Math.PI * 2);
  ctx.fill();

  // Operating brass pentagon nut with silver washer
  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.arc(offX, offY, 1.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#78350f';
  ctx.beginPath();
  ctx.arc(offX, offY, 0.7, 0, Math.PI * 2);
  ctx.fill();
}

// --- 8. MANHOLE COVER (КАНАЛИЗАЦИОННЫЙ ЛЮК) ---
export function renderPropManhole(ctx: CanvasRenderingContext2D, _prop: StreetProp) {
  // Road asphalt transition seam / sealing mastic ring
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, 6.8, 0, Math.PI * 2);
  ctx.stroke();

  // Heavy cast-iron outer frame ring
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.arc(0, 0, 6.2, 0, Math.PI * 2);
  ctx.fill();

  // Circular cast-iron cover plate
  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.arc(0, 0, 5.2, 0, Math.PI * 2);
  ctx.fill();

  // Concentric non-skid waffle traction rings & radial spokes
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.arc(0, 0, 3.4, 0, Math.PI * 2);
  ctx.arc(0, 0, 1.8, 0, Math.PI * 2);

  for (let r = 0; r < 8; r++) {
    const rAngle = (r * Math.PI) / 4;
    ctx.moveTo(Math.cos(rAngle) * 1.8, Math.sin(rAngle) * 1.8);
    ctx.lineTo(Math.cos(rAngle) * 5.0, Math.sin(rAngle) * 5.0);
  }
  ctx.stroke();

  // Dual pick-hole notches for pry bars
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-0.8, -4.6, 1.6, 0.9);
  ctx.fillRect(-0.8, 3.7, 1.6, 0.9);

  // Center utility monogram letter ("К" канализация, "В" водопровод, "Т" теплосеть)
  const mhSub = _prop.pipelineSubstance;
  const mhGlyph = mhSub === 'hot_water' || mhSub === 'steam' ? 'Т' : mhSub === 'water' || mhSub === 'coolant' ? 'В' : 'К';
  ctx.fillStyle = mhSub === 'water' || mhSub === 'coolant' ? '#7dd3fc' : mhSub === 'hot_water' || mhSub === 'steam' ? '#fdba74' : '#cbd5e1';
  ctx.font = 'bold 3.2px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(mhGlyph, 0, 0.2);
}

// --- 9. DRAIN GRATE (ЛИВНЕВАЯ РЕШЁТКА) ---
export function renderPropDrainGrate(ctx: CanvasRenderingContext2D, _prop: StreetProp) {
  // Curbside cast-iron gutter frame
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(-7, -5, 14, 10);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 0.8;
  ctx.strokeRect(-7, -5, 14, 10);

  // Deep dark catch basin void underneath
  ctx.fillStyle = '#020617';
  ctx.fillRect(-6, -4, 12, 8);

  // Parallel slotted cast-iron bars with intake teeth
  ctx.fillStyle = '#475569';
  for (let b = -5.0; b <= 5.0; b += 1.8) {
    ctx.fillRect(b, -4, 0.9, 8);
  }

  // Central longitudinal reinforcement cross-rib
  ctx.fillStyle = '#334155';
  ctx.fillRect(-6, -0.6, 12, 1.2);
}

// --- 10. TIRE FLOWERBED (КЛУМБА ИЗ ПОКРЫШКИ) ---
export function renderPropTireFlowerbed(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  if (prop.isBroken) {
    // Smashed tire flattened on asphalt
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.beginPath();
    ctx.ellipse(2, 2, 9, 6, 0.4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.ellipse(0, 0, 8, 5, 0.4, 0, Math.PI * 2);
    ctx.fill();

    // Spilled soil and crushed petunias
    ctx.fillStyle = '#271c19';
    ctx.beginPath();
    ctx.arc(3, 1, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ef4444';
    ctx.fillRect(-2, -1, 2, 2);
    ctx.fillRect(4, 2, 2, 2);
    return;
  }

  // Intact State:
  // Drop shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.beginPath();
  ctx.arc(2, 2, 9, 0, Math.PI * 2);
  ctx.fill();

  // Heavy car tire outer sidewall & radial tread lugs
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.arc(0, 0, 8.2, 0, Math.PI * 2);
  ctx.fill();

  // Municipal turquoise or sunny yellow enamel paint coat
  ctx.fillStyle = '#06b6d4';
  ctx.beginPath();
  ctx.arc(0, 0, 7.6, 0, Math.PI * 2);
  ctx.fill();

  // Hand-cut triangular sawtooth petals carved along the top rim
  ctx.fillStyle = '#0891b2';
  for (let t = 0; t < 12; t++) {
    const tAngle = (t * Math.PI) / 6;
    const tx = Math.cos(tAngle) * 6.2;
    const ty = Math.sin(tAngle) * 6.2;
    ctx.fillRect(tx - 0.7, ty - 0.7, 1.4, 1.4);
  }

  // Dark moist potting soil interior
  ctx.fillStyle = '#271c19';
  ctx.beginPath();
  ctx.arc(0, 0, 5.0, 0, Math.PI * 2);
  ctx.fill();

  // Lush clustered petunias and marigolds
  ctx.fillStyle = '#16a34a';
  ctx.beginPath();
  ctx.arc(0, 0, 3.4, 0, Math.PI * 2);
  ctx.fill();

  const petColors = ['#ef4444', '#f59e0b', '#ec4899', '#ffffff'];
  const petOffsets = [[-2, -2], [2, -2], [-1, 2], [2, 1.5]];
  for (let f = 0; f < 4; f++) {
    const [fx, fy] = petOffsets[f];
    ctx.fillStyle = petColors[f];
    ctx.beginPath();
    ctx.arc(fx, fy, 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(fx, fy, 0.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

// --- 11. PLAYGROUND SWING (ДЕТСКИЕ КАЧЕЛИ) ---
export function renderPropPlaygroundSwing(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  if (prop.isBroken) {
    // Collapsed tubular steel A-frame
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.fillRect(-12, -4, 24, 8);

    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-11, -5); ctx.lineTo(-2, 8);
    ctx.moveTo(11, -5); ctx.lineTo(6, 7);
    ctx.stroke();

    // Twisted yellow crossbeam with loose dangling chain
    ctx.strokeStyle = '#eab308';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-12, -4); ctx.lineTo(11, 2);
    ctx.stroke();

    // Snapped swing seat on ground
    ctx.fillStyle = '#15803d';
    ctx.fillRect(-4, 3, 5, 2.5);
    return;
  }

  // Intact State:
  // Drop shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.fillRect(-12, -4, 24, 8);

  // Concrete footing pads under A-frame legs
  ctx.fillStyle = '#64748b';
  ctx.fillRect(-12, -7, 3, 3);
  ctx.fillRect(-5, 9, 3, 3);
  ctx.fillRect(9, -7, 3, 3);
  ctx.fillRect(3, 9, 3, 3);

  // Dual tubular steel A-frame end trusses in safety red
  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  // Left A-frame
  ctx.moveTo(-11, -6); ctx.lineTo(-4, 10);
  ctx.moveTo(-11, -6); ctx.lineTo(-11, 4);
  // Right A-frame
  ctx.moveTo(10, -6); ctx.lineTo(4, 10);
  ctx.moveTo(10, -6); ctx.lineTo(10, 4);
  ctx.stroke();

  // Horizontal stabilizer crossbars on A-frames
  ctx.strokeStyle = '#b91c1c';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-11, 0); ctx.lineTo(-6, 2);
  ctx.moveTo(10, 0); ctx.lineTo(6, 2);
  ctx.stroke();

  // Heavy top yellow support beam
  ctx.strokeStyle = '#eab308';
  ctx.lineWidth = 3.0;
  ctx.beginPath();
  ctx.moveTo(-12, -4); ctx.lineTo(12, -4);
  ctx.stroke();

  // 4 swing suspension chains & 2 green rubber seats
  const seatXs = [-4, 4];
  for (const sx of seatXs) {
    // Dual suspension chains
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(sx - 1.8, -4); ctx.lineTo(sx - 1.8, 3);
    ctx.moveTo(sx + 1.8, -4); ctx.lineTo(sx + 1.8, 3);
    ctx.stroke();

    // Molded green swing seat
    ctx.fillStyle = '#15803d';
    ctx.fillRect(sx - 2.5, 3, 5, 2.2);
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(sx - 2.5, 3, 5, 0.6);
  }
}

// --- 12. GARAGE COOPERATIVE DOOR (ГАРАЖНЫЕ ВОРОТА) ---
export function renderPropGarageDoor(ctx: CanvasRenderingContext2D, _prop: StreetProp) {
  // Heavy structural steel box frame embedded in garage masonry
  ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
  ctx.fillRect(-12, -8, 24, 16);

  ctx.fillStyle = '#334155';
  ctx.fillRect(-12, -7, 24, 14);

  // Industrial slate grey sheet metal doors
  ctx.fillStyle = '#475569';
  ctx.fillRect(-11, -6, 22, 12);
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 1;
  ctx.strokeRect(-11, -6, 22, 12);

  // Center door seam (twin swing doors)
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, -6);
  ctx.lineTo(0, 6);
  ctx.stroke();

  // Diagonal anti-sag Z-stiffener bracing ribs on both doors
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  // Left door Z-brace
  ctx.moveTo(-10, -5); ctx.lineTo(-1, 5);
  // Right door Z-brace
  ctx.moveTo(1, -5); ctx.lineTo(10, 5);
  ctx.stroke();

  // Welded barrel hinges (upper & lower on outer edges)
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-11.5, -4.5, 1.5, 2.5);
  ctx.fillRect(-11.5, 2.0, 1.5, 2.5);
  ctx.fillRect(10.0, -4.5, 1.5, 2.5);
  ctx.fillRect(10.0, 2.0, 1.5, 2.5);

  // Central locking slide bolt latch & heavy brass padlock
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(-2.5, -1, 5, 2);
  ctx.fillStyle = '#eab308'; // Brass padlock
  ctx.fillRect(-1, 0, 2, 2.2);

  // Upper louvered ventilation slots
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-8, -4.5, 5, 0.8);
  ctx.fillRect(3, -4.5, 5, 0.8);
}

// --- 13. BUS STOP (АВТОБУСНАЯ ОСТАНОВКА) ---
export function renderPropBusStop(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  const dmg = prop.isBroken ? 1.0 : (prop.damageLevel ?? 0);
  const shattered = prop.glassShattered || dmg > 0.25;

  // Concrete platform slab with yellow tactile braille blister warning pavers along curb
  ctx.fillStyle = '#64748b';
  ctx.fillRect(-22, -14, 44, 28);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(-22, -14, 44, 28);

  // Yellow tactile warning tiles along front boarding edge
  ctx.fillStyle = '#eab308';
  ctx.fillRect(-21, 10, 42, 2.5);
  ctx.fillStyle = '#ca8a04';
  for (let d = -19; d <= 19; d += 3) {
    ctx.fillRect(d, 10.5, 1.5, 1.5);
  }

  if (shattered) {
    // Deterministic tempered safety glass pebble field on platform (no Math.random flicker)
    ctx.fillStyle = 'rgba(224, 242, 254, 0.78)';
    for (let g = 0; g < 24; g++) {
      const gx = -16 + (g % 8) * 4.2 + ((g * 7) % 3) - 1;
      const gy = -9 + Math.floor(g / 8) * 4.5 + ((g * 5) % 3) - 1;
      ctx.fillRect(gx, gy, 1.4, 1.4);
    }
  } else {
    // 3-Sided tempered safety glass walls with silk-screened safety dots & reflection
    ctx.fillStyle = 'rgba(186, 230, 253, 0.45)';
    ctx.fillRect(-16, -10, 32, 6); // Back glass wall
    ctx.fillRect(-16, -10, 3, 14); // Left side glass wall
    ctx.fillRect(13, -10, 3, 14);  // Right side glass wall

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-14, -10); ctx.lineTo(-6, -4);
    ctx.moveTo(2, -10); ctx.lineTo(10, -4);
    ctx.stroke();
  }

  // Dark anthracite tubular steel frame pillars (remain standing, bending slightly under heavy impact)
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(-17 + dmg * 1.5, -10, 3, 16);
  ctx.fillRect(14 - dmg * 1.5, -10, 3, 16);
  ctx.fillRect(-17, 4, 3, 3);
  ctx.fillRect(14, 4, 3, 3);

  // Varnished wooden passenger waiting bench inside shelter
  ctx.save();
  if (dmg > 0.3) ctx.rotate(dmg * 0.08);
  ctx.fillStyle = '#78350f';
  ctx.fillRect(-11, -3, 22, 3.2);
  ctx.fillStyle = '#92400e';
  ctx.fillRect(-11, -3, 22, 1.0);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(-8, -0.5, 2, 2);
  ctx.fillRect(6, -0.5, 2, 2);
  ctx.restore();

  // Illuminated advertising / transit route poster lightbox
  ctx.fillStyle = shattered ? '#94a3b8' : '#ffffff';
  ctx.fillRect(10, -9, 3.5, 8);
  ctx.strokeStyle = '#0284c7';
  ctx.lineWidth = 0.6;
  ctx.strokeRect(10, -9, 3.5, 8);
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(10.5, -8, 2.5, 1.2);
  ctx.fillRect(10.5, -5, 2.5, 3.0);

  // Cantilevered curved metal canopy roof with aluminum drip fascia (skews slightly when heavily dented)
  ctx.save();
  if (dmg > 0.15) {
    ctx.rotate(-dmg * 0.11);
  }
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-18, -12, 36, 16);
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(-18, -12, 36, 16);

  if (dmg > 0.2) {
    // Roof dent crease near impact point
    const dx = Math.max(-15, Math.min(15, prop.dentLocalX ?? 0));
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(dx - 5, -6);
    ctx.lineTo(dx + 4, 2);
    ctx.stroke();
  }

  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(-18, 4); ctx.lineTo(18, 4);
  ctx.stroke();
  ctx.restore();

  // Integrated Bus Stop Totem Signpost next to shelter
  ctx.save();
  ctx.translate(20, -4);
  if (dmg > 0.2) ctx.rotate(dmg * 0.28);
  ctx.fillStyle = '#334155';
  ctx.fillRect(0, -4, 2, 18);
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(-3, -10, 8, 8);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 0.8;
  ctx.strokeRect(-3, -10, 8, 8);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 5.5px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('i', 1, -6);
  ctx.restore();
}

// --- 14. KIOSK (ТОРГОВЫЙ КИОСК / «ПРЕССА») ---
export function renderPropKiosk(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  const dmg = prop.isBroken ? 1.0 : (prop.damageLevel ?? 0);
  const shattered = prop.glassShattered || dmg > 0.25;

  // Concrete Paved Apron (always fixed in ground)
  ctx.fillStyle = '#64748b';
  ctx.fillRect(-16, -16, 32, 32);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(-16, -16, 32, 32);

  ctx.save();
  if (dmg > 0.2) {
    ctx.rotate(dmg * 0.06);
  }

  // Modern composite architectural panel facade (deep municipal blue)
  ctx.fillStyle = '#1e3a8a';
  ctx.fillRect(-12, -12, 24, 24);
  ctx.strokeStyle = '#3b82f6';
  ctx.lineWidth = 1;
  ctx.strokeRect(-12, -12, 24, 24);

  // Glazed display vitrine with illuminated magazine & drink shelves
  ctx.fillStyle = shattered ? '#1e293b' : '#93c5fd';
  ctx.fillRect(-8, -5, 16, 8);
  ctx.strokeStyle = '#60a5fa';
  ctx.lineWidth = 0.6;
  ctx.strokeRect(-8, -5, 16, 8);

  if (shattered) {
    // Jagged glass fracture lines in vitrine window
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(-7, -4); ctx.lineTo(-2, 2); ctx.lineTo(5, -3);
    ctx.moveTo(-4, 2); ctx.lineTo(3, 1);
    ctx.stroke();
  }

  // Colorful magazine racks inside vitrine
  ctx.fillStyle = '#ef4444';
  ctx.fillRect(-7, -4, 3, 2.5);
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(-3, -4, 3, 2.5);
  ctx.fillStyle = '#10b981';
  ctx.fillRect(1, -4, 3, 2.5);
  ctx.fillStyle = '#ec4899';
  ctx.fillRect(5, -4, 2, 2.5);

  // Bottled drinks row
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(-7, -0.5, 2, 2);
  ctx.fillStyle = '#ef4444';
  ctx.fillRect(-4, -0.5, 2, 2);
  ctx.fillStyle = '#eab308';
  ctx.fillRect(-1, -0.5, 2, 2);

  // Stainless steel service counter shelf
  ctx.fillStyle = '#334155';
  ctx.fillRect(-10, 3, 20, 2.2);
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(-10, 3, 20, 0.6);

  // Overhead security roller shutter cassette
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(-9, -6.5, 18, 1.5);

  // Localized panel dent crease when hit
  if (dmg > 0.1) {
    const dx = Math.max(-10, Math.min(10, prop.dentLocalX ?? 0));
    const dy = Math.max(-10, Math.min(10, prop.dentLocalY ?? 8));
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(dx - 4 * dmg, dy - 2 * dmg);
    ctx.lineTo(dx + 4 * dmg, dy + 2 * dmg);
    ctx.stroke();
  }

  // Illuminated marquee fascia lightbox («ПРЕССА» / «КИОСК»)
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-14, -14, 28, 4);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 3px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ПРЕССА', 0, -12);

  ctx.restore();
}

// --- 15. MAILBOX (ПОЧТОВЫЙ ЯЩИК) ---
export function renderPropMailbox(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  const dmg = prop.isBroken ? 1.0 : (prop.damageLevel ?? 0);

  // Drop shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.fillRect(-6, -5, 12, 10);

  // Royal blue steel mailbox casing
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(-5, -5, 10, 10);
  ctx.strokeStyle = '#1e40af';
  ctx.lineWidth = 0.8;
  ctx.strokeRect(-5, -5, 10, 10);

  // Rounded anti-snow canopy hood
  ctx.fillStyle = '#2563eb';
  ctx.beginPath();
  ctx.arc(0, -5, 5, Math.PI, 0);
  ctx.fill();

  // Stainless steel mail drop hopper door with grab handle
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(-3.5, -3, 7, 1.8);
  ctx.fillStyle = '#334155';
  ctx.fillRect(-2, -2.2, 4, 0.6);

  // White postal post horn emblem
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(0, 0.5, 1.2, 0, Math.PI * 2);
  ctx.fill();

  // Collection schedule card window
  ctx.fillStyle = '#93c5fd';
  ctx.fillRect(-2.5, 2.2, 5, 2);

  // Key cylinder lock
  ctx.fillStyle = '#cbd5e1';
  ctx.beginPath();
  ctx.arc(0, 3.2, 0.5, 0, Math.PI * 2);
  ctx.fill();

  if (dmg > 0.25) {
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(-4, -2);
    ctx.lineTo(3, 3);
    ctx.stroke();
  }
}

// --- 16. BROKEN LAMP / HIGHWAY LAMP / CONCRETE LAMP / CCTV POLE (НА ЗЕМЛЕ) ---
export function renderPropBrokenLamp(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  const fallAngle = prop.breakAngle ?? prop.tiltAngle ?? getPropEffectiveAngle(prop);
  const wear = prop.wearLevel ?? 0.25;

  if (prop.type === 'lamp_concrete') {
    // Fractured reinforced precast concrete footing with bent rusted rebar rods
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.arc(1.2, 1.4, 6.2, 0, Math.PI * 2);
    ctx.fill();

    // Concrete collar & crumbled mortar skirt
    ctx.fillStyle = '#57534e';
    ctx.fillRect(-5.2, -5.2, 10.4, 10.4);
    ctx.strokeStyle = '#292524';
    ctx.lineWidth = 0.9;
    ctx.strokeRect(-5.2, -5.2, 10.4, 10.4);

    // Jagged fractured cement core
    ctx.fillStyle = '#a8a29e';
    ctx.beginPath();
    ctx.moveTo(-3.4, -3.2);
    ctx.lineTo(1.2, -3.8);
    ctx.lineTo(3.6, -1.0);
    ctx.lineTo(2.8, 3.3);
    ctx.lineTo(-2.6, 3.6);
    ctx.lineTo(-3.8, 0.4);
    ctx.closePath();
    ctx.fill();

    // Exposed twisted rusted rebar bars
    ctx.strokeStyle = '#7c2d12';
    ctx.lineWidth = 1.1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-2.1, -2.0); ctx.lineTo(-3.6, -5.0);
    ctx.moveTo(1.9, -1.8); ctx.lineTo(4.0, -4.4);
    ctx.moveTo(-1.2, 2.2); ctx.lineTo(-2.6, 4.9);
    ctx.moveTo(2.0, 2.0); ctx.lineTo(3.5, 4.5);
    ctx.stroke();

    // Spalled concrete rubble chunks
    ctx.fillStyle = '#78716c';
    ctx.fillRect(-6.8, 3.5, 2.2, 1.8);
    ctx.fillRect(4.8, 4.2, 2.5, 1.7);
    ctx.fillStyle = '#d6d3d1';
    ctx.fillRect(5.2, -4.5, 1.6, 1.4);
    return;
  }

  const isHighway = prop.type === 'lamp_highway';
  const isCctv = prop.type === 'cctv_pole';
  const isStreetLamp = prop.type === 'street_lamp';
  const isDarkSteel =
    prop.lampStyle === 'painted_dark_steel' ||
    prop.lampStyle === 'cast_iron_classic' ||
    prop.lampStyle === 'modern_bollard_tall' ||
    prop.type === 'lamp';

  // Ground contact AO & concrete plinth ring
  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.beginPath();
  ctx.arc(0.8, 1.0, isHighway ? 6.4 : 5.4, 0, Math.PI * 2);
  ctx.fill();

  // Poured concrete base collar
  ctx.fillStyle = '#6b7280';
  ctx.beginPath();
  ctx.arc(0, 0, isHighway ? 5.6 : 4.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#374151';
  ctx.lineWidth = 0.7;
  ctx.stroke();

  // Sheared steel mounting flange
  ctx.fillStyle = isDarkSteel ? '#1e293b' : '#475569';
  ctx.beginPath();
  ctx.arc(0, 0, isHighway ? 4.3 : 3.6, 0, Math.PI * 2);
  ctx.fill();

  // 4 sheared anchor studs
  ctx.fillStyle = '#e2e8f0';
  const boltOff = isHighway ? 2.4 : 1.9;
  ctx.fillRect(-boltOff - 0.5, -boltOff - 0.5, 1.1, 1.1);
  ctx.fillRect(boltOff - 0.6, -boltOff - 0.5, 1.1, 1.1);
  ctx.fillRect(-boltOff - 0.5, boltOff - 0.6, 1.1, 1.1);
  ctx.fillRect(boltOff - 0.6, boltOff - 0.6, 1.1, 1.1);

  // Exposed internal conduit & snapped live wires from plinth
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(0, 0, 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(2.4, -2.5, 4.2, -1.1);
  ctx.stroke();
  ctx.strokeStyle = '#38bdf8';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(-1.8, 2.6, 1.5, 3.6);
  ctx.stroke();

  // Fallen / buckled pole shaft lying on pavement
  ctx.save();
  ctx.rotate(fallAngle);

  const shaftLen = isHighway ? 36 : isCctv ? 28 : isStreetLamp ? 30 : 24;
  const k1 = shaftLen * 0.36;
  const k2 = shaftLen * 0.68;

  // Ground drop shadow of buckled shaft
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.30)';
  ctx.lineWidth = isHighway ? 4.6 : 3.8;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(2.5, 2.2);
  ctx.lineTo(k1 + 1.5, 4.5);
  ctx.lineTo(k2 + 1.5, -1.2);
  ctx.lineTo(shaftLen + 1.5, 3.5);
  ctx.stroke();

  // Base shaft dark metal underside
  ctx.strokeStyle = isDarkSteel ? '#0f172a' : '#334155';
  ctx.lineWidth = isHighway ? 3.8 : 3.0;
  ctx.beginPath();
  ctx.moveTo(2, 0);
  ctx.lineTo(k1, 2.6);
  ctx.lineTo(k2, -3.2);
  ctx.lineTo(shaftLen, 1.6);
  ctx.stroke();

  // Midtone shaft body
  ctx.strokeStyle = isDarkSteel ? '#273449' : '#7c8ea3';
  ctx.lineWidth = isHighway ? 2.6 : 2.0;
  ctx.beginPath();
  ctx.moveTo(2, -0.3);
  ctx.lineTo(k1, 2.3);
  ctx.lineTo(k2, -3.5);
  ctx.lineTo(shaftLen, 1.3);
  ctx.stroke();

  // Specular metallic ridge
  ctx.strokeStyle = isDarkSteel ? '#64748b' : '#cbd5e1';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(2.5, -0.8);
  ctx.lineTo(k1, 1.7);
  ctx.lineTo(k2, -4.0);
  ctx.lineTo(shaftLen, 0.8);
  ctx.stroke();

  // Buckle crease marks
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(k1 - 0.8, 0.6); ctx.lineTo(k1 + 1.0, 4.2);
  ctx.moveTo(k2 - 0.9, -5.0); ctx.lineTo(k2 + 0.9, -1.4);
  ctx.stroke();

  // Optional reflective stripes still visible on fallen lower shaft
  if (prop.hasReflectiveStripes) {
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(5.5, 0.6); ctx.lineTo(7.4, 1.0);
    ctx.stroke();
    ctx.strokeStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(7.4, 1.0); ctx.lineTo(9.1, 1.4);
    ctx.stroke();
  }

  // Smashed junction box if present
  if (prop.hasJunctionBox) {
    ctx.fillStyle = '#475569';
    ctx.fillRect(6.5, -3.4, 4.2, 2.6);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 0.6;
    ctx.strokeRect(6.5, -3.4, 4.2, 2.6);
  }

  // Tip hardware: either smashed luminaire OR smashed CCTV dome/bullet housing
  if (!isCctv) {
    ctx.save();
    ctx.translate(shaftLen, 1.6);
    ctx.rotate(0.32);
    // Crushed luminaire housing
    ctx.fillStyle = isDarkSteel ? '#1e293b' : '#334155';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-2.5, -3.4, 9.5, 6.8, 2);
    else ctx.rect(-2.5, -3.4, 9.5, 6.8);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 0.7;
    ctx.stroke();

    // Shattered optical cavity & cracked polycarbonate shards
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0.5, -2.2, 5.2, 4.4);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 0.65;
    ctx.beginPath();
    ctx.moveTo(0.8, -1.8); ctx.lineTo(4.8, 1.9);
    ctx.moveTo(1.5, 1.8); ctx.lineTo(5.2, -1.6);
    ctx.stroke();
    // Loose copper wire
    ctx.strokeStyle = '#ea580c';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(6.8, 0.2);
    ctx.quadraticCurveTo(9.0, -2.5, 11.2, -0.8);
    ctx.stroke();
    ctx.restore();
  }

  // Dangling smashed CCTV camera & floodlight if pole had a camera
  if (hasPoleCamera(prop)) {
    ctx.save();
    ctx.translate(isCctv ? shaftLen : shaftLen * 0.72, isCctv ? 1.6 : -2.6);
    ctx.rotate(-0.45);
    // Snapped bracket & coiled black cable
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(2.5, -3.2, 5.2, -1.4);
    ctx.stroke();
    // White smashed camera shell
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(3.2, -2.8, 4.6, 2.8);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 0.6;
    ctx.strokeRect(3.2, -2.8, 4.6, 2.8);
    // Cracked dark lens
    ctx.fillStyle = '#020617';
    ctx.fillRect(7.4, -2.3, 1.0, 1.8);
    // Black floodlight housing next to it
    if (prop.hasCameraFloodlight !== false) {
      ctx.fillStyle = '#18181b';
      ctx.fillRect(2.4, 0.6, 3.6, 2.6);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 0.5;
      ctx.strokeRect(2.8, 1.0, 2.8, 1.8);
    }
    ctx.restore();
  }

  // Subtle rust dust around sheared joints if worn
  if (wear > 0.45) {
    ctx.fillStyle = 'rgba(124, 45, 18, 0.35)';
    ctx.beginPath();
    ctx.arc(k1, 2.2, 2.0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

export function renderPropSandbox(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
  ctx.fillRect(-11, -11, 24, 24);

  // Wooden perimeter planks
  ctx.fillStyle = '#b45309';
  ctx.fillRect(-12, -12, 24, 24);
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(-12, -12, 24, 24);

  // Warm golden play sand interior
  ctx.fillStyle = prop.isBroken ? '#a16207' : '#fde047';
  ctx.fillRect(-9.5, -9.5, 19, 19);

  // Sand ripples and small bucket/mold details
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.arc(-3, -2, 3.2, 0, Math.PI * 2);
  ctx.arc(4, 3, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ef4444';
  ctx.beginPath();
  ctx.arc(3, -4, 1.8, 0, Math.PI * 2);
  ctx.fill();

  // Painted wooden corner seat triangles (classic courtyard style)
  const corners: [number, number, string][] = [
    [-12, -12, '#ef4444'],
    [6, -12, '#3b82f6'],
    [-12, 6, '#22c55e'],
    [6, 6, '#eab308']
  ];
  for (const [cx, cy, col] of corners) {
    ctx.fillStyle = col;
    ctx.fillRect(cx, cy, 6, 6);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 0.7;
    ctx.strokeRect(cx, cy, 6, 6);
  }
}

export function renderPropCarpetRack(ctx: CanvasRenderingContext2D, _prop: StreetProp) {
  // Ground shadow of tubular H-frame
  ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
  ctx.fillRect(-11, -1, 24, 5);

  // Concrete post footings
  ctx.fillStyle = '#64748b';
  ctx.fillRect(-12, -2.5, 4, 5);
  ctx.fillRect(8, -2.5, 4, 5);

  // Welded steel pipe crossbar & mid-rail (turquoise/blue courtyard enamel)
  ctx.strokeStyle = '#0284c7';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-10, 0);
  ctx.lineTo(10, 0);
  ctx.stroke();

  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(-9, -0.5);
  ctx.lineTo(9, -0.5);
  ctx.stroke();

  // Vertical end posts caps
  ctx.fillStyle = '#0369a1';
  ctx.beginPath();
  ctx.arc(-10, 0, 2.2, 0, Math.PI * 2);
  ctx.arc(10, 0, 2.2, 0, Math.PI * 2);
  ctx.fill();
}

export function renderPropYardRotunda(ctx: CanvasRenderingContext2D, _prop: StreetProp) {
  const r = 15;
  // Drop shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
  ctx.beginPath();
  ctx.arc(2.5, 3, r, 0, Math.PI * 2);
  ctx.fill();

  // Octagonal wooden deck base
  ctx.fillStyle = '#78350f';
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + Math.PI / 8;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();

  // Octagonal pitched roof (weathered green or terracotta)
  ctx.fillStyle = '#15803d';
  ctx.strokeStyle = '#14532d';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + Math.PI / 8;
    const px = Math.cos(a) * (r - 1);
    const py = Math.sin(a) * (r - 1);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Roof ridge ribs meeting at center finial
  ctx.strokeStyle = '#166534';
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + Math.PI / 8;
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * (r - 1), Math.sin(a) * (r - 1));
  }
  ctx.stroke();

  // Center cap finial
  ctx.fillStyle = '#eab308';
  ctx.beginPath();
  ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
  ctx.fill();
}

// --- MASTER PROP DISPATCHER (GROUND LEVEL) ---
export function renderStreetProp(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  const { sx, sy } = getPropRenderScale(prop.type as string);
  ctx.save();
  if (sx !== 1 || sy !== 1) ctx.scale(sx, sy);
  switch (prop.type as string) {
    case 'bench':
      renderPropBench(ctx, prop);
      break;
    case 'dumpster':
      renderPropDumpster(ctx, prop);
      break;
    case 'flowerbed':
      renderPropFlowerbed(ctx, prop);
      break;
    case 'bollard':
      renderPropBollard(ctx, prop);
      break;
    case 'manhole':
      renderPropManhole(ctx, prop);
      break;
    case 'drain_grate':
      renderPropDrainGrate(ctx, prop);
      break;
    case 'hydrant':
      renderPropHydrant(ctx, prop);
      break;
    case 'tire_flowerbed':
      renderPropTireFlowerbed(ctx, prop);
      break;
    case 'playground_swing':
      renderPropPlaygroundSwing(ctx, prop);
      break;
    case 'sandbox':
      renderPropSandbox(ctx, prop);
      break;
    case 'carpet_rack':
      renderPropCarpetRack(ctx, prop);
      break;
    case 'yard_rotunda':
      renderPropYardRotunda(ctx, prop);
      break;
    case 'garage_door':
      renderPropGarageDoor(ctx, prop);
      break;
    case 'cone':
      renderPropCone(ctx, prop);
      break;
    case 'trash_can':
      renderPropTrashCan(ctx, prop);
      break;
    case 'bus_stop':
      renderPropBusStop(ctx, prop);
      break;
    case 'kiosk':
      renderPropKiosk(ctx, prop);
      break;
    case 'mailbox':
      renderPropMailbox(ctx, prop);
      break;
    case 'lamp':
    case 'lamp_highway':
    case 'lamp_concrete':
    case 'street_lamp':
    case 'cctv_pole':
      if (prop.isBroken) {
        renderPropBrokenLamp(ctx, prop);
      }
      break;
    case 'village_well':
      renderPropVillageWell(ctx, prop);
      break;
    case 'rail_road_sign':
      renderPropRailRoadSign(ctx, prop);
      break;
    case 'height_gate':
      renderPropHeightGate(ctx, prop);
      break;
    case 'village_sign':
      renderPropVillageSign(ctx, prop);
      break;
    case 'haystack':
      renderPropHaystack(ctx, prop);
      break;
    case 'woodpile':
      renderPropWoodpile(ctx, prop);
      break;
    case 'rustic_car_wreck':
      renderPropRusticCarWreck(ctx, prop);
      break;
    case 'concrete_barrier':
      renderPropConcreteBarrier(ctx, prop);
      break;
    case 'power_pole':
      renderPropPowerPoleBase(ctx, prop);
      break;
    case 'power_pylon_hv':
      renderPropPowerPylonHvBase(ctx, prop);
      break;
    case 'power_pole_concrete':
      renderPropPowerPoleConcreteBase(ctx, prop);
      break;
    case 'transformer_kiosk':
      renderPropTransformerKiosk(ctx, prop);
      break;
    case 'wind_turbine':
      renderPropWindTurbineBase(ctx, prop);
      break;
    case 'solar_panel_array':
      renderPropSolarPanelArray(ctx, prop);
      break;
    case 'shipping_container':
      renderPropShippingContainer(ctx, prop);
      break;
    case 'pallet_stack':
      renderPropPalletStack(ctx, prop);
      break;
    case 'industrial_tank':
      renderPropIndustrialTank(ctx, prop);
      break;
    case 'silo_tank':
      renderPropSiloTank(ctx, prop);
      break;
    case 'grain_silo':
      renderPropGrainSilo(ctx);
      break;
    case 'grain_conveyor':
      renderPropGrainConveyor(ctx);
      break;
    case 'truck_scale':
      renderPropTruckScale(ctx, prop);
      break;
    case 'cable_spool':
      renderPropCableSpool(ctx, prop);
      break;
    case 'concrete_fence_po2':
      renderPropConcreteFencePO2(ctx, prop);
      break;
    case 'security_barrier':
      renderPropSecurityBarrier(ctx, prop);
      break;
    case 'industrial_floodlight':
      renderPropIndustrialFloodlight(ctx, prop);
      break;
    case 'industrial_tires':
      renderPropIndustrialTires(ctx, prop);
      break;
    case 'scrap_pile':
      renderPropScrapPile(ctx, prop);
      break;
    case 'industrial_sign':
      renderPropIndustrialSign(ctx, prop);
      break;
    case 'river_warning_sign':
      renderPropRiverWarningSign(ctx, prop);
      break;
    case 'industrial_pipe':
      renderPropIndustrialPipe(ctx, prop);
      break;
    case 'pipeline_support':
      renderPropPipelineSupport(ctx, prop);
      break;
    case 'pipeline_valve':
      renderPropPipelineValve(ctx, prop);
      break;
    case 'water_standpipe':
      renderPropWaterStandpipe(ctx, prop);
      break;
    case 'water_tower':
      renderPropWaterTowerBase(ctx, prop);
      break;
    case 'industrial_gate':
      renderPropIndustrialGate(ctx, prop);
      break;
    case 'fence_wood_vertical':
      renderPropFenceWoodVertical(ctx, prop);
      break;
    case 'fence_metal_vertical':
      renderPropFenceMetalVertical(ctx, prop);
      break;
    case 'wicket_gate':
      renderPropWicketGate(ctx, prop);
      break;
    case 'cottage_gate':
      renderPropCottageGate(ctx, prop);
      break;
    case 'garden_path_tile':
      renderPropGardenPathTile(ctx, prop);
      break;
    case 'garage_sofa':
      renderPropGarageSofa(ctx, prop);
      break;
    case 'garage_workbench':
      renderPropGarageWorkbench(ctx, prop);
      break;
    case 'garage_dirt_pile':
      renderPropGarageDirtPile(ctx, prop);
      break;
    case 'garage_sand_pile':
      renderPropGarageSandPile(ctx, prop);
      break;
    case 'garage_tires_heap':
      renderPropGarageTiresHeap(ctx, prop);
      break;
    case 'garage_scrap_metal':
      renderPropGarageScrapMetal(ctx, prop);
      break;
    case 'tarp_covered_car':
      renderPropTarpCoveredCar(ctx, prop);
      break;
    case 'car_on_blocks':
      renderPropCarOnBlocks(ctx, prop);
      break;
    case 'oil_barrel_cluster':
      renderPropOilBarrelCluster(ctx, prop);
      break;
    case 'garage_trash_heap':
      renderPropGarageTrashHeap(ctx, prop);
      break;
    case 'railway_signal':
      renderPropRailwaySignal(ctx, prop);
      break;
    case 'railway_buffer_stop':
      renderPropRailwayBufferStop(ctx, prop);
      break;
    case 'railway_switch_box':
      renderPropRailwaySwitchBox(ctx, prop);
      break;
    case 'railway_crossing_light':
      renderPropRailwayCrossingLight(ctx, prop);
      break;
    case 'railway_crossing_gate':
      renderPropRailwayCrossingGate(ctx, prop);
      break;
    case 'railway_platform_sign':
      renderPropRailwayPlatformSign(ctx, prop);
      break;
    case 'railway_clock':
      renderPropRailwayClock(ctx, prop);
      break;
    case 'railway_picket_post':
      renderPropRailwayPicketPost(ctx, prop);
      break;
    case 'fallen_log':
      renderPropFallenLog(ctx, prop);
      break;
    case 'tree_stump':
      renderPropTreeStump(ctx, prop);
      break;
    case 'moss_boulder':
      renderPropMossBoulder(ctx, prop);
      break;
    case 'anthill':
      renderPropAnthill(ctx, prop);
      break;
    case 'grave_block':
      renderPropGraveBlock(ctx, prop);
      break;
    case 'cemetery_mazar':
      renderPropCemeteryMazar(ctx, prop);
      break;
    case 'cemetery_arch':
      renderPropCemeteryArch(ctx);
      break;
    case 'cemetery_sign':
      renderPropCemeterySign(ctx, prop);
      break;
    case 'grave_plot':
      renderPropGravePlot(ctx, prop);
      break;
    case 'grave_family_fence':
      renderPropGraveFamilyFence(ctx, prop);
      break;
    case 'cemetery_monument':
      renderPropCemeteryMonument(ctx, prop);
      break;
    case 'cemetery_table':
      renderPropCemeteryTable(ctx, prop);
      break;
  }
  ctx.restore();
}

// --- INDUSTRIAL & FREIGHT HUB PROPS ---

export function renderPropShippingContainer(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  // Deterministic color & style based on id
  let hash = 0;
  for (let i = 0; i < prop.id.length; i++) {
    hash = (hash * 31 + prop.id.charCodeAt(i)) >>> 0;
  }

  const is40Ft = (hash % 3) === 0;
  const length = is40Ft ? 92 : 56;
  const width = 24;
  const hl = length / 2;
  const hw = width / 2;

  // Authentic Logistics Liveries
  const palettes = [
    { base: '#0284c7', rib: '#075985', light: '#38bdf8', text: '#ffffff', code: 'MAERSK', hasStar: true },
    { base: '#c2410c', rib: '#7c2d12', light: '#fb923c', text: '#fef08a', code: 'MSC', hasStar: false },
    { base: '#1e3a8a', rib: '#172554', light: '#60a5fa', text: '#ffffff', code: 'CMA CGM', hasStar: false },
    { base: '#15803d', rib: '#052e16', light: '#4ade80', text: '#ffffff', code: 'EVERGREEN', hasStar: false },
    { base: '#ea580c', rib: '#9a3412', light: '#fdba74', text: '#ffffff', code: 'HAPAG', hasStar: false },
    { base: '#334155', rib: '#1e293b', light: '#64748b', text: '#ef4444', code: 'РЖД', hasStar: false },
  ];
  const style = palettes[hash % palettes.length];

  if (prop.isBroken) {
    // Damaged / Crushed container
    ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
    ctx.fillRect(-hl + 4, -hw + 5, length + 4, width + 5);

    // Dented / buckled body
    ctx.fillStyle = style.base;
    ctx.beginPath();
    ctx.moveTo(-hl, -hw);
    ctx.lineTo(hl - 4, -hw - 2);
    ctx.lineTo(hl + 3, hw - 1);
    ctx.lineTo(-hl + 6, hw + 3);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = style.rib;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Crumpled corrugation ridges
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(-hl + 15, -hw);
    ctx.lineTo(-hl + 18, 0);
    ctx.lineTo(-hl + 12, hw);
    ctx.stroke();

    // Jagged metal tear with exposed rust
    ctx.fillStyle = '#78350f';
    ctx.beginPath();
    ctx.moveTo(5, -hw);
    ctx.lineTo(12, -hw + 7);
    ctx.lineTo(8, -hw + 14);
    ctx.lineTo(1, -hw + 9);
    ctx.closePath();
    ctx.fill();

    // Loose door hanging off hinges
    ctx.save();
    ctx.translate(hl - 2, 4);
    ctx.rotate(0.45);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, -6, 4, 14);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1;
    ctx.strokeRect(0, -6, 4, 14);
    ctx.restore();
    return;
  }

  // 1. Heavy Steel Bottom Frame & Corrugated Outer Shell (3D shadow cast in unified shadow lightmap)
  ctx.fillStyle = style.base;
  ctx.fillRect(-hl, -hw, length, width);
  ctx.strokeStyle = style.rib;
  ctx.lineWidth = 1.4;
  ctx.strokeRect(-hl, -hw, length, width);

  // 3. Corrugated Roof Profile (Trapezoidal alternating shadow and specular highlight ribs)
  const ribStep = 4.4;
  for (let rx = -hl + 7; rx < hl - 7; rx += ribStep) {
    // Dark depression groove
    ctx.fillStyle = style.rib;
    ctx.fillRect(rx, -hw + 1.5, 1.8, width - 3);

    // Specular light edge on rib peak
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.fillRect(rx + 1.8, -hw + 1.5, 0.9, width - 3);

    // Shadow undertone
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.fillRect(rx + 2.7, -hw + 1.5, 0.9, width - 3);
  }

  // 4. Longitudinal side roof rails (верхние продольные балки)
  ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
  ctx.fillRect(-hl, -hw, length, 2.2);
  ctx.fillRect(-hl, hw - 2.2, length, 2.2);

  // 5. ISO Corner Castings (4 heavy forged steel corner blocks with twistlock holes)
  const cornerW = 5.5;
  const cornerH = 4.5;
  const corners: [number, number][] = [
    [-hl, -hw],
    [hl - cornerW, -hw],
    [-hl, hw - cornerH],
    [hl - cornerW, hw - cornerH]
  ];

  corners.forEach(([cx, cy]) => {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(cx, cy, cornerW, cornerH);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 0.9;
    ctx.strokeRect(cx, cy, cornerW, cornerH);

    // Oval twistlock aperture with chamfered inner hole
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.ellipse(cx + cornerW / 2, cy + cornerH / 2, 1.4, 0.9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = 0.5;
    ctx.stroke();
  });

  // 6. Door End Assembly (on right side hl - 3)
  ctx.fillStyle = '#09090b';
  ctx.fillRect(hl - 2.8, -hw + 1.5, 2.8, width - 3);

  // Center vertical rubber door gasket seal
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  ctx.moveTo(hl - 2.8, 0);
  ctx.lineTo(hl, 0);
  ctx.stroke();

  // 4 Vertical stainless steel locking rods (штанги запоров дверей) with cam keepers
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1.1;
  const rodOffsets = [-hw + 4.5, -hw + 8, hw - 8, hw - 4.5];
  rodOffsets.forEach(ry => {
    ctx.beginPath();
    ctx.moveTo(hl - 1.6, ry - 2);
    ctx.lineTo(hl - 1.6, ry + 2);
    ctx.stroke();

    // Zinc cam keeper brackets
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(hl - 2.2, ry - 1, 1.4, 2);
  });

  // 7. Company Branding & Stenciled Markings
  ctx.fillStyle = style.text;
  ctx.font = 'bold 8px "Lucida Console", "Courier New", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(style.code, 0, -1);

  if (style.hasStar) {
    // Maersk 7-point star emblem
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-18, -1, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = style.base;
    ctx.beginPath();
    ctx.arc(-18, -1, 1.3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Container ID serial code (e.g. MSKU 918234 4 / 45G1)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
  ctx.font = '5px monospace';
  ctx.fillText(`${style.code.slice(0, 4)} ${(hash % 900000 + 100000)}`, 0, 6.5);

  // Yellow Hazmat Placard (Class 3 / Class 8)
  ctx.save();
  ctx.translate(-hl + 9, 0);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = '#eab308';
  ctx.fillRect(-2.5, -2.5, 5, 5);
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 0.5;
  ctx.strokeRect(-2.5, -2.5, 5, 5);
  ctx.restore();

  // Subtle weather rust patches on roof depressions
  if (hash % 2 === 0) {
    ctx.fillStyle = 'rgba(120, 53, 15, 0.45)';
    ctx.beginPath();
    ctx.ellipse(hl * 0.3, -2, 5, 3, 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function renderPropPalletStack(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  let hash = 0;
  for (let i = 0; i < prop.id.length; i++) hash = (hash * 31 + prop.id.charCodeAt(i)) >>> 0;
  const hasBoxes = (hash % 3) === 0;
  const hasDrums = (hash % 3) === 1;

  // Pallet base dimensions: 20x15
  const pw = 20;
  const ph = 15;
  const hx = -pw / 2;
  const hy = -ph / 2;

  if (prop.isBroken) {
    // Smashed wood pallet debris
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.ellipse(0, 0, 12, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Splintered planks
    ctx.fillStyle = '#78350f';
    ctx.fillRect(-8, -4, 16, 2);
    ctx.fillRect(-5, 2, 12, 2.2);

    ctx.save();
    ctx.rotate(0.5);
    ctx.fillStyle = '#b45309';
    ctx.fillRect(-7, -2, 14, 2);
    ctx.restore();

    ctx.save();
    ctx.rotate(-0.4);
    ctx.fillStyle = '#92400e';
    ctx.fillRect(-9, 1, 15, 2);
    ctx.restore();

    // Broken wooden blocks
    ctx.fillStyle = '#451a03';
    ctx.fillRect(-6, -6, 3, 3);
    ctx.fillRect(4, 3, 3, 3);
    return;
  }

  // 1. Soft Ground Drop Shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
  ctx.beginPath();
  ctx.roundRect(hx + 2.5, hy + 3.5, pw + 2, ph + 2.5, 2);
  ctx.fill();

  // 2. Bottom Runners (3 лыжи поддона)
  ctx.fillStyle = '#451a03';
  ctx.fillRect(hx, hy + 0.5, pw, 2.2);
  ctx.fillRect(hx, hy + ph / 2 - 1.1, pw, 2.2);
  ctx.fillRect(hx, hy + ph - 2.7, pw, 2.2);

  // 3. 9 Wooden Spacer Blocks (бобышки) with grain and nail dots
  const blockW = 3.2;
  const blockH = 2.8;
  const blockX = [hx + 0.5, hx + pw / 2 - blockW / 2, hx + pw - blockW - 0.5];
  const blockY = [hy + 0.5, hy + ph / 2 - blockH / 2, hy + ph - blockH - 0.5];

  ctx.fillStyle = '#78350f';
  blockX.forEach(bx => {
    blockY.forEach(by => {
      ctx.fillRect(bx, by, blockW, blockH);
      ctx.fillStyle = '#1c1917';
      ctx.fillRect(bx + blockW / 2 - 0.4, by + blockH / 2 - 0.4, 0.8, 0.8);
      ctx.fillStyle = '#78350f';
    });
  });

  // 4. 5 Top Deckboards (доски настила) with authentic pine wood hues
  const deckColors = ['#92400e', '#a16207', '#854d0e', '#b45309', '#78350f'];
  const boardH = (ph - 3) / 5;
  for (let i = 0; i < 5; i++) {
    const by = hy + 0.5 + i * (boardH + 0.5);
    ctx.fillStyle = deckColors[(i + hash) % deckColors.length];
    ctx.fillRect(hx, by, pw, boardH);

    // Fine wood grain highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.fillRect(hx, by, pw, 0.6);

    // Countersunk nail pairs on ends
    ctx.fillStyle = '#1c1917';
    ctx.fillRect(hx + 1.2, by + boardH / 2 - 0.4, 0.7, 0.7);
    ctx.fillRect(hx + pw - 1.9, by + boardH / 2 - 0.4, 0.7, 0.7);
  }

  // EPAL / EUR Brand Stamp on corner block
  ctx.strokeStyle = '#291104';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.ellipse(hx + 3, hy + 2.2, 1.8, 1.1, 0, 0, Math.PI * 2);
  ctx.stroke();

  if (hasBoxes) {
    // Cardboard boxes wrapped in stretch film with shiny membrane
    ctx.fillStyle = '#d97706';
    ctx.fillRect(hx + 2, hy + 1.5, pw - 4, ph - 3);
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 0.9;
    ctx.strokeRect(hx + 2, hy + 1.5, pw - 4, ph - 3);

    // Center box seam
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(hx + pw / 2, hy + 1.5);
    ctx.lineTo(hx + pw / 2, hy + ph - 1.5);
    ctx.stroke();

    // High-tension yellow polypropylene strapping bands
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(hx + 6, hy + 1.5); ctx.lineTo(hx + 6, hy + ph - 1.5);
    ctx.moveTo(hx + pw - 6, hy + 1.5); ctx.lineTo(hx + pw - 6, hy + ph - 1.5);
    ctx.stroke();

    // Stretch film specular gloss sheen
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.beginPath();
    ctx.moveTo(hx + 3, hy + 3);
    ctx.lineTo(hx + pw - 5, hy + 3);
    ctx.lineTo(hx + pw - 8, hy + 6);
    ctx.lineTo(hx + 3, hy + 6);
    ctx.closePath();
    ctx.fill();

    // Red Fragile handling label
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(hx + 4, hy + ph / 2 - 1.5, 3, 3);
  } else if (hasDrums) {
    // 4 tightly strapped industrial 200L chemical barrels
    const drumColors = ['#1e3a8a', '#15803d', '#dc2626', '#334155'];
    const drumCol = drumColors[hash % drumColors.length];
    const centers: [number, number][] = [
      [hx + 5.5, hy + 4.2],
      [hx + pw - 5.5, hy + 4.2],
      [hx + 5.5, hy + ph - 4.2],
      [hx + pw - 5.5, hy + ph - 4.2]
    ];

    centers.forEach(([dx, dy]) => {
      // Drum cylinder top
      ctx.fillStyle = drumCol;
      ctx.beginPath();
      ctx.arc(dx, dy, 3.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 0.8;
      ctx.stroke();

      // Top chime rim
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.arc(dx, dy, 3.2, 0, Math.PI * 2);
      ctx.stroke();

      // 2" bung cap
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.arc(dx + 1.4, dy - 1.2, 0.7, 0, Math.PI * 2);
      ctx.fill();
    });

    // Ratchet cargo strap holding drums
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(hx + 1, hy + ph / 2);
    ctx.lineTo(hx + pw - 1, hy + ph / 2);
    ctx.stroke();
  }
}

export function renderPropIndustrialTank(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  const tw = 44;
  const th = 22;
  const hx = -tw / 2;
  const hy = -th / 2;

  if (prop.isBroken) {
    // Ruptured fuel tank with oil slick
    ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 26, 16, 0.1, 0, Math.PI * 2);
    ctx.fill();

    // Twisted metal shell
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.roundRect(hx, hy + 2, tw - 4, th - 4, 6);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Ripped jagged hole
    ctx.fillStyle = '#09090b';
    ctx.beginPath();
    ctx.ellipse(0, 0, 8, 4, 0.2, 0, Math.PI * 2);
    ctx.fill();

    // Scorch / fire soot
    ctx.fillStyle = 'rgba(234, 88, 12, 0.3)';
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  // 1. Concrete Support Saddles (2 массивных ложемента — 3D shadow cast in unified shadow lightmap)
  ctx.fillStyle = '#475569';
  const saddleW = 7;
  const saddleH = th + 4;
  [-tw / 2 + 6, tw / 2 - 13].forEach(sx => {
    ctx.fillRect(sx, hy - 2, saddleW, saddleH);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.0;
    ctx.strokeRect(sx, hy - 2, saddleW, saddleH);

    // Steel anchor straps (хомуты) with hex bolts
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(sx + 1.5, hy - 2.5, 4, 1.2);
    ctx.fillRect(sx + 1.5, hy + th + 1.3, 4, 1.2);
  });

  // 3. Cylindrical Steel Body with Torispherical Dished Heads (выпуклые эллиптические днища)
  ctx.fillStyle = '#64748b';
  ctx.beginPath();
  ctx.roundRect(hx, hy, tw, th, 10);
  ctx.fill();
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // 4. Volumetric Cylindrical Gradient Highlight (верхний световой блик и нижняя тень)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.fillRect(hx + 5, hy + 2.5, tw - 10, 3.5);

  ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
  ctx.fillRect(hx + 5, hy + th - 6, tw - 10, 3.8);

  // 5. Circumferential Reinforcing Rings & Double Weld Seams
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 1.2;
  [-8, 0, 8].forEach(rx => {
    ctx.beginPath();
    ctx.moveTo(rx, hy);
    ctx.lineTo(rx, hy + th);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(rx + 1, hy);
    ctx.lineTo(rx + 1, hy + th);
    ctx.stroke();
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.2;
  });

  // 6. Top Inspection Manhole Dome with Bolted Flange Ring (люк-лаз с 8 болтами)
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.arc(0, 0, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 0.9;
  ctx.stroke();

  // Flange bolt studs
  ctx.fillStyle = '#94a3b8';
  for (let a = 0; a < Math.PI * 2; a += Math.PI / 4) {
    ctx.fillRect(Math.cos(a) * 3.8 - 0.5, Math.sin(a) * 3.8 - 0.5, 1.0, 1.0);
  }

  // Pressure relief valve & breather hood
  ctx.fillStyle = '#eab308';
  ctx.fillRect(-1.2, -1.2, 2.4, 2.4);

  // 7. Steel Safety Catwalk (желтый трап обслуживания с ограждением)
  ctx.strokeStyle = '#ca8a04';
  ctx.lineWidth = 1.0;
  ctx.strokeRect(hx + 8, hy - 4.5, tw - 16, 3);
  ctx.fillStyle = 'rgba(234, 179, 8, 0.15)';
  ctx.fillRect(hx + 8, hy - 4.5, tw - 16, 3);

  // 8. Bright Red Industrial Warning Sign: "ОГНЕОПАСНО"
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(hx + 10, hy + 11.5, tw - 20, 6.5);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 0.6;
  ctx.strokeRect(hx + 10, hy + 11.5, tw - 20, 6.5);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 5px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ОГНЕОПАСНО', 0, hy + 15);

  // NFPA 704 Diamond Placard on left flank
  ctx.save();
  ctx.translate(hx + 6, 0);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(-2, -2, 4, 4);
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 0.5;
  ctx.strokeRect(-2, -2, 4, 4);
  ctx.restore();
}

export function renderPropSiloTank(ctx: CanvasRenderingContext2D, _prop: StreetProp) {
  const radius = 16;

  // 1. Heavy Octagonal Concrete Foundation Pad (3D shadow cast in unified shadow lightmap)
  ctx.fillStyle = '#475569';
  ctx.beginPath();
  ctx.arc(0, 0, radius + 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // 3. Cylindrical Silo Steel Tank Shell
  ctx.fillStyle = '#94a3b8';
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // 4. Conical Segmented Roof with 8 Radial Seams
  for (let a = 0; a < Math.PI * 2; a += Math.PI / 4) {
    const cosA = Math.cos(a);
    const sinA = Math.sin(a);
    const nextA = a + Math.PI / 4;
    const cosNext = Math.cos(nextA);
    const sinNext = Math.sin(nextA);

    // Dynamic conical facet shading
    const shade = (sinA + 1) / 2;
    ctx.fillStyle = `rgba(30, 41, 59, ${0.15 + shade * 0.25})`;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(cosA * radius, sinA * radius);
    ctx.lineTo(cosNext * radius, sinNext * radius);
    ctx.closePath();
    ctx.fill();

    // Weld seam rib
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(cosA * radius, sinA * radius);
    ctx.stroke();
  }

  // 5. Center Cyclone Dust Filter / Exhaust Cowl
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.arc(0, 0, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1.0;
  ctx.stroke();

  // Central exhaust hatch
  ctx.fillStyle = '#475569';
  ctx.beginPath();
  ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
  ctx.fill();

  // 6. Yellow Circular Roof Safety Handrail
  ctx.strokeStyle = '#eab308';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.arc(0, 0, radius - 1.5, 0, Math.PI * 1.85);
  ctx.stroke();

  // 7. Caged Access Ladder on Side with Safety Hoops (дуги безопасности)
  ctx.fillStyle = '#ca8a04';
  ctx.fillRect(-radius - 1.5, -4, 3, 8);
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 0.8;
  ctx.strokeRect(-radius - 1.5, -4, 3, 8);

  // Ladder rungs
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 0.6;
  for (let y = -3; y <= 3; y += 2) {
    ctx.beginPath();
    ctx.moveTo(-radius - 1.5, y);
    ctx.lineTo(-radius + 1.5, y);
    ctx.stroke();
  }

  // 8. Pneumatic Loading Pipe with brass Storz coupling
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(radius - 2.5, -2, 4, 4);
  ctx.fillStyle = '#d97706';
  ctx.fillRect(radius + 1, -1.2, 2, 2.4);
}

export function renderPropCableSpool(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  const r = 9;

  if (prop.isBroken) {
    // Smashed wooden drum with loose uncoiled cable
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.ellipse(0, 0, 11, 7, 0.3, 0, Math.PI * 2);
    ctx.fill();

    // Broken wooden planks
    ctx.fillStyle = '#78350f';
    ctx.fillRect(-8, -3, 16, 3);
    ctx.fillRect(-6, 2, 12, 2.5);

    // Spilled cable coils
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.arc(2, 1, 7, 0, Math.PI * 1.6);
    ctx.stroke();
    return;
  }

  // 1. Soft Ground Drop Shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
  ctx.beginPath();
  ctx.arc(2.8, 3.2, r + 0.5, 0, Math.PI * 2);
  ctx.fill();

  // 2. Circular Wooden Flange with Plank Grooves (щека барабана)
  ctx.fillStyle = '#78350f';
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();

  // Steel perimeter rim tire band (защитный стальной обод)
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Radial wood plank joint lines
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 0.8;
  for (let x = -r + 2.5; x <= r - 2.5; x += 3.2) {
    const ySpan = Math.sqrt(Math.max(0, r * r - x * x));
    ctx.beginPath();
    ctx.moveTo(x, -ySpan);
    ctx.lineTo(x, ySpan);
    ctx.stroke();
  }

  // 3. Wound Heavy High-Voltage Armored Cable (концентрические витки черного кабеля)
  ctx.fillStyle = '#18181b';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.68, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#09090b';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  // Cable coil specular ridges
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.55, 0, Math.PI * 2);
  ctx.stroke();

  // 4. Central Steel Arbor Hole & Spindle Reinforcing Plate
  ctx.fillStyle = '#94a3b8';
  ctx.beginPath();
  ctx.arc(0, 0, 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 0.9;
  ctx.stroke();

  // Center hollow bore hole
  ctx.fillStyle = '#09090b';
  ctx.beginPath();
  ctx.arc(0, 0, 1.4, 0, Math.PI * 2);
  ctx.fill();

  // 6 Tie-rod bolt nuts around perimeter
  ctx.fillStyle = '#cbd5e1';
  for (let a = 0; a < Math.PI * 2; a += Math.PI / 3) {
    ctx.fillRect(Math.cos(a) * (r * 0.78) - 0.5, Math.sin(a) * (r * 0.78) - 0.5, 1.0, 1.0);
  }

  // Factory Rolling Direction Arrow Stencil
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.42, 0.3, 1.6);
  ctx.stroke();
}

export function renderPropConcreteFencePO2(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  // Deterministic seed for unique concrete aggregate and micro-cracking
  let hash = 0;
  const idStr = prop.id || 'po2';
  for (let i = 0; i < idStr.length; i++) hash = (hash * 31 + idStr.charCodeAt(i)) >>> 0;

  const fw = 38; // 38px seamlessly aligns with 38px placement intervals in map.json
  const hx = -fw / 2; // -19

  if (prop.isBroken) {
    // Smashed ПО-2 concrete fence with exposed rusted rebar mesh and rubble
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.fillRect(hx + 2, 4, fw - 2, 10);

    // Foundation cups still standing, chipped
    ctx.fillStyle = '#44403c';
    ctx.fillRect(hx - 1, -4, 7, 14);
    ctx.fillRect(hx + fw - 6, -4, 7, 14);

    // Left fractured slab chunk
    ctx.fillStyle = '#78716c';
    ctx.beginPath();
    ctx.moveTo(hx, -3);
    ctx.lineTo(hx + 14, -4);
    ctx.lineTo(hx + 10, 8);
    ctx.lineTo(hx, 6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#292524';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Internal aggregate texture in fracture
    ctx.fillStyle = '#a8a29e';
    ctx.beginPath();
    ctx.moveTo(hx + 14, -4);
    ctx.lineTo(hx + 10, 8);
    ctx.lineTo(hx + 8, 8);
    ctx.lineTo(hx + 12, -4);
    ctx.closePath();
    ctx.fill();

    // Right fractured slab chunk tilting
    ctx.save();
    ctx.translate(hx + fw - 8, 3);
    ctx.rotate(0.22);
    ctx.fillStyle = '#57534e';
    ctx.fillRect(-12, -7, 14, 11);
    ctx.strokeStyle = '#292524';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(-12, -7, 14, 11);

    // Diamond relief fragment on right chunk
    ctx.fillStyle = '#d6d3d1';
    ctx.beginPath();
    ctx.moveTo(-6, -4);
    ctx.lineTo(-3, -1);
    ctx.lineTo(-9, -1);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#1c1917';
    ctx.beginPath();
    ctx.moveTo(-6, 2);
    ctx.lineTo(-3, -1);
    ctx.lineTo(-9, -1);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Twisted exposed rusted rebar mesh (арматурный каркас ГОСТ)
    ctx.strokeStyle = '#b45309';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    // Longitudinal rebar
    ctx.moveTo(hx + 8, -1); ctx.lineTo(hx + 18, -3); ctx.lineTo(hx + 24, 0);
    ctx.moveTo(hx + 9, 3); ctx.lineTo(hx + 17, 2); ctx.lineTo(hx + 23, 5);
    ctx.moveTo(hx + 7, 6); ctx.lineTo(hx + 19, 7); ctx.lineTo(hx + 25, 4);
    // Vertical wire ties
    ctx.moveTo(hx + 13, -3); ctx.lineTo(hx + 14, 7);
    ctx.moveTo(hx + 18, -2); ctx.lineTo(hx + 19, 8);
    ctx.moveTo(hx + 22, -1); ctx.lineTo(hx + 22, 6);
    ctx.stroke();

    // Fallen coiled razor wire
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.ellipse(hx + 16, 5, 6, 3, 0.4, 0, Math.PI * 2);
    ctx.stroke();

    // Scattered concrete rubble rocks on ground with shadows
    const rubbles = [
      { x: hx + 11, y: 7, rx: 2.2, ry: 1.6 },
      { x: hx + 16, y: 9, rx: 3.0, ry: 2.1 },
      { x: hx + 21, y: 6, rx: 1.8, ry: 1.4 },
      { x: hx + 7, y: 9, rx: 2.5, ry: 1.7 },
    ];
    rubbles.forEach(r => {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
      ctx.fillRect(r.x + 1, r.y + 1, r.rx * 2, r.ry * 2);
      ctx.fillStyle = '#a8a29e';
      ctx.fillRect(r.x, r.y, r.rx * 2, r.ry * 2);
      ctx.strokeStyle = '#292524';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(r.x, r.y, r.rx * 2, r.ry * 2);
    });
    return;
  }

  // --- INTACT HIGH-FIDELITY 2.5D ПО-2 CONCRETE FENCE ---
  // (3D extruded fence shadow is rendered in unified shadow lightmap)

  // 2. Heavy Foundation Shoes ("Стаканы" ФО-2) at both joins
  renderConcreteShoe(ctx, hx - 1, -5.5, 7.5, 17, hash);
  renderConcreteShoe(ctx, hx + fw - 6.5, -5.5, 7.5, 17, hash + 17);

  // 3. Main Precast Concrete Slab Base Panel (Плита ПО-2)
  // Panel face spans from y = -4.5 to y = +8.5 (13px vertical height)
  const py = -4.5;
  const ph = 13.0;

  // Weathered concrete base tone
  ctx.fillStyle = '#78716c';
  ctx.fillRect(hx + 2, py, fw - 4, ph);

  // Concrete texture: deterministic aggregate gravel speckles
  const speckleCount = 14;
  for (let s = 0; s < speckleCount; s++) {
    const sx = hx + 3 + ((hash * (s + 1) * 7) % (fw - 8));
    const sy = py + 1 + ((hash * (s + 3) * 11) % (ph - 2));
    ctx.fillStyle = s % 2 === 0 ? '#44403c' : '#e7e5e4';
    ctx.fillRect(sx, sy, 0.9, 0.9);
  }

  // Bottom moisture & grime gradient (грунтовая сырость и мох)
  ctx.fillStyle = 'rgba(28, 25, 23, 0.42)';
  ctx.fillRect(hx + 2, py + ph - 2.5, fw - 4, 2.5);
  ctx.fillStyle = 'rgba(20, 83, 45, 0.25)'; // faint moss tint
  ctx.fillRect(hx + 2, py + ph - 1.2, fw - 4, 1.2);

  // Concrete perimeter bevel border & chamfer
  ctx.strokeStyle = '#292524';
  ctx.lineWidth = 1.1;
  ctx.strokeRect(hx + 2, py, fw - 4, ph);

  // Top cap beam highlight (верхний торец плиты)
  ctx.fillStyle = '#e7e5e4';
  ctx.fillRect(hx + 2, py, fw - 4, 1.3);

  // 4. THE ICONIC ПО-2 DIAMOND PYRAMID RELIEF (Ромбики ПО-2 «Алмазная грань»)
  // 4 prominent diamond pyramid units across the panel
  const diamondCount = 4;
  const diamondAreaW = fw - 10;
  const diamondW = diamondAreaW / diamondCount;
  const diamondH = 8.8;
  const startX = hx + 5;
  const centerFaceY = py + 2.2 + diamondH / 2;

  for (let i = 0; i < diamondCount; i++) {
    const dcx = startX + i * diamondW + diamondW / 2;
    const dcy = centerFaceY;
    const rx = diamondW / 2 - 0.35;
    const ry = diamondH / 2 - 0.2;

    // Recessed border groove around each diamond
    ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
    ctx.fillRect(dcx - rx - 0.4, dcy - ry - 0.4, rx * 2 + 0.8, ry * 2 + 0.8);

    // Top-North facet (Facing sky/sunlight -> Highest brightness)
    ctx.fillStyle = '#f1f5f9';
    ctx.beginPath();
    ctx.moveTo(dcx, dcy);
    ctx.lineTo(dcx - rx, dcy);
    ctx.lineTo(dcx, dcy - ry);
    ctx.lineTo(dcx + rx, dcy);
    ctx.closePath();
    ctx.fill();

    // Left-West facet (Indirect illumination)
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.moveTo(dcx, dcy);
    ctx.lineTo(dcx - rx, dcy);
    ctx.lineTo(dcx, dcy - ry);
    ctx.closePath();
    ctx.fill();

    // Right-East facet (Soft twilight shadow)
    ctx.fillStyle = '#64748b';
    ctx.beginPath();
    ctx.moveTo(dcx, dcy);
    ctx.lineTo(dcx + rx, dcy);
    ctx.lineTo(dcx, dcy + ry);
    ctx.closePath();
    ctx.fill();

    // Bottom-South facet (Facing ground -> Deep cast shadow)
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.moveTo(dcx, dcy);
    ctx.lineTo(dcx - rx, dcy);
    ctx.lineTo(dcx, dcy + ry);
    ctx.lineTo(dcx + rx, dcy);
    ctx.closePath();
    ctx.fill();

    // Diamond Ridge Lines (Хребты пирамиды)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(dcx - rx, dcy);
    ctx.lineTo(dcx + rx, dcy);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(15, 23, 42, 0.5)';
    ctx.beginPath();
    ctx.moveTo(dcx, dcy - ry);
    ctx.lineTo(dcx, dcy + ry);
    ctx.stroke();

    // Sharp specular apex point
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(dcx - 0.4, dcy - 0.4, 0.8, 0.8);
  }

  // 5. Steel Rebar Lifting Loops (Монтажные петли) with Rust Runoff Stains
  [-7, 7].forEach(lx => {
    // Protruding steel rebar eye on top beam
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(lx, py - 0.2, 1.5, Math.PI, 0);
    ctx.stroke();

    // Realistic vertical rust stains trickling down the diamond face
    ctx.fillStyle = 'rgba(180, 83, 9, 0.65)';
    ctx.fillRect(lx - 0.7, py + 0.8, 1.4, 3.8);
    ctx.fillStyle = 'rgba(120, 53, 15, 0.35)';
    ctx.fillRect(lx - 0.5, py + 4.2, 1.0, 3.5);
  });

  // 6. Angled Steel Brackets & Spiral Razor Wire ("Егоза" АКЛ) on Top Edge
  [-11, 0, 11].forEach(bx => {
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(bx, py + 0.5);
    ctx.lineTo(bx + 1.8, py - 4.5);
    ctx.stroke();

    // Bracket galvanized highlight
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(bx + 0.4, py + 0.5);
    ctx.lineTo(bx + 2.0, py - 4.2);
    ctx.stroke();
  });

  // Dual-strand high-tensile guide wires
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(hx - 1, py - 4.2);
  ctx.lineTo(hx + fw + 1, py - 4.2);
  ctx.moveTo(hx - 1, py - 2.4);
  ctx.lineTo(hx + fw + 1, py - 2.4);
  ctx.stroke();

  // Spiral Razor Wire Coils (АКЛ «Егоза» 3D спирали с лезвиями-шипами)
  for (let x = hx + 1; x < hx + fw - 1; x += 4.8) {
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.ellipse(x + 2.2, py - 3.2, 2.4, 1.6, 0.25, 0, Math.PI * 2);
    ctx.stroke();

    // Razor blade cross barbs
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(x + 1.2, py - 4.6);
    ctx.lineTo(x + 2.8, py - 1.8);
    ctx.moveTo(x + 2.8, py - 4.6);
    ctx.lineTo(x + 1.2, py - 1.8);
    ctx.stroke();
  }
}

function renderConcreteShoe(
  ctx: CanvasRenderingContext2D,
  x: number, y: number, w: number, h: number,
  seed: number
) {
  // Heavy Trapezoidal Foundation Cup (ФО-2 «Стакан»)
  ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
  ctx.fillRect(x + 1, y + 2, w, h);

  // Main concrete block body
  ctx.fillStyle = '#57534e';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#1c1917';
  ctx.lineWidth = 1.0;
  ctx.strokeRect(x, y, w, h);

  // Concrete top bevel chamfer
  ctx.fillStyle = '#a8a29e';
  ctx.fillRect(x + 0.5, y + 0.5, w - 1, 1.2);

  // Left bevel highlight
  ctx.fillStyle = '#78716c';
  ctx.fillRect(x + 0.5, y + 1.7, 1.0, h - 3);

  // Right bevel shadow
  ctx.fillStyle = '#292524';
  ctx.fillRect(x + w - 1.5, y + 1.7, 1.0, h - 3);

  // Center vertical recessed panel slot (паз для фиксации плиты ПО-2)
  ctx.fillStyle = '#1c1917';
  ctx.fillRect(x + w / 2 - 0.9, y + 1.5, 1.8, h - 3);

  // Concrete aggregate speckles on shoe
  ctx.fillStyle = seed % 2 === 0 ? '#1c1917' : '#d6d3d1';
  ctx.fillRect(x + 1.5, y + 3, 0.8, 0.8);
  ctx.fillRect(x + w - 2.5, y + h - 4, 0.8, 0.8);
}

export function renderPropSecurityBarrier(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  if (prop.isBroken) {
    // Smashed barrier with bent boom arm
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(-4, 3, 18, 5);

    // Dented yellow pedestal
    ctx.fillStyle = '#ca8a04';
    ctx.fillRect(-4, -4, 8, 8);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(-4, -4, 8, 8);

    // Bent / snapped boom arm
    ctx.save();
    ctx.rotate(0.6);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, -1.5, 12, 3);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(4, -1.5, 3, 3);
    ctx.fillRect(9, -1.5, 3, 3);
    ctx.restore();

    // Broken end lying on ground
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(8, 4, 10, 3);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(11, 4, 3, 3);
    return;
  }

  // 1. Control Pedestal (Тумба автоматического шлагбаума — 3D shadow cast in unified shadow lightmap)
  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.roundRect(-4.5, -4.5, 9, 9, 2);
  ctx.fill();
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Ventilation louvers & service lock
  ctx.fillStyle = '#78350f';
  ctx.fillRect(-3, -2, 6, 0.8);
  ctx.fillRect(-3, 0, 6, 0.8);
  ctx.fillRect(-3, 2, 6, 0.8);

  // Flashing Warning LED Beacon on top
  ctx.fillStyle = '#ef4444';
  ctx.beginPath();
  ctx.arc(-2, -2, 1.3, 0, Math.PI * 2);
  ctx.fill();

  // Side mini dual traffic light (Red / Green LEDs)
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-5.5, -2.5, 1.5, 5);
  ctx.fillStyle = '#ef4444';
  ctx.fillRect(-5.3, -2, 1.1, 1.8);
  ctx.fillStyle = '#22c55e';
  ctx.fillRect(-5.3, 0.4, 1.1, 1.8);

  // 3. Rotating Pivot Mechanism Hub
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(0, 0, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  // 4. Aluminum Boom Arm (Стрела шлагбаума) with 45° Red & White Reflective Chevrons
  const armLen = 26;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, -1.8, armLen, 3.6);
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 0.8;
  ctx.strokeRect(0, -1.8, armLen, 3.6);

  // Bottom rubber cushion strip
  ctx.fillStyle = '#09090b';
  ctx.fillRect(0, 1.2, armLen, 0.8);

  // High-visibility retroreflective red chevrons
  ctx.fillStyle = '#dc2626';
  for (let x = 3.5; x < armLen - 1; x += 5.5) {
    ctx.fillRect(x, -1.8, 3.0, 3.0);
  }

  // 5. Centered Round Retroreflective "СТОП" Sign
  const signX = armLen * 0.52;
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.arc(signX, 0, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 3.5px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('СТОП', signX, 0.2);
}

export function renderPropIndustrialFloodlight(ctx: CanvasRenderingContext2D, _prop: StreetProp) {
  // 1. Concrete 4-Bolt Foundation Pad (3D mast shadow cast in unified shadow lightmap)
  ctx.fillStyle = '#475569';
  ctx.fillRect(-6, -6, 12, 12);
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(-6, -6, 12, 12);

  // Zinc-plated foundation anchor bolts
  ctx.fillStyle = '#cbd5e1';
  [[-4.5, -4.5], [4.5, -4.5], [-4.5, 4.5], [4.5, 4.5]].forEach(([bx, by]) => {
    ctx.fillRect(bx - 0.7, by - 0.7, 1.4, 1.4);
  });

  // 3. Heavy 4-Legged Open Lattice Steel Truss Tower (Решётчатая опора мачты)
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(-4.5, -4.5, 9, 9);
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(-4.5, -4.5, 9, 9);

  // Diagonal X-Lacing (диагональные ферменные раскосы)
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(-4.5, -4.5); ctx.lineTo(4.5, 4.5);
  ctx.moveTo(4.5, -4.5); ctx.lineTo(-4.5, 4.5);
  ctx.stroke();

  // Central power conduit & junction box
  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
  ctx.fill();

  // 4. Quad Stadium-Grade Industrial LED Floodlights (Блок из 4 мощных прожекторов)
  const lamps: [number, number][] = [
    [-4.5, -4.5], [4.5, -4.5],
    [-4.5, 4.5], [4.5, 4.5]
  ];

  lamps.forEach(([lx, ly]) => {
    // Die-cast aluminum cooling fin pod
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(lx, ly, 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // High-output phosphor emitter & optic reflector
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(lx, ly, 1.7, 0, Math.PI * 2);
    ctx.fill();

    // Center bright LED glint
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(lx, ly, 0.8, 0, Math.PI * 2);
    ctx.fill();
  });
}

export function renderPropIndustrialTires(ctx: CanvasRenderingContext2D, _prop: StreetProp) {
  const r = 10;

  // 1. Soft Ground Drop Shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.beginPath();
  ctx.arc(3.5, 3.5, r + 0.5, 0, Math.PI * 2);
  ctx.fill();

  // 2. Giant OTR (Off-The-Road) Tire Profile
  ctx.fillStyle = '#18181b';
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#09090b';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // 3. Deep Chevron V-Shaped Rock Lug Tread Grooves (протектор карьерного самосвала)
  ctx.strokeStyle = '#27272a';
  ctx.lineWidth = 1.6;
  for (let a = 0; a < Math.PI * 2; a += Math.PI / 6) {
    const cosA = Math.cos(a);
    const sinA = Math.sin(a);
    ctx.beginPath();
    ctx.moveTo(cosA * (r * 0.55), sinA * (r * 0.55));
    ctx.lineTo(cosA * r, sinA * r);
    ctx.stroke();

    // Tread block specular dust edge
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(cosA * (r * 0.6), sinA * (r * 0.6));
    ctx.lineTo(cosA * (r * 0.95), sinA * (r * 0.95));
    ctx.stroke();
    ctx.strokeStyle = '#27272a';
    ctx.lineWidth = 1.6;
  }

  // 4. Heavy Sidewall Shoulder with Embossed Markings
  ctx.fillStyle = '#27272a';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#09090b';
  ctx.lineWidth = 1.0;
  ctx.stroke();

  // Deep Rim Center Hollow (отверстие для обода и посадочное кольцо)
  ctx.fillStyle = '#09090b';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.28, 0, Math.PI * 2);
  ctx.fill();
}

export function renderPropScrapPile(ctx: CanvasRenderingContext2D, _prop: StreetProp) {
  // 1. Soft Ground Drop Shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
  ctx.beginPath();
  ctx.ellipse(2.5, 2.5, 15, 12, 0.15, 0, Math.PI * 2);
  ctx.fill();

  // 2. Base Mound (weathered dark iron oxide & rust dirt)
  ctx.fillStyle = '#3f1a05';
  ctx.beginPath();
  ctx.ellipse(0, 0, 13.5, 10.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // 3. Jumbled Heavy Industrial I-Beams (двутавры) with flange cutouts
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.moveTo(-11, -5); ctx.lineTo(9, 7);
  ctx.moveTo(-8, 8); ctx.lineTo(10, -5);
  ctx.stroke();

  // Highlight along I-beam web
  ctx.strokeStyle = '#d97706';
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  ctx.moveTo(-10, -4); ctx.lineTo(8, 6);
  ctx.stroke();

  // 4. Cut Hollow Steel Pipes with oxidized ends
  ctx.strokeStyle = '#92400e';
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(-6, -9); ctx.lineTo(7, 9);
  ctx.moveTo(-10, 2); ctx.lineTo(11, 1);
  ctx.stroke();

  // Hollow pipe end lips
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(-6, -9, 1.5, 0, Math.PI * 2);
  ctx.arc(11, 1, 1.5, 0, Math.PI * 2);
  ctx.fill();

  // 5. Tangled Coils of Concrete Reinforcement Rebar & Twisted Sheet Metal
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.arc(0, 0, 4.5, 0, Math.PI * 1.8);
  ctx.stroke();

  ctx.strokeStyle = '#b45309';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.arc(-2, 2, 6, 0.5, Math.PI * 2.2);
  ctx.stroke();
}

export function renderPropIndustrialSign(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  let hash = 0;
  for (let i = 0; i < prop.id.length; i++) hash = (hash * 31 + prop.id.charCodeAt(i)) >>> 0;

  const signs = [
    { text: 'ВЪЕЗД ПО ПРОПУСКАМ', sub: 'КПП №1 • ДОСМОТР', bg: '#1e293b', fg: '#f8fafc', border: '#eab308' },
    { text: 'ЗОНА ПОГРУЗКИ', sub: 'СКОРОСТЬ 10 КМ/Ч', bg: '#eab308', fg: '#09090b', border: '#ca8a04' },
    { text: 'НЕ КУРИТЬ! ОГНЕОПАСНО', sub: 'ГАЗ • ГСМ • ТЕРМИНАЛ', bg: '#dc2626', fg: '#ffffff', border: '#991b1b' },
    { text: 'ОПАСНАЯ ЗОНА', sub: 'РАБОТАЕТ АВТОКРАН', bg: '#ffffff', fg: '#dc2626', border: '#dc2626' },
  ];
  const s = signs[hash % signs.length];

  // 1. Soft Ground Drop Shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
  ctx.fillRect(-9, 3.5, 18, 5.5);

  // 2. Galvanized Steel Twin Pipe Posts with Base Mounting Flanges
  ctx.fillStyle = '#64748b';
  ctx.fillRect(-7, -4.5, 2, 9);
  ctx.fillRect(5, -4.5, 2, 9);
  ctx.fillStyle = '#334155';
  ctx.fillRect(-8, 3.5, 4, 1.2);
  ctx.fillRect(4, 3.5, 4, 1.2);

  // 3. Enameled Aluminum Signboard Panel with Rounded Corners
  ctx.fillStyle = s.bg;
  ctx.beginPath();
  ctx.roundRect(-10.5, -4.8, 21, 9.6, 2);
  ctx.fill();
  ctx.strokeStyle = s.border;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // 4. Yellow-Black Hazard Chevron Border across top and bottom
  ctx.fillStyle = '#000000';
  ctx.fillRect(-10.5, -4.8, 21, 1.4);
  ctx.fillStyle = '#eab308';
  for (let x = -10; x < 10; x += 3.5) {
    ctx.fillRect(x, -4.8, 1.8, 1.4);
  }

  // 5. Crisp Cyrillic Warning Typography
  ctx.fillStyle = s.fg;
  ctx.font = 'bold 3.6px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(s.text, 0, -0.6);

  ctx.font = 'bold 2.4px sans-serif';
  ctx.fillText(s.sub, 0, 2.6);

  // Mounting rivet heads
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(-9.5, -3.5, 0.8, 0.8);
  ctx.fillRect(8.7, -3.5, 0.8, 0.8);
}

export function renderPropIndustrialPipe(ctx: CanvasRenderingContext2D, _prop: StreetProp) {
  const len = 34;
  const hx = -len / 2;

  // 1. Soft Ground Drop Shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
  ctx.fillRect(hx + 2, 4, len, 6.5);

  // 2. Overhead Welded Steel Support Portal Frame (желтая П-образная опора)
  ctx.fillStyle = '#eab308';
  ctx.fillRect(hx + 1.5, -6.5, 3.2, 13);
  ctx.fillRect(hx + len - 4.7, -6.5, 3.2, 13);
  ctx.strokeStyle = '#ca8a04';
  ctx.lineWidth = 0.8;
  ctx.strokeRect(hx + 1.5, -6.5, 3.2, 13);
  ctx.strokeRect(hx + len - 4.7, -6.5, 3.2, 13);

  // 3. Twin Insulated Process Pipelines with Aluminum Jacketing (два изолированных трубопровода)
  // Pipe 1 (Top)
  ctx.fillStyle = '#64748b';
  ctx.fillRect(hx, -4.2, len, 3.8);
  // Pipe 2 (Bottom)
  ctx.fillRect(hx, 0.6, len, 3.8);

  // Specular reflection lines along pipe curvature
  ctx.fillStyle = 'rgba(255, 255, 255, 0.38)';
  ctx.fillRect(hx, -3.8, len, 1.1);
  ctx.fillRect(hx, 1.0, len, 1.1);

  // Dark underside shadow on cylinders
  ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
  ctx.fillRect(hx, -1.5, len, 1.1);
  ctx.fillRect(hx, 3.3, len, 1.1);

  // 4. Flanged High-Pressure Bolted Joint Couplings (фланцевые соединения)
  [-8, 0, 8].forEach(x => {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(x - 1.2, -5.2, 2.4, 10.6);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 0.6;
    ctx.strokeRect(x - 1.2, -5.2, 2.4, 10.6);
  });

  // 5. Standard Industrial Safety Color Identification Rings (ГОСТ маркировочные кольца)
  // Yellow ring (Flammable Gas / Fuel) with black arrows
  ctx.fillStyle = '#eab308';
  ctx.fillRect(hx + 6, -4.2, 3.5, 3.8);
  ctx.fillStyle = '#000000';
  ctx.fillRect(hx + 7.5, -2.8, 1.0, 1.0);

  // Blue ring (Coolant / Technical Water)
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(hx + len - 9.5, 0.6, 3.5, 3.8);

  // 6. Brass Pressure Gauge (Манометр) with dial face
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(hx + 11, -5.5, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ca8a04';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(hx + 11, -5.5);
  ctx.lineTo(hx + 12, -6.5);
  ctx.stroke();
}

export function renderPropPipelineSupport(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  const sub = prop.pipelineSubstance || 'water';
  const bandCol =
    sub === 'hot_water' || sub === 'steam'
      ? '#ea580c'
      : sub === 'coolant'
        ? '#0d9488'
        : sub === 'sewage'
          ? '#854d0e'
          : '#0284c7';
  const isPortal = prop.variant === 1;

  if (isPortal) {
    const halfSpan = Math.max(11, Math.min(24, (prop.pipeSpanWidth ?? 22) * 0.5));
    // Ground shadows for flanking gantry columns
    ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
    ctx.fillRect(-2.5, -halfSpan - 3.5, 8, 7.5);
    ctx.fillRect(-2.5, halfSpan - 3.0, 8, 7.5);
    ctx.fillRect(-1.5, -halfSpan, 6.5, halfSpan * 2);

    // Concrete pier footings & steel baseplates
    for (const side of [-1, 1]) {
      const cy = side * halfSpan;
      ctx.fillStyle = '#64748b';
      ctx.fillRect(-4.2, cy - 3.8, 8.4, 7.6);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 0.7;
      ctx.strokeRect(-4.2, cy - 3.8, 8.4, 7.6);
      // Yellow/black safety column cap
      ctx.fillStyle = '#eab308';
      ctx.fillRect(-2.8, cy - 2.6, 5.6, 5.2);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-1.4, cy - 1.4, 2.8, 2.8);
    }

    // Steel truss tie-beam bridging across the corridor
    ctx.fillStyle = '#475569';
    ctx.fillRect(-2.2, -halfSpan + 2, 4.4, halfSpan * 2 - 4);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 0.6;
    ctx.strokeRect(-2.2, -halfSpan + 2, 4.4, halfSpan * 2 - 4);

    // Central pipe saddle clamp + substance ring marker
    ctx.fillStyle = bandCol;
    ctx.fillRect(-2.8, -4.5, 5.6, 9);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-3.1, -5.0, 1.4, 10);
    ctx.fillRect(1.7, -5.0, 1.4, 10);
  } else {
    // Ground precast concrete sleeper pedestal (железобетонная опора П-типа)
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.fillRect(-3.5, -10.5, 9.5, 22.5);

    // Concrete saddle base
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(-4.2, -10, 8.4, 20);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(-3.4, -9.2, 3.0, 18.4);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(-4.2, -10, 8.4, 20);

    // Sliding steel saddle plate + dual U-bolts
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-2.2, -7.5, 4.4, 15);
    ctx.fillStyle = bandCol;
    ctx.fillRect(-1.5, -6.2, 3.0, 12.4);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(-2.8, -5.5, 1.0, 2.2);
    ctx.fillRect(1.8, -5.5, 1.0, 2.2);
    ctx.fillRect(-2.8, 3.3, 1.0, 2.2);
    ctx.fillRect(1.8, 3.3, 1.0, 2.2);
  }
}

export function renderPropPipelineValve(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  const sub = prop.pipelineSubstance || 'water';
  const valveCol =
    sub === 'hot_water' || sub === 'steam'
      ? '#ea580c'
      : sub === 'coolant'
        ? '#0d9488'
        : sub === 'sewage'
          ? '#854d0e'
          : '#0284c7';
  const wheelCol = sub === 'water' || sub === 'coolant' ? '#dc2626' : '#facc15';

  // Drop shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
  ctx.fillRect(-10.5, -9.5, 23, 21);

  // Concrete valve chamber curb (колодец задвижки)
  ctx.fillStyle = '#64748b';
  ctx.fillRect(-11, -10, 22, 20);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.0;
  ctx.strokeRect(-11, -10, 22, 20);

  // Recessed steel checker-plate pit interior
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(-8.5, -7.5, 17, 15);

  // Pipe stub through-line & heavy bolted flanges
  ctx.fillStyle = valveCol;
  ctx.fillRect(-10.5, -3.0, 21, 6.0);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.fillRect(-10.5, -2.4, 21, 1.4);

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-6.8, -4.6, 2.2, 9.2);
  ctx.fillRect(4.6, -4.6, 2.2, 9.2);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 0.6;
  ctx.strokeRect(-6.8, -4.6, 2.2, 9.2);
  ctx.strokeRect(4.6, -4.6, 2.2, 9.2);

  // Gate valve bonnet housing
  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.arc(0, 0, 4.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 0.7;
  ctx.stroke();

  // Spoked handwheel (штурвал задвижки)
  ctx.strokeStyle = wheelCol;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, 0, 3.8, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(-3.4, 0);
  ctx.lineTo(3.4, 0);
  ctx.moveTo(0, -3.4);
  ctx.lineTo(0, 3.4);
  ctx.stroke();
  ctx.fillStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.arc(0, 0, 1.1, 0, Math.PI * 2);
  ctx.fill();

  // Brass pressure gauge dial
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(6.5, -5.2, 2.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ca8a04';
  ctx.lineWidth = 0.75;
  ctx.stroke();
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(6.5, -5.2);
  ctx.lineTo(7.4, -6.1);
  ctx.stroke();
}

export function renderPropWaterStandpipe(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  if (prop.isBroken) {
    // Active broken standpipe leaking puddle + sheared column
    ctx.fillStyle = 'rgba(56, 189, 248, 0.36)';
    ctx.beginPath();
    ctx.ellipse(2, 1, 16, 13, 0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.55)';
    ctx.lineWidth = 0.9;
    ctx.stroke();

    // Sheared base flange
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.arc(0, 0, 3.8, 0, Math.PI * 2);
    ctx.fill();
    // Foaming pressurized core fountain
    ctx.fillStyle = '#bae6fd';
    ctx.beginPath();
    ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
    ctx.fill();

    // Toppled column body lying nearby
    ctx.save();
    ctx.translate(4, 2);
    ctx.rotate(0.65);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
    ctx.fillRect(0, -1.5, 13, 4.8);
    ctx.fillStyle = '#0369a1';
    ctx.fillRect(0, -2.1, 12.5, 4.2);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(10.5, -1.2, 3.0, 2.4);
    ctx.restore();
    return;
  }

  // Concrete splash apron + recessed drain grille under spout
  ctx.fillStyle = '#64748b';
  ctx.beginPath();
  ctx.ellipse(1.5, 0, 9.5, 8.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  // Slotted metal drip grate directly beneath spout (+X)
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(3.2, -3.4, 5.2, 6.8);
  ctx.fillStyle = '#475569';
  for (let gy = -2.4; gy <= 2.4; gy += 1.6) {
    ctx.fillRect(3.8, gy - 0.35, 4.0, 0.7);
  }

  // Shadow of standpipe column
  ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
  ctx.beginPath();
  ctx.ellipse(1.6, 2.0, 5.2, 5.0, 0, 0, Math.PI * 2);
  ctx.fill();

  // Hexagonal bolted mounting flange
  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.arc(0, 0, 4.6, 0, Math.PI * 2);
  ctx.fill();

  // Classic Soviet / municipal painted column housing (#0369a1 / #0f766e)
  ctx.fillStyle = '#0369a1';
  ctx.beginPath();
  ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.arc(-0.9, -0.9, 1.8, 0, Math.PI * 2);
  ctx.fill();

  // Top dome cap & inspection bolts
  ctx.fillStyle = '#0c4a6e';
  ctx.beginPath();
  ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
  ctx.fill();

  // Curved steel spout toward +X
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(2.0, -1.0, 5.0, 2.0);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(6.2, -1.2, 1.4, 2.4);

  // Side counterweighted pump lever arm (-Y)
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(-1.2, -6.4, 2.2, 4.4);
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.arc(-0.1, -6.6, 1.4, 0, Math.PI * 2);
  ctx.fill();
}

export function renderPropWaterTowerBase(ctx: CanvasRenderingContext2D, _prop: StreetProp) {
  // Apron shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
  ctx.beginPath();
  ctx.arc(4, 5, 19.5, 0, Math.PI * 2);
  ctx.fill();

  // Concrete circular footing slab
  ctx.fillStyle = '#64748b';
  ctx.beginPath();
  ctx.arc(0, 0, 18.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Brick/reinforced pedestal wall base
  ctx.fillStyle = '#475569';
  ctx.beginPath();
  ctx.arc(0, 0, 14.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 1.0;
  ctx.stroke();

  // Vertical insulated main riser + valve box beside footing
  ctx.fillStyle = '#0284c7';
  ctx.beginPath();
  ctx.arc(10.5, 8.0, 3.0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  // Steel maintenance doorway threshold
  ctx.fillStyle = '#334155';
  ctx.fillRect(-4.5, 12.2, 9.0, 4.2);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 0.7;
  ctx.strokeRect(-4.5, 12.2, 9.0, 4.2);
}

// --- VILLAGE & ATMOSPHERIC STEPPE PROPS ---

export function renderPropVillageWell(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  // 1. Soft Ground Shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
  ctx.beginPath();
  ctx.ellipse(4, 5, 20, 17, 0.1, 0, Math.PI * 2);
  ctx.fill();

  // 2. Surrounding Packed Dirt & Wet Earth Apron
  ctx.fillStyle = '#4a3319';
  ctx.beginPath();
  ctx.ellipse(0, 1, 19, 17, 0, 0, Math.PI * 2);
  ctx.fill();

  // Tiny moss tufts & pebbles around well perimeter
  ctx.fillStyle = '#3f6212';
  ctx.beginPath();
  ctx.arc(-15, -10, 2.2, 0, Math.PI * 2);
  ctx.arc(14, 12, 2.8, 0, Math.PI * 2);
  ctx.arc(-13, 11, 2.5, 0, Math.PI * 2);
  ctx.arc(16, -9, 2.0, 0, Math.PI * 2);
  ctx.fill();

  // 3. Heavy Weathered Oak Timber Platform (Настил из дубовых плах)
  ctx.fillStyle = '#2e1d13';
  ctx.fillRect(-15, -15, 30, 30);
  ctx.strokeStyle = '#180e07';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(-15, -15, 30, 30);

  // Individual weathered timber planks with wood grain and gaps
  const plankColors = ['#382416', '#422c1b', '#331f13', '#47301e', '#3a2517'];
  for (let i = 0; i < 5; i++) {
    const py = -14 + i * 5.6;
    ctx.fillStyle = plankColors[i % plankColors.length];
    ctx.fillRect(-14, py, 28, 5.0);

    // Plank gap divider
    ctx.strokeStyle = '#150c06';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(-14, py);
    ctx.lineTo(14, py);
    ctx.stroke();

    // Small square iron forged nails at plank ends
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-12.5, py + 1.8, 1.2, 1.2);
    ctx.fillRect(11.5, py + 1.8, 1.2, 1.2);
  }

  // Dark water splash puddle on the platform (wet glossy sheen)
  ctx.fillStyle = 'rgba(20, 12, 8, 0.65)';
  ctx.beginPath();
  ctx.ellipse(4, 5, 8, 5, 0.4, 0, Math.PI * 2);
  ctx.fill();

  // 4. Log Wellhead (Бревенчатый сруб колодца «в обло» с выступающими венцами)
  // Main inner log walls
  ctx.fillStyle = '#4a3319';
  ctx.fillRect(-11, -11, 22, 22);
  ctx.strokeStyle = '#1c1008';
  ctx.lineWidth = 1.8;
  ctx.strokeRect(-11, -11, 22, 22);

  // 4 Round Notched Log Ends protruding at the 4 corners («остатки венцов»)
  const cornerLogs = [
    { x: -11, y: -11 },
    { x: 11, y: -11 },
    { x: -11, y: 11 },
    { x: 11, y: 11 }
  ];
  cornerLogs.forEach(cl => {
    // Outer log round
    ctx.fillStyle = '#5c4028';
    ctx.beginPath();
    ctx.arc(cl.x, cl.y, 3.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#27170e';
    ctx.lineWidth = 1.0;
    ctx.stroke();

    // Wood annual growth rings on the cut end
    ctx.strokeStyle = 'rgba(39, 23, 14, 0.6)';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.arc(cl.x, cl.y, 2.2, 0, Math.PI * 2);
    ctx.stroke();

    // Radial seasoning crack in the log end
    ctx.strokeStyle = '#140c06';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(cl.x, cl.y);
    ctx.lineTo(cl.x + 2.4, cl.y + 1.2);
    ctx.stroke();
  });

  // 5. Deep Well Shaft Opening (Тёмный зев колодца)
  ctx.fillStyle = '#06090f';
  ctx.beginPath();
  ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
  ctx.fill();

  // Subtle cold underground water caustic shimmer deep inside
  ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
  ctx.beginPath();
  ctx.ellipse(-1.8, -1.8, 3.8, 2.5, -0.4, 0, Math.PI * 2);
  ctx.fill();

  // 6. Carved Wooden Winding Drum (Ворот из соснового бревна)
  // Wooden cylinder
  ctx.fillStyle = '#6d4c3d';
  ctx.fillRect(-9, -2.8, 18, 5.6);
  ctx.strokeStyle = '#2d1810';
  ctx.lineWidth = 1.0;
  ctx.strokeRect(-9, -2.8, 18, 5.6);

  // Metal reinforcing binding hoops on both drum ends
  ctx.fillStyle = '#1c1917';
  ctx.fillRect(-8.5, -2.8, 1.4, 5.6);
  ctx.fillRect(7.1, -2.8, 1.4, 5.6);

  // Spiral forged iron chain wrapped around the center of the drum
  ctx.strokeStyle = '#78716c';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (let cx = -4.5; cx <= 4.5; cx += 2.0) {
    ctx.moveTo(cx - 0.6, -2.8);
    ctx.lineTo(cx + 0.6, 2.8);
  }
  ctx.stroke();

  // Chain link highlights
  ctx.strokeStyle = '#d6d3d1';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  for (let cx = -4.5; cx <= 4.5; cx += 2.0) {
    ctx.moveTo(cx - 0.2, -1.0);
    ctx.lineTo(cx + 0.2, 1.0);
  }
  ctx.stroke();

  // 7. Wrought Iron Crank Wheel / Handle (Кованая ручка с деревянной рукоятью)
  ctx.strokeStyle = '#09090b';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(8.5, 0);
  ctx.lineTo(13.5, 0);
  ctx.lineTo(13.5, 7.5);
  ctx.lineTo(16.0, 7.5);
  ctx.stroke();

  // Wooden grip on crank handle
  ctx.fillStyle = '#854d0e';
  ctx.fillRect(14.0, 6.2, 3.5, 2.6);
  ctx.strokeStyle = '#27170e';
  ctx.lineWidth = 0.6;
  ctx.strokeRect(14.0, 6.2, 3.5, 2.6);

  // 8. Galvanized Iron Bucket on the platform ledge (Окованная бадья)
  const bkX = -7.5;
  const bkY = 6.8;
  // Bucket shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
  ctx.beginPath();
  ctx.ellipse(bkX + 1.2, bkY + 1.2, 3.8, 3.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Metal bucket body
  ctx.fillStyle = '#64748b';
  ctx.beginPath();
  ctx.arc(bkX, bkY, 3.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  // Inner water surface inside bucket
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.arc(bkX, bkY, 2.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(56, 189, 248, 0.4)';
  ctx.beginPath();
  ctx.arc(bkX - 0.6, bkY - 0.6, 1.2, 0, Math.PI * 2);
  ctx.fill();

  // Curved bucket bail handle
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  ctx.arc(bkX, bkY, 3.6, -Math.PI * 0.75, -Math.PI * 0.25);
  ctx.stroke();

  // 9. Weathered Gabled Shingle Canopy Roof (Двускатный тёсовый навес)
  // North roof slope
  ctx.fillStyle = '#3a2517';
  ctx.fillRect(-13, -7, 26, 7);
  // South roof slope (slightly lighter)
  ctx.fillStyle = '#48301f';
  ctx.fillRect(-13, 0, 26, 7);

  // Weathered wooden shingle grooves across canopy
  ctx.strokeStyle = 'rgba(20, 12, 8, 0.5)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  for (let sx = -11; sx <= 11; sx += 4.5) {
    ctx.moveTo(sx, -7);
    ctx.lineTo(sx, 7);
  }
  ctx.stroke();

  // Moss patches along canopy shingles
  ctx.fillStyle = '#3f6212';
  ctx.beginPath();
  ctx.arc(-8, -4, 2.2, 0, Math.PI * 2);
  ctx.arc(6, -5, 1.8, 0, Math.PI * 2);
  ctx.arc(-4, 3, 1.6, 0, Math.PI * 2);
  ctx.fill();

  // Heavy central ridge beam (конёк навеса)
  ctx.fillStyle = '#24140b';
  ctx.fillRect(-14, -1.8, 28, 3.6);
  ctx.strokeStyle = '#0e0704';
  ctx.lineWidth = 0.8;
  ctx.strokeRect(-14, -1.8, 28, 3.6);
}

export function renderPropVillageSign(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  // Shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
  ctx.fillRect(-10, 2, 22, 6);

  // Twin rusted steel mounting posts
  ctx.fillStyle = '#475569';
  ctx.fillRect(-8, -3, 2.5, 6);
  ctx.fillRect(6, -3, 2.5, 6);

  // Weathered enamel signboard
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(-12, -4, 24, 8);
  ctx.strokeStyle = '#78350f'; // Rust border
  ctx.lineWidth = 1.2;
  ctx.strokeRect(-12, -4, 24, 8);

  // Red Soviet border stripe
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 0.8;
  ctx.strokeRect(-11, -3, 22, 6);

  // Blue pointer arrow & lettering representation
  ctx.fillStyle = '#1e3a8a';
  ctx.beginPath();
  ctx.moveTo(-9, 0);
  ctx.lineTo(-6, -2);
  ctx.lineTo(-6, 2);
  ctx.closePath();
  ctx.fill();

  ctx.fillRect(-4, -1, 13, 2);
}

/**
 * Road signs at a level crossing (and the train drivers' "С" board). Face lies flat, readable for the
 * oncoming driver: prop.angle is the direction of travel.
 */
export function renderPropRailRoadSign(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  const code = prop.signCode ?? '1.1';
  ctx.save();
  ctx.rotate(Math.PI / 2);
  ctx.fillStyle = '#6b7280';
  ctx.beginPath();
  ctx.arc(0, 8, 1.6, 0, Math.PI * 2);
  ctx.fill();

  if (code === '1.1') {
    // Warning triangle with a fence: crossing with a barrier
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(10, 8);
    ctx.lineTo(-10, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#111827';
    for (const x of [-4, -1.2, 1.6]) ctx.fillRect(x, 0, 1.4, 6);
    ctx.fillRect(-5, 1.5, 10, 1);
    ctx.fillRect(-5, 4, 10, 1);
  } else if (code.startsWith('1.4.')) {
    // Approach markers: 3, 2, 1 red slanted stripes; mirrored on the left-hand side
    const n = Number(code.slice(4));
    const stripes = n <= 3 ? 4 - n : 7 - n;
    const slope = n <= 3 ? 1 : -1;
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(-4.5, -9, 9, 18);
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 2.4;
    for (let i = 0; i < stripes; i++) {
      const y = (i - (stripes - 1) / 2) * 5;
      ctx.beginPath();
      ctx.moveTo(-4.5, y - 2 * slope);
      ctx.lineTo(4.5, y + 2 * slope);
      ctx.stroke();
    }
  } else if (code === '3.20') {
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(-5.5, -2, 4.5, 4);
    ctx.fillStyle = '#111827';
    ctx.fillRect(1, -2, 4.5, 4);
  } else {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(-7, -7, 14, 14);
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 1;
    ctx.strokeRect(-7, -7, 14, 14);
    ctx.fillStyle = '#111827';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('С', 0, 0.5);
  }
  ctx.restore();
}

/**
 * Overhead height gate before an electrified crossing, with sign 3.13.
 */
export function renderPropHeightGate(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  const span = prop.gateSpan;
  if (span && !prop.isBroken) {
    // Beam runs to the left-hand post (local -Y)
    ctx.fillStyle = '#facc15';
    ctx.fillRect(-1.5, -span, 3, span);
    ctx.fillStyle = '#111827';
    for (let y = -span + 4; y < -4; y += 12) ctx.fillRect(-1.5, y, 3, 6);

    ctx.save();
    ctx.translate(0, -span / 4);
    ctx.rotate(Math.PI / 2);
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#111827';
    ctx.font = 'bold 7px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('4,5', 0, 0.5);
    ctx.restore();
  }
  ctx.fillStyle = '#334155';
  ctx.fillRect(-3, -3, 6, 6);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(-2, -2, 4, 4);
}

export function renderPropRiverWarningSign(ctx: CanvasRenderingContext2D, _prop: StreetProp) {
  ctx.save();
  // Shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.beginPath();
  ctx.ellipse(3, 3, 12, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  // Steel pole
  ctx.fillStyle = '#475569';
  ctx.fillRect(-1.5, -20, 3, 20);

  // Triangular Warning Sign
  ctx.save();
  ctx.translate(0, -22);

  const sz = 14;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, -sz);
  ctx.lineTo(sz * 0.866, sz * 0.5);
  ctx.lineTo(-sz * 0.866, sz * 0.5);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#f59e0b'; // Yellow fill
  ctx.beginPath();
  ctx.moveTo(0, -sz + 2.2);
  ctx.lineTo(sz * 0.866 - 2.0, sz * 0.5 - 1.2);
  ctx.lineTo(-sz * 0.866 + 2.0, sz * 0.5 - 1.2);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#dc2626'; // Red GOST border
  ctx.lineWidth = 2.0;
  ctx.stroke();

  // Sliding car / Mud wave icon inside triangle
  ctx.fillStyle = '#1e1b18';
  ctx.fillRect(-3.5, -2, 7, 3);
  ctx.fillRect(-2.5, -3.8, 5, 1.8);

  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  ctx.arc(-2, 2.5, 2, 0.2, Math.PI);
  ctx.arc(2, 2.5, 2, 0.2, Math.PI);
  ctx.stroke();

  ctx.restore();

  // Sign text plate "ВЯЗКИЙ ИЛ • СЪЕЗД К ВОДЕ"
  ctx.save();
  ctx.translate(0, -6);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(-18, -4, 36, 8);
  ctx.strokeStyle = '#0284c7';
  ctx.lineWidth = 1.0;
  ctx.strokeRect(-18, -4, 36, 8);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 3.2px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ВЯЗКИЙ ИЛ', 0, -1.8);
  ctx.font = 'bold 2.5px sans-serif';
  ctx.fillStyle = '#dc2626';
  ctx.fillText('СЪЕЗД К ВОДЕ', 0, 1.8);
  ctx.restore();

  ctx.restore();
}

export function renderPropHaystack(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  // Shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.beginPath();
  ctx.ellipse(3, 3, 16, 14, 0, 0, Math.PI * 2);
  ctx.fill();

  // Outer straw base layer (dark golden wheat)
  ctx.fillStyle = '#a16207';
  ctx.beginPath();
  ctx.arc(0, 0, 14, 0, Math.PI * 2);
  ctx.fill();

  // Mid tier straw
  ctx.fillStyle = '#ca8a04';
  ctx.beginPath();
  ctx.arc(-1, -1, 11, 0, Math.PI * 2);
  ctx.fill();

  // Top sunlit dome
  ctx.fillStyle = '#eab308';
  ctx.beginPath();
  ctx.arc(-2, -2, 7.5, 0, Math.PI * 2);
  ctx.fill();

  // Organic straw tuft radiating strokes
  ctx.strokeStyle = '#713f12';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  for (let a = 0; a < Math.PI * 2; a += Math.PI / 6) {
    const rx = Math.cos(a) * 13;
    const ry = Math.sin(a) * 13;
    ctx.moveTo(rx * 0.7, ry * 0.7);
    ctx.lineTo(rx, ry);
  }
  ctx.stroke();

  // Central wooden stake pole sticking out of the apex
  ctx.fillStyle = '#451a03';
  ctx.beginPath();
  ctx.arc(-1.5, -1.5, 1.8, 0, Math.PI * 2);
  ctx.fill();

  // Pole shadow
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-1.5, -1.5);
  ctx.lineTo(5, 5);
  ctx.stroke();
}

export function renderPropWoodpile(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  // Shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
  ctx.fillRect(-12, -4, 26, 12);

  // Stacked cut logs bed
  ctx.fillStyle = '#292524';
  ctx.fillRect(-12, -6, 24, 12);

  // Birch log cut ends (circular cross-sections with bark)
  for (let lx = -10; lx <= 10; lx += 4) {
    for (let ly = -4; ly <= 4; ly += 4) {
      ctx.fillStyle = '#f8fafc'; // White birch bark
      ctx.beginPath();
      ctx.arc(lx, ly, 1.9, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#fef3c7'; // Wood core
      ctx.beginPath();
      ctx.arc(lx, ly, 1.3, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#78350f'; // Annual rings center
      ctx.fillRect(lx - 0.4, ly - 0.4, 0.8, 0.8);
    }
  }

  // Blue weathered protective tarpaulin covering top half
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(-13, -7, 26, 6);
  ctx.strokeStyle = '#0369a1';
  ctx.lineWidth = 0.8;
  ctx.strokeRect(-13, -7, 26, 6);

  // Two red bricks weighing down the tarp
  ctx.fillStyle = '#b91c1c';
  ctx.fillRect(-8, -6, 3, 2);
  ctx.fillRect(5, -6, 3, 2);
}

export function renderPropRusticCarWreck(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  // Ground shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
  ctx.beginPath();
  ctx.ellipse(3, 4, 22, 12, 0, 0, Math.PI * 2);
  ctx.fill();

  // 4 Support cinder blocks / red clay bricks under axles
  ctx.fillStyle = '#991b1b';
  ctx.fillRect(-16, -11, 4, 3);
  ctx.fillRect(12, -11, 4, 3);
  ctx.fillRect(-16, 8, 4, 3);
  ctx.fillRect(12, 8, 4, 3);

  // Rusted car chassis frame (Classic Soviet sedan Zhiguli / Moskvitch)
  ctx.fillStyle = '#7c2d12'; // Deep oxidized rust
  ctx.beginPath();
  ctx.roundRect(-19, -9, 38, 18, 4);
  ctx.fill();
  ctx.strokeStyle = '#431407';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Peeling paint patches (burnt orange / mustard yellow)
  ctx.fillStyle = '#b45309';
  ctx.fillRect(-10, -7, 12, 14);

  // Cabin roof
  ctx.fillStyle = '#9a3412';
  ctx.fillRect(-7, -7, 18, 14);
  ctx.strokeStyle = '#3e1505';
  ctx.lineWidth = 1;
  ctx.strokeRect(-7, -7, 18, 14);

  // Shattered cracked windshield (front left)
  ctx.fillStyle = 'rgba(203, 213, 225, 0.35)';
  ctx.beginPath();
  ctx.moveTo(11, -6);
  ctx.lineTo(15, -5);
  ctx.lineTo(15, 5);
  ctx.lineTo(11, 6);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
  ctx.lineWidth = 0.6;
  ctx.stroke();

  // Open / crumpled rusty engine hood
  ctx.fillStyle = '#451a03';
  ctx.fillRect(13, -5, 5, 10);
  ctx.fillStyle = '#1c1917'; // Engine block manifold inside
  ctx.fillRect(14, -3, 3, 6);

  // Wild weeds growing through the wheel wells
  ctx.fillStyle = '#65a30d';
  ctx.fillRect(-18, -12, 2, 4);
  ctx.fillRect(-15, -13, 3, 5);
  ctx.fillRect(10, 9, 3, 5);
  ctx.fillRect(14, 10, 2, 4);
}

export function renderPropConcreteBarrier(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  const bw = 32;
  const bh = 14;
  const hx = -bw / 2;
  const hy = -bh / 2;

  if (prop.isBroken) {
    // Smashed concrete barrier broken in two chunks with exposed rebar
    ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
    ctx.fillRect(hx + 2, hy + 3, bw - 2, bh + 2);

    // Left chunk
    ctx.fillStyle = '#64748b';
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.lineTo(hx + 12, hy - 1);
    ctx.lineTo(hx + 10, hy + bh);
    ctx.lineTo(hx, hy + bh);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Right chunk tilted
    ctx.save();
    ctx.translate(hx + bw - 7, hy + bh / 2);
    ctx.rotate(0.3);
    ctx.fillStyle = '#475569';
    ctx.fillRect(-8, -bh / 2, 14, bh);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(-8, -bh / 2, 14, bh);
    ctx.restore();

    // Twisted rebar loop
    ctx.strokeStyle = '#b45309';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(hx + 9, hy + 2);
    ctx.lineTo(hx + 15, hy + 5);
    ctx.lineTo(hx + 11, hy + 10);
    ctx.stroke();

    // Rubble debris
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(hx + 13, hy + 1, 2.2, 2);
    ctx.fillRect(hx + 16, hy + 8, 2.5, 2);
    return;
  }

  // Intact State:
  // (3D extruded barrier shadow is rendered in unified shadow lightmap)

  // 2. Heavy Flared Concrete Base Foot (Широкая подошва блока)
  ctx.fillStyle = '#475569';
  ctx.fillRect(hx, hy + bh - 4.5, bw, 4.5);
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(hx, hy + bh - 4.5, bw, 4.5);

  // 3. Sloped Upper Body (Наклонное тело блока Нью-Джерси)
  ctx.fillStyle = '#64748b';
  ctx.fillRect(hx + 1.5, hy + 2.5, bw - 3, bh - 7);

  // 4. Flat Narrow Top Crest (Верхний гребень блока)
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(hx + 2.5, hy, bw - 5, 2.5);
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 1.0;
  ctx.strokeRect(hx + 2.5, hy, bw - 5, 2.5);

  // Top crest highlight
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(hx + 3, hy + 0.5, bw - 6, 0.8);

  // 5. Retroreflective Micro-Prismatic Diagonal Hazard Chevrons (Световозвращающая разметка 45°)
  ctx.save();
  ctx.beginPath();
  ctx.rect(hx + 2, hy + 2.5, bw - 4, bh - 6);
  ctx.clip();

  // White base background
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(hx + 2, hy + 2.5, bw - 4, bh - 6);

  // Diagonal 45-degree high-intensity red hazard stripes
  ctx.fillStyle = '#dc2626';
  for (let sx = hx - 12; sx < hx + bw + 15; sx += 8.5) {
    ctx.beginPath();
    ctx.moveTo(sx, hy + 2.5);
    ctx.lineTo(sx + 4.5, hy + 2.5);
    ctx.lineTo(sx + 4.5 + (bh - 6), hy + bh - 3.5);
    ctx.lineTo(sx + (bh - 6), hy + bh - 3.5);
    ctx.closePath();
    ctx.fill();
  }

  // Microprismatic retroreflective gloss sheen
  ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.fillRect(hx + 2, hy + 2.5, bw - 4, 1.2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
  ctx.fillRect(hx + 2, hy + bh - 4.7, bw - 4, 1.2);
  ctx.restore();

  // 6. Recessed Forklift Pockets & Steel Lifting Pins on Ends
  [-bw / 2 + 3.5, bw / 2 - 5.5].forEach(px => {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(px, hy + bh - 3.2, 2.5, 1.8);
  });

  // Central steel lifting rebar loop
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.arc(0, hy + 1.2, 1.4, 0, Math.PI * 2);
  ctx.stroke();

  // 7. Road Grime & Black Rubber Tire Scuff Marks (притёртости от автомобильных колёс)
  ctx.fillStyle = 'rgba(15, 23, 42, 0.6)';
  ctx.fillRect(hx + 5, hy + bh - 2.8, 11, 1.6);
  ctx.fillRect(hx + bw - 14, hy + bh - 2.5, 8, 1.4);
}

export function renderPropPowerPoleBase(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  // Ground dirt mound & shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
  ctx.beginPath();
  ctx.ellipse(2, 2, 5, 4, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#452e1e';
  ctx.beginPath();
  ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
  ctx.fill();

  // Creosote-soaked wooden pole stump
  ctx.fillStyle = '#26170e';
  ctx.beginPath();
  ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#120b07';
  ctx.lineWidth = 1;
  ctx.stroke();
}

export function renderPropPowerPylonHvBase(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  ctx.save();
  ctx.rotate(prop.angle || 0);

  // Crushed gravel service apron under lattice tower
  ctx.fillStyle = 'rgba(82, 82, 91, 0.42)';
  ctx.fillRect(-12.5, -12.5, 25, 25);

  // 4 concrete anchor piers + galvanized steel leg shoes
  const legOff = 8.5;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const lx = sx * legOff;
      const ly = sy * legOff;
      ctx.fillStyle = '#64748b';
      ctx.fillRect(lx - 2.2, ly - 2.2, 4.4, 4.4);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(lx - 2.2, ly - 2.2, 4.4, 4.4);
    }
  }

  // Lower lattice perimeter frame
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(-legOff, -legOff, legOff * 2, legOff * 2);

  // Lower internal X-brace ties converging inward
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  ctx.moveTo(-legOff, -legOff);
  ctx.lineTo(legOff, legOff);
  ctx.moveTo(legOff, -legOff);
  ctx.lineTo(-legOff, legOff);
  ctx.stroke();

  ctx.restore();
}

export function renderPropPowerPoleConcreteBase(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  ctx.save();
  ctx.rotate(prop.angle || 0);

  // Ground dirt / concrete collar
  ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
  ctx.beginPath();
  ctx.ellipse(1.5, 1.5, 5.4, 4.2, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#64748b';
  ctx.beginPath();
  ctx.arc(0, 0, 4.6, 0, Math.PI * 2);
  ctx.fill();

  // Prestressed reinforced concrete column stump
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(-2.8, -2.8, 5.6, 5.6);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 0.9;
  ctx.strokeRect(-2.8, -2.8, 5.6, 5.6);

  ctx.restore();
}

export function renderPropTransformerKiosk(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  ctx.save();
  ctx.rotate(prop.angle || 0);

  // Concrete plinth foundation pad
  ctx.fillStyle = '#57534e';
  ctx.fillRect(-14, -11, 28, 22);
  ctx.strokeStyle = '#292524';
  ctx.lineWidth = 1.0;
  ctx.strokeRect(-14, -11, 28, 22);

  // Radiator cooling fins along top & bottom flanks
  ctx.fillStyle = '#334155';
  for (let fx = -9; fx <= 9; fx += 3) {
    ctx.fillRect(fx - 0.8, -10.2, 1.6, 20.4);
  }

  // Main KTP steel housing
  ctx.fillStyle = '#64748b';
  ctx.fillRect(-11.5, -8.2, 23, 16.4);
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(-11.5, -8.2, 23, 16.4);

  // Louvered roof hatch / overhang seam
  ctx.fillStyle = '#475569';
  ctx.fillRect(-10, -6.6, 20, 13.2);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 0.7;
  ctx.strokeRect(-10, -6.6, 20, 13.2);

  // Oil conservator cylinder & copper busbar strip
  ctx.fillStyle = '#334155';
  ctx.fillRect(-8.5, -4.8, 7.5, 3.0);
  ctx.strokeStyle = '#b45309';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(2, -3.5);
  ctx.lineTo(2, 3.5);
  ctx.stroke();

  // 3 Brown porcelain HV bushing insulators
  for (const by of [-4.2, 0, 4.2]) {
    ctx.fillStyle = '#78350f';
    ctx.beginPath();
    ctx.arc(5.5, by, 1.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(5.5, by, 0.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // Yellow high-voltage hazard triangle placard (pure vector, zero emoji)
  ctx.fillStyle = '#eab308';
  ctx.beginPath();
  ctx.moveTo(-4.8, 0.4);
  ctx.lineTo(-1.8, 5.2);
  ctx.lineTo(-7.8, 5.2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-5.2, 2.2, 0.8, 1.9);

  ctx.restore();
}

export function renderPropWindTurbineBase(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  ctx.save();
  ctx.rotate(prop.angle || 0);

  // Concrete & crushed stone octagonal pad
  ctx.fillStyle = '#52525b';
  ctx.beginPath();
  ctx.arc(0, 0, 12.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#27272a';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Anchor bolt ring
  ctx.fillStyle = '#94a3b8';
  ctx.beginPath();
  ctx.arc(0, 0, 8.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.0;
  ctx.stroke();

  // Steel tower base skirt & service step
  ctx.fillStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.arc(0, 0, 6.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#475569';
  ctx.fillRect(4.5, -2.5, 3.0, 5.0);

  ctx.restore();
}

export function renderPropSolarPanelArray(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  if (prop.isBroken) {
    ctx.save();
    ctx.rotate(prop.angle || 0);
    ctx.fillStyle = 'rgba(30, 41, 59, 0.6)';
    ctx.fillRect(-10, -6, 20, 12);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-8, -4);
    ctx.lineTo(8, 4);
    ctx.moveTo(-6, 5);
    ctx.lineTo(7, -5);
    ctx.stroke();
    ctx.restore();
    return;
  }
  ctx.save();
  ctx.rotate(prop.angle || 0);

  // Subtle ground shadow under tilted frame
  ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
  ctx.fillRect(-10.5, -5.5, 22, 13.5);

  // Aluminum outer frame
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(-11, -7, 22, 14);

  // Photovoltaic deep-blue silicon surface
  const pvGrad = ctx.createLinearGradient(-10, -6, 10, 6);
  pvGrad.addColorStop(0, '#1e3a8a');
  pvGrad.addColorStop(0.55, '#1d4ed8');
  pvGrad.addColorStop(1, '#172554');
  ctx.fillStyle = pvGrad;
  ctx.fillRect(-9.8, -5.8, 19.6, 11.6);

  // Crisp silver cell busbar grid (5 cols x 3 rows)
  ctx.strokeStyle = 'rgba(191, 219, 254, 0.45)';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  for (let cx = -6; cx <= 6; cx += 4) {
    ctx.moveTo(cx, -5.8);
    ctx.lineTo(cx, 5.8);
  }
  for (const cy of [-2, 2]) {
    ctx.moveTo(-9.8, cy);
    ctx.lineTo(9.8, cy);
  }
  ctx.stroke();

  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 0.8;
  ctx.strokeRect(-11, -7, 22, 14);

  ctx.restore();
}

// --- HELPER: REALISTIC POLE ACCESSORIES (JUNCTION BOX, STRIPES, SIGNAGE, SPEAKER) ---
function renderPoleAccessories(
  ctx: CanvasRenderingContext2D,
  prop: StreetProp,
  baseAngle: number,
  leanX: number,
  leanY: number,
  mastRadius: number
) {
  const perp = baseAngle + Math.PI / 2;
  const px = Math.cos(perp);
  const py = Math.sin(perp);
  const bx = Math.cos(baseAngle);
  const by = Math.sin(baseAngle);

  // 1. Reflective high-visibility safety collar around mast base (red/white or yellow/black)
  if (prop.hasReflectiveStripes) {
    ctx.save();
    ctx.lineWidth = 1.35;
    ctx.strokeStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(0, 0, mastRadius + 1.0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = prop.type === 'cctv_pole' ? '#eab308' : '#dc2626';
    ctx.beginPath();
    ctx.arc(0, 0, mastRadius + 1.0, 0, Math.PI * 0.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, mastRadius + 1.0, Math.PI, Math.PI * 1.5);
    ctx.stroke();
    ctx.restore();
  }

  // 2. Electrical service junction cabinet / IP65 telemetry box mounted on mast side
  if (prop.hasJunctionBox) {
    const jx = leanX * 0.35 - px * (mastRadius + 2.2);
    const jy = leanY * 0.35 - py * (mastRadius + 2.2);
    ctx.save();
    ctx.translate(jx, jy);
    ctx.rotate(baseAngle);

    // Box contact shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
    ctx.fillRect(-1.8, -2.0, 4.4, 4.6);

    // Steel NEMA enclosure body
    const boxGrad = ctx.createLinearGradient(-2.1, -2.3, 2.1, 2.3);
    boxGrad.addColorStop(0, '#cbd5e1');
    boxGrad.addColorStop(0.55, '#94a3b8');
    boxGrad.addColorStop(1, '#475569');
    ctx.fillStyle = boxGrad;
    ctx.fillRect(-2.1, -2.3, 4.2, 4.4);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 0.65;
    ctx.strokeRect(-2.1, -2.3, 4.2, 4.4);

    // Door seam & quarter-turn lock
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 0.45;
    ctx.strokeRect(-1.5, -1.7, 3.0, 3.2);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0.8, -0.35, 0.7, 0.7);

    // Telemetry status dot on CCTV poles
    if (hasPoleCamera(prop)) {
      ctx.fillStyle = prop.cameraMotionDetected ? '#f97316' : '#22c55e';
      ctx.fillRect(-1.1, -1.2, 0.85, 0.85);
    }
    ctx.restore();
  }

  // 3. Yellow high-voltage warning triangle plaque (classic on concrete/utility poles)
  if (prop.hasWarningSign) {
    const wx = leanX * 0.45 + px * (mastRadius + 1.8);
    const wy = leanY * 0.45 + py * (mastRadius + 1.8);
    ctx.save();
    ctx.translate(wx, wy);
    ctx.rotate(baseAngle);
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 0.55;
    ctx.beginPath();
    ctx.moveTo(1.7, 0);
    ctx.lineTo(-1.2, -1.6);
    ctx.lineTo(-1.2, 1.6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // 4. Side street-sign / municipal banner bracket
  if (prop.hasBannerBracket) {
    const bLen = 8.5;
    ctx.save();
    ctx.translate(leanX * 0.75, leanY * 0.75);
    ctx.rotate(perp);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(mastRadius * 0.5, 0);
    ctx.lineTo(bLen, 0);
    ctx.stroke();

    // Small municipal console plaque/flag
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(2.5, -1.35, 5.4, 2.7);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 0.5;
    ctx.strokeRect(2.5, -1.35, 5.4, 2.7);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(3.4, -0.45, 3.6, 0.9);
    ctx.restore();
  }

  // 5. Civil defense / PA loudspeaker horn (рупор оповещения)
  if (prop.hasSpeaker) {
    const sx = leanX * 0.88 - bx * 2.2 + px * 3.4;
    const sy = leanY * 0.88 - by * 2.2 + py * 3.4;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(baseAngle + 0.55);
    ctx.fillStyle = '#94a3b8';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 0.55;
    ctx.beginPath();
    ctx.moveTo(-1.2, -0.7);
    ctx.lineTo(2.4, -2.0);
    ctx.lineTo(2.4, 2.0);
    ctx.lineTo(-1.2, 0.7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(1.8, -1.5, 0.7, 3.0);
    ctx.restore();
  }

  // 6. Stenciled municipal pole inventory number plate (micro-tag)
  if (prop.poleNumber) {
    const nx = -bx * (mastRadius + 1.5);
    const ny = -by * (mastRadius + 1.5);
    ctx.save();
    ctx.translate(nx, ny);
    ctx.rotate(baseAngle + Math.PI / 2);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(-2.4, -0.9, 4.8, 1.8);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 0.4;
    ctx.strokeRect(-2.4, -0.9, 4.8, 1.8);
    // Micro-stencil ticks representing digits
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-1.7, -0.35, 0.9, 0.7);
    ctx.fillRect(-0.4, -0.35, 0.9, 0.7);
    ctx.fillRect(0.9, -0.35, 0.9, 0.7);
    ctx.restore();
  }
}

// --- HELPER: REALISTIC MOUNTED CCTV CAMERA + NIGHT MOTION LED FLOODLIGHT ---
function renderMountedCameraAssembly(
  ctx: CanvasRenderingContext2D,
  prop: StreetProp,
  leanX: number,
  leanY: number,
  nowMs: number
) {
  const baseCamAngle = getCameraBaseAngle(prop);
  const aimAngle = getCameraCurrentAngle(prop);
  const camType = prop.cameraType ?? (prop.type === 'cctv_pole' ? 'bullet_ir' : 'dome_ptz');
  const hasFloodlight = prop.hasCameraFloodlight !== false;
  const floodIntensity = prop.cameraLightIntensity ?? 0;
  const motion = Boolean(prop.cameraMotionDetected);
  const armDist = prop.type === 'cctv_pole' ? 6.5 : prop.type === 'lamp_highway' ? 7.5 : 6.2;

  const blinkPeriod = motion ? 260 : 1200;
  const ledBlinkOn = Math.floor(nowMs / blinkPeriod) % 2 === 0;

  // 1. Galvanized pole band clamp (хомут камеры)
  ctx.save();
  ctx.translate(leanX * 0.85, leanY * 0.85);
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.arc(0, 0, 3.1, 0, Math.PI * 2);
  ctx.stroke();

  // Coiled armored PoE conduit cable loop
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(Math.cos(baseCamAngle + 0.55) * 2.5, Math.sin(baseCamAngle + 0.55) * 2.5);
  ctx.quadraticCurveTo(
    Math.cos(baseCamAngle + 0.35) * (armDist * 0.65),
    Math.sin(baseCamAngle + 0.35) * (armDist * 0.65),
    Math.cos(baseCamAngle) * (armDist - 0.8),
    Math.sin(baseCamAngle) * (armDist - 0.8)
  );
  ctx.stroke();

  // Rigid steel L-bracket extending from pole
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 1.9;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(Math.cos(baseCamAngle) * armDist, Math.sin(baseCamAngle) * armDist);
  ctx.stroke();

  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(Math.cos(baseCamAngle) * (armDist - 0.6), Math.sin(baseCamAngle) * (armDist - 0.6));
  ctx.stroke();

  // Move to bracket tip
  ctx.translate(Math.cos(baseCamAngle) * armDist, Math.sin(baseCamAngle) * armDist);

  // Integrated Night Motion-Activated LED Floodlight Housing + PIR Dome Sensor (Top-Down View)
  const drawFloodlightUnit = (offsetX: number, offsetY: number, rotAngle: number, scale: number = 1) => {
    if (!hasFloodlight) return;
    ctx.save();
    ctx.translate(offsetX, offsetY);
    ctx.rotate(rotAngle);
    ctx.scale(scale, scale);

    // Subtle forward downward light spill exiting the front glass face (+X) when active
    if (floodIntensity > 0.03) {
      const fwdGrad = ctx.createRadialGradient(2.2, 0, 0.3, 4.2, 0, 4.6);
      fwdGrad.addColorStop(0, `rgba(232, 246, 255, ${(0.52 * floodIntensity).toFixed(2)})`);
      fwdGrad.addColorStop(0.55, `rgba(196, 232, 255, ${(0.22 * floodIntensity).toFixed(2)})`);
      fwdGrad.addColorStop(1, 'rgba(186, 224, 255, 0)');
      ctx.fillStyle = fwdGrad;
      ctx.beginPath();
      ctx.moveTo(1.7, -2.2);
      ctx.arc(1.7, 0, 4.8, -0.78, 0.78);
      ctx.closePath();
      ctx.fill();
    }

    // Steel U-bracket swivel yoke behind floodlight
    ctx.strokeStyle = '#3f3f46';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(-2.5, -1.6);
    ctx.lineTo(-1.8, -2.3);
    ctx.moveTo(-2.5, 1.6);
    ctx.lineTo(-1.8, 2.3);
    ctx.stroke();

    // Opaque die-cast black aluminum top/back housing with heatsink ribs (seen from above)
    const bodyGrad = ctx.createLinearGradient(-2.1, -2.5, 1.9, 2.5);
    bodyGrad.addColorStop(0, '#27272a');
    bodyGrad.addColorStop(0.5, '#18181b');
    bodyGrad.addColorStop(1, '#09090b');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-2.1, -2.5, 3.9, 5.0, 0.7);
    else ctx.rect(-2.1, -2.5, 3.9, 5.0);
    ctx.fill();
    ctx.strokeStyle = '#3f3f46';
    ctx.lineWidth = 0.55;
    ctx.stroke();

    // Dorsal aluminum cooling fins on top of the tilted housing
    ctx.strokeStyle = '#52525b';
    ctx.lineWidth = 0.45;
    ctx.beginPath();
    ctx.moveTo(-1.4, -2.1); ctx.lineTo(-1.4, 2.1);
    ctx.moveTo(-0.55, -2.1); ctx.lineTo(-0.55, 2.1);
    ctx.moveTo(0.3, -2.1); ctx.lineTo(0.3, 2.1);
    ctx.stroke();

    // Narrow front tempered glass visor edge visible only along the forward +X rim
    if (floodIntensity > 0.03) {
      ctx.fillStyle = `rgba(240, 249, 255, ${(0.72 + floodIntensity * 0.28).toFixed(2)})`;
      ctx.fillRect(1.55, -2.0, 0.55, 4.0);
    } else {
      ctx.fillStyle = '#64748b';
      ctx.fillRect(1.55, -1.9, 0.45, 3.8);
    }

    // Miniature white Fresnel PIR motion sensor dome on side of floodlight
    ctx.fillStyle = motion ? '#fde68a' : '#e2e8f0';
    ctx.beginPath();
    ctx.arc(0.3, 2.75, 0.85, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 0.35;
    ctx.stroke();

    ctx.restore();
  };

  if (camType === 'dome_ptz') {
    // White gooseneck dome mount + smoked hemisphere + rotating optical turret
    ctx.save();
    ctx.rotate(aimAngle);

    // White aluminum upper shroud ring
    const shroudGrad = ctx.createRadialGradient(-0.8, -0.8, 0.4, 0, 0, 3.4);
    shroudGrad.addColorStop(0, '#f8fafc');
    shroudGrad.addColorStop(0.65, '#cbd5e1');
    shroudGrad.addColorStop(1, '#64748b');
    ctx.fillStyle = shroudGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 3.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 0.65;
    ctx.stroke();

    // Smoked optical polycarbonate hemisphere dome
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(0.55, 0, 2.25, 0, Math.PI * 2);
    ctx.fill();

    // Visible internal camera lens aperture aimed along aimAngle (+X)
    ctx.fillStyle = '#1e3a5f';
    ctx.beginPath();
    ctx.arc(1.55, 0, 1.0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(1.85, -0.25, 0.38, 0, Math.PI * 2);
    ctx.fill();

    // Specular curved glass highlight on dome
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.arc(0.3, -0.2, 1.7, -Math.PI * 0.78, -Math.PI * 0.25);
    ctx.stroke();

    // Active telemetry/recording LED
    ctx.fillStyle = motion ? '#ff2a2a' : ledBlinkOn ? '#ef4444' : '#450a0a';
    ctx.beginPath();
    ctx.arc(-1.4, -1.2, 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Side-mounted night motion floodlight synced with PTZ aim
    drawFloodlightUnit(
      Math.cos(baseCamAngle + Math.PI / 2) * 3.8,
      Math.sin(baseCamAngle + Math.PI / 2) * 3.8,
      aimAngle,
      0.88
    );
  } else if (camType === 'traffic_enforcement') {
    // Road radar + ANPR speed/surveillance enforcement complex ("Кордон" / "Стрелка")
    ctx.save();
    ctx.rotate(baseCamAngle);

    // Crossbar mounting plate
    ctx.fillStyle = '#334155';
    ctx.fillRect(-1.2, -5.0, 2.4, 10.0);

    // Weatherproof white/silver enforcement housing
    const bodyGrad = ctx.createLinearGradient(-1.8, -4.4, 3.5, 4.4);
    bodyGrad.addColorStop(0, '#f8fafc');
    bodyGrad.addColorStop(0.55, '#cbd5e1');
    bodyGrad.addColorStop(1, '#64748b');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-1.5, -4.4, 5.2, 8.8, 1.0);
    else ctx.rect(-1.5, -4.4, 5.2, 8.8);
    ctx.fill();
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 0.7;
    ctx.stroke();

    // Black front sun-hood & optical bezel
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(2.7, -3.9, 1.3, 7.8);

    // Primary telephoto ANPR lens + overview lens
    ctx.fillStyle = '#0ea5e9';
    ctx.beginPath();
    ctx.arc(3.3, -1.9, 0.75, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(3.3, 1.7, 0.6, 0, Math.PI * 2);
    ctx.fill();

    // Integrated IR / night LED flash array bar in middle
    ctx.fillStyle = floodIntensity > 0.03 ? '#ffffff' : '#7f1d1d';
    ctx.fillRect(2.9, -0.75, 0.9, 1.5);

    // Red active recording / radar status indicator
    ctx.fillStyle = motion ? '#ff2a2a' : ledBlinkOn ? '#ef4444' : '#450a0a';
    ctx.beginPath();
    ctx.arc(0.4, -3.1, 0.55, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
    // High-power floodlight module directly over the enforcement box
    drawFloodlightUnit(
      Math.cos(baseCamAngle) * 0.5,
      Math.sin(baseCamAngle) * 0.5,
      baseCamAngle,
      0.85
    );
  } else if (camType === 'dual_security') {
    // Dual angled perimeter bullet cameras + central heavy LED floodlight
    const drawMiniBullet = (localRot: number, sideOffset: number) => {
      ctx.save();
      ctx.rotate(baseCamAngle);
      ctx.translate(0, sideOffset);
      ctx.rotate(localRot);

      // White aluminum bullet housing
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(-2.0, -1.45, 5.2, 2.9, 0.7);
      else ctx.rect(-2.0, -1.45, 5.2, 2.9);
      ctx.fill();
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 0.55;
      ctx.stroke();

      // Dark sun-hood visor
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(2.1, -1.55, 1.5, 3.1);

      // Multi-coated glass lens glint
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(3.2, 0, 0.48, 0, Math.PI * 2);
      ctx.fill();

      // IR / REC status LED
      ctx.fillStyle = motion ? '#ff2a2a' : ledBlinkOn ? '#ef4444' : '#450a0a';
      ctx.beginPath();
      ctx.arc(2.5, -0.8, 0.38, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    // Mounting T-bar
    ctx.save();
    ctx.rotate(baseCamAngle);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -4.4);
    ctx.lineTo(0, 4.4);
    ctx.stroke();
    ctx.restore();

    drawMiniBullet(-0.46, -3.5);
    drawMiniBullet(0.46, 3.5);
    drawFloodlightUnit(Math.cos(baseCamAngle) * 1.4, Math.sin(baseCamAngle) * 1.4, baseCamAngle, 1.05);
  } else {
    // 'bullet_ir': classic weatherproof cylindrical bullet CCTV camera with sunshield + motion floodlight
    ctx.save();
    ctx.rotate(baseCamAngle);

    // Camera swivel knuckle
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.arc(-1.8, 0, 1.3, 0, Math.PI * 2);
    ctx.fill();

    // Cylindrical weatherproof off-white housing
    const bulletGrad = ctx.createLinearGradient(0, -2.0, 0, 2.0);
    bulletGrad.addColorStop(0, '#f8fafc');
    bulletGrad.addColorStop(0.5, '#cbd5e1');
    bulletGrad.addColorStop(1, '#64748b');
    ctx.fillStyle = bulletGrad;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-1.8, -1.85, 6.0, 3.7, 0.9);
    else ctx.rect(-1.8, -1.85, 6.0, 3.7);
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 0.6;
    ctx.stroke();

    // Black front sunshield hood & optical ring
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(3.0, -1.95, 1.75, 3.9);

    // Recessed dark glass lens with cyan optical reflection
    ctx.fillStyle = '#1e3a8a';
    ctx.beginPath();
    ctx.arc(4.2, 0, 0.85, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7dd3fc';
    ctx.beginPath();
    ctx.arc(4.4, -0.25, 0.35, 0, Math.PI * 2);
    ctx.fill();

    // Red IR / recording indicator LED
    ctx.fillStyle = motion ? '#ff2a2a' : ledBlinkOn ? '#ef4444' : '#450a0a';
    ctx.beginPath();
    ctx.arc(3.55, -1.05, 0.45, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // Compact LED motion-activated night floodlight mounted beside bullet camera
    drawFloodlightUnit(
      Math.cos(baseCamAngle + Math.PI / 2) * 3.5,
      Math.sin(baseCamAngle + Math.PI / 2) * 3.5,
      baseCamAngle,
      0.92
    );
  }

  ctx.restore();
}

// --- HELPER: REALISTIC TOP-DOWN OPAQUE LUMINAIRE HEAD (LIGHT SHINES DOWNWARD, NEVER UP) ---
function renderHighwayLuminaireHead(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  prop: StreetProp,
  isLit: boolean,
  litIntensity: number
) {
  const isLed = prop.bulbType === 'led_cool' || prop.bulbType === 'led_neutral';
  const spectral = getBulbSpectralColor(prop.bulbType, prop.type);
  const wear = prop.wearLevel ?? 0.22;

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  // Subtle under-rim downward light spill peeking out ONLY beneath the opaque hood edge at night
  if (isLit && litIntensity > 0.05 && !prop.glassShattered) {
    const [r, g, b] = spectral.rgb;
    const rimGrad = ctx.createRadialGradient(4.2, 0, 2.2, 4.2, 0, 8.2);
    rimGrad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${(0.42 * litIntensity).toFixed(2)})`);
    rimGrad.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, ${(0.18 * litIntensity).toFixed(2)})`);
    rimGrad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
    ctx.fillStyle = rimGrad;
    ctx.beginPath();
    ctx.ellipse(4.2, 0, 7.8, 5.2, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Subtle ambient occlusion shadow directly beneath luminaire head by day
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    ctx.beginPath();
    ctx.ellipse(2.8, 0.8, 6.2, 3.6, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  if (isLed) {
    // 100% OPAQUE top view of die-cast aluminum aerodynamic LED cobra-head fixture (light emits downward)
    const casingGrad = ctx.createLinearGradient(-2.6, -3.5, 8.4, 3.5);
    casingGrad.addColorStop(0, '#64748b');
    casingGrad.addColorStop(0.35, '#94a3b8');
    casingGrad.addColorStop(0.7, '#475569');
    casingGrad.addColorStop(1, '#1e293b');
    ctx.fillStyle = casingGrad;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-2.6, -3.3, 10.9, 6.6, [1.6, 3.2, 3.2, 1.6]);
    else ctx.rect(-2.6, -3.3, 10.9, 6.6);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 0.75;
    ctx.stroke();

    // Recessed dorsal cooling heatsink plate on top of LED fixture
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(1.2, -2.55, 6.2, 5.1, 1.4);
    else ctx.rect(1.2, -2.55, 6.2, 5.1);
    ctx.fill();

    // Longitudinal cast-aluminum cooling fins (dissipating heat upward while LEDs point down)
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 0.55;
    ctx.beginPath();
    for (const fy of [-1.85, -0.95, 0, 0.95, 1.85]) {
      ctx.moveTo(1.5, fy);
      ctx.lineTo(7.1, fy);
    }
    ctx.stroke();

    // Subtle metallic highlight ridges between cooling fins
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.45)';
    ctx.lineWidth = 0.35;
    ctx.beginPath();
    for (const fy of [-1.4, -0.48, 0.48, 1.4]) {
      ctx.moveTo(1.6, fy);
      ctx.lineTo(6.9, fy);
    }
    ctx.stroke();

    // Rear driver compartment hatch seam & two stainless hex clamp bolts
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(0.8, -3.1);
    ctx.lineTo(0.8, 3.1);
    ctx.stroke();
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(-1.8, -2.3, 0.75, 0.75);
    ctx.fillRect(-1.8, 1.55, 0.75, 0.75);

    // NEMA dusk-to-dawn photocell twist-lock sensor dome on rear collar
    ctx.fillStyle = '#0369a1';
    ctx.beginPath();
    ctx.arc(-0.5, 0, 1.0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 0.4;
    ctx.stroke();
    ctx.fillStyle = 'rgba(186, 230, 253, 0.6)';
    ctx.beginPath();
    ctx.arc(-0.8, -0.3, 0.32, 0, Math.PI * 2);
    ctx.fill();

    // Slight scorch/dent mark on top shell if luminaire is damaged
    if (prop.glassShattered) {
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 0.65;
      ctx.beginPath();
      ctx.moveTo(3.2, -1.6); ctx.lineTo(5.8, 1.4);
      ctx.stroke();
    }
  } else {
    // 100% OPAQUE top view of classic stamped aluminum ЖКУ / РКУ cobra hood (bowl faces DOWN)
    const hoodGrad = ctx.createLinearGradient(-2.8, -3.6, 8.6, 3.6);
    hoodGrad.addColorStop(0, wear > 0.5 ? '#78716c' : '#94a3b8');
    hoodGrad.addColorStop(0.38, wear > 0.5 ? '#a8a29e' : '#cbd5e1');
    hoodGrad.addColorStop(0.72, wear > 0.5 ? '#57534e' : '#64748b');
    hoodGrad.addColorStop(1, '#1e293b');
    ctx.fillStyle = hoodGrad;
    ctx.beginPath();
    ctx.moveTo(-2.8, -1.7);
    ctx.quadraticCurveTo(0.8, -3.9, 5.6, -3.4);
    ctx.quadraticCurveTo(8.7, -2.7, 8.7, 0);
    ctx.quadraticCurveTo(8.7, 2.7, 5.6, 3.4);
    ctx.quadraticCurveTo(0.8, 3.9, -2.8, 1.7);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 0.75;
    ctx.stroke();

    // Raised dorsal crown contour over the internal downward reflector
    const crownGrad = ctx.createRadialGradient(4.1, -0.8, 0.4, 4.4, 0, 3.4);
    crownGrad.addColorStop(0, wear > 0.5 ? '#d6d3d1' : '#e2e8f0');
    crownGrad.addColorStop(0.55, wear > 0.5 ? '#78716c' : '#94a3b8');
    crownGrad.addColorStop(1, '#334155');
    ctx.fillStyle = crownGrad;
    ctx.beginPath();
    ctx.ellipse(4.4, 0, 3.3, 2.15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
    ctx.lineWidth = 0.5;
    ctx.stroke();

    // Central stamped aluminum dorsal ridge spine & rear ballast hump
    ctx.strokeStyle = '#f1f5f9';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(-1.8, 0);
    ctx.lineTo(6.8, 0);
    ctx.stroke();

    // Rear ballast inspection cover & ventilation louvers
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(-0.8, -1.6); ctx.lineTo(-0.8, 1.6);
    ctx.moveTo(0.1, -1.9); ctx.lineTo(0.1, 1.9);
    ctx.stroke();

    // Stainless steel side bowl-latch clips
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(1.7, -3.55, 1.15, 0.65);
    ctx.fillRect(1.7, 2.9, 1.15, 0.65);

    // Subtle rust/oxide weathering on aged housings
    if (wear > 0.45) {
      ctx.fillStyle = 'rgba(124, 45, 18, 0.42)';
      ctx.beginPath();
      ctx.arc(2.5, 1.2, 1.0, 0, Math.PI * 2);
      ctx.fill();
    }

    if (prop.glassShattered) {
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 0.65;
      ctx.beginPath();
      ctx.moveTo(3.4, -1.3); ctx.lineTo(5.6, 1.2);
      ctx.stroke();
    }
  }

  ctx.restore();
}

export interface TallPropRenderContext {
  isLit?: boolean;
  litIntensity?: number;
  nowMs?: number;
}

// --- TALL PROPS (INTACT & BENT LAMPS, CCTV MASTS & POWER POLES) ---
export function renderTallStreetProp(
  ctx: CanvasRenderingContext2D,
  prop: StreetProp,
  renderCtx?: TallPropRenderContext
) {
  const isLit = Boolean(renderCtx?.isLit);
  const litIntensity = renderCtx?.litIntensity ?? (isLit ? 1 : 0);
  const nowMs = renderCtx?.nowMs ?? Date.now();

  const tilt = prop.tiltAmount ?? 0;
  const tiltDir = prop.tiltAngle ?? 0;
  const leanX = Math.cos(tiltDir) * tilt * 10;
  const leanY = Math.sin(tiltDir) * tilt * 10;
  const baseAngle = getPropEffectiveAngle(prop);
  const wear = prop.wearLevel ?? 0.22;

  if (prop.type === 'lamp_highway' || prop.type === 'street_lamp') {
    // 1. АВТОМОБИЛЬНЫЙ МАГИСТРАЛЬНЫЙ ФОНАРЬ (ОГК / ТРУБЧАТАЯ СТАЛЬНАЯ ОПОРА С ВЫНОСОМ)
    const angle = baseAngle + tilt * 0.18;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const isTwin = prop.armType === 'double' || prop.lampStyle === 'twin_mast';
    const reach = prop.armLength ?? (prop.type === 'street_lamp' ? 14 : isTwin ? 20 : 22);
    const isDarkSteel = prop.lampStyle === 'painted_dark_steel';

    // Ambient occlusion & poured concrete foundation apron
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.beginPath();
    ctx.arc(0.8, 1.0, 6.2, 0, Math.PI * 2);
    ctx.fill();

    // Concrete foundation collar pad
    const padGrad = ctx.createRadialGradient(-1.5, -1.5, 1.0, 0, 0, 5.8);
    padGrad.addColorStop(0, '#9ca3af');
    padGrad.addColorStop(0.7, '#6b7280');
    padGrad.addColorStop(1, '#374151');
    ctx.fillStyle = padGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 5.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#1f2937';
    ctx.lineWidth = 0.6;
    ctx.stroke();

    // Heavy octagonal steel anchor flange plate
    ctx.fillStyle = isDarkSteel ? '#1e293b' : '#475569';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + Math.PI / 8;
      const px = Math.cos(a) * 4.5;
      const py = Math.sin(a) * 4.5;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 0.65;
    ctx.stroke();

    // 4 galvanized hex anchor bolts with washers & subtle weathering
    for (let b = 0; b < 4; b++) {
      const ba = (b * Math.PI) / 2 + Math.PI / 4;
      const bx = Math.cos(ba) * 3.15;
      const by = Math.sin(ba) * 3.15;
      ctx.fillStyle = wear > 0.5 ? '#9a3412' : '#334155';
      ctx.beginPath();
      ctx.arc(bx, by, 0.95, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.arc(bx - 0.15, by - 0.15, 0.55, 0, Math.PI * 2);
      ctx.fill();
    }

    // Welded base collar sleeve
    const sleeveGrad = ctx.createRadialGradient(-0.8, -0.8, 0.5, 0, 0, 3.2);
    sleeveGrad.addColorStop(0, isDarkSteel ? '#475569' : '#cbd5e1');
    sleeveGrad.addColorStop(0.6, isDarkSteel ? '#1e293b' : '#64748b');
    sleeveGrad.addColorStop(1, '#0f172a');
    ctx.fillStyle = sleeveGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 3.1, 0, Math.PI * 2);
    ctx.fill();

    // Pole accessories (reflective stripes, junction box, banner, speaker, pole ID)
    renderPoleAccessories(ctx, prop, angle, leanX, leanY, 3.1);

    // Leaning mast shaft when plastically bent by collision
    if (tilt > 0.04) {
      ctx.strokeStyle = isDarkSteel ? '#1e293b' : '#64748b';
      ctx.lineWidth = 4.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(leanX, leanY);
      ctx.stroke();

      ctx.strokeStyle = isDarkSteel ? '#475569' : '#cbd5e1';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, -0.5);
      ctx.lineTo(leanX, leanY - 0.5);
      ctx.stroke();
    }

    // Helper to draw a realistic cantilever bracket arm + luminaire head
    const drawArmAndHead = (dirSign: 1 | -1) => {
      const armAngle = dirSign === 1 ? angle : angle + Math.PI;
      const dCos = cosA * dirSign;
      const dSin = sinA * dirSign;
      const armTipX = leanX + dCos * reach;
      const armTipY = leanY + dSin * reach;

      // Triangular welded steel gusset reinforcement plate
      ctx.fillStyle = isDarkSteel ? '#1e293b' : '#475569';
      ctx.beginPath();
      ctx.moveTo(leanX - dSin * 1.4, leanY + dCos * 1.4);
      ctx.lineTo(leanX + dCos * 6.5, leanY + dSin * 6.5);
      ctx.lineTo(leanX + dSin * 1.4, leanY - dCos * 1.4);
      ctx.closePath();
      ctx.fill();

      // Tubular cantilever arm underside shadow
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(leanX, leanY);
      ctx.lineTo(armTipX, armTipY);
      ctx.stroke();

      // Main galvanized / graphite steel arm tube
      ctx.strokeStyle = isDarkSteel ? '#334155' : '#8596a8';
      ctx.lineWidth = 2.35;
      ctx.beginPath();
      ctx.moveTo(leanX, leanY);
      ctx.lineTo(armTipX, armTipY);
      ctx.stroke();

      // Cylindrical top specular zinc highlight strip
      ctx.strokeStyle = isDarkSteel ? '#64748b' : '#e2e8f0';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(leanX - dSin * 0.55, leanY + dCos * 0.55);
      ctx.lineTo(armTipX - dSin * 0.55, armTipY + dCos * 0.55);
      ctx.stroke();

      // Slip-fitter mounting collar band near luminaire head
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 2.9;
      ctx.beginPath();
      ctx.moveTo(leanX + dCos * (reach - 3.6), leanY + dSin * (reach - 3.6));
      ctx.lineTo(leanX + dCos * (reach - 1.9), leanY + dSin * (reach - 1.9));
      ctx.stroke();

      renderHighwayLuminaireHead(ctx, armTipX, armTipY, armAngle, prop, isLit, litIntensity);
    };

    drawArmAndHead(1);
    if (isTwin) {
      drawArmAndHead(-1);
    }

    // Octagonal tapered mast top cap with metallic highlight
    const capGrad = ctx.createRadialGradient(leanX - 0.8, leanY - 0.8, 0.3, leanX, leanY, 2.7);
    capGrad.addColorStop(0, isDarkSteel ? '#64748b' : '#f1f5f9');
    capGrad.addColorStop(0.55, isDarkSteel ? '#334155' : '#94a3b8');
    capGrad.addColorStop(1, '#1e293b');
    ctx.fillStyle = capGrad;
    ctx.beginPath();
    ctx.arc(leanX, leanY, 2.65, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 0.65;
    ctx.stroke();

    // Mounted surveillance camera & night motion floodlight if equipped
    if (hasPoleCamera(prop)) {
      renderMountedCameraAssembly(ctx, prop, leanX, leanY, nowMs);
    }

  } else if (prop.type === 'lamp_concrete') {
    // 2. БЕТОННАЯ ОПОРА ОСВЕЩЕНИЯ (СВ-95 / ЦЕНТРИФУГИРОВАННАЯ СК С ТРАВЕРСОЙ И ГУСАКОМ)
    const angle = baseAngle;
    const perpAngle = angle + Math.PI / 2;
    const tx = Math.cos(perpAngle);
    const ty = Math.sin(perpAngle);
    const isRound = prop.lampStyle === 'centrifuged_round';
    const isRusty = prop.lampStyle === 'weathered_rusty' || wear > 0.55;
    const isDouble = prop.armType === 'double';
    const reach = prop.armLength ?? 10.5;
    const spectral = getBulbSpectralColor(prop.bulbType, prop.type);

    // Ground contact AO & cracked asphalt foundation skirt
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.arc(0.9, 1.1, 6.4, 0, Math.PI * 2);
    ctx.fill();

    // Reinforced stepped concrete footing pad
    const footGrad = ctx.createLinearGradient(-5, -5, 5, 5);
    footGrad.addColorStop(0, '#a8a29e');
    footGrad.addColorStop(0.55, '#78716c');
    footGrad.addColorStop(1, '#44403c');
    ctx.fillStyle = footGrad;
    if (isRound) {
      ctx.beginPath();
      ctx.arc(0, 0, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#292524';
      ctx.lineWidth = 0.75;
      ctx.stroke();
    } else {
      ctx.fillRect(-4.8, -4.8, 9.6, 9.6);
      ctx.strokeStyle = '#292524';
      ctx.lineWidth = 0.85;
      ctx.strokeRect(-4.8, -4.8, 9.6, 9.6);
    }

    // Subtle moss/weathering flecks at weathered concrete base
    if (wear > 0.35) {
      ctx.fillStyle = 'rgba(77, 124, 15, 0.32)';
      ctx.fillRect(-4.4, 2.2, 2.2, 1.8);
      ctx.fillRect(2.1, -4.1, 1.8, 1.4);
    }

    // Pole accessories (reflective band, warning triangle, junction box, pole ID)
    renderPoleAccessories(ctx, prop, angle, 0, 0, 3.6);

    // Precast concrete pole shaft cross-section (chamfered SV-95 or cylindrical SK)
    const bodyGrad = ctx.createLinearGradient(-3.4, -3.4, 3.4, 3.4);
    bodyGrad.addColorStop(0, '#d6d3d1');
    bodyGrad.addColorStop(0.45, '#a8a29e');
    bodyGrad.addColorStop(1, '#57534e');
    ctx.fillStyle = bodyGrad;
    if (isRound) {
      ctx.beginPath();
      ctx.arc(0, 0, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#44403c';
      ctx.lineWidth = 0.7;
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(-2.7, -3.4);
      ctx.lineTo(2.7, -3.4);
      ctx.lineTo(3.4, -2.7);
      ctx.lineTo(3.4, 2.7);
      ctx.lineTo(2.7, 3.4);
      ctx.lineTo(-2.7, 3.4);
      ctx.lineTo(-3.4, 2.7);
      ctx.lineTo(-3.4, -2.7);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#44403c';
      ctx.lineWidth = 0.7;
      ctx.stroke();
    }

    // Concrete micro-aggregate speckles & hairline weathering crack
    ctx.fillStyle = '#57534e';
    ctx.fillRect(-1.6, -1.2, 0.9, 0.9);
    ctx.fillRect(1.1, 0.9, 1.0, 0.9);
    ctx.fillStyle = '#e7e5e4';
    ctx.fillRect(0.6, -1.7, 0.8, 0.8);
    if (wear > 0.4) {
      ctx.strokeStyle = 'rgba(41, 37, 36, 0.55)';
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(-2.6, 0.5);
      ctx.lineTo(-0.4, 1.2);
      ctx.lineTo(1.5, 2.6);
      ctx.stroke();
    }

    // Steel angle-iron traverse crossarm (траверса ЛЭП)
    ctx.strokeStyle = isRusty ? '#5c2d16' : '#1f2937';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'square';
    ctx.beginPath();
    ctx.moveTo(-tx * 7.5, -ty * 7.5);
    ctx.lineTo(tx * 7.5, ty * 7.5);
    ctx.stroke();

    ctx.strokeStyle = isRusty ? '#9a3412' : '#64748b';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(-tx * 7.2, -ty * 7.2);
    ctx.lineTo(tx * 7.2, ty * 7.2);
    ctx.stroke();

    // 2 Glazed porcelain pin insulators (фарфоровые изоляторы ШФ-10)
    for (const sign of [-1, 1]) {
      const ix = sign * tx * 6.4;
      const iy = sign * ty * 6.4;
      const insGrad = ctx.createRadialGradient(ix - 0.5, iy - 0.5, 0.2, ix, iy, 1.9);
      insGrad.addColorStop(0, '#ffffff');
      insGrad.addColorStop(0.65, '#e2e8f0');
      insGrad.addColorStop(1, '#94a3b8');
      ctx.fillStyle = insGrad;
      ctx.beginPath();
      ctx.arc(ix, iy, 1.85, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 0.5;
      ctx.stroke();
      // Tie-wire & top cap
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.arc(ix, iy, 0.65, 0, Math.PI * 2);
      ctx.fill();
    }

    // Rusted galvanized iron clamping band (хомут) with bolt ears
    ctx.save();
    ctx.rotate(angle);
    ctx.fillStyle = isRusty ? '#7c2d12' : '#292524';
    ctx.fillRect(-1.2, -4.1, 2.4, 8.2);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(-0.5, -4.5, 1.0, 0.8);
    ctx.fillRect(-0.5, 3.7, 1.0, 0.8);
    ctx.restore();

    // Curved gooseneck steel bracket(s) + Soviet РКУ / СПО-200 / ЖКУ luminaire head
    const drawConcreteBracketAndHead = (dirSign: 1 | -1) => {
      const bx = Math.cos(angle) * reach * dirSign;
      const by = Math.sin(angle) * reach * dirSign;
      const dCos = Math.cos(angle) * dirSign;
      const dSin = Math.sin(angle) * dirSign;

      // Steel bracket pipe with metallic highlight
      ctx.strokeStyle = isRusty ? '#431407' : '#1f2937';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(bx, by);
      ctx.stroke();

      ctx.strokeStyle = isRusty ? '#9a3412' : '#94a3b8';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(-dSin * 0.45, dCos * 0.45);
      ctx.lineTo(bx - dSin * 0.45, by + dCos * 0.45);
      ctx.stroke();

      // Vintage opaque Soviet enameled conical bell hood (РКУ / СПО-200) — light shines strictly DOWNWARD
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(dirSign === 1 ? angle : angle + Math.PI);

      // Subtle downward light spill peeking ONLY around the outer rim under the opaque hood at night
      if (isLit && litIntensity > 0.05 && !prop.glassShattered) {
        const [r, g, b] = spectral.rgb;
        const underGlow = ctx.createRadialGradient(0.6, 0, 2.6, 0.6, 0, 6.4);
        underGlow.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${(0.44 * litIntensity).toFixed(2)})`);
        underGlow.addColorStop(0.6, `rgba(${r}, ${g}, ${b}, ${(0.18 * litIntensity).toFixed(2)})`);
        underGlow.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
        ctx.fillStyle = underGlow;
        ctx.beginPath();
        ctx.ellipse(0.6, 0, 6.2, 5.4, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // 100% Opaque enameled steel top dome seen from above
      const hoodGrad = ctx.createRadialGradient(-0.8, -1.0, 0.4, 0.6, 0, 4.4);
      hoodGrad.addColorStop(0, isRusty ? '#a8a29e' : '#94a3b8');
      hoodGrad.addColorStop(0.42, isRusty ? '#57534e' : '#475569');
      hoodGrad.addColorStop(0.85, isRusty ? '#292524' : '#1e293b');
      hoodGrad.addColorStop(1, '#0f172a');
      ctx.fillStyle = hoodGrad;
      ctx.beginPath();
      ctx.ellipse(0.6, 0, 4.2, 3.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 0.75;
      ctx.stroke();

      // Stepped upper enameled crown ring
      ctx.strokeStyle = isRusty ? 'rgba(214, 211, 209, 0.35)' : 'rgba(203, 213, 225, 0.42)';
      ctx.lineWidth = 0.55;
      ctx.beginPath();
      ctx.ellipse(0.6, 0, 2.5, 2.1, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Top cast-iron socket collar & gooseneck entry locknut
      ctx.fillStyle = isRusty ? '#7c2d12' : '#334155';
      ctx.beginPath();
      ctx.arc(0.4, 0, 1.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 0.45;
      ctx.stroke();
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.arc(0.2, -0.25, 0.45, 0, Math.PI * 2);
      ctx.fill();

      // Weathered rust chips on aged Soviet enameled domes
      if (isRusty || wear > 0.48) {
        ctx.fillStyle = 'rgba(154, 52, 18, 0.55)';
        ctx.beginPath();
        ctx.arc(2.4, 1.3, 0.85, 0, Math.PI * 2);
        ctx.arc(-1.2, -1.6, 0.6, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    };

    drawConcreteBracketAndHead(1);
    if (isDouble) {
      drawConcreteBracketAndHead(-1);
    }

    if (hasPoleCamera(prop)) {
      renderMountedCameraAssembly(ctx, prop, 0, 0, nowMs);
    }

  } else if (prop.type === 'lamp') {
    // 3. ПАРКОВЫЙ / ДВОРОВЫЙ ФОНАРЬ (3 СТИЛЯ: ЧУГУННЫЙ КЛАССИЧЕСКИЙ, РЕТРО-ШАР, СОВРЕМЕННЫЙ ТОРШЕР)
    const style = prop.lampStyle ?? 'cast_iron_classic';
    const spectral = getBulbSpectralColor(prop.bulbType, prop.type);

    // Ground contact AO
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.arc(0.8, 1.0, 5.4, 0, Math.PI * 2);
    ctx.fill();

    // Fluted cast-iron / anthracite pedestal base at ground (0,0)
    const baseGrad = ctx.createRadialGradient(-1.2, -1.2, 0.6, 0, 0, 5.0);
    if (style === 'modern_bollard_tall') {
      baseGrad.addColorStop(0, '#64748b');
      baseGrad.addColorStop(0.55, '#334155');
      baseGrad.addColorStop(1, '#0f172a');
    } else {
      baseGrad.addColorStop(0, '#3f4f5f');
      baseGrad.addColorStop(0.55, '#1e293b');
      baseGrad.addColorStop(1, '#090d16');
    }
    ctx.fillStyle = baseGrad;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const r = i % 2 === 0 ? 4.9 : 4.55;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#020617';
    ctx.lineWidth = 0.65;
    ctx.stroke();

    // Perimeter flange bolts
    ctx.fillStyle = '#94a3b8';
    for (let b = 0; b < 4; b++) {
      const ba = (b * Math.PI) / 2 + Math.PI / 4;
      ctx.fillRect(Math.cos(ba) * 3.1 - 0.45, Math.sin(ba) * 3.1 - 0.45, 0.9, 0.9);
    }

    // Pole accessories if present
    renderPoleAccessories(ctx, prop, baseAngle, leanX, leanY, 3.2);

    // Leaning iron shaft when bent by vehicle impact
    if (tilt > 0.04) {
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(leanX, leanY);
      ctx.stroke();
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.moveTo(0, -0.4);
      ctx.lineTo(leanX, leanY - 0.4);
      ctx.stroke();
    }

    if (style === 'retro_globe') {
      // Frosted opal glass globe on dark steel collar (genuinely diffuses soft light through frosted glass + opaque top cap)
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(leanX, leanY, 3.8, 0, Math.PI * 2);
      ctx.fill();

      if (prop.glassShattered) {
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(leanX, leanY, 2.7, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 0.6;
        ctx.beginPath();
        ctx.moveTo(leanX - 1.6, leanY - 1.4); ctx.lineTo(leanX + 1.5, leanY + 1.5);
        ctx.stroke();
      } else if (isLit && litIntensity > 0.05) {
        ctx.globalAlpha = Math.min(1, 0.45 + litIntensity * 0.45);
        const glowGrad = ctx.createRadialGradient(leanX - 0.6, leanY - 0.6, 0.3, leanX, leanY, 3.25);
        glowGrad.addColorStop(0, spectral.lensOnMid);
        glowGrad.addColorStop(0.65, spectral.lensOnOuter);
        glowGrad.addColorStop(1, '#94a3b8');
        ctx.fillStyle = glowGrad;
        ctx.beginPath();
        ctx.arc(leanX, leanY, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      } else {
        // Milky frosted opal glass sphere with sky specular highlight
        const opalGrad = ctx.createRadialGradient(leanX - 1.0, leanY - 1.0, 0.4, leanX, leanY, 3.25);
        opalGrad.addColorStop(0, '#ffffff');
        opalGrad.addColorStop(0.55, '#e2e8f0');
        opalGrad.addColorStop(1, '#94a3b8');
        ctx.fillStyle = opalGrad;
        ctx.beginPath();
        ctx.arc(leanX, leanY, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 0.5;
        ctx.stroke();
      }

      // Small opaque dark cast-iron top vent/finial cap at apex of globe
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(leanX, leanY, 1.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#64748b';
      ctx.beginPath();
      ctx.arc(leanX - 0.25, leanY - 0.25, 0.38, 0, Math.PI * 2);
      ctx.fill();
    } else if (style === 'modern_bollard_tall') {
      // Sleek architectural dark-sky anthracite lantern: opaque circular roof cap, light spills ONLY under the eaves
      if (isLit && litIntensity > 0.05 && !prop.glassShattered) {
        const [r, g, b] = spectral.rgb;
        const eaveGrad = ctx.createRadialGradient(leanX, leanY, 3.2, leanX, leanY, 5.9);
        eaveGrad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${(0.45 * litIntensity).toFixed(2)})`);
        eaveGrad.addColorStop(0.6, `rgba(${r}, ${g}, ${b}, ${(0.18 * litIntensity).toFixed(2)})`);
        eaveGrad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
        ctx.fillStyle = eaveGrad;
        ctx.beginPath();
        ctx.arc(leanX, leanY, 5.9, 0, Math.PI * 2);
        ctx.fill();
      }

      // 100% Opaque brushed anthracite top reflector disc
      const topRoof = ctx.createRadialGradient(leanX - 1.1, leanY - 1.1, 0.3, leanX, leanY, 4.1);
      topRoof.addColorStop(0, '#64748b');
      topRoof.addColorStop(0.5, '#334155');
      topRoof.addColorStop(1, '#0f172a');
      ctx.fillStyle = topRoof;
      ctx.beginPath();
      ctx.arc(leanX, leanY, 4.05, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#020617';
      ctx.lineWidth = 0.65;
      ctx.stroke();

      // Chamfered inner ring & central stainless hex screw
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.4)';
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.arc(leanX, leanY, 2.7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath();
      ctx.arc(leanX, leanY, 0.65, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // 'cast_iron_classic': Ornate hexagonal cast-iron carriage lantern with OPAQUE pitched iron roof
      // Warm light spills ONLY out from underneath the hexagonal eaves around the side glass panes
      if (isLit && litIntensity > 0.05 && !prop.glassShattered) {
        const [r, g, b] = spectral.rgb;
        const eaveGlow = ctx.createRadialGradient(leanX, leanY, 2.6, leanX, leanY, 6.2);
        eaveGlow.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${(0.48 * litIntensity).toFixed(2)})`);
        eaveGlow.addColorStop(0.6, `rgba(${r}, ${g}, ${b}, ${(0.20 * litIntensity).toFixed(2)})`);
        eaveGlow.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
        ctx.fillStyle = eaveGlow;
        ctx.beginPath();
        ctx.arc(leanX, leanY, 6.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // 100% Opaque cast-iron hexagonal pitched roof (6 faceted metal roof panels)
      const facetShades = ['#334155', '#475569', '#273449', '#1e293b', '#172033', '#293548'];
      for (let i = 0; i < 6; i++) {
        const a1 = (i * Math.PI) / 3;
        const a2 = ((i + 1) * Math.PI) / 3;
        ctx.fillStyle = facetShades[i];
        ctx.beginPath();
        ctx.moveTo(leanX, leanY);
        ctx.lineTo(leanX + Math.cos(a1) * 3.85, leanY + Math.sin(a1) * 3.85);
        ctx.lineTo(leanX + Math.cos(a2) * 3.85, leanY + Math.sin(a2) * 3.85);
        ctx.closePath();
        ctx.fill();
      }

      // Outer hexagonal cast-iron eave border
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        const hx = leanX + Math.cos(a) * 3.85;
        const hy = leanY + Math.sin(a) * 3.85;
        if (i === 0) ctx.moveTo(hx, hy);
        else ctx.lineTo(hx, hy);
      }
      ctx.closePath();
      ctx.strokeStyle = '#090d16';
      ctx.lineWidth = 0.75;
      ctx.stroke();

      // Cast-iron hexagonal roof ribs meeting at bronze finial spire
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 0.55;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        ctx.moveTo(leanX, leanY);
        ctx.lineTo(leanX + Math.cos(a) * 3.7, leanY + Math.sin(a) * 3.7);
      }
      ctx.stroke();

      // Cast-iron / aged bronze finial cap at very top
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(leanX, leanY, 1.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#b45309';
      ctx.beginPath();
      ctx.arc(leanX - 0.2, leanY - 0.2, 0.52, 0, Math.PI * 2);
      ctx.fill();
    }

    if (hasPoleCamera(prop)) {
      renderMountedCameraAssembly(ctx, prop, leanX, leanY, nowMs);
    }

  } else if (prop.type === 'cctv_pole') {
    // 4. ОТДЕЛЬНАЯ ОПОРА ВИДЕОНАБЛЮДЕНИЯ С НОЧНОЙ ПОДСВЕТКОЙ ПО ДАТЧИКУ ДВИЖЕНИЯ
    // Ground contact AO
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.arc(0.8, 1.0, 5.6, 0, Math.PI * 2);
    ctx.fill();

    // Poured concrete plinth
    const plinthGrad = ctx.createRadialGradient(-1.2, -1.2, 0.6, 0, 0, 5.0);
    plinthGrad.addColorStop(0, '#9ca3af');
    plinthGrad.addColorStop(0.7, '#6b7280');
    plinthGrad.addColorStop(1, '#374151');
    ctx.fillStyle = plinthGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 4.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#1f2937';
    ctx.lineWidth = 0.65;
    ctx.stroke();

    // Square galvanized anchor flange with 4 bolts
    ctx.fillStyle = '#475569';
    ctx.fillRect(-3.4, -3.4, 6.8, 6.8);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 0.65;
    ctx.strokeRect(-3.4, -3.4, 6.8, 6.8);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(-2.7, -2.7, 1.0, 1.0);
    ctx.fillRect(1.7, -2.7, 1.0, 1.0);
    ctx.fillRect(-2.7, 1.7, 1.0, 1.0);
    ctx.fillRect(1.7, 1.7, 1.0, 1.0);

    // Pole accessories (reflective stripes, telemetry cabinet, warning sign, pole ID)
    renderPoleAccessories(ctx, prop, baseAngle, leanX, leanY, 2.8);

    // Leaning galvanized steel mast if bent
    if (tilt > 0.04) {
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 3.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(leanX, leanY);
      ctx.stroke();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(0, -0.4);
      ctx.lineTo(leanX, leanY - 0.4);
      ctx.stroke();
    }

    // Galvanized octagonal mast top cap + lightning finial / telemetry antenna stub
    const mastGrad = ctx.createRadialGradient(leanX - 0.7, leanY - 0.7, 0.3, leanX, leanY, 2.7);
    mastGrad.addColorStop(0, '#f1f5f9');
    mastGrad.addColorStop(0.55, '#94a3b8');
    mastGrad.addColorStop(1, '#334155');
    ctx.fillStyle = mastGrad;
    ctx.beginPath();
    ctx.arc(leanX, leanY, 2.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 0.65;
    ctx.stroke();

    // Small top lightning arrestor pin
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(leanX, leanY, 0.75, 0, Math.PI * 2);
    ctx.fill();

    // Mounted surveillance camera & motion-activated night floodlight assembly
    renderMountedCameraAssembly(ctx, prop, leanX, leanY, nowMs);

  } else if (prop.type === 'power_pole') {
    // RURAL WOODEN TELEGRAPH / POWER TRANSMISSION POLE
    const angle = prop.angle || 0;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);

    // Crossarm direction perpendicular to pole alignment
    const perpX = -sinA;
    const perpY = cosA;

    // Wooden crossarm beam (траверса — 3D pole & crossarm shadow cast in unified shadow lightmap)
    ctx.strokeStyle = '#3e2723';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'square';
    ctx.beginPath();
    ctx.moveTo(-perpX * 14, -perpY * 14);
    ctx.lineTo(perpX * 14, perpY * 14);
    ctx.stroke();

    // Crossarm steel diagonal support bracket
    ctx.strokeStyle = '#1c1917';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(-perpX * 8, -perpY * 8);
    ctx.lineTo(0, 0);
    ctx.lineTo(perpX * 8, perpY * 8);
    ctx.stroke();

    // 3 Ceramic / glass bell insulators (изоляторы ШФ-10)
    [-10, 0, 10].forEach(offset => {
      const ix = perpX * offset;
      const iy = perpY * offset;

      // Ceramic bell insulator (dark brown / amber glazed porcelain)
      ctx.fillStyle = '#3e2723';
      ctx.beginPath();
      ctx.arc(ix, iy, 1.8, 0, Math.PI * 2);
      ctx.fill();

      // Steel pin core
      ctx.fillStyle = '#1c1917';
      ctx.beginPath();
      ctx.arc(ix, iy, 1.0, 0, Math.PI * 2);
      ctx.fill();
    });

    // Central pole top cap
    ctx.fillStyle = '#27170e';
    ctx.beginPath();
    ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0f0a06';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  } else if (prop.type === 'power_pole_concrete') {
    // CENTRIFUGED REINFORCED CONCRETE UTILITY POLE (СВ-95 / СВ-110)
    const angle = prop.angle || 0;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const perpX = -sinA;
    const perpY = cosA;

    // Galvanized steel traverse beam perpendicular to wire direction
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 3.0;
    ctx.lineCap = 'square';
    ctx.beginPath();
    ctx.moveTo(-perpX * 11, -perpY * 11);
    ctx.lineTo(perpX * 11, perpY * 11);
    ctx.stroke();

    // Diagonal steel struts
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(-perpX * 6, -perpY * 6);
    ctx.lineTo(cosA * 1.5, sinA * 1.5);
    ctx.lineTo(perpX * 6, perpY * 6);
    ctx.stroke();

    // 3 Glass/polymer suspension insulators (-8, 0, +8 along crossarm)
    for (const offset of [-8, 0, 8]) {
      const ix = perpX * offset;
      const iy = perpY * offset;
      ctx.fillStyle = '#0284c7';
      ctx.beginPath();
      ctx.arc(ix, iy, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.arc(ix, iy, 0.85, 0, Math.PI * 2);
      ctx.fill();
    }

    // Top concrete cap
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.arc(0, 0, 3.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.1;
    ctx.stroke();

  } else if (prop.type === 'power_pylon_hv') {
    // HIGH-VOLTAGE STEEL LATTICE PYLON (Опора ЛЭП 35-500 кВ)
    const angle = prop.angle || 0;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const perpX = -sinA;
    const perpY = cosA;

    // 4 tapered lattice corners from base (+/-8.5) to waist (+/-4.2) to peak (0,0)
    const legs: [number, number][] = [
      [-8.5, -8.5],
      [8.5, -8.5],
      [8.5, 8.5],
      [-8.5, 8.5],
    ];
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let li = 0; li < 4; li++) {
      const [bx, by] = legs[li];
      const wx = bx * cosA - by * sinA;
      const wy = bx * sinA + by * cosA;
      ctx.moveTo(wx, wy);
      ctx.lineTo(wx * 0.42, wy * 0.42);
    }
    ctx.stroke();

    // Upper waist lattice frame
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    for (let li = 0; li < 4; li++) {
      const [ax, ay] = legs[li];
      const [bx, by] = legs[(li + 1) % 4];
      const w0x = (ax * cosA - ay * sinA) * 0.42;
      const w0y = (ax * sinA + ay * cosA) * 0.42;
      const w1x = (bx * cosA - by * sinA) * 0.42;
      const w1y = (bx * sinA + by * cosA) * 0.42;
      if (li === 0) ctx.moveTo(w0x, w0y);
      ctx.lineTo(w1x, w1y);
    }
    ctx.closePath();
    ctx.stroke();

    // Upper earth-wire crossarm (shorter)
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-perpX * 9 + cosA * 1.5, -perpY * 9 + sinA * 1.5);
    ctx.lineTo(perpX * 9 + cosA * 1.5, perpY * 9 + sinA * 1.5);
    ctx.stroke();

    // Main HV crossarm perpendicular to wire direction
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(-perpX * 16.5, -perpY * 16.5);
    ctx.lineTo(perpX * 16.5, perpY * 16.5);
    ctx.stroke();
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.0;
    ctx.stroke();

    // 3 Tempered-glass HV suspension insulator assemblies at -14, 0, +14
    for (const offset of [-14, 0, 14]) {
      const ix = perpX * offset;
      const iy = perpY * offset;
      ctx.fillStyle = '#0ea5e9';
      ctx.beginPath();
      ctx.arc(ix, iy, 2.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(ix, iy, 0.9, 0, Math.PI * 2);
      ctx.fill();
    }

    // Tower spire cap (aviation red/white tip on HV >= 110 kV)
    const isHighKv = (prop.voltageKv ?? 110) >= 110;
    ctx.fillStyle = isHighKv ? '#ef4444' : '#cbd5e1';
    ctx.beginPath();
    ctx.arc(0, 0, 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.0;
    ctx.stroke();

  } else if (prop.type === 'wind_turbine') {
    // UTILITY WIND TURBINE (Ветрогенератор с вращающимися лопастями)
    const angle = prop.angle || 0;
    const now = nowMs ?? Date.now();
    const spin = now * 0.0014 + (prop.x * 0.017 + prop.y * 0.023);

    ctx.save();
    ctx.rotate(angle);

    // Aerodynamic nacelle body
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(-5, -3.2, 13, 6.4);
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 0.9;
    ctx.strokeRect(-5, -3.2, 13, 6.4);

    // Aviation warning strobe on rear nacelle
    const strobeOn = Math.sin(now * 0.004 + prop.x) > 0.45;
    ctx.fillStyle = strobeOn ? '#ef4444' : '#7f1d1d';
    ctx.beginPath();
    ctx.arc(-3.5, 0, 1.3, 0, Math.PI * 2);
    ctx.fill();

    // Rotor hub at nose (7, 0) & 3 rotating blades seen at foreshortened top-down sweep
    ctx.translate(7.2, 0);
    for (let bi = 0; bi < 3; bi++) {
      const ba = spin + (bi * Math.PI * 2) / 3;
      const tipY = Math.sin(ba) * 32;
      const depth = Math.cos(ba);
      const bladeW = 1.8 + depth * 0.5;
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = Math.max(1.2, bladeW);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(depth * 4.5, tipY);
      ctx.stroke();

      // Red aviation warning stripe at blade tip
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = Math.max(1.1, bladeW * 0.85);
      ctx.beginPath();
      ctx.moveTo(depth * 3.8, tipY * 0.84);
      ctx.lineTo(depth * 4.5, tipY);
      ctx.stroke();
    }

    // Nose cone spinner
    ctx.fillStyle = '#f1f5f9';
    ctx.beginPath();
    ctx.arc(0, 0, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    ctx.restore();
  } else if (prop.type === 'water_tower') {
    // WATER TOWER UPPER RESERVOIR TURRET & CONICAL ROOF (Водонапорная башня)
    const tankR = 18.2;
    const now = nowMs ?? Date.now();

    // Steel balcony catwalk grating ring + safety railing
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, tankR + 2.4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#eab308';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.arc(0, 0, tankR + 3.1, 0, Math.PI * 2);
    ctx.stroke();

    // Cylindrical steel/timber-clad upper tank drum
    ctx.fillStyle = '#64748b';
    ctx.beginPath();
    ctx.arc(0, 0, tankR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Faceted 12-panel conical sheet-metal roof shaded toward top-left
    const panels = 12;
    for (let pi = 0; pi < panels; pi++) {
      const a0 = (pi / panels) * Math.PI * 2;
      const a1 = ((pi + 1) / panels) * Math.PI * 2;
      const midA = (a0 + a1) * 0.5;
      const shade = (Math.cos(midA + Math.PI * 0.75) + 1) * 0.5;
      ctx.fillStyle = shade > 0.55 ? '#94a3b8' : shade > 0.28 ? '#64748b' : '#475569';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a0) * tankR, Math.sin(a0) * tankR);
      ctx.lineTo(Math.cos(a1) * tankR, Math.sin(a1) * tankR);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.42)';
      ctx.lineWidth = 0.7;
      ctx.stroke();
    }

    // Blue municipal water ring stripe around eaves
    ctx.strokeStyle = '#0284c7';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.arc(0, 0, tankR - 1.2, 0, Math.PI * 2);
    ctx.stroke();

    // Roof vent cupola lantern
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.arc(0, 0, 4.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 0.9;
    ctx.stroke();

    // Aviation warning strobe on finial
    const strobeOn = Math.sin(now * 0.004 + prop.x * 0.13) > 0.35;
    ctx.fillStyle = strobeOn ? '#ef4444' : '#7f1d1d';
    ctx.beginPath();
    ctx.arc(0, 0, 1.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

// --- 22. INDUSTRIAL ENTRANCE GATE (ВЪЕЗДНЫЕ ВОРОТА КПП С КИРПИЧНЫМИ СТОЛБАМИ) ---
export function renderPropIndustrialGate(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  if (prop.isBroken) {
    // Destroyed gate checkpoint: broken brick pillar, bent steel gate leaf on ground
    ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
    ctx.fillRect(-35, -15, 70, 30);

    // Left fractured pillar
    ctx.fillStyle = '#78350f';
    ctx.fillRect(-38, -6, 12, 12);
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(-38, -6, 12, 12);

    // Scattered brick rubble
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = '#9a3412';
      ctx.fillRect(-22 + i * 7, -8 + (i % 3) * 6, 4, 3);
    }

    // Twisted, detached steel gate leaf
    ctx.save();
    ctx.translate(5, 2);
    ctx.rotate(0.35);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2;
    ctx.strokeRect(-18, -2, 36, 4);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(-10, -2, 6, 4);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-4, -2, 6, 4);
    ctx.restore();
    return;
  }

  // --- INTACT HIGH-FIDELITY INDUSTRIAL ENTRANCE GATE ---
  const spanW = 76; // 76px wide driveway gate span
  const hW = spanW / 2; // 38

  // 1. Asphalt Entrance Threshold Pad & Stop Markings
  ctx.fillStyle = '#334155';
  ctx.fillRect(-hW - 4, -14, spanW + 8, 28);
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 1;
  ctx.strokeRect(-hW - 4, -14, spanW + 8, 28);

  // Painted White Stop Line across driveway
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(-hW + 6, -1.5, spanW - 12, 3.0);

  // Red/Yellow Diagonal Warning Stripes on threshold curb
  for (let sx = -hW + 4; sx <= hW - 10; sx += 12) {
    ctx.fillStyle = (sx / 12) % 2 === 0 ? '#dc2626' : '#facc15';
    ctx.fillRect(sx, -13, 8, 2);
    ctx.fillRect(sx, 11, 8, 2);
  }

  // 2. Heavy Brick / Concrete Gate Posts (Столбы КПП с пирамидальными крышками)
  [-hW, hW - 12].forEach((px, idx) => {
    // Post Shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fillRect(px + 2, -6, 12, 14);

    // Red Brick / Masonry Body
    ctx.fillStyle = '#78350f';
    ctx.fillRect(px, -6, 12, 12);
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(px, -6, 12, 12);

    // Brick mortar joints
    ctx.strokeStyle = '#b45309';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(px, -2); ctx.lineTo(px + 12, -2);
    ctx.moveTo(px, 2);  ctx.lineTo(px + 12, 2);
    ctx.stroke();

    // Inner Face Warning Hazard Stripes (желто-черная зебра на торцах столбов)
    const innerX = idx === 0 ? px + 9.5 : px;
    for (let sy = -6; sy < 6; sy += 3) {
      ctx.fillStyle = (sy / 3) % 2 === 0 ? '#eab308' : '#0f172a';
      ctx.fillRect(innerX, sy, 2.5, 3);
    }

    // Concrete Pyramid Cap (Бетонный оголовок)
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.moveTo(px - 1, -6);
    ctx.lineTo(px + 6, -9);
    ctx.lineTo(px + 13, -6);
    ctx.lineTo(px + 6, -3);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // Red Reflector Light on top
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(px + 6, -9, 1.8, 0, Math.PI * 2);
    ctx.fill();
  });

  // 3. Opened Heavy Steel Double Gate Leaves (Распашные открытые створки ворот)
  // Left Gate Leaf (Angles back -60° into compound yard)
  ctx.save();
  ctx.translate(-hW + 10, -3);
  ctx.rotate(-0.85); // Opened inward
  renderGateLeaf(ctx, 32);
  ctx.restore();

  // Right Gate Leaf (Angles back +60° into compound yard)
  ctx.save();
  ctx.translate(hW - 10, -3);
  ctx.rotate(Math.PI + 0.85); // Opened inward
  renderGateLeaf(ctx, 32);
  ctx.restore();

  // 4. Yellow Safety Bollards in front of pillars
  ctx.fillStyle = '#eab308';
  ctx.beginPath();
  ctx.arc(-hW - 3, 8, 2.5, 0, Math.PI * 2);
  ctx.arc(hW + 3, 8, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 0.8;
  ctx.stroke();
}

function renderGateLeaf(ctx: CanvasRenderingContext2D, length: number) {
  // Gate Shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.fillRect(0, 2, length, 3);

  // Outer Tubular Steel Frame (Industrial Green)
  ctx.fillStyle = '#15803d';
  ctx.fillRect(0, -2, length, 4);
  ctx.strokeStyle = '#052e16';
  ctx.lineWidth = 1.0;
  ctx.strokeRect(0, -2, length, 4);

  // Vertical Tubular Pickets (Решетка ворот)
  ctx.strokeStyle = '#166534';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  for (let x = 4; x < length - 2; x += 4) {
    ctx.moveTo(x, -2);
    ctx.lineTo(x, 2);
  }
  ctx.stroke();

  // Red/White Diagonal Warning Panel on center of leaf
  const pw = 12;
  const px = (length - pw) / 2;
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(px, -2, pw, 4);
  for (let s = 0; s < pw; s += 3) {
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.moveTo(px + s, -2);
    ctx.lineTo(px + s + 2, -2);
    ctx.lineTo(px + s, 2);
    ctx.lineTo(px + s - 2, 2);
    ctx.closePath();
    ctx.fill();
  }

  // Circular Speed Limit / STOP Decal on gate
  ctx.fillStyle = '#ef4444';
  ctx.beginPath();
  ctx.arc(length * 0.75, 0, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(length * 0.75, 0, 2.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(length * 0.75 - 1.2, -0.5, 2.4, 1.0);
}

// ==========================================
// --- COTTAGE DISTRICT INFRASTRUCTURE PROPS ---
// ==========================================

export function getPlotHashKey(prop: StreetProp): number {
  if (prop.plotId) {
    let h = 0;
    for (let i = 0; i < prop.plotId.length; i++) h = (h * 31 + prop.plotId.charCodeAt(i)) >>> 0;
    return h;
  }
  if (prop.id) {
    const m = prop.id.match(/plot_\d+/);
    if (m) {
      let h = 0;
      for (let i = 0; i < m[0].length; i++) h = (h * 31 + m[0].charCodeAt(i)) >>> 0;
      return h;
    }
  }
  // Spatial plot bucket fallback (~320px plot cell)
  const cellX = Math.floor(prop.x / 320);
  const cellY = Math.floor(prop.y / 320);
  return ((cellX * 73856093) ^ (cellY * 19349663)) >>> 0;
}

// --- 1. VERTICAL WOODEN PICKET FENCE (ДЕРЕВЯННЫЙ ВЕРТИКАЛЬНЫЙ ШТАКЕТНИК) ---
export function renderPropFenceWoodVertical(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  const hash = getPlotHashKey(prop);

  const w = prop.gateWidth ?? 36;
  const halfW = w / 2;

  // Natural wood tone palettes based on deterministic plot hash (1 consistent color per plot!)
  const palettes = [
    { main: '#b45309', light: '#d97706', dark: '#78350f', post: '#542907' }, // Classic warm pine
    { main: '#92400e', light: '#b45309', dark: '#542907', post: '#3b1c04' }, // Cedar stain
    { main: '#78716c', light: '#a8a29e', dark: '#44403c', post: '#292524' }, // Weathered grey timber
    { main: '#15803d', light: '#22c55e', dark: '#166534', post: '#14532d' }, // Country green paint
  ];
  const pal = palettes[hash % palettes.length];

  if (prop.isBroken) {
    // Smashed / derelict wooden fence: snapped rails, tilted pickets, splinters
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.fillRect(-halfW, 3, w, 6);

    // Snapped posts
    ctx.fillStyle = pal.post;
    ctx.fillRect(-halfW, -3, 4, 8);
    ctx.fillRect(halfW - 4, -1, 4, 7);

    // Broken horizontal stringers askew
    ctx.save();
    ctx.rotate(0.18);
    ctx.fillStyle = pal.dark;
    ctx.fillRect(-halfW + 3, -2, halfW, 2.2);
    ctx.restore();

    ctx.save();
    ctx.rotate(-0.25);
    ctx.fillStyle = pal.dark;
    ctx.fillRect(0, 1, halfW - 2, 2.2);
    ctx.restore();

    // Tilted and missing pickets
    const pickets = [-14, -10, -6, -2, 3, 7, 12];
    pickets.forEach((px, idx) => {
      if ((hash + idx) % 4 === 0) return; // knocked completely off
      ctx.save();
      const tilt = ((hash * (idx + 1)) % 7 - 3) * 0.12;
      ctx.translate(px, 0);
      ctx.rotate(tilt);
      ctx.fillStyle = pal.main;
      ctx.fillRect(-1.5, -3.5, 3, 7);
      ctx.fillStyle = pal.light;
      ctx.fillRect(-1.5, -3.5, 1, 7);
      ctx.restore();
    });

    // Splinter debris on ground
    ctx.fillStyle = pal.main;
    ctx.fillRect(-8, 4, 3.5, 1.2);
    ctx.fillRect(5, 5, 4.0, 1.0);
    ctx.fillRect(2, -4, 2.5, 1.2);
    return;
  }

  // --- INTACT STATE ---
  // 1. Soft ground contact shadow under fence
  ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
  ctx.fillRect(-halfW - 1, 2.5, w + 2, 3.5);

  // 2. Square Timber End Posts (Опорные деревянные столбы)
  ctx.fillStyle = pal.post;
  ctx.fillRect(-halfW - 1, -4, 4.5, 8);
  ctx.fillRect(halfW - 3.5, -4, 4.5, 8);

  // Post top pyramid cap highlights
  ctx.fillStyle = pal.light;
  ctx.fillRect(-halfW - 0.5, -3.5, 3.5, 1.5);
  ctx.fillRect(halfW - 3, -3.5, 3.5, 1.5);

  // 3. Two Horizontal Joists / Stringer Beams (Продольные деревянные прожилины)
  if (w > 6) {
    ctx.fillStyle = pal.dark;
    ctx.fillRect(-halfW + 3, -2.5, w - 6, 2.2);
    ctx.fillRect(-halfW + 3, 0.6, w - 6, 2.2);

    // Stringer bevel highlight
    ctx.fillStyle = pal.light;
    ctx.fillRect(-halfW + 3, -2.5, w - 6, 0.6);
    ctx.fillRect(-halfW + 3, 0.6, w - 6, 0.6);
  }

  // 4. Vertical Pickets (Штакетины) neatly spaced with shaped tops
  const picketStep = 4.2;
  const usableW = Math.max(0, w - 8);
  const picketCount = usableW > 0 ? Math.max(1, Math.round(usableW / picketStep)) : 0;
  const startX = picketCount > 1 ? -((picketCount - 1) * picketStep) / 2 : 0;

  for (let i = 0; i < picketCount; i++) {
    const px = startX + i * picketStep;
    const picketW = 2.8;
    const picketH = 7.2;
    const topY = -picketH / 2;

    // Drop shadow under individual picket
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    ctx.fillRect(px - picketW / 2 + 0.6, topY + 0.6, picketW, picketH);

    // Main picket body
    ctx.fillStyle = pal.main;
    ctx.beginPath();
    ctx.roundRect(px - picketW / 2, topY, picketW, picketH, 1.2);
    ctx.fill();

    // Wood grain highlight strip on left edge
    ctx.fillStyle = pal.light;
    ctx.fillRect(px - picketW / 2, topY + 0.4, 0.8, picketH - 0.8);

    // Darker shadow bevel on right edge
    ctx.fillStyle = pal.dark;
    ctx.fillRect(px + picketW / 2 - 0.7, topY + 0.4, 0.7, picketH - 0.8);

    // Fastening nail heads at joist intersections
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(px - 0.4, -1.8, 0.8, 0.8);
    ctx.fillRect(px - 0.4, 1.3, 0.8, 0.8);
  }
}

// --- 2. VERTICAL METAL FENCE / CORRUGATED PROFILE (ЗАБОР ИЗ ПРОФНАСТИЛА / ЕВРОШТАКЕТНИКА) ---
export function renderPropFenceMetalVertical(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  const hash = getPlotHashKey(prop);

  const w = prop.gateWidth ?? 36;
  const halfW = w / 2;

  // Popular suburban color coats (1 consistent color per plot!)
  const palettes = [
    { base: '#3b2015', light: '#5c3321', dark: '#24130c', cap: '#1c0f0a' }, // RAL 8017 Chocolate
    { base: '#14532d', light: '#166534', dark: '#052e16', cap: '#052e16' }, // RAL 6005 Moss Green
    { base: '#1e293b', light: '#334155', dark: '#0f172a', cap: '#0f172a' }, // RAL 7016 Anthracite
    { base: '#831843', light: '#9d174d', dark: '#500724', cap: '#4c0519' }, // RAL 3005 Wine Red
  ];
  const pal = palettes[hash % palettes.length];

  if (prop.isBroken) {
    // Smashed corrugated sheet: bent sheet, buckled posts
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(-halfW, 2, w, 7);

    // Bent left post
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-halfW, -3, 3.5, 7);

    // Crumpled corrugated sheet
    ctx.save();
    ctx.rotate(0.24);
    ctx.fillStyle = pal.base;
    ctx.fillRect(-halfW + 4, -4, halfW + 4, 8);
    // Scratch exposing silver zinc/steel core
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(-halfW + 6, -2, halfW, 1.2);
    ctx.restore();

    ctx.save();
    ctx.rotate(-0.18);
    ctx.fillStyle = pal.dark;
    ctx.fillRect(0, 0, halfW - 3, 7);
    ctx.restore();
    return;
  }

  // --- INTACT STATE ---
  // 1. Concrete / brick plinth foundation strip underneath
  ctx.fillStyle = '#57534e';
  ctx.fillRect(-halfW - 1, -2, w + 2, 4);
  ctx.fillStyle = '#78716c';
  ctx.fillRect(-halfW - 1, -2, w + 2, 0.8);

  // 2. Tubular steel posts with pyramid caps
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-halfW - 1, -3.5, 3.8, 7);
  ctx.fillRect(halfW - 2.8, -3.5, 3.8, 7);

  ctx.fillStyle = '#475569';
  ctx.fillRect(-halfW - 0.5, -3.5, 2.8, 1.2);
  ctx.fillRect(halfW - 2.3, -3.5, 2.8, 1.2);

  // 3. Corrugated vertical ribs profile (трапециевидный профиль профлиста)
  const ribW = 3.6;
  for (let rx = -halfW + 3; rx < halfW - 2.5; rx += ribW) {
    const rw = Math.min(ribW, halfW - 2 - rx);
    if (rw < 1.2) break;
    // Shaded trough
    ctx.fillStyle = pal.dark;
    ctx.fillRect(rx, -2.5, rw * 0.5, 5);

    // Raised crest
    ctx.fillStyle = pal.base;
    ctx.fillRect(rx + rw * 0.5, -3, rw * 0.5, 6);

    // Specular highlight on edge of crest
    ctx.fillStyle = pal.light;
    ctx.fillRect(rx + rw * 0.5, -3, Math.min(0.8, rw * 0.5), 6);

    // Self-tapping roofing screws with colored washer
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(rx + rw * 0.5 + 0.3, -1.8, 0.7, 0.7);
    ctx.fillRect(rx + rw * 0.5 + 0.3, 1.2, 0.7, 0.7);
  }

  // 4. Protective top finish coping rail (П-образная финишная планка)
  if (w > 4) {
    ctx.fillStyle = pal.cap;
    ctx.fillRect(-halfW + 2, -3.2, w - 4, 1.2);
    ctx.fillStyle = pal.light;
    ctx.fillRect(-halfW + 2, -3.2, w - 4, 0.4);
  }
}

// --- 3. WICKET GATE (АККУРАТНАЯ КАЛИТКА С РУЧКОЙ И ЗАМКОМ) ---
export function renderPropWicketGate(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  const w = 26;
  const halfW = 13;
  const hash = getPlotHashKey(prop);

  if (prop.isBroken) {
    // Unhinged wicket hanging loose
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.fillRect(-halfW, 2, w, 6);

    // Posts still standing
    ctx.fillStyle = '#451a03';
    ctx.fillRect(-halfW - 1, -4, 4, 8);
    ctx.fillRect(halfW - 3, -4, 4, 8);

    // Tilted gate leaf
    ctx.save();
    ctx.rotate(0.38);
    ctx.fillStyle = '#92400e';
    ctx.fillRect(-halfW + 3, -3, w - 6, 6);
    ctx.restore();
    return;
  }

  // 1. Flagstone / concrete threshold paver on ground under wicket
  ctx.fillStyle = '#78716c';
  ctx.fillRect(-halfW - 1, -5, w + 2, 10);
  ctx.strokeStyle = '#a8a29e';
  ctx.lineWidth = 1;
  ctx.strokeRect(-halfW - 1, -5, w + 2, 10);

  // Transverse joint line on threshold
  ctx.strokeStyle = '#44403c';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(0, -5);
  ctx.lineTo(0, 5);
  ctx.stroke();

  // 2. Flanking Decorative Brick / Steel Pillars with Caps
  ctx.fillStyle = '#7f1d1d'; // warm red brick
  ctx.fillRect(-halfW - 2, -4.5, 5, 9);
  ctx.fillRect(halfW - 3, -4.5, 5, 9);

  // Pillar brick joint pattern
  ctx.strokeStyle = '#fecaca';
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.moveTo(-halfW - 2, 0); ctx.lineTo(-halfW + 3, 0);
  ctx.moveTo(halfW - 3, 0); ctx.lineTo(halfW + 2, 0);
  ctx.stroke();

  // Pillar concrete cap stones with bevel
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(-halfW - 2.5, -5.2, 6, 2.2);
  ctx.fillRect(halfW - 3.5, -5.2, 6, 2.2);

  // 3. Gate Leaf (Створка калитки: открытая или закрытая)
  const leafW = w - 6;

  if (prop.isOpen) {
    // --- OPEN WICKET GATE (Распахнута во двор) ---
    ctx.save();
    ctx.translate(-halfW + 2.5, -2);
    ctx.rotate(-1.48); // Open ~85 degrees into the yard

    // Shadow of open leaf
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.fillRect(0, 2, leafW, 3.5);

    // Open leaf body
    ctx.fillStyle = '#b45309';
    ctx.fillRect(0, -2.4, leafW, 4.8);
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 1;
    ctx.strokeRect(0, -2.4, leafW, 4.8);

    // Diagonal brace
    ctx.strokeStyle = '#542907';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(2, -1.8);
    ctx.lineTo(leafW - 2, 1.8);
    ctx.stroke();

    // Lever handle
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(leafW - 3.5, -0.6, 1.8, 2.4);
    ctx.restore();
  } else {
    // --- CLOSED WICKET GATE ---
    ctx.fillStyle = '#b45309';
    ctx.fillRect(-halfW + 3, -2.8, leafW, 5.6);

    // Inner frame bevel
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 1;
    ctx.strokeRect(-halfW + 3, -2.8, leafW, 5.6);

    // Diagonal support brace (укосина)
    ctx.strokeStyle = '#542907';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-halfW + 4, -2.2);
    ctx.lineTo(halfW - 4, 2.2);
    ctx.stroke();

    // Slender vertical infill slats
    ctx.fillStyle = '#d97706';
    for (let sx = -halfW + 6; sx < halfW - 4; sx += 3.4) {
      ctx.fillRect(sx, -2.4, 1.8, 4.8);
    }

    // Polished Brass Lever Handle & Escutcheon Plate (Ручка и замок калитки)
    ctx.fillStyle = '#f59e0b'; // brass plate
    ctx.fillRect(halfW - 4.5, -0.6, 1.8, 2.8);
    // Lever handle sticking out
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(halfW - 5.5, -0.2, 2.0, 0.8);
    // Keyhole
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(halfW - 4.1, 1.0, 0.8, 0.8);
  }

  // 4. Heavy Steel Hinges on left post
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-halfW + 1.5, -2.2, 2.5, 1.2);
  ctx.fillRect(-halfW + 1.5, 1.2, 2.5, 1.2);
}

// --- 4. COTTAGE VEHICLE GATE (ШИРОКИЕ ВЪЕЗДНЫЕ ВОРОТА ВО ДВОР / В ГАРАЖ) ---
export function renderPropCottageGate(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  const w = prop.gateWidth ?? 72;
  const halfW = w / 2;
  const hash = getPlotHashKey(prop);

  if (prop.isBroken) {
    // Smashed vehicular gate: bent steel leaves, shattered brick pillar
    ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
    ctx.fillRect(-halfW, 3, w, 8);

    // Left gate leaf bent wide
    ctx.save();
    ctx.translate(-halfW + 5, 0);
    ctx.rotate(0.5);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, -3, 30, 6);
    ctx.restore();

    // Right gate leaf buckled inwards
    ctx.save();
    ctx.translate(halfW - 5, 0);
    ctx.rotate(-0.35);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-30, -3, 30, 6);
    ctx.restore();

    // Crumbled brick chunks on ground
    ctx.fillStyle = '#b91c1c';
    ctx.fillRect(-halfW - 2, 4, 3, 2);
    ctx.fillRect(halfW + 1, 5, 2.5, 2.5);
    return;
  }

  // 1. Gravel / Concrete Driveway Threshold (Въездной пандус)
  ctx.fillStyle = '#57534e';
  ctx.fillRect(-halfW - 2, -6, w + 4, 12);
  ctx.strokeStyle = '#78716c';
  ctx.lineWidth = 1;
  ctx.strokeRect(-halfW - 2, -6, w + 4, 12);

  // Wheel rut guide lines through gate threshold
  ctx.fillStyle = '#3a2514';
  ctx.fillRect(-halfW + 8, -6, 8, 12);
  ctx.fillRect(halfW - 16, -6, 8, 12);

  // 2. Heavy Brick Entrance Pillars with Pyramidal Stone Caps
  const pillarW = 6.5;
  const pillarH = 10;
  // Left Pillar
  ctx.fillStyle = '#991b1b'; // clinker red brick
  ctx.fillRect(-halfW - pillarW + 1, -pillarH / 2, pillarW, pillarH);
  ctx.fillStyle = '#cbd5e1'; // stone pyramid cap
  ctx.fillRect(-halfW - pillarW, -pillarH / 2 - 1, pillarW + 2, 2.2);

  // Right Pillar
  ctx.fillStyle = '#991b1b';
  ctx.fillRect(halfW - 1, -pillarH / 2, pillarW, pillarH);
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(halfW - 2, -pillarH / 2 - 1, pillarW + 2, 2.2);

  // 3. Two Swinging Gate Leaves (Левая и правая створки ворот: открыты или закрыты)
  const leafW = halfW - 2;

  if (prop.isOpen) {
    // --- OPEN VEHICULAR GATES (Распахнуты во двор для проезда машин) ---
    // Left leaf swung open -95° inward into yard
    ctx.save();
    ctx.translate(-halfW + 1, -2);
    ctx.rotate(-1.65);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
    ctx.fillRect(0, 2, leafW, 4);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, -2.4, leafW, 4.8);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1;
    ctx.strokeRect(0, -2.4, leafW, 4.8);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(2, -1.8); ctx.lineTo(leafW - 2, 1.8);
    ctx.moveTo(2, 1.8); ctx.lineTo(leafW - 2, -1.8);
    ctx.stroke();
    ctx.restore();

    // Right leaf swung open +95° inward into yard
    ctx.save();
    ctx.translate(halfW - 1, -2);
    ctx.rotate(1.65 + Math.PI);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
    ctx.fillRect(0, 2, leafW, 4);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, -2.4, leafW, 4.8);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1;
    ctx.strokeRect(0, -2.4, leafW, 4.8);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(2, -1.8); ctx.lineTo(leafW - 2, 1.8);
    ctx.moveTo(2, 1.8); ctx.lineTo(leafW - 2, -1.8);
    ctx.stroke();
    ctx.restore();
  } else {
    // --- CLOSED VEHICULAR GATES ---
    // Left leaf
    ctx.fillStyle = '#1e293b'; // Charcoal graphite gate frame
    ctx.fillRect(-halfW + 2, -2.6, leafW, 5.2);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1;
    ctx.strokeRect(-halfW + 2, -2.6, leafW, 5.2);

    // Left leaf diagonal cross-brace
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-halfW + 3, -2.0); ctx.lineTo(-2, 2.0);
    ctx.moveTo(-halfW + 3, 2.0); ctx.lineTo(-2, -2.0);
    ctx.stroke();

    // Left leaf vertical bars
    ctx.fillStyle = '#475569';
    for (let bx = -halfW + 6; bx < -4; bx += 4) {
      ctx.fillRect(bx, -2.2, 1.5, 4.4);
    }

    // Right leaf
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(1, -2.6, leafW, 5.2);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1;
    ctx.strokeRect(1, -2.6, leafW, 5.2);

    // Right leaf diagonal cross-brace
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(2, -2.0); ctx.lineTo(halfW - 3, 2.0);
    ctx.moveTo(2, 2.0); ctx.lineTo(halfW - 3, -2.0);
    ctx.stroke();

    // Right leaf vertical bars
    ctx.fillStyle = '#475569';
    for (let bx = 5; bx < halfW - 5; bx += 4) {
      ctx.fillRect(bx, -2.2, 1.5, 4.4);
    }

    // 5. Central Vertical Locking Drop-Bolt & Floor Receiver Stop
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(-0.8, -1.2, 1.6, 3.4);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-1.2, 1.5, 2.4, 1.2);
  }

  // 4. Heavy Steel Strap Hinges on Pillars
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-halfW, -2.2, 4, 1.4);
  ctx.fillRect(-halfW, 1.0, 4, 1.4);
  ctx.fillRect(halfW - 4, -2.2, 4, 1.4);
  ctx.fillRect(halfW - 4, 1.0, 4, 1.4);
}

// --- 5. GARDEN PATH TILE / STEPPING STONES (ШАГОВЫЕ САДОВЫЕ ПЛИТЫ С ЦВЕТОЧНЫМИ КЛУМБАМИ) ---
export function renderPropGardenPathTile(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  let hash = 0;
  const idStr = prop.id || 'path_tile';
  for (let i = 0; i < idStr.length; i++) hash = (hash * 31 + idStr.charCodeAt(i)) >>> 0;

  // 3 Natural irregular sandstone flagstones (натуральный плитняк)
  const stones = [
    { dx: -8, dy: -1, rx: 6.5, ry: 4.5, angle: 0.15 },
    { dx: 0, dy: 1, rx: 5.5, ry: 5.0, angle: -0.22 },
    { dx: 8, dy: -0.5, rx: 6.0, ry: 4.2, angle: 0.10 }
  ];

  stones.forEach((st, idx) => {
    ctx.save();
    ctx.translate(st.dx, st.dy);
    ctx.rotate(st.angle);

    // Drop shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.beginPath();
    ctx.ellipse(0.8, 1.2, st.rx, st.ry, 0, 0, Math.PI * 2);
    ctx.fill();

    // Stone base tone (warm natural sandstone or grey river slab)
    const stoneHue = idx % 2 === 0 ? '#78716c' : '#854d0e';
    ctx.fillStyle = stoneHue;
    ctx.beginPath();
    ctx.ellipse(0, 0, st.rx, st.ry, 0, 0, Math.PI * 2);
    ctx.fill();

    // Surface texture highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.beginPath();
    ctx.ellipse(-1.2, -1.0, st.rx * 0.65, st.ry * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();

    // Dark chisel edge
    ctx.strokeStyle = 'rgba(28, 25, 23, 0.4)';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    ctx.restore();
  });

  // Small flower blossoms / clover sprouts along the stone edges
  if (hash % 2 === 0) {
    // Little pink/white cottage blossoms
    ctx.fillStyle = '#ec4899';
    ctx.beginPath();
    ctx.arc(-4, -6, 1.4, 0, Math.PI * 2);
    ctx.arc(5, 5, 1.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(-4.3, -6.3, 0.7, 0.7);
    ctx.fillRect(4.7, 4.7, 0.7, 0.7);
  }
}

// =========================================================================
// 32. GARAGE COOPERATIVE ATMOSPHERE & CLUTTER PROPS
// =========================================================================

/**
 * 1. GARAGE SOFA (Гаражный диван / кресло)
 * Authentic worn-out outdoor faux-leather couch where garage owners relax, chat, and drink tea.
 */
export function renderPropGarageSofa(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  let hash = 0;
  for (let i = 0; i < prop.id.length; i++) hash = (hash * 31 + prop.id.charCodeAt(i)) >>> 0;
  const isMaroon = (hash % 2) === 0;
  const baseHex = isMaroon ? '#5c201c' : '#4a2e1a';
  const darkHex = isMaroon ? '#36120f' : '#29170b';
  const lightHex = isMaroon ? '#7a2d27' : '#664026';

  // Soft two-pass ground ambient contact shadow
  ctx.fillStyle = 'rgba(7, 11, 22, 0.16)';
  ctx.beginPath();
  ctx.roundRect(-9.2, -4.8, 20.4, 12.4, 2.4);
  ctx.fill();
  ctx.fillStyle = 'rgba(7, 11, 22, 0.28)';
  ctx.beginPath();
  ctx.roundRect(-9.2, -5.0, 19.6, 11.6, 2.1);
  ctx.fill();

  // Brick/wooden support blocks subtly peeking under sofa corners
  ctx.fillStyle = '#78350f';
  ctx.fillRect(-9.4, -5.2, 2.2, 1.8);
  ctx.fillRect(7.2, -5.2, 2.2, 1.8);
  ctx.fillRect(-9.4, 3.8, 2.2, 1.8);
  ctx.fillRect(7.2, 3.8, 2.2, 1.8);

  // Main sofa outer frame (exact top-down view)
  ctx.fillStyle = darkHex;
  ctx.beginPath();
  ctx.roundRect(-9.5, -5.5, 19, 11, 1.9);
  ctx.fill();

  // Twin worn leatherette seat cushions with radial dome shading & piping
  for (const cx of [-8.0, 0.2]) {
    const cg = ctx.createRadialGradient(cx + 3.4, 1.2, 0.6, cx + 3.9, 1.8, 5.2);
    cg.addColorStop(0, lightHex);
    cg.addColorStop(0.65, baseHex);
    cg.addColorStop(1, darkHex);
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.roundRect(cx, -1.6, 7.8, 6.8, 1.2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.lineWidth = 0.55;
    ctx.stroke();
    // Stitched inner piping
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 0.3;
    ctx.beginPath();
    ctx.roundRect(cx + 0.55, -1.05, 6.7, 5.7, 0.85);
    ctx.stroke();
  }

  // Tufted padded backrest bolster along top edge (-5.5)
  const bg = ctx.createLinearGradient(0, -5.5, 0, -1.8);
  bg.addColorStop(0, lightHex);
  bg.addColorStop(0.55, baseHex);
  bg.addColorStop(1, darkHex);
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(-8.4, -5.4, 16.8, 3.6, 1.1);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 0.5;
  ctx.stroke();

  // Backrest tufted dimples
  for (const tx of [-5.2, 0, 5.2]) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
    ctx.beginPath();
    ctx.arc(tx, -3.6, 0.75, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = darkHex;
    ctx.beginPath();
    ctx.arc(tx, -3.6, 0.35, 0, Math.PI * 2);
    ctx.fill();
  }

  // Rolled armrests left & right
  for (const ax of [-9.5, 7.3]) {
    const ag = ctx.createLinearGradient(ax, 0, ax + 2.2, 0);
    ag.addColorStop(0, darkHex);
    ag.addColorStop(0.45, lightHex);
    ag.addColorStop(1, darkHex);
    ctx.fillStyle = ag;
    ctx.beginPath();
    ctx.roundRect(ax, -5.4, 2.2, 10.8, 1.0);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 0.45;
    ctx.stroke();
  }

  // Split leatherette tear exposing yellow upholstery foam on right seat cushion
  ctx.fillStyle = '#ca8a04';
  ctx.beginPath();
  ctx.ellipse(3.6, 2.3, 1.8, 0.9, 0.18, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1c1917';
  ctx.lineWidth = 0.45;
  ctx.stroke();

  // Reinforced silver duct tape repair patch across left cushion seam
  ctx.save();
  ctx.translate(-4.0, 1.2);
  ctx.rotate(-0.12);
  const tapeG = ctx.createLinearGradient(-2.4, -0.6, 2.4, 0.6);
  tapeG.addColorStop(0, '#94a3b8');
  tapeG.addColorStop(0.5, '#cbd5e1');
  tapeG.addColorStop(1, '#64748b');
  ctx.fillStyle = tapeG;
  ctx.fillRect(-2.4, -0.65, 4.8, 1.3);
  ctx.restore();

  // Makeshift wooden fruit crate side table (exact top-down slatted planks)
  ctx.fillStyle = 'rgba(7, 11, 22, 0.25)';
  ctx.fillRect(10.8, -1.7, 5.2, 5.2);
  ctx.fillStyle = '#78350f';
  ctx.fillRect(10.5, -2.0, 5.0, 5.0);
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#a16207' : '#854d0e';
    ctx.fillRect(10.7, -1.8 + i * 1.62, 4.6, 1.32);
  }
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 0.5;
  ctx.strokeRect(10.5, -2.0, 5.0, 5.0);

  // Tin can ashtray with ash & cigarette butt on the crate
  const ashG = ctx.createRadialGradient(12.7, 0.2, 0.2, 13.0, 0.5, 1.3);
  ashG.addColorStop(0, '#94a3b8');
  ashG.addColorStop(0.7, '#e2e8f0');
  ashG.addColorStop(1, '#475569');
  ctx.fillStyle = ashG;
  ctx.beginPath();
  ctx.arc(13, 0.5, 1.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.arc(13, 0.5, 0.85, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ea580c';
  ctx.fillRect(13.2, 0.65, 0.65, 0.35);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(12.6, 0.65, 0.6, 0.35);
}

/**
 * 2. GARAGE WORKBENCH (Верстак с тисками и инструментом)
 * Heavy welded steel table outside a garage with a bench vise, hammer, wrenches, and toolbox.
 */
export function renderPropGarageWorkbench(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  // Ground drop shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.beginPath();
  ctx.ellipse(2, 2.5, 13, 7, 0, 0, Math.PI * 2);
  ctx.fill();

  // Steel legs with mounting pads
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-11, -5, 2.2, 2.2);
  ctx.fillRect(8.8, -5, 2.2, 2.2);
  ctx.fillRect(-11, 2.8, 2.2, 2.2);
  ctx.fillRect(8.8, 2.8, 2.2, 2.2);

  // Heavy timber / sheet steel table surface
  ctx.fillStyle = '#334155';
  ctx.fillRect(-11.5, -5.5, 23, 11);
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1;
  ctx.strokeRect(-11.5, -5.5, 23, 11);

  // Heavy wooden insert planks
  ctx.fillStyle = '#78350f';
  ctx.fillRect(-10.5, -4.5, 14, 9);
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 0.6;
  ctx.strokeRect(-10.5, -4.5, 14, 9);

  // Dark oily grease smudges on the bench
  ctx.fillStyle = 'rgba(15, 23, 42, 0.65)';
  ctx.beginPath();
  ctx.ellipse(-4, 0, 4, 2.5, 0.3, 0, Math.PI * 2);
  ctx.fill();

  // CAST-IRON BENCH VISE (Тиски) mounted on the right edge
  ctx.fillStyle = '#1e293b'; // Base swivel
  ctx.fillRect(5, -4, 5.5, 5);
  ctx.fillStyle = '#475569'; // Fixed jaw
  ctx.fillRect(5.5, -3.5, 4.5, 2);
  ctx.fillStyle = '#64748b'; // Moving jaw
  ctx.fillRect(5.5, -0.5, 4.5, 1.8);
  // Threaded lead screw spindle & handle
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(7.7, 1.2); ctx.lineTo(7.7, 4.2);
  ctx.stroke();
  ctx.fillStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.arc(7.7, 1.2, 0.8, 0, Math.PI * 2);
  ctx.arc(7.7, 4.2, 0.8, 0, Math.PI * 2);
  ctx.fill();

  // Hand tools on the table: Ball-peen hammer & combination wrench
  // Hammer
  ctx.fillStyle = '#d97706'; // Wooden handle
  ctx.fillRect(-8, -2, 6, 1);
  ctx.fillStyle = '#475569'; // Steel head
  ctx.fillRect(-9, -2.7, 1.6, 2.4);

  // Wrench
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(-7, 2); ctx.lineTo(-2, 2.5);
  ctx.stroke();

  // Red metal portable toolbox
  ctx.fillStyle = '#b91c1c';
  ctx.fillRect(-1, -3.8, 4.5, 2.6);
  ctx.strokeStyle = '#7f1d1d';
  ctx.lineWidth = 0.6;
  ctx.strokeRect(-1, -3.8, 4.5, 2.6);
  // Silver toolbox handle
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(0.8, -4.5, 1, 0.8);
}

/**
 * 3. GARAGE DIRT PILE (Куча влажного грунта / земли)
 * 3D volumetric mound of excavated dark soil with weeds and a shovel stuck in it.
 */
export function renderPropGarageDirtPile(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  let hash = 0;
  for (let i = 0; i < prop.id.length; i++) hash = (hash * 31 + prop.id.charCodeAt(i)) >>> 0;

  // Ground contact shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.beginPath();
  ctx.ellipse(1.5, 2, 12, 9, 0.1, 0, Math.PI * 2);
  ctx.fill();

  // Base dark loam mound
  ctx.fillStyle = '#22150b';
  ctx.beginPath();
  ctx.ellipse(0, 0, 11, 8.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Secondary contour layer
  ctx.fillStyle = '#332011';
  ctx.beginPath();
  ctx.ellipse(-1, -1, 9, 6.8, -0.1, 0, Math.PI * 2);
  ctx.fill();

  // Crest peak layer
  ctx.fillStyle = '#452b17';
  ctx.beginPath();
  ctx.ellipse(-2, -2, 6, 4.5, 0.15, 0, Math.PI * 2);
  ctx.fill();

  // Soil flecks, pebbles, clods
  ctx.fillStyle = '#170f07';
  ctx.fillRect(-6, 2, 2, 1.5);
  ctx.fillRect(3, -4, 1.8, 1.8);
  ctx.fillRect(5, 3, 2.2, 1.6);
  ctx.fillRect(-2, 4, 1.5, 1.2);

  // Gravel flecks
  ctx.fillStyle = '#78716c';
  ctx.fillRect(-4, -3, 1.5, 1.2);
  ctx.fillRect(2, 1, 1.2, 1.2);
  ctx.fillRect(-1, -5, 1.3, 1.3);

  // Sprouting wild weeds / nettles on the flanks
  ctx.fillStyle = '#365314';
  ctx.beginPath();
  ctx.arc(-7, 3, 2, 0, Math.PI * 2);
  ctx.arc(6, -2, 2.2, 0, Math.PI * 2);
  ctx.arc(1, 6, 1.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#4d7c0f';
  ctx.fillRect(-7.2, 2.8, 1, 1);
  ctx.fillRect(5.8, -2.2, 1, 1);

  // Shovel stuck in the mound
  ctx.save();
  ctx.rotate(0.35);
  // Wooden shaft
  ctx.fillStyle = '#b45309';
  ctx.fillRect(-1, -11, 1.4, 9);
  // Shovel blade in dirt
  ctx.fillStyle = '#78350f';
  ctx.fillRect(-2.5, -2, 4.4, 3);
  ctx.restore();
}

/**
 * 4. GARAGE SAND PILE (Куча речного/карьерного песка)
 * Golden construction sand with gravel and an old steel bucket.
 */
export function renderPropGarageSandPile(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  // Shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
  ctx.beginPath();
  ctx.ellipse(1.5, 2, 11.5, 8.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Base sand mound
  ctx.fillStyle = '#854d0e';
  ctx.beginPath();
  ctx.ellipse(0, 0, 10.5, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Mid contour layer
  ctx.fillStyle = '#a16207';
  ctx.beginPath();
  ctx.ellipse(-1, -1, 8.5, 6, -0.1, 0, Math.PI * 2);
  ctx.fill();

  // Top highlight ridge
  ctx.fillStyle = '#ca8a04';
  ctx.beginPath();
  ctx.ellipse(-2, -2, 5.5, 4, 0.1, 0, Math.PI * 2);
  ctx.fill();

  // Granular texture dots
  ctx.fillStyle = '#713f12';
  ctx.fillRect(-5, 1, 1.5, 1.2);
  ctx.fillRect(4, -3, 1.5, 1.5);
  ctx.fillRect(2, 3, 1.5, 1.2);
  ctx.fillRect(-3, -4, 1.2, 1.2);

  // Old dented zinc bucket sitting tilted on the sand slope
  ctx.fillStyle = '#64748b';
  ctx.beginPath();
  ctx.arc(5, 1, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.arc(5, 1, 1.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(4, -0.5, 2, 0.6); // wire handle
}

/**
 * 5. GARAGE TIRES HEAP (Свалка старых автомобильных покрышек)
 * Large cluster of worn tires thrown in a heap, with pooled rainwater and weeds.
 */
export function renderPropGarageTiresHeap(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  // Ground shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
  ctx.beginPath();
  ctx.ellipse(2, 2.5, 13, 10, 0.1, 0, Math.PI * 2);
  ctx.fill();

  const drawSingleTire = (x: number, y: number, r: number, innerR: number, angle: number = 0) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);

    // Tire outer rubber
    ctx.fillStyle = '#18181b';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    // Tread ring
    ctx.strokeStyle = '#27272a';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Tire sidewall bevel
    ctx.fillStyle = '#27272a';
    ctx.beginPath();
    ctx.arc(0, 0, r - 1.2, 0, Math.PI * 2);
    ctx.fill();

    // Inner rim hole
    ctx.fillStyle = '#09090b';
    ctx.beginPath();
    ctx.arc(0, 0, innerR, 0, Math.PI * 2);
    ctx.fill();

    // Pooled rainwater in the bottom of the tire
    ctx.fillStyle = 'rgba(30, 41, 59, 0.8)';
    ctx.beginPath();
    ctx.arc(0.5, 0.5, innerR * 0.7, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  };

  // Base layer of tires lying flat
  drawSingleTire(-5, -3, 6.2, 3.2, 0.2);
  drawSingleTire(5, -2, 6.5, 3.3, -0.4);
  drawSingleTire(-2, 4, 6.0, 3.0, 0.6);
  drawSingleTire(4, 4, 5.8, 2.8, -0.1);

  // Top tilted tires leaning into the pile
  drawSingleTire(0, 0, 6.8, 3.4, 0.1);

  // Weeds poking through the tire centers
  ctx.fillStyle = '#365314';
  ctx.beginPath();
  ctx.arc(-5, -3, 1.8, 0, Math.PI * 2);
  ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#4d7c0f';
  ctx.fillRect(-0.5, -0.5, 1.2, 1.2);
}

/**
 * 6. GARAGE SCRAP METAL (Гора металлолома, ржавые автозапчасти)
 * Rusted car doors, bent exhaust pipes, suspension springs, and sheet metal.
 */
export function renderPropGarageScrapMetal(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  // Ground drop shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.beginPath();
  ctx.ellipse(2, 2.5, 14, 11, 0, 0, Math.PI * 2);
  ctx.fill();

  // Base rust-stained soil
  ctx.fillStyle = '#3c1d0b';
  ctx.beginPath();
  ctx.ellipse(0, 0, 12, 9, 0, 0, Math.PI * 2);
  ctx.fill();

  // Crumpled red automotive door/fender with rust holes
  ctx.save();
  ctx.rotate(0.2);
  ctx.fillStyle = '#7f1d1d'; // faded red primer/paint
  ctx.fillRect(-9, -6, 12, 7);
  ctx.strokeStyle = '#450a0a';
  ctx.lineWidth = 0.8;
  ctx.strokeRect(-9, -6, 12, 7);
  // Rust holes eaten through sheet metal
  ctx.fillStyle = '#1c1917';
  ctx.beginPath();
  ctx.ellipse(-6, -4, 1.6, 1.2, 0.3, 0, Math.PI * 2);
  ctx.ellipse(-2, -2, 2.2, 1.4, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Heavy automotive suspension coil spring (пружина подвески)
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (let sx = -8; sx <= 2; sx += 2) {
    ctx.arc(sx, 3, 2.5, -Math.PI * 0.4, Math.PI * 0.4);
  }
  ctx.stroke();

  // Curved exhaust pipe with rusted muffler canister (глушитель)
  ctx.strokeStyle = '#9a3412';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(8, -8);
  ctx.bezierCurveTo(4, -4, 2, 2, -6, 5);
  ctx.stroke();

  // Muffler canister
  ctx.fillStyle = '#7c2d12';
  ctx.beginPath();
  ctx.roundRect(1, -5, 7, 3.5, 1.2);
  ctx.fill();
  ctx.strokeStyle = '#431407';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  // Cast iron brake rotor (тормозной диск с ржавчиной)
  ctx.fillStyle = '#78350f';
  ctx.beginPath();
  ctx.arc(5, 4, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1c1917';
  ctx.beginPath();
  ctx.arc(5, 4, 1.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.arc(5, 4, 3.2, 0, Math.PI * 2);
  ctx.stroke();
}

/**
 * 7. TARP-COVERED CAR (Автомобиль под брезентом)
 * A mystery classic car wrapped completely under a weathered canvas tarp with tie-down ropes.
 */
export function renderPropTarpCoveredCar(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  let hash = 0;
  for (let i = 0; i < prop.id.length; i++) hash = (hash * 31 + prop.id.charCodeAt(i)) >>> 0;
  const isSlate = (hash % 2) === 0;

  // Heavy car drop shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.beginPath();
  ctx.roundRect(-21, -11, 42, 22, 5);
  ctx.fill();

  // Canvas tarp main envelope (shows classic sedan silhouette)
  ctx.fillStyle = isSlate ? '#334155' : '#3f3f46';
  ctx.beginPath();
  ctx.roundRect(-20, -10, 40, 20, 4);
  ctx.fill();
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 1.0;
  ctx.stroke();

  // Cabin roof bulge under canvas
  ctx.fillStyle = isSlate ? '#475569' : '#52525b';
  ctx.beginPath();
  ctx.roundRect(-7, -8, 16, 16, 2.5);
  ctx.fill();

  // Hood & trunk folds & creases
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  // Hood crease
  ctx.moveTo(-19, -4); ctx.lineTo(-8, -4);
  ctx.moveTo(-19, 4); ctx.lineTo(-8, 4);
  // Windshield transition slope
  ctx.moveTo(-8, -8); ctx.lineTo(-8, 8);
  // Rear window transition slope
  ctx.moveTo(9, -8); ctx.lineTo(9, 8);
  // Trunk crease
  ctx.moveTo(10, -5); ctx.lineTo(19, -5);
  ctx.moveTo(10, 5); ctx.lineTo(19, 5);
  ctx.stroke();

  // Wheel arch bulges showing under the tarp
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-16, -10.5, 6, 1.5);
  ctx.fillRect(10, -10.5, 6, 1.5);
  ctx.fillRect(-16, 9, 6, 1.5);
  ctx.fillRect(10, 9, 6, 1.5);

  // Diagonal tie-down ropes / bungee cords strapped tightly across
  ctx.strokeStyle = '#d97706';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(-18, -10); ctx.lineTo(-10, 10);
  ctx.moveTo(-6, -10); ctx.lineTo(2, 10);
  ctx.moveTo(4, -10); ctx.lineTo(12, 10);
  ctx.moveTo(12, -10); ctx.lineTo(19, 10);
  ctx.stroke();

  // Grommet eyelets along bottom edge
  ctx.fillStyle = '#e2e8f0';
  for (let rx = -16; rx <= 16; rx += 8) {
    ctx.fillRect(rx, -9.8, 1, 1);
    ctx.fillRect(rx, 8.8, 1, 1);
  }
}

/**
 * 8. CAR ON BLOCKS (Автомобиль на колодках / кирпичах)
 * Vintage project sedan undergoing restoration, front wheels removed, on wooden/brick piers.
 */
export function renderPropCarOnBlocks(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  let hash = 0;
  for (let i = 0; i < prop.id.length; i++) hash = (hash * 31 + prop.id.charCodeAt(i)) >>> 0;
  const bodyColor = (hash % 2 === 0) ? '#0284c7' : '#ca8a04'; // turquoise or ochre

  // Vehicle ground shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.beginPath();
  ctx.roundRect(-20, -10, 40, 20, 3);
  ctx.fill();

  // Brick & sleeper support piers under car jacking points
  ctx.fillStyle = '#991b1b'; // red bricks
  ctx.fillRect(-15, -11, 4, 3);
  ctx.fillRect(-15, 8, 4, 3);
  ctx.fillStyle = '#78350f'; // wooden railway sleeper blocks under rear
  ctx.fillRect(11, -11, 4, 3);
  ctx.fillRect(11, 8, 4, 3);

  // Rear wheels (still mounted)
  ctx.fillStyle = '#18181b';
  ctx.fillRect(9, -11.5, 7, 2.5);
  ctx.fillRect(9, 9, 7, 2.5);

  // Main vehicle body (Soviet classic sedan shape)
  ctx.fillStyle = bodyColor;
  ctx.beginPath();
  ctx.roundRect(-19, -9, 38, 18, 3);
  ctx.fill();
  ctx.strokeStyle = '#1c1917';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  // Front left fender in red primer (загрунтованное крыло)
  ctx.fillStyle = '#7f1d1d';
  ctx.fillRect(-19, -9, 9, 5);

  // Cabin roof & glass
  ctx.fillStyle = '#0f172a'; // Windshield & rear glass
  ctx.fillRect(-7, -8, 14, 16);
  ctx.fillStyle = bodyColor; // Roof panel
  ctx.fillRect(-5, -7.5, 10, 15);
  ctx.strokeStyle = '#cbd5e1'; // Chrome rain gutters
  ctx.lineWidth = 0.6;
  ctx.strokeRect(-5, -7.5, 10, 15);

  // Front bumper (chrome with rubber overriders)
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(-19.5, -8, 1.2, 16);
  ctx.fillStyle = '#09090b';
  ctx.fillRect(-19.8, -5, 1, 2);
  ctx.fillRect(-19.8, 3, 1, 2);

  // FRONT WHEELS REMOVED! Empty wheel wells exposing cast iron brake drums
  ctx.fillStyle = '#0f172a'; // Wheel well recess
  ctx.fillRect(-16, -9.5, 6, 2);
  ctx.fillRect(-16, 7.5, 6, 2);

  // Cast iron brake drums (Тормозные барабаны со шпильками)
  ctx.fillStyle = '#78350f';
  ctx.beginPath();
  ctx.arc(-13, -9.5, 2.2, 0, Math.PI * 2);
  ctx.arc(-13, 9.5, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e2e8f0'; // Wheel studs
  ctx.fillRect(-13.5, -10, 1, 1);
  ctx.fillRect(-13.5, 9, 1, 1);

  // The two removed wheels leaning against the front door
  ctx.fillStyle = '#18181b';
  ctx.beginPath();
  ctx.arc(-6, -11, 3.5, 0, Math.PI * 2);
  ctx.arc(1, -11, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#94a3b8'; // Stamped steel wheel center
  ctx.beginPath();
  ctx.arc(-6, -11, 1.8, 0, Math.PI * 2);
  ctx.arc(1, -11, 1.8, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * 9. OIL BARREL CLUSTER (Бочки из-под ГСМ с масляным разливом)
 * Three 200-liter drums: blue, rusty red, and one knocked over with spilled oil.
 */
export function renderPropOilBarrelCluster(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  // Massive dark engine oil spill oozing from the tipped drum into the dirt
  ctx.fillStyle = 'rgba(15, 12, 10, 0.85)';
  ctx.beginPath();
  ctx.ellipse(-3, 3, 9, 6, -0.3, 0, Math.PI * 2);
  ctx.fill();
  // Oil glossy iridescent highlight
  ctx.fillStyle = 'rgba(40, 50, 45, 0.4)';
  ctx.beginPath();
  ctx.ellipse(-3, 3, 5, 3, -0.3, 0, Math.PI * 2);
  ctx.fill();

  // Ground drop shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.beginPath();
  ctx.ellipse(1, 2, 11, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  // 1. Upright Blue 200L Drum
  ctx.fillStyle = '#1d4ed8';
  ctx.beginPath();
  ctx.arc(-4, -3, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1e3a8a';
  ctx.lineWidth = 1;
  ctx.stroke();
  // Rolled chime rim & bungs
  ctx.strokeStyle = '#93c5fd';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.arc(-4, -3, 3.8, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(-5, -4, 1.2, 1.2);

  // 2. Upright Rusty Red Drum
  ctx.fillStyle = '#9a3412';
  ctx.beginPath();
  ctx.arc(4, -2, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#431407';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.strokeStyle = '#d97706';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.arc(4, -2, 3.8, 0, Math.PI * 2);
  ctx.stroke();

  // 3. Tipped-over Drum on its side
  ctx.save();
  ctx.translate(-1, 4);
  ctx.rotate(0.3);
  ctx.fillStyle = '#475569';
  ctx.fillRect(-5, -3, 10, 6);
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 0.8;
  ctx.strokeRect(-5, -3, 10, 6);
  // Ribs on cylinder
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(-1.5, -3); ctx.lineTo(-1.5, 3);
  ctx.moveTo(1.5, -3); ctx.lineTo(1.5, 3);
  ctx.stroke();
  // Open bung draining oil
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(-4, 0, 1.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * 10. GARAGE TRASH HEAP (Куча гаражного мусора и отходов)
 * Cardboard boxes, motor oil bottles, car battery, fan belts, and oily rags.
 */
export function renderPropGarageTrashHeap(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  // Ground shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
  ctx.beginPath();
  ctx.ellipse(1.5, 2, 11, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Torn cardboard box (разорванная картонная коробка)
  ctx.fillStyle = '#a16207';
  ctx.fillRect(-7, -5, 8, 7);
  ctx.strokeStyle = '#713f12';
  ctx.lineWidth = 0.7;
  ctx.strokeRect(-7, -5, 8, 7);
  // Torn box flaps
  ctx.fillStyle = '#ca8a04';
  ctx.beginPath();
  ctx.moveTo(-7, -5); ctx.lineTo(-9, -7); ctx.lineTo(-3, -5);
  ctx.fill();

  // Blue plastic 5-liter canister ("ТОСОЛ")
  ctx.fillStyle = '#0284c7';
  ctx.beginPath();
  ctx.roundRect(2, -4, 6, 4.5, 1);
  ctx.fill();
  ctx.fillStyle = '#f8fafc'; // White cap
  ctx.fillRect(6, -5, 1.5, 1.2);
  // Handle cutout
  ctx.fillStyle = '#0369a1';
  ctx.fillRect(3.5, -3, 2.5, 1.2);

  // Black plastic 4-liter oil bottle
  ctx.fillStyle = '#18181b';
  ctx.fillRect(-3, 1, 5, 4);
  ctx.fillStyle = '#ef4444'; // Red cap
  ctx.fillRect(1, 0, 1.2, 1);

  // Discarded car battery (АКБ 6СТ-55)
  ctx.fillStyle = '#27272a';
  ctx.fillRect(3, 2, 6, 4.5);
  ctx.strokeStyle = '#09090b';
  ctx.lineWidth = 0.6;
  ctx.strokeRect(3, 2, 6, 4.5);
  // Battery lead terminals
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(3.8, 2.5, 1.2, 1.2);
  ctx.fillRect(7, 2.5, 1.2, 1.2);

  // Oily crumpled shop rag
  ctx.fillStyle = '#b45309';
  ctx.beginPath();
  ctx.arc(-5, 3, 2, 0, Math.PI * 2);
  ctx.fill();

  // Coiled rubber fan belt
  ctx.strokeStyle = '#09090b';
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  ctx.arc(-1, -1, 3, 0, Math.PI * 2);
  ctx.stroke();
}

// --- RAILWAY & STATION INFRASTRUCTURE PROPS ---

/**
 * 1. RAILWAY MAST SIGNAL (Железнодорожный мачтовый линзовый светофор)
 */
export function renderPropRailwaySignal(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  if (prop.isBroken) {
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 14, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    // Toppled mast pole
    ctx.fillStyle = '#475569';
    ctx.fillRect(-12, -2, 24, 4);
    // Damaged lens box on ground
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(8, -4, 7, 8);
    // Shattered glass lens shards
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(11, -2, 1.5, 1.5);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(13, 1, 1.5, 1.5);
    ctx.restore();
    return;
  }
  // If intact: RailwaySignalingSystem.renderAllSignals in renderer.ts renders standing signals upright
}

/**
 * 2. RAILWAY BUFFER STOP (Путевой упор с амортизатором)
 */
export function renderPropRailwayBufferStop(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  // Ground shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
  ctx.fillRect(-12, -4, 24, 8);

  // Timber/steel main horizontal beam
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-10, -3, 20, 6);

  // Diagonal red/white hazard stripes
  const numStripes = 6;
  const stripeW = 20 / numStripes;
  for (let i = 0; i < numStripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#dc2626' : '#f8fafc';
    ctx.fillRect(-10 + i * stripeW, -2.6, stripeW, 5.2);
  }

  // Twin circular buffer discs
  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.arc(-6, 0, 2.5, 0, Math.PI * 2);
  ctx.arc(6, 0, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#020617';
  ctx.beginPath();
  ctx.arc(-6, 0, 1.6, 0, Math.PI * 2);
  ctx.arc(6, 0, 1.6, 0, Math.PI * 2);
  ctx.fill();

  // Center red warning lamp
  ctx.fillStyle = '#ef4444';
  ctx.fillRect(-1.5, -1.5, 3, 3);
}

/**
 * 3. RAILWAY SWITCH BOX (Электропривод стрелочного перевода СП-6М)
 */
export function renderPropRailwaySwitchBox(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
  ctx.fillRect(-6, -4, 12, 8);

  // Cast iron body
  ctx.fillStyle = '#334155';
  ctx.fillRect(-5, -3.5, 10, 7);
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 0.8;
  ctx.strokeRect(-5, -3.5, 10, 7);

  // Machine cover with ribs
  ctx.fillStyle = '#475569';
  ctx.fillRect(-4, -2.5, 8, 5);

  // Yellow high-voltage symbol
  ctx.fillStyle = '#eab308';
  ctx.fillRect(-1, -1, 2, 2);

  // Operating rod extending to track (рабочая тяга)
  ctx.fillStyle = '#64748b';
  ctx.fillRect(5, -0.6, 6, 1.2);
}

/**
 * 4. RAILWAY LEVEL CROSSING LIGHTS (Светофор переездной автоматической сигнализации)
 */
export function renderPropRailwayCrossingLight(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  // Ground shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
  ctx.beginPath();
  ctx.ellipse(1, 2, 8, 7, 0, 0, Math.PI * 2);
  ctx.fill();

  // Foundation
  ctx.fillStyle = '#64748b';
  ctx.fillRect(-5, -5, 10, 10);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(-4, -4, 8, 8);

  // Mast top-down
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
  ctx.fill();

  // Acoustic bell
  ctx.fillStyle = '#92400e';
  ctx.beginPath();
  ctx.arc(0, 0, 1.5, 0, Math.PI * 2);
  ctx.fill();

  // St. Andrew's Cross board edge facing +X
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(1.5, -9, 1.5, 18);
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(1.5, -9, 1.5, 2.2);
  ctx.fillRect(1.5, 6.8, 1.5, 2.2);

  // Lantern heads with visor hoods
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0.8, -7, 2, 14);

  // Red lenses
  ctx.fillStyle = '#ef4444';
  ctx.beginPath();
  ctx.arc(2.5, -5, 1.4, 0, Math.PI * 2);
  ctx.arc(2.5, 5, 1.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fca5a5';
  ctx.beginPath();
  ctx.arc(2.8, -5, 0.6, 0, Math.PI * 2);
  ctx.arc(2.8, 5, 0.6, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * 5. RAILWAY CROSSING BARRIER GATE (Шлагбаум переезда)
 */
export function renderPropRailwayCrossingGate(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  if (prop.isBroken) {
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 10, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-3, -3, 6, 6);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(2, -1, 16, 2.2);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(6, -1, 3.5, 2.2);
    ctx.fillRect(13, -1, 3.5, 2.2);
    ctx.restore();
    return;
  }

  const sig = RailwaySignalingSystem.getSignal(prop.id, (prop as any).railwaySignalId, prop.x, prop.y);
  const isClosed = sig ? (sig.currentAspect === 'red_alternating_flashing' || sig.currentAspect === 'red') : false;

  ctx.save();
  // Foundation
  ctx.fillStyle = '#64748b';
  ctx.fillRect(-5, -5, 10, 10);

  // Mechanism housing cabinet
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(-3.5, -4, 7, 8);
  ctx.fillStyle = '#334155';
  ctx.fillRect(-3, -3.5, 6, 7);

  // Counterweight
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(-2, -9, 4, 5);

  // Rotary hub
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(0, 2, 2.2, 0, Math.PI * 2);
  ctx.fill();

  // In strict top-down, when open boom points up towards camera (0 length projected)
  if (isClosed) {
    const boomLen = 42;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
    ctx.fillRect(0.8, 3.2, 2.4, boomLen);

    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(-1.2, 2, 2.4, boomLen);

    // Red reflective stripes
    ctx.fillStyle = '#dc2626';
    for (let by = 5; by < boomLen; by += 7) {
      ctx.fillRect(-1.2, 2 + by, 2.4, 3.5);
    }
  }

  ctx.restore();
}

/**
 * 6. RAILWAY PLATFORM SIGN (Указатель платформы)
 */
export function renderPropRailwayPlatformSign(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  // Dual steel stanchions
  ctx.fillStyle = '#475569';
  ctx.fillRect(-12, -1, 2, 2);
  ctx.fillRect(10, -1, 2, 2);

  // Blue enamel sign board
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(-15, -4, 30, 8);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 0.6;
  ctx.strokeRect(-15, -4, 30, 8);

  // Crisp text
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 3.5px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('СТЕПНАЯ', 0, 0);
}

/**
 * 7. RAILWAY STATION CLOCK (Вокзальные часы)
 */
export function renderPropRailwayClock(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  // Cast iron ornate wall bracket
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-2, -1, 4, 2);

  // Circular clock casing with brass rim
  ctx.fillStyle = '#b45309';
  ctx.beginPath();
  ctx.arc(0, 0, 6, 0, Math.PI * 2);
  ctx.fill();

  // White dial face
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(0, 0, 5, 0, Math.PI * 2);
  ctx.fill();

  // Hour marks
  ctx.fillStyle = '#0f172a';
  for (let a = 0; a < Math.PI * 2; a += Math.PI / 6) {
    const hx = Math.cos(a) * 4;
    const hy = Math.sin(a) * 4;
    ctx.fillRect(hx - 0.4, hy - 0.4, 0.8, 0.8);
  }

  // Black clock hands
  ctx.strokeStyle = '#020617';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(1.8, -2.5); // Hour hand
  ctx.moveTo(0, 0); ctx.lineTo(-2.2, -1.0); // Minute hand
  ctx.stroke();

  // Red second hand
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(0.5, 3.5);
  ctx.stroke();
}

/**
 * 8. RAILWAY PICKET POST (Путевой пикетный столбик ПК)
 */
export function renderPropRailwayPicketPost(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  // Ground shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.beginPath();
  ctx.ellipse(1, 1, 3, 2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Concrete post painted white
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(-1.5, -4, 3, 8);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 0.5;
  ctx.strokeRect(-1.5, -4, 3, 8);

  // Black diagonal top cap
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.moveTo(-1.5, -4); ctx.lineTo(1.5, -2); ctx.lineTo(1.5, -4);
  ctx.fill();

  // Black painted picket number
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 3px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('4', 0, 2);
}

/**
 * 9. FALLEN FOREST LOG (Поваленное замшелое бревно с трутовиками и корой)
 */
export function renderPropFallenLog(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  const isBirch = ((prop.variant ?? 0) % 3) === 1;
  const halfL = 17;
  const halfW = 3.8;

  // Soft forest-floor ambient shadow
  ctx.fillStyle = 'rgba(6, 20, 10, 0.42)';
  ctx.beginPath();
  ctx.ellipse(0.8, 1.5, halfL + 1.8, halfW + 1.4, 0, 0, Math.PI * 2);
  ctx.fill();

  // Broken side branch stubs
  ctx.fillStyle = isBirch ? '#cbd5e1' : '#3e2723';
  ctx.beginPath();
  ctx.moveTo(-6, -halfW + 0.5);
  ctx.lineTo(-9, -halfW - 3.5);
  ctx.lineTo(-7, -halfW - 3.8);
  ctx.lineTo(-4, -halfW + 0.5);
  ctx.moveTo(7, halfW - 0.5);
  ctx.lineTo(10, halfW + 3.2);
  ctx.lineTo(8.2, halfW + 3.6);
  ctx.lineTo(5.2, halfW - 0.5);
  ctx.fill();

  // Main cylindrical log body
  ctx.fillStyle = isBirch ? '#e2e8f0' : '#4a2c1d';
  ctx.beginPath();
  ctx.roundRect(-halfL, -halfW, halfL * 2, halfW * 2, 2.2);
  ctx.fill();

  // Shaded underside of log
  ctx.fillStyle = isBirch ? 'rgba(30, 41, 59, 0.35)' : 'rgba(24, 13, 8, 0.48)';
  ctx.fillRect(-halfL + 1, 0.4, halfL * 2 - 2, halfW - 0.6);

  // Sunlit top ridge / bark texture
  ctx.fillStyle = isBirch ? '#f8fafc' : '#6d412a';
  ctx.fillRect(-halfL + 1.5, -halfW + 0.6, halfL * 2 - 3, halfW * 0.72);

  if (isBirch) {
    // Dark birch lenticel stripes
    ctx.fillStyle = '#1e293b';
    for (let x = -13; x <= 13; x += 4.5) {
      ctx.fillRect(x, -2.2 + ((x * 7) % 3), 1.4, 2.8);
    }
  } else {
    // Deep longitudinal pine bark fissures
    ctx.strokeStyle = '#27150c';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(-halfL + 2, -1.2);
    ctx.lineTo(halfL - 2, -0.8);
    ctx.moveTo(-halfL + 3, 1.1);
    ctx.lineTo(halfL - 3, 1.4);
    ctx.stroke();
  }

  // Splintered amber heartwood at both ends
  ctx.fillStyle = '#d97706';
  ctx.beginPath();
  ctx.ellipse(-halfL + 0.8, 0, 1.5, halfW * 0.82, 0, 0, Math.PI * 2);
  ctx.ellipse(halfL - 0.8, 0, 1.5, halfW * 0.82, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fde68a';
  ctx.beginPath();
  ctx.ellipse(-halfL + 0.8, 0, 0.8, halfW * 0.45, 0, 0, Math.PI * 2);
  ctx.ellipse(halfL - 0.8, 0, 0.8, halfW * 0.45, 0, 0, Math.PI * 2);
  ctx.fill();

  // Plush emerald moss cushions growing along the log
  ctx.fillStyle = '#15803d';
  ctx.beginPath();
  ctx.ellipse(-5, -1.0, 5.5, 2.3, 0.08, 0, Math.PI * 2);
  ctx.ellipse(6, -0.6, 4.2, 2.0, -0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#4ade80';
  ctx.beginPath();
  ctx.ellipse(-5.5, -1.3, 3.4, 1.2, 0.08, 0, Math.PI * 2);
  ctx.ellipse(5.6, -0.9, 2.5, 1.0, -0.1, 0, Math.PI * 2);
  ctx.fill();

  // Shelf bracket fungi (трутовики) on the side of the log
  ctx.fillStyle = '#b45309';
  ctx.beginPath();
  ctx.arc(1.5, halfW - 0.2, 2.1, 0, Math.PI);
  ctx.arc(-2.5, -halfW + 0.2, 1.7, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fef3c7';
  ctx.beginPath();
  ctx.arc(1.5, halfW - 0.2, 1.3, 0, Math.PI);
  ctx.fill();
}

/**
 * 10. OLD FOREST TREE STUMP (Старый лесной пень с корнями, годовыми кольцами и опятами)
 */
export function renderPropTreeStump(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  const r = 6.2;

  // Ground shadow
  ctx.fillStyle = 'rgba(6, 20, 10, 0.42)';
  ctx.beginPath();
  ctx.ellipse(1.0, 1.2, r * 1.35, r * 1.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Flared root buttresses (корневые лапы)
  ctx.fillStyle = '#3e2723';
  for (let i = 0; i < 5; i++) {
    const ang = (i * Math.PI * 2) / 5 + 0.3;
    ctx.beginPath();
    ctx.ellipse(
      Math.cos(ang) * (r * 0.78),
      Math.sin(ang) * (r * 0.78),
      r * 0.58,
      r * 0.28,
      ang,
      0,
      Math.PI * 2
    );
    ctx.fill();
  }

  // Outer bark collar
  ctx.fillStyle = '#27150c';
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();

  // Cut heartwood top surface with annual rings
  ctx.fillStyle = '#b45309';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.82, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#fde68a';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.68, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#92400e';
  ctx.lineWidth = 0.55;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.46, 0, Math.PI * 2);
  ctx.arc(0, 0, r * 0.24, 0, Math.PI * 2);
  // Radial age crack
  ctx.moveTo(0, 0);
  ctx.lineTo(r * 0.68, 1.2);
  ctx.stroke();

  // Moss cushion on north side of stump
  ctx.fillStyle = '#16a34a';
  ctx.beginPath();
  ctx.ellipse(-2.4, -3.2, 3.2, 1.8, -0.5, 0, Math.PI * 2);
  ctx.fill();

  // Cluster of honey agaric mushrooms (семейка опят на пне)
  const caps = [
    [3.8, 2.6, 1.35],
    [2.6, 4.1, 1.15],
    [4.6, 1.1, 1.05],
  ];
  for (let i = 0; i < caps.length; i++) {
    const [cx, cy, cr] = caps[i];
    ctx.fillStyle = '#d97706';
    ctx.beginPath();
    ctx.arc(cx, cy, cr, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#78350f';
    ctx.beginPath();
    ctx.arc(cx, cy, cr * 0.45, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * 11. MOSSY FOREST BOULDER (Лесной гранитный валун со мхом и лишайником)
 */
export function renderPropMossBoulder(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  const rx = 9.5;
  const ry = 7.2;

  // Deep ground shadow
  ctx.fillStyle = 'rgba(6, 18, 10, 0.45)';
  ctx.beginPath();
  ctx.ellipse(1.4, 1.8, rx + 1.5, ry + 1.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Base dark granite body
  ctx.fillStyle = '#475569';
  ctx.beginPath();
  ctx.moveTo(-rx, -1.5);
  ctx.lineTo(-rx * 0.65, -ry);
  ctx.lineTo(rx * 0.45, -ry * 0.92);
  ctx.lineTo(rx, -1.2);
  ctx.lineTo(rx * 0.72, ry * 0.88);
  ctx.lineTo(-rx * 0.55, ry);
  ctx.closePath();
  ctx.fill();

  // Sunlit upper granite facet
  ctx.fillStyle = '#64748b';
  ctx.beginPath();
  ctx.moveTo(-rx * 0.75, -1.2);
  ctx.lineTo(-rx * 0.55, -ry * 0.85);
  ctx.lineTo(rx * 0.35, -ry * 0.78);
  ctx.lineTo(rx * 0.65, -0.5);
  ctx.lineTo(-0.5, 2.2);
  ctx.closePath();
  ctx.fill();

  // Highlight ridge
  ctx.fillStyle = '#94a3b8';
  ctx.beginPath();
  ctx.moveTo(-rx * 0.45, -ry * 0.65);
  ctx.lineTo(rx * 0.25, -ry * 0.60);
  ctx.lineTo(1.5, -1.0);
  ctx.lineTo(-2.5, -0.8);
  ctx.closePath();
  ctx.fill();

  // Velvety northern moss blanket covering half the boulder
  ctx.fillStyle = '#15803d';
  ctx.beginPath();
  ctx.ellipse(-2.2, -1.8, 5.2, 3.6, -0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#22c55e';
  ctx.beginPath();
  ctx.ellipse(-2.6, -2.2, 3.4, 2.1, -0.25, 0, Math.PI * 2);
  ctx.fill();

  // Pale-green crustose lichen spots (лишайник на камне)
  ctx.fillStyle = '#bbf7d0';
  ctx.beginPath();
  ctx.arc(3.8, 1.5, 1.3, 0, Math.PI * 2);
  ctx.arc(2.1, 3.1, 0.9, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * 12. TAIGA ANTHILL MOUND (Лесной муравейник из хвои с копошащимися рыжими муравьями)
 */
export function renderPropAnthill(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  const r = 8.2;

  // Basal needle apron shadow
  ctx.fillStyle = 'rgba(18, 10, 4, 0.42)';
  ctx.beginPath();
  ctx.ellipse(0.8, 1.2, r * 1.18, r * 1.08, 0, 0, Math.PI * 2);
  ctx.fill();

  // Outer pine-needle cone skirt
  ctx.fillStyle = '#5c3418';
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();

  // Mid needle dome
  ctx.fillStyle = '#784421';
  ctx.beginPath();
  ctx.arc(-0.4, -0.5, r * 0.76, 0, Math.PI * 2);
  ctx.fill();

  // Sunlit apex of the anthill cone
  ctx.fillStyle = '#9a5b2d';
  ctx.beginPath();
  ctx.arc(-0.8, -1.0, r * 0.46, 0, Math.PI * 2);
  ctx.fill();

  // Tiny entrance tunnels & scurrying red wood ants
  const nowSec = typeof performance !== 'undefined' ? performance.now() * 0.001 : 0;
  ctx.fillStyle = '#1c1917';
  for (let i = 0; i < 6; i++) {
    const ang = i * 1.04 + Math.sin(nowSec * 4.5 + i * 1.7) * 0.35;
    const dist = 2.0 + ((i * 3 + Math.sin(nowSec * 3.2 + i) * 1.5) % 4.5);
    const ax = Math.cos(ang) * dist;
    const ay = Math.sin(ang) * dist;
    ctx.fillRect(ax - 0.45, ay - 0.45, 0.9, 0.9);
  }
}





/** Металлический силос элеватора, диаметр около 10 м. */
function renderPropGrainSilo(ctx: CanvasRenderingContext2D) {
  const radius = 48;
  ctx.fillStyle = '#57534e';
  ctx.beginPath();
  ctx.arc(0, 0, radius + 3, 0, Math.PI * 2);
  ctx.fill();
  const seg = Math.PI / 12;
  for (let i = 0; i < 24; i++) {
    const a = i * seg;
    const light = 0.5 - 0.5 * Math.sin(a + seg / 2 - Math.PI / 4);
    ctx.fillStyle = `rgb(${120 + light * 70}, ${132 + light * 70}, ${145 + light * 70})`;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, radius, a, a + seg + 0.01);
    ctx.closePath();
    ctx.fill();
  }
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 1;
  for (const r of [radius, radius * 0.68, radius * 0.36]) {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.arc(0, 0, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(radius * 0.45, radius * 0.45, 9, 9);
}

/** Звено транспортерной галереи над силосами, длина 108. */
function renderPropGrainConveyor(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = '#64748b';
  ctx.fillRect(-55, -9, 110, 18);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(-55, -6, 110, 5);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1;
  ctx.strokeRect(-55, -9, 110, 18);
  for (let x = -42; x < 55; x += 18) {
    ctx.beginPath();
    ctx.moveTo(x, -9);
    ctx.lineTo(x, 9);
    ctx.stroke();
  }
}

/** Площадка в уровень с землей: variant 0 - автомобильные весы, 1 - решетка приемной ямы. */
function renderPropTruckScale(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  const w = 180;
  const h = 56;
  ctx.fillStyle = '#44403c';
  ctx.fillRect(-w / 2 - 5, -h / 2 - 5, w + 10, h + 10);
  ctx.fillStyle = prop.variant === 1 ? '#1c1917' : '#78716c';
  ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.strokeStyle = prop.variant === 1 ? '#a8a29e' : '#57534e';
  ctx.lineWidth = prop.variant === 1 ? 2.5 : 1.5;
  for (let x = -w / 2 + 10; x < w / 2; x += prop.variant === 1 ? 10 : 36) {
    ctx.beginPath();
    ctx.moveTo(x, -h / 2);
    ctx.lineTo(x, h / 2);
    ctx.stroke();
  }
  ctx.fillStyle = '#eab308';
  for (const y of [-h / 2 - 5, h / 2]) {
    for (let x = -w / 2; x < w / 2; x += 24) ctx.fillRect(x, y, 12, 5);
  }
}

// --- OLD CEMETERY PROPS (СТАРОЕ КЛАДБИЩЕ ПОЛЫНОВКИ) ---

function cemHash(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

/**
 * Могильный участок разных эпох (variant 0..15):
 * 0..3   — старые дореволюционные и довоенные (1890-1930): мшистые холмики, кованые и дубовые кресты, плиты.
 * 4..7   — советские середины века (1940-1960): сварные железные пирамидки со звездой, окрашенные голубым/серебряным.
 * 8..11  — позднесоветские (1970-1980): серые/чёрные стелы из терраццо/гранита, цоколь, щебень, гвоздики.
 * 12..15 — современные (1990-2020): чёрный габбро-диабаз, цветник, плитка, цветы, лампадка.
 */
function renderPropGravePlot(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  const h = cemHash(prop.id || 'grave');
  const v = ((prop.variant ?? (h % 16)) % 16 + 16) % 16;
  const era = Math.floor(v / 4); // 0=old, 1=mid-soviet, 2=late-soviet, 3=modern
  const sub = v % 4;
  const isBroken = Boolean(prop.isBroken);

  // Subtle organic mound dimensions
  const mw = 18 + (h % 3);
  const mh = 28 + ((h >>> 3) % 4);

  // Ground contact shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
  ctx.beginPath();
  ctx.ellipse(1.2, 1.8, mw * 0.54, mh * 0.52, 0, 0, Math.PI * 2);
  ctx.fill();

  if (era === 0) {
    // --- ERA 0: Pre-Revolutionary / Early 20th c. (mossy sunken mound, oak/iron cross, limestone slab) ---
    // Overgrown mossy earth mound
    ctx.fillStyle = sub % 2 === 0 ? '#3f4a32' : '#4a4332';
    ctx.beginPath();
    ctx.ellipse(0, 2, mw * 0.52, mh * 0.48, 0, 0, Math.PI * 2);
    ctx.fill();

    // Soft ridge crest
    ctx.fillStyle = sub % 2 === 0 ? '#525f3c' : '#5b523d';
    ctx.beginPath();
    ctx.ellipse(-1, 1.5, mw * 0.30, mh * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();

    // Moss / lichen flecks
    ctx.fillStyle = 'rgba(101, 134, 58, 0.55)';
    for (let i = 0; i < 4; i++) {
      const mx = (((h >>> (i * 3)) % 11) - 5);
      const my = (((h >>> (i * 3 + 2)) % 19) - 8);
      ctx.beginPath();
      ctx.arc(mx, my, 1.4 + (i % 2) * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }

    if (sub === 1) {
      // Sunken cracked limestone horizontal ledger slab
      ctx.save();
      ctx.rotate(isBroken ? 0.14 : ((h % 7) - 3) * 0.025);
      ctx.fillStyle = '#8b8678';
      ctx.fillRect(-7.5, -9, 15, 22);
      ctx.strokeStyle = '#57534e';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(-7.5, -9, 15, 22);
      // Weathering & crack line
      ctx.strokeStyle = '#292524';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(-6, 1);
      ctx.lineTo(1, 3);
      ctx.lineTo(7, -1);
      ctx.stroke();
      // Moss corner
      ctx.fillStyle = 'rgba(77, 124, 15, 0.55)';
      ctx.beginPath();
      ctx.arc(-5.5, -7, 2.2, 0, Math.PI * 2);
      ctx.arc(5, 10, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (sub === 2) {
      // Small mossy river-stone boulder marker
      ctx.fillStyle = '#6c6a62';
      ctx.beginPath();
      ctx.ellipse(0, -10.5, 5.5, 4.2, 0.12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#9ca3af';
      ctx.beginPath();
      ctx.ellipse(-1.2, -11.5, 2.8, 1.8, 0.1, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Weathered Orthodox wooden cross (sub 0) or rusted forged iron cross (sub 3)
      ctx.save();
      ctx.translate(0, -10.5);
      ctx.rotate(isBroken ? 0.62 : ((h % 9) - 4) * 0.045);
      // Stone base
      ctx.fillStyle = '#57534e';
      ctx.fillRect(-3.8, -2.6, 7.6, 5.2);
      const colMain = sub === 3 ? '#3b2f2a' : '#59422e';
      const colHi = sub === 3 ? '#6b4f3f' : '#856548';
      // Cast shadow on ground (long old cross)
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.fillRect(1, -1.5, 10, 2.2);
      // Cross arms (top-down profile + bevel)
      ctx.fillStyle = colMain;
      ctx.fillRect(-6, -1.4, 12, 2.8);
      ctx.fillRect(-1.5, -3.5, 3, 7);
      ctx.fillStyle = colHi;
      ctx.fillRect(-5.6, -1.2, 11.2, 0.9);
      // Slanted lower bar hint
      ctx.strokeStyle = colHi;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(-2.5, 1.8);
      ctx.lineTo(2.5, 0.9);
      ctx.stroke();
      ctx.restore();
    }
    return;
  }

  if (era === 1) {
    // --- ERA 1: Mid-Century Soviet (1940s-1960s): painted iron pyramid obelisk with red star ---
    const paintSets = [
      { body: '#4c7c9b', light: '#7aa9c7', dark: '#2e4e63' }, // Faded sky-blue enamel
      { body: '#6b7280', light: '#9ca3af', dark: '#374151' }, // Silver-grey paint
      { body: '#4b6b58', light: '#739481', dark: '#2c4235' }, // Soviet sage-green
      { body: '#6b4432', light: '#8c5d47', dark: '#45281c' }, // Rusted iron oxide
    ];
    const pal = paintSets[sub];

    // Low concrete/iron border frame
    ctx.fillStyle = '#3b4a33';
    ctx.fillRect(-mw * 0.48, -mh * 0.44, mw * 0.96, mh * 0.88);
    ctx.strokeStyle = pal.dark;
    ctx.lineWidth = 1.4;
    ctx.strokeRect(-mw * 0.48, -mh * 0.44, mw * 0.96, mh * 0.88);

    // Subtle bare soil patch + dry grass tufts
    ctx.fillStyle = '#534536';
    ctx.beginPath();
    ctx.ellipse(0, 3, mw * 0.34, mh * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(132, 148, 72, 0.45)';
    ctx.fillRect(-5, 6, 3, 2);
    ctx.fillRect(3, -1, 2.5, 2.5);

    // Welded iron pyramid obelisk at head end
    ctx.save();
    ctx.translate(0, -10.5);
    ctx.rotate(isBroken ? 0.38 : 0);
    // Cast shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.30)';
    ctx.fillRect(1, -2, 8, 6);
    // Stepped metal base
    ctx.fillStyle = '#374151';
    ctx.fillRect(-5, -4, 10, 8);
    // Pyramid body (4 facets)
    ctx.fillStyle = pal.body;
    ctx.beginPath();
    ctx.moveTo(-4, -3.2); ctx.lineTo(4, -3.2); ctx.lineTo(0, 0); ctx.closePath();
    ctx.fill();
    ctx.fillStyle = pal.light;
    ctx.beginPath();
    ctx.moveTo(-4, -3.2); ctx.lineTo(-4, 3.2); ctx.lineTo(0, 0); ctx.closePath();
    ctx.fill();
    ctx.fillStyle = pal.dark;
    ctx.beginPath();
    ctx.moveTo(4, -3.2); ctx.lineTo(4, 3.2); ctx.lineTo(0, 0); ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-4, 3.2); ctx.lineTo(4, 3.2); ctx.lineTo(0, 0); ctx.closePath();
    ctx.fill();
    // Red five-pointed star emblem at apex
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.arc(0, 0, 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fca5a5';
    ctx.fillRect(-0.5, -0.5, 0.7, 0.7);
    ctx.restore();

    // Small tin plaque / forgotten blossom
    if (h % 3 === 0) {
      ctx.fillStyle = '#b91c1c';
      ctx.beginPath();
      ctx.arc(-2, 4, 1.4, 0, Math.PI * 2);
      ctx.arc(1.5, 5, 1.2, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }

  if (era === 2) {
    // --- ERA 2: Late Soviet (1970s-1980s): concrete curb, pebble bed, terrazzo/granite stele ---
    const stoneSets = [
      { stele: '#4b5563', light: '#9ca3af', bed: '#64748b' }, // Grey terrazzo
      { stele: '#27272a', light: '#71717a', bed: '#57534e' }, // Dark basalt
      { stele: '#524942', light: '#a89f91', bed: '#6b655c' }, // Warm marble-chip
      { stele: '#334155', light: '#64748b', bed: '#52525b' }, // Blue-grey granite
    ];
    const pal = stoneSets[sub];

    // Concrete curb border (цоколь)
    ctx.fillStyle = '#78716c';
    ctx.fillRect(-mw * 0.5, -mh * 0.48, mw, mh * 0.96);
    ctx.strokeStyle = '#a8a29e';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(-mw * 0.5, -mh * 0.48, mw, mh * 0.96);

    // Crushed pebble / gravel interior bed
    ctx.fillStyle = pal.bed;
    ctx.fillRect(-mw * 0.5 + 2.2, -mh * 0.48 + 2.2, mw - 4.4, mh * 0.96 - 4.4);
    ctx.fillStyle = 'rgba(226, 232, 240, 0.22)';
    for (let i = 0; i < 6; i++) {
      const gx = (((h >>> (i * 2)) % 13) - 6);
      const gy = (((h >>> (i * 2 + 1)) % 19) - 7);
      ctx.fillRect(gx, gy, 1.4, 1.4);
    }

    // Small raised granite flowerbed rectangle
    ctx.fillStyle = '#3b2d22';
    ctx.fillRect(-4.5, -2, 9, 12);
    ctx.strokeStyle = '#a8a29e';
    ctx.lineWidth = 0.7;
    ctx.strokeRect(-4.5, -2, 9, 12);

    // Red carnations / wildflowers
    ctx.fillStyle = h % 2 === 0 ? '#dc2626' : '#eab308';
    ctx.beginPath();
    ctx.arc(-1.8, 3, 1.3, 0, Math.PI * 2);
    ctx.arc(1.6, 5.5, 1.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#15803d';
    ctx.fillRect(-2, 4, 3, 1);

    // Upright rectangular stele headstone (top bevel view)
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(-5.5, -12, 13.5, 7);
    ctx.fillStyle = pal.stele;
    ctx.fillRect(-6.5, -13, 13, 6);
    ctx.fillStyle = pal.light;
    ctx.fillRect(-6.5, -13, 13, 1.6);
    // Tiny ceramic oval photo glint
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.ellipse(0, -10, 1.6, 1.1, 0, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  // --- ERA 3: Modern (1990s-2020s): polished black gabbro-diabase, tiled border, bright flowers, lamp ---
  // Paved dark-slate border
  ctx.fillStyle = '#334155';
  ctx.fillRect(-mw * 0.52, -mh * 0.48, mw * 1.04, mh * 0.96);
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 0.8;
  ctx.strokeRect(-mw * 0.52, -mh * 0.48, mw * 1.04, mh * 0.96);

  // Polished stone inner slab
  ctx.fillStyle = sub === 1 ? '#3f2c2b' : (sub === 2 ? '#1f2937' : '#18181b');
  ctx.fillRect(-mw * 0.52 + 2, -mh * 0.48 + 2, mw * 1.04 - 4, mh * 0.96 - 4);
  // Subtle specular diagonal sheen
  ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
  ctx.fillRect(-mw * 0.35, -mh * 0.3, mw * 0.7, 2.2);

  // Neat flowerbed cutout with lush blossoms
  ctx.fillStyle = '#2d2117';
  ctx.fillRect(-4.8, -2.5, 9.6, 13);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 0.8;
  ctx.strokeRect(-4.8, -2.5, 9.6, 13);

  const flowerPal = ['#ef4444', '#f59e0b', '#a855f7', '#ec4899'];
  const fc1 = flowerPal[sub];
  const fc2 = flowerPal[(sub + 2) % 4];
  ctx.fillStyle = '#166534';
  ctx.beginPath();
  ctx.ellipse(0, 4, 3.6, 4.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = fc1;
  ctx.beginPath();
  ctx.arc(-1.8, 2.2, 1.4, 0, Math.PI * 2);
  ctx.arc(1.8, 5.4, 1.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = fc2;
  ctx.beginPath();
  ctx.arc(1.5, 2.4, 1.2, 0, Math.PI * 2);
  ctx.arc(-1.4, 6.4, 1.1, 0, Math.PI * 2);
  ctx.fill();

  // Polished headstone plinth & arched monument
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.fillRect(-6, -12.5, 14.5, 7.5);
  ctx.fillStyle = '#09090b';
  ctx.fillRect(-7.5, -13.5, 15, 6.5);
  ctx.fillStyle = '#52525b';
  ctx.fillRect(-7, -13.2, 14, 1.3);
  // Subtle engraved glint lines
  ctx.fillStyle = 'rgba(226, 232, 240, 0.45)';
  ctx.fillRect(-3.5, -10.8, 7, 0.7);
  ctx.fillRect(-2.5, -9.2, 5, 0.6);

  // Tiny warm memorial candle lamp (лампадка)
  if (h % 2 === 0) {
    ctx.fillStyle = 'rgba(251, 146, 60, 0.25)';
    ctx.beginPath();
    ctx.arc(5.4, -4.5, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#b91c1c';
    ctx.beginPath();
    ctx.arc(5.4, -4.5, 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(5.4, -4.5, 0.7, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * Кованая/сварная семейная оградка на кладбище.
 * Ширина: prop.gateWidth ?? 56, глубина: prop.armLength ?? 46.
 * Передняя сторона (+Y) имеет небольшой входной проём с открытой калиткой.
 */
function renderPropGraveFamilyFence(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  const w = prop.gateWidth ?? 56;
  const h = prop.armLength ?? 46;
  const hw = w / 2;
  const hh = h / 2;
  const v = ((prop.variant ?? 0) % 4 + 4) % 4;
  const colors = ['#1f2937', '#2b547e', '#2d4c3b', '#52382c']; // black, faded blue, green, rusty iron
  const metal = colors[v];
  const highlight = v === 1 ? '#60a5fa' : (v === 2 ? '#6ee7b7' : (v === 3 ? '#9a6b52' : '#64748b'));

  // Subtle shadow
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.lineWidth = 2.6;
  ctx.strokeRect(-hw + 1, -hh + 1.5, w, h);

  // Perimeter wrought-iron rails with front gate gap (-7..+7)
  ctx.strokeStyle = metal;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  // Top, left, right
  ctx.moveTo(-hw, -hh); ctx.lineTo(hw, -hh);
  ctx.moveTo(-hw, -hh); ctx.lineTo(-hw, hh);
  ctx.moveTo(hw, -hh); ctx.lineTo(hw, hh);
  // Front edge with narrow opening
  ctx.moveTo(-hw, hh); ctx.lineTo(-8, hh);
  ctx.moveTo(8, hh); ctx.lineTo(hw, hh);
  ctx.stroke();

  // Slightly ajar gate leaf swinging inward
  ctx.strokeStyle = highlight;
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(-8, hh);
  ctx.lineTo(-2, hh - 10);
  ctx.stroke();

  // Decorative rail highlight + ball finials along posts
  const posts: [number, number][] = [
    [-hw, -hh], [hw, -hh], [-hw, hh], [hw, hh], [-8, hh], [8, hh],
  ];
  for (const [px, py] of posts) {
    ctx.fillStyle = metal;
    ctx.beginPath();
    ctx.arc(px, py, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = highlight;
    ctx.beginPath();
    ctx.arc(px - 0.5, py - 0.5, 0.8, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * Знаковые памятники и сооружения кладбища:
 * 0 — Братская могила / Воинский мемориал (1941-1945) с Вечным огнём
 * 1 — Старый каменный склеп с мхом и решёткой
 * 2 — Старая деревянная часовенка
 * 3 — Высокий резной каменный крест на ступенчатом постаменте (центр аллеи)
 */
function renderPropCemeteryMonument(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  const v = ((prop.variant ?? 0) % 4 + 4) % 4;

  if (v === 0) {
    // --- WWII War Memorial / Братская могила ---
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(-34, -22, 72, 48);
    // Stepped granite terrace
    ctx.fillStyle = '#64748b';
    ctx.fillRect(-36, -24, 72, 48);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-36, -24, 72, 48);
    ctx.fillStyle = '#475569';
    ctx.fillRect(-28, -18, 56, 36);
    // Dark granite memory wall / stele behind obelisk
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-24, -19, 48, 10);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(-20, -16, 40, 1.5);
    ctx.fillRect(-16, -13, 32, 1);
    // Tall central obelisk base & pyramid top
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(-9, -15, 18, 16);
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(-6, -12); ctx.lineTo(6, -12); ctx.lineTo(0, -7); ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.arc(0, -7, 2.8, 0, Math.PI * 2);
    ctx.fill();
    // Eternal Flame star plinth (Вечный огонь)
    ctx.fillStyle = '#27272a';
    ctx.fillRect(-7, 5, 14, 14);
    ctx.fillStyle = '#b45309';
    ctx.beginPath();
    ctx.arc(0, 12, 4.8, 0, Math.PI * 2);
    ctx.fill();
    const glow = ctx.createRadialGradient(0, 12, 0.5, 0, 12, 12);
    glow.addColorStop(0, 'rgba(254, 240, 138, 0.9)');
    glow.addColorStop(0.4, 'rgba(249, 115, 22, 0.55)');
    glow.addColorStop(1, 'rgba(249, 115, 22, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 12, 12, 0, Math.PI * 2);
    ctx.fill();
    // Crimson carnations along base
    for (const fx of [-22, -16, 16, 22]) {
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.arc(fx, 14, 2.2, 0, Math.PI * 2);
      ctx.arc(fx + 2, 15.5, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }

  if (v === 1) {
    // --- Old Mossy Stone Family Crypt / Склеп ---
    ctx.fillStyle = 'rgba(0, 0, 0, 0.40)';
    ctx.fillRect(-20, -18, 46, 42);
    // Stone steps at front (+Y)
    ctx.fillStyle = '#78716c';
    ctx.fillRect(-13, 18, 26, 7);
    ctx.fillStyle = '#57534e';
    ctx.fillRect(-11, 21, 22, 3);
    // Pitched weathered limestone vault roof
    ctx.fillStyle = '#57534e';
    ctx.fillRect(-22, -20, 44, 38);
    ctx.fillStyle = '#78716c';
    ctx.fillRect(-22, -20, 22, 38);
    ctx.fillStyle = '#44403c';
    ctx.fillRect(0, -20, 22, 38);
    // Roof ridge + small cross silhouette
    ctx.fillStyle = '#292524';
    ctx.fillRect(-1.5, -20, 3, 38);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(-3.5, 12, 7, 1.6);
    ctx.fillRect(-0.8, 9, 1.6, 7.6);
    // Moss & creeping ivy
    ctx.fillStyle = 'rgba(77, 124, 15, 0.55)';
    ctx.beginPath();
    ctx.arc(-14, -12, 5.5, 0, Math.PI * 2);
    ctx.arc(-8, -16, 4.0, 0, Math.PI * 2);
    ctx.arc(14, 10, 4.8, 0, Math.PI * 2);
    ctx.fill();
    // Recessed oak & iron-grille door
    ctx.fillStyle = '#1c1917';
    ctx.fillRect(-7, 15, 14, 4);
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-4, 15); ctx.lineTo(-4, 19);
    ctx.moveTo(0, 15); ctx.lineTo(0, 19);
    ctx.moveTo(4, 15); ctx.lineTo(4, 19);
    ctx.stroke();
    return;
  }

  if (v === 2) {
    // --- Old Wooden Cemetery Chapel / Часовня ---
    ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
    ctx.fillRect(-20, -20, 48, 48);
    // Planked porch steps
    ctx.fillStyle = '#54351d';
    ctx.fillRect(-10, 18, 20, 10);
    // Hip timber shingle roof (4 slopes)
    ctx.fillStyle = '#3b2414';
    ctx.fillRect(-22, -22, 44, 40);
    ctx.fillStyle = '#6b4226';
    ctx.beginPath(); ctx.moveTo(-22, -22); ctx.lineTo(22, -22); ctx.lineTo(0, -2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#52321b';
    ctx.beginPath(); ctx.moveTo(-22, -22); ctx.lineTo(-22, 18); ctx.lineTo(0, -2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#2d1a0d';
    ctx.beginPath(); ctx.moveTo(22, -22); ctx.lineTo(22, 18); ctx.lineTo(0, -2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#402615';
    ctx.beginPath(); ctx.moveTo(-22, 18); ctx.lineTo(22, 18); ctx.lineTo(0, -2); ctx.closePath(); ctx.fill();
    // Little dark-copper cupola dome + golden Orthodox cross
    ctx.fillStyle = '#1e3a34';
    ctx.beginPath();
    ctx.arc(0, -2, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3d7064';
    ctx.beginPath();
    ctx.arc(-2, -4, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -7); ctx.lineTo(0, 3);
    ctx.moveTo(-3.5, -3); ctx.lineTo(3.5, -3);
    ctx.stroke();
    // Warm icon-lamp glow at chapel entrance
    const lamp = ctx.createRadialGradient(0, 22, 0.5, 0, 22, 11);
    lamp.addColorStop(0, 'rgba(253, 224, 71, 0.65)');
    lamp.addColorStop(1, 'rgba(253, 224, 71, 0)');
    ctx.fillStyle = lamp;
    ctx.beginPath();
    ctx.arc(0, 22, 11, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  // --- v === 3: Central Carved Stone Cross on Stepped Plinth ---
  ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
  ctx.beginPath();
  ctx.arc(2, 2.5, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#78716c';
  ctx.beginPath();
  ctx.arc(0, 0, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#a8a29e';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.fillStyle = '#57534e';
  ctx.fillRect(-7.5, -7.5, 15, 15);
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(-6, -1.8, 12, 3.6);
  ctx.fillRect(-1.8, -6, 3.6, 12);
  ctx.fillStyle = 'rgba(77, 124, 15, 0.45)';
  ctx.beginPath();
  ctx.arc(-8, 7, 3, 0, Math.PI * 2);
  ctx.arc(9, -6, 2.4, 0, Math.PI * 2);
  ctx.fill();
}

/** Поминальный столик со скамеечкой внутри или рядом с семейной оградкой. */
function renderPropCemeteryTable(ctx: CanvasRenderingContext2D, prop: StreetProp) {
  const v = ((prop.variant ?? 0) % 3 + 3) % 3;
  const cols = ['#4c7c9b', '#6b4c30', '#4b6b58'];
  const c = cols[v];
  // Shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
  ctx.fillRect(-6.5, -5, 15, 13);
  // Table top
  ctx.fillStyle = c;
  ctx.fillRect(-7, -5.5, 14, 7.5);
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
  ctx.lineWidth = 0.8;
  ctx.strokeRect(-7, -5.5, 14, 7.5);
  // Matching bench alongside (+Y)
  ctx.fillStyle = c;
  ctx.fillRect(-7, 4.2, 14, 3.4);
  ctx.strokeRect(-7, 4.2, 14, 3.4);
  // Tiny glass jar / blossom speck
  ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
  ctx.beginPath();
  ctx.arc(-2.5, -1.8, 1.2, 0, Math.PI * 2);
  ctx.fill();
}

