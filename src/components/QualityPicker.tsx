import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useBack } from "@/lib/useBack";
import { ChevronDown, Gauge, RotateCcw, Settings } from "lucide-react";
import { QUALITIES, readQuality, saveQuality, softwareRendering, type Quality } from "@/game/quality";

const LABEL: Record<Quality, string> = { low: "Low", medium: "Medium", high: "High" };
const HINT: Record<Quality, string> = {
  low: "Low: lower resolution and fewer details, for slower phones and computers (uses less memory).",
  medium: "Medium: good looks that run smoothly on most devices.",
  high: "High: the sharpest picture and finest shadows, for fast devices.",
};

/** "Device speed" on the pages before the game: Low, Medium or High graphics, kept in this browser. */
export function QualityPicker() {
  const [quality, setQuality] = useState<Quality>(readQuality);
  const [software] = useState(softwareRendering);
  // On a phone: a button (the icon and "Device speed") in the top right corner that drops the three choices down;
  // picking one lights it up, then they fold back up.
  const [compact] = useState(() => typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches);
  const [open, setOpen] = useState(false);
  const closing = useRef<number | undefined>(undefined);
  const choices = <div className="flex overflow-hidden rounded-md border border-input" role="radiogroup" aria-label="Device speed">
    {QUALITIES.map((q, i) => <button key={q} type="button" role="radio" aria-checked={quality === q} title={HINT[q]}
      onClick={() => { saveQuality(q); setQuality(q); if (compact) { window.clearTimeout(closing.current); closing.current = window.setTimeout(() => setOpen(false), 380); } }}
      className={`px-2.5 py-1 text-xs font-semibold transition-colors ${i > 0 ? "border-l border-input" : ""} ${quality === q ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-foreground/5"}`}>{LABEL[q]}</button>)}
  </div>;
  return <div className={`quality-picker fixed right-3 top-3 z-30 flex max-w-[calc(100vw-1.5rem)] flex-col items-end gap-1.5 ${compact ? "compact" : ""}`}>
  {compact ? <>
    <button type="button" className="quality-toggle hud-panel flex items-center gap-2 px-3 text-foreground" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
      <Gauge className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
      <span className="whitespace-nowrap text-xs text-muted-foreground">Device speed</span>
      <ChevronDown className={`h-3.5 w-3.5 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
    </button>
    <div className={`quality-drop hud-panel p-1.5 ${open ? "open" : ""}`} aria-hidden={!open}>{choices}</div>
  </> : <div className="hud-panel flex items-center gap-2 px-2.5 py-1.5 text-foreground">
    <Gauge className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
    <span className="whitespace-nowrap text-xs text-muted-foreground">Device speed</span>
    {choices}
  </div>}
  {software && <p className="gpu-warning hud-panel px-2.5 py-1.5 text-[11px] leading-snug text-foreground">This browser isn't using your graphics card, so the game will be slow. In Chrome or Edge: <b>Settings → System → “Use graphics acceleration when available”</b>, then restart the browser.</p>}
  </div>;
}

/** "Device speed" inside a game (an item of the ⚙ menu): tapping it turns the menu into just Low / Medium / High
 * (the current one yellow); picking one — or the same again — closes the menu. A new speed is saved and the game is
 * redrawn with it at once — the same game, rebuilt behind the loading sign (GameCanvas listens for
 * "bellmont-quality-change"). */
export function SpeedChoices({ onDone }: { onDone: () => void }) {
  const current = readQuality();
  // (A tapped choice shows pressed — sunk in, with a shadow — for a moment before the menu closes.)
  const [pressed, setPressed] = useState<Quality | null>(null);
  return <>{QUALITIES.map((q) => <li key={q}><button type="button" role="menuitemradio" aria-checked={current === q} title={HINT[q]}
    disabled={pressed !== null}
    onClick={() => {
      setPressed(q);
      window.setTimeout(() => { if (q !== current) { saveQuality(q); window.dispatchEvent(new Event("bellmont-quality-change")); } onDone(); }, 160);
    }}
    className={`w-full px-3 py-2 text-left font-semibold transition-[background-color,box-shadow] active:bg-black/45 active:shadow-[inset_0_3px_10px_rgba(0,0,0,0.9)] ${pressed === q ? "shadow-[inset_0_3px_10px_rgba(0,0,0,0.9)] brightness-90" : ""} ${current === q ? "bg-primary text-primary-foreground" : pressed === q ? "bg-black/45 text-foreground" : "text-foreground hover:bg-foreground/5"}`}>{LABEL[q]}</button></li>)}</>;
}
export const SPEED_ITEM = "flex w-full items-center gap-2 px-3 py-2 text-left text-foreground hover:bg-foreground/5";

/** The ⚙ beside Exit in your own city (rooms have their own menu, with the same item in it). */
export function GameSettingsMenu({ onResetWorld }: { onResetWorld?: (() => void) | undefined } = {}) {
  const [open, setOpen] = useState(false), [speed, setSpeed] = useState(false), [sure, setSure] = useState(false);
  useBack(open, () => setOpen(false)); // (back closes it, staying in the game)
  return <div className="pointer-events-auto relative">
    <Button size="icon" className="h-8 w-8 sm:h-9 sm:w-9" aria-label="Settings" aria-expanded={open} onClick={() => { setOpen((v) => !v); setSpeed(false); setSure(false); }}><Settings aria-hidden /></Button>
    {open && <ul className="hud-panel absolute right-0 top-full z-30 mt-2 w-max py-1.5 text-sm">
      {speed ? <SpeedChoices onDone={() => { setOpen(false); setSpeed(false); }} />
        : <><li><button type="button" className={SPEED_ITEM} onClick={() => setSpeed(true)}><Gauge className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />Device speed</button></li>
          {onResetWorld && <li>
            <button type="button" className={`${SPEED_ITEM} reset-world`} onClick={() => setSure((v) => !v)}><RotateCcw className="h-4 w-4 shrink-0" aria-hidden />Reset world</button>
            {/* (Asks like Delete room: the question, then No / Yes side by side; Yes starts the city over and goes home.) */}
            {sure && <div className="friend-actions reset-sure">
              <span>Are you sure?</span>
              <span className="sure-row"><button type="button" className="pill grey" onClick={() => setSure(false)}>No</button>
              <button type="button" className="pill red" onClick={() => { setSure(false); setOpen(false); onResetWorld(); }}>Yes</button></span>
            </div>}
          </li>}</>}
    </ul>}
  </div>;
}
