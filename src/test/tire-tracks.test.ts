import { describe, expect, it } from "vitest";
import { TrackStore, TRACK_DAY, TRACK_FADE, dirtAt, packTracks, trackShade, unpackTracks } from "@/game/vehicles/tireTracks";
import { CITY_GROUND_SIZE, PITCH } from "@/game/config";

describe("tyre tracks", () => {
  it("lays one continuous track per tyre while touching, none in the air", () => {
    const s = new TrackStore();
    for (let i = 0; i < 20; i++) s.tyre("a", i * 0.4, 0, 1, 1, 0.2, false, 0);
    expect(s.all().length).toBe(1);
    expect(s.all()[0]!.p.length / 3).toBe(20);
    s.tyre("a", 8.4, 0, 1, 0, 0.2, false, 0); // (lifted: ends the track)
    for (let i = 0; i < 5; i++) s.tyre("a", 9 + i * 0.4, 0, 1, 1, 0.2, false, 0);
    expect(s.all().length).toBe(2);
  });
  it("starts a new track where the strength or ground changes, with no gap", () => {
    const s = new TrackStore();
    for (let i = 0; i < 5; i++) s.tyre("a", i * 0.4, 0, 1, 0.5, 0.2, true, 0);
    s.tyre("a", 2, 0, 1, 1, 0.2, true, 0);
    const [a, b] = s.all();
    expect(b!.s).toBe(1);
    expect(b!.p.slice(0, 3)).toEqual(a!.p.slice(-3));
  });
  it("pavement fades after a game day, dirt never", () => {
    expect(trackShade({ dirt: false, s: 1, born: 0 }, TRACK_DAY - 1)).toBe(1);
    expect(trackShade({ dirt: false, s: 1, born: 0 }, TRACK_DAY + TRACK_FADE / 2)).toBeCloseTo(0.5, 2);
    expect(trackShade({ dirt: false, s: 1, born: 0 }, TRACK_DAY + TRACK_FADE)).toBe(0);
    expect(trackShade({ dirt: true, s: 0.5, born: 0 }, 1e9)).toBe(0.5);
    const s = new TrackStore();
    for (let i = 0; i < 5; i++) { s.tyre("p", i * 0.4, 0, 1, 1, 0.2, false, 0); s.tyre("d", i * 0.4, 0, 5, 0.5, 0.2, true, 0); }
    s.prune(TRACK_DAY + TRACK_FADE + 1);
    expect(s.all().map((x) => x.dirt)).toEqual([true]);
  });
  it("packs and unpacks", () => {
    const s = new TrackStore();
    for (let i = 0; i < 5; i++) s.tyre("a", i * 0.4 + 0.123, 0.15, 1, 0.5, 0.21, true, 77);
    const back = unpackTracks(packTracks(s.all()));
    expect(back[0]!.p[0]).toBeCloseTo(0.12, 2); expect(back[0]!.w).toBeCloseTo(0.21, 3); expect(back[0]!.dirt).toBe(true); expect(back[0]!.born).toBe(77);
  });
  it("dirt: the country off the roads and park lawns; streets are pavement", () => {
    expect(dirtAt(CITY_GROUND_SIZE / 2 + 300, 200, 0, 1337)).toBe(true);
    expect(dirtAt(8, 8, 0.15, 1337)).toBe(true); // (the central park's lawn)
    expect(dirtAt(PITCH / 2 + 30, 0, 0, 1337)).toBe(false);
  });
});
