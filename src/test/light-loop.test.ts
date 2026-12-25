import { expect, it } from "vitest";
import * as THREE from "three";
import { patchLightCuts } from "@/game/lightCut";

it("only lights with shadows are written out in full; the rest go through one real loop", () => {
  patchLightCuts();
  const c = (THREE.ShaderChunk as Record<string, string>)["lights_fragment_begin"]!;
  for (const [K, n] of [["POINT", "pointLight"], ["SPOT", "spotLight"]] as const) {
    expect(c).toContain(`for ( int i = 0; i < NUM_${K}_LIGHT_SHADOWS; i ++ ) {`);
    const a = c.indexOf(`for ( int j = NUM_${K}_LIGHT_SHADOWS; j < ${n}End; j ++ ) {`);
    expect(a).toBeGreaterThan(0);
    const loop = c.slice(a, c.indexOf("#endif", a));
    expect(loop).toContain(`${n} = ${n}s[ j ];`); expect(loop).toContain("RE_Direct(");
    expect(loop).not.toContain("#"); expect(loop).not.toMatch(/\bi\b/);
    expect(loop.split("{").length).toBe(loop.split("}").length);
  }
  expect(c).toContain("lightCut( pointLight.position"); expect(c).toContain("winPass( spotLight.position");
});
