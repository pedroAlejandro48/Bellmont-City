// Tyre tracks (pure: no drawing). Every tyre of a car or bike leaves its own track — a strip as wide as the tyre,
// laid along exactly where that tyre went — while it touches the ground and either the car is drifting (full
// strength, on any ground) or it's driving on dirt (grass, parks, anything outside the city that isn't road: half
// strength). A track is only a darkening of the ground with a tread pattern, so it takes the ground's own colour.
// On pavement a track stays a game day (TRACK_DAY) and then fades out softly over TRACK_FADE; on dirt it stays for
// ever. TireTracks.tsx draws them and keeps them on the device per world.
import { CITY_GROUND_SIZE, onParkLawn } from "../config";
import { paved } from "./carDrive";
import { CYCLE } from "../dayLength";

/** How long a track on pavement stays before it starts fading (one in-game day, in game seconds), and the fade. */
export const TRACK_DAY = CYCLE, TRACK_FADE = CYCLE / 8;
/** A new point is laid every TRACK_STEP metres a tyre moves. */
export const TRACK_STEP = 0.3;
/** Strength: drifting 1, driving on dirt half that. */
export const DRIFT_STRENGTH = 1, OFFROAD_STRENGTH = 0.5;
/** Tracks are kept in square chunks this wide (drawn and rebuilt one chunk at a time). */
export const CHUNK = 48;

/** One continuous track of one tyre: dirt (kept for ever) or pavement, its strength, width, when it was laid
 * (game seconds) and its points (x, y, z: y the ground's height). */
export type Stroke = { dirt: boolean; s: number; w: number; born: number; p: number[] };

/** The ground under (x, z) for tracks: dirt = not paved (the country off the roads) or a city park's lawn. */
export function dirtAt(x: number, z: number, y: number, seed: number) {
  if (y < -0.3) return false; // (a garage's concrete)
  if (Math.max(Math.abs(x), Math.abs(z)) <= CITY_GROUND_SIZE / 2) return onParkLawn(x, z, seed);
  return !paved(x, z, seed);
}

export const chunkKey = (x: number, z: number) => `${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`;

/** A pavement track wholly gone (past its fade). */
export const strokeGone = (st: Stroke, now: number) => !st.dirt && now - st.born > TRACK_DAY + TRACK_FADE;

/** How strongly a track shows at game time `now` (its strength × the pavement fade, smooth). */
export function trackShade(st: { dirt: boolean; s: number; born: number }, now: number) {
  if (st.dirt) return st.s;
  const k = Math.min(1, Math.max(0, (now - st.born - TRACK_DAY) / TRACK_FADE));
  return st.s * (1 - k * k * (3 - 2 * k));
}

