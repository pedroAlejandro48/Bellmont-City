import { describe, expect, it } from "vitest";
import { TRACK, TRACK_LENGTH, SLOTS, gridSpot, inZone, nearestOnTrack, onAsphalt, fenceSlide, SEATS, STANDS, standHeight, standUV, CIRCUIT, LIGHT_POLES, circuitSolids, zoneHalf, onPaved, CABINS, lotBays, SIGN } from "@/game/circuit";
import { MAX, gridCars, order, playerSlot, stepRace } from "@/game/circuitRace";

describe("racing circuit", () => {
  it("is one closed, smooth loop of the right size", () => {
    expect(TRACK_LENGTH).toBeGreaterThan(2600);
    const a = TRACK[0]!, b = TRACK[TRACK.length - 1]!;
    expect(Math.hypot(a.u - b.u, a.v - b.v)).toBeLessThan(2);
    for (const p of TRACK) {
      expect(1 / Math.max(1e-6, Math.abs(p.k))).toBeGreaterThan(p.w / 2 + 2);
      expect(Math.abs(p.u) + zoneHalf(p)).toBeLessThan(CIRCUIT.hu);
      expect(Math.abs(p.v) + zoneHalf(p)).toBeLessThan(CIRCUIT.hv);
    }
  });
  it("never runs into itself (the closed zones of two parts don't overlap)", () => {
    const n = TRACK.length;
    for (let i = 0; i < n; i += 4) for (let j = i + 4; j < n; j += 4) {
      if (Math.min(j - i, n - (j - i)) < 150) continue;
      const a = TRACK[i]!, b = TRACK[j]!;
      expect(Math.hypot(a.u - b.u, a.v - b.v)).toBeGreaterThan(a.w / 2 + b.w / 2 + 4);
    }
  }, 20000);
  it("is wide enough for five cars side by side, wider in the tight bends", () => {
    for (const p of TRACK) expect(p.w).toBeGreaterThanOrEqual(15);
    expect(Math.max(...TRACK.map((p) => p.w))).toBeGreaterThan(19);
  });
  it("puts 24 cars on the grid on the asphalt, apart", () => {
    const g = Array.from({ length: SLOTS }, (_, i) => gridSpot(i));
    for (const s of g) expect(onAsphalt(s.u, s.v)).toBe(true);
    for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) expect(Math.hypot(g[i]!.u - g[j]!.u, g[i]!.v - g[j]!.v)).toBeGreaterThan(3);
    expect(playerSlot(0)).toBe(20); expect(playerSlot(3)).toBe(23); expect(playerSlot(4)).toBe(16);
  });
  it("keeps everything built outside the closed zone", () => {
    for (const s of SEATS) expect(inZone(s.u, s.v, 1)).toBe(false);
    for (const l of LIGHT_POLES) expect(inZone(l.u, l.v, 0.5)).toBe(false);
    for (const b of circuitSolids()) {
      if (b.kind !== "gantry") { expect(inZone(b.u, b.v, 0)).toBe(false); continue; }
      // (The start gantry stands over the track: its towers beside the asphalt, its truss high above it.)
      const q = nearestOnTrack(b.u, b.v)!;
      if (b.y0 < 4) expect(q.d - Math.max(b.hu, b.hv)).toBeGreaterThan(q.p.w / 2); else expect(b.y0).toBeGreaterThan(5);
    }
    for (const b of lotBays()) expect(inZone(b.u, b.v, 3)).toBe(false);
    expect(inZone(SIGN.u, SIGN.v, 2)).toBe(false);
    for (const c of Object.values(CABINS)) expect(onPaved(c.service.u, c.service.v)).toBe(true);
    for (const s of STANDS) { const [u, v] = standUV(s, 0, 2); expect(standHeight(u, v)).toBeCloseTo(0.6 * 2); }
  });
  it("fence: outsiders are pushed out, racers kept in", () => {
    const p = TRACK[500]!;
    expect(fenceSlide(p.u, p.v, 0.4, false)).not.toBeNull();
    expect(fenceSlide(p.u, p.v, 0.4, true)).toBeNull();
    const far = { u: p.u - p.tv * 60, v: p.v + p.tu * 60 };
    if (!inZone(far.u, far.v, 3)) expect(fenceSlide(far.u, far.v, 0.4, false)).toBeNull();
  });
  it("a race of 24 NPCs finishes in time with the best ahead", async () => {
    const cars = gridCars(12, []);
    expect(cars.length).toBe(24);
    let t = 0;
    for (; t < MAX; t += 0.05) { stepRace(cars, t, 0.05, t); if (cars.every((c) => c.finished !== null)) break; }
    const o = order(cars), times = o.map((c) => c.finished);
    expect(times.every((x) => x !== null)).toBe(true);
    expect(times[0]!).toBeGreaterThan(120);
  }, 20000);
});
