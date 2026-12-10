/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import React, { useRef, useState } from 'react';
import { BodyPartKey, BodyPartsMap, BodyState, Injury, Player } from '../types';
import {
  ANATOMY_ZONE_CENTERS,
  EXTERNAL_BODY_PART_KEYS,
  INTERNAL_ORGAN_KEYS,
  ensureFullBodyPartsMap,
  getInjurySpot,
  isInternalOrganKey
} from '../bodySystem';
import { computeSensoryPrecision, getBodyPartLabel } from '../sensations';

export type AnatomyViewLayer = 'external' | 'internal';

export interface AnatomyClickFeedback {
  x: number;
  y: number;
  hit: boolean;
  stamp: number;
}

interface AnatomyModelSvgProps {
  player: Player;
  selectedPart: BodyPartKey;
  viewLayer: AnatomyViewLayer;
  onSelectPart: (part: BodyPartKey) => void;
  targetingMode?: boolean;
  onHoverPoint?: (partKey: BodyPartKey | null, svgX: number, svgY: number) => void;
  onTargetClick?: (partKey: BodyPartKey, svgX: number, svgY: number) => void;
  lastFeedback?: AnatomyClickFeedback | null;
  showVisualLayer?: boolean;
  showSensoryLayer?: boolean;
}

const EXTERNAL_PATHS: Record<string, string> = {
  head: 'M110 12 C97 12 91 21 92 34 C92.5 42 96 49 102 53 L118 53 C124 49 127.5 42 128 34 C129 21 123 12 110 12 Z',
  neck: 'M102 53 L118 53 L119 67 L101 67 Z',
  torso: 'M82 68 L101 66 L119 66 L138 68 C143 70 144 77 142 89 L136 121 L84 121 L78 89 C76 77 77 70 82 68 Z',
  abdomen: 'M84 121 L136 121 L134 156 C134 162 128 167 119 169 L110 171 L101 169 C92 167 86 162 86 156 Z',
  leftArm: 'M80 69 C71 71 65 78 62 90 L57 116 L69 120 L77 88 Z',
  leftForearm: 'M57 116 L69 120 L60 158 L48 156 Z',
  leftHand: 'M48 156 L60 158 L55 178 C53 185 45 186 41 182 C38 178 40 170 43 163 Z',
  rightArm: 'M140 69 C149 71 155 78 158 90 L163 116 L151 120 L143 88 Z',
  rightForearm: 'M163 116 L151 120 L160 158 L172 156 Z',
  rightHand: 'M172 156 L160 158 L165 178 C167 185 175 186 179 182 C182 178 180 170 177 163 Z',
  leftLeg: 'M86 162 L108 169 L104 227 L83 227 Z',
  leftShin: 'M83 227 L104 227 L98 293 L82 293 Z',
  leftFoot: 'M82 293 L98 293 L99 314 C99 320 92 323 81 323 C73 323 70 318 74 311 Z',
  rightLeg: 'M134 162 L112 169 L116 227 L137 227 Z',
  rightShin: 'M137 227 L116 227 L122 293 L138 293 Z',
  rightFoot: 'M138 293 L122 293 L121 314 C121 320 128 323 139 323 C147 323 150 318 146 311 Z'
};

interface OrganRenderDef {
  key: BodyPartKey;
  paths: string[];
}

