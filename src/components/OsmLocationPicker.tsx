/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import {
  Building2,
  Car,
  Compass,
  Crosshair,
  Footprints,
  Hexagon,
  History,
  Loader2,
  MapPin,
  Minus,
  Plus,
  Search,
  Square,
  Trash2,
  Trees,
  Undo2,
  X,
} from 'lucide-react';
import {
  OSM_POLYGON_MAX_VERTICES,
  OSM_PRESET_LOCATIONS,
  generateOsmWorld,
  getOsmAreaGeometry,
  searchOsmPlaces,
  validateOsmPolygon,
  type OsmGenerationStats,
  type OsmLatLon,
  type OsmMapConfig,
  type OsmMapSource,
  type OsmSearchResult,
} from '../osmMapGenerator';
import {
  SUGGEST_DEBOUNCE_MS,
  SUGGEST_MIN_CHARS,
  forgetPlace,
  loadRecentPlaces,
  matchRecentPlaces,
  rememberPlace,
  suggestOsmPlaces,
  type OsmRecentPlace,
} from '../osmSearch';
import { useTopmostEscape } from './gameUi';
import type { WeatherType } from '../types';

const TILE_SIZE = 256;
const MIN_ZOOM = 3;
const MAX_ZOOM = 18;
const TILE_CACHE_LIMIT = 180;

function lonToWorldX(lon: number, zoom: number): number {
  return ((lon + 180) / 360) * TILE_SIZE * Math.pow(2, zoom);
}

function latToWorldY(lat: number, zoom: number): number {
  const clamped = Math.max(-85.0511, Math.min(85.0511, lat));
  const rad = (clamped * Math.PI) / 180;
  return (
    ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) *
    TILE_SIZE *
    Math.pow(2, zoom)
  );
}

function worldXToLon(wx: number, zoom: number): number {
  return (wx / (TILE_SIZE * Math.pow(2, zoom))) * 360 - 180;
}

function worldYToLat(wy: number, zoom: number): number {
  const n = Math.PI - (2 * Math.PI * wy) / (TILE_SIZE * Math.pow(2, zoom));
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
}

/** Four corners of a square of the given half-size around a point: the starting shape of a custom outline. */
function squareOutline(lat: number, lon: number, radiusM: number): OsmLatLon[] {
  const dLat = radiusM / 111320;
  const dLon = radiusM / (111320 * Math.max(0.15, Math.cos((lat * Math.PI) / 180)));
  return [
    { lat: lat + dLat, lon: lon - dLon },
    { lat: lat + dLat, lon: lon + dLon },
    { lat: lat - dLat, lon: lon + dLon },
    { lat: lat - dLat, lon: lon - dLon },
  ];
}

function distKm(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const dy = (aLat - bLat) * 111.32;
  const dx = (aLon - bLon) * 111.32 * Math.max(0.15, Math.cos((aLat * Math.PI) / 180));
  return Math.hypot(dx, dy);
}

const VERTEX_HIT_PX = 13;

