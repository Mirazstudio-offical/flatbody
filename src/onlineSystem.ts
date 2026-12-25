/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import Peer, { DataConnection } from 'peerjs';
import { 
  GameCalendarState,
  CarType, 
  DeformVertex, 
  EquippedClothing, 
  GameWorld, 
  InventoryItem, 
  Pedestrian,
  Player, 
  ScratchMark, 
  Vehicle, 
  VehicleDamage,
  WeatherType
} from './types';
import { CAR_CONFIGS, createDefaultEngineState, createDefaultFuelSystem, ensureVehicleDamage } from './vehicleHelpers';
import { applyPowertrain } from './powertrainVariants';
import { sound } from './audio';
import { extractWorldMapSnapshot, type WorldMapSnapshot } from './worldMapSnapshot';
import { decodeWorldMapChunks, encodeWorldMapSnapshot, type EncodedWorldMapPayload, type WorldMapEncoding } from './worldMapCodec';

export interface RemoteVehicleState {
  id: string;
  type: CarType;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  steerAngle: number;
  speed: number;
  color: string;
  roofColor: string;
  roofLightbarId?: string;
  liveryId?: string;
  frontAttachmentId?: string;
  rearAttachmentId?: string;
  tractorBladePos?: number;
  tractorBladeAngle?: number;
  tractorBladeFloat?: boolean;
  tractorBrushPos?: number;
  isPtoActive?: boolean;
  hoodOpen?: boolean;
  
  // Lights & signals
  headlightsOn: boolean;
  headlightMode: 'off' | 'low' | 'high';
  brakeLightsOn: boolean;
  isReversing?: boolean;
  turnSignal: 'none' | 'left' | 'right' | 'hazard';
  isHonking: boolean;
  sirenOn?: boolean;
  wipersOn?: boolean;

  // Engine state
  engineRunning?: boolean;
  engineRPM?: number;
  engineTemperature?: number;

  // Damage & Geometry
  damage: {
    frontCrumple: number;
    rearCrumple: number;
    leftDent: number;
    rightDent: number;
    frontLeftDent: number;
    frontRightDent: number;
    rearLeftDent: number;
    rearRightDent: number;
    hoodBuckled: boolean;
    windshieldCracked: boolean;
    rearGlassCracked: boolean;
    leftHeadlightBroken: boolean;
    rightHeadlightBroken: boolean;
    leftTaillightBroken: boolean;
    rightTaillightBroken: boolean;
    engineSmoking?: boolean;
    underHoodSmolder?: boolean;
    engineFire?: boolean;
    fuelTankFire?: boolean;
    cabinFire?: boolean;
    isFullyBurnt?: boolean;
    scratches?: ScratchMark[];
    deformedVertices?: DeformVertex[];
    frameBentAngle?: number;
    hoodRaisedAmount?: number;
    bumperSagLeft?: number;
    bumperSagRight?: number;
  };

  // Trailer
  trailerId?: string | null;
  towedById?: string | null;
  trailerDollyAngle?: number;
  trailerDollyX?: number;
  trailerDollyY?: number;
  trailerRearX?: number;
  trailerRearY?: number;
}

export interface RemotePlayerState {
  peerId: string;
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  speed: number;
  walkCycle: number;
  isDashing?: boolean;
  z?: number;
  vz?: number;
  isJumping?: boolean;
  landingImpact?: number;
  isFlying?: boolean;
  skinColor: string;
  shirtColor: string;
  pantsColor: string;
  hairColor: string;
  
  // Clothing
  equippedClothing: EquippedClothing;
  
  // In hands
  leftHandItem?: InventoryItem | null;
  rightHandItem?: InventoryItem | null;
  activeHand?: 'left' | 'right';
  actionAnim?: Player['actionAnim'];
  
  // Transport & vehicle
  isInVehicle: boolean;
  currentVehicleId: string | null;
  vehicleState?: RemoteVehicleState | null;
  trailerState?: RemoteVehicleState | null;

  // Passenger inside a bus / minibus saloon: position is relative to the bus so that
  // every peer places the passenger on top of its own (moving) copy of the bus.
  insideBusId?: string | null;
  busLocalX?: number;
  busLocalY?: number;
  busRelAngle?: number;

  // Metadata & ordering
  seq?: number;
  sessionNonce?: string;
  seatEnteredAt?: number;
  isHost?: boolean;
  lastUpdated: number;
  ping?: number;
  cash?: number;
  inventoryCount?: number;
}

export interface ChatMessage {
  id: string;
  senderPeerId: string;
  senderName: string;
  text: string;
  timestamp: number;
  isSystem?: boolean;
}

export interface SpeechBubble {
  text: string;
  createdAt?: number;
  expiresAt: number;
  isVehicle?: boolean;
}

export type AntiCheatLevel = 'none' | 'moderate' | 'strict';

export interface ServerSettings {
  trafficEnabled: boolean;
  vehicleCount: number;
  pedestrianCount: number;
  /** When true, each player registers a personal password for their nickname on first join and logs in on subsequent joins. */
  passwordRequired: boolean;
  savePlayerData: boolean;
  antiCheat: AntiCheatLevel;
}

export const DEFAULT_SERVER_SETTINGS: ServerSettings = {
  trafficEnabled: true,
  vehicleCount: 15,
  pedestrianCount: 10,
  passwordRequired: false,
  savePlayerData: true,
  antiCheat: 'moderate'
};

export type ServerAuthState = 'idle' | 'pending_register' | 'pending_login' | 'authenticated' | 'kicked';

export interface ServerAuthChallenge {
  mode: 'register' | 'login';
  roomCode: string;
  serverName: string;
  nickname: string;
  error?: string;
  attemptsLeft?: number;
  submitting?: boolean;
}

export interface StoredServerAccount {
  displayName: string;
  salt: string;
  hash: string;
  registeredAt: number;
  lastLoginAt: number;
}

export interface ServerBanRecord {
  nickname: string;
  normNick: string;
  reason: string;
  bannedAt: number;
  bannedBy: string;
}

export interface ServerMuteRecord {
  nickname: string;
  normNick: string;
  reason: string;
  mutedAt: number;
}

export interface ServerPlayerSaveRecord {
  nickname: string;
  normNick: string;
  cash: number;
  x: number;
  y: number;
  angle: number;
  isInVehicle?: boolean;
  vehicleType?: string | null;
  vehicleColor?: string | null;
  inventory?: any[];
  equippedClothing?: any;
  leftHandItem?: any;
  rightHandItem?: any;
  activeHand?: 'left' | 'right';
  needs?: any;
  bodyState?: any;
  updatedAt: number;
}

export interface ServerPersistentState {
  roomCode: string;
  accounts: Record<string, StoredServerAccount>;
  bans: Record<string, ServerBanRecord>;
  mutes: Record<string, ServerMuteRecord>;
  playerSaves: Record<string, ServerPlayerSaveRecord>;
}

