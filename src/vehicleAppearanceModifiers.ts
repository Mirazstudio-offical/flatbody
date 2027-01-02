/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import { Vehicle, RoofLightbarId, VehicleLiveryId, FrontAttachmentId, RearAttachmentId } from './types';
import { isGazelleIntegralBody, isConfigurableTruckType, resolveVehicleTruckFrameAndBody } from './truckChassisVariants';
import { EK12_CAB_LIGHTBAR_LOCAL } from './excavatorSystem';
import type { VehicleRenderContext } from './vehicleVisuals';

export type { RoofLightbarId, VehicleLiveryId, FrontAttachmentId, RearAttachmentId };

export interface FrontAttachmentOption {
  id: FrontAttachmentId;
  nameRu: string;
  shortNameRu: string;
  descRu: string;
  swatchColors: [string, string];
}

export const FRONT_ATTACHMENT_OPTIONS: FrontAttachmentOption[] = [
  {
    id: 'none',
    nameRu: 'Без навесного оборудования',
    shortNameRu: 'Штатный',
    descRu: 'Заводской передний брус с противовесами без отвала',
    swatchColors: ['#334155', '#64748b'],
  },
  {
    id: 'blade_dozer',
    nameRu: 'Поворотный гидравлический отвал',
    shortNameRu: 'Отвал',
    descRu: 'Передний гидроповоротный бульдозерно-снегоуборочный отвал (подъём и поворот ±28°)',
    swatchColors: ['#d97706', '#eab308'],
  },
];

export interface RearAttachmentOption {
  id: RearAttachmentId;
  nameRu: string;
  shortNameRu: string;
  descRu: string;
  swatchColors: [string, string];
}

export const REAR_ATTACHMENT_OPTIONS: RearAttachmentOption[] = [
  {
    id: 'none',
    nameRu: 'Без задней навески',
    shortNameRu: 'Штатная',
    descRu: 'Открытая трёхточечная навеска НУ-2 без оборудования',
    swatchColors: ['#334155', '#64748b'],
  },
  {
    id: 'brush_sweeper',
    nameRu: 'Подметальная щётка МК-454 (ВОМ)',
    shortNameRu: 'Щётка',
    descRu: 'Задняя роторная коммунальная щётка на трёхточке с приводом от ВОМ для чистки дорог и снега',
    swatchColors: ['#ea580c', '#f59e0b'],
  },
];

export interface RoofLightbarOption {
  id: RoofLightbarId;
  nameRu: string;
  shortNameRu: string;
  descRu: string;
  hasSirenAudio: boolean;
  isTaxiSign?: boolean;
  swatchColors: [string, string];
}

export interface VehicleLiveryOption {
  id: VehicleLiveryId;
  nameRu: string;
  shortNameRu: string;
  descRu: string;
  swatchColors: [string, string];
}

export const ROOF_LIGHTBAR_OPTIONS: RoofLightbarOption[] = [
  {
    id: 'none',
    nameRu: 'Без люстры',
    shortNameRu: 'Нет',
    descRu: 'Штатная крыша без спецсигналов и знаков',
    hasSirenAudio: false,
    swatchColors: ['#334155', '#475569'],
  },
  {
    id: 'taxi_sign',
    nameRu: 'Шашка такси',
    shortNameRu: 'Шашка такси',
    descRu: 'Светящийся жёлтый плафон такси с шашечками на крышу',
    hasSirenAudio: false,
    isTaxiSign: true,
    swatchColors: ['#facc15', '#111827'],
  },
  {
    id: 'dps_blue_red',
    nameRu: 'Люстра ДПС (сине-красная)',
    shortNameRu: 'Люстра ДПС',
    descRu: 'Светосигнальная балка СГУ с синим и красным маяками и сиреной',
    hasSirenAudio: true,
    swatchColors: ['#2563eb', '#dc2626'],
  },
  {
    id: 'police_blue',
    nameRu: 'Люстра спецслужб (синяя)',
    shortNameRu: 'Люстра синяя',
    descRu: 'Полноразмерная синяя светодиодная балка с сиреной',
    hasSirenAudio: true,
    swatchColors: ['#2563eb', '#38bdf8'],
  },
  {
    id: 'amber_bar',
    nameRu: 'Оранжевая балка (спецтехника)',
    shortNameRu: 'Оранж. балка',
    descRu: 'Широкая оранжевая сигнальная балка дорожных и коммунальных служб',
    hasSirenAudio: false,
    swatchColors: ['#f59e0b', '#fbbf24'],
  },
  {
    id: 'amber_beacon',
    nameRu: 'Оранжевый маячок',
    shortNameRu: 'Маяк оранж.',
    descRu: 'Компактный одиночный проблесковый маяк жёлто-оранжевого цвета',
    hasSirenAudio: false,
    swatchColors: ['#f97316', '#fde047'],
  },
  {
    id: 'blue_beacon',
    nameRu: 'Синий маячок',
    shortNameRu: 'Маяк синий',
    descRu: 'Одиночный синий проблесковый маячок на магнитном креплении',
    hasSirenAudio: true,
    swatchColors: ['#1d4ed8', '#60a5fa'],
  },
  {
    id: 'security_bar',
    nameRu: 'Балка спецсвязи (бело-синяя)',
    shortNameRu: 'Спецсвязь',
    descRu: 'Бело-лунная и синяя сигнальная балка инкассации и охраны',
    hasSirenAudio: true,
    swatchColors: ['#e2e8f0', '#38bdf8'],
  },
];

