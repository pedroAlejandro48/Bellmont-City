import { useEffect, useMemo, useRef, useState } from "react";
import { Banknote, Bike, Building2, Car, ChevronDown, ChevronUp, Cross, Dumbbell, Flag, House, LocateFixed, MapPin, Minus, Music, Navigation, Plus, Scissors, Shield, Shirt, ShoppingCart, SquareParking, Trees, Utensils, Waves, X, type LucideIcon } from "lucide-react";
import { ACCESS, CIRCUIT, PAVED, TRACK as CTRACK, SITES, fromSite } from "@/game/circuit";
import { dirtPath, DIRT_HALF } from "@/game/dirtRoad";
import { BLOCK, BRIDGE_X, PITCH, HALF, LOT, PARKING_LOTS, MAIN_ROAD_CENTER, MAIN_ROAD_WIDTH, RIVER_W, WORLD_HALF, clockHour, streetCenter, timeInfo, wildernessCenter } from "@/game/config";
import { addressOf, homePlace, mapWorld, streetName, type Place, type PlaceIcon } from "@/game/mapPlaces";
import { inVehicle, routeTo } from "@/game/route";
import { KART_CLUB, TRACK, TRACK_W } from "@/game/karting";
import { SNOW_LINE, SNOW_START, landHeight, riverX, setTerrainSeed } from "@/game/terrain";
import type { GameState } from "@/game/state";

const ICONS: Record<PlaceIcon, LucideIcon> = { food: Utensils, cart: ShoppingCart, shirt: Shirt, bike: Bike, gym: Dumbbell, hospital: Cross, police: Shield, salon: Scissors, car: Car, building: Building2, parking: SquareParking, atm: Banknote, music: Music, park: Trees, bridge: Waves, home: House, pin: MapPin, kart: Flag };
const ICON_KEYS = Object.keys(ICONS) as PlaceIcon[];
const distText = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);
/** Most zoomed in: pixels (CSS) per metre. */
const MAX_S = 8;
const HOLD_MS = 500;

type View = { cx: number; cz: number; s: number };

/**
 * The land's relief for the map: heights on an N × N grid over the map's reach (worked out a few rows a frame, kept
 * per world and reach), then coloured by height — green lowland, olive hills, brown-grey rock, snow high up — and
 * shaded as if lit from the top-left, so hills and mountains stand out.
 */
