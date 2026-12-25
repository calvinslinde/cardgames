// Euchre: the screen. The rules live in js/engines/euchre.js (the same file the online server runs, and the computer players use).
import { el, toast } from "../ui.js";
import { icons } from "../icons.js";
import { makeGame, turnBanner, podium } from "../gamekit.js";
import * as E from "../engines/euchre.js";
import { cardFace, cardBack, cardRow, suitSvg } from "../pcards.js";
import { seatBlock, trickArea, sweepTrick, clearSweeps, teamStrip, relPos } from "../cardtable.js";
import { changed, forget } from "../fx.js";
import { cardName, SUIT_NAMES, SUIT_SYMBOLS } from "../engines/cards52.js";

let sel = null;               // the card picked to play (or to discard)
let aloneSel = false;         // "go alone" toggled for the next order or call
let selKey = "";

const suitWord = (su) => SUIT_NAMES[su][0].toUpperCase() + SUIT_NAMES[su].slice(1);
function teamNames(v, team, me) {
  return [team, team + 2].map((i) => (i === me ? "You" : v.players[i].name)).sort((a, b) => (a === "You" ? -1 : b === "You" ? 1 : 0)).join(" & ");
}

// A card in the hand or on the table; the two bowers are labelled, because the left one looks like an ordinary jack.
function card(c, v, opts = {}) {
  const node = cardFace(c, opts);
  if (v.trump && c[0] === "J" && (c[1] === v.trump || c[1] === E.COLOR_MATE[v.trump])) {
    node.appendChild(el("span", { className: "pc-tag", text: c[1] === v.trump ? "right" : "left" }));
  }
  return node;
}

function teamSub(v, team) {
  if (v.phase !== "play" && v.phase !== "discard") return `first to ${v.target}`;
  const mine = team === E.teamOf(v.maker);
  return `${mine ? "makers" : "defending"} · took ${v.tricks[team] + v.tricks[team + 2]}`;
}

function centre(ui, v, me) {
  if (v.phase === "bid1") {
    const c = cardFace(v.up, { extra: "eu-up" });
    return el("div", { className: "eu-centre" }, [c, el("div", { className: "eu-cap", text: "Turned up" })]);
  }
  if (v.phase === "bid2") {
    return el("div", { className: "eu-centre" }, [cardBack({ extra: "eu-up" }), el("div", { className: "eu-cap", text: `${suitWord(v.up[1])} was turned down` })]);
  }
  if (v.phase === "discard") {
    return el("div", { className: "eu-centre" }, [v.up ? cardFace(v.up, { extra: "eu-up" }) : cardBack({ extra: "eu-up" }), el("div", { className: "eu-cap", text: `${v.players[v.dealer].name} picks it up` })]);
  }
  return trickArea(v.trick, me, `${v.handNo}:${v.trickNo}`);
}

