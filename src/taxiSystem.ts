/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import { GameWorld, Player, Vector2D, Pedestrian, Vehicle } from './types';
import { generateWeatherAppropriateAppearance } from './pedestrianSystem';
import { getOutsideTemperature } from './physics';
import { calculateGpsRoute, getDistance } from './navigation';
import { pxToMeters } from './worldScale';
import { depositChangeToPlayer } from './items';
import { sound } from './audio';
import { PX_S_TO_SPEED_KMH } from './vehicleHelpers';
import { collectLandmarks } from './map/landmarks';
import { hasFlatbodyStatics } from './worldBounds';
import { formatGameDate, formatGameTime, createInitialCalendarState } from './calendarSystem';

export const TAXI_TARIFF = {
  baseFare: 150,
  ratePerKm: 45,
  waitRatePerMin: 15,
  freeWaitSeconds: 120
} as const;

export interface TaxiReview {
  id: string;
  author: string;
  gender: 'male' | 'female';
  rating: number; // 1 to 5
  date: string;
  comment: string;
  farePaid: number;
  tipPaid: number;
  tags: string[];
}

export interface TaxiDriverProfile {
  isEmployed: boolean;
  isShiftActive: boolean;
  shiftStartTime: number | null;
  rating: number;
  totalRidesCompleted: number;
  totalIncome: number;
  reviews: TaxiReview[];
}

export interface TaxiLocationPoint {
  id: string;
  name: string;
  x: number;
  y: number;
  description: string;
}

export interface TaxiOrderOffer {
  id: string;
  passengerName: string;
  passengerGender: 'male' | 'female';
  pickup: TaxiLocationPoint;
  dropoff: TaxiLocationPoint;
  estimatedDistanceMeters: number;
  baseFare: number;
  ratePerKm: number;
  estimatedFare: number;
  expiresAt: number; // timestamp
}

export type TaxiOrderStage =
  | 'driving_to_pickup'
  | 'waiting_for_passenger'
  | 'passenger_boarding'
  | 'in_transit'
  | 'passenger_alighting'
  | 'completed'
  | 'cancelled';

export interface TaxiActiveOrder {
  id: string;
  passengerName: string;
  passengerGender: 'male' | 'female';
  pickup: TaxiLocationPoint;
  dropoff: TaxiLocationPoint;
  estimatedDistanceMeters: number;
  baseFare: number;
  ratePerKm: number;
  estimatedFare: number;
  stage: TaxiOrderStage;
  passengerPedId: string;
  acceptedAt: number;
  arrivedPickupTime: number | null;
  freeWaitingSeconds: number; // e.g. 120 seconds
  waitingSeconds: number;
  paidWaitingFare: number;
  boardingTimer: number;
  tripStartTime: number | null;
  distanceDrivenMeters: number;
  lastVehicleX: number;
  lastVehicleY: number;
  comfortScore: number; // 0 to 100
  lastComfortWarnTime: number;
  passengerSpeech: string | null;
  speechTimer: number;
  finalFare: number;
  tipAmount: number;
  isPaid: boolean;
}

const TAXI_ALLOWED_GROUPS = new Set([
  'shops',
  'services',
  'health',
  'education',
  'culture',
  'transport',
  'tourism',
  'industrial',
  'sport',
  'parking'
]);

const TAXI_RESIDENTIAL_BUILDING_TYPES = new Set([
  'panel_apartment',
  'brick_residential',
  'modern_residential',
  'residential',
  'suburban',
  'shopping_mall',
  'business_center',
  'railway_station',
  'hospital'
]);

function isPointInsideBuilding(x: number, y: number, world: GameWorld, margin = 6): boolean {
  for (const b of world.buildings) {
    if (b.isCanopy) continue;
    if (x >= b.x - margin && x <= b.x + b.width + margin && y >= b.y - margin && y <= b.y + b.height + margin) {
      return true;
    }
  }
  return false;
}

