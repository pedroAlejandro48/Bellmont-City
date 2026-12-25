import { expect, it } from "vitest";
import * as THREE from "three";
import { shapeGone, shapeOnce, smallNormals } from "@/game/gpuOnly";
import { bakeStatic } from "@/game/bake";

const upload = (g: THREE.BufferGeometry) => { for (const a of [...Object.values(g.attributes), g.index]) (a as THREE.BufferAttribute | null)?.onUploadCallback(); };
it("a shape let go of keeps its counts and bounds", () => {
  const g = shapeOnce(smallNormals(new THREE.BoxGeometry(2, 2, 2))), n = g.index!.count, r = g.boundingSphere!.radius;
  expect(shapeGone(g)).toBe(false);
  expect(g.getAttribute("normal").getX(0)).toBe(1);
  upload(g);
  expect(shapeGone(g)).toBe(true);
  expect(g.index!.count).toBe(n); expect(g.getAttribute("position").count).toBe(24); expect(g.boundingSphere!.radius).toBe(r);
});
it("baking again after its shapes were let go of still works, and one let go of is left as it is", () => {
  const root = new THREE.Group(), m = new THREE.MeshStandardMaterial();
  for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), m); b.position.x = i * 2; root.add(b); }
  const undo = bakeStatic(root), first = root.children.find((c) => c.name === "baked") as THREE.Mesh;
  expect(first.geometry.index!.count).toBe(108); upload(first.geometry);
  const outer = new THREE.Group(); outer.add(root, new THREE.Mesh(new THREE.BoxGeometry(), m), new THREE.Mesh(new THREE.BoxGeometry(), m));
  bakeStatic(outer)();
  expect(first.visible).toBe(true);
  undo(); bakeStatic(root);
  const again = root.children.find((c) => c.name === "baked") as THREE.Mesh;
  expect(again.geometry.index!.count).toBe(108); expect(shapeGone(again.geometry)).toBe(false);
});
