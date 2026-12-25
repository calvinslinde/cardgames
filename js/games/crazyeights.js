// Crazy Eights: the screen. The rules live in js/engines/crazyeights.js (the same file the online server runs, and the computer players use).
// A felt table with the stock and the pile in the middle, everyone's card count along the top, your hand underneath. Tap a card (twice, or tap the
// button) to play it; an eight asks which suit you want next. When nothing fits, tap the stock.
import { el, toast } from "../ui.js";
import { icons } from "../icons.js";
import { makeGame, turnBanner, podium } from "../gamekit.js";
import * as C from "../engines/crazyeights.js";
import { cardFace, cardRow, backStack, suitSvg } from "../pcards.js";
import { changed } from "../fx.js";
import { cardName, rankLabel, SUIT_NAMES, SUIT_SYMBOLS, SUITS } from "../engines/cards52.js";

let sel = null;
let selKey = "";

const red = (suit) => suit === "H" || suit === "D";
const nice = (c) => `${rankLabel(c)}${SUIT_SYMBOLS[c[1]]}`;

function lastLine(v) {
  const l = v.last;
  if (!l) return "";
  const name = v.players[l.seat].name;
  if (l.pass) return `${name} had nothing to play or draw`;
  if (l.draw !== undefined) return `${name} drew ${l.draw} card${l.draw === 1 ? "" : "s"}${l.passed ? " and passed" : ""}`;
  let t = `${name} played ${nice(l.card)}`;
  if (l.card[0] === "8") t += `: ${SUIT_NAMES[l.suit]} next`;
  if (l.skip !== undefined) t += `, ${v.players[l.skip].name} is skipped`;
  if (l.reverse) t += ", direction reversed";
  if (l.penalty) t += `, ${v.players[l.penalty.seat].name} draws ${l.penalty.n}`;
  return t;
}