function resolveRoadsideAccessPoint(rawX: number, rawY: number, world: GameWorld): { x: number; y: number } {
  let x = rawX;
  let y = rawY;

  // Push outside building bounds if landmark is centered inside a building
  for (const b of world.buildings) {
    if (b.isCanopy) continue;
    if (x >= b.x - 4 && x <= b.x + b.width + 4 && y >= b.y - 4 && y <= b.y + b.height + 4) {
      const side = b.entranceSide;
      if (side === 'north') { x = b.x + b.width / 2; y = b.y - 28; }
      else if (side === 'south') { x = b.x + b.width / 2; y = b.y + b.height + 28; }
      else if (side === 'west') { x = b.x - 28; y = b.y + b.height / 2; }
      else if (side === 'east') { x = b.x + b.width + 28; y = b.y + b.height / 2; }
      else {
        const dTop = Math.abs(y - b.y);
        const dBot = Math.abs(b.y + b.height - y);
        const dLeft = Math.abs(x - b.x);
        const dRight = Math.abs(b.x + b.width - x);
        const minD = Math.min(dTop, dBot, dLeft, dRight);
        if (minD === dTop) y = b.y - 28;
        else if (minD === dBot) y = b.y + b.height + 28;
        else if (minD === dLeft) x = b.x - 28;
        else x = b.x + b.width + 28;
      }
      break;
    }
  }

  // Snap to nearest non-restricted road shoulder within 320px so car pickup works smoothly
  let bestDist = 320;
  let bestPt: { x: number; y: number } | null = null;
  for (const r of world.roads) {
    if (r.aiRestricted) continue;
    const dx = r.x2 - r.x1;
    const dy = r.y2 - r.y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1) continue;
    const t = Math.max(0.05, Math.min(0.95, ((x - r.x1) * dx + (y - r.y1) * dy) / lenSq));
    const px = r.x1 + dx * t;
    const py = r.y1 + dy * t;
    const dist = Math.hypot(x - px, y - py);
    if (dist < bestDist) {
      const len = Math.sqrt(lenSq);
      const nx = -dy / len;
      const ny = dx / len;
      const sideSign = (x - px) * nx + (y - py) * ny >= 0 ? 1 : -1;
      const offset = (r.width || 60) * 0.5 + 14;
      const candX = px + nx * offset * sideSign;
      const candY = py + ny * offset * sideSign;
      if (!isPointInsideBuilding(candX, candY, world, 4)) {
        bestDist = dist;
        bestPt = { x: Math.round(candX), y: Math.round(candY) };
      }
    }
  }

  return bestPt || { x: Math.round(x), y: Math.round(y) };
}

/** Collects real world pickup/dropoff points from loaded map landmarks, buildings, and adjacent roadsides. */
export function collectWorldTaxiLocations(world?: GameWorld | null): TaxiLocationPoint[] {
  if (!world) return [];
  const marks = collectLandmarks(world, hasFlatbodyStatics(world));
  const out: TaxiLocationPoint[] = [];

  for (const m of marks) {
    if (
      !TAXI_ALLOWED_GROUPS.has(m.group) &&
      !(m.group === 'spawns' && /(район|вокзал|парк|двор|центр|посёлок|улиц|площадь)/i.test(m.nameRu))
    ) {
      continue;
    }
    if (m.iconKey === 'power' || m.iconKey === 'water' || m.iconKey === 'mountain') continue;
    const pt = resolveRoadsideAccessPoint(m.x, m.y, world);
    if (out.some((p) => Math.hypot(p.x - pt.x, p.y - pt.y) < 110)) continue;
    out.push({
      id: `taxi_${m.id}`,
      name: m.nameRu,
      x: pt.x,
      y: pt.y,
      description: m.description || m.nameRu
    });
  }

  for (const b of world.buildings) {
    const label = b.nameRu || b.name;
    if (!label && !TAXI_RESIDENTIAL_BUILDING_TYPES.has(b.type)) continue;
    const cx = b.x + b.width * 0.5;
    const cy = b.y + b.height * 0.5;
    const pt = resolveRoadsideAccessPoint(cx, cy, world);
    if (out.some((p) => Math.hypot(p.x - pt.x, p.y - pt.y) < 200)) continue;
    out.push({
      id: `taxi_bld_${b.id}`,
      name: label || 'Жилой дом',
      x: pt.x,
      y: pt.y,
      description: label || 'Подъезд жилого дома'
    });
  }

  return out;
}

const PASSENGER_NAMES_MALE = [
  'Алексей Смирнов',
  'Дмитрий Ковалев',
  'Сергей Иванов',
  'Михаил Морозов',
  'Артем Васильев',
  'Иван Соколов',
  'Максим Попов',
  'Николай Федоров',
  'Виктор Белов',
  'Роман Кузьмин'
];

const PASSENGER_NAMES_FEMALE = [
  'Елена Кузнецова',
  'Анна Новикова',
  'Ольга Павлова',
  'Татьяна Волкова',
  'Мария Соколова',
  'Екатерина Семенова',
  'Наталья Козлова',
  'Алина Мельникова',
  'Дарья Зайцева',
  'Ирина Полякова'
];

