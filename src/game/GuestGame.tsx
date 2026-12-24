// Guest play: no account, progress kept in this browser only.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { resetProgress, type SaveData } from "@/game/config";
import { createState, toSave, type GameState } from "@/game/state";
import { mergeSave, readSave, saveRecord } from "@/game/saves";
import { GameCanvas } from "@/game/GameCanvas";
import { restoredSave } from "@/game/restore";
import { spendRestore, useRestores } from "@/platform/restores";
import { DeadWorldChoice } from "@/components/Restores";

const KEY = "bellmont-preview-save";

function loadLocal(): Record<string, unknown> {
  try { return saveRecord(JSON.parse(localStorage.getItem(KEY) ?? "null")); } catch { return {}; }
}

function initialState(): GameState {
  const stored = loadLocal();
  const parsed = readSave(stored);
  if (Object.keys(stored).length === 0) parsed.worldSeed = resetProgress().worldSeed ?? 1337;
  return createState(parsed);
}

export function GuestGame({ onExit }: { onExit: () => void }) {
  const [state, setState] = useState(initialState);
  const [round, setRound] = useState(0);
  const active = useRef(state);

  const persist = useCallback((snapshot: SaveData) => {
    try { localStorage.setItem(KEY, JSON.stringify(mergeSave(loadLocal(), snapshot))); } catch { /* Guests still play without storage. */ }
  }, []);
  // (Set once the world has been reset: the old city is never saved again, not even on the way out.)
  const wiped = useRef(false);
  const save = useCallback(() => { if (active.current && !wiped.current) persist(toSave(active.current)); }, [persist]);

  useEffect(() => {
    active.current = state;
    const id = window.setInterval(save, 10000);
    // (Closing or leaving the tab saves too: nothing put down or picked up just before is lost.)
    const hidden = () => { if (document.visibilityState === "hidden") save(); };
    window.addEventListener("pagehide", save); document.addEventListener("visibilitychange", hidden);
    return () => { window.clearInterval(id); window.removeEventListener("pagehide", save); document.removeEventListener("visibilitychange", hidden); };
  }, [state, save]);
  const reset = useCallback(() => {
    // (What was left lying about stays in the world after a death.)
    const prev = active.current, fresh = { ...resetProgress(prev?.worldSeed), ...(prev ? { ground: toSave(prev).ground ?? [] } : {}) };
    try { localStorage.removeItem(KEY); } catch { /* ignore */ }
    setState(createState(fresh));
    setRound((n) => n + 1);
    persist(fresh);
  }, [persist]);

  const restores = useRestores(null);
  const loadedDead = useMemo(() => state.health === 0, [state]);
  const restore = useCallback(() => {
    const prev = active.current;
    if (!prev || !spendRestore(null)) return;
    const back = restoredSave(toSave(prev));
    setState(createState(back));
    setRound((n) => n + 1);
    persist(back);
  }, [persist]);
  if (loadedDead) return <DeadWorldChoice restores={restores} onRestore={restore} onNew={reset} onBack={onExit} />;

  return (
    <GameCanvas
      restores={restores}
      onRestore={restore}
      key={round}
      state={state}
      saving={false}
      exitLabel="Exit"
      onDeath={save}
      onReset={() => { save(); onExit(); }}
      onResetWorld={() => {
        // Reset world: the browser's copy is wiped, so the next game starts a brand-new city and life.
        wiped.current = true;
        try { localStorage.removeItem(KEY); } catch { /* ignore */ }
        onExit();
      }}
      onSignOut={() => { save(); onExit(); }}
    />
  );
}
