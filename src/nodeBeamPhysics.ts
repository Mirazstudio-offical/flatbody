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
  crashEnergy,
  crushFromEnergy,
  reducedMass,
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
 * BEAMNG.DRIVE 2D NODE-BEAM DEFORMATION ENGINE
 * ============================================================================
 *
 * Implements a physically authentic 2D Node-Beam structural simulation
 * equivalent to BeamNG.drive's core physics with individual vehicle mesh configs:
 *
 * 1. NODES:
 *    - Point masses with position (x, y), velocity (vx, vy), and force accumulators.
 *    - Modular node layout defined per vehicle archetype or custom configuration
 *      (motorcycle 14 nodes, tractor 24 nodes, compact 26 nodes, sedan 30 nodes,
 *      cabover truck 34 nodes).
 *
 * 2. BEAMS:
 *    - Viscoelastic, elastoplastic structural links between pairs of nodes.
 *    - Spring-damper forces: F = -k * (L - L0) - c * v_rel.
 *    - Elastoplastic yielding: when stress exceeds yield limit, L0 permanently shifts
 *      (permanent plastic crumpling and accordion folds that remain when unloaded).
 *    - Breaking threshold: when strain exceeds failure limit, beams SNAP! Snapped beams
 *      cease force transmission and trigger body panel detachment (bumpers, hood, doors).
 *    - Cross-beams: diagonal shear bracing inside quads to preserve realistic structural
 *      rigidity without floppy parallelogram collapse.
 *    - Support beams: one-way compression springs preventing hollow cavities, engine,
 *      and floor sills from inverting or collapsing completely into each other.
 *    - Detachable latches: bumper brackets, hood latch/hinges, door latches, trunk deck.
 *
 * 3. IMPULSE INJECTION:
 *    - Physical kinetic momentum transfer (J = mu * v_normal) distributed across contact
 *      nodes based on contact geometry (pole/tree narrow punch vs wall wide distribution).
 *    - Solved via multi-substep integration for numerical stability and crisp deformation.
 */

/**
 * Масштаб прочности балок. Условные жёсткости в мешах (k ≈ 2800 для обшивки) задавали силы
 * на 2-3 порядка меньше реальной силы смятия лонжеронов (damageModel.MEAN_FORCE ≈ 6e6), поэтому
 * сетка не могла ни остановить машину, ни передать нагрузку вглубь кузова: вмятину рисовал
 * кинематический «толчок» узлов. С этим масштабом пластическая сила пакета балок поперёк
 * кузова (k·yieldDist·число балок ≈ 6e5·10) соответствует кривой «сила–смятие».
 */
export const BEAM_FORCE_SCALE = 400;
/**
 * Упругий диапазон балки (yieldDist) в мешах был ~0.5 px на балку длиной ~5 px — это 10% деформации,
 * тогда как реальная сталь течёт при долях процента. Из-за этого вмятина почти целиком «пружинила»
 * назад при снятии нагрузки (до 45% на 50 км/ч). Сокращаем упругий диапазон, сохраняя силу текучести
 * k·yield (жёсткость растёт во столько же раз): металл сминается, а не отскакивает.
 */
const YIELD_RANGE_SCALE = 0.25;
/** Демпфирование балок растёт как sqrt(k): сохраняет коэффициент демпфирования ζ (повышено для отсечения желейного звона металла). */
const BEAM_DAMP_SCALE = Math.sqrt(BEAM_FORCE_SCALE / YIELD_RANGE_SCALE) * 7.5;
/** Версия шкалы сил (для миграции старых сохранённых сеток). */
const FORCE_SCALE_VERSION = 3;
/** Скорость пластического течения (1/с): возврат к пределу текучести за ~1/RATE секунд. */
const PLASTIC_RATE = 700;
/** Упрочнение смятого металла: предел текучести ×(1+HARDENING) при полном складывании балки. */
const PLASTIC_HARDENING = 3.0;
/** Минимальная доля исходной длины, до которой балка может быть смята пластически (дальше — «блок»). */
const MIN_REST_FRACTION = 0.14;
/**
 * Текучесть на растяжение: порог выше, чем на сжатие (листовой металл вытягивается тяжелее, чем
 * складывается), с упрочнением и потолком удлинения. Без неё при ударе половиной кузова балка
 * поперёк бампера тащила дальний угол назад упругой силой, и «неударенная» сторона мялась так же
 * глубоко, как ударенная.
 */
const TENSION_YIELD_MULT = 1.15;
const TENSION_HARDENING = 2.5;
const MAX_STRETCH_FRACTION = 0.55;
/** Трение металла о стену: узлы в контакте не скользят вдоль неё, пока хватает нормального импульса. */
const WALL_FRICTION = 0.6;
const STABLE_DT_SAFETY = 0.25;
/**
 * XPBD целевой шаг подшага (720 Гц): безусловно устойчив при любых жёсткостях
 * благодаря compliance α = 1/(k·h²), поэтому вместо 163–188 явных подшагов
 * хватает 12 симметричных (прямой/обратный проход Гаусса–Зейделя) на 60 FPS.
 */
const XPBD_TARGET_SUB_DT = 1 / 720;
const XPBD_MIN_SUBSTEPS = 2;
const XPBD_MAX_SUBSTEPS = 32;
/** Максимальный коэффициент затухания по Рэлею для жёсткого листа металла (ζ ≤ 1.4). */
const XPBD_MAX_RAYLEIGH_ZETA = 1.4;
/** Доля начального смятия (зона сминаемого короба/лонжерона) до старта упрочнения гармошки. */
const BUCKLING_PLATEAU_FRAC = 0.22;
/** Реалистичные пороги разрушения по относительной деформации и смятию в блок. */
const LATCH_BREAK_STRAIN = 0.34;
const LATCH_CRUSH_BREAK_RATIO = 0.68;
const MOUNT_BREAK_STRAIN = 0.55;
const MOUNT_CRUSH_BREAK_RATIO = 0.65;
const STRUCT_BREAK_STRAIN = 0.65;
/** Внутреннее трение материала (множитель скорости за 1/60 с: критическое затухание, исключающее желейную болтанку). */
const NODE_DRAG_PER_FRAME = 0.72;
/** Скорость узла (px/s), ниже которой релаксация после удара считается завершённой. */
const RELAX_SETTLED_SPEED = 0.5;
/** Доля скорости удара, с которой концы кузова продолжают лететь мимо остановленной середины. */
const INERTIA_WHIP = 0.55;
/** Во сколько раз порванная балка может удлиниться, прежде чем снова удерживает узел. */
const TORN_MAX_LENGTH = 1.6;
/** Предел реакции оболочки, передаваемой на кузов (чтобы не «выстрелить» машину). */
const MAX_SHELL_REACTION = 1_200_000;

const DAMAGE_SYNC_KEYS = [
  'frontCrumple', 'rearCrumple', 'leftDent', 'rightDent',
  'frontLeftDent', 'frontRightDent', 'rearLeftDent', 'rearRightDent',
  'wheelRubResistance', 'steeringDrift', 'frameBentAngle'
] as const;

const enum BeamTypeCode {
  Structural = 0,
  Chassis = 1,
  Cross = 2,
  Support = 3,
  Latch = 4
}

const enum PartTagCode {
  None = 0,
  EngineMount = 1,
  Other = 2
}

interface NodeBeamWorkspace {
  nodeCap: number;
  beamCap: number;
  nOrigX: Float64Array;
  nOrigY: Float64Array;
  nX: Float64Array;
  nY: Float64Array;
  nPrevX: Float64Array;
  nPrevY: Float64Array;
  nVx: Float64Array;
  nVy: Float64Array;
  nInvMass: Float64Array;
  nMass: Float64Array;
  nPlastic: Float64Array;
  nFixed: Uint8Array;
  nFrameW: Float64Array;
  nIsEngine: Uint8Array;
  bA: Int32Array;
  bB: Int32Array;
  bOrigLen: Float64Array;
  bRestLen: Float64Array;
  bFloorLen: Float64Array;
  bMaxRest: Float64Array;
  bSpring: Float64Array;
  bAlpha: Float64Array;
  bGamma: Float64Array;
  bYield: Float64Array;
  bBreak: Float64Array;
  bPlastic: Float64Array;
  bStress: Float64Array;
  bType: Uint8Array;
  bPart: Uint8Array;
  bBroken: Uint8Array;
  bTouchCount: Uint8Array;
}

const ws: NodeBeamWorkspace = {
  nodeCap: 0,
  beamCap: 0,
  nOrigX: new Float64Array(0),
  nOrigY: new Float64Array(0),
  nX: new Float64Array(0),
  nY: new Float64Array(0),
  nPrevX: new Float64Array(0),
  nPrevY: new Float64Array(0),
  nVx: new Float64Array(0),
  nVy: new Float64Array(0),
  nInvMass: new Float64Array(0),
  nMass: new Float64Array(0),
  nPlastic: new Float64Array(0),
  nFixed: new Uint8Array(0),
  nFrameW: new Float64Array(0),
  nIsEngine: new Uint8Array(0),
  bA: new Int32Array(0),
  bB: new Int32Array(0),
  bOrigLen: new Float64Array(0),
  bRestLen: new Float64Array(0),
  bFloorLen: new Float64Array(0),
  bMaxRest: new Float64Array(0),
  bSpring: new Float64Array(0),
  bAlpha: new Float64Array(0),
  bGamma: new Float64Array(0),
  bYield: new Float64Array(0),
  bBreak: new Float64Array(0),
  bPlastic: new Float64Array(0),
  bStress: new Float64Array(0),
  bType: new Uint8Array(0),
  bPart: new Uint8Array(0),
  bBroken: new Uint8Array(0),
  bTouchCount: new Uint8Array(0)
};

