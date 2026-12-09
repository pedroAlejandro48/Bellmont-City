import { describe, expect, it } from "vitest";
import { DEFAULT_SAVE } from "@/game/config";
import { floorY } from "@/game/apartments";
import { readSave } from "@/game/saves";
import { createState, toSave } from "@/game/state";

describe("saving up in an apartment building", () => {
  it("comes back on the same floor, inside the building", () => {
    const s = createState(DEFAULT_SAVE);
    s.level = { building: "10:20", floor: 7, y: floorY(7) };
    s.interior = { key: "10:20#7", phase: "inside", startedAt: 0, from: [0, 0], fromYaw: 0, outside: [4, 5], outsideYaw: 1, cameraSet: true };
    s.pos.set(12, floorY(7), 30); s.rotY = 0.5;
    const save = readSave(JSON.parse(JSON.stringify(toSave(s))));
    expect(save.apt).toEqual({ building: "10:20", floor: 7, x: 12, z: 30, yaw: 0.5, outside: [4, 5], outsideYaw: 1 });
    const back = createState(save);
    expect(back.level).toEqual({ building: "10:20", floor: 7, y: floorY(7) });
    expect(back.interior?.key).toBe("10:20#7");
    expect(back.interior?.phase).toBe("inside");
    expect([back.pos.x, back.pos.y, back.pos.z]).toEqual([12, floorY(7), 30]);
  });
  it("in the lobby or outside, nothing is kept", () => {
    const s = createState(DEFAULT_SAVE);
    expect(toSave(s).apt).toBeNull();
    expect(readSave({ apt: { building: "1:2", floor: 0, x: 0, z: 0, outside: [0, 0] } }).apt).toBeNull();
  });
  const inLift = (level: number, screen: number | null) => {
    const s = createState(DEFAULT_SAVE);
    s.rooms.set("10:20", { frame: { ox: 0, oz: 0, c: 1, s: 0, rot: 0 }, bounds: { minX: -6, maxX: 6, minZ: -12, maxZ: 0 } } as never);
    s.level = { building: "10:20", floor: level, y: floorY(level) };
    s.interior = { key: "10:20#" + level, phase: "inside", startedAt: 0, from: [0, 0], fromYaw: 0, outside: [4, 5], outsideYaw: 1, cameraSet: true };
    s.inCar = true;
    if (screen !== null) s.liftShown = { b: "10:20", floors: [screen], screen };
    return createState(readSave(JSON.parse(JSON.stringify(toSave(s)))));
  };
  it("saved in the elevator: on the floor its screen showed, in the hallway in front of its doors — never up the shaft", () => {
    const back = inLift(7, 11);
    expect(back.level?.floor).toBe(11);
    expect(back.interior?.key).toBe("10:20#11");
    expect(back.pos.y).toBeCloseTo(floorY(11), 5);
    // In front of the shaft (x −6…−3.4, z −12…−9.4), not in it.
    expect(back.pos.x).toBeCloseTo(-4.7, 5);
    expect(back.pos.z).toBeGreaterThan(-9.4);
  });
  it("saved in the elevator at the lobby: in the lobby; at P: in the garage behind its back door", () => {
    const lobby = inLift(1, 1);
    expect(lobby.level).toBeNull();
    expect(lobby.interior?.key).toBe("10:20");
    expect(lobby.pos.y).toBeCloseTo(floorY(1), 5);
    const p = inLift(1, 0);
    expect(p.interior).toBeNull();
    expect(p.pos.y).toBeCloseTo(floorY(0), 5);
    expect(p.pos.z).toBeLessThan(-12);
  });
  it("a floor save standing in the shaft (car not there) comes back in front of its doors", () => {
    const s = createState(DEFAULT_SAVE);
    s.rooms.set("10:20", { frame: { ox: 0, oz: 0, c: 1, s: 0, rot: 0 }, bounds: { minX: -6, maxX: 6, minZ: -12, maxZ: 0 } } as never);
    s.level = { building: "10:20", floor: 9, y: floorY(9) };
    s.interior = { key: "10:20#9", phase: "inside", startedAt: 0, from: [0, 0], fromYaw: 0, outside: [4, 5], outsideYaw: 1, cameraSet: true };
    s.pos.set(-4.8, floorY(9), -10.5);
    const back = createState(readSave(JSON.parse(JSON.stringify(toSave(s)))));
    expect(back.level?.floor).toBe(9);
    expect(back.pos.z).toBeGreaterThan(-9.4);
  });
});
