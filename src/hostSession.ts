/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import { onlineManager, AntiCheatLevel } from './onlineSystem';
import {
  auth,
  createP2PServerDoc,
  purgeStaleP2PServers,
  removeP2PServerDoc,
  removeP2PServerDocOnUnload,
  updateP2PServerHeartbeat
} from './supabase';

/**
 * Host-side P2P session manager shared across MainMenu, PauseMenu, and OnlineModal.
 *
 * The room itself lives in onlineManager (PeerJS). This module owns the optional entry in the
 * public server catalogue (Supabase `p2p_servers`) and its 10s heartbeat, independent of any React
 * component lifetime, and cleans up on exit / tab close so stale rooms disappear promptly.
 *
 * access = 'all'  -> the room is listed in the server catalogue
 * access = 'code' -> the room is not listed; players need the room code (or an invite)
 */
export type HostAccess = 'all' | 'code';

export const MAP_NAME = 'flatbody';
export const DEFAULT_MAX_PLAYERS = 8;

interface HostSession {
  access: HostAccess;
  maxPlayers: number;
  docId: string | null;
  serverName: string;
  gameMode: string;
  mapName: string;
}

let session: HostSession | null = null;
let heartbeat: number | undefined;
let countSyncTimer: number | undefined;
let unsubOnline: (() => void) | undefined;
let lastReportedCount = -1;
let busy = false;
let registering = false;
const listeners = new Set<() => void>();

const notify = () => listeners.forEach(l => l());

export function subscribeHostSession(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function getHostSession(): Readonly<HostSession> | null {
  return session;
}

export function isHostSessionBusy(): boolean {
  return busy;
}

function stopHeartbeat() {
  if (heartbeat !== undefined) {
    window.clearInterval(heartbeat);
    heartbeat = undefined;
  }
  if (countSyncTimer !== undefined) {
    window.clearTimeout(countSyncTimer);
    countSyncTimer = undefined;
  }
  if (unsubOnline) {
    unsubOnline();
    unsubOnline = undefined;
  }
  lastReportedCount = -1;
}

function startHeartbeat() {
  stopHeartbeat();
  const pushCount = () => {
    if (!session) return;
    if (onlineManager.status !== 'connected' || !onlineManager.isHost) return;
    if (!session.docId) {
      // The listing could not be created earlier (session not restored yet, network blip). Retry instead of
      // leaving a public room unlisted for the whole session.
      if (session.access === 'all' && !registering && !busy) {
        const s = session;
        registering = true;
        void registerInCatalogue(s, onlineManager.localPlayerName, onlineManager.serverSettings)
          .finally(() => { registering = false; });
      }
      return;
    }
    const count = onlineManager.getRemotePlayersArray().length + 1;
    lastReportedCount = count;
    // The error is already logged; the next heartbeat retries.
    updateP2PServerHeartbeat(session.docId, count, 'active').catch(() => {});
  };
  heartbeat = window.setInterval(pushCount, 10000);
  unsubOnline = onlineManager.subscribe(() => {
    if (!session?.docId) return;
    if (onlineManager.status !== 'connected' || !onlineManager.isHost) return;
    const count = onlineManager.getRemotePlayersArray().length + 1;
    if (count === lastReportedCount) return;
    if (countSyncTimer !== undefined) window.clearTimeout(countSyncTimer);
    countSyncTimer = window.setTimeout(() => {
      countSyncTimer = undefined;
      pushCount();
    }, 1000);
  });
}

// Best-effort cleanup when host closes the browser tab
if (typeof window !== 'undefined') {
  const cleanupOnUnload = () => {
    onlineManager.notifyHostClosingOnUnload();
    if (session?.docId) {
      const id = session.docId;
      session.docId = null;
      removeP2PServerDocOnUnload(id);
    }
  };
  window.addEventListener('beforeunload', cleanupOnUnload);
  window.addEventListener('pagehide', cleanupOnUnload);
}

/**
 * Resolves true once the room is really open (the PeerJS broker accepted the host id), false when it failed or
 * did not open in time. The listing must not appear before that, or players see a room nobody can join.
 */
function waitForHostConnected(timeoutMs = 15000): Promise<boolean> {
  return new Promise((resolve) => {
    if (onlineManager.status === 'connected') {
      resolve(true);
      return;
    }
    let done = false;
    let unsub: (() => void) | undefined;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      unsub?.();
      resolve(ok);
    };
    const timer = window.setTimeout(() => finish(onlineManager.status === 'connected'), timeoutMs);
    unsub = onlineManager.subscribe(() => {
      if (onlineManager.status === 'connected') finish(true);
      else if (onlineManager.status === 'error' || onlineManager.status === 'disconnected') finish(false);
    });
  });
}

