/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type {
  EngineBayBounds,
} from '../engineBlueprint';
import type {
  TurnSignalSoundType,
  TurnSignalType,
} from '../types';
import type {
  HeadlightBulbType,
  VehicleCategory,
  VehicleDiffLockCapabilities,
  VehicleOpticsMounts,
} from '../vehicleMasterRegistry';

export type NewVehicleFamily = 'passenger';

export type NewBodyClass =
  | 'sedan'
  | 'wagon'
  | 'hatch'
  | 'liftback'
  | 'micro'
  | 'coupe'
  | 'supercar'
  | 'muscle'
  | 'crossover'
  | 'suv'
  | 'box4x4'
  | 'pickup';

export type NewFrontLampStyle =
  | 'round_single'
  | 'round_twin'
  | 'rect_classic'
  | 'quad_rect'
  | 'euro_block'
  | 'swept_led'
  | 'razor_blade'
  | 'split_drl'
  | 'matrix_lux'
  | 'muscle_hidden'
  | 'muscle_halo'
  | 'c_clamp'
  | 'bug_eye'
  | 'slit_modern';

export type NewRearLampStyle =
  | 'classic_horiz'
  | 'classic_round_pair'
  | 'classic_vert'
  | 'euro_wrap'
  | 'modern_split_led'
  | 'full_lightbar'
  | 'quad_sport'
  | 'muscle_triple'
  | 'truck_vert'
  | 'micro_pod'
  | 'boomerang_led';

export type NewGrilleStyle =
  | 'chrome_bars'
  | 'chrome_waterfall'
  | 'black_mesh'
  | 'hex_sport'
  | 'split_kidney'
  | 'wide_slats'
  | 'minimal_retro'
  | 'closed_ev'
  | 'muscle_blackout'
  | 'offroad_winch'
  | 'truck_crossbar'
  | 'hd_chrome'
  | 'supercar_vents';

export type NewBumperStyle =
  | 'chrome_blade'
  | 'body_modern'
  | 'unpainted_90s'
  | 'cladding_offroad'
  | 'carbon_splitter'
  | 'steel_winch'
  | 'chrome_step'
  | 'aero_lip'
  | 'retro_pods';

export type NewHoodStyle =
  | 'clean'
  | 'power_dome'
  | 'twin_vents'
  | 'side_gills'
  | 'muscle_scoop'
  | 'shaker'
  | 'clamshell'
  | 'ribbed_classic'
  | 'aero_duct'
  | 'box_louvers'
  | 'center_spine'
  | 'rear_engine_deck';

export type NewRoofFeature =
  | 'clean'
  | 'sunroof'
  | 'panoramic'
  | 'rails'
  | 'rails_panoramic'
  | 'rack_vintage'
  | 'expedition_rack'
  | 'hd_markers'
  | 'contrast_roof'
  | 'targa_panel';

export type NewSpoilerStyle =
  | 'none'
  | 'lip'
  | 'ducktail'
  | 'hatch_wing'
  | 'rally_wing'
  | 'gt_wing'
  | 'active_aero'
  | 'muscle_pedestal';

export type NewExhaustStyle =
  | 'hidden'
  | 'single_left'
  | 'single_right'
  | 'dual'
  | 'dual_chrome'
  | 'quad'
  | 'center_twin'
  | 'side_exit';

