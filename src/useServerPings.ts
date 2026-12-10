/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import { useEffect, useState } from 'react';
import type { P2PServerRoom } from './supabase';
import { serverPinger, pingTone } from './serverPing';

const MAX_PROBED = 12;
const REFRESH_MS = 30_000;

/**
 * Latency of the listed servers, keyed by room code (peerId). Only hosts that announce probe support are
 * measured (see serverPing.ts). Pass `active=false` while the list is not on screen: probing stops and the
 * probe connection to the broker is closed.
 */
export function useServerPings(servers: P2PServerRoom[], active: boolean): Record<string, number | null> {
  const [pings, setPings] = useState<Record<string, number | null>>({});
  const [round, setRound] = useState(0);

  const key = active
    ? servers.filter(s => s.metadata?.probe && s.peerId).slice(0, MAX_PROBED).map(s => s.peerId).join('|')
    : '';

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    for (const code of key.split('|')) {
      const known = serverPinger.peek(code);
      if (known !== undefined) setPings(prev => (prev[code] === known ? prev : { ...prev, [code]: known }));
      void serverPinger.ping(code).then(ms => {
        if (!cancelled) setPings(prev => (prev[code] === ms ? prev : { ...prev, [code]: ms }));
      });
    }
    const timer = window.setTimeout(() => setRound(r => r + 1), REFRESH_MS);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [key, round]);

  useEffect(() => {
    if (!key) serverPinger.dispose();
  }, [key]);
  useEffect(() => () => serverPinger.dispose(), []);

  return pings;
}

export interface PingView {
  label: string;
  color: string;
  hint: string;
}

/** Text, colour and tooltip for one server's ping cell. */
export function describeServerPing(srv: P2PServerRoom, pings: Record<string, number | null>): PingView {
  const supported = !!srv.metadata?.probe;
  const ms = supported ? pings[srv.peerId] : null;
  const tone = pingTone(ms);
  const color = tone === 'good' ? '#9ac985' : tone === 'mid' ? '#e0ab45' : tone === 'bad' ? '#d9745a' : '#a29e93';
  const label = !supported ? '—' : ms === undefined ? '…' : ms === null ? '—' : `${ms} мс`;
  const hint = !supported
    ? 'Хост работает на старой версии: пинг недоступен'
    : ms === null ? 'Хост не ответил на проверку связи' : 'Задержка до хоста сервера';
  return { label, color, hint };
}
