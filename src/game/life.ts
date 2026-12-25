import { readEvents, readMail, readWork, type CalEvent, type Mail, type WorkJob, type WorkPlace } from "./work";
import { readCoCheck, readCowork, readWorkRec, type CoChat, type CoCheck, type WorkRec } from "./workTalk";
import { readHair, type Hair } from "./hair";
import { isPlusPiece, pieceByN } from "./clothes";
import { serverNow } from "@/lib/serverTime";
import { newMoonBond, readMoonBond, type MoonBond } from "./moon";
import { newKitchen, readKitchen, type Kitchen } from "./kitchen";
import { isTrunkThing, type TrunkThing } from "./vehicles/trunkThings";
import { BIKE_SPECS } from "./vehicles/bikeSpecs";
import { CAR_SPECS } from "./vehicles/carModel";
import { newInventory, readInventory, addItem, isItemKind, type Inventory, type ItemKind } from "./inventory";
import { type ApartmentHome } from "./apartments";
import { KART_PRICES } from "./karting";
import { CIRCUIT_PRICES } from "./circuit";
import { BAG_SLOTS, isSuitcase, isWearableBag, mallItem, type MallKind } from "./mallShop";
/** A Go Karts Club membership week (kartRace.ts MEMBER_DAYS). */
const KART_WEEK = 7;

// Life in the city (pure, testable): money in the bank, loans and credit, taxes and bills, experience and
// levels, skills, daily goals and the first-day guide, jobs' pay, and a home. The game state keeps one `Life`;
// the save keeps it whole.

/** Skills that grow by doing things. */
export const SKILLS = ["fitness", "driving", "work"] as const;
export type Skill = (typeof SKILLS)[number];
export const SKILL_NAMES: Record<Skill, string> = { fitness: "Fitness", driving: "Driving", work: "Work ethic" };

export type Txn = { day: number; label: string; amount: number };
export type Quest = { id: QuestId; goal: number; progress: number; done: boolean; reward: number };
export type QuestId = "eat" | "ride" | "earn" | "work" | "walk" | "atm" | "park";

/** Where the player lives: a small apartment on one floor of an apartment building, or nowhere. */
export type Home = ApartmentHome | null;

export type Life = {
  /** Money in the bank (cash is kept on the character, separately). */
  bank: number;
  /** What is owed to the bank, and when the next repayment falls due (game day). */
  loan: number;
  /** 300..850, as real credit scores: paying on time raises it, missing payments drops it. */
  credit: number;
  xp: number;
  skills: Record<Skill, number>;
  /** Today's goals (rolled each game day) and the day they belong to. */
  quests: Quest[];
  questDay: number;
  /** First-day guide: which step the new player is on (GUIDE.length = finished). */
  guide: number;
  /** Goals (goals.ts) done, and the ones that are today's (chosen at the start of each game day, `questDay`). */
  goalsDone: string[];
  goalsToday: string[];
  home: Home;
  /** The last game day bills were charged on. */
  billedDay: number;
  /** Food kept in the fridge at home (menu item names). */
  fridge: string[];
  /** Recent money movements, newest first. */
  ledger: Txn[];
  /** Totals for the profile and the leaderboard. */
  earned: number;
  jobsDone: number;
  /** Unpaid tickets (paid at the police station or in the Bank app; overdue ones go on the loan and the record). */
  fines: Fine[];
  /** Convictions: overdue fines; each one lowers what the bank will lend. */
  record: number;
  /** The health plan (a monthly premium; hospital care is free while it's on), the day it was started, and the
   * day its next month is charged. */
  insured: boolean;
  insuredDay: number;
  healthDue: number;
  /** The gym's monthly subscription: the day the next month is charged (null: not a member). */
  gymDue: number | null;
  /** The character's outfit colour and the bike's paint, once bought (null: as they came). */
  outfit: string | null;
  /** Clothes (clothes.ts piece numbers): everything owned (one entry a piece, repeats for more than one), and what's
   * worn now. */
  wardrobe: number[];
  /** The free starter outfit has been chosen (asked once, before the first game). */
  starter: boolean;
  /** The character's height (an index into bodyHeight HEIGHTS); null until chosen (asked with the starter outfit). */
  height: number | null;
  /** A guest's gender, as chosen with the starter outfit (account players' comes from their profile). */
  gender?: "female" | "male";
  wearing: number[];
  bikePaint: string | null;
  /** Your motorcycle's model (vehicles/bikeSpecs: "scooter" until another is bought at Bellmont Motors), and what's
   * still owed on it if it was financed. */
  bike: string;
  bikeLoan: CarLoan | null;
  /** The bike's key was left in it (got off with the engine running): whoever gets on takes it. */
  bikeKeyIn: boolean;
  /** The bike you're using now (life.bike's model) by id: "" is the first one (the scooter's key is plain "bikeKey"),
   *  bought ones have their own key (`bikeKey:<id>`). */
  bikeId: string;
  /** Every other motorcycle you own, parked where it was left. Walking up to one makes it the bike you use (the one
   *  you had is parked where it stands, in this list). */
  bikes: ParkedBike[];
  /** What's lying on your apartment's desk (put there from the inventory with Q at the desk), up to DESK_MAX. */
  desk: ItemKind[];
  /** Names of the vehicles keys handed to you by other players belong to (by key kind). */
  keyNames?: Record<string, string>;
  /** Bank gifts already given (GIFTS): a save that has fewer gets the missing ones once when it loads. */
  gifts: number;
  /** Bellmont Plus: weekly rewards given up to then (server ms) are in this life, or came before it (game/plus.ts). */
  plusAt: number;
  /** The Go Karts Club: membership, a ticket, your kart, booked races and what you've won. */
  kart: KartLife;
  /** The racing circuit (Ridgeway Racing Club): membership, tickets, booked races, results. */
  circuit: CircuitLife;
  /** Go Karts Club invite codes coworkers gave you and you haven't used (25% off a membership's first week). */
  kartCodes?: string[];
  /** The haircut from the salon (null: none yet). */
  hair: Hair | null;
  /** The last game day of a gym workout (one a day). */
  workoutDay: number;
  /** Nine slots, the phone always first — then the worn bag's slots, then the suitcase's (Bell Mall). */
  inventory: Inventory;
  /** Bell Mall: the backpack or purse worn (its `n` slots follow the nine), the suitcase in the left hand (its
   * slots follow those), the watch on the left wrist (mallShop ids). */
  bag: { id: string; n: number } | null;
  suitcase: { id: string; n: number } | null;
  watch: string | null;
  /** A backpack or purse carried in the right hand (not worn), with what's in it. */
  carried: { id: string; items: ItemKind[] } | null;
  /** Clothes hung in the apartment's closet (up to CLOSET_MAX): tops and bottoms. */
  closet: Clothing[];
  /** The apartment's kitchen: the pots, plates and the rest, what's cooking, what's on the table and in hand. */
  kitchen: Kitchen;
  /** How things stand with the moon (talked to at night). */
  moon: MoonBond;
  /** Apartment light switches as left, per floor key (`x:z#floor`): bedroom, bathroom, living, living2, lamp. A
   *  floor not listed has every light off. */
  aptLights: Record<string, AptLights>;
  /** Job applications: when each was sent (ms, real time) — accepted a game day (CYCLE) later — and the jobs got. */
  applied: Partial<Record<JobId, number>>;
  hired: JobId[];
  /** Jobs applied for at front desks (work.ts), the messages their hiring managers sent, and your own calendar
   *  events. */
  work: WorkJob[];
  mail: Mail[];
  events: CalEvent[];
  /** Being late (workTalk.ts): each workplace's strikes, firings and ban; the coworkers' chats; check-ins to come. */
  workRec: Partial<Record<WorkPlace, WorkRec>>;
  cowork: Partial<Record<WorkPlace, CoChat>>;
  coCheck: CoCheck[];
  /** The cars you own, where each was left (parked), locked or not, in Park or not. The car key (inventory
   *  "carKey") opens them. A save without this gets the Metro parked by the park and its key. */
  cars: OwnedCar[];
};
export type OwnedCar = { /** Set for cars bought at the dealership (their key is `carKey:<id>`). */ id?: string; /** In a Bellmont Plus colour: how it was painted before (it goes back to that when the membership ends). */ unplus?: string; /** Unpaid finance: `each` every 30 days, `left` payments, the next on day `due`. */ loan?: CarLoan; model: string; x: number; y: number; z: number; yaw: number; locked: boolean; park: boolean; /** What's in its boot (up to TRUNK_MAX). */ trunk?: TrunkThing[]; /** The key was left in it (got out with the engine running): whoever sits at the wheel takes it. */ keyIn?: boolean; /** Sank with someone in it: the door they swam out of stays open for good (seat index). */ flood?: number; /** Another player's car you hold the key of (rooms): its "uid~id"; never saved — its owner keeps it. */ from?: string; /** The club's kart you're racing in (no kart of your own): never saved, gone after the race. */ race?: boolean;
  /** A pickup's car trailer (bought with it, never taken off): its heading and whether its ramp is down. */ trailer?: { yaw: number; ramp: 0 | 1 };
  /** Carried on a trailer (its ramp up behind it): the truck (its id, "" for the first car), where it stands on the deck and which way it faces there. */ on?: { car: string; lx: number; lz: number; ryaw: number } };