const STORAGE_KEY_TAXI_PROFILE = 'taxi_fleet_driver_profile_v1';

export class TaxiFleetSystem {
  private static instance: TaxiFleetSystem | null = null;

  public profile: TaxiDriverProfile = {
    isEmployed: true,
    isShiftActive: false,
    shiftStartTime: null,
    rating: 5.0,
    totalRidesCompleted: 0,
    totalIncome: 0,
    reviews: []
  };

  public pendingOffer: TaxiOrderOffer | null = null;
  public activeOrder: TaxiActiveOrder | null = null;
  public orderTimer: number = 14;
  private isProcessingCollision: boolean = false;

  private constructor() {
    this.loadFromStorage();
  }

  public static getInstance(): TaxiFleetSystem {
    if (!TaxiFleetSystem.instance) {
      TaxiFleetSystem.instance = new TaxiFleetSystem();
    }
    return TaxiFleetSystem.instance;
  }

  private sanitizeReviews(raw: unknown): { reviews: TaxiReview[]; strippedLegacy: boolean } {
    if (!Array.isArray(raw)) return { reviews: [], strippedLegacy: false };
    let strippedLegacy = false;
    const cleaned = raw.filter((r): r is TaxiReview => {
      if (!r || typeof r !== 'object') return false;
      const id = String((r as any).id || '');
      if (id.startsWith('rev_init_')) {
        strippedLegacy = true;
        return false;
      }
      return true;
    });
    return { reviews: cleaned, strippedLegacy };
  }

  private loadFromStorage() {
    try {
      const data = localStorage.getItem(STORAGE_KEY_TAXI_PROFILE);
      if (data) {
        const parsed = JSON.parse(data);
        const { reviews, strippedLegacy } = this.sanitizeReviews(parsed.reviews);
        const next: TaxiDriverProfile = {
          ...this.profile,
          ...parsed,
          isShiftActive: false,
          shiftStartTime: null,
          reviews
        };
        if (strippedLegacy) {
          const sumIncome = reviews.reduce((acc, r) => acc + (r.farePaid || 0) + (r.tipPaid || 0), 0);
          const sumRatings = reviews.reduce((acc, r) => acc + (r.rating || 5), 0);
          next.totalRidesCompleted = reviews.length;
          next.totalIncome = sumIncome;
          next.rating = reviews.length > 0 ? Number((sumRatings / reviews.length).toFixed(2)) : 5.0;
        }
        this.profile = next;
        if (strippedLegacy) this.saveToStorage();
      }
    } catch (e) {
      console.warn('Failed to load taxi profile from localStorage', e);
    }
  }

  public saveToStorage() {
    try {
      localStorage.setItem(STORAGE_KEY_TAXI_PROFILE, JSON.stringify(this.profile));
    } catch (e) {
      console.warn('Failed to save taxi profile', e);
    }
  }

  private createDefaultProfile(): TaxiDriverProfile {
    return {
      isEmployed: true,
      isShiftActive: false,
      shiftStartTime: null,
      rating: 5.0,
      totalRidesCompleted: 0,
      totalIncome: 0,
      reviews: []
    };
  }

  public exportState(): TaxiDriverProfile {
    return JSON.parse(JSON.stringify({
      ...this.profile,
      isShiftActive: false,
      shiftStartTime: null
    }));
  }

  public resetState(): void {
    this.profile = this.createDefaultProfile();
    this.pendingOffer = null;
    this.activeOrder = null;
    this.orderTimer = 14;
    this.isProcessingCollision = false;
    this.saveToStorage();
  }

  public importState(saved?: Partial<TaxiDriverProfile> | null): void {
    this.pendingOffer = null;
    this.activeOrder = null;
    this.orderTimer = 14;
    this.isProcessingCollision = false;
    if (!saved || typeof saved !== 'object') {
      this.profile = this.createDefaultProfile();
    } else {
      const base = this.createDefaultProfile();
      const { reviews, strippedLegacy } = this.sanitizeReviews(saved.reviews);
      this.profile = {
        ...base,
        ...JSON.parse(JSON.stringify(saved)),
        isShiftActive: false,
        shiftStartTime: null,
        reviews
      };
      if (strippedLegacy) {
        const sumIncome = reviews.reduce((acc, r) => acc + (r.farePaid || 0) + (r.tipPaid || 0), 0);
        const sumRatings = reviews.reduce((acc, r) => acc + (r.rating || 5), 0);
        this.profile.totalRidesCompleted = reviews.length;
        this.profile.totalIncome = sumIncome;
        this.profile.rating = reviews.length > 0 ? Number((sumRatings / reviews.length).toFixed(2)) : 5.0;
      }
    }
    this.saveToStorage();
  }

