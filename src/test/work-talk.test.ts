import { describe, expect, it } from "vitest";
import { HOUR_S, atClock, type Mail, type WorkJob } from "@/game/work";
import { ASK_LATE, BAN_DAYS, CHECK_AFTER, WARN_LATE, bannedAt, chatOf, coworkerReply, chooseOption, makeOptions, newChat, readCowork, readMessage, sendToCoworker, stepWorkTalk, type WorkLife } from "@/game/workTalk";

const rng = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const job = (): WorkJob => ({ place: "burger", pattern: "odd", hours: 2, start: 12, applied: 0, anchor: 1, hired: true, read: true, first: 1 });
const life = (): WorkLife => ({ work: [job()], mail: [], workRec: {}, cowork: {}, coCheck: [] });

describe("being late", () => {
  it("asks at 10 minutes, warns at 30, fires the next time and bans for 10 days", () => {
    const L = life(), r = rng(3), from = atClock(1, 12);
    expect(stepWorkTalk(L, from + ASK_LATE - 1, 0, r)).toEqual([]);
    expect(stepWorkTalk(L, from + ASK_LATE + 1, 0, r).map((e) => e.kind)).toEqual(["ask"]);
    expect(stepWorkTalk(L, from + ASK_LATE + 5, 0, r)).toEqual([]);
    expect(stepWorkTalk(L, from + WARN_LATE + 1, 0, r).map((e) => e.kind)).toEqual(["warn"]);
    expect(L.workRec.burger!.strikes).toBe(1);
    // The coworker texts an hour after the shift ends.
    const end = from + 2 * HOUR_S;
    expect(stepWorkTalk(L, end + CHECK_AFTER - 1, 0, r)).toEqual([]);
    expect(stepWorkTalk(L, end + CHECK_AFTER + 1, 0, r).map((e) => e.kind)).toEqual(["check"]);
    // Day 3: late again → fired.
    const from3 = atClock(3, 12);
    const ev = stepWorkTalk(L, from3 + WARN_LATE + 1, 0, r).map((e) => e.kind);
    expect(ev).toEqual(["fire"]);
    expect(L.work.length).toBe(0);
    expect(bannedAt(L, "burger", 3)).toBe(true);
    expect(bannedAt(L, "burger", 3 + BAN_DAYS)).toBe(false);
    // Every message from the manager is different.
    const texts = L.mail.map((m: Mail) => m.text);
    expect(new Set(texts).size).toBe(texts.length);
  });
  it("clocking in stops the messages", () => {
    const L = life(), from = atClock(1, 12);
    L.work[0]!.inFor = from;
    expect(stepWorkTalk(L, from + WARN_LATE + 1, 0, rng(1))).toEqual([]);
  });
});

