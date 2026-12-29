/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
/**
 * GpuPostFx — WebGL2 post-processing layer for the Canvas 2D game view.
 *
 * The game keeps drawing into its 2D canvas (the "source"). Every frame this module uploads that canvas as a
 * texture and runs a chain of fragment-shader passes into a second, transparent-to-input canvas (the "target")
 * placed on top of it:
 *
 *   1. bloom      dual-Kawase down/up chain over a thresholded copy of the frame (headlights, neon, fire)
 *   2. blur       small blurred copy used for local contrast ("clarity") and depth in shadows
 *   3. composite  bicubic upscale, CAS sharpening, sun-driven relief shading, clarity, bloom add, ACES tone curve,
 *                 time-of-day / weather colour grading, haze, vignette, chromatic fringe, film grain
 *   4. final      FXAA (or plain copy) to the screen
 *
 * If WebGL2 is unavailable or the context is lost, `available` becomes false and the game keeps showing the
 * untouched 2D canvas, so nothing here is ever required for the game to run.
 */

import { getCurrentSunShadowState } from '../shadowSystem';
import { isSoftwareWebGL } from './webglUtils';

export interface PostFxSettings {
  bloom: number;           // 0..100
  bloomRadius?: number;    // 50..150 (%)
  grading: number;         // 0..100 colour grading + tone curve strength
  clarity: number;         // 0..100 local contrast / depth in dark gaps
  relief: number;          // 0..100 sun-driven micro relief shading
  sharpness: number;       // 0..100 CAS sharpening
  vignette: number;        // 0..100
  grain: number;           // 0..100
  chromatic: number;       // 0..100 lens colour fringing at the screen edges
  antiAlias: boolean;      // FXAA
  bicubicUpscale?: boolean;// 5-tap Catmull-Rom bicubic upscale
  gi: number;              // 0..100 bounce light + glow of lights in fog
  wet: number;             // 0..100 wet asphalt sheen in rain
  waterShader?: number;    // 0..100 GPU water optical shader strength
  waterWakes?: number;     // 0..100 GPU hydrodynamic wakes & whitewater foam
  heatShimmer?: number;    // 0..150 Thermal refractive heat haze above fires
  fireLighting?: number;   // 0..150 3D normal relief & warm bounce from fires
  fogScattering?: number;  // 0..150 Atmospheric Mie scattering in fog/rain
  exposure?: number;       // 50..150 (%)
  contrast?: number;       // 50..150 (%)
  saturation?: number;     // 0..150 (%)
}

import type { PostFxWaterWake } from '../riverSystem';
import { RIVER_WAYPOINTS } from '../riverSystem';

// The river channel used by the GPU water shader is generated from RIVER_WAYPOINTS (single source of truth),
// so the shader flow field can never drift out of sync with the Canvas river geometry and gameplay physics.
// The GLSL binary search below does 6 steps, which covers up to 64 waypoints.
const RIVER_WP_COUNT = RIVER_WAYPOINTS.length;
const RIVER_WP_GLSL = RIVER_WAYPOINTS
  .map(w => `  vec4(${w.x.toFixed(1)}, ${w.y.toFixed(1)}, ${w.width.toFixed(1)}, ${w.currentSpeed.toFixed(1)})`)
  .join(',\n');

export interface PostFxFireSource {
  x: number;         // World X (px)
  y: number;         // World Y (px)
  radius: number;    // World radius of fire core (px)
  intensity: number; // 0..1+ combustion intensity
  windVx: number;    // World wind + slipstream X (px/s)
  windVy: number;    // World wind + slipstream Y (px/s)
}

export interface PostFxFrame {
  hour: number;             // 0..24 time of day
  weather: string;          // WeatherType
  cameraAngle: number;      // radians, same convention as the renderer
  cameraX?: number;         // world X of camera center
  cameraY?: number;         // world Y of camera center
  cameraZoom?: number;      // camera zoom factor
  isFreezing?: boolean;     // true when water is frozen into ice
  freezeProgress?: number;  // 0 (liquid) -> 0.5 (thin crust) -> 1 (solid ice)
  windVx?: number;          // ambient wind X velocity (px/s)
  windVy?: number;          // ambient wind Y velocity (px/s)
  riverFlowVx?: number;     // local river flow X velocity near camera (px/s)
  riverFlowVy?: number;     // local river flow Y velocity near camera (px/s)
  timeSec: number;          // wall-clock seconds, drives grain & water waves
  dt: number;               // frame delta in seconds, for parameter smoothing
  sunrise?: number;
  sunset?: number;
  season?: string;
  hasResidualWetness?: boolean;
  surfaceWetness?: number;  // 0..1 persistent asphalt wetness film
  soilMoisture?: number;    // 0..1 persistent offroad dirt/mud saturation
  snowCover?: number;       // 0..1 accumulated ground snow depth
  roadSnowCover?: number;   // 0..1 accumulated road snow cover
  slushLevel?: number;      // 0..1 first-snow wet slush on roads
  roadIceLevel?: number;    // 0..1 real black/glaze ice film on asphalt
  lightmap?: HTMLCanvasElement | null; // darkness layer (alpha = dark), null when the frame had none
  lightColor?: HTMLCanvasElement | null; // accumulated RGB light color map masked by D_env
  materialMap?: HTMLCanvasElement | null; // exact G-buffer material ID & fluid thickness map
  fires?: PostFxFireSource[];          // active world-space fire sources for heat haze & normal relief lighting
  wakes?: PostFxWaterWake[];           // active world-space water wakes & ripples for direct GPU wave/foam simulation
}

const VS = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const FS_DOWN = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
uniform sampler2D uTex;
uniform vec2 uTexel;     // texel size of the source texture
uniform float uThreshold;// < 0 disables the bright pass
uniform float uKnee;
void main() {
  vec4 s = texture(uTex, vUv) * 4.0;
  s += texture(uTex, vUv + uTexel * vec2(-1.0, -1.0));
  s += texture(uTex, vUv + uTexel * vec2( 1.0, -1.0));
  s += texture(uTex, vUv + uTexel * vec2(-1.0,  1.0));
  s += texture(uTex, vUv + uTexel * vec2( 1.0,  1.0));
  vec3 c = s.rgb / 8.0;
  if (uThreshold >= 0.0) {
    float l = max(c.r, max(c.g, c.b));
    float w = smoothstep(uThreshold, uThreshold + uKnee, l);
    c *= w;
  }
  o = vec4(c, 1.0);
}`;

const FS_UP = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
uniform sampler2D uTex;
uniform vec2 uTexel;     // texel size of the (smaller) source texture
uniform float uScale;
void main() {
  vec2 t = uTexel * 0.5;
  vec3 s = texture(uTex, vUv + vec2(-t.x * 2.0, 0.0)).rgb;
  s += texture(uTex, vUv + vec2(-t.x,  t.y)).rgb * 2.0;
  s += texture(uTex, vUv + vec2(0.0,  t.y * 2.0)).rgb;
  s += texture(uTex, vUv + vec2( t.x,  t.y)).rgb * 2.0;
  s += texture(uTex, vUv + vec2( t.x * 2.0, 0.0)).rgb;
  s += texture(uTex, vUv + vec2( t.x, -t.y)).rgb * 2.0;
  s += texture(uTex, vUv + vec2(0.0, -t.y * 2.0)).rgb;
  s += texture(uTex, vUv + vec2(-t.x, -t.y)).rgb * 2.0;
  o = vec4(s / 12.0 * uScale, 1.0);
}`;

