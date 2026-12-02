// A picture of a piece of clothing (pure: an SVG string, 64 × 64), drawn from its kind, shape, colours and pattern —
// for the store's lists, the fitting room and the catalog.
import type { Pattern, Piece } from "./clothes";

const shade = (hex: string, k: number) => {
  const n = parseInt(hex.slice(1), 16), f = (c: number) => Math.max(0, Math.min(255, Math.round(k < 0 ? c * (1 + k) : c + (255 - c) * k)));
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => f(c).toString(16).padStart(2, "0")).join("")}`;
};

/** The pattern's tile (an SVG <pattern> body) over the base colour. */
function patternDef(id: string, p: Pattern, c: string, c2: string) {
  const d = shade(c, -0.18), l = shade(c, 0.18);
  const tile = (w: number, h: number, body: string, extra = "") => `<pattern id="${id}" width="${w}" height="${h}" patternUnits="userSpaceOnUse" ${extra}><rect width="${w}" height="${h}" fill="${c}"/>${body}</pattern>`;
  switch (p) {
    case "stripes": return tile(6, 6, `<rect y="3" width="6" height="3" fill="${c2}"/>`);
    case "pinstripe": return tile(4, 4, `<rect x="1.6" width="0.7" height="4" fill="${c2}"/>`);
    case "check": return tile(8, 8, `<rect width="4" height="8" fill="${c2}" opacity=".45"/><rect width="8" height="4" fill="${c2}" opacity=".45"/>`);
    case "plaid": return tile(12, 12, `<rect y="4" width="12" height="3" fill="${c2}" opacity=".6"/><rect x="4" width="3" height="12" fill="${c2}" opacity=".6"/><rect y="9.5" width="12" height="0.8" fill="${l}"/><rect x="9.5" width="0.8" height="12" fill="${l}"/>`);
    case "denim": return tile(3, 3, `<path d="M0 3L3 0" stroke="${c2}" stroke-width=".8"/><path d="M-1 1L1 -1M2 4L4 2" stroke="${l}" stroke-width=".4"/>`);
    case "knit": return tile(4, 4, `<path d="M0 0L2 2L4 0M0 2L2 4L4 2" fill="none" stroke="${d}" stroke-width=".6"/>`);
    case "cable": return tile(8, 8, `<path d="M2 0C6 2 6 6 2 8M6 0C2 2 2 6 6 8" fill="none" stroke="${d}" stroke-width="1"/>`);
    case "floral": return tile(10, 10, `<g fill="${c2}">${[0, 72, 144, 216, 288].map((a) => `<circle cx="${5 + Math.cos(a * Math.PI / 180) * 1.6}" cy="${5 + Math.sin(a * Math.PI / 180) * 1.6}" r="1.2"/>`).join("")}</g><circle cx="5" cy="5" r=".8" fill="#f2c94c"/><path d="M0 0l1.5 1.5" stroke="#5a8a5e" stroke-width=".7"/>`);
    case "dots": return tile(6, 6, `<circle cx="3" cy="3" r="1.2" fill="${c2}"/>`);
    case "camo": return tile(16, 16, `<path d="M1 3q4-3 7 1t5 6-6 4-5-5z" fill="${c2}"/><path d="M10 0q4 1 3 4t-4 1z M2 12q3-1 4 2t-3 2z" fill="${d}"/>`);
    case "corduroy": return tile(2.4, 4, `<rect width="0.8" height="4" fill="${d}"/>`);
    case "rib": return tile(2.2, 4, `<rect width="0.6" height="4" fill="${d}" opacity=".7"/>`);
    case "heather": return tile(5, 5, `<circle cx="1" cy="1" r=".5" fill="${c2}"/><circle cx="3.5" cy="2.2" r=".4" fill="${d}"/><circle cx="2" cy="4" r=".45" fill="${l}"/>`);
    case "linen": return tile(3, 3, `<path d="M0 1.5H3M1.5 0V3" stroke="${d}" stroke-width=".3" opacity=".6"/>`);
    case "quilted": return tile(10, 7, `<path d="M0 6.5H10" stroke="${d}" stroke-width="1"/><rect y="0" width="10" height="2" fill="${l}" opacity=".35"/>`);
    case "sequin": return tile(4, 4, `<circle cx="1" cy="1" r="1" fill="${c2}"/><circle cx="3" cy="3" r="1" fill="${l}"/>`);
    case "suede": return tile(4, 4, `<circle cx="1" cy="2" r=".5" fill="${d}" opacity=".5"/><circle cx="3" cy="1" r=".4" fill="${l}" opacity=".5"/>`);
    case "leather": return `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${l}"/><stop offset=".45" stop-color="${c}"/><stop offset="1" stop-color="${d}"/></linearGradient>`;
    case "satin": return `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2=".6"><stop offset="0" stop-color="${d}"/><stop offset=".45" stop-color="${shade(c, 0.32)}"/><stop offset=".7" stop-color="${c}"/><stop offset="1" stop-color="${d}"/></linearGradient>`;
    default: return tile(4, 4, "");
  }
}

