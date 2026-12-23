// The length of a game day (kept apart from config.ts so the start page's room code can use it without the world code).
export const DAY_SECONDS = 1200; // 20 minutes of daylight
export const NIGHT_SECONDS = 1200; // 20 minutes of night
export const CYCLE = DAY_SECONDS + NIGHT_SECONDS;
/** The day length saves and room clocks without a `cycle` were kept in (the same as now; saves from the short 20-minute days carry cycle 1200 and are scaled back). */
export const OLD_CYCLE = 2400;
