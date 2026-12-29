/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
// Guest-side playback of host traffic. Bots are drawn slightly in the past, between two snapshots
// the host really sent, instead of being guessed forward: a guess that overshoots shows as a car rolling back.
// Time here is the host's simulation time: a host below 20 fps simulates slower than real time.

export interface TrafficPose { x: number; y: number; angle: number }
interface Snap extends TrafficPose { t: number }

const WINDOW_MS = 4000;
const MAX_DELAY_MS = 700;
const SNAP_MS = 1500;
/** A stamp this far behind the newest one is another host clock, not a late packet. */
const CLOCK_RESET_MS = 5000;
const TELEPORT_PX = 360;

export class TrafficPlayback {
  private samples: { stamp: number; at: number }[] = [];
  private tracks = new Map<string, Snap[]>();
  private newest = -Infinity;
  private render = NaN;
  private lastFrameAt = 0;
  private rate = 1;
  /** Where playback should be at `anchorAt`; from there it moves at `rate`. */
  private anchor = 0;
  private anchorAt = 0;

  reset(): void {
    this.samples.length = 0;
    this.tracks.clear();
    this.newest = -Infinity;
    this.render = NaN;
    this.rate = 1;
  }

  /** True for a packet older than one already accepted (but not for one from a restarted host clock). */
  isOutdated(stamp: number): boolean {
    return stamp < this.newest && stamp >= this.newest - CLOCK_RESET_MS;
  }

  has(id: string): boolean {
    return this.tracks.has(id);
  }

  /** Registers a packet. Returns false when a newer one has already been accepted. */
  accept(stamp: number, at: number): boolean {
    if (stamp < this.newest - CLOCK_RESET_MS) this.reset();
    if (stamp <= this.newest) return false;
    this.newest = stamp;
    this.samples.push({ stamp, at });
    while (this.samples.length > 1 && at - this.samples[0].at > WINDOW_MS) this.samples.shift();
    this.retime(at);
    return true;
  }

  push(id: string, stamp: number, x: number, y: number, angle: number): void {
    let track = this.tracks.get(id);
    if (!track) this.tracks.set(id, (track = []));
    track.push({ t: stamp, x, y, angle });
    // Keep one snapshot behind the playback position to interpolate from
    while (track.length > 2 && track[1].t <= this.render) track.shift();
  }

  /** Forgets everything the newest packet did not mention. */
  prune(stamp: number): void {
    this.tracks.forEach((track, id) => {
      if (track[track.length - 1].t !== stamp) this.tracks.delete(id);
    });
  }

  private retime(at: number): void {
    const s = this.samples;
    const n = s.length;
    this.rate = 1;
    if (n >= 5 && at - s[0].at > 600) {
      let ma = 0, ms = 0;
      for (const p of s) { ma += p.at - at; ms += p.stamp - this.newest; }
      ma /= n; ms /= n;
      let cov = 0, dev = 0;
      for (const p of s) {
        const a = p.at - at - ma;
        cov += a * (p.stamp - this.newest - ms);
        dev += a * a;
      }
      if (dev > 0) this.rate = Math.max(0.05, Math.min(1.5, cov / dev));
    }
    // The latest arrival in the window and the widest gap set how much must be buffered
    let slowest = Infinity, fastest = -Infinity, gap = 0;
    for (let i = 0; i < n; i++) {
      const offset = s[i].stamp - this.rate * (s[i].at - at);
      slowest = Math.min(slowest, offset);
      fastest = Math.max(fastest, offset);
      if (i > 0) gap = Math.max(gap, s[i].stamp - s[i - 1].stamp);
    }
    this.anchor = Math.max(slowest - (gap || 150), fastest - MAX_DELAY_MS);
    this.anchorAt = at;
  }

  /** Moves playback to `now`. It never runs backwards and never past the newest snapshot. */
  advance(now: number): void {
    const target = this.anchor + this.rate * (now - this.anchorAt);
    if (!(Math.abs(target - this.render) < SNAP_MS)) {
      this.render = Number.isNaN(this.render) ? target : Math.max(this.render, target);
    } else {
      const step = this.rate * Math.max(0, Math.min(250, now - this.lastFrameAt));
      const correction = (target - this.render) / 1000;
      this.render += step * (1 + Math.max(-0.3, Math.min(0.3, correction)));
    }
    this.render = Math.min(this.render, this.newest);
    this.lastFrameAt = now;
  }

  /** Writes the pose of `id` at the playback position into `out`. */
  sample(id: string, out: TrafficPose): boolean {
    const track = this.tracks.get(id);
    if (!track || track.length === 0) return false;
    let i = track.length - 1;
    while (i > 0 && track[i].t > this.render) i--;
    const a = track[i];
    const b = track[i + 1];
    out.x = a.x;
    out.y = a.y;
    out.angle = a.angle;
    if (!b || this.render <= a.t) return true;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    if (dx * dx + dy * dy > TELEPORT_PX * TELEPORT_PX) return true;
    const k = (this.render - a.t) / (b.t - a.t);
    const turn = b.angle - a.angle;
    out.x += dx * k;
    out.y += dy * k;
    out.angle += Math.atan2(Math.sin(turn), Math.cos(turn)) * k;
    return true;
  }
}
