import { X } from "lucide-react";
import { ItemIcon } from "@/components/ItemIcon";
import { itemInfo, type ItemKind } from "@/game/inventory";
import { DESK_MAX, keyVehicleName } from "@/game/life";
import { useEffect, useState } from "react";
import { APT_FLOORS, floorName } from "@/game/apartments";
import type { GameState } from "@/game/state";
import { fridgeOf, kitchenOf } from "@/game/aptShare";
import { FridgePanel } from "./FridgePanel";
import { pieceByN, wear } from "@/game/clothes";
import { clothSvg } from "@/game/clothIcon";
import { CANS, CAN_INFO, CAPACITY, mealEffect, type CanKind, type WareKind } from "@/game/pantry";

/**
 * Panels for life in an apartment building: the elevator's buttons (close up, when inside the car), the fridge,
 * and the night passing while asleep.
 */
export function AptPanels({ state }: { state: GameState }) {
  const [, tick] = useState(0);
  useEffect(() => { const id = window.setInterval(() => tick((n) => n + 1), 150); return () => window.clearInterval(id); }, []);
  const v = state.liftView, lock = state.uiLock;
  // A floor pressed: the car takes it (it stays lit until the car gets there); the buttons close.
  const press = (floor: number) => {
    if (!v) return;
    if (v.floors) state.liftCalls = [...state.liftCalls, { b: v.b, floor }]; else state.liftPress = [...state.liftPress, floor];
    v.stops = [...new Set([...v.stops, floor])];
    state.uiLock = null;
    tick((n) => n + 1);
  };
  return <>
    <div className={`elevator-panel ${v?.floors ? "two" : ""} ${lock === "elevator" && v ? "open" : ""}`} role="dialog" aria-label="Elevator" aria-hidden={lock !== "elevator"}>
      <button type="button" className="phone-close" aria-label="Close" onClick={() => { state.uiLock = null; tick((n) => n + 1); }}><X size={18} /></button>
      <div className="elevator-display"><span>{v ? (v.floors ? String(v.floor) : floorName(v.floor)) : ""}</span><small>{v?.dir ? (v.dir > 0 ? "▲" : "▼") : ""}</small></div>
      <div className="elevator-buttons">
        {(v?.floors ?? Array.from({ length: APT_FLOORS + 1 }, (_, k) => APT_FLOORS - k)).map((f) => <button key={f} type="button" className={`elevator-button ${v?.floor === f ? "here" : ""} ${v?.stops.includes(f) ? "lit" : ""}`} onClick={() => press(f)} aria-label={v?.floors ? `Floor ${f}` : f === 1 ? "Lobby" : f === 0 ? "Parking" : `Floor ${f}`}>
          <span>{v?.floors ? String(f) : floorName(f)}</span>
        </button>)}
      </div>
      

    </div>
    {lock === "closet" && <div className="fridge-wrap"><Wardrobe state={state} onClose={() => { state.uiLock = null; tick((n) => n + 1); }} /></div>}
    {lock === "desk" && <div className="fridge-wrap"><DeskPanel state={state} onClose={() => { state.uiLock = null; tick((n) => n + 1); }} /></div>}
    {lock === "fridge" && <div className="fridge-wrap"><FridgePanel state={state} onClose={() => { state.uiLock = null; tick((n) => n + 1); }} /></div>}
    {lock === "rack" && <div className="fridge-wrap"><RackPanel state={state} onClose={() => { state.uiLock = null; tick((n) => n + 1); }} /></div>}
    {lock === "cook" && <div className="fridge-wrap"><CookPanel state={state} onClose={() => { state.uiLock = null; tick((n) => n + 1); }} /></div>}
    {lock === "cupboard" && <div className="cupboard-hint" role="dialog" aria-label="Cupboard"><span>Click a pot or pan to take it</span><button type="button" onClick={() => { state.uiLock = null; tick((n) => n + 1); }}>Close</button></div>}
    <SleepScreen state={state} on={lock === "sleep"} />
  </>;
}

/** The closet: every piece of clothing you own (bought at Threads); tap one to put it on or take it off (the same
 * rules as the fitting room: a dress takes the place of a top and a bottom, outerwear goes over a top). */
