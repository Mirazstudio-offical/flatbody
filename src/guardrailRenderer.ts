/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import { GameWorld, GuardrailSegment } from './types';
import { getRailPoint, getRailRuns, getRailShape, getRampLength, getTerminalLength, railOverlapsRect } from './guardrailGeometry';

export class GuardrailRenderer {
  /**
   * Renders all visible soft guardrails and impact attenuators in the world viewport.
   */
  public static renderGuardrails(
    ctx: CanvasRenderingContext2D,
    world: GameWorld,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    nightAlpha: number = 0
  ): void {
    if (!world.guardrails || world.guardrails.length === 0) {
      return;
    }

    const margin = 100;
    for (const rail of world.guardrails) {
      // Viewport culling
      if (!railOverlapsRect(rail, minX - margin, minY - margin, maxX + margin, maxY + margin)) {
        continue;
      }

      this.renderSingleGuardrail(ctx, rail, nightAlpha, minX, minY, maxX, maxY);
    }
  }

  private static renderSingleGuardrail(
    ctx: CanvasRenderingContext2D,
    rail: GuardrailSegment,
    nightAlpha: number,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number
  ): void {
    const length = getRailShape(rail).length;
    if (length < 10) return;

    // Rails can be kilometres long: only the part that is on screen is drawn.
    const pad = 60;
    const runs = getRailRuns(rail, minX - pad, minY - pad, maxX + pad, maxY + pad);

    ctx.save();

    // -----------------------------------------------------------------------
    // 1. Guardrail & post 3D extruded shadows are projected via unified shadow shroud (shadowSystem.ts)
    // -----------------------------------------------------------------------

    // -----------------------------------------------------------------------
    // 2. SUPPORT POSTS (Металлические двутавровые стойки с распорками)
    // Spaced at realistic 22px intervals along the beam
    // -----------------------------------------------------------------------
    const postSpacing = 22;
    const startRamp = getRampLength(rail, true);
    const endRamp = getRampLength(rail, false);
    // На спуске стойки только там, где балка ещё выше земли
    const startOffset = Math.max(6, startRamp * 0.4);
    const endOffset = length - Math.max(6, endRamp * 0.4);

    for (const run of runs) {
     for (let i = Math.ceil(run[0].s / postSpacing); i * postSpacing <= run[run.length - 1].s; i++) {
      const dist = i * postSpacing;
      if (dist < startOffset || dist > endOffset) continue;

      const { x: px, y: py, tx, ty } = getRailPoint(rail, dist);
      const angle = Math.atan2(ty, tx);

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(angle);

      // Steel I-beam cross section (top-down view)
      ctx.fillStyle = '#334155';
      ctx.fillRect(-2, -rail.width * 0.7, 4, rail.width * 1.4);
      // Metal flange caps
      ctx.fillStyle = '#64748b';
      ctx.fillRect(-3, -rail.width * 0.7, 6, 2);
      ctx.fillRect(-3, rail.width * 0.7 - 2, 6, 2);
      // Fastener bolt highlight
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath();
      ctx.arc(0, 0, 1.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
     }
    }

    // -----------------------------------------------------------------------
    // 3. GALVANIZED STEEL W-BEAM PROFILE (Оцинкованная профилированная балка)
    // Multi-pass corrugated wave profile with realistic specular highlights
    // -----------------------------------------------------------------------
    for (const run of runs) {
      // Полная балка без участков спуска
      const from = Math.max(run[0].s, startRamp);
      const to = Math.min(run[run.length - 1].s, length - endRamp);
      if (to <= from) continue;
      const pts = [getRailPoint(rail, from), ...run.filter((p) => p.s > from && p.s < to), getRailPoint(rail, to)];
      const strokePath = (width: number, color: string, shift = 0) => {
        ctx.beginPath();
        ctx.lineWidth = width;
        ctx.strokeStyle = color;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (let i = 0; i < pts.length; i++) {
          let ox = 0;
          let oy = 0;
          if (shift) {
            const a = pts[Math.max(0, i - 1)];
            const b = pts[Math.min(pts.length - 1, i + 1)];
            const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
            ox = (-(b.y - a.y) / len) * shift;
            oy = ((b.x - a.x) / len) * shift;
          }
          if (i === 0) ctx.moveTo(pts[i].x + ox, pts[i].y + oy);
          else ctx.lineTo(pts[i].x + ox, pts[i].y + oy);
        }
        ctx.stroke();
      };

      strokePath(rail.width, '#475569'); // Dark galvanized base edge
      strokePath(Math.max(2, rail.width - 2), '#94a3b8'); // Steel zinc body
      strokePath(1.5, '#e2e8f0'); // Top corrugated specular ridge highlight
      // For double-sided median guardrail, add double wave crests
      if (rail.type === 'double_w_beam') {
        strokePath(1, '#f8fafc', 1.5);
        strokePath(1, '#cbd5e1', -1.5);
      }
    }

    // Спуск в землю: балка сужается и темнеет к концу
    for (const atStart of [true, false]) {
      const ramp = atStart ? startRamp : endRamp;
      if (!ramp) continue;
      const steps = 10;
      for (let i = 0; i < steps; i++) {
        const at = (k: number) => (atStart ? (ramp * k) / steps : length - (ramp * k) / steps);
        const a = getRailPoint(rail, at(i));
        const b = getRailPoint(rail, at(i + 1));
        const height = (i + 0.5) / steps;
        ctx.lineCap = 'butt';
        for (const [width, color] of [[rail.width, '#475569'], [rail.width - 2, '#94a3b8'], [1.5, '#e2e8f0']] as const) {
          ctx.lineWidth = Math.max(0.5, width * (0.35 + 0.65 * height));
          ctx.strokeStyle = color;
          ctx.globalAlpha = 0.45 + 0.55 * height;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    }

    // -----------------------------------------------------------------------
    // 4. RETROREFLECTIVE DELINEATORS (Катафоты КД-1 / КД-2)
    // Red on right shoulder, white on left, bright amber on median divider
    // -----------------------------------------------------------------------
    const reflectorSpacing = 44;
    for (const run of runs) {
     for (let i = Math.max(1, Math.ceil(run[0].s / reflectorSpacing)); i * reflectorSpacing <= run[run.length - 1].s; i++) {
      const dist = i * reflectorSpacing;
      if (dist < startOffset || dist > endOffset) continue;

      const { x: rx, y: ry, tx, ty } = getRailPoint(rail, dist);
      const angle = Math.atan2(ty, tx);

      ctx.save();
      ctx.translate(rx, ry);
      ctx.rotate(angle);

      // Reflector bracket base
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-1.5, -rail.width * 0.8, 3, rail.width * 1.6);

      if (rail.isSideBarrier) {
        // Red catadioptric prism on outer side, white on inner
        ctx.fillStyle = '#ef4444'; // Red reflector
        ctx.fillRect(-1, -rail.width * 0.7, 2, 2.5);
        ctx.fillStyle = '#f8fafc'; // White reflector
        ctx.fillRect(-1, rail.width * 0.7 - 2.5, 2, 2.5);

        if (nightAlpha > 0.1) {
          ctx.fillStyle = 'rgba(239, 68, 68, 0.45)';
          ctx.beginPath(); ctx.arc(0, -rail.width * 0.7 + 1.2, 3.5, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = 'rgba(248, 250, 252, 0.45)';
          ctx.beginPath(); ctx.arc(0, rail.width * 0.7 - 1.2, 3.5, 0, Math.PI * 2); ctx.fill();
        }
      } else {
        // Bright amber double-sided prism for median divider
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(-1, -rail.width * 0.7, 2, 2.5);
        ctx.fillRect(-1, rail.width * 0.7 - 2.5, 2, 2.5);

        if (nightAlpha > 0.1) {
          ctx.fillStyle = 'rgba(245, 158, 11, 0.45)';
          ctx.beginPath(); ctx.arc(0, -rail.width * 0.7 + 1.2, 3.5, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(0, rail.width * 0.7 - 1.2, 3.5, 0, Math.PI * 2); ctx.fill();
        }
      }

      ctx.restore();
     }
    }

    // -----------------------------------------------------------------------
    // 5. CRASH CUSHIONS & IMPACT ATTENUATORS AT THE TERMINALS (Ударогасители)
    // Heavy-duty energy absorbing telescoping cartridges with chevron hazard face
    // -----------------------------------------------------------------------
    for (const atStart of [true, false]) {
      const terminal = getTerminalLength(rail, atStart);
      if (!terminal || !runs.length) continue;
      const at = atStart ? 0 : length;
      const lastRun = runs[runs.length - 1];
      if (atStart ? runs[0][0].s > 0.5 : lastRun[lastRun.length - 1].s < length - 0.5) continue;
      const point = getRailPoint(rail, at);
      this.renderTerminal(
        ctx,
        point.x,
        point.y,
        Math.atan2(point.ty, point.tx) + (atStart ? Math.PI : 0), // Наружу от конца рейки
        terminal,
        (atStart ? rail.startAttenuatorCompression : rail.endAttenuatorCompression) || 0,
        rail
      );
    }

    // -----------------------------------------------------------------------
    // 6. SCUFF MARKS & PLASTIC DEFORMATION CRUMPLES (Следы ударов и деформаций)
    // -----------------------------------------------------------------------
    if (rail.deformations && rail.deformations.length > 0) {
      for (const def of rail.deformations) {
        const at = def.t * length;
        if (!runs.some((run) => at >= run[0].s && at <= run[run.length - 1].s)) continue;
        const point = getRailPoint(rail, at);

        ctx.save();
        ctx.translate(point.x, point.y);
        ctx.rotate(Math.atan2(point.ty, point.tx));

        // Metallic scrape scratch texture
        ctx.strokeStyle = 'rgba(241, 245, 249, 0.75)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-10, -1);
        ctx.lineTo(10, 1);
        ctx.moveTo(-8, 1);
        ctx.lineTo(8, -1);
        ctx.stroke();

        // Burnished dark friction mark
        ctx.fillStyle = 'rgba(30, 41, 59, 0.6)';
        ctx.fillRect(-6, -2, 12, 4);

        ctx.restore();
      }
    }

    ctx.restore();
  }

  /**
   * Демпфирующий буфер (фронтальное ограждение): секции из оцинкованных щитов с диафрагмами.
   * При ударе секции складываются и буфер укорачивается.
   */
  private static renderTerminal(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    heading: number,
    length: number,
    compression: number,
    rail: GuardrailSegment
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(heading);

    const comp = Math.max(0, Math.min(1, compression));
    const half = rail.width;
    const sections = 5;
    const step = (length - 3) / sections;

    // Направляющая у земли
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, -2, length - 2, 4);

    for (let i = 0; i < sections; i++) {
      const from = i * step;
      const bulge = half + comp * 2.5; // смятые щиты выпирают вбок
      ctx.lineJoin = 'round';
      for (const side of [-1, 1]) {
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = '#94a3b8';
        ctx.beginPath();
        ctx.moveTo(from, side * half);
        ctx.lineTo(from + step / 2, side * bulge);
        ctx.lineTo(from + step, side * half);
        ctx.stroke();
      }
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(from, -half - 0.5, 1.5, half * 2 + 1);
    }

    // Лобовой щит со световозвращателем
    ctx.fillStyle = '#475569';
    ctx.fillRect(length - 3, -half - 1.5, 3, half * 2 + 3);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(length - 2.2, -half, 1.4, half * 2);

    ctx.restore();
  }
}
