// Tiny assertion helper shared by the node tests.
let fails = 0, passes = 0;
export function check(name, cond, extra) {
  if (cond) { passes++; if (process.env.VERBOSE) console.log('PASS ' + name); }
  else { fails++; console.log('FAIL ' + name + (extra !== undefined ? ' ' + JSON.stringify(extra) : '')); }
}
export function throws(name, fn, match) {
  try { fn(); check(name + ' (should have been refused)', false); }
  catch (e) { check(name, !match || String(e.message).toLowerCase().includes(String(match).toLowerCase()), e.message); }
}
export function done(label) {
  console.log(`${label}: ${passes} passed, ${fails} failed`);
  console.log(fails ? 'SOME FAILED' : 'ALL PASS');
  process.exit(fails ? 1 : 0);
}

// Replaces a game state, in place, with what it becomes after a trip through JSON. The real runtime (the room server and
// pass-and-play) copies the state through JSON before every move, so a rule that leans on an `undefined` inside an array
// (which JSON turns into null) only shows up if the tests do the same.
export function rt(state) {
  const copy = JSON.parse(JSON.stringify(state));
  for (const k of Object.keys(state)) delete state[k];
  Object.assign(state, copy);
  return state;
}
