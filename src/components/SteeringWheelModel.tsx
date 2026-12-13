/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import React, { useId, useMemo } from 'react';
import { VehicleControlTheme } from './vehicleControlStyles';
import { getControlTextures } from './controlTextures';

interface SteeringWheelModelProps {
  theme: VehicleControlTheme;
  isHornActive: boolean;
  carType?: string;
}

/** Neutral automotive horn icon (embossed bugle emblem used on real steering wheel horn pads). */
const HornSymbol: React.FC<{
  x?: number;
  y?: number;
  scale?: number;
  color: string;
  active?: boolean;
}> = ({ x = 100, y = 100, scale = 1, color, active = false }) => (
  <g transform={`translate(${x}, ${y}) scale(${scale})`} opacity={active ? 1 : 0.86}>
    <path d="M -7 1.5 L -2.5 1.5 L 4.5 5.5 L 4.5 -5.5 L -2.5 -1.5 L -7 -1.5 Z" fill={color} />
    <path d="M 7.2 -3.2 A 4.5 4.5 0 0 1 7.2 3.2" fill="none" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
    <path
      d="M 9.8 -5.4 A 7.6 7.6 0 0 1 9.8 5.4"
      fill="none"
      stroke={color}
      strokeWidth="1.3"
      strokeLinecap="round"
      opacity={active ? 1 : 0.7}
    />
  </g>
);

