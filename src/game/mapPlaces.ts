import { CIRCUIT, ENTRANCE } from "./circuit";
// Everything the phone's Map app shows (pure): every place in the city — restaurants, shops, the apartment
// buildings, parking, ATMs, parks, the busking spot — and out of town the river's bridge, each with its colour,
// icon, the group it's listed under in "Find a place", and a street address.
import { BRIDGE_X, HALF, MAIN_ROAD_CENTER, PARKING_LOTS, RESTAURANTS, WORLD_HALF, generateCity, isAvenue, streetCenter, type Building, type City } from "./config";
import { ATMS, BUSK_SPOT, doorOf } from "./places";
import { SHOPS } from "./shops";
import { outOfTown } from "./route";
import { KART_CLUB } from "./karting";

export type PlaceIcon = "food" | "cart" | "shirt" | "bike" | "gym" | "hospital" | "police" | "salon" | "car" | "building" | "parking" | "atm" | "music" | "park" | "bridge" | "home" | "pin" | "kart";
export type Place = {
  id: string;
  /** The heading it's listed under (places with the same group share a row that drops down their list). */
  group: string;
  name: string;
  /** What it is, in a few words. */
  kind: string;
  icon: PlaceIcon;
  color: string;
  /** Where routes go (a door on the sidewalk, a lot's middle…). */
  x: number; z: number;
  address: string;
  /** Opening hours, when it has some (24 h clock). */
  hours?: { opens: number; closes: number };
};

// ---- street names ----
// Streets running north–south (constant x) are avenues with names; those running east–west (constant z) are
// numbered streets from the north. The four wide avenues round the park are the Park avenues, the outermost
// street all round is the Ring Road.
const AVENUE_NAMES = ["Juniper", "Willow", "Aspen", "Hazel", "Linden", "Magnolia", "Chestnut", "Sycamore", "Laurel", "Cypress", "Alder", "Rowan", "Spruce", "Hawthorn", "Poplar", "Holly", "Acacia", "Beech", "Cedar", "Maple", "Oak", "Elm"];
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
/** Street k (streetCenter(k), k from −HALF−1 to HALF) running along `axis` ("x": along x, at z = its centre). */
export function streetName(axis: "x" | "z", k: number) {
  if (k === -HALF - 1 || k === HALF) return "Ring Road";
  const c = streetCenter(k);
  if (isAvenue(c)) return axis === "z" ? (c > 0 ? "East Park Avenue" : "West Park Avenue") : (c > 0 ? "South Park Avenue" : "North Park Avenue");
  const i = k + HALF + 1;
  return axis === "z" ? `${AVENUE_NAMES[i % AVENUE_NAMES.length]} Avenue` : `${ordinal(i)} Street`;
}
/** The nearest street to a point: which one, and how far along it. */
function nearestStreetLine(x: number, z: number) {
  let best = { axis: "x" as "x" | "z", k: 0, off: Infinity, along: 0 };
  for (let k = -HALF - 1; k <= HALF; k++) {
    const c = streetCenter(k);
    if (Math.abs(z - c) < Math.abs(best.off)) best = { axis: "x", k, off: z - c, along: x };
    if (Math.abs(x - c) < Math.abs(best.off)) best = { axis: "z", k, off: x - c, along: z };
  }
  return best;
}
const ROAD_NAME: Record<string, string> = { "x1": "East Country Road", "x-1": "West Country Road", "z1": "South Country Road", "z-1": "North Country Road" };
/** A street address for a point: "214 Maple Avenue" (odd numbers on one side, even on the other); out of town the
 * country road and how far out it is. */
export function addressOf(x: number, z: number) {
  if (outOfTown(x, z)) {
    const ax = Math.abs(x) >= Math.abs(z) ? "x" : "z", t = ax === "x" ? x : z;
    const km = (Math.abs(t) - WORLD_HALF) / 1000;
    return `${ROAD_NAME[`${ax}${t > 0 ? 1 : -1}`]}, km ${km.toFixed(1)}`;
  }
  const s = nearestStreetLine(x, z);
  const n = 2 * Math.max(1, Math.round((s.along + WORLD_HALF) * 0.45)) + (s.off > 0 ? 0 : 1);
  return `${n} ${streetName(s.axis, s.k)}`;
}

const SHOP_ICON: Record<string, PlaceIcon> = { grocery: "cart", clothing: "shirt", bikes: "bike", gym: "gym", hospital: "hospital", police: "police", salon: "salon", dealer: "car", apartments: "building" };
const SHOP_KIND: Record<string, string> = { grocery: "Grocery store", clothing: "Clothing store", bikes: "Bike shop", gym: "Gym", hospital: "Hospital", police: "Police station", salon: "Hair salon", dealer: "Car dealership", apartments: "Apartments" };
export const PLACE_COLOR = { food: "#ff9f43", parking: "#1f6fd1", atm: "#2bb3a3", music: "#e2b93b", park: "#3f9a4a", bridge: "#5b7f9e", home: "#ffffff", kart: "#e23b2e" };

