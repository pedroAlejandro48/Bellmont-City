import { describe, expect, it } from "vitest";
import { gridKarts, goAt, raceAt, order } from "@/game/kartRace";
import { readKartLife } from "@/game/life";

describe("kart races: rented track and times", () => {
  it("a rented race has only the players, no NPCs", () => {
    const k = gridKarts("5:1", [{ key: "me", name: "Me", color: 1, num: 7 }], false);
    expect(k.length).toBe(1);
    expect(k.every((x) => !x.npc)).toBe(true);
    const n = gridKarts("5:1", [{ key: "me", name: "Me", color: 1, num: 7 }]);
    expect(n.length).toBe(9);
    expect(n.filter((x) => x.npc).length).toBe(8);
  });
  it("finish times count from GO and order the podium", () => {
    const at = raceAt("5:1"), go = goAt(at);
    expect(go).toBeGreaterThan(at);
    const k = gridKarts("5:1", [], true).slice(0, 3);
    k[0]!.finished = go + 62.5; k[1]!.finished = go + 61.2; k[2]!.finished = null; k[2]!.dist = 1000;
    const o = order(k);
    expect(o[0]).toBe(k[1]); expect(o[1]).toBe(k[0]); expect(o[2]).toBe(k[2]);
  });
  it("saves keep a rented booking and the best time", () => {
    const k = readKartLife({ booked: [{ id: "3:2", ev: "", rent: true }, { id: "4:0", ev: "" }], best: 61234 });
    expect(k.booked[0]!.rent).toBe(true);
    expect(k.booked[1]!.rent).toBeUndefined();
    expect(k.best).toBe(61234);
    expect(readKartLife({}).best).toBe(0);
  });
});

import { INVITE_HOURS, INVITE_NAMES, cleanCode, inviteText, isRaceCode, newRaceCode, readInvite } from "@/lib/raceInvite";
import { RACE_HOURS, RACE_NAMES } from "@/game/karting";

describe("kart races: private codes and invitations", () => {
  it("invitation hours and names match the club's races", () => {
    expect([...INVITE_HOURS]).toEqual([...RACE_HOURS]);
    expect([...INVITE_NAMES]).toEqual([...RACE_NAMES]);
  });
  it("codes are four capitals or digits", () => {
    for (let i = 0; i < 50; i++) expect(isRaceCode(newRaceCode())).toBe(true);
    expect(cleanCode("a7-q2x")).toBe("A7Q2");
  });
  it("reads invitations and keeps a private booking's code", () => {
    expect(readInvite({ room: "ABC123", id: "4:2", code: "K7Q2" })).toEqual({ room: "ABC123", id: "4:2", code: "K7Q2" });
    expect(readInvite({ room: "ABC123", id: "4:7" })).toBeNull();
    expect(inviteText({ room: "ABC123", id: "4:0" })).toContain("room ABC123");
    const k = readKartLife({ booked: [{ id: "4:2", ev: "", rent: true, code: "K7Q2" }, { id: "4:1", ev: "", code: "ZZZZ" }] });
    expect(k.booked[0]!.code).toBe("K7Q2");
    expect(k.booked[1]!.code).toBeUndefined();
  });
});
