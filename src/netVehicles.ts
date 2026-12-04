// Shared (browser host/guest + dedicated server) handling of vehicles that players have used.
// Such vehicles leave the AI traffic stream and are synchronized by the authority via `vehicle_states`.
import { CarType, Vehicle, VehicleDamage } from './types';
import { CAR_CONFIGS, createDefaultEngineState, createDefaultFuelSystem, ensureVehicleDamage } from './vehicleHelpers';
import { applyPowertrain } from './powertrainVariants';

export interface NetParkedVehicle {
  id: string;
  type: CarType;
  color: string;
  roofColor: string;
  x: number;
  y: number;
  angle: number;
  isParked: boolean;
  isTrailer?: boolean;
  trailerId?: string | null;
  towedById?: string | null;
  damage?: VehicleDamage;
}

const MAX_PARKED_PER_PACKET = 64;

export function markPlayerTouched(v: Vehicle): void {
  const a = v as any;
  a.isPlayerTouched = true;
  delete a.isSyncedTraffic;
  delete a._netSync;
}

export function createNetVehicle(s: {
  id: string; type: CarType; color: string; roofColor?: string; x: number; y: number; angle: number;
  isTrailer?: boolean; damage?: VehicleDamage;
}): Vehicle {
  const cfg = CAR_CONFIGS[s.type] || CAR_CONFIGS.sedan;
  const veh = {
    id: s.id, type: s.type, x: s.x, y: s.y, vx: 0, vy: 0, angle: s.angle,
    steerAngle: 0, targetSteerAngle: 0, speed: 0, lateralVelocity: 0, angularVelocity: 0,
    isDrifting: false, driftFactor: 0,
    mass: cfg.mass, width: cfg.width, length: cfg.length, wheelBase: cfg.wheelBase,
    color: s.color, roofColor: s.roofColor || s.color,
    headlightsOn: false, headlightMode: 'off', brakeLightsOn: false, isReversing: false,
    turnSignal: 'none', turnSignalTimer: 0, requiredFuel: 'ai92',
    engineState: createDefaultEngineState(s.type), fuelSystem: createDefaultFuelSystem(s.type),
    damage: ensureVehicleDamage({ damage: s.damage, length: cfg.length, width: cfg.width }),
    isPlayerControlled: false, isParked: true, isTrailer: s.isTrailer, targetSpeed: 0,
    currentLaneId: null, targetWaypointIndex: 0, routeWaypoints: [], aiState: 'driving',
    inIntersection: false, plannedTurn: 'straight', stuckTimer: 0, honkTimer: 0,
    isHonking: false, hornEffectTimer: 0,
  } as unknown as Vehicle;
  if (!s.isTrailer) applyPowertrain(veh);
  return veh;
}

function damageSignature(d: VehicleDamage | undefined): string {
  if (!d) return '';
  return [d.frontCrumple, d.rearCrumple, d.leftDent, d.rightDent, d.scratches?.length || 0,
    d.windshieldCracked, d.engineFire, d.isFullyBurnt].join('|');
}

/** Authority side: player-used vehicles that currently have no driver. */
export function collectParkedStates(
  vehicles: Vehicle[],
  sentDamage: Map<string, string>,
  forceDamage: boolean
): NetParkedVehicle[] {
  const out: NetParkedVehicle[] = [];
  for (const v of vehicles) {
    const a = v as any;
    if (!a.isPlayerTouched || v.isPlayerControlled || a.isRemoteControlled) continue;
    const sig = damageSignature(v.damage);
    const sendDamage = forceDamage || sentDamage.get(v.id) !== sig;
    if (sendDamage) sentDamage.set(v.id, sig);
    out.push({
      id: v.id, type: v.type, color: v.color, roofColor: v.roofColor,
      x: Math.round(v.x * 10) / 10, y: Math.round(v.y * 10) / 10,
      angle: Math.round(v.angle * 1000) / 1000,
      isParked: Boolean(v.isParked), isTrailer: v.isTrailer,
      trailerId: v.trailerId ?? null, towedById: v.towedById ?? null,
      damage: sendDamage ? v.damage : undefined,
    });
  }
  // Rotate through large sets so that no vehicle is starved
  if (out.length <= MAX_PARKED_PER_PACKET) return out;
  const start = Math.floor(Math.random() * out.length);
  const picked = out.slice(start).concat(out.slice(0, start));
  for (const skipped of picked.slice(MAX_PARKED_PER_PACKET)) sentDamage.delete(skipped.id);
  return picked.slice(0, MAX_PARKED_PER_PACKET);
}

/** Guest side: apply the authority's positions of driverless player-used vehicles. */
export function applyParkedStates(vehicles: Vehicle[], states: NetParkedVehicle[], skipIds: Set<string>): void {
  const byId = new Map(vehicles.map((v) => [v.id, v]));
  for (const s of states) {
    if (skipIds.has(s.id)) continue;
    let v = byId.get(s.id);
    if (!v) {
      v = createNetVehicle(s);
      vehicles.push(v);
      byId.set(v.id, v);
    }
    if (v.isPlayerControlled || (v as any).isRemoteControlled) continue;
    markPlayerTouched(v);
    v.x = s.x;
    v.y = s.y;
    v.angle = s.angle;
    v.vx = 0;
    v.vy = 0;
    v.speed = 0;
    v.isParked = s.isParked;
    v.trailerId = s.trailerId ?? undefined;
    v.towedById = s.towedById ?? undefined;
    if (s.damage) v.damage = ensureVehicleDamage({ damage: s.damage, length: v.length, width: v.width });
  }
}
