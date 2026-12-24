import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { keyVehicleName } from "@/game/life";
import { ITEMS, addItem, itemInfo, trashShape, type ItemKind } from "@/game/inventory";
import { toast } from "@/game/state";
import { ItemIcon } from "@/components/ItemIcon";
import { heldSlotOf, pressInventorySlot } from "@/game/invRuntime";
import type { GameState } from "@/game/state";

/**
 * The inventory: a button on the HUD (beside the cash and level) that opens a 3 × 3 grid. Each slot shows its
 * number key in the corner; pressing the number (or tapping the slot) takes the thing out or puts it away. The
 * thing in hand is outlined; trash in hand shows on the button.
 */
export function InventoryButton({ state }: { state: GameState }) {
  const [, tick] = useState(0);
  useEffect(() => { const id = window.setInterval(() => tick((n) => n + 1), 150); return () => window.clearInterval(id); }, []);
  const held = heldSlotOf(state), kind = held !== null ? state.life.inventory[held] : null;
  const toggle = () => { state.inventoryOpen = !state.inventoryOpen; if (state.inventoryOpen) state.keys.clear(); tick((n) => n + 1); };
  const keyName = keyVehicleName(state.life, kind);
  const buttonRef = useRef<HTMLButtonElement>(null), slotRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const anchor = keyName ? (state.inventoryOpen && held !== null ? slotRefs.current[held] ?? null : buttonRef.current) : null;
  return <div className="inventory-anchor">
    {keyName && <KeyLabel name={keyName} anchor={anchor} />}
    <button ref={buttonRef} type="button" className={`hud-panel hud-square inventory-button pointer-events-auto ${state.inventoryOpen ? "on" : ""}`} aria-label="Inventory (I)" aria-expanded={state.inventoryOpen} onClick={toggle}>
      <span className="inventory-button-icon" aria-hidden>{state.heldTrash ? <ItemIcon kind={state.heldTrash} /> : kind ? <ItemIcon kind={kind} /> : <GridIcon />}</span>
      <span>I</span>
    </button>
    {/* All nine slots in a row above the health bars (no panel behind them). */}
    <div className={`inventory-grid pointer-events-auto ${state.inventoryOpen ? "open" : ""}`} role="dialog" aria-label="Inventory" aria-hidden={!state.inventoryOpen}>
      <div className="inventory-slots">
        {/* The nine, and above them a worn bag's and a suitcase's slots: rows of nine, the first just above. */}
        {slotOrder(state.life.inventory.length).map((i) => { const k = state.life.inventory[i] ?? null; return <button key={i} ref={(el) => { slotRefs.current[i] = el; }} type="button" className={`inventory-slot ${i >= 9 ? "extra" : ""} ${held === i ? "held" : ""} ${k ? "" : "empty"}`} aria-label={k ? `${i + 1}: ${itemInfo(k).name}` : `${i + 1}: empty`}
          style={i % 9 === 0 ? { gridColumnStart: 1 } : undefined}
          onClick={() => { pressInventorySlot(state, i); state.inventoryOpen = false; tick((n) => n + 1); }}>
          {i < 9 && <span className="inventory-num">{i + 1}</span>}
          {k && <span className="inventory-icon" aria-hidden><ItemIcon kind={k} /></span>}
          {k && <span className="inventory-name">{itemInfo(k).name}</span>}
        </button>; })}
      </div>
      {/* A watch on the wrist (Bell Mall): taken off into a free slot. */}
      {state.life.watch && <button type="button" className="phone-btn inventory-watch" onClick={() => {
        const w = state.life.watch!;
        if (addItem(state.life.inventory, `mall:${w}` as ItemKind) < 0) { toast(state, "Your inventory is full", "warn"); return; }
        state.life.watch = null; tick((n) => n + 1);
      }}>Take off watch</button>}
      {(state.heldTrash ?? state.heldTrashL) && <p className="inventory-note">{trashShape((state.heldTrash ?? state.heldTrashL)!) === "can" ? "Holding an empty can: Q puts it down, an empty slot keeps it." : "Holding an empty bottle: Q puts it down, an empty slot keeps it."}</p>}
    </div>
  </div>;
}

/** The vehicle a key in hand belongs to, centred over its slot (or the inventory button), kept on the screen. */
function KeyLabel({ name, anchor }: { name: string; anchor: HTMLElement | null }) {
  const el = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const d = el.current; if (!d) return;
    if (!anchor) { d.style.visibility = "hidden"; return; }
    const r = anchor.getBoundingClientRect(), w = d.offsetWidth, h = d.offsetHeight, vw = window.innerWidth;
    d.style.left = `${Math.round(Math.max(6, Math.min(vw - w - 6, r.left + r.width / 2 - w / 2)))}px`;
    d.style.top = `${Math.round(Math.max(6, r.top - h - 6))}px`;
    d.style.visibility = "visible";
  });
  // In a portal: the HUD row is translated, which would make it the fixed label's containing block.
  return createPortal(<div ref={el} className="key-label" data-no-translate style={{ visibility: "hidden" }}>{name}</div>, document.body);
}

function GridIcon() {
  return <svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden>{[3, 10, 17].flatMap((x) => [3, 10, 17].map((y) => <rect key={`${x}-${y}`} x={x} y={y} width="5" height="5" rx="1.2" fill="currentColor" />))}</svg>;
}

/** Slots in the order drawn: the extra rows from the top one down, then the nine. */
function slotOrder(n: number) {
  const rows: number[][] = [];
  for (let i = 9; i < n; i += 9) rows.push(Array.from({ length: Math.min(9, n - i) }, (_, j) => i + j));
  return [...rows.reverse().flat(), ...Array.from({ length: Math.min(9, n) }, (_, j) => j)];
}
