/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import Peer from 'peerjs';
import { buildIceServers, onlineManager, PROBE_CONNECTION_LABEL } from './onlineSystem';

/**
 * Round-trip time to a hosted (P2P) server, measured from the server browser.
 *
 * A probe opens a short-lived data channel labelled `probe`, which hosts answer without registering
 * the visitor as a player. Only hosts that announce `metadata.probe` are probed: older hosts would
 * treat the connection as a player and broadcast a leave message when it closes.
 */
const MAX_PARALLEL = 3;
const SAMPLES = 3;
const PROBE_TIMEOUT_MS = 6000;
const BROKER_TIMEOUT_MS = 6000;
const OK_TTL_MS = 45_000;
const FAIL_TTL_MS = 20_000;

type Cached = { ms: number | null; at: number };

class ServerPinger {
  private peer: Peer | null = null;
  private peerReady: Promise<Peer | null> | null = null;
  private cache = new Map<string, Cached>();
  private inflight = new Map<string, Promise<number | null>>();
  private waiting: Array<() => void> = [];
  private active = 0;
  /** hostPeerId -> abort callback, used when the broker reports the host as unreachable */
  private failers = new Map<string, () => void>();

  /** Last known value without starting a probe: undefined = never measured, null = failed. */
  peek(roomCode: string): number | null | undefined {
    const hit = this.cache.get(roomCode);
    return hit ? hit.ms : undefined;
  }

  /** Measured RTT in ms, or null when the host did not answer. */
  ping(roomCode: string, force = false): Promise<number | null> {
    const hit = this.cache.get(roomCode);
    if (!force && hit && Date.now() - hit.at < (hit.ms === null ? FAIL_TTL_MS : OK_TTL_MS)) {
      return Promise.resolve(hit.ms);
    }
    const running = this.inflight.get(roomCode);
    if (running) return running;

    const task = this.schedule(() => this.probe(roomCode)).then((ms) => {
      this.cache.set(roomCode, { ms, at: Date.now() });
      this.inflight.delete(roomCode);
      return ms;
    });
    this.inflight.set(roomCode, task);
    return task;
  }

  /** Closes the probe peer. Safe to call repeatedly; the next ping reopens it. */
  dispose(): void {
    this.waiting = [];
    this.failers.forEach((fail) => fail());
    this.failers.clear();
    this.inflight.clear();
    this.peerReady = null;
    if (this.peer) {
      try { this.peer.destroy(); } catch { /* already closed */ }
      this.peer = null;
    }
  }

  private schedule<T>(job: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve) => {
      const run = () => {
        this.active++;
        job().then(resolve, () => resolve(null as unknown as T)).finally(() => {
          this.active--;
          this.waiting.shift()?.();
        });
      };
      if (this.active < MAX_PARALLEL) run();
      else this.waiting.push(run);
    });
  }

  private ensurePeer(): Promise<Peer | null> {
    if (this.peerReady) return this.peerReady;
    this.peerReady = new Promise<Peer | null>((resolve) => {
      let settled = false;
      const settle = (p: Peer | null) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        if (!p) this.peerReady = null;
        resolve(p);
      };
      let peer: Peer;
      try {
        peer = new Peer(`m2d_probe_${Math.random().toString(36).slice(2, 10)}`, {
          debug: 0,
          config: { iceServers: buildIceServers() }
        });
      } catch {
        settle(null);
        return;
      }
      const timer = window.setTimeout(() => {
        try { peer.destroy(); } catch { /* ignore */ }
        settle(null);
      }, BROKER_TIMEOUT_MS);
      peer.on('open', () => {
        this.peer = peer;
        settle(peer);
      });
      peer.on('error', (err: any) => {
        if (err?.type === 'peer-unavailable') {
          // PeerJS only reports the unreachable id inside the message
          const msg = String(err?.message || '');
          this.failers.forEach((fail, hostId) => { if (msg.includes(hostId)) fail(); });
          return;
        }
        if (!settled) settle(null);
      });
      peer.on('disconnected', () => {
        // Broker dropped us; a fresh peer is created on the next probe
        if (this.peer === peer) {
          this.peer = null;
          this.peerReady = null;
        }
      });
    });
    return this.peerReady;
  }

  private async probe(roomCode: string): Promise<number | null> {
    const peer = await this.ensurePeer();
    if (!peer) return null;
    const hostId = onlineManager.getHostPeerIdForRoom(roomCode);

    return new Promise<number | null>((resolve) => {
      let done = false;
      let best = Infinity;
      let got = 0;
      let sentAt = 0;
      let conn: ReturnType<Peer['connect']> | null = null;

      const finish = (value: number | null) => {
        if (done) return;
        done = true;
        window.clearTimeout(timer);
        this.failers.delete(hostId);
        try { conn?.close(); } catch { /* ignore */ }
        resolve(value);
      };
      const timer = window.setTimeout(
        () => finish(got > 0 ? Math.max(1, Math.round(best)) : null),
        PROBE_TIMEOUT_MS
      );
      this.failers.set(hostId, () => finish(null));

      try {
        conn = peer.connect(hostId, { label: PROBE_CONNECTION_LABEL, reliable: true });
      } catch {
        finish(null);
        return;
      }
      const sendPing = () => {
        sentAt = performance.now();
        try { conn?.send({ type: 'probe_ping', ts: sentAt }); } catch { finish(null); }
      };
      conn.on('open', sendPing);
      conn.on('data', (data: any) => {
        if (!data || data.type !== 'probe_pong' || data.ts !== sentAt) return;
        best = Math.min(best, performance.now() - sentAt);
        got++;
        // The first round trip carries channel warm-up; the minimum of a few is the honest latency
        if (got >= SAMPLES) finish(Math.max(1, Math.round(best)));
        else sendPing();
      });
      conn.on('error', () => finish(got > 0 ? Math.max(1, Math.round(best)) : null));
      conn.on('close', () => finish(got > 0 ? Math.max(1, Math.round(best)) : null));
    });
  }
}

export const serverPinger = new ServerPinger();

/** Colour class by quality, shared by the server list and the HUD badge. */
export function pingTone(ms: number | null | undefined): 'good' | 'mid' | 'bad' | 'none' {
  if (ms === null || ms === undefined) return 'none';
  if (ms < 80) return 'good';
  if (ms < 160) return 'mid';
  return 'bad';
}
