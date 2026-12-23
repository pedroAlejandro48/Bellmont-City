// Being late to a front-desk job, and the people who text you about it (pure). No AI service: every message is put
// together fresh from many written pieces in the voice of whoever sends it, and never repeats one sent before.
//
// Late 10 in-game minutes (not clocked in): the manager asks whether you'll make it. Late 30: the first time a warning
// ("late again and you're fired"), the next time you're fired and turned down for 10 game days (every application
// before then gets a no); after that they give you another chance. Unlimited. Any day you're 30 minutes late, a
// coworker from that place texts you an hour after the shift ends. You can answer: nice messages raise their trust,
// dry ones leave it, mean or inappropriate ones lower it (the first gets a confused reply, the second ends the chat for
// good). Along the way they ask about your hobbies; at 100% trust their next reply invites you to something you'd like.
import { clockHour } from "./config";
import { HOUR_S, PATTERN_NAME, WORKPLACE, dayOf, managerName, nextShifts, shiftTime, type Mail, type WorkJob, type WorkPlace } from "./work";

const MIN = HOUR_S / 60;
export const ASK_LATE = 10 * MIN;
export const WARN_LATE = 30 * MIN;
export const BAN_DAYS = 10;
/** A coworker texts this long after the shift you were 30 minutes late for ends. */
export const CHECK_AFTER = HOUR_S;

/** Per workplace: strikes (a warning given), times fired, the day the ban ends (applications before it are turned
 *  down), how many were turned down this ban. */
export type WorkRec = { strikes: number; fired: number; bannedUntil: number; rejects: number };
export type CoMsg = { me: boolean; text: string; at: number };
export type Tone = "nice" | "dry" | "mean";
/** A coworker's chat: the messages, trust 0–100, mean messages so far (2 = they never answer again), nice replies,
 *  check-ins, the hobby questions asked, what you've said you like, whether they've invited you (and to what), your
 *  messages waiting for an answer (their tones) and when it comes (real ms). */
export type CoChat = {
  msgs: CoMsg[]; trust: number; mean: number; nice: number; checks: number; asked: number;
  likes: Record<string, number>; followed: string[]; invited: string | null;
  waiting: Tone[]; replyAt: number; unread: number;
  /** What your last waiting message said (the reply answers it). */
  last: { likes: string[]; reason: string | null; asks?: boolean } | null;
  /** What their latest message was about (the answers offered follow it). */
  topic?: Topic | undefined;
  /** The four answers offered to their latest message (2 nice, 1 dry, 1 mean, shuffled); gone once one is sent. */
  options?: CoOption[] | undefined;
};
export type Topic = { k: "check"; fired?: boolean } | { k: "q"; q: number } | { k: "follow"; h: string; i?: number } | { k: "invite" } | { k: "confused" } | { k: "dry" } | { k: "chat" };
export type CoOption = { text: string; tone: Tone; likes: string[]; reason: string | null; asks: boolean };
export type CoCheck = { place: WorkPlace; at: number; fired: boolean };

export const newChat = (): CoChat => ({ msgs: [], trust: 0, mean: 0, nice: 0, checks: 0, asked: 0, likes: {}, followed: [], invited: null, waiting: [], replyAt: 0, unread: 0, last: null });

type R = () => number;
const pick = <T,>(a: readonly T[], r: R) => a[Math.floor(r() * a.length) % a.length]!;
const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? "");
/** Tries `make` until its text isn't one already used (up to 30 tries; the last one otherwise). */
function fresh(make: () => string, used: readonly string[]) {
  let t = make();
  for (let i = 0; i < 30 && used.includes(t); i++) t = make();
  return t;
}

