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
/** A message: yours or theirs; `code` a Go Karts Club invite code in it (tap to copy), `loc` a place to open on the map. */
export type CoMsg = { me: boolean; text: string; at: number; code?: string; loc?: "kart" };
export type Tone = "nice" | "dry" | "mean";
/** A coworker's chat: the messages, trust 0–100, mean messages so far (2 = they never answer again), nice replies,
 *  check-ins, the hobby questions asked, what you've said you like, whether they've invited you (and to what), your
 *  messages waiting for an answer (their tones) and when it comes (real ms). */
export type CoChat = {
  msgs: CoMsg[]; trust: number; mean: number; nice: number; checks: number; asked: number;
  likes: Record<string, number>; followed: string[]; invited: string | null;
  waiting: Tone[]; replyAt: number; unread: number;
  /** What your last waiting message said (the reply answers it; `re` which question and whether yes or no). */
  last: { likes: string[]; reason: string | null; asks?: boolean; re?: string } | null;
  /** When the second mean answer was sent (real ms): they start typing twice, then never again. */
  ghost?: number;
  /** Messages sent right after the reply (the invite's code and location). */
  extra?: { text: string; code?: string; loc?: "kart" }[] | undefined;
  /** What their latest message was about (the answers offered follow it). */
  topic?: Topic | undefined;
  /** The four answers offered to their latest message (2 nice, 1 dry, 1 mean, shuffled); gone once one is sent. */
  options?: CoOption[] | undefined;
};
export type Topic = { k: "check"; fired?: boolean } | { k: "ask"; id: string } | { k: "invite"; to: "cars" | "food" };
/** An answer offered: its tone, the hobby it says you like, a reason for being late, whether it asks them back,
 *  whether it's the yes or the no, and `re` (question id:yes|no) so their reply reacts to exactly it. */
export type CoOption = { text: string; tone: Tone; likes: string[]; reason: string | null; asks: boolean; ans?: "yes" | "no"; re?: string };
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
  "Hey, it's {co}, from the {place} counter. {mgr} was looking for you earlier. Are you alright?",
  "Hi, this is {co} from {place}. Got your number from the staff list, hope that's okay. Are you alright after today?",
];
const CHECK_FIRED = [
  "Hey, it's {co} from {place}. I heard {mgr} let you go today... are you okay?",
  "Hi, {co} here, from work. Word got around about today. Are you holding up okay?",
  "Hey, it's {co}. I'm really sorry about what happened with {mgr}. Are you doing okay?",
];
const CHECK_AGAIN = [
  "Hey, it's me again. Late again today, huh? Is everything okay?",
  "Hi again! You weren't in on time again. Is everything alright?",
  "Hey you. Checking in again, are you okay?",
  "Me again! Didn't see you at the start of your shift today. All good?",
];
const CHECK_AGAIN_FIRED = [
  "Hey... I heard {mgr} let you go. I'm so sorry. Are you okay?",
  "Oh no, I just heard about {mgr} and today. Are you alright?",
  "I can't believe {mgr} let you go. Talk to me, are you okay?",
];
const CHECK_CLOSE = [
  "Hey, I got worried when you weren't in today. Is everything alright?",
  "Not gonna lie, work wasn't the same without you today. Are you okay?",
  "I kept looking at the door today. Is everything alright with you?",
];
const CHECK_CLOSE_FIRED = [
  "I just heard what {mgr} did. I'm honestly upset. Are you doing okay? I'm here.",
  "Hey, I heard you got let go. That really sucks, I'll miss you at work. Are you okay?",
];

