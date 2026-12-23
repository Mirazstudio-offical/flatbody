/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import {
  BeamLink,
  BeamLinkType,
  BeamNode,
  BeamNodeType,
  DeformVertex,
  GameWorld,
  NodeBeamStructure,
  Vehicle,
  VehicleDamage,
  VehicleNodeBeamDefinition
} from './types';
import {
  isRoadMachinery,
  isTrailerVehicle,
  isMotorcycle,
  isTractorVehicle
} from './vehicleArchetypes';
import { registerNodeBeamBuilder, registerNodeBeamPowertrainUpdater } from './nodeBeamRegistry';
import { resolveEngineBlueprint } from './engineBlueprint';
import {
  CrushProfile,
  advanceCrushStroke,
  createCrushProfile,
  crushFromEnergy,
  strikeEnergy
} from './damageModel';
import {
  getVehicleNodeBeamDefinition,
  DEFAULT_K_STRUCTURAL,
  DEFAULT_C_STRUCTURAL,
  DEFAULT_K_CHASSIS,
  DEFAULT_C_CHASSIS,
  DEFAULT_K_CROSS,
  DEFAULT_C_CROSS,
  DEFAULT_K_SUPPORT,
  DEFAULT_C_SUPPORT,
  DEFAULT_K_LATCH,
  DEFAULT_C_LATCH
} from './vehicleMeshConfigs';
import {
  evaluateSoftBodyComponentDamage,
  updateSoftBodyOccupantTrauma
} from './softbodyDamage';

/**
 * ============================================================================
 * 2D NODE-BEAM: ПЛАСТИЧЕСКАЯ ДЕФОРМАЦИЯ КУЗОВА ПО ПЯТНУ КОНТАКТА
 * ============================================================================
 *
 * Узлы и балки описывают конструкцию кузова (панели, каркас, двигатель, замки).
 * Форму вмятины задаёт не пружинный решатель, а препятствие: по направлению
 * удара движется поверхность шириной с пятно контакта, и всё, что оказалось перед
 * ней, остаётся смятым. Глубину считает энергетическая модель (damageModel.ts).
 *
 * Отсюда гарантии, которые проверяет scripts/softbody/impact_locality.ts:
 *   - мнётся только то место, куда пришёлся удар (плюс сходящие на нет края);
 *   - левый и правый удары зеркальны;
 *   - деформация не зависит от частоты кадров и не «пружинит» назад.
 *
 * Балки после деформации получают новую длину: по ней softbodyDamage.ts считает
 * повреждения агрегатов, а перегруженные замки и опоры рвутся.
 */

/** Какую долю исходной длины может занимать полностью смятая балка. */
const MIN_REST_FRACTION = 0.14;
/** Потолок пластического удлинения балки (доля исходной длины). */
const MAX_STRETCH_FRACTION = 0.55;
/** Замок (бампер, капот, дверь) срывается, когда его длина изменилась на эту долю. */
const LATCH_BREAK_STRAIN = 0.45;
/** Опора двигателя срезается только при глубоком смятии. */
const ENGINE_MOUNT_BREAK_STRAIN = 0.6;
/** Минимальная ширина сходящего на нет края вмятины, px. */
const DENT_EDGE_MIN_PX = 3;
/** Ширина края вмятины относительно её глубины. */
const DENT_EDGE_PER_DEPTH = 0.8;

export interface NodeBeamConfig {
  springScale: number;
  dampScale: number;
  yieldScale: number;
  breakScale: number;
  chassisStiffness: number;
}

/**
 * Creates the complete softbody network for a vehicle based on its individual mesh configuration.
 */
