// The racing circuit's race on screen: the countdown, your place and lap, the chronometer, Quit race, confetti
// over the line and the results (the top three with their times and prizes, your place, your best), then Next,
// which takes you and your car to the parking lot.
import { useEffect, useState } from "react";
import type { GameState } from "@/game/state";
import { circuitCountdown, circuitPosition, closeCircuitResults, ordinal, quitCircuitRace } from "@/game/circuitRuntime";
import { LAPS, circuitPrize } from "@/game/circuit";
import { order } from "@/game/circuitRace";
import { Sure } from "./Sure";
import { Chrono, Confetti, fmt } from "./KartHud";

export function CircuitHud({ state }: { state: GameState }) {
  const [, tick] = useState(0);
  useEffect(() => { let id = 0; const f = () => { tick((n) => (n + 1) % 1e6); id = requestAnimationFrame(f); }; id = requestAnimationFrame(f); return () => cancelAnimationFrame(id); }, []);
  const run = state.circuitRace;
  if (!run?.me || run.closed) return null;
  const cd = run.done ? null : circuitCountdown(run), pos = circuitPosition(run), done = run.done;
  const since = done ? state.simulationTime - done.at : 0;
  const mine = run.cars.find((k) => k.key === run.me) ?? null;
  const clock = mine?.finished != null ? (mine.finished - run.go) * 1000 : Math.max(0, (state.elapsed - run.go) * 1000);
  const all = order(run.cars), over = run.phase === "done";
  const time = (f: number | null) => (f !== null ? fmt((f - run.go) * 1000) : over ? "–" : "\u00b7\u00b7\u00b7");
  return <>
    <Chrono ms={clock} stopped={mine?.finished != null} state={state} />
    {cd !== null && <div key={cd} className={`kart-count ${cd === 0 ? "go" : ""}`}>{cd === 0 ? "GO!" : cd}</div>}
    {pos && !done && run.phase !== "grid" && <div className="kart-pos hud-panel">
      <span className="kart-place"><b>{ordinal(pos.place)}</b><small data-no-translate>{`/ ${pos.of}`}</small></span>
      <span className="kart-lap">{`Lap ${pos.lap} / ${LAPS}`}</span>
    </div>}
    {!done && <div className="kart-quit"><Sure className="kart-quit-btn" yesClass="phone-btn danger" onYes={() => quitCircuitRace(state)}>Quit race</Sure></div>}
    {done && since < 6 && done.place <= 3 && <Confetti />}
    {done && since >= 3 && <div className="kart-results" role="dialog" aria-label="Race results">
      <div className="kart-results-box">
        <p className="kart-results-title">{done.place <= 3 ? "Congratulations!" : "Race finished"}</p>
        <p className="kart-results-place"><span>You finished</span> <b>{ordinal(done.place)}</b></p>
        <ol className="kart-podium">
          {all.slice(0, 3).map((k, i) => <li key={k.key} className={`p${i + 1} ${k.key === run.me ? "me" : ""}`}>
            <span className="medal">{i + 1}</span><span className="who" data-no-translate>{k.name}</span>
            <span className="kart-pod-time" data-no-translate>{time(k.finished)}</span><small data-no-translate>{`$${circuitPrize(i + 1).toLocaleString("en-US")}`}</small>
          </li>)}
          {done.place > 3 && mine && <li key="mine" className="me mine">
            <span className="medal">{done.place}</span><span className="who" data-no-translate>{mine.name}</span>
            <span className="kart-pod-time" data-no-translate>{time(mine.finished)}</span><small data-no-translate>{`$${done.prize}`}</small>
          </li>}
        </ol>
        <div className="kart-times"><span className="kart-time-row best"><span>Your best</span><b data-no-translate>{done.best > 0 ? fmt(done.best) : "—"}</b>{done.newBest && <em>New best!</em>}</span></div>
        <p className="kart-earned">{done.prize > 0 ? <><span>You earned</span> <b data-no-translate>{`$${done.prize.toLocaleString("en-US")}`}</b></> : <span>No prize this time. Better luck next race!</span>}</p>
        <button type="button" className="kart-next" onClick={() => closeCircuitResults(state)}>Next</button>
      </div>
    </div>}
  </>;
}