export const VEHICLE_LIVERY_OPTIONS: VehicleLiveryOption[] = [
  {
    id: 'none',
    nameRu: 'Без наклеек',
    shortNameRu: 'Чистый кузов',
    descRu: 'Заводская окраска без полос и оклейки',
    swatchColors: ['#475569', '#64748b'],
  },
  {
    id: 'dps',
    nameRu: 'Наклейки ДПС',
    shortNameRu: 'ДПС',
    descRu: 'Синие полосы ГОСТ и маркировка ДПС поверх выбранного окраса',
    swatchColors: ['#1d4ed8', '#f8fafc'],
  },
  {
    id: 'taxi',
    nameRu: 'Наклейки Такси',
    shortNameRu: 'Такси',
    descRu: 'Шашечки такси вдоль бортов и на капоте поверх выбранного окраса',
    swatchColors: ['#facc15', '#111827'],
  },
  {
    id: 'incassation',
    nameRu: 'Наклейки Инкассация',
    shortNameRu: 'Инкассация',
    descRu: 'Изумрудно-зелёные полосы спецсвязи поверх выбранного окраса',
    swatchColors: ['#15803d', '#f8fafc'],
  },
  {
    id: 'road_service',
    nameRu: 'Дорожная служба',
    shortNameRu: 'Дорслужба',
    descRu: 'Красно-белые сигнальные шевроны по бортам и капоту поверх окраса',
    swatchColors: ['#ea580c', '#f8fafc'],
  },
];

export function isRoofLightbarSupported(carType: string): boolean {
  if (!carType) return false;
  return !carType.startsWith('trailer_');
}

export function isVehicleLiverySupported(carType: string): boolean {
  if (!carType) return false;
  return !carType.startsWith('trailer_');
}

export function isFrontAttachmentSupported(carType: string): boolean {
  return (
    carType === 'tractor_mtz82' ||
    carType === 'tractor_mtz80' ||
    carType === 'tractor_mtz80_old'
  );
}

export function getFrontAttachmentSpec(id?: string | null): FrontAttachmentOption {
  return FRONT_ATTACHMENT_OPTIONS.find((o) => o.id === id) || FRONT_ATTACHMENT_OPTIONS[0];
}

export function hasVehicleFrontBlade(car?: { frontAttachmentId?: string; type?: string } | null): boolean {
  if (!car || car.frontAttachmentId !== 'blade_dozer') return false;
  return !car.type || isFrontAttachmentSupported(car.type);
}

export function isRearAttachmentSupported(carType: string): boolean {
  return (
    carType === 'tractor_mtz82' ||
    carType === 'tractor_mtz80' ||
    carType === 'tractor_mtz80_old'
  );
}

export function getRearAttachmentSpec(id?: string | null): RearAttachmentOption {
  return REAR_ATTACHMENT_OPTIONS.find((o) => o.id === id) || REAR_ATTACHMENT_OPTIONS[0];
}

export function hasVehicleRearBrush(car?: { rearAttachmentId?: string; type?: string } | null): boolean {
  if (!car || car.rearAttachmentId !== 'brush_sweeper') return false;
  return !car.type || isRearAttachmentSupported(car.type);
}

export function getRoofLightbarSpec(id?: string | null): RoofLightbarOption {
  return ROOF_LIGHTBAR_OPTIONS.find((o) => o.id === id) || ROOF_LIGHTBAR_OPTIONS[0];
}

export function getVehicleLiverySpec(id?: string | null): VehicleLiveryOption {
  return VEHICLE_LIVERY_OPTIONS.find((o) => o.id === id) || VEHICLE_LIVERY_OPTIONS[0];
}

export function hasVehicleRoofLightbar(car?: { roofLightbarId?: string; type?: string } | null): boolean {
  if (!car || !car.roofLightbarId || car.roofLightbarId === 'none') return false;
  if (car.type && !isRoofLightbarSupported(car.type)) return false;
  return true;
}

export function doesRoofLightbarPlaySirenAudio(car?: { roofLightbarId?: string } | null): boolean {
  if (!car?.roofLightbarId || car.roofLightbarId === 'none') return false;
  return getRoofLightbarSpec(car.roofLightbarId).hasSirenAudio;
}

export interface RoofLightbarMount {
  supported: boolean;
  x: number;
  barW: number;
  isSingle: boolean;
}

/**
 * Exact lateral distance from centerline to each wing lens center on a dual roof lightbar.
 * Shared between the drawn lens geometry and the roof/world glow emitters.
 */
export function getLightbarWingOffset(barW: number): number {
  const halfBar = barW * 0.5;
  const centerBoxW = Math.min(2.6, barW * 0.22);
  const wingW = Math.max(1.8, (barW - centerBoxW - 0.8) * 0.5);
  return Math.max(0, halfBar - 0.35 - wingW * 0.5);
}