function fmtCoords(lat: number, lon: number): string {
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lon >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(4)}° ${ns}, ${Math.abs(lon).toFixed(4)}° ${ew}`;
}

function fmtHour(h: number): string {
  const hh = Math.floor(h);
  const mm = Math.round((h - hh) * 60);
  return String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0');
}

export interface OsmLocationPickerProps {
  mode: 'career' | 'freeroam';
  newTime: number;
  setNewTime: (v: number) => void;
  newWeather: WeatherType;
  setNewWeather: (v: WeatherType) => void;
  onGenerated: (payload: {
    config: OsmMapConfig;
    stats: OsmGenerationStats;
    saveName: string;
    spawnId: string;
  }) => void;
}

const RADIUS_OPTIONS = [
  { v: 400, label: '400 м' },
  { v: 600, label: '600 м' },
  { v: 800, label: '800 м' },
  { v: 1000, label: '1 км' },
];

const SOURCE_OPTIONS: { v: OsmMapSource; label: string }[] = [
  { v: 'hybrid', label: 'OSM + Overture' },
  { v: 'overture', label: 'Overture' },
  { v: 'osm', label: 'OSM' },
];

/** Монтируется только при открытом списке: Esc сначала закрывает список, а не весь экран. */
const EscCloser: React.FC<{ onEscape: () => void }> = ({ onEscape }) => {
  useTopmostEscape(onEscape);
  return null;
};

export const OsmLocationPicker: React.FC<OsmLocationPickerProps> = ({
  mode,
  newTime,
  setNewTime,
  newWeather,
  setNewWeather,
  onGenerated,
}) => {
  const initialPreset = OSM_PRESET_LOCATIONS[0];
  const [viewLat, setViewLat] = useState(initialPreset.lat);
  const [viewLon, setViewLon] = useState(initialPreset.lon);
  const [zoom, setZoom] = useState(15);

  const [pinLat, setPinLat] = useState(initialPreset.lat);
  const [pinLon, setPinLon] = useState(initialPreset.lon);
  const [pinLabel, setPinLabel] = useState(initialPreset.label);

  const [mapSource, setMapSource] = useState<OsmMapSource>('hybrid');
  const [radiusM, setRadiusM] = useState<number>(600);
  const [areaMode, setAreaMode] = useState<'square' | 'polygon'>('square');
  const [polyPts, setPolyPts] = useState<OsmLatLon[]>([]);
  const labelAnchorRef = useRef<{ label: string; lat: number; lon: number } | null>({
    label: initialPreset.label,
    lat: initialPreset.lat,
    lon: initialPreset.lon,
  });
  const [includeBuildings, setIncludeBuildings] = useState(true);
  const [includeFootways, setIncludeFootways] = useState(true);
  const [includeProps, setIncludeProps] = useState(true);
  const [enableTraffic, setEnableTraffic] = useState(mode === 'career');
  const [saveName, setSaveName] = useState(`Карта: ${initialPreset.label}`);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<OsmSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [showResults, setShowResults] = useState(false);
  const [recent, setRecent] = useState<OsmRecentPlace[]>(loadRecentPlaces);
  const [activeIdx, setActiveIdx] = useState(-1);
  const suggestTimerRef = useRef<number | undefined>(undefined);
  const searchAbortRef = useRef<AbortController | null>(null);
  const viewRef = useRef<OsmLatLon>({ lat: viewLat, lon: viewLon });
  viewRef.current = { lat: viewLat, lon: viewLon };

  const [generating, setGenerating] = useState(false);
  const [genProgressText, setGenProgressText] = useState('');
  const [genProgressPct, setGenProgressPct] = useState(0);
  const [genError, setGenError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const tileCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const redrawRef = useRef<() => void>(() => {});
  const dragStateRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    startWorldX: number;
    startWorldY: number;
    moved: boolean;
    vertexIndex: number;
  } | null>(null);

  const polyGeo = useMemo(
    () => (areaMode === 'polygon' && polyPts.length >= 3 ? getOsmAreaGeometry({ lat: 0, lon: 0, radiusM: 0, polygon: polyPts }) : null),
    [areaMode, polyPts]
  );
  const polyError = areaMode === 'polygon' ? validateOsmPolygon(polyPts) : null;

  const stopKeyBubble = (e: React.KeyboardEvent) => {
    if (e.key !== 'Escape') {
      e.stopPropagation();
      e.nativeEvent.stopPropagation();
    }
  };

  // Sync canvas internal backing size to wrapper logical size
  const drawMap = useCallback(() => {
    const canvas = canvasRef.current;
    const box = boxRef.current;
    if (!canvas || !box) return;

    const w = Math.max(200, Math.round(box.clientWidth));
    const h = Math.max(180, Math.round(box.clientHeight));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const targetW = Math.round(w * dpr);
    const targetH = Math.round(h * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);

    // Obsidian base background while tiles load
    ctx.fillStyle = '#121316';
    ctx.fillRect(0, 0, w, h);

    const centerWX = lonToWorldX(viewLon, zoom);
    const centerWY = latToWorldY(viewLat, zoom);
    const topLeftWX = centerWX - w / 2;
    const topLeftWY = centerWY - h / 2;

    const maxTileIdx = Math.pow(2, zoom);
    const minTX = Math.floor(topLeftWX / TILE_SIZE);
    const maxTX = Math.floor((topLeftWX + w) / TILE_SIZE);
    const minTY = Math.max(0, Math.floor(topLeftWY / TILE_SIZE));
    const maxTY = Math.min(maxTileIdx - 1, Math.floor((topLeftWY + h) / TILE_SIZE));

    const cache = tileCacheRef.current;

    ctx.save();
    ctx.filter = 'brightness(0.74) saturate(0.72) contrast(1.1)';
    for (let ty = minTY; ty <= maxTY; ty++) {
      for (let tx = minTX; tx <= maxTX; tx++) {
        const wrappedX = ((tx % maxTileIdx) + maxTileIdx) % maxTileIdx;
        const key = `${zoom}/${wrappedX}/${ty}`;
        let img = cache.get(key);
        if (!img) {
          img = new Image();
          img.crossOrigin = 'anonymous';
          img.decoding = 'async';
          img.onload = () => redrawRef.current();
          img.onerror = () => {
            // Keep failed placeholder in cache briefly to avoid tight retry loops
          };
          img.src = `https://tile.openstreetmap.org/${zoom}/${wrappedX}/${ty}.png`;
          if (cache.size >= TILE_CACHE_LIMIT) {
            const firstKey = cache.keys().next().value;
            if (firstKey !== undefined) cache.delete(firstKey);
          }
          cache.set(key, img);
        }

        const dx = Math.round(tx * TILE_SIZE - topLeftWX);
        const dy = Math.round(ty * TILE_SIZE - topLeftWY);
        if (img.complete && img.naturalWidth > 0) {
          ctx.drawImage(img, dx, dy, TILE_SIZE, TILE_SIZE);
        } else {
          ctx.fillStyle = '#18191e';
          ctx.fillRect(dx, dy, TILE_SIZE, TILE_SIZE);
          ctx.strokeStyle = 'rgba(255,255,255,0.035)';
          ctx.lineWidth = 1;
          ctx.strokeRect(dx + 0.5, dy + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
        }
      }
    }
    ctx.restore();

    // Subtle dark vignette to seat the map in the obsidian UI
    const vig = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.max(w, h) * 0.72);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(9,9,11,0.42)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);

    // Draw selected generation area (accurate Web Mercator ground resolution)
    const pinWX = lonToWorldX(pinLon, zoom);
    const pinWY = latToWorldY(pinLat, zoom);
    const px = pinWX - topLeftWX;
    const py = pinWY - topLeftWY;

    const metersPerPx =
      (156543.03392 * Math.max(0.15, Math.cos((pinLat * Math.PI) / 180))) /
      Math.pow(2, zoom);
    const halfBoxPx = radiusM / metersPerPx;

    if (areaMode === 'polygon') {
      const sp = polyPts.map((v) => ({
        x: lonToWorldX(v.lon, zoom) - topLeftWX,
        y: latToWorldY(v.lat, zoom) - topLeftWY,
      }));
      if (sp.length >= 2) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(sp[0].x, sp[0].y);
        for (let i = 1; i < sp.length; i++) ctx.lineTo(sp[i].x, sp[i].y);
        if (sp.length >= 3) ctx.closePath();
        if (sp.length >= 3) {
          ctx.fillStyle = polyError ? 'rgba(220, 38, 38, 0.14)' : 'rgba(201, 146, 43, 0.16)';
          ctx.fill();
        }
        ctx.lineWidth = 2;
        ctx.strokeStyle = polyError ? 'rgba(248, 113, 113, 0.95)' : 'rgba(224, 171, 69, 0.95)';
        ctx.setLineDash(sp.length >= 3 ? [] : [7, 5]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
      sp.forEach((pt, i) => {
        ctx.save();
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, i === 0 ? 7 : 6, 0, Math.PI * 2);
        ctx.fillStyle = i === 0 ? '#f0c264' : '#e0ab45';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#14110a';
        ctx.stroke();
        ctx.restore();
      });
      if (polyGeo && sp.length >= 3) {
        const cx = sp.reduce((a, b) => a + b.x, 0) / sp.length;
        const cy = sp.reduce((a, b) => a + b.y, 0) / sp.length;
        const tag = `${(polyGeo.widthM / 1000).toFixed(2)} × ${(polyGeo.heightM / 1000).toFixed(2)} км · ${(polyGeo.areaM2 / 1e6).toFixed(2)} км²`;
        ctx.save();
        ctx.font = '600 11px Barlow, system-ui, sans-serif';
        const tw = ctx.measureText(tag).width + 14;
        ctx.fillStyle = 'rgba(14, 14, 16, 0.88)';
        ctx.fillRect(cx - tw / 2, cy - 9, tw, 18);
        ctx.strokeStyle = 'rgba(224, 171, 69, 0.7)';
        ctx.lineWidth = 1;
        ctx.strokeRect(cx - tw / 2, cy - 9, tw, 18);
        ctx.fillStyle = '#f0c264';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(tag, cx, cy + 0.5);
        ctx.restore();
      }
      ctx.restore();
      return;
    }

    if (halfBoxPx >= 4) {
      ctx.save();
      ctx.fillStyle = 'rgba(201, 146, 43, 0.14)';
      ctx.strokeStyle = 'rgba(224, 171, 69, 0.92)';
      ctx.lineWidth = 2;
      ctx.fillRect(px - halfBoxPx, py - halfBoxPx, halfBoxPx * 2, halfBoxPx * 2);
      ctx.setLineDash([7, 5]);
      ctx.strokeRect(px - halfBoxPx, py - halfBoxPx, halfBoxPx * 2, halfBoxPx * 2);
      ctx.setLineDash([]);

      // Inner crosshair guides
      ctx.strokeStyle = 'rgba(224, 171, 69, 0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(px - Math.min(18, halfBoxPx), py);
      ctx.lineTo(px + Math.min(18, halfBoxPx), py);
      ctx.moveTo(px, py - Math.min(18, halfBoxPx));
      ctx.lineTo(px, py + Math.min(18, halfBoxPx));
      ctx.stroke();

      // Dimension pill label above square
      if (halfBoxPx >= 26) {
        const sizeKm = ((radiusM * 2) / 1000).toFixed(1);
        const tag = `${sizeKm} × ${sizeKm} км`;
        ctx.font = '600 11px Barlow, system-ui, sans-serif';
        const tw = ctx.measureText(tag).width + 14;
        const lx = px - tw / 2;
        const ly = py - halfBoxPx - 22;
        if (ly > 8) {
          ctx.fillStyle = 'rgba(14, 14, 16, 0.88)';
          ctx.fillRect(lx, ly, tw, 18);
          ctx.strokeStyle = 'rgba(224, 171, 69, 0.7)';
          ctx.lineWidth = 1;
          ctx.strokeRect(lx, ly, tw, 18);
          ctx.fillStyle = '#f0c264';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(tag, px, ly + 9.5);
        }
      }
      ctx.restore();
    }

    // Center amber spawn pin
    ctx.save();
    ctx.beginPath();
    ctx.arc(px, py, 10, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(224, 171, 69, 0.28)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(px, py, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = '#e0ab45';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#14110a';
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }, [viewLat, viewLon, zoom, pinLat, pinLon, radiusM, areaMode, polyPts, polyGeo, polyError]);

  redrawRef.current = drawMap;

  useEffect(() => {
    drawMap();
  }, [drawMap]);

  useEffect(() => {
    const box = boxRef.current;
    if (!box || !window.ResizeObserver) return;
    const ro = new ResizeObserver(() => redrawRef.current());
    ro.observe(box);
    return () => ro.disconnect();
  }, []);

  const toLogicalPoint = (clientX: number, clientY: number) => {
    const box = boxRef.current;
    if (!box) return null;
    const rect = box.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const logicalW = box.clientWidth;
    const logicalH = box.clientHeight;
    return {
      x: ((clientX - rect.left) / rect.width) * logicalW,
      y: ((clientY - rect.top) / rect.height) * logicalH,
      w: logicalW,
      h: logicalH,
    };
  };

  const screenToLatLon = (x: number, y: number, w: number, h: number): OsmLatLon => {
    const wx = lonToWorldX(viewLon, zoom) - w / 2 + x;
    const wy = latToWorldY(viewLat, zoom) - h / 2 + y;
    return {
      lat: Math.max(-82, Math.min(82, worldYToLat(wy, zoom))),
      lon: ((worldXToLon(wx, zoom) + 540) % 360) - 180,
    };
  };

  /** Index of the outline vertex under the cursor, or -1. */
  const hitVertex = (x: number, y: number, w: number, h: number): number => {
    const left = lonToWorldX(viewLon, zoom) - w / 2;
    const top = latToWorldY(viewLat, zoom) - h / 2;
    let best = -1;
    let bestD = VERTEX_HIT_PX;
    polyPts.forEach((v, i) => {
      const d = Math.hypot(lonToWorldX(v.lon, zoom) - left - x, latToWorldY(v.lat, zoom) - top - y);
      if (d <= bestD) {
        bestD = d;
        best = i;
      }
    });
    return best;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const p = toLogicalPoint(e.clientX, e.clientY);
    if (!p) return;
    setShowResults(false);
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: p.x,
      startY: p.y,
      startWorldX: lonToWorldX(viewLon, zoom),
      startWorldY: latToWorldY(viewLat, zoom),
      moved: false,
      vertexIndex: areaMode === 'polygon' ? hitVertex(p.x, p.y, p.w, p.h) : -1,
    };
    setIsDragging(dragStateRef.current.vertexIndex < 0);
  };

  const handleContextMenu = (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    if (areaMode !== 'polygon') return;
    const p = toLogicalPoint(e.clientX, e.clientY);
    if (!p) return;
    const idx = hitVertex(p.x, p.y, p.w, p.h);
    if (idx >= 0) setPolyPts((pts) => pts.filter((_, i) => i !== idx));
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = dragStateRef.current;
    if (!st || !st.active || st.pointerId !== e.pointerId) return;
    const p = toLogicalPoint(e.clientX, e.clientY);
    if (!p) return;
    const dx = p.x - st.startX;
    const dy = p.y - st.startY;
    if (!st.moved && Math.hypot(dx, dy) > 5) {
      st.moved = true;
    }
    if (st.moved && st.vertexIndex >= 0) {
      const next = screenToLatLon(p.x, p.y, p.w, p.h);
      setPolyPts((pts) => pts.map((v, i) => (i === st.vertexIndex ? next : v)));
      setGenError(null);
    } else if (st.moved) {
      const nextWX = st.startWorldX - dx;
      const nextWY = st.startWorldY - dy;
      const nextLon = ((worldXToLon(nextWX, zoom) + 540) % 360) - 180;
      const nextLat = Math.max(-82, Math.min(82, worldYToLat(nextWY, zoom)));
      setViewLat(nextLat);
      setViewLon(nextLon);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = dragStateRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    dragStateRef.current = null;
    setIsDragging(false);

    if (!st.moved && areaMode === 'polygon') {
      if (st.vertexIndex >= 0) return; // a plain click on a vertex does nothing
      const p = toLogicalPoint(e.clientX, e.clientY);
      if (!p) return;
      if (polyPts.length >= OSM_POLYGON_MAX_VERTICES) {
        setGenError(`Максимум ${OSM_POLYGON_MAX_VERTICES} точек в контуре.`);
        return;
      }
      setPolyPts((pts) => [...pts, screenToLatLon(p.x, p.y, p.w, p.h)]);
      setGenError(null);
      setShowResults(false);
      return;
    }
    if (!st.moved) {
      const p = toLogicalPoint(e.clientX, e.clientY);
      if (!p) return;
      const centerWX = lonToWorldX(viewLon, zoom);
      const centerWY = latToWorldY(viewLat, zoom);
      const clickWX = centerWX - p.w / 2 + p.x;
      const clickWY = centerWY - p.h / 2 + p.y;
      const lat = Math.max(-82, Math.min(82, worldYToLat(clickWY, zoom)));
      const lon = ((worldXToLon(clickWX, zoom) + 540) % 360) - 180;
      setPinLat(lat);
      setPinLon(lon);
      setPinLabel(`Точка ${lat.toFixed(3)}, ${lon.toFixed(3)}`);
      setSaveName(`OSM: ${lat.toFixed(3)}, ${lon.toFixed(3)}`);
      setGenError(null);
      setShowResults(false);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const delta = e.deltaY < 0 ? 1 : -1;
    setZoom((prev) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, prev + delta)));
  };

  const applyPreset = (preset: (typeof OSM_PRESET_LOCATIONS)[number]) => {
    cancelSearch();
    setViewLat(preset.lat);
    setViewLon(preset.lon);
    setPinLat(preset.lat);
    setPinLon(preset.lon);
    setPinLabel(preset.label);
    setRadiusM(preset.radiusM);
    if (areaMode === 'polygon') setPolyPts(squareOutline(preset.lat, preset.lon, preset.radiusM));
    labelAnchorRef.current = { label: preset.label, lat: preset.lat, lon: preset.lon };
    setZoom(15);
    setSaveName(`OSM: ${preset.label}`);
    setShowResults(false);
    setGenError(null);
  };

  /** Отменяет отложенную подсказку и идущий запрос: старый ответ не должен перетереть новый. */
  const cancelSearch = useCallback(() => {
    window.clearTimeout(suggestTimerRef.current);
    searchAbortRef.current?.abort();
    searchAbortRef.current = null;
    setSearching(false);
  }, []);

  const changeQuery = (value: string) => {
    cancelSearch();
    setSearchQuery(value);
    setSearchResults([]);
    setSearchError(null);
    setActiveIdx(-1);
    setShowResults(true);
    const q = value.trim();
    if (q.length < SUGGEST_MIN_CHARS) return;
    suggestTimerRef.current = window.setTimeout(async () => {
      const ctrl = new AbortController();
      searchAbortRef.current = ctrl;
      setSearching(true);
      const timeout = window.setTimeout(() => ctrl.abort(), 6000);
      try {
        const results = await suggestOsmPlaces(q, viewRef.current, ctrl.signal);
        if (searchAbortRef.current !== ctrl) return;
        setSearchResults(results);
        if (results.length === 0) setSearchError('Подсказок нет. Нажмите Enter для полного поиска.');
      } catch {
        if (searchAbortRef.current !== ctrl) return;
        setSearchError('Подсказки недоступны. Нажмите Enter для поиска.');
      } finally {
        window.clearTimeout(timeout);
        if (searchAbortRef.current === ctrl) setSearching(false);
      }
    }, SUGGEST_DEBOUNCE_MS);
  };

  useEffect(() => cancelSearch, [cancelSearch]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (q.length < 2) return;
    cancelSearch();
    const ctrl = new AbortController();
    searchAbortRef.current = ctrl;
    setSearching(true);
    setSearchError(null);
    setActiveIdx(-1);
    setShowResults(true);
    try {
      const results = await searchOsmPlaces(q);
      if (searchAbortRef.current !== ctrl) return;
      setSearchResults(results);
      if (results.length === 0) {
        setSearchError('Ничего не найдено. Попробуйте другой город или улицу.');
      }
    } catch (err) {
      if (searchAbortRef.current !== ctrl) return;
      setSearchError((err instanceof Error && err.message) || 'Не удалось выполнить поиск.');
      setSearchResults([]);
    } finally {
      if (searchAbortRef.current === ctrl) setSearching(false);
    }
  };

  const goToPlace = (res: OsmRecentPlace) => {
    cancelSearch();
    setViewLat(res.lat);
    setViewLon(res.lon);
    setPinLat(res.lat);
    setPinLon(res.lon);
    const label = res.name || res.displayName.split(',')[0] || 'Локация';
    labelAnchorRef.current = { label, lat: res.lat, lon: res.lon };
    setPinLabel(label);
    setSaveName(`OSM: ${label}`);
    if (res.polygon) {
      setAreaMode('polygon');
      setPolyPts(res.polygon);
    } else {
      if (res.radiusM) {
        setAreaMode('square');
        setRadiusM(res.radiusM);
      }
      if (areaMode === 'polygon' && !res.radiusM) setPolyPts(squareOutline(res.lat, res.lon, radiusM));
    }
    setZoom(15);
    setShowResults(false);
    setGenError(null);
    setRecent(rememberPlace(res));
  };

  const recentShown = matchRecentPlaces(recent, searchQuery).slice(0, searchQuery.trim() ? 3 : 10);
  const rows: { place: OsmRecentPlace; isRecent: boolean }[] = [
    ...recentShown.map((place) => ({ place, isRecent: true })),
    ...searchResults.map((place) => ({ place, isRecent: false })),
  ];
  const listOpen = showResults && (rows.length > 0 || Boolean(searchError));

  const handleSearchKey = (e: React.KeyboardEvent) => {
    stopKeyBubble(e);
    if (!listOpen || rows.length === 0) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActiveIdx((i) => (i < 0 ? (step > 0 ? 0 : rows.length - 1) : (i + step + rows.length) % rows.length));
    } else if (e.key === 'Enter' && rows[activeIdx]) {
      e.preventDefault();
      goToPlace(rows[activeIdx].place);
    }
  };

  const switchAreaMode = (mode2: 'square' | 'polygon') => {
    if (mode2 === areaMode) return;
    setGenError(null);
    if (mode2 === 'polygon' && polyPts.length === 0) {
      setPolyPts(squareOutline(pinLat, pinLon, radiusM));
    }
    setAreaMode(mode2);
  };

  const handleGenerate = async () => {
    if (generating) return;
    setGenerating(true);
    setGenError(null);
    setGenProgressText('Подготовка запроса...');
    setGenProgressPct(6);

    let cfgLat = pinLat;
    let cfgLon = pinLon;
    let cfgRadius = radiusM;
    let cfgLabel = pinLabel;
    let cfgPolygon: OsmLatLon[] | undefined;
    if (areaMode === 'polygon') {
      const err = validateOsmPolygon(polyPts);
      if (err || !polyGeo) {
        setGenError(err || 'Нарисуйте область: минимум 3 точки.');
        setGenerating(false);
        return;
      }
      cfgLat = polyGeo.centerLat;
      cfgLon = polyGeo.centerLon;
      cfgRadius = polyGeo.radiusM;
      cfgPolygon = polyPts.map((v) => ({ lat: Number(v.lat.toFixed(6)), lon: Number(v.lon.toFixed(6)) }));
      const anchor = labelAnchorRef.current;
      cfgLabel =
        anchor && distKm(anchor.lat, anchor.lon, cfgLat, cfgLon) < Math.max(30, (cfgRadius / 1000) * 1.5)
          ? anchor.label
          : `Область ${cfgLat.toFixed(3)}, ${cfgLon.toFixed(3)}`;
    }

    const cfg: OsmMapConfig = {
      lat: cfgLat,
      lon: cfgLon,
      radiusM: cfgRadius,
      polygon: cfgPolygon,
      label: cfgLabel,
      source: mapSource,
      includeBuildings,
      includeFootways,
      includeProps,
      enableTraffic: mode === 'career' ? enableTraffic : false,
    };

    try {
      const result = await generateOsmWorld(cfg, (text, pct) => {
        setGenProgressText(text);
        setGenProgressPct(pct);
      });
      const spawnId = result.world.spawnPoints?.[0]?.id || 'osm_center';
      setRecent(
        rememberPlace({
          lat: cfg.lat,
          lon: cfg.lon,
          name: cfg.label,
          displayName: cfg.label,
          type: '',
          radiusM: cfg.polygon ? undefined : cfg.radiusM,
          polygon: cfg.polygon,
        })
      );
      onGenerated({
        config: cfg,
        stats: result.stats,
        saveName: saveName.trim() || `Карта: ${cfgLabel}`,
        spawnId,
      });
    } catch (err: any) {
      setGenError(err?.message || 'Ошибка генерации карты из открытых данных.');
    } finally {
      setGenerating(false);
    }
  };

  const worldSizeText = polyGeo
    ? `${(polyGeo.widthM / 1000).toFixed(2)} × ${(polyGeo.heightM / 1000).toFixed(2)} км`
    : areaMode === 'polygon'
      ? '—'
      : `${((radiusM * 2) / 1000).toFixed(1)} × ${((radiusM * 2) / 1000).toFixed(1)} км`;

  return (
    <>
      <div className="a osm-main st d1">
        {/* Search bar */}
        <div className="osm-search-wrap">
          <form className="osm-search-bar" onSubmit={handleSearch}>
            <Search size={17} color="#a29e93" style={{ flex: 'none' }} />
            <input
              className="osm-search-inp"
              placeholder="Поиск города, улицы или района..."
              value={searchQuery}
              onChange={(e) => changeQuery(e.target.value)}
              onKeyDown={handleSearchKey}
              onFocus={() => setShowResults(true)}
            />
            {searchQuery && (
              <button
                type="button"
                className="osm-icon-btn"
                aria-label="Очистить поиск"
                onClick={() => changeQuery('')}
              >
                <X size={15} />
              </button>
            )}
            <button type="submit" className="osm-search-btn" disabled={searching || searchQuery.trim().length < 2}>
              {searching ? 'Поиск...' : 'Найти'}
            </button>
          </form>

          {listOpen && (
            <div className="osm-results scroll">
              <EscCloser onEscape={() => setShowResults(false)} />
              {rows.map(({ place, isRecent }, idx) => (
                <div
                  key={`${isRecent ? 'r' : 's'}_${place.lat}_${place.lon}_${idx}`}
                  className={'osm-res-row' + (idx === activeIdx ? ' on' : '')}
                  ref={idx === activeIdx ? (el) => el?.scrollIntoView({ block: 'nearest' }) : undefined}
                >
                  <button type="button" className="osm-res-item" onClick={() => goToPlace(place)}>
                    {isRecent ? (
                      <History size={15} color="#a29e93" style={{ flex: 'none', marginTop: 2 }} />
                    ) : (
                      <MapPin size={15} color="#e0ab45" style={{ flex: 'none', marginTop: 2 }} />
                    )}
                    <div style={{ minWidth: 0, flex: 1, textAlign: 'left' }}>
                      <div className="osm-res-title">{place.name}</div>
                      <div className="osm-res-sub">{place.displayName}</div>
                    </div>
                  </button>
                  {isRecent && (
                    <button
                      type="button"
                      className="osm-icon-btn"
                      aria-label="Убрать из недавних"
                      onClick={() => setRecent(forgetPlace(place))}
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
              ))}
              {searchError && searchResults.length === 0 && (
                <div className="mut" style={{ padding: '10px 12px', fontSize: 13 }}>{searchError}</div>
              )}
            </div>
          )}
        </div>

        {/* Presets strip */}
        <div className="osm-presets">
          {OSM_PRESET_LOCATIONS.map((preset) => {
            const active =
              Math.abs(pinLat - preset.lat) < 0.0002 && Math.abs(pinLon - preset.lon) < 0.0002;
            return (
              <button
                key={preset.id}
                type="button"
                className={'osm-preset' + (active ? ' on' : '')}
                onClick={() => applyPreset(preset)}
              >
                <Compass size={12} />
                {preset.label}
              </button>
            );
          })}
        </div>

        {/* Interactive OSM Tile Map */}
        <div className={'osm-map-box' + (isDragging ? ' dragging' : '')} ref={boxRef}>
          <canvas
            ref={canvasRef}
            className="osm-canvas"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onWheel={handleWheel}
            onContextMenu={handleContextMenu}
          />
          <div className="osm-map-hud-tl">
            <MapPin size={14} color="#e0ab45" />
            <span>{polyGeo ? fmtCoords(polyGeo.centerLat, polyGeo.centerLon) : fmtCoords(pinLat, pinLon)}</span>
            <span className="mut">· Z{zoom}</span>
          </div>
          <div className="osm-map-controls">
            <button
              type="button"
              className="osm-zoom-btn"
              aria-label="Приблизить"
              onClick={() => setZoom((z) => Math.min(MAX_ZOOM, z + 1))}
            >
              <Plus size={17} />
            </button>
            <button
              type="button"
              className="osm-zoom-btn"
              aria-label="Отдалить"
              onClick={() => setZoom((z) => Math.max(MIN_ZOOM, z - 1))}
            >
              <Minus size={17} />
            </button>
            <button
              type="button"
              className="osm-zoom-btn"
              aria-label="К выбранной точке"
              onClick={() => {
                setViewLat(polyGeo ? polyGeo.centerLat : pinLat);
                setViewLon(polyGeo ? polyGeo.centerLon : pinLon);
                setZoom(15);
              }}
            >
              <Crosshair size={16} />
            </button>
          </div>
          <div className="osm-map-tip">
            {areaMode === 'polygon'
              ? 'Клик — добавить точку контура · тяните точку, чтобы сдвинуть · правый клик — удалить точку'
              : 'Клик — поставить точку спавна · перетаскивание — сдвиг карты'}
          </div>
          <div className="osm-attrib">© OpenStreetMap · Overture Maps</div>
        </div>
      </div>

      {/* Right Control Panel */}
      <div className="panel a st d3 osm-side">
        <div className="osm-loc-head">
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="cn mut" style={{ fontSize: 11.5 }}>Выбранная область</div>
            <div className="cn osm-loc-name">{pinLabel}</div>
            <div className="osm-coords">{fmtCoords(pinLat, pinLon)}</div>
          </div>
          <span className="osm-beta">BETA</span>
        </div>

        <div className="osm-stat-line">
          <span>Размер сектора</span>
          <strong>{worldSizeText}</strong>
        </div>

        <div>
          <div className="lbl">Источник данных</div>
          <div className="seg">
            {SOURCE_OPTIONS.map((o) => (
              <span
                key={o.v}
                role="button"
                tabIndex={0}
                className={mapSource === o.v ? 'on' : ''}
                onClick={() => setMapSource(o.v)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setMapSource(o.v);
                  }
                }}
              >
                {o.label}
              </span>
            ))}
          </div>
        </div>

        <div>
          <div className="lbl">Форма области</div>
          <div className="seg">
            <span
              role="button"
              tabIndex={0}
              className={areaMode === 'square' ? 'on' : ''}
              onClick={() => switchAreaMode('square')}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  switchAreaMode('square');
                }
              }}
            >
              <Square size={12} style={{ marginRight: 5, verticalAlign: -1 }} />Квадрат
            </span>
            <span
              role="button"
              tabIndex={0}
              className={areaMode === 'polygon' ? 'on' : ''}
              onClick={() => switchAreaMode('polygon')}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  switchAreaMode('polygon');
                }
              }}
            >
              <Hexagon size={12} style={{ marginRight: 5, verticalAlign: -1 }} />Свой контур
            </span>
          </div>
        </div>

        {areaMode === 'square' ? (
          <div>
            <div className="lbl">Радиус генерации</div>
            <div className="seg">
              {RADIUS_OPTIONS.map((o) => (
                <span
                  key={o.v}
                  role="button"
                  tabIndex={0}
                  className={radiusM === o.v ? 'on' : ''}
                  onClick={() => setRadiusM(o.v)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setRadiusM(o.v);
                    }
                  }}
                >
                  {o.label}
                </span>
              ))}
            </div>
          </div>
        ) : (
          <div>
            <div className="lbl">Контур области</div>
            <div className="osm-stat-line">
              <span>Точек: {polyPts.length}/{OSM_POLYGON_MAX_VERTICES}</span>
              <strong>{polyGeo ? `${(polyGeo.areaM2 / 1e6).toFixed(2)} км²` : '—'}</strong>
            </div>
            <div className="osm-poly-actions">
              <button
                type="button"
                className="osm-tgl-item"
                disabled={polyPts.length === 0}
                onClick={() => setPolyPts((pts) => pts.slice(0, -1))}
              >
                <span className="osm-tgl-lbl"><Undo2 size={13} />Отменить точку</span>
              </button>
              <button
                type="button"
                className="osm-tgl-item"
                disabled={polyPts.length === 0}
                onClick={() => setPolyPts([])}
              >
                <span className="osm-tgl-lbl"><Trash2 size={13} />Очистить</span>
              </button>
            </div>
            {polyError && polyPts.length > 0 && <div className="osm-poly-hint err">{polyError}</div>}
            {polyPts.length === 0 && <div className="osm-poly-hint">Ставьте точки на карте по границе нужной области.</div>}
          </div>
        )}

        <div>
          <div className="lbl">Объекты из открытых карт</div>
          <div className="osm-toggles">
            <button
              type="button"
              className={'osm-tgl-item' + (includeBuildings ? ' on' : '')}
              onClick={() => setIncludeBuildings((v) => !v)}
            >
              <span className="osm-tgl-lbl"><Building2 size={13} />Дома</span>
              <span className="osm-tgl-dot" />
            </button>
            <button
              type="button"
              className={'osm-tgl-item' + (includeFootways ? ' on' : '')}
              onClick={() => setIncludeFootways((v) => !v)}
            >
              <span className="osm-tgl-lbl"><Footprints size={13} />Дорожки</span>
              <span className="osm-tgl-dot" />
            </button>
            <button
              type="button"
              className={'osm-tgl-item' + (includeProps ? ' on' : '')}
              onClick={() => setIncludeProps((v) => !v)}
            >
              <span className="osm-tgl-lbl"><Trees size={13} />Пропы и лес</span>
              <span className="osm-tgl-dot" />
            </button>
            <button
              type="button"
              className={'osm-tgl-item' + (mode === 'career' && enableTraffic ? ' on' : '')}
              disabled={mode !== 'career'}
              onClick={() => setEnableTraffic((v) => !v)}
            >
              <span className="osm-tgl-lbl"><Car size={13} />Трафик ИИ</span>
              <span className="osm-tgl-dot" />
            </button>
          </div>
        </div>

        {mode === 'career' && (
          <div>
            <div className="lbl">Название сохранения</div>
            <input
              className="inp"
              value={saveName}
              onChange={(e) => setSaveName(e.target.value)}
              onKeyDown={stopKeyBubble}
            />
          </div>
        )}

        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="lbl" style={{ marginBottom: 4 }}>Время суток</span>
            <span style={{ fontSize: 12.5, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{fmtHour(newTime)}</span>
          </div>
          <input
            type="range"
            min={0}
            max={23.5}
            step={0.5}
            value={newTime}
            onChange={(e) => setNewTime(Number(e.target.value))}
            style={{ width: '100%', accentColor: '#c9922b', cursor: 'pointer' }}
          />
        </div>

        <div>
          <div className="lbl">Погода</div>
          <div className="seg">
            {([
              { v: 'clear', label: 'Ясно' },
              { v: 'overcast', label: 'Облачно' },
              { v: 'rain', label: 'Дождь' },
              { v: 'fog', label: 'Туман' },
            ] as { v: WeatherType; label: string }[]).map((o) => (
              <span
                key={o.v}
                role="button"
                tabIndex={0}
                className={newWeather === o.v ? 'on' : ''}
                onClick={() => setNewWeather(o.v)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setNewWeather(o.v);
                  }
                }}
              >
                {o.label}
              </span>
            ))}
          </div>
        </div>

        <div style={{ flex: 1, minHeight: 0 }} />

        {generating && (
          <div className="osm-status osm-status-info">
            <Loader2 size={15} className="osm-spin" style={{ flex: 'none' }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{genProgressText}</div>
              <div className="bar" style={{ marginTop: 5 }}>
                <i style={{ width: `${Math.max(8, genProgressPct)}%` }} />
              </div>
            </div>
          </div>
        )}

        {genError && !generating && (
          <div className="osm-status osm-status-err">{genError}</div>
        )}

        <button
          type="button"
          className="btn btn-p"
          style={{ width: '100%', height: 48, fontSize: 16 }}
          disabled={generating || (areaMode === 'polygon' && Boolean(polyError))}
          onClick={handleGenerate}
        >
          {generating ? (
            <>
              <Loader2 size={16} className="osm-spin" />
              Генерация...
            </>
          ) : mode === 'career' ? (
            'Сгенерировать и начать'
          ) : (
            'Сгенерировать и выбрать авто'
          )}
        </button>
      </div>
    </>
  );
};