export function createVehicleNodeBeamSystem(
  car: {
    type?: string;
    length?: number;
    width?: number;
    mass?: number;
    customMeshConfig?: Partial<VehicleNodeBeamDefinition>;
    engineState?: Vehicle['engineState'];
    hasGBO?: boolean;
    fuelSystem?: Vehicle['fuelSystem'];
    hasChiptuning?: boolean;
  }
): NodeBeamStructure {
  const length = car.length || 42;
  const width = car.width || 20;
  const totalMass = car.mass || 1400;
  const isTrailer = isTrailerVehicle(car as Vehicle);
  const resolvedPowertrain = !isTrailer ? resolveEngineBlueprint(car) : null;

  // Resolve custom or archetype definition from mesh preset registry
  const def = getVehicleNodeBeamDefinition(car.type, car.customMeshConfig);

  const springScale = def.springScale ?? 1.0;
  const dampScale = def.dampScale ?? 1.0;
  const yieldScale = def.yieldScale ?? 1.0;
  const breakScale = def.breakScale ?? 1.0;

  // -------------------------------------------------------------------------
  // 1. NODE LAYOUT (Dynamic per-model nodes)
  // -------------------------------------------------------------------------
  // Жёсткое ядро кузова: центральный тоннель кузова (chassis_core).
  // Подрамники, стаканы стоек и двигатель НЕ ДОЛЖНЫ быть зафиксированы,
  // иначе моторный отсек превращается в железобетонную преграду,
  // блокирующую как глубокое смятие переда, так и боковой перекос при косом ударе.
  // Анкерами пространственной ориентации служат узлы шасси и ступицы колёс.
  const CORE_GROUPS: BeamNodeType[] = ['chassis_core'];
  const nodes: BeamNode[] = def.nodes.map((nt) => {
    const lx = nt.xFrac * length + (nt.xOffset || 0);
    const ly = nt.yFrac * width + (nt.yOffset || 0);
    const nodeMass = totalMass * (nt.massFrac || (1 / def.nodes.length));
    const isCore = CORE_GROUPS.indexOf(nt.group) !== -1;
    return {
      id: nt.id,
      origX: lx,
      origY: ly,
      localX: lx,
      localY: ly,
      x: lx,
      y: ly,
      vx: 0,
      vy: 0,
      fx: 0,
      fy: 0,
      offsetX: 0,
      offsetY: 0,
      elasticX: 0,
      elasticY: 0,
      mass: Math.max(10, nodeMass),
      plasticStrain: 0,
      group: nt.group,
      isFixed: nt.isFixed || isCore,
      isCore,
      name: nt.name
    };
  });
  let fixedCount = nodes.filter(n => n.isFixed).length;

  // Добавляем четыре ступицы колёс как часть жёсткого ядра. Это реальные
  // точки приложения шинных сил: колесо больше не висит отдельно от кузова,
  // а его масса и момент входят в общую инерцию машины. Оболочка (крылья,
  // пороги) привязывается к ступицам балками, поэтому арки не могут «уехать»
  // относительно колеса.
  const wheelBase = length * 0.62;
  const halfTrack = width * 0.42;
  const wheelNodeStart = nodes.length;
  const wheelLayout = [
    { x: wheelBase * 0.52, y: -halfTrack, name: 'Front-Left Wheel Hub' },
    { x: wheelBase * 0.52, y: halfTrack, name: 'Front-Right Wheel Hub' },
    { x: -wheelBase * 0.48, y: -halfTrack, name: 'Rear-Left Wheel Hub' },
    { x: -wheelBase * 0.48, y: halfTrack, name: 'Rear-Right Wheel Hub' }
  ];
  for (let i = 0; i < wheelLayout.length; i++) {
    const w = wheelLayout[i];
    nodes.push({
      id: wheelNodeStart + i,
      origX: w.x,
      origY: w.y,
      localX: w.x,
      localY: w.y,
      x: w.x,
      y: w.y,
      vx: 0,
      vy: 0,
      fx: 0,
      fy: 0,
      offsetX: 0,
      offsetY: 0,
      elasticX: 0,
      elasticY: 0,
      mass: Math.max(8, totalMass * 0.035),
      plasticStrain: 0,
      group: 'wheel',
      isFixed: true,
      isCore: true,
      name: w.name
    });
  }
  fixedCount += wheelLayout.length;

  // Реальная масса двигателя и КПП из выбранного модификатора двигателя:
  // лёгкий R3 (~68 кг) против тяжёлого V8/YaMZ (~450–880 кг) меняет инерцию носа,
  // центр масс и нагрузку на опоры двигателя при лобовом и косом ударе.
  if (resolvedPowertrain) {
    const enginePlusTurboKg = resolvedPowertrain.spec.massKg + resolvedPowertrain.turboMassKg;
    const targetEngMass = Math.max(
      totalMass * 0.06,
      Math.min(totalMass * 0.36, enginePlusTurboKg)
    );
    const targetCoreMass = Math.max(
      totalMass * 0.05,
      Math.min(totalMass * 0.22, resolvedPowertrain.transmissionMassKg + totalMass * 0.06)
    );
    const engNode = nodes.find(n => n.group === 'engine');
    const coreNode = nodes.find(n => n.group === 'chassis_core');
    if (engNode) engNode.mass = targetEngMass;
    if (coreNode) coreNode.mass = targetCoreMass;

    // Нормируем остальные узлы так, чтобы суммарная масса сетки точно равнялась totalMass
    let fixedSpecialMass = (engNode ? engNode.mass : 0) + (coreNode ? coreNode.mass : 0);
    let otherRawSum = 0;
    for (const n of nodes) {
      if (n !== engNode && n !== coreNode) otherRawSum += n.mass;
    }
    const remainingMass = Math.max(totalMass * 0.40, totalMass - fixedSpecialMass);
    const otherScale = otherRawSum > 0 ? remainingMass / otherRawSum : 1;
    for (const n of nodes) {
      if (n !== engNode && n !== coreNode) {
        n.mass = Math.max(8, n.mass * otherScale);
      }
    }
  } else {
    let rawMassSum = 0;
    for (const n of nodes) rawMassSum += n.mass;
    const massScale = rawMassSum > 0 ? totalMass / rawMassSum : 1;
    for (const n of nodes) {
      n.mass = Math.max(8, n.mass * massScale);
    }
  }

  let totalNodeMass = 0;
  let coreMass = 0;
  let comX = 0;
  let comY = 0;
  for (const n of nodes) {
    totalNodeMass += n.mass;
    comX += n.mass * n.origX;
    comY += n.mass * n.origY;
    if (n.isFixed) coreMass += n.mass;
  }
  if (totalNodeMass > 0) {
    comX /= totalNodeMass;
    comY /= totalNodeMass;
  }
  let nodeInertia = 0;
  for (const n of nodes) {
    const rx = n.origX - comX;
    const ry = n.origY - comY;
    nodeInertia += n.mass * (rx * rx + ry * ry);
  }

  // -------------------------------------------------------------------------
  // 2. BEAM LAYOUT (Dynamic per-model beams)
  // -------------------------------------------------------------------------
  let beamIdCounter = 0;
  const beams: BeamLink[] = def.beams.map((bt) => {
    const nA = nodes[bt.nodeA];
    const nB = nodes[bt.nodeB];
    const dx = (nB ? nB.origX : 0) - (nA ? nA.origX : 0);
    const dy = (nB ? nB.origY : 0) - (nA ? nA.origY : 0);
    const dist = Math.hypot(dx, dy) || 1;

    let baseK = DEFAULT_K_STRUCTURAL;
    let baseC = DEFAULT_C_STRUCTURAL;
    let baseYield = 0.50;
    let baseBreak = 18.0;

    if (bt.type === 'chassis_rail') {
      baseK = DEFAULT_K_CHASSIS * (def.chassisStiffness ?? 1.0);
      baseC = DEFAULT_C_CHASSIS;
      baseYield = 0.70;
      baseBreak = 26.0;
    } else if (bt.type === 'cross') {
      baseK = DEFAULT_K_CROSS;
      baseC = DEFAULT_C_CROSS;
      baseYield = 0.45;
      baseBreak = 16.0;
    } else if (bt.type === 'support') {
      baseK = DEFAULT_K_SUPPORT;
      baseC = DEFAULT_C_SUPPORT;
      baseYield = 0.80;
      baseBreak = 40.0;
    } else if (bt.type === 'latch') {
      baseK = DEFAULT_K_LATCH;
      baseC = DEFAULT_C_LATCH;
      baseYield = 0.40;
      baseBreak = 6.5;
    }

    const isEngMount = bt.partTag === 'engine_mount';
    const engMountKMult = isEngMount && resolvedPowertrain ? resolvedPowertrain.effectiveMountStiffness : 1.0;
    const engMountBreakMult = isEngMount && resolvedPowertrain ? resolvedPowertrain.effectiveMountBreak : 1.0;
    const engMountDampMult = isEngMount && resolvedPowertrain ? Math.sqrt(resolvedPowertrain.effectiveMountStiffness) : 1.0;

    const springK = (bt.spring !== undefined ? bt.spring : baseK) * springScale * engMountKMult;
    const dampC = (bt.damp !== undefined ? bt.damp : baseC) * dampScale * engMountDampMult;
    const yieldDistance = (bt.yieldDist !== undefined ? bt.yieldDist : baseYield) * yieldScale * (isEngMount ? Math.min(1.3, 0.9 + engMountBreakMult * 0.25) : 1.0);
    const breakDistance = (bt.breakDist !== undefined ? bt.breakDist : baseBreak) * breakScale * engMountBreakMult;

    return {
      id: bt.id !== undefined ? bt.id : beamIdCounter++,
      nodeA: bt.nodeA,
      nodeB: bt.nodeB,
      origLength: dist,
      restLength: dist,
      spring: springK,
      damp: dampC,
      yieldDist: yieldDistance,
      breakDist: breakDistance,
      broken: false,
      type: bt.type,
      partTag: bt.partTag,
      currentStress: 0,
      plasticDeform: 0
    };
  });

  // Балки «ступица — арка»: привязывают крылья/пороги к колёсным узлам.
  // Без них оболочка держалась только за подрамник и при боковом ударе
  // уезжала относительно колеса.
  for (let wi = 0; wi < wheelLayout.length; wi++) {
    const wheelIdx = wheelNodeStart + wi;
    const wheelNode = nodes[wheelIdx];
    if (!wheelNode) continue;
    const nearest = nodes
      .map((n, idx) => ({ idx, n, d: Math.hypot(n.origX - wheelNode.origX, n.origY - wheelNode.origY) }))
      .filter(o => !o.n.isFixed && o.n.group !== 'wheel')
      .sort((a, b) => a.d - b.d)
      .slice(0, 2);
    for (const anchor of nearest) {
      const dx = anchor.n.origX - wheelNode.origX;
      const dy = anchor.n.origY - wheelNode.origY;
      const dist = Math.hypot(dx, dy) || 1;
      beams.push({
        id: 1000 + beams.length,
        nodeA: wheelIdx,
        nodeB: anchor.idx,
        origLength: dist,
        restLength: dist,
        spring: DEFAULT_K_STRUCTURAL * 1.4 * springScale,
        damp: DEFAULT_C_STRUCTURAL * 1.4 * dampScale,
        yieldDist: 0.45 * yieldScale,
        breakDist: 22 * breakScale,
        broken: false,
        type: 'structural',
        currentStress: 0,
        plasticDeform: 0
      });
    }
  }

  const engineMountCount = beams.filter(b => b.partTag === 'engine_mount').length;

  return {
    nodes,
    beams,
    brokenBeamCount: 0,
    totalPlasticDeform: 0,
    maxStress: 0,
    lastSimTime: performance.now() / 1000,
    isSleeping: true,
    activeTimer: 0,
    presetId: def.presetId,
    presetName: def.name,
    perimeterCount: def.perimeterCount,
    definition: def,
    engineModifierId: resolvedPowertrain?.spec.id,
    turboModifierId: resolvedPowertrain?.turboKitId,
    engineMassKg: resolvedPowertrain ? (resolvedPowertrain.spec.massKg + resolvedPowertrain.turboMassKg) : undefined,
    engineMountCount,
    engineMountBrokenCount: 0,
    engineMountHealth: 1.0,
    coreMass,
    totalNodeMass,
    nodeInertia,
    comX,
    comY,
    fixedNodeCount: fixedCount,
    needsSync: true
  };
}

