import { ModelPart } from "./Model";
import { useFrame } from "@react-three/fiber";
import { inVehicle, routeTarget } from "./route";
import { useMemo, useRef } from "react";
import { FINE, LAW_ENABLED, limitAt, newWatch, watchRider } from "./law";
import { addFine } from "./life";
import { shopPlaces } from "./shops";
import { toLocal, toWorld, worldYaw } from "./restaurantRoom";
import { DESK_DELAY, deskGreeting } from "./deskGreet";
import { Html } from "@react-three/drei";
import { SHOPS } from "./shops";
import type { VenueLayout } from "./venueRoom";
import { venueService } from "./venueRoom";
import { Storefronts } from "./Storefronts";
import * as THREE from "three";
import { SIDEWALK_H, floorHeight, timeInfo, generateCity } from "./config";
import { aimBox } from "./aim";
import { InteractionPrompt } from "./InteractionPrompt";
import { heightScale } from "./bodyHeight";
import { STOP_REACH, jobInteract, nearBuskSpot, startBusking, stopBusking } from "./jobs";
import { skillLevel } from "./life";
import { stepLife } from "./lifeRuntime";
import { ATMS, ATM_REACH, ATM_SIZE, BUSK_SPOT, doorOf } from "./places";
import { aptKey } from "./apartments";
import { toast, type GameState } from "./state";

const near = (state: GameState, x: number, z: number, r: number) => Math.hypot(state.pos.x - x, state.pos.z - z) < r;

/** Where the player's rented home's front door is (null without one). */
export function homeDoor(state: GameState) {
  const home = state.life.home;
  if (!home) return null;
  const b = generateCity(state.worldSeed, 0, 0, 4).buildings.find((c) => aptKey(c) === home.building);
  return b ? doorOf(b) : null;
}

const clockNow = () => performance.now() / 1000;
/** A desk's worker says hello (deskGreet.ts) from where they stand (room frame `st`), the panel coming up after. */
export function greetDesk(state: GameState, key: string, venue: NonNullable<GameState["shop"]>, frame: Parameters<typeof toWorld>[0], st: { x: number; z: number; sit: boolean }, y0: number) {
  const [x, z] = toWorld(frame, st.x, st.z);
  const name = SHOPS[venue]?.name ?? "";
  const lines = deskGreeting(venue, timeInfo(state.elapsed).hours).map((l) => l.replace("{0}", name));
  state.deskGreet = { key, venue, lines, at: clockNow(), x, y: y0 + SIDEWALK_H + (st.sit ? 1.95 : 2.28), z, opened: false };
}
/** The panel once the greeting has been heard; the bubble goes when you step away or leave. */
function stepDeskGreet(state: GameState, now: number) {
  const g = state.deskGreet;
  if (!g || g.key.startsWith("kart:")) return;
  const inter = state.interior;
  if (!inter || inter.key !== g.key || inter.phase !== "inside" || Math.hypot(state.pos.x - g.x, state.pos.z - g.z) > 3.2) { state.deskGreet = null; return; }
  if (!g.opened && now - g.at >= DESK_DELAY) { g.opened = true; if (!state.shop && !state.script) { state.shop = g.venue; state.keys.clear(); } }
}

/**
 * Life in the world: ATMs, the busking spot, the GPS beacon, the parcel in hand, the home's door; and every frame
 * the daily roll-over, distances for goals and skills, busking tips, and E at any of these places.
 */
