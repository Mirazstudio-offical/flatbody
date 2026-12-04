import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';

import type {
  Building,
  GameWorld,
  Pedestrian,
  StreetProp,
  Vehicle,
  WeatherType,
} from '../src/types';
import { normalizeWorld, sanitizeWorldVehicles } from '../src/loadMap';
import { SpatialGrid } from '../src/spatialGrid';
import { updateAITraffic, updatePedestrians, updateTrafficLights } from '../src/aiTraffic';
import { updateVehiclePhysics } from '../src/physics';
import { TrainSystem } from '../src/trainSystem';
import { RailwaySignalingSystem } from '../src/railwaySignalingSystem';
import { performanceConfig } from '../src/performanceConfig';
import {
  advanceCalendar,
  createInitialCalendarState,
  getInitialSurfaceHydrologyForCalendar,
} from '../src/calendarSystem';
import {
  ensureWorldSurfaceHydrology,
  updateSurfaceHydrologyAndSnow,
} from '../src/weatherTransition';
import { setDedicatedRemotePlayers } from './shims/onlineSystem';
import { PEER_SILENCE_MS, NICK_TAKEOVER_MS, isStaleSync } from '../src/netRules';
import { collectParkedStates, markPlayerTouched } from '../src/netVehicles';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type AntiCheatLevel = 'none' | 'moderate' | 'strict';

interface ServerSettings {
  trafficEnabled: boolean;
  vehicleCount: number;
  pedestrianCount: number;
  passwordRequired: boolean;
  savePlayerData: boolean;
  antiCheat: AntiCheatLevel;
}

interface StoredAccount {
  displayName: string;
  salt: string;
  hash: string;
  registeredAt: number;
  lastLoginAt: number;
}

interface BanRecord {
  nickname: string;
  normNick: string;
  reason: string;
  bannedAt: number;
  bannedBy: string;
}

interface MuteRecord {
  nickname: string;
  normNick: string;
  reason: string;
  mutedAt: number;
}

interface ConnectedPeer {
  peerId: string;
  ws: WebSocket;
  isAlive: boolean;
  authenticated: boolean;
  name: string;
  normNick: string;
  authAttempts: number;
  joinedAt: number;
  lastPingMs?: number;
  playerState: any | null;
  antiCheat: { lastX: number; lastY: number; lastTime: number; violations: number } | null;
  knownTrafficVehs: Set<string>;
  knownTrafficPeds: Set<string>;
  relayLastSentAt: Map<string, number>;
  /** Last time any packet arrived: a silent client is dropped, its nickname can be reused. */
  lastHeardAt: number;
  drivingVehicleId: string | null;
}

function parseCliArgs(argv: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const eq = a.indexOf('=');
    if (eq !== -1) {
      out[a.slice(2, eq)] = a.slice(eq + 1);
    } else {
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) {
        out[a.slice(2)] = next;
        i++;
      } else {
        out[a.slice(2)] = 'true';
      }
    }
  }
  return out;
}

const args = parseCliArgs(process.argv.slice(2));

const PORT = Math.max(1, Math.min(65535, Number(args.port ?? process.env.PORT ?? 3001)));
const BIND_HOST = String(args.host ?? process.env.HOST ?? '0.0.0.0');
const RAW_ROOM = String(args.room ?? process.env.ROOM_CODE ?? 'dedicated');
const ROOM_CODE =
  RAW_ROOM.trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/gi, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 24) || 'dedicated';
const HOST_PEER_ID = `m2d_${ROOM_CODE}_host`;
const SERVER_NAME = String(args.name ?? process.env.SERVER_NAME ?? `Сервер ${ROOM_CODE}`).trim().slice(0, 80);
const MAX_PLAYERS = Math.max(1, Math.min(64, Number(args.maxPlayers ?? process.env.MAX_PLAYERS ?? 16)));
const GAME_MODE: 'career' | 'freeroam' =
  String(args.mode ?? process.env.GAME_MODE ?? 'freeroam').toLowerCase() === 'career' ? 'career' : 'freeroam';

const parseBool = (val: unknown, fallback: boolean): boolean => {
  if (val === undefined || val === null || val === '') return fallback;
  const s = String(val).trim().toLowerCase();
  if (s === '1' || s === 'true' || s === 'yes' || s === 'on') return true;
  if (s === '0' || s === 'false' || s === 'no' || s === 'off') return false;
  return fallback;
};

const serverSettings: ServerSettings = {
  trafficEnabled: parseBool(args.traffic ?? process.env.TRAFFIC_ENABLED, true),
  vehicleCount: Math.max(0, Math.min(120, Number(args.vehicles ?? process.env.VEHICLE_COUNT ?? 15))),
  pedestrianCount: Math.max(0, Math.min(120, Number(args.peds ?? process.env.PEDESTRIAN_COUNT ?? 10))),
  passwordRequired: parseBool(args.password ?? process.env.PASSWORD_REQUIRED, false),
  savePlayerData: parseBool(args.saves ?? process.env.SAVE_PLAYER_DATA, true),
  antiCheat:
    args.antiCheat === 'none' || args.antiCheat === 'strict'
      ? args.antiCheat
      : process.env.ANTI_CHEAT === 'none' || process.env.ANTI_CHEAT === 'strict'
      ? (process.env.ANTI_CHEAT as AntiCheatLevel)
      : 'moderate',
};

const TICK_HZ = Math.max(10, Math.min(60, Number(args.tickHz ?? process.env.TICK_HZ ?? 20)));
const SYNC_HZ = Math.max(4, Math.min(20, Number(args.syncHz ?? process.env.SYNC_HZ ?? 8)));
const DATA_DIR = path.resolve(String(args.dataDir ?? process.env.DATA_DIR ?? path.join(__dirname, 'server-data')));
const ADMIN_TOKEN = String(process.env.ADMIN_TOKEN ?? '').trim();

performanceConfig.nearbyVehiclesTarget = serverSettings.vehicleCount;
performanceConfig.maxVehicles = Math.max(12, serverSettings.vehicleCount * 2);
performanceConfig.maxActivePedestrians = serverSettings.pedestrianCount;

function resolveMapPath(): string {
  const candidates = [
    args.map || process.env.MAP_PATH,
    path.join(__dirname, 'map.json'),
    path.join(process.cwd(), 'map.json'),
    path.join(process.cwd(), 'public', 'map.json'),
    path.resolve(__dirname, '..', 'public', 'map.json'),
  ].filter(Boolean) as string[];

  for (const p of candidates) {
    const resolved = path.resolve(p);
    if (fs.existsSync(resolved)) return resolved;
  }
  throw new Error(`map.json not found. Checked: ${candidates.join(', ')}`);
}

function ensureDir(dir: string) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function toSafeRecord<T>(obj: unknown): Record<string, T> {
  const dict: Record<string, T> = Object.create(null);
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return dict;
  for (const [k, v] of Object.entries(obj as Record<string, T>)) {
    if (!FORBIDDEN_KEYS.has(k)) dict[k] = v;
  }
  return dict;
}

