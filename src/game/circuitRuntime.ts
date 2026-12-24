// The racing circuit at run time (glue between the save, the cabins' panels, your cars and the race): tickets,
// membership, booking, the paint shop, and running the daily race — putting you in your car on the grid (the back
// row), the countdown, the NPC cars, the results and prizes, and taking you back out to the parking lot.
import * as THREE from "three";
import { timeInfo } from "./config";
import { toast, type GameState } from "./state";
import { gainXp, record } from "./life";
import { CABINS, CIRCUIT, CIRCUIT_PRICES, LAPS, PAINT_BAY, START_S, TRACK_LENGTH, circuitPrize, circuitY, fromCirc, gridSpot, inZone, lotBays, onPad, pointAt, toCirc, type CabinKind } from "./circuit";
import { COUNT, GRID, MEMBER_DAYS, carPlace, circuitRaceNow, followCar, raceStart, goAt, gridCars, order, playerSlot, stepRace, type RaceCar, type RacePhase } from "./circuitRace";
import { isKartModel } from "./vehicles/kartBuild";
import { carSpec, paintedModel } from "./vehicles/carModel";
import { WARP_OUT } from "./RaceWarp";
import { serverNow } from "@/lib/serverTime";

const day = (s: GameState) => timeInfo(s.elapsed).day;

/** A race in progress here (GameState.circuitRace). */
export type CircuitRun = {
  day: number; phase: RacePhase; t: number; cars: RaceCar[];
  /** Your car in it (its key "me"), the index of the car you drive in state.cars; results once you've finished. */
  me: string | null; car: number | null; go: number; closed: boolean;
  done: { at: number; place: number; prize: number; top: { name: string; ms: number | null }[]; ms: number | null; best: number; newBest: boolean } | null;
};
/** In the race yourself (on the grid until the results are closed). */
export const inCircuitRace = (s: GameState) => !!s.circuitRace?.me && !s.circuitRace.closed;
/** Racing at the circuit: no crash damage, the helmet stays off (cars have belts). */
export const circuitStrapped = (s: GameState) => inCircuitRace(s) && s.circuitRace!.car !== null && s.inAuto === s.circuitRace!.car;
export const circuitOpenNow = (s: GameState) => { const h = timeInfo(s.elapsed).hours; return h >= CIRCUIT.opens && h < CIRCUIT.closes; };
export const isMember = (s: GameState) => s.life.circuit.member >= day(s);
/** May sit in the grandstands today: a ticket for today, a membership, or booked into today's race. */
export const mayWatch = (s: GameState) => isMember(s) || s.life.circuit.ticket === day(s) || s.life.circuit.booked.some((b) => b.day === day(s));

function payNow(state: GameState, amount: number, label: string) {
  const life = state.life, cash = state.cash;
  if (cash + life.bank < amount - 1e-9) { toast(state, "Not enough money", "warn"); return false; }
  const fromCash = Math.min(cash, amount), fromBank = amount - fromCash;
  state.cash = cash - fromCash;
  if (fromBank > 0) { life.bank -= fromBank; record(life, day(state), `${label} (card)`, -fromBank); }
  return true;
}
// ─── The ticket cabin ─────────────────────────────────────────────────────────────────────────────────────────────
export function buyTicket(state: GameState) {
  if (!payNow(state, CIRCUIT_PRICES.ticket, "Ridgeway grandstand ticket")) return false;
  state.life.circuit.ticket = day(state);
  return true;
}
export function joinCircuit(state: GameState) {
  if (!payNow(state, CIRCUIT_PRICES.membership, "Ridgeway Racing Club membership")) return false;
  const c = state.life.circuit;
  c.member = Math.max(c.member, day(state) - 1) + MEMBER_DAYS; c.renew = true;
  return true;
}
export function setCircuitRenew(state: GameState, on: boolean) { state.life.circuit.renew = on && state.life.circuit.member > 0; }
/** Books (or cancels) day `d`'s race: free for members, else CIRCUIT_PRICES.race (refunded if cancelled). */
export function toggleCircuitBooking(state: GameState, d: number) {
  const c = state.life.circuit, i = c.booked.findIndex((b) => b.day === d);
  if (i >= 0) {
    const paid = c.booked[i]!.paid ?? 0;
    c.booked.splice(i, 1);
    if (paid > 0) { state.life.bank += paid; record(state.life, day(state), "Ridgeway race cancelled (refund)", paid); }
    return true;
  }
  const member = c.member >= d;
  if (!member && !payNow(state, CIRCUIT_PRICES.race, "Ridgeway race entry")) return false;
  c.booked.push({ day: d, ...(!member ? { paid: CIRCUIT_PRICES.race } : {}) });
  return true;
}
/** The race days you can still book (today's until it starts, and the next few). */
export function bookableDays(state: GameState, n = 4) {
  const d = day(state), out: number[] = [];
  for (let k = d; out.length < n; k++) if (raceStart(k) > state.elapsed) out.push(k);
  return out;
}

