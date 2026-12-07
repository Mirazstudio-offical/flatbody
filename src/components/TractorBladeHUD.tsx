import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronsDown,
  Compass,
  Maximize2,
  Minimize2,
  RotateCcw,
  RotateCw,
  ShieldAlert,
  Waves,
} from 'lucide-react';
import { GameWorld, InputState, Player } from '../types';
import {
  TRACTOR_BLADE_SPECS,
  ensureTractorBladeState,
  getTractorBladeGeometry,
  isTractorWithBlade,
  setTractorBladeCutMode,
  stowTractorBladeForTransport,
  toggleTractorBladeFloat,
} from '../tractorBladeSystem';
import { getKeybindLabel } from '../keybinds';
import { sound } from '../audio';
import { CabLever } from './CabLever';
import './truckConsole.css';

interface TractorBladeHUDProps {
  player: Player | null;
  world: GameWorld | null;
  inputRef: React.MutableRefObject<InputState>;
  isMobileTouch?: boolean;
  speedKmh?: number;
  gear?: number | string;
  hudTick?: number;
  onForceUpdate?: () => void;
}

type InputFlag = keyof InputState;

const stopWorld = {
  onPointerDown: (e: React.SyntheticEvent) => e.stopPropagation(),
  onMouseDown: (e: React.SyntheticEvent) => e.stopPropagation(),
  onMouseMove: (e: React.SyntheticEvent) => e.stopPropagation(),
  onTouchStart: (e: React.SyntheticEvent) => e.stopPropagation(),
  onTouchMove: (e: React.SyntheticEvent) => e.stopPropagation(),
  onWheel: (e: React.SyntheticEvent) => e.stopPropagation(),
};

const setFlag = (inputRef: React.MutableRefObject<InputState>, key: InputFlag, val: boolean) => {
  (inputRef.current as unknown as Record<string, boolean>)[key as string] = val;
};

interface HoldKeyProps {
  inputRef: React.MutableRefObject<InputState>;
  inputKey: InputFlag;
  title: string;
  disabled?: boolean;
  icon: React.ReactNode;
  cap?: string;
}

