// What a desk's worker says when you step up to them (venues: police, hospital, gym, bike shop, salon, dealership,
// the apartments' reception, the grocery's till): a welcome in a speech bubble like the restaurants' cashiers, the
// venue's panel coming up DESK_DELAY seconds later. Pure; each line is its own sentence so it's translated whole.
import type { VenueKind } from "./config";

/** Seconds from the greeting to the panel coming up. */
export const DESK_DELAY = 2.2;

const HELLO = ["Hi there!", "Hello!", "Hey, welcome!"];
const TIME: Record<string, string> = { morning: "Good morning!", afternoon: "Good afternoon!", evening: "Good evening!" };
const WELCOME = ["Welcome to {0}.", "Thanks for coming to {0}."];
const TOUCH: Record<VenueKind, string[]> = {
  police: ["Everything all right?", "Here to sort out a ticket?"],
  hospital: ["Are you feeling okay?", "We'll take good care of you."],
  gym: ["Ready for a workout?", "Great day to train."],
  bikes: ["Looking to freshen up your bike?"],
  salon: ["Time for a new look?", "Have a seat, let's see what we can do."],
  dealer: ["Looking for something new to drive?", "Take your time, have a look around."],
  apartments: ["Looking for a place to live?"],
  grocery: ["Need anything else?"],
  clothing: [""],
};
const ASK = ["How can I help you?", "What can I do for you today?", "What brings you in?"];

const pick = <T,>(list: readonly T[], r: () => number) => list[Math.floor(r() * list.length) % list.length]!;

/** The greeting, sentence by sentence (`{0}` is the venue's name, filled in by the caller). */
export function deskGreeting(kind: VenueKind, hours: number, r: () => number = Math.random): string[] {
  const part = hours >= 5 && hours < 12 ? "morning" : hours >= 12 && hours < 17 ? "afternoon" : hours >= 17 && hours < 22 ? "evening" : "";
  const out = [part && r() < 0.5 ? TIME[part]! : pick(HELLO, r), pick(WELCOME, r)];
  const touch = pick(TOUCH[kind], r);
  if (touch && r() < 0.6) out.push(touch);
  else out.push(pick(ASK, r));
  return out;
}
/** The Go Karts Club's cabins: the ticket office and the paint shop. */
const KART_WELCOME = ["Welcome to the Go Karts Club!", "Hey, welcome to the Go Karts Club!"];
const KART_TOUCH = {
  tickets: ["Here to watch, or here to race?", "Want to book a race?", "Looking to join the club?"],
  paint: ["Want a new look for your kart?", "Pick a colour, any colour."],
};
export function kartGreeting(kind: "tickets" | "paint", hours: number, r: () => number = Math.random): string[] {
  const part = hours >= 5 && hours < 12 ? "morning" : hours >= 12 && hours < 17 ? "afternoon" : hours >= 17 && hours < 22 ? "evening" : "";
  return [part && r() < 0.5 ? TIME[part]! : pick(HELLO, r), pick(KART_WELCOME, r), pick(KART_TOUCH[kind], r)];
}
/** Every line that can be said (for the translations). */
export const DESK_LINES = [...HELLO, ...Object.values(TIME), ...WELCOME, ...Object.values(TOUCH).flat().filter(Boolean), ...ASK, ...KART_WELCOME, ...Object.values(KART_TOUCH).flat()];