// ─── The paint shop ───────────────────────────────────────────────────────────────────────────────────────────────
/** Your car standing in the paint bay (not a kart): its index in state.cars. */
export function carInPaintBay(state: GameState) {
  return state.cars.findIndex((r, i) => {
    const c = state.life.cars[i];
    if (!r || !c || isKartModel(c.model) || c.from || c.race || carSpec(c.model).buggy) return false;
    const [u, v] = toCirc(r.pos.x, r.pos.z);
    return u > PAINT_BAY.u0 && u < PAINT_BAY.u1 && v > PAINT_BAY.v0 && v < PAINT_BAY.v1;
  });
}
export function paintCar(state: GameState, i: number, color: string | null) {
  const c = state.life.cars[i];
  if (!c || !payNow(state, CIRCUIT_PRICES.paint, "Ridgeway paint shop")) return false;
  c.model = paintedModel(c.model, color);
  if (state.cars[i]) state.cars[i]!.model = c.model;
  return true;
}
/** Whether a cabin's service spot is within reach (circuit frame). */
export function atCircuitCabin(state: GameState): CabinKind | null {
  if (!onPad(state.pos.x, state.pos.z)) return null;
  const [u, v] = toCirc(state.pos.x, state.pos.z);
  for (const kind of ["tickets", "paint"] as const) { const c = CABINS[kind].service; if (Math.hypot(u - c.u, v - c.v) < 1.1) return kind; }
  return null;
}