// ─── The managers ────────────────────────────────────────────────────────────────────────────────────────────────
type Parts = [string[], string[], string[]];
type Voice = { ask: Parts; again: string[]; warn: Parts; fire: Parts; fireAgain: string[]; reject: Parts; rejectMore: string[]; rehire: Parts; rehireAgain: string[] };
const VOICES: Record<WorkPlace, Voice> = {
  // Clara (the café): warm, caring, a little anxious.
  cafe: {
    ask: [["Hi, it's Clara 🙂", "Hey! Clara here.", "Hi there, it's Clara from {place}.", "Hi, sorry to bother you, it's Clara."],
      ["Your shift started at {time} and I haven't seen you yet.", "It's a little past {time} and the counter's waiting for you.", "I just noticed you're not in yet, your shift was at {time}.", "The coffee's brewing but your spot behind the counter is empty, and it's past {time}."],
      ["Are you going to make it? Just let me know you're okay.", "Will you make it today? No stress, I just need to know.", "Are you on your way? I hope everything's alright!", "Can you send me a quick message? I'm a little worried."]],
    again: ["And after last time, I'm honestly a bit worried.", "I really hoped we were past this after last time.", "Please tell me this isn't going to be like last time."],
    warn: [["Okay, I've been waiting...", "Hi. I need to talk to you about today.", "I'm not angry, I promise. Just a bit hurt.", "I don't like sending messages like this one."],
      ["You're thirty minutes late and you didn't even message me.", "It's been half an hour since {time}, and I had to cover the register myself.", "Half an hour late, and the rush hit us hard without you.", "Thirty minutes went by and I kept looking at the door for you."],
      ["I like having you here, so please hear this: if you're late like this again, I'll have to let you go.", "I really don't want to say this, but if it happens again, I can't keep you on.", "Next time this happens I'll have to fire you. Please don't make me do that.", "If you're this late again, it'll be your last day with us. I know you can do better."]],
    fire: [["This is really hard for me to write.", "I'm so sorry it's come to this.", "I waited, and I kept hoping you'd walk in.", "I've written and deleted this message three times."],
      ["You're late again, after I told you what would happen.", "Another half hour gone, after our last talk.", "I gave you a warning, and today you're late again.", "It's thirty minutes past {time} again."],
      ["I have to let you go. Please don't apply here for the next ten days, I wouldn't be able to say yes. Take care of yourself.", "I'm letting you go. If you want to try again, wait at least ten days. I truly wish you the best.", "We can't keep you on the team anymore. Give it ten days before you apply again. Look after yourself, okay?"]],
    fireAgain: ["I gave you another chance and it hurts that it ended the same way.", "I really thought this time would be different."],
    reject: [["Hi, I saw your application.", "Hey, I got your application...", "Oh, hi again.", "Hi! Your name popped up in my inbox."],
      ["It hasn't been ten days yet since we let you go.", "I'm sorry, but it's too soon after what happened.", "I asked you to give it ten days, and it hasn't been that long."],
      ["The answer is no for now. Please wait a little longer.", "I can't say yes yet. Try again when the ten days are up.", "It's a no for now. I hope you understand. 🙁"]],
    rejectMore: ["You've asked a few times now, and it's still too early.", "Asking again won't move the date, I'm afraid."],
    rehire: [["Hi! I saw your name come up again.", "Well, look who it is! 🙂", "Hi, I've been thinking about your application.", "Hello again! I'm smiling as I write this."],
      ["I believe in second chances, so you're back on the team as our cashier.", "It's been long enough, and I'd like to give you another chance at the register.", "I'm happy to say yes: you're back with us at {place}."],
      ["Your first shift is Day {day}, {shift}. Please, please be on time this time.", "We start again on Day {day}, {shift}. Let's make this one count.", "See you Day {day}, {shift}. I know you can do this."]],
    rehireAgain: ["Yes, again. I just can't give up on people.", "I know we've been here before, but I still believe in you."],
  },
  // Marco (the pizza place): passionate, dramatic.
  pizza: {
    ask: [["Ciao! Marco here.", "Hey hey, it's Marco!", "Marco from {place} here.", "Pronto? It's Marco."],
      ["The ovens are hot since {time} but no you!", "It's past {time} and your apron is still hanging on the hook.", "Your shift started at {time}, where are you?", "I look at the door, I look at the clock, {time} is gone."],
      ["You're coming, sì? Tell me you're coming.", "Are you going to make it? Send me something, anything!", "Are you on the way? The pizzas don't sell themselves!", "You make it today? Answer me, eh?"]],
    again: ["And after last time... please, don't do this to me again.", "I'm starting to get the same feeling as last time.", "Remember our little talk? I do."],
    warn: [["Mamma mia.", "Okay. Okay. I'm calm.", "Listen to me carefully.", "Madonna, what a day."],
      ["Thirty minutes! I had customers lining up to the door.", "Half an hour late, and I was running the register with flour on my hands.", "Thirty minutes late and not one message. Not one!", "Half an hour I wait for you, my pizzas getting cold."],
      ["I like you, really, but one more time like this and you're out.", "If this happens again, that's it, finito, I have to let you go.", "Next time you're this late, I fire you. I don't want to, so don't make me.", "Again like this and we say goodbye. Capisci?"]],
    fire: [["I'm sorry. Really, I am.", "This breaks my heart a little.", "I told you, and you didn't listen.", "Ah. Here we are."],
      ["Late again, after I warned you.", "Another half hour, after everything we said.", "Once more you're not here while the ovens are going."],
      ["Finito. You're fired. Don't come asking for ten days, the answer will be no.", "I have to let you go. Ten days, at least, before you even think of applying again.", "You're off the team. Wait ten days, then we'll see. Arrivederci."]],
    fireAgain: ["Second chance, and still! I'm too soft, everybody says so.", "I gave you my trust again and look."],
    reject: [["Ah, your application. I saw it.", "Ciao... I got your application.", "Again you apply? I see it.", "Your name, on my desk again, eh?"],
      ["Ten days I said, and it hasn't been ten days.", "It's too soon. My memory is very good.", "The ten days are not over yet, my friend."],
      ["No for now. Come back when it's time.", "The answer is no. Be patient a little.", "Not yet. Patience, eh?"]],
    rejectMore: ["Every day you ask, every day I say no. Wait!", "You're persistent, I like that, but still no."],
    rehire: [["Ciao! Your name again on my desk!", "Okay, okay, I'm a softie.", "Bentornato! Welcome back!", "Ahh, look who's back!"],
      ["Everybody deserves a second chance, so the register is yours again.", "I'm giving you another shot at {place}.", "You're back on the team. Don't make me regret it!"],
      ["First shift Day {day}, {shift}. On time, capisci?", "We start Day {day}, {shift}. Bring your best.", "Day {day}, {shift}. Be early, I'll even save you a slice."]],
    rehireAgain: ["Third time lucky, eh?", "Yes, I know, I know. Me and my big heart."],
  },
  // Kenji (fine dining): formal, precise, coolly disappointed.
  fine: {
    ask: [["Hello. This is Kenji Watanabe.", "Hello. Kenji Watanabe, from {place}.", "This is Mr. Watanabe.", "Good day. Kenji Watanabe writing."],
      ["Your shift began at {time}. You are not here.", "It is now past {time}, and your station is empty.", "I note that you have not arrived for your {time} shift.", "The register has been unattended since {time}."],
      ["Please confirm whether you will be arriving.", "Kindly tell me whether you intend to come in today.", "I would appreciate an answer: will you be here?", "Please advise me of your arrival time."]],
    again: ["Given your previous warning, I expected better.", "I trust you remember our last conversation.", "This is not the first time, which concerns me."],
    warn: [["I will be direct.", "This message is a formal warning.", "I am disappointed.", "I must address today."],
      ["You are thirty minutes late, without a word.", "Thirty minutes have passed since {time}. Our guests noticed.", "Half an hour late is not acceptable at {place}.", "You left the register unattended for thirty minutes."],
      ["If you are late in this way again, your employment will end.", "One more such delay, and I will have to dismiss you.", "Please understand: the next time will be the last.", "Should it happen again, I will not keep you on."]],
    fire: [["I regret to inform you.", "I gave you clear notice.", "This is the outcome I hoped to avoid.", "I will keep this brief."],
      ["You are again thirty minutes late after my warning.", "Once more you have not arrived on time.", "Despite the warning, you are late again."],
      ["Your employment at {place} ends today. I will not consider a new application for ten days.", "You are dismissed. Applications from you will be declined for the next ten days.", "We part ways today. After ten days, you may apply again, if you wish."]],
    fireAgain: ["A second opportunity was given. It was not taken.", "I made an exception for you once. I will note how it ended."],
    reject: [["Your application has been received.", "I have read your application.", "Hello. I have your application in front of me."],
      ["Ten days have not yet passed since your dismissal.", "As I said, ten days must pass first.", "It is too soon."],
      ["It is declined.", "My answer is no.", "I must decline. Please respect the waiting period."]],
    rejectMore: ["Repeated applications will not shorten the period.", "I have already answered this question."],
    rehire: [["Hello. I have reconsidered.", "Your application has been reviewed.", "Good news, of a kind.", "Hello. I have decided."],
      ["I am willing to offer you a second opportunity at {place}.", "You may return to the register.", "I will give you one more chance."],
      ["Your first shift is Day {day}, {shift}. Punctuality is everything.", "Report on Day {day}, {shift}. Five minutes early is on time.", "Day {day}, {shift}. I expect you to prove me right."]],
    rehireAgain: ["I do not usually do this more than once.", "Against my better judgment, again."],
  },
  // Dana (the burger place): blunt, casual, tough but fair.
  burger: {
    ask: [["Yo, it's Dana.", "Hey. Dana.", "Dana here.", "It's Dana from {place}."],
      ["Shift started at {time}. Where you at?", "It's past {time} and the grill's going without you.", "Clock says {time} came and went.", "Your register's sitting empty since {time}."],
      ["You gonna make it or what?", "You coming in? Text me back.", "Making it today? Need to know.", "On your way? Gimme a heads up."]],
    again: ["Not again, please.", "Really? Again?", "We literally just talked about this."],
    warn: [["Alright, real talk.", "Look.", "Not cool.", "Okay, we gotta talk."],
      ["Thirty minutes late and no text. I had to jump on the register.", "Half an hour. The line was out the door.", "30 minutes late. Nobody knew where you were.", "Half an hour late, I was flipping burgers and ringing people up."],
      ["Next time you pull this, you're done here.", "Do it again and I'm letting you go. No hard feelings, just how it is.", "One more like this and you're fired. Simple as that.", "Again and you're out. I mean it."]],
    fire: [["Told you.", "Yeah, so.", "Can't say I didn't warn you.", "Welp."],
      ["Late again.", "Another thirty minutes, after the warning.", "Second time, same thing."],
      ["You're fired. Don't bother applying for 10 days.", "We're done. Give it ten days before you even try.", "I'm letting you go. Ten days minimum before you apply. Take care."]],
    fireAgain: ["Gave you another shot and you blew it again.", "Same story, different week."],
    reject: [["Saw your application.", "Ha. Nice try.", "Got your app.", "You again?"],
      ["Ten days, remember?", "It's not been ten days.", "Too early, buddy."],
      ["No.", "Answer's no.", "Still no. Wait it out."]],
    rejectMore: ["Keep asking, keep getting no.", "Spamming me won't help lol."],
    rehire: [["Alright, alright.", "Hey, you again!", "Okay, you got me.", "Fine. FINE."],
      ["You're back on the register.", "I'm giving you another shot.", "Second chance. Don't blow it."],
      ["Day {day}, {shift}. Be there.", "First shift's Day {day}, {shift}. On time this time.", "See you Day {day}, {shift}. Don't be late, I mean it."]],
    rehireAgain: ["Don't make me regret this. Again.", "Yeah yeah, I know. I'm too nice."],
  },
  // Samuel (Fresh Market): fatherly, patient, gently funny.
  grocery: {
    ask: [["Hello, it's Samuel.", "Hi there, Samuel from Fresh Market.", "Samuel here.", "Hello friend, Samuel writing."],
      ["Your shift began at {time} and the till is lonely without you.", "It's a little after {time} and I haven't seen you come in.", "I'm standing by the register and you're not here yet, it was {time}.", "The shoppers are lining up and your shift started at {time}."],
      ["Will you make it? A quick reply is all I need.", "Are you coming in today? I hope you're alright.", "Are you on your way, friend?", "Let me know you're okay and on your way."]],
    again: ["After last time, I'm a little worried, I won't lie.", "I was hoping last time was the last time.", "I keep thinking about our last chat."],
    warn: [["Friend, we need to talk.", "I'm going to be honest with you.", "I've been patient.", "I don't enjoy writing this."],
      ["Thirty minutes late, and the line reached the bread aisle.", "Half an hour has gone and I had to cover the till myself.", "You're thirty minutes late, and not a word.", "Thirty minutes I kept the till warm for you."],
      ["If it happens again, I'll have to let you go. I'd rather not.", "One more time like this and I can't keep you. Please don't let that happen.", "Next time, I'll have to fire you. I believe you can do better.", "If you're this late again, it will be your last day. Let's not get there."]],
    fire: [["My friend, I'm sorry.", "This is not easy.", "I hoped I'd never send this.", "I'm sitting in the back office with a heavy heart."],
      ["You're late again, after we talked.", "Another half hour late, after the warning.", "Once more, the till waited for you."],
      ["I have to let you go. Wait ten days before you apply again, the answer would be no before that. Look after yourself.", "Today is your last day with us. In ten days you're welcome to try again.", "I'm letting you go. Give it ten days, then come and see me."]],
    fireAgain: ["I opened the door for you again, and here we are.", "I gave you a fresh start, and it ended the same way."],
    reject: [["Hello, I got your application.", "Ah, I see your name again.", "Hello friend.", "Your application reached me."],
      ["It hasn't been ten days yet.", "It's still too soon, I'm afraid.", "Ten days, remember? We're not there yet."],
      ["So it's a no, for now.", "I have to say no for now. Be patient.", "The answer is no today. Soon."]],
    rejectMore: ["Patience, friend. Asking every day won't change it.", "I admire the determination, but it's still no."],
    rehire: [["Welcome back!", "Good news, friend.", "I've been hoping you'd apply.", "Hello! Guess what."],
      ["The till is yours again.", "I'd like to give you a fresh start at Fresh Market.", "Everyone deserves a second chance, and here's yours."],
      ["First shift Day {day}, {shift}. I'll be waiting, coffee in hand.", "We'll see you Day {day}, {shift}. On time, yes?", "Day {day}, {shift}. Let's start fresh."]],
    rehireAgain: ["Yes, again. Old Samuel has a soft spot for you.", "I know, I know. But I still see good in you."],
  },
};
const vars = (job: WorkJob, s?: { start: number }) => ({ place: WORKPLACE[job.place].name, time: clockHour(s?.start ?? job.start), first: WORKPLACE[job.place].manager.first, day: String(job.first ?? job.anchor), shift: shiftTime(job.start, job.hours) });
const build = (p: Parts, extra: string | null, v: Record<string, string>, r: R) => fill([pick(p[0], r), pick(p[1], r), ...(extra ? [extra] : []), pick(p[2], r)].join(" "), v);
const usedBy = (mail: readonly Mail[], place: WorkPlace) => mail.filter((m) => m.place === place).map((m) => m.text);

