/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
// --- TERRAIN ELEVATION & VOLUMETRIC RELIEF SYSTEM ---
// Computes realistic multi-scale topographic elevations, slope gradients,
// hillshading illumination, and defined agricultural field parcels across the world.

import type { WorldHeightfield } from './types';
import { getRiverWaterAt } from './riverSystem';

export interface TerrainSlope {
  elevation: number;    // Height Z in meters / world units
  slopeX: number;       // dZ/dx
  slopeY: number;       // dZ/dy
  gradient: number;     // sqrt(slopeX^2 + slopeY^2)
  shade: number;        // Shading factor (-1.0 to +1.0, positive = sunlit, negative = shadowed)
}

export type FieldCropType = 
  | 'plowed'        // Black earth / chernozem arable soil with deep furrows
  | 'wheat'         // Golden ripe wheat with wind waves & tramlines
  | 'clover'        // Lush emerald clover & alfalfa meadow with mowed swaths
  | 'sunflower'     // Blooming golden sunflowers / canola
  | 'pasture'       // Undulating grass pasture with wildflowers & knolls
  | 'fallow'        // Dry stubble & steppe fallow
  | 'steppe_dry'    // Golden-olive steppe grasses
  | 'taiga_moss'    // Dark taiga pine soil
  | 'canyon_clay'   // Terracotta clay & rock
  | 'desert_dune';  // Golden sand dunes with wind ripples

export interface FieldRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface AgriculturalField {
  id: string;
  name: string;
  type: FieldCropType;
  bounds: FieldRect;
  exclusions?: FieldRect[];  // Cutouts for fenced substations, yards, or infrastructure inside field bounds
  furrowAngle: number;       // Radians (angle of plow furrows / rows)
  furrowSpacing: number;     // Pixels between furrows
  hasTramlines?: boolean;    // Harvester/tractor tramlines (технологическая колея)
  tramlineSpacing?: number;  // Distance between tramline pairs
  hasHayBales?: boolean;     // Scattered round straw bales
  hayBalePositions?: { x: number; y: number; angle: number }[];
  borderBermWidth?: number;  // Raised earth boundary ridge width
}

/** True when (x, y) is inside field.bounds and outside all field.exclusions. */
export function isPointInAgriculturalField(field: AgriculturalField, x: number, y: number, pad = 0): boolean {
  const b = field.bounds;
  if (x < b.x - pad || x > b.x + b.width + pad || y < b.y - pad || y > b.y + b.height + pad) {
    return false;
  }
  const excl = field.exclusions;
  if (excl) {
    for (let i = 0; i < excl.length; i++) {
      const ex = excl[i];
      if (x >= ex.x - pad && x <= ex.x + ex.width + pad && y >= ex.y - pad && y <= ex.y + ex.height + pad) {
        return false;
      }
    }
  }
  return true;
}

/**
 * Returns 0..1 indicating whether (x, y) lies directly inside a tractor/sprayer tramline
 * (двойная технологическая колея) aligned to field.furrowAngle.
 * Shared across static ground rendering, standing crop culling, and tire drag physics.
 */
export function getFieldTramlineFactor(field: AgriculturalField, x: number, y: number): number {
  if (!field.hasTramlines || !field.tramlineSpacing || field.tramlineSpacing < 40) return 0;
  const b = field.bounds;
  const headland = Math.max(22, (field.borderBermWidth || 14) + 18);
  const dxEdge = Math.min(x - b.x, b.x + b.width - x);
  const dyEdge = Math.min(y - b.y, b.y + b.height - y);
  if (dxEdge < headland || dyEdge < headland) return 0;

  const cx = b.x + b.width * 0.5;
  const cy = b.y + b.height * 0.5;
  const cosA = Math.cos(field.furrowAngle);
  const sinA = Math.sin(field.furrowAngle);
  // Perpendicular coordinate across furrow rows
  const perp = -(x - cx) * sinA + (y - cy) * cosA;
  const spacing = field.tramlineSpacing;
  const mod = ((perp % spacing) + spacing) % spacing;
  const distFromCenter = Math.abs(mod - spacing * 0.5);
  // Standard dual wheel track gauge ~26px center-to-center (±13px), each rut ~7.5px wide
  const distFromRut = Math.abs(distFromCenter - 13);
  if (distFromRut >= 5.5) return 0;
  return distFromRut <= 2.4 ? 1 : 1 - (distFromRut - 2.4) / 3.1;
}

export interface LandmarkHill {
  x: number;
  y: number;
  radiusX: number;
  radiusY: number;
  height: number;
  angle?: number;
  type: 'kurgan' | 'ridge' | 'knoll' | 'mound' | 'gully' | 'escarpment';
}

