import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { resetProgress, type SaveData } from "@/game/config";
import { createState, toSave, toast, type GameState } from "@/game/state";
import { mergeSave, newerBackup, readSave, saveRecord } from "@/game/saves";
import { bodyColor, readCloudSave, writeCloudSave, type Account } from "@/platform/account";
import { GameCanvas } from "@/game/GameCanvas";
import { Button } from "@/components/ui/button";
import { restoredSave } from "@/game/restore";
import { spendRestore, useRestores } from "@/platform/restores";
import { plusActive, plusOf } from "@/platform/plus";
import { plusStart } from "@/game/plus";
import { DeadWorldChoice } from "@/components/Restores";

/** A shared world (a multiplayer room) instead of the player's own city. */
export type WorldSlot = {
  /** Save slot for the player's progress in this world. */
  slot: string;
  /** The world every player in it shares; never changes, not even on death. */
  seed: number;
  /** The shared time of day, so everyone sees the same sky. */
  elapsed: () => number;
  /** Where a fresh (or respawning) player appears. */
  place: (save: SaveData) => SaveData;
};

/** Extra HUD and scene content, as stable component types so HUD ticks never rebuild the 3D scene. */
export type GameExtras = {
  Overlay?: ComponentType<{ state: GameState }>;
  Scene?: ComponentType<{ state: GameState }>;
  /** Shown just left of the exit button, at its height. */
  Actions?: ComponentType;
  exitNote?: string;
};

function freshSave(account: Account, world: WorldSlot | undefined, previousSeed?: number): SaveData {
  // (A new start with Bellmont Plus: $500 more in the pocket.)
  const fresh = plusStart(resetProgress(previousSeed), plusActive(plusOf(account)));
  return world ? world.place({ ...fresh, worldSeed: world.seed, elapsed: world.elapsed() }) : fresh;
}

