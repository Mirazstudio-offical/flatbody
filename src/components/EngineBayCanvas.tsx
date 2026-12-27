/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import React, { useEffect, useRef, useState } from 'react';
import { Vehicle } from '../types';
import { ResolvedEngineModifier } from '../engineBlueprint';
import { MASTER_VEHICLE_CONFIGS } from '../vehicleMasterRegistry';

export type EnginePartId =
  | 'oil_cap'
  | 'dipstick'
  | 'radiator_cap'
  | 'battery_pos'
  | 'battery_neg'
  | 'battery_body'
  | 'engine_block'
  | 'turbo'
  | 'alternator'
  | 'fan'
  | 'intake'
  | 'fuel_pump'
  | 'ecu'
  | 'transmission'
  | 'gbo';

interface HitRect {
  id: EnginePartId;
  label: string;
  actionHint?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  priority: number;
  serviceable?: boolean;
}

interface EngineBayCanvasProps {
  vehicle: Vehicle;
  mod: ResolvedEngineModifier;
  selectedPart: EnginePartId;
  pouringType: 'coolant' | 'oil' | null;
  onSelectPart: (part: EnginePartId) => void;
  onToggleOilCap: () => void;
  onToggleDipstick: () => void;
  onToggleRadiatorCap: () => void;
  onTogglePosTerminal: () => void;
  onToggleNegTerminal: () => void;
  onToggleBattery: () => void;
}

type BayKind = 'car' | 'supercar' | 'tractor' | 'hooded_truck' | 'cabover' | 'rear_bus' | 'moto';

function getBayKind(type: string, frameId?: string): BayKind {
  if (type.startsWith('moto_') || type === 'moped_soviet') return 'moto';
  if (type === 'supercar') return 'supercar';
  if (type === 'bus') return 'hooded_truck';
  if (type === 'tractor_mtz80' || type === 'tractor_mtz82' || type === 'tractor_mtz80_old') return 'tractor';
  if (type === 'truck_semi' || frameId?.startsWith('frm_kamaz')) return 'cabover';
  if (
    type === 'truck_flatbed' ||
    type === 'truck_zil_dump' ||
    type === 'truck_water' ||
    frameId?.startsWith('frm_gaz') ||
    frameId?.startsWith('frm_zil')
  ) {
    return 'hooded_truck';
  }
  return 'car';
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rr = Math.min(r, Math.abs(w) * 0.48, Math.abs(h) * 0.48);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function fillStrokeBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string | CanvasGradient,
  stroke?: string,
  lw = 1.4
) {
  roundRectPath(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
}

function drawBoltHead(ctx: CanvasRenderingContext2D, x: number, y: number, r = 3.2) {
  ctx.fillStyle = '#9ca3af';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.fillStyle = '#475569';
  ctx.beginPath();
  ctx.arc(x - r * 0.18, y - r * 0.18, r * 0.42, 0, Math.PI * 2);
  ctx.fill();
}

function drawTurboUnit(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  hotGlow: number,
  mirrorX: number,
  damaged: boolean,
  spinAngle: number
) {
  ctx.save();
  ctx.translate(cx, cy);
  if (mirrorX < 0) ctx.scale(-1, 1);

  // Drop shadow
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.ellipse(2, 5, r * 1.35, r * 0.95, 0, 0, Math.PI * 2);
  ctx.fill();

  // Cast-iron hot exhaust turbine housing
  const hotGrad = ctx.createRadialGradient(-r * 0.48, -r * 0.15, r * 0.15, -r * 0.45, 0, r * 0.92);
  if (damaged) {
    hotGrad.addColorStop(0, '#3f3f46');
    hotGrad.addColorStop(1, '#18181b');
  } else if (hotGlow > 0.15) {
    hotGrad.addColorStop(0, `rgba(251, 146, 60, ${clamp(0.45 + hotGlow * 0.55, 0, 0.98)})`);
    hotGrad.addColorStop(0.55, '#9a3412');
    hotGrad.addColorStop(1, '#431407');
  } else {
    hotGrad.addColorStop(0, '#78350f');
    hotGrad.addColorStop(0.65, '#451a03');
    hotGrad.addColorStop(1, '#292524');
  }
  ctx.beginPath();
  ctx.arc(-r * 0.48, 0, r * 0.84, 0, Math.PI * 2);
  ctx.fillStyle = hotGrad;
  ctx.fill();
  ctx.lineWidth = Math.max(1.2, r * 0.1);
  ctx.strokeStyle = !damaged && hotGlow > 0.2 ? 'rgba(251,146,60,0.7)' : '#1c1917';
  ctx.stroke();

  // CHRA center bearing cartridge + brass oil feed line
  fillStrokeBox(ctx, -r * 0.36, -r * 0.44, r * 0.72, r * 0.88, 3, '#334155', '#0f172a', 1.2);
  ctx.fillStyle = damaged ? '#57534e' : '#d97706';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.2, 0, Math.PI * 2);
  ctx.fill();

  // Cold brushed aluminum compressor snail volute
  const coldGrad = ctx.createRadialGradient(r * 0.46, -r * 0.2, r * 0.1, r * 0.52, 0, r * 0.98);
  coldGrad.addColorStop(0, damaged ? '#71717a' : '#f1f5f9');
  coldGrad.addColorStop(0.55, damaged ? '#52525b' : '#cbd5e1');
  coldGrad.addColorStop(1, damaged ? '#27272a' : '#64748b');
  ctx.beginPath();
  ctx.arc(r * 0.52, 0, r * 0.94, 0, Math.PI * 2);
  ctx.fillStyle = coldGrad;
  ctx.fill();
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = '#334155';
  ctx.stroke();

  // Compressor intake eye & spinning impeller blades
  ctx.beginPath();
  ctx.arc(r * 0.56, 0, r * 0.46, 0, Math.PI * 2);
  ctx.fillStyle = '#0f172a';
  ctx.fill();
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.save();
  ctx.translate(r * 0.56, 0);
  ctx.rotate(spinAngle);
  ctx.strokeStyle = damaged ? '#7f1d1d' : '#cbd5e1';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * r * 0.4, Math.sin(a) * r * 0.4);
    ctx.stroke();
  }
  ctx.fillStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.14, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  if (damaged) {
    ctx.strokeStyle = '#090a0d';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(r * 0.1, -r * 0.7);
    ctx.lineTo(r * 0.55, 0.1);
    ctx.lineTo(r * 0.9, r * 0.65);
    ctx.stroke();
  }

  // Wastegate actuator canister + rod
  ctx.fillStyle = damaged ? '#475569' : '#c9922b';
  ctx.beginPath();
  ctx.arc(r * 0.14, r * 0.98, r * 0.28, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(0, r * 0.88);
  ctx.lineTo(-r * 0.48, r * 0.56);
  ctx.stroke();

  ctx.restore();
}

