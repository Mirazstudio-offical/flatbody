/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import React, { useId, useMemo } from 'react';
import { VehicleControlTheme } from './vehicleControlStyles';
import { getControlTextures } from './controlTextures';

interface ShiftKnobModelProps {
  theme: VehicleControlTheme;
  isAuto: boolean;
  isTractor: boolean;
  is6Speed: boolean;
  isHydro2Range?: boolean;
  currentGearKey: string;
  localRange?: 1 | 2;
  tiltX: number;
  tiltY: number;
}

/** Authentic engraved H-gate shift diagram for manual shift knob medallions (zero brand/arcade text). */
const ShiftPatternEngraving: React.FC<{
  is6Speed: boolean;
  isTractor: boolean;
  strokeColor: string;
  textColor: string;
  reverseAccent?: string;
  scale?: number;
}> = ({
  is6Speed,
  isTractor,
  strokeColor,
  textColor,
  reverseAccent,
  scale = 1,
}) => {
  const revFill = reverseAccent || textColor;

  if (isTractor) {
    return (
      <g transform={`translate(60,60) scale(${scale})`}>
        <line x1="-15" y1="-8" x2="-15" y2="8" stroke={strokeColor} strokeWidth="1.5" strokeLinecap="round" />
        <line x1="-5" y1="-8" x2="-5" y2="8" stroke={strokeColor} strokeWidth="1.5" strokeLinecap="round" />
        <line x1="5" y1="-8" x2="5" y2="8" stroke={strokeColor} strokeWidth="1.5" strokeLinecap="round" />
        <line x1="15" y1="-8" x2="15" y2="8" stroke={strokeColor} strokeWidth="1.5" strokeLinecap="round" />
        <line x1="-15" y1="0" x2="15" y2="0" stroke={strokeColor} strokeWidth="1.5" strokeLinecap="round" />
        <text x="-15" y="-11" textAnchor="middle" fontSize="6" fontWeight="700" fill={textColor} fontFamily="sans-serif">I</text>
        <text x="-5" y="-11" textAnchor="middle" fontSize="6" fontWeight="700" fill={textColor} fontFamily="sans-serif">1</text>
        <text x="5" y="-11" textAnchor="middle" fontSize="6" fontWeight="700" fill={textColor} fontFamily="sans-serif">5</text>
        <text x="15" y="-11" textAnchor="middle" fontSize="6" fontWeight="700" fill={textColor} fontFamily="sans-serif">9</text>
        <text x="-15" y="16" textAnchor="middle" fontSize="6" fontWeight="700" fill={textColor} fontFamily="sans-serif">II</text>
        <text x="-5" y="16" textAnchor="middle" fontSize="6" fontWeight="700" fill={textColor} fontFamily="sans-serif">4</text>
        <text x="5" y="16" textAnchor="middle" fontSize="6" fontWeight="700" fill={textColor} fontFamily="sans-serif">2</text>
        <text x="15" y="16" textAnchor="middle" fontSize="6" fontWeight="700" fill={revFill} fontFamily="sans-serif">R</text>
      </g>
    );
  }

  if (is6Speed) {
    return (
      <g transform={`translate(60,60) scale(${scale})`}>
        <line x1="-15" y1="-8" x2="-15" y2="0" stroke={strokeColor} strokeWidth="1.6" strokeLinecap="round" />
        <line x1="-5" y1="-8" x2="-5" y2="8" stroke={strokeColor} strokeWidth="1.6" strokeLinecap="round" />
        <line x1="5" y1="-8" x2="5" y2="8" stroke={strokeColor} strokeWidth="1.6" strokeLinecap="round" />
        <line x1="15" y1="-8" x2="15" y2="8" stroke={strokeColor} strokeWidth="1.6" strokeLinecap="round" />
        <line x1="-15" y1="0" x2="15" y2="0" stroke={strokeColor} strokeWidth="1.6" strokeLinecap="round" />
        <text x="-15" y="-11.5" textAnchor="middle" fontSize="6.8" fontWeight="700" fill={revFill} fontFamily="sans-serif">R</text>
        <text x="-5" y="-11.5" textAnchor="middle" fontSize="6.8" fontWeight="700" fill={textColor} fontFamily="sans-serif">1</text>
        <text x="5" y="-11.5" textAnchor="middle" fontSize="6.8" fontWeight="700" fill={textColor} fontFamily="sans-serif">3</text>
        <text x="15" y="-11.5" textAnchor="middle" fontSize="6.8" fontWeight="700" fill={textColor} fontFamily="sans-serif">5</text>
        <text x="-5" y="16.5" textAnchor="middle" fontSize="6.8" fontWeight="700" fill={textColor} fontFamily="sans-serif">2</text>
        <text x="5" y="16.5" textAnchor="middle" fontSize="6.8" fontWeight="700" fill={textColor} fontFamily="sans-serif">4</text>
        <text x="15" y="16.5" textAnchor="middle" fontSize="6.8" fontWeight="700" fill={textColor} fontFamily="sans-serif">6</text>
      </g>
    );
  }

  return (
    <g transform={`translate(60,60) scale(${scale})`}>
      <line x1="-11" y1="-8" x2="-11" y2="8" stroke={strokeColor} strokeWidth="1.7" strokeLinecap="round" />
      <line x1="0" y1="-8" x2="0" y2="8" stroke={strokeColor} strokeWidth="1.7" strokeLinecap="round" />
      <line x1="11" y1="-8" x2="11" y2="8" stroke={strokeColor} strokeWidth="1.7" strokeLinecap="round" />
      <line x1="-11" y1="0" x2="11" y2="0" stroke={strokeColor} strokeWidth="1.7" strokeLinecap="round" />
      <text x="-11" y="-11.5" textAnchor="middle" fontSize="7" fontWeight="700" fill={textColor} fontFamily="sans-serif">1</text>
      <text x="0" y="-11.5" textAnchor="middle" fontSize="7" fontWeight="700" fill={textColor} fontFamily="sans-serif">3</text>
      <text x="11" y="-11.5" textAnchor="middle" fontSize="7" fontWeight="700" fill={textColor} fontFamily="sans-serif">5</text>
      <text x="-11" y="16.5" textAnchor="middle" fontSize="7" fontWeight="700" fill={textColor} fontFamily="sans-serif">2</text>
      <text x="0" y="16.5" textAnchor="middle" fontSize="7" fontWeight="700" fill={textColor} fontFamily="sans-serif">4</text>
      <text x="11" y="16.5" textAnchor="middle" fontSize="7" fontWeight="700" fill={revFill} fontFamily="sans-serif">R</text>
    </g>
  );
};

