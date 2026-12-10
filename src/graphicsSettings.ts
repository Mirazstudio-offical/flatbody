/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import { DEFAULT_CONFIG, PerformanceConfig, GRAPHICS_PRESETS, GraphicsPresetId, detectGraphicsPreset, hasSavedPerformanceConfig, isMobileOrLowEndDevice, performanceConfig, savePerformanceConfig } from './performanceConfig';

/**
 * Single source of truth for the graphics settings screen (main menu and pause menu both render from this).
 * Every entry maps to a real code path: see performanceConfig.ts for what each key controls.
 */

type BoolKey = { [K in keyof PerformanceConfig]: PerformanceConfig[K] extends boolean ? K : never }[keyof PerformanceConfig];
type NumKey = { [K in keyof PerformanceConfig]: PerformanceConfig[K] extends number ? K : never }[keyof PerformanceConfig];

export type GfxItem =
  | { kind: 'tg'; key: BoolKey; label: string }
  | { kind: 'sld'; key: NumKey; label: string; min: number; max: number; step: number; fmt: (v: number) => string }
  | { kind: 'seg'; key: NumKey; label: string; options: { v: number; label: string }[] };

export interface GfxGroup {
  title: string;
  items: GfxItem[];
}

const pct = (v: number) => Math.round(v * 100) + '%';
const pct100 = (v: number) => v + '%';
const countOrAll = (max: number) => (v: number) => (v >= max ? 'Все' : String(v));

