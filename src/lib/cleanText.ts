// Words a username or a name can't have in it (sexual, slurs, swearing), in the game's languages. It sees through
// l3tters as numbers, sp.a.c.e.d or strrretched ones, accents and look-alike letters, and leaves ordinary words and
// names that only happen to contain one (Cassandra, Dickinson, Essex, Yoshito). Add words here, with a test.

/** Not allowed anywhere, inside another word either. */
const ANYWHERE = `fuck phuck fck fuking fuker motherfuk shit bitch biatch cunt pussy penis vagina vajina dick cock porn sex
  nigger nigga faggot whore slut boob titties titty tittie dildo orgasm blowjob handjob rimjob jizz erection erotic masturbat ejaculat
  testicle scrotum butthole buttplug asshole arsehole dumbass jackass fatass bigass niceass asslick bigtit nicetit cumshot cumdump
  cumlover cumslut creampie gangbang deepthroat hentai bdsm onlyfans fetish wanker bastard bollock retard tranny rapist
  molest pedophil paedo incest hitler neonazi heilh killyourself
  mierda pendejo cabron maricon gilipoll putamadre hijodeputa hijoputa tuputa putita mamaguevo mamahuevo 
  merde putain salope connard connasse encule niquetamere couille batard
  caralho buceta fodase punheta filhodaputa
  fotze arschloch wichser schlampe hurensohn schwuchtel
  cazzo stronz puttan minchia vaffancul pompino
  blyat blyad pizdec pizda mudak zalupa 
  madarchod maderchod behenchod bhenchod bhosdi bhosad chutiya chutiye randwa
  хуй хуе хуя пизд ебат ебан ебал заеб уеб ебло блят бляд пидор пидар мудак залуп шлюх гандон говн дроч минет
  شرموط قحب عاهر منيوك متناك كسمك كسام
  مادرچود بھوسڑ بہنچود رنڈی چوتیا گانڈو
  मादरचोद बहनचोद भोसड़ चूतिया चुदा चुदै रंडी गांडू लौड़ा
  চোদা চুদি মাগি খানকি ভোদা শুয়োরেরবাচ্চা
  傻逼 傻屄 煞笔 操你 草你妈 肏 鸡巴 雞巴 婊子 强奸 強姦 他妈的 妈逼 阴茎 陰莖 阴道 陰道 妓女 做爱 做愛 色情`.split(/\s+/);
/** Not allowed as a word of its own (they're inside too many ordinary ones). */
const ALONE = `ass asses arse cum cums cumming tit tits anal anus clit fag fags rape raped raper twat wank nazi nazis pedo pedos milf
  milfs nude nudes horny boner semen hoe hoes thot prick kkk kys spic chink gook coon niga nigas fuk fuks
  sperm sperma nigg orgy orgies piss pissed pissoff
  puta putas puto putos pene verga culo polla pollas joto pute putes nique fdp porra pau hure fick suka cyka gandu choot culero culeros culiao follar viado viados foder ficken ficker pidor pidar
  сука суки бля ебу كس طيز چوت لنڈ गांड लंड चूत`.split(/\s+/);
/** Ordinary words and names with one of the first list in them (allowed inside a longer word too; patterns). */
const FINE = `scunthorpe dickinson dickinsen dickens dickenson dickson dickerson dickey benedick riddick reddick roddick
  peacock hancock hitchcock babcock woodcock shuttlecock weathercock alcock cocktail cockpit cockatoo cockatiel cockney cockroach
  cocker cockburn cockrell essex sussex middlesex wessex sexton sextet sextant sexto sexta snigger therapist pussycat pissarro
  poorn shiite shita(?!ss) [ao]shito(?!n) yoshi satoshi toshi
  hoshi rushiti li[vf]shit pushit mishit retardant whitler whittler slutsk slutzk dacunto cockle cockapoo cockatrice vodicka wodicka goedicke
  booboo haboob gamecock shiitak shitzu terapista cerotic bisexual asexual homosexual pennis(?=[iot]) penist(?=[eo]) penisson`.split(/\s+/);

