import { describe, expect, it } from "vitest";
import { CYCLE } from "@/game/config";
import { HOUR_S, atClock, freeStarts, nextShifts, orderTip, readWork, settleWork, shiftNow, shiftPay, worksOn, type Mail, type WorkJob } from "@/game/work";
import { pathWalk } from "@/game/workShift";
import { sameOrder } from "@/game/food";

const job = (o: Partial<WorkJob> = {}): WorkJob => ({ place: "burger", pattern: "odd", hours: 2, start: 12, applied: 0, anchor: 2, hired: false, read: false, ...o });

describe("work schedules", () => {
  it("patterns", () => {
    expect([1, 2, 3, 4].map((d) => worksOn("odd", 1, d))).toEqual([true, false, true, false]);
    expect([1, 2, 3, 4].map((d) => worksOn("even", 1, d))).toEqual([false, true, false, true]);
    expect([2, 3, 4, 5].map((d) => worksOn("third", 2, d))).toEqual([true, false, false, true]);
  });
  it("hired exactly 24 in-game hours after applying, first shift at least an hour later", () => {
    const j = job({ applied: 100 }), mail: Mail[] = [];
    expect(settleWork([j], mail, 100 + CYCLE - 1)).toEqual([]);
    expect(settleWork([j], mail, 100 + CYCLE)).toHaveLength(1);
    expect(j.hired).toBe(true); expect(mail).toHaveLength(1);
    expect(atClock(j.first!, j.start)).toBeGreaterThanOrEqual(100 + CYCLE + HOUR_S);
    expect(mail[0]!.text).toContain(`Day ${j.first}`);
  });
  it("next shifts and the shift on now", () => {
    const j = job({ hired: true, first: 2 });
    const s = nextShifts(j, 0, 5);
    expect(s.map((x) => x.day)).toEqual([3, 5, 7, 9, 11]);
    expect(shiftNow(j, s[0]!.from - HOUR_S)).toBeNull();
    expect(shiftNow(j, s[0]!.from - 5)).not.toBeNull();
    expect(shiftNow(j, s[0]!.to)).toBeNull();
  });
  it("other jobs leave an hour between shifts, inside opening hours", () => {
    const g = job({ place: "grocery", start: 12, hours: 2 });
    const starts = freeStarts([g], "cafe", "odd", 2, 2);
    expect(starts.every((h) => h >= 6 && h + 2 <= 17)).toBe(true);
    expect(starts).not.toContain(10); expect(starts).not.toContain(14);
    expect(starts).toContain(9); expect(starts).toContain(15);
    expect(freeStarts([], "grocery", "odd", 2, 2)).toEqual(Array.from({ length: 16 }, (_, i) => 6 + i));
  });
  it("old every-day and 2-on-1-off jobs become every other day", () => {
    expect(readWork([{ ...job(), pattern: "daily" }, { ...job(), pattern: "twoOne" }]).map((j) => j.pattern)).toEqual(["odd", "odd"]);
  });
  it("pay: only the scheduled time worked; grocery pays more", () => {
    const from = atClock(2, 12), to = from + 2 * HOUR_S;
    expect(shiftPay("burger", from, to, from, to + 500)).toBeCloseTo(100, 5);
    expect(shiftPay("burger", from, to, from + HOUR_S, to)).toBeCloseTo(50, 5);
    expect(shiftPay("grocery", from, to, from, to)).toBeCloseTo(110, 5);
  });
  it("tips: whole dollars 1..10, none when slow", () => {
    for (let s = 0; s < 20; s += 0.5) { const t = orderTip(s); expect(Number.isInteger(t)).toBe(true); if (t) { expect(t).toBeGreaterThanOrEqual(1); expect(t).toBeLessThanOrEqual(10); } }
    expect(orderTip(60)).toBe(0);
  });
});

describe("walking a path", () => {
  it("passes through the points, starts and ends at rest", () => {
    const w = pathWalk([[0, 0], [2, 0], [2, 3]], 0, Math.PI);
    expect(w.at(0).x).toBeCloseTo(0); expect(w.at(w.T).z).toBeCloseTo(3);
    expect(w.at(0).speed).toBeLessThan(0.05); expect(w.at(w.T).speed).toBeLessThan(0.05);
    let prev = w.at(0);
    for (let t = 0.02; t <= w.T; t += 0.02) { const a = w.at(t); expect(Math.hypot(a.x - prev.x, a.z - prev.z)).toBeLessThan(0.08); prev = a; }
  });
});

describe("orders", () => {
  it("same items in any order", () => {
    expect(sameOrder(["Fries", "Cola"], ["Cola", "Fries"])).toBe(true);
    expect(sameOrder(["Fries", "Fries"], ["Fries"])).toBe(false);
  });
});
