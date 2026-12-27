/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import { GameWorld, GuardrailSegment, Vehicle, Player, Particle } from './types';
import { applyVehicleDamageAndDeformation, getVehicleSubPrevPos, recordVehicleStaticContact } from './physics';
import { registerSoftBodyImpactContext } from './softbodyDamage';
import { isVehicleDisabledOrCrashed } from './aiTraffic';
import { sound } from './audio';
import { normalAndTangential } from './damageModel';
import { closestPointOnRail, getRailPoint, getRailRuns, getRailShape, MAX_DENT_PX, railOverlapsRect } from './guardrailGeometry';

/** px/s: удар слышно от 2 м/с сближения, искры скольжения от 3 м/с. */
const IMPACT_SOUND_SPEED = 20;
const SPARK_SLIDE_SPEED = 30;
/** Сближение медленнее этого (px/s, 10 px = 1 м) не мнёт рейку. */
const DENT_MIN_SPEED = 8;

interface RailContact {
  nx: number;
  ny: number;
  depth: number;
  x: number;
  y: number;
  tx: number;
  ty: number;
  s: number;
  end: 'start' | 'end' | null;
}

export interface GuardrailCollisionOptions {
  positionOnly?: boolean;
  allowDamage?: boolean;
  vehicles?: Vehicle[];
  skipPlayer?: boolean;
  hitOnceSet?: Set<string>;
}

export class GuardrailPhysics {
  /**
   * Updates physical collisions for all vehicles and the player on foot against world guardrails.
   * Provides realistic soft plastic deflection, side-glancing redirection,
   * solid player barrier collisions, and progressive energy absorption by frontal crumple terminals.
   */
  public static updateVehicleGuardrailCollisions(
    world: GameWorld,
    player: Player,
    dt: number,
    options?: GuardrailCollisionOptions
  ): boolean {
    if (!world.guardrails || world.guardrails.length === 0) {
      return false;
    }

    let anyCollided = false;

    // 1. Player on Foot Solid Collision (Guarantees player cannot walk through guardrails outdoors)
    if (!options?.skipPlayer && !options?.positionOnly && player && !player.isInVehicle && !player.isInsideBuilding && !player.insideBusId && !player.insideCarId) {
      this.updatePlayerGuardrailCollisions(world, player);
    }

    // 2. Vehicles Solid Collision (Check moving, player-controlled, or solver-provided vehicles)
    const vehList = options?.vehicles ?? world.vehicles;
    if (vehList && vehList.length > 0) {
      for (const veh of vehList) {
        if (!options?.vehicles) {
          const vehSpeed = Math.abs(veh.speed);
          const isMoving = vehSpeed > 0.5 || Math.abs(veh.vx || 0) > 0.5 || Math.abs(veh.vy || 0) > 0.5 || Boolean(veh.pushedTimer && veh.pushedTimer > 0);
          if (!veh.isPlayerControlled && !isMoving) {
            continue;
          }
        }

        const vehRadius = Math.max(veh.width || 20, veh.length || 38) * 0.65;
        const prevPos = getVehicleSubPrevPos(veh);
        const minVehX = prevPos ? Math.min(veh.x, prevPos.x) : veh.x;
        const maxVehX = prevPos ? Math.max(veh.x, prevPos.x) : veh.x;
        const minVehY = prevPos ? Math.min(veh.y, prevPos.y) : veh.y;
        const maxVehY = prevPos ? Math.max(veh.y, prevPos.y) : veh.y;

        for (const rail of world.guardrails) {
          // Fast AABB bounding check expanded with pre-substep position
          const pad = vehRadius + 40;
          if (!railOverlapsRect(rail, minVehX - pad, minVehY - pad, maxVehX + pad, maxVehY + pad)) {
            continue;
          }

          if (this.resolveSingleVehicleRailCollision(veh, rail, world, player, dt, options)) {
            anyCollided = true;
          }
        }
      }
    }
    return anyCollided;
  }