function ensureWorkspace(nodeCount: number, beamCount: number): void {
  if (nodeCount > ws.nodeCap) {
    const cap = Math.max(64, nodeCount * 2);
    ws.nodeCap = cap;
    ws.nOrigX = new Float64Array(cap);
    ws.nOrigY = new Float64Array(cap);
    ws.nX = new Float64Array(cap);
    ws.nY = new Float64Array(cap);
    ws.nPrevX = new Float64Array(cap);
    ws.nPrevY = new Float64Array(cap);
    ws.nVx = new Float64Array(cap);
    ws.nVy = new Float64Array(cap);
    ws.nInvMass = new Float64Array(cap);
    ws.nMass = new Float64Array(cap);
    ws.nPlastic = new Float64Array(cap);
    ws.nFixed = new Uint8Array(cap);
    ws.nFrameW = new Float64Array(cap);
    ws.nIsEngine = new Uint8Array(cap);
  }
  if (beamCount > ws.beamCap) {
    const cap = Math.max(128, beamCount * 2);
    ws.beamCap = cap;
    ws.bA = new Int32Array(cap);
    ws.bB = new Int32Array(cap);
    ws.bOrigLen = new Float64Array(cap);
    ws.bRestLen = new Float64Array(cap);
    ws.bFloorLen = new Float64Array(cap);
    ws.bMaxRest = new Float64Array(cap);
    ws.bSpring = new Float64Array(cap);
    ws.bAlpha = new Float64Array(cap);
    ws.bGamma = new Float64Array(cap);
    ws.bYield = new Float64Array(cap);
    ws.bBreak = new Float64Array(cap);
    ws.bPlastic = new Float64Array(cap);
    ws.bStress = new Float64Array(cap);
    ws.bType = new Uint8Array(cap);
    ws.bPart = new Uint8Array(cap);
    ws.bBroken = new Uint8Array(cap);
    ws.bTouchCount = new Uint8Array(cap);
  }
}

const preImpactDepthCache = new WeakMap<NodeBeamStructure, Float64Array>();

function getPreImpactDepths(system: NodeBeamStructure, nodeCount: number): Float64Array {
  let arr = preImpactDepthCache.get(system);
  if (!arr || arr.length < nodeCount) {
    arr = new Float64Array(nodeCount);
    preImpactDepthCache.set(system, arr);
  }
  return arr;
}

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
  // Жёсткого ядра нет: все узлы (включая тоннель кузова и ступицы) свободны, поэтому длинный
  // кузов может переломиться. Положение и угол машины выводятся из сетки (см. rebaseBodyFrame).
  const nodes: BeamNode[] = def.nodes.map((nt) => {
    const lx = nt.xFrac * length + (nt.xOffset || 0);
    const ly = nt.yFrac * width + (nt.yOffset || 0);
    const nodeMass = totalMass * (nt.massFrac || (1 / def.nodes.length));
    const isCore = nt.group === 'chassis_core';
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
      isFixed: false,
      isCore,
      name: nt.name
    };
  });
  // Добавляем четыре ступицы колёс как обычные свободные узлы. Это реальные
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
      isFixed: false,
      isCore: true,
      name: w.name
    });
  }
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
    if (n.isCore) coreMass += n.mass;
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
      baseK = DEFAULT_K_CHASSIS * (def.chassisStiffness ?? 3);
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

    const springK = (bt.spring !== undefined ? bt.spring : baseK) * springScale * engMountKMult * BEAM_FORCE_SCALE / YIELD_RANGE_SCALE;
    const dampC = (bt.damp !== undefined ? bt.damp : baseC) * dampScale * engMountDampMult * BEAM_DAMP_SCALE;
    const yieldDistance = (bt.yieldDist !== undefined ? bt.yieldDist : baseYield) * yieldScale * (isEngMount ? Math.min(1.3, 0.9 + engMountBreakMult * 0.25) : 1.0) * YIELD_RANGE_SCALE;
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
      .filter(o => !o.n.isCore && o.n.group !== 'wheel')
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
        spring: DEFAULT_K_STRUCTURAL * 1.4 * springScale * BEAM_FORCE_SCALE / YIELD_RANGE_SCALE,
        damp: DEFAULT_C_STRUCTURAL * 1.4 * dampScale * BEAM_DAMP_SCALE,
        yieldDist: 0.45 * yieldScale * YIELD_RANGE_SCALE,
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
    forceScaleVersion: FORCE_SCALE_VERSION,
    stableDt: computeStableDt(nodes, beams),
    coreMass,
    totalNodeMass,
    nodeInertia,
    comX,
    comY,
    fixedNodeCount: 0,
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
    if (n.isCore) coreMass += n.mass;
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

    b.spring = baseK * springScale * resolved.effectiveMountStiffness * BEAM_FORCE_SCALE / YIELD_RANGE_SCALE;
    b.damp = baseC * dampScale * Math.sqrt(resolved.effectiveMountStiffness) * BEAM_DAMP_SCALE;
    b.yieldDist = baseYield * yieldScale * Math.min(1.3, 0.9 + resolved.effectiveMountBreak * 0.25) * YIELD_RANGE_SCALE;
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
  nb.stableDt = computeStableDt(nb.nodes, nb.beams);
  nb.needsSync = true;
}

/**
 * Максимальный устойчивый подшаг явного интегратора. Оценка Гершгорина для обобщённой матрицы
 * жёсткости: λmax ≤ max_i Σ_j k_ij·(1/m_i + 1/m_j); для демпфирования — аналогично с c.
 * Раньше шаг был фиксирован (3 подшага), что при реальных жёсткостях неустойчиво.
 */
function computeStableDt(nodes: BeamNode[], beams: BeamLink[]): number {
  const kSum = new Float64Array(nodes.length);
  for (const b of beams) {
    const nA = nodes[b.nodeA];
    const nB = nodes[b.nodeB];
    if (!nA || !nB) continue;
    const iA = nA.isFixed ? 0 : 1 / Math.max(10, nA.mass);
    const iB = nB.isFixed ? 0 : 1 / Math.max(10, nB.mass);
    const s = iA + iB;
    kSum[b.nodeA] += b.spring * s;
    kSum[b.nodeB] += b.spring * s;
  }
  let kMax = 1;
  for (let i = 0; i < nodes.length; i++) {
    if (kSum[i] > kMax) kMax = kSum[i];
  }
  // Демпфирование в шаг не входит: оно применяется неявно на уровне скоростей (см.
  // integrateStructure, шаг 3б) и устойчиво при любом шаге. Раньше сюда входило условие
  // 0.6/cMax (cMax выросло в BEAM_DAMP_SCALE раз): шаг сжимался до ~15-20 мкс, тогда как
  // жёсткость допускает ~400 мкс, то есть каждый удар считался в ~25 раз дороже нужного.
  return STABLE_DT_SAFETY * 1.1 / Math.sqrt(kMax);
}

