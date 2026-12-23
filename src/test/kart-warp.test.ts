import { describe, expect, it } from "vitest";
import { warpBlack, WARP_OUT, WARP_HOLD, WARP_TOTAL } from "@/game/RaceWarp";
import { TRACK, offTrack, parkingBay } from "@/game/karting";

describe("going into a race", () => {
  it("fades to black, holds, fades back", () => {
    expect(warpBlack(0)).toBe(0);
    expect(warpBlack(WARP_OUT / 2)).toBeCloseTo(0.5);
    expect(warpBlack(WARP_OUT + WARP_HOLD / 2)).toBe(1);
    expect(warpBlack(WARP_TOTAL)).toBeCloseTo(0);
  });
  it("only vehicles on the track count as on it", () => {
    const p = TRACK[40]!;
    expect(offTrack(p.u, p.v, p.h, 1)).not.toBeNull();
    for (let k = 0; k < 10; k++) { const b = parkingBay(k); expect(offTrack(b.u, b.v, 0, 1)).toBeNull(); }
  });
});

import { besideTrack } from "@/game/kartRuntime";
import { KART_CLUB, toClub } from "@/game/karting";
describe("walking on the track when a race starts", () => {
  it("puts you just off it, past the barrier, facing it", () => {
    let missing = 0;
    for (let i = 0; i < TRACK.length; i += 7) {
      const p = TRACK[i]!, x = p.u + KART_CLUB.cx, z = p.v + KART_CLUB.cz, y = KART_CLUB.base + p.h;
      const s = besideTrack(x, y, z);
      if (!s) { missing++; continue; }
      const [u, v] = toClub(s.x, s.z);
      expect(offTrack(u, v, p.h, 0.3)).toBeNull();
      const d = Math.hypot(u - p.u, v - p.v);
      expect(d).toBeLessThan(16);
      // Facing back toward where they were.
      expect(Math.sin(s.yaw) * (p.u - u) + Math.cos(s.yaw) * (p.v - v)).toBeGreaterThan(0);
    }
    expect(missing).toBe(0);
  });
});