// Landmark hills, mounds, kurgans, and elevation features
export const LANDMARK_HILLS: LandmarkHill[] = [
  // --- COUNTRYSIDE / COZY VILLAGE SECTOR (x: 3800..8000, y: 3800..8200) ---
  {
    x: 4800, y: 6400, radiusX: 650, radiusY: 520, height: 28, angle: 0.2, type: 'knoll'
  },
  {
    x: 6200, y: 6800, radiusX: 750, radiusY: 480, height: 34, angle: -0.15, type: 'ridge'
  },
  {
    x: 7100, y: 4800, radiusX: 580, radiusY: 620, height: 30, angle: 0.35, type: 'knoll'
  },
  {
    x: 4300, y: 4600, radiusX: 420, radiusY: 380, height: 22, angle: 0, type: 'mound'
  },
  {
    x: 5800, y: 4300, radiusX: 500, radiusY: 360, height: 26, angle: -0.25, type: 'knoll'
  },
  {
    x: 5300, y: 7600, radiusX: 700, radiusY: 450, height: 24, angle: 0.1, type: 'ridge'
  },

  // --- WEST SCENIC COUNTRY BUFFER (x: 0..3800, y: 3800..8200) ---
  {
    x: 1200, y: 5200, radiusX: 700, radiusY: 600, height: 32, angle: 0.4, type: 'ridge'
  },
  {
    x: 2400, y: 6800, radiusX: 620, radiusY: 540, height: 28, angle: -0.3, type: 'knoll'
  },
  {
    x: 1600, y: 7200, radiusX: 500, radiusY: 420, height: 25, angle: 0.1, type: 'mound'
  },
  {
    x: 800, y: 4400, radiusX: 450, radiusY: 400, height: 20, angle: 0, type: 'knoll'
  },

  // --- NORTHERN WILDERNESS & RIVER BLUFFS (y: -4200..-1800) ---
  {
    x: 8600, y: -3500, radiusX: 600, radiusY: 400, height: 26, angle: 0.15, type: 'ridge'
  },
  {
    x: 10500, y: -3400, radiusX: 750, radiusY: 380, height: 28, angle: -0.2, type: 'knoll'
  },
  {
    x: 12800, y: -3300, radiusX: 850, radiusY: 350, height: 32, angle: 0.25, type: 'ridge'
  },
  {
    x: 14800, y: -3100, radiusX: 650, radiusY: 360, height: 27, angle: 0, type: 'kurgan'
  },

  // --- STEPPE KURGANS & RIDGES (x: 8000..52000, y: 0..30000) ---
  {
    x: 10800, y: 3400, radiusX: 380, radiusY: 340, height: 38, angle: 0.1, type: 'kurgan'
  },
  {
    x: 14600, y: 3100, radiusX: 420, radiusY: 390, height: 42, angle: -0.2, type: 'kurgan'
  },
  {
    x: 18400, y: 3800, radiusX: 850, radiusY: 480, height: 45, angle: 0.3, type: 'ridge'
  },
  {
    x: 23200, y: 2800, radiusX: 950, radiusY: 520, height: 50, angle: -0.1, type: 'ridge'
  },
  {
    x: 29500, y: 3400, radiusX: 600, radiusY: 550, height: 44, angle: 0.25, type: 'kurgan'
  },
  {
    x: 36000, y: 2200, radiusX: 1200, radiusY: 600, height: 65, angle: -0.15, type: 'escarpment'
  },
  {
    x: 44000, y: 1800, radiusX: 1400, radiusY: 700, height: 80, angle: 0.1, type: 'escarpment'
  },

  // --- CANYON ESCARPMENTS & DUNES (y >= 14000) ---
  {
    x: 22000, y: 16000, radiusX: 1100, radiusY: 750, height: 60, angle: 0.4, type: 'ridge'
  },
  {
    x: 32000, y: 18000, radiusX: 1400, radiusY: 900, height: 75, angle: -0.3, type: 'escarpment'
  },
  {
    x: 26000, y: 26000, radiusX: 1600, radiusY: 800, height: 55, angle: 0.5, type: 'ridge'
  },
  {
    x: 38000, y: 27000, radiusX: 1800, radiusY: 900, height: 65, angle: -0.4, type: 'ridge'
  },

  // --- EASTERN M-12 CORRIDOR HILLS & KURGANS (x > 50500) ---
  {
    x: 52399, y: 10074, radiusX: 950, radiusY: 550, height: 36, angle: 0.29, type: 'ridge'
  },
  {
    x: 58627, y: 8881, radiusX: 1100, radiusY: 600, height: 42, angle: -0.01, type: 'ridge'
  },
  {
    x: 68396, y: 11661, radiusX: 850, radiusY: 520, height: 32, angle: 0.2, type: 'knoll'
  },
  {
    x: 78000, y: 6830, radiusX: 900, radiusY: 580, height: 28, angle: -0.29, type: 'kurgan'
  },
  {
    x: 88349, y: 11882, radiusX: 1000, radiusY: 600, height: 30, angle: 0.15, type: 'knoll'
  },
  {
    x: 100670, y: 7999, radiusX: 900, radiusY: 550, height: 38, angle: 0.02, type: 'kurgan'
  },
  {
    x: 112341, y: 13060, radiusX: 1150, radiusY: 650, height: 34, angle: 0.08, type: 'ridge'
  },
  {
    x: 122252, y: 10209, radiusX: 950, radiusY: 600, height: 40, angle: -0.036, type: 'ridge'
  },
  {
    x: 130736, y: 14382, radiusX: 1050, radiusY: 620, height: 36, angle: 0.27, type: 'knoll'
  },
  {
    x: 139732, y: 12478, radiusX: 750, radiusY: 500, height: 34, angle: -0.25, type: 'kurgan'
  },
  {
    x: 147705, y: 13823, radiusX: 1100, radiusY: 600, height: 38, angle: 0.23, type: 'ridge'
  },
  {
    x: 157765, y: 12678, radiusX: 680, radiusY: 520, height: 42, angle: -0.142, type: 'kurgan'
  },
  {
    x: 165838, y: 13669, radiusX: 1200, radiusY: 680, height: 48, angle: 0.02, type: 'ridge'
  },
  {
    x: 174754, y: 11932, radiusX: 1150, radiusY: 650, height: 52, angle: -0.04, type: 'escarpment'
  },
  {
    x: 181724, y: 13962, radiusX: 1250, radiusY: 700, height: 54, angle: 0.04, type: 'ridge'
  },
  {
    x: 188640, y: 11998, radiusX: 1050, radiusY: 620, height: 48, angle: -0.1, type: 'escarpment'
  }
];

