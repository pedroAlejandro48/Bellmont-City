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