function Wardrobe({ state, onClose }: { state: GameState; onClose: () => void }) {
  const [, tick] = useState(0);
  const owned = [...new Set(state.life.wardrobe)].map((n) => pieceByN(n)).filter((p): p is NonNullable<typeof p> => !!p);
  const wearing = state.life.wearing;
  return <div className="home-panel" role="dialog" aria-label="Closet">
    <div className="home-panel-head"><b>Closet <small className="closet-count">{owned.length}</small></b><button type="button" aria-label="Close" onClick={onClose}>✕</button></div>
    {owned.length > 0
      ? <ul className="wardrobe-grid">{owned.map((p) => <li key={p.n}><button type="button" className={wearing.includes(p.n) ? "on" : ""} onClick={() => { state.life.wearing = wear(state.life.wearing, p.n); tick((n) => n + 1); }}>
          <span className="cloth-pic" style={{ width: 52, height: 52 }} dangerouslySetInnerHTML={{ __html: clothSvg(p, 52) }} /><span>{p.name}</span></button></li>)}</ul>
      : <p className="phone-note">No clothes here yet. Bell Mall sells them.</p>}
    {wearing.length > 0 && <button type="button" className="phone-btn ghost" onClick={() => { state.life.wearing = []; tick((n) => n + 1); }}>Take everything off</button>}
  </div>;
}

/** The desk: your inventory on one side, what's on the desk on the other; tapping a thing moves it across (the
 * character puts it down on the desk or picks it up, one at a time). Keys say whose vehicle they are. */
function DeskPanel({ state, onClose }: { state: GameState; onClose: () => void }) {
  const [, tick] = useState(0);
  useEffect(() => { const id = window.setInterval(() => tick((n) => n + 1), 150); return () => window.clearInterval(id); }, []);
  const inv = state.life.inventory, a = state.invAct;
  const queued = state.deskQueue;
  // (Things on their way across already show on the other side.)
  const goingSlots = new Set([...queued.flatMap((q) => ("put" in q ? [q.put] : [])), ...(a?.desk && a.slot !== undefined && !a.done ? [a.slot] : [])]);
  const goingOff = [...queued.flatMap((q) => ("take" in q ? [q.take] : [])), ...(a?.desk?.index !== undefined && !a.done ? [a.item as ItemKind] : [])];
  const mine = inv.map((k, i) => ({ k, i })).filter((e): e is { k: ItemKind; i: number } => !!e.k && !goingSlots.has(e.i));
  const left = [...goingOff];
  const onDesk = state.life.desk.filter((k) => { const j = left.indexOf(k); if (j >= 0) { left.splice(j, 1); return false; } return true; });
  const name = (k: ItemKind) => keyVehicleName(state.life, k) ?? itemInfo(k).name;
  const row = (k: ItemKind, key: string, go: () => void) => <li key={key}><button type="button" onClick={() => { go(); tick((n) => n + 1); }}>
    <span className="desk-icon"><ItemIcon kind={k} /></span><span data-no-translate={keyVehicleName(state.life, k) ? true : undefined}>{name(k)}</span></button></li>;
  return <div className="home-panel desk-panel" role="dialog" aria-label="Desk">
    <div className="home-panel-head"><b>Desk <small className="closet-count">{state.life.desk.length}/{DESK_MAX}</small></b><button type="button" aria-label="Close" onClick={onClose}>✕</button></div>
    <div className="desk-cols">
      <section><h4>Inventory</h4>
        {mine.length ? <ul className="desk-list">{mine.map(({ k, i }) => row(k, `i${i}`, () => { state.deskQueue.push({ put: i }); }))}</ul> : <p className="phone-note">Nothing in your inventory.</p>}
      </section>
      <section><h4>On the desk</h4>
        {onDesk.length || goingSlots.size ? <ul className="desk-list">{onDesk.map((k, j) => row(k, `d${j}${k}`, () => { state.deskQueue.push({ take: k }); }))}{[...goingSlots].map((i) => inv[i] ? <li key={`g${i}`} className="going"><span className="desk-icon"><ItemIcon kind={inv[i]!} /></span><span>{name(inv[i]!)}</span></li> : null)}</ul> : <p className="phone-note">Nothing on the desk.</p>}
      </section>
    </div>
  </div>;
}