const FS_FOG_LIGHT = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
uniform sampler2D uLight;
uniform sampler2D uLightCol;
uniform float uLightColOn;
uniform vec2 uLightSize;
void main() {
  vec2 uv = vUv;
  vec2 r1 = vec2(20.0) / max(uLightSize, vec2(1.0));
  vec2 r2 = vec2(46.0) / max(uLightSize, vec2(1.0));
  vec2 uvR  = clamp(uv + vec2( r1.x, 0.0), vec2(0.001), vec2(0.999));
  vec2 uvL  = clamp(uv + vec2(-r1.x, 0.0), vec2(0.001), vec2(0.999));
  vec2 uvU  = clamp(uv + vec2(0.0,  r1.y), vec2(0.001), vec2(0.999));
  vec2 uvD  = clamp(uv + vec2(0.0, -r1.y), vec2(0.001), vec2(0.999));
  vec2 uvTR = clamp(uv + vec2( r2.x,  r2.y), vec2(0.001), vec2(0.999));
  vec2 uvTL = clamp(uv + vec2(-r2.x,  r2.y), vec2(0.001), vec2(0.999));
  vec2 uvBR = clamp(uv + vec2( r2.x, -r2.y), vec2(0.001), vec2(0.999));
  vec2 uvBL = clamp(uv + vec2(-r2.x, -r2.y), vec2(0.001), vec2(0.999));
  float g0 = 1.0 - texture(uLight, uv).a;
  float gR = 1.0 - texture(uLight, uvR).a;
  float gL = 1.0 - texture(uLight, uvL).a;
  float gU = 1.0 - texture(uLight, uvU).a;
  float gD = 1.0 - texture(uLight, uvD).a;
  float gTR = 1.0 - texture(uLight, uvTR).a;
  float gTL = 1.0 - texture(uLight, uvTL).a;
  float gBR = 1.0 - texture(uLight, uvBR).a;
  float gBL = 1.0 - texture(uLight, uvBL).a;
  float gl = g0 * 0.25 + (gR + gL + gU + gD) * 0.125 + (gTR + gTL + gBR + gBL) * 0.0625;
  vec3 fogTint = vec3(1.0, 0.92, 0.76);
  if (uLightColOn > 0.5) {
    vec3 glCol = texture(uLightCol, uv).rgb * 0.25
      + (texture(uLightCol, uvR).rgb + texture(uLightCol, uvL).rgb + texture(uLightCol, uvU).rgb + texture(uLightCol, uvD).rgb) * 0.125
      + (texture(uLightCol, uvTR).rgb + texture(uLightCol, uvTL).rgb + texture(uLightCol, uvBR).rgb + texture(uLightCol, uvBL).rgb) * 0.0625;
    float glColMax = max(glCol.r, max(glCol.g, glCol.b));
    if (glColMax > 0.008) {
      fogTint = mix(fogTint, glCol / glColMax, smoothstep(0.01, 0.14, glColMax));
    }
  }
  o = vec4(fogTint, smoothstep(0.25, 0.95, gl));
}`;

const FS_COMPOSITE = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;

uniform sampler2D uSrc;
uniform sampler2D uBloom;
uniform sampler2D uBlur;
uniform sampler2D uBloomWide;
uniform sampler2D uLight;
uniform float uLightOn;
uniform vec2 uLightSize;
uniform sampler2D uLightCol;
uniform float uLightColOn;
uniform sampler2D uFogLight;
uniform sampler2D uNoise;
uniform sampler2D uMat;
uniform float uMatOn;
uniform vec2 uMatSize;
uniform float uGi;
uniform float uWet;
uniform float uSoilWet;
uniform float uSnow;
uniform float uRoadSnow;
uniform float uSlush;
uniform float uRoadIce;
uniform float uRain;
uniform float uFogGlow;
uniform vec2 uSrcSize;
uniform vec2 uOutSize;
uniform float uUpscale;     // 1 when the source is smaller than the output
uniform float uTime;
uniform vec2 uSun;          // light direction in screen UV space
uniform float uSunElev;     // sun / moon elevation, 0 (horizon) .. 1 (zenith)
uniform vec2 uCamPos;       // camera world position (px)
uniform float uCamZoom;     // camera zoom
uniform float uCamAngle;    // camera angle (rad)
uniform vec2 uCamCosSin;    // precomputed vec2(cos(uCamAngle + PI/2), sin(uCamAngle + PI/2))
uniform float uFreezing;    // 1 when frozen ice, 0 when liquid water
uniform float uRelief;
uniform float uClarity;
uniform float uBloomStr;
uniform float uSharp;
uniform float uTone;        // tone curve + grading blend
uniform float uExposure;
uniform float uContrast;
uniform float uSat;
uniform vec3 uShadowTint;
uniform vec3 uHighTint;
uniform vec4 uHaze;         // rgb colour, a amount
uniform float uVig;
uniform float uGrain;
uniform float uChroma;
uniform float uDay;         // 0 night .. 1 day
uniform int uFireCount;
uniform vec4 uFirePosRad[16]; // xy = world pos, z = radius, w = intensity
uniform vec2 uFireWind[16];   // xy = world wind + slipstream
uniform vec2 uWind;           // xy = smoothed prevailing wind velocity (px/s)
uniform float uWindPhase;     // monotonically accumulated wind wave phase (never reverses on gusts)
uniform float uWindGust;      // instantaneous wind gust factor (drives localized cat's-paw ripple patches)
uniform vec2 uRiverFlow;      // xy = river current velocity near camera (px/s)
uniform int uWakeCount;
uniform vec4 uWakePosRad[32];   // xy = world pos, z = current radius, w = intensity
uniform vec4 uWakeVelParam[32]; // xy = source velocity (vx, vy), z = progress (0..1), w = typeAndFoam
uniform float uWaterShader;     // 0..1 GPU water shader strength
uniform float uWaterWakes;      // 0..1 GPU hydrodynamic wakes & foam strength
uniform float uHeatShimmer;     // 0..1.5 thermal heat haze strength
uniform float uFireLighting;    // 0..1.5 fire normal relief & bounce strength
uniform float uUserExposure;    // 0.5..1.5 user exposure multiplier
uniform float uUserContrast;    // 0.5..1.5 user contrast multiplier
uniform float uUserSat;         // 0..1.5 user saturation multiplier

float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

vec3 bicubic(sampler2D tex, vec2 uv) {
  // 5-tap Catmull-Rom (Jimenez): centre tap plus four axis taps
  vec2 pos = uv * uSrcSize;
  vec2 c = floor(pos - 0.5) + 0.5;
  vec2 f = pos - c;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2;
  vec2 off12 = w2 / w12;
  vec2 t0 = (c - 1.0) / uSrcSize;
  vec2 t3 = (c + 2.0) / uSrcSize;
  vec2 t12 = (c + off12) / uSrcSize;
  vec3 res = texture(tex, vec2(t12.x, t0.y)).rgb * (w12.x * w0.y)
           + texture(tex, vec2(t0.x, t12.y)).rgb * (w0.x * w12.y)
           + texture(tex, vec2(t12.x, t12.y)).rgb * (w12.x * w12.y)
           + texture(tex, vec2(t3.x, t12.y)).rgb * (w3.x * w12.y)
           + texture(tex, vec2(t12.x, t3.y)).rgb * (w12.x * w3.y);
  float total = w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y;
  return max(res / total, 0.0);
}

vec3 fetchSrc(vec2 uv) {
  if (uUpscale > 0.5) return bicubic(uSrc, uv);
  return texture(uSrc, uv).rgb;
}

// Soft shoulder: values past 0.8 (bloom overshoot, light cores) roll off towards 1 instead of clipping
vec3 shoulder(vec3 x) {
  vec3 t = max(x - 0.8, 0.0);
  return min(x, vec3(0.8)) + 0.2 * (1.0 - exp(-t / 0.2));
}
// Gentle natural rolloff that preserves true-to-life mid-tones and shadow detail without artificial contrast
vec3 sCurve(vec3 x) {
  x = clamp(x, 0.0, 1.0);
  return mix(x, x * x * (3.0 - 2.0 * x), 0.10);
}

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

// Hardware-filtered 2D smooth value noise + analytical gradient LUT (64x64 periodic lattice in 256x256 RGBA8)
vec3 noise2DAndGrad(vec2 p) {
  vec4 n = texture(uNoise, p * (1.0 / 64.0));
  return vec3(n.r, (n.gb - 0.5) * 4.0);
}

// Reconstruct world-space position (in game pixels) from screen UV
vec2 screenUvToWorld(vec2 uv) {
  vec2 screenPx = (vec2(uv.x, 1.0 - uv.y) - 0.5) * uOutSize / max(uCamZoom, 0.05);
  float ca = uCamCosSin.x;
  float sa = uCamCosSin.y;
  return uCamPos + vec2(screenPx.x * ca - screenPx.y * sa, screenPx.x * sa + screenPx.y * ca);
}

// Rotate world-space direction vector into screen UV space (X right, Y up)
vec2 worldDirToScreenUv(vec2 worldDir) {
  float ca = uCamCosSin.x;
  float sa = -uCamCosSin.y;
  return vec2(worldDir.x * ca - worldDir.y * sa, -(worldDir.x * sa + worldDir.y * ca));
}

// Catmull-Rom spline of River "Быстрица" (vec4(x, y, width, currentSpeed))
// Generated from RIVER_WAYPOINTS in src/riverSystem.ts so every river pixel on screen knows its exact
// riverbed tangent (tx, ty), lateral bank fraction (-1..+1), and parabolic channel flow speed.
const vec4 RIVER_WP[${RIVER_WP_COUNT}] = vec4[${RIVER_WP_COUNT}](
${RIVER_WP_GLSL}
);

float crSpline(float p0, float p1, float p2, float p3, float t) {
  float t2 = t * t;
  float t3 = t2 * t;
  return 0.5 * ((2.0 * p1) + (-p0 + p2) * t + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2 + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3);
}

float crSplineDeriv(float p0, float p1, float p2, float p3, float t) {
  float t2 = t * t;
  return 0.5 * ((-p0 + p2) + 2.0 * (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t + 3.0 * (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t2);
}

// Evaluates exact river channel geometry & curvilinear flow coordinates at worldPos
void sampleRiverChannel(
  vec2 worldPos,
  out vec2 outT,
  out vec2 outN,
  out float outAlong,
  out float outCross,
  out float outLatFrac,
  out float outSpeed,
  out float outRiverMask
) {
  outT = vec2(1.0, 0.0);
  outN = vec2(0.0, 1.0);
  outAlong = worldPos.x;
  outCross = 0.0;
  outLatFrac = 0.0;
  outSpeed = 0.0;
  outRiverMask = 0.0;

  if (worldPos.x < -3100.0 || worldPos.x > 49600.0 || worldPos.y < -4220.0 || worldPos.y > -1820.0) {
    return;
  }

  // 5-step binary search over monotonic X waypoints
  int lo = 0;
  int hi = ${RIVER_WP_COUNT - 2};
  for (int b = 0; b < 6; b++) {
    int mid = (lo + hi) >> 1;
    if (worldPos.x < RIVER_WP[mid + 1].x) {
      hi = mid;
    } else {
      lo = mid + 1;
    }
  }
  int idx = clamp(lo, 0, ${RIVER_WP_COUNT - 2});
  vec4 w0 = RIVER_WP[max(0, idx - 1)];
  vec4 w1 = RIVER_WP[idx];
  vec4 w2 = RIVER_WP[idx + 1];
  vec4 w3 = RIVER_WP[min(${RIVER_WP_COUNT - 1}, idx + 2)];

  float segDx = max(1.0, w2.x - w1.x);
  float t = clamp((worldPos.x - w1.x) / segDx, 0.0, 1.0);
  float cx = crSpline(w0.x, w1.x, w2.x, w3.x, t);
  float cy = crSpline(w0.y, w1.y, w2.y, w3.y, t);
  float dx = crSplineDeriv(w0.x, w1.x, w2.x, w3.x, t);
  float dy = crSplineDeriv(w0.y, w1.y, w2.y, w3.y, t);

  outT = normalize(vec2(dx, dy));
  outN = vec2(-outT.y, outT.x);

  float smoothT = t * t * (3.0 - 2.0 * t);
  float halfWidth = mix(w1.z, w2.z, smoothT) * 0.5;
  outSpeed = mix(w1.w, w2.w, smoothT);

  vec2 relToCenter = worldPos - vec2(cx, cy);
  outCross = dot(relToCenter, outN);
  outAlong = worldPos.x + dot(relToCenter, outT) * 0.35;
  outLatFrac = outCross / max(halfWidth, 1.0);
  outRiverMask = 1.0 - smoothstep(0.96, 1.18, abs(outLatFrac));
}

// Relative water depth (0 = shoreline, 1 = mid-channel) of the pixel being shaded. Set by computeWaterWaveNormal:
// derived from the lateral position in the river channel (parabolic cross-section), 0.75 for standing water.
// Drives depth-proportional refraction: the apparent shift of the bed is ~ depth * slope, so shallow edges stay crisp.
float gWaterDepth01 = 0.75;

// Deep-water gravity wave swell for standing water (lakes, ponds, fountain basin). Three directional sine trains with
// the true dispersion relation w = sqrt(g * k) (g ~ 98 px/s^2 at ~10 px per metre), so long waves outrun short ones.
// Returns the height gradient in WORLD space; amplitudes are slopes, scaled by local wind strength.
vec2 waterSwellGrad(vec2 worldPos, vec2 windDir, float windStrength, float time) {
  vec2 acc = vec2(0.0);
  const float G_PX = 98.0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float ang = (fi - 1.0) * 0.42;                       // spread around the wind direction
    float ca = cos(ang);
    float sa = sin(ang);
    vec2 d = vec2(windDir.x * ca - windDir.y * sa, windDir.x * sa + windDir.y * ca);
    float lambda = 62.0 - 17.0 * fi;                     // 62, 45, 28 px wavelength
    float k = 6.28318 / lambda;
    float w = sqrt(G_PX * k);
    float phase = k * dot(worldPos, d) - w * time + fi * 2.7;
    float slopeAmp = (0.11 - 0.028 * fi) * windStrength; // steeper = shorter = weaker
    acc += d * (slopeAmp * cos(phase));
  }
  return acc;
}

// Procedural sky radiance seen in the water: horizon-to-zenith gradient (warm at low sun, dark at night) plus a layer of
// clouds that drifts with the wind and is distorted by the wave normal through the reflection vector, so reflections
// move and ripple instead of being a flat tint. Rain thickens the cloud deck and greys it out.
vec3 waterSkyRadiance(vec3 R, vec2 worldPos, float sunE) {
  float elev = clamp(R.z, 0.0, 1.0);
  vec3 zenithCol = mix(vec3(0.030, 0.060, 0.130), vec3(0.26, 0.50, 0.85), uDay);
  vec3 warmHorizon = vec3(0.95, 0.74, 0.52);
  vec3 coolHorizon = vec3(0.74, 0.86, 0.96);
  vec3 horizonCol = mix(vec3(0.07, 0.11, 0.19), mix(warmHorizon, coolHorizon, smoothstep(0.30, 0.80, sunE)), uDay);
  vec3 sky = mix(horizonCol, zenithCol, pow(elev, 0.55));

  float windLen = length(uWind);
  vec2 windDir = windLen > 0.2 ? (uWind / windLen) : vec2(0.94, 0.34);
  vec2 cuv = worldPos * 0.0016 + R.xy / max(R.z, 0.3) * 0.25 - windDir * (uWindPhase * 0.018);
  float cloud = noise2DAndGrad(cuv).x * 0.65 + noise2DAndGrad(cuv * 2.3 + vec2(7.1, 3.7)).x * 0.35;
  float cover = mix(0.50, 0.10, uRain);
  float cMask = smoothstep(cover, cover + 0.28, cloud);
  vec3 cloudCol = mix(vec3(0.10, 0.13, 0.20), mix(vec3(0.96, 0.97, 0.98), vec3(0.55, 0.58, 0.64), uRain), uDay);
  sky = mix(sky, cloudCol, cMask * 0.85);
  return sky;
}

// Physically grounded two-layer river channel flow + surface wind capillary wave solver + direct GPU hydrodynamic wake & obstacle solver.
// 1. Inside the river channel: primary water mass flows strictly downstream along the curving riverbed tangent T(x)
//    with a parabolic cross-channel velocity profile (faster in the mid-channel thalweg, slower near banks),
//    while wind (uWind) creates a realistic secondary layer of capillary wind ripples and travelling cat's-paw gust patches.
//    Crucially, wind wave phase uses monotonically integrated uWindPhase so wind gusts NEVER push waves backward!
// 2. On standing water (ponds, puddles, salt lakes): water has zero channel flow and reacts directly to wind and wakes.
// 3. Around submerged obstacles (vehicles, bridge piers, boulders, wading humans): flow deflects laterally around the obstacle,
//    piling up a foaming bow stagnation collar upstream and shedding a Kelvin V-wake and turbulent vortex street downstream.
vec2 computeWaterWaveNormal(vec2 worldPos, float time, bool inRiverCorridor, out float outWakeFoam, out float outCrestHighlight) {
  outWakeFoam = 0.0;
  outCrestHighlight = 0.0;

  float windSpeed = length(uWind);
  vec2 windDir = windSpeed > 0.2 ? (uWind / windSpeed) : vec2(0.94, 0.34);
  vec2 windPerp = vec2(-windDir.y, windDir.x);

  // Spatially localized travelling wind gust patches ("рябь от порывов ветра" / cat's paws):
  // Instead of the whole water body jumping forward/backward together, gusts travel across the water surface as organic patches
  vec2 gustPatchUv = vec2(dot(worldPos, windDir) * 0.0045 - uWindPhase * 0.28, dot(worldPos, windPerp) * 0.0085 + 19.7);
  float gustPatchNoise = noise2DAndGrad(gustPatchUv).x;
  float localGustBoost = smoothstep(0.32, 0.78, gustPatchNoise) * clamp((uWindGust - 0.85) * 1.15, 0.0, 1.25);
  float windStrength = clamp(windSpeed / 32.0, 0.06, 1.35) * (0.78 + 0.55 * localGustBoost);

  vec2 rT, rN;
  float rAlong, rCross, rLatFrac, rSpeed, riverMask;
  if (inRiverCorridor) {
    sampleRiverChannel(worldPos, rT, rN, rAlong, rCross, rLatFrac, rSpeed, riverMask);
  } else {
    rT = windDir;
    rN = windPerp;
    rAlong = 0.0;
    rCross = 0.0;
    rLatFrac = 0.0;
    rSpeed = 0.0;
    riverMask = 0.0;
  }

  vec2 dir0 = riverMask > 0.01 ? rT : windDir;
  vec2 worldGrad = vec2(0.0);

  if (riverMask > 0.01) {
    // --- A. RIVER CHANNEL HYDRODYNAMIC FLOW (Вода течёт строго по изгибам русла) ---
    // Parabolic velocity profile across channel width: faster in deep mid-channel fairway, slower near shallow shores
    float latClamped = clamp(rLatFrac, -1.0, 1.0);
    gWaterDepth01 = clamp(1.0 - latClamped * latClamped, 0.06, 1.0);
    float speedProfile = clamp(1.0 - 0.50 * latClamped * latClamped, 0.35, 1.05);
    float localFlowSpeed = rSpeed * speedProfile;
    float flowAdv = time * (localFlowSpeed * 0.048);

    // 1. Longitudinal current streamlines & shear eddies elongated along the riverbed tangent rT
    vec2 pStream = vec2(rAlong * 0.024 - flowAdv * 1.15, rCross * 0.082);
    vec3 nStream = noise2DAndGrad(pStream);
    vec2 gStream = (rT * nStream.y * 0.024 + rN * nStream.z * 0.082) * 14.5;

    // 2. Downstream hydraulic V-chevrons / turbulent boil facets (+/- 18 deg to river tangent rT)
    const float ca = 0.95106; // cos(18 deg)
    const float sa = 0.30902; // sin(18 deg)
    vec2 dA = vec2(rT.x * ca - rT.y * sa, rT.x * sa + rT.y * ca);
    vec2 pA = vec2(-dA.y, dA.x);
    vec2 uvA = vec2((rAlong * ca - rCross * sa) * 0.052 - flowAdv * 1.38, (rAlong * sa + rCross * ca) * 0.058 + 13.7);
    vec3 nA = noise2DAndGrad(uvA);
    vec2 gA = (dA * nA.y * 0.052 + pA * nA.z * 0.058) * 10.5;

    vec2 dB = vec2(rT.x * ca + rT.y * sa, -rT.x * sa + rT.y * ca);
    vec2 pB = vec2(-dB.y, dB.x);
    vec2 uvB = vec2((rAlong * ca + rCross * sa) * 0.054 - flowAdv * 1.42, (-rAlong * sa + rCross * ca) * 0.060 + 29.3);
    vec3 nB = noise2DAndGrad(uvB);
    vec2 gB = (dB * nB.y * 0.054 + pB * nB.z * 0.060) * 10.2;

    // 3. Fine micro-capillary surface shimmer riding along the current
    vec2 uvMicro = vec2(rAlong * 0.11 - flowAdv * 1.75 + nStream.x * 0.65, rCross * 0.13 - 11.4);
    vec3 nMicro = noise2DAndGrad(uvMicro);
    vec2 gMicro = (rT * nMicro.y * 0.11 + rN * nMicro.z * 0.13) * 5.2;

    vec2 riverFlowGrad = gStream * 0.48 + (gA + gB) * 0.36 + gMicro * 0.28;
    outCrestHighlight += smoothstep(0.58, 0.85, (nA.x + nB.x) * 0.5) * 0.35;

    // --- B. SURFACE WIND RIPPLES RIDING ON TOP OF THE MOVING RIVER CURRENT ---
    // Advected along the river spline coordinate (rAlong, rCross) + monotonic uWindPhase so wind gusts
    // never shift the whole river forward/backward!
    float windAlong = rAlong * dot(rT, windDir) + rCross * dot(rN, windDir);
    float windCross = rAlong * dot(rT, windPerp) + rCross * dot(rN, windPerp);
    float opposingSteepen = 1.0 + 0.45 * max(0.0, -dot(windDir, rT));

    vec2 wUv1 = vec2(windAlong * 0.14 - uWindPhase * 1.15 - flowAdv * 0.45, windCross * 0.052 + 41.2);
    vec3 wn1 = noise2DAndGrad(wUv1);
    vec2 wg1 = (windDir * wn1.y * 0.14 + windPerp * wn1.z * 0.052) * 5.8;

    vec2 wUv2 = vec2(windAlong * 0.25 - uWindPhase * 1.55 - flowAdv * 0.55, windCross * 0.095 + 73.9);
    vec3 wn2 = noise2DAndGrad(wUv2);
    vec2 wg2 = (windDir * wn2.y * 0.25 + windPerp * wn2.z * 0.095) * 3.4;

    vec2 windRippleGrad = (wg1 + wg2) * (windStrength * opposingSteepen * 0.46);
    worldGrad = riverFlowGrad + windRippleGrad;
  } else {
    // --- C. STANDING WATER (Ponds, Puddles, Salt Lakes): Driven by Monotonic Wind Phase uWindPhase ---
    const float ca = 0.93358; // cos(21 deg)
    const float sa = 0.35837; // sin(21 deg)
    vec2 wDirA = vec2(windDir.x * ca - windDir.y * sa, windDir.x * sa + windDir.y * ca);
    vec2 wPerpA = vec2(-wDirA.y, wDirA.x);
    vec2 wDirB = vec2(windDir.x * ca + windDir.y * sa, -windDir.x * sa + windDir.y * ca);
    vec2 wPerpB = vec2(-wDirB.y, wDirB.x);

    vec2 p1 = vec2(dot(worldPos, windDir) * 0.068 - uWindPhase, dot(worldPos, windPerp) * 0.028);
    vec3 n1 = noise2DAndGrad(p1);
    vec2 g1 = (windDir * n1.y * 0.068 + windPerp * n1.z * 0.028) * 14.0;

    vec2 p2 = vec2(dot(worldPos, wDirA) * 0.11 - uWindPhase * 1.28, dot(worldPos, wPerpA) * 0.045 + 17.3);
    vec3 n2 = noise2DAndGrad(p2);
    vec2 g2 = (wDirA * n2.y * 0.11 + wPerpA * n2.z * 0.045) * 9.5;

    vec2 p3 = vec2(dot(worldPos, wDirB) * 0.12 - uWindPhase * 1.34, dot(worldPos, wPerpB) * 0.048 + 31.9);
    vec3 n3 = noise2DAndGrad(p3);
    vec2 g3 = (wDirB * n3.y * 0.12 + wPerpB * n3.z * 0.048) * 9.0;

    worldGrad = (g1 * 0.45 + (g2 + g3) * 0.35) * windStrength;
    // Coherent dispersive swell on top of the wind-ripple noise: gives lakes real wave crests instead of blotchy noise only
    worldGrad += waterSwellGrad(worldPos, windDir, windStrength, time);
    outCrestHighlight += smoothstep(0.60, 0.86, (n2.x + n3.x) * 0.5) * 0.25 * windStrength;
  }

  float advSpeed = riverMask > 0.01 ? clamp(rSpeed * 0.042, 0.6, 2.2) : clamp(windSpeed * 0.038, 0.3, 1.8);

  // 3. Direct GPU Hydrodynamic Obstacle Deflection, Kelvin Wake & Dispersive Ripple Solver
  if (uWakeCount > 0 && uWaterWakes > 0.001) {
    vec2 wakeGradAccum = vec2(0.0);
    float foamAccum = 0.0;

    for (int i = 0; i < 32; i++) {
      if (i >= uWakeCount) break;
      vec4 wp = uWakePosRad[i];   // xy = pos, z = radius, w = intensity
      vec4 wv = uWakeVelParam[i]; // xy = source vel, z = progress, w = typeAndFoam

      vec2 rel = worldPos - wp.xy;
      float maxReach = wp.z * (wv.w >= 2.0 ? 3.2 : 2.15) + 28.0;
      if (abs(rel.x) > maxReach || abs(rel.y) > maxReach) continue;

      float dist = length(rel);
      if (dist > maxReach) continue;

      float intensity = wp.w;
      float progress = wv.z;

      if (wv.w >= 2.0) {
        // --- OBSTACLE FLOW-AROUND DEFLECTION, STAGNATION BOW COLLAR & TURBULENT FOAM WAKE ---
        // (Submerged vehicles, emergent boulders, bridge piers, wading humans in flowing water)
        float foamStr = wv.w - 2.0;
        float vLen = length(wv.xy);
        vec2 vDir = vLen > 0.5 ? (wv.xy / vLen) : -dir0; // Points upstream into the oncoming relative flow
        vec2 vPerp = vec2(-vDir.y, vDir.x);

        float xPar = dot(rel, vDir);   // > 0 upstream (bow), < 0 downstream (wake tail)
        float yPerp = dot(rel, vPerp);
        float absY = abs(yPerp);
        float R = max(4.5, wp.z);

        // 1. Potential-flow dipole deflection around the obstacle contour: bends ambient river waves around the hull/rock!
        float rNorm = dist / R;
        if (rNorm > 0.35 && rNorm < 2.6) {
          float collarEnv = exp(-pow(rNorm - 1.02, 2.0) / 0.16);
          float upstreamBias = clamp(xPar / max(dist, 0.1) * 0.55 + 0.45, 0.0, 1.0);
          vec2 radOut = rel / max(dist, 0.1);
          // Steep standing bow wave & lateral parting ridge right along the object's waterline perimeter
          float collarWave = sin((rNorm - 0.95) * 6.28318 - time * 5.2);
          wakeGradAccum += radOut * ((1.25 + 0.85 * collarWave) * collarEnv * (0.45 + 0.75 * upstreamBias) * intensity * 2.6);
          // Aerated whitewater foam necklace wrapping around the upstream bow & flanks of the obstacle
          foamAccum += collarEnv * (0.42 + 0.78 * upstreamBias) * intensity * (0.45 + 0.85 * foamStr);
          outCrestHighlight += collarEnv * upstreamBias * intensity * 0.55;
        }

        // 2. Curved parabolic bow wave & diverging Kelvin V-arms wrapping around the obstacle into a downstream wake
        float bodyScale = R * 0.78;
        float wakeLen = R * 2.85 + 18.0;
        if (xPar < bodyScale * 1.15 && xPar > -wakeLen) {
          float behind = max(0.0, -xPar + bodyScale * 0.55);
          float armHalfWidth = bodyScale * 0.72 + sqrt(behind * bodyScale * 0.65) + behind * 0.24;
          float distFromArm = absY - armHalfWidth;

          float lonEnv = smoothstep(-wakeLen, -wakeLen * 0.12, xPar) * (1.0 - smoothstep(bodyScale * 0.55, bodyScale * 1.15, xPar));
          float armWidth = max(3.5, R * 0.36);
          float armEnv = exp(-(distFromArm * distFromArm) / (armWidth * armWidth)) * lonEnv;

          // Multi-harmonic standing feather waves along the parted V-wake arms
          float kArm = 0.58;
          float armPhase = distFromArm * kArm - time * 7.8 + behind * 0.12;
          float dArm = (cos(armPhase) + 0.4 * cos(armPhase * 1.8 + 0.9)) * kArm;
          float sideSign = yPerp >= 0.0 ? 1.0 : -1.0;
          vec2 armNormal = normalize(vPerp * sideSign * 0.90 + vDir * 0.44);
          wakeGradAccum += armNormal * (dArm * armEnv * intensity * 2.45);

          // Turbulent von Karman vortex street & aerated whitewater boil in the lee shadow behind the obstacle
          float leeShadow = exp(-(yPerp * yPerp) / max(10.0, R * R * 0.62))
                          * smoothstep(R * 0.2, -R * 0.45, xPar)
                          * smoothstep(-wakeLen, -R * 0.6, xPar);
          if (leeShadow > 0.01) {
            float vortexSway = sin(xPar * 0.22 + time * 9.5) * R * 0.25;
            vec2 boilUv = (worldPos + vPerp * vortexSway) * 0.18 + vDir * (time * 3.8);
            vec3 nBoil = noise2DAndGrad(boilUv);
            wakeGradAccum += (vDir * nBoil.y + vPerp * nBoil.z) * (leeShadow * intensity * 2.1);
          }

          float armCrest = max(0.0, sin(armPhase)) * armEnv;
          foamAccum += (armCrest * 0.92 + leeShadow * 0.88) * intensity * (0.40 + 0.85 * foamStr);
        }
      } else if (wv.w >= 1.0) {
        // --- DIRECTIONAL HYDRODYNAMIC KELVIN V-WAKE + PARABOLIC BOW WAVE + TURBULENT SLIPSTREAM ---
        float foamStr = wv.w - 1.0;
        float vLen = length(wv.xy);
        vec2 vDir = vLen > 0.5 ? (wv.xy / vLen) : dir0;
        vec2 vPerp = vec2(-vDir.y, vDir.x);

        // Local coordinates relative to disturbance center: xPar > 0 ahead, xPar < 0 behind in wake
        float xPar = dot(rel, vDir);
        float yPerp = dot(rel, vPerp);
        float absY = abs(yPerp);

        // Parabolic bow & Kelvin Mach-like V-cone coordinate:
        float bodyScale = max(6.0, wp.z * 0.34);
        float bowCurve = xPar + 0.36 * (yPerp * yPerp) / bodyScale;
        float wakeLen = wp.z * 1.95 + 14.0;

        if (xPar < bodyScale * 0.95 && xPar > -wakeLen) {
          float behind = max(0.0, -xPar + bodyScale * 0.35);
          // Kelvin half-angle tan(19.47 deg) ~ 0.3535, widening slightly with source radius
          float armHalfWidth = bodyScale * 0.42 + behind * 0.38;
          float distFromArm = absY - armHalfWidth;

          // Longitudinal & lateral envelope decay
          float lonEnv = smoothstep(-wakeLen, -wakeLen * 0.15, xPar) * (1.0 - smoothstep(bodyScale * 0.25, bodyScale * 0.95, xPar));
          float armEnv = exp(-(distFromArm * distFromArm) / max(12.0, bodyScale * bodyScale * 0.55)) * lonEnv;

          // Diverging feather wave phase along the V-arms + transverse wave phase in the interior cone
          float kArm = 0.52;
          float armPhase = distFromArm * kArm - time * 8.5 + progress * 4.0;
          float dArm = cos(armPhase) * kArm;

          // Outward + backward normal of the Kelvin V-arm
          float sideSign = yPerp >= 0.0 ? 1.0 : -1.0;
          vec2 armNormal = normalize(vPerp * sideSign * 0.92 + vDir * 0.39);
          wakeGradAccum += armNormal * (dArm * armEnv * intensity * 2.35);

          // Transverse waves inside the V-wake cone (between the two arms)
          float insideCone = smoothstep(armHalfWidth * 1.15, armHalfWidth * 0.25, absY) * lonEnv * step(xPar, bodyScale * 0.2);
          if (insideCone > 0.01) {
            float kTrans = 0.34;
            float transPhase = bowCurve * kTrans + time * 6.2;
            wakeGradAccum += vDir * (cos(transPhase) * kTrans * insideCone * intensity * 1.25);
          }

          // Aerated whitewater foam on breaking bow crest, V-arm rollers, and turbulent centerline slipstream
          float armCrest = max(0.0, sin(armPhase)) * armEnv;
          float slipstreamEnv = exp(-(yPerp * yPerp) / max(8.0, bodyScale * bodyScale * 0.32)) * lonEnv * smoothstep(bodyScale * 0.3, -bodyScale * 0.4, xPar);
          foamAccum += (armCrest * 0.85 + slipstreamEnv * 0.95) * intensity * (0.35 + 0.85 * foamStr);
        }
      } else {
        // --- DISPERSIVE CONCENTRIC CAPILLARY-GRAVITY WAVE PACKET (Footsteps, Wading, Splashes, Raindrops) ---
        float foamStr = wv.w;
        float dr = dist - wp.z;
        float packetWidth = max(4.5, wp.z * 0.32 + 3.5);
        float env = exp(-(dr * dr) / (packetWidth * packetWidth)) * smoothstep(1.5, 5.5, dist);
        if (env > 0.005) {
          // Dispersive wave train: shorter capillary wavelengths at the leading edge, longer gravity waves trailing
          float kRad = 0.68 / (1.0 + progress * 0.55);
          float phase = dr * kRad - progress * 8.5;
          // Primary + secondary harmonic ring
          float dWave = (cos(phase) + 0.45 * cos(phase * 1.65 + 0.8)) * kRad;
          vec2 radDir = rel / max(dist, 0.001);
          wakeGradAccum += radDir * (dWave * env * intensity * 2.15);

          float crestFoam = max(0.0, sin(phase)) * env * intensity * foamStr * (1.0 - progress * 0.7);
          foamAccum += crestFoam * 0.65;
        }
      }
    }

    worldGrad += wakeGradAccum * uWaterWakes;

    // Modulate accumulated wake foam with multi-scale cellular bubble texture advected by water flow
    if (foamAccum > 0.01) {
      vec2 foamUv = worldPos * 0.22 - dir0 * (time * advSpeed * 0.85) + worldGrad * 0.18;
      float cell1 = noise2DAndGrad(foamUv).x;
      float cell2 = noise2DAndGrad(foamUv * 2.45 + vec2(17.1, -9.3) + worldGrad * 0.45).x;
      float cell3 = noise2DAndGrad(foamUv * 5.2 - vec2(7.4, 21.8)).x;
      // Rich lacy whitewater foam structure: dense solid core on strong bow crests, porous bubble lace at trailing edges
      float bubbleLace = smoothstep(0.18, 0.68, cell1 * 0.50 + cell2 * 0.35 + cell3 * 0.25);
      float denseCore = smoothstep(0.55, 1.15, foamAccum);
      outWakeFoam = clamp(foamAccum * uWaterWakes * mix(0.35 + 0.85 * bubbleLace, 0.96, denseCore), 0.0, 0.94);
    }
  }

  return worldDirToScreenUv(worldGrad);
}

// ============================================================================
// MATERIAL G-BUFFER DECODER (100% Material-Driven, Zero Color Guessing)
// ============================================================================
// Material IDs encoded in uMat.r (0..255):
//   0 = MAT_OCCLUDER     (R=0:   Cars, Roofs, Buildings, Balconies, Bridges, Trees, Props, Humans, Sand)
//   1 = MAT_EARTH        (R=32:  Natural ground, grass, fields, snow-covered earth)
//   2 = MAT_DIRT         (R=64:  Dirt/gravel roads, unpaved tracks, muddy riverbanks)
//   3 = MAT_CONCRETE     (R=96:  Sidewalks, concrete slabs, industrial/garage aprons)
//   4 = MAT_ASPHALT      (R=128: Paved asphalt roads, intersections, parkings, gas station apron)
//   5 = MAT_WATER_BODY   (R=160: River "Быстрица", Salt Lakes, Park Fountain basin)
//   6 = MAT_PUDDLE_WATER (R=192: Road/ground water puddles & spilled water stains)
//   7 = MAT_LIQUID_A     (R=224, sub 0..7 in B>>5: fuel, diesel, oil, culinary_oil, alcohol, wine, beer, juice_sauce)
//   8 = MAT_LIQUID_B     (R=255, sub 0..7 in B>>5: coolant, sewage, blood, brake_fluid, washer_fluid, milk, coffee_tea, detergent)
int classifyMatCode(float r255) {
  if (r255 < 16.0) return 0;
  if (r255 < 48.0) return 1;
  if (r255 < 80.0) return 2;
  if (r255 < 112.0) return 3;
  if (r255 < 144.0) return 4;
  if (r255 < 176.0) return 5;
  if (r255 < 208.0) return 6;
  if (r255 < 240.0) return 7;
  return 8;
}

void sampleMaterial(
  vec2 uv,
  vec2 matTexel,
  out int matId,
  out int subId,
  out float paramG,
  out float alphaB,
  out vec2 meniscusN
) {
  matId = 0;
  subId = 0;
  paramG = 0.0;
  alphaB = 0.0;
  meniscusN = vec2(0.0);
  if (uMatOn < 0.5) return;

  vec4 mC = texture(uMat, uv);
  float rC = mC.r * 255.0;

  // Strict Occluder Guard fast-path: skip 4 neighbor fetches only on pixels predominantly covered by occluders
  if (mC.a < 0.45 || rC < 16.0) {
    matId = 0;
    return;
  }

  vec4 mL = texture(uMat, clamp(uv - vec2(matTexel.x, 0.0), vec2(0.001), vec2(0.999)));
  vec4 mR = texture(uMat, clamp(uv + vec2(matTexel.x, 0.0), vec2(0.001), vec2(0.999)));
  vec4 mD = texture(uMat, clamp(uv - vec2(0.0, matTexel.y), vec2(0.001), vec2(0.999)));
  vec4 mU = texture(uMat, clamp(uv + vec2(0.0, matTexel.y), vec2(0.001), vec2(0.999)));

  float rL = mL.r * 255.0;
  float rR = mR.r * 255.0;
  float rD = mD.r * 255.0;
  float rU = mU.r * 255.0;

  paramG = mC.g;
  alphaB = mC.b;

  // Snap 1-pixel Canvas2D anti-aliased seams between two distinct surfaces so blended RGB/B never misclassifies subtype
  float rMin = min(rC, min(min(rL, rR), min(rD, rU)));
  float rMax = max(rC, max(max(rL, rR), max(rD, rU)));
  float qDist = abs(rC - clamp(floor(rC / 32.0 + 0.5) * 32.0, 0.0, 255.0));
  if ((rMax - rMin) > 10.0 && ((abs(rC - rMin) > 4.0 && abs(rC - rMax) > 4.0) || qDist > 6.0)) {
    vec4 best = mC;
    float bestDiff = 1e6;
    if (mL.a >= 0.45 && mL.r * 255.0 >= 16.0) { float d = abs(rC - rL); if (d < bestDiff) { bestDiff = d; best = mL; } }
    if (mR.a >= 0.45 && mR.r * 255.0 >= 16.0) { float d = abs(rC - rR); if (d < bestDiff) { bestDiff = d; best = mR; } }
    if (mD.a >= 0.45 && mD.r * 255.0 >= 16.0) { float d = abs(rC - rD); if (d < bestDiff) { bestDiff = d; best = mD; } }
    if (mU.a >= 0.45 && mU.r * 255.0 >= 16.0) { float d = abs(rC - rU); if (d < bestDiff) { bestDiff = d; best = mU; } }
    rC = best.r * 255.0;
    paramG = best.g;
    alphaB = best.b;
  }

  matId = classifyMatCode(rC);

  if (matId >= 7) {
    float b255 = floor(alphaB * 255.0 + 0.5);
    subId = clamp(int(floor(b255 / 32.0)), 0, 7);
    alphaB = clamp((b255 - float(subId) * 32.0) / 30.0, 0.05, 1.0);
  }

  // For liquid puddles & stains (matId >= 6), compute the outward 3D meniscus contact-rim normal
  if (matId >= 6) {
    float hL = (mL.a >= 0.45 && classifyMatCode(rL) == matId) ? mL.g : 0.0;
    float hR = (mR.a >= 0.45 && classifyMatCode(rR) == matId) ? mR.g : 0.0;
    float hD = (mD.a >= 0.45 && classifyMatCode(rD) == matId) ? mD.g : 0.0;
    float hU = (mU.a >= 0.45 && classifyMatCode(rU) == matId) ? mU.g : 0.0;
    meniscusN = vec2(hL - hR, hD - hU);
  }
}

// Procedural concentric raindrop splash ripples on puddles and water surfaces during active rainfall
vec2 computeRaindropRipples(vec2 worldPos, float time, float rainAmt) {
  if (rainAmt <= 0.01) return vec2(0.0);
  vec2 accum = vec2(0.0);
  for (int layer = 0; layer < 2; layer++) {
    float scale = layer == 0 ? 0.11 : 0.17;
    vec2 p = worldPos * scale + float(layer) * vec2(13.7, 29.3);
    vec2 cell = floor(p);
    vec2 f = fract(p) - 0.5;
    float h = hash(cell);
    float period = 0.85;
    float t = fract(time / period + h);
    vec2 dropCenter = (vec2(hash(cell + vec2(3.1, 7.2)), hash(cell + vec2(9.4, 1.8))) - 0.5) * 0.45;
    vec2 dVec = f - dropCenter;
    float r = length(dVec);
    float ringR = t * 0.48;
    float env = exp(-pow((r - ringR) * 14.0, 2.0)) * (1.0 - t) * smoothstep(0.02, 0.08, r);
    float wave = cos((r - ringR) * 58.0);
    if (r > 1e-4) {
      accum += (dVec / r) * (wave * env);
    }
  }
  return worldDirToScreenUv(accum * (1.35 * rainAmt));
}

// Puddle & thin-liquid local capillary wave + wake interaction solver
vec2 computePuddleWaveNormal(vec2 worldPos, float time, float depthFactor) {
  float windSpeed = length(uWind);
  vec2 windDir = windSpeed > 0.2 ? (uWind / windSpeed) : vec2(0.94, 0.34);
  vec2 windPerp = vec2(-windDir.y, windDir.x);

  // Shallow puddles damp long gravity waves and exhibit fine wind capillary ripples
  float capStrength = clamp(windSpeed / 30.0, 0.08, 1.15) * smoothstep(0.10, 0.55, depthFactor);
  vec2 uv1 = vec2(dot(worldPos, windDir) * 0.24 - uWindPhase * 1.45, dot(worldPos, windPerp) * 0.14);
  vec2 uv2 = vec2(dot(worldPos, windDir) * 0.46 - uWindPhase * 2.15 + 11.3, dot(worldPos, windPerp) * 0.32 - 7.1);
  vec3 n1 = noise2DAndGrad(uv1);
  vec3 n2 = noise2DAndGrad(uv2);

  vec2 worldGrad = (windDir * (n1.y * 0.24) + windPerp * (n1.z * 0.14)) * (0.45 * capStrength)
                 + (windDir * (n2.y * 0.46) + windPerp * (n2.z * 0.32)) * (0.28 * capStrength);

  // Interactive wake rings when stepping or driving through a puddle
  if (uWakeCount > 0 && uWaterWakes > 0.001) {
    for (int i = 0; i < 32; i++) {
      if (i >= uWakeCount) break;
      vec4 wp = uWakePosRad[i];
      vec4 wv = uWakeVelParam[i];
      vec2 rel = worldPos - wp.xy;
      float maxReach = wp.z * 1.65 + 14.0;
      if (abs(rel.x) > maxReach || abs(rel.y) > maxReach) continue;
      float dist = length(rel);
      if (dist > maxReach || dist < 0.2) continue;
      float bandHalf = max(3.5, wp.z * 0.28);
      float dR = dist - wp.z;
      float env = exp(-(dR * dR) / (bandHalf * bandHalf)) * (1.0 - wv.z * 0.65);
      float phase = dR * 0.65 - time * 8.5;
      worldGrad += (rel / dist) * (cos(phase) * env * wp.w * 1.35 * uWaterWakes);
    }
  }

  return worldDirToScreenUv(worldGrad);
}

void main() {
  vec2 uv = vUv;
  vec2 texel = 1.0 / uSrcSize;
  vec2 worldPos = screenUvToWorld(uv);

  // --- Thermal Heat Shimmer (Top-Down Refractive Index Gradient Distortion around Active Fires) -------------
  if (uFireCount > 0 && uHeatShimmer > 0.001) {
    float totalHeat = 0.0;
    vec2 netWindWorld = vec2(1e-4, 0.0);
    vec2 radialAccum = vec2(0.0);

    for (int i = 0; i < 16; i++) {
      if (i >= uFireCount) break;
      vec4 fp = uFirePosRad[i];
      float heatRad = max(20.0, fp.z * 2.85);
      vec2 rel = worldPos - fp.xy;
      float maxBox = heatRad * 1.85;
      if (abs(rel.x) > maxBox || abs(rel.y) > maxBox) continue;
      vec2 fw = uFireWind[i];
      float windLen = length(fw);
      vec2 windDir = windLen > 0.001 ? (fw / windLen) : vec2(1.0, 0.0);
      float along = dot(rel, windDir);
      vec2 perp = rel - windDir * along;
      float effAlong = along > 0.0 ? along / (1.0 + min(0.85, windLen * 0.015)) : along * 1.08;
      float dist = length(perp + windDir * effAlong);
      if (dist < heatRad) {
        float coreSuppress = smoothstep(fp.z * 0.20, fp.z * 0.80, dist);
        float falloff = 1.0 - smoothstep(fp.z * 0.40, heatRad, dist);
        float w = falloff * (0.45 + 0.55 * coreSuppress) * clamp(fp.w, 0.0, 1.2);
        totalHeat += w;
        netWindWorld += fw * w;
        if (dist > 0.5) {
          radialAccum += (rel / dist) * w;
        }
      }
    }

    if (totalHeat > 0.01) {
      float heatAmt = min(1.0, totalHeat) * uHeatShimmer;
      vec2 advect = (radialAccum * 0.55 + normalize(netWindWorld) * 0.45) * (uTime * 6.5);
      vec3 hNoise1 = noise2DAndGrad(worldPos * 0.14 - advect);
      vec3 hNoise2 = noise2DAndGrad(worldPos * 0.29 - advect * 1.35 + hNoise1.yz * 0.35);
      vec2 shimmerGrad = worldDirToScreenUv(hNoise1.yz * 0.6 + hNoise2.yz * 0.4);
      uv = clamp(uv + shimmerGrad * texel * (2.05 * heatAmt), vec2(0.001), vec2(0.999));
    }
  }

  // --- Exact Material G-Buffer Lookup -----------------------------------------------------------------------
  vec2 matTexel = 1.0 / max(uMatSize, vec2(1.0));
  int matId = 0;
  int subId = 0;
  float matParam = 0.0;
  float matAlpha = 0.0;
  vec2 meniscusN = vec2(0.0);
  sampleMaterial(uv, matTexel, matId, subId, matParam, matAlpha, meniscusN);

  bool isWaterBody = (matId == 5);
  bool isPuddleWater = (matId == 6);
  bool isLiquidA = (matId == 7);
  bool isLiquidB = (matId == 8);
  bool isStainLiquid = (isLiquidA || isLiquidB);
  bool isOil = (isLiquidA && subId == 2);
  bool isNonFreezingLiquid =
    (isLiquidA && (subId == 0 || subId == 1 || subId == 2 || subId == 4)) || // fuel, diesel, oil, alcohol
    (isLiquidB && (subId == 0 || subId == 3 || subId == 4));                 // coolant, brake_fluid, washer_fluid
  bool isRoad = (matId == 4 || matId == 3);
  bool isEarthOrDirt = (matId == 1 || matId == 2);

  // --- Initial sample & Material-Driven UV Refraction (Water Bodies, Puddles & Translucent Stains) ----------
  vec3 cRaw = fetchSrc(uv);
  float waterMask = (isWaterBody && uFreezing < 0.5 && uWaterShader > 0.001) ? uWaterShader : 0.0;
  float puddleBasinMask = (isPuddleWater && uFreezing < 0.5 && uWaterShader > 0.001)
    ? smoothstep(0.18, 0.38, matParam) * clamp(matAlpha * 1.15, 0.0, 1.0) * uWaterShader
    : 0.0;

  vec2 waveN = vec2(0.0);
  float wakeFoam = 0.0;
  float crestHighlight = 0.0;

  if (waterMask > 0.01) {
    bool inRiver = (worldPos.y >= -4250.0 && worldPos.y <= -1750.0 && worldPos.x >= -3500.0 && worldPos.x <= 50500.0);
    waveN = computeWaterWaveNormal(worldPos, uTime, inRiver, wakeFoam, crestHighlight)
          + computeRaindropRipples(worldPos, uTime, uRain) * 0.65;
    vec2 refrUv = clamp(uv + waveN * texel * (0.7 + 2.6 * gWaterDepth01) * waterMask, vec2(0.001), vec2(0.999));
    vec4 mRefr = texture(uMat, refrUv);
    if (mRefr.a > 0.45 && classifyMatCode(mRefr.r * 255.0) == 5) {
      cRaw = mix(cRaw, fetchSrc(refrUv), waterMask * 0.85);
    }
  } else if (puddleBasinMask > 0.01) {
    waveN = computePuddleWaveNormal(worldPos, uTime, matParam) * 0.55
          + computeRaindropRipples(worldPos, uTime, uRain)
          + meniscusN * 0.16;
    vec2 refrUv = clamp(uv + waveN * texel * 0.85 * puddleBasinMask, vec2(0.001), vec2(0.999));
    vec4 mRefr = texture(uMat, refrUv);
    if (mRefr.a > 0.45 && classifyMatCode(mRefr.r * 255.0) == 6) {
      cRaw = mix(cRaw, fetchSrc(refrUv), puddleBasinMask * 0.55);
    }
  } else if (isStainLiquid && (uFreezing < 0.5 || isNonFreezingLiquid)) {
    // Viscosity-scaled capillary wave responsiveness + contact-angle meniscus bending
    float viscWave = 0.65;
    float meniscusScale = 1.05;
    float refrStrength = 0.85;
    if (isLiquidA) {
      if (subId == 0) { viscWave = 0.36; meniscusScale = 0.60; refrStrength = 0.45; }       // fuel
      else if (subId == 1) { viscWave = 0.24; meniscusScale = 0.85; refrStrength = 0.65; }  // diesel
      else if (subId == 2) { viscWave = 0.12; meniscusScale = 1.35; refrStrength = 0.20; }  // motor oil (opaque core)
      else if (subId == 3) { viscWave = 0.16; meniscusScale = 0.75; refrStrength = 1.15; }  // culinary oil / honey (smooth golden lens)
      else if (subId == 4) { viscWave = 0.65; meniscusScale = 0.32; refrStrength = 0.70; }  // alcohol (low surface tension)
      else if (subId == 5) { viscWave = 0.58; meniscusScale = 0.70; refrStrength = 0.75; }  // wine
      else if (subId == 6) { viscWave = 0.60; meniscusScale = 0.72; refrStrength = 0.78; }  // beer / kvas
      else { viscWave = 0.20; meniscusScale = 0.95; refrStrength = 0.40; }                  // juice / sauce / jam
    } else {
      if (subId == 0) { viscWave = 0.35; meniscusScale = 1.15; refrStrength = 1.15; }       // coolant
      else if (subId == 1) { viscWave = 0.38; meniscusScale = 0.95; refrStrength = 0.32; }  // sewage
      else if (subId == 2) { viscWave = 0.16; meniscusScale = 1.42; refrStrength = 0.28; }  // blood
      else if (subId == 3) { viscWave = 0.26; meniscusScale = 1.32; refrStrength = 1.45; }  // brake fluid (clear polyglycol lens)
      else if (subId == 4) { viscWave = 0.88; meniscusScale = 0.72; refrStrength = 1.10; }  // washer fluid
      else if (subId == 5) { viscWave = 0.32; meniscusScale = 1.25; refrStrength = 0.25; }  // milk
      else if (subId == 6) { viscWave = 0.78; meniscusScale = 0.82; refrStrength = 0.85; }  // coffee / tea
      else { viscWave = 0.48; meniscusScale = 1.10; refrStrength = 0.72; }                  // detergent
    }
    vec2 capW = computePuddleWaveNormal(worldPos, uTime * mix(0.25, 0.95, viscWave), matParam) * viscWave
              + computeRaindropRipples(worldPos, uTime, uRain) * (0.25 + 0.65 * viscWave);
    waveN = capW + meniscusN * meniscusScale;
    vec2 refrUv = clamp(uv + waveN * texel * refrStrength * matAlpha, vec2(0.001), vec2(0.999));
    vec4 mRefr = texture(uMat, refrUv);
    if (mRefr.a > 0.45 && classifyMatCode(mRefr.r * 255.0) == matId) {
      cRaw = mix(cRaw, fetchSrc(refrUv), matAlpha * min(0.75, refrStrength * 0.52));
    }
  }

  // --- colour fetch with optional lens fringing -------------------------------------------------------------
  vec3 c = cRaw;
  vec2 cen = uv - 0.5;
  float r2 = dot(cen * vec2(uOutSize.x / uOutSize.y, 1.0), cen * vec2(uOutSize.x / uOutSize.y, 1.0));
  if (uChroma > 0.001) {
    vec2 off = cen * (uChroma * 0.012 * r2);
    c.r = fetchSrc(uv + off).r;
    c.b = fetchSrc(uv - off).b;
  }

  // --- CAS-style sharpening (restores crispness after render-scale upscale) ---------------------------------
  bool hasCasTaps = false;
  vec2 casLumaGrad = vec2(0.0);
  if (uSharp > 0.001) {
    vec3 b = texture(uSrc, uv + vec2(0.0,  texel.y)).rgb;
    vec3 d = texture(uSrc, uv + vec2(-texel.x, 0.0)).rgb;
    vec3 f = texture(uSrc, uv + vec2( texel.x, 0.0)).rgb;
    vec3 h = texture(uSrc, uv + vec2(0.0, -texel.y)).rgb;
    hasCasTaps = true;
    casLumaGrad = vec2(luma(f) - luma(d), luma(b) - luma(h)) * 1.15;
    vec3 mn = min(min(min(d, c), min(f, b)), h);
    vec3 mx = max(max(max(d, c), max(f, b)), h);
    vec3 amp = sqrt(clamp(min(mn, 1.0 - mx) / max(mx, vec3(1e-4)), 0.0, 1.0));
    vec3 w = amp * (-1.0 / mix(8.0, 5.0, clamp(uSharp, 0.0, 1.0)));
    vec3 rcp = 1.0 / (1.0 + 4.0 * w);
    c = clamp((b * w + d * w + f * w + h * w + c) * rcp, 0.0, 1.0);
  }

  float l0 = luma(c);

  // --- Procedural Material Micro-Normals (Asphalt Aggregate, Concrete Grain, Soil Biomes, Tire Ruts, Snowdrifts) --------
  vec2 matMicroN = vec2(0.0);
  vec2 cachedRutGrad = vec2(0.0);
  float bladeRoadClear = 0.0;
  float bladeEarthClear = 0.0;
  if ((isRoad || isEarthOrDirt) && matAlpha > 0.90) {
    vec3 clNoise1 = noise2DAndGrad(worldPos * 0.22 + vec2(3.7, -8.2));
    vec3 clNoise2 = noise2DAndGrad(worldPos * 0.88 + vec2(-11.4, 5.1));
    float clEdgeTear = (clNoise1.x - 0.5) * 0.36 + (clNoise2.x - 0.5) * 0.22;
    float nakatStreak = smoothstep(0.28, 0.78, clNoise1.x * 0.62 + clNoise2.x * 0.38);
    float rawClear = smoothstep(0.910, 0.976, matAlpha + clEdgeTear * 0.026);
    float residualFrost = (1.0 - smoothstep(0.58, 0.94, rawClear)) * nakatStreak * 0.30;
    float modulatedClear = clamp(rawClear - residualFrost, 0.0, 1.0);
    bladeRoadClear = isRoad ? modulatedClear : 0.0;
    bladeEarthClear = isEarthOrDirt ? modulatedClear : 0.0;
  }
  float roadSkidMask = (isRoad && matAlpha < 0.91) ? clamp((matAlpha - 0.52) * 2.15, 0.0, 1.0) : 0.0;
  float offroadRutMask = (isEarthOrDirt && matAlpha < 0.91) ? clamp((matAlpha - 0.52) * 2.15, 0.0, 1.0) : 0.0;

  if (isRoad) {
    vec3 ag1 = noise2DAndGrad(worldPos * 0.72);
    vec3 ag2 = noise2DAndGrad(worldPos * 2.10 + vec2(17.3, -9.1));
    float rutSmooth = smoothstep(0.58, 0.86, matParam);
    float granScale = ((matId == 4) ? 0.036 : 0.026) * (1.0 - rutSmooth * 0.25) * (1.0 - roadSkidMask * 0.65);
    matMicroN = worldDirToScreenUv(ag1.yz * 0.55 + ag2.yz * 0.45) * granScale;
    if (uSnow > 0.01) {
      float rutMask = max(rutSmooth, roadSkidMask);
      vec3 snN = noise2DAndGrad(worldPos * 0.16 + vec2(5.2, 11.8));
      matMicroN = mix(matMicroN, worldDirToScreenUv(snN.yz) * 0.065, uSnow * (1.0 - max(rutMask * 0.75, bladeRoadClear * 0.92)));
    }
  } else if (isEarthOrDirt) {
    vec3 er1 = noise2DAndGrad(worldPos * 0.34);
    vec3 er2 = noise2DAndGrad(worldPos * 1.15 + vec2(-13.4, 7.9));
    float earthScale = (matId == 2) ? ((matParam < 0.42) ? 0.072 : 0.058) : 0.045;
    vec2 baseEarthGrad = er1.yz * 0.65 + er2.yz * 0.35;

    if (matId == 1 && matParam < 0.25) {
      float furrowDeriv = cos(worldPos.y * 0.78 + er1.x * 1.4) * 0.85;
      baseEarthGrad = mix(baseEarthGrad, vec2(er2.y * 0.4, furrowDeriv), 0.65);
      earthScale = 0.064;
    } else if (matId == 1 && matParam >= 0.25 && matParam < 0.42) {
      float wLen = length(uWind);
      vec2 wDir = wLen > 0.1 ? (uWind / wLen) : vec2(0.92, 0.39);
      float ripplePhase = dot(worldPos, wDir) * 0.55 - uWindPhase * 0.15 + er1.x * 1.8;
      vec2 duneGrad = wDir * cos(ripplePhase) * 0.75 + er2.yz * 0.25;
      baseEarthGrad = duneGrad;
      earthScale = 0.048;
    }
    matMicroN = worldDirToScreenUv(baseEarthGrad) * earthScale;

    // 3D Offroad Tire Rut normal perturbation from uMat.b screen-space height gradient (material-guarded)
    if (offroadRutMask > 0.01) {
      vec4 mRL = texture(uMat, clamp(uv + vec2(-matTexel.x * 1.5, 0.0), vec2(0.001), vec2(0.999)));
      vec4 mRR = texture(uMat, clamp(uv + vec2( matTexel.x * 1.5, 0.0), vec2(0.001), vec2(0.999)));
      vec4 mRD = texture(uMat, clamp(uv + vec2(0.0, -matTexel.y * 1.5), vec2(0.001), vec2(0.999)));
      vec4 mRU = texture(uMat, clamp(uv + vec2(0.0,  matTexel.y * 1.5), vec2(0.001), vec2(0.999)));
      float rL = (mRL.a >= 0.45 && mRL.b < 0.91 && classifyMatCode(mRL.r * 255.0) == matId) ? clamp((mRL.b - 0.52) * 2.15, 0.0, 1.0) : offroadRutMask;
      float rR = (mRR.a >= 0.45 && mRR.b < 0.91 && classifyMatCode(mRR.r * 255.0) == matId) ? clamp((mRR.b - 0.52) * 2.15, 0.0, 1.0) : offroadRutMask;
      float rD = (mRD.a >= 0.45 && mRD.b < 0.91 && classifyMatCode(mRD.r * 255.0) == matId) ? clamp((mRD.b - 0.52) * 2.15, 0.0, 1.0) : offroadRutMask;
      float rU = (mRU.a >= 0.45 && mRU.b < 0.91 && classifyMatCode(mRU.r * 255.0) == matId) ? clamp((mRU.b - 0.52) * 2.15, 0.0, 1.0) : offroadRutMask;
      cachedRutGrad = vec2(rR - rL, rU - rD);
      vec2 rutWallN = -cachedRutGrad * 0.18;
      matMicroN = mix(matMicroN, matMicroN * 0.45 + rutWallN, min(1.0, offroadRutMask * 1.35));
    }

    if (uSnow > 0.01) {
      vec3 drift1 = noise2DAndGrad(worldPos * 0.055);
      vec3 drift2 = noise2DAndGrad(worldPos * 0.22 + vec2(19.1, -6.4));
      matMicroN = mix(matMicroN, worldDirToScreenUv(drift1.yz * 0.65 + drift2.yz * 0.35) * 0.085, uSnow * (1.0 - max(offroadRutMask * 0.65, bladeEarthClear * 0.90)));
    }
  }

  // Pre-fetch single center lightmap & wide bloom samples once and reuse across all material/GI blocks
  float lampHere = (uLightOn > 0.5) ? (1.0 - texture(uLight, uv).a) : 0.0;
  // Lightmap-driven surface illumination (0 in pitch-black night forest, 1 in daylight or headlight beams)
  float localLightGain = (uLightOn > 0.5) ? smoothstep(0.28, 0.85, lampHere) : uDay;
  vec3 wide = (uGi > 0.001 || isRoad || isEarthOrDirt || isStainLiquid) ? texture(uBloomWide, uv).rgb : vec3(0.0);

  // --- micro relief: luminance read as height + material micro-normals, lit by sun, lamps, and fires --------
  vec2 g = vec2(0.0);
  if (uRelief > 0.001 || uFireCount > 0) {
    vec2 lumaGrad;
    if (hasCasTaps) {
      lumaGrad = casLumaGrad;
    } else {
      float hl = luma(texture(uSrc, uv + vec2(-texel.x * 1.5, 0.0)).rgb);
      float hr = luma(texture(uSrc, uv + vec2( texel.x * 1.5, 0.0)).rgb);
      float hd = luma(texture(uSrc, uv + vec2(0.0, -texel.y * 1.5)).rgb);
      float hu = luma(texture(uSrc, uv + vec2(0.0,  texel.y * 1.5)).rgb);
      lumaGrad = vec2(hr - hl, hu - hd);
    }
    // Painted vehicle/building/prop colors should NOT be heavily embossed as height bumps; preserve full relief on terrain/roads
    float lumaBumpGain = (matId == 0) ? 0.16 : 0.75;
    bool isThickFlatteningFilm = isStainLiquid && !(isLiquidA && subId == 4);
    float subRoughSuppress = isThickFlatteningFilm
      ? (1.0 - smoothstep(0.14, 0.62, matParam) * matAlpha * (isOil ? 0.88 : 0.72))
      : 1.0;
    g = (lumaGrad * lumaBumpGain + matMicroN) * subRoughSuppress + waveN * max(max(waterMask, puddleBasinMask), isStainLiquid ? matAlpha * 0.25 : 0.0) * 0.14;
    float shade = 1.0 - l0 * 0.55;

    if (uRelief > 0.001) {
      float sunLit = clamp(-dot(g, uSun) * 3.0, -0.32, 0.32);
      c *= 1.0 + sunLit * uRelief * mix(0.5, 1.0, uDay) * shade;
      if (uLightOn > 0.5 && lampHere > 0.05) {
        vec2 lt = vec2(12.0) / uLightSize;
        float lL = 1.0 - texture(uLight, uv + vec2(-lt.x, 0.0)).a;
        float lR = 1.0 - texture(uLight, uv + vec2( lt.x, 0.0)).a;
        float lD = 1.0 - texture(uLight, uv + vec2(0.0, -lt.y)).a;
        float lU = 1.0 - texture(uLight, uv + vec2(0.0,  lt.y)).a;
        vec2 lg = vec2(lR - lL, lU - lD);
        float lm = length(lg);
        vec2 toLight = lg / max(lm, 1e-4);
        float lampLit = clamp(-dot(g, toLight) * 4.0, -0.5, 0.5);
        c *= 1.0 + lampLit * uRelief * smoothstep(0.0, 0.05, lm) * smoothstep(0.05, 0.5, lampHere) * (0.4 + 0.6 * (1.0 - uDay)) * shade;
      }
    }

    // Dynamic per-fire normal-mapped surface relief & warm blackbody ground bounce
    if (uFireCount > 0 && uFireLighting > 0.001) {
      vec3 fireBounceAccum = vec3(0.0);
      float effRelief = max(uRelief, 0.35);
      float fluidSpecMask = max(max(waterMask, puddleBasinMask), isStainLiquid ? matAlpha : 0.0);
      for (int i = 0; i < 16; i++) {
        if (i >= uFireCount) break;
        vec4 fp = uFirePosRad[i];
        float lightReach = max(65.0, fp.z * 5.2);
        vec2 toFireWorld = fp.xy - worldPos;
        if (abs(toFireWorld.x) > lightReach || abs(toFireWorld.y) > lightReach) continue;
        float distSq = dot(toFireWorld, toFireWorld);
        if (distSq < lightReach * lightReach && distSq > 0.25) {
          float dist = sqrt(distSq);
          float fi = float(i);
          float flick = 1.0
            + 0.09 * sin(uTime * 13.7 + fi * 2.31 + fp.x * 0.05)
            + 0.06 * cos(uTime * 22.9 - fi * 1.73 + fp.y * 0.05);
          float normDist = dist / lightReach;
          float atten = pow(max(0.0, 1.0 - normDist), 2.15) * clamp(fp.w, 0.0, 1.3) * flick;

          vec2 toFireUv = worldDirToScreenUv(toFireWorld / dist);
          float slopeLit = clamp(-dot(g, toFireUv) * 5.2, -0.25, 0.75);
          vec3 fireTint = mix(vec3(0.96, 0.32, 0.05), vec3(1.0, 0.76, 0.32), smoothstep(0.55, 0.08, normDist));

          float rimBoost = max(0.0, slopeLit) * effRelief * 1.35;
          float diffuseWarm = (0.10 + 0.22 * (1.0 - uDay)) * (0.65 + 0.35 * slopeLit);
          float wetSpec = 0.0;
          if ((uWet > 0.01 && (isRoad || isEarthOrDirt)) || fluidSpecMask > 0.01) {
            float waveFacet = 0.5 + 0.5 * clamp(dot(waveN + g * 2.0, toFireUv), -1.0, 1.0);
            wetSpec = max(uWet * 0.45 * float(isRoad || isEarthOrDirt), fluidSpecMask * 0.88) * waveFacet * 0.44;
          }
          fireBounceAccum += fireTint * atten * ((rimBoost + diffuseWarm) * shade + wetSpec);
        }
      }
      c += fireBounceAccum * uFireLighting * (c * 0.65 + 0.35);
    }
  }

  // Shared sky reflection palette & local artificial lighting helper
  vec3 daySkyCol = mix(vec3(0.45, 0.68, 0.88), vec3(0.95, 0.78, 0.58), clamp(1.0 - uDay * 1.15, 0.0, 1.0));
  vec3 nightSkyCol = vec3(0.05, 0.09, 0.16);
  vec3 skyCol = mix(nightSkyCol, daySkyCol, uDay);
  vec3 sunGlintCol = mix(vec3(0.55, 0.72, 0.96) * 0.38, vec3(1.0, 0.96, 0.84), uDay);
  vec3 rawLightCol = (uLightColOn > 0.5 && lampHere > 0.01) ? texture(uLightCol, uv).rgb : vec3(0.0);
  float lcMax = max(rawLightCol.r, max(rawLightCol.g, rawLightCol.b));
  vec3 normLightCol = (lcMax > 0.008) ? (rawLightCol / lcMax) : vec3(1.0, 0.92, 0.76);
  vec3 localLightCol = (uLightColOn > 0.5 && lcMax > 0.008)
    ? mix(vec3(1.0, 0.92, 0.76), normLightCol, smoothstep(0.01, 0.14, lcMax))
    : vec3(1.0, 0.92, 0.76);
  float dayBloomDamp = mix(1.0, 0.16, uDay) * (1.0 - smoothstep(0.12, 0.55, uSnow) * 0.92); // Prevents sunny white cars/snow from blooming onto puddles & roads in daylight
  float snowMeltDamp = smoothstep(0.15, 0.65, uSnow); // Used to prevent additive bloom/glint blowout on bright white snow
  float liqBloomScale = mix(1.0, 0.15, uDay) * (1.0 - snowMeltDamp * 0.90);
  const vec3 VIEW_REFL = vec3(0.0, -0.77, 0.64);

  // ============================================================================
  // SHADER 1: DEEP / FLOWING WATER BODIES (River "Быстрица", Salt Lakes, Fountain)
  // ============================================================================
  if (isWaterBody) {
    if (uFreezing > 0.5) {
      // Frozen River / Lake Crystalline Ice Shader
      vec3 iceN1 = noise2DAndGrad(worldPos * 0.15);
      vec3 iceN2 = noise2DAndGrad(worldPos * 0.65 + vec2(31.2, -14.8));
      vec2 iceGrad = worldDirToScreenUv(iceN1.yz * 0.6 + iceN2.yz * 0.4);
      float iceSun = dot(normalize(iceGrad + uSun * 0.35), uSun);
      float iceGlaze = pow(clamp(iceSun, 0.0, 1.0), 18.0) * 0.32;
      float frostSparkle = step(0.965, hash(floor(worldPos * 2.4) + floor(uCamPos * 0.02))) * (0.35 * uDay + 0.65 * lampHere);
      vec3 reflBloom = texture(uBloomWide, clamp(uv + iceGrad * 0.008, vec2(0.001), vec2(0.999))).rgb;
      c = mix(c, skyCol * 1.08, 0.12);
      c += sunGlintCol * iceGlaze + vec3(0.88, 0.95, 1.0) * frostSparkle * 0.55 + reflBloom * 0.65 * dayBloomDamp;
    } else if (waterMask > 0.01) {
      float waveSlopeMag = length(waveN);
      float sunDot = dot(waveN, uSun);

      // 1. Subsurface scattering (SSS) in translucent emerald-cyan wave crests + dark optical troughs
      float sssCrest = clamp(sunDot * 0.75 + crestHighlight * 0.65, -0.45, 1.0);
      vec3 sssTint = mix(vec3(0.02, 0.14, 0.22), vec3(0.10, 0.56, 0.64), uDay);
      c += sssTint * waterMask * max(0.0, sssCrest) * 0.20;
      c *= 1.0 + clamp(sunDot * 0.18, -0.14, 0.16) * waterMask;

      // 2. Schlick Fresnel on the real wave normal + procedural sky / cloud reflection.
      vec3 waterN = normalize(vec3(-waveN, 1.0));
      float sunE = clamp(uSunElev, 0.05, 1.0);
      float cosV = clamp(dot(waterN, VIEW_REFL), 0.0, 1.0);
      float fresnel = 0.02 + 0.98 * pow(1.0 - cosV, 5.0);
      vec3 skyRefl = waterSkyRadiance(reflect(-VIEW_REFL, waterN), worldPos, sunE);
      float skyAmt = clamp(fresnel * 1.7, 0.0, 0.30);
      c = mix(c, skyRefl, waterMask * skyAmt);

      // 3. Sun / moon glitter: Blinn-Phong around the half vector between the 3D light direction and the eye vector.
      //    A facet sparkles only when its tilt matches the half vector, so glints follow sun height (rough lobe at dawn/dusk,
      //    tight at noon) and vanish under rain / overcast instead of shimmering at a fixed strength. The eye is tilted
      //    slightly away from the sun (like a real perspective view across the glitter path); a strict nadir eye would
      //    hide almost all glints when the sun is low.
      vec2 sunXY = length(uSun) > 1e-3 ? normalize(uSun) : vec2(0.0, 1.0);
      vec3 lightDir = normalize(vec3(sunXY * sqrt(max(0.0, 1.0 - sunE * sunE)), sunE));
      vec3 eyeGlint = normalize(vec3(-sunXY * 0.42, 1.0));
      vec3 halfV = normalize(lightDir + eyeGlint);
      float nDotH = max(dot(waterN, halfV), 0.0);
      float glintBroad = pow(nDotH, mix(16.0, 42.0, sunE)) * 0.14;
      float glintSharp = pow(nDotH, mix(90.0, 260.0, sunE)) * 0.60;
      float clearSky = 1.0 - 0.85 * uRain;
      c += sunGlintCol * waterMask * (glintBroad + glintSharp) * clearSky;

      // 4. Porous Cellular Aerated Whitewater Foam
      if (wakeFoam > 0.005) {
        float localLit = max(uDay * (0.76 + 0.24 * clamp(sunDot, -0.4, 1.0)), (uLightOn > 0.5) ? (lampHere * 0.88 + 0.14) : 0.18);
        vec3 foamCol = mix(vec3(0.74, 0.87, 0.95), vec3(0.97, 0.99, 1.0), uDay) * localLit;
        c = mix(c, foamCol, clamp(waterMask * wakeFoam, 0.0, 0.92));
      }

      // 5. Dynamic lightmap & bloom reflections on water
      vec2 reflUv = clamp(uv + waveN * 0.015, vec2(0.001), vec2(0.999));
      vec3 reflBloom = texture(uBloom, reflUv).rgb + texture(uBloomWide, reflUv).rgb * 0.85;
      float waveFacetHighlight = 0.65 + 0.75 * clamp(dot(waveN, vec2(0.707, -0.707)), -0.6, 1.0);
      c += reflBloom * waterMask * waveFacetHighlight * mix(1.55, 0.65, uDay);

      if (uLightOn > 0.5) {
        vec2 wReflUv = clamp(uv + waveN * 0.018, vec2(0.001), vec2(0.999));
        float litPerturbed = 1.0 - texture(uLight, wReflUv).a;
        float specRipple = max(0.0, litPerturbed - lampHere * 0.65) + litPerturbed * pow(max(0.0, waveSlopeMag * 0.75), 2.0);
        vec3 wLightCol = localLightCol;
        if (uLightColOn > 0.5) {
          vec3 wc = texture(uLightCol, wReflUv).rgb;
          float wcMax = max(wc.r, max(wc.g, wc.b));
          if (wcMax > 0.008) wLightCol = mix(localLightCol, wc / wcMax, smoothstep(0.01, 0.14, wcMax));
        }
        vec3 artificialSpecCol = mix(wLightCol, reflBloom * 1.6 + wLightCol * 0.55, 0.55);
        c += artificialSpecCol * waterMask * specRipple * (0.28 + 0.55 * (1.0 - uDay));
      }
    }
  }

  // ============================================================================
  // SHADER 2: WATER PUDDLES & SPILLED WATER (MAT_PUDDLE_WATER)
  // ============================================================================
  else if (isPuddleWater) {
    float pAlpha = clamp(matAlpha * 1.15, 0.0, 1.0);
    // Outer porous wet capillary darkening collar around puddle shore
    float soakRing = smoothstep(0.01, 0.14, matParam) * (1.0 - smoothstep(0.16, 0.34, matParam));
    c *= 1.0 - (0.34 + 0.14 * snowMeltDamp) * soakRing * pAlpha;

    if (uFreezing > 0.5) {
      // Frozen road puddle (Наледь / Тонкий лёд на асфальте)
      vec3 iceG = noise2DAndGrad(worldPos * 0.45);
      vec2 iceN = worldDirToScreenUv(iceG.yz) * 0.25 + meniscusN * 0.45;
      float iceSpec = pow(clamp(dot(normalize(iceN + uSun * 0.45), uSun), 0.0, 1.0), 22.0) * 0.26 * (1.0 - snowMeltDamp * 0.65);
      vec3 reflB = texture(uBloomWide, clamp(uv + iceN * 0.006, vec2(0.001), vec2(0.999))).rgb;
      c = mix(c, mix(skyCol * 0.96, vec3(0.56, 0.68, 0.80), snowMeltDamp), 0.22 * pAlpha * smoothstep(0.12, 0.35, matParam));
      c += (sunGlintCol * iceSpec + reflB * 0.85 * liqBloomScale) * pAlpha;
    } else if (puddleBasinMask > 0.01) {
      float slopeMag = length(waveN);
      // Dark wet substrate beneath shallow water + cool melt depression (проталина) on snow
      float depthTerm = smoothstep(0.22, 0.88, matParam);
      if (snowMeltDamp > 0.1) {
        vec3 meltWater = vec3(0.32, 0.44, 0.56) * max(0.25, uDay * 0.85 + lampHere * 0.7);
        c = mix(c, meltWater, puddleBasinMask * snowMeltDamp * 0.55);
      }
      c *= 1.0 - (0.28 + 0.08 * depthTerm) * puddleBasinMask * (1.0 - snowMeltDamp * 0.45);
      c *= mix(vec3(1.0), vec3(0.86, 0.93, 0.99), puddleBasinMask * 0.35);

      // Calm physical Schlick Fresnel sky reflection (restrained so flat water doesn't look like a bumpy grey stone)
      vec3 pN = normalize(vec3(-waveN * 0.52 - meniscusN * 0.22, 1.0));
      float sunE = clamp(uSunElev, 0.05, 1.0);
      float cosV = clamp(dot(pN, VIEW_REFL), 0.0, 1.0);
      float fresnel = 0.02 + 0.98 * pow(1.0 - cosV, 5.0);
      vec3 pSkyRefl = waterSkyRadiance(reflect(-VIEW_REFL, pN), worldPos, sunE);
      float skyAmt = clamp(fresnel * (0.95 + 0.35 * depthTerm), 0.04, 0.22) * (1.0 - snowMeltDamp * 0.55);
      c = mix(c, pSkyRefl, puddleBasinMask * skyAmt);

      // Subtle solar/lunar sparkle + soft meniscus glint
      vec2 sunXY = length(uSun) > 1e-3 ? normalize(uSun) : vec2(0.0, 1.0);
      vec3 lightDir = normalize(vec3(sunXY * sqrt(max(0.0, 1.0 - sunE * sunE)), sunE));
      vec3 eyeGlint = normalize(vec3(-sunXY * 0.42, 1.0));
      vec3 halfV = normalize(lightDir + eyeGlint);
      float nDotH = max(dot(pN, halfV), 0.0);
      float menRimSpec = smoothstep(0.04, 0.28, length(meniscusN)) * 0.16;
      float pGlint = (pow(nDotH, mix(32.0, 96.0, sunE)) * 0.12 + pow(nDotH, mix(130.0, 300.0, sunE)) * 0.38 + menRimSpec * pow(nDotH, 14.0)) * (1.0 - snowMeltDamp * 0.72);
      float clearSky = 1.0 - 0.82 * uRain;
      c += sunGlintCol * puddleBasinMask * pGlint * clearSky;

      // Headlight, taillight, neon, and streetlamp reflections (heavily dampened on daytime snow)
      vec2 pReflUv = clamp(uv + waveN * 0.010, vec2(0.001), vec2(0.999));
      vec3 pBloom = texture(uBloom, pReflUv).rgb + texture(uBloomWide, pReflUv).rgb * 0.95;
      c += pBloom * puddleBasinMask * (liqBloomScale * 1.35);

      if (uLightOn > 0.5) {
        vec2 pLightUv = clamp(uv + waveN * 0.012, vec2(0.001), vec2(0.999));
        float litP = 1.0 - texture(uLight, pLightUv).a;
        float rippleSpec = max(0.0, litP - lampHere * 0.55) + litP * smoothstep(0.05, 0.45, slopeMag) * 0.45;
        vec3 pLightCol = localLightCol;
        if (uLightColOn > 0.5) {
          vec3 pc = texture(uLightCol, pLightUv).rgb;
          float pcMax = max(pc.r, max(pc.g, pc.b));
          if (pcMax > 0.008) pLightCol = mix(localLightCol, pc / pcMax, smoothstep(0.01, 0.14, pcMax));
        }
        c += mix(pLightCol, pBloom * 1.3 + pLightCol * 0.62, 0.5) * puddleBasinMask * rippleSpec * (0.35 + 0.65 * (1.0 - uDay));
      }
    }
  }

  // ============================================================================
  // SHADERS 3..10: HYDROCARBONS, OILS, SPIRITS, FERMENTED LIQUIDS & JUICES (MAT_LIQUID_A)
  // ============================================================================
  else if (isLiquidA) {
    float sAlpha = clamp(matAlpha * 1.22, 0.0, 1.0);
    float menMag = length(meniscusN);
    float sunE = clamp(uSunElev, 0.05, 1.0);
    vec2 sunXY = length(uSun) > 1e-3 ? normalize(uSun) : vec2(0.0, 1.0);
    vec3 lightDir = normalize(vec3(sunXY * sqrt(max(0.0, 1.0 - sunE * sunE)), sunE));
    vec3 eyeGlint = normalize(vec3(-sunXY * 0.42, 1.0));
    vec3 halfV = normalize(lightDir + eyeGlint);
    float clearSky = 1.0 - 0.82 * uRain;
    float wideLit = luma(wide) * (1.0 - snowMeltDamp * 0.88) * mix(1.0, 0.30, uDay);
    float ambientLit = clamp(uDay * 0.78 + lampHere * 0.82 + wideLit * 0.85, 0.16, 1.02);
    float glintDamp = 1.0 - snowMeltDamp * 0.72;

    if (subId == 0 || subId == 1) {
      // Sample wider material ring to gate thin-film Newton rainbow strictly to wet pavement or water.
      // Fall back to a wider tap if the inner tap still lands inside the same large/zoomed-in stain.
      float ringInner = 28.0;
      float ringOuter = 72.0;
      int m0 = classifyMatCode(texture(uMat, clamp(uv + matTexel * vec2(ringInner, 0.0), vec2(0.001), vec2(0.999))).r * 255.0);
      if (m0 == 7) m0 = classifyMatCode(texture(uMat, clamp(uv + matTexel * vec2(ringOuter, 0.0), vec2(0.001), vec2(0.999))).r * 255.0);
      int m1 = classifyMatCode(texture(uMat, clamp(uv + matTexel * vec2(-ringInner, 0.0), vec2(0.001), vec2(0.999))).r * 255.0);
      if (m1 == 7) m1 = classifyMatCode(texture(uMat, clamp(uv + matTexel * vec2(-ringOuter, 0.0), vec2(0.001), vec2(0.999))).r * 255.0);
      int m2 = classifyMatCode(texture(uMat, clamp(uv + matTexel * vec2(0.0, ringInner), vec2(0.001), vec2(0.999))).r * 255.0);
      if (m2 == 7) m2 = classifyMatCode(texture(uMat, clamp(uv + matTexel * vec2(0.0, ringOuter), vec2(0.001), vec2(0.999))).r * 255.0);
      int m3 = classifyMatCode(texture(uMat, clamp(uv + matTexel * vec2(0.0, -ringInner), vec2(0.001), vec2(0.999))).r * 255.0);
      if (m3 == 7) m3 = classifyMatCode(texture(uMat, clamp(uv + matTexel * vec2(0.0, -ringOuter), vec2(0.001), vec2(0.999))).r * 255.0);
      bool nearWater = (m0 == 5 || m0 == 6 || m1 == 5 || m1 == 6 || m2 == 5 || m2 == 6 || m3 == 5 || m3 == 6);
      bool onPaved = (m0 == 3 || m0 == 4 || m1 == 3 || m1 == 4 || m2 == 3 || m2 == 4 || m3 == 3 || m3 == 4);
      float wetIrid = nearWater ? 1.0 : ((onPaved ? 1.0 : 0.0) * smoothstep(0.18, 0.55, uWet) * (1.0 - snowMeltDamp));

      if (subId == 0) {
        // 3A. GASOLINE (Almost colorless hydrocarbon; rainbow interference ONLY on wet road or water)
        c *= 1.0 - (0.24 + 0.14 * snowMeltDamp) * sAlpha;
        float windSpd = length(uWind);
        vec2 wDir = windSpd > 0.2 ? (uWind / windSpd) : vec2(0.94, 0.34);
        vec3 filmN1 = noise2DAndGrad(worldPos * 0.13 - wDir * (uWindPhase * 0.22));
        vec3 filmN2 = noise2DAndGrad(worldPos * 0.31 + vec2(14.2, -8.7) + filmN1.yz * 0.45);
        float opticalThickness = matParam * 2.35 + filmN1.x * 0.85 + filmN2.x * 0.45;
        vec3 phase = opticalThickness * vec3(6.28318 * 1.00, 6.28318 * 1.22, 6.28318 * 1.42) + vec3(0.0, 0.55, 1.15);
        vec3 iridescence = 0.5 + 0.5 * cos(phase);
        float fringeEnv = smoothstep(0.04, 0.22, matParam) * (1.0 - 0.38 * smoothstep(0.72, 0.98, matParam)) * wetIrid;
        float lightMod = max(0.28 + 0.72 * uDay, lampHere * 0.95);
        vec3 fuelSheen = mix(vec3(luma(iridescence)), iridescence, 0.78) * lightMod;
        if (fringeEnv > 0.01) {
          c = mix(c, c * 0.68 + fuelSheen * 0.38, sAlpha * fringeEnv * 0.76);
        }

        vec2 fN2 = meniscusN * 0.75 + worldDirToScreenUv(filmN1.yz * 0.18 + filmN2.yz * 0.14) + waveN * 0.40;
        vec3 fN = normalize(vec3(-fN2, 1.0));
        float fresnel = 0.033 + 0.967 * pow(1.0 - clamp(dot(fN, VIEW_REFL), 0.0, 1.0), 5.0);
        vec3 fSky = waterSkyRadiance(reflect(-VIEW_REFL, fN), worldPos, sunE);
        c = mix(c, fSky * mix(vec3(0.92), 0.78 + 0.40 * iridescence, wetIrid), sAlpha * clamp(fresnel * 1.25, 0.03, 0.20) * (1.0 - snowMeltDamp * 0.55));
        float fuelGlint = pow(max(dot(fN, halfV), 0.0), mix(26.0, 100.0, sunE)) * 0.42 * clearSky * glintDamp;
        vec2 fReflUv = clamp(uv + fN2 * 0.009, vec2(0.001), vec2(0.999));
        vec3 fBloom = texture(uBloom, fReflUv).rgb + texture(uBloomWide, fReflUv).rgb;
        c += (sunGlintCol * mix(vec3(1.0), iridescence, 0.65 * wetIrid) * fuelGlint + fBloom * mix(vec3(1.0), 0.7 + 0.5 * iridescence, wetIrid) * liqBloomScale * 1.25) * sAlpha;

      } else {
        // 3B. DIESEL FUEL (Straw-Amber Distillate; rainbow sheen ONLY on wet road or water)
        float depth = smoothstep(0.05, 0.85, matParam);
        vec3 dieselTrans = exp(-vec3(0.85, 1.40, 3.25) * (matParam * 1.15));
        c *= mix(vec3(1.0), dieselTrans * 0.80, sAlpha);

        vec3 dn1 = noise2DAndGrad(worldPos * 0.075 - vec2(uWindPhase * 0.06, -uWindPhase * 0.04));
        vec3 dn2 = noise2DAndGrad(worldPos * 0.19 + vec2(-9.1, 15.4) + dn1.yz * 0.35);
        float optD = matParam * 1.55 + dn1.x * 0.55 + dn2.x * 0.30;
        vec3 dieselBands = 0.5 + 0.5 * cos(optD * vec3(5.2, 6.4, 7.6) + vec3(0.4, 1.2, 2.3));
        vec3 dieselSlick = mix(vec3(0.42, 0.34, 0.12), dieselBands * vec3(0.88, 0.80, 0.48), 0.62 * wetIrid) * ambientLit;
        float slickEnv = smoothstep(0.06, 0.26, matParam) * (1.0 - 0.30 * smoothstep(0.65, 0.96, matParam));
        c = mix(c, c * 0.74 + dieselSlick * 0.28, sAlpha * slickEnv * mix(0.42, 0.70, wetIrid));

        if (uFreezing > 0.5) {
          float wax = smoothstep(0.35, 0.78, dn2.x * 0.6 + matParam * 0.4);
          c = mix(c, vec3(0.46, 0.44, 0.32) * ambientLit, sAlpha * wax * 0.28);
        }

        vec2 dN2 = meniscusN * 1.05 + waveN * 0.32 + worldDirToScreenUv(dn1.yz * 0.14);
        vec3 dN = normalize(vec3(-dN2, 1.0));
        float fresnel = 0.035 + 0.965 * pow(1.0 - clamp(dot(dN, VIEW_REFL), 0.0, 1.0), 5.0);
        vec3 dSky = waterSkyRadiance(reflect(-VIEW_REFL, dN), worldPos, sunE);
        c = mix(c, dSky * vec3(0.95, 0.92, 0.82), sAlpha * clamp(fresnel * (1.15 + 0.35 * depth), 0.04, 0.26) * (1.0 - snowMeltDamp * 0.55));
        float dGlint = (pow(max(dot(dN, halfV), 0.0), mix(36.0, 120.0, sunE)) * 0.38 + smoothstep(0.02, 0.26, menMag) * 0.22) * clearSky * glintDamp;
        vec2 dReflUv = clamp(uv + dN2 * 0.010, vec2(0.001), vec2(0.999));
        vec3 dBloom = texture(uBloom, dReflUv).rgb + texture(uBloomWide, dReflUv).rgb * 0.95;
        c += (sunGlintCol * dGlint + dBloom * liqBloomScale * 1.35) * sAlpha;
      }

    } else if (subId == 2) {
      // 3C. MOTOR OIL & LUBRICANTS (Beer-Lambert Obsidian Mirror + Bronze Wedge Rim, n = 1.48)
      vec3 oilTrans = exp(-vec3(3.6, 4.9, 6.8) * (matParam * 1.45));
      vec3 darkOilCore = vec3(0.016, 0.018, 0.024) * max(0.25, uDay * 0.85 + lampHere * 0.65);
      vec3 bronzeEdge = vec3(0.24, 0.15, 0.06) * max(0.25, uDay + lampHere * 0.8);
      float coreW = smoothstep(0.08, 0.45, matParam);
      vec3 oilBody = mix(c * oilTrans + bronzeEdge * (1.0 - coreW) * 0.36, darkOilCore, coreW * 0.90);
      c = mix(c, oilBody, sAlpha);

      vec2 oN2 = meniscusN * 1.55 + waveN * 0.20;
      vec3 oN = normalize(vec3(-oN2, 1.0));
      float oFresnel = 0.038 + 0.962 * pow(1.0 - clamp(dot(oN, VIEW_REFL), 0.0, 1.0), 5.0);
      vec3 oSky = waterSkyRadiance(reflect(-VIEW_REFL, oN), worldPos, sunE);
      c = mix(c, oSky * 0.88, sAlpha * clamp(oFresnel * (1.35 + 0.55 * smoothstep(0.06, 0.35, matParam)), 0.06, 0.36) * (1.0 - snowMeltDamp * 0.45));
      float rimSpec = pow(max(dot(oN, halfV), 0.0), mix(52.0, 180.0, sunE)) * (0.28 + 1.10 * smoothstep(0.02, 0.28, menMag)) * clearSky * glintDamp;
      vec2 oReflUv = clamp(uv + oN2 * 0.011, vec2(0.001), vec2(0.999));
      vec3 oBloom = texture(uBloom, oReflUv).rgb + texture(uBloomWide, oReflUv).rgb * 1.0;
      float lampRim = (uLightOn > 0.5) ? lampHere * smoothstep(0.03, 0.28, menMag) * 0.50 : 0.0;
      c += (sunGlintCol * rimSpec * 0.72 + localLightCol * lampRim + oBloom * liqBloomScale * 1.65) * sAlpha;

    } else if (subId == 3) {
      // 3D. CULINARY OIL / RENDERED FAT / HONEY (Smooth Clear Golden Lens, no plastic rim, no snow blowout)
      float depth = smoothstep(0.04, 0.86, matParam);
      vec3 goldTrans = exp(-vec3(0.32, 1.25, 3.85) * (matParam * 1.10));
      vec3 honeyGlow = vec3(0.76, 0.54, 0.12) * ambientLit;
      vec3 oilLens = mix(c * goldTrans, mix(c * goldTrans, honeyGlow, 0.36), depth * 0.55);
      // Soft inner golden sheen instead of thick plastic yellow donut
      float causticRim = smoothstep(0.06, 0.24, matParam) * (1.0 - smoothstep(0.28, 0.58, matParam));
      oilLens += vec3(0.78, 0.60, 0.16) * causticRim * (0.08 + 0.08 * uDay) * (1.0 - snowMeltDamp * 0.75);

      if (uFreezing > 0.5) {
        vec3 waxN = noise2DAndGrad(worldPos * 0.32);
        oilLens = mix(oilLens, vec3(0.80, 0.72, 0.44) * ambientLit * (0.78 + 0.22 * waxN.x), 0.50 * depth);
      }
      c = mix(c, oilLens, sAlpha);

      vec2 cN2 = meniscusN * 0.85 + waveN * 0.20;
      vec3 cN = normalize(vec3(-cN2, 1.0));
      float fresnel = 0.036 + 0.964 * pow(1.0 - clamp(dot(cN, VIEW_REFL), 0.0, 1.0), 5.0);
      vec3 cSky = waterSkyRadiance(reflect(-VIEW_REFL, cN), worldPos, sunE);
      c = mix(c, cSky, sAlpha * clamp(fresnel * 1.10, 0.03, 0.24) * (1.0 - snowMeltDamp * 0.65));
      float gGlint = pow(max(dot(cN, halfV), 0.0), mix(52.0, 165.0, sunE)) * (0.30 + 0.75 * smoothstep(0.03, 0.28, menMag)) * clearSky * glintDamp;
      vec2 cReflUv = clamp(uv + cN2 * 0.009, vec2(0.001), vec2(0.999));
      vec3 cBloom = texture(uBloom, cReflUv).rgb + texture(uBloomWide, cReflUv).rgb * 0.95;
      c += (sunGlintCol * gGlint * 0.68 + cBloom * liqBloomScale * 1.35) * sAlpha;

    } else if (subId == 4) {
      // 3E. ALCOHOL / VODKA / MEDICAL SPIRIT (Ultra-Low Tension, Subtle Glint, Non-Freezing)
      float soakRing = smoothstep(0.01, 0.12, matParam) * (1.0 - smoothstep(0.14, 0.30, matParam));
      c *= 1.0 - (0.18 + 0.14 * snowMeltDamp) * (soakRing + 0.5 * smoothstep(0.15, 0.8, matParam)) * sAlpha;

      vec3 mN1 = noise2DAndGrad(worldPos * 0.28 + vec2(uTime * 0.18, -uTime * 0.14));
      vec3 mN2 = noise2DAndGrad(worldPos * 0.62 - vec2(uTime * 0.24, uTime * 0.19) + mN1.yz * 0.4);
      float tearBand = smoothstep(0.05, 0.28, matParam) * (1.0 - smoothstep(0.32, 0.72, matParam));
      vec2 marangoniN = worldDirToScreenUv(mN1.yz * 0.28 + mN2.yz * 0.22) * tearBand;

      vec2 aN2 = waveN * 0.65 + meniscusN * 0.35 + marangoniN;
      vec3 aN = normalize(vec3(-aN2, 1.0));
      float fresnel = 0.023 + 0.977 * pow(1.0 - clamp(dot(aN, VIEW_REFL), 0.0, 1.0), 5.0);
      vec3 aSky = waterSkyRadiance(reflect(-VIEW_REFL, aN), worldPos, sunE);
      c = mix(c, aSky * vec3(0.94, 0.98, 1.0), sAlpha * clamp(fresnel * 1.15, 0.03, 0.22) * (1.0 - snowMeltDamp * 0.60));
      float aGlint = (pow(max(dot(aN, halfV), 0.0), mix(38.0, 130.0, sunE)) * 0.38 + tearBand * abs(mN2.x - 0.5) * 0.16) * clearSky * glintDamp;
      vec2 aReflUv = clamp(uv + aN2 * 0.010, vec2(0.001), vec2(0.999));
      vec3 aBloom = texture(uBloom, aReflUv).rgb + texture(uBloomWide, aReflUv).rgb * 0.90;
      c += (sunGlintCol * aGlint + aBloom * liqBloomScale * 1.25) * sAlpha;

    } else if (subId == 5) {
      // 3F. WINE (Anthocyanin Ruby-Garnet Beer-Lambert Absorption + Tannin Ring)
      float depth = smoothstep(0.04, 0.86, matParam);
      vec3 wineTrans = exp(-vec3(1.15, 5.20, 4.10) * (matParam * 1.25));
      vec3 wineDeep = vec3(0.16, 0.015, 0.045) * ambientLit;
      vec3 wineRimRuby = vec3(0.48, 0.05, 0.14) * ambientLit;
      vec3 wineCol = mix(c * wineTrans + wineRimRuby * (1.0 - depth) * 0.26, wineDeep, depth * 0.74);

      if (uFreezing > 0.5) {
        vec3 wIce = noise2DAndGrad(worldPos * 0.42);
        wineCol = mix(wineCol, vec3(0.46, 0.14, 0.24) * ambientLit * (0.8 + 0.3 * wIce.x), 0.42 * depth);
      }
      c = mix(c, wineCol, sAlpha);

      vec3 tearN = noise2DAndGrad(worldPos * 0.52 + vec2(uTime * 0.08, 0.0));
      float tearMask = smoothstep(0.04, 0.22, matParam) * (1.0 - smoothstep(0.24, 0.52, matParam));
      vec2 wN2 = waveN * 0.65 + meniscusN * 0.85 + worldDirToScreenUv(tearN.yz * 0.20) * tearMask;
      vec3 wN = normalize(vec3(-wN2, 1.0));
      float fresnel = 0.022 + 0.978 * pow(1.0 - clamp(dot(wN, VIEW_REFL), 0.0, 1.0), 5.0);
      vec3 wSky = waterSkyRadiance(reflect(-VIEW_REFL, wN), worldPos, sunE);
      c = mix(c, wSky, sAlpha * clamp(fresnel * 1.20, 0.03, 0.26) * (1.0 - snowMeltDamp * 0.55));
      float wGlint = pow(max(dot(wN, halfV), 0.0), mix(38.0, 130.0, sunE)) * (0.32 + 0.80 * smoothstep(0.02, 0.24, menMag)) * clearSky * glintDamp;
      vec2 wReflUv = clamp(uv + wN2 * 0.010, vec2(0.001), vec2(0.999));
      vec3 wBloom = texture(uBloom, wReflUv).rgb + texture(uBloomWide, wReflUv).rgb;
      c += (sunGlintCol * wGlint * 0.68 + wBloom * liqBloomScale * 1.40) * sAlpha;

    } else if (subId == 6) {
      // 3G. BEER / KVAS / ENERGY DRINK (Golden Beer-Lambert + Micro-Foam Collar)
      float depth = smoothstep(0.05, 0.84, matParam);
      vec3 beerTrans = exp(-vec3(0.55, 1.65, 4.80) * (matParam * 1.15));
      vec3 beerAmber = vec3(0.68, 0.39, 0.06) * ambientLit;
      vec3 beerCol = mix(c * beerTrans, beerAmber, depth * 0.56);

      vec3 fizz1 = noise2DAndGrad(worldPos * 0.92 + vec2(uTime * 0.14, -uTime * 0.11));
      vec3 fizz2 = noise2DAndGrad(worldPos * 2.15 - vec2(uTime * 0.22, uTime * 0.18));
      float collarMask = smoothstep(0.05, 0.22, matParam) * (1.0 - smoothstep(0.24, 0.48, matParam));
      float foamCells = smoothstep(0.46, 0.78, fizz1.x * 0.55 + fizz2.x * 0.45);
      float foamAmt = clamp(collarMask * foamCells * 1.05 + step(0.84, fizz2.x) * depth * 0.20, 0.0, 0.80);
      vec3 beerFoamCol = mix(vec3(0.84, 0.78, 0.64), vec3(0.88, 0.84, 0.74), uDay) * max(0.22, ambientLit);
      beerCol = mix(beerCol, beerFoamCol, foamAmt * (1.0 - uFreezing * 0.5) * (1.0 - snowMeltDamp * 0.35));

      if (uFreezing > 0.5) {
        beerCol = mix(beerCol, vec3(0.72, 0.62, 0.38) * ambientLit, 0.40 * depth);
      }
      c = mix(c, beerCol, sAlpha);

      vec2 bN2 = waveN * 0.65 + meniscusN * 0.75;
      vec3 bN = normalize(vec3(-bN2, 1.0));
      float fresnel = 0.022 + 0.978 * pow(1.0 - clamp(dot(bN, VIEW_REFL), 0.0, 1.0), 5.0);
      vec3 bSky = waterSkyRadiance(reflect(-VIEW_REFL, bN), worldPos, sunE);
      c = mix(c, bSky, sAlpha * clamp(fresnel * 1.15 * (1.0 - foamAmt * 0.75), 0.03, 0.24) * (1.0 - snowMeltDamp * 0.55));
      float bGlint = pow(max(dot(bN, halfV), 0.0), mix(36.0, 125.0, sunE)) * 0.38 * clearSky * glintDamp;
      vec2 bReflUv = clamp(uv + bN2 * 0.010, vec2(0.001), vec2(0.999));
      vec3 bBloom = texture(uBloom, bReflUv).rgb + texture(uBloomWide, bReflUv).rgb;
      c += (sunGlintCol * bGlint + bBloom * liqBloomScale * 1.35) * sAlpha * (1.0 - foamAmt * 0.65);

    } else {
      // 3H. JUICE / JAM / PUREE / SAUCE (Thick Rounded Fruit-Pulp Scatter)
      float depth = smoothstep(0.04, 0.85, matParam);
      vec3 pulpNoise = noise2DAndGrad(worldPos * 0.55);
      vec3 pulpTrans = exp(-vec3(0.35, 3.60, 5.20) * (matParam * 1.15));
      vec3 pulpScatter = mix(vec3(0.68, 0.12, 0.06), vec3(0.84, 0.22, 0.08), pulpNoise.x) * ambientLit;
      vec3 juiceCol = mix(c * pulpTrans, pulpScatter, 0.44 + 0.42 * depth);
      if (uFreezing > 0.5) {
        juiceCol = mix(juiceCol, vec3(0.62, 0.22, 0.18) * ambientLit, 0.38 * depth);
      }
      c = mix(c, juiceCol, sAlpha);

      vec2 jN2 = meniscusN * 1.05 + waveN * 0.26 + worldDirToScreenUv(pulpNoise.yz * 0.10);
      vec3 jN = normalize(vec3(-jN2, 1.0));
      float fresnel = 0.028 + 0.972 * pow(1.0 - clamp(dot(jN, VIEW_REFL), 0.0, 1.0), 5.0);
      vec3 jSky = waterSkyRadiance(reflect(-VIEW_REFL, jN), worldPos, sunE);
      c = mix(c, jSky, sAlpha * clamp(fresnel * 1.15, 0.03, 0.22) * (1.0 - snowMeltDamp * 0.55));
      float jGlint = pow(max(dot(jN, halfV), 0.0), mix(36.0, 120.0, sunE)) * (0.28 + 0.72 * smoothstep(0.02, 0.24, menMag)) * clearSky * glintDamp;
      vec2 jReflUv = clamp(uv + jN2 * 0.009, vec2(0.001), vec2(0.999));
      vec3 jBloom = texture(uBloom, jReflUv).rgb + texture(uBloomWide, jReflUv).rgb;
      c += (sunGlintCol * jGlint * 0.65 + jBloom * liqBloomScale * 1.30) * sAlpha;
    }
  }

  // ============================================================================
  // SHADERS 11..18: GLYCOLS, SEWAGE, BLOOD, TECHNICAL, DAIRY & SURFACTANTS (MAT_LIQUID_B)
  // ============================================================================
  else if (isLiquidB) {
    float sAlpha = clamp(matAlpha * 1.22, 0.0, 1.0);
    float menMag = length(meniscusN);
    float sunE = clamp(uSunElev, 0.05, 1.0);
    vec2 sunXY = length(uSun) > 1e-3 ? normalize(uSun) : vec2(0.0, 1.0);
    vec3 lightDir = normalize(vec3(sunXY * sqrt(max(0.0, 1.0 - sunE * sunE)), sunE));
    vec3 eyeGlint = normalize(vec3(-sunXY * 0.42, 1.0));
    vec3 halfV = normalize(lightDir + eyeGlint);
    float clearSky = 1.0 - 0.82 * uRain;
    float wideLit = luma(wide) * (1.0 - snowMeltDamp * 0.88) * mix(1.0, 0.30, uDay);
    float ambientLit = clamp(uDay * 0.78 + lampHere * 0.82 + wideLit * 0.85, 0.16, 1.02);
    float glintDamp = 1.0 - snowMeltDamp * 0.72;

    if (subId == 0) {
      // 4A. ANTIFREEZE / COOLANT (Preserves true color painted in uSrc — e.g. G12+ magenta-pink, G11 blue, or green!)
      float poolDepth = smoothstep(0.06, 0.72, matParam);
      float cLuma = luma(c);
      vec3 chromaDir = mix(vec3(cLuma), c, 1.18);
      vec3 coolantVol = clamp(chromaDir * (0.86 + 0.16 * poolDepth) * (1.0 - snowMeltDamp * 0.12), 0.0, 0.92);
      c = mix(c, coolantVol, sAlpha * smoothstep(0.04, 0.30, matParam) * 0.78);

      vec2 coolN2 = meniscusN * 1.10 + waveN * 0.50;
      vec3 coolN = normalize(vec3(-coolN2, 1.0));
      float fresnel = 0.031 + 0.969 * pow(1.0 - clamp(dot(coolN, VIEW_REFL), 0.0, 1.0), 5.0);
      vec3 coolSky = waterSkyRadiance(reflect(-VIEW_REFL, coolN), worldPos, sunE);
      c = mix(c, coolSky, sAlpha * clamp(fresnel * 1.15, 0.03, 0.22) * smoothstep(0.10, 0.40, matParam) * (1.0 - snowMeltDamp * 0.55));
      float coolSpec = pow(max(dot(coolN, halfV), 0.0), mix(38.0, 135.0, sunE)) * (0.28 + 0.90 * smoothstep(0.02, 0.26, menMag)) * clearSky * glintDamp;
      vec2 cReflUv = clamp(uv + coolN2 * 0.010, vec2(0.001), vec2(0.999));
      vec3 cReflBloom = texture(uBloom, cReflUv).rgb + texture(uBloomWide, cReflUv).rgb;
      c += (sunGlintCol * coolSpec * 0.65 + cReflBloom * liqBloomScale * 1.35) * sAlpha;

    } else if (subId == 1) {
      // 4B. SEWAGE / MUNICIPAL SLUDGE (Turbid Olive-Brown Silt + Floating Debris + Frothy Scum Collar)
      float soak = smoothstep(0.01, 0.14, matParam) * (1.0 - smoothstep(0.16, 0.34, matParam));
      c *= 1.0 - 0.34 * soak * sAlpha;

      float depth = smoothstep(0.05, 0.85, matParam);
      vec3 silt1 = noise2DAndGrad(worldPos * 0.14 - uWind * (uTime * 0.006));
      vec3 silt2 = noise2DAndGrad(worldPos * 0.42 + vec2(11.3, -17.9) + silt1.yz * 0.35);
      vec3 debrisN = noise2DAndGrad(worldPos * 1.45 + vec2(-23.1, 7.4));
      vec3 murkyBody = mix(vec3(0.24, 0.27, 0.12), vec3(0.11, 0.12, 0.06), smoothstep(0.18, 0.78, depth * 0.65 + silt1.x * 0.35)) * ambientLit;

      // Suspended dark organic debris specks
      float debrisMask = smoothstep(0.76, 0.92, debrisN.x) * smoothstep(0.10, 0.40, matParam);
      murkyBody = mix(murkyBody, vec3(0.05, 0.04, 0.02) * ambientLit, debrisMask * 0.82);

      // Dull anisotropic lipid scum patches
      float scumMask = smoothstep(0.46, 0.80, silt1.x * 0.6 + silt2.x * 0.4) * smoothstep(0.12, 0.45, matParam);
      vec3 scumIridescence = 0.5 + 0.5 * cos((silt2.x * 5.5 + matParam * 2.4) * vec3(1.0, 1.25, 1.55));
      murkyBody = mix(murkyBody, mix(murkyBody, scumIridescence * vec3(0.48, 0.54, 0.38) * ambientLit, 0.42), scumMask * 0.58);

      // Clumping dirty grey-ochre froth bubbles along edge meniscus
      float foamRing = smoothstep(0.06, 0.24, matParam) * (1.0 - smoothstep(0.24, 0.48, matParam));
      float bubbleClump = smoothstep(0.52, 0.80, silt2.x);
      vec3 dirtyFoam = vec3(0.44, 0.42, 0.32) * ambientLit;
      murkyBody = mix(murkyBody, dirtyFoam, foamRing * bubbleClump * 0.58 * (1.0 - uFreezing * 0.6));

      if (uFreezing > 0.5) {
        murkyBody = mix(murkyBody, vec3(0.32, 0.34, 0.25) * ambientLit, 0.45 * depth);
      }
      c = mix(c, murkyBody, sAlpha * (0.72 + 0.24 * depth));

      vec2 sN2 = meniscusN * 1.05 + waveN * 0.38 + worldDirToScreenUv(silt2.yz * 0.18);
      vec3 sN = normalize(vec3(-sN2, 1.0));
      float fresnel = 0.025 + 0.975 * pow(1.0 - clamp(dot(sN, VIEW_REFL), 0.0, 1.0), 5.0);
      vec3 sSky = waterSkyRadiance(reflect(-VIEW_REFL, sN), worldPos, sunE);
      float wetReflectAmt = mix(0.28, 0.85, scumMask) * (1.0 - foamRing * bubbleClump * 0.7);
      c = mix(c, sSky * 0.85, sAlpha * clamp(fresnel * 1.05 * wetReflectAmt, 0.02, 0.20) * (1.0 - snowMeltDamp * 0.55));
      float sGlint = pow(max(dot(sN, halfV), 0.0), mix(24.0, 82.0, sunE)) * 0.28 * wetReflectAmt * clearSky * glintDamp;
      vec2 swReflUv = clamp(uv + sN2 * 0.009, vec2(0.001), vec2(0.999));
      vec3 swBloom = texture(uBloom, swReflUv).rgb + texture(uBloomWide, swReflUv).rgb * 0.85;
      c += (sunGlintCol * sGlint + swBloom * liqBloomScale * 1.15 * wetReflectAmt) * sAlpha;

    } else if (subId == 2) {
      // 4C. BIOLOGICAL BLOOD (Hemoglobin Red->Oxblood + Serum Capillary Halo)
      float plasmaHalo = smoothstep(0.01, 0.14, matParam) * (1.0 - smoothstep(0.14, 0.32, matParam));
      c *= mix(vec3(1.0), vec3(0.76, 0.68, 0.58), plasmaHalo * sAlpha * 0.55);

      float depth = smoothstep(0.05, 0.86, matParam);
      vec3 coagN = noise2DAndGrad(worldPos * 0.48);
      vec3 hemoTrans = exp(-vec3(1.15, 7.20, 8.00) * (matParam * 1.30));
      vec3 arterialEdge = vec3(0.58, 0.032, 0.036) * max(0.22, ambientLit);
      vec3 venousCore = vec3(0.13, 0.008, 0.014) * max(0.22, ambientLit);
      float coreW = smoothstep(0.14, 0.68, matParam + (coagN.x - 0.5) * 0.18);
      vec3 bloodBody = mix(c * hemoTrans + arterialEdge * (1.0 - coreW) * 0.42, venousCore, coreW * 0.88);

      if (uFreezing > 0.5) {
        bloodBody = mix(bloodBody, vec3(0.24, 0.05, 0.06) * ambientLit, 0.38 * depth);
      }
      c = mix(c, bloodBody, sAlpha * smoothstep(0.04, 0.22, matParam));

      vec2 bN2 = meniscusN * 1.25 + waveN * 0.16 + worldDirToScreenUv(coagN.yz * 0.08) * coreW;
      vec3 bN = normalize(vec3(-bN2, 1.0));
      float fresnel = 0.027 + 0.973 * pow(1.0 - clamp(dot(bN, VIEW_REFL), 0.0, 1.0), 5.0);
      vec3 bSky = waterSkyRadiance(reflect(-VIEW_REFL, bN), worldPos, sunE);
      c = mix(c, bSky * 0.85, sAlpha * clamp(fresnel * 1.20, 0.04, 0.30) * smoothstep(0.08, 0.36, matParam) * (1.0 - snowMeltDamp * 0.50));
      float bloodSpec = pow(max(dot(bN, halfV), 0.0), mix(44.0, 155.0, sunE)) * (0.28 + 1.05 * smoothstep(0.02, 0.26, menMag)) * clearSky * glintDamp;
      vec2 blReflUv = clamp(uv + bN2 * 0.010, vec2(0.001), vec2(0.999));
      vec3 blBloom = texture(uBloom, blReflUv).rgb + texture(uBloomWide, blReflUv).rgb * 1.0;
      float lampRim = (uLightOn > 0.5) ? lampHere * smoothstep(0.03, 0.28, menMag) * 0.45 : 0.0;
      c += (sunGlintCol * bloodSpec * 0.72 + localLightCol * lampRim + blBloom * liqBloomScale * 1.55) * sAlpha;

    } else if (subId == 3) {
      // 4D. BRAKE FLUID DOT-4 (Clear Pale-Amber Polyglycol Lens, visible on snow)
      float depth = smoothstep(0.05, 0.85, matParam);
      c *= 1.0 - (0.18 + 0.14 * snowMeltDamp) * sAlpha;
      vec3 dot4Trans = exp(-vec3(0.42, 1.05, 2.55) * (matParam * 1.05));
      vec3 dot4Amber = vec3(0.76, 0.58, 0.16) * ambientLit;
      vec3 dot4Body = mix(c * dot4Trans, dot4Amber, 0.18 + 0.26 * depth + 0.22 * snowMeltDamp);
      c = mix(c, dot4Body, sAlpha);

      vec2 brN2 = meniscusN * 1.05 + waveN * 0.28;
      vec3 brN = normalize(vec3(-brN2, 1.0));
      float fresnel = 0.033 + 0.967 * pow(1.0 - clamp(dot(brN, VIEW_REFL), 0.0, 1.0), 5.0);
      vec3 brSky = waterSkyRadiance(reflect(-VIEW_REFL, brN), worldPos, sunE);
      c = mix(c, brSky, sAlpha * clamp(fresnel * 1.20, 0.04, 0.24) * (1.0 - snowMeltDamp * 0.65));
      float brSpec = pow(max(dot(brN, halfV), 0.0), mix(44.0, 150.0, sunE)) * (0.28 + 0.85 * smoothstep(0.02, 0.26, menMag)) * clearSky * glintDamp;
      vec2 brReflUv = clamp(uv + brN2 * 0.009, vec2(0.001), vec2(0.999));
      vec3 brBloom = texture(uBloom, brReflUv).rgb + texture(uBloomWide, brReflUv).rgb * 0.95;
      c += (sunGlintCol * brSpec * 0.68 + brBloom * liqBloomScale * 1.35) * sAlpha;

    } else if (subId == 4) {
      // 4E. WINDSHIELD WASHER FLUID (Watery Translucent Cool-Blue Surfactant, readable on snow)
      float depth = smoothstep(0.05, 0.82, matParam);
      c *= 1.0 - (0.14 + 0.14 * snowMeltDamp) * sAlpha;
      vec3 washTrans = exp(-vec3(2.40, 0.85, 0.18) * (matParam * 0.95));
      vec3 washAqua = vec3(0.16, 0.52, 0.84) * ambientLit;
      vec3 washBody = mix(c * washTrans, washAqua, 0.18 + 0.18 * depth + 0.28 * snowMeltDamp);

      vec3 wSurf = noise2DAndGrad(worldPos * 0.78 - vec2(uTime * 0.12, 0.0));
      float surfRing = smoothstep(0.04, 0.18, matParam) * (1.0 - smoothstep(0.20, 0.42, matParam));
      float surfBubble = smoothstep(0.62, 0.88, wSurf.x);
      washBody = mix(washBody, vec3(0.78, 0.90, 0.98) * ambientLit, surfRing * surfBubble * 0.36 * (1.0 - snowMeltDamp * 0.45));
      c = mix(c, washBody, sAlpha);

      vec2 wsN2 = meniscusN * 0.72 + waveN * 0.62;
      vec3 wsN = normalize(vec3(-wsN2, 1.0));
      float fresnel = 0.022 + 0.978 * pow(1.0 - clamp(dot(wsN, VIEW_REFL), 0.0, 1.0), 5.0);
      vec3 wsSky = waterSkyRadiance(reflect(-VIEW_REFL, wsN), worldPos, sunE);
      c = mix(c, wsSky, sAlpha * clamp(fresnel * 1.15, 0.03, 0.22) * (1.0 - snowMeltDamp * 0.65));
      float wsSpec = pow(max(dot(wsN, halfV), 0.0), mix(36.0, 125.0, sunE)) * 0.36 * clearSky * glintDamp;
      vec2 wsReflUv = clamp(uv + wsN2 * 0.009, vec2(0.001), vec2(0.999));
      vec3 wsBloom = texture(uBloom, wsReflUv).rgb + texture(uBloomWide, wsReflUv).rgb;
      c += (sunGlintCol * wsSpec + wsBloom * liqBloomScale * 1.20) * sAlpha;

    } else if (subId == 5) {
      // 4F. MILK / FERMENTED DAIRY (Soft Creamy Core capped below white clipping + Bluish Tyndall Rim)
      vec3 ambientMilkTint = mix(vec3(0.14, 0.16, 0.22), vec3(0.84, 0.85, 0.87), uDay);
      vec3 lampTintBoost = (uLightOn > 0.5) ? localLightCol * lampHere * 0.55 : vec3(0.0);
      vec3 wheyEdge = vec3(0.54, 0.66, 0.80) * max(0.18, ambientLit);
      vec3 creamCore = (ambientMilkTint + lampTintBoost) * clamp(uDay * 0.86 + lampHere * 0.78, 0.24, 0.92);
      vec3 milkCol = mix(mix(c * 0.68, wheyEdge, 0.68), creamCore, smoothstep(0.16, 0.64, matParam));
      // Add subtle surface curvature shading so milk never reads as a flat white sticker
      float shadeCurve = clamp(-dot(meniscusN, uSun) * 0.35, -0.09, 0.06);
      milkCol *= 1.0 + shadeCurve;
      if (uFreezing > 0.5) {
        vec3 mIce = noise2DAndGrad(worldPos * 0.45);
        milkCol = mix(milkCol, creamCore * (0.86 + 0.12 * mIce.x), 0.35);
      }
      c = mix(c, milkCol, sAlpha);

      vec2 mkN2 = meniscusN * 1.05 + waveN * 0.28;
      vec3 mkN = normalize(vec3(-mkN2, 1.0));
      float fresnel = 0.026 + 0.974 * pow(1.0 - clamp(dot(mkN, VIEW_REFL), 0.0, 1.0), 5.0);
      vec3 mkSky = waterSkyRadiance(reflect(-VIEW_REFL, mkN), worldPos, sunE);
      c = mix(c, mkSky, sAlpha * clamp(fresnel * 0.95, 0.02, 0.16) * (1.0 - snowMeltDamp * 0.75));
      float mkSpec = pow(max(dot(mkN, halfV), 0.0), mix(36.0, 120.0, sunE)) * (0.18 + 0.48 * smoothstep(0.03, 0.28, menMag)) * clearSky * glintDamp;
      vec2 mkReflUv = clamp(uv + mkN2 * 0.008, vec2(0.001), vec2(0.999));
      vec3 mkBloom = texture(uBloom, mkReflUv).rgb + texture(uBloomWide, mkReflUv).rgb * 0.85;
      c += (sunGlintCol * mkSpec * 0.55 + mkBloom * liqBloomScale * 0.95) * sAlpha;

    } else if (subId == 6) {
      // 4G. COFFEE / TEA / COLA (Melanoidin Beer-Lambert + Dark Capillary Coffee-Ring Effect)
      float depth = smoothstep(0.05, 0.85, matParam);
      vec3 teaTrans = exp(-vec3(1.15, 3.10, 6.40) * (matParam * 1.25));
      vec3 amberRim = vec3(0.54, 0.24, 0.06) * ambientLit;
      vec3 espressoCore = vec3(0.09, 0.038, 0.016) * ambientLit;
      vec3 bevBody = mix(c * teaTrans + amberRim * (1.0 - depth) * 0.22, espressoCore, smoothstep(0.18, 0.78, matParam) * 0.76);

      // Characteristic dark capillary coffee-ring around the dried/drying perimeter
      float coffeeRing = smoothstep(0.04, 0.14, matParam) * (1.0 - smoothstep(0.16, 0.30, matParam));
      bevBody = mix(bevBody, vec3(0.08, 0.03, 0.01) * ambientLit, coffeeRing * 0.72);

      vec3 cremaN = noise2DAndGrad(worldPos * 0.58 + vec2(4.2, -9.8));
      float cremaRing = smoothstep(0.08, 0.24, matParam) * (1.0 - smoothstep(0.26, 0.50, matParam));
      float cremaMask = smoothstep(0.62, 0.86, cremaN.x) * cremaRing;
      bevBody = mix(bevBody, vec3(0.62, 0.40, 0.19) * ambientLit, cremaMask * 0.38);
      if (uFreezing > 0.5) {
        bevBody = mix(bevBody, vec3(0.32, 0.20, 0.10) * ambientLit, 0.36 * depth);
      }
      c = mix(c, bevBody, sAlpha);

      vec2 cfN2 = waveN * 0.65 + meniscusN * 0.78;
      vec3 cfN = normalize(vec3(-cfN2, 1.0));
      float fresnel = 0.021 + 0.979 * pow(1.0 - clamp(dot(cfN, VIEW_REFL), 0.0, 1.0), 5.0);
      vec3 cfSky = waterSkyRadiance(reflect(-VIEW_REFL, cfN), worldPos, sunE);
      c = mix(c, cfSky, sAlpha * clamp(fresnel * 1.18, 0.03, 0.26) * (1.0 - snowMeltDamp * 0.55));
      float cfSpec = pow(max(dot(cfN, halfV), 0.0), mix(38.0, 130.0, sunE)) * 0.36 * clearSky * glintDamp;
      vec2 cfReflUv = clamp(uv + cfN2 * 0.010, vec2(0.001), vec2(0.999));
      vec3 cfBloom = texture(uBloom, cfReflUv).rgb + texture(uBloomWide, cfReflUv).rgb;
      c += (sunGlintCol * cfSpec + cfBloom * liqBloomScale * 1.35) * sAlpha;

    } else {
      // 4H. DETERGENT / SURFACTANT GEL (Pearlescent Aqua Gel + Soap Bubbles, readable on snow)
      float depth = smoothstep(0.05, 0.82, matParam);
      vec3 soap1 = noise2DAndGrad(worldPos * 0.18 + vec2(uTime * 0.10, -uTime * 0.08));
      vec3 soap2 = noise2DAndGrad(worldPos * 0.68 - vec2(uTime * 0.16, uTime * 0.12) + soap1.yz * 0.35);

      vec3 gelBase = mix(c * vec3(0.68, 0.88, 0.94), vec3(0.16, 0.58, 0.72) * ambientLit, 0.44 + 0.34 * depth);
      vec3 soapPhase = (matParam * 2.1 + soap1.x * 1.1 + soap2.x * 0.5) * vec3(6.28, 7.65, 8.92);
      vec3 soapIridescent = 0.5 + 0.5 * cos(soapPhase);
      gelBase = mix(gelBase, mix(gelBase, soapIridescent * ambientLit * 0.85, 0.48), smoothstep(0.10, 0.45, matParam) * 0.44);

      float edgeRing = smoothstep(0.04, 0.22, matParam) * (1.0 - smoothstep(0.22, 0.48, matParam));
      float sudsCell = smoothstep(0.44, 0.76, soap2.x * 0.65 + soap1.x * 0.35);
      float sudsMask = clamp(edgeRing * sudsCell * 1.25 + smoothstep(0.74, 0.90, soap2.x) * depth * 0.48, 0.0, 0.82);
      vec3 sudsCol = mix(vec3(0.76, 0.88, 0.94), vec3(0.86, 0.92, 0.95), uDay) * max(0.24, ambientLit);
      gelBase = mix(gelBase, sudsCol, sudsMask * (1.0 - uFreezing * 0.45) * (1.0 - snowMeltDamp * 0.35));
      c = mix(c, gelBase, sAlpha);

      vec2 dtN2 = meniscusN * 1.05 + waveN * 0.42;
      vec3 dtN = normalize(vec3(-dtN2, 1.0));
      float fresnel = 0.029 + 0.971 * pow(1.0 - clamp(dot(dtN, VIEW_REFL), 0.0, 1.0), 5.0);
      vec3 dtSky = waterSkyRadiance(reflect(-VIEW_REFL, dtN), worldPos, sunE);
      c = mix(c, dtSky, sAlpha * clamp(fresnel * 1.10 * (1.0 - sudsMask * 0.72), 0.03, 0.22) * (1.0 - snowMeltDamp * 0.65));
      float dtSpec = pow(max(dot(dtN, halfV), 0.0), mix(34.0, 120.0, sunE)) * 0.34 * (1.0 - sudsMask * 0.5) * clearSky * glintDamp;
      vec2 dtReflUv = clamp(uv + dtN2 * 0.009, vec2(0.001), vec2(0.999));
      vec3 dtBloom = texture(uBloom, dtReflUv).rgb + texture(uBloomWide, dtReflUv).rgb;
      c += (sunGlintCol * dtSpec + dtBloom * liqBloomScale * 1.20 * (1.0 - sudsMask * 0.6)) * sAlpha;
    }
  }

  // ============================================================================
  // ============================================================================
  // ============================================================================
  // SHADER 6: ASPHALT, CONCRETE, MINERAL AGGREGATE & VULCANIZED RUBBER SKIDMARKS
  // ============================================================================
  else if (isRoad) {
    float rutMask = max(smoothstep(0.58, 0.86, matParam), roadSkidMask * 0.90);
    float isConcrete = (matId == 3) ? 1.0 : 0.0;

    // 0. 3D MINERAL AGGREGATE MICRO-RELIEF & TIRE-POLISHED WHEEL LANES
    if (uSnow < 0.65 || bladeRoadClear > 0.40) {
      // Direct 3D normal-mapped aggregate & concrete grain lighting from sun (subtle matte grain, no harsh speckles)
      float aggSlope = clamp(-dot(matMicroN * (isConcrete > 0.5 ? 12.0 : 16.0), uSun), -0.26, 0.26);
      c *= 1.0 + aggSlope * (isConcrete > 0.5 ? 0.14 : 0.20) * (0.45 + 0.55 * uDay);

      // Crushed basalt/granite micro-stone contrast (matte stone tone modulation, zero TV-static glitter)
      vec3 stoneTex = noise2DAndGrad(worldPos * (isConcrete > 0.5 ? 1.8 : 1.35));
      c *= 0.965 + 0.070 * stoneTex.x;

      // Subtle tire-polished wheel-rut compaction (slightly smoother aggregate & night lamp grazing sheen)
      if (rutMask > 0.02 && roadSkidMask < 0.25) {
        c *= 1.0 - rutMask * 0.032 * (1.0 - isConcrete * 0.5);
        c += wide * dayBloomDamp * 0.24 * rutMask;
      }
    }

    // 0B. VULCANIZED RUBBER SKIDMARK & CARRIED TIRE TRACK SHADER
    if (roadSkidMask > 0.01) {
      vec2 skidReflUv = clamp(uv + matMicroN * 0.14, vec2(0.001), vec2(0.999));
      vec3 skidBloom = texture(uBloom, skidReflUv).rgb * 0.55 + texture(uBloomWide, skidReflUv).rgb;
      float rubberSpec = pow(clamp(dot(normalize(matMicroN * 5.0 + uSun * 0.42), uSun), 0.0, 1.0), 16.0) * 0.26;
      vec3 rubberSheenCol = mix(vec3(0.22, 0.27, 0.36), sunGlintCol * 0.72, uDay);
      c = mix(c, c * 0.76, roadSkidMask * 0.52);
      c += (rubberSheenCol * rubberSpec + skidBloom * mix(1.30, 0.16, uDay)) * roadSkidMask;
      if (uLightOn > 0.5) {
        c += localLightCol * lampHere * 0.22 * roadSkidMask * (1.0 - uDay * 0.5);
      }
    }

    // A. WET ROAD SHADER (Deep wet-porosity bitumen, flooded drainage ruts, physical Fresnel sky/cloud & lamp reflections)
    if (uWet > 0.005 && uFreezing < 0.5) {
      vec3 wPatch1 = noise2DAndGrad(worldPos * 0.032);
      vec3 wPatch2 = noise2DAndGrad(worldPos * 0.10 + vec2(23.4, -11.7));
      float puddleFilm = clamp((wPatch1.x * 0.6 + wPatch2.x * 0.4 - 0.34) * 1.45 + rutMask * 0.48, 0.0, 1.0);
      float localWet = uWet * (0.55 + 0.45 * puddleFilm);
      float filmWater = clamp(puddleFilm * (0.40 + 0.68 * rutMask), 0.0, 1.0) * uWet;

      // Porous wet asphalt darkening (water fills aggregate cavities, producing authentic dark rain-slick bitumen)
      c *= 1.0 - (0.30 + 0.14 * filmWater) * localWet * (1.0 - isConcrete * 0.30);

      // Film water levels out coarse stone micro-normals in drainage ruts so reflections are sharper there
      vec2 dampN = mix(matMicroN * 14.0, vec2(0.0), filmWater * 0.72);
      vec3 roadN = normalize(vec3(-dampN, 1.0));
      float sunE = clamp(uSunElev, 0.05, 1.0);
      float cosV = clamp(dot(roadN, VIEW_REFL), 0.0, 1.0);
      float fresnel = 0.02 + 0.98 * pow(1.0 - cosV, 5.0);
      vec3 roadSkyRefl = waterSkyRadiance(reflect(-VIEW_REFL, roadN), worldPos, sunE);

      // Only smooth flooded drainage films catch crisp sky reflections; damp rough aggregate stays dark
      float skySheen = clamp(fresnel * (0.20 + 0.95 * filmWater), 0.0, 0.26) * localWet;
      c = mix(c, roadSkyRefl, skySheen);

      // Anisotropic sun shimmer & night headlight/lamp reflections
      vec2 sunXY = length(uSun) > 1e-3 ? normalize(uSun) : vec2(0.0, 1.0);
      vec3 lightDir = normalize(vec3(sunXY * sqrt(max(0.0, 1.0 - sunE * sunE)), sunE));
      vec3 eyeGlint = normalize(vec3(-sunXY * 0.42, 1.0));
      vec3 halfV = normalize(lightDir + eyeGlint);
      float nDotH = max(dot(roadN, halfV), 0.0);
      float sunSpec = pow(nDotH, mix(14.0, 48.0, filmWater)) * 0.16 * (1.0 - 0.78 * uRain);

      vec2 wetReflUv = clamp(uv + dampN * 0.016, vec2(0.001), vec2(0.999));
      vec3 wetBloom = texture(uBloom, wetReflUv).rgb * 0.60 + texture(uBloomWide, wetReflUv).rgb * 1.25;
      c += wetBloom * localWet * (1.15 + 0.85 * rutMask) * mix(1.50, 0.18, uDay);
      c += sunGlintCol * sunSpec * localWet * (0.5 + 0.6 * filmWater);

      if (uLightOn > 0.5) {
        vec2 rLightUv = clamp(uv + dampN * 0.018, vec2(0.001), vec2(0.999));
        float litPert = 1.0 - texture(uLight, rLightUv).a;
        float roadLampSpec = max(0.0, litPert - lampHere * 0.72) + lampHere * 0.20 * filmWater;
        vec3 roadLightCol = localLightCol;
        if (uLightColOn > 0.5) {
          vec3 rc = texture(uLightCol, rLightUv).rgb;
          float rcMax = max(rc.r, max(rc.g, rc.b));
          if (rcMax > 0.008) roadLightCol = mix(localLightCol, rc / rcMax, smoothstep(0.01, 0.14, rcMax));
        }
        c += roadLightCol * roadLampSpec * localWet * (0.35 + 0.65 * rutMask) * (0.35 + 0.65 * (1.0 - uDay));
      }
    }

    // B. SNOWY, SLUSHY & ICY ROAD SHADER (First-snow slush tracks, compacted snow shoulders, real glaze-ice wheel ruts, crystal sparkle)
    if ((uRoadSnow > 0.01 || uSlush > 0.01 || uRoadIce > 0.02) && bladeRoadClear < 0.98) {
      vec3 snNoise = noise2DAndGrad(worldPos * 0.08 + vec2(7.1, -19.3));
      float roadClearInvSnow = 1.0 - bladeRoadClear * 0.97;
      float roadClearInvSlush = 1.0 - bladeRoadClear * 0.90;
      float roadClearInvIce = 1.0 - bladeRoadClear * 0.85;
      // Snow accumulates on road shoulders/edges first while plowed lanes stay clear bare road
      float snowCoverMask = clamp(uRoadSnow * (1.0 - rutMask * 0.78 + (snNoise.x - 0.45) * 0.45), 0.0, 1.0) * roadClearInvSnow;
      float slushMask = clamp(uSlush * (0.45 + 0.55 * rutMask + (snNoise.x - 0.45) * 0.35), 0.0, 1.0) * roadClearInvSlush;
      float compactedSheen = smoothstep(0.35, 0.85, uRoadSnow) * 0.25 * uFreezing;
      float glazeIceMask = clamp((uRoadIce * 0.95 + compactedSheen) * (0.35 + 0.65 * rutMask), 0.0, 1.0) * roadClearInvIce;

      // First-snow wet slush: dark murky grey-brown wheel tracks & slushy snow-water edges
      if (slushMask > 0.02) {
        vec3 slushTint = mix(vec3(0.46, 0.50, 0.56), vec3(0.20, 0.23, 0.28), rutMask);
        c = mix(c, slushTint, slushMask * 0.42 * localLightGain);
      }

      // Progressive compacted snow whitening on road shoulders & light-traffic lanes
      if (snowCoverMask > 0.03) {
        vec3 roadSnowCol = mix(vec3(0.76, 0.81, 0.87), vec3(0.92, 0.95, 0.99), uDay * 0.75 + 0.25);
        c = mix(c, roadSnowCol, snowCoverMask * 0.58 * localLightGain);
      }

      vec2 iceReflUv = clamp(uv + matMicroN * 0.18, vec2(0.001), vec2(0.999));
      vec3 iceBloom = texture(uBloomWide, iceReflUv).rgb;
      float iceSunGlint = pow(clamp(dot(normalize(matMicroN * 6.0 + uSun * 0.4), uSun), 0.0, 1.0), 16.0) * 0.24;
      c += (iceBloom * 0.95 * dayBloomDamp + sunGlintCol * iceSunGlint) * glazeIceMask;

      if (snowCoverMask > 0.05) {
        vec2 crystalCell = floor(worldPos * 2.8);
        float cHash = hash(crystalCell + floor((uCamPos + uSun * 120.0) * 0.04));
        float sparkle = smoothstep(0.968, 0.996, cHash) * snowCoverMask * (0.55 * uDay + 0.75 * localLightGain + luma(iceBloom) * 1.4);
        c += vec3(0.92, 0.97, 1.0) * sparkle * 0.65;
      }
    }
  }

  // ============================================================================
  // SHADER 7: BIOME EARTH, PLOWED CHERNOZEM, SAND, GRAVEL, WINDY MEADOWS & 3D OFFROAD RUTS
  // ============================================================================
  else if (isEarthOrDirt) {
    float isDirtTrackOrBank = (matId == 2) ? 1.0 : 0.0;
    float isGravelSurface = (matId == 2 && matParam < 0.42) ? 1.0 : 0.0;
    float bankMoisture = (matId == 2) ? clamp((matParam - 0.5) * 2.0, 0.0, 1.0) : 0.0;
    float isPlowedChernozem = (matId == 1 && matParam < 0.25) ? 1.0 : 0.0;
    float isSandOrSalt = (matId == 1 && matParam >= 0.25 && matParam < 0.42) ? 1.0 : 0.0;
    float isMeadowOrCrop = (matId == 1 && matParam >= 0.42 && matParam <= 0.78) ? 1.0 : 0.0;
    float isForestFloor = (matId == 1 && matParam > 0.78) ? 1.0 : 0.0;

    // Base 3D soil/earth micro-normal directional relief across all earth biomes
    if (uSnow < 0.6 || bladeEarthClear > 0.40) {
      float earthSlope = clamp(-dot(matMicroN * 18.0, uSun), -0.38, 0.38);
      c *= 1.0 + earthSlope * (isDirtTrackOrBank > 0.5 ? 0.28 : 0.18) * (0.45 + 0.55 * uDay);
    }

    // 0A. SILICA SAND & SALT FLATS QUARTZ SCINTILLATION + WIND RIPPLE SHADING
    if (isSandOrSalt > 0.5 && (uSnow < 0.5 || bladeEarthClear > 0.40)) {
      vec2 quartzCell = floor(worldPos * 3.0);
      float qHash = hash(quartzCell + floor((uCamPos + uSun * 110.0) * 0.03));
      float quartzGlint = smoothstep(0.945, 0.995, qHash) * (0.60 * uDay + 0.70 * lampHere + luma(wide) * 1.4);
      float duneLit = clamp(-dot(matMicroN * 16.0, uSun), -0.40, 0.40);
      c *= 1.0 + duneLit * 0.26 * uDay;
      c += mix(vec3(1.0, 0.93, 0.76), sunGlintCol, 0.5) * quartzGlint * 0.62;
    }

    // 0B. PLOWED CHERNOZEM FURROW RELIEF & HUMUS VELVET ABSORPTION
    if (isPlowedChernozem > 0.5 && (uSnow < 0.5 || bladeEarthClear > 0.40)) {
      float furrowCrest = sin(worldPos.y * 0.78);
      float furrowSun = clamp(-dot(matMicroN * 15.0, uSun), -0.45, 0.45);
      // Deep furrow troughs trap ambient light; overturned moist clod crests catch warm solar rim
      c *= 0.90 + 0.10 * furrowCrest + furrowSun * 0.30 * uDay;
    }

    // 0C. CRUSHED GRAVEL & DIRT ROAD MINERAL FACET GLINTS
    if (isDirtTrackOrBank > 0.5 && (uSnow < 0.5 || bladeEarthClear > 0.40)) {
      vec2 gravCell = floor(worldPos * (isGravelSurface > 0.5 ? 2.5 : 1.9));
      float gHash = hash(gravCell + floor(uCamPos * 0.02));
      float stoneFacet = (gHash - 0.5) * (isGravelSurface > 0.5 ? 0.14 : 0.09);
      c *= 1.0 + stoneFacet * (1.0 - uWet * 0.45);
    }

    // 0D. MEADOW, STEPPE & CROP CANOPY ANISOTROPIC WIND-GUST WAVES (suppressed where turf was scalped by blade)
    if (isMeadowOrCrop > 0.5 && uSnow < 0.6 && offroadRutMask < 0.35 && bladeEarthClear < 0.35) {
      float wSpd = length(uWind);
      vec2 wDir = wSpd > 0.1 ? (uWind / wSpd) : vec2(0.92, 0.39);
      vec2 wPerp = vec2(-wDir.y, wDir.x);
      // Travelling wave fronts across grass & crop fields driven by uWindPhase and uWindGust
      vec3 gustN1 = noise2DAndGrad(worldPos * 0.026 - wDir * (uWindPhase * 0.38) + wPerp * (worldPos.x * 0.008));
      vec3 gustN2 = noise2DAndGrad(worldPos * 0.082 - wDir * (uWindPhase * 0.64) + vec2(13.7, -9.2));
      float waveCrest = smoothstep(0.32, 0.76, gustN1.x * 0.62 + gustN2.x * 0.38);
      float gustStrength = clamp((max(14.0, wSpd) / 48.0) * (0.65 + 0.35 * uWindGust), 0.18, 1.0);
      // Bent grass/wheat blades expose their glossy underside to the sun & sky
      vec3 bladeSheen = mix(vec3(0.14, 0.22, 0.10), sunGlintCol * vec3(0.88, 0.98, 0.74), uDay);
      c += bladeSheen * waveCrest * gustStrength * 0.13 * (0.35 + 0.65 * uDay);
      c *= 1.0 - (1.0 - waveCrest) * gustStrength * 0.065;
    }

    // 0E. FOREST HUMUS & MOSS FLOOR
    if (isForestFloor > 0.5 && uSnow < 0.5) {
      vec3 mossN = noise2DAndGrad(worldPos * 0.18 + vec2(9.4, -14.2));
      c *= 0.92 + 0.08 * mossN.x;
    }

    // 0F. 3D OFFROAD TIRE RUT SHADER (Sunken Trench Walls, Lateral Soil Berms & Wet Rut Mirror, reusing cachedRutGrad)
    if (offroadRutMask > 0.01) {
      vec2 rutGrad = cachedRutGrad;
      float wallSlope = length(rutGrad);
      float rutSunLit = clamp(dot(rutGrad, uSun) * 3.4, -0.44, 0.48);
      c *= 1.0 - offroadRutMask * 0.22 + rutSunLit * (0.38 + 0.62 * uDay);

      float rutWetness = clamp(uWet * 1.25 + bankMoisture * 0.8 + offroadRutMask * 0.55, 0.0, 1.0);
      vec2 rutReflUv = clamp(uv + (rutGrad * 0.014 + matMicroN * 0.18), vec2(0.001), vec2(0.999));
      vec3 rutBloom = texture(uBloomWide, rutReflUv).rgb;
      float rutGlint = pow(clamp(dot(normalize(rutGrad + matMicroN * 6.0 + uSun * 0.35), uSun), 0.0, 1.0), 14.0) * 0.36;
      c = mix(c, skyCol * 0.85, offroadRutMask * rutWetness * 0.18 * uDay);
      c += (sunGlintCol * rutGlint + rutBloom * mix(1.45, 0.22, uDay) + localLightCol * lampHere * 0.24 * wallSlope) * offroadRutMask * rutWetness;
    }

    // A. WET EARTH & SLICK MUD SHADER (driven by slower-drying soilMoisture so dirt/chernozem stays muddy after rain!)
    float effMudWet = max(uSoilWet, bankMoisture * 0.65);
    if (effMudWet > 0.01 && uFreezing < 0.75) {
      vec3 mudNoise = noise2DAndGrad(worldPos * 0.09 + vec2(-15.2, 9.4));
      float mudPatch = clamp(effMudWet * (0.45 + 0.55 * max(isDirtTrackOrBank, isPlowedChernozem) + 0.40 * (mudNoise.x - 0.4)), 0.0, 1.0) * (1.0 - uFreezing * 0.65);

      // Waterlogged chernozem / loam darkening
      c *= 1.0 - 0.22 * mudPatch;

      // Glossy wet mud clod highlights & sky/headlight sheen
      float mudSun = pow(clamp(dot(normalize(matMicroN * 9.0 + uSun * 0.35), uSun), 0.0, 1.0), 12.0) * 0.26;
      vec3 mudBloom = texture(uBloomWide, clamp(uv + matMicroN * 0.20, vec2(0.001), vec2(0.999))).rgb;
      c = mix(c, skyCol * 0.85, mudPatch * 0.09 * (0.4 + 0.6 * max(isDirtTrackOrBank, isPlowedChernozem)) * uDay);
      c += (sunGlintCol * mudSun + mudBloom * 1.10 * mix(1.4, 0.5, uDay)) * mudPatch * (0.45 + 0.55 * max(isDirtTrackOrBank, isPlowedChernozem));
    }

    // B. SNOWY EARTH & FIRST-SNOW PATCHY ACCUMULATION SHADER (Искрящийся снег и сугробы)
    if (uSnow > 0.01 && bladeEarthClear < 0.96) {
      // Smooth patchy snow dusting overlay on grass/fields during real-time accumulation between chunk rebuilds
      float earthSnowScale = 1.0 - bladeEarthClear * 0.94;
      vec3 snPatch = noise2DAndGrad(worldPos * 0.025 + vec2(11.3, -6.7));
      float earthSnowTintMask = clamp((uSnow - (1.0 - snPatch.x) * (1.0 - uSnow) * 0.65) * (1.0 - offroadRutMask * 0.55), 0.0, 1.0) * earthSnowScale;
      vec3 freshSnowCol = mix(vec3(0.74, 0.80, 0.88), vec3(0.93, 0.96, 0.99), uDay * 0.80 + 0.20);
      c = mix(c, max(c, freshSnowCol), earthSnowTintMask * 0.34 * localLightGain);

      // Cold azure-blue ambient scattering in snowdrift shadow troughs + warm sunlit crests
      float driftSlope = clamp(-dot(matMicroN * 10.0, uSun), -0.5, 0.5);
      vec3 snowShadowTint = vec3(-0.03, 0.00, 0.05) * max(0.0, -driftSlope) * uSnow * uDay * earthSnowScale;
      vec3 snowCrestTint = sunGlintCol * 0.06 * max(0.0, driftSlope) * uSnow * uDay * earthSnowScale;
      c += snowShadowTint + snowCrestTint;

      // Crystalline snow-crust scintillation (тысячи искрящихся снежинок на солнце и в свете фар)
      vec2 snowCell = floor(worldPos * 3.1);
      float sHash = hash(snowCell + floor((uCamPos + uSun * 150.0) * 0.035));
      float snowSparkle = smoothstep(0.964, 0.995, sHash) * uSnow * earthSnowScale * (0.65 * uDay + 0.85 * localLightGain + luma(wide) * 1.8);
      c += vec3(0.94, 0.98, 1.0) * snowSparkle * 0.72;
    }
  }

  // --- clarity: local contrast, stronger on the dark side so gaps between objects gain depth -----------------
  if (uClarity > 0.001) {
    vec3 blur = texture(uBlur, uv).rgb;
    vec3 detail = clamp(c - blur, -0.22, 0.22);
    vec3 k = mix(vec3(1.0), vec3(1.3), step(detail, vec3(0.0)));
    c += detail * k * uClarity;
  }

  // --- bounce light: nearby bright lights tint the surfaces they fall on (scaled by the surface colour) ----------
  if (uGi > 0.001) {
    c += wide * (c * 0.85 + 0.08) * uGi * mix(1.4, 0.45, uDay);
  }

  // --- lights glowing in fog / rain / snow (pre-filtered 1/8-res lookup: 1 tap instead of 18) ---------------
  if (uLightOn > 0.5 && uFogGlow > 0.001) {
    vec4 fl = texture(uFogLight, uv);
    c += fl.rgb * fl.a * uFogGlow * (0.25 + 0.75 * (1.0 - uDay)) * 0.5;
  }

  // --- bloom ------------------------------------------------------------------------------------------------
  if (uBloomStr > 0.001) {
    vec3 bloom = texture(uBloom, uv).rgb;
    c += bloom * uBloomStr * mix(1.0, 1.35, 1.0 - uDay);
  }

  // --- tone curve + grading + user color calibration --------------------------------------------------------
  if (uTone > 0.001) {
    vec3 graded = c * uExposure;
    float lg = luma(graded);
    float sw = 1.0 - smoothstep(0.0, 0.55, lg);
    float hw = smoothstep(0.35, 1.0, lg);
    graded += uShadowTint * sw + uHighTint * hw;
    graded = (graded - 0.45) * uContrast + 0.45;
    float lg2 = luma(graded);
    graded = mix(vec3(lg2), graded, uSat);
    graded = mix(graded, uHaze.rgb, uHaze.a);
    vec3 toned = sCurve(shoulder(max(graded, 0.0)));
    c = mix(shoulder(max(c, 0.0)), toned, uTone);
  } else {
    c = shoulder(max(c, 0.0));
  }

  // Apply explicit user Exposure / Contrast / Saturation adjustments
  c *= uUserExposure;
  c = (c - 0.45) * uUserContrast + 0.45;
  float lUser = luma(max(c, 0.0));
  c = clamp(mix(vec3(lUser), c, uUserSat), 0.0, 1.0);

  // --- vignette ---------------------------------------------------------------------------------------------
  if (uVig > 0.001) {
    float v = smoothstep(0.95, 0.30, sqrt(r2));
    c *= mix(1.0 - uVig, 1.0, v);
  }

  // --- film grain -------------------------------------------------------------------------------------------
  if (uGrain > 0.001) {
    float n = hash(gl_FragCoord.xy + fract(uTime) * 91.7) - 0.5;
    c += n * uGrain * 0.07 * (1.0 - luma(c) * 0.6);
  }

  o = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

const FS_FINAL = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
uniform sampler2D uTex;
uniform vec2 uTexel;
uniform float uFxaa;

float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

void main() {
  vec3 rgbM = texture(uTex, vUv).rgb;
  if (uFxaa < 0.5) { o = vec4(rgbM, 1.0); return; }
  vec3 rgbNW = texture(uTex, vUv + vec2(-1.0,  1.0) * uTexel).rgb;
  vec3 rgbNE = texture(uTex, vUv + vec2( 1.0,  1.0) * uTexel).rgb;
  vec3 rgbSW = texture(uTex, vUv + vec2(-1.0, -1.0) * uTexel).rgb;
  vec3 rgbSE = texture(uTex, vUv + vec2( 1.0, -1.0) * uTexel).rgb;
  float lM = luma(rgbM), lNW = luma(rgbNW), lNE = luma(rgbNE), lSW = luma(rgbSW), lSE = luma(rgbSE);
  float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
  float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
  if ((lMax - lMin) < max(0.0312, lMax * 0.125)) { o = vec4(rgbM, 1.0); return; }
  vec2 dir;
  dir.x = -((lNW + lNE) - (lSW + lSE));
  dir.y =  ((lNW + lSW) - (lNE + lSE));
  float dirReduce = max((lNW + lNE + lSW + lSE) * 0.25 * (1.0 / 8.0), 1.0 / 128.0);
  float rcpDirMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
  dir = clamp(dir * rcpDirMin, vec2(-8.0), vec2(8.0)) * uTexel;
  vec3 rgbA = 0.5 * (texture(uTex, vUv + dir * (1.0 / 3.0 - 0.5)).rgb + texture(uTex, vUv + dir * (2.0 / 3.0 - 0.5)).rgb);
  vec3 rgbB = rgbA * 0.5 + 0.25 * (texture(uTex, vUv + dir * -0.5).rgb + texture(uTex, vUv + dir * 0.5).rgb);
  float lB = luma(rgbB);
  o = vec4((lB < lMin || lB > lMax) ? rgbA : rgbB, 1.0);
}`;