describe("the coworker's chat", () => {
  it("reads tones", () => {
    expect(readMessage("ok").tone).toBe("dry");
    expect(readMessage("you're so stupid").tone).toBe("mean");
    expect(readMessage("Aw thanks for checking on me! I overslept, haha").tone).toBe("nice");
    expect(readMessage("I love playing basketball and video games").likes).toEqual(expect.arrayContaining(["sports", "gaming"]));
  });
  it("trust: nice up, dry same, mean down; a second mean message ends it; 100% brings an invitation", () => {
    const c = newChat(), r = rng(7);
    const say = (t: string) => { sendToCoworker(c, t, 0, 0, r); return coworkerReply("cafe", c, c.last, r); };
    expect(say("ok")).toBeTruthy(); expect(c.trust).toBe(0);
    for (let i = 0; i < 9; i++) { say(`Thanks so much, I really love music and going to concerts, how about you? (${i})`); }
    expect(c.trust).toBe(90); expect(c.invited).toBeNull();
    const inv = say("Haha that's so nice of you, thank you!");
    expect(c.trust).toBe(100); expect(c.invited).toBe("cars"); expect(inv).toBeTruthy();
    // (The race invitation comes with an invite code and the club's location.)
    expect(c.extra?.some((x) => x.code && /^[A-Z0-9]{4}$/.test(x.code))).toBe(true);
    expect(c.extra?.some((x) => x.loc === "kart")).toBe(true);
    say("shut up"); expect(c.trust).toBe(80); expect(c.mean).toBe(1);
    expect(say("you're an idiot")).toBeNull(); expect(c.mean).toBe(2);
    expect(say("sorry, I didn't mean it, thank you")).toBeNull();
    const theirs = c.msgs.filter((m) => !m.me).map((m) => m.text);
    expect(new Set(theirs).size).toBe(theirs.length);
  });
  it("offers four answers (a nice yes and no, a dry one, a mean one) that follow the conversation to an invitation", () => {
    const L = life(), job = L.work[0]!;
    const shift = atClock(1, 12);
    // Late 30 minutes, then the check-in an hour after the shift.
    stepWorkTalk(L, shift + WARN_LATE + 1, 0);
    stepWorkTalk(L, shift + 2 * HOUR_S + CHECK_AFTER + 1, 0);
    const c = L.cowork[job.place]!;
    let now = 1000;
    for (let turn = 0; turn < 12; turn++) {
      const o = c.options!;
      expect(o).toHaveLength(4);
      expect(o.map((x) => x.tone).sort()).toEqual(["dry", "mean", "nice", "nice"]);
      // (A yes-or-no question gets a nice yes and a nice no; an open one two different nice answers.)
      const nice = o.filter((x) => x.tone === "nice");
      if (nice.some((x) => x.ans)) expect(nice.map((x) => x.ans).sort()).toEqual(["no", "yes"]);
      // (Every message of theirs asks something.)
      if (c.topic?.k !== "check") expect(c.msgs.filter((m) => !m.me && !m.code && !m.loc).at(-1)!.text).toMatch(/\?/);
      expect(new Set(o.map((x) => x.text)).size).toBe(4);
      if (turn === 0) expect(o.filter((x) => x.tone === "nice").every((x) => x.reason)).toBe(true);
      chooseOption(c, Math.max(0, o.findIndex((x) => x.tone === "nice" && x.ans !== "no")), shift, now);
      expect(c.options).toBeUndefined();
      now += 20000;
      stepWorkTalk(L, shift + 4 * HOUR_S, now);
      if (c.invited) break;
    }
    expect(c.trust).toBe(100);
    expect(c.invited).toBeTruthy();
    expect(c.topic?.k).toBe("invite");
    // A mean answer to the invitation, then another: no more answers offered.
    for (let k = 0; k < 2; k++) { chooseOption(c, c.options!.findIndex((x) => x.tone === "mean"), shift, now); now += 20000; stepWorkTalk(L, shift + 4 * HOUR_S, now); }
    expect(c.mean).toBe(2);
    expect(c.options).toBeUndefined();
    expect(c.ghost).toBeGreaterThan(0);
    const y = makeOptions({ ...newChat(), topic: { k: "ask", id: "race" } }).find((x) => x.ans === "yes")!;
    expect(y.likes).toEqual(["cars"]);
    expect(L.kartCodes?.length ?? 0).toBe(c.invited === "cars" ? 1 : 0);
    // (Your answers only ever lead to racing or cooking.)
    expect(["cars", "food"]).toContain(c.invited);
  });
  it("chatOf makes one per place", () => { const L = life(); expect(chatOf(L, "pizza")).toBe(chatOf(L, "pizza")); });
});

describe("mean answers", () => {
  it("are never sexual, not even ones an old save was offering", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 400; i++) for (const o of makeOptions(newChat())) if (o.tone === "mean") seen.add(o.text);
    expect(seen.size).toBeGreaterThan(5);
    for (const x of seen) expect(x).not.toMatch(/hot|pic of|tonight|😏/i);
    const asked = { ...newChat(), topic: { k: "check" as const } }, c = { ...asked, options: makeOptions(asked) };
    c.options.find((o) => o.tone === "mean")!.text = "You're kinda hot, come over tonight 😏";
    const back = readCowork({ cafe: c }).cafe!;
    expect(back.options!.map((o) => o.text).join()).not.toContain("hot");
    expect(back.options!.filter((o) => o.tone === "mean").length).toBe(1);
  });
});
