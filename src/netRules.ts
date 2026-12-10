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