/** Переводит сохранённую сетку со старой шкалой сил на новую, не теряя накопленной деформации. */
function migrateForceScale(system: NodeBeamStructure): void {
  if ((system.forceScaleVersion ?? 1) >= FORCE_SCALE_VERSION) return;
  // v1 → текущая шкала. (v2 существовала только в разработке: у неё жёсткость/текучесть
  // отличались от v1 только на множитель YIELD_RANGE_SCALE.)
  const ver = system.forceScaleVersion ?? 1;
  for (const b of system.beams) {
    if (ver < 2) {
      b.spring *= BEAM_FORCE_SCALE / YIELD_RANGE_SCALE;
      b.damp *= BEAM_DAMP_SCALE;
      b.yieldDist *= YIELD_RANGE_SCALE;
    } else {
      b.spring /= YIELD_RANGE_SCALE;
      b.damp *= Math.sqrt(1 / YIELD_RANGE_SCALE);
      b.yieldDist *= YIELD_RANGE_SCALE;
    }
  }
  system.forceScaleVersion = FORCE_SCALE_VERSION;
  system.stableDt = computeStableDt(system.nodes, system.beams);
  system.needsSync = true;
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
  if (!Number.isFinite(system.stableDt as number) || (system.stableDt as number) <= 0) {
    system.stableDt = computeStableDt(nodes, system.beams);
  }
  if (!Number.isFinite(system.stableDt as number) || (system.stableDt as number) <= 0) {
    system.stableDt = 0.001;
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
  if (
    existing &&
    (existing as any)._verified &&
    existing.forceScaleVersion === FORCE_SCALE_VERSION &&
    existing.stableDt &&
    existing.stableDt > 0
  ) {
    return existing;
  }
  const meshOutdated = !!existing && (
    !Array.isArray(existing.nodes) ||
    !existing.nodes.some(n => n.group === 'wheel')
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
  migrateForceScale(dmg.nodeBeam);
  // Сетки из старых сохранений имели приваренные узлы.
  for (const n of dmg.nodeBeam.nodes) n.isFixed = false;
  dmg.nodeBeam.fixedNodeCount = 0;
  // Пересчёт, а не только «если нет»: у сохранённых и сетевых сеток здесь лежит шаг по старой формуле
  // (с демпфированием, ~20 мкс), и они бы продолжали считаться в ~5 раз дороже.
  dmg.nodeBeam.stableDt = computeStableDt(dmg.nodeBeam.nodes, dmg.nodeBeam.beams);
  sanitizeNodeBeamSystem(dmg.nodeBeam);
  (dmg.nodeBeam as any)._verified = true;
  return dmg.nodeBeam;
}

/**
 * Упор глубины вмятины: узлы зоны контакта не могут уйти вглубь кузова дальше, чем разрешает
 * энергетическая модель (damageModel.crushFromEnergy). Без него импульс + многокадровое сжатие
 * продавливали узлы в 2-4 раза глубже расчётной вмятины.
 */
function enforceCrushLimitSoA(
  system: NodeBeamStructure,
  nodeCount: number,
  zeroVel: boolean
): void {
  const lim = system.crushLimit;
  if (!lim) return;
  const { nOrigX, nOrigY, nX, nY, nVx, nVy, nFixed } = ws;
  const prior = getPreImpactDepths(system, nodeCount);
  const { cx, cy, dirX, dirY, radius, depth: limDepth } = lim;
  const radiusSq = radius * radius;
  for (let i = 0; i < nodeCount; i++) {
    if (nFixed[i]) continue;
    const rx = nOrigX[i] - cx;
    const ry = nOrigY[i] - cy;
    if (rx * rx + ry * ry > radiusSq) continue;
    const depth = (nX[i] - nOrigX[i]) * dirX + (nY[i] - nOrigY[i]) * dirY;
    const priorDepth = prior[i];
    const effectiveLimit = limDepth > priorDepth ? limDepth : priorDepth;
    if (depth > effectiveLimit) {
      const excess = depth - effectiveLimit;
      nX[i] -= dirX * excess;
      nY[i] -= dirY * excess;
      if (zeroVel) {
        const vIn = nVx[i] * dirX + nVy[i] * dirY;
        if (vIn > 0) {
          nVx[i] -= vIn * dirX;
          nVy[i] -= vIn * dirY;
        }
      }
    }
  }
}


// ============================================================================
// КОНТАКТ С ПРЕПЯТСТВИЕМ
// ============================================================================

/**
 * Начинает контакт: фиксирует геометрию препятствия в системе координат кузова.
 * Повторный вызов в течение того же удара (та же нормаль и пятно) геометрию не сбрасывает —
 * иначе ход смятия «обнулялся» бы посреди удара.
 */
function beginContact(
  system: NodeBeamStructure,
  car: Vehicle,
  dirX: number,
  dirY: number,
  localContactX: number,
  localContactY: number,
  widthPxOrNarrow: number | boolean,
  contactWidthPx?: number
): void {
  const widthPx = typeof widthPxOrNarrow === 'number'
    ? widthPxOrNarrow
    : (typeof contactWidthPx === 'number' ? contactWidthPx : (widthPxOrNarrow ? 6.5 : car.width));

  const lat0 = -localContactX * dirY + localContactY * dirX;
  const prev = system.contact;
  if (
    prev &&
    car.activeCrumple && car.activeCrumple.timer > 0 &&
    prev.dirX * dirX + prev.dirY * dirY > 0.90 &&
    Math.abs(prev.lat0 - lat0) < 3.0 &&
    Math.abs(prev.half * 2 - widthPx) < 2.0
  ) {
    return;
  }

  const half = Math.max(1.5, widthPx * 0.5);
  const reach = half + Math.max(2.0, Math.min(4.0, half * 0.45));
  const nodes = system.nodes;

  // Record pre-impact depth in WeakMap cache to prevent subsequent crashes from popping out old dents
  const prior = getPreImpactDepths(system, nodes.length);
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    const curDep = (n.x - n.origX) * dirX + (n.y - n.origY) * dirY;
    prior[i] = curDep > 0 ? curDep : 0;
  }

  let plane0 = Infinity;
  for (let pass = 0; pass < 3 && !isFinite(plane0); pass++) {
    const passReach = pass === 0 ? reach : (pass === 1 ? reach * 1.75 : Infinity);
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (n.isFixed) continue;
      const l = -n.x * dirY + n.y * dirX;
      if (Math.abs(l - lat0) > passReach) continue;
      const h = n.x * dirX + n.y * dirY;
      if (h < plane0) plane0 = h;
    }
  }
  if (!isFinite(plane0)) plane0 = 0;

  let depth0 = 0;
  const depthLatReach = half + 2.5;
  const depthBackReach = plane0 + half + 6.0;
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (n.isFixed) continue;
    const l = -n.x * dirY + n.y * dirX;
    if (Math.abs(l - lat0) > depthLatReach) continue;
    const h = n.x * dirX + n.y * dirY;
    if (h > depthBackReach) continue;
    const dep = (n.x - n.origX) * dirX + (n.y - n.origY) * dirY;
    if (dep > depth0) depth0 = dep;
  }

  system.contact = { dirX, dirY, plane0, lat0, half, narrow: widthPx < car.width * 0.38, depth0, pen: 0 };
  system.isSleeping = false;
  system.activeTimer = Math.max(system.activeTimer || 0, 0.5);
}

/**
 * Односторонняя связь «препятствие»: универсальный физический профиль контакта.
 * Препятствие описывается непрерывным геометрическим контуром контактной грани шириной 2*half
 * со скруглением кромок R = min(half, 4.5).
 * - Узкий столб/дерево (half = 1.5..3.5 px): flatHalf = 0, R = half — чистый цилиндр/окружность.
 * - Широкая стена или бампер (half = 10..25 px): центральная часть плоская, кромки плавно скруглены.
 * Единая физическая модель, не зависящая от типа или названия объекта.
 */
function enforceContactSoA(
  system: NodeBeamStructure,
  nodeCount: number,
  pen: number,
  penRate: number,
  subDt: number,
  halfL: number,
  halfW: number,
  applyVelocityAndFriction: boolean
): number {
  const ct = system.contact;
  if (!ct) return 0;
  const { nOrigX, nOrigY, nX, nY, nVx, nVy, nInvMass, nMass, nFixed } = ws;
  const { dirX, dirY, plane0, lat0, half, narrow } = ct;
  let reaction = 0;

  const planeH = plane0 + pen;
  const R = Math.max(1.0, Math.min(half, 4.5));
  const RSq = R * R;
  const flatHalf = Math.max(0, half - R);
  const maxRestSpan = (Math.abs(dirX) * halfL + Math.abs(dirY) * halfW) * 1.15;
  const invSubDt = 1 / subDt;

  // Center of circular obstacle / shoulder in local body frame for narrow poles and trees
  const cH = planeH - R;
  const cX = dirX * cH - dirY * lat0;
  const cY = dirY * cH + dirX * lat0;

  const applyNodeVelFriction = (
    idx: number,
    nx: number,
    ny: number,
    nh: number,
    corr: number,
    fricScale: number
  ) => {
    if (!applyVelocityAndFriction || nFixed[idx]) return;
    const vx = nVx[idx];
    const vy = nVy[idx];
    const vn = vx * nx + vy * ny;
    const targetVn = penRate * Math.max(0, nh);
    let dvN = corr * invSubDt * 0.5;
    let nvx = vx;
    let nvy = vy;

    if (vn < targetVn) {
      const dv = targetVn - vn;
      nvx += nx * dv;
      nvy += ny * dv;
      reaction += nMass[idx] * dv * invSubDt;
      if (dv > dvN) dvN = dv;
    }

    const nTanX = -ny;
    const nTanY = nx;
    const vt = nvx * nTanX + nvy * nTanY;
    const maxDvT = WALL_FRICTION * fricScale * dvN;
    const absVt = vt < 0 ? -vt : vt;
    const dvT = absVt < maxDvT ? absVt : maxDvT;
    if (dvT > 0) {
      const sgn = vt > 0 ? -1 : 1;
      nvx += nTanX * sgn * dvT;
      nvy += nTanY * sgn * dvT;
    }
    nVx[idx] = nvx;
    nVy[idx] = nvy;
  };

  if (narrow) {
    // Pass 1: 2D solid circle vs nodes (allows flanks/wings to wrap >90 deg around pole/trunk)
    for (let i = 0; i < nodeCount; i++) {
      if (nFixed[i]) continue;
      const restAhead = (nOrigX[i] * dirX + nOrigY[i] * dirY) - plane0;
      if (restAhead > maxRestSpan) continue;

      const xi = nX[i];
      const yi = nY[i];
      const dx = xi - cX;
      const dy = yi - cY;
      const dh = dx * dirX + dy * dirY;
      const dl = -dx * dirY + dy * dirX;
      const dSq = dx * dx + dy * dy;

      const origL = -nOrigX[i] * dirY + nOrigY[i] * dirX;
      const origDirectlyInFront = Math.abs(origL - lat0) < R * 0.90 && restAhead < R * 1.45;

      let nx = 0;
      let ny = 0;
      let corr = 0;
      let nh = 1.0;

      if (dSq < RSq) {
        if (dh < -R * 0.35 && origDirectlyInFront) {
          // Direct front node drifted behind circle centerline: push cleanly to front arc
          const clampedDl = Math.max(-R * 0.95, Math.min(R * 0.95, dl));
          const radTerm = Math.sqrt(Math.max(1e-6, RSq - clampedDl * clampedDl));
          const hSurf = planeH - (R - radTerm);
          const h = xi * dirX + yi * dirY;
          corr = Math.max(0, hSurf - h);
          nh = radTerm / R;
          const nl = clampedDl / R;
          nx = dirX * nh - dirY * nl;
          ny = dirY * nh + dirX * nl;
        } else if (dSq > 1e-8) {
          const dist = Math.sqrt(dSq);
          nx = dx / dist;
          ny = dy / dist;
          nh = nx * dirX + ny * dirY;
          corr = R - dist;
        } else {
          nx = dirX;
          ny = dirY;
          nh = 1.0;
          corr = R;
        }
      } else if (origDirectlyInFront && dh < 0 && Math.abs(dl) < R * 0.90) {
        const radTerm = Math.sqrt(Math.max(0, RSq - dl * dl));
        const hSurf = planeH - (R - radTerm);
        const h = xi * dirX + yi * dirY;
        if (h < hSurf) {
          corr = hSurf - h;
          nh = radTerm / R;
          const nl = dl / R;
          nx = dirX * nh - dirY * nl;
          ny = dirY * nh + dirX * nl;
        }
      }

      if (corr <= 0) continue;
      nX[i] = xi + nx * corr;
      nY[i] = yi + ny * corr;
      const fricScale = nh > 0.55 ? 1.0 : Math.max(0.18, Math.max(0, nh) * 0.8);
      applyNodeVelFriction(i, nx, ny, nh, corr, fricScale);
    }

    // Pass 2: 2D solid circle vs perimeter skin segments so narrow poles/trees cannot slip between vertices
    const perimCount = Math.min(nodeCount, system.perimeterCount || 16);
    if (perimCount >= 8) {
      for (let i = 0; i < perimCount; i++) {
        const a = i;
        const b = (i + 1) % perimCount;
        if (nFixed[a] && nFixed[b]) continue;
        const restA = (nOrigX[a] * dirX + nOrigY[a] * dirY) - plane0;
        const restB = (nOrigX[b] * dirX + nOrigY[b] * dirY) - plane0;
        if (restA > maxRestSpan && restB > maxRestSpan) continue;

        const ax = nX[a];
        const ay = nY[a];
        const abx = nX[b] - ax;
        const aby = nY[b] - ay;
        const lenSq = abx * abx + aby * aby;
        if (lenSq < 1e-6) continue;
        const t = Math.max(0, Math.min(1, ((cX - ax) * abx + (cY - ay) * aby) / lenSq));
        if (t <= 0.02 || t >= 0.98) continue;

        const qx = ax + t * abx - cX;
        const qy = ay + t * aby - cY;
        const dSq = qx * qx + qy * qy;
        if (dSq >= RSq) continue;

        const dist = dSq > 1e-8 ? Math.sqrt(dSq) : 0;
        let nx = dist > 0 ? qx / dist : dirX;
        let ny = dist > 0 ? qy / dist : dirY;
        let nh = nx * dirX + ny * dirY;
        const avgRest = 0.5 * (restA + restB);
        if (nh < -0.35 && avgRest < R * 1.6) {
          nx = dirX;
          ny = dirY;
          nh = 1.0;
        }
        const corr = R - dist;
        const b0 = 1 - t;
        const b1 = t;
        const w0 = nFixed[a] ? 0 : nInvMass[a] * b0;
        const w1 = nFixed[b] ? 0 : nInvMass[b] * b1;
        const denom = b0 * w0 + b1 * w1;
        if (denom <= 1e-9) continue;
        const k = corr / denom;
        if (!nFixed[a]) {
          nX[a] += nx * k * w0;
          nY[a] += ny * k * w0;
          applyNodeVelFriction(a, nx, ny, nh, k * w0, 0.35);
        }
        if (!nFixed[b]) {
          nX[b] += nx * k * w1;
          nY[b] += ny * k * w1;
          applyNodeVelFriction(b, nx, ny, nh, k * w1, 0.35);
        }
      }
    }
    return reaction;
  }

  for (let i = 0; i < nodeCount; i++) {
    if (nFixed[i]) continue;
    const restAhead = (nOrigX[i] * dirX + nOrigY[i] * dirY) - plane0;
    if (restAhead > maxRestSpan) continue;

    const xi = nX[i];
    const yi = nY[i];
    const h = xi * dirX + yi * dirY;
    const l = -xi * dirY + yi * dirX;

    let lCore = l;
    const lMin = lat0 - flatHalf;
    const lMax = lat0 + flatHalf;
    if (lCore < lMin) lCore = lMin;
    else if (lCore > lMax) lCore = lMax;
    const dl = l - lCore;
    const dlSq = dl * dl;
    if (dlSq >= RSq) continue;

    let hSurf = planeH;
    let nh = 1.0;
    let nl = 0.0;
    if (dlSq > 1e-8) {
      const radTerm = Math.sqrt(RSq - dlSq);
      hSurf = planeH - (R - radTerm);
      nh = radTerm / R;
      nl = dl / R;
    }

    if (h >= hSurf) continue;

    const corr = hSurf - h;
    const nNormX = dirX * nh - dirY * nl;
    const nNormY = dirY * nh + dirX * nl;

    nX[i] = xi + nNormX * corr;
    nY[i] = yi + nNormY * corr;

    applyNodeVelFriction(i, nNormX, nNormY, nh, corr, 1.0);
  }

  return reaction;
}