export function getRoofLightbarMount(
  car: Pick<Vehicle, 'type' | 'bodyId' | 'frameId' | 'length' | 'width'>,
  halfL: number,
  halfW: number,
  cabinX: number,
  cabinL: number,
  cabinW: number
): RoofLightbarMount {
  const t = String(car.type || '');
  if (!isRoofLightbarSupported(t)) {
    return { supported: false, x: 0, barW: 0, isSingle: false };
  }

  if (t.startsWith('moto_') || t === 'ural_sidecar') {
    return {
      supported: true,
      x: t === 'moto_ural_sidecar' || t === 'ural_sidecar' ? -2.0 : -halfL + 5.5,
      barW: 4.8,
      isSingle: true,
    };
  }

  if (t === 'gazelle_old' || t === 'gazelle_business') {
    const integral = isGazelleIntegralBody(car);
    const cabFrontX = cabinX + cabinL * 0.5;
    const wsX1 = cabFrontX - 3.6;
    if (integral) {
      return {
        supported: true,
        x: wsX1 - 1.5,
        barW: Math.min(cabinW * 0.78, 12.6),
        isSingle: false,
      };
    }
    const cabRearX = cabinX - cabinL * 0.5;
    return {
      supported: true,
      x: (cabRearX + wsX1) * 0.5 + 0.5,
      barW: Math.min(cabinW * 0.76, 12.2),
      isSingle: false,
    };
  }

  if (isConfigurableTruckType(t)) {
    const resolvedTruck = resolveVehicleTruckFrameAndBody(car);
    let roofX = cabinX + cabinL * 0.03;
    if (resolvedTruck) {
      if (resolvedTruck.platform === 'kamaz') {
        const hasSleeper =
          resolvedTruck.frame.id === 'frm_kamaz_5410_semi' ||
          resolvedTruck.body.id === 'body_fifth_wheel';
        roofX = cabinX + cabinL * (hasSleeper ? 0.04 : 0.08);
      } else if (resolvedTruck.platform === 'gaz53') {
        roofX = cabinX + cabinL * 0.02;
      } else {
        // zil130 / zil4331
        roofX = cabinX + cabinL * 0.03;
      }
    } else if (t === 'truck_semi') {
      roofX = cabinX + cabinL * 0.04;
    } else if (t === 'truck_flatbed') {
      roofX = cabinX + cabinL * 0.02;
    }
    return {
      supported: true,
      x: roofX,
      barW: Math.min(cabinW * 0.74, 13.4),
      isSingle: false,
    };
  }

  if (t === 'bus') {
    return {
      supported: true,
      x: halfL - 12.2,
      barW: Math.min(halfW * 1.15, 13.4),
      isSingle: false,
    };
  }

  if (t === 'bus_minibus' || t === 'van' || t === 'van_camper' || t === 'delivery_truck') {
    // Place on front solid roof behind each model's actual windshield rear edge (wsRear in vanBusModels.ts)
    const wsRear =
      t === 'van'
        ? halfL * 0.36
        : t === 'van_camper'
          ? halfL * 0.44
          : t === 'delivery_truck'
            ? halfL * 0.52
            : halfL * 0.46; // bus_minibus
    return {
      supported: true,
      x: wsRear - 3.5,
      barW: Math.min(halfW * 1.24, 13.2),
      isSingle: false,
    };
  }

  if (t === 'paver_asphalt_wheeled') {
    return {
      supported: true,
      x: -halfL * 0.42,
      barW: Math.min(halfW * 1.24, 11.5),
      isSingle: false,
    };
  }

  if (t === 'roller_heavy_tandem') {
    return {
      supported: true,
      x: -halfL * 0.09,
      barW: Math.min(halfW * 1.04, 10.5),
      isSingle: false,
    };
  }

  if (t === 'roller_compact_sidewalk') {
    return {
      supported: true,
      x: -halfL * 0.56,
      barW: 4.8,
      isSingle: true,
    };
  }

  if (t === 'roller_pneumatic') {
    return {
      supported: true,
      x: -halfL * 0.28,
      barW: Math.min(halfW * 0.96, 10.0),
      isSingle: false,
    };
  }

  if (t.startsWith('tractor_')) {
    return {
      supported: true,
      x: t === 'tractor_mtz80_old' ? -halfL * 0.25 : -halfL * 0.26,
      barW: Math.min(cabinW * 0.72, 10.5),
      isSingle: false,
    };
  }

  if (t === 'excavator_ek12') {
    return {
      supported: true,
      x: EK12_CAB_LIGHTBAR_LOCAL.x,
      barW: 6.0,
      isSingle: false,
    };
  }

  if (
    t === 'excavator' ||
    t === 'bulldozer' ||
    t === 'grader' ||
    t === 'road_roller' ||
    t === 'asphalt_paver' ||
    t === 'harvester'
  ) {
    return {
      supported: true,
      x: cabinX,
      barW: Math.min(cabinW * 0.72, 10.5),
      isSingle: false,
    };
  }

  // Standard passenger cars, SUVs, pickups, sportscars
  return {
    supported: true,
    x: cabinX + cabinL * 0.06,
    barW: Math.min(cabinW * 0.76, halfW * 1.28),
    isSingle: false,
  };
}

export interface RoofLightbarGlowProfile {
  x: number;
  halfBarW: number;
  isActive: boolean;
  mode: 'dual_alt' | 'single_pulse' | 'steady_warm';
  leftColor: string;
  rightColor: string;
  leftGlowRgba: string;
  rightGlowRgba: string;
  radius: number;
}

