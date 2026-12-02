// While someone is using a panel shown over a loading game (the starter outfit), the game holds back its heavy
// loading steps (GameCanvas Later, Precompile) until they've stopped touching it for a moment, so taps and
// scrolling stay smooth; the loading carries on in the pauses between.
let last = -1e9;
/** A tap, scroll or key on such a panel. */
export function markUiInput() { last = performance.now(); }
/** True within HOLD ms of the last input. */
export function uiBusy(hold = 900) { return performance.now() - last < hold; }