// ============================================================================
// ИНТЕГРАТОР
// ============================================================================

/**
 * Отделяет жёсткое движение сетки от её деформации (взвешенный 2D Procrustes). Узлов-якорей нет:
 * положение кузова выводится из самих узлов. Смятые узлы получают малый вес.
 *
 * Без контакта жёсткое движение переносится на машину (мировые координаты узлов не меняются).
 * Пока препятствие давит, положением машины управляет импульсная физика (physics.ts), поэтому
 * движение только вычитается из сетки, а вес смещён к дальним от удара узлам. Иначе ход смятия
 * считался бы дважды: и отъездом машины, и вмятиной.
 * Жёсткая составляющая скоростей отбрасывается: импульс машины уже считает physics.ts.
 */
function rebaseBodyFrame(system: NodeBeamStructure, car: Vehicle, nodeCount: number): void {
  const { nOrigX, nOrigY, nX, nY, nVx, nVy, nMass, nPlastic } = ws;
  const ct = system.contact;
  const hitX = ct ? ct.dirX * ct.plane0 - ct.dirY * ct.lat0 : 0;
  const hitY = ct ? ct.dirY * ct.plane0 + ct.dirX * ct.lat0 : 0;
  const reach = Math.max(8, car.length * 0.5);
  let sw = 0, ox = 0, oy = 0, cx = 0, cy = 0, vx = 0, vy = 0;
  for (let i = 0; i < nodeCount; i++) {
    const k = 1 + 3 * nPlastic[i];
    let w = nMass[i] / (k * k);
    if (ct) {
      const far = Math.min(1, Math.hypot(nOrigX[i] - hitX, nOrigY[i] - hitY) / reach);
      w *= 0.02 + far * far * far * far;
    }
    ws.nFrameW[i] = w;
    sw += w;
    ox += w * nOrigX[i];
    oy += w * nOrigY[i];
    cx += w * nX[i];
    cy += w * nY[i];
    vx += w * nVx[i];
    vy += w * nVy[i];
  }
  if (!(sw > 0)) return;
  ox /= sw; oy /= sw; cx /= sw; cy /= sw; vx /= sw; vy /= sw;

  let dot = 0, cross = 0, spin = 0, inertia = 0;
  for (let i = 0; i < nodeCount; i++) {
    const w = ws.nFrameW[i];
    const px = nOrigX[i] - ox, py = nOrigY[i] - oy;
    const qx = nX[i] - cx, qy = nY[i] - cy;
    dot += w * (px * qx + py * qy);
    cross += w * (px * qy - py * qx);
    spin += w * (qx * (nVy[i] - vy) - qy * (nVx[i] - vx));
    inertia += w * (qx * qx + qy * qy);
  }
  const theta = Math.atan2(cross, dot);
  const omega = inertia > 0 ? spin / inertia : 0;
  if (!Number.isFinite(theta) || !Number.isFinite(cx + cy + omega)) return;

  const cos = Math.cos(theta);
  const sin = Math.sin(theta);
  for (let i = 0; i < nodeCount; i++) {
    const qx = nX[i] - cx, qy = nY[i] - cy;
    const rvx = nVx[i] - vx + omega * qy;
    const rvy = nVy[i] - vy - omega * qx;
    nX[i] = ox + qx * cos + qy * sin;
    nY[i] = oy - qx * sin + qy * cos;
    nVx[i] = rvx * cos + rvy * sin;
    nVy[i] = -rvx * sin + rvy * cos;
  }

  if (ct) return;

  // Сдвиг начала координат кузова в старой локальной системе
  const tx = cx - (ox * cos - oy * sin);
  const ty = cy - (ox * sin + oy * cos);
  const carCos = Math.cos(car.angle);
  const carSin = Math.sin(car.angle);
  car.x += tx * carCos - ty * carSin;
  car.y += tx * carSin + ty * carCos;
  car.angle += theta;

  // Упор вмятины задан в координатах кузова: переводим его в новую систему
  const lim = system.crushLimit;
  if (lim) {
    const dx = lim.dirX * cos + lim.dirY * sin;
    lim.dirY = -lim.dirX * sin + lim.dirY * cos;
    lim.dirX = dx;
  }
}

/**
 * Порванная балка кузова остаётся предельной связью: рваный металл висит на соседних узлах.
 * Без приваренного ядра узел с оборванными балками иначе улетал бы от машины на десятки px.
 */
function holdTornBeam(bi: number): void {
  const { nX, nY, nInvMass, bA, bB, bOrigLen, bRestLen, bType, bPart } = ws;
  if (bPart[bi] !== PartTagCode.None || bType[bi] === BeamTypeCode.Latch || bType[bi] === BeamTypeCode.Support) return;
  const a = bA[bi];
  const c = bB[bi];
  const wSum = nInvMass[a] + nInvMass[c];
  if (!(wSum > 0)) return;
  const dx = nX[c] - nX[a];
  const dy = nY[c] - nY[a];
  const dist = Math.hypot(dx, dy);
  const maxLen = Math.max(bOrigLen[bi], bRestLen[bi]) * TORN_MAX_LENGTH;
  if (!(dist > maxLen)) return;
  const k = (dist - maxLen) / (dist * wSum);
  nX[a] += dx * k * nInvMass[a];
  nY[a] += dy * k * nInvMass[a];
  nX[c] -= dx * k * nInvMass[c];
  nY[c] -= dy * k * nInvMass[c];
}

/**
 * Ядро солвера: zero-allocation SoA XPBD (Macklin 2016) с упругопластическим
 * смятием, реалистичной кривой выпучивания (плато короба → упрочнение гармошки),
 * симметричным чередующимся проходом Гаусса–Зейделя, двусторонней связью с ядром
 * и разрушением по относительной деформации и предельному сжатию.
 */
