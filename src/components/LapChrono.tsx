// Valleystop's chronometer on screen: small, top left (under the people button in a room), your best lap under it.
import { useEffect, useRef, useState } from "react";
import type { GameState } from "@/game/state";
import { lapTime } from "@/game/lapChrono";

export function LapChrono({ state }: { state: GameState }) {
  const [on, setOn] = useState(false);
  const box = useRef<HTMLDivElement>(null), time = useRef<HTMLElement>(null), best = useRef<HTMLElement>(null), row = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let id = 0;
    const f = () => {
      id = requestAnimationFrame(f);
      const lap = state.lap;
      setOn(!!lap);
      if (!lap || !box.current || !time.current || !best.current || !row.current) return;
      const b = state.life.circuit.lap;
      time.current.textContent = lapTime(lap.ms);
      best.current.textContent = lapTime(b);
      row.current.style.display = b > 0 ? "" : "none";
      box.current.classList.toggle("stopped", lap.phase === "done"); box.current.classList.toggle("fresh", lap.phase === "done" && lap.newBest);
      const people = document.querySelector("[data-hud-left]")?.getBoundingClientRect();
      box.current.style.top = `${people && people.height ? people.bottom + 8 : 16}px`;
    };
    id = requestAnimationFrame(f);
    return () => cancelAnimationFrame(id);
  }, [state]);
  if (!on) return null;
  return <div ref={box} className="lap-chrono hud-panel" style={{ top: 16 }} aria-label="Lap time">
    <b ref={time} data-no-translate>00:00:00</b>
    <span ref={row}><i style={{ fontStyle: "normal" }}>Best</i><em ref={best} style={{ fontStyle: "normal" }} data-no-translate /></span>
  </div>;
}