export interface NewPassengerVisualSpec {
  bodyClass: NewBodyClass;
  doors: 2 | 4;
  frontLamp: NewFrontLampStyle;
  rearLamp: NewRearLampStyle;
  grille: NewGrilleStyle;
  bumper: NewBumperStyle;
  hood: NewHoodStyle;
  roof: NewRoofFeature;
  spoiler: NewSpoilerStyle;
  exhaust: NewExhaustStyle;
  chromeTrim: boolean;
  /** Nose/tail corner rounding (px) */
  noseRound: number;
  tailRound: number;
  /** Width taper fractions relative to halfW */
  noseWFrac: number;
  tailWFrac: number;
  waistPinch?: number;
  fenderFlare?: number;
  /** Cabin longitudinal fractions of halfL */
  wsFrontFrac: number;
  wsRearFrac: number;
  roofRearFrac: number;
  rearGlassFrac: number;
  /** Greenhouse lateral fractions of halfW */
  cabinWFrac: number;
  roofWFrac: number;
  /** Optional individual details */
  rearWiper?: boolean;
  archCladding?: boolean;
  woodPanels?: boolean;
  racingStripes?: 'none' | 'twin' | 'center' | 'offset';
  stripeColor?: string;
  spareOnTailgate?: boolean;
  snorkel?: boolean;
  bullbar?: boolean;
  rollbar?: boolean;
  bedLiner?: 'ribbed' | 'wood' | 'tonneau';
  dually?: boolean;
  antenna?: 'none' | 'whip_front' | 'whip_rear' | 'sharkfin';
  mirrorStyle?: 'round_chrome' | 'square_classic' | 'modern_body' | 'aero_carbon' | 'tow_extended';
  doorHandleStyle?: 'chrome' | 'flush' | 'black' | 'body';
  rearEngine?: boolean;
  midEngine?: boolean;
  isEv?: boolean;
  roofAccentHex?: string;
  /** Accent color for calipers, sport trims, tow hooks */
  accentHex?: string;
  /** Tire tread style */
  tireStyle: 'road' | 'sport' | 'offroad' | 'classic_thin' | 'heavy_dually';
  /** Engine bay override */
  bayZone?: EngineBayBounds['zone'];
  hingeSide?: 'rear' | 'front';
  isTransparentCover?: boolean;
  /** Exact headlight X inset from nose edge */
  headlightInset?: number;
  headlightYFrac?: number;
  taillightInset?: number;
  taillightYFrac?: number;
  hasFogLights?: boolean;
  hasChmsl?: boolean;
  runningBoards?: boolean;
  hoodTopIndicators?: boolean;
}

export interface NewVehicleBaseMeta {
  type: string;
  id: string;
  name: string;
  nameRu: string;
  brand: string;
  year: number;
  category: VehicleCategory;
  classType: string;
  descriptionRu: string;
  priceRub: number;
  width: number;
  length: number;
  wheelBase: number;
  mass: number;
  maxSpeed: number;
  reverseMaxSpeed: number;
  acceleration: number;
  brakingForce: number;
  friction: number;
  turnSpeed: number;
  maxSteerAngle: number;
  minSteerAngle: number;
  grip: number;
  driftGrip: number;
  powerHp: number;
  accelSec: number;
  displacementL: number;
  engineSpec: string;
  driveType: 'FWD' | 'RWD' | 'AWD';
  transmission: 'AUTO' | 'MANUAL';
  gearRatios: number[];
  finalDriveRatio: number;
  hasTransferCase: boolean;
  powertrainCategory: string;
  fuelType: 'ai92' | 'ai95' | 'diesel';
  fuelTypeLabel: string;
  tankCapacity: number;
  lpgCapacity: number;
  fuelCapOffset: { localFFrac: number; localRFrac: number; isTrailer: boolean };
  diffCapabilities: VehicleDiffLockCapabilities;
  bulbType: HeadlightBulbType;
  colorTemp: string;
  turnType: TurnSignalType;
  turnSound: TurnSignalSoundType | 'modern_soft_tick' | 'digital_chime' | 'heavy_truck_relay';
  hasMirrorRepeaters?: boolean;
  hasFenderRepeaters?: boolean;
  repeaterStyle?: 'fender_rect' | 'fender_round' | 'mirror_led' | 'side_marker';
  hasRoadTrainLights?: boolean;
  keyTier: 'classic' | 'flip' | 'smart' | 'display';
  availableColors: { name: string; hex: string; roofHex?: string }[];
  fluidTankCapacityL?: number;
  fluidTankType?: 'water' | 'fuel' | 'diesel' | 'oil' | 'coolant' | 'milk';
  drawbarLength?: number;
  couplerOffset?: number;
  hitchOffset?: number;
  hasHood?: boolean;
  hasTrunk?: boolean;
  hasDoors?: boolean;
  hasFrontBumper?: boolean;
  hasRearBumper?: boolean;
  hasFenders?: boolean;
  isTractorBonnet?: boolean;
  isTractorDoors?: boolean;
  specialPreset?: 'moto_sidecar' | 'motorcycle' | 'trailer' | 'semi_trailer';
  opticsOverride?: VehicleOpticsMounts;
}

export interface NewVehicleEntry {
  family: NewVehicleFamily;
  meta: NewVehicleBaseMeta;
  passenger?: NewPassengerVisualSpec;
}
