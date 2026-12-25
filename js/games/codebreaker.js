// Code Breaker: the screen. The rules live in js/engines/codebreaker.js (the same file the online server runs, and the computer player uses).
// A wooden board of peg holes. The breaker fills a row with coloured pegs and gets black and white pins back; the setter's code is hidden from them.
import { el, toast } from "../ui.js";
import { icons } from "../icons.js";
import { makeGame, turnBanner, podium } from "../gamekit.js";
import * as C from "../engines/codebreaker.js";

const COLORS = [["#d8483b", "red"], ["#ec8b36", "orange"], ["#f2cf4a", "yellow"], ["#3fa66b", "green"], ["#3a7bd5", "blue"], ["#8e5bc0", "purple"], ["#e87fb0", "pink"], ["#efe6cc", "white"]];
let cur = [];
let curKey = "";

const peg = (c, extra = "") => el("span", { className: "cbk-peg" + (c === null || c === undefined ? " hole" : "") + (extra ? " " + extra : ""), style: c === null || c === undefined ? "" : `--pc:${COLORS[c][0]}`, "aria-label": c === null || c === undefined ? "empty" : COLORS[c][1], role: "img" });

function pins(r, pegs) {
  const out = [];
  for (let i = 0; i < r.black; i++) out.push(el("span", { className: "cbk-pin black" }));
  for (let i = 0; i < r.white; i++) out.push(el("span", { className: "cbk-pin white" }));
  while (out.length < pegs) out.push(el("span", { className: "cbk-pin none" }));
  return el("span", { className: "cbk-pins", "aria-label": `${r.black} black, ${r.white} white` }, out);
}

function row(v, i, cells, result, active, label) {
  return el("div", { className: "cbk-row" + (active ? " active" : "") + (cells ? "" : " empty"), style: `--pegs:${v.pegs}` }, [
    el("span", { className: "cbk-idx", text: label || String(i + 1) }),
    el("span", { className: "cbk-cells" }, Array.from({ length: v.pegs }, (_, k) => (cells ? (cells.onTap ? el("button", { type: "button", className: "cbk-slot", "aria-label": `Slot ${k + 1}`, onClick: () => cells.onTap(k) }, [peg(cells.list[k])]) : peg(cells.list[k])) : peg(null)))),
    result ? pins(result, v.pegs) : el("span", { className: "cbk-pins none" }),
  ]);
}

function render(ui) {
  const v = ui.view;
  if (v.phase === "done") return renderDone(ui);
  const me = v.me >= 0 ? v.me : 0;
  const key = `${v.round}:${v.phase}:${v.guesses.length}`;
  if (key !== curKey) { curKey = key; cur = Array(v.pegs).fill(null); }
  if (cur.length !== v.pegs) cur = Array(v.pegs).fill(null);

  const breakerSeat = 1 - v.setter;
  const iSet = v.me === v.setter, iBreak = v.me === breakerSeat;
  const hot = ui.hotseat;
  const myTurn = ui.canAct && v.me >= 0 && ((v.phase === "set" && iSet) || (v.phase === "guess" && iBreak));
  const setterName = v.players[v.setter].name, breakerName = v.players[breakerSeat].name;

  let banner;
  if (v.phase === "roundover") banner = turnBanner(v.summary.cracked ? "Cracked!" : "Not cracked", false, `Round ${v.summary.round} of ${v.rounds}`);
  else if (v.phase === "set") banner = myTurn ? turnBanner(hot ? `${setterName}: make the code` : "Make your secret code", true, hot ? `${breakerName}, look away` : `${breakerName} will try to break it`) : turnBanner(`${setterName} is making a code`, false);
  else banner = myTurn ? turnBanner(hot ? `${breakerName}: guess the code` : "Guess the code", true, `${v.maxGuesses - v.guesses.length} guess${v.maxGuesses - v.guesses.length === 1 ? "" : "es"} left`) : turnBanner(`${breakerName}${v.players[breakerSeat].bot ? " is thinking" : " is guessing"}`, false, `${v.maxGuesses - v.guesses.length} guesses left`);

  const nodes = [banner];
  nodes.push(el("div", { className: "cbk-score" }, [0, 1].map((i) => el("div", { className: "cbk-sc" + (i === me && v.me >= 0 ? " you" : "") }, [
    el("span", { className: "cbk-sc-name", text: v.players[i].name + (i === v.me ? " (you)" : "") }),
    el("span", { className: "cbk-sc-role", text: i === v.setter ? "setting" : "guessing" }),
    el("b", { text: String(v.scores[i]) }),
  ]))));

  const showSecret = v.secret && v.secret.length;
  const rows = [];
  // the code row: hidden pegs for the breaker, the real ones for the setter and once the round is over
  rows.push(el("div", { className: "cbk-code" + (showSecret ? " open" : ""), style: `--pegs:${v.pegs}` }, [
    el("span", { className: "cbk-idx", text: "code" }),
    el("span", { className: "cbk-cells" }, Array.from({ length: v.pegs }, (_, k) => (v.phase === "set" && myTurn && iSet ? el("button", { type: "button", className: "cbk-slot", "aria-label": `Code slot ${k + 1}`, onClick: () => { cur[k] = null; ui.redraw(); } }, [peg(cur[k])]) : showSecret ? peg(v.secret[k]) : el("span", { className: "cbk-peg hidden", text: "?" })))),
    el("span", { className: "cbk-pins none" }),
  ]));
  for (let i = 0; i < v.maxGuesses; i++) {
    if (i < v.guesses.length) rows.push(row(v, i, { list: v.guesses[i] }, v.results[i], false));
    else if (i === v.guesses.length && v.phase === "guess" && myTurn) rows.push(row(v, i, { list: cur, onTap: (k) => { cur[k] = null; ui.redraw(); } }, null, true));
    else rows.push(row(v, i, null, null, i === v.guesses.length && v.phase === "guess"));
  }
  nodes.push(el("div", { className: "cbk-board" }, rows));

  if (v.phase === "roundover") {
    const s = v.summary;
    nodes.push(el("div", { className: "panel center" }, [
      el("p", { className: "hx-moon", text: s.cracked ? `${v.players[s.breaker].name} cracked it in ${s.guesses} guess${s.guesses === 1 ? "" : "es"}. ${v.players[s.setter].name} scores ${s.points}.` : `The code held out. ${v.players[s.setter].name} scores ${s.points}.` }),
      el("button", { className: "btn", type: "button", text: v.round + 1 >= v.rounds ? "See the result" : "Next round: swap places", onClick: () => ui.act({ type: "next" }) }),
    ]));
  } else if (myTurn) {
    nodes.push(el("div", { className: "cbk-palette", role: "group", "aria-label": "Colours" }, Array.from({ length: v.colors }, (_, c) => el("button", {
      type: "button", className: "cbk-pal", "aria-label": COLORS[c][1], onClick: () => {
        const free = cur.findIndex((x) => x === null);
        if (free < 0) { toast("Tap a peg in the row to take it out first."); return; }
        if (!v.repeats && cur.includes(c)) { toast("Each colour can only be used once in this game."); return; }
        cur[free] = c; ui.redraw();
      },
    }, [peg(c)]))));
    const full = cur.every((x) => x !== null);
    const submit = v.phase === "set" ? { type: "code", code: cur.slice() } : { type: "guess", guess: cur.slice() };
    nodes.push(el("div", { className: "eu-bid-row" }, [
      el("button", { className: "btn ghost", type: "button", text: "Clear", disabled: cur.every((x) => x === null), onClick: () => { cur = Array(v.pegs).fill(null); ui.redraw(); } }),
      el("button", { className: "btn", type: "button", disabled: !full, text: v.phase === "set" ? (full ? "Lock in the code" : "Fill every peg") : (full ? "Guess" : "Fill every peg"), onClick: () => { cur = Array(v.pegs).fill(null); ui.act(submit); } }),
    ]));
  }
  return nodes;
}

