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

export type NewVehicleFamily =
  | 'passenger'
  | 'commercial'
  | 'heavy_trailer'
  | 'moto';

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
}

export type NewCommercialKind =
  | 'van_cargo_old'
  | 'van_modern'
  | 'camper'
  | 'minibus'
  | 'city_bus'
  | 'delivery_truck'
  | 'flatbed_truck'
  | 'dump_truck'
  | 'water_truck'
  | 'semi_tractor';

export type NewCabStyle =
  | 'cabover_vintage'
  | 'cabover_euro'
  | 'cabover_modern'
  | 'hooded_classic'
  | 'hooded_american_sleeper'
  | 'van_integral_flat'
  | 'van_semi_bonnet'
  | 'bus_highfloor'
  | 'bus_lowfloor'
  | 'bus_electric';

export interface NewCommercialVisualSpec {
  kind: NewCommercialKind;
  cabStyle: NewCabStyle;
  frontLamp: NewFrontLampStyle;
  rearLamp: NewRearLampStyle;
  grille: NewGrilleStyle;
  bumper: NewBumperStyle;
  /** Cab front-to-rear fraction of total length */
  cabFrontFrac: number;
  cabRearFrac: number;
  cabWFrac: number;
  /** Rear axles count: 1 (4x2), 2 (6x4/6x6), 3 (8x4) */
  rearAxles: 1 | 2 | 3;
  rearDual: boolean;
  frontAxleFrac: number;
  rearAxleFrac: number;
  bodyDeck?: 'corrugated' | 'wood_planks' | 'steel_ribbed' | 'reefer_box' | 'curtain' | 'tank_round' | 'tank_oval' | 'fifth_wheel' | 'passenger_salon' | 'camper_coach';
  hasSleeper?: boolean;
  hasWindFairing?: boolean;
  hasRoadTrainLights?: boolean;
  hasExhaustStacks?: boolean;
  hasSideDoor?: boolean;
  hasTailLift?: boolean;
  hasAcUnit?: boolean;
  acCount?: number;
  hasSkylights?: boolean;
  hasSolarPanels?: boolean;
  hasBikeRack?: boolean;
  hasAwning?: boolean;
  hasSprayBars?: boolean;
  hasBeacon?: boolean;
  accentHex?: string;
  stripeHex?: string;
  chromeTrim?: boolean;
  isElectric?: boolean;
  tireStyle: 'road' | 'heavy' | 'offroad';
  bayZone: EngineBayBounds['zone'];
  hingeSide: 'rear' | 'front';
  isTruckHood: boolean;
  isCabOver: boolean;
  headlightInset?: number;
  headlightYFrac?: number;
  taillightInset?: number;
  taillightYFrac?: number;
  hasFogLights?: boolean;
}

export type NewHeavyTrailerKind =
  | 'trailer_semi_flatbed'
  | 'trailer_semi_curtain'
  | 'trailer_semi_box'
  | 'trailer_semi_reefer'
  | 'trailer_semi_tanker'
  | 'trailer_semi_container'
  | 'trailer_semi_lowboy'
  | 'trailer_farm_2axle'
  | 'trailer_barrel'
  | 'trailer_vacuum'
  | 'tractor'
  | 'paver'
  | 'roller_tandem'
  | 'roller_sidewalk'
  | 'roller_pneumatic'
  | 'excavator_wheeled'
  | 'excavator_tracked';

export interface NewHeavyTrailerVisualSpec {
  kind: NewHeavyTrailerKind;
  era: 'soviet' | 'modern_eu' | 'modern_us' | 'modern_jp';
  accentHex: string;
  secondaryHex: string;
  axles: 1 | 2 | 3;
  dualTires: boolean;
  drawbarLength?: number;
  couplerOffset?: number;
  hitchOffset?: number;
  frontLamp?: NewFrontLampStyle;
  rearLamp?: NewRearLampStyle;
  hasCabGlass?: boolean;
  hasBeacon?: boolean;
  hasRoadTrainLights?: boolean;
  hasRamps?: boolean;
  hasReeferUnit?: boolean;
  containerColor?: string;
  tankBands?: number;
  drumCount?: 1 | 2;
  /** Tractor specific */
  supportsBladeAndBrush?: boolean;
  isNarrowBonnet?: boolean;
  hoodFrac?: number;
  /** Excavator / paver / roller specifics */
  boomColor?: string;
  hopperWidthFrac?: number;
  screedWidthFrac?: number;
  hasCanopyOnly?: boolean;
}

export type NewMotoKind =
  | 'classic'
  | 'sidecar'
  | 'sport'
  | 'chopper'
  | 'moped';

export interface NewMotoVisualSpec {
  kind: NewMotoKind;
  era: 'vintage' | 'classic_90s' | 'modern';
  accentHex: string;
  chromeLevel: 'high' | 'medium' | 'blackout';
  hasFairing?: boolean;
  hasWinglets?: boolean;
  hasWindshield?: boolean;
  hasSaddlebags?: boolean;
  hasPedals?: boolean;
  hasLuggageRack?: boolean;
  hasStepThrough?: boolean;
  dualExhaust?: boolean;
  dualDisc?: boolean;
  sidecarSide?: 1;
  sidecarDriven?: boolean;
  handlebarStyle: 'standard' | 'clipon' | 'ape' | 'cruiser_wide' | 'moped_narrow';
  tankStyle: 'teardrop' | 'sculpted_sport' | 'boxy_classic' | 'peanut' | 'underseat';
  lampStyle: 'round_chrome' | 'dual_projector' | 'slit_led' | 'moped_rect';
  tireStyle: 'road' | 'sport' | 'knobby' | 'thin';
  rearWheelW: number;
  frontWheelW: number;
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
  commercial?: NewCommercialVisualSpec;
  heavy?: NewHeavyTrailerVisualSpec;
  moto?: NewMotoVisualSpec;
}
