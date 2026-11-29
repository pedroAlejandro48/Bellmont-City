import { describe, expect, it } from "vitest";
import { slideCart, steerCart } from "@/game/threads";

describe("Threads cart", () => {
  it("goes the way asked, turning wide", () => {
    let c = { x: 0, z: 0, yaw: 0, v: 0 };
    for (let i = 0; i < 300; i++) c = steerCart(c, { yaw: Math.PI / 2, speed: 1.25 }, 1 / 60);
    expect(c.x).toBeGreaterThan(1);
    expect(Math.abs(c.yaw - Math.PI / 2)).toBeLessThan(0.3);
  });
  it("backs up (pulled) when asked to go the way behind it", () => {
    let c = { x: 0, z: 0, yaw: 0, v: 0 };
    for (let i = 0; i < 120; i++) c = steerCart(c, { yaw: Math.PI, speed: 1.25 }, 1 / 60);
    expect(c.v).toBeLessThan(0);
    expect(c.z).toBeLessThan(-0.5);
  });
  it("slides along a wall instead of stopping", () => {
    const clear = (p: { x: number; z: number }) => p.z < 1;
    let c = { x: 0, z: 0.99, yaw: Math.PI / 4, v: 1 };
    const n = steerCart(c, { yaw: Math.PI / 4, speed: 1.25 }, 0.05);
    c = slideCart(c, n, clear);
    expect(c.x).toBeGreaterThan(0.02);
    expect(c.z).toBeLessThan(1);
  });
});
