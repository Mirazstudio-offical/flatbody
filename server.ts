import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { Request, Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import {
  fetchOvertureBundle,
  buildStandaloneOvertureElements,
  enrichOsmElementsWithOverture,
  type OvertureMapSourceMode,
  type OverpassCompatElement,
} from './overtureProvider';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.join(__dirname, 'dist');

const DECISION_MODEL = 'gemini-decision-1';
// Decisions API supports up to 1,000 independent questions in a single shared-input batch.
// With 2-4 questions per vehicle, 120 vehicles safely fits in ONE single batch request.
const MAX_VEHICLES_PER_BATCH = 120;

const SPEED_RUBRIC: string[] = [
  '0% - Full stop required immediately (red light, closed crossing, stopped obstacle within stopping distance, pedestrian, cross-traffic conflict)',
  '25% - Very slow creep, tight intersection turn, heavy congestion, or close lead vehicle (<12m)',
  '50% - Moderate urban caution, approaching intersection, yellow light, or matching slower traffic ahead',
  '80% - Normal steady cruise safely below or near road speed limit with clear gap ahead',
  '100% - Completely clear open road ahead; drive at full road speed limit or brisk overtake',
];

const MANEUVER_CRITERIA: Record<string, string> = {
  accelerate: 'Open road ahead (no close lead obstacle, no red/yellow stop, no crossing/pedestrian); accelerate smoothly toward speed limit.',
  cruise: 'Clear safe following gap ahead; maintain steady cruising speed smoothly in lane.',
  slow_down: 'Approach a slower vehicle, upcoming turn, or yellow light smoothly by easing off and decelerating.',
  hard_brake: 'Apply firm or emergency braking NOW: leadGapM <= stopDistM with slower/stopped obstacle, imminent collision (ttc < 2.2s), close pedestrian, red light close to stop line, or closed railway crossing.',
  stop_hold: 'Hold completely stationary at a red/red_yellow light, stop line, closed railway barrier, crosswalk pedestrian, cross-traffic conflict, or directly behind a stopped car (leadGapM < 12m and leadSpd < 5).',
  yield_shoulder: 'Pull toward the right shoulder and slow down to yield for a nearby emergency siren vehicle or oncoming hazard.',
  lane_left: 'Change or steer into the clear left lane (leftClear=true) to overtake a slower/stopped lead obstacle or align for a left turn.',
  lane_right: 'Change or steer into the clear right lane (rightClear=true) to bypass an obstacle, keep right, or align for a right turn.',
  reverse_recover: 'Vehicle is front-blocked by wall or head-on wedged/stuck (stuckSec >= 2.0) with rearClear=true; reverse briefly to recover.',
};

interface VehiclePerceptionPayload {
  vehId: string;
  type: string;
  archetype: string;
  speedKmh: number;
  speedLimitKmh: number;
  stoppingDistM: number;
  inIntersection: boolean;
  distToStopLineM: number | null;
  trafficLight: 'red' | 'yellow' | 'red_yellow' | 'green' | 'none';
  railwayCrossingClosed: boolean;
  distToCrossingM: number | null;
  mustYieldMainRoad: boolean;
  availableTurns: string[];
  blockedTurns: string[];
  currentPlannedTurn: string;
  hasLeftSameDirLane: boolean;
  leftLaneClear: boolean;
  hasRightSameDirLane: boolean;
  rightLaneClear: boolean;
  downstreamBlocked: boolean;
  leadObstacleType: 'vehicle' | 'prop' | 'none';
  leadGapM: number | null;
  leadSpeedKmh: number | null;
  leadClosingTtcSec: number | null;
  pedestrianAheadM: number | null;
  crossTrafficConflict: boolean;
  oncomingConflict: boolean;
  emergencySirenNearby: boolean;
  stuckSec: number;
  headOnConflict: boolean;
  rearClear: boolean;
  frontWallBlocked: boolean;
}

interface DecisionQuestionSpec {
  type: 'noul' | 'choice' | 'score';
  instructions: string;
  criteria?: Record<string, string> | string[] | { true_description: string; false_description: string };
}

let cachedDecisionsClient: GoogleGenAI | null = null;
let cachedApiKey: string | undefined;

function getDecisionsClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  if (!cachedDecisionsClient || cachedApiKey !== apiKey) {
    cachedApiKey = apiKey;
    cachedDecisionsClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedDecisionsClient;
}

function extractApiError(err: unknown): { status: number; message: string } {
  if (err && typeof err === 'object') {
    const anyErr = err as { status?: number; code?: number; message?: string };
    const statusCandidate = Number(anyErr.status || anyErr.code);
    const status = Number.isFinite(statusCandidate) && statusCandidate >= 400 && statusCandidate < 600
      ? statusCandidate
      : 502;
    const rawMsg = typeof anyErr.message === 'string' && anyErr.message.trim().length > 0
      ? anyErr.message.trim()
      : 'Gemini Decisions API request failed.';
    return { status, message: rawMsg };
  }
  return { status: 502, message: String(err || 'Unknown Gemini Decisions API error') };
}

function sanitizeVehicles(raw: unknown): VehiclePerceptionPayload[] {
  if (!Array.isArray(raw)) return [];
  const out: VehiclePerceptionPayload[] = [];
  for (let i = 0; i < raw.length && out.length < MAX_VEHICLES_PER_BATCH; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const v = item as Partial<VehiclePerceptionPayload>;
    if (typeof v.vehId !== 'string' || !v.vehId) continue;
    const speedKmh = Number.isFinite(v.speedKmh) ? Math.max(0, Math.round(Number(v.speedKmh))) : 0;
    const speedMs = speedKmh / 3.6;
    const defaultStopDist = Math.round((speedMs * 1.15 + (speedMs * speedMs) / (2 * 6.5) + 4.5) * 10) / 10;

    out.push({
      vehId: v.vehId.slice(0, 64),
      type: typeof v.type === 'string' ? v.type.slice(0, 32) : 'sedan',
      archetype: typeof v.archetype === 'string' ? v.archetype.slice(0, 24) : 'normal',
      speedKmh,
      speedLimitKmh: Number.isFinite(v.speedLimitKmh) ? Math.round(Number(v.speedLimitKmh)) : 60,
      stoppingDistM: Number.isFinite(v.stoppingDistM) ? Math.round(Number(v.stoppingDistM) * 10) / 10 : defaultStopDist,
      inIntersection: Boolean(v.inIntersection),
      distToStopLineM: v.distToStopLineM === null || v.distToStopLineM === undefined
        ? null
        : Math.round(Number(v.distToStopLineM) * 10) / 10,
      trafficLight: v.trafficLight === 'red' || v.trafficLight === 'yellow' || v.trafficLight === 'red_yellow' || v.trafficLight === 'green'
        ? v.trafficLight
        : 'none',
      railwayCrossingClosed: Boolean(v.railwayCrossingClosed),
      distToCrossingM: v.distToCrossingM === null || v.distToCrossingM === undefined
        ? null
        : Math.round(Number(v.distToCrossingM) * 10) / 10,
      mustYieldMainRoad: Boolean(v.mustYieldMainRoad),
      availableTurns: Array.isArray(v.availableTurns)
        ? v.availableTurns.filter((t): t is string => typeof t === 'string' && /^(straight|left|right|turnaround)$/.test(t))
        : [],
      blockedTurns: Array.isArray(v.blockedTurns)
        ? v.blockedTurns.filter((t): t is string => typeof t === 'string' && /^(straight|left|right|turnaround)$/.test(t))
        : [],
      currentPlannedTurn: typeof v.currentPlannedTurn === 'string' ? v.currentPlannedTurn : 'straight',
      hasLeftSameDirLane: Boolean(v.hasLeftSameDirLane),
      leftLaneClear: Boolean(v.leftLaneClear),
      hasRightSameDirLane: Boolean(v.hasRightSameDirLane),
      rightLaneClear: Boolean(v.rightLaneClear),
      downstreamBlocked: Boolean(v.downstreamBlocked),
      leadObstacleType: v.leadObstacleType === 'vehicle' || v.leadObstacleType === 'prop' ? v.leadObstacleType : 'none',
      leadGapM: v.leadGapM === null || v.leadGapM === undefined ? null : Math.round(Number(v.leadGapM) * 10) / 10,
      leadSpeedKmh: v.leadSpeedKmh === null || v.leadSpeedKmh === undefined ? null : Math.round(Number(v.leadSpeedKmh)),
      leadClosingTtcSec: v.leadClosingTtcSec === null || v.leadClosingTtcSec === undefined
        ? null
        : Math.round(Number(v.leadClosingTtcSec) * 10) / 10,
      pedestrianAheadM: v.pedestrianAheadM === null || v.pedestrianAheadM === undefined
        ? null
        : Math.round(Number(v.pedestrianAheadM) * 10) / 10,
      crossTrafficConflict: Boolean(v.crossTrafficConflict),
      oncomingConflict: Boolean(v.oncomingConflict),
      emergencySirenNearby: Boolean(v.emergencySirenNearby),
      stuckSec: Number.isFinite(v.stuckSec) ? Math.round(Number(v.stuckSec) * 10) / 10 : 0,
      headOnConflict: Boolean(v.headOnConflict),
      rearClear: Boolean(v.rearClear),
      frontWallBlocked: Boolean(v.frontWallBlocked),
    });
  }
  return out;
}

// Compact shared scene representation (omits false/null defaults to keep one-batch input fast even for 60+ cars)
function toCompactSceneRecord(v: VehiclePerceptionPayload, idx: number): Record<string, unknown> {
  const rec: Record<string, unknown> = {
    slot: `v${idx}`,
    type: v.type,
    driver: v.archetype,
    spd: v.speedKmh,
    limit: v.speedLimitKmh,
    stopDistM: v.stoppingDistM,
  };
  if (v.inIntersection) rec.inInter = true;
  if (v.distToStopLineM !== null) rec.stopLineM = v.distToStopLineM;
  if (v.trafficLight !== 'none') rec.light = v.trafficLight;
  if (v.railwayCrossingClosed) {
    rec.railClosed = true;
    if (v.distToCrossingM !== null) rec.railM = v.distToCrossingM;
  }
  if (v.mustYieldMainRoad) rec.yieldMain = true;
  if (v.downstreamBlocked) rec.downBlocked = true;
  if (v.availableTurns.length > 0 && v.distToStopLineM !== null && v.distToStopLineM <= 65) {
    rec.turns = v.availableTurns;
    if (v.blockedTurns.length > 0) rec.blockedTurns = v.blockedTurns;
    rec.planTurn = v.currentPlannedTurn;
  }
  if (v.hasLeftSameDirLane) rec.leftClear = v.leftLaneClear;
  if (v.hasRightSameDirLane) rec.rightClear = v.rightLaneClear;
  if (v.leadObstacleType !== 'none' && v.leadGapM !== null) {
    rec.lead = v.leadObstacleType;
    rec.leadGapM = v.leadGapM;
    if (v.leadSpeedKmh !== null) rec.leadSpd = v.leadSpeedKmh;
    if (v.leadClosingTtcSec !== null) rec.ttc = v.leadClosingTtcSec;
  }
  if (v.pedestrianAheadM !== null) rec.pedM = v.pedestrianAheadM;
  if (v.crossTrafficConflict) rec.crossConflict = true;
  if (v.oncomingConflict) rec.oncoming = true;
  if (v.emergencySirenNearby) rec.siren = true;
  if (v.stuckSec >= 1.0) rec.stuckSec = v.stuckSec;
  if (v.headOnConflict) rec.headOn = true;
  if (v.frontWallBlocked) rec.wall = true;
  if (v.frontWallBlocked || v.headOnConflict || v.stuckSec >= 1.5) rec.rearClear = v.rearClear;
  return rec;
}

const app = express();
const port = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '1mb' }));

