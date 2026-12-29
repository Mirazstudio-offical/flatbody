/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { GateKind, GATE_ROW_PX, GATE_SLOTS, clampToGate, gateColumnX, gatePosition, gearAtGate } from '../leverGate';
import { InputState, Player } from '../types';
import { sound } from '../audio';
import { getVehicleControlTheme, CONTROL_THEME_META } from './vehicleControlStyles';
import { SteeringWheelModel } from './SteeringWheelModel';
import { ShiftKnobModel } from './ShiftKnobModel';
import { getFireModeLabelRu } from '../weaponData';
import { TOUCH_UI_AUTO, useTouchUiScale } from '../touchUiScale';
import { HandbrakeIcon, HeadlightHighIcon, HeadlightLowIcon, HeadlightOffIcon, PositionLightsIcon } from './VehicleControlIcons';
import {
  cycleWeaponFireMode,
  getActiveHeldWeapon,
  getReloadableHeldWeapon,
  inspectOrPumpWeapon,
  startWeaponReload,
} from '../weaponSystem';
import { 
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Car, 
  ChevronLeft,
  ChevronRight,
  Crosshair,
  MapPin, 
  Navigation, 
  Volume2, 
  ZoomIn, 
  ZoomOut,
  RotateCcw,
  RotateCw,
  Target,
  Wind,
  Zap,
  AlertTriangle,
  Gauge,
  ChevronUp,
  ChevronDown,
  Power,
  Hand,
  LogOut,
  Square,
  Eye,
  Droplet
} from 'lucide-react';

interface MobileTouchControlsProps {
  inputRef: React.MutableRefObject<InputState>;
  isInVehicle: boolean;
  player?: Player | null;
  cameraAngle?: number;
  onWeaponAction?: () => void;
  hasHeldWaterHose?: boolean;
  onResetVehicle: () => void;
  onOpenMap: () => void;
  onOpenSpawnMenu: () => void;
  onToggleConsole: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onOpenRadialMenu?: () => void;
  activeCarName?: string;
  speedKmh?: number;
  activeTurnSignal?: 'none' | 'left' | 'right' | 'hazard';
  onToggleTurnSignal?: (signal: 'left' | 'right' | 'hazard') => void;
  gear?: string;
  transmissionType?: 'AUTO' | 'MANUAL';
  transmissionKind?: string;
  gearCount?: number;
  onSelectGear?: (gear: 'P' | 'R' | 'N' | 'D' | number | string) => void;
  onToggleEngine?: () => void;
  isEngineRunning?: boolean;
  hasTransferCase?: boolean;
  transferCaseMode?: 'HIGH' | 'LOW';
  onToggleTransferCase?: () => void;
  carType?: string;
  tractorRange?: 1 | 2;
  headlightMode?: 'off' | 'position' | 'low' | 'high';
  onToggleHeadlights?: () => void;
  isFrontFogOn?: boolean;
  onToggleFrontFog?: () => void;
  isRearFogOn?: boolean;
  onToggleRearFog?: () => void;
  hasRoadTrainLights?: boolean;
  isRoadTrainLightsOn?: boolean;
  onToggleRoadTrainLights?: () => void;
  tractorBrakeLatch?: boolean;
  uiScale?: number;
  /** Crane operator cab: wheel and pedals are not used, the truck console owns the screen edges. */
  hideDriveControls?: boolean;
}

/** Finger wobble that still counts as a tap. */
const GATE_TAP_SLOP_PX = 10;
/** How long the gate opened by a tap waits for a choice. */
const GATE_STICKY_MS = 4000;

const triggerHaptic = (ms: number = 10) => {
  if (typeof window !== 'undefined' && 'vibrate' in navigator) {
    try {
      navigator.vibrate(ms);
    } catch (e) {
      // ignore
    }
  }
};

// Reusable Multi-Touch Button that supports pressing multiple controls simultaneously
interface TouchButtonProps {
  inputKey: keyof InputState;
  inputRef: React.MutableRefObject<InputState>;
  hapticMs?: number;
  className?: string;
  activeClassName?: string;
  title?: string;
  children: React.ReactNode;
}

const TouchButton: React.FC<TouchButtonProps> = ({
  inputKey,
  inputRef,
  hapticMs = 12,
  className = '',
  activeClassName = '',
  title,
  children,
}) => {
  const [isPressed, setIsPressed] = useState<boolean>(false);
  const touchIds = useRef<Set<number>>(new Set());

  const handleTouchStart = (e: React.TouchEvent) => {
    e.preventDefault();
    e.stopPropagation();
    inputRef.current.lastPointerType = 'touch';
    for (let i = 0; i < e.changedTouches.length; i++) {
      touchIds.current.add(e.changedTouches[i].identifier);
    }
    // @ts-ignore
    inputRef.current[inputKey] = true;
    setIsPressed(true);
    triggerHaptic(hapticMs);
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    e.preventDefault();
    e.stopPropagation();
    for (let i = 0; i < e.changedTouches.length; i++) {
      touchIds.current.delete(e.changedTouches[i].identifier);
    }
    if (touchIds.current.size === 0) {
      // @ts-ignore
      inputRef.current[inputKey] = false;
      setIsPressed(false);
    }
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    // @ts-ignore
    inputRef.current[inputKey] = true;
    setIsPressed(true);
    triggerHaptic(hapticMs);
  };

  const handleMouseUp = (e: React.MouseEvent) => {
    e.preventDefault();
    // @ts-ignore
    inputRef.current[inputKey] = false;
    setIsPressed(false);
  };

  return (
    <button
      type="button"
      title={title}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      onMouseDown={handleMouseDown}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
      className={`select-none touch-none transition-all duration-75 ${className} ${
        isPressed ? `scale-95 brightness-125 ${activeClassName}` : ''
      }`}
    >
      {children}
    </button>
  );
};

/* Tactile Windshield Glance Zone for Mobile: swipe road/sky area to peek forward/crossroads with spring recovery */
interface VehicleWindshieldGlanceZoneProps {
  inputRef: React.MutableRefObject<InputState>;
}

const VehicleWindshieldGlanceZone: React.FC<VehicleWindshieldGlanceZoneProps> = ({ inputRef }) => {
  const [touchState, setTouchState] = useState<{
    active: boolean;
    x: number;
    y: number;
  }>({ active: false, x: 0, y: 0 });

  const activeTouchId = useRef<number | null>(null);
  const startPos = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const decayRaf = useRef<number | null>(null);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 0) return;

    // Safety check: do not capture touches on buttons, speedometer cluster, or HUD controls
    const targetEl = e.target as HTMLElement | null;
    if (
      targetEl &&
      (targetEl.tagName === 'BUTTON' ||
        targetEl.closest('button') ||
        targetEl.closest('#speedometer-cluster') ||
        targetEl.closest('#touch-turn-signals') ||
        targetEl.closest('#touch-steering-zone') ||
        targetEl.closest('#touch-actions-zone') ||
        targetEl.closest('[role="button"]'))
    ) {
      return;
    }

    const touch = e.touches[0];
    activeTouchId.current = touch.identifier;
    startPos.current = { x: touch.clientX, y: touch.clientY };

    if (decayRaf.current) {
      cancelAnimationFrame(decayRaf.current);
      decayRaf.current = null;
    }

    inputRef.current.lastPointerType = 'touch';
    inputRef.current.isTouchLookActive = true;
    setTouchState({
      active: true,
      x: touch.clientX,
      y: touch.clientY,
    });
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (activeTouchId.current === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const touch = e.changedTouches[i];
      if (touch.identifier === activeTouchId.current) {
        const dx = touch.clientX - startPos.current.x;
        const dy = touch.clientY - startPos.current.y;

        const normX = Math.max(-1, Math.min(1, dx / 110));
        const normY = Math.max(-1, Math.min(1, dy / 110));

        inputRef.current.lookOffsetX = normX;
        inputRef.current.lookOffsetY = normY;
        inputRef.current.isTouchLookActive = true;
        inputRef.current.lastPointerType = 'touch';

        setTouchState({
          active: true,
          x: touch.clientX,
          y: touch.clientY,
        });
        break;
      }
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (activeTouchId.current === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const touch = e.changedTouches[i];
      if (touch.identifier === activeTouchId.current) {
        activeTouchId.current = null;
        inputRef.current.isTouchLookActive = false;
        setTouchState((prev) => ({ ...prev, active: false }));

        // Physical spring decay back to natural forward road view
        const decayStep = () => {
          const curX = inputRef.current.lookOffsetX || 0;
          const curY = inputRef.current.lookOffsetY || 0;

          if (Math.abs(curX) > 0.005 || Math.abs(curY) > 0.005) {
            inputRef.current.lookOffsetX = curX * 0.82;
            inputRef.current.lookOffsetY = curY * 0.82;
            decayRaf.current = requestAnimationFrame(decayStep);
          } else {
            inputRef.current.lookOffsetX = 0;
            inputRef.current.lookOffsetY = 0;
            decayRaf.current = null;
          }
        };

        decayRaf.current = requestAnimationFrame(decayStep);
        break;
      }
    }
  };

  useEffect(() => {
    return () => {
      if (decayRaf.current) cancelAnimationFrame(decayRaf.current);
      if (inputRef.current) {
        inputRef.current.lookOffsetX = 0;
        inputRef.current.lookOffsetY = 0;
        inputRef.current.isTouchLookActive = false;
      }
    };
  }, [inputRef]);

  return (
    <div
      id="touch-windshield-glance-zone"
      className="absolute top-12 bottom-36 left-28 right-44 sm:left-36 sm:right-52 pointer-events-auto touch-none z-10 select-none"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
    >
      {touchState.active && (
        <div
          className="pointer-events-none fixed -translate-x-1/2 -translate-y-1/2 w-12 h-12 rounded-full border border-sky-400/60 bg-sky-950/40 flex items-center justify-center shadow-lg transition-transform duration-75"
          style={{ left: touchState.x, top: touchState.y }}
        >
          <Eye className="w-5 h-5 text-sky-300 stroke-[2] animate-pulse" />
        </div>
      )}
    </div>
  );
};

/* Premium Compact Luxury Gear Stick Lever for Mobile Controls with authentic MTZ-80 and Multi-Gate support */
interface GearStickLeverProps {
  gear?: string;
  transmissionType?: 'AUTO' | 'MANUAL';
  transmissionKind?: string;
  gearCount?: number;
  carType?: string;
  tractorRange?: 1 | 2;
  onSelectGear?: (gear: 'P' | 'R' | 'N' | 'D' | number | string) => void;
}

