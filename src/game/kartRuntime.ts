// The Go Karts Club at run time (glue between the save, the cabins' panels, the cars and the races): joining, buying
// and painting a kart, booking races, and running a race here — who's in it, putting you in your kart on the grid,
// the countdown, the NPC karts, the results, the prize, and taking you back out.
import * as THREE from "three";
import { timeInfo } from "./config";
import { toast, type GameState } from "./state";
import { addEvent } from "./calendar";
import { BILL_DAYS, gainXp, record } from "./life";
import { financePlan } from "./vehicles/carModel";
import { CABINS, CLUB_KARTS, KART_CLUB, KART_PRICES, PAINT_BAY, PARKING, PRIZES, RACE_NAMES, fromClub, freeBays, gridSpot, parkingBay, pointAt, toClub, insideKartFence, TRACK_LENGTH, LAPS } from "./karting";
import { COUNT, GRID, MAX, MEMBER_DAYS, RESULTS, followKart, goAt, gridKarts, kartPlace, order, raceAt, raceNow, stepRace, type RaceKart } from "./kartRace";
import { kartModel, isKartModel, kartLook } from "./vehicles/kartBuild";
import { kartDressOk, dressMessage } from "./kartRules";
import { formatClock } from "./config";
import { RACE_HOURS } from "./karting";
import type { KartRaceRun } from "./kartState";
import { WARP_OUT, WARP_TOTAL } from "./RaceWarp";
import { serverNow } from "@/lib/serverTime";
import { offTrack, STAND, clubSolids, PLATFORM, START_S } from "./karting";

const day = (s: GameState) => timeInfo(s.elapsed).day;
/** The club's standard kart for a race when you have none of your own (grey, the number you're given). */
const STANDARD_COLOR = 9;

// ─── The ticket office and the paint shop ───────────────────────────────────────────────────────────────────────
/** A week's membership paid: from today (or added to one running). A code given uses it up for good. */
export function joinClub(state: GameState, code: string | null) {
  const k = state.life.kart, d = day(state);
  k.member = Math.max(k.member, d - 1) + MEMBER_DAYS;
  k.renew = true;
  if (code) state.life.kartCodes = (state.life.kartCodes ?? []).filter((c) => c !== code);
}
/** Stops (or starts again) the membership renewing itself each week from the bank; it runs to the end of its week. */
export function setKartRenew(state: GameState, on: boolean) { state.life.kart.renew = on && state.life.kart.member > 0; }
/** Buys your own kart: parked in a free bay of the kart parking (the notification says so). Paid in full, or financed
 * like the dealership's cars (`finance`: financePlan — the first payment now, the rest every 30 days from the bank,
 * listed in the Bills app as a car payment). */
export function buyKart(state: GameState, finance = false) {
  const k = state.life.kart;
  if (k.own) return false;
  const taken = state.life.cars.flatMap((c) => (isKartModel(c.model) ? [bayAt(c.x, c.z)] : [])).filter((b) => b >= 0);
  const bay = freeBays(taken)[0];
  if (bay === undefined) { toast(state, "The kart parking is full", "warn"); return false; }
  const plan = financePlan(KART_PRICES.kart);
  if (!payNow(state, finance ? plan.each : KART_PRICES.kart, finance ? "Kart: first payment" : "Kart")) return false;
  const num = 10 + Math.floor(Math.random() * 89);
  k.own = { color: 0, num, bay };
  const p = parkingBay(bay), [x, z] = fromClub(p.u, p.v);
  state.life.cars.push({ model: kartModel(0, num), x, y: KART_CLUB.base, z, yaw: Math.PI, locked: false, park: true, ...(finance && plan.n > 1 ? { loan: { each: plan.each, left: plan.n - 1, due: day(state) + BILL_DAYS, name: "Go-kart" } } : {}) });
  toast(state, "Your kart is in the kart parking", "info", `Bay ${bay + 1}, at the Go Karts Club. No key needed: walk up to it and press E.`);
  return true;
}
function payNow(state: GameState, amount: number, label: string) {
  const life = state.life, cash = state.cash;
  if (cash + life.bank < amount - 1e-9) { toast(state, "Not enough money", "warn"); return false; }
  const fromCash = Math.min(cash, amount), fromBank = amount - fromCash;
  state.cash = cash - fromCash;
  if (fromBank > 0) { life.bank -= fromBank; record(life, day(state), `${label} (card)`, -fromBank); }
  return true;
}
const bayAt = (x: number, z: number) => {
  const [u, v] = toClub(x, z);
  if (v < PARKING.v0 - 1 || v > PARKING.v1 + 1) return -1;
  const k = Math.floor((u - PARKING.u0) / PARKING.bayW);
  return k >= 0 && k < PARKING.count ? k : -1;
};
const ownKartIndex = (s: GameState) => s.life.cars.findIndex((c) => isKartModel(c.model) && !c.race && !c.from);
/** Your kart standing in the paint bay (under the canopy). */
export function kartInPaintBay(state: GameState) {
  const i = ownKartIndex(state), c = i >= 0 ? state.cars[i] : null;
  if (!c) return false;
  const [u, v] = toClub(c.pos.x, c.pos.z);
  return u > PAINT_BAY.u0 && u < PAINT_BAY.u1 && v > PAINT_BAY.v0 && v < PAINT_BAY.v1;
}
export function paintKart(state: GameState, color: number, num: number) {
  const k = state.life.kart, i = ownKartIndex(state);
  if (!k.own || i < 0) return;
  k.own.color = color; k.own.num = num;
  const m = kartModel(color, num);
  state.life.cars[i]!.model = m;
  if (state.cars[i]) state.cars[i]!.model = m;
}