const INTERNAL_ORGANS: OrganRenderDef[] = [
  {
    key: 'brain',
    paths: [
      'M110 18 C100 18 96 24 96 31 C96 37 101 40 109 40 L109 18 Z',
      'M111 18 C120 18 124 24 124 31 C124 37 119 40 111 40 Z'
    ]
  },
  {
    key: 'lungs',
    paths: [
      'M107 76 C100 76 92 84 89 96 C87 105 90 111 98 111 C104 111 107 107 107 100 Z',
      'M113 76 C120 76 128 84 131 96 C133 105 130 111 122 111 C116 111 113 107 113 100 Z'
    ]
  },
  {
    key: 'heart',
    paths: [
      'M113 88 C109 88 107 92 108 97 C109 103 114 108 119 108 C123 108 125 103 123 97 C121 91 117 88 113 88 Z'
    ]
  },
  {
    key: 'liver',
    paths: [
      'M90 121 L110 121 C109 128 102 136 93 138 C89 138 88 131 90 121 Z'
    ]
  },
  {
    key: 'stomach',
    paths: [
      'M115 121 C122 121 127 127 126 134 C125 141 118 144 112 141 C108 139 111 132 114 128 Z'
    ]
  },
  {
    key: 'kidneys',
    paths: [
      'M95 142 C91 142 89 146 90 151 C91 155 95 157 98 154 C99 150 98 143 95 142 Z',
      'M125 142 C129 142 131 146 130 151 C129 155 125 157 122 154 C121 150 122 143 125 142 Z'
    ]
  }
];

function classifyPartVisualState(
  partKey: BodyPartKey,
  injuries: Injury[],
  bs: BodyState,
  player: Player
): { fill: string; stroke: string } {
  const hasUntreatedSevere = injuries.some(
    i => !i.treated && (i.type === 'bleeding' || i.type === 'internal_bleeding' || i.type === 'fracture' || (i.type === 'burn' && (i.burnDegree || 1) >= 2))
  );
  const hasUntreatedAny = injuries.some(i => !i.treated);
  const hasTreated = injuries.length > 0 && !hasUntreatedAny;

  if (hasUntreatedSevere) {
    return { fill: 'rgba(229, 72, 77, 0.25)', stroke: '#e5484d' };
  }
  if (hasUntreatedAny) {
    return { fill: 'rgba(224, 171, 69, 0.22)', stroke: '#e0ab45' };
  }
  if (hasTreated) {
    return { fill: 'rgba(201, 146, 43, 0.14)', stroke: '#c9922b' };
  }

  // Physiological tint for stressed organs / cold extremities even without trauma
  const temp = bs.temperature ?? 36.6;
  const co = bs.coPoisoning ?? 0;
  const suff = bs.suffocationLevel ?? 0;
  const ox = bs.oxygenDebt ?? 0;
  const hr = bs.heartRate ?? 72;
  const nausea = player.needs?.nausea ?? 0;
  const hunger = player.needs?.hunger ?? 100;
  const thirst = player.needs?.thirst ?? 100;

  if (partKey === 'brain' && (co > 15 || (bs.dizziness ?? 0) > 25 || (bs.tinnitusTimer ?? 0) > 0 || temp > 38.0)) {
    return { fill: 'rgba(224, 171, 69, 0.24)', stroke: '#e0ab45' };
  }
  if (partKey === 'lungs' && (co > 12 || suff > 12 || ox > 45)) {
    return { fill: co > 40 || suff > 40 ? 'rgba(229, 72, 77, 0.24)' : 'rgba(224, 171, 69, 0.22)', stroke: co > 40 ? '#e5484d' : '#e0ab45' };
  }
  if (partKey === 'heart' && (hr > 115 || (bs.panicLevel ?? 0) > 35 || (bs.bloodLoss ?? 0) > 18)) {
    return { fill: 'rgba(229, 72, 77, 0.22)', stroke: '#e5484d' };
  }
  if (partKey === 'stomach' && (nausea > 25 || hunger < 30 || (player.needs?.fullness ?? 0) > 82)) {
    return { fill: 'rgba(224, 171, 69, 0.22)', stroke: '#e0ab45' };
  }
  if (partKey === 'kidneys' && (thirst < 32 || (bs.hydration ?? thirst) < 32)) {
    return { fill: 'rgba(224, 171, 69, 0.2)', stroke: '#e0ab45' };
  }

  // Cold periphery tint
  if (
    temp < 35.7 &&
    (partKey === 'leftHand' || partKey === 'rightHand' || partKey === 'leftFoot' || partKey === 'rightFoot' || partKey === 'head')
  ) {
    return { fill: 'rgba(130, 184, 240, 0.18)', stroke: '#7aaee0' };
  }

  return { fill: 'rgba(154, 201, 133, 0.12)', stroke: 'rgba(154, 201, 133, 0.68)' };
}