const HoldKey: React.FC<HoldKeyProps> = ({
  inputRef,
  inputKey,
  title,
  disabled = false,
  icon,
  cap,
}) => {
  const [down, setDown] = useState(false);

  const set = (val: boolean) => {
    if (val && disabled) return;
    setFlag(inputRef, inputKey, val);
    setDown(val);
    if (val) sound.playHydraulicHiss(0.16);
  };

  useEffect(() => {
    if (disabled && down) set(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [disabled]);

  useEffect(() => {
    if (!down) return;
    const stop = () => set(false);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    window.addEventListener('mouseup', stop);
    window.addEventListener('blur', stop);
    window.addEventListener('visibilitychange', stop);
    return () => {
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
      window.removeEventListener('mouseup', stop);
      window.removeEventListener('blur', stop);
      window.removeEventListener('visibilitychange', stop);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [down]);

  return (
    <button
      type="button"
      className={`tc-key${down ? ' is-down' : ''}`}
      disabled={disabled}
      title={title}
      aria-label={title}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        set(true);
      }}
      onPointerUp={(e) => {
        e.stopPropagation();
        set(false);
      }}
      onPointerLeave={() => {
        if (down) set(false);
      }}
      onPointerCancel={() => set(false)}
      onContextMenu={(e) => e.preventDefault()}
    >
      {icon}
      {cap && <span className="tc-cap">{cap}</span>}
    </button>
  );
};

interface LeverRowProps {
  name: string;
  inputRef: React.MutableRefObject<InputState>;
  disabled?: boolean;
  neg: { key: InputFlag; icon: React.ReactNode; cap?: string; title: string };
  pos: { key: InputFlag; icon: React.ReactNode; cap?: string; title: string };
}

const LeverRow: React.FC<LeverRowProps> = ({ name, inputRef, disabled, neg, pos }) => (
  <div className="tc-lever">
    <HoldKey inputRef={inputRef} inputKey={neg.key} icon={neg.icon} cap={neg.cap} title={neg.title} disabled={disabled} />
    <span className="tc-lever-name">{name}</span>
    <HoldKey inputRef={inputRef} inputKey={pos.key} icon={pos.icon} cap={pos.cap} title={pos.title} disabled={disabled} />
  </div>
);

interface BladeCabLeverProps {
  name: string;
  title: string;
  inputRef: React.MutableRefObject<InputState>;
  disabled?: boolean;
  negKey: InputFlag;
  posKey: InputFlag;
}

const BladeCabLever: React.FC<BladeCabLeverProps> = ({
  name,
  title,
  inputRef,
  disabled = false,
  negKey,
  posKey,
}) => {
  const onDir = (dir: -1 | 0 | 1) => {
    setFlag(inputRef, negKey, dir === -1);
    setFlag(inputRef, posKey, dir === 1);
    if (dir !== 0) sound.playHydraulicHiss(0.16);
  };
  return <CabLever name={name} title={title} disabled={disabled} onDirChange={onDir} />;
};

function formatTractorGear(gear: number | string): string {
  // The cab shows the vehicle's gear letter (P/D/R/N) as a string; numeric gears are mapped below
  if (typeof gear === 'string') return gear;
  if (gear < 0) return 'R';
  if (gear === 0) return 'N';
  return String(gear);
}

export const TractorBladeHUD: React.FC<TractorBladeHUDProps> = ({
  player,
  world,
  inputRef,
  isMobileTouch = false,
  speedKmh = 0,
  gear = 0,
  onForceUpdate,
}) => {
  const [collapsed, setCollapsed] = useState(false);

  if (!player || !world) return null;
  if (!player.isInVehicle || !player.currentVehicleId) return null;

  const veh = world.vehicles.find((v) => v.id === player.currentVehicleId) || null;
  if (!veh || !isTractorWithBlade(veh)) return null;

  ensureTractorBladeState(veh);
  const geom = getTractorBladeGeometry(veh);
  const isRunning = !!veh.engineState?.engineRunning;
  const bladePct = Math.round(geom.bladePos * 100);
  const swivelDeg = Math.round(geom.bladeAngleNorm * TRACTOR_BLADE_SPECS.maxSwivelDeg);
  const swivelText = swivelDeg === 0 ? '0°' : swivelDeg > 0 ? `+${swivelDeg}°` : `${swivelDeg}°`;
  const heightText = geom.bladeHeightCm > 0 ? `+${geom.bladeHeightCm} см` : `${geom.bladeHeightCm} см`;

  const upKey = getKeybindLabel('tractorBladeUp');
  const downKey = getKeybindLabel('tractorBladeDown');
  const leftKey = getKeybindLabel('tractorBladeLeft');
  const rightKey = getKeybindLabel('tractorBladeRight');
  const floatKey = getKeybindLabel('tractorBladeFloat');

  const handleStow = () => {
    if (!isRunning) return;
    stowTractorBladeForTransport(veh, player);
    onForceUpdate?.();
  };

  const handleFloatToggle = () => {
    if (!isRunning) return;
    toggleTractorBladeFloat(veh, player);
    onForceUpdate?.();
  };

  const handleCutMode = () => {
    if (!isRunning) return;
    setTractorBladeCutMode(veh, player);
    onForceUpdate?.();
  };

  const handleCenterSwivel = () => {
    if (!isRunning) return;
    veh.tractorBladeAngle = 0;
    veh._tractorBladeAngleVel = 0;
    sound.playHydraulicHiss(0.18);
    onForceUpdate?.();
  };

  if (isMobileTouch) {
    return (
      <>
        <div className="tc tc-card tc-tractor-pill" {...stopWorld}>
          <span className={`tc-dot ${!isRunning ? 'is-bad' : geom.isScrapingGround ? 'is-amber' : 'is-good'}`} />
          <span className="tc-tp-val" title="Подъём и опускание отвала">
            {geom.isFloatMode ? 'Плав.' : 'Отв'} {heightText}
          </span>
          <span className="tc-tp-sep">·</span>
          <span className="tc-tp-val" title="Угол поворота отвала">
            Угл {swivelText}
          </span>
          <span className="tc-tp-sep">·</span>
          <span className="tc-tp-spd">
            {formatTractorGear(gear)} · {Math.round(Math.abs(speedKmh))} км/ч
          </span>
          <button
            type="button"
            className={`tc-tp-btn${geom.isFloatMode ? ' is-active' : ''}`}
            onClick={handleFloatToggle}
            disabled={!isRunning}
            title="Плавающий режим отвала (чистка снега без зарывания)"
            aria-label="Плавающий режим отвала"
          >
            <Waves />
          </button>
          <button
            type="button"
            className="tc-tp-btn"
            onClick={handleStow}
            disabled={!isRunning}
            title="Перевести отвал в транспортное положение"
            aria-label="Перевести отвал в транспортное положение"
          >
            <Minimize2 />
          </button>
        </div>

        <div className="tc tc-bank" {...stopWorld}>
          <BladeCabLever
            name="Подъём отвала"
            title="Потяните вниз — поднять, толкните вверх — опустить"
            inputRef={inputRef}
            disabled={!isRunning}
            negKey="tractorBladeUp"
            posKey="tractorBladeDown"
          />
          <BladeCabLever
            name="Поворот отвала"
            title="Потяните вниз — повернуть влево, толкните вверх — вправо"
            inputRef={inputRef}
            disabled={!isRunning}
            negKey="tractorBladeLeft"
            posKey="tractorBladeRight"
          />
        </div>
      </>
    );
  }

  if (collapsed) {
    return (
      <div className="tc" style={{ left: 16, bottom: 16 }} {...stopWorld}>
        <button
          type="button"
          className="tc-card tc-chip tc-key"
          style={{ width: 'auto', height: 36, background: 'var(--tc-glass)' }}
          onClick={() => {
            sound.playButtonPress();
            setCollapsed(false);
          }}
        >
          <Compass />
          <span>Отвал МТЗ · {heightText} · {swivelText}</span>
          <Maximize2 style={{ width: 14, height: 14 }} />
        </button>
      </div>
    );
  }

  const status = !isRunning
    ? { cls: 'is-bad', text: 'Заглушен' }
    : geom.isFloatMode
    ? { cls: 'is-good', text: 'Плавающий' }
    : geom.bladePos > 0.62
    ? { cls: 'is-amber', text: 'Срез дёрна' }
    : geom.isScrapingGround
    ? { cls: 'is-amber', text: 'Работа' }
    : { cls: 'is-good', text: 'Готов' };

  return (
    <div className="tc tc-card tc-panel" style={{ width: 320 }} {...stopWorld}>
      <div className="tc-head">
        <Compass style={{ width: 16, height: 16, color: '#e0ab45' }} />
        <span className="tc-title">Отвал МТЗ (Р-80)</span>
        <span className={`tc-tag ${status.cls}`}>{status.text}</span>
        <button
          type="button"
          className="tc-fold"
          onClick={() => setCollapsed(true)}
          title="Свернуть пульт"
          aria-label="Свернуть пульт"
        >
          <Minimize2 />
        </button>
      </div>

      <div className="tc-read">
        <div className="tc-read-top">
          <span className="tc-read-k">Опускание / нож</span>
          <span className="tc-read-v">
            {bladePct}%<small>{heightText}</small>
          </span>
        </div>
        <div className={`tc-bar ${geom.isScrapingGround ? 'is-amber' : ''}`}>
          <i style={{ width: `${Math.max(4, bladePct)}%` }} />
        </div>
        <div className="tc-stats" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
          <div className="tc-stat">
            <span>Высота</span>
            <b>{heightText}</b>
          </div>
          <div className="tc-stat">
            <span>Поворот</span>
            <b>{swivelText}</b>
          </div>
          <div className="tc-stat">
            <span>Ширина</span>
            <b>{(TRACTOR_BLADE_SPECS.widthMm / 1000).toFixed(1)} м</b>
          </div>
        </div>
      </div>

      {!isRunning && (
        <div className="tc-warn">
          <ShieldAlert />
          <span>Заведите дизель для работы гидрораспределителя</span>
        </div>
      )}

      <div className="tc-levers">
        <LeverRow
          name="Высота"
          inputRef={inputRef}
          disabled={!isRunning}
          neg={{ key: 'tractorBladeUp', icon: <ArrowUp />, cap: upKey, title: `Поднять отвал [${upKey}]` }}
          pos={{ key: 'tractorBladeDown', icon: <ArrowDown />, cap: downKey, title: `Опустить отвал [${downKey}]` }}
        />
        <LeverRow
          name="Поворот"
          inputRef={inputRef}
          disabled={!isRunning}
          neg={{ key: 'tractorBladeLeft', icon: <RotateCcw />, cap: leftKey, title: `Повернуть влево [${leftKey}]` }}
          pos={{ key: 'tractorBladeRight', icon: <RotateCw />, cap: rightKey, title: `Повернуть вправо [${rightKey}]` }}
        />
      </div>

      <div className="tc-row c2">
        <button
          type="button"
          className={`tc-key${geom.isFloatMode ? ' is-on' : ''}`}
          disabled={!isRunning}
          onClick={handleFloatToggle}
          title={`Плавающий режим гидрораспределителя Р-80 для чистки дорог [${floatKey}]`}
        >
          <Waves />
          <span>Плавающий</span>
          {floatKey && <span className="tc-cap">{floatKey}</span>}
        </button>
        <button
          type="button"
          className={`tc-key${!geom.isFloatMode && geom.bladePos > 0.64 ? ' is-on' : ''}`}
          disabled={!isRunning}
          onClick={handleCutMode}
          title="Принудительное опускание для среза дёрна и планировки грунта"
        >
          <ChevronsDown />
          <span>Срез дёрна</span>
        </button>
      </div>

      <div className="tc-row c2">
        <button
          type="button"
          className="tc-key"
          disabled={!isRunning || Math.abs(geom.bladeAngleNorm) < 0.02}
          onClick={handleCenterSwivel}
          title="Выставить отвал прямо (0 градусов)"
        >
          <span>Прямо 0°</span>
        </button>
        <button
          type="button"
          className="tc-key is-primary"
          disabled={!isRunning}
          onClick={handleStow}
          title="Поднять отвал в транспортное положение"
        >
          <span>Транспорт</span>
        </button>
      </div>
    </div>
  );
};
