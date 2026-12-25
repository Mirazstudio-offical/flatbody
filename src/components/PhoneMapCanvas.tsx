/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import React, { useEffect, useRef, useState } from 'react';
import { Crosshair, Minus, Plus } from 'lucide-react';
import type { GameWorld, Player } from '../types';
import { hasFlatbodyStatics } from '../worldBounds';
import { collectLandmarks, type Landmark } from '../map/landmarks';
import { MAP_COLORS as C, GROUP_COLORS } from '../map/mapTheme';
import {
  drawTerrain,
  drawRoads,
  drawRails,
  drawBuildings,
  drawParkings,
  drawRoute,
  drawDestination,
  drawTraffic,
  drawPlayer,
  playerMapAngle,
  drawPin,
  drawMapLabels,
  type View
} from '../map/mapDraw';

export interface PhoneMapPin {
  x: number;
  y: number;
  color: string;
  label: string;
}

interface PhoneMapCanvasProps {
  world?: GameWorld | null;
  player: Player | null;
  height?: number;
  interactive?: boolean;
  focusPoint?: { x: number; y: number } | null;
  extraPins?: PhoneMapPin[];
  selectedLandmarkId?: string | null;
  onSelectPoint?: (pt: { x: number; y: number; landmark?: Landmark }) => void;
}

