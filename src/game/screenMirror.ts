// Mirrors drawn like the car's rear mirrors: three's Reflector draws the scene into a picture of its own, and
// drawing into a picture (no tone mapping, linear colour) needs a second version of every shader in view — built on
// the spot the first time a mirror showed (a freeze of a second or more on phones), or ahead of time by compiling
// the whole scene again (a freeze of its own, mid-game, when walking near a store). Here the mirror's view is drawn
// into a corner of the screen itself before the frame (the very shaders the screen uses), copied into the mirror's
// picture, and then the frame is drawn over it as usual. Nothing new is ever compiled for a mirror.
import * as THREE from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";

type Entry = { r: Reflector; tex: THREE.FramebufferTexture; w: number; h: number; seen: number; draw: (gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) => void };
const mirrors = new Set<Entry>();
let frame = 0;

/** A planar mirror (Reflector's options); its view is drawn by stepMirrors each frame it was on screen. */
export function screenMirror(geometry: THREE.BufferGeometry, o: { textureWidth: number; textureHeight: number; color?: THREE.ColorRepresentation; clipBias?: number }): Reflector {
  const r = new Reflector(geometry, { ...o, multisample: 0 });
  const rt = r.getRenderTarget(), orig = r.onBeforeRender;
  const tex = new THREE.FramebufferTexture(o.textureWidth, o.textureHeight);
  // (A copy of the screen can only go into a picture of the same kind — plain 8-bit, not sRGB — so it holds the
  // screen's colours as they are: already tone-mapped and in screen colour, and the mirror shows them unchanged.)
  tex.colorSpace = THREE.NoColorSpace;
  const mat = r.material as THREE.ShaderMaterial;
  mat.uniforms["tDiffuse"]!.value = tex;
  mat.toneMapped = false;
  mat.fragmentShader = mat.fragmentShader.replace("#include <tonemapping_fragment>", "").replace("#include <colorspace_fragment>", "");
  const e: Entry = { r, tex, w: o.textureWidth, h: o.textureHeight, seen: -9, draw: () => {} };
  const at = new THREE.Vector2(), vp = new THREE.Vector4(), size = new THREE.Vector2();
  e.draw = (gl, scene, camera) => {
    const pr = gl.getPixelRatio(); gl.getSize(size);
    const W = Math.min(e.w, Math.floor(size.x * pr)), H = Math.min(e.h, Math.floor(size.y * pr));
    if (W < 8 || H < 8) return;
    if (W !== tex.image.width || H !== tex.image.height) { tex.image.width = W; tex.image.height = H; tex.dispose(); }
    gl.getViewport(vp);
    // Reflector's own math (virtual camera, oblique near plane, the picture's matrix), drawn through a stand-in for
    // the renderer that sends its "draw into the mirror's picture" to the screen's corner and copies it.
    const proxy = {
      xr: gl.xr, shadowMap: gl.shadowMap, state: gl.state, autoClear: true,
      getRenderTarget: () => gl.getRenderTarget(),
      setRenderTarget: (t: THREE.WebGLRenderTarget | null) => {
        if (t === rt) { gl.setRenderTarget(null); gl.setViewport(0, 0, W / pr, H / pr); gl.setScissor(0, 0, W / pr, H / pr); gl.setScissorTest(true); }
        else { gl.setScissorTest(false); gl.setViewport(vp); gl.setScissor(0, 0, size.x, size.y); gl.setRenderTarget(t); }
      },
      clear: () => gl.clear(),
      render: (s: THREE.Scene, c: THREE.Camera) => {
        const auto = s.matrixWorldAutoUpdate; s.matrixWorldAutoUpdate = false;
        gl.render(s, c);
        s.matrixWorldAutoUpdate = auto;
        gl.copyFramebufferToTexture(tex, at);
      },
    };
    orig.call(r, proxy as unknown as THREE.WebGLRenderer, scene, camera, r.geometry, r.material as THREE.Material, null as unknown as THREE.Group);
  };
  // Drawn this frame → its view is drawn before the next one.
  r.onBeforeRender = () => { e.seen = frame; };
  const dispose = r.dispose.bind(r);
  r.dispose = () => { mirrors.delete(e); tex.dispose(); dispose(); };
  mirrors.add(e);
  return r;
}

/** Before the frame is drawn: every mirror that was on screen last frame gets its view. */
export function stepMirrors(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
  for (const e of mirrors) if (e.seen >= frame - 1 && e.r.parent) e.draw(gl, scene, camera);
  frame++;
}
