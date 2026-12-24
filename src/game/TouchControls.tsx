import { useEffect, useRef, useState } from "react";
import { eAllowed } from "./aim";
import type { GameState } from "./state";
import { lookCaptured } from "./state";
import { watchTouchMode } from "./touchMode";
import { inHandUse, queueDrop } from "./invRuntime";

/** The joystick's travel (px from its centre to the edge the knob can reach). */
const REACH = 46;

/**
 * Touchscreen controls: a joystick bottom left (above the health bars when upright, level with them when on its
 * side) and E and Q bottom right. Moving the joystick walks or rides like the arrow keys, its push setting the pace
 * (a double tap, then pushing, runs); the rest of the screen turns the view with another finger.
 */
export function TouchControls({ state }: { state: GameState }) {
  const [show, setShow] = useState(false);
  useEffect(() => watchTouchMode(setShow), []);
  useEffect(() => installNoLongPress(), []);
  const use = useInHandUse(state);
  useEffect(() => { if (!show) state.stick = null; }, [show, state]);
  useEffect(() => () => { state.stick = null; }, [state]);
  // (At the salon's desk there's nothing to walk or press: the joystick and buttons go, so a finger anywhere on the
  // view — bottom half too — turns the character round.)
  // (Any other panel or tab open — work application, shops, phone, fridge, menus… — the joystick and the action
  // buttons go too, so nothing covers the panel's own buttons.)
  const [salon, setSalon] = useState(false), [panel, setPanel] = useState(false);
  useEffect(() => { const id = window.setInterval(() => { setSalon(state.shop === "salon"); setPanel(lookCaptured(state)); }, 150); return () => window.clearInterval(id); }, [state]);
  useEffect(() => { if (panel) { state.stick = null; state.stickRun = false; } }, [panel, state]);
  useEffect(() => { if (salon) { state.stick = null; state.stickRun = false; } }, [salon, state]);
  // (In a car: no joystick — ◀ ▶ on the left, the brake and gas pedals on the right.)
  // (A passenger has no pedals: only E, with the health bars and the inventory.)
  const [inCar, setInCar] = useState(false), [driving, setDriving] = useState(false);
  useEffect(() => { const id = window.setInterval(() => { setInCar(state.inAuto !== null); setDriving(state.inAuto !== null && state.cars[state.inAuto]?.seat === 0); }, 150); return () => window.clearInterval(id); }, [state]);
  // (On a bike — riding it or behind its rider — only E, to get off.)
  const [onBike, setOnBike] = useState(false);
  useEffect(() => { const id = window.setInterval(() => setOnBike(!!(state.scooter.riding || state.pillion)), 150); return () => window.clearInterval(id); }, [state]);
  useEffect(() => { if (inCar) { state.stick = null; state.stickRun = false; } }, [inCar, state]);
  if (!show || salon || panel) return null;
  return <>
    {inCar ? driving && <CarPedals state={state} /> : <Joystick state={state} />}
    <div className={`touch-buttons${inCar ? " in-car" : ""} pointer-events-none fixed z-20 flex items-center gap-3`} aria-label="Actions">
      {!inCar && !onBike && <ActionButton label="⤒" title="Jump (Space)" onPress={() => {
        if (state.health === 0 || state.accident) return;
        // Like Space: up from a seat, otherwise a jump (not on the bike).
        if (state.seat || state.script) { state.standQueued = true; return; }
        if (state.bench || state.scooter.riding || state.scooter.action) return;
        state.jumpQueued = true;
      }} />}
      {!inCar && !onBike && <ActionButton label="Q" title="Put down (Q)" onPress={() => { if (state.health > 0 && !state.accident) queueDrop(state); }} />}
      <ActionButton label="E" title="Interact (E)" primary onPress={() => {
        if (state.health === 0 || state.accident) return;
        // Sitting at a table there's no Space key to get up with: E does it.
        if (state.seat) state.standQueued = true; else if (eAllowed(state)) state.interactQueued = true;
      }} />
    </div>
    {/* EAT / DRINK (what's in hand): on its own, above the row's right end — never in the joystick's way. */}
    {use && <div className="touch-use pointer-events-none fixed z-20" aria-label={use === "drink" ? "Drink" : "Eat"}>
      <ActionButton label={use === "drink" ? "DRINK" : "EAT"} title={use === "drink" ? "Drink (F)" : "Eat (F)"} small tone={use} onPress={() => { if (state.health > 0 && !state.accident) state.drinkQueued = true; }} />
    </div>}
  </>;
}

