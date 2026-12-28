/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { FrontAttachmentId, Player, GameWorld, RoofLightbarId, Vehicle, VehicleLiveryId, WeatherType } from '../types';
import {
  Lightbulb,
  Power,
  ShieldAlert,
  ChevronLeft,
  ChevronRight,
  CloudRain,
  X,
  Fan,
  Wind,
  AlertTriangle,
  Gauge,
  Link2,
  Droplet,
  Zap,
  Truck,
  Siren,
  Compass,
  Snowflake,
  RefreshCw,
  Wrench,
  MapPin,
  CloudSun,
  CloudDrizzle,
  CloudLightning,
  Cloud,
  TrafficCone,
  SlidersHorizontal,
  Sun,
  Sunrise,
  Sunset,
  Moon,
  Palette,
  Check,
  RotateCcw,
  Pause,
  CarFront,
  DoorOpen,
  Calendar,
  Sparkles,
  Leaf,
  type LucideIcon
} from 'lucide-react';
import { sound } from '../audio';
import { toggleTrailerHitch } from '../physics';
import { getLiquidNameRu, hasRoadTrainLights, getVehicleDiffCapabilities, cycleVehicleDiffLock, CAR_CONFIGS } from '../vehicleHelpers';
import { respawnStalledVehicles } from '../aiTraffic';
import {
  GameCalendarState,
  MONTH_NAMES_NOMINATIVE,
  advanceCalendar,
  createInitialCalendarState,
  formatGameDate,
  formatGameTime,
  getDaysInMonth,
  getRussianSeasonName,
  isLeapYear
} from '../calendarSystem';
import { getNewYearDecorState, getNewYearHudHint } from '../newYearSystem';
import { performanceConfig, savePerformanceConfig } from '../performanceConfig';
import { VEHICLE_CATALOG } from '../vehicleCatalog';
import {
  ENGINE_VARIANTS,
  TRANSMISSION_VARIANTS,
  TUNE_VARIANTS,
  TIRE_SETS,
  TURBO_KITS,
  getVehiclePowertrainCategory,
  isConfigurableTruckType,
  getCompatibleFramesForTruck,
  getDefaultFrameForTruck,
  getCompatibleBodiesForFrame,
  resolveVehicleTruckFrameAndBody,
  MOUNT_TYPE_LABELS_RU,
  type TransmissionDef
} from '../powertrainVariants';
import {
  isVehicleWalkable,
  getBusDoors,
  isVehicleDoorOpen,
  setVehicleDoorOpen,
  type VehicleDoorKey
} from '../busInteriorSystem';
import {
  ROOF_LIGHTBAR_OPTIONS,
  VEHICLE_LIVERY_OPTIONS,
  FRONT_ATTACHMENT_OPTIONS,
  isRoofLightbarSupported,
  isVehicleLiverySupported,
  isFrontAttachmentSupported,
  isRearAttachmentSupported,
  REAR_ATTACHMENT_OPTIONS,
  hasVehicleRoofLightbar,
  doesRoofLightbarPlaySirenAudio,
  getRoofLightbarSpec,
  getVehicleLiverySpec,
  getFrontAttachmentSpec,
  getRearAttachmentSpec
} from '../vehicleAppearanceModifiers';
import { VehiclePreviewCanvas } from './VehiclePreviewCanvas';
import { PerfCompare } from './PerfCompare';
import { ShadowHost, attachStageFit } from './ShadowHost';
import radialCss from './radialMenu.css?inline';

interface VehicleConfigSelection {
  color?: { name: string; hex: string; roofHex?: string };
  roofLightbarId?: RoofLightbarId;
  liveryId?: VehicleLiveryId;
  frontAttachmentId?: FrontAttachmentId;
  rearAttachmentId?: import('../types').RearAttachmentId;
  powertrain?: {
    engineId?: string;
    transmissionId?: string;
    tuneId?: string;
    tireSetId?: string;
    turboKitId?: string;
    frameId?: string;
    bodyId?: string;
  };
}

interface RadialMenuProps {
  isOpen: boolean;
  onClose: () => void;
  player: Player | null;
  world: GameWorld | null;
  calendar?: GameCalendarState;
  timeHour: number;
  weather: WeatherType;
  isTimeAutoCycling: boolean;
  isTrafficEnabled: boolean;
  canEditTraffic?: boolean;
  onSetTime: (hour: number) => void;
  onSetDate?: (year: number, month: number, day: number, nextWeather?: WeatherType, nextHour?: number) => void;
  onOpenCalendar?: () => void;
  onSetWeather: (w: WeatherType) => void;
  onToggleTimeAuto: () => void;
  onSetTrafficEnabled: (on: boolean) => void;
  onUpdateTrafficCounts?: (vehicles: number, pedestrians: number) => void;
  onApplyVehicleConfig: (cfg: VehicleConfigSelection) => void;
  onRepairAllVehicles: () => void;
  onOpenSpawnMenu: () => void;
  onToggleWipers: () => void;
  onToggleHeadlights: () => void;
  onSetHeadlightMode?: (mode: 'off' | 'position' | 'low' | 'high') => void;
  onToggleFrontFogLights?: () => void;
  onToggleRearFogLights?: () => void;
  onToggleSiren: () => void;
  onToggleTurnSignal: (signal: 'left' | 'right' | 'hazard') => void;
  onChangeHeaterMode: (mode: 'off' | 'low' | 'med' | 'high') => void;
  onToggleWindow?: () => void;
  onToggleEngine?: () => void;
  onToggleTrailerHitch?: () => void;
  onToggleRoadTrainLights?: () => void;
  onCycleDiffLock?: () => void;
  onToggleAC?: () => void;
  onToggleRecirc?: () => void;
}

type PanelId = 'board' | 'config' | 'world' | 'traffic' | null;

/* ------------------------------------------------------------------ */
/* Wheel geometry (identical to radial-menu-v4.html): 6 equal sectors  */
/* of 60 deg, a gap of constant width between them, viewBox 640        */
/* ------------------------------------------------------------------ */
const GAP = 7;
const RI = 118;
const RO = 262;
const RL = 190;

const pt = (r: number, a: number) => {
  const rad = (a * Math.PI) / 180;
  return `${(320 + r * Math.sin(rad)).toFixed(1)} ${(320 - r * Math.cos(rad)).toFixed(1)}`;
};
const dl = (r: number) => (Math.asin(GAP / 2 / r) * 180) / Math.PI;
const arc = (i: number, span: number) => {
  const c = i * span;
  const h = span / 2;
  const o = dl(RO);
  const n = dl(RI);
  const big = span > 180 ? 1 : 0; // единственный сектор (карьера) идёт по большой дуге
  return `M${pt(RO, c - h + o)}A${RO} ${RO} 0 ${big} 1 ${pt(RO, c + h - o)}L${pt(RI, c + h - n)}A${RI} ${RI} 0 ${big} 0 ${pt(RI, c - h + n)}Z`;
};
const push = (i: number, span: number): React.CSSProperties => {
  const a = (i * span * Math.PI) / 180;
  return { ['--x' as string]: (9 * Math.sin(a)).toFixed(1) + 'px', ['--y' as string]: (-9 * Math.cos(a)).toFixed(1) + 'px' };
};

const WEATHER: { id: WeatherType; label: string; Icon: LucideIcon }[] = [
  { id: 'clear', label: 'Ясно', Icon: Sun },
  { id: 'overcast', label: 'Пасмурно', Icon: CloudSun },
  { id: 'drizzle', label: 'Морось', Icon: CloudDrizzle },
  { id: 'rain', label: 'Дождь', Icon: CloudRain },
  { id: 'storm', label: 'Гроза', Icon: CloudLightning },
  { id: 'fog', label: 'Туман', Icon: Cloud },
  { id: 'snow', label: 'Снег', Icon: Snowflake },
  { id: 'blizzard', label: 'Метель', Icon: Wind }
];

const TIME_PRESETS: { label: string; hour: number; Icon: LucideIcon }[] = [
  { label: 'Рассвет', hour: 6, Icon: Sunrise },
  { label: 'День', hour: 12, Icon: Sun },
  { label: 'Закат', hour: 19, Icon: Sunset },
  { label: 'Ночь', hour: 0, Icon: Moon }
];

const MONTH_SHORT_RU = ['', 'Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн', 'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек'];

const DATE_PRESETS: { label: string; y: number; m: number; d: number; h?: number; w: WeatherType; Icon: LucideIcon }[] = [
  { label: 'Зима', y: 2026, m: 1, d: 15, w: 'snow', Icon: Snowflake },
  { label: 'Весна', y: 2026, m: 4, d: 25, w: 'clear', Icon: Leaf },
  { label: 'Лето', y: 2026, m: 7, d: 15, w: 'clear', Icon: Sun },
  { label: 'Осень', y: 2026, m: 10, d: 8, w: 'rain', Icon: CloudRain },
  { label: 'НГ', y: 2026, m: 12, d: 31, h: 23.5, w: 'snow', Icon: Sparkles }
];

const FUEL_LABEL: Record<string, string> = { ai92: 'АИ-92', ai95: 'АИ-95', ai98: 'АИ-98', ai100: 'АИ-100', diesel: 'ДТ' };

/* ------------------------------------------------------------------ */
/* Small UI atoms in the markup language of the mock-up                */
/* ------------------------------------------------------------------ */

const Sl: React.FC<{ k?: string; children: React.ReactNode }> = ({ k, children }) => (
  <div className="sl">{children}{k && <span className="kc">{k}</span>}</div>
);

