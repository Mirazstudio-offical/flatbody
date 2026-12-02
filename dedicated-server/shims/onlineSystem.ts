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
