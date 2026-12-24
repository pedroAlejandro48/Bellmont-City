import { drawMoonFace } from "./moonFace";
import moonUrl from "../assets/moon.webp";
import { stepEnergy, stepNeeds } from "./needs";
import { quality } from "./quality";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { GAME_MINUTE, rng, timeInfo } from "./config";
import { Environment, Lightformer } from "@react-three/drei";
import type { GameState } from "./state";
import { weatherAt } from "./weather";
import { Rain } from "./Rain";
import { ROOF_FLOOR } from "./roof";
import { setWindowFloor, setWindowSky, windowBoxOn } from "./lightCut";
import { APT_FLOORS } from "./apartments";
import { LEAF, WINDOW } from "./restaurantRoom";
import { mountainGrid, mountainLightAt, mountainSelf, stepMountainShadow } from "./mountainShadow";

const NIGHT = new THREE.Color("#060a17");
const SKY_TINT = new THREE.Color("#9fb4d8");
const GROUND = new THREE.Color("#3a3530");
const MOON_FILL = new THREE.Color("#8fa3cf");
const CITY_FILL = new THREE.Color("#8c7a68");
const BOUNCE = new THREE.Color("#9a9184");
const TMP = new THREE.Color();
// How much moonlight and city glow lights a dark room at night (hemisphere intensity at full darkness).
const NIGHT_FILL = 0.45;
// The sky's colours: overhead, the horizon on the sun's side and the horizon on the other side (see skyColors).
const ZENITH_DAY = new THREE.Color("#3f7fd4"), ZENITH_LOW = new THREE.Color("#2b4f8c");
const AWAY_DAY = new THREE.Color("#a8cdee"), AWAY_LOW = new THREE.Color("#1c2d58");
const SUN_DAY = new THREE.Color("#d4e6f6"), SUN_LOW = new THREE.Color("#ee6a3c");
const NIGHT_EDGE = new THREE.Color("#0a1226"), NIGHT_DEEP = new THREE.Color("#020409");
const GLOW_LOW = new THREE.Color("#ff8a4a"), GLOW_DAY = new THREE.Color("#fff2d6");
const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/**
 * The sky by the sun's height (e = the sun's direction's y, −1 at midnight … 1 overhead): at sunrise/sunset the
 * horizon toward the sun is red-orange, fading to light blue overhead and dark blue on the far side; by noon it's
 * blue all round; after sunset it darkens bit by bit (the sun's side last) until midnight, equally dark everywhere.
 */
function skyColors(e: number, out: { zenith: THREE.Color; sun: THREE.Color; away: THREE.Color; glow: THREE.Color; glowK: number }) {
  const day = smooth(0, 0.5, e);
  out.zenith.copy(ZENITH_LOW).lerp(ZENITH_DAY, day);
  out.away.copy(AWAY_LOW).lerp(AWAY_DAY, day);
  out.sun.copy(SUN_LOW).lerp(SUN_DAY, smooth(0.03, 0.45, e));
  const night = new THREE.Color().copy(NIGHT_EDGE).lerp(NIGHT_DEEP, smooth(-0.3, -0.9, e));
  const n = smooth(0.02, -0.35, e);
  out.zenith.lerp(night, n); out.away.lerp(night, n);
  out.sun.lerp(night, smooth(-0.04, -0.6, e));
  out.glow.copy(GLOW_LOW).lerp(GLOW_DAY, smooth(0, 0.5, e));
  out.glowK = smooth(-0.25, 0.04, e) * (0.75 - 0.4 * smooth(0.1, 0.6, e));
}
/** Clouds: a dome of drifting noise in front of the stars, the moon and the sun, as thick as the weather's clouds —
 * broken at "cloudy", one grey cover hiding everything when it rains. */
