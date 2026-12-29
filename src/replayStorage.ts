/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type { ReplayFrame, ReplayMetadata, ReplayRecording } from './replayTypes';

const DB_NAME = 'FlatbodyReplaysDB';
const DB_VERSION = 1;
const STORE_META = 'meta';
const STORE_CHUNKS = 'chunks';
const CHUNK_SIZE = 240; // ~10s at 24fps per IndexedDB record

interface ReplayChunkRecord {
  key: string; // `${replayId}:${chunkIndex}`
  replayId: string;
  chunkIndex: number;
  frames: ReplayFrame[];
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openReplayDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB недоступен в этом браузере'));
  }
  if (!dbPromise) {
    dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_CHUNKS)) {
          const store = db.createObjectStore(STORE_CHUNKS, { keyPath: 'key' });
          store.createIndex('byReplay', 'replayId', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        dbPromise = null;
        reject(req.error || new Error('Не удалось открыть базу повторов'));
      };
    });
  }
  return dbPromise;
}

export async function listReplayMetas(): Promise<ReplayMetadata[]> {
  try {
    const db = await openReplayDb();
    return await new Promise<ReplayMetadata[]>((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).getAll();
      req.onsuccess = () => {
        const list = (req.result || []) as ReplayMetadata[];
        list.sort((a, b) => b.createdAt - a.createdAt);
        resolve(list);
      };
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('[ReplayStorage] listReplayMetas error:', err);
    return [];
  }
}

export async function saveReplayRecording(recording: ReplayRecording): Promise<void> {
  const db = await openReplayDb();
  const { meta, frames } = recording;

  let sizeBytesEstimate = 0;
  try {
    const sampleCount = Math.min(frames.length, 10);
    if (sampleCount > 0) {
      let sampleBytes = 0;
      for (let i = 0; i < sampleCount; i++) {
        sampleBytes += JSON.stringify(frames[Math.floor((i * frames.length) / sampleCount)]).length;
      }
      sizeBytesEstimate = Math.round((sampleBytes / sampleCount) * frames.length);
    }
  } catch {
    sizeBytesEstimate = 0;
  }

  const finalMeta: ReplayMetadata = {
    ...meta,
    frameCount: frames.length,
    sizeBytesEstimate,
  };

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_META, STORE_CHUNKS], 'readwrite');
    const metaStore = tx.objectStore(STORE_META);
    const chunkStore = tx.objectStore(STORE_CHUNKS);

    metaStore.put(finalMeta);

    for (let i = 0, chunkIndex = 0; i < frames.length; i += CHUNK_SIZE, chunkIndex++) {
      const chunk: ReplayChunkRecord = {
        key: `${finalMeta.id}:${chunkIndex}`,
        replayId: finalMeta.id,
        chunkIndex,
        frames: frames.slice(i, i + CHUNK_SIZE),
      };
      chunkStore.put(chunk);
    }

    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Прервана запись повтора'));
  });
}

export async function loadReplayRecording(replayId: string): Promise<ReplayRecording | null> {
  const db = await openReplayDb();
  return await new Promise<ReplayRecording | null>((resolve, reject) => {
    const tx = db.transaction([STORE_META, STORE_CHUNKS], 'readonly');
    const metaReq = tx.objectStore(STORE_META).get(replayId);
    const chunksReq = tx.objectStore(STORE_CHUNKS).index('byReplay').getAll(replayId);

    tx.oncomplete = () => {
      const meta = metaReq.result as ReplayMetadata | undefined;
      if (!meta) {
        resolve(null);
        return;
      }
      const chunkRecords = ((chunksReq.result || []) as ReplayChunkRecord[]).sort(
        (a, b) => a.chunkIndex - b.chunkIndex
      );
      const frames: ReplayFrame[] = [];
      for (const ch of chunkRecords) {
        for (let i = 0; i < ch.frames.length; i++) {
          frames.push(ch.frames[i]);
        }
      }
      resolve({ meta, frames });
    };
    tx.onerror = () => reject(tx.error);
  });
}

export async function renameReplayRecording(replayId: string, newTitle: string): Promise<void> {
  const db = await openReplayDb();
  const trimmed = newTitle.trim();
  if (!trimmed) return;

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_META, 'readwrite');
    const store = tx.objectStore(STORE_META);
    const getReq = store.get(replayId);
    getReq.onsuccess = () => {
      const meta = getReq.result as ReplayMetadata | undefined;
      if (meta) {
        meta.title = trimmed;
        store.put(meta);
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteReplayRecording(replayId: string): Promise<void> {
  const db = await openReplayDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_META, STORE_CHUNKS], 'readwrite');
    tx.objectStore(STORE_META).delete(replayId);
    const chunkIndex = tx.objectStore(STORE_CHUNKS).index('byReplay');
    const keysReq = chunkIndex.getAllKeys(replayId);
    keysReq.onsuccess = () => {
      const keys = keysReq.result || [];
      const chunkStore = tx.objectStore(STORE_CHUNKS);
      for (const k of keys) {
        chunkStore.delete(k);
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function formatReplayBytes(bytes: number | undefined): string {
  if (!bytes || bytes <= 0) return '< 1 МБ';
  const mb = bytes / (1024 * 1024);
  if (mb < 1) return `${Math.max(1, Math.round(bytes / 1024))} КБ`;
  return `${mb.toFixed(1)} МБ`;
}