const Tile: React.FC<{
  Icon: LucideIcon;
  label?: string;
  on?: boolean;
  cls?: string;
  st?: string;
  size?: number;
  disabled?: boolean;
  onClick: () => void;
}> = ({ Icon, label, on, cls = '', st, size = 22, disabled, onClick }) => (
  <button type="button" className={`tile ${cls} ${on ? 'on' : ''}`} disabled={disabled} onClick={onClick}>
    <Icon width={size} height={size} strokeWidth={1.8} />
    {label && <span>{label}</span>}
    {st !== undefined && <b className="stt">{st}</b>}
  </button>
);

const Seg: React.FC<{ cls?: string; options: { label: string; on: boolean; onPick: () => void }[] }> = ({ cls, options }) => (
  <div className={cls ? `seg ${cls}` : 'seg'}>
    {options.map((o, i) => (
      <span key={i} className={o.on ? 'on' : ''} onClick={o.onPick}>{o.label}</span>
    ))}
  </div>
);

const Tg: React.FC<{ on: boolean; label: string; onClick: () => void }> = ({ on, label, onClick }) => (
  <button type="button" className={`tg ${on ? 'on' : ''}`} aria-label={label} aria-pressed={on} onClick={onClick} />
);

const Sld: React.FC<{ value: number; min: number; max: number; step?: number; label: string; onChange: (v: number) => void }> = ({ value, min, max, step = 1, label, onChange }) => {
  const ref = useRef<HTMLDivElement>(null);
  const pct = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
  const apply = (clientX: number) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const p = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
    onChange(Math.round((min + p * (max - min)) / step) * step);
  };
  return (
    <div
      ref={ref}
      className="sld-t"
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); apply(e.clientX); }}
      onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) apply(e.clientX); }}
    >
      <div className="sld-f" style={{ width: pct + '%' }} />
      <div className="sld-k" style={{ left: pct + '%' }} />
    </div>
  );
};

const Panel: React.FC<{
  title: string;
  sub: string;
  HeaderIcon: LucideIcon;
  onClose: () => void;
  fl?: boolean;
  noScroll?: boolean;
  foot?: React.ReactNode;
  children: React.ReactNode;
}> = ({ title, sub, HeaderIcon, onClose, fl, noScroll, foot, children }) => (
  <aside className="panel side" data-radial-panel>
    <div className="ph">
      <span className="pi"><HeaderIcon width={22} height={22} strokeWidth={2} /></span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="cn" style={{ fontSize: 23, fontWeight: 700, lineHeight: 1.1 }}>{title}</div>
        <div className="mut sub">{sub}</div>
      </div>
      <button type="button" className="xb" aria-label="Закрыть" onClick={onClose}><X width={18} height={18} /></button>
    </div>
    <div className={'pb' + (fl ? ' fl' : '') + (noScroll ? ' no-scroll' : '')}>{children}</div>
    {foot && <div className="pf">{foot}</div>}
  </aside>
);

/* configurator tree (same pieces as the freeroam vehicle select) */
const chev = (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6"><path d="M9 5l7 7-7 7" /></svg>
);

const Node: React.FC<{ id: string; n: string; v: React.ReactNode; changed?: boolean; openIds: Record<string, boolean>; toggle: (id: string) => void; children: React.ReactNode }> = ({ id, n, v, changed, openIds, toggle, children }) => {
  const open = !!openIds[id];
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    /* wait for the expand transition, then bring the current option into view */
    const t = window.setTimeout(() => {
      const list = listRef.current;
      const sel = list?.querySelector<HTMLElement>(':scope > .opt.on');
      const tree = list?.closest<HTMLElement>('.tree');
      if (!sel || !tree) return;
      const tr = tree.getBoundingClientRect();
      const sr = sel.getBoundingClientRect();
      if (sr.top >= tr.top && sr.bottom <= tr.bottom) return;
      const k = tr.height / tree.clientHeight || 1; // the stage is CSS-scaled
      tree.scrollTo({ top: tree.scrollTop + (sr.top - tr.top) / k - 40, behavior: 'smooth' });
    }, 300);
    return () => window.clearTimeout(t);
  }, [open]);
  return (
    <div className={'nd' + (open ? ' on' : '')}>
      <button type="button" className={'nh' + (changed ? ' chg' : '')} aria-expanded={open} onClick={() => toggle(id)}>
        {chev}<span className="cn">{n}</span><span className="v">{v}</span>
      </button>
      <div className="nb"><div className="ni"><div className="nc" ref={listRef}>{children}</div></div></div>
    </div>
  );
};

const gearboxSummary = (t: TransmissionDef) => {
  if (t.kind === 'CVT') return 'Вариатор · без ступеней, ровная тяга';
  if (t.kind === 'HYDRO') return 'Гидростатика · 2 диапазона, для спецтехники';
  if (t.kind === 'RANGE') return 'Механика с делителем · переключаете сами';
  if (t.kind === 'MT') return 'Механика · переключаете сами';
  if (t.kind === 'AMT') return 'Робот · заметные паузы при переключении';
  if (t.kind === 'DSG') return 'Двойное сцепление · переключает почти без пауз';
  return 'Автомат · переключает плавно';
};

const Opt: React.FC<{ on: boolean; onClick: () => void; title: string; sub?: string }> = ({ on, onClick, title, sub }) => (
  <button type="button" className={'opt' + (on ? ' on' : '')} onClick={onClick}>
    <span style={{ fontWeight: 600 }}>{title}</span>
    {sub && <span className="mut" style={{ fontSize: 13 }}>{sub}</span>}
  </button>
);

/* ------------------------------------------------------------------ */
/* Public component: mounts the stage only while the menu is open      */
/* ------------------------------------------------------------------ */

export const RadialMenu: React.FC<RadialMenuProps> = (props) => {
  if (!props.isOpen || !props.player || !props.world) return null;
  return <RadialStage {...props} player={props.player} world={props.world} />;
};

