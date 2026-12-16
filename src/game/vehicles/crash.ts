// Crashes between vehicles (pure): who gets how much of the knock, by their masses, how fast they close on each
// other along the line between them, and where they touch (an off-centre knock also turns them).

/** A car's weight (kg) from its size: ~180 kg per m² of footprint (a 4.3 × 1.8 m hatchback ≈ 1,400 kg). */
export const carMass = (L: number, W: number) => Math.max(900, Math.min(3200, 180 * L * W));
/** Bounce: how much of the closing speed comes back apart (crumpling metal keeps most of it). */
export const CRASH_BOUNCE = 0.15;
/** Below this closing speed (m/s) two vehicles just touch: they stop against each other, no knock. */
export const CRASH_MIN = 0.4;

export type CrashBody = { m: number; L: number; W: number; x: number; z: number; vx: number; vz: number };
export type CrashResult = { rel: number; dv1: [number, number]; dv2: [number, number]; spin1: number; spin2: number };

/**
 * Body 1 and body 2 touching: the impulse along the line between their middles. `rel` is how fast they were
 * closing (m/s; ≤ CRASH_MIN: nothing happens). Each gets a change of velocity (lighter ones more) and a turn
 * (rad/s) from where the knock lands (the touching point is taken halfway between their nearest ends).
 */
export function crash(a: CrashBody, b: CrashBody): CrashResult | null {
  let nx = b.x - a.x, nz = b.z - a.z;
  const d = Math.hypot(nx, nz) || 1e-6; nx /= d; nz /= d;
  const rel = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
  if (rel <= CRASH_MIN) return null;
  const j = (1 + CRASH_BOUNCE) * rel / (1 / a.m + 1 / b.m);
  const px = a.x + nx * d * 0.5, pz = a.z + nz * d * 0.5;
  // (The knock goes half along the line between them, half the way they were closing: hit off-centre, the
  // difference turns them.)
  const rx = a.vx - b.vx, rz = a.vz - b.vz, rl = Math.hypot(rx, rz) || 1;
  let dx = nx + rx / rl, dz = nz + rz / rl;
  const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
  if (dx * nx + dz * nz < 0.5) { dx = nx; dz = nz; }
  nx = dx; nz = dz;
  const ia = a.m * (a.L * a.L + a.W * a.W) / 12, ib = b.m * (b.L * b.L + b.W * b.W) / 12;
  // (Turn about +y from the knock F at r: r.z·F.x − r.x·F.z; softened — tyres and crumple soak up some of it.)
  const turn = (rx: number, rz: number, fx: number, fz: number, i: number) => 0.6 * (rz * fx - rx * fz) / i;
  return {
    rel,
    dv1: [-j / a.m * nx, -j / a.m * nz],
    dv2: [j / b.m * nx, j / b.m * nz],
    spin1: turn(px - a.x, pz - a.z, -j * nx, -j * nz, ia),
    spin2: turn(px - b.x, pz - b.z, j * nx, j * nz, ib),
  };
}