/** What they say back to a reason you gave for being late. */
const REASON_REPLY: Record<string, string[]> = {
  sick: ["Oh no, I hope you feel better soon. Rest up and drink lots of water.", "Being sick is the worst. Take care of yourself first, work can wait.", "Aw, feel better! I'll tell the others you weren't feeling well."],
  slept: ["Haha, the alarm struggle is real. Happens to the best of us.", "Oh I've so been there. I set three alarms now.", "Sleep wins sometimes. At least you're rested now, right?"],
  traffic: ["Ugh, getting around this city can be a nightmare.", "That's so annoying, nothing worse than being stuck when you're already late.", "Traffic here is the worst, I swear."],
  family: ["Family comes first. I hope everything's okay at home.", "I totally get it, family stuff can't wait. I hope they're alright.", "Aw, that's important. I hope everything is okay with them."],
  sad: ["That sounds really rough. I'm here if you want to talk about it.", "I'm sorry you're going through that. You don't have to be okay all the time.", "Thanks for telling me. Seriously, I'm here for you."],
  fine: ["Okay good, I was a little worried.", "Phew, glad to hear it!", "Good, good. Just wanted to make sure."],
  hurt: ["It's okay, thanks for saying sorry. We all have those days.", "Apology accepted. Let's start over, okay?", "Thank you for saying that. No hard feelings."],
};
const WARM = ["That's really nice to hear.", "Haha I like that.", "Aw, that's great.", "Love that.", "Honestly, same!", "You're easy to talk to, you know that?", "That made me smile.", "Ooh, nice.", "I'm glad you told me.", "Okay, that's cool."];
const CLOSER = ["Honestly, you're one of my favorite people at work.", "I'm really glad we started talking.", "Talking to you is the best part of my day lately.", "We should've talked sooner, you're great."];
/** Each coworker's own life, for when you ask about them. */
const SELF: Record<WorkPlace, string[]> = {
  cafe: ["Me? I bake way too much and take pictures of everything I bake.", "I'm all about baking and photography, my camera roll is 90% cakes.", "Honestly I just love baking, and long walks with my camera."],
  pizza: ["Me? Go-karts every Sunday, and I cook for my whole family.", "I race karts with my cousins, and I make the best lasagna in town, no joke.", "Racing and food, that's my whole personality."],
  fine: ["I cook a lot, I'm trying to learn every sauce there is.", "I'm a bit of a home chef, and secretly I love the go-kart track.", "For me it's cooking. Slow, quiet, lots of tasting."],
  burger: ["me? karting and video games mostly", "i race at the kart club a lot, and play games way too late at night", "go-karts and gaming, that's pretty much it"],
  grocery: ["Me? I keep a little garden and cook everything I grow.", "I love cooking for my grandkids, and a little racing, believe it or not.", "Cooking and my garden keep me young."],
};

/**
 * Everything they ask is a yes-or-no question, so the two nice answers are always a yes and a no that fit it, and
 * their next message reacts to exactly what you said. `likes` is the hobby a yes tells them you like (racing or
 * cooking), `then` the follow-ups a yes opens.
 */
type Ans = { t: string; reason?: string; asks?: boolean };
/** A question: a yes-or-no one (`yes`/`no` answers and reactions), or an open one (`open`: two different nice
 *  answers from `a`, reacted to by `re`) — the open ones follow up on something you said yes to. */