function render(ui) {
  const v = ui.view;
  if (v.phase === "done") return renderDone(ui);
  const me = v.me >= 0 ? v.me : 0;
  const key = `${v.handNo}:${v.phase}`;
  if (key !== selKey) { selKey = key; sel = null; aloneSel = false; }
  if (v.phase === "scoring") return renderScoring(ui);

  if (changed("eu.trick", `${v.handNo}:${v.trickNo}`) && v.lastTrick && v.trickNo > 0) setTimeout(() => sweepTrick(v.lastTrick.cards, v.lastTrick.winner, me, 0), 0);

  const turnSeat = v.phase === "discard" ? v.dealer : v.turn;
  const myTurn = v.me >= 0 && turnSeat === me && ui.canAct;
  const hand = v.myHand || [];
  const sittingOut = v.sitting === me && v.me >= 0;
  const legal = v.phase === "play" && myTurn ? new Set(E.legalPlays(hand, v.trick, v.trump)) : null;

  let banner;
  const who = v.players[turnSeat].name;
  if (v.phase === "bid1") banner = myTurn ? turnBanner(ui.hotseat ? `${who}: order it up?` : "Order it up, or pass", true, me === v.dealer ? "Ordering it up means you pick it up" : `Trump would be ${SUIT_NAMES[v.up[1]]}`) : turnBanner(`${who} is deciding`, false);
  else if (v.phase === "bid2") banner = myTurn ? turnBanner(ui.hotseat ? `${who}: name trump` : "Name trump, or pass", true, v.stick && me === v.dealer ? "The dealer has to name a suit" : `Not ${SUIT_NAMES[v.up[1]]}`) : turnBanner(`${who} is deciding`, false);
  else if (v.phase === "discard") banner = myTurn ? turnBanner("Pick a card to discard", true, `You picked up the ${cardName(v.up)}`) : turnBanner(`${who} is discarding`, false);
  else if (sittingOut) banner = turnBanner("Your partner is going alone", false, "Sit this hand out");
  else if (myTurn) banner = turnBanner("Your turn", true);
  else banner = turnBanner(`${who}'s turn`, false);

  const myTeam = E.teamOf(me);
  const teams = [myTeam, 1 - myTeam].map((t) => ({ names: teamNames(v, t, v.me >= 0 ? me : -1), score: v.scores[t], sub: teamSub(v, t), mine: t === myTeam, active: ["bid1", "bid2", "play", "discard"].includes(v.phase) && E.teamOf(turnSeat) === t }));
  const nodes = [banner, teamStrip(teams)];

  const seat = (i) => {
    const chips = [];
    if (i === v.dealer) chips.push("dealer");
    if (v.maker === i) chips.push(v.alone ? "alone" : "maker");
    if (v.sitting === i) chips.push("sitting out");
    return seatBlock({ name: v.players[i].name, bot: v.players[i].bot, count: v.sitting === i ? 0 : v.counts[i], active: ["bid1", "bid2", "play", "discard"].includes(v.phase) && turnSeat === i, chips, pos: relPos(i, me), you: i === me, score: v.scores[E.teamOf(i)] });
  };
  const felt = el("div", { className: "ct-felt" }, [
    v.trump ? el("div", { className: "eu-trump", "aria-label": `Trump is ${SUIT_NAMES[v.trump]}` }, [
      el("span", { className: "eu-trump-suit " + (v.trump === "H" || v.trump === "D" ? "red" : "black") }, [suitSvg(v.trump)]),
      el("span", { className: "eu-trump-text", text: "trump" }),
    ]) : null,
    el("div", { className: "ct-pos t" }, [seat((me + 2) % 4)]),
    el("div", { className: "ct-pos l" }, [seat((me + 1) % 4)]),
    el("div", { className: "ct-pos r" }, [seat((me + 3) % 4)]),
    el("div", { className: "ct-mid" }, [centre(ui, v, me)]),
    el("div", { className: "ct-pos b" }, [el("div", { className: "ct-youline" }, [
      v.trump ? el("span", { className: "ct-hint on", text: `${v.players[v.maker].name} named ${SUIT_NAMES[v.trump]}${v.alone ? ", alone" : ""}` }) : el("span", { className: "ct-hint", text: `${v.players[v.dealer].name} dealt` }),
    ])]),
  ]);
  nodes.push(el("div", { className: "ct euchre" }, [felt]));

  if (v.me >= 0) {
    if (sel && !hand.includes(sel)) sel = null;
    const pick = (c) => {
      if (v.phase === "discard" && myTurn) { sel = sel === c ? null : c; ui.redraw(); return; }
      if (v.phase !== "play" || !myTurn) return;
      if (legal && !legal.has(c)) { toast(E.refusal(v, hand)); return; }
      if (sel === c) { sel = null; ui.act({ type: "play", card: c }); return; }
      sel = c; ui.redraw();
    };
    const canTap = myTurn && (v.phase === "play" || v.phase === "discard");
    nodes.push(el("div", { className: "ct-hand" }, [cardRow(hand, (c) => card(c, v, {
      selected: sel === c,
      dim: sittingOut || (legal ? !legal.has(c) : false),
      onTap: canTap ? () => pick(c) : null,
    }), "hand-row")]));
    nodes.push(actionBar(ui, v, myTurn));
  } else nodes.push(el("p", { className: "muted center", text: "You are watching this table." }));
  return nodes;
}

function aloneToggle(ui, v) {
  if (!v.aloneOk) return null;
  return el("button", { type: "button", className: "gk-toggle eu-alone" + (aloneSel ? " on" : ""), "aria-pressed": aloneSel ? "true" : "false", onClick: () => { aloneSel = !aloneSel; ui.redraw(); } }, [
    el("span", { className: "gk-knob" }), el("span", { className: "gk-toggle-text", text: "Go alone (your partner sits out)" }),
  ]);
}

function actionBar(ui, v, myTurn) {
  if (!myTurn) return el("div", { className: "ct-actions quiet" });
  if (v.phase === "bid1") {
    return el("div", { className: "eu-bid" }, [
      el("div", { className: "eu-bid-row" }, [
        el("button", { className: "btn", type: "button", text: v.me === v.dealer ? "Pick it up" : "Order it up", onClick: () => { const alone = aloneSel; aloneSel = false; ui.act({ type: "order", alone }); } }),
        el("button", { className: "btn ghost", type: "button", text: "Pass", onClick: () => ui.act({ type: "pass" }) }),
      ]),
      aloneToggle(ui, v),
    ]);
  }
  if (v.phase === "bid2") {
    const stuck = v.stick && v.me === v.dealer;
    return el("div", { className: "eu-bid" }, [
      el("div", { className: "eu-suits", role: "group", "aria-label": "Name trump" }, "SHDC".split("").map((su) => el("button", {
        type: "button", className: "eu-suit " + (su === "H" || su === "D" ? "red" : "black"), disabled: su === v.up[1], "aria-label": suitWord(su),
        onClick: () => { const alone = aloneSel; aloneSel = false; ui.act({ type: "call", suit: su, alone }); },
      }, [suitSvg(su), el("span", { text: suitWord(su) })]))),
      el("div", { className: "eu-bid-row" }, [
        el("button", { className: "btn ghost", type: "button", disabled: stuck, text: stuck ? "The dealer can't pass" : "Pass", onClick: () => ui.act({ type: "pass" }) }),
      ]),
      aloneToggle(ui, v),
    ]);
  }
  if (v.phase === "discard") {
    return el("div", { className: "ct-actions" }, [el("button", {
      className: "btn", type: "button", disabled: !sel, text: sel ? `Discard ${cardName(sel)}` : "Pick a card to discard",
      onClick: () => { if (sel) { const c = sel; sel = null; ui.act({ type: "discard", card: c }); } },
    })]);
  }
  return el("div", { className: "ct-actions" }, [el("button", {
    className: "btn", type: "button", disabled: !sel, text: sel ? `Play ${cardName(sel)}` : "Tap a card to play it",
    onClick: () => { if (sel) { const c = sel; sel = null; ui.act({ type: "play", card: c }); } },
  })]);
}

