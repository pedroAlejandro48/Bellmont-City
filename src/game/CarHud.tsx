import { useEffect, useMemo, useRef, useState } from "react";
import { inKartRace } from "./kartState";
import type { GameState } from "./state";
import { watchTouchMode } from "./touchMode";
import { carMph, drivingCar } from "./vehicles/Car";
import { GEARS } from "./vehicles/carDrive";
import { HornVoice, hornKind, hornNow, primeHorn } from "./horn";

/** The dial's sweep: 0 mph at −120° (from straight up), 120 mph at +120°. */
const MAX_MPH = 120, SWEEP = 240;
const angleOf = (mph: number) => -SWEEP / 2 + Math.max(0, Math.min(MAX_MPH, mph)) / MAX_MPH * SWEEP;
const polar = (deg: number, r: number) => [70 + Math.sin(deg * Math.PI / 180) * r, 70 - Math.cos(deg * Math.PI / 180) * r] as const;

/**
 * In the driver's seat (or riding a bike): a round speedometer (0–120 mph, red needle, the speed in digits in its middle; as tall as the needs panel), the Park sign beside it (the bike: lit while in Park; on
 * touch screens it's a button; a car has the P R N D selector instead), and the engine (a sign with Enter on a computer, a button on touch screens: glowing
 * while it runs, grey when off). Until Enter has been pressed once on this device, "Press Enter to start the
 * engine" fades in above it, and fades away after.
 */