function readJsonFile<T>(filePath: string): Record<string, T> {
  try {
    if (!fs.existsSync(filePath)) return Object.create(null);
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw.trim()) return Object.create(null);
    return toSafeRecord<T>(JSON.parse(raw));
  } catch (err) {
    console.warn(`[Storage] Failed to read ${filePath}:`, err);
    return Object.create(null);
  }
}

const accountsPath = path.join(DATA_DIR, `${ROOM_CODE}_accounts.json`);
const bansPath = path.join(DATA_DIR, `${ROOM_CODE}_bans.json`);
const mutesPath = path.join(DATA_DIR, `${ROOM_CODE}_mutes.json`);
const savesPath = path.join(DATA_DIR, `${ROOM_CODE}_player_saves.json`);

ensureDir(DATA_DIR);
const accountsDb = readJsonFile<StoredAccount>(accountsPath);
const bansDb = readJsonFile<BanRecord>(bansPath);
const mutesDb = readJsonFile<MuteRecord>(mutesPath);
const playerSavesDb = readJsonFile<any>(savesPath);

let dirtyFlags = { accounts: false, bans: false, mutes: false, saves: false };
let flushTimer: NodeJS.Timeout | null = null;

function schedulePersist(kind: keyof typeof dirtyFlags) {
  dirtyFlags[kind] = true;
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flushPersistenceSync();
  }, 500);
}

function flushPersistenceSync() {
  ensureDir(DATA_DIR);
  if (dirtyFlags.accounts) {
    dirtyFlags.accounts = false;
    fs.writeFileSync(accountsPath, JSON.stringify(accountsDb, null, 2), 'utf8');
  }
  if (dirtyFlags.bans) {
    dirtyFlags.bans = false;
    fs.writeFileSync(bansPath, JSON.stringify(bansDb, null, 2), 'utf8');
  }
  if (dirtyFlags.mutes) {
    dirtyFlags.mutes = false;
    fs.writeFileSync(mutesPath, JSON.stringify(mutesDb, null, 2), 'utf8');
  }
  if (dirtyFlags.saves) {
    dirtyFlags.saves = false;
    fs.writeFileSync(savesPath, JSON.stringify(playerSavesDb, null, 2), 'utf8');
  }
}

function normalizeNick(name: string): string {
  const norm = name.trim().toLowerCase().replace(/\s+/g, ' ');
  return FORBIDDEN_KEYS.has(norm) ? `player_${norm}` : norm;
}

function generateSalt(): string {
  return crypto.randomBytes(12).toString('hex');
}

function hashPassword(salt: string, password: string): string {
  const input = `${salt}:${password}:flatbody_srv_auth_v1`;
  return crypto.createHash('sha256').update(input, 'utf8').digest('hex');
}

let packetSeq = 0;
function nextPacketId(): string {
  packetSeq = (packetSeq + 1) % 10_000_000;
  return `srv_${packetSeq}`;
}

function r1(n: number): number {
  return Math.round(n * 10) / 10;
}
function r3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

// --- Load & Initialize GameWorld ---
const mapFilePath = resolveMapPath();
const mapLoadStart = Date.now();
const parsedMap = JSON.parse(fs.readFileSync(mapFilePath, 'utf8'));
const world: GameWorld = sanitizeWorldVehicles(normalizeWorld(parsedMap));

const initialCal = createInitialCalendarState(2026, 10, 8, 12.0);
world.calendar = initialCal;
world.season = initialCal.season;
world.timeHour = 12.0;
world.weather = 'clear';
world.previousWeather = 'clear';
world.weatherTransition = 1.0;
world.gameMode = GAME_MODE;
Object.assign(world, getInitialSurfaceHydrologyForCalendar(initialCal, 'clear'));
ensureWorldSurfaceHydrology(world);

if (!serverSettings.trafficEnabled) {
  world.pedestrians = [];
  world.vehicles = world.vehicles.filter(
    (v) =>
      v.isParked ||
      v.isDerelict ||
      v.ownerId === 'player' ||
      Boolean(v.keyId) ||
      v.id === 'evac_ambulance_special'
  );
}

// Static spatial grids (built once at boot)
const bldGrid = new SpatialGrid<Building>(250);
for (let i = 0; i < world.buildings.length; i++) bldGrid.insert(world.buildings[i]);

const propGrid = new SpatialGrid<StreetProp>(200);
for (let i = 0; i < world.props.length; i++) propGrid.insert(world.props[i]);

const vehGrid = new SpatialGrid<Vehicle>(200);
const pedGrid = new SpatialGrid<Pedestrian>(150);

TrainSystem.init(world);
RailwaySignalingSystem.ensureInitialized(world);

console.log(
  `[World] Loaded ${path.basename(mapFilePath)} in ${Date.now() - mapLoadStart}ms | ` +
    `roads=${world.roads.length}, buildings=${world.buildings.length}, vehicles=${world.vehicles.length}`
);

// --- Connected Players & Networking ---
const peers = new Map<string, ConnectedPeer>();
const recentPacketIds = new Set<string>();
const scratchNearbyBuildings: Building[] = [];
const scratchNearbyVehicles: Vehicle[] = [];
const startedAt = Date.now();
let lastTickDurationMs = 0;

function getAuthenticatedPeers(): ConnectedPeer[] {
  const out: ConnectedPeer[] = [];
  peers.forEach((p) => {
    if (p.authenticated && p.ws.readyState === WebSocket.OPEN) out.push(p);
  });
  return out;
}

