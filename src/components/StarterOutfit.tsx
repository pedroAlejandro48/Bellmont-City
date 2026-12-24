import { useEffect, useState } from "react";
import { HAIR_COLORS, NATURAL_COLORS, STARTER_HAIR, hairStyle } from "@/game/hair";
import { hairThumb, hairThumbsAsync, releaseHairThumbs } from "@/game/hairThumb";
import { markUiInput } from "@/lib/uiBusy";
import { pieceByN } from "@/game/clothes";
import { clothSvg } from "@/game/clothIcon";
import { STARTER, starterDefault, starterWorn, type StarterChoice } from "@/game/npcOutfits";
import type { GameState } from "@/game/state";
import { HEIGHTS, heightLabel, withHeight } from "@/game/bodyHeight";
import { drawLook, releaseLookPreview } from "@/game/lookPreview";
import { withHair } from "@/game/hair";

/**
 * The free starter outfit: asked once, before playing (new accounts and everyone who hasn't chosen yet), and it
 * can't be skipped. Three of each: a top (shirt or sweater), a bottom (shorts, pants — skirts too for women) or a
 * dress, a jacket or hoodie (or none), shoes or sandals. What's chosen goes in the wardrobe and is worn from then on.
 */
// (Each piece's picture made once.)
const svgs = new Map<number, string>();
const svgOf = (n: number) => { let s = svgs.get(n); if (s === undefined) { s = clothSvg(pieceByN(n)!, 72); svgs.set(n, s); } return s; };

const HEIGHT_NAMES = ["Short", "Average", "Tall", "Very tall"];

/** A body's outline for the height cards (a man's or a woman's), as tall as that height in a fixed frame. */
function BodyPic({ gender, scale, color }: { gender: "female" | "male"; scale: number; color: string }) {
  const H = 96, top = 100 - H * scale, y = (v: number) => top + v * H * scale / 100, k = scale;
  const w = gender === "female"
    ? { sh: 9.5, waist: 6.8, hip: 9, leg: 3.4, gap: 0.8 }
    : { sh: 11.5, waist: 9, hip: 8.6, leg: 3.8, gap: 1.6 };
  const cx = 20, sx = (v: number) => v * k;
  const torso = `M${cx - sx(w.sh)} ${y(22)} Q${cx} ${y(18)} ${cx + sx(w.sh)} ${y(22)} L${cx + sx(w.waist)} ${y(40)} L${cx + sx(w.hip)} ${y(52)} L${cx - sx(w.hip)} ${y(52)} L${cx - sx(w.waist)} ${y(40)} Z`;
  const leg = (d: number) => `M${cx + d * sx(w.gap)} ${y(51)} L${cx + d * sx(w.gap + w.leg * 2)} ${y(51)} L${cx + d * sx(w.gap + w.leg * 1.6)} ${y(97)} L${cx + d * sx(w.gap + 0.3)} ${y(97)} Z`;
  const arm = (side: number) => `M${cx + side * sx(w.sh - 0.5)} ${y(22)} L${cx + side * sx(w.sh + 2.6)} ${y(23)} L${cx + side * sx(w.sh + 2.4)} ${y(52)} L${cx + side * sx(w.sh - 0.2)} ${y(51)} Z`;
  return <svg className="starter-body" viewBox="0 0 40 100" aria-hidden>
    <line x1="2" x2="38" y1="99.5" y2="99.5" stroke="rgba(255,255,255,0.25)" strokeWidth="0.8" />
    <g fill={color}>
      <circle cx={cx} cy={y(9)} r={sx(7)} /><rect x={cx - sx(2.6)} y={y(14)} width={sx(5.2)} height={sx(6)} />
      <path d={torso} /><path d={arm(-1)} /><path d={arm(1)} /><path d={leg(-1)} /><path d={leg(1)} />
    </g>
  </svg>;
}