// ─── The race ─────────────────────────────────────────────────────────────────────────────────────────────────────
/** Circuit frame → world at the pad's height. */
export const circWorld = (u: number, v: number, y = 0) => { const [x, z] = fromCirc(u, v); return new THREE.Vector3(x, circuitY() + y, z); };
/** World yaw (forward (sin, cos)) of a heading (u, v) in the circuit frame (the same axes as the world's). */
export const yawOf = (du: number, dv: number) => Math.atan2(du, dv);
/** The car you'd race in: the one you're in, else your nearest own car (not a kart, a borrowed one or a sunk one). */
function raceCarIndex(state: GameState) {
  const ok = (i: number) => { const c = state.life.cars[i]; return !!c && !isKartModel(c.model) && !c.from && !c.race && c.flood === undefined; };
  if (state.inAuto !== null) return ok(state.inAuto) ? state.inAuto : -1;
  let best = -1, bd = Infinity;
  state.cars.forEach((r, i) => { if (!r || !ok(i)) return; const d = r.pos.distanceTo(state.pos); if (d < bd) { bd = d; best = i; } });
  return best;
}
export function entryOf(state: GameState, d: number): { ok: true; car: number } | { ok: false; why: string | null } {
  if (!state.life.circuit.booked.some((b) => b.day === d)) return { ok: false, why: null };
  if (!onPad(state.pos.x, state.pos.z, 40)) return { ok: false, why: "You weren't at the Ridgeway circuit when the race started, so it started without you." };
  const car = raceCarIndex(state);
  if (car < 0) return { ok: false, why: "You need a car of your own to race in. Bring one next time." };
  return { ok: true, car };
}
function placeCar(state: GameState, i: number, slot: number) {
  const g = gridSpot(slot), w = circWorld(g.u, g.v), yaw = yawOf(g.tu, g.tv), c = state.life.cars[i]!;
  c.x = w.x; c.y = w.y; c.z = w.z; c.yaw = yaw; c.park = false; c.locked = false;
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
/** A free bay of the parking lot (circuit frame), clear of your other cars. */
function freeBay(state: GameState, except: number) {
  const bays = lotBays();
  for (const b of bays) {
    const w = circWorld(b.u, b.v);
    if (state.cars.some((r, j) => j !== except && r && Math.hypot(r.pos.x - w.x, r.pos.z - w.z) < 3)) continue;
    if (state.others.some((o) => Math.hypot(o.x - w.x, o.z - w.z) < 2)) continue;
    return b;
  }
  return bays[0]!;
}
/** Out of the race: your car (you in it) to a free bay of the lot, in Park with the engine running. */
function toLot(state: GameState, run: CircuitRun) {
  const i = run.car;
  run.me = null; run.car = null; run.closed = true;
  if (i === null) return;
  const r = state.cars[i], c = state.life.cars[i];
  if (!r || !c) return;
  const b = freeBay(state, i), w = circWorld(b.u, b.v), yaw = b.yaw;
  const move = () => {
    c.x = w.x; c.y = w.y; c.z = w.z; c.yaw = yaw; c.park = true;
    r.pos.copy(w); r.yaw = yaw; r.susp.h = w.y; r.speed = 0; r.gear = 0; r.park = true; r.engine = true;
    delete r.drift; delete r.kick;
    if (state.inAuto === i) state.pos.copy(w);
  };
  state.raceWarp = { t0: state.simulationTime, at: serverNow() + Math.round(WARP_OUT * 1000), slot: null, seated: false, apply: move };
}
export function quitCircuitRace(state: GameState) {
  const run = state.circuitRace;
  if (!run?.me || run.closed) return;
  const mine = run.cars.find((k) => k.key === run.me);
  if (mine) { mine.out = true; mine.v = 0; }
  toLot(state, run);
}
export function closeCircuitResults(state: GameState) {
  const run = state.circuitRace;
  if (run && !run.closed) toLot(state, run);
}
/** When the race starts, any vehicle of yours inside the closed zone (it shouldn't be) is taken to the lot, and
 * you too if you're on foot in it. */
function clearZone(state: GameState, racer: number | null) {
  state.life.cars.forEach((c, i) => {
    if (i === racer || !onPad(c.x, c.z)) return;
    const [u, v] = toCirc(c.x, c.z);
    if (!inZone(u, v, 1)) return;
    const b = freeBay(state, i), w = circWorld(b.u, b.v), r = state.cars[i];
    c.x = w.x; c.y = w.y; c.z = w.z; c.yaw = b.yaw; c.park = true;
    if (r) { r.pos.copy(w); r.yaw = b.yaw; r.susp.h = w.y; r.speed = 0; r.gear = 0; r.park = true; }
    if (state.inAuto === i) state.pos.copy(w);
  });
}
let clearedFor = -1;
/** Every frame: starts, steps and ends the day's race (state.circuitRace). Joining is decided when the race is
 * first seen during its grid time: booked, on the circuit's grounds, with a car of your own. */
export function stepCircuitRace(state: GameState, dt: number) {
  const now = circuitRaceNow(state.elapsed);
  let run = state.circuitRace;
  if (run && (!now || now.day !== run.day)) {
    if (run.me && !run.closed) { finishFor(state, run); toLot(state, run); }
    state.circuitRace = run = null;
  }
  if (!now) return;
  if (!run) {
    // Only near the circuit (or booked for it) is a race run here at all.
    const booked = state.life.circuit.booked.some((b) => b.day === now.day);
    if (!booked && !onPad(state.pos.x, state.pos.z, 600)) return;
    let me: { key: string; name: string; model: string } | null = null, car = -1;
    if (now.phase === "grid") {
      const e = entryOf(state, now.day);
      if (e.ok) { car = e.car; me = { key: "me", name: state.account?.username ?? "You", model: state.life.cars[car]!.model }; }
      else if (e.why) toast(state, "Not in this race", "warn", e.why);
    } else if (booked && now.phase !== "done") toast(state, "You missed your race", "warn", "It started without you.");
    state.life.circuit.booked = state.life.circuit.booked.filter((b) => b.day !== now.day);
    const cars = gridCars(now.day, []);
    if (me) {
      // (You start in the back row: the last grid slot's NPC is left out.)
      const slot = playerSlot(0), g = gridSpot(slot), k = cars.find((c) => c.grid === slot)!;
      Object.assign(k, { key: me.key, name: me.name, npc: false, skill: 1, model: me.model });
      void g;
    }
    run = state.circuitRace = { day: now.day, phase: now.phase, t: now.t, cars, me: me ? "me" : null, car: null, go: goAt(now.at), closed: false, done: null };
    if (clearedFor !== now.day) { clearedFor = now.day; clearZone(state, me ? car : null); }
    if (me) {
      const slot = playerSlot(0), r = run;
      state.raceWarp = { t0: state.simulationTime, at: serverNow() + Math.round(WARP_OUT * 1000), slot: null, seated: false, apply: () => { placeCar(state, car, slot); r.car = car; } };
    }
  }
  run.phase = now.phase; run.t = now.t;
  const go = now.t - GRID - COUNT, simNow = state.elapsed;
  const mine = run.me ? run.cars.find((k) => k.key === run!.me) : null;
  if (mine && run.car !== null && !run.closed) {
    const c = state.cars[run.car];
    if (c) {
      if (go < 0) {
        const g = gridSpot(mine.grid), w = circWorld(g.u, g.v);
        c.pos.x = w.x; c.pos.z = w.z; c.speed = 0; c.yaw = yawOf(g.tu, g.tv); c.engine = true; c.gear = 3; c.park = false;
        if (state.inAuto !== run.car) { state.inAuto = run.car; c.seat = 0; c.act = null; }
      } else if (mine.finished === null) {
        const [u, v] = toCirc(c.pos.x, c.pos.z);
        followCar(mine, u, v, c.speed, simNow);
      }
    }
  }
  if (run.phase !== "done") stepRace(run.cars, go, dt, simNow);
  if (mine && run.car !== null && go > 0 && !run.closed) bumpMine(state, run);
  if (mine && !run.done && (mine.finished !== null || run.phase === "done")) finishFor(state, run);
}
function finishFor(state: GameState, run: CircuitRun) {
  if (run.done) return;
  const ord = order(run.cars), place = ord.findIndex((k) => k.key === run.me) + 1, prize = circuitPrize(place);
  const ms = (k: RaceCar | undefined) => (k?.finished != null ? Math.max(0, Math.round((k.finished - run.go) * 1000)) : null);
  const mineK = run.cars.find((k) => k.key === run.me), mine = ms(mineK);
  const c = state.life.circuit, before = c.best;
  if (mine !== null && (c.best === 0 || mine < c.best)) c.best = mine;
  run.done = { at: state.simulationTime, place, prize, top: ord.slice(0, 3).map((k) => ({ name: k.name, ms: ms(k) })), ms: mine, best: c.best, newBest: mine !== null && mine < (before || Infinity) };
  c.races += 1;
  if (place === 1) c.wins += 1;
  if (place <= 3) c.podiums += 1;
  if (prize > 0) { c.prize += prize; state.life.bank += prize; record(state.life, day(state), `Ridgeway Grand Prix: ${ordinal(place)} place`, prize); }
  gainXp(state.life, place <= 3 ? 80 : place <= 10 ? 40 : 20);
}
export const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
/** Your car and the NPCs' are solid to each other (pushed apart half each; the one behind gives its extra speed). */
function bumpMine(state: GameState, run: CircuitRun) {
  const c = state.cars[run.car!];
  if (!c) return;
  const R = 2.3;
  for (const k of run.cars) {
    if (!k.npc || k.out) continue;
    const pl = carPlace(k), w = circWorld(pl.u, pl.v);
    const dx = c.pos.x - w.x, dz = c.pos.z - w.z, d = Math.hypot(dx, dz);
    if (d > R || d < 1e-4) continue;
    const push = (R - d) / 2, nx = dx / d, nz = dz / d, p = pointAt(k.s);
    c.pos.x += nx * push; c.pos.z += nz * push;
    k.lat += (-nx * -p.tv + -nz * p.tu) * push;
    const ds = (-nx * p.tu + -nz * p.tv) * push;
    k.s = ((k.s + ds) % TRACK_LENGTH + TRACK_LENGTH) % TRACK_LENGTH; k.dist += ds;
    const behindMe = nx * p.tu + nz * p.tv < 0;
    if (behindMe && c.speed > k.v) { const m = (c.speed + k.v) / 2; c.speed = m - 0.3; k.v = m + 0.3; }
    else if (!behindMe && k.v > c.speed) { const m = (c.speed + k.v) / 2; k.v = m - 0.3; c.speed = m + 0.3; }
    k.kick += (Math.random() - 0.5) * 0.15;
  }
}
export function circuitPosition(run: CircuitRun) {
  const ord = order(run.cars), me = run.cars.find((k) => k.key === run.me);
  if (!me) return null;
  return { place: ord.indexOf(me) + 1, of: run.cars.length, lap: Math.min(LAPS, Math.max(1, Math.floor(me.dist / TRACK_LENGTH) + 1)) };
}
export function circuitCountdown(run: CircuitRun) {
  const c = run.t - GRID;
  if (c < 0 || c > COUNT + 1) return null;
  if (c < COUNT) return Math.max(1, 3 - Math.floor(c / (COUNT / 3)));
  return 0;
}
void START_S;
