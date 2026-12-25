// Cribbage: the screen. The rules and the counting live in js/engines/cribbage.js (the same file the online server runs).
// A wooden pegging board with two pegs each, the play laid out in a row with the running count, and the show counted out loud.
import { el, toast } from "../ui.js";
import { icons } from "../icons.js";
import { makeGame, turnBanner, podium } from "../gamekit.js";
import * as K from "../engines/cribbage.js";
import { cardFace, cardBack, cardRow, backStack } from "../pcards.js";
import { cardName } from "../engines/cards52.js";
import { reduced } from "../fx.js";

let sel = [];
let selKey = "";
const lastPeg = {};                  // where each peg was drawn last time, so a peg can slide to its new hole

// ── the board ──────────────────────────────────────────────────────────────────────────────────────────────────
const NS = "http://www.w3.org/2000/svg";
const S = (tag, attrs = {}, kids = []) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); for (const c of kids) n.appendChild(c); return n; };
const W = 360, H = 170, PAD = 22, DX = 7.55, GAP = 3.6, ROW0 = 22, ROWH = 52, LANE = 15;
const PEG = ["#d8483b", "#2fa968"];
function holeXY(n, lane) {                          // n: 0 (the start) to 121 (the game hole)
  if (n <= 0) return { x: 9, y: ROW0 + lane * LANE + 0 };
  const street = Math.min(2, Math.floor((n - 1) / 40));
  const i = n >= 121 ? 40 : (n - 1) % 40;
  const idx = street === 1 ? 39 - i : i;
  const x = PAD + idx * DX + Math.floor(idx / 5) * GAP;
  return { x: n >= 121 ? W - 12 : x, y: ROW0 + street * ROWH + lane * LANE };
}

function boardSvg(v) {
  const svg = S("svg", { viewBox: `0 0 ${W} ${H}`, class: "cb-svg", role: "img", "aria-label": `Cribbage board. ${v.players.map((p, i) => `${p.name} ${v.scores[i]}`).join(", ")}.` });
  const defs = S("defs", {}, [
    S("linearGradient", { id: "cbwood", x1: "0", y1: "0", x2: "1", y2: "1" }, [S("stop", { offset: "0", "stop-color": "#a06f3a" }), S("stop", { offset: "0.5", "stop-color": "#6e4421" }), S("stop", { offset: "1", "stop-color": "#8a5a2c" })]),
    S("radialGradient", { id: "cbhole", cx: "0.4", cy: "0.35", r: "0.8" }, [S("stop", { offset: "0", "stop-color": "#1a0d05" }), S("stop", { offset: "1", "stop-color": "#3a2010" })]),
    S("radialGradient", { id: "cbpeg0", cx: "0.35", cy: "0.3", r: "0.8" }, [S("stop", { offset: "0", "stop-color": "#ff9a8a" }), S("stop", { offset: "1", "stop-color": PEG[0] })]),
    S("radialGradient", { id: "cbpeg1", cx: "0.35", cy: "0.3", r: "0.8" }, [S("stop", { offset: "0", "stop-color": "#8df0b8" }), S("stop", { offset: "1", "stop-color": PEG[1] })]),
  ]);
  svg.appendChild(defs);
  svg.appendChild(S("rect", { x: 1, y: 1, width: W - 2, height: H - 2, rx: 14, fill: "url(#cbwood)", stroke: "#c9a24a", "stroke-width": 1.6 }));
  svg.appendChild(S("rect", { x: 5, y: 5, width: W - 10, height: H - 10, rx: 11, fill: "none", stroke: "rgba(0,0,0,0.35)", "stroke-width": 1 }));
  for (let street = 0; street < 3; street++) {            // a brass strip behind each street, so the lanes read as one track
    svg.appendChild(S("rect", { x: 14, y: ROW0 + street * ROWH - 9, width: W - 28, height: LANE + 18, rx: 8, fill: "rgba(0,0,0,0.22)" }));
  }
  for (let lane = 0; lane < 2; lane++) {
    for (let n = 0; n <= 121; n++) {
      if (n === 0) { svg.appendChild(S("circle", { cx: 9, cy: ROW0 + lane * LANE, r: 2.2, fill: "url(#cbhole)" })); continue; }
      const p = holeXY(n, lane);
      const mark = n % 10 === 0 || n === 121;
      svg.appendChild(S("circle", { cx: p.x, cy: p.y, r: mark ? 2.6 : 2.05, fill: "url(#cbhole)", stroke: mark ? "#c9a24a" : "none", "stroke-width": 0.7 }));
    }
  }
  for (const [mark, n] of [[30, 30], [60, 60], [90, 90]]) { const p = holeXY(n, 0); svg.appendChild(S("text", { x: p.x, y: p.y - 7, "text-anchor": "middle", "font-size": 6.5, fill: "rgba(255,230,180,0.7)", "font-family": "Fraunces, serif", "font-weight": 700 }, [document.createTextNode(String(mark))])); }
  // the pegs: the back peg at the old score, the front peg at the new one
  const pegs = [];
  for (let seat = 0; seat < 2; seat++) {
    for (const [kind, n] of [["back", v.back[seat]], ["front", v.scores[seat]]]) {
      const key = `${seat}${kind}`;
      const to = holeXY(n, seat);
      const from = lastPeg[key] || to;
      const g = S("g", { class: "cb-peg", style: `transform: translate(${from.x}px, ${from.y}px)` });
      g.appendChild(S("circle", { r: 3.9, fill: `url(#cbpeg${seat})`, stroke: "rgba(0,0,0,0.55)", "stroke-width": 0.8 }));
      g.appendChild(S("circle", { r: 1.2, cx: -1.1, cy: -1.2, fill: "rgba(255,255,255,0.7)" }));
      svg.appendChild(g);
      pegs.push([g, from, to, key]);
    }
  }
  setTimeout(() => {
    for (const [g, from, to, key] of pegs) {
      lastPeg[key] = to;
      if (from.x === to.x && from.y === to.y) continue;
      if (reduced()) { g.style.transform = `translate(${to.x}px, ${to.y}px)`; continue; }
      g.getBoundingClientRect();
      g.style.transition = "transform 0.7s cubic-bezier(0.3, 0.8, 0.3, 1)";
      g.style.transform = `translate(${to.x}px, ${to.y}px)`;
    }
  }, 30);
  return svg;
}

