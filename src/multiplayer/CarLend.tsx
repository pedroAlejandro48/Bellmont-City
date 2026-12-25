// Driving someone else's car in a room: the key is the only way to drive a car, whoever bought it. A car's owner
// runs it (Car.tsx), so whoever holds its key (handed over: `carKey:@<owner's account>~<id>`) borrows it:
//   borrower — near the car (or about to be) with its key: presence `borrow` = the car's id across the room ("uid~id").
//   owner    — asked by a present player, and not in it themselves: lends it (state.lent, presence `lent` {id: peer});
//              its row goes out without a model, and their CarView follows the borrower's row (so the save keeps up).
//   borrower — seeing it lent to them: the car joins their life.cars (`from` = its id: never saved, its key opens
//              it) where it stood, locked, parked, its boot's things; they run and send it like their own.
// Done (out of the car, and walked away or the key no longer theirs) the borrower lets it go: it leaves their cars and
// the owner takes it back where it was left, as it was left. Payments stay with whoever bought it.
import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { carGid, keyOwner } from "../game/life";
import { isTrunkThing } from "../game/vehicles/trunkThings";
import { carSpec } from "../game/vehicles/carModel";
import { readTrailerWire } from "../game/vehicles/trailer";
import { footprintBlocked, type SolidBox } from "../game/config";
import type { CarWire } from "../game/vehicles/Car";
import type { GameState } from "../game/state";
import type { NamedRoom } from "../platform/realtime";

/** How near (m) its key holder asks for a car; how far they walk from it before it goes back to its owner. */
const ASK = 6, DONE = 12;