/** Real surnames with one of the first list in them (only as a word of its own: "hugedick" isn't the Edick family). */
const SURNAMES = new Set(`burdick adcock aycock heacock pitcock edick fosdick dicken dickert cockrum dickison dickerman redick dickie bundick ruddick lydick cocke
  maycock hedgecock haycock haithcock pocock laycock cockrill glasscock glascock cocklin leacock cockett sexson heathcock cockayne bocock
  trebilcock widick rodick dickel smedick sandercock murdick dickhaus cockman cockfield cockram woolcock sporn sexauer dicke bendick sincock
  haddick elcock cockroft cockrel cockriel cockran biddick pincock paddick jacocks dickmann dickman dickes dickason wilcock nydick medick
  hiscock handcock growcock dickhoff waddick rudick radick hatchcock harthcock dickhaut addicks teddick sluter sladick chadick caddick
  dickus dickow dickeson dedicke cundick cockley tendick pidcock lacock hescock decock bradick bowcock boocock stadick simcock overdick
  ollendick oberdick nordick ladick fredicks dickun dickstein dickirson dickins cockrin cockreham blacock allcock acock`.split(/\s+/));

const LIKE: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "8": "b", "9": "g", "@": "a", "$": "s", "€": "e", "!": "i", "|": "i", "+": "t" };
const TWIN: Record<string, string> = { а: "a", е: "e", о: "o", р: "p", с: "c", у: "y", х: "x", к: "k", м: "m", т: "t", і: "i", ѕ: "s", ј: "j", н: "h", в: "b", α: "a", ε: "e", ο: "o", ρ: "p", ι: "i", κ: "k", ν: "v", τ: "t", υ: "u", χ: "x" };
/** One way of writing each letter: small, no accents (Latin, Cyrillic, Arabic marks; other scripts' vowel signs stay). */
const plain = (s: string) => s.normalize("NFKD").toLowerCase().replace(/[\u0300-\u036f\u0640\u064b-\u065f\u0670]/g, "").replace(/ı/g, "i");
const esc = (c: string) => c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** The word with its letters stretched (`one` → what a single letter may be). */
const stretched = (w: string, one: (c: string) => string) => (plain(w).match(/(.)\1*/gsu) ?? []).map((run) => { const c = [...run]; return c.length > 1 ? `${esc(c[0]!)}{${c.length},}` : one(esc(c[0]!)); }).join("");
const anywhere = new RegExp(ANYWHERE.map((w) => stretched(w, (c) => `${c}+`)).join("|"), "u");
const alone = new RegExp(`^(?:${ALONE.map((w) => stretched(w, (c) => `(?:${c}|${c}{3,})`)).join("|")})$`, "u");
const fine = new RegExp(FINE.join("|"), "g");
const words = (s: string) => s.split(/[^\p{L}\p{M}]+/u).filter((w) => w && !SURNAMES.has(w));

function bad(text: string) {
  const w = words(text.replace(fine, " "));
  if (w.some((x) => anywhere.test(x) || alone.test(x))) return true;
  // Written apart: "p.e.n.i.s", "f u c k", "pen is".
  let run = "";
  for (const x of [...w, ""]) {
    if (x && [...x].length <= 2) { run += x; continue; }
    if (run && (anywhere.test(run) || alone.test(run))) return true;
    run = "";
  }
  const all = w.join("");
  return w.length > 1 && (anywhere.exec(all)?.[0] === all || alone.test(all));
}

/** True if there's nothing in it that a username or a name can't have. */
export function isClean(s: string): boolean {
  const camel = s.normalize("NFKC").replace(/(\p{Ll})(\p{Lu})/gu, "$1 $2");
  if (/coño|coñazo/i.test(s.normalize("NFC")) || /(^|\D)1488(\D|$)/.test(s)) return false;
  for (const t of [plain(s), plain(camel)]) {
    const read = t.replace(/[^\p{L}\p{M}\s]/gu, (c) => LIKE[c] ?? c);
    for (const v of [t, read, t.replace(/1/g, "l").replace(/[^\p{L}\p{M}\s]/gu, (c) => LIKE[c] ?? c), read.replace(/./gu, (c) => TWIN[c] ?? c)]) if (bad(v)) return false;
  }
  return true;
}
export const NAME_REFUSED = "This name is not available.";
export const USERNAME_REFUSED = "This username is not available.";
