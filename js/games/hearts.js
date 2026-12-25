// Hearts: the screen. The rules live in js/engines/hearts.js (the same file the online server runs, and the computer players use).
// Online, the server only ever sends you your own hand; the others show as stacks of card backs.
import { el, toast } from "../ui.js";
import { icons } from "../icons.js";
import { makeGame, turnBanner, podium } from "../gamekit.js";
import * as H from "../engines/hearts.js";
import { cardFace, cardRow } from "../pcards.js";
import { seatBlock, trickArea, sweepTrick, clearSweeps, scoreStrip, relPos } from "../cardtable.js";
import { changed, forget } from "../fx.js";
import { cardName } from "../engines/cards52.js";

let sel = [];                 // cards picked (up to three to pass; one to play)
let selKey = "";

const DIR_WORD = { left: "on your left", right: "on your right", across: "across the table" };

function handPoints(v, seat) { return v.taken[seat].reduce((a, c) => a + H.pointValue(c, v.jd), 0); }

function chipsFor(v, seat) {
  const hearts = v.taken[seat].filter((c) => c[1] === "H").length;
  const out = [];
  if (hearts) out.push(`♥ ${hearts}`);
  if (v.taken[seat].includes("QS")) out.push("Q♠");
  if (v.jd && v.taken[seat].includes("JD")) out.push("J♦");
  return out;
}

function render(ui) {
  const v = ui.view;
  if (v.phase === "done") return renderDone(ui);
  const me = v.me >= 0 ? v.me : 0;
  const key = `${v.handNo}:${v.phase === "scoring" ? "s" : "p"}:${v.passDir}`;
  if (key !== selKey) { selKey = key; sel = []; }
  if (v.phase === "scoring") return renderScoring(ui);

  // a finished trick rests where it was played, then goes to whoever took it
  if (changed("hx.trick", `${v.handNo}:${v.trickNo}`) && v.lastTrick && v.trickNo > 0) {
    const pts = v.lastTrick.cards.reduce((a, t) => a + H.pointValue(t.card, v.jd), 0);
    setTimeout(() => sweepTrick(v.lastTrick.cards, v.lastTrick.winner, me, pts), 0);
  }

  const myTurn = v.phase === "play" && v.turn === me && ui.canAct;
  const passing = v.phase === "pass";
  const iPassed = passing && v.me >= 0 && v.passed[me];
  const hand = v.myHand || [];
  const legal = myTurn ? new Set(H.legalPlays(hand, v.trick, { broken: v.broken, first: v.trickNo === 0 })) : null;
  const canPick = (passing && v.me >= 0 && !iPassed) || myTurn;

  // ── words above the table ──
  let banner;
  if (passing) {
    const to = v.players[(me + { left: 1, right: 3, across: 2 }[v.passDir]) % 4].name;
    banner = iPassed ? turnBanner("Waiting for the others to pass", false, `Passing three cards ${DIR_WORD[v.passDir]} to ${to}`)
      : turnBanner(ui.hotseat ? `${v.players[me].name}: pass three cards to ${to}` : `Pass three cards to ${to}`, true, `${DIR_WORD[v.passDir][0].toUpperCase() + DIR_WORD[v.passDir].slice(1)}. Pick three, then tap Pass.`);
  } else if (myTurn) {
    const first = v.trickNo === 0 && !v.trick.length;
    const dots = v.trickNo === 0 && v.myReceived.length ? "Gold dots mark the cards you were passed" : "";
    banner = turnBanner(first ? "You lead the two of clubs" : "Your turn", true, dots || (v.trick.length ? "" : (v.broken ? "" : "Hearts are not broken yet")));
  } else {
    banner = turnBanner(`${v.players[v.turn].name}'s turn`, false);
  }

  const subs = v.players.map((_, i) => `${handPoints(v, i) ? "this hand " + handPoints(v, i) : ""}`);
  const nodes = [banner, scoreStrip(v.players, v.scores, subs, v.phase === "play" ? v.turn : -1, v.me)];

  // ── the table ──
  const seat = (i) => {
    const pos = relPos(i, me);
    return seatBlock({ name: v.players[i].name, bot: v.players[i].bot, count: v.counts[i], active: v.phase === "play" && v.turn === i, chips: chipsFor(v, i), pos, you: i === me, score: v.scores[i] });
  };
  const felt = el("div", { className: "ct-felt" }, [
    el("div", { className: "ct-pos t" }, [seat((me + 2) % 4)]),
    el("div", { className: "ct-pos l" }, [seat((me + 1) % 4)]),
    el("div", { className: "ct-pos r" }, [seat((me + 3) % 4)]),
    el("div", { className: "ct-mid" }, [trickArea(v.trick, me, `${v.handNo}:${v.trickNo}`)]),
    el("div", { className: "ct-pos b" }, [
      el("div", { className: "ct-youline" }, [
        el("span", { className: "ct-hint" + (v.broken ? " on" : ""), "aria-label": v.broken ? "Hearts are broken" : "Hearts are not broken yet", text: v.broken ? "♥ broken" : "♡ not broken" }),
      ]),
    ]),
  ]);
  nodes.push(el("div", { className: "ct hearts" }, [felt]));

  // ── your hand ──
  if (v.me >= 0) {
    sel = sel.filter((c) => hand.includes(c));
    const row = cardRow(hand, (c) => cardFace(c, {
      selected: sel.includes(c) || (iPassed && (v.myPass || []).includes(c)),
      dim: legal ? !legal.has(c) : (iPassed ? !(v.myPass || []).includes(c) : false),
      marked: v.phase === "play" && v.myReceived.includes(c),
      onTap: () => tap(ui, v, c, canPick, legal),
    }), "hand-row");
    nodes.push(el("div", { className: "ct-hand" }, [row]));
    nodes.push(actionBar(ui, v, passing, iPassed, myTurn));
  } else {
    nodes.push(el("p", { className: "muted center", text: "You are watching this table." }));
  }
  return nodes;
}

