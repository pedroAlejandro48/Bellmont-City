import { describe, expect, it } from "vitest";
import { BARRIER, BRIDGE, CROSS_S, KART_CLUB, START_S, TRACK, TRACK_LENGTH, TRACK_W, ahead, bridgeHeight, clubGround, gridSpot, nearestOnTrack, pointAt, fromClub } from "../game/karting";

describe("the go-kart track", () => {
  it("is a closed loop inside the fence, bends no tighter than the barriers allow", () => {
    process.stdout.write(`length ${TRACK_LENGTH.toFixed(1)} m, start ${START_S}, crossing ${CROSS_S.map((s) => s.toFixed(1))}\n`);
    expect(TRACK_LENGTH).toBeGreaterThan(250);
    for (const p of TRACK) {
      expect(Math.abs(p.u) + BARRIER.off + BARRIER.t / 2).toBeLessThan(KART_CLUB.fence);
      expect(Math.abs(p.v + 0) + 0).toBeLessThan(KART_CLUB.fence);
      expect(p.v + BARRIER.off).toBeLessThan(19.45);
      // (A radius tighter than the barrier's offset would fold the inner barrier over itself.)
      expect(1 / Math.max(1e-6, Math.abs(p.k))).toBeGreaterThan(BARRIER.off + 0.6);
    }
    const minR = Math.min(...TRACK.map((p) => 1 / Math.max(1e-6, Math.abs(p.k))));
    process.stdout.write(`tightest radius ${minR.toFixed(1)} m\n`);
  });
  it("only meets itself at the bridge", () => {
    const n = TRACK.length;
    for (let i = 0; i < n; i += 2) for (let j = i + 40; j < n; j += 2) {
      if (n - (j - i) < 40) continue;
      const a = TRACK[i]!, b = TRACK[j]!, d = Math.hypot(a.u - b.u, a.v - b.v);
      if (d < TRACK_W + 2 * BARRIER.t + 0.4) {
        // Then one of them is over the bridge's open span and the other under it.
        const near = (s: number, c: number) => Math.abs(ahead(c, s)) < BRIDGE.span + 6 || Math.abs(ahead(s, c)) < BRIDGE.span + 6;
        expect(near(a.s, CROSS_S[0]) && near(b.s, CROSS_S[1]) || near(b.s, CROSS_S[0]) && near(a.s, CROSS_S[1])).toBe(true);
      }
    }
  });
  it("climbs onto the bridge and back down gently, and the deck is over the lower track", () => {
    expect(pointAt(CROSS_S[0]).h).toBeCloseTo(BRIDGE.h, 2);
    expect(pointAt(CROSS_S[1]).h).toBe(0);
    for (let s = 0; s < TRACK_LENGTH; s += 0.5) expect(Math.abs(pointAt(s + 0.5).h - pointAt(s).h) / 0.5).toBeLessThan(0.16);
    const x = pointAt(CROSS_S[0]);
    expect(bridgeHeight(x.u, x.v, 3)).toBeCloseTo(BRIDGE.h, 1);
    expect(bridgeHeight(x.u, x.v, 0)).toBeNull();
    const [wx, wz] = fromClub(x.u, x.v);
    expect(clubGround(wx, wz, 0.2)).toBeCloseTo(KART_CLUB.base, 3);
    expect(clubGround(wx, wz, KART_CLUB.base + BRIDGE.h + 0.1)).toBeCloseTo(KART_CLUB.base + BRIDGE.h, 1);
  });
  it("puts the grid on the main straight, behind the line, on the track", () => {
    for (let k = 0; k < 9; k++) {
      const g = gridSpot(k), n = nearestOnTrack(g.u, g.v);
      expect(Math.abs(n.lat)).toBeLessThan(TRACK_W / 2 - 0.8);
      expect(ahead(g.s, START_S)).toBeLessThan(20);
      expect(pointAt(g.s).h).toBe(0);
    }
  });
});
describe("the bridge's embankments", () => {
  it("never reach the lower track", () => {
    const lower = TRACK.filter((p) => Math.abs(p.s - CROSS_S[1]) < 40);
    for (const p of TRACK) {
      if (p.h < 0.01 || Math.abs(p.s - CROSS_S[0]) < BRIDGE.span) continue;
      for (const q of lower) expect(Math.hypot(p.u - q.u, p.v - q.v)).toBeGreaterThan(BARRIER.off * 2 + BARRIER.t);
    }
  });
});