app.get('/api/traffic/decisions/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    configured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    model: DECISION_MODEL,
  });
});

app.post('/api/traffic/decisions', async (req: Request, res: Response) => {
  const decisionsAi = getDecisionsClient();
  if (!decisionsAi) {
    res.status(500).json({
      error: 'GEMINI_API_KEY не настроен на сервере. Добавьте ключ в Settings > Secrets.',
      code: 'API_KEY_MISSING',
    });
    return;
  }

  const vehicles = sanitizeVehicles(req.body?.vehicles);
  if (vehicles.length === 0) {
    res.status(400).json({ error: 'No valid vehicles supplied in traffic snapshot.' });
    return;
  }

  // One shared world snapshot passed once as `input`; all vehicles evaluated in ONE batched Decisions API call
  const sceneRecords = vehicles.map((v, idx) => toCompactSceneRecord(v, idx));

  const questions: Record<string, DecisionQuestionSpec> = {};
  let questionCount = 0;

  for (let i = 0; i < vehicles.length; i++) {
    const v = vehicles[i];
    const slot = `v${i}`;

    // Keep total questions strictly under the 1,000-question Decisions API batch limit
    if (questionCount + 2 > 990) break;

    questions[`${slot}_maneuver`] = {
      type: 'choice',
      instructions:
        `Vehicle ${slot} in the shared JSON traffic snapshot: pick the safest immediate driving maneuver. ` +
        `CRITICAL rear-end avoidance: if leadGapM is present and (leadGapM <= stopDistM or ttc < 2.2) with leadSpd < spd, choose hard_brake (or stop_hold if already nearly stopped / leadGapM < 12 and leadSpd < 5), OR lane_left/lane_right ONLY if leftClear/rightClear is true and safe. ` +
        `If leadGapM <= stopDistM * 1.6 and leadSpd < spd, choose slow_down. ` +
        `Obey red/red_yellow light near stopLineM (<= stopDistM + 8), railClosed, pedM <= stopDistM + 5, crossConflict, yieldMain, or downBlocked with hard_brake or stop_hold. ` +
        `Choose yield_shoulder if siren=true; reverse_recover ONLY if wall=true or (headOn/stuckSec>=2 with rearClear=true). ` +
        `If path is clear (no lead obstacle, no red/yellow stop, no hazard), choose accelerate (if spd < limit - 5) or cruise.`,
      criteria: MANEUVER_CRITERIA,
    };
    questionCount++;

    questions[`${slot}_speed`] = {
      type: 'score',
      instructions:
        `Vehicle ${slot} in the shared JSON traffic snapshot: rate target speed tier relative to speed limit (${v.speedLimitKmh} km/h). ` +
        `Rate 0% if red/red_yellow stop, railClosed, pedM < 12, crossConflict, or stopped lead car within stopDistM. ` +
        `Rate 25%-50% when closing on a slower lead car or approaching a turn. Rate 80%-100% when open road ahead.`,
      criteria: SPEED_RUBRIC,
    };
    questionCount++;

    const uniqueTurns = Array.from(new Set(v.availableTurns));
    if (questionCount + 1 <= 990 && uniqueTurns.length >= 2 && v.distToStopLineM !== null && v.distToStopLineM <= 65 && !v.inIntersection) {
      const turnCriteria: Record<string, string> = {};
      for (const turn of uniqueTurns) {
        const isBlocked = v.blockedTurns.includes(turn);
        if (turn === 'straight') {
          turnCriteria[turn] = isBlocked
            ? 'Continue straight through intersection (exit currently congested/blocked).'
            : 'Continue straight through intersection (clear exit).';
        } else if (turn === 'right') {
          turnCriteria[turn] = isBlocked
            ? 'Turn right at intersection (exit currently congested/blocked).'
            : 'Turn right at intersection (clear exit).';
        } else if (turn === 'left') {
          turnCriteria[turn] = isBlocked
            ? 'Turn left at intersection (exit currently congested/blocked).'
            : 'Turn left at intersection (clear exit).';
        } else if (turn === 'turnaround') {
          turnCriteria[turn] = 'Perform a U-turn / turnaround when other exits are unavailable or blocked.';
        }
      }
      if (Object.keys(turnCriteria).length >= 2) {
        questions[`${slot}_turn`] = {
          type: 'choice',
          instructions:
            `Vehicle ${slot} is approaching an intersection (${v.distToStopLineM}m away, planTurn=${v.currentPlannedTurn}). Choose the best turn avoiding blockedTurns.`,
          criteria: turnCriteria,
        };
        questionCount++;
      }
    }

    const hasHornSituation =
      (v.leadClosingTtcSec !== null && v.leadClosingTtcSec < 1.8) ||
      v.headOnConflict ||
      v.crossTrafficConflict ||
      (v.pedestrianAheadM !== null && v.pedestrianAheadM < 7) ||
      v.stuckSec >= 2.0;

    if (questionCount + 1 <= 990 && hasHornSituation) {
      questions[`${slot}_horn`] = {
        type: 'noul',
        instructions: `Should vehicle ${slot} sound its horn right now to warn another road user of an imminent collision threat, cut-off, or obstruction?`,
        criteria: {
          true_description: 'Imminent collision risk, head-on conflict, sudden cut-off, or blocked path requiring an audible warning.',
          false_description: 'Routine stop at a red light, normal car-following, or waiting safely for a pedestrian.',
        },
      };
      questionCount++;
    }
  }

  const startedAt = Date.now();
  try {
    const result = await decisionsAi.decisions.create({
      model: DECISION_MODEL,
      input: [
        {
          type: 'text',
          text:
            'Real-time 2D top-down urban traffic snapshot. All distances are in meters (stopDistM = full stopping distance including reaction buffer), speeds in km/h, TTC in seconds. Omitted booleans are false, omitted nullable fields are absent/clear.\n' +
            JSON.stringify({ vehicles: sceneRecords }),
        },
      ],
      questions: questions as any,
    });

    const latencyMs = Date.now() - startedAt;

    if (!result.answers) {
      const feedback = (result as any).prompt_feedback;
      res.status(400).json({
        error: feedback
          ? `Gemini Decisions API returned no answers (${JSON.stringify(feedback)}).`
          : 'Gemini Decisions API returned no answers for traffic snapshot.',
        code: 'NO_ANSWERS',
      });
      return;
    }

    const decisions = vehicles.map((v, i) => {
      const slot = `v${i}`;
      const maneuverAns = result.answers?.[`${slot}_maneuver`];
      const speedAns = result.answers?.[`${slot}_speed`];
      const turnAns = result.answers?.[`${slot}_turn`];
      const hornAns = result.answers?.[`${slot}_horn`];

      const maneuver = maneuverAns?.type === 'choice' ? maneuverAns.choice : 'cruise';
      const maneuverConfidence = maneuverAns?.type === 'choice' ? maneuverAns.confidence : 0;

      const speedScore = speedAns?.type === 'score' ? speedAns.score : 2;
      const speedRatio = Math.max(0, Math.min(1, speedScore / (SPEED_RUBRIC.length - 1)));
      const speedConfidence = speedAns?.type === 'score' ? speedAns.confidence : 0;

      const turnChoice = turnAns?.type === 'choice' ? turnAns.choice : null;
      const turnConfidence = turnAns?.type === 'choice' ? turnAns.confidence : 0;

      const honkProb = hornAns?.type === 'noul' ? hornAns.noul : 0;
      const shouldHonk = hornAns?.type === 'noul' ? hornAns.noul >= 0.62 : false;

      return {
        vehId: v.vehId,
        maneuver,
        maneuverConfidence,
        speedScore,
        speedRatio,
        speedConfidence,
        turnChoice,
        turnConfidence,
        shouldHonk,
        honkProb,
      };
    });

    res.json({
      model: DECISION_MODEL,
      latencyMs,
      questionCount,
      vehicleCount: vehicles.length,
      decisions,
    });
  } catch (err) {
    const { status, message } = extractApiError(err);
    console.error('[Gemini Decisions Traffic API Error]', status, message);
    res.status(status).json({
      error: message,
      status,
    });
  }
});