const OUT = `stroke="rgba(0,0,0,.42)" stroke-width="1" stroke-linejoin="round"`;
const seam = (c: string) => `stroke="${shade(c, -0.35)}" stroke-width=".8" fill="none"`;

export function clothSvg(p: Piece, size = 64): string {
  const id = `c${p.n}`, c = p.color, c2 = p.color2 ?? shade(c, -0.25), F = `url(#${id})`, s = p.shape, d = shade(c, -0.28);
  let body = "";
  const top = (sleeve: "none" | "short" | "long", bottomY: number) => {
    // A shirt laid flat, clockwise from the left of the neck: shoulder, sleeve (out and back), down the side, across
    // the hem, up the other side, its sleeve, back to the neck along the neckline.
    if (sleeve === "none") return `<path d="M24 8L20 9Q19 18 17 22L17 ${bottomY}L47 ${bottomY}L47 22Q45 18 44 9L40 8Q32 14 24 8Z" fill="${F}" ${OUT}/>`;
    const L = sleeve === "long" ? "L8 16L2 46L11 48L17 26" : "L8 16L4 26L13 29L17 24";
    const R = sleeve === "long" ? "L47 26L53 48L62 46L56 16" : "L47 24L51 29L60 26L56 16";
    return `<path d="M24 8L18 10${L}L17 ${bottomY}L47 ${bottomY}${R}L46 10L40 8Q32 14 24 8Z" fill="${F}" ${OUT}/>`;
  };
  const neck = (kind: string | undefined) => {
    if (kind === "v") return `<path d="M25 9L32 18L39 9" ${seam(c)}/>`;
    if (kind === "collar") return `<path d="M24 8L28 15L32 11L36 15L40 8" fill="${shade(c, 0.08)}" ${OUT}/><path d="M32 11V40" ${seam(c)}/>${[18, 24, 30, 36].map((y) => `<circle cx="32" cy="${y}" r=".9" fill="${d}"/>`).join("")}`;
    if (kind === "turtle") return `<path d="M24 4H40V10Q32 14 24 10Z" fill="${F}" ${OUT}/>`;
    if (kind === "zip") return `<path d="M27 4H37V10H27Z" fill="${F}" ${OUT}/><path d="M32 4V30" stroke="#c9ccd2" stroke-width="1.2"/>`;
    if (kind === "scoop") return `<path d="M24 8Q32 18 40 8" ${seam(c)}/>`;
    if (kind === "halter") return `<path d="M26 4L32 14L38 4" ${seam(c)}/>`;
    return `<path d="M24 8Q32 13 40 8" ${seam(c)}/>`;
  };
  const print = (kind: string | undefined) => kind === "sun" ? `<circle cx="32" cy="26" r="6" fill="${c2}"/><path d="M24 31H40" stroke="${c2}" stroke-width="1.5"/>`
    : kind === "city" ? `<path d="M23 32V24H26V20H29V26H32V18H35V24H38V21H41V32Z" fill="${c2}"/>`
    : kind === "butterfly" ? `<path d="M32 22Q24 14 25 24Q24 32 32 26Q40 32 39 24Q40 14 32 22Z" fill="${c2}"/>`
    : kind ? `<text x="32" y="30" text-anchor="middle" font-family="Arial Black,Arial" font-size="9" fill="${c2}">${kind}</text>` : "";
  const legs = (len: number, fit: string | undefined) => {
    // Trousers / shorts laid flat: waistband, two legs.
    const w = fit === "wide" || fit === "flared" ? 4 : fit === "skinny" ? -3 : 0, flare = fit === "flared" ? 4 : 0;
    const y = 10 + len;
    return `<path d="M17 8H47L${48 + w + flare} ${y}L${35} ${y}L32 22L${29} ${y}L${16 - w - flare} ${y}Z" fill="${F}" ${OUT}/><rect x="17" y="6" width="30" height="5" fill="${shade(c, -0.1)}" ${OUT}/>`
      + `<path d="M32 11V22" ${seam(c)}/>${fit === "cargo" ? `<rect x="${17 - w}" y="${10 + len * 0.45}" width="8" height="9" rx="1" fill="${F}" ${OUT}/><rect x="${39 + w}" y="${10 + len * 0.45}" width="8" height="9" rx="1" fill="${F}" ${OUT}/>` : ""}`
      + (fit === "jogger" ? `<rect x="${17 - w - flare}" y="${y - 3}" width="12" height="3" fill="${d}"/><rect x="${35}" y="${y - 3}" width="12" height="3" fill="${d}"/>` : "")
      + (p.kind === "dressPants" ? `<path d="M23 12V${y}M41 12V${y}" ${seam(c)}/>` : "")
      + (p.pattern === "denim" ? `<path d="M20 12Q23 18 28 13M44 12Q41 18 36 13" stroke="#d4a64a" stroke-width=".7" fill="none"/>` : "");
  };
  const skirtShape = (len: number, fit: string | undefined, yTop = 8) => {
    const flare = fit === "pencil" ? 1 : fit === "flared" ? 6 : fit === "pleated" ? 5 : 4, y = yTop + len;
    return `<path d="M20 ${yTop}H44L${44 + flare} ${y}Q32 ${y + 3} ${20 - flare} ${y}Z" fill="${F}" ${OUT}/>` + (fit === "pleated" ? [0.2, 0.4, 0.6, 0.8].map((k) => `<path d="M${20 + 24 * k} ${yTop + 2}L${20 - flare + (24 + 2 * flare) * k} ${y}" ${seam(c)}/>`).join("") : "");
  };
  switch (p.kind) {
    case "tshirt": case "polo": case "blouse": case "tank": {
      const bottom = s.crop ? 38 : 56;
      body = top(s.sleeve ?? "short", bottom) + neck(p.kind === "polo" ? "collar" : s.neck) + print(s.print);
      if (p.name.includes("pocket")) body += `<rect x="36" y="18" width="7" height="7" fill="none" ${seam(c)}/>`;
      break;
    }
    case "sweater": case "dressShirt":
      body = top("long", 56) + neck(s.neck) + (s.neck === "collar" ? `<path d="M5 44L12 46M52 46L59 44" stroke="${shade(c, -0.2)}" stroke-width="2"/>` : `<path d="M17 52H47M4 44L12 46M52 46L60 44" stroke="${shade(c, -0.15)}" stroke-width="2.4"/>`);
      break;
    case "hoodie": case "cardigan":
      body = top("long", s.crop ? 40 : 56) + (p.kind === "hoodie"
        ? `<path d="M22 10Q32 -4 42 10Q32 18 22 10Z" fill="${shade(c, -0.12)}" ${OUT}/>` + (s.open ? `<path d="M32 12V56" stroke="#c9ccd2" stroke-width="1.4"/>` : `<path d="M22 40H42L40 50H24Z" fill="none" ${seam(c)}/><path d="M29 12V20M35 12V20" stroke="#f4f4f2" stroke-width=".8"/>`) + print(s.print)
        : `<path d="M24 8L32 30V56M40 8L32 30" ${seam(c)}/>${[34, 40, 46, 52].map((y) => `<circle cx="34" cy="${y}" r="1" fill="${d}"/>`).join("")}`);
      if (p.pattern === "colorblock") body += `<path d="M17 38H47V56H17Z" fill="${c2}" ${OUT}/>`;
      break;
    case "jacket": case "coat": case "suitJacket": {
      const bottom = p.kind === "coat" ? 62 : s.length === "thigh" ? 60 : 54;
      body = top("long", bottom);
      if (s.neck === "lapel") body += `<path d="M24 8L30 30L28 22L22 14ZM40 8L34 30L36 22L42 14Z" fill="${shade(c, -0.12)}" ${OUT}/><path d="M32 30V${bottom}" ${seam(c)}/>${[36, 44].map((y) => `<circle cx="34" cy="${y}" r="1.1" fill="${d}"/>`).join("")}`;
      else if (s.neck === "hood") body += `<path d="M22 10Q32 -4 42 10Q32 18 22 10Z" fill="${shade(c, -0.12)}" ${OUT}/><path d="M32 12V${bottom}" stroke="${d}" stroke-width="1.2"/>`;
      else if (s.neck === "collar") body += neck("collar");
      else body += `<path d="M32 9V${bottom}" stroke="#c9ccd2" stroke-width="1.3"/><path d="M24 7H40" stroke="${shade(c, -0.2)}" stroke-width="3"/>`;
      if (p.kind === "suitJacket") body += `<path d="M37 22H43" stroke="#f4f4f2" stroke-width="2"/>`;
      if (p.pattern === "colorblock") body += `<path d="M8 16L4 46L12 48L17 26Z M56 16L60 46L52 48L47 26Z" fill="${c2}" ${OUT}/>`;
      if (p.pattern === "quilted") body += [20, 28, 36, 44].map((y) => `<path d="M17 ${y}H47" ${seam(c)}/>`).join("");
      body += `<path d="M20 ${bottom - 12}h7M37 ${bottom - 12}h7" ${seam(c)}/>`;
      break;
    }
    case "shorts": body = legs(s.length === "mini" ? 14 : 20, s.fit); break;
    case "pants": case "dressPants": body = legs(48, s.fit); break;
    case "skirt": body = skirtShape(s.length === "maxi" ? 46 : s.length === "midi" ? 36 : 20, s.fit) + `<rect x="20" y="6" width="24" height="4" fill="${shade(c, -0.1)}" ${OUT}/>`; break;
    case "dress": {
      const len = s.length === "maxi" ? 32 : 24, sl = s.sleeve ?? "none";
      body = skirtShape(len, s.fit, 26) + top(sl, 28) + neck(s.neck);
      break;
    }
    case "socks": {
      const h = s.height === "ankle" ? 10 : s.height === "crew" ? 22 : s.height === "knee" ? 36 : 46, y0 = 52 - h;
      body = `<path d="M24 ${y0}H36V46Q36 52 42 52H50Q56 52 56 57Q56 62 50 62H30Q24 62 24 56Z" fill="${F}" ${OUT}/><rect x="24" y="${y0}" width="12" height="3" fill="${shade(c, -0.15)}"/><path d="M48 52Q54 52 54 57" ${seam(c)}/>`;
      break;
    }
    case "belt": body = `<rect x="4" y="27" width="56" height="10" rx="2" fill="${F}" ${OUT}/><rect x="10" y="24" width="12" height="16" rx="2" fill="none" stroke="${c2}" stroke-width="2.4"/><path d="M16 32H24" stroke="${c2}" stroke-width="1.6"/>${[34, 42, 50].map((x) => `<circle cx="${x}" cy="32" r="1" fill="${d}"/>`).join("")}`; break;
    case "hat": body = hatSvg(p, F, c, c2, d); break;
    case "glasses": {
      // Two lenses tinted as they are, the bridge, the arms' ends.
      const tint = c2, op = /sunglasses|shades|aviator|tint/i.test(p.name) ? 0.75 : 0.18;
      body = [18, 46].map((x) => `<ellipse cx="${x}" cy="32" rx="12" ry="9" fill="${tint}" fill-opacity="${op}" stroke="${c}" stroke-width="3"/>`).join("") + `<path d="M30 30Q32 27 34 30" stroke="${c}" stroke-width="2.4" fill="none"/><path d="M6 30H2M58 30H62" stroke="${c}" stroke-width="2.4"/>`;
      break;
    }
    case "tie": body = `<path d="M27 6H37L35 14H29Z" fill="${F}" ${OUT}/><path d="M29 14H35L40 46L32 58L24 46Z" fill="${F}" ${OUT}/><path d="M29 14H35L34.2 17H29.8Z" fill="${d}" opacity=".35"/>`; break;
    default: body = shoeSvg(p, F, c, c2, d);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}"><defs>${patternDef(id, p.pattern, c, c2)}</defs>${body}</svg>`;
}

