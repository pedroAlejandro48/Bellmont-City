// Goals (pure): one ordered list of the things that move a life in Bellmont forward — getting a job, a home,
// cooking, the gym, a car… Each game day the next TODAY_COUNT not yet done become "Today"; the rest wait below
// (Getting started, then Future tasks once a few are done). Most are seen from the life itself (a home, a bought
// car, money earned); the rest are marked when they happen (GoalEvent). Each pays once.
import { BRIDGE_X, RIVER_W } from "./config";
import { levelOf, skillLevel, type Life } from "./life";

export type GoalEvent = "restaurant" | "groceries" | "cook" | "sleep" | "clothes" | "haircut";
export type GoalCtx = { life: Life; x: number; driving: boolean };
type Goal = { id: string; text: string; hint: string; reward: number; xp: number; done?: (c: GoalCtx) => boolean };

export const GOALS: readonly Goal[] = [
  { id: "hired", text: "Get hired for a job", hint: "Apply in the phone's Jobs app, or at Fresh Market's counter.", reward: 25, xp: 40, done: (c) => c.life.hired.length > 0 || c.life.work.some((j) => j.hired) || c.life.jobsDone > 0 },
  { id: "shift", text: "Complete your first shift", hint: "Start a job from the Jobs app and finish it.", reward: 25, xp: 40, done: (c) => c.life.jobsDone >= 1 },
  { id: "restaurant", text: "Have a meal at a restaurant", hint: "Restaurants face the park.", reward: 20, xp: 30 },
  { id: "rent", text: "Rent an apartment", hint: "At an apartment building's reception. The first 30 days are paid when you rent.", reward: 50, xp: 60, done: (c) => !!c.life.home },
  { id: "groceries", text: "Buy groceries at Fresh Market", hint: "Take a basket, fill it and pay at the till.", reward: 20, xp: 30 },
  { id: "cook", text: "Cook your own meal", hint: "Canned food from the fridge, a pot on your stove, then eat it at your table.", reward: 40, xp: 50 },
  { id: "sleep", text: "Sleep in your own bed", hint: "Between 9 PM and 5 AM.", reward: 20, xp: 30 },
  { id: "gym", text: "Work out at Iron Bell Gym", hint: "Become a member at the desk, then Work out.", reward: 40, xp: 50, done: (c) => c.life.workoutDay > 0 },
  { id: "clothes", text: "Buy new clothes at Bell Mall", hint: "Take a cart, try things on, pay at the counter.", reward: 30, xp: 40 },
  { id: "haircut", text: "Get a haircut at Shear Bliss", hint: "Ask at the salon's desk.", reward: 25, xp: 30 },
  { id: "insured", text: "Sign up for a health plan", hint: "At the hospital's desk: treatment is then free.", reward: 30, xp: 40, done: (c) => c.life.insured },
  { id: "earn", text: "Earn $500 from work", hint: "Every shift counts.", reward: 60, xp: 80, done: (c) => c.life.earned >= 500 },
  { id: "car", text: "Buy your first car", hint: "Bellmont Motors sells them for cash or monthly payments.", reward: 150, xp: 120, done: (c) => c.life.cars.some((k) => !!k.id && !k.from) },
  { id: "bridge", text: "Drive out to the river bridge", hint: "Take the East Country Road out of town (it's on the Map).", reward: 50, xp: 60, done: (c) => c.driving && Math.abs(c.x - BRIDGE_X) < RIVER_W / 2 },
  { id: "moto", text: "Buy a motorcycle", hint: "At Bellmont Motors.", reward: 100, xp: 100, done: (c) => c.life.bikes.length > 0 || c.life.bike !== "scooter" },
  { id: "level5", text: "Reach level 5", hint: "Experience comes from work and from these goals.", reward: 100, xp: 0, done: (c) => levelOf(c.life.xp).level >= 5 },
  { id: "driver", text: "Reach Driving level 3", hint: "Driving skill grows with time behind the wheel of a car.", reward: 80, xp: 80, done: (c) => skillLevel(c.life.skills.driving) >= 3 },
  { id: "moon", text: "Talk to the moon from a rooftop at night", hint: "Take the ladder from an apartment building's top floor.", reward: 30, xp: 40, done: (c) => c.life.moon.nights > 0 },
  { id: "save", text: "Save $10,000 in the bank", hint: "", reward: 250, xp: 150, done: (c) => c.life.bank >= 10000 },
];
export const TODAY_COUNT = 3;
const byId = new Map(GOALS.map((g) => [g.id, g]));
export const goalOf = (id: string) => byId.get(id);

/** The goals for a new day: the first TODAY_COUNT in the list not yet done. */
export function todaysGoals(done: readonly string[]) {
  return GOALS.filter((g) => !done.includes(g.id)).slice(0, TODAY_COUNT).map((g) => g.id);
}
/** Waiting goals: neither done nor today's, in order. */
export function futureGoals(done: readonly string[], today: readonly string[]) {
  return GOALS.filter((g) => !done.includes(g.id) && !today.includes(g.id));
}
/** "Getting started" until three goals are done, then "Future tasks". */
export const futureLabel = (done: readonly string[]) => (done.length < 3 ? "Getting started" : "Future tasks");

/** Goals reached now (seen from the life, or by `event`), not yet counted: returns them (the caller pays). */
export function reachedGoals(ctx: GoalCtx, done: readonly string[], event?: GoalEvent): Goal[] {
  return GOALS.filter((g) => !done.includes(g.id) && (g.id === event || !!g.done?.(ctx)));
}

export function readGoalIds(v: unknown): string[] {
  return Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && byId.has(x)))] : [];
}