// Signed-in game session: loads the account save (with local backup recovery) and keeps it synced.
function useCloudGame(account: Account, world?: WorldSlot) {
  const slot = world?.slot ?? "save";
  const backupKey = `bellmont-save:${account.id}${world ? `:${slot}` : ""}`;
  const [state, setState] = useState<GameState | null>(null);
  const [saving, setSaving] = useState(false);
  const [round, setRound] = useState(0);
  const writes = useRef<Promise<void>>(Promise.resolve());
  const retained = useRef<Record<string, unknown>>({});
  const activeState = useRef<GameState | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);

  // The player's own city is kept on this device first (`local`): it starts from the device's copy straight away and
  // uploads every save to the cloud as before (every 10 s, and when hidden, left or reset), so every device has it. Rooms (a `world`) stay cloud-first: other players change them.
  const local = !world;
  // (Local: whether the cloud's copy has been read since starting, so a newer one from another device is never
  // overwritten by this one.)
  const cloudChecked = useRef(!local);
  const lastCloud = useRef<{ at: number; json: string }>({ at: 0, json: "" });

  const start = useCallback((record: Record<string, unknown>, fresh: boolean) => {
    retained.current = record;
    let parsed = readSave(record);
    if (fresh) parsed = freshSave(account, world);
    else if (world) parsed = { ...parsed, worldSeed: world.seed, elapsed: world.elapsed() };
    const loaded = createState(parsed);
    loaded.bodyColor = bodyColor(account.gender); loaded.gender = account.gender ?? null; loaded.account = account;
    activeState.current = loaded;
    setState(loaded);
    return loaded;
  }, [account, world]);

  useEffect(() => {
    let cancelled = false;
    setLoadError(false);
    let onDevice: ReturnType<typeof newerBackup> = null;
    try { onDevice = newerBackup(JSON.parse(localStorage.getItem(backupKey) ?? "null"), undefined); } catch { /* no usable copy */ }
    if (local && onDevice) {
      // Straight from the device; the cloud is asked meanwhile in case another device played since.
      const kept = onDevice;
      start(kept.data, false);
      cloudChecked.current = false;
      void (async () => {
        for (let tries = 0; !cancelled && tries < 20; tries++) {
          try {
            const data = await readCloudSave(account, slot);
            if (cancelled) return;
            if (data && Date.parse(data.updated_at) > Date.parse(kept.updated_at) && JSON.stringify(data.data) !== JSON.stringify(kept.data)) {
              const now = start({ ...saveRecord(data.data) }, false);
              setRound((value) => value + 1);
              toast(now, "Loaded your newer progress from another device");
              try { localStorage.setItem(backupKey, JSON.stringify({ data: data.data, updated_at: data.updated_at })); } catch { /* */ }
            }
            if (data) lastCloud.current = { at: Date.now(), json: JSON.stringify(data.data) };
            cloudChecked.current = true;
            return;
          } catch { await new Promise((r) => setTimeout(r, 15000)); }
        }
      })();
      return () => { cancelled = true; };
    }
    (async () => {
      try {
      const data = await readCloudSave(account, slot); // Throws on read failure: never overwrite an unread save with defaults.
      if (cancelled) return;
      const backup = onDevice && (!data?.updated_at || Date.parse(onDevice.updated_at) > Date.parse(data.updated_at)) ? onDevice : null;
      if (data) lastCloud.current = { at: Date.now(), json: JSON.stringify(data.data) };
      cloudChecked.current = true;
      start({ ...saveRecord(data?.data), ...saveRecord(backup?.data) }, !data && !backup);
      } catch { if (!cancelled) setLoadError(true); }
    })();
    return () => { cancelled = true; };
  }, [account, world, slot, backupKey, loadAttempt, local, start]);

  /** Saves on this device and to the cloud (a local city skips the upload only before the cloud's copy has been read,
   *  or when nothing changed). */
  const persist = useCallback((snapshot: SaveData) => {
    const data = mergeSave(retained.current, snapshot);
    const updated_at = new Date().toISOString();
    retained.current = data;
    try { localStorage.setItem(backupKey, JSON.stringify({ data, updated_at })); } catch { /* Cloud saving still works if local storage is unavailable. */ }
    if (local) {
      const json = JSON.stringify(data);
      if (!cloudChecked.current || json === lastCloud.current.json) return writes.current.catch(() => {});
      lastCloud.current = { at: Date.now(), json };
    }
    writes.current = writes.current.catch(() => {}).then(async () => {
      setSaving(true);
      try {
        await writeCloudSave(account, data, updated_at, slot);
        setSaveError(false);
      } catch (error) {
        if (local) lastCloud.current = { at: 0, json: "" };
        setSaveError(true);
        throw error;
      } finally { setSaving(false); }
    });
    return writes.current;
  }, [account, slot, backupKey, local]);

  // (Set once the world has been reset: nothing of the old city is saved after that, not even on the way out.)
  const wiped = useRef(false);
  const save = useCallback(async () => {
    const current = activeState.current;
    if (wiped.current) return;
    if (current) await persist(toSave(current));
  }, [persist]);

  const reset = useCallback(() => {
    // (What was left lying about stays in the world after a death.)
    const prev = activeState.current, fresh = { ...freshSave(account, world, prev?.worldSeed), ...(prev ? { ground: toSave(prev).ground ?? [] } : {}) };
    retained.current = {};
    const newState = createState(fresh);
    newState.bodyColor = bodyColor(account.gender); newState.gender = account.gender ?? null; newState.account = account;
    activeState.current = newState;
    setState(newState);
    setRound((value) => value + 1);
    void persist(fresh).catch(() => {});
  }, [persist, world, account]);

  /** Uses a restore: the same game where you died — everything kept — alive with full bars, somewhere safe close by. */
  const restore = useCallback(() => {
    const prev = activeState.current;
    if (!prev || !spendRestore(account)) return;
    const back = restoredSave(toSave(prev));
    const next = createState(back);
    next.bodyColor = bodyColor(account.gender); next.gender = account.gender ?? null; next.account = account;
    activeState.current = next;
    setState(next);
    setRound((value) => value + 1);
    void persist(back).catch(() => {});
  }, [persist, account]);

  /** Reset world (the city's ⚙): a brand-new city and a fresh life — new world, nothing kept — saved on this device
   *  and to the cloud; the caller then goes back to the home page. */
  const resetWorld = useCallback(() => {
    const prev = activeState.current;
    wiped.current = true;
    retained.current = {};
    cloudChecked.current = true;
    lastCloud.current = { at: 0, json: "" };
    void persist(freshSave(account, world, prev?.worldSeed)).catch(() => {});
  }, [persist, world, account]);

  useEffect(() => {
    if (!state) return;
    const backgroundSave = () => { void save().catch(() => {}); };
    // (Every 10 s, to the device and the cloud.)
    const id = window.setInterval(backgroundSave, 10000);
    const vis = () => { if (document.visibilityState === "hidden") backgroundSave(); };
    document.addEventListener("visibilitychange", vis);
    window.addEventListener("pagehide", backgroundSave);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", vis);
      window.removeEventListener("pagehide", backgroundSave);
    };
  }, [state, save]);

  return {
    state, saving, round, loadError, saveError, setSaveError, save, reset, resetWorld, restore,
    retryLoad: () => setLoadAttempt((n) => n + 1),
  };
}