let cache: { seed: number; city: City; places: Place[] } | null = null;
/** The whole city (every block) and every place in it, worked out once per world. */
export function mapWorld(seed: number) {
  if (cache?.seed === seed) return cache;
  const city = generateCity(seed, 0, 0, HALF);
  const places: Place[] = [];
  const add = (p: Omit<Place, "address"> & { address?: string }) => places.push({ ...p, address: p.address ?? addressOf(p.x, p.z) });
  for (const b of city.buildings) {
    if (b.restaurant) {
      const r = RESTAURANTS[b.restaurant], d = doorOf(b);
      add({ id: `r:${b.x}:${b.z}`, group: r.name, name: r.name, kind: "Restaurant", icon: "food", color: PLACE_COLOR.food, x: d.x, z: d.z, ...(r.opens === 0 && r.closes === 24 ? {} : { hours: { opens: r.opens, closes: r.closes } }) });
    } else if (b.venue) {
      const s = SHOPS[b.venue], d = doorOf(b);
      add({ id: `v:${b.x}:${b.z}`, group: s.name, name: s.name, kind: SHOP_KIND[b.venue] ?? s.blurb, icon: SHOP_ICON[b.venue] ?? "building", color: s.color === "#ffffff" ? "#d62f3a" : s.color, x: d.x, z: d.z, ...(b.venue === "grocery" ? { hours: { opens: 6, closes: 23 } } : {}) });
    }
  }
  PARKING_LOTS.forEach((l, i) => add({ id: `p:${i}`, group: "Free parking", name: "Free parking", kind: "Parking lot · 10 spaces", icon: "parking", color: PLACE_COLOR.parking, x: (l.x0 + l.x1) / 2, z: (l.z0 + l.z1) / 2 }));
  ATMS.forEach((a, i) => add({ id: `a:${i}`, group: "ATM", name: "ATM", kind: "Cash machine", icon: "atm", color: PLACE_COLOR.atm, x: a.x, z: a.z }));
  add({ id: "busk", group: "Busking spot", name: "Busking spot", kind: "Play music for tips", icon: "music", color: PLACE_COLOR.music, x: BUSK_SPOT.x, z: BUSK_SPOT.z });
  for (const b of city.blocks) {
    if (!b.park) continue;
    const centre = Math.abs(b.x) < 1 && Math.abs(b.z) < 1;
    add({ id: `k:${b.x}:${b.z}`, group: "Parks", name: centre ? "Central Park" : `${addressOf(b.x, b.z).replace(/^\d+ /, "").replace(/ (Street|Avenue|Road)$/, "")} Green`, kind: centre ? "Park · the obelisk" : "Park", icon: "park", color: PLACE_COLOR.park, x: b.x, z: b.z });
  }
  add({ id: "karts", group: "Go Karts Club", name: "Go Karts Club", kind: "Go-kart track · races at 10 AM, 3 PM and 8 PM", icon: "kart", color: PLACE_COLOR.kart, x: KART_CLUB.cx, z: KART_CLUB.cz + KART_CLUB.half - 2, hours: { opens: KART_CLUB.opens, closes: KART_CLUB.closes } });
  add({ id: "circuit", group: "Ridgeway Racing Club", name: "Ridgeway Racing Club", kind: "Racing circuit · Grand Prix daily at 3 PM", icon: "kart", color: PLACE_COLOR.kart, x: CIRCUIT.cx + ENTRANCE.u, z: CIRCUIT.cz + ENTRANCE.v, hours: { opens: CIRCUIT.opens, closes: CIRCUIT.closes } });
  add({ id: "bridge", group: "River Bridge", name: "River Bridge", kind: "The bridge over the river, out of town to the east", icon: "bridge", color: PLACE_COLOR.bridge, x: BRIDGE_X, z: MAIN_ROAD_CENTER });
  cache = { seed, city, places };
  return cache;
}

/** Your home (the apartment building you rent in), if you have one. */
export function homePlace(seed: number, home: { building: string; floor: number } | null | undefined): Place | null {
  if (!home) return null;
  const b = mapWorld(seed).city.buildings.find((c: Building) => `${c.x}:${c.z}` === home.building);
  if (!b) return null;
  const d = doorOf(b);
  return { id: "home", group: "Home", name: "Home", kind: `Your apartment · floor ${home.floor}`, icon: "home", color: PLACE_COLOR.home, x: d.x, z: d.z, address: addressOf(d.x, d.z) };
}
