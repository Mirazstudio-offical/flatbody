/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
/** Minimal ZIP reader for mod archives (stored and deflate entries, no ZIP64, no encryption). */

export const ZIP_LIMITS = {
  archiveBytes: 32 * 1024 * 1024,
  totalBytes: 96 * 1024 * 1024,
  files: 800
};

const u16 = (v: DataView, o: number) => v.getUint16(o, true);
const u32 = (v: DataView, o: number) => v.getUint32(o, true);

/** Inflates a raw deflate stream, aborting as soon as the output grows past `limit` (zip bombs). */
async function inflateRaw(data: Uint8Array, limit: number): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Браузер не умеет распаковывать архивы. Обновите браузер');
  }
  const reader = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      void reader.cancel();
      throw new Error('Распакованный архив слишком большой');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.length; }
  return out;
}

/** Returns a safe relative path, or null for directory entries and OS junk. Throws on traversal. */
function cleanPath(raw: string): string | null {
  const p = raw.replace(/\\/g, '/');
  if (p.endsWith('/')) return null;
  const parts = p.split('/').filter(s => s !== '' && s !== '.');
  if (p.startsWith('/') || parts.some(s => s === '..' || s.includes('\0') || s.includes(':'))) {
    throw new Error('В архиве есть недопустимый путь: ' + raw);
  }
  if (!parts.length || parts[0] === '__MACOSX' || parts[parts.length - 1] === '.DS_Store' || parts[parts.length - 1] === 'Thumbs.db') return null;
  return parts.join('/');
}

export async function readZip(buffer: ArrayBuffer): Promise<Map<string, Uint8Array>> {
  if (buffer.byteLength > ZIP_LIMITS.archiveBytes) throw new Error('Архив больше 32 МБ');
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  let eocd = -1;
  for (let i = buffer.byteLength - 22; i >= 0 && i >= buffer.byteLength - 22 - 65535; i--) {
    if (u32(view, i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Файл не является ZIP-архивом');
  const count = u16(view, eocd + 10);
  let off = u32(view, eocd + 16);
  if (count === 0xffff || off === 0xffffffff) throw new Error('ZIP64 не поддерживается');
  if (count > ZIP_LIMITS.files) throw new Error('В архиве слишком много файлов');

  const decoder = new TextDecoder('utf-8');
  const files = new Map<string, Uint8Array>();
  let total = 0;
  for (let n = 0; n < count; n++) {
    if (off + 46 > buffer.byteLength || u32(view, off) !== 0x02014b50) throw new Error('Архив повреждён');
    const flags = u16(view, off + 8);
    const method = u16(view, off + 10);
    const packed = u32(view, off + 20);
    const nameLen = u16(view, off + 28);
    const extraLen = u16(view, off + 30);
    const commentLen = u16(view, off + 32);
    const local = u32(view, off + 42);
    const name = decoder.decode(bytes.subarray(off + 46, off + 46 + nameLen));
    off += 46 + nameLen + extraLen + commentLen;

    const path = cleanPath(name);
    if (!path) continue;
    if (flags & 1) throw new Error('Зашифрованные архивы не поддерживаются');
    if (local + 30 > buffer.byteLength || u32(view, local) !== 0x04034b50) throw new Error('Архив повреждён');
    const start = local + 30 + u16(view, local + 26) + u16(view, local + 28);
    if (start + packed > buffer.byteLength) throw new Error('Архив повреждён');
    const raw = bytes.subarray(start, start + packed);
    let data: Uint8Array;
    if (method === 0) data = raw.slice();
    else if (method === 8) data = await inflateRaw(raw, ZIP_LIMITS.totalBytes - total);
    else throw new Error('Неподдерживаемый метод сжатия в архиве');
    total += data.length;
    if (total > ZIP_LIMITS.totalBytes) throw new Error('Распакованный архив слишком большой');
    files.set(path, data);
  }
  return files;
}