// ─── Booking ────────────────────────────────────────────────────────────────────────────────────────────────────
/** How many other players in the room have booked race `id` (their presence `kbook`). */
export const bookedByOthers = (state: GameState, id: string) => [...state.kartPeers.values()].filter((p) => p.booked.some((b) => b.id === id)).length;
/** Who in the room rented the track for race `id` (players only), if anyone. */
export const rentedBy = (state: GameState, id: string) => [...state.kartPeers.values()].find((p) => p.booked.some((b) => b.id === id && b.rent))?.name ?? null;
/** A rented race's code if it's private (from anyone in the room booked into it), else null. */
export const rentCode = (state: GameState, id: string) => [...state.kartPeers.values()].flatMap((p) => p.booked).find((b) => b.id === id && b.rent && b.code)?.code ?? null;
/** Whether others in the room booked race `id` to race with the club's NPCs (then it can't be rented). */
export const npcBookedByOthers = (state: GameState, id: string) => [...state.kartPeers.values()].some((p) => p.booked.some((b) => b.id === id && !b.rent));
/** Books (or cancels) a race; a booked race goes in the Calendar app. Members book for free; anyone else pays
 * KART_PRICES.race for that one race (`pay`), given back to the bank if they cancel it. `rent`: the track is rented
 * for that race — players only, no NPCs (joining someone's rented race books it the same way); `code`: it's private,
 * only those with the code can join (shared in presence `kbook`, so whoever's in it can invite others). */
export function toggleBooking(state: GameState, id: string, d: number, hour: number, pay = false, rent = false, code?: string) {
  const k = state.life.kart, i = k.booked.findIndex((b) => b.id === id);
  if (i >= 0) {
    const ev = k.booked[i]!.ev, paid = k.booked[i]!.paid ?? 0;
    state.life.events = state.life.events.filter((e) => e.id !== ev);
    k.booked.splice(i, 1);
    if (paid > 0) { state.life.bank += paid; record(state.life, day(state), "Go-kart race cancelled (refund)", paid); }
    return true;
  }
  if (pay && !payNow(state, KART_PRICES.race, rent ? "Go-kart track rental" : "Go-kart race")) return false;
  void d; void hour; // (the Calendar shows booked races itself: calendar.ts eventsOn)
  k.booked.push({ id, ev: "", ...(pay ? { paid: KART_PRICES.race } : {}), ...(rent ? { rent: true } : {}), ...(rent && code ? { code } : {}) });
  return true;
}

/** Join on a race invitation from a chat, in the room the race is in: books it (rented — the inviter's race —
 * with its code if private; non-members pay KART_PRICES.race). `done`: nothing more to do with the invitation. */
export function joinInvite(state: GameState, inv: { id: string; code?: string }): { done: boolean; msg: string } {
  const k = state.life.kart, d = day(state);
  if (k.booked.some((b) => b.id === inv.id)) return { done: true, msg: "You're already booked for that race." };
  if (state.elapsed >= raceAt(inv.id)) return { done: true, msg: "That race has already started." };
  const [rd, slot] = inv.id.split(":").map(Number);
  const member = k.member >= d;
  if (!toggleBooking(state, inv.id, rd!, RACE_HOURS[slot!] ?? RACE_HOURS[0], !member, true, inv.code)) return { done: true, msg: "You don't have enough money to join that race." };
  toast(state, "You're booked for the race", "info", `Be at the Go Karts Club before ${formatClock(RACE_HOURS[slot!] ?? RACE_HOURS[0])} on day ${rd}.`);
  return { done: true, msg: "You're booked for that race." };
}