export const ShiftKnobModel: React.FC<ShiftKnobModelProps> = ({
  theme,
  isAuto,
  is6Speed,
  tiltX,
  tiltY,
}) => {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const tex = useMemo(() => getControlTextures(), []);

  const id = (name: string) => `sk_${uid}_${name}`;

  return (
    <div
      className="relative w-14 h-14 flex items-center justify-center select-none"
      style={{
        transform: `perspective(300px) rotateX(${tiltY * 0.25}deg) rotateY(${tiltX * 0.25}deg)`,
        transition: 'transform 0.08s ease-out',
      }}
    >
      <svg
        viewBox="0 0 120 120"
        className="w-full h-full overflow-visible"
        style={{
          filter: 'drop-shadow(0 8px 12px rgba(0, 0, 0, 0.72))',
        }}
      >
        <defs>
          <pattern id={id('texLeather')} width="48" height="48" patternUnits="userSpaceOnUse">
            <rect width="48" height="48" fill="#1a1c21" />
            {tex.leatherPebble && (
              <image href={tex.leatherPebble} width="48" height="48" preserveAspectRatio="none" />
            )}
          </pattern>

          <pattern id={id('texCarbon')} width="24" height="24" patternUnits="userSpaceOnUse" patternTransform="rotate(18)">
            <rect width="24" height="24" fill="#141820" />
            {tex.carbonTwill && (
              <image href={tex.carbonTwill} width="24" height="24" preserveAspectRatio="none" />
            )}
          </pattern>

          <pattern id={id('texBrushed')} width="56" height="56" patternUnits="userSpaceOnUse" patternTransform="rotate(-22)">
            <rect width="56" height="56" fill="#cbd5e1" />
            {tex.brushedMetal && (
              <image href={tex.brushedMetal} width="56" height="56" preserveAspectRatio="none" />
            )}
          </pattern>

          <pattern id={id('texDarkBrushed')} width="56" height="56" patternUnits="userSpaceOnUse" patternTransform="rotate(-22)">
            <rect width="56" height="56" fill="#2c313b" />
            {tex.darkBrushedMetal && (
              <image href={tex.darkBrushedMetal} width="56" height="56" preserveAspectRatio="none" />
            )}
          </pattern>

          <pattern id={id('texBakelite')} width="48" height="48" patternUnits="userSpaceOnUse">
            <rect width="48" height="48" fill="#1a1816" />
            {tex.bakeliteGrain && (
              <image href={tex.bakeliteGrain} width="48" height="48" preserveAspectRatio="none" />
            )}
          </pattern>

          <pattern id={id('texRubber')} width="44" height="44" patternUnits="userSpaceOnUse">
            <rect width="44" height="44" fill="#1a1c20" />
            {tex.rubberTread && (
              <image href={tex.rubberTread} width="44" height="44" preserveAspectRatio="none" />
            )}
          </pattern>

          <radialGradient id={id('sphereShade')} cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.22" />
            <stop offset="38%" stopColor="#ffffff" stopOpacity="0.0" />
            <stop offset="76%" stopColor="#000000" stopOpacity="0.38" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0.82" />
          </radialGradient>

          <radialGradient id={id('glossSphereShade')} cx="33%" cy="28%" r="72%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.38" />
            <stop offset="32%" stopColor="#ffffff" stopOpacity="0.06" />
            <stop offset="74%" stopColor="#000000" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0.78" />
          </radialGradient>

          <linearGradient id={id('chrome')} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="28%" stopColor="#cbd5e1" />
            <stop offset="55%" stopColor="#475569" />
            <stop offset="85%" stopColor="#cbd5e1" />
            <stop offset="100%" stopColor="#1e293b" />
          </linearGradient>

          <linearGradient id={id('champagne')} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#f5f3ef" />
            <stop offset="48%" stopColor="#c7c2b9" />
            <stop offset="100%" stopColor="#57534e" />
          </linearGradient>

          <linearGradient id={id('brassCollar')} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#78350f" />
            <stop offset="35%" stopColor="#fbbf24" />
            <stop offset="60%" stopColor="#b45309" />
            <stop offset="85%" stopColor="#fde68a" />
            <stop offset="100%" stopColor="#451a03" />
          </linearGradient>

          <linearGradient id={id('anodizedRed')} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ef4444" />
            <stop offset="50%" stopColor="#b91c1c" />
            <stop offset="100%" stopColor="#450a0a" />
          </linearGradient>

          <radialGradient id={id('amberResin')} cx="36%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#fef3c7" stopOpacity="0.95" />
            <stop offset="28%" stopColor="#f59e0b" stopOpacity="0.92" />
            <stop offset="68%" stopColor="#b45309" stopOpacity="0.96" />
            <stop offset="92%" stopColor="#78350f" />
            <stop offset="100%" stopColor="#451a03" />
          </radialGradient>

          <linearGradient id={id('crystalTop')} x1="15%" y1="10%" x2="85%" y2="90%">
            <stop offset="0%" stopColor="#e2e8f0" stopOpacity="0.88" />
            <stop offset="40%" stopColor="#64748b" stopOpacity="0.72" />
            <stop offset="100%" stopColor="#0f172a" stopOpacity="0.95" />
          </linearGradient>
          <linearGradient id={id('crystalFacetA')} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#f8fafc" stopOpacity="0.8" />
            <stop offset="100%" stopColor="#334155" stopOpacity="0.9" />
          </linearGradient>
          <linearGradient id={id('crystalFacetB')} x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#94a3b8" stopOpacity="0.75" />
            <stop offset="100%" stopColor="#090d16" stopOpacity="0.96" />
          </linearGradient>
        </defs>

        {/* 1. RETRO: AMBER EPOXY RESIN KNOB WITH SUSPENDED 3D CRIMSON ROSE */}
        {theme === 'retro' && (
          <g>
            <path d="M 42 96 L 78 96 L 74 109 L 46 109 Z" fill={`url(#${id('chrome')})`} stroke="#334155" strokeWidth="1" />
            <circle cx="60" cy="58" r="46" fill={`url(#${id('amberResin')})`} stroke="#f59e0b" strokeWidth="1.2" strokeOpacity="0.45" />
            <circle cx="60" cy="64" r="35" fill="#451a03" opacity="0.34" />

            <g transform="translate(60, 60)">
              <path d="M 0 18 Q -3 30 0 38" stroke="#14532d" strokeWidth="3.2" fill="none" strokeLinecap="round" />
              <path d="M -1 26 Q -17 22 -14 14 Q -6 17 -1 26 Z" fill="#15803d" stroke="#052e16" strokeWidth="0.6" />
              <path d="M 1 23 Q 17 19 14 11 Q 6 14 1 23 Z" fill="#166534" stroke="#052e16" strokeWidth="0.6" />
              <path d="M -20 4 C -22 -14, -4 -22, 0 -22 C 6 -22, 22 -13, 20 4 C 18 17, -18 17, -20 4 Z" fill="#7f1d1d" />
              <path d="M -16 1 C -17 -13, 2 -19, 12 -10 C 18 -3, 14 11, 2 13 C -9 14, -15 9, -16 1 Z" fill="#991b1b" />
              <path d="M -12 -3 C -11 -13, 4 -14, 11 -7 C 14 -2, 10 8, 1 9 C -8 9, -12 4, -12 -3 Z" fill="#b91c1c" />
              <path d="M -8 -4 C -7 -11, 3 -12, 8 -6 C 10 -2, 6 5, -1 5 C -6 5, -9 1, -8 -4 Z" fill="#dc2626" />
              <path d="M -4 -4 C -3 -8, 3 -8, 5 -4 C 5 -1, 1 2, -2 1 Z" fill="#ef4444" />
              <path d="M -13 -6 A 14 12 0 0 1 8 -13" fill="none" stroke="#fca5a5" strokeWidth="0.9" strokeLinecap="round" opacity="0.55" />
              <path d="M -6 -6 A 7 6 0 0 1 5 -7" fill="none" stroke="#fecaca" strokeWidth="0.8" strokeLinecap="round" opacity="0.65" />
            </g>

            <circle cx="80" cy="36" r="1.5" fill="#fef3c7" opacity="0.72" />
            <circle cx="38" cy="76" r="1.2" fill="#fef3c7" opacity="0.65" />
            <circle cx="82" cy="74" r="1.4" fill="#fef3c7" opacity="0.68" />
            <circle cx="44" cy="40" r="0.9" fill="#ffffff" opacity="0.8" />

            <circle cx="60" cy="58" r="45.5" fill="none" stroke="#fde68a" strokeWidth="1" opacity="0.35" />
            <circle cx="60" cy="58" r="46" fill={`url(#${id('glossSphereShade')})`} />
            <ellipse cx="44" cy="32" rx="15" ry="7" fill="#ffffff" opacity="0.48" transform="rotate(-28 44 32)" />
          </g>
        )}

        {/* 2. SPORT: CARBON FIBER & BRUSHED TITANIUM BILLET KNOB */}
        {theme === 'sport' && (
          <g>
            <path d="M 41 94 L 79 94 L 75 108 L 45 108 Z" fill={`url(#${id('anodizedRed')})`} stroke="#450a0a" strokeWidth="1" />
            <circle cx="60" cy="58" r="45" fill={`url(#${id('texCarbon')})`} stroke="#0f172a" strokeWidth="1.5" />
            <circle cx="60" cy="58" r="45" fill={`url(#${id('glossSphereShade')})`} />
            <circle cx="60" cy="58" r="28" fill="none" stroke={`url(#${id('anodizedRed')})`} strokeWidth="2.8" />
            <circle cx="60" cy="58" r="25.5" fill={`url(#${id('texBrushed')})`} stroke="#334155" strokeWidth="1" />
            <circle cx="60" cy="58" r="25.5" fill={`url(#${id('sphereShade')})`} opacity="0.45" />

            {isAuto ? (
              <g>
                <circle cx="60" cy="58" r="14" fill="none" stroke="#475569" strokeWidth="1.2" />
                <circle cx="60" cy="58" r="4" fill="#991b1b" stroke="#450a0a" strokeWidth="0.8" />
              </g>
            ) : (
              <ShiftPatternEngraving
                is6Speed={is6Speed}
                isTractor={false}
                strokeColor="#1e293b"
                textColor="#0f172a"
                reverseAccent="#b91c1c"
                scale={0.96}
              />
            )}
          </g>
        )}

        {/* 3. LUXURY: FACETED SMOKED CRYSTAL & SATIN CHAMPAGNE SELECTOR */}
        {theme === 'luxury' && (
          <g>
            <path d="M 38 94 L 82 94 L 77 109 L 43 109 Z" fill={`url(#${id('champagne')})`} stroke="#3f3d38" strokeWidth="1" />
            <rect x="20" y="20" width="80" height="80" rx="26" fill={`url(#${id('texLeather')})`} stroke="#52525b" strokeWidth="1.5" />
            <rect x="20" y="20" width="80" height="80" rx="26" fill={`url(#${id('sphereShade')})`} opacity="0.7" />

            <polygon points="60,16 92,32 100,62 84,92 36,92 20,62 28,32" fill="#090d16" stroke={`url(#${id('champagne')})`} strokeWidth="1.6" />
            <polygon points="60,16 92,32 76,42 44,42 28,32" fill={`url(#${id('crystalFacetA')})`} />
            <polygon points="92,32 100,62 80,62 76,42" fill={`url(#${id('crystalFacetB')})`} />
            <polygon points="28,32 44,42 40,62 20,62" fill={`url(#${id('crystalFacetA')})`} opacity="0.7" />
            <polygon points="100,62 84,92 72,78 80,62" fill={`url(#${id('crystalFacetB')})`} />
            <polygon points="20,62 40,62 48,78 36,92" fill={`url(#${id('crystalFacetB')})`} />
            <polygon points="36,92 48,78 72,78 84,92" fill="#0f172a" />

            <polygon
              points="44,42 76,42 80,62 72,78 48,78 40,62"
              fill={`url(#${id('crystalTop')})`}
              stroke="#e2e8f0"
              strokeWidth="0.9"
              strokeOpacity="0.6"
            />
            <line x1="36" y1="36" x2="62" y2="26" stroke="#ffffff" strokeWidth="1.4" strokeLinecap="round" opacity="0.55" />
            <line x1="46" y1="45" x2="73" y2="45" stroke="#ffffff" strokeWidth="0.9" strokeLinecap="round" opacity="0.45" />
          </g>
        )}

        {/* 4. STANDARD: STITCHED LEATHER & PIANO-BLACK H-GATE MEDALLION */}
        {theme === 'standard' && (
          <g>
            <path d="M 43 96 L 77 96 L 74 108 L 46 108 Z" fill={`url(#${id('chrome')})`} stroke="#334155" strokeWidth="0.9" />
            <circle cx="60" cy="58" r="45" fill={`url(#${id('texLeather')})`} stroke="#1e222a" strokeWidth="1.4" />
            <path d="M 28 32 Q 36 58 29 86" fill="none" stroke="#525866" strokeWidth="1.1" strokeDasharray="2.5 2.5" />
            <path d="M 92 32 Q 84 58 91 86" fill="none" stroke="#525866" strokeWidth="1.1" strokeDasharray="2.5 2.5" />
            <circle cx="60" cy="58" r="45" fill={`url(#${id('sphereShade')})`} />
            <circle cx="60" cy="58" r="27" fill={`url(#${id('chrome')})`} />
            <circle cx="60" cy="58" r="24" fill="#090b10" stroke="#1e293b" strokeWidth="0.8" />
            <ellipse cx="52" cy="42" rx="11" ry="4" fill="#ffffff" opacity="0.14" transform="rotate(-18 52 42)" />

            {isAuto ? (
              <g>
                <rect x="52" y="45" width="16" height="26" rx="4" fill="#11151c" stroke="#334155" strokeWidth="0.9" />
                <line x1="60" y1="50" x2="60" y2="66" stroke="#64748b" strokeWidth="2" strokeLinecap="round" />
              </g>
            ) : (
              <ShiftPatternEngraving
                is6Speed={is6Speed}
                isTractor={false}
                strokeColor="#cbd5e1"
                textColor="#f1f5f9"
                reverseAccent="#f87171"
                scale={0.94}
              />
            )}
          </g>
        )}

        {/* 5. TRUCK: COMMERCIAL ERGONOMIC KNOB WITH RANGE SPLITTER VALVE */}
        {theme === 'truck' && (
          <g>
            <g transform="translate(8, 36)">
              <rect x="0" y="4" width="16" height="34" rx="4" fill="#181b21" stroke="#3f4652" strokeWidth="1" />
              <rect x="2" y="8" width="11" height="17" rx="2.5" fill="#2563eb" stroke="#1e3a8a" strokeWidth="0.9" opacity="0.88" />
              <line x1="4" y1="13" x2="11" y2="13" stroke="#93c5fd" strokeWidth="1" />
              <line x1="4" y1="16" x2="11" y2="16" stroke="#93c5fd" strokeWidth="1" />
              <line x1="4" y1="19" x2="11" y2="19" stroke="#93c5fd" strokeWidth="1" />
              <circle cx="8" cy="30" r="2.2" fill="#94a3b8" stroke="#090a0d" strokeWidth="0.6" />
            </g>

            <rect x="22" y="14" width="78" height="88" rx="26" fill={`url(#${id('texRubber')})`} stroke="#090a0d" strokeWidth="1.5" />
            <line x1="34" y1="88" x2="88" y2="88" stroke="#090a0d" strokeWidth="2" opacity="0.55" />
            <line x1="38" y1="94" x2="84" y2="94" stroke="#090a0d" strokeWidth="2" opacity="0.45" />
            <rect x="22" y="14" width="78" height="88" rx="26" fill={`url(#${id('sphereShade')})`} />

            <circle cx="61" cy="54" r="26" fill="#090b0f" stroke="#3f4652" strokeWidth="1.4" />
            <circle cx="61" cy="54" r="23" fill="#12151b" />
            {isAuto ? (
              <g transform="translate(1, -4)">
                <rect x="52" y="45" width="16" height="26" rx="3" fill="#0d1015" stroke="#475569" strokeWidth="0.9" />
                <line x1="60" y1="50" x2="60" y2="66" stroke="#94a3b8" strokeWidth="2" strokeLinecap="round" />
              </g>
            ) : (
              <g transform="translate(1, -6)">
                <ShiftPatternEngraving
                  is6Speed={is6Speed}
                  isTractor={false}
                  strokeColor="#94a3b8"
                  textColor="#e2e8f0"
                  reverseAccent="#fca5a5"
                  scale={0.94}
                />
              </g>
            )}
          </g>
        )}

        {/* 6. TRACTOR: MOLDED BAKELITE TEARDROP KNOB + BRASS LOCKNUT */}
        {theme === 'tractor' && (
          <g>
            <rect x="42" y="95" width="36" height="12" rx="3" fill={`url(#${id('brassCollar')})`} stroke="#451a03" strokeWidth="1" />
            {[46, 51, 56, 61, 66, 71].map((kx) => (
              <line key={kx} x1={kx} y1="96" x2={kx} y2="106" stroke="#451a03" strokeWidth="0.8" opacity="0.55" />
            ))}
            <circle cx="60" cy="57" r="45" fill={`url(#${id('texBakelite')})`} stroke="#0c0a09" strokeWidth="1.5" />
            <circle cx="60" cy="57" r="45" fill={`url(#${id('sphereShade')})`} />
            <circle cx="60" cy="57" r="27" fill="#13110f" stroke="#44403c" strokeWidth="1.4" />
            <g transform="translate(0, -3)">
              <ShiftPatternEngraving
                is6Speed={false}
                isTractor={true}
                strokeColor="#a8a29e"
                textColor="#e7e5e4"
                reverseAccent="#fbbf24"
                scale={1.04}
              />
            </g>
          </g>
        )}

        {/* 7. MACHINERY: INDUSTRIAL HYDROSTATIC CONTROL HANDLE */}
        {theme === 'machinery' && (
          <g>
            <rect x="38" y="92" width="44" height="14" rx="4" fill="#ca8a04" stroke="#451a03" strokeWidth="1.1" />
            <line x1="46" y1="93" x2="43" y2="105" stroke="#1c1917" strokeWidth="2.5" />
            <line x1="58" y1="93" x2="55" y2="105" stroke="#1c1917" strokeWidth="2.5" />
            <line x1="70" y1="93" x2="67" y2="105" stroke="#1c1917" strokeWidth="2.5" />

            <rect x="16" y="18" width="88" height="78" rx="18" fill={`url(#${id('texRubber')})`} stroke="#0c0a09" strokeWidth="1.6" />
            <rect x="16" y="34" width="6" height="46" rx="3" fill="#0e0f12" />
            <rect x="98" y="34" width="6" height="46" rx="3" fill="#0e0f12" />
            <rect x="16" y="18" width="88" height="78" rx="18" fill={`url(#${id('sphereShade')})`} />

            <rect x="28" y="28" width="64" height="58" rx="10" fill="#141312" stroke="#44403c" strokeWidth="1.4" />
            <circle cx="34" cy="34" r="1.8" fill="#a8a29e" />
            <circle cx="86" cy="34" r="1.8" fill="#a8a29e" />
            <circle cx="34" cy="80" r="1.8" fill="#a8a29e" />
            <circle cx="86" cy="80" r="1.8" fill="#a8a29e" />

            <polygon points="60,36 68,46 52,46" fill="#d97706" opacity="0.85" />
            <circle cx="60" cy="57" r="4" fill="#57534e" stroke="#a8a29e" strokeWidth="0.8" />
            <polygon points="60,78 68,68 52,68" fill="#78716c" opacity="0.85" />
          </g>
        )}

        {/* 8. OFFROAD: KNURLED VULCANIZED RUBBER & BEAD-BLASTED ALLOY KNOB */}
        {theme === 'offroad' && (
          <g>
            <path d="M 41 95 L 79 95 L 75 108 L 45 108 Z" fill={`url(#${id('texDarkBrushed')})`} stroke="#090a0d" strokeWidth="1" />
            <circle cx="60" cy="58" r="45" fill={`url(#${id('texRubber')})`} stroke="#090b0f" strokeWidth="1.5" />
            {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((deg) => {
              const rad = (deg * Math.PI) / 180;
              return (
                <line
                  key={deg}
                  x1={60 + 34 * Math.cos(rad)}
                  y1={58 + 34 * Math.sin(rad)}
                  x2={60 + 44 * Math.cos(rad)}
                  y2={58 + 44 * Math.sin(rad)}
                  stroke="#05070a"
                  strokeWidth="2.2"
                  opacity="0.72"
                />
              );
            })}
            <circle cx="60" cy="58" r="45" fill={`url(#${id('sphereShade')})`} />

            <circle cx="60" cy="58" r="30" fill={`url(#${id('texDarkBrushed')})`} stroke="#3b4440" strokeWidth="1.4" />
            {[45, 135, 225, 315].map((deg) => {
              const rad = (deg * Math.PI) / 180;
              return (
                <circle
                  key={deg}
                  cx={60 + 25.5 * Math.cos(rad)}
                  cy={58 + 25.5 * Math.sin(rad)}
                  r="1.7"
                  fill="#94a3b8"
                  stroke="#090a0d"
                  strokeWidth="0.5"
                />
              );
            })}

            <circle cx="60" cy="58" r="22" fill="#101417" stroke="#2d3632" strokeWidth="1" />
            {isAuto ? (
              <g transform="translate(0, -2)">
                <rect x="52" y="45" width="16" height="26" rx="3" fill="#161d1b" stroke="#475569" strokeWidth="0.9" />
                <line x1="60" y1="50" x2="60" y2="66" stroke="#94a3b8" strokeWidth="2" strokeLinecap="round" />
              </g>
            ) : (
              <g transform="translate(0, -2)">
                <ShiftPatternEngraving
                  is6Speed={is6Speed}
                  isTractor={false}
                  strokeColor="#94a3b8"
                  textColor="#e2e8f0"
                  reverseAccent="#34d399"
                  scale={0.9}
                />
              </g>
            )}
          </g>
        )}

        {/* 9. EMERGENCY: HEAVY-DUTY FLEET SERVICE POLYURETHANE KNOB */}
        {theme === 'emergency' && (
          <g>
            <path d="M 42 95 L 78 95 L 74 108 L 46 108 Z" fill={`url(#${id('texDarkBrushed')})`} stroke="#090a0d" strokeWidth="1" />
            <circle cx="60" cy="58" r="45" fill={`url(#${id('texLeather')})`} stroke="#1e293b" strokeWidth="1.4" />
            <circle cx="60" cy="58" r="45" fill={`url(#${id('sphereShade')})`} />

            <circle cx="60" cy="58" r="27" fill={`url(#${id('texDarkBrushed')})`} stroke="#475569" strokeWidth="1.2" />
            <circle cx="60" cy="58" r="23.5" fill="#0d1117" />
            {isAuto ? (
              <g transform="translate(0, -2)">
                <rect x="52" y="45" width="16" height="26" rx="3" fill="#131922" stroke="#475569" strokeWidth="0.9" />
                <line x1="60" y1="50" x2="60" y2="66" stroke="#94a3b8" strokeWidth="2" strokeLinecap="round" />
              </g>
            ) : (
              <g transform="translate(0, -2)">
                <ShiftPatternEngraving
                  is6Speed={is6Speed}
                  isTractor={false}
                  strokeColor="#94a3b8"
                  textColor="#e2e8f0"
                  reverseAccent="#f87171"
                  scale={0.92}
                />
              </g>
            )}
          </g>
        )}
      </svg>
    </div>
  );
};
