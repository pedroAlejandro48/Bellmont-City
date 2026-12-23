import { useEffect, useRef, useState } from "react";
import { ScanLine, ShoppingBag } from "lucide-react";
import { ItemIcon } from "@/components/ItemIcon";
import { itemInfo, type ItemKind } from "@/game/inventory";
import type { GameState } from "@/game/state";

/**
 * Working Fresh Market's till: the customer's basket, the scanner and the bag. Drag each thing out of the basket
 * and hold it over the scanner for SCAN_MS (a red line sweeps up and down; taken off sooner, it starts again; then it
 * beeps green) and drop it in the bag — your arm moves it in the store as it goes in. Done
 * lights up once everything is in the bag; it hands the bag over.
 */
const SCAN_MS = 1000;
export function ScanPanel({ state }: { state: GameState }) {
  const [, redraw] = useState(0);
  useEffect(() => { const id = window.setInterval(() => redraw((n) => n + 1), 120); return () => window.clearInterval(id); }, []);
  const scan = state.groceryScan;
  const scanner = useRef<HTMLDivElement>(null), bag = useRef<HTMLDivElement>(null), root = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ i: number; x: number; y: number; scanned: boolean; over: number | null } | null>(null);
  // Held over the scanner long enough: scanned (checked as the panel redraws, so holding still counts).
  useEffect(() => { if (drag && !drag.scanned && drag.over !== null && Date.now() - drag.over >= SCAN_MS) { setDrag({ ...drag, scanned: true, over: null }); setBeep(Date.now()); } });
  const [beep, setBeep] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  if (!scan) return null;
  const kinds = scan.items as ItemKind[];
  const inside = (el: HTMLDivElement | null, x: number, y: number) => { if (!el) return false; const r = el.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; };
  const rel = (x: number, y: number) => { const r = root.current?.getBoundingClientRect(); return { x: x - (r?.left ?? 0), y: y - (r?.top ?? 0) }; };
  const left = kinds.map((k, i) => ({ k, i })).filter(({ i }) => !scan.bagged.includes(i) && drag?.i !== i);
  const all = scan.bagged.length === scan.items.length;
  const move = (e: React.PointerEvent) => {
    if (!drag) return;
    const r = rel(e.clientX, e.clientY);
    // Over the scanner: the time starts (kept while it stays there); off it before it's scanned, it starts again.
    const on = inside(scanner.current, e.clientX, e.clientY);
    let scanned = drag.scanned, over = on ? drag.over ?? Date.now() : null;
    if (!scanned && over !== null && Date.now() - over >= SCAN_MS) { scanned = true; over = null; setBeep(Date.now()); }
    setDrag({ ...drag, x: r.x, y: r.y, scanned, over: scanned ? null : over });
  };
  const drop = (e: React.PointerEvent) => {
    if (!drag) return;
    if (inside(bag.current, e.clientX, e.clientY)) {
      if (drag.scanned) { scan.bagged.push(drag.i); setNote(null); }
      else setNote("Scan it first: hold it over the scanner");
    }
    setDrag(null);
  };
  return <div ref={root} className="scan-panel hud-panel pointer-events-auto" onPointerMove={move} onPointerUp={drop} onPointerCancel={() => setDrag(null)} style={{ touchAction: "none" }}>
    <div className="scan-head"><b>Checkout</b><span>{scan.bagged.length} / {scan.items.length}</span></div>
    <div className="scan-row">
      <div className="scan-basket">
        <span className="scan-label">Basket</span>
        <div className="scan-items">{left.map(({ k, i }) => <button key={i} type="button" className="scan-item" aria-label={itemInfo(k).name}
          onPointerDown={(e) => { root.current?.setPointerCapture?.(e.pointerId); const r = rel(e.clientX, e.clientY); setDrag({ i, x: r.x, y: r.y, scanned: false, over: null }); }}>
          <ItemIcon kind={k} /></button>)}</div>
      </div>
      <div ref={scanner} className={`scan-scanner ${Date.now() - beep < 400 ? "beep" : ""} ${drag?.over != null ? "scanning" : ""}`}>{drag?.over != null && <i key={drag.over} className="scan-beam" />}<ScanLine size={30} /><span className="scan-label">Scanner</span></div>
      <div ref={bag} className="scan-bag"><ShoppingBag size={34} /><span className="scan-label">Bag</span>
        <div className="scan-bagged">{scan.bagged.map((i) => <span key={i}><ItemIcon kind={kinds[i]!} /></span>)}</div></div>
    </div>
    {note && <p className="scan-note">{note}</p>}
    <button type="button" className={`phone-btn scan-done ${all ? "" : "waiting"}`} disabled={!all || scan.done} onClick={() => { if (all) scan.done = true; }}>Done</button>
    {drag && <div className={`scan-drag ${drag.scanned ? "ok" : ""}`} style={{ left: drag.x, top: drag.y }}><ItemIcon kind={kinds[drag.i]!} /></div>}
  </div>;
}