/** A motorcycle of yours that isn't the one in use: where it stands and how it looks. */
export const DESK_MAX = 12;
export type ParkedBike = { id: string; model: string; paint: string | null; x: number; y: number; z: number; yaw: number; fallen?: boolean; side?: 1 | -1; keyIn?: boolean };
export const bikeKeyOf = (id: string): ItemKind => (id ? `bikeKey:${id}` : "bikeKey");
/** The vehicle a key belongs to, by name ("Metro", "Corsa 300"): your cars and bikes, else one handed to you by
 *  another player (life.keyNames); null for anything that isn't a vehicle key. */
export function keyVehicleName(life: Life, k: ItemKind | null | undefined): string | null {
  if (!k || !(k === "carKey" || k === "bikeKey" || k.startsWith("carKey:") || k.startsWith("bikeKey:"))) return null;
  const car = life.cars.find((c) => carKeyOf(c) === k);
  if (car) return CAR_SPECS.find((c) => c.id === car.model.split("@")[0])?.name ?? "Car";
  if (k === bikeKeyOf(life.bikeId)) return BIKE_SPECS.find((b) => b.id === life.bike)?.name ?? "Motorcycle";
  const bike = life.bikes.find((b) => bikeKeyOf(b.id) === k);
  if (bike) return BIKE_SPECS.find((b) => b.id === bike.model)?.name ?? "Motorcycle";
  return life.keyNames?.[k] ?? (k.startsWith("car") ? "Car" : "Motorcycle");
}
export function readBikes(v: unknown): ParkedBike[] {
  if (!Array.isArray(v)) return [];
  const ok = (n: unknown) => typeof n === "number" && Number.isFinite(n);
  return (v as ParkedBike[]).filter((b) => b && typeof b.id === "string" && typeof b.model === "string" && BIKE_SPECS.some((s) => s.id === b.model) && ok(b.x) && ok(b.y) && ok(b.z) && ok(b.yaw)).slice(0, 12)
    .map((b) => ({ id: b.id, model: b.model, paint: typeof b.paint === "string" && /^#[0-9a-f]{6}$/i.test(b.paint) ? b.paint : null, x: b.x, y: b.y, z: b.z, yaw: b.yaw, ...(b.fallen ? { fallen: true, side: b.side === -1 ? -1 as const : 1 as const } : {}), ...(b.keyIn ? { keyIn: true } : {}) }));
}
/** A car bought on finance: `each` every BILL_DAYS (from the bank), `left` payments to go, the next on day `due`. */
export type CarLoan = { each: number; left: number; due: number; name: string };
function readLoan(v: unknown): CarLoan | null {
  const l = v as Partial<CarLoan> | null, ok = (n: unknown) => typeof n === "number" && Number.isFinite(n);
  return l && typeof l === "object" && ok(l.each) && ok(l.left) && ok(l.due) && l.left! > 0 ? { each: l.each!, left: Math.round(l.left!), due: l.due!, name: typeof l.name === "string" ? l.name : "Motorcycle" } : null;
}
/** Where the first car (the Metro) is parked: the −x avenue's free kerb lane beside the park, facing +z. */
/** The key that opens and starts a car. */
export const carKeyOf = (c: OwnedCar | undefined): ItemKind => (c?.from ? `carKey:@${c.from}` : c?.id ? `carKey:${c.id}` : "carKey");
/**
 * Keys out in the world: a vehicle key that leaves its owner (handed to another player, put down on a room's shared
 * ground) carries the owner's account — `carKey:@<uid>~<id>` / `bikeKey:@<uid>~<id>` (id "" for the first car / the
 * first bike) — so it still opens that one vehicle and never someone else's first car. Back with its owner it's
 * the plain key again (localKey).
 */
export function worldKey(k: ItemKind, uid: string | null | undefined): ItemKind {
  if (!uid) return k;
  if (k === "carKey") return `carKey:@${uid}~`;
  if (k === "bikeKey") return `bikeKey:@${uid}~`;
  if (k.startsWith("carKey:") && !k.startsWith("carKey:@")) return `carKey:@${uid}~${k.slice(7)}`;
  if (k.startsWith("bikeKey:") && !k.startsWith("bikeKey:@")) return `bikeKey:@${uid}~${k.slice(8)}`;
  return k;
}
export function localKey(k: ItemKind, uid: string | null | undefined): ItemKind {
  const o = keyOwner(k);
  if (!o || !uid || o.uid !== uid) return k;
  return o.car ? (o.id ? `carKey:${o.id}` : "carKey") : (o.id ? `bikeKey:${o.id}` : "bikeKey");
}
/** Whose vehicle a key out in the world opens: { car, uid, id, gid "uid~id" }, or null for a plain (own) key. */
export function keyOwner(k: string | null | undefined): { car: boolean; uid: string; id: string; gid: string } | null {
  if (!k) return null;
  const car = k.startsWith("carKey:@"), bike = k.startsWith("bikeKey:@");
  if (!car && !bike) return null;
  const gid = k.slice(car ? 8 : 9), t = gid.indexOf("~");
  return t > 0 ? { car, uid: gid.slice(0, t), id: gid.slice(t + 1), gid } : null;
}
/** A car's id across a room: its owner's account and its own id ("" for the first car). */
export const carGid = (uid: string, c: OwnedCar) => c.from ?? `${uid}~${c.id ?? ""}`;
export const FIRST_CAR: OwnedCar = { model: "metro", x: -21.35, y: 0, z: 8, yaw: 0, locked: true, park: true };
export function readCars(v: unknown): OwnedCar[] | null {
  if (!Array.isArray(v)) return null;
  const ok = (n: unknown) => typeof n === "number" && Number.isFinite(n);
  return (v as OwnedCar[]).filter((c) => c && typeof c.model === "string" && ok(c.x) && ok(c.y) && ok(c.z) && ok(c.yaw)).slice(0, 12)
    .map((c) => {
      const l = c.loan, loan = l && ok(l.each) && ok(l.left) && ok(l.due) && l.left > 0 ? { each: l.each, left: Math.round(l.left), due: l.due, name: typeof l.name === "string" ? l.name : "Car" } : undefined;
      return { ...(typeof c.id === "string" && c.id ? { id: c.id } : {}), ...(loan ? { loan } : {}), model: c.model, x: c.x, y: c.y, z: c.z, yaw: c.yaw, locked: c.locked !== false, park: c.park !== false, trunk: Array.isArray(c.trunk) ? c.trunk.filter(isTrunkThing).slice(0, 10) : [], ...(c.keyIn === true ? { keyIn: true } : {}), ...(typeof c.unplus === "string" ? { unplus: c.unplus } : {}), ...(typeof c.flood === "number" && c.flood >= 0 && c.flood < 4 ? { flood: Math.round(c.flood) } : {}),
        ...(c.trailer && ok(c.trailer.yaw) ? { trailer: { yaw: c.trailer.yaw, ramp: c.trailer.ramp === 1 ? 1 as const : 0 as const } } : {}),
        ...(c.on && typeof c.on.car === "string" && ok(c.on.lx) && ok(c.on.lz) && ok(c.on.ryaw) ? { on: { car: c.on.car, lx: c.on.lx, lz: c.on.lz, ryaw: c.on.ryaw } } : {}) };
    });
}
export type Clothing = { name: string; part: "upper" | "lower"; color: string };
export const CLOSET_MAX = 10;
export type Fine = { day: number; reason: string; amount: number };

const withCarKey = (inv: Inventory) => { inv[1] = "carKey"; inv[2] = "bikeKey"; return inv; };
/** One-off bank gifts to every player (new lives start with them already counted in). */
const GIFTS = [{ label: "Gift from Bellmont City", amount: 1000 }];
/**
 * The Go Karts Club in a save: `member` (the last game day of the membership, 0 none), `ticket` (the day a ticket
 * was bought for: it lets you up the grandstand that day), `own` (your kart: colour index, number, its parking bay),
 * `booked` (race ids, with the calendar event each made), the races you've run, won, been on the podium in, what
 * you've won ($), and `board` (the regulars' wins since you came, for the best racer's poster).
 */
export type KartLife = { member: number; /** The membership renews by itself from the bank each week (until cancelled). */ renew: boolean; ticket: number; own: { color: number; num: number; bay: number } | null; /** `rent`: the track rented for that race (players only, no NPCs). */ booked: { id: string; ev: string; paid?: number; rent?: boolean; /** A private rented race's 4-character code (only those with it can join). */ code?: string }[]; /** Your best race time (ms, 3 laps), 0 = none yet. */ best: number; races: number; wins: number; podiums: number; prize: number; board: Record<string, number> };
export const newKartLife = (): KartLife => ({ member: 0, renew: false, ticket: 0, own: null, booked: [], best: 0, races: 0, wins: 0, podiums: 0, prize: 0, board: {} });
/**
 * The racing circuit in a save: `member` (the membership's last day, 0 none) and `renew` (renews itself weekly from
 * the bank), `ticket` (the day a grandstand ticket was bought for), `booked` (days whose afternoon race is booked;
 * `paid` what a non-member paid for it, refunded if cancelled), results (races, wins, podiums, prize money, best time
 * in ms over three laps).
 */
export type CircuitLife = { member: number; renew: boolean; ticket: number; booked: { day: number; paid?: number }[]; races: number; wins: number; podiums: number; prize: number; best: number; /** Valleystop: the best lap by its chronometer (ms, 0: none). */ lap: number };
export const newCircuitLife = (): CircuitLife => ({ member: 0, renew: false, ticket: 0, booked: [], races: 0, wins: 0, podiums: 0, prize: 0, best: 0, lap: 0 });
export function readCircuitLife(v: unknown): CircuitLife {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>, c = newCircuitLife();
  const n = (x: unknown, lo: number, hi: number) => (typeof x === "number" && Number.isFinite(x) ? Math.max(lo, Math.min(hi, Math.round(x))) : 0);
  c.member = n(o["member"], 0, 1e6); c.ticket = n(o["ticket"], 0, 1e6); c.races = n(o["races"], 0, 1e6); c.wins = n(o["wins"], 0, 1e6);
  c.podiums = n(o["podiums"], 0, 1e6); c.prize = n(o["prize"], 0, 1e9); c.best = n(o["best"], 0, 1e8); c.lap = n(o["lap"], 0, 1e8);
  c.renew = c.member > 0 && o["renew"] !== false;
  if (Array.isArray(o["booked"])) c.booked = (o["booked"] as unknown[]).flatMap((b) => {
    const r = b as { day?: unknown; paid?: unknown };
    return r && typeof r.day === "number" && Number.isFinite(r.day) ? [{ day: Math.round(r.day), ...(typeof r.paid === "number" && r.paid > 0 ? { paid: r.paid } : {}) }] : [];
  }).slice(0, 30);
  return c;
}
export function readKartLife(v: unknown): KartLife {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>, k = newKartLife();
  const n = (x: unknown, lo: number, hi: number) => (typeof x === "number" && Number.isFinite(x) ? Math.max(lo, Math.min(hi, Math.round(x))) : 0);
  k.member = n(o["member"], 0, 1e6); k.ticket = n(o["ticket"], 0, 1e6); k.races = n(o["races"], 0, 1e6); k.wins = n(o["wins"], 0, 1e6); k.podiums = n(o["podiums"], 0, 1e6); k.prize = n(o["prize"], 0, 1e8);
  k.renew = k.member > 0 && o["renew"] !== false;
  const own = o["own"] as Record<string, unknown> | null;
  if (own && typeof own === "object") k.own = { color: n(own["color"], 0, 11), num: n(own["num"], 0, 99), bay: n(own["bay"], 0, 9) };
  if (Array.isArray(o["booked"])) k.booked = (o["booked"] as unknown[]).filter((b): b is { id: string; ev: string } => !!b && typeof (b as { id?: unknown }).id === "string" && /^\d+:[0-2]$/.test((b as { id: string }).id)).map((b) => { const paid = (b as { paid?: unknown }).paid; return { id: b.id, ev: typeof b.ev === "string" ? b.ev : "", ...(typeof paid === "number" && paid > 0 ? { paid } : {}), ...((b as { rent?: unknown }).rent === true ? { rent: true } : {}), ...((b as { rent?: unknown }).rent === true && typeof (b as { code?: unknown }).code === "string" && /^[A-Z0-9]{4}$/.test(String((b as { code?: unknown }).code)) ? { code: String((b as { code?: unknown }).code) } : {}) }; }).slice(0, 30);
  k.best = n(o["best"], 0, 1e8);
  if (o["board"] && typeof o["board"] === "object") for (const [name, w] of Object.entries(o["board"] as Record<string, unknown>)) if (typeof w === "number" && name.length < 40) k.board[name] = n(w, 0, 1e6);
  return k;
}
export function newLife(day = 1): Life {
  return {
    bank: 1000, loan: 0, credit: 650, xp: 0, gifts: GIFTS.length, plusAt: serverNow(),
    skills: { fitness: 0, driving: 0, work: 0 }, goalsDone: [], goalsToday: [],
    quests: rollQuests(day), questDay: day, guide: 0, home: null, billedDay: day, fridge: [], ledger: [],
    earned: 0, jobsDone: 0, fines: [], record: 0, insured: false, insuredDay: 0, healthDue: 0, gymDue: null, outfit: null, wardrobe: [], starter: false, height: null, wearing: [], bikePaint: null, bike: "scooter", bikeLoan: null, bikeKeyIn: false, bikeId: "", bikes: [], desk: [], hair: null, workoutDay: 0, inventory: withCarKey(newInventory()), bag: null, suitcase: null, watch: null, carried: null, closet: [], kitchen: newKitchen(), moon: newMoonBond(), aptLights: {}, applied: {}, hired: [], work: [], mail: [], events: [], workRec: {}, cowork: {}, coCheck: [], cars: [{ ...FIRST_CAR }], kart: newKartLife(), circuit: newCircuitLife(),
  };
}

/** Reads a saved life defensively (unknown or broken fields fall back to a fresh one's). */
const ownedClothes = (v: Record<string, unknown>) => Array.isArray(v["wardrobe"]) ? (v["wardrobe"] as unknown[]).filter((n): n is number => typeof n === "number" && !!pieceByN(n)).slice(0, 400) : [];
const strings = (x: unknown) => Array.isArray(x) ? [...new Set(x.filter((s): s is string => typeof s === "string" && s.length < 40))].slice(0, 60) : [];
export function readLife(value: unknown, day = 1): Life {
  const base = newLife(day);
  if (!value || typeof value !== "object") return base;
  const v = value as Record<string, unknown>;
  const num = (k: string, lo: number, hi: number, d: number) => (typeof v[k] === "number" && Number.isFinite(v[k]) ? Math.max(lo, Math.min(hi, v[k] as number)) : d);
  const skills = { ...base.skills };
  if (v["skills"] && typeof v["skills"] === "object") for (const s of SKILLS) { const x = (v["skills"] as Record<string, unknown>)[s]; if (typeof x === "number" && Number.isFinite(x)) skills[s] = Math.max(0, x); }
  const home = v["home"] && typeof v["home"] === "object" ? (v["home"] as Home) : null;
  const quests = Array.isArray(v["quests"]) ? (v["quests"] as Quest[]).filter((q) => q && typeof q.id === "string" && typeof q.goal === "number") : base.quests;
  const life: Life = {
    bank: num("bank", 0, 1e9, base.bank), loan: num("loan", 0, 1e9, 0), credit: num("credit", 300, 850, base.credit), xp: num("xp", 0, 1e9, 0),
    skills, quests, questDay: num("questDay", 0, 1e9, day), guide: num("guide", 0, GUIDE.length, 0),
    goalsDone: strings(v["goalsDone"]), goalsToday: strings(v["goalsToday"]),
    // (Older saves' studios and lofts are gone: those players are between homes.)
    home: home && home.kind === "apartment" && typeof home.building === "string" && typeof home.floor === "number" && typeof home.nextRent === "number" && typeof home.weekly === "number" ? home : null,
    billedDay: num("billedDay", 0, 1e9, day),
    fridge: Array.isArray(v["fridge"]) ? (v["fridge"] as unknown[]).filter((x): x is string => typeof x === "string").map((x) => (x === "Lemon" ? "Kiwi" : x === "Lime" ? "Plum" : x)).slice(0, 24) : [],
    ledger: Array.isArray(v["ledger"]) ? (v["ledger"] as Txn[]).filter((t) => t && typeof t.amount === "number").slice(0, 30) : [],
    earned: num("earned", 0, 1e12, 0), jobsDone: num("jobsDone", 0, 1e9, 0),
    fines: Array.isArray(v["fines"]) ? (v["fines"] as Fine[]).filter((f) => f && typeof f.amount === "number" && typeof f.day === "number").slice(0, 20) : [],
    record: num("record", 0, 100, 0), insured: v["insured"] === true, insuredDay: num("insuredDay", 0, 1e9, day),
    // (Older saves paid the plan weekly: their next month starts from the next week's day.)
    healthDue: num("healthDue", 0, 1e9, v["insured"] === true ? Math.max(day + 1, num("insuredDay", 0, 1e9, day) + 7 * Math.ceil((day + 1 - num("insuredDay", 0, 1e9, day)) / 7)) : 0),
    gymDue: typeof v["gymDue"] === "number" && Number.isFinite(v["gymDue"]) ? v["gymDue"] : null,
    // (Outfit colours are gone: everyone is back to their own colour; clothes are worn over it.)
    outfit: null,
    wardrobe: ownedClothes(v),
    starter: v["starter"] === true,
    height: typeof v["height"] === "number" && Number.isInteger(v["height"]) && v["height"] >= 0 && v["height"] < 4 ? v["height"] : null,
    ...(v["gender"] === "female" || v["gender"] === "male" ? { gender: v["gender"] } : {}),
    // (Only what you own: something being tried on in a fitting room when the game closed is never kept.)
    wearing: Array.isArray(v["wearing"]) ? (v["wearing"] as unknown[]).filter((n): n is number => typeof n === "number" && !!pieceByN(n) && (ownedClothes(v).includes(n) || isPlusPiece(n))).slice(0, 12) : [],
    bikePaint: typeof v["bikePaint"] === "string" && /^#[0-9a-f]{6}$/i.test(v["bikePaint"]) ? v["bikePaint"] : null,
    hair: readHair(v["hair"]),
    bike: typeof v["bike"] === "string" && BIKE_SPECS.some((b) => b.id === v["bike"]) ? v["bike"] : "scooter",
    bikeLoan: readLoan(v["bikeLoan"]),
    bikeKeyIn: v["bikeKeyIn"] === true,
    bikeId: typeof v["bikeId"] === "string" ? v["bikeId"] : "",
    bikes: readBikes(v["bikes"]),
    desk: Array.isArray(v["desk"]) ? (v["desk"] as unknown[]).filter(isItemKind).slice(0, DESK_MAX) : [],
    ...(v["keyNames"] && typeof v["keyNames"] === "object" ? { keyNames: Object.fromEntries(Object.entries(v["keyNames"] as Record<string, unknown>).filter(([k, n]) => typeof n === "string" && k.length < 80).slice(0, 40)) as Record<string, string> } : {}),
    workoutDay: num("workoutDay", 0, 1e9, 0),
    ...(() => {
      // A worn bag's and a suitcase's slots are kept in the inventory after the nine.
      const rb = (x: unknown, ok: (k: MallKind) => boolean) => { const r = x as { id?: unknown } | null; const it = r && typeof r.id === "string" ? mallItem(r.id) : null; return it && ok(it.kind) ? { id: it.id, n: BAG_SLOTS[it.kind]! } : null; };
      const bag = rb(v["bag"], isWearableBag), suitcase = rb(v["suitcase"], isSuitcase);
      return { bag, suitcase, inventory: readInventory(v["inventory"], (bag?.n ?? 0) + (suitcase?.n ?? 0)) };
    })(),
    carried: (() => { const c = v["carried"] as { id?: unknown; items?: unknown } | null; const it = c && typeof c.id === "string" ? mallItem(c.id) : null; return it && isWearableBag(it.kind) ? { id: it.id, items: Array.isArray(c!.items) ? (c!.items as unknown[]).filter(isItemKind).slice(0, BAG_SLOTS[it.kind]!) : [] } : null; })(),
    watch: typeof v["watch"] === "string" && mallItem(v["watch"])?.kind === "watch" ? v["watch"] : null,
    closet: Array.isArray(v["closet"]) ? (v["closet"] as Clothing[]).filter((c) => c && typeof c.name === "string" && (c.part === "upper" || c.part === "lower") && typeof c.color === "string" && /^#[0-9a-f]{6}$/i.test(c.color)).slice(0, CLOSET_MAX) : [],
    kitchen: readKitchen(v["kitchen"]),
    moon: readMoonBond(v["moon"]),
    aptLights: readAptLights(v["aptLights"]),
    applied: v["applied"] && typeof v["applied"] === "object" ? Object.fromEntries(Object.entries(v["applied"] as Record<string, unknown>).filter(([k, t]) => k in JOBS && typeof t === "number")) as Partial<Record<JobId, number>> : {},
    hired: Array.isArray(v["hired"]) ? (v["hired"] as unknown[]).filter((j): j is JobId => typeof j === "string" && j in JOBS) : [],
    work: readWork(v["work"]), mail: readMail(v["mail"]), events: readEvents(v["events"]),
    workRec: readWorkRec(v["workRec"]), cowork: readCowork(v["cowork"]), coCheck: readCoCheck(v["coCheck"]),
    cars: readCars(v["cars"]) ?? [{ ...FIRST_CAR }],
    gifts: num("gifts", 0, GIFTS.length, 0), plusAt: num("plusAt", 0, 1e15, 0),
    kart: readKartLife(v["kart"]),
    circuit: readCircuitLife(v["circuit"]),
    kartCodes: Array.isArray(v["kartCodes"]) ? (v["kartCodes"] as unknown[]).filter((c): c is string => typeof c === "string" && /^[A-Z0-9]{4}$/.test(c)).slice(-20) : [],
  };
  // (Gifts this save hasn't had yet go into the bank, once.)
  for (; life.gifts < GIFTS.length; life.gifts++) { const g = GIFTS[life.gifts]!; life.bank += g.amount; record(life, day, g.label, g.amount); }
  // (A save from before cars: the Metro is waiting by the park, and its key goes in the second slot if it's free.)
  if (!Array.isArray(v["cars"]) && !life.inventory.includes("carKey")) addItem(life.inventory, "carKey", 1);
  // (A save from before bike keys: the key goes in a free slot.)
  if (typeof v["bikeKeyIn"] !== "boolean" && !life.inventory.includes("bikeKey")) addItem(life.inventory, "bikeKey", 1);
  return life;
}

const round = (n: number) => Math.round(n * 100) / 100;
export function record(life: Life, day: number, label: string, amount: number) {
  life.ledger.unshift({ day, label, amount: round(amount) });
  if (life.ledger.length > 30) life.ledger.length = 30;
}

// ---------- levels ----------
/** Experience needed to go from level n to n + 1 (gentle at first, steeper later). */
export const xpForLevel = (level: number) => 100 + (level - 1) * 60;
/** The level for a total of experience, and progress (0..1) toward the next. */
export function levelOf(xp: number) {
  let level = 1, left = xp;
  while (left >= xpForLevel(level)) { left -= xpForLevel(level); level++; }
  return { level, into: left, need: xpForLevel(level), progress: left / xpForLevel(level) };
}
/** Adds experience; returns the new level if it went up. */
export function gainXp(life: Life, amount: number): number | null {
  const before = levelOf(life.xp).level;
  life.xp += Math.max(0, Math.round(amount));
  const after = levelOf(life.xp).level;
  return after > before ? after : null;
}
export const skillLevel = (points: number) => Math.min(10, Math.floor(Math.sqrt(points / 25)));
export function gainSkill(life: Life, skill: Skill, points: number): number | null {
  const before = skillLevel(life.skills[skill]);
  life.skills[skill] += points;
  const after = skillLevel(life.skills[skill]);
  return after > before ? after : null;
}

// ---------- pay, taxes ----------
export const INCOME_TAX = 0.1;
/** Gross pay for a job, with the work-skill bonus (up to +50%), and what is kept after tax. */
export function payslip(base: number, workSkill: number) {
  const gross = round(base * (1 + skillLevel(workSkill) * 0.05));
  const tax = round(gross * INCOME_TAX);
  return { gross, tax, net: round(gross - tax) };
}

// ---------- the bank ----------
/** How much the bank will lend: grows with credit score and level. */
export function loanLimit(life: Life) {
  const { level } = levelOf(life.xp);
  // A criminal record costs $200 of borrowing each.
  return Math.max(0, Math.round(((life.credit - 500) * 8 + level * 150 - life.record * 200) / 50) * 50);
}
export const LOAN_RATE = 0.02; // per game day
export const SAVINGS_RATE = 0.002; // per game day

export function deposit(life: Life, cash: number, amount: number, day: number) {
  const a = round(Math.min(amount, cash));
  if (a <= 0) return { ok: false as const, cash };
  life.bank = round(life.bank + a); record(life, day, "Cash deposit", a);
  return { ok: true as const, cash: round(cash - a) };
}
export function withdraw(life: Life, cash: number, amount: number, day: number) {
  const a = round(Math.min(amount, life.bank));
  if (a <= 0) return { ok: false as const, cash };
  life.bank = round(life.bank - a); record(life, day, "Cash withdrawal", -a);
  return { ok: true as const, cash: round(cash + a) };
}
export function borrow(life: Life, amount: number, day: number) {
  const a = Math.min(amount, loanLimit(life) - life.loan);
  if (a <= 0) return false;
  life.loan = round(life.loan + a); life.bank = round(life.bank + a); record(life, day, "Loan", a);
  return true;
}
export function repay(life: Life, amount: number, day: number) {
  const a = round(Math.min(amount, life.loan, life.bank));
  if (a <= 0) return false;
  life.loan = round(life.loan - a); life.bank = round(life.bank - a); record(life, day, "Loan repayment", -a);
  life.credit = Math.min(850, life.credit + Math.ceil(a / 100));
  return true;
}

// ---------- homes and bills ----------
/** What renting is called (one kind of home for now). */
export const HOME_NAME = "Small apartment";
/** Rent is charged every RENT_DAYS days (the first ones when renting). */
export const RENT_DAYS = 30;

/** Each new game day (at 6 am): rent, the health plan and the gym (every 30 days) and loan interest come out of
 * the bank, savings earn interest. (No phone or utility bills.) */
export function dailyBills(life: Life, day: number) {
  const lines: Txn[] = [];
  for (let d = life.billedDay + 1; d <= day; d++) {
    const interest = round(life.bank * SAVINGS_RATE);
    if (interest > 0) { life.bank = round(life.bank + interest); lines.push({ day: d, label: "Savings interest", amount: interest }); }
    const charges: [string, number][] = [];
    // The health plan's month and the gym's, on their due days (the first month is paid when signing up; paying
    // ahead in the Bills app moves the day on).
    if (life.insured && d >= life.healthDue) { charges.push(["Health plan (month)", HEALTH_PLAN]); life.healthDue += BILL_DAYS; }
    if (life.gymDue !== null && d >= life.gymDue) {
      // (The gym isn't put on the loan: without the money the membership just ends.)
      if (life.bank >= GYM_PRICE) { life.bank = round(life.bank - GYM_PRICE); lines.push({ day: d, label: "Gym membership (month)", amount: -GYM_PRICE }); life.gymDue += BILL_DAYS; }
      else { life.gymDue = null; lines.push({ day: d, label: "Gym membership ended (unpaid)", amount: 0 }); }
    }
    // The Go Karts Club's membership renews itself each week from the bank, like the rent; without the money it ends.
    const kart = life.kart;
    // (A membership that ran out before — an older save — doesn't come back by itself.)
    if (kart && kart.renew && d > kart.member + 1) kart.renew = false;
    if (kart && kart.renew && kart.member > 0 && d > kart.member) {
      const fee = KART_PRICES.membership;
      if (life.bank >= fee) { life.bank = round(life.bank - fee); lines.push({ day: d, label: "Go Karts Club membership (week)", amount: -fee }); kart.member += KART_WEEK; }
      else { kart.renew = false; lines.push({ day: d, label: "Go Karts Club membership ended (unpaid)", amount: 0 }); }
    }
    // The racing circuit's membership, the same way (weekly, from the bank).
    const circ = life.circuit;
    if (circ && circ.renew && d > circ.member + 1) circ.renew = false;
    if (circ && circ.renew && circ.member > 0 && d > circ.member) {
      const fee = CIRCUIT_PRICES.membership;
      if (life.bank >= fee) { life.bank = round(life.bank - fee); lines.push({ day: d, label: "Ridgeway Racing Club membership (week)", amount: -fee }); circ.member += KART_WEEK; }
      else { circ.renew = false; lines.push({ day: d, label: "Ridgeway Racing Club membership ended (unpaid)", amount: 0 }); }
    }
    // The rent, every 30 days (the first when moving in) — from the bank only: if it can't be paid, you're
    // evicted, and everything in the apartment (the fridge's food, the kitchen, the closet) is lost.
    if (life.home && d >= life.home.nextRent) {
      const rent = life.home.weekly, floor = life.home.floor;
      if (life.bank >= rent) { life.bank = round(life.bank - rent); lines.push({ day: d, label: `Rent (30 days, floor ${floor})`, amount: -rent }); life.home.nextRent += RENT_DAYS; life.home.paid = (life.home.paid ?? 0) + 1; life.credit = Math.min(850, life.credit + 1); }
      else { evict(life); lines.push({ day: d, label: `Evicted: rent unpaid (floor ${floor})`, amount: 0 }); life.credit = Math.max(300, life.credit - 40); }
    }
    // Cars bought on finance: a payment every BILL_DAYS until it's paid off.
    for (const c of life.cars) if (c.loan && d >= c.loan.due) {
      charges.push([`Car payment (${c.loan.name})`, c.loan.each]);
      c.loan.left -= 1; c.loan.due += BILL_DAYS;
      if (c.loan.left <= 0) delete c.loan;
    }
    if (life.bikeLoan && d >= life.bikeLoan.due) {
      charges.push([`Motorcycle payment (${life.bikeLoan.name})`, life.bikeLoan.each]);
      life.bikeLoan.left -= 1; life.bikeLoan.due += BILL_DAYS;
      if (life.bikeLoan.left <= 0) life.bikeLoan = null;
    }
    if (life.loan > 0) charges.push(["Loan interest", round(life.loan * LOAN_RATE)]);
    for (const [label, amount] of charges) {
      if (life.bank >= amount) { life.bank = round(life.bank - amount); lines.push({ day: d, label, amount: -amount }); life.credit = Math.min(850, life.credit + 1); }
      else {
        // Not enough in the bank: what's there is taken and the rest goes on the loan (which gathers interest
        // every day), and the credit score suffers.
        const part = Math.max(0, round(life.bank)), rest = round(amount - part);
        if (part > 0) { life.bank = 0; lines.push({ day: d, label, amount: -part }); }
        life.loan = round(life.loan + rest); lines.push({ day: d, label: `${label} (unpaid, added to loan)`, amount: 0 }); life.credit = Math.max(300, life.credit - 15);
      }
    }
  }
  // Tickets left unpaid FINE_DAYS days go on the loan with a 25% surcharge, and on the record.
  const overdue = life.fines.filter((f) => day - f.day >= FINE_DAYS);
  if (overdue.length) {
    const owed = round(overdue.reduce((a, f) => a + f.amount, 0) * 1.25);
    life.fines = life.fines.filter((f) => day - f.day < FINE_DAYS);
    life.loan = round(life.loan + owed); life.record += overdue.length; life.credit = Math.max(300, life.credit - 40 * overdue.length);
    lines.push({ day, label: `Overdue fines (+25%, added to loan)`, amount: 0 });
  }
  life.billedDay = Math.max(life.billedDay, day);
  // (Oldest first, so the newest ends on top and it's the oldest that drop off the end.)
  for (const l of lines) life.ledger.unshift(l);
  if (life.ledger.length > 30) life.ledger.length = 30;
  return lines;
}
/** The health plan's monthly premium, and how many days a ticket can wait before it goes on the record. */
export const HEALTH_PLAN = 45;
/** Subscriptions and rent come round every BILL_DAYS; the gym's membership costs GYM_PRICE a month. */
export const BILL_DAYS = 30;
export const GYM_PRICE = 20;

// ---------- the Bills app ----------
export type BillId = "rent" | "health" | "gym";
export type Bill = { id: BillId; amount: number; /** Days until it's charged next. */ days: number };
/** Every bill that comes round: the rent, the health plan, the gym membership (only those on). */
export function bills(life: Life, day: number): Bill[] {
  const out: Bill[] = [];
  if (life.home) out.push({ id: "rent", amount: life.home.weekly, days: life.home.nextRent - day });
  if (life.insured) out.push({ id: "health", amount: HEALTH_PLAN, days: life.healthDue - day });
  if (life.gymDue !== null) out.push({ id: "gym", amount: GYM_PRICE, days: life.gymDue - day });
  return out;
}
/** A bill can be paid a month ahead once: only while it's due within BILL_DAYS − 1 days (29 or fewer). */
export const canPayAhead = (b: Bill) => b.days <= BILL_DAYS - 1;
/** Pays a month ahead (the money already taken): the due day moves on BILL_DAYS. */
export function payAhead(life: Life, id: BillId) {
  if (id === "rent" && life.home) { life.home.nextRent += BILL_DAYS; life.home.paid = (life.home.paid ?? 0) + 1; }
  else if (id === "health" && life.insured) life.healthDue += BILL_DAYS;
  else if (id === "gym" && life.gymDue !== null) life.gymDue += BILL_DAYS;
}
/** Pays one car payment now (the money already taken): the next one is BILL_DAYS later, one fewer to go. */
export function payCarAhead(life: Life, index: number) {
  const c = life.cars[index];
  if (!c?.loan) return;
  c.loan.left -= 1; c.loan.due += BILL_DAYS;
  if (c.loan.left <= 0) delete c.loan;
}
/**
 * Buying a car at the dealership: paid in full (`finance` false) or financed (the first
 * payment now, the rest every BILL_DAYS from the bank). The car is added where it's waiting with its own key in the
 * inventory. "money" when it can't be paid, "full" when there's no room for the key.
 */
export function buyCar(life: Life, cash: number, day: number, car: { model: string; name: string; price: number; x: number; z: number; yaw: number; trailer?: boolean }, finance: { n: number; each: number } | null, id: string): { result: "ok" | "money" | "full"; cash: number } {
  if (!life.inventory.some((k, i) => i > 0 && k === null)) return { result: "full", cash };
  const now = finance ? finance.each : car.price;
  const paid = spend(life, cash, now, day, finance ? `${car.name}: first payment` : car.name);
  if (!paid.ok) return { result: "money", cash };
  const owned: OwnedCar = { id, model: car.model, x: car.x, y: 0.15, z: car.z, yaw: car.yaw, locked: true, park: true, trunk: [], ...(car.trailer ? { trailer: { yaw: car.yaw, ramp: 0 as const } } : {}) };
  if (finance && finance.n > 1) owned.loan = { each: finance.each, left: finance.n - 1, due: day + BILL_DAYS, name: car.name };
  life.cars.push(owned);
  return { result: "ok", cash: paid.cash };
}
/**
 * Buying a motorcycle, paid in full or financed like a car: it becomes the bike you use, with its own key, and the one
 * you had is parked (`old`: where it stands) in life.bikes — nothing you own ever goes away.
 */
export function buyBike(life: Life, cash: number, day: number, bike: { id: string; name: string; price: number }, finance: { n: number; each: number } | null, id: string, old: Omit<ParkedBike, "id" | "model" | "paint" | "keyIn">): { result: "ok" | "money" | "owed" | "full"; cash: number } {
  if (life.bikeLoan) return { result: "owed", cash };
  if (!life.inventory.some((k, i) => i > 0 && k === null)) return { result: "full", cash };
  const paid = spend(life, cash, finance ? finance.each : bike.price, day, finance ? `${bike.name}: first payment` : bike.name);
  if (!paid.ok) return { result: "money", cash };
  life.bikes.push({ id: life.bikeId, model: life.bike, paint: life.bikePaint, ...old, ...(life.bikeKeyIn ? { keyIn: true } : {}) });
  life.bikeId = id; life.bikePaint = null; life.bikeKeyIn = false;
  addItem(life.inventory, bikeKeyOf(id));
  life.bike = bike.id;
  life.bikeLoan = finance && finance.n > 1 ? { each: finance.each, left: finance.n - 1, due: day + BILL_DAYS, name: bike.name } : null;
  return { result: "ok", cash: paid.cash };
}
export function payBikeAhead(life: Life) {
  const l = life.bikeLoan; if (!l) return;
  l.left -= 1; l.due += BILL_DAYS;
  if (l.left <= 0) life.bikeLoan = null;
}
export const FINE_DAYS = 3;

// ---------- law ----------
export function addFine(life: Life, day: number, reason: string, amount: number) {
  life.fines.unshift({ day, reason, amount: round(amount) });
  if (life.fines.length > 20) life.fines.length = 20;
}
export const finesOwed = (life: Life) => round(life.fines.reduce((a, f) => a + f.amount, 0));
/** Pays every ticket (like any purchase: see spend), if there's enough. */
export function payFines(life: Life, cash: number, day: number): { ok: boolean; cash: number } {
  const owed = finesOwed(life);
  if (owed <= 0) return { ok: false, cash };
  const paid = spend(life, cash, owed, day, `Fines paid (${life.fines.length})`);
  if (paid.ok) life.fines = [];
  return paid;
}

// ---------- spending ----------
/**
 * How every purchase is paid. What the cash on you covers whole is paid in cash. Anything bigger goes on the bank card and the
 * cash isn't touched; only when the bank can't cover it all is everything in the bank taken and the rest made up in
 * cash (never the other way round). False, with nothing taken, if both together aren't enough.
 */
export function spend(life: Life, cash: number, amount: number, day: number, label: string): { ok: boolean; cash: number } {
  if (cash + life.bank < amount - 1e-9) return { ok: false, cash };
  const fromBank = cash >= amount - 1e-9 ? 0 : Math.min(life.bank, amount), fromCash = round(amount - fromBank);
  if (fromBank > 0) { life.bank = round(life.bank - fromBank); record(life, day, `${label} (card)`, -fromBank); }
  return { ok: true, cash: Math.max(0, round(cash - fromCash)) };
}

/**
 * Renting a small apartment on `floor` of a building: the first 30 days are paid now, the
 * key goes in the inventory, and the rent comes out of the bank every RENT_DAYS from then. Moving here moves out of
 * any other place. "money" when it can't be paid, "full" when there's no room for the key; nothing changes then.
 */
export function rentApartment(life: Life, cash: number, building: string, floor: number, weekly: number, day: number): { result: "ok" | "money" | "full"; cash: number } {
  if (!life.inventory.includes("key") && !life.inventory.some((k, i) => i > 0 && k === null)) return { result: "full", cash };
  const paid = spend(life, cash, weekly, day, `${HOME_NAME}, floor ${floor}: first 30 days`);
  if (!paid.ok) return { result: "money", cash };
  if (life.home) moveOut(life, day);
  if (!life.inventory.includes("key")) addItem(life.inventory, "key");
  life.home = { kind: "apartment", building, floor, since: day, nextRent: day + RENT_DAYS, weekly, paid: 1 };
  return { result: "ok", cash: paid.cash };
}
/** Moving out is only possible once a rent has been paid (always, but for homes rented when the first week was free). */
export const canMoveOut = (life: Life) => !!life.home && (life.home.paid ?? 0) >= 1;
/** Evicted (rent not paid): the key is taken, and everything left in the apartment is lost — the fridge, every
 * pot, plate and cup, what was cooking or on the table, the clothes in the closet. */
export function evict(life: Life) {
  life.home = null; life.fridge = []; life.kitchen = newKitchen(); life.closet = [];
  const k = life.inventory.indexOf("key");
  if (k > 0) life.inventory[k] = null;
}
/** Moving out: the key is handed back and the fridge is cleared. */
export function moveOut(life: Life, day: number) {
  if (!life.home || !canMoveOut(life)) return;
  record(life, day, `Moved out of floor ${life.home.floor}`, 0);
  life.home = null; life.fridge = [];
  const k = life.inventory.indexOf("key");
  if (k > 0) life.inventory[k] = null;
}

// ---------- daily goals ----------
const QUEST_POOL: Omit<Quest, "progress" | "done">[] = [
  { id: "eat", goal: 2, reward: 15 }, { id: "work", goal: 2, reward: 30 }, { id: "walk", goal: 600, reward: 15 }, { id: "park", goal: 1, reward: 10 },
];
export const QUEST_TEXT: Record<QuestId, (q: Quest) => string> = {
  eat: (q) => `Eat or drink ${q.goal} things`,
  ride: (q) => `Ride a bike ${q.goal / 1000} km`,
  earn: (q) => `Earn $${q.goal} from work`,
  work: (q) => `Finish ${q.goal} jobs`,
  walk: (q) => `Walk ${q.goal} m`,
  atm: () => "Use an ATM",
  park: () => "Sit on a bench in the park",
};
/** Three goals for a game day, the same for everyone on that day. */
export function rollQuests(day: number): Quest[] {
  let s = (day * 2654435761) >>> 0;
  const rand = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const pool = [...QUEST_POOL], out: Quest[] = [];
  while (out.length < 3 && pool.length) { const q = pool.splice(Math.floor(rand() * pool.length), 1)[0]!; out.push({ ...q, progress: 0, done: false }); }
  return out;
}
/** Moves a goal along; returns the goals finished by this step (their reward is paid by the caller). */
export function progressQuest(life: Life, id: QuestId, amount: number): Quest[] {
  const finished: Quest[] = [];
  for (const q of life.quests) {
    if (q.id !== id || q.done) continue;
    q.progress = Math.min(q.goal, q.progress + amount);
    if (q.progress >= q.goal) { q.done = true; finished.push(q); }
  }
  return finished;
}

// ---------- the first-day guide ----------
export const GUIDE = [
  { text: "Take out your phone (1, or from the inventory)", hint: "Everything you own and can do is in it." },
  { text: "Take cash out at an ATM (marked on the map)", hint: "Walk up to one and press E." },
  { text: "Buy something to eat at a restaurant", hint: "Restaurants face the park." },
  { text: "Do a job from the Jobs app", hint: "Playing music in the park needs no application; apply for the others." },
  { text: "Rent an apartment at an apartment building's reception", hint: "Choose a floor; the first 30 days are paid when you rent. Find them on the Map." },
] as const;

// ---------- jobs ----------
export type JobId = "courier" | "delivery" | "busker";
export const JOBS: Record<JobId, { name: string; code: string; blurb: string; base: number; minLevel: number; needsBike?: boolean }> = {
  courier: { name: "Courier gig", code: "J14", blurb: "Pick up a parcel and walk it to the address. Paid by distance.", base: 14, minLevel: 1 },
  delivery: { name: "Bike delivery", code: "J2", blurb: "Collect a take-out order at a restaurant and ride it to the customer. Tips for speed.", base: 24, minLevel: 2, needsBike: true },
  busker: { name: "Street performer", code: "J13", blurb: "Play music at the park's spot; people walking past drop tips.", base: 0, minLevel: 1 },
};
/** Pay for carrying something `metres` in `seconds` (a tip for beating the expected time). */
export function deliveryPay(job: JobId, metres: number, seconds: number) {
  const base = JOBS[job].base + metres * (job === "delivery" ? 0.06 : 0.05);
  const expected = metres / (job === "delivery" ? 6 : 1.6) + 20;
  const tip = seconds < expected ? Math.min(base * 0.5, (expected - seconds) * 0.2) : 0;
  return { base: round(base), tip: round(tip) };
}

// ---------- applying for jobs ----------
/** Jobs anyone can just do (playing music in the park); the others are applied for and start a game day later. */
export const OPEN_JOBS: readonly JobId[] = ["busker"];
export type JobStatus = "open" | "hired" | "pending" | "none";
export function jobStatus(life: Life, id: JobId): JobStatus {
  if (OPEN_JOBS.includes(id)) return "open";
  if (life.hired.includes(id)) return "hired";
  return life.applied[id] !== undefined ? "pending" : "none";
}
export function applyForJob(life: Life, id: JobId, now: number) { if (jobStatus(life, id) === "none") life.applied[id] = now; }
/** Applications a game day old (`wait` ms) are accepted: returns the jobs just got. */
export function settleApplications(life: Life, now: number, wait: number): JobId[] {
  const got: JobId[] = [];
  for (const [id, at] of Object.entries(life.applied) as [JobId, number][]) {
    if (now - at >= wait) { delete life.applied[id]; if (!life.hired.includes(id)) { life.hired.push(id); got.push(id); } }
  }
  return got;
}

export type AptLights = { bedroom: boolean; bathroom: boolean; living: boolean; living2: boolean; lamp: boolean };
export const LIGHTS_OFF = (): AptLights => ({ bedroom: false, bathroom: false, living: false, living2: false, lamp: false });
function readAptLights(v: unknown): Record<string, AptLights> {
  const out: Record<string, AptLights> = {};
  if (!v || typeof v !== "object") return out;
  for (const [k, x] of Object.entries(v as Record<string, unknown>).slice(0, 200)) {
    if (!x || typeof x !== "object") continue;
    const o = x as Record<string, unknown>, l = LIGHTS_OFF();
    for (const n of Object.keys(l) as (keyof AptLights)[]) l[n] = o[n] === true;
    out[k] = l;
  }
  return out;
}
