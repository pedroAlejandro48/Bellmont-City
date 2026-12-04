import { expect, test } from "vitest";
import { readLife } from "../game/life";
test("apt lights saved", () => {
  const l = readLife({});
  expect(l.aptLights).toEqual({});
  l.aptLights["1:2#5"] = { bedroom: true, bathroom: false, living: true, living2: false, lamp: true };
  const back = readLife(JSON.parse(JSON.stringify(l)));
  expect(back.aptLights["1:2#5"]).toEqual({ bedroom: true, bathroom: false, living: true, living2: false, lamp: true });
});
