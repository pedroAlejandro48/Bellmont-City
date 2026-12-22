// The length of a game day (kept apart from config.ts so the start page's room code can use it without the world code).
export const DAY_SECONDS = 600; // 10 minutes of daylight
export const NIGHT_SECONDS = 600; // 10 minutes of night
export const CYCLE = DAY_SECONDS + NIGHT_SECONDS;
/** The day length before it was shortened: saves and room clocks without a `cycle` were kept in it. */
export const OLD_CYCLE = 2400;
