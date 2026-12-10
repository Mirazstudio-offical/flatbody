/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import { BodyPartKey, BodyPartStatus, BodyPartsMap, BodyState, Injury, Player } from './types';
import {
  ANATOMY_ZONE_CENTERS,
  BODY_PART_KEYS,
  BODY_PART_NAMES_RU,
  EXTERNAL_BODY_PART_KEYS,
  createDefaultBodyPartsMap,
  createDefaultBodyState,
  ensureFullBodyPartsMap,
  getInjurySpot,
  isInternalOrganKey
} from './bodySystem';

export interface BodyPartSensation {
  partNameRu: string;
  isInternal: boolean;
  status: BodyPartStatus;
  statusRu: string;
  description: string;
  visibleInspectionRu: string;
  feltSensationRu: string;
  physioNoteRu: string;
  hasHiddenInternalPain: boolean;
  severity: 'healthy' | 'minor' | 'moderate' | 'severe';
  injuries: Injury[];
  fracture: boolean;
  fractureTreated: boolean;
  bleeding: boolean;
  internalBleeding: boolean;
  pain: number;
}

export interface DetailedBodySensations {
  healthText: string;
  overallSensorySummary: string;
  hydrationText: string;
  hydrationSeverity: 'full' | 'slight' | 'dry' | 'dehydrated';
  temperatureText: string;
  temperatureSeverity: 'normal' | 'chilly' | 'freezing' | 'fever';
  wetnessText: string;
  wetnessSeverity: 'dry' | 'damp' | 'soaked';
  comfortText: string;
  comfortSeverity: 'none' | 'mild' | 'cozy' | 'bliss';
  painText: string;
  painSeverity: 'none' | 'mild' | 'moderate' | 'severe';
  energyText: string;
  energySeverity: 'fresh' | 'tiring' | 'exhausted';
  fullnessText: string;
  fullnessSeverity: 'empty' | 'light' | 'satisfied' | 'stuffed';
  nauseaText: string;
  nauseaSeverity: 'fine' | 'uneasy' | 'nauseous' | 'sick';
  heartRate: number;
  bloodLossText: string;
  activeMedicationsText: string[];

  parts: Record<BodyPartKey, BodyPartSensation>;

  activeSymptoms: Array<{
    id: string;
    label: string;
    description: string;
    severity: 'warning' | 'danger';
    iconType: 'leg' | 'drop' | 'cold' | 'cough' | 'pain' | 'energy' | 'wet' | 'heart' | 'pill';
  }>;
}

export function defaultBodyPartsMap(): BodyPartsMap {
  return createDefaultBodyPartsMap();
}

export function defaultBodyState(): BodyState {
  return createDefaultBodyState();
}

export function getBodyPartLabel(partKey: BodyPartKey): string {
  return BODY_PART_NAMES_RU[partKey] || partKey;
}

export function getInjuryHumanName(injury: Injury): string {
  switch (injury.type) {
    case 'bruise':
      return (injury.severity || 50) > 65 ? 'Обширная гематома' : 'Ушиб мягких тканей';
    case 'sprain':
      return 'Растяжение связок';
    case 'fracture':
      return 'Закрытый перелом кости';
    case 'bleeding':
      return (injury.severity || 50) > 60 ? 'Глубокая кровоточащая рана' : 'Резаная рана';
    case 'internal_bleeding':
      return 'Внутреннее кровоизлияние';
    case 'abrasion':
      return 'Поверхностная ссадина';
    case 'burn': {
      const deg = injury.burnDegree || 1;
      if (deg === 3) return 'Термический ожог III степени';
      if (deg === 2) return 'Термический ожог II степени';
      return 'Термический ожог I степени';
    }
    default:
      return 'Повреждение';
  }
}

export function getInjuryTreatmentLabelRu(treatedWith?: string): string {
  switch (treatedWith) {
    case 'bandage':
      return 'тугая марлевая повязка';
    case 'splint':
      return 'иммобилизирующая шина';
    case 'medical_patch':
    case 'patch_bactericidal_single':
      return 'бактерицидный пластырь';
    case 'panthenol':
    case 'panthenol_spray':
    case 'panthenol_foam':
      return 'охлаждающая пена пантенола';
    case 'spasatel_ointment':
      return 'слой заживляющей мази';
    case 'zelenka':
      return 'след бриллиантового зелёного';
    case 'iodine':
      return 'йодная сетка на коже';
    case 'diclofenac_gel':
      return 'прозрачный слой противовоспалительного геля';
    case 'hydrogen_peroxide':
      return 'обработка перекисью водорода';
    case 'antiseptic':
      return 'антисептическая обработка';
    case 'medkit_hemostatic':
      return 'комплексная перевязка и гемостаз';
    default:
      return 'медицинская повязка';
  }
}

export function getInjuryVisibleDesc(injury: Injury, partKey?: BodyPartKey): string {
  const isOrgan = partKey ? isInternalOrganKey(partKey) : false;

  if (injury.type === 'internal_bleeding' || isOrgan) {
    return injury.treated
      ? 'Кожные покровы снаружи целы. При осмотре заметно некоторое мышечное напряжение в глубине и бледность.'
      : 'На поверхности кожи разрывов нет — повреждение скрыто внутри. Видна бледность покровов и защитное напряжение мышц.';
  }

  if (injury.treated) {
    const dressing = getInjuryTreatmentLabelRu(injury.treatedWith);
    if (injury.type === 'fracture') {
      return `Кожа не повреждена, поверх наложена ${dressing}, область отёчна.`;
    }
    if (injury.type === 'bleeding') {
      return `Кровотечение остановлено, на рану наложена ${dressing}.`;
    }
    if (injury.type === 'burn') {
      return `На обожжённом участке видна ${dressing}.`;
    }
    return `Снаружи видна ${dressing}, ткани вокруг слегка отёчны.`;
  }

  switch (injury.type) {
    case 'fracture':
      return 'Кожа над местом травмы целая, крови нет. Просматривается выраженная припухлость, синюшность и изменение контура.';
    case 'sprain':
      return 'Кожный покров не нарушен, видна локальная припухлость и сглаженность контура сустава.';
    case 'bleeding':
      return (injury.severity || 50) > 60
        ? 'На коже зияет глубокий разрыв тканей с алым кровотечением и подтёками крови.'
        : 'Виден чёткий кожный разрыв с сочащейся наружу тёмно-алой кровью.';
    case 'burn': {
      const deg = injury.burnDegree || 1;
      if (deg === 3) {
        return 'Видно глубокое поражение дермы с сухим буро-чёрным струпом, белесым ободком и участками обугливания.';
      }
      if (deg === 2) {
        return 'Кожа ярко гиперемирована, на поверхности видны напряжённые волдыри с прозрачной жидкостью.';
      }
      return 'На коже заметно стойкое покраснение (эритема) и умеренный отёк эпидермиса.';
    }
    case 'bruise':
      return 'Под неповреждённой кожей проступает багрово-синюшное пятно гематомы и припухлость.';
    case 'abrasion':
      return 'Верхний слой эпидермиса содран, видна красная мокнущая поверхность с каплями сукровицы.';
    default:
      return 'Наблюдается локальное изменение покровов.';
  }
}