// --- OpenStreetMap Experimental Map Proxy Routes (No API Key Required) ---
const OSM_USER_AGENT = 'FlatbodyGame/1.0 (experimental open maps generator)';
const OVERPASS_MIRRORS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

interface SimpleCacheEntry<T> {
  expiresAt: number;
  data: T;
}

interface OsmRawNode {
  type: 'node';
  id: number;
  lat?: number;
  lon?: number;
  tags?: Record<string, string>;
}

interface OsmRawWay {
  type: 'way';
  id: number;
  nodes?: number[];
  tags?: Record<string, string>;
}

interface OsmRawRelation {
  type: 'relation';
  id: number;
  tags?: Record<string, string>;
  members?: Array<{ type: string; ref: number; role: string }>;
}

type OsmRawElement = OsmRawNode | OsmRawWay | OsmRawRelation;

const osmSearchCache = new Map<string, SimpleCacheEntry<unknown>>();
const osmDataCache = new Map<string, SimpleCacheEntry<unknown>>();

function setBoundedCache<T>(map: Map<string, SimpleCacheEntry<T>>, key: string, data: T, ttlMs: number, maxSize: number) {
  if (map.size >= maxSize) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) map.delete(oldestKey);
  }
  map.set(key, { expiresAt: Date.now() + ttlMs, data });
}

