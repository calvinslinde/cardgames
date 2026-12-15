// Small motion helpers shared by the game screens.

export const reduced = () => !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

// "Did this just change?" for effects that should play once, not on every redraw. The first time a key is seen it
// never counts as a change, so joining a game mid-way doesn't replay old moments.
const seen = new Map();
export function changed(key, value) {
  const had = seen.has(key);
  const prev = seen.get(key);
  seen.set(key, value);
  return had && prev !== value;
}
// Like changed(), but the first sighting counts: for things that should animate in whenever they first appear.
export function isNew(key, value) {
  const prev = seen.get(key);
  seen.set(key, value);
  return prev !== value;
}
// Forget what was seen and the numbers shown under keys that start with this prefix (a new game counts up from zero, not from the last game's total).
export function forget(prefix) { for (const k of [...seen.keys()]) if (k.startsWith(prefix)) seen.delete(k); for (const k of [...shown.keys()]) if (k.startsWith(prefix)) shown.delete(k); }

// Counts a number up (or down) so a changing score feels earned rather than snapping.
export function tween(node, from, to, ms = 700, fmt = (n) => String(Math.round(n))) {
  if (!node) return;
  if (reduced() || from === to) { node.textContent = fmt(to); return; }
  const t0 = performance.now();
  const step = (now) => {
    const k = Math.min(1, (now - t0) / ms);
    const e = 1 - Math.pow(1 - k, 3);
    node.textContent = fmt(from + (to - from) * e);
    if (k < 1 && node.isConnected) requestAnimationFrame(step);
    else node.textContent = fmt(to);
  };
  requestAnimationFrame(step);
}

// Remembers the last number shown for a key, so a total can count up from where it was.
const shown = new Map();
export function countUp(key, node, to, ms = 700, fmt = (n) => String(Math.round(n))) {
  const from = shown.has(key) ? shown.get(key) : to;
  shown.set(key, to);
  node.textContent = fmt(from);                       // start where the number was (before the node is on screen)
  if (from !== to) requestAnimationFrame(() => tween(node, from, to, ms, fmt));
}
