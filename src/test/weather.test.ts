import { describe, expect, it } from "vitest";
import { SPELL, spellKind, weatherAt } from "@/game/weather";

describe("weather", () => {
  it("is the same for everyone with the same seed and clock", () => {
    expect(weatherAt(12345, 7)).toEqual(weatherAt(12345, 7));
  });
  it("starts clear and has every kind over time", () => {
    expect(weatherAt(10, 1).kind).toBe("clear");
    const kinds = new Set(Array.from({ length: 200 }, (_, i) => spellKind(1, i + 1)));
    expect(kinds).toEqual(new Set(["clear", "cloudy", "rain", "fog"]));
  });
  it("fades smoothly between spells: clouds before rain, rain gone before the clouds clear", () => {
    let spell = 1; while (!(spellKind(3, spell) === "clear" && spellKind(3, spell + 1) === "rain")) spell++;
    const w = (s: number) => weatherAt(spell * SPELL + s, 3);
    expect(w(100).rain).toBe(0); expect(w(SPELL - 0.001).rain).toBeCloseTo(1, 2);
    for (let s = SPELL - 160; s < SPELL; s += 2) {
      expect(Math.abs(w(s + 2).rain - w(s).rain)).toBeLessThan(0.1);
      if (w(s).rain > 0) expect(w(s).clouds).toBeCloseTo(1, 5);
    }
    let out = spell + 1; while (!(spellKind(3, out) === "rain" && spellKind(3, out + 1) === "clear")) out++;
    const v = (s: number) => weatherAt(out * SPELL + s, 3);
    for (let s = SPELL - 160; s < SPELL; s += 2) if (v(s).clouds < 1) expect(v(s).rain).toBe(0);
    expect(v(SPELL - 0.001).clouds).toBeCloseTo(0, 2);
  });
});