function tap(ui, v, card, canPick, legal) {
  if (!canPick) return;
  if (v.phase === "pass") {
    if (sel.includes(card)) sel = sel.filter((c) => c !== card);
    else { sel = sel.concat(card); if (sel.length > 3) sel = sel.slice(sel.length - 3); }
    ui.redraw();
    return;
  }
  if (legal && !legal.has(card)) { toast(H.refusal(v, v.myHand)); return; }
  if (sel.length === 1 && sel[0] === card) { playIt(ui, card); return; }
  sel = [card];
  ui.redraw();
}

function playIt(ui, card) {
  sel = [];
  ui.act({ type: "play", card });
}

function actionBar(ui, v, passing, iPassed, myTurn) {
  if (passing && !iPassed) {
    const n = sel.length;
    return el("div", { className: "ct-actions" }, [el("button", {
      className: "btn", type: "button", disabled: n !== 3, text: n === 3 ? "Pass these three" : `Pick ${3 - n} more`,
      onClick: () => { const cards = sel.slice(); sel = []; ui.act({ type: "pass", cards }); },
    })]);
  }
  if (myTurn) {
    const one = sel.length === 1 ? sel[0] : null;
    return el("div", { className: "ct-actions" }, [el("button", {
      className: "btn", type: "button", disabled: !one, text: one ? `Play ${cardName(one).replace(" of ", " of ")}` : "Tap a card to play it",
      onClick: () => { if (one) playIt(ui, one); },
    })]);
  }
  return el("div", { className: "ct-actions quiet" }, [el("p", { className: "muted center", style: "margin:0;", text: passing ? "Your cards are on their way" : "" })]);
}

function lastTrickRow(v) {
  if (!v.lastTrick) return null;
  return el("div", { className: "hx-last" }, [
    el("div", { className: "gk-label", text: `The last trick, taken by ${v.players[v.lastTrick.winner].name}` }),
    el("div", { className: "hx-last-cards" }, v.lastTrick.cards.map((t) => el("div", { className: "hx-last-c" }, [cardFace(t.card), el("span", { text: v.players[t.seat].name })]))),
  ]);
}

