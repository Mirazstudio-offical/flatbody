/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { BodyPartKey, Injury, InventoryItem, Player } from '../types';
import { BODY_PART_KEYS, ensureFullBodyPartsMap, isInternalOrganKey } from '../bodySystem';
import {
  PalpationFeedback,
  attemptSensoryTreatmentClick,
  computeSensoryPrecision,
  getBodyPartLabel,
  getBodyPartStatusText,
  getDetailedBodySensations,
  palpateAtSvgPoint
} from '../sensations';
import { useHandItemOnPlayer, useItemOnPlayer } from '../items';
import { AnatomyClickFeedback, AnatomyModelSvg, AnatomyViewLayer } from './AnatomyModelSvg';
import { ItemIconCanvas } from './ItemIconCanvas';
import { ShadowHost, attachStageFit } from './ShadowHost';
import { useTopmostEscape } from './gameUi';
import { sound } from '../audio';
import selfInspectionCss from './selfInspection.css?inline';
import {
  Activity,
  AlertCircle,
  BatteryLow,
  CheckCircle2,
  CloudRain,
  Crosshair,
  Droplet,
  Eye,
  Heart,
  Pill,
  Thermometer,
  Utensils,
  X,
  Zap
} from 'lucide-react';

interface SelfInspectionModalProps {
  isOpen: boolean;
  onClose: () => void;
  player: Player | null;
}

interface AvailableMedEntry {
  source: 'inventory' | 'leftHand' | 'rightHand';
  idx: number;
  item: InventoryItem;
  medId: string;
  isTopical: boolean;
}

const TOPICAL_MED_IDS = new Set([
  'bandage',
  'splint',
  'medical_patch',
  'patch_bactericidal_single',
  'antiseptic',
  'panthenol',
  'panthenol_spray',
  'panthenol_foam',
  'spasatel_ointment',
  'zelenka',
  'iodine',
  'diclofenac_gel',
  'hydrogen_peroxide'
]);

const SYSTEMIC_MED_INFO: Record<string, { roleRu: string; actionLabel: string }> = {
  medkit: { roleRu: 'Перевязка, шины и остановка внутренних кровотечений', actionLabel: 'Применить' },
  painkillers: { roleRu: 'Притупляет острую и ноющую боль', actionLabel: 'Принять' },
  pill_painkiller_single: { roleRu: 'Притупляет боль', actionLabel: 'Принять' },
  pill_antipyretic_single: { roleRu: 'Сбивает жар и ломоту', actionLabel: 'Принять' },
  morphine: { roleRu: 'Сильное обезболивающее при тяжёлых травмах', actionLabel: 'Применить' },
  ammonia_spirit: { roleRu: 'Приводит в чувство при шоке и дурноте', actionLabel: 'Вдохнуть' },
  balm_star: { roleRu: 'Проясняет голову, снимает тошноту и дремоту', actionLabel: 'Нанести' },
  activated_charcoal: { roleRu: 'Помогает при тошноте и тяжести в животе', actionLabel: 'Принять' },
  pill_charcoal_single: { roleRu: 'Помогает при тошноте и отравлении', actionLabel: 'Принять' },
  valerian_drops: { roleRu: 'Успокаивает нервы и унимает дрожь', actionLabel: 'Принять' },
  vitamins: { roleRu: 'Поддерживает силы и бодрость', actionLabel: 'Принять' },
  pill_vitamin_single: { roleRu: 'Поддерживает тонус организма', actionLabel: 'Принять' }
};