const RadialStage: React.FC<RadialMenuProps & { player: Player; world: GameWorld }> = ({
  onClose,
  player,
  world,
  calendar,
  timeHour,
  weather,
  isTimeAutoCycling,
  isTrafficEnabled,
  canEditTraffic,
  onSetTime,
  onSetDate,
  onOpenCalendar,
  onSetWeather,
  onToggleTimeAuto,
  onSetTrafficEnabled,
  onUpdateTrafficCounts,
  onApplyVehicleConfig,
  onRepairAllVehicles,
  onOpenSpawnMenu,
  onToggleWipers,
  onToggleHeadlights,
  onSetHeadlightMode,
  onToggleFrontFogLights,
  onToggleRearFogLights,
  onToggleSiren,
  onToggleTurnSignal,
  onChangeHeaterMode,
  onToggleWindow,
  onToggleEngine,
  onToggleTrailerHitch,
  onToggleRoadTrainLights,
  onCycleDiffLock,
  onToggleAC,
  onToggleRecirc
}) => {
  const [hover, setHover] = useState<number>(-1);
  const [panel, setPanel] = useState<PanelId>(null);
  const [worldTab, setWorldTab] = useState<'wx' | 'cal'>('wx');
  const [tick, setTick] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const gmRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<SVGSVGElement>(null);
  const [pop, setPop] = useState(true);

  useLayoutEffect(() => attachStageFit(() => wrapRef.current, () => gmRef.current), []);
  useEffect(() => { const t = window.setTimeout(() => setPop(false), 500); return () => window.clearTimeout(t); }, []);

  /* Career is a realistic simulator: only the dashboard is available there.
     Vehicle configurator, environment, car spawn and repair-all are freeroam (sandbox) only.
     Traffic sector is available in singleplayer freeroam OR for the Host on a dedicated server. */
  const isSandbox = world.gameMode === 'freeroam';
  const showTrafficSlot = canEditTraffic ?? isSandbox;

  /* Clockwise from the top. Freeroam: 1 Приборка · 2 Авто · 3 Окружение · 4 Спавн · 5 Починить · 6 Трафик. Career: 1 Приборка (+ Трафик for Server Host) */
  const SLOT = useMemo(() => {
    const slots = [
      { id: 'board', n: 'Приборка', desc: 'Борт-панели авто', Icon: Gauge, panel: 'board' },
      ...(isSandbox ? [
        { id: 'config', n: 'Авто', desc: 'Конфигуратор борта', Icon: SlidersHorizontal, panel: 'config' },
        { id: 'world', n: 'Окружение', desc: 'Погода, время, дата', Icon: CloudSun, panel: 'world' },
        { id: 'spawn', n: 'Спавн', desc: 'Создать автомобиль', Icon: MapPin, panel: null },
        { id: 'repair', n: 'Починить', desc: 'Вся техника в мире', Icon: Wrench, panel: null }
      ] : []),
      ...(showTrafficSlot ? [
        { id: 'traffic', n: 'Трафик', desc: 'Движение города', Icon: TrafficCone, panel: 'traffic' }
      ] : [])
    ] as { id: string; n: string; desc: string; Icon: LucideIcon; panel: PanelId }[];
    return slots;
  }, [isSandbox, showTrafficSlot]);
  const N = SLOT.length;
  const SPAN = 360 / N;

  /* close a panel whose slot is not available in the current mode */
  useEffect(() => {
    if (panel && !SLOT.some((s) => s.panel === panel)) setPanel(null);
  }, [SLOT, panel]);

  const showPanel = (id: PanelId) => setPanel((prev) => (prev === id ? null : id));

  const activate = (i: number) => {
    if (i < 0) return;
    sound.playButtonPress();
    if (navigator.vibrate) navigator.vibrate(15);
    if (SLOT[i].id === 'repair') { onRepairAllVehicles(); onClose(); return; }
    if (SLOT[i].id === 'spawn') { setPanel(null); onClose(); onOpenSpawnMenu(); return; }
    showPanel(SLOT[i].panel as PanelId);
    setHover(i);
  };

  /* Escape closes the open panel first, then the wheel; digits 1..N activate sectors; arrows walk the wheel */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        if (panel) setPanel(null); else onClose();
        return;
      }
      const d = ['1', '2', '3', '4', '5', '6'].indexOf(e.key);
      if (d >= 0 && d < N) { e.preventDefault(); activate(d); return; }
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        setHover((h) => ((h < 0 ? (e.key === 'ArrowRight' ? -1 : 0) : h) + (e.key === 'ArrowRight' ? 1 : -1) + N) % N);
        return;
      }
      if (e.key === 'ArrowUp') { e.preventDefault(); setHover(0); return; }
      if (e.key === 'ArrowDown') { e.preventDefault(); setHover(Math.min(3, N - 1)); return; }
      if (e.key === 'Enter' && hover >= 0) { e.preventDefault(); activate(hover); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panel, hover, N]);

  /* live telemetry poll while a data panel is open */
  useEffect(() => {
    if (panel !== 'traffic' && panel !== 'board') return;
    const iv = setInterval(() => setTick((t) => t + 1), 500);
    return () => clearInterval(iv);
  }, [panel]);

  /* pointer -> sector (distance in wheel units, 640 viewBox) */
  const sectorAt = (clientX: number, clientY: number): number => {
    const el = ringRef.current;
    if (!el) return -1;
    const r = el.getBoundingClientRect();
    const k = r.width / 640;
    if (!(k > 0)) return -1;
    const dx = clientX - (r.left + r.width / 2);
    const dy = clientY - (r.top + r.height / 2);
    const d = Math.hypot(dx, dy) / k;
    if (d < 70 || d > 285) return -1;
    return Math.floor((((Math.atan2(dx, -dy) * 180) / Math.PI + 360 + SPAN / 2) % 360) / SPAN);
  };

  const stepBack = () => {
    sound.playButtonPress();
    if (panel) { setPanel(null); setHover(-1); } else onClose();
  };

  const onStagePointerMove = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('.side')) return;
    const i = sectorAt(e.clientX, e.clientY);
    if (i !== hover) setHover(i);
  };

  const onStageClick = (e: React.MouseEvent) => {
    const t = e.target as HTMLElement;
    if (t.closest('.side') || t.closest('.hc')) return;
    const i = sectorAt(e.clientX, e.clientY);
    if (i >= 0) { activate(i); return; }
    stepBack(); // hub centre or empty area around the ring
  };

  const veh: Vehicle | undefined = world.vehicles.find((v) => v.id === player.currentVehicleId);
  const hovered = hover >= 0 ? SLOT[hover] : null;
  const activeIdx = SLOT.findIndex((s) => s.panel && s.panel === panel);
  const cur = hover >= 0 ? hover : activeIdx;
  const hubItem = cur >= 0 ? SLOT[cur] : null;
  const hour = ((timeHour % 24) + 24) % 24;
  const minutes = Math.round(hour * 60) % 1440;
  const activeCal = calendar || world.calendar || createInitialCalendarState(2026, 10, 8, hour);
  const maxMonthDays = getDaysInMonth(activeCal.year, activeCal.month);
  const nyState = getNewYearDecorState(activeCal);
  const nyHint = getNewYearHudHint(activeCal);
  const [yearDraft, setYearDraft] = useState<string>(String(activeCal.year));
  useEffect(() => {
    setYearDraft(String(activeCal.year));
  }, [activeCal.year]);

  const stepDays = (delta: number) => {
    if (!onSetDate) return;
    const { calendar: next } = advanceCalendar(activeCal, delta * 24);
    onSetDate(next.year, next.month, next.day);
  };
  const setDayInMonth = (day: number) => {
    onSetDate?.(activeCal.year, activeCal.month, Math.max(1, Math.min(maxMonthDays, day)));
  };
  const setMonthOfYear = (month: number) => {
    const nextMax = getDaysInMonth(activeCal.year, month);
    onSetDate?.(activeCal.year, month, Math.min(activeCal.day, nextMax));
  };
  const commitYear = (year: number) => {
    const clamped = Math.max(1900, Math.min(2100, Math.round(year)));
    const nextMax = getDaysInMonth(clamped, activeCal.month);
    onSetDate?.(clamped, activeCal.month, Math.min(activeCal.day, nextMax));
    setYearDraft(String(clamped));
  };

  /* real traffic telemetry */
  const tVehicles = world.vehicles.filter((v) => !v.isPlayerControlled);
  const tPeds = world.pedestrians ? world.pedestrians.length : 0;
  void tick;

  /* vehicle board state readouts */
  const headlightsMode = veh?.headlightMode || 'off';
  const turnSignal = veh?.turnSignal || 'none';
  const wipersActive = !!veh?.wipersOn;
  const heaterMode = veh?.heaterMode || 'off';
  const heaterTemp = Math.round(veh?.heaterTemp ?? 18);
  const engTemp = Math.round(typeof veh?.engineTemp === 'number' ? veh.engineTemp : (veh?.engineState?.temperature ?? 20));
  const isEngineRunning = veh?.engineState?.engineRunning ?? false;
  const isStalled = !!veh?.engineState?.isStalled || !!veh?.engineState?.engineStalled;
  const isWindowOpen = !!veh?.windowOpen;
  const acActive = !!veh?.acOn;
  const recircActive = !!veh?.recircOn;
  const speedKmh = veh ? Math.round(Math.abs(veh.speed) * 3.6) : 0;
  const rpm = isEngineRunning ? Math.round(veh?.engineState?.engineRPM || 800) : 0;
  const batteryCharge = Math.round(veh?.engineState?.batteryCharge ?? 100);
  const voltage = isEngineRunning ? (14.1 + (batteryCharge / 100) * 0.3).toFixed(1) : (11.9 + (batteryCharge / 100) * 0.7).toFixed(1);
  const diffCaps = getVehicleDiffCapabilities(veh?.type || 'sedan');
  const dlk = veh?.diffLock;
  const isDiffLocked = !!(dlk?.center || dlk?.rear || dlk?.front);
  let diffLockDesc = 'Свободный';
  if (dlk?.front && dlk?.rear && dlk?.center) diffLockDesc = 'Полная (100%)';
  else if (dlk?.center && dlk?.rear) diffLockDesc = 'МОБ + МКБ-З';
  else if (dlk?.center) diffLockDesc = 'МОБ (межосевая)';
  else if (dlk?.rear) diffLockDesc = 'МКБ-З (задняя)';
  else if (dlk?.front) diffLockDesc = 'МКБ-П (передняя)';
  const hasLightbar = veh ? hasVehicleRoofLightbar(veh) : false;
  const isTaxiSign = veh?.roofLightbarId === 'taxi_sign';
  const playsSirenAudio = veh ? doesRoofLightbarPlaySirenAudio(veh) : false;
  const sfx = (v: boolean) => (v ? 'ВКЛ' : 'ВЫКЛ');
  const click = (fn: () => void) => () => { sound.playButtonPress(); fn(); setTick((t) => t + 1); };

  const carLabel = veh
    ? (VEHICLE_CATALOG.find((c) => c.type === veh.type)?.nameRu || veh.nameRu || CAR_CONFIGS[veh.type]?.name || veh.type)
    : 'Пешком';
  const setTraffic = (key: 'nearbyVehiclesTarget' | 'maxActivePedestrians', v: number) => {
    performanceConfig[key] = v;
    if (key === 'nearbyVehiclesTarget') {
      performanceConfig.maxVehicles = Math.max(12, v * 2);
    }
    savePerformanceConfig(performanceConfig);
    onUpdateTrafficCounts?.(performanceConfig.nearbyVehiclesTarget, performanceConfig.maxActivePedestrians);
    setTick((t) => t + 1);
  };

  return (
    <ShadowHost css={radialCss} background="rgba(9,9,10,.74)" zIndex={100}>
      <div id="w" ref={wrapRef} onPointerMove={onStagePointerMove} onClick={onStageClick}>
        <div className="gm" id="gm" ref={gmRef}>
          <div className="a" style={{ inset: 0, background: 'radial-gradient(900px 520px at 70% 82%,rgba(201,146,43,.22),transparent 62%)' }} />

          <div className="top">
            <span />
            {!panel && <div className="chip"><CarFront width={18} height={18} style={{ color: '#c9922b' }} /><span className="mut" style={{ fontSize: 14 }}>{carLabel}</span></div>}
          </div>

          {/* ================= WHEEL ================= */}
          <div id="sh" className={panel ? 'shift' : ''}>
            <div className={'wheel' + (pop ? ' pop' : '')}>
              <svg ref={ringRef} width="640" height="640" viewBox="0 0 640 640" style={{ position: 'absolute', inset: 0 }}>
                <circle cx="320" cy="320" r="292" fill="none" stroke="rgba(224,171,69,.2)" strokeDasharray="2 9" />
                <g>
                  {SLOT.map((s, i) => (
                    <g key={s.id} className={'sec' + (hover === i ? ' on' : '') + (activeIdx === i ? ' act' : '')} style={push(i, SPAN)}>
                      <path d={arc(i, SPAN)} />
                    </g>
                  ))}
                </g>
              </svg>
              <div>
                {SLOT.map((s, i) => {
                  const a = (i * SPAN * Math.PI) / 180;
                  return (
                    <div
                      key={s.id}
                      className={'lb' + (hover === i ? ' on' : '') + (activeIdx === i ? ' act' : '')}
                      style={{ left: 320 + RL * Math.sin(a), top: 320 - RL * Math.cos(a), ...push(i, SPAN) }}
                    >
                      <s.Icon width={38} height={38} strokeWidth={1.7} />
                      <span className="cn nm">{s.n}</span>
                      <span className="key">{i + 1}</span>
                    </div>
                  );
                })}
              </div>
              <div className={'hub' + (cur >= 0 ? ' on' : '')}>
                {hubItem ? <hubItem.Icon width={40} height={40} strokeWidth={1.6} /> : <Compass width={40} height={40} strokeWidth={1.6} />}
                <div className="cn">{hubItem ? hubItem.n : 'Быстрое меню'}</div>
                <div className="mut" style={{ fontSize: 12 }}>{hubItem ? hubItem.desc : 'Выберите сектор'}</div>
                <button type="button" className="hc" onClick={(e) => { e.stopPropagation(); stepBack(); }}>
                  <X width={12} height={12} /><span>{panel ? 'Закрыть панель' : 'Закрыть'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* ================= PANEL: ПРИБОРКА ================= */}
          {panel === 'board' && veh && (
            <Panel key="board" title="Приборка" sub={veh.nameRu || veh.type} HeaderIcon={Gauge} onClose={() => setPanel(null)}>
              <div className="stats">
                <div><div className="lbl">км/ч</div><b className="cn">{speedKmh}</b></div>
                <div><div className="lbl">об/мин</div><b className="cn">{rpm}</b></div>
                <div><div className="lbl">бортсеть</div><b className="cn">{voltage} В</b></div>
                <div><div className="lbl">мотор</div><b className="cn" style={engTemp > 100 ? { color: '#d9745a' } : undefined}>{engTemp}°C</b></div>
                <div><div className="lbl">салон</div><b className="cn">{heaterTemp}°C</b></div>
              </div>

              <Sl k="J">Зажигание</Sl>
              <Tile Icon={Power} cls="row" on={isEngineRunning} label={isEngineRunning ? 'Мотор включён' : isStalled ? 'Заглох · старт' : 'Старт / Стоп'} onClick={() => { sound.playButtonPress(); onToggleEngine?.(); if (navigator.vibrate) navigator.vibrate(25); setTick((t) => t + 1); }} />
              <div className="note" style={{ marginTop: 6 }}>{isEngineRunning ? 'Двигатель работает' : isStalled ? 'Двигатель заглох' : 'Двигатель заглушен'}</div>

              <Sl k="L / R">Фары</Sl>
              <Seg options={(['off', 'position', 'low', 'high'] as const).map((m) => ({
                label: m === 'off' ? 'Выкл' : m === 'position' ? 'Габар.' : m === 'low' ? 'Ближн.' : 'Дальн.',
                on: headlightsMode === m,
                onPick: click(() => {
                  if (onSetHeadlightMode) onSetHeadlightMode(m);
                  else {
                    veh.headlightMode = m;
                    veh.headlightsOn = m === 'low' || m === 'high';
                    veh.positionLightsOn = m !== 'off';
                    sound.playHeadlightSwitch(m, veh.type);
                  }
                })
              }))} />

              <Sl k="U / Y">Противотуманные</Sl>
              <div className="grid2">
                <Tile Icon={Lightbulb} label="ПТФ перед" st={sfx(!!veh.frontFogLightsOn)} on={!!veh.frontFogLightsOn} onClick={click(() => { if (onToggleFrontFogLights) onToggleFrontFogLights(); else veh.frontFogLightsOn = !veh.frontFogLightsOn; })} />
                <Tile Icon={Lightbulb} label="ПТФ задние" st={sfx(!!veh.rearFogLightsOn)} on={!!veh.rearFogLightsOn} onClick={click(() => { if (onToggleRearFogLights) onToggleRearFogLights(); else veh.rearFogLightsOn = !veh.rearFogLightsOn; })} />
              </div>

              <Sl k="Z">Аварийка</Sl>
              <Tile Icon={AlertTriangle} cls="row red blink" label="Аварийка" st={sfx(turnSignal === 'hazard')} on={turnSignal === 'hazard'} onClick={click(() => onToggleTurnSignal('hazard'))} />

              <Sl k="Q / E">Повороты</Sl>
              <div className="grid2">
                <Tile Icon={ChevronLeft} cls="row blink" label="Левый" on={turnSignal === 'left'} onClick={click(() => onToggleTurnSignal('left'))} />
                <Tile Icon={ChevronRight} cls="row blink" label="Правый" on={turnSignal === 'right'} onClick={click(() => onToggleTurnSignal('right'))} />
              </div>

              <Sl k="K">Дворники</Sl>
              <Tile Icon={CloudRain} cls="row" label="Очиститель стекла" st={sfx(wipersActive)} on={wipersActive} onClick={click(onToggleWipers)} />

              <Sl>Климат / печка</Sl>
              <Seg options={(['off', 'low', 'med', 'high'] as const).map((m) => ({
                label: m === 'off' ? 'Выкл' : m === 'low' ? 'Слабо' : m === 'med' ? 'Средне' : 'Сильно',
                on: heaterMode === m,
                onPick: click(() => onChangeHeaterMode(m))
              }))} />
              <div className="grid2" style={{ marginTop: 8 }}>
                <Tile Icon={Snowflake} cls="row sm" label="A/C" on={acActive} st={sfx(acActive)} onClick={click(() => onToggleAC?.())} />
                <Tile Icon={RefreshCw} cls="row sm" label="Рециркуляция" on={recircActive} st={recircActive ? 'ВНУТ' : 'УЛИЦ'} onClick={click(() => onToggleRecirc?.())} />
              </div>
              <div className="note" style={{ textAlign: 'left' }}><Fan width={12} height={12} style={{ verticalAlign: '-2px', marginRight: 6, color: '#c9922b' }} />Салон: {heaterTemp}°C</div>

              <Sl k="O">Окно двери</Sl>
              <Tile Icon={Wind} cls="row" label={isWindowOpen ? 'Опущено' : 'Поднято'} on={isWindowOpen} onClick={() => { sound.playUseItem(); if (onToggleWindow) onToggleWindow(); else veh.windowOpen = !veh.windowOpen; setTick((t) => t + 1); }} />

              {veh.engineState && !veh.type.startsWith('moto_') && !(veh.type as string).startsWith('trailer_') && (
                <>
                  <Sl>Капот</Sl>
                  <Tile
                    Icon={Wrench}
                    cls="row"
                    label={veh.damage?.hoodDetached ? 'Сорван' : (veh.engineState.hoodOpen ? 'Открыт' : 'Закрыт')}
                    on={!!veh.engineState.hoodOpen && !veh.damage?.hoodDetached}
                    disabled={!!veh.damage?.hoodDetached}
                    onClick={() => {
                      if (!veh.engineState || veh.damage?.hoodDetached) return;
                      const nextOpen = !veh.engineState.hoodOpen;
                      if (veh.engineState.hoodAnimPhase === undefined) {
                        veh.engineState.hoodAnimPhase = veh.engineState.hoodOpen ? 1 : 0;
                        veh.engineState.hoodOpenProgress = veh.engineState.hoodAnimPhase;
                      }
                      veh.engineState.hoodOpen = nextOpen;
                      if (nextOpen) sound.playHoodOpen();
                      else sound.playHoodClose();
                      setTick((t) => t + 1);
                    }}
                  />
                </>
              )}

              {(() => {
                if (!isVehicleWalkable(veh)) return null;
                const controllableDoors = getBusDoors(veh).filter(
                  (d): d is typeof d & { doorKey: VehicleDoorKey } => d.doorKey !== 'none'
                );
                if (controllableDoors.length === 0) return null;
                const hasTailgate = controllableDoors.some(d => d.doorKey === 'tailgate');
                return (
                  <>
                    <Sl>{hasTailgate ? 'Кузов и борт' : 'Двери салона / кузова'}</Sl>
                    <div className={controllableDoors.length >= 2 ? 'g2' : undefined}>
                      {controllableDoors.map((d) => {
                        const open = isVehicleDoorOpen(veh, d.doorKey);
                        const shortLabel =
                          d.doorKey === 'front' ? 'Передняя' :
                          d.doorKey === 'middle' ? 'Средняя' :
                          d.doorKey === 'side' ? 'Боковая' :
                          d.doorKey === 'tailgate' ? 'Задний борт' : 'Задние';
                        return (
                          <Tile
                            key={d.id}
                            Icon={DoorOpen}
                            cls={controllableDoors.length === 1 ? 'row' : undefined}
                            label={shortLabel}
                            st={open ? 'откр.' : 'закр.'}
                            on={open}
                            onClick={() => {
                              setVehicleDoorOpen(veh, d.doorKey, !open);
                              sound.playCarDoor();
                              setTick((t) => t + 1);
                            }}
                          />
                        );
                      })}
                    </div>
                  </>
                );
              })()}

              {diffCaps.supported && (
                <>
                  <Sl k="V">Дифференциал</Sl>
                  <Tile Icon={ShieldAlert} cls="row" label={diffLockDesc} on={isDiffLocked} onClick={() => { if (onCycleDiffLock) onCycleDiffLock(); else { const res = cycleVehicleDiffLock(veh); if (res.isEngaged) sound.playDiffLockEngage(); else if (res.changed) sound.playDiffLockDisengage(); else sound.playDiffLockWarning(); } setTick((t) => t + 1); }} />
                </>
              )}

              <Sl k="H">Сцепка / прицеп</Sl>
              <Tile Icon={Link2} cls="row" label={veh.trailerId ? 'Сцеплен' : 'Расцеплен'} on={!!veh.trailerId} onClick={() => { if (onToggleTrailerHitch) onToggleTrailerHitch(); else toggleTrailerHitch(veh, world); setTick((t) => t + 1); }} />

              {hasRoadTrainLights(veh) && (
                <>
                  <Sl k="N">Автопоезд</Sl>
                  <Tile Icon={Truck} cls="row" label="Огни автопоезда" st={sfx(Boolean(veh.roadTrainLightsOn))} on={Boolean(veh.roadTrainLightsOn)} onClick={click(() => { if (onToggleRoadTrainLights) onToggleRoadTrainLights(); else veh.roadTrainLightsOn = !veh.roadTrainLightsOn; })} />
                </>
              )}

              {hasLightbar && (
                <>
                  <Sl k="B">{isTaxiSign ? 'Плафон такси' : (playsSirenAudio ? 'Спецсигнал' : 'Мигалка')}</Sl>
                  <Tile
                    Icon={Siren}
                    cls="row"
                    label={
                      isTaxiSign
                        ? (veh.sirenOn ? 'Плафон включён' : 'Подсветка плафона')
                        : playsSirenAudio
                        ? (veh.sirenOn ? 'Сирена активна' : 'Сирена / маяк')
                        : (veh.sirenOn ? 'Маяк включён' : 'Проблесковый маяк')
                    }
                    on={!!veh.sirenOn}
                    onClick={click(onToggleSiren)}
                  />
                </>
              )}

              {veh.hasGBO && veh.fuelSystem && (
                <>
                  <Sl>ГБО (пропан)</Sl>
                  <Tile Icon={Zap} cls="row" label={veh.fuelSystem.gboActive !== false ? 'Газ' : 'Бензин'} on={veh.fuelSystem.gboActive !== false} onClick={click(() => { veh.fuelSystem!.gboActive = !veh.fuelSystem!.gboActive; })} />
                  <div className="note">Запас газа: {Math.round(veh.fuelSystem.gboLevel ?? 0)}%</div>
                </>
              )}

              {veh.fluidTank && veh.fluidTank.capacity > 0 && !veh.fluidTank.isVacuumTank && (
                <>
                  <Sl>Слив {getLiquidNameRu(veh.fluidTank.liquidType)}</Sl>
                  <Tile Icon={Droplet} cls="row" label={veh.fluidTank.drainValveOpen ? 'Кран открыт' : 'Кран закрыт'} on={!!veh.fluidTank.drainValveOpen} onClick={click(() => { veh.fluidTank!.drainValveOpen = !veh.fluidTank!.drainValveOpen; })} />
                  <div className="note">Объём: {Math.round(veh.fluidTank.currentVolume ?? (veh.fluidTank as { currentAmount?: number }).currentAmount ?? 0)} / {veh.fluidTank.capacity} л</div>
                </>
              )}

              <div className="note" style={{ marginTop: 18 }}>Клавиши J, L, U, Y, X, Z, C, K, O, V, B, H работают и без этого меню</div>
            </Panel>
          )}
          {panel === 'board' && !veh && (
            <Panel key="board0" title="Приборка" sub="Нет автомобиля" HeaderIcon={Gauge} onClose={() => setPanel(null)} noScroll>
              <div className="note" style={{ marginTop: 24 }}>Сядьте в автомобиль, чтобы управлять бортовыми системами</div>
            </Panel>
          )}

          {/* ================= PANEL: АВТО ================= */}
          {panel === 'config' && veh && (
            <Configurator
              key={veh.id}
              veh={veh}
              onClose={() => setPanel(null)}
              onApply={(cfg) => { onApplyVehicleConfig(cfg); sound.playButtonPress(); setPanel(null); }}
            />
          )}
          {panel === 'config' && !veh && (
            <Panel key="config0" title="Конфигуратор" sub="Нет автомобиля" HeaderIcon={Palette} onClose={() => setPanel(null)} noScroll>
              <div className="note" style={{ marginTop: 24 }}>Сядьте в автомобиль, чтобы изменить его конфигурацию</div>
            </Panel>
          )}

          {/* ================= PANEL: ОКРУЖЕНИЕ ================= */}
          {panel === 'world' && (
            <Panel key="world" title="Окружение" sub="Погода, время и календарь" HeaderIcon={CloudSun} onClose={() => setPanel(null)} noScroll>
              <div className="w-pb">
                <Seg
                  cls="w-seg"
                  options={[
                    { label: 'Время и погода', on: worldTab === 'wx', onPick: click(() => setWorldTab('wx')) },
                    { label: 'Дата и сезон', on: worldTab === 'cal', onPick: click(() => setWorldTab('cal')) }
                  ]}
                />

                {worldTab === 'wx' ? (
                  <>
                    <div className="w-dbar">
                      <button type="button" className="w-dbar-btn" aria-label="Предыдущий день" onClick={click(() => stepDays(-1))}>
                        <ChevronLeft width={15} height={15} />
                      </button>
                      <button type="button" className="w-dbar-mid" onClick={click(() => setWorldTab('cal'))} title="Открыть выбор даты">
                        <strong>{formatGameDate(activeCal, 'medium')}</strong>
                        <span>{nyHint ? `${getRussianSeasonName(activeCal.season)} · ${nyHint}` : getRussianSeasonName(activeCal.season)}</span>
                      </button>
                      <button type="button" className="w-dbar-btn" aria-label="Следующий день" onClick={click(() => stepDays(1))}>
                        <ChevronRight width={15} height={15} />
                      </button>
                    </div>

                    <Sl>Время суток</Sl>
                    <div className="trow">
                      <span className="cn tm">{formatGameTime(hour)}</span>
                      <Tile Icon={ChevronLeft} cls="sq" onClick={click(() => onSetTime(((hour - 1) % 24 + 24) % 24))} />
                      <Tile Icon={Pause} cls="row sm" label="Пауза" on={!isTimeAutoCycling} onClick={click(onToggleTimeAuto)} />
                      <Tile Icon={ChevronRight} cls="sq" onClick={click(() => onSetTime((hour + 1) % 24))} />
                    </div>
                    <div style={{ marginTop: 8 }}>
                      <Sld label="Время суток" value={minutes} min={0} max={1439} step={15} onChange={(v) => onSetTime(v / 60)} />
                    </div>
                    <div className="grid4" style={{ marginTop: 8 }}>
                      {TIME_PRESETS.map(({ label, hour: defaultH, Icon }) => {
                        const sr = Math.round((activeCal.sunriseHour ?? 6) * 4) / 4;
                        const ss = Math.round((activeCal.sunsetHour ?? 19) * 4) / 4;
                        const h = label === 'Рассвет' ? sr : label === 'Закат' ? ss : defaultH;
                        const isActive = Math.abs(((hour - h + 36) % 24) - 12) <= 1.25;
                        return <Tile key={label} Icon={Icon} label={label} on={isActive} onClick={click(() => onSetTime(h))} />;
                      })}
                    </div>

                    <Sl>Погода</Sl>
                    <div className="grid4">
                      {WEATHER.map(({ id, label, Icon }) => (
                        <Tile key={id} Icon={Icon} label={label} on={weather === id} onClick={click(() => onSetWeather(id))} />
                      ))}
                    </div>
                    <div className="note" style={{ marginTop: 6 }}>Переход погоды плавный, около 16 секунд</div>
                  </>
                ) : (
                  <>
                    <div className="w-card">
                      <div className="w-card-top">
                        <span className="w-card-date">{activeCal.day} {MONTH_NAMES_NOMINATIVE[activeCal.month]} {activeCal.year}</span>
                        <span className="w-badge">{getRussianSeasonName(activeCal.season)}</span>
                      </div>
                      <div className="w-card-meta">
                        <span>Восход {formatGameTime(activeCal.sunriseHour)}</span>
                        <span>·</span>
                        <span>Закат {formatGameTime(activeCal.sunsetHour)}</span>
                        {nyState.phase !== 'none' && (
                          <>
                            <span>·</span>
                            <span style={{ color: '#f0c264', fontWeight: 600 }}>{nyState.labelRu}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <Sl k={`${activeCal.day} / ${maxMonthDays}`}>День</Sl>
                    <div className="w-step-row">
                      <button type="button" className="w-sbtn" onClick={click(() => stepDays(-7))} title="На 7 дней назад">-7</button>
                      <button type="button" className="w-sbtn" onClick={click(() => stepDays(-1))} aria-label="Предыдущий день">
                        <ChevronLeft width={15} height={15} />
                      </button>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <Sld label="День месяца" value={activeCal.day} min={1} max={maxMonthDays} step={1} onChange={setDayInMonth} />
                      </div>
                      <button type="button" className="w-sbtn" onClick={click(() => stepDays(1))} aria-label="Следующий день">
                        <ChevronRight width={15} height={15} />
                      </button>
                      <button type="button" className="w-sbtn" onClick={click(() => stepDays(7))} title="На 7 дней вперёд">+7</button>
                    </div>

                    <Sl k={MONTH_NAMES_NOMINATIVE[activeCal.month]}>Месяц</Sl>
                    <div className="w-mgrid">
                      {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((m) => (
                        <button
                          type="button"
                          key={m}
                          className={'w-mbtn' + (activeCal.month === m ? ' on' : '')}
                          onClick={click(() => setMonthOfYear(m))}
                        >
                          {MONTH_SHORT_RU[m]}
                        </button>
                      ))}
                    </div>

                    <Sl k={isLeapYear(activeCal.year) ? 'Високосный' : 'Обычный'}>Год</Sl>
                    <div className="w-step-row">
                      <button type="button" className="w-sbtn" onClick={click(() => commitYear(activeCal.year - 10))} title="На 10 лет назад">-10</button>
                      <button type="button" className="w-sbtn" onClick={click(() => commitYear(activeCal.year - 1))} aria-label="Предыдущий год">
                        <ChevronLeft width={15} height={15} />
                      </button>
                      <input
                        type="number"
                        min={1900}
                        max={2100}
                        className="w-yinp"
                        aria-label="Год"
                        value={yearDraft}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setYearDraft(raw);
                          const parsed = parseInt(raw, 10);
                          if (!Number.isNaN(parsed) && parsed >= 1900 && parsed <= 2100) {
                            commitYear(parsed);
                          }
                        }}
                        onBlur={() => {
                          const parsed = parseInt(yearDraft, 10);
                          if (Number.isNaN(parsed)) setYearDraft(String(activeCal.year));
                          else commitYear(parsed);
                        }}
                        onKeyDown={(e) => {
                          if (e.key !== 'Escape') {
                            e.stopPropagation();
                            e.nativeEvent.stopPropagation();
                          }
                          if (e.key === 'Enter') {
                            const parsed = parseInt(yearDraft, 10);
                            if (!Number.isNaN(parsed)) commitYear(parsed);
                            (e.currentTarget as HTMLInputElement).blur();
                          }
                        }}
                      />
                      <button type="button" className="w-sbtn" onClick={click(() => commitYear(activeCal.year + 1))} aria-label="Следующий год">
                        <ChevronRight width={15} height={15} />
                      </button>
                      <button type="button" className="w-sbtn" onClick={click(() => commitYear(activeCal.year + 10))} title="На 10 лет вперёд">+10</button>
                    </div>

                    <Sl>Быстрые даты</Sl>
                    <div className="w-presets">
                      {DATE_PRESETS.map((pr) => (
                        <button
                          type="button"
                          key={pr.label}
                          className="w-pbtn"
                          onClick={click(() => onSetDate?.(pr.y, pr.m, pr.d, pr.w, pr.h))}
                        >
                          <pr.Icon width={12} height={12} />
                          <span>{pr.label}</span>
                        </button>
                      ))}
                    </div>

                    {onOpenCalendar && (
                      <button
                        type="button"
                        className="w-fullbtn"
                        onClick={() => {
                          sound.playButtonPress();
                          onClose();
                          onOpenCalendar();
                        }}
                      >
                        <Calendar width={14} height={14} />
                        <span>Открыть полный календарь</span>
                      </button>
                    )}
                  </>
                )}
              </div>
            </Panel>
          )}

          {/* ================= PANEL: ТРАФИК ================= */}
          {panel === 'traffic' && (
            <Panel key="traffic" title="Трафик" sub="Управление движением города" HeaderIcon={TrafficCone} onClose={() => setPanel(null)} noScroll>
              <div className="set" style={{ borderTop: 0, paddingTop: 6, paddingBottom: 6 }}>
                <div>
                  <div style={{ fontWeight: 600 }}>Трафик на карте</div>
                  <div className="mut" style={{ fontSize: 12.5 }}>{isTrafficEnabled ? `${tVehicles.length} машин · ${tPeds} пешеходов` : 'Движение остановлено'}</div>
                </div>
                <Tg on={isTrafficEnabled} label="Трафик" onClick={click(() => onSetTrafficEnabled(!isTrafficEnabled))} />
              </div>

              <div className={isTrafficEnabled ? '' : 'dim'}>
                <Sl>Количество машин</Sl>
                <div className="bl"><span>Машин рядом</span><b className="cn">{performanceConfig.nearbyVehiclesTarget}</b></div>
                <Sld label="Машин рядом" value={performanceConfig.nearbyVehiclesTarget} min={0} max={24} onChange={(v) => setTraffic('nearbyVehiclesTarget', v)} />
                <div style={{ marginTop: 8 }}>
                  <Seg options={([[5, 'Мало'], [10, 'Обычно'], [18, 'Много']] as [number, string][]).map(([v, l]) => ({ label: l, on: performanceConfig.nearbyVehiclesTarget === v, onPick: click(() => setTraffic('nearbyVehiclesTarget', v)) }))} />
                </div>

                <Sl>Количество людей</Sl>
                <div className="bl"><span>Пешеходов</span><b className="cn">{performanceConfig.maxActivePedestrians}</b></div>
                <Sld label="Пешеходов" value={performanceConfig.maxActivePedestrians} min={0} max={200} step={5} onChange={(v) => setTraffic('maxActivePedestrians', v)} />
                <div style={{ marginTop: 8 }}>
                  <Seg options={([[25, 'Пусто'], [90, 'Обычно'], [180, 'Много']] as [number, string][]).map(([v, l]) => ({ label: l, on: performanceConfig.maxActivePedestrians === v, onPick: click(() => setTraffic('maxActivePedestrians', v)) }))} />
                </div>

                <Sl>Респавн</Sl>
                <Tile Icon={RefreshCw} cls="row sm" label="Респавн застрявших машин" onClick={click(() => { respawnStalledVehicles(world, { x: player.x, y: player.y }); })} />
              </div>
            </Panel>
          )}

          <div className="hint">
            <div style={{ display: 'flex', alignItems: 'center' }}><span className="key">1–6</span>Выбрать<span className="key">←→</span>Сектор<span className="key">Enter</span>Открыть<span className="key">Esc</span>Закрыть</div>
            <div>Меню — кнопка в HUD</div>
          </div>
        </div>
      </div>
      <div id="rot"><svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="#e0ab45" strokeWidth="1.6"><rect x="7" y="2.5" width="10" height="19" rx="2" /><path d="M11 18.5h2" /></svg><span>Поверните устройство горизонтально</span></div>
    </ShadowHost>
  );
};