app.get('/api/osm/search', async (req: Request, res: Response) => {
  const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (rawQuery.length < 2 || rawQuery.length > 120) {
    res.status(400).json({ error: 'Запрос должен быть от 2 до 120 символов.' });
    return;
  }

  const cacheKey = rawQuery.toLowerCase();
  const cached = osmSearchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    res.json({ results: cached.data, cached: true });
    return;
  }

  try {
    const url = new URL('https://nominatim.openstreetmap.org/search');
    url.searchParams.set('format', 'jsonv2');
    url.searchParams.set('q', rawQuery);
    url.searchParams.set('limit', '6');
    url.searchParams.set('accept-language', 'ru,en');

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    const upstream = await fetch(url.toString(), {
      headers: {
        'User-Agent': OSM_USER_AGENT,
        Accept: 'application/json',
      },
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));

    if (!upstream.ok) {
      res.status(upstream.status).json({ error: `Ошибка поиска OpenStreetMap (HTTP ${upstream.status}).` });
      return;
    }

    const raw = (await upstream.json()) as any[];
    const results = (Array.isArray(raw) ? raw : []).slice(0, 6).map((item) => ({
      lat: Number(item.lat),
      lon: Number(item.lon),
      displayName: String(item.display_name || ''),
      name: String(item.name || item.display_name || '').split(',')[0].trim(),
      type: String(item.type || ''),
    })).filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lon));

    setBoundedCache(osmSearchCache, cacheKey, results, 10 * 60 * 1000, 100);
    res.json({ results });
  } catch (err: any) {
    console.error('[OSM Search Proxy Error]', err?.message || err);
    res.status(502).json({ error: 'Не удалось выполнить поиск по открытым картам.' });
  }
});