/** On a computer (no touch controls): an F DRINK / F EAT sign above the HUD while there's something to drink or eat
 * in hand (click it, or press F — by the WASD keys, under the left hand). */
export function DrinkPill({ state }: { state: GameState }) {
  const [touch, setTouch] = useState(false);
  useEffect(() => watchTouchMode(setTouch), []);
  const use = useInHandUse(state);
  if (touch || !use) return null;
  return <button type="button" className={`drink-pill ${use} hud-panel pointer-events-auto fixed z-20 flex items-center gap-2 px-4 font-bold tracking-wide text-white`}
    onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); state.drinkQueued = true; }}>
    <kbd className="rounded bg-white/15 px-1.5 py-0.5 text-xs">F</kbd><span>{use === "drink" ? "DRINK" : "EAT"}</span>
  </button>;
}

/** What's in hand to drink or eat, if anything (checked a few times a second): the button shows for it. */
export function useInHandUse(state: GameState) {
  const [use, setUse] = useState<"drink" | "eat" | null>(null);
  useEffect(() => { const id = window.setInterval(() => setUse(state.invAct ? null : inHandUse(state)), 200); return () => window.clearInterval(id); }, [state]);
  return use;
}

/** Long presses on the game's touch buttons (pedals, gears, the action buttons, the joystick) must not start the
 * browser's own long-press (text selection / context menu, with its little vibration): their touchstart's default is
 * cancelled (natively, not passive). Pointer events still come, so the buttons work as before. */
const HOLD = ".car-foot, .car-pedal, .car-gear, .car-engine, .car-p, .touch-zone, .touch-act, .touch-use";
let holdInstalled = false;
export function installNoLongPress() {
  if (holdInstalled || typeof document === "undefined") return;
  holdInstalled = true;
  document.addEventListener("touchstart", (e) => { if ((e.target as Element | null)?.closest?.(HOLD)) e.preventDefault(); }, { passive: false, capture: true });
}

/** Held down, a driving button holds its arrow key (Car.tsx reads state.keys). */
function CarPedals({ state }: { state: GameState }) {
  useEffect(() => () => { for (const k of ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]) state.keys.delete(k); }, [state]);
  return <>
    <div className="car-pedals left pointer-events-none fixed z-20" aria-label="Steer">
      <Pedal state={state} code="ArrowLeft" label="◀" title="Left" steer="l" />
      <Pedal state={state} code="ArrowRight" label="▶" title="Right" steer="r" />
    </div>
    <div className="car-pedals right pointer-events-none fixed z-20" aria-label="Accelerate and brake">
      <Pedal state={state} code="ArrowDown" label="Brake" title="Brake" foot="brake" />
      <Pedal state={state} code="ArrowUp" label="Gas" title="Gas" foot="gas" />
    </div>
  </>;
}
function Pedal({ state, code, label, title, foot, steer }: { state: GameState; code: string; label: string; title: string; foot?: "gas" | "brake"; steer?: "l" | "r" }) {
  const [down, setDown] = useState(false);
  const up = () => { setDown(false); state.keys.delete(code); };
  // (The brake and the gas are drawn as pedals — a grey pad on its little stick — tipping down when pressed.)
  // (◀ ▶: the button is a bigger, invisible touch area with the arrow drawn at its inner edge — see .car-steer.)
  if (steer) return <button type="button" aria-label={title} className={`car-steer ${steer} pointer-events-auto ${down ? "down" : ""}`}
    onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); setDown(true); state.keys.add(code); }}
    onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up} onContextMenu={(e) => e.preventDefault()}><span className="car-pedal">{label}</span></button>;
  return <button type="button" aria-label={title} className={`${foot ? `car-foot ${foot}` : "car-pedal"} pointer-events-auto ${down ? "down" : ""}`}
    onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); (e.target as HTMLElement).setPointerCapture?.(e.pointerId); setDown(true); state.keys.add(code); }}
    onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up} onContextMenu={(e) => e.preventDefault()}>{foot ? <span className="car-foot-pad">{label}</span> : label}</button>;
}