function sendJson(ws: WebSocket, payload: unknown, maxBufferedBytes?: number): boolean {
  if (ws.readyState !== WebSocket.OPEN) return false;
  if (typeof maxBufferedBytes === 'number' && ws.bufferedAmount > maxBufferedBytes) {
    return false;
  }
  try {
    ws.send(JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

function broadcastJson(payload: unknown, excludePeerId?: string, maxBufferedBytes?: number) {
  const encoded = JSON.stringify(payload);
  peers.forEach((p) => {
    if (!p.authenticated || p.peerId === excludePeerId) return;
    if (p.ws.readyState !== WebSocket.OPEN) return;
    if (typeof maxBufferedBytes === 'number' && p.ws.bufferedAmount > maxBufferedBytes) return;
    try {
      p.ws.send(encoded);
    } catch {}
  });
}

function broadcastSystemChat(text: string) {
  broadcastJson({
    type: 'chat',
    packetId: nextPacketId(),
    message: {
      id: `sys_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      senderPeerId: 'system',
      senderName: 'СЕРВЕР',
      text,
      timestamp: Date.now(),
      isSystem: true,
    },
  });
  console.log(`[SERVER CHAT] ${text}`);
}

function disconnectPeerWithReason(peer: ConnectedPeer, reason: string) {
  sendJson(peer.ws, {
    type: 'kick',
    packetId: nextPacketId(),
    reason,
    targetPeerId: peer.peerId,
  });
  cleanupPeer(peer.peerId, false);
  setTimeout(() => {
    try {
      peer.ws.close(1000, 'Kicked');
    } catch {}
  }, 150);
}

/** Player-driven vehicles: the server keeps them out of AI traffic and reports them as player-owned. */
function claimVehicle(vehicleId: string, state: any) {
  const veh = world.vehicles.find((v) => v.id === vehicleId);
  if (!veh) return;
  markPlayerTouched(veh);
  (veh as any).isRemoteControlled = true;
  veh.isParked = false;
  if (state && typeof state.x === 'number' && typeof state.y === 'number') {
    veh.x = state.x;
    veh.y = state.y;
    if (typeof state.angle === 'number') veh.angle = state.angle;
    veh.speed = typeof state.speed === 'number' ? state.speed : 0;
  }
}

function releaseVehicle(vehicleId: string) {
  const veh = world.vehicles.find((v) => v.id === vehicleId);
  if (!veh) return;
  (veh as any).isRemoteControlled = false;
  if (Math.abs(veh.speed) < 0.5) {
    veh.speed = 0;
    veh.vx = 0;
    veh.vy = 0;
    veh.isParked = true;
  }
}

const parkedDamageSent = new Map<string, string>();
let parkedAcc = 0;
let parkedFullCounter = 0;

function cleanupPeer(peerId: string, announce: boolean = true) {
  const peer = peers.get(peerId);
  if (!peer) return;
  peers.delete(peerId);
  if (peer.drivingVehicleId) releaseVehicle(peer.drivingVehicleId);
  peer.drivingVehicleId = null;
  if (peer.authenticated) {
    broadcastJson({
      type: 'leave',
      packetId: nextPacketId(),
      peerId: peer.peerId,
      name: peer.name,
    });
    if (announce) {
      console.log(`[Disconnect] ${peer.name} (${peer.peerId}) left. Online: ${getAuthenticatedPeers().length}`);
    }
  }
  syncRemotePlayersShim();
}

function syncRemotePlayersShim() {
  const arr: any[] = [];
  peers.forEach((p) => {
    if (!p.authenticated) return;
    if (p.playerState) {
      arr.push(p.playerState);
    } else {
      arr.push({ peerId: p.peerId, name: p.name, x: 4400, y: 2800 });
    }
  });
  setDedicatedRemotePlayers(arr);
}

function authorizePeer(peer: ConnectedPeer, authMode: 'register' | 'login' | 'none') {
  peer.authenticated = true;
  peer.knownTrafficVehs.clear();
  peer.knownTrafficPeds.clear();

  sendJson(peer.ws, {
    type: 'auth_result',
    packetId: nextPacketId(),
    success: true,
    mode: authMode,
    authenticatedNick: peer.name,
    settings: { ...serverSettings },
    targetPeerId: peer.peerId,
  });

  const playerList = getAuthenticatedPeers().map((p) => ({
    peerId: p.peerId,
    name: p.name,
  }));

  sendJson(peer.ws, {
    type: 'room_info',
    packetId: nextPacketId(),
    hostPeerId: HOST_PEER_ID,
    players: playerList,
    settings: { ...serverSettings },
    targetPeerId: peer.peerId,
  });

  sendJson(peer.ws, {
    type: 'server_settings',
    packetId: nextPacketId(),
    settings: { ...serverSettings },
    targetPeerId: peer.peerId,
  });

  sendJson(peer.ws, {
    type: 'world_state_sync',
    packetId: nextPacketId(),
    worldState: buildWorldStatePayload(),
  });

  // Push cached full states of all currently connected players
  peers.forEach((other) => {
    if (other.peerId !== peer.peerId && other.authenticated && other.playerState) {
      sendJson(peer.ws, {
        type: 'sync',
        packetId: nextPacketId(),
        peerId: other.peerId,
        player: other.playerState,
      });
    }
  });

  if (serverSettings.savePlayerData && playerSavesDb[peer.normNick]) {
    sendJson(peer.ws, {
      type: 'player_save_restore',
      packetId: nextPacketId(),
      save: playerSavesDb[peer.normNick],
      targetPeerId: peer.peerId,
    });
  }

  syncRemotePlayersShim();
  console.log(`[Join] ${peer.name} (${peer.peerId}) joined [${authMode}]. Online: ${getAuthenticatedPeers().length}`);
  broadcastSystemChat(
    authMode === 'register'
      ? `${peer.name} зарегистрировал аккаунт и вошёл на сервер.`
      : `${peer.name} вошёл на сервер.`
  );
}

function mergePlayerSyncState(prev: any | null, incoming: any): any {
  const merged: any = {
    ...incoming,
    skinColor: incoming.skinColor ?? prev?.skinColor ?? '#f1c27d',
    shirtColor: incoming.shirtColor ?? prev?.shirtColor ?? '#3b82f6',
    pantsColor: incoming.pantsColor ?? prev?.pantsColor ?? '#1e293b',
    hairColor: incoming.hairColor ?? prev?.hairColor ?? '#3f2e21',
    equippedClothing: incoming.equippedClothing ?? prev?.equippedClothing ?? {},
    leftHandItem: incoming.leftHandItem !== undefined ? incoming.leftHandItem : prev?.leftHandItem,
    rightHandItem: incoming.rightHandItem !== undefined ? incoming.rightHandItem : prev?.rightHandItem,
    activeHand: incoming.activeHand ?? prev?.activeHand ?? 'right',
    lastUpdated: Date.now(),
  };

  if (merged.vehicleState) {
    const prevVeh = prev?.vehicleState && prev.vehicleState.id === merged.vehicleState.id ? prev.vehicleState : null;
    if (!merged.vehicleState.type) merged.vehicleState.type = prevVeh?.type || 'sedan';
    if (!merged.vehicleState.color) merged.vehicleState.color = prevVeh?.color || '#3b82f6';
    if (!merged.vehicleState.roofColor) merged.vehicleState.roofColor = prevVeh?.roofColor || merged.vehicleState.color;
    if (!merged.vehicleState.damage && prevVeh?.damage) {
      merged.vehicleState.damage = prevVeh.damage;
    } else if (merged.vehicleState.damage && prevVeh?.damage) {
      if (!merged.vehicleState.damage.scratches) merged.vehicleState.damage.scratches = prevVeh.damage.scratches;
      if (!merged.vehicleState.damage.deformedVertices) {
        merged.vehicleState.damage.deformedVertices = prevVeh.damage.deformedVertices;
      }
    }
  }

  if (merged.trailerState) {
    const prevTr = prev?.trailerState && prev.trailerState.id === merged.trailerState.id ? prev.trailerState : null;
    if (!merged.trailerState.type) merged.trailerState.type = prevTr?.type || 'trailer_barrel';
    if (!merged.trailerState.color) merged.trailerState.color = prevTr?.color || '#64748b';
    if (!merged.trailerState.roofColor) merged.trailerState.roofColor = prevTr?.roofColor || merged.trailerState.color;
    if (!merged.trailerState.damage && prevTr?.damage) {
      merged.trailerState.damage = prevTr.damage;
    }
  }

  return merged;
}

function handleIncomingPacket(peer: ConnectedPeer, packet: any) {
  if (!packet || typeof packet !== 'object' || typeof packet.type !== 'string' || typeof packet.packetId !== 'string') {
    return;
  }
  peer.lastHeardAt = Date.now();

  if (packet.type !== 'ping' && packet.type !== 'pong') {
    if (recentPacketIds.has(packet.packetId)) return;
    recentPacketIds.add(packet.packetId);
    if (recentPacketIds.size > 600) {
      const first = recentPacketIds.values().next().value;
      if (first) recentPacketIds.delete(first);
    }
  }

  if (!peer.authenticated && packet.type !== 'join' && packet.type !== 'auth_submit' && packet.type !== 'ping' && packet.type !== 'leave') {
    return;
  }

  switch (packet.type) {
    case 'join': {
      const displayName = String(packet.name || 'Игрок').trim().slice(0, 24) || 'Игрок';
      const normNick = normalizeNick(displayName);
      if (typeof packet.peerId === 'string' && packet.peerId.trim()) {
        // Re-key if client declared a specific peerId
        const requestedId = packet.peerId.trim().slice(0, 64);
        if (requestedId !== peer.peerId && !peers.has(requestedId)) {
          peers.delete(peer.peerId);
          peer.peerId = requestedId;
          peers.set(requestedId, peer);
        }
      }
      peer.name = displayName;
      peer.normNick = normNick;

      if (getAuthenticatedPeers().length >= MAX_PLAYERS) {
        sendJson(peer.ws, {
          type: 'auth_result',
          packetId: nextPacketId(),
          success: false,
          retryable: false,
          reason: `Сервер заполнен (${MAX_PLAYERS}/${MAX_PLAYERS}).`,
          targetPeerId: peer.peerId,
        });
        setTimeout(() => {
          try { peer.ws.close(1000, 'Full'); } catch {}
        }, 150);
        return;
      }

      const ban = bansDb[normNick];
      if (ban) {
        sendJson(peer.ws, {
          type: 'auth_result',
          packetId: nextPacketId(),
          success: false,
          retryable: false,
          reason: `Вы забанены на этом сервере. Причина: ${ban.reason}`,
          targetPeerId: peer.peerId,
        });
        setTimeout(() => {
          try { peer.ws.close(1000, 'Banned'); } catch {}
        }, 150);
        return;
      }

      // A silent holder of the nickname is a leftover of a broken connection: replace it
      let duplicateOnline = false;
      const silentHolders: ConnectedPeer[] = [];
      peers.forEach((other) => {
        if (other.peerId !== peer.peerId && other.authenticated && other.normNick === normNick) {
          if (Date.now() - other.lastHeardAt > NICK_TAKEOVER_MS) silentHolders.push(other);
          else duplicateOnline = true;
        }
      });
      silentHolders.forEach((other) => {
        cleanupPeer(other.peerId, true);
        try { other.ws.close(1000, 'Replaced'); } catch {}
      });
      if (duplicateOnline) {
        sendJson(peer.ws, {
          type: 'auth_result',
          packetId: nextPacketId(),
          success: false,
          retryable: false,
          reason: `Ник «${displayName}» уже используется игроком на сервере.`,
          targetPeerId: peer.peerId,
        });
        setTimeout(() => {
          try { peer.ws.close(1000, 'Duplicate nick'); } catch {}
        }, 150);
        return;
      }

      if (serverSettings.passwordRequired) {
        const mode: 'register' | 'login' = accountsDb[normNick] ? 'login' : 'register';
        sendJson(peer.ws, {
          type: 'auth_challenge',
          packetId: nextPacketId(),
          mode,
          roomCode: ROOM_CODE,
          serverName: SERVER_NAME,
          nickname: displayName,
          targetPeerId: peer.peerId,
        });
        return;
      }

      authorizePeer(peer, 'none');
      break;
    }

    case 'auth_submit': {
      const rawPass = String(packet.password || '').trim();
      if (rawPass.length < 4) {
        sendJson(peer.ws, {
          type: 'auth_result',
          packetId: nextPacketId(),
          success: false,
          retryable: true,
          attemptsLeft: Math.max(1, 3 - peer.authAttempts),
          reason: 'Пароль должен содержать минимум 4 символа.',
          targetPeerId: peer.peerId,
        });
        return;
      }

      const existing = accountsDb[peer.normNick];
      if (packet.mode === 'register') {
        if (existing) {
          sendJson(peer.ws, {
            type: 'auth_challenge',
            packetId: nextPacketId(),
            mode: 'login',
            roomCode: ROOM_CODE,
            serverName: SERVER_NAME,
            nickname: peer.name,
            targetPeerId: peer.peerId,
          });
          return;
        }
        const salt = generateSalt();
        const now = Date.now();
        accountsDb[peer.normNick] = {
          displayName: peer.name,
          salt,
          hash: hashPassword(salt, rawPass),
          registeredAt: now,
          lastLoginAt: now,
        };
        schedulePersist('accounts');
        authorizePeer(peer, 'register');
        return;
      }

      if (!existing) {
        sendJson(peer.ws, {
          type: 'auth_challenge',
          packetId: nextPacketId(),
          mode: 'register',
          roomCode: ROOM_CODE,
          serverName: SERVER_NAME,
          nickname: peer.name,
          targetPeerId: peer.peerId,
        });
        return;
      }

      if (hashPassword(existing.salt, rawPass) === existing.hash) {
        existing.lastLoginAt = Date.now();
        schedulePersist('accounts');
        authorizePeer(peer, 'login');
      } else {
        peer.authAttempts += 1;
        const attemptsLeft = Math.max(0, 3 - peer.authAttempts);
        if (attemptsLeft > 0) {
          sendJson(peer.ws, {
            type: 'auth_result',
            packetId: nextPacketId(),
            success: false,
            retryable: true,
            attemptsLeft,
            reason: `Неверный пароль. Осталось попыток: ${attemptsLeft}.`,
            targetPeerId: peer.peerId,
          });
        } else {
          sendJson(peer.ws, {
            type: 'auth_result',
            packetId: nextPacketId(),
            success: false,
            retryable: false,
            attemptsLeft: 0,
            reason: 'Превышено число попыток ввода пароля. Доступ к аккаунту заблокирован.',
            targetPeerId: peer.peerId,
          });
          setTimeout(() => {
            try { peer.ws.close(1000, 'Auth failed'); } catch {}
          }, 150);
        }
      }
      break;
    }

    case 'sync': {
      const incoming = packet.player;
      if (!incoming || typeof incoming.x !== 'number' || typeof incoming.y !== 'number') return;
      // Unordered channel: an older state must never overwrite a newer one
      if (isStaleSync(peer.playerState?.netSeq, incoming.netSeq)) return;

      // First claim wins the driver seat; the second player gets a notice and stays on foot
      const wantedVeh = incoming.isInVehicle && typeof incoming.currentVehicleId === 'string' ? incoming.currentVehicleId : null;
      if (wantedVeh) {
        let owner: string | null = null;
        peers.forEach((other) => {
          if (other.peerId !== peer.peerId && other.authenticated && other.playerState?.isInVehicle &&
              other.playerState.currentVehicleId === wantedVeh) owner = other.name;
        });
        if (owner) {
          sendJson(peer.ws, { type: 'seat_denied', packetId: nextPacketId(), vehicleId: wantedVeh, ownerName: owner, targetPeerId: peer.peerId });
          incoming.isInVehicle = false;
          incoming.currentVehicleId = null;
          incoming.vehicleState = null;
          incoming.trailerState = null;
        }
      }
      const nextDriven = incoming.isInVehicle && typeof incoming.currentVehicleId === 'string' ? incoming.currentVehicleId : null;
      if (peer.drivingVehicleId && peer.drivingVehicleId !== nextDriven) releaseVehicle(peer.drivingVehicleId);
      if (nextDriven) claimVehicle(nextDriven, incoming.vehicleState);
      peer.drivingVehicleId = nextDriven;

      if (serverSettings.antiCheat !== 'none') {
        const nowMs = Date.now();
        if (peer.antiCheat) {
          const distMoved = Math.hypot(incoming.x - peer.antiCheat.lastX, incoming.y - peer.antiCheat.lastY);
          const timeDiff = (nowMs - peer.antiCheat.lastTime) / 1000;
          if (serverSettings.antiCheat === 'strict' && timeDiff > 0.02 && distMoved / timeDiff > 2500 && !incoming.isInVehicle) {
            peer.antiCheat.violations++;
            if (peer.antiCheat.violations > 5) return;
          }
          peer.antiCheat.lastX = incoming.x;
          peer.antiCheat.lastY = incoming.y;
          peer.antiCheat.lastTime = nowMs;
        } else {
          peer.antiCheat = { lastX: incoming.x, lastY: incoming.y, lastTime: nowMs, violations: 0 };
        }
      }

      peer.playerState = mergePlayerSyncState(peer.playerState, {
        ...incoming,
        peerId: peer.peerId,
        name: peer.name,
        ping: typeof incoming.ping === 'number' ? incoming.ping : peer.lastPingMs,
      });
      syncRemotePlayersShim();

      // Relay to other authenticated peers with distant throttling + backpressure check
      const hasFullAppearance = Boolean(incoming.skinColor);
      const nowRelay = Date.now();
      const relayPayload = JSON.stringify({
        type: 'sync',
        packetId: packet.packetId,
        peerId: peer.peerId,
        player: {
          ...incoming,
          peerId: peer.peerId,
          name: peer.name,
        },
      });

      peers.forEach((target) => {
        if (!target.authenticated || target.peerId === peer.peerId) return;
        if (target.ws.readyState !== WebSocket.OPEN) return;

        if (!hasFullAppearance && target.playerState) {
          const dx = incoming.x - target.playerState.x;
          const dy = incoming.y - target.playerState.y;
          if (dx * dx + dy * dy > 4500 * 4500) {
            const lastT = peer.relayLastSentAt.get(target.peerId) || 0;
            if (nowRelay - lastT < 250) return;
            peer.relayLastSentAt.set(target.peerId, nowRelay);
          }
        }

        if (!hasFullAppearance && target.ws.bufferedAmount > 65536) return;
        try {
          target.ws.send(relayPayload);
        } catch {}
      });
      break;
    }

    case 'chat': {
      const msg = packet.message;
      if (!msg || typeof msg.text !== 'string') return;
      const mute = mutesDb[peer.normNick];
      if (mute) {
        sendJson(peer.ws, {
          type: 'chat',
          packetId: nextPacketId(),
          message: {
            id: `mute_warn_${Date.now()}`,
            senderPeerId: 'system',
            senderName: 'СЕРВЕР',
            text: `Вы не можете писать в чат (мут: ${mute.reason}).`,
            timestamp: Date.now(),
            isSystem: true,
          },
        });
        return;
      }

      const safeText = msg.text.slice(0, 1000);
      console.log(`[CHAT] ${peer.name}: ${safeText}`);
      broadcastJson(
        {
          type: 'chat',
          packetId: packet.packetId,
          message: {
            ...msg,
            senderPeerId: peer.peerId,
            senderName: peer.name,
            text: safeText,
            timestamp: Date.now(),
          },
        },
        peer.peerId
      );
      break;
    }

    case 'player_save_upload': {
      if (
        !serverSettings.savePlayerData ||
        !packet.save ||
        typeof packet.save !== 'object' ||
        Array.isArray(packet.save)
      ) {
        break;
      }
      const nextSave = {
        ...packet.save,
        nickname: peer.name,
        normNick: peer.normNick,
        updatedAt: Date.now(),
      };
      if (Buffer.byteLength(JSON.stringify(nextSave), 'utf8') > 256 * 1024) {
        break;
      }
      playerSavesDb[peer.normNick] = nextSave;
      schedulePersist('saves');
      break;
    }

    case 'ping': {
      if (typeof packet.lastPingMs === 'number') {
        peer.lastPingMs = packet.lastPingMs;
        if (peer.playerState) peer.playerState.ping = packet.lastPingMs;
      }
      sendJson(peer.ws, {
        type: 'pong',
        packetId: nextPacketId(),
        peerId: HOST_PEER_ID,
        ts: packet.ts,
        targetPeerId: peer.peerId,
      });
      break;
    }

    case 'leave': {
      cleanupPeer(peer.peerId, true);
      try { peer.ws.close(1000, 'Leave'); } catch {}
      break;
    }
  }
}

function buildWorldStatePayload() {
  return {
    timeHour: typeof world.timeHour === 'number' ? world.timeHour : 12,
    calendar: world.calendar ? { ...world.calendar } : undefined,
    weather: world.weather || 'clear',
    gameMode: world.gameMode || 'freeroam',
    savePlayerData: serverSettings.savePlayerData,
    trafficEnabled: serverSettings.trafficEnabled,
    vehicleCount: serverSettings.vehicleCount,
    pedestrianCount: serverSettings.pedestrianCount,
  };
}

// --- HTTP + WebSocket Server ---
const httpServer = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Access-Control-Allow-Origin', '*');

  if (urlPath === '/health' || urlPath === '/') {
    const authPeers = getAuthenticatedPeers();
    res.writeHead(200);
    res.end(
      JSON.stringify({
        ok: true,
        serverName: SERVER_NAME,
        roomCode: ROOM_CODE,
        players: authPeers.length,
        maxPlayers: MAX_PLAYERS,
        gameMode: world.gameMode,
        trafficEnabled: serverSettings.trafficEnabled,
        vehicles: world.vehicles.length,
        pedestrians: world.pedestrians.length,
        tickMs: r1(lastTickDurationMs),
        uptimeSec: Math.round((Date.now() - startedAt) / 1000),
      })
    );
    return;
  }

  if (urlPath === '/status') {
    if (ADMIN_TOKEN) {
      const expected = Buffer.from(`Bearer ${ADMIN_TOKEN}`, 'utf8');
      const actual = Buffer.from(String(req.headers['authorization'] || ''), 'utf8');
      const ok = actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
      if (!ok) {
        res.writeHead(401);
        res.end(JSON.stringify({ error: 'Unauthorized' }));
        return;
      }
    } else {
      const remoteAddr = req.socket?.remoteAddress || '';
      const isLoopback = remoteAddr === '127.0.0.1' || remoteAddr === '::1' || remoteAddr === '::ffff:127.0.0.1';
      if (!isLoopback) {
        res.writeHead(403);
        res.end(JSON.stringify({ error: 'ADMIN_TOKEN required for remote /status access' }));
        return;
      }
    }
    res.writeHead(200);
    res.end(
      JSON.stringify({
        serverName: SERVER_NAME,
        roomCode: ROOM_CODE,
        settings: serverSettings,
        timeHour: world.timeHour,
        weather: world.weather,
        players: getAuthenticatedPeers().map((p) => ({
          peerId: p.peerId,
          name: p.name,
          ping: p.lastPingMs ?? null,
          x: p.playerState ? r1(p.playerState.x) : null,
          y: p.playerState ? r1(p.playerState.y) : null,
          inVehicle: Boolean(p.playerState?.isInVehicle),
        })),
      })
    );
    return;
  }

  res.writeHead(404);
  res.end(JSON.stringify({ error: 'Not found' }));
});

const wss = new WebSocketServer({
  server: httpServer,
  maxPayload: 512 * 1024,
});

wss.on('connection', (ws) => {
  const tempPeerId = `ws_${crypto.randomBytes(4).toString('hex')}`;
  const peer: ConnectedPeer = {
    peerId: tempPeerId,
    ws,
    isAlive: true,
    authenticated: false,
    name: 'Игрок',
    normNick: '',
    authAttempts: 0,
    joinedAt: Date.now(),
    playerState: null,
    antiCheat: null,
    knownTrafficVehs: new Set(),
    knownTrafficPeds: new Set(),
    relayLastSentAt: new Map(),
    lastHeardAt: Date.now(),
    drivingVehicleId: null,
  };
  peers.set(tempPeerId, peer);

  ws.on('pong', () => {
    peer.isAlive = true;
  });

  ws.on('message', (raw) => {
    try {
      const text = typeof raw === 'string' ? raw : raw.toString('utf8');
      const packet = JSON.parse(text);
      handleIncomingPacket(peer, packet);
    } catch {}
  });

  ws.on('close', () => {
    cleanupPeer(peer.peerId, true);
  });

  ws.on('error', () => {
    cleanupPeer(peer.peerId, false);
  });
});

// Keepalive ping every 20s to prune dead sockets
const wsHeartbeatInterval = setInterval(() => {
  peers.forEach((p) => {
    // The socket can answer pings while the game itself is frozen: judge by the game packets too
    if (p.authenticated && Date.now() - p.lastHeardAt > PEER_SILENCE_MS) {
      cleanupPeer(p.peerId, true);
      try { p.ws.terminate(); } catch {}
      return;
    }
    if (!p.isAlive) {
      cleanupPeer(p.peerId, true);
      try { p.ws.terminate(); } catch {}
      return;
    }
    p.isAlive = false;
    try { p.ws.ping(); } catch {}
  });
}, 20_000);

// --- Headless Simulation Loop (20 Hz) + Per-Guest AOI Traffic Broadcast (8 Hz) ---
const SIM_DT = 1 / TICK_HZ;
const TRAFFIC_SYNC_INTERVAL = 1 / SYNC_HZ;
const WORLD_SYNC_INTERVAL = 2.5;
const GAME_HOURS_PER_REAL_SECOND = 1 / 60;

let trafficSyncAcc = 0;
let worldSyncAcc = 0;

function broadcastTrafficSnapshot() {
  const authPeers = getAuthenticatedPeers();
  if (authPeers.length === 0) return;

  if (!serverSettings.trafficEnabled) {
    for (const p of authPeers) {
      p.knownTrafficVehs.clear();
      p.knownTrafficPeds.clear();
      sendJson(
        p.ws,
        {
          type: 'traffic_sync',
          packetId: nextPacketId(),
          trafficEnabled: false,
          vehicles: [],
          pedestrians: [],
        },
        49152
      );
    }
    return;
  }

  const broadDistSq = 2300 * 2300;
  const peerDistSq = 2100 * 2100;
  const pedPeerDistSq = 1850 * 1850;
  const perPeerMaxVeh = Math.max(14, serverSettings.vehicleCount || 15);
  const perPeerMaxPeds = Math.max(18, serverSettings.pedestrianCount || 10);

  const centers = authPeers.map((p) => ({
    x: p.playerState?.x ?? 4400,
    y: p.playerState?.y ?? 2800,
  }));

  const isNearAny = (x: number, y: number): boolean => {
    for (let i = 0; i < centers.length; i++) {
      const dx = x - centers[i].x;
      const dy = y - centers[i].y;
      if (dx * dx + dy * dy <= broadDistSq) return true;
    }
    return false;
  };

  const candVehs: Vehicle[] = [];
  for (let i = 0; i < world.vehicles.length; i++) {
    const v = world.vehicles[i];
    if (
      v.isPlayerControlled ||
      (v as any).isRemoteControlled ||
      v.isParked ||
      v.isDerelict ||
      v.id === 'evac_ambulance_special' ||
      v.keyId ||
      v.ownerId === 'player' ||
      (v as any).playerOwned ||
      (v as any).isSpawnedByPlayer ||
      (v as any).isPlayerTouched ||
      v.isTrailer
    ) {
      continue;
    }
    if (isNearAny(v.x, v.y)) candVehs.push(v);
  }

  const candPeds: Pedestrian[] = [];
  for (let i = 0; i < world.pedestrians.length; i++) {
    const ped = world.pedestrians[i];
    if (isNearAny(ped.x, ped.y)) candPeds.push(ped);
  }

  for (let pi = 0; pi < authPeers.length; pi++) {
    const peer = authPeers[pi];
    if (peer.ws.bufferedAmount > 49152) continue;

    const center = centers[pi];
    const peerVehCandidates: { v: Vehicle; d2: number }[] = [];
    for (let i = 0; i < candVehs.length; i++) {
      const v = candVehs[i];
      const dx = v.x - center.x;
      const dy = v.y - center.y;
      const d2 = dx * dx + dy * dy;
      if (d2 <= peerDistSq) peerVehCandidates.push({ v, d2 });
    }
    if (peerVehCandidates.length > perPeerMaxVeh) {
      peerVehCandidates.sort((a, b) => a.d2 - b.d2);
      peerVehCandidates.length = perPeerMaxVeh;
    }

    const nextVehSet = new Set<string>();
    const peerVehs = new Array(peerVehCandidates.length);
    for (let i = 0; i < peerVehCandidates.length; i++) {
      const v = peerVehCandidates[i].v;
      nextVehSet.add(v.id);
      const isKnown = peer.knownTrafficVehs.has(v.id);
      const rec: any = {
        id: v.id,
        x: r1(v.x),
        y: r1(v.y),
        vx: r1(v.vx),
        vy: r1(v.vy),
        angle: r3(v.angle),
        speed: r1(v.speed),
        steerAngle: r3(v.steerAngle),
        headlightsOn: v.headlightsOn,
        brakeLightsOn: v.brakeLightsOn,
        turnSignal: v.turnSignal,
        isParked: v.isParked,
      };
      if (!isKnown) {
        rec.type = v.type;
        rec.color = v.color;
        rec.roofColor = v.roofColor;
      }
      peerVehs[i] = rec;
    }
    peer.knownTrafficVehs = nextVehSet;

    const peerPedCandidates: { ped: Pedestrian; d2: number }[] = [];
    for (let i = 0; i < candPeds.length; i++) {
      const ped = candPeds[i];
      const dx = ped.x - center.x;
      const dy = ped.y - center.y;
      const d2 = dx * dx + dy * dy;
      if (d2 <= pedPeerDistSq) peerPedCandidates.push({ ped, d2 });
    }
    if (peerPedCandidates.length > perPeerMaxPeds) {
      peerPedCandidates.sort((a, b) => a.d2 - b.d2);
      peerPedCandidates.length = perPeerMaxPeds;
    }

    const nextPedSet = new Set<string>();
    const peerPeds = new Array(peerPedCandidates.length);
    for (let i = 0; i < peerPedCandidates.length; i++) {
      const ped = peerPedCandidates[i].ped;
      nextPedSet.add(ped.id);
      const isKnown = peer.knownTrafficPeds.has(ped.id);
      const rec: any = {
        id: ped.id,
        x: r1(ped.x),
        y: r1(ped.y),
        vx: r1(ped.vx),
        vy: r1(ped.vy),
        angle: r3(ped.angle),
        speed: r1(ped.speed),
        walkCycle: r3(ped.walkCycle),
      };
      if (!isKnown) {
        rec.skinColor = ped.skinColor;
        rec.shirtColor = ped.shirtColor;
        rec.pantsColor = ped.pantsColor;
        rec.hairColor = ped.hairColor;
      }
      peerPeds[i] = rec;
    }
    peer.knownTrafficPeds = nextPedSet;

    sendJson(
      peer.ws,
      {
        type: 'traffic_sync',
        packetId: nextPacketId(),
        trafficEnabled: true,
        vehicles: peerVehs,
        pedestrians: peerPeds,
      },
      49152
    );
  }
}

function simulationStep() {
  const t0 = performance.now();
  const authPeers = getAuthenticatedPeers();

  if (authPeers.length === 0) {
    lastTickDurationMs = performance.now() - t0;
    return;
  }

  // Build spatial grids once per server tick
  vehGrid.clear();
  for (let i = 0; i < world.vehicles.length; i++) {
    vehGrid.insert(world.vehicles[i]);
  }
  pedGrid.clear();
  for (let i = 0; i < world.pedestrians.length; i++) {
    pedGrid.insert(world.pedestrians[i]);
  }

  const anchor = authPeers[0].playerState
    ? { x: authPeers[0].playerState.x, y: authPeers[0].playerState.y }
    : { x: 4400, y: 2800 };

  // Advance world clock & atmosphere
  if (world.gameMode !== 'freeroam' && world.calendar) {
    const { calendar: nextCal } = advanceCalendar(world.calendar, SIM_DT * GAME_HOURS_PER_REAL_SECOND);
    world.calendar = nextCal;
    world.season = nextCal.season;
    world.timeHour = nextCal.timeHour;
  }
  if ((world.weatherTransition ?? 1) < 1.0) {
    world.weatherTransition = Math.min(1.0, (world.weatherTransition ?? 1) + SIM_DT / 16.0);
  }
  updateSurfaceHydrologyAndSnow(world, SIM_DT);

  // Update traffic lights, trains & railway signals
  updateTrafficLights(world.intersections, SIM_DT, world);
  TrainSystem.update(world, SIM_DT, anchor.x, anchor.y);
  RailwaySignalingSystem.update(world, SIM_DT);

  // Update AI vehicles & pedestrians using exact game AI modules
  if (serverSettings.trafficEnabled) {
    updateAITraffic(world, SIM_DT, vehGrid, pedGrid, anchor, null, propGrid);
    updatePedestrians(world, SIM_DT, vehGrid, pedGrid, bldGrid, anchor, propGrid, null);

    // Step physics for active moving AI vehicles (skip dormant parked vehicles)
    const activeRadiusSq = 2500 * 2500;
    for (let i = 0; i < world.vehicles.length; i++) {
      const veh = world.vehicles[i];
      if (veh.isPlayerControlled || (veh as any).isRemoteControlled) continue;
      const isMoving = Math.abs(veh.speed) > 1 || Math.abs(veh.vx || 0) > 1 || Math.abs(veh.vy || 0) > 1;
      if (!isMoving && veh.isParked) continue;

      let nearAny = false;
      for (let pi = 0; pi < authPeers.length; pi++) {
        const ps = authPeers[pi].playerState;
        const px = ps?.x ?? 4400;
        const py = ps?.y ?? 2800;
        const dx = veh.x - px;
        const dy = veh.y - py;
        if (dx * dx + dy * dy <= activeRadiusSq) {
          nearAny = true;
          break;
        }
      }
      if (!nearAny && !isMoving) continue;

      const nearbyVehs = vehGrid.queryRadius(veh.x, veh.y, 180, scratchNearbyVehicles);
      const nearbyBlds = bldGrid.queryRadius(veh.x, veh.y, 250, scratchNearbyBuildings);
      updateVehiclePhysics(veh, null, world, nearbyBlds, nearbyVehs, SIM_DT, undefined);
    }
  }

  parkedAcc += SIM_DT;
  if (parkedAcc >= 1) {
    parkedAcc = 0;
    parkedFullCounter++;
    const parked = collectParkedStates(world.vehicles, parkedDamageSent, parkedFullCounter % 10 === 0);
    if (parked.length > 0) {
      broadcastJson({ type: 'vehicle_states', packetId: nextPacketId(), vehicles: parked });
    }
  }

  trafficSyncAcc += SIM_DT;
  if (trafficSyncAcc >= TRAFFIC_SYNC_INTERVAL) {
    trafficSyncAcc = 0;
    broadcastTrafficSnapshot();
  }

  worldSyncAcc += SIM_DT;
  if (worldSyncAcc >= WORLD_SYNC_INTERVAL) {
    worldSyncAcc = 0;
    broadcastJson({
      type: 'world_state_sync',
      packetId: nextPacketId(),
      worldState: buildWorldStatePayload(),
    });
  }

  lastTickDurationMs = performance.now() - t0;
}

const tickInterval = setInterval(simulationStep, Math.round(1000 / TICK_HZ));

// --- Interactive Terminal Console ---
function findPeerByQuery(query: string): ConnectedPeer | null {
  const q = normalizeNick(query);
  if (!q) return null;
  const list = getAuthenticatedPeers();
  const exact = list.find((p) => p.normNick === q || p.peerId === query);
  if (exact) return exact;
  const prefix = list.filter((p) => p.normNick.startsWith(q));
  if (prefix.length === 1) return prefix[0];
  const sub = list.filter((p) => p.normNick.includes(q));
  return sub.length === 1 ? sub[0] : null;
}

function runAdminCommand(rawLine: string) {
  const line = rawLine.trim();
  if (!line) return;
  const clean = line.startsWith('/') ? line.slice(1) : line;
  const parts = clean.split(/\s+/);
  const cmd = (parts[0] || '').toLowerCase();
  const arg1 = parts[1] || '';
  const rest = parts.slice(2).join(' ').trim();
  const allArgs = parts.slice(1).join(' ').trim();

  switch (cmd) {
    case 'help':
    case '?':
      console.log(
        'Команды: /players, /stats, /say <текст>, /kick <ник> [причина], /ban <ник> [причина], ' +
          '/unban <ник>, /bans, /mute <ник> [причина], /unmute <ник>, /tp <ник> <x> <y>, ' +
          '/weather <clear|overcast|drizzle|rain|storm|fog|snow|blizzard>, /time <0-24>, /traffic <on|off>, /save, /stop'
      );
      break;

    case 'players': {
      const list = getAuthenticatedPeers();
      console.log(`Игроков онлайн (${list.length}/${MAX_PLAYERS}):`);
      for (const p of list) {
        const pos = p.playerState ? `(${r1(p.playerState.x)}, ${r1(p.playerState.y)})` : '(нет координат)';
        console.log(` - ${p.name} [${p.peerId}] ping=${p.lastPingMs ?? '?'}ms ${pos}`);
      }
      break;
    }

    case 'stats': {
      const memMb = Math.round(process.memoryUsage().rss / (1024 * 1024));
      console.log(
        `[Stats] online=${getAuthenticatedPeers().length}/${MAX_PLAYERS}, vehicles=${world.vehicles.length}, ` +
          `peds=${world.pedestrians.length}, tick=${r1(lastTickDurationMs)}ms, rss=${memMb}MB, ` +
          `time=${r1(world.timeHour || 12)}h, weather=${world.weather}`
      );
      break;
    }

    case 'say':
      if (allArgs) broadcastSystemChat(`[Объявление] ${allArgs}`);
      break;

    case 'kick': {
      const target = findPeerByQuery(arg1);
      if (!target) {
        console.log(`Игрок "${arg1}" не найден.`);
        break;
      }
      const reason = rest || 'Кикнут администратором';
      disconnectPeerWithReason(target, `Вы были кикнуты с сервера. Причина: ${reason}`);
      broadcastSystemChat(`${target.name} кикнут (${reason}).`);
      break;
    }

    case 'ban': {
      const target = findPeerByQuery(arg1);
      const displayName = (target?.name || arg1).trim().slice(0, 24);
      const norm = normalizeNick(displayName);
      if (!norm) break;
      const reason = rest || 'Нарушение правил сервера';
      bansDb[norm] = {
        nickname: displayName,
        normNick: norm,
        reason,
        bannedAt: Date.now(),
        bannedBy: 'CONSOLE',
      };
      schedulePersist('bans');
      if (target) {
        disconnectPeerWithReason(target, `Вы забанены на этом сервере. Причина: ${reason}`);
      }
      broadcastSystemChat(`${displayName} забанен (${reason}).`);
      break;
    }

    case 'unban': {
      const norm = normalizeNick(arg1);
      if (!bansDb[norm]) {
        console.log(`Игрок "${arg1}" не найден в банах.`);
        break;
      }
      const nick = bansDb[norm].nickname;
      delete bansDb[norm];
      schedulePersist('bans');
      broadcastSystemChat(`${nick} разбанен.`);
      break;
    }

    case 'bans':
      console.log('Баны:', Object.values(bansDb).map((b) => `${b.nickname} (${b.reason})`).join('; ') || 'пусто');
      break;

    case 'mute': {
      const target = findPeerByQuery(arg1);
      const displayName = (target?.name || arg1).trim().slice(0, 24);
      const norm = normalizeNick(displayName);
      if (!norm) break;
      const reason = rest || 'Нарушение правил чата';
      mutesDb[norm] = { nickname: displayName, normNick: norm, reason, mutedAt: Date.now() };
      schedulePersist('mutes');
      broadcastSystemChat(`${displayName} получил мут (${reason}).`);
      break;
    }

    case 'unmute': {
      const norm = normalizeNick(arg1);
      if (!mutesDb[norm]) break;
      const nick = mutesDb[norm].nickname;
      delete mutesDb[norm];
      schedulePersist('mutes');
      broadcastSystemChat(`С игрока ${nick} снят мут.`);
      break;
    }

    case 'tp': {
      const target = findPeerByQuery(arg1);
      const x = Number(parts[2]);
      const y = Number(parts[3]);
      if (!target || !Number.isFinite(x) || !Number.isFinite(y)) {
        console.log('Использование: /tp <ник> <x> <y>');
        break;
      }
      sendJson(target.ws, {
        type: 'teleport',
        packetId: nextPacketId(),
        x,
        y,
        reason: 'Администратор телепортировал вас.',
        targetPeerId: target.peerId,
      });
      break;
    }

    case 'weather': {
      const valid: WeatherType[] = ['clear', 'overcast', 'drizzle', 'rain', 'storm', 'fog', 'snow', 'blizzard'];
      if (!valid.includes(arg1 as WeatherType)) {
        console.log(`Доступная погода: ${valid.join(', ')}`);
        break;
      }
      world.previousWeather = world.weather;
      world.weather = arg1 as WeatherType;
      world.weatherTransition = 0.0;
      broadcastJson({
        type: 'world_state_sync',
        packetId: nextPacketId(),
        worldState: buildWorldStatePayload(),
      });
      console.log(`Погода изменена на ${arg1}`);
      break;
    }

    case 'time': {
      const h = Number(arg1);
      if (!Number.isFinite(h) || h < 0 || h >= 24) {
        console.log('Использование: /time <0..23.9>');
        break;
      }
      world.timeHour = h;
      if (world.calendar) world.calendar.timeHour = h;
      broadcastJson({
        type: 'world_state_sync',
        packetId: nextPacketId(),
        worldState: buildWorldStatePayload(),
      });
      console.log(`Время установлено: ${h}`);
      break;
    }

    case 'traffic': {
      const next = parseBool(arg1, !serverSettings.trafficEnabled);
      serverSettings.trafficEnabled = next;
      broadcastJson({
        type: 'server_settings',
        packetId: nextPacketId(),
        settings: { ...serverSettings },
      });
      broadcastTrafficSnapshot();
      console.log(`Трафик ${next ? 'включён' : 'выключен'}.`);
      break;
    }

    case 'save':
      dirtyFlags = { accounts: true, bans: true, mutes: true, saves: true };
      flushPersistenceSync();
      console.log(`Данные сохранены в ${DATA_DIR}`);
      break;

    case 'stop':
    case 'exit':
      shutdown();
      break;

    default:
      console.log(`Неизвестная команда: ${cmd}. Введите /help.`);
  }
}

if (process.stdin && !process.stdin.destroyed) {
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on('line', runAdminCommand);
}

let shuttingDown = false;
function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log('\n[Server] Shutting down...');
  clearInterval(tickInterval);
  clearInterval(wsHeartbeatInterval);
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  dirtyFlags = { accounts: true, bans: true, mutes: true, saves: true };
  flushPersistenceSync();
  wss.clients.forEach((client) => {
    try { client.close(1001, 'Server shutting down'); } catch {}
  });
  httpServer.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1000).unref();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

httpServer.listen(PORT, BIND_HOST, () => {
  console.log(
    `[Flatbody Dedicated Server] ws://${BIND_HOST}:${PORT} | room=${ROOM_CODE} | mode=${GAME_MODE} | ` +
      `tick=${TICK_HZ}Hz | sync=${SYNC_HZ}Hz | traffic=${serverSettings.trafficEnabled ? 'on' : 'off'}`
  );
  console.log('Введите /help в терминале для управления сервером.');
});
