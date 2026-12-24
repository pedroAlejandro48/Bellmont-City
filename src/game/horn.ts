// The horn: held down (H on a computer, the dashboard's horn button), it sounds for as long as it's held — a car's
// two-tone horn, a motorcycle's higher beep. No sound files: each is made with Web Audio (two detuned oscillators
// through a filter). Go-karts have none. Other players' horns (presence `horn`) are heard too, quieter with distance.
import type { GameState } from "./state";
import { isKartModel } from "./vehicles/kartBuild";

export type HornKind = "car" | "bike";

let ctx: AudioContext | null = null;
function audio() {
  if (ctx) { if (ctx.state === "suspended") void ctx.resume().catch(() => {}); return ctx; }
  const A = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!A) return null;
  try { ctx = new A(); } catch { return null; }
  return ctx;
}

/** One sounding horn: started, given a loudness every frame, stopped. */
export class HornVoice {
  private out: GainNode | null = null;
  private oscs: OscillatorNode[] = [];
  kind: HornKind | null = null;
  /** Sounds (or keeps sounding) a horn of this kind at this loudness (0..1); null stops it. */
  set(kind: HornKind | null, loud = 1) {
    if (kind !== this.kind) this.stop();
    if (!kind || loud <= 0.001) { if (this.out) this.fade(0); return; }
    if (!this.out) this.start(kind);
    this.fade(loud);
  }
  private start(kind: HornKind) {
    const a = audio();
    if (!a) return;
    this.kind = kind;
    const out = a.createGain(); out.gain.value = 0;
    const filter = a.createBiquadFilter(); filter.type = "lowpass"; filter.frequency.value = kind === "car" ? 1900 : 2600; filter.Q.value = 0.9;
    filter.connect(out); out.connect(a.destination);
    // (A car: the classic pair a major third apart, buzzy; a motorcycle: a higher, thinner pair.)
    const tones = kind === "car" ? [[392, "sawtooth"], [494, "sawtooth"], [396, "square"]] : [[640, "square"], [806, "square"]];
    this.oscs = tones.map(([f, type]) => {
      const o = a.createOscillator(); o.type = type as OscillatorType; o.frequency.value = f as number;
      const g = a.createGain(); g.gain.value = kind === "car" ? 0.22 : 0.16;
      o.connect(g); g.connect(filter); o.start();
      return o;
    });
    this.out = out;
  }
  private fade(to: number) {
    const a = ctx;
    if (!a || !this.out) return;
    this.out.gain.cancelScheduledValues(a.currentTime);
    this.out.gain.setTargetAtTime(to * 0.5, a.currentTime, to > 0 ? 0.012 : 0.03);
  }
  stop() {
    const a = ctx, out = this.out, oscs = this.oscs;
    this.out = null; this.oscs = []; this.kind = null;
    if (!a || !out) return;
    out.gain.cancelScheduledValues(a.currentTime);
    out.gain.setTargetAtTime(0, a.currentTime, 0.03);
    for (const o of oscs) o.stop(a.currentTime + 0.2);
    window.setTimeout(() => out.disconnect(), 300);
  }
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
export const primeHorn = () => { audio(); };
