/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import vehicleCss from './vehicleSelect.css?inline';
import { ShadowHost, attachStageFit } from './ShadowHost';
import { useTopmostEscape } from './gameUi';
import { VehiclePreviewCanvas } from './VehiclePreviewCanvas';
import { VEHICLE_CATALOG, type VehicleCatalogEntry, type VehicleCategory } from '../vehicleCatalog';
import { refreshModCatalogs } from '../mods/modSession';
import { onModsChanged } from '../mods/modStorage';
import { CAR_CONFIGS, getVehicleDriveType } from '../vehicleHelpers';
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
  MOUNT_TYPE_LABELS_RU,
  getFactoryPowertrain,
  pickPowertrain
} from '../powertrainVariants';
import { VEHICLE_TRIMS, type VehicleTrim } from '../vehicleTrims';
import { SPAWN_LOCATIONS, type SpawnLocation } from '../spawnLocations';
import type { FrontAttachmentId, RearAttachmentId, RoofLightbarId, VehicleLiveryId } from '../types';
import {
  ROOF_LIGHTBAR_OPTIONS,
  VEHICLE_LIVERY_OPTIONS,
  FRONT_ATTACHMENT_OPTIONS,
  REAR_ATTACHMENT_OPTIONS,
  isRoofLightbarSupported,
  isVehicleLiverySupported,
  isFrontAttachmentSupported,
  isRearAttachmentSupported,
  getRoofLightbarSpec,
  getVehicleLiverySpec,
  getFrontAttachmentSpec,
  getRearAttachmentSpec
} from '../vehicleAppearanceModifiers';

export interface PowertrainSelection {
  engineId?: string;
  transmissionId?: string;
  tuneId?: string;
  tireSetId?: string;
  turboKitId?: string;
  frameId?: string;
  bodyId?: string;
}

export interface VehicleSelectResult {
  spawnId: string;
  saveName: string;
  vehicleType: string;
  vehicleColor: string;
  roofLightbarId?: RoofLightbarId;
  liveryId?: VehicleLiveryId;
  frontAttachmentId?: FrontAttachmentId;
  rearAttachmentId?: RearAttachmentId;
  powertrain?: PowertrainSelection;
  /** Только для ingame: сесть за руль или поставить рядом */
  enter?: boolean;
}

interface VehicleSelectProps {
  /** Каталог открыт из игры: без выбора точки старта */
  ingame?: boolean;
  defaultSpawnId?: string;
  spawnLocations?: SpawnLocation[];
  onBack: () => void;
  onStart: (result: VehicleSelectResult) => void;
}

/* ------------------------------------------------------------------ */
/* real data helpers                                                   */
/* ------------------------------------------------------------------ */

const FILTERS: { id: 'all' | VehicleCategory; label: string }[] = [
  { id: 'all', label: 'Все авто' },
  { id: 'passenger', label: 'Легковые' },
  { id: 'sport', label: 'Спорт' },
  { id: 'suv', label: '4x4' },
  { id: 'commercial', label: 'Грузовые' },
  { id: 'special', label: 'Спецтехника' },
  { id: 'bus', label: 'Автобусы' }
];
const TR_LABEL = { AUTO: 'Автомат', MANUAL: 'Механика' } as const;
const SPAWN_CAT: Record<string, string> = { city: 'Город', highway: 'Трасса', nature: 'Природа', mountain: 'Горы', industrial: 'Промзона' };
const FUEL_LABEL: Record<string, string> = { ai92: 'АИ-92', ai95: 'АИ-95', ai98: 'АИ-98', ai100: 'АИ-100', diesel: 'ДТ' };

const transmissionOf = (c: VehicleCatalogEntry) => TR_LABEL[CAR_CONFIGS[c.type]?.transmission || 'AUTO'];
const driveOf = (c: VehicleCatalogEntry) => getVehicleDriveType(c.type);
const shortSpawn = (name: string) => name.split('(')[0].trim();

const chev = (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#a29e93" strokeWidth="2.6"><path d="M9 5l7 7-7 7" /></svg>
);

const Car: React.FC<{ c: VehicleCatalogEntry; color: string; roof?: string; frameId?: string; bodyId?: string; roofLightbarId?: RoofLightbarId; liveryId?: VehicleLiveryId; frontAttachmentId?: FrontAttachmentId; rearAttachmentId?: RearAttachmentId; engineId?: string; turboKitId?: string; hoodOpen?: boolean; w: number; h: number }> = ({ c, color, roof, frameId, bodyId, roofLightbarId, liveryId, frontAttachmentId, rearAttachmentId, engineId, turboKitId, hoodOpen, w, h }) => (
  <VehiclePreviewCanvas carType={c.type} color={color} roofColor={roof || color} frameId={frameId} bodyId={bodyId} roofLightbarId={roofLightbarId} liveryId={liveryId} frontAttachmentId={frontAttachmentId} rearAttachmentId={rearAttachmentId} engineId={engineId} turboKitId={turboKitId} hoodOpen={hoodOpen} width={w} height={h} showPedestal={false} />
);

/* tree pieces live at module level so their DOM survives re-renders (keeps the expand animation) */
const TreeCtx = React.createContext<{ open: Record<string, boolean>; toggle: (id: string) => void }>({ open: {}, toggle: () => {} });

const Node: React.FC<{ id: string; n: string; v: string; children: React.ReactNode }> = ({ id, n, v, children }) => {
  const { open, toggle } = React.useContext(TreeCtx);
  return (
    <div className={'nd' + (open[id] ? ' on' : '')}>
      <button className="nh" aria-expanded={!!open[id]} onClick={() => toggle(id)}>{chev}<span className="cn">{n}</span><span className="v">{v}</span></button>
      <div className="nb"><div className="ni"><div className="nc">{children}</div></div></div>
    </div>
  );
};

const Fact: React.FC<{ l: string; v: string }> = ({ l, v }) => (<div className="lf tr"><span>{l}</span><b>{v}</b></div>);

/* ------------------------------------------------------------------ */
/* component                                                           */
/* ------------------------------------------------------------------ */