function integrateStructure(
  system: NodeBeamStructure,
  car: Vehicle,
  dt: number,
  pen0: number,
  pen1: number,
  accelX: number,
  accelY: number
): number {
  const nodes = system.nodes;
  const beams = system.beams;
  const nodeCount = nodes.length;
  const beamCount = beams.length;

  ensureWorkspace(nodeCount, beamCount);
  const {
    nOrigX, nOrigY, nX, nY, nPrevX, nPrevY, nVx, nVy,
    nInvMass, nMass, nPlastic, nFixed, nIsEngine,
    bA, bB, bOrigLen, bRestLen, bFloorLen, bMaxRest,
    bSpring, bAlpha, bGamma, bYield, bBreak, bPlastic, bStress,
    bType, bPart, bBroken, bTouchCount
  } = ws;

  const clampedDt = Math.max(0.0005, Math.min(0.05, dt));
  let subSteps = Math.ceil(clampedDt / XPBD_TARGET_SUB_DT);
  if (subSteps < XPBD_MIN_SUBSTEPS) subSteps = XPBD_MIN_SUBSTEPS;
  if (subSteps > XPBD_MAX_SUBSTEPS) subSteps = XPBD_MAX_SUBSTEPS;
  // Чётное число подшагов для чередующегося прямого/обратного прохода (без перекоса Л/П)
  if ((subSteps & 1) === 1 && subSteps < XPBD_MAX_SUBSTEPS) subSteps++;

  const subDt = clampedDt / subSteps;
  const invSubDt = 1 / subDt;
  const subDtSq = subDt * subDt;
  const invSubDtSq = 1 / subDtSq;
  const penRate = (pen1 - pen0) / clampedDt;
  const halfL = car.length * 0.5;
  const halfW = car.width * 0.5;
  const drag = Math.pow(NODE_DRAG_PER_FRAME, subDt * 60);
  const plasticRelax = 1 - Math.exp(-PLASTIC_RATE * subDt);
  const hasContact = !!system.contact;

  const comX = Number.isFinite(system.comX as number) ? (system.comX as number) : 0;
  const comY = Number.isFinite(system.comY as number) ? (system.comY as number) : 0;
  const engAx = clampFinite(-accelX * 0.35, -3500, 3500);
  const engAy = clampFinite(-accelY * 0.35, -3500, 3500);
  const narrowCt = system.contact?.narrow ? system.contact : null;
  const ctHitX = narrowCt ? narrowCt.dirX * narrowCt.plane0 - narrowCt.dirY * narrowCt.lat0 : 0;
  const ctHitY = narrowCt ? narrowCt.dirY * narrowCt.plane0 + narrowCt.dirX * narrowCt.lat0 : 0;
  const wrapAx = narrowCt ? clampFinite(-accelX * 0.42, -3000, 3000) * Math.abs(narrowCt.dirY) : 0;
  const wrapAy = narrowCt ? clampFinite(-accelY * 0.42, -3000, 3000) * Math.abs(narrowCt.dirY) : 0;

  // Scatter nodes -> SoA
  for (let i = 0; i < nodeCount; i++) {
    const n = nodes[i];
    const ox = n.origX;
    const oy = n.origY;
    const fixed = n.isFixed ? 1 : 0;
    nOrigX[i] = ox;
    nOrigY[i] = oy;
    nFixed[i] = fixed;
    nIsEngine[i] = n.group === 'engine' ? 1 : 0;
    const m = n.mass > 10 ? n.mass : 10;
    nMass[i] = m;
    nInvMass[i] = fixed ? 0 : 1 / m;
    nPlastic[i] = Number.isFinite(n.plasticStrain) ? n.plasticStrain : 0;
    if (fixed) {
      nX[i] = ox;
      nY[i] = oy;
      nVx[i] = 0;
      nVy[i] = 0;
    } else {
      nX[i] = Number.isFinite(n.x) ? n.x : ox;
      nY[i] = Number.isFinite(n.y) ? n.y : oy;
      nVx[i] = Number.isFinite(n.vx) ? n.vx : 0;
      nVy[i] = Number.isFinite(n.vy) ? n.vy : 0;
    }
  }

  // Scatter beams -> SoA + precompute XPBD compliance α and damping γ once per frame
  for (let bi = 0; bi < beamCount; bi++) {
    const b = beams[bi];
    const a = b.nodeA;
    const c = b.nodeB;
    bA[bi] = a;
    bB[bi] = c;
    const origL = b.origLength > 0.001 ? b.origLength : 0.001;
    bOrigLen[bi] = origL;
    bRestLen[bi] = Number.isFinite(b.restLength) ? b.restLength : origL;
    bFloorLen[bi] = origL * MIN_REST_FRACTION;
    bMaxRest[bi] = origL * (1 + MAX_STRETCH_FRACTION);
    const k = b.spring > 1 ? b.spring : 1;
    bSpring[bi] = k;
    bAlpha[bi] = 1 / (k * subDtSq);
    bYield[bi] = b.yieldDist;
    bBreak[bi] = b.breakDist;
    // Нормализуем знак сохранённой пластической деформации (>= 0)
    bPlastic[bi] = Number.isFinite(b.plasticDeform as number) ? Math.abs(b.plasticDeform as number) : 0;
    bStress[bi] = 0;
    const broken = b.broken || a < 0 || c < 0 || a >= nodeCount || c >= nodeCount ? 1 : 0;
    bBroken[bi] = broken;
    const bt = b.type;
    bType[bi] = bt === 'support' ? BeamTypeCode.Support
      : bt === 'latch' ? BeamTypeCode.Latch
      : bt === 'cross' ? BeamTypeCode.Cross
      : bt === 'chassis_rail' ? BeamTypeCode.Chassis
      : BeamTypeCode.Structural;
    const pt = b.partTag;
    bPart[bi] = pt === 'engine_mount' ? PartTagCode.EngineMount : (pt ? PartTagCode.Other : PartTagCode.None);

    if (!broken) {
      const wSum = nInvMass[a] + nInvMass[c];
      if (wSum > 0) {
        const effM = 1 / wSum;
        const cMax = 2 * Math.sqrt(k * effM) * XPBD_MAX_RAYLEIGH_ZETA;
        const cRaw = b.damp > 0 ? b.damp : 0;
        const cEff = cRaw < cMax ? cRaw : cMax;
        bGamma[bi] = cEff / (k * subDt);
      } else {
        bGamma[bi] = 0;
      }
    } else {
      bGamma[bi] = 0;
    }
    bTouchCount[bi] = 0;
  }

  let maxStress = 0;
  let plasticShiftTotal = 0;
  let contactForce = 0;
  let reactionFx = 0;
  let reactionFy = 0;
  let reactionTorque = 0;

  // XPBD substeps
  for (let step = 0; step < subSteps; step++) {
    // 1. Predict unconstrained positions
    for (let i = 0; i < nodeCount; i++) {
      if (nFixed[i]) {
        nPrevX[i] = nOrigX[i];
        nPrevY[i] = nOrigY[i];
        nX[i] = nOrigX[i];
        nY[i] = nOrigY[i];
        continue;
      }
      nPrevX[i] = nX[i];
      nPrevY[i] = nY[i];
      let vx = nVx[i] * drag;
      let vy = nVy[i] * drag;
      if (nIsEngine[i]) {
        vx += engAx * subDt;
        vy += engAy * subDt;
      } else if (narrowCt && (wrapAx !== 0 || wrapAy !== 0)) {
        const lever = Math.min(1, Math.hypot(nOrigX[i] - ctHitX, nOrigY[i] - ctHitY) / Math.max(10, halfL));
        if (lever > 0.2) {
          vx += wrapAx * lever * subDt;
          vy += wrapAy * lever * subDt;
        }
      }
      nVx[i] = vx;
      nVy[i] = vy;
      nX[i] += vx * subDt;
      nY[i] += vy * subDt;
    }

    // 2. Enforce obstacle position constraint before solving beams
    if (hasContact) {
      const pen = pen0 + (pen1 - pen0) * ((step + 1) / subSteps);
      enforceContactSoA(system, nodeCount, pen, penRate, subDt, halfL, halfW, false);
    }

    // 3. Alternating forward/reverse Gauss-Seidel XPBD beam constraints
    const forward = (step & 1) === 0;
    for (let iter = 0; iter < beamCount; iter++) {
      const bi = forward ? iter : (beamCount - 1 - iter);
      if (bBroken[bi]) {
        holdTornBeam(bi);
        continue;
      }

      const a = bA[bi];
      const c = bB[bi];
      const wA = nInvMass[a];
      const wB = nInvMass[c];
      const wSum = wA + wB;
      if (wSum <= 0) continue;

      const dx = nX[c] - nX[a];
      const dy = nY[c] - nY[a];
      const distSq = dx * dx + dy * dy;
      const curDist = distSq > 1e-8 ? Math.sqrt(distSq) : 0.0001;
      const dirX = dx / curDist;
      const dirY = dy / curDist;

      let restL = bRestLen[bi];
      const origL = bOrigLen[bi];
      const floorL = bFloorLen[bi];
      const typeCode = bType[bi];
      let delta = curDist - restL;

      if (typeCode === BeamTypeCode.Support && delta >= 0) continue;

      const stressRatio = (delta < 0 ? -delta : delta) / origL;
      bStress[bi] = stressRatio;
      if (stressRatio > maxStress) maxStress = stressRatio;

      // --- Реалистичная кривая смятия тонкостенной стали ---
      // Начальный участок (до BUCKLING_PLATEAU_FRAC) — плато сминаемого короба/лонжерона;
      // дальше — прогрессирующее упрочнение складок гармошки (u^1.5).
      const yBase = bYield[bi];
      if (delta < 0 && restL > floorL) {
        const span = origL - floorL;
        const crushFrac = span > 1e-4 ? Math.min(1, Math.max(0, (origL - restL) / span)) : 1;
        let hard = 1.0;
        if (crushFrac > BUCKLING_PLATEAU_FRAC) {
          const u = (crushFrac - BUCKLING_PLATEAU_FRAC) / (1 - BUCKLING_PLATEAU_FRAC);
          hard = 1 + PLASTIC_HARDENING * u * Math.sqrt(u);
        }
        const yEff = yBase * hard;
        if (-delta > yEff) {
          let shift = (delta + yEff) * plasticRelax; // < 0
          if (restL + shift < floorL) shift = floorL - restL;
          restL += shift;
          bRestLen[bi] = restL;
          const absShift = -shift;
          bPlastic[bi] += absShift;
          plasticShiftTotal += absShift;

          // Распределяем пластическую деформацию пропорционально смещению узлов
          const dAx = nX[a] - nOrigX[a];
          const dAy = nY[a] - nOrigY[a];
          const dBx = nX[c] - nOrigX[c];
          const dBy = nY[c] - nOrigY[c];
          const dispASq = dAx * dAx + dAy * dAy;
          const dispBSq = dBx * dBx + dBy * dBy;
          let shareA = 0.5;
          if (wA === 0) shareA = 0;
          else if (wB === 0) shareA = 1;
          else if (dispASq + dispBSq > 0.0025) {
            const dispA = Math.sqrt(dispASq);
            const dispB = Math.sqrt(dispBSq);
            shareA = dispA / (dispA + dispB);
            if (shareA < 0.15) shareA = 0.15;
            else if (shareA > 0.85) shareA = 0.85;
          }
          const shareB = wB === 0 ? 0 : (wA === 0 ? 1 : 1 - shareA);
          const strainAdd = (absShift / origL) * 3.6;
          if (wA > 0) {
            const p = nPlastic[a] + strainAdd * shareA;
            nPlastic[a] = p > 4.0 ? 4.0 : p;
          }
          if (wB > 0) {
            const p = nPlastic[c] + strainAdd * shareB;
            nPlastic[c] = p > 4.0 ? 4.0 : p;
          }
          delta = curDist - restL;
        }
      }

      // Пластическое вытягивание при растяжении (только для не смятых несущих балок)
      if (delta > 0 && typeCode !== BeamTypeCode.Latch && typeCode !== BeamTypeCode.Support && restL >= origL * 0.98) {
        const maxRest = bMaxRest[bi];
        if (restL < maxRest) {
          const stretched = Math.max(0, restL - origL) / (origL * MAX_STRETCH_FRACTION);
          const yT = yBase * TENSION_YIELD_MULT * (1 + TENSION_HARDENING * (stretched > 1 ? 1 : stretched));
          if (delta > yT) {
            let shift = (delta - yT) * plasticRelax;
            if (restL + shift > maxRest) shift = maxRest - restL;
            restL += shift;
            bRestLen[bi] = restL;
            bPlastic[bi] += shift;
            plasticShiftTotal += shift;
            delta = curDist - restL;
          }
        }
      }

      // --- Разрушение по относительной деформации и предельному сжатию (срез) ---
      const strainPos = delta / origL;
      const crushRatio = (origL - restL) / origL;
      const partCode = bPart[bi];
      let shouldBreak = delta > bBreak[bi];
      if (!shouldBreak) {
        if (typeCode === BeamTypeCode.Latch) {
          shouldBreak = strainPos > LATCH_BREAK_STRAIN || (crushRatio > LATCH_CRUSH_BREAK_RATIO && -delta > yBase * 0.6);
        } else if (partCode === PartTagCode.EngineMount) {
          shouldBreak = strainPos > MOUNT_BREAK_STRAIN || (crushRatio > MOUNT_CRUSH_BREAK_RATIO && -delta > yBase * 0.7);
        } else if (typeCode !== BeamTypeCode.Support) {
          shouldBreak = strainPos > STRUCT_BREAK_STRAIN;
        }
      }
      if (shouldBreak) {
        bBroken[bi] = 1;
        system.brokenBeamCount++;
        const bm = beams[bi];
        bm.broken = true;
        breakBeamPart(car, bm);
        continue;
      }

      // XPBD compliant position constraint with Rayleigh damping (Macklin 2016)
      const alphaTilde = bAlpha[bi];
      const gamma = bGamma[bi];
      const relPrev = (nX[c] - nPrevX[c] - (nX[a] - nPrevX[a])) * dirX
                    + (nY[c] - nPrevY[c] - (nY[a] - nPrevY[a])) * dirY;
      const denom = (1 + gamma) * wSum + alphaTilde;
      if (denom <= 1e-12) continue;

      const dLambda = -(delta + gamma * relPrev) / denom;
      const corrX = dirX * dLambda;
      const corrY = dirY * dLambda;

      if (wA > 0) {
        nX[a] -= wA * corrX;
        nY[a] -= wA * corrY;
      }
      if (wB > 0) {
        nX[c] += wB * corrX;
        nY[c] += wB * corrY;
      }

      // Двусторонняя реакция на закреплённые узлы жёсткого ядра
      if (wA === 0 || wB === 0) {
        const fScalar = dLambda * invSubDtSq;
        const fx = dirX * fScalar;
        const fy = dirY * fScalar;
        if (wA === 0) {
          reactionFx -= fx;
          reactionFy -= fy;
          reactionTorque += (nOrigX[a] - comX) * (-fy) - (nOrigY[a] - comY) * (-fx);
        }
        if (wB === 0) {
          reactionFx += fx;
          reactionFy += fy;
          reactionTorque += (nOrigX[c] - comX) * fy - (nOrigY[c] - comY) * fx;
        }
      }
      bTouchCount[bi] = 1;
    }

    // 4. Position-level crush limit before velocity update
    enforceCrushLimitSoA(system, nodeCount, false);

    // 5. Update velocities from XPBD position delta
    for (let i = 0; i < nodeCount; i++) {
      if (nFixed[i]) {
        nX[i] = nOrigX[i];
        nY[i] = nOrigY[i];
        nVx[i] = 0;
        nVy[i] = 0;
        continue;
      }
      const x = nX[i];
      const y = nY[i];
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        nX[i] = nOrigX[i];
        nY[i] = nOrigY[i];
        nVx[i] = 0;
        nVy[i] = 0;
        continue;
      }
      nVx[i] = (x - nPrevX[i]) * invSubDt;
      nVy[i] = (y - nPrevY[i]) * invSubDt;
    }

    // 6. Velocity-level contact impulse & Coulomb friction + crush limit velocity clamp
    if (hasContact) {
      const pen = pen0 + (pen1 - pen0) * ((step + 1) / subSteps);
      contactForce += enforceContactSoA(system, nodeCount, pen, penRate, subDt, halfL, halfW, true);
    }
    enforceCrushLimitSoA(system, nodeCount, true);
  }

  rebaseBodyFrame(system, car, nodeCount);

  // Gather nodes -> objects and compute render offsets
  let maxSpeedSq = 0;
  for (let i = 0; i < nodeCount; i++) {
    const n = nodes[i];
    const ox = nOrigX[i];
    const oy = nOrigY[i];
    let x = nX[i];
    let y = nY[i];
    let vx = nVx[i];
    let vy = nVy[i];
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(vx) || !Number.isFinite(vy)) {
      x = ox;
      y = oy;
      vx = 0;
      vy = 0;
    }
    n.x = x;
    n.y = y;
    n.vx = vx;
    n.vy = vy;
    n.plasticStrain = nPlastic[i];
    const totalOffsetX = x - ox;
    const totalOffsetY = y - oy;
    const pw = Math.min(1.0, nPlastic[i] * 0.4);
    n.localX = ox + totalOffsetX * pw;
    n.localY = oy + totalOffsetY * pw;
    n.offsetX = totalOffsetX;
    n.offsetY = totalOffsetY;
    n.elasticX = x - n.localX;
    n.elasticY = y - n.localY;
    const sp = vx * vx + vy * vy;
    if (sp > maxSpeedSq) maxSpeedSq = sp;
  }

  // Gather beams -> objects
  for (let bi = 0; bi < beamCount; bi++) {
    if (bBroken[bi] && !beams[bi].broken) {
      beams[bi].broken = true;
    }
    const b = beams[bi];
    b.restLength = bRestLen[bi];
    b.plasticDeform = bPlastic[bi];
    b.currentStress = bStress[bi];
  }

  system.maxStress = maxStress;
  system.totalPlasticDeform += plasticShiftTotal;
  system.lastContactForce = contactForce / subSteps;
  system.reactionFx = clampFinite(reactionFx / subSteps, -MAX_SHELL_REACTION, MAX_SHELL_REACTION);
  system.reactionFy = clampFinite(reactionFy / subSteps, -MAX_SHELL_REACTION, MAX_SHELL_REACTION);
  system.reactionTorque = clampFinite(reactionTorque / subSteps, -MAX_SHELL_REACTION * car.length, MAX_SHELL_REACTION * car.length);

  return Math.sqrt(maxSpeedSq);
}

