/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
/**
 * Self-contained EBML / WebM muxer + WebCodecs VideoEncoder wrapper.
 * Supports VP9 (`vp09.00.10.08` / `vp09.00.41.08`) and VP8 (`vp8`) with
 * synthetic frame timestamps so offline frame-by-frame rendering (e.g. 5 fps -> 24 fps)
 * produces a perfectly smooth native 24 fps WebM video.
 */

export function isWebCodecsWebmSupported(): boolean {
  return (
    typeof VideoEncoder !== 'undefined' &&
    typeof VideoFrame !== 'undefined' &&
    typeof VideoEncoder.isConfigSupported === 'function'
  );
}

interface SupportedCodecInfo {
  codecString: string;
  webmCodecId: 'V_VP9' | 'V_VP8';
}

async function selectSupportedWebmCodec(
  width: number,
  height: number,
  fps: number,
  bitrate: number
): Promise<SupportedCodecInfo | null> {
  if (!isWebCodecsWebmSupported()) return null;
  const candidates: SupportedCodecInfo[] = [
    { codecString: 'vp09.00.10.08', webmCodecId: 'V_VP9' },
    { codecString: 'vp09.00.41.08', webmCodecId: 'V_VP9' },
    { codecString: 'vp8', webmCodecId: 'V_VP8' },
  ];
  for (const c of candidates) {
    try {
      const res = await VideoEncoder.isConfigSupported({
        codec: c.codecString,
        width,
        height,
        bitrate,
        framerate: fps,
      });
      if (res.supported) return c;
    } catch {
      // try next codec
    }
  }
  return null;
}

function encodeEbmlVintSize(size: number): Uint8Array {
  if (size < 0) {
    return new Uint8Array([0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]);
  }
  if (size < 0x7f) {
    return new Uint8Array([0x80 | size]);
  }
  if (size < 0x3fff) {
    return new Uint8Array([0x40 | (size >> 8), size & 0xff]);
  }
  if (size < 0x1fffff) {
    return new Uint8Array([0x20 | (size >> 16), (size >> 8) & 0xff, size & 0xff]);
  }
  if (size < 0x0fffffff) {
    return new Uint8Array([
      0x10 | (size >>> 24),
      (size >>> 16) & 0xff,
      (size >>> 8) & 0xff,
      size & 0xff,
    ]);
  }
  // 8-byte VINT
  const hi = Math.floor(size / 0x100000000);
  const lo = size >>> 0;
  return new Uint8Array([
    0x01,
    (hi >>> 16) & 0xff,
    (hi >>> 8) & 0xff,
    hi & 0xff,
    (lo >>> 24) & 0xff,
    (lo >>> 16) & 0xff,
    (lo >>> 8) & 0xff,
    lo & 0xff,
  ]);
}

function concatBytes(chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (let i = 0; i < chunks.length; i++) total += chunks[i].length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (let i = 0; i < chunks.length; i++) {
    out.set(chunks[i], offset);
    offset += chunks[i].length;
  }
  return out;
}

function ebmlEl(idBytes: number[], payload: Uint8Array): Uint8Array {
  return concatBytes([new Uint8Array(idBytes), encodeEbmlVintSize(payload.length), payload]);
}

function ebmlUint(idBytes: number[], val: number): Uint8Array {
  if (val === 0) return ebmlEl(idBytes, new Uint8Array([0]));
  const bytes: number[] = [];
  let v = Math.floor(val);
  while (v > 0) {
    bytes.unshift(v & 0xff);
    v = Math.floor(v / 256);
  }
  return ebmlEl(idBytes, new Uint8Array(bytes));
}

function ebmlFloat64(idBytes: number[], val: number): Uint8Array {
  const buf = new ArrayBuffer(8);
  new DataView(buf).setFloat64(0, val, false);
  return ebmlEl(idBytes, new Uint8Array(buf));
}

function ebmlStr(idBytes: number[], s: string): Uint8Array {
  return ebmlEl(idBytes, new TextEncoder().encode(s));
}