export type LateKind = "ask" | "warn" | "fire" | "reject" | "rehire";
/** A manager's message of `kind`: never one they've sent before. */
export function managerLine(kind: LateKind, job: WorkJob, rec: WorkRec, mail: readonly Mail[], r: R = Math.random): string {
  const v = VOICES[job.place], vv = vars(job);
  const used = usedBy(mail, job.place);
  return fresh(() => {
    switch (kind) {
      case "ask": return build(v.ask, rec.strikes > 0 ? pick(v.again, r) : null, vv, r);
      case "warn": return build(v.warn, null, vv, r);
      case "fire": return build(v.fire, rec.fired > 0 ? pick(v.fireAgain, r) : null, vv, r);
      case "reject": return build(v.reject, rec.rejects > 0 ? pick(v.rejectMore, r) : null, vv, r);
      case "rehire": {
        const sched = `After that you're on ${PATTERN_NAME[job.pattern].toLowerCase()}, ${job.hours === 2 ? "two hours" : "four hours"} a shift, $${WORKPLACE[job.place].wage} an hour.`;
        return build(v.rehire, rec.fired > 1 ? pick(v.rehireAgain, r) : null, vv, r) + " " + sched;
      }
    }
  }, used);
}

// ─── The coworkers ───────────────────────────────────────────────────────────────────────────────────────────────
export type Coworker = { first: string; last: string; female: boolean; style: "bubbly" | "joker" | "polite" | "chill" | "warm" };
export const COWORKER: Record<WorkPlace, Coworker> = {
  cafe: { first: "Lily", last: "Park", female: true, style: "bubbly" },
  pizza: { first: "Tony", last: "Russo", female: false, style: "joker" },
  fine: { first: "Amara", last: "Diallo", female: true, style: "polite" },
  burger: { first: "Jake", last: "Miller", female: false, style: "chill" },
  grocery: { first: "Rosa", last: "Alvarez", female: true, style: "warm" },
};
export const coworkerName = (p: WorkPlace) => `${COWORKER[p].first} ${COWORKER[p].last}`;

/** The coworker's own way of writing, laid over a line. */
function styled(p: WorkPlace, t: string, r: R) {
  switch (COWORKER[p].style) {
    case "bubbly": { let s = r() < 0.5 ? t.replace(/\.$/, "!") : t; if (r() < 0.6) s += " " + pick(["😊", "💛", "✨", "🥺", "🙈", "☕"], r); return s; }
    case "joker": { let s = t; if (r() < 0.3) s = pick(["Haha ", "Lol ", "Ayy, "], r) + s[0]!.toLowerCase() + s.slice(1); if (r() < 0.35) s += " " + pick(["😂", "🍕", "😎", "🙌"], r); return s; }
    case "chill": { let s = t.toLowerCase().replace(/\.$/, "").trim(); if (!s.endsWith("?") && r() < 0.25) s += pick([" lol", " haha", " tbh", " ngl"], r); return s; }
    case "warm": { let s = t; if (r() < 0.45) s += " " + pick(["❤️", "🙏", "🌻", "🤗"], r); return s; }
    default: return t;
  }
}