async function queryOverpassMirror(
  mirror: string,
  query: string,
  timeoutMs: number
): Promise<{ elements: unknown[] } | { retryable: boolean; error: string }> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const upstream = await fetch(mirror, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
        'User-Agent': OSM_USER_AGENT,
        Accept: 'application/json',
      },
      body: `data=${encodeURIComponent(query)}`,
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));

    const text = await upstream.text();
    if (!upstream.ok) {
      const retryable = upstream.status === 429 || upstream.status === 502 || upstream.status === 503 || upstream.status === 504;
      return { retryable, error: `Сервер Overpass вернул HTTP ${upstream.status}.` };
    }

    if (!text.trimStart().startsWith('{')) {
      return { retryable: true, error: 'Сервер Overpass временно перегружен и вернул не-JSON ответ.' };
    }

    const json = JSON.parse(text) as { elements?: unknown[] };
    if (!json || !Array.isArray(json.elements)) {
      return { retryable: true, error: 'Сервер Overpass вернул пустой или повреждённый ответ.' };
    }
    return { elements: json.elements };
  } catch (err: any) {
    const isAbort = err?.name === 'AbortError';
    return { retryable: true, error: isAbort ? 'Таймаут ответа Overpass API.' : String(err?.message || err) };
  }
}

function stitchOuterWays(wayRefs: number[], wayMap: Map<number, number[]>): number[][] {
  const segs: number[][] = [];
  for (const wid of wayRefs) {
    const nodes = wayMap.get(wid);
    if (nodes && nodes.length >= 2) segs.push([...nodes]);
  }
  const rings: number[][] = [];
  while (segs.length > 0) {
    const cur = segs.shift()!;
    let extended = true;
    while (extended && cur[0] !== cur[cur.length - 1]) {
      extended = false;
      const tail = cur[cur.length - 1];
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (s[0] === tail) {
          cur.push(...s.slice(1));
          segs.splice(i, 1);
          extended = true;
          break;
        }
        if (s[s.length - 1] === tail) {
          cur.push(...[...s].reverse().slice(1));
          segs.splice(i, 1);
          extended = true;
          break;
        }
      }
    }
    if (cur.length >= 4) rings.push(cur);
  }
  return rings;
}

function convertOsm06ToOverpass(rawElements: OsmRawElement[]): unknown[] {
  const nodeCoords = new Map<number, { lat: number; lon: number }>();
  const wayNodesMap = new Map<number, number[]>();
  for (const el of rawElements) {
    if (el.type === 'node' && typeof el.lat === 'number' && typeof el.lon === 'number') {
      nodeCoords.set(el.id, { lat: el.lat, lon: el.lon });
    } else if (el.type === 'way' && Array.isArray(el.nodes) && el.nodes.length >= 2) {
      wayNodesMap.set(el.id, el.nodes);
    }
  }

  const out: unknown[] = [];
  for (const el of rawElements) {
    const tags = el.tags;
    if (!tags) continue;

    if (el.type === 'way') {
      const isInterestingWay =
        Boolean(tags.highway) ||
        Boolean(tags.building) ||
        Boolean(tags.railway) ||
        Boolean(tags.power) ||
        Boolean(tags.man_made) ||
        tags.leisure === 'park' ||
        tags.leisure === 'garden' ||
        tags.leisure === 'playground' ||
        tags.landuse === 'grass' ||
        tags.landuse === 'forest' ||
        tags.landuse === 'meadow' ||
        tags.landuse === 'recreation_ground' ||
        tags.landuse === 'park' ||
        tags.landuse === 'cemetery' ||
        tags.landuse === 'orchard' ||
        tags.landuse === 'village_green' ||
        tags.landuse === 'allotments' ||
        tags.natural === 'wood' ||
        tags.natural === 'scrub' ||
        tags.natural === 'grassland' ||
        tags.natural === 'heath' ||
        tags.natural === 'tree_row' ||
        tags.amenity === 'parking';
      if (!isInterestingWay || !Array.isArray(el.nodes) || el.nodes.length < 2) continue;

      const geometry: Array<{ lat: number; lon: number }> = [];
      for (const nid of el.nodes) {
        const pt = nodeCoords.get(nid);
        if (pt) geometry.push(pt);
      }
      if (geometry.length < 2) continue;

      out.push({
        type: 'way',
        id: el.id,
        tags,
        nodes: el.nodes,
        geometry,
      });
    } else if (el.type === 'relation' && tags.building && tags.type === 'multipolygon' && Array.isArray(el.members)) {
      const outerWayIds = el.members
        .filter((m) => m.type === 'way' && (m.role === 'outer' || m.role === ''))
        .map((m) => m.ref);
      const rings = stitchOuterWays(outerWayIds, wayNodesMap);
      rings.forEach((ring, ri) => {
        const geometry: Array<{ lat: number; lon: number }> = [];
        for (const nid of ring) {
          const pt = nodeCoords.get(nid);
          if (pt) geometry.push(pt);
        }
        if (geometry.length < 3) return;
        out.push({
          type: 'way',
          id: el.id * 10 + ri,
          tags,
          nodes: ring,
          geometry,
        });
      });
    } else if (el.type === 'node' && typeof el.lat === 'number' && typeof el.lon === 'number') {
      const isInterestingNode =
        tags.natural === 'tree' ||
        tags.emergency === 'fire_hydrant' ||
        tags.barrier === 'bollard' ||
        Boolean(tags.highway) ||
        Boolean(tags.amenity) ||
        Boolean(tags.shop) ||
        Boolean(tags.power) ||
        Boolean(tags.man_made) ||
        Boolean(tags.pipeline);
      if (!isInterestingNode) continue;

      out.push({
        type: 'node',
        id: el.id,
        lat: el.lat,
        lon: el.lon,
        tags,
      });
    }
  }

  return out;
}

