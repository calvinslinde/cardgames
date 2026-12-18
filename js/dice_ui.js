// Drawing and animating dice, shared by Yahtzee, Farkle, Liar's Dice and the dice roller.
import { el } from "./ui.js";
import { reduced } from "./fx.js";
import { ROLL_MS, STAGGER_MS, LOCK_AT, THOCK_AT, shuffleTimes } from "./dice_timing.js";
export { ROLL_MS, STAGGER_MS };

const PIPS = {
  1: [[12, 12]],
  2: [[7, 7], [17, 17]],
  3: [[7, 7], [12, 12], [17, 17]],
  4: [[7, 7], [17, 7], [7, 17], [17, 17]],
  5: [[7, 7], [17, 7], [12, 12], [7, 17], [17, 17]],
  6: [[7.2, 6.4], [16.8, 6.4], [7.2, 12], [16.8, 12], [7.2, 17.6], [16.8, 17.6]],
};

const NS = "http://www.w3.org/2000/svg";
function svg(tag, attrs) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  return n;
}

function drawFace(s, value) {
  // a die that already shows this face is left alone: its dots are not rebuilt under a finger that is pressing on it
  if (s.dataset.face === String(value)) return;
  s.dataset.face = String(value);
  s.querySelectorAll(".pip, .die-q").forEach((n) => n.remove());
  if (value >= 1 && value <= 6) for (const [cx, cy] of PIPS[value]) s.appendChild(svg("circle", { cx, cy, r: 2.05, class: "pip" }));
  else { const t = svg("text", { x: 12, y: 16.5, "text-anchor": "middle", class: "die-q" }); t.textContent = "?"; s.appendChild(t); }
}

// The face of a die. value 0 draws a blank die (not rolled yet). The ivory body, shine and pips are styled in CSS.
export function dieFace(value) {
  const s = svg("svg", { viewBox: "0 0 24 24", class: "die-svg", "aria-hidden": "true" });
  s.appendChild(svg("rect", { x: 1.5, y: 1.5, width: 21, height: 21, rx: 5.2, class: "die-body" }));
  s.appendChild(svg("rect", { x: 2.6, y: 2.4, width: 18.8, height: 9.5, rx: 4.2, class: "die-shine" }));
  drawFace(s, value);
  return s;
}

// Change the face of a die that is already on screen (no rebuild, so animations on it keep running smoothly).
export function setPips(svgEl, value) { drawFace(svgEl, value); }

// A die you can tap. opts: { kept, dim, scoring, hit, set, size, disabled, aria, onTap }
export function dieButton(value, opts = {}) {
  const cls = ["die"];
  if (opts.kept) cls.push("kept");
  if (opts.set) cls.push("set");
  if (opts.dim) cls.push("dim");
  if (opts.scoring) cls.push("scoring");
  if (opts.hit) cls.push("hit");
  if (opts.size) cls.push(opts.size);
  const b = el("button", {
    className: cls.join(" "),
    type: "button",
    disabled: opts.disabled || !opts.onTap,
    "aria-label": opts.aria || (value ? `die showing ${value}` : "die"),
    "aria-pressed": opts.kept ? "true" : "false",
  }, [dieFace(value)]);
  if (opts.onTap) b.addEventListener("click", opts.onTap);
  return b;
}

export const randomFace = () => 1 + Math.floor(Math.random() * 6);

// ── Sound: a dry wooden rattle and a soft "thock" as each die lands ──────────────────────────────────────────────
let audio = null;
export function clickTone(freq = 500, dur = 0.03, vol = 0.05, type = "sine") {
  try {
    if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === "suspended") audio.resume();
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, audio.currentTime);
    g.gain.setValueAtTime(0.004, audio.currentTime);
    g.gain.linearRampToValueAtTime(vol, audio.currentTime + 0.006);
    g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + dur);
    o.connect(g); g.connect(audio.destination);
    o.start(); o.stop(audio.currentTime + dur);
  } catch (_) { /* sound is optional */ }
}
const thock = () => { clickTone(150 + Math.random() * 60, 0.09, 0.07, "triangle"); clickTone(620 + Math.random() * 140, 0.025, 0.02); };

// ── Rolling ──────────────────────────────────────────────────────────────────────────────────────────────────────
export const rollTotalMs = (n) => ROLL_MS + STAGGER_MS * Math.max(0, n - 1) + 40;

