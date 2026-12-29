/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
/**
 * Self-contained ISO BMFF (MP4 / H.264 `avc1`) muxer + WebCodecs VideoEncoder wrapper.
 * Produces fast-start (`moov` before `mdat`) MP4 files with strict BT.709 color metadata,
 * 1:1 pixel aspect ratio, exact 90kHz timebase, and edit list for native compatibility with:
 *   - iOS Photos / QuickTime / AVFoundation
 *   - Telegram inline video player
 *   - Desktop & mobile browsers
 *
 * Uses synthetic frame timestamps so slow offline rendering (e.g. 5 real fps -> 24 fps)
 * yields a perfectly smooth native 24 fps MP4 file.
 */

export function isWebCodecsAvailable(): boolean {
  return (
    typeof VideoEncoder !== 'undefined' &&
    typeof VideoFrame !== 'undefined' &&
    typeof VideoEncoder.isConfigSupported === 'function'
  );
}

interface SelectedH264Config {
  codecString: string;
  avcFormat: 'avc' | 'annexb';
}

function getH264Candidates(width: number, height: number, fps: number): string[] {
  const highDemand = width * height > 1280 * 720 || fps > 30;
  if (highDemand) {
    return [
      'avc1.64002a', // High L4.2 (1080p60)
      'avc1.4d002a', // Main L4.2 (1080p60)
      'avc1.640028', // High L4.0 (1080p30)
      'avc1.4d0028', // Main L4.0 (1080p30)
      'avc1.420028', // Baseline L4.0
    ];
  }
  return [
    'avc1.4d001f', // Main L3.1 (720p30, wide iOS/Telegram compat)
    'avc1.64001f', // High L3.1 (720p30)
    'avc1.42E01F', // Constrained Baseline L3.1
    'avc1.42001f', // Baseline L3.1
    'avc1.4d0028', // Main L4.0
    'avc1.640028', // High L4.0
    'avc1.4d002a', // Main L4.2
    'avc1.64002a', // High L4.2
  ];
}

async function selectSupportedH264Config(
  width: number,
  height: number,
  fps: number,
  bitrate: number
): Promise<SelectedH264Config | null> {
  if (!isWebCodecsAvailable()) return null;
  const codecs = getH264Candidates(width, height, fps);
  const formats: Array<'avc' | 'annexb'> = ['avc', 'annexb'];

  for (const avcFormat of formats) {
    for (const codecString of codecs) {
      try {
        const res = await VideoEncoder.isConfigSupported({
          codec: codecString,
          width,
          height,
          bitrate,
          framerate: fps,
          avc: { format: avcFormat },
        });
        if (res.supported) {
          return { codecString, avcFormat };
        }
      } catch {
        // try next codec/format
      }
    }
  }
  return null;
}

export async function isWebCodecsMp4Supported(
  width: number = 1280,
  height: number = 720,
  fps: number = 24
): Promise<boolean> {
  const evenW = Math.max(2, width & ~1);
  const evenH = Math.max(2, height & ~1);
  const bitrate = Math.round(Math.max(4_500_000, evenW * evenH * 6));
  const found = await selectSupportedH264Config(evenW, evenH, fps, bitrate);
  return found !== null;
}

// ---------- Byte & ISO BMFF box helpers ----------

function concatBytes(parts: Uint8Array[]): Uint8Array {
  let total = 0;
  for (let i = 0; i < parts.length; i++) total += parts[i].length;
  const out = new Uint8Array(total);
  let off = 0;
  for (let i = 0; i < parts.length; i++) {
    out.set(parts[i], off);
    off += parts[i].length;
  }
  return out;
}

function u8(...vals: number[]): Uint8Array {
  return new Uint8Array(vals);
}

function u16(v: number): Uint8Array {
  const b = new Uint8Array(2);
  b[0] = (v >>> 8) & 0xff;
  b[1] = v & 0xff;
  return b;
}