// ─── Running a race here ────────────────────────────────────────────────────────────────────────────────────────
/** Someone in a race: a player (`peer` null: you), with their kart's look. */
export type Racer = { key: string; name: string; color: number; num: number; sort?: string };
const myKey = "me";
/** Whether you're in this race: booked, inside the fence when it starts, dressed for it. Otherwise, why not. */
export function entryOf(state: GameState, id: string): { ok: true } | { ok: false; why: string | null } {
  if (!state.life.kart.booked.some((b) => b.id === id)) return { ok: false, why: null };
  if (!insideKartFence(state.pos.x, state.pos.z) || state.inAuto !== null && !isKartModel(state.cars[state.inAuto]?.model)) return { ok: false, why: "You weren't at the Go Karts Club when your race started, so it started without you." };
  if (!kartDressOk(state.life.wearing)) return { ok: false, why: dressMessage(state.life.wearing, true) };
  return { ok: true };
}
/** Track (club frame) → world, at the track's height there. */
export function trackWorld(u: number, v: number, h: number) { const [x, z] = fromClub(u, v); return new THREE.Vector3(x, KART_CLUB.base + h, z); }
/** Car yaw (forward = (sin, cos)) from the club frame's heading (u, v). */
export const carYaw = (du: number, dv: number) => Math.atan2(du, dv);

/** Puts you in your kart (or the club's standard one) at grid slot `slot`, strapped in, engine on, in D. */
function seatOnGrid(state: GameState, slot: number): number {
  let i = ownKartIndex(state);
  if (i < 0) {
    state.life.cars.push({ model: kartModel(STANDARD_COLOR, 50 + slot), x: 0, y: 0, z: 0, yaw: 0, locked: false, park: false, race: true });
    i = state.life.cars.length - 1;
  }
  placeKart(state, i, slot);
  return i;
}
function placeKart(state: GameState, i: number, slot: number) {
  const g = gridSpot(slot), p = pointAt(g.s), w = trackWorld(g.u, g.v, p.h), yaw = carYaw(p.tu, p.tv), c = state.life.cars[i]!;
  c.x = w.x; c.y = w.y; c.z = w.z; c.yaw = yaw; c.park = false;
  const run = state.cars[i];
  if (run) {
    run.pos.copy(w); run.yaw = yaw; run.speed = 0; run.steer = 0; run.engine = true; run.gear = 3; run.park = false; run.locked = false;
    run.act = null; run.seat = 0; delete run.drift; delete run.kick; run.susp.h = w.y; run.susp.hv = 0; run.susp.p = 0; run.susp.r = 0;
  }
  state.inAuto = i; state.keys.clear(); state.jumpQueued = false; state.interactQueued = false;
  state.pos.copy(w);
  if (state.phone.open) state.phone.open = false;
  state.heldSlot = null;
}
/** Quitting a race (Quit race, confirmed): nothing is paid back. Your kart — your own, or the club's you were given —
 * is taken with you still in it to a free bay of the kart parking (your own kart's bay if it's free), standing in
 * Park with the engine running; the helmet and the seatbelt come off (you're no longer in the race), and your kart
 * leaves the track for everyone still racing. */
export function quitRace(state: GameState) {
  const run = state.kartRace;
  if (!run?.me || run.closed) return;
  const mine = run.karts.find((k) => k.key === run.me);
  if (mine) { mine.out = true; mine.v = 0; }
  const i = run.car;
  run.me = null; run.car = null; run.closed = true;
  if (i === null) return;
  const r = state.cars[i], c = state.life.cars[i];
  if (!r || !c) return;
  const taken = state.life.cars.flatMap((o, j) => (j !== i && isKartModel(o.model) ? [bayAt(o.x, o.z)] : [])).filter((b) => b >= 0);
  const own = state.life.kart.own;
  const bay = !c.race && own && !taken.includes(own.bay) ? own.bay : freeBays(taken)[0] ?? own?.bay ?? 0;
  if (!c.race && own) own.bay = bay;
  const p = parkingBay(bay), [x, z] = fromClub(p.u, p.v), yaw = Math.PI;
  c.x = x; c.z = z; c.y = KART_CLUB.base; c.yaw = yaw; c.park = true;
  r.pos.set(x, KART_CLUB.base, z); r.yaw = yaw; r.susp.h = KART_CLUB.base; r.speed = 0; r.gear = 0; r.park = true; r.engine = true;
  delete r.drift; delete r.kick;
  state.inAuto = i; r.seat = 0; r.act = null;
}
/** A club kart given for a race stays only while someone is in it: once you've got out (after quitting), it goes
 * back to the club. (It's always last in the list.) */