const GearStickLever: React.FC<GearStickLeverProps> = ({
  gear = 'D',
  transmissionType = 'AUTO',
  transmissionKind,
  gearCount,
  carType,
  tractorRange = 1,
  onSelectGear,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [dragY, setDragY] = useState<number>(0);
  const [dragX, setDragX] = useState<number>(0);
  const touchIdRef = useRef<number | null>(null);

  const isMachinery = (
    carType?.startsWith('roller_') ||
    carType?.startsWith('paver_') ||
    carType?.startsWith('excavator_') ||
    transmissionKind === 'HYDRO'
  );
  const isHydro2Range = isMachinery && (gearCount === undefined || gearCount >= 2);
  const isAuto = !isMachinery && (transmissionType === 'AUTO' || ['CVT', 'DSG', 'AMT'].includes(transmissionKind || ''));
  const isTractor = !isAuto && !isMachinery && (carType?.startsWith('tractor_') || false);

  // Gate pattern follows the ACTUAL gearbox, not a fixed car-type list:
  // gearCount (forward speeds) comes straight from the installed transmission
  // (6 / 8-step MT, 5-step MT, etc.). Legacy cars without stored ratios fall
  // back to the historical per-car-type list.
  const legacy6SpeedTypes = [
    'truck_semi', 'truck_zil_dump', 'truck_water', 'truck_flatbed',
    'bus', 'delivery_truck', 'pickup_heavy',
    'supercar', 'sports', 'hatch_hot', 'coupe_gt', 'moto_sport'
  ];
  const is6Speed = !isAuto && !isMachinery && !isTractor && (
    gearCount !== undefined ? gearCount >= 6 : legacy6SpeedTypes.includes(carType || '')
  );

  // Soviet MTZ Tractor Range: 1 (Slow / Low) or 2 (Speed / High)
  const [localRange, setLocalRange] = useState<1 | 2>(tractorRange || 1);
  useEffect(() => {
    if (tractorRange) setLocalRange(tractorRange);
  }, [tractorRange]);

  const rawGearStr = String(gear || (isHydro2Range ? '1' : isAuto || isMachinery ? 'D' : '1')).toUpperCase();

  let currentGearKey = isHydro2Range ? '1' : isAuto || isMachinery ? 'D' : '1';
  if (isHydro2Range) {
    if (rawGearStr === 'R' || rawGearStr === '-1' || rawGearStr === 'З') currentGearKey = 'R';
    else if (rawGearStr === 'N' || rawGearStr === 'P' || rawGearStr === '0' || rawGearStr === 'Н') currentGearKey = 'N';
    else if (rawGearStr === '2' || rawGearStr === 'D2' || rawGearStr === 'Т' || rawGearStr.includes('ТР')) currentGearKey = '2';
    else currentGearKey = '1';
  } else if (isMachinery) {
    if (rawGearStr.startsWith('R') || rawGearStr === '-1') currentGearKey = 'R';
    else if (rawGearStr.startsWith('N') || rawGearStr.startsWith('P') || rawGearStr === '0') currentGearKey = 'N';
    else currentGearKey = 'D';
  } else if (isAuto) {
    if (rawGearStr.startsWith('P')) currentGearKey = 'P';
    else if (rawGearStr.startsWith('R')) currentGearKey = 'R';
    else if (rawGearStr.startsWith('N')) currentGearKey = 'N';
    else currentGearKey = 'D';
  } else if (isTractor) {
    if (rawGearStr === 'R' || rawGearStr === '-1') currentGearKey = 'R';
    else if (rawGearStr === 'N' || rawGearStr === '0') currentGearKey = 'N';
    else if (rawGearStr === 'RANGE_I') currentGearKey = 'RANGE_I';
    else if (rawGearStr === 'RANGE_II') currentGearKey = 'RANGE_II';
    else if (['1', '2', '3', '4', '5', '6', '7', '8', '9'].includes(rawGearStr)) currentGearKey = rawGearStr;
    else currentGearKey = '1';
  } else if (is6Speed) {
    if (rawGearStr === 'R' || rawGearStr === '-1') currentGearKey = 'R';
    else if (rawGearStr === 'N' || rawGearStr === '0') currentGearKey = 'N';
    else if (['1', '2', '3', '4', '5', '6'].includes(rawGearStr) || (!isTractor && '789'.includes(rawGearStr))) currentGearKey = rawGearStr;
    else currentGearKey = '1';
  } else {
    // Standard 5-speed
    if (rawGearStr === 'R' || rawGearStr === '-1') currentGearKey = 'R';
    else if (rawGearStr === 'N' || rawGearStr === '0') currentGearKey = 'N';
    else if (['1', '2', '3', '4', '5'].includes(rawGearStr)) currentGearKey = rawGearStr;
    else currentGearKey = '1';
  }

  const activeGearRef = useRef<string>(currentGearKey);
  useEffect(() => {
    if (!isDragging) {
      activeGearRef.current = currentGearKey;
    }
  }, [currentGearKey, isDragging]);

  // Notch offsets along Y-axis for Automatic (strictly dx = 0)
  const AUTO_NOTCHES: Record<string, number> = {
    P: -24,
    R: -8,
    N: 8,
    D: 24,
  };

  // Notch offsets along Y-axis for 2-range Industrial Hydrostatic Drive (Т: Transport 2, Р: Working 1, Н: Neutral, З: Reverse)
  const HYDRO_2RANGE_NOTCHES: Record<string, number> = {
    '2': -24,
    '1': -8,
    'N': 8,
    'R': 24,
  };

  // Notch offsets along Y-axis for single-range Industrial Hydrostatic Drive (F: Forward, N: Neutral, R: Reverse)
  const MACHINERY_NOTCHES: Record<string, number> = {
    D: -22,
    N: 0,
    R: 22,
    P: 0,
  };

  // Standard 5-speed notches
  const MANUAL_5SPEED_NOTCHES: Record<string, { x: number; y: number }> = {
    '1': { x: -15, y: -18 },
    '2': { x: -15, y: 18 },
    '3': { x: 0, y: -18 },
    '4': { x: 0, y: 18 },
    '5': { x: 15, y: -18 },
    'R': { x: 15, y: 18 },
    'N': { x: 0, y: 0 },
  };

  // 6-speed commercial / sports notches (R top-left, 1-6 standard)
  const MANUAL_6SPEED_NOTCHES: Record<string, { x: number; y: number }> = {
    'R': { x: -20, y: -18 },
    '1': { x: -7, y: -18 },
    '2': { x: -7, y: 18 },
    '3': { x: 7, y: -18 },
    '4': { x: 7, y: 18 },
    '5': { x: 20, y: -18 },
    '6': { x: 20, y: 18 },
    'N': { x: 0, y: 0 },
  };

  // MTZ-80 Soviet Tractor 4-track authentic culisse
  const MANUAL_MTZ_NOTCHES: Record<string, { x: number; y: number }> = {
    'RANGE_I': { x: -24, y: -18 },
    'RANGE_II': { x: -24, y: 18 },
    '1': { x: -8, y: -18 },
    '3': { x: -8, y: -18 },
    '4': { x: -8, y: 18 },
    '7': { x: -8, y: 18 },
    '5': { x: 8, y: -18 },
    '8': { x: 8, y: -18 },
    '2': { x: 8, y: 18 },
    '6': { x: 8, y: 18 },
    '9': { x: 24, y: -18 },
    'R': { x: 24, y: 18 },
    'N': { x: 0, y: 0 },
  };

  const getRestingOffset = () => {
    if (isHydro2Range) return { x: 0, y: HYDRO_2RANGE_NOTCHES[currentGearKey] ?? 8 };
    if (isMachinery) return { x: 0, y: MACHINERY_NOTCHES[currentGearKey] ?? 0 };
    if (isAuto) return { x: 0, y: AUTO_NOTCHES[currentGearKey] ?? 24 };
    if (isTractor) return MANUAL_MTZ_NOTCHES[currentGearKey] ?? { x: 0, y: 0 };
    if (is6Speed) return MANUAL_6SPEED_NOTCHES[currentGearKey] ?? { x: 0, y: 0 };
    return MANUAL_5SPEED_NOTCHES[currentGearKey] ?? { x: 0, y: 0 };
  };

  const restingOffset = getRestingOffset();

  const currentOffset = isDragging
    ? { x: isAuto || isMachinery ? 0 : dragX, y: dragY }
    : restingOffset;

  // Passenger car H-gates are driven by finger travel and engage on release (see leverGate.ts)
  const gateKind: GateKind | null = isAuto || isMachinery || isHydro2Range || isTractor ? null : is6Speed ? 'six' : 'five';
  const gateDragRef = useRef<{ x: number; y: number; fingerX: number; fingerY: number; originX: number; originY: number; moved: boolean; startKey: string; key: string } | null>(null);
  const closeOnTapRef = useRef(false);
  const [gatePopup, setGatePopup] = useState<{ x: number; y: number; key: string; left: number; bottom: number; scale: number; sticky: boolean } | null>(null);

  // A tap on the lever leaves the gate open, a second tap on a big slot picks the gear
  useEffect(() => {
    if (!gatePopup?.sticky) return;
    const timer = window.setTimeout(() => setGatePopup(null), GATE_STICKY_MS);
    return () => window.clearTimeout(timer);
  }, [gatePopup?.sticky]);

  const moveGate = (kind: GateKind, clientX: number, clientY: number) => {
    const drag = gateDragRef.current;
    const rect = containerRef.current?.getBoundingClientRect();
    if (!drag || !rect) return;
    // Only the picture follows the control scale. Finger travel stays in screen pixels: a finger is the
    // same size on a tablet, and there is little room below the lever
    const scale = containerRef.current!.offsetWidth ? rect.width / containerRef.current!.offsetWidth : 1;
    const pos = clampToGate(kind, drag.x + clientX - drag.fingerX, drag.y + clientY - drag.fingerY);
    const key = gearAtGate(kind, pos.x, pos.y);
    if (key !== drag.key) triggerHaptic(22);
    const moved = drag.moved || Math.hypot(clientX - drag.originX, clientY - drag.originY) > GATE_TAP_SLOP_PX;
    gateDragRef.current = { ...drag, ...pos, fingerX: clientX, fingerY: clientY, moved, key };

    const notch = (kind === 'six' ? MANUAL_6SPEED_NOTCHES : MANUAL_5SPEED_NOTCHES)[key];
    setDragX(notch?.x ?? 0);
    setDragY(notch?.y ?? 0);

    const halfWidth = (gateColumnX(kind, kind === 'six' ? 3 : 2) + 30) * scale;
    const center = rect.left + rect.width / 2;
    setGatePopup({
      ...pos,
      key,
      left: Math.max(halfWidth + 6, Math.min(window.innerWidth - halfWidth - 6, center)),
      bottom: window.innerHeight - rect.top + 10,
      scale,
      sticky: false,
    });
  };

  const startDrag = (clientX: number, clientY: number) => {
    if (!gateKind) {
      processMove(clientX, clientY);
      return;
    }
    const pos = gatePosition(gateKind, currentGearKey);
    const key = gearAtGate(gateKind, pos.x, pos.y);
    // A second tap on the lever closes the open gate
    closeOnTapRef.current = Boolean(gatePopup?.sticky);
    gateDragRef.current = { ...pos, fingerX: clientX, fingerY: clientY, originX: clientX, originY: clientY, moved: false, startKey: key, key };
    moveGate(gateKind, clientX, clientY);
  };

  // Process touch / drag movement
  const processMove = (clientX: number, clientY: number) => {
    if (!containerRef.current) return;
    if (gateKind) {
      moveGate(gateKind, clientX, clientY);
      return;
    }
    const rect = containerRef.current.getBoundingClientRect();
    const centerY = rect.top + rect.height / 2;
    const centerX = rect.left + rect.width / 2;

    const rawDY = clientY - centerY;
    const rawDX = clientX - centerX;

    if (isHydro2Range) {
      // 2-RANGE HYDROSTATIC LEVER (ГСТ): Т (2 - Transport) / Р (1 - Working) / Н (Neutral) / З (Reverse)
      let detectedNotch: '2' | '1' | 'N' | 'R' = 'N';
      if (rawDY < -16) detectedNotch = '2';
      else if (rawDY < 0) detectedNotch = '1';
      else if (rawDY < 16) detectedNotch = 'N';
      else detectedNotch = 'R';

      setDragX(0);
      setDragY(HYDRO_2RANGE_NOTCHES[detectedNotch]);

      if (detectedNotch !== activeGearRef.current) {
        activeGearRef.current = detectedNotch;
        triggerHaptic(25);
        onSelectGear?.(detectedNotch === '2' ? 2 : detectedNotch === '1' ? 1 : detectedNotch);
      }
    } else if (isMachinery) {
      // HYDROSTATIC LEVER: 1-AXIS SMOOTH FORWARD (D/F) / NEUTRAL (N) / REVERSE (R)
      let detectedNotch = 'N';
      if (rawDY < -11) detectedNotch = 'D';
      else if (rawDY > 11) detectedNotch = 'R';
      else detectedNotch = 'N';

      setDragX(0);
      setDragY(MACHINERY_NOTCHES[detectedNotch]);

      if (detectedNotch !== activeGearRef.current) {
        activeGearRef.current = detectedNotch;
        triggerHaptic(25);
        onSelectGear?.(detectedNotch);
      }
    } else if (isAuto) {
      // AUTOMATIC: STRICTLY ZERO SIDEWAYS DRIFT (dx = 0)
      let detectedNotch = 'D';
      if (rawDY < -16) detectedNotch = 'P';
      else if (rawDY < 0) detectedNotch = 'R';
      else if (rawDY < 16) detectedNotch = 'N';
      else detectedNotch = 'D';

      setDragX(0);
      setDragY(AUTO_NOTCHES[detectedNotch]);

      if (detectedNotch !== activeGearRef.current) {
        activeGearRef.current = detectedNotch;
        triggerHaptic(25);
        // Engaged on release: a finger crossing R on the way from D to P must not shift into it
      }
    } else if (isTractor) {
      // MTZ-80 SOVIET 4-TRACK DUAL-RANGE CULISSE
      let clampedX = Math.max(-25, Math.min(25, rawDX));
      let clampedY = Math.max(-19, Math.min(19, rawDY));

      if (Math.abs(clampedY) > 6) {
        // Snap to nearest vertical track
        if (clampedX < -16) clampedX = -24; // Track 0: Range
        else if (clampedX < 0) clampedX = -8; // Track 1: 1/3 and 4/7
        else if (clampedX < 16) clampedX = 8; // Track 2: 5/8 and 2/6
        else clampedX = 24; // Track 3: 9 and R
      } else {
        clampedY = 0; // Floating inside horizontal neutral groove
      }

      setDragX(clampedX);
      setDragY(clampedY);

      let detectedNotch = 'N';
      if (Math.abs(clampedY) <= 6) {
        detectedNotch = 'N';
      } else if (clampedY < -8) {
        // Top row
        if (clampedX === -24) {
          detectedNotch = 'RANGE_I';
          setLocalRange(1);
        } else if (clampedX === -8) {
          detectedNotch = localRange === 1 ? '1' : '3';
        } else if (clampedX === 8) {
          detectedNotch = localRange === 1 ? '5' : '8';
        } else {
          detectedNotch = '9';
        }
      } else if (clampedY > 8) {
        // Bottom row
        if (clampedX === -24) {
          detectedNotch = 'RANGE_II';
          setLocalRange(2);
        } else if (clampedX === -8) {
          detectedNotch = localRange === 1 ? '4' : '7';
        } else if (clampedX === 8) {
          detectedNotch = localRange === 1 ? '2' : '6';
        } else {
          detectedNotch = 'R';
        }
      }

      if (detectedNotch !== activeGearRef.current) {
        activeGearRef.current = detectedNotch;
        triggerHaptic(22);
        if (onSelectGear) {
          if (detectedNotch === 'RANGE_I') onSelectGear('RANGE_I');
          else if (detectedNotch === 'RANGE_II') onSelectGear('RANGE_II');
          else if (detectedNotch === 'R') onSelectGear('R');
          else if (detectedNotch === 'N') onSelectGear('N');
          else onSelectGear(Number(detectedNotch));
        }
      }
    }
  };

  const selectGate = (key: string) => onSelectGear?.(key === 'R' || key === 'N' ? key : Number(key));

  /**
   * Slot of the open gate. Picked on pointer down: a second finger (gas held) never produces a click.
   * The gate closes on release, so the tap cannot fall through to the button underneath.
   */
  const gateSlotHandlers = (key: string) => ({
    onPointerDown: () => {
      triggerHaptic(22);
      selectGate(key);
    },
    onTouchEnd: (e: React.TouchEvent) => {
      e.preventDefault();
      setGatePopup(null);
    },
    onMouseUp: () => setGatePopup(null),
  });

  /** Lifting the finger engages the position. A cancelled touch (call, system swipe) changes nothing. */
  const endDrag = (commit: boolean) => {
    const drag = gateDragRef.current;
    gateDragRef.current = null;
    if (drag && commit && !drag.moved && !closeOnTapRef.current) {
      // Phones scale the controls less than tablets, keep the open slots finger sized
      setGatePopup((popup) => popup && { ...popup, sticky: true, scale: Math.max(popup.scale, 1.35) });
      return;
    }
    setGatePopup(null);
    if (!commit) return;
    if (drag) {
      if (drag.key === drag.startKey) return;
      selectGate(drag.key);
    } else if (isAuto && !isMachinery && !isHydro2Range && activeGearRef.current !== currentGearKey) {
      onSelectGear?.(activeGearRef.current);
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    e.preventDefault();
    if (touchIdRef.current !== null) return;
    const touch = e.changedTouches[0];
    touchIdRef.current = touch.identifier;
    setIsDragging(true);
    triggerHaptic(15);
    startDrag(touch.clientX, touch.clientY);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    e.preventDefault();
    if (touchIdRef.current === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === touchIdRef.current) {
        processMove(e.changedTouches[i].clientX, e.changedTouches[i].clientY);
        break;
      }
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    e.preventDefault();
    if (touchIdRef.current === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === touchIdRef.current) {
        touchIdRef.current = null;
        setIsDragging(false);
        triggerHaptic(10);
        endDrag(e.type !== 'touchcancel');
        break;
      }
    }
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsDragging(true);
    triggerHaptic(15);
    startDrag(e.clientX, e.clientY);

    const handleMouseMove = (me: MouseEvent) => {
      processMove(me.clientX, me.clientY);
    };

    const handleMouseUp = () => {
      setIsDragging(false);
      triggerHaptic(10);
      endDrag(true);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  };

  // Dimensions for console
  const boxW = (isTractor || is6Speed) ? 72 : 60;
  const boxH = 88;
  const cx = boxW / 2;
  const cy = boxH / 2;

  const knobX = cx + currentOffset.x;
  const knobY = cy + currentOffset.y;

  const tiltY = (-currentOffset.y / 24) * 26;
  const tiltX = (currentOffset.x / 18) * 20;

  const theme = getVehicleControlTheme(carType);
  const themeMeta = CONTROL_THEME_META[theme];

  return (
    <div
      ref={containerRef}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      onMouseDown={handleMouseDown}
      className={`relative h-[84px] select-none touch-none flex items-center justify-center pointer-events-auto cursor-grab active:cursor-grabbing shrink-0 my-auto ${
        isTractor || is6Speed ? 'w-[68px] sm:w-[72px]' : 'w-[56px] sm:w-[60px]'
      }`}
      title={`${themeMeta.knobName} (переключайте режимы свайпом)`}
    >
      {/* Large gate above the lever: the finger covers the lever itself. Portal, the cluster is CSS scaled */}
      {gateKind && gatePopup && createPortal(
        <div
          id="touch-gear-gate"
          // The portal still bubbles React events to the lever: keep taps on the open gate away from it
          onTouchStart={(e) => e.stopPropagation()}
          onTouchMove={(e) => e.stopPropagation()}
          onTouchEnd={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          className={`fixed z-50 select-none touch-none ${gatePopup.sticky ? 'pointer-events-auto' : 'pointer-events-none'} -translate-x-1/2 origin-bottom rounded-2xl border border-white/20 bg-[rgba(14,15,18,0.92)] shadow-2xl font-mono`}
          style={{ left: gatePopup.left, bottom: gatePopup.bottom, scale: String(gatePopup.scale), width: gateColumnX(gateKind, gateKind === 'six' ? 3 : 2) * 2 + 60, height: GATE_ROW_PX * 2 + 56 }}
        >
          <div className="absolute left-1/2 top-1/2">
            {GATE_SLOTS[gateKind].map((slot) => {
              const x = gateColumnX(gateKind, slot.col);
              const active = (gatePopup.sticky ? currentGearKey : gatePopup.key) === slot.key;
              return (
                <React.Fragment key={slot.key}>
                  <div className="absolute w-0.5 bg-white/20" style={{ left: x - 1, top: slot.row < 0 ? -GATE_ROW_PX : 0, height: GATE_ROW_PX }} />
                  <div
                    data-gear={slot.key}
                    {...(gatePopup.sticky ? gateSlotHandlers(slot.key) : {})}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-lg border flex items-center justify-center text-[15px] font-black tabular-nums ${
                      active ? 'bg-[#c9922b] border-[#e0ab45] text-black' : 'bg-[#22242a] border-white/15 text-slate-200'
                    }`}
                    style={{ left: x, top: slot.row * (GATE_ROW_PX + 4) }}
                  >
                    {slot.key}
                  </div>
                </React.Fragment>
              );
            })}
            <div className="absolute h-0.5 bg-white/20" style={{ left: gateColumnX(gateKind, 0), top: -1, width: -2 * gateColumnX(gateKind, 0) }} />
            {gatePopup.sticky && (
              <div
                data-gear="N"
                {...gateSlotHandlers('N')}
                className={`absolute -translate-x-1/2 -translate-y-1/2 w-8 h-7 rounded-lg border flex items-center justify-center text-[14px] font-black ${
                  currentGearKey === 'N' ? 'bg-[#c9922b] border-[#e0ab45] text-black' : 'bg-[#22242a] border-white/15 text-slate-200'
                }`}
                style={{ left: 0, top: 0 }}
              >
                N
              </div>
            )}
            {!gatePopup.sticky && gatePopup.key === 'N' && (
              <div
                className="absolute -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full border-2 border-white bg-[#e0ab45]"
                style={{ left: gatePopup.x, top: gatePopup.y }}
              />
            )}
          </div>
        </div>,
        document.body,
      )}

      {/* TRACTOR QUICK RANGE INDICATOR BADGE (TAPPABLE) */}
      {isTractor && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            const nextR = localRange === 1 ? 2 : 1;
            setLocalRange(nextR);
            triggerHaptic(20);
            onSelectGear?.(nextR === 1 ? 'RANGE_I' : 'RANGE_II');
          }}
          className="absolute -top-3.5 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-slate-950/90 border border-amber-500/50 text-[7.5px] font-mono font-black text-amber-400 whitespace-nowrap shadow-md cursor-pointer hover:bg-slate-900 active:scale-95 transition z-30 flex items-center gap-1"
          title="Нажмите для переключения диапазона (I / II)"
        >
          <span>Д-{localRange === 1 ? 'I (МЕДЛ)' : 'II (СКОР)'}</span>
        </button>
      )}

      {/* AUTOMATIC OR MANUAL FLOATING GUIDE SLOTS */}
      {isHydro2Range ? (
        /* 2-RANGE INDUSTRIAL HYDROSTATIC LEVER VERTICAL SLOT (Т / Р / Н / З) */
        <div className="absolute inset-y-2 w-full flex items-center justify-center pointer-events-none">
          <div className="h-full w-1 bg-stone-900/90 border border-amber-500/40 rounded-full" />
          <div className="absolute inset-y-0.5 right-0.5 flex flex-col justify-between items-center py-0.5">
            <span className={`text-[7px] font-black font-mono px-1 rounded leading-tight transition-all ${currentGearKey === '2' ? 'text-sky-300 bg-sky-950/95 border border-sky-400 scale-110 shadow-xs' : 'text-stone-500'}`}>Т</span>
            <span className={`text-[7px] font-black font-mono px-1 rounded leading-tight transition-all ${currentGearKey === '1' ? 'text-emerald-400 bg-emerald-950/95 border border-emerald-500 scale-110 shadow-xs' : 'text-stone-500'}`}>Р</span>
            <span className={`text-[7px] font-black font-mono px-1 rounded leading-tight transition-all ${currentGearKey === 'N' ? 'text-amber-400 bg-amber-950/95 border border-amber-500 scale-110 shadow-xs' : 'text-stone-500'}`}>Н</span>
            <span className={`text-[7px] font-black font-mono px-1 rounded leading-tight transition-all ${currentGearKey === 'R' ? 'text-rose-400 bg-rose-950/95 border border-rose-500 scale-110 shadow-xs' : 'text-stone-500'}`}>З</span>
          </div>
        </div>
      ) : isMachinery ? (
        /* SINGLE-RANGE INDUSTRIAL HYDROSTATIC LEVER VERTICAL SLOT */
        <div className="absolute inset-y-2.5 w-1 bg-stone-900/90 border border-amber-500/40 rounded-full flex flex-col justify-between items-center py-2 pointer-events-none">
          <div className="flex items-center justify-center">
            <span className={`text-[7px] font-black font-mono px-1 rounded transition-all ${currentGearKey === 'D' ? 'text-emerald-400 bg-emerald-950/90 border border-emerald-500 scale-110 shadow-xs' : 'text-stone-600'}`}>F</span>
          </div>
          <div className="flex items-center justify-center">
            <span className={`text-[7px] font-black font-mono px-1 rounded transition-all ${currentGearKey === 'N' || currentGearKey === 'P' ? 'text-amber-400 bg-amber-950/90 border border-amber-500 scale-110 shadow-xs' : 'text-stone-600'}`}>N</span>
          </div>
          <div className="flex items-center justify-center">
            <span className={`text-[7px] font-black font-mono px-1 rounded transition-all ${currentGearKey === 'R' ? 'text-rose-400 bg-rose-950/90 border border-rose-500 scale-110 shadow-xs' : 'text-stone-600'}`}>R</span>
          </div>
        </div>
      ) : isAuto ? (
        /* AUTOMATIC VERTICAL GUIDE LINE & P-R-N-D GATE MARKINGS */
        <div className="absolute inset-y-2 w-full flex items-center justify-center pointer-events-none">
          <div className="h-full w-1 bg-slate-900/80 border border-slate-700/60 rounded-full" />
          <div className="absolute inset-y-0.5 right-0.5 flex flex-col justify-between items-center py-0.5">
            <span className={`text-[7px] font-black font-mono px-1 rounded leading-tight transition-all ${currentGearKey === 'P' ? 'text-rose-300 bg-rose-950/90 border border-rose-400/70 scale-105' : 'text-slate-500'}`}>P</span>
            <span className={`text-[7px] font-black font-mono px-1 rounded leading-tight transition-all ${currentGearKey === 'R' ? 'text-amber-300 bg-amber-950/90 border border-amber-400/70 scale-105' : 'text-slate-500'}`}>R</span>
            <span className={`text-[7px] font-black font-mono px-1 rounded leading-tight transition-all ${currentGearKey === 'N' ? 'text-slate-100 bg-slate-800/90 border border-slate-400/70 scale-105' : 'text-slate-500'}`}>N</span>
            <span className={`text-[7px] font-black font-mono px-1 rounded leading-tight transition-all ${currentGearKey === 'D' ? 'text-sky-300 bg-sky-950/90 border border-sky-400/70 scale-105' : 'text-slate-500'}`}>D</span>
          </div>
        </div>
      ) : isTractor ? (
        /* SOVIET TRACTOR 4-TRACK CULISSE GUIDE PLATE */
        <div className="absolute inset-0 pointer-events-none">
          {/* Top Notch Labels */}
          <div className="absolute top-1 inset-x-1 flex justify-between text-[6.5px] font-mono font-bold px-1">
            <span className={localRange === 1 ? 'text-amber-400 font-black' : 'text-slate-500'}>I</span>
            <span className={currentGearKey === '1' || currentGearKey === '3' ? 'text-sky-400 font-black' : 'text-slate-400'}>1/3</span>
            <span className={currentGearKey === '5' || currentGearKey === '8' ? 'text-sky-400 font-black' : 'text-slate-400'}>5/8</span>
            <span className={currentGearKey === '9' ? 'text-sky-400 font-black' : 'text-slate-400'}>9</span>
          </div>

          <svg className="w-full h-full opacity-35">
            {/* 4 Vertical Slots */}
            <line x1={cx - 24} y1={cy - 18} x2={cx - 24} y2={cy + 18} stroke="#cbd5e1" strokeWidth="1.6" strokeDasharray="2 2" strokeLinecap="round" />
            <line x1={cx - 8} y1={cy - 18} x2={cx - 8} y2={cy + 18} stroke="#cbd5e1" strokeWidth="1.6" strokeDasharray="2 2" strokeLinecap="round" />
            <line x1={cx + 8} y1={cy - 18} x2={cx + 8} y2={cy + 18} stroke="#cbd5e1" strokeWidth="1.6" strokeDasharray="2 2" strokeLinecap="round" />
            <line x1={cx + 24} y1={cy - 18} x2={cx + 24} y2={cy + 18} stroke="#cbd5e1" strokeWidth="1.6" strokeDasharray="2 2" strokeLinecap="round" />
            {/* Horizontal Neutral Crossbar */}
            <line x1={cx - 24} y1={cy} x2={cx + 24} y2={cy} stroke="#cbd5e1" strokeWidth="1.6" strokeDasharray="2 2" strokeLinecap="round" />
          </svg>

          {/* Bottom Notch Labels */}
          <div className="absolute bottom-1 inset-x-1 flex justify-between text-[6.5px] font-mono font-bold px-1">
            <span className={localRange === 2 ? 'text-amber-400 font-black' : 'text-slate-500'}>II</span>
            <span className={currentGearKey === '4' || currentGearKey === '7' ? 'text-sky-400 font-black' : 'text-slate-400'}>4/7</span>
            <span className={currentGearKey === '2' || currentGearKey === '6' ? 'text-sky-400 font-black' : 'text-slate-400'}>2/6</span>
            <span className={currentGearKey === 'R' ? 'text-rose-400 font-black' : 'text-slate-400'}>R</span>
          </div>
        </div>
      ) : is6Speed ? (
        /* 6-SPEED COMMERCIAL / SPORTS H-GATE */
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute top-1 inset-x-1 flex justify-between text-[7px] font-mono font-bold px-1.5">
            <span className={currentGearKey === 'R' ? 'text-rose-400 font-black' : 'text-slate-400'}>R</span>
            <span className={currentGearKey === '1' ? 'text-sky-400 font-black' : 'text-slate-400'}>1</span>
            <span className={currentGearKey === '3' ? 'text-sky-400 font-black' : 'text-slate-400'}>3</span>
            <span className={currentGearKey === '5' ? 'text-sky-400 font-black' : 'text-slate-400'}>5</span>
          </div>

          <svg className="w-full h-full opacity-30">
            <line x1={cx - 20} y1={cy - 18} x2={cx - 20} y2={cy} stroke="#cbd5e1" strokeWidth="1.5" strokeDasharray="2 2" strokeLinecap="round" />
            <line x1={cx - 7} y1={cy - 18} x2={cx - 7} y2={cy + 18} stroke="#cbd5e1" strokeWidth="1.5" strokeDasharray="2 2" strokeLinecap="round" />
            <line x1={cx + 7} y1={cy - 18} x2={cx + 7} y2={cy + 18} stroke="#cbd5e1" strokeWidth="1.5" strokeDasharray="2 2" strokeLinecap="round" />
            <line x1={cx + 20} y1={cy - 18} x2={cx + 20} y2={cy + 18} stroke="#cbd5e1" strokeWidth="1.5" strokeDasharray="2 2" strokeLinecap="round" />
            <line x1={cx - 20} y1={cy} x2={cx + 20} y2={cy} stroke="#cbd5e1" strokeWidth="1.5" strokeDasharray="2 2" strokeLinecap="round" />
          </svg>

          <div className="absolute bottom-1 inset-x-1 flex justify-between text-[7px] font-mono font-bold px-1.5">
            <span className="opacity-0">·</span>
            <span className={currentGearKey === '2' ? 'text-sky-400 font-black' : 'text-slate-400'}>2</span>
            <span className={currentGearKey === '4' ? 'text-sky-400 font-black' : 'text-slate-400'}>4</span>
            <span className={currentGearKey === '6' ? 'text-sky-400 font-black' : 'text-slate-400'}>6</span>
          </div>
        </div>
      ) : (
        /* STANDARD 5-SPEED MANUAL SUBTLE H-GATE */
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute top-1 inset-x-1.5 flex justify-between text-[7px] font-mono font-bold px-1">
            <span className={currentGearKey === '1' ? 'text-sky-400 font-black' : 'text-slate-400'}>1</span>
            <span className={currentGearKey === '3' ? 'text-sky-400 font-black' : 'text-slate-400'}>3</span>
            <span className={currentGearKey === '5' ? 'text-sky-400 font-black' : 'text-slate-400'}>5</span>
          </div>

          <svg className="w-full h-full opacity-30">
            <line x1={cx - 15} y1={cy - 18} x2={cx - 15} y2={cy + 18} stroke="#cbd5e1" strokeWidth="1.5" strokeDasharray="2 2" strokeLinecap="round" />
            <line x1={cx} y1={cy - 18} x2={cx} y2={cy + 18} stroke="#cbd5e1" strokeWidth="1.5" strokeDasharray="2 2" strokeLinecap="round" />
            <line x1={cx + 15} y1={cy - 18} x2={cx + 15} y2={cy + 18} stroke="#cbd5e1" strokeWidth="1.5" strokeDasharray="2 2" strokeLinecap="round" />
            <line x1={cx - 15} y1={cy} x2={cx + 15} y2={cy} stroke="#cbd5e1" strokeWidth="1.5" strokeDasharray="2 2" strokeLinecap="round" />
          </svg>

          <div className="absolute bottom-1 inset-x-1.5 flex justify-between text-[7px] font-mono font-bold px-1">
            <span className={currentGearKey === '2' ? 'text-sky-400 font-black' : 'text-slate-400'}>2</span>
            <span className={currentGearKey === '4' ? 'text-sky-400 font-black' : 'text-slate-400'}>4</span>
            <span className={currentGearKey === 'R' ? 'text-rose-400 font-black' : 'text-slate-400'}>R</span>
          </div>
        </div>
      )}

      {/* VEHICLE-AUTHENTIC GAITER BOOT & METALLIC SHAFT */}
      <svg className="absolute inset-0 w-full h-full pointer-events-none z-10 overflow-visible">
        <defs>
          <linearGradient id="chromeShaft_v3" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#94a3b8" />
            <stop offset="32%" stopColor="#ffffff" />
            <stop offset="65%" stopColor="#475569" />
            <stop offset="100%" stopColor="#0f172a" />
          </linearGradient>

          <linearGradient id="blackShaft_v3" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#52525b" />
            <stop offset="40%" stopColor="#1c1917" />
            <stop offset="100%" stopColor="#09090b" />
          </linearGradient>

          <radialGradient id="bootLeatherShade_v3" cx="38%" cy="34%" r="68%">
            <stop offset="0%" stopColor="#272a33" />
            <stop offset="65%" stopColor="#12141a" />
            <stop offset="100%" stopColor="#06070a" />
          </radialGradient>

          <radialGradient id="rubberBellowFold_v3" cx="40%" cy="32%" r="68%">
            <stop offset="0%" stopColor="#32343a" />
            <stop offset="65%" stopColor="#16171b" />
            <stop offset="100%" stopColor="#08090c" />
          </radialGradient>
        </defs>

        {/* Gaiter Base Collar themed */}
        {themeMeta.bootStyle === 'rubber_bellows' ? (
          <g>
            {/* Multi-fold heavy vulcanized rubber bellows */}
            <ellipse cx={cx} cy={cy + 3} rx={24} ry={16} fill="#07080a" />
            <ellipse cx={cx} cy={cy + 2} rx={22.5} ry={14.5} fill="url(#rubberBellowFold_v3)" stroke="#3f424a" strokeWidth="1.1" />
            <ellipse cx={cx} cy={cy} rx={18} ry={11.5} fill="#0b0c0f" stroke="#2d3038" strokeWidth="1" />
            <ellipse cx={cx} cy={cy - 1} rx={14.5} ry={9} fill="url(#rubberBellowFold_v3)" stroke="#3f424a" strokeWidth="0.9" />
            <ellipse cx={cx} cy={cy - 2} rx={10} ry={6.2} fill="#090a0d" stroke="#27272a" strokeWidth="0.8" />
          </g>
        ) : themeMeta.bootStyle === 'vintage_pleated' ? (
          <g>
            {/* Polished chrome console bezel with pleated vinyl gaiter */}
            <ellipse cx={cx} cy={cy + 1} rx={23} ry={16} fill="#090a0d" opacity="0.6" />
            <ellipse cx={cx} cy={cy} rx={22} ry={15} fill="url(#chromeShaft_v3)" stroke="#64748b" strokeWidth="1.1" />
            <ellipse cx={cx} cy={cy} rx={18} ry={11.8} fill="url(#bootLeatherShade_v3)" stroke="#44403c" strokeWidth="0.9" />
            <line x1={cx - 14} y1={cy - 5} x2={cx - 4} y2={cy - 1} stroke="#3f3a36" strokeWidth="1" />
            <line x1={cx + 14} y1={cy - 5} x2={cx + 4} y2={cy - 1} stroke="#3f3a36" strokeWidth="1" />
            <line x1={cx - 14} y1={cy + 5} x2={cx - 4} y2={cy + 1} stroke="#3f3a36" strokeWidth="1" />
            <line x1={cx + 14} y1={cy + 5} x2={cx + 4} y2={cy + 1} stroke="#3f3a36" strokeWidth="1" />
          </g>
        ) : themeMeta.bootStyle === 'sport_alcantara' ? (
          <g>
            {/* Alcantara boot with red contrast French double-stitching */}
            <ellipse cx={cx} cy={cy} rx={22} ry={15} fill="#0b0d12" stroke="#334155" strokeWidth="1.2" />
            <ellipse cx={cx} cy={cy} rx={19} ry={12.5} fill="url(#bootLeatherShade_v3)" stroke="#dc2626" strokeWidth="0.9" strokeDasharray="2.2 1.8" />
            <line x1={cx - 14} y1={cy + 7} x2={cx - 5} y2={cy + 2} stroke="#dc2626" strokeWidth="0.9" strokeDasharray="1.8 1.5" />
            <line x1={cx + 14} y1={cy + 7} x2={cx + 5} y2={cy + 2} stroke="#dc2626" strokeWidth="0.9" strokeDasharray="1.8 1.5" />
            <ellipse cx={cx} cy={cy} rx={11} ry={7} fill="#06070a" stroke="#1e293b" strokeWidth="0.8" />
          </g>
        ) : themeMeta.bootStyle === 'luxury_leather' ? (
          <g>
            {/* Satin champagne silver bezel + gathered Nappa leather */}
            <ellipse cx={cx} cy={cy + 1} rx={23} ry={16} fill="#090a0d" opacity="0.55" />
            <ellipse cx={cx} cy={cy} rx={22} ry={15} fill="url(#chromeShaft_v3)" stroke="#94a3b8" strokeWidth="1.1" />
            <ellipse cx={cx} cy={cy} rx={18.5} ry={12} fill="url(#bootLeatherShade_v3)" stroke="#334155" strokeWidth="0.9" />
            <ellipse cx={cx} cy={cy} rx={12} ry={7.5} fill="#090b10" stroke="#272b36" strokeWidth="0.8" />
          </g>
        ) : (
          <g>
            {/* Standard / Rugged leatherette boot with subtle pleats */}
            <ellipse cx={cx} cy={cy} rx={21} ry={14.5} fill="#161920" stroke="#334155" strokeWidth="1.1" />
            <ellipse cx={cx} cy={cy} rx={17.5} ry={11.5} fill="url(#bootLeatherShade_v3)" stroke="#272c38" strokeWidth="0.9" />
            <line x1={cx - 12} y1={cy - 4} x2={cx - 4} y2={cy - 1} stroke="#2a2f3a" strokeWidth="0.9" />
            <line x1={cx + 12} y1={cy + 4} x2={cx + 4} y2={cy + 1} stroke="#2a2f3a" strokeWidth="0.9" />
            <ellipse cx={cx} cy={cy} rx={10.5} ry={6.8} fill="#07090d" stroke="#1e293b" strokeWidth="0.8" />
          </g>
        )}

        {/* Cast Shaft Shadow on Boot */}
        <line
          x1={cx + 1.5}
          y1={cy + 2}
          x2={knobX + 1.5}
          y2={knobY + 2}
          stroke="#000000"
          strokeOpacity="0.5"
          strokeWidth={themeMeta.shaftStyle === 'chrome_slender' ? '6' : '8'}
          strokeLinecap="round"
        />

        {/* Rod from Pivot (cx, cy) to Knob Base (knobX, knobY) */}
        <line
          x1={cx}
          y1={cy}
          x2={knobX}
          y2={knobY}
          stroke={themeMeta.shaftStyle === 'black_industrial' ? 'url(#blackShaft_v3)' : 'url(#chromeShaft_v3)'}
          strokeWidth={themeMeta.shaftStyle === 'chrome_slender' ? '5' : themeMeta.shaftStyle === 'black_industrial' ? '7.5' : '6.5'}
          strokeLinecap="round"
        />
        {themeMeta.shaftStyle !== 'black_industrial' && (
          <line
            x1={cx - 0.8}
            y1={cy - 0.8}
            x2={knobX - 0.8}
            y2={knobY - 0.8}
            stroke="#ffffff"
            strokeWidth="1.3"
            strokeLinecap="round"
            opacity="0.78"
          />
        )}
      </svg>

      {/* REALISTIC VEHICLE-SPECIFIC SHIFT KNOB */}
      <div
        className="absolute z-20 pointer-events-none scale-75 origin-center"
        style={{
          left: `${knobX}px`,
          top: `${knobY}px`,
          transform: `translate(-50%, -50%) perspective(260px) rotateX(${tiltY}deg) rotateY(${tiltX}deg)`,
          transition: isDragging ? 'none' : 'transform 0.18s cubic-bezier(0.175, 0.885, 0.32, 1.25), left 0.18s cubic-bezier(0.175, 0.885, 0.32, 1.25), top 0.18s cubic-bezier(0.175, 0.885, 0.32, 1.25)',
        }}
      >
        <ShiftKnobModel
          theme={theme}
          isAuto={isAuto}
          isTractor={isTractor}
          is6Speed={is6Speed}
          isHydro2Range={isHydro2Range}
          currentGearKey={currentGearKey}
          localRange={localRange}
          tiltX={tiltX}
          tiltY={tiltY}
        />
      </div>
    </div>
  );
};

/* Realistic Ergonomic Virtual Steering Wheel for Mobile Driving with Multi-Turn & Mechanical Lock */
interface VirtualSteeringWheelProps {
  inputRef: React.MutableRefObject<InputState>;
  speedKmh?: number;
  carType?: string;
}

const VirtualSteeringWheel: React.FC<VirtualSteeringWheelProps> = ({
  inputRef,
  speedKmh = 0,
  carType,
}) => {
  const wheelRef = useRef<HTMLDivElement>(null);
  const [rotationDeg, setRotationDeg] = useState<number>(0);
  const rotationDegRef = useRef<number>(0);
  const isInteractingRef = useRef<boolean>(false);
  const lastTouchAngleRef = useRef<number | null>(null);
  const touchIdRef = useRef<number | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const lastHapticTickRef = useRef<number>(0);
  const hornActiveRef = useRef<boolean>(false);
  const [isHornActive, setIsHornActive] = useState<boolean>(false);

  const theme = getVehicleControlTheme(carType);
  const themeMeta = CONTROL_THEME_META[theme];

  // Maximum physical wheel rotation angle in degrees (+/- 450 deg = 1.25 turns each way, 2.5 turns total lock-to-lock)
  const MAX_WHEEL_DEG = 450;

  const applySteeringAngle = (newDeg: number) => {
    // Hard mechanical lock (упор)
    const clampedDeg = Math.max(-MAX_WHEEL_DEG, Math.min(MAX_WHEEL_DEG, newDeg));
    rotationDegRef.current = clampedDeg;
    setRotationDeg(clampedDeg);

    // Normalize to analog axis (-1.0 left to +1.0 right)
    const axis = clampedDeg / MAX_WHEEL_DEG;
    inputRef.current.steeringAxis = axis;
    inputRef.current.left = axis < -0.06;
    inputRef.current.right = axis > 0.06;

    // Haptic feedback at hard lock and center notch
    const now = performance.now();
    if (Math.abs(clampedDeg) >= MAX_WHEEL_DEG - 0.5 && now - lastHapticTickRef.current > 200) {
      triggerHaptic(20);
      lastHapticTickRef.current = now;
    } else if (Math.abs(clampedDeg) < 8 && now - lastHapticTickRef.current > 180) {
      triggerHaptic(8);
      lastHapticTickRef.current = now;
    }
  };

  const handlePointerDown = (clientX: number, clientY: number, touchId?: number) => {
    if (!wheelRef.current) return;
    const rect = wheelRef.current.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;

    const dx = clientX - cx;
    const dy = clientY - cy;
    const distSq = dx * dx + dy * dy;

    // Stop auto-centering animation immediately when grabbed
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }

    if (touchId !== undefined) {
      touchIdRef.current = touchId;
    }
    isInteractingRef.current = true;

    // Center horn hub check (radius < 17px)
    if (distSq < 17 * 17) {
      if (!hornActiveRef.current) {
        hornActiveRef.current = true;
        setIsHornActive(true);
        inputRef.current.hornH = true;
        triggerHaptic(20);
      }
      lastTouchAngleRef.current = null;
      return;
    }

    // Grab the wheel at current touch angle without jumping!
    // Angle relative to top vertical (0 deg = up, +rad = clockwise, -rad = counterclockwise)
    const angleRad = Math.atan2(dx, -dy);
    lastTouchAngleRef.current = angleRad;
  };

  const handlePointerMove = (clientX: number, clientY: number) => {
    if (!wheelRef.current || !isInteractingRef.current) return;
    const rect = wheelRef.current.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;

    const dx = clientX - cx;
    const dy = clientY - cy;
    const distSq = dx * dx + dy * dy;

    // Release horn if dragged outside center hub
    if (hornActiveRef.current && distSq >= 19 * 19) {
      hornActiveRef.current = false;
      setIsHornActive(false);
      inputRef.current.hornH = false;
    }

    // If horn is active, don't rotate wheel
    if (hornActiveRef.current) return;

    // Current angle relative to top vertical
    const currentAngleRad = Math.atan2(dx, -dy);

    if (lastTouchAngleRef.current === null) {
      lastTouchAngleRef.current = currentAngleRad;
      return;
    }

    // Calculate angular delta between consecutive frames
    let deltaRad = currentAngleRad - lastTouchAngleRef.current;
    
    // Normalize delta across -PI to +PI boundary (handles circular wraparound seamlessly without snapping)
    while (deltaRad > Math.PI) deltaRad -= 2 * Math.PI;
    while (deltaRad < -Math.PI) deltaRad += 2 * Math.PI;

    const deltaDeg = (deltaRad * 180) / Math.PI;

    // Only apply if finger is sufficiently away from dead center
    if (distSq > 11 * 11) {
      const prevDeg = rotationDegRef.current;
      const targetDeg = prevDeg + deltaDeg;

      // Haptic bump on hitting hard mechanical stop
      if ((prevDeg < MAX_WHEEL_DEG && targetDeg >= MAX_WHEEL_DEG) ||
          (prevDeg > -MAX_WHEEL_DEG && targetDeg <= -MAX_WHEEL_DEG)) {
        triggerHaptic(18);
      }

      applySteeringAngle(targetDeg);
    }

    lastTouchAngleRef.current = currentAngleRad;
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (touchIdRef.current !== null) return;
    const touch = e.changedTouches[0];
    handlePointerDown(touch.clientX, touch.clientY, touch.identifier);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (touchIdRef.current === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === touchIdRef.current) {
        handlePointerMove(e.changedTouches[i].clientX, e.changedTouches[i].clientY);
        break;
      }
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (touchIdRef.current === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === touchIdRef.current) {
        endInteraction();
        break;
      }
    }
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    handlePointerDown(e.clientX, e.clientY);

    const onMouseMove = (me: MouseEvent) => {
      handlePointerMove(me.clientX, me.clientY);
    };

    const onMouseUp = () => {
      endInteraction();
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  const endInteraction = () => {
    isInteractingRef.current = false;
    touchIdRef.current = null;
    lastTouchAngleRef.current = null;

    if (hornActiveRef.current) {
      hornActiveRef.current = false;
      setIsHornActive(false);
      inputRef.current.hornH = false;
    }

    // On stationary vehicle (0 km/h), tire dry friction holds the wheels and steering wheel in place!
    // Auto-centering only occurs when the vehicle is rolling (caster effect).
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }

    const currentSpeed = speedKmh || 0;
    if (currentSpeed < 2.0 || Math.abs(rotationDegRef.current) < 1.0) {
      return;
    }

    let lastTime = performance.now();
    const returnStep = (now: number) => {
      if (isInteractingRef.current) {
        animFrameRef.current = null;
        return;
      }

      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const spd = speedKmh || 0;
      if (spd < 2.0) {
        // Vehicle stopped rolling: hold steering wheel at current angle
        animFrameRef.current = null;
        return;
      }

      // Realistic caster self-aligning torque: proportional to rolling speed up to ~30 km/h
      const casterForce = Math.min(1.0, spd / 30.0);
      const returnSpeedDegPerSec = 175.0 * casterForce;

      const currentDeg = rotationDegRef.current;
      const step = Math.sign(currentDeg) * Math.min(Math.abs(currentDeg), returnSpeedDegPerSec * dt);

      if (Math.abs(currentDeg) <= 1.5 || Math.abs(step) >= Math.abs(currentDeg)) {
        applySteeringAngle(0);
        animFrameRef.current = null;
      } else {
        applySteeringAngle(currentDeg - step);
        animFrameRef.current = requestAnimationFrame(returnStep);
      }
    };

    animFrameRef.current = requestAnimationFrame(returnStep);
  };

  // Speed-based dynamic caster update: if the vehicle accelerates while the wheel was left turned,
  // the rolling motion will naturally spin the steering wheel back towards 0 degrees
  useEffect(() => {
    if (isInteractingRef.current) return;
    if (Math.abs(rotationDegRef.current) < 1.5) return;

    const currentSpeed = speedKmh || 0;
    if (currentSpeed < 2.0) {
      // Stopped on the spot: do not auto-center, hold position
      return;
    }

    if (animFrameRef.current) return; // Already unwinding

    let lastTime = performance.now();
    const returnStep = (now: number) => {
      if (isInteractingRef.current) {
        animFrameRef.current = null;
        return;
      }

      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const spd = speedKmh || 0;
      if (spd < 2.0) {
        animFrameRef.current = null;
        return;
      }

      const casterForce = Math.min(1.0, spd / 30.0);
      const returnSpeedDegPerSec = 175.0 * casterForce;

      const currentDeg = rotationDegRef.current;
      const step = Math.sign(currentDeg) * Math.min(Math.abs(currentDeg), returnSpeedDegPerSec * dt);

      if (Math.abs(currentDeg) <= 1.5 || Math.abs(step) >= Math.abs(currentDeg)) {
        applySteeringAngle(0);
        animFrameRef.current = null;
      } else {
        applySteeringAngle(currentDeg - step);
        animFrameRef.current = requestAnimationFrame(returnStep);
      }
    };

    animFrameRef.current = requestAnimationFrame(returnStep);
  }, [speedKmh]);

  useEffect(() => {
    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
  }, []);

  const isAtLeftLock = rotationDeg <= -MAX_WHEEL_DEG + 1;
  const isAtRightLock = rotationDeg >= MAX_WHEEL_DEG - 1;
  const turnsCount = (rotationDeg / 360).toFixed(1);

  return (
    <div
      ref={wheelRef}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      onMouseDown={handleMouseDown}
      className="relative w-28 h-28 sm:w-30 sm:h-30 select-none touch-none flex items-center justify-center pointer-events-auto cursor-grab active:cursor-grabbing shrink-0"
      title={`${themeMeta.wheelName} (крутите по кругу для плавного управления)`}
    >
      {/* ANGLE READOUT (no background) */}
      <div className="absolute inset-x-0 top-0 flex items-center justify-center pointer-events-none">
        <div className="flex items-center gap-1 text-[7.5px] font-mono font-bold [text-shadow:0_1px_3px_rgba(0,0,0,0.9)]">
          <span style={{ color: themeMeta.accentColor }} className="font-black">
            {themeMeta.badgeText}
          </span>
          <span className="text-white/50">·</span>
          <span className={isAtLeftLock || isAtRightLock ? 'text-amber-400 font-black' : 'text-white/80'}>
            {Math.abs(Math.round(rotationDeg))}°
          </span>
          {(isAtLeftLock || isAtRightLock) && (
            <span className="text-[6.5px] text-amber-300 font-black">УПОР</span>
          )}
        </div>
      </div>

      {/* ROTATING VEHICLE-AUTHENTIC STEERING WHEEL */}
      <div
        className="w-[102px] h-[102px] sm:w-[108px] sm:h-[108px] transition-transform duration-75 ease-out relative pointer-events-none"
        style={{ transform: `rotate(${rotationDeg}deg)` }}
      >
        <SteeringWheelModel
          theme={theme}
          isHornActive={isHornActive}
          carType={carType}
        />
      </div>
    </div>
  );
};

export const MobileTouchControls: React.FC<MobileTouchControlsProps> = ({
  inputRef,
  isInVehicle,
  player = null,
  cameraAngle = 0,
  onWeaponAction,
  hasHeldWaterHose = false,
  onResetVehicle,
  onOpenMap,
  onOpenSpawnMenu,
  onToggleConsole,
  onZoomIn,
  onZoomOut,
  onOpenRadialMenu,
  activeCarName,
  speedKmh = 0,
  activeTurnSignal = 'none',
  onToggleTurnSignal,
  gear = 'D',
  transmissionType = 'AUTO',
  transmissionKind,
  gearCount,
  onSelectGear,
  onToggleEngine,
  isEngineRunning = true,
  hasTransferCase,
  transferCaseMode,
  onToggleTransferCase,
  carType,
  tractorRange,
  headlightMode = 'off',
  onToggleHeadlights,
  isFrontFogOn = false,
  onToggleFrontFog,
  isRearFogOn = false,
  onToggleRearFog,
  hasRoadTrainLights = false,
  isRoadTrainLightsOn = false,
  onToggleRoadTrainLights,
  tractorBrakeLatch = true,
  uiScale = TOUCH_UI_AUTO,
  hideDriveControls = false,
}) => {
  const scale = useTouchUiScale(
    uiScale,
    `${isInVehicle ? 'v' : 'f'}${hideDriveControls ? 'h' : ''}${hasRoadTrainLights ? 't' : ''}${getActiveHeldWeapon(player) ? 'w' : ''}${hasHeldWaterHose ? 'o' : ''}`
  );
  // Joystick State (Used for Pedestrian Walking)
  const [joystickActive, setJoystickActive] = useState<boolean>(false);
  const [joystickCenter, setJoystickCenter] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [joystickKnob, setJoystickKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const joystickTouchId = useRef<number | null>(null);

  // Twin-Stick Fire & Aim Pad State (On-foot Weapons)
  const activeWeapon = !isInVehicle ? getActiveHeldWeapon(player) : null;
  const heldWeapon = activeWeapon || (!isInVehicle ? getReloadableHeldWeapon(player, player?.weaponRuntime?.reloadState?.hand) : null);
  const heldWeaponId = activeWeapon?.item.itemId ?? null;
  const [isFiringPad, setIsFiringPad] = useState<boolean>(false);
  const [fireKnob, setFireKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isAdsOn, setIsAdsOn] = useState<boolean>(() => !!inputRef.current.isRightMouseDown);
  const fireTouchIdRef = useRef<number | null>(null);
  const fireStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const lastTouchBtnMsRef = useRef<number>(0);

  // Driving and walking share the same input flags. Controls unmount on enter / exit without a
  // touchend, and a parked steering wheel stays turned, so the character would walk by itself.
  const wasInVehicleRef = useRef(isInVehicle);
  useEffect(() => {
    if (wasInVehicleRef.current === isInVehicle) return;
    wasInVehicleRef.current = isInVehicle;
    joystickTouchId.current = null;
    setJoystickActive(false);
    const input = inputRef.current;
    input.forward = false;
    input.backward = false;
    input.left = false;
    input.right = false;
    input.handbrake = false;
    input.sprint = false;
    input.jump = false;
    input.hornH = false;
    input.brakeLeft = false;
    input.brakeRight = false;
    input.steeringAxis = undefined;
    input.moveAxisX = undefined;
    input.moveAxisY = undefined;
  }, [isInVehicle, inputRef]);

  // Reset mobile firing / ADS states cleanly when holstering weapon or entering a vehicle
  useEffect(() => {
    if (isInVehicle || !heldWeaponId) {
      if (fireTouchIdRef.current !== null) {
        fireTouchIdRef.current = null;
        inputRef.current.isMouseDown = false;
        setIsFiringPad(false);
        setFireKnob({ x: 0, y: 0 });
      }
      if (inputRef.current.lastPointerType === 'touch' && inputRef.current.isRightMouseDown) {
        inputRef.current.isRightMouseDown = false;
        setIsAdsOn(false);
      }
    }
  }, [isInVehicle, heldWeaponId, inputRef]);

  const applyTwinStickAim = (dx: number, dy: number) => {
    const dist = Math.hypot(dx, dy);
    const maxKnobR = 22;
    const clamped = Math.min(dist, maxKnobR);
    const angle = Math.atan2(dy, dx);
    setFireKnob({
      x: Math.cos(angle) * clamped,
      y: Math.sin(angle) * clamped,
    });

    if (dist > 6) {
      const screenReach = Math.min(window.innerWidth, window.innerHeight) * (0.22 + 0.16 * (clamped / maxKnobR));
      inputRef.current.mouseX = window.innerWidth / 2 + Math.cos(angle) * screenReach;
      inputRef.current.mouseY = window.innerHeight / 2 + Math.sin(angle) * screenReach;
      inputRef.current.hasTouchAimTarget = true;
      if (player) {
        player.aimAngle = angle + cameraAngle + Math.PI / 2;
      }
    }
  };

  const handleFirePadTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (fireTouchIdRef.current !== null) return;
    const touch = e.changedTouches[0];
    fireTouchIdRef.current = touch.identifier;
    fireStartRef.current = { x: touch.clientX, y: touch.clientY };
    inputRef.current.lastPointerType = 'touch';
    inputRef.current.isMouseDown = true;
    setIsFiringPad(true);
    setFireKnob({ x: 0, y: 0 });
    triggerHaptic(18);
    sound.resume();
  };

  const handleFirePadTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (fireTouchIdRef.current === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const touch = e.changedTouches[i];
      if (touch.identifier === fireTouchIdRef.current) {
        applyTwinStickAim(touch.clientX - fireStartRef.current.x, touch.clientY - fireStartRef.current.y);
        break;
      }
    }
  };

  const handleFirePadTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (fireTouchIdRef.current === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === fireTouchIdRef.current) {
        fireTouchIdRef.current = null;
        inputRef.current.isMouseDown = false;
        setIsFiringPad(false);
        setFireKnob({ x: 0, y: 0 });
        break;
      }
    }
  };

  const runWeaponTap = (fn: () => void) => {
    const now = performance.now();
    if (now - lastTouchBtnMsRef.current < 160) return;
    lastTouchBtnMsRef.current = now;
    fn();
    onWeaponAction?.();
  };

  // Joystick touch handlers
  const handleJoystickStart = (e: React.TouchEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (joystickTouchId.current !== null) return;
    const touch = e.changedTouches[0];
    const rect = e.currentTarget.getBoundingClientRect();
    // The zone is CSS-scaled: convert screen px to the element's own px
    const k = rect.width / e.currentTarget.offsetWidth || 1;
    const x = (touch.clientX - rect.left) / k;
    const y = (touch.clientY - rect.top) / k;

    joystickTouchId.current = touch.identifier;
    setJoystickCenter({ x, y });
    setJoystickKnob({ x: 0, y: 0 });
    setJoystickActive(true);
    triggerHaptic(12);
  };

  const handleJoystickMove = (e: React.TouchEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (joystickTouchId.current === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const touch = e.changedTouches[i];
      if (touch.identifier === joystickTouchId.current) {
        const rect = e.currentTarget.getBoundingClientRect();
        const k = rect.width / e.currentTarget.offsetWidth || 1;
        const touchX = (touch.clientX - rect.left) / k;
        const touchY = (touch.clientY - rect.top) / k;

        const rawDx = touchX - joystickCenter.x;
        const rawDy = touchY - joystickCenter.y;
        const dist = Math.hypot(rawDx, rawDy);
        const maxRadius = 34;

        const clampedDist = Math.min(dist, maxRadius);
        const angle = Math.atan2(rawDy, rawDx);

        const knobX = Math.cos(angle) * clampedDist;
        const knobY = Math.sin(angle) * clampedDist;

        setJoystickKnob({ x: knobX, y: knobY });

        // Normalize direction inputs (-1 to 1 threshold)
        const normX = knobX / maxRadius;
        const normY = knobY / maxRadius;
        const threshold = 0.28;

        inputRef.current.forward = normY < -threshold;
        inputRef.current.backward = normY > threshold;
        inputRef.current.left = normX < -threshold;
        inputRef.current.right = normX > threshold;
        // Booleans only give 8 directions; the exact stick vector gives free rotation
        const isPushed = inputRef.current.forward || inputRef.current.backward || inputRef.current.left || inputRef.current.right;
        inputRef.current.moveAxisX = isPushed ? normX : undefined;
        inputRef.current.moveAxisY = isPushed ? normY : undefined;
        break;
      }
    }
  };

  const handleJoystickEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (joystickTouchId.current === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === joystickTouchId.current) {
        joystickTouchId.current = null;
        setJoystickActive(false);
        setJoystickKnob({ x: 0, y: 0 });

        inputRef.current.forward = false;
        inputRef.current.backward = false;
        inputRef.current.left = false;
        inputRef.current.right = false;
        inputRef.current.moveAxisX = undefined;
        inputRef.current.moveAxisY = undefined;
        break;
      }
    }
  };

  return (
    <div id="mobile-touch-overlay" className="fixed inset-0 pointer-events-none z-30 select-none overflow-hidden touch-none font-mono">
      
      {/* CONDITIONAL HOSE SPRAY / SUCTION HOLD BUTTON (ONLY WHILE HOLDING WATER / VACUUM HOSE) */}
      {hasHeldWaterHose && !isInVehicle && (
        <div
          className="absolute top-[52px] left-2.5 flex flex-col gap-1.5 pointer-events-auto z-30 origin-top-left"
          style={{ transform: `scale(${scale})` }}
        >
          <button
            type="button"
            onPointerDown={() => {
              triggerHaptic(15);
              inputRef.current.actionE = true;
            }}
            onPointerUp={() => {
              inputRef.current.actionE = false;
            }}
            onPointerCancel={() => {
              inputRef.current.actionE = false;
            }}
            onTouchEnd={(e) => {
              e.preventDefault();
              e.stopPropagation();
              inputRef.current.actionE = false;
            }}
            className="w-11 h-11 rounded-xl border bg-[#c9922b]/40 text-white border-[#c9922b]/80 flex items-center justify-center shadow-lg transition-all active:scale-90 cursor-pointer"
            title="Подача / всасывание"
          >
            <Droplet className="w-5 h-5 text-white" />
          </button>
        </div>
      )}

      {/* IN-VEHICLE WINDSHIELD GLANCE ZONE (Swipe road area to glance ahead/sideways with elastic return) */}
      {isInVehicle && <VehicleWindshieldGlanceZone inputRef={inputRef} />}

      {/* LEFT BOTTOM ZONE: STEERING WHEEL (IN CAR) OR VIRTUAL JOYSTICK (ON FOOT) */}
      {isInVehicle ? (
        <div 
          id="touch-steering-cluster" 
          className="absolute bottom-2.5 left-2.5 pointer-events-auto flex flex-col items-center gap-1.5 z-40 touch-none origin-bottom-left"
          style={{ transform: `scale(${scale})`, ...(hideDriveControls ? { display: 'none' } : {}) }}
        >
          {/* TURN SIGNAL / INDICATORS BAR ABOVE STEERING WHEEL */}
          <div id="touch-turn-signals" className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => { triggerHaptic(12); onToggleTurnSignal?.('left'); }}
              className={`w-10 h-10 border rounded-xl flex items-center justify-center shadow-md transition-all ${
                activeTurnSignal === 'left'
                  ? 'bg-[#c9922b]/45 text-white border-[#c9922b] font-bold scale-95'
                  : 'bg-[rgba(34,36,42,0.72)] text-slate-200 border-white/15 hover:border-white/30'
              }`}
              title="Левый поворотник"
            >
              <ChevronLeft className="w-5 h-5 stroke-[2.5]" />
            </button>
            
            <button
              type="button"
              onClick={() => { triggerHaptic(15); onToggleTurnSignal?.('hazard'); }}
              className={`w-10 h-10 border rounded-xl flex items-center justify-center shadow-md transition-all ${
                activeTurnSignal === 'hazard'
                  ? 'bg-rose-500/35 text-rose-100 border-rose-400 font-bold scale-95'
                  : 'bg-[rgba(34,36,42,0.72)] text-slate-200 border-white/15 hover:border-white/30'
              }`}
              title="Аварийка"
            >
              <AlertTriangle className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => { triggerHaptic(12); onToggleTurnSignal?.('right'); }}
              className={`w-10 h-10 border rounded-xl flex items-center justify-center shadow-md transition-all ${
                activeTurnSignal === 'right'
                  ? 'bg-[#c9922b]/45 text-white border-[#c9922b] font-bold scale-95'
                  : 'bg-[rgba(34,36,42,0.72)] text-slate-200 border-white/15 hover:border-white/30'
              }`}
              title="Правый поворотник"
            >
              <ChevronRight className="w-5 h-5 stroke-[2.5]" />
            </button>
          </div>

          {/* IN VEHICLE: REALISTIC VIRTUAL STEERING WHEEL */}
          <div id="touch-steering-zone">
            <VirtualSteeringWheel inputRef={inputRef} speedKmh={speedKmh} carType={carType} />
          </div>
        </div>
      ) : (
        /* ON FOOT: VIRTUAL ANALOG JOYSTICK */
        <div
          id="touch-joystick-zone"
          className="absolute bottom-0 left-0 w-32 h-32 sm:w-36 sm:h-36 pointer-events-auto touch-none origin-bottom-left"
          style={{ transform: `scale(${scale})` }}
          onTouchStart={handleJoystickStart}
          onTouchMove={handleJoystickMove}
          onTouchEnd={handleJoystickEnd}
          onTouchCancel={handleJoystickEnd}
        >
          {joystickActive ? (
            <div
              className="absolute -translate-x-1/2 -translate-y-1/2 w-22 h-22 rounded-full border border-white/20 bg-white/10 flex items-center justify-center pointer-events-none"
              style={{ left: joystickCenter.x, top: joystickCenter.y }}
            >
              <div
                className="w-9 h-9 rounded-full bg-white/30 border border-white/40 shadow-md transition-transform duration-75"
                style={{
                  transform: `translate(${joystickKnob.x}px, ${joystickKnob.y}px)`,
                }}
              />
            </div>
          ) : (
            <div className="absolute bottom-4 left-4 w-14 h-14 rounded-full border border-white/20 bg-white/10 flex items-center justify-center pointer-events-none opacity-40">
              <div className="w-5 h-5 rounded-full bg-white/25" />
            </div>
          )}
        </div>
      )}

      {/* RIGHT BOTTOM ZONE: ERGONOMIC ACTION BUTTONS */}
      <div 
        id="touch-actions-zone" 
        className="absolute bottom-2.5 right-2.5 sm:bottom-3 sm:right-3 pointer-events-auto flex flex-col items-end gap-1.5 z-40 touch-none origin-bottom-right"
        style={{ transform: `scale(${scale})`, ...(hideDriveControls ? { display: 'none' } : {}) }}
      >
        {/* VEHICLE TOOLBAR: 44px targets. Fog / road-train lights live in the dashboard panel (Gauge button). */}
        {isInVehicle && (
          <div id="touch-vehicle-toolbar" className="flex items-center gap-2">
            {/* ENGINE: kept apart from the horn so a blind tap on the move cannot kill the motor */}
            <button
              type="button"
              onClick={() => {
                triggerHaptic(20);
                onToggleEngine?.();
              }}
              className={`w-11 h-11 rounded-xl flex items-center justify-center font-bold shadow border-2 transition-all active:scale-95 mr-3 ${
                isEngineRunning
                  ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                  : 'bg-rose-600/45 border-rose-400 text-rose-100'
              }`}
              title="Запустить/заглушить двигатель"
              aria-label={isEngineRunning ? 'Заглушить двигатель' : 'Запустить двигатель'}
            >
              <Power className="w-5 h-5" />
            </button>

            {hasTransferCase && (
              <TouchButton
                inputKey="transferCaseToggle"
                inputRef={inputRef}
                hapticMs={20}
                className={`w-11 h-11 border rounded-xl flex items-center justify-center shadow font-black transition-all ${
                  transferCaseMode === 'LOW'
                    ? 'bg-amber-500/20 text-amber-400 border-amber-500/50 shadow-[0_0_10px_rgba(245,158,11,0.2)]'
                    : 'bg-[rgba(34,36,42,0.72)] text-slate-200 border-white/15'
                }`}
                activeClassName="scale-95 brightness-125"
                title="Раздатка (повышенная / пониженная)"
              >
                <span className="flex flex-col items-center leading-none font-mono">
                  <span className="text-[12px] font-black">{transferCaseMode === 'LOW' ? 'LO' : 'HI'}</span>
                  <span className="mt-0.5 text-[7px] font-bold text-slate-400">РАЗД</span>
                </span>
              </TouchButton>
            )}

            <button
              type="button"
              onClick={() => { triggerHaptic(15); onOpenRadialMenu?.(); }}
              className="w-11 h-11 bg-[rgba(34,36,42,0.72)] border border-white/15 text-slate-300 active:bg-white/30 active:text-white rounded-xl flex items-center justify-center shadow font-bold transition-all"
              title="Приборы: ПТФ, огни автопоезда, дифференциалы"
              aria-label="Панель приборов"
            >
              <Gauge className="w-5 h-5 text-emerald-400" />
            </button>

            <button
              type="button"
              onClick={() => { triggerHaptic(15); onToggleHeadlights?.(); }}
              className={`w-11 h-11 rounded-xl flex items-center justify-center border transition-all active:scale-95 ${
                headlightMode === 'high'
                  ? 'bg-sky-500/20 text-sky-300 border-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.3)]'
                  : headlightMode === 'low' || headlightMode === 'position'
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400'
                  : 'bg-[rgba(34,36,42,0.72)] text-slate-400 border-white/15'
              }`}
              title="Фары: выкл / габариты / ближний / дальний"
              aria-label={headlightMode === 'high' ? 'Дальний свет' : headlightMode === 'low' ? 'Ближний свет' : headlightMode === 'position' ? 'Габаритные огни' : 'Фары выключены'}
            >
              {headlightMode === 'high' ? (
                <HeadlightHighIcon className="w-6 h-6" />
              ) : headlightMode === 'low' ? (
                <HeadlightLowIcon className="w-6 h-6" />
              ) : headlightMode === 'position' ? (
                <PositionLightsIcon className="w-6 h-6" />
              ) : (
                <HeadlightOffIcon className="w-6 h-6" />
              )}
            </button>

            <TouchButton
              inputKey="hornH"
              inputRef={inputRef}
              hapticMs={15}
              className="w-11 h-11 bg-[rgba(34,36,42,0.72)] border border-white/15 text-slate-300 rounded-xl flex items-center justify-center shadow font-bold"
              activeClassName="bg-white/30 text-white"
              title="Сигнал"
            >
              <Volume2 className="w-5 h-5 text-slate-300" />
            </TouchButton>
          </div>
        )}

        {/* PRIMARY CONTROLS BLOCK */}
        {isInVehicle ? (
          /* VEHICLE DRIVING PEDALS & HANDBRAKE */
          <div className="flex items-end gap-1.5 sm:gap-2">
            {/* PHYSICAL TILTING GEAR STICK LEVER */}
            <GearStickLever
              gear={gear}
              transmissionType={transmissionType}
              transmissionKind={transmissionKind}
              gearCount={gearCount}
              carType={carType}
              tractorRange={tractorRange}
              onSelectGear={onSelectGear}
            />

            {/* DRIFT / HANDBRAKE */}
            <TouchButton
              inputKey="handbrake"
              inputRef={inputRef}
              hapticMs={20}
              className="w-11 h-11 bg-[rgba(34,36,42,0.72)] border border-white/15 text-slate-300 rounded-xl flex items-center justify-center "
              activeClassName="bg-white/30 text-white border-white/45"
              title="Ручной тормоз"
            >
              <HandbrakeIcon className="w-6 h-6 text-slate-300" />
            </TouchButton>

            {/* BRAKE PEDAL */}
            {carType && carType.startsWith('tractor_') && tractorBrakeLatch === false ? (
              <div className="flex gap-1 h-18">
                {/* LEFT BRAKE PEDAL */}
                <TouchButton
                  inputKey="brakeLeft"
                  inputRef={inputRef}
                  hapticMs={15}
                  className="w-8 h-18 bg-[rgba(34,36,42,0.72)] border border-white/15 text-slate-200 rounded-xl flex flex-col items-center justify-center "
                  activeClassName="bg-rose-500/40 text-white border-rose-400"
                >
                  <ChevronDown className="w-4 h-4 text-rose-400 stroke-[2.5]" />
                  <span className="text-[8px] font-extrabold font-mono text-rose-300">Л</span>
                </TouchButton>

                {/* RIGHT BRAKE PEDAL */}
                <TouchButton
                  inputKey="brakeRight"
                  inputRef={inputRef}
                  hapticMs={15}
                  className="w-8 h-18 bg-[rgba(34,36,42,0.72)] border border-white/15 text-slate-200 rounded-xl flex flex-col items-center justify-center "
                  activeClassName="bg-rose-500/40 text-white border-rose-400"
                >
                  <ChevronDown className="w-4 h-4 text-rose-400 stroke-[2.5]" />
                  <span className="text-[8px] font-extrabold font-mono text-rose-300">П</span>
                </TouchButton>
              </div>
            ) : (
              <TouchButton
                inputKey="backward"
                inputRef={inputRef}
                hapticMs={15}
                className="w-12 h-18 bg-[rgba(34,36,42,0.72)] border border-white/15 text-slate-200 rounded-xl flex items-center justify-center "
                activeClassName="bg-white/30 text-white border-white/45"
              >
                <ChevronDown className="w-6 h-6 text-rose-400 stroke-[3]" />
              </TouchButton>
            )}

            {/* ACCELERATOR PEDAL (GAS) */}
            <TouchButton
              inputKey="forward"
              inputRef={inputRef}
              hapticMs={15}
              className="w-14 h-21 bg-[rgba(34,36,42,0.72)] border border-white/20 text-slate-100 rounded-xl flex items-center justify-center "
              activeClassName="bg-white/30 text-white border-white/45"
            >
              <ChevronUp className="w-7 h-7 text-emerald-400 stroke-[3]" />
            </TouchButton>
          </div>
        ) : (
          /* PEDESTRIAN ACTION & COMBAT BUTTONS */
          <div className="flex flex-col items-end gap-1.5">
            {heldWeapon && player && (
              <>
                {/* COMPACT WEAPON UTILITY BAR: MODE / PUMP-INSPECT / BREATH-HOLD / RELOAD */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onTouchEnd={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      runWeaponTap(() => {
                        triggerHaptic(12);
                        cycleWeaponFireMode(player);
                      });
                    }}
                    onClick={() => runWeaponTap(() => {
                      triggerHaptic(12);
                      cycleWeaponFireMode(player);
                    })}
                    className={`h-8 px-2 rounded-lg border font-mono text-[10px] font-extrabold flex items-center justify-center shadow-md active:scale-95 transition ${
                      heldWeapon.state.fireMode === 'safe'
                        ? 'bg-rose-500/25 border-rose-400/70 text-rose-200'
                        : 'bg-[rgba(34,36,42,0.82)] border-[#c9922b]/50 text-[#f0c264]'
                    }`}
                    title="Режим огня / предохранитель"
                  >
                    {getFireModeLabelRu(heldWeapon.state.fireMode)}
                  </button>

                  <button
                    type="button"
                    onTouchEnd={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      runWeaponTap(() => {
                        triggerHaptic(14);
                        inspectOrPumpWeapon(player);
                      });
                    }}
                    onClick={() => runWeaponTap(() => {
                      triggerHaptic(14);
                      inspectOrPumpWeapon(player);
                    })}
                    className={`w-8 h-8 rounded-lg border flex items-center justify-center shadow-md active:scale-95 transition ${
                      heldWeapon.spec.propellant === 'multi_pump' && (heldWeapon.state.pumpStrokes ?? 0) < 3
                        ? 'bg-sky-500/25 border-sky-400/70 text-sky-200'
                        : 'bg-[rgba(34,36,42,0.82)] border-white/20 text-slate-200'
                    }`}
                    title={heldWeapon.spec.propellant === 'multi_pump' ? 'Накачать воздух' : 'Осмотр патронника'}
                  >
                    {heldWeapon.spec.propellant === 'multi_pump' ? (
                      <Gauge className="w-4 h-4 text-sky-300" />
                    ) : (
                      <Eye className="w-4 h-4 text-slate-200" />
                    )}
                  </button>

                  {isAdsOn && !!inputRef.current.isRightMouseDown && (
                    <TouchButton
                      inputKey="sprint"
                      inputRef={inputRef}
                      hapticMs={12}
                      title="Удерживайте для задержки дыхания"
                      className="h-8 px-2 bg-[rgba(34,36,42,0.82)] border border-sky-400/45 text-sky-200 rounded-lg flex items-center gap-1 shadow-md"
                      activeClassName="bg-sky-500/35 border-sky-300 text-white"
                    >
                      <Wind className="w-3.5 h-3.5 text-sky-300" />
                      <span className="text-[9px] font-bold">ВДОХ</span>
                    </TouchButton>
                  )}

                  <button
                    type="button"
                    onTouchEnd={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      runWeaponTap(() => {
                        triggerHaptic(18);
                        startWeaponReload(player);
                      });
                    }}
                    onClick={() => runWeaponTap(() => {
                      triggerHaptic(18);
                      startWeaponReload(player);
                    })}
                    className={`w-9 h-8 rounded-lg border flex items-center justify-center shadow-md active:scale-95 transition ${
                      heldWeapon.state.isJammed
                        ? 'bg-rose-500/35 border-rose-400 text-rose-100 animate-pulse'
                        : player.weaponRuntime?.reloadState
                        ? 'bg-[#c9922b]/35 border-[#e0ab45] text-[#f0c264]'
                        : 'bg-[rgba(34,36,42,0.82)] border-white/20 text-slate-100'
                    }`}
                    title="Перезарядка / взведение / устранение клина"
                  >
                    <RotateCw className={`w-4 h-4 ${player.weaponRuntime?.reloadState ? 'animate-spin text-[#f0c264]' : ''}`} />
                  </button>
                </div>

                {/* PRIMARY COMBAT ROW: ADS TOGGLE + TWIN-STICK FIRE PAD */}
                {activeWeapon && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onTouchEnd={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      runWeaponTap(() => {
                        triggerHaptic(15);
                        const next = !inputRef.current.isRightMouseDown;
                        inputRef.current.lastPointerType = 'touch';
                        inputRef.current.isRightMouseDown = next;
                        setIsAdsOn(next);
                      });
                    }}
                    onClick={() => runWeaponTap(() => {
                      triggerHaptic(15);
                      const next = !inputRef.current.isRightMouseDown;
                      inputRef.current.isRightMouseDown = next;
                      setIsAdsOn(next);
                    })}
                    className={`w-12 h-12 rounded-xl border flex flex-col items-center justify-center gap-0.5 shadow-lg active:scale-95 transition ${
                      isAdsOn && !!inputRef.current.isRightMouseDown
                        ? 'bg-[#c9922b]/40 border-[#e0ab45] text-[#f5d084] shadow-[0_0_12px_rgba(224,171,69,0.32)]'
                        : 'bg-[rgba(34,36,42,0.78)] border-white/20 text-slate-200'
                    }`}
                    title="Прицеливание (вкл/выкл)"
                  >
                    <Target className={`w-5 h-5 ${isAdsOn && !!inputRef.current.isRightMouseDown ? 'text-[#f5d084]' : 'text-slate-200'}`} />
                    <span className="text-[7.5px] font-black tracking-wider leading-none">ПРИЦЕЛ</span>
                  </button>

                  {/* TWIN-STICK FIRE & AIM PAD (TAP/HOLD TO SHOOT, DRAG TO AIM 360) */}
                  <div
                    id="touch-fire-stick"
                    onTouchStart={handleFirePadTouchStart}
                    onTouchMove={handleFirePadTouchMove}
                    onTouchEnd={handleFirePadTouchEnd}
                    onTouchCancel={handleFirePadTouchEnd}
                    className={`relative w-[68px] h-[68px] rounded-full border-2 flex items-center justify-center shadow-xl touch-none select-none transition-colors ${
                      isFiringPad
                        ? 'bg-rose-500/35 border-[#f0c264] shadow-[0_0_18px_rgba(224,171,69,0.4)]'
                        : 'bg-[rgba(34,36,42,0.82)] border-[#c9922b]/75'
                    }`}
                    title="Зажмите для стрельбы, ведите палец по кругу для наведения"
                  >
                    <div
                      className={`w-11 h-11 rounded-full border flex flex-col items-center justify-center pointer-events-none transition-transform duration-75 ${
                        isFiringPad
                          ? 'bg-[#c9922b]/55 border-[#f5d084] text-white'
                          : 'bg-white/10 border-white/25 text-[#f0c264]'
                      }`}
                      style={{ transform: `translate(${fireKnob.x}px, ${fireKnob.y}px)` }}
                    >
                      <Crosshair className="w-5 h-5" />
                      <span className="text-[7px] font-black tracking-wider leading-none mt-0.5">ОГОНЬ</span>
                    </div>
                  </div>
                </div>
                )}
              </>
            )}

            {/* MOBILITY ROW: JUMP + SPRINT */}
            <div className="flex items-end gap-2">

              {/* JUMP (SPACE) */}
              <TouchButton
                inputKey="jump"
                inputRef={inputRef}
                hapticMs={20}
                title="Прыжок (Пробел)"
                className="w-11 h-11 bg-[rgba(34,36,42,0.72)] border border-white/15 text-slate-300 rounded-xl flex items-center justify-center "
                activeClassName="bg-white/30 text-white border-white/45"
              >
                <ArrowUp className="w-5 h-5 text-slate-200" />
              </TouchButton>

              {/* SPRINT BUTTON (SHIFT) */}
              <TouchButton
                inputKey="sprint"
                inputRef={inputRef}
                hapticMs={20}
                className="w-14 h-14 bg-[rgba(34,36,42,0.72)] border border-white/15 text-slate-200 rounded-xl flex items-center justify-center "
                activeClassName="bg-white/30 text-white border-white/45"
              >
                <Zap className="w-6 h-6 text-slate-200" />
              </TouchButton>
            </div>
          </div>
        )}
      </div>

    </div>
  );
};