function u32(v: number): Uint8Array {
  const b = new Uint8Array(4);
  b[0] = (v >>> 24) & 0xff;
  b[1] = (v >>> 16) & 0xff;
  b[2] = (v >>> 8) & 0xff;
  b[3] = v & 0xff;
  return b;
}

function i16(v: number): Uint8Array {
  return u16(v & 0xffff);
}

function str4(s: string): Uint8Array {
  const b = new Uint8Array(4);
  for (let i = 0; i < 4; i++) {
    b[i] = s.charCodeAt(i) & 0xff;
  }
  return b;
}

function asciiBytes(s: string): Uint8Array {
  const b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) {
    b[i] = s.charCodeAt(i) & 0xff;
  }
  return b;
}

function box(type: string, ...payloads: Uint8Array[]): Uint8Array {
  let bodyLen = 0;
  for (let i = 0; i < payloads.length; i++) bodyLen += payloads[i].length;
  const out = new Uint8Array(8 + bodyLen);
  const view = new DataView(out.buffer);
  view.setUint32(0, out.length, false);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i) & 0xff;
  let off = 8;
  for (let i = 0; i < payloads.length; i++) {
    out.set(payloads[i], off);
    off += payloads[i].length;
  }
  return out;
}

function fullBox(type: string, version: number, flags: number, ...payloads: Uint8Array[]): Uint8Array {
  const header = new Uint8Array(4);
  header[0] = version & 0xff;
  header[1] = (flags >>> 16) & 0xff;
  header[2] = (flags >>> 8) & 0xff;
  header[3] = flags & 0xff;
  return box(type, header, ...payloads);
}

function copyBufferSource(src: AllowSharedBufferSource): Uint8Array {
  if (src instanceof Uint8Array) {
    return src.slice();
  }
  if (ArrayBuffer.isView(src)) {
    return new Uint8Array(src.buffer, src.byteOffset, src.byteLength).slice();
  }
  return new Uint8Array(src).slice();
}

// ---------- Annex-B <-> AVCC conversion ----------

function splitAnnexBNalus(data: Uint8Array): Uint8Array[] {
  const nalus: Uint8Array[] = [];
  const len = data.length;
  let i = 0;

  const findStartCode = (from: number): { pos: number; size: number } => {
    for (let p = from; p + 2 < len; p++) {
      if (data[p] === 0 && data[p + 1] === 0) {
        if (p + 3 < len && data[p + 2] === 0 && data[p + 3] === 1) {
          return { pos: p, size: 4 };
        }
        if (data[p + 2] === 1) {
          return { pos: p, size: 3 };
        }
      }
    }
    return { pos: -1, size: 0 };
  };

  let cur = findStartCode(i);
  if (cur.pos < 0) return nalus;

  while (cur.pos >= 0) {
    const start = cur.pos + cur.size;
    const next = findStartCode(start);
    const end = next.pos >= 0 ? next.pos : len;
    if (end > start) {
      nalus.push(data.subarray(start, end));
    }
    cur = next;
  }
  return nalus;
}

function buildAvcCFromParameterSets(spsList: Uint8Array[], ppsList: Uint8Array[]): Uint8Array {
  const sps0 = spsList[0];
  const profileIdc = sps0 && sps0.length > 1 ? sps0[1] : 0x4d;
  const profileCompat = sps0 && sps0.length > 2 ? sps0[2] : 0x00;
  const levelIdc = sps0 && sps0.length > 3 ? sps0[3] : 0x1f;

  const parts: Uint8Array[] = [
    u8(1, profileIdc, profileCompat, levelIdc, 0xff), // configurationVersion, profile, compat, level, lengthSizeMinusOne=3
    u8(0xe0 | (spsList.length & 0x1f)),
  ];
  for (const sps of spsList) {
    parts.push(u16(sps.length), sps);
  }
  parts.push(u8(ppsList.length & 0xff));
  for (const pps of ppsList) {
    parts.push(u16(pps.length), pps);
  }
  return concatBytes(parts);
}