export function getInjuryFeltDesc(injury: Injury, partKey?: BodyPartKey): string {
  const isOrgan = partKey ? isInternalOrganKey(partKey) : false;

  if (injury.treated) {
    if (injury.type === 'fracture') {
      return 'Шина удерживает отломки неподвижно: простреливающая боль стихла, остался тупой ноющий гул.';
    }
    if (injury.type === 'internal_bleeding') {
      return 'Внутреннее давление постепенно стабилизируется после гемостаза, сохраняется глубокая тянущая тяжесть.';
    }
    if (injury.type === 'bleeding') {
      return 'Пульсация в краях раны уменьшилась, чувствуется лёгкое стягивание под повязкой.';
    }
    if (injury.type === 'burn') {
      return 'Нестерпимое жжение стихло под охлаждающим слоем, ощущается умеренное тепло и стянутость.';
    }
    return 'Острая болезненность притупилась, ощущается лёгкое покалывание при касании.';
  }

  switch (injury.type) {
    case 'internal_bleeding':
      return 'Глубокая распирающая, пульсирующая изнутри боль и ощущение тяжести. Снаружи источник не виден, но при надавливании ощущается резкая болезненность и холод в конечностях.';
    case 'fracture':
      return 'Кость не видна снаружи, но внутри при малейшем движении или осевой нагрузке вспыхивает острая режущая боль и ощущается хрустящая нестабильность (крепитация).';
    case 'sprain':
      return 'В глубине связок чувствуется тянущее напряжение, переходящее в резкий укол при повороте или растяжении.';
    case 'bleeding':
      return 'Края раны горячие, отчётливо ощущается влажное тепло вытекающей крови и пульсация в такт сердцу.';
    case 'burn': {
      const deg = injury.burnDegree || 1;
      if (deg === 3) {
        return 'Парадоксально: в самом центре обугленного струпа нервные окончания погибли (онемение), а по краям пылает нестерпимая жгучая боль.';
      }
      if (deg === 2) {
        return 'Резкое пульсирующее жжение и распирание в волдырях, любая ткань вызывает вспышку боли.';
      }
      return 'Кожа горит и саднит, выраженная гиперчувствительность к прикосновению и теплу.';
    }
    case 'bruise':
      return 'Глухая тупая ломота в мягких тканях, усиливающаяся при пальпации.';
    case 'abrasion':
      return 'Едкое пощипывание и саднящее жжение на содранном участке кожи.';
    default:
      return isOrgan ? 'Глубокий внутренний дискомфорт в области органа.' : 'Локальная болезненность.';
  }
}

export function getBodyPartStatusText(injuries: Injury[]): string {
  if (!injuries || injuries.length === 0) return 'Без патологий';

  const untrInternal = injuries.filter(i => i.type === 'internal_bleeding' && !i.treated);
  const untrFractures = injuries.filter(i => i.type === 'fracture' && !i.treated);
  const untrBurns = injuries.filter(i => i.type === 'burn' && !i.treated);
  const untrBleeding = injuries.filter(i => i.type === 'bleeding' && !i.treated);
  const trFractures = injuries.filter(i => i.type === 'fracture' && i.treated);

  if (untrInternal.length > 0) return 'Внутреннее кровоизлияние';
  if (untrFractures.length > 0) return 'Закрытый перелом (без шины)';
  if (untrBleeding.length > 0) return 'Наружное кровотечение';
  if (untrBurns.length > 0) {
    const maxDeg = Math.max(...untrBurns.map(b => b.burnDegree || 1));
    return `Ожог ${maxDeg}-й степени`;
  }
  if (trFractures.length > 0) return 'Перелом в шине';
  if (injuries.some(i => i.type === 'internal_bleeding' && i.treated)) return 'Кровоизлияние купировано';
  if (injuries.some(i => i.type === 'burn' && i.treated)) return 'Ожог обработан';
  if (injuries.some(i => i.type === 'sprain' && !i.treated)) return 'Растяжение связок';
  if (injuries.some(i => i.type === 'bruise' && !i.treated)) return 'Гематома / ушиб';
  if (injuries.some(i => i.type === 'abrasion' && !i.treated)) return 'Ссадина кожи';
  return 'Обработано';
}