/** The counter beside the sink: take a plate, a bowl, a cup or silverware (one hand each). */
function RackPanel({ state, onClose }: { state: GameState; onClose: () => void }) {
  const k = kitchenOf(state), count = (w: WareKind) => k.rack.filter((x) => x === w).length;
  const take = (w: WareKind) => { state.kitchenAsk = { rack: w }; onClose(); };
  const newOnes = (state.groceryBag ?? []).filter((w) => w === "plate" || w === "bowl" || w === "cup" || w === "glass" || w === "silverware").length;
  const opts: [WareKind, string, string][] = [["plate", "🍽️", "Plate"], ["bowl", "🥣", "Bowl"], ["cup", "☕", "Cup"], ["glass", "🥛", "Glass"], ["silverware", "🍴", "Silverware"]];
  return <div className="home-panel" role="dialog" aria-label="Counter">
    <div className="home-panel-head"><b>Counter</b><button type="button" className="x-red" onClick={onClose} aria-label="Close"><X size={16} /></button></div>
    {newOnes > 0 && <button type="button" className="phone-btn" onClick={() => { state.kitchenAsk = { stow: true }; onClose(); }}>Put away the new ones from your bag ({newOnes})</button>}
    <div className="kitchen-choices">
      {opts.map(([w, icon, name]) => <button key={w} type="button" className="kitchen-choice" disabled={!count(w)} onClick={() => take(w)}>
        <span className="kitchen-icon">{icon}</span><span>{name}</span><small>{count(w)}</small>
      </button>)}
    </div>
  </div>;
}
/** The stove: which cans go in the pot (up to three) or pan (two), from the fridge; then it cooks. */
function CookPanel({ state, onClose }: { state: GameState; onClose: () => void }) {
  const k = kitchenOf(state), burner = state.kitchenAsk?.burner ?? 0, ware = k.stoves[burner]?.ware ?? "pot", cap = CAPACITY[ware];
  const have = CANS.map((c) => ({ c, n: fridgeOf(state).filter((f) => f === CAN_INFO[c].name).length })).filter((x) => x.n > 0);
  const [pick, setPick] = useState<CanKind[]>([]);
  const add = (c: CanKind) => { if (pick.length < cap && pick.filter((x) => x === c).length < (have.find((h) => h.c === c)?.n ?? 0)) setPick([...pick, c]); };
  const drop = (i: number) => setPick(pick.filter((_, j) => j !== i));
  const fill = mealEffect(pick.length);
  return <div className="home-panel" role="dialog" aria-label="Cook">
    <div className="home-panel-head"><b>Cook in the {ware}</b><button type="button" className="x-red" onClick={onClose} aria-label="Close"><X size={16} /></button></div>
    <p className="phone-note">Up to {cap} cans. Takes 30 minutes; take it off within 10 more or it burns.</p>
    <ul className="phone-list">{have.map(({ c, n }) => <li key={c}><span>🥫 {CAN_INFO[c].name} <small>×{n}</small></span><button type="button" className="phone-btn" disabled={pick.length >= cap} onClick={() => add(c)}>Add</button></li>)}</ul>
    <p className="phone-label">In the {ware} · {pick.length}/{cap}</p>
    {pick.length ? <div className="kitchen-picks">{pick.map((c, i) => <button key={i} type="button" className="kitchen-pick" onClick={() => drop(i)}>{CAN_INFO[c].name} ✕</button>)}</div> : <p className="phone-note">Nothing yet.</p>}
    {pick.length > 0 && <p className="phone-note">Fills {Math.round(fill.hunger)}% hunger, +{fill.thirst}% thirst, +{fill.energy}% energy.</p>}
    <button type="button" className="phone-btn" disabled={!pick.length} onClick={() => { state.kitchenAsk = { cans: pick, burner }; onClose(); }}>Open the cans and cook</button>
  </div>;
}

/** Asleep: "Zzz…" (in a room, how many are asleep of everyone there — the night passes once all are), and Get up. */
function SleepScreen({ state, on }: { state: GameState; on: boolean }) {
  const [, tick] = useState(0);
  useEffect(() => { if (!on) return; const id = window.setInterval(() => tick((n) => n + 1), 500); return () => window.clearInterval(id); }, [on]);
  const w = state.sleepWait;
  return <div className={`home-sleep ${on ? "on" : ""}`}>
    <div className="home-sleep-inner">
      <span>Zzz…</span>
      {on && w && w.total > 1 && w.asleep < w.total && <p className="home-sleep-wait">{`Waiting for everyone to sleep (${w.asleep}/${w.total})`}</p>}
      {on && <button type="button" className="phone-btn ghost home-sleep-up" onClick={() => { state.bedGetUp = true; }}>Get up</button>}
    </div>
  </div>;
}