export const VehicleSelect: React.FC<VehicleSelectProps> = ({ ingame, defaultSpawnId, spawnLocations, onBack, onStart }) => {
  const activeSpawnLocations = spawnLocations && spawnLocations.length > 0 ? spawnLocations : SPAWN_LOCATIONS;
  const [filt, setFilt] = useState<'all' | VehicleCategory>('all');
  const [catalogTick, setCatalogTick] = useState(0);
  const [query, setQuery] = useState('');
  const [byPower, setByPower] = useState(false);
  const [view, setView] = useState<'cars' | 'cfgs'>('cars');
  const [pvHoodOpen, setPvHoodOpen] = useState(false);
  const [ci, setCi] = useState(0);        // index in VEHICLE_CATALOG
  const [color, setColor] = useState(0);  // index in the vehicle's colours
  const [customHex, setCustomHex] = useState<string | null>(null);
  const [spawn, setSpawn] = useState(() => {
    if (defaultSpawnId) {
      const idx = activeSpawnLocations.findIndex(s => s.id === defaultSpawnId);
      return idx >= 0 ? idx : 0;
    }
    return 0;
  });
  const [open, setOpen] = useState<Record<string, boolean>>({ look: true, paint: true });
  const [animate, setAnimate] = useState(true);
  // --- Powertrain & Chassis configurator selections ---
  const [pwEng, setPwEng] = useState<string | null>(null);
  const [pwTrn, setPwTrn] = useState<string | null>(null);
  const [pwTune, setPwTune] = useState<string | null>(null);
  const [pwTire, setPwTire] = useState<string | null>(null);
  const [pwTurbo, setPwTurbo] = useState<string | null>(null);
  const [pwFrame, setPwFrame] = useState<string | null>(null);
  const [pwBody, setPwBody] = useState<string | null>(null);
  const [roofLightbarId, setRoofLightbarId] = useState<RoofLightbarId>('none');
  const [liveryId, setLiveryId] = useState<VehicleLiveryId>('none');
  const [frontAttachmentId, setFrontAttachmentId] = useState<FrontAttachmentId>('none');
  const [rearAttachmentId, setRearAttachmentId] = useState<RearAttachmentId>('none');
  const gmRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => attachStageFit(() => wrapRef.current, () => gmRef.current), []);
  useEffect(() => { const t = window.setTimeout(() => setAnimate(false), 900); return () => window.clearTimeout(t); }, []);
  useEffect(() => {
    let alive = true;
    void refreshModCatalogs().then(() => { if (alive) setCatalogTick(t => t + 1); });
    const off = onModsChanged(() => { void refreshModCatalogs().then(() => { if (alive) setCatalogTick(t => t + 1); }); });
    return () => { alive = false; off(); };
  }, []);

  const vis = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = VEHICLE_CATALOG
      .map((c, i) => ({ c, i }))
      .filter(({ c }) => (filt === 'all' || c.category === filt)
        && (!q || c.nameRu.toLowerCase().includes(q) || c.brand.toLowerCase().includes(q) || c.classType.toLowerCase().includes(q)));
    // прицепы без мотора: при сортировке по мощности уходят в конец
    const hp = (c: VehicleCatalogEntry) => (c.type.startsWith('trailer_') ? 0 : c.powerHp);
    return byPower ? list.sort((a, b) => hp(b.c) - hp(a.c)) : list;
  }, [filt, query, catalogTick, byPower]);

  // keep the selection inside the filtered list (like the mock-up does)
  useEffect(() => {
    if (view === 'cars' && vis.length > 0 && !vis.some(v => v.i === ci)) { setCi(vis[0].i); setColor(0); setCustomHex(null); }
  }, [vis, view, ci]);

  const car = VEHICLE_CATALOG[ci];
  const colors = car.colors;
  const col = colors[Math.min(color, colors.length - 1)];
  const colHex = customHex || col.hex;
  const colRoof = customHex || col.roofHex || col.hex;
  const colLabel = customHex ? `Свой (${customHex.toUpperCase()})` : col.name;
  const loc = activeSpawnLocations[spawn] || activeSpawnLocations[0];

  /* ---------- configurable truck frame & body options ---------- */
  const isTruck = isConfigurableTruckType(car.type);
  const framePool = useMemo(() => getCompatibleFramesForTruck(car.type), [car.type]);
  const pickedFrame = useMemo(
    () => (isTruck ? (framePool.find(f => f.id === pwFrame) || getDefaultFrameForTruck(car.type)) : null),
    [isTruck, framePool, pwFrame, car.type]
  );
  const bodyPool = useMemo(
    () => (pickedFrame ? getCompatibleBodiesForFrame(pickedFrame, car.type) : []),
    [pickedFrame, car.type]
  );
  const pickedBody = useMemo(
    () => (isTruck ? (bodyPool.find(b => b.id === pwBody) || bodyPool[0] || null) : null),
    [isTruck, bodyPool, pwBody]
  );

  const drive = pickedFrame ? pickedFrame.wheelFormula : driveOf(car);
  const totalWeightKg = pickedFrame ? (pickedFrame.massKg + (pickedBody ? pickedBody.massKg : 0)) : car.weightKg;

  // Reset incompatible body if the user switches to a frame that doesn't support it
  useEffect(() => {
    if (pickedFrame && pwBody && !bodyPool.some(b => b.id === pwBody)) {
      setPwBody('body_none');
    }
  }, [pickedFrame, pwBody, bodyPool]);

  /* ---------- cascading powertrain options ---------- */
  const pwCat = getVehiclePowertrainCategory(car.type);
  // невыбранная деталь берётся из заводской сборки, а не случайно
  const factory = useMemo(() => getFactoryPowertrain(car.type), [car.type, catalogTick]);
  const engPool = useMemo(() => ENGINE_VARIANTS.filter(e => e.cats.includes(pwCat) || e.id === factory.engineId), [pwCat, factory]);
  const pickedEng = engPool.find(e => e.id === (pwEng ?? factory.engineId)) || engPool[0] || null;
  const trnPool = useMemo(() => TRANSMISSION_VARIANTS.filter(t => t.cats.includes(pwCat) || t.id === factory.transmissionId), [pwCat, factory]);
  const pickedTrn = trnPool.find(t => t.id === (pwTrn ?? factory.transmissionId)) || trnPool[0] || null;
  const tunePool = useMemo(() => TUNE_VARIANTS.filter(t => {
    if (t.requiresTurbo && !(pickedEng ? pickedEng.turbo : false)) return false;
    if (pickedEng) {
      if (pickedEng.fuel === 'diesel') return t.id === 'tune_stock' || !!t.isDieselTune;
      if (t.isDieselTune || t.id === 'tune_agricultural') return false;
    } else if (t.isDieselTune) {
      // без выбранного двигателя дизельные карты и агро не предлагать
      return !!(t.cats && (pwCat === 'truck' || pwCat === 'tractor' || pwCat === 'machinery') && t.cats.includes(pwCat));
    }
    return !t.cats || t.cats.includes(pwCat);
  }), [pickedEng, pwCat]);
  const pickedTune = tunePool.find(t => t.id === pwTune) || tunePool.find(t => t.id === factory.tuneId) || null;
  const tirePool = useMemo(() => TIRE_SETS.filter(t => !t.cats || t.cats.includes(pwCat)), [pwCat]);
  const pickedTire = tirePool.find(t => t.id === (pwTire ?? factory.tireSetId)) || tirePool[0] || null;
  const factoryTurbo = pickedEng?.turbo || null;
  const pickedTurbo = TURBO_KITS.find(k => k.id === pwTurbo) || null;

  // Мощность: паспортная для заводской сборки, дальше по тем же множителям, что считает физика
  const factoryEng = engPool.find(e => e.id === factory.engineId) || engPool[0];
  const activeTurbo = factoryTurbo || pickedTurbo;
  const hpOf = (engineId: string, tuneId: string, turboId: string | null) => {
    const e = engPool.find(x => x.id === engineId);
    if (!e || !factoryEng) return car.powerHp;
    const boost = (e.turbo || TURBO_KITS.find(k => k.id === turboId))?.boostMax ?? 0;
    const tune = TUNE_VARIANTS.find(t => t.id === tuneId)?.powerMult ?? 1;
    const ratio = (e.powerMult * tune * (1 + boost)) / (factoryEng.powerMult * (1 + (factoryEng.turbo?.boostMax ?? 0)));
    return Math.abs(ratio - 1) < 0.005 ? car.powerHp : Math.round(car.powerHp * ratio);
  };
  const hpText = (engineId: string, tuneId: string, turboId: string | null) => {
    const hp = hpOf(engineId, tuneId, turboId);
    return hp === car.powerHp ? `${hp} л.с.` : `≈${hp} л.с.`;
  };
  const powerText = hpText(pickedEng?.id ?? '', pickedTune?.id ?? 'tune_stock', activeTurbo?.id ?? null);
  const gearboxText = pickedTrn ? pickedTrn.nameRu : transmissionOf(car);
  // оценка мощности с выбранным двигателем (для списка), с заводским наддувом и стоковой прошивкой
  const engineHp = (e: typeof engPool[number]) => Math.round(
    car.powerHp * (e.powerMult * (1 + (e.turbo?.boostMax ?? 0))) / (factoryEng.powerMult * (1 + (factoryEng.turbo?.boostMax ?? 0)))
  );
  const engByPower = [...engPool].sort((a, b) => engineHp(b) - engineHp(a));
  const maxParts = () => {
    const bigKit = TURBO_KITS.reduce((a, b) => (b.boostMax > a.boostMax ? b : a));
    let best: { score: number; eng: string; tune: string; turbo: string | null } | null = null;
    for (const e of engPool) {
      const turbo = e.turbo || bigKit;
      for (const t of TUNE_VARIANTS) {
        if (t.cats && !t.cats.includes(pwCat)) continue;
        if ((e.fuel === 'diesel') !== !!t.isDieselTune && t.id !== 'tune_stock') continue;
        const score = e.powerMult * t.powerMult * (1 + turbo.boostMax);
        if (!best || score > best.score) best = { score, eng: e.id, tune: t.id, turbo: e.turbo ? null : turbo.id };
      }
    }
    return best;
  };
  const isTrailer = car.type.startsWith('trailer_');
  const top = isTrailer ? null : maxParts();
  const trims = ([
    { id: 'factory', nameRu: 'Заводская', noteRu: 'Как машина сходит с завода' },
    ...(VEHICLE_TRIMS[car.type] || []),
    ...(top ? [{ id: 'max', nameRu: 'Максимум', noteRu: 'Самый сильный мотор, наддув и прошивка. Греется и ест больше', engineId: top.eng, tuneId: top.tune, turboKitId: top.turbo ?? undefined }] : []),
  ] as VehicleTrim[]).map(t => ({
    ...t,
    eng: t.engineId ?? factory.engineId,
    trn: t.transmissionId ?? factory.transmissionId,
    tune: t.tuneId ?? factory.tuneId,
    tire: t.tireSetId ?? factory.tireSetId,
    turbo: t.turboKitId ?? null,
    livery: t.liveryId ?? ('none' as VehicleLiveryId),
    lightbar: t.lightbarId ?? ('none' as RoofLightbarId),
  }));
  const trimIndex = trims.findIndex(t => t.eng === pickedEng?.id && t.trn === pickedTrn?.id && t.tune === pickedTune?.id
    && t.tire === pickedTire?.id && (factoryTurbo ? true : t.turbo === (pickedTurbo && pickedTurbo.id !== 'trb_none' ? pickedTurbo.id : null))
    && t.livery === liveryId && t.lightbar === roofLightbarId);
  const applyTrim = (i: number) => {
    const t = trims[i];
    if (!t) return;
    setPwEng(t.eng); setPwTrn(t.trn); setPwTune(t.tune); setPwTire(t.tire); setPwTurbo(t.turbo);
    setLiveryId(t.livery); setRoofLightbarId(t.lightbar);
  };
  const randomBuild = () => {
    const r = pickPowertrain(car.type);
    setPwEng(r.engine.id); setPwTrn(r.transmission.id); setPwTune(r.tune.id); setPwTire(r.tires.id);
    setPwTurbo(!r.engine.turbo && r.turboKit ? r.turboKit.id : null);
  };

  const canMountLightbar = isRoofLightbarSupported(car.type);
  const canApplyLivery = isVehicleLiverySupported(car.type);
  const canMountFrontAttachment = isFrontAttachmentSupported(car.type);
  const canMountRearAttachment = isRearAttachmentSupported(car.type);
  const activeLightbarId: RoofLightbarId = canMountLightbar ? roofLightbarId : 'none';
  const activeLiveryId: VehicleLiveryId = canApplyLivery ? liveryId : 'none';
  const activeFrontAttachmentId: FrontAttachmentId = canMountFrontAttachment ? frontAttachmentId : 'none';
  const activeRearAttachmentId: RearAttachmentId = canMountRearAttachment ? rearAttachmentId : 'none';
  const activeLightbarSpec = getRoofLightbarSpec(activeLightbarId);
  const activeLiverySpec = getVehicleLiverySpec(activeLiveryId);
  const activeFrontAttachmentSpec = getFrontAttachmentSpec(activeFrontAttachmentId);
  const activeRearAttachmentSpec = getRearAttachmentSpec(activeRearAttachmentId);

  // выбор сбрасывается при смене автомобиля (каскад несовместим)
  useEffect(() => {
    setPwEng(null); setPwTrn(null); setPwTune(null); setPwTire(null); setPwTurbo(null);
    setPwFrame(null); setPwBody(null); setCustomHex(null);
    setRoofLightbarId('none'); setLiveryId('none'); setFrontAttachmentId('none'); setRearAttachmentId('none');
  }, [car.type]);
  // если у двигателя штатный наддув — ручной выбор турбо недоступен
  useEffect(() => {
    if (factoryTurbo) setPwTurbo(null);
  }, [factoryTurbo]);

  const powertrainSelection = (): PowertrainSelection => ({
    engineId: pickedEng?.id,
    transmissionId: pickedTrn?.id,
    tuneId: pickedTune?.id,
    tireSetId: pickedTire?.id,
    turboKitId: factoryTurbo ? factoryTurbo.id : (pickedTurbo && pickedTurbo.id !== 'trb_none' ? pickedTurbo.id : undefined),
    frameId: pickedFrame?.id,
    bodyId: pickedBody?.id
  });

  const setCar = (i: number) => { setCi(i); setColor(0); setCustomHex(null); };
  const drill = (i: number) => { setCar(i); setAnimate(true); setView('cfgs'); };
  const back = () => {
    if (view === 'cfgs') { setAnimate(true); setView('cars'); }
    else onBack();
  };
  const reset = () => {
    setColor(0); setCustomHex(null);
    setPwEng(null); setPwTrn(null); setPwTune(null); setPwTire(null); setPwTurbo(null);
    setPwFrame(null); setPwBody(null);
    setRoofLightbarId('none'); setLiveryId('none'); setFrontAttachmentId('none'); setRearAttachmentId('none');
  };
  const pick = (enter = true) => onStart({
    enter,
    spawnId: loc.id, saveName: 'Свободная езда: ' + car.nameRu, vehicleType: car.type, vehicleColor: colHex,
    roofLightbarId: activeLightbarId !== 'none' ? activeLightbarId : undefined,
    liveryId: activeLiveryId !== 'none' ? activeLiveryId : undefined,
    frontAttachmentId: activeFrontAttachmentId !== 'none' ? activeFrontAttachmentId : undefined,
    rearAttachmentId: activeRearAttachmentId !== 'none' ? activeRearAttachmentId : undefined,
    powertrain: powertrainSelection()
  });

  useTopmostEscape(back);

  // scroll the selected card into view while moving with the arrows
  useEffect(() => {
    if (view !== 'cars') return;
    const el = gmRef.current?.querySelector<HTMLElement>('[data-car="' + ci + '"]');
    el?.scrollIntoView({ block: 'nearest' });
  }, [ci, view]);

  /* ---------- keyboard ---------- */
  const latest = useRef({ view, vis, ci, trimIndex, trimCount: trims.length, applyTrim, drill, pick });
  latest.current = { view, vis, ci, trimIndex, trimCount: trims.length, applyTrim, drill, pick };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const L = latest.current;
      const gm = gmRef.current;
      const rn = gm?.getRootNode() as ShadowRoot | undefined;
      const active = rn?.activeElement as HTMLElement | null | undefined;
      if (active && (active.tagName === 'INPUT' || active.tagName === 'SELECT' || active.getAttribute('role') === 'slider')) return;
      const step = ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -4, ArrowDown: 4 } as Record<string, number>)[e.key];
      if (step) {
        e.preventDefault();
        if (L.view === 'cars') {
          const p = L.vis.findIndex(v => v.i === L.ci) + step;
          if (p >= 0 && p < L.vis.length) { setCi(L.vis[p].i); setColor(0); setCustomHex(null); }
        } else {
          const q = L.trimIndex < 0 ? 0 : L.trimIndex + step;
          if (q >= 0 && q < L.trimCount) L.applyTrim(q);
        }
      } else if (e.key === 'Enter' && !(active && active.closest('button'))) {
        if (L.view === 'cars') { if (L.vis.some(v => v.i === L.ci)) L.drill(L.ci); } else L.pick();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  /* ---------- tree ---------- */
  const TOP_GROUPS = ['chassis', 'pt', 'look', 'spec', 'spawn'];
  const CHASSIS_SUB = ['frame', 'body'];
  const PT_SUB = ['eng', 'trn', 'tune', 'turbo', 'tire'];
  const LOOK_SUB = ['paint', 'livery', 'lightbar'];
  const toggle = (id: string) => setOpen(o => {
    const willOpen = !o[id];
    const next = { ...o, [id]: willOpen };
    if (willOpen) {
      if (TOP_GROUPS.includes(id)) {
        for (const k of TOP_GROUPS) if (k !== id) next[k] = false;
      } else if (CHASSIS_SUB.includes(id)) {
        for (const k of CHASSIS_SUB) if (k !== id) next[k] = false;
      } else if (PT_SUB.includes(id)) {
        for (const k of PT_SUB) if (k !== id) next[k] = false;
      } else if (LOOK_SUB.includes(id)) {
        for (const k of LOOK_SUB) if (k !== id) next[k] = false;
      }
    }
    return next;
  });

  const rz = animate ? ' rise' : '';

  return (
    <ShadowHost css={vehicleCss} zIndex={52}>
      <TreeCtx.Provider value={{ open, toggle }}>
      <div id="w" ref={wrapRef}>
        <div className="gm" id="gm" ref={gmRef}>
          <div className="a" style={{ inset: 0, background: 'linear-gradient(180deg,#17140f,#2b2218 58%,#120f0b)' }} />
          <div className="a" style={{ inset: 0, background: 'radial-gradient(900px 520px at 70% 82%,rgba(201,146,43,.34),transparent 62%)' }} />
          <svg className="a" style={{ left: 0, top: 0 }} width="1440" height="900" viewBox="0 0 1440 900" preserveAspectRatio="none"><path d="M0 700 220 590 420 680 640 570 860 690 1060 610 1260 700 1440 630V900H0Z" fill="#1a140e" opacity=".9" /><path d="M0 800 300 750 620 800 980 760 1440 810V900H0Z" fill="#0f0c09" /></svg>
          <div className="a" style={{ inset: 0, background: 'rgba(9,9,10,.5)' }} />
          <div className="a" style={{ left: 0, right: 0, top: 0, height: 140, background: 'linear-gradient(180deg,rgba(0,0,0,.5),transparent)' }} />

          <div className="top">
            <div className="row2" style={{ alignItems: 'center', gap: 16 }}>
              <button className="chip back" onClick={back} aria-label="Назад"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#e9e6df" strokeWidth="2"><path d="M15 5l-7 7 7 7" /></svg></button>
              <span className="cn ttl">Выбор автомобиля</span>
            </div>
            {view === 'cars' && (
              <div className="chip mc-search" style={{ width: 240 }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#a29e93" strokeWidth="2"><circle cx="11" cy="11" r="7" /><path d="M16 16l5 5" /></svg>
                <input value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => e.stopPropagation()} placeholder="Поиск авто..." aria-label="Поиск авто" />
              </div>
            )}
            <div className="row2" style={{ alignItems: 'center', gap: 22 }}>
              <div className="mut mc-steps" style={{ fontSize: 14, display: 'flex', alignItems: 'center', gap: 10 }}>
                <b style={{ color: view === 'cars' ? '#e0ab45' : '#a29e93' }}>1</b> Автомобиль <span style={{ width: 28, height: 1, background: 'rgba(255,255,255,.25)' }} /> <b style={{ color: view === 'cfgs' ? '#e0ab45' : '#a29e93' }}>2</b> Комплектация
              </div>
              {!ingame && <div className="chip"><span className="cth g0" style={{ width: 28, height: 28, borderRadius: 7 }} /><span className="nm" style={{ fontWeight: 500, maxWidth: 210 }}>{shortSpawn(loc.nameRu)}</span></div>}
            </div>
          </div>

          <div className="a mc-main" style={{ left: 64, top: 112, width: 880 }}>
            <div id="lh" className="mc-filters" style={{ display: 'flex', alignItems: 'center', gap: 10, height: 34, marginBottom: 20 }}>
              {view === 'cars' ? (
                <>
                  <button className={'pill' + (byPower ? ' pill-on' : '')} aria-pressed={byPower} onClick={() => setByPower(v => !v)}>Сначала мощные</button>
                  {FILTERS.map(f => (
                    <button key={f.id} className={'pill' + (f.id === filt ? ' pill-on' : '')} onClick={() => setFilt(f.id)}>{f.label}</button>
                  ))}
                </>
              ) : (
                <>
                  <button className="pill" onClick={back}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" style={{ marginRight: 6 }}><path d="M15 5l-7 7 7 7" /></svg>Автомобили</button>
                  <span className="cn" style={{ fontSize: 22, fontWeight: 700, marginLeft: 6 }}>{car.nameRu}</span>
                  <span className="mut">{trimIndex < 0 ? 'своя сборка' : 'выберите комплектацию'}</span>
                </>
              )}
            </div>
            <div id="grid" className="scroll mc-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(4,minmax(0,1fr))', gridAutoRows: 262, gap: 20, alignContent: 'start' }}>
              {view === 'cars' ? (
                vis.length === 0 ? (
                  <div className="mut" style={{ gridColumn: '1 / -1', padding: '40px 0', textAlign: 'center' }}>Ничего не найдено</div>
                ) : vis.map(({ c, i }, n) => (
                  <button key={c.type} className={'card' + rz + (i === ci ? ' card-on' : '')} data-car={i} onClick={() => drill(i)} style={{ animationDelay: Math.min(n, 12) * 40 + 'ms' }} title={c.nameRu}>
                    <div className={'cth g' + (i % 8)} style={{ height: 170 }}><div style={{ width: '84%', display: 'flex', justifyContent: 'center' }}><Car c={c} color={c.colors[0].hex} roof={c.colors[0].roofHex} w={170} h={150} /></div></div>
                    <div style={{ padding: '12px 14px' }}>
                      <div className="cn nm2" style={{ fontSize: 18, fontWeight: 700 }}>{c.nameRu}</div>
                      <div className="mut nm" style={{ fontSize: 13, marginTop: 4 }}>{c.type.startsWith('trailer_') ? c.classType : `${c.powerHp} л.с. · ${c.classType}`}</div>
                    </div>
                  </button>
                ))
              ) : trims.map((t, i) => {
                const eng = engPool.find(e => e.id === t.eng);
                const trn = trnPool.find(x => x.id === t.trn);
                const hp = isTrailer ? '' : hpText(t.eng, t.tune, t.turbo);
                return (
                  <button key={t.id} className={'card' + rz + (i === trimIndex ? ' card-on' : '')} data-cfg={t.id} aria-pressed={i === trimIndex} onClick={() => applyTrim(i)} style={{ animationDelay: Math.min(i, 12) * 40 + 'ms' }} title={t.noteRu}>
                    <div className={'cth g' + (ci % 8)} style={{ height: 134 }}><div style={{ width: '84%', display: 'flex', justifyContent: 'center' }}><Car c={car} color={colHex} roof={colRoof} frameId={pickedFrame?.id} bodyId={pickedBody?.id} roofLightbarId={canMountLightbar ? t.lightbar : 'none'} liveryId={canApplyLivery ? t.livery : 'none'} frontAttachmentId={activeFrontAttachmentId} rearAttachmentId={activeRearAttachmentId} w={170} h={124} /></div></div>
                    <div style={{ padding: '10px 14px' }}>
                      <div className="cn nm" style={{ fontSize: 18, fontWeight: 700 }}>{t.nameRu}</div>
                      {!isTrailer && <div style={{ fontSize: 15, fontWeight: 700, color: '#e0ab45', fontVariantNumeric: 'tabular-nums', marginTop: 4 }}>{hp}</div>}
                      <div className="mut nm" style={{ fontSize: 13, marginTop: 4 }}>{trn?.nameRu}</div>
                      <div className="mut nm mc-eng" style={{ fontSize: 13, marginTop: 2 }}>{eng?.nameRu}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <aside className="panel a mc-side" style={{ left: 976, top: 112, width: 400, height: 716, padding: 14, display: 'flex', flexDirection: 'column' }}>
            <div className={'cth g' + (ci % 8)} id="pvbox" style={{ height: 98, borderRadius: 9, flex: 'none', position: 'relative' }}>
              <div id="pv" style={{ width: '84%', display: 'flex', justifyContent: 'center' }}><Car c={car} color={colHex} roof={colRoof} frameId={pickedFrame?.id} bodyId={pickedBody?.id} roofLightbarId={activeLightbarId} liveryId={activeLiveryId} frontAttachmentId={activeFrontAttachmentId} rearAttachmentId={activeRearAttachmentId} engineId={pickedEng?.id} turboKitId={factoryTurbo ? factoryTurbo.id : pickedTurbo?.id} hoodOpen={pvHoodOpen} w={240} h={108} /></div>
              {!car.type.startsWith('moto_') && (
                <button
                  type="button"
                  onClick={() => setPvHoodOpen(v => !v)}
                  style={{
                    position: 'absolute',
                    right: 8,
                    bottom: 6,
                    padding: '2px 7px',
                    borderRadius: 6,
                    fontSize: 11,
                    fontWeight: 600,
                    border: `1px solid ${pvHoodOpen ? '#c9922b' : 'rgba(255,255,255,0.18)'}`,
                    background: pvHoodOpen ? 'rgba(201,146,43,0.24)' : 'rgba(15,15,18,0.72)',
                    color: pvHoodOpen ? '#f0c264' : '#cfcbc1',
                    cursor: 'pointer'
                  }}
                >
                  {pvHoodOpen ? 'Закр. капот' : 'Откр. капот'}
                </button>
              )}
            </div>
            <div style={{ padding: '10px 8px 0' }}>
              <div className="cn mut" style={{ fontSize: 11 }}>Выбранный автомобиль</div>
              <div className="cn mc-name" id="cName" style={{ fontSize: 22, fontWeight: 700, marginTop: 1, lineHeight: 1.1 }}>{car.nameRu}</div>
              <div className="mut" id="cSub" style={{ fontSize: 12.5, marginTop: 3 }}>
                {colLabel} · {powerText} · {gearboxText} · {drive}
                {pickedFrame && pickedBody ? ` · ${pickedBody.id === 'body_none' ? 'Голая рама' : pickedBody.nameRu}` : ''}
              </div>
            </div>
            {view === 'cfgs' && (
              <div className="mut mc-note" style={{ fontSize: 13, lineHeight: 1.35, padding: '8px 8px 0' }}>
                {trimIndex < 0 ? 'Своя сборка: детали выбраны вручную' : trims[trimIndex].noteRu}
              </div>
            )}
            <div className="tree" id="tree">
              {isTruck && pickedFrame && (
                <Node
                  id="chassis"
                  n="Рама и кузов"
                  v={`${pickedFrame.wheelFormula} · ${pickedBody?.id === 'body_none' ? 'Голая рама' : (pickedBody?.nameRu || 'Голая рама')}`}
                >
                  <Node id="frame" n="Рама шасси" v={`${pickedFrame.modelCode} (${pickedFrame.wheelFormula})`}>
                    <div className="lf" id="frameOpts">
                      {framePool.map(f => (
                        <button
                          key={f.id}
                          className={'opt' + (f.id === pickedFrame.id ? ' on' : '')}
                          onClick={() => setPwFrame(f.id)}
                          title={f.notes}
                          style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 3, padding: '8px 10px' }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center', gap: 8 }}>
                            <span style={{ fontWeight: 600, textAlign: 'left' }}>{f.nameRu}</span>
                            <span className="mut" style={{ fontSize: 11, whiteSpace: 'nowrap' }}>
                              {f.wheelFormula} · {f.totalWheels} кол. · г/п {(f.payloadCapacityKg / 1000).toFixed(1)} т
                            </span>
                          </div>
                          <div className="mut" style={{ fontSize: 11, textAlign: 'left', lineHeight: 1.25 }}>
                            Длина {f.frameLengthMm} мм · база {f.wheelbaseMm} · {f.tireSpecRu} · {f.massKg} кг
                          </div>
                          <div style={{ fontSize: 10.5, color: '#e0ab45', textAlign: 'left' }}>
                            Крепления: {f.mountTypes.map(m => MOUNT_TYPE_LABELS_RU[m]).join(' · ')}
                          </div>
                        </button>
                      ))}
                    </div>
                  </Node>
                  <Node id="body" n="Кузов (модификатор рамы)" v={pickedBody ? (pickedBody.id === 'body_none' ? 'Голая рама' : pickedBody.nameRu) : 'Голая рама'}>
                    <div className="lf" id="bodyOpts">
                      <div className="mut" style={{ fontSize: 11.5, padding: '2px 4px 6px' }}>
                        Доступно на раму {pickedFrame.modelCode} ({pickedFrame.wheelFormula}, г/п {(pickedFrame.payloadCapacityKg / 1000).toFixed(1)} т): {bodyPool.length} вар.
                      </div>
                      {bodyPool.map(b => (
                        <button
                          key={b.id}
                          className={'opt' + (pickedBody?.id === b.id ? ' on' : '')}
                          onClick={() => setPwBody(b.id)}
                          title={b.notes}
                          style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 2, padding: '7px 10px' }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center', gap: 8 }}>
                            <span style={{ fontWeight: 600, textAlign: 'left' }}>{b.nameRu}</span>
                            <span className="mut" style={{ fontSize: 11, whiteSpace: 'nowrap' }}>
                              {b.massKg > 0 ? `+${b.massKg} кг` : '0 кг'}
                            </span>
                          </div>
                          <div className="mut" style={{ fontSize: 11, textAlign: 'left', lineHeight: 1.25 }}>
                            {b.id === 'body_none'
                              ? 'Открытая детализированная лонжеронная рама с мостами и карданом'
                              : `Крепление: ${b.requiredMounts.map(m => MOUNT_TYPE_LABELS_RU[m]).join(' / ')} · мин. г/п ${(b.minPayloadKg / 1000).toFixed(1)} т`}
                          </div>
                        </button>
                      ))}
                    </div>
                  </Node>
                </Node>
              )}
              <Node id="pt" n="Силовая часть" v={pickedEng ? pickedEng.nameRu : '—'}>
                <button className="opt" onClick={randomBuild}><span style={{ fontWeight: 600 }}>Случайная сборка</span></button>
                <Node id="eng" n="Двигатель" v={pickedEng ? pickedEng.nameRu : 'Авто'}>
                  <div className="lf" id="engOpts">
                    {engByPower.map(e => (
                      <button key={e.id} className={'opt' + (e.id === pickedEng?.id ? ' on' : '')} onClick={() => setPwEng(e.id)} title={e.note || undefined}>
                        <span style={{ fontWeight: 600, textAlign: 'left', flexShrink: 1 }}>{e.nameRu}{e.id === factory.engineId && <span className="mut" style={{ fontSize: 11, marginLeft: 6 }}>заводской</span>}</span>
                        <span className="mut" style={{ fontSize: 12, marginLeft: 10, flex: 'none', whiteSpace: 'nowrap' }}>
                          ≈{engineHp(e)} л.с. · {FUEL_LABEL[e.fuel] || e.fuel}{e.turbo ? ' · наддув' : ''}
                        </span>
                      </button>
                    ))}
                  </div>
                </Node>
                <Node id="trn" n="Коробка передач" v={pickedTrn ? pickedTrn.nameRu : 'Авто'}>
                  <div className="lf" id="trnOpts">
                    {trnPool.map(t => (
                      <button key={t.id} className={'opt' + (t.id === pickedTrn?.id ? ' on' : '')} onClick={() => setPwTrn(t.id)} title={t.note || undefined}>
                        <span style={{ fontWeight: 600, textAlign: 'left', flexShrink: 1 }}>{t.nameRu}{t.id === factory.transmissionId && <span className="mut" style={{ fontSize: 11, marginLeft: 6 }}>заводской</span>}</span>
                        <span className="mut" style={{ fontSize: 12, marginLeft: 10, flex: 'none', whiteSpace: 'nowrap' }}>
                          {t.ratios.length - 2} передач{t.divider ? ' · делитель' : ''} · КПД {Math.round(t.efficiency * 100)}%
                        </span>
                      </button>
                    ))}
                  </div>
                </Node>
                <Node id="tune" n="Прошивка ЭБУ" v={pickedTune ? pickedTune.nameRu : (pickedEng && pickedEng.fuel === 'diesel' ? 'Дизель-авто' : 'Авто')}>
                  <div className="lf" id="tuneOpts">
                    {tunePool.map(t => (
                      <button key={t.id} className={'opt' + (t.id === pickedTune?.id ? ' on' : '')} onClick={() => setPwTune(t.id)} title={t.note || undefined}>
                        <span style={{ fontWeight: 600, textAlign: 'left', flexShrink: 1 }}>{t.nameRu}{t.id === factory.tuneId && <span className="mut" style={{ fontSize: 11, marginLeft: 6 }}>заводской</span>}</span>
                        <span className="mut" style={{ fontSize: 12, marginLeft: 10, flex: 'none', whiteSpace: 'nowrap' }}>
                          {t.powerMult >= 1 ? '+' : ''}{Math.round((t.powerMult - 1) * 100)}% тяги{t.minOctane ? ` · ${t.minOctane}-й` : ''}
                        </span>
                      </button>
                    ))}
                  </div>
                </Node>
                <Node id="turbo" n="Турбонаддув" v={factoryTurbo ? factoryTurbo.nameRu : (pickedTurbo ? pickedTurbo.nameRu : 'Без наддува')}>
                  <div className="lf" id="turboOpts">
                    {factoryTurbo ? (
                      <div className="lf ro"><div className="lbl">Штатная турбина</div><div className="seg"><span className="on">{factoryTurbo.nameRu}</span></div></div>
                    ) : (
                      <>
                        <button className={'opt' + (!pickedTurbo ? ' on' : '')} onClick={() => setPwTurbo(null)}>
                          <span style={{ fontWeight: 600 }}>Без наддува (атмо)</span>
                        </button>
                        {TURBO_KITS.filter(k => k.id !== 'trb_none').map(k => (
                          <button key={k.id} className={'opt' + (k.id === pwTurbo ? ' on' : '')} onClick={() => setPwTurbo(k.id)}>
                            <span style={{ fontWeight: 600, textAlign: 'left', flexShrink: 1 }}>{k.nameRu}</span>
                            <span className="mut" style={{ fontSize: 12, marginLeft: 10, flex: 'none', whiteSpace: 'nowrap' }}>+{Math.round(k.boostMax * 100)}% тяги</span>
                          </button>
                        ))}
                      </>
                    )}
                  </div>
                </Node>
                <Node id="tire" n="Комплект шин" v={pickedTire ? pickedTire.nameRu : 'Авто'}>
                  <div className="lf" id="tireOpts">
                    {tirePool.map(t => (
                      <button key={t.id} className={'opt' + (t.id === pickedTire?.id ? ' on' : '')} onClick={() => setPwTire(t.id)} title={t.note || undefined}>
                        <span style={{ fontWeight: 600, textAlign: 'left', flexShrink: 1 }}>{t.nameRu}{t.id === factory.tireSetId && <span className="mut" style={{ fontSize: 11, marginLeft: 6 }}>заводской</span>}</span>
                        <span className="mut" style={{ fontSize: 12, marginLeft: 10, flex: 'none', whiteSpace: 'nowrap' }}>
                          сцепл. {Math.round(t.gripMult * 100)}% · лёд {Math.round(t.iceGripMult * 100)}%
                        </span>
                      </button>
                    ))}
                  </div>
                </Node>
              </Node>
              <Node id="look" n="Внешний вид" v={[colLabel, activeFrontAttachmentId !== 'none' ? activeFrontAttachmentSpec.shortNameRu : null, activeRearAttachmentId !== 'none' ? activeRearAttachmentSpec.shortNameRu : null, activeLiveryId !== 'none' ? activeLiverySpec.shortNameRu : null, activeLightbarId !== 'none' ? activeLightbarSpec.shortNameRu : null].filter(Boolean).join(' · ')}>
                <Node id="paint" n="Окраска" v={colLabel}>
                  <div className="lf">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                      <div className="lbl" style={{ marginBottom: 0 }}>Цвета модели</div>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#e0ab45', cursor: 'pointer', fontWeight: 600 }}>
                        <span>Свой цвет</span>
                        <input
                          type="color"
                          value={colHex}
                          onChange={e => setCustomHex(e.target.value)}
                          style={{ width: 22, height: 22, padding: 0, border: '1px solid rgba(255,255,255,.25)', borderRadius: 6, background: 'transparent', cursor: 'pointer' }}
                        />
                      </label>
                    </div>
                    <div className="sw sw-paint">
                      {colors.map((cl, i) => (
                        <button key={cl.hex + i} type="button" className={!customHex && i === color ? 'on' : ''} title={cl.name} aria-label={cl.name} aria-pressed={!customHex && i === color} style={{ background: cl.hex }} onClick={() => { setColor(i); setCustomHex(null); }} />
                      ))}
                    </div>
                  </div>
                </Node>
                {canMountFrontAttachment && (
                  <Node id="frontAttach" n="Передняя навеска" v={activeFrontAttachmentSpec.shortNameRu}>
                    <div className="lf" id="frontAttachOpts">
                      {FRONT_ATTACHMENT_OPTIONS.map(opt => (
                        <button
                          key={opt.id}
                          className={'opt' + (activeFrontAttachmentId === opt.id ? ' on' : '')}
                          onClick={() => setFrontAttachmentId(opt.id)}
                          title={opt.descRu}
                        >
                          <span style={{ fontWeight: 600, textAlign: 'left' }}>{opt.nameRu}</span>
                          <span className="mut" style={{ fontSize: 11.5, marginLeft: 8, flex: 'none', whiteSpace: 'nowrap' }}>{opt.shortNameRu}</span>
                        </button>
                      ))}
                    </div>
                  </Node>
                )}
                {canMountRearAttachment && (
                  <Node id="rearAttach" n="Задняя навеска" v={activeRearAttachmentSpec.shortNameRu}>
                    <div className="lf" id="rearAttachOpts">
                      {REAR_ATTACHMENT_OPTIONS.map(opt => (
                        <button
                          key={opt.id}
                          className={'opt' + (activeRearAttachmentId === opt.id ? ' on' : '')}
                          onClick={() => setRearAttachmentId(opt.id)}
                          title={opt.descRu}
                        >
                          <span style={{ fontWeight: 600, textAlign: 'left' }}>{opt.nameRu}</span>
                          <span className="mut" style={{ fontSize: 11.5, marginLeft: 8, flex: 'none', whiteSpace: 'nowrap' }}>{opt.shortNameRu}</span>
                        </button>
                      ))}
                    </div>
                  </Node>
                )}
                {canApplyLivery && (
                  <Node id="livery" n="Наклейки кузова" v={activeLiverySpec.shortNameRu}>
                    <div className="lf" id="liveryOpts">
                      {VEHICLE_LIVERY_OPTIONS.map(opt => (
                        <button
                          key={opt.id}
                          className={'opt' + (activeLiveryId === opt.id ? ' on' : '')}
                          onClick={() => setLiveryId(opt.id)}
                          title={opt.descRu}
                        >
                          <span style={{ fontWeight: 600, textAlign: 'left' }}>{opt.nameRu}</span>
                          <span className="mut" style={{ fontSize: 11.5, marginLeft: 8, flex: 'none', whiteSpace: 'nowrap' }}>{opt.shortNameRu}</span>
                        </button>
                      ))}
                    </div>
                  </Node>
                )}
                {canMountLightbar && (
                  <Node id="lightbar" n="Люстра / мигалка" v={activeLightbarSpec.shortNameRu}>
                    <div className="lf" id="lightbarOpts">
                      {ROOF_LIGHTBAR_OPTIONS.map(opt => (
                        <button
                          key={opt.id}
                          className={'opt' + (activeLightbarId === opt.id ? ' on' : '')}
                          onClick={() => setRoofLightbarId(opt.id)}
                          title={opt.descRu}
                        >
                          <span style={{ fontWeight: 600, textAlign: 'left' }}>{opt.nameRu}</span>
                          <span className="mut" style={{ fontSize: 11.5, marginLeft: 8, flex: 'none', whiteSpace: 'nowrap' }}>{opt.shortNameRu}</span>
                        </button>
                      ))}
                    </div>
                  </Node>
                )}
              </Node>
              <Node id="spec" n="Характеристики" v={car.topSpeedKmh + ' км/ч'}>
                <div className="spec">{pickedFrame ? pickedFrame.notes : car.descriptionRu}</div>
                <Fact l="Макс. скорость" v={car.topSpeedKmh + ' км/ч'} />
                <Fact l="Снаряжённая масса" v={totalWeightKg + ' кг'} />
                {pickedFrame && (
                  <>
                    <Fact l="Модель рамы" v={pickedFrame.modelCode} />
                    <Fact l="Колёсная формула" v={`${pickedFrame.wheelFormula} (${pickedFrame.totalWheels} кол.)`} />
                    <Fact l="Ошиновка" v={pickedFrame.tireSpecRu} />
                    <Fact l="Длина рамы / База" v={`${pickedFrame.frameLengthMm} мм / ${pickedFrame.wheelbaseMm}`} />
                    <Fact l="Грузоподъёмность рамы" v={`${pickedFrame.payloadCapacityKg} кг`} />
                    <Fact l="Крепления рамы" v={pickedFrame.mountTypes.map(m => MOUNT_TYPE_LABELS_RU[m]).join(', ')} />
                  </>
                )}
                <Fact l="Мощность" v={powerText} />
                <Fact l="Двигатель" v={pickedEng ? pickedEng.nameRu : (car.engineSpec || '—')} />
                <Fact l="Коробка" v={gearboxText} />
                <Fact l="Топливо" v={pickedEng ? (FUEL_LABEL[pickedEng.fuel] || pickedEng.fuel) : car.fuelTypeLabel} />
              </Node>
              {!ingame && <Node id="spawn" n="Точка старта" v={shortSpawn(loc.nameRu)}>
                <div className="lf">
                  {activeSpawnLocations.map((s, i) => (
                    <button key={s.id} className={'opt' + (i === spawn ? ' on' : '')} onClick={() => setSpawn(i)}>
                      <span style={{ fontWeight: 600, textAlign: 'left' }}>{shortSpawn(s.nameRu)}</span>
                      <span className="mut" style={{ fontSize: 13, marginLeft: 10, flex: 'none' }}>{SPAWN_CAT[s.category || ''] || ''}</span>
                    </button>
                  ))}
                </div>
              </Node>}
            </div>
            <div className="row2" style={{ marginTop: 10, gap: 10 }}>
              <button className="btn btn-s" onClick={reset} style={ingame ? { padding: '0 12px' } : undefined}>Сбросить</button>
              {ingame && <button className="btn btn-s" onClick={() => pick(false)} style={{ padding: '0 12px' }}>Рядом</button>}
              <button className="btn btn-p" onClick={() => pick(true)} style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', ...(ingame ? { padding: '0 10px' } : null) }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#1a1409" strokeWidth="3"><path d="M5 12l5 5 9-10" /></svg>{ingame ? 'За руль' : 'Выбрать'}
              </button>
            </div>
          </aside>

          <div className="hint">
            <div style={{ display: 'flex', alignItems: 'center' }}><span className="key">←↑↓→</span>Навигация<span className="key">Enter</span>{ingame ? 'За руль' : 'Выбрать'}<span className="key">Esc</span>Назад</div>
            {!ingame && <div>Старт: {shortSpawn(loc.nameRu)}</div>}
          </div>
        </div>
      </div>
      </TreeCtx.Provider>
      <div id="rot"><svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="#e0ab45" strokeWidth="1.6"><rect x="7" y="2.5" width="10" height="19" rx="2" /><path d="M11 18.5h2" /></svg><span>Поверните устройство горизонтально</span></div>
    </ShadowHost>
  );
};
