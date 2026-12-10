/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
// Headless bridge between src/aiTraffic.ts + src/pedestrianSystem.ts and the dedicated server's connected players
export interface ShimRemotePlayer {
  peerId: string;
  name: string;
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  angle?: number;
  speed?: number;
  isInVehicle?: boolean;
  currentVehicleId?: string | null;
}

let activePlayers: ShimRemotePlayer[] = [];

export function setDedicatedRemotePlayers(players: ShimRemotePlayer[]): void {
  activePlayers = players;
}

export const onlineManager = {
  status: 'connected' as const,
  isHost: true,
  roomCode: 'dedicated',
  localPlayerName: 'DedicatedServer',
  getRemotePlayersArray(): ShimRemotePlayer[] {
    return activePlayers;
  },
};