/** All tracks of a world, by chunk, plus the tracks being laid now (one per tyre). */
export class TrackStore {
  chunks = new Map<string, Stroke[]>();
  dirty = new Set<string>();
  changed = false;
  private live = new Map<string, { st: Stroke; chunk: string }>();
  /** One tyre this frame: where it is (on the ground at y), whether it leaves a track now (0: none, else the
   * strength), its width, the dirt flag there and the game time. */
  tyre(key: string, x: number, y: number, z: number, strength: number, width: number, dirt: boolean, now: number): void {
    const cur = this.live.get(key);
    if (strength <= 0) { if (cur) this.live.delete(key); return; }
    const ck = chunkKey(x, z);
    if (cur) {
      const p = cur.st.p, n = p.length, lx = p[n - 3]!, lz = p[n - 1]!;
      const d = Math.hypot(x - lx, z - lz);
      if (d < TRACK_STEP) return;
      // (A jump — put somewhere new — never draws a line across.)
      if (d > 6) { this.live.delete(key); return this.tyre(key, x, y, z, strength, width, dirt, now); }
      if (cur.st.dirt === dirt && cur.st.s === strength && cur.chunk === ck && Math.abs(cur.st.w - width) < 0.01 && p.length < 3 * 400) {
        p.push(x, y, z); this.dirty.add(ck); this.changed = true; return;
      }
      // (A new track from the last point: no gap where the ground, the strength or the chunk changes.)
      const st: Stroke = { dirt, s: strength, w: width, born: now, p: [lx, p[n - 2]!, lz, x, y, z] };
      this.add(ck, st); this.live.set(key, { st, chunk: ck }); return;
    }
    const st: Stroke = { dirt, s: strength, w: width, born: now, p: [x, y, z] };
    this.add(ck, st); this.live.set(key, { st, chunk: ck });
  }
  private add(ck: string, st: Stroke) {
    let list = this.chunks.get(ck);
    if (!list) this.chunks.set(ck, list = []);
    list.push(st); this.dirty.add(ck); this.changed = true;
  }
  /** Tracks no longer drawn (pavement ones past their fade) are dropped. */
  prune(now: number) {
    for (const [ck, list] of this.chunks) {
      const keep = list.filter((st) => !strokeGone(st, now));
      if (keep.length === list.length) continue;
      if (keep.length) this.chunks.set(ck, keep); else this.chunks.delete(ck);
      this.dirty.add(ck); this.changed = true;
    }
  }
  /** Adds tracks kept on the device (before anything laid this session). */
  merge(strokes: Stroke[]) {
    for (const st of strokes) {
      if (st.p.length < 6) continue;
      const ck = chunkKey(st.p[0]!, st.p[2]!);
      let list = this.chunks.get(ck);
      if (!list) this.chunks.set(ck, list = []);
      list.unshift(st); this.dirty.add(ck);
    }
  }
  all(): Stroke[] { return [...this.chunks.values()].flat().filter((st) => st.p.length >= 6); }
}

/** Packs tracks small for the device: points to the centimetre. */
export function packTracks(strokes: Stroke[]) {
  return strokes.map((st) => ({ d: st.dirt ? 1 : 0, s: st.s, w: Math.round(st.w * 1000), b: Math.round(st.born), p: Int32Array.from(st.p, (v) => Math.round(v * 100)) }));
}
export function unpackTracks(v: unknown): Stroke[] {
  if (!Array.isArray(v)) return [];
  const out: Stroke[] = [];
  for (const r of v as { d?: number; s?: number; w?: number; b?: number; p?: ArrayLike<number> }[]) {
    if (!r || !r.p || typeof r.s !== "number" || typeof r.w !== "number" || typeof r.b !== "number") continue;
    out.push({ dirt: r.d === 1, s: r.s, w: r.w / 1000, born: r.b, p: Array.from(r.p, (n) => n / 100) });
  }
  return out;
}

/** The strip of one track: two vertices per point (across the tyre), with the distance along it for the tread. */
export function strokeStrip(st: Stroke) {
  const p = st.p, n = p.length / 3, pos = new Float32Array(n * 6), along = new Float32Array(n * 2), side = new Float32Array(n * 2), ends = new Float32Array(n * 2);
  const total: number[] = [0];
  for (let i = 1; i < n; i++) total.push(total[i - 1]! + Math.hypot(p[i * 3]! - p[i * 3 - 3]!, p[i * 3 + 2]! - p[i * 3 - 1]!));
  const len = total[n - 1]!;
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    let tx = p[b * 3]! - p[a * 3]!, tz = p[b * 3 + 2]! - p[a * 3 + 2]!;
    const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
    const sx = -tz * st.w / 2, sz = tx * st.w / 2, x = p[i * 3]!, y = p[i * 3 + 1]!, z = p[i * 3 + 2]!;
    pos.set([x + sx, y, z + sz, x - sx, y, z - sz], i * 6);
    along[i * 2] = along[i * 2 + 1] = total[i]!;
    side[i * 2] = 0; side[i * 2 + 1] = 1;
    // (Each end softens over 0.25 m, so a track starts and stops like a tyre pressing in, not cut square.)
    ends[i * 2] = ends[i * 2 + 1] = Math.min(1, total[i]! / 0.25, (len - total[i]!) / 0.25 + (len < 0.5 ? 0.5 : 0));
  }
  return { pos, along, side, ends, n };
}
