import { useEffect, useState } from "react";
import type { GameState } from "./state";

/** The character's colour: always the account's (blue or pink) — clothes are worn over it now. */
export const characterColor = (state: GameState) => state.bodyColor;
export function useCharacterColor(state: GameState) {
  const [c, setC] = useState(() => characterColor(state));
  useEffect(() => { const id = window.setInterval(() => setC(characterColor(state)), 500); return () => window.clearInterval(id); }, [state]);
  return c;
}
