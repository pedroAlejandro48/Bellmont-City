// The horn: held down (H on a computer, the dashboard's horn button) for as long as it's held. Go-karts have none.
// Others' horns go out as presence `horn` (quieter with distance, hornLoud). No sound yet: HornVoice is silent until
// the horn's sound files are added.
import type { GameState } from "./state";
import { isKartModel } from "./vehicles/kartBuild";

export type HornKind = "car" | "bike";

/** One sounding horn: started, given a loudness every frame, stopped. Silent for now — the horn's sounds will be
 * recorded files (the synthesized ones were removed); this keeps the place they plug into. */
export class HornVoice {
  kind: HornKind | null = null;
  /** Sounds (or keeps sounding) a horn of this kind at this loudness (0..1); null stops it. */
  set(kind: HornKind | null, _loud = 1) { this.kind = kind; }
  stop() { this.kind = null; }
}

/** What horn the vehicle you're driving has: a car at the wheel (not a go-kart) or a ridden motorcycle; else none. */
export function hornKind(state: GameState): HornKind | null {
  const i = state.inAuto;
  if (i !== null) {
    const r = state.cars[i], c = state.life.cars[i];
    if (!r || r.seat !== 0 || !c || isKartModel(c.model)) return null;
    return "car";
  }
  if (state.scooter.riding && !state.scooter.action) return "bike";
  return null;
}
/** Your own horn sounding now (held, with a vehicle that has one): the kind, else null. Sent to others as presence. */
export const hornNow = (state: GameState) => (state.hornHeld ? hornKind(state) : null);
/** Loudness of someone else's horn at this distance (m): full within 8 m, gone past 140 m. */
export const hornLoud = (d: number) => (d <= 8 ? 1 : d >= 140 ? 0 : Math.pow(8 / d, 1.1) * (1 - (d - 8) / 132));
/** Wakes the audio up during a tap or key press (browsers only start sound from one). */
export const primeHorn = () => {};
