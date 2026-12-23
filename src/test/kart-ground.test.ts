import { describe, it, expect } from "vitest";
import { TRACK, TRACK_W, BARRIER, KART_CLUB, bridgeHeight } from "../game/karting";
const DECK_HALF = BARRIER.off + BARRIER.t / 2 + 0.15;
describe("kart club ground", () => {
  it("has no holes: wherever the track or the bridge's deck is drawn, its ground is there too", () => {
    const H = KART_CLUB.half; let holes = 0;
    for (let u = -H; u <= H; u += 0.5) for (let v = -H; v <= H; v += 0.5) {
      let drawn = 0;
      for (const p of TRACK) {
        const du = u - p.u, dv = v - p.v; if (Math.abs(du * p.tu + dv * p.tv) > 0.3) continue;
        if (Math.abs(du * -p.tv + dv * p.tu) <= (p.h > 0.004 ? DECK_HALF - 0.2 : TRACK_W / 2)) drawn = Math.max(drawn, p.h);
      }
      if (drawn > 0.05 && drawn - (bridgeHeight(u, v, drawn + 0.5) ?? 0) > 0.12) holes++;
    }
    expect(holes).toBe(0);
  });
});
