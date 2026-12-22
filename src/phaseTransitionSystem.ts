/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type {
  GelAgentKind,
  InventoryItem,
  PhasePhysicalKind,
  PhaseStateAttributes,
} from './types';
import {
  clampNumber,
  resolveFoodChemistryProfile,
  resolveLiquidChemistryProfile,
} from './culinaryProfiles';

export const PHASE_KIND_NAMES_RU: Record<PhasePhysicalKind, string> = {
  liquid: 'Жидкое',
  gel_soft: 'Мягкий гель / крем-желе',
  gel_firm: 'Упругое желе / холодец',
  frozen_ice: 'Замёрзший лёд',
  frozen_dessert: 'Мороженое / сорбет',
  melted: 'Расплавленное',
  tempered_solid: 'Застывшая плитка / глазурь',
  coagulated_soft: 'Нежно схватившийся белок',
  coagulated_firm: 'Плотный схватившийся белок',
  dehydrated: 'Вяленый / сушёный',
  caramel_glass: 'Хрупкая карамель',
};

export function createDefaultPhaseState(freezingPointC: number = 0): PhaseStateAttributes {
  return {
    kind: 'liquid',
    kindRu: PHASE_KIND_NAMES_RU.liquid,
    gelAgent: 'none',
    gelActivation: 0,
    gelSetLevel: 0,
    gelFirmness: 0,
    frozenLevel: 0,
    freezingPointC,
    coagulationLevel: 0,
    dehydrationLevel: 0,
    fermentProgress: 0,
    cureProgress: 0,
    culturesAlive: true,
    smokeExposure: 0,
    grillMarks: 0,
  };
}

/**
 * Physical freezing point depression from solutes:
 * water = 0°C, sugar syrup = -3..-8°C, brine = -2..-10°C, vodka = -27°C.
 */
export function computeFreezingPointC(
  sugarPct: number,
  saltPct: number,
  alcoholPct: number
): number {
  const depressed = -(sugarPct * 0.09 + saltPct * 0.55 + alcoholPct * 0.45);
  return Math.round(clampNumber(depressed, -32, 0) * 10) / 10;
}

function detectContainerGelAgent(container: InventoryItem): { agent: GelAgentKind; strength: number } {
  const fs = container.fluidStorage;
  if (!fs) return { agent: 'none', strength: 0 };

  let bestAgent: GelAgentKind = 'none';
  let bestStrength = 0;

  const checkProfile = (agent: GelAgentKind, pct: number) => {
    if (agent !== 'none' && pct > bestStrength) {
      bestAgent = agent;
      bestStrength = pct;
    }
  };

  if (fs.liquidId) {
    const p = resolveLiquidChemistryProfile(fs.liquidId, fs.attributes?.varietyRu || '');
    checkProfile(p.gelAgent, p.gelAgentPct);
  }
  for (const c of fs.components || []) {
    const p = resolveLiquidChemistryProfile(c.liquidId, c.labelRu || '');
    checkProfile(p.gelAgent, p.gelAgentPct);
  }
  for (const ch of container.contents || []) {
    const p = resolveFoodChemistryProfile(ch);
    if (p.isCollagenSource) checkProfile('collagen', 28);
    else checkProfile(p.gelAgent, p.gelAgentPct);
  }
  for (const inf of fs.infusedItems || []) {
    const nm = (inf.nameRu || '').toLowerCase();
    if (nm.includes('желат')) checkProfile('gelatin', 90);
    if (nm.includes('агар')) checkProfile('agar', 95);
    if (nm.includes('пект')) checkProfile('pectin', 85);
    if (nm.includes('кост') || nm.includes('свин') || nm.includes('говя') || nm.includes('рыб')) {
      checkProfile('collagen', 25 * inf.intensity);
    }
  }

  return { agent: bestAgent, strength: bestStrength };
}

/**
 * Advances universal phase transitions inside a hybrid liquid container:
 * - Gelation (gelatin, agar-agar, pectin, natural collagen broth)
 * - Freezing point depression + ice / ice cream / sorbet formation
 * - Universal temperature/salt/acid-driven fermentation
 */