function getOrganPhysioNotes(partKey: BodyPartKey, player?: Player, bs?: BodyState): { visible: string; felt: string; physio: string } {
  const b = bs || createDefaultBodyState();
  const needs = player?.needs;
  const temp = b.temperature ?? 36.6;
  const hr = Math.round(b.heartRate ?? 72);
  const co = b.coPoisoning ?? 0;
  const suff = b.suffocationLevel ?? 0;
  const oxDebt = b.oxygenDebt ?? 0;
  const diz = Math.max(b.dizziness ?? 0, co * 1.1);
  const tinnitus = (b.tinnitusTimer ?? 0) > 0;
  const hunger = needs?.hunger ?? 100;
  const thirst = needs?.thirst ?? 100;
  const fullness = needs?.fullness ?? 0;
  const nausea = needs?.nausea ?? 0;
  const bloodLoss = b.bloodLoss ?? 0;
  const panic = b.panicLevel ?? 0;
  const hydr = b.hydration ?? thirst;
  const muscleFatigue = b.muscleFatigue ?? 0;
  const wetness = b.wetness ?? 0;
  const fatigueHigh = muscleFatigue > 50;

  if (partKey === 'brain') {
    const issues: string[] = [];
    if (co > 15) issues.push('тяжёлая распирающая головная боль в висках от угарного газа');
    if (tinnitus) issues.push('высокий монотонный звон в ушах после оглушения');
    if (diz > 18) issues.push('неустойчивость, плывёт фокус зрения и кружится голова');
    if (temp >= 38.2) issues.push('жар давит на затылок и лоб');
    if ((needs?.sleepiness ?? 0) > 55) issues.push('тяжёлая сонливость и заторможенность');
    return {
      visible: 'Внутренний орган (черепная коробка). При внешнем осмотре доступны лишь зрачки и реакция взгляда.',
      felt: issues.length > 0 ? capitalizeFirst(issues.join('; ')) + '.' : 'Сознание ясное, головокружения и головной боли нет.',
      physio: issues.length > 0 ? capitalizeFirst(issues.join(', ')) : 'Ясный рассудок'
    };
  }

  if (partKey === 'heart') {
    const issues: string[] = [];
    if (bloodLoss > 18) issues.push('компенсаторное частое сердцебиение, удары гулкие, но слабые');
    if (panic > 35 || hr > 115) issues.push('сердце частит и отчётливо стучит под рёбрами');
    else if (hr > 92) issues.push('учащённый ритм после нагрузки или стресса');
    if (co > 35) issues.push('стеснение и перебои за грудиной от нехватки кислорода');
    return {
      visible: 'Скрыто за грудиной. Снаружи прощупывается только сердечный толчок и пульс на шее.',
      felt: issues.length > 0 ? capitalizeFirst(issues.join('; ')) + '.' : 'Ровные ритмичные сокращения без замираний и боли за грудиной.',
      physio: hr > 115 ? 'Частый гулкий пульс' : hr > 92 ? 'Ускоренный ритм' : 'Ровный сердечный ритм'
    };
  }

  if (partKey === 'lungs') {
    const issues: string[] = [];
    if (co > 12 || suff > 12) issues.push('саднящее жжение в бронхах от дыма, кашель и нехватка вдоха');
    if (oxDebt > 40) issues.push('глубокое прерывистое дыхание, грудная клетка тяжело поднимается');
    if (temp < 35.4) issues.push('морозный воздух щиплет трахею на вдохе');
    return {
      visible: 'Находятся внутри грудной клетки; снаружи видна лишь частота и глубина подъёма груди.',
      felt: issues.length > 0 ? capitalizeFirst(issues.join('; ')) + '.' : 'Дыхание свободное и глубокое, хрипов и рези в бронхах нет.',
      physio: co > 12 || suff > 12 ? 'Жжение от дыма, одышка' : oxDebt > 40 ? 'Одышка после нагрузки' : 'Свободное дыхание'
    };
  }

  if (partKey === 'stomach') {
    const issues: string[] = [];
    if (nausea > 25) issues.push('спастическая тошнота и мутящее сжатие под ложечкой');
    if (fullness > 82) issues.push('тяжёлое распирание от переедания');
    else if (hunger < 30) issues.push('голодные сосущие спазмы и урчание в пустом желудке');
    else if (hunger < 65) issues.push('лёгкое сосущее чувство в эпигастрии');
    if ((b.stomachWater ?? 0) > 10) issues.push('ощущается прохладная жидкость в желудке');
    return {
      visible: 'Внутренний орган брюшной полости. Снаружи форма живота спокойная.',
      felt: issues.length > 0 ? capitalizeFirst(issues.join('; ')) + '.' : 'Спокойное ощущение в подложечной области без спазмов и тяжести.',
      physio: nausea > 25 ? 'Тошнота и спазмы' : hunger < 35 ? 'Голодные спазмы' : 'Желудок спокоен'
    };
  }

  if (partKey === 'liver') {
    const issues: string[] = [];
    if (bloodLoss > 25) issues.push('зябкое пустое ощущение под правым подреберьем от спазма сосудов');
    if ((b.activeMedications?.length ?? 0) >= 2 || nausea > 45) {
      issues.push('тупая тяжесть в правом подреберье от нагрузки на обмен веществ');
    }
    if (muscleFatigue > 72) issues.push('тянет в правом боку после длительного бега');
    return {
      visible: 'Скрыта под правой рёберной дугой, снаружи не видна.',
      felt: issues.length > 0 ? capitalizeFirst(issues.join('; ')) + '.' : 'Правое подреберье мягкое, тяжести и покалывания нет.',
      physio: issues.length > 0 ? 'Тяжесть в правом подреберье' : 'Без дискомфорта'
    };
  }

  if (partKey === 'kidneys') {
    const issues: string[] = [];
    if (hydr < 32 || thirst < 30) issues.push('тягучая тупая сухость и ноющий отзвук в пояснице на фоне обезвоживания');
    if (temp < 35.3 || wetness > 70) issues.push('поясницу сводит зябким холодом от промокшей спины');
    return {
      visible: 'Парные органы в забрюшинном пространстве со стороны поясницы; снаружи не просматриваются.',
      felt: issues.length > 0 ? capitalizeFirst(issues.join('; ')) + '.' : 'В поясничной области тепло и спокойно, тянущих болей нет.',
      physio: hydr < 32 ? 'Дискомфорт от обезвоживания' : 'Поясница спокойна'
    };
  }

  // External region baseline physiological feedback
  const extIssues: string[] = [];
  if (temp < 35.8) extIssues.push('зябкий озноб и мелкая дрожь кожи');
  if (wetness > 50 && (partKey === 'torso' || partKey === 'abdomen' || partKey === 'leftLeg' || partKey === 'rightLeg')) {
    extIssues.push('промокшая одежда холодит кожу');
  }
  if (fatigueHigh && (partKey === 'leftLeg' || partKey === 'rightLeg' || partKey === 'leftShin' || partKey === 'rightShin' || partKey === 'leftFoot' || partKey === 'rightFoot')) {
    extIssues.push('свинцовая усталость в мышцах ног');
  }
  if ((partKey === 'leftHand' || partKey === 'rightHand') && temp < 35.5) {
    extIssues.push('пальцы немеют и плохо гнутся на холоде');
  }
  if ((partKey === 'torso' || partKey === 'abdomen') && (b.sweatRate ?? 0) > 0.7) {
    extIssues.push('кожа влажная от пота');
  }

  return {
    visible: 'Кожный покров чистый, целостность не нарушена, покраснений и ссадин нет.',
    felt: extIssues.length > 0 ? capitalizeFirst(extIssues.join('; ')) + '.' : 'Ткани мягкие и безболезненные, движения свободные.',
    physio: extIssues.length > 0 ? capitalizeFirst(extIssues.join(', ')) : 'Ткани в норме'
  };
}

