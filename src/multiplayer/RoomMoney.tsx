// Money between a room's players (platform/transfers): fills state.roomMoney for the Bank app and moves the money
// that comes in — a send to you, or your request someone accepted — into your bank, with a notice for each step.
// Everything is from and to the bank account; nobody can send or accept more than they have there.
import { useEffect, useRef } from "react";
import { record } from "@/game/life";
import { timeInfo } from "@/game/config";
import { toast, type GameState } from "@/game/state";
import { watchMembers } from "@/platform/rooms";
import { MAX_TRANSFER, newTransfer, step, watchTransfers, type Transfer } from "@/platform/transfers";
import type { NamedRoom } from "@/platform/realtime";

export const moneyText = (cents: number) => `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const bankCents = (state: GameState) => Math.round(state.life.bank * 100);
const notEnough = (state: GameState) => `You don't have enough money. Your bank has ${moneyText(Math.max(0, bankCents(state)))}.`;

export function RoomMoney({ state, code, uid, name, channel }: { state: GameState; code: string; uid: string; name: string; channel: NamedRoom }) {
  const seen = useRef(new Set<string>());
  useEffect(() => {
    const day = () => timeInfo(state.elapsed).day;
    const change = (cents: number, label: string) => { state.life.bank = Math.round(state.life.bank * 100 + cents) / 100; record(state.life, day(), label, cents / 100); };
    const nameOf = (id: string, fallback: string) => state.roomMoney?.members.find((m) => m.uid === id)?.name || fallback || "Someone";
    const money: GameState["roomMoney"] & object = {
      uid, members: [], online: new Set(), list: [],
      async send(to, cents) {
        if (!(cents > 0)) return "Enter an amount.";
        if (cents > MAX_TRANSFER) return `You can send up to ${moneyText(MAX_TRANSFER)}.`;
        if (cents > bankCents(state)) return notEnough(state);
        const toName = nameOf(to, "");
        change(-cents, `Sent to ${toName}`);
        try { await newTransfer(code, { kind: "send", from: uid, to, fromName: name, toName, amount: cents }); }
        catch { change(cents, `Refund: couldn't send to ${toName}`); return "Couldn't send it. Check your connection and try again."; }
        toast(state, "Money sent", "money", `${moneyText(cents)} sent to ${toName}`);
        return null;
      },
      async request(to, cents) {
        if (!(cents > 0)) return "Enter an amount.";
        if (cents > MAX_TRANSFER) return `You can request up to ${moneyText(MAX_TRANSFER)}.`;
        const toName = nameOf(to, "");
        try { await newTransfer(code, { kind: "request", from: uid, to, fromName: name, toName, amount: cents }); }
        catch { return "Couldn't send the request. Check your connection and try again."; }
        toast(state, "Request sent", "money", `Asked ${toName} for ${moneyText(cents)}`);
        return null;
      },
      async answer(id, accept) {
        const t = money.list.find((x) => x.id === id);
        if (!t || t.status !== "pending" || t.to !== uid) return "This request isn't open any more.";
        if (accept && t.amount > bankCents(state)) return notEnough(state);
        if (!(await step(code, id, "pending", accept ? "accepted" : "denied"))) return "This request isn't open any more.";
        const who = nameOf(t.from, t.fromName);
        if (accept) { change(-t.amount, `Paid ${who}'s request`); toast(state, "Request accepted", "money", `You paid ${who} ${moneyText(t.amount)}`); }
        else toast(state, "Request denied", "info", `${who} asked for ${moneyText(t.amount)}`);
        return null;
      },
    };
    state.roomMoney = money;
    const busy = new Set<string>();
    const handle = async (t: Transfer) => {
      if (busy.has(t.id)) return;
      if (t.to === uid && t.kind === "send" && t.status === "sent") {
        busy.add(t.id);
        if (await step(code, t.id, "sent", "received")) { const who = nameOf(t.from, t.fromName); change(t.amount, `Received from ${who}`); toast(state, "Money received", "money", `${who} sent you ${moneyText(t.amount)}`); }
        busy.delete(t.id);
      } else if (t.to === uid && t.kind === "request" && t.status === "pending" && !seen.current.has(t.id)) {
        seen.current.add(t.id);
        toast(state, "Money request", "money", `${nameOf(t.from, t.fromName)} requested ${moneyText(t.amount)}. Open the Bank app to accept or deny.`);
      } else if (t.from === uid && t.kind === "request" && (t.status === "accepted" || t.status === "denied")) {
        busy.add(t.id);
        const ok = t.status === "accepted";
        if (await step(code, t.id, t.status, ok ? "paid" : "closed")) {
          const who = nameOf(t.to, t.toName);
          if (ok) { change(t.amount, `Received from ${who} (your request)`); toast(state, "Request accepted", "money", `${who} paid you ${moneyText(t.amount)}`); }
          else toast(state, "Request denied", "warn", `${who} denied your request for ${moneyText(t.amount)}`);
        }
        busy.delete(t.id);
      }
    };
    const stopT = watchTransfers(code, uid, (list) => { money.list = list; for (const t of list) void handle(t); });
    const stopM = watchMembers(code, (ms) => { money.members = ms.map((m) => ({ uid: m.uid, name: m.name, photo: m.photo })); });
    const onlineId = window.setInterval(() => { money.online = new Set(channel.peers().flatMap((p) => (p.by && p.presence["away"] !== true ? [p.by] : []))); }, 1000);
    return () => { stopT(); stopM(); window.clearInterval(onlineId); if (state.roomMoney === money) state.roomMoney = null; };
  }, [state, code, uid, name, channel]);
  return null;
}