export const GFX_GROUPS: GfxGroup[] = [
  {
    title: 'Изображение и разрешение',
    items: [
      { kind: 'seg', key: 'renderScale', label: 'Масштаб рендера',
        options: [{ v: 0.5, label: '50%' }, { v: 0.67, label: '67%' }, { v: 0.75, label: '75%' }, { v: 0.85, label: '85%' }, { v: 1, label: '100%' }] },
      { kind: 'tg', key: 'hiDpi', label: 'Чёткость на HiDPI-экранах (Retina 2x)' },
      { kind: 'tg', key: 'imageSmoothing', label: 'Билинейная фильтрация спрайтов' },
      { kind: 'tg', key: 'lowQualityRendering', label: 'Упрощённая геометрия объектов' },
      { kind: 'tg', key: 'enableBalconyDetails', label: 'Детализация балконов и фасадов' },
      { kind: 'tg', key: 'enableMinimap', label: 'Мини-карта' },
      { kind: 'seg', key: 'minimapUpdateMs', label: 'Частота обновления мини-карты',
        options: [{ v: 0, label: 'Каждый кадр' }, { v: 100, label: '100 мс' }, { v: 250, label: '250 мс' }, { v: 500, label: '500 мс' }] },
    ],
  },
  {
    title: 'Детальные настройки теней',
    items: [
      { kind: 'tg', key: 'enableShadows', label: 'Глобальные 3D-тени от солнца и луны' },
      { kind: 'seg', key: 'shadowResolutionScale', label: 'Разрешение буфера теней',
        options: [{ v: 0.5, label: '50%' }, { v: 0.75, label: '75%' }, { v: 1, label: '100%' }] },
      { kind: 'sld', key: 'shadowIntensity', label: 'Плотность (темнота) теней', min: 20, max: 140, step: 5, fmt: pct100 },
      { kind: 'sld', key: 'shadowLengthScale', label: 'Масштаб длины 3D-теней', min: 50, max: 160, step: 5, fmt: pct100 },
      { kind: 'sld', key: 'shadowSoftness', label: 'Мягкость полутеней (пенумбра)', min: 0, max: 100, step: 5, fmt: pct100 },
      { kind: 'tg', key: 'enableBuildingShadows', label: 'Экструдированные 3D-тени зданий' },
      { kind: 'tg', key: 'enableRooftopShadows', label: 'Тени крыш (парапеты, вентиляция, трубы)' },
      { kind: 'tg', key: 'enableTreeShadows', label: 'Ботанические тени крон и стволов деревьев' },
      { kind: 'tg', key: 'enableVehicleShadows', label: 'Тени кузовов автомобилей и прицепов' },
      { kind: 'tg', key: 'enableVehicleDetailShadows', label: 'Детальные тени авто (колёса, зеркала, стойки)' },
      { kind: 'tg', key: 'enablePedestrianShadows', label: 'Скелетные тени пешеходов и животных' },
      { kind: 'tg', key: 'enablePropShadows', label: 'Тени столбов, отбойников, ЖД и АЗС' },
      { kind: 'tg', key: 'enableMicroShadows', label: 'Микро-тени предметов, мусора и насыпей' },
      { kind: 'tg', key: 'enableCloudShadows', label: 'Дрейфующие тени облаков на земле' },
    ],
  },
  {
    title: 'Динамическое освещение и оптика',
    items: [
      { kind: 'tg', key: 'enableDynamicLighting', label: 'Динамическая карта света (фары, фонари, окна)' },
      { kind: 'seg', key: 'headlightQuality', label: 'Оптика фар автомобилей',
        options: [{ v: 1, label: 'Стандарт' }, { v: 2, label: 'ECE R112 + ПТФ' }] },
      { kind: 'tg', key: 'enableAdditiveGlow', label: 'Аддитивное свечение линз и блики на асфальте' },
      { kind: 'tg', key: 'enableHeadlightGlare', label: 'Ослепление и анаморфные блики встречных фар' },
      { kind: 'tg', key: 'enableSoftShadowBlur', label: 'Мягкий ореол источников света (shadowBlur)' },
    ],
  },
  {
    title: 'Шейдеры постобработки и цвета (WebGL2)',
    items: [
      { kind: 'tg', key: 'enableGpuPostFx', label: 'Шейдерный конвейер кадра (WebGL2 Post-FX)' },
      { kind: 'tg', key: 'gpuAntiAlias', label: 'Сглаживание граней (FXAA 3.11)' },
      { kind: 'tg', key: 'gpuBicubicUpscale', label: 'Бикубический апскейл (Catmull-Rom 5-tap)' },
      { kind: 'sld', key: 'gpuSharpness', label: 'Адаптивная резкость (AMD CAS)', min: 0, max: 100, step: 5, fmt: pct100 },
      { kind: 'sld', key: 'gpuBloom', label: 'Оптическое свечение (Dual-Kawase HDR Bloom)', min: 0, max: 100, step: 5, fmt: pct100 },
      { kind: 'sld', key: 'gpuBloomRadius', label: 'Радиус рассеивания свечения (Bloom)', min: 50, max: 150, step: 5, fmt: pct100 },
      { kind: 'sld', key: 'gpuRelief', label: 'Нормал-рельеф поверхностей от солнца и фар', min: 0, max: 100, step: 5, fmt: pct100 },
      { kind: 'sld', key: 'gpuGi', label: 'Непрямое освещение (GI bounce light)', min: 0, max: 100, step: 5, fmt: pct100 },
      { kind: 'sld', key: 'gpuClarity', label: 'Локальный микроконтраст и глубина (Clarity)', min: 0, max: 100, step: 5, fmt: pct100 },
      { kind: 'sld', key: 'gpuGrading', label: 'Кинематографическая тон-кривая (ACES Filmic)', min: 0, max: 100, step: 5, fmt: pct100 },
      { kind: 'sld', key: 'gpuExposure', label: 'Экспозиция шейдера', min: 50, max: 150, step: 5, fmt: pct100 },
      { kind: 'sld', key: 'gpuContrast', label: 'Контрастность шейдера', min: 50, max: 150, step: 5, fmt: pct100 },
      { kind: 'sld', key: 'gpuSaturation', label: 'Насыщенность цвета', min: 0, max: 150, step: 5, fmt: pct100 },
      { kind: 'sld', key: 'gpuVignette', label: 'Оптическая виньетка объектива', min: 0, max: 100, step: 5, fmt: pct100 },
      { kind: 'sld', key: 'gpuChromatic', label: 'Хроматическая аберрация краёв линзы', min: 0, max: 100, step: 5, fmt: pct100 },
      { kind: 'sld', key: 'gpuGrain', label: 'Плёночное зерно (Film Grain)', min: 0, max: 100, step: 5, fmt: pct100 },
    ],
  },
  {
    title: 'Шейдеры воды, огня и атмосферы (WebGL2)',
    items: [
      { kind: 'sld', key: 'gpuWaterShader', label: 'Шейдер воды (рефракция, Френель, блики солнца)', min: 0, max: 100, step: 5, fmt: pct100 },
      { kind: 'sld', key: 'gpuWaterWakes', label: 'Гидродинамические волны Кельвина и пена на воде', min: 0, max: 100, step: 5, fmt: pct100 },
      { kind: 'sld', key: 'gpuWet', label: 'Шейдер мокрого асфальта и зеркальных луж', min: 0, max: 100, step: 5, fmt: pct100 },
      { kind: 'sld', key: 'gpuFogScattering', label: 'Объёмное рассеивание света в тумане и дожде', min: 0, max: 150, step: 5, fmt: pct100 },
      { kind: 'tg', key: 'enableGpuFireShader', label: 'Волюметрический шейдер пламени (Blackbody FBM)' },
      { kind: 'seg', key: 'gpuFireScale', label: 'Разрешение волюметрического шейдера огня',
        options: [{ v: 0.5, label: '50%' }, { v: 0.75, label: '75%' }, { v: 1, label: '100%' }] },
      { kind: 'sld', key: 'gpuFireSmoke', label: 'Густота пиролизного дыма в шейдере огня', min: 0, max: 150, step: 5, fmt: pct100 },
      { kind: 'sld', key: 'gpuHeatShimmer', label: 'Термическое преломление воздуха (мираж от огня)', min: 0, max: 150, step: 5, fmt: pct100 },
      { kind: 'sld', key: 'gpuFireLighting', label: '3D-рельеф и отсветы пламени на объектах', min: 0, max: 150, step: 5, fmt: pct100 },
    ],
  },
  {
    title: 'Жидкости и отражения',
    items: [
      { kind: 'tg', key: 'enableLiquidReflections', label: 'Отражения неба и солнца на лужах и разливах' },
      { kind: 'sld', key: 'liquidReflectionStrength', label: 'Яркость отражений на жидкостях', min: 0, max: 100, step: 5, fmt: v => v + '%' },
      { kind: 'sld', key: 'liquidReflectionLimit', label: 'Лимит отражающих поверхностей в кадре', min: 0, max: 600, step: 25, fmt: countOrAll(600) },
      { kind: 'tg', key: 'enableLiquidShadows', label: 'Преломление теней на поверхностях жидкостей' },
      { kind: 'sld', key: 'liquidShadowStrength', label: 'Глубина теней на жидкостях', min: 0, max: 100, step: 5, fmt: v => v + '%' },
    ],
  },
  {
    title: 'Дальность прорисовки и трафик',
    items: [
      { kind: 'seg', key: 'drawDistance', label: 'Дальность прорисовки мира',
        options: [{ v: 0.6, label: '60%' }, { v: 0.7, label: '70%' }, { v: 0.85, label: '85%' }, { v: 1, label: '100%' }, { v: 1.3, label: '130%' }] },
      { kind: 'sld', key: 'maxVisiblePedestrians', label: 'Пешеходов в кадре', min: 20, max: 200, step: 10, fmt: countOrAll(200) },
      { kind: 'sld', key: 'maxVisibleVehicles', label: 'Машин в кадре', min: 10, max: 150, step: 5, fmt: countOrAll(150) },
      { kind: 'sld', key: 'maxVisibleTrees', label: 'Деревьев в кадре', min: 100, max: 3000, step: 100, fmt: countOrAll(3000) },
      { kind: 'sld', key: 'maxVisibleProps', label: 'Уличных объектов в кадре', min: 100, max: 3000, step: 100, fmt: countOrAll(3000) },
      { kind: 'sld', key: 'maxVehicles', label: 'Машин в трафике (симуляция)', min: 5, max: 45, step: 1, fmt: v => String(v) },
    ],
  },
  {
    title: 'Следы, пятна и частицы',
    items: [
      { kind: 'sld', key: 'skidMarksLimit', label: 'Следы протектора и юза шин', min: 200, max: 5000, step: 100, fmt: countOrAll(5000) },
      { kind: 'sld', key: 'stainsLimit', label: 'Пятна технических жидкостей и песка', min: 100, max: 2000, step: 50, fmt: countOrAll(2000) },
      { kind: 'sld', key: 'puddlesLimit', label: 'Дождевые и талые лужи', min: 50, max: 1000, step: 25, fmt: countOrAll(1000) },
      { kind: 'sld', key: 'litterLimit', label: 'Уличный мусор, листва и осколки', min: 20, max: 500, step: 10, fmt: countOrAll(500) },
      { kind: 'sld', key: 'renderParticleLimit', label: 'Частиц дыма и искр в кадре', min: 50, max: 600, step: 25, fmt: countOrAll(600) },
      { kind: 'sld', key: 'particleLimit', label: 'Частиц в физической симуляции', min: 100, max: 600, step: 50, fmt: v => String(v) },
      { kind: 'sld', key: 'rainDensity', label: 'Плотность осадков (дождь и снег)', min: 10, max: 100, step: 5, fmt: v => v + '%' },
    ],
  },
  {
    title: 'Атмосфера и обратная связь',
    items: [
      { kind: 'tg', key: 'enableDynamicGrass', label: 'Живая трава и цветы на ветру (высокая нагрузка)' },
      { kind: 'tg', key: 'enableRainDroplets', label: 'Капли дождя, круги на воде и снежинки' },
      { kind: 'tg', key: 'enableBirds', label: 'Птицы в небе и на земле' },
      { kind: 'tg', key: 'enableAnimals', label: 'Животные в лесах, полях и городе' },
      { kind: 'tg', key: 'enableScreenShake', label: 'Инерционная тряска камеры при ударах' },
      { kind: 'tg', key: 'enableCameraJitter', label: 'Физиологический тремор камеры (холод, шок)' },
      { kind: 'tg', key: 'enableScreenEffects', label: 'Диегетические эффекты зрения (кровь, иней, шок)' },
      { kind: 'tg', key: 'enableSpeechBubbles', label: 'Речевые реплики над персонажами' },
      { kind: 'tg', key: 'enableNameTags', label: 'Имена игроков в мультиплеере' },
    ],
  },
];