/** Whether this save still has something to choose (the panel opens, and the city waits for it). */
export const starterNeeded = (state: GameState) => !state.life.starter || !state.life.hair || state.life.height == null;
export function StarterOutfit({ state, onDone }: { state: GameState; onDone?: () => void }) {
  // (Asked for whatever this save hasn't chosen yet: a character made before haircuts or heights existed is asked only
  // for those, once. Each world and each room is its own save, so each asks for its own.)
  const [need] = useState(() => ({ clothes: !state.life.starter, hair: !state.life.starter || !state.life.hair, height: state.life.height == null }));
  const [open, setOpen] = useState(() => need.clothes || need.hair || need.height);
  const g0 = state.gender ?? state.life.gender ?? "male";
  const [gender, setGenderRaw] = useState<"female" | "male">(g0);
  const [c, setC] = useState<StarterChoice>(() => starterDefault(g0));
  const [hair, setHair] = useState<string>(STARTER_HAIR[g0][0]);
  const [height, setHeight] = useState<number>(1);
  const [hairColor, setHairColor] = useState<number>(1);
  const setGender = (g: "female" | "male") => { setGenderRaw(g); setC(starterDefault(g)); setHair(STARTER_HAIR[g][0]); };
  // The haircuts' pictures: drawn in the background one at a time (this colour first, then the other colours, so
  // changing colour is instant), or straight from the device if they were made before.
  const [pics, setPics] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!open || !need.hair) return;
    const jobs = [hairColor, ...NATURAL_COLORS.filter((c) => c !== hairColor)].flatMap((color) => STARTER_HAIR[gender].map((style) => ({ style, color })));
    return hairThumbsAsync(jobs, gender, 144, (style, color, url) => setPics((p) => p[`${style}|${color}`] === url ? p : { ...p, [`${style}|${color}`]: url }));
  }, [open, gender, hairColor]);
  useEffect(() => () => { releaseHairThumbs(); releaseLookPreview(); }, []);
  // How the character will look: redrawn (off the click, in the next idle moment) after every pick.
  const lookWorn = withHeight(withHair(need.clothes ? starterWorn(c) : state.life.wearing, need.hair ? { style: hair, color: hairColor } : state.life.hair), need.height ? height : state.life.height);
  const lookKey = lookWorn.join(",");
  const [look, setLook] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    let done = false;
    const run = () => { if (!done) setLook(drawLook(lookWorn, state.bodyColor)); };
    const id = typeof window.requestIdleCallback === "function" ? window.requestIdleCallback(run, { timeout: 300 }) : window.setTimeout(run, 60);
    return () => { done = true; if (typeof window.cancelIdleCallback === "function") window.cancelIdleCallback(id); else window.clearTimeout(id); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, lookKey, state]);
  const pic = (style: string) => pics[`${style}|${hairColor}`] ?? hairThumb(style, hairColor, gender, 144);
  useEffect(() => { if (open) { state.uiLock = "starter"; state.keys.clear(); } }, [open, state]);
  if (!open) return null;
  const s = STARTER[gender];
  const card = (n: number, on: boolean, pick: () => void) => {
    const p = pieceByN(n)!;
    return <button key={n} type="button" className={`starter-card${on ? " on" : ""}`} onClick={pick} aria-pressed={on}>
      <span className="starter-pic" dangerouslySetInnerHTML={{ __html: svgOf(n) }} />
      <span className="starter-sub">{p.name}</span>
    </button>;
  };
  const row = (title: string, list: readonly number[], on: (n: number) => boolean, pick: (n: number) => void) =>
    list.length ? <><h3>{title}</h3><div className="starter-row">{list.map((n) => card(n, on(n), () => pick(n)))}</div></> : null;
  const top = (n: number) => setC({ ...c, top: n, dress: null, bottom: c.bottom ?? s.pants[0]! });
  const bottom = (n: number) => setC({ ...c, bottom: n, dress: null, top: c.top ?? s.shirt[0]! });
  const [pressed, setPressed] = useState(false);
  const done = () => {
    if (need.clothes) {
      const worn = starterWorn(c);
      state.life.wardrobe = [...new Set([...state.life.wardrobe, ...worn])];
      state.life.wearing = worn;
      state.life.starter = true;
      // (A guest keeps the side they dressed from for clothes; guests stay white.)
      if (state.gender === null) { state.life.gender = gender; }
    }
    if (need.hair) state.life.hair = { style: hair, color: hairColor };
    if (need.height) state.life.height = height;
    if (state.uiLock === "starter") state.uiLock = null;
    setOpen(false);
    onDone?.();
  };
  return <div className="starter-back" role="dialog" aria-label="Customize your character" onPointerDown={markUiInput} onPointerMove={(e) => { if (e.buttons) markUiInput(); }} onWheel={markUiInput} onTouchMove={markUiInput}>
    <div className="starter-box">
      <div className="starter-head"><div className="starter-intro"><h2>Customize your character</h2>
      {need.clothes ? <p>These clothes are yours. You'll wear what you pick from now on, and you can change in your closet or buy more in the Bell Mall store.</p>
        : <p>Pick what your character doesn't have yet in this world.</p>}</div>
      <div className="starter-look starter-look-phone" aria-hidden="true">{look ? <img src={look} alt="" /> : <span className="starter-look-wait starter-wait" />}</div></div>
      <div className="starter-layout"><div className="starter-main">
      {need.clothes && state.gender === null && <div className="starter-row starter-gender">
        <button type="button" className={gender === "male" ? "on" : ""} onClick={() => setGender("male")}>Men's</button>
        <button type="button" className={gender === "female" ? "on" : ""} onClick={() => setGender("female")}>Women's</button>
      </div>}
      {need.clothes && <>{row("Shirts", s.shirt, (n) => c.top === n, top)}
      {row("Sweaters", s.sweater, (n) => c.top === n, top)}
      {row("Shorts", s.shorts, (n) => c.bottom === n, bottom)}
      {row("Pants", s.pants, (n) => c.bottom === n, bottom)}
      {row("Skirts", s.skirt, (n) => c.bottom === n, bottom)}
      {row("Dresses", s.dress, (n) => c.dress === n, (n) => setC({ ...c, dress: n, top: null, bottom: null }))}
      {row("Jackets and hoodies", s.jacket, (n) => c.jacket === n, (n) => setC({ ...c, jacket: c.jacket === n ? null : n }))}
      {row("Shoes", s.shoes, (n) => c.feet === n, (n) => setC({ ...c, feet: n }))}
      {row("Sandals", s.sandals, (n) => c.feet === n, (n) => setC({ ...c, feet: n }))}</>}
      {need.height && <><h3>Height</h3>
      <div className="starter-row starter-heights">{HEIGHTS.map((_, i) => <button key={i} type="button" className={`starter-card starter-height${height === i ? " on" : ""}`} onClick={() => setHeight(i)} aria-pressed={height === i}>
        <BodyPic gender={gender} scale={HEIGHTS[i]!} color={height === i ? "#f0b04a" : "#d9d3c4"} /><span className="starter-sub">{HEIGHT_NAMES[i]}</span><span className="starter-sub starter-cm" data-no-translate>{heightLabel(i).split(" · ").map((t) => <span key={t}>{t}</span>)}</span></button>)}</div></>}
      {need.hair && <><h3>Haircut</h3>
      <div className="starter-row">{STARTER_HAIR[gender].map((id) => <button key={id} type="button" className={`starter-card${hair === id ? " on" : ""}`} onClick={() => setHair(id)} aria-pressed={hair === id}>
        {pic(id) ? <img className="starter-pic starter-hair" src={pic(id)} alt="" /> : <span className="starter-pic starter-hair starter-wait" />}<span className="starter-sub">{hairStyle(id)?.name}</span></button>)}</div>
      <div className="starter-row starter-hair-colors">{NATURAL_COLORS.map((i) => <button key={i} type="button" className={`swatch ${hairColor === i ? "on" : ""}`} style={{ background: HAIR_COLORS[i]!.hex }} aria-label={HAIR_COLORS[i]!.name} onClick={() => setHairColor(i)} />)}</div></>}
      </div>
      <aside className="starter-look starter-look-side" aria-label="How you'll look">{look ? <img src={look} alt="" /> : <span className="starter-look-wait starter-wait" />}</aside></div>
      <button type="button" className={`starter-go${pressed ? " pressed" : ""}`} onPointerDown={() => setPressed(true)} onPointerLeave={() => setPressed(false)} onClick={() => { setPressed(true); requestAnimationFrame(done); }}>Wear this</button>
    </div>
  </div>;
}