export function tickContainerPhaseTransitions(
  container: InventoryItem,
  dtSeconds: number
): boolean {
  const fs = container.fluidStorage;
  if (!fs || dtSeconds <= 0 || fs.currentMl <= 5) return false;

  const temp = container.temperature ?? 21;
  const domProf = resolveLiquidChemistryProfile(fs.liquidId, fs.attributes?.varietyRu || '');
  const { agent, strength } = detectContainerGelAgent(container);

  // Compute aggregate sugar / salt / fat / alcohol across components
  let totalMl = Math.max(1, fs.currentMl);
  let sugarW = 0;
  let saltW = 0;
  let fatW = 0;
  let alcW = 0;
  let dairyW = 0;
  if (fs.components && fs.components.length > 0) {
    totalMl = Math.max(1, fs.components.reduce((s, c) => s + Math.max(0, c.ml), 0));
    for (const c of fs.components) {
      const p = resolveLiquidChemistryProfile(c.liquidId, c.labelRu || '');
      sugarW += (p.sugarPct / 100) * c.ml;
      saltW += (p.saltPct / 100) * c.ml;
      fatW += (p.fatPct / 100) * c.ml;
      alcW += (p.alcoholPct / 100) * c.ml;
      if (p.categoryClass === 'dairy') dairyW += c.ml;
    }
  } else {
    sugarW = (domProf.sugarPct / 100) * totalMl;
    saltW = (domProf.saltPct / 100) * totalMl;
    fatW = (domProf.fatPct / 100) * totalMl;
    alcW = (domProf.alcoholPct / 100) * totalMl;
    if (domProf.categoryClass === 'dairy') dairyW = totalMl;
  }

  const sugarPct = (sugarW / totalMl) * 100;
  const saltPct = (saltW / totalMl) * 100;
  const fatPct = (fatW / totalMl) * 100;
  const alcPct = (alcW / totalMl) * 100;
  const freezePt = computeFreezingPointC(sugarPct, saltPct, alcPct);

  const st: PhaseStateAttributes = fs.phaseState || createDefaultPhaseState(freezePt);
  st.freezingPointC = freezePt;
  let changed = false;

  // 1. GELATION (requires heat activation THEN cooling below setting temperature!)
  if (agent !== 'none' && strength >= 10) {
    st.gelAgent = agent;
    const actTemp = agent === 'agar' ? 88 : agent === 'pectin' ? 78 : agent === 'collagen' ? 82 : 52;
    const setTemp = agent === 'agar' ? 35 : agent === 'pectin' ? 42 : 10;
    const remeltTemp = agent === 'agar' ? 82 : agent === 'pectin' ? 68 : 34;

    if (temp >= actTemp && st.gelActivation < 1) {
      const rate = agent === 'collagen' ? 0.015 : 0.045;
      st.gelActivation = clampNumber(Number((st.gelActivation + rate * dtSeconds).toFixed(3)), 0, 1);
      changed = true;
    }
    if (st.gelActivation >= 0.55 && temp <= setTemp) {
      const coolBonus = clampNumber((setTemp - temp + 3) / 10, 0.4, 1.8);
      st.gelSetLevel = clampNumber(Number((st.gelSetLevel + 0.032 * coolBonus * dtSeconds).toFixed(3)), 0, 1);
      st.gelFirmness = Math.round(st.gelSetLevel * clampNumber(strength, 35, 100));
      changed = true;
    } else if (temp >= remeltTemp && st.gelSetLevel > 0) {
      st.gelSetLevel = clampNumber(Number((st.gelSetLevel - 0.055 * dtSeconds).toFixed(3)), 0, 1);
      st.gelFirmness = Math.round(st.gelSetLevel * 80);
      changed = true;
    }
  }

  // 2. FREEZING & CRYSTALLIZATION (ice / ice cream / sorbet)
  if (temp <= freezePt - 1.5) {
    const freezeRate = clampNumber((freezePt - temp) / 18, 0.015, 0.08);
    if (st.frozenLevel < 1) {
      st.frozenLevel = clampNumber(Number((st.frozenLevel + freezeRate * dtSeconds).toFixed(3)), 0, 1);
      changed = true;
    }
  } else if (temp >= freezePt + 1.5 && st.frozenLevel > 0) {
    const meltRate = clampNumber((temp - freezePt) / 14, 0.02, 0.12);
    st.frozenLevel = clampNumber(Number((st.frozenLevel - meltRate * dtSeconds).toFixed(3)), 0, 1);
    changed = true;
  }

  // 3. UNIVERSAL FERMENTATION (temperature & salt/sugar window)
  if (temp >= 52 && st.culturesAlive) {
    st.culturesAlive = false;
    changed = true;
  }
  const hasFermentable = sugarPct >= 1.5 || dairyW / totalMl >= 0.4 || (container.contents?.length ?? 0) > 0;
  if (st.culturesAlive && hasFermentable && temp >= 12 && temp <= 36 && saltPct <= 6.5 && alcPct < 14) {
    const tempOpt = temp >= 19 && temp <= 28 ? 1.0 : 0.45;
    if (st.fermentProgress < 1) {
      // Realistic slow fermentation tick (can be observed over game minutes)
      st.fermentProgress = clampNumber(Number((st.fermentProgress + 0.0018 * tempOpt * dtSeconds).toFixed(4)), 0, 1);
      changed = true;
    }
  }

  // Resolve current physical kind & human label
  let nextKind: PhasePhysicalKind = 'liquid';
  if (st.frozenLevel >= 0.65) {
    const isSweetDessert = sugarPct >= 8 || (dairyW / totalMl >= 0.35 && sugarPct >= 4) || fatPct >= 8;
    nextKind = isSweetDessert ? 'frozen_dessert' : 'frozen_ice';
  } else if (st.gelSetLevel >= 0.65) {
    nextKind = st.gelFirmness >= 58 ? 'gel_firm' : 'gel_soft';
  }

  if (nextKind !== st.kind) {
    st.kind = nextKind;
    st.kindRu = PHASE_KIND_NAMES_RU[nextKind];
    changed = true;
  }

  fs.phaseState = st;
  container.phaseStateAttributes = { ...st };

  // Update container variety description when visibly gelled or frozen
  if (changed && (nextKind === 'gel_firm' || nextKind === 'gel_soft' || nextKind === 'frozen_dessert' || nextKind === 'frozen_ice')) {
    const curVar = fs.attributes?.varietyRu || '';
    const isSavory = fs.liquidId === 'broth';
    if (nextKind === 'frozen_dessert' && !curVar.toLowerCase().includes('морожен') && !curVar.toLowerCase().includes('сорбет')) {
      const label = fatPct >= 6 || dairyW / totalMl >= 0.3 ? 'Домашнее мороженое' : 'Фруктовый сорбет';
      fs.attributes = {
        ...(fs.attributes || {}),
        varietyRu: curVar ? `${label} (${curVar})` : label,
        stateNameRu: PHASE_KIND_NAMES_RU[nextKind],
      };
    } else if ((nextKind === 'gel_firm' || nextKind === 'gel_soft') && !curVar.toLowerCase().includes('желе') && !curVar.toLowerCase().includes('холод') && !curVar.toLowerCase().includes('панна')) {
      const label = isSavory
        ? 'Холодец / заливное'
        : dairyW / totalMl >= 0.4
        ? 'Панна-котта'
        : 'Домашнее желе';
      fs.attributes = {
        ...(fs.attributes || {}),
        varietyRu: curVar ? `${label} (${curVar})` : label,
        stateNameRu: PHASE_KIND_NAMES_RU[nextKind],
      };
    }
  }

  return changed;
}