function scoreChips(v, me) {
  return el("div", { className: "cb-chips" }, [0, 1].map((i) => el("div", { className: "cb-chip" + (i === v.dealer ? " dealer" : "") + (v.phase === "play" && v.turn === i ? " active" : "") }, [
    el("span", { className: "cb-dot", style: `background:${PEG[i]}` }),
    el("span", { className: "cb-chip-name", text: v.players[i].name + (i === me && v.me >= 0 ? " (you)" : "") }),
    i === v.dealer ? el("span", { className: "cb-tag", text: "crib" }) : null,
    el("span", { className: "cb-chip-n", text: String(v.scores[i]) }),
  ])));
}

// ── the screens ────────────────────────────────────────────────────────────────────────────────────────────────
function render(ui) {
  const v = ui.view;
  if (v.phase === "done") return renderDone(ui);
  const me = v.me >= 0 ? v.me : 0;
  const other = 1 - me;
  const key = `${v.handNo}:${v.phase}`;
  if (key !== selKey) { selKey = key; sel = []; }
  if (v.phase === "show") return renderShow(ui);

  const myTurn = v.phase === "play" && v.me >= 0 && v.turn === me && ui.canAct;
  const hand = v.myHand || [];
  sel = sel.filter((c) => hand.includes(c));
  const discarding = v.phase === "discard" && v.me >= 0 && !v.gave[me];
  const nodes = [];

  let banner;
  if (v.phase === "discard") banner = discarding ? turnBanner(ui.hotseat ? `${v.players[me].name}: two cards for ${v.players[v.dealer].name}'s crib` : `Two cards for ${me === v.dealer ? "your" : v.players[v.dealer].name + "'s"} crib`, true, me === v.dealer ? "The crib is yours: keep it in mind" : "The crib is theirs") : turnBanner("Waiting for the crib", false);
  else if (myTurn) banner = turnBanner(ui.hotseat ? `${v.players[v.turn].name}'s turn` : "Your turn", true, v.count ? `The count is ${v.count}` : "Lead a card");
  else banner = turnBanner(`${v.players[v.turn].name}${v.players[v.turn].bot ? " is thinking" : "'s turn"}`, false, v.count ? `The count is ${v.count}` : "");
  nodes.push(banner);
  const left = [el("div", { className: "cb-boardwrap" }, [boardSvg(v)]), scoreChips(v, me)];
  const right = [];

  // the table: the other player's cards, the starter and the crib, the play, and the line saying what just scored
  const felt = el("div", { className: "ct-felt cb-felt" }, [
    el("div", { className: "cb-opp" }, [el("span", { className: "cb-opp-name", text: v.players[other].name }), v.phase === "play" ? backStack(v.counts[other]) : backStack(v.counts[other])]),
    el("div", { className: "cb-mid" }, [
      el("div", { className: "cb-deck" }, [
        v.starter ? cardFace(v.starter, { extra: "cb-starter" }) : cardBack({ extra: "cb-starter" }),
        el("span", { className: "cb-cap", text: v.starter ? "starter" : "to be cut" }),
      ]),
      el("div", { className: "cb-count" }, [el("div", { className: "cb-count-n", text: v.phase === "play" ? String(v.count) : "–" }), el("span", { className: "cb-cap", text: "count" })]),
      el("div", { className: "cb-crib" }, [backStack(Math.min(4, v.cribCount || 0)), el("span", { className: "cb-cap", text: `${v.players[v.dealer].name}'s crib` })]),
    ]),
    el("div", { className: "cb-laid" }, v.phase === "play" && v.stack.length ? [cardRow(v.stack.map((t) => t.card), (c, i) => { const t = v.stack[i]; return cardFace(c, { extra: "cb-laidcard" + (t.seat === me ? " mine" : "") }); }, "cb-laidrow")] : [el("span", { className: "cb-laid-empty", text: v.phase === "play" ? "Nothing on the table yet" : "" })]),
    el("div", { className: "cb-line" }, [lineText(v)]),
  ]);
  right.push(el("div", { className: "ct cribbage" }, [felt]));

  if (v.me >= 0) {
    const playable = myTurn ? new Set(hand.filter((c) => v.count + K.val(c) <= 31)) : null;
    right.push(el("div", { className: "ct-hand cb-hand" }, [cardRow(hand, (c) => cardFace(c, {
      selected: sel.includes(c),
      dim: playable ? !playable.has(c) : false,
      onTap: discarding || myTurn ? () => tap(ui, v, c, playable) : null,
    }), "hand-row")]));
    if (discarding) right.push(el("div", { className: "ct-actions" }, [el("button", { className: "btn", type: "button", disabled: sel.length !== 2, text: sel.length === 2 ? "Put these two in the crib" : `Pick ${2 - sel.length} more`, onClick: () => { const cards = sel.slice(); sel = []; ui.act({ type: "discard", cards }); } })]));
    else if (myTurn) right.push(el("div", { className: "ct-actions" }, [el("button", { className: "btn", type: "button", disabled: sel.length !== 1, text: sel.length === 1 ? `Play ${cardName(sel[0])}` : "Tap a card to play it", onClick: () => { if (sel.length === 1) { const c = sel[0]; sel = []; ui.act({ type: "play", card: c }); } } })]));
    else right.push(el("div", { className: "ct-actions quiet" }));
  } else right.push(el("p", { className: "muted center", text: "You are watching this table." }));
  nodes.push(el("div", { className: "cb-wrap" }, [el("div", { className: "cb-left" }, left), el("div", { className: "cb-right" }, right)]));
  return nodes;
}

