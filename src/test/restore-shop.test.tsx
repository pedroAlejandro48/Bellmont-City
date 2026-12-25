import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
const app = vi.hoisted(() => ({ kind: null as string | null, play: false }));
vi.mock("@/lib/appKind", async (o) => ({ ...(await o<object>()), appKind: () => app.kind, playStoreApp: () => app.play }));
vi.mock("@/platform/firebase", () => ({ auth: { currentUser: { getIdToken: async () => "t" } }, firestore: {} }));
vi.mock("@/platform/restores", () => ({ useRestores: () => 5 }));
import { RestoreButton } from "@/components/Restores";
import type { Account } from "@/platform/account";

const me = { id: "u1" } as Account;
let calls: { path: string; body: Record<string, unknown> }[], state: string, opened: string[];
beforeEach(() => {
  localStorage.clear(); app.kind = null; app.play = false; calls = []; state = "open"; opened = [];
  history.replaceState(null, "", "/");
  vi.stubGlobal("fetch", async (u: string, i: RequestInit) => {
    const path = new URL(u).pathname; calls.push({ path, body: JSON.parse(String(i.body)) });
    return new Response(JSON.stringify(path === "/stripe-start" ? { id: "cs_live_1", url: "https://checkout.stripe.com/x" } : { state }));
  });
  vi.stubGlobal("open", (u: string) => { opened.push(u); return null; });
});
const pickBiggest = () => { fireEvent.click(screen.getByLabelText("Restores")); fireEvent.click(screen.getByText("$10.80")); };
describe("the restore shop", () => {
  it("the Windows app: Stripe's page in the browser, the shop waits until it's paid", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true }); app.kind = "windows";
    render(<RestoreButton account={me} />); pickBiggest();
    fireEvent.click(screen.getByText("Continue to payment"));
    await screen.findByText(/Finish paying in your browser/);
    expect(calls[0]).toEqual({ path: "/stripe-start", body: { restores: 20, away: true } }); expect(opened).toEqual(["https://checkout.stripe.com/x"]);
    await act(() => vi.advanceTimersByTimeAsync(4100)); expect(screen.queryByText(/Payment authorized/)).toBeNull();
    state = "paid"; await act(() => vi.advanceTimersByTimeAsync(4100));
    await screen.findByText("Payment authorized. 20 restores were added to your account.");
    expect(localStorage.getItem("bellmont-stripe-pending")).toBeNull(); vi.useRealTimers();
  });
  it("back from Stripe's page: opens again and says how it went", async () => {
    const pending = () => localStorage.setItem("bellmont-stripe-pending", JSON.stringify({ id: "cs_live_1", uid: "u1", restores: 5, at: Date.now() }));
    pending(); history.replaceState(null, "", "/?pay=done"); state = "paid";
    const a = render(<RestoreButton account={me} />); await screen.findByText("Payment authorized. 5 restores were added to your account."); expect(location.search).toBe(""); a.unmount();
    pending(); history.replaceState(null, "", "/?pay=cancelled"); state = "open";
    render(<RestoreButton account={me} />); await screen.findByText("The payment was cancelled. Nothing was charged.");
  });
  it("the Google Play copy never reaches Stripe", async () => {
    app.play = true; app.kind = "android"; localStorage.setItem("bellmont-stripe-pending", JSON.stringify({ id: "cs_live_1", uid: "u1", restores: 5, at: Date.now() }));
    render(<RestoreButton account={me} />); pickBiggest();
    await waitFor(() => expect(screen.getByText(/Google Play can't be reached here|Waiting/)).toBeTruthy());
    expect(screen.queryByText("Continue to payment")).toBeNull(); expect(calls.filter((c) => c.path.startsWith("/stripe"))).toEqual([]); expect(opened).toEqual([]);
  });
});