export function CarLend({ state, channel }: { state: GameState; channel: NamedRoom }) {
  const sent = useRef({ borrow: "", lent: "" });
  /** The latest row seen of every car in the room, by its id (so a borrowed car starts exactly where it stood). */
  const rows = useRef(new Map<string, CarWire>());
  const since = useRef(new Map<string, number>());
  const sepAt = useRef(0);
  const gaveBack = useRef(new Map<string, number>());
  useEffect(() => () => {
    // Leaving the room: borrowed cars go back (they're never saved), lent ones come home.
    for (let i = state.life.cars.length - 1; i >= 0; i--) if (state.life.cars[i]!.from) { state.life.cars.splice(i, 1); state.cars.splice(i, 1); }
    state.lent.clear();
  }, [state]);
  useFrame(() => {
    const uid = state.myUid, me = state.myPeer, now = Date.now();
    if (!uid || !me) return;
    const peers = channel.peers().filter((p) => !p.sameTab);
    for (const [, list] of state.remoteCars) for (const w of list) if (typeof w[17] === "string" && w[17]) {
      const old = rows.current.get(w[17]);
      rows.current.set(w[17], w[0] ? w : old ? [old[0], ...w.slice(1)] as CarWire : w);
    }
    const asks = new Map<string, string>();
    const lentBy = new Map<string, string>();
    for (const p of peers) {
      const b = p.presence["borrow"];
      if (typeof b === "string" && b) asks.set(b, p.peer);
      const l = p.presence["lent"];
      if (typeof l === "string" && l) { try { for (const [g, to] of Object.entries(JSON.parse(l) as Record<string, string>)) lentBy.set(g, to); } catch { /* ignore */ } }
    }

    // ----- parked cars never inside each other: everyone's first car starts at the same kerb, so two overlapping
    // in a room are moved apart (the one whose owner's account sorts later goes along the kerb, a car length at a
    // time, to the first free place). -----
    if (now - sepAt.current > 2000) {
      sepAt.current = now;
      const theirs: { box: SolidBox; uid: string }[] = [];
      for (const [peer, list] of state.remoteCars) {
        const by = peers.find((p) => p.peer === peer)?.by ?? "";
        for (const w of list) if (w[0]) { const sp = carSpec(w[0]); theirs.push({ box: { x: w[1], z: w[3], hx: sp.W / 2, hz: sp.L / 2 + 0.3, yaw: w[4] }, uid: by }); }
      }
      state.cars.forEach((run, i) => {
        if (state.lent.has(i) || state.life.cars[i]?.from || state.inAuto === i || run.act || Math.abs(run.speed) > 0.05) return;
        const sp = carSpec(run.model), at = (k: number): SolidBox => ({ x: run.pos.x + Math.sin(run.yaw) * k, z: run.pos.z + Math.cos(run.yaw) * k, hx: sp.W / 2, hz: sp.L / 2 + 0.3, yaw: run.yaw });
        const mineToo = state.cars.flatMap((r, j) => (j !== i && !state.lent.has(j) ? [{ x: r.pos.x, z: r.pos.z, hx: carSpec(r.model).W / 2, hz: carSpec(r.model).L / 2 + 0.3, yaw: r.yaw }] : []));
        const hit = (b: SolidBox) => footprintBlocked(b, [], [...theirs.filter((t) => t.uid < uid).map((t) => t.box), ...mineToo]);
        if (!theirs.some((t) => t.uid < uid && footprintBlocked(at(0), [], [t.box]))) return;
        for (let n = 1; n <= 10; n++) {
          const k = n * (sp.L + 0.9), b = at(k);
          if (!hit(b) && !theirs.some((t) => footprintBlocked(b, [], [t.box]))) { run.pos.x = b.x; run.pos.z = b.z; break; }
        }
      });
    }

    // ----- owner: lending my cars to whoever holds their key -----
    const lent: Record<string, string> = {};
    state.life.cars.forEach((c, i) => {
      if (c.from) return;
      const gid = carGid(uid, c), cur = state.lent.get(i), run = state.cars[i];
      if (cur) {
        const theirs = state.remoteCars.get(cur.peer)?.find((w) => w[17] === gid);
        if (theirs) cur.row = theirs;
        if (asks.get(gid) === cur.peer && peers.some((p) => p.peer === cur.peer)) { lent[gid] = cur.peer; return; }
        // Back: where and as they left it.
        state.lent.delete(i);
        const w = cur.row;
        if (w && run) {
          run.pos.set(w[1], w[2], w[3]); run.yaw = w[4]; run.susp.h = w[2]; run.speed = 0; run.engine = false; run.steer = 0;
          const f = typeof w[18] === "number" ? w[18] : 3;
          run.locked = (f & 1) === 1; run.park = (f & 2) === 2; run.gear = run.park ? 0 : 2; run.lid = typeof w[15] === "number" ? w[15] : 0;
          c.x = w[1]; c.y = w[2]; c.z = w[3]; c.yaw = w[4]; c.locked = run.locked; c.park = run.park;
          c.trunk = typeof w[16] === "string" && w[16] ? w[16].split(",").filter(isTrunkThing) : [];
        }
        return;
      }
      const who = asks.get(gid);
      // (Not while you're in it or getting in or out; and only to a player still here.)
      if (who && run && state.inAuto !== i && !run.act && peers.some((p) => p.peer === who)) {
        state.lent.set(i, { peer: who, row: null }); lent[gid] = who;
        run.engine = false; run.speed = 0; run.lid = 0;
      }
    });
    const lentText = Object.keys(lent).length ? JSON.stringify(lent) : "";
    if (lentText !== sent.current.lent) { sent.current.lent = lentText; void channel.presence({ lent: lentText }).catch(() => {}); }

    // ----- borrower: other players' cars whose key I hold -----
    let want = "";
    const held = new Set(state.life.inventory.flatMap((k) => { const o = keyOwner(k); return o?.car && o.uid !== uid ? [o.gid] : []; }));
    // Cars I have now: kept while I'm in one, or near with its key; else given back.
    for (let i = state.life.cars.length - 1; i >= 0; i--) {
      const c = state.life.cars[i]!, gid = c.from;
      if (!gid) continue;
      const run = state.cars[i], inIt = state.inAuto === i;
      const d = run ? Math.hypot(run.pos.x - state.pos.x, run.pos.z - state.pos.z) : Infinity;
      const stillMine = lentBy.get(gid) === me || now - (since.current.get(gid) ?? 0) < 3000;
      if (inIt || (held.has(gid) && d < DONE && stillMine)) { want = want || gid; continue; }
      if (state.inAuto !== null) { want = want || gid; continue; }   // (indices must hold while in another car)
      state.life.cars.splice(i, 1); state.cars.splice(i, 1);
      since.current.delete(gid); gaveBack.current.set(gid, now);
    }
    // A car of theirs I can take: lent to me now → it joins my cars where it stands.
    if (!want) for (const gid of held) {
      if (state.life.cars.some((c) => c.from === gid)) continue;
      const w = rows.current.get(gid), owner = keyOwner(`carKey:@${gid}`)!.uid;
      if (!w || !w[0] || !peers.some((p) => p.by === owner)) continue;
      // (Not again straight after giving it back: the owner's "lent to you" is still on its way out.)
      if (now - (gaveBack.current.get(gid) ?? 0) < 5000) continue;
      const near = Math.hypot(w[1] - state.pos.x, w[3] - state.pos.z) < ASK + 2;
      if (lentBy.get(gid) === me && near) {
        const f = typeof w[18] === "number" ? w[18] : 3;
        const tw = readTrailerWire(w[19]);
        state.life.cars.push({ from: gid, model: w[0], x: w[1], y: w[2], z: w[3], yaw: w[4], locked: (f & 1) === 1, park: (f & 2) === 2, trunk: typeof w[16] === "string" && w[16] ? w[16].split(",").filter(isTrunkThing) : [], ...(tw ? { trailer: { yaw: tw.yaw, ramp: tw.want } } : {}) });
        since.current.set(gid, now);
        want = gid; break;
      }
      if (Math.hypot(w[1] - state.pos.x, w[3] - state.pos.z) < ASK && state.inAuto === null) { want = gid; break; }
    }
    if (want !== sent.current.borrow) { sent.current.borrow = want; void channel.presence({ borrow: want }).catch(() => {}); }
  }, -0.98);
  return null;
}