/** Number of individually tunable graphics controls (for UI copy and tests). */
export const GFX_CONTROL_COUNT = GFX_GROUPS.reduce((n, g) => n + g.items.length, 0);

export interface GraphicsBenchmark {
  canvasPathsPerMs: number;
  webglPixelsPerMs: number;
  webgl2: boolean;
  hardwareConcurrency: number;
  deviceMemoryGb: number;
  devicePixelRatio: number;
  viewportPixels: number;
  mobile: boolean;
}

export interface GraphicsAutoTuneResult {
  benchmark: GraphicsBenchmark;
  cpuCapacity: number;
  gpuCapacity: number;
  settingsCount: number;
}

/** Calibrated on the shader benchmark below: ~0.65M px/ms is an AMD Radeon integrated GPU, a strong discrete GPU is >10M. */
const GPU_BENCH_MIN_PX_PER_MS = 100_000;
const GPU_BENCH_MAX_PX_PER_MS = 15_000_000;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const lerp = (from: number, to: number, t: number) => from + (to - from) * t;
const roundTo = (value: number, step: number) => Math.round(value / step) * step;

function logCapacity(value: number, minimum: number, maximum: number): number {
  if (value <= minimum) return 0;
  if (value >= maximum) return 1;
  return Math.log(value / minimum) / Math.log(maximum / minimum);
}

