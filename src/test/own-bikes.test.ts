import { describe, expect, it } from "vitest";
import { bikeKeyOf, buyBike, keyVehicleName, readLife } from "../game/life";

describe("owning several motorcycles", () => {
  it("buying a bike parks the old one and adds its own key", () => {
    const life = readLife({}, 1);
    life.bank = 100000;
    const before = life.inventory.filter(Boolean).length;
    const r = buyBike(life, 0, 1, { id: "corsa", name: "Corsa 300", price: 5400 }, null, "abc", { x: 3, y: 0, z: 4, yaw: 1 });
    expect(r.result).toBe("ok");
    expect(life.bike).toBe("corsa");
    expect(life.bikes).toEqual([{ id: "", model: "scooter", paint: null, x: 3, y: 0, z: 4, yaw: 1 }]);
    expect(life.inventory).toContain(bikeKeyOf("abc"));
    expect(life.inventory.filter(Boolean).length).toBe(before + 1);
    expect(keyVehicleName(life, "bikeKey:abc")).toBe("Corsa 300");
    expect(keyVehicleName(life, "bikeKey")).toBe("Vespetta 50");
    expect(keyVehicleName(life, "carKey")).toBe("Metro");
    // Saved and loaded again: both bikes are still there.
    const again = readLife(JSON.parse(JSON.stringify(life)), 1);
    expect(again.bikes.length).toBe(1);
    expect(again.bikeId).toBe("abc");
    expect(again.inventory).toContain("bikeKey:abc");
  });
});

import { carKeyOf, keyOwner, localKey, worldKey } from "@/game/life";
describe("keys out in the world", () => {
  it("carry their owner's account and come home plain", () => {
    expect(worldKey("carKey", "u1")).toBe("carKey:@u1~");
    expect(worldKey("carKey:abc", "u1")).toBe("carKey:@u1~abc");
    expect(worldKey("bikeKey:b2", "u1")).toBe("bikeKey:@u1~b2");
    expect(worldKey("carKey:@u2~x", "u1")).toBe("carKey:@u2~x");
    expect(worldKey("carKey", null)).toBe("carKey");
    expect(localKey("carKey:@u1~", "u1")).toBe("carKey");
    expect(localKey("carKey:@u1~abc", "u1")).toBe("carKey:abc");
    expect(localKey("bikeKey:@u1~", "u1")).toBe("bikeKey");
    expect(localKey("carKey:@u1~abc", "u2")).toBe("carKey:@u1~abc");
    expect(keyOwner("carKey:@u1~abc")).toEqual({ car: true, uid: "u1", id: "abc", gid: "u1~abc" });
    expect(keyOwner("carKey:abc")).toBeNull();
    expect(carKeyOf({ from: "u1~abc", model: "metro", x: 0, y: 0, z: 0, yaw: 0, locked: true, park: true })).toBe("carKey:@u1~abc");
  });
});