function dropClubKart(state: GameState) {
  const i = state.life.cars.length - 1, c = state.life.cars[i], r = state.cars[i];
  if (!c?.race || state.inAuto === i || r?.act || state.kartRace?.car === i) return;
  state.life.cars.pop();
}
/** Back out beside the track (on the walkway by the grandstand), out of the kart; karts go back to the parking. */
function leaveRace(state: GameState, run: KartRaceRun) {
  const i = run.car;
  if (i !== null) {
    const r = state.cars[i];
    if (r) { r.seat = null; r.act = null; r.pose = null; r.speed = 0; r.engine = false; r.gear = 0; r.park = true; }
    state.inAuto = null;
    const own = state.life.kart.own, c = state.life.cars[i];
    if (c?.race) {
      // (The club's kart goes back to the club: it's only ever last in the list.)
      if (i === state.life.cars.length - 1) state.life.cars.pop(); else { c.x = 1e5; c.z = 1e5; }
    } else if (own && c) {
      const b = parkingBay(own.bay), [x, z] = fromClub(b.u, b.v);
      c.x = x; c.z = z; c.y = KART_CLUB.base; c.yaw = Math.PI; c.park = true;
      if (r) { r.pos.set(x, KART_CLUB.base, z); r.yaw = Math.PI; r.susp.h = KART_CLUB.base; }
    }
  }
  const [x, z] = fromClub(-14, 29.4);
  state.pos.set(x, KART_CLUB.base, z); state.rotY = Math.PI;
  run.me = null; run.car = null;
}

/** Over the line: you and your kart leave the track at once (the kart back to the parking, you out on foot, hidden
 * and held still), and the camera stays on the finish line from the starter's platform, watching the others come
 * home, until the results' Next (or the race's end) gives you back yourself. */
function watchFinish(state: GameState, run: KartRaceRun) {
  const me = run.me;
  leaveRace(state, run);
  run.me = me; run.watch = true;
  const mine = run.karts.find((k) => k.key === me);
  if (mine) { mine.out = true; mine.v = 0; }
  const line = pointAt(START_S), cam = trackWorld(PLATFORM.u + 0.4, PLATFORM.v - 0.4, PLATFORM.h + 1.75), at = trackWorld(line.u + line.tu * 2, line.v + line.tv * 2, 0.5);
  if (state.camLock?.by !== "kartWatch") state.camLock = { pos: [cam.x, cam.y, cam.z], at: [at.x, at.y, at.z], by: "kartWatch" };
  state.uiLock = "kartWatch";
  state.keys.clear(); state.jumpQueued = false;
}
/** Over the line, still in your kart: it rolls on along the track by itself, slowing to a stop (Car.tsx drives it),
 * while the camera glides over to the finish line from the starter's platform. Once it's still (or after 9 s) it
 * flashes white and is gone — you and it — and flashes in again, parked, in the kart parking (watchFinish). */
function coastFinish(state: GameState, run: KartRaceRun) {
  const now = state.simulationTime, i = run.car;
  if (i === null) return;
  if (run.coast === undefined) {
    run.coast = now; run.coastV = 99;
    const line = pointAt(START_S), cam = trackWorld(PLATFORM.u + 0.4, PLATFORM.v - 0.4, PLATFORM.h + 1.75), at = trackWorld(line.u + line.tu * 2, line.v + line.tv * 2, 0.5);
    state.camLock = { pos: [cam.x, cam.y, cam.z], at: [at.x, at.y, at.z], by: "kartWatch" };
    state.keys.clear(); state.jumpQueued = false;
  }
  if (run.flashT === undefined && (Math.abs(run.coastV ?? 0) < 0.4 || now - run.coast > 9)) {
    run.flashT = now;
    const p = state.cars[i]?.pos;
    state.warpFlash = { T: serverNow() + FLASH_LEAD, a: p ? [p.x, p.y, p.z] : null, b: null };
  }
  if (run.flashT !== undefined && now - run.flashT >= FLASH_LEAD / 1000) {
    const own = state.life.kart.own, club = !!state.life.cars[i]?.race;
    watchFinish(state, run);
    // (Where it turns up: your own bay, or the club's karts' row for theirs.)
    const bay = !club && own ? own.bay : CLUB_KARTS[0]!.bay, b = parkingBay(bay), [x, z] = fromClub(b.u, b.v);
    if (state.warpFlash) state.warpFlash.b = [x, KART_CLUB.base, z];
  }
}
/** How long the flash out lasts before the move (ms; RaceWarp's flash timeline). */
const FLASH_LEAD = 300;
function endWatch(state: GameState, run: KartRaceRun) {
  if (!run.watch && run.coast === undefined) return;
  run.watch = false; run.me = null; delete run.coast;
  if (state.camLock?.by === "kartWatch") state.camLock = null;
  if (state.uiLock === "kartWatch") state.uiLock = null;
}

/**
 * Every frame: starts, steps and ends the race going on (state.kartRace). Joining is decided once, when the race is
 * first seen during its grid time: you're in if you booked it, are inside the fence and dressed for it — late (first
 * seen after the grid time) or outside, it starts without you. `players`: the other players racing (rooms).
 */