interface EncodedBlock {
  timeMs: number;
  isKey: boolean;
  data: Uint8Array;
}

export class OfflineWebmVideoWriter {
  private encoder: VideoEncoder | null = null;
  private width: number;
  private height: number;
  private fps: number;
  private codecId: 'V_VP9' | 'V_VP8' = 'V_VP9';
  private blocks: EncodedBlock[] = [];
  private encodeError: Error | null = null;
  private closed = false;

  constructor(width: number, height: number, fps: number) {
    this.width = width;
    this.height = height;
    this.fps = fps;
  }

  public async init(bitrateBps?: number): Promise<boolean> {
    const evenW = Math.max(2, this.width & ~1);
    const evenH = Math.max(2, this.height & ~1);
    this.width = evenW;
    this.height = evenH;

    const targetBitrate = bitrateBps ?? Math.round(Math.max(4_500_000, evenW * evenH * 6));
    const codec = await selectSupportedWebmCodec(evenW, evenH, this.fps, targetBitrate);
    if (!codec) return false;
    this.codecId = codec.webmCodecId;

    this.encoder = new VideoEncoder({
      output: (chunk) => {
        const copy = new Uint8Array(chunk.byteLength);
        chunk.copyTo(copy);
        this.blocks.push({
          timeMs: Math.max(0, Math.round(chunk.timestamp / 1000)),
          isKey: chunk.type === 'key',
          data: copy,
        });
      },
      error: (err) => {
        this.encodeError = err instanceof Error ? err : new Error(String(err));
      },
    });

    this.encoder.configure({
      codec: codec.codecString,
      width: evenW,
      height: evenH,
      bitrate: targetBitrate,
      framerate: this.fps,
    });
    return true;
  }

  public async addCanvasFrame(canvas: HTMLCanvasElement, frameIndex: number): Promise<void> {
    if (this.encodeError) throw this.encodeError;
    if (!this.encoder || this.closed) throw new Error('VideoEncoder не инициализирован');

    // Backpressure: avoid filling GPU encode queue when rendering fast
    while (this.encoder.encodeQueueSize >= 6) {
      await new Promise<void>(r => setTimeout(r, 4));
      if (this.encodeError) throw this.encodeError;
    }

    const timestampUs = Math.round((frameIndex * 1_000_000) / this.fps);
    const durationUs = Math.round(1_000_000 / this.fps);
    const frame = new VideoFrame(canvas, {
      timestamp: timestampUs,
      duration: durationUs,
    });
    try {
      const keyFrame = frameIndex === 0 || frameIndex % (this.fps * 2) === 0;
      this.encoder.encode(frame, { keyFrame });
    } finally {
      frame.close();
    }
  }