// What you say: the tone, the hobbies it mentions, a reason for being late.
const MEAN = [
  "stupid", "idiot", "dumb", "moron", "loser", "ugly", "fat", "jerk", "creep", "weirdo", "freak", "pathetic", "useless", "trash", "garbage", "annoying",
  "shut up", "stfu", "hate you", "hate u", "go away", "leave me alone", "mind your own business", "none of your business", "nobody asked", "who asked", "get lost", "screw you", "piss off", "go to hell", "drop dead", "kys", "kill yourself", "die",
  "fuck", "fck", "fuk", "f u", "wtf", "shit", "bitch", "ass", "asshole", "dick", "bastard", "damn you", "crap", "suck", "sucks", "cunt", "whore", "slut", "retard",
  "sexy", "sex", "nude", "nudes", "naked", "boobs", "horny", "hot body", "send pics", "kiss me", "date me", "marry me",
];
const NICE = [
  "thank", "thanks", "thx", "ty", "appreciate", "sweet", "kind", "nice", "love", "glad", "happy", "haha", "lol", "awesome", "great", "amazing", "wonderful", "sorry", "apologize",
  "you too", "how are you", "how about you", "and you", "hbu", "wbu", "what about you", "care", "means a lot", "good to", "fun", "enjoy", "excited", "favorite", "favourite", "honestly", "really",
  "yes", "yeah definitely", "for sure", "of course", "hope", "miss", "friend", "cute", "cool that", "that's cool", "interesting", "same", "me too",
];
const DRY = ["ok", "okay", "k", "kk", "fine", "sure", "yeah", "yep", "yea", "no", "nope", "nah", "idk", "whatever", "nothing", "nm", "meh", "mhm", "cool", "alright", "maybe", "hm", "hmm", "eh", "ye", "y", "n"];
export const HOBBIES: Record<string, string[]> = {
  sports: ["football", "soccer", "basketball", "baseball", "tennis", "volleyball", "hockey", "sport", "sports", "running", "run", "swim", "swimming", "skate", "skating", "skateboard", "surf", "surfing", "golf", "boxing", "cycling", "bike", "biking", "ball"],
  music: ["music", "song", "songs", "sing", "singing", "guitar", "piano", "drums", "band", "concert", "concerts", "rap", "rock", "pop", "jazz", "hip hop", "edm", "playlist", "spotify", "album", "listen"],
  gaming: ["game", "games", "gaming", "gamer", "video game", "videogames", "playstation", "xbox", "nintendo", "switch", "pc", "minecraft", "fortnite", "roblox", "console", "steam"],
  movies: ["movie", "movies", "film", "films", "cinema", "netflix", "series", "show", "shows", "tv", "anime", "watch", "watching"],
  food: ["cook", "cooking", "bake", "baking", "food", "eat", "eating", "recipe", "recipes", "chef", "restaurant", "pizza", "sushi", "dessert", "cake"],
  outdoors: ["hike", "hiking", "camping", "camp", "nature", "outdoors", "fishing", "fish", "beach", "mountain", "mountains", "river", "walk", "walks", "park", "travel", "traveling", "trip"],
  art: ["draw", "drawing", "paint", "painting", "art", "sketch", "design", "photography", "photo", "photos", "camera", "craft", "crafts"],
  reading: ["read", "reading", "book", "books", "novel", "novels", "comics", "manga", "write", "writing", "poetry", "library"],
  dance: ["dance", "dancing", "party", "parties", "club", "clubbing", "salsa"],
  fitness: ["gym", "workout", "working out", "lift", "lifting", "yoga", "fitness", "exercise", "train", "training", "pilates"],
  cars: ["car", "cars", "drive", "driving", "motorcycle", "motorbike", "racing", "race", "engine"],
  fashion: ["fashion", "clothes", "shopping", "shop", "style", "outfit", "outfits", "makeup", "hair"],
};
const REASONS: Record<string, string[]> = {
  sick: ["sick", "ill", "fever", "cold", "flu", "headache", "stomach", "doctor", "hospital", "not feeling well", "feel bad", "threw up"],
  slept: ["overslept", "slept", "alarm", "sleep", "woke up", "nap", "tired"],
  traffic: ["traffic", "bus", "car broke", "flat tire", "flat tyre", "stuck", "road", "jam", "accident", "bike broke"],
  family: ["family", "mom", "mum", "dad", "kid", "kids", "son", "daughter", "sister", "brother", "grandma", "grandpa", "baby", "parents"],
  sad: ["sad", "stress", "stressed", "rough", "bad day", "depressed", "anxious", "anxiety", "lonely", "hard time", "struggling", "not okay", "not ok"],
  fine: ["i'm fine", "im fine", "i am fine", "all good", "everything's fine", "everything is fine", "i'm okay", "im okay", "i am okay", "it's okay", "no worries"],
};
const norm = (s: string) => " " + s.toLowerCase().replace(/[@4]/g, "a").replace(/[3]/g, "e").replace(/[1|]/g, "i").replace(/[0]/g, "o").replace(/[$5]/g, "s").replace(/[^a-z' ]+/g, " ").replace(/\s+/g, " ").trim() + " ";
const has = (n: string, w: string) => n.includes(" " + w + " ");
const words = (s: string) => s.trim().split(/\s+/).filter(Boolean);

/** What a message says: nice, dry or mean (mean or inappropriate), the hobbies in it, the reason for being late. */
export function readMessage(text: string): { tone: Tone; likes: string[]; reason: string | null; asks: boolean } {
  const n = norm(text), raw = text.toLowerCase();
  const asks = ["what about you", "how about you", "and you", "hbu", "wbu", "you too", "what do you", "do you", "are you", "what's yours", "whats yours", "your favorite", "your favourite"].some((w) => n.includes(" " + w)) || (text.includes("?") && /\b(you|u|your|ur)\b/.test(raw));
  const likes = Object.keys(HOBBIES).filter((k) => HOBBIES[k]!.some((w) => has(n, w)));
  const reason = Object.keys(REASONS).find((k) => REASONS[k]!.some((w) => has(n, w))) ?? null;
  if (MEAN.some((w) => has(n, w)) || /\b(f+u+c+k+|s+h+i+t+)\w*/.test(raw.replace(/[^a-z]/g, " "))) return { tone: "mean", likes, reason, asks };
  const w = words(text);
  let score = 0;
  for (const k of NICE) if (has(n, k)) score += 2;
  if (/[😊🙂😀😄😁😃🥰😍❤️💛💕💖🙏🤗😂🤣👍✨🎉]|:\)|:d|<3/iu.test(text)) score += 2;
  if (w.length >= 6) score += 1;
  if (w.length >= 12) score += 1;
  if (text.includes("?")) score += 1;
  if (likes.length) score += 2;
  if (reason && reason !== "fine") score += 1;
  const dryOnly = w.length <= 3 && w.every((x) => DRY.includes(x.toLowerCase().replace(/[^a-z]/g, "")));
  if (dryOnly || score < 2) return { tone: "dry", likes, reason, asks };
  return { tone: "nice", likes, reason, asks };
}

// What they say.
const CHECK_FIRST = [
  "Hey, it's {co} from {place}. You were late today, is everything okay?",
  "Hi! {co} here, from work. Noticed you didn't make it in on time today. All good?",
  "Hey, it's {co}, from the {place} counter. {mgr} was looking for you earlier. You alright?",
  "Hi, this is {co} from {place}. Got your number from the staff list, hope that's okay. Just wanted to check you're alright after today.",
];
const CHECK_FIRED = [
  "Hey, it's {co} from {place}. I heard {mgr} let you go today... are you okay?",
  "Hi, {co} here, from work. Word got around about today. How are you holding up?",
  "Hey, it's {co}. I'm really sorry about what happened with {mgr}. You doing okay?",
];
const CHECK_AGAIN = [
  "Hey, it's me again. Late again today, huh? Everything okay?",
  "Hi again! Rough day? You weren't in on time again.",
  "Hey you. Checking in again, you okay?",
  "Me again! Didn't see you at the start of your shift today. All good?",
];
const CHECK_AGAIN_FIRED = [
  "Hey... I heard {mgr} let you go. I'm so sorry. Are you okay?",
  "Oh no, I just heard about {mgr} and today. How are you feeling?",
  "I can't believe {mgr} let you go. Talk to me, are you alright?",
];
const CHECK_CLOSE = [
  "Hey, I got worried when you weren't in today. Talk to me, is everything alright?",
  "Not gonna lie, work wasn't the same without you today. Are you okay?",
  "I kept looking at the door today. Everything alright with you?",
];
const CHECK_CLOSE_FIRED = [
  "I just heard what {mgr} did. I'm honestly upset. How are you doing? I'm here.",
  "Hey, I heard you got let go. That really sucks, I'll miss you at work. Are you okay?",
];

const REASON_REPLY: Record<string, string[]> = {
  sick: ["Oh no, I hope you feel better soon. Rest up and drink lots of water.", "Being sick is the worst. Take care of yourself first, work can wait.", "Aw, feel better! I'll tell the others you weren't feeling well."],
  slept: ["Haha, the alarm struggle is real. Happens to the best of us.", "Oh I've so been there. I set three alarms now.", "Sleep wins sometimes. At least you're rested now, right?"],
  traffic: ["Ugh, getting around this city can be a nightmare.", "That's so annoying, nothing worse than being stuck when you're already late.", "Traffic here is the worst, I swear."],
  family: ["Family comes first. I hope everything's okay at home.", "I totally get it, family stuff can't wait. I hope they're alright.", "Aw, that's important. I hope everything is okay with them."],
  sad: ["That sounds really rough. I'm here if you want to talk about it.", "I'm sorry you're going through that. You don't have to be okay all the time.", "Thanks for telling me. Seriously, I'm here for you."],
  fine: ["Okay good, I was a little worried.", "Phew, glad to hear it!", "Good, good. Just wanted to make sure."],
};
const LIKE_REPLY: Record<string, string[]> = {
  sports: ["Oh nice, I didn't know you were sporty!", "That's awesome, I love a good game.", "Sports? Respect, I get tired just walking to work."],
  music: ["Music is everything to me too!", "Ooh, I love that. We should swap playlists.", "That's so cool, music makes every shift better."],
  gaming: ["A gamer! Okay, I like you even more now.", "Oh nice, I play a bit too, mostly to unwind.", "Ha, I could talk about games for hours."],
  movies: ["Ooh, I need recommendations then.", "Same, I'm always looking for something good to watch.", "Movie nights are the best."],
  food: ["Okay chef! I'm jealous, I can barely make toast.", "Food is the way to my heart honestly.", "That's amazing, you'll have to tell me your best recipe."],
  outdoors: ["I love that, being outside clears my head.", "Ooh, nature person! That's so nice.", "That sounds so peaceful."],
  art: ["Wait, that's so cool. You'll have to show me something you made.", "I love creative people.", "That's amazing, I can't even draw a stick figure."],
  reading: ["A reader! I love that.", "Ooh, I'm always looking for a good book.", "That's so nice, I wish I read more."],
  dance: ["Haha I love that energy!", "Okay, I need to see your moves sometime.", "Dancing is the best way to forget a long shift."],
  fitness: ["Wow, dedicated! I respect that.", "Nice, I keep saying I'll start going to the gym.", "That's great, it must feel so good."],
  cars: ["Oh nice, a car person!", "Ha, I love a good engine sound.", "That's cool, I barely know where the oil goes."],
  fashion: ["I knew it, you always look put together!", "Ooh, style tips please.", "That's fun, Threads has some cute stuff lately."],
};
const WARM = ["That's really nice to hear.", "Haha I like that.", "Aw, that's great.", "Love that.", "Honestly, same!", "You're easy to talk to, you know that?", "That made me smile.", "Ooh, nice.", "I'm glad you told me.", "Okay, that's cool."];
const CLOSER = ["Honestly, you're one of my favorite people at work.", "I'm really glad we started talking.", "Talking to you is the best part of my day lately.", "We should've talked sooner, you're great."];
const QUESTIONS = [
  "So what do you like to do when you're not at work?",
  "Do you play any sports, or are you more of a watch-from-the-couch person?",
  "What kind of music are you into?",
  "Do you play video games at all?",
  "Seen any good movies or shows lately?",
  "Are you a cook, or more of a takeout person?",
  "Beach, mountains or city? Where would you rather spend a day off?",
  "What does your perfect day off look like?",
  "Is there a hobby you've always wanted to try?",
  "Are you more into going out, like concerts and parties, or chill nights in?",
  "What's something you could talk about for hours?",
  "Do you like being creative? Drawing, writing, that kind of thing?",
];
const FOLLOW: Record<string, string[]> = {
  sports: ["How long have you been playing?", "Do you play on a team?"],
  music: ["Do you play anything yourself?", "Who are you listening to these days?"],
  gaming: ["What are you playing right now?", "Are you more into story games or competitive ones?"],
  movies: ["What's your all-time favorite?", "Are you a popcorn-at-the-cinema person?"],
  food: ["What's your best dish?", "Sweet or savory?"],
  outdoors: ["Been to the river past the bridge? It's beautiful.", "What's the best place you've been to?"],
  art: ["What do you like to make the most?", "How did you get into it?"],
  reading: ["What are you reading right now?", "What's the best book you've read?"],
  dance: ["Where do you go dancing?", "What kind of dancing?"],
  fitness: ["How often do you go?", "What's your favorite workout?"],
  cars: ["What's your dream car?", "Ever been to a car meet?"],
  fashion: ["Where do you shop?", "What's your style like?"],
};
/** Placeholder invitations by what you like most (the real events come later). */
const INVITE: Record<string, string[]> = {
  sports: ["There's a pickup game at the park this weekend, a few of us from work are going. Want to come?", "A couple of us play ball in the park sometimes. You should totally join us next time!"],
  music: ["A friend's band is playing a small show soon. You should come with me!", "There's a little live music night coming up. Want to come along?"],
  gaming: ["We're doing a game night at my place soon. You in?", "Some of us are having a gaming night soon, you have to come!"],
  movies: ["There's a movie night coming up, want to come along?", "Wanna catch a movie together sometime soon?"],
  food: ["I'm having a little dinner with some friends soon, you should come!", "There's a food festival coming up, want to go together?"],
  outdoors: ["A few of us are going on a hike by the river soon. Want to join?", "We're planning a picnic in the park soon, come with us!"],
  art: ["There's a little art fair coming up, I think you'd love it. Come with me?", "Want to go to a painting night together sometime?"],
  reading: ["There's a book swap coming up soon, want to come?", "I'm going to a little poetry night soon, come with me?"],
  dance: ["There's a dance night coming up... you have to come!", "We're going dancing soon, you're coming, no excuses!"],
  fitness: ["Want to work out together sometime? I need a gym buddy.", "There's a fun run coming up, want to do it together?"],
  cars: ["There's a car meet coming up, want to check it out together?", "A friend is taking his car to a meet soon, want to come?"],
  fashion: ["Want to go shopping at Threads together sometime? I need your opinion.", "There's a little fashion pop-up coming up, come with me?"],
  "": ["We should hang out outside of work sometime. There's something coming up I think you'd like, want to come?", "Hey, a few of us are getting together soon. I'd really like you to come."],
};
/** Each coworker's own life, for when you ask about them. */
const SELF: Record<WorkPlace, string[]> = {
  cafe: ["Me? I bake way too much and take pictures of everything I bake.", "I'm all about baking and photography, my camera roll is 90% cakes.", "Honestly I just love baking, and long walks with my camera."],
  pizza: ["Me? Football every Sunday, and I cook for my whole family.", "I play five-a-side with my cousins, and I make the best lasagna in town, no joke.", "Football and food, that's my whole personality."],
  fine: ["I read a lot, mostly novels, and I paint on quiet evenings.", "I'm a bit of a bookworm, and I've been learning watercolor.", "For me it's books and painting. Quiet things."],
  burger: ["me? video games and skating mostly", "i skate a lot, and play games way too late at night", "gaming and skateboarding, that's pretty much it"],
  grocery: ["Me? I keep a little garden, and on Fridays I go salsa dancing.", "I love my garden, and dancing, salsa especially.", "Gardening and dancing keep me young."],
};
const DRY_REPLY = ["ok.", "cool.", "alright.", "sure.", "got it.", "okay then.", "mm.", "right.", "k.", "if you say so.", "fair enough.", "noted."];
const CONFUSED = ["Wow... okay. What did I do?", "Um. Where's that coming from?", "...I was just checking on you.", "Okay, that was kind of rude. Did I say something wrong?", "Whoa. Sorry I asked, I guess?", "Uh... okay?"];

// ─── Your four answers ────────────────────────────────────────────────────────────────────────────────────────────
/** What you could say you like, by hobby. */
const SAY_LIKE: Record<string, string[]> = {
  sports: ["I play basketball at the park whenever I can!", "I'm a big football fan, I play with friends on weekends.", "I love tennis, I try to play every week."],
  music: ["I'm really into rock, and I'm learning guitar!", "Music is my thing, I always have a playlist going.", "I love concerts, live music is the best."],
  gaming: ["I play video games a lot, mostly on PC.", "I love video games, especially story ones.", "Honestly, gaming is how I unwind after work."],
  movies: ["I love movies, I watch something almost every night.", "I'm into anime and good series lately.", "Movie nights are my favorite thing."],
  food: ["I love cooking, I try a new recipe every week!", "I bake a lot, cakes mostly.", "Food is life honestly, I love trying new restaurants."],
  outdoors: ["I love hiking, the mountains past the river are amazing.", "Camping and nature, that's my happy place.", "I go for long walks in the park, it clears my head."],
  art: ["I like drawing, I always carry a sketchbook.", "Photography! I take my camera everywhere.", "I paint a little, mostly landscapes."],
  reading: ["I read a lot, mostly fantasy novels.", "Books! I could read all day.", "I love comics and manga."],
  dance: ["I love dancing, salsa especially!", "Going out dancing with friends is the best.", "I love a good party with good music."],
  fitness: ["I go to the gym almost every day.", "Yoga keeps me sane honestly.", "I love working out, it's my reset button."],
  cars: ["I'm a car person, I love driving the country roads.", "Cars! I could talk about engines all day.", "I'm saving up for a motorcycle!"],
  fashion: ["I love fashion, Threads is my favorite store.", "Shopping for outfits is my hobby, haha.", "I'm really into putting outfits together."],
};
/** Answers to their follow-up question about a hobby, by which question (FOLLOW[h][i]). */
const SAY_MORE: Record<string, [string[], string[]]> = {
  sports: [["Since I was a kid! It's my favorite thing.", "A few years now, I got hooked fast."], ["Just with friends, nothing serious, but it's so much fun.", "Yeah, a small local team! We're terrible but we love it."]],
  music: [["A bit of guitar, badly, haha.", "I'm learning piano, slowly!"], ["Lots of indie rock lately, I'll send you some songs!", "A bit of everything, my playlist is chaos, haha."]],
  gaming: [["A big open-world adventure, I'm so hooked.", "An old racing game I can't stop playing, haha."], ["Story games, I love a good adventure.", "Competitive! I get way too into it, haha."]],
  movies: [["Oh, that's hard. Anything with a good twist!", "An old space movie I've seen like ten times."], ["Always! Popcorn is half the fun.", "Couch and blanket, all the way."]],
  food: [["My pasta is pretty famous among my friends, haha.", "Homemade pizza, I'll make you some!"], ["Sweet, always! I'm a dessert person.", "Savory, give me fries over cake any day."]],
  outdoors: [["Not yet, but now I really want to go!", "Yes! I love sitting by the water there."], ["The mountains up north, the view was unreal.", "A little beach I went to as a kid, I still think about it."]],
  art: [["Little sketches of people and places.", "Portraits mostly, they're hard but fun."], ["I started as a kid and never stopped.", "A friend got me into it, now I can't stop."]],
  reading: [["A fantasy series, I'm on the third book!", "A mystery novel, I can't put it down."], ["That's tough, but anything with dragons, haha.", "An old adventure book my grandpa gave me."]],
  dance: [["Wherever the music is good! Some clubs downtown.", "Mostly at friends' parties, haha."], ["Salsa mostly, but I'll dance to anything.", "Anything with a good beat!"]],
  fitness: [["Most days, it really helps my mood.", "Three or four times a week, when I can."], ["Running! It clears my head.", "Lifting, it feels so good after."]],
  cars: [["Something classic and fast, one day!", "A big off-road pickup, honestly."], ["Not yet, but I'd love to go to one.", "A couple! I love seeing everyone's builds."]],
  fashion: [["Threads mostly, they have nice stuff.", "A bit everywhere, I love finding hidden gems."], ["Comfy but put together, if that makes sense!", "Simple and clean, with one fun piece."]],
};
const QUESTION_LIKES: string[][] = [[], ["sports", "fitness"], ["music", "dance"], ["gaming"], ["movies"], ["food"], ["outdoors"], [], [], ["dance", "music", "movies", "gaming"], [], ["art", "reading"]];
const WHY_LATE: [string, string][] = [
  ["sick", "Thanks for asking 🙏 I woke up sick, I'm feeling a bit better now."],
  ["slept", "Aw, thanks for checking! I overslept, my alarm didn't go off 😅"],
  ["traffic", "Thank you! The traffic was crazy, I got stuck for ages."],
  ["family", "That's really kind of you. Some family stuff came up, it's okay now."],
  ["sad", "Thanks for checking on me. Honestly, I've been having a rough time lately."],
  ["fine", "That's sweet of you to ask! I'm okay, just a messy day."],
];
const FIRED_NICE: [string, string][] = [
  ["sad", "Thanks for checking on me, it means a lot. I'm a bit down, honestly."],
  ["fine", "That's really kind of you. I'll be okay, I'll find something else."],
  ["slept", "Thank you. I overslept again, I know it's my fault. I'll miss working with you."],
  ["family", "Thanks for asking. Family stuff kept me, it's been a hard week."],
];
const SAY_YES = ["I'd love to! Count me in 😊", "Yes! That sounds amazing.", "Aw, I'm so in. Thanks for inviting me!", "Really? I'd love that, thank you!"];
const SAY_SORRY = ["Sorry, that came out wrong. I'm having a bad day.", "I'm really sorry, I didn't mean that. Thanks for checking on me.", "That was rude of me, sorry. You've been nothing but nice."];
const SAY_NICE = ["Haha, I'm really glad we're talking!", "Thanks for being so nice to me 😊", "You're honestly so easy to talk to.", "This made my day, thank you!"];
const SAY_ASK = ["How have things been at work?", "What about you, what do you do for fun?", "How's your day going?", "Anything fun planned for your day off?"];
const SAY_DRY: Record<string, string[]> = {
  check: ["i'm fine.", "it's nothing.", "yeah.", "whatever."],
  invite: ["maybe.", "i'll see.", "idk."],
  any: ["ok", "yeah", "idk", "cool", "sure", "mhm", "i guess", "k", "fine"],
};
const SAY_MEAN = [
  "Mind your own business.", "Why do you even care?", "Nobody asked you.", "Ugh, leave me alone.", "You're so annoying.",
  "Stop texting me, weirdo.", "Shut up.", "Lol, who even are you?", "Send me a pic of yourself 😏", "You're kinda hot, come over tonight 😏",
];
const SAY_NO = ["Why would I go anywhere with you?", "Ew, no. I don't hang out with coworkers.", "Lol no, you're not that fun."];

/** Past the questions about something you've already said you like (no "do you play sports?" after football). */
function skipKnown(c: CoChat) {
  while (c.asked < QUESTIONS.length && (QUESTION_LIKES[c.asked] ?? []).some((h) => c.likes[h])) c.asked += 1;
  return c.asked;
}
const asking = (t: string, r: R) => (r() < 0.4 ? { text: t + " " + pick(["What about you?", "And you?", "How about you?"], r), asks: true } : { text: t, asks: false });
/** The four answers to their latest message: two nice ones that fit it, a dry one and a mean one, shuffled. */
export function makeOptions(c: CoChat, r: R = Math.random): CoOption[] {
  const t = c.topic ?? { k: "chat" as const };
  // (Nothing you've already said is offered again.)
  const mine = new Set(c.msgs.filter((m) => m.me).map((m) => m.text));
  const pk = (pool: readonly string[]) => { const left = pool.filter((x) => ![...mine].some((m) => m.startsWith(x))); return pick(left.length ? left : pool, r); };
  const nice: CoOption[] = [], o = (text: string, likes: string[] = [], reason: string | null = null, asks = false): CoOption => ({ text, tone: "nice", likes, reason, asks });
  const hobbies = (pool: string[]) => {
    const hs = [...(pool.length ? pool : Object.keys(SAY_LIKE))].sort(() => r() - 0.5);
    // (One hobby asked about: two different answers about it.)
    const fresh2 = (h: string) => { const all = SAY_LIKE[h]!, left = all.filter((x) => ![...mine].some((m) => m.startsWith(x))); return [...(left.length >= 2 ? left : all)].sort(() => r() - 0.5); };
    const lines = hs.length > 1 ? hs.slice(0, 2).map((h) => [h, pk(SAY_LIKE[h]!)] as const) : fresh2(hs[0]!).slice(0, 2).map((l) => [hs[0]!, l] as const);
    lines.forEach(([h, l], i) => { const a = i === 0 ? asking(l, r) : { text: l, asks: false }; nice.push(o(a.text, [h], null, a.asks)); });
  };
  if (t.k === "check") {
    const two = [...(t.fired ? FIRED_NICE : WHY_LATE)].sort(() => r() - 0.5).slice(0, 2);
    for (const [why, text] of two) nice.push(o(text, [], why));
  } else if (t.k === "q") hobbies(QUESTION_LIKES[t.q] ?? []);
  else if (t.k === "follow") {
    const [x, y] = [...(SAY_MORE[t.h]?.[t.i ?? 0] ?? SAY_NICE)].sort(() => r() - 0.5);
    const a = asking(x!, r); nice.push(o(a.text, [t.h], null, a.asks), o(y!, [t.h]));
  }
  else if (t.k === "invite") { const [a, b] = [...SAY_YES].sort(() => r() - 0.5); nice.push(o(a!), o(b!)); }
  else if (t.k === "confused") { const [a, b] = [...SAY_SORRY].sort(() => r() - 0.5); nice.push(o(a!, [], "sad"), o(b!, [], "sad")); }
  else { nice.push(o(pk(SAY_NICE)), o(pk(SAY_ASK), [], null, true)); }
  const dry: CoOption = { text: pk(SAY_DRY[t.k === "check" || t.k === "invite" ? t.k : "any"]!), tone: "dry", likes: [], reason: null, asks: false };
  const mean: CoOption = { text: pk(t.k === "invite" ? SAY_NO : SAY_MEAN), tone: "mean", likes: [], reason: null, asks: false };
  const all = [...nice, dry, mean];
  for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [all[i], all[j]] = [all[j]!, all[i]!]; }
  return all;
}