async function registerInCatalogue(s: HostSession, hostName: string, settings?: any): Promise<void> {
  if (!auth.currentUser) {
    // Only signed-in users can list public rooms in Supabase (enforced by row-level security)
    s.docId = null;
    return;
  }
  try {
    await purgeStaleP2PServers();
    s.docId = await createP2PServerDoc({
      hostUid: auth.currentUser.uid,
      hostName: hostName.slice(0, 64),
      name: s.serverName.slice(0, 80),
      peerId: onlineManager.roomCode.slice(0, 64),
      maxPlayers: s.maxPlayers,
      currentPlayers: onlineManager.getRemotePlayersArray().length + 1,
      mapName: s.mapName || MAP_NAME,
      gameMode: s.gameMode || 'free_roam',
      isPrivate: false,
      status: 'active',
      trafficEnabled: settings?.trafficEnabled ?? true,
      vehicleCount: settings?.vehicleCount ?? 15,
      pedestrianCount: settings?.pedestrianCount ?? 10,
      hasPassword: settings?.passwordRequired || false,
      savePlayerData: settings?.savePlayerData ?? true,
      antiCheat: settings?.antiCheat ?? 'moderate',
      // Tells the server browser this host answers latency probes (older hosts would treat a probe as a player)
      metadata: { probe: 1 }
    });
  } catch (err) {
    console.error('Failed to register server in the catalogue', err);
    s.docId = null;
  }
}

async function unregisterFromCatalogue(s: HostSession): Promise<void> {
  if (!s.docId) return;
  const id = s.docId;
  s.docId = null;
  try {
    await removeP2PServerDoc(id);
  } catch (err) {
    console.error('Failed to remove server from the catalogue', err);
  }
}

/** Opens a new room as host. No-op when this client is already connected to a room. */
export async function openHostSession(opts: {
  access: HostAccess;
  roomCode?: string;
  serverName?: string;
  mapName?: string;
  gameMode?: string;
  maxPlayers?: number;
  nickname?: string;
  trafficEnabled?: boolean;
  vehicleCount?: number;
  pedestrianCount?: number;
  passwordRequired?: boolean;
  savePlayerData?: boolean;
  antiCheat?: AntiCheatLevel;
}): Promise<string | null> {
  if (busy || onlineManager.status === 'connected' || onlineManager.status === 'connecting') return onlineManager.roomCode || null;
  busy = true;
  notify();
  try {
    const nickname = (opts.nickname || onlineManager.localPlayerName || 'Игрок').trim();
    const rawCode = opts.roomCode ? onlineManager.sanitizeRoomCode(opts.roomCode) : '';
    const code = rawCode || ('room-' + Math.floor(1000 + Math.random() * 9000));
    const s: HostSession = {
      access: opts.access,
      maxPlayers: opts.maxPlayers ?? DEFAULT_MAX_PLAYERS,
      docId: null,
      serverName: (opts.serverName || ('Сервер ' + nickname)).trim(),
      gameMode: opts.gameMode || 'free_roam',
      mapName: opts.mapName || MAP_NAME
    };
    session = s;
    const settings = {
      trafficEnabled: opts.trafficEnabled ?? true,
      vehicleCount: opts.vehicleCount ?? 15,
      pedestrianCount: opts.pedestrianCount ?? 10,
      passwordRequired: opts.passwordRequired ?? false,
      savePlayerData: opts.savePlayerData ?? true,
      antiCheat: opts.antiCheat ?? ('moderate' as AntiCheatLevel)
    };
    onlineManager.joinOrCreateRoom(code, nickname, true, s.serverName, settings);
    const roomOpen = await waitForHostConnected();
    if (roomOpen && session === s && s.access === 'all') await registerInCatalogue(s, nickname, settings);
    startHeartbeat();
    return code;
  } finally {
    busy = false;
    notify();
  }
}

/** Switches the open room between "listed for everyone" and "by code only". */
export async function setHostAccess(access: HostAccess): Promise<void> {
  if (busy || onlineManager.status !== 'connected' || !onlineManager.isHost) return;
  busy = true;
  notify();
  try {
    if (!session) {
      session = {
        access,
        maxPlayers: DEFAULT_MAX_PLAYERS,
        docId: null,
        serverName: 'Сервер ' + onlineManager.localPlayerName,
        gameMode: 'free_roam',
        mapName: MAP_NAME
      };
    }
    const s = session;
    if (access === 'code') {
      await unregisterFromCatalogue(s);
    } else if (!s.docId) {
      await registerInCatalogue(s, onlineManager.localPlayerName, onlineManager.serverSettings);
    }
    s.access = access;
    startHeartbeat();
  } finally {
    busy = false;
    notify();
  }
}

/** Leaves the room (host or guest) and removes the catalogue entry if there is one. */
export async function closeHostSession(): Promise<void> {
  if (busy) return;
  busy = true;
  notify();
  try {
    stopHeartbeat();
    const s = session;
    session = null;
    if (s) await unregisterFromCatalogue(s);
    onlineManager.leaveRoom();
  } finally {
    busy = false;
    notify();
  }
}