/** Whether world (x, y, z) is on the track (between its barriers, at its own level: the bridge's deck or under it). */
function onTrack(x: number, y: number, z: number, r: number) {
  if (!insideKartFence(x, z)) return false;
  const [u, v] = toClub(x, z);
  return offTrack(u, v, y - KART_CLUB.base, r) !== null;
}
/** The fade into a race (or off the track): at its blackest, whatever it carries is moved and you're put in your kart. */
function stepWarp(state: GameState, run: KartRaceRun | null) {
  const warp = state.raceWarp;
  if (!warp) return;
  const t = state.simulationTime - warp.t0;
  if (!warp.seated && t >= WARP_OUT) {
    warp.seated = true; warp.apply?.(); warp.apply = null;
    if (warp.slot !== null && run?.me && !run.closed) run.car = seatOnGrid(state, warp.slot);
  }
  if (t >= WARP_TOTAL) state.raceWarp = null;
}
/** Just off the track from world (x, y, z): the nearer place past its barriers (marched out either way across it),
 *  0.7 m clear, at the same level, facing back toward the track. */
export function besideTrack(x: number, y: number, z: number) {
  const [u, v] = toClub(x, z), ly = y - KART_CLUB.base, push = offTrack(u, v, ly, 0.3);
  if (!push) return null;
  const n = Math.hypot(push[0], push[1]) || 1, du = push[0] / n, dv = push[1] / n;
  let best: { u: number; v: number; d: number; dir: number } | null = null;
  for (const dir of [1, -1]) for (let t = 0.25; t < 16; t += 0.25) {
    const pu = u + du * dir * t, pv = v + dv * dir * t;
    if (offTrack(pu, pv, ly, 0.3)) continue;
    const qu = pu + du * dir * 0.7, qv = pv + dv * dir * 0.7;
    if (offTrack(qu, qv, ly, 0.3)) continue;
    const [wx, wz] = fromClub(qu, qv);
    if (insideKartFence(wx, wz, 0.5) && (!best || t < best.d)) best = { u: qu, v: qv, d: t, dir };
    break;
  }
  if (!best) return null;
  const [wx, wz] = fromClub(best.u, best.v), fu = -du * best.dir, fv = -dv * best.dir;
  return { x: wx, y, z: wz, yaw: Math.atan2(fu, fv) };
}
/** A free spot on foot next to the grandstand's seats (the walkway on their left, in front of the catch fence's end),
 *  turned to watch the track (−v): clear of the club's solids, the track and other players. `seed` spreads players. */
export function standSpot(others: { x: number; z: number }[] = [], seed = 0) {
  const spots: [number, number][] = [];
  for (let row = 0; row < 8; row++) for (const u of [-12.4, -13.4, -14.4]) spots.push([u, STAND.v0 + 0.8 + row * 1.0]);
  const solids = clubSolids();
  const n = spots.length;
  for (let k = 0; k < n; k++) {
    const [u, v] = spots[(k + seed) % n]!;
    if (offTrack(u, v, 0, 0.4)) continue;
    if (solids.some((b) => {
      const c = Math.cos(b.yaw), s = Math.sin(b.yaw), du = u - b.u, dv = v - b.v;
      const lu = du * c - dv * s, lv = du * s + dv * c;
      return b.y0 < 1.8 && Math.abs(lu) < b.hu + 0.4 && Math.abs(lv) < b.hv + 0.4;
    })) continue;
    const [x, z] = fromClub(u, v);
    if (others.some((o) => Math.hypot(o.x - x, o.z - z) < 0.9)) continue;
    return { x, y: KART_CLUB.base, z, yaw: Math.PI };
  }
  const [x, z] = fromClub(-14, 29.4);
  return { x, y: KART_CLUB.base, z, yaw: Math.PI };
}
/** The race this game last cleared the grounds for. */
let clearedFor: string | null = null;
/** Spots on the sidewalk outside the entrance (the strip between the fence and the kerb, south of the club), nearest
 *  the gate first, alternating sides: lengthwise along it, 6.5 m apart — off the road, so traffic isn't held up. */
function streetSpot(k: number): [number, number, number] {
  const side = k % 2 === 0 ? -1 : 1, n = Math.floor(k / 2);
  return [KART_CLUB.cx + side * (KART_CLUB.gate + 4.5 + n * 6.5), KART_CLUB.cz + (KART_CLUB.fence + KART_CLUB.half) / 2, -Math.PI / 2];
}
/** When a race starts, every vehicle of yours that isn't a kart and is on the track is taken out
 *  to the street by the entrance and parked along the kerb — with whoever is in it still in it. */