function clampFinite(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return 0;
  return v < min ? min : v > max ? max : v;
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
    const minY = Math.min(nA?.origY ?? 0, nB?.origY ?? 3);
    const maxY = Math.max(nA?.origY ?? 0, nB?.origY ?? 3);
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
 * Шаг упругопластической физики узлов и балок. Спящая (неподвижная и не под нагрузкой)
 * сетка не интегрируется — при адаптивных подшагах это важно для сотен припаркованных машин.
 */
export function stepNodeBeamSimulation(
  system: NodeBeamStructure,
  dt: number,
  car: Vehicle,
  world?: GameWorld
): void {
  const nodes = system.nodes;
  const beams = system.beams;
  if (!nodes || nodes.length < 8 || !beams || beams.length < 6) return;

  // Удар закончился: препятствие отпускает кузов, сетка свободно релаксирует
  if (system.contact && !(car.activeCrumple && car.activeCrumple.timer > 0)) {
    system.contact = undefined;
    system.activeTimer = Math.max(system.activeTimer || 0, 0.3);
    system.isSleeping = false;
  }

  const hasContact = !!system.contact;
  if (system.isSleeping && !hasContact && !system.needsSync) {
    system.lastFrameAx = 0;
    system.lastFrameAy = 0;
    updateSoftBodyOccupantTrauma(system, car, dt, world);
    return;
  }

  system.bodyOmega = Number.isFinite(car.angularVelocity) ? car.angularVelocity : 0;

  if (!system.isSleeping || hasContact) {
    const heldPen = system.contact ? system.contact.pen : 0;
    const pen0 = system.contactPen0 ?? heldPen;
    const pen1 = system.contactPen1 ?? heldPen;
    const curFrameAx = system.frameAx || 0;
    const curFrameAy = system.frameAy || 0;
    system.lastFrameAx = curFrameAx;
    system.lastFrameAy = curFrameAy;
    const maxSpeed = integrateStructure(
      system, car, dt, pen0, pen1, curFrameAx, curFrameAy
    );
    system.contactPen0 = undefined;
    system.contactPen1 = undefined;
    system.frameAx = 0;
    system.frameAy = 0;
    system.bodyAlpha = 0;
    system.needsSync = true;

    // Двусторонняя связь: оболочка через балки тянет/тормозит жёсткое ядро.
    // Коэффициенты намеренно мягкие: основную энергию удара по-прежнему
    // поглощает damageModel, а здесь важна асимметрия (подруливание/рывок
    // вбок от смятого крыла), а не повторное торможение машины.
    const rx = Number.isFinite(system.reactionFx) ? system.reactionFx! : 0;
    const ry = Number.isFinite(system.reactionFy) ? system.reactionFy! : 0;
    const tq = Number.isFinite(system.reactionTorque) ? system.reactionTorque! : 0;
    if ((rx !== 0 || ry !== 0 || tq !== 0) && dt > 0) {
      const mass = Math.max(300, car.mass || 1400);
      const inertia = Math.max(
        system.nodeInertia || 0,
        mass * (car.length * car.length + car.width * car.width) / 12
      );
      const cosA = Math.cos(car.angle);
      const sinA = Math.sin(car.angle);
      const invMass = 1 / mass;
      car.vx += (rx * cosA - ry * sinA) * invMass * dt * 0.08;
      car.vy += (rx * sinA + ry * cosA) * invMass * dt * 0.08;
      car.angularVelocity += (tq / Math.max(1, inertia)) * dt * 0.18;
      if (!Number.isFinite(car.vx)) car.vx = 0;
      if (!Number.isFinite(car.vy)) car.vy = 0;
      if (!Number.isFinite(car.angularVelocity)) car.angularVelocity = 0;
    }

    if (maxSpeed > 0.5 || hasContact) {
      system.activeTimer = Math.max(system.activeTimer || 0, 0.25);
    }
    system.activeTimer = (system.activeTimer || 0) - dt;
    if (system.activeTimer <= 0 && !hasContact) {
      system.isSleeping = true;
      for (let i = 0; i < nodes.length; i++) {
        nodes[i].vx = 0;
        nodes[i].vy = 0;
      }
    }
  } else {
    system.lastFrameAx = 0;
    system.lastFrameAy = 0;
  }

  syncNodeBeamToVehicle(system, car, world);
  updateSoftBodyOccupantTrauma(system, car, dt, world);
  system.needsSync = !system.isSleeping;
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
  for (let k = 0; k < DAMAGE_SYNC_KEYS.length; k++) {
    const key = DAMAGE_SYNC_KEYS[k];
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

    let ox = finiteOrZero(n.offsetX);
    let oy = finiteOrZero(n.offsetY);

    // Realistic structural bounds: prevent unphysical explosion while allowing deep crush & lateral twist
    const halfL = car.length / 2;
    const halfW = car.width / 2;
    // Только страховка от численного взрыва: излом кузова сдвигает обе стороны контура.
    const limit = halfL * 0.6 + halfW * 0.5;
    ox = Math.max(-limit, Math.min(limit, ox));
    oy = Math.max(-limit, Math.min(limit, oy));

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
  const cornerInwardDent = (n: BeamNode | undefined, expectSignX: 1 | -1): number => {
    if (!n) return 0;
    const ox = finiteOrZero(n.offsetX);
    const oy = finiteOrZero(n.offsetY);
    const inwardX = Math.max(0, expectSignX * ox);
    const inwardY = n.origY < 0 ? Math.max(0, oy) : (n.origY > 0 ? Math.max(0, -oy) : 0);
    const hasPlastic = (n.plasticStrain || 0) > 0.06;
    if (!hasPlastic && inwardX <= 0.35 && inwardY <= 0.35) return 0;
    return Math.hypot(inwardX, inwardY);
  };
  const axialCrush = (n: BeamNode | undefined, signX: 1 | -1): number => {
    if (!n) return 0;
    const val = Math.max(0, signX * finiteOrZero(n.offsetX));
    return val > 0.25 || (n.plasticStrain || 0) > 0.04 ? val : 0;
  };
  const lateralCrush = (n: BeamNode | undefined, signY: 1 | -1): number => {
    if (!n) return 0;
    const val = Math.max(0, signY * finiteOrZero(n.offsetY));
    return val > 0.25 || (n.plasticStrain || 0) > 0.04 ? val : 0;
  };

  if (tracking?.frontNodeIds && tracking.frontNodeIds.length > 0) {
    const frontOffsets = tracking.frontNodeIds.map(id => axialCrush(nodes[id], -1));
    dmg.frontCrumple = Math.max(finiteOrZero(dmg.frontCrumple), 0, ...frontOffsets);
    const leftCornerNode = nodes[tracking.frontNodeIds[tracking.frontNodeIds.length - 1]];
    const rightCornerNode = nodes[tracking.frontNodeIds[1] ?? tracking.frontNodeIds[0]];
    dmg.frontLeftDent = Math.max(finiteOrZero(dmg.frontLeftDent), cornerInwardDent(leftCornerNode, -1));
    dmg.frontRightDent = Math.max(finiteOrZero(dmg.frontRightDent), cornerInwardDent(rightCornerNode, -1));
  } else {
    const frontNode = nodes.reduce((prev, curr) => (curr.origX > prev.origX ? curr : prev), nodes[0]);
    dmg.frontCrumple = Math.max(finiteOrZero(dmg.frontCrumple), 0, axialCrush(frontNode, -1));
    dmg.frontLeftDent = Math.max(finiteOrZero(dmg.frontLeftDent), cornerInwardDent(frontNode, -1));
    dmg.frontRightDent = Math.max(finiteOrZero(dmg.frontRightDent), dmg.frontLeftDent);
  }

  // Rear crumple:
  if (tracking?.rearNodeIds && tracking.rearNodeIds.length > 0) {
    const rearOffsets = tracking.rearNodeIds.map(id => axialCrush(nodes[id], 1));
    dmg.rearCrumple = Math.max(finiteOrZero(dmg.rearCrumple), 0, ...rearOffsets);
    const rearRightNode = nodes[tracking.rearNodeIds[0]];
    const rearLeftNode = nodes[tracking.rearNodeIds[tracking.rearNodeIds.length - 1]];
    dmg.rearRightDent = Math.max(finiteOrZero(dmg.rearRightDent), cornerInwardDent(rearRightNode, 1));
    dmg.rearLeftDent = Math.max(finiteOrZero(dmg.rearLeftDent), cornerInwardDent(rearLeftNode, 1));
  } else {
    const rearNode = nodes.reduce((prev, curr) => (curr.origX < prev.origX ? curr : prev), nodes[0]);
    dmg.rearCrumple = Math.max(finiteOrZero(dmg.rearCrumple), 0, axialCrush(rearNode, 1));
    dmg.rearLeftDent = Math.max(finiteOrZero(dmg.rearLeftDent), cornerInwardDent(rearNode, 1));
    dmg.rearRightDent = Math.max(finiteOrZero(dmg.rearRightDent), dmg.rearLeftDent);
  }

  // Side flanks:
  if (tracking?.leftNodeIds && tracking.leftNodeIds.length > 0) {
    dmg.leftDent = Math.max(finiteOrZero(dmg.leftDent), 0, ...tracking.leftNodeIds.map(id => lateralCrush(nodes[id], 1)));
  } else {
    const leftNode = nodes.reduce((prev, curr) => (curr.origY < prev.origY ? curr : prev), nodes[0]);
    dmg.leftDent = Math.max(finiteOrZero(dmg.leftDent), 0, lateralCrush(leftNode, 1));
  }

  if (tracking?.rightNodeIds && tracking.rightNodeIds.length > 0) {
    dmg.rightDent = Math.max(finiteOrZero(dmg.rightDent), 0, ...tracking.rightNodeIds.map(id => lateralCrush(nodes[id], -1)));
  } else {
    const rightNode = nodes.reduce((prev, curr) => (curr.origY > prev.origY ? curr : prev), nodes[0]);
    dmg.rightDent = Math.max(finiteOrZero(dmg.rightDent), 0, lateralCrush(rightNode, -1));
  }

  // Derive ALL mechanical & structural component damage (engine, transmission, radiator,
  // oil pan, fuel tank, suspension, steering drift, wheel rub, lights, glass, hood, fire)
  // strictly from the live soft-body Node-Beam structure.
  evaluateSoftBodyComponentDamage(system, car, world);
}

/**
 * Удар по узловой сетке. Строит геометрию препятствия (плоскость стены либо окружность столба)
 * в системе координат кузова. Во время реального удара (activeCrumple) вмятину ведёт
 * continuous-солвер по ходу смятия; вне его (диагностика, одиночный удар) прогоняется
 * короткий ход на глубину, рассчитанную энергетической моделью.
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
  /** Расчётная глубина вмятины от энергетической модели, px. Если задана — ограничивает проседание узлов. */
  crushLimitPx?: number
): void {
  const system = ensureVehicleNodeBeam(car);
  const nodes = system.nodes;
  if (!nodes || nodes.length < 8) return;

  const halfL = car.length / 2;
  const halfW = car.width / 2;

  // Контакт и нормаль в системе координат кузова
  const dx = contactX - car.x;
  const dy = contactY - car.y;
  const cosA = Math.cos(car.angle);
  const sinA = Math.sin(car.angle);

  const localContactX = dx * cosA + dy * sinA;
  const localContactY = -dx * sinA + dy * cosA;

  // Направление удара внутрь кузова: activeCrumple переиспользуется ТОЛЬКО если этот контакт
  // относится к той же зоне и направлен внутрь от (contactX, contactY) к центру кузова;
  // иначе противоположный удар (сэндвич / стена сзади / другой борт) бьёт строго по своим (contact, normal).
  const inWx = car.x - contactX;
  const inWy = car.y - contactY;
  const inDist = Math.hypot(inWx, inWy);
  const callerInX = -normalX;
  const callerInY = -normalY;

  let worldInX = callerInX;
  let worldInY = callerInY;
  const ac = car.activeCrumple;
  const maxContactMatchDist = Math.min(8.0, Math.max(3.5, Math.min(car.width, car.length) * 0.25));
  const acMatchesContact = Boolean(
    ac &&
    ac.timer > 0 &&
    Number.isFinite(ac.normalX) &&
    Number.isFinite(ac.normalY) &&
    Number.isFinite(ac.contactX) &&
    Number.isFinite(ac.contactY) &&
    (inDist < 1e-3 || (ac.normalX * inWx + ac.normalY * inWy) > 0.10 * inDist) &&
    Math.hypot(ac.contactX - contactX, ac.contactY - contactY) <= maxContactMatchDist &&
    (ac.normalX * callerInX + ac.normalY * callerInY) > 0.85
  );
  if (acMatchesContact && ac) {
    worldInX = ac.normalX;
    worldInY = ac.normalY;
  } else if (inDist > 1e-3 && (worldInX * inWx + worldInY * inWy) <= -0.25 * inDist) {
    worldInX = inWx / inDist;
    worldInY = inWy / inDist;
  }

  let localImpulseX = worldInX * cosA + worldInY * sinA;
  let localImpulseY = -worldInX * sinA + worldInY * cosA;
  const impLen = Math.hypot(localImpulseX, localImpulseY) || 1;
  localImpulseX /= impLen;
  localImpulseY /= impLen;

  const isContinuousCrush = acMatchesContact;
  const normalSpeed = Math.max(12, impactSpeed);

  const carWidth = car.width;
  const effectiveContactWidth: number = typeof widthPxOrNarrow === 'number'
    ? Math.max(1.5, Math.min(carWidth, widthPxOrNarrow))
    : (typeof contactWidthPx === 'number'
        ? Math.max(1.5, Math.min(carWidth, contactWidthPx))
        : (widthPxOrNarrow ? 5.5 : carWidth));

  const spreadRadius = Math.max(4.0, effectiveContactWidth * 0.55);

  const hasOtherContinuous = Boolean(ac && ac.timer > 0 && !acMatchesContact && system.contact);
  const prevActiveContact = (isContinuousCrush || hasOtherContinuous) ? system.contact : undefined;
  const isCrossSideDuringContinuous = Boolean(
    prevActiveContact &&
    (hasOtherContinuous || (prevActiveContact.dirX * localImpulseX + prevActiveContact.dirY * localImpulseY) < 0.35)
  );
  const savedCrushLimit = isCrossSideDuringContinuous ? system.crushLimit : undefined;

  if (!isContinuousCrush || isCrossSideDuringContinuous) {
    system.contact = undefined;
  }
  beginContact(system, car, localImpulseX, localImpulseY, localContactX, localContactY, effectiveContactWidth);
  const contact = system.contact!;

  // Упор глубины: уже имеющаяся вмятина в зоне контакта + расчётная глубина этого удара
  if (crushLimitPx !== undefined && crushLimitPx > 0) {
    const curDepth = contact.depth0;
    // targetCrushPx накапливается между ударами в одной зоне: упор не должен быть мельче цели,
    // иначе энергия урона копится, а сетка ограничена только последним ударом.
    const cumulativeTarget = isCrossSideDuringContinuous ? 0 : (car.activeCrumple?.targetCrushPx || 0);
    system.crushLimit = {
      dirX: localImpulseX,
      dirY: localImpulseY,
      depth: Math.max(curDepth + crushLimitPx * 1.15, cumulativeTarget * 1.05) + 0.6,
      cx: localContactX,
      cy: localContactY,
      radius: spreadRadius * 1.55
    };
  } else {
    system.crushLimit = undefined;
  }

  const lateral = Math.abs(localImpulseY);
  if (!isContinuousCrush || !prevActiveContact) {
    const strikerShare = Number.isFinite(strikerMass)
      ? strikerMass / (strikerMass + (car.mass || 1400))
      : 1;
    const whip = Math.min(320, impactSpeed * strikerShare * lateral * lateral * INERTIA_WHIP);
    for (const n of nodes) {
      const lever = Math.min(1, Math.abs(n.origX - localContactX) / halfL);
      n.vx -= localImpulseX * whip * lever;
      n.vy -= localImpulseY * whip * lever;
    }
  }

  // Вне реального удара (или при встречном/боковом зажиме во время активного контакта с другой стороны) — короткий ход на расчётную глубину
  if (!isContinuousCrush || isCrossSideDuringContinuous) {
    let depth = crushLimitPx !== undefined && crushLimitPx > 0 ? crushLimitPx : 0;
    if (depth <= 0) {
      const zone = Math.abs(localImpulseX) >= Math.abs(localImpulseY) * 0.85
        ? (localImpulseX < 0 ? 'front' : 'rear')
        : 'side';
      depth = crushFromEnergy({
        energy: strikeEnergy(car.mass || 1400, strikerMass, normalSpeed),
        zone,
        length: car.length,
        width: car.width,
        contactWidthPx: effectiveContactWidth,
        existingDepthPx: contact.depth0
      }).depthPx;
    }

    const strokeSteps = 4;
    const strokeDt = 0.008;
    for (let i = 1; i <= strokeSteps; i++) {
      const p0 = depth * (i - 1) / strokeSteps;
      const p1 = depth * i / strokeSteps;
      integrateStructure(system, car, strokeDt, p0, p1, 0, 0);
      contact.pen = p1;
    }
    system.contact = undefined;
    // Короткая фаза релаксации: остальное доведёт покадровый stepNodeBeamSimulation.
    for (let i = 0; i < 4; i++) {
      const settledSpeed = integrateStructure(system, car, 0.012, 0, 0, 0, 0);
      if (settledSpeed < RELAX_SETTLED_SPEED) break;
    }
    if (isCrossSideDuringContinuous && prevActiveContact) {
      system.contact = prevActiveContact;
      system.crushLimit = savedCrushLimit;
    }
    system.isSleeping = false;
    system.activeTimer = Math.max(system.activeTimer || 0, 0.3);
    syncNodeBeamToVehicle(system, car, world);
    updateSoftBodyOccupantTrauma(system, car, 0.085, world, true);
    system.needsSync = true;
  }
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
 * Continuous Dynamic Contact Solver for multi-frame crumple zone collapse.
 *
 * Препятствие — односторонняя связь (плоскость/окружность), которая движется вглубь кузова
 * на величину хода смятия. Узлы, зашедшие за неё, проецируются обратно; остальную деформацию
 * создают сами балки: сжатие, пластическое складывание, упрочнение, разрыв и инерция тяжёлых
 * узлов (двигатель). Ход берётся из advanceCrashStroke (силовая модель) либо, если её нет
 * (удары между машинами, где скорость решает импульсный контакт), из целевой глубины.
 */
export function stepNodeBeamContinuousContact(
  car: Vehicle,
  dt: number,
  world?: GameWorld
): void {
  const c = car.activeCrumple;
  if (!c || c.timer <= 0) return;
  if (!Number.isFinite(c.normalX) || !Number.isFinite(c.normalY) ||
      !Number.isFinite(c.contactX) || !Number.isFinite(c.contactY)) return;

  const dmg = car.damage;
  if (!dmg) return;
  const system = ensureVehicleNodeBeam(car);
  const nodes = system.nodes;
  if (!nodes || nodes.length < 8) return;

  const halfL = car.length / 2;
  const cosA = Math.cos(car.angle);
  const sinA = Math.sin(car.angle);

  // activeCrumple.normal направлена ОТ препятствия К машине; в локальных координатах это и есть
  // направление «внутрь кузова».
  let locImpulseX = c.normalX * cosA + c.normalY * sinA;
  let locImpulseY = -c.normalX * sinA + c.normalY * cosA;
  const impLen = Math.hypot(locImpulseX, locImpulseY) || 1;
  locImpulseX /= impLen;
  locImpulseY /= impLen;

  const isNarrow = c.isNarrowImpact ?? false;
  const widthPx = c.contactWidthPx !== undefined
    ? Math.max(2.0, Math.min(car.width, c.contactWidthPx))
    : (isNarrow ? 14 : car.width);

  const dxw = c.contactX - car.x;
  const dyw = c.contactY - car.y;
  const localContactX = dxw * cosA + dyw * sinA;
  const localContactY = -dxw * sinA + dyw * cosA;
  beginContact(system, car, locImpulseX, locImpulseY, localContactX, localContactY, isNarrow, widthPx);
  const ct = system.contact!;

  let pen1: number;
  if (c.crushModel && !c.preserveVelocity && c.crushDepthPx !== undefined) {
    const depth = Number.isFinite(c.crushDepthPx) ? c.crushDepthPx : ct.pen;
    const start = Number.isFinite(c.crushStartPx as number) ? (c.crushStartPx as number) : 0;
    pen1 = Math.max(ct.pen, depth - start);
  } else {
    // Кинематический ход к целевой глубине (удары между машинами и препятствия без силовой модели)
    const progress = c.totalDuration > 0
      ? Math.max(0, Math.min(1.0, 1.0 - c.timer / c.totalDuration))
      : 1.0;
    const target = Number.isFinite(c.targetCrushPx) && (c.targetCrushPx as number) > 0
      ? (c.targetCrushPx as number)
      : (Number.isFinite(c.crushDepthPx) && (c.crushDepthPx as number) > 0 ? (c.crushDepthPx as number) : 0);
    const rel = Math.max(0, target - ct.depth0);
    const t = Math.min(1, progress / 0.55);
    const ease = 1 - (1 - t) * (1 - t);
    pen1 = Math.max(ct.pen, rel * ease);
  }
  if (!Number.isFinite(pen1)) pen1 = ct.pen;
  if (!Number.isFinite(pen1)) pen1 = 0;

  system.contactPen0 = Number.isFinite(ct.pen) ? ct.pen : 0;
  system.contactPen1 = pen1;
  ct.pen = pen1;
  system.isSleeping = false;

  stepNodeBeamSimulation(system, dt, car, world);
  // Сообщаем updateVehicleSystems, что за этот кадр шаг уже сделан (иначе dt обрабатывался дважды)
  system.steppedThisTick = true;
}

registerNodeBeamBuilder(createVehicleNodeBeamSystem);
registerNodeBeamPowertrainUpdater(applyEngineModifierToNodeBeam);
