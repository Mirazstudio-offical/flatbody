/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import React, { useEffect, useState } from 'react';
import { Info, TriangleAlert } from 'lucide-react';
import type { Player, PlayerNotification } from '../types';

const MAX_VISIBLE = 3;
const POLL_MS = 150;

interface Toast {
  key: string;
  text: string;
  color: string;
  warning: boolean;
}

/** Older messages carry emoji and exclamation marks, the UI rules allow neither. */
function cleanText(text: string): string {
  return text
    .replace(/[\p{Extended_Pictographic}\uFE0F]/gu, '')
    .replace(/\?!+/g, '?')
    .replace(/!+(?=\s*$)/g, '')
    .replace(/!+/g, '.')
    .trim();
}

/** Newest first, one line per message: a repeat with another number in it replaces the old one. */
function toToasts(list: PlayerNotification[]): Toast[] {
  const out: Toast[] = [];
  const seen = new Set<string>();
  for (let i = list.length - 1; i >= 0 && out.length < MAX_VISIBLE; i--) {
    const n = list[i];
    const text = cleanText(n.text);
    const key = text.replace(/\d+/g, '#');
    if (!text || seen.has(key)) continue;
    seen.add(key);
    out.push({ key, text, color: n.color || '#e2e8f0', warning: n.color === '#ef4444' });
  }
  return out;
}

export const GameNotifications: React.FC<{ playerRef: React.RefObject<Player> }> = ({ playerRef }) => {
  const [toasts, setToasts] = useState<Toast[]>([]);

  useEffect(() => {
    let last = '';
    const id = window.setInterval(() => {
      const next = toToasts(playerRef.current?.notifications ?? []);
      const signature = next.map((t) => t.text).join('\n');
      if (signature === last) return;
      last = signature;
      setToasts(next);
    }, POLL_MS);
    return () => window.clearInterval(id);
  }, [playerRef]);

  return (
    <div id="hud-notifications" className="hud-toasts" role="status" aria-live="polite">
      {toasts.map((t) => {
        const Icon = t.warning ? TriangleAlert : Info;
        return (
          <div key={t.key} className="hud-toast" style={{ borderLeftColor: t.color }}>
            <Icon className="w-4 h-4 flex-none" style={{ color: t.color }} />
            <span>{t.text}</span>
          </div>
        );
      })}
    </div>
  );
};
