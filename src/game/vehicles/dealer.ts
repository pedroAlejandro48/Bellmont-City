// Bellmont Motors (pure): what's for sale, financing, and the key being handed over the desk — the salesperson takes
// it from the desk and holds it out over its front edge, the buyer's right hand comes up and takes it, and it goes
// into the buyer's pocket. Everything here is in the office's own frame (venueRoom: x right, z toward the door, y up
// from the floor), from the desk and the service spot, so every player in a room sees the same.

import { CAR_SPECS, financePlan } from "./carModel";
import { BIKE_SPECS } from "./bikeSpecs";

export type ForSale = { kind: "car" | "bike"; id: string; name: string; cls: string; color: string; price: number; mph: number; z60: number | null; hp: number };
export const FOR_SALE: ForSale[] = [
  ...CAR_SPECS.map((c) => ({ kind: "car" as const, id: c.id, name: c.name, cls: c.cls, color: c.color, price: c.price, mph: c.mph, z60: c.z60, hp: c.hp })),
  ...BIKE_SPECS.filter((b) => b.price > 0).map((b) => ({ kind: "bike" as const, id: b.id, name: b.name, cls: b.cls, color: b.color, price: b.price, mph: b.mph, z60: b.z60, hp: b.hp })),
];
export const forSale = (id: string) => FOR_SALE.find((v) => v.id === id) ?? null;
export { financePlan };

/** The hand-over's times (s): the salesperson's hand to the key on the desk, the key out over the desk's front, the
 * buyer's hand to it, the key changing hands, into the buyer's pocket, both arms back. */
export const HAND = { pick: 0.7, out: 1.6, reach0: 1.05, give: 1.85, pocket: 2.55, done: 3.0 } as const;
const ease = (t: number) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };
const mix = (a: number[], b: number[], k: number) => a.map((v, i) => v + (b[i]! - v) * k) as [number, number, number];

/**
 * The hand-over `t` seconds in, for a desk whose middle is `deskZ` (its front edge 0.4 toward the door) and a buyer
 * standing at `service`: where the key is (room frame), and how far each right hand reaches for it (0..1). The
 * salesperson faces the door (+z), so their right hand is on −x; the buyer faces the desk, their right hand on +x.
 */
export function handOver(t: number, deskZ: number, service: { x: number; z: number }) {
  const onDesk = [-0.32, 0.79, deskZ - 0.12], over = [0.04, 1.02, deskZ + 0.48], pocket = [service.x + 0.2, 0.92, service.z - 0.05];
  let key: [number, number, number] | null;
  if (t < HAND.pick) key = onDesk as [number, number, number];
  else if (t < HAND.out) key = mix(onDesk, over, ease((t - HAND.pick) / (HAND.out - HAND.pick)));
  else if (t < HAND.give) key = over as [number, number, number];
  else if (t < HAND.pocket) key = mix(over, pocket, ease((t - HAND.give) / (HAND.pocket - HAND.give)));
  else key = null;
  const staff = t < HAND.give ? ease(t / HAND.pick) : 1 - ease((t - HAND.give) / 0.6);
  const buyer = t < HAND.pocket ? ease((t - HAND.reach0) / (HAND.out - HAND.reach0)) : 1 - ease((t - HAND.pocket) / (HAND.done - HAND.pocket));
  return { key, staff, buyer, holder: t < HAND.give ? "staff" as const : "buyer" as const };
}

/** The hand-over as it's being played (set by Dealer's runtime each frame, read by the salesperson's arm in Venues):
 * seconds in (−1: none) and the dealership room it's in. */
export const dealerShow = { t: -1, room: "" };
