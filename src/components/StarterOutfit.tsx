import { useEffect, useState } from "react";
import { HAIR_COLORS, NATURAL_COLORS, STARTER_HAIR, hairStyle } from "@/game/hair";
import { hairThumb, hairThumbsAsync, releaseHairThumbs } from "@/game/hairThumb";
import { markUiInput } from "@/lib/uiBusy";
import { pieceByN } from "@/game/clothes";
import { clothSvg } from "@/game/clothIcon";
import { STARTER, starterDefault, starterWorn, type StarterChoice } from "@/game/npcOutfits";
import type { GameState } from "@/game/state";

/**
 * The free starter outfit: asked once, before playing (new accounts and everyone who hasn't chosen yet), and it
 * can't be skipped. Three of each: a top (shirt or sweater), a bottom (shorts, pants — skirts too for women) or a
 * dress, a jacket or hoodie (or none), shoes or sandals. What's chosen goes in the wardrobe and is worn from then on.
 */
// (Each piece's picture made once.)
const svgs = new Map<number, string>();
const svgOf = (n: number) => { let s = svgs.get(n); if (s === undefined) { s = clothSvg(pieceByN(n)!, 72); svgs.set(n, s); } return s; };

export function StarterOutfit({ state }: { state: GameState }) {
  const [open, setOpen] = useState(() => !state.life.starter);
  const [gender, setGenderRaw] = useState<"female" | "male">(state.gender ?? "male");
  const [c, setC] = useState<StarterChoice>(() => starterDefault(state.gender ?? "male"));
  const [hair, setHair] = useState<string>(STARTER_HAIR[state.gender ?? "male"][0]);
  const [hairColor, setHairColor] = useState<number>(1);
  const setGender = (g: "female" | "male") => { setGenderRaw(g); setC(starterDefault(g)); setHair(STARTER_HAIR[g][0]); };
  // The haircuts' pictures: drawn in the background one at a time (this colour first, then the other colours, so
  // changing colour is instant), or straight from the device if they were made before.
  const [pics, setPics] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!open) return;
    const jobs = [hairColor, ...NATURAL_COLORS.filter((c) => c !== hairColor)].flatMap((color) => STARTER_HAIR[gender].map((style) => ({ style, color })));
    return hairThumbsAsync(jobs, gender, 144, (style, color, url) => setPics((p) => p[`${style}|${color}`] === url ? p : { ...p, [`${style}|${color}`]: url }));
  }, [open, gender, hairColor]);
  useEffect(() => () => releaseHairThumbs(), []);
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
  const done = () => {
    const worn = starterWorn(c);
    state.life.wardrobe = [...new Set([...state.life.wardrobe, ...worn])];
    state.life.wearing = worn;
    state.life.starter = true;
    state.life.hair = { style: hair, color: hairColor };
    // (A guest keeps the side they dressed from for clothes; guests stay white.)
    if (state.gender === null) { state.life.gender = gender; }
    if (state.uiLock === "starter") state.uiLock = null;
    setOpen(false);
  };
  return <div className="starter-back" role="dialog" aria-label="Choose your free outfit" onPointerDown={markUiInput} onPointerMove={(e) => { if (e.buttons) markUiInput(); }} onWheel={markUiInput} onTouchMove={markUiInput}>
    <div className="starter-box">
      <h2>Choose your free outfit</h2>
      <p>These clothes are yours. You'll wear what you pick from now on, and you can change in your closet or buy more in the Threads store.</p>
      {state.gender === null && <div className="starter-row starter-gender">
        <button type="button" className={gender === "male" ? "on" : ""} onClick={() => setGender("male")}>Men's</button>
        <button type="button" className={gender === "female" ? "on" : ""} onClick={() => setGender("female")}>Women's</button>
      </div>}
      {row("Shirts", s.shirt, (n) => c.top === n, top)}
      {row("Sweaters", s.sweater, (n) => c.top === n, top)}
      {row("Shorts", s.shorts, (n) => c.bottom === n, bottom)}
      {row("Pants", s.pants, (n) => c.bottom === n, bottom)}
      {row("Skirts", s.skirt, (n) => c.bottom === n, bottom)}
      {row("Dresses", s.dress, (n) => c.dress === n, (n) => setC({ ...c, dress: n, top: null, bottom: null }))}
      {row("Jackets and hoodies", s.jacket, (n) => c.jacket === n, (n) => setC({ ...c, jacket: c.jacket === n ? null : n }))}
      {row("Shoes", s.shoes, (n) => c.feet === n, (n) => setC({ ...c, feet: n }))}
      {row("Sandals", s.sandals, (n) => c.feet === n, (n) => setC({ ...c, feet: n }))}
      <h3>Haircut</h3>
      <div className="starter-row">{STARTER_HAIR[gender].map((id) => <button key={id} type="button" className={`starter-card${hair === id ? " on" : ""}`} onClick={() => setHair(id)} aria-pressed={hair === id}>
        {pic(id) ? <img className="starter-pic starter-hair" src={pic(id)} alt="" /> : <span className="starter-pic starter-hair starter-wait" />}<span className="starter-sub">{hairStyle(id)?.name}</span></button>)}</div>
      <div className="starter-row starter-hair-colors">{NATURAL_COLORS.map((i) => <button key={i} type="button" className={`swatch ${hairColor === i ? "on" : ""}`} style={{ background: HAIR_COLORS[i]!.hex }} aria-label={HAIR_COLORS[i]!.name} onClick={() => setHairColor(i)} />)}</div>
      <button type="button" className="starter-go" onClick={done}>Wear this</button>
    </div>
  </div>;
}