export function CarHud({ state }: { state: GameState }) {
  const [on, setOn] = useState(false), [park, setPark] = useState(false), [engine, setEngine] = useState(false), [hint, setHint] = useState(false);
  const [touch, setTouch] = useState(false), [gear, setGear] = useState<number | null>(null), [race, setRace] = useState(false), [horn, setHorn] = useState(false), [honk, setHonk] = useState(false);
  const voice = useMemo(() => new HornVoice(), []);
  useEffect(() => () => { voice.stop(); state.hornHeld = false; }, [voice, state]);
  useEffect(() => watchTouchMode(setTouch), []);
  // (A phone on its side: the gears and the horn move to the right edge, over the E button.)
  const [side, setSide] = useState(false), [flat, setFlat] = useState(false);
  useEffect(() => { const q = window.matchMedia("(orientation: landscape) and (max-height: 560px)"); const f = () => setSide(q.matches); f(); q.addEventListener("change", f); return () => q.removeEventListener("change", f); }, []);
  // (Any touch screen on its side: the engine button goes beside the E button on the right.)
  useEffect(() => { const q = window.matchMedia("(orientation: landscape)"); const f = () => setFlat(q.matches); f(); q.addEventListener("change", f); return () => q.removeEventListener("change", f); }, []);
  const engDock = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!(flat && touch)) return;
    let id = 0;
    const place = () => {
      const e = document.querySelector(".touch-buttons"), d = engDock.current;
      if (e && d) {
        const r = e.getBoundingClientRect(), size = Math.max(r.height * 1.25, 44), gap = 10;
        d.style.width = d.style.height = `${size}px`;
        d.style.left = `${r.left - gap - size}px`; d.style.top = `${r.top + r.height / 2 - size / 2}px`;
        d.style.visibility = r.width > 0 ? "visible" : "hidden";
      }
      id = requestAnimationFrame(place);
    };
    id = requestAnimationFrame(place);
    return () => cancelAnimationFrame(id);
  }, [flat, touch]);
  const dial = useRef<HTMLDivElement>(null);
  const needle = useRef<SVGGElement>(null), digits = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let id = 0, shown = 0, frames = 0, dialLeft = -1;
    const tick = () => {
      // A car at the wheel, or a bike being ridden (the same dashboard: its engine and Park work the same way).
      const car = drivingCar(state), b = state.scooter, bike = !car && b.riding && !b.action ? b : null, v = car ?? bike;
      // (In a kart race only the pedals and the steering: no engine button, no gears.)
      setRace(inKartRace(state));
      // The horn (none on a go-kart): sounds while held.
      const hk = hornKind(state); setHorn(!!hk);
      if (!hk) state.hornHeld = false;
      const now = hornNow(state); voice.set(now); setHonk(!!now);
      setOn(!!v); setPark(!!v?.park); setGear(car ? car.gear : null); setEngine(!!v?.engine); setHint(!!v && !v.engine && !state.carHintDone);
      if (v) {
        const mph = car ? carMph(state) : Math.abs(b.speed) * 2.23694;
        // (The needle eases, like a real one.)
        shown += (mph - shown) * 0.25;
        needle.current?.setAttribute("transform", `rotate(${angleOf(shown).toFixed(2)} 70 70)`);
        if (digits.current) digits.current.textContent = String(Math.round(mph));
      } else shown = 0;
      // (Where the dial starts, for the steering buttons' touch area on an upright phone.)
      if (v && dial.current && (dialLeft < 0 || ++frames % 15 === 0)) {
        const r = dial.current.getBoundingClientRect(), x = Math.round(r.left);
        if (r.width > 0 && x !== dialLeft) { dialLeft = x; document.documentElement.style.setProperty("--dial-left", `${x}px`); }
      }
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [state]);
  const ticks = [];
  for (let m = 0; m <= MAX_MPH; m += 5) {
    const a = angleOf(m), big = m % 20 === 0, mid = m % 10 === 0;
    const [x1, y1] = polar(a, 62), [x2, y2] = polar(a, big ? 52 : mid ? 55 : 58);
    ticks.push(<line key={m} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#e8edf2" strokeWidth={big ? 2.2 : mid ? 1.4 : 0.8} strokeLinecap="round" />);
    if (big) { const [tx, ty] = polar(a, 42); ticks.push(<text key={`t${m}`} x={tx} y={ty + 3.6} textAnchor="middle" fontSize="10" fontWeight="700" fill="#e8edf2">{m}</text>); }
  }
  const hornBtn = horn && <div className="car-key-col">
    <button type="button" className={`car-horn ${honk ? "on" : ""} ${touch ? "pointer-events-auto" : ""}`} aria-label="Horn (H)"
      onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); primeHorn(); state.hornHeld = true; (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); }}
      onPointerUp={() => { state.hornHeld = false; }} onPointerCancel={() => { state.hornHeld = false; }} onLostPointerCapture={() => { state.hornHeld = false; }} onContextMenu={(e) => e.preventDefault()}>
      <HornIcon />
    </button>
    {!touch && <kbd className="car-key-name">H</kbd>}
  </div>;
  // The gear selector (or the bike's P) with the horn under it, round and on its own.
  const controls = race && !horn ? null : <div className="car-controls">
    {race ? null : gear === null ? <div className="car-key-col">
      <button type="button" className={`car-p ${park ? "on" : ""} ${touch ? "pointer-events-auto" : ""}`} aria-label="Park (P)"
        onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); state.carParkQueued = true; }}>P</button>
    </div> : <div className="car-key-col car-gear-col">
      <GearSelector state={state} gear={gear} />
      {!touch && <kbd className="car-key-name above">R ▲ · F ▼</kbd>}
    </div>}
    {hornBtn}
  </div>;
  return <><div className="car-hud pointer-events-none fixed z-20" style={{ display: on ? undefined : "none" }} aria-label="Car">
    <div className={`car-hint hud-panel ${hint && on && !race ? "show" : ""}`}>{touch ? "Tap the engine button to start the engine" : "Press Enter to start the engine"}</div>
    <div className="car-hud-row">
      <div className="car-dial" ref={dial}>
        <svg viewBox="0 0 140 140" width="100%" height="100%" aria-hidden>
          <circle cx="70" cy="70" r="68" fill="#0e1216" fillOpacity="0.82" stroke="#3a434d" strokeWidth="2" />
          {ticks}
          <g ref={needle} transform={`rotate(${-SWEEP / 2} 70 70)`}>
            <path d="M70 13 L72.6 46 L67.4 46 Z" fill="#ff2a1f" />
          </g>
          {/* (The digital speed in the middle, on a dark disc the needle turns round.) */}
          <circle cx="70" cy="70" r="25" fill="#06080a" stroke="#ff2a1f" strokeWidth="1.5" />
          <text x="70" y="88" textAnchor="middle" fontSize="7.5" fill="#9aa6b2" letterSpacing="1">MPH</text>
        </svg>
        <span ref={digits} className="car-digits tabular-nums">0</span>
      </div>
      {/* The engine button in the middle, as big as the dial; the gear selector (or the bike's P) on the far right.
          On a computer each key's name hangs below its button, so the row stays centred. */}
      {!race && !(flat && touch) && <div className="car-key-col">
        <button type="button" className={`car-engine big ${engine ? "on" : ""} ${touch ? "pointer-events-auto" : ""}`} aria-label="Engine (Enter)"
          onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); state.carEngineQueued = true; }}>
          <EngineIcon />
        </button>
        {!touch && <kbd className="car-key-name">Enter</kbd>}
      </div>}
      {!(side && touch) && controls}
    </div>
  </div>
  {side && touch && on && <div className="car-dock pointer-events-none fixed z-20">{controls}</div>}
  {flat && touch && on && !race && <div ref={engDock} className="car-engine-dock" style={{ visibility: "hidden" }}>
    <button type="button" className={`car-engine big ${engine ? "on" : ""} pointer-events-auto`} aria-label="Engine (Enter)"
      onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); state.carEngineQueued = true; }}>
      <EngineIcon />
    </button>
  </div>}</>;
}