function render(ui) {
  const v = ui.view;
  if (v.phase === "done") return renderDone(ui);
  const me = v.me >= 0 ? v.me : 0;
  const key = `${v.round}:${v.seq}`;
  if (key !== selKey) { selKey = key; sel = null; }
  if (v.phase === "scoring") return renderScoring(ui);

  const myTurn = v.me >= 0 && v.turn === me && ui.canAct;
  const hand = v.myHand || [];
  const legal = myTurn ? new Set(C.legalPlays(hand, v.top, v.suit)) : null;
  const mustDraw = myTurn && !legal.size;
  const drawable = v.stockCount > 0 || v.pileCount > 1;
  if (sel && !hand.includes(sel)) sel = null;

  let banner;
  if (myTurn) banner = turnBanner(ui.hotseat ? `${v.players[me].name}'s turn` : "Your turn", true, mustDraw ? (drawable ? "Nothing fits: draw" : "Nothing fits") : `Match the ${SUIT_NAMES[v.suit].replace(/s$/, "")} or the ${rankLabel(v.top)}, or play an eight`);
  else banner = turnBanner(`${v.players[v.turn].name}${v.players[v.turn].bot ? " is thinking" : "'s turn"}`, false, lastLine(v));
  const nodes = [banner];

  nodes.push(el("div", { className: "ce-opps" }, v.players.map((p, i) => el("div", { className: "ce-opp" + (v.turn === i ? " active" : "") + (i === v.me ? " you" : "") }, [
    el("div", { className: "ce-opp-top" }, [
      el("span", { className: "ce-opp-name", text: p.name + (i === v.me ? " (you)" : "") }),
      p.bot ? el("span", { className: "gk-cpu-tag", text: "computer" }) : null,
      el("span", { className: "ce-opp-score", text: String(v.scores[i]) }),
    ]),
    i === v.me && v.me >= 0 ? el("div", { className: "ce-opp-cards", text: `${v.counts[i]} card${v.counts[i] === 1 ? "" : "s"}` }) : el("div", { className: "ce-opp-cards", "aria-label": `${v.counts[i]} cards` }, [backStack(Math.min(v.counts[i], 8)), el("b", { text: String(v.counts[i]) })]),
  ]))));

  const fresh = changed("ce.top", `${v.round}:${v.pileCount}:${v.top}`);
  const stock = el("button", { type: "button", className: "ce-stock" + (mustDraw && drawable ? " live" : ""), disabled: !(mustDraw && drawable), "aria-label": `Stock, ${v.stockCount} cards${mustDraw && drawable ? ": tap to draw" : ""}`, onClick: () => ui.act({ type: "draw" }) }, [
    v.stockCount > 0 ? backStack(Math.min(4, v.stockCount), "ce-stockstack") : el("span", { className: "ce-emptystock", text: v.pileCount > 1 ? "Pile will be reshuffled" : "Empty" }),
    el("span", { className: "ce-cap", text: v.stockCount > 0 ? `Stock ${v.stockCount}${mustDraw && drawable ? " · tap to draw" : ""}` : (mustDraw && drawable ? "Tap to draw" : "Stock") }),
  ]);
  const pile = el("div", { className: "ce-pile" }, [
    cardFace(v.top, { fresh, extra: "ce-top" }),
    el("div", { className: "ce-suit " + (red(v.suit) ? "red" : "black"), "aria-label": `${SUIT_NAMES[v.suit]} to match` }, [el("span", { className: "ce-suit-i" }, [suitSvg(v.suit)]), el("span", { className: "ce-suit-t", text: "match" })]),
  ]);
  const dirNote = v.twists ? el("div", { className: "ce-dir", text: v.dir === 1 ? "Play goes clockwise ↻" : "Play goes counter-clockwise ↺" }) : null;
  nodes.push(el("div", { className: "ce-table" }, [el("div", { className: "ce-felt" }, [stock, pile]), dirNote]));

  if (v.me >= 0) {
    nodes.push(el("div", { className: "ct-hand" }, [cardRow(hand, (c) => cardFace(c, { selected: sel === c, dim: legal ? !legal.has(c) : false, onTap: myTurn ? () => tap(ui, v, c, legal) : null }), "hand-row")]));
    if (myTurn) {
      if (sel && sel[0] === "8") {
        nodes.push(el("div", { className: "ce-suitpick" }, [
          el("div", { className: "ce-suitpick-t", text: "Eight: which suit next?" }),
          el("div", { className: "ce-suitgrid", role: "group", "aria-label": "Pick the suit" }, [...SUITS].map((x) => el("button", { type: "button", className: "btn ce-suitbtn " + (red(x) ? "red" : "black"), "aria-label": SUIT_NAMES[x], onClick: () => { const c = sel; sel = null; ui.act({ type: "play", card: c, suit: x }); } }, [el("span", { className: "ce-sb-i" }, [suitSvg(x)]), el("span", { text: SUIT_NAMES[x][0].toUpperCase() + SUIT_NAMES[x].slice(1) })]))),
        ]));
      } else {
        const label = mustDraw ? (drawable ? "Draw a card" : "Nothing to play") : sel ? `Play ${cardName(sel)}` : "Tap a card to play it";
        nodes.push(el("div", { className: "ct-actions" }, [el("button", { className: "btn", type: "button", disabled: mustDraw ? !drawable : !sel, text: label, onClick: () => { if (mustDraw) ui.act({ type: "draw" }); else if (sel) { const c = sel; sel = null; ui.act({ type: "play", card: c }); } } })]));
      }
    } else nodes.push(el("div", { className: "ct-actions quiet" }));
  } else nodes.push(el("p", { className: "muted center", text: "You are watching this table." }));
  return nodes;
}

function tap(ui, v, card, legal) {
  if (legal && !legal.has(card)) { toast(C.refusal(v, card)); return; }
  if (sel === card && card[0] !== "8") { sel = null; ui.act({ type: "play", card }); return; }
  sel = card; ui.redraw();
}