// Throws the dice in `row` that are marked `rolling[i]`: each one tumbles in, bounces once, and settles. The faces
// shuffle quickly at first and slow down, then lock onto the real value before the die comes to rest, so the roll reads
// as physical rather than as a flicker. Returns a function that stops everything.
// `elapsed` is how long this throw has already been going: when the screen is redrawn part-way through a throw the new dice carry on from
// where it is (the same moment of the flight, a face that is already the real one stays the real one) instead of being thrown all over again.
export function tumbleDice(row, rolling, finals, onDone, elapsed = 0) {
  const dice = [...row.querySelectorAll(".die")];
  const timers = [];
  const calm = reduced();
  const locked = [];                 // a die whose real face is showing is never shuffled again, whatever the timers do
  const from = calm ? 0 : Math.max(0, elapsed);
  const later = (fn, at) => timers.push(setTimeout(fn, Math.max(0, at - from)));
  dice.forEach((die, i) => {
    if (!rolling[i]) return;
    const face = die.querySelector(".die-svg");
    if (calm) { setPips(face, finals[i]); return; }
    const delay = i * STAGGER_MS;
    const side = Math.random() < 0.5 ? -1 : 1;
    die.style.setProperty("--tx", `${side * (10 + Math.random() * 20)}px`);
    die.style.setProperty("--ty", `${-(34 + Math.random() * 26)}px`);
    die.style.setProperty("--rot", `${side * (200 + Math.random() * 260)}deg`);
    die.style.setProperty("--delay", `${delay - from}ms`);               // (a negative delay starts the flight part-way through)
    die.style.setProperty("--dur", `${ROLL_MS}ms`);
    const settledFace = from >= delay + LOCK_AT;                         // this die already showed its real face before the redraw
    locked[i] = settledFace;
    setPips(face, settledFace ? finals[i] : randomFace());
    die.classList.add("tumbling");
    if (!settledFace) {
      for (const at of shuffleTimes()) if (delay + at > from) later(() => { if (!locked[i]) setPips(face, randomFace()); }, delay + at);
      later(() => { locked[i] = true; setPips(face, finals[i]); }, delay + LOCK_AT);
    }
    if (delay + THOCK_AT > from) later(thock, delay + THOCK_AT);
  });
  const n = rolling.filter(Boolean).length;
  if (n && !calm && from < 80) clickTone(900, 0.02, 0.03), setTimeout(() => clickTone(760, 0.02, 0.03), 70);      // (not again when a redraw carries the throw on)
  timers.push(setTimeout(() => {
    dice.forEach((d, i) => { d.classList.remove("tumbling"); if (rolling[i]) setPips(d.querySelector(".die-svg"), finals[i]); });
    if (onDone) onDone();
  }, calm ? 0 : Math.max(0, rollTotalMs(dice.length) - from)));
  return () => timers.forEach(clearTimeout);
}

// Tracks the roll counter of one game screen: tells you when a new roll has just come in and whether it is still in the
// air, so taps can wait for the dice to land.
export class RollAnimator {
  constructor() { this.seq = null; this.until = 0; this.cancel = null; this.timer = null; }
  fresh(seq) {
    if (this.seq === null) { this.seq = seq; return false; }
    if (seq === this.seq) return false;
    const grew = seq > this.seq;
    this.seq = seq;
    return grew;
  }
  begin(ms) { this.startedAt = Date.now(); this.until = this.startedAt + (reduced() ? 0 : ms); }
  get active() { return Date.now() < this.until; }
  // Starts the throw once the dice are on screen, and calls done() when they have landed. Called again for the same throw (the screen was
  // redrawn while the dice were in the air), it carries on from where the throw has got to.
  play(row, rolling, finals, done) {
    this.stop();
    if (!this.active) return;
    requestAnimationFrame(() => {
      if (!row.isConnected) return;
      this.cancel = tumbleDice(row, rolling, finals, undefined, Date.now() - (this.startedAt || Date.now()));
      this.timer = setTimeout(() => { this.timer = null; if (done) done(); }, Math.max(0, this.until - Date.now()) + 30);
    });
  }
  stop() {
    if (this.cancel) { this.cancel(); this.cancel = null; }
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
  }
}