/**
 * Re-binds an existing vehicle's Node-Beam structure to the newly selected
 * engine, turbo kit, and transmission modifier (called by `applyPowertrain`).
 * Preserves any active plastic deformation while updating engine node mass,
 * center of mass, rotational inertia, engine mount beam stiffness/break limits,
 * and `stableDt`.
 */
export function applyEngineModifierToNodeBeam(car: Vehicle): void {
  if (!car || isTrailerVehicle(car)) return;
  const nb = car.damage?.nodeBeam;
  if (!nb || !nb.nodes || nb.nodes.length === 0 || !nb.beams) return;

  const resolved = resolveEngineBlueprint(car);
  const totalMass = Math.max(250, car.mass || nb.totalNodeMass || 1400);
  const def = nb.definition || getVehicleNodeBeamDefinition(car.type, car.customMeshConfig);
  const springScale = def.springScale ?? 1.0;
  const dampScale = def.dampScale ?? 1.0;
  const yieldScale = def.yieldScale ?? 1.0;
  const breakScale = def.breakScale ?? 1.0;

  // 1. Update engine & core/transmission node masses and re-normalize shell mass
  const engNode = nb.nodes.find(n => n.group === 'engine');
  const coreNode = nb.nodes.find(n => n.group === 'chassis_core');
  const enginePlusTurboKg = resolved.spec.massKg + resolved.turboMassKg;
  if (engNode) {
    engNode.mass = Math.max(totalMass * 0.06, Math.min(totalMass * 0.36, enginePlusTurboKg));
  }
  if (coreNode) {
    coreNode.mass = Math.max(totalMass * 0.05, Math.min(totalMass * 0.22, resolved.transmissionMassKg + totalMass * 0.06));
  }
  const specialMass = (engNode ? engNode.mass : 0) + (coreNode ? coreNode.mass : 0);
  let otherSum = 0;
  for (const n of nb.nodes) {
    if (n !== engNode && n !== coreNode) otherSum += n.mass;
  }
  const remaining = Math.max(totalMass * 0.40, totalMass - specialMass);
  const scale = otherSum > 0 ? remaining / otherSum : 1;
  for (const n of nb.nodes) {
    if (n !== engNode && n !== coreNode) {
      n.mass = Math.max(8, n.mass * scale);
    }
  }

  // 2. Recompute CoM, coreMass, totalNodeMass, nodeInertia
  let totalNodeMass = 0;
  let coreMass = 0;
  let comX = 0;
  let comY = 0;
  for (const n of nb.nodes) {
    totalNodeMass += n.mass;
    comX += n.mass * n.origX;
    comY += n.mass * n.origY;
    if (n.isFixed) coreMass += n.mass;
  }
  if (totalNodeMass > 0) {
    comX /= totalNodeMass;
    comY /= totalNodeMass;
  }
  let nodeInertia = 0;
  for (const n of nb.nodes) {
    const rx = n.origX - comX;
    const ry = n.origY - comY;
    nodeInertia += n.mass * (rx * rx + ry * ry);
  }

  // 3. Re-tune engine mount beams to match the selected engine's mount stiffness & break limits
  const engId = engNode ? engNode.id : -1;
  let mountTotal = 0;
  let mountBroken = 0;
  for (let i = 0; i < nb.beams.length; i++) {
    const b = nb.beams[i];
    const isMount = b.partTag === 'engine_mount' || (engId >= 0 && (b.nodeA === engId || b.nodeB === engId) && b.type !== 'latch');
    if (!isMount) continue;
    if (!b.partTag) b.partTag = 'engine_mount';
    mountTotal++;
    if (b.broken) mountBroken++;

    const bt = def.beams[i];
    const baseK = bt?.spring !== undefined ? bt.spring : (b.type === 'chassis_rail' ? DEFAULT_K_CHASSIS * (def.chassisStiffness ?? 1.0) : DEFAULT_K_STRUCTURAL);
    const baseC = bt?.damp !== undefined ? bt.damp : (b.type === 'chassis_rail' ? DEFAULT_C_CHASSIS : DEFAULT_C_STRUCTURAL);
    const baseYield = bt?.yieldDist !== undefined ? bt.yieldDist : (b.type === 'chassis_rail' ? 0.70 : 0.50);
    const baseBreak = bt?.breakDist !== undefined ? bt.breakDist : (b.type === 'chassis_rail' ? 26.0 : 18.0);

    b.spring = baseK * springScale * resolved.effectiveMountStiffness;
    b.damp = baseC * dampScale * Math.sqrt(resolved.effectiveMountStiffness);
    b.yieldDist = baseYield * yieldScale * Math.min(1.3, 0.9 + resolved.effectiveMountBreak * 0.25);
    b.breakDist = baseBreak * breakScale * resolved.effectiveMountBreak;
  }

  nb.engineModifierId = resolved.spec.id;
  nb.turboModifierId = resolved.turboKitId;
  nb.engineMassKg = enginePlusTurboKg;
  nb.engineMountCount = mountTotal;
  nb.engineMountBrokenCount = mountBroken;
  nb.engineMountHealth = mountTotal > 0 ? Math.max(0, 1 - mountBroken / mountTotal) : 1.0;
  nb.totalNodeMass = totalNodeMass;
  nb.coreMass = coreMass;
  nb.comX = comX;
  nb.comY = comY;
  nb.nodeInertia = nodeInertia;
  nb.needsSync = true;
}

