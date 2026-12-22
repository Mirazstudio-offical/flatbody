/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Battery,
  CheckCircle2,
  Droplets,
  Flame,
  Gauge,
  Lock,
  Thermometer,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { GroundItem, InventoryItem, Player, Vehicle } from '../types';
import { CAR_CONFIGS } from '../vehicleHelpers';
import { resolveEngineBlueprint } from '../engineBlueprint';
import {
  ENGINE_VARIANTS,
  TRANSMISSION_VARIANTS,
  TUNE_VARIANTS,
  TURBO_KITS,
} from '../powertrainVariants';
import { createItem } from '../items';
import { syncItemContainerProperties } from '../liquidSystem';
import { sound } from '../audio';
import { ShadowHost, attachStageFit } from './ShadowHost';
import { useTopmostEscape } from './gameUi';
import { ItemIconCanvas } from './ItemIconCanvas';
import { EngineBayCanvas, EnginePartId } from './EngineBayCanvas';
import engineBayCss from './engineBay.css?inline';

interface EngineBayModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCloseHood?: () => void;
  vehicle: Vehicle | null;
  player: Player | null;
  groundItems: GroundItem[];
  onUpdateVehicle: (v: Vehicle) => void;
  onUpdatePlayer: (p: Player) => void;
  addNotification: (
    text: string,
    type?: 'heal' | 'food' | 'drink' | 'energy' | 'sleep' | 'warning' | 'pickup' | 'info'
  ) => void;
}

const MAX_COOLANT_ML = 5000;
const MAX_OIL_ML = 4000;
const MAX_OIL_OVERFILL_FACTOR = 1.4;

function getFuelLabelRu(fuel?: string): string {
  switch (fuel) {
    case 'ai92':
      return 'АИ-92';
    case 'ai95':
      return 'АИ-95';
    case 'ai98':
      return 'АИ-98';
    case 'ai100':
      return 'АИ-100';
    case 'diesel':
      return 'Дизель';
    case 'lpg':
      return 'Газ (Пропан)';
    default:
      return 'АИ-92';
  }
}

function getArchitectureShortRu(
  architecture: string,
  cylinders: number,
  orientation: string,
  isMoto: boolean
): string {
  const archLabel =
    architecture === 'v'
      ? `V${cylinders}`
      : architecture === 'boxer'
      ? `Оппозит ${cylinders}`
      : architecture === 'single'
      ? '1 цил.'
      : `R${cylinders}`;
  if (isMoto) return archLabel;
  return `${archLabel}, ${orientation === 'transverse' ? 'поперечн.' : 'продольн.'}`;
}

function getMeterColor(pct: number, warn = 45, bad = 20): string {
  if (pct <= bad) return '#d9745a';
  if (pct <= warn) return '#e0ab45';
  return '#74b86a';
}

