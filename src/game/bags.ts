// Bell Mall's bags (pure): a worn backpack or purse and a suitcase in the left hand add slots to the inventory —
// kept in life.inventory right after the nine (the worn bag's first, then the suitcase's), so every slot works the
// same; taking one off or letting go of it takes its slots (and what's in them) out again.
import { SLOTS, type Inventory, type ItemKind } from "./inventory";
import { BAG_SLOTS, mallItem } from "./mallShop";
import type { Life } from "./life";

const slotsOf = (id: string) => { const it = mallItem(id); return it ? BAG_SLOTS[it.kind] ?? 0 : 0; };
const fill = (items: readonly ItemKind[], n: number): Inventory => Array.from({ length: n }, (_, i) => items[i] ?? null);

/** Where an inventory slot that was at `slot` is after `n` slots were added (n > 0) or taken out (n < 0) at `at`;
 * null when it was one of those taken out. */
export function movedSlot(slot: number | null, at: number, n: number): number | null {
  if (slot === null || slot < at) return slot;
  if (n < 0 && slot < at - n) return null;
  return slot + n;
}
/** Puts a backpack or purse on: its slots come in after the nine. Returns where they start. */
export function wearBag(life: Life, id: string, items: readonly ItemKind[]) {
  const n = slotsOf(id);
  life.inventory.splice(SLOTS, 0, ...fill(items, n));
  life.bag = { id, n };
  return { at: SLOTS, n };
}
/** Takes the worn bag off: its slots (what's in them) leave the inventory with it. */
export function takeOffBag(life: Life): { id: string; items: ItemKind[]; at: number; n: number } | null {
  const b = life.bag;
  if (!b) return null;
  const items = life.inventory.splice(SLOTS, b.n).filter((k): k is ItemKind => !!k);
  life.bag = null;
  return { id: b.id, items, at: SLOTS, n: b.n };
}
/** Takes hold of a suitcase: its slots come in after the worn bag's. */
export function holdCase(life: Life, id: string, items: readonly ItemKind[]) {
  const n = slotsOf(id), at = SLOTS + (life.bag?.n ?? 0);
  life.inventory.splice(at, 0, ...fill(items, n));
  life.suitcase = { id, n };
  return { at, n };
}
export function letGoCase(life: Life): { id: string; items: ItemKind[]; at: number; n: number } | null {
  const c = life.suitcase;
  if (!c) return null;
  const at = SLOTS + (life.bag?.n ?? 0), items = life.inventory.splice(at, c.n).filter((k): k is ItemKind => !!k);
  life.suitcase = null;
  return { id: c.id, items, at, n: c.n };
}