/** Render strictly what is VISUALLY SEEN on the skin/body */
function renderVisibleInjuryMark(partKey: BodyPartKey, injury: Injury) {
  if (isInternalOrganKey(partKey)) return null;
  const { x, y } = getInjurySpot(partKey, injury);

  // Internal bleeding and closed fractures do NOT show X-ray bones or open blood!
  if (injury.type === 'internal_bleeding') {
    // Only subtle skin pallor/guarding ring if untreated — no blood spot
    return (
      <g key={`vis_${injury.id}`} transform={`translate(${x}, ${y})`} style={{ pointerEvents: 'none' }}>
        <ellipse cx="0" cy="0" rx="6.5" ry="5" fill="rgba(218, 224, 232, 0.14)" />
      </g>
    );
  }

  if (injury.treated) {
    const tw = injury.treatedWith || 'bandage';
    if (tw === 'splint') {
      return (
        <g key={`vis_${injury.id}`} transform={`translate(${x}, ${y})`} style={{ pointerEvents: 'none' }}>
          <rect x="-4" y="-11" width="8" height="22" rx="2.5" fill="rgba(212, 184, 134, 0.85)" stroke="#8c6c3b" strokeWidth="1" />
          <line x1="-4.5" y1="-5" x2="4.5" y2="-5" stroke="#efe9dc" strokeWidth="2.2" />
          <line x1="-4.5" y1="5" x2="4.5" y2="5" stroke="#efe9dc" strokeWidth="2.2" />
        </g>
      );
    }
    if (tw === 'medical_patch' || tw === 'patch_bactericidal_single') {
      return (
        <g key={`vis_${injury.id}`} transform={`translate(${x}, ${y}) rotate(-18)`} style={{ pointerEvents: 'none' }}>
          <rect x="-7" y="-2.6" width="14" height="5.2" rx="1.6" fill="#dfd2b5" stroke="#b6a584" strokeWidth="0.7" />
          <rect x="-2.4" y="-2" width="4.8" height="4" rx="0.8" fill="#f5f1e6" />
        </g>
      );
    }
    if (tw === 'zelenka') {
      return (
        <g key={`vis_${injury.id}`} transform={`translate(${x}, ${y})`} style={{ pointerEvents: 'none' }}>
          <ellipse cx="0" cy="0" rx="6" ry="4.5" fill="rgba(28, 168, 92, 0.56)" />
        </g>
      );
    }
    if (tw === 'iodine') {
      return (
        <g key={`vis_${injury.id}`} transform={`translate(${x}, ${y})`} style={{ pointerEvents: 'none' }}>
          <g stroke="rgba(196, 118, 34, 0.78)" strokeWidth="1.1">
            <line x1="-5" y1="-3" x2="5" y2="-3" />
            <line x1="-5" y1="2" x2="5" y2="2" />
            <line x1="-2.5" y1="-5" x2="-2.5" y2="5" />
            <line x1="2.5" y1="-5" x2="2.5" y2="5" />
          </g>
        </g>
      );
    }
    if (tw === 'panthenol' || tw === 'panthenol_spray' || tw === 'panthenol_foam' || tw === 'spasatel_ointment' || tw === 'diclofenac_gel') {
      return (
        <g key={`vis_${injury.id}`} transform={`translate(${x}, ${y})`} style={{ pointerEvents: 'none' }}>
          <ellipse cx="0" cy="0" rx="7" ry="5" fill="rgba(182, 232, 245, 0.36)" stroke="rgba(220, 246, 255, 0.65)" strokeWidth="0.8" />
        </g>
      );
    }
    // Bandage / antiseptic / medkit wrap
    return (
      <g key={`vis_${injury.id}`} transform={`translate(${x}, ${y})`} style={{ pointerEvents: 'none' }}>
        <g stroke="#ece9df" strokeWidth="2.4" strokeLinecap="round">
          <line x1="-7" y1="-3.5" x2="7" y2="-1" />
          <line x1="-7.5" y1="0.8" x2="7.5" y2="3" />
          <line x1="-6" y1="4.2" x2="6.5" y2="1.2" />
        </g>
      </g>
    );
  }

  // UNTREATED visible surface appearance
  if (injury.type === 'fracture') {
    // Closed fracture: ONLY swelling & faint subcutaneous bruising, NO broken bone visual
    return (
      <g key={`vis_${injury.id}`} transform={`translate(${x}, ${y})`} style={{ pointerEvents: 'none' }}>
        <ellipse cx="0" cy="0" rx="7.5" ry="6" fill="rgba(148, 126, 178, 0.28)" />
        <ellipse cx="1" cy="1" rx="4.5" ry="3.5" fill="rgba(217, 134, 114, 0.22)" />
      </g>
    );
  }

  if (injury.type === 'sprain') {
    return (
      <g key={`vis_${injury.id}`} transform={`translate(${x}, ${y})`} style={{ pointerEvents: 'none' }}>
        <ellipse cx="0" cy="0" rx="6.5" ry="4.8" fill="rgba(224, 166, 108, 0.32)" />
      </g>
    );
  }

  if (injury.type === 'bleeding') {
    return (
      <g key={`vis_${injury.id}`} transform={`translate(${x}, ${y})`} style={{ pointerEvents: 'none' }}>
        <path d="M-6 -2 Q0 1 6 -3" fill="none" stroke="#e53e46" strokeWidth="2.3" strokeLinecap="round" />
        <path d="M-1.2 0 C1 3 1.8 5 1.8 6.4 A1.8 1.8 0 1 1 -1.8 6.4 C-1.8 5 -1.2 3 -1.2 0 Z" fill="#dc2626" />
        <circle cx="3.8" cy="4.2" r="1.2" fill="#dc2626" />
      </g>
    );
  }

  if (injury.type === 'burn') {
    const deg = injury.burnDegree || 1;
    if (deg >= 3) {
      return (
        <g key={`vis_${injury.id}`} transform={`translate(${x}, ${y})`} style={{ pointerEvents: 'none' }}>
          <ellipse cx="0" cy="0" rx="8" ry="6" fill="rgba(220, 58, 42, 0.45)" />
          <ellipse cx="0" cy="0" rx="4.8" ry="3.4" fill="rgba(42, 24, 22, 0.88)" stroke="rgba(235, 110, 74, 0.7)" strokeWidth="0.7" />
        </g>
      );
    }
    if (deg === 2) {
      return (
        <g key={`vis_${injury.id}`} transform={`translate(${x}, ${y})`} style={{ pointerEvents: 'none' }}>
          <ellipse cx="0" cy="0" rx="7.5" ry="5.5" fill="rgba(232, 78, 56, 0.44)" />
          <circle cx="-2.2" cy="-1.2" r="2.1" fill="rgba(255, 226, 198, 0.72)" stroke="rgba(235, 100, 70, 0.7)" strokeWidth="0.6" />
          <circle cx="2.5" cy="1.4" r="1.7" fill="rgba(255, 226, 198, 0.72)" stroke="rgba(235, 100, 70, 0.7)" strokeWidth="0.6" />
        </g>
      );
    }
    return (
      <g key={`vis_${injury.id}`} transform={`translate(${x}, ${y})`} style={{ pointerEvents: 'none' }}>
        <ellipse cx="0" cy="0" rx="7" ry="5" fill="rgba(235, 92, 68, 0.36)" />
      </g>
    );
  }

  if (injury.type === 'bruise') {
    return (
      <g key={`vis_${injury.id}`} transform={`translate(${x}, ${y})`} style={{ pointerEvents: 'none' }}>
        <ellipse cx="0" cy="0" rx="7.2" ry="5.2" fill="rgba(104, 72, 138, 0.56)" />
        <ellipse cx="1.2" cy="0.8" rx="4.2" ry="2.8" fill="rgba(68, 48, 102, 0.52)" />
      </g>
    );
  }

  // Abrasion
  return (
    <g key={`vis_${injury.id}`} transform={`translate(${x}, ${y})`} style={{ pointerEvents: 'none' }}>
      <g stroke="#e0746a" strokeWidth="1.3" strokeLinecap="round" opacity="0.82">
        <line x1="-5" y1="-2" x2="3" y2="1" />
        <line x1="-3" y1="1.5" x2="5" y2="-1" />
        <line x1="-4" y1="3.5" x2="2" y2="2.5" />
      </g>
    </g>
  );
}