const coVars = (p: WorkPlace) => ({ co: COWORKER[p].first, place: WORKPLACE[p].name, mgr: WORKPLACE[p].manager.first });
const theirs = (c: CoChat) => c.msgs.filter((m) => !m.me).map((m) => m.text);

/** The coworker's check-in after you were 30 minutes late (fired or not). */
export function checkInLine(p: WorkPlace, c: CoChat, fired: boolean, r: R = Math.random): string {
  const pool = c.checks === 0 ? (fired ? CHECK_FIRED : CHECK_FIRST) : c.trust >= 50 ? (fired ? CHECK_CLOSE_FIRED : CHECK_CLOSE) : fired ? CHECK_AGAIN_FIRED : CHECK_AGAIN;
  return fresh(() => styled(p, fill(pick(pool, r), coVars(p)), r), theirs(c));
}

/** You send `text`: it's read at once (trust moves); the reply comes a few seconds later (`replyAt`, real ms). */
export function sendToCoworker(c: CoChat, text: string, at: number, nowMs: number, r: R = Math.random) {
  const t = text.trim().slice(0, 1000);
  if (!t) return;
  apply(c, t, readMessage(t), at, nowMs, r);
}
/** You pick answer `i` of the four offered. */
export function chooseOption(c: CoChat, i: number, at: number, nowMs: number, r: R = Math.random) {
  const o = c.options?.[i];
  if (!o) return;
  apply(c, o.text, o, at, nowMs, r);
}
function apply(c: CoChat, t: string, m: { tone: Tone; likes: string[]; reason: string | null; asks: boolean }, at: number, nowMs: number, r: R) {
  c.options = undefined;
  c.msgs.push({ me: true, text: t, at });
  for (const k of m.likes) c.likes[k] = (c.likes[k] ?? 0) + 1;
  if (c.mean >= 2) return; // (They stopped answering for good.)
  if (m.tone === "mean") { c.mean += 1; c.trust = Math.max(0, c.trust - 20); }
  else if (m.tone === "nice") { c.trust = Math.min(100, c.trust + 10); c.nice += 1; }
  if (c.mean >= 2) { c.waiting = []; return; }
  c.waiting.push(m.tone);
  c.last = { likes: m.likes, reason: m.reason, asks: m.asks };
  c.replyAt = nowMs + 1800 + r() * 2600 + Math.min(4000, t.length * 25);
  if (c.msgs.length > 200) c.msgs.splice(0, c.msgs.length - 200);
}