interface Target {
  tex: WebGLTexture;
  fbo: WebGLFramebuffer;
  w: number;
  h: number;
}

interface Program {
  prog: WebGLProgram;
  u: Record<string, WebGLUniformLocation | null>;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

interface GradeState {
  exposure: number;
  contrast: number;
  sat: number;
  shadow: [number, number, number];
  high: [number, number, number];
  haze: [number, number, number, number];
  bloomBoost: number;
  day: number;
  wet: number;
  fogGlow: number;
}

export class GpuPostFx {
  public available = false;

  private gl: WebGL2RenderingContext | null = null;
  private source: HTMLCanvasElement;
  private target: HTMLCanvasElement;

  private pDown!: Program;
  private pUp!: Program;
  private pFogLight!: Program;
  private pComposite!: Program;
  private pFinal!: Program;
  private vao: WebGLVertexArrayObject | null = null;

  private srcTex: WebGLTexture | null = null;
  private lightTex: WebGLTexture | null = null;
  private lightColTex: WebGLTexture | null = null;
  private matTex: WebGLTexture | null = null;
  private noiseTex: WebGLTexture | null = null;
  private srcW = 0;
  private srcH = 0;
  private lightW = 0;
  private lightH = 0;
  private lightColW = 0;
  private lightColH = 0;
  private matW = 0;
  private matH = 0;
  private scene: Target | null = null;
  private bloomChain: Target[] = [];
  private blurA: Target | null = null;
  private blurB: Target | null = null;
  private fogLight: Target | null = null;
  private hdrFormat = false;
  private outW = 0;
  private outH = 0;