export const PhoneMapCanvas: React.FC<PhoneMapCanvasProps> = ({
  world,
  player,
  height = 220,
  interactive = true,
  focusPoint,
  extraPins,
  selectedLandmarkId,
  onSelectPoint
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [range, setRange] = useState<number>(interactive ? 900 : 1200);
  const [center, setCenter] = useState<{ x: number; y: number }>(() => ({
    x: focusPoint?.x ?? player?.x ?? 3500,
    y: focusPoint?.y ?? player?.y ?? 2500
  }));
  const [followPlayer, setFollowPlayer] = useState<boolean>(!focusPoint);
  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    startCenterX: number;
    startCenterY: number;
  }>({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    startCenterX: 0,
    startCenterY: 0
  });

  useEffect(() => {
    if (focusPoint) {
      setCenter({ x: focusPoint.x, y: focusPoint.y });
      setFollowPlayer(false);
    }
  }, [focusPoint?.x, focusPoint?.y]);

  useEffect(() => {
    if (followPlayer && player) {
      setCenter({ x: player.x, y: player.y });
    }
  }, [followPlayer, player?.x, player?.y]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = Math.max(120, wrap.clientWidth || 320);
    const h = Math.max(90, wrap.clientHeight || height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = C.bgDeep;
    ctx.fillRect(0, 0, w, h);

    const cx = w / 2;
    const cy = h / 2;
    const scale = Math.min(w, h) / (range * 2);
    const px = 1 / scale;
    const halfW = (w / 2) * px + 80;
    const halfH = (h / 2) * px + 80;
    const view: View = {
      minX: center.x - halfW,
      maxX: center.x + halfW,
      minY: center.y - halfH,
      maxY: center.y + halfH
    };

    if (world) {
      const builtin = hasFlatbodyStatics(world);
      const now = Date.now();

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(scale, scale);
      ctx.translate(-center.x, -center.y);

      drawTerrain(ctx, world, px, builtin);
      drawRoads(ctx, world, view, px, range < 1800);
      drawRails(ctx, world, view, px);
      drawParkings(ctx, world, view, px, false);
      drawBuildings(ctx, world, view, px);
      if (range < 1600) {
        drawMapLabels(ctx, world, view, px, scale, { maxLabels: 18 });
      }
      drawRoute(ctx, world, px, now);
      drawDestination(ctx, world, px, now);
      drawTraffic(ctx, world, view, px, now, 10);
      if (player) {
        drawPlayer(ctx, player, px, now, true, playerMapAngle(world, player));
      }
      ctx.restore();

      const marks = collectLandmarks(world, builtin);
      for (const m of marks) {
        const sx = cx + (m.x - center.x) * scale;
        const sy = cy + (m.y - center.y) * scale;
        if (sx < -12 || sy < -12 || sx > w + 12 || sy > h + 12) continue;
        const isSel = selectedLandmarkId === m.id;
        drawPin(ctx, sx, sy, isSel ? 9 : 6.5, GROUP_COLORS[m.group], m.iconKey, isSel);
      }
    } else {
      // Grid fallback when world is unavailable
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      for (let gx = 0; gx < w; gx += 28) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, h);
        ctx.stroke();
      }
      for (let gy = 0; gy < h; gy += 28) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(w, gy);
        ctx.stroke();
      }
    }

    if (extraPins && extraPins.length > 0) {
      for (const pin of extraPins) {
        const sx = cx + (pin.x - center.x) * scale;
        const sy = cy + (pin.y - center.y) * scale;
        if (sx < -16 || sy < -16 || sx > w + 16 || sy > h + 16) continue;
        ctx.save();
        ctx.fillStyle = pin.color;
        ctx.beginPath();
        ctx.arc(sx, sy, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#0b0c0e';
        ctx.stroke();
        ctx.font = '600 10px Barlow, sans-serif';
        const tw = ctx.measureText(pin.label).width;
        ctx.fillStyle = 'rgba(11, 12, 14, 0.85)';
        ctx.beginPath();
        ctx.roundRect(sx - tw / 2 - 5, sy - 22, tw + 10, 14, 4);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(pin.label, sx, sy - 15);
        ctx.restore();
      }
    }
  }, [world, player, player?.x, player?.y, player?.angle, world?.gpsDestination, range, center.x, center.y, height, extraPins, selectedLandmarkId]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!interactive) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      startCenterX: center.x,
      startCenterY: center.y
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!interactive || !dragRef.current.active) return;
    const wrap = wrapRef.current;
    if (!wrap) return;
    const rect = wrap.getBoundingClientRect();
    const scale = Math.min(rect.width, rect.height) / (range * 2);
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.hypot(dx, dy) > 4) {
      dragRef.current.moved = true;
      setFollowPlayer(false);
    }
    if (dragRef.current.moved && scale > 0) {
      setCenter({
        x: dragRef.current.startCenterX - dx / scale,
        y: dragRef.current.startCenterY - dy / scale
      });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!interactive) return;
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    if (wasMoved || !onSelectPoint || !wrapRef.current) return;

    const rect = wrapRef.current.getBoundingClientRect();
    const w = rect.width;
    const h = rect.height;
    const scale = Math.min(w, h) / (range * 2);
    if (scale <= 0) return;

    const localX = e.clientX - rect.left;
    const localY = e.clientY - rect.top;
    const worldX = center.x + (localX - w / 2) / scale;
    const worldY = center.y + (localY - h / 2) / scale;

    if (world) {
      const marks = collectLandmarks(world, hasFlatbodyStatics(world));
      let best: Landmark | undefined;
      let bestScreenDist = 18;
      for (const m of marks) {
        const sx = w / 2 + (m.x - center.x) * scale;
        const sy = h / 2 + (m.y - center.y) * scale;
        const d = Math.hypot(sx - localX, sy - localY);
        if (d < bestScreenDist) {
          bestScreenDist = d;
          best = m;
        }
      }
      if (best) {
        onSelectPoint({ x: best.x, y: best.y, landmark: best });
        return;
      }
    }
    onSelectPoint({ x: Math.round(worldX), y: Math.round(worldY) });
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!interactive) return;
    e.stopPropagation();
    const factor = e.deltaY > 0 ? 1.18 : 0.85;
    setRange(r => Math.round(Math.min(4800, Math.max(240, r * factor))));
  };

  return (
    <div
      ref={wrapRef}
      onWheel={handleWheel}
      style={{
        position: 'relative',
        width: '100%',
        height,
        borderRadius: 14,
        overflow: 'hidden',
        border: '1px solid rgba(255,255,255,0.1)',
        background: '#0b0c0e',
        touchAction: 'none'
      }}
    >
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        style={{
          width: '100%',
          height: '100%',
          display: 'block',
          cursor: interactive ? 'grab' : 'default'
        }}
      />

      {interactive && (
        <div
          style={{
            position: 'absolute',
            right: 8,
            bottom: 8,
            display: 'flex',
            flexDirection: 'column',
            gap: 5
          }}
        >
          <button
            type="button"
            onClick={() => setRange(r => Math.max(240, Math.round(r * 0.72)))}
            className="ph-map-ctrl"
            title="Приблизить"
            aria-label="Приблизить"
          >
            <Plus width={14} height={14} />
          </button>
          <button
            type="button"
            onClick={() => setRange(r => Math.min(4800, Math.round(r * 1.38)))}
            className="ph-map-ctrl"
            title="Отдалить"
            aria-label="Отдалить"
          >
            <Minus width={14} height={14} />
          </button>
          {player && (
            <button
              type="button"
              onClick={() => {
                setFollowPlayer(true);
                setCenter({ x: player.x, y: player.y });
              }}
              className={'ph-map-ctrl' + (followPlayer ? ' on' : '')}
              title="Моё местоположение"
              aria-label="Моё местоположение"
            >
              <Crosshair width={14} height={14} />
            </button>
          )}
        </div>
      )}

      {interactive && (
        <div
          style={{
            position: 'absolute',
            left: 8,
            top: 8,
            padding: '3px 8px',
            borderRadius: 8,
            background: 'rgba(11, 12, 14, 0.78)',
            border: '1px solid rgba(255,255,255,0.08)',
            fontSize: 10.5,
            color: '#cfcbc1',
            pointerEvents: 'none'
          }}
        >
          Нажмите на карту или объект для маршрута
        </div>
      )}
    </div>
  );
};
