import { describe, expect, it } from "vitest";
import { REAR_AXLE, casterAngle, slideCart, steerCart, type CartPose } from "@/game/threads";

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

describe("cart wheels: fixed back axle, swivelling front casters", () => {
  const rear = (c: { x: number; z: number; yaw: number }) => [c.x - Math.sin(c.yaw) * REAR_AXLE, c.z - Math.cos(c.yaw) * REAR_AXLE] as const;
  it("turns on the spot about the back axle's middle when asked to go square to it", () => {
    let c: CartPose = { x: 0, z: 0, yaw: 0, v: 0 };
    const [rx, rz] = rear(c);
    // (Square to it at first: it only turns; once it points partly that way it starts rolling too.)
    for (let i = 0; i < 8; i++) c = steerCart(c, { yaw: Math.PI / 2, speed: 2 }, 1 / 60);
    expect(c.yaw).toBeGreaterThan(0.05);
    const [nx, nz] = rear(c);
    expect(Math.hypot(nx - rx, nz - rz)).toBeLessThan(0.02);
  });
  it("never slides its back wheels sideways, turning while rolling forward or back", () => {
    for (const goal of [0.6, -0.6, Math.PI - 0.5]) {
      let c: CartPose = { x: 0, z: 0, yaw: 0, v: 0 };
      for (let i = 0; i < 120; i++) {
        const [ax, az] = rear(c), n = steerCart(c, { yaw: goal + i * 0.01, speed: 2 }, 1 / 60), [bx, bz] = rear(n);
        // The back axle moves only along the cart (its heading half way through the step).
        const mid = (c.yaw + n.yaw) / 2, side = (bx - ax) * Math.cos(mid) - (bz - az) * Math.sin(mid);
        expect(Math.abs(side)).toBeLessThan(1e-9);
        c = n;
      }
      expect(Math.hypot(c.x, c.z)).toBeGreaterThan(0.3);
    }
  });
  it("swings the front casters toward the way the front goes", () => {
    expect(casterAngle({ x: 0, z: 0, yaw: 0, v: 1, w: 0 })).toBeCloseTo(0);
    expect(casterAngle({ x: 0, z: 0, yaw: 0, v: 1, w: 1 })).toBeGreaterThan(0.3);
    expect(Math.abs(casterAngle({ x: 0, z: 0, yaw: 0, v: -1, w: 0 }))).toBeCloseTo(Math.PI);
  });
});