/**
 * Приводит сетку в заведомо конечное состояние. Нужна для старых сохранений и
 * для страховки после численных сбоев: лучше сбросить один узел, чем отдать
 * NaN в рендер и физику кузова.
 */
function sanitizeNodeBeamSystem(system: NodeBeamStructure): void {
  const nodes = system.nodes;
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (!Number.isFinite(n.mass) || n.mass <= 0) n.mass = 10;
    if (!Number.isFinite(n.origX)) n.origX = 0;
    if (!Number.isFinite(n.origY)) n.origY = 0;
    if (!Number.isFinite(n.x)) n.x = n.origX;
    if (!Number.isFinite(n.y)) n.y = n.origY;
    if (!Number.isFinite(n.vx)) n.vx = 0;
    if (!Number.isFinite(n.vy)) n.vy = 0;
    if (!Number.isFinite(n.offsetX)) n.offsetX = 0;
    if (!Number.isFinite(n.offsetY)) n.offsetY = 0;
    if (!Number.isFinite(n.elasticX)) n.elasticX = 0;
    if (!Number.isFinite(n.elasticY)) n.elasticY = 0;
    if (!Number.isFinite(n.localX)) n.localX = n.origX;
    if (!Number.isFinite(n.localY)) n.localY = n.origY;
  }
  for (let i = 0; i < system.beams.length; i++) {
    const b = system.beams[i];
    if (!Number.isFinite(b.origLength) || b.origLength <= 0) b.origLength = 1;
    if (!Number.isFinite(b.restLength) || b.restLength <= 0) b.restLength = b.origLength;
    if (!Number.isFinite(b.spring) || b.spring <= 0) b.spring = 1;
    if (!Number.isFinite(b.damp) || b.damp < 0) b.damp = 0;
    if (!Number.isFinite(b.yieldDist) || b.yieldDist <= 0) b.yieldDist = 0.01;
    if (!Number.isFinite(b.breakDist) || b.breakDist <= 0) b.breakDist = 1;
  }
}

/**
 * Ensures that a vehicle has a fully initialized Node-Beam structure.
 */
export function ensureVehicleNodeBeam(
  veh: {
    length?: number;
    width?: number;
    damage?: VehicleDamage;
    type?: string;
    mass?: number;
    customMeshConfig?: Partial<VehicleNodeBeamDefinition>;
  }
): NodeBeamStructure {
  if (!veh.damage) {
    veh.damage = {} as VehicleDamage;
  }
  const dmg = veh.damage;
  const existing = dmg.nodeBeam;
  if (existing && (existing as any)._verified) {
    return existing;
  }
  const meshOutdated = !!existing && (
    !Array.isArray(existing.nodes) ||
    !existing.nodes.some(n => n.group === 'wheel') ||
    (existing.fixedNodeCount || 0) < 3
  );
  if (!existing || !Array.isArray(existing.nodes) || existing.nodes.length < 8 || meshOutdated) {
    dmg.nodeBeam = createVehicleNodeBeamSystem({
      type: veh.type || 'sedan',
      length: veh.length,
      width: veh.width,
      mass: veh.mass,
      customMeshConfig: veh.customMeshConfig
    });
  } else if (!existing.perimeterCount || existing.perimeterCount < 8 || existing.perimeterCount > existing.nodes.length) {
    const def = getVehicleNodeBeamDefinition(veh.type || 'sedan', veh.customMeshConfig);
    existing.perimeterCount = Math.min(def.perimeterCount, existing.nodes.length);
  }
  sanitizeNodeBeamSystem(dmg.nodeBeam);
  (dmg.nodeBeam as any)._verified = true;
  return dmg.nodeBeam;
}

// ============================================================================
// ДЕФОРМАЦИЯ ПО КОНТАКТУ
// ============================================================================

type Contact = NonNullable<NodeBeamStructure['contact']>;

/**
 * Геометрия касания в локальных координатах кузова.
 * dir — единичное направление «внутрь кузова», поперечная координата l = -x*dirY + y*dirX,
 * глубина h = x*dirX + y*dirY. plane0 — где препятствие впервые касается текущего контура.
 */
function createContact(
  system: NodeBeamStructure,
  car: { length: number; width: number },
  dirX: number,
  dirY: number,
  localX: number,
  localY: number,
  widthPx: number,
  depth: number
): Contact {
  const nodes = system.nodes;
  const perim = Math.min(system.perimeterCount || nodes.length, nodes.length);
  const half = Math.max(1.5, widthPx * 0.5);
  const lat0 = -localX * dirY + localY * dirX;

  // Касание ищем по отрезкам контура: узкий столб может попасть между узлами.
  let plane0 = Infinity;
  let nearestLat = Infinity;
  let nearestH = 0;
  for (let i = 0; i < perim; i++) {
    const a = nodes[i];
    const b = nodes[(i + 1) % perim];
    for (let k = 0; k < 4; k++) {
      const x = a.x + (b.x - a.x) * (k / 4);
      const y = a.y + (b.y - a.y) * (k / 4);
      const h = x * dirX + y * dirY;
      const off = Math.abs(-x * dirY + y * dirX - lat0);
      if (off <= half && h < plane0) plane0 = h;
      if (off < nearestLat - 1e-6 || (off < nearestLat + 1e-6 && h < nearestH)) {
        nearestLat = off;
        nearestH = h;
      }
    }
  }
  if (!Number.isFinite(plane0)) plane0 = nearestH;

  // Предел хода: вмятина не уходит за ось кузова сбоку и за середину спереди/сзади.
  const cap = Math.abs(dirY) > Math.abs(dirX) ? car.width * 0.48 : car.length * 0.45;
  return { dirX, dirY, plane0, lat0, half, cap, depth, pen: 0 };
}

/**
 * Вдавливает в кузов препятствие на ход pen от точки касания.
 * Операция монотонна и идемпотентна: узел только догоняет поверхность препятствия,
 * поэтому повторный вызов с тем же pen ничего не меняет.
 */
function pressContact(system: NodeBeamStructure, car: Vehicle, ct: Contact, pen: number): boolean {
  if (!(pen > 0)) return false;
  const { dirX, dirY, plane0, lat0, half, cap } = ct;
  // Ход самой поверхности тоже ограничен: у тяжёлых машин энергии хватает «проехать» весь кузов.
  pen = Math.min(pen, cap);
  const edge = Math.max(DENT_EDGE_MIN_PX, pen * DENT_EDGE_PER_DEPTH);
  let moved = false;

  for (const n of system.nodes) {
    if (n.isFixed) continue;
    const dl = Math.abs(-n.x * dirY + n.y * dirX - lat0) - half;
    if (dl >= edge) continue;
    const t = Math.max(0, dl / edge);
    const surface = plane0 + pen * (1 - t * t * (3 - 2 * t));
    const h = n.x * dirX + n.y * dirY;
    const done = (n.x - n.origX) * dirX + (n.y - n.origY) * dirY;
    const push = Math.min(surface - h, cap - done);
    if (!(push > 1e-4)) continue;
    n.x += dirX * push;
    n.y += dirY * push;
    n.plasticStrain = Math.min(4, (n.plasticStrain || 0) + push / 2.5);
    moved = true;
  }

  if (moved) {
    settleBeams(system, car);
    storeNodeOffsets(system);
    system.needsSync = true;
  }
  return moved;
}