function clearGrounds(state: GameState, raceId: string) {
  let k = 0, mineMoves = false;
  const moves: (() => void)[] = [];
  // Your kart on the track when a race you aren't in starts: back to its bay in the kart parking (you in it).
  const racing = entryOf(state, raceId).ok;
  const own = state.life.kart.own;
  const taken = state.life.cars.flatMap((c) => (isKartModel(c.model) ? [bayAt(c.x, c.z)] : [])).filter((b) => b >= 0);
  state.life.cars.forEach((c, i) => {
    if (!isKartModel(c.model) || c.race || (c.from && state.inAuto !== i) || racing || !onTrack(c.x, c.y, c.z, 0.6)) return;
    const free = freeBays(taken);
    const mine = !c.from && own;
    const bay = mine && !taken.includes(own.bay) ? own.bay : free[0] ?? own?.bay ?? 0;
    taken.push(bay);
    if (mine) own.bay = bay;
    if (state.inAuto === i) mineMoves = true;
    moves.push(() => {
      const p = parkingBay(bay), [x, z] = fromClub(p.u, p.v), yaw = Math.PI, r = state.cars[i];
      c.x = x; c.z = z; c.y = KART_CLUB.base; c.yaw = yaw; c.park = true;
      if (r) {
        r.pos.set(x, KART_CLUB.base, z); r.yaw = yaw; r.susp.h = KART_CLUB.base; r.speed = 0; r.gear = 0; r.park = true;
        delete r.drift; delete r.kick;
        if (r.act && r.act.kind !== "in" && r.act.kind !== "out") r.act = null;
      }
    });
  });
  state.life.cars.forEach((c, i) => {
    if (isKartModel(c.model) || !onTrack(c.x, c.y, c.z, 1.0)) return;
    const [x, z, yaw] = streetSpot(k++);
    if (state.inAuto === i) mineMoves = true;
    moves.push(() => {
      const r = state.cars[i];
      c.x = x; c.z = z; c.y = KART_CLUB.base; c.yaw = yaw; c.park = true;
      if (r) {
        r.pos.set(x, KART_CLUB.base, z); r.yaw = yaw; r.susp.h = KART_CLUB.base; r.speed = 0; r.gear = 0; r.park = true;
        delete r.drift; delete r.kick;
        if (r.act && r.act.kind !== "in" && r.act.kind !== "out") r.act = null;
      }
    });
  });
  const b = state.scooter;
  if (b.id && !b.action && onTrack(b.pos.x, b.pos.y, b.pos.z, 0.4)) {
    const [x, z, yaw] = streetSpot(k++);
    if (b.riding) mineMoves = true;
    moves.push(() => {
      b.pos.set(x, KART_CLUB.base, z); b.yaw = yaw; b.speed = 0; b.pushVelocity.set(0, 0, 0); b.throwRemaining = 0;
      if (b.riding) { state.pos.set(x, KART_CLUB.base, z); state.rotY = yaw; }
    });
  }
  for (const p of state.life.bikes) {
    if (!onTrack(p.x, p.y, p.z, 0.4)) continue;
    const [x, z, yaw] = streetSpot(k++);
    moves.push(() => { p.x = x; p.y = KART_CLUB.base; p.z = z; p.yaw = yaw; p.fallen = false; });
  }
  // On foot on the track: next to the grandstand's seats, turned to watch the race.
  if (state.inAuto === null && !b.riding && onTrack(state.pos.x, state.pos.y, state.pos.z, 0.3)) {
    let seed = 0;
    for (const ch of state.myUid ?? "") seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
    const spot = standSpot(state.others, seed % 24);
    {
      mineMoves = true;
      moves.push(() => {
        state.pos.set(spot.x, spot.y, spot.z); state.rotY = spot.yaw; state.camYaw = spot.yaw;
        state.keys.clear(); state.jumpQueued = false;
      });
    }
  }
  const all = () => { for (const m of moves) m(); };
  // You're in one of them: it's moved while the screen is black (the same fade as going into a race).
  if (mineMoves) state.raceWarp = { t0: state.simulationTime, at: serverNow() + Math.round(WARP_OUT * 1000), slot: null, seated: false, apply: all };
  else all();
}
export function stepKartRace(state: GameState, dt: number, players: Racer[] = [], host = true) {
  dropClubKart(state);
  const now = raceNow(state.elapsed);
  if (now && now.phase !== "done" && clearedFor !== now.id) { clearedFor = now.id; clearGrounds(state, now.id); }
  let run = state.kartRace;
  if (run && (!now || now.id !== run.id)) {
    // The race is over (its results time passed): anyone still in it is taken out.
    if (run.me && !run.closed) { finishFor(state, run); leaveRace(state, run); }
    endWatch(state, run);
    state.kartRace = run = null;
  }
  if (!now) { stepWarp(state, null); return; }
  if (!run) {
    let me: Racer | null = null;
    if (now.phase === "grid") {
      const e = entryOf(state, now.id);
      if (e.ok) { const own = state.life.kart.own; me = { key: myKey, name: state.account?.username ?? "You", color: own?.color ?? STANDARD_COLOR, num: own?.num ?? 50 }; }
      else if (e.why) toast(state, "Not in this race", "warn", e.why);
    } else if (state.life.kart.booked.some((b) => b.id === now.id) && now.phase !== "done") toast(state, "You missed your race", "warn", "It started without you.");
    // A rented track (by you, or by anyone in the room): players only, no NPCs.
    const rent = state.life.kart.booked.some((b) => b.id === now.id && b.rent) || [...state.kartPeers.values()].some((p) => p.seen[now.id] === true);
    // (Booked and seen: it's done with either way.)
    state.life.kart.booked = state.life.kart.booked.filter((b) => b.id !== now.id);
    // The others in the room booked for it race with you (their own karts; here they're followed from what they
    // send). Everyone sorts the players the same way, so each takes the same grid spot on every screen.
    const peers: Racer[] = [...state.kartPeers.entries()].filter(([, p]) => p.seen[now.id] !== undefined).map(([id, p]) => ({ key: `peer:${id}`, name: p.name, color: 0, num: 0, sort: id }));
    const all = [...players.filter((p) => p.key !== myKey), ...peers, ...(me ? [{ ...me, sort: state.myPeer ?? "me" }] : [])].sort((a, b) => ((a.sort ?? a.key) < (b.sort ?? b.key) ? -1 : 1));
    const karts = gridKarts(now.id, all, !rent);
    run = state.kartRace = { id: now.id, phase: now.phase, t: now.t, karts, me: me ? myKey : null, car: null, done: null, closed: false, host, rent, go: goAt(now.at) };
    // (You're put in your kart once the screen has faded to black: RaceWarp.)
    if (me) {
      const slot = karts.find((k) => k.key === myKey)!.grid, w = state.raceWarp;
      if (w && !w.seated) w.slot = slot;
      else state.raceWarp = { t0: state.simulationTime, at: serverNow() + Math.round(WARP_OUT * 1000), slot, seated: false };
    }
  }
  stepWarp(state, run);
  run.phase = now.phase; run.t = now.t; run.host = host;
  const go = now.t - GRID - COUNT, simNow = state.elapsed;
  // Your kart: held on the grid until GO, followed along the track after.
  const mine = run.me ? run.karts.find((k) => k.key === run!.me) : null;
  if (mine && run.car !== null && !run.closed) {
    const c = state.cars[run.car];
    if (c) {
      if (go < 0) {
        // (Re-placed each frame until GO: nobody creeps off the grid.)
        const g = gridSpot(mine.grid), p = pointAt(g.s), w = trackWorld(g.u, g.v, p.h);
        c.pos.x = w.x; c.pos.z = w.z; c.speed = 0; c.yaw = carYaw(p.tu, p.tv); c.engine = true; c.gear = 3;
        if (state.inAuto !== run.car) { state.inAuto = run.car; c.seat = 0; c.act = null; }
      } else if (mine.finished === null) {
        const [u, v] = toClub(c.pos.x, c.pos.z);
        followKart(mine, u, v, c.pos.y - KART_CLUB.base, c.speed, simNow);
      }
    }
  }
  if (host && run.phase !== "done") stepRace(run.karts, go, dt, simNow);
  // The other players in it: how far each has gone and when they finished (presence `krun`); one who never shows
  // up in it is left out once it's under way.
  for (const k of run.karts) {
    if (!k.key.startsWith("peer:")) continue;
    const r = state.kartPeers.get(k.key.slice(5))?.run;
    if (r && r.id === run.id) { k.dist = r.dist; k.finished = r.fin !== null ? run.go + r.fin / 1000 : null; k.seen = true; }
  }
  if (go > 4) run.karts = run.karts.filter((k) => !k.key.startsWith("peer:") || k.seen);
  // Your kart and the NPCs' are solid to each other: overlapping ones are pushed apart, yours too.
  if (mine && run.car !== null && go > 0) bumpMine(state, run, mine);
  state.raceKarts = run.karts.filter((k) => k.npc && !k.out).map((k) => { const pl = kartPlace(k), w = trackWorld(pl.u, pl.v, pl.h); const f = Math.atan2(Math.sin(pl.yaw), Math.cos(pl.yaw)); return { key: k.key, box: { x: w.x, z: w.z, hx: 0.71, hz: 1.0, yaw: f }, vx: 0, vz: 0 }; });
  // Finished: confetti, then the results 3 s later.
  if (mine && mine.finished !== null && !run.done) finishFor(state, run);
  // Too long (the race's time is up): whoever hasn't finished is placed by how far they got.
  if (mine && !run.done && run.phase === "done") finishFor(state, run);
  if (run.done && !run.closed && run.car !== null && !run.watch) coastFinish(state, run);
  if (run.done && run.closed && run.car !== null) leaveRace(state, run);
  if (run.closed) endWatch(state, run);
}
function finishFor(state: GameState, run: KartRaceRun) {
  if (run.done) return;
  // (A rented track's race wins no prize money.)
  const ord = order(run.karts), place = ord.findIndex((k) => k.key === run.me) + 1, prize = run.rent ? 0 : PRIZES[place - 1] ?? 0;
  const mineK = run.karts.find((k) => k.key === run.me), ms = mineK?.finished != null ? Math.max(0, Math.round((mineK.finished - run.go) * 1000)) : null;
  const k = state.life.kart, d = day(state), before = k.best;
  if (ms !== null && (k.best === 0 || ms < k.best)) k.best = ms;
  run.done = { at: state.simulationTime, place, prize, top: ord.slice(0, 3).map((k) => k.name), ms, best: k.best, newBest: ms !== null && ms < (before || Infinity) };
  k.races += 1;
  // (Wins and podiums count only against the club's racers, not on a rented track.)
  if (place === 1 && !run.rent) k.wins += 1;
  if (place <= 3 && !run.rent) k.podiums += 1;
  if (prize > 0) { k.prize += prize; state.life.bank += prize; record(state.life, d, `Go-kart race: ${place === 1 ? "1st" : place === 2 ? "2nd" : "3rd"} place`, prize); }
  gainXp(state.life, place <= 3 && !run.rent ? 40 : 15);
  // (The race's winner, if it's one of the club's regulars, goes on the board.)
  const w = ord[0];
  if (w && w.npc) k.board[w.name] = (k.board[w.name] ?? 0) + 1;
}
/** Your kart and the NPCs' are solid to each other: overlapping ones are pushed apart half each (the NPC's push
 * becomes a step along and across the track), and the one behind gives its extra speed to the one in front. */
