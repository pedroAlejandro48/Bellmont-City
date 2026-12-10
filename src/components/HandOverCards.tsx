import { useEffect, useRef, useState } from "react";
import type { GameState } from "@/game/state";

/** How long a hand-over card stays before it goes by itself (ms). */
const CARD_MS = 12000;

/**
 * Offers from other players in a room (multiplayer/HandOver): "<name> wants to give you <thing>" with ✅ (take it:
 * both play the hand-over) and ❌ (the card just goes) on the right. A card fades out by itself after a while, and
 * goes at once if the offer is taken back.
 */
export function HandOverCards({ state }: { state: GameState }) {
  const [, tick] = useState(0);
  const seen = useRef(new Map<string, number>());
  const [gone, setGone] = useState<Set<string>>(() => new Set());
  useEffect(() => { const id = window.setInterval(() => tick((n) => n + 1), 200); return () => window.clearInterval(id); }, []);
  const now = Date.now();
  const cards = state.giveIn.filter((o) => {
    if (!seen.current.has(o.id)) seen.current.set(o.id, now);
    return !gone.has(o.id) && now - seen.current.get(o.id)! < CARD_MS;
  });
  if (!cards.length) return null;
  const answer = (id: string, yes: boolean) => { state.giveAnswer = { id, yes }; setGone((g) => new Set(g).add(id)); };
  return <div className="handover-cards pointer-events-auto">
    {cards.map((o) => <div key={o.id} className={`handover-card ${now - seen.current.get(o.id)! > CARD_MS - 600 ? "leaving" : ""}`} role="alert">
      <p><b data-no-translate>{state.peerNames.get(o.from) ?? "Someone"}</b> <span>wants to give you</span> <b data-no-translate>{o.name}</b></p>
      <button type="button" className="handover-yes" aria-label="Accept" onClick={() => answer(o.id, true)}>✅</button>
      <button type="button" className="handover-no" aria-label="Reject" onClick={() => answer(o.id, false)}>❌</button>
    </div>)}
  </div>;
}