function renderDone(ui) {
  const v = ui.view;
  const rows = C.standings(v).map((r) => ({ name: r.name, score: r.score }));
  return [
    el("div", { className: "panel center" }, [
      el("h2", { text: v.winner === null ? "A draw" : `${v.players[v.winner].name} wins!` }),
      el("p", { className: "muted", text: "The setter scores a point for each guess the breaker needed." }),
      podium(rows, "pts"),
      el("div", { className: "cbk-hist" }, v.history.map((h) => el("div", { className: "cbk-h" }, [
        el("span", { text: `Round ${h.round}: ${v.players[h.breaker].name} ${h.cracked ? `cracked it in ${h.guesses}` : "did not crack it"}` }),
        el("span", { className: "cbk-h-code" }, h.secret.map((c) => peg(c, "small"))),
      ]))),
    ]),
    ui.footer(),
  ];
}

export const start = makeGame({
  id: "codebreaker",
  engine: C,
  title: "Code Breaker",
  icon: () => icons.gem(),
  blurb: "Make a secret colour code, or crack your friend's from the black and white pins. A friend online, on one phone, or the computer.",
  localNames: [""],
  localMin: 1,
  options: [
    { key: "pegs", label: "Pegs in the code", choices: [[4, "4"], [5, "5"]] },
    { key: "colors", label: "Colours", choices: [[6, "6"], [7, "7"], [8, "8"]] },
    { key: "guesses", label: "Guesses", choices: [[8, "8"], [10, "10"], [12, "12"]] },
    { key: "rounds", label: "Rounds (you swap places each round)", choices: [[2, "2"], [4, "4"], [6, "6"]] },
    { key: "repeats", label: "Repeats", toggle: true, hint: "A colour can be used more than once" },
    { key: "youBreakFirst", label: "Who guesses first", toggle: true, hint: "You guess first (against the computer)" },
  ],
  rules: [
    "One player (the setter) makes a secret code of coloured pegs; the other (the breaker) tries to guess it.",
    "After each guess you get pins: a black pin for every peg that is the right colour in the right place, a white pin for every peg that is a right colour in the wrong place. The pins don't say which pegs they are for.",
    "The breaker has a limited number of guesses. Then you swap places for the next round.",
    "The setter scores a point for each guess the breaker used, and one more if the code was never cracked. After the last round, the player with more points wins.",
    "To guess: tap a colour to drop it in the next empty hole, tap a peg in the row to take it out, then tap Guess. To set the code, do the same and tap Lock in the code.",
    "Pass and play: when two people share a phone, the person guessing looks away while the other makes the code. Against the computer, it makes its own codes and cracks yours.",
  ],
  handoff: (v) => (v.phase === "set" ? { who: v.players[v.setter].name, key: `s${v.round}` } : v.phase === "guess" ? { who: v.players[1 - v.setter].name, key: `g${v.round}:${v.guesses.length}` } : null),
  render,
});