// Defined realistic agricultural field plots in the open countryside (strictly outside the 0..8000 x 0..8000 city & cottage settlement)
export const AGRICULTURAL_FIELDS: AgriculturalField[] = [
  // 1. Great Plowed Arable Field East of Cottage Settlement (Пашня с черными бороздами)
  {
    id: 'field_plowed_north',
    name: 'Восточная Пашня (Чернозём)',
    type: 'plowed',
    bounds: { x: 8320, y: 4950, width: 2430, height: 1340 },
    exclusions: [
      // ПС-220/110/10 кВ «Южная» (fenced substation yard + gravel verge)
      { x: 8535, y: 5405, width: 530, height: 390 }
    ],
    furrowAngle: 0.22,
    furrowSpacing: 10,
    borderBermWidth: 14
  },
  // 2. Golden Wheat Field with Tramlines & Straw Rolls (Золотое пшеничное поле)
  {
    id: 'field_wheat_central',
    name: 'Золотая Нива (Озимая пшеница)',
    type: 'wheat',
    bounds: { x: 8320, y: 6550, width: 1930, height: 1280 },
    furrowAngle: -0.15,
    furrowSpacing: 14,
    hasTramlines: true,
    tramlineSpacing: 160,
    hasHayBales: true,
    hayBalePositions: [
      { x: 8480, y: 6820, angle: 0.3 },
      { x: 8820, y: 6960, angle: -0.2 },
      { x: 9180, y: 6780, angle: 0.7 },
      { x: 9540, y: 7040, angle: 0.1 },
      { x: 9880, y: 6860, angle: -0.4 },
      { x: 8620, y: 7340, angle: 0.5 },
      { x: 9040, y: 7480, angle: -0.1 },
      { x: 9460, y: 7380, angle: 0.25 },
      { x: 9920, y: 7520, angle: -0.6 }
    ],
    borderBermWidth: 16
  },
  // 3. Blooming Sunflower Field in Southern Agrarian Valley (Подсолнухи)
  {
    id: 'field_sunflower_south',
    name: 'Солнечное Поле (Подсолнечник)',
    type: 'sunflower',
    bounds: { x: 4200, y: 9120, width: 3500, height: 1700 },
    furrowAngle: 0.32,
    furrowSpacing: 18,
    hasTramlines: true,
    tramlineSpacing: 180,
    borderBermWidth: 14
  },
  // 4. Lush Clover / Alfalfa Hay Meadow near Stepnaya (Люцерновый сенокос)
  {
    id: 'field_clover_east',
    name: 'Клеверный Сенокос (Люцерна)',
    type: 'clover',
    bounds: { x: 11500, y: 4300, width: 2350, height: 3100 },
    furrowAngle: -0.28,
    furrowSpacing: 24,
    hasHayBales: true,
    hayBalePositions: [
      { x: 11850, y: 4680, angle: 0.1 },
      { x: 12280, y: 4920, angle: -0.3 },
      { x: 12750, y: 4740, angle: 0.4 },
      { x: 13220, y: 5020, angle: 0.2 },
      { x: 13540, y: 4820, angle: -0.5 },
      { x: 11980, y: 5650, angle: 0.6 },
      { x: 12480, y: 5880, angle: -0.15 },
      { x: 12960, y: 5760, angle: 0.3 },
      { x: 13420, y: 6040, angle: -0.4 }
    ],
    borderBermWidth: 16
  },
  // 5. Southern Undulating Pasture & Wildflower Meadow (Холмистое пастбище)
  {
    id: 'field_pasture_deep_south',
    name: 'Южные Холмистые Пастбища',
    type: 'pasture',
    bounds: { x: 1500, y: 11100, width: 6400, height: 1550 },
    furrowAngle: 0.1,
    furrowSpacing: 30,
    borderBermWidth: 18
  },
  // 6. Polynovka Western Arable Loam (Полыновская пашня)
  {
    id: 'field_west_plowed',
    name: 'Полыновские Угодья (Пахота)',
    type: 'plowed',
    bounds: { x: 8360, y: 2250, width: 1840, height: 1450 },
    furrowAngle: -0.32,
    furrowSpacing: 10,
    borderBermWidth: 14
  },
  // 7. South-West Agrarian Valley - Golden Rye (Юго-Западная рожь)
  {
    id: 'field_west_rye',
    name: 'Юго-Западная Нива (Озимая рожь)',
    type: 'wheat',
    bounds: { x: 250, y: 9120, width: 3650, height: 1700 },
    furrowAngle: 0.18,
    furrowSpacing: 14,
    hasTramlines: true,
    tramlineSpacing: 150,
    hasHayBales: true,
    hayBalePositions: [
      { x: 650, y: 9480, angle: 0.2 },
      { x: 1280, y: 9680, angle: -0.4 },
      { x: 1950, y: 9520, angle: 0.5 },
      { x: 2620, y: 9850, angle: -0.1 },
      { x: 3180, y: 9650, angle: 0.35 },
      { x: 1550, y: 10320, angle: -0.3 }
    ],
    borderBermWidth: 16
  },
  // 8. South-East Steppe Clover & Wildflower Meadow (Юго-Восточные луга)
  {
    id: 'field_west_meadow',
    name: 'Привокзальные Заливные Луга',
    type: 'clover',
    bounds: { x: 8200, y: 9150, width: 2350, height: 1750 },
    exclusions: [
      // ТПС-110/27,5 кВ «Степная» (ЖД)
      { x: 9595, y: 9150, width: 410, height: 295 }
    ],
    furrowAngle: 0.45,
    furrowSpacing: 22,
    borderBermWidth: 15
  },

  // --- EASTERN M-12 AGRARIAN CORRIDOR FIELDS (km 76..125) ---
  {
    id: 'field_east_n_0',
    name: 'Золотая нива (Пшеница)',
    type: 'wheat',
    bounds: { x: 76200, y: 7119, width: 3250, height: 1521 },
    furrowAngle: 0.08,
    furrowSpacing: 14,
    hasTramlines: true,
    tramlineSpacing: 170,
    hasHayBales: true,
    hayBalePositions: [
      { x: 77234, y: 7605, angle: -0.301 },
      { x: 76566, y: 7431, angle: 0.151 },
      { x: 78428, y: 8420, angle: -0.405 },
      { x: 78048, y: 7305, angle: 0.021 },
      { x: 77287, y: 7900, angle: 0.669 },
      { x: 78935, y: 8380, angle: 0.304 },
      { x: 77521, y: 8327, angle: 0.394 }
    ],
    borderBermWidth: 15
  },
  {
    id: 'field_east_s_0',
    name: 'Солнечное поле (Подсолнухи)',
    type: 'sunflower',
    bounds: { x: 76350, y: 10001, width: 3100, height: 1860 },
    furrowAngle: 0.064,
    furrowSpacing: 18,
    hasTramlines: true,
    tramlineSpacing: 170,
    borderBermWidth: 15
  },
  {
    id: 'field_east_n_1',
    name: 'Пашня чернозёма',
    type: 'plowed',
    bounds: { x: 80000, y: 7189, width: 3250, height: 1451 },
    furrowAngle: 0.091,
    furrowSpacing: 10,
    borderBermWidth: 15
  },
  {
    id: 'field_east_s_2',
    name: 'Золотая нива (Пшеница)',
    type: 'wheat',
    bounds: { x: 83950, y: 9442, width: 3100, height: 2009 },
    furrowAngle: 0.035,
    furrowSpacing: 14,
    hasTramlines: true,
    tramlineSpacing: 170,
    hasHayBales: true,
    hayBalePositions: [
      { x: 86175, y: 11183, angle: -0.555 },
      { x: 85886, y: 10532, angle: -0.285 },
      { x: 84506, y: 10732, angle: 0.036 },
      { x: 86548, y: 10568, angle: 0.261 },
      { x: 86687, y: 10012, angle: 0.083 },
      { x: 86051, y: 10712, angle: -0.396 },
      { x: 85021, y: 10654, angle: -0.07 }
    ],
    borderBermWidth: 15
  },
  {
    id: 'field_east_n_3',
    name: 'Клеверный сенокос',
    type: 'clover',
    bounds: { x: 87600, y: 7163, width: 3250, height: 1477 },
    furrowAngle: -0.109,
    furrowSpacing: 24,
    hasHayBales: true,
    hayBalePositions: [
      { x: 88502, y: 7908, angle: -0.34 },
      { x: 88899, y: 8420, angle: -0.086 },
      { x: 90203, y: 8043, angle: -0.659 },
      { x: 87857, y: 8362, angle: 0.347 },
      { x: 89958, y: 7890, angle: 0.016 },
      { x: 87884, y: 8440, angle: -0.08 },
      { x: 89790, y: 7960, angle: -0.071 }
    ],
    borderBermWidth: 15
  },
  {
    id: 'field_east_s_3',
    name: 'Разнотравное пастбище',
    type: 'pasture',
    bounds: { x: 87750, y: 9442, width: 3100, height: 1624 },
    furrowAngle: -0.007,
    furrowSpacing: 24,
    borderBermWidth: 15
  },
  {
    id: 'field_east_n_4',
    name: 'Золотая нива (Пшеница)',
    type: 'wheat',
    bounds: { x: 91400, y: 7326, width: 3250, height: 1314 },
    furrowAngle: -0.116,
    furrowSpacing: 14,
    hasTramlines: true,
    tramlineSpacing: 170,
    hasHayBales: true,
    hayBalePositions: [
      { x: 91626, y: 8309, angle: 0.656 },
      { x: 92151, y: 7968, angle: -0.576 },
      { x: 91733, y: 7513, angle: -0.529 },
      { x: 92041, y: 8051, angle: -0.57 },
      { x: 92154, y: 8420, angle: -0.554 },
      { x: 92535, y: 7716, angle: 0.064 },
      { x: 92086, y: 8187, angle: 0.237 }
    ],
    borderBermWidth: 15
  },
  {
    id: 'field_east_s_4',
    name: 'Золотая нива (Пшеница)',
    type: 'wheat',
    bounds: { x: 91550, y: 9857, width: 3100, height: 1849 },
    furrowAngle: -0.077,
    furrowSpacing: 14,
    hasTramlines: true,
    tramlineSpacing: 170,
    hasHayBales: true,
    hayBalePositions: [
      { x: 93490, y: 10509, angle: -0.29 },
      { x: 94106, y: 11335, angle: 0.049 },
      { x: 94214, y: 10144, angle: 0.484 },
      { x: 93034, y: 10327, angle: 0.152 },
      { x: 92541, y: 11350, angle: -0.603 },
      { x: 92207, y: 10315, angle: -0.174 },
      { x: 92859, y: 11155, angle: -0.297 }
    ],
    borderBermWidth: 15
  },
  {
    id: 'field_east_n_6',
    name: 'Золотая нива (Пшеница)',
    type: 'wheat',
    bounds: { x: 99000, y: 7160, width: 3250, height: 1480 },
    furrowAngle: 0.098,
    furrowSpacing: 14,
    hasTramlines: true,
    tramlineSpacing: 170,
    hasHayBales: true,
    hayBalePositions: [
      { x: 101942, y: 7620, angle: -0.059 },
      { x: 100260, y: 7540, angle: -0.593 },
      { x: 99280, y: 7920, angle: 0.512 },
      { x: 101439, y: 7490, angle: -0.327 },
      { x: 101539, y: 8240, angle: -0.471 },
      { x: 101051, y: 8390, angle: -0.475 },
      { x: 99520, y: 8320, angle: -0.422 }
    ],
    borderBermWidth: 15
  },
  {
    id: 'field_east_s_6',
    name: 'Солнечное поле (Подсолнухи)',
    type: 'sunflower',
    bounds: { x: 99150, y: 11160, width: 3100, height: 2065 },
    furrowAngle: -0.007,
    furrowSpacing: 18,
    hasTramlines: true,
    tramlineSpacing: 170,
    borderBermWidth: 15
  },
  {
    id: 'field_east_n_7',
    name: 'Пашня чернозёма',
    type: 'plowed',
    bounds: { x: 102980, y: 9020, width: 3070, height: 1643 },
    furrowAngle: 0.096,
    furrowSpacing: 10,
    borderBermWidth: 15
  },
  {
    id: 'field_east_s_7',
    name: 'Клеверный сенокос',
    type: 'clover',
    bounds: { x: 102950, y: 11401, width: 3100, height: 2029 },
    furrowAngle: -0.075,
    furrowSpacing: 24,
    hasHayBales: true,
    hayBalePositions: [
      { x: 105124, y: 12402, angle: -0.181 },
      { x: 105371, y: 12288, angle: 0.404 },
      { x: 104630, y: 11765, angle: -0.201 },
      { x: 104349, y: 12798, angle: -0.345 },
      { x: 105096, y: 11837, angle: -0.284 },
      { x: 104634, y: 13076, angle: -0.443 },
      { x: 103939, y: 12867, angle: 0.032 }
    ],
    borderBermWidth: 15
  },
  {
    id: 'field_east_s_8',
    name: 'Золотая нива (Пшеница)',
    type: 'wheat',
    bounds: { x: 106750, y: 11282, width: 3100, height: 1937 },
    furrowAngle: -0.109,
    furrowSpacing: 14,
    hasTramlines: true,
    tramlineSpacing: 170,
    hasHayBales: true,
    hayBalePositions: [
      { x: 109102, y: 11623, angle: -0.246 },
      { x: 107939, y: 12867, angle: -0.001 },
      { x: 108171, y: 12599, angle: -0.497 },
      { x: 108309, y: 12988, angle: -0.657 },
      { x: 108945, y: 11777, angle: 0.218 },
      { x: 107412, y: 12045, angle: 0.515 },
      { x: 106972, y: 11797, angle: 0.091 }
    ],
    borderBermWidth: 15
  },
  {
    id: 'field_east_n_9',
    name: 'Клеверный сенокос',
    type: 'clover',
    bounds: { x: 110400, y: 9020, width: 3250, height: 1254 },
    furrowAngle: -0.111,
    furrowSpacing: 24,
    hasHayBales: true,
    hayBalePositions: [
      { x: 113131, y: 9467, angle: -0.481 },
      { x: 110923, y: 9240, angle: 0.52 },
      { x: 111891, y: 9280, angle: 0.292 },
      { x: 112471, y: 9649, angle: -0.404 },
      { x: 111341, y: 9260, angle: -0.166 },
      { x: 110987, y: 10062, angle: -0.305 },
      { x: 112853, y: 9567, angle: 0.395 }
    ],
    borderBermWidth: 15
  },
  {
    id: 'field_east_n_10',
    name: 'Золотая нива (Пшеница)',
    type: 'wheat',
    bounds: { x: 114200, y: 9020, width: 3250, height: 1257 },
    furrowAngle: 0.085,
    furrowSpacing: 14,
    hasTramlines: true,
    tramlineSpacing: 170,
    hasHayBales: true,
    hayBalePositions: [
      { x: 114564, y: 9240, angle: -0.006 },
      { x: 115740, y: 9642, angle: 0.088 },
      { x: 115370, y: 9864, angle: -0.048 },
      { x: 116833, y: 9697, angle: 0.32 },
      { x: 116859, y: 9390, angle: 0.345 },
      { x: 115225, y: 9260, angle: -0.228 },
      { x: 116155, y: 9879, angle: 0.316 }
    ],
    borderBermWidth: 15
  },
  {
    id: 'field_east_s_10',
    name: 'Золотая нива (Пшеница)',
    type: 'wheat',
    bounds: { x: 114350, y: 11082, width: 3100, height: 1833 },
    furrowAngle: 0.018,
    furrowSpacing: 14,
    hasTramlines: true,
    tramlineSpacing: 170,
    hasHayBales: true,
    hayBalePositions: [
      { x: 115640, y: 12666, angle: -0.057 },
      { x: 115055, y: 11787, angle: -0.618 },
      { x: 117075, y: 12733, angle: 0.576 },
      { x: 116754, y: 11421, angle: 0.369 },
      { x: 116973, y: 12563, angle: -0.499 },
      { x: 115173, y: 12599, angle: -0.469 },
      { x: 114682, y: 11445, angle: 0.692 }
    ],
    borderBermWidth: 15
  },
  {
    id: 'field_east_s_11',
    name: 'Пашня чернозёма',
    type: 'plowed',
    bounds: { x: 118150, y: 11383, width: 3100, height: 2030 },
    furrowAngle: -0.074,
    furrowSpacing: 10,
    borderBermWidth: 15
  },
  {
    id: 'field_east_n_12',
    name: 'Золотая нива (Пшеница)',
    type: 'wheat',
    bounds: { x: 121800, y: 9085, width: 3250, height: 1794 },
    furrowAngle: 0.081,
    furrowSpacing: 14,
    hasTramlines: true,
    tramlineSpacing: 170,
    hasHayBales: true,
    hayBalePositions: [
      { x: 124617, y: 9643, angle: 0.332 },
      { x: 122569, y: 9802, angle: -0.091 },
      { x: 123899, y: 10643, angle: 0.581 },
      { x: 123605, y: 10672, angle: 0.267 },
      { x: 124808, y: 10368, angle: 0.575 },
      { x: 124672, y: 9707, angle: 0.083 },
      { x: 123328, y: 9589, angle: 0.313 }
    ],
    borderBermWidth: 15
  },
  {
    id: 'field_east_s_12',
    name: 'Солнечное поле (Подсолнухи)',
    type: 'sunflower',
    bounds: { x: 121950, y: 12321, width: 3100, height: 1906 },
    furrowAngle: -0.074,
    furrowSpacing: 18,
    hasTramlines: true,
    tramlineSpacing: 170,
    borderBermWidth: 15
  }
];

