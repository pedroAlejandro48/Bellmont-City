import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { isInGame } from "@/lib/updates";
import { downloadPack, fetchPackManifest, installedPack, openPack, packWanted, runningPack, type PackManifest } from "@/lib/pack";

/**
 * The apps' "Downloading additional files" screen (src/lib/pack.ts): when the game's files on the device aren't the
 * current ones (first opening, or a new version of them released), it covers everything — it can't be skipped — while
 * they download, then opens the game from them. In a game it waits until you're back on a home page. Checked at the
 * start and whenever updates.ts asks ("bellmont-pack-check").
 */
export function PackGate() {
  const [inGame, setInGame] = useState(isInGame);
  useEffect(() => { const f = () => setInGame(isInGame()); window.addEventListener("bellmont-ingame", f); return () => window.removeEventListener("bellmont-ingame", f); }, []);
  const [need, setNeed] = useState<PackManifest | null>(null);
  const [phase, setPhase] = useState<"idle" | "down" | "failed">("idle");
  const [done, setDone] = useState<[number, number]>([0, 0]);
  const busy = useRef(false);
  // Opening the app (or reloading it): nothing can be started until it's known whether newer files are out, so a
  // new version always downloads first, never after you've gone into a city (at most 6 s, e.g. offline).
  const [checking, setChecking] = useState(packWanted);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    if (!packWanted()) return;
    const check = async () => {
      const m = await fetchPackManifest();
      if (m && m.id !== runningPack()) setNeed(m);
    };
    const limit = window.setTimeout(() => setChecking(false), 6000), shown = window.setTimeout(() => setSlow(true), 350);
    void check().finally(() => { window.clearTimeout(limit); window.clearTimeout(shown); setChecking(false); });
    window.addEventListener("bellmont-pack-check", check);
    return () => window.removeEventListener("bellmont-pack-check", check);
  }, []);

  const run = async (m: PackManifest) => {
    if (busy.current) return;
    busy.current = true;
    try {
      if (installedPack() !== m.id) { setPhase("down"); await downloadPack(m, (d, t) => setDone([d, t])); }
      await openPack(m.id);
      setPhase("idle"); setNeed(null); // (no service worker after all: carry on with the website)
    } catch { setPhase("failed"); }
    busy.current = false;
  };
  useEffect(() => { if (need && !inGame && phase === "idle") void run(need); }, [need, inGame]); // eslint-disable-line react-hooks/exhaustive-deps

  if (phase === "idle" && (checking || (need && !inGame))) {
    // (Invisible at first, so a quick answer doesn't flash; it still holds back taps.)
    return <div className="pack-gate" style={slow ? undefined : { background: "transparent" }} role="status" aria-label="Loading…">
      {slow && <div className="pack-box"><h2>Loading…</h2></div>}
    </div>;
  }
  if (phase === "idle") return null;
  const mb = (b: number) => (b / 1048576).toFixed(1);
  const k = done[1] ? done[0] / done[1] : 0;
  return <div className="pack-gate" role="dialog" aria-modal="true" aria-label="Downloading additional files">
    <div className="pack-box">
      <h2>Downloading additional files</h2>
      <div className="pack-bar"><div style={{ width: `${Math.round(k * 100)}%` }} /></div>
      <div className="pack-count" data-no-translate>{Math.round(k * 100)}% · {mb(done[0])} / {mb(done[1])} MB</div>
      {phase === "failed" && <>
        <p className="pack-fail">Couldn't download the files. Check your internet connection.</p>
        <Button onClick={() => { setPhase("idle"); if (need) void run(need); }}>Try again</Button>
      </>}
    </div>
  </div>;
}
