/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
/**
 * Служебные данные слота сохранения: заголовок, время игры, миниатюра и резервная копия.
 */

/** Минимальный возраст копии. Автосохранение пишет каждые 25 с, копия "на шаг назад" была бы бесполезна. */
export const BACKUP_INTERVAL_MS = 10 * 60 * 1000;

const THUMB_W = 320;
const THUMB_H = 170;

/** Имена, которые игра придумала сама (в них зашита улица или точка старта на момент создания). */
const AUTO_NAME = /^(Авто · |Улица: |Карьера: |Freeroam: )/;

export interface SlotInfo {
  name?: string;
  /** Игрок задал имя сам: показываем его вместо улицы. */
  renamed?: boolean;
  streetName?: string;
  /** Настоящее (не игровое) время записи, мс. У старых сохранений отсутствует. */
  savedAt?: number;
  thumbnail?: string;
  /** Кандидат в резервную копию. */
  checkpoint?: any;
  /** Состояние не моложе BACKUP_INTERVAL_MS на момент, когда стало копией. */
  backup?: any;
}

export function hasCustomName(save: SlotInfo): boolean {
  return Boolean(save.name && (save.renamed || !AUTO_NAME.test(save.name)));
}

export function getSaveTitle(save: SlotInfo): string {
  if (hasCustomName(save)) return save.name!;
  return save.streetName || save.name || 'flatbody';
}

const plural = (n: number, forms: [string, string, string]) => {
  const d = n % 10;
  const h = n % 100;
  if (d === 1 && h !== 11) return forms[0];
  if (d >= 2 && d <= 4 && (h < 12 || h > 14)) return forms[1];
  return forms[2];
};

export function formatPlayedAgo(savedAt: number, now = Date.now()): string {
  const mins = Math.floor((now - savedAt) / 60000);
  if (mins < 1) return 'только что';
  if (mins < 60) return `${mins} ${plural(mins, ['минуту', 'минуты', 'минут'])} назад`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} ${plural(hours, ['час', 'часа', 'часов'])} назад`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} ${plural(days, ['день', 'дня', 'дней'])} назад`;
  return new Date(savedAt).toLocaleDateString('ru-RU');
}

const withoutCopies = <T extends SlotInfo>(save: T): T => {
  const { checkpoint: _c, backup: _b, ...rest } = save;
  return rest as T;
};

/** Что положить в checkpoint и backup новой записи поверх existing. */
export function rotateBackup(existing: SlotInfo | undefined, now = Date.now()): Pick<SlotInfo, 'checkpoint' | 'backup'> {
  if (!existing) return {};
  const { checkpoint, backup } = existing;
  if (!checkpoint) return { checkpoint: withoutCopies(existing), backup };
  if (now - (checkpoint.savedAt || 0) < BACKUP_INTERVAL_MS) return { checkpoint, backup };
  return { checkpoint: withoutCopies(existing), backup: checkpoint };
}

/** Меняет текущее состояние и копию местами, поэтому откат можно отменить повторным нажатием. */
export function swapWithBackup<T extends SlotInfo & { id?: string }>(save: T): T {
  if (!save.backup) return save;
  return {
    ...save.backup,
    id: save.id,
    name: save.name,
    renamed: save.renamed,
    backup: withoutCopies(save)
  };
}

/** Уменьшенный центр игрового кадра. Если холст недоступен для чтения, вернёт undefined. */
export function captureThumbnail(source: HTMLCanvasElement | null): string | undefined {
  if (!source || !source.width || !source.height) return undefined;
  try {
    const target = document.createElement('canvas');
    target.width = THUMB_W;
    target.height = THUMB_H;
    const ctx = target.getContext('2d');
    if (!ctx) return undefined;
    const sw = Math.min(source.width, source.height * (THUMB_W / THUMB_H)) * 0.6;
    const sh = sw * (THUMB_H / THUMB_W);
    ctx.drawImage(source, (source.width - sw) / 2, (source.height - sh) / 2, sw, sh, 0, 0, THUMB_W, THUMB_H);
    return target.toDataURL('image/jpeg', 0.72);
  } catch {
    return undefined;
  }
}

/** Постоянный номер фона для мира без миниатюры. */
export function stableIndex(key: string): number {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0;
  return Math.abs(h);
}