type Ask = { q: string[]; yes: Ans[]; no: Ans[]; yesRe: string[]; noRe: string[]; likes?: string; noLikes?: string; then?: string[]; open?: Ans[]; re?: string[] };
const openAsk = (q: string[], a: Ans[], re: string[], likes?: string): Ask => ({ q, yes: [], no: [], yesRe: [], noRe: [], open: a, re, ...(likes ? { likes } : {}) });
const ASKS: Record<string, Ask> = {
  race: {
    q: ["Random question, do you like racing?", "So, are you into racing at all?", "Okay, important question: do you like going fast?"],
    yes: [{ t: "Yes! I love racing, the faster the better." }, { t: "Totally, I'm all about speed. Racing is my thing!" }, { t: "Yeah, I love it! Go-karts especially." }],
    no: [{ t: "Not really, but I've always wanted to give it a try!" }, { t: "Not much, honestly, but it looks fun." }, { t: "Not really my thing yet, but I'm curious about it!" }],
    yesRe: ["No way, me too! I live for the go-kart track.", "Yes! Finally someone who gets it.", "I knew it, you have racer energy."],
    noRe: ["You should try it at least once, it's so much fun!", "Ha, I get it. It's addictive once you start, though.", "Fair! It's easier than it looks, I promise."],
    likes: "cars", then: ["karted"],
  },
  cook: {
    q: ["Do you cook much?", "Do you like cooking?", "So, do you cook at home a lot?"],
    yes: [{ t: "Yes! I love cooking, I try a new recipe every week." }, { t: "Yeah, I really do. My kitchen is my happy place." }, { t: "I do! Cooking relaxes me after a long day." }],
    no: [{ t: "Not really, I mostly eat out, but I'd love to learn!" }, { t: "Honestly no, I can barely boil an egg, haha." }, { t: "Not much, but I've been wanting to get better at it." }],
    yesRe: ["Okay chef! I'm honestly jealous.", "I love that, cooking for yourself is the best.", "That's amazing, I need your recipes."],
    noRe: ["Haha, everyone starts somewhere. It's more fun than it looks!", "You'd pick it up fast, I bet. I can show you some easy stuff.", "Same at first! Then I got hooked."],
    likes: "food", then: ["dish"],
  },
  club: {
    q: ["Have you been to the Go Karts Club yet? The track up in the northwest?", "Have you been to the new go-kart track up northwest?"],
    yes: [{ t: "Yes! I love that place, the bridge over the track is so cool." }, { t: "I have! I want to go back already." }],
    no: [{ t: "Not yet, but now I really want to go!" }, { t: "No, I haven't. Is it worth it?" }],
    yesRe: ["Isn't it great? That bridge corner is my favorite.", "Right?! I go almost every weekend."],
    noRe: ["You have to! It's so worth it, the track is amazing.", "Oh it's so worth it. Three races a day, and anyone can watch."],
    likes: "cars", noLikes: "cars",
  },
  bake: {
    q: ["Do you bake too, or just cook?", "Are you a baker at all?"],
    yes: [{ t: "Yes! Cakes are my weakness, haha." }, { t: "I do, bread mostly. The smell is the best part." }],
    no: [{ t: "Not really, baking is so precise! I just cook." }, { t: "No, but I'd love to learn how." }],
    yesRe: ["Ooh, you'll have to bring something to work sometime!", "A baker! Now I'm hungry."],
    noRe: ["Ha, I know, it's basically chemistry.", "It's easier than it looks, you'd be great at it."],
    likes: "food",
  },
  karted: openAsk(["What do you love most about it?", "So what's the best part of racing for you?"],
    [{ t: "The speed, and that feeling when you nail a corner." }, { t: "Racing my friends and trash-talking after, haha." }, { t: "Overtaking someone on the last lap, nothing beats it." }],
    ["Same! The corners are everything.", "Ha, the trash talk is half the fun.", "The last-lap pass is the best feeling ever."], "cars"),
  laps: openAsk(["What kind of driver are you on the track?", "Okay, how do you drive on the track, careful or wild?"],
    [{ t: "I brake late and hope for the best, haha." }, { t: "Calm and smooth, I pick my moment to pass." }, { t: "Wild at the start, careful at the end." }],
    ["Haha, a true racer then.", "Smart, careful drivers win more than you think.", "That's actually a solid strategy."], "cars"),
  dish: openAsk(["What's your best dish?", "Okay, what's the one thing you cook best?"],
    [{ t: "My pasta, my friends say it's the best in town." }, { t: "Homemade pizza! I'll make you some sometime." }, { t: "A spicy curry, it takes hours but it's worth it." }],
    ["Okay, now I need to try it.", "You can't just say that and not bring me some!", "That sounds amazing, I'm hungry now."], "food"),
  contest: openAsk(["If you were in a cooking competition, what would you make?", "What would you cook to impress a judge?"],
    [{ t: "Something spicy, I love bold flavours." }, { t: "A big homemade lasagna, it never fails." }, { t: "A dessert, judges always love dessert." }],
    ["Ooh, bold, I like it.", "A classic! You'd win, I bet.", "Smart move, honestly."], "food"),
  week: openAsk(["What are you up to this weekend?", "Any plans for your next day off?"],
    [{ t: "Nothing much, just resting and maybe a long drive.", asks: true }, { t: "Probably seeing friends, and sleeping in!" }, { t: "No plans yet, I'm open to ideas, haha." }],
    ["A long drive sounds perfect.", "Sleeping in is underrated.", "Ha, I'll think of something."]),
  day: openAsk(["How's your day been?", "So how's today going for you?"],
    [{ t: "Pretty good actually, better now!", asks: true }, { t: "Long, but I'm okay. How about yours?", asks: true }, { t: "Busy, but good. Thanks for asking!" }],
    ["Yay, I'm glad.", "Aw, I hope it gets better from here.", "Love to hear it."]),
  coffee: {
    q: ["Do you like coffee, by the way?", "Random, but do you like coffee?"],
    yes: [{ t: "Yes! I can't start the day without it." }, { t: "I love it, two cups a day at least." }],
    no: [{ t: "Not really, I'm more of a tea person." }, { t: "No, it makes me way too jumpy, haha." }],
    yesRe: ["Same, I'd be useless without it.", "A true coffee person, I respect it."],
    noRe: ["Tea people are calmer, I've noticed.", "Ha, fair enough!"],
  },
  morning: {
    q: ["Are you a morning person?", "Be honest, are you a morning person?"],
    yes: [{ t: "I am, believe it or not!" }, { t: "Yes! I love early mornings, the city is so quiet." }],
    no: [{ t: "No, mornings are hard for me, haha." }, { t: "Not at all, I'm a night owl." }],
    yesRe: ["Ha, a rare breed!", "Respect. I can't do it."],
    noRe: ["Ha, that explains the alarm thing!", "Night owls unite."],
  },
  music: openAsk(["What music are you into lately?", "What do you listen to when you drive?"],
    [{ t: "A bit of everything, my playlist is chaos, haha." }, { t: "Rock mostly, loud, with the windows down." }, { t: "Chill stuff, it keeps me calm." }],
    ["Ha, the best kind of playlist.", "The only way to drive.", "Ooh, I need some recommendations then."]),
  pets: {
    q: ["Do you have any pets?", "Are you an animal person?"],
    yes: [{ t: "Yes! I'm obsessed with animals." }, { t: "I do, I'd show you a hundred pictures if I could." }],
    no: [{ t: "Not right now, but I'd love a dog someday." }, { t: "No, my apartment is way too small, haha." }],
    yesRe: ["Aw, I love that.", "Okay, now I need pictures."],
    noRe: ["A dog would be perfect for you, I can tell.", "Ha, one day!"],
  },
  river: {
    q: ["Have you been to the river past the bridge?", "Have you ever crossed the big bridge out east?"],
    yes: [{ t: "Yes! It's so beautiful out there." }, { t: "I have, the view from the bridge is amazing." }],
    no: [{ t: "Not yet, but it's on my list!" }, { t: "No, I haven't been out of the city much." }],
    yesRe: ["Right? It's my favorite place to clear my head.", "So pretty, especially at sunset."],
    noRe: ["You have to go, it's worth the drive.", "You'll love it, trust me."],
  },
  sweet: {
    q: ["Do you have a sweet tooth?", "Are you a dessert person?"],
    yes: [{ t: "A huge one, honestly." }, { t: "Yes, I always save room for dessert." }],
    no: [{ t: "Not really, I'm more into salty food." }, { t: "No, give me fries over cake any day." }],
    yesRe: ["Ha, me too, it's a problem.", "The best kind of person."],
    noRe: ["Fair! Fries are elite.", "Ha, more dessert for me then."],
  },
  threads: {
    q: ["Have you been to Bell Mall lately? They have some nice stuff.", "Do you shop at Bell Mall?"],
    yes: [{ t: "Yes! I love that store." }, { t: "I do, a bit too much, haha." }],
    no: [{ t: "Not really, I don't shop much." }, { t: "No, I should check it out!" }],
    yesRe: ["I knew it, you always look put together.", "Ha, same, my closet is full."],
    noRe: ["Fair, saves money!", "You should, they have good stuff."],
  },
  // (After a dry answer, and after a mean one.)
  dryq: {
    q: ["ok. anything else?", "cool. you good?", "alright. is that all?", "sure. everything fine then?"],
    yes: [{ t: "Actually, yes! Sorry, I'm a bit tired. How's your day going?", asks: true }, { t: "Yeah, sorry, I was distracted. How are you?", asks: true }],
    no: [{ t: "No, that's all, sorry for being short. Have a good night!" }, { t: "Nope, sorry, I'm just tired today. Thanks for texting though!" }],
    yesRe: ["Oh, okay! I'm good, thanks for asking.", "Ha, no worries, happens to me too."],
    noRe: ["No worries, get some rest!", "Okay, sleep well then."],
  },
  hurt: {
    q: ["Wow... okay. Did I say something wrong?", "Um. Did I do something to upset you?", "That was kind of rude. Did I say something wrong?"],
    yes: [{ t: "A little, but I overreacted. I'm really sorry.", reason: "hurt" }, { t: "Kind of, but that was out of line. Sorry.", reason: "hurt" }],
    no: [{ t: "No, you didn't. I'm sorry, I'm just having a bad day.", reason: "hurt" }, { t: "Not at all, that was rude of me. Sorry.", reason: "hurt" }],
    yesRe: [], noRe: [],
  },
};
/** The yes-or-no questions that find out what you like (racing, cooking); a yes opens its open follow-ups. */
const MAIN = ["race", "cook", "club", "bake"], SMALL = ["day", "week", "coffee", "music", "morning", "pets", "river", "sweet", "threads"];
const CHECK_YES: [string, string][] = [
  ["slept", "Yeah, I'm okay, thanks for asking! I overslept, my alarm didn't go off 😅"],
  ["traffic", "Yes, all good now! The traffic was crazy, I got stuck for ages."],
  ["family", "I'm okay, thank you. Some family stuff came up, it's fine now."],
  ["fine", "Yeah, I'm fine! Just a messy day. That's sweet of you to ask."],
];
const CHECK_NO: [string, string][] = [
  ["sick", "Not really, I woke up sick. Feeling a bit better now, though. Thanks for asking 🙏"],
  ["sad", "Honestly, not great. I've been having a rough time lately."],
  ["family", "Not really... some family stuff came up. Thanks for checking on me."],
];
const FIRED_YES: [string, string][] = [["fine", "Yeah, I'll be okay. I'll find something else. Thank you 🙏"], ["fine", "I am, thanks. It was my own fault, I'll do better next time."]];
const FIRED_NO: [string, string][] = [["sad", "Not really, I'm pretty down about it. Thanks for checking on me."], ["sad", "Honestly, no. But it means a lot that you texted."]];
/** Invitations (trust at 100%): to a race at the Go Karts Club, or to a cooking contest (coming later). */
const INVITE: Record<"cars" | "food", string[]> = {
  cars: ["A few of us are racing at the Go Karts Club this week. Want to come race with me? I want to beat you, haha!", "There's a race at the Go Karts Club coming up. Do you want to come with me? Loser buys burgers!"],
  food: ["There's a cooking contest coming up soon. Do you want to enter it with me?", "I'm going to a cooking competition soon. Want to come cook with me?"],
};
const CODE_LINE = ["Oh, and here's my invite code for the club: {code}. It's 25% off your first week if you get a membership!", "Use my invite code {code} at the ticket cabin, it's 25% off your first membership week!"];
const COOK_LATER = ["They haven't said where it'll be yet, I'll send you the place as soon as I know!", "I'll send you the place once they announce it!"];
const INVITE_YES: Record<"cars" | "food", string[]> = {
  cars: ["Yay! See you at the track 🏁", "Yes! Get ready to lose, haha. See you there!"],
  food: ["Yay! We're going to win this.", "Amazing! Start practicing your best dish."],
};
const INVITE_NO = ["No worries at all! Maybe next time.", "That's okay! The offer stands whenever you want."];
const SAY_YES_INV = ["I'd love to! Count me in 😊", "Yes! That sounds amazing, thank you for inviting me!", "Aw, I'm so in. Thanks!"];
const SAY_NO_INV = ["I can't make it this time, but thank you so much for asking!", "I'd love to, but I can't this time. Next one for sure!"];
const DRY_REPLY_Q = ASKS["dryq"]!.q;
const SAY_DRY: Record<string, string[]> = {
  check: ["i'm fine.", "it's nothing.", "whatever."],
  invite: ["maybe.", "i'll see.", "idk."],
  any: ["idk", "i guess", "maybe", "sure", "whatever", "mhm", "meh", "k"],
};
const SAY_MEAN = [
  "Mind your own business.", "Why do you even care?", "Nobody asked you.", "Ugh, leave me alone.", "You're so annoying.",
  "Stop texting me, weirdo.", "Shut up.", "Lol, who even are you?",
];
/** Mean answers are only ever mean, never sexual: a saved chat still offering one of the old ones gets a mean one. */
const GONE = /^(Send me a pic of yourself|You're kinda hot)/;
const SAY_NO_MEAN = ["Why would I go anywhere with you?", "Ew, no. I don't hang out with coworkers.", "Lol no, you're not that fun."];
const WHAT_ABOUT = ["What about you?", "And you?", "How about you?"];

const asked = (c: CoChat) => new Set(c.followed);
/** The next thing they ask: a follow-up your last yes opened, else the next racing/cooking question, else small talk. */
function nextAsk(c: CoChat, opened: string[] | undefined, r: R): string {
  const done = asked(c);
  const f = (opened ?? []).find((id) => !done.has(id));
  if (f) return f;
  const m = MAIN.find((id) => !done.has(id));
  if (m) return m;
  const s = SMALL.filter((id) => !done.has(id));
  if (s.length) return pick(s, r);
  // (All asked: the ones asked longest ago.)
  const recent = c.followed.slice(-6);
  const old = SMALL.filter((id) => !recent.includes(id));
  return pick(old.length ? old : SMALL, r);
}
const topicAsk = (c: CoChat): Ask | null => (c.topic?.k === "ask" ? ASKS[c.topic.id] ?? null : null);

/** The four answers to their latest message: two nice ones (a yes and a no to a yes-or-no question, two different
 *  answers to an open one), a dry one and a mean one, shuffled. */
export function makeOptions(c: CoChat, r: R = Math.random): CoOption[] {
  const t = c.topic ?? { k: "ask" as const, id: "day" };
  const mine = new Set(c.msgs.filter((m) => m.me).map((m) => m.text));
  const pk = <T extends { t: string }>(pool: readonly T[]) => { const left = pool.filter((x) => !mine.has(x.t)); return pick(left.length ? left : pool, r); };
  const pks = (pool: readonly string[]) => { const left = pool.filter((x) => !mine.has(x)); return pick(left.length ? left : pool, r); };
  let yes: CoOption, no: CoOption;
  const opt = (text: string, ans: "yes" | "no", likes: string[] = [], reason: string | null = null, asks = false, re?: string): CoOption => ({ text, tone: "nice", likes, reason, asks, ans, ...(re ? { re } : {}) });
  if (t.k === "check") {
    const [ry, ty] = pick(t.fired ? FIRED_YES : CHECK_YES, r), [rn, tn] = pick(t.fired ? FIRED_NO : CHECK_NO, r);
    yes = opt(ty, "yes", [], ry); no = opt(tn, "no", [], rn);
  } else if (t.k === "invite") {
    yes = opt(pks(SAY_YES_INV), "yes", [], null, false, `inv:${t.to}:yes`); no = opt(pks(SAY_NO_INV), "no", [], null, false, `inv:${t.to}:no`);
  } else if (t.k === "ask" && ASKS[t.id]?.open) {
    // An open question: two different nice answers to it.
    // (Each answer keeps its index: their reaction is the one written for it.)
    const a = ASKS[t.id]!, all = a.open!.map((x, i) => ({ ...x, i })), left = all.filter((x) => !mine.has(x.t)), pool = [...(left.length >= 2 ? left : all)].sort(() => r() - 0.5);
    yes = opt(pool[0]!.t, "yes", a.likes ? [a.likes] : [], null, !!pool[0]!.asks, `${t.id}:o${pool[0]!.i}`); delete yes.ans;
    no = opt(pool[1]!.t, "no", a.likes ? [a.likes] : [], null, !!pool[1]!.asks, `${t.id}:o${pool[1]!.i}`); delete no.ans;
  } else {
    const id = t.k === "ask" ? t.id : "day", a = ASKS[id] ?? ASKS["day"]!;
    const y = pk(a.yes), n = pk(a.no);
    // (A yes sometimes asks them back.)
    const back = !y.asks && !y.reason && r() < 0.35;
    yes = opt(back ? `${y.t} ${pick(WHAT_ABOUT, r)}` : y.t, "yes", a.likes ? [a.likes] : [], y.reason ?? null, !!y.asks || back, `${id}:yes`);
    no = opt(n.t, "no", a.noLikes ? [a.noLikes] : [], n.reason ?? null, !!n.asks, `${id}:no`);
  }
  const dry: CoOption = { text: pks(SAY_DRY[t.k === "check" || t.k === "invite" ? t.k : "any"]!), tone: "dry", likes: [], reason: null, asks: false };
  const mean: CoOption = { text: pks(t.k === "invite" ? SAY_NO_MEAN : SAY_MEAN), tone: "mean", likes: [], reason: null, asks: false };
  const all = [yes, no, dry, mean];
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
/** After the second mean answer they start typing twice and give up: typing shows during these spans (ms after it). */
export const GHOST_TYPING: [number, number][] = [[1400, 4600], [6400, 9000]];
export const ghostTyping = (c: CoChat, nowMs: number) => !!c.ghost && GHOST_TYPING.some(([a, b]) => nowMs - c.ghost! >= a && nowMs - c.ghost! < b);
function apply(c: CoChat, t: string, m: { tone: Tone; likes: string[]; reason: string | null; asks: boolean; re?: string }, at: number, nowMs: number, r: R) {
  c.options = undefined;
  c.msgs.push({ me: true, text: t, at });
  for (const k of m.likes) c.likes[k] = (c.likes[k] ?? 0) + 1;
  if (c.mean >= 2) return; // (They stopped answering for good.)
  if (m.tone === "mean") { c.mean += 1; c.trust = Math.max(0, c.trust - 20); }
  else if (m.tone === "nice") { c.trust = Math.min(100, c.trust + 10); c.nice += 1; }
  if (c.mean >= 2) { c.waiting = []; c.ghost = nowMs; return; }
  c.waiting.push(m.tone);
  c.last = { likes: m.likes, reason: m.reason, asks: m.asks, ...(m.re ? { re: m.re } : {}) };
  c.replyAt = nowMs + 1800 + r() * 2600 + Math.min(4000, t.length * 25);
  if (c.msgs.length > 200) c.msgs.splice(0, c.msgs.length - 200);
}

/** A one-time invite code for the Go Karts Club (4 letters and digits, no look-alikes). */
export function inviteCode(r: R = Math.random) {
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < 4; i++) s += A[Math.floor(r() * A.length) % A.length];
  return /\d/.test(s) && /[A-Z]/.test(s) ? s : s.slice(0, 3) + "7";
}

/**
 * The coworker's reply to what's waiting (one reply for several quick messages): a reaction to exactly what you
 * answered, a bit about themselves if you asked, then their next yes-or-no question — or, at 100% trust, the
 * invitation (with, for a race, an invite code in it and the club's location sent after it: `c.extra`).
 */
export function coworkerReply(p: WorkPlace, c: CoChat, last: CoChat["last"], r: R = Math.random): string | null {
  const tones = c.waiting;
  c.waiting = [];
  c.extra = undefined;
  if (!tones.length || c.mean >= 2) return null;
  const used = theirs(c);
  if (tones.includes("mean")) { c.topic = { k: "ask", id: "hurt" }; c.followed.push("hurt"); return fresh(() => styled(p, pick(ASKS["hurt"]!.q, r), r), used); }
  if (!tones.includes("nice")) { c.topic = { k: "ask", id: "dryq" }; return fresh(() => styled(p, pick(DRY_REPLY_Q, r), r), used); }
  const said = used.join(" ").toLowerCase();
  const pickNew = (pool: readonly string[]) => { const left = pool.filter((x) => !said.includes(x.toLowerCase().replace(/[.!]$/, ""))); return pick(left.length ? left : pool, r); };
  const followed = c.followed.length, invited = c.invited;
  return fresh(() => {
    c.followed.length = followed; c.invited = invited; c.extra = undefined;
    const parts: string[] = [];
    const [rid, ans] = (last?.re ?? "").split(":").length === 3 ? [`${last!.re!.split(":")[0]}:${last!.re!.split(":")[1]}`, last!.re!.split(":")[2]] : (last?.re ?? "").split(":");
    let opened: string[] | undefined;
    if (rid?.startsWith("inv:")) parts.push(pickNew(ans === "yes" ? INVITE_YES[(rid.slice(4) as "cars" | "food")] ?? INVITE_YES.cars : INVITE_NO));
    else if (last?.reason && REASON_REPLY[last.reason]) parts.push(pickNew(REASON_REPLY[last.reason]!));
    else if (rid && ASKS[rid]) {
      const a = ASKS[rid]!, oi = ans?.startsWith("o") ? Number(ans.slice(1)) : -1;
      if (oi >= 0 && a.re?.[oi]) parts.push(a.re[oi]!);
      else { const pool = ans === "yes" ? a.yesRe : a.noRe; parts.push(pickNew(pool.length ? pool : WARM)); }
      if (ans === "yes") opened = a.then;
    } else parts.push(pickNew(WARM));
    // (Asked about themselves: a bit about their own life.)
    if (last?.asks) { const own = SELF[p].filter((x) => !said.includes(x.toLowerCase().replace(/[.!]$/, ""))); if (own.length) parts.push(pick(own, r)); }
    if (c.trust >= 100 && !c.invited) {
      // Trust at 100%: an invitation to a race or the cooking contest, whichever you've said yes to more.
      const to: "cars" | "food" = (c.likes["food"] ?? 0) > (c.likes["cars"] ?? 0) ? "food" : "cars";
      c.invited = to;
      parts.push(pickNew(CLOSER), pick(INVITE[to], r));
      c.topic = { k: "invite", to };
      if (to === "cars") { const code = inviteCode(r); c.extra = [{ text: fill(pick(CODE_LINE, r), { code }), code }, { text: "Go Karts Club", loc: "kart" }]; }
      else c.extra = [{ text: pick(COOK_LATER, r) }];
    } else {
      const id = nextAsk(c, opened, r);
      c.followed.push(id); if (c.followed.length > 40) c.followed.splice(0, c.followed.length - 40); c.topic = { k: "ask", id };
      if (c.trust >= 70 && c.trust < 100 && r() < 0.2 && !CLOSER.some((x) => said.includes(x.toLowerCase().replace(/[.!]$/, "")))) parts.push(pickNew(CLOSER));
      parts.push(pick(ASKS[id]!.q, r));
    }
    return styled(p, parts.map((x) => (/[.!?…🏁😊]$/u.test(x) ? x : x + ".")).join(" "), r);
  }, used);
}

// ─── The clock ────────────────────────────────────────────────────────────────────────────────────────────────────
export type LateEvent = { kind: LateKind | "check" | "reply"; place: WorkPlace; text: string };
/** The state stepLife keeps in the life (work.ts types live there too). */
export type WorkLife = { work: WorkJob[]; mail: Mail[]; workRec: Partial<Record<WorkPlace, WorkRec>>; cowork: Partial<Record<WorkPlace, CoChat>>; coCheck: CoCheck[]; /** Go Karts Club invite codes coworkers gave you, not used yet. */ kartCodes?: string[] };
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
    if (text) {
      chat.msgs.push({ me: false, text, at: now }); chat.unread += 1;
      for (const x of chat.extra ?? []) { chat.msgs.push({ me: false, at: now, ...x }); chat.unread += 1; if (x.code) (life.kartCodes ??= []).push(x.code); }
      chat.extra = undefined;
      chat.options = makeOptions(chat, r); out.push({ kind: "reply", place: p, text });
    }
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
      msgs: x.msgs.filter((m) => m && typeof m.text === "string" && typeof m.at === "number").slice(-200).map((m) => ({ me: !!m.me, text: m.text.slice(0, 1000), at: m.at, ...(typeof m.code === "string" && /^[A-Z0-9]{4}$/.test(m.code) ? { code: m.code } : {}), ...(m.loc === "kart" ? { loc: "kart" as const } : {}) })),
      trust: Math.max(0, Math.min(100, n(x.trust))), mean: Math.min(2, n(x.mean)), nice: n(x.nice), checks: n(x.checks), asked: n(x.asked),
      likes: x.likes && typeof x.likes === "object" ? Object.fromEntries(Object.entries(x.likes).filter(([h, c]) => h in HOBBIES && typeof c === "number")) : {},
      followed: Array.isArray(x.followed) ? x.followed.filter((h) => typeof h === "string" && h in ASKS).slice(-40) : [],
      invited: typeof x.invited === "string" ? x.invited : null,
      waiting: Array.isArray(x.waiting) ? x.waiting.filter((t): t is Tone => t === "nice" || t === "dry" || t === "mean") : [], replyAt: n(x.replyAt), unread: n(x.unread),
      topic: readTopic(x.topic),
      ...(typeof x.ghost === "number" ? { ghost: x.ghost } : {}),
      // (Answers saved before every question was a yes-or-no one are made again.)
      options: Array.isArray(x.options) && x.options.some((o) => o && (o.ans === "yes" || o.ans === "no")) ? x.options.filter((o) => o && typeof o.text === "string" && (o.tone === "nice" || o.tone === "dry" || o.tone === "mean")).slice(0, 4).map((o) => ({ text: GONE.test(o.text) ? SAY_MEAN[0]! : o.text.slice(0, 300), tone: o.tone, likes: Array.isArray(o.likes) ? o.likes.filter((h) => typeof h === "string") : [], reason: typeof o.reason === "string" ? o.reason : null, asks: !!o.asks, ...(o.ans === "yes" || o.ans === "no" ? { ans: o.ans } : {}), ...(typeof o.re === "string" ? { re: o.re } : {}) })) : undefined,
      last: x.last && Array.isArray(x.last.likes) ? { likes: x.last.likes.filter((h) => typeof h === "string"), reason: typeof x.last.reason === "string" ? x.last.reason : null, asks: !!x.last.asks, ...(typeof x.last.re === "string" ? { re: x.last.re } : {}) } : null,
    };
  }
  return out;
}
/** A saved topic (older saves' kinds — questions, follow-ups, chat — become a fresh question; their old answers are
 * dropped below and made again for it). */
function readTopic(t: unknown): Topic | undefined {
  if (!t || typeof t !== "object") return undefined;
  const o = t as Record<string, unknown>;
  if (o["k"] === "check") return { k: "check", ...(o["fired"] ? { fired: true } : {}) };
  if (o["k"] === "ask" && typeof o["id"] === "string" && ASKS[o["id"]]) return { k: "ask", id: o["id"] };
  if (o["k"] === "invite") return { k: "invite", to: o["to"] === "food" ? "food" : "cars" };
  return { k: "ask", id: o["k"] === "confused" ? "hurt" : o["k"] === "dry" ? "dryq" : "day" };
}
export function readCoCheck(v: unknown): CoCheck[] {
  if (!Array.isArray(v)) return [];
  return (v as CoCheck[]).filter((c) => c && c.place in WORKPLACE && typeof c.at === "number").slice(-10).map((c) => ({ place: c.place, at: c.at, fired: !!c.fired }));
}