/**
 * Advances universal solid food phase transitions:
 * - Egg coagulation (soft 62–66°C -> firm 68°C+)
 * - Chocolate melting (>= 34°C) and tempering re-solidification (<= 24°C)
 * - Dehydration / drying / jerky (45–80°C low heat reduces wetness without charring)
 * - Salt curing when cured/brined
 */
export function tickSolidItemPhaseTransitions(
  item: InventoryItem,
  ambientTempC: number,
  dtSeconds: number
): boolean {
  if (!item || item.category !== 'food' || item.fluidStorage || dtSeconds <= 0) return false;
  const temp = item.temperature ?? ambientTempC;
  const prof = resolveFoodChemistryProfile(item);
  let changed = false;

  // 1. Egg coagulation physics (whole eggs!)
  if (prof.categoryClass === 'egg' && temp >= 60) {
    const st = item.phaseStateAttributes || createDefaultPhaseState(-0.5);
    if (st.coagulationLevel < 1) {
      const rate = ((temp - 56) / 28) * 0.065;
      st.coagulationLevel = clampNumber(Number((st.coagulationLevel + rate * dtSeconds).toFixed(3)), 0, 1);
      if (st.coagulationLevel >= 0.85) {
        st.kind = 'coagulated_firm';
        st.kindRu = 'Вкрутую (плотный белок и желток)';
        item.attributes = {
          ...(item.attributes || {}),
          state: 'boiled',
          stateNameRu: 'Вкрутую',
          preparationMethod: 'Сварено / свёрнуто при 68°C+',
        };
      } else if (st.coagulationLevel >= 0.4) {
        st.kind = 'coagulated_soft';
        st.kindRu = 'Всмятку (нежный белок)';
      }
      item.phaseStateAttributes = st;
      changed = true;
    }
  }

  // 2. Chocolate melting & re-tempering
  if (prof.categoryClass === 'chocolate') {
    const st = item.phaseStateAttributes || createDefaultPhaseState(-5);
    if (temp >= 34 && (item.meltLevel || 0) < 1) {
      const rate = ((temp - 31) / 20) * 0.09;
      item.meltLevel = clampNumber(Number(((item.meltLevel || 0) + rate * dtSeconds).toFixed(3)), 0, 1);
      if (item.meltLevel >= 0.5) {
        st.kind = 'melted';
        st.kindRu = PHASE_KIND_NAMES_RU.melted;
        item.phaseStateAttributes = st;
      }
      changed = true;
    } else if (temp <= 24 && (item.meltLevel || 0) > 0) {
      item.meltLevel = clampNumber(Number(((item.meltLevel || 0) - 0.06 * dtSeconds).toFixed(3)), 0, 1);
      if (item.meltLevel <= 0.15) {
        st.kind = 'tempered_solid';
        st.kindRu = PHASE_KIND_NAMES_RU.tempered_solid;
        item.phaseStateAttributes = st;
      }
      changed = true;
    }
  }

  // 3. Dehydration / drying / jerky (gentle dry heat 45–80°C)
  if (
    temp >= 45 &&
    temp <= 82 &&
    (prof.categoryClass === 'meat' ||
      prof.categoryClass === 'fish' ||
      prof.categoryClass === 'produce' ||
      prof.categoryClass === 'berry' ||
      prof.categoryClass === 'mushroom' ||
      prof.categoryClass === 'herb')
  ) {
    const st = item.phaseStateAttributes || createDefaultPhaseState(-1);
    const wet = item.wetness ?? prof.waterPct;
    if (wet > 12 && st.dehydrationLevel < 1) {
      const dryRate = ((temp - 40) / 40) * 0.015;
      st.dehydrationLevel = clampNumber(Number((st.dehydrationLevel + dryRate * dtSeconds).toFixed(3)), 0, 1);
      item.wetness = Math.max(8, Math.round((wet - dryRate * 65 * dtSeconds) * 10) / 10);
      if (st.dehydrationLevel >= 0.72) {
        st.kind = 'dehydrated';
        st.kindRu = PHASE_KIND_NAMES_RU.dehydrated;
        item.cookMethod = 'dried';
        item.attributes = {
          ...(item.attributes || {}),
          state: 'dried',
          stateNameRu: prof.categoryClass === 'meat' || prof.categoryClass === 'fish' ? 'Вяленый' : 'Сушёный',
          preparationMethod: 'Сушка / вяление при 45–80°C',
        };
      }
      item.phaseStateAttributes = st;
      changed = true;
    }
  }

  return changed;
}