function normalizeAvccSample(
  rawData: Uint8Array,
  avcFormat: 'avc' | 'annexb',
  spsStore: Uint8Array[],
  ppsStore: Uint8Array[]
): Uint8Array {
  if (avcFormat === 'avc') {
    return rawData;
  }

  // Convert Annex-B NALUs into 4-byte length-prefixed AVCC sample,
  // capturing SPS/PPS for `avcC` and omitting AUD/SPS/PPS from sample payload.
  const nalus = splitAnnexBNalus(rawData);
  const kept: Uint8Array[] = [];
  for (const nalu of nalus) {
    if (nalu.length === 0) continue;
    const nalType = nalu[0] & 0x1f;
    if (nalType === 7) {
      if (spsStore.length === 0) spsStore.push(nalu.slice());
      continue;
    }
    if (nalType === 8) {
      if (ppsStore.length === 0) ppsStore.push(nalu.slice());
      continue;
    }
    if (nalType === 9) {
      continue; // AUD not needed inside MP4 sample entry
    }
    kept.push(u32(nalu.length), nalu.slice());
  }
  return kept.length > 0 ? concatBytes(kept) : rawData;
}

// ---------- MP4 Writer ----------

interface Mp4Sample {
  data: Uint8Array;
  isKey: boolean;
}

const TIMESCALE = 90000; // Exact integer tick divisor for 24, 25, 30, 50, 60 fps

export class OfflineMp4VideoWriter {
  private encoder: VideoEncoder | null = null;
  private width: number;
  private height: number;
  private fps: number;
  private avcFormat: 'avc' | 'annexb' = 'avc';
  private avcC: Uint8Array | null = null;
  private spsFallback: Uint8Array[] = [];
  private ppsFallback: Uint8Array[] = [];
  private samples: Mp4Sample[] = [];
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
    const selected = await selectSupportedH264Config(evenW, evenH, this.fps, targetBitrate);
    if (!selected) return false;
    this.avcFormat = selected.avcFormat;

    this.encoder = new VideoEncoder({
      output: (chunk, metadata) => {
        if (!this.avcC && metadata?.decoderConfig?.description) {
          this.avcC = copyBufferSource(metadata.decoderConfig.description);
        }
        const raw = new Uint8Array(chunk.byteLength);
        chunk.copyTo(raw);
        const sampleBytes = normalizeAvccSample(
          raw,
          this.avcFormat,
          this.spsFallback,
          this.ppsFallback
        );
        this.samples.push({
          data: sampleBytes,
          isKey: chunk.type === 'key',
        });
      },
      error: (err) => {
        this.encodeError = err instanceof Error ? err : new Error(String(err));
      },
    });

