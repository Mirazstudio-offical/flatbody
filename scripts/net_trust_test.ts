/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
// Guests must not control the room. Run: npx tsx scripts/net_trust_test.ts
const store = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, String(v)),
  removeItem: (k: string) => void store.delete(k),
};

async function main() {
  await import('../src/softbodyDamage'); // load order used by the game
  const { onlineManager } = await import('../src/onlineSystem');
  const net = onlineManager as any;

  const HOST = 'm2d_test_host';
  const EVIL = 'm2d_test_cli_evil';
  const OTHER = 'm2d_test_cli_other';
  let failed = 0;
  let seq = 0;
  const check = (name: string, ok: boolean) => {
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`);
    if (!ok) failed++;
  };
  const sent: Record<string, any[]> = {};
  const conn = (id: string) => ({ open: true, send: (p: any) => (sent[id] ||= []).push(p), close() {} });
  const receive = (from: string, packet: any) =>
    net.handleIncomingPacket({ packetId: `t${++seq}`, ...packet }, 'webrtc', from);
  const relayed = (type: string) => (sent[OTHER] || []).some((p) => p.type === type);

  net.roomCode = 'test';
  net.status = 'connected';

  // Host side
  net.isHost = true;
  net.localPeerId = HOST;
  net.activeHostPeerId = HOST;
  net.connections.set(EVIL, conn(EVIL));
  net.connections.set(OTHER, conn(OTHER));
  net.activeNickByPeer.set(EVIL, 'evil');
  net.activeNickByPeer.set(OTHER, 'other');
  net.serverSettings.passwordRequired = false;
  net.serverSettings.vehicleCount = 5;

  receive(EVIL, { type: 'server_settings', settings: { vehicleCount: 99 } });
  check('гость не меняет настройки хоста', net.serverSettings.vehicleCount === 5);
  check('настройки гостя не уходят другим', !relayed('server_settings'));

  for (const type of ['world_state_sync', 'world_delta', 'traffic_sync', 'room_info']) {
    receive(EVIL, { type, worldState: {}, vehicles: [], pedestrians: [], hostPeerId: EVIL, players: [] });
    check(`хост не пересылает ${type} от гостя`, !relayed(type));
  }
  check('гость не подменяет id хоста', net.activeHostPeerId === HOST);

  net.remotePlayers.set(OTHER, { peerId: OTHER, name: 'other' });
  receive(EVIL, { type: 'leave', peerId: OTHER, name: 'other' });
  check('гость не выгоняет чужим leave', net.remotePlayers.has(OTHER) && !relayed('leave'));
  net.connections.set(OTHER, conn(OTHER));

  const chat = (over: object) => ({
    type: 'chat',
    message: { id: `m${seq}`, senderPeerId: EVIL, senderName: 'evil', text: 'hi', timestamp: 0, ...over },
  });
  receive(EVIL, chat({ isSystem: true, senderName: 'СЕРВЕР' }));
  receive(EVIL, chat({ senderPeerId: OTHER }));
  check('поддельный чат не проходит', !relayed('chat'));
  receive(EVIL, chat({}));
  check('обычный чат гостя пересылается', relayed('chat'));

  // Guest side
  net.isHost = false;
  net.localPeerId = OTHER;
  net.connections.clear();
  receive(EVIL, { type: 'server_settings', settings: { vehicleCount: 42 } });
  check('гость не слушает чужое подключение', net.serverSettings.vehicleCount === 5);
  receive(HOST, { type: 'server_settings', settings: { vehicleCount: 7 } });
  check('настройки от хоста применяются', net.serverSettings.vehicleCount === 7);

  console.log(failed ? `Провалено: ${failed}` : 'Все проверки прошли');
  process.exit(failed ? 1 : 0);
}

main();