function renderScoring(ui) {
  clearSweeps();
  const v = ui.view;
  const sm = v.summary;
  const me = v.me >= 0 ? v.me : -1;
  const rows = v.players.map((p, i) => ({ i, name: p.name, gain: sm.gain[i], total: v.scores[i] })).sort((a, b) => a.total - b.total);
  const lowest = Math.min(...v.scores);
  return [
    turnBanner(`Hand ${sm.hand} is done`, false, sm.moon !== null ? `${v.players[sm.moon].name} shot the moon!` : ""),
    el("div", { className: "panel center hx-sum" }, [
      sm.moon !== null ? el("p", { className: "hx-moon", text: `${v.players[sm.moon].name} took every heart and the queen of spades. Everyone else gets 26.` }) : null,
      lastTrickRow(v),
      el("div", { className: "hx-rows" }, rows.map((r) => el("div", { className: "hx-row" + (r.i === me ? " you" : "") + (r.total === lowest ? " lead" : "") }, [
        el("span", { className: "hx-rname", text: r.name + (r.i === me ? " (you)" : "") }),
        el("span", { className: "hx-gain" + (r.gain > 0 ? " bad" : r.gain < 0 ? " good" : ""), text: r.gain > 0 ? `+${r.gain}` : String(r.gain) }),
        el("span", { className: "hx-total", text: String(r.total) }),
      ]))),
      el("p", { className: "muted", style: "margin:10px 0 0; font-size:0.85rem;", text: `First to ${v.target} ends the game, lowest score wins.` }),
      el("button", { className: "btn", type: "button", style: "margin-top:12px;", text: "Next hand", onClick: () => ui.act({ type: "next" }) }),
    ]),
  ];
}

function renderDone(ui) {
  const v = ui.view;
  clearSweeps();
  forget("hx.");
  const rows = H.standings(v).map((r) => ({ name: r.name, score: r.score }));
  const sm = v.summary;
  return [
    el("div", { className: "panel center" }, [
      el("h2", { text: `${v.winner} wins!` }),
      sm && sm.moon !== null ? el("p", { className: "muted", text: `${v.players[sm.moon].name} shot the moon on the last hand.` }) : null,
      podium(rows, "pts"),
      lastTrickRow(v),
      el("p", { className: "muted", style: "margin:10px 0 0;", text: "Lowest score wins." }),
    ]),
    ui.footer(),
  ];
}

export const start = makeGame({
  id: "hearts",
  engine: H,
  title: "Hearts",
  icon: () => icons.hearts(),
  blurb: "Dodge the hearts and the queen of spades, or shoot the moon. Four players: friends online or on one phone, and the computer fills any empty seat.",
  localNames: [""],
  localMin: 1,
  namePlaceholder: (i) => `Player ${i + 1}`,
  options: [
    { key: "target", label: "Play to", choices: [[50, "50"], [100, "100"], [150, "150"]] },
    { key: "passing", label: "Passing", toggle: true, hint: "Pass three cards before each hand" },
    { key: "jd", label: "House rule", toggle: true, hint: "The jack of diamonds is worth -10" },
  ],
  rules: [
    "Four players, and the computer plays any empty seat. Everyone is dealt 13 cards. The goal is to take as few points as possible.",
    "Every heart is 1 point and the queen of spades is 13. A hand has 26 points in all. The lowest score wins when someone reaches the target.",
    "Each hand starts by passing three cards: to the left, then the right, then across the table, then no passing, and round again.",
    "Whoever holds the two of clubs leads it. Play goes clockwise, and you must follow the suit that was led if you can. The highest card of that suit takes the trick, and its winner leads next.",
    "Nobody may play a heart or the queen of spades on the very first trick, unless they have nothing else. Hearts can't be led until a heart has been played (the queen of spades counts too).",
    "Shoot the moon: if one player takes all 13 hearts and the queen of spades, they score 0 and everyone else gets 26.",
    "The jack of diamonds option makes that card worth -10 to whoever takes it.",
    "Tap a card to lift it, tap it again (or the button) to play it. Cards you can't play are dimmed. Gold dots mark the cards you were just passed.",
    "Pass and play: when more than one person shares the phone, it asks you to hand it over before each turn. With one person and computers, there is no handing over.",
  ],
  handoff: (v) => (v.phase === "pass" && v.me >= 0 && !v.passed[v.me] ? { who: v.players[v.me].name, key: `p${v.handNo}:${v.me}` } : v.phase === "play" ? { who: v.players[v.turn].name, key: `t${v.handNo}:${v.trickNo}:${v.trick.length}` } : null),
  render,
});
