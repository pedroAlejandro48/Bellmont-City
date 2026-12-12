// Money between players of a room (rooms/<CODE>/transfers/<id>). Only the two players named in one can read it.
//   send:    the sender's bank pays at once, the document says "sent"; the receiver's game takes it ("received") and
//            adds it to their bank — as soon as they're in the room (at once if they're there now).
//   request: "pending" until the asked player accepts ("accepted": their bank pays) or denies ("denied"); the asker's
//            game then takes the money ("paid") or just the news ("closed").
// Each step is a transaction on the document's status, so money moves exactly once whatever arrives twice.
import { addDoc, collection, doc, onSnapshot, query, runTransaction, where } from "firebase/firestore";
import { firestore } from "./firebase";
import { serverNow } from "@/lib/serverTime";

/** Up to $3,000 a transfer, in cents. */
export const MAX_TRANSFER = 300000;
export type TransferStatus = "sent" | "received" | "pending" | "accepted" | "paid" | "denied" | "closed";
export type Transfer = { id: string; kind: "send" | "request"; from: string; to: string; fromName: string; toName: string; amount: number; status: TransferStatus; at: number };

const STATUSES: TransferStatus[] = ["sent", "received", "pending", "accepted", "paid", "denied", "closed"];
function read(id: string, v: Record<string, unknown>): Transfer | null {
  const kind = v["kind"], status = v["status"], amount = v["amount"];
  if ((kind !== "send" && kind !== "request") || !STATUSES.includes(status as TransferStatus) || typeof amount !== "number") return null;
  const s = (k: string) => (typeof v[k] === "string" ? v[k] as string : "");
  return { id, kind, from: s("from"), to: s("to"), fromName: s("fromName"), toName: s("toName"), amount, status: status as TransferStatus, at: typeof v["at"] === "number" ? v["at"] : 0 };
}

/** Every transfer to or from `uid` in the room, live (two queries: the rules only let you read your own). */
export function watchTransfers(code: string, uid: string, on: (list: Transfer[]) => void) {
  const col = collection(firestore, "rooms", code, "transfers");
  const parts: [Transfer[], Transfer[]] = [[], []];
  const emit = () => on([...parts[0], ...parts[1]].sort((a, b) => b.at - a.at));
  const stops = (["to", "from"] as const).map((f, i) => onSnapshot(query(col, where(f, "==", uid)), (snap) => {
    parts[i] = snap.docs.flatMap((d) => { const t = read(d.id, d.data()); return t ? [t] : []; });
    emit();
  }, () => {}));
  return () => stops.forEach((s) => s());
}

export function newTransfer(code: string, t: Omit<Transfer, "id" | "status" | "at">) {
  return addDoc(collection(firestore, "rooms", code, "transfers"), { ...t, status: t.kind === "send" ? "sent" : "pending", at: serverNow() });
}

/** Moves a transfer from `from` to `to`; true only for the one call that made the change. */
export async function step(code: string, id: string, from: TransferStatus, to: TransferStatus) {
  try {
    return await runTransaction(firestore, async (tx) => {
      const ref = doc(firestore, "rooms", code, "transfers", id), snap = await tx.get(ref);
      if (!snap.exists() || snap.data()["status"] !== from) return false;
      tx.update(ref, { status: to });
      return true;
    });
  } catch { return false; }
}