function lineText(v) {
  if (v.phase === "discard") return el("span", { text: "Give two cards to the crib" });
  const l = v.last;
  if (!l) return el("span", { text: v.log && v.log.length ? `${v.players[v.log[v.log.length - 1].seat].name}: ${v.log[v.log.length - 1].why} for ${v.log[v.log.length - 1].points}` : "" });
  const who = v.players[l.seat].name;
  const what = l.items.length ? l.items.map((i) => i.label).join(" and ") : "";
  const goLine = v.said && (v.said[0] || v.said[1]) ? ` ${v.players[v.said[0] ? 0 : 1].name} says go.` : "";
  const lastLog = v.log && v.log.length ? v.log[v.log.length - 1] : null;
  const bonus = lastLog && (lastLog.why === "go" || lastLog.why === "last card") && lastLog.seat !== undefined && !l.items.some((i) => lastLog.why === i.label) ? ` ${v.players[lastLog.seat].name} scores ${lastLog.points} for ${lastLog.why}.` : "";
  return el("span", { text: `${who} played ${cardName(l.card)}${what ? `: ${what} for ${l.points}` : ""}.${goLine}${bonus}` });
}

function tap(ui, v, card, playable) {
  if (v.phase === "discard") {
    if (sel.includes(card)) sel = sel.filter((c) => c !== card); else sel = sel.concat(card).slice(-2);
    ui.redraw(); return;
  }
  if (playable && !playable.has(card)) { toast("That would take the count past 31."); return; }
  if (sel.length === 1 && sel[0] === card) { sel = []; ui.act({ type: "play", card }); return; }
  sel = [card]; ui.redraw();
}