function normalizeServerNick(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

function serverAccountsStorageKey(roomCode: string): string {
  return `flatbody_server_accounts_${roomCode.toLowerCase()}`;
}

function serverBansStorageKey(roomCode: string): string {
  return `flatbody_server_bans_${roomCode.toLowerCase()}`;
}

function serverMutesStorageKey(roomCode: string): string {
  return `flatbody_server_mutes_${roomCode.toLowerCase()}`;
}

function serverPlayerSavesStorageKey(roomCode: string): string {
  return `flatbody_server_player_saves_${roomCode.toLowerCase()}`;
}

function loadJsonMap<T>(key: string): Record<string, T> {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveJsonMap<T>(key: string, data: Record<string, T>): void {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch {
    // ignore storage quota errors
  }
}

function loadServerAccounts(roomCode: string): Record<string, StoredServerAccount> {
  return roomCode ? loadJsonMap<StoredServerAccount>(serverAccountsStorageKey(roomCode)) : {};
}

function saveServerAccounts(roomCode: string, accounts: Record<string, StoredServerAccount>): void {
  if (!roomCode) return;
  saveJsonMap(serverAccountsStorageKey(roomCode), accounts);
}

function loadServerBans(roomCode: string): Record<string, ServerBanRecord> {
  return roomCode ? loadJsonMap<ServerBanRecord>(serverBansStorageKey(roomCode)) : {};
}

function saveServerBans(roomCode: string, bans: Record<string, ServerBanRecord>): void {
  if (!roomCode) return;
  saveJsonMap(serverBansStorageKey(roomCode), bans);
}

function loadServerMutes(roomCode: string): Record<string, ServerMuteRecord> {
  return roomCode ? loadJsonMap<ServerMuteRecord>(serverMutesStorageKey(roomCode)) : {};
}

function saveServerMutes(roomCode: string, mutes: Record<string, ServerMuteRecord>): void {
  if (!roomCode) return;
  saveJsonMap(serverMutesStorageKey(roomCode), mutes);
}

function loadServerPlayerSaves(roomCode: string): Record<string, ServerPlayerSaveRecord> {
  return roomCode ? loadJsonMap<ServerPlayerSaveRecord>(serverPlayerSavesStorageKey(roomCode)) : {};
}

function saveServerPlayerSaves(roomCode: string, saves: Record<string, ServerPlayerSaveRecord>): void {
  if (!roomCode) return;
  saveJsonMap(serverPlayerSavesStorageKey(roomCode), saves);
}

function generateSalt(): string {
  try {
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      const bytes = new Uint8Array(12);
      crypto.getRandomValues(bytes);
      return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch {}
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

async function hashAccountPassword(salt: string, password: string): Promise<string> {
  const input = `${salt}:${password}:flatbody_srv_auth_v1`;
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
      return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch {}
  // Deterministic fallback hash if SubtleCrypto is unavailable (e.g. non-HTTPS local LAN)
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export interface SyncTrafficVehicle {
  id: string;
  type?: CarType;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  speed: number;
  steerAngle?: number;
  color?: string;
  roofColor?: string;
  headlightsOn?: boolean;
  brakeLightsOn?: boolean;
  turnSignal?: 'none' | 'left' | 'right' | 'hazard';
  isParked?: boolean;
  /** Cosmetics (police/taxi/service lightbar, livery) ride along with type/color the first time a guest learns the car. */
  roofLightbarId?: string;
  liveryId?: string;
  /** Sent only while the siren/beacon is active; absence means off. */
  sirenOn?: boolean;
}

export interface SyncPedestrian {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  speed: number;
  walkCycle: number;
  skinColor?: string;
  shirtColor?: string;
  pantsColor?: string;
  hairColor?: string;
}

export interface SyncWorldState {
  timeHour: number;
  timeFlowing?: boolean;
  calendar?: GameCalendarState;
  weather: WeatherType;
  humidity?: number;
  pressureHpa?: number;
  pressureMmHg?: number;
  surfaceWetness?: number;
  soilMoisture?: number;
  snowCover?: number;
  roadSnowCover?: number;
  slushLevel?: number;
  roadIceLevel?: number;
  iceFreezeProgress?: number;
  gameMode: 'career' | 'freeroam';
  savePlayerData: boolean;
  trafficEnabled?: boolean;
  vehicleCount?: number;
  pedestrianCount?: number;
  updatedAt?: number;
  revision?: number;
  groundItems?: unknown[];
  stains?: unknown[];
  puddles?: unknown[];
  litter?: unknown[];
  skidMarks?: unknown[];
  footprints?: unknown[];
  towingRopes?: unknown[];
  detachedParts?: unknown[];
  rollingStock?: unknown[];
  props?: unknown[];
  parkedVehicles?: unknown[];
}

export type NetworkPacket = 
  | { type: 'join'; packetId: string; peerId: string; name: string }
  | { type: 'leave'; packetId: string; peerId: string; name: string }
  | { type: 'sync'; packetId: string; peerId: string; player: RemotePlayerState }
  | { type: 'chat'; packetId: string; message: ChatMessage }
  | { type: 'room_info'; packetId: string; hostPeerId: string; players: { peerId: string; name: string }[]; settings?: ServerSettings; targetPeerId?: string }
  | { type: 'auth_challenge'; packetId: string; mode: 'register' | 'login'; roomCode: string; serverName: string; nickname: string; targetPeerId?: string }
  | { type: 'auth_submit'; packetId: string; peerId: string; mode: 'register' | 'login'; nickname: string; password: string }
  | { type: 'auth_result'; packetId: string; success: boolean; mode?: 'register' | 'login' | 'none'; retryable?: boolean; attemptsLeft?: number; reason?: string; authenticatedNick?: string; settings?: ServerSettings; targetPeerId?: string }
  | { type: 'server_settings'; packetId: string; settings: ServerSettings; targetPeerId?: string }
  | { type: 'traffic_sync'; packetId: string; trafficEnabled?: boolean; vehicles: SyncTrafficVehicle[]; pedestrians: SyncPedestrian[] }
  | { type: 'world_state_sync'; packetId: string; worldState: SyncWorldState }
  | { type: 'kick'; packetId: string; reason: string; targetPeerId?: string }
  | { type: 'teleport'; packetId: string; x: number; y: number; reason?: string; targetPeerId?: string }
  | { type: 'player_save_upload'; packetId: string; peerId: string; nickname: string; save: ServerPlayerSaveRecord }
  | { type: 'player_save_restore'; packetId: string; save: ServerPlayerSaveRecord; targetPeerId?: string }
  | { type: 'ping'; packetId: string; peerId: string; ts: number; lastPingMs?: number; targetPeerId?: string }
  | { type: 'pong'; packetId: string; peerId: string; ts: number; targetPeerId?: string }
  | { type: 'profile_sync'; packetId: string; peerId: string; profile: { cash?: number; inventory?: any[]; needs?: any; bodyState?: any; equippedClothing?: any; leftHandItem?: any; rightHandItem?: any; activeHand?: 'left' | 'right' }; targetPeerId?: string }
  | { type: 'world_action_request'; packetId: string; peerId: string; action: string; payload: unknown; nonce: string }
  | { type: 'world_action_result'; packetId: string; success: boolean; reason?: string; revision?: number; targetPeerId?: string }
  | { type: 'world_delta'; packetId: string; revision: number; worldState: SyncWorldState }
  | { type: 'world_map_meta'; packetId: string; mapSessionId: string; encoding: WorldMapEncoding; totalChunks: number; totalBytes: number; worldWidth: number; worldHeight: number; targetPeerId?: string }
  | { type: 'world_map_chunk'; packetId: string; mapSessionId: string; index: number; data: string; targetPeerId?: string }
  | { type: 'world_map_request'; packetId: string; peerId: string };

export type OnlineStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

/**
 * STUN alone cannot connect players behind symmetric NATs or mobile carrier NAT. A TURN relay fixes that; it is
 * optional and configured with VITE_TURN_URLS (comma separated), VITE_TURN_USERNAME and VITE_TURN_CREDENTIAL.
 */
/** DataConnection label of a server-browser latency probe (see OnlineManager.handleProbeConnection). */
export const PROBE_CONNECTION_LABEL = 'probe';

export function buildIceServers(): RTCIceServer[] {
  const servers: RTCIceServer[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' }
  ];
  const env = (import.meta as any).env || {};
  const turnUrls = String(env.VITE_TURN_URLS || '')
    .split(',')
    .map((u: string) => u.trim())
    .filter(Boolean);
  if (turnUrls.length > 0) {
    servers.push({
      urls: turnUrls,
      username: String(env.VITE_TURN_USERNAME || ''),
      credential: String(env.VITE_TURN_CREDENTIAL || '')
    });
  }
  return servers;
}

class OnlineManager {
  private peer: Peer | null = null;
  private ws: WebSocket | null = null;
  private isWsClient: boolean = false;
  private activeHostPeerId: string = '';
  private broadcastChannel: BroadcastChannel | null = null;
  private connections: Map<string, DataConnection> = new Map();
  private fastConnections: Map<string, DataConnection> = new Map();
  private recentPacketIds: Set<string> = new Set();
  private packetCounter: number = 0;
  private shortPeerTag: string = Math.random().toString(36).slice(2, 6);

  public status: OnlineStatus = 'disconnected';
  public errorMessage: string | null = null;
  public roomCode: string = '';
  public serverDisplayName: string = '';
  public isHost: boolean = false;
  public localPeerId: string = '';
  public localPlayerName: string = '';
  public hostPingMs: number | null = null;

  public remotePlayers: Map<string, RemotePlayerState> = new Map();
  private cachedRemotePlayersArr: RemotePlayerState[] = [];
  private remotePlayersDirty: boolean = true;
  private lastSyncedDamageSig: string = '';
  private lastFullDamageSentAt: number = 0;
  private lastAppearanceSig: string = '';
  private lastAppearanceSentAt: number = 0;
  private forceFullSyncNext: boolean = false;
  private lastFullLocalPlayerState: RemotePlayerState | null = null;
  private syncVehByIdMap: Map<string, Vehicle> = new Map();
  private syncPedByIdMap: Map<string, Pedestrian> = new Map();
  private knownTrafficVehByPeer: Map<string, Set<string>> = new Map();
  private knownTrafficPedByPeer: Map<string, Set<string>> = new Map();
  private lastAppliedTrafficSeq: number = 0;
  private syncedTrafficVehs: Vehicle[] = [];
  private syncedTrafficVehIds: Set<string> = new Set();
  private syncedPeds: Pedestrian[] = [];
  private lastAppliedRemoteDamageAt: Map<string, number> = new Map();
  private relayThrottleByPair: Map<string, number> = new Map();
  public chatMessages: ChatMessage[] = [];
  public speechBubbles: Map<string, SpeechBubble> = new Map();

  // Configurable server settings (traffic, per-player nick password auth, save protection, anti-cheat)
  public serverSettings: ServerSettings = { ...DEFAULT_SERVER_SETTINGS };
  public authState: ServerAuthState = 'idle';
  public authChallenge: ServerAuthChallenge | null = null;
  public authKickReason: string | null = null;
  /** Optional custom title for the kicked/closed modal (null = default "Подключение отклонено"). */
  public authKickTitle: string | null = null;

  // Host-side per-peer authentication, moderation & persistent save hooks
  private authenticatedPeers: Set<string> = new Set();
  private pendingAuthPeers: Map<string, { name: string; normNick: string; attempts: number }> = new Map();
  private activeNickByPeer: Map<string, string> = new Map();
  public onHostSaveRequested?: (reason: string) => Promise<boolean> | void;
  public onHostTeleportSelf?: (x: number, y: number, targetName: string) => void;
  public onGuestTeleported?: (x: number, y: number, reason?: string) => void;
  public onGuestServerSaveReceived?: (save: ServerPlayerSaveRecord) => void;
  /** Host-authoritative validation hook for gameplay mutations requested by an authenticated guest. */
  public onWorldActionRequest?: (peerId: string, playerName: string, action: string, payload: unknown) => Promise<{ allowed: boolean; reason?: string }> | { allowed: boolean; reason?: string };
  public onWorldDeltaApplied?: (worldState: SyncWorldState) => void;
  public onGuestProfileSync?: (peerId: string, profile: any) => void;
  /** Fired when two players ended up in the driver seat of the same vehicle and the local one must give it up. */
  public onLocalSeatConflict?: (vehicleId: string, otherName: string) => void;
  /** Fired on guest once the full host map snapshot has been received and decoded. */
  public onWorldMapReceived?: (snapshot: WorldMapSnapshot) => void | Promise<void>;

  // Host world snapshot cache & per-peer async map streaming state
  private hostWorldProvider: (() => GameWorld | null) | null = null;
  private hostWorldMapVersion: number = 1;
  private cachedHostMapPayload: (EncodedWorldMapPayload & { version: number }) | null = null;
  private hostMapBuildPromise: Promise<(EncodedWorldMapPayload & { version: number }) | null> | null = null;
  private mapTransferSeq: number = 0;
  private activeMapTransfersToPeers: Set<string> = new Set();
  private incomingMapTransfer: {
    mapSessionId: string;
    encoding: WorldMapEncoding;
    totalChunks: number;
    totalBytes: number;
    chunks: (string | undefined)[];
    receivedCount: number;
  } | null = null;
  private mapFallbackRequestTimer: number | null = null;
  public isWaitingForHostMap: boolean = false;
  public hasReceivedHostMap: boolean = false;
  public mapTransferProgress: { received: number; total: number; totalBytes?: number } | null = null;
  public mapTransferError: string | null = null;

  // Driver-seat arbitration & monotonic sync state
  private localDrivenVehicleId: string | null = null;
  private localSeatEnteredAt: number = 0;
  private lastSyncedInVehicle: boolean = false;
  private lastSyncedVehId: string | null = null;
  private activeRemoteVehIds: Set<string> = new Set();
  private flaggedRemoteVehIds: Set<string> = new Set();
  private localSyncSeq: number = 0;
  private localSessionNonce: string = '';
  private peerSyncSeq: Map<string, { nonce: string; seq: number }> = new Map();
  private peerLastActivityAt: Map<string, number> = new Map();
  private peerIceDisconnectSince: Map<string, number> = new Map();

  // Host/Guest liveness & background heartbeat state
  private hostHandshakeCompleted: boolean = false;
  private hasBroadcastHostLink: boolean = false;
  private lastHostActivityAt: number = 0;
  private connectStartedAt: number = 0;
  private lastHostPingSentAt: number = 0;
  private lastHostReconnectAt: number = 0;
  private hostVisibleProbeDeadlineAt: number = 0;
  private bgNetworkIntervalId: number | null = null;

  private peerAntiCheatMap: Map<string, { lastX: number; lastY: number; lastTime: number; lastCash?: number; violations: number }> = new Map();
  public lastTrafficSync: { trafficEnabled?: boolean; receivedAt?: number; seq?: number; vehicles: SyncTrafficVehicle[]; pedestrians: SyncPedestrian[] } | null = null;
  private trafficSyncSeq: number = 0;
  public lastWorldStateSync: SyncWorldState | null = null;
  private worldRevision: number = 0;

  private listeners: Set<() => void> = new Set();
  private syncTimer: number = 0;
  private worldSyncTimer: number = 0;
  /** Per-vehicle signature of the last parked-vehicle state put on the wire (delta for world_state_sync). */
  private parkedSigById = new Map<string, string>();
  private parkedFullResendAt = 0;
  private forceFullParkedNext = true;
  private pingTimer: number = 0;
  private lastHonkingVehicles: Set<string> = new Set();

  constructor() {
    // Load saved player name or default to a random Russian callsign
    const savedName = localStorage.getItem('m2d_player_nickname');
    if (savedName && savedName.trim()) {
      this.localPlayerName = savedName.trim();
    } else {
      const defaultNames = ['Стритрейсер', 'Шофер', 'Автомеханик', 'Курьер', 'Спецагент', 'Пилот', 'Дальнобойщик', 'Сталкер'];
      const randNum = Math.floor(100 + Math.random() * 900);
      const randName = defaultNames[Math.floor(Math.random() * defaultNames.length)];
      this.localPlayerName = `${randName}_${randNum}`;
    }
  }

  public setPlayerName(name: string) {
    const trimmed = name.trim().slice(0, 20);
    if (!trimmed) return;
    this.localPlayerName = trimmed;
    try {
      localStorage.setItem('m2d_player_nickname', trimmed);
    } catch {}
    this.notify();
  }

  public subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public setHostWorldProvider(provider: (() => GameWorld | null) | null) {
    this.hostWorldProvider = provider;
  }

  public invalidateHostWorldMapCache() {
    this.hostWorldMapVersion++;
    this.cachedHostMapPayload = null;
    this.hostMapBuildPromise = null;
  }

  private notify() {
    this.listeners.forEach((cb) => {
      try {
        cb();
      } catch (err) {
        console.error('[OnlineManager] Listener error:', err);
      }
    });
  }

  public isWebSocketTarget(raw: string): boolean {
    const t = raw.trim().toLowerCase();
    if (!t) return false;
    if (/^(wss?|https?):\/\//.test(t)) return true;
    if (/^localhost(:\d+)?(\/.*)?$/.test(t)) return true;
    if (/^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/.*)?$/.test(t)) return true;
    if (/^[a-z0-9.-]+\.[a-z]{2,}(:\d+)?(\/.*)?$/.test(t)) return true;
    if (/:(\d{2,5})(\/.*)?$/.test(t)) return true;
    return false;
  }

  public parseWebSocketUrl(raw: string): string {
    const t = raw.trim();
    if (/^wss?:\/\//i.test(t)) return t;
    if (/^https:\/\//i.test(t)) return 'wss://' + t.slice(8);
    if (/^http:\/\//i.test(t)) return 'ws://' + t.slice(7);
    const isLocal = /^(localhost|127\.0\.0\.1|0\.0\.0\.0|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(t);
    const pageHttps = typeof window !== 'undefined' && window.location?.protocol === 'https:';
    const scheme = isLocal ? 'ws://' : pageHttps ? 'wss://' : 'ws://';
    return scheme + t;
  }

  /**
   * Sanitizes room code into safe peer ID string, or preserves dedicated WebSocket server addresses.
   */
  public sanitizeRoomCode(code: string): string {
    if (this.isWebSocketTarget(code)) {
      return code.trim().slice(0, 128);
    }
    return code
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/gi, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 24) || 'metro-room';
  }

  /**
   * Internal teardown of the PeerJS / WebSocket transport without resetting the entire room state.
   */
  private destroyPeerOnly() {
    if (this.ws) {
      try {
        this.ws.onopen = null;
        this.ws.onmessage = null;
        this.ws.onerror = null;
        this.ws.onclose = null;
        this.ws.close();
      } catch {}
      this.ws = null;
    }
    if (this.peer && !this.peer.destroyed) {
      try {
        this.peer.destroy();
      } catch {}
    }
    this.peer = null;
    this.fastConnections.forEach((conn) => {
      try {
        conn.close();
      } catch {}
    });
    this.fastConnections.clear();
    this.connections.forEach((conn) => {
      try {
        conn.close();
      } catch {}
    });
    this.connections.clear();
  }

  /**
   * Connect to or create a P2P room or dedicated WebSocket server.
   */
  public async joinOrCreateRoom(
    rawRoomCode: string,
    playerName?: string,
    asHost: boolean = true,
    serverDisplayName?: string,
    initialSettings?: Partial<ServerSettings>
  ) {
    this.leaveRoom();

    if (playerName && playerName.trim()) {
      this.setPlayerName(playerName);
    }

    if (initialSettings) {
      this.serverSettings = { ...DEFAULT_SERVER_SETTINGS, ...initialSettings };
    } else if (!asHost) {
      this.serverSettings = { ...DEFAULT_SERVER_SETTINGS };
    }

    const isWsTarget = !asHost && this.isWebSocketTarget(rawRoomCode);
    const cleanCode = this.sanitizeRoomCode(rawRoomCode);
    this.roomCode = cleanCode;
    this.serverDisplayName = (serverDisplayName || `Сервер ${cleanCode}`).trim();
    this.status = 'connecting';
    this.errorMessage = null;
    this.authKickReason = null;
    this.authKickTitle = null;
    this.authChallenge = null;
    this.authState = asHost ? 'authenticated' : 'idle';
    this.isHost = asHost;
    this.isWsClient = isWsTarget;
    this.activeHostPeerId = isWsTarget ? 'dedicated_host' : `m2d_${cleanCode}_host`;
    this.localSyncSeq = 0;
    this.localSessionNonce = Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
    this.localSeatEnteredAt = 0;
    this.lastSyncedInVehicle = false;
    this.lastSyncedVehId = null;
    this.hostHandshakeCompleted = asHost;
    this.hasBroadcastHostLink = false;
    this.connectStartedAt = Date.now();
    this.lastHostActivityAt = Date.now();
    this.lastHostPingSentAt = 0;
    this.lastHostReconnectAt = 0;
    this.hostVisibleProbeDeadlineAt = 0;
    this.isWaitingForHostMap = !asHost;
    this.hasReceivedHostMap = asHost;
    this.mapTransferProgress = null;
    this.mapTransferError = null;
    this.incomingMapTransfer = null;
    this.startBackgroundNetworkLoop();
    this.notify();

    // Dedicated Node.js WebSocket server connection
    if (isWsTarget) {
      const wsUrl = this.parseWebSocketUrl(rawRoomCode);
      const randomSuffix = Math.random().toString(36).substring(2, 7);
      this.localPeerId = `ws_cli_${randomSuffix}`;
      try {
        const socket = new WebSocket(wsUrl);
        this.ws = socket;

        socket.onopen = () => {
          if (this.ws !== socket) return;
          this.lastHostActivityAt = Date.now();
          this.errorMessage = null;
          try {
            socket.send(
              JSON.stringify({
                type: 'join',
                packetId: this.nextPacketId(),
                peerId: this.localPeerId,
                name: this.localPlayerName,
              } as NetworkPacket)
            );
          } catch {}
          this.addSystemMessage(`Подключение к выделенному серверу ${wsUrl}...`);
          this.notify();
        };

        socket.onmessage = (ev) => {
          if (this.ws !== socket) return;
          try {
            const text = typeof ev.data === 'string' ? ev.data : '';
            if (!text) return;
            const parsed = JSON.parse(text);
            this.handleIncomingPacket(parsed, 'webrtc', this.activeHostPeerId || 'dedicated_host');
          } catch {}
        };

        socket.onerror = () => {
          if (this.ws !== socket) return;
          if (this.status !== 'connected') {
            this.status = 'error';
            this.errorMessage = `Не удалось подключиться к серверу ${wsUrl}`;
            this.stopBackgroundNetworkLoop();
            this.notify();
          }
        };

        socket.onclose = () => {
          if (this.ws !== socket) return;
          this.ws = null;
          if (this.status === 'connected') {
            this.handleServerClosed('Соединение с выделенным сервером потеряно.');
          } else if (this.status === 'connecting') {
            const reason = `Выделенный сервер ${wsUrl} недоступен.`;
            this.status = 'error';
            this.errorMessage = reason;
            this.authState = 'kicked';
            this.authKickReason = reason;
            this.stopBackgroundNetworkLoop();
            this.notify();
          }
        };
      } catch (err: any) {
        this.status = 'error';
        this.errorMessage = err?.message || `Ошибка подключения к ${wsUrl}`;
        this.stopBackgroundNetworkLoop();
        this.notify();
      }
      return;
    }

    // 1. Setup local BroadcastChannel (for instant zero-latency multi-tab connection on same machine)
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        this.broadcastChannel = new BroadcastChannel(`m2d_room_${cleanCode}`);
        this.broadcastChannel.onmessage = (ev) => {
          this.handleIncomingPacket(ev.data, 'broadcast');
        };
      }
    } catch (err) {
      console.warn('[OnlineManager] BroadcastChannel not supported/allowed:', err);
    }

    // 2. Setup PeerJS WebRTC P2P
    const randomSuffix = Math.random().toString(36).substring(2, 7);
    const hostPeerId = `m2d_${cleanCode}_host`;
    const clientPeerId = `m2d_${cleanCode}_cli_${randomSuffix}`;

    this.isHost = asHost;
    const targetPeerId = asHost ? hostPeerId : clientPeerId;
    this.localPeerId = targetPeerId;
    if (asHost) {
      this.activeNickByPeer.set(hostPeerId, normalizeServerNick(this.localPlayerName));
    }

    try {
      // PeerJS cloud broker (debug: 0 suppresses internal console error spam on normal discovery)
      this.peer = new Peer(targetPeerId, {
        debug: 0,
        config: {
          iceServers: buildIceServers()
        }
      });

      this.peer.on('open', (id) => {
        if (this.status === 'disconnected' || this.status === 'error') return;
        this.localPeerId = id;
        this.errorMessage = null;

        if (this.isHost) {
          this.status = 'connected';
          this.hostHandshakeCompleted = true;
          this.authState = 'authenticated';
          this.activeNickByPeer.set(id, normalizeServerNick(this.localPlayerName));
          this.addSystemMessage(`Вы создали комнату «${this.roomCode}» (Хост). Ожидание игроков...`);
        } else {
          // Guest stays in 'connecting' until Host acknowledges join (auth_challenge / auth_result / room_info)
          this.connectStartedAt = Date.now();
          this.connectToPeer(hostPeerId);
          if (this.broadcastChannel) {
            try {
              this.broadcastChannel.postMessage({
                type: 'join',
                packetId: this.nextPacketId(),
                peerId: this.localPeerId,
                name: this.localPlayerName
              } as NetworkPacket);
            } catch {}
          }
          this.addSystemMessage(`Подключение к комнате «${this.roomCode}»...`);
        }

        this.notify();
      });

      // Handle incoming peer connections (Host receives clients)
      this.peer.on('connection', (conn) => {
        if (this.isHost && conn.label === PROBE_CONNECTION_LABEL) {
          this.handleProbeConnection(conn);
          return;
        }
        this.setupConnectionHandlers(conn);
      });

      this.peer.on('error', (err: any) => {
        const errType = err?.type;
        const errMsg = err?.message || String(err);

        // 1. Host ID already taken -> Notify host instead of silently joining someone else's server
        if (errType === 'unavailable-id' && this.isHost) {
          this.status = 'error';
          this.errorMessage = `Код комнаты «${cleanCode}» уже занят другим сервером. Выберите другой код.`;
          this.authState = 'kicked';
          this.authKickReason = this.errorMessage;
          this.stopBackgroundNetworkLoop();
          this.destroyPeerOnly();
          this.notify();
          return;
        }

        // 2. Client could not reach host -> Never hijack as host; report server offline cleanly
        if (errType === 'peer-unavailable') {
          if (!this.isHost && errMsg.includes(hostPeerId)) {
            if (this.hasBroadcastHostLink && (this.hostHandshakeCompleted || this.authChallenge)) {
              return;
            }
            const reason = `Сервер «${cleanCode}» не найден или хост уже завершил сессию.`;
            this.status = 'error';
            this.errorMessage = reason;
            this.authState = 'kicked';
            this.authKickReason = reason;
            this.authKickTitle = 'Сервер недоступен';
            this.authChallenge = null;
            this.stopBackgroundNetworkLoop();
            this.destroyPeerOnly();
            this.notify();
            return;
          }
          return;
        }

        // 3. If local multi-tab BroadcastChannel link with Host is genuinely established, keep running
        if (!this.isHost && this.hasBroadcastHostLink && this.hostHandshakeCompleted) {
          return;
        }

        // 4. Host with active WebRTC connections can survive temporary signaling disconnects
        if (this.isHost && this.connections.size > 0 && (errType === 'network' || errType === 'server-error' || errType === 'socket-error' || errType === 'disconnected')) {
          return;
        }

        // 5. Guest already connected to host over an open WebRTC channel can survive signaling blips
        const hostConn = this.connections.get(hostPeerId);
        if (!this.isHost && this.hostHandshakeCompleted && hostConn?.open && (errType === 'network' || errType === 'server-error' || errType === 'socket-error' || errType === 'disconnected')) {
          return;
        }

        // 6. Otherwise fail cleanly instead of trapping guest in an isolated world
        if (!this.isHost && !this.hostHandshakeCompleted) {
          const reason = `Ошибка подключения к серверу: ${errMsg || errType}`;
          this.status = 'error';
          this.errorMessage = reason;
          this.authState = 'kicked';
          this.authKickReason = reason;
          this.authKickTitle = 'Ошибка подключения';
          this.authChallenge = null;
          this.stopBackgroundNetworkLoop();
          this.destroyPeerOnly();
          this.notify();
          return;
        }

        if (this.connections.size === 0 && !this.hasBroadcastHostLink) {
          this.status = 'error';
          this.errorMessage = `Сетевая ошибка: ${errMsg || errType}`;
          this.notify();
        }
      });

      this.peer.on('disconnected', () => {
        if ((this.status === 'connected' || this.status === 'connecting') && this.peer && !this.peer.destroyed) {
          const now = Date.now();
          if (now - this.lastHostReconnectAt > 2500) {
            this.lastHostReconnectAt = now;
            try {
              this.peer.reconnect();
            } catch {}
          }
        }
      });
    } catch (err: any) {
      if (this.isHost) {
        if (this.broadcastChannel) {
          this.status = 'connected';
          this.hostHandshakeCompleted = true;
          this.addSystemMessage(`Комната «${this.roomCode}» активна в локальном режиме!`);
        } else {
          this.status = 'error';
          this.errorMessage = err.message || 'Ошибка подключения к сети';
          this.stopBackgroundNetworkLoop();
        }
      } else {
        this.status = 'error';
        this.errorMessage = err.message || 'Ошибка подключения к сети';
        this.authState = 'kicked';
        this.authKickReason = this.errorMessage;
        this.stopBackgroundNetworkLoop();
      }
      this.notify();
    }
  }

  private getIceState(conn: DataConnection | undefined): string {
    if (!conn) return 'closed';
    const pc = (conn as unknown as { peerConnection?: RTCPeerConnection }).peerConnection;
    return pc?.iceConnectionState || pc?.connectionState || (conn.open ? 'connected' : 'closed');
  }

  private isConnectionDead(conn: DataConnection | undefined): boolean {
    if (!conn || !conn.open) return true;
    const ice = this.getIceState(conn);
    return ice === 'failed' || ice === 'closed';
  }

  private removePeer(peerId: string, systemMessage?: string, announceLeaveOnHost: boolean = true) {
    if (!peerId) return;
    const player = this.remotePlayers.get(peerId);
    const hadAnyState =
      Boolean(player) ||
      this.connections.has(peerId) ||
      this.fastConnections.has(peerId) ||
      this.authenticatedPeers.has(peerId) ||
      this.pendingAuthPeers.has(peerId) ||
      this.activeNickByPeer.has(peerId);

    const ctrlConn = this.connections.get(peerId);
    if (ctrlConn) {
      this.connections.delete(peerId);
      try { ctrlConn.close(); } catch {}
    }
    const fastConn = this.fastConnections.get(peerId);
    if (fastConn) {
      this.fastConnections.delete(peerId);
      try { fastConn.close(); } catch {}
    }

    this.knownTrafficVehByPeer.delete(peerId);
    this.knownTrafficPedByPeer.delete(peerId);
    this.lastAppliedRemoteDamageAt.delete(peerId);
    this.authenticatedPeers.delete(peerId);
    this.pendingAuthPeers.delete(peerId);
    this.activeNickByPeer.delete(peerId);
    this.peerAntiCheatMap.delete(peerId);
    this.peerLastActivityAt.delete(peerId);
    this.peerSyncSeq.delete(peerId);
    this.peerIceDisconnectSince.delete(peerId);
    this.speechBubbles.delete(peerId);

    Array.from(this.relayThrottleByPair.keys()).forEach((k) => {
      if (k.startsWith(`${peerId}->`) || k.endsWith(`->${peerId}`)) {
        this.relayThrottleByPair.delete(k);
      }
    });

    if (player) {
      this.remotePlayers.delete(peerId);
      this.remotePlayersDirty = true;
    }

    if (this.isHost && announceLeaveOnHost && (player || hadAnyState)) {
      const leaveName = player?.name || 'Игрок';
      this.broadcastPacket({
        type: 'leave',
        packetId: this.nextPacketId(),
        peerId,
        name: leaveName
      });
    }

    if (systemMessage) {
      this.addSystemMessage(systemMessage);
    }
    if (hadAnyState) {
      this.notify();
    }
  }

  private startBackgroundNetworkLoop() {
    this.stopBackgroundNetworkLoop();
    if (typeof window === 'undefined') return;
    this.bgNetworkIntervalId = window.setInterval(() => {
      this.backgroundHeartbeatTick();
    }, 1000);
  }

  private stopBackgroundNetworkLoop() {
    if (this.bgNetworkIntervalId !== null && typeof window !== 'undefined') {
      window.clearInterval(this.bgNetworkIntervalId);
      this.bgNetworkIntervalId = null;
    }
  }

  private backgroundHeartbeatTick() {
    if (this.status !== 'connected' && this.status !== 'connecting') return;
    const now = Date.now();

    // 1. Auto-reconnect PeerJS signaling websocket if dropped
    if (this.peer && !this.peer.destroyed && this.peer.disconnected) {
      if (now - this.lastHostReconnectAt > 3000) {
        this.lastHostReconnectAt = now;
        try { this.peer.reconnect(); } catch {}
      }
    }

    // 2. Guest connection startup timeout & host liveness checks (works even when tab hidden or paused!)
    if (!this.isHost) {
      if (this.status === 'connecting' && !this.hostHandshakeCompleted) {
        const waitingAuthModal =
          this.authState === 'pending_register' || this.authState === 'pending_login';
        if (!waitingAuthModal && this.connectStartedAt > 0 && now - this.connectStartedAt > 12000) {
          const reason = `Сервер «${this.roomCode}» не отвечает. Проверьте код комнаты или статус хоста.`;
          this.leaveRoom();
          this.status = 'error';
          this.errorMessage = reason;
          this.authState = 'kicked';
          this.authKickReason = reason;
          this.authKickTitle = 'Время ожидания истекло';
          this.notify();
          return;
        }
        return;
      }

      if (this.status === 'connected') {
        const hostId = this.activeHostPeerId || `m2d_${this.roomCode}_host`;

        // Send periodic ping even while minimized or paused so Host knows we're alive
        if (now - this.lastHostPingSentAt >= 2000) {
          this.lastHostPingSentAt = now;
          this.sendDirectPacket(
            hostId,
            {
              type: 'ping',
              packetId: this.nextPacketId(),
              peerId: this.localPeerId,
              ts: now,
              lastPingMs: this.hostPingMs ?? undefined
            },
            false
          );
        }

        // Check WebRTC channel health if not using WebSocket / pure BroadcastChannel
        if (!this.ws && !this.hasBroadcastHostLink) {
          const ctrlConn = this.connections.get(hostId);
          if (!ctrlConn || !ctrlConn.open) {
            this.handleServerClosed('Соединение с хостом разорвано.');
            return;
          }
          const ice = this.getIceState(ctrlConn);
          if (ice === 'failed' || ice === 'closed') {
            this.handleServerClosed('Сетевой канал с хостом закрыт.');
            return;
          }
          if (ice === 'disconnected') {
            const since = this.peerIceDisconnectSince.get(hostId) || now;
            this.peerIceDisconnectSince.set(hostId, since);
            if (now - since > 6000) {
              this.handleServerClosed('Потеряна связь с хостом сервера.');
              return;
            }
          } else {
            this.peerIceDisconnectSince.delete(hostId);
          }

          // Recover secondary fast DataChannel if it dropped while ctrl is alive
          const fastConn = this.fastConnections.get(hostId);
          if (fastConn && this.isConnectionDead(fastConn)) {
            this.fastConnections.delete(hostId);
            try { fastConn.close(); } catch {}
            this.connectToPeer(hostId, true);
          }
        }

        // Check tab-resume probe deadline
        if (this.hostVisibleProbeDeadlineAt > 0 && now > this.hostVisibleProbeDeadlineAt) {
          if (now - this.lastHostActivityAt > 4000) {
            this.handleServerClosed('Хост не отвечает после возврата во вкладку. Соединение потеряно.');
            return;
          }
          this.hostVisibleProbeDeadlineAt = 0;
        }

        // General host silence timeout (e.g. host tab crashed / network cut without clean close)
        if (this.lastHostActivityAt > 0 && now - this.lastHostActivityAt > 15000) {
          this.handleServerClosed('Хост перестал отвечать. Соединение с сервером потеряно.');
          return;
        }
      }
      return;
    }

    // 3. Host-side background peer pruning & world keepalive (works even when Host paused or tab hidden!)
    if (this.isHost && this.status === 'connected') {
      const toRemove: { peerId: string; msg?: string }[] = [];

      this.connections.forEach((conn, peerId) => {
        const lastAct = this.peerLastActivityAt.get(peerId) || 0;
        const ice = this.getIceState(conn);
        if (!conn.open || ice === 'failed' || ice === 'closed') {
          const rp = this.remotePlayers.get(peerId);
          toRemove.push({ peerId, msg: rp ? `${rp.name} отключился.` : undefined });
          return;
        }
        if (ice === 'disconnected') {
          const since = this.peerIceDisconnectSince.get(peerId) || now;
          this.peerIceDisconnectSince.set(peerId, since);
          if (now - since > 8000) {
            const rp = this.remotePlayers.get(peerId);
            toRemove.push({ peerId, msg: rp ? `${rp.name} потерял соединение.` : undefined });
            return;
          }
        } else {
          this.peerIceDisconnectSince.delete(peerId);
        }
        if (lastAct > 0 && now - lastAct > 15000) {
          const rp = this.remotePlayers.get(peerId);
          toRemove.push({ peerId, msg: rp ? `${rp.name} вышел по таймауту.` : undefined });
        }
      });

      this.remotePlayers.forEach((p, peerId) => {
        const lastAct = this.peerLastActivityAt.get(peerId) || p.lastUpdated || 0;
        if (now - lastAct > 15000) {
          toRemove.push({ peerId, msg: `${p.name} вышел по таймауту.` });
        }
      });

      // Clean up orphaned activeNickByPeer entries (e.g., pending auth / BroadcastChannel crash)
      this.activeNickByPeer.forEach((_nick, peerId) => {
        if (peerId === this.localPeerId) return;
        const lastAct = this.peerLastActivityAt.get(peerId) || 0;
        if (!this.connections.has(peerId) && !this.remotePlayers.has(peerId) && (lastAct === 0 || now - lastAct > 15000)) {
          toRemove.push({ peerId });
        }
      });

      for (let i = 0; i < toRemove.length; i++) {
        this.removePeer(toRemove[i].peerId, toRemove[i].msg, true);
      }

      // Send lightweight host keepalive sync if lastFullLocalPlayerState exists so guests never falsely time out while Host is paused
      if (this.lastFullLocalPlayerState && (this.remotePlayers.size > 0 || this.connections.size > 0)) {
        if (now - (this.lastFullLocalPlayerState.lastUpdated || 0) >= 2200) {
          this.localSyncSeq++;
          const keepaliveState: RemotePlayerState = {
            ...this.lastFullLocalPlayerState,
            seq: this.localSyncSeq,
            sessionNonce: this.localSessionNonce,
            isHost: true,
            lastUpdated: now
          };
          this.lastFullLocalPlayerState = keepaliveState;
          this.broadcastPacket({
            type: 'sync',
            packetId: this.nextPacketId(),
            peerId: this.localPeerId,
            player: keepaliveState
          });
        }
      }
    }
  }

  /**
   * Called by App.tsx when the browser tab becomes visible again after minimization / switching tabs.
   * Immediately verifies channel liveness and requests/pushes fresh full state instead of lingering in an isolated world.
   */
  public onTabVisible() {
    if (this.status !== 'connected' && this.status !== 'connecting') return;
    const now = Date.now();
    this.forceFullSyncNext = true;

    if (this.peer && !this.peer.destroyed && this.peer.disconnected) {
      try { this.peer.reconnect(); } catch {}
    }

    if (this.isHost) {
      this.backgroundHeartbeatTick();
      return;
    }

    // Guest: if WS closed or WebRTC ctrl channel died while tab was backgrounded, close immediately
    if (this.isWsClient) {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
        this.handleServerClosed('Соединение с выделенным сервером было потеряно.');
        return;
      }
      this.hostVisibleProbeDeadlineAt = now + 4000;
      this.sendDirectPacket(this.activeHostPeerId, {
        type: 'ping',
        packetId: this.nextPacketId(),
        peerId: this.localPeerId,
        ts: now,
        lastPingMs: this.hostPingMs ?? undefined
      });
      return;
    }

    const hostId = this.activeHostPeerId || `m2d_${this.roomCode}_host`;
    if (!this.hasBroadcastHostLink) {
      const ctrlConn = this.connections.get(hostId);
      if (!ctrlConn || this.isConnectionDead(ctrlConn)) {
        this.handleServerClosed('Соединение с хостом было потеряно пока вкладка была неактивна.');
        return;
      }
      // Re-establish fast channel if WebRTC dropped it during tab sleep
      const fastConn = this.fastConnections.get(hostId);
      if (!fastConn || this.isConnectionDead(fastConn)) {
        if (fastConn) {
          this.fastConnections.delete(hostId);
          try { fastConn.close(); } catch {}
        }
        this.connectToPeer(hostId, true);
      }
    }

    // Send immediate ping over reliable channel and require response within 4s if host has been silent
    if (now - this.lastHostActivityAt > 3500) {
      this.hostVisibleProbeDeadlineAt = now + 4000;
    }
    this.sendDirectPacket(hostId, {
      type: 'ping',
      packetId: this.nextPacketId(),
      peerId: this.localPeerId,
      ts: now,
      lastPingMs: this.hostPingMs ?? undefined
    });
  }

  /**
   * Best-effort notification when Host closes or reloads browser tab.
   */
  public notifyHostClosingOnUnload() {
    if (this.status !== 'connected' || !this.localPeerId) return;
    const leavePkt: NetworkPacket = {
      type: 'leave',
      packetId: this.nextPacketId(),
      peerId: this.localPeerId,
      name: this.localPlayerName
    };
    this.broadcastPacket(leavePkt);
  }

  private connectToPeer(targetPeerId: string, fast: boolean = false) {
    if (!this.peer || this.peer.destroyed || targetPeerId === this.localPeerId) return;
    if (fast) {
      const existingFast = this.fastConnections.get(targetPeerId);
      if (existingFast && !this.isConnectionDead(existingFast)) return;
      if (existingFast) {
        this.fastConnections.delete(targetPeerId);
        try { existingFast.close(); } catch {}
      }
    } else {
      const existingCtrl = this.connections.get(targetPeerId);
      if (existingCtrl && !this.isConnectionDead(existingCtrl)) return;
      if (existingCtrl) {
        this.connections.delete(targetPeerId);
        try { existingCtrl.close(); } catch {}
      }
    }

    try {
      const conn = this.peer.connect(targetPeerId, {
        reliable: !fast,
        label: fast ? 'fast' : 'ctrl'
      });
      this.setupConnectionHandlers(conn);
    } catch (err) {
      console.warn('[OnlineManager] Failed to connect to peer:', targetPeerId, err);
    }
  }

  /**
   * Latency probe from the server browser. Answers echo requests and nothing else: the probe is never
   * put into connections / remotePlayers, so players see no join or leave and the catalogue count is unaffected.
   */
  private probeConnections = new Set<DataConnection>();
  private handleProbeConnection(conn: DataConnection) {
    if (this.probeConnections.size >= 8) {
      try { conn.close(); } catch {}
      return;
    }
    this.probeConnections.add(conn);
    const drop = () => {
      window.clearTimeout(killTimer);
      this.probeConnections.delete(conn);
      try { conn.close(); } catch {}
    };
    const killTimer = window.setTimeout(drop, 6000);
    conn.on('data', (data: any) => {
      if (data && data.type === 'probe_ping' && typeof data.ts === 'number') {
        try { conn.send({ type: 'probe_pong', ts: data.ts }); } catch {}
      }
    });
    conn.on('close', drop);
    conn.on('error', drop);
  }

  /** Peer id a host registers under for a room code (same derivation as joinOrCreateRoom). */
  public getHostPeerIdForRoom(rawRoomCode: string): string {
    return `m2d_${this.sanitizeRoomCode(rawRoomCode)}_host`;
  }

  private setupConnectionHandlers(conn: DataConnection) {
    const isFast = conn.label === 'fast';

    conn.on('open', () => {
      if (isFast) {
        this.fastConnections.set(conn.peer, conn);
        return;
      }

      this.connections.set(conn.peer, conn);
      this.peerLastActivityAt.set(conn.peer, Date.now());
      this.peerIceDisconnectSince.delete(conn.peer);

      // Guest initiates handshake with join packet and opens secondary unreliable channel for high-frequency sync
      if (!this.isHost) {
        this.lastHostActivityAt = Date.now();
        conn.send({
          type: 'join',
          packetId: this.nextPacketId(),
          peerId: this.localPeerId,
          name: this.localPlayerName
        } as NetworkPacket);
        this.connectToPeer(conn.peer, true);
      }

      this.notify();
    });

    conn.on('data', (data) => {
      this.handleIncomingPacket(data, 'webrtc', conn.peer);
    });

    conn.on('close', () => {
      if (isFast) {
        if (this.fastConnections.get(conn.peer) === conn) {
          this.fastConnections.delete(conn.peer);
        }
        return;
      }

      const wasActive = this.connections.get(conn.peer) === conn;
      const hostPeerId = this.activeHostPeerId || `m2d_${this.roomCode}_host`;
      const lostHost =
        wasActive &&
        !this.isHost &&
        (this.status === 'connected' || this.status === 'connecting') &&
        conn.peer === hostPeerId &&
        !this.hasBroadcastHostLink;

      if (wasActive) {
        const player = this.remotePlayers.get(conn.peer);
        this.removePeer(conn.peer, player ? `${player.name} вышел из комнаты.` : undefined, this.isHost);
      }
      if (lostHost) {
        this.handleServerClosed();
        return;
      }
    });

    conn.on('error', (err) => {
      console.warn('[OnlineManager] Connection error with', conn.peer, err);
      if (isFast) {
        if (this.fastConnections.get(conn.peer) === conn) {
          this.fastConnections.delete(conn.peer);
        }
        return;
      }
      const wasActive = this.connections.get(conn.peer) === conn;
      const hostPeerId = this.activeHostPeerId || `m2d_${this.roomCode}_host`;
      const lostHost =
        wasActive &&
        !this.isHost &&
        (this.status === 'connected' || this.status === 'connecting') &&
        conn.peer === hostPeerId &&
        !this.hasBroadcastHostLink;

      if (wasActive) {
        const player = this.remotePlayers.get(conn.peer);
        this.removePeer(conn.peer, player ? `${player.name} потерял соединение.` : undefined, this.isHost);
      }
      if (lostHost) {
        this.handleServerClosed('Ошибка сетевого соединения с хостом.');
      }
    });
  }

  private isConnCongested(conn: DataConnection, maxBufferedBytes: number): boolean {
    const dc = (conn as unknown as { dataChannel?: RTCDataChannel }).dataChannel;
    return Boolean(dc && typeof dc.bufferedAmount === 'number' && dc.bufferedAmount > maxBufferedBytes);
  }

  private getFastOrCtrlConn(peerId: string): DataConnection | undefined {
    const fast = this.fastConnections.get(peerId);
    if (fast && fast.open) return fast;
    const ctrl = this.connections.get(peerId);
    return ctrl && ctrl.open ? ctrl : undefined;
  }

  private sendDirectPacket(targetPeerId: string | undefined, packet: NetworkPacket, preferFast: boolean = false) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify(packet));
        return;
      } catch {}
    }
    const conn = targetPeerId
      ? (preferFast ? this.getFastOrCtrlConn(targetPeerId) : this.connections.get(targetPeerId))
      : null;
    if (conn && conn.open) {
      try {
        conn.send(packet);
        return;
      } catch {}
    }
    if (this.broadcastChannel) {
      try {
        this.broadcastChannel.postMessage(packet);
      } catch {}
    }
  }

  private finalizeHostAuthorizePeer(peerId: string, displayName: string, normNick: string, authMode: 'register' | 'login' | 'none') {
    this.pendingAuthPeers.delete(peerId);
    this.authenticatedPeers.add(peerId);
    this.activeNickByPeer.set(peerId, normNick);
    this.peerLastActivityAt.set(peerId, Date.now());
    this.knownTrafficVehByPeer.delete(peerId);
    this.knownTrafficPedByPeer.delete(peerId);
    this.forceFullSyncNext = true;

    this.sendDirectPacket(peerId, {
      type: 'auth_result',
      packetId: this.nextPacketId(),
      success: true,
      mode: authMode,
      authenticatedNick: displayName,
      settings: { ...this.serverSettings },
      targetPeerId: peerId
    });

    const playerList = Array.from(this.remotePlayers.values()).map((p) => ({
      peerId: p.peerId,
      name: p.name
    }));
    playerList.push({ peerId: this.localPeerId, name: this.localPlayerName });

    this.sendDirectPacket(peerId, {
      type: 'room_info',
      packetId: this.nextPacketId(),
      hostPeerId: this.localPeerId,
      players: playerList,
      settings: { ...this.serverSettings },
      targetPeerId: peerId
    });

    this.sendDirectPacket(peerId, {
      type: 'server_settings',
      packetId: this.nextPacketId(),
      settings: { ...this.serverSettings },
      targetPeerId: peerId
    });

    // Push full cached states of Host + existing remote players immediately over reliable channel
    if (this.lastFullLocalPlayerState) {
      this.sendDirectPacket(peerId, {
        type: 'sync',
        packetId: this.nextPacketId(),
        peerId: this.localPeerId,
        player: this.lastFullLocalPlayerState
      });
    }
    this.remotePlayers.forEach((rp) => {
      if (rp.peerId !== peerId) {
        this.sendDirectPacket(peerId, {
          type: 'sync',
          packetId: this.nextPacketId(),
          peerId: rp.peerId,
          player: rp
        });
      }
    });

    // If the host has a server-side saved profile for this nickname, push it directly to the authenticated player
    if (this.serverSettings.savePlayerData !== false) {
      const serverSaves = loadServerPlayerSaves(this.roomCode);
      const savedProfile = serverSaves[normNick];
      if (savedProfile) {
        this.sendDirectPacket(peerId, {
          type: 'player_save_restore',
          packetId: this.nextPacketId(),
          save: savedProfile,
          targetPeerId: peerId
        });
      }
    }

    this.worldSyncTimer = 99;
    this.syncTimer = 99;
    this.forceFullParkedNext = true;
    void this.sendWorldMapToPeer(peerId);
    this.addSystemMessage(
      authMode === 'register'
        ? `${displayName} зарегистрировал аккаунт и вошел в комнату.`
        : `${displayName} вошел в комнату.`
    );
    if (authMode === 'register') {
      void this.onHostSaveRequested?.('account_register');
    }
    this.notify();
  }

  private async getOrBuildHostMapPayload(): Promise<(EncodedWorldMapPayload & { version: number }) | null> {
    if (this.cachedHostMapPayload && this.cachedHostMapPayload.version === this.hostWorldMapVersion) {
      return this.cachedHostMapPayload;
    }
    if (this.hostMapBuildPromise) {
      return this.hostMapBuildPromise;
    }
    const startVersion = this.hostWorldMapVersion;
    this.hostMapBuildPromise = (async () => {
      let world = this.hostWorldProvider ? this.hostWorldProvider() : null;
      if (!world) {
        for (let attempt = 0; attempt < 25; attempt++) {
          await new Promise((r) => setTimeout(r, 100));
          if (!this.isHost || (this.status !== 'connected' && this.status !== 'connecting')) return null;
          world = this.hostWorldProvider ? this.hostWorldProvider() : null;
          if (world) break;
        }
      }
      if (!world) return null;
      const snapshot = extractWorldMapSnapshot(world);
      const encoded = await encodeWorldMapSnapshot(snapshot);
      const result = { ...encoded, version: startVersion };
      if (startVersion === this.hostWorldMapVersion) {
        this.cachedHostMapPayload = result;
      }
      return result;
    })();
    try {
      return await this.hostMapBuildPromise;
    } finally {
      this.hostMapBuildPromise = null;
    }
  }

  private async sendWorldMapToPeer(peerId: string): Promise<void> {
    if (!this.isHost || !peerId) return;
    if (this.activeMapTransfersToPeers.has(peerId)) return;
    this.activeMapTransfersToPeers.add(peerId);
    try {
      const payload = await this.getOrBuildHostMapPayload();
      if (!payload) return;

      const isPeerReachable = () => {
        if (!this.isHost || (this.status !== 'connected' && this.status !== 'connecting')) return false;
        if (!this.authenticatedPeers.has(peerId)) return false;
        const conn = this.connections.get(peerId);
        if (conn && conn.open) return true;
        return Boolean(this.broadcastChannel);
      };

      if (!isPeerReachable()) return;

      const mapSessionId = `map_${this.shortPeerTag}_${payload.version}_${++this.mapTransferSeq}`;
      this.sendDirectPacket(peerId, {
        type: 'world_map_meta',
        packetId: this.nextPacketId(),
        mapSessionId,
        encoding: payload.encoding,
        totalChunks: payload.chunks.length,
        totalBytes: payload.totalBytes,
        worldWidth: payload.worldWidth,
        worldHeight: payload.worldHeight,
        targetPeerId: peerId
      });

      for (let i = 0; i < payload.chunks.length; i++) {
        if (!isPeerReachable()) return;
        const conn = this.connections.get(peerId);
        if (conn && conn.open) {
          let waitTries = 0;
          while (conn.open && this.isConnCongested(conn, 262144) && waitTries < 240) {
            waitTries++;
            await new Promise((r) => setTimeout(r, 25));
          }
          if (!isPeerReachable()) return;
        }

        this.sendDirectPacket(peerId, {
          type: 'world_map_chunk',
          packetId: this.nextPacketId(),
          mapSessionId,
          index: i,
          data: payload.chunks[i],
          targetPeerId: peerId
        });

        if (conn && conn.open && (i & 3) === 3) {
          await new Promise((r) => setTimeout(r, 4));
        }
      }
    } catch (err) {
      console.warn('[OnlineManager] Failed to stream host map to peer:', peerId, err);
    } finally {
      this.activeMapTransfersToPeers.delete(peerId);
    }
  }

  /**
   * Exports all persistent host-side server data (password accounts, bans, mutes, player saves)
   * for storage in Supabase / local DB.
   */
  public exportServerState(targetRoomCode?: string): ServerPersistentState {
    const code = this.sanitizeRoomCode(targetRoomCode || this.roomCode);
    return {
      roomCode: code,
      accounts: loadServerAccounts(code),
      bans: loadServerBans(code),
      mutes: loadServerMutes(code),
      playerSaves: loadServerPlayerSaves(code)
    };
  }

  /**
   * Imports persisted server data (from Supabase) into host storage before starting the server.
   */
  public importServerState(roomCode: string, state: Partial<ServerPersistentState>) {
    const code = this.sanitizeRoomCode(roomCode);
    if (!code) return;
    if (state.accounts && typeof state.accounts === 'object') {
      saveServerAccounts(code, state.accounts);
    }
    if (state.bans && typeof state.bans === 'object') {
      saveServerBans(code, state.bans);
    }
    if (state.mutes && typeof state.mutes === 'object') {
      saveServerMutes(code, state.mutes);
    }
    if (state.playerSaves && typeof state.playerSaves === 'object') {
      saveServerPlayerSaves(code, state.playerSaves);
    }
  }

  /**
   * Guest uploads compact profile snapshot to the host so the server DB retains all players' progress.
   */
  public uploadLocalServerSave(save: Omit<ServerPlayerSaveRecord, 'normNick' | 'updatedAt'>) {
    if (this.isHost || this.status !== 'connected' || this.authState !== 'authenticated') return;
    if (this.serverSettings.savePlayerData === false) return;
    const normNick = normalizeServerNick(save.nickname || this.localPlayerName);
    if (!normNick) return;
    const fullSave: ServerPlayerSaveRecord = {
      ...save,
      nickname: (save.nickname || this.localPlayerName).trim().slice(0, 24),
      normNick,
      updatedAt: Date.now()
    };
    const hostPeerId = `m2d_${this.roomCode}_host`;
    this.sendDirectPacket(hostPeerId, {
      type: 'player_save_upload',
      packetId: this.nextPacketId(),
      peerId: this.localPeerId,
      nickname: fullSave.nickname,
      save: fullSave
    });
  }

  /**
   * Broadcasts a server-wide system announcement from the host.
   */
  public broadcastSystemMessage(text: string) {
    const message: ChatMessage = {
      id: `sys_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      senderPeerId: 'system',
      senderName: 'СЕРВЕР',
      text,
      timestamp: Date.now(),
      isSystem: true
    };
    this.chatMessages.push(message);
    if (this.chatMessages.length > 100) {
      this.chatMessages.shift();
    }
    this.broadcastPacket({
      type: 'chat',
      packetId: this.nextPacketId(),
      message
    });
    this.notify();
  }

  private findOnlineRemoteByQuery(query: string): RemotePlayerState | null {
    const q = normalizeServerNick(query);
    if (!q) return null;
    const players = Array.from(this.remotePlayers.values());
    const exact = players.find((p) => normalizeServerNick(p.name) === q || p.peerId === query);
    if (exact) return exact;
    const prefixMatches = players.filter((p) => normalizeServerNick(p.name).startsWith(q));
    if (prefixMatches.length === 1) return prefixMatches[0];
    const subMatches = players.filter((p) => normalizeServerNick(p.name).includes(q));
    if (subMatches.length === 1) return subMatches[0];
    return null;
  }

  private disconnectPeerWithReason(peerId: string, reason: string) {
    this.sendDirectPacket(peerId, {
      type: 'kick',
      packetId: this.nextPacketId(),
      reason,
      targetPeerId: peerId
    });
    const ctrlConn = this.connections.get(peerId);
    this.connections.delete(peerId);
    this.removePeer(peerId, undefined, true);
    if (ctrlConn) {
      setTimeout(() => {
        try { ctrlConn.close(); } catch {}
      }, 220);
    }
  }

  public kickPlayer(nickQuery: string, reason = 'Кикнут хостом сервера'): boolean {
    if (!this.isHost) {
      this.addSystemMessage('Команда доступна только хосту сервера.');
      return false;
    }
    const target = this.findOnlineRemoteByQuery(nickQuery);
    if (!target) {
      this.addSystemMessage(`Игрок «${nickQuery}» не найден в сети.`);
      return false;
    }
    const cleanReason = reason.trim() || 'Кикнут хостом сервера';
    this.disconnectPeerWithReason(target.peerId, `Вы были кикнуты с сервера. Причина: ${cleanReason}`);
    this.broadcastSystemMessage(`${target.name} кикнут хостом (${cleanReason}).`);
    return true;
  }

  public banPlayer(nickQuery: string, reason = 'Нарушение правил сервера'): boolean {
    if (!this.isHost) {
      this.addSystemMessage('Команда доступна только хосту сервера.');
      return false;
    }
    const targetOnline = this.findOnlineRemoteByQuery(nickQuery);
    const displayName = (targetOnline?.name || nickQuery).trim().slice(0, 24);
    const normNick = normalizeServerNick(displayName);
    if (!normNick) return false;
    if (normNick === normalizeServerNick(this.localPlayerName)) {
      this.addSystemMessage('Нельзя забанить самого себя (хоста).');
      return false;
    }
    const cleanReason = reason.trim() || 'Нарушение правил сервера';
    const bans = loadServerBans(this.roomCode);
    bans[normNick] = {
      nickname: displayName,
      normNick,
      reason: cleanReason,
      bannedAt: Date.now(),
      bannedBy: this.localPlayerName
    };
    saveServerBans(this.roomCode, bans);

    if (targetOnline) {
      this.disconnectPeerWithReason(
        targetOnline.peerId,
        `Вы забанены на этом сервере. Причина: ${cleanReason}`
      );
    }
    this.broadcastSystemMessage(`${displayName} забанен на сервере (${cleanReason}).`);
    void this.onHostSaveRequested?.('ban');
    return true;
  }

  public unbanPlayer(nickQuery: string): boolean {
    if (!this.isHost) {
      this.addSystemMessage('Команда доступна только хосту сервера.');
      return false;
    }
    const norm = normalizeServerNick(nickQuery);
    const bans = loadServerBans(this.roomCode);
    const matchKey = Object.keys(bans).find((k) => k === norm || k.includes(norm));
    if (!matchKey) {
      this.addSystemMessage(`Игрок «${nickQuery}» не найден в списке банов.`);
      return false;
    }
    const removed = bans[matchKey];
    delete bans[matchKey];
    saveServerBans(this.roomCode, bans);
    this.broadcastSystemMessage(`${removed.nickname} разбанен хостом.`);
    void this.onHostSaveRequested?.('unban');
    return true;
  }

  public mutePlayer(nickQuery: string, reason = 'Нарушение правил чата'): boolean {
    if (!this.isHost) {
      this.addSystemMessage('Команда доступна только хосту сервера.');
      return false;
    }
    const targetOnline = this.findOnlineRemoteByQuery(nickQuery);
    const displayName = (targetOnline?.name || nickQuery).trim().slice(0, 24);
    const normNick = normalizeServerNick(displayName);
    if (!normNick || normNick === normalizeServerNick(this.localPlayerName)) {
      this.addSystemMessage('Нельзя замутить самого себя.');
      return false;
    }
    const cleanReason = reason.trim() || 'Нарушение правил чата';
    const mutes = loadServerMutes(this.roomCode);
    mutes[normNick] = {
      nickname: displayName,
      normNick,
      reason: cleanReason,
      mutedAt: Date.now()
    };
    saveServerMutes(this.roomCode, mutes);
    this.broadcastSystemMessage(`${displayName} получил мут в чате (${cleanReason}).`);
    void this.onHostSaveRequested?.('mute');
    return true;
  }

  public unmutePlayer(nickQuery: string): boolean {
    if (!this.isHost) {
      this.addSystemMessage('Команда доступна только хосту сервера.');
      return false;
    }
    const norm = normalizeServerNick(nickQuery);
    const mutes = loadServerMutes(this.roomCode);
    const matchKey = Object.keys(mutes).find((k) => k === norm || k.includes(norm));
    if (!matchKey) {
      this.addSystemMessage(`Игрок «${nickQuery}» не находится в муте.`);
      return false;
    }
    const removed = mutes[matchKey];
    delete mutes[matchKey];
    saveServerMutes(this.roomCode, mutes);
    this.broadcastSystemMessage(`С игрока ${removed.nickname} снят мут.`);
    void this.onHostSaveRequested?.('unmute');
    return true;
  }

  public resetPlayerPassword(nickQuery: string): boolean {
    if (!this.isHost) {
      this.addSystemMessage('Команда доступна только хосту сервера.');
      return false;
    }
    const norm = normalizeServerNick(nickQuery);
    const accounts = loadServerAccounts(this.roomCode);
    const matchKey = Object.keys(accounts).find((k) => k === norm);
    if (!matchKey) {
      this.addSystemMessage(`Зарегистрированный аккаунт «${nickQuery}» не найден.`);
      return false;
    }
    const name = accounts[matchKey].displayName;
    delete accounts[matchKey];
    saveServerAccounts(this.roomCode, accounts);
    this.addSystemMessage(`Пароль аккаунта «${name}» сброшен. При следующем входе игрок сможет задать новый пароль.`);
    void this.onHostSaveRequested?.('resetpass');
    return true;
  }

  public getServerBans(): ServerBanRecord[] {
    if (!this.roomCode) return [];
    return Object.values(loadServerBans(this.roomCode)).sort((a, b) => b.bannedAt - a.bannedAt);
  }

  private executeChatCommand(rawText: string) {
    const body = rawText.slice(1).trim();
    if (!body) return;
    const parts = body.split(/\s+/);
    const cmd = parts[0].toLowerCase();
    const arg1 = parts[1] || '';
    const restAfterArg1 = parts.slice(2).join(' ').trim();
    const allArgs = parts.slice(1).join(' ').trim();

    if (cmd === 'help' || cmd === '?') {
      this.addSystemMessage('Общие команды: /players (список игроков), /help (справка)');
      if (this.isHost) {
        this.addSystemMessage(
          'Команды хоста: /kick <ник> [причина], /ban <ник> [причина], /unban <ник>, /bans, /mute <ник> [причина], /unmute <ник>, /tp <ник>, /tphere <ник>, /say <текст>, /resetpass <ник>, /save'
        );
      }
      return;
    }

    if (cmd === 'players' || cmd === 'online' || cmd === 'list') {
      const remotes = this.getRemotePlayersArray();
      const names = [
        `${this.localPlayerName}${this.isHost ? ' (Хост)' : ' (Вы)'}`,
        ...remotes.map((p) => `${p.name}${p.isInVehicle ? ' [авто]' : ''}`)
      ];
      this.addSystemMessage(`Игроки онлайн (${names.length}): ${names.join(', ')}`);
      return;
    }

    if (!this.isHost) {
      this.addSystemMessage(`Команда /${cmd} доступна только хосту сервера. Введите /help для списка команд.`);
      return;
    }

    switch (cmd) {
      case 'kick': {
        if (!arg1) {
          this.addSystemMessage('Использование: /kick <ник> [причина]');
          return;
        }
        this.kickPlayer(arg1, restAfterArg1 || 'Кикнут хостом сервера');
        return;
      }
      case 'ban': {
        if (!arg1) {
          this.addSystemMessage('Использование: /ban <ник> [причина]');
          return;
        }
        this.banPlayer(arg1, restAfterArg1 || 'Нарушение правил сервера');
        return;
      }
      case 'unban': {
        if (!arg1) {
          this.addSystemMessage('Использование: /unban <ник>');
          return;
        }
        this.unbanPlayer(arg1);
        return;
      }
      case 'bans':
      case 'banlist': {
        const list = this.getServerBans();
        if (list.length === 0) {
          this.addSystemMessage('Список банов пуст.');
        } else {
          const summary = list.map((b) => `${b.nickname} (${b.reason})`).join('; ');
          this.addSystemMessage(`Забаненные игроки (${list.length}): ${summary}`);
        }
        return;
      }
      case 'mute': {
        if (!arg1) {
          this.addSystemMessage('Использование: /mute <ник> [причина]');
          return;
        }
        this.mutePlayer(arg1, restAfterArg1 || 'Нарушение правил чата');
        return;
      }
      case 'unmute': {
        if (!arg1) {
          this.addSystemMessage('Использование: /unmute <ник>');
          return;
        }
        this.unmutePlayer(arg1);
        return;
      }
      case 'tp': {
        if (!arg1) {
          this.addSystemMessage('Использование: /tp <ник>');
          return;
        }
        const target = this.findOnlineRemoteByQuery(arg1);
        if (!target) {
          this.addSystemMessage(`Игрок «${arg1}» не найден в сети.`);
          return;
        }
        if (this.onHostTeleportSelf) {
          this.onHostTeleportSelf(target.x, target.y, target.name);
          this.addSystemMessage(`Вы телепортировались к игроку ${target.name}.`);
        } else {
          this.addSystemMessage('Телепортация недоступна в текущем состоянии.');
        }
        return;
      }
      case 'tphere': {
        if (!arg1) {
          this.addSystemMessage('Использование: /tphere <ник>');
          return;
        }
        const target = this.findOnlineRemoteByQuery(arg1);
        if (!target) {
          this.addSystemMessage(`Игрок «${arg1}» не найден в сети.`);
          return;
        }
        if (this.lastLocalHostPos) {
          this.sendDirectPacket(target.peerId, {
            type: 'teleport',
            packetId: this.nextPacketId(),
            x: this.lastLocalHostPos.x + 36,
            y: this.lastLocalHostPos.y,
            reason: `Хост ${this.localPlayerName} телепортировал вас к себе.`,
            targetPeerId: target.peerId
          });
          this.broadcastSystemMessage(`Хост телепортировал игрока ${target.name} к себе.`);
        } else {
          this.addSystemMessage('Не удалось определить координаты хоста.');
        }
        return;
      }
      case 'say':
      case 'bc':
      case 'announce': {
        if (!allArgs) {
          this.addSystemMessage('Использование: /say <сообщение>');
          return;
        }
        this.broadcastSystemMessage(`[Объявление] ${allArgs}`);
        return;
      }
      case 'resetpass': {
        if (!arg1) {
          this.addSystemMessage('Использование: /resetpass <ник>');
          return;
        }
        this.resetPlayerPassword(arg1);
        return;
      }
      case 'save': {
        if (!this.onHostSaveRequested) {
          this.addSystemMessage('Сохранение сервера недоступно в этой сессии.');
          return;
        }
        this.addSystemMessage('Сохранение сервера, аккаунтов, банов и профилей игроков в БД...');
        Promise.resolve(this.onHostSaveRequested('manual_command')).then((ok) => {
          if (ok) {
            this.addSystemMessage('Сервер успешно сохранён в базу данных.');
          } else {
            this.addSystemMessage('Сервер сохранён локально (войдите в Google для облачной БД).');
          }
        });
        return;
      }
      default: {
        this.addSystemMessage(`Неизвестная команда /${cmd}. Введите /help для списка команд.`);
        return;
      }
    }
  }

  /**
   * Client submits personal account password (register or login) to the host.
   */
  public submitServerAuth(password: string) {
    if (this.isHost || !this.authChallenge) return;
    const trimmed = password.trim();
    if (trimmed.length < 4) {
      this.authChallenge = {
        ...this.authChallenge,
        error: 'Пароль должен содержать минимум 4 символа.',
        submitting: false
      };
      this.notify();
      return;
    }
    this.authChallenge = {
      ...this.authChallenge,
      error: undefined,
      submitting: true
    };
    this.notify();

    const packet: NetworkPacket = {
      type: 'auth_submit',
      packetId: this.nextPacketId(),
      peerId: this.localPeerId,
      mode: this.authChallenge.mode,
      nickname: this.authChallenge.nickname,
      password: trimmed
    };

    const hostPeerId = `m2d_${this.roomCode}_host`;
    this.sendDirectPacket(hostPeerId, packet);
  }

  public clearAuthKick() {
    this.authKickReason = null;
    this.authKickTitle = null;
    if (this.authState === 'kicked') {
      this.authState = 'idle';
    }
    this.notify();
  }

  /**
   * The host is the server: once it is gone nobody sends world state, traffic or saves any more.
   * A guest therefore leaves the room and gets the "server closed" screen instead of playing on
   * in a stale copy of the world.
   */
  private handleServerClosed(reason: string = 'Хост закрыл сервер. Соединение потеряно.') {
    if (this.isHost || (this.status !== 'connected' && this.status !== 'connecting')) return;
    this.leaveRoom();
    this.authState = 'kicked';
    this.authKickReason = reason;
    this.authKickTitle = 'Сервер закрыт';
    this.notify();
  }

  private nextPacketId(): string {
    this.packetCounter++;
    return `${this.shortPeerTag}_${this.packetCounter}`;
  }

  /**
   * Broadcast packet across reliable WebRTC peer connections, WebSocket server, and local BroadcastChannel.
   */
  public broadcastPacket(packet: NetworkPacket) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify(packet));
      } catch (err) {
        console.warn('[OnlineManager] WebSocket send error:', err);
      }
      return;
    }

    // Send over BroadcastChannel
    if (this.broadcastChannel) {
      try {
        this.broadcastChannel.postMessage(packet);
      } catch (err) {
        console.warn('[OnlineManager] BroadcastChannel post error:', err);
      }
    }

    // Send to reliable WebRTC connections
    this.connections.forEach((conn) => {
      if (conn.open) {
        try {
          conn.send(packet);
        } catch (err) {
          console.warn('[OnlineManager] Send error to', conn.peer, err);
        }
      }
    });
  }

  /**
   * Broadcast high-frequency state over unordered fast DataChannels or WebSocket (with backpressure guard).
   */
  public broadcastFastPacket(packet: NetworkPacket, maxBufferedBytes: number = 65536) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      if (this.ws.bufferedAmount <= maxBufferedBytes) {
        try {
          this.ws.send(JSON.stringify(packet));
        } catch {}
      }
      return;
    }

    if (this.broadcastChannel) {
      try {
        this.broadcastChannel.postMessage(packet);
      } catch {}
    }

    this.connections.forEach((ctrlConn, peerId) => {
      const conn = this.fastConnections.get(peerId);
      const sendConn = conn && conn.open ? conn : ctrlConn;
      if (sendConn && sendConn.open && !this.isConnCongested(sendConn, maxBufferedBytes)) {
        try {
          sendConn.send(packet);
        } catch {}
      }
    });
  }

  /**
   * Process incoming packet from WebRTC or BroadcastChannel with deduplication.
   */
  private handleIncomingPacket(data: any, source: 'webrtc' | 'broadcast', senderPeerId?: string) {
    if (!data || typeof data !== 'object' || !data.type || !data.packetId) return;
    const packet = data as NetworkPacket;

    // Ignore self packets
    if ('peerId' in packet && packet.peerId === this.localPeerId) return;

    // Deduplicate packets (skip allocation churn for high-rate ping/pong)
    if (packet.type !== 'ping' && packet.type !== 'pong') {
      if (this.recentPacketIds.has(packet.packetId)) return;
      this.recentPacketIds.add(packet.packetId);
      if (this.recentPacketIds.size > 300) {
        const first = this.recentPacketIds.values().next().value;
        if (first) this.recentPacketIds.delete(first);
      }
    }

    // Ignore targeted packets addressed to a different peer
    if ('targetPeerId' in packet && packet.targetPeerId && packet.targetPeerId !== this.localPeerId) {
      return;
    }

    const effectiveSenderId = senderPeerId || ('peerId' in packet ? packet.peerId : undefined);
    const nowRecv = Date.now();

    // Update liveness timestamps immediately on any valid packet
    if (this.isHost) {
      if (effectiveSenderId && effectiveSenderId !== this.localPeerId) {
        this.peerLastActivityAt.set(effectiveSenderId, nowRecv);
      }
    } else {
      const hostPeerId = this.activeHostPeerId || `m2d_${this.roomCode}_host`;
      const isFromHost =
        effectiveSenderId === hostPeerId ||
        packet.type === 'room_info' ||
        packet.type === 'auth_challenge' ||
        packet.type === 'auth_result' ||
        packet.type === 'server_settings' ||
        packet.type === 'traffic_sync' ||
        packet.type === 'world_state_sync' ||
        packet.type === 'world_map_meta' ||
        packet.type === 'world_map_chunk' ||
        packet.type === 'pong' ||
        packet.type === 'kick' ||
        packet.type === 'player_save_restore';
      if (isFromHost) {
        this.lastHostActivityAt = nowRecv;
        // The remote-player timeout in update() reads this map for the host too
        this.peerLastActivityAt.set(hostPeerId, nowRecv);
        this.hostVisibleProbeDeadlineAt = 0;
        if (source === 'broadcast') {
          this.hasBroadcastHostLink = true;
        }
      }
    }

    // Host: if a previously timed-out/kicked peer wakes up (e.g., from background tab sleep) and sends sync/ping, reject cleanly
    if (
      this.isHost &&
      effectiveSenderId &&
      effectiveSenderId !== this.localPeerId &&
      (packet.type === 'sync' || packet.type === 'ping') &&
      !this.activeNickByPeer.has(effectiveSenderId)
    ) {
      this.disconnectPeerWithReason(
        effectiveSenderId,
        'Соединение с сервером истекло из-за долгой неактивности. Переподключитесь.'
      );
      return;
    }

    // Host firewall: block & do NOT relay any gameplay packets from peers that haven't completed auth
    if (
      this.isHost &&
      effectiveSenderId &&
      packet.type !== 'join' &&
      packet.type !== 'auth_submit' &&
      packet.type !== 'leave' &&
      packet.type !== 'ping'
    ) {
      if (this.serverSettings.passwordRequired && !this.authenticatedPeers.has(effectiveSenderId)) {
        return;
      }
    }

    // Host relay: relay authenticated non-auth/non-admin packets to other authenticated clients (star topology)
    if (
      this.isHost &&
      source === 'webrtc' &&
      senderPeerId &&
      packet.type !== 'auth_submit' &&
      packet.type !== 'auth_challenge' &&
      packet.type !== 'auth_result' &&
      packet.type !== 'join' &&
      packet.type !== 'kick' &&
      packet.type !== 'teleport' &&
      packet.type !== 'player_save_upload' &&
      packet.type !== 'player_save_restore' &&
      packet.type !== 'world_map_meta' &&
      packet.type !== 'world_map_chunk' &&
      packet.type !== 'world_map_request' &&
      packet.type !== 'ping' &&
      packet.type !== 'pong'
    ) {
      // Drop chat packets from muted players before relaying to others
      if (packet.type === 'chat') {
        const senderNorm = this.activeNickByPeer.get(senderPeerId);
        if (senderNorm) {
          const mutes = loadServerMutes(this.roomCode);
          if (mutes[senderNorm]) {
            this.sendDirectPacket(senderPeerId, {
              type: 'chat',
              packetId: this.nextPacketId(),
              message: {
                id: `mute_warn_${Date.now()}`,
                senderPeerId: 'system',
                senderName: 'СЕРВЕР',
                text: `Вы не можете писать в чат (мут: ${mutes[senderNorm].reason}).`,
                timestamp: Date.now(),
                isSystem: true
              }
            });
            return;
          }
        }
      }

      const isSyncPacket = packet.type === 'sync';
      const senderState = isSyncPacket ? packet.player : null;
      const prevRelayState = senderState ? this.remotePlayers.get(senderState.peerId) : undefined;
      const isStateTransition = Boolean(
        senderState &&
        (!prevRelayState ||
          prevRelayState.isInVehicle !== senderState.isInVehicle ||
          prevRelayState.currentVehicleId !== senderState.currentVehicleId ||
          prevRelayState.insideBusId !== senderState.insideBusId)
      );
      const mustRelayReliable = Boolean(
        isSyncPacket &&
        (Boolean((senderState as any)?.skinColor) ||
          Boolean(senderState?.vehicleState?.damage) ||
          isStateTransition)
      );
      const nowRelay = isSyncPacket ? Date.now() : 0;

      this.connections.forEach((ctrlConn, peer) => {
        if (peer === senderPeerId || !ctrlConn.open) return;
        if (this.serverSettings.passwordRequired && !this.authenticatedPeers.has(peer)) return;

        if (isSyncPacket) {
          if (!mustRelayReliable && senderState) {
            const targetRp = this.remotePlayers.get(peer);
            if (targetRp) {
              const dx = senderState.x - targetRp.x;
              const dy = senderState.y - targetRp.y;
              if (dx * dx + dy * dy > 4500 * 4500) {
                const pairKey = `${senderPeerId}->${peer}`;
                const lastT = this.relayThrottleByPair.get(pairKey) || 0;
                if (nowRelay - lastT < 250) return;
                this.relayThrottleByPair.set(pairKey, nowRelay);
              }
            }
          }

          const sendConn = mustRelayReliable ? ctrlConn : this.getFastOrCtrlConn(peer);
          if (!sendConn || !sendConn.open) return;
          if (!mustRelayReliable && this.isConnCongested(sendConn, 65536)) return;
          try {
            sendConn.send(packet);
          } catch {}
          return;
        }

        try {
          ctrlConn.send(packet);
        } catch {}
      });
    }

    switch (packet.type) {
      case 'profile_sync': {
        if (this.isHost) {
          if (!effectiveSenderId || effectiveSenderId !== packet.peerId) break;
          break;
        } else if ((!packet.targetPeerId || packet.targetPeerId === this.localPeerId) && packet.peerId === this.localPeerId) {
          this.onGuestProfileSync?.(packet.peerId, packet.profile);
        }
        break;
      }

      case 'world_action_request': {
        if (!this.isHost) break;
        if (!effectiveSenderId || effectiveSenderId !== packet.peerId) break;
        if (this.serverSettings.passwordRequired && !this.authenticatedPeers.has(packet.peerId)) break;
        const peerName = this.activeNickByPeer.get(packet.peerId) ||
          this.remotePlayers.get(packet.peerId)?.name ||
          'Игрок';
        Promise.resolve(this.onWorldActionRequest?.(packet.peerId, peerName, packet.action, packet.payload))
          .then((res) => {
            const outcome = res || { allowed: false, reason: 'Хост отклонил действие.' };
            this.worldRevision++;
            this.sendDirectPacket(packet.peerId, {
              type: 'world_action_result',
              packetId: this.nextPacketId(),
              success: outcome.allowed,
              reason: outcome.reason,
              revision: outcome.allowed ? this.worldRevision : undefined,
              targetPeerId: packet.peerId
            });
          })
          .catch(() => {
            this.sendDirectPacket(packet.peerId, {
              type: 'world_action_result',
              packetId: this.nextPacketId(),
              success: false,
              reason: 'Хост отклонил действие.',
              targetPeerId: packet.peerId
            });
          });
        break;
      }

      case 'world_action_result': {
        if (packet.targetPeerId && packet.targetPeerId !== this.localPeerId) break;
        this.notify();
        break;
      }

      case 'world_delta': {
        if (this.isHost) break;
        this.lastWorldStateSync = { ...this.lastWorldStateSync, ...packet.worldState, updatedAt: Date.now(), revision: packet.revision };
        this.onWorldDeltaApplied?.(this.lastWorldStateSync);
        this.notify();
        break;
      }

      case 'join': {
        if (!this.isHost) break;
        const peerId = effectiveSenderId || packet.peerId;
        const displayName = (packet.name || 'Игрок').trim().slice(0, 24) || 'Игрок';
        const normNick = normalizeServerNick(displayName);
        this.peerLastActivityAt.set(peerId, nowRecv);

        // Enforce persistent server ban list BEFORE auth
        const bans = loadServerBans(this.roomCode);
        const banRecord = bans[normNick];
        if (banRecord) {
          this.sendDirectPacket(peerId, {
            type: 'auth_result',
            packetId: this.nextPacketId(),
            success: false,
            retryable: false,
            reason: `Вы забанены на этом сервере. Причина: ${banRecord.reason}`,
            targetPeerId: peerId
          });
          const conn = this.connections.get(peerId);
          if (conn) setTimeout(() => { try { conn.close(); } catch {} }, 180);
          return;
        }

        // Purge any stale/disconnected peer entries before checking duplicate online nicknames
        const stalePeersToPrune: string[] = [];
        this.activeNickByPeer.forEach((_activeNorm, existingPeer) => {
          if (existingPeer === this.localPeerId || existingPeer === peerId) return;
          const existingConn = this.connections.get(existingPeer);
          const lastAct = this.peerLastActivityAt.get(existingPeer) || 0;
          const connDead = existingConn ? this.isConnectionDead(existingConn) : true;
          const broadcastRecent = !existingConn && lastAct > 0 && nowRecv - lastAct < 12000 && this.remotePlayers.has(existingPeer);
          if (connDead && !broadcastRecent) {
            stalePeersToPrune.push(existingPeer);
          } else if (lastAct > 0 && nowRecv - lastAct > 15000) {
            stalePeersToPrune.push(existingPeer);
          }
        });
        for (let i = 0; i < stalePeersToPrune.length; i++) {
          this.removePeer(stalePeersToPrune[i], undefined, true);
        }

        // Idempotent handling when same peerId sends join twice (e.g. BroadcastChannel + PeerJS on localhost)
        const existingPending = this.pendingAuthPeers.get(peerId);
        if (existingPending && existingPending.normNick === normNick) {
          const accounts = loadServerAccounts(this.roomCode);
          const mode: 'register' | 'login' = accounts[normNick] ? 'login' : 'register';
          this.sendDirectPacket(peerId, {
            type: 'auth_challenge',
            packetId: this.nextPacketId(),
            mode,
            roomCode: this.roomCode,
            serverName: this.serverDisplayName || `Сервер ${this.roomCode}`,
            nickname: displayName,
            targetPeerId: peerId
          });
          return;
        }
        if (this.authenticatedPeers.has(peerId) && this.activeNickByPeer.get(peerId) === normNick) {
          this.sendDirectPacket(peerId, {
            type: 'auth_result',
            packetId: this.nextPacketId(),
            success: true,
            mode: 'none',
            authenticatedNick: displayName,
            settings: { ...this.serverSettings },
            targetPeerId: peerId
          });
          const playerList = Array.from(this.remotePlayers.values()).map((p) => ({
            peerId: p.peerId,
            name: p.name
          }));
          playerList.push({ peerId: this.localPeerId, name: this.localPlayerName });
          this.sendDirectPacket(peerId, {
            type: 'room_info',
            packetId: this.nextPacketId(),
            hostPeerId: this.localPeerId,
            players: playerList,
            settings: { ...this.serverSettings },
            targetPeerId: peerId
          });
          return;
        }

        // Reject if another genuinely active connected player (or the host) is already online with this nickname
        let duplicateOnline = false;
        this.activeNickByPeer.forEach((activeNorm, existingPeer) => {
          if (existingPeer !== peerId && activeNorm === normNick) {
            duplicateOnline = true;
          }
        });
        if (duplicateOnline) {
          this.sendDirectPacket(peerId, {
            type: 'auth_result',
            packetId: this.nextPacketId(),
            success: false,
            retryable: false,
            reason: `Ник «${displayName}» уже используется игроком на сервере.`,
            targetPeerId: peerId
          });
          const conn = this.connections.get(peerId);
          if (conn) setTimeout(() => { try { conn.close(); } catch {} }, 180);
          return;
        }

        // If per-player password protection is enabled, send register or login challenge
        if (this.serverSettings.passwordRequired) {
          const accounts = loadServerAccounts(this.roomCode);
          const mode: 'register' | 'login' = accounts[normNick] ? 'login' : 'register';
          this.pendingAuthPeers.set(peerId, { name: displayName, normNick, attempts: 0 });
          this.sendDirectPacket(peerId, {
            type: 'auth_challenge',
            packetId: this.nextPacketId(),
            mode,
            roomCode: this.roomCode,
            serverName: this.serverDisplayName || `Сервер ${this.roomCode}`,
            nickname: displayName,
            targetPeerId: peerId
          });
          return;
        }

        // Open server without per-nick password: authorize immediately
        this.finalizeHostAuthorizePeer(peerId, displayName, normNick, 'none');
        break;
      }

      case 'auth_challenge': {
        if (this.isHost) break;
        this.hostHandshakeCompleted = true;
        this.authState = packet.mode === 'register' ? 'pending_register' : 'pending_login';
        this.authChallenge = {
          mode: packet.mode,
          roomCode: packet.roomCode,
          serverName: packet.serverName,
          nickname: packet.nickname,
          attemptsLeft: packet.mode === 'login' ? 3 : undefined,
          submitting: false
        };
        this.authKickReason = null;
        this.notify();
        break;
      }

      case 'auth_submit': {
        if (!this.isHost) break;
        const peerId = effectiveSenderId || packet.peerId;
        const pending = this.pendingAuthPeers.get(peerId);
        if (!pending) return;

        const rawPass = (packet.password || '').trim();
        if (rawPass.length < 4) {
          this.sendDirectPacket(peerId, {
            type: 'auth_result',
            packetId: this.nextPacketId(),
            success: false,
            retryable: true,
            attemptsLeft: Math.max(1, 3 - pending.attempts),
            reason: 'Пароль должен содержать минимум 4 символа.',
            targetPeerId: peerId
          });
          return;
        }

        void (async () => {
          const accounts = loadServerAccounts(this.roomCode);
          const existing = accounts[pending.normNick];

          if (packet.mode === 'register') {
            if (existing) {
              // Nick was registered concurrently; prompt login instead
              this.sendDirectPacket(peerId, {
                type: 'auth_challenge',
                packetId: this.nextPacketId(),
                mode: 'login',
                roomCode: this.roomCode,
                serverName: this.serverDisplayName || `Сервер ${this.roomCode}`,
                nickname: pending.name,
                targetPeerId: peerId
              });
              return;
            }
            const salt = generateSalt();
            const hash = await hashAccountPassword(salt, rawPass);
            const now = Date.now();
            accounts[pending.normNick] = {
              displayName: pending.name,
              salt,
              hash,
              registeredAt: now,
              lastLoginAt: now
            };
            saveServerAccounts(this.roomCode, accounts);
            this.finalizeHostAuthorizePeer(peerId, pending.name, pending.normNick, 'register');
            return;
          }

          // Login verification
          if (!existing) {
            this.sendDirectPacket(peerId, {
              type: 'auth_challenge',
              packetId: this.nextPacketId(),
              mode: 'register',
              roomCode: this.roomCode,
              serverName: this.serverDisplayName || `Сервер ${this.roomCode}`,
              nickname: pending.name,
              targetPeerId: peerId
            });
            return;
          }

          const candidateHash = await hashAccountPassword(existing.salt, rawPass);
          if (candidateHash === existing.hash) {
            existing.lastLoginAt = Date.now();
            saveServerAccounts(this.roomCode, accounts);
            this.finalizeHostAuthorizePeer(peerId, pending.name, pending.normNick, 'login');
          } else {
            pending.attempts += 1;
            const attemptsLeft = Math.max(0, 3 - pending.attempts);
            if (attemptsLeft > 0) {
              this.sendDirectPacket(peerId, {
                type: 'auth_result',
                packetId: this.nextPacketId(),
                success: false,
                retryable: true,
                attemptsLeft,
                reason: `Неверный пароль. Осталось попыток: ${attemptsLeft}.`,
                targetPeerId: peerId
              });
            } else {
              this.pendingAuthPeers.delete(peerId);
              this.sendDirectPacket(peerId, {
                type: 'auth_result',
                packetId: this.nextPacketId(),
                success: false,
                retryable: false,
                attemptsLeft: 0,
                reason: 'Превышено число попыток ввода пароля. Доступ к аккаунту заблокирован.',
                targetPeerId: peerId
              });
              const conn = this.connections.get(peerId);
              if (conn) setTimeout(() => { try { conn.close(); } catch {} }, 180);
            }
          }
        })();
        break;
      }

      case 'auth_result': {
        if (this.isHost) break;
        if (packet.success) {
          this.hostHandshakeCompleted = true;
          this.status = 'connected';
          this.errorMessage = null;
          this.authState = 'authenticated';
          this.authChallenge = null;
          this.authKickReason = null;
          this.forceFullSyncNext = true;
          if (packet.settings) {
            this.serverSettings = { ...this.serverSettings, ...packet.settings };
          }
          if (packet.mode === 'register') {
            this.addSystemMessage('Аккаунт зарегистрирован на сервере. Ваш ник и сохранение защищены паролем.');
          } else if (packet.mode === 'login') {
            this.addSystemMessage('Вход подтверждён. Профиль сервера разблокирован.');
          }
          if (!this.hasReceivedHostMap) {
            this.isWaitingForHostMap = true;
            if (typeof window !== 'undefined') {
              if (this.mapFallbackRequestTimer !== null) {
                window.clearTimeout(this.mapFallbackRequestTimer);
              }
              this.mapFallbackRequestTimer = window.setTimeout(() => {
                this.mapFallbackRequestTimer = null;
                if (
                  !this.isHost &&
                  (this.status === 'connected' || this.status === 'connecting') &&
                  this.authState === 'authenticated' &&
                  !this.hasReceivedHostMap &&
                  !this.incomingMapTransfer
                ) {
                  const hostId = this.activeHostPeerId || `m2d_${this.roomCode}_host`;
                  this.sendDirectPacket(hostId, {
                    type: 'world_map_request',
                    packetId: this.nextPacketId(),
                    peerId: this.localPeerId
                  });
                }
              }, 2500);
            }
          }
          this.notify();
        } else if (packet.retryable && this.authChallenge) {
          this.authChallenge = {
            ...this.authChallenge,
            error: packet.reason || 'Неверный пароль.',
            attemptsLeft: packet.attemptsLeft,
            submitting: false
          };
          this.notify();
        } else {
          const reason = packet.reason || 'Отказано в доступе к серверу.';
          this.addSystemMessage(`Ошибка входа: ${reason}`);
          this.leaveRoom();
          this.authState = 'kicked';
          this.authKickReason = reason;
          this.notify();
        }
        break;
      }

      case 'server_settings': {
        if (packet.settings) {
          this.serverSettings = { ...this.serverSettings, ...packet.settings };
          this.notify();
        }
        break;
      }

      case 'traffic_sync': {
        if (!this.isHost && packet.vehicles && packet.pedestrians) {
          this.trafficSyncSeq = (this.trafficSyncSeq + 1) % 1000000;
          if (typeof packet.trafficEnabled === 'boolean') {
            this.serverSettings.trafficEnabled = packet.trafficEnabled;
          }
          this.lastTrafficSync = {
            trafficEnabled: packet.trafficEnabled ?? this.serverSettings.trafficEnabled,
            receivedAt: Date.now(),
            seq: this.trafficSyncSeq,
            vehicles: packet.vehicles,
            pedestrians: packet.pedestrians
          };
        }
        break;
      }

      case 'world_state_sync': {
        if (!this.isHost && packet.worldState) {
          this.lastWorldStateSync = { ...packet.worldState, updatedAt: Date.now() };
          if (typeof packet.worldState.savePlayerData === 'boolean') {
            this.serverSettings.savePlayerData = packet.worldState.savePlayerData;
          }
          if (typeof packet.worldState.trafficEnabled === 'boolean') {
            this.serverSettings.trafficEnabled = packet.worldState.trafficEnabled;
          }
          if (typeof packet.worldState.vehicleCount === 'number') {
            this.serverSettings.vehicleCount = packet.worldState.vehicleCount;
          }
          if (typeof packet.worldState.pedestrianCount === 'number') {
            this.serverSettings.pedestrianCount = packet.worldState.pedestrianCount;
          }
          this.onWorldDeltaApplied?.(this.lastWorldStateSync);
          this.notify();
        }
        break;
      }

      case 'leave': {
        const hostPeerId = this.activeHostPeerId || `m2d_${this.roomCode}_host`;
        if (!this.isHost && (this.status === 'connected' || this.status === 'connecting') && packet.peerId === hostPeerId) {
          this.handleServerClosed();
          break;
        }
        const player = this.remotePlayers.get(packet.peerId);
        this.removePeer(packet.peerId, player ? `${player.name} покинул комнату.` : undefined, false);
        break;
      }

      case 'sync': {
        const incoming = packet.player;
        if (!incoming || incoming.peerId === this.localPeerId) return;

        // Enforce monotonic per-session ordering so out-of-order fast UDP packets never overwrite newer reliable ctrl state
        const incomingSeq = typeof incoming.seq === 'number' ? incoming.seq : 0;
        const incomingNonce = typeof incoming.sessionNonce === 'string' ? incoming.sessionNonce : '';
        const prevSeqInfo = this.peerSyncSeq.get(incoming.peerId);
        if (prevSeqInfo && incomingSeq > 0) {
          if (incomingNonce && prevSeqInfo.nonce && incomingNonce !== prevSeqInfo.nonce) {
            this.peerSyncSeq.set(incoming.peerId, { nonce: incomingNonce, seq: incomingSeq });
          } else if (incomingSeq <= prevSeqInfo.seq) {
            // A reliable full-appearance packet that arrives after newer fast packets (jammed reliable channel)
            // must not be lost: it is the only carrier of clothing, damage and vehicle cosmetics.
            this.mergeLateFullPacket(incoming);
            return;
          } else {
            prevSeqInfo.seq = incomingSeq;
            if (incomingNonce) prevSeqInfo.nonce = incomingNonce;
          }
        } else if (incomingSeq > 0) {
          this.peerSyncSeq.set(incoming.peerId, { nonce: incomingNonce, seq: incomingSeq });
        }

        if (this.isHost && this.serverSettings.antiCheat !== 'none') {
          let record = this.peerAntiCheatMap.get(incoming.peerId);
          const nowTime = Date.now();
          if (record) {
            const distMoved = Math.hypot(incoming.x - record.lastX, incoming.y - record.lastY);
            const timeDiff = (nowTime - record.lastTime) / 1000;
            if (this.serverSettings.antiCheat === 'strict' && timeDiff > 0.02 && (distMoved / timeDiff) > 2500 && !incoming.isInVehicle) {
              record.violations++;
              if (record.violations > 5) return;
            }
            record.lastX = incoming.x;
            record.lastY = incoming.y;
            record.lastTime = nowTime;
          } else {
            this.peerAntiCheatMap.set(incoming.peerId, { lastX: incoming.x, lastY: incoming.y, lastTime: nowTime, violations: 0 });
          }
        }

        const prevRemote = this.remotePlayers.get(incoming.peerId);

        // Rehydrate omitted static appearance/inventory fields from previous state
        const p: RemotePlayerState = {
          ...incoming,
          skinColor: incoming.skinColor ?? prevRemote?.skinColor ?? '#f1c27d',
          shirtColor: incoming.shirtColor ?? prevRemote?.shirtColor ?? '#3b82f6',
          pantsColor: incoming.pantsColor ?? prevRemote?.pantsColor ?? '#1e293b',
          hairColor: incoming.hairColor ?? prevRemote?.hairColor ?? '#3f2e21',
          equippedClothing: incoming.equippedClothing ?? prevRemote?.equippedClothing ?? {},
          leftHandItem: incoming.leftHandItem !== undefined ? incoming.leftHandItem : prevRemote?.leftHandItem,
          rightHandItem: incoming.rightHandItem !== undefined ? incoming.rightHandItem : prevRemote?.rightHandItem,
          activeHand: incoming.activeHand ?? prevRemote?.activeHand ?? 'right',
          insideBusId: incoming.insideBusId !== undefined ? incoming.insideBusId : null,
          ping: incoming.ping !== undefined ? incoming.ping : prevRemote?.ping,
          lastUpdated: Date.now()
        };

        if (p.vehicleState) {
          const prevVeh = prevRemote?.vehicleState && prevRemote.vehicleState.id === p.vehicleState.id
            ? prevRemote.vehicleState
            : null;
          const hadDamagePayload = Boolean(incoming.vehicleState?.damage);
          if (!p.vehicleState.type) p.vehicleState.type = prevVeh?.type || 'sedan';
          if (!p.vehicleState.color) p.vehicleState.color = prevVeh?.color || '#3b82f6';
          if (!p.vehicleState.roofColor) p.vehicleState.roofColor = prevVeh?.roofColor || p.vehicleState.color;
          if (!p.vehicleState.damage) {
            p.vehicleState.damage = prevVeh?.damage || {
              frontCrumple: 0, rearCrumple: 0, leftDent: 0, rightDent: 0,
              frontLeftDent: 0, frontRightDent: 0, rearLeftDent: 0, rearRightDent: 0,
              hoodBuckled: false, windshieldCracked: false, rearGlassCracked: false,
              leftHeadlightBroken: false, rightHeadlightBroken: false,
              leftTaillightBroken: false, rightTaillightBroken: false
            };
          } else if (prevVeh?.damage) {
            if (!p.vehicleState.damage.scratches) {
              p.vehicleState.damage.scratches = prevVeh.damage.scratches;
            }
            if (!p.vehicleState.damage.deformedVertices) {
              p.vehicleState.damage.deformedVertices = prevVeh.damage.deformedVertices;
            }
          }
          (p as any)._damageSeq = hadDamagePayload
            ? (((prevRemote as any)?._damageSeq || 0) + 1)
            : ((prevRemote as any)?._damageSeq || 0);
        }

        if (p.trailerState) {
          const prevTr = prevRemote?.trailerState && prevRemote.trailerState.id === p.trailerState.id
            ? prevRemote.trailerState
            : null;
          if (!p.trailerState.type) p.trailerState.type = prevTr?.type || 'trailer_barrel';
          if (!p.trailerState.color) p.trailerState.color = prevTr?.color || '#64748b';
          if (!p.trailerState.roofColor) p.trailerState.roofColor = prevTr?.roofColor || p.trailerState.color;
          if (!p.trailerState.damage) {
            p.trailerState.damage = prevTr?.damage || {
              frontCrumple: 0, rearCrumple: 0, leftDent: 0, rightDent: 0,
              frontLeftDent: 0, frontRightDent: 0, rearLeftDent: 0, rearRightDent: 0,
              hoodBuckled: false, windshieldCracked: false, rearGlassCracked: false,
              leftHeadlightBroken: false, rightHeadlightBroken: false,
              leftTaillightBroken: false, rightTaillightBroken: false
            };
          } else if (prevTr?.damage && !p.trailerState.damage.deformedVertices) {
            p.trailerState.damage.deformedVertices = prevTr.damage.deformedVertices;
          }
        }

        this.remotePlayers.set(p.peerId, p);
        // Every sync stores a new object, so the cached array used by the renderer must be rebuilt
        this.remotePlayersDirty = true;
        if (!prevRemote) {
          this.notify();
        }
        break;
      }

      case 'chat': {
        const msg = packet.message;
        if (!msg) return;

        // Also enforce mute for BroadcastChannel local tabs on host
        if (this.isHost && !msg.isSystem) {
          const senderNorm =
            (effectiveSenderId && this.activeNickByPeer.get(effectiveSenderId)) ||
            normalizeServerNick(msg.senderName || '');
          if (senderNorm) {
            const mutes = loadServerMutes(this.roomCode);
            if (mutes[senderNorm]) return;
          }
        }

        this.chatMessages.push(msg);
        if (this.chatMessages.length > 100) {
          this.chatMessages.shift();
        }

        // Set speech bubble above remote player (or their car)
        if (!msg.isSystem) {
          const nowTs = Date.now();
          const durationMs = Math.min(9500, Math.max(4500, 3600 + msg.text.length * 45));
          this.speechBubbles.set(msg.senderPeerId, {
            text: msg.text,
            createdAt: nowTs,
            expiresAt: nowTs + durationMs,
            isVehicle: false
          });
        }

        sound.playAlert(); // Subtle friendly notification sound
        this.notify();
        break;
      }

      case 'kick': {
        if (this.isHost) break;
        const reason = packet.reason || 'Вы были отключены хостом сервера.';
        this.leaveRoom();
        this.authState = 'kicked';
        this.authKickReason = reason;
        this.notify();
        break;
      }

      case 'teleport': {
        if (this.isHost) break;
        if (typeof packet.x === 'number' && typeof packet.y === 'number') {
          this.onGuestTeleported?.(packet.x, packet.y, packet.reason);
          if (packet.reason) {
            this.addSystemMessage(packet.reason);
          }
        }
        break;
      }

      case 'player_save_upload': {
        if (!this.isHost) break;
        if (this.serverSettings.savePlayerData === false) break;
        const peerId = effectiveSenderId || packet.peerId;
        const verifiedNorm = this.activeNickByPeer.get(peerId);
        if (!verifiedNorm || !packet.save) break;
        const saves = loadServerPlayerSaves(this.roomCode);
        saves[verifiedNorm] = {
          ...packet.save,
          normNick: verifiedNorm,
          updatedAt: Date.now()
        };
        saveServerPlayerSaves(this.roomCode, saves);
        break;
      }

      case 'player_save_restore': {
        if (this.isHost || !packet.save) break;
        this.onGuestServerSaveReceived?.(packet.save);
        break;
      }

      case 'room_info': {
        // Host-star topology: guests do NOT open peer-to-peer mesh links to each other;
        // Host relays player packets cleanly and pushes full state on join.
        if (packet.hostPeerId) {
          this.activeHostPeerId = packet.hostPeerId;
        }
        if (!this.isHost) {
          this.hostHandshakeCompleted = true;
          this.status = 'connected';
          this.errorMessage = null;
        }
        this.forceFullSyncNext = true;
        this.notify();
        break;
      }

      case 'ping': {
        if (!this.isHost) break;
        const sender = effectiveSenderId || packet.peerId;
        if (!sender) break;
        if (typeof packet.lastPingMs === 'number') {
          const rp = this.remotePlayers.get(sender);
          if (rp) rp.ping = packet.lastPingMs;
        }
        this.sendDirectPacket(
          sender,
          {
            type: 'pong',
            packetId: this.nextPacketId(),
            peerId: this.localPeerId,
            ts: packet.ts,
            targetPeerId: sender
          },
          true
        );
        break;
      }

      case 'pong': {
        if (this.isHost) break;
        if (typeof packet.ts === 'number') {
          this.hostPingMs = Math.max(1, Math.min(9999, Math.round(Date.now() - packet.ts)));
          const hostKey = this.activeHostPeerId || `m2d_${this.roomCode}_host`;
          const hostRp = this.remotePlayers.get(hostKey);
          if (hostRp) hostRp.ping = this.hostPingMs;
        }
        break;
      }

      case 'world_map_request': {
        if (!this.isHost) break;
        const peerId = effectiveSenderId || packet.peerId;
        if (!peerId) break;
        if (this.serverSettings.passwordRequired && !this.authenticatedPeers.has(peerId)) break;
        if (!this.authenticatedPeers.has(peerId)) break;
        void this.sendWorldMapToPeer(peerId);
        break;
      }

      case 'world_map_meta': {
        if (this.isHost) break;
        if (packet.targetPeerId && packet.targetPeerId !== this.localPeerId) break;
        if (typeof window !== 'undefined' && this.mapFallbackRequestTimer !== null) {
          window.clearTimeout(this.mapFallbackRequestTimer);
          this.mapFallbackRequestTimer = null;
        }
        const totalChunks = Math.max(0, Math.floor(packet.totalChunks || 0));
        if (!packet.mapSessionId || totalChunks <= 0) break;
        this.incomingMapTransfer = {
          mapSessionId: packet.mapSessionId,
          encoding: packet.encoding,
          totalChunks,
          totalBytes: packet.totalBytes || 0,
          chunks: new Array(totalChunks),
          receivedCount: 0,
        };
        this.isWaitingForHostMap = true;
        this.mapTransferError = null;
        this.mapTransferProgress = {
          received: 0,
          total: totalChunks,
          totalBytes: packet.totalBytes || 0,
        };
        this.notify();
        break;
      }

      case 'world_map_chunk': {
        if (this.isHost) break;
        if (packet.targetPeerId && packet.targetPeerId !== this.localPeerId) break;
        const transfer = this.incomingMapTransfer;
        if (!transfer || packet.mapSessionId !== transfer.mapSessionId) break;
        const idx = packet.index;
        if (!Number.isInteger(idx) || idx < 0 || idx >= transfer.totalChunks) break;
        if (transfer.chunks[idx] === undefined) {
          transfer.chunks[idx] = packet.data;
          transfer.receivedCount++;
          this.mapTransferProgress = {
            received: transfer.receivedCount,
            total: transfer.totalChunks,
            totalBytes: transfer.totalBytes,
          };
          this.notify();
        }
        if (transfer.receivedCount >= transfer.totalChunks) {
          const completed = transfer;
          this.incomingMapTransfer = null;
          const expectedRoom = this.roomCode;
          void decodeWorldMapChunks(completed.encoding, completed.chunks as string[])
            .then(async (snapshot) => {
              if (this.isHost || this.status === 'disconnected' || this.roomCode !== expectedRoom) return;
              this.mapTransferProgress = null;
              this.mapTransferError = null;
              this.hasReceivedHostMap = true;
              this.isWaitingForHostMap = false;
              await this.onWorldMapReceived?.(snapshot);
              this.notify();
            })
            .catch((err: any) => {
              if (this.isHost || this.status === 'disconnected' || this.roomCode !== expectedRoom) return;
              console.error('[OnlineManager] Failed to decode streamed host map:', err);
              this.mapTransferProgress = null;
              this.isWaitingForHostMap = false;
              this.mapTransferError = err?.message || 'Ошибка распаковки карты сервера.';
              this.notify();
            });
        }
        break;
      }
    }
  }

  private lastLocalHostPos: { x: number; y: number } | null = null;

  /**
   * Sends a chat message to everyone in the room, or executes a `/` server command.
   */
  public sendChatMessage(text: string) {
    if (!this.isHost && this.status === 'connected' && this.authState !== 'authenticated') {
      return;
    }
    const trimmed = text.trim();
    if (!trimmed) return;

    if (trimmed.startsWith('/')) {
      this.executeChatCommand(trimmed);
      return;
    }

    // Safe cap to prevent WebRTC SCTP buffer overflow on huge prompts
    const safeText = trimmed.length > 4000 ? trimmed.slice(0, 4000) : trimmed;

    const message: ChatMessage = {
      id: `${this.localPeerId}_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      senderPeerId: this.localPeerId,
      senderName: this.localPlayerName,
      text: safeText,
      timestamp: Date.now()
    };

    this.chatMessages.push(message);
    if (this.chatMessages.length > 100) {
      this.chatMessages.shift();
    }

    // Set local player's speech bubble (compact overhead preview)
    const bubblePreview = safeText.length > 120 ? safeText.slice(0, 117) + '...' : safeText;
    const nowTs = Date.now();
    const durationMs = Math.min(9500, Math.max(4500, 3600 + bubblePreview.length * 45));
    this.speechBubbles.set('local', {
      text: bubblePreview,
      createdAt: nowTs,
      expiresAt: nowTs + durationMs
    });
    this.speechBubbles.set(this.localPeerId, {
      text: bubblePreview,
      createdAt: nowTs,
      expiresAt: nowTs + durationMs
    });

    try {
      this.broadcastPacket({
        type: 'chat',
        packetId: this.nextPacketId(),
        message
      });
    } catch (err) {
      console.warn('[OnlineManager] Error broadcasting chat:', err);
    }

    this.notify();
  }

  public addSystemMessage(text: string) {
    const message: ChatMessage = {
      id: `sys_${Date.now()}_${Math.random()}`,
      senderPeerId: 'system',
      senderName: 'СИСТЕМА',
      text,
      timestamp: Date.now(),
      isSystem: true
    };
    this.chatMessages.push(message);
    if (this.chatMessages.length > 100) {
      this.chatMessages.shift();
    }
    this.notify();
  }

  /**
   * Leave room and close all peer connections.
   */
  public leaveRoom() {
    this.stopBackgroundNetworkLoop();

    if (this.status === 'connected' && this.localPeerId) {
      this.broadcastPacket({
        type: 'leave',
        packetId: this.nextPacketId(),
        peerId: this.localPeerId,
        name: this.localPlayerName
      });
    }

    if (this.ws) {
      try {
        this.ws.onopen = null;
        this.ws.onmessage = null;
        this.ws.onerror = null;
        this.ws.onclose = null;
        this.ws.close();
      } catch {}
      this.ws = null;
    }
    this.isWsClient = false;
    this.activeHostPeerId = '';

    this.fastConnections.forEach((conn) => {
      try {
        conn.close();
      } catch {}
    });
    this.fastConnections.clear();

    this.connections.forEach((conn) => {
      try {
        conn.close();
      } catch {}
    });
    this.connections.clear();

    if (this.peer && !this.peer.destroyed) {
      try {
        this.peer.destroy();
      } catch {}
    }
    this.peer = null;

    if (this.broadcastChannel) {
      try {
        this.broadcastChannel.close();
      } catch {}
      this.broadcastChannel = null;
    }

    this.remotePlayers.clear();
    this.remotePlayersDirty = true;
    this.flaggedRemoteVehIds.clear();
    this.activeRemoteVehIds.clear();
    this.localDrivenVehicleId = null;
    this.localSeatEnteredAt = 0;
    this.lastSyncedInVehicle = false;
    this.lastSyncedVehId = null;
    this.localSyncSeq = 0;
    this.localSessionNonce = '';
    this.peerSyncSeq.clear();
    this.peerLastActivityAt.clear();
    this.peerIceDisconnectSince.clear();
    this.hostHandshakeCompleted = false;
    this.hasBroadcastHostLink = false;
    this.lastHostActivityAt = 0;
    this.connectStartedAt = 0;
    this.lastHostPingSentAt = 0;
    this.lastHostReconnectAt = 0;
    this.hostVisibleProbeDeadlineAt = 0;
    this.lastSyncedDamageSig = '';
    this.lastFullDamageSentAt = 0;
    this.lastAppearanceSig = '';
    this.lastAppearanceSentAt = 0;
    this.forceFullSyncNext = false;
    this.lastFullLocalPlayerState = null;
    this.knownTrafficVehByPeer.clear();
    this.knownTrafficPedByPeer.clear();
    this.lastAppliedTrafficSeq = 0;
    this.syncedTrafficVehs = [];
    this.syncedTrafficVehIds.clear();
    this.syncedPeds = [];
    this.lastAppliedRemoteDamageAt.clear();
    this.relayThrottleByPair.clear();
    this.hostPingMs = null;
    this.pingTimer = 0;
    this.speechBubbles.clear();
    this.chatMessages = [];
    this.lastTrafficSync = null;
    this.lastWorldStateSync = null;
    this.peerAntiCheatMap.clear();
    this.authenticatedPeers.clear();
    this.pendingAuthPeers.clear();
    this.activeNickByPeer.clear();
    this.activeMapTransfersToPeers.clear();
    this.cachedHostMapPayload = null;
    this.hostMapBuildPromise = null;
    this.incomingMapTransfer = null;
    this.isWaitingForHostMap = false;
    this.hasReceivedHostMap = false;
    this.mapTransferProgress = null;
    this.mapTransferError = null;
    if (typeof window !== 'undefined' && this.mapFallbackRequestTimer !== null) {
      window.clearTimeout(this.mapFallbackRequestTimer);
      this.mapFallbackRequestTimer = null;
    }
    this.authChallenge = null;
    this.authState = 'idle';
    this.status = 'disconnected';
    this.roomCode = '';
    this.serverDisplayName = '';
    this.isHost = false;
    this.errorMessage = null;
    this.notify();
  }

  /**
   * Removes remote players' ghost vehicles from the local world when exiting online mode
   * or converting a server session into a standalone singleplayer world.
   */
  public clearRemoteVehiclesFromWorld(world: GameWorld | null) {
    if (!world || !Array.isArray(world.vehicles)) return;
    world.vehicles = world.vehicles.filter((v) => !(v as any).isRemoteControlled);
  }

  /** Host-only: merge a guest's server-owned profile snapshot into persistent server state. */
  public updateGuestProfileSave(peerId: string, profile: any): void {
    if (!this.isHost || !this.roomCode) return;
    const normNick = this.activeNickByPeer.get(peerId);
    if (!normNick) return;
    const rp = this.remotePlayers.get(peerId);
    const saves = loadServerPlayerSaves(this.roomCode);
    const prev = saves[normNick];
    const name = rp?.name || prev?.nickname || normNick;
    saves[normNick] = {
      nickname: name,
      normNick,
      cash: typeof profile?.cash === 'number' ? profile.cash : prev?.cash ?? 0,
      x: rp?.x ?? prev?.x ?? 4400,
      y: rp?.y ?? prev?.y ?? 2800,
      angle: rp?.angle ?? prev?.angle ?? 0,
      isInVehicle: rp?.isInVehicle ?? prev?.isInVehicle,
      vehicleType: rp?.vehicleState?.type ?? prev?.vehicleType,
      vehicleColor: rp?.vehicleState?.color ?? prev?.vehicleColor,
      inventory: Array.isArray(profile?.inventory) ? profile.inventory : prev?.inventory,
      equippedClothing: profile?.equippedClothing ?? prev?.equippedClothing,
      leftHandItem: profile?.leftHandItem ?? prev?.leftHandItem,
      rightHandItem: profile?.rightHandItem ?? prev?.rightHandItem,
      activeHand: profile?.activeHand ?? prev?.activeHand,
      needs: profile?.needs ?? prev?.needs,
      bodyState: profile?.bodyState ?? prev?.bodyState,
      updatedAt: Date.now()
    };
    saveServerPlayerSaves(this.roomCode, saves);
  }

  public getPlayerNameNorm(peerId: string): string | null {
    return this.activeNickByPeer.get(peerId) || null;
  }

  public getServerPlayerSaves(): Record<string, ServerPlayerSaveRecord> {
    return this.roomCode ? loadServerPlayerSaves(this.roomCode) : {};
  }

  public setServerPlayerSaveInventory(normNick: string, inventory: any[]): void {
    if (!this.roomCode) return;
    const saves = loadServerPlayerSaves(this.roomCode);
    const prev = saves[normNick];
    if (!prev) return;
    saves[normNick] = { ...prev, inventory, updatedAt: Date.now() };
    saveServerPlayerSaves(this.roomCode, saves);
  }

  /**
   * Broadcasts updated server traffic settings immediately to all connected guests.
   */
  public broadcastTrafficSettingsUpdate(trafficEnabled: boolean, vehicleCount?: number, pedestrianCount?: number) {
    this.serverSettings.trafficEnabled = trafficEnabled;
    if (typeof vehicleCount === 'number') this.serverSettings.vehicleCount = vehicleCount;
    if (typeof pedestrianCount === 'number') this.serverSettings.pedestrianCount = pedestrianCount;
    if (this.status === 'connected' && this.isHost) {
      this.broadcastPacket({
        type: 'server_settings',
        packetId: this.nextPacketId(),
        settings: { ...this.serverSettings }
      });
      if (!trafficEnabled) {
        this.broadcastPacket({
          type: 'traffic_sync',
          packetId: this.nextPacketId(),
          trafficEnabled: false,
          vehicles: [],
          pedestrians: []
        });
      }
      this.syncTimer = 0.2;
      this.worldSyncTimer = 2.6;
    }
    this.notify();
  }

  /** Guest -> host: a gameplay mutation request. Hosts validate and acknowledge it. */
  public requestWorldAction(action: string, payload: unknown): boolean {
    if (this.status !== 'connected') return false;
    if (!this.isHost && this.authState !== 'authenticated') return false;
    const allowedActions = new Set([
      'pickup_item', 'drop_item', 'use_item', 'buy_item', 'sell_item',
      'craft_item', 'vehicle_spawn', 'vehicle_remove', 'vehicle_enter',
      'ground_mutation', 'weapon_fire', 'repair_vehicle', 'property_purchase'
    ]);
    if (!allowedActions.has(action)) return false;
    const json = JSON.stringify(payload ?? {});
    if (json.length > 32_768) return false;
    this.broadcastPacket({
      type: 'world_action_request',
      packetId: this.nextPacketId(),
      peerId: this.localPeerId,
      action,
      payload,
      nonce: `${this.localSessionNonce}:${Date.now()}`
    });
    return true;
  }

  /** Broadcast a player's server-owned profile snapshot. */
  public broadcastProfile(profile: {
    cash?: number;
    inventory?: any[];
    needs?: any;
    bodyState?: any;
    equippedClothing?: any;
    leftHandItem?: any;
    rightHandItem?: any;
    activeHand?: 'left' | 'right';
  }): void {
    if (this.status !== 'connected') return;
    if (!this.isHost && this.authState !== 'authenticated') return;
    this.broadcastPacket({
      type: 'profile_sync',
      packetId: this.nextPacketId(),
      peerId: this.localPeerId,
      profile
    });
  }

  public sendHostProfileToGuest(peerId: string, profile: {
    cash?: number;
    inventory?: any[];
    needs?: any;
    bodyState?: any;
    equippedClothing?: any;
    leftHandItem?: any;
    rightHandItem?: any;
    activeHand?: 'left' | 'right';
  }): void {
    if (!this.isHost || this.status !== 'connected') return;
    this.sendDirectPacket(peerId, {
      type: 'profile_sync',
      packetId: this.nextPacketId(),
      peerId,
      profile,
      targetPeerId: peerId
    });
  }

  /**
   * Synchronizes the local player's state (and their vehicle + trailer if driving)
   * to all other players in the room using delta compression for static/heavy fields.
   */
  public broadcastLocalState(player: Player, world: GameWorld, forceReliable: boolean = false) {
    if (this.status !== 'connected') return;
    if (!this.isHost && this.authState !== 'authenticated') return;
    if (this.isHost) {
      this.lastLocalHostPos = { x: player.x, y: player.y };
    }

    const r1 = (n: number) => Math.round(n * 10) / 10;
    const r2 = (n: number) => Math.round(n * 100) / 100;
    const r3 = (n: number) => Math.round(n * 1000) / 1000;
    const nowMs = Date.now();

    const veh = player.isInVehicle && player.currentVehicleId
      ? world.vehicles.find((v) => v.id === player.currentVehicleId) || null
      : null;
    const trailerVeh = veh?.trailerId
      ? world.vehicles.find((v) => v.id === veh.trailerId) || null
      : null;

    const effectiveInVehicle = Boolean(player.isInVehicle && veh);
    const effectiveVehId = effectiveInVehicle && veh ? veh.id : null;
    if (effectiveInVehicle && (!this.lastSyncedInVehicle || this.lastSyncedVehId !== effectiveVehId)) {
      this.localSeatEnteredAt = nowMs;
    } else if (!effectiveInVehicle) {
      this.localSeatEnteredAt = 0;
    }
    const vehicleStateChanged =
      effectiveInVehicle !== this.lastSyncedInVehicle || effectiveVehId !== this.lastSyncedVehId;
    this.lastSyncedInVehicle = effectiveInVehicle;
    this.lastSyncedVehId = effectiveVehId;

    const eq = player.equippedClothing || {};
    const eqSig = Object.keys(eq)
      .sort()
      .map(slot => {
        const layers = eq[slot as keyof typeof eq] || {};
        return slot + ':' + Object.keys(layers).sort().map(layer => `${layer}=${(layers as Record<string, { itemId?: string } | undefined>)[layer]?.itemId || ''}`).join('+');
      })
      .join(',');
    const appearanceSig =
      `${player.skinColor}|${player.shirtColor}|${player.pantsColor}|${player.hairColor}|${player.activeHand}|` +
      `${player.leftHandItem?.itemId || ''}:${player.leftHandItem?.count || 0}|` +
      `${player.rightHandItem?.itemId || ''}:${player.rightHandItem?.count || 0}|` +
      `${effectiveInVehicle ? 1 : 0}:${effectiveVehId || ''}:${player.insideBusId || ''}|` +
      `${eqSig}|${veh ? `${veh.id}:${veh.type}:${veh.color}:${veh.roofColor || ''}:${veh.roofLightbarId || ''}:${veh.liveryId || ''}:${veh.frontAttachmentId || ''}:${veh.rearAttachmentId || ''}:${veh.engineState?.hoodOpen ? 1 : 0}` : ''}|${trailerVeh ? `${trailerVeh.id}:${trailerVeh.type}:${trailerVeh.color}` : ''}`;

    const sendFullAppearance =
      forceReliable ||
      vehicleStateChanged ||
      this.forceFullSyncNext ||
      appearanceSig !== this.lastAppearanceSig ||
      nowMs - this.lastAppearanceSentAt > 1800;

    if (sendFullAppearance) {
      this.forceFullSyncNext = false;
      this.lastAppearanceSig = appearanceSig;
      this.lastAppearanceSentAt = nowMs;
    }

    let fullVehicleState: RemoteVehicleState | null = null;
    let fullTrailerState: RemoteVehicleState | null = null;
    let wireVehicleState: any = null;
    let wireTrailerState: any = null;
    let sendDamagePayload = false;

    if (veh) {
      const dmg = veh.damage;
      const dmgSig = `${veh.id}_${dmg.scratches?.length || 0}_${Math.round(dmg.frontCrumple * 10)}_${Math.round(dmg.rearCrumple * 10)}_${Math.round(dmg.leftDent * 10)}_${Math.round(dmg.rightDent * 10)}_${dmg.engineFire ? 1 : 0}_${dmg.windshieldCracked ? 1 : 0}`;
      sendDamagePayload = sendFullAppearance || dmgSig !== this.lastSyncedDamageSig || nowMs - this.lastFullDamageSentAt > 2500;
      const sendHeavyDamage = dmgSig !== this.lastSyncedDamageSig || nowMs - this.lastFullDamageSentAt > 2500;
      if (sendDamagePayload) {
        this.lastSyncedDamageSig = dmgSig;
        this.lastFullDamageSentAt = nowMs;
      }

      const dmgObj = {
        frontCrumple: r1(dmg.frontCrumple),
        rearCrumple: r1(dmg.rearCrumple),
        leftDent: r1(dmg.leftDent),
        rightDent: r1(dmg.rightDent),
        frontLeftDent: r1(dmg.frontLeftDent),
        frontRightDent: r1(dmg.frontRightDent),
        rearLeftDent: r1(dmg.rearLeftDent),
        rearRightDent: r1(dmg.rearRightDent),
        hoodBuckled: dmg.hoodBuckled,
        windshieldCracked: dmg.windshieldCracked,
        rearGlassCracked: dmg.rearGlassCracked,
        leftHeadlightBroken: dmg.leftHeadlightBroken,
        rightHeadlightBroken: dmg.rightHeadlightBroken,
        leftTaillightBroken: dmg.leftTaillightBroken,
        rightTaillightBroken: dmg.rightTaillightBroken,
        engineSmoking: dmg.engineSmoking,
        underHoodSmolder: dmg.underHoodSmolder,
        engineFire: dmg.engineFire,
        fuelTankFire: dmg.fuelTankFire,
        cabinFire: dmg.cabinFire,
        isFullyBurnt: dmg.isFullyBurnt,
        scratches: sendHeavyDamage ? (dmg.scratches ? [...dmg.scratches] : []) : undefined,
        deformedVertices: sendHeavyDamage ? (dmg.deformedVertices ? [...dmg.deformedVertices] : []) : undefined,
        frameBentAngle: dmg.frameBentAngle,
        hoodRaisedAmount: dmg.hoodRaisedAmount,
        bumperSagLeft: dmg.bumperSagLeft,
        bumperSagRight: dmg.bumperSagRight
      };

      const vehBase: any = {
        id: veh.id,
        type: veh.type,
        color: veh.color,
        roofColor: veh.roofColor,
        x: r1(veh.x),
        y: r1(veh.y),
        vx: r1(veh.vx),
        vy: r1(veh.vy),
        angle: r3(veh.angle),
        steerAngle: r3(veh.steerAngle),
        speed: r1(veh.speed),
        headlightsOn: veh.headlightsOn,
        headlightMode: veh.headlightMode,
        brakeLightsOn: veh.brakeLightsOn,
        isReversing: veh.isReversing,
        turnSignal: veh.turnSignal,
        isHonking: veh.isHonking,
        sirenOn: veh.sirenOn,
        wipersOn: veh.wipersOn,
        engineRunning: veh.engineState?.engineRunning,
        engineRPM: veh.engineState?.engineRPM ? Math.round(veh.engineState.engineRPM) : undefined,
        engineTemperature: veh.engineState?.temperature ? r1(veh.engineState.temperature) : undefined,
        trailerId: veh.trailerId,
        towedById: veh.towedById,
        trailerDollyAngle: veh.trailerDollyAngle !== undefined ? r3(veh.trailerDollyAngle) : undefined,
        trailerDollyX: veh.trailerDollyX !== undefined ? r1(veh.trailerDollyX) : undefined,
        trailerDollyY: veh.trailerDollyY !== undefined ? r1(veh.trailerDollyY) : undefined,
        tractorBladePos: veh.tractorBladePos !== undefined ? r2(veh.tractorBladePos) : undefined,
        tractorBladeAngle: veh.tractorBladeAngle !== undefined ? r2(veh.tractorBladeAngle) : undefined,
        tractorBladeFloat: veh.tractorBladeFloat ? true : undefined,
        tractorBrushPos: veh.tractorBrushPos !== undefined ? r2(veh.tractorBrushPos) : undefined,
        isPtoActive: veh.isPtoActive ? true : undefined
      };

      if (sendDamagePayload) {
        vehBase.damage = dmgObj;
      }

      // Cosmetics and hood flag change rarely: ride along with the full-appearance packets only
      // Cosmetics are a few short strings: they go with EVERY packet. Riding only on the periodic full
      // packet let them be dropped as stale (seq older than a fast packet that overtook the reliable one).
      vehBase.roofLightbarId = veh.roofLightbarId || 'none';
      vehBase.liveryId = veh.liveryId || 'none';
      vehBase.frontAttachmentId = veh.frontAttachmentId || 'none';
      vehBase.rearAttachmentId = veh.rearAttachmentId || 'none';
      vehBase.hoodOpen = !!veh.engineState?.hoodOpen;

      wireVehicleState = vehBase;
      fullVehicleState = {
        ...vehBase,
        type: veh.type,
        color: veh.color,
        roofColor: veh.roofColor,
        damage: dmgObj
      };

      if (trailerVeh) {
        const tBase: any = {
          id: trailerVeh.id,
          type: trailerVeh.type,
          color: trailerVeh.color,
          roofColor: trailerVeh.roofColor,
          x: r1(trailerVeh.x),
          y: r1(trailerVeh.y),
          vx: r1(trailerVeh.vx),
          vy: r1(trailerVeh.vy),
          angle: r3(trailerVeh.angle),
          steerAngle: r3(trailerVeh.steerAngle),
          speed: r1(trailerVeh.speed),
          headlightsOn: trailerVeh.headlightsOn,
          headlightMode: trailerVeh.headlightMode,
          brakeLightsOn: trailerVeh.brakeLightsOn,
          isReversing: trailerVeh.isReversing,
          turnSignal: trailerVeh.turnSignal,
          isHonking: false,
          towedById: veh.id,
          trailerDollyAngle: trailerVeh.trailerDollyAngle !== undefined ? r3(trailerVeh.trailerDollyAngle) : undefined,
          trailerDollyX: trailerVeh.trailerDollyX !== undefined ? r1(trailerVeh.trailerDollyX) : undefined,
          trailerDollyY: trailerVeh.trailerDollyY !== undefined ? r1(trailerVeh.trailerDollyY) : undefined,
          trailerRearX: trailerVeh.trailerRearX !== undefined ? r1(trailerVeh.trailerRearX) : undefined,
          trailerRearY: trailerVeh.trailerRearY !== undefined ? r1(trailerVeh.trailerRearY) : undefined
        };
        const tDmg = {
          frontCrumple: trailerVeh.damage?.frontCrumple || 0,
          rearCrumple: trailerVeh.damage?.rearCrumple || 0,
          leftDent: trailerVeh.damage?.leftDent || 0,
          rightDent: trailerVeh.damage?.rightDent || 0,
          frontLeftDent: 0,
          frontRightDent: 0,
          rearLeftDent: 0,
          rearRightDent: 0,
          hoodBuckled: false,
          windshieldCracked: false,
          rearGlassCracked: false,
          leftHeadlightBroken: false,
          rightHeadlightBroken: false,
          leftTaillightBroken: trailerVeh.damage?.leftTaillightBroken || false,
          rightTaillightBroken: trailerVeh.damage?.rightTaillightBroken || false,
          deformedVertices: sendHeavyDamage && trailerVeh.damage?.deformedVertices ? [...trailerVeh.damage.deformedVertices] : undefined
        };
        if (sendDamagePayload) {
          tBase.damage = tDmg;
        }
        wireTrailerState = tBase;
        fullTrailerState = {
          ...tBase,
          type: trailerVeh.type,
          color: trailerVeh.color,
          roofColor: trailerVeh.roofColor,
          damage: tDmg
        };
      }
    }

    this.localSyncSeq++;

    const wireState: any = {
      peerId: this.localPeerId,
      name: this.localPlayerName,
      seq: this.localSyncSeq,
      sessionNonce: this.localSessionNonce,
      isHost: this.isHost,
      seatEnteredAt: effectiveInVehicle ? this.localSeatEnteredAt : 0,
      x: r1(player.x),
      y: r1(player.y),
      vx: r1(player.vx),
      vy: r1(player.vy),
      angle: r3(player.angle),
      speed: r1(player.speed),
      walkCycle: r3(player.walkCycle),
      isDashing: player.isDashing,
      z: player.z ? r3(player.z) : 0,
      vz: player.vz ? r1(player.vz) : 0,
      isJumping: player.isJumping,
      landingImpact: player.landingImpact ? r3(player.landingImpact) : 0,
      isFlying: player.isFlying,
      actionAnim: player.actionAnim || null,
      isInVehicle: effectiveInVehicle,
      currentVehicleId: effectiveVehId,
      vehicleState: wireVehicleState,
      trailerState: wireTrailerState,
      insideBusId: null,
      lastUpdated: nowMs
    };

    if (!this.isHost && this.hostPingMs !== null) {
      wireState.ping = this.hostPingMs;
    }

    if (sendFullAppearance) {
      wireState.skinColor = player.skinColor;
      wireState.shirtColor = player.shirtColor;
      wireState.pantsColor = player.pantsColor;
      wireState.hairColor = player.hairColor;
      wireState.equippedClothing = player.equippedClothing || {};
      wireState.leftHandItem = player.leftHandItem;
      wireState.rightHandItem = player.rightHandItem;
      wireState.activeHand = player.activeHand;
    }

    // Passenger riding inside a bus saloon: send bus-relative coordinates
    if (!effectiveInVehicle && player.insideBusId) {
      const bus = world.vehicles.find((v) => v.id === player.insideBusId);
      if (bus && typeof player.busLocalX === 'number' && typeof player.busLocalY === 'number') {
        let rel = player.angle - bus.angle;
        while (rel > Math.PI) rel -= Math.PI * 2;
        while (rel < -Math.PI) rel += Math.PI * 2;
        wireState.insideBusId = bus.id;
        wireState.busLocalX = r1(player.busLocalX);
        wireState.busLocalY = r1(player.busLocalY);
        wireState.busRelAngle = r3(rel);
      }
    }

    if (this.isHost) {
      this.lastFullLocalPlayerState = {
        ...(wireState as RemotePlayerState),
        skinColor: player.skinColor,
        shirtColor: player.shirtColor,
        pantsColor: player.pantsColor,
        hairColor: player.hairColor,
        equippedClothing: player.equippedClothing || {},
        leftHandItem: player.leftHandItem,
        rightHandItem: player.rightHandItem,
        activeHand: player.activeHand,
        vehicleState: fullVehicleState,
        trailerState: fullTrailerState
      };
    }

    const packet: NetworkPacket = {
      type: 'sync',
      packetId: this.nextPacketId(),
      peerId: this.localPeerId,
      player: wireState as RemotePlayerState
    };

    if (sendFullAppearance || sendDamagePayload) {
      this.broadcastPacket(packet);
    } else {
      this.broadcastFastPacket(packet, 65536);
    }
  }

  /**
   * Parked / towed / touched vehicles for world_state_sync.
   * The full `damage` object carries the whole node-beam soft body (hundreds of KB for a few cars), so it
   * is never sent: only the light scalar flags, plus scratches / deformed vertices when they changed.
   * Unchanged vehicles are skipped entirely (periodic full refresh heals lost packets).
   */
  private buildParkedVehicleDelta(world: GameWorld): unknown[] {
    const nowMs = Date.now();
    const full = this.forceFullParkedNext || nowMs - this.parkedFullResendAt > 15000;
    if (full) {
      this.forceFullParkedNext = false;
      this.parkedFullResendAt = nowMs;
      this.parkedSigById.clear();
    }
    const out: unknown[] = [];
    const vehicles = world.vehicles || [];
    for (let i = 0; i < vehicles.length && out.length < 256; i++) {
      const v = vehicles[i];
      if (!(v.isParked || v.isTrailer || (v as any).isPlayerTouched)) continue;
      if (v.isPlayerControlled || (v as any).isRemoteControlled) continue;
      const d = v.damage;
      let deformSum = 0;
      const dv = d?.deformedVertices;
      if (dv) {
        for (let k = 0; k < dv.length; k++) deformSum += dv[k].offsetX + dv[k].offsetY;
      }
      const sig =
        `${Math.round(v.x)},${Math.round(v.y)},${Math.round(v.angle * 100)}|${v.color}|${v.roofColor || ''}|` +
        `${v.roofLightbarId || ''}|${v.liveryId || ''}|${v.frontAttachmentId || ''}|${v.rearAttachmentId || ''}|` +
        `${v.engineState?.hoodOpen ? 1 : 0}|${v.isParked ? 1 : 0}|${v.trailerId || ''}|${v.towedById || ''}|` +
        `${v.tractorBladePos ?? ''}|${v.tractorBrushPos ?? ''}|` +
        `${d?.scratches?.length || 0}|${dv?.length || 0}|${Math.round(deformSum * 10)}|` +
        `${Math.round((d?.frontCrumple || 0) * 10)}|${Math.round((d?.rearCrumple || 0) * 10)}|` +
        `${Math.round((d?.leftDent || 0) * 10)}|${Math.round((d?.rightDent || 0) * 10)}|` +
        `${d?.windshieldCracked ? 1 : 0}${d?.engineFire ? 1 : 0}${d?.isFullyBurnt ? 1 : 0}${d?.hoodBuckled ? 1 : 0}`;
      if (this.parkedSigById.get(v.id) === sig) continue;
      this.parkedSigById.set(v.id, sig);

      let damage: any;
      if (d) {
        const { nodeBeam: _nb, scratches, deformedVertices, ...light } = d as any;
        damage = { ...light, scratches: scratches ? [...scratches] : [], deformedVertices: deformedVertices ? [...deformedVertices] : [] };
      }
      out.push({
        id: v.id, type: v.type, x: v.x, y: v.y, angle: v.angle,
        vx: v.vx, vy: v.vy, speed: v.speed, steerAngle: v.steerAngle,
        color: v.color, roofColor: v.roofColor, isParked: v.isParked,
        roofLightbarId: v.roofLightbarId, liveryId: v.liveryId, frontAttachmentId: v.frontAttachmentId,
        rearAttachmentId: v.rearAttachmentId,
        tractorBladePos: v.tractorBladePos, tractorBladeAngle: v.tractorBladeAngle, tractorBladeFloat: v.tractorBladeFloat,
        tractorBrushPos: v.tractorBrushPos, isPtoActive: v.isPtoActive,
        hoodOpen: !!v.engineState?.hoodOpen,
        isTrailer: v.isTrailer, trailerId: v.trailerId, towedById: v.towedById,
        damage
      });
    }
    return out;
  }

  /** Merge the slow-changing parts of an out-of-order (older seq) packet into the newer stored state. */
  private mergeLateFullPacket(incoming: RemotePlayerState) {
    const cur = this.remotePlayers.get(incoming.peerId);
    if (!cur || incoming.skinColor === undefined) return;
    const next: RemotePlayerState = {
      ...cur,
      skinColor: incoming.skinColor,
      shirtColor: incoming.shirtColor ?? cur.shirtColor,
      pantsColor: incoming.pantsColor ?? cur.pantsColor,
      hairColor: incoming.hairColor ?? cur.hairColor,
      equippedClothing: incoming.equippedClothing ?? cur.equippedClothing,
      leftHandItem: incoming.leftHandItem !== undefined ? incoming.leftHandItem : cur.leftHandItem,
      rightHandItem: incoming.rightHandItem !== undefined ? incoming.rightHandItem : cur.rightHandItem,
      activeHand: incoming.activeHand ?? cur.activeHand
    };
    const iv = incoming.vehicleState;
    const cv = cur.vehicleState;
    if (iv && cv && iv.id === cv.id) {
      const mv: any = { ...cv };
      for (const k of ['roofLightbarId', 'liveryId', 'frontAttachmentId', 'rearAttachmentId', 'hoodOpen', 'color', 'roofColor'] as const) {
        if ((iv as any)[k] !== undefined) mv[k] = (iv as any)[k];
      }
      if (iv.damage) {
        mv.damage = iv.damage;
        (next as any)._damageSeq = ((cur as any)._damageSeq || 0) + 1;
      }
      next.vehicleState = mv;
    }
    this.remotePlayers.set(next.peerId, next);
    this.remotePlayersDirty = true;
  }

  /**
   * Called on every game frame to update remote vehicles in world and prune dead peers.
   */
  public update(dt: number, world: GameWorld) {
    if (this.status !== 'connected') return;

    const now = Date.now();

    // Remember which vehicle the local player is driving right now (local authority over its state)
    const localDriver = world.player;
    this.localDrivenVehicleId = localDriver && localDriver.isInVehicle && localDriver.currentVehicleId
      ? localDriver.currentVehicleId
      : null;

    // Guest RTT ping measurement every 2s
    if (!this.isHost) {
      this.pingTimer += dt;
      if (this.pingTimer >= 2.0) {
        this.pingTimer = 0;
        this.lastHostPingSentAt = now;
        this.sendDirectPacket(
          this.activeHostPeerId || `m2d_${this.roomCode}_host`,
          {
            type: 'ping',
            packetId: this.nextPacketId(),
            peerId: this.localPeerId,
            ts: now,
            lastPingMs: this.hostPingMs ?? undefined
          },
          true
        );
      }
    }

    // Host world atmosphere/time/mode broadcasting (~every 2.5s or immediately on peer join)
    if (this.isHost) {
      this.worldSyncTimer += dt;
      // Nobody to tell: do not even build the (large) snapshot. This is why a lone host runs smooth.
      if (this.worldSyncTimer >= 2.5 && this.connections.size === 0 && this.remotePlayers.size === 0 && !this.ws) {
        this.worldSyncTimer = 0;
        this.forceFullParkedNext = true;
      } else if (this.worldSyncTimer >= 2.5) {
        this.worldSyncTimer = 0;
        const parkedSync = this.buildParkedVehicleDelta(world);
        this.broadcastPacket({
          type: 'world_state_sync',
          packetId: this.nextPacketId(),
          worldState: {
            timeHour: typeof world.timeHour === 'number' ? world.timeHour : 12,
            timeFlowing: !world.timeFrozen,
            calendar: world.calendar ? { ...world.calendar } : undefined,
            weather: world.weather || 'clear',
            humidity: world.humidity,
            pressureHpa: world.pressureHpa,
            pressureMmHg: world.pressureMmHg,
            surfaceWetness: world.surfaceWetness,
            soilMoisture: world.soilMoisture,
            snowCover: world.snowCover,
            roadSnowCover: world.roadSnowCover,
            slushLevel: world.slushLevel,
            roadIceLevel: world.roadIceLevel,
            iceFreezeProgress: world.iceFreezeProgress,
            gameMode: world.gameMode || 'career',
            savePlayerData: this.serverSettings.savePlayerData,
            trafficEnabled: this.serverSettings.trafficEnabled,
            vehicleCount: this.serverSettings.vehicleCount,
            pedestrianCount: this.serverSettings.pedestrianCount,
            revision: ++this.worldRevision,
            groundItems: (world.groundItems || []).slice(0, 512),
            stains: (world.stains || []).slice(-512),
            puddles: (world.puddles || []).slice(-512),
            litter: (world.litter || []).slice(-512),
            skidMarks: (world.skidMarks || []).slice(-512),
            footprints: (world.footprints || []).slice(-512),
            towingRopes: (world.towingRopes || []).slice(0, 128),
            detachedParts: (world.detachedParts || []).slice(0, 256),
            rollingStock: (world.rollingStock || []).slice(0, 128),
            props: (world.props || []).slice(0, 512),
            parkedVehicles: parkedSync,
          }
        });
      }
    }

    // Host traffic broadcasting with per-guest AOI and static-field delta
    if (this.isHost && this.remotePlayers.size > 0) {
      this.syncTimer += dt;
      const trafficInterval = this.connections.size > 4 ? 0.16 : 0.14;
      if (this.syncTimer >= trafficInterval) {
        this.syncTimer = 0;
        if (!this.serverSettings.trafficEnabled) {
          this.knownTrafficVehByPeer.clear();
          this.knownTrafficPedByPeer.clear();
          this.broadcastPacket({
            type: 'traffic_sync',
            packetId: this.nextPacketId(),
            trafficEnabled: false,
            vehicles: [],
            pedestrians: []
          });
        } else {
          const r1 = (n: number) => Math.round(n * 10) / 10;
          const r3 = (n: number) => Math.round(n * 1000) / 1000;
          const remotes = this.getRemotePlayersArray();
          const broadDistSq = 2300 * 2300;
          const peerDistSq = 2100 * 2100;
          const pedPeerDistSq = 1850 * 1850;
          const isNearAnyGuest = (x: number, y: number): boolean => {
            for (let i = 0; i < remotes.length; i++) {
              const dx = x - remotes[i].x;
              const dy = y - remotes[i].y;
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
              v.isTrailer
            ) {
              continue;
            }
            if (isNearAnyGuest(v.x, v.y)) {
              candVehs.push(v);
            }
          }

          const candPeds: Pedestrian[] = [];
          for (let i = 0; i < world.pedestrians.length; i++) {
            const p = world.pedestrians[i];
            if (isNearAnyGuest(p.x, p.y)) {
              candPeds.push(p);
            }
          }

          const perPeerMaxVeh = Math.max(14, this.serverSettings.vehicleCount || 15);
          const perPeerMaxPeds = Math.max(18, this.serverSettings.pedestrianCount || 10);

          this.connections.forEach((ctrlConn, peerId) => {
            if (!ctrlConn.open) return;
            if (this.serverSettings.passwordRequired && !this.authenticatedPeers.has(peerId)) return;

            const sendConn = this.getFastOrCtrlConn(peerId);
            if (!sendConn || !sendConn.open || this.isConnCongested(sendConn, 49152)) return;

            const rp = this.remotePlayers.get(peerId);
            const center = rp ? { x: rp.x, y: rp.y } : this.lastLocalHostPos;
            if (!center) return;

            let prevVehSet = this.knownTrafficVehByPeer.get(peerId);
            if (!prevVehSet) {
              prevVehSet = new Set();
            }
            const nextVehSet = new Set<string>();
            const peerVehCandidates: { v: Vehicle; d2: number }[] = [];
            for (let i = 0; i < candVehs.length; i++) {
              const v = candVehs[i];
              const dx = v.x - center.x;
              const dy = v.y - center.y;
              const d2 = dx * dx + dy * dy;
              if (d2 <= peerDistSq) {
                peerVehCandidates.push({ v, d2 });
              }
            }
            if (peerVehCandidates.length > perPeerMaxVeh) {
              peerVehCandidates.sort((a, b) => a.d2 - b.d2);
              peerVehCandidates.length = perPeerMaxVeh;
            }

            const peerVehicles: SyncTrafficVehicle[] = new Array(peerVehCandidates.length);
            for (let i = 0; i < peerVehCandidates.length; i++) {
              const v = peerVehCandidates[i].v;
              nextVehSet.add(v.id);
              const isKnown = prevVehSet.has(v.id);
              const item: SyncTrafficVehicle = {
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
                isParked: v.isParked
              };
              if (v.sirenOn) item.sirenOn = true;
              if (!isKnown) {
                item.type = v.type;
                item.color = v.color;
                item.roofColor = v.roofColor;
                if (v.roofLightbarId && v.roofLightbarId !== 'none') item.roofLightbarId = v.roofLightbarId;
                if (v.liveryId && v.liveryId !== 'none') item.liveryId = v.liveryId;
              }
              peerVehicles[i] = item;
            }
            this.knownTrafficVehByPeer.set(peerId, nextVehSet);

            let prevPedSet = this.knownTrafficPedByPeer.get(peerId);
            if (!prevPedSet) {
              prevPedSet = new Set();
            }
            const nextPedSet = new Set<string>();
            const peerPedCandidates: { p: Pedestrian; d2: number }[] = [];
            for (let i = 0; i < candPeds.length; i++) {
              const p = candPeds[i];
              const dx = p.x - center.x;
              const dy = p.y - center.y;
              const d2 = dx * dx + dy * dy;
              if (d2 <= pedPeerDistSq) {
                peerPedCandidates.push({ p, d2 });
              }
            }
            if (peerPedCandidates.length > perPeerMaxPeds) {
              peerPedCandidates.sort((a, b) => a.d2 - b.d2);
              peerPedCandidates.length = perPeerMaxPeds;
            }

            const peerPeds: SyncPedestrian[] = new Array(peerPedCandidates.length);
            for (let i = 0; i < peerPedCandidates.length; i++) {
              const p = peerPedCandidates[i].p;
              nextPedSet.add(p.id);
              const isKnown = prevPedSet.has(p.id);
              const item: SyncPedestrian = {
                id: p.id,
                x: r1(p.x),
                y: r1(p.y),
                vx: r1(p.vx),
                vy: r1(p.vy),
                angle: r3(p.angle),
                speed: r1(p.speed),
                walkCycle: r3(p.walkCycle)
              };
              if (!isKnown) {
                item.skinColor = p.skinColor;
                item.shirtColor = p.shirtColor;
                item.pantsColor = p.pantsColor;
                item.hairColor = p.hairColor;
              }
              peerPeds[i] = item;
            }
            this.knownTrafficPedByPeer.set(peerId, nextPedSet);

            try {
              sendConn.send({
                type: 'traffic_sync',
                packetId: this.nextPacketId(),
                trafficEnabled: true,
                vehicles: peerVehicles,
                pedestrians: peerPeds
              } as NetworkPacket);
            } catch {}
          });

          // Keep BroadcastChannel working for local multi-tab testing
          if (this.broadcastChannel) {
            try {
              const maxBcVeh = Math.max(24, perPeerMaxVeh * Math.max(1, remotes.length));
              const maxBcPed = Math.max(36, perPeerMaxPeds * Math.max(1, remotes.length));
              const bcVehs: SyncTrafficVehicle[] = [];
              for (let i = 0; i < candVehs.length && bcVehs.length < maxBcVeh; i++) {
                const v = candVehs[i];
                bcVehs.push({
                  id: v.id, type: v.type, x: r1(v.x), y: r1(v.y), vx: r1(v.vx), vy: r1(v.vy),
                  angle: r3(v.angle), speed: r1(v.speed), steerAngle: r3(v.steerAngle),
                  color: v.color, roofColor: v.roofColor, headlightsOn: v.headlightsOn,
                  brakeLightsOn: v.brakeLightsOn, turnSignal: v.turnSignal, isParked: v.isParked
                });
              }
              const bcPeds: SyncPedestrian[] = [];
              for (let i = 0; i < candPeds.length && bcPeds.length < maxBcPed; i++) {
                const p = candPeds[i];
                bcPeds.push({
                  id: p.id, x: r1(p.x), y: r1(p.y), vx: r1(p.vx), vy: r1(p.vy),
                  angle: r3(p.angle), speed: r1(p.speed), walkCycle: r3(p.walkCycle),
                  skinColor: p.skinColor, shirtColor: p.shirtColor, pantsColor: p.pantsColor, hairColor: p.hairColor
                });
              }
              this.broadcastChannel.postMessage({
                type: 'traffic_sync',
                packetId: this.nextPacketId(),
                trafficEnabled: true,
                vehicles: bcVehs,
                pedestrians: bcPeds
              });
            } catch {}
          }
        }
      }
    }

    const hasNewTrafficPacket =
      !this.isHost &&
      Boolean(this.lastTrafficSync) &&
      (this.lastTrafficSync!.seq !== this.lastAppliedTrafficSeq);

    // Build O(1) vehicle lookup map ONLY when needed (new traffic packet or remote vehicles active)
    const needVehLookup = hasNewTrafficPacket || this.remotePlayers.size > 0 || this.flaggedRemoteVehIds.size > 0;
    const vehById = this.syncVehByIdMap;
    if (needVehLookup) {
      vehById.clear();
      for (let i = 0, len = world.vehicles.length; i < len; i++) {
        const v = world.vehicles[i];
        vehById.set(v.id, v);
      }
    }

    // Client applying authoritative traffic & pedestrian sync from Host
    if (!this.isHost && this.lastTrafficSync) {
      const syncData = this.lastTrafficSync;
      const syncSeq = syncData.seq || 1;
      const isTrafficOn = syncData.trafficEnabled !== false && this.serverSettings.trafficEnabled !== false;

      if (!isTrafficOn) {
        this.lastAppliedTrafficSeq = syncSeq;
        if (world.pedestrians.length > 0) {
          world.pedestrians = [];
        }
        this.syncedPeds = [];
        if (this.syncedTrafficVehs.length > 0) {
          this.syncedTrafficVehs = [];
          this.syncedTrafficVehIds.clear();
          world.vehicles = world.vehicles.filter((v) =>
            v.isPlayerControlled ||
            (v as any).isRemoteControlled ||
            v.isParked ||
            v.isDerelict ||
            (v as any).playerOwned ||
            (v as any).isSpawnedByPlayer ||
            v.ownerId === 'player' ||
            Boolean(v.keyId) ||
            v.id === 'evac_ambulance_special' ||
            v.isTrailer
          );
        }
      } else {
        // 1. Reconcile spawns/despawns and target snapshots ONLY when a new traffic_sync packet arrives
        if (hasNewTrafficPacket) {
          this.lastAppliedTrafficSeq = syncSeq;
          const list = syncData.vehicles;
          const recvAt = syncData.receivedAt || now;
          this.syncedTrafficVehs.length = 0;
          this.syncedTrafficVehIds.clear();
          let anyDespawnedVeh = false;

          for (let i = 0; i < list.length; i++) {
            const sv = list[i];
            let v = vehById.get(sv.id);

            if (!v) {
              const vType = sv.type || 'sedan';
              const cfg = CAR_CONFIGS[vType] || CAR_CONFIGS.sedan;
              const col = sv.color || '#64748b';
              v = {
                id: sv.id,
                type: vType,
                x: sv.x,
                y: sv.y,
                vx: sv.vx || 0,
                vy: sv.vy || 0,
                angle: sv.angle,
                steerAngle: sv.steerAngle || 0,
                targetSteerAngle: sv.steerAngle || 0,
                speed: sv.speed || 0,
                lateralVelocity: 0,
                angularVelocity: 0,
                isDrifting: false,
                driftFactor: 0,
                mass: cfg.mass,
                width: cfg.width,
                length: cfg.length,
                wheelBase: cfg.wheelBase,
                color: col,
                roofColor: sv.roofColor || col,
                headlightsOn: Boolean(sv.headlightsOn),
                headlightMode: sv.headlightsOn ? 'low' : 'off',
                brakeLightsOn: Boolean(sv.brakeLightsOn),
                isReversing: false,
                turnSignal: sv.turnSignal || 'none',
                turnSignalTimer: 0,
                requiredFuel: 'ai92',
                engineState: createDefaultEngineState(vType),
                fuelSystem: createDefaultFuelSystem(vType),
                damage: ensureVehicleDamage({ length: cfg.length, width: cfg.width }),
                isPlayerControlled: false,
                isParked: Boolean(sv.isParked),
                targetSpeed: sv.speed || 0,
                currentLaneId: null,
                targetWaypointIndex: 0,
                roofLightbarId: (sv.roofLightbarId || 'none') as Vehicle['roofLightbarId'],
                liveryId: (sv.liveryId || 'none') as Vehicle['liveryId'],
                sirenOn: Boolean(sv.sirenOn)
              } as Vehicle;
              (v as any).isSyncedTraffic = true;
              (v as any)._lastTrafficSyncSeq = syncSeq;
              (v as any)._netSync = { x: sv.x, y: sv.y, vx: sv.vx || 0, vy: sv.vy || 0, angle: sv.angle, receivedAt: recvAt };
              world.vehicles.push(v);
              vehById.set(v.id, v);
              this.syncedTrafficVehs.push(v);
              this.syncedTrafficVehIds.add(v.id);
            } else if (!v.isPlayerControlled && !(v as any).isRemoteControlled) {
              v.vx = sv.vx;
              v.vy = sv.vy;
              v.speed = sv.speed;
              if (typeof sv.steerAngle === 'number') v.steerAngle = sv.steerAngle;
              if (typeof sv.headlightsOn === 'boolean') v.headlightsOn = sv.headlightsOn;
              if (typeof sv.brakeLightsOn === 'boolean') v.brakeLightsOn = sv.brakeLightsOn;
              if (sv.turnSignal) v.turnSignal = sv.turnSignal;
              if (typeof sv.isParked === 'boolean') v.isParked = sv.isParked;
              if (sv.roofLightbarId) v.roofLightbarId = sv.roofLightbarId as Vehicle['roofLightbarId'];
              if (sv.liveryId) v.liveryId = sv.liveryId as Vehicle['liveryId'];
              v.sirenOn = Boolean(sv.sirenOn);
              (v as any).isSyncedTraffic = true;
              (v as any)._lastTrafficSyncSeq = syncSeq;
              const nt = (v as any)._netSync;
              if (nt) {
                nt.x = sv.x;
                nt.y = sv.y;
                nt.vx = sv.vx || 0;
                nt.vy = sv.vy || 0;
                nt.angle = sv.angle;
                nt.receivedAt = recvAt;
              } else {
                (v as any)._netSync = { x: sv.x, y: sv.y, vx: sv.vx || 0, vy: sv.vy || 0, angle: sv.angle, receivedAt: recvAt };
              }
              this.syncedTrafficVehs.push(v);
              this.syncedTrafficVehIds.add(v.id);
            }
          }

          // Check if any previously synced traffic vehicle dropped out; only compact in-place when needed
          for (let i = 0; i < world.vehicles.length; i++) {
            const v = world.vehicles[i];
            if ((v as any).isSyncedTraffic && !this.syncedTrafficVehIds.has(v.id)) {
              anyDespawnedVeh = true;
              break;
            }
          }
          if (anyDespawnedVeh) {
            let writeIdx = 0;
            for (let i = 0; i < world.vehicles.length; i++) {
              const v = world.vehicles[i];
              const keep =
                v.isPlayerControlled ||
                (v as any).isRemoteControlled ||
                v.isParked ||
                v.isDerelict ||
                (v as any).playerOwned ||
                (v as any).isSpawnedByPlayer ||
                v.ownerId === 'player' ||
                Boolean(v.keyId) ||
                v.id === 'evac_ambulance_special' ||
                v.isTrailer ||
                (v as any)._lastTrafficSyncSeq === syncSeq;
              if (keep) {
                world.vehicles[writeIdx++] = v;
              }
            }
            world.vehicles.length = writeIdx;
          }

          // Reconcile pedestrians from Host
          const pedById = this.syncPedByIdMap;
          pedById.clear();
          for (let i = 0; i < world.pedestrians.length; i++) {
            const p = world.pedestrians[i];
            pedById.set(p.id, p);
          }

          const pedList = syncData.pedestrians || [];
          this.syncedPeds.length = 0;
          for (let i = 0; i < pedList.length; i++) {
            const sp = pedList[i];
            let ped = pedById.get(sp.id);

            if (!ped) {
              ped = {
                id: sp.id,
                x: sp.x,
                y: sp.y,
                vx: sp.vx || 0,
                vy: sp.vy || 0,
                angle: sp.angle || 0,
                speed: sp.speed || 0,
                targetSpeed: sp.speed || 0,
                skinColor: sp.skinColor || '#f1c27d',
                shirtColor: sp.shirtColor || '#3b82f6',
                pantsColor: sp.pantsColor || '#1e293b',
                hairColor: sp.hairColor || '#3f2e21',
                walkCycle: sp.walkCycle || 0,
                targetPathId: null,
                targetWaypointIndex: 0,
                routeWaypoints: [],
                isCrossingRoad: false,
                waitingAtCurb: false,
                crosswalkWaitTimer: 0,
                crosswalkCooldownTimer: 0,
                state: (sp.speed || 0) > 1.5 ? 'walking' : 'waiting_light',
                panicTimer: 0,
                behaviorTimer: 0,
                alertBubbleText: null,
                alertBubbleTimer: 0
              };
              (ped as any)._lastTrafficSyncSeq = syncSeq;
              (ped as any)._netSync = { x: sp.x, y: sp.y, vx: sp.vx || 0, vy: sp.vy || 0, angle: sp.angle || 0, walkCycle: sp.walkCycle || 0, receivedAt: recvAt };
              world.pedestrians.push(ped);
              pedById.set(ped.id, ped);
            } else {
              ped.vx = sp.vx;
              ped.vy = sp.vy;
              ped.speed = sp.speed;
              (ped as any)._lastTrafficSyncSeq = syncSeq;
              const nt = (ped as any)._netSync;
              if (nt) {
                nt.x = sp.x;
                nt.y = sp.y;
                nt.vx = sp.vx || 0;
                nt.vy = sp.vy || 0;
                nt.angle = sp.angle || 0;
                nt.walkCycle = sp.walkCycle || 0;
                nt.receivedAt = recvAt;
              } else {
                (ped as any)._netSync = { x: sp.x, y: sp.y, vx: sp.vx || 0, vy: sp.vy || 0, angle: sp.angle || 0, walkCycle: sp.walkCycle || 0, receivedAt: recvAt };
              }
            }
            this.syncedPeds.push(ped);
          }

          // In-place compaction only if pedestrian count changed
          if (world.pedestrians.length !== this.syncedPeds.length) {
            let writeIdx = 0;
            for (let i = 0; i < world.pedestrians.length; i++) {
              const p = world.pedestrians[i];
              if ((p as any)._lastTrafficSyncSeq === syncSeq) {
                world.pedestrians[writeIdx++] = p;
              }
            }
            world.pedestrians.length = writeIdx;
          }
        }

        // 2. Smooth per-frame interpolation over active synced traffic & peds (zero Map/Array allocations)
        const posAlpha = 1 - Math.exp(-12 * dt);
        const angAlpha = 1 - Math.exp(-14 * dt);

        for (let i = 0; i < this.syncedTrafficVehs.length; i++) {
          const v = this.syncedTrafficVehs[i];
          const nt = (v as any)._netSync;
          if (!nt) continue;
          const elapsedSec = Math.max(0, Math.min(0.24, (now - nt.receivedAt) * 0.001));
          const predX = nt.x + nt.vx * elapsedSec;
          const predY = nt.y + nt.vy * elapsedSec;
          const dx = predX - v.x;
          const dy = predY - v.y;
          if (dx * dx + dy * dy > 360 * 360) {
            v.x = predX;
            v.y = predY;
            v.angle = nt.angle;
          } else {
            v.x += dx * posAlpha;
            v.y += dy * posAlpha;
            let dAng = nt.angle - v.angle;
            while (dAng > Math.PI) dAng -= Math.PI * 2;
            while (dAng < -Math.PI) dAng += Math.PI * 2;
            v.angle += dAng * angAlpha;
          }
          if (v.turnSignal !== 'none') {
            v.turnSignalTimer = (v.turnSignalTimer || 0) + dt;
          }
          if (v.sirenOn) {
            v.sirenStrobe = ((v.sirenStrobe || 0) + dt * 16) % (Math.PI * 2);
          }
        }

        for (let i = 0; i < this.syncedPeds.length; i++) {
          const ped = this.syncedPeds[i];
          const nt = (ped as any)._netSync;
          if (!nt) continue;
          const elapsedSec = Math.max(0, Math.min(0.24, (now - nt.receivedAt) * 0.001));
          const predPX = nt.x + nt.vx * elapsedSec;
          const predPY = nt.y + nt.vy * elapsedSec;
          const dx = predPX - ped.x;
          const dy = predPY - ped.y;
          if (dx * dx + dy * dy > 240 * 240) {
            ped.x = predPX;
            ped.y = predPY;
            ped.angle = nt.angle;
          } else {
            ped.x += dx * posAlpha;
            ped.y += dy * posAlpha;
            let dAng = nt.angle - ped.angle;
            while (dAng > Math.PI) dAng -= Math.PI * 2;
            while (dAng < -Math.PI) dAng += Math.PI * 2;
            ped.angle += dAng * angAlpha;
          }
          if ((ped.speed || 0) > 1.0) {
            ped.walkCycle = (ped.walkCycle || 0) + dt * ped.speed * 0.16;
            ped.state = 'walking';
          } else {
            ped.walkCycle = nt.walkCycle;
          }
        }
      }
    }

    // 1. Prune expired speech bubbles
    this.speechBubbles.forEach((bubble, key) => {
      if (bubble.expiresAt <= now) {
        this.speechBubbles.delete(key);
      }
    });

    // 2. Prune timed-out remote players (> 15s no sync/activity) with full peer cleanup
    const hostPeerId = this.activeHostPeerId || `m2d_${this.roomCode}_host`;
    const timedOutPeers: { peerId: string; name: string }[] = [];
    this.remotePlayers.forEach((p, peerId) => {
      const lastAct = this.peerLastActivityAt.get(peerId) || p.lastUpdated || 0;
      if (now - lastAct > 15000) {
        timedOutPeers.push({ peerId, name: p.name });
      }
    });
    for (let i = 0; i < timedOutPeers.length; i++) {
      const tp = timedOutPeers[i];
      if (!this.isHost && tp.peerId === hostPeerId) {
        this.handleServerClosed('Хост перестал отвечать. Соединение потеряно.');
        return;
      }
      this.removePeer(tp.peerId, `${tp.name} вышел из комнаты по таймауту.`, this.isHost);
    }

    // 3. Update or spawn remote players' vehicles in local world
    const activeRemoteVehIds = this.activeRemoteVehIds;
    activeRemoteVehIds.clear();
    const remoteLerp = 1 - Math.exp(-16 * dt);

    this.remotePlayers.forEach((p) => {
      if (p.isInVehicle && p.vehicleState) {
        const vs = p.vehicleState;

        if (this.localDrivenVehicleId && this.localDrivenVehicleId === vs.id) {
          const remoteEntered = typeof p.seatEnteredAt === 'number' && p.seatEnteredAt > 0 ? p.seatEnteredAt : Number.MAX_SAFE_INTEGER;
          const localEntered = this.localSeatEnteredAt > 0 ? this.localSeatEnteredAt : Number.MAX_SAFE_INTEGER;
          const remoteWins =
            remoteEntered !== localEntered
              ? remoteEntered < localEntered
              : (Boolean(p.isHost) && !this.isHost) || (!Boolean(p.isHost) && !this.isHost && this.localPeerId > p.peerId);
          if (remoteWins) {
            this.onLocalSeatConflict?.(vs.id, p.name);
          }
          return;
        }

        activeRemoteVehIds.add(vs.id);
        if (p.trailerState) activeRemoteVehIds.add(p.trailerState.id);
        this.flaggedRemoteVehIds.add(vs.id);
        if (p.trailerState) this.flaggedRemoteVehIds.add(p.trailerState.id);

        let veh = vehById.get(vs.id);

        if (!veh) {
          const cfg = CAR_CONFIGS[vs.type] || CAR_CONFIGS.sedan;
          veh = {
            id: vs.id,
            type: vs.type,
            x: vs.x,
            y: vs.y,
            vx: vs.vx || 0,
            vy: vs.vy || 0,
            angle: vs.angle,
            steerAngle: vs.steerAngle || 0,
            targetSteerAngle: vs.steerAngle || 0,
            speed: vs.speed || 0,
            lateralVelocity: 0,
            angularVelocity: 0,
            isDrifting: false,
            driftFactor: 0,
            mass: cfg.mass,
            width: cfg.width,
            length: cfg.length,
            wheelBase: cfg.wheelBase,
            color: vs.color,
            roofColor: vs.roofColor,
            headlightsOn: vs.headlightsOn,
            headlightMode: vs.headlightMode || 'low',
            brakeLightsOn: vs.brakeLightsOn || false,
            isReversing: vs.isReversing || false,
            turnSignal: vs.turnSignal || 'none',
            turnSignalTimer: 0,
            requiredFuel: 'ai92',
            engineState: createDefaultEngineState(vs.type),
            fuelSystem: createDefaultFuelSystem(vs.type),
            damage: ensureVehicleDamage({ damage: vs.damage as unknown as VehicleDamage, length: cfg.length, width: cfg.width }),
            isPlayerControlled: false,
            isParked: false,
            targetSpeed: 0,
            currentLaneId: null,
            targetWaypointIndex: 0,
            routeWaypoints: [],
            aiState: 'driving',
            inIntersection: false,
            plannedTurn: 'straight',
            stuckTimer: 0,
            honkTimer: 0,
            isHonking: vs.isHonking || false,
            hornEffectTimer: 0,
            sirenOn: vs.sirenOn || false,
            wipersOn: vs.wipersOn || false,
            roofLightbarId: vs.roofLightbarId as any,
            liveryId: vs.liveryId as any,
            frontAttachmentId: vs.frontAttachmentId as any,
            rearAttachmentId: vs.rearAttachmentId as any,
            tractorBladePos: vs.tractorBladePos,
            tractorBladeAngle: vs.tractorBladeAngle,
            tractorBladeFloat: vs.tractorBladeFloat,
            tractorBrushPos: vs.tractorBrushPos,
            isPtoActive: vs.isPtoActive
          };
          (veh as any).isRemoteControlled = true;
          (veh as any).remoteDriverName = p.name;
          (veh as any)._appliedDamageSeq = (p as any)._damageSeq || 0;
          applyPowertrain(veh);
          world.vehicles.push(veh);
          vehById.set(veh.id, veh);
        }

        // Reconcile vehicle type/colors if spawned with fallback earlier
        if (vs.type && veh.type !== vs.type) {
          const cfg = CAR_CONFIGS[vs.type] || CAR_CONFIGS.sedan;
          veh.type = vs.type;
          veh.mass = cfg.mass;
          veh.width = cfg.width;
          veh.length = cfg.length;
          veh.wheelBase = cfg.wheelBase;
        }
        if (vs.color) veh.color = vs.color;
        if (vs.roofColor) veh.roofColor = vs.roofColor;

        // Apply synchronized state to the vehicle & strip synced-traffic flag so host/guests don't fight over it
        (veh as any).isRemoteControlled = true;
        (veh as any).isSyncedTraffic = false;
        delete (veh as any)._netSync;
        (veh as any).remoteDriverName = p.name;
        veh.isPlayerControlled = false;
        veh.isParked = false;

        // Mild velocity dead-reckoning + exponential smooth interpolation
        const leadSec = Math.abs(vs.speed || 0) > 2
          ? Math.max(0, Math.min(0.11, (now - p.lastUpdated) * 0.001))
          : 0;
        const targetX = vs.x + (vs.vx || 0) * leadSec;
        const targetY = vs.y + (vs.vy || 0) * leadSec;
        const dx = targetX - veh.x;
        const dy = targetY - veh.y;
        if (dx * dx + dy * dy > 450 * 450) {
          veh.x = targetX;
          veh.y = targetY;
          veh.angle = vs.angle;
        } else {
          veh.x += dx * remoteLerp;
          veh.y += dy * remoteLerp;
          let angleDiff = vs.angle - veh.angle;
          while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
          while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
          veh.angle += angleDiff * remoteLerp;
        }
        veh.vx = vs.vx;
        veh.vy = vs.vy;
        veh.speed = vs.speed;
        veh.steerAngle = vs.steerAngle;

        // Lights & signals
        veh.headlightsOn = vs.headlightsOn;
        veh.headlightMode = vs.headlightMode;
        veh.brakeLightsOn = vs.brakeLightsOn;
        veh.isReversing = vs.isReversing;
        veh.turnSignal = vs.turnSignal;
        if (veh.turnSignal !== 'none') {
          veh.turnSignalTimer = (veh.turnSignalTimer || 0) + dt;
        }
        veh.sirenOn = vs.sirenOn;
        if (veh.sirenOn) {
          veh.sirenStrobe = ((veh.sirenStrobe || 0) + dt * 16) % (Math.PI * 2);
        }
        veh.wipersOn = vs.wipersOn;
        if (vs.roofLightbarId !== undefined) veh.roofLightbarId = vs.roofLightbarId as any;
        if (vs.liveryId !== undefined) veh.liveryId = vs.liveryId as any;
        if (vs.frontAttachmentId !== undefined) veh.frontAttachmentId = vs.frontAttachmentId as any;
        if (vs.rearAttachmentId !== undefined) veh.rearAttachmentId = vs.rearAttachmentId as any;
        if (vs.tractorBladePos !== undefined) veh.tractorBladePos = vs.tractorBladePos;
        if (vs.tractorBladeAngle !== undefined) veh.tractorBladeAngle = vs.tractorBladeAngle;
        if (vs.tractorBladeFloat !== undefined) veh.tractorBladeFloat = vs.tractorBladeFloat;
        if (vs.tractorBrushPos !== undefined) veh.tractorBrushPos = vs.tractorBrushPos;
        if (vs.isPtoActive !== undefined) veh.isPtoActive = vs.isPtoActive;
        if (vs.hoodOpen !== undefined && veh.engineState) veh.engineState.hoodOpen = vs.hoodOpen;

        // Horn sound and wave
        if (vs.isHonking) {
          veh.isHonking = true;
          veh.hornEffectTimer = 0.25;
          if (!this.lastHonkingVehicles.has(vs.id)) {
            sound.playHorn(vs.type, undefined, { x: veh.x, y: veh.y, vx: veh.vx, vy: veh.vy }, vs.id);
            this.lastHonkingVehicles.add(vs.id);
          }
        } else {
          veh.isHonking = false;
          if (this.lastHonkingVehicles.has(vs.id)) {
            sound.stopHorn(false, vs.id);
            this.lastHonkingVehicles.delete(vs.id);
          }
        }

        // Powertrain & engine
        if (veh.engineState) {
          veh.engineState.engineRunning = vs.engineRunning ?? veh.engineState.engineRunning;
          veh.engineState.engineRPM = vs.engineRPM ?? veh.engineState.engineRPM;
          veh.engineState.temperature = vs.engineTemperature ?? veh.engineState.temperature;
        }

        // Damage & Softbody Geometry: ONLY reconcile when a new damage packet actually arrived
        const pDamageSeq = (p as any)._damageSeq || 0;
        if (vs.damage && (veh as any)._appliedDamageSeq !== pDamageSeq) {
          (veh as any)._appliedDamageSeq = pDamageSeq;
          veh.damage = ensureVehicleDamage({ damage: vs.damage as unknown as VehicleDamage, length: veh.length, width: veh.width });
        }

        // Synchronize Trailer if present
        if (vs.trailerId && p.trailerState) {
          const ts = p.trailerState;
          let trailer = vehById.get(ts.id);
          if (!trailer) {
            const tCfg = CAR_CONFIGS[ts.type] || CAR_CONFIGS.trailer_barrel;
            trailer = {
              id: ts.id,
              type: ts.type,
              x: ts.x,
              y: ts.y,
              vx: ts.vx || 0,
              vy: ts.vy || 0,
              angle: ts.angle,
              steerAngle: 0,
              targetSteerAngle: 0,
              speed: ts.speed || 0,
              lateralVelocity: 0,
              angularVelocity: 0,
              isDrifting: false,
              driftFactor: 0,
              mass: tCfg.mass,
              width: tCfg.width,
              length: tCfg.length,
              wheelBase: tCfg.wheelBase,
              color: ts.color,
              roofColor: ts.roofColor,
              headlightsOn: ts.headlightsOn,
              headlightMode: ts.headlightMode,
              brakeLightsOn: ts.brakeLightsOn,
              isReversing: ts.isReversing,
              turnSignal: ts.turnSignal,
              turnSignalTimer: 0,
              requiredFuel: 'ai92',
              damage: ensureVehicleDamage({ damage: ts.damage as unknown as VehicleDamage, length: tCfg.length, width: tCfg.width }),
              isPlayerControlled: false,
              isParked: false,
              targetSpeed: 0,
              currentLaneId: null,
              targetWaypointIndex: 0,
              routeWaypoints: [],
              aiState: 'driving',
              inIntersection: false,
              plannedTurn: 'straight',
              stuckTimer: 0,
              honkTimer: 0,
              isHonking: false,
              hornEffectTimer: 0,
              isTrailer: true,
              towedById: veh.id,
              trailerDollyAngle: ts.trailerDollyAngle,
              trailerDollyX: ts.trailerDollyX,
              trailerDollyY: ts.trailerDollyY,
              trailerRearX: ts.trailerRearX,
              trailerRearY: ts.trailerRearY
            };
            (trailer as any).isRemoteControlled = true;
            world.vehicles.push(trailer);
            vehById.set(trailer.id, trailer);
          }

          veh.trailerId = trailer.id;
          trailer.towedById = veh.id;
          trailer.isTrailer = true;
          const tdx = ts.x - trailer.x;
          const tdy = ts.y - trailer.y;
          if (tdx * tdx + tdy * tdy > 450 * 450) {
            trailer.x = ts.x;
            trailer.y = ts.y;
            trailer.angle = ts.angle;
          } else {
            trailer.x += tdx * remoteLerp;
            trailer.y += tdy * remoteLerp;
            let tAngDiff = ts.angle - trailer.angle;
            while (tAngDiff > Math.PI) tAngDiff -= Math.PI * 2;
            while (tAngDiff < -Math.PI) tAngDiff += Math.PI * 2;
            trailer.angle += tAngDiff * remoteLerp;
          }
          trailer.trailerDollyAngle = ts.trailerDollyAngle;
          if (ts.trailerRearX !== undefined) trailer.trailerRearX = ts.trailerRearX;
          if (ts.trailerRearY !== undefined) trailer.trailerRearY = ts.trailerRearY;
          trailer.turnSignal = ts.turnSignal;
          trailer.brakeLightsOn = ts.brakeLightsOn;
          (trailer as any).isRemoteControlled = true;
          (trailer as any).isSyncedTraffic = false;
          delete (trailer as any)._netSync;
        }
      }
    });

    // 3b. Release vehicles whose remote driver is gone
    if (this.flaggedRemoteVehIds.size > 0) {
      this.flaggedRemoteVehIds.forEach((id) => {
        if (activeRemoteVehIds.has(id)) return;
        this.flaggedRemoteVehIds.delete(id);
        const v = vehById.get(id) || world.vehicles.find((x) => x.id === id);
        if (!v) return;
        (v as any).isRemoteControlled = false;
        delete (v as any).remoteDriverName;
        if (!v.isPlayerControlled) {
          v.isParked = true;
          v.speed = 0;
          v.vx = 0;
          v.vy = 0;
          v.isHonking = false;
          v.brakeLightsOn = false;
          v.turnSignal = 'none';
        }
        if (this.lastHonkingVehicles.has(id)) {
          sound.stopHorn(false, id);
          this.lastHonkingVehicles.delete(id);
        }
      });
    }
  }

  /**
   * Returns the remote player currently sitting in the driver seat of the given vehicle, if any.
   */
  public getRemoteDriverOf(vehicleId: string): RemotePlayerState | null {
    if (!vehicleId) return null;
    for (const p of this.remotePlayers.values()) {
      if (p.isInVehicle && (p.currentVehicleId === vehicleId || p.vehicleState?.id === vehicleId)) {
        return p;
      }
    }
    return null;
  }

  public getRemotePlayersArray(): RemotePlayerState[] {
    if (this.remotePlayersDirty) {
      this.cachedRemotePlayersArr = Array.from(this.remotePlayers.values());
      this.remotePlayersDirty = false;
    }
    return this.cachedRemotePlayersArr;
  }

  public getSpeechBubbles(): Map<string, SpeechBubble> {
    return this.speechBubbles;
  }
}

export const onlineManager = new OnlineManager();