/** Render FELT pain waves / hidden deep pain markers (fractures, internal bleeds, deep sprains, pain pulse) */
function renderFeltInjuryPulse(partKey: BodyPartKey, injury: Injury, clarity: number, viewLayer: AnatomyViewLayer) {
  if (injury.treated) return null;
  const isOrgan = isInternalOrganKey(partKey);
  if (viewLayer === 'external' && isOrgan) {
    // Still render subtle deep organ distress pulse on external silhouette so user notices internal trouble!
    const c = ANATOMY_ZONE_CENTERS[partKey];
    return (
      <g key={`felt_org_${injury.id}`} transform={`translate(${c.x}, ${c.y})`} style={{ pointerEvents: 'none' }}>
        <circle r="11" fill="none" stroke="rgba(229, 72, 77, 0.58)" strokeWidth="1.3" strokeDasharray="3 3" />
        <circle r="5" fill="rgba(229, 72, 77, 0.28)" />
      </g>
    );
  }
  if (viewLayer === 'internal' && !isOrgan && injury.type !== 'internal_bleeding') {
    return null;
  }

  const { x, y } = getInjurySpot(partKey, injury);
  // When clarity is low (analgesic), make sensory focus wider/fainter to convey numbing
  const blurOpacity = 0.42 + clarity * 0.55;
  const diffuseScale = clarity < 0.55 ? 1.4 : 1.0;

  if (injury.type === 'fracture') {
    return (
      <g
        key={`felt_${injury.id}`}
        transform={`translate(${x}, ${y}) scale(${diffuseScale})`}
        opacity={blurOpacity}
        style={{ pointerEvents: 'none' }}
      >
        <circle r="8.5" fill="rgba(240, 194, 100, 0.16)" stroke="#f0c264" strokeWidth="1.2" strokeDasharray="2.5 2" />
        {/* Radiating lancinating pain spikes — NOT an X-ray bone */}
        <g stroke="#f0c264" strokeWidth="1.5" strokeLinecap="round">
          <line x1="0" y1="-12" x2="0" y2="-7.5" />
          <line x1="0" y1="7.5" x2="0" y2="12" />
          <line x1="-12" y1="0" x2="-7.5" y2="0" />
          <line x1="7.5" y1="0" x2="12" y2="0" />
          <line x1="-8" y1="-8" x2="-5" y2="-5" />
          <line x1="5" y1="5" x2="8" y2="8" />
        </g>
        <circle r="2.2" fill="#f0c264" />
      </g>
    );
  }

  if (injury.type === 'internal_bleeding') {
    return (
      <g
        key={`felt_${injury.id}`}
        transform={`translate(${x}, ${y}) scale(${diffuseScale})`}
        opacity={blurOpacity}
        style={{ pointerEvents: 'none' }}
      >
        <circle r="13" fill="rgba(229, 72, 77, 0.16)" stroke="rgba(229, 72, 77, 0.72)" strokeWidth="1.2" strokeDasharray="3 2.5" />
        <circle r="7.5" fill="rgba(229, 72, 77, 0.24)" stroke="#e5484d" strokeWidth="1.2" />
        <circle r="3" fill="#e5484d" />
      </g>
    );
  }

  if (injury.type === 'sprain') {
    return (
      <g
        key={`felt_${injury.id}`}
        transform={`translate(${x}, ${y}) scale(${diffuseScale})`}
        opacity={blurOpacity}
        style={{ pointerEvents: 'none' }}
      >
        <circle r="8" fill="none" stroke="#e0ab45" strokeWidth="1.2" strokeDasharray="2 2" />
        <circle r="2.2" fill="#e0ab45" />
      </g>
    );
  }

  // Visible injuries also emit subtle felt pain ring (dimmed by analgesics)
  return (
    <g
      key={`felt_${injury.id}`}
      transform={`translate(${x}, ${y}) scale(${diffuseScale})`}
      opacity={blurOpacity * 0.85}
      style={{ pointerEvents: 'none' }}
    >
      <circle
        r="9.5"
        fill="none"
        stroke={injury.type === 'bleeding' || injury.type === 'burn' ? 'rgba(242, 130, 110, 0.75)' : 'rgba(224, 171, 69, 0.6)'}
        strokeWidth="1"
        strokeDasharray="2 2.5"
      />
    </g>
  );
}