/** Builds a complete, device-specific config from measured browser and hardware capabilities. */
export function buildAutoTunedConfig(benchmark: GraphicsBenchmark): {
  config: PerformanceConfig;
  cpuCapacity: number;
  gpuCapacity: number;
} {
  const coreCapacity = clamp((benchmark.hardwareConcurrency - 2) / 10, 0, 1);
  const memoryCapacity = clamp((benchmark.deviceMemoryGb - 2) / 14, 0, 1);
  const cpuCapacity = clamp(
    logCapacity(benchmark.canvasPathsPerMs, 35, 900) * 0.65 + coreCapacity * 0.25 + memoryCapacity * 0.1,
    0.15,
    1
  );
  const gpuCapacity = benchmark.webgl2
    ? clamp(logCapacity(benchmark.webglPixelsPerMs, GPU_BENCH_MIN_PX_PER_MS, GPU_BENCH_MAX_PX_PER_MS) * 0.8 + memoryCapacity * 0.2, 0.15, 1)
    : 0.15;
  const config: PerformanceConfig = { ...DEFAULT_CONFIG };
  const cpu = cpuCapacity;
  const gpu = gpuCapacity;
  // Draw lists and visible counts are bound by whichever of CPU and GPU is weaker.
  const perf = Math.min(cpu, gpu);
  // Feature tiers: weak integrated GPUs stay on Medium-like features, heavy shaders need a real GPU.
  const mid = gpu >= 0.4;
  const strong = gpu >= 0.6;

  config.maxVehicles = roundTo(lerp(22, 36, cpu), 1);
  config.nearbyVehiclesTarget = roundTo(lerp(8, 12, cpu), 1);
  config.maxActivePedestrians = roundTo(lerp(80, 150, cpu), 5);
  config.maxActiveAnimals = roundTo(lerp(52, 72, cpu), 2);

  config.renderScale = gpu >= 0.58 ? 1 : gpu >= 0.3 ? 0.85 : 0.75;
  const maxMobileDpr = benchmark.mobile ? 1.5 : 2;
  const effectiveDpr = Math.min(benchmark.devicePixelRatio || 1, maxMobileDpr);
  const fullResolutionPixels = benchmark.viewportPixels * effectiveDpr * effectiveDpr;
  const pixelBudget = 1_000_000 + gpu * 7_500_000;
  config.hiDpi = effectiveDpr > 1 && gpu >= 0.5 && fullResolutionPixels <= pixelBudget;
  config.imageSmoothing = true;
  config.minimapUpdateMs = cpu >= 0.78 ? 66 : cpu >= 0.5 ? 150 : 250;

  config.shadowResolutionScale = gpu >= 0.78 ? 1 : gpu >= 0.45 ? 0.75 : 0.5;
  config.shadowIntensity = roundTo(lerp(90, 110, gpu), 5);
  config.shadowLengthScale = roundTo(lerp(95, 105, gpu), 5);
  config.shadowSoftness = roundTo(lerp(45, 80, gpu), 5);
  config.enableShadows = true;
  config.enableBuildingShadows = true;
  config.enableRooftopShadows = strong;
  config.enableTreeShadows = true;
  config.enableVehicleShadows = true;
  config.enableVehicleDetailShadows = strong;
  config.enablePedestrianShadows = strong;
  config.enablePropShadows = strong;
  config.enableMicroShadows = strong;
  config.enableDynamicLighting = true;
  config.headlightQuality = gpu >= 0.72 ? 2 : 1;
  config.enableAdditiveGlow = true;
  config.enableHeadlightGlare = gpu >= 0.68;

  config.drawDistance = lerp(0.85, 1.1, perf);
  config.maxVisiblePedestrians = roundTo(lerp(80, 180, perf), 10);
  config.maxVisibleVehicles = roundTo(lerp(65, 130, perf), 5);
  config.maxVisibleTrees = roundTo(lerp(650, 2000, perf), 100);
  config.maxVisibleProps = roundTo(lerp(700, 2000, perf), 100);
  config.skidMarksLimit = roundTo(lerp(1200, 3500, perf), 100);
  config.stainsLimit = roundTo(lerp(450, 1500, perf), 50);
  config.puddlesLimit = roundTo(lerp(220, 800, gpu), 25);
  config.litterLimit = roundTo(lerp(120, 400, perf), 10);
  config.renderParticleLimit = roundTo(lerp(240, 500, gpu), 25);
  config.particleLimit = roundTo(lerp(240, 450, cpu), 50);
  config.rainDensity = roundTo(lerp(65, 100, gpu), 5);

  config.enableBirds = true;
  config.enableAnimals = true;
  config.enableCloudShadows = true;
  config.enableDynamicGrass = strong;
  config.enableSoftShadowBlur = false;
  config.enableScreenShake = true;
  config.enableCameraJitter = true;
  config.enableScreenEffects = true;
  config.enableSpeechBubbles = true;
  config.enableNameTags = true;

  config.enableLiquidReflections = mid;
  config.liquidReflectionStrength = roundTo(lerp(55, 80, gpu), 5);
  config.liquidReflectionLimit = roundTo(lerp(120, 350, gpu), 25);
  config.enableLiquidShadows = strong;
  config.liquidShadowStrength = roundTo(lerp(45, 70, gpu), 5);

  config.enableGpuPostFx = benchmark.webgl2 && strong;
  config.gpuBloom = roundTo(lerp(25, 35, gpu), 5);
  config.gpuBloomRadius = roundTo(lerp(85, 120, gpu), 5);
  config.gpuGrading = roundTo(lerp(10, 20, gpu), 5);
  config.gpuClarity = 0;
  config.gpuRelief = roundTo(lerp(30, 45, gpu), 5);
  config.gpuSharpness = roundTo(lerp(15, 20, gpu), 5);
  config.gpuVignette = 0;
  config.gpuGrain = 0;
  config.gpuChromatic = 0;
  config.gpuAntiAlias = config.enableGpuPostFx;
  config.gpuBicubicUpscale = config.renderScale < 1;
  config.gpuGi = roundTo(lerp(35, 55, gpu), 5);
  config.gpuWet = roundTo(lerp(50, 75, gpu), 5);
  config.gpuWaterShader = roundTo(lerp(75, 100, gpu), 5);
  config.gpuWaterWakes = roundTo(lerp(70, 100, gpu), 5);
  config.gpuHeatShimmer = roundTo(lerp(70, 115, gpu), 5);
  config.gpuFireLighting = roundTo(lerp(80, 115, gpu), 5);
  config.gpuFogScattering = roundTo(lerp(75, 110, gpu), 5);
  config.gpuExposure = 100;
  config.gpuContrast = 100;
  config.gpuSaturation = roundTo(lerp(100, 105, gpu), 5);
  config.enableGpuFireShader = benchmark.webgl2 && gpu >= 0.5;
  config.gpuFireScale = gpu >= 0.82 ? 1 : 0.75;
  config.gpuFireSmoke = roundTo(lerp(75, 115, gpu), 5);

  return { config, cpuCapacity, gpuCapacity };
}