export function LifeWorld({ state }: { state: GameState }) {
  const last = useRef<{ x: number; z: number } | null>(null);
  const sat = useRef(false);
  const door = useRef<ReturnType<typeof homeDoor>>(null);
  const doorKey = useRef("");
  const sky = useRef<string | null>(null);
  const law = useRef(newWatch());
  const shops = useMemo(() => shopPlaces(state.worldSeed), [state.worldSeed]);
  const served = useRef(false);
  const t = useMemo(() => ({ v: new THREE.Vector3(), f: new THREE.Vector3(), r: new THREE.Vector3() }), []);

  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.1), p = state.pos;
    // The home's door is looked up only when the home changes.
    const key = state.life.home ? state.life.home.building : "";
    if (key !== doorKey.current) { doorKey.current = key; door.current = homeDoor(state); }

    // ---- distances walked and ridden (for goals and skills) ----
    const prev = last.current;
    let walked = 0, ridden = 0;
    if (prev && !state.home) {
      const d = Math.hypot(p.x - prev.x, p.z - prev.z);
      if (d < 5 && state.inAuto === null) { if (state.scooter.riding) ridden = d; else if (!state.script && !state.accident) walked = d; }
    }
    last.current = { x: p.x, z: p.z };
    // Inside a venue, stepping up to its counter (or the police desk) brings up what it offers; it comes up again
    // only after stepping away.
    const inter = state.interior, room = inter?.phase === "inside" ? state.rooms.get(inter.key) : undefined;
    // (The grocery's register is handled by Grocery: E pays for a full basket.)
    if (room?.venue && room.venue !== "grocery" && room.venue !== "clothing" && !(room as { upper?: number }).upper && !state.script) {
      const s = venueService(room), [lx, lz] = toLocal(room.frame, p.x, p.z), d = Math.hypot(lx - s.x, lz - s.z);
      if (d < 0.7 && !served.current && !state.shop) {
        // The worker greets you first (a speech bubble, like the restaurants' cashiers); the panel follows.
        served.current = true; state.keys.clear();
        const st = (room as unknown as VenueLayout).staff;
        greetDesk(state, inter!.key, room.venue as NonNullable<GameState["shop"]>, room.frame, st, 0);
        // Square up to the counter.
        state.rotY = worldYaw(room.frame, s.yaw);
      }
      if (d > 1.3) served.current = false;
    } else if (!state.script) served.current = false;
    stepDeskGreet(state, clockNow());
    // A marked place (not a job's stop, which the job clears) is done with once you're there.
    const w = state.waypoint;
    // (Its spot: on the sidewalk on foot, at the kerb on a vehicle.)
    const wt = w ? routeTarget(w.x, w.z, inVehicle(state), state.worldSeed) : null;
    if (w && wt && !state.job && w.label !== "Busking spot" && (Math.hypot(w.x - p.x, w.z - p.z) < 3 || Math.hypot(wt[0] - p.x, wt[1] - p.z) < 3.5)) { state.waypoint = null; toast(state, `You've arrived: ${w.label}`, "info"); }

    // ---- traffic law: speeding and red lights on the bike ----
    if (LAW_ENABLED && state.scooter.riding && prev && dt > 0 && !state.accident) {
      const ticket = watchRider(law.current, state.simulationTime, dt, p.x, p.z, (p.x - prev.x) / dt, (p.z - prev.z) / dt, state.elapsed);
      if (ticket) {
        const day = timeInfo(state.elapsed).day, amount = FINE[ticket.kind];
        const reason = ticket.kind === "speeding" ? `Speeding (${Math.round(ticket.mph)} in a ${limitAt(state.pos.x, state.pos.z)})` : "Ran a red light";
        addFine(state.life, day, reason, amount);
        toast(state, `Ticket: $${amount}`, "ticket", `${reason}. Pay at the police station or in the Bank app within 3 days.`);
      }
    } else law.current.over = 0;
    // A word when the weather turns (not for the weather already there when the game starts).
    const kind = state.weather.kind;
    if (sky.current !== null && kind !== sky.current) {
      const say = { rain: ["It's starting to rain", "Find some shelter, or enjoy it."], fog: ["Fog is rolling in", "It's hard to see far."], cloudy: ["Clouds are coming over", ""], clear: ["The sky is clearing", ""] }[kind];
      toast(state, say[0]!, "info", say[1] || undefined);
    }
    sky.current = kind;
    stepLife(state, dt, { walked, ridden, ran: state.keys.has("ShiftLeft") || state.keys.has("ShiftRight") || (state.stick ? Math.hypot(state.stick.x, state.stick.y) > 0.92 : false) });

    // ---- sitting in the park counts for today's goal ----
    const seated = state.bench?.phase === "seated";
    sat.current = seated;

    // ---- busking: the pose, and tips from people passing ----
    const b = state.busking;
    if (b) {
      if (state.keys.size > 0 || (state.stick && Math.hypot(state.stick.x, state.stick.y) > 0.2) || state.accident || !nearBuskSpot(state)) { stopBusking(state); }
      else {
        const now = state.simulationTime, yaw = state.rotY;
        t.f.set(Math.sin(yaw), 0, Math.cos(yaw)); t.r.set(Math.cos(yaw), 0, -Math.sin(yaw));
        // The guitar's hold (GUITAR: in the body's frame, x to its left): the right forearm comes over the top of
        // the lower bout and the hand strums over the sound hole; the left hand comes up from under the neck and
        // wraps round it. (Worked out against the guitar's shape so neither arm goes through it.)
        const hs = heightScale(state.life.height), strum = Math.sin(now * 11) * 0.02;
        const at = (x: number, y: number, z: number) => new THREE.Vector3(p.x, p.y + (state.bodyLift ?? 0) + y * hs, p.z).addScaledVector(t.r, x * hs).addScaledVector(t.f, z * hs);
        const [gx, gy, gz] = GUITAR.at, nx = Math.sin(GUITAR.tilt), ny = Math.cos(GUITAR.tilt), fr = GUITAR.fret * GUITAR.scale, u = GUITAR.under;
        state.foodScript = {
          x: p.x, z: p.z, yaw, walk: 0, sit: 0, shuffle: 0, lean: 0.04,
          right: { at: at(-0.06, 0.97 + strum, 0.29), blend: 1, pole: "strum" },
          left: { at: at(gx + nx * fr + ny * u, gy + ny * fr - nx * u, gz + 0.06 * GUITAR.scale - 0.01), blend: 1, pole: "fret" },
        };
        if (now >= b.nextTip) {
          b.nextTip = now + 4 + Math.random() * 7;
          const audience = state.npcs.filter((n) => !n.down && Math.hypot(n.x - p.x, n.z - p.z) < 14).length + state.others.filter((o) => Math.hypot(o.x - p.x, o.z - p.z) < 14).length;
          if (audience > 0 && Math.random() < Math.min(0.85, 0.3 + audience * 0.12)) {
            const tip = Math.round((0.5 + Math.random() * 2.5) * 100) / 100;
            b.tips += tip; state.cash = Math.round((state.cash + tip) * 100) / 100;
          }
        }
      }
    }

    // ---- E at one of life's places (before benches and the bike take it) ----
    if (!state.interactQueued || state.accident || state.health <= 0 || state.scooter.riding && !state.job) return;
    if (state.job && jobInteract(state)) { state.interactQueued = false; return; }
    if (state.busking) { state.interactQueued = false; stopBusking(state); return; }
    if (!state.scooter.riding) {
      const atm = ATMS.find((a) => near(state, a.x, a.z, ATM_REACH));
      if (atm) {
        state.interactQueued = false;
        state.phone = { open: true, app: "bank", atm: true };
        return;
      }
      if (nearBuskSpot(state) && !state.job && !state.bench) { state.interactQueued = false; startBusking(state); return; }
    }
  }, -0.6);

  return <>
    <DeskBubble state={state} />
    <Atms />
    <Storefronts shops={shops} />
    <BuskSpot />
    <HomeMarker state={state} door={door} />
    <Beacon state={state} />
    <Parcel state={state} />
    <Guitar state={state} />
    <InteractionPrompt state={state} sample={() => {
      const p = state.pos, hide = state.accident || state.health <= 0 || state.home || state.bench || state.script && !state.busking;
      const job = state.job;
      if (!hide && job) { const s = job.stage === "pickup" ? job.from : job.to; if (Math.hypot(s[0] - p.x, s[1] - p.z) < STOP_REACH) return { visible: true, x: s[0], y: 1.0, z: s[1], time: state.simulationTime, box: aimBox(s[0], floorHeight(s[0], s[1]), s[1], 1.0, 2.1, 1.0), label: job.stage === "pickup" ? "E  PICK UP" : "E  DROP OFF" }; }
      if (hide || state.scooter.riding) return { visible: false, x: 0, y: 0, z: 0, time: 0 };
      const atm = ATMS.find((a) => near(state, a.x, a.z, ATM_REACH));
      if (atm) return { visible: true, x: atm.x, y: 1.2, z: atm.z, time: state.simulationTime, box: aimBox(atm.x, floorHeight(atm.x, atm.z), atm.z, ATM_SIZE.w, ATM_SIZE.h, ATM_SIZE.d, atm.yaw), label: "E  ATM" };
      if (nearBuskSpot(state) && !state.job) return { visible: true, x: BUSK_SPOT.x, y: 0.4, z: BUSK_SPOT.z, time: state.simulationTime, box: aimBox(BUSK_SPOT.x, floorHeight(BUSK_SPOT.x, BUSK_SPOT.z), BUSK_SPOT.z, 1.4, 0.9, 1.4), label: state.busking ? "E  STOP" : "E  PLAY" };
      return { visible: false, x: 0, y: 0, z: 0, time: 0 };
    }} />
  </>;
}