function bumpMine(state: GameState, run: KartRaceRun, mine: RaceKart) {
  const c = state.cars[run.car!];
  if (!c) return;
  const R2 = 1.55;
  for (const k of run.karts) {
    if (!k.npc || k.out) continue;
    const pl = kartPlace(k), w = trackWorld(pl.u, pl.v, pl.h);
    if (Math.abs(w.y - c.pos.y) > 1.2) continue;
    const dx = c.pos.x - w.x, dz = c.pos.z - w.z, d = Math.hypot(dx, dz);
    if (d > R2 || d < 1e-4) continue;
    const push = (R2 - d) / 2, nx = dx / d, nz = dz / d, p = pointAt(k.s);
    c.pos.x += nx * push; c.pos.z += nz * push;
    // (The NPC goes the other way: across the track by the right vector (-tv, tu), along it by the tangent.)
    k.lat += (-nx * -p.tv + -nz * p.tu) * push;
    const ds = (-nx * p.tu + -nz * p.tv) * push;
    k.s = ((k.s + ds) % TRACK_LENGTH + TRACK_LENGTH) % TRACK_LENGTH; k.dist += ds;
    const mineV = c.speed, behindMe = nx * p.tu + nz * p.tv < 0;
    if (behindMe && mineV > k.v) { const m = (mineV + k.v) / 2; c.speed = m - 0.3; k.v = m + 0.3; }
    else if (!behindMe && k.v > mineV) { const m = (mineV + k.v) / 2; k.v = m - 0.3; c.speed = m + 0.3; }
    k.kick += (Math.random() - 0.5) * 0.2;
  }
  void mine;
}
/** The place you're in now (1-based) and the lap (1..LAPS). */
export function racePosition(run: KartRaceRun) {
  const ord = order(run.karts), me = run.karts.find((k) => k.key === run.me);
  if (!me) return null;
  return { place: ord.indexOf(me) + 1, of: run.karts.length, lap: Math.min(LAPS, Math.max(1, Math.floor(me.dist / TRACK_LENGTH) + 1)) };
}
/** The countdown's number at this moment (3, 2, 1, 0 = GO, null otherwise). */
export function countdown(run: KartRaceRun) {
  const c = run.t - GRID;
  if (c < 0 || c > COUNT + 1) return null;
  if (c < COUNT) return Math.max(1, 3 - Math.floor(c / (COUNT / 3)));
  return 0;
}
/** The schedule's text (for signs and the panel). */
export const scheduleText = () => RACE_HOURS.map((h, i) => `${RACE_NAMES[i]}: ${formatClock(h)}`);
export { raceAt, MAX, RESULTS };
/** The kart model of a racer. */
export const racerModel = (k: RaceKart) => kartModel(k.color, k.num);
export const lookOf = kartLook;
/** Whether a cabin's service spot is within reach (club frame). */
export function atCabin(state: GameState): "tickets" | "paint" | null {
  const [u, v] = toClub(state.pos.x, state.pos.z);
  for (const kind of ["tickets", "paint"] as const) { const c = CABINS[kind].service; if (Math.hypot(u - c.u, v - c.v) < 0.9) return kind; }
  return null;
}
export { isKartModel };