// World roads cache for dynamic roadbed embankment heightmap calculation
interface RegisteredRoadSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
  isDirt?: boolean;
  isGravel?: boolean;
  curvePoints?: { x: number; y: number }[];
  _minX?: number;
  _maxX?: number;
  _minY?: number;
  _maxY?: number;
}

let registeredRoads: RegisteredRoadSegment[] = [];
const ROAD_ELEV_CELL_SIZE = 500;
const registeredRoadsGrid = new Map<number, RegisteredRoadSegment[]>();

function getRoadElevGridKey(cx: number, cy: number): number {
  return ((cx & 0xffff) << 16) | (cy & 0xffff);
}

/**
 * Registers world roads to calculate realistic 3D roadbed embankments (земляное полотно / профиль насыпи)
 * elevated above the terrain on the heightmap.
 */
export function setWorldRoadsForElevation(roads: any[]): void {
  if (Array.isArray(roads)) {
    registeredRoads = roads;
    registeredRoadsGrid.clear();

    for (let r = 0; r < registeredRoads.length; r++) {
      const road = registeredRoads[r];
      const halfW = (road.width || 60) / 2;
      const searchMargin = halfW + 38;

      let minX = road._minX;
      let maxX = road._maxX;
      let minY = road._minY;
      let maxY = road._maxY;

      if (minX === undefined || maxX === undefined || minY === undefined || maxY === undefined) {
        if (road.curvePoints && road.curvePoints.length > 0) {
          minX = Infinity; maxX = -Infinity; minY = Infinity; maxY = -Infinity;
          for (let k = 0; k < road.curvePoints.length; k++) {
            const pt = road.curvePoints[k];
            if (pt.x < minX) minX = pt.x;
            if (pt.x > maxX) maxX = pt.x;
            if (pt.y < minY) minY = pt.y;
            if (pt.y > maxY) maxY = pt.y;
          }
          road._minX = minX;
          road._maxX = maxX;
          road._minY = minY;
          road._maxY = maxY;
        } else {
          road._minX = minX = Math.min(road.x1 ?? 0, road.x2 ?? 0);
          road._maxX = maxX = Math.max(road.x1 ?? 0, road.x2 ?? 0);
          road._minY = minY = Math.min(road.y1 ?? 0, road.y2 ?? 0);
          road._maxY = maxY = Math.max(road.y1 ?? 0, road.y2 ?? 0);
        }
      }

      const minCx = Math.floor((minX - searchMargin) / ROAD_ELEV_CELL_SIZE);
      const maxCx = Math.floor((maxX + searchMargin) / ROAD_ELEV_CELL_SIZE);
      const minCy = Math.floor((minY - searchMargin) / ROAD_ELEV_CELL_SIZE);
      const maxCy = Math.floor((maxY + searchMargin) / ROAD_ELEV_CELL_SIZE);

      for (let cx = minCx; cx <= maxCx; cx++) {
        for (let cy = minCy; cy <= maxCy; cy++) {
          const key = getRoadElevGridKey(cx, cy);
          let list = registeredRoadsGrid.get(key);
          if (!list) {
            list = [];
            registeredRoadsGrid.set(key, list);
          }
          list.push(road);
        }
      }
    }
  }
}