/** Балки принимают смятую длину как новую; перегруженные замки и опоры рвутся. */
function settleBeams(system: NodeBeamStructure, car: Vehicle): void {
  let maxStress = 0;
  let total = 0;
  for (const beam of system.beams) {
    if (beam.broken) continue;
    const a = system.nodes[beam.nodeA];
    const b = system.nodes[beam.nodeB];
    if (!a || !b) continue;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const orig = beam.origLength;
    const change = Math.abs(len - orig);
    const strain = change / orig;
    const rest = Math.max(orig * MIN_REST_FRACTION, Math.min(orig * (1 + MAX_STRETCH_FRACTION), len));
    beam.restLength = rest;
    beam.plasticDeform = rest - orig;
    beam.currentStress = strain;
    total += Math.abs(rest - orig);
    if (strain > maxStress) maxStress = strain;

    const isMount = beam.partTag === 'engine_mount';
    const tears =
      change > beam.breakDist ||
      (beam.type === 'latch' && strain > LATCH_BREAK_STRAIN) ||
      (isMount && strain > ENGINE_MOUNT_BREAK_STRAIN);
    if (tears) {
      beam.broken = true;
      system.brokenBeamCount++;
      breakBeamPart(car, beam);
    }
  }
  system.maxStress = maxStress;
  system.totalPlasticDeform = total;
}

/** Смещения узлов для рендера и сохранений: вся деформация пластическая. */
function storeNodeOffsets(system: NodeBeamStructure): void {
  for (const n of system.nodes) {
    n.vx = 0;
    n.vy = 0;
    n.offsetX = n.x - n.origX;
    n.offsetY = n.y - n.origY;
    n.localX = n.x;
    n.localY = n.y;
    n.elasticX = 0;
    n.elasticY = 0;
  }
}

/** Уже имеющаяся глубина вмятины в пятне контакта (для повторного удара в то же место), px. */
export function measureLocalDentDepth(
  car: Vehicle,
  dirX: number,
  dirY: number,
  localX: number,
  localY: number,
  widthPx: number
): number {
  const system = ensureVehicleNodeBeam(car);
  const half = Math.max(1.5, widthPx * 0.5);
  const lat0 = -localX * dirY + localY * dirX;
  let depth = 0;
  for (const n of system.nodes) {
    if (n.isFixed) continue;
    if (Math.abs(-n.origX * dirY + n.origY * dirX - lat0) > half + DENT_EDGE_MIN_PX) continue;
    const d = (n.x - n.origX) * dirX + (n.y - n.origY) * dirY;
    if (d > depth) depth = d;
  }
  return depth;
}

/** Последствия разрыва балки для навесных деталей (бампер, капот, опоры двигателя, двери, багажник). */
function breakBeamPart(car: Vehicle, beam: BeamLink): void {
  const dmg = car.damage;
  if (!dmg) return;
  const nb = dmg.nodeBeam;
  const nodes = nb?.nodes;
  const nA = nodes ? nodes[beam.nodeA] : undefined;
  const nB = nodes ? nodes[beam.nodeB] : undefined;

  if (beam.partTag === 'front_bumper') {
    const minY = Math.min(nA?.origY ?? 0, nB?.origY ?? 0);
    const maxY = Math.max(nA?.origY ?? 0, nB?.origY ?? 0);
    if (minY < -1.0) dmg.bumperSagLeft = 1.0;
    if (maxY > 1.0) dmg.bumperSagRight = 1.0;
    // Center bumper latch breaking sags both sides partially
    if (minY >= -1.0 && maxY <= 1.0) {
      dmg.bumperSagLeft = Math.max(dmg.bumperSagLeft || 0, 0.55);
      dmg.bumperSagRight = Math.max(dmg.bumperSagRight || 0, 0.55);
    }
    if ((dmg.bumperSagLeft || 0) > 0.8 && (dmg.bumperSagRight || 0) > 0.8) {
      dmg.frontBumperDetached = true;
    }
  } else if (beam.partTag === 'hood' || beam.partTag === 'hood_hinge') {
    dmg.hoodBuckled = true;
    const liftStep = beam.partTag === 'hood_hinge' ? 0.42 : 0.35;
    dmg.hoodRaisedAmount = Math.min(1.0, Math.max(0.55, (dmg.hoodRaisedAmount || 0) + liftStep));
    // Topology-agnostic hood detachment: breaking both cowl hinges, or breaking front latch + any hinge
    if (nb && nb.beams) {
      let brokenLatch = 0;
      let brokenHinges = 0;
      for (const b of nb.beams) {
        if (!b.broken) continue;
        if (b.partTag === 'hood') brokenLatch++;
        else if (b.partTag === 'hood_hinge') brokenHinges++;
      }
      if (brokenHinges >= 2 || (brokenLatch >= 1 && brokenHinges >= 1)) {
        dmg.hoodDetached = true;
      }
    }
  } else if (beam.partTag === 'engine_mount') {
    if (nb && nb.beams) {
      let totalMounts = 0;
      let brokenMounts = 0;
      for (const b of nb.beams) {
        if (b.partTag === 'engine_mount') {
          totalMounts++;
          if (b.broken) brokenMounts++;
        }
      }
      nb.engineMountCount = totalMounts;
      nb.engineMountBrokenCount = brokenMounts;
      nb.engineMountHealth = totalMounts > 0 ? Math.max(0, 1 - brokenMounts / totalMounts) : 0;

      // Shearing engine mounts transmits heavy mechanical shock to block, hoses & radiator
      const eng = car.engineState;
      if (eng) {
        eng.engineHealth = Math.max(0, (eng.engineHealth ?? 100) - (brokenMounts >= 2 ? 14 : 7));
        if (brokenMounts >= 2) {
          eng.engineRunning = false;
          eng.engineRPM = 0;
          eng.radiatorPunctured = true;
          eng.oilPunctured = true;
        }
      }
    }
  } else if (beam.partTag === 'door_fl') {
    dmg.doorFLAjar = 0.85;
  } else if (beam.partTag === 'door_fr') {
    dmg.doorFRAjar = 0.85;
  } else if (beam.partTag === 'rear_bumper') {
    dmg.rearBumperDetached = true;
  } else if (beam.partTag === 'trunk') {
    dmg.trunkDetached = true;
  }
}

/**
 * Покадровое обслуживание сетки: отпускает законченный контакт, синхронизирует урон
 * и передаёт перегрузку кузова датчику травм водителя.
 */
export function stepNodeBeamSimulation(
  system: NodeBeamStructure,
  dt: number,
  car: Vehicle,
  world?: GameWorld
): void {
  if (!system.nodes || system.nodes.length < 8 || !system.beams || system.beams.length < 6) return;

  if (system.contact && !(car.activeCrumple && car.activeCrumple.timer > 0)) {
    system.contact = undefined;
  }
  system.lastFrameAx = system.frameAx || 0;
  system.lastFrameAy = system.frameAy || 0;
  system.frameAx = 0;
  system.frameAy = 0;
  system.activeTimer = system.contact ? 0.25 : Math.max(0, (system.activeTimer || 0) - dt);
  system.isSleeping = !system.contact && system.activeTimer <= 0;

  if (system.needsSync) {
    syncNodeBeamToVehicle(system, car, world);
    system.needsSync = false;
  }
  updateSoftBodyOccupantTrauma(system, car, dt, world);
}