const EngineBayContent: React.FC<{
  vehicle: Vehicle;
  player: Player;
  groundItems: GroundItem[];
  onClose: () => void;
  onCloseHood?: () => void;
  onUpdateVehicle: (v: Vehicle) => void;
  onUpdatePlayer: (p: Player) => void;
  addNotification: EngineBayModalProps['addNotification'];
}> = ({
  vehicle,
  player,
  groundItems,
  onClose,
  onCloseHood,
  onUpdateVehicle,
  onUpdatePlayer,
  addNotification,
}) => {
  const [entered, setEntered] = useState(false);
  const [selectedPart, setSelectedPart] = useState<EnginePartId>('engine_block');
  const [pouringType, setPouringType] = useState<'coolant' | 'oil' | null>(null);
  const pourTimerRef = useRef<number | null>(null);

  const wrapRef = useRef<HTMLDivElement>(null);
  const gmRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => attachStageFit(() => wrapRef.current, () => gmRef.current), []);

  useEffect(() => {
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => setEntered(true)));
    return () => {
      cancelAnimationFrame(raf);
      if (pourTimerRef.current !== null) {
        window.clearTimeout(pourTimerRef.current);
      }
    };
  }, []);

  const handleStepBack = () => {
    sound.playUseItem();
    onClose();
  };

  useTopmostEscape(handleStepBack);

  const eng = vehicle.engineState;
  const cfg = CAR_CONFIGS[vehicle.type] || CAR_CONFIGS.sedan;
  const mod = resolveEngineBlueprint(vehicle);
  const spec = mod.spec;

  const isMoto = vehicle.type.startsWith('moto_') || vehicle.type === 'moped_soviet';
  const hasRadiator = !isMoto || vehicle.type === 'moto_sport';
  const hasDetachableHood =
    !isMoto && !vehicle.damage?.hoodDetached && vehicle.bodyPanels?.hasHood !== false;
  const hasGBO = !!(mod.hasGBO || eng.hasGBO || vehicle.fuelSystem?.gboInstalled);

  const engineVariant = ENGINE_VARIANTS.find(e => e.id === (eng.engineId || spec.id));
  const transVariant = TRANSMISSION_VARIANTS.find(t => t.id === eng.transmissionId);
  const tuneVariant = TUNE_VARIANTS.find(t => t.id === eng.tuneId);
  const turboKit = TURBO_KITS.find(t => t.id === mod.turboKitId);

  const batteryInstalled = eng.batteryInstalled ?? true;
  const batteryPosConnected = eng.batteryPosConnected ?? true;
  const batteryNegConnected = eng.batteryNegConnected ?? true;
  const radiatorCapOpen = eng.radiatorCapOpen ?? false;
  const oilCapOpen = eng.oilCapOpen ?? false;
  const dipstickPulled = eng.dipstickPulled ?? false;

  const batteryCharge = Math.max(0, Math.min(100, eng.batteryCharge ?? 100));
  const radiatorWater = Math.max(0, Math.min(100, eng.radiatorWater ?? 100));
  const oilLevel = Math.max(0, Math.min(140, eng.oilLevel ?? 100));
  const temp = Math.round(eng.temperature ?? 25);
  const engineHealth = Math.max(0, Math.min(100, Math.round(eng.engineHealth ?? 100)));
  const transHealth = Math.max(0, Math.min(100, Math.round(eng.transmissionHealth ?? 100)));
  const turboHealth = Math.max(0, Math.min(100, Math.round(eng.turboHealth ?? 100)));
  const intercoolerHealth = Math.max(0, Math.min(100, Math.round(eng.intercoolerHealth ?? 100)));

  const currentCoolantMl = Math.round((radiatorWater / 100) * MAX_COOLANT_ML);
  const currentOilMl = Math.round((oilLevel / 100) * MAX_OIL_ML);
  const missingCoolantMl = Math.max(0, MAX_COOLANT_ML - currentCoolantMl);
  const maxAllowedOilMl = MAX_OIL_ML * MAX_OIL_OVERFILL_FACTOR;
  const availableOilSpaceMl = Math.max(0, maxAllowedOilMl - currentOilMl);

  const rightHand = player.rightHandItem;
  const leftHand = player.leftHandItem;

  const getHandItem = (
    filterFn: (item: InventoryItem) => boolean
  ): { hand: 'right' | 'left'; item: InventoryItem } | null => {
    if (rightHand && filterFn(rightHand)) return { hand: 'right', item: rightHand };
    if (leftHand && filterFn(leftHand)) return { hand: 'left', item: leftHand };
    return null;
  };

  const batteryInHand = getHandItem(i => i.itemId === 'car_battery');
  const coolantInHand = getHandItem(i => {
    if (i.fluidStorage) {
      return (
        (i.fluidStorage.liquidId === 'antifreeze' || i.fluidStorage.liquidId === 'water') &&
        i.fluidStorage.currentMl > 0
      );
    }
    return (
      (i.itemId === 'antifreeze' || i.itemId === 'drinking_water' || i.itemId === 'water_bottle') &&
      (i.fluidLiters ?? 5.0) > 0
    );
  });
  const oilInHand = getHandItem(i => {
    if (i.fluidStorage) {
      return i.fluidStorage.liquidId === 'motor_oil' && i.fluidStorage.currentMl > 0;
    }
    return i.itemId === 'motor_oil' && (i.fluidLiters ?? 4.0) > 0;
  });

  const triggerPourAnimation = (type: 'coolant' | 'oil') => {
    if (pourTimerRef.current !== null) {
      window.clearTimeout(pourTimerRef.current);
    }
    setPouringType(type);
    pourTimerRef.current = window.setTimeout(() => {
      setPouringType(null);
      pourTimerRef.current = null;
    }, 1000);
  };

  const togglePosTerminal = () => {
    if (!batteryInstalled) return;
    const next = !batteryPosConnected;
    sound.playApplianceAction('wrench_ratchet');
    addNotification(
      next ? 'Положительная клемма (+12V) подключена' : 'Положительная клемма (+12V) отключена',
      'info'
    );
    onUpdateVehicle({
      ...vehicle,
      engineState: { ...eng, batteryPosConnected: next },
    });
  };

  const toggleNegTerminal = () => {
    if (!batteryInstalled) return;
    const next = !batteryNegConnected;
    sound.playApplianceAction('wrench_ratchet');
    addNotification(
      next ? 'Отрицательная клемма (Масса) подключена' : 'Отрицательная клемма (Масса) отключена',
      'info'
    );
    onUpdateVehicle({
      ...vehicle,
      engineState: { ...eng, batteryNegConnected: next },
    });
  };

  const handleRemoveBattery = () => {
    if (!batteryInstalled) return;
    if (batteryPosConnected || batteryNegConnected) {
      addNotification('Сначала отсоедините обе клеммы от аккумулятора', 'warning');
      return;
    }

    const batItem = createItem('car_battery', 1);
    batItem.batteryCharge = Math.round(batteryCharge);

    const updatedPlayer = { ...player };
    if (!updatedPlayer.rightHandItem) {
      updatedPlayer.rightHandItem = batItem;
      addNotification(`Аккумулятор (${batItem.batteryCharge}%) взят в правую руку`, 'pickup');
    } else if (!updatedPlayer.leftHandItem) {
      updatedPlayer.leftHandItem = batItem;
      addNotification(`Аккумулятор (${batItem.batteryCharge}%) взят в левую руку`, 'pickup');
    } else {
      groundItems.push({
        id: `ground_bat_${Date.now()}`,
        x: player.x + (Math.random() - 0.5) * 20,
        y: player.y + (Math.random() - 0.5) * 20,
        item: batItem,
      });
      addNotification(`Руки заняты — аккумулятор (${batItem.batteryCharge}%) положен на землю`, 'info');
    }

    sound.playPickup();
    onUpdateVehicle({
      ...vehicle,
      engineState: { ...eng, batteryInstalled: false },
    });
    onUpdatePlayer(updatedPlayer);
  };

  const handleInstallBattery = () => {
    if (batteryInstalled) return;
    if (!batteryInHand) {
      addNotification('Возьмите аккумулятор в руку, чтобы установить его', 'warning');
      return;
    }

    const { hand, item } = batteryInHand;
    const chargeToInstall = Math.round(item.batteryCharge ?? 100);

    const updatedPlayer = { ...player };
    if (hand === 'right') updatedPlayer.rightHandItem = null;
    else updatedPlayer.leftHandItem = null;

    sound.playUseItem();
    addNotification(`Аккумулятор установлен (${chargeToInstall}%). Подключите клеммы`, 'info');
    onUpdateVehicle({
      ...vehicle,
      engineState: {
        ...eng,
        batteryInstalled: true,
        batteryCharge: chargeToInstall,
        batteryPosConnected: false,
        batteryNegConnected: false,
      },
    });
    onUpdatePlayer(updatedPlayer);
  };

  const toggleRadiatorCap = () => {
    if (!hasRadiator) return;
    const next = !radiatorCapOpen;
    sound.playApplianceAction('cap_twist');
    addNotification(next ? 'Крышка радиатора откручена' : 'Крышка радиатора закручена', 'info');
    onUpdateVehicle({
      ...vehicle,
      engineState: { ...eng, radiatorCapOpen: next },
    });
  };

  const handlePourCoolant = () => {
    if (!hasRadiator) return;
    if (!radiatorCapOpen) {
      addNotification('Сначала открутите крышку радиатора', 'warning');
      return;
    }
    if (!coolantInHand) {
      addNotification('Возьмите канистру с антифризом или водой в руку', 'warning');
      return;
    }
    if (missingCoolantMl <= 0) {
      addNotification('Радиатор заполнен полностью (100%)', 'info');
      return;
    }

    const { hand, item } = coolantInHand;
    let canisterMl = 5000;
    if (item.fluidStorage) {
      canisterMl = item.fluidStorage.currentMl;
    } else if (item.fluidLiters !== undefined) {
      canisterMl = item.fluidLiters * 1000;
    }

    const pourMl = Math.min(missingCoolantMl, canisterMl);
    const newCoolantMl = currentCoolantMl + pourMl;
    const newRadiatorWater = Math.min(100, (newCoolantMl / MAX_COOLANT_ML) * 100);

    const updatedPlayer = { ...player };
    const nextItem = {
      ...item,
      fluidStorage: item.fluidStorage ? { ...item.fluidStorage } : undefined,
    };

    if (nextItem.fluidStorage) {
      nextItem.fluidStorage.currentMl = Math.max(0, nextItem.fluidStorage.currentMl - pourMl);
      if (nextItem.fluidStorage.currentMl <= 0) {
        nextItem.fluidStorage.currentMl = 0;
        nextItem.fluidStorage.liquidId = null;
      }
      syncItemContainerProperties(nextItem);
      if (hand === 'right') updatedPlayer.rightHandItem = nextItem;
      else updatedPlayer.leftHandItem = nextItem;

      const remainingL = (nextItem.fluidStorage.currentMl / 1000).toFixed(1);
      addNotification(`Залито ${Math.round(pourMl)} мл антифриза (осталось ${remainingL} л)`, 'heal');
    } else {
      const remainingCanisterMl = canisterMl - pourMl;
      const remainingCanisterLiters = Math.max(0, remainingCanisterMl / 1000);
      if (remainingCanisterLiters <= 0.05) {
        const emptyCanister = createItem('antifreeze_empty', 1);
        if (hand === 'right') updatedPlayer.rightHandItem = emptyCanister;
        else updatedPlayer.leftHandItem = emptyCanister;
        addNotification(`Залито ${Math.round(pourMl)} мл антифриза. Канистра пуста`, 'pickup');
      } else {
        const updatedCanister = { ...nextItem, fluidLiters: remainingCanisterLiters };
        if (hand === 'right') updatedPlayer.rightHandItem = updatedCanister;
        else updatedPlayer.leftHandItem = updatedCanister;
        addNotification(
          `Залито ${Math.round(pourMl)} мл антифриза. В канистре осталось ${remainingCanisterLiters.toFixed(1)} л`,
          'info'
        );
      }
    }

    sound.playDrink();
    triggerPourAnimation('coolant');

    onUpdateVehicle({
      ...vehicle,
      engineState: {
        ...eng,
        radiatorWater: newRadiatorWater,
        radiatorPunctured: false,
      },
    });
    onUpdatePlayer(updatedPlayer);
  };

  const toggleOilCap = () => {
    const next = !oilCapOpen;
    sound.playApplianceAction('cap_twist');
    addNotification(next ? 'Маслозаливная горловина открыта' : 'Маслозаливная горловина закрыта', 'info');
    onUpdateVehicle({
      ...vehicle,
      engineState: { ...eng, oilCapOpen: next },
    });
  };

  const toggleDipstick = () => {
    const next = !dipstickPulled;
    sound.playUseItem();
    addNotification(
      next ? `Масляный щуп извлечён (уровень ${Math.round(oilLevel)}%)` : 'Масляный щуп вставлен на место',
      'info'
    );
    onUpdateVehicle({
      ...vehicle,
      engineState: { ...eng, dipstickPulled: next },
    });
  };

  const handlePourOil = () => {
    if (!oilCapOpen) {
      addNotification('Сначала откройте маслозаливную горловину', 'warning');
      return;
    }
    if (!oilInHand) {
      addNotification('Возьмите канистру с моторным маслом в руку', 'warning');
      return;
    }
    if (availableOilSpaceMl <= 0) {
      addNotification('Картер заполнен до критического перелива (140%)', 'warning');
      return;
    }

    const { hand, item } = oilInHand;
    let canisterMl = 4000;
    if (item.fluidStorage) {
      canisterMl = item.fluidStorage.currentMl;
    } else if (item.fluidLiters !== undefined) {
      canisterMl = item.fluidLiters * 1000;
    }

    const pourMl = Math.min(availableOilSpaceMl, Math.min(1000, canisterMl));
    const newOilMl = currentOilMl + pourMl;
    const newOilLevel = (newOilMl / MAX_OIL_ML) * 100;

    const updatedPlayer = { ...player };
    const nextItem = {
      ...item,
      fluidStorage: item.fluidStorage ? { ...item.fluidStorage } : undefined,
    };

    if (nextItem.fluidStorage) {
      nextItem.fluidStorage.currentMl = Math.max(0, nextItem.fluidStorage.currentMl - pourMl);
      if (nextItem.fluidStorage.currentMl <= 0) {
        nextItem.fluidStorage.currentMl = 0;
        nextItem.fluidStorage.liquidId = null;
      }
      syncItemContainerProperties(nextItem);
      if (hand === 'right') updatedPlayer.rightHandItem = nextItem;
      else updatedPlayer.leftHandItem = nextItem;

      const remainingL = (nextItem.fluidStorage.currentMl / 1000).toFixed(1);
      if (newOilLevel > 105) {
        addNotification(
          `Перелив масла (${Math.round(newOilLevel)}%). На дизелях перелив провоцирует разнос двигателя. В канистре ${remainingL} л`,
          'warning'
        );
      } else {
        addNotification(
          `Залито ${Math.round(pourMl)} мл масла (уровень ${Math.round(newOilLevel)}%, в канистре ${remainingL} л)`,
          'info'
        );
      }
    } else {
      const remainingCanisterMl = canisterMl - pourMl;
      const remainingCanisterLiters = Math.max(0, remainingCanisterMl / 1000);
      if (remainingCanisterLiters <= 0.05) {
        const emptyCanister = createItem('motor_oil_empty', 1);
        if (hand === 'right') updatedPlayer.rightHandItem = emptyCanister;
        else updatedPlayer.leftHandItem = emptyCanister;
      } else {
        const updatedCanister = { ...nextItem, fluidLiters: remainingCanisterLiters };
        if (hand === 'right') updatedPlayer.rightHandItem = updatedCanister;
        else updatedPlayer.leftHandItem = updatedCanister;
      }

      if (newOilLevel > 105) {
        addNotification(
          `Перелив масла (${Math.round(newOilLevel)}%). На дизелях перелив провоцирует разнос при запуске`,
          'warning'
        );
      } else {
        addNotification(`Залито ${Math.round(pourMl)} мл масла (уровень ${Math.round(newOilLevel)}%)`, 'info');
      }
    }

    sound.playDrink();
    triggerPourAnimation('oil');

    onUpdateVehicle({
      ...vehicle,
      engineState: {
        ...eng,
        oilLevel: newOilLevel,
        oilPressure: Math.min(100, Math.max(30, newOilLevel)),
        oilPunctured: false,
      },
    });
    onUpdatePlayer(updatedPlayer);
  };

  const handleCloseHood = () => {
    if (onCloseHood) {
      onCloseHood();
    } else {
      sound.playUseItem();
      onUpdateVehicle({
        ...vehicle,
        engineState: { ...eng, hoodOpen: false },
      });
      onClose();
    }
  };

  // Top bar engine status
  const isFire = !!vehicle.damage?.engineFire;
  const isCriticalEngine = isFire || eng.isSeized || eng.hydrolocked || eng.isDieselRunaway;
  const statusDotColor = isCriticalEngine
    ? '#d9745a'
    : eng.engineRunning
    ? temp > 102
      ? '#d9745a'
      : '#74b86a'
    : eng.overheatingSteam
    ? '#e0ab45'
    : '#8f8b81';

  const statusText = isFire
    ? 'Пожар под капотом'
    : eng.isDieselRunaway
    ? 'Разнос дизеля'
    : eng.isSeized
    ? 'Клин двигателя'
    : eng.hydrolocked
    ? 'Гидроудар'
    : eng.engineRunning
    ? `Работает · ${Math.round(eng.engineRPM)} об/мин · ${temp}°C`
    : `Заглушен · ${temp}°C`;

  // Real vehicle engine metadata line
  const archStr = getArchitectureShortRu(
    spec.architecture,
    spec.cylinders,
    mod.orientation,
    isMoto
  );
  const fuelStr = spec.isDiesel
    ? 'Дизель'
    : getFuelLabelRu(engineVariant?.fuel || vehicle.fuelSystem?.fuelType);
  const transStr = transVariant?.nameRu || (eng.transmissionType === 'AUTO' ? 'АКПП' : 'МКПП');
  const inductionStr =
    mod.turboKind === 'twin'
      ? turboKit?.nameRu || 'Twin-Turbo'
      : mod.turboKind === 'supercharger'
      ? 'Компрессор'
      : mod.turboKind === 'single'
      ? turboKit?.nameRu || 'Турбо'
      : 'Атмосферный';

  // Diagnostic rows — strictly matching real components fitted to this vehicle
  interface DiagRow {
    id: EnginePartId;
    name: string;
    detail: string;
    status: string;
    tone: 'ok' | 'warn' | 'bad';
  }

  const diagRows: DiagRow[] = [
    {
      id: 'engine_block',
      name: `Блок и ГБЦ (${spec.blockMaterial === 'aluminum' ? 'Алюминий' : 'Чугун'})`,
      detail: eng.isSeized
        ? 'Заклинил: требуется капитальный ремонт в сервисе'
        : eng.hydrolocked
        ? 'Вода в цилиндрах (гидроудар)'
        : eng.engineKnocking
        ? 'Слышен металлический стук / детонация'
        : eng.oilPunctured
        ? 'Пробит поддон картера, течёт масло'
        : `${spec.cylinders} цил., ${(spec.displacementL).toFixed(1)} л, компрессия в норме`,
      status: eng.isSeized
        ? 'Клин'
        : eng.hydrolocked
        ? 'Гидроудар'
        : `${engineHealth}%`,
      tone:
        eng.isSeized || eng.hydrolocked || engineHealth < 45
          ? 'bad'
          : eng.engineKnocking || eng.oilPunctured || engineHealth < 75
          ? 'warn'
          : 'ok',
    },
  ];

  if (hasRadiator) {
    diagRows.push({
      id: 'fan',
      name: mod.spec.isHeavyTruck || isMoto ? 'Радиатор и крыльчатка' : 'Радиатор и электровентилятор',
      detail: eng.coolingFanBroken
        ? 'Крыльчатка заклинена или разрушена'
        : eng.radiatorPunctured
        ? 'Течь радиатора, система не держит давление'
        : eng.overheatingSteam
        ? 'Перегрев охлаждающей жидкости, идёт пар'
        : 'Охлаждение штатное',
      status: eng.coolingFanBroken
        ? 'Заклинен'
        : eng.radiatorPunctured
        ? 'Пробит'
        : temp > 100
        ? `${temp}°C`
        : 'Норма',
      tone:
        eng.coolingFanBroken || eng.radiatorPunctured || temp > 104
          ? 'bad'
          : eng.overheatingSteam || temp > 96
          ? 'warn'
          : 'ok',
    });
  }

  diagRows.push({
    id: 'alternator',
    name: 'Генератор и приводной ремень',
    detail:
      eng.alternatorWorking === false
        ? 'Обрыв ремня или отказ генератора — АКБ не заряжается'
        : 'Зарядка бортовой сети и натяжение ремня в норме',
    status: eng.alternatorWorking === false ? 'Нет зарядки' : '14.2 V',
    tone: eng.alternatorWorking === false ? 'bad' : 'ok',
  });

  if (mod.turboKind !== 'none') {
    const tLabel =
      mod.turboKind === 'twin'
        ? 'Двойной турбонаддув и интеркулер'
        : mod.turboKind === 'supercharger'
        ? 'Механический компрессор'
        : 'Турбокомпрессор и интеркулер';
    const icBroken = mod.turboKind !== 'supercharger' && intercoolerHealth < 75;
    diagRows.push({
      id: 'turbo',
      name: tLabel,
      detail:
        turboHealth < 40
          ? 'Крыльчатка повреждена, масло гонит во впуск'
          : icBroken
          ? `Утечка наддува, интеркулер ${intercoolerHealth}%`
          : turboKit
          ? `${turboKit.nameRu}`
          : 'Наддув герметичен, люфт вала в допуске',
      status: icBroken && turboHealth >= 75 ? `ИК ${intercoolerHealth}%` : `${turboHealth}%`,
      tone: turboHealth < 50 || intercoolerHealth < 50 ? 'bad' : turboHealth < 80 || icBroken ? 'warn' : 'ok',
    });
  }

  diagRows.push({
    id: 'intake',
    name: spec.fuelLayout === 'carb_round' ? 'Корпус фильтра (карбюратор)' : 'Впускной тракт и фильтр',
    detail: eng.airIntakeDamaged
      ? 'Воздуховод сжат, возможен подсос пыли и потеря тяги'
      : mod.hasSportIntake
      ? 'Фильтр нулевого сопротивления, тракт чист'
      : 'Фильтр и впускной коллектор герметичны',
    status: eng.airIntakeDamaged ? 'Повреждён' : 'Норма',
    tone: eng.airIntakeDamaged ? 'bad' : 'ok',
  });

  diagRows.push({
    id: 'fuel_pump',
    name: spec.isDiesel
      ? spec.fuelLayout === 'diesel_cr'
        ? 'ТНВД Common Rail и форсунки'
        : 'Рядный ТНВД и топливные трубки'
      : spec.fuelLayout === 'carb_round'
      ? 'Карбюратор и бензонасос'
      : 'Топливная рампа и форсунки',
    detail: eng.fuelInjectorPumpDamaged
      ? 'Срыв подачи топлива / потеря давления в системе'
      : `Топливо в баке: ${Math.round(vehicle.fuelSystem?.tankLevel ?? 100)}% (${fuelStr})`,
    status: eng.fuelInjectorPumpDamaged ? 'Неисправен' : 'Норма',
    tone: eng.fuelInjectorPumpDamaged ? 'bad' : 'ok',
  });

  diagRows.push({
    id: 'ecu',
    name: spec.hasDistributor || spec.fuelLayout === 'carb_round' ? 'Трамблёр, катушка и стартер' : 'ЭБУ, зажигание и стартер',
    detail: eng.ecuDamaged
      ? 'Ошибка блока управления или обрыв жгута'
      : eng.starterWorking === false
      ? 'Стартер не крутит (износ щёток или втягивающего)'
      : tuneVariant && tuneVariant.chipLevel > 0
      ? `Прошивка: ${tuneVariant.nameRu}`
      : 'Электрика запуска и реле исправны',
    status: eng.ecuDamaged ? 'Отказ ЭБУ' : eng.starterWorking === false ? 'Стартер' : 'Норма',
    tone: eng.ecuDamaged || eng.starterWorking === false ? 'bad' : 'ok',
  });

  diagRows.push({
    id: 'transmission',
    name: `Коробка передач (${transStr})`,
    detail: eng.transmissionJammed
      ? 'Заклинивание механизма переключения'
      : `Температура узла ${Math.round(eng.transmissionTemp ?? 45)}°C, износ сцепления ${Math.round(eng.clutchWear ?? 0)}%`,
    status: eng.transmissionJammed ? 'Клин КПП' : `${transHealth}%`,
    tone:
      eng.transmissionJammed || transHealth < 45
        ? 'bad'
        : transHealth < 75 || (eng.clutchWear ?? 0) > 70
        ? 'warn'
        : 'ok',
  });

  if (hasGBO) {
    diagRows.push({
      id: 'gbo',
      name: 'Редуктор и форсунки ГБО',
      detail: eng.gboReducerDamaged
        ? 'Утечка газа или повреждение редуктора — требуется сервис'
        : 'Газовая магистраль герметична, обогрев редуктора в норме',
      status: eng.gboReducerDamaged ? 'Утечка' : 'Норма',
      tone: eng.gboReducerDamaged ? 'bad' : 'ok',
    });
  }

  const faultyCount = diagRows.filter(r => r.tone !== 'ok').length;

  // Focused inspector description (works for both list items AND canvas-only interactive parts)
  const getFocusedInspector = (): { title: string; state: string; desc: string; isBad: boolean } => {
    switch (selectedPart) {
      case 'oil_cap':
        return {
          title: 'Маслозаливная горловина',
          state: oilCapOpen ? 'Открыта' : 'Закручена',
          desc: oilCapOpen
            ? 'Пробка снята. Можно долить моторное масло из канистры, затем обязательно закрутите крышку.'
            : 'Крышка затянута. Открутите её кликом по схеме или кнопкой справа для доливки масла.',
          isBad: oilLevel < 30 || oilLevel > 105,
        };
      case 'dipstick':
        return {
          title: 'Масляный щуп',
          state: dipstickPulled ? `${Math.round(oilLevel)}%` : 'Вставлен',
          desc: dipstickPulled
            ? `Уровень в картере ${(currentOilMl / 1000).toFixed(2)} л из 4.00 л (${Math.round(oilLevel)}%).${oilLevel > 105 ? ' Опасный перелив.' : ''}`
            : 'Вытяните щуп кликом, чтобы проверить реальный уровень и состояние масла в картере.',
          isBad: oilLevel < 30 || oilLevel > 105,
        };
      case 'radiator_cap':
        return {
          title: 'Крышка радиатора',
          state: radiatorCapOpen ? 'Снята' : 'Закрыта',
          desc: radiatorCapOpen
            ? 'Горловина открыта для заливки антифриза или воды. Не забудьте закрыть перед поездкой.'
            : 'Клапан крышки удерживает рабочее давление в системе охлаждения.',
          isBad: !!eng.radiatorPunctured || radiatorWater < 30,
        };
      case 'battery_pos':
        return {
          title: 'Плюсовая клемма (+12V)',
          state: batteryInstalled ? (batteryPosConnected ? 'Подключена' : 'Снята') : 'Нет АКБ',
          desc: 'Красный силовой провод на стартер и блок предохранителей. Для снятия АКБ отключите обе клеммы.',
          isBad: batteryInstalled && !batteryPosConnected,
        };
      case 'battery_neg':
        return {
          title: 'Минусовая клемма (Масса)',
          state: batteryInstalled ? (batteryNegConnected ? 'Подключена' : 'Снята') : 'Нет АКБ',
          desc: 'Провод массы на кузов и блок цилиндров. Снимается первой перед обслуживанием электрики.',
          isBad: batteryInstalled && !batteryNegConnected,
        };
      case 'battery_body':
        return {
          title: 'Аккумуляторная батарея 12V',
          state: batteryInstalled ? `${Math.round(batteryCharge)}%` : 'Отсутствует',
          desc: batteryInstalled
            ? batteryPosConnected || batteryNegConnected
              ? 'Установлен на площадку. Отсоедините клеммы +12V и массы, чтобы снять батарею.'
              : 'Обе клеммы сняты. Можно забрать аккумулятор с площадки в руки.'
            : 'Площадка пуста. Возьмите заряженный аккумулятор в руку и установите на место.',
          isBad: !batteryInstalled || batteryCharge < 25,
        };
      default: {
        const match = diagRows.find(r => r.id === selectedPart) || diagRows[0];
        return {
          title: match.name,
          state: match.status,
          desc: match.detail,
          isBad: match.tone === 'bad',
        };
      }
    }
  };

  const focusInfo = getFocusedInspector();

  const coolantPct = Math.round(radiatorWater);
  const oilVisualPct = Math.min(100, Math.max(0, (oilLevel / 140) * 100));
  const oilNominalMarkerPct = (100 / 140) * 100;

  return (
    <ShadowHost css={engineBayCss} zIndex={1000} background="transparent">
      <div id="w" ref={wrapRef}>
        <div className={'bd' + (!entered ? ' gone' : '')} />
        <div className={'gm' + (!entered ? ' gone' : '')} ref={gmRef}>
          {/* Top Bar */}
          <div className="top">
            <div className="top-l">
              <button
                className="chip back"
                onClick={handleStepBack}
                aria-label="Закрыть осмотр двигателя"
              >
                <X size={18} strokeWidth={2.2} />
              </button>
              <span className="cn ttl">{isMoto ? 'Двигатель' : 'Моторный отсек'}</span>
              <span className="sub-top">
                {cfg.name} — {engineVariant?.nameRu || spec.label}
              </span>
            </div>

            <div className="top-r">
              <div className="chip">
                <i className="dot" style={{ background: statusDotColor }} />
                <span className="num" style={{ fontSize: 13.5, fontWeight: 600 }}>
                  {statusText}
                </span>
              </div>

              {hasDetachableHood && (
                <button className="btn btn-s eb-top-btn" onClick={handleCloseHood}>
                  <Lock size={15} strokeWidth={2} />
                  Закрыть капот
                </button>
              )}

              <button className="btn btn-p eb-top-btn" onClick={handleStepBack}>
                Отойти
              </button>
            </div>
          </div>

          {/* Main 2-Column Workspace */}
          <div className="eb-body">
            {/* LEFT: Live Physical Engine Bay */}
            <section className="panel eb-bay-panel">
              <div className="eb-spec-strip">
                <div className="eb-engine-name">
                  {engineVariant?.nameRu || spec.label}
                </div>
                <div className="eb-spec-meta">
                  <span>{spec.displacementL.toFixed(1)} л</span>
                  <span className="eb-spec-sep">·</span>
                  <span>{archStr}</span>
                  <span className="eb-spec-sep">·</span>
                  <span>{fuelStr}</span>
                  <span className="eb-spec-sep">·</span>
                  <span>{inductionStr}</span>
                  <span className="eb-spec-sep">·</span>
                  <span>{Math.round(mod.totalPowertrainMassKg)} кг</span>
                </div>
              </div>

              <div className="eb-canvas-wrap">
                <EngineBayCanvas
                  vehicle={vehicle}
                  mod={mod}
                  selectedPart={selectedPart}
                  pouringType={pouringType}
                  onSelectPart={setSelectedPart}
                  onToggleOilCap={toggleOilCap}
                  onToggleDipstick={toggleDipstick}
                  onToggleRadiatorCap={toggleRadiatorCap}
                  onTogglePosTerminal={togglePosTerminal}
                  onToggleNegTerminal={toggleNegTerminal}
                  onToggleBattery={batteryInstalled ? handleRemoveBattery : handleInstallBattery}
                />
              </div>

              {dipstickPulled && (
                <div className="eb-dipstick-bar">
                  <div className="eb-dip-meta">
                    <span className="eb-dip-title">
                      Щуп извлечён — уровень {Math.round(oilLevel)}% ({(currentOilMl / 1000).toFixed(2)} / 4.00 л)
                    </span>
                    <span className="eb-dip-sub">
                      {eng.oilPunctured
                        ? 'Обнаружена утечка через пробитый поддон картера'
                        : oilLevel > 105
                        ? 'Уровень выше метки MAX — на дизелях перелив вызывает разнос'
                        : oilLevel < 30
                        ? 'Уровень ниже метки MIN — требуется доливка моторного масла'
                        : 'Плёнка масла находится в рабочей зоне между MIN и MAX'}
                    </span>
                  </div>

                  <div className="eb-blade" aria-label="Шкала масляного щупа">
                    <div className="eb-blade-hatch" />
                    <div
                      className="eb-blade-oil"
                      style={{ width: `${Math.min(100, (oilLevel / 140) * 100)}%` }}
                    />
                    <span className="eb-blade-mark min">MIN</span>
                    <span className="eb-blade-mark max">MAX</span>
                  </div>
                </div>
              )}

              <div className="eb-hands-bar">
                <div className="eb-hands-list">
                  <div className="eb-hand-slot">
                    <span className="eb-hand-lbl">Правая рука:</span>
                    {rightHand ? (
                      <span className="eb-hand-val">
                        <ItemIconCanvas itemId={rightHand.itemId} item={rightHand} size={20} />
                        <span>{rightHand.name}</span>
                      </span>
                    ) : (
                      <span className="eb-hand-empty">Пусто</span>
                    )}
                  </div>

                  <div className="eb-hand-slot">
                    <span className="eb-hand-lbl">Левая рука:</span>
                    {leftHand ? (
                      <span className="eb-hand-val">
                        <ItemIconCanvas itemId={leftHand.itemId} item={leftHand} size={20} />
                        <span>{leftHand.name}</span>
                      </span>
                    ) : (
                      <span className="eb-hand-empty">Пусто</span>
                    )}
                  </div>
                </div>

                <span className="eb-bay-note">
                  Клик по узлу на двигателе открывает крышку, щуп или клемму
                </span>
              </div>
            </section>

            {/* RIGHT: Service & Diagnostics Bench */}
            <aside className="panel eb-bench">
              <div className="eb-bench-head">
                <span className="cn eb-bench-title">Обслуживание и узлы</span>
                <span className="eb-bench-meta">
                  Пробег {Math.round(eng.mileageKm ?? 0)} км
                </span>
              </div>

              <div className="eb-service-stack">
                {/* 1. Coolant / Air-cooled */}
                {hasRadiator ? (
                  <div className="eb-svc-row">
                    <div className="eb-svc-top">
                      <span className="eb-svc-name">
                        <Thermometer
                          size={15}
                          strokeWidth={1.9}
                          color={eng.radiatorPunctured || coolantPct < 30 ? '#f2b4a0' : '#7fb8e6'}
                        />
                        Система охлаждения
                      </span>
                      <span
                        className={`eb-svc-val ${
                          eng.radiatorPunctured || coolantPct < 30
                            ? 'c-bad'
                            : coolantPct < 60
                            ? 'c-warn'
                            : 'c-ok'
                        }`}
                      >
                        {(currentCoolantMl / 1000).toFixed(1)} / 5.0 л ({coolantPct}%)
                      </span>
                    </div>

                    <div className="eb-meter">
                      <i
                        style={{
                          width: `${coolantPct}%`,
                          backgroundColor: getMeterColor(coolantPct),
                        }}
                      />
                    </div>

                    <div className="eb-svc-actions">
                      <button
                        className={`btn btn-s btn-sm${radiatorCapOpen ? ' on' : ''}`}
                        onClick={toggleRadiatorCap}
                      >
                        {radiatorCapOpen ? 'Крышка: Открыта' : 'Крышка: Закрыта'}
                      </button>

                      <button
                        className="btn btn-s btn-sm eb-grow"
                        onClick={handlePourCoolant}
                        disabled={!radiatorCapOpen || !coolantInHand || missingCoolantMl <= 0}
                      >
                        <Droplets size={14} strokeWidth={1.9} />
                        {missingCoolantMl <= 0
                          ? 'Радиатор полон'
                          : coolantInHand
                          ? 'Залить антифриз'
                          : 'Нужен антифриз в руке'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="eb-svc-row">
                    <div className="eb-svc-top">
                      <span className="eb-svc-name">
                        <Thermometer size={15} strokeWidth={1.9} color="#a29e93" />
                        Воздушное охлаждение
                      </span>
                      <span className={`eb-svc-val ${temp > 110 ? 'c-bad' : 'c-ok'}`}>
                        {temp}°C
                      </span>
                    </div>
                    <div className="eb-sub-detail">
                      Рёбра цилиндра охлаждаются набегающим потоком воздуха
                    </div>
                  </div>
                )}

                {/* 2. Motor Oil */}
                <div className="eb-svc-row">
                  <div className="eb-svc-top">
                    <span className="eb-svc-name">
                      <Gauge
                        size={15}
                        strokeWidth={1.9}
                        color={
                          eng.oilPunctured || oilLevel < 30 || oilLevel > 105
                            ? '#f2b4a0'
                            : '#e0ab45'
                        }
                      />
                      Моторное масло
                    </span>
                    <span
                      className={`eb-svc-val ${
                        eng.oilPunctured || oilLevel < 30 || oilLevel > 105
                          ? 'c-bad'
                          : oilLevel < 55
                          ? 'c-warn'
                          : 'c-ok'
                      }`}
                    >
                      {(currentOilMl / 1000).toFixed(1)} / 4.0 л ({Math.round(oilLevel)}%)
                    </span>
                  </div>

                  <div className="eb-meter" style={{ position: 'relative' }}>
                    <i
                      style={{
                        width: `${oilVisualPct}%`,
                        backgroundColor:
                          oilLevel > 105
                            ? '#d9745a'
                            : getMeterColor(Math.min(100, oilLevel)),
                      }}
                    />
                    <span
                      style={{
                        position: 'absolute',
                        left: `${oilNominalMarkerPct}%`,
                        top: 0,
                        bottom: 0,
                        width: 1,
                        background: 'rgba(255,255,255,0.45)',
                      }}
                    />
                  </div>

                  <div className="eb-svc-actions">
                    <button
                      className={`btn btn-s btn-xs${oilCapOpen ? ' on' : ''}`}
                      onClick={toggleOilCap}
                    >
                      {oilCapOpen ? 'Пробка откр.' : 'Пробка'}
                    </button>

                    <button
                      className={`btn btn-s btn-xs${dipstickPulled ? ' on' : ''}`}
                      onClick={toggleDipstick}
                    >
                      {dipstickPulled ? 'Убрать щуп' : 'Щуп'}
                    </button>

                    <button
                      className="btn btn-s btn-xs eb-grow"
                      onClick={handlePourOil}
                      disabled={!oilCapOpen || !oilInHand || availableOilSpaceMl <= 0}
                    >
                      <Droplets size={13} strokeWidth={1.9} />
                      {availableOilSpaceMl <= 0
                        ? 'Перелив (140%)'
                        : !oilInHand
                        ? 'Нужно масло'
                        : oilLevel >= 100
                        ? 'Долить сверх нормы'
                        : 'Залить масло'}
                    </button>
                  </div>
                </div>

                {/* 3. Battery 12V */}
                <div className="eb-svc-row">
                  <div className="eb-svc-top">
                    <span className="eb-svc-name">
                      <Battery
                        size={15}
                        strokeWidth={1.9}
                        color={!batteryInstalled || batteryCharge < 25 ? '#f2b4a0' : '#9ac985'}
                      />
                      Аккумулятор 12V
                    </span>
                    <span
                      className={`eb-svc-val ${
                        !batteryInstalled || batteryCharge < 25
                          ? 'c-bad'
                          : batteryCharge < 55
                          ? 'c-warn'
                          : 'c-ok'
                      }`}
                    >
                      {batteryInstalled ? `${Math.round(batteryCharge)}%` : 'Снят'}
                    </span>
                  </div>

                  <div className="eb-meter">
                    <i
                      style={{
                        width: `${batteryInstalled ? batteryCharge : 0}%`,
                        backgroundColor: getMeterColor(batteryInstalled ? batteryCharge : 0, 50, 25),
                      }}
                    />
                  </div>

                  <div className="eb-svc-actions">
                    {batteryInstalled ? (
                      <>
                        <button
                          className={`btn btn-s btn-xs${batteryPosConnected ? ' on' : ''}`}
                          onClick={togglePosTerminal}
                        >
                          <Zap size={12} strokeWidth={2} />
                          +12V {batteryPosConnected ? 'вкл' : 'выкл'}
                        </button>

                        <button
                          className={`btn btn-s btn-xs${batteryNegConnected ? ' on' : ''}`}
                          onClick={toggleNegTerminal}
                        >
                          Масса {batteryNegConnected ? 'вкл' : 'выкл'}
                        </button>

                        <button
                          className="btn btn-s btn-xs eb-grow"
                          onClick={handleRemoveBattery}
                        >
                          Снять АКБ
                        </button>
                      </>
                    ) : (
                      <button
                        className="btn btn-p btn-xs eb-grow"
                        onClick={handleInstallBattery}
                        disabled={!batteryInHand}
                      >
                        {batteryInHand
                          ? `Установить АКБ (${Math.round(batteryInHand.batteryCharge ?? 100)}%)`
                          : 'Возьмите АКБ в руку для установки'}
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Diagnostic Subsystem List */}
              <div className="eb-diag-head">
                <span className="cn eb-bench-title" style={{ fontSize: 14.5 }}>
                  Диагностика агрегатов
                </span>
                <span className={`eb-bench-meta ${faultyCount > 0 ? 'c-bad' : 'c-ok'}`}>
                  {faultyCount > 0 ? `Неисправностей: ${faultyCount}` : 'Все узлы исправны'}
                </span>
              </div>

              <div className="eb-diag-list scroll">
                {/* Active Part Focus Box */}
                <div className={`eb-part-focus${focusInfo.isBad ? ' is-bad' : ''}`}>
                  <div className="eb-part-focus-top">
                    <span className="eb-part-focus-title">{focusInfo.title}</span>
                    <span
                      className={`eb-part-focus-state ${focusInfo.isBad ? 'c-bad' : 'c-warn'}`}
                    >
                      {focusInfo.state}
                    </span>
                  </div>
                  <div className="eb-part-focus-desc">{focusInfo.desc}</div>
                </div>

                {/* Clickable Module Rows */}
                {diagRows.map(row => {
                  const isActive = selectedPart === row.id;
                  return (
                    <button
                      key={row.id}
                      type="button"
                      className={`eb-sub-row${isActive ? ' on' : ''}${
                        row.tone === 'bad' ? ' is-bad' : ''
                      }`}
                      onClick={() => setSelectedPart(row.id)}
                    >
                      <div className="eb-sub-l">
                        <span className="eb-sub-name">{row.name}</span>
                        <span className="eb-sub-detail">{row.detail}</span>
                      </div>
                      <span className={`eb-sub-status c-${row.tone}`}>{row.status}</span>
                    </button>
                  );
                })}
              </div>
            </aside>
          </div>

          {/* Bottom Keyboard Hints (hidden automatically on coarse/touch screens by menuCompact.css) */}
          <div className="hint">
            <div className="hint-g">
              <span className="key">ЛКМ</span>
              <span>Взаимодействие с крышками, щупом и клеммами</span>
              <span className="key">Esc</span>
              <span>Отойти от двигателя</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              {isFire ? (
                <span className="c-bad" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Flame size={14} strokeWidth={2} />
                  Требуется тушение песком или огнетушителем
                </span>
              ) : faultyCount > 0 ? (
                <span className="c-warn" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <AlertTriangle size={14} strokeWidth={2} />
                  Часть узлов требует ремонта в автосервисе
                </span>
              ) : (
                <span className="c-ok" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <CheckCircle2 size={14} strokeWidth={2} />
                  Двигатель в рабочем состоянии
                </span>
              )}
              <span style={{ color: '#67645c', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Wrench size={13} strokeWidth={1.9} />
                <Activity size={13} strokeWidth={1.9} />
              </span>
            </div>
          </div>
        </div>
      </div>
    </ShadowHost>
  );
};

export const EngineBayModal: React.FC<EngineBayModalProps> = ({
  isOpen,
  onClose,
  onCloseHood,
  vehicle,
  player,
  groundItems,
  onUpdateVehicle,
  onUpdatePlayer,
  addNotification,
}) => {
  if (!isOpen || !vehicle || !player) return null;

  return (
    <EngineBayContent
      vehicle={vehicle}
      player={player}
      groundItems={groundItems}
      onClose={onClose}
      onCloseHood={onCloseHood}
      onUpdateVehicle={onUpdateVehicle}
      onUpdatePlayer={onUpdatePlayer}
      addNotification={addNotification}
    />
  );
};