/**
 * Fragment-bound benchmark: a full-screen ALU-heavy shader, so integrated GPUs score far below discrete ones
 * (a plain clear() costs almost nothing and made every device look like a high-end one).
 */
function measureWebGl2(): { available: boolean; pixelsPerMs: number } {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const gl = canvas.getContext('webgl2', { antialias: false, powerPreference: 'high-performance' });
  if (!gl) return { available: false, pixelsPerMs: 0 };

  const vs = `#version 300 es
void main() { vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
  const fs = `#version 300 es
precision highp float;
uniform float t;
out vec4 o;
void main() {
  vec2 p = gl_FragCoord.xy * 0.01;
  float a = 0.0;
  for (int i = 0; i < 48; i++) {
    p = vec2(sin(p.y * 1.7 + t) + p.x * 0.3, cos(p.x * 1.3 - t) + p.y * 0.3);
    a += length(p) * 0.02;
  }
  o = vec4(fract(a), 0.3, 0.5, 1.0);
}`;
  const compile = (type: number, src: string) => {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    return shader;
  };
  const program = gl.createProgram()!;
  gl.attachShader(program, compile(gl.VERTEX_SHADER, vs));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return { available: true, pixelsPerMs: GPU_BENCH_MIN_PX_PER_MS };
  }
  gl.useProgram(program);
  const timeLoc = gl.getUniformLocation(program, 't');
  const sink = new Uint8Array(4);
  const run = (passes: number) => {
    const start = performance.now();
    for (let i = 0; i < passes; i++) {
      gl.uniform1f(timeLoc, i * 0.1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    // readPixels forces the GPU to finish, unlike gl.finish() which browsers may treat as a no-op.
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sink);
    return Math.max(0.05, performance.now() - start);
  };

  run(2);
  const passes = 12;
  const rates: number[] = [];
  for (let k = 0; k < 3; k++) rates.push((canvas.width * canvas.height * passes) / run(passes));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  rates.sort((a, b) => a - b);
  return { available: true, pixelsPerMs: rates[1] };
}

/** Benchmarks this browser/device and applies a complete individually calculated config. */
export async function autoTuneGraphics(): Promise<GraphicsAutoTuneResult> {
  if (typeof document === 'undefined' || typeof navigator === 'undefined' || typeof window === 'undefined') {
    throw new Error('Автонастройка графики доступна только в браузере');
  }

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 144;
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) throw new Error('Браузер не смог создать Canvas 2D-контекст');

  for (let i = 0; i < 150; i++) {
    context.beginPath();
    context.arc(i % canvas.width, (i * 3) % canvas.height, 3, 0, Math.PI * 2);
    context.fill();
  }
  const rounds = 6;
  const pathsPerRound = 350;
  let canvasElapsed = 0;
  for (let round = 0; round < rounds; round++) {
    const start = performance.now();
    for (let i = 0; i < pathsPerRound; i++) {
      const x = (i * 37 + round * 13) % canvas.width;
      const y = (i * 61 + round * 7) % canvas.height;
      context.beginPath();
      context.arc(x, y, 2 + (i % 4), 0, Math.PI * 2);
      context.fillStyle = i % 2 ? '#a8782d' : '#64748b';
      context.fill();
    }
    canvasElapsed += performance.now() - start;
    await new Promise<void>(resolve => window.requestAnimationFrame(() => resolve()));
  }

  const webgl = measureWebGl2();
  const nav = navigator as Navigator & { deviceMemory?: number };
  const mobile = isMobileOrLowEndDevice();
  const benchmark: GraphicsBenchmark = {
    canvasPathsPerMs: (rounds * pathsPerRound) / Math.max(0.1, canvasElapsed),
    webglPixelsPerMs: webgl.pixelsPerMs,
    webgl2: webgl.available,
    hardwareConcurrency: nav.hardwareConcurrency || 4,
    deviceMemoryGb: nav.deviceMemory || (mobile ? 4 : 8),
    devicePixelRatio: window.devicePixelRatio || 1,
    viewportPixels: window.innerWidth * window.innerHeight,
    mobile,
  };
  const tuned = buildAutoTunedConfig(benchmark);
  writeGfxPatch(tuned.config);
  const result: GraphicsAutoTuneResult = {
    benchmark,
    cpuCapacity: tuned.cpuCapacity,
    gpuCapacity: tuned.gpuCapacity,
    settingsCount: Object.keys(tuned.config).length,
  };
  setGraphicsMode('auto', describeAutoTune(result));
  return result;
}

const MODE_KEY = 'city_sim_gfx_mode_v1';

/** 'auto' while the current config is the device-tuned one; any manual change switches it to 'manual'. */
export function getGraphicsMode(): { mode: 'auto' | 'manual'; summary: string } {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(MODE_KEY) : null;
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.mode === 'auto') return { mode: 'auto', summary: String(parsed.summary || '') };
    }
  } catch {
    // corrupted value: treat as manual
  }
  return { mode: 'manual', summary: '' };
}

function setGraphicsMode(mode: 'auto' | 'manual', summary = '') {
  try {
    localStorage.setItem(MODE_KEY, JSON.stringify({ mode, summary }));
  } catch {
    // storage unavailable
  }
}

export function describeAutoTune(r: GraphicsAutoTuneResult): string {
  return `Подобрано под устройство: Canvas ${Math.round(r.cpuCapacity * 100)}%, WebGL ${Math.round(r.gpuCapacity * 100)}%.`;
}

/** Value for the preset selector: 'auto' while auto mode is active, else the matching preset (null = custom). */
export function getActiveGfxPreset(cfg: PerformanceConfig): GfxPresetChoice | null {
  return getGraphicsMode().mode === 'auto' ? 'auto' : detectGraphicsPreset(cfg);
}

/**
 * First launch only: with no saved graphics settings and no recorded mode, measure the device once
 * and apply the result. Players who already touched graphics are never overwritten.
 */
export async function autoTuneGraphicsOnFirstRun(): Promise<GraphicsAutoTuneResult | null> {
  if (typeof window === 'undefined' || hasSavedPerformanceConfig()) return null;
  try {
    if (localStorage.getItem(MODE_KEY) !== null) return null;
    // Claim the slot first so a crash or reload mid-benchmark cannot re-run it every launch
    setGraphicsMode('manual');
    return await autoTuneGraphics();
  } catch (error) {
    console.error('First-run graphics auto-tune failed', error);
    return null;
  }
}

/** Writes a patch to the live config, persists it, and tells the game to re-apply canvas sizing. */
export function applyGfxPatch(patch: Partial<PerformanceConfig>) {
  setGraphicsMode('manual');
  writeGfxPatch(patch);
}

function writeGfxPatch(patch: Partial<PerformanceConfig>) {
  Object.assign(performanceConfig, patch);
  savePerformanceConfig(performanceConfig);
  if ('renderScale' in patch || 'hiDpi' in patch || 'shadowResolutionScale' in patch) {
    // App listens to resize and rebuilds the backing store with the new scale
    window.dispatchEvent(new Event('resize'));
  }
}

export function applyGfxPreset(id: GraphicsPresetId) {
  applyGfxPatch({ ...DEFAULT_CONFIG, ...GRAPHICS_PRESETS[id] });
}

export type GfxPresetChoice = GraphicsPresetId | 'auto';

export const GFX_PRESET_OPTIONS: { v: GfxPresetChoice; label: string }[] = [
  { v: 'auto', label: 'Авто' },
  { v: 'low', label: 'Низкие' },
  { v: 'medium', label: 'Средние' },
  { v: 'high', label: 'Высокие' },
  { v: 'ultra', label: 'Ультра' },
];
