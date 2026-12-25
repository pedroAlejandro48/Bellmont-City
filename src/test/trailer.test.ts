import { describe, expect, it } from "vitest";
import { carSpec, CAR_SPECS } from "@/game/vehicles/carModel";
import { fitsDeck, followHitch, hitchOf, MAX_BEND, onDeck, RAMP_DOWN, towPull, trailerBehind, trailerSurface, TRAILER, towsTrailer, keepOnDeck, rampBox, inLane, trailerSolids, trailerWire, readTrailerWire, readCarried, rampShape } from "@/game/vehicles/trailer";
import { carSpeed, carYawStep, DRIVE } from "@/game/vehicles/carDrive";
import { readCars } from "@/game/life";

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** Drive a truck (bicycle model) with a trailer for `secs`, returning the trailer and the largest bend seen. */
function drive(speed: number, steer: number, secs: number) {
  const spec = carSpec("haul"), t = trailerBehind(spec, 0, 0, 0);
  let x = 0, z = 0, yaw = 0, maxBend = 0;
  const dt = 1 / 60;
  for (let i = 0; i < secs / dt; i++) {
    yaw += carYawStep(speed, steer, spec.wb, dt); x += Math.sin(yaw) * speed * dt; z += Math.cos(yaw) * speed * dt;
    const h = hitchOf(spec), hx = x + Math.sin(yaw) * h.x, hz = z + Math.cos(yaw) * h.x;
    followHitch(t, hx, hz, yaw);
    maxBend = Math.max(maxBend, Math.abs(wrap(t.yaw - yaw)));
    // (The ball and the coupler stay together.)
    expect(Math.hypot(hx - t.x - Math.sin(t.yaw) * TRAILER.HX, hz - t.z - Math.cos(t.yaw) * TRAILER.HX)).toBeLessThan(1e-9);
  }
  return { t, x, z, yaw, maxBend, spec };
}