  public setEmployed(employed: boolean) {
    this.profile.isEmployed = employed;
    if (!employed && this.profile.isShiftActive) {
      this.endShift();
    }
    this.saveToStorage();
  }

  public startShift(car?: Vehicle | null): { success: boolean; reason?: string } {
    if (!this.profile.isEmployed) {
      return { success: false, reason: 'Лицензия таксопарка не активна' };
    }
    if (!car) {
      return { success: false, reason: 'Сядьте за руль автомобиля для выхода на линию' };
    }
    const invalidTypes = ['bus', 'truck_semi', 'truck_flatbed', 'truck_zil_dump', 'truck_water', 'gazelle_old', 'gazelle_business', 'tractor_mtz80', 'tractor_mtz82', 'tractor_mtz80_old'];
    if (invalidTypes.some((t) => car.type.startsWith(t)) || car.isTrailer) {
      return { success: false, reason: 'Грузовой транспорт, автобусы и спецтехника не допускаются к заказам такси' };
    }

    this.profile.isShiftActive = true;
    this.profile.shiftStartTime = Date.now();
    this.orderTimer = 6 + Math.random() * 10;
    this.saveToStorage();
    return { success: true };
  }

  public endShift(
    world?: GameWorld | null,
    onGpsDestinationUpdate?: (dest: { x: number; y: number; name?: string } | null) => void
  ): void {
    this.profile.isShiftActive = false;
    this.profile.shiftStartTime = null;
    this.pendingOffer = null;
    if (this.activeOrder && this.activeOrder.stage === 'driving_to_pickup') {
      this.cancelOrder('Смена завершена водителем', world, onGpsDestinationUpdate);
    }
    this.saveToStorage();
  }

