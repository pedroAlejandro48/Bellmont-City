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
