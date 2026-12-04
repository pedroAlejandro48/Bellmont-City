import * as THREE from "three";

/**
 * Instanced meshes culled by their instances, not by one sphere round them all.
 *
 * three tests an InstancedMesh against a view (the camera, the sun's shadow, each of a room light's six shadow faces)
 * with one bounding sphere round every instance — for the city's windows, trees, kerbs… that's the whole city, so
 * every room light drew every one of them six times a frame (4 million triangles indoors at night), though none of
 * them is anywhere near the light. Here each mesh keeps its instances' spheres grouped by place (CELL m squares,
 * grouped again in COARSE squares) and is only drawn for a view that one of them is in. What's drawn is exactly the
 * same — a view none of its instances reaches gets nothing from it anyway — it's just not sent for nothing.
 */
const CELL = 24, COARSE = 4;
type Cell = { s: THREE.Sphere };
type Group = { s: THREE.Sphere; cells: Cell[] };
type Cache = { version: number; count: number; world: number[]; geo: THREE.BufferGeometry; groups: Group[] };

const caches = new WeakMap<THREE.InstancedMesh, Cache>();
const m = new THREE.Matrix4(), v = new THREE.Vector3(), sc = new THREE.Vector3(), q = new THREE.Quaternion();

function sphereOf(points: { c: THREE.Vector3; r: number }[]): THREE.Sphere {
  const box = new THREE.Box3();
  for (const p of points) box.expandByPoint(p.c);
  const c = box.getCenter(new THREE.Vector3());
  let r = 0;
  for (const p of points) r = Math.max(r, c.distanceTo(p.c) + p.r);
  return new THREE.Sphere(c, r);
}

function build(mesh: THREE.InstancedMesh): Cache {
  const g = mesh.geometry;
  if (!g.boundingSphere) g.computeBoundingSphere();
  const bs = g.boundingSphere!;
  const fine = new Map<string, { c: THREE.Vector3; r: number }[]>();
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, m);
    m.premultiply(mesh.matrixWorld);
    m.decompose(v, q, sc);
    const c = bs.center.clone().applyMatrix4(m), r = bs.radius * Math.max(Math.abs(sc.x), Math.abs(sc.y), Math.abs(sc.z));
    const key = `${Math.floor(c.x / CELL)},${Math.floor(c.z / CELL)}`;
    let a = fine.get(key); if (!a) fine.set(key, (a = [])); a.push({ c, r });
  }
  const coarse = new Map<string, Cell[]>();
  for (const [key, pts] of fine) {
    const [x, z] = key.split(",").map(Number) as [number, number];
    const ck = `${Math.floor(x / COARSE)},${Math.floor(z / COARSE)}`;
    let a = coarse.get(ck); if (!a) coarse.set(ck, (a = [])); a.push({ s: sphereOf(pts) });
  }
  const groups: Group[] = [];
  for (const cells of coarse.values()) groups.push({ s: sphereOf(cells.map((c) => ({ c: c.s.center, r: c.s.radius }))), cells });
  return { version: mesh.instanceMatrix.version, count: mesh.count, world: mesh.matrixWorld.elements.slice(), geo: g, groups };
}

function sameWorld(a: number[], b: THREE.Matrix4["elements"]) {
  for (let i = 0; i < 16; i++) if (a[i] !== b[i]) return false;
  return true;
}

let patched = false;
export function patchInstanceCulling() {
  if (patched) return;
  patched = true;
  const proto = THREE.InstancedMesh.prototype as THREE.InstancedMesh & { intersectsFrustum(f: THREE.Frustum): boolean };
  const plain = THREE.Mesh.prototype.intersectsFrustum;
  proto.intersectsFrustum = function (this: THREE.InstancedMesh, frustum: THREE.Frustum | THREE.FrustumArray) {
    if (!plain.call(this, frustum)) return false;
    // (FrustumArray — several cameras at once — is left to three.)
    if (this.count <= 4 || !(frustum as THREE.Frustum).planes) return true;
    const f = frustum as THREE.Frustum;
    let c = caches.get(this);
    if (!c || c.version !== this.instanceMatrix.version || c.count !== this.count || c.geo !== this.geometry || !sameWorld(c.world, this.matrixWorld.elements)) {
      c = build(this);
      caches.set(this, c);
    }
    for (const g of c.groups) {
      if (!f.intersectsSphere(g.s)) continue;
      for (const cell of g.cells) if (f.intersectsSphere(cell.s)) return true;
    }
    return false;
  };
}
