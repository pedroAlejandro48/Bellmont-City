import { expect, test } from "vitest";
import { checkName, shownName } from "@/lib/playerName";
test("names", () => {
  expect(checkName("  Ana   María ")).toBe("Ana María");
  expect(checkName("小明")).toBe("小明");
  expect(checkName("Leo 🛵")).toBe("Leo 🛵");
  expect(checkName("a".repeat(20))).toBe("a".repeat(20));
  expect(checkName("a".repeat(21))).toBeNull();
  for (const bad of ["", "   ", "\u200b\u3164", "🛵", "..."]) expect(checkName(bad)).toBeNull();
  expect(checkName("x\u202eevil\u2063")).toBe("xevil");
  expect(shownName({ username: "ana_1", name: "Ana" })).toBe("Ana");
  expect(shownName({ username: "ana_1", name: null })).toBe("ana_1");
});