  // Generates a new order offer based on real map landmarks/buildings and road distance
  public generateOrderOffer(playerPos: Vector2D, world?: GameWorld): TaxiOrderOffer | null {
    const locations = collectWorldTaxiLocations(world);
    if (locations.length < 2) return null;

    const sortedPickups = [...locations].sort((a, b) => {
      const distA = Math.hypot(a.x - playerPos.x, a.y - playerPos.y);
      const distB = Math.hypot(b.x - playerPos.x, b.y - playerPos.y);
      return distA - distB;
    });

    const preferred = sortedPickups.filter((l) => Math.hypot(l.x - playerPos.x, l.y - playerPos.y) >= 160);
    const pool = preferred.length > 0 ? preferred : sortedPickups;
    const candidatePickups = pool.slice(0, Math.min(5, pool.length));
    const pickup = candidatePickups[Math.floor(Math.random() * candidatePickups.length)];

    const farDrops = locations.filter((l) => l.id !== pickup.id && Math.hypot(l.x - pickup.x, l.y - pickup.y) >= 420);
    const otherLocations = farDrops.length > 0 ? farDrops : locations.filter((l) => l.id !== pickup.id);
    if (otherLocations.length === 0) return null;
    const dropoff = otherLocations[Math.floor(Math.random() * otherLocations.length)];

    let estimatedDistance = Math.round(Math.hypot(dropoff.x - pickup.x, dropoff.y - pickup.y) * 1.35);
    if (world && world.roads && world.roads.length > 0) {
      try {
        const route = calculateGpsRoute(world, pickup, dropoff, true);
        if (route && route.length > 1) {
          let totalDist = 0;
          for (let i = 0; i < route.length - 1; i++) {
            totalDist += getDistance(route[i], route[i + 1]);
          }
          if (totalDist > 100) {
            estimatedDistance = Math.round(totalDist);
          }
        }
      } catch (e) {
        // Fallback to Euclidean
      }
    }

    const isFemale = Math.random() > 0.5;
    const namePool = isFemale ? PASSENGER_NAMES_FEMALE : PASSENGER_NAMES_MALE;
    const passengerName = namePool[Math.floor(Math.random() * namePool.length)];

    // Выше расстояние считалось в пикселях мира; для тарифа и экрана нужны метры.
    estimatedDistance = Math.round(pxToMeters(estimatedDistance, world));

    const baseFare = TAXI_TARIFF.baseFare;
    const ratePerKm = TAXI_TARIFF.ratePerKm;
    const kmDistance = Math.max(0.6, estimatedDistance / 1000);
    const estimatedFare = Math.round((baseFare + kmDistance * ratePerKm) / 10) * 10;

    const offer: TaxiOrderOffer = {
      id: `order_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      passengerName,
      passengerGender: isFemale ? 'female' : 'male',
      pickup,
      dropoff,
      estimatedDistanceMeters: estimatedDistance,
      baseFare,
      ratePerKm,
      estimatedFare,
      expiresAt: Date.now() + 45000 // 45 seconds to accept
    };

    this.pendingOffer = offer;
    return offer;
  }

  // Accept incoming offer and spawn passenger
  public acceptOrder(world: GameWorld, playerPos: Vector2D): TaxiActiveOrder | null {
    if (!this.pendingOffer) return null;
    const offer = this.pendingOffer;
    this.pendingOffer = null;

    // Spawn weather-dressed passenger NPC in world at pickup point
    const pedId = `ped_taxi_${offer.id}`;
    const taxiTempC = getOutsideTemperature(world, world.timeHour ?? 12);
    const taxiApp = generateWeatherAppropriateAppearance({
      tempC: taxiTempC,
      weather: world.weather || 'clear',
      timeHour: world.timeHour ?? 12,
      gender: offer.passengerGender,
      ageGroup: 'adult',
    });
    const newPed: Pedestrian = {
      id: pedId,
      x: offer.pickup.x + (Math.random() * 20 - 10),
      y: offer.pickup.y + (Math.random() * 20 - 10),
      vx: 0,
      vy: 0,
      angle: Math.random() * Math.PI * 2,
      speed: 0,
      targetSpeed: 0,
      ...taxiApp,
      walkCycle: 0,
      handheldProp: Math.random() > 0.4 ? 'phone' : 'bag',
      targetPathId: null,
      targetWaypointIndex: 0,
      routeWaypoints: [],
      isCrossingRoad: false,
      waitingAtCurb: true,
      crosswalkWaitTimer: 0,
      crosswalkCooldownTimer: 0,
      state: 'waiting_taxi',
      panicTimer: 0,
      behaviorTimer: 0,
      alertBubbleText: 'Такси',
      alertBubbleTimer: 10
    };
    (newPed as any).isTaxiPassenger = true;

    // Add to world pedestrians
    world.pedestrians.push(newPed);

    const activeOrder: TaxiActiveOrder = {
      ...offer,
      stage: 'driving_to_pickup',
      passengerPedId: pedId,
      acceptedAt: Date.now(),
      arrivedPickupTime: null,
      freeWaitingSeconds: TAXI_TARIFF.freeWaitSeconds,
      waitingSeconds: 0,
      paidWaitingFare: 0,
      boardingTimer: 0,
      tripStartTime: null,
      distanceDrivenMeters: 0,
      lastVehicleX: playerPos.x,
      lastVehicleY: playerPos.y,
      comfortScore: 100,
      lastComfortWarnTime: 0,
      passengerSpeech: null,
      speechTimer: 0,
      finalFare: offer.estimatedFare,
      tipAmount: 0,
      isPaid: false
    };

    this.activeOrder = activeOrder;
    (world as any).taxiActiveOrder = activeOrder;
    return activeOrder;
  }

  public declineOrder(): void {
    this.pendingOffer = null;
    this.orderTimer = 15 + Math.random() * 25;
  }

  public cancelOrder(
    _reason: string,
    world?: GameWorld | null,
    onGpsDestinationUpdate?: (dest: { x: number; y: number; name?: string } | null) => void
  ): void {
    if (!this.activeOrder) return;
    const pedId = this.activeOrder.passengerPedId;
    this.activeOrder.stage = 'cancelled';
    this.activeOrder = null;
    this.orderTimer = 25 + Math.random() * 20;
    if (world) {
      const idx = world.pedestrians.findIndex((p) => p.id === pedId);
      if (idx !== -1) world.pedestrians.splice(idx, 1);
      for (const v of world.vehicles) {
        if ((v as any).hasTaxiPassenger) {
          (v as any).hasTaxiPassenger = false;
          (v as any).passengers = 0;
        }
      }
      (world as any).taxiActiveOrder = null;
    }
    if (onGpsDestinationUpdate) onGpsDestinationUpdate(null);
  }

  // Core simulation step called from main loop
  public update(
    dt: number,
    world: GameWorld,
    player: Player,
    onGpsDestinationUpdate: (dest: { x: number; y: number; name?: string } | null) => void,
    onNotification: (text: string, type?: 'info' | 'warning' | 'pickup') => void
  ) {
    if (!this.profile.isShiftActive) return;

    // 1. Dispatcher new order timer
    if (!this.activeOrder && !this.pendingOffer) {
      this.orderTimer -= dt;
      if (this.orderTimer <= 0) {
        const offer = this.generateOrderOffer({ x: player.x, y: player.y }, world);
        if (offer) {
          sound.playNotificationPing();
          onNotification(`Таксопарк: Новый заказ от ${offer.passengerName} — подача ${offer.pickup.name} (~${offer.estimatedFare} ₽).`, 'info');
        }
      }
    }

    // 2. Pending offer expiration check
    if (this.pendingOffer) {
      if (Date.now() > this.pendingOffer.expiresAt) {
        this.pendingOffer = null;
        this.orderTimer = 20 + Math.random() * 25;
      }
    }

    // 3. Active order simulation
    if (!this.activeOrder) return;
    const order = this.activeOrder;

    // Decay dialogue timer
    if (order.speechTimer > 0) {
      order.speechTimer -= dt;
      if (order.speechTimer <= 0) {
        order.passengerSpeech = null;
      }
    }

    const currentVeh = player.isInVehicle && player.currentVehicleId
      ? world.vehicles.find(v => v.id === player.currentVehicleId)
      : null;

    // --- STAGE: DRIVING TO PICKUP ---
    if (order.stage === 'driving_to_pickup') {
      const distToPickup = Math.hypot(player.x - order.pickup.x, player.y - order.pickup.y);

      // Check if player has arrived near pickup spot (< 100 px and stopped/slowed down)
      const currentSpeed = currentVeh ? Math.abs(currentVeh.speed) : Math.hypot(player.vx, player.vy);
      if (distToPickup < 100 && currentSpeed < 25) {
        order.stage = 'waiting_for_passenger';
        order.arrivedPickupTime = Date.now();
        order.passengerSpeech = 'Здравствуйте, я на месте, сейчас подойду.';
        order.speechTimer = 5;
        sound.playAlert();
        onNotification('Вы на месте подачи. Ожидайте посадки пассажира.', 'info');
      }
    }

    // --- STAGE: WAITING FOR PASSENGER ---
    else if (order.stage === 'waiting_for_passenger') {
      order.waitingSeconds += dt;

      if (order.waitingSeconds > order.freeWaitingSeconds) {
        const paidSeconds = order.waitingSeconds - order.freeWaitingSeconds;
        order.paidWaitingFare = Math.floor(paidSeconds * (TAXI_TARIFF.waitRatePerMin / 60));
      }

      // Find passenger pedestrian in world
      const ped = world.pedestrians.find(p => p.id === order.passengerPedId);
      if (ped && currentVeh) {
        // Compute passenger side door location (right side of vehicle)
        const doorAngle = currentVeh.angle + Math.PI / 2;
        const doorX = currentVeh.x + Math.cos(doorAngle) * (currentVeh.width / 2 + 16);
        const doorY = currentVeh.y + Math.sin(doorAngle) * (currentVeh.width / 2 + 16);

        const distToDoor = Math.hypot(ped.x - doorX, ped.y - doorY);
        const isCarStopped = Math.abs(currentVeh.speed) < 15;

        if (isCarStopped) {
          // Passenger walks toward car door
          const walkAngle = Math.atan2(doorY - ped.y, doorX - ped.x);
          ped.angle = walkAngle;
          ped.speed = 35;
          ped.vx = Math.cos(walkAngle) * 35;
          ped.vy = Math.sin(walkAngle) * 35;
          ped.x += ped.vx * dt;
          ped.y += ped.vy * dt;
          ped.walkCycle = (ped.walkCycle + dt * 6) % (Math.PI * 2);

          if (distToDoor < 22) {
            // Passenger opens door and boards vehicle!
            order.stage = 'passenger_boarding';
            order.boardingTimer = 1.2;
            ped.speed = 0;
            ped.vx = 0;
            ped.vy = 0;
            sound.playCarDoor();
          }
        }
      }
    }

    // --- STAGE: PASSENGER BOARDING ---
    else if (order.stage === 'passenger_boarding') {
      order.boardingTimer -= dt;
      if (order.boardingTimer <= 0) {
        order.stage = 'in_transit';
        order.tripStartTime = Date.now();
        order.lastVehicleX = player.x;
        order.lastVehicleY = player.y;

        // Hide pedestrian from outside world / seat in car
        const pedIndex = world.pedestrians.findIndex(p => p.id === order.passengerPedId);
        if (pedIndex !== -1) {
          world.pedestrians.splice(pedIndex, 1);
        }

        if (currentVeh) {
          (currentVeh as any).passengers = 1;
          (currentVeh as any).hasTaxiPassenger = true;
          (currentVeh as any).taxiPassengerName = order.passengerName;
        }

        // Auto-switch navigation to dropoff destination!
        onGpsDestinationUpdate({
          x: order.dropoff.x,
          y: order.dropoff.y,
          name: `Заказ: ${order.dropoff.name}`
        });

        order.passengerSpeech = `Поехали на ${order.dropoff.name}, пожалуйста.`;
        order.speechTimer = 6;
        sound.playAlert();
        onNotification(`Пассажир сел в машину. Следуйте по навигатору: ${order.dropoff.name}`, 'pickup');
      }
    }

    // --- STAGE: IN TRANSIT TO DROPOFF ---
    else if (order.stage === 'in_transit') {
      // Accumulate physical driving distance
      const frameDist = Math.hypot(player.x - order.lastVehicleX, player.y - order.lastVehicleY);
      // Filter out teleports or respawns
      if (frameDist > 0.05 && frameDist < 80) {
        order.distanceDrivenMeters += pxToMeters(frameDist, world);
      }
      order.lastVehicleX = player.x;
      order.lastVehicleY = player.y;

      // Realism & Comfort monitoring
      if (currentVeh) {
        const speedKmh = Math.abs(currentVeh.speed) * PX_S_TO_SPEED_KMH;

        // High-speed reckless drift check
        if (currentVeh.isDrifting && speedKmh > 40) {
          order.comfortScore = Math.max(10, order.comfortScore - dt * 4);
          if (Date.now() - order.lastComfortWarnTime > 6000) {
            order.lastComfortWarnTime = Date.now();
            order.passengerSpeech = 'Пожалуйста, не заносите машину так резко.';
            order.speechTimer = 4;
            sound.playAlert();
          }
        }

        // Severe damage collision detection
        const dmg = currentVeh.damage;
        if (dmg && (dmg.frontCrumple > 3 || dmg.leftDent > 3 || dmg.rightDent > 3)) {
          if (!this.isProcessingCollision) {
            this.isProcessingCollision = true;
            order.comfortScore = Math.max(10, order.comfortScore - 20);
            order.passengerSpeech = 'Осторожнее, чуть не попали в аварию.';
            order.speechTimer = 5;
            sound.playCollision(0.8);
          }
        } else {
          this.isProcessingCollision = false;
        }

        // Excessive speed in city
        if (speedKmh > 110 && Date.now() - order.lastComfortWarnTime > 8000) {
          order.lastComfortWarnTime = Date.now();
          order.comfortScore = Math.max(20, order.comfortScore - 8);
          order.passengerSpeech = 'Сбавьте скорость, слишком быстро едем.';
          order.speechTimer = 4;
        }

        // Check arrival at dropoff
        const distToDropoff = Math.hypot(player.x - order.dropoff.x, player.y - order.dropoff.y);
        const isStopped = Math.abs(currentVeh.speed) < 8;

        if (distToDropoff < 85 && isStopped) {
          this.completeRide(world, player, currentVeh, onGpsDestinationUpdate, onNotification);
        }
      }
    }
  }

  // Ride completion: cash in hand, door sounds, review generation
  public completeRide(
    world: GameWorld,
    player: Player,
    currentVeh: Vehicle | null,
    onGpsDestinationUpdate: (dest: { x: number; y: number; name?: string } | null) => void,
    onNotification: (text: string, type?: 'info' | 'warning' | 'pickup') => void
  ) {
    if (!this.activeOrder) return;
    const order = this.activeOrder;
    order.stage = 'completed';

    const actualKm = Math.max(0.5, order.distanceDrivenMeters / 1000);
    const distanceFare = Math.round(actualKm * order.ratePerKm);
    const totalFare = Math.round((order.baseFare + distanceFare + order.paidWaitingFare) / 10) * 10;

    let tip = 0;
    if (order.comfortScore >= 90) {
      tip = 100;
    } else if (order.comfortScore >= 75) {
      tip = 50;
    }

    const totalCashPaid = totalFare + tip;
    order.finalFare = totalFare;
    order.tipAmount = tip;
    order.isPaid = true;

    depositChangeToPlayer(player, totalCashPaid);

    sound.playCarDoor();
    sound.playBuySell();
    sound.playPaperRustle();

    let stars = 5;
    let comment = 'Отличная поездка, быстро и спокойно.';
    const tags: string[] = [];

    if (order.comfortScore >= 85) {
      stars = 5;
      tags.push('Плавная езда', 'Комфорт', 'Чистый салон');
      const positiveComments = [
        'Очень приятная поездка, водитель ехал аккуратно и спокойно.',
        'Доехали быстро и без нервов, рекомендую.',
        'Отличный водитель, не лихачит и соблюдает правила.'
      ];
      comment = positiveComments[Math.floor(Math.random() * positiveComments.length)];
    } else if (order.comfortScore >= 60) {
      stars = 4;
      tags.push('Хорошая скорость', 'Небольшая тряска');
      comment = 'В целом нормально, но на поворотах пару раз занесло.';
    } else if (order.comfortScore >= 40) {
      stars = 3;
      tags.push('Резкое торможение');
      comment = 'Водитель сильно торопился, пару раз резко тормозил.';
    } else {
      stars = 2;
      tags.push('Опасное вождение', 'Агрессивная езда');
      comment = 'Очень грубая и опасная езда, чуть не попали в ДТП.';
    }

    const cal = world.calendar || createInitialCalendarState(2026, 10, 8, typeof world.timeHour === 'number' ? world.timeHour : 12);
    const reviewDate = `${formatGameDate(cal, 'short')}, ${formatGameTime(cal.timeHour)}`;

    const newReview: TaxiReview = {
      id: `rev_${Date.now()}`,
      author: order.passengerName,
      gender: order.passengerGender,
      rating: stars,
      date: reviewDate,
      comment,
      farePaid: totalFare,
      tipPaid: tip,
      tags
    };

    this.profile.reviews.unshift(newReview);
    this.profile.totalRidesCompleted += 1;
    this.profile.totalIncome += totalCashPaid;

    const sumRatings = this.profile.reviews.reduce((acc, r) => acc + r.rating, 0);
    this.profile.rating = Number((sumRatings / this.profile.reviews.length).toFixed(2));
    this.saveToStorage();

    if (currentVeh) {
      (currentVeh as any).passengers = 0;
      (currentVeh as any).hasTaxiPassenger = false;

      const doorAngle = currentVeh.angle + Math.PI / 2;
      const spawnX = currentVeh.x + Math.cos(doorAngle) * (currentVeh.width / 2 + 18);
      const spawnY = currentVeh.y + Math.sin(doorAngle) * (currentVeh.width / 2 + 18);

      const exitTempC = getOutsideTemperature(world, world.timeHour ?? 12);
      const exitApp = generateWeatherAppropriateAppearance({
        tempC: exitTempC,
        weather: world.weather || 'clear',
        timeHour: world.timeHour ?? 12,
        gender: order.passengerGender,
        ageGroup: 'adult',
      });
      const walkingPed: Pedestrian = {
        id: `ped_exited_${Date.now()}`,
        x: spawnX,
        y: spawnY,
        vx: Math.cos(doorAngle) * 30,
        vy: Math.sin(doorAngle) * 30,
        angle: doorAngle,
        speed: 30,
        targetSpeed: 30,
        ...exitApp,
        walkCycle: 0,
        targetPathId: null,
        targetWaypointIndex: 0,
        routeWaypoints: [],
        isCrossingRoad: false,
        waitingAtCurb: false,
        crosswalkWaitTimer: 0,
        crosswalkCooldownTimer: 0,
        state: 'walking',
        panicTimer: 0,
        behaviorTimer: 0,
        alertBubbleText: 'Спасибо',
        alertBubbleTimer: 5
      };
      world.pedestrians.push(walkingPed);
    }

    onGpsDestinationUpdate(null);

    onNotification(
      `Поездка завершена. Получено наличными: ${totalCashPaid} ₽ (тариф: ${totalFare} ₽${tip > 0 ? `, чаевые: ${tip} ₽` : ''}). Оценка: ${stars}.`,
      'pickup'
    );

    // Reset active order and set timer for next order
    this.activeOrder = null;
    (world as any).taxiActiveOrder = null;
    this.orderTimer = 20 + Math.random() * 30; // Next order in 20-50 seconds
  }
}