function getRoadbedEmbankmentOffset(x: number, y: number): number {
  if (registeredRoads.length === 0) {
    // Fallback: Analytical grid detection for standard city avenues and highways
    // East-West Steppe Highway (y = 4000, x: 8000..50000)
    if (x >= 7500 && x <= 50500 && Math.abs(y - 4000) <= 60) {
      const dist = Math.abs(y - 4000);
      const halfW = 42;
      if (dist <= halfW) {
        const crown = (1 - (dist / halfW) ** 2) * 0.25;
        return 0.95 + crown;
      }
      const t = 1 - (dist - halfW) / 18;
      return Math.max(0, 0.95 * t);
    }
    return 0;
  }

  const cx = Math.floor(x / ROAD_ELEV_CELL_SIZE);
  const cy = Math.floor(y / ROAD_ELEV_CELL_SIZE);
  const candidates = registeredRoadsGrid.get(getRoadElevGridKey(cx, cy));
  if (!candidates || candidates.length === 0) {
    return 0;
  }

  let maxEmbankment = 0;

  for (let r = 0; r < candidates.length; r++) {
    const road = candidates[r];
    const halfW = (road.width || 60) / 2;
    const searchMargin = halfW + 38;

    // Quick AABB check
    const minX = (road._minX ?? Math.min(road.x1, road.x2)) - searchMargin;
    const maxX = (road._maxX ?? Math.max(road.x1, road.x2)) + searchMargin;
    const minY = (road._minY ?? Math.min(road.y1, road.y2)) - searchMargin;
    const maxY = (road._maxY ?? Math.max(road.y1, road.y2)) + searchMargin;

    if (x < minX || x > maxX || y < minY || y > maxY) continue;

    if (road.curvePoints && road.curvePoints.length > 1) {
      // Sample distance to piecewise polyline
      const pts = road.curvePoints;
      for (let i = 0; i < pts.length - 1; i++) {
        const p1 = pts[i];
        const p2 = pts[i + 1];
        const segDx = p2.x - p1.x;
        const segDy = p2.y - p1.y;
        const segLenSq = segDx * segDx + segDy * segDy;
        if (segLenSq < 1) continue;
        const u = Math.max(0, Math.min(1, ((x - p1.x) * segDx + (y - p1.y) * segDy) / segLenSq));
        const projX = p1.x + u * segDx;
        const projY = p1.y + u * segDy;
        const dist = Math.hypot(x - projX, y - projY);

        if (dist <= halfW) {
          const crown = (1 - (dist / halfW) ** 2) * 0.25;
          const emb = 0.85 + crown;
          if (emb > maxEmbankment) maxEmbankment = emb;
        } else if (dist <= searchMargin) {
          const t = 1 - (dist - halfW) / (searchMargin - halfW);
          const emb = 0.85 * (t * t);
          if (emb > maxEmbankment) maxEmbankment = emb;
        }
      }
    } else if (typeof road.x1 === 'number' && typeof road.x2 === 'number') {
      const segDx = road.x2 - road.x1;
      const segDy = road.y2 - road.y1;
      const segLenSq = segDx * segDx + segDy * segDy;
      if (segLenSq < 1) continue;
      const u = Math.max(0, Math.min(1, ((x - road.x1) * segDx + (y - road.y1) * segDy) / segLenSq));
      const projX = road.x1 + u * segDx;
      const projY = road.y1 + u * segDy;
      const dist = Math.hypot(x - projX, y - projY);

      if (dist <= halfW) {
        const crown = (1 - (dist / halfW) ** 2) * 0.25;
        const emb = 0.85 + crown;
        if (emb > maxEmbankment) maxEmbankment = emb;
      } else if (dist <= searchMargin) {
        const t = 1 - (dist - halfW) / (searchMargin - halfW);
        const emb = 0.85 * (t * t);
        if (emb > maxEmbankment) maxEmbankment = emb;
      }
    }
  }

  return maxEmbankment;
}

