/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import React, { useLayoutEffect, useRef, useState } from 'react';
import { BodyPartKey, InventoryItem, Player } from '../types';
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
import { ItemIconCanvas } from './ItemIconCanvas';
import { ShadowHost, attachStageFit } from './ShadowHost';
import { useTopmostEscape } from './gameUi';
import { AnatomyClickFeedback, AnatomyModelSvg, AnatomyViewLayer } from './AnatomyModelSvg';
import selfInspectionCss from './selfInspection.css?inline';
import { Activity, AlertCircle, CheckCircle2, Crosshair, Eye, X } from 'lucide-react';

interface LimbTreatmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  player: Player | null;
  itemIndex: number;
  targetItem: InventoryItem | null;
  onApplyTreatment: (itemIndex: number, injuryId: string) => void;
}

const LimbTreatmentModalContent: React.FC<{
  onClose: () => void;
  player: Player;
  itemIndex: number;
  targetItem: InventoryItem;
  onApplyTreatment: (itemIndex: number, injuryId: string) => void;
}> = ({ onClose, player, itemIndex, targetItem, onApplyTreatment }) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const gmRef = useRef<HTMLDivElement>(null);

  const initialParts = ensureFullBodyPartsMap(player.bodyState?.bodyParts);
  const initialFocus =
    BODY_PART_KEYS.find(k => (initialParts[k] || []).some(i => !i.treated)) || 'torso';

  const [selectedPart, setSelectedPart] = useState<BodyPartKey>(initialFocus);
  const [viewLayer, setViewLayer] = useState<AnatomyViewLayer>(() =>
    isInternalOrganKey(initialFocus) ? 'internal' : 'external'
  );
  const [palpation, setPalpation] = useState<PalpationFeedback | null>(null);
  const [attemptFeedback, setAttemptFeedback] = useState<{ hit: boolean; text: string } | null>(null);
  const [clickRipple, setClickRipple] = useState<AnatomyClickFeedback | null>(null);

  useLayoutEffect(() => attachStageFit(() => wrapRef.current, () => gmRef.current), []);
  useTopmostEscape(onClose);

  const medId =
    targetItem.fluidStorage?.attributes?.medicalEffectId ||
    targetItem.originalCatalogId ||
    (targetItem.contents && targetItem.contents[0]?.itemId) ||
    targetItem.itemId;

  const detailed = getDetailedBodySensations(player);
  const precision = computeSensoryPrecision(player);
  const clarityPct = Math.round(precision.clarity * 100);
  const currentSensation = detailed.parts[selectedPart];

  const partsMap = ensureFullBodyPartsMap(player.bodyState?.bodyParts);
  const currentInjuries = partsMap[selectedPart] || [];

  const handleTargetClick = (partKey: BodyPartKey, svgX: number, svgY: number) => {
    const res = attemptSensoryTreatmentClick(player, medId, partKey, svgX, svgY);
    setSelectedPart(res.matchedPartKey || partKey);
    setClickRipple({ x: svgX, y: svgY, hit: res.hit, stamp: Date.now() });

    if (res.hit && res.matchedInjury) {
      setAttemptFeedback({ hit: true, text: res.message });
      onApplyTreatment(itemIndex, res.matchedInjury.id);
      onClose();
      return;
    }

    setAttemptFeedback({ hit: false, text: res.message });
  };

  const handleHoverPoint = (partKey: BodyPartKey | null, svgX: number, svgY: number) => {
    if (!partKey) {
      setPalpation(null);
      return;
    }
    setPalpation(palpateAtSvgPoint(player, partKey, svgX, svgY));
  };

  const getMedActionPromptRu = () => {
    if (medId === 'splint') return 'Нащупайте точку резкой боли и хруста и кликните туда, чтобы наложить шину';
    if (medId === 'bandage') return 'Кликните прямо по кровоточащей ране или месту отёка, чтобы туго забинтовать';
    if (medId === 'panthenol' || medId === 'panthenol_spray' || medId === 'panthenol_foam') {
      return 'Наведите на участок обожжённой кожи и кликните, чтобы нанести охлаждающую пену';
    }
    if (medId === 'diclofenac_gel') return 'Найдите центр ноющей или стреляющей боли в тканях и нанесите гель';
    return 'Кликните прямо на повреждённый или болезненный участок тела';
  };

  const meterColor =
    clarityPct >= 75 ? '#9ac985' : clarityPct >= 50 ? '#e0ab45' : '#e5484d';

  const feltCardClass =
    currentSensation?.severity === 'severe'
      ? 'si-dual-card is-felt-danger'
      : currentSensation?.severity === 'minor' || currentSensation?.severity === 'moderate' || currentSensation?.hasHiddenInternalPain
      ? 'si-dual-card is-felt-alert'
      : 'si-dual-card';

  return (
    <ShadowHost zIndex={120} css={selfInspectionCss}>
      <div id="w" ref={wrapRef}>
        <div className="bd" />
        <div className="gm" ref={gmRef} id="limb-treatment-modal">
          <header className="top">
            <div className="top-l">
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 9,
                  background: 'rgba(13, 14, 16, 0.85)',
                  border: '1px solid rgba(255,255,255,0.12)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flex: 'none'
                }}
              >
                <ItemIconCanvas itemId={targetItem.itemId} item={targetItem} size={28} />
              </div>
              <div className="cn ttl">Обработка: {targetItem.nameRu}</div>
              <span className="sub-top">{getMedActionPromptRu()}</span>
            </div>
            <div className="top-r">
              <div className="chip">
                <Crosshair size={16} color={meterColor} />
                <span style={{ fontSize: 13.5, fontVariantNumeric: 'tabular-nums', color: meterColor }}>
                  Чёткость ощущений: {clarityPct}%
                </span>
              </div>
              <button
                type="button"
                className="chip back"
                onClick={onClose}
                aria-label="Закрыть"
                title="Закрыть (Esc)"
              >
                <X width={19} height={19} />
              </button>
            </div>
          </header>

          <main className="si-body treat-layout">
            {/* LEFT: Direct Interactive Body Target (NO limb list) */}
            <section className="panel si-col">
              <div className="si-col-head">
                <span className="cn si-col-title">Куда применить</span>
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
                    onClick={() => setViewLayer('internal')}
                  >
                    Органы
                  </button>
                </div>
              </div>

              <div className="si-model-wrap">
                <div className="si-figure-stage is-targeting">
                  <AnatomyModelSvg
                    player={player}
                    selectedPart={selectedPart}
                    viewLayer={viewLayer}
                    onSelectPart={part => setSelectedPart(part)}
                    targetingMode
                    onHoverPoint={handleHoverPoint}
                    onTargetClick={handleTargetClick}
                    lastFeedback={clickRipple}
                  />
                </div>

                <div className="si-legend">
                  <span className="si-leg-item">
                    <span className="si-leg-sw" style={{ background: '#e5484d' }} />
                    Рана / ожог / внутри
                  </span>
                  <span className="si-leg-item">
                    <span className="si-leg-sw" style={{ background: '#f0c264' }} />
                    Точка боли
                  </span>
                  <span className="si-leg-item">
                    <span className="si-leg-sw" style={{ background: '#9ac985' }} />
                    Норма
                  </span>
                </div>
              </div>
            </section>

            {/* RIGHT: Live Palpation & Visible vs Felt Guidance (NO wound list) */}
            <section className="panel si-col">
              <div className="si-col-head">
                <div style={{ minWidth: 0 }}>
                  <div className="cn si-col-title">
                    {palpation ? palpation.partLabelRu : getBodyPartLabel(selectedPart)}
                  </div>
                  <div className="si-col-sub">
                    {itemIndex < 0 ? 'Средство в активной руке' : 'Средство из кармана или рюкзака'}
                  </div>
                </div>
                <span className="si-col-meta">
                  {currentInjuries.length === 0 ? 'Без повреждений' : getBodyPartStatusText(currentInjuries)}
                </span>
              </div>

              <div className="treat-panel-body">
                {/* Tactile Precision Bar */}
                <div className="treat-prec-row">
                  <div className="treat-meter">
                    <div
                      className="treat-meter-fill"
                      style={{ width: `${clarityPct}%`, background: meterColor }}
                    />
                  </div>
                  <div style={{ minWidth: 0 }}>{precision.reasonRu}</div>
                </div>

                {/* Live Palpation Readout Under Pointer */}
                <div className={`si-palp-card${palpation && (palpation.intensity === 'hotspot' || palpation.intensity === 'hidden') ? ' is-hotspot' : ''}`}>
                  <div className="si-dual-head" style={{ color: '#f0c264' }}>
                    <span>Пальпация под указателем</span>
                    {palpation && (
                      <span>{palpation.partLabelRu}</span>
                    )}
                  </div>
                  <div className="si-dual-text">
                    {palpation
                      ? palpation.sensationRu
                      : getMedActionPromptRu()}
                  </div>
                </div>

                {/* Visible Inspection of Active Zone */}
                <div className="si-dual-card">
                  <div className="si-dual-head">
                    <span className="si-dual-head-l">
                      <Eye size={13} strokeWidth={1.8} />
                      <span>Что вижу на участке «{getBodyPartLabel(selectedPart)}»</span>
                    </span>
                  </div>
                  <div className="si-dual-text">
                    {currentSensation?.visibleInspectionRu || 'Кожные покровы внешне целы.'}
                  </div>
                </div>

                {/* Felt Sensation of Active Zone */}
                <div className={feltCardClass}>
                  <div className="si-dual-head" style={{ color: currentSensation?.severity === 'severe' ? '#f2b4a0' : '#f0c264' }}>
                    <span className="si-dual-head-l">
                      <Activity size={13} strokeWidth={1.8} />
                      <span>Что чувствую в глубине</span>
                    </span>
                  </div>
                  <div className="si-dual-text">
                    {currentSensation?.feltSensationRu || 'Ткани спокойны.'}
                  </div>
                </div>

                {/* Click Hit / Miss Feedback */}
                {attemptFeedback && (
                  <div className={`si-feedback-banner ${attemptFeedback.hit ? 'is-hit' : 'is-miss'}`}>
                    {attemptFeedback.hit ? (
                      <CheckCircle2 size={16} style={{ flex: 'none', marginTop: 1 }} />
                    ) : (
                      <AlertCircle size={16} style={{ flex: 'none', marginTop: 1 }} />
                    )}
                    <span>{attemptFeedback.text}</span>
                  </div>
                )}
              </div>
            </section>
          </main>

          <div className="hint">
            <div className="hint-g">
              <span className="key">Наведение</span>
              <span>Прощупать очаг боли</span>
              <span className="key">ЛКМ</span>
              <span>Нанести / наложить прямо на точку</span>
              <span className="key">Esc</span>
              <span>Отмена</span>
            </div>
            <div>Попадание зависит от локализации боли и чёткости ощущений</div>
          </div>
        </div>
      </div>
    </ShadowHost>
  );
};

export const LimbTreatmentModal: React.FC<LimbTreatmentModalProps> = ({
  isOpen,
  onClose,
  player,
  itemIndex,
  targetItem,
  onApplyTreatment
}) => {
  if (!isOpen || !player || !player.bodyState || !targetItem) return null;
  return (
    <LimbTreatmentModalContent
      onClose={onClose}
      player={player}
      itemIndex={itemIndex}
      targetItem={targetItem}
      onApplyTreatment={onApplyTreatment}
    />
  );
};