/** Cash machines: a steel box with a lit screen, keypad and the bank's blue band. */
function Atms() {
  const m = useMemo(() => ({
    body: new THREE.MeshStandardMaterial({ color: "#c9ced3", metalness: 0.6, roughness: 0.35 }),
    band: new THREE.MeshStandardMaterial({ color: "#1f5fbf", roughness: 0.5, emissive: new THREE.Color("#1f5fbf"), emissiveIntensity: 0.35 }),
    screen: new THREE.MeshStandardMaterial({ color: "#0a2a4a", emissive: new THREE.Color("#4fb3ff"), emissiveIntensity: 0.9, roughness: 0.2 }),
    keys: new THREE.MeshStandardMaterial({ color: "#2b2f33", roughness: 0.6 }),
  }), []);
  return <>{ATMS.map((a, i) => (
    <group key={i} position={[a.x, floorHeight(a.x, a.z), a.z]} rotation-y={a.yaw}>
      <ModelPart file="streetprops" node="atm" mats={m} />
    </group>
  ))}</>;
}

/** The busking spot: a painted ring and a little chalkboard sign. */
function BuskSpot() {
  const m = useMemo(() => ({
    paint: new THREE.MeshStandardMaterial({ color: "#ffd166", roughness: 0.8, transparent: true, opacity: 0.85 }),
    board: new THREE.MeshStandardMaterial({ map: chalkboard(), roughness: 0.9 }),
    wood: new THREE.MeshStandardMaterial({ color: "#6b4a2f", roughness: 0.8 }),
  }), []);
  return <group position={[BUSK_SPOT.x, SIDEWALK_H + 0.012, BUSK_SPOT.z]}>
    <mesh material={m.paint} rotation-x={-Math.PI / 2}><ringGeometry args={[BUSK_SPOT.r - 0.08, BUSK_SPOT.r, 48]} /></mesh>
    <group position={[BUSK_SPOT.r + 0.5, 0, 0]} rotation-y={-Math.PI / 2}>
      <ModelPart file="lifekit" node="buskSign" mats={{ board: m.board, wood: m.wood }} />
    </group>
  </group>;
}
function chalkboard() {
  const c = document.createElement("canvas"); c.width = 256; c.height = 320;
  const g = c.getContext("2d")!;
  g.fillStyle = "#26302b"; g.fillRect(0, 0, 256, 320);
  g.strokeStyle = "#8b6a45"; g.lineWidth = 16; g.strokeRect(0, 0, 256, 320);
  g.fillStyle = "#f4f1e8"; g.textAlign = "center"; g.font = "700 40px Manrope, sans-serif";
  g.fillText("LIVE", 128, 100); g.fillText("MUSIC", 128, 150);
  g.font = "400 26px Manrope, sans-serif"; g.fillText("tips welcome ♪", 128, 230);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** A soft glowing frame over the home's door, and a little "HOME" plate. */
function HomeMarker({ state, door }: { state: GameState; door: React.RefObject<ReturnType<typeof homeDoor>> }) {
  const g = useRef<THREE.Group>(null);
  const m = useMemo(() => new THREE.MeshBasicMaterial({ color: "#8fd3ff", transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }), []);
  useFrame(() => {
    const d = door.current, el = g.current;
    if (!el) return;
    el.visible = !!d && !state.home;
    if (!d) return;
    el.position.set(d.x, floorHeight(d.x, d.z), d.z); el.rotation.y = d.yaw;
    m.opacity = 0.35 + Math.sin(state.simulationTime * 2) * 0.15;
  });
  return <group ref={g} visible={false}>
    <mesh material={m} position-y={0.02} rotation-x={-Math.PI / 2}><ringGeometry args={[0.7, 0.85, 40]} /></mesh>
  </group>;
}

/** The GPS beacon: a tall soft column of light and a pulsing ring where the player is headed. */
function Beacon({ state }: { state: GameState }) {
  const g = useRef<THREE.Group>(null), ring = useRef<THREE.Mesh>(null);
  const m = useMemo(() => ({
    beam: new THREE.MeshBasicMaterial({ color: "#5ec8ff", transparent: true, opacity: 0.28, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }),
    ring: new THREE.MeshBasicMaterial({ color: "#5ec8ff", transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending }),
  }), []);
  useFrame(() => {
    const w = state.waypoint, el = g.current;
    if (!el) return;
    el.visible = !!w && !state.home;
    if (!w) return;
    // Marked places stand on the sidewalk (on foot) or by the kerb (on a vehicle); a job's stop where it is.
    const [tx, tz] = state.job || w.label === "Busking spot" ? [w.x, w.z] : routeTarget(w.x, w.z, inVehicle(state), state.worldSeed);
    el.position.set(tx, floorHeight(tx, tz) + 0.03, tz);
    const k = (state.simulationTime * 0.7) % 1;
    ring.current?.scale.setScalar(0.6 + k * 1.2);
    m.ring.opacity = 0.8 * (1 - k);
    // Fainter when right there (it would only get in the way).
    const d = Math.hypot(w.x - state.pos.x, w.z - state.pos.z);
    m.beam.opacity = Math.min(0.28, d / 40);
  });
  return <group ref={g} visible={false}>
    <mesh material={m.beam} position-y={20}><cylinderGeometry args={[0.6, 0.6, 40, 16, 1, true]} /></mesh>
    <mesh ref={ring} material={m.ring} rotation-x={-Math.PI / 2}><ringGeometry args={[0.85, 1.0, 40]} /></mesh>
  </group>;
}

/** The parcel (or take-out bag) in the right hand while delivering. */
function Parcel({ state }: { state: GameState }) {
  const box = useRef<THREE.Group>(null);
  const m = useMemo(() => ({ parcel: new THREE.MeshStandardMaterial({ color: "#b98a53", roughness: 0.9 }), bag: new THREE.MeshStandardMaterial({ color: "#c8a165", roughness: 0.9 }) }), []);
  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    const el = box.current, job = state.job;
    if (!el) return;
    el.visible = !!job && job.stage === "deliver" && !state.home && !state.accident;
    if (!el.visible || !job) return;
    const fore = state.avatar.body[11];
    if (!fore) { el.visible = false; return; }
    fore.updateWorldMatrix(true, false); fore.localToWorld(v.set(0, -0.3, 0));
    const bag = job.id === "delivery";
    el.children[0]!.visible = !bag; el.children[1]!.visible = bag;
    el.position.set(v.x, v.y - 0.12, v.z); el.rotation.set(0, state.rotY, 0);
  });
  return <group ref={box} visible={false}>
    <group><ModelPart file="lifekit" node="parcel" mats={{ cardboard: m.parcel }} /></group>
    <group visible={false}><ModelPart file="lifekit" node="parcel" mats={{ cardboard: m.bag }} /></group>
  </group>;
}