/** The coworker's reply to what's waiting (one reply for several quick messages). */
export function coworkerReply(p: WorkPlace, c: CoChat, last: CoChat["last"], r: R = Math.random): string | null {
  const tones = c.waiting;
  c.waiting = [];
  if (!tones.length || c.mean >= 2) return null;
  const used = theirs(c);
  if (tones.includes("mean")) { c.topic = { k: "confused" }; return fresh(() => styled(p, pick(CONFUSED, r), r), used); }
  if (!tones.includes("nice")) { c.topic = { k: "dry" }; return fresh(() => styled(p, pick(DRY_REPLY, r), r), used); }
  const asked = c.asked, followed = c.followed.length, invited = c.invited, prev = c.topic;
  // (A line they've already said isn't said again.)
  const said = used.join(" ").toLowerCase();
  const pickNew = (pool: readonly string[]) => { const left = pool.filter((x) => !said.includes(x.toLowerCase().replace(/[.!]$/, ""))); return pick(left.length ? left : pool, r); };
  return fresh(() => {
    c.asked = asked; c.followed.length = followed; c.invited = invited; c.topic = { k: "chat" };
    const parts: string[] = [];
    const like = last?.likes.find((k) => LIKE_REPLY[k]);
    if (last?.reason && REASON_REPLY[last.reason] && c.nice <= 2) parts.push(pickNew(REASON_REPLY[last.reason]!));
    else if (like && prev?.k !== "follow") parts.push(pickNew(LIKE_REPLY[like]!));
    else parts.push(pickNew(WARM));
    // (Asked about themselves: a bit about their own life.)
    if (last?.asks) { const own = SELF[p].filter((x) => !said.includes(x.toLowerCase().replace(/[.!]$/, ""))); if (own.length) parts.push(pick(own, r)); }
    if (c.trust >= 100 && !c.invited) {
      // Trust at 100%: an invitation to what they think you'd like most.
      const top = Object.entries(c.likes).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
      c.invited = top || "hangout";
      parts.push(pick(CLOSER, r), pick(INVITE[INVITE[top] ? top : ""]!, r)); c.topic = { k: "invite" };
    } else if (like && !c.followed.includes(like) && r() < 0.6) {
      const i = r() < 0.5 ? 0 : 1;
      c.followed.push(like); parts.push(FOLLOW[like]![i]!); c.topic = { k: "follow", h: like, i };
    } else if (!c.invited && skipKnown(c) < QUESTIONS.length) {
      c.topic = { k: "q", q: c.asked }; parts.push(QUESTIONS[c.asked]!); c.asked += 1;
    } else if (c.trust >= 70 && r() < 0.4) parts.push(pickNew(CLOSER));
    return styled(p, parts.map((x) => (/[.!?…]$/u.test(x) ? x : x + ".")).join(" "), r);
  }, used);
}

