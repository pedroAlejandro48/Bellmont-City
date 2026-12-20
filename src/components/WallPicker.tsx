import { useEffect, useState } from "react";
import { pieceByN } from "@/game/clothes";
import { clothSvg } from "@/game/clothIcon";
import type { GameState } from "@/game/state";

/**
 * Threads in third person: one E at a shoe wall or the glasses wall opens this — nearly the whole screen of that
 * wall's pieces; tap (or click) one and your hand takes it off the wall, as pressing E at it would.
 */
export function WallPicker({ state }: { state: GameState }) {
  const [, tick] = useState(0);
  useEffect(() => { const id = window.setInterval(() => tick((n) => n + 1), 200); return () => window.clearInterval(id); }, []);
  const pk = state.thrPicker;
  const close = () => { state.thrPicker = null; if (state.uiLock === "thrPicker") state.uiLock = null; tick((n) => n + 1); };
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (state.thrPicker && (e.code === "Escape" || e.code === "KeyE")) { e.preventDefault(); e.stopPropagation(); close(); } };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  });
  if (!pk) return null;
  const title = pk.wall === "glasses" ? "Glasses" : pk.wall === "socks" ? "Socks" : pk.wall === "shoes:women" ? "Women's shoes" : "Men's shoes";
  const take = (n: number) => { state.thrPickN = n; close(); };
  return <div className="wall-pick-back" role="dialog" aria-label={title} onClick={close}>
    <div className="wall-pick" onClick={(e) => e.stopPropagation()}>
      <div className="wall-pick-head"><h2>{title}</h2><button type="button" className="wall-pick-close x-red" onClick={close} aria-label="Close">✕</button></div>
      <div className="wall-pick-grid">
        {pk.ns.map((n) => { const p = pieceByN(n); if (!p) return null; return <button key={n} type="button" className="wall-pick-card" onClick={() => take(n)}>
          <span className="wall-pick-pic" dangerouslySetInnerHTML={{ __html: clothSvg(p, 96) }} />
          <span className="wall-pick-name">{p.name}</span>
          <span className="wall-pick-price">${p.price}</span>
        </button>; })}
      </div>
    </div>
  </div>;
}