export const AnatomyModelSvg: React.FC<AnatomyModelSvgProps> = ({
  player,
  selectedPart,
  viewLayer,
  onSelectPart,
  targetingMode = false,
  onHoverPoint,
  onTargetClick,
  lastFeedback = null,
  showVisualLayer = true,
  showSensoryLayer = true
}) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const [hoverSvg, setHoverSvg] = useState<{ x: number; y: number; partKey: BodyPartKey | null } | null>(null);

  const bs: BodyState = player.bodyState!;
  const partsMap: BodyPartsMap = ensureFullBodyPartsMap(bs?.bodyParts);
  const { clarity } = computeSensoryPrecision(player);
  const heartRate = Math.max(48, Math.round(bs?.heartRate || 72));
  const breathSec = Math.max(1.1, 3.6 - Math.min(2.2, ((bs?.oxygenDebt || 0) + (bs?.suffocationLevel || 0)) * 0.022));
  const beatSec = Math.max(0.42, 60 / heartRate);

  const clientToSvgCoords = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const ctm = svg.getScreenCTM();
    if (!ctm) return null;
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const transformed = pt.matrixTransform(ctm.inverse());
    return {
      x: Math.max(0, Math.min(220, Math.round(transformed.x * 10) / 10)),
      y: Math.max(0, Math.min(340, Math.round(transformed.y * 10) / 10))
    };
  };

  const resolvePartFromEventTarget = (target: EventTarget | null): BodyPartKey | null => {
    let el = target as Element | null;
    while (el && el !== svgRef.current) {
      const partAttr = el.getAttribute?.('data-part') as BodyPartKey | null;
      if (partAttr) return partAttr;
      el = el.parentElement;
    }
    return null;
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!targetingMode) return;
    const coords = clientToSvgCoords(e.clientX, e.clientY);
    if (!coords) return;
    const partKey = resolvePartFromEventTarget(e.target);
    setHoverSvg({ x: coords.x, y: coords.y, partKey });
    onHoverPoint?.(partKey, coords.x, coords.y);
  };

  const handleSvgPointerLeave = () => {
    if (!targetingMode) return;
    setHoverSvg(null);
    onHoverPoint?.(null, 0, 0);
  };

  const handleZoneClick = (partKey: BodyPartKey, e: React.MouseEvent<SVGGElement>) => {
    e.stopPropagation();
    const coords = clientToSvgCoords(e.clientX, e.clientY);
    if (targetingMode && onTargetClick && coords) {
      onTargetClick(partKey, coords.x, coords.y);
    } else {
      onSelectPart(partKey);
    }
  };

  const coLevel = Math.max(bs?.coPoisoning ?? 0, bs?.suffocationLevel ?? 0);
  const dizLevel = Math.max(bs?.dizziness ?? 0, coLevel * 1.1);
  const nauseaLevel = player.needs?.nausea ?? 0;
  const hungerLevel = player.needs?.hunger ?? 100;
  const thirstLevel = player.needs?.thirst ?? 100;

  return (
    <svg
      ref={svgRef}
      viewBox="0 0 220 340"
      preserveAspectRatio="xMidYMid meet"
      onPointerMove={handleSvgPointerMove}
      onPointerLeave={handleSvgPointerLeave}
      style={{
        width: '100%',
        height: '100%',
        display: 'block',
        cursor: targetingMode ? 'crosshair' : 'default',
        userSelect: 'none'
      }}
    >
      <defs>
        <style>{`
          @keyframes anatomyBeat {
            0%, 100% { transform: scale(1); }
            18% { transform: scale(1.07); }
            36% { transform: scale(1); }
          }
          @keyframes anatomyBreath {
            0%, 100% { transform: scale(1); }
            50% { transform: scale(1.04); }
          }
          @keyframes anatomyRipple {
            0% { r: 3; opacity: 0.95; }
            100% { r: 22; opacity: 0; }
          }
        `}</style>
      </defs>

      {/* Subtle medical grid / axis hairline behind body */}
      <line x1="110" y1="8" x2="110" y2="332" stroke="rgba(255,255,255,0.04)" strokeWidth="1" strokeDasharray="3 4" />
      <line x1="30" y1="121" x2="190" y2="121" stroke="rgba(255,255,255,0.035)" strokeWidth="1" strokeDasharray="2 4" />

      {/* 1. EXTERNAL 16 BODY SEGMENTS */}
      {EXTERNAL_BODY_PART_KEYS.map(partKey => {
        const d = EXTERNAL_PATHS[partKey];
        if (!d) return null;
        const injuries = partsMap[partKey] || [];
        const st = classifyPartVisualState(partKey, injuries, bs, player);
        const isSelected = selectedPart === partKey;

        const fill =
          viewLayer === 'internal'
            ? 'rgba(233, 230, 223, 0.045)'
            : st.fill;
        const stroke =
          viewLayer === 'internal'
            ? 'rgba(233, 230, 223, 0.18)'
            : isSelected
            ? '#f0c264'
            : st.stroke;
        const strokeWidth = viewLayer === 'internal' ? 1 : isSelected ? 2.1 : 1.2;

        return (
          <g
            key={partKey}
            data-part={partKey}
            onClick={viewLayer === 'external' ? (e => handleZoneClick(partKey, e)) : undefined}
            style={{
              cursor: viewLayer === 'external' ? (targetingMode ? 'crosshair' : 'pointer') : 'default',
              pointerEvents: viewLayer === 'internal' ? 'none' : 'auto'
            }}
            role={viewLayer === 'external' ? 'button' : undefined}
            aria-label={getBodyPartLabel(partKey)}
          >
            <path d={d} fill={fill} stroke={stroke} strokeWidth={strokeWidth} strokeLinejoin="round" />

            {viewLayer === 'external' && showVisualLayer && injuries.map(inj => renderVisibleInjuryMark(partKey, inj))}
            {showSensoryLayer &&
              injuries.map(inj => renderFeltInjuryPulse(partKey, inj, clarity, viewLayer))}
          </g>
        );
      })}

      {/* 2. INTERNAL ORGANS LAYER */}
      {viewLayer === 'internal' ? (
        <g>
          {INTERNAL_ORGANS.map(org => {
            const injuries = partsMap[org.key] || [];
            const st = classifyPartVisualState(org.key, injuries, bs, player);
            const isSelected = selectedPart === org.key;
            const center = ANATOMY_ZONE_CENTERS[org.key];

            const animStyle: React.CSSProperties =
              org.key === 'heart'
                ? {
                    transformOrigin: `${center.x}px ${center.y}px`,
                    animation: `anatomyBeat ${beatSec.toFixed(2)}s ease-in-out infinite`
                  }
                : org.key === 'lungs'
                ? {
                    transformOrigin: `${center.x}px ${center.y}px`,
                    animation: `anatomyBreath ${breathSec.toFixed(2)}s ease-in-out infinite`
                  }
                : {};

            return (
              <g
                key={org.key}
                data-part={org.key}
                onClick={e => handleZoneClick(org.key, e)}
                style={{ cursor: targetingMode ? 'crosshair' : 'pointer', ...animStyle }}
                role="button"
                aria-label={getBodyPartLabel(org.key)}
              >
                {org.paths.map((p, idx) => (
                  <path
                    key={`${org.key}_p${idx}`}
                    d={p}
                    fill={st.fill}
                    stroke={isSelected ? '#f0c264' : st.stroke}
                    strokeWidth={isSelected ? 2 : 1.25}
                    strokeLinejoin="round"
                  />
                ))}

                {showSensoryLayer &&
                  injuries.map(inj => renderFeltInjuryPulse(org.key, inj, clarity, 'internal'))}

                {/* Subtle physiological markers inside healthy-but-stressed organs */}
                {showSensoryLayer && injuries.length === 0 && (
                  <>
                    {org.key === 'brain' && (dizLevel > 18 || coLevel > 15 || (bs.tinnitusTimer ?? 0) > 0) && (
                      <circle cx={center.x} cy={center.y} r="9" fill="none" stroke="#e0ab45" strokeWidth="1" strokeDasharray="2 2" />
                    )}
                    {org.key === 'stomach' && (nauseaLevel > 25 || hungerLevel < 35) && (
                      <circle cx={center.x} cy={center.y} r="7" fill="none" stroke="#e0ab45" strokeWidth="1" strokeDasharray="2 2" />
                    )}
                    {org.key === 'kidneys' && thirstLevel < 35 && (
                      <>
                        <circle cx="95" cy="149" r="5.5" fill="none" stroke="#e0ab45" strokeWidth="1" strokeDasharray="2 2" />
                        <circle cx="125" cy="149" r="5.5" fill="none" stroke="#e0ab45" strokeWidth="1" strokeDasharray="2 2" />
                      </>
                    )}
                  </>
                )}
              </g>
            );
          })}
        </g>
      ) : (
        /* Even on External layer, show subtle internal organ distress aura if injured or heavily symptomatic */
        showSensoryLayer && (
          <g style={{ pointerEvents: 'none' }}>
            {INTERNAL_ORGAN_KEYS.map(orgKey => {
              const injuries = partsMap[orgKey] || [];
              const hasUntreated = injuries.some(i => !i.treated);
              const c = ANATOMY_ZONE_CENTERS[orgKey];
              const organStressed =
                hasUntreated ||
                (orgKey === 'heart' && (heartRate > 120 || (bs.bloodLoss ?? 0) > 20)) ||
                (orgKey === 'lungs' && coLevel > 25) ||
                (orgKey === 'brain' && coLevel > 25) ||
                (orgKey === 'stomach' && nauseaLevel > 45);
              if (!organStressed) return null;
              return (
                <circle
                  key={`ext_aura_${orgKey}`}
                  cx={c.x}
                  cy={c.y}
                  r={hasUntreated ? 10 : 7}
                  fill="none"
                  stroke={hasUntreated ? 'rgba(229, 72, 77, 0.58)' : 'rgba(224, 171, 69, 0.42)'}
                  strokeWidth="1.2"
                  strokeDasharray="2.5 2.5"
                />
              );
            })}
          </g>
        )
      )}

      {/* 3. TARGETING RETICLE & LAST CLICK FEEDBACK RIPPLE */}
      {targetingMode && hoverSvg && hoverSvg.partKey && (
        <g transform={`translate(${hoverSvg.x}, ${hoverSvg.y})`} style={{ pointerEvents: 'none' }}>
          <circle
            r={clarity < 0.55 ? 14 : 10}
            fill="rgba(224, 171, 69, 0.1)"
            stroke="#f0c264"
            strokeWidth="1.1"
            strokeDasharray="3 2"
          />
          <circle r="1.8" fill="#f0c264" />
        </g>
      )}

      {lastFeedback && (
        <g key={lastFeedback.stamp} transform={`translate(${lastFeedback.x}, ${lastFeedback.y})`} style={{ pointerEvents: 'none' }}>
          <circle
            r="6"
            fill="none"
            stroke={lastFeedback.hit ? '#9ac985' : '#e5484d'}
            strokeWidth="2"
            style={{ animation: 'anatomyRipple 0.55s ease-out forwards' }}
          />
        </g>
      )}
    </svg>
  );
};
