/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import { GameWorld, GuardrailSegment, Vehicle, Player, Particle } from './types';
import { applyVehicleDamageAndDeformation, getVehicleSubPrevPos, recordVehicleStaticContact } from './physics';
import { registerSoftBodyImpactContext } from './softbodyDamage';
import { isVehicleDisabledOrCrashed } from './aiTraffic';
import { sound } from './audio';
import { normalAndTangential } from './damageModel';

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
          const rMinX = Math.min(rail.x1, rail.x2) - vehRadius - 20;
          const rMaxX = Math.max(rail.x1, rail.x2) + vehRadius + 20;
          const rMinY = Math.min(rail.y1, rail.y2) - vehRadius - 20;
          const rMaxY = Math.max(rail.y1, rail.y2) + vehRadius + 20;

          if (maxVehX < rMinX || minVehX > rMaxX || maxVehY < rMinY || minVehY > rMaxY) {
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
      const minX = Math.min(rail.x1, rail.x2) - playerRadius - 20;
      const maxX = Math.max(rail.x1, rail.x2) + playerRadius + 20;
      const minY = Math.min(rail.y1, rail.y2) - playerRadius - 20;
      const maxY = Math.max(rail.y1, rail.y2) + playerRadius + 20;

      if (player.x < minX || player.x > maxX || player.y < minY || player.y > maxY) {
        continue;
      }

      const dx = rail.x2 - rail.x1;
      const dy = rail.y2 - rail.y1;
      const lenSq = dx * dx + dy * dy;
      if (lenSq < 1) continue;
      const length = Math.sqrt(lenSq);

      const tx = dx / length;
      const ty = dy / length;
      const nx = -ty;
      const ny = tx;

      const vx = player.x - rail.x1;
      const vy = player.y - rail.y1;

      const proj = vx * tx + vy * ty;
      const t = Math.max(0, Math.min(1, proj / length));

      const closestX = rail.x1 + tx * (t * length);
      const closestY = rail.y1 + ty * (t * length);

      const distVecX = player.x - closestX;
      const distVecY = player.y - closestY;
      const dist = Math.hypot(distVecX, distVecY);

      const effectiveHalfWidth = (rail.width / 2) + playerRadius;

      if (dist < effectiveHalfWidth) {
        const overlap = effectiveHalfWidth - dist;
        const pushNx = dist > 0.001 ? distVecX / dist : nx;
        const pushNy = dist > 0.001 ? distVecY / dist : ny;

        // Push player out of guardrail structure
        player.x += pushNx * overlap;
        player.y += pushNy * overlap;

        // Cancel player velocity pushing into barrier
        const velDotN = (player.vx || 0) * pushNx + (player.vy || 0) * pushNy;
        if (velDotN < 0) {
          player.vx = (player.vx || 0) - pushNx * velDotN;
          player.vy = (player.vy || 0) - pushNy * velDotN;
        }
      }
    }
  }

  private static resolveSingleVehicleRailCollision(
    veh: Vehicle,
    rail: GuardrailSegment,
    world: GameWorld,
    player: Player,
    dt: number,
    options?: GuardrailCollisionOptions
  ): boolean {
    const dx = rail.x2 - rail.x1;
    const dy = rail.y2 - rail.y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1) return false;
    const length = Math.sqrt(lenSq);

    // Segment unit tangent and unit normal
    const tx = dx / length;
    const ty = dy / length;
    const nx = -ty;
    const ny = tx;

    // Vector from start to vehicle center
    const vx = veh.x - rail.x1;
    const vy = veh.y - rail.y1;

    // Projection along rail segment (t in 0..1)
    const proj = vx * tx + vy * ty;
    const t = Math.max(0, Math.min(1, proj / length));

    // Closest point on rail
    const closestX = rail.x1 + tx * (t * length);
    const closestY = rail.y1 + ty * (t * length);

    // Distance vector from closest point to vehicle center
    const distVecX = veh.x - closestX;
    const distVecY = veh.y - closestY;
    const dist = Math.hypot(distVecX, distVecY);

    // Dynamic vehicle collision half-width (accurate along vehicle orientation)
    const vehAngle = veh.angle || 0;
    const railAngle = Math.atan2(dy, dx);
    const cosA = Math.abs(Math.cos(vehAngle - railAngle));
    const sinA = Math.abs(Math.sin(vehAngle - railAngle));
    const effectiveHalfWidth = (veh.width / 2) * cosA + (veh.length / 2) * sinA * 0.88 + (rail.width / 2);

    // Guard against thin-rail tunneling / centerline flip within this step
    const prevPos = getVehicleSubPrevPos(veh);
    const prevX = prevPos ? prevPos.x : (veh.x - (veh.vx || 0) * dt);
    const prevY = prevPos ? prevPos.y : (veh.y - (veh.vy || 0) * dt);
    const prevVx = prevX - rail.x1;
    const prevVy = prevY - rail.y1;
    const prevProj = prevVx * tx + prevVy * ty;
    const prevDotN = prevVx * nx + prevVy * ny;
    const curDotN = vx * nx + vy * ny;
    const crossedCenterline =
      prevProj >= -effectiveHalfWidth &&
      prevProj <= length + effectiveHalfWidth &&
      proj >= -effectiveHalfWidth &&
      proj <= length + effectiveHalfWidth &&
      prevDotN * curDotN < 0 &&
      Math.abs(prevDotN) > 0.25;

    if (!crossedCenterline && dist >= effectiveHalfWidth) {
      return false; // No collision
    }

    let pushNx: number;
    let pushNy: number;
    let overlap: number;
    if (crossedCenterline) {
      const sideSign = prevDotN >= 0 ? 1 : -1;
      pushNx = nx * sideSign;
      pushNy = ny * sideSign;
      overlap = effectiveHalfWidth + Math.abs(curDotN);
    } else {
      overlap = effectiveHalfWidth - dist;
      if (dist > 0.001) {
        pushNx = distVecX / dist;
        pushNy = distVecY / dist;
      } else {
        const sideSign = prevDotN >= 0 ? 1 : -1;
        pushNx = nx * sideSign;
        pushNy = ny * sideSign;
      }
    }

    const rawSpeed = Math.hypot(veh.vx, veh.vy) || Math.abs(veh.speed);

    // Разложение скорости: нормальная (сближение с отбойником) — в урон/травму,
    // касательная — скольжение вдоль рейки (см. damageModel.ts)
    const approachParts = normalAndTangential(veh.vx, veh.vy, pushNx, pushNy);

    const origVelDotN = (veh.vx || 0) * pushNx + (veh.vy || 0) * pushNy;
    const origVelDotT = (veh.vx || 0) * tx + (veh.vy || 0) * ty;

    // -----------------------------------------------------------------------
    // MANDATORY SOLID POSITION CORRECTION (Full overlap resolution, zero clipping)
    // -----------------------------------------------------------------------
    veh.x += pushNx * (overlap + 0.02);
    veh.y += pushNy * (overlap + 0.02);
    recordVehicleStaticContact(veh, pushNx, pushNy, closestX, closestY, 'отбойник', 12000);

    // Dissipate inward velocity into the barrier to prevent bouncing oscillations
    if (origVelDotN < 0) {
      veh.vx = (veh.vx || 0) - pushNx * origVelDotN;
      veh.vy = (veh.vy || 0) - pushNy * origVelDotN;
      const cosV = Math.cos(veh.angle || 0);
      const sinV = Math.sin(veh.angle || 0);
      veh.speed = veh.vx * cosV + veh.vy * sinV;
    }

    const hitKey = `${veh.id}_${rail.id || `${rail.x1}_${rail.y1}`}`;
    if (options?.positionOnly || options?.allowDamage === false || (options?.hitOnceSet && options.hitOnceSet.has(hitKey))) {
      return true;
    }
    options?.hitOnceSet?.add(hitKey);

    // Check if collision is near terminal ends (Yellow Sand Barrels / Attenuators)
    const isStartTerminal = proj <= (rail.startAttenuatorLength || 32);
    const isEndTerminal = proj >= length - (rail.endAttenuatorLength || 32);

    // -----------------------------------------------------------------------
    // CASE 1: CRUMPLING METAL TERMINAL HEAD IMPACT (Мнущаяся часть отбойника)
    // -----------------------------------------------------------------------
    if ((isStartTerminal && rail.hasStartAttenuator) || (isEndTerminal && rail.hasEndAttenuator)) {
      const dtSec = Math.min(0.05, Math.max(0.008, dt || 0.016));
      const compRate = Math.min(0.06, (rawSpeed * dtSec) / 20);

      if (isStartTerminal) {
        rail.startAttenuatorCompression = Math.min(1.0, rail.startAttenuatorCompression + compRate);
      } else {
        rail.endAttenuatorCompression = Math.min(1.0, rail.endAttenuatorCompression + compRate);
      }

      // Progressive cushioned energy absorption (slows vehicle smoothly)
      const absorbFactor = 0.72;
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
      applyVehicleDamageAndDeformation(veh, closestX, closestY, approachParts.normalApproach * 0.35, Math.abs(approachParts.tangential), world, 12000, true, undefined, false, { x: pushNx, y: pushNy });

      // Play plastic barrel & sand impact sound
      if (rawSpeed > 8) {
        sound.playCollision(Math.min(0.8, rawSpeed / 50), sound.vehicleSoundCoords(closestX, closestY, veh));
      }

      // Spawn yellow plastic shards and silica sand grains
      for (let p = 0; p < 6; p++) {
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
      for (let s = 0; s < 2; s++) {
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
    const velDotN = origVelDotN;
    const velDotT = origVelDotT;

    if (velDotN < 0) {
      // ZERO RESTITUTION: Metal beam deforms and captures vehicle perpendicular momentum!
      const newVelDotN = -velDotN * 0.02;

      // Tangential sliding friction (preserves ~92% of longitudinal momentum along the rail)
      const tangentFriction = 0.92;
      const newTangentVel = velDotT * tangentFriction;

      // Reconstruct velocity vector
      veh.vx = pushNx * newVelDotN + tx * newTangentVel;
      veh.vy = pushNy * newVelDotN + ty * newTangentVel;
      veh.speed = Math.hypot(veh.vx, veh.vy) * Math.sign(newTangentVel || veh.speed || 1);

      // Smooth chassis alignment parallel to guardrail direction
      let targetAngle = railAngle;
      if (velDotT < 0) {
        targetAngle += Math.PI;
      }
      let angleDiff = targetAngle - veh.angle;
      while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
      while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

      veh.angularVelocity = (veh.angularVelocity || 0) * 0.3;
      veh.angle += angleDiff * 0.12;

      // Apply LOCALIZED plastic deformation (extent in world pixels = 36px (~2m))
      // DENT DIRECTION: ALWAYS bends AWAY from vehicle into ditch/field!
      if (!rail.deformations) rail.deformations = [];
      const dotNormal = distVecX * nx + distVecY * ny;
      const dentMagnitude = Math.min(14, Math.max(3, Math.abs(velDotN) * 0.35));
      const dentOffset = dotNormal > 0 ? -dentMagnitude : +dentMagnitude;

      const railLength = length;
      let merged = false;
      for (const def of rail.deformations) {
        if (Math.abs((def.t - t) * railLength) < 30) {
          def.lateralOffset = def.lateralOffset * 0.5 + dentOffset * 0.5;
          merged = true;
          break;
        }
      }
      if (!merged && rail.deformations.length < 16) {
        rail.deformations.push({
          t: t,
          lateralOffset: dentOffset,
          extent: 36, // Local dent extent in pixels!
        });
      }

      // Mild vehicle body scrape (косательная скорость — скольжение по рейке).
      // Рейка стоит на грунте (масса 12000), мягкость — явный множитель ×0.2.
      applyVehicleDamageAndDeformation(veh, closestX, closestY, Math.abs(velDotN) * 0.2, Math.abs(velDotT), world, 12000, false, undefined, false, { x: pushNx, y: pushNy });

      // Play soft metal contact sound
      if (rawSpeed > 10) {
        sound.playCollision(Math.min(0.5, rawSpeed / 90), sound.vehicleSoundCoords(closestX, closestY, veh));
      }

      // 8. Spawn incandescent friction sparks flying backwards along the rail
      const sparkCount = Math.min(14, Math.floor(rawSpeed / 10) + 2);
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