// (The clouds' noise is read from a tiling picture of random values (NOISE_N², smooth between texels) and the drift
// is wrapped on the CPU: the old sin() hash and a drift growing with the game's clock lost precision on phones and
// some GPUs, drawing the sky in straight-edged blocks and lines.)
const NOISE_N = 256;
const CLOUD_FRAG = `uniform float uCover; uniform vec2 uDrift; uniform sampler2D uNoise; uniform vec3 uLit; uniform vec3 uDark; uniform vec3 uHaze; uniform vec3 uSun; uniform float uSunK;
varying vec3 vDir;
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return texture2D(uNoise, (i + f + 0.5) / ${NOISE_N}.0).r; }
float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return s; }
void main() {
  vec3 d = normalize(vDir);
  vec2 uv = d.xz / (max(d.y, 0.0) + 0.14) * 0.9 + uDrift;
  float n = fbm(uv), m = fbm(uv * 2.7 + 3.1);
  float c = uCover;
  // Broken clouds where the noise is high; past 0.75 cover they close into one sheet.
  float a = smoothstep(0.95 - c * 0.95, 1.12 - c * 0.75, n);
  a = max(a, smoothstep(0.72, 0.98, c));
  a *= smoothstep(-0.12, 0.04, d.y);
  vec3 col = mix(uDark, uLit, clamp(n * 0.9 + m * 0.35 - 0.15, 0.0, 1.0));
  col += uLit * uSunK * pow(max(dot(d, uSun), 0.0), 6.0) * (1.0 - a * 0.6) * 0.35;
  col = mix(col, uHaze, (1.0 - smoothstep(0.0, 0.3, d.y)) * 0.7);
  gl_FragColor = vec4(col, a * clamp(c * 3.0, 0.0, 1.0));
  #include <colorspace_fragment>
}`;
const SKY_VERT = `varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const SKY_FRAG = `uniform vec3 zenith; uniform vec3 sunH; uniform vec3 awayH; uniform vec3 glowC; uniform float glowK; uniform vec3 sunDir;
varying vec3 vDir;
void main() {
  vec3 v = normalize(vDir);
  vec2 hs = sunDir.xz; float hl = length(hs);
  float toward = hl > 1e-4 ? dot(normalize(v.xz + vec2(1e-5)), hs / hl) * 0.5 + 0.5 : 0.5;
  // (High sun: its side barely differs; low sun: the warm side is wide and the far side dark.)
  vec3 hor = mix(awayH, sunH, pow(toward, 2.2));
  float up = clamp(v.y, 0.0, 1.0);
  vec3 col = mix(hor, zenith, pow(up, 0.5));
  if (v.y < 0.0) col = hor * (1.0 - 0.3 * clamp(-v.y * 3.0, 0.0, 1.0));
  col += glowC * glowK * (pow(max(dot(v, sunDir), 0.0), 10.0) + 0.35 * pow(max(dot(v, sunDir), 0.0), 3.0) * (1.0 - up));
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;
const OVERCAST = new THREE.Color("#8d96a3");
const OVERCAST_NIGHT = new THREE.Color("#0b0e15");
const CLOUD_NIGHT_LIT = new THREE.Color("#3a363d"), CLOUD_NIGHT_DARK = new THREE.Color("#17181d");
const FOGGY = new THREE.Color("#b7bec7");

function canvas(size: number) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  if (!g) throw new Error("Canvas textures are unavailable");
  return [c, g] as const;
}
function texture(c: HTMLCanvasElement) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/** A white-hot core fading through warm light to nothing. */
function makeSunGlow() {
  const [c, g] = canvas(256);
  const r = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.12, "rgba(255,255,250,1)"); r.addColorStop(0.22, "rgba(255,246,214,0.85)");
  r.addColorStop(0.42, "rgba(255,224,160,0.35)"); r.addColorStop(0.7, "rgba(255,206,130,0.1)"); r.addColorStop(1, "rgba(255,200,120,0)");
  g.fillStyle = r; g.fillRect(0, 0, 256, 256);
  return texture(c);
}
/** The moon: a photo of the full moon (pale blue-white with grey-blue seas), round, always facing you. */
function makeMoon() {
  const tex = new THREE.TextureLoader().load(moonUrl);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}