function capitalizeFirst(s: string): string {
  if (!s) return s;
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function getPartDualInspection(
  partKey: BodyPartKey,
  injuries: Injury[],
  player?: Player,
  bodyState?: BodyState
): { visible: string; felt: string; physio: string; combined: string; hasHidden: boolean } {
  const organBase = getOrganPhysioNotes(partKey, player, bodyState);

  if (!injuries || injuries.length === 0) {
    return {
      visible: organBase.visible,
      felt: organBase.felt,
      physio: organBase.physio,
      combined: organBase.felt,
      hasHidden: false
    };
  }

  const visibleParts: string[] = [];
  const feltParts: string[] = [];
  let hasHidden = false;

  // Order critical untreated first
  const sorted = [...injuries].sort((a, b) => Number(a.treated) - Number(b.treated));
  for (const inj of sorted) {
    visibleParts.push(getInjuryVisibleDesc(inj, partKey));
    feltParts.push(getInjuryFeltDesc(inj, partKey));
    if (!inj.treated && (inj.type === 'fracture' || inj.type === 'internal_bleeding' || inj.type === 'sprain' || isInternalOrganKey(partKey))) {
      hasHidden = true;
    }
  }

  const visibleText = visibleParts.slice(0, 2).join(' ');
  const feltText = feltParts.slice(0, 2).join(' ');

  return {
    visible: visibleText,
    felt: feltText,
    physio: organBase.physio,
    combined: feltText,
    hasHidden
  };
}

export function getDetailedBodySensations(player?: Player): DetailedBodySensations {
  const needs = player?.needs;
  const bodyState = player?.bodyState || defaultBodyState();
  const partsMap = ensureFullBodyPartsMap(bodyState.bodyParts);

  // Hydration
  const hydr = bodyState.hydration ?? (needs?.thirst ?? 100);
  let hydrationText = 'Организм гидратирован, сухости нет';
  let hydrationSeverity: DetailedBodySensations['hydrationSeverity'] = 'full';
  if (hydr >= 75) {
    hydrationText = 'Отличный водный баланс, сухости нет';
    hydrationSeverity = 'full';
  } else if (hydr >= 45) {
    hydrationText = 'Лёгкое ощущение сухости в губах';
    hydrationSeverity = 'slight';
  } else if (hydr >= 20) {
    hydrationText = 'Сухость во рту, вялость и тяжёлое дыхание';
    hydrationSeverity = 'dry';
  } else {
    hydrationText = 'Сильное обезвоживание, сухой язык, темнеет в глазах';
    hydrationSeverity = 'dehydrated';
  }

  // Temperature
  const temp = bodyState.temperature ?? 36.6;
  let temperatureText = `Нормальная температура (${temp.toFixed(1)}°C)`;
  let temperatureSeverity: DetailedBodySensations['temperatureSeverity'] = 'normal';
  if (temp >= 36.3 && temp <= 37.2) {
    temperatureText = `Комфортная температура тела (${temp.toFixed(1)}°C)`;
    temperatureSeverity = 'normal';
  } else if (temp < 36.3 && temp >= 35.0) {
    temperatureText = `Прохладно, ощущается озноб и дрожь (${temp.toFixed(1)}°C)`;
    temperatureSeverity = 'chilly';
  } else if (temp < 35.0 && temp >= 33.0) {
    temperatureText = `Умеренная гипотермия: онемение пальцев, угасание дрожи (${temp.toFixed(1)}°C)`;
    temperatureSeverity = 'freezing';
  } else if (temp < 33.0) {
    temperatureText = `Тяжёлая гипотермия: спутанность сознания, опасное переохлаждение (${temp.toFixed(1)}°C)`;
    temperatureSeverity = 'freezing';
  } else if (temp >= 40.5) {
    temperatureText = `Критический тепловой удар: гипертермический коллапс (${temp.toFixed(1)}°C)`;
    temperatureSeverity = 'fever';
  } else if (temp >= 38.5) {
    temperatureText = `Гипертермия и жар: учащённый пульс, слабость (${temp.toFixed(1)}°C)`;
    temperatureSeverity = 'fever';
  } else {
    temperatureText = `Повышенная температура тела (${temp.toFixed(1)}°C)`;
    temperatureSeverity = 'fever';
  }

  // Wetness
  const wetness = bodyState.wetness ?? 0;
  let wetnessText = 'Одежда сухая';
  let wetnessSeverity: DetailedBodySensations['wetnessSeverity'] = 'dry';
  if (wetness <= 15) {
    wetnessText = 'Сухо и комфортно';
    wetnessSeverity = 'dry';
  } else if (wetness <= 55) {
    wetnessText = 'Одежда влажная от осадков';
    wetnessSeverity = 'damp';
  } else {
    wetnessText = 'Одежда полностью промокла насквозь';
    wetnessSeverity = 'soaked';
  }

  // Pain Level & Pharmacokinetics
  const effectivePain = bodyState.effectivePain ?? bodyState.painLevel ?? 0;
  let painText = 'Болевых ощущений нет';
  let painSeverity: DetailedBodySensations['painSeverity'] = 'none';
  if (effectivePain <= 5) {
    painText = 'Тело не испытывает острой боли';
    painSeverity = 'none';
  } else if (effectivePain <= 30) {
    painText = 'Умеренная ноющая боль в очагах травм';
    painSeverity = 'mild';
  } else if (effectivePain <= 65) {
    painText = 'Сильная волнообразная боль, пульсирующая в такт сердцу';
    painSeverity = 'moderate';
  } else {
    painText = 'Мучительная острая боль и нарастающий травматический шок';
    painSeverity = 'severe';
  }

  // Energy
  const energy = bodyState.energy ?? (needs?.energy ?? 100);
  let energyText = 'Полон сил и энергии';
  let energySeverity: DetailedBodySensations['energySeverity'] = 'fresh';
  if (energy >= 70) {
    energyText = 'Бодр и готов к нагрузкам';
    energySeverity = 'fresh';
  } else if (energy >= 30) {
    energyText = 'Ощущается усталость в мышцах';
    energySeverity = 'tiring';
  } else {
    energyText = 'Полное истощение сил и упадок';
    energySeverity = 'exhausted';
  }

  // Blood loss
  const bloodLoss = bodyState.bloodLoss ?? 0;
  let bloodLossText = 'Потери крови нет';
  if (bloodLoss > 40) bloodLossText = 'Критическая кровопотеря: бледность, холодный пот, предобморочная слабость';
  else if (bloodLoss > 15) bloodLossText = 'Заметная кровопотеря: слабость, потемнение в глазах';

  // Active Medications Text
  const activeMedicationsText: string[] = [];
  if (bodyState.activeMedications && bodyState.activeMedications.length > 0) {
    for (const med of bodyState.activeMedications) {
      let phaseRu = '';
      if (med.phase === 'absorption') phaseRu = 'Всасывание в ЖКТ';
      else if (med.phase === 'peak') phaseRu = 'Нарастание концентрации';
      else if (med.phase === 'action') phaseRu = 'Терапевтическое плато';
      else if (med.phase === 'decay') phaseRu = 'Выведение из организма';

      const pct = Math.round(med.currentEffectiveness * 100);
      activeMedicationsText.push(`${med.nameRu} [${phaseRu}: ${pct}% эфф.]`);
    }
  }

  // Individual body parts & organs analysis
  const partsResult = {} as Record<BodyPartKey, BodyPartSensation>;
  for (const k of BODY_PART_KEYS) {
    const injuries = partsMap[k] || [];
    let sev: 'healthy' | 'minor' | 'moderate' | 'severe' = 'healthy';

    if (injuries.some(i => !i.treated)) sev = 'minor';
    if (injuries.some(i => (i.type === 'sprain' || (i.type === 'burn' && (i.burnDegree || 1) >= 2)) && !i.treated)) {
      sev = 'moderate';
    }
    if (injuries.some(i => (i.type === 'fracture' || i.type === 'bleeding' || i.type === 'internal_bleeding' || (i.type === 'burn' && (i.burnDegree || 1) >= 3)) && !i.treated)) {
      sev = 'severe';
    }

    const dual = getPartDualInspection(k, injuries, player, bodyState);

    partsResult[k] = {
      partNameRu: BODY_PART_NAMES_RU[k],
      isInternal: isInternalOrganKey(k),
      status: getBodyPartStatusText(injuries),
      statusRu: getBodyPartStatusText(injuries),
      description: dual.combined,
      visibleInspectionRu: dual.visible,
      feltSensationRu: dual.felt,
      physioNoteRu: dual.physio,
      hasHiddenInternalPain: dual.hasHidden,
      severity: sev,
      injuries,
      fracture: injuries.some(i => i.type === 'fracture'),
      fractureTreated: injuries.some(i => i.type === 'fracture' && i.treated),
      bleeding: injuries.some(i => i.type === 'bleeding' && !i.treated),
      internalBleeding: injuries.some(i => i.type === 'internal_bleeding' && !i.treated),
      pain: injuries.reduce((acc, i) => acc + (i.pain || 0), 0)
    };
  }

  // Active symptoms list for HUD
  const activeSymptoms: DetailedBodySensations['activeSymptoms'] = [];

  const allInjuriesFlat = Object.values(partsMap).flat();

  // 1. Untreated Internal Bleeding
  if (allInjuriesFlat.some(i => i.type === 'internal_bleeding' && !i.treated)) {
    activeSymptoms.push({
      id: 'internal_bleeding',
      label: 'Внутреннее кровоизлияние',
      description: 'Глубокая распирающая боль внутри, бледность и слабость без наружной раны; нужна аптечка и покой',
      severity: 'danger',
      iconType: 'drop'
    });
  }

  // 1.5 Untreated Fractures
  if (allInjuriesFlat.some(i => i.type === 'fracture' && !i.treated)) {
    activeSymptoms.push({
      id: 'fracture_acute',
      label: 'Закрытый перелом',
      description: 'Резкая пронзительная боль при нагрузке и ощущение хруста внутри, требуется шина',
      severity: 'danger',
      iconType: 'leg'
    });
  }

  // 2. External Bleeding
  if (allInjuriesFlat.some(i => i.type === 'bleeding' && !i.treated)) {
    activeSymptoms.push({
      id: 'active_bleeding',
      label: 'Кровотечение',
      description: 'Непрерывная потеря крови из раны, требуется тугая повязка бинтом',
      severity: 'danger',
      iconType: 'drop'
    });
  }

  // 2.1 Burns
  const untreatedBurns = allInjuriesFlat.filter(i => i.type === 'burn' && !i.treated);
  if (untreatedBurns.length > 0) {
    const maxDegree = Math.max(...untreatedBurns.map(b => b.burnDegree || 1));
    activeSymptoms.push({
      id: 'active_burn',
      label: `Ожог ${maxDegree}-й степени`,
      description: maxDegree === 3
        ? 'Глубокое термическое поражение кожи со струпом, нужен Пантенол или Спасатель'
        : maxDegree === 2
        ? 'Ожоговые волдыри и резкое жжение, требуется охлаждающая мазь'
        : 'Покраснение кожи и саднящее жжение',
      severity: maxDegree >= 2 ? 'danger' : 'warning',
      iconType: 'cold'
    });
  }

  // 2.2 Carbon Monoxide Intoxication
  const co = bodyState.coPoisoning || 0;
  if (co > 10) {
    activeSymptoms.push({
      id: 'co_poisoning',
      label: `Отравление CO (${Math.round(co)}%)`,
      description: co > 60
        ? 'Острая интоксикация угарным газом: критическая гипоксия мозга'
        : 'Вдыхание токсичного дыма, кровь хуже переносит кислород',
      severity: co > 40 ? 'danger' : 'warning',
      iconType: 'cough'
    });
  }

  // 2.3 Suffocation of varying degrees
  const suffLevel = Math.max(co, bodyState.suffocationLevel || 0);
  if (suffLevel > 10) {
    let suffDegree = 1;
    let suffDesc = 'Першение в горле и раздражение дыхательных путей от дыма';
    if (suffLevel > 80) {
      suffDegree = 4;
      suffDesc = 'Критическое удушье и гипоксическое помутнение сознания';
    } else if (suffLevel > 55) {
      suffDegree = 3;
      suffDesc = 'Тяжёлое удушье, потемнение в глазах, судорожный кашель и спазмы в груди';
    } else if (suffLevel > 28) {
      suffDegree = 2;
      suffDesc = 'Острая нехватка кислорода, частый кашель и одышка';
    }
    activeSymptoms.push({
      id: 'suffocation_symptom',
      label: `Удушье ${suffDegree}-й степени`,
      description: suffDesc,
      severity: suffDegree >= 2 ? 'danger' : 'warning',
      iconType: 'cough'
    });
  }

  // 2.4 Dizziness
  const dizziness = Math.max(bodyState.dizziness || 0, co * 1.15);
  if (dizziness > 10) {
    activeSymptoms.push({
      id: 'dizziness_symptom',
      label: 'Головокружение',
      description: dizziness > 65
        ? 'Выраженное вертиго и расфокусировка зрения'
        : 'Лёгкое пошатывание и раздвоение контуров',
      severity: dizziness > 50 ? 'danger' : 'warning',
      iconType: 'heart'
    });
  }

  // 3. Shock & Blood Loss
  if (bloodLoss > 15 || (bodyState.shockLevel || 0) > 30) {
    activeSymptoms.push({
      id: 'trauma_shock',
      label: 'Травматический шок',
      description: 'Бледность, сужение поля зрения и упадок сил',
      severity: 'danger',
      iconType: 'heart'
    });
  }

  // 4. Panic & Fear
  if ((bodyState.panicLevel || 0) > 15) {
    activeSymptoms.push({
      id: 'panic_attack',
      label: 'Тревога и паника',
      description: 'Учащённое дыхание, мелкая дрожь и потеря концентрации',
      severity: (bodyState.panicLevel || 0) > 50 ? 'danger' : 'warning',
      iconType: 'heart'
    });
  }

  // 5. Pain
  if (effectivePain > 20) {
    activeSymptoms.push({
      id: 'pain_symptom',
      label: 'Болевой синдром',
      description: effectivePain > 60 ? 'Мучительная волнообразная боль в очагах травм' : 'Ноющая боль при движении',
      severity: effectivePain > 60 ? 'danger' : 'warning',
      iconType: 'pain'
    });
  }

  // 6. Fatigue
  const currentEnergy = bodyState.energy ?? (needs?.energy ?? 100);
  if (currentEnergy < 35) {
    activeSymptoms.push({
      id: 'fatigue_symptom',
      label: 'Физическая усталость',
      description: currentEnergy < 15 ? 'Выраженный упадок сил и мышечное истощение' : 'Ощущение тяжести в мышцах',
      severity: currentEnergy < 15 ? 'danger' : 'warning',
      iconType: 'energy'
    });
  }

  // 7. Drowsiness
  const currentSleepiness = needs?.sleepiness ?? 0;
  if (currentSleepiness > 15) {
    activeSymptoms.push({
      id: 'drowsiness_symptom',
      label: 'Сонливость',
      description: currentSleepiness > 70 ? 'Тяжёлые веки и туман перед глазами' : currentSleepiness > 35 ? 'Вялость реакций' : 'Лёгкая усталость',
      severity: currentSleepiness > 70 ? 'danger' : 'warning',
      iconType: 'energy'
    });
  }

  // 8. Hunger
  const currentHunger = needs?.hunger ?? 100;
  if (currentHunger < 75) {
    activeSymptoms.push({
      id: 'hunger_symptom',
      label: 'Голод',
      description: currentHunger < 15 ? 'Сильное истощение, сосущие спазмы желудка' : currentHunger < 40 ? 'Острый голод и урчание в животе' : 'Лёгкий голод',
      severity: currentHunger < 15 ? 'danger' : 'warning',
      iconType: 'cough'
    });
  }

  // 9. Thirst
  const currentThirst = needs?.thirst ?? 100;
  if (currentThirst < 85 || hydr < 85) {
    activeSymptoms.push({
      id: 'thirst_symptom',
      label: 'Жажда',
      description: currentThirst < 15 ? 'Сильное обезвоживание, сухой язык' : currentThirst < 40 ? 'Сухость во рту и губах' : 'Лёгкая жажда',
      severity: currentThirst < 15 ? 'danger' : 'warning',
      iconType: 'drop'
    });
  }

  // 10. Wetness
  if (wetness > 35) {
    activeSymptoms.push({
      id: 'wetness_symptom',
      label: 'Промокшая одежда',
      description: wetness > 70 ? 'Одежда промокла насквозь, быстрая потеря тепла' : 'Одежда влажная от осадков',
      severity: wetness > 70 ? 'danger' : 'warning',
      iconType: 'wet'
    });
  }

  // 11. Temperature
  if (temp < 36.2) {
    activeSymptoms.push({
      id: 'cold_symptom',
      label: temp < 35.2 ? 'Гипотермия' : 'Озноб и холод',
      description: `Мышечная дрожь, падение температуры тела (${temp.toFixed(1)}°C)`,
      severity: temp < 35.2 ? 'danger' : 'warning',
      iconType: 'cold'
    });
  } else if (temp > 37.2) {
    activeSymptoms.push({
      id: 'fever_symptom',
      label: 'Лихорадка и жар',
      description: `Повышенная температура тела (${temp.toFixed(1)}°C), испарина`,
      severity: temp > 38.5 ? 'danger' : 'warning',
      iconType: 'cold'
    });
  }

  // 12. Fullness & Nausea
  const currentFullness = needs?.fullness ?? 0;
  if (currentFullness > 80) {
    activeSymptoms.push({
      id: 'fullness_symptom',
      label: 'Переедание',
      description: 'Тяжесть в желудке после обильного приёма пищи',
      severity: 'warning',
      iconType: 'cough'
    });
  }

  const currentNausea = needs?.nausea ?? 0;
  if (currentNausea > 25) {
    activeSymptoms.push({
      id: 'nausea_symptom',
      label: 'Тошнота',
      description: currentNausea > 60 ? 'Сильная тошнота и спазмы желудка' : 'Лёгкое подташнивание',
      severity: currentNausea > 60 ? 'danger' : 'warning',
      iconType: 'cough'
    });
  }

  // 13. Active Analgesic
  if (bodyState.activeMedications && bodyState.activeMedications.some(m => m.type === 'analgesic' && m.currentEffectiveness > 0.1)) {
    activeSymptoms.push({
      id: 'analgesic_active',
      label: 'Анальгетик активен',
      description: 'Острая боль притуплена препаратом — при наложении повязки ориентируйтесь внимательнее',
      severity: 'warning',
      iconType: 'pill'
    });
  }

  // 13.5 Exertion / Muscle Fatigue / Sweat / Glucose
  const oxygenDebt = bodyState.oxygenDebt ?? 0;
  if (oxygenDebt > 40) {
    activeSymptoms.push({
      id: 'oxygen_debt_symptom',
      label: oxygenDebt > 72 ? 'Тяжёлая одышка' : 'Одышка',
      description: oxygenDebt > 72 ? 'Дыхание сбито после рывка' : 'Учащённое глубокое дыхание',
      severity: oxygenDebt > 72 ? 'danger' : 'warning',
      iconType: 'cough'
    });
  }

  const muscleFatigue = bodyState.muscleFatigue ?? 0;
  if (muscleFatigue > 45) {
    activeSymptoms.push({
      id: 'muscle_fatigue_symptom',
      label: 'Утомление мышц',
      description: muscleFatigue > 75 ? 'Мышцы ног свинцовые и гудят' : 'Тяжесть в ногах после ходьбы',
      severity: muscleFatigue > 75 ? 'danger' : 'warning',
      iconType: 'leg'
    });
  }

  const sweatRate = bodyState.sweatRate ?? 0;
  if (sweatRate > 0.6) {
    activeSymptoms.push({
      id: 'sweat_symptom',
      label: 'Потоотделение',
      description: 'Кожа влажная от пота из-за жары или нагрузки',
      severity: sweatRate > 1.35 ? 'danger' : 'warning',
      iconType: 'wet'
    });
  }

  const bloodGlucose = bodyState.bloodGlucose ?? 85;
  if (bloodGlucose < 62) {
    activeSymptoms.push({
      id: 'hypoglycemia_symptom',
      label: 'Упадок сил натощак',
      description: 'Лёгкая слабость от нехватки глюкозы',
      severity: bloodGlucose < 48 ? 'danger' : 'warning',
      iconType: 'energy'
    });
  }

  // Overall summary & health text
  let healthText = 'Организм в норме';
  const hp = needs?.health ?? 100;
  if (hp > 85 && effectivePain < 10) {
    healthText = 'Хорошее самочувствие, полон сил';
  } else if (hp > 60 && effectivePain < 35) {
    healthText = 'Умеренное состояние, лёгкий дискомфорт';
  } else if (hp > 30) {
    healthText = 'Плохое самочувствие: боль и травмы';
  } else {
    healthText = 'Критическое состояние, требуется срочная помощь';
  }

  const overallSensorySummary = activeSymptoms.length > 0
    ? activeSymptoms.map(s => `${s.label}: ${s.description}`).join('. ')
    : healthText;

  // Fullness & Nausea
  const fullness = needs?.fullness ?? 0;
  let fullnessText = 'Желудок пуст';
  let fullnessSeverity: 'empty' | 'light' | 'satisfied' | 'stuffed' = 'empty';
  if (fullness > 85) { fullnessText = 'Сильное переедание, тяжесть в животе'; fullnessSeverity = 'stuffed'; }
  else if (fullness > 60) { fullnessText = 'Сытно, комфортно'; fullnessSeverity = 'satisfied'; }
  else if (fullness > 30) { fullnessText = 'Лёгкая сытость'; fullnessSeverity = 'light'; }
  else if (fullness > 10) { fullnessText = 'Почти пусто'; fullnessSeverity = 'light'; }

  const nausea = needs?.nausea ?? 0;
  let nauseaText = 'Чувствуете себя спокойно';
  let nauseaSeverity: 'fine' | 'uneasy' | 'nauseous' | 'sick' = 'fine';
  if (nausea > 70) { nauseaText = 'Сильная тошнота и спазмы'; nauseaSeverity = 'sick'; }
  else if (nausea > 40) { nauseaText = 'Тошнит, слабость'; nauseaSeverity = 'nauseous'; }
  else if (nausea > 15) { nauseaText = 'Лёгкое подташнивание'; nauseaSeverity = 'uneasy'; }

  // Comfort
  const comfortVal = bodyState.comfort ?? 50;
  let comfortText = 'Умеренный комфорт';
  let comfortSeverity: DetailedBodySensations['comfortSeverity'] = 'mild';
  if (comfortVal >= 80) {
    comfortText = bodyState.nearRadiator ? 'Тепло и покой рядом с радиатором' : 'Спокойствие, тепло и уют';
    comfortSeverity = 'bliss';
  } else if (comfortVal >= 60) {
    comfortText = 'Приятное ощущение тепла';
    comfortSeverity = 'cozy';
  } else if (comfortVal >= 35) {
    comfortText = 'Ровное нейтральное состояние';
    comfortSeverity = 'mild';
  } else {
    comfortText = 'Острый дискомфорт от холода, сырости или боли';
    comfortSeverity = 'none';
  }

  return {
    healthText,
    overallSensorySummary,
    hydrationText,
    hydrationSeverity,
    temperatureText,
    temperatureSeverity,
    wetnessText,
    wetnessSeverity,
    comfortText,
    comfortSeverity,
    painText,
    painSeverity,
    energyText,
    energySeverity,
    fullnessText,
    fullnessSeverity,
    nauseaText,
    nauseaSeverity,
    heartRate: Math.round(bodyState.heartRate || 70),
    bloodLossText,
    activeMedicationsText,
    parts: partsResult,
    activeSymptoms
  };
}

// ============================================================================
// SENSORY TARGETING, PALPATION & CLICK-ON-BODY MEDICAL PRECISION
// ============================================================================

export function isMedicineCompatibleWithInjury(medId: string, injury: Injury, partKey?: BodyPartKey): boolean {
  if (injury.treated) return false;
  if (partKey && isInternalOrganKey(partKey)) return false;
  if (injury.type === 'internal_bleeding') return false;

  if (medId === 'splint') return injury.type === 'fracture';
  if (medId === 'panthenol' || medId === 'panthenol_spray' || medId === 'panthenol_foam') {
    return injury.type === 'burn' || injury.type === 'abrasion';
  }
  if (medId === 'spasatel_ointment') {
    return injury.type === 'burn' || injury.type === 'abrasion' || injury.type === 'bruise';
  }
  if (medId === 'zelenka') {
    return injury.type === 'abrasion' || injury.type === 'bleeding' || injury.type === 'bruise' || injury.type === 'burn';
  }
  if (medId === 'iodine') {
    return injury.type === 'abrasion' || injury.type === 'bruise' || injury.type === 'sprain';
  }
  if (medId === 'diclofenac_gel') {
    return injury.type === 'sprain' || injury.type === 'bruise';
  }
  if (medId === 'hydrogen_peroxide') {
    return injury.type === 'bleeding' || injury.type === 'abrasion';
  }
  if (medId === 'bandage') {
    return injury.type === 'bleeding' || injury.type === 'abrasion' || injury.type === 'bruise' || injury.type === 'burn' || injury.type === 'sprain';
  }
  if (medId === 'medical_patch' || medId === 'patch_bactericidal_single') {
    return injury.type === 'abrasion' || injury.type === 'bruise' || injury.type === 'burn';
  }
  if (medId === 'antiseptic') {
    return injury.type === 'abrasion' || injury.type === 'bleeding' || injury.type === 'bruise' || injury.type === 'burn';
  }
  return false;
}

export interface SensoryPrecisionState {
  clarity: number;       // 0.3..1.0
  baseRadius: number;    // SVG units for palpation/targeting
  reasonRu: string;
}

export function computeSensoryPrecision(player: Player): SensoryPrecisionState {
  const bs = player.bodyState;
  if (!bs) {
    return { clarity: 1, baseRadius: 15, reasonRu: 'Ощущения чёткие, локализация боли ясная' };
  }

  const rawPain = bs.painLevel ?? 0;
  const effPain = bs.effectivePain ?? rawPain;
  const analgesicMaskRatio = rawPain > 4 ? Math.max(0, Math.min(1, (rawPain - effPain) / Math.max(20, rawPain))) : 0;
  const activeAnalgesic = (bs.activeMedications || []).some(
    m => m.type === 'analgesic' && m.currentEffectiveness > 0.2
  );
  const shockPenalty = Math.min(0.32, (bs.shockLevel || 0) * 0.0032);
  const dizzyPenalty = Math.min(0.28, (bs.dizziness || 0) * 0.0028);
  const coldPenalty = (bs.temperature ?? 36.6) < 35.0 ? 0.16 : 0;
  const drugMaskPenalty = analgesicMaskRatio * 0.42 + (activeAnalgesic ? 0.12 : 0);

  const clarity = Math.max(0.28, Math.min(1.0, 1.0 - drugMaskPenalty - shockPenalty - dizzyPenalty - coldPenalty));
  const baseRadius = 7.5 + clarity * 10.5; // 10.4 .. 18.0 SVG units

  let reasonRu = 'Ощущения чёткие: ориентируйтесь по коже и локализации боли';
  if (drugMaskPenalty >= 0.22) {
    reasonRu = 'Анальгетик притупил болевой импульс — точный очаг скрытой боли ощущается слабее';
  } else if (shockPenalty + dizzyPenalty >= 0.28) {
    reasonRu = 'Головокружение и шок сбивают точность движений — нажимайте осмотрительнее';
  } else if (coldPenalty > 0) {
    reasonRu = 'Пальцы замёрзли от холода, тактильная чувствительность снижена';
  }

  return { clarity, baseRadius, reasonRu };
}

function getDirectionalCueRu(fromX: number, fromY: number, toX: number, toY: number): string {
  const dx = toX - fromX;
  const dy = toY - fromY;
  const hints: string[] = [];
  if (Math.abs(dy) > 5) hints.push(dy < 0 ? 'выше' : 'ниже');
  if (Math.abs(dx) > 5) hints.push(dx < 0 ? 'левее' : 'правее');
  return hints.length > 0 ? hints.join(' и ') : 'совсем рядом';
}

export interface PalpationFeedback {
  partKey: BodyPartKey;
  partLabelRu: string;
  intensity: 'calm' | 'near' | 'hotspot' | 'hidden';
  sensationRu: string;
}

export function palpateAtSvgPoint(
  player: Player,
  partKey: BodyPartKey,
  svgX: number,
  svgY: number
): PalpationFeedback {
  const bs = player.bodyState;
  const partLabelRu = BODY_PART_NAMES_RU[partKey];
  if (!bs) {
    return { partKey, partLabelRu, intensity: 'calm', sensationRu: 'Спокойные мягкие ткани' };
  }
  const partsMap = ensureFullBodyPartsMap(bs.bodyParts);
  const injuries = partsMap[partKey] || [];
  const untreated = injuries.filter(i => !i.treated);
  const { clarity, baseRadius } = computeSensoryPrecision(player);

  if (untreated.length === 0) {
    const organNote = getOrganPhysioNotes(partKey, player, bs);
    return {
      partKey,
      partLabelRu,
      intensity: 'calm',
      sensationRu: organNote.physio
    };
  }

  let closest: Injury | null = null;
  let minDist = Infinity;
  let closestSpot: { x: number; y: number } = ANATOMY_ZONE_CENTERS[partKey];

  for (const inj of untreated) {
    const spot = getInjurySpot(partKey, inj);
    const d = Math.hypot(svgX - spot.x, svgY - spot.y);
    if (d < minDist) {
      minDist = d;
      closest = inj;
      closestSpot = spot;
    }
  }

  if (!closest) {
    return { partKey, partLabelRu, intensity: 'calm', sensationRu: 'Ткани спокойны' };
  }

  const isVisibleSurface =
    !isInternalOrganKey(partKey) &&
    (closest.type === 'bleeding' || closest.type === 'burn' || closest.type === 'abrasion' || closest.type === 'bruise');
  const hitRadius = isVisibleSurface ? baseRadius + 4.5 : baseRadius * (clarity < 0.55 ? 0.85 : 1.0);
  const nearRadius = hitRadius * 2.15;

  if (minDist <= hitRadius) {
    if (closest.type === 'internal_bleeding' || isInternalOrganKey(partKey)) {
      return {
        partKey,
        partLabelRu,
        intensity: 'hidden',
        sensationRu: 'Глубокая распирающая пульсация внутри при надавливании'
      };
    }
    if (closest.type === 'fracture') {
      return {
        partKey,
        partLabelRu,
        intensity: 'hidden',
        sensationRu: clarity < 0.5
          ? 'Слабый глухой отзвук в кости (притуплён обезболивающим)'
          : 'Резкий прострел и крепитация прямо под пальцами'
      };
    }
    if (closest.type === 'sprain') {
      return {
        partKey,
        partLabelRu,
        intensity: 'hidden',
        sensationRu: 'Резкая болезненность в напряжённой связке под пальцами'
      };
    }
    if (closest.type === 'bleeding') {
      return {
        partKey,
        partLabelRu,
        intensity: 'hotspot',
        sensationRu: 'Края раны пульсируют и горячие — очаг прямо здесь'
      };
    }
    if (closest.type === 'burn') {
      return {
        partKey,
        partLabelRu,
        intensity: 'hotspot',
        sensationRu: 'Жар и острая поверхностная чувствительность кожи здесь'
      };
    }
    return {
      partKey,
      partLabelRu,
      intensity: 'hotspot',
      sensationRu: 'Острая болезненность точно в этой точке'
    };
  }

  if (minDist <= nearRadius && clarity >= 0.42) {
    const dir = getDirectionalCueRu(svgX, svgY, closestSpot.x, closestSpot.y);
    return {
      partKey,
      partLabelRu,
      intensity: 'near',
      sensationRu: `Тянущая боль отдаёт сбоку — очаг ощущается ${dir}`
    };
  }

  return {
    partKey,
    partLabelRu,
    intensity: 'calm',
    sensationRu: clarity < 0.45
      ? 'Боль размыта по всей области, точный очаг плохо нащупывается'
      : 'Здесь кожа почти спокойна, боль сосредоточена в другой точке'
  };
}

export interface SensoryTreatmentAttemptResult {
  hit: boolean;
  outcome: 'hit' | 'wrong_med' | 'internal_incompatible' | 'miss_off_target' | 'miss_healthy';
  matchedInjury?: Injury;
  matchedPartKey?: BodyPartKey;
  message: string;
}

export function attemptSensoryTreatmentClick(
  player: Player,
  medId: string,
  clickedPartKey: BodyPartKey,
  svgX: number,
  svgY: number
): SensoryTreatmentAttemptResult {
  const bs = player.bodyState;
  if (!bs) {
    return { hit: false, outcome: 'miss_healthy', message: 'Состояние организма недоступно' };
  }

  const partsMap = ensureFullBodyPartsMap(bs.bodyParts);
  const { clarity, baseRadius } = computeSensoryPrecision(player);
  const clickedLabel = BODY_PART_NAMES_RU[clickedPartKey];

  // Collect candidate untreated injuries on clicked zone (and optionally neighboring external segments within reach)
  const localUntreated = (partsMap[clickedPartKey] || []).filter(i => !i.treated);

  if (isInternalOrganKey(clickedPartKey)) {
    return {
      hit: false,
      outcome: 'internal_incompatible',
      message: `Нельзя наложить наружное средство прямо на орган (${clickedLabel}). При внутреннем кровоизлиянии нужна аптечка.`
    };
  }

  if (localUntreated.length === 0) {
    // Check if an external adjacent zone injury is very close to the boundary click
    let nearbyNeighbor: { partKey: BodyPartKey; inj: Injury; dist: number; spot: { x: number; y: number } } | null = null;
    for (const pk of EXTERNAL_BODY_PART_KEYS) {
      if (pk === clickedPartKey) continue;
      for (const inj of (partsMap[pk] || [])) {
        if (inj.treated) continue;
        const spot = getInjurySpot(pk, inj);
        const d = Math.hypot(svgX - spot.x, svgY - spot.y);
        if (d <= baseRadius * 0.9 && (!nearbyNeighbor || d < nearbyNeighbor.dist)) {
          nearbyNeighbor = { partKey: pk, inj, dist: d, spot };
        }
      }
    }

    if (nearbyNeighbor) {
      const nInj = nearbyNeighbor.inj;
      if (nInj.type === 'internal_bleeding') {
        return {
          hit: false,
          outcome: 'internal_incompatible',
          message: 'Под кожей ощущается глубокое распирание, но снаружи раны нет — повязка или мазь здесь не поможет, нужна аптечка'
        };
      }
      if (!isMedicineCompatibleWithInjury(medId, nInj, nearbyNeighbor.partKey)) {
        return {
          hit: false,
          outcome: 'wrong_med',
          matchedInjury: nInj,
          matchedPartKey: nearbyNeighbor.partKey,
          message: getIncompatibilityReasonRu(medId, nInj)
        };
      }
      return {
        hit: true,
        outcome: 'hit',
        matchedInjury: nInj,
        matchedPartKey: nearbyNeighbor.partKey,
        message: `Средство точно наложено на очаг (${BODY_PART_NAMES_RU[nearbyNeighbor.partKey]}): ${getInjuryHumanName(nInj)}`
      };
    }

    // Give a sensory hint pointing toward the strongest felt untreated pain elsewhere
    let strongest: { partKey: BodyPartKey; inj: Injury } | null = null;
    for (const pk of BODY_PART_KEYS) {
      for (const inj of (partsMap[pk] || [])) {
        if (!inj.treated && (!strongest || (inj.pain || 0) > (strongest.inj.pain || 0))) {
          strongest = { partKey: pk, inj };
        }
      }
    }

    if (strongest) {
      return {
        hit: false,
        outcome: 'miss_healthy',
        message:
          clarity < 0.48
            ? `Промах: на области «${clickedLabel}» повреждений нет. Из-за притупления чувств боль отдаётся слабее — осмотрите другие участки.`
            : `Промах: здесь («${clickedLabel}») повреждений не ощущается. Очаг боли тянет в зоне «${BODY_PART_NAMES_RU[strongest.partKey]}».`
      };
    }

    return {
      hit: false,
      outcome: 'miss_healthy',
      message: `Область «${clickedLabel}» целая и не нуждается в обработке.`
    };
  }

  // Evaluate distances to all untreated injuries on the clicked zone
  // Prefer visible compatible injuries first if multiple injuries overlap near click
  const candidates = localUntreated.map(inj => {
    const spot = getInjurySpot(clickedPartKey, inj);
    const dist = Math.hypot(svgX - spot.x, svgY - spot.y);
    const isVisibleSurface =
      inj.type === 'bleeding' || inj.type === 'burn' || inj.type === 'abrasion' || inj.type === 'bruise';
    // Surface injuries are visually seen so target zone is forgiving; deep closed fractures/sprains depend heavily on pain localization!
    const effRadius = isVisibleSurface
      ? Math.max(15, baseRadius + 4.5)
      : Math.max(8.5, baseRadius * (0.78 + clarity * 0.32));
    return { inj, spot, dist, effRadius, compatible: isMedicineCompatibleWithInjury(medId, inj, clickedPartKey) };
  });

  candidates.sort((a, b) => {
    const aHit = a.dist <= a.effRadius;
    const bHit = b.dist <= b.effRadius;
    if (aHit && !bHit) return -1;
    if (!aHit && bHit) return 1;
    if (aHit && bHit && a.compatible !== b.compatible) return a.compatible ? -1 : 1;
    return a.dist - b.dist;
  });

  const best = candidates[0];

  if (best.dist > best.effRadius) {
    const dir = getDirectionalCueRu(svgX, svgY, best.spot.x, best.spot.y);
    if (best.inj.type === 'fracture') {
      return {
        hit: false,
        outcome: 'miss_off_target',
        message:
          clarity < 0.5
            ? `Промах по перелому на зоне «${clickedLabel}»: анальгетик смазал боль, нащупайте точку резкого прострела ${dir}.`
            : `Шина легла мимо линии перелома на зоне «${clickedLabel}» — крепитация и острая боль ощущаются ${dir}.`
      };
    }
    if (best.inj.type === 'internal_bleeding') {
      return {
        hit: false,
        outcome: 'internal_incompatible',
        message: 'Поверхностная обработка не устраняет внутреннее кровоизлияние — нужна аптечка и покой.'
      };
    }
    return {
      hit: false,
      outcome: 'miss_off_target',
      message: `Промах мимо очага на зоне «${clickedLabel}» — болезненная рана ощущается ${dir}.`
    };
  }

  if (best.inj.type === 'internal_bleeding') {
    return {
      hit: false,
      outcome: 'internal_incompatible',
      matchedInjury: best.inj,
      matchedPartKey: clickedPartKey,
      message: 'При внутреннем кровоизлиянии наружные повязки и мази бессильны — воспользуйтесь аптечкой.'
    };
  }

  if (!best.compatible) {
    return {
      hit: false,
      outcome: 'wrong_med',
      matchedInjury: best.inj,
      matchedPartKey: clickedPartKey,
      message: getIncompatibilityReasonRu(medId, best.inj)
    };
  }

  return {
    hit: true,
    outcome: 'hit',
    matchedInjury: best.inj,
    matchedPartKey: clickedPartKey,
    message: `Точное попадание (${clickedLabel}): ${getInjuryHumanName(best.inj)} обработано.`
  };
}

function getIncompatibilityReasonRu(medId: string, injury: Injury): string {
  const injName = getInjuryHumanName(injury);
  if (injury.type === 'fracture' && medId !== 'splint') {
    return `Здесь ощущается закрытый перелом: мази, пластырь или простой бинт кость не зафиксируют — нужна шина.`;
  }
  if (medId === 'splint' && injury.type !== 'fracture') {
    return `На точке «${injName}» перелома нет — жёсткая шина здесь не требуется.`;
  }
  if (medId === 'panthenol' || medId === 'panthenol_spray' || medId === 'panthenol_foam') {
    return `Пантенол предназначен для ожогов и ссадин, а здесь — «${injName}».`;
  }
  if (medId === 'diclofenac_gel') {
    return `Гель диклофенак снимает боль при ушибах и растяжениях, он не подходит для «${injName}».`;
  }
  if (medId === 'hydrogen_peroxide') {
    return `Перекись нужна для промывания кровоточащих ран и ссадин, а здесь — «${injName}».`;
  }
  return `Выбранное средство не подходит для «${injName}».`;
}