/* ------------------------------------------------------------------ */
/* Vehicle configurator panel: compact preview + accordion config tree */
/* ------------------------------------------------------------------ */
const TOP_GROUPS = ['chassis', 'paint', 'livery', 'lightbar', 'pt'] as const;
const CHASSIS_SUBS = ['frame', 'body'] as const;
const PT_SUBS = ['eng', 'trn', 'turbo', 'tune', 'tir'] as const;

/* picks that were not applied yet, so closing the panel does not throw them away */
const configDrafts = new Map<string, {
  colorIdx: number; customHex: string | null; engId: string; trnId: string; tuneId: string; tirId: string; tboId: string;
  frameId: string; bodyId: string; roofLightbarId: RoofLightbarId; liveryId: VehicleLiveryId;
  frontAttachmentId: FrontAttachmentId; rearAttachmentId: import('../types').RearAttachmentId;
}>();

const Configurator: React.FC<{
  veh: Vehicle;
  onClose: () => void;
  onApply: (cfg: VehicleConfigSelection) => void;
}> = ({ veh, onClose, onApply }) => {
  const isTruck = isConfigurableTruckType(veh.type);
  const [openIds, setOpenIds] = useState<Record<string, boolean>>(() => ({
    chassis: isTruck,
    frame: true,
    body: false,
    paint: !isTruck,
    livery: false,
    lightbar: false,
    pt: false,
    eng: true,
    trn: false,
    turbo: false,
    tune: false,
    tir: false
  }));

  const toggle = (id: string) => {
    setOpenIds((prev) => {
      const nextOpen = !prev[id];
      const next = { ...prev, [id]: nextOpen };
      if (nextOpen) {
        if ((TOP_GROUPS as readonly string[]).includes(id)) {
          for (const g of TOP_GROUPS) {
            if (g !== id) next[g] = false;
          }
        } else if ((CHASSIS_SUBS as readonly string[]).includes(id)) {
          for (const s of CHASSIS_SUBS) {
            if (s !== id) next[s] = false;
          }
        } else if ((PT_SUBS as readonly string[]).includes(id)) {
          for (const s of PT_SUBS) {
            if (s !== id) next[s] = false;
          }
        }
      }
      return next;
    });
  };

  const entry = VEHICLE_CATALOG.find((c) => c.type === veh.type);
  const colorList = entry?.colors ?? [];
  const [colorIdx, setColorIdx] = useState(() => {
    const cur = veh.color || '';
    const i = colorList.findIndex((c) => c.hex.toLowerCase() === cur.toLowerCase());
    return i >= 0 ? i : -1;
  });
  const [customHex, setCustomHex] = useState<string | null>(null);

  const es = veh.engineState || ({} as Vehicle['engineState']);
  const [engId, setEngId] = useState<string>(es?.engineId ?? '');
  const [trnId, setTrnId] = useState<string>(es?.transmissionId ?? '');
  const [tuneId, setTuneId] = useState<string>(es?.tuneId ?? '');
  const [tirId, setTirId] = useState<string>(es?.tireSetId ?? '');
  const [tboId, setTboId] = useState<string>(es?.turboKitId ?? 'trb_none');
  const [frameId, setFrameId] = useState<string>(veh.frameId || es?.frameId || '');
  const [bodyId, setBodyId] = useState<string>(veh.bodyId || es?.bodyId || 'body_none');
  const [roofLightbarId, setRoofLightbarId] = useState<RoofLightbarId>(veh.roofLightbarId || 'none');
  const [liveryId, setLiveryId] = useState<VehicleLiveryId>(veh.liveryId || 'none');
  const [frontAttachmentId, setFrontAttachmentId] = useState<FrontAttachmentId>(veh.frontAttachmentId || 'none');
  const [rearAttachmentId, setRearAttachmentId] = useState<import('../types').RearAttachmentId>(veh.rearAttachmentId || 'none');
  const [previewHoodOpen, setPreviewHoodOpen] = useState<boolean>(!!es?.hoodOpen);
  const canMountLightbar = isRoofLightbarSupported(veh.type);
  const canApplyLivery = isVehicleLiverySupported(veh.type);
  const canMountFrontAttachment = isFrontAttachmentSupported(veh.type);
  const canMountRearAttachment = isRearAttachmentSupported(veh.type);
  const activeLightbarId: RoofLightbarId = canMountLightbar ? roofLightbarId : 'none';
  const activeLiveryId: VehicleLiveryId = canApplyLivery ? liveryId : 'none';
  const activeFrontAttachmentId: FrontAttachmentId = canMountFrontAttachment ? frontAttachmentId : 'none';
  const activeRearAttachmentId: import('../types').RearAttachmentId = canMountRearAttachment ? rearAttachmentId : 'none';
  const activeLightbarSpec = getRoofLightbarSpec(activeLightbarId);
  const activeLiverySpec = getVehicleLiverySpec(activeLiveryId);
  const activeFrontAttachmentSpec = getFrontAttachmentSpec(activeFrontAttachmentId);
  const activeRearAttachmentSpec = getRearAttachmentSpec(activeRearAttachmentId);

  const framePool = useMemo(() => getCompatibleFramesForTruck(veh.type), [veh.type]);
  const pickedFrame = useMemo(
    () => (isTruck ? (framePool.find((f) => f.id === frameId) || getDefaultFrameForTruck(veh.type)) : null),
    [isTruck, framePool, frameId, veh.type]
  );
  const bodyPool = useMemo(
    () => (pickedFrame ? getCompatibleBodiesForFrame(pickedFrame, veh.type) : []),
    [pickedFrame, veh.type]
  );
  const pickedBody = useMemo(
    () => (isTruck ? (bodyPool.find((b) => b.id === bodyId) || bodyPool[0] || null) : null),
    [isTruck, bodyPool, bodyId]
  );

  useEffect(() => {
    if (pickedFrame && bodyId && !bodyPool.some((b) => b.id === bodyId)) {
      setBodyId('body_none');
    }
  }, [pickedFrame, bodyId, bodyPool]);

  const pwCat = getVehiclePowertrainCategory(veh.type);
  const engPool = useMemo(() => ENGINE_VARIANTS.filter((e) => e.cats.includes(pwCat)), [pwCat]);
  const pickedEng = engPool.find((e) => e.id === engId) || null;
  const trnPool = useMemo(() => TRANSMISSION_VARIANTS.filter((t) => t.cats.includes(pwCat)), [pwCat]);
  const pickedTrn = trnPool.find((t) => t.id === trnId) || null;
  const tunePool = useMemo(() => TUNE_VARIANTS.filter((t) => {
    if (t.requiresTurbo && !(pickedEng ? pickedEng.turbo : false)) return false;
    if (pickedEng) {
      if (pickedEng.fuel === 'diesel') return t.id === 'tune_stock' || !!t.isDieselTune;
      if (t.isDieselTune || t.id === 'tune_agricultural') return false;
    } else if (t.isDieselTune) {
      return !!(t.cats && (pwCat === 'truck' || pwCat === 'tractor' || pwCat === 'machinery') && t.cats.includes(pwCat));
    }
    return !t.cats || t.cats.includes(pwCat);
  }), [pickedEng, pwCat]);
  const pickedTune = tunePool.find((t) => t.id === tuneId) || null;
  const tirPool = useMemo(() => TIRE_SETS.filter((t) => !t.cats || t.cats.includes(pwCat)), [pwCat]);
  const pickedTir = tirPool.find((t) => t.id === tirId) || null;
  const factoryTurbo = pickedEng?.turbo || null;
  const pickedTbo = TURBO_KITS.find((k) => k.id === tboId) || null;

  const selColor = customHex
    ? { name: `Свой (${customHex.toUpperCase()})`, hex: customHex }
    : (colorIdx >= 0 && colorIdx < colorList.length ? colorList[colorIdx] : null);
  const previewColor = selColor ? selColor.hex : (veh.color || '#c68a35');

  const initial = useRef({ colorIdx, engId, trnId, tuneId, tirId, tboId, frameId, bodyId, roofLightbarId, liveryId, frontAttachmentId, rearAttachmentId });
  const reset = () => {
    const i = initial.current;
    setCustomHex(null);
    setColorIdx(i.colorIdx); setEngId(i.engId); setTrnId(i.trnId); setTuneId(i.tuneId); setTirId(i.tirId); setTboId(i.tboId);
    setFrameId(i.frameId); setBodyId(i.bodyId);
    setRoofLightbarId(i.roofLightbarId); setLiveryId(i.liveryId); setFrontAttachmentId(i.frontAttachmentId); setRearAttachmentId(i.rearAttachmentId);
  };

  const apply = () => {
    configDrafts.delete(veh.id);
    onApply({
      color: selColor ?? undefined,
      roofLightbarId: activeLightbarId,
      liveryId: activeLiveryId,
      frontAttachmentId: activeFrontAttachmentId,
      rearAttachmentId: activeRearAttachmentId,
      powertrain: {
        engineId: engId || undefined,
        transmissionId: trnId || undefined,
        tuneId: tuneId || undefined,
        tireSetId: tirId || undefined,
        turboKitId: factoryTurbo ? factoryTurbo.id : (pickedTbo && pickedTbo.id !== 'trb_none' ? pickedTbo.id : 'trb_none'),
        frameId: pickedFrame?.id,
        bodyId: pickedBody?.id
      }
    });
  };

  /* what differs from the car as it stands now */
  const was = initial.current;
  const diff = {
    paint: !!customHex || colorIdx !== was.colorIdx,
    engine: engId !== was.engId,
    trn: trnId !== was.trnId,
    tune: tuneId !== was.tuneId,
    tires: tirId !== was.tirId,
    turbo: tboId !== was.tboId,
    frame: frameId !== was.frameId,
    body: bodyId !== was.bodyId,
    lightbar: roofLightbarId !== was.roofLightbarId,
    livery: liveryId !== was.liveryId,
    front: frontAttachmentId !== was.frontAttachmentId,
    rear: rearAttachmentId !== was.rearAttachmentId
  };
  const changes = Object.values(diff).filter(Boolean).length;
  useEffect(() => {
    const d = configDrafts.get(veh.id);
    if (!d) return;
    setColorIdx(d.colorIdx); setCustomHex(d.customHex); setEngId(d.engId); setTrnId(d.trnId); setTuneId(d.tuneId);
    setTirId(d.tirId); setTboId(d.tboId); setFrameId(d.frameId); setBodyId(d.bodyId); setRoofLightbarId(d.roofLightbarId);
    setLiveryId(d.liveryId); setFrontAttachmentId(d.frontAttachmentId); setRearAttachmentId(d.rearAttachmentId);
  }, [veh.id]);
  useEffect(() => {
    if (!changes) configDrafts.delete(veh.id);
    else configDrafts.set(veh.id, { colorIdx, customHex, engId, trnId, tuneId, tirId, tboId, frameId, bodyId, roofLightbarId, liveryId, frontAttachmentId, rearAttachmentId });
  });

  /* one selection for both the test drive and "Применить" */
  const selection = (ids: { engId: string; trnId: string; tuneId: string; tirId: string; tboId: string; frameId: string; bodyId: string }) => ({
    engineId: ids.engId || undefined,
    transmissionId: ids.trnId || undefined,
    tuneId: ids.tuneId || undefined,
    tireSetId: ids.tirId || undefined,
    turboKitId: ids.tboId || 'trb_none',
    frameId: ids.frameId || undefined,
    bodyId: ids.bodyId || undefined
  });
  /* machinery and motorcycles without a catalog entry have nothing meaningful to compare */
  const canCompare = !!(es?.engineId && es?.transmissionId);

  const isTrailerLike = (veh.type as string).startsWith('trailer_');
  const name = entry ? entry.nameRu : (veh.nameRu || veh.type);

  const foot = isTrailerLike ? null : (
    <div className="row2">
      <button type="button" className="btn btn-s" style={{ height: 40, padding: '0 14px', fontSize: 14 }} disabled={changes === 0} onClick={reset}><RotateCcw width={15} height={15} />Сброс</button>
      <button type="button" className="btn btn-p" style={{ flex: 1, height: 40, fontSize: 15 }} disabled={changes === 0} onClick={apply}><Check width={16} height={16} strokeWidth={3} />{changes ? `Применить (${changes})` : 'Нет изменений'}</button>
    </div>
  );

  return (
    <Panel title="Конфигуратор" sub={name} HeaderIcon={Palette} onClose={onClose} fl foot={foot}>
      {isTrailerLike ? (
        <div className="note" style={{ marginTop: 24 }}>Прицеп не имеет силовой части</div>
      ) : (
        <>
          <div className="pvbox" style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6, padding: 6, borderRadius: 10, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', flex: 'none' }}>
            <div className="cth pv" style={{ borderRadius: 7, flex: 'none', position: 'relative' }}>
              <VehiclePreviewCanvas
                carType={veh.type}
                color={previewColor}
                roofColor={selColor?.roofHex || undefined}
                frameId={pickedFrame?.id}
                bodyId={pickedBody?.id}
                roofLightbarId={activeLightbarId}
                liveryId={activeLiveryId}
                frontAttachmentId={activeFrontAttachmentId}
                rearAttachmentId={activeRearAttachmentId}
                engineId={pickedEng?.id || es?.engineId}
                turboKitId={factoryTurbo ? factoryTurbo.id : tboId}
                hoodOpen={previewHoodOpen}
                width={360}
                height={112}
                fill
                showPedestal={false}
              />
            </div>
            <div style={{ minWidth: 0 }}>
              <div className="pvhead" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ width: 10, height: 10, borderRadius: '50%', background: previewColor, border: '1px solid rgba(255,255,255,0.35)', flex: 'none' }} />
                <span style={{ fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', flex: 1, minWidth: 0 }}>
                  {selColor ? selColor.name : 'Текущая окраска'}
                </span>
                {!veh.type.startsWith('moto_') && (
                  <button
                    type="button"
                    onClick={() => setPreviewHoodOpen((v) => !v)}
                    className="hoodbtn"
                    style={{
                      flex: 'none',
                      padding: '2px 7px',
                      borderRadius: 6,
                      fontSize: 11,
                      fontWeight: 600,
                      border: `1px solid ${previewHoodOpen ? '#c9922b' : 'rgba(255,255,255,0.16)'}`,
                      background: previewHoodOpen ? 'rgba(201,146,43,0.22)' : 'rgba(255,255,255,0.05)',
                      color: previewHoodOpen ? '#f0c264' : '#cfcbc1',
                      cursor: 'pointer',
                      whiteSpace: 'nowrap'
                    }}
                  >
                    {previewHoodOpen ? 'Закр. капот' : 'Откр. капот'}
                  </button>
                )}
              </div>
              {(pickedFrame || pickedBody) && (
                <div className="mut" style={{ fontSize: 12, marginTop: 3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {[pickedFrame?.wheelFormula, pickedBody && (pickedBody.id === 'body_none' ? 'Голая рама' : pickedBody.nameRu)].filter(Boolean).join(' · ')}
                </div>
              )}
              <div className="mut pvline" style={{ fontSize: 11.5, marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {pickedEng ? pickedEng.nameRu : 'Штатный ДВС'} · {pickedTrn ? pickedTrn.nameRu : 'Штатная КПП'}
              </div>
            </div>
          </div>

          {canCompare && (
            <PerfCompare type={veh.type} current={selection(was)} next={selection({ engId, trnId, tuneId, tirId, tboId, frameId, bodyId })} />
          )}

          <div className="tree">
            {isTruck && pickedFrame && (
              <Node
                id="chassis"
                changed={diff.frame || diff.body}
                n="Рама и кузов"
                v={`${pickedFrame.wheelFormula} · ${pickedBody?.id === 'body_none' ? 'Голая рама' : (pickedBody?.nameRu || 'Голая рама')}`}
                openIds={openIds}
                toggle={toggle}
              >
                <Node id="frame" n="Рама шасси" changed={diff.frame} v={`${pickedFrame.modelCode} (${pickedFrame.wheelFormula})`} openIds={openIds} toggle={toggle}>
                  {framePool.map((f) => (
                    <Opt
                      key={f.id}
                      on={f.id === pickedFrame.id}
                      onClick={() => setFrameId(f.id)}
                      title={f.nameRu}
                      sub={`${f.wheelFormula} · ${f.frameLengthMm} мм · г/п ${(f.payloadCapacityKg / 1000).toFixed(1)} т · ${f.massKg} кг`}
                    />
                  ))}
                </Node>
                <Node id="body" n="Кузов (модификатор рамы)" changed={diff.body} v={pickedBody ? (pickedBody.id === 'body_none' ? 'Голая рама' : pickedBody.nameRu) : 'Голая рама'} openIds={openIds} toggle={toggle}>
                  {bodyPool.map((b) => (
                    <Opt
                      key={b.id}
                      on={pickedBody?.id === b.id}
                      onClick={() => setBodyId(b.id)}
                      title={b.nameRu}
                      sub={b.id === 'body_none' ? 'Без надстройки' : `${b.requiredMounts.map(m => MOUNT_TYPE_LABELS_RU[m]).join(' / ')} · +${b.massKg} кг`}
                    />
                  ))}
                </Node>
              </Node>
            )}
            <Node id="paint" n="Окраска" changed={diff.paint} v={selColor ? selColor.name : 'Текущая'} openIds={openIds} toggle={toggle}>
              <div className="lf">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <span className="lbl" style={{ margin: 0 }}>Палитра ({colorList.length} цв.)</span>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#e0ab45', cursor: 'pointer', fontWeight: 600 }}>
                    <span>Свой цвет</span>
                    <input
                      type="color"
                      value={previewColor.startsWith('#') && previewColor.length === 7 ? previewColor : '#c68a35'}
                      onChange={(e) => setCustomHex(e.target.value)}
                      style={{ width: 22, height: 22, padding: 0, border: '1px solid rgba(255,255,255,0.25)', borderRadius: 6, background: 'none', cursor: 'pointer' }}
                    />
                  </label>
                </div>
                {colorList.length > 0 && (
                  <div className="sw">
                    {colorList.map((cl, i) => (
                      <button
                        key={cl.hex + i}
                        type="button"
                        className={!customHex && colorIdx === i ? 'on' : ''}
                        title={cl.name}
                        aria-label={cl.name}
                        style={{ background: cl.hex }}
                        onClick={() => { setCustomHex(null); setColorIdx(i); }}
                      />
                    ))}
                  </div>
                )}
              </div>
            </Node>
            {canApplyLivery && (
              <Node id="livery" n="Наклейки кузова" changed={diff.livery} v={activeLiverySpec.shortNameRu} openIds={openIds} toggle={toggle}>
                {VEHICLE_LIVERY_OPTIONS.map((opt) => (
                  <Opt
                    key={opt.id}
                    on={activeLiveryId === opt.id}
                    onClick={() => setLiveryId(opt.id)}
                    title={opt.nameRu}
                    sub={opt.descRu}
                  />
                ))}
              </Node>
            )}
            {canMountFrontAttachment && (
              <Node id="frontAttach" n="Передняя навеска" changed={diff.front} v={activeFrontAttachmentSpec.shortNameRu} openIds={openIds} toggle={toggle}>
                {FRONT_ATTACHMENT_OPTIONS.map((opt) => (
                  <Opt
                    key={opt.id}
                    on={activeFrontAttachmentId === opt.id}
                    onClick={() => setFrontAttachmentId(opt.id)}
                    title={opt.nameRu}
                    sub={opt.descRu}
                  />
                ))}
              </Node>
            )}
            {canMountRearAttachment && (
              <Node id="rearAttach" n="Задняя навеска" changed={diff.rear} v={activeRearAttachmentSpec.shortNameRu} openIds={openIds} toggle={toggle}>
                {REAR_ATTACHMENT_OPTIONS.map((opt) => (
                  <Opt
                    key={opt.id}
                    on={activeRearAttachmentId === opt.id}
                    onClick={() => setRearAttachmentId(opt.id)}
                    title={opt.nameRu}
                    sub={opt.descRu}
                  />
                ))}
              </Node>
            )}
            {canMountLightbar && (
              <Node id="lightbar" n="Люстра / мигалка" changed={diff.lightbar} v={activeLightbarSpec.shortNameRu} openIds={openIds} toggle={toggle}>
                {ROOF_LIGHTBAR_OPTIONS.map((opt) => (
                  <Opt
                    key={opt.id}
                    on={activeLightbarId === opt.id}
                    onClick={() => setRoofLightbarId(opt.id)}
                    title={opt.nameRu}
                    sub={opt.descRu}
                  />
                ))}
              </Node>
            )}
            <Node id="pt" n="Силовая часть" changed={diff.engine || diff.trn || diff.tune || diff.tires || diff.turbo} v={`${pickedEng ? pickedEng.nameRu : 'Заводской'} · ${pickedTrn ? pickedTrn.nameRu : 'заводская КПП'}`} openIds={openIds} toggle={toggle}>
              <Node id="eng" n="Двигатель" changed={diff.engine} v={pickedEng ? pickedEng.nameRu : 'Текущий'} openIds={openIds} toggle={toggle}>
                {engPool.map((e) => (
                  <Opt key={e.id} on={e.id === engId} onClick={() => setEngId(e.id)} title={e.nameRu} sub={`${FUEL_LABEL[e.fuel] || e.fuel}${e.turbo ? ' · наддув' : ''}`} />
                ))}
              </Node>
              <Node id="trn" n="Коробка передач" changed={diff.trn} v={pickedTrn ? pickedTrn.nameRu : 'Текущая'} openIds={openIds} toggle={toggle}>
                {trnPool.map((t) => (
                  <Opt key={t.id} on={t.id === trnId} onClick={() => setTrnId(t.id)} title={t.nameRu} sub={gearboxSummary(t)} />
                ))}
              </Node>
              <Node id="turbo" changed={diff.turbo} n="Наддув" v={factoryTurbo ? factoryTurbo.nameRu + ' (штатный)' : (pickedTbo && pickedTbo.id !== 'trb_none' ? pickedTbo.nameRu : 'Без наддува')} openIds={openIds} toggle={toggle}>
                {factoryTurbo ? (
                  <div className="lf mut" style={{ fontSize: 13 }}>Штатный наддув двигателя, замена недоступна</div>
                ) : (
                  TURBO_KITS.map((k) => (
                    <Opt key={k.id} on={k.id === tboId} onClick={() => setTboId(k.id)} title={k.nameRu} sub={k.id === 'trb_none' ? undefined : `+${Math.round(k.boostMax * 100)}% тяги`} />
                  ))
                )}
              </Node>
              <Node id="tune" changed={diff.tune} n="Прошивка ЭБУ" v={pickedTune ? pickedTune.nameRu : 'Текущая'} openIds={openIds} toggle={toggle}>
                {tunePool.map((t) => (
                  <Opt key={t.id} on={t.id === tuneId} onClick={() => setTuneId(t.id)} title={t.nameRu} sub={t.chipLevel > 0 ? `Чип ${t.chipLevel}` : undefined} />
                ))}
              </Node>
              <Node id="tir" changed={diff.tires} n="Шины" v={pickedTir ? pickedTir.nameRu : 'Текущие'} openIds={openIds} toggle={toggle}>
                {tirPool.map((t) => (
                  <Opt key={t.id} on={t.id === tirId} onClick={() => setTirId(t.id)} title={t.nameRu} sub={t.isStudded ? 'Шипы' : t.isOffroad ? 'Внедорожные' : t.isSemiSlick ? 'Полуслик' : undefined} />
                ))}
              </Node>
            </Node>
          </div>
        </>
      )}
    </Panel>
  );
};