async function queryOsm06Map(
  west: string,
  south: string,
  east: string,
  north: string,
  timeoutMs: number
): Promise<{ elements: unknown[] } | { error: string }> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const url = `https://api.openstreetmap.org/api/0.6/map.json?bbox=${west},${south},${east},${north}`;
    const upstream = await fetch(url, {
      headers: {
        'User-Agent': OSM_USER_AGENT,
        Accept: 'application/json',
      },
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));

    const text = await upstream.text();
    if (!upstream.ok) {
      if (upstream.status === 400) {
        return { error: 'Выбранная область слишком плотная для резервного API OSM. Попробуйте уменьшить радиус.' };
      }
      return { error: `Резервный API OpenStreetMap вернул HTTP ${upstream.status}.` };
    }
    if (!text.trimStart().startsWith('{')) {
      return { error: 'Резервный API OpenStreetMap вернул не-JSON ответ.' };
    }

    const json = JSON.parse(text) as { elements?: OsmRawElement[] };
    if (!json || !Array.isArray(json.elements)) {
      return { error: 'Резервный API OpenStreetMap вернул пустой ответ.' };
    }
    return { elements: convertOsm06ToOverpass(json.elements) };
  } catch (err: any) {
    const isAbort = err?.name === 'AbortError';
    return { error: isAbort ? 'Таймаут резервного API OpenStreetMap.' : String(err?.message || err) };
  }
}

async function fetchOsmElementsWithFallback(
  fullQuery: string,
  west: string,
  south: string,
  east: string,
  north: string
): Promise<{ elements: OverpassCompatElement[] } | { error: string }> {
  let lastError = 'Серверы OpenStreetMap временно перегружены.';
  for (const mirror of OVERPASS_MIRRORS) {
    const result = await queryOverpassMirror(mirror, fullQuery, 15000);
    if ('elements' in result) {
      return { elements: result.elements as OverpassCompatElement[] };
    }
    lastError = result.error;
  }

  // Fallback: official OpenStreetMap 0.6 map API (works reliably when Overpass mirrors are overloaded)
  const osm06 = await queryOsm06Map(west, south, east, north, 15000);
  if ('elements' in osm06) {
    return { elements: osm06.elements as OverpassCompatElement[] };
  }
  return { error: osm06.error || lastError };
}

