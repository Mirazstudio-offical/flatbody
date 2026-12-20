/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import {
  WORLD_MAP_GZIP_CHUNK_CHARS,
  WORLD_MAP_RAW_CHUNK_CHARS,
  type WorldMapSnapshot,
} from './worldMapSnapshot';

export type WorldMapEncoding = 'gzip-b64' | 'raw-json';

export interface EncodedWorldMapPayload {
  encoding: WorldMapEncoding;
  totalBytes: number;
  chunks: string[];
  worldWidth: number;
  worldHeight: number;
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const sub = bytes.subarray(i, Math.min(i + CHUNK, bytes.length));
    parts.push(String.fromCharCode.apply(null, Array.from(sub)));
  }
  return btoa(parts.join(''));
}

export function base64ToUint8Array(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

export function splitStringIntoChunks(text: string, chunkChars: number): string[] {
  if (!text) return [''];
  const chunks: string[] = [];
  for (let i = 0; i < text.length; i += chunkChars) {
    chunks.push(text.slice(i, i + chunkChars));
  }
  return chunks;
}

async function gzipCompressUtf8(text: string): Promise<Uint8Array> {
  const input = new TextEncoder().encode(text);
  const cs = new CompressionStream('gzip');
  const writer = cs.writable.getWriter();
  const reader = cs.readable.getReader();

  const outChunks: Uint8Array[] = [];
  let totalLen = 0;

  const writePromise = (async () => {
    try {
      await writer.write(input);
      await writer.close();
    } catch (err) {
      await reader.cancel(err).catch(() => {});
      throw err;
    }
  })();

  const readPromise = (async () => {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        outChunks.push(value);
        totalLen += value.byteLength;
      }
    }
  })();

  await Promise.all([writePromise, readPromise]);

  const result = new Uint8Array(totalLen);
  let offset = 0;
  for (let i = 0; i < outChunks.length; i++) {
    result.set(outChunks[i], offset);
    offset += outChunks[i].byteLength;
  }
  return result;
}

async function gzipDecompressUtf8(bytes: Uint8Array): Promise<string> {
  const ds = new DecompressionStream('gzip');
  const writer = ds.writable.getWriter();
  const reader = ds.readable.getReader();
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);

  const outChunks: Uint8Array[] = [];
  let totalLen = 0;

  const writePromise = (async () => {
    try {
      await writer.write(copy);
      await writer.close();
    } catch (err) {
      await reader.cancel(err).catch(() => {});
      throw err;
    }
  })();

  const readPromise = (async () => {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        outChunks.push(value);
        totalLen += value.byteLength;
      }
    }
  })();

  await Promise.all([writePromise, readPromise]);

  const result = new Uint8Array(totalLen);
  let offset = 0;
  for (let i = 0; i < outChunks.length; i++) {
    result.set(outChunks[i], offset);
    offset += outChunks[i].byteLength;
  }
  return new TextDecoder().decode(result);
}

export async function encodeWorldMapSnapshot(snapshot: WorldMapSnapshot): Promise<EncodedWorldMapPayload> {
  const json = JSON.stringify(snapshot);
  if (typeof CompressionStream !== 'undefined' && typeof btoa === 'function') {
    try {
      const compressed = await gzipCompressUtf8(json);
      const b64 = uint8ArrayToBase64(compressed);
      return {
        encoding: 'gzip-b64',
        totalBytes: compressed.byteLength,
        chunks: splitStringIntoChunks(b64, WORLD_MAP_GZIP_CHUNK_CHARS),
        worldWidth: snapshot.width,
        worldHeight: snapshot.height,
      };
    } catch {
      // Fallback to raw JSON chunks if browser CompressionStream fails
    }
  }
  return {
    encoding: 'raw-json',
    totalBytes: json.length,
    chunks: splitStringIntoChunks(json, WORLD_MAP_RAW_CHUNK_CHARS),
    worldWidth: snapshot.width,
    worldHeight: snapshot.height,
  };
}

export async function decodeWorldMapChunks(
  encoding: WorldMapEncoding,
  chunks: string[]
): Promise<WorldMapSnapshot> {
  const joined = chunks.join('');
  let jsonText: string;
  if (encoding === 'gzip-b64') {
    if (typeof DecompressionStream === 'undefined' || typeof atob !== 'function') {
      throw new Error('Браузер не поддерживает распаковку gzip-потока карты сервера.');
    }
    const bytes = base64ToUint8Array(joined);
    jsonText = await gzipDecompressUtf8(bytes);
  } else {
    jsonText = joined;
  }
  const parsed = JSON.parse(jsonText);
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.roads)) {
    throw new Error('Полученная от хоста карта повреждена.');
  }
  return parsed as WorldMapSnapshot;
}
