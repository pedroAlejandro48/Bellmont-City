import { describe, expect, it } from "vitest";
import { lapStep, lapTime, type Lap, type LapInput, type LapTimer } from "@/game/lapChrono";
import { LAP_RECORD, START_S, TRACK, TRACK_LENGTH, VALLEY_SITE, SEATS, onAsphalt, pointAt, siteSolids, CIRCUIT_SOLIDS, STANDS, standUV, poleFallen, VALLEY_JUNK } from "@/game/circuit";
import { carSpec } from "@/game/vehicles/carModel";
import { circleBoxPush, generateCity, WORLD_HALF, MAIN_ROAD_WIDTH, wildernessCenter } from "@/game/config";
import { setTerrainSeed } from "@/game/terrain";
import { dirtNear, dirtPath, DIRT_HALF } from "@/game/dirtRoad";
import { paved } from "@/game/vehicles/carDrive";

const DT = 1 / 60, HALF = 2.5;
const place = (s: number, speed: number, brake: boolean, off = 0): NonNullable<LapInput> => { const p = pointAt(s); return { u: p.u - p.tv * off, v: p.v + p.tu * off, yaw: Math.atan2(p.tu, p.tv), speed, half: HALF, brake }; };
describe("Valleystop's chronometer", () => {
  const arm = () => {
    const t: LapTimer = { still: 0 }; let lap: Lap | null = null;
    for (let i = 0; i < 58; i++) lap = lapStep(lap, t, place(START_S - 10, 0, true), DT, 0);
    expect(lap).toBeNull();
    for (let i = 0; i < 6; i++) lap = lapStep(lap, t, place(START_S - 10, 0, true), DT, 0);
    expect(lap).toMatchObject({ phase: "ready", ms: 0 });
    return { t, lap: lap! };
  };
  it("arms after a second, starts as the brake is let go and stops at the line after a lap", () => {
    const { t, lap: l0 } = arm(); let lap: Lap | null = l0;
    for (let i = 0; i < 120; i++) lap = lapStep(lap, t, place(START_S - 10, 0, true), DT, 0);
    expect(lap!.ms).toBe(0);
    lap = lapStep(lap, t, place(START_S - 10, 0, false), DT, 0);
    expect(lap!.phase).toBe("running");
    const v = 40; let s = START_S - 10, n = 0;
    while (lap!.phase === "running" && n < 20000) { s += v * DT; n++; lap = lapStep(lap, t, place(s, v, false), DT, 0); }
    expect(lap).toMatchObject({ phase: "done", newBest: true });
    // The nose goes from 7.5 m before the line, once round, to the line.
    expect(lap!.ms / 1000).toBeCloseTo((TRACK_LENGTH + 10 - HALF) / v, 1);
    const ms = lap!.ms; lap = lapStep(lap, t, place(s + 30, v, false), DT, ms); expect(lap!.ms).toBe(ms);
  });
  it("goes away past two car lengths off the track, not before", () => {
    const { t, lap } = arm(); let l: Lap | null = lapStep(lap, t, place(START_S - 10, 0, false), DT, 0);
    const w = pointAt(START_S).w / 2;
    l = lapStep(l, t, place(START_S + 20, 20, false, w + 8), DT, 0); expect(l).not.toBeNull();
    l = lapStep(l, t, place(START_S + 21, 20, false, w + 10), DT, 0); expect(l).toBeNull();
  });
  it("only behind the line, facing it", () => {
    for (const d of [place(START_S + 10, 0, true), place(START_S - 90, 0, true), { ...place(START_S - 10, 0, true), yaw: -1.6 }, place(START_S - 10, 0, true, 12)]) {
      const t: LapTimer = { still: 0 }; let lap: Lap | null = null;
      for (let i = 0; i < 120; i++) lap = lapStep(lap, t, d, DT, 0);
      expect(lap).toBeNull();
    }
  });
  it("shows minutes, seconds and hundredths", () => { expect(lapTime(0)).toBe("00:00:00"); expect(lapTime(77550)).toBe("01:17:55"); expect(lapTime(LAP_RECORD.ms)).toBe("01:17:55"); });
});
describe("Valleystop's solids", () => {
  const S = siteSolids(VALLEY_SITE), asBox = (b: (typeof S)[number]) => ({ x: b.u, z: b.v, hx: b.hu, hz: b.hv, yaw: b.yaw });
  const free = (u: number, v: number, r: number) => S.every((b) => { if (b.y0 > 1.6) return true; const [a, c] = circleBoxPush(u, v, r, asBox(b)); return Math.hypot(a, c) < 1e-6; });
  it("a car can drive in from the entrance to the track, and nothing stands on the track", () => {
    for (let v = 326; v >= 145; v -= 1) { const u = v > 290 ? 0 : Math.min(28, (290 - v) * 1.2); expect([u, v, free(u, v, 1.3)]).toEqual([u, v, true]); }
    for (const p of TRACK) for (const l of [-1, 0, 1]) expect(free(p.u - p.tv * l * (p.w / 2 - 1), p.v + p.tu * l * (p.w / 2 - 1), 0.9)).toBe(true);
  });
  it("has its fence, its leaning things and its wrecks solid", () => {
    for (const k of ["fence", "fallen", "junk", "board", "sign", "poster", "gantry", "post", "rail"]) expect(S.some((b) => b.kind === k)).toBe(true);
    for (const j of VALLEY_JUNK.filter((x) => x.kind === "car")) { const sp = carSpec(j.model!); expect(sp.drift).toBe(1); expect(Math.abs(j.hu * 2 - sp.L)).toBeLessThan(0.1); }
    // (A car's body is only tested above its sill: nothing solid is lower.)
    for (const b of S) if (b.y0 === 0 && b.kind !== "standrow") expect(b.y1).toBeGreaterThanOrEqual(0.6);
    expect(S.length).toBeLessThan(1400); void poleFallen;
  });
  it("every seat can still be reached and sat on at both circuits", () => {
    for (const s of SEATS) { const y = s.y; for (const b of CIRCUIT_SOLIDS) if (Math.abs(b.u - s.au) < b.hu + b.hv + 1 && Math.abs(b.v - s.av) < b.hu + b.hv + 1 && y < b.y1 - 0.02 && y + 1.8 > b.y0) { const [a, c] = circleBoxPush(s.au, s.av, 0.25, asBox(b)); expect(Math.hypot(a, c)).toBeLessThan(0.05); } }
    void STANDS; void standUV; void onAsphalt;
  });
});
describe("the way there", () => {
  it("no tree on the dirt road; dust from the pavement's edge on", () => {
    const seed = 4242; setTerrainSeed(seed); const P = dirtPath(seed); let trees = 0;
    for (let i = 10; i < P.x.length; i += 45) for (const t of generateCity(seed, P.x[i]!, P.z[i]!, 1).trees) { trees++; expect(dirtNear(seed, t.x, t.z).d).toBeGreaterThan(DIRT_HALF + 3.9); }
    expect(trees).toBeGreaterThan(50);
    for (const x of [WORLD_HALF + 300, WORLD_HALF + 3000]) { const c = wildernessCenter("x", x, seed); expect(paved(x, c + MAIN_ROAD_WIDTH / 2 - 0.3, seed)).toBe(true); expect(paved(x, c + MAIN_ROAD_WIDTH / 2 + 0.4, seed)).toBe(false); }
  }, 20000);
});
