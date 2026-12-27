/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import { GameWorld, GuardrailSegment } from './types';
import { getRailPoint, getRailRuns, getRailShape, railOverlapsRect } from './guardrailGeometry';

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
    const startOffset = rail.hasStartAttenuator ? (rail.startAttenuatorLength || 28) : 6;
    const endOffset = rail.hasEndAttenuator ? length - (rail.endAttenuatorLength || 28) : length - 6;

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
    for (const pts of runs) {
      if (pts.length < 2) continue;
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
    const startPoint = getRailPoint(rail, 0);
    const endPoint = getRailPoint(rail, length);
    if (rail.hasStartAttenuator && runs.length && runs[0][0].s <= 0.5) {
      this.renderImpactAttenuator(
        ctx,
        startPoint.x,
        startPoint.y,
        Math.atan2(startPoint.ty, startPoint.tx) + Math.PI, // Facing outwards at the start
        rail.startAttenuatorLength || 32,
        rail.startAttenuatorCompression,
        rail.width,
        rail.isSideBarrier
      );
    }

    if (rail.hasEndAttenuator && runs.length && runs[runs.length - 1][runs[runs.length - 1].length - 1].s >= length - 0.5) {
      this.renderImpactAttenuator(
        ctx,
        endPoint.x,
        endPoint.y,
        Math.atan2(endPoint.ty, endPoint.tx), // Facing outwards at the end
        rail.endAttenuatorLength || 32,
        rail.endAttenuatorCompression,
        rail.width,
        rail.isSideBarrier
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
   * Renders a single crumpling metal energy-absorbing terminal section (Мнущийся металлический концевой элемент отбойника).
   * Features a rounded steel impact head with telescoping crumple creases attached directly to the rail.
   */
  private static renderImpactAttenuator(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    headingAngle: number,
    baseLength: number,
    compression: number,
    guardrailWidth: number,
    isSideBarrier?: boolean
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(headingAngle);

    const comp = Math.max(0, Math.min(1.0, compression));
    const currentLength = baseLength * (1 - 0.65 * comp);
    const cushionWidth = Math.max(7, guardrailWidth + 3);

    // 1. Ground Anchor & Guide Channel
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-2, -cushionWidth / 2 - 0.5, currentLength + 2, cushionWidth + 1);

    // 2. Single Crumpling Galvanized Steel Terminal Box (Мнущийся металлический короб)
    const boxGradient = ctx.createLinearGradient(0, -cushionWidth / 2, 0, cushionWidth / 2);
    boxGradient.addColorStop(0, '#cbd5e1');
    boxGradient.addColorStop(0.3, '#f8fafc');
    boxGradient.addColorStop(0.7, '#94a3b8');
    boxGradient.addColorStop(1, '#475569');

    ctx.fillStyle = boxGradient;
    ctx.fillRect(0, -cushionWidth / 2, currentLength, cushionWidth);
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1;
    ctx.strokeRect(0, -cushionWidth / 2, currentLength, cushionWidth);

    // 3. Energy-Absorbing Steel Friction Pins / Diaphragms
    const numFolds = 3;
    const foldLen = currentLength / numFolds;
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.2;

    for (let f = 1; f < numFolds; f++) {
      const fx = f * foldLen;
      ctx.beginPath();
      ctx.moveTo(fx, -cushionWidth / 2);
      ctx.lineTo(fx, cushionWidth / 2);
      ctx.stroke();

      // Buckled metal accordion creases if compressed
      if (comp > 0.15) {
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(fx - foldLen * 0.4, -cushionWidth / 2 + 1);
        ctx.lineTo(fx, 0);
        ctx.lineTo(fx - foldLen * 0.4, cushionWidth / 2 - 1);
        ctx.stroke();
      }
    }

    // 4. Rounded Metal Front Impact Head (Скругленный лобовой надув/оголовок)
    const headX = currentLength;
    const headW = 5;
    const headH = cushionWidth + 3;

    // Curved steel rounded cap face
    ctx.beginPath();
    ctx.fillStyle = '#1e293b';
    ctx.roundRect(headX - 1, -headH / 2, headW + 2, headH, 3);
    ctx.fill();

    // High-contrast diagonal Chevron hazard marking (ГОСТ 1.34)
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(headX, -headH / 2, headW, headH, 2);
    ctx.clip();

    ctx.fillStyle = '#facc15';
    ctx.fillRect(headX, -headH / 2, headW, headH);

    ctx.fillStyle = '#0f172a';
    for (let s = -headH; s <= headH; s += 5) {
      ctx.beginPath();
      ctx.moveTo(headX, s);
      ctx.lineTo(headX + headW, s + 2.5);
      ctx.lineTo(headX + headW, s + 5);
      ctx.lineTo(headX, s + 2.5);
      ctx.fill();
    }
    ctx.restore();

    // Steel cap outer rim
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 1;
    ctx.strokeRect(headX, -headH / 2, headW, headH);

    ctx.restore();
  }
}
