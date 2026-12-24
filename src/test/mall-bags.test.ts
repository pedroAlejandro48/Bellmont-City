import { describe, expect, it } from "vitest";
import { newLife, readLife } from "@/game/life";
import { holdCase, letGoCase, movedSlot, takeOffBag, wearBag } from "@/game/bags";
import type { ItemKind } from "@/game/inventory";

describe("Bell Mall bags", () => {
  it("adds and removes slots after the nine, worn bag first then the suitcase", () => {
    const life = newLife();
    holdCase(life, "caseB1", ["apple" as ItemKind]);
    expect(life.inventory.length).toBe(9 + 27);
    expect(life.inventory[9]).toBe("apple");
    wearBag(life, "purseS2", ["pear" as ItemKind]);
    expect(life.inventory.length).toBe(9 + 4 + 27);
    expect(life.inventory[9]).toBe("pear");
    expect(life.inventory[13]).toBe("apple");
    const off = takeOffBag(life)!;
    expect(off.items).toEqual(["pear"]);
    expect(life.inventory[9]).toBe("apple");
    const c = letGoCase(life)!;
    expect(c.items).toEqual(["apple"]);
    expect(life.inventory.length).toBe(9);
  });
  it("keeps a held slot pointing at the same thing", () => {
    expect(movedSlot(3, 9, 18)).toBe(3);
    expect(movedSlot(12, 9, 18)).toBe(30);
    expect(movedSlot(12, 9, -18)).toBe(null);
    expect(movedSlot(30, 9, -18)).toBe(12);
  });
  it("saves and loads worn bags with their slots", () => {
    const life = newLife();
    wearBag(life, "backpack3", ["kiwi" as ItemKind]);
    holdCase(life, "caseS2", []);
    life.watch = "watch4";
    const back = readLife(JSON.parse(JSON.stringify(life)));
    expect(back.bag).toEqual({ id: "backpack3", n: 18 });
    expect(back.suitcase).toEqual({ id: "caseS2", n: 18 });
    expect(back.inventory.length).toBe(45);
    expect(back.inventory[9]).toBe("kiwi");
    expect(back.watch).toBe("watch4");
  });
});