// ─── The clock ────────────────────────────────────────────────────────────────────────────────────────────────────
export type LateEvent = { kind: LateKind | "check" | "reply"; place: WorkPlace; text: string };
/** The state stepLife keeps in the life (work.ts types live there too). */
export type WorkLife = { work: WorkJob[]; mail: Mail[]; workRec: Partial<Record<WorkPlace, WorkRec>>; cowork: Partial<Record<WorkPlace, CoChat>>; coCheck: CoCheck[] };
export const recOf = (life: WorkLife, p: WorkPlace): WorkRec => (life.workRec[p] ??= { strikes: 0, fired: 0, bannedUntil: 0, rejects: 0 });
export const chatOf = (life: WorkLife, p: WorkPlace): CoChat => (life.cowork[p] ??= newChat());
export const bannedAt = (life: WorkLife, p: WorkPlace, day: number) => (life.workRec[p]?.bannedUntil ?? 0) > day;

const mailId = (kind: string, p: WorkPlace, at: number) => `${kind}-${p}-${Math.round(at)}`;
/**
 * Every frame (cheap): lateness for each job's shift that has started and you haven't clocked in for, the coworkers'
 * check-ins coming due, and their replies (real time). Returns what happened (for notices).
 */
export function stepWorkTalk(life: WorkLife, now: number, nowMs: number, r: R = Math.random): LateEvent[] {
  const out: LateEvent[] = [], day = dayOf(now);
  for (const job of [...life.work]) {
    if (!job.hired || !job.read) continue;
    for (const s of nextShifts(job, now - 6 * HOUR_S, 3)) {
      if (s.from > now) break;
      if (job.inFor === s.from) continue;
      const late = now - s.from, stage = job.lateFor === s.from ? job.lateStage ?? 0 : 0;
      const rec = recOf(life, job.place);
      if (late >= WARN_LATE && stage < 2) {
        job.lateFor = s.from; job.lateStage = 2;
        const fire = rec.strikes > 0;
        const text = managerLine(fire ? "fire" : "warn", job, rec, life.mail, r);
        life.mail.push({ id: mailId(fire ? "fire" : "warn", job.place, now), place: job.place, at: now, text, read: false, kind: fire ? "fire" : "warn" });
        out.push({ kind: fire ? "fire" : "warn", place: job.place, text });
        if (fire) {
          rec.strikes = 0; rec.fired += 1; rec.bannedUntil = day + BAN_DAYS; rec.rejects = 0;
          life.work.splice(life.work.indexOf(job), 1);
        } else rec.strikes = 1;
        if ((life.cowork[job.place]?.mean ?? 0) < 2 && !life.coCheck.some((c) => c.place === job.place)) life.coCheck.push({ place: job.place, at: s.to + CHECK_AFTER, fired: fire });
        break;
      }
      if (late >= ASK_LATE && late < WARN_LATE && stage < 1) {
        job.lateFor = s.from; job.lateStage = 1;
        const text = managerLine("ask", job, rec, life.mail, r);
        life.mail.push({ id: mailId("ask", job.place, now), place: job.place, at: now, text, read: false, kind: "ask" });
        out.push({ kind: "ask", place: job.place, text });
      }
    }
  }
  // Check-ins due.
  for (const c of [...life.coCheck]) {
    if (now < c.at) continue;
    life.coCheck.splice(life.coCheck.indexOf(c), 1);
    const chat = chatOf(life, c.place);
    if (chat.mean >= 2) continue;
    const text = checkInLine(c.place, chat, c.fired, r);
    chat.msgs.push({ me: false, text, at: now }); chat.checks += 1; chat.unread += 1;
    chat.topic = { k: "check", fired: c.fired }; chat.options = makeOptions(chat, r);
    out.push({ kind: "check", place: c.place, text });
  }
  // Replies due.
  for (const p of Object.keys(life.cowork) as WorkPlace[]) {
    const chat = life.cowork[p]!;
    if (!chat.waiting.length || nowMs < chat.replyAt) continue;
    const last = chat.last;
    chat.last = null;
    const text = coworkerReply(p, chat, last, r);
    if (text) { chat.msgs.push({ me: false, text, at: now }); chat.unread += 1; chat.options = makeOptions(chat, r); out.push({ kind: "reply", place: p, text }); }
  }
  // (Chats from before the answers were offered: their last message gets its four.)
  for (const chat of Object.values(life.cowork)) {
    if (!chat || chat.options || chat.mean >= 2 || chat.waiting.length || !chat.msgs.length || chat.msgs[chat.msgs.length - 1]!.me) continue;
    chat.options = makeOptions(chat, r);
  }
  return out;
}

