/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
// Timing and ordering rules shared by the browser client and the dedicated server.
export const HOST_SILENCE_MS = 20_000;
export const PEER_SILENCE_MS = 30_000;
/** A nickname holder silent for this long (guests ping every 2s) may be replaced by a new login. */
export const NICK_TAKEOVER_MS = 7_000;
export const CONNECT_TIMEOUT_MS = 25_000;
export const LOCAL_STALL_MS = 5_000;

export function isStaleSync(previous: number | undefined, incoming: number | undefined): boolean {
  return typeof previous === 'number' && typeof incoming === 'number' && incoming <= previous;
}

/** Packets only a room host may originate: a host never accepts them from anyone. */
const HOST_ONLY_PACKETS: ReadonlySet<string> = new Set([
  'room_info', 'auth_challenge', 'auth_result', 'server_settings', 'traffic_sync', 'world_state_sync',
  'world_delta', 'world_action_result', 'world_map_meta', 'world_map_chunk', 'kick', 'teleport',
  'player_save_restore', 'pong',
]);

/** The only guest packets a host forwards to the other guests. */
export const RELAYED_PACKETS: ReadonlySet<string> = new Set(['sync', 'chat', 'leave']);

/**
 * Trust check for an incoming packet. senderPeerId is the id of the connection the
 * packet arrived on (absent for same-browser BroadcastChannel tabs).
 */
export function isPacketAllowed(
  packet: any,
  isHost: boolean,
  senderPeerId: string | undefined,
  hostPeerId: string
): boolean {
  if (!isHost) {
    // Star topology: a guest only ever listens to its host.
    return !senderPeerId || senderPeerId === hostPeerId;
  }
  if (HOST_ONLY_PACKETS.has(packet.type)) return false;
  if (packet.type === 'chat' && packet.message?.isSystem) return false;
  if (!senderPeerId) return true;
  // A guest may only speak for itself.
  if ('peerId' in packet && packet.peerId !== senderPeerId) return false;
  if (packet.type === 'sync' && packet.player?.peerId !== senderPeerId) return false;
  if (packet.type === 'chat' && packet.message?.senderPeerId !== senderPeerId) return false;
  return true;
}