  public async finalizeBlob(totalDurationMs?: number): Promise<Blob> {
    if (this.encodeError) throw this.encodeError;
    if (!this.encoder) throw new Error('VideoEncoder не инициализирован');
    if (!this.closed) {
      await this.encoder.flush();
      this.encoder.close();
      this.closed = true;
    }
    if (this.encodeError) throw this.encodeError;

    this.blocks.sort((a, b) => a.timeMs - b.timeMs);

    const lastBlockMs = this.blocks.length > 0 ? this.blocks[this.blocks.length - 1].timeMs : 0;
    const frameMs = Math.round(1000 / this.fps);
    const durationMs = Math.max(totalDurationMs ?? 0, lastBlockMs + frameMs);

    // EBML Header (0x1A45DFA3)
    const ebmlHeader = ebmlEl([0x1a, 0x45, 0xdf, 0xa3], concatBytes([
      ebmlUint([0x42, 0x86], 1), // EBMLVersion
      ebmlUint([0x42, 0xf7], 1), // EBMLReadVersion
      ebmlUint([0x42, 0xf2], 4), // EBMLMaxIDLength
      ebmlUint([0x42, 0xf3], 8), // EBMLMaxSizeLength
      ebmlStr([0x42, 0x82], 'webm'), // DocType
      ebmlUint([0x42, 0x87], 4), // DocTypeVersion
      ebmlUint([0x42, 0x85], 2), // DocTypeReadVersion
    ]));

    // Segment Info (0x1549A966)
    const info = ebmlEl([0x15, 0x49, 0xa9, 0x66], concatBytes([
      ebmlUint([0x2a, 0xd7, 0xb1], 1_000_000), // TimecodeScale: 1 ms
      ebmlStr([0x4d, 0x80], 'flatbody-studio'), // MuxingApp
      ebmlStr([0x57, 0x41], 'flatbody-studio'), // WritingApp
      ebmlFloat64([0x44, 0x89], durationMs), // Duration in TimecodeScale units (ms)
    ]));

    // Tracks (0x1654AE6B)
    const videoEl = ebmlEl([0xe0], concatBytes([
      ebmlUint([0xb0], this.width), // PixelWidth
      ebmlUint([0xba], this.height), // PixelHeight
    ]));
    const trackEntry = ebmlEl([0xae], concatBytes([
      ebmlUint([0xd7], 1), // TrackNumber
      ebmlUint([0x73, 0xc5], 1), // TrackUID
      ebmlUint([0x83], 1), // TrackType: 1 = video
      ebmlStr([0x86], this.codecId), // CodecID
      ebmlUint([0x23, 0xe3, 0x83], Math.round(1_000_000_000 / this.fps)), // DefaultDuration (ns)
      videoEl,
    ]));
    const tracks = ebmlEl([0x16, 0x54, 0xae, 0x6b], trackEntry);

    // Build Clusters (split every keyframe or ~20s so relative int16 timecodes never overflow)
    const clusters: Uint8Array[] = [];
    let currentClusterTime = 0;
    let currentClusterChildren: Uint8Array[] = [];

    const flushCluster = () => {
      if (currentClusterChildren.length === 0) return;
      const payload = concatBytes([
        ebmlUint([0xe7], currentClusterTime), // Cluster Timecode
        ...currentClusterChildren,
      ]);
      clusters.push(ebmlEl([0x1f, 0x43, 0xb6, 0x75], payload));
      currentClusterChildren = [];
    };

    for (let i = 0; i < this.blocks.length; i++) {
      const blk = this.blocks[i];
      const rel = blk.timeMs - currentClusterTime;
      const needNewCluster =
        currentClusterChildren.length === 0 ||
        (blk.isKey && rel >= 1000) ||
        rel > 30000 ||
        rel < -30000;

      if (needNewCluster && currentClusterChildren.length > 0) {
        flushCluster();
      }
      if (currentClusterChildren.length === 0) {
        currentClusterTime = blk.timeMs;
      }

      const relMs = Math.max(-32768, Math.min(32767, blk.timeMs - currentClusterTime));
      const header = new Uint8Array(4);
      header[0] = 0x81; // track 1 VINT
      header[1] = (relMs >> 8) & 0xff;
      header[2] = relMs & 0xff;
      header[3] = blk.isKey ? 0x80 : 0x00;

      const simpleBlock = ebmlEl([0xa3], concatBytes([header, blk.data]));
      currentClusterChildren.push(simpleBlock);
    }
    flushCluster();

    const segmentBody = concatBytes([info, tracks, ...clusters]);
    const segment = ebmlEl([0x18, 0x53, 0x80, 0x67], segmentBody);
    const fullBytes = concatBytes([ebmlHeader, segment]);
    const outBuffer = fullBytes.buffer.slice(fullBytes.byteOffset, fullBytes.byteOffset + fullBytes.byteLength);
    return new Blob([outBuffer], { type: 'video/webm' });
  }

  public dispose(): void {
    if (this.encoder && !this.closed) {
      try {
        this.encoder.close();
      } catch {
        // ignore
      }
      this.closed = true;
    }
    this.blocks = [];
  }
}