function ActionButton({ label, title, primary, small, tone, onPress }: { label: string; title: string; primary?: boolean; small?: boolean; tone?: "drink" | "eat"; onPress: () => void }) {
  const [down, setDown] = useState(false);
  return <button type="button" aria-label={title}
    className={`touch-act pointer-events-auto flex h-16 w-16 select-none items-center justify-center rounded-full border-2 font-sans text-2xl font-extrabold shadow-lg transition-transform ${small ? "!text-xs tracking-wide" : ""} ${primary ? "border-[#ffb547] bg-[#ffb547]/85 text-[#1b1206]" : tone === "eat" ? "border-[#9be37a] bg-[#2f7d2a]/85 text-white" : small ? "border-[#7fd3ff] bg-[#0e5f8a]/80 text-white" : "border-white/70 bg-black/45 text-white"} ${down ? "scale-90" : ""}`}
    style={{ touchAction: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none" }}
    onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); setDown(true); onPress(); }}
    onPointerUp={() => setDown(false)} onPointerCancel={() => setDown(false)} onPointerLeave={() => setDown(false)}
    onContextMenu={(e) => e.preventDefault()}>{label}</button>;
}

/**
 * The joystick appears right under the finger wherever the bottom-left of the screen is touched (it rests, faded,
 * at its usual spot until then), and follows the finger's push from there. Pushing it walks (faster the further);
 * a quick tap and then pressing again runs while that finger stays down (the knob turns orange).
 */
function Joystick({ state }: { state: GameState }) {
  const base = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const finger = useRef<number | null>(null);
  const centre = useRef({ x: 0, y: 0 });
  const [active, setActive] = useState(false);
  /** A quick tap just now (when it lifted), and when the current press began: a second press soon after runs. */
  const tapAt = useRef(-Infinity), downAt = useRef(0);
  const [run, setRun] = useState(false);
  const place = (clientX: number, clientY: number) => {
    let dx = clientX - centre.current.x, dy = clientY - centre.current.y;
    const d = Math.hypot(dx, dy);
    if (d > REACH) { dx *= REACH / d; dy *= REACH / d; }
    if (knob.current) knob.current.style.transform = `translate(${dx}px, ${dy}px)`;
    state.stick = { x: dx / REACH, y: -dy / REACH };
  };
  const end = () => {
    const now = performance.now();
    tapAt.current = now - downAt.current < 280 && !state.stickRun ? now : -Infinity;
    finger.current = null; state.stick = null; state.stickRun = false; setActive(false); setRun(false);
    const b = base.current;
    if (b) { b.style.left = ""; b.style.top = ""; b.style.bottom = ""; }
    if (knob.current) knob.current.style.transform = "translate(0px, 0px)";
  };
  return <div role="application" aria-label="Movement joystick"
    className="touch-zone pointer-events-auto fixed bottom-0 left-0 z-[5]"
    style={{ touchAction: "none", WebkitUserSelect: "none" }}
    onPointerDown={(e) => {
      if (finger.current !== null || e.pointerType === "mouse" || state.uiLock || state.shop === "salon" || state.thr.fit?.phase === "inside") return;
      e.preventDefault(); e.stopPropagation();
      if (document.pointerLockElement) document.exitPointerLock();
      finger.current = e.pointerId;
      // Double tap: this press came right after a quick tap, so pushing it runs (until the finger lifts).
      const now = performance.now();
      downAt.current = now;
      if (now - tapAt.current < 380) { state.stickRun = true; setRun(true); tapAt.current = -Infinity; }
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* fine */ }
      // Centred under the finger (kept fully on screen).
      const half = 64, x = Math.max(half + 4, Math.min(window.innerWidth - half - 4, e.clientX)), y = Math.max(half + 4, Math.min(window.innerHeight - half - 4, e.clientY));
      centre.current = { x, y };
      const b = base.current;
      if (b) { b.style.left = `${x - half}px`; b.style.top = `${y - half}px`; b.style.bottom = "auto"; }
      setActive(true);
      place(e.clientX, e.clientY);
    }}
    onPointerMove={(e) => { if (e.pointerId === finger.current) place(e.clientX, e.clientY); }}
    onPointerUp={(e) => { if (e.pointerId === finger.current) end(); }}
    onPointerCancel={(e) => { if (e.pointerId === finger.current) end(); }}
    onLostPointerCapture={(e) => { if (e.pointerId === finger.current) end(); }}>
    <div ref={base} data-stick className={`touch-stick pointer-events-none fixed h-32 w-32 rounded-full border-2 border-white/45 bg-black/30 shadow-lg backdrop-blur-[2px] transition-opacity ${active ? "opacity-100" : "opacity-45"}`}>
      {/* The top half: walk ahead and the camera swings round behind. */}
      <div className="absolute inset-x-3 top-1/2 h-px bg-white/15" />
      <div ref={knob} className={`absolute left-1/2 top-1/2 -ml-7 -mt-7 h-14 w-14 rounded-full border-2 shadow-md ${run ? "border-[#ffb547] bg-[#ffb547]/80" : "border-white/80 bg-white/55"}`} />
    </div>
  </div>;
}
