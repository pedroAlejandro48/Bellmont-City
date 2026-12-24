// A kart race on screen: the countdown (3, 2, 1, GO), your place and lap while racing, confetti from both sides
// when you cross the finish line, and 3 s later the full-screen results (your place, the podium, what you won) with
// Next, which takes you back out beside the track.
import { useEffect, useRef, useState } from "react";
import type { GameState } from "@/game/state";
import { countdown, quitRace, racePosition } from "@/game/kartRuntime";
import { Sure } from "./Sure";
import { LAPS } from "@/game/karting";
import { order, type RaceKart } from "@/game/kartRace";

const ord = (n: number) => (n === 1 ? "1st" : n === 2 ? "2nd" : n === 3 ? "3rd" : `${n}th`);
const CONFETTI = ["#ff3b30", "#ffcc00", "#34c759", "#0a84ff", "#af52de", "#ff9500", "#ffffff", "#ff2d55"];

export function KartHud({ state }: { state: GameState }) {
  const [, tick] = useState(0);
  useEffect(() => { let id = 0; const f = () => { tick((n) => (n + 1) % 1e6); id = requestAnimationFrame(f); }; id = requestAnimationFrame(f); return () => cancelAnimationFrame(id); }, []);
  const run = state.kartRace;
  if (!run?.me || run.closed) return null;
  const cd = run.done ? null : countdown(run), pos = racePosition(run), done = run.done;
  const since = done ? state.simulationTime - done.at : 0;
  const mine = run.karts.find((k) => k.key === run.me) ?? null;
  // The chronometer: from the start shot (GO) until you cross the line (then it stays on your time).
  const clock = mine?.finished != null ? (mine.finished - run.go) * 1000 : Math.max(0, (state.elapsed - run.go) * 1000);
  return <>
    <Chrono ms={clock} stopped={mine?.finished != null} state={state} />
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
        <Standings run={run} me={run.me} over={run.phase === "done"} rent={run.rent} place={done.place} />
        <div className="kart-times">
          <span className="kart-time-row best"><span>Your best</span><b data-no-translate>{done.best > 0 ? fmt(done.best) : "—"}</b>{done.newBest && <em>New best!</em>}</span>
        </div>
        {run.rent ? <p className="kart-earned"><span>Track rental · no prizes</span></p>
          : <p className="kart-earned">{done.prize > 0 ? <><span>You earned</span> <b data-no-translate>{`$${done.prize}`}</b></> : <span>No prize this time. Better luck next race!</span>}</p>}
        <button type="button" className="kart-next" onClick={() => { run.closed = true; }}>Next</button>
      </div>
    </div>}
  </>;
}

/** A race time as m:ss.mmm. */
export function fmt(ms: number) {
  const t = Math.max(0, Math.floor(ms)), m = Math.floor(t / 60000), sec = Math.floor(t / 1000) % 60, milli = t % 1000;
  return `${m}:${String(sec).padStart(2, "0")}.${String(milli).padStart(3, "0")}`;
}
/** The chronometer in place of the day and the time (the body class hides those while it shows). */
export function Chrono({ ms, stopped, state }: { ms: number; stopped: boolean; state: GameState }) {
  // (From the moment the race takes you in until its results close, the bottom HUD — health bars, money, level,
  // inventory — is hidden too, and an open inventory is closed.)
  useEffect(() => { document.body.classList.add("kart-chrono-on"); state.inventoryOpen = false; return () => document.body.classList.remove("kart-chrono-on"); }, [state]);
  const t = Math.max(0, Math.floor(ms)), m = Math.floor(t / 60000), sec = Math.floor(t / 1000) % 60, milli = t % 1000;
  return <div className={`kart-chrono hud-panel ${stopped ? "stopped" : ""}`} data-no-translate aria-label="Race time">
    <span className="kc-min">{m}</span><span className="kc-sep">:</span><span className="kc-sec">{String(sec).padStart(2, "0")}</span><span className="kc-dot">.</span><span className="kc-ms">{String(milli).padStart(3, "0")}</span>
  </div>;
}
/** The first three, each with their time (still racing: dots; out of time: a dash), your row highlighted. */
function Standings({ run, me, over, rent, place }: { run: { karts: RaceKart[]; go: number }; me: string | null; over: boolean; rent: boolean; place: number }) {
  const all = order(run.karts), top = all.slice(0, 3), mine = place > 3 ? all.find((k) => k.key === me) ?? null : null;
  const time = (k: RaceKart) => (k.finished !== null ? fmt((k.finished - run.go) * 1000) : over ? "–" : "\u00b7\u00b7\u00b7");
  return <ol className="kart-podium">
    {top.map((k, i) => <li key={k.key} className={`p${i + 1} ${k.key === me ? "me" : ""}`}>
      <span className="medal">{i + 1}</span>
      <span className="who" data-no-translate>{k.name}</span>
      <span className="kart-pod-time" data-no-translate>{time(k)}</span>
      {!rent && <small data-no-translate>{`$${[80, 60, 40][i]}`}</small>}
    </li>)}
    {/* Off the podium: your own place, right under the third. */}
    {mine && <li key="mine" className="me mine">
      <span className="medal">{place}</span>
      <span className="who" data-no-translate>{mine.name}</span>
      <span className="kart-pod-time" data-no-translate>{time(mine)}</span>
      {!rent && <small data-no-translate>$0</small>}
    </li>}
  </ol>;
}

/** Confetti of many colours blown in from both sides of the screen. */
export function Confetti() {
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