export function getRoofLightbarGlowProfile(
  car: Vehicle,
  halfL: number,
  halfW: number,
  cabinX: number,
  cabinL: number,
  cabinW: number
): RoofLightbarGlowProfile | null {
  const id = car.roofLightbarId;
  if (!id || id === 'none') return null;

  const mount = getRoofLightbarMount(car, halfL, halfW, cabinX, cabinL, cabinW);
  if (!mount.supported) return null;

  const halfBarW = mount.isSingle ? 0 : getLightbarWingOffset(mount.barW);
  const dualMode: 'dual_alt' | 'single_pulse' = mount.isSingle ? 'single_pulse' : 'dual_alt';

  if (id === 'taxi_sign') {
    const lit = Boolean(car.sirenOn || car.headlightsOn || car.positionLightsOn);
    return {
      x: mount.x,
      halfBarW: 0,
      isActive: lit,
      mode: 'steady_warm',
      leftColor: '#facc15',
      rightColor: '#facc15',
      leftGlowRgba: 'rgba(250, 204, 21, 0.36)',
      rightGlowRgba: 'rgba(250, 204, 21, 0.36)',
      radius: 24,
    };
  }

  const active = Boolean(car.sirenOn);

  switch (id) {
    case 'dps_blue_red':
      return {
        x: mount.x,
        halfBarW,
        isActive: active,
        mode: dualMode,
        leftColor: '#3b82f6',
        rightColor: '#ef4444',
        leftGlowRgba: 'rgba(59, 130, 246, 0.85)',
        rightGlowRgba: 'rgba(239, 68, 68, 0.85)',
        radius: 60,
      };
    case 'police_blue':
      return {
        x: mount.x,
        halfBarW,
        isActive: active,
        mode: dualMode,
        leftColor: '#2563eb',
        rightColor: '#38bdf8',
        leftGlowRgba: 'rgba(37, 99, 235, 0.85)',
        rightGlowRgba: 'rgba(56, 189, 248, 0.85)',
        radius: 58,
      };
    case 'amber_bar':
      return {
        x: mount.x,
        halfBarW,
        isActive: active,
        mode: dualMode,
        leftColor: '#f59e0b',
        rightColor: '#fbbf24',
        leftGlowRgba: 'rgba(245, 158, 11, 0.78)',
        rightGlowRgba: 'rgba(251, 191, 36, 0.78)',
        radius: 50,
      };
    case 'amber_beacon':
      return {
        x: mount.x,
        halfBarW: 0,
        isActive: active,
        mode: 'single_pulse',
        leftColor: '#f97316',
        rightColor: '#fbbf24',
        leftGlowRgba: 'rgba(249, 115, 22, 0.78)',
        rightGlowRgba: 'rgba(249, 115, 22, 0.78)',
        radius: 44,
      };
    case 'blue_beacon':
      return {
        x: mount.x,
        halfBarW: 0,
        isActive: active,
        mode: 'single_pulse',
        leftColor: '#2563eb',
        rightColor: '#60a5fa',
        leftGlowRgba: 'rgba(37, 99, 235, 0.85)',
        rightGlowRgba: 'rgba(96, 165, 250, 0.85)',
        radius: 52,
      };
    case 'security_bar':
      return {
        x: mount.x,
        halfBarW,
        isActive: active,
        mode: dualMode,
        leftColor: '#e2e8f0',
        rightColor: '#38bdf8',
        leftGlowRgba: 'rgba(226, 232, 240, 0.76)',
        rightGlowRgba: 'rgba(56, 189, 248, 0.82)',
        radius: 54,
      };
    default:
      return null;
  }
}