    this.encoder.configure({
      codec: selected.codecString,
      width: evenW,
      height: evenH,
      bitrate: targetBitrate,
      framerate: this.fps,
      avc: { format: selected.avcFormat },
    });
    return true;
  }

  public async addCanvasFrame(canvas: HTMLCanvasElement, frameIndex: number): Promise<void> {
    if (this.encodeError) throw this.encodeError;
    if (!this.encoder || this.closed) throw new Error('VideoEncoder не инициализирован');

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
      // Frequent IDR keyframes (every 1–2 seconds) ensure smooth scrubbing in iOS Photos & Telegram
      const keyFrame = frameIndex === 0 || frameIndex % this.fps === 0;
      this.encoder.encode(frame, { keyFrame });
    } finally {
      frame.close();
    }
  }

  private buildMoov(chunkOffsets: number[]): Uint8Array {
    const sampleCount = this.samples.length;
    const sampleDelta = Math.round(TIMESCALE / this.fps);
    const totalDuration = sampleCount * sampleDelta;

    const identityMatrix = concatBytes([
      u32(0x00010000), u32(0), u32(0),
      u32(0), u32(0x00010000), u32(0),
      u32(0), u32(0), u32(0x40000000),
    ]);

    const mvhd = fullBox(
      'mvhd',
      0,
      0,
      u32(0), // creation_time
      u32(0), // modification_time
      u32(TIMESCALE),
      u32(totalDuration),
      u32(0x00010000), // rate 1.0
      u16(0x0100), // volume 1.0
      u16(0), // reserved
      u32(0), u32(0), // reserved
      identityMatrix,
      new Uint8Array(24), // pre_defined
      u32(2) // next_track_id
    );

    const tkhd = fullBox(
      'tkhd',
      0,
      0x000003, // track_enabled | track_in_movie
      u32(0), // creation_time
      u32(0), // modification_time
      u32(1), // track_id
      u32(0), // reserved
      u32(totalDuration),
      u32(0), u32(0), // reserved
      u16(0), // layer
      u16(0), // alternate_group
      u16(0), // volume (0 for video)
      u16(0), // reserved
      identityMatrix,
      u32(this.width << 16), // width 16.16 fixed-point
      u32(this.height << 16) // height 16.16 fixed-point
    );

    const elst = fullBox(
      'elst',
      0,
      0,
      u32(1), // entry_count
      u32(totalDuration), // segment_duration
      u32(0), // media_time
      u16(1), // media_rate_integer
      u16(0) // media_rate_fraction
    );
    const edts = box('edts', elst);

    const mdhd = fullBox(
      'mdhd',
      0,
      0,
      u32(0),
      u32(0),
      u32(TIMESCALE),
      u32(totalDuration),
      u16(0x55c4), // language 'und'
      u16(0)
    );

    const hdlr = fullBox(
      'hdlr',
      0,
      0,
      u32(0), // pre_defined
      str4('vide'),
      u32(0), u32(0), u32(0), // reserved
      asciiBytes('VideoHandler\0')
    );

    const vmhd = fullBox('vmhd', 0, 1, u16(0), u16(0), u16(0), u16(0));
    const urlBox = fullBox('url ', 0, 1); // self-contained
    const dref = fullBox('dref', 0, 0, u32(1), urlBox);
    const dinf = box('dinf', dref);

    // avcC decoder configuration record
    const avcCBytes = this.avcC ?? buildAvcCFromParameterSets(this.spsFallback, this.ppsFallback);
    const avcCBox = box('avcC', avcCBytes);
    // BT.709 color description (`colr` nclx) for accurate colors in iOS Photos & Telegram
    const colrBox = box('colr', str4('nclx'), u16(1), u16(1), u16(1), u8(0));
    // Square pixel aspect ratio (1:1)
    const paspBox = box('pasp', u32(1), u32(1));

    const compressorName = new Uint8Array(32); // empty Pascal string padded to 32 bytes
    const avc1 = box(
      'avc1',
      new Uint8Array(6), // reserved
      u16(1), // data_reference_index
      u16(0), u16(0), // pre_defined, reserved
      u32(0), u32(0), u32(0), // pre_defined
      u16(this.width),
      u16(this.height),
      u32(0x00480000), // horizresolution 72 dpi
      u32(0x00480000), // vertresolution 72 dpi
      u32(0), // reserved
      u16(1), // frame_count
      compressorName,
      u16(0x0018), // depth 24-bit
      i16(-1), // pre_defined = -1
      avcCBox,
      colrBox,
      paspBox
    );

    const stsd = fullBox('stsd', 0, 0, u32(1), avc1);

    const stts = fullBox(
      'stts',
      0,
      0,
      u32(1),
      u32(sampleCount),
      u32(sampleDelta)
    );

    const syncIndices: number[] = [];
    for (let i = 0; i < sampleCount; i++) {
      if (this.samples[i].isKey) syncIndices.push(i + 1);
    }
    const stssPayload = new Uint8Array(4 + syncIndices.length * 4);
    const stssView = new DataView(stssPayload.buffer);
    stssView.setUint32(0, syncIndices.length, false);
    for (let i = 0; i < syncIndices.length; i++) {
      stssView.setUint32(4 + i * 4, syncIndices[i], false);
    }
    const stss = fullBox('stss', 0, 0, stssPayload);

    // 1 sample per chunk for straightforward random-access seeking
    const stsc = fullBox(
      'stsc',
      0,
      0,
      u32(1),
      u32(1), // first_chunk
      u32(1), // samples_per_chunk
      u32(1) // sample_description_index
    );

    const stszPayload = new Uint8Array(8 + sampleCount * 4);
    const stszView = new DataView(stszPayload.buffer);
    stszView.setUint32(0, 0, false); // sample_size = 0 (variable)
    stszView.setUint32(4, sampleCount, false);
    for (let i = 0; i < sampleCount; i++) {
      stszView.setUint32(8 + i * 4, this.samples[i].data.length, false);
    }
    const stsz = fullBox('stsz', 0, 0, stszPayload);

    const stcoPayload = new Uint8Array(4 + sampleCount * 4);
    const stcoView = new DataView(stcoPayload.buffer);
    stcoView.setUint32(0, sampleCount, false);
    for (let i = 0; i < sampleCount; i++) {
      stcoView.setUint32(4 + i * 4, chunkOffsets[i], false);
    }
    const stco = fullBox('stco', 0, 0, stcoPayload);

    const stbl = box('stbl', stsd, stts, stss, stsc, stsz, stco);
    const minf = box('minf', vmhd, dinf, stbl);
    const mdia = box('mdia', mdhd, hdlr, minf);
    const trak = box('trak', tkhd, edts, mdia);

    return box('moov', mvhd, trak);
  }

  public async finalizeBlob(): Promise<Blob> {
    if (this.encodeError) throw this.encodeError;
    if (!this.encoder) throw new Error('VideoEncoder не инициализирован');
    if (!this.closed) {
      await this.encoder.flush();
      this.encoder.close();
      this.closed = true;
    }
    if (this.encodeError) throw this.encodeError;
    if (this.samples.length === 0) {
      throw new Error('Не удалось закодировать ни одного кадра');
    }
    if (!this.avcC && this.spsFallback.length === 0) {
      throw new Error('Кодировщик H.264 не вернул конфигурацию SPS/PPS');
    }

    const ftyp = box(
      'ftyp',
      str4('isom'),
      u32(0x200),
      str4('isom'),
      str4('iso2'),
      str4('avc1'),
      str4('mp41')
    );

    // Measure `moov` size using placeholder zero offsets (same byte length as real `stco` offsets)
    const zeroOffsets = new Array<number>(this.samples.length).fill(0);
    const placeholderMoov = this.buildMoov(zeroOffsets);
    const mdatDataStart = ftyp.length + placeholderMoov.length + 8;

    let cursor = mdatDataStart;
    const realOffsets = new Array<number>(this.samples.length);
    let mdatPayloadSize = 0;
    for (let i = 0; i < this.samples.length; i++) {
      realOffsets[i] = cursor;
      const sz = this.samples[i].data.length;
      cursor += sz;
      mdatPayloadSize += sz;
    }

    const moov = this.buildMoov(realOffsets);
    const mdatHeader = concatBytes([u32(8 + mdatPayloadSize), str4('mdat')]);
    const chunks: Uint8Array[] = [ftyp, moov, mdatHeader];
    for (let i = 0; i < this.samples.length; i++) {
      chunks.push(this.samples[i].data);
    }

    const fullBytes = concatBytes(chunks);
    const outBuffer = fullBytes.buffer.slice(fullBytes.byteOffset, fullBytes.byteOffset + fullBytes.byteLength);
    return new Blob([outBuffer], { type: 'video/mp4' });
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
    this.samples = [];
    this.spsFallback = [];
    this.ppsFallback = [];
    this.avcC = null;
  }
}