  private grade: GradeState = {
    exposure: 1, contrast: 1, sat: 1, shadow: [0, 0, 0], high: [0, 0, 0], haze: [0.5, 0.5, 0.55, 0], bloomBoost: 1, day: 1, wet: 0, fogGlow: 0,
  };
  private graded = false;
  private lost = false;
  private firePosRadBuf = new Float32Array(16 * 4);
  private fireWindBuf = new Float32Array(16 * 2);
  private wakePosRadBuf = new Float32Array(32 * 4);
  private wakeVelParamBuf = new Float32Array(32 * 4);
  private smoothWindVx = 14;
  private smoothWindVy = 4;
  private windPhaseAccum = 0;
  private smoothSnow = 0;
  private smoothRoadSnow = 0;
  private smoothSlush = 0;
  private smoothRoadIce = 0;
  private smoothRain = 0;
  private smoothSoilWet = 0;
  private smoothFreeze = 0;

  private preserveDrawingBuffer = false;

  constructor(source: HTMLCanvasElement, target: HTMLCanvasElement, options?: { preserveDrawingBuffer?: boolean }) {
    this.source = source;
    this.target = target;
    this.preserveDrawingBuffer = Boolean(options?.preserveDrawingBuffer);
    try {
      this.init();
    } catch (e) {
      console.warn('GpuPostFx: WebGL2 init failed, falling back to plain 2D canvas', e);
      this.available = false;
    }
  }