/**
 * Синхронизирует узлы с deformedVertices, агрегатами урона (frontCrumple, leftDent, ...)
 * и повреждениями всех механических узлов автомобиля (ДВС, КПП, радиатор, подвеска и т.д.).
 */
export function syncNodeBeamToVehicle(system: NodeBeamStructure, car: Vehicle, world?: GameWorld): void {
  const nodes = system.nodes;
  // -------------------------------------------------------------------------
  // 4. SYNCHRONIZE BACK TO VEHICLE DAMAGE & DEFORMED VERTICES
  // -------------------------------------------------------------------------
  const dmg = car.damage;
  if (!dmg) return;

  // Жёсткая санитизация: ни одно смещение/агрегат не имеет права быть NaN.
  // Иначе один нефинитный узел навсегда отравляет frontCrumple, а вслед за ним
  // crushStartPx и скорость машины (именно этот путь давал «speed: NaN»).
  const finiteOrZero = (v: number | undefined): number =>
    typeof v === 'number' && Number.isFinite(v) ? v : 0;
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    n.offsetX = finiteOrZero(n.offsetX);
    n.offsetY = finiteOrZero(n.offsetY);
    n.elasticX = finiteOrZero(n.elasticX);
    n.elasticY = finiteOrZero(n.elasticY);
    n.localX = finiteOrZero(n.localX);
    n.localY = finiteOrZero(n.localY);
    n.vx = finiteOrZero(n.vx);
    n.vy = finiteOrZero(n.vy);
  }
  const damageKeys = [
    'frontCrumple', 'rearCrumple', 'leftDent', 'rightDent',
    'frontLeftDent', 'frontRightDent', 'rearLeftDent', 'rearRightDent',
    'wheelRubResistance', 'steeringDrift', 'frameBentAngle'
  ] as const;
  for (const key of damageKeys) {
    if (!Number.isFinite((dmg as any)[key])) (dmg as any)[key] = 0;
  }

  // Контур кузова = периметр + интерьер, как раньше; потолок 64 не режет плотную сетку (до 46 узлов).
  const vertCount = Math.max(system.perimeterCount || 14, Math.min(nodes.length, 64));

  if (!dmg.deformedVertices || dmg.deformedVertices.length !== vertCount) {
    dmg.deformedVertices = [];
    for (let i = 0; i < vertCount; i++) {
      const n = nodes[i] || nodes[0];
      dmg.deformedVertices.push({
        localX: n.origX,
        localY: n.origY,
        offsetX: 0,
        offsetY: 0,
        plasticStrain: 0,
        elasticX: 0,
        elasticY: 0,
        velX: 0,
        velY: 0,
        structuralType: n.group as any
      });
    }
  }

  // Update vertex slots directly from physical simulated nodes
  for (let i = 0; i < vertCount; i++) {
    const n = nodes[i];
    const dv = dmg.deformedVertices[i];
    if (!n || !dv) continue;

    const ox = finiteOrZero(n.offsetX);
    const oy = finiteOrZero(n.offsetY);

    dv.offsetX = ox;
    dv.offsetY = oy;
    dv.targetOffsetX = dv.offsetX;
    dv.targetOffsetY = dv.offsetY;
    // offsetX/offsetY — это уже ПОЛНОЕ смещение узла (пластика + упругая часть). Потребители
    // (renderer.ts, physics.ts) складывают localX + offsetX + elasticX, поэтому упругую часть
    // отдаём нулём: иначе она учитывалась дважды и фигура рисовалась «растянутой/сжатой» сильнее узлов.
    dv.elasticX = 0;
    dv.elasticY = 0;
    dv.velX = n.vx;
    dv.velY = n.vy;
    dv.plasticStrain = n.plasticStrain;
  }

  // -------------------------------------------------------------------------
  // 5. UPDATE AGGREGATE DAMAGE METRICS FROM PHYSICAL NODE POSITIONS
  // -------------------------------------------------------------------------
  const tracking = system.definition?.tracking;

  // Aggregate damage is the authoritative, monotonic record of energy the
  // structure has absorbed; the node mesh is its live shape. Do not let a
  // damped elastic rebound erase damage already recorded by damageModel.ts.
  // Otherwise collisions, component damage and rendering diverge.
  if (tracking?.frontNodeIds && tracking.frontNodeIds.length > 0) {
    const frontOffsets = tracking.frontNodeIds.map(id => nodes[id] ? -finiteOrZero(nodes[id].offsetX) : 0);
    dmg.frontCrumple = Math.max(finiteOrZero(dmg.frontCrumple), 0, ...frontOffsets);
    const leftCornerNode = nodes[tracking.frontNodeIds[tracking.frontNodeIds.length - 1]];
    const rightCornerNode = nodes[tracking.frontNodeIds[1] ?? tracking.frontNodeIds[0]];
    dmg.frontLeftDent = Math.max(finiteOrZero(dmg.frontLeftDent), leftCornerNode ? Math.hypot(finiteOrZero(leftCornerNode.offsetX), finiteOrZero(leftCornerNode.offsetY)) : 0);
    dmg.frontRightDent = Math.max(finiteOrZero(dmg.frontRightDent), rightCornerNode ? Math.hypot(finiteOrZero(rightCornerNode.offsetX), finiteOrZero(rightCornerNode.offsetY)) : 0);
  } else {
    const frontNode = nodes.reduce((prev, curr) => (curr.origX > prev.origX ? curr : prev), nodes[0]);
    dmg.frontCrumple = Math.max(finiteOrZero(dmg.frontCrumple), 0, -finiteOrZero(frontNode.offsetX));
    dmg.frontLeftDent = Math.max(finiteOrZero(dmg.frontLeftDent), Math.hypot(finiteOrZero(frontNode.offsetX), finiteOrZero(frontNode.offsetY)));
    dmg.frontRightDent = Math.max(finiteOrZero(dmg.frontRightDent), dmg.frontLeftDent);
  }

  // Rear crumple:
  if (tracking?.rearNodeIds && tracking.rearNodeIds.length > 0) {
    const rearOffsets = tracking.rearNodeIds.map(id => nodes[id] ? finiteOrZero(nodes[id].offsetX) : 0);
    dmg.rearCrumple = Math.max(finiteOrZero(dmg.rearCrumple), 0, ...rearOffsets);
    const rearRightNode = nodes[tracking.rearNodeIds[0]];
    const rearLeftNode = nodes[tracking.rearNodeIds[tracking.rearNodeIds.length - 1]];
    dmg.rearRightDent = Math.max(finiteOrZero(dmg.rearRightDent), rearRightNode ? Math.hypot(finiteOrZero(rearRightNode.offsetX), finiteOrZero(rearRightNode.offsetY)) : 0);
    dmg.rearLeftDent = Math.max(finiteOrZero(dmg.rearLeftDent), rearLeftNode ? Math.hypot(finiteOrZero(rearLeftNode.offsetX), finiteOrZero(rearLeftNode.offsetY)) : 0);
  } else {
    const rearNode = nodes.reduce((prev, curr) => (curr.origX < prev.origX ? curr : prev), nodes[0]);
    dmg.rearCrumple = Math.max(finiteOrZero(dmg.rearCrumple), 0, finiteOrZero(rearNode.offsetX));
    dmg.rearLeftDent = Math.max(finiteOrZero(dmg.rearLeftDent), Math.hypot(finiteOrZero(rearNode.offsetX), finiteOrZero(rearNode.offsetY)));
    dmg.rearRightDent = Math.max(finiteOrZero(dmg.rearRightDent), dmg.rearLeftDent);
  }

  // Side flanks:
  if (tracking?.leftNodeIds && tracking.leftNodeIds.length > 0) {
    dmg.leftDent = Math.max(finiteOrZero(dmg.leftDent), 0, ...tracking.leftNodeIds.map(id => nodes[id] ? finiteOrZero(nodes[id].offsetY) : 0));
  } else {
    const leftNode = nodes.reduce((prev, curr) => (curr.origY < prev.origY ? curr : prev), nodes[0]);
    dmg.leftDent = Math.max(finiteOrZero(dmg.leftDent), 0, finiteOrZero(leftNode.offsetY));
  }

  if (tracking?.rightNodeIds && tracking.rightNodeIds.length > 0) {
    dmg.rightDent = Math.max(finiteOrZero(dmg.rightDent), 0, ...tracking.rightNodeIds.map(id => nodes[id] ? -finiteOrZero(nodes[id].offsetY) : 0));
  } else {
    const rightNode = nodes.reduce((prev, curr) => (curr.origY > prev.origY ? curr : prev), nodes[0]);
    dmg.rightDent = Math.max(finiteOrZero(dmg.rightDent), 0, -finiteOrZero(rightNode.offsetY));
  }

  // Derive ALL mechanical & structural component damage (engine, transmission, radiator,
  // oil pan, fuel tank, suspension, steering drift, wheel rub, lights, glass, hood, fire)
  // strictly from the live soft-body Node-Beam structure.
  evaluateSoftBodyComponentDamage(system, car, world);
}

