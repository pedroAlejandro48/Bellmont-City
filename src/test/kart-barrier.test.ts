import { describe, it, expect } from "vitest";
import { barrierSlide, parkingBay, PARKING, TRACK, BARRIER } from "../game/karting";

describe("kart barriers", () => {
  it("parking bays are clear of the closed track", () => {
    for (let k = 0; k < PARKING.count; k++) { const p = parkingBay(k); expect(barrierSlide(p.u, p.v, 0, Math.PI, 1.42, 2.0, true)).toBeNull(); }
  });
  it("a kart into a barrier is pushed back in; the closed track keeps a kart out", () => {
    const p = TRACK[300]!, lat = BARRIER.off - 0.4;
    const u = p.u - p.tv * lat, v = p.v + p.tu * lat, yaw = Math.atan2(p.tu, p.tv);
    const b = barrierSlide(u, v, p.h, yaw, 1.42, 2.0)!;
    expect(b).not.toBeNull();
    const after = (u + b.du - p.u) * -p.tv + (v + b.dv - p.v) * p.tu;
    expect(Math.abs(after)).toBeLessThan(lat);
    expect(b.nu * -p.tv + b.nv * p.tu).toBeLessThan(0);
    expect(barrierSlide(p.u, p.v, p.h, yaw, 1.42, 2.0)).toBeNull();
    expect(barrierSlide(p.u, p.v, p.h, yaw, 1.42, 2.0, true)).not.toBeNull();
  });
});