function drawBadgeLabel(
  ctx: CanvasRenderingContext2D,
  deform: (x: number, y: number) => [number, number],
  x: number,
  y: number,
  text: string,
  fill: string,
  stroke: string,
  fontSize: number
): void {
  const [px, py] = deform(x, y);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(Math.PI / 2);
  ctx.font = `800 ${fontSize}px "Barlow Condensed", "Arial Narrow", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = Math.max(0.8, fontSize * 0.24);
  ctx.lineJoin = 'round';
  ctx.strokeStyle = stroke;
  ctx.strokeText(text, 0, 0);
  ctx.fillStyle = fill;
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

/**
 * Draws body decal / livery overlay strictly ON TOP of the vehicle's own paint color.
 * Works universally across passenger cars, SUVs, vans, buses, Gazelles, and trucks.
 */
export function renderVehicleLiveryOverlay(vCtx: VehicleRenderContext): void {
  const {
    ctx,
    car,
    halfL,
    halfW,
    fc,
    rc,
    cabinX,
    cabinL,
    cabinW,
    deform,
    drawDeformedRect,
    drawDeformedLine,
  } = vCtx;

  const livery = car.liveryId;
  if (!livery || livery === 'none') return;
  const t = String(car.type || '');
  if (!isVehicleLiverySupported(t)) return;

  const isMoto = t.startsWith('moto_') || t === 'ural_sidecar';
  if (isMoto) {
    // Compact tank & fender stripes for motorcycles
    const tankX1 = -1.5;
    const tankLen = 5.4;
    if (livery === 'dps') {
      drawDeformedRect(tankX1, -halfW * 0.55, tankLen, 1.0, '#1d4ed8');
      drawDeformedRect(tankX1, halfW * 0.55 - 1.0, tankLen, 1.0, '#1d4ed8');
      drawBadgeLabel(ctx, deform, tankX1 + tankLen * 0.5, 0, 'ДПС', '#f8fafc', '#1e3a8a', 3.0);
    } else if (livery === 'taxi') {
      drawDeformedRect(tankX1, -halfW * 0.45, tankLen, halfW * 0.9, '#facc15');
      for (let i = 0; i < 4; i++) {
        drawDeformedRect(tankX1 + 0.4 + i * 1.2, i % 2 === 0 ? -0.9 : 0.0, 0.9, 0.9, '#111827');
      }
    } else if (livery === 'incassation') {
      drawDeformedRect(tankX1, -halfW * 0.5, tankLen, 1.0, '#15803d');
      drawDeformedRect(tankX1, halfW * 0.5 - 1.0, tankLen, 1.0, '#15803d');
    } else if (livery === 'road_service') {
      drawDeformedRect(tankX1, -halfW * 0.5, tankLen, 1.0, '#ea580c');
      drawDeformedRect(tankX1, halfW * 0.5 - 1.0, tankLen, 1.0, '#ea580c');
    }
    return;
  }

  const resolvedTruck = resolveVehicleTruckFrameAndBody(car);
  const isGazelle = t === 'gazelle_old' || t === 'gazelle_business';
  const isIntegralGazelle = isGazelle && isGazelleIntegralBody(car);
  const isNonIntegralTruck = Boolean(resolvedTruck && !isIntegralGazelle);
  const isVanOrBus =
    t === 'bus' ||
    t === 'bus_minibus' ||
    t === 'van' ||
    t === 'van_camper' ||
    t === 'delivery_truck' ||
    isIntegralGazelle;

  const cabFrontX = cabinX + cabinL * 0.5;
  const cabRearX = cabinX - cabinL * 0.5;
  const noseX = halfL - fc - 1.8;
  const tailX = -halfL + rc + 1.8;

  // Determine flank stripe X range so we stay strictly on painted body panels (never over bare truck frames)
  const flankX1 = isNonIntegralTruck ? cabRearX + 0.6 : tailX + 1.6;
  const flankX2 = noseX - 1.6;
  const flankLen = Math.max(4, flankX2 - flankX1);

  // Thin outer body shoulder band (cleanly outside roof/glass)
  const stripeW = Math.max(0.85, Math.min(1.45, (halfW - cabinW * 0.48) * 0.72));
  const leftStripeY = -halfW + 0.42;
  const rightStripeY = halfW - 0.42 - stripeW;

  // Hood region (only draw hood markings when hood is closed and long enough)
  const hoodOpen = Boolean(car.engineState?.hoodOpen || car.damage?.hoodDetached);
  const hoodX1 = cabFrontX + 0.8;
  const hoodX2 = noseX - 0.9;
  const hoodLen = hoodX2 - hoodX1;
  const canDrawHood = !hoodOpen && hoodLen >= 3.2 && !isVanOrBus;
  const hoodBandHW = Math.min(halfW * 0.58, 5.2);

  const isPickup = t === 'pickup' || t === 'pickup_heavy' || t.startsWith('nv_pickup_');

  // Rear deck / trunk region (for passenger sedans/coupes — skip pickups so stripes never cross cargo beds)
  const rearDeckX1 = tailX + 1.2;
  const rearDeckX2 = cabRearX - 0.8;
  const rearDeckLen = rearDeckX2 - rearDeckX1;
  const canDrawRearDeck = !isNonIntegralTruck && !isVanOrBus && !isPickup && rearDeckLen >= 3.4;

  // Roof center strip/label for closed roofs (skip cutaway open saloon!)
  const isCutaway = Boolean(car.isPlayerInsideSaloon);

  if (livery === 'dps') {
    const blue = '#1d4ed8';
    const white = '#f8fafc';

    // 1. Flank blue ГОСТ bands with crisp white hairline trim
    drawDeformedRect(flankX1, leftStripeY, flankLen, stripeW, blue);
    drawDeformedLine(flankX1, leftStripeY + stripeW + 0.15, flankX2, leftStripeY + stripeW + 0.15, white, 0.42);
    drawDeformedRect(flankX1, rightStripeY, flankLen, stripeW, blue);
    drawDeformedLine(flankX1, rightStripeY - 0.15, flankX2, rightStripeY - 0.15, white, 0.42);

    // 2. Hood blue stripes + "ДПС" badge
    if (canDrawHood) {
      const hMid = (hoodX1 + hoodX2) * 0.5;
      // Dual longitudinal sport/patrol stripes along hood edges
      drawDeformedRect(hoodX1 + 0.4, -hoodBandHW, hoodLen - 0.8, 1.05, blue);
      drawDeformedRect(hoodX1 + 0.4, hoodBandHW - 1.05, hoodLen - 0.8, 1.05, blue);
      // Central transverse blue band with white trim & ДПС text
      const bandL = Math.min(3.4, hoodLen * 0.46);
      drawDeformedRect(hMid - bandL * 0.5, -hoodBandHW * 0.72, bandL, hoodBandHW * 1.44, blue);
      drawDeformedLine(hMid - bandL * 0.5, -hoodBandHW * 0.72, hMid - bandL * 0.5, hoodBandHW * 0.72, white, 0.4);
      drawDeformedLine(hMid + bandL * 0.5, -hoodBandHW * 0.72, hMid + bandL * 0.5, hoodBandHW * 0.72, white, 0.4);
      drawBadgeLabel(ctx, deform, hMid, 0, 'ДПС', white, '#0f172a', Math.min(3.8, Math.max(2.6, bandL * 0.95)));
    } else if (isVanOrBus && !isCutaway) {
      // Front brow blue band + roof "ДПС" identifier on vans/buses/Gazelle CMF
      const roofLabelX = halfL - (t === 'bus' ? 19.5 : 21);
      drawDeformedRect(roofLabelX - 2.4, -halfW * 0.42, 4.8, halfW * 0.84, blue);
      drawBadgeLabel(ctx, deform, roofLabelX, 0, 'ДПС', white, '#0f172a', 4.0);
    }

    // 3. Rear trunk/deck blue stripe + "ДПС"
    if (canDrawRearDeck) {
      const rMid = (rearDeckX1 + rearDeckX2) * 0.5;
      const bL = Math.min(2.6, rearDeckLen * 0.52);
      drawDeformedRect(rMid - bL * 0.5, -hoodBandHW * 0.72, bL, hoodBandHW * 1.44, blue);
      drawBadgeLabel(ctx, deform, rMid, 0, 'ДПС', white, '#0f172a', Math.min(3.1, Math.max(2.2, bL * 0.92)));
    }
  } else if (livery === 'taxi') {
    const yellow = '#facc15';
    const black = '#0f172a';
    const cellL = 1.6;
    const cellW = Math.max(0.52, stripeW * 0.52);

    // 1. Crisp 2-row taxi checkerboard ("шашечки") along both flanks
    // Dark hairline backing makes checkers pop cleanly on yellow, white, AND black cars
    drawDeformedRect(flankX1 - 0.15, leftStripeY - 0.1, flankLen + 0.3, cellW * 2 + 0.2, black);
    drawDeformedRect(flankX1 - 0.15, rightStripeY - 0.1, flankLen + 0.3, cellW * 2 + 0.2, black);

    const count = Math.max(2, Math.floor(flankLen / cellL));
    for (let i = 0; i < count; i++) {
      const cx = flankX1 + i * cellL;
      const w = Math.min(cellL, flankX2 - cx);
      if (w <= 0.3) break;
      const topIsYellow = i % 2 === 0;
      drawDeformedRect(cx, leftStripeY, w, cellW, topIsYellow ? yellow : black);
      drawDeformedRect(cx, leftStripeY + cellW, w, cellW, topIsYellow ? black : yellow);

      drawDeformedRect(cx, rightStripeY, w, cellW, topIsYellow ? black : yellow);
      drawDeformedRect(cx, rightStripeY + cellW, w, cellW, topIsYellow ? yellow : black);
    }

    // 2. Hood checkerboard strip + compact "ТАКСИ" label
    if (canDrawHood) {
      const hMid = (hoodX1 + hoodX2) * 0.5;
      const bandW = hoodBandHW * 1.42;
      const sqCount = Math.max(4, Math.floor(bandW / 1.5));
      const sqW = bandW / sqCount;
      const bandL = 1.7;
      drawDeformedRect(hMid - bandL * 0.5 - 0.15, -bandW * 0.5 - 0.15, bandL + 0.3, bandW + 0.3, black);
      for (let i = 0; i < sqCount; i++) {
        const sy = -bandW * 0.5 + i * sqW;
        const c1 = i % 2 === 0 ? yellow : black;
        const c2 = i % 2 === 0 ? black : yellow;
        drawDeformedRect(hMid - bandL * 0.5, sy, bandL * 0.5, sqW, c1);
        drawDeformedRect(hMid, sy, bandL * 0.5, sqW, c2);
      }
    } else if (isVanOrBus && !isCutaway) {
      const roofLabelX = halfL - (t === 'bus' ? 19.5 : 21);
      drawDeformedRect(roofLabelX - 2.1, -halfW * 0.44, 4.2, halfW * 0.88, yellow);
      drawBadgeLabel(ctx, deform, roofLabelX, 0, 'ТАКСИ', black, yellow, 3.3);
    }

    if (canDrawRearDeck) {
      const rMid = (rearDeckX1 + rearDeckX2) * 0.5;
      drawDeformedRect(rMid - 1.15, -hoodBandHW * 0.65, 2.3, hoodBandHW * 1.3, yellow);
      drawBadgeLabel(ctx, deform, rMid, 0, 'ТАКСИ', black, yellow, 2.4);
    }
  } else if (livery === 'incassation') {
    const green = '#15803d';
    const white = '#f8fafc';
    const gold = '#eab308';

    // Emerald green security bands along flanks with crisp white outline
    drawDeformedRect(flankX1, leftStripeY, flankLen, stripeW, green);
    drawDeformedLine(flankX1, leftStripeY + stripeW + 0.15, flankX2, leftStripeY + stripeW + 0.15, white, 0.45);
    drawDeformedRect(flankX1, rightStripeY, flankLen, stripeW, green);
    drawDeformedLine(flankX1, rightStripeY - 0.15, flankX2, rightStripeY - 0.15, white, 0.45);

    if (canDrawHood) {
      const hMid = (hoodX1 + hoodX2) * 0.5;
      const bL = Math.min(2.8, hoodLen * 0.42);
      drawDeformedRect(hMid - bL * 0.5, -hoodBandHW * 0.78, bL, hoodBandHW * 1.56, green);
      drawDeformedLine(hMid - bL * 0.5, -hoodBandHW * 0.78, hMid - bL * 0.5, hoodBandHW * 0.78, gold, 0.4);
      drawDeformedLine(hMid + bL * 0.5, -hoodBandHW * 0.78, hMid + bL * 0.5, hoodBandHW * 0.78, gold, 0.4);
      drawBadgeLabel(ctx, deform, hMid, 0, 'СПЕЦСВЯЗЬ', white, '#052e16', Math.min(2.6, Math.max(2.0, bL * 0.8)));
    } else if (isVanOrBus && !isCutaway) {
      const roofLabelX = halfL - (t === 'bus' ? 19.5 : 21);
      drawDeformedRect(roofLabelX - 2.2, -halfW * 0.46, 4.4, halfW * 0.92, green);
      drawBadgeLabel(ctx, deform, roofLabelX, 0, 'ИНКАСС', white, '#052e16', 3.2);
    }

    if (canDrawRearDeck) {
      const rMid = (rearDeckX1 + rearDeckX2) * 0.5;
      drawDeformedRect(rMid - 1.1, -hoodBandHW * 0.7, 2.2, hoodBandHW * 1.4, green);
    }
  } else if (livery === 'road_service') {
    const orange = '#ea580c';
    const white = '#f8fafc';
    const segL = 2.0;

    // Alternating orange & white hazard stripes along flanks
    const count = Math.max(2, Math.floor(flankLen / segL));
    for (let i = 0; i < count; i++) {
      const cx = flankX1 + i * segL;
      const w = Math.min(segL, flankX2 - cx);
      if (w <= 0.3) break;
      const col = i % 2 === 0 ? orange : white;
      drawDeformedRect(cx, leftStripeY, w, stripeW, col);
      drawDeformedRect(cx, rightStripeY, w, stripeW, col);
    }

    if (canDrawHood) {
      const hMid = (hoodX1 + hoodX2) * 0.5;
      const bandW = hoodBandHW * 1.48;
      const stripes = 6;
      const sw = bandW / stripes;
      for (let i = 0; i < stripes; i++) {
        const sy = -bandW * 0.5 + i * sw;
        drawDeformedRect(hMid - 1.1, sy, 2.2, sw, i % 2 === 0 ? orange : white);
      }
    }

    if (canDrawRearDeck) {
      const rMid = (rearDeckX1 + rearDeckX2) * 0.5;
      const bandW = hoodBandHW * 1.48;
      const stripes = 6;
      const sw = bandW / stripes;
      for (let i = 0; i < stripes; i++) {
        const sy = -bandW * 0.5 + i * sw;
        drawDeformedRect(rMid - 1.0, sy, 2.0, sw, i % 2 === 0 ? orange : white);
      }
    }
  }
}

/**
 * Draws the selected roof lightbar / beacon / taxi sign on ANY vehicle.
 */
export function renderVehicleRoofLightbar(vCtx: VehicleRenderContext): void {
  const {
    ctx,
    car,
    halfL,
    halfW,
    cabinX,
    cabinL,
    cabinW,
    deform,
    drawDeformedRect,
    drawDeformedCircle,
    drawDeformedLine,
    nightAlpha,
  } = vCtx;

  const id = car.roofLightbarId;
  if (!id || id === 'none') return;

  // Hide roof lightbar when roof is removed in walkable saloon cutaway (except integral Gazelle header brow)
  if (car.isPlayerInsideSaloon && car.type !== 'gazelle_old' && car.type !== 'gazelle_business') {
    return;
  }

  const mount = getRoofLightbarMount(car, halfL, halfW, cabinX, cabinL, cabinW);
  if (!mount.supported) return;

  const x = mount.x;
  const barW = mount.barW;
  const halfBar = barW * 0.5;
  const now = Date.now();
  const strobePhase = typeof car.sirenStrobe === 'number' && car.sirenStrobe > 0
    ? car.sirenStrobe
    : (now * 0.014);
  const flashA = Boolean(car.sirenOn) && Math.sin(strobePhase) > 0;
  const flashB = Boolean(car.sirenOn) && Math.sin(strobePhase) <= 0;

  if (id === 'taxi_sign') {
    const lit = Boolean(car.sirenOn || car.headlightsOn || car.positionLightsOn);
    const signL = mount.isSingle ? 2.4 : 2.9;
    const signW = mount.isSingle ? 4.4 : Math.min(7.4, barW * 0.62);
    const hw = signW * 0.5;

    // Soft roof shadow + rubber magnetic base
    drawDeformedRect(x - signL * 0.5 - 0.35, -hw - 0.35, signL + 0.7, signW + 0.7, 'rgba(2, 6, 23, 0.45)');
    drawDeformedRect(x - signL * 0.5, -hw, signL, signW, '#111827');

    // Luminous yellow taxi dome housing
    const bodyCol = lit ? '#fde047' : '#eab308';
    drawDeformedRect(x - signL * 0.42, -hw + 0.35, signL * 0.84, signW - 0.7, bodyCol);

    // Classic miniature black checker squares along front/back center of the taxi sign
    const checkCount = mount.isSingle ? 3 : 5;
    const sqW = (signW - 1.2) / checkCount;
    for (let i = 0; i < checkCount; i++) {
      if (i % 2 === 0) {
        drawDeformedRect(x - 0.45, -hw + 0.6 + i * sqW, 0.9, sqW, '#0f172a');
      }
    }

    // Warm translucent glow halo when lit
    if (lit) {
      const [gx, gy] = deform(x, 0);
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const glow = ctx.createRadialGradient(gx, gy, 1.2, gx, gy, 13 + nightAlpha * 10);
      glow.addColorStop(0, 'rgba(253, 224, 71, 0.55)');
      glow.addColorStop(1, 'rgba(250, 204, 21, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(gx, gy, 13 + nightAlpha * 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    return;
  }

  if (id === 'amber_beacon' || id === 'blue_beacon' || mount.isSingle) {
    const isBlue = id === 'blue_beacon' || id === 'police_blue' || id === 'dps_blue_red' || id === 'security_bar';
    const active = Boolean(car.sirenOn);
    const pulse = active && Math.sin(strobePhase * 1.15) > -0.15;
    const r = mount.isSingle ? 1.55 : 1.95;

    // Magnetic black rubber ring base
    drawDeformedCircle(x, 0, r + 0.35, 'rgba(2, 6, 23, 0.48)');
    drawDeformedCircle(x, 0, r, '#0f172a', '#334155', 0.45);
    const domeCol = isBlue
      ? (pulse ? '#60a5fa' : (active ? '#1d4ed8' : '#1e40af'))
      : (pulse ? '#fde047' : (active ? '#ea580c' : '#d97706'));
    drawDeformedCircle(x, 0, r * 0.72, domeCol);
    // Rotating inner reflector glint
    const spinAng = active ? strobePhase * 0.9 : 0.6;
    drawDeformedCircle(
      x + Math.cos(spinAng) * (r * 0.28),
      Math.sin(spinAng) * (r * 0.28),
      r * 0.28,
      pulse ? '#ffffff' : 'rgba(255,255,255,0.55)'
    );

    if (active) {
      const [gx, gy] = deform(x, 0);
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const glowR = 16 + nightAlpha * 14;
      const g = ctx.createRadialGradient(gx, gy, 1.0, gx, gy, glowR);
      g.addColorStop(0, isBlue ? (pulse ? 'rgba(96,165,250,0.85)' : 'rgba(37,99,235,0.35)') : (pulse ? 'rgba(251,191,36,0.85)' : 'rgba(245,158,11,0.35)'));
      g.addColorStop(1, isBlue ? 'rgba(37,99,235,0)' : 'rgba(245,158,11,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(gx, gy, glowR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    return;
  }

  // Full-width roof lightbars: dps_blue_red, police_blue, amber_bar, security_bar
  const barL = 2.6;
  const halfBarL = barL * 0.5;
  const centerBoxW = Math.min(2.6, barW * 0.22);
  const wingW = Math.max(1.8, (barW - centerBoxW - 0.8) * 0.5);

  // Drop shadow & mounting feet
  drawDeformedRect(x - halfBarL - 0.3, -halfBar - 0.35, barL + 0.6, barW + 0.7, 'rgba(2, 6, 23, 0.45)');
  drawDeformedLine(x, -halfBar - 0.4, x, halfBar + 0.4, '#0f172a', 1.1);
  // Aluminum chassis housing
  drawDeformedRect(x - halfBarL, -halfBar, barL, barW, '#111827');

  let leftOn = '#60a5fa';
  let leftOff = '#1e3a8a';
  let rightOn = '#ff4d4d';
  let rightOff = '#7f1d1d';
  let centerFill = '#e2e8f0';
  let leftGlow = 'rgba(59, 130, 246, 0.8)';
  let rightGlow = 'rgba(239, 68, 68, 0.8)';

  if (id === 'police_blue') {
    leftOn = '#60a5fa';
    leftOff = '#1e3a8a';
    rightOn = '#38bdf8';
    rightOff = '#0c4a6e';
    centerFill = '#cbd5e1';
    leftGlow = 'rgba(37, 99, 235, 0.82)';
    rightGlow = 'rgba(56, 189, 248, 0.82)';
  } else if (id === 'amber_bar') {
    leftOn = '#fde047';
    leftOff = '#b45309';
    rightOn = '#fbbf24';
    rightOff = '#92400e';
    centerFill = '#334155';
    leftGlow = 'rgba(245, 158, 11, 0.78)';
    rightGlow = 'rgba(251, 191, 36, 0.78)';
  } else if (id === 'security_bar') {
    leftOn = '#ffffff';
    leftOff = '#94a3b8';
    rightOn = '#38bdf8';
    rightOff = '#1e3a8a';
    centerFill = '#1e293b';
    leftGlow = 'rgba(241, 245, 249, 0.78)';
    rightGlow = 'rgba(56, 189, 248, 0.8)';
  }

  // Left wing dome
  const leftCol = flashA ? leftOn : (car.sirenOn ? leftOff : leftOff);
  drawDeformedRect(x - halfBarL + 0.25, -halfBar + 0.35, barL - 0.5, wingW, leftCol);
  if (flashA) {
    drawDeformedRect(x - halfBarL + 0.6, -halfBar + 0.7, barL - 1.2, wingW - 0.7, '#ffffff');
  }

  // Right wing dome
  const rightCol = flashB ? rightOn : (car.sirenOn ? rightOff : rightOff);
  drawDeformedRect(x - halfBarL + 0.25, halfBar - 0.35 - wingW, barL - 0.5, wingW, rightCol);
  if (flashB) {
    drawDeformedRect(x - halfBarL + 0.6, halfBar - 0.7 - (wingW - 0.7), barL - 1.2, wingW - 0.7, '#ffffff');
  }

  // Central loudspeaker / aluminum bridge
  drawDeformedRect(x - halfBarL + 0.15, -centerBoxW * 0.5, barL - 0.3, centerBoxW, centerFill);
  drawDeformedLine(x - halfBarL + 0.55, -centerBoxW * 0.32, x - halfBarL + 0.55, centerBoxW * 0.32, '#1e293b', 0.45);
  drawDeformedLine(x + halfBarL - 0.55, -centerBoxW * 0.32, x + halfBarL - 0.55, centerBoxW * 0.32, '#1e293b', 0.45);

  // Local top-down strobe halo over roof
  if (car.sirenOn) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const glowR = 15 + nightAlpha * 14;
    const wingOffset = getLightbarWingOffset(barW);
    if (flashA) {
      const [gx, gy] = deform(x, -wingOffset);
      const lg = ctx.createRadialGradient(gx, gy, 1.0, gx, gy, glowR);
      lg.addColorStop(0, leftGlow);
      lg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(gx, gy, glowR, 0, Math.PI * 2);
      ctx.fill();
    }
    if (flashB) {
      const [gx, gy] = deform(x, wingOffset);
      const rg = ctx.createRadialGradient(gx, gy, 1.0, gx, gy, glowR);
      rg.addColorStop(0, rightGlow);
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(gx, gy, glowR, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