describe("car trailer", () => {
  it("only pickups tow one", () => {
    expect(CAR_SPECS.filter((c) => towsTrailer(c.id)).map((c) => c.id).sort()).toEqual(["dune", "haul"]);
  });
  it("follows straight behind going straight", () => {
    const r = drive(10, 0, 5);
    expect(Math.abs(wrap(r.t.yaw - r.yaw))).toBeLessThan(1e-6);
  });
  it("cuts inside a turn going forward (off-tracking), like a real trailer", () => {
    // (In a steady turn the trailer settles at a bend toward the inside of it, short of the stop.)
    const r = drive(5, 0.25, 40);
    const bend = Math.abs(wrap(r.t.yaw - r.yaw));
    expect(bend).toBeGreaterThan(0.2);
    expect(bend).toBeLessThan(MAX_BEND);
  });
  it("jackknifes backing up with the wheel turned, but never past 90°", () => {
    const r = drive(-3, 0.5, 30);
    expect(r.maxBend).toBeGreaterThan(MAX_BEND - 1e-6);
    expect(r.maxBend).toBeLessThanOrEqual(MAX_BEND + 1e-9);
  });
  it("its deck and lowered ramp are ground; the ramp's lip meets the road", () => {
    const t = { ...trailerBehind(carSpec("haul"), 0, 0, 0), x: 0, z: 0 };
    // Facing +z: the deck's middle is ahead of the axle at (0, z), the ramp behind it.
    expect(trailerSurface(t, 0, 0)).toBeCloseTo(TRAILER.DECK, 6);
    expect(trailerSurface(t, 0, TRAILER.DR - 1)).toBeNull(); // ramp up: nothing behind the deck
    t.ramp = 1;
    const lip = TRAILER.DR - TRAILER.RAMP * Math.cos(RAMP_DOWN) + 1e-3;
    expect(trailerSurface(t, 0, lip)!).toBeLessThan(0.01);
    expect(trailerSurface(t, 0, TRAILER.DR - 1)!).toBeCloseTo(TRAILER.DECK / 2, 1);
    expect(trailerSurface(t, 2, 0)).toBeNull(); // beside it
  });
  it("carries every sedan and SUV; a pickup is too long", () => {
    const t = { ...trailerBehind(carSpec("haul"), 0, 0, 0), x: 0, z: 0 }, mid = (TRAILER.DF + TRAILER.DR) / 2;
    for (const c of CAR_SPECS) {
      if (c.kart) continue;
      const at = onDeck(t, 0, mid, 0)!;
      expect(at).not.toBeNull();
      expect(fitsDeck(at, c.L, c.W)).toBe(c.L <= 5.6);
    }
    // Not lined up with it: it doesn't fit.
    expect(fitsDeck({ lx: mid, lz: 0, ryaw: 0.7 }, 4.4, 1.85)).toBe(false);
    // The headboard stops a car driving on too far.
    const k = keepOnDeck(t, { lx: 2.0, lz: 0, ryaw: 0 }, 4.4, 1.85);
    expect(k.stop).toBe(true); expect(k.lx + 2.2).toBeLessThanOrEqual(TRAILER.DF + 0.15 + 1e-9);
  });
  it("slows the truck by what it pulls (F = m·a)", () => {
    const empty = towPull("haul", null), metro = towPull("haul", "metro"), summit = towPull("haul", "summit");
    expect(empty).toBeLessThan(1); expect(metro).toBeLessThan(empty); expect(summit).toBeLessThan(metro);
    const spec = carSpec("haul"), inp = { gas: true, brake: false, steer: 0, throttle: 1 };
    const a = (load: number) => carSpeed(spec, 5, inp, true, DRIVE, 0.1, 0, 1, false, load).v - 5;
    expect(a(metro) / a(1)).toBeCloseTo(metro, 5);
  });
  it("is kept in saves", () => {
    const cars = readCars([{ model: "haul", x: 1, y: 0, z: 2, yaw: 0.5, locked: true, park: true, id: "a", trailer: { yaw: 0.9, ramp: 1 } },
      { model: "metro", x: 1, y: 0.5, z: -3, yaw: 0.5, locked: true, park: true, on: { car: "a", lx: 0.1, lz: 0, ryaw: 0 } }])!;
    expect(cars[0]!.trailer).toEqual({ yaw: 0.9, ramp: 1 });
    expect(cars[1]!.on).toEqual({ car: "a", lx: 0.1, lz: 0, ryaw: 0 });
  });
  it("has a solid ramp behind it only while it's down", () => {
    const t = { ...trailerBehind(carSpec("haul"), 0, 0, 0), x: 0, z: 0 };
    expect(rampBox(t)).toBeNull();
    const down = { ...t, ramp: 1 }, b = rampBox(down)!;
    expect(b.hz * 2).toBeCloseTo(TRAILER.RAMP * Math.cos(RAMP_DOWN), 5);
    expect(b.z).toBeLessThan(TRAILER.DR); // behind the deck (heading +z)
    // A car on the deck or driving up the ramp is in its lane; one beside it isn't.
    expect(inLane(down, 0, 0)).toBe(true); expect(inLane(down, 0, TRAILER.DR - 1.5)).toBe(true); expect(inLane(down, 3, 0)).toBe(false);
    // The ramp's physics box lies along the ramp: its middle over the ground, under the deck.
    const r = trailerSolids(down)[1]!;
    expect(r.y).toBeGreaterThan(0); expect(r.y).toBeLessThan(TRAILER.DECK);
    const up = trailerSolids(t)[1]!;
    expect(up.y).toBeGreaterThan(TRAILER.DECK + 0.4); // folded: standing up behind the deck
  });
  it("goes out to other players whole (where, ramp, which way it's going, what rides on it)", () => {
    const t = { ...trailerBehind(carSpec("haul"), 3, 4, 0.5), ramp: 0.4, want: 1 as const };
    const back = readTrailerWire(trailerWire(t))!;
    expect(back.want).toBe(1); expect(back.ramp).toBeCloseTo(0.4, 3); expect(back.x).toBeCloseTo(t.x, 3);
    expect(readCarried("u1~a|0.5|0|3.14")).toEqual({ gid: "u1~a", lx: 0.5, lz: 0, ryaw: 3.14 });
    expect(readCarried("")).toBeNull();
  });
  it("folds the ramp in half: low when folded, never into the ground on the way, flat when down", () => {
    let top = 0;
    for (let k = 0; k <= 1.0001; k += 0.02) {
      const r = rampShape(k);
      for (const p of [r.innerEnd, r.mid, r.outerStart, r.tip]) { expect(p[1]).toBeGreaterThan(-0.12); top = Math.max(top, p[1]); }
      expect(Math.min(r.innerEnd[0], r.tip[0])).toBeLessThan(TRAILER.DR + 0.2); // always behind the deck
    }
    expect(top).toBeLessThan(TRAILER.DECK + TRAILER.RAMP / 2 + 0.1); // never taller than half the ramp over the deck
    const up = rampShape(0), down = rampShape(1);
    expect(up.innerEnd[1]).toBeCloseTo(TRAILER.DECK + TRAILER.RAMP / 2, 1);
    expect(up.tip[1]).toBeGreaterThan(TRAILER.DECK - 0.1); expect(up.tip[1]).toBeLessThan(up.innerEnd[1]); // hangs down behind it
    expect(down.tip[1]).toBeCloseTo(0, 2); expect(down.b).toBeCloseTo(down.a, 6); // one straight slope to the ground
  });
});