/**
 * Удар по узловой сетке. (normalX, normalY) — мировая нормаль контакта ОТ кузова к препятствию.
 * Во время реального удара (activeCrumple с тем же направлением) здесь только фиксируется
 * касание, а ход смятия ведёт stepNodeBeamContinuousContact; иначе вмятина делается сразу.
 */
export function applyNodeBeamImpact(
  car: Vehicle,
  contactX: number,
  contactY: number,
  normalX: number,
  normalY: number,
  impactSpeed: number,
  scrapeSpeed: number,
  world: GameWorld,
  strikerMass: number = 1400,
  widthPxOrNarrow?: number | boolean,
  contactWidthPx?: number,
  /** Глубина вмятины от энергетической модели, px. */
  crushLimitPx?: number
): void {
  const system = ensureVehicleNodeBeam(car);
  if (!system.nodes || system.nodes.length < 8) return;

  const cosA = Math.cos(car.angle);
  const sinA = Math.sin(car.angle);
  const dx = contactX - car.x;
  const dy = contactY - car.y;
  const localX = dx * cosA + dy * sinA;
  const localY = -dx * sinA + dy * cosA;

  let dirX = -(normalX * cosA + normalY * sinA);
  let dirY = -(-normalX * sinA + normalY * cosA);
  const len = Math.hypot(dirX, dirY);
  if (!(len > 1e-6) || !Number.isFinite(localX) || !Number.isFinite(localY)) return;
  dirX /= len;
  dirY /= len;

  const extent = Math.abs(dirX) * car.width + Math.abs(dirY) * car.length;
  const width: number = typeof widthPxOrNarrow === 'number'
    ? Math.max(1.5, Math.min(extent, widthPxOrNarrow))
    : (typeof contactWidthPx === 'number'
        ? Math.max(1.5, Math.min(extent, contactWidthPx))
        : (widthPxOrNarrow ? 5.5 : extent));

  let depth = crushLimitPx !== undefined && crushLimitPx > 0 ? crushLimitPx : 0;
  if (depth <= 0) {
    depth = crushFromEnergy({
      energy: strikeEnergy(car.mass || 1400, strikerMass, Math.max(12, impactSpeed)),
      zone: Math.abs(dirY) > Math.abs(dirX) ? 'side' : (dirX < 0 ? 'front' : 'rear'),
      length: car.length,
      width: car.width,
      contactWidthPx: width,
      existingDepthPx: measureLocalDentDepth(car, dirX, dirY, localX, localY, width)
    }).depthPx;
  }

  const ct = createContact(system, car, dirX, dirY, localX, localY, width, depth);
  system.isSleeping = false;
  system.activeTimer = Math.max(system.activeTimer || 0, 0.3);

  const ac = car.activeCrumple;
  const continuous = Boolean(
    ac && ac.timer > 0 &&
    ac.normalX * -normalX + ac.normalY * -normalY > 0.9 &&
    Math.hypot(ac.contactX - contactX, ac.contactY - contactY) <= Math.max(car.width, car.length) * 0.55
  );

  if (continuous) {
    const prev = system.contact;
    if (prev && prev.dirX * dirX + prev.dirY * dirY > 0.9 && Math.abs(prev.lat0 - ct.lat0) <= 3) {
      prev.depth = Math.max(prev.depth, prev.pen + depth);
    } else {
      system.contact = ct;
    }
    return;
  }

  pressContact(system, car, ct, depth);
  syncNodeBeamToVehicle(system, car, world);
  updateSoftBodyOccupantTrauma(system, car, 0.085, world, true);
}

let nodeBeamWarmedUp = false;

/**
 * Разовый прогрев физики смятия: один удар по временной машине, которая нигде не появляется.
 * Первый удар за сессию иначе исполняется «холодным» кодом (JIT ещё не оптимизировал цикл
 * подшагов) и подвисает заметно сильнее остальных. Вызывается за экраном загрузки карты.
 */
export function warmUpNodeBeamPhysics(): void {
  if (nodeBeamWarmedUp) return;
  nodeBeamWarmedUp = true;
  try {
    const dummy = {
      id: '__warmup__',
      type: 'sedan',
      x: 0,
      y: 0,
      angle: 0,
      speed: 0,
      vx: 0,
      vy: 0,
      angularVelocity: 0,
      width: 24,
      length: 52,
      mass: 1400,
      damage: { scratches: [], deformedVertices: [] }
    } as unknown as Vehicle;
    const scratchWorld = { vehicles: [], props: [], buildings: [], particles: [], stains: [], groundItems: [] } as unknown as GameWorld;
    ensureVehicleNodeBeam(dummy);
    for (let i = 0; i < 3; i++) {
      applyNodeBeamImpact(dummy, dummy.length / 2, 0, 1, 0, 400, 0, scratchWorld, 1400);
    }
  } catch (err) {
    console.warn('[nodeBeam] warm-up skipped:', err);
  }
}