function renderScoring(ui) {
  clearSweeps();
  const v = ui.view;
  const sm = v.summary;
  const me = v.me >= 0 ? v.me : 0;
  const myTeam = E.teamOf(me);
  const maker = v.players[sm.maker].name;
  const nice = sm.note === "euchred" ? `${maker}'s side was euchred` : `${maker}'s side ${sm.note}`;
  const rows = [myTeam, 1 - myTeam].map((t) => el("div", { className: "hx-row" + (t === myTeam ? " you" : "") + (t === sm.team ? " lead" : "") }, [
    el("span", { className: "hx-rname", text: teamNames(v, t, v.me >= 0 ? me : -1) }),
    el("span", { className: "hx-gain" + (t === sm.team ? " good" : ""), text: t === sm.team ? `+${sm.points}` : "0" }),
    el("span", { className: "hx-total", text: String(sm.scores[t]) }),
  ]));
  return [
    turnBanner(`Hand ${sm.hand} is done`, false, `${suitWord(sm.trump)} was trump`),
    el("div", { className: "panel center hx-sum" }, [
      el("p", { className: "hx-moon", text: `${nice}${sm.alone ? " (alone)" : ""}.` }),
      el("div", { className: "hx-rows" }, rows),
      el("p", { className: "muted", style: "margin:10px 0 0; font-size:0.85rem;", text: `First to ${v.target} wins.` }),
      el("button", { className: "btn", type: "button", style: "margin-top:12px;", text: "Next hand", onClick: () => ui.act({ type: "next" }) }),
    ]),
  ];
}

function renderDone(ui) {
  const v = ui.view;
  clearSweeps();
  forget("eu.");
  const rows = E.standings(v).map((r) => ({ name: r.name, score: r.score }));
  return [
    el("div", { className: "panel center" }, [
      el("h2", { text: `${teamNames(v, v.winner, v.me).replace(" & ", " and ")} win!` }),
      podium(rows, "pts"),
    ]),
    ui.footer(),
  ];
}

export const start = makeGame({
  id: "euchre",
  engine: E,
  title: "Euchre",
  icon: () => icons.clubs(),
  blurb: "The trick-taking favourite with bowers and loners. Four players in two partnerships, with the computer in any empty seat.",
  localNames: [""],
  localMin: 1,
  options: [
    { key: "target", label: "Play to", choices: [[5, "5"], [10, "10"], [15, "15"]] },
    { key: "stick", label: "Dealer", toggle: true, hint: "Stick the dealer (must name trump)" },
    { key: "alone", label: "Going alone", toggle: true, hint: "Allow loner hands" },
  ],
  rules: [
    "Four players in two partnerships: you and the player across the table against the other two. The computer plays any empty seat. The deck is just the 9 through ace, five cards each, and one card is turned face up.",
    "Starting left of the dealer, each player either orders up the turned card's suit as trump or passes. If it is ordered up, the dealer picks it up and discards a card. If everyone passes, a second round lets each player name any other suit as trump. With \"stick the dealer\" on, the dealer must name one.",
    "Whoever names trump and their partner are the makers, and they need 3 of the 5 tricks.",
    "In trump, the jack is best (the right bower), and the other jack of the same colour is next (the left bower, and it counts as trump, not as its printed suit). Then ace, king, queen, 10, 9. In other suits, ace is high.",
    "Follow suit if you can. The highest trump wins a trick, otherwise the highest card of the suit led. The winner leads next.",
    "Scoring: makers take 3 or 4 tricks for 1 point, all 5 for 2 points. If the makers take fewer than 3, they are euchred and the other side scores 2.",
    "Going alone: the maker's partner sits out. Take all 5 tricks alone for 4 points (3 or 4 tricks still score 1).",
    "The first side to the target wins. Tap a card to lift it, tap it again (or the button) to play it; cards you can't play are dimmed. The right and left bowers are labelled on your cards.",
    "Pass and play: when more than one person shares the phone, it asks you to hand it over before each turn. With one person and computers, there is no handing over.",
  ],
  handoff: (v) => (["bid1", "bid2", "play", "discard"].includes(v.phase) ? { who: v.players[v.phase === "discard" ? v.dealer : v.turn].name, key: `${v.phase}:${v.handNo}:${v.trickNo}:${v.trick.length}:${v.turn}` } : null),
  render,
});