function renderShow(ui) {
  const v = ui.view;
  const me = v.me >= 0 ? v.me : 0;
  const r = v.show.results[v.show.step];
  const who = v.players[r.who].name;
  const label = r.crib ? `${who}'s crib` : `${who}'s hand`;
  const nodes = [
    turnBanner(label, r.who === v.me, `${v.show.step + 1} of 3`),
    el("div", { className: "cb-wrap" }, [el("div", { className: "cb-left" }, [el("div", { className: "cb-boardwrap" }, [boardSvg(v)]), scoreChips(v, me)]), el("div", { className: "cb-right" }, [
    el("div", { className: "panel center hx-sum" }, [
      el("div", { className: "cb-showcards" }, [...r.cards.map((c) => cardFace(c, {})), el("span", { className: "cb-plus", text: "+" }), cardFace(v.starter, { extra: "cb-starter-s" })]),
      r.items.length
        ? el("div", { className: "cb-items" }, r.items.map((i) => el("div", { className: "cb-item" }, [el("span", { text: i.label }), el("b", { text: `+${i.points}` })])))
        : el("p", { className: "muted", text: "Nothing to count." }),
      el("div", { className: "cb-total", text: r.points === 0 ? "No points" : `${r.points} point${r.points === 1 ? "" : "s"} for ${who}` }),
      el("button", { className: "btn", type: "button", style: "margin-top:12px;", text: v.show.step < 2 ? "Count the next one" : "Deal the next hand", onClick: () => ui.act({ type: "next" }) }),
    ])])]),
  ];
  return nodes;
}

function renderDone(ui) {
  const v = ui.view;
  const rows = K.standings(v).map((r) => ({ name: r.name, score: r.score }));
  const skunk = v.scores[1 - v.winner] < 91 && v.target === 121;
  return [
    el("div", { className: "cb-boardwrap" }, [boardSvg(v)]),
    el("div", { className: "panel center" }, [
      el("h2", { text: `${v.players[v.winner].name} wins!` }),
      skunk ? el("p", { className: "muted", text: `${v.players[1 - v.winner].name} was skunked: not past 90.` }) : null,
      podium(rows, "pts"),
    ]),
    ui.footer(),
  ];
}

export const start = makeGame({
  id: "cribbage",
  engine: K,
  title: "Cribbage",
  icon: () => icons.pegboard(),
  blurb: "Fifteens, pairs and runs on a wooden pegging board. Online, on one phone, or against the computer.",
  localNames: [""],
  localMin: 1,
  options: [{ key: "target", label: "Play to", choices: [[61, "61 (short)"], [121, "121"]] }],
  rules: [
    "Two players race round the board to 121 (or 61 for a short game). Everyone gets six cards and puts two into the crib, which counts for the dealer.",
    "A starter card is cut. If it is a jack, the dealer scores 2.",
    "The play: starting with the player who didn't deal, take turns laying a card and calling the count (ace 1, face cards 10). The count can't pass 31. Score as you go: 15 or 31 for 2; a pair 2, three of a kind 6, four of a kind 12; a run of three or more in the cards just laid (any order) is its length; 1 for a go or for the last card.",
    "If you can't play without passing 31, you say go (the game does that for you), and the other player carries on. The one who played last gets 1, and the count starts again.",
    "The show: each hand of four cards plus the starter is counted, the non-dealer's first, then the dealer's, then the crib. Fifteens (any cards adding to 15) are 2 each, pairs 2 each, runs their length, four cards of a suit 4 (5 with the starter), and a jack of the starter's suit is 1 (nobs). A crib only counts a flush of five.",
    "The first to the end of the board wins, even in the middle of a count. The game counts every hand for you and shows how it adds up.",
    "Tap two cards for the crib and press the button. To play, tap a card to lift it and tap it again (or the button). Cards that would pass 31 are dimmed.",
    "Pass and play: the phone asks you to hand it over before each choice. Against the computer there is no handing over.",
  ],
  handoff: (v) => (v.phase === "discard" && v.me >= 0 && !v.gave[v.me] ? { who: v.players[v.me].name, key: `d${v.handNo}:${v.me}` } : v.phase === "play" ? { who: v.players[v.turn].name, key: `p${v.handNo}:${v.stack.length}:${v.turn}:${v.seq}` } : null),
  render,
});
