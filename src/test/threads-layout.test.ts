import { describe, expect, it } from "vitest";
import { CLOTHES, pieceByN } from "@/game/clothes";
import { PIECE_PITCH, threadsLayout } from "@/game/threads";

describe("Threads layout", () => {
  const T = threadsLayout({ minX: -13.95, maxX: 13.95, minZ: -12.74, maxZ: -0.2 }, 1);
  it("puts every piece out once, men on the −x side and women on the +x side", () => {
    const shown = new Set(T.slots.map((s) => s.n));
    expect(shown.size).toBe(CLOTHES.length);
    for (const s of T.slots) {
      const p = pieceByN(s.n)!;
      if (p.section === "men" || p.section === "ties") expect(s.x).toBeLessThan(-2);
      if (p.section === "women") expect(s.x).toBeGreaterThan(2);
    }
  });
  it("leaves no bar empty and never crowds a bar", () => {
    const hang = T.slots.filter((s) => s.kind === "hang");
    for (const b of T.bars) {
      const on = hang.filter((s) => Math.abs(s.x - (b.x0 + b.x1) / 2) < 0.01 && Math.min(b.z0, b.z1) - 0.01 <= s.z && s.z <= Math.max(b.z0, b.z1) + 0.01);
      expect(on.length).toBeGreaterThan(0);
      const L = Math.hypot(b.x1 - b.x0, b.z1 - b.z0);
      expect(L / on.length).toBeGreaterThanOrEqual(PIECE_PITCH - 0.001);
    }
  });
});
