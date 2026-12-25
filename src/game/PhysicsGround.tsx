import { BallCollider, CuboidCollider, RigidBody } from "@react-three/rapier";
import { roomShell } from "./restaurantRoom";
import { garages, groundHoles, rectMinus } from "./garage";
import { GaragePhysics } from "./Garage";
import { GarageParkedSolids } from "./vehicles/GarageParked";
import { isSolidNear, useSolidBlock } from "./nearPhysics";
import type { GameState } from "./state";
import { BUILDING_ENTRANCE, PARK_LAMPS, PARK_LAMP_HEIGHT, SIDEWALK_H, PARK_OBELISK_HEIGHT, PARK_BENCHES, PARK_ARCH, type City, openGroundFloor, PARKING_LOTS, LOT, floorHeight, WORLD_HALF } from "./config";

/**
 * What the character can bump into: the ground everywhere, and the blocks, buildings, trees, lamps and the park's
 * things only around the character (nearPhysics) — further away they are only drawn.
 */
export function PhysicsGround({ city, x, z, state }: { city: City; x: number; z: number; state: GameState }) {
  const block = useSolidBlock(state), near = (px: number, pz: number) => isSolidNear(block, px, pz);
  const parkNear = near(0, 0);
  // (Nearby garages' ramps and halls are holes in the ground; the ramps' strips holes in their blocks' sidewalks.)
  const gs = garages().filter((g) => near((g.allW.x0 + g.allW.x1) / 2, (g.allW.z0 + g.allW.z1) / 2));
  // (Only the city's flat ground: past its edge the land is Terrain.tsx's TerrainPhysics.)
  const E = WORLD_HALF + 40;
  const ground = rectMinus({ x0: Math.max(-E, x - 500), x1: Math.min(E, x + 500), z0: Math.max(-E, z - 500), z1: Math.min(E, z + 500) }, gs.flatMap(groundHoles)).filter((r) => r.x1 > r.x0 && r.z1 > r.z0);
  return <>
  <RigidBody type="fixed" colliders={false} ref={(body) => { if (body) body.userData = "ground"; }}>
    {ground.map((r) => <CuboidCollider key={`g${r.x0}:${r.z0}`} args={[(r.x1 - r.x0) / 2, 0.5, (r.z1 - r.z0) / 2]} position={[(r.x0 + r.x1) / 2, -0.5, (r.z0 + r.z1) / 2]} friction={1.2} />)}
  </RigidBody>
  <RigidBody type="fixed" colliders={false}>
    {city.blocks.filter((b) => near(b.x, b.z) && !b.club).flatMap((b) => rectMinus({ x0: b.x - b.w / 2, x1: b.x + b.w / 2, z0: b.z - b.d / 2, z1: b.z + b.d / 2 }, gs.flatMap((g) => [g.stripW, g.shaftW])).map((r) =>
      <CuboidCollider key={`p${r.x0}:${r.z0}`} args={[(r.x1 - r.x0) / 2, SIDEWALK_H / 2, (r.z1 - r.z0) / 2]} position={[(r.x0 + r.x1) / 2, SIDEWALK_H / 2, (r.z0 + r.z1) / 2]} />))}
    {city.buildings.filter((b) => near(b.x, b.z)).map((b) => {
      // A restaurant's ground floor is a room (its walls are below); the building is solid above it.
      const base = openGroundFloor(b) ? BUILDING_ENTRANCE.floorHeight : 0, h = b.h - base;
      if (b.venue === "apartments" || b.venue === "clothing") {
        // Hollow above the lobby too (Bell Mall: above the shop, its floor 2) (its floors are rooms): only its outside walls.
        const y = base + h / 2 + SIDEWALK_H, t = 0.1;
        return <group key={`b${b.x}:${b.z}`}>
          <CuboidCollider args={[b.w / 2, h / 2, t]} position={[b.x, y, b.z - b.d / 2 + t]} />
          <CuboidCollider args={[b.w / 2, h / 2, t]} position={[b.x, y, b.z + b.d / 2 - t]} />
          <CuboidCollider args={[t, h / 2, b.d / 2]} position={[b.x - b.w / 2 + t, y, b.z]} />
          <CuboidCollider args={[t, h / 2, b.d / 2]} position={[b.x + b.w / 2 - t, y, b.z]} />
        </group>;
      }
      return <CuboidCollider key={`b${b.x}:${b.z}`} args={[b.w / 2, h / 2, b.d / 2]} position={[b.x, base + h / 2 + SIDEWALK_H, b.z]} />;
    })}
    {city.trees.filter((t) => near(t.x, t.z)).map((t) => <CuboidCollider key={`t${t.x}:${t.z}`} args={[0.25, 2, 0.25]} position={[t.x, 2 + floorHeight(t.x, t.z), t.z]} />)}
    {city.lamps.filter((l) => near(l.x, l.z)).map((l) => <CuboidCollider key={`l${l.x}:${l.z}`} args={[0.15, 3, 0.15]} position={[l.x, 3 + (l.y ?? 0), l.z]} />)}
    {PARKING_LOTS.filter((l) => near((l.x0 + l.x1) / 2, (l.z0 + l.z1) / 2)).map((l) => <group key={`lot${l.i},${l.j}`}>
      <CuboidCollider args={[0.1, 1.3, 0.1]} position={[l.sign.x, SIDEWALK_H + 1.3, l.sign.z]} />
      {l.poles.map((p, i) => <CuboidCollider key={i} args={[0.2, LOT.pole / 2, 0.2]} position={[p.x, SIDEWALK_H + LOT.pole / 2, p.z]} />)}
    </group>)}
    {parkNear && city.blocks.some((b) => b.x === 0 && b.z === 0) && <>
      {PARK_BENCHES.map((b, i) => <CuboidCollider key={`bench${i}`} args={[1.3, 0.7, 0.4]} position={[b.x, 0.85, b.z]} rotation={[0, b.rot, 0]} />)}
      {[-1, 1].map((s) => <CuboidCollider key={`arch${s}`} args={[(PARK_ARCH.outer - PARK_ARCH.inner) / 2, PARK_ARCH.spring / 2, PARK_ARCH.depth / 2]} position={[s * (PARK_ARCH.outer + PARK_ARCH.inner) / 2, SIDEWALK_H + PARK_ARCH.spring / 2, PARK_ARCH.z]} />)}
      {Array.from({ length: 17 }, (_, i) => { const angle = i / 16 * Math.PI, radius = (PARK_ARCH.outer + PARK_ARCH.inner) / 2; return <BallCollider key={`arc${i}`} args={[0.32]} position={[Math.cos(angle) * radius, SIDEWALK_H + PARK_ARCH.spring + Math.sin(angle) * radius, PARK_ARCH.z]} />; })}
      <CuboidCollider args={[1.25, 0.2, 1.25]} position={[0, 0.35, 0]} />
      {PARK_LAMPS.map((l, i) => <CuboidCollider key={`plamp${i}`} args={[0.12, PARK_LAMP_HEIGHT / 2, 0.12]} position={[l.x, SIDEWALK_H + PARK_LAMP_HEIGHT / 2, l.z]} />)}
    </>}
    {parkNear && city.blocks.some((b) => b.x === 0 && b.z === 0) && <CuboidCollider args={[0.65, PARK_OBELISK_HEIGHT / 2, 0.65]} position={[0, PARK_OBELISK_HEIGHT / 2, 0]} />}
  </RigidBody>
  {gs.map((g) => <GaragePhysics key={g.key} g={g} />)}
  {gs.map((g) => <GarageParkedSolids key={`pk${g.key}`} g={g} seed={state.worldSeed} />)}
  </>;
}

/** The walls and ceiling of each restaurant's room (the camera stays inside them, or outside). */
export function RestaurantWalls({ city, state }: { city: City; state: GameState }) {
  const block = useSolidBlock(state);
  return <RigidBody type="fixed" colliders={false} ref={(body) => { if (body) body.userData = "restaurant"; }}>
    {city.buildings.filter((b) => openGroundFloor(b) && isSolidNear(block, b.x, b.z)).flatMap((b) => roomShell(b).map((w, i) => <CuboidCollider key={`${b.x}:${b.z}:${i}`} args={[w.hx, w.hy, w.hz]} position={[w.x, w.y, w.z]} />))}
  </RigidBody>;
}