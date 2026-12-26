// The Go Karts Club at run time: what a race in progress looks like here (GameState.kartRace), the karts others
// can hit (GameState.raceKarts), whether the club is open and lit, and the best racer for the poster.

import { shownName } from "@/lib/playerName";
import type { GameState } from "./state";
import { KART_CLUB, inKartClub, insideKartFence, kartOpen } from "./karting";
import { bestOf, raceNow, type RaceKart, type RacePhase } from "./kartRace";
import type { SolidBox } from "./config";
import { timeInfo } from "./config";

/** A race in progress here: its id and phase, every kart in it, which one is yours (if you're racing), the kart
 * you drive (its index in state.cars), the results once you've finished, and the hat or anything set aside. */
export type KartRaceRun = {
  id: string; phase: RacePhase; t: number; karts: RaceKart[];
  me: string | null; car: number | null;
  /** Finished: when (simulation time; the confetti, then the results 3 s later), your place and prize. */
  done: { at: number; place: number; prize: number; top: string[]; /** Your time (ms), null if not finished; your best; a new best. */ ms: number | null; best: number; newBest: boolean } | null;
  /** A rented track (players only, no NPCs, no prizes). */
  rent: boolean;
  /** When it started (GO, the clock's seconds): the chronometer counts from here. */
  go: number;
  /** The results screen was closed (Next). */
  closed: boolean;
  /** Over the line: you're off the track (hidden, held still) and the camera watches the finish line until Next. */
  watch?: boolean;
  /** Over the line, still in your kart: when it began rolling on by itself (sim s), its speed now, and when the white
   * flash that takes it (and you) to the parking started. */
  coast?: number; coastV?: number; flashT?: number; coastHint?: number;
  /** The race's NPCs are simulated on this device (alone, or the room's host); else followed from the host. */
  host: boolean;
};
/** A race kart others' vehicles meet (Car.tsx): its footprint and velocity. */
export type RaceKartSolid = { key: string; box: SolidBox; vx: number; vz: number };

/** The track is closed while a race is on (on the grid, the countdown and the race itself): nobody walks onto it
 * and no kart but the racers' drives onto it until it's over. Otherwise it's open to walk and drive on. */
export const trackClosed = (s: GameState) => { const r = raceNow(s.elapsed); return !!r && r.phase !== "done"; };
export const kartRacing = (s: GameState) => !!s.kartRace && s.kartRace.phase !== "done";
/** In a race yourself (on the grid, counting down or racing, until the results close). */
export const inKartRace = (s: GameState) => !!s.kartRace?.me && !s.kartRace.closed;
/** Racing (helmet and seatbelt on, no crash damage): from the grid until the race is over for you. */
export const strappedIn = (s: GameState) => !!s.kartRace?.me && s.kartRace.car !== null && s.inAuto === s.kartRace.car && !s.kartRace.closed;
export const kartClubOpen = (s: GameState) => kartOpen(timeInfo(s.elapsed).hours);
/** The floodlights' normal rule (races light them all regardless): open, and someone near. */
export const kartClubLit = (s: GameState) => kartClubOpen(s) && Math.hypot(s.pos.x - KART_CLUB.cx, s.pos.z - KART_CLUB.cz) < 260;
export const atKartClub = (s: GameState) => inKartClub(s.pos.x, s.pos.z);
export const insideKartGates = (s: GameState) => insideKartFence(s.pos.x, s.pos.z);
export function bestRacer(s: GameState) {
  return bestOf(s.life.kart.board, { name: shownName(s.account) || "You", wins: s.life.kart.wins });
}
