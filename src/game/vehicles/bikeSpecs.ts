// The motorcycles (the approved vehicle design page's): the Vespetta 50 everyone starts with, and four to buy at
// Bellmont Motors, each better than the last. Pure data.

export type BikeSpec = { id: string; name: string; cls: string; color: string; price: number; mph: number; z60: number | null; hp: number; acc: number };
export const BIKE_SPECS: BikeSpec[] = [
  { id: "scooter", name: "Vespetta 50", cls: "Scooter", color: "#27877b", price: 0, mph: 45, z60: null, hp: 4, acc: 2 },
  { id: "corsa", name: "Corsa 300", cls: "Commuter", color: "#c22f2f", price: 5400, mph: 85, z60: 7.8, hp: 26, acc: 4 },
  { id: "ridge", name: "Ridgeback 650", cls: "Adventure", color: "#e8e4da", price: 9800, mph: 105, z60: 4.9, hp: 70, acc: 6 },
  { id: "vandal", name: "Vandal 900", cls: "Café racer", color: "#2d4a3a", price: 12900, mph: 125, z60: 3.6, hp: 95, acc: 7.5 },
  { id: "strada", name: "Strada RR", cls: "Superbike", color: "#d9121f", price: 24500, mph: 186, z60: 2.8, hp: 205, acc: 10 },
];
export const bikeSpec = (id: string | null | undefined) => BIKE_SPECS.find((b) => b.id === id) ?? BIKE_SPECS[0]!;

/** How a bike drives: top speed (m/s) and pull (m/s²: 0–60 mph in z60 seconds; the scooter keeps its gentle 3.8). */
export function bikeDrive(id: string | null | undefined) {
  const b = bikeSpec(id);
  return { max: b.mph * 0.44704, accel: b.z60 ? 26.8224 / b.z60 : 3.8 };
}
