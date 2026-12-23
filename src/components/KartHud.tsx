// A kart race on screen: the countdown (3, 2, 1, GO), your place and lap while racing, confetti from both sides
// when you cross the finish line, and 3 s later the full-screen results (your place, the podium, what you won) with
// Next, which takes you back out beside the track.
import { useEffect, useRef, useState } from "react";
import type { GameState } from "@/game/state";
import { countdown, quitRace, racePosition } from "@/game/kartRuntime";
import { Sure } from "./Sure";
import { LAPS } from "@/game/karting";

const ord = (n: number) => (n === 1 ? "1st" : n === 2 ? "2nd" : n === 3 ? "3rd" : `${n}th`);
const CONFETTI = ["#ff3b30", "#ffcc00", "#34c759", "#0a84ff", "#af52de", "#ff9500", "#ffffff", "#ff2d55"];

export function KartHud({ state }: { state: GameState }) {
  const [, tick] = useState(0);
  useEffect(() => { let id = 0; const f = () => { tick((n) => (n + 1) % 1e6); id = requestAnimationFrame(f); }; id = requestAnimationFrame(f); return () => cancelAnimationFrame(id); }, []);
  const run = state.kartRace;
  if (!run?.me || run.closed) return null;
  const cd = run.done ? null : countdown(run), pos = racePosition(run), done = run.done;
  const since = done ? state.simulationTime - done.at : 0;
  return <>
    {cd !== null && <div key={cd} className={`kart-count ${cd === 0 ? "go" : ""}`}>{cd === 0 ? "GO!" : cd}</div>}
    {pos && !done && run.phase !== "grid" && <div className="kart-pos hud-panel">
      <span className="kart-place"><b>{ord(pos.place)}</b><small data-no-translate>{`/ ${pos.of}`}</small></span>
      <span className="kart-lap">{`Lap ${pos.lap} / ${LAPS}`}</span>
    </div>}
    {!done && <div className="kart-quit"><Sure className="kart-quit-btn" yesClass="phone-btn danger" onYes={() => quitRace(state)}>Quit race</Sure></div>}
    {done && since < 6 && <Confetti />}
    {done && since >= 3 && <div className="kart-results" role="dialog" aria-label="Race results">
      <div className="kart-results-box">
        <p className="kart-results-title">{done.place <= 3 ? "Congratulations!" : "Race finished"}</p>
        <p className="kart-results-place"><span>You finished</span> <b>{ord(done.place)}</b></p>
        <ol className="kart-podium">
          {done.top.map((n, i) => <li key={i} className={`p${i + 1}`}><span className="medal">{i + 1}</span><span data-no-translate>{n}</span><small data-no-translate>{`$${[80, 60, 40][i]}`}</small></li>)}
        </ol>
        <p className="kart-earned">{done.prize > 0 ? <><span>You earned</span> <b data-no-translate>{`$${done.prize}`}</b></> : <span>No prize this time. Better luck next race!</span>}</p>
        <button type="button" className="kart-next" onClick={() => { run.closed = true; }}>Next</button>
      </div>
    </div>}
  </>;
}

/** Confetti of many colours blown in from both sides of the screen. */
function Confetti() {
  const pieces = useRef(Array.from({ length: 90 }, (_, i) => {
    const left = i % 2 === 0;
    return { left, c: CONFETTI[i % CONFETTI.length]!, y: 10 + Math.random() * 60, dx: 25 + Math.random() * 55, dy: -20 + Math.random() * 90, r: Math.random() * 720 - 360, d: Math.random() * 0.6, t: 2.2 + Math.random() * 1.6, w: 6 + Math.random() * 6 };
  }));
  return <div className="kart-confetti" aria-hidden>
    {pieces.current.map((p, i) => <i key={i} style={{
      top: `${p.y}%`, [p.left ? "left" : "right"]: "-12px", background: p.c, width: `${p.w}px`, height: `${p.w * 0.45}px`,
      animationDelay: `${p.d}s`, animationDuration: `${p.t}s`,
      ["--dx" as string]: `${p.left ? p.dx : -p.dx}vw`, ["--dy" as string]: `${p.dy}vh`, ["--r" as string]: `${p.r}deg`,
    }} />)}
  </div>;
}