  private init() {
    const gl = this.target.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: this.preserveDrawingBuffer,
      powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('webgl2 unavailable');
    if (isSoftwareWebGL(gl)) throw new Error('software webgl detected; using fast 2D fallback');
    this.gl = gl;

    this.target.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; this.available = false; });
    this.target.addEventListener('webglcontextrestored', () => {
      this.lost = false;
      try { this.init(); } catch { this.available = false; }
    });

    this.hdrFormat = !!gl.getExtension('EXT_color_buffer_float');
    if (this.hdrFormat) gl.getExtension('OES_texture_float_linear');

    this.pDown = this.makeProgram(VS, FS_DOWN, ['uTex', 'uTexel', 'uThreshold', 'uKnee']);
    this.pUp = this.makeProgram(VS, FS_UP, ['uTex', 'uTexel', 'uScale']);
    this.pFogLight = this.makeProgram(VS, FS_FOG_LIGHT, ['uLight', 'uLightCol', 'uLightColOn', 'uLightSize']);
    this.pComposite = this.makeProgram(VS, FS_COMPOSITE, [
      'uSrc', 'uBloom', 'uBlur', 'uBloomWide', 'uLight', 'uLightOn', 'uLightSize', 'uLightCol', 'uLightColOn',
      'uFogLight', 'uNoise',
      'uMat', 'uMatOn', 'uMatSize', 'uGi', 'uWet', 'uSoilWet', 'uSnow', 'uRoadSnow', 'uSlush', 'uRoadIce', 'uRain', 'uFogGlow',
      'uSrcSize', 'uOutSize', 'uUpscale', 'uTime', 'uSun', 'uSunElev',
      'uCamPos', 'uCamZoom', 'uCamAngle', 'uCamCosSin', 'uFreezing',
      'uRelief', 'uClarity', 'uBloomStr',
      'uSharp', 'uTone', 'uExposure', 'uContrast', 'uSat', 'uShadowTint', 'uHighTint', 'uHaze', 'uVig', 'uGrain', 'uChroma', 'uDay',
      'uFireCount', 'uFirePosRad[0]', 'uFireWind[0]',
      'uWind', 'uWindPhase', 'uWindGust', 'uRiverFlow', 'uWakeCount', 'uWakePosRad[0]', 'uWakeVelParam[0]',
      'uWaterShader', 'uWaterWakes', 'uHeatShimmer', 'uFireLighting',
      'uUserExposure', 'uUserContrast', 'uUserSat',
    ]);
    this.pFinal = this.makeProgram(VS, FS_FINAL, ['uTex', 'uTexel', 'uFxaa']);