// Smooth macro-topographic elevation without roadbed micro-bumps (used for artifact-free hillshading)
let activeHeightfield: WorldHeightfield | null = null;

/** Включает реальный рельеф импортированной карты. null возвращает формульный рельеф встроенной карты. */
export function setWorldHeightfield(hf: WorldHeightfield | null | undefined): void {
  activeHeightfield = hf && hf.cols >= 2 && hf.rows >= 2 && hf.data.length === hf.cols * hf.rows ? hf : null;
}

function sampleHeightfield(hf: WorldHeightfield, x: number, y: number): number {
  const fx = Math.max(0, Math.min(1, x / hf.width)) * (hf.cols - 1);
  const fy = Math.max(0, Math.min(1, y / hf.height)) * (hf.rows - 1);
  const c0 = Math.min(hf.cols - 2, Math.floor(fx));
  const r0 = Math.min(hf.rows - 2, Math.floor(fy));
  let tx = fx - c0;
  let ty = fy - r0;
  // Сглаживание долей ячейки: склоны без видимых граней по границам сетки ~70 м.
  tx = tx * tx * (3 - 2 * tx);
  ty = ty * ty * (3 - 2 * ty);
  const i = r0 * hf.cols + c0;
  const top = hf.data[i] * (1 - tx) + hf.data[i + 1] * tx;
  const bot = hf.data[i + hf.cols] * (1 - tx) + hf.data[i + hf.cols + 1] * tx;
  return top * (1 - ty) + bot * ty;
}