/** How the guitar is held (body frame, x to the left, z forward): its middle, its tilt (the neck up to the left,
 * from upright), its size, and where the left hand frets along the neck (model units) and how far under it. */
const GUITAR = { at: [-0.02, 1.0, 0.15] as const, tilt: 1.1, scale: 0.7, fret: 0.5, under: 0.05 };
/** A guitar held across the body while busking. */
function Guitar({ state }: { state: GameState }) {
  const g = useRef<THREE.Group>(null);
  const m = useMemo(() => ({ body: new THREE.MeshStandardMaterial({ color: "#b5651d", roughness: 0.5 }), neck: new THREE.MeshStandardMaterial({ color: "#3b2a1a", roughness: 0.6 }), hole: new THREE.MeshStandardMaterial({ color: "#1a120b" }) }), []);
  useFrame(() => {
    const el = g.current;
    if (!el) return;
    el.visible = !!state.busking;
    if (!state.busking) return;
    const p = state.pos, yaw = state.rotY, hs = heightScale(state.life.height), [gx, gy, gz] = GUITAR.at;
    el.position.set(p.x + (Math.cos(yaw) * gx + Math.sin(yaw) * gz) * hs, p.y + (state.bodyLift ?? 0) + gy * hs, p.z + (-Math.sin(yaw) * gx + Math.cos(yaw) * gz) * hs);
    el.rotation.set(0, yaw, 0); el.scale.setScalar(GUITAR.scale * hs);
  });
  return <group ref={g} visible={false}>
    <group rotation-z={-GUITAR.tilt}>
      <ModelPart file="lifekit" node="guitar" mats={{ body: m.body, neck: m.neck, hole: m.hole }} />
    </group>
  </group>;
}

void timeInfo;

/** The desk worker's speech bubble (the restaurants' .speech-bubble), each sentence its own span so it's translated. */
function DeskBubble({ state }: { state: GameState }) {
  const g = useRef<THREE.Group>(null), el = useRef<HTMLDivElement>(null), shown = useRef<string>("");
  useFrame(() => {
    const d = state.deskGreet, box = el.current;
    if (!box || !g.current) return;
    const key = d ? d.lines.join("|") : "";
    if (d) g.current.position.set(d.x, d.y, d.z);
    if (key !== shown.current) {
      shown.current = key;
      if (d) { box.replaceChildren(...d.lines.flatMap((l, i) => { const sp = document.createElement("span"); sp.textContent = l; return i ? [document.createTextNode(" "), sp] : [sp]; })); }
      box.classList.toggle("shown", !!d);
    }
  });
  return <group ref={g}>
    <Html center zIndexRange={[8, 0]} pointerEvents="none">
      <div ref={el} className="speech-bubble" role="status" aria-live="polite" />
    </Html>
  </group>;
}