export const SteeringWheelModel: React.FC<SteeringWheelModelProps> = ({
  theme,
  isHornActive,
}) => {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const tex = useMemo(() => getControlTextures(), []);

  const id = (name: string) => `sw_${uid}_${name}`;

  return (
    <svg
      viewBox="0 0 200 200"
      className="w-full h-full select-none overflow-visible"
      style={{
        filter: 'drop-shadow(0 8px 14px rgba(0, 0, 0, 0.68))',
      }}
    >
      <defs>
        {/* ======================== TEXTURE PATTERNS ======================== */}
        <pattern id={id('texLeather')} width="56" height="56" patternUnits="userSpaceOnUse">
          <rect width="56" height="56" fill="#1b1d22" />
          {tex.leatherPebble && (
            <image href={tex.leatherPebble} width="56" height="56" preserveAspectRatio="none" />
          )}
        </pattern>

        <pattern id={id('texAlcantara')} width="48" height="48" patternUnits="userSpaceOnUse">
          <rect width="48" height="48" fill="#1e2026" />
          {tex.perforatedAlcantara && (
            <image href={tex.perforatedAlcantara} width="48" height="48" preserveAspectRatio="none" />
          )}
        </pattern>

        <pattern id={id('texCarbon')} width="28" height="28" patternUnits="userSpaceOnUse" patternTransform="rotate(15)">
          <rect width="28" height="28" fill="#141820" />
          {tex.carbonTwill && (
            <image href={tex.carbonTwill} width="28" height="28" preserveAspectRatio="none" />
          )}
        </pattern>

        <pattern id={id('texWalnut')} width="72" height="72" patternUnits="userSpaceOnUse" patternTransform="rotate(24)">
          <rect width="72" height="72" fill="#421d08" />
          {tex.walnutBurl && (
            <image href={tex.walnutBurl} width="72" height="72" preserveAspectRatio="none" />
          )}
        </pattern>

        <pattern id={id('texBrushed')} width="64" height="64" patternUnits="userSpaceOnUse" patternTransform="rotate(-18)">
          <rect width="64" height="64" fill="#cbd5e1" />
          {tex.brushedMetal && (
            <image href={tex.brushedMetal} width="64" height="64" preserveAspectRatio="none" />
          )}
        </pattern>

        <pattern id={id('texDarkBrushed')} width="64" height="64" patternUnits="userSpaceOnUse" patternTransform="rotate(-18)">
          <rect width="64" height="64" fill="#2d333d" />
          {tex.darkBrushedMetal && (
            <image href={tex.darkBrushedMetal} width="64" height="64" preserveAspectRatio="none" />
          )}
        </pattern>

        <pattern id={id('texBakelite')} width="56" height="56" patternUnits="userSpaceOnUse">
          <rect width="56" height="56" fill="#1a1816" />
          {tex.bakeliteGrain && (
            <image href={tex.bakeliteGrain} width="56" height="56" preserveAspectRatio="none" />
          )}
        </pattern>

        <pattern id={id('texRubber')} width="48" height="48" patternUnits="userSpaceOnUse">
          <rect width="48" height="48" fill="#1b1d20" />
          {tex.rubberTread && (
            <image href={tex.rubberTread} width="48" height="48" preserveAspectRatio="none" />
          )}
        </pattern>

        <pattern id={id('texIvory')} width="64" height="64" patternUnits="userSpaceOnUse">
          <rect width="64" height="64" fill="#e5d7b8" />
          {tex.ivoryBakelite && (
            <image href={tex.ivoryBakelite} width="64" height="64" preserveAspectRatio="none" />
          )}
        </pattern>

        {/* ======================== 3D CYLINDRICAL TUBE SHADING ======================== */}
        <radialGradient id={id('tubeShade')} gradientUnits="userSpaceOnUse" cx="100" cy="100" r="96">
          <stop offset="74%" stopColor="#000000" stopOpacity="0.65" />
          <stop offset="79%" stopColor="#ffffff" stopOpacity="0.06" />
          <stop offset="84%" stopColor="#000000" stopOpacity="0.08" />
          <stop offset="90%" stopColor="#ffffff" stopOpacity="0.24" />
          <stop offset="95%" stopColor="#000000" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0.78" />
        </radialGradient>

        <radialGradient id={id('glossTubeShade')} gradientUnits="userSpaceOnUse" cx="100" cy="100" r="96">
          <stop offset="74%" stopColor="#000000" stopOpacity="0.58" />
          <stop offset="79%" stopColor="#ffffff" stopOpacity="0.16" />
          <stop offset="84%" stopColor="#000000" stopOpacity="0.0" />
          <stop offset="90%" stopColor="#ffffff" stopOpacity="0.44" />
          <stop offset="94%" stopColor="#ffffff" stopOpacity="0.14" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0.72" />
        </radialGradient>

        <radialGradient id={id('slenderTubeShade')} gradientUnits="userSpaceOnUse" cx="100" cy="100" r="95">
          <stop offset="81%" stopColor="#000000" stopOpacity="0.52" />
          <stop offset="85%" stopColor="#ffffff" stopOpacity="0.12" />
          <stop offset="89%" stopColor="#ffffff" stopOpacity="0.48" />
          <stop offset="93%" stopColor="#000000" stopOpacity="0.22" />
          <stop offset="99%" stopColor="#000000" stopOpacity="0.62" />
        </radialGradient>

        <linearGradient id={id('dirLight')} x1="12%" y1="10%" x2="88%" y2="90%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.22" />
          <stop offset="45%" stopColor="#ffffff" stopOpacity="0.0" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0.38" />
        </linearGradient>

        {/* ======================== METALLIC & MATERIAL GRADIENTS ======================== */}
        <linearGradient id={id('chrome')} x1="10%" y1="0%" x2="90%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="22%" stopColor="#cbd5e1" />
          <stop offset="42%" stopColor="#f8fafc" />
          <stop offset="60%" stopColor="#64748b" />
          <stop offset="82%" stopColor="#cbd5e1" />
          <stop offset="100%" stopColor="#334155" />
        </linearGradient>

        <linearGradient id={id('satinSilver')} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#f1f5f9" />
          <stop offset="38%" stopColor="#cbd5e1" />
          <stop offset="72%" stopColor="#94a3b8" />
          <stop offset="100%" stopColor="#475569" />
        </linearGradient>

        <linearGradient id={id('champagne')} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#f5f3ef" />
          <stop offset="45%" stopColor="#d6d1c9" />
          <stop offset="100%" stopColor="#6b6760" />
        </linearGradient>

        <linearGradient id={id('gunmetal')} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#525866" />
          <stop offset="45%" stopColor="#2c313b" />
          <stop offset="100%" stopColor="#14171d" />
        </linearGradient>

        <linearGradient id={id('anodizedRed')} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#dc2626" />
          <stop offset="45%" stopColor="#991b1b" />
          <stop offset="100%" stopColor="#450a0a" />
        </linearGradient>

        <radialGradient id={id('hubDark')} cx="38%" cy="32%" r="68%">
          <stop offset="0%" stopColor="#2e323b" />
          <stop offset="60%" stopColor="#17191f" />
          <stop offset="100%" stopColor="#090a0d" />
        </radialGradient>

        <radialGradient id={id('rubyEnamel')} cx="36%" cy="30%" r="68%">
          <stop offset="0%" stopColor="#ef4444" stopOpacity="0.92" />
          <stop offset="35%" stopColor="#991b1b" stopOpacity="0.95" />
          <stop offset="80%" stopColor="#450a0a" stopOpacity="0.98" />
          <stop offset="100%" stopColor="#1c0404" />
        </radialGradient>

        <radialGradient id={id('amberKnob')} cx="34%" cy="30%" r="66%">
          <stop offset="0%" stopColor="#fbbf24" />
          <stop offset="45%" stopColor="#d97706" />
          <stop offset="85%" stopColor="#92400e" />
          <stop offset="100%" stopColor="#451a03" />
        </radialGradient>

        <radialGradient id={id('blackKnob')} cx="35%" cy="30%" r="66%">
          <stop offset="0%" stopColor="#44403c" />
          <stop offset="55%" stopColor="#1c1917" />
          <stop offset="100%" stopColor="#090807" />
        </radialGradient>
      </defs>

      {/* ===================================================================== */}
      {/* 1. STANDARD: ERGONOMIC 3-SPOKE MODERN LEATHER WHEEL                   */}
      {/* ===================================================================== */}
      {theme === 'standard' && (
        <g>
          <path d="M 15 88 L 69 91 L 69 109 L 15 112 Z" fill={`url(#${id('gunmetal')})`} stroke="#0b0d11" strokeWidth="1.2" />
          <path d="M 185 88 L 131 91 L 131 109 L 185 112 Z" fill={`url(#${id('gunmetal')})`} stroke="#0b0d11" strokeWidth="1.2" />
          <path
            d="M 85 129 L 81 182 L 95 182 L 95 133 L 105 133 L 105 182 L 119 182 L 115 129 Z"
            fill={`url(#${id('gunmetal')})`}
            stroke="#0b0d11"
            strokeWidth="1.2"
          />
          <path d="M 24 103 L 66 105 L 66 109 L 22 108 Z" fill={`url(#${id('texBrushed')})`} opacity="0.92" />
          <path d="M 176 103 L 134 105 L 134 109 L 178 108 Z" fill={`url(#${id('texBrushed')})`} opacity="0.92" />
          <path
            d="M 87 132 L 84 176 L 91 176 L 93 132 Z M 113 132 L 116 176 L 109 176 L 107 132 Z"
            fill={`url(#${id('texBrushed')})`}
            opacity="0.9"
          />

          {/* Tactile thumb control pods on 9 & 3 spokes */}
          <rect x="33" y="93" width="22" height="10" rx="3" fill="#12141a" stroke="#3b414d" strokeWidth="0.8" />
          <line x1="38" y1="98" x2="43" y2="98" stroke="#94a3b8" strokeWidth="1.1" strokeLinecap="round" />
          <rect x="47" y="95.5" width="4" height="5" rx="1" fill="#475569" />

          <rect x="145" y="93" width="22" height="10" rx="3" fill="#12141a" stroke="#3b414d" strokeWidth="0.8" />
          <rect x="149" y="95.5" width="4" height="5" rx="1" fill="#475569" />
          <line x1="157" y1="98" x2="162" y2="98" stroke="#94a3b8" strokeWidth="1.1" strokeLinecap="round" />

          {/* Outer leather rim */}
          <circle cx="100" cy="100" r="84" fill="none" stroke={`url(#${id('texLeather')})`} strokeWidth="21" />
          <path d="M 18 82 Q 21 68 29 58" fill="none" stroke={`url(#${id('texLeather')})`} strokeWidth="23.5" strokeLinecap="round" />
          <path d="M 182 82 Q 179 68 171 58" fill="none" stroke={`url(#${id('texLeather')})`} strokeWidth="23.5" strokeLinecap="round" />

          <circle cx="100" cy="100" r="84" fill="none" stroke={`url(#${id('tubeShade')})`} strokeWidth="22" />
          <circle cx="100" cy="100" r="84" fill="none" stroke={`url(#${id('dirLight')})`} strokeWidth="21" />

          {/* Leather seam groove + fine charcoal contrast stitching */}
          <circle cx="100" cy="100" r="76.5" fill="none" stroke="#090a0d" strokeWidth="1.2" opacity="0.7" />
          <circle cx="100" cy="100" r="76.5" fill="none" stroke="#525866" strokeWidth="0.9" strokeDasharray="2.2 2.4" opacity="0.75" />

          {/* Center Airbag / Horn Pad */}
          <g transform={isHornActive ? 'translate(100,100) scale(0.97) translate(-100,-100)' : undefined}>
            <circle cx="100" cy="100" r="37.5" fill="#08090c" />
            <path
              d="M 66 95 C 66 72, 134 72, 134 95 C 134 114, 121 134, 100 134 C 79 134, 66 114, 66 95 Z"
              fill={`url(#${id('texLeather')})`}
              stroke="#333842"
              strokeWidth="1.4"
            />
            <path
              d="M 66 95 C 66 72, 134 72, 134 95 C 134 114, 121 134, 100 134 C 79 134, 66 114, 66 95 Z"
              fill={`url(#${id('dirLight')})`}
            />
            <circle cx="100" cy="99" r="14.5" fill="#111318" stroke={`url(#${id('satinSilver')})`} strokeWidth="1.8" />
            <HornSymbol x={100} y={99} scale={0.95} color={isHornActive ? '#f8fafc' : '#94a3b8'} active={isHornActive} />
          </g>
        </g>
      )}

      {/* ===================================================================== */}
      {/* 2. SPORT: D-CUT CARBON FIBER & PERFORATED ALCANTARA + PADDLES         */}
      {/* ===================================================================== */}
      {theme === 'sport' && (
        <g>
          {/* CNC-machined paddle shifters behind rim */}
          <g>
            <path d="M 27 42 L 43 32 L 50 76 L 32 82 Q 25 62 27 42 Z" fill={`url(#${id('texDarkBrushed')})`} stroke="#7f1d1d" strokeWidth="1.2" />
            <path d="M 32 56 L 39 56" stroke="#e2e8f0" strokeWidth="1.8" strokeLinecap="round" />
            <path d="M 173 42 L 157 32 L 150 76 L 168 82 Q 175 62 173 42 Z" fill={`url(#${id('texDarkBrushed')})`} stroke="#7f1d1d" strokeWidth="1.2" />
            <path d="M 161 56 L 168 56 M 164.5 52.5 L 164.5 59.5" stroke="#e2e8f0" strokeWidth="1.8" strokeLinecap="round" />
          </g>

          {/* 3 Sculpted Brushed Dark Titanium Spokes */}
          <path d="M 17 89 L 68 92 L 68 108 L 17 111 Z" fill={`url(#${id('texDarkBrushed')})`} stroke="#0f172a" strokeWidth="1.2" />
          <path d="M 183 89 L 132 92 L 132 108 L 183 111 Z" fill={`url(#${id('texDarkBrushed')})`} stroke="#0f172a" strokeWidth="1.2" />
          <path d="M 86 128 L 83 166 L 117 166 L 114 128 Z" fill={`url(#${id('texDarkBrushed')})`} stroke="#0f172a" strokeWidth="1.2" />
          <rect x="33" y="96" width="24" height="8" rx="3.5" fill="#0c0e13" stroke="#475569" strokeWidth="0.7" />
          <rect x="143" y="96" width="24" height="8" rx="3.5" fill="#0c0e13" stroke="#475569" strokeWidth="0.7" />
          <polygon points="94,136 106,136 108,158 92,158" fill="#0c0e13" stroke="#475569" strokeWidth="0.7" />

          {/* D-Cut Flat-Bottom Rim Base (Carbon Fiber top & bottom) */}
          <path
            d="M 16 100 A 84 84 0 0 1 184 100 A 84 84 0 0 1 157 162 L 43 162 A 84 84 0 0 1 16 100 Z"
            fill="none"
            stroke={`url(#${id('texCarbon')})`}
            strokeWidth="21"
            strokeLinejoin="round"
          />

          {/* Perforated Charcoal Alcantara Side Grips */}
          <path d="M 27 57 A 84 84 0 0 0 27 143" fill="none" stroke={`url(#${id('texAlcantara')})`} strokeWidth="23" strokeLinecap="butt" />
          <path d="M 173 57 A 84 84 0 0 1 173 143" fill="none" stroke={`url(#${id('texAlcantara')})`} strokeWidth="23" strokeLinecap="butt" />

          <line x1="20" y1="51" x2="36" y2="63" stroke="#0b0d12" strokeWidth="2" />
          <line x1="20" y1="149" x2="36" y2="137" stroke="#0b0d12" strokeWidth="2" />
          <line x1="180" y1="51" x2="164" y2="63" stroke="#0b0d12" strokeWidth="2" />
          <line x1="180" y1="149" x2="164" y2="137" stroke="#0b0d12" strokeWidth="2" />

          <path d="M 33 63 A 76 76 0 0 0 33 137" fill="none" stroke="#dc2626" strokeWidth="1.3" strokeDasharray="2.2 2.2" />
          <path d="M 167 63 A 76 76 0 0 1 167 137" fill="none" stroke="#dc2626" strokeWidth="1.3" strokeDasharray="2.2 2.2" />

          <path
            d="M 16 100 A 84 84 0 0 1 184 100 A 84 84 0 0 1 157 162 L 43 162 A 84 84 0 0 1 16 100 Z"
            fill="none"
            stroke={`url(#${id('glossTubeShade')})`}
            strokeWidth="21"
            strokeLinejoin="round"
          />
          <path
            d="M 16 100 A 84 84 0 0 1 184 100 A 84 84 0 0 1 157 162 L 43 162 A 84 84 0 0 1 16 100 Z"
            fill="none"
            stroke={`url(#${id('dirLight')})`}
            strokeWidth="21"
            strokeLinejoin="round"
          />

          {/* 12 O'clock Red Leather Centering Marker */}
          <rect x="95" y="5" width="10" height="22" rx="2" fill="#b91c1c" stroke="#450a0a" strokeWidth="0.9" />
          <line x1="95" y1="8" x2="95" y2="24" stroke="#fca5a5" strokeWidth="0.6" opacity="0.6" />
          <line x1="105" y1="8" x2="105" y2="24" stroke="#fca5a5" strokeWidth="0.6" opacity="0.6" />

          {/* Motorsport Center Boss & Anodized Horn Button */}
          <g transform={isHornActive ? 'translate(100,100) scale(0.97) translate(-100,-100)' : undefined}>
            <circle cx="100" cy="100" r="35" fill="#0b0d12" stroke="#262b36" strokeWidth="1.4" />
            <circle cx="100" cy="100" r="31.5" fill={`url(#${id('texCarbon')})`} stroke="#1e293b" strokeWidth="1" />
            {[0, 60, 120, 180, 240, 300].map((deg) => (
              <circle
                key={deg}
                cx={100 + 25.5 * Math.cos((deg * Math.PI) / 180)}
                cy={100 + 25.5 * Math.sin((deg * Math.PI) / 180)}
                r="2"
                fill={`url(#${id('satinSilver')})`}
                stroke="#090a0e"
                strokeWidth="0.6"
              />
            ))}
            <circle cx="100" cy="100" r="19" fill={`url(#${id('anodizedRed')})`} />
            <circle cx="100" cy="100" r="16.2" fill={isHornActive ? '#261418' : `url(#${id('hubDark')})`} stroke="#090a0d" strokeWidth="1" />
            <HornSymbol x={100} y={100} scale={0.95} color={isHornActive ? '#fca5a5' : '#cbd5e1'} active={isHornActive} />
          </g>
        </g>
      )}

      {/* ===================================================================== */}
      {/* 3. LUXURY: BURLED WALNUT WOOD & NAPPA LEATHER                         */}
      {/* ===================================================================== */}
      {theme === 'luxury' && (
        <g>
          <path d="M 17 88 L 68 91 L 68 109 L 17 112 Z" fill={`url(#${id('champagne')})`} stroke="#3f3d38" strokeWidth="1" />
          <path d="M 183 88 L 132 91 L 132 109 L 183 112 Z" fill={`url(#${id('champagne')})`} stroke="#3f3d38" strokeWidth="1" />
          <path d="M 88 128 L 86 182 L 114 182 L 112 128 Z" fill={`url(#${id('champagne')})`} stroke="#3f3d38" strokeWidth="1" />
          <polygon points="94,134 106,134 108,174 92,174" fill="#18191e" stroke="#6b6760" strokeWidth="0.7" />

          {/* Piano-Black Capacitive Multifunction Switch Clusters */}
          <rect x="33" y="92" width="26" height="14" rx="4" fill="#0d0f14" stroke="#64748b" strokeWidth="0.8" />
          <circle cx="40" cy="99" r="2.2" fill="#334155" stroke="#94a3b8" strokeWidth="0.5" />
          <rect x="47" y="95.5" width="7" height="7" rx="1.5" fill="#1e293b" stroke="#64748b" strokeWidth="0.5" />

          <rect x="141" y="92" width="26" height="14" rx="4" fill="#0d0f14" stroke="#64748b" strokeWidth="0.8" />
          <rect x="146" y="95.5" width="7" height="7" rx="1.5" fill="#1e293b" stroke="#64748b" strokeWidth="0.5" />
          <circle cx="160" cy="99" r="2.2" fill="#334155" stroke="#94a3b8" strokeWidth="0.5" />

          <circle cx="100" cy="100" r="84" fill="none" stroke={`url(#${id('texLeather')})`} strokeWidth="21" />
          <path d="M 35 46 A 84 84 0 0 1 165 46" fill="none" stroke={`url(#${id('texWalnut')})`} strokeWidth="21.5" />
          <path d="M 55 171 A 84 84 0 0 0 145 171" fill="none" stroke={`url(#${id('texWalnut')})`} strokeWidth="21.5" />

          <line x1="27" y1="38" x2="43" y2="54" stroke={`url(#${id('champagne')})`} strokeWidth="3.2" />
          <line x1="173" y1="38" x2="157" y2="54" stroke={`url(#${id('champagne')})`} strokeWidth="3.2" />
          <line x1="48" y1="163" x2="62" y2="179" stroke={`url(#${id('champagne')})`} strokeWidth="3.2" />
          <line x1="152" y1="163" x2="138" y2="179" stroke={`url(#${id('champagne')})`} strokeWidth="3.2" />

          <circle cx="100" cy="100" r="84" fill="none" stroke={`url(#${id('glossTubeShade')})`} strokeWidth="21.5" />
          <circle cx="100" cy="100" r="84" fill="none" stroke={`url(#${id('dirLight')})`} strokeWidth="21.5" />
          <path d="M 52 32 A 84 84 0 0 1 132 23" fill="none" stroke="#ffffff" strokeWidth="1.6" strokeLinecap="round" opacity="0.34" />

          <g transform={isHornActive ? 'translate(100,100) scale(0.975) translate(-100,-100)' : undefined}>
            <circle cx="100" cy="100" r="36" fill="#090a0d" />
            <circle cx="100" cy="100" r="33.5" fill={`url(#${id('texLeather')})`} stroke={`url(#${id('champagne')})`} strokeWidth="2.2" />
            <circle cx="100" cy="100" r="28.5" fill="none" stroke="#9ca3af" strokeWidth="0.8" strokeDasharray="2.2 2" opacity="0.55" />
            <circle cx="100" cy="100" r="14" fill="#111318" stroke={`url(#${id('champagne')})`} strokeWidth="1.4" />
            <path
              d="M 88 98.5 Q 94 93 100 97.5 Q 106 93 112 98.5 Q 106 101 100 105.5 Q 94 101 88 98.5 Z"
              fill={isHornActive ? '#ffffff' : `url(#${id('champagne')})`}
            />
          </g>
        </g>
      )}

      {/* ===================================================================== */}
      {/* 4. RETRO: CLASSIC IVORY RIM + SUSPENDED CHROME HORN RING              */}
      {/* ===================================================================== */}
      {theme === 'retro' && (
        <g>
          <path d="M 16 96.5 L 76 96.5 L 76 103.5 L 16 103.5 Z" fill={`url(#${id('chrome')})`} stroke="#475569" strokeWidth="0.8" />
          <path d="M 124 96.5 L 184 96.5 L 184 103.5 L 124 103.5 Z" fill={`url(#${id('chrome')})`} stroke="#475569" strokeWidth="0.8" />
          <path d="M 96.5 124 L 96.5 184 L 103.5 184 L 103.5 124 Z" fill={`url(#${id('chrome')})`} stroke="#475569" strokeWidth="0.8" />

          <rect x="17" y="93.5" width="7" height="13" rx="2" fill={`url(#${id('chrome')})`} stroke="#475569" strokeWidth="0.7" />
          <rect x="176" y="93.5" width="7" height="13" rx="2" fill={`url(#${id('chrome')})`} stroke="#475569" strokeWidth="0.7" />
          <rect x="93.5" y="176" width="13" height="7" rx="2" fill={`url(#${id('chrome')})`} stroke="#475569" strokeWidth="0.7" />

          {Array.from({ length: 24 }, (_, idx) => {
            const deg = idx * 15 + 7.5;
            const rad = (deg * Math.PI) / 180;
            return (
              <circle
                key={deg}
                cx={100 + 79 * Math.cos(rad)}
                cy={100 + 79 * Math.sin(rad)}
                r="2.8"
                fill="#8c734b"
                opacity="0.22"
              />
            );
          })}

          <circle cx="100" cy="100" r="86" fill="none" stroke={`url(#${id('texIvory')})`} strokeWidth="14" />
          <circle cx="100" cy="100" r="86" fill="none" stroke={`url(#${id('slenderTubeShade')})`} strokeWidth="14.5" />
          <circle cx="100" cy="100" r="86" fill="none" stroke={`url(#${id('dirLight')})`} strokeWidth="14" />

          <g transform={isHornActive ? 'translate(100,100) scale(0.975) translate(-100,-100)' : undefined}>
            <line x1="41" y1="100" x2="72" y2="100" stroke={`url(#${id('chrome')})`} strokeWidth="4" />
            <line x1="128" y1="100" x2="159" y2="100" stroke={`url(#${id('chrome')})`} strokeWidth="4" />
            <line x1="100" y1="128" x2="100" y2="159" stroke={`url(#${id('chrome')})`} strokeWidth="4" />

            <circle cx="100" cy="100" r="59" fill="none" stroke="#1e293b" strokeWidth="5.4" opacity="0.45" />
            <circle cx="100" cy="100" r="59" fill="none" stroke={`url(#${id('chrome')})`} strokeWidth="4.4" />
            <circle cx="100" cy="100" r="60.4" fill="none" stroke="#ffffff" strokeWidth="0.7" opacity="0.75" />

            <circle cx="100" cy="100" r="29" fill={`url(#${id('chrome')})`} stroke="#334155" strokeWidth="1.4" />
            <circle cx="100" cy="100" r="24.5" fill="#18181b" stroke="#94a3b8" strokeWidth="1" />
            <circle cx="100" cy="100" r="21" fill={`url(#${id('rubyEnamel')})`} stroke="#eab308" strokeWidth="1.2" />
            <ellipse cx="94" cy="91" rx="10" ry="4.5" fill="#ffffff" opacity="0.22" transform="rotate(-20 94 91)" />
            <HornSymbol x={100} y={100} scale={1.05} color={isHornActive ? '#ffffff' : '#fef08a'} active={isHornActive} />
          </g>
        </g>
      )}

      {/* ===================================================================== */}
      {/* 5. TRUCK: HEAVY COMMERCIAL POLYURETHANE 2-SPOKE / REINFORCED WHEEL    */}
      {/* ===================================================================== */}
      {theme === 'truck' && (
        <g>
          <path d="M 70 112 L 56 177 L 67 179 L 81 114 Z" fill={`url(#${id('texRubber')})`} stroke="#090a0d" strokeWidth="1.2" />
          <path d="M 130 112 L 144 177 L 133 179 L 119 114 Z" fill={`url(#${id('texRubber')})`} stroke="#090a0d" strokeWidth="1.2" />

          <path d="M 14 86 L 186 86 L 186 114 L 14 114 Z" fill={`url(#${id('texRubber')})`} stroke="#090a0d" strokeWidth="1.2" />
          <path d="M 14 86 L 186 86 L 186 114 L 14 114 Z" fill={`url(#${id('dirLight')})`} />

          {/* Integrated Thumb Horn Pads (clean embossed icon only) */}
          <rect x="26" y="91" width="24" height="18" rx="4" fill="#17191f" stroke="#3b404b" strokeWidth="1" />
          <HornSymbol x={38} y={100} scale={0.62} color={isHornActive ? '#7dd3fc' : '#71717a'} active={isHornActive} />

          <rect x="150" y="91" width="24" height="18" rx="4" fill="#17191f" stroke="#3b404b" strokeWidth="1" />
          <HornSymbol x={162} y={100} scale={0.62} color={isHornActive ? '#7dd3fc' : '#71717a'} active={isHornActive} />

          <circle cx="100" cy="100" r="85" fill="none" stroke={`url(#${id('texRubber')})`} strokeWidth="23" />

          {Array.from({ length: 16 }, (_, idx) => {
            const deg = idx * 22.5;
            const rad = (deg * Math.PI) / 180;
            return (
              <line
                key={deg}
                x1={100 + 74 * Math.cos(rad)}
                y1={100 + 74 * Math.sin(rad)}
                x2={100 + 80 * Math.cos(rad)}
                y2={100 + 80 * Math.sin(rad)}
                stroke="#090a0d"
                strokeWidth="1.6"
                opacity="0.48"
              />
            );
          })}

          <circle cx="100" cy="100" r="85" fill="none" stroke={`url(#${id('tubeShade')})`} strokeWidth="23.5" />
          <circle cx="100" cy="100" r="85" fill="none" stroke={`url(#${id('dirLight')})`} strokeWidth="23" />

          <g transform={isHornActive ? 'translate(100,100) scale(0.97) translate(-100,-100)' : undefined}>
            <rect x="61" y="76" width="78" height="48" rx="11" fill="#090a0d" />
            <rect x="63" y="78" width="74" height="44" rx="9" fill={`url(#${id('texRubber')})`} stroke="#3f4450" strokeWidth="1.3" />
            <rect x="69" y="84" width="62" height="32" rx="6" fill="none" stroke="#2d323b" strokeWidth="1.1" />
            <circle
              cx="100"
              cy="100"
              r="13"
              fill={isHornActive ? '#172554' : '#13161c'}
              stroke={isHornActive ? '#38bdf8' : '#3b4250'}
              strokeWidth="1.2"
            />
            <HornSymbol x={100} y={100} scale={0.95} color={isHornActive ? '#7dd3fc' : '#94a3b8'} active={isHornActive} />
          </g>
        </g>
      )}

      {/* ===================================================================== */}
      {/* 6. TRACTOR: HEAVY BAKELITE 3-SPOKE + SPINNER KNOB                     */}
      {/* ===================================================================== */}
      {theme === 'tractor' && (
        <g>
          <path d="M 91 124 L 88 182 L 112 182 L 109 124 Z" fill={`url(#${id('texBakelite')})`} stroke="#383430" strokeWidth="1" />
          <line x1="100" y1="126" x2="100" y2="176" stroke="#0c0b0a" strokeWidth="3" />

          <path d="M 116 79 L 154 41 L 166 53 L 127 91 Z" fill={`url(#${id('texBakelite')})`} stroke="#383430" strokeWidth="1" />
          <line x1="121" y1="84" x2="158" y2="48" stroke="#0c0b0a" strokeWidth="3" />

          <path d="M 84 79 L 46 41 L 34 53 L 73 91 Z" fill={`url(#${id('texBakelite')})`} stroke="#383430" strokeWidth="1" />
          <line x1="79" y1="84" x2="42" y2="48" stroke="#0c0b0a" strokeWidth="3" />

          <circle cx="100" cy="100" r="85" fill="none" stroke={`url(#${id('texBakelite')})`} strokeWidth="22" />

          {Array.from({ length: 18 }, (_, idx) => {
            const deg = idx * 20;
            const rad = (deg * Math.PI) / 180;
            return (
              <line
                key={deg}
                x1={100 + 75 * Math.cos(rad)}
                y1={100 + 75 * Math.sin(rad)}
                x2={100 + 95 * Math.cos(rad)}
                y2={100 + 95 * Math.sin(rad)}
                stroke="#090807"
                strokeWidth="1.5"
                opacity="0.36"
              />
            );
          })}

          <circle cx="100" cy="100" r="85" fill="none" stroke={`url(#${id('tubeShade')})`} strokeWidth="22.5" />
          <circle cx="100" cy="100" r="85" fill="none" stroke={`url(#${id('dirLight')})`} strokeWidth="22" />

          <g transform={isHornActive ? 'translate(100,100) scale(0.97) translate(-100,-100)' : undefined}>
            <circle cx="100" cy="100" r="34" fill="#141210" stroke="#44403c" strokeWidth="2" />
            <circle cx="100" cy="100" r="29" fill={`url(#${id('texDarkBrushed')})`} stroke="#292524" strokeWidth="1.2" />
            {[0, 60, 120, 180, 240, 300].map((deg) => (
              <circle
                key={deg}
                cx={100 + 23.5 * Math.cos((deg * Math.PI) / 180)}
                cy={100 + 23.5 * Math.sin((deg * Math.PI) / 180)}
                r="2.1"
                fill={`url(#${id('satinSilver')})`}
                stroke="#0c0a09"
                strokeWidth="0.6"
              />
            ))}
            <circle
              cx="100"
              cy="100"
              r="16.5"
              fill={isHornActive ? '#451a03' : '#181614'}
              stroke={isHornActive ? '#f59e0b' : '#57534e'}
              strokeWidth="1.4"
            />
            <HornSymbol x={100} y={100} scale={0.95} color={isHornActive ? '#fde68a' : '#a8a29e'} active={isHornActive} />
          </g>

          {/* Clamped Agricultural Spinner Knob at 10 o'clock */}
          <g transform="translate(40, 40)">
            <ellipse cx="0" cy="0" rx="13" ry="9" transform="rotate(-45)" fill={`url(#${id('satinSilver')})`} stroke="#1c1917" strokeWidth="1.2" />
            <circle cx="-6" cy="6" r="1.4" fill="#1c1917" />
            <circle cx="6" cy="-6" r="1.4" fill="#1c1917" />
            <circle cx="-3" cy="-3" r="11.5" fill="#000000" opacity="0.45" />
            <circle cx="-4" cy="-5" r="11" fill={`url(#${id('blackKnob')})`} stroke="#57534e" strokeWidth="1.3" />
            <circle cx="-4" cy="-5" r="5.5" fill="none" stroke="#44403c" strokeWidth="0.9" />
            <circle cx="-4" cy="-5" r="2.6" fill={`url(#${id('satinSilver')})`} stroke="#0c0a09" strokeWidth="0.7" />
          </g>
        </g>
      )}

      {/* ===================================================================== */}
      {/* 7. MACHINERY: INDUSTRIAL ELASTOMER + SAFETY-AMBER SPINNER KNOB        */}
      {/* ===================================================================== */}
      {theme === 'machinery' && (
        <g>
          <path d="M 90 124 L 87 182 L 113 182 L 110 124 Z" fill={`url(#${id('texDarkBrushed')})`} stroke="#0c0a09" strokeWidth="1.2" />
          <circle cx="100" cy="152" r="4.5" fill="#0c0a09" stroke="#57534e" strokeWidth="1" />

          <path d="M 116 78 L 154 40 L 168 54 L 128 92 Z" fill={`url(#${id('texDarkBrushed')})`} stroke="#0c0a09" strokeWidth="1.2" />
          <circle cx="141" cy="64" r="4.5" fill="#0c0a09" stroke="#57534e" strokeWidth="1" />

          <path d="M 84 78 L 46 40 L 32 54 L 72 92 Z" fill={`url(#${id('texDarkBrushed')})`} stroke="#0c0a09" strokeWidth="1.2" />
          <circle cx="59" cy="64" r="4.5" fill="#0c0a09" stroke="#57534e" strokeWidth="1" />

          <circle cx="100" cy="100" r="84" fill="none" stroke={`url(#${id('texRubber')})`} strokeWidth="23" />

          {Array.from({ length: 24 }, (_, idx) => {
            const deg = idx * 15;
            const rad = (deg * Math.PI) / 180;
            return (
              <line
                key={deg}
                x1={100 + 73 * Math.cos(rad)}
                y1={100 + 73 * Math.sin(rad)}
                x2={100 + 95 * Math.cos(rad)}
                y2={100 + 95 * Math.sin(rad)}
                stroke="#090a0c"
                strokeWidth="1.8"
                opacity="0.45"
              />
            );
          })}

          <circle cx="100" cy="100" r="84" fill="none" stroke={`url(#${id('tubeShade')})`} strokeWidth="23.5" />
          <circle cx="100" cy="100" r="84" fill="none" stroke={`url(#${id('dirLight')})`} strokeWidth="23" />

          <g transform={isHornActive ? 'translate(100,100) scale(0.97) translate(-100,-100)' : undefined}>
            <circle cx="100" cy="100" r="34" fill="#161412" stroke="#ca8a04" strokeWidth="2" />
            <circle cx="100" cy="100" r="29.5" fill={`url(#${id('texRubber')})`} stroke="#44403c" strokeWidth="1.2" />
            {[0, 60, 120, 180, 240, 300].map((deg) => (
              <circle
                key={deg}
                cx={100 + 23.5 * Math.cos((deg * Math.PI) / 180)}
                cy={100 + 23.5 * Math.sin((deg * Math.PI) / 180)}
                r="2.1"
                fill="#d4d4d8"
                stroke="#09090b"
                strokeWidth="0.6"
              />
            ))}
            <circle cx="100" cy="100" r="16.5" fill={isHornActive ? '#78350f' : '#1c1917'} stroke="#eab308" strokeWidth="1.5" />
            <HornSymbol x={100} y={100} scale={0.95} color={isHornActive ? '#fef08a' : '#eab308'} active={isHornActive} />
          </g>

          {/* Heavy Industrial Safety-Amber Spinner Knob at 2 o'clock */}
          <g transform="translate(160, 40)">
            <ellipse cx="0" cy="0" rx="13" ry="9" transform="rotate(45)" fill={`url(#${id('satinSilver')})`} stroke="#1c1917" strokeWidth="1.2" />
            <circle cx="6" cy="6" r="1.4" fill="#1c1917" />
            <circle cx="-6" cy="-6" r="1.4" fill="#1c1917" />
            <circle cx="3" cy="-3" r="11.5" fill="#000000" opacity="0.45" />
            <circle cx="4" cy="-5" r="11.5" fill={`url(#${id('amberKnob')})`} stroke="#78350f" strokeWidth="1.3" />
            <circle cx="4" cy="-5" r="6" fill="#1c1917" stroke="#eab308" strokeWidth="0.9" />
            <circle cx="4" cy="-5" r="2.6" fill={`url(#${id('satinSilver')})`} stroke="#0c0a09" strokeWidth="0.7" />
          </g>
        </g>
      )}

      {/* ===================================================================== */}
      {/* 8. OFFROAD: 4-SPOKE RUGGED UTILITY WITH TREAD SIDE BOLSTERS           */}
      {/* ===================================================================== */}
      {theme === 'offroad' && (
        <g>
          <path d="M 38 48 L 80 86 L 72 95 L 30 57 Z" fill={`url(#${id('texDarkBrushed')})`} stroke="#0f172a" strokeWidth="1.2" />
          <path d="M 162 48 L 120 86 L 128 95 L 170 57 Z" fill={`url(#${id('texDarkBrushed')})`} stroke="#0f172a" strokeWidth="1.2" />
          <path d="M 38 152 L 80 114 L 72 105 L 30 143 Z" fill={`url(#${id('texDarkBrushed')})`} stroke="#0f172a" strokeWidth="1.2" />
          <path d="M 162 152 L 120 114 L 128 105 L 170 143 Z" fill={`url(#${id('texDarkBrushed')})`} stroke="#0f172a" strokeWidth="1.2" />

          <circle cx="100" cy="100" r="84" fill="none" stroke={`url(#${id('texRubber')})`} strokeWidth="22" />
          <path d="M 21 72 A 84 84 0 0 0 21 128" fill="none" stroke={`url(#${id('texLeather')})`} strokeWidth="24" />
          <path d="M 179 72 A 84 84 0 0 1 179 128" fill="none" stroke={`url(#${id('texLeather')})`} strokeWidth="24" />

          {[-20, -10, 0, 10, 20].map((dy) => (
            <React.Fragment key={dy}>
              <line x1="8" y1={100 + dy} x2="27" y2={100 + dy - 3} stroke="#07090d" strokeWidth="1.4" opacity="0.6" />
              <line x1="173" y1={100 + dy - 3} x2="192" y2={100 + dy} stroke="#07090d" strokeWidth="1.4" opacity="0.6" />
            </React.Fragment>
          ))}

          <circle cx="100" cy="100" r="76" fill="none" stroke="#4d6b5d" strokeWidth="1" strokeDasharray="2.5 2.5" opacity="0.7" />
          <circle cx="100" cy="100" r="84" fill="none" stroke={`url(#${id('tubeShade')})`} strokeWidth="22.5" />
          <circle cx="100" cy="100" r="84" fill="none" stroke={`url(#${id('dirLight')})`} strokeWidth="22" />

          <g transform={isHornActive ? 'translate(100,100) scale(0.97) translate(-100,-100)' : undefined}>
            <polygon points="100,64 131,82 131,118 100,136 69,118 69,82" fill="#0b0d11" />
            <polygon
              points="100,67 128,83.5 128,116.5 100,133 72,116.5 72,83.5"
              fill={`url(#${id('texRubber')})`}
              stroke="#3b4440"
              strokeWidth="1.6"
            />
            {[[100, 73], [122, 86], [122, 114], [100, 127], [78, 114], [78, 86]].map(([bx, by], i) => (
              <circle key={i} cx={bx} cy={by} r="2.1" fill={`url(#${id('satinSilver')})`} stroke="#090a0d" strokeWidth="0.6" />
            ))}
            <circle
              cx="100"
              cy="100"
              r="15.5"
              fill={isHornActive ? '#064e3b' : '#121619'}
              stroke={isHornActive ? '#34d399' : '#4b5563'}
              strokeWidth="1.4"
            />
            <HornSymbol x={100} y={100} scale={0.95} color={isHornActive ? '#a7f3d0' : '#94a3b8'} active={isHornActive} />
          </g>
        </g>
      )}

      {/* ===================================================================== */}
      {/* 9. EMERGENCY: FLEET / SERVICE UTILITY WHEEL                           */}
      {/* ===================================================================== */}
      {theme === 'emergency' && (
        <g>
          <path d="M 16 89 L 68 92 L 68 108 L 16 111 Z" fill={`url(#${id('gunmetal')})`} stroke="#090b0f" strokeWidth="1.2" />
          <path d="M 184 89 L 132 92 L 132 108 L 184 111 Z" fill={`url(#${id('gunmetal')})`} stroke="#090b0f" strokeWidth="1.2" />
          <path d="M 88 128 L 85 182 L 115 182 L 112 128 Z" fill={`url(#${id('gunmetal')})`} stroke="#090b0f" strokeWidth="1.2" />

          <rect x="35" y="94" width="18" height="12" rx="3" fill="#0d0f14" stroke="#334155" strokeWidth="0.8" />
          <circle cx="44" cy="100" r="3" fill="#991b1b" stroke="#450a0a" strokeWidth="0.7" />
          <rect x="147" y="94" width="18" height="12" rx="3" fill="#0d0f14" stroke="#334155" strokeWidth="0.8" />
          <circle cx="156" cy="100" r="3" fill="#0369a1" stroke="#0c4a6e" strokeWidth="0.7" />

          <circle cx="100" cy="100" r="84" fill="none" stroke={`url(#${id('texLeather')})`} strokeWidth="21" />
          <circle cx="100" cy="100" r="84" fill="none" stroke={`url(#${id('tubeShade')})`} strokeWidth="21.5" />
          <circle cx="100" cy="100" r="84" fill="none" stroke={`url(#${id('dirLight')})`} strokeWidth="21" />

          <g transform={isHornActive ? 'translate(100,100) scale(0.97) translate(-100,-100)' : undefined}>
            <circle cx="100" cy="100" r="36" fill="#090a0d" />
            <circle cx="100" cy="100" r="33.5" fill={`url(#${id('texRubber')})`} stroke="#334155" strokeWidth="1.5" />
            <circle cx="100" cy="100" r="28" fill="none" stroke="#1e293b" strokeWidth="1" />
            <circle
              cx="100"
              cy="100"
              r="15"
              fill={isHornActive ? '#0c4a6e' : '#11141a'}
              stroke={isHornActive ? '#38bdf8' : '#475569'}
              strokeWidth="1.3"
            />
            <HornSymbol x={100} y={100} scale={0.95} color={isHornActive ? '#e0f2fe' : '#94a3b8'} active={isHornActive} />
          </g>
        </g>
      )}
    </svg>
  );
};