/**
 * The automatic's selector, like the stick between the seats: P at the top, then R, N, D. Swiped up or down (a
 * finger or the mouse), it moves as many places as the finger goes; on a computer R moves it up, F down.
 */
function GearSelector({ state, gear }: { state: GameState; gear: number }) {
  const drag = useRef<{ y: number; from: number; at: number; step: number; tapped: number; moved: boolean } | null>(null);
  const move = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return;
    if (Math.abs(e.clientY - d.y) > 6) d.moved = true;
    const to = Math.max(0, Math.min(3, d.from + Math.round((e.clientY - d.y) / d.step)));
    if (to !== d.at) { d.at = to; state.carGearTo = to; }
  };
  // (A tap without a swipe goes straight to the letter tapped.)
  const end = () => { const d = drag.current; if (d && !d.moved && d.tapped !== d.at) state.carGearTo = d.tapped; drag.current = null; };
  const cancel = () => { drag.current = null; };
  return <div className="car-gear pointer-events-auto" role="slider" aria-label="Gear" aria-valuemin={0} aria-valuemax={3} aria-valuenow={gear}
    onPointerDown={(e) => {
      e.preventDefault(); e.stopPropagation(); try { (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); } catch { /* a pointer the browser doesn't know (synthetic) */ }
      const r = (e.currentTarget as HTMLElement).getBoundingClientRect(), step = r.height / 4;
      // (A swipe from anywhere moves it by how far the finger goes, a place per letter's height.)
      const tapped = Math.max(0, Math.min(3, Math.floor((e.clientY - r.top) / step)));
      drag.current = { y: e.clientY, from: gear, at: gear, step: step * 0.8, tapped, moved: false };
    }}
    onPointerMove={move} onPointerUp={end} onPointerCancel={cancel} onContextMenu={(e) => e.preventDefault()}>
    <div className="car-gear-knob" style={{ transform: `translateY(${gear * 100}%)` }} />
    {GEARS.map((g, i) => <span key={g} className={`car-gear-l ${i === gear ? "on" : ""} g${g}`}>{g}</span>)}
  </div>;
}

/** The engine symbol (as on a dashboard's warning light): the block with its cap on top, the intake on the left and
 * the outlet on the right, in outline. */
function EngineIcon() {
  return <svg viewBox="0 0 24 24" width="55%" height="55%" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="miter" strokeLinecap="square">
    <path d="M8.5 4.5H14.5M11.5 4.5V7" />
    <path d="M2.8 9.2V16.3M2.8 12.7H5.9" />
    <path d="M5.9 9.8L8.6 7H15.4L17.2 8.8V10.3H18.9V8.6H21.2V17.3H18.9V14.9H17.4L14.6 17.9H9.4L5.9 15Z" />
  </svg>;
}

/** The horn: a trumpet seen from the side, its bell to the right (mouthpiece, pipe with three valves and the loop
 * under them, the flared bell), in simple lines. */
function HornIcon() {
  return <svg viewBox="0 0 24 24" width="66%" height="66%" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <path d="M2.5 10.6v2.8" />
    <path d="M2.5 12H15" />
    <path d="M15 10.2L21.5 6.5v11L15 13.8z" fill="currentColor" fillOpacity="0.3" />
    <path d="M7.5 12v2.6a1.6 1.6 0 0 0 1.6 1.6h3.4a1.6 1.6 0 0 0 1.6-1.6V12" />
    <path d="M8.5 8.6V12M10.8 8.6V12M13.1 8.6V12" />
  </svg>;
}