/** The signed-in game screen; `onExit` leaves the game after its final save. */
export function CloudGame({ account, onExit, world, extras }: { account: Account; onExit: () => void; world?: WorldSlot; extras?: GameExtras }) {
  const { state, saving, round, loadError, saveError, setSaveError, save, reset, resetWorld, restore, retryLoad } = useCloudGame(account, world);
  const restores = useRestores(account);
  // (Only a game that was already over when it loaded asks first; dying while playing shows the death screen.)
  const loadedDead = useMemo(() => !!state && state.health === 0, [state]);
  if (loadError) return <div className="auth-bg fit-screen flex flex-col items-center justify-center gap-4 text-foreground">
    <p>Could not load your progress. Your saved game has not been changed.</p>
    <Button onClick={() => retryLoad()}>Retry loading</Button>
  </div>;

  if (!state)
    return (
      <div className="auth-bg fit-screen flex items-center justify-center font-display text-2xl text-foreground">
        Loading your world…
      </div>
    );

  // Your own world, left after dying (Continue): Restore progress or Create new world, before anything else.
  if (!world && loadedDead) return <DeadWorldChoice restores={restores} onRestore={restore} onNew={reset} onBack={onExit} />;

  return (
    <><GameCanvas
      key={round}
      state={state}
      saving={saving}
      exitLabel="Exit"
      extras={extras}
      onDeath={() => { void save().catch(() => {}); }}
      restores={restores}
      onRestore={restore}
      // Continue: in a room, a new life there; in your own world, back to the home page with the world kept as it
      // was (Your world then offers to restore it or start a new one).
      onReset={world ? reset : () => { void save().catch(() => {}); onExit(); }}
      onResetWorld={world ? undefined : () => { resetWorld(); onExit(); }}
      onSignOut={() => {
        // Straight back to the menu: the game is saved on the way out (on this device at once, to the cloud in
        // the background), with nothing to wait for.
        void save().catch(() => {});
        onExit();
      }}
    />{saveError && <div role="alert" className="hud-panel fixed left-4 top-20 z-30 max-w-[calc(100%-2rem)] space-y-2 p-3 text-sm text-foreground">
      <p>Cloud save failed. Retrying; keep this tab open.</p>
      <Button onClick={() => { void save().catch(() => {}); }} variant="outline" size="sm">Retry save</Button>
    </div>}</>
  );
}