/** The answer to an application sent while banned (a no, never the same twice). */
export function rejectMail(life: WorkLife, job: WorkJob, now: number, r: R = Math.random): Mail {
  const rec = recOf(life, job.place);
  const text = managerLine("reject", job, rec, life.mail, r);
  rec.rejects += 1;
  return { id: mailId("reject", job.place, now), place: job.place, at: now, text, read: false, kind: "reject" };
}
/** Hired again after being fired: a second-chance message instead of the first one. */
export function rehireText(life: WorkLife, job: WorkJob, r: R = Math.random) {
  return managerLine("rehire", job, recOf(life, job.place), life.mail, r) + `\n— ${managerName(job.place)}, ${WORKPLACE[job.place].name}`;
}

export function readWorkRec(v: unknown): Partial<Record<WorkPlace, WorkRec>> {
  const out: Partial<Record<WorkPlace, WorkRec>> = {};
  if (!v || typeof v !== "object") return out;
  const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : 0);
  for (const [k, x] of Object.entries(v as Record<string, WorkRec>)) if (k in WORKPLACE && x) out[k as WorkPlace] = { strikes: Math.min(1, n(x.strikes)), fired: n(x.fired), bannedUntil: n(x.bannedUntil), rejects: n(x.rejects) };
  return out;
}
export function readCowork(v: unknown): Partial<Record<WorkPlace, CoChat>> {
  const out: Partial<Record<WorkPlace, CoChat>> = {};
  if (!v || typeof v !== "object") return out;
  const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : 0);
  for (const [k, x] of Object.entries(v as Record<string, CoChat>)) {
    if (!(k in WORKPLACE) || !x || !Array.isArray(x.msgs)) continue;
    out[k as WorkPlace] = {
      msgs: x.msgs.filter((m) => m && typeof m.text === "string" && typeof m.at === "number").slice(-200).map((m) => ({ me: !!m.me, text: m.text.slice(0, 1000), at: m.at })),
      trust: Math.max(0, Math.min(100, n(x.trust))), mean: Math.min(2, n(x.mean)), nice: n(x.nice), checks: n(x.checks), asked: n(x.asked),
      likes: x.likes && typeof x.likes === "object" ? Object.fromEntries(Object.entries(x.likes).filter(([h, c]) => h in HOBBIES && typeof c === "number")) : {},
      followed: Array.isArray(x.followed) ? x.followed.filter((h) => typeof h === "string" && h in HOBBIES) : [],
      invited: typeof x.invited === "string" ? x.invited : null,
      waiting: Array.isArray(x.waiting) ? x.waiting.filter((t): t is Tone => t === "nice" || t === "dry" || t === "mean") : [], replyAt: n(x.replyAt), unread: n(x.unread),
      topic: x.topic && typeof x.topic === "object" && typeof (x.topic as { k?: unknown }).k === "string" ? x.topic : undefined,
      options: Array.isArray(x.options) ? x.options.filter((o) => o && typeof o.text === "string" && (o.tone === "nice" || o.tone === "dry" || o.tone === "mean")).slice(0, 4).map((o) => ({ text: o.text.slice(0, 300), tone: o.tone, likes: Array.isArray(o.likes) ? o.likes.filter((h) => typeof h === "string") : [], reason: typeof o.reason === "string" ? o.reason : null, asks: !!o.asks })) : undefined,
      last: x.last && Array.isArray(x.last.likes) ? { likes: x.last.likes.filter((h) => typeof h === "string"), reason: typeof x.last.reason === "string" ? x.last.reason : null, asks: !!x.last.asks } : null,
    };
  }
  return out;
}
export function readCoCheck(v: unknown): CoCheck[] {
  if (!Array.isArray(v)) return [];
  return (v as CoCheck[]).filter((c) => c && c.place in WORKPLACE && typeof c.at === "number").slice(-10).map((c) => ({ place: c.place, at: c.at, fired: !!c.fired }));
}