    this.vao = gl.createVertexArray();
    this.srcTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.srcTex);
    this.setTexParams(true);
    this.lightTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.lightTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
    this.setTexParams(true);
    this.lightColTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.lightColTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
    this.setTexParams(true);
    this.matTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.matTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
    this.setTexParams(false); // gl.NEAREST so discrete material IDs in R are never blurred across edges!

    // Precompute 256x256 seamless periodic value noise + analytical gradient LUT (64x64 lattice)
    this.noiseTex = this.createNoiseLutTexture();

    this.scene = null;
    this.bloomChain = [];
    this.blurA = null;
    this.blurB = null;
    this.fogLight = null;
    this.srcW = 0;
    this.srcH = 0;
    this.lightW = 1;
    this.lightH = 1;
    this.lightColW = 1;
    this.lightColH = 1;
    this.matW = 1;
    this.matH = 1;
    this.outW = 0;
    this.outH = 0;
    this.available = true;
  }

  private createNoiseLutTexture(): WebGLTexture {
    const gl = this.gl!;
    const N = 256;
    const GRID = 64;
    const lattice = new Float32Array(GRID * GRID);
    for (let y = 0; y < GRID; y++) {
      for (let x = 0; x < GRID; x++) {
        // Deterministic hash matching GLSL hash21 spirit
        const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
        lattice[y * GRID + x] = s - Math.floor(s);
      }
    }
    const pixels = new Uint8Array(N * N * 4);
    for (let py = 0; py < N; py++) {
      const gy = (py + 0.5) * (GRID / N);
      const iy0 = Math.floor(gy) & (GRID - 1);
      const iy1 = (iy0 + 1) & (GRID - 1);
      const fy = gy - Math.floor(gy);
      const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
      const duy = 30 * fy * fy * (fy * (fy - 2) + 1);
      for (let px = 0; px < N; px++) {
        const gx = (px + 0.5) * (GRID / N);
        const ix0 = Math.floor(gx) & (GRID - 1);
        const ix1 = (ix0 + 1) & (GRID - 1);
        const fx = gx - Math.floor(gx);
        const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
        const dux = 30 * fx * fx * (fx * (fx - 2) + 1);

        const a = lattice[iy0 * GRID + ix0];
        const b = lattice[iy0 * GRID + ix1];
        const c = lattice[iy1 * GRID + ix0];
        const d = lattice[iy1 * GRID + ix1];
        const k1 = b - a;
        const k2 = c - a;
        const k3 = a - b - c + d;
        const val = a + k1 * ux + k2 * uy + k3 * ux * uy;
        const dx = dux * (k1 + k3 * uy);
        const dy = duy * (k2 + k3 * ux);

        const idx = (py * N + px) * 4;
        pixels[idx] = Math.max(0, Math.min(255, Math.round(val * 255)));
        pixels[idx + 1] = Math.max(0, Math.min(255, Math.round((dx * 0.25 + 0.5) * 255)));
        pixels[idx + 2] = Math.max(0, Math.min(255, Math.round((dy * 0.25 + 0.5) * 255)));
        pixels[idx + 3] = 255;
      }
    }
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    return tex;
  }

  private compile(type: number, src: string): WebGLShader {
    const gl = this.gl!;
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh);
      gl.deleteShader(sh);
      throw new Error('shader compile: ' + log);
    }
    return sh;
  }

  private makeProgram(vs: string, fs: string, uniforms: string[]): Program {
    const gl = this.gl!;
    const prog = gl.createProgram()!;
    gl.attachShader(prog, this.compile(gl.VERTEX_SHADER, vs));
    gl.attachShader(prog, this.compile(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('program link: ' + gl.getProgramInfoLog(prog));
    const u: Record<string, WebGLUniformLocation | null> = {};
    for (const name of uniforms) u[name] = gl.getUniformLocation(prog, name);
    return { prog, u };
  }

  private setTexParams(linear: boolean) {
    const gl = this.gl!;
    const f = linear ? gl.LINEAR : gl.NEAREST;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  private makeTarget(w: number, h: number, hdr: boolean): Target {
    const gl = this.gl!;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (hdr && this.hdrFormat) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
    this.setTexParams(true);
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fbo, w, h };
  }

  private freeTarget(t: Target | null) {
    if (!t || !this.gl) return;
    this.gl.deleteFramebuffer(t.fbo);
    this.gl.deleteTexture(t.tex);
  }

  private freeTargets() {
    this.freeTarget(this.scene);
    this.bloomChain.forEach((t) => this.freeTarget(t));
    this.freeTarget(this.blurA);
    this.freeTarget(this.blurB);
    this.freeTarget(this.fogLight);
    this.scene = null;
    this.bloomChain = [];
    this.blurA = null;
    this.blurB = null;
    this.fogLight = null;
  }

  /** Size the output canvas (device pixels) and rebuild the intermediate targets. */
  public resize(outW: number, outH: number) {
    if (!this.gl || !this.available) return;
    outW = Math.max(2, Math.round(outW));
    outH = Math.max(2, Math.round(outH));
    if (outW === this.outW && outH === this.outH) return;
    this.outW = outW;
    this.outH = outH;
    this.target.width = outW;
    this.target.height = outH;
    this.freeTargets();
    this.scene = this.makeTarget(outW, outH, false);
    let w = outW;
    let h = outH;
    for (let i = 0; i < 4; i++) {
      w = Math.max(2, w >> 1);
      h = Math.max(2, h >> 1);
      this.bloomChain.push(this.makeTarget(w, h, true));
    }
    this.blurA = this.makeTarget(Math.max(2, outW >> 2), Math.max(2, outH >> 2), false);
    this.blurB = this.makeTarget(Math.max(2, outW >> 3), Math.max(2, outH >> 3), false);
    this.fogLight = this.makeTarget(Math.max(2, outW >> 3), Math.max(2, outH >> 3), false);
  }

  /** Target colour grade for the time of day and weather; eased each frame so changes never pop. */
  private computeGrade(hour: number, weather: string, sunrise: number, sunset: number): GradeState {
    const dayLen = Math.max(1, sunset - sunrise);
    const frac = clamp01((hour - sunrise) / dayLen);
    const sunElev = hour > sunrise && hour < sunset ? Math.sin(Math.PI * frac) : 0;
    const day = smooth(0.0, 0.35, sunElev);

    // warm light near sunrise / sunset, cold blue at night
    const golden = Math.exp(-Math.pow((hour - (sunrise + 0.8)) / 1.2, 2)) + Math.exp(-Math.pow((hour - (sunset - 0.9)) / 1.4, 2));
    const dusk = Math.exp(-Math.pow((hour - (sunset + 0.9)) / 1.1, 2)) + Math.exp(-Math.pow((hour - (sunrise - 0.7)) / 1.0, 2));
    const night = 1 - day;

    const shadow: [number, number, number] = [
      -0.005 * night + 0.003 * golden + 0.005 * dusk,
      -0.001 * night - 0.001 * golden,
      0.012 * night - 0.004 * golden + 0.01 * dusk,
    ];
    const high: [number, number, number] = [
      0.022 * golden + 0.006 * day - 0.005 * night,
      0.01 * golden + 0.003 * day,
      -0.015 * golden - 0.002 * day + 0.006 * night,
    ];
    let exposure = 1.0 + 0.01 * golden;
    let contrast = 1.0;
    let sat = lerp(0.97, 1.02, day) + 0.03 * golden;
    const haze: [number, number, number, number] = [lerp(0.08, 0.72, day), lerp(0.1, 0.76, day), lerp(0.16, 0.8, day), 0];
    let bloomBoost = lerp(1.15, 0.8, day);
    let wet = 0;
    let fogGlow = 0;

    switch (weather) {
      case 'overcast': sat *= 0.90; contrast *= 0.98; haze[3] = 0.03; fogGlow = 0.1; break;
      case 'drizzle': sat *= 0.92; haze[3] = 0.04; bloomBoost *= 1.08; wet = 0.55; fogGlow = 0.3; break;
      case 'rain': sat *= 0.88; exposure *= 0.98; haze[3] = 0.06; bloomBoost *= 1.15; wet = 0.9; fogGlow = 0.45; break;
      case 'storm': sat *= 0.82; exposure *= 0.94; contrast *= 1.0; haze[3] = 0.08; bloomBoost *= 1.2; wet = 1; fogGlow = 0.55; break;
      case 'fog': sat *= 0.78; contrast *= 0.94; haze[3] = 0.18; bloomBoost *= 1.18; fogGlow = 1; break;
      case 'snow': sat *= 0.88; exposure *= 1.02; haze[3] = 0.06; wet = 0.15; fogGlow = 0.35; break;
      case 'blizzard': sat *= 0.76; exposure *= 1.01; haze[3] = 0.14; fogGlow = 0.7; break;
      default: break;
    }
    return { exposure, contrast, sat, shadow, high, haze, bloomBoost, day, wet, fogGlow };
  }

  private easeGrade(target: GradeState, dt: number) {
    const k = this.graded ? 1 - Math.exp(-Math.max(0.001, Math.min(0.25, dt)) * 1.6) : 1;
    this.graded = true;
    const g = this.grade;
    g.exposure = lerp(g.exposure, target.exposure, k);
    g.contrast = lerp(g.contrast, target.contrast, k);
    g.sat = lerp(g.sat, target.sat, k);
    g.bloomBoost = lerp(g.bloomBoost, target.bloomBoost, k);
    g.day = lerp(g.day, target.day, k);
    // surfaces dry out more slowly than they get wet
    g.wet = lerp(g.wet, target.wet, target.wet > g.wet ? k : k * 0.3);
    g.fogGlow = lerp(g.fogGlow, target.fogGlow, k);
    for (let i = 0; i < 3; i++) {
      g.shadow[i] = lerp(g.shadow[i], target.shadow[i], k);
      g.high[i] = lerp(g.high[i], target.high[i], k);
    }
    for (let i = 0; i < 4; i++) g.haze[i] = lerp(g.haze[i], target.haze[i], k);
  }

  private bindTex(unit: number, tex: WebGLTexture | null) {
    const gl = this.gl!;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
  }

  private pass(t: Target | null, w: number, h: number) {
    const gl = this.gl!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fbo : null);
    gl.viewport(0, 0, w, h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** Run the whole chain for the current content of the source canvas. */
  public render(frame: PostFxFrame, s: PostFxSettings): boolean {
    const gl = this.gl;
    if (!gl || !this.available || this.lost || !this.scene || !this.srcTex) return false;
    const sw = this.source.width;
    const sh = this.source.height;
    if (sw < 2 || sh < 2) return false;

    const sunrise = frame.sunrise ?? 6;
    const sunset = frame.sunset ?? 19;
    this.easeGrade(this.computeGrade(frame.hour, frame.weather, sunrise, sunset), frame.dt);
    const g = this.grade;

    // --- upload the 2D frame (use texSubImage2D when dimensions are unchanged to avoid GPU reallocation) ---
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.vao);
    this.bindTex(0, this.srcTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    if (sw !== this.srcW || sh !== this.srcH) {
      this.srcW = sw;
      this.srcH = sh;
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, this.source);
    } else {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.source);
    }

    // --- lightmap (darkness layer & accumulated RGB light color) -----------------------------------------------
    const lm = frame.lightmap && frame.lightmap.width > 1 && frame.lightmap.height > 1 ? frame.lightmap : null;
    if (lm && this.lightTex) {
      this.bindTex(3, this.lightTex);
      if (lm.width !== this.lightW || lm.height !== this.lightH) {
        this.lightW = lm.width;
        this.lightH = lm.height;
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, lm);
      } else {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, lm);
      }
    }
    const lcm = frame.lightColor && frame.lightColor.width > 1 && frame.lightColor.height > 1 ? frame.lightColor : null;
    if (lcm && this.lightColTex) {
      this.bindTex(6, this.lightColTex);
      if (lcm.width !== this.lightColW || lcm.height !== this.lightColH) {
        this.lightColW = lcm.width;
        this.lightColH = lcm.height;
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, lcm);
      } else {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, lcm);
      }
    }

    // --- material G-buffer (material IDs + fluid thickness) --------------------------------------------------
    const mm = frame.materialMap && frame.materialMap.width > 1 && frame.materialMap.height > 1 ? frame.materialMap : null;
    if (mm && this.matTex) {
      this.bindTex(5, this.matTex);
      if (mm.width !== this.matW || mm.height !== this.matH) {
        this.matW = mm.width;
        this.matH = mm.height;
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, mm);
      } else {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, mm);
      }
    }

    // --- bloom chain -----------------------------------------------------------------------------------------
    const bloomOn = s.bloom > 0 || s.gi > 0 || s.wet > 0 || (s.waterShader ?? 0) > 0;
    const bloomRadMult = Math.max(0.5, Math.min(1.6, (s.bloomRadius ?? 100) / 100));
    if (bloomOn) {
      gl.useProgram(this.pDown.prog);
      let prevTex: WebGLTexture = this.srcTex;
      let prevW = sw;
      let prevH = sh;
      for (let i = 0; i < this.bloomChain.length; i++) {
        const t = this.bloomChain[i];
        this.bindTex(0, prevTex);
        gl.uniform1i(this.pDown.u.uTex, 0);
        gl.uniform2f(this.pDown.u.uTexel, bloomRadMult / prevW, bloomRadMult / prevH);
        gl.uniform1f(this.pDown.u.uThreshold, i === 0 ? 0.72 : -1);
        gl.uniform1f(this.pDown.u.uKnee, 0.28);
        this.pass(t, t.w, t.h);
        prevTex = t.tex;
        prevW = t.w;
        prevH = t.h;
      }
      gl.useProgram(this.pUp.prog);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      for (let i = this.bloomChain.length - 1; i > 0; i--) {
        const small = this.bloomChain[i];
        const big = this.bloomChain[i - 1];
        this.bindTex(0, small.tex);
        gl.uniform1i(this.pUp.u.uTex, 0);
        gl.uniform2f(this.pUp.u.uTexel, bloomRadMult / small.w, bloomRadMult / small.h);
        gl.uniform1f(this.pUp.u.uScale, 0.62);
        this.pass(big, big.w, big.h);
      }
      gl.disable(gl.BLEND);
    }

    // --- blurred copy for clarity ----------------------------------------------------------------------------
    const clarityOn = s.clarity > 0 && this.blurA && this.blurB;
    if (clarityOn) {
      gl.useProgram(this.pDown.prog);
      this.bindTex(0, this.srcTex);
      gl.uniform1i(this.pDown.u.uTex, 0);
      gl.uniform2f(this.pDown.u.uTexel, 2 / sw, 2 / sh);
      gl.uniform1f(this.pDown.u.uThreshold, -1);
      this.pass(this.blurA!, this.blurA!.w, this.blurA!.h);
      this.bindTex(0, this.blurA!.tex);
      gl.uniform2f(this.pDown.u.uTexel, 1 / this.blurA!.w, 1 / this.blurA!.h);
      this.pass(this.blurB!, this.blurB!.w, this.blurB!.h);
    }

    // --- low-res atmospheric fog-light scattering pass (replaces 18 full-res lightmap fetches in FS_COMPOSITE) ---
    const fogScatMult = (s.fogScattering ?? 85) / 100;
    const fogGlowVal = fogScatMult * g.fogGlow;
    const fogLightActive = !!(lm && fogGlowVal > 0.001 && this.fogLight);
    if (fogLightActive && this.fogLight) {
      const fl = this.pFogLight;
      gl.useProgram(fl.prog);
      this.bindTex(3, this.lightTex);
      this.bindTex(6, this.lightColTex);
      gl.uniform1i(fl.u.uLight, 3);
      gl.uniform1i(fl.u.uLightCol, 6);
      gl.uniform1f(fl.u.uLightColOn, lcm ? 1 : 0);
      gl.uniform2f(fl.u.uLightSize, lm!.width, lm!.height);
      this.pass(this.fogLight, this.fogLight.w, this.fogLight.h);
    }

    // --- composite -------------------------------------------------------------------------------------------
    const c = this.pComposite;
    gl.useProgram(c.prog);
    this.bindTex(0, this.srcTex);
    this.bindTex(1, bloomOn ? this.bloomChain[0].tex : this.srcTex);
    this.bindTex(2, clarityOn ? this.blurB!.tex : this.srcTex);
    this.bindTex(3, this.lightTex);
    this.bindTex(4, bloomOn ? this.bloomChain[2].tex : this.srcTex);
    this.bindTex(5, this.matTex);
    this.bindTex(6, this.lightColTex);
    this.bindTex(7, fogLightActive && this.fogLight ? this.fogLight.tex : this.lightTex);
    this.bindTex(8, this.noiseTex);
    gl.uniform1i(c.u.uSrc, 0);
    gl.uniform1i(c.u.uBloom, 1);
    gl.uniform1i(c.u.uBlur, 2);
    gl.uniform1i(c.u.uLight, 3);
    gl.uniform1i(c.u.uBloomWide, 4);
    gl.uniform1i(c.u.uMat, 5);
    gl.uniform1i(c.u.uLightCol, 6);
    gl.uniform1i(c.u.uFogLight, 7);
    gl.uniform1i(c.u.uNoise, 8);
    gl.uniform1f(c.u.uLightOn, lm ? 1 : 0);
    gl.uniform2f(c.u.uLightSize, lm ? lm.width : 1, lm ? lm.height : 1);
    gl.uniform1f(c.u.uLightColOn, lcm ? 1 : 0);
    gl.uniform1f(c.u.uMatOn, mm ? 1 : 0);
    gl.uniform2f(c.u.uMatSize, mm ? mm.width : 1, mm ? mm.height : 1);
    gl.uniform1f(c.u.uGi, bloomOn ? (s.gi / 100) * 0.55 : 0);

    // Drive wet asphalt sheen directly from real persistent surfaceWetness (no global puddles.length artifact!)
    const targetAsphaltWet = typeof frame.surfaceWetness === 'number'
      ? frame.surfaceWetness
      : Math.max(g.wet, frame.hasResidualWetness ? 0.35 : 0);
    const targetSoilWet = typeof frame.soilMoisture === 'number'
      ? Math.max(0, (frame.soilMoisture - 0.14) / 0.86)
      : targetAsphaltWet;
    const targetSnow = typeof frame.snowCover === 'number'
      ? frame.snowCover
      : ((frame.season === 'winter' ? 0.85 : 0.0) + (frame.weather === 'blizzard' ? 0.5 : frame.weather === 'snow' ? 0.25 : 0.0));
    const targetRoadSnow = typeof frame.roadSnowCover === 'number'
      ? frame.roadSnowCover
      : targetSnow * 0.55;
    const targetSlush = typeof frame.slushLevel === 'number' ? frame.slushLevel : 0;
    const targetRoadIce = typeof frame.roadIceLevel === 'number' ? frame.roadIceLevel : 0;
    const targetFreeze = typeof frame.freezeProgress === 'number'
      ? frame.freezeProgress
      : (frame.isFreezing ? 1.0 : 0.0);
    const targetRain = (targetFreeze < 0.7)
      ? (frame.weather === 'storm' ? 1.0 : frame.weather === 'rain' ? 0.75 : frame.weather === 'drizzle' ? 0.40 : 0.0)
      : 0.0;

    const wLerp = 1 - Math.exp(-Math.max(0.001, Math.min(0.25, frame.dt || 0.016)) * 2.5);
    this.smoothSnow = lerp(this.smoothSnow, Math.max(0, Math.min(1.0, targetSnow)), wLerp);
    this.smoothRoadSnow = lerp(this.smoothRoadSnow, Math.max(0, Math.min(1.0, targetRoadSnow)), wLerp);
    this.smoothSlush = lerp(this.smoothSlush, Math.max(0, Math.min(1.0, targetSlush)), wLerp);
    this.smoothRoadIce = lerp(this.smoothRoadIce, Math.max(0, Math.min(1.0, targetRoadIce)), wLerp);
    this.smoothRain = lerp(this.smoothRain, Math.max(0, Math.min(1.0, targetRain)), wLerp);
    this.smoothSoilWet = lerp(this.smoothSoilWet, Math.max(0, Math.min(1.0, targetSoilWet)), wLerp);
    this.smoothFreeze = lerp(this.smoothFreeze, Math.max(0, Math.min(1.0, targetFreeze)), wLerp);

    const effWetWeather = Math.max(targetAsphaltWet, g.wet * 0.35);
    gl.uniform1f(c.u.uWet, bloomOn ? (s.wet / 100) * Math.min(1.0, effWetWeather) : 0);
    gl.uniform1f(c.u.uSoilWet, bloomOn ? (s.wet / 100) * this.smoothSoilWet : 0);
    gl.uniform1f(c.u.uSnow, this.smoothSnow);
    gl.uniform1f(c.u.uRoadSnow, this.smoothRoadSnow);
    gl.uniform1f(c.u.uSlush, this.smoothSlush);
    gl.uniform1f(c.u.uRoadIce, this.smoothRoadIce);
    gl.uniform1f(c.u.uRain, this.smoothRain);

    gl.uniform1f(c.u.uFogGlow, fogLightActive ? fogGlowVal : 0);
    gl.uniform2f(c.u.uSrcSize, sw, sh);
    gl.uniform2f(c.u.uOutSize, this.outW, this.outH);
    const needUpscale = (s.bicubicUpscale !== false) && (sw < this.outW * 0.98 || sh < this.outH * 0.98);
    gl.uniform1f(c.u.uUpscale, needUpscale ? 1 : 0);
    gl.uniform1f(c.u.uTime, frame.timeSec);
    const dprScale = this.target.clientWidth > 0 ? this.outW / this.target.clientWidth : 1;
    gl.uniform2f(c.u.uCamPos, frame.cameraX ?? 0, frame.cameraY ?? 0);
    gl.uniform1f(c.u.uCamZoom, (frame.cameraZoom ?? 1) * dprScale);
    gl.uniform1f(c.u.uCamAngle, frame.cameraAngle);
    const camRot = frame.cameraAngle + Math.PI * 0.5;
    gl.uniform2f(c.u.uCamCosSin, Math.cos(camRot), Math.sin(camRot));
    gl.uniform1f(c.u.uFreezing, this.smoothFreeze);
    gl.uniform1f(c.u.uWaterShader, Math.max(0, Math.min(1, (s.waterShader ?? 85) / 100)));
    gl.uniform1f(c.u.uWaterWakes, Math.max(0, Math.min(1, (s.waterWakes ?? 85) / 100)));
    gl.uniform1f(c.u.uHeatShimmer, Math.max(0, Math.min(1.8, (s.heatShimmer ?? 85) / 100)));
    gl.uniform1f(c.u.uFireLighting, Math.max(0, Math.min(1.8, (s.fireLighting ?? 90) / 100)));
    gl.uniform1f(c.u.uUserExposure, Math.max(0.4, Math.min(1.8, (s.exposure ?? 100) / 100)));
    gl.uniform1f(c.u.uUserContrast, Math.max(0.4, Math.min(1.8, (s.contrast ?? 100) / 100)));
    gl.uniform1f(c.u.uUserSat, Math.max(0.0, Math.min(1.8, (s.saturation ?? 100) / 100)));

    // Upload active world-space fire sources (max 16) for thermal heat shimmer & normal-mapped relief lighting
    const fires = frame.fires;
    const fireCount = fires ? Math.min(16, fires.length) : 0;
    gl.uniform1i(c.u.uFireCount, fireCount);
    if (fireCount > 0 && fires) {
      for (let i = 0; i < fireCount; i++) {
        const fSrc = fires[i];
        const b4 = i * 4;
        this.firePosRadBuf[b4] = fSrc.x;
        this.firePosRadBuf[b4 + 1] = fSrc.y;
        this.firePosRadBuf[b4 + 2] = fSrc.radius;
        this.firePosRadBuf[b4 + 3] = fSrc.intensity;
        const b2 = i * 2;
        this.fireWindBuf[b2] = fSrc.windVx;
        this.fireWindBuf[b2 + 1] = fSrc.windVy;
      }
      gl.uniform4fv(c.u['uFirePosRad[0]'], this.firePosRadBuf, 0, fireCount * 4);
      gl.uniform2fv(c.u['uFireWind[0]'], this.fireWindBuf, 0, fireCount * 2);
    }

    // Upload physical wind & river flow vectors and active water wakes (max 32) for direct GPU water wave & foam simulation.
    // Smooth the wind vector with a slow low-pass filter so gusts never rotate or slosh the entire wave coordinate grid,
    // and monotonically integrate windPhaseAccum so waves always propagate forward!
    const rawWindVx = frame.windVx ?? 14;
    const rawWindVy = frame.windVy ?? 4;
    const rawWindSpeed = Math.hypot(rawWindVx, rawWindVy);
    const dtClamped = Math.max(0.001, Math.min(0.1, frame.dt || 0.016));
    const windSmoothAlpha = 1 - Math.exp(-dtClamped * 0.45);
    this.smoothWindVx += (rawWindVx - this.smoothWindVx) * windSmoothAlpha;
    this.smoothWindVy += (rawWindVy - this.smoothWindVy) * windSmoothAlpha;
    const smoothSpeed = Math.max(1.0, Math.hypot(this.smoothWindVx, this.smoothWindVy));
    const gustRatio = Math.max(0.6, Math.min(2.2, rawWindSpeed / smoothSpeed));
    this.windPhaseAccum = (this.windPhaseAccum + dtClamped * (0.42 + rawWindSpeed * 0.032)) % 10000.0;

    gl.uniform2f(c.u.uWind, this.smoothWindVx, this.smoothWindVy);
    gl.uniform1f(c.u.uWindPhase, this.windPhaseAccum);
    gl.uniform1f(c.u.uWindGust, gustRatio);
    gl.uniform2f(c.u.uRiverFlow, frame.riverFlowVx ?? 0, frame.riverFlowVy ?? 0);
    const wakes = frame.wakes;
    const wakeCount = wakes ? Math.min(32, wakes.length) : 0;
    gl.uniform1i(c.u.uWakeCount, wakeCount);
    if (wakeCount > 0 && wakes) {
      for (let i = 0; i < wakeCount; i++) {
        const wSrc = wakes[i];
        const b4 = i * 4;
        this.wakePosRadBuf[b4] = wSrc.x;
        this.wakePosRadBuf[b4 + 1] = wSrc.y;
        this.wakePosRadBuf[b4 + 2] = wSrc.radius;
        this.wakePosRadBuf[b4 + 3] = wSrc.intensity;
        this.wakeVelParamBuf[b4] = wSrc.vx;
        this.wakeVelParamBuf[b4 + 1] = wSrc.vy;
        this.wakeVelParamBuf[b4 + 2] = wSrc.progress;
        this.wakeVelParamBuf[b4 + 3] = wSrc.typeAndFoam;
      }
      gl.uniform4fv(c.u['uWakePosRad[0]'], this.wakePosRadBuf, 0, wakeCount * 4);
      gl.uniform4fv(c.u['uWakeVelParam[0]'], this.wakeVelParamBuf, 0, wakeCount * 4);
    }

    // light comes from the opposite side of the game's shadow direction, rotated into screen space
    const sunState = getCurrentSunShadowState();
    const wx = sunState.sunDirX;
    const wy = sunState.sunDirY;
    const a = -frame.cameraAngle - Math.PI / 2;
    const cosA = Math.cos(a);
    const sinA = Math.sin(a);
    const sx = wx * cosA - wy * sinA;
    const sy = wx * sinA + wy * cosA;
    gl.uniform2f(c.u.uSun, sx, -sy); // UV space has Y pointing up
    gl.uniform1f(c.u.uSunElev, Math.max(0.05, Math.min(1, sunState.sunElevation)));

    const grading = s.grading / 100;
    gl.uniform1f(c.u.uRelief, (s.relief / 100) * 0.8);
    gl.uniform1f(c.u.uClarity, clarityOn ? (s.clarity / 100) * 0.7 : 0);
    gl.uniform1f(c.u.uBloomStr, s.bloom > 0 ? (s.bloom / 100) * 0.6 * g.bloomBoost : 0);
    gl.uniform1f(c.u.uSharp, s.sharpness / 100);
    gl.uniform1f(c.u.uTone, grading);
    gl.uniform1f(c.u.uExposure, g.exposure);
    gl.uniform1f(c.u.uContrast, g.contrast);
    gl.uniform1f(c.u.uSat, g.sat);
    gl.uniform3f(c.u.uShadowTint, g.shadow[0], g.shadow[1], g.shadow[2]);
    gl.uniform3f(c.u.uHighTint, g.high[0], g.high[1], g.high[2]);
    gl.uniform4f(c.u.uHaze, g.haze[0], g.haze[1], g.haze[2], g.haze[3]);
    gl.uniform1f(c.u.uVig, (s.vignette / 100) * 0.55);
    gl.uniform1f(c.u.uGrain, s.grain / 100);
    gl.uniform1f(c.u.uChroma, s.chromatic / 100);
    gl.uniform1f(c.u.uDay, g.day);

    if (s.antiAlias) {
      this.pass(this.scene, this.outW, this.outH);

      // --- final (FXAA) --------------------------------------------------------------------------------------
      const f = this.pFinal;
      gl.useProgram(f.prog);
      this.bindTex(0, this.scene.tex);
      gl.uniform1i(f.u.uTex, 0);
      gl.uniform2f(f.u.uTexel, 1 / this.outW, 1 / this.outH);
      gl.uniform1f(f.u.uFxaa, 1);
      this.pass(null, this.outW, this.outH);
    } else {
      // Bypass intermediate full-res FBO & copy pass when FXAA is disabled
      this.pass(null, this.outW, this.outH);
    }
    return true;
  }

  public dispose() {
    this.freeTargets();
    const gl = this.gl;
    if (gl) {
      if (this.srcTex) gl.deleteTexture(this.srcTex);
      if (this.lightTex) gl.deleteTexture(this.lightTex);
      if (this.lightColTex) gl.deleteTexture(this.lightColTex);
      if (this.matTex) gl.deleteTexture(this.matTex);
      if (this.noiseTex) gl.deleteTexture(this.noiseTex);
      if (this.vao) gl.deleteVertexArray(this.vao);
      [this.pDown, this.pUp, this.pFogLight, this.pComposite, this.pFinal].forEach((p) => p && gl.deleteProgram(p.prog));
    }
    this.available = false;
  }
}
