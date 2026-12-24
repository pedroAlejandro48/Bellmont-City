import { describe, expect, it } from "vitest";
import { BARRIER, STAND, STAND_STEPS, STAND_TREAD, TRACK, TRACK_LENGTH, offTrack, standHeight, standStep, STAIRS_V0 } from "../game/karting";
import { gridKarts, order, stepRace } from "../game/kartRace";

describe("go-kart club on foot", () => {
  it("nobody stands on the track: every point of it pushes a walker out past its barrier", () => {
    for (let i = 0; i < TRACK.length; i += 7) {
      const p = TRACK[i]!;
      for (const lat of [-2, 0, 3]) {
        const u = p.u - p.tv * lat, v = p.v + p.tu * lat, off = offTrack(u, v, p.h, 0.35);
        expect(off).not.toBeNull();
        const nu = u + off![0], nv = v + off![1], nl = (nu - p.u) * -p.tv + (nv - p.v) * p.tu;
        expect(Math.abs(nl)).toBeGreaterThanOrEqual(BARRIER.off);
      }
    }
  });
  it("the grandstand's stairs are level with each row's walkway beside it", () => {
    for (let r = 0; r < STAND.rows; r++) {
      const v = STAND.v0 + r * STAND.rowD + 0.35; // (the walkway: the row's front half, in front of its seats)
      expect(standStep(v)).toBeCloseTo((r + 1) * STAND.rowH, 5);
      expect(standHeight(STAND.u0 + 1, v)).toBeCloseTo((r + 1) * STAND.rowH, 5);
      expect(standHeight(STAND.u0 - 0.3, v)).toBeCloseTo((r + 1) * STAND.rowH, 5);
    }
    // Every step is one riser up from the last.
    for (let k = 1; k < STAND.rows * STAND_STEPS; k++) expect(standStep(STAIRS_V0 + (k + 0.5) * STAND_TREAD) - standStep(STAIRS_V0 + (k - 0.5) * STAND_TREAD)).toBeCloseTo(STAND.rowH / STAND_STEPS, 5);
  });
});

describe("NPC karts", () => {
  it("never drive into each other, reach real speeds and finish in a spread", () => {
    const ks = gridKarts("9:1", []), dt = 1 / 60;
    let t = 0, touch = 0, top = 0;
    for (let f = 0; f < 60 * 100; f++) {
      t += dt; stepRace(ks, t, dt, t);
      for (const k of ks) top = Math.max(top, k.v);
      for (let a = 0; a < ks.length; a++) for (let b = a + 1; b < ks.length; b++) {
        if (ks[a]!.out || ks[b]!.out) continue;
        let d = ks[b]!.s - ks[a]!.s; d = ((d % TRACK_LENGTH) + TRACK_LENGTH * 1.5) % TRACK_LENGTH - TRACK_LENGTH / 2;
        if (Math.abs(d) < 1.9 && Math.abs(ks[b]!.lat - ks[a]!.lat) < 1.35) touch++;
      }
    }
    expect(touch).toBeLessThan(10);
    expect(top).toBeGreaterThan(15);
    const o = order(ks);
    expect(o.every((k) => k.finished !== null)).toBe(true);
    expect(o[o.length - 1]!.finished! - o[0]!.finished!).toBeGreaterThan(2);
    // (Once past the line they stop and leave the track.)
    expect(ks.every((k) => k.out)).toBe(true);
  });
});