function getMacroTerrainElevation(x: number, y: number): number {
  if (activeHeightfield) return sampleHeightfield(activeHeightfield, x, y);
  // 1. Broad regional baseline elevation with smooth C1 continuous transitions (no cliff steps at y=3800 or x=8000)
  const urbanZ = 4.0 + Math.sin(x * 0.0006) * Math.cos(y * 0.0006) * 1.2;

  // Isotropic 2D rolling hills (strictly sin(ax)*cos(by) products — zero diagonal 1D stripes!)
  const w1 = Math.sin(x * 0.00085 + 0.4) * Math.cos(y * 0.00080 - 0.2) * 8.5;
  const w2 = Math.cos(x * 0.0014 - 0.6) * Math.sin(y * 0.0013 + 0.5) * 4.5;
  const countryZ = 9.0 + w1 + w2;

  // Smooth blend factor out of the leveled city core (x: 0..8000, y: 0..7900 including cottage settlement)
  const ux = x <= 7400 ? 0 : Math.min(1, (x - 7400) / 1200);
  const uy = y <= 7400 ? 0 : Math.min(1, (y - 7400) / 1200);
  const outsideCity = Math.max(ux, uy);
  // Smoothstep
  const smoothOut = outsideCity * outsideCity * (3 - 2 * outsideCity);

  let baseZ = urbanZ * (1 - smoothOut) + countryZ * smoothOut;

  // Vast Eastern Steppe & Highlands (smoothly blended as x > 8000)
  if (x > 7400) {
    const eastBlend = Math.min(1, (x - 7400) / 1400);
    const eb = eastBlend * eastBlend * (3 - 2 * eastBlend);
    let eastZ = countryZ;
    if (y < 2600) {
      const taigaGrad = Math.max(0, (2600 - y) / 2600);
      eastZ = 18.0 + taigaGrad * 36 + Math.sin(x * 0.0009) * Math.cos(y * 0.0008) * 10.0;
    } else if (y >= 7000 && y <= 12000 && x >= 13000 && x <= 42000) {
      const distFromCenter = Math.hypot((x - 27500) / 14500, (y - 8500) / 2500);
      eastZ = Math.max(1.8, 18 * (distFromCenter - 0.35));
    } else if (y >= 14000) {
      const canyonGrad = Math.min(1.0, (y - 14000) / 10000);
      eastZ = 14.0 + canyonGrad * 32 + Math.sin(x * 0.0007) * Math.cos(y * 0.0006) * 12.0;
    } else {
      eastZ = 12.0 + Math.sin(x * 0.0006) * Math.cos(y * 0.0007) * 11.0;
    }
    if (x > 50500) {
      const e2 = Math.min(1.0, (x - 50500) / 2000);
      const eb2 = e2 * e2 * (3 - 2 * e2);
      let farEastZ = eastZ;
      if (x < 77000) {
        farEastZ = 14.0 + Math.sin(x * 0.00055 + 0.3) * Math.cos(y * 0.00065) * 9.0
          + Math.sin(x * 0.0012 - 0.5) * Math.cos(y * 0.0011) * 4.0;
      } else if (x < 114000) {
        farEastZ = 11.0 + Math.sin(x * 0.00035) * Math.cos(y * 0.00045) * 5.0;
      } else if (x < 146000) {
        farEastZ = 15.0 + Math.sin(x * 0.00052) * Math.cos(y * 0.00058) * 10.0
          + Math.cos(x * 0.0011) * Math.sin(y * 0.0009) * 4.0;
      } else if (x < 175000) {
        farEastZ = 18.0 + Math.sin(x * 0.00042) * Math.cos(y * 0.00050) * 11.0;
      } else {
        farEastZ = 24.0 + Math.min(18.0, (x - 175000) / 1400)
          + Math.sin(x * 0.00062) * Math.cos(y * 0.00068) * 14.0;
      }
      eastZ = eastZ * (1 - eb2) + farEastZ * eb2;
    }
    baseZ = baseZ * (1 - eb) + eastZ * eb;
  }

  // Carve riverbed valley depression along River "Быстрица"
  if (x >= -3500 && x <= 50500 && y <= -1800 && y >= -4200) {
    const river = getRiverWaterAt(x, y);
    const canyonValleyWidth = river.halfWidth + 480;
    if (river.distToCenter < canyonValleyWidth) {
      const tValley = 1 - (river.distToCenter / canyonValleyWidth);
      const cutDepth = Math.sin(tValley * Math.PI * 0.5) * 6.5;
      baseZ = Math.max(1.2, baseZ - cutDepth);
    }
  }

  // 2. Add contribution from landmark hills, kurgans, and ridges
  for (const hill of LANDMARK_HILLS) {
    const dx = x - hill.x;
    const dy = y - hill.y;
    // Дальше большей полуоси холм не действует при любом повороте: не считаем cos/sin впустую
    const reach = hill.radiusX > hill.radiusY ? hill.radiusX : hill.radiusY;
    if (dx >= reach || dx <= -reach || dy >= reach || dy <= -reach) continue;

    let rx = dx;
    let ry = dy;
    if (hill.angle) {
      const cosA = Math.cos(-hill.angle);
      const sinA = Math.sin(-hill.angle);
      rx = dx * cosA - dy * sinA;
      ry = dx * sinA + dy * cosA;
    }

    const normDistSq = (rx / hill.radiusX) ** 2 + (ry / hill.radiusY) ** 2;
    if (normDistSq < 1.0) {
      const factor = (1 + Math.cos(Math.sqrt(normDistSq) * Math.PI)) * 0.5;
      baseZ += hill.height * factor;
    }
  }

  return Math.max(1.0, baseZ);
}

