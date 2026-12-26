import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { readFileSync } from "node:fs";

// Players met in a room: a private account can't be added from the people list; a public one can.
let info: { count: number; hidden: boolean; gone: boolean; friends: never[] } | null;
vi.mock("@/platform/friends", async (real) => ({ ...(await real<object>()), watchBlocked: () => () => {}, lookProfile: async (_: string, on: (v: unknown) => void) => on(info) }));
vi.mock("@/components/Report", () => ({ BlockForm: () => null, ReportForm: () => null, Sure: () => null, useReportWait: () => null }));
import { FriendActions } from "@/components/Friends";

const me = { id: "me", username: "me" } as never;
const data = (more = {}) => ({ friends: [], requests: [], sent: [], invites: [], ready: true, ...more }) as never;
beforeEach(() => { info = null; });
afterEach(() => { document.body.innerHTML = ""; });
const add = () => screen.queryByRole("button", { name: "Add friend" });

test("a public account can be added", async () => {
  info = { count: 2, hidden: false, gone: false, friends: [] };
  render(<FriendActions account={me} uid="u" name="u" data={data()} />);
  await vi.waitFor(() => expect((add() as HTMLButtonElement).disabled).toBe(false));
});
test("a private account can't, and can still be blocked", async () => {
  info = { count: 0, hidden: true, gone: false, friends: [] };
  render(<FriendActions account={me} uid="u" name="u" data={data()} />);
  await screen.findByText("This account is private.");
  expect(add()).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Block" }));
});
test("a private account's own request can be accepted", async () => {
  info = { count: 0, hidden: true, gone: false, friends: [] };
  render(<FriendActions account={me} uid="u" name="u" data={data({ requests: [{ uid: "u", name: "u", at: 1, photo: null }] })} />);
  expect(screen.getByRole("button", { name: "Add" })).toBeTruthy();
});

test("the server tells nothing about a private account's friends", async () => {
  const src = readFileSync("push-worker/index.js", "utf8"), at = src.indexOf("async function showProfile");
  const docs: Record<string, unknown> = { "players/a": {} };
  const show = new Function("mustGet", "find", "UID_RE", `${src.slice(at, src.indexOf("\n}\n", at) + 2)}\nreturn showProfile;`)(
    async (_: unknown, p: string) => docs[p] ?? null, async () => [{ id: "b", name: "b" }], /^\w+$/);
  const ask = (from: string, more = {}) => show({ FCM_SERVICE_ACCOUNT: "x" }, from, { uid: "a", ...more });
  expect(await ask("z")).toMatchObject({ count: 1, friends: [{ uid: "b" }] });
  docs["friends/a/settings/privacy"] = { private: true };
  expect(await ask("z")).toEqual({ hidden: true, status: 200 });
  expect(await ask("a")).toMatchObject({ count: 1 });
  expect((await ask("z", { find: true })).gone).toBeUndefined();
  docs["friends/a/settings/privacy"] = { hideFriends: true };
  expect(await ask("z")).toEqual({ hidden: true, status: 200 });
  docs["friends/a/settings/privacy"] = { hideFriends: true, private: false };
  expect(await ask("z")).toMatchObject({ count: 1 });
  // (Blocked looks exactly the same as private.)
  docs["friends/a/blocked/z"] = {};
  expect(await ask("z")).toEqual({ hidden: true, status: 200 });
});