export const EngineBayCanvas: React.FC<EngineBayCanvasProps> = ({
  vehicle,
  mod,
  selectedPart,
  pouringType,
  onSelectPart,
  onToggleOilCap,
  onToggleDipstick,
  onToggleRadiatorCap,
  onTogglePosTerminal,
  onToggleNegTerminal,
  onToggleBattery,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hitRectsRef = useRef<HitRect[]>([]);
  const [hoveredPart, setHoveredPart] = useState<EnginePartId | null>(null);
  const hoveredRef = useRef<EnginePartId | null>(null);
  hoveredRef.current = hoveredPart;

  const selectedRef = useRef<EnginePartId>(selectedPart);
  selectedRef.current = selectedPart;

  const pouringRef = useRef<'coolant' | 'oil' | null>(pouringType);
  pouringRef.current = pouringType;

  const vehicleRef = useRef<Vehicle>(vehicle);
  vehicleRef.current = vehicle;

  const modRef = useRef<ResolvedEngineModifier>(mod);
  modRef.current = mod;

  // Logical coordinate space for crisp aspect-fitted mechanical drawing
  const LOG_W = 840;
  const LOG_H = 540;

  const mapPointerToLogical = (clientX: number, clientY: number): { lx: number; ly: number } | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const scale = Math.min(rect.width / LOG_W, rect.height / LOG_H);
    const ox = (rect.width - LOG_W * scale) * 0.5;
    const oy = (rect.height - LOG_H * scale) * 0.5;
    const lx = (clientX - rect.left - ox) / scale;
    const ly = (clientY - rect.top - oy) / scale;
    return { lx, ly };
  };

  const findHitAt = (lx: number, ly: number): HitRect | null => {
    let best: HitRect | null = null;
    for (const h of hitRectsRef.current) {
      if (lx >= h.x && lx <= h.x + h.w && ly >= h.y && ly <= h.y + h.h) {
        if (!best || h.priority > best.priority) best = h;
      }
    }
    return best;
  };

  const triggerPartInteraction = (part: EnginePartId) => {
    onSelectPart(part);
    switch (part) {
      case 'oil_cap':
        onToggleOilCap();
        break;
      case 'dipstick':
        onToggleDipstick();
        break;
      case 'radiator_cap':
        onToggleRadiatorCap();
        break;
      case 'battery_pos':
        onTogglePosTerminal();
        break;
      case 'battery_neg':
        onToggleNegTerminal();
        break;
      case 'battery_body':
        onToggleBattery();
        break;
      default:
        break;
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = mapPointerToLogical(e.clientX, e.clientY);
    if (!pt) return;
    const hit = findHitAt(pt.lx, pt.ly);
    setHoveredPart(hit ? hit.id : null);
  };

  const handlePointerLeave = () => setHoveredPart(null);

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const pt = mapPointerToLogical(e.clientX, e.clientY);
    if (!pt) return;
    const hit = findHitAt(pt.lx, pt.ly);
    if (hit) triggerPartInteraction(hit.id);
  };

  useEffect(() => {
    let raf = 0;
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const renderFrame = (nowMs: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = canvas.clientWidth;
      const ch = canvas.clientHeight;
      if (!cw || !ch) {
        raf = requestAnimationFrame(renderFrame);
        return;
      }
      const targetW = Math.round(cw * dpr);
      const targetH = Math.round(ch * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const v = vehicleRef.current;
      const m = modRef.current;
      const spec = m.spec;
      const eng = v.engineState;
      const dmg = v.damage;
      const bayKind = getBayKind(v.type, v.frameId);
      const isMoto = bayKind === 'moto';
      const isMotoLiquid = v.type === 'moto_sport';
      const bodyPaint = v.color || (MASTER_VEHICLE_CONFIGS as any)[v.type]?.color || '#3b4252';
      const nowSec = prefersReducedMotion ? 0 : nowMs * 0.001;

      const batteryInstalled = eng.batteryInstalled ?? true;
      const batteryPosConnected = eng.batteryPosConnected ?? true;
      const batteryNegConnected = eng.batteryNegConnected ?? true;
      const radiatorCapOpen = eng.radiatorCapOpen ?? false;
      const oilCapOpen = eng.oilCapOpen ?? false;
      const dipstickPulled = eng.dipstickPulled ?? false;
      const batteryCharge = eng.batteryCharge ?? 100;
      const radiatorWater = eng.radiatorWater ?? 100;
      const isRunning = !!(eng.engineRunning && !eng.isSeized);
      const rpm = Math.max(550, eng.engineRPM || 820);
      const temp = eng.temperature ?? 85;
      const hotGlow = clamp((temp - 96) / 36 + (eng.turboBoost ?? 0) * 0.35, 0, 1);

      const hits: HitRect[] = [];
      const addHit = (
        id: EnginePartId,
        label: string,
        x: number,
        y: number,
        w: number,
        h: number,
        priority: number,
        serviceable = false,
        actionHint?: string
      ) => {
        hits.push({ id, label, actionHint, x, y, w, h, priority, serviceable });
      };

      ctx.save();
      ctx.scale(dpr, dpr);

      // Clear background
      ctx.fillStyle = '#090a0d';
      ctx.fillRect(0, 0, cw, ch);

      const scale = Math.min(cw / LOG_W, ch / LOG_H);
      const ox = (cw - LOG_W * scale) * 0.5;
      const oy = (ch - LOG_H * scale) * 0.5;
      ctx.translate(ox, oy);
      ctx.scale(scale, scale);

      // Subtle overhead shop light falloff
      const ambient = ctx.createRadialGradient(LOG_W * 0.5, LOG_H * 0.45, 40, LOG_W * 0.5, LOG_H * 0.48, 470);
      ambient.addColorStop(0, '#171920');
      ambient.addColorStop(0.6, '#0d0f13');
      ambient.addColorStop(1, '#07080a');
      ctx.fillStyle = ambient;
      ctx.fillRect(0, 0, LOG_W, LOG_H);

      // =====================================================================
      // 1. REAL VEHICLE BAY CHASSIS / FRAME STRUCTURE
      // =====================================================================
      if (isMoto) {
        // Motorcycle / Moped workshop view: tubular steel cradle frame, steering head, tank lip
        ctx.strokeStyle = 'rgba(255,255,255,0.04)';
        ctx.lineWidth = 1;
        for (let gx = 60; gx < LOG_W; gx += 48) {
          ctx.beginPath();
          ctx.moveTo(gx, 24);
          ctx.lineTo(gx, LOG_H - 24);
          ctx.stroke();
        }
        for (let gy = 24; gy < LOG_H; gy += 48) {
          ctx.beginPath();
          ctx.moveTo(40, gy);
          ctx.lineTo(LOG_W - 40, gy);
          ctx.stroke();
        }

        // Tubular frame rails (painted or dark steel)
        ctx.lineCap = 'round';
        ctx.strokeStyle = '#181a20';
        ctx.lineWidth = 22;
        ctx.beginPath();
        ctx.moveTo(420, 62);
        ctx.lineTo(295, 195);
        ctx.lineTo(310, 395);
        ctx.lineTo(420, 448);
        ctx.lineTo(530, 395);
        ctx.lineTo(545, 195);
        ctx.closePath();
        ctx.stroke();

        ctx.strokeStyle = v.type === 'moto_sport' ? '#475569' : bodyPaint;
        ctx.lineWidth = 13;
        ctx.stroke();

        // Steering head & fork triple clamp at top
        fillStrokeBox(ctx, 355, 44, 130, 34, 12, '#1f232b', '#475569', 1.6);
        drawBoltHead(ctx, 375, 61, 5);
        drawBoltHead(ctx, 465, 61, 5);
        ctx.fillStyle = '#94a3b8';
        ctx.beginPath();
        ctx.arc(420, 61, 10, 0, Math.PI * 2);
        ctx.fill();

        // Rear fuel tank edge / seat rail at bottom
        fillStrokeBox(ctx, 315, 430, 210, 56, 20, bodyPaint, 'rgba(255,255,255,0.2)', 1.8);
        ctx.fillStyle = 'rgba(0,0,0,0.32)';
        ctx.fillRect(340, 442, 160, 12);
      } else {
        // Enclosed car / truck / tractor / supercar engine compartment
        const bayX = bayKind === 'tractor' ? 160 : 72;
        const bayW = bayKind === 'tractor' ? 520 : 696;
        const bayY = 34;
        const bayH = 468;

        // Painted outer fenders / body lip surrounding bay
        if (bayKind === 'tractor') {
          // Tractor heavy steel side rails
          fillStrokeBox(ctx, bayX - 24, bayY, 28, bayH, 6, '#1f2937', '#475569', 1.5);
          fillStrokeBox(ctx, bayX + bayW - 4, bayY, 28, bayH, 6, '#1f2937', '#475569', 1.5);
          for (let ry = bayY + 26; ry < bayY + bayH - 20; ry += 56) {
            drawBoltHead(ctx, bayX - 10, ry, 3.8);
            drawBoltHead(ctx, bayX + bayW + 10, ry, 3.8);
          }
        } else {
          // Left & right painted fenders with stamped bolt lip
          fillStrokeBox(ctx, 28, 22, 64, 492, 16, bodyPaint, 'rgba(0,0,0,0.55)', 2);
          fillStrokeBox(ctx, LOG_W - 92, 22, 64, 492, 16, bodyPaint, 'rgba(0,0,0,0.55)', 2);
          // Fender inner flange & mounting bolts
          ctx.fillStyle = '#14161b';
          ctx.fillRect(74, 34, 18, 468);
          ctx.fillRect(LOG_W - 92, 34, 18, 468);
          for (let by = 60; by <= 470; by += 68) {
            drawBoltHead(ctx, 83, by, 3.2);
            drawBoltHead(ctx, LOG_W - 83, by, 3.2);
          }
        }

        // Deep recessed metallic bay well
        const wellGrad = ctx.createRadialGradient(420, 270, 50, 420, 270, 390);
        wellGrad.addColorStop(0, '#12151c');
        wellGrad.addColorStop(0.65, '#0b0d12');
        wellGrad.addColorStop(1, '#06070a');
        fillStrokeBox(ctx, bayX, bayY, bayW, bayH, 14, wellGrad, '#272a34', 2.2);

        // Stamped steel longitudinal frame rails
        for (const rx of [255, 585]) {
          fillStrokeBox(ctx, rx - 18, bayY + 14, 36, bayH - 28, 4, '#161922', '#262b38', 1.2);
          ctx.strokeStyle = 'rgba(255,255,255,0.06)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(rx, bayY + 24);
          ctx.lineTo(rx, bayY + bayH - 24);
          ctx.stroke();
        }

        // Rear cowl firewall bulkhead + rubber weatherstrip seal
        fillStrokeBox(ctx, bayX + 10, bayY + bayH - 46, bayW - 20, 40, 8, '#0c0e12', '#262933', 1.4);
        ctx.strokeStyle = '#333846';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(bayX + 24, bayY + bayH - 44);
        ctx.lineTo(bayX + bayW - 24, bayY + bayH - 44);
        ctx.stroke();

        // Front radiator support slam panel
        fillStrokeBox(ctx, bayX + 10, bayY + 8, bayW - 20, 32, 6, '#171a21', '#323746', 1.5);
        // Hood striker latch in center of slam panel
        if (bayKind === 'car' || bayKind === 'hooded_truck') {
          fillStrokeBox(ctx, 404, bayY + 12, 32, 22, 4, '#272c38', '#475569', 1.2);
          ctx.strokeStyle = '#cbd5e1';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.arc(420, bayY + 23, 6, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Strut towers (for cars / SUVs / supercar)
        if (bayKind === 'car' || bayKind === 'supercar') {
          for (const sx of [136, LOG_W - 136]) {
            const sy = 258;
            ctx.fillStyle = '#14171e';
            ctx.beginPath();
            ctx.arc(sx, sy, 46, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#3f4554';
            ctx.lineWidth = 2.4;
            ctx.stroke();

            ctx.fillStyle = '#1e232d';
            ctx.beginPath();
            ctx.arc(sx, sy, 28, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#4b5563';
            ctx.lineWidth = 1.4;
            ctx.stroke();

            // Strut top mount nut
            ctx.fillStyle = '#94a3b8';
            ctx.beginPath();
            ctx.arc(sx, sy, 9, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#334155';
            ctx.beginPath();
            ctx.arc(sx, sy, 4, 0, Math.PI * 2);
            ctx.fill();

            // 3 top mount studs
            for (let k = 0; k < 3; k++) {
              const ang = (k / 3) * Math.PI * 2 - Math.PI * 0.5;
              drawBoltHead(ctx, sx + Math.cos(ang) * 35, sy + Math.sin(ang) * 35, 3.6);
            }
          }
        }

        // Hood prop rod / hydraulic struts along right/left edge when open
        if (bayKind === 'car' || bayKind === 'hooded_truck') {
          ctx.strokeStyle = '#94a3b8';
          ctx.lineWidth = 4;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(748, 128);
          ctx.lineTo(758, 36);
          ctx.stroke();
          ctx.fillStyle = '#d97706';
          ctx.beginPath();
          ctx.arc(748, 128, 4.5, 0, Math.PI * 2);
          ctx.fill();
        } else if (bayKind === 'supercar') {
          for (const hx of [104, LOG_W - 104]) {
            ctx.strokeStyle = '#cbd5e1';
            ctx.lineWidth = 4.5;
            ctx.beginPath();
            ctx.moveTo(hx, 390);
            ctx.lineTo(hx, 150);
            ctx.stroke();
            ctx.strokeStyle = '#1e293b';
            ctx.lineWidth = 7;
            ctx.beginPath();
            ctx.moveTo(hx, 390);
            ctx.lineTo(hx, 280);
            ctx.stroke();
          }
        }
      }

      // =====================================================================
      // 2. LIVE ENGINE FLUID SPILLS ON BAY FLOOR
      // =====================================================================
      if (eng.oilPunctured || eng.engineHealth < 45) {
        const oilR = eng.oilPunctured ? 105 : 68;
        const og = ctx.createRadialGradient(420, 290, 12, 420, 290, oilR);
        og.addColorStop(0, 'rgba(10, 10, 12, 0.94)');
        og.addColorStop(0.6, 'rgba(30, 22, 12, 0.72)');
        og.addColorStop(1, 'rgba(15, 18, 24, 0)');
        ctx.fillStyle = og;
        ctx.beginPath();
        ctx.ellipse(414, 294, oilR * 1.15, oilR * 0.78, 0.15, 0, Math.PI * 2);
        ctx.fill();
      }
      if (eng.radiatorPunctured) {
        const cg = ctx.createRadialGradient(420, 118, 8, 420, 118, 90);
        cg.addColorStop(0, 'rgba(16, 185, 129, 0.56)');
        cg.addColorStop(0.6, 'rgba(5, 150, 105, 0.28)');
        cg.addColorStop(1, 'rgba(5, 150, 105, 0)');
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.ellipse(420, 120, 110, 42, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // =====================================================================
      // 3. RADIATOR, INTERCOOLER (FMIC), COOLING FAN & RADIATOR PRESSURE CAP
      // =====================================================================
      const hasFmic =
        !isMoto &&
        (m.turboKind === 'single' || m.turboKind === 'twin') &&
        !spec.hasTopMountIntercooler;
      const icBroken = (eng.intercoolerHealth ?? 100) < 60;
      const hasRadiator = !isMoto || isMotoLiquid;

      const radX = isMoto ? 345 : bayKind === 'tractor' ? 285 : 225;
      const radW = isMoto ? 150 : bayKind === 'tractor' ? 270 : 390;
      const radY = isMoto ? 88 : 54;
      const radH = isMoto ? 26 : 36;
      const radCapX = radX + radW - 46;
      const radCapY = radY + radH * 0.5;

      if (hasRadiator) {
        // Front-Mount Intercooler (FMIC) tucked ahead of radiator when turbo kit fitted
        if (hasFmic) {
          const icW = radW * 0.86;
          const icX = 420 - icW * 0.5;
          const icY = radY - 11;
          fillStrokeBox(
            ctx,
            icX,
            icY,
            icW,
            14,
            3,
            icBroken ? '#3f3f46' : '#cbd5e1',
            icBroken ? '#7f1d1d' : '#475569',
            1.2
          );
          // Cast aluminum end-tanks
          for (const ex of [icX - 8, icX + icW - 4]) {
            fillStrokeBox(ctx, ex, icY - 2, 12, 18, 4, icBroken ? '#52525b' : '#94a3b8', '#334155', 1.1);
          }
        }

        // Radiator core & top brass/plastic tank
        const radTankCol =
          spec.isHeavyTruck || spec.fuelLayout === 'carb_round' ? '#27272a' : '#334155';
        fillStrokeBox(
          ctx,
          radX,
          radY,
          radW,
          radH,
          6,
          eng.radiatorPunctured ? '#3f2e2b' : radTankCol,
          '#0f172a',
          1.8
        );
        // Inner aluminum cooling fin strip
        ctx.fillStyle = '#0c0e13';
        ctx.fillRect(radX + 18, radY + 8, radW - 36, radH - 16);
        ctx.strokeStyle = eng.radiatorPunctured
          ? 'rgba(52, 211, 153, 0.45)'
          : 'rgba(148, 163, 184, 0.25)';
        ctx.lineWidth = 1;
        for (let fx = radX + 24; fx < radX + radW - 24; fx += 10) {
          ctx.beginPath();
          ctx.moveTo(fx, radY + 9);
          ctx.lineTo(fx, radY + radH - 9);
          ctx.stroke();
        }

        // Cooling fan shroud(s) behind radiator
        const fanBroken = !!eng.coolingFanBroken;
        const fanCenters = isMoto || bayKind === 'tractor' ? [420] : [345, 495];
        const fanR = isMoto ? 22 : 30;
        const fanY = radY + radH + fanR * 0.88;
        const fanAngle =
          !fanBroken && isRunning ? nowSec * (11 + rpm * 0.008) : 0.45;
        const blades = spec.isHeavyTruck ? 6 : 5;

        for (const fcX of fanCenters) {
          ctx.save();
          ctx.translate(fcX, fanY);
          // Shroud housing
          ctx.fillStyle = 'rgba(12, 14, 18, 0.94)';
          ctx.beginPath();
          ctx.arc(0, 0, fanR + 3, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = fanBroken ? '#7f1d1d' : '#334155';
          ctx.lineWidth = 2;
          ctx.stroke();

          if (!fanBroken && isRunning) {
            ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
            ctx.beginPath();
            ctx.arc(0, 0, fanR - 3, 0, Math.PI * 2);
            ctx.fill();
          }

          ctx.rotate(fanAngle);
          for (let bi = 0; bi < blades; bi++) {
            if (fanBroken && bi % 2 === 1) continue;
            const a = (bi / blades) * Math.PI * 2;
            ctx.save();
            ctx.rotate(a);
            ctx.fillStyle = fanBroken ? '#52525b' : spec.isHeavyTruck ? '#ca8a04' : '#475569';
            ctx.beginPath();
            ctx.ellipse(fanR * 0.46, 0, fanR * (fanBroken ? 0.25 : 0.38), fanR * 0.14, 0.25, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }

          ctx.fillStyle = fanBroken ? '#991b1b' : '#cbd5e1';
          ctx.beginPath();
          ctx.arc(0, 0, fanR * 0.24, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        addHit(
          'fan',
          'Радиатор и вентилятор',
          radX,
          radY,
          radW,
          radH + fanR * 1.9,
          20,
          false
        );

        // Radiator Pressure Cap (interactive physical cap on upper tank!)
        ctx.save();
        if (radiatorCapOpen) {
          // Open filler neck showing brass lip & dark coolant well
          ctx.fillStyle = '#94a3b8';
          ctx.beginPath();
          ctx.arc(radCapX, radCapY, 15, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#05070a';
          ctx.beginPath();
          ctx.arc(radCapX, radCapY, 11, 0, Math.PI * 2);
          ctx.fill();
          if (radiatorWater > 15) {
            ctx.fillStyle = 'rgba(16, 185, 129, 0.55)';
            ctx.beginPath();
            ctx.arc(radCapX, radCapY, 7, 0, Math.PI * 2);
            ctx.fill();
          }
          // Unscrewed cap resting on top tank beside neck
          ctx.fillStyle = '#d97706';
          ctx.beginPath();
          ctx.arc(radCapX + 34, radCapY + 2, 13, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#1e293b';
          ctx.lineWidth = 1.6;
          ctx.stroke();
        } else {
          // Closed pressure cap with machined grip ears
          ctx.fillStyle = '#475569';
          ctx.fillRect(radCapX - 18, radCapY - 5, 36, 10);
          const capGrad = ctx.createRadialGradient(radCapX - 3, radCapY - 3, 2, radCapX, radCapY, 15);
          capGrad.addColorStop(0, '#f59e0b');
          capGrad.addColorStop(0.7, '#b45309');
          capGrad.addColorStop(1, '#78350f');
          ctx.fillStyle = capGrad;
          ctx.beginPath();
          ctx.arc(radCapX, radCapY, 14, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#1e293b';
          ctx.lineWidth = 1.6;
          ctx.stroke();
          ctx.fillStyle = '#fef3c7';
          ctx.beginPath();
          ctx.arc(radCapX, radCapY, 4, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
        addHit(
          'radiator_cap',
          radiatorCapOpen ? 'Горловина радиатора (открыта)' : 'Крышка радиатора',
          radCapX - 24,
          radCapY - 22,
          58,
          44,
          80,
          true,
          radiatorCapOpen ? 'Закрутить крышку' : 'Открутить крышку'
        );
      }

      // =====================================================================
      // 4. AUXILIARIES IN CAR/TRUCK BAY (Coolant Tank, Washer, Brake, Intake, ECU, Battery)
      // =====================================================================
      if (!isMoto && bayKind !== 'tractor') {
        // 4A. Coolant Expansion Reservoir (top-right corner)
        const expX = 636;
        const expY = 92;
        fillStrokeBox(ctx, expX, expY, 68, 86, 12, 'rgba(39, 44, 54, 0.88)', '#475569', 1.6);
        const fillH = Math.round((clamp(radiatorWater, 0, 100) / 100) * 66);
        if (fillH > 2) {
          fillStrokeBox(
            ctx,
            expX + 5,
            expY + 78 - fillH,
            58,
            fillH,
            6,
            'rgba(16, 185, 129, 0.52)',
            'rgba(52, 211, 153, 0.5)',
            1
          );
        }
        // Reservoir cap & level markings
        ctx.strokeStyle = 'rgba(255,255,255,0.28)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(expX + 10, expY + 26);
        ctx.lineTo(expX + 26, expY + 26);
        ctx.moveTo(expX + 10, expY + 62);
        ctx.lineTo(expX + 26, expY + 62);
        ctx.stroke();
        ctx.fillStyle = '#18181b';
        ctx.beginPath();
        ctx.arc(expX + 34, expY + 22, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 1.4;
        ctx.stroke();

        // 4B. Windshield Washer Tank (front-left)
        fillStrokeBox(ctx, 114, 96, 52, 66, 10, 'rgba(30, 41, 59, 0.72)', '#475569', 1.4);
        fillStrokeBox(ctx, 119, 114, 42, 43, 6, 'rgba(14, 165, 233, 0.42)');
        ctx.fillStyle = '#0284c7';
        ctx.beginPath();
        ctx.arc(140, 106, 8, 0, Math.PI * 2);
        ctx.fill();

        // 4C. Brake Booster Drum & Master Cylinder (firewall left)
        if (bayKind !== 'supercar' && bayKind !== 'rear_bus') {
          ctx.fillStyle = '#14161b';
          ctx.beginPath();
          ctx.arc(150, 412, 34, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#3f4554';
          ctx.lineWidth = 2.2;
          ctx.stroke();
          fillStrokeBox(ctx, 164, 396, 54, 30, 6, '#e2e8f0', '#475569', 1.2);
          ctx.fillStyle = '#18181b';
          ctx.beginPath();
          ctx.arc(198, 411, 9, 0, Math.PI * 2);
          ctx.fill();
        }

        // 4D. ECU & Relay / Fuse Module (right-mid apron)
        const ecuDamaged = !!eng.ecuDamaged;
        fillStrokeBox(
          ctx,
          644,
          208,
          76,
          64,
          7,
          ecuDamaged ? '#3b1515' : '#1b1f28',
          ecuDamaged ? '#ef4444' : '#475569',
          1.6
        );
        // Finned aluminum ECU heatsink ribs + harness plug
        ctx.strokeStyle = ecuDamaged ? '#7f1d1d' : '#64748b';
        ctx.lineWidth = 1.6;
        for (let rx = 654; rx <= 708; rx += 9) {
          ctx.beginPath();
          ctx.moveTo(rx, 216);
          ctx.lineTo(rx, 246);
          ctx.stroke();
        }
        fillStrokeBox(ctx, 654, 252, 56, 12, 3, '#0f172a', '#334155', 1);
        addHit('ecu', 'Блок управления (ЭБУ) и реле', 640, 204, 84, 72, 30);
      }

      // 4E. Air Intake Filter Box / Cone Filter / Cyclonic Pre-cleaner
      const airBroken = !!eng.airIntakeDamaged;
      if (!isMoto && spec.fuelLayout !== 'carb_round' && !spec.hasOilBathFilter) {
        const ax = bayKind === 'tractor' ? 210 : 148;
        const ay = bayKind === 'tractor' ? 165 : 196;

        // Corrugated intake hose toward engine
        ctx.strokeStyle = airBroken ? '#3f3f46' : m.hasSportIntake ? '#cbd5e1' : '#1e222b';
        ctx.lineWidth = 18;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(ax + 34, ay + 12);
        ctx.quadraticCurveTo(ax + 95, ay + 24, 320, 236);
        ctx.stroke();

        if (m.hasSportIntake) {
          // Pleated crimson cone sport intake
          ctx.save();
          ctx.translate(ax, ay);
          const coneGrad = ctx.createLinearGradient(-32, 0, 32, 0);
          coneGrad.addColorStop(0, airBroken ? '#450a0a' : '#dc2626');
          coneGrad.addColorStop(1, airBroken ? '#27272a' : '#7f1d1d');
          ctx.fillStyle = coneGrad;
          ctx.beginPath();
          ctx.moveTo(-34, -22);
          ctx.lineTo(30, -14);
          ctx.lineTo(30, 14);
          ctx.lineTo(-34, 22);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = '#1e293b';
          ctx.lineWidth = 1.5;
          ctx.stroke();
          // Pleat lines
          ctx.strokeStyle = 'rgba(0,0,0,0.45)';
          ctx.lineWidth = 1.4;
          for (let px = -24; px <= 20; px += 8) {
            ctx.beginPath();
            ctx.moveTo(px, -18);
            ctx.lineTo(px, 18);
            ctx.stroke();
          }
          // Chrome endcap
          fillStrokeBox(ctx, -40, -22, 10, 44, 3, '#cbd5e1', '#475569', 1.2);
          ctx.restore();
          addHit('intake', 'Спортивный нулевик (впуск)', ax - 44, ay - 28, 84, 56, 32);
        } else {
          // Ribbed OEM airbox
          fillStrokeBox(
            ctx,
            ax - 38,
            ay - 40,
            76,
            82,
            9,
            airBroken ? '#27272a' : '#181b22',
            airBroken ? '#7f1d1d' : '#475569',
            1.6
          );
          ctx.strokeStyle = '#2d3340';
          ctx.lineWidth = 2;
          for (let ry = ay - 26; ry <= ay + 26; ry += 12) {
            ctx.beginPath();
            ctx.moveTo(ax - 26, ry);
            ctx.lineTo(ax + 26, ry);
            ctx.stroke();
          }
          drawBoltHead(ctx, ax - 28, ay - 30, 3);
          drawBoltHead(ctx, ax + 28, ay - 30, 3);
          drawBoltHead(ctx, ax - 28, ay + 30, 3);
          drawBoltHead(ctx, ax + 28, ay + 30, 3);
          addHit('intake', 'Корпус воздушного фильтра', ax - 42, ay - 44, 84, 88, 32);
        }
      }

      // 4F. 12V Car/Moto Battery & Terminal Clamps
      const batX = isMoto ? 535 : bayKind === 'tractor' ? 565 : 620;
      const batY = isMoto ? 310 : 326;
      const batW = isMoto ? 76 : 126;
      const batH = isMoto ? 64 : 92;
      const posX = batX + batW * 0.24;
      const negX = batX + batW * 0.76;
      const termY = batY + 14;

      ctx.save();
      if (!batteryInstalled) {
        // Empty stamped battery tray with hold-down bolt & dangling terminal clamps
        fillStrokeBox(ctx, batX, batY, batW, batH, 8, '#0c0e12', '#d97706', 1.6);
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(batX + 12, batY + 12);
        ctx.lineTo(batX + batW - 12, batY + batH - 12);
        ctx.moveTo(batX + batW - 12, batY + 12);
        ctx.lineTo(batX + 12, batY + batH - 12);
        ctx.stroke();

        // Loose red + and black - cable clamps hanging outside tray
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(batX - 24, batY + 26);
        ctx.quadraticCurveTo(batX - 10, batY + 14, batX + 10, batY + 8);
        ctx.stroke();
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(batX + 10, batY + 8, 7, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(batX + batW + 18, batY + 28);
        ctx.quadraticCurveTo(batX + batW + 4, batY + 14, batX + batW - 10, batY + 8);
        ctx.stroke();
        ctx.fillStyle = '#94a3b8';
        ctx.beginPath();
        ctx.arc(batX + batW - 10, batY + 8, 7, 0, Math.PI * 2);
        ctx.fill();

        addHit(
          'battery_body',
          'Площадка АКБ (пустая)',
          batX - 6,
          batY - 6,
          batW + 12,
          batH + 12,
          75,
          true,
          'Установить АКБ из руки'
        );
      } else {
        // Installed 12V Lead-Acid Battery
        fillStrokeBox(ctx, batX, batY, batW, batH, 8, '#14161b', '#475569', 1.8);
        fillStrokeBox(ctx, batX + 6, batY + 6, batW - 12, batH - 12, 5, '#0b0d11');
        // 6 cell vent caps strip
        fillStrokeBox(ctx, batX + 14, batY + 34, batW - 28, 22, 3, '#1f242d', '#334155', 1);
        const capCount = isMoto ? 4 : 6;
        for (let ci = 0; ci < capCount; ci++) {
          const cx = batX + 24 + (ci / Math.max(1, capCount - 1)) * (batW - 48);
          ctx.fillStyle = '#2d3340';
          ctx.beginPath();
          ctx.arc(cx, batY + 45, 5, 0, Math.PI * 2);
          ctx.fill();
        }

        // Hydrometer eye + charge text
        ctx.fillStyle = batteryCharge > 30 ? '#10b981' : '#ef4444';
        ctx.beginPath();
        ctx.arc(batX + batW - 18, batY + 72, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#a29e93';
        ctx.font = '600 10.5px Barlow, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(`12V · ${Math.round(batteryCharge)}%`, batX + 14, batY + 76);

        // Positive (+) Lead Post & Red Clamp
        ctx.fillStyle = '#94a3b8';
        ctx.beginPath();
        ctx.arc(posX, termY, 8, 0, Math.PI * 2);
        ctx.fill();
        const posClampX = batteryPosConnected ? posX : posX - 24;
        const posClampY = batteryPosConnected ? termY : termY - 22;
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.moveTo(batX - 26, batY + 26);
        ctx.quadraticCurveTo(batX - 10, posClampY, posClampX, posClampY);
        ctx.stroke();
        ctx.fillStyle = batteryPosConnected ? '#ef4444' : '#450a0a';
        ctx.beginPath();
        ctx.arc(posClampX, posClampY, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fca5a5';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.font = '700 12px Barlow, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('+', posClampX, posClampY + 0.5);

        // Negative (-) Lead Post & Black Ground Clamp
        ctx.fillStyle = '#94a3b8';
        ctx.beginPath();
        ctx.arc(negX, termY, 8, 0, Math.PI * 2);
        ctx.fill();
        const negClampX = batteryNegConnected ? negX : negX + 24;
        const negClampY = batteryNegConnected ? termY : termY - 22;
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.moveTo(batX + batW + 18, batY + 28);
        ctx.quadraticCurveTo(batX + batW + 8, negClampY, negClampX, negClampY);
        ctx.stroke();
        ctx.fillStyle = batteryNegConnected ? '#3f4452' : '#18181b';
        ctx.beginPath();
        ctx.arc(negClampX, negClampY, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.fillText('-', negClampX, negClampY);

        addHit(
          'battery_body',
          `Аккумулятор 12V (${Math.round(batteryCharge)}%)`,
          batX,
          batY + 28,
          batW,
          batH - 28,
          60,
          true,
          'Снять АКБ'
        );
        addHit(
          'battery_pos',
          batteryPosConnected ? 'Плюсовая клемма (+12V) — подключена' : 'Плюсовая клемма (+12V) — снята',
          posClampX - 16,
          posClampY - 16,
          32,
          32,
          85,
          true,
          batteryPosConnected ? 'Отсоединить (+)' : 'Подключить (+)'
        );
        addHit(
          'battery_neg',
          batteryNegConnected ? 'Минусовая клемма (Масса) — подключена' : 'Минусовая клемма (Масса) — снята',
          negClampX - 16,
          negClampY - 16,
          32,
          32,
          85,
          true,
          batteryNegConnected ? 'Отсоединить (-)' : 'Подключить (-)'
        );
      }
      ctx.restore();

      // =====================================================================
      // 5. COOLANT HOSES & FMIC INTERCOOLER PIPING (Chassis -> Engine)
      // =====================================================================
      if (hasRadiator) {
        const pipeBroken = (eng.intercoolerHealth ?? 100) < 55;
        // Molded rubber upper & lower coolant hoses
        ctx.strokeStyle = '#090b0f';
        ctx.lineWidth = 16;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(radX + 36, radY + radH - 2);
        ctx.quadraticCurveTo(radX + 36, 155, 360, 178);
        ctx.stroke();
        ctx.strokeStyle = '#1f242e';
        ctx.lineWidth = 11;
        ctx.stroke();

        ctx.strokeStyle = '#090b0f';
        ctx.lineWidth = 16;
        ctx.beginPath();
        ctx.moveTo(radX + radW - 60, radY + radH - 2);
        ctx.quadraticCurveTo(radX + radW - 44, 155, 480, 178);
        ctx.stroke();
        ctx.strokeStyle = '#1f242e';
        ctx.lineWidth = 11;
        ctx.stroke();

        // Aluminum charge pipes from FMIC if equipped
        if (hasFmic) {
          const couplerCol =
            m.isAftermarketTurbo || m.tuneChipLevel >= 2 ? '#dc2626' : '#2563eb';
          for (const side of [-1, 1] as const) {
            const pAx = 420 + side * (radW * 0.43);
            const pAy = radY + 2;
            const pBx = 420 + side * 88;
            const pBy = 195;
            ctx.strokeStyle = pipeBroken ? '#52525b' : '#cbd5e1';
            ctx.lineWidth = 11;
            ctx.beginPath();
            ctx.moveTo(pAx, pAy);
            ctx.quadraticCurveTo(pAx + side * 12, (pAy + pBy) * 0.5, pBx, pBy);
            ctx.stroke();
            // Silicone coupler sleeves
            ctx.strokeStyle = couplerCol;
            ctx.lineWidth = 13;
            ctx.beginPath();
            ctx.moveTo(pAx, pAy + 4);
            ctx.lineTo(pAx + side * 2, pAy + 22);
            ctx.stroke();
          }
        }
      }

      // =====================================================================
      // 6. REAL ENGINE BLOCK, TRANSMISSION, HEADS, INDUCTION & BELT DRIVE
      // =====================================================================
      // Compute live harmonic vibration when engine is running
      let vibX = 0;
      let vibY = 0;
      let vibRot = 0;
      if (isRunning && !prefersReducedMotion) {
        const freq = (rpm / 60) * 1.5;
        const knockMult = eng.engineKnocking ? 2.4 : 1.0;
        const mountHealth = dmg?.nodeBeam?.engineMountHealth ?? 1.0;
        const mountMult = 1.0 + (1.0 - mountHealth) * 2.1;
        const amp = 1.45 * spec.idleVibMult * knockMult * mountMult * clamp(1400 / rpm, 0.55, 1.3);
        vibX = Math.sin(nowSec * freq * 1.3) * amp * 0.7;
        vibY = Math.cos(nowSec * freq * 1.9) * amp;
        vibRot = Math.sin(nowSec * freq * 2.1) * amp * 0.004;
      }

      const engCx = 420 + vibX;
      const engCy = (isMoto ? 260 : 274) + vibY;

      ctx.save();
      ctx.translate(engCx, engCy);
      ctx.rotate(vibRot);

      const isTransverse = m.orientation === 'transverse' && spec.architecture === 'inline';
      const blkW = clamp(
        (spec.architecture === 'v' || spec.architecture === 'boxer' ? 235 : 210) *
          (0.85 + spec.sizeW * 0.28),
        140,
        290
      );
      const blkH = clamp(
        (spec.cylinders >= 6 ? 205 : 175) * (0.85 + spec.sizeL * 0.25),
        125,
        255
      );

      // Engine drop shadow
      ctx.fillStyle = 'rgba(0,0,0,0.58)';
      roundRectPath(ctx, -blkW * 0.56, -blkH * 0.52 + 10, blkW * 1.12, blkH * 1.08, 18);
      ctx.fill();

      // --- 6A. TRANSMISSION / TRANSAXLE BELLHOUSING ---
      const isAuto =
        m.transmissionKind === 'AT' || m.transmissionKind === 'DSG' || m.transmissionKind === 'CVT';
      const isHeavyTrans = m.transmissionKind === 'RANGE' || spec.isHeavyTruck;
      const transGrad = ctx.createLinearGradient(-120, -80, 120, 80);
      transGrad.addColorStop(0, isHeavyTrans ? '#475569' : '#94a3b8');
      transGrad.addColorStop(1, isHeavyTrans ? '#1e293b' : '#475569');

      if (!isMoto) {
        if (isTransverse) {
          // Transverse transaxle bolted to left (-X) side of inline block
          const txW = blkW * (isAuto ? 0.56 : 0.45);
          const txH = blkH * 0.78;
          const txX = -blkW * 0.5 - txW * 0.72;
          const txY = -txH * 0.5;
          fillStrokeBox(ctx, txX, txY, txW, txH, 12, transGrad, '#1e293b', 1.8);
          ctx.strokeStyle = 'rgba(15,23,42,0.45)';
          ctx.lineWidth = 2;
          for (let ry = txY + 18; ry < txY + txH - 16; ry += 20) {
            ctx.beginPath();
            ctx.moveTo(txX + 10, ry);
            ctx.lineTo(txX + txW - 14, ry);
            ctx.stroke();
          }
          addHit(
            'transmission',
            `КПП (${m.transmissionKind})`,
            engCx + txX,
            engCy + txY,
            txW,
            txH,
            24
          );
        } else {
          // Longitudinal gearbox bolted to rear (+Y) of engine block
          const gbW = blkW * (isAuto ? 0.62 : 0.5);
          const gbH = blkH * (isAuto ? 0.46 : 0.38);
          const gbX = -gbW * 0.5;
          const gbY = blkH * 0.42;
          fillStrokeBox(ctx, gbX, gbY, gbW, gbH, 12, transGrad, '#1e293b', 1.8);
          ctx.strokeStyle = 'rgba(15,23,42,0.45)';
          ctx.lineWidth = 2;
          for (let rx = gbX + 18; rx < gbX + gbW - 16; rx += 22) {
            ctx.beginPath();
            ctx.moveTo(rx, gbY + 10);
            ctx.lineTo(rx, gbY + gbH - 12);
            ctx.stroke();
          }
          addHit(
            'transmission',
            `КПП (${m.transmissionKind})`,
            engCx + gbX,
            engCy + gbY,
            gbW,
            gbH,
            24
          );
        }
      }

      // --- 6B. LOWER CRANKCASE BLOCK ---
      const blkGrad = ctx.createLinearGradient(-blkW * 0.5, -blkH * 0.5, blkW * 0.5, blkH * 0.5);
      blkGrad.addColorStop(0, spec.headColor);
      blkGrad.addColorStop(0.4, spec.blockColor);
      blkGrad.addColorStop(1, '#1e293b');
      fillStrokeBox(ctx, -blkW * 0.52, -blkH * 0.52, blkW * 1.04, blkH * 1.04, 14, blkGrad, '#0f172a', 2.2);

      // --- 6C. ACCESSORY BELT DRIVE & ALTERNATOR ---
      const altBroken = eng.alternatorWorking === false;
      const beltPhase = !altBroken && isRunning ? (nowSec * 90) % 16 : 0;

      if (!isMoto) {
        if (isTransverse) {
          // Belt drive on right (+X) side of transverse engine
          const bx = blkW * 0.52;
          const altY = -blkH * 0.24;
          // Crank, water pump, alternator pulleys
          for (const py of [-blkH * 0.32, 0, blkH * 0.32]) {
            ctx.fillStyle = '#1e293b';
            ctx.beginPath();
            ctx.arc(bx, py, 14, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#64748b';
            ctx.lineWidth = 2;
            ctx.stroke();
          }
          ctx.strokeStyle = altBroken ? '#3f3f46' : '#090b0f';
          ctx.lineWidth = 8;
          if (altBroken) ctx.setLineDash([7, 7]);
          ctx.beginPath();
          ctx.moveTo(bx, -blkH * 0.34);
          ctx.lineTo(bx, blkH * 0.34);
          ctx.stroke();
          ctx.setLineDash([]);
          if (!altBroken) {
            ctx.strokeStyle = 'rgba(148,163,184,0.4)';
            ctx.lineWidth = 2;
            ctx.setLineDash([5, 11]);
            ctx.lineDashOffset = -beltPhase;
            ctx.beginPath();
            ctx.moveTo(bx, -blkH * 0.34);
            ctx.lineTo(bx, blkH * 0.34);
            ctx.stroke();
            ctx.setLineDash([]);
          }
          // Vented aluminum alternator with copper stator visible inside slots
          fillStrokeBox(
            ctx,
            bx - 16,
            altY - 22,
            34,
            44,
            6,
            altBroken ? '#52525b' : '#cbd5e1',
            altBroken ? '#7f1d1d' : '#334155',
            1.6
          );
          ctx.fillStyle = altBroken ? '#27272a' : '#b45309';
          ctx.fillRect(bx - 8, altY - 11, 18, 22);
          addHit(
            'alternator',
            'Генератор и приводной ремень',
            engCx + bx - 20,
            engCy + altY - 26,
            44,
            96,
            45
          );
        } else {
          // Belt drive across front (-Y) nose of longitudinal engine
          const by = -blkH * 0.54;
          const altX = blkW * 0.32;
          for (const px of [-blkW * 0.3, 0, blkW * 0.32]) {
            ctx.fillStyle = '#1e293b';
            ctx.beginPath();
            ctx.arc(px, by, 14, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#64748b';
            ctx.lineWidth = 2;
            ctx.stroke();
          }
          ctx.strokeStyle = altBroken ? '#3f3f46' : '#090b0f';
          ctx.lineWidth = 8;
          if (altBroken) ctx.setLineDash([7, 7]);
          ctx.beginPath();
          ctx.moveTo(-blkW * 0.34, by);
          ctx.lineTo(blkW * 0.34, by);
          ctx.stroke();
          ctx.setLineDash([]);
          if (!altBroken) {
            ctx.strokeStyle = 'rgba(148,163,184,0.4)';
            ctx.lineWidth = 2;
            ctx.setLineDash([5, 11]);
            ctx.lineDashOffset = -beltPhase;
            ctx.beginPath();
            ctx.moveTo(-blkW * 0.34, by);
            ctx.lineTo(blkW * 0.34, by);
            ctx.stroke();
            ctx.setLineDash([]);
          }
          fillStrokeBox(
            ctx,
            altX - 24,
            by - 12,
            48,
            34,
            6,
            altBroken ? '#52525b' : '#cbd5e1',
            altBroken ? '#7f1d1d' : '#334155',
            1.6
          );
          ctx.fillStyle = altBroken ? '#27272a' : '#b45309';
          ctx.fillRect(altX - 12, by - 4, 24, 18);
          addHit(
            'alternator',
            'Генератор и приводной ремень',
            engCx + altX - 40,
            engCy + by - 18,
            90,
            48,
            45
          );
        }
      }

      // --- 6D. ARCHITECTURE-SPECIFIC CYLINDER HEADS, VALVE COVERS & MANIFOLDS ---
      const exhCol =
        hotGlow > 0.18
          ? `rgba(${Math.round(145 + hotGlow * 108)}, ${Math.round(62 + hotGlow * 56)}, 24, 0.96)`
          : spec.isExotic
          ? '#a8a29e'
          : '#57534e';

      let oilCapLx = 0;
      let oilCapLy = 0;
      let dipLx = blkW * 0.38;
      let dipLy = blkH * 0.32;
      let fuelPumpHit: { x: number; y: number; w: number; h: number; label: string } | null = null;

      if (spec.architecture === 'v') {
        // V-TWIN / V6 / V8 / V10
        const isVTwin = spec.cylinders === 2;
        const perBank = Math.max(1, Math.round(spec.cylinders / 2));
        const bankH = blkH * 0.88;
        const bankW = blkW * (isVTwin ? 0.42 : 0.33);
        const bankOffsetX = blkW * 0.34;

        // Exhaust manifolds on BOTH outer flanks
        for (const s of [-1, 1] as const) {
          const manX = s * (blkW * 0.58);
          ctx.strokeStyle = exhCol;
          ctx.lineWidth = isMoto ? 8 : 10;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(manX, -bankH * 0.38);
          ctx.lineTo(manX, bankH * 0.38);
          ctx.stroke();

          ctx.lineWidth = isMoto ? 6 : 7;
          for (let c = 0; c < perBank; c++) {
            const cy = perBank === 1 ? 0 : -bankH * 0.34 + (c / (perBank - 1)) * bankH * 0.68;
            ctx.beginPath();
            ctx.moveTo(s * (bankOffsetX + bankW * 0.35), cy);
            ctx.lineTo(manX, cy);
            ctx.stroke();
          }
        }

        // Left & right cylinder banks / valve covers
        for (const s of [-1, 1] as const) {
          const cx = s * bankOffsetX;
          fillStrokeBox(
            ctx,
            cx - bankW * 0.5,
            -bankH * 0.5,
            bankW,
            bankH,
            10,
            spec.valveCoverColor,
            '#0f172a',
            1.8
          );

          // Cooling fins if air-cooled V-Twin chopper
          if (isVTwin && isMoto) {
            ctx.strokeStyle = 'rgba(255,255,255,0.26)';
            ctx.lineWidth = 1.6;
            for (let fy = -bankH * 0.36; fy <= bankH * 0.36; fy += 9) {
              ctx.beginPath();
              ctx.moveTo(cx - bankW * 0.42, fy);
              ctx.lineTo(cx + bankW * 0.42, fy);
              ctx.stroke();
            }
          }

          // Valve cover bolts
          drawBoltHead(ctx, cx - bankW * 0.36, -bankH * 0.42, 2.6);
          drawBoltHead(ctx, cx + bankW * 0.36, -bankH * 0.42, 2.6);
          drawBoltHead(ctx, cx - bankW * 0.36, bankH * 0.42, 2.6);
          drawBoltHead(ctx, cx + bankW * 0.36, bankH * 0.42, 2.6);

          for (let c = 0; c < perBank; c++) {
            const cy = perBank === 1 ? 0 : -bankH * 0.34 + (c / (perBank - 1)) * bankH * 0.68;
            if (spec.fuelLayout === 'heavy_v_diesel') {
              const capH = (bankH * 0.84) / perBank;
              fillStrokeBox(
                ctx,
                cx - bankW * 0.38,
                cy - capH * 0.4,
                bankW * 0.76,
                capH * 0.8,
                5,
                spec.valveCoverColor,
                '#0f172a',
                1.4
              );
              ctx.fillStyle = '#e2e8f0';
              ctx.beginPath();
              ctx.arc(cx, cy, 5, 0, Math.PI * 2);
              ctx.fill();
            } else {
              ctx.fillStyle =
                m.tuneChipLevel >= 1 || spec.isExotic ? '#ef4444' : spec.valveCoverAccent;
              ctx.beginPath();
              ctx.arc(cx, cy, 5.5, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }

        // Central V-Valley Hardware (Supercharger / ТНВД / Carb / Twin Plenum / Plenum)
        const valleyW = blkW * 0.38;
        if (m.turboKind === 'supercharger') {
          const scW = blkW * 0.46;
          const scH = blkH * 0.78;
          fillStrokeBox(ctx, -scW * 0.5, -scH * 0.44, scW, scH, 10, '#cbd5e1', '#1e293b', 2);
          ctx.strokeStyle = '#475569';
          ctx.lineWidth = 2;
          for (let rx = -scW * 0.34; rx <= scW * 0.34; rx += scW * 0.17) {
            ctx.beginPath();
            ctx.moveTo(rx, -scH * 0.34);
            ctx.lineTo(rx, scH * 0.42);
            ctx.stroke();
          }
          // Forward snout + billet pulley
          fillStrokeBox(ctx, -scW * 0.24, -blkH * 0.56, scW * 0.48, blkH * 0.24, 5, '#94a3b8', '#1e293b', 1.5);
          ctx.fillStyle = '#dc2626';
          ctx.fillRect(-scW * 0.14, -scH * 0.18, scW * 0.28, scH * 0.36);
          // 3 butterfly throttle scoop bores
          for (const bx of [-12, 0, 12]) {
            ctx.fillStyle = '#0f172a';
            ctx.beginPath();
            ctx.arc(bx, -scH * 0.28, 5, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#ef4444';
            ctx.fillRect(bx - 4, -scH * 0.28 - 1.5, 8, 3);
          }
        } else if (spec.hasCenterTnvd) {
          const pW = valleyW * 0.72;
          const pH = blkH * 0.62;
          fillStrokeBox(ctx, -pW * 0.5, -pH * 0.44, pW, pH, 6, '#94a3b8', '#0f172a', 1.6);
          fillStrokeBox(ctx, -pW * 0.58, pH * 0.2, pW * 1.16, pH * 0.28, 5, '#475569', '#0f172a', 1.4);
          // Fanned gleaming stainless high-pressure fuel lines to every cylinder!
          ctx.strokeStyle = eng.fuelInjectorPumpDamaged ? '#7f1d1d' : '#e2e8f0';
          ctx.lineWidth = 1.8;
          for (let c = 0; c < perBank; c++) {
            const cy = -bankH * 0.34 + (c / Math.max(1, perBank - 1)) * bankH * 0.68;
            const py = -pH * 0.26 + (c / Math.max(1, perBank - 1)) * pH * 0.58;
            for (const s of [-1, 1] as const) {
              ctx.beginPath();
              ctx.moveTo(s * pW * 0.35, py);
              ctx.quadraticCurveTo(s * bankOffsetX * 0.55, (py + cy) * 0.5, s * bankOffsetX, cy);
              ctx.stroke();
            }
          }
          // Centrifugal oil filter dome
          ctx.fillStyle = '#64748b';
          ctx.beginPath();
          ctx.arc(0, -blkH * 0.36, 15, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#cbd5e1';
          ctx.lineWidth = 1.4;
          ctx.stroke();
          fuelPumpHit = {
            x: -pW * 0.7,
            y: -pH * 0.5,
            w: pW * 1.4,
            h: pH * 1.05,
            label: 'ТНВД и форсунки высокого давления',
          };
        } else if (spec.hasOilBathFilter || spec.fuelLayout === 'carb_round') {
          fillStrokeBox(ctx, -valleyW * 0.52, -blkH * 0.38, valleyW * 1.04, blkH * 0.76, 8, '#94a3b8', '#334155', 1.4);
          const filtR = clamp(Math.min(blkW, blkH) * 0.28, 30, 58);
          ctx.fillStyle = spec.intakeColor;
          ctx.beginPath();
          ctx.arc(0, -6, filtR, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#475569';
          ctx.lineWidth = 2;
          ctx.stroke();
          // Air snorkel
          ctx.fillStyle = spec.intakeColor;
          ctx.fillRect(-10, -filtR - 22, 20, 26);
          // Embossed ring & chrome wingnut
          ctx.strokeStyle = 'rgba(255,255,255,0.22)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(0, -6, filtR * 0.66, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = '#f8fafc';
          ctx.beginPath();
          ctx.arc(0, -6, 6, 0, Math.PI * 2);
          ctx.fill();
          addHit('intake', 'Масляный воздушный фильтр', engCx - filtR, engCy - filtR - 14, filtR * 2, filtR * 2 + 16, 36);
        } else if (spec.hasTwinPlenum) {
          for (const s of [-1, 1] as const) {
            fillStrokeBox(
              ctx,
              s * valleyW * 0.32 - valleyW * 0.24,
              -bankH * 0.42,
              valleyW * 0.48,
              bankH * 0.84,
              8,
              spec.intakeColor,
              '#94a3b8',
              1.4
            );
          }
          ctx.strokeStyle = '#cbd5e1';
          ctx.lineWidth = 2;
          for (let c = 0; c < perBank; c++) {
            const cy = -bankH * 0.34 + (c / Math.max(1, perBank - 1)) * bankH * 0.68;
            ctx.beginPath();
            ctx.moveTo(-valleyW * 0.5, cy);
            ctx.lineTo(valleyW * 0.5, cy);
            ctx.stroke();
          }
        } else {
          fillStrokeBox(
            ctx,
            -valleyW * 0.48,
            -bankH * 0.4,
            valleyW * 0.96,
            bankH * 0.8,
            9,
            spec.intakeColor,
            '#1e293b',
            1.6
          );
          ctx.strokeStyle = 'rgba(226,232,240,0.38)';
          ctx.lineWidth = 2;
          for (let c = 0; c < perBank; c++) {
            const cy = -bankH * 0.32 + (c / Math.max(1, perBank - 1)) * bankH * 0.64;
            ctx.beginPath();
            ctx.moveTo(-valleyW * 0.42, cy);
            ctx.lineTo(valleyW * 0.42, cy);
            ctx.stroke();
          }
        }

        oilCapLx = -bankOffsetX;
        oilCapLy = -bankH * 0.24;
        dipLx = bankOffsetX + bankW * 0.34;
        dipLy = bankH * 0.28;
      } else if (spec.architecture === 'boxer') {
        // HORIZONTALLY OPPOSED BOXER (1.8 Boxer Turbo / Ural 750)
        const headW = blkW * 0.28;
        const headH = blkH * 0.76;
        for (const s of [-1, 1] as const) {
          const hx = s * (blkW * 0.42) - headW * 0.5;
          fillStrokeBox(ctx, hx, -headH * 0.5, headW, headH, 8, '#94a3b8', '#0f172a', 1.8);
          if (isMoto) {
            ctx.strokeStyle = 'rgba(15,23,42,0.45)';
            ctx.lineWidth = 2;
            for (let fx = hx + 8; fx <= hx + headW - 8; fx += 9) {
              ctx.beginPath();
              ctx.moveTo(fx, -headH * 0.42);
              ctx.lineTo(fx, headH * 0.42);
              ctx.stroke();
            }
          }
        }

        // Central cast intake spider manifold
        fillStrokeBox(
          ctx,
          -blkW * 0.25,
          -blkH * 0.32,
          blkW * 0.5,
          blkH * 0.64,
          10,
          spec.intakeColor,
          spec.hasTopMountIntercooler ? '#7f1d1d' : '#1e293b',
          1.6
        );
        if (spec.hasTopMountIntercooler) {
          const tmW = blkW * 0.72;
          const tmH = blkH * 0.44;
          const tmicBroken = (eng.intercoolerHealth ?? 100) < 60;
          fillStrokeBox(
            ctx,
            -tmW * 0.5,
            blkH * 0.04,
            tmW,
            tmH,
            8,
            tmicBroken ? '#52525b' : '#cbd5e1',
            tmicBroken ? '#7f1d1d' : '#334155',
            1.8
          );
          ctx.strokeStyle = tmicBroken ? '#18181b' : '#64748b';
          ctx.lineWidth = 1.3;
          for (let fx = -tmW * 0.4; fx <= tmW * 0.4; fx += 10) {
            ctx.beginPath();
            ctx.moveTo(fx, blkH * 0.08);
            ctx.lineTo(fx, blkH * 0.44);
            ctx.stroke();
          }
          ctx.fillStyle = tmicBroken ? '#3f3f46' : '#dc2626';
          ctx.fillRect(-tmW * 0.14, -blkH * 0.06, tmW * 0.28, blkH * 0.12);
        }

        oilCapLx = -blkW * 0.14;
        oilCapLy = -blkH * 0.26;
        dipLx = blkW * 0.2;
        dipLy = -blkH * 0.24;
      } else {
        // INLINE 1 / 2 / 3 / 4 / 5 / 6 (Transverse or Longitudinal)
        const cyls = spec.cylinders;
        ctx.save();
        if (!isTransverse) ctx.rotate(Math.PI * 0.5);

        const headLen = isTransverse ? blkW * 0.9 : blkH * 0.9;
        const headW = isTransverse ? blkH * 0.52 : blkW * 0.52;

        // Exhaust manifold runners (-Y -> facing radiator when transverse!)
        const exhY = -headW * 0.75;
        ctx.strokeStyle = exhCol;
        ctx.lineWidth = 9;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-headLen * 0.4, exhY);
        ctx.lineTo(headLen * 0.4, exhY);
        ctx.stroke();
        ctx.lineWidth = 6.5;
        for (let c = 0; c < cyls; c++) {
          const cx = cyls === 1 ? 0 : -headLen * 0.36 + (c / (cyls - 1)) * headLen * 0.72;
          ctx.beginPath();
          ctx.moveTo(cx, -headW * 0.44);
          ctx.lineTo(cx, exhY);
          ctx.stroke();
        }

        // Intake manifold on opposite (+Y) side
        const intY = headW * 0.74;
        fillStrokeBox(
          ctx,
          -headLen * 0.42,
          intY - headW * 0.22,
          headLen * 0.84,
          headW * 0.44,
          9,
          spec.intakeColor,
          '#0f172a',
          1.6
        );
        for (let c = 0; c < cyls; c++) {
          const cx = cyls === 1 ? 0 : -headLen * 0.36 + (c / (cyls - 1)) * headLen * 0.72;
          ctx.fillStyle = spec.intakeColor;
          ctx.fillRect(cx - 5, headW * 0.44, 10, intY - headW * 0.44);
        }

        // Main Valve Cover
        const vcGrad = ctx.createLinearGradient(-headLen * 0.5, -headW * 0.5, -headLen * 0.5, headW * 0.5);
        vcGrad.addColorStop(0, spec.valveCoverColor);
        vcGrad.addColorStop(1, '#111827');
        fillStrokeBox(
          ctx,
          -headLen * 0.5,
          -headW * 0.5,
          headLen,
          headW,
          10,
          vcGrad,
          '#0f172a',
          2
        );

        // Air-cooled cooling fins for 2T / moped motorcycles
        if (isMoto && !isMotoLiquid) {
          ctx.strokeStyle = 'rgba(255,255,255,0.28)';
          ctx.lineWidth = 1.6;
          for (let rx = -headLen * 0.4; rx <= headLen * 0.4; rx += 9) {
            ctx.beginPath();
            ctx.moveTo(rx, -headW * 0.42);
            ctx.lineTo(rx, headW * 0.42);
            ctx.stroke();
          }
        }

        // Perimeter valve cover bolts
        drawBoltHead(ctx, -headLen * 0.44, -headW * 0.4, 2.8);
        drawBoltHead(ctx, headLen * 0.44, -headW * 0.4, 2.8);
        drawBoltHead(ctx, -headLen * 0.44, headW * 0.4, 2.8);
        drawBoltHead(ctx, headLen * 0.44, headW * 0.4, 2.8);

        // Fuel / Valvetrain layout details
        if (spec.hasVazHorns) {
          // 4 curved cast aluminum intake "horns" arching across valve cover
          ctx.strokeStyle = '#cbd5e1';
          ctx.lineWidth = 8.5;
          ctx.lineCap = 'round';
          for (let c = 0; c < cyls; c++) {
            const cx = -headLen * 0.36 + (c / Math.max(1, cyls - 1)) * headLen * 0.72;
            ctx.beginPath();
            ctx.moveTo(cx, headW * 0.72);
            ctx.quadraticCurveTo(cx, 0, cx, -headW * 0.22);
            ctx.stroke();
          }
        } else if (spec.fuelLayout === 'vtec_dohc' || spec.fuelLayout === 'dohc_16v' || (spec.fuelLayout as string) === 'efi_multi') {
          ctx.fillStyle = spec.valveCoverAccent;
          ctx.fillRect(-headLen * 0.42, -headW * 0.14, headLen * 0.84, headW * 0.28);
          for (let c = 0; c < cyls; c++) {
            const cx = cyls === 1 ? 0 : -headLen * 0.36 + (c / (cyls - 1)) * headLen * 0.72;
            ctx.fillStyle =
              spec.fuelLayout === 'vtec_dohc' || m.tuneChipLevel >= 1 ? '#ef4444' : '#0f172a';
            ctx.beginPath();
            ctx.arc(cx, 0, 6, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#cbd5e1';
            ctx.lineWidth = 1;
            ctx.stroke();
          }
        } else if (spec.fuelLayout === 'tsi_direct') {
          ctx.strokeStyle = spec.valveCoverAccent;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(-headLen * 0.42, -headW * 0.26);
          ctx.lineTo(headLen * 0.42, -headW * 0.26);
          ctx.moveTo(-headLen * 0.42, headW * 0.26);
          ctx.lineTo(headLen * 0.42, headW * 0.26);
          ctx.stroke();
          for (let c = 0; c < cyls; c++) {
            const cx = -headLen * 0.34 + (c / Math.max(1, cyls - 1)) * headLen * 0.68;
            fillStrokeBox(ctx, cx - 5, -headW * 0.16, 10, headW * 0.32, 2, '#dc2626', '#0f172a', 1);
          }
        } else if (spec.hasSideTnvd) {
          // Inline mechanical ТНВД + bent gleaming stainless steel injector tubes!
          const pL = headLen * 0.68;
          const pW = headW * 0.38;
          fillStrokeBox(
            ctx,
            -pL * 0.5,
            headW * 0.56,
            pL,
            pW,
            5,
            eng.fuelInjectorPumpDamaged ? '#450a0a' : '#94a3b8',
            '#0f172a',
            1.5
          );
          ctx.strokeStyle = eng.fuelInjectorPumpDamaged ? '#7f1d1d' : '#e2e8f0';
          ctx.lineWidth = 2;
          for (let c = 0; c < cyls; c++) {
            const cx = -headLen * 0.36 + (c / Math.max(1, cyls - 1)) * headLen * 0.72;
            const px = -pL * 0.35 + (c / Math.max(1, cyls - 1)) * pL * 0.7;
            ctx.beginPath();
            ctx.moveTo(px, headW * 0.6);
            ctx.quadraticCurveTo((px + cx) * 0.5, headW * 0.3, cx, 0);
            ctx.stroke();
            ctx.fillStyle = '#cbd5e1';
            ctx.beginPath();
            ctx.arc(cx, 0, 5, 0, Math.PI * 2);
            ctx.fill();
          }
          fuelPumpHit = {
            x: isTransverse ? -pL * 0.5 : -(headW * 0.56 + pW),
            y: isTransverse ? headW * 0.52 : -pL * 0.5,
            w: isTransverse ? pL : pW,
            h: isTransverse ? pW : pL,
            label: 'Механический ТНВД и форсунки',
          };
        } else if (spec.fuelLayout === 'diesel_cr') {
          ctx.strokeStyle = eng.fuelInjectorPumpDamaged ? '#7f1d1d' : '#e2e8f0';
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.moveTo(-headLen * 0.4, headW * 0.22);
          ctx.lineTo(headLen * 0.4, headW * 0.22);
          ctx.stroke();
          for (let c = 0; c < cyls; c++) {
            const cx = -headLen * 0.36 + (c / Math.max(1, cyls - 1)) * headLen * 0.72;
            ctx.fillStyle = '#94a3b8';
            ctx.beginPath();
            ctx.arc(cx, -4, 5.5, 0, Math.PI * 2);
            ctx.fill();
          }
          fuelPumpHit = {
            x: isTransverse ? -headLen * 0.42 : -headW * 0.35,
            y: isTransverse ? headW * 0.08 : -headLen * 0.42,
            w: isTransverse ? headLen * 0.84 : headW * 0.3,
            h: isTransverse ? headW * 0.3 : headLen * 0.84,
            label: 'Топливная рампа Common Rail',
          };
        } else if (spec.fuelLayout === 'carb_round') {
          // Classic round pancake air cleaner ("кастрюля") + snorkel + wingnut
          const filtR = clamp(headW * 0.55, 22, 40);
          ctx.fillStyle = spec.intakeColor;
          ctx.beginPath();
          ctx.arc(0, headW * 0.44, filtR, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#1e293b';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.fillStyle = spec.intakeColor;
          ctx.fillRect(filtR * 0.55, headW * 0.44 - 7, filtR * 0.85, 14);
          ctx.strokeStyle = 'rgba(255,255,255,0.22)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(0, headW * 0.44, filtR * 0.65, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = '#f8fafc';
          ctx.beginPath();
          ctx.arc(0, headW * 0.44, 5, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.strokeStyle = 'rgba(255,255,255,0.24)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(-headLen * 0.4, -headW * 0.16);
          ctx.lineTo(headLen * 0.4, -headW * 0.16);
          ctx.moveTo(-headLen * 0.4, headW * 0.16);
          ctx.lineTo(headLen * 0.4, headW * 0.16);
          ctx.stroke();
          for (let c = 0; c < cyls; c++) {
            const cx = cyls === 1 ? 0 : -headLen * 0.36 + (c / (cyls - 1)) * headLen * 0.72;
            ctx.fillStyle = '#0f172a';
            ctx.beginPath();
            ctx.arc(cx, -headW * 0.24, 5, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Distributor & HT spark plug wires
        if (spec.hasDistributor) {
          const distX = -headLen * 0.4;
          const distY = -headW * 0.35;
          ctx.fillStyle = '#991b1b';
          ctx.beginPath();
          ctx.arc(distX, distY, 10, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 1.8;
          for (let c = 0; c < Math.min(4, cyls); c++) {
            const cx = -headLen * 0.32 + (c / Math.max(1, cyls - 1)) * headLen * 0.64;
            ctx.beginPath();
            ctx.moveTo(distX, distY);
            ctx.quadraticCurveTo((distX + cx) * 0.5, -headW * 0.56, cx, -headW * 0.22);
            ctx.stroke();
          }
        }

        // Engraved metallic engine nameplate on valve cover
        ctx.fillStyle = 'rgba(244, 241, 234, 0.78)';
        ctx.font = '700 10.5px "Barlow Condensed", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(spec.label.toUpperCase(), 0, headW * 0.28);

        ctx.restore();

        if (isTransverse) {
          oilCapLx = -headLen * 0.28;
          oilCapLy = -headW * 0.18;
          dipLx = headLen * 0.3;
          dipLy = -headW * 0.44;
        } else {
          oilCapLx = 0;
          oilCapLy = -headLen * 0.28;
          dipLx = headW * 0.46;
          dipLy = headLen * 0.2;
        }
      }

      if (fuelPumpHit) {
        addHit(
          'fuel_pump',
          fuelPumpHit.label,
          engCx + fuelPumpHit.x,
          engCy + fuelPumpHit.y,
          fuelPumpHit.w,
          fuelPumpHit.h,
          36
        );
      }

      // --- 6E. TURBOCHARGER SNAIL(S) ---
      const turboBroken = (eng.turboHealth ?? 100) < 55;
      const turboSpin = isRunning && !turboBroken ? nowSec * (24 + rpm * 0.015) : 0;
      if (m.turboKind === 'single') {
        const tr = clamp(24 * m.turboScale, 18, 34);
        const tx = isTransverse ? 10 : blkW * 0.62;
        const ty = isTransverse ? -blkH * 0.58 : -10;
        drawTurboUnit(ctx, tx, ty, tr, hotGlow, 1, turboBroken, turboSpin);
        addHit('turbo', 'Турбокомпрессор', engCx + tx - tr * 1.4, engCy + ty - tr * 1.2, tr * 2.8, tr * 2.4, 48);
      } else if (m.turboKind === 'twin') {
        const tr = clamp(21 * m.turboScale, 17, 29);
        drawTurboUnit(ctx, -blkW * 0.62, -16, tr, hotGlow, -1, turboBroken, turboSpin);
        drawTurboUnit(ctx, blkW * 0.62, -16, tr, hotGlow, 1, turboBroken, turboSpin);
        addHit(
          'turbo',
          'Би-турбо (2 нагнетателя)',
          engCx - blkW * 0.62 - tr * 1.3,
          engCy - 16 - tr * 1.2,
          tr * 2.6,
          tr * 2.4,
          48
        );
      } else if (m.turboKind === 'supercharger') {
        addHit('turbo', 'Приводной нагнетатель (Supercharger)', engCx - 55, engCy - 85, 110, 165, 46);
      }

      // --- 6F. GBO / LPG VAPORIZER REDUCER ---
      if (m.hasGBO) {
        const gboBroken = !!eng.gboReducerDamaged;
        const gx = -blkW * 0.62;
        const gy = blkH * 0.36;
        ctx.fillStyle = gboBroken ? '#450a0a' : '#cbd5e1';
        ctx.beginPath();
        ctx.arc(gx, gy, 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = gboBroken ? '#ef4444' : '#b45309';
        ctx.lineWidth = 2.4;
        ctx.stroke();
        ctx.fillStyle = '#d97706';
        ctx.beginPath();
        ctx.arc(gx + 14, gy - 10, 6, 0, Math.PI * 2);
        ctx.fill();
        addHit('gbo', 'Редуктор ГБО (газ)', engCx + gx - 22, engCy + gy - 22, 44, 44, 40);
      }

      // --- 6G. ENGINE BLOCK FRACTURE CRACK (If severely damaged) ---
      if (eng.engineHealth < 40) {
        ctx.strokeStyle = '#050608';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-blkW * 0.25, -blkH * 0.14);
        ctx.lineTo(0, blkH * 0.05);
        ctx.lineTo(blkW * 0.2, -blkH * 0.1);
        ctx.lineTo(blkW * 0.3, blkH * 0.16);
        ctx.stroke();
      }

      // --- 6H. INTERACTIVE OIL FILLER CAP ---
      ctx.save();
      if (oilCapOpen) {
        // Open port hole showing dark oil baffle
        ctx.fillStyle = '#94a3b8';
        ctx.beginPath();
        ctx.arc(oilCapLx, oilCapLy, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#040507';
        ctx.beginPath();
        ctx.arc(oilCapLx, oilCapLy, 12, 0, Math.PI * 2);
        ctx.fill();
        // Unscrewed ribbed oil cap lying nearby
        ctx.fillStyle = '#18181b';
        ctx.beginPath();
        ctx.arc(oilCapLx + 34, oilCapLy - 12, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#e0ab45';
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.fillStyle = '#e0ab45';
        ctx.fillRect(oilCapLx + 24, oilCapLy - 14.5, 20, 5);
      } else {
        ctx.fillStyle = '#111419';
        ctx.beginPath();
        ctx.arc(oilCapLx, oilCapLy, 15, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#e0ab45';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = '#e0ab45';
        ctx.fillRect(oilCapLx - 10, oilCapLy - 2.5, 20, 5);
      }
      ctx.restore();
      addHit(
        'oil_cap',
        oilCapOpen ? 'Маслозаливная горловина (открыта)' : 'Крышка маслозаливной горловины',
        engCx + oilCapLx - 22,
        engCy + oilCapLy - 22,
        56,
        44,
        82,
        true,
        oilCapOpen ? 'Закрыть горловину' : 'Открутить пробку'
      );

      // --- 6I. INTERACTIVE YELLOW OIL DIPSTICK RING ---
      ctx.save();
      const dipPullX = dipstickPulled ? 16 : 0;
      const dipPullY = dipstickPulled ? 18 : 0;
      // Guide tube collar
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.arc(dipLx, dipLy, 7, 0, Math.PI * 2);
      ctx.fill();
      if (dipstickPulled) {
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(dipLx, dipLy);
        ctx.lineTo(dipLx + dipPullX, dipLy + dipPullY);
        ctx.stroke();
      }
      // Yellow T-ring handle
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(dipLx + dipPullX, dipLy + dipPullY, 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = dipstickPulled ? '#facc15' : '#0b0d11';
      ctx.beginPath();
      ctx.arc(dipLx + dipPullX, dipLy + dipPullY, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      addHit(
        'dipstick',
        dipstickPulled ? 'Масляный щуп (извлечён)' : 'Масляный щуп',
        engCx + dipLx + dipPullX - 20,
        engCy + dipLy + dipPullY - 20,
        40,
        40,
        84,
        true,
        dipstickPulled ? 'Вставить щуп' : 'Вынуть щуп'
      );

      // Base Engine Block Hitbox (lowest priority inside block)
      addHit(
        'engine_block',
        spec.label,
        engCx - blkW * 0.52,
        engCy - blkH * 0.52,
        blkW * 1.04,
        blkH * 1.04,
        10
      );

      ctx.restore(); // end engine block local transform

      // =====================================================================
      // 7. ANODIZED STRUT TOWER BRACE BAR
      // =====================================================================
      if (m.hasStrutBrace && (bayKind === 'car' || bayKind === 'supercar')) {
        const braceCol = spec.isExotic ? '#e0ab45' : m.tuneChipLevel >= 2 ? '#dc2626' : '#cbd5e1';
        ctx.strokeStyle = '#090b0f';
        ctx.lineWidth = 11;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(136, 258);
        ctx.quadraticCurveTo(420, 344, LOG_W - 136, 258);
        ctx.stroke();

        ctx.strokeStyle = braceCol;
        ctx.lineWidth = 6;
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255,255,255,0.35)';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }

      // =====================================================================
      // 8. LIVE OVERHEATING STEAM, POURING LIQUID & FIRE EFFECTS
      // =====================================================================
      if ((eng.overheatingSteam || temp > 100) && hasRadiator && !prefersReducedMotion) {
        const steamOriginX = radiatorCapOpen ? radCapX : 420;
        const steamOriginY = radiatorCapOpen ? radCapY : radY + 14;
        for (let si = 0; si < 7; si++) {
          const p = ((nowSec * 0.7 + si * 0.14) % 1);
          const sx = steamOriginX + Math.sin(nowSec * 2.4 + si * 1.7) * (10 + p * 28);
          const sy = steamOriginY - p * 85;
          const sr = 8 + p * 26;
          ctx.fillStyle = `rgba(226, 232, 240, ${(1 - p) * (radiatorCapOpen ? 0.34 : 0.2)})`;
          ctx.beginPath();
          ctx.arc(sx, sy, sr, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (pouringRef.current && !prefersReducedMotion) {
        const isOil = pouringRef.current === 'oil';
        const px = isOil ? engCx + oilCapLx : radCapX;
        const py = isOil ? engCy + oilCapLy : radCapY;
        const streamCol = isOil ? '#d97706' : '#10b981';
        ctx.strokeStyle = streamCol;
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(px + 28, py - 70);
        ctx.quadraticCurveTo(px + 6, py - 42, px, py);
        ctx.stroke();
        ctx.fillStyle = streamCol;
        ctx.beginPath();
        ctx.arc(px, py, 10 + Math.sin(nowSec * 18) * 2, 0, Math.PI * 2);
        ctx.fill();
      }

      if (dmg?.engineFire || dmg?.isFullyBurnt) {
        ctx.fillStyle = dmg.isFullyBurnt ? 'rgba(8, 9, 12, 0.72)' : 'rgba(20, 10, 8, 0.36)';
        ctx.fillRect(0, 0, LOG_W, LOG_H);
        if (dmg.engineFire && !dmg.isFullyBurnt && !prefersReducedMotion) {
          const pulse = 0.8 + 0.2 * Math.sin(nowSec * 15);
          const fg = ctx.createRadialGradient(engCx, engCy, 15, engCx, engCy, 190);
          fg.addColorStop(0, `rgba(254, 240, 138, ${0.58 * pulse})`);
          fg.addColorStop(0.45, `rgba(249, 115, 22, ${0.42 * pulse})`);
          fg.addColorStop(1, 'rgba(185, 28, 28, 0)');
          ctx.fillStyle = fg;
          ctx.fillRect(0, 0, LOG_W, LOG_H);
        }
      }

      // =====================================================================
      // 9. SUBTLE TECHNICAL CALLOUT LEADERS & HOVER/SELECTED RETICLES
      // =====================================================================
      // Quiet 1px leader ticks for the 6 physical service targets (no arcade pills!)
      const serviceHighlights: {
        id: EnginePartId;
        tx: number;
        ty: number;
        lx: number;
        ly: number;
        align: CanvasTextAlign;
        short: string;
        isOpenOrOff: boolean;
      }[] = [
        {
          id: 'oil_cap',
          tx: engCx + oilCapLx,
          ty: engCy + oilCapLy,
          lx: engCx + oilCapLx - 72,
          ly: engCy + oilCapLy - 46,
          align: 'right',
          short: oilCapOpen ? 'Масло: открыто' : 'Пробка масла',
          isOpenOrOff: oilCapOpen,
        },
        {
          id: 'dipstick',
          tx: engCx + dipLx + (dipstickPulled ? 16 : 0),
          ty: engCy + dipLy + (dipstickPulled ? 18 : 0),
          lx: engCx + dipLx + 58,
          ly: engCy + dipLy + 38,
          align: 'left',
          short: dipstickPulled ? 'Щуп вынут' : 'Щуп масла',
          isOpenOrOff: dipstickPulled,
        },
      ];

      if (hasRadiator) {
        serviceHighlights.push({
          id: 'radiator_cap',
          tx: radCapX,
          ty: radCapY,
          lx: radCapX + 66,
          ly: radCapY - 22,
          align: 'left',
          short: radiatorCapOpen ? 'Радиатор: открыт' : 'Радиатор',
          isOpenOrOff: radiatorCapOpen,
        });
      }

      if (batteryInstalled) {
        serviceHighlights.push(
          {
            id: 'battery_pos',
            tx: batteryPosConnected ? posX : posX - 24,
            ty: batteryPosConnected ? termY : termY - 22,
            lx: batX - 18,
            ly: batY - 16,
            align: 'right',
            short: batteryPosConnected ? '+12V подкл' : '+12V снята',
            isOpenOrOff: !batteryPosConnected,
          },
          {
            id: 'battery_neg',
            tx: batteryNegConnected ? negX : negX + 24,
            ty: batteryNegConnected ? termY : termY - 22,
            lx: batX + batW + 14,
            ly: batY - 16,
            align: 'left',
            short: batteryNegConnected ? 'Масса подкл' : 'Масса снята',
            isOpenOrOff: !batteryNegConnected,
          },
          {
            id: 'battery_body',
            tx: batX + batW * 0.5,
            ty: batY + batH,
            lx: batX + batW * 0.5,
            ly: batY + batH + 22,
            align: 'center',
            short: 'Снять АКБ',
            isOpenOrOff: false,
          }
        );
      } else {
        serviceHighlights.push({
          id: 'battery_body',
          tx: batX + batW * 0.5,
          ty: batY + batH * 0.5,
          lx: batX + batW * 0.5,
          ly: batY + batH + 22,
          align: 'center',
          short: 'Вставить АКБ',
          isOpenOrOff: true,
        });
      }

      const activeHover = hoveredRef.current;
      const activeSel = selectedRef.current;

      for (const sh of serviceHighlights) {
        const isHi = activeHover === sh.id || activeSel === sh.id;
        const alpha = isHi ? 0.96 : sh.isOpenOrOff ? 0.85 : 0.48;
        const col = sh.isOpenOrOff
          ? `rgba(240, 194, 100, ${alpha})`
          : isHi
          ? `rgba(244, 241, 234, ${alpha})`
          : `rgba(162, 158, 147, ${alpha})`;

        ctx.strokeStyle = col;
        ctx.lineWidth = isHi ? 1.4 : 1;
        ctx.beginPath();
        ctx.moveTo(sh.tx, sh.ty);
        ctx.lineTo(sh.lx, sh.ly);
        ctx.stroke();

        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(sh.tx, sh.ty, isHi ? 3 : 2, 0, Math.PI * 2);
        ctx.fill();

        ctx.font = `${isHi ? '600' : '500'} 11.5px Barlow, sans-serif`;
        ctx.textAlign = sh.align;
        ctx.textBaseline = 'middle';
        const padX = sh.align === 'left' ? 5 : sh.align === 'right' ? -5 : 0;
        ctx.fillText(sh.short, sh.lx + padX, sh.ly);
      }

      // Draw crisp machined corner-bracket reticle around hovered or selected hit rect
      const targetHit =
        (activeHover && hits.find((h) => h.id === activeHover)) ||
        hits.find((h) => h.id === activeSel);

      if (targetHit) {
        const pad = 4;
        const rx = targetHit.x - pad;
        const ry = targetHit.y - pad;
        const rw = targetHit.w + pad * 2;
        const rh = targetHit.h + pad * 2;
        const corner = Math.min(12, rw * 0.25, rh * 0.25);

        ctx.strokeStyle = activeHover === targetHit.id ? '#f0c264' : 'rgba(224, 171, 69, 0.65)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        // Top-left
        ctx.moveTo(rx, ry + corner);
        ctx.lineTo(rx, ry);
        ctx.lineTo(rx + corner, ry);
        // Top-right
        ctx.moveTo(rx + rw - corner, ry);
        ctx.lineTo(rx + rw, ry);
        ctx.lineTo(rx + rw, ry + corner);
        // Bottom-right
        ctx.moveTo(rx + rw, ry + rh - corner);
        ctx.lineTo(rx + rw, ry + rh);
        ctx.lineTo(rx + rw - corner, ry + rh);
        // Bottom-left
        ctx.moveTo(rx + corner, ry + rh);
        ctx.lineTo(rx, ry + rh);
        ctx.lineTo(rx, ry + rh - corner);
        ctx.stroke();
      }

      ctx.restore();
      hitRectsRef.current = hits;

      if (!prefersReducedMotion && (isRunning || pouringRef.current || eng.overheatingSteam || dmg?.engineFire || temp > 100)) {
        raf = requestAnimationFrame(renderFrame);
      }
    };

    raf = requestAnimationFrame(renderFrame);

    let ro: ResizeObserver | null = null;
    const canvasEl = canvasRef.current;
    if (canvasEl && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(renderFrame);
      });
      ro.observe(canvasEl);
    }

    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
    };
  }, [
    vehicle,
    mod,
    selectedPart,
    pouringType,
    hoveredPart,
  ]);

  return (
    <canvas
      ref={canvasRef}
      className="eb-canvas"
      style={{ cursor: hoveredPart ? 'pointer' : 'default' }}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onClick={handleClick}
    />
  );
};