function renderScoring(ui) {
  const v = ui.view;
  const sm = v.summary;
  const rows = v.players.map((p, i) => ({ i, name: p.name, left: v.hands[i], total: sm.totals[i] })).sort((a, b) => a.total - b.total);
  return [
    turnBanner(sm.winner === null ? "Nobody wins the round" : `${v.players[sm.winner].name} wins the round`, sm.winner === v.me, sm.blocked ? "Blocked: the lowest hand wins" : "Out of cards!"),
    el("div", { className: "panel center hx-sum" }, [
      sm.winner !== null ? el("p", { className: "hx-moon", text: `${v.players[sm.winner].name} scores ${sm.gain}.` }) : el("p", { className: "hx-moon", text: "The lowest hands were level: no score." }),
      el("div", { className: "ce-left" }, rows.map((r) => el("div", { className: "ce-left-row" + (r.i === sm.winner ? " win" : "") }, [
        el("span", { className: "ce-left-name", text: r.name + (r.i === v.me ? " (you)" : "") }),
        el("span", { className: "ce-left-cards" }, r.left.length ? r.left.map((c) => cardFace(c, { extra: "ce-small" })) : [el("em", { text: "out" })]),
        el("b", { text: String(r.total) }),
      ]))),
      el("div", { className: "hx-rows", style: "margin-top:12px;" }, v.players.map((p, i) => el("div", { className: "hx-row" + (i === v.me ? " you" : "") }, [
        el("span", { className: "hx-rname", text: p.name }),
        el("span", { className: "hx-gain" + (sm.winner === i ? " good" : ""), text: sm.winner === i ? `+${sm.gain}` : "0" }),
        el("span", { className: "hx-total", text: String(sm.scores[i]) }),
      ]))),
      el("p", { className: "muted", style: "margin:10px 0 0; font-size:0.85rem;", text: v.target ? `First to ${v.target} wins the game.` : "One hand decides it." }),
      el("button", { className: "btn", type: "button", style: "margin-top:12px;", text: "Next round", onClick: () => ui.act({ type: "next" }) }),
    ]),
  ];
}

function renderDone(ui) {
  const v = ui.view;
  const rows = C.standings(v).map((r) => ({ name: r.name, score: r.score }));
  return [el("div", { className: "panel center" }, [el("h2", { text: `${v.players[v.winner].name} wins!` }), podium(rows, "pts")]), ui.footer()];
}

export const start = makeGame({
  id: "crazyeights",
  engine: C,
  title: "Crazy Eights",
  icon: () => icons.eights(),
  blurb: "Match the suit or the number and be first out; an eight is wild. Two to six players, online, on one phone, or against the computer.",
  localNames: [""],
  localMin: 1,
  options: [
    { key: "target", label: "Play to", choices: [[100, "100"], [200, "200"], [0, "One hand"]] },
    { key: "draw", label: "When stuck", choices: [["until", "Draw until it fits"], ["three", "Up to three"], ["one", "One card"]] },
    { key: "twists", label: "Twists", toggle: true, hint: "Queen skips, ace reverses, two makes the next player draw two" },
  ],
  rules: [
    "Two to six players. Everyone is dealt seven cards (two players) or five, and one card is turned up to start the pile.",
    "On your turn, play a card that matches the suit or the number of the top card. An eight is wild: play it any time and name the suit that comes next.",
    "Tap a card to lift it, tap it again (or the button) to play it. Cards that don't fit are dimmed. When you have no card that fits, tap the stock to draw: by default you draw until one fits (you can choose up to three cards, or just one, before the game starts).",
    "If the stock runs out, the pile (except its top card) is shuffled to make a new one. If nobody can play at all, the round is blocked and the lowest hand wins.",
    "The first player out of cards wins the round and scores the points left in everyone else's hands: an eight is 50, a king, queen, jack or ten is 10, an ace is 1, the others are their number. First to the target (100 or 200) wins the game.",
    "Twists (optional): a queen skips the next player, an ace reverses the direction, and a two makes the next player draw two cards and lose their turn.",
    "Pass and play: when more than one person shares the phone, it asks you to hand it over before each turn. With one person and computers, there is no handing over.",
  ],
  handoff: (v) => (v.phase === "play" ? { who: v.players[v.turn].name, key: `t${v.round}:${v.seq}` } : null),
  render,
});
