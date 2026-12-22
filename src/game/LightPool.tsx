import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import type { GameState } from "./state";
import { quality } from "./quality";
import { poolSizes, roomShadow, SHADOW_SHARE, takeFixtures, updateRoomShadows, installShadowSkip, watchShadow, type Fixture } from "./roomLight";
import { LIGHT_CUTS, setLightCut } from "./lightCut";
import { INNER_WALL } from "./aptRoom";

/** A doorway cut moved back through the whole wall (and 2 cm more): the cut used to lie on the wall's own face, so
 *  that face (and the shut door in it) flickered lit/unlit. Faces turned away from the lamp get nothing anyway. */
const THROUGH = INNER_WALL + 0.02;
const behind = (c: { x: number; z: number; nx: number; nz: number }) => { const l = Math.hypot(c.nx, c.nz) || 1; return { x: c.x - c.nx / l * THROUGH, z: c.z - c.nz / l * THROUGH, nx: c.nx, nz: c.nz }; };

/** How long a room you've walked out of (not through a door) keeps its lights on. */
const KEEP_MS = 2500;
/** How long a room left behind takes to fade out once it's no longer kept. */
const FADE_MS = 2000;
/** A lamp coming on / going off fades over this long (s). */
const FADE_IN = 0.55, FADE_OUT = 0.7;
/** How many real ceiling lights there are (shadowed + plain): a fixed number, so drawing code never rebuilds. */
export const POOL = () => poolSizes(quality().shadowMap >= 4096 ? 6 : 5);
export const POOL_SIZE = () => { const p = POOL(); return p.shadowed + p.plain; };

/**
 * The real ceiling lights: apartment rooms and hallways, the stairwells' landings, the elevator car, the little room
 * on the roof all offer their lit fixtures each frame (lightFixture); the pool's lights take them.
 *
 * Two kinds: shadowed lights stay in their rooms by their shadows, so they may take any fixture; plain ones (no
 * shadow) only take fixtures in the room you're in, or ones cut at a doorway (lightCut: a room seen through an open
 * door, the elevator through its open doors), which they light only on the far side of that doorway. The room you're
 * in and the room beyond a door being opened are always taken (`must`); then the nearest. Each light keeps its
 * fixture while it's still taken.
 */