type Relief = { key: string; R: number; N: number; h: Float32Array; row: number; pic: HTMLCanvasElement | null };
/** The picture shown (ready) and the one being built for a bigger reach (kept per world: reopening is instant). */
let relief: Relief | null = null, reliefJob: Relief | null = null;
const lerp3 = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i]! - v) * t);
function reliefColor(y: number): number[] {
  const low = [47, 74, 51], hill = [76, 92, 52], rock = [112, 104, 88], snow = [236, 240, 246];
  if (y < 40) return lerp3(low, hill, Math.max(0, y) / 40);
  if (y < SNOW_START) return lerp3(hill, rock, (y - 40) / (SNOW_START - 40));
  return lerp3(rock, snow, Math.min(1, (y - SNOW_START) / (SNOW_LINE - SNOW_START)));
}
/** The reach the relief is built for: rounded up to 500 m, so it isn't rebuilt for every step. */
const reliefR = (R: number) => Math.ceil(R / 500) * 500;
function newRelief(seed: number, R: number, N: number): Relief { return { key: `${seed}:${R}`, R, N, h: new Float32Array((N + 1) ** 2), row: 0, pic: null }; }
function fillRows(r: Relief, ms: number) {
  const N = r.N, M = N + 1, cell = (2 * r.R) / N, t0 = performance.now();
  while (r.row <= N && performance.now() - t0 < ms) {
    const z = -r.R + r.row * cell;
    for (let i = 0; i <= N; i++) r.h[r.row * M + i] = landHeight(-r.R + i * cell, z);
    r.row++;
  }
  return r.row > N;
}
function paint(r: Relief) {
  const N = r.N, M = N + 1, cell = (2 * r.R) / N;
  const pic = document.createElement("canvas"); pic.width = N; pic.height = N;
  const g = pic.getContext("2d")!, img = g.createImageData(N, N);
  const L = [-0.62, 0.62, -0.48], ll = Math.hypot(...L);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const at = (a: number, b: number) => r.h[Math.min(N, Math.max(0, b)) * M + Math.min(N, Math.max(0, a))]!;
    const y = (at(i, j) + at(i + 1, j) + at(i, j + 1) + at(i + 1, j + 1)) / 4;
    // Slopes exaggerated a little so gentle hills still read at this scale.
    const dx = ((at(i + 1, j) + at(i + 1, j + 1)) - (at(i, j) + at(i, j + 1))) / (2 * cell) * 2.2;
    const dz = ((at(i, j + 1) + at(i + 1, j + 1)) - (at(i, j) + at(i + 1, j))) / (2 * cell) * 2.2;
    const nl = Math.hypot(dx, 1, dz), lit = Math.max(0, (-dx * L[0]! + L[1]! - dz * L[2]!) / (nl * ll));
    const k = 0.3 + 0.62 * lit / (L[1]! / ll), c = reliefColor(y), o = (j * N + i) * 4;
    img.data[o] = Math.min(255, c[0]! * k); img.data[o + 1] = Math.min(255, c[1]! * k); img.data[o + 2] = Math.min(255, c[2]! * k); img.data[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  r.pic = pic;
}
/**
 * Works on the relief for about `ms`; true once a picture covering reach `R` is shown. The shown picture stays
 * until the bigger one is done (so the map never goes plain), and with nothing shown yet a quick coarse one is made
 * at once. The map's view never goes past the shown picture (reliefReach).
 */
function stepRelief(seed: number, R: number, ms: number): boolean {
  const want = reliefR(R);
  if (relief && !relief.key.startsWith(`${seed}:`)) { relief = null; reliefJob = null; }
  if (!relief) { const quick = newRelief(seed, want, 128); fillRows(quick, 1e9); paint(quick); quick.key = `${seed}:q${want}`; relief = quick; }
  if (relief.R >= want && relief.N > 128) return true;
  // (About 15 m a pixel, between 320 and 560 across.)
  const N = Math.max(320, Math.min(560, Math.ceil((2 * want) / 15)));
  if (!reliefJob || reliefJob.R !== want || !reliefJob.key.startsWith(`${seed}:`)) reliefJob = newRelief(seed, want, N);
  if (!fillRows(reliefJob, ms)) return false;
  paint(reliefJob); relief = reliefJob; reliefJob = null;
  return true;
}
/** How far out the map can be looked at: the relief that's drawn. */
const reliefReach = () => relief?.R ?? 0;
type Pointer = { x: number; y: number };

/**
 * The phone's map: the whole city from above (blocks, buildings, parks in green, every place with its colour and
 * icon) and, out of town, the country roads and the river with its bridge — the map reaches further the further
 * from the city you are. One finger (or the mouse) drags it, two fingers (or the wheel) zoom; tapping a place shows
 * what it is, its address and "Navigate there"; pressing and holding anywhere drops a pin there with the same.
 * Under it: "Navigate home" (with a home) and "Find a place", a list that folds away (the map then fills the
 * phone) or opens to half of it; places with several of a kind drop their list, nearest first.
 */
export function MapApp({ state, onPick }: { state: GameState; onPick: () => void }) {
  const seed = state.worldSeed;
  setTerrainSeed(seed);
  const world = useMemo(() => mapWorld(seed), [seed]);
  const home = homePlace(seed, state.life.home);
  const places = useMemo(() => (home ? [home, ...world.places] : world.places), [world, home?.x, home?.z]); // eslint-disable-line react-hooks/exhaustive-deps
  const wrap = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), iconHost = useRef<HTMLDivElement>(null);
  const view = useRef<View>({ cx: state.pos.x, cz: state.pos.z, s: 0 });
  const icons = useRef(new Map<PlaceIcon, HTMLImageElement>());
  const [sel, setSel] = useState<Place | null>(null);
  const selRef = useRef<Place | null>(null); selRef.current = sel;
  const [listOpen, setListOpen] = useState(false);
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const draw = useRef<() => void>(() => {});

  // The icons, as pictures for the canvas (the same drawings as the list's).
  useEffect(() => {
    const host = iconHost.current; if (!host) return;
    host.querySelectorAll<SVGSVGElement>("svg[data-k]").forEach((svg) => {
      const k = svg.getAttribute("data-k") as PlaceIcon;
      const src = svg.outerHTML.replace(/currentColor/g, "#ffffff").replace("<svg", svg.outerHTML.includes("xmlns=") ? "<svg" : '<svg xmlns="http://www.w3.org/2000/svg"');
      const img = new Image(); img.onload = () => draw.current(); img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(src)}`;
      icons.current.set(k, img);
    });
  }, []);

  /** How far out the map reaches (half a side): the city, and as far out as you are (or what's picked). */
  const extent = () => {
    const p = state.pos, s = selRef.current;
    // (Always far enough out to see the river and its bridge, east of town.)
    // (And the Ridgeway circuit, west of town.)
    return Math.max(WORLD_HALF + 220, BRIDGE_X + RIVER_W / 2 + 400, Math.abs(CIRCUIT.cx) + CIRCUIT.hu + 300, Math.max(Math.abs(p.x), Math.abs(p.z)) + 450, s ? Math.max(Math.abs(s.x), Math.abs(s.z)) + 350 : 0);
  };
  /** The map's limits: the relief drawn (always at least as far as the land worked out so far). */
  const limit = () => { stepRelief(seed, extent(), 0); return reliefReach() || extent(); };
  const size = () => { const c = canvas.current; return c ? { W: c.clientWidth, H: c.clientHeight } : { W: 1, H: 1 }; };
  const clampView = () => {
    // (The whole view stays on the relief: zoomed out no further than it fits, never dragged past its edge.)
    const v = view.current, { W, H } = size(), R = limit();
    const sMin = Math.max(W, H) / (2 * R);
    v.s = Math.max(sMin, Math.min(MAX_S, v.s || Math.min(W, H) / 600));
    const hw = W / 2 / v.s, hh = H / 2 / v.s;
    v.cx = Math.max(-R + hw, Math.min(R - hw, v.cx)); v.cz = Math.max(-R + hh, Math.min(R - hh, v.cz));
  };
  const toWorld = (px: number, py: number) => { const v = view.current, { W, H } = size(); return { x: v.cx + (px - W / 2) / v.s, z: v.cz + (py - H / 2) / v.s }; };
  /** Places drawn at this zoom (ATMs and the busking spot only close up). */
  const shown = (p: Place, s: number) => (p.icon === "atm" || p.icon === "music" ? s > 0.9 : p.icon === "park" ? s > 0.35 : true);

  useEffect(() => {
    const c = canvas.current, box = wrap.current; if (!c || !box) return;
    let routeCache: { key: string; pts: [number, number][] } | null = null;
    draw.current = () => {
      const W = c.clientWidth, H = c.clientHeight;
      if (!W || !H) return;
      // Sharp at the phone's drawn size (it's scaled up in full screen).
      const dpr = Math.min(3, (window.devicePixelRatio || 1) * Math.max(1, c.getBoundingClientRect().width / W));
      if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
      clampView();
      const v = view.current, s = v.s, g = c.getContext("2d")!;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const X = (x: number) => W / 2 + (x - v.cx) * s, Y = (z: number) => H / 2 + (z - v.cz) * s;
      const x0 = v.cx - W / 2 / s, x1 = v.cx + W / 2 / s, z0 = v.cz - H / 2 / s, z1 = v.cz + H / 2 / s;
      // The land out of town, then the city's streets.
      g.fillStyle = "#2f4a33"; g.fillRect(0, 0, W, H);
      if (relief?.pic) { g.imageSmoothingEnabled = true; g.drawImage(relief.pic, X(-relief.R), Y(-relief.R), 2 * relief.R * s, 2 * relief.R * s); }
      const edge = WORLD_HALF + 6;
      // The river (out to the east), and the country roads.
      if (x1 > WORLD_HALF + 600) {
        g.fillStyle = "#2b6aa3"; g.beginPath();
        const zs: number[] = []; for (let z = Math.floor(z0 / 25) * 25 - 50; z <= z1 + 50; z += 25) zs.push(z);
        zs.forEach((z, i) => { const x = riverX(z) - RIVER_W / 2; if (i) g.lineTo(X(x), Y(z)); else g.moveTo(X(x), Y(z)); });
        [...zs].reverse().forEach((z) => g.lineTo(X(riverX(z) + RIVER_W / 2), Y(z)));
        g.closePath(); g.fill();
      }
      g.strokeStyle = "#5b616b"; g.lineCap = "butt"; g.lineJoin = "round";
      g.lineWidth = Math.max(3, MAIN_ROAD_WIDTH * s);
      for (const axis of ["x", "z"] as const) for (const sign of [-1, 1]) {
        const lo = axis === "x" ? x0 : z0, hi = axis === "x" ? x1 : z1, a = Math.max(WORLD_HALF, sign > 0 ? lo : -hi), b = sign > 0 ? hi : -lo;
        if (b < WORLD_HALF) continue;
        const step = Math.max(4, 6 / s);
        g.beginPath();
        for (let t = a, i = 0; t <= b + step; t += step, i++) { const tt = sign * t, cc = wildernessCenter(axis, tt, seed), [x, z] = axis === "x" ? [tt, cc] : [cc, tt]; if (i) g.lineTo(X(x), Y(z)); else g.moveTo(X(x), Y(z)); }
        g.stroke();
      }
      // The dirt road to Valleystop, thin and brown.
      {
        const P = dirtPath(seed);
        if (P.x1 > x0 && P.x0 < x1 && P.z1 > z0 && P.z0 < z1) {
          g.strokeStyle = "#8b6a42"; g.lineWidth = Math.max(1.5, DIRT_HALF * 2 * s); g.lineJoin = "round"; g.beginPath();
          for (let i = 0; i < P.x.length; i += 3) { if (i) g.lineTo(X(P.x[i]!), Y(P.z[i]!)); else g.moveTo(X(P.x[i]!), Y(P.z[i]!)); }
          g.lineTo(X(P.x[P.x.length - 1]!), Y(P.z[P.z.length - 1]!)); g.stroke();
        }
      }
      // The racing circuits (Ridgeway and the abandoned Valleystop): the dirt pad, the lot, the access road and the loop.
      for (const st of SITES) {
        if (st.cx + st.hu < x0 || st.cx - st.hu > x1 || st.cz + st.hv < z0 || st.cz - st.hv > z1) continue;
        const pt = (u: number, v: number) => fromSite(st, u, v);
        g.fillStyle = st.abandoned ? "#7d6648" : "#8a6a45"; g.fillRect(X(st.cx - st.hu), Y(st.cz - st.hv), st.hu * 2 * s, st.hv * 2 * s);
        const asphalt = st.abandoned ? "#5d5a55" : "#3a3e46";
        g.fillStyle = asphalt;
        for (const r of PAVED) { const [ax, az] = pt(r.u0, r.v0), [bx, bz] = pt(r.u1, r.v1); g.fillRect(X(Math.min(ax, bx)), Y(Math.min(az, bz)), Math.abs(bx - ax) * s, Math.abs(bz - az) * s); }
        if (!st.abandoned) g.fillRect(X(CIRCUIT.cx - ACCESS.half), Y(CIRCUIT.cz + CIRCUIT.hv), ACCESS.half * 2 * s, (wildernessCenter("x", CIRCUIT.cx, seed) - CIRCUIT.cz - CIRCUIT.hv) * s);
        g.strokeStyle = asphalt; g.lineWidth = Math.max(2, 15 * s); g.lineJoin = "round";
        g.beginPath(); CTRACK.forEach((p, i) => { if (i % 4) return; const [wx, wz] = pt(p.u, p.v), x = X(wx), y = Y(wz); if (i) g.lineTo(x, y); else g.moveTo(x, y); }); g.closePath(); g.stroke();
      }
      // The bridge over the river.
      g.strokeStyle = "#c9ced6"; g.lineWidth = Math.max(4, (MAIN_ROAD_WIDTH + 2) * s);
      g.beginPath(); g.moveTo(X(BRIDGE_X - RIVER_W / 2 - 70), Y(MAIN_ROAD_CENTER)); g.lineTo(X(BRIDGE_X + RIVER_W / 2 + 70), Y(MAIN_ROAD_CENTER)); g.stroke();
      g.fillStyle = "#3a3e46"; g.fillRect(X(-edge), Y(-edge), 2 * edge * s, 2 * edge * s);
      for (const b of world.city.blocks) {
        if (b.x + b.w / 2 < x0 || b.x - b.w / 2 > x1 || b.z + b.d / 2 < z0 || b.z - b.d / 2 > z1) continue;
        g.fillStyle = "#737a85"; g.fillRect(X(b.x - b.w / 2), Y(b.z - b.d / 2), b.w * s, b.d * s);
        g.fillStyle = b.park ? "#3f8f4a" : "#50555e"; g.fillRect(X(b.x - b.w / 2 + 3), Y(b.z - b.d / 2 + 3), (b.w - 6) * s, (b.d - 6) * s);
      }
      // The Go Karts Club: its grounds over the blocks and streets it took, and the track.
      {
        const c = KART_CLUB;
        g.fillStyle = "#737a85"; g.fillRect(X(c.cx - c.half), Y(c.cz - c.half), 2 * c.half * s, 2 * c.half * s);
        g.fillStyle = "#3f7d45"; g.fillRect(X(c.cx - c.fence), Y(c.cz - c.fence), 2 * c.fence * s, 2 * c.fence * s);
        g.strokeStyle = "#2b2e34"; g.lineWidth = Math.max(1.5, TRACK_W * s); g.lineJoin = "round"; g.beginPath();
        TRACK.forEach((p, i) => (i ? g.lineTo(X(p.u + c.cx), Y(p.v + c.cz)) : g.moveTo(X(p.u + c.cx), Y(p.v + c.cz))));
        g.closePath(); g.stroke();
      }
      if (s > 0.25) for (const b of world.city.buildings) {
        if (b.x + b.w / 2 < x0 || b.x - b.w / 2 > x1 || b.z + b.d / 2 < z0 || b.z - b.d / 2 > z1) continue;
        g.fillStyle = b.restaurant ? "#b3753a" : b.venue === "apartments" ? "#6a55a3" : b.venue ? "#8a6f73" : "#666c76";
        g.fillRect(X(b.x - b.w / 2), Y(b.z - b.d / 2), b.w * s, b.d * s);
      }
      // The parking lots.
      // The parking lots: the paved corner of their block and the driveway to the street, with the bays.
      for (const l of PARKING_LOTS) {
        if (l.x1 < x0 || l.x0 > x1 || l.z1 < z0 || l.z0 > z1) continue;
        g.fillStyle = "#2f5f9e";
        g.fillRect(X(l.x0), Y(l.z0), (l.x1 - l.x0) * s, (l.z1 - l.z0) * s);
        const d = l.drive; g.fillRect(X(d.x0), Y(d.z0), (d.x1 - d.x0) * s, (d.z1 - d.z0) * s);
        const r = l.ramp; g.fillRect(X(r.x0), Y(r.z0), (r.x1 - r.x0) * s, (r.z1 - r.z0) * s);
        if (s > 1.2) {
          g.strokeStyle = "rgba(255,255,255,0.55)"; g.lineWidth = 1;
          const bw = (l.x1 - l.x0) / LOT.spots;
          for (const [za, zb] of [[l.z0, l.z0 + LOT.row], [l.z1 - LOT.row, l.z1]] as [number, number][]) for (let k = 1; k < LOT.spots; k++) {
            const x = X(l.x0 + bw * k); g.beginPath(); g.moveTo(x, Y(za)); g.lineTo(x, Y(zb)); g.stroke();
          }
        }
      }
      // Street names, close up.
      if (s > 1.8) {
        g.font = "600 10px Manrope, Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "rgba(235,238,245,0.85)";
        for (let k = -HALF - 1; k <= HALF; k++) {
          const c0 = streetCenter(k);
          for (const axis of ["x", "z"] as const) {
            const name = streetName(axis, k), every = 2 * BLOCK + 24;
            const lo = axis === "x" ? x0 : z0, hi = axis === "x" ? x1 : z1, across = axis === "x" ? Y(c0) : X(c0);
            if (across < -20 || across > (axis === "x" ? H : W) + 20) continue;
            for (let t = Math.ceil(lo / every) * every + 26; t < hi; t += every) {
              if (Math.abs(t) > edge) continue;
              g.save(); if (axis === "x") g.translate(X(t), Y(c0)); else { g.translate(X(c0), Y(t)); g.rotate(-Math.PI / 2); }
              g.fillText(name, 0, 0); g.restore();
            }
          }
        }
      }
      // The route you're following.
      const w = state.waypoint;
      if (w) {
        const veh = inVehicle(state), key = `${w.x},${w.z},${veh},${Math.round(state.pos.x / 10)},${Math.round(state.pos.z / 10)}`;
        if (routeCache?.key !== key) routeCache = { key, pts: routeTo([state.pos.x, state.pos.z], [w.x, w.z], veh, seed) };
        g.strokeStyle = "#3d8bff"; g.lineWidth = 4; g.lineCap = "round";
        g.beginPath(); routeCache.pts.forEach(([x, z], i) => (i ? g.lineTo(X(x), Y(z)) : g.moveTo(X(x), Y(z)))); g.stroke();
      }
      // Every place: a coloured round icon (its name under it close up).
      const pin = (x: number, y: number, color: string, k: PlaceIcon, r: number, ring?: string) => {
        g.fillStyle = color; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
        g.lineWidth = 2; g.strokeStyle = ring ?? "rgba(0,0,0,0.45)"; g.stroke();
        const img = icons.current.get(k);
        if (img?.complete) { const q = r * 1.15; g.drawImage(img, x - q / 2, y - q / 2, q, q); }
      };
      g.font = "700 10px Manrope, Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "top";
      for (const p of places) {
        if (!shown(p, s)) continue;
        const x = X(p.x), y = Y(p.z);
        if (x < -30 || y < -30 || x > W + 30 || y > H + 30) continue;
        pin(x, y, p.color === "#ffffff" ? "#f2f3f7" : p.color, p.icon, 11, p.icon === "home" ? "#3d8bff" : undefined);
        if (p.icon === "home") { const img = icons.current.get("home"); g.fillStyle = "#1d2333"; g.beginPath(); g.arc(x, y, 9, 0, Math.PI * 2); g.fill(); if (img?.complete) g.drawImage(img, x - 6.5, y - 6.5, 13, 13); }
        if (s > 1.6 || p.icon === "bridge") { g.lineWidth = 3; g.strokeStyle = "rgba(0,0,0,0.7)"; g.strokeText(p.name, x, y + 13); g.fillStyle = "#ffffff"; g.fillText(p.name, x, y + 13); }
      }
      // The waypoint, and what's picked (a red pin).
      if (w) { g.fillStyle = "#ffffff"; g.beginPath(); g.arc(X(w.x), Y(w.z), 6, 0, Math.PI * 2); g.fill(); g.fillStyle = "#3d8bff"; g.beginPath(); g.arc(X(w.x), Y(w.z), 4, 0, Math.PI * 2); g.fill(); }
      const sp = selRef.current;
      if (sp) {
        const x = X(sp.x), y = Y(sp.z);
        g.fillStyle = "#e5383b"; g.strokeStyle = "#ffffff"; g.lineWidth = 2;
        g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x - 4, y - 8, x - 11, y - 13, x - 11, y - 21); g.arc(x, y - 21, 11, Math.PI, 0); g.bezierCurveTo(x + 11, y - 13, x + 4, y - 8, x, y); g.fill(); g.stroke();
        g.fillStyle = "#ffffff"; g.beginPath(); g.arc(x, y - 21, 4, 0, Math.PI * 2); g.fill();
      }
      // You: a white arrow pointing the way you face.
      const yaw = state.scooter.riding ? state.scooter.yaw : state.rotY;
      g.save(); g.translate(X(state.pos.x), Y(state.pos.z)); g.rotate(-yaw + Math.PI);
      g.fillStyle = "#ffffff"; g.strokeStyle = "rgba(0,0,0,0.55)"; g.lineWidth = 2;
      g.beginPath(); g.moveTo(0, -10); g.lineTo(7, 7); g.lineTo(0, 3); g.lineTo(-7, 7); g.closePath(); g.fill(); g.stroke(); g.restore();
    };
    const ro = new ResizeObserver(() => draw.current()); ro.observe(box);
    draw.current();
    const id = window.setInterval(() => draw.current(), 250);
    // The relief, a little each frame (a few ms), drawn once it's ready.
    let raf = 0;
    const build = () => { if (stepRelief(seed, extent(), 9)) draw.current(); else raf = requestAnimationFrame(build); };
    raf = requestAnimationFrame(build);
    const rebuild = window.setInterval(() => { if (!stepRelief(seed, extent(), 0)) { cancelAnimationFrame(raf); raf = requestAnimationFrame(build); } }, 2000);
    return () => { ro.disconnect(); window.clearInterval(id); window.clearInterval(rebuild); cancelAnimationFrame(raf); };
  }, [state, world, places, seed]);

  // Dragging, pinching, the wheel, taps and long presses.
  useEffect(() => {
    const c = canvas.current; if (!c) return;
    const pts = new Map<number, Pointer>();
    let pinch: { d: number; s: number; wx: number; wz: number } | null = null;
    let tap: { x: number; y: number; at: number; moved: boolean; timer: number } | null = null;
    // The phone is drawn scaled (--phone-scale): screen pixels are turned back into the canvas's own pixels.
    const local = (e: { clientX: number; clientY: number }): Pointer => { const r = c.getBoundingClientRect(), kx = c.clientWidth / (r.width || 1), ky = c.clientHeight / (r.height || 1); return { x: (e.clientX - r.left) * kx, y: (e.clientY - r.top) * ky }; };
    const startPinch = () => {
      const [a, b] = [...pts.values()] as [Pointer, Pointer];
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, w = toWorld(mid.x, mid.y);
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, s: view.current.s, wx: w.x, wz: w.z };
    };
    const down = (e: PointerEvent) => {
      e.preventDefault();
      cancelAnimationFrame(anim.current);
      try { c.setPointerCapture(e.pointerId); } catch { /* fine */ }
      const p = local(e); pts.set(e.pointerId, p);
      if (pts.size === 1) {
        const timer = window.setTimeout(() => {
          if (!tap || tap.moved) return;
          const w = toWorld(tap.x, tap.y);
          setSel({ id: `pin:${w.x.toFixed(1)}:${w.z.toFixed(1)}`, group: "", name: "Dropped pin", kind: "A place you marked", icon: "pin", color: "#e5383b", x: w.x, z: w.z, address: addressOf(w.x, w.z) });
          tap = null; draw.current();
        }, HOLD_MS);
        tap = { x: p.x, y: p.y, at: performance.now(), moved: false, timer };
      } else { if (tap) { window.clearTimeout(tap.timer); tap = null; } if (pts.size === 2) startPinch(); }
    };
    const move = (e: PointerEvent) => {
      const old = pts.get(e.pointerId); if (!old) return;
      const p = local(e); pts.set(e.pointerId, p);
      const v = view.current;
      if (pts.size >= 2 && pinch) {
        const [a, b] = [...pts.values()] as [Pointer, Pointer];
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, { W, H } = size();
        v.s = pinch.s * (Math.hypot(a.x - b.x, a.y - b.y) / pinch.d); clampView();
        v.cx = pinch.wx - (mid.x - W / 2) / v.s; v.cz = pinch.wz - (mid.y - H / 2) / v.s;
      } else {
        if (tap && Math.hypot(p.x - tap.x, p.y - tap.y) > 8) { tap.moved = true; window.clearTimeout(tap.timer); }
        if (tap && !tap.moved) return;
        v.cx -= (p.x - old.x) / v.s; v.cz -= (p.y - old.y) / v.s;
      }
      draw.current();
    };
    const up = (e: PointerEvent) => {
      if (!pts.has(e.pointerId)) return;
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
      if (pts.size === 1) { const [only] = [...pts.values()] as [Pointer]; tap = { x: only.x, y: only.y, at: 0, moved: true, timer: 0 }; }
      if (pts.size === 0 && tap) {
        window.clearTimeout(tap.timer);
        if (!tap.moved && performance.now() - tap.at < HOLD_MS) {
          // A tap: the nearest place under it, or nothing (closes the card).
          const v = view.current, { W, H } = size();
          let best: Place | null = null, bd = 20;
          for (const pl of places) { if (!shown(pl, v.s)) continue; const d = Math.hypot(W / 2 + (pl.x - v.cx) * v.s - tap.x, H / 2 + (pl.z - v.cz) * v.s - tap.y); if (d < bd) { bd = d; best = pl; } }
          setSel(best); draw.current();
        }
        tap = null;
      }
    };
    const wheel = (e: WheelEvent) => {
      cancelAnimationFrame(anim.current);
      e.preventDefault();
      const { x: mx, y: my } = local(e), w = toWorld(mx, my), v = view.current, { W, H } = size();
      v.s *= Math.exp(-e.deltaY * 0.0015); clampView();
      v.cx = w.x - (mx - W / 2) / v.s; v.cz = w.z - (my - H / 2) / v.s;
      draw.current();
    };
    c.addEventListener("pointerdown", down); c.addEventListener("pointermove", move);
    c.addEventListener("pointerup", up); c.addEventListener("pointercancel", up);
    c.addEventListener("wheel", wheel, { passive: false });
    return () => { c.removeEventListener("pointerdown", down); c.removeEventListener("pointermove", move); c.removeEventListener("pointerup", up); c.removeEventListener("pointercancel", up); c.removeEventListener("wheel", wheel); };
  }, [places]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { draw.current(); }, [sel, listOpen]);

  /** Eases the view to a centre and zoom (the zoom in equal steps of scale, the centre so the move reads smoothly). */
  const anim = useRef(0);
  const flyTo = (to: { cx?: number; cz?: number; s?: number }, ms = 450) => {
    cancelAnimationFrame(anim.current);
    const v = view.current, from = { cx: v.cx, cz: v.cz, s: v.s };
    const end = { cx: to.cx ?? v.cx, cz: to.cz ?? v.cz, s: to.s ?? v.s };
    const t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / ms), e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      v.s = from.s * Math.pow(end.s / from.s, e);
      v.cx = from.cx + (end.cx - from.cx) * e; v.cz = from.cz + (end.cz - from.cz) * e;
      draw.current();
      if (t < 1) anim.current = requestAnimationFrame(step);
    };
    anim.current = requestAnimationFrame(step);
  };
  useEffect(() => () => cancelAnimationFrame(anim.current), []);
  const zoom = (f: number) => {
    const v = view.current, { W, H } = size(), R = limit();
    const target = Math.max(Math.max(W, H) / (2 * R), Math.min(MAX_S, v.s * f));
    flyTo({ s: target }, 320);
  };
  /** Where you are, close up: about two blocks across the map's height. */
  const locate = () => { const { H } = size(); flyTo({ cx: state.pos.x, cz: state.pos.z, s: Math.min(MAX_S, H / (2 * PITCH)) }, 700); };
  const focus = (p: Place) => { selRef.current = p; setSel(p); const v = view.current; v.cx = p.x; v.cz = p.z; v.s = Math.max(v.s, 1.6); setListOpen(false); draw.current(); };
  // (Opened from a location sent in a chat: that place, picked.)
  useEffect(() => {
    const id = state.mapFocus; if (!id) return;
    state.mapFocus = null;
    const p = places.find((q) => q.id === id);
    if (p) requestAnimationFrame(() => focus(p));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const navigate = (p: Place) => { state.waypoint = { x: p.x, z: p.z, label: p.name }; state.phoneFull = false; onPick(); };
  const here = state.pos, dist = (p: Place) => Math.hypot(p.x - here.x, p.z - here.z);
  // "Find a place": the groups (A–Z), each with its places nearest first.
  const groups = useMemo(() => {
    const m = new Map<string, Place[]>();
    for (const p of places) { if (p.group === "Home") continue; const l = m.get(p.group) ?? []; l.push(p); m.set(p.group, l); }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [places]);
  const hours = sel?.hours ? (() => { const h = timeInfo(state.elapsed).hours; return { open: h >= sel.hours!.opens && h < sel.hours!.closes, text: `${clockHour(sel.hours!.opens)} – ${clockHour(sel.hours!.closes)}` }; })() : null;
  const Icon = ({ k, color, size = 16 }: { k: PlaceIcon; color: string; size?: number }) => { const I = ICONS[k]; return <span className="map-ico" style={{ background: color === "#ffffff" ? "#f2f3f7" : color, color: color === "#ffffff" ? "#1d2333" : "#fff" }}><I size={size} /></span>; };

  return <div className="map-app">
    <div ref={iconHost} hidden aria-hidden>{ICON_KEYS.map((k) => { const I = ICONS[k]; return <I key={k} data-k={k} size={24} strokeWidth={2.4} />; })}</div>
    <div ref={wrap} className="map-wrap">
      <canvas ref={canvas} className="map-canvas" aria-label="Map" />
      <div className="map-tools">
        <button type="button" aria-label="Zoom in" onClick={() => zoom(1.5)}><Plus size={16} /></button>
        <button type="button" aria-label="Zoom out" onClick={() => zoom(1 / 1.5)}><Minus size={16} /></button>
        <button type="button" aria-label="Show where you are" onClick={locate}><LocateFixed size={16} /></button>
      </div>
      {sel && <div className="map-card">
        <div className="map-card-head">
          <Icon k={sel.icon} color={sel.color} />
          <span><b>{sel.name}</b><small>{sel.kind}</small></span>
          <button type="button" className="x-red" aria-label="Close" onClick={() => setSel(null)}><X size={15} /></button>
        </div>
        <p className="map-card-address" data-no-translate>{sel.address}</p>
        <p className="map-card-meta"><span>{`${distText(dist(sel))} away`}</span>{hours && <> · <span>{hours.open ? "Open now" : "Closed"}</span> · <span data-no-translate>{hours.text}</span></>}</p>
        <button type="button" className="phone-btn" onClick={() => navigate(sel)}><Navigation size={14} /> Navigate there</button>
      </div>}
    </div>
    {home && <button type="button" className="phone-btn map-home" onClick={() => navigate(home)}><House size={15} /> Navigate home</button>}
    {state.waypoint && <button type="button" className="phone-btn ghost map-clear" onClick={() => { state.waypoint = null; draw.current(); }}>Clear route</button>}
    <div className={`map-find ${listOpen ? "open" : ""}`}>
      <button type="button" className="map-find-head" aria-expanded={listOpen} onClick={() => setListOpen((v) => !v)}>
        <span>Find a place</span>{listOpen ? <ChevronDown size={18} /> : <ChevronUp size={18} />}
      </button>
      {listOpen && <ul className="map-find-list">
        {groups.map(([name, list]) => {
          const sorted = [...list].sort((a, b) => dist(a) - dist(b)), first = sorted[0]!, many = list.length > 1;
          return <li key={name}>
            <button type="button" className="map-find-row" onClick={() => (many ? setOpenGroup((g) => (g === name ? null : name)) : focus(first))}>
              <Icon k={first.icon} color={first.color} />
              <span><b>{name}</b><small>{many ? `${list.length} places · nearest ${distText(dist(first))}` : distText(dist(first))}</small></span>
              {many && <ChevronDown size={16} className={openGroup === name ? "rotate-180 transition-transform" : "transition-transform"} />}
            </button>
            {many && openGroup === name && <ul className="map-find-sub">
              {sorted.map((p) => <li key={p.id}><button type="button" onClick={() => focus(p)}><span><b data-no-translate>{p.address}</b><small>{distText(dist(p))}</small></span></button></li>)}
            </ul>}
          </li>;
        })}
      </ul>}
    </div>
  </div>;
}