  /**
   * Resolves physical solid collisions for the player on foot against guardrails.
   * Prevents walking or clipping through any guardrail or terminal end cap.
   */
  public static updatePlayerGuardrailCollisions(
    world: GameWorld,
    player: Player
  ): void {
    if (!world.guardrails || world.guardrails.length === 0 || !player || player.isInVehicle || player.isInsideBuilding || player.insideBusId || player.insideCarId) {
      return;
    }

    const playerRadius = 3.5; // Player physical collision footprint (10 px/m)

    for (const rail of world.guardrails) {
      const effectiveHalfWidth = (rail.width / 2) + playerRadius;
      const hit = closestPointOnRail(rail, player.x, player.y, effectiveHalfWidth);
      if (!hit) continue;

      // Push player out of guardrail structure
      player.x += hit.nx * (effectiveHalfWidth - hit.dist);
      player.y += hit.ny * (effectiveHalfWidth - hit.dist);

      // Cancel player velocity pushing into barrier
      const velDotN = (player.vx || 0) * hit.nx + (player.vy || 0) * hit.ny;
      if (velDotN < 0) {
        player.vx = (player.vx || 0) - hit.nx * velDotN;
        player.vy = (player.vy || 0) - hit.ny * velDotN;
      }
    }
  }

  /**
   * Контакт кузова (прямоугольник) с отбойником (ломаная толщиной rail.width).
   * Удар в свободный торец толкает вдоль отбойника, всё остальное - по нормали участка.
   */
  private static findContact(veh: Vehicle, rail: GuardrailSegment, dt: number): RailContact | null {
    const shape = getRailShape(rail);
    if (shape.length < 1) return null;

    const fx = Math.cos(veh.angle || 0);
    const fy = Math.sin(veh.angle || 0);
    const halfL = veh.length * 0.47;
    const halfW = veh.width * 0.5;
    const radius = rail.width / 2;

    const prevPos = getVehicleSubPrevPos(veh);
    const prevX = prevPos ? prevPos.x : veh.x - (veh.vx || 0) * dt;
    const prevY = prevPos ? prevPos.y : veh.y - (veh.vy || 0) * dt;

    // Пересекает ли отрезок a-b кузов, расширенный на толщину рейки
    const touchesBody = (ax: number, ay: number, bx: number, by: number): boolean => {
      const au = (ax - veh.x) * fx + (ay - veh.y) * fy;
      const av = -(ax - veh.x) * fy + (ay - veh.y) * fx;
      const du = (bx - veh.x) * fx + (by - veh.y) * fy - au;
      const dv = -(bx - veh.x) * fy + (by - veh.y) * fx - av;
      let lo = 0;
      let hi = 1;
      for (const [p, d, half] of [[au, du, halfL + radius], [av, dv, halfW + radius]]) {
        if (Math.abs(d) < 1e-9) {
          if (Math.abs(p) >= half) return false;
          continue;
        }
        const t0 = (-half - p) / d;
        const t1 = (half - p) / d;
        lo = Math.max(lo, Math.min(t0, t1));
        hi = Math.min(hi, Math.max(t0, t1));
      }
      return lo < hi;
    };

    // 1. Торцы. Ударогаситель нарисован за концом рейки, поэтому и твёрдый он там же.
    for (const atStart of [true, false]) {
      const end = getRailPoint(rail, atStart ? 0 : shape.length);
      const ox = atStart ? -end.tx : end.tx;
      const oy = atStart ? -end.ty : end.ty;
      const hasAttenuator = atStart ? rail.hasStartAttenuator : rail.hasEndAttenuator;
      const attenuator = hasAttenuator
        ? ((atStart ? rail.startAttenuatorLength : rail.endAttenuatorLength) || 32) *
          (1 - 0.65 * (atStart ? rail.startAttenuatorCompression : rail.endAttenuatorCompression))
        : 0;
      const tipX = end.x + ox * attenuator;
      const tipY = end.y + oy * attenuator;
      const extent = halfL * Math.abs(fx * ox + fy * oy) + halfW * Math.abs(fx * oy - fy * ox);
      // Заезд с торца: на прошлом шаге кузов целиком был за торцом
      if ((prevX - tipX) * ox + (prevY - tipY) * oy < extent + radius - 1) continue;
      if (!touchesBody(tipX, tipY, tipX - ox * 6, tipY - oy * 6)) continue;
      const depth = extent + radius - ((veh.x - tipX) * ox + (veh.y - tipY) * oy);
      if (depth <= 0) continue;
      return { nx: ox, ny: oy, depth, x: tipX, y: tipY, tx: end.tx, ty: end.ty, s: atStart ? 0 : shape.length, end: atStart ? 'start' : 'end' };
    }

    // 2. Бок: самый глубокий из участков, реально задетых кузовом
    const reach = Math.hypot(halfL, halfW) + radius + Math.hypot(veh.x - prevX, veh.y - prevY) + 1;
    let best: RailContact | null = null;
    for (const run of getRailRuns(rail, veh.x - reach, veh.y - reach, veh.x + reach, veh.y + reach)) {
      for (let i = 1; i < run.length; i++) {
        const a = run[i - 1];
        const b = run[i];
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        if (len < 0.01) continue;
        const tx = (b.x - a.x) / len;
        const ty = (b.y - a.y) / len;
        const curN = -(veh.x - a.x) * ty + (veh.y - a.y) * tx;
        const prevN = -(prevX - a.x) * ty + (prevY - a.y) * tx;
        const along = (veh.x - a.x) * tx + (veh.y - a.y) * ty;
        // Защита от проскока тонкой рейки насквозь за один шаг
        const crossed = prevN * curN < 0 && Math.abs(prevN) > 0.25 && along >= 0 && along <= len;
        if (!crossed && !touchesBody(a.x, a.y, b.x, b.y)) continue;
        const side = (Math.abs(prevN) > 0.25 ? prevN : curN) >= 0 ? 1 : -1;
        const extent = halfL * Math.abs(-fx * ty + fy * tx) + halfW * Math.abs(fy * ty + fx * tx);
        const depth = extent + radius - side * curN;
        if (depth <= 0 || (best && depth <= best.depth)) continue;
        const t = Math.max(0, Math.min(len, along));
        best = { nx: -ty * side, ny: tx * side, depth, x: a.x + tx * t, y: a.y + ty * t, tx, ty, s: a.s + (b.s - a.s) * (t / len), end: null };
      }
    }
    return best;
  }