export function LightPool({ state }: { state: GameState }) {
  const { shadowed: S, plain: P } = useMemo(() => POOL(), []);
  const n = S + P;
  const refs = useRef<(THREE.PointLight | null)[]>([]);
  const scene = useThree((t) => t.scene);
  useMemo(() => installShadowSkip(scene), [scene]);
  const held = useRef<(string | null)[]>(Array.from({ length: n }, () => null));
  const frame = useRef(0);
  const shade = useRef(new Map<string, number>()), prevPlain = useRef<string[]>([]), lastT = useRef(performance.now());
  const lastRoom = useRef<string | null>(null), lastPos = useRef({ x: 0, z: 0 });
  const lastByRoom = useRef(new Map<string, { at: number; list: Fixture[] }>());
  // Each lit fixture's brightness (0..1), eased: lamps fade in when they come on (a room beyond a door lights up as
  // the hand reaches the door) and fade out when they go, never a hard cut through a door's gaps.
  const level = useRef(new Map<string, { v: number; f: Fixture }>());
  const keep = useRef<{ room: string; until: number; fixtures: Fixture[]; cut?: { x: number; z: number; nx: number; nz: number } | undefined } | null>(null);
  useFrame(() => {
    const all0 = takeFixtures(), p = state.pos, pk = state.lightPeek, tNow = performance.now();
    // Leaving a room (through a door, out of the elevator, off the stairs, up or down the ladder): its lights stay
    // on until you're well through — for a door, until it has shut behind you (state.lightKeep); otherwise for
    // KEEP_MS after you crossed. Fixtures it no longer offers (another floor,
    // the roof) are kept from the last frame they were.
    const room = state.lightRoom;
    // The last fixtures offered for each room (kept ones may no longer be offered: another floor, the roof).
    for (const f of all0) if (f.room) { const l = lastByRoom.current.get(f.room); if (l && l.at === tNow) l.list.push(f); else lastByRoom.current.set(f.room, { at: tNow, list: [f] }); }
    // (What a room has lit right now: a room that was dark when left stays dark.)
    const litNow = (r: string) => { const e = lastByRoom.current.get(r); return e && tNow - e.at < 400 ? e.list : []; };
    if (room !== lastRoom.current) {
      const from = lastRoom.current;
      if (from) {
        keep.current = { room: from, until: tNow + KEEP_MS, fixtures: litNow(from) };
      }
      lastRoom.current = room;
    }
    lastPos.current = { x: p.x, z: p.z };
    // A door being used: the room being left stays lit (cut at its side of the doorway) until the door is shut.
    const lk = state.lightKeep && state.lightKeep.until > tNow ? state.lightKeep : null;
    if (lk && lk.room !== room) {
      const lc = lk.cut ? behind(lk.cut) : undefined;
      if (keep.current?.room !== lk.room) keep.current = { room: lk.room, until: lk.until, cut: lc, fixtures: litNow(lk.room) };
      else { keep.current.until = Math.max(keep.current.until, lk.until); keep.current.cut = lc; }
    }
    // Then it fades out over FADE_MS (never just switched off).
    let k = keep.current;
    if (k && (k.room === room || tNow > k.until + FADE_MS)) { keep.current = null; k = null; }
    const fade = k ? (tNow <= k.until ? 1 : 1 - (tNow - k.until) / FADE_MS) : 1;
    const kept = (f: Fixture) => !!k && f.room === k.room;
    const offered = [...all0];
    if (k) for (const f of k.fixtures) if (!offered.some((o) => o.id === f.id)) offered.push(f);
    // Opening a door: the room beyond is lit from the start of the move, cut at the doorway (its light stays on
    // that side, coming through the opening only); the room you're in is cut at that doorway too while the door's
    // in use (without shadows its light would otherwise spill through the opening — and the walls — into the room
    // beyond).
    const fx: Fixture[] = offered.map((f) => {
      if (pk && f.room === pk.room) return { ...f, must: true, plainOK: true, cut: behind({ x: pk.x, z: pk.z, nx: pk.nx, nz: pk.nz }) };
      if (kept(f)) {
        // (Only a room whose lamps are no longer on fades; one still lit keeps its full light — it used to dim and pop back.)
        const still = all0.some((o) => o.id === f.id), c = k!.cut, g = { ...f, must: true, plainOK: true, power: still ? f.power : f.power * Math.max(0, fade) };
        return c ? { ...g, cut: c } : g;
      }
      if (lk?.cut && f.room === lk.room && f.room === room) return { ...f, cut: behind(lk.cut) };
      return f;
    });
    // (A lamp lit last frame and gone from the list keeps its light while it fades out.)
    const ids = new Set(fx.map((f) => f.id));
    for (const [id, e] of level.current) if (!ids.has(id) && e.v > 0.002) fx.push({ ...e.f, must: true, plainOK: true, fading: true } as Fixture);
    const local = (f: Fixture) => !f.room || f.room === room;
    const plainOK = (f: Fixture) => local(f) || !!f.plainOK;
    const must = (f: Fixture) => !!f.must || (!!f.room && f.room === room);
    // A fixture that already has a shadowed light keeps it unless another is clearly nearer (1.5 m), and keeps it
    // outright while a door is moving — handing the shadow back and forth as you walked through a doorway made the
    // room you left flicker between shadowed and plain light.
    const busy = !!pk || !!lk || !!k;
    const shadowedNow = new Set(held.current.slice(0, S).filter((x): x is string => !!x));
    const score = (f: Fixture) => Math.hypot(f.x - p.x, (f.y - p.y - 1) * 1.6, f.z - p.z) - f.distance * 0.25 - (must(f) ? 100 : 0) - (f.pri ?? 0) - (shadowedNow.has(f.id) ? (busy ? 50 : 1.5) : 0);
    const sorted = [...fx].sort((a, b) => score(a) - score(b));
    // Shadowed lights go to the nearest wanted fixtures first (so the lamps over you cast shadows: furniture, you,
    // everyone in the room); plain ones take the rest that may do without (your room's, or cut at a doorway).
    const want = new Map<string, { f: Fixture; kind: "s" | "p" }>();
    let s = S, q = P;
    for (const f of sorted) {
      if (s + q === 0) break;
      if (s > 0) { s--; want.set(f.id, { f, kind: "s" }); }
      else if (q > 0 && plainOK(f)) { q--; want.set(f.id, { f, kind: "p" }); }
    }
    // Lights keep what they have (if it's still wanted of their kind); the rest take what's left.
    const slots = held.current, fresh = new Set<number>(), taken = new Set<string>();
    for (let i = 0; i < n; i++) {
      const id = slots[i], w = id ? want.get(id) : undefined;
      if (w && w.kind === (i < S ? "s" : "p")) taken.add(id!); else slots[i] = null;
    }
    for (const [id, w] of want) {
      if (taken.has(id)) continue;
      for (let i = w.kind === "s" ? 0 : S, e = w.kind === "s" ? S : n; i < e; i++) if (!slots[i]) { slots[i] = id; fresh.add(i); break; }
    }
    const dtS = Math.min(0.1, (tNow - lastT.current) / 1000); lastT.current = tNow;
    const lit = new Set<string>();
    const levelOf = (f: Fixture) => {
      const e = level.current.get(f.id), out = (f as Fixture & { fading?: boolean }).fading;
      const v0 = e ? e.v : 0, v = out ? Math.max(0, v0 - dtS / FADE_OUT) : Math.min(1, v0 + dtS / FADE_IN);
      level.current.set(f.id, { v, f: out && e ? e.f : f }); lit.add(f.id);
      return v * v * (3 - 2 * v);
    };
    const plainBefore = new Set(prevPlain.current), nextShade = new Map<string, number>();
    const list: { light: THREE.PointLight; fresh: boolean }[] = [];
    let cut = 0;
    // Shadows: a lamp in another room (or the one beyond a door, or a room you've left) is stopped completely by
    // walls, so a dark room stays evenly dark however close you get to its door. Your own room's lamps' shadows are
    // soft and always equally dark: each takes away SHADOW_SHARE of the room's whole lamp light, however many are on.
    let localPower = 0;
    for (const { f } of want.values()) if (local(f) && !kept(f)) localPower += f.power;
    for (let i = 0; i < n; i++) {
      const L = refs.current[i]; if (!L) continue;
      const f = slots[i] ? want.get(slots[i]!)?.f : undefined;
      // (A shadow-casting light whose shadow map has never been drawn breaks every lit material — nothing lit gets
      // drawn at all — so each light's map is drawn once even while it's off, parked far below the city.)
      if (L.castShadow && !L.shadow.map) L.shadow.needsUpdate = true;
      if (!f) { L.intensity = 0; L.position.set(0, -1000, 0); L.userData["room"] = null; L.userData["cut"] = null; continue; }
      // (three's point shadow sets its camera's far to the light's distance itself on every render, so the far
      // plane isn't a sign of change — the fixture a light holds is.)
      const farChanged = L.userData["fx"] !== f.id;
      const moved = L.position.distanceToSquared(new THREE.Vector3(f.x, f.y, f.z)) > 1e-6;
      L.userData["room"] = f.room ?? null; L.userData["cut"] = f.cut ?? null; L.userData["fx"] = f.id; L.position.set(f.x, f.y, f.z); L.intensity = f.power * levelOf(f); L.distance = f.distance; L.decay = f.decay ?? 1.4;
      // A plain light outside your room keeps to the far side of its doorway.
      if (i >= S && f.cut && cut < LIGHT_CUTS) setLightCut(cut++, L.position, f.cut);
      // (Its shadow reaches as far as its light. three draws a point light's shadow with far = light.distance, and
      // the lit materials read the shadow with whatever far the camera has; so it must be exactly that — a different
      // far on frames whose map isn't redrawn made walls, corners and the door's edges flicker dark/light.)
      const cam = L.shadow.camera as THREE.PerspectiveCamera;
      if (L.castShadow && cam.far !== f.distance) { cam.far = f.distance; cam.updateProjectionMatrix(); }
      L.color.set(f.color ?? "#fff1dc");
      if (L.castShadow) {
        const target = local(f) && !kept(f) && f.power > 0 ? Math.min(1, SHADOW_SHARE * Math.max(localPower, f.power) / f.power) : 1;
        // (Never a jump: while a door moves the darkness holds; otherwise it eases to its target over about a second.
        // A lamp of your room that had a plain light until now fades its shadows in from none.)
        let v = shade.current.get(f.id);
        if (v === undefined) v = plainBefore.has(f.id) && local(f) ? 0 : target;
        else if (!busy) v += (target - v) * (1 - Math.exp(-dtS * (target > v && !local(f) ? 12 : 3)));
        nextShade.set(f.id, v); L.shadow.intensity = v;
      }
      if (L.castShadow) {
        const fr = fresh.has(i) || moved || farChanged; list.push({ light: L, fresh: fr }); watchShadow(L, fr);
        if (fr && import.meta.env["VITE_TRAFFIC_AUDIT"] === "1") { const w = ((window as unknown as { __poolWhy?: Record<string, number> }).__poolWhy ??= {}); const k = `${fresh.has(i) ? "fresh" : ""}${moved ? "moved" : ""}${farChanged ? "far" : ""}:${f.id}`; w[k] = (w[k] ?? 0) + 1; }
      }
    }
    for (; cut < LIGHT_CUTS; cut++) setLightCut(cut, null);
    // (Lamps that lost their light without fading — no room in the pool — start from dark next time.)
    for (const id of [...level.current.keys()]) if (!lit.has(id)) level.current.delete(id);
    shade.current = nextShade; prevPlain.current = slots.slice(S).filter((x): x is string => !!x);
    updateRoomShadows(list, new THREE.Vector3(p.x, p.y + 1, p.z), frame.current++, performance.now(), busy);
  }, 0.4);
  return <>{Array.from({ length: n }, (_, i) => <pointLight key={i} ref={(l) => { refs.current[i] = l; }} intensity={0} distance={8} decay={1.4} position={[0, -1000, 0]} {...(i < S ? roomShadow(9) : { userData: { always: true } })} />)}</>;
}