/** The soft glow around the moon. */
function makeHalo() {
  const [c, g] = canvas(256);
  const r = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  r.addColorStop(0, "rgba(220,230,255,0.75)"); r.addColorStop(0.3, "rgba(200,215,255,0.38)"); r.addColorStop(0.6, "rgba(180,200,255,0.1)"); r.addColorStop(1, "rgba(170,190,255,0)");
  g.fillStyle = r; g.fillRect(0, 0, 256, 256);
  return texture(c);
}

export function SkyAndLights({ state }: { state: GameState }) {
  const { scene, camera } = useThree();
  const sun = useRef<THREE.DirectionalLight>(null);
  const moon = useRef<THREE.DirectionalLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const sunMesh = useRef<THREE.Group>(null);
  const moonMesh = useRef<THREE.Group>(null);
  const faceSprite = useRef<THREE.Sprite>(null), faceKey = useRef("");
  const face = useMemo(() => {
    const c = document.createElement("canvas"); c.width = c.height = 256;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    return { ctx: c.getContext("2d")!, tex, mat: new THREE.SpriteMaterial({ map: tex, transparent: true, fog: false, toneMapped: false, depthWrite: false }) };
  }, []);
  const bodies = useMemo(() => ({
    sun: new THREE.SpriteMaterial({ map: makeSunGlow(), color: "#ffffff", transparent: true, depthWrite: false, fog: false, toneMapped: false, blending: THREE.AdditiveBlending }),
    moon: new THREE.SpriteMaterial({ map: makeMoon(), transparent: true, depthWrite: false, fog: false, toneMapped: false }),
    halo: new THREE.SpriteMaterial({ map: makeHalo(), color: "#eef2ff", transparent: true, depthWrite: false, fog: false, toneMapped: false, blending: THREE.AdditiveBlending, opacity: 0.85 }),
  }), []);
  const stars = useRef<THREE.Points>(null);
  const color = useMemo(() => new THREE.Color(), []);
  // How far indoors the view is (0 outside, 1 inside a room), eased: the sky's light doesn't reach through walls.
  const indoor = useRef(0);
  const mtnLit = useRef(1);
  const fog = useMemo(() => new THREE.Fog("#8cbfe9", 60, 320), []);
  const sky = useMemo(() => {
    const u = { zenith: { value: new THREE.Color() }, sunH: { value: new THREE.Color() }, awayH: { value: new THREE.Color() }, glowC: { value: new THREE.Color() }, glowK: { value: 0 }, sunDir: { value: new THREE.Vector3(0, 1, 0) } };
    const mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, toneMapped: false });
    return { u, mat, c: { zenith: u.zenith.value, sun: u.sunH.value, away: u.awayH.value, glow: u.glowC.value, glowK: 0 } };
  }, []);
  const skyMesh = useRef<THREE.Mesh>(null);
  const clouds = useMemo(() => {
    const n = new Uint8Array(NOISE_N * NOISE_N * 4), r = rng(911);
    for (let i = 0; i < NOISE_N * NOISE_N; i++) { const v = Math.floor(r() * 256); n[i * 4] = v; n[i * 4 + 1] = v; n[i * 4 + 2] = v; n[i * 4 + 3] = 255; }
    const noise = new THREE.DataTexture(n, NOISE_N, NOISE_N, THREE.RGBAFormat);
    noise.wrapS = noise.wrapT = THREE.RepeatWrapping; noise.magFilter = THREE.LinearFilter; noise.minFilter = THREE.LinearMipmapLinearFilter; noise.generateMipmaps = true; noise.needsUpdate = true;
    const u = { uCover: { value: 0 }, uDrift: { value: new THREE.Vector2() }, uNoise: { value: noise }, uLit: { value: new THREE.Color() }, uDark: { value: new THREE.Color() }, uHaze: { value: new THREE.Color() }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunK: { value: 0 } };
    const mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: SKY_VERT, fragmentShader: CLOUD_FRAG, side: THREE.BackSide, transparent: true, depthWrite: false, fog: false, toneMapped: false });
    return { u, mat };
  }, []);
  const cloudMesh = useRef<THREE.Mesh>(null);

  const starGeo = useMemo(() => {
    const r = rng(7);
    const n = 2500;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const u = r() * Math.PI * 2;
      const v = Math.acos(r() * 0.98);
      arr[i * 3] = Math.sin(v) * Math.cos(u) * 500;
      arr[i * 3 + 1] = Math.cos(v) * 500;
      arr[i * 3 + 2] = Math.sin(v) * Math.sin(u) * 500;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(arr, 3));
    return g;
  }, []);
  const starMat = useMemo(
    () => new THREE.PointsMaterial({ color: "#ffffff", size: 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: 0, depthWrite: false }),
    [],
  );

  useEffect(() => {
    scene.background = color;
    scene.fog = fog;
    if (sun.current) scene.add(sun.current.target);
    if (moon.current) scene.add(moon.current.target);
    // (Taken out again when the scene's parts are rebuilt — a device speed change — so none are left behind.)
    const s = sun.current?.target, m = moon.current?.target;
    return () => { if (s) scene.remove(s); if (m) scene.remove(m); };
  }, [scene, color, fog]);

  useFrame((_, raw) => {
    if (state.health > 0) {
      const step = Math.min(raw, 0.1);
      state.elapsed += step;
      // Hunger and thirst run down; either at zero hurts, otherwise health slowly comes back.
      const next = stepNeeds(state, step / GAME_MINUTE);
      state.hunger = next.hunger; state.thirst = next.thirst; state.health = next.health;
      // Energy runs down steadily while awake (only sleep or an energy drink brings it back).
      state.energy = stepEnergy(state.energy, step / GAME_MINUTE * (state.swimming ? 2 : 1));
      if (state.health <= 0) { state.health = 0; state.deathStartedAt = performance.now(); state.keys.clear(); state.jumpQueued = false; }
    }
    const ti = timeInfo(state.elapsed);
    state.darkness = ti.darkness;
    const e = ti.elevation;
    const dir = new THREE.Vector3(Math.cos(ti.angle), Math.sin(ti.angle), 0.35).normalize();
    state.moonDir.copy(dir);
    // Talking to the moon: her face, drawn again whenever her mood or blush changes, fading after the talk.
    const mf = state.moonFace, fs = faceSprite.current;
    if (fs) {
      const left = mf ? mf.until - state.simulationTime : -1, show = !ti.isDay && !!mf && left > 0;
      fs.visible = show;
      if (show && mf) {
        const key = `${mf.mood}|${mf.blush.toFixed(2)}|${state.gender}`;
        if (key !== faceKey.current) { faceKey.current = key; drawMoonFace(face.ctx, 256, mf.mood, mf.blush, state.gender !== "female"); face.tex.needsUpdate = true; }
        face.mat.opacity = Math.min(1, left / 2);
        fs.position.copy(dir).multiplyScalar(-20.5);
      }
    }

    // The sky: where the sun is (below the horizon at night: opposite the moon), and its colours from its height.
    const sunDir = ti.isDay ? dir.clone() : new THREE.Vector3(-dir.x, -dir.y, dir.z);
    sky.u.sunDir.value.copy(sunDir);
    skyColors(sunDir.y, sky.c); sky.u.glowK.value = sky.c.glowK;
    // Weather: clouds grey the sky (less so at night), fog and rain pull the haze in.
    let w = weatherAt(state.elapsed, state.worldSeed);
    // (Test builds: window.__weather forces it, to look at rain.)
    if (import.meta.env['VITE_TRAFFIC_AUDIT']) { const o = (window as unknown as { __weather?: Partial<typeof w> }).__weather; if (o) w = { ...w, ...o }; }
    state.weather = w;
    const grey = Math.max(w.clouds * 0.75 + w.rain * 0.15, w.fog * 0.85);
    if (grey > 0) {
      const g = ti.isDay ? (w.fog > w.clouds ? FOGGY : OVERCAST) : OVERCAST_NIGHT, k = grey * (ti.isDay ? 1 : 0.5);
      sky.c.zenith.lerp(g, k); sky.c.sun.lerp(g, k); sky.c.away.lerp(g, k); sky.u.glowK.value *= 1 - grey * 0.8;
    }
    // The haze takes the horizon's colour the way you look; the sky light and the background the sky's middle.
    const fwd = camera.getWorldDirection(new THREE.Vector3()), hl = Math.hypot(sunDir.x, sunDir.z), fl = Math.hypot(fwd.x, fwd.z);
    const toward = hl > 1e-4 && fl > 1e-4 ? ((fwd.x * sunDir.x + fwd.z * sunDir.z) / (hl * fl)) * 0.5 + 0.5 : 0.5;
    fog.color.copy(sky.c.away).lerp(sky.c.sun, Math.pow(toward, 2.2));
    color.copy(sky.c.away).lerp(sky.c.sun, 0.35).lerp(sky.c.zenith, 0.45);
    if (skyMesh.current) { skyMesh.current.position.copy(camera.position); skyMesh.current.scale.setScalar(Math.min(480, quality().far * 0.92)); }
    // At night the haze thins out so the lit city shows all the way to the horizon.
    fog.near = 60 + ti.darkness * 140;
    fog.far = Math.min(quality().fogFar, 320 + ti.darkness * 780);
    const thick = Math.max(w.fog, w.rain * 0.55);
    if (thick > 0) { fog.near *= 1 - thick * 0.8; fog.far *= 1 - thick * 0.62; }
    if (fog.near > fog.far * 0.6) fog.near = fog.far * 0.6;

    const p = state.pos;
    // The mountains' shade (mountainShadow): worked on a little each frame; the character's own spot sets how much
    // sun (or moon) everything gets, and the land undoes that and follows its own shade pixel by pixel.
    stepMountainShadow(p.x, p.z, dir, state.worldSeed, quality().far < 800 ? 1 : 1.5);
    mtnLit.current += (mountainLightAt(p.x, p.z) - mtnLit.current) * Math.min(1, raw * 1.5);
    mountainSelf.value = Math.max(0.04, mtnLit.current);
    if (import.meta.env['VITE_TRAFFIC_AUDIT']) { const w = window as unknown as { __mtn?: unknown; __mtnOff?: boolean }; w.__mtn = mountainLightAt; if (w.__mtnOff) { mountainGrid.w = 0; mountainSelf.value = 1; } }
    if (sun.current && moon.current && hemi.current) {
      const sunI = 1 - ti.darkness;
      const moonI = ti.darkness * (0.3 + e * 0.36);
      // Under cloud the sun is dimmer and the shadows softer (the sky light makes up some of it).
      sun.current.intensity = sunI * 2.6 * (1 - grey * 0.6);
      sun.current.color.setHSL(0.1, 0.6, 0.6 + Math.min(1, e * 2) * 0.35);
      moon.current.intensity = moonI * mountainSelf.value;
      sun.current.intensity *= mountainSelf.value;
      // On Low there are no reflections lighting the shaded sides, so the sky light makes up for them.
      // Inside a room the sky can't light everything evenly: daylight comes in through the windows and doors
      // (the sun's shadows keep it to them) and only a little of it bounces round the room.
      const inside = (state.level && state.level.floor < ROOF_FLOOR) || state.interior?.phase === "inside" || state.garage?.under ? 1 : 0;
      indoor.current += (inside - indoor.current) * Math.min(1, Math.min(raw, 0.1) * 2.5);
      const k = indoor.current;
      const outdoorHemi = sunI * (quality().environment ? 0.7 : 1.6) * (1 - grey * 0.2);
      hemi.current.intensity = sunI * (quality().environment ? 0.7 : 1.6) * (1 - grey * 0.2) * (1 - 0.4 * k);
      scene.environmentIntensity = sunI * 0.48 * (1 - 0.38 * k);
      hemi.current.color.copy(ti.isDay ? color : NIGHT).lerp(SKY_TINT, ti.isDay ? 0.3 : 0.4);
      // Indoors the floor and walls bounce daylight up: the ceiling isn't black, just the darkest part of the room.
      hemi.current.groundColor.copy(GROUND).lerp(BOUNCE, k);
      // At night a room with its lights off isn't pitch black: moonlight and the city's glow come in through the
      // windows and bounce round it — a dim blue-grey from above, a warm sodium-orange from the street below.
      const nightFill = k * ti.darkness * (quality().environment ? NIGHT_FILL : NIGHT_FILL * 1.6);
      if (nightFill > 0.001) {
        const day = hemi.current.intensity, all = day + nightFill;
        hemi.current.color.multiplyScalar(day / all).add(TMP.copy(MOON_FILL).multiplyScalar(nightFill / all));
        hemi.current.groundColor.lerp(CITY_FILL, nightFill / all);
        hemi.current.intensity = all;
      }
      // Without shadows (Low) nothing stops the sun or moon at a wall, so indoors their direct light is left out:
      // every wall looks as a wall the sun can't reach does.
      // The room you're in as a box for the shaders (lightCut): the sun and moon come into it only through its
      // windows, and everything outside it (the city through the windows) keeps the outdoor sky fill — so the street
      // isn't dimmed just because you're looking at it from indoors. Apartment floors are set by Apartments.
      const lv = state.level;
      if (!(lv && lv.floor >= 2 && lv.floor <= APT_FLOORS)) {
        const room = state.interior?.phase === "inside" ? state.rooms.get(state.interior.key) : undefined;
        setWindowFloor(room && !(room as { upper?: number }).upper ? {
          frame: room.frame, bounds: room.bounds, y: 0, ceiling: 5.2, ws: room.windowSide, hallEnd: -1e9, divX: 1e9, bath: { x0: 1, x1: 0, z0: 1e9 },
          front: [...room.frontWindows.map(([a0, a1]) => ({ a0, a1, y0: WINDOW.y0 })), { a0: -LEAF, a1: LEAF, y0: 0 }],
          side: room.sideWindows.slice(0, 2).map(([a, b]) => ({ a0: Math.min(a, b), a1: Math.max(a, b), y0: WINDOW.y0 })), top: WINDOW.y1,
        } : null);
      }
      const box = windowBoxOn();
      setWindowSky(!quality().objectShadows, Math.min(6, outdoorHemi / Math.max(1e-4, hemi.current.intensity)));
      // Without shadows (Low) and without a room box, nothing stops the sun or moon at a wall: left out indoors.
      if (!quality().objectShadows && !box) { sun.current.intensity *= 1 - k; moon.current.intensity *= 1 - k; }
      // The sun's and the moon's light come from where they are in the sky (the same direction they're drawn in).
      const ly = Math.max(0.05, dir.y);
      sun.current.position.set(p.x + dir.x * 80, p.y + ly * 80, p.z + dir.z * 80);
      moon.current.position.set(p.x + dir.x * 80, p.y + ly * 80, p.z + dir.z * 80);
      sun.current.target.position.copy(p); moon.current.target.position.copy(p);
      sun.current.target.updateMatrixWorld(); moon.current.target.updateMatrixWorld();
      sun.current.castShadow = ti.isDay && quality().objectShadows;
      moon.current.castShadow = !ti.isDay && quality().objectShadows;
    }
    if (sunMesh.current && moonMesh.current) {
      // Just inside the far clip, behind the farthest land (drawn within 99.4% of it), so mountains hide them.
      const away = quality().far * 0.998;
      const body = new THREE.Vector3().copy(camera.position).addScaledVector(dir, away);
      sunMesh.current.visible = ti.isDay;
      // Behind cloud the sun and moon fade (a glow is left in thin cloud).
      bodies.sun.opacity = 1 - grey * 0.92; bodies.halo.opacity = 0.85 * (1 - grey * 0.9); bodies.moon.opacity = 1 - grey * 0.85; face.mat.opacity *= 1 - grey * 0.85;
      moonMesh.current.visible = !ti.isDay;
      const shown = ti.isDay ? sunMesh.current : moonMesh.current;
      // Nearer, smaller in proportion: the same size in the sky either way.
      shown.position.copy(body); shown.scale.setScalar(away / 450);
    }
    // The clouds: lit grey by day (darker the heavier the rain), dark grey at night with a little of the city's glow.
    if (cloudMesh.current) {
      const cover = Math.max(w.clouds, w.fog * 0.6), cm = cloudMesh.current;
      cm.visible = cover > 0.01;
      if (cm.visible) {
        cm.position.copy(camera.position); cm.scale.setScalar(quality().far * 0.996);
        const u = clouds.u, dk = ti.darkness, wet = 1 - 0.4 * w.rain * (1 - 0.6 * dk);
        u.uCover.value = cover; u.uDrift.value.set((state.elapsed * 0.012) % NOISE_N, (state.elapsed * 0.005) % NOISE_N);
        u.uLit.value.set("#c9ced6").lerp(CLOUD_NIGHT_LIT, dk).multiplyScalar(wet);
        u.uDark.value.set("#868c97").lerp(CLOUD_NIGHT_DARK, dk).multiplyScalar(wet);
        u.uHaze.value.copy(fog.color);
        u.uSun.value.copy(dir); u.uSunK.value = ti.isDay ? 1 - dk : 0;
      }
    }
    if (stars.current) {
      stars.current.position.copy(camera.position); stars.current.scale.setScalar(quality().far * 0.998 / 500);
      starMat.opacity = ti.darkness * (1 - grey);
      stars.current.rotation.y = state.elapsed * 0.002;
    }
  });

  const shadow = {
    "shadow-mapSize-width": quality().shadowMap,
    "shadow-mapSize-height": quality().shadowMap,
    "shadow-camera-left": -50,
    "shadow-camera-right": 50,
    "shadow-camera-top": 50,
    "shadow-camera-bottom": -50,
    // (The bias is a share of the depth range: -0.0004 over 219 m pushed every shadow ~9 cm away from what cast it,
    // so bodies looked like they floated. Now ~1.4 cm, with a small push along the surface's normal against acne.)
    "shadow-camera-near": 5,
    "shadow-camera-far": 180,
    "shadow-bias": -0.00008,
    "shadow-normalBias": 0.02,
  };

  return (
    <>
      {/* Soft reflections on every material (not on Low: they cost every pixel, and it looks fine without). */}
      {quality().environment && <Environment resolution={64}><Lightformer intensity={1.5} position={[0, 8, 0]} rotation-x={Math.PI / 2} scale={[20, 20, 1]} /><Lightformer intensity={0.7} color="#abc6bb" position={[-8, 2, 0]} rotation-y={Math.PI / 2} scale={[15, 6, 1]} /></Environment>}
      <hemisphereLight ref={hemi} args={["#bcd3f0", "#3a3530", 0.5]} />
      <directionalLight ref={sun} castShadow {...shadow} />
      <directionalLight ref={moon} color="#b8c9f2" {...shadow} />
      {/* The sun: a blinding ball of light with soft edges rather than a disc. */}
      <group ref={sunMesh}>
        <sprite material={bodies.sun} scale={[85, 85, 1]} renderOrder={-19} />
      </group>
      {/* The moon (the photo), in a soft halo of its own light. */}
      <group ref={moonMesh}>
        <sprite material={bodies.halo} scale={[120, 120, 1]} renderOrder={-19} />
        <sprite material={bodies.moon} scale={[40, 40, 1]} renderOrder={-18} />
        {/* Her face (only while you talk to her, and a little after). */}
        <sprite ref={faceSprite} material={face.mat} scale={[34, 34, 1]} visible={false} renderOrder={-17} />
      </group>
      {/* The sky's colours all round (drawn first, behind everything). */}
      <mesh ref={skyMesh} material={sky.mat} renderOrder={-1000} frustumCulled={false}><sphereGeometry args={[1, 48, 24]} /></mesh>
      <points ref={stars} geometry={starGeo} material={starMat} renderOrder={-20} />
      {/* The clouds, in front of the stars, the moon and the sun (drawn before every other see-through thing). */}
      <mesh ref={cloudMesh} material={clouds.mat} renderOrder={-10} frustumCulled={false} visible={false}><sphereGeometry args={[1, 48, 24]} /></mesh>
      <Rain state={state} />
    </>
  );
}