app.get('/api/osm/map', async (req: Request, res: Response) => {
  let lat = Number(req.query.lat);
  let lon = Number(req.query.lon);
  let radiusM = Math.max(250, Math.min(2500, Math.round(Number(req.query.radius) || 600)));

  // Explicit bbox="south,west,north,east" used by chunked sector loader for arbitrarily large worlds
  let explicitBbox: { south: number; west: number; north: number; east: number } | null = null;
  if (typeof req.query.bbox === 'string' && req.query.bbox.length > 0) {
    const parts = req.query.bbox.split(',').map(Number);
    if (
      parts.length !== 4 ||
      !parts.every((n) => Number.isFinite(n)) ||
      parts[0] >= parts[2] ||
      parts[1] >= parts[3] ||
      Math.abs(parts[0]) > 85 ||
      Math.abs(parts[2]) > 85 ||
      Math.abs(parts[1]) > 180 ||
      Math.abs(parts[3]) > 180
    ) {
      res.status(400).json({ error: 'Некорректные границы сектора bbox.' });
      return;
    }
    explicitBbox = { south: parts[0], west: parts[1], north: parts[2], east: parts[3] };
    if (!Number.isFinite(lat)) lat = (explicitBbox.south + explicitBbox.north) / 2;
    if (!Number.isFinite(lon)) lon = (explicitBbox.west + explicitBbox.east) / 2;
  }

  // Optional free-form area: "lat,lon;lat,lon;..." (3..60 vertices). The client cuts the data to the outline itself,
  // and handles chunked fetching if the area is huge.
  let polyBox: { south: number; north: number; west: number; east: number; sig: string } | null = null;
  if (!explicitBbox && typeof req.query.poly === 'string' && req.query.poly.length > 0) {
    const verts = req.query.poly.split(';').slice(0, 61).map((p) => p.split(',').map(Number));
    const valid =
      verts.length >= 3 &&
      verts.length <= 60 &&
      verts.every((c) => c.length === 2 && Number.isFinite(c[0]) && Number.isFinite(c[1]) && Math.abs(c[0]) <= 85 && Math.abs(c[1]) <= 180);
    if (!valid) {
      res.status(400).json({ error: 'Некорректный контур области: нужно от 3 до 60 точек.' });
      return;
    }
    const south = Math.min(...verts.map((c) => c[0]));
    const north = Math.max(...verts.map((c) => c[0]));
    const west = Math.min(...verts.map((c) => c[1]));
    const east = Math.max(...verts.map((c) => c[1]));
    const midLat = (south + north) / 2;
    const heightM = (north - south) * 111320;
    const widthM = (east - west) * 111320 * Math.max(0.15, Math.cos((midLat * Math.PI) / 180));
    let h = 2166136261;
    for (const ch of req.query.poly) {
      h ^= ch.charCodeAt(0);
      h = Math.imul(h, 16777619);
    }
    polyBox = { south, north, west, east, sig: (h >>> 0).toString(36) + verts.length };
    radiusM = Math.ceil(Math.max(widthM, heightM) / 2);
  }
  const rawSource = typeof req.query.source === 'string' ? req.query.source.toLowerCase() : 'hybrid';
  const sourceMode: OvertureMapSourceMode =
    rawSource === 'overture' || rawSource === 'osm' ? rawSource : 'hybrid';

  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -85 || lat > 85 || lon < -180 || lon > 180) {
    res.status(400).json({ error: 'Некорректные координаты точки спавна.' });
    return;
  }

  if (polyBox) {
    lat = (polyBox.south + polyBox.north) / 2;
    lon = (polyBox.west + polyBox.east) / 2;
  }
  const cacheKey = explicitBbox
    ? `${sourceMode}_bbox_${explicitBbox.south.toFixed(5)}_${explicitBbox.west.toFixed(5)}_${explicitBbox.north.toFixed(5)}_${explicitBbox.east.toFixed(5)}`
    : `${sourceMode}_${lat.toFixed(4)}_${lon.toFixed(4)}_${radiusM}${polyBox ? `_p${polyBox.sig}` : ''}`;
  const cached = osmDataCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    res.json(cached.data);
    return;
  }

  const dLat = radiusM / 111320;
  const cosLat = Math.max(0.15, Math.cos((lat * Math.PI) / 180));
  const dLon = radiusM / (111320 * cosLat);
  const southNum = explicitBbox ? explicitBbox.south : polyBox ? polyBox.south : lat - dLat;
  const northNum = explicitBbox ? explicitBbox.north : polyBox ? polyBox.north : lat + dLat;
  const westNum = explicitBbox ? explicitBbox.west : polyBox ? polyBox.west : lon - dLon;
  const eastNum = explicitBbox ? explicitBbox.east : polyBox ? polyBox.east : lon + dLon;
  const south = southNum.toFixed(6);
  const north = northNum.toFixed(6);
  const west = westNum.toFixed(6);
  const east = eastNum.toFixed(6);
  const bbox = `${south},${west},${north},${east}`;

  const fullQuery = `[out:json][timeout:30];
(
  way["highway"](${bbox});
  way["building"](${bbox});
  way["building:part"](${bbox});
  way["railway"](${bbox});
  way["leisure"~"^(park|garden|playground|pitch|stadium|sports_centre)$"](${bbox});
  way["landuse"~"^(grass|forest|meadow|recreation_ground|park|cemetery|orchard|village_green|allotments|industrial|commercial|retail|residential|construction|basin|reservoir)$"](${bbox});
  way["natural"~"^(wood|scrub|grassland|heath|tree_row|water|sand|beach)$"](${bbox});
  way["waterway"~"^(river|riverbank|canal|stream)$"](${bbox});
  way["barrier"~"^(guard_rail|wall|retaining_wall|fence)$"](${bbox});
  way["power"~"^(line|minor_line|substation|transformer|plant|generator)$"](${bbox});
  way["man_made"~"^(pipeline|water_works|pumping_station|storage_tank|reservoir_covered|water_tower|wastewater_plant)$"](${bbox});
  relation["building"]["type"="multipolygon"](${bbox});
  relation["natural"="water"]["type"="multipolygon"](${bbox});
  relation["power"~"^(substation|plant|generator)$"]["type"="multipolygon"](${bbox});
  relation["man_made"~"^(water_works|pumping_station|reservoir_covered|wastewater_plant)$"]["type"="multipolygon"](${bbox});
  relation["amenity"~"^(parking|fountain)$"]["type"="multipolygon"](${bbox});
  relation["leisure"~"^(park|garden|playground|pitch|stadium|sports_centre)$"]["type"="multipolygon"](${bbox});
  relation["landuse"~"^(grass|forest|meadow|recreation_ground|park|cemetery|orchard|village_green|allotments|industrial|commercial|retail|residential|construction|basin|reservoir)$"]["type"="multipolygon"](${bbox});
  relation["highway"="pedestrian"]["area"="yes"]["type"="multipolygon"](${bbox});
  way["amenity"~"^(parking|fountain)$"](${bbox});
  node["amenity"="parking"](${bbox});
  node["natural"="tree"](${bbox});
  node["highway"~"^(street_lamp|traffic_signals|bus_stop|crossing)$"](${bbox});
  node["railway"="level_crossing"](${bbox});
  node["power"~"^(tower|pole|portal|transformer|substation|generator)$"](${bbox});
  node["man_made"~"^(manhole|water_tower|water_tap|water_well|pumping_station|water_works)$"](${bbox});
  node["pipeline"~"^(valve|substation)$"](${bbox});
  node["amenity"~"^(bench|waste_basket|post_box|fountain|hospital|pharmacy|cafe|fast_food|restaurant|fuel|school|kindergarten|police|fire_station|water_point|drinking_water)$"](${bbox});
  node["emergency"="fire_hydrant"](${bbox});
  node["entrance"](${bbox});
  node["barrier"="bollard"](${bbox});
  node["shop"~"^(supermarket|convenience|bakery|car_repair|electronics|sports|mobile_phone|computer|outdoor|bicycle|car|motorcycle|tyres|car_parts|clothes|shoes|hairdresser|beauty|florist|hardware|doityourself|butcher|greengrocer|kiosk|books|furniture|variety_store|chemist|mall|department_store)$"](${bbox});
  node["amenity"~"^(bar|pub|bank|post_office|place_of_worship|theatre|arts_centre|community_centre|car_wash|car_repair|dentist|doctors|marketplace|library|cinema|townhall)$"](${bbox});
);
out geom;`;

  if (sourceMode === 'overture') {
    try {
      const bundle = await fetchOvertureBundle({
        south: southNum,
        west: westNum,
        north: northNum,
        east: eastNum,
        includeTransport: true,
        includeBuildings: true,
        includeBase: true,
        includePlaces: true,
        timeoutMs: 12000,
      });
      const elements = buildStandaloneOvertureElements(bundle);
      if (elements.length > 0) {
        const payload = {
          elements,
          meta: {
            source: 'overture' as const,
            release: bundle.release,
            overtureBuildingsAdded: bundle.buildings.length,
            osmEnriched: 0,
            overturePlacesAdded: bundle.places.length,
          },
        };
        setBoundedCache(osmDataCache, cacheKey, payload, 15 * 60 * 1000, 64);
        res.json(payload);
        return;
      }
      res.status(502).json({ error: 'Overture Maps не вернул данных для этой области. Попробуйте режим OSM + Overture.' });
      return;
    } catch (err: any) {
      console.error('[Overture Map Proxy Error]', err?.message || err);
      res.status(502).json({ error: 'Не удалось загрузить тайлы Overture Maps. Попробуйте режим OSM + Overture.' });
      return;
    }
  }

  if (sourceMode === 'osm') {
    const osmRes = await fetchOsmElementsWithFallback(fullQuery, west, south, east, north);
    if ('elements' in osmRes) {
      const payload = {
        elements: osmRes.elements,
        meta: {
          source: 'osm' as const,
          overtureBuildingsAdded: 0,
          osmEnriched: 0,
          overturePlacesAdded: 0,
        },
      };
      setBoundedCache(osmDataCache, cacheKey, payload, 15 * 60 * 1000, 64);
      res.json(payload);
      return;
    }
    console.error('[OSM Map Proxy Error]', osmRes.error);
    res.status(502).json({ error: `${osmRes.error} Попробуйте повторить через пару секунд или уменьшить радиус.` });
    return;
  }

  // Hybrid mode: fetch OSM + Overture Maps (buildings, heights, ML houses, colors, Meta/Microsoft places) in parallel
  const [osmRes, overtureBundle] = await Promise.all([
    fetchOsmElementsWithFallback(fullQuery, west, south, east, north),
    fetchOvertureBundle({
      south: southNum,
      west: westNum,
      north: northNum,
      east: eastNum,
      includeTransport: false,
      includeBuildings: true,
      includeBase: true,
      includePlaces: true,
      timeoutMs: 12000,
    }).catch((err) => {
      console.warn('[Overture Enrichment Warning]', err?.message || err);
      return null;
    }),
  ]);

  if ('elements' in osmRes) {
    if (overtureBundle) {
      const merged = enrichOsmElementsWithOverture(osmRes.elements, overtureBundle);
      const payload = {
        elements: merged.elements,
        meta: {
          source: 'hybrid' as const,
          release: overtureBundle.release,
          overtureBuildingsAdded: merged.overtureBuildingsAdded,
          osmEnriched: merged.osmEnriched,
          overturePlacesAdded: merged.overturePlacesAdded,
        },
      };
      setBoundedCache(osmDataCache, cacheKey, payload, 15 * 60 * 1000, 64);
      res.json(payload);
      return;
    }

    const payload = {
      elements: osmRes.elements,
      meta: {
        source: 'osm' as const,
        overtureBuildingsAdded: 0,
        osmEnriched: 0,
        overturePlacesAdded: 0,
      },
    };
    setBoundedCache(osmDataCache, cacheKey, payload, 15 * 60 * 1000, 64);
    res.json(payload);
    return;
  }

  // Automatic fallback to standalone Overture Maps if Overpass and OSM 0.6 both failed
  try {
    const fallbackBundle = await fetchOvertureBundle({
      south: southNum,
      west: westNum,
      north: northNum,
      east: eastNum,
      includeTransport: true,
      includeBuildings: true,
      includeBase: true,
      includePlaces: true,
      timeoutMs: 10000,
    });
    const standalone = buildStandaloneOvertureElements(fallbackBundle);
    if (standalone.length > 0) {
      const payload = {
        elements: standalone,
        meta: {
          source: 'overture' as const,
          release: fallbackBundle.release,
          overtureBuildingsAdded: fallbackBundle.buildings.length,
          osmEnriched: 0,
          overturePlacesAdded: fallbackBundle.places.length,
          fallbackFromOsm: true,
        },
      };
      setBoundedCache(osmDataCache, cacheKey, payload, 15 * 60 * 1000, 64);
      res.json(payload);
      return;
    }
  } catch (err: any) {
    console.warn('[Overture Fallback Warning]', err?.message || err);
  }

  console.error('[OSM+Overture Map Proxy Error]', osmRes.error);
  res.status(502).json({ error: `${osmRes.error} Попробуйте повторить через пару секунд или уменьшить радиус.` });
});

const isProd =
  process.env.NODE_ENV === 'production' ||
  (process.env.NODE_ENV !== 'development' && fs.existsSync(path.join(distDir, 'index.html')));

if (isProd) {
  app.use(
    express.static(distDir, {
      etag: true,
      lastModified: true,
      setHeaders(res, filePath) {
        if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        } else if (filePath.endsWith(`${path.sep}map.json`) || filePath.includes(`${path.sep}map${path.sep}`)) {
          res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
        }
      },
    })
  );

  app.use((req: Request, res: Response, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return next();
    }
    if (req.path.startsWith('/api/')) {
      return next();
    }
    res.sendFile(path.join(distDir, 'index.html'));
  });
} else {
  const { createServer: createViteServer } = await import('vite');
  const vite = await createViteServer({
    server: { middlewareMode: true },
    appType: 'spa',
  });
  app.use(vite.middlewares);
}

app.listen(port, '0.0.0.0', () => {
  console.log(`Server listening on http://0.0.0.0:${port} (${isProd ? 'production' : 'development'})`);
});