function shoeSvg(p: Piece, F: string, c: string, c2: string, d: string) {
  const sole = /Retro court/.test(p.name) ? "#c9c9c6" : p.kind === "crocs" ? "#f2f2f0" : p.kind === "boots" && p.name.includes("rain") ? shade(c, -0.3) : p.kind === "dressShoes" || p.kind === "heels" ? "#1a1a1d" : "#f4f4f2";
  switch (p.kind) {
    case "sneakers": {
      const high = p.shape.height === "high";
      return `<path d="M6 48Q6 ${high ? 22 : 34} ${high ? 18 : 16} ${high ? 20 : 32}L28 ${high ? 20 : 32}Q34 40 46 40Q58 42 58 48Z" fill="${F}" stroke="rgba(0,0,0,.42)" stroke-width="1"/><path d="M5 48H59V53Q59 56 55 56H8Q5 56 5 52Z" fill="${p.kind === "sneakers" && p.name.includes("platform") ? "#f4f4f2" : sole}" stroke="rgba(0,0,0,.35)" stroke-width="1"/><path d="M26 34L40 40M24 38L38 44" stroke="${c2}" stroke-width="1.6"/><path d="M12 44Q22 40 30 46" stroke="${c2}" stroke-width="2" fill="none"/>`;
    }
    case "boots": {
      const top = p.shape.height === "high" ? 4 : 22;
      return `<path d="M14 ${top}H32V40Q40 40 50 42Q58 44 58 50H10L12 ${top + 6}Z" fill="${F}" stroke="rgba(0,0,0,.42)" stroke-width="1"/><path d="M9 50H59V55Q59 57 56 57H12Q9 57 9 54Z" fill="${/cow(boy|girl)/.test(p.name) ? "#6a4529" : "#2a2420"}"/>${p.name.includes("heeled") ? `<rect x="11" y="50" width="6" height="10" fill="#2a2420"/>` : ""}${p.name.includes("sheepskin") ? `<rect x="13" y="${top}" width="20" height="5" fill="${c2}"/>` : ""}${/cow(boy|girl)/.test(p.name) ? `<path d="M18 ${top + 10}Q24 ${top + 16} 28 ${top + 8}" stroke="${c2}" stroke-width="1.2" fill="none"/>` : ""}`;
    }
    case "sandals": return `<path d="M6 50H58Q60 54 56 55H8Q4 54 6 50Z" fill="${p.name.includes("platform") ? c2 : "#6a4a2e"}"/><path d="M14 50Q20 40 28 50M30 50Q36 38 44 50M18 46H40" stroke="${c}" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M10 50Q10 42 16 44" stroke="${c}" stroke-width="3" fill="none"/>`;
    case "flipflops": return `<ellipse cx="32" cy="48" rx="26" ry="7" fill="${F}" stroke="rgba(0,0,0,.42)" stroke-width="1"/><path d="M22 48L34 42L46 48" stroke="${c2}" stroke-width="2.6" fill="none" stroke-linecap="round"/>`;
    case "crocs": return `<path d="M8 50Q8 30 24 30H40Q58 32 58 50Z" fill="${F}" stroke="rgba(0,0,0,.42)" stroke-width="1"/><path d="M7 50H59V54H7Z" fill="${shade(c, -0.12)}"/>${[[22, 38], [30, 36], [38, 37], [46, 41], [26, 44], [34, 43], [42, 45]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.7" fill="${shade(c, -0.35)}"/>`).join("")}<path d="M14 40Q8 44 14 48" stroke="${shade(c, -0.2)}" stroke-width="2.4" fill="none"/>`;
    case "dressShoes": return `<path d="M6 48Q6 36 16 36H30Q40 38 50 40Q60 42 60 48Z" fill="${F}" stroke="rgba(0,0,0,.42)" stroke-width="1"/><path d="M5 48H60V52H5Z" fill="${sole}"/><rect x="8" y="48" width="8" height="6" fill="${sole}"/><path d="M28 38Q36 44 44 41" stroke="${d}" stroke-width="1" fill="none"/><path d="M50 41Q55 44 58 47" stroke="${shade(c, 0.3)}" stroke-width="1" fill="none"/>`;
    case "heels": {
      const h = p.shape.height === "high" ? 16 : p.shape.height === "mid" ? 9 : 2;
      return `<path d="M8 ${48 - h}Q20 ${46 - h} 30 48Q44 50 58 48Q60 52 56 53H30Q22 ${52 - h} 12 ${52 - h}Z" fill="${F}" stroke="rgba(0,0,0,.42)" stroke-width="1"/><path d="M10 ${52 - h}H${p.shape.height === "mid" ? 16 : 13}L${p.shape.height === "mid" ? 15 : 12} 56H11Z" fill="${shade(c, -0.25)}"/>${p.name.includes("strappy") ? `<path d="M30 46Q34 36 40 46" stroke="${c}" stroke-width="2.4" fill="none"/>` : ""}`;
    }
    default: return "";
  }
}

function hatSvg(p: Piece, F: string, c: string, c2: string, d: string) {
  switch (p.shape.style) {
    case "cap": case "snapback": case "trucker":
      return `<path d="M12 40Q12 16 34 16Q52 18 52 40Z" fill="${F}" stroke="rgba(0,0,0,.42)" stroke-width="1"/>${p.shape.style === "trucker" ? `<path d="M30 17Q52 18 52 40H34Z" fill="${c2}" opacity=".9"/>` : ""}<path d="M50 38Q64 38 62 44Q56 46 48 42Z" fill="${p.shape.style === "snapback" ? c2 : shade(c, -0.1)}" stroke="rgba(0,0,0,.42)" stroke-width="1"/><circle cx="32" cy="16" r="2" fill="${d}"/><path d="M32 16V40" stroke="${d}" stroke-width=".8"/>`;
    case "beanie": return `<path d="M12 42Q12 12 32 12Q52 12 52 42Z" fill="${F}" stroke="rgba(0,0,0,.42)" stroke-width="1"/><rect x="11" y="36" width="42" height="10" rx="2" fill="${shade(c, -0.12)}" stroke="rgba(0,0,0,.42)" stroke-width="1"/>`;
    case "bucket": return `<path d="M18 38L22 18H42L46 38Z" fill="${F}" stroke="rgba(0,0,0,.42)" stroke-width="1"/><path d="M6 44Q32 34 58 44Q32 50 6 44Z" fill="${shade(c, -0.1)}" stroke="rgba(0,0,0,.42)" stroke-width="1"/>`;
    case "fedora": case "cowboy": {
      const brim = p.shape.style === "cowboy" ? "M2 40Q8 30 16 38Q32 44 48 38Q56 30 62 40Q32 52 2 40Z" : "M4 42Q32 34 60 42Q32 48 4 42Z";
      return `<path d="M18 40L20 20Q32 14 44 20L46 40Z" fill="${F}" stroke="rgba(0,0,0,.42)" stroke-width="1"/><path d="M26 18Q32 24 38 18" stroke="${d}" stroke-width="1.2" fill="none"/><rect x="19" y="33" width="26" height="4" fill="${c2}"/><path d="${brim}" fill="${shade(c, -0.08)}" stroke="rgba(0,0,0,.42)" stroke-width="1"/>`;
    }
    case "sun": return `<ellipse cx="32" cy="42" rx="30" ry="9" fill="${F}" stroke="rgba(0,0,0,.42)" stroke-width="1"/><path d="M20 40Q20 22 32 22Q44 22 44 40Z" fill="${F}" stroke="rgba(0,0,0,.42)" stroke-width="1"/><rect x="20" y="34" width="24" height="4" fill="${c2}"/>`;
    case "beret": return `<ellipse cx="34" cy="30" rx="24" ry="12" fill="${F}" stroke="rgba(0,0,0,.42)" stroke-width="1"/><path d="M18 36Q32 44 46 36V40Q32 46 18 40Z" fill="${shade(c, -0.15)}"/><path d="M34 18V14" stroke="${d}" stroke-width="2"/>`;
    case "visor": return `<path d="M12 36Q32 28 52 36V40Q32 34 12 40Z" fill="${F}" stroke="rgba(0,0,0,.42)" stroke-width="1"/><path d="M40 38Q60 38 60 46Q50 48 38 42Z" fill="${c2}" stroke="rgba(0,0,0,.42)" stroke-width="1"/>`;
    default: return "";
  }
}