// Continuous mathematical elevation function Z(x, y)
export function getTerrainElevation(x: number, y: number): number {
  const baseZ = getMacroTerrainElevation(x, y);
  const roadbedOffset = getRoadbedEmbankmentOffset(x, y);
  return Math.max(1.0, baseZ + roadbedOffset);
}

// Computes slope gradient and hillshading illumination from smooth macro topography (no roadbed stripe artifacts)
// Light azimuth: NW (315 degrees, [-0.707, -0.707])
export function getTerrainSlope(x: number, y: number): TerrainSlope {
  const step = 24.0; // Wide 24px sampling delta for silky-smooth hillshading without chunk aliasing
  const z = getMacroTerrainElevation(x, y);
  const zR = getMacroTerrainElevation(x + step, y);
  const zL = getMacroTerrainElevation(x - step, y);
  const zD = getMacroTerrainElevation(x, y + step);
  const zU = getMacroTerrainElevation(x, y - step);

  const slopeX = (zR - zL) / (2 * step);
  const slopeY = (zD - zU) / (2 * step);
  const gradient = Math.hypot(slopeX, slopeY);

  // Cartographic hillshading: Light source vector L = (-0.707, -0.707, 1.0) normalized
  // Surface normal N = (-slopeX, -slopeY, 1.0) normalized
  const lightAzimuthX = -0.7071;
  const lightAzimuthY = -0.7071;
  const lightElevation = 1.0; // 45 deg altitude
  const lightLen = Math.hypot(lightAzimuthX, lightAzimuthY, lightElevation);
  const lx = lightAzimuthX / lightLen;
  const ly = lightAzimuthY / lightLen;
  const lz = lightElevation / lightLen;

  const normalLen = Math.hypot(-slopeX, -slopeY, 1.0);
  const nx = -slopeX / normalLen;
  const ny = -slopeY / normalLen;
  const nz = 1.0 / normalLen;

  // Dot product (cosine of incidence angle)
  const dot = nx * lx + ny * ly + nz * lz;
  
  // Neutral flat ground has dot ~ 0.707. Shade scale: -1 (deep shadow) to +1 (bright crest highlight)
  const shade = (dot - 0.7071) * 2.2;

  return {
    elevation: z,
    slopeX,
    slopeY,
    gradient,
    shade: Math.max(-1.0, Math.min(1.0, shade))
  };
}