  private static resolveSingleVehicleRailCollision(
    veh: Vehicle,
    rail: GuardrailSegment,
    world: GameWorld,
    player: Player,
    dt: number,
    options?: GuardrailCollisionOptions
  ): boolean {
    const contact = this.findContact(veh, rail, dt);
    if (!contact) return false;

    const { nx: pushNx, ny: pushNy, x: closestX, y: closestY, tx, ty } = contact;
    const rawSpeed = Math.hypot(veh.vx, veh.vy) || Math.abs(veh.speed);

    // Разложение скорости: нормальная (сближение с отбойником) — в урон/травму,
    // касательная — скольжение вдоль рейки (см. damageModel.ts)
    const approachParts = normalAndTangential(veh.vx, veh.vy, pushNx, pushNy);

    const velDotN = (veh.vx || 0) * pushNx + (veh.vy || 0) * pushNy;
    const velDotT = -(veh.vx || 0) * pushNy + (veh.vy || 0) * pushNx;

    // -----------------------------------------------------------------------
    // MANDATORY SOLID POSITION CORRECTION (Full overlap resolution, zero clipping)
    // -----------------------------------------------------------------------
    veh.x += pushNx * (contact.depth + 0.02);
    veh.y += pushNy * (contact.depth + 0.02);
    recordVehicleStaticContact(veh, pushNx, pushNy, closestX, closestY, 'отбойник', 12000);

    // Нормальная скорость гасится без отскока; трение кулоновское, то есть зависит от силы
    // прижатия, а не от числа подшагов физики.
    if (velDotN < 0) {
      const newVelDotN = -velDotN * 0.02;
      const friction = Math.min(Math.abs(velDotT), -velDotN * 0.3);
      const newVelDotT = velDotT - Math.sign(velDotT) * friction;
      veh.vx = pushNx * newVelDotN - pushNy * newVelDotT;
      veh.vy = pushNy * newVelDotN + pushNx * newVelDotT;
      // Знак speed определяется носом машины, а не направлением рейки
      veh.speed = veh.vx * Math.cos(veh.angle || 0) + veh.vy * Math.sin(veh.angle || 0);
    }

    const hitKey = `${veh.id}_${rail.id || `${rail.x1}_${rail.y1}`}`;
    if (options?.positionOnly || options?.allowDamage === false || (options?.hitOnceSet && options.hitOnceSet.has(hitKey))) {
      return true;
    }
    options?.hitOnceSet?.add(hitKey);

    const dtSec = Math.min(0.05, Math.max(0.001, dt || 0.016));
    const isStartTerminal = contact.end === 'start';
    const isEndTerminal = contact.end === 'end';

    // -----------------------------------------------------------------------
    // CASE 1: CRUMPLING METAL TERMINAL HEAD IMPACT (Мнущаяся часть отбойника)
    // -----------------------------------------------------------------------
    if ((isStartTerminal && rail.hasStartAttenuator) || (isEndTerminal && rail.hasEndAttenuator)) {
      const compRate = Math.min(0.06, (rawSpeed * dtSec) / 20);

      if (isStartTerminal) {
        rail.startAttenuatorCompression = Math.min(1.0, rail.startAttenuatorCompression + compRate);
      } else {
        rail.endAttenuatorCompression = Math.min(1.0, rail.endAttenuatorCompression + compRate);
      }

      // Progressive cushioned energy absorption (slows vehicle smoothly)
      const absorbFactor = Math.pow(0.72, dtSec * 60);
      veh.vx *= absorbFactor;
      veh.vy *= absorbFactor;
      veh.speed *= absorbFactor;

      if (!veh.activeCrumple) {
        veh.activeCrumple = {
          timer: 0.14,
          totalDuration: 0.14,
          normalX: pushNx,
          normalY: pushNy,
          initialSpeed: veh.speed,
          initialNormalSpeed: approachParts.normalApproach * 0.35,
          initialTangentialSpeed: approachParts.tangential,
          reboundSpeed: 0,
          contactX: closestX,
          contactY: closestY,
          isNarrowImpact: true,
          contactWidthPx: 12.0
        };
      }

      // Register obstacle context for soft-body occupant trauma evaluation
      registerSoftBodyImpactContext(veh, 'песчаный буфер отбойника');

      // Vehicle crumple & damage with HIGH trauma mitigation for occupants.
      // Масса 12000 — «объект жёстко стоит на грунте»: вся мягкость буфера
      // задаётся явным множителем скорости (×0.35), а не фиктивной массой.
      applyVehicleDamageAndDeformation(veh, closestX, closestY, approachParts.normalApproach * 0.35, Math.abs(approachParts.tangential), world, 12000, true, undefined, false, pushNx, pushNy);

      // Play plastic barrel & sand impact sound
      if (-velDotN > IMPACT_SOUND_SPEED) {
        sound.playCollision(Math.min(0.8, rawSpeed / 50), sound.vehicleSoundCoords(closestX, closestY, veh));
      }

      // Spawn yellow plastic shards and silica sand grains
      const hardHit = -velDotN > IMPACT_SOUND_SPEED;
      for (let p = 0; p < (hardHit ? 6 : 0); p++) {
        const pAngle = Math.random() * Math.PI * 2;
        const pSpeed = 22 + Math.random() * 58;
        const isSandGrain = p >= 4;
        world.particles.push({
          x: closestX + (Math.random() - 0.5) * 6,
          y: closestY + (Math.random() - 0.5) * 6,
          vx: Math.cos(pAngle) * pSpeed,
          vy: Math.sin(pAngle) * pSpeed,
          radius: 1.5 + Math.random() * 1.4,
          aspect: 1.35 + Math.random() * 0.7,
          color: isSandGrain ? '#eab308' : (p % 2 === 0 ? '#facc15' : '#1e293b'),
          secondaryColor: isSandGrain ? '#92400e' : '#ca8a04',
          alpha: 0.94,
          life: 0,
          maxLife: isSandGrain ? 0.55 : 26.0,
          type: 'debris',
          debrisSubtype: isSandGrain ? 'sand_grain' : 'plastic_chunk',
          angle: Math.random() * Math.PI * 2,
          angularVelocity: (Math.random() - 0.5) * 22,
          shapeSeed: Math.floor(Math.random() * 10000),
          z: 1.0 + Math.random() * 1.4,
          vz: 18 + Math.random() * 30,
          bounces: 2,
          splatted: false
        });
      }

      // Silica sand dust puff dislodged from impact attenuator barrel
      for (let s = 0; s < (hardHit ? 2 : 0); s++) {
        world.particles.push({
          x: closestX + (Math.random() - 0.5) * 8,
          y: closestY + (Math.random() - 0.5) * 8,
          vx: (Math.random() - 0.5) * 35,
          vy: (Math.random() - 0.5) * 35,
          radius: 11 + Math.random() * 10,
          targetRadius: 24 + Math.random() * 14,
          color: '#d97706',
          alpha: 0.42,
          initialAlpha: 0.42,
          life: 0,
          maxLife: 0.70 + Math.random() * 0.40,
          type: 'dust'
        });
      }
      return true;
    }

    // -----------------------------------------------------------------------
    // CASE 2: SIDE CONTACT / GLANCING BLOW WITH W-BEAM GUARDRAIL (Скольжение по отбойнику)
    // Pure soft plastic redirection along the road corridor - NO RUBBER BOUNCE!
    // -----------------------------------------------------------------------
    if (velDotN < 0) {
      // Кузов разворачивает вдоль рейки только при скользящем ударе и только в ближайшую
      // к носу сторону: задним ходом машину не крутит на 180 градусов.
      if (Math.abs(velDotT) > Math.abs(velDotN)) {
        let angleDiff = Math.atan2(ty, tx) - veh.angle;
        angleDiff = Math.atan2(Math.sin(angleDiff), Math.cos(angleDiff));
        if (angleDiff > Math.PI / 2) angleDiff -= Math.PI;
        if (angleDiff < -Math.PI / 2) angleDiff += Math.PI;
        if (Math.abs(angleDiff) < 0.8) {
          veh.angularVelocity = (veh.angularVelocity || 0) * Math.pow(0.3, dtSec * 60);
          veh.angle += angleDiff * Math.min(1, dtSec * 6);
        }
      }

      // Пластическая вмятина: только от настоящего удара, всегда ОТ машины и назад не выпрямляется
      if (-velDotN > DENT_MIN_SPEED && !contact.end) {
        if (!rail.deformations) rail.deformations = [];
        const railLength = getRailShape(rail).length;
        const t = contact.s / railLength;
        const away = -(pushNx * -ty + pushNy * tx) >= 0 ? 1 : -1;
        const magnitude = Math.min(MAX_DENT_PX, (-velDotN - DENT_MIN_SPEED) * 0.35);
        const near = rail.deformations.find((def) => Math.abs((def.t - t) * railLength) < 30);
        if (near) {
          near.lateralOffset = near.lateralOffset * away >= 0
            ? away * Math.max(Math.abs(near.lateralOffset), magnitude)
            : Math.max(-MAX_DENT_PX, Math.min(MAX_DENT_PX, near.lateralOffset + away * magnitude));
        } else {
          if (rail.deformations.length >= 32) rail.deformations.shift();
          rail.deformations.push({ t, lateralOffset: away * magnitude, extent: 36 });
        }
      }

      // Mild vehicle body scrape (косательная скорость — скольжение по рейке).
      // Рейка стоит на грунте (масса 12000), мягкость — явный множитель ×0.2.
      applyVehicleDamageAndDeformation(veh, closestX, closestY, Math.abs(velDotN) * 0.2, Math.abs(velDotT), world, 12000, false, undefined, false, pushNx, pushNy);

      // Play soft metal contact sound
      // Только удар: прижатая газом или скользящая машина не тарахтит звуком столкновения
      if (-velDotN > IMPACT_SOUND_SPEED) {
        sound.playCollision(Math.min(0.5, rawSpeed / 90), sound.vehicleSoundCoords(closestX, closestY, veh));
      }

      // 8. Spawn incandescent friction sparks flying backwards along the rail
      // Искры дают удар или быстрое скольжение, а не стояние в упор
      const sparkCount = -velDotN > IMPACT_SOUND_SPEED || Math.abs(velDotT) > SPARK_SLIDE_SPEED
        ? Math.min(14, Math.floor(rawSpeed / 10) + 2)
        : 0;
      for (let s = 0; s < sparkCount; s++) {
        const sparkSpeed = rawSpeed * 1.2 + 40 + Math.random() * 60;
        const sparkDirX = -tx * Math.sign(velDotT || 1) * 0.7 + pushNx * 0.3 + (Math.random() - 0.5) * 0.35;
        const sparkDirY = -ty * Math.sign(velDotT || 1) * 0.7 + pushNy * 0.3 + (Math.random() - 0.5) * 0.35;
        const sparkLen = Math.hypot(sparkDirX, sparkDirY) || 1;

        world.particles.push({
          x: closestX + (Math.random() - 0.5) * 4,
          y: closestY + (Math.random() - 0.5) * 4,
          vx: (sparkDirX / sparkLen) * sparkSpeed + veh.vx * 0.25,
          vy: (sparkDirY / sparkLen) * sparkSpeed + veh.vy * 0.25,
          radius: 0.8 + Math.random() * 1.1,
          color: '#ffffff',
          secondaryColor: Math.random() > 0.4 ? '#fef08a' : '#fbbf24',
          alpha: 1.0,
          life: 0,
          maxLife: 0.12 + Math.random() * 0.18,
          type: 'spark',
          streakLength: 0.045,
          z: 0.5 + Math.random() * 0.7,
          vz: 10 + Math.random() * 22,
          bounces: 1,
        });
      }
    }
    return true;
  }
}