const SelfInspectionContent: React.FC<{
  player: Player;
  onClose: () => void;
}> = ({ player, onClose }) => {
  const initialParts = ensureFullBodyPartsMap(player.bodyState?.bodyParts);
  const initialUntreated = BODY_PART_KEYS.find(k => (initialParts[k] || []).some(i => !i.treated));
  const initialAny = initialUntreated || BODY_PART_KEYS.find(k => (initialParts[k] || []).length > 0) || 'torso';

  const [selectedPart, setSelectedPart] = useState<BodyPartKey>(initialAny);
  const [viewLayer, setViewLayer] = useState<AnatomyViewLayer>(() =>
    isInternalOrganKey(initialAny) ? 'internal' : 'external'
  );
  const [armedMed, setArmedMed] = useState<AvailableMedEntry | null>(null);
  const [palpation, setPalpation] = useState<PalpationFeedback | null>(null);
  const [actionBanner, setActionBanner] = useState<{ hit: boolean; text: string } | null>(null);
  const [clickFeedback, setClickFeedback] = useState<AnatomyClickFeedback | null>(null);

  const [entered, setEntered] = useState(false);
  const [, setTick] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const gmRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => attachStageFit(() => wrapRef.current, () => gmRef.current), []);
  useTopmostEscape(onClose);

  useEffect(() => {
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => setEntered(true)));
    let prevSig = '';
    const buildSig = () => {
      const b = player.bodyState;
      const n = player.needs;
      if (!b) return '';
      const fullParts = ensureFullBodyPartsMap(b.bodyParts);
      const injCount = BODY_PART_KEYS.reduce((sum, k) => {
        const list: Injury[] = fullParts[k] || [];
        return sum + list.length * 10 + list.filter(i => i.treated).length;
      }, 0);
      return `${Math.round(n?.health ?? 100)}:${Math.round(n?.hunger ?? 100)}:${Math.round(n?.thirst ?? 100)}:${Math.round(n?.energy ?? 100)}:${Math.round((b.temperature ?? 36.6) * 10)}:${Math.round(b.painLevel ?? 0)}:${Math.round(b.wetness ?? 0)}:${injCount}:${(b.activeMedications || []).length}`;
    };
    prevSig = buildSig();
    const timer = window.setInterval(() => {
      const nextSig = buildSig();
      if (nextSig !== prevSig) {
        prevSig = nextSig;
        setTick(t => t + 1);
      }
    }, 800);
    return () => {
      cancelAnimationFrame(raf);
      window.clearInterval(timer);
    };
  }, [player]);

  const bs = player.bodyState!;
  const partsMap = ensureFullBodyPartsMap(bs.bodyParts);
  const detailed = getDetailedBodySensations(player);
  const precision = computeSensoryPrecision(player);

  const getEffectiveMedId = (item: InventoryItem | null | undefined): string | null => {
    if (!item) return null;
    if (item.fluidStorage && (item.fluidStorage.currentMl ?? 0) > 0) {
      return item.fluidStorage.attributes?.medicalEffectId || item.originalCatalogId || item.itemId;
    }
    if (item.isContainer && item.contents) {
      if (item.contents.length === 0) return null;
      return item.contents[0]?.itemId || item.originalCatalogId || item.itemId;
    }
    if (item.singleUseContainer && !item.isOpen) {
      if (item.itemId === 'blister_painkillers') return 'painkillers';
      if (item.itemId === 'blister_antipyretic') return 'pill_antipyretic_single';
      if (item.itemId === 'blister_charcoal') return 'activated_charcoal';
      if (item.itemId === 'blister_vitamins') return 'vitamins';
      if (item.itemId === 'pack_medical_patches') return 'medical_patch';
    }
    return item.originalCatalogId || item.itemId;
  };

  const allMedEntries: AvailableMedEntry[] = [];
  const pushEntry = (source: AvailableMedEntry['source'], idx: number, item: InventoryItem | null | undefined) => {
    if (!item) return;
    const medId = getEffectiveMedId(item);
    if (!medId) return;
    const isTopical = TOPICAL_MED_IDS.has(medId);
    const isSystemic = Boolean(SYSTEMIC_MED_INFO[medId]);
    if (!isTopical && !isSystemic) return;
    allMedEntries.push({ source, idx, item, medId, isTopical });
  };
  pushEntry('leftHand', -1, player.leftHandItem);
  pushEntry('rightHand', -2, player.rightHandItem);
  if (player.inventory) {
    player.inventory.forEach((item, idx) => pushEntry('inventory', idx, item));
  }

  const entryStillExists = (entry: AvailableMedEntry): boolean => {
    if (entry.source === 'leftHand') return player.leftHandItem?.id === entry.item.id;
    if (entry.source === 'rightHand') return player.rightHandItem?.id === entry.item.id;
    return player.inventory?.[entry.idx]?.id === entry.item.id;
  };

  const executeItemUse = (entry: AvailableMedEntry, targetInjuryId?: string) => {
    if (entry.source === 'leftHand') {
      return useHandItemOnPlayer(player, 'left', undefined, targetInjuryId);
    }
    if (entry.source === 'rightHand') {
      return useHandItemOnPlayer(player, 'right', undefined, targetInjuryId);
    }
    return useItemOnPlayer(player, entry.idx, undefined, targetInjuryId);
  };

  const handleUseEntry = (entry: AvailableMedEntry) => {
    const isSealedPack = Boolean(entry.item.singleUseContainer) && !entry.item.isOpen;
    if (isSealedPack) {
      executeItemUse(entry);
      sound.playUseItem();
      setTick(t => t + 1);
      return;
    }
    if (entry.isTopical) {
      if (armedMed && armedMed.source === entry.source && armedMed.idx === entry.idx && armedMed.item.id === entry.item.id) {
        setArmedMed(null);
        setPalpation(null);
      } else {
        setArmedMed(entry);
        setActionBanner(null);
        setPalpation(null);
        if (viewLayer === 'internal') {
          setViewLayer('external');
        }
      }
      return;
    }
    executeItemUse(entry);
    sound.playUseItem();
    setActionBanner({ hit: true, text: `Применено: ${entry.item.nameRu}` });
    setTick(t => t + 1);
  };

  const handleSelectPart = (part: BodyPartKey) => {
    setSelectedPart(part);
    setViewLayer(isInternalOrganKey(part) ? 'internal' : 'external');
  };

  const handleTargetClick = (partKey: BodyPartKey, svgX: number, svgY: number) => {
    if (!armedMed) return;
    if (!entryStillExists(armedMed)) {
      setArmedMed(null);
      setActionBanner({ hit: false, text: 'Средство закончилось' });
      return;
    }

    const res = attemptSensoryTreatmentClick(player, armedMed.medId, partKey, svgX, svgY);
    setSelectedPart(res.matchedPartKey || partKey);
    setClickFeedback({ x: svgX, y: svgY, hit: res.hit, stamp: Date.now() });

    if (res.hit && res.matchedInjury) {
      const outcome = executeItemUse(armedMed, res.matchedInjury.id);
      if (outcome.success) {
        sound.playUseItem();
        setActionBanner({ hit: true, text: res.message });
        if (!entryStillExists(armedMed)) {
          setArmedMed(null);
          setPalpation(null);
        }
      } else {
        setActionBanner({ hit: false, text: outcome.message || res.message });
      }
      setTick(t => t + 1);
    } else {
      setActionBanner({ hit: false, text: res.message });
    }
  };

  const handleHoverPoint = (partKey: BodyPartKey | null, svgX: number, svgY: number) => {
    if (!armedMed || !partKey) {
      setPalpation(null);
      return;
    }
    setPalpation(palpateAtSvgPoint(player, partKey, svgX, svgY));
  };

  const formatItemWhere = (entry: AvailableMedEntry): string => {
    if (entry.source === 'leftHand') return 'Левая рука';
    if (entry.source === 'rightHand') return 'Правая рука';
    return 'В сумке / кармане';
  };

  const currentInjuries = partsMap[selectedPart] || [];
  const currentPartSensation = detailed.parts[selectedPart];

  const allBodyInjuries = BODY_PART_KEYS.flatMap(k =>
    (partsMap[k] || []).map(inj => ({ partKey: k, injury: inj }))
  );
  const totalUntreatedCount = allBodyInjuries.filter(x => !x.injury.treated).length;

  // Qualitative natural sensations
  const hp = player.needs.health ?? 100;
  const pulse = detailed.heartRate;
  const temp = bs.temperature ?? 36.6;
  const rawPain = bs.painLevel ?? 0;
  const effectivePain = bs.effectivePain ?? bs.painLevel ?? 0;
  const bloodLoss = bs.bloodLoss ?? 0;
  const shock = bs.shockLevel ?? 0;
  const panic = bs.panicLevel ?? 0;
  const coLevel = Math.max(bs.coPoisoning ?? 0, bs.suffocationLevel ?? 0);
  const energy = player.needs.energy ?? 100;
  const hunger = player.needs.hunger ?? 100;
  const thirst = player.needs.thirst ?? 100;
  const wetness = bs.wetness ?? 0;
  const nausea = player.needs.nausea ?? 0;
  const sleepiness = player.needs.sleepiness ?? 0;
  const oxygenDebt = bs.oxygenDebt ?? 0;
  const muscleFatigue = bs.muscleFatigue ?? 0;
  const sweatRate = bs.sweatRate ?? 0;
  const stomachFood = bs.stomachFood ?? 0;
  const stomachWater = bs.stomachWater ?? 0;
  const bloodGlucose = bs.bloodGlucose ?? 85;
  const activeMeds = bs.activeMedications || [];

  const getPainAndStateTitle = () => {
    if (hp < 25 || shock > 65 || effectivePain > 70) return 'Предобморочное состояние';
    if (effectivePain > 40) return 'Сильная боль в теле';
    if (effectivePain > 12) return 'Умеренная боль';
    if (rawPain > 15 && effectivePain <= 12) return 'Боль притуплена лекарством';
    return 'Хорошее самочувствие';
  };
  const getPainAndStateSub = () => {
    if (bloodLoss > 35) return 'Сильная слабость от потери крови, кружится голова';
    if (bloodLoss > 12) return 'Лёгкая дурнота и бледность от потери крови';
    if (rawPain > effectivePain + 10) return 'Анальгетик действует, острая боль притуплена';
    return detailed.painText;
  };

  const getHeartAndBreathTitle = () => {
    if (coLevel > 45) return 'Задыхаюсь от дыма';
    if (coLevel > 12) return 'Першит в горле, кашель';
    if (oxygenDebt > 70) return 'Сильная одышка после нагрузки';
    if (pulse > 125 || panic > 60) return 'Сердце часто колотится';
    if (oxygenDebt > 32) return 'Дыхание сбито, восстанавливаю ритм';
    if (pulse > 95 || panic > 25) return 'Сердце стучит быстрее обычного';
    return 'Дыхание и пульс ровные';
  };
  const getHeartAndBreathSub = () => {
    if (coLevel > 12) return 'Тяжело дышать из-за угарного газа и гари';
    if (panic > 45) return 'Сильная тревога, руки дрожат, дыхание сбито';
    if (oxygenDebt > 35) return 'Частое глубокое дыхание восполняет кислородный долг';
    if (panic > 15) return 'Внутреннее напряжение и беспокойство';
    if (pulse > 100) return 'Пульс отдаётся в висках после нагрузки или боли';
    return 'Спокойное ровное дыхание, тревоги нет';
  };

  const getThermalTitle = () => {
    if (temp < 35.0) return 'Сильное переохлаждение';
    if (temp < 36.1) return 'Пробирает озноб';
    if (temp > 38.5) return 'Сильный жар';
    if (temp > 37.3) return 'Голова горячая, знобит';
    if (wetness > 60) return 'Одежда промокла насквозь';
    if (wetness > 25) return 'Одежда сырая';
    if (sweatRate > 0.55) return 'Испарина и потливость';
    return 'Тепло и сухо';
  };
  const getThermalSub = () => {
    if (temp < 35.5) return 'Пальцы слушаются плохо, бьёт дрожь от холода';
    if (temp > 37.5) return 'На лбу испарина, тело горит';
    if (wetness > 55) return 'Мокрая одежда липнет к телу и вытягивает тепло';
    if (sweatRate > 0.55) return 'Тело охлаждается через пот при нагрузке или жаре';
    if (wetness > 20) return 'Ткань слегка влажная от осадков';
    return detailed.comfortText;
  };

  const getEnergyAndNeedsTitle = () => {
    if (thirst < 25) return 'Сильная жажда';
    if (hunger < 25) return 'Сильный голод';
    if (energy < 25 || sleepiness > 70) return 'Сильная усталость';
    if (muscleFatigue > 72) return 'Мышцы сведены усталостью';
    if (nausea > 40) return 'Подступает тошнота';
    if (bloodGlucose < 58 && hunger >= 25) return 'Слабость на голодный желудок';
    if (thirst < 60) return 'Хочется пить';
    if (hunger < 60) return 'Хочется перекусить';
    if (energy < 55 || sleepiness > 35 || muscleFatigue > 42) return 'Накопилась усталость';
    return 'Полон сил, сыт';
  };
  const getEnergyAndNeedsSub = () => {
    const parts: string[] = [];
    if (thirst < 30) parts.push('во рту совсем пересохло');
    else if (thirst < 65) parts.push('пересохли губы');
    if (stomachWater > 6) parts.push('вода утоляет жажду');
    if (hunger < 30) parts.push('сводит пустой желудок');
    else if (hunger < 65) parts.push('урчит в животе');
    if (stomachFood > 10) parts.push('пища постепенно усваивается');
    if (muscleFatigue > 42) parts.push('ноги гудят от ходьбы или бега');
    if (bloodGlucose < 62) parts.push('кружится голова от нехватки глюкозы');
    if (nausea > 25) parts.push('мутит');
    if (energy < 35 || sleepiness > 55) parts.push('веки тяжёлые, клонит в сон');
    if (parts.length === 0) return 'Ни жажды, ни голода, голова свежая';
    const joined = parts.join(', ');
    return joined.charAt(0).toUpperCase() + joined.slice(1);
  };

  const cleanSensoryText = (str: string) =>
    str.replace(/\s*\(\d+(\.\d+)?(%|°C)\)/g, '');

  const painTone = effectivePain > 35 || hp < 35 ? 'is-bad' : effectivePain > 12 ? 'is-warn' : '';
  const heartTone = coLevel > 25 || panic > 55 || oxygenDebt > 75 ? 'is-bad' : coLevel > 12 || pulse > 110 || panic > 25 || oxygenDebt > 35 ? 'is-warn' : '';
  const thermalTone = temp < 35.8 || wetness > 55 ? 'is-cold' : temp > 37.5 ? 'is-bad' : sweatRate > 0.7 ? 'is-warn' : '';
  const needsTone = hunger < 25 || thirst < 25 || energy < 20 || bloodGlucose < 50 ? 'is-bad' : hunger < 50 || thirst < 50 || energy < 40 || muscleFatigue > 50 ? 'is-warn' : '';

  const statusColor =
    totalUntreatedCount > 0 ? '#e5484d' : allBodyInjuries.length > 0 ? '#e0ab45' : '#9ac985';
  const statusLabel =
    totalUntreatedCount > 0
      ? 'Есть очаги боли и повреждений'
      : allBodyInjuries.length > 0
      ? 'Повреждения обработаны'
      : 'Цел и невредим';

  const hasExtraSensoryList = detailed.activeSymptoms.length > 0 || activeMeds.length > 0;
  const feltCardClass =
    currentPartSensation?.severity === 'severe'
      ? 'si-dual-card is-felt-danger'
      : currentPartSensation?.severity === 'minor' || currentPartSensation?.severity === 'moderate' || currentPartSensation?.hasHiddenInternalPain
      ? 'si-dual-card is-felt-alert'
      : 'si-dual-card';

  return (
    <ShadowHost css={selfInspectionCss} zIndex={50} background="transparent">
      <div id="w" ref={wrapRef}>
        <div className={'bd' + (!entered ? ' gone' : '')} />
        <div className={'gm' + (!entered ? ' gone' : '')} ref={gmRef}>
          <div
            className="a"
            style={{
              inset: 0,
              background: 'radial-gradient(900px 520px at 72% 84%, rgba(201,146,43,.24), transparent 62%)'
            }}
          />
          <div
            className="a"
            style={{
              inset: 0,
              background: 'linear-gradient(90deg, rgba(9,9,10,.88), rgba(9,9,10,.36) 50%, rgba(9,9,10,.6) 100%)'
            }}
          />

          {/* Top Bar */}
          <div className="top">
            <div className="top-l">
              <button
                type="button"
                className="chip back"
                onClick={onClose}
                aria-label="Закрыть самоосмотр"
                title="Закрыть"
              >
                <X size={20} strokeWidth={2} color="#e9e6df" />
              </button>
              <span className="cn ttl">Самоосмотр</span>
              <span className="sub-top">Визуальный осмотр тела, внутренние ощущения и обработка по очагам боли</span>
            </div>

            <div className="top-r">
              <div className="chip">
                <span className="dot" style={{ background: statusColor }} />
                <span style={{ fontSize: 14, fontWeight: 600, color: statusColor }}>{statusLabel}</span>
              </div>
            </div>
          </div>

          {/* 3-Column Horizontal Workspace */}
          <div className="si-body">
            {/* COLUMN 1: Interactive Anatomical Model (No limb list!) */}
            <section className="panel si-col">
              <div className="si-col-head">
                <span className="cn si-col-title">Осмотр модели</span>
                <div className="si-seg" role="tablist" aria-label="Слой осмотра">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewLayer === 'external'}
                    className={`si-seg-btn${viewLayer === 'external' ? ' on' : ''}`}
                    onClick={() => setViewLayer('external')}
                  >
                    Тело
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewLayer === 'internal'}
                    className={`si-seg-btn${viewLayer === 'internal' ? ' on' : ''}`}
                    onClick={() => {
                      if (armedMed) setArmedMed(null);
                      setViewLayer('internal');
                      if (!isInternalOrganKey(selectedPart)) {
                        setSelectedPart('heart');
                      }
                    }}
                  >
                    Органы
                  </button>
                </div>
              </div>

              <div className="si-model-wrap">
                {armedMed && (
                  <div className="si-arm-bar">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                      <Crosshair size={15} color="#f0c264" style={{ flex: 'none' }} />
                      <span className="si-arm-txt">
                        Нажмите на место тела: {armedMed.item.nameRu}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="btn btn-s btn-xs"
                      onClick={() => {
                        setArmedMed(null);
                        setPalpation(null);
                      }}
                    >
                      Отмена
                    </button>
                  </div>
                )}

                <div className={`si-figure-stage${armedMed ? ' is-targeting' : ''}`}>
                  <AnatomyModelSvg
                    player={player}
                    selectedPart={selectedPart}
                    viewLayer={viewLayer}
                    onSelectPart={handleSelectPart}
                    targetingMode={Boolean(armedMed)}
                    onHoverPoint={handleHoverPoint}
                    onTargetClick={handleTargetClick}
                    lastFeedback={clickFeedback}
                  />
                </div>

                <div className="si-legend">
                  <span className="si-leg-item">
                    <span className="si-leg-sw" style={{ background: '#e5484d' }} />
                    Рана / ожог / внутри
                  </span>
                  <span className="si-leg-item">
                    <span className="si-leg-sw" style={{ background: '#f0c264' }} />
                    Боль / перелом
                  </span>
                  <span className="si-leg-item">
                    <span className="si-leg-sw" style={{ background: '#9ac985' }} />
                    В норме
                  </span>
                </div>
              </div>
            </section>

            {/* COLUMN 2: Dual Observation (What I See vs What I Feel) + Medicines at Hand */}
            <section className="panel si-col">
              <div className="si-col-head">
                <div style={{ minWidth: 0 }}>
                  <div className="cn si-col-title">{getBodyPartLabel(selectedPart)}</div>
                  <div className="si-col-sub">
                    {currentPartSensation?.isInternal
                      ? 'Внутренний орган'
                      : 'Наружный осмотр и внутренние ощущения'}
                  </div>
                </div>
                <span
                  className="si-col-meta"
                  style={{
                    fontWeight: 600,
                    color: currentInjuries.some(i => !i.treated)
                      ? '#f2b4a0'
                      : currentInjuries.length > 0
                      ? '#f0c264'
                      : '#9ac985'
                  }}
                >
                  {currentInjuries.length === 0 ? 'Без патологий' : getBodyPartStatusText(currentInjuries)}
                </span>
              </div>

              <div className="si-inspect-box">
                <div className="si-dual-card">
                  <div className="si-dual-head">
                    <span className="si-dual-head-l">
                      <Eye size={13} strokeWidth={1.8} />
                      <span>Что вижу при осмотре</span>
                    </span>
                  </div>
                  <div className="si-dual-text">
                    {currentPartSensation?.visibleInspectionRu || 'Кожный покров чистый, повреждений не видно.'}
                  </div>
                </div>

                <div className={feltCardClass}>
                  <div className="si-dual-head" style={{ color: currentPartSensation?.severity === 'severe' ? '#f2b4a0' : '#f0c264' }}>
                    <span className="si-dual-head-l">
                      <Activity size={13} strokeWidth={1.8} />
                      <span>Что чувствую внутри</span>
                    </span>
                    {currentPartSensation?.hasHiddenInternalPain && (
                      <span style={{ fontSize: 11, color: '#f2b4a0' }}>Скрытый очаг</span>
                    )}
                  </div>
                  <div className="si-dual-text">
                    {currentPartSensation?.feltSensationRu || 'Ткани спокойны, боли и давления нет.'}
                  </div>
                </div>

                {armedMed && palpation && (
                  <div className={`si-palp-card${palpation.intensity === 'hotspot' || palpation.intensity === 'hidden' ? ' is-hotspot' : ''}`}>
                    <div className="si-dual-head" style={{ color: '#f0c264' }}>
                      <span>Ощущение под пальцами: {palpation.partLabelRu}</span>
                    </div>
                    <div className="si-dual-text">{palpation.sensationRu}</div>
                    <div style={{ fontSize: 11.5, color: '#a29e93' }}>{precision.reasonRu}</div>
                  </div>
                )}

                {actionBanner && (
                  <div className={`si-feedback-banner ${actionBanner.hit ? 'is-hit' : 'is-miss'}`}>
                    {actionBanner.hit ? (
                      <CheckCircle2 size={16} style={{ flex: 'none', marginTop: 1 }} />
                    ) : (
                      <AlertCircle size={16} style={{ flex: 'none', marginTop: 1 }} />
                    )}
                    <span>{actionBanner.text}</span>
                  </div>
                )}
              </div>

              {/* Scrollable List of Medicines on Person */}
              <div className="si-med-section">
                <div className="si-subhead">
                  <span className="cn si-subhead-t">Средства и лекарства при себе</span>
                  <span className="si-col-meta">{allMedEntries.length}</span>
                </div>

                <div className={`si-med-list${allMedEntries.length > 0 ? ' scroll' : ''}`}>
                  {allMedEntries.length === 0 ? (
                    <div className="si-med-empty">
                      При себе нет бинтов, шин, мазей, таблеток или аптечки
                    </div>
                  ) : (
                    allMedEntries.map(entry => {
                      const info = SYSTEMIC_MED_INFO[entry.medId];
                      const isSealedPack = Boolean(entry.item.singleUseContainer) && !entry.item.isOpen;
                      const isArmed = Boolean(
                        armedMed &&
                        armedMed.source === entry.source &&
                        armedMed.idx === entry.idx &&
                        armedMed.item.id === entry.item.id
                      );
                      const subDesc = entry.isTopical
                        ? `${formatItemWhere(entry)} · Наносится на участок тела`
                        : `${formatItemWhere(entry)} · ${info?.roleRu || 'Системный препарат'}`;

                      return (
                        <div
                          key={`med_${entry.source}_${entry.idx}_${entry.item.id}`}
                          className={`si-med-row${isArmed ? ' is-armed' : ''}`}
                        >
                          <div className="si-med-l">
                            <ItemIconCanvas itemId={entry.item.itemId} item={entry.item} size={24} />
                            <div style={{ minWidth: 0 }}>
                              <div className="si-med-name">{entry.item.nameRu}</div>
                              <div className="si-med-where">{subDesc}</div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleUseEntry(entry)}
                            className={`btn btn-xs ${isArmed ? 'btn-p' : entry.isTopical ? 'btn-s on' : 'btn-s'}`}
                          >
                            {isSealedPack
                              ? 'Вскрыть'
                              : entry.isTopical
                              ? isArmed
                                ? 'Отмена'
                                : 'Нанести'
                              : info?.actionLabel || 'Принять'}
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </section>

            {/* COLUMN 3: Overall Bodily & Organ Sensations */}
            <section className="panel si-col">
              <div className="si-col-head">
                <span className="cn si-col-title">Что я чувствую</span>
                <span className="si-col-meta">
                  {detailed.activeSymptoms.length > 0 ? `${detailed.activeSymptoms.length} симпт.` : 'Спокойно'}
                </span>
              </div>

              <div className={`si-sense-body${hasExtraSensoryList ? ' scroll' : ''}`}>
                {detailed.activeSymptoms.map(sym => {
                  const isDanger = sym.severity === 'danger';
                  const toneColor = isDanger ? '#f2b4a0' : '#f0c264';
                  return (
                    <div key={sym.id} className={`si-sym-card${isDanger ? ' is-danger' : ''}`}>
                      <div className="si-sym-head" style={{ color: toneColor }}>
                        {sym.iconType === 'leg' && <AlertCircle size={15} strokeWidth={1.8} style={{ flex: 'none' }} />}
                        {sym.iconType === 'drop' && <Droplet size={15} strokeWidth={1.8} style={{ flex: 'none' }} />}
                        {sym.iconType === 'cold' && <Thermometer size={15} strokeWidth={1.8} style={{ flex: 'none' }} />}
                        {sym.iconType === 'wet' && <CloudRain size={15} strokeWidth={1.8} style={{ flex: 'none' }} />}
                        {sym.iconType === 'pain' && <Zap size={15} strokeWidth={1.8} style={{ flex: 'none' }} />}
                        {sym.iconType === 'energy' && <BatteryLow size={15} strokeWidth={1.8} style={{ flex: 'none' }} />}
                        {sym.iconType === 'heart' && <Heart size={15} strokeWidth={1.8} style={{ flex: 'none' }} />}
                        {sym.iconType === 'pill' && <Pill size={15} strokeWidth={1.8} style={{ flex: 'none' }} />}
                        {sym.iconType === 'cough' && <AlertCircle size={15} strokeWidth={1.8} style={{ flex: 'none' }} />}
                        <span>{cleanSensoryText(sym.label)}</span>
                      </div>
                      <div className="si-sym-desc">{cleanSensoryText(sym.description)}</div>
                    </div>
                  );
                })}

                <button
                  type="button"
                  onClick={() => handleSelectPart('brain')}
                  className={`si-sense-card ${painTone}`}
                >
                  <div className="si-sense-head">
                    <span>Голова и общее состояние</span>
                    <Zap size={14} strokeWidth={1.8} color={painTone === 'is-bad' ? '#f2b4a0' : '#a29e93'} />
                  </div>
                  <div className={`si-sense-title ${painTone}`}>{getPainAndStateTitle()}</div>
                  <div className="si-sense-sub">{cleanSensoryText(getPainAndStateSub())}</div>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectPart(coLevel > 12 || oxygenDebt > 40 ? 'lungs' : 'heart')}
                  className={`si-sense-card ${heartTone}`}
                >
                  <div className="si-sense-head">
                    <span>Сердце и лёгкие</span>
                    <Activity size={14} strokeWidth={1.8} color={heartTone === 'is-bad' ? '#f2b4a0' : '#a29e93'} />
                  </div>
                  <div className={`si-sense-title ${heartTone}`}>{getHeartAndBreathTitle()}</div>
                  <div className="si-sense-sub">{cleanSensoryText(getHeartAndBreathSub())}</div>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectPart('torso')}
                  className={`si-sense-card ${thermalTone}`}
                >
                  <div className="si-sense-head">
                    <span>Тепло и покровы</span>
                    <Thermometer
                      size={14}
                      strokeWidth={1.8}
                      color={thermalTone === 'is-cold' ? '#a5d3ff' : thermalTone === 'is-bad' ? '#f2b4a0' : '#a29e93'}
                    />
                  </div>
                  <div className={`si-sense-title ${thermalTone}`}>{getThermalTitle()}</div>
                  <div className="si-sense-sub">{cleanSensoryText(getThermalSub())}</div>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectPart('stomach')}
                  className={`si-sense-card ${needsTone}`}
                >
                  <div className="si-sense-head">
                    <span>Желудок, силы и жажда</span>
                    <Utensils size={14} strokeWidth={1.8} color={needsTone === 'is-bad' ? '#f2b4a0' : '#a29e93'} />
                  </div>
                  <div className={`si-sense-title ${needsTone}`}>{getEnergyAndNeedsTitle()}</div>
                  <div className="si-sense-sub">{cleanSensoryText(getEnergyAndNeedsSub())}</div>
                </button>

                {activeMeds.length > 0 && (
                  <>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        paddingTop: 6,
                        borderTop: '1px solid rgba(255,255,255,.08)'
                      }}
                    >
                      <span className="cn si-subhead-t">Действие лекарств</span>
                      <span className="si-col-meta">{activeMeds.length}</span>
                    </div>
                    {activeMeds.map(med => {
                      const phaseOrder = ['absorption', 'peak', 'action', 'decay'];
                      const phaseIdx = phaseOrder.indexOf(med.phase);
                      const feelingDesc =
                        med.phase === 'absorption'
                          ? 'Усваивается в ЖКТ, действие ещё нарастает'
                          : med.phase === 'peak'
                          ? 'Выходит на максимум — боль отступает'
                          : med.phase === 'action'
                          ? 'Действует в полную силу — притупляет острые импульсы'
                          : 'Действие постепенно спадает';

                      return (
                        <div key={med.id} className="si-sense-card">
                          <div className="si-sym-head" style={{ color: '#fff' }}>
                            <Pill size={14} strokeWidth={1.8} color="#e0ab45" style={{ flex: 'none' }} />
                            <span>{med.nameRu}</span>
                          </div>
                          <div className="si-sense-sub">{feelingDesc}</div>
                          <div className="si-phases">
                            {phaseOrder.map((p, idx) => (
                              <div
                                key={p}
                                className={`si-phase${idx < phaseIdx ? ' done' : idx === phaseIdx ? ' active' : ''}`}
                              />
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </>
                )}
              </div>

              {activeMeds.length === 0 && (
                <div className="si-active-meds-bar">
                  <span>Активных препаратов в организме нет</span>
                  <span style={{ fontVariantNumeric: 'tabular-nums' }}>0</span>
                </div>
              )}
            </section>
          </div>

          {/* Bottom Keyboard Hints */}
          <div className="hint">
            <div className="hint-g">
              <span className="key">ЛКМ</span>
              <span>Осмотреть часть тела или орган</span>
              <span className="key">C</span>
              <span className="key" style={{ marginLeft: 0 }}>Esc</span>
              <span>Закрыть</span>
            </div>
            <div>{statusLabel}</div>
          </div>
        </div>
      </div>
    </ShadowHost>
  );
};

export const SelfInspectionModal: React.FC<SelfInspectionModalProps> = ({
  isOpen,
  onClose,
  player
}) => {
  if (!isOpen || !player || !player.bodyState) return null;
  return <SelfInspectionContent player={player} onClose={onClose} />;
};
