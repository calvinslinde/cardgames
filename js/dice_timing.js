// When things happen while a die is thrown, in milliseconds after that die leaves the hand. Kept apart from the drawing code (no DOM)
// so a test can check the order: the face shuffles, slowing down; the REAL face is locked in before the die comes to rest; after that
// nothing touches the face again. (Until v141 the last shuffle came after the lock, so a die came to rest on a wrong number and then
// jumped to the real one a moment later: "the yatzee dice still change".)
export const ROLL_MS = 760;                       // how long one die is in the air
export const STAGGER_MS = 38;                     // dice leave the hand one after another
export const SHUFFLE_GAPS = [55, 62, 74, 90, 112];  // the pause before each shuffle of the face: quick at first, then slower
export const LOCK_AT = ROLL_MS * 0.6;             // the real face appears
export const THOCK_AT = ROLL_MS * 0.4;            // the soft sound of the die landing

export function shuffleTimes() {
  let t = 0;
  return SHUFFLE_GAPS.map((gap) => (t += gap));
}
