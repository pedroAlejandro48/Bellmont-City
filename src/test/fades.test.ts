import { describe, expect, it } from "vitest";
import { covers, overlap } from "@/lib/fades";

const box = (x: number, y: number, w: number, h: number) => ({ x, y, w, h });
describe("fades outside the game", () => {
  it("cuts what goes to the part that could be seen", () => {
    expect(overlap(box(0, 0, 100, 100), box(50, 80, 100, 100))).toEqual(box(50, 80, 50, 20));
    expect(overlap(box(0, 0, 10, 10), box(20, 20, 5, 5))).toMatchObject({ w: 0, h: 0 });
  });
  it("tells a page replaced by another in the same place from a box coming up over it", () => {
    expect(covers(box(0, 0, 360, 740), box(0, 0, 360, 740))).toBe(true);
    expect(covers(box(20, 20, 200, 300), box(0, 0, 360, 740))).toBe(false);
  });
});
