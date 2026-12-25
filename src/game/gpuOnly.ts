// Pictures drawn on canvases and shapes put together by code are copied to the graphics card the first time they're
// drawn; the copy in ordinary memory then only takes room (hundreds of MB for a whole city). What's registered here
// lets go of it as soon as it's on the card. Such a thing can't go to the card a second time, so whoever keeps it for
// longer than the scene lasts (a cache) forgets it when the scene is taken down (`onForget`) and makes it afresh.
import * as THREE from "three";

const pictures = new Set<THREE.Texture>();
const forgets = new Set<() => void>();

/** A canvas picture that's never painted again and is only shown in the game's own scene. */
export function pictureOnce<T extends THREE.Texture>(t: T): T {
  pictures.add(t);
  t.addEventListener("dispose", () => pictures.delete(t));
  return t;
}
/** A shape that's never changed, copied or measured again (its bounds are worked out first). */
export function shapeOnce(g: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!g.boundingSphere) g.computeBoundingSphere();
  if (!g.boundingBox) g.computeBoundingBox();
  const drop = function (this: THREE.BufferAttribute) { this.array = new (this.array.constructor as { new(n: number): THREE.TypedArray })(0); };
  for (const a of [...Object.values(g.attributes), g.index]) if (a && !(a as unknown as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) (a as THREE.BufferAttribute).onUpload(drop as () => void);
  return g;
}
/** Whether a shape's numbers are gone from ordinary memory. */
export const shapeGone = (g: THREE.BufferGeometry) => { const p = g.getAttribute("position") as THREE.BufferAttribute | undefined; return !!p && p.count > 0 && p.array?.length === 0; };

/** `f` empties a cache of such things (called when the scene is taken down). */
export function onForget(f: () => void) { forgets.add(f); }
export function forgetAll() { for (const f of forgets) f(); pictures.clear(); }

/** Now and then: the canvases of pictures that are on the card are emptied. */
export function letGo(gl: THREE.WebGLRenderer) {
  const props = gl.properties as unknown as { has(t: object): boolean; get(t: object): { __version?: number } };
  for (const t of pictures) {
    if (!t.version || !props.has(t) || props.get(t).__version !== t.version) continue;
    pictures.delete(t);
    const c = t.image as HTMLCanvasElement | undefined;
    if (c instanceof HTMLCanvasElement) c.width = c.height = 1;
  }
}

/** Normals in 4 bytes instead of 12 (exact for faces along the axes, within half a degree otherwise). */
export function smallNormals(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const n = g.getAttribute("normal"); if (!n || n.normalized) return g;
  const out = new Int8Array(n.count * 4);
  for (let i = 0; i < n.count; i++) { out[i * 4] = Math.round(n.getX(i) * 127); out[i * 4 + 1] = Math.round(n.getY(i) * 127); out[i * 4 + 2] = Math.round(n.getZ(i) * 127); }
  g.setAttribute("normal", new THREE.BufferAttribute(out, 4, true));
  return g;
}