const crushProfileCache = new WeakMap<object, CrushProfile>();

/**
 * Динамика хода смятия при ударе о жёсткое препятствие.
 *
 * Вместо скриптового косинуса фиксированной длительности машина тормозится силой F(d) профиля
 * «сила–смятие» (damageModel.createCrushProfile): v² = v₀² − 2·∫F dd / m. Следствия:
 *  - вмятина растёт с энергией (на 110 км/ч глубже и быстрее, чем на 50), остановка происходит
 *    ровно на глубине, посчитанной энергетической моделью, — энергия сохраняется;
 *  - время остановки и пиковая перегрузка зависят от скорости (2·d/v), а не одинаковы для всех;
 *  - торможение кузова даёт инерционную нагрузку на узлы (двигатель «едет» вперёд и сминает
 *    лонжероны) через ускорение системы отсчёта.
 *
 * Возвращает нормальную скорость сближения машины (px/s, ≥0 — сближение; <0 — отскок) либо
 * undefined, если для этого удара силовая модель не задана (тогда работает прежний сценарий).
 */
export function advanceCrashStroke(car: Vehicle, dt: number): number | undefined {
  const c = car.activeCrumple;
  if (!c || !c.crushModel || c.preserveVelocity || c.initialNormalSpeed === undefined || !(dt > 0)) {
    return undefined;
  }
  if (!Number.isFinite(c.normalX) || !Number.isFinite(c.normalY)) {
    return undefined;
  }
  const model = c.crushModel;
  let profile = crushProfileCache.get(model);
  if (!profile) {
    profile = createCrushProfile(model);
    crushProfileCache.set(model, profile);
  }
  const share = Math.max(0.05, Math.min(1, model.share));
  const initialNormalSpeed = Number.isFinite(c.initialNormalSpeed) ? Math.abs(c.initialNormalSpeed!) : 0;

  if (!Number.isFinite(c.crushStartPx as number)) c.crushStartPx = 0;
  if (!Number.isFinite(c.crushDepthPx as number)) c.crushDepthPx = c.crushStartPx;
  if (c.crushSpeed === undefined || !Number.isFinite(c.crushSpeed)) c.crushSpeed = initialNormalSpeed * share;

  const prevPhase = c.crushStopped ? (c.reboundSpeed || 0) : c.crushSpeed / share;
  let phase: number;
  if (!c.crushStopped) {
    const r = advanceCrushStroke(
      profile,
      Math.max(300, car.mass || 1400),
      Number.isFinite(c.crushDepthPx as number) ? (c.crushDepthPx as number) : 0,
      Number.isFinite(c.crushSpeed as number) ? (c.crushSpeed as number) : 0,
      dt
    );
    if (!Number.isFinite(r.depth) || !Number.isFinite(r.speed)) {
      // Численный сбой внутри профиля: фиксируем остановку, но не пускаем NaN дальше.
      c.crushStopped = true;
      c.crushDepthPx = Number.isFinite(c.crushDepthPx as number) ? (c.crushDepthPx as number) : 0;
      c.crushSpeed = 0;
      phase = 0;
    } else {
      c.crushDepthPx = r.depth;
      c.crushSpeed = r.speed;
      if (r.stopped) c.crushStopped = true;
      phase = c.crushSpeed / share;
    }
  } else {
    phase = Number.isFinite(c.reboundSpeed) ? (c.reboundSpeed || 0) : 0;
  }
  if (!Number.isFinite(phase)) phase = 0;

  // Ускорение системы отсчёта кузова (мировое → локальное) для инерционной нагрузки узлов
  const system = car.damage?.nodeBeam;
  if (system) {
    const dPhase = phase - (Number.isFinite(prevPhase) ? prevPhase : 0);
    const aWx = -c.normalX * dPhase / dt;
    const aWy = -c.normalY * dPhase / dt;
    const cosA = Math.cos(car.angle);
    const sinA = Math.sin(car.angle);
    const ax = aWx * cosA + aWy * sinA;
    const ay = -aWx * sinA + aWy * cosA;
    system.frameAx = Number.isFinite(ax) ? (system.frameAx || 0) + ax : 0;
    system.frameAy = Number.isFinite(ay) ? (system.frameAy || 0) + ay : 0;
    if (!Number.isFinite(system.frameAx)) system.frameAx = 0;
    if (!Number.isFinite(system.frameAy)) system.frameAy = 0;
  }
  return phase;
}

/**
 * Ход смятия за кадр. Геометрия касания фиксируется в координатах кузова один раз на удар:
 * скольжение машины вдоль препятствия не начинает вмятину заново. Ход берётся из
 * advanceCrashStroke (силовая модель), а без неё (удары машин) — из расчётной глубины.
 */
export function stepNodeBeamContinuousContact(
  car: Vehicle,
  dt: number,
  world?: GameWorld
): void {
  const c = car.activeCrumple;
  if (!c || c.timer <= 0 || !car.damage) return;
  if (!Number.isFinite(c.normalX) || !Number.isFinite(c.normalY) ||
      !Number.isFinite(c.contactX) || !Number.isFinite(c.contactY)) return;

  const system = ensureVehicleNodeBeam(car);
  if (!system.nodes || system.nodes.length < 8) return;

  const cosA = Math.cos(car.angle);
  const sinA = Math.sin(car.angle);
  let dirX = c.normalX * cosA + c.normalY * sinA;
  let dirY = -c.normalX * sinA + c.normalY * cosA;
  const len = Math.hypot(dirX, dirY) || 1;
  dirX /= len;
  dirY /= len;

  let ct = system.contact;
  if (!ct || ct.dirX * dirX + ct.dirY * dirY <= 0.9) {
    const dxw = c.contactX - car.x;
    const dyw = c.contactY - car.y;
    const width = c.contactWidthPx !== undefined ? Math.max(2, c.contactWidthPx) : (c.isNarrowImpact ? 14 : car.width);
    ct = createContact(
      system, car, dirX, dirY,
      dxw * cosA + dyw * sinA,
      -dxw * sinA + dyw * cosA,
      width,
      Math.max(0, c.targetCrushPx || 0)
    );
    system.contact = ct;
  }

  let pen: number;
  if (c.crushModel && !c.preserveVelocity && c.crushDepthPx !== undefined) {
    pen = c.crushDepthPx - (c.crushStartPx || 0);
  } else {
    const progress = c.totalDuration > 0 ? Math.max(0, Math.min(1, 1 - c.timer / c.totalDuration)) : 1;
    const t = Math.min(1, progress / 0.74);
    pen = ct.depth * t * t * (3 - 2 * t);
  }
  if (Number.isFinite(pen) && pen > ct.pen) ct.pen = pen;

  pressContact(system, car, ct, ct.pen);
  system.isSleeping = false;
  stepNodeBeamSimulation(system, dt, car, world);
  // Сообщаем updateVehicleSystems, что за этот кадр шаг уже сделан
  system.steppedThisTick = true;
}

registerNodeBeamBuilder(createVehicleNodeBeamSystem);
registerNodeBeamPowertrainUpdater(applyEngineModifierToNodeBeam);
