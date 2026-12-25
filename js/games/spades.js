// Spades: the screen. The rules live in js/engines/spades.js (the same file the online server runs, and the computer players use).
import { el, toast } from "../ui.js";
import { icons } from "../icons.js";
import { makeGame, turnBanner, podium } from "../gamekit.js";
import * as S from "../engines/spades.js";
import { cardFace, cardRow } from "../pcards.js";
import { seatBlock, trickArea, sweepTrick, clearSweeps, teamStrip, relPos } from "../cardtable.js";
import { changed, forget } from "../fx.js";
import { cardName } from "../engines/cards52.js";

let sel = null;               // the card picked to play
let bidSel = null;            // the bid picked
let selKey = "";

const bidText = (n) => (n === 0 ? "Nil" : String(n));
function teamNames(v, team, me) {
  const seats = [team, team + 2];
  return seats.map((i) => (i === me ? "You" : v.players[i].name)).sort((a, b) => (a === "You" ? -1 : b === "You" ? 1 : 0)).join(" & ");
}
function teamSub(v, team) {
  const bids = [team, team + 2].map((i) => v.bids[i]);
  const parts = [];
  if (bids.every((b) => b !== null)) {
    const tot = [team, team + 2].reduce((a, i) => a + (v.bids[i] > 0 ? v.bids[i] : 0), 0);
    const nils = bids.filter((b) => b === 0).length;
    parts.push(`bid ${tot}${nils ? ` + ${nils} nil` : ""}`);
    parts.push(`took ${v.tricks[team] + v.tricks[team + 2]}`);
  }
  if (v.bags[team]) parts.push(`${v.bags[team]} bag${v.bags[team] === 1 ? "" : "s"}`);
  return parts.join(" · ");
}

function render(ui) {
  const v = ui.view;
  if (v.phase === "done") return renderDone(ui);
  const me = v.me >= 0 ? v.me : 0;
  const key = `${v.handNo}:${v.phase}`;
  if (key !== selKey) { selKey = key; sel = null; bidSel = null; }
  if (v.phase === "scoring") return renderScoring(ui);

  if (changed("sp.trick", `${v.handNo}:${v.trickNo}`) && v.lastTrick && v.trickNo > 0) setTimeout(() => sweepTrick(v.lastTrick.cards, v.lastTrick.winner, me, 0), 0);

  const bidding = v.phase === "bid";
  const myTurn = v.me >= 0 && v.turn === me && ui.canAct;
  const hand = v.myHand || [];
  const legal = !bidding && myTurn ? new Set(S.legalPlays(hand, v.trick, { broken: v.broken })) : null;

  let banner;
  if (bidding) banner = myTurn ? turnBanner(ui.hotseat ? `${v.players[me].name}: your bid` : "Your bid", true, partnerNote(v, me)) : turnBanner(`${v.players[v.turn].name} is bidding`, false);
  else if (myTurn) banner = turnBanner("Your turn", true, v.trick.length ? "" : (v.broken ? "" : "Spades are not broken yet"));
  else banner = turnBanner(`${v.players[v.turn].name}'s turn`, false);

  const myTeam = S.teamOf(me);
  const teams = [myTeam, 1 - myTeam].map((t) => ({ names: teamNames(v, t, v.me >= 0 ? me : -1), score: v.scores[t], sub: teamSub(v, t), mine: t === myTeam, active: (v.phase === "bid" || v.phase === "play") && S.teamOf(v.turn) === t }));
  const nodes = [banner, teamStrip(teams)];

  const seat = (i) => {
    const chips = [];
    if (v.bids[i] !== null) { chips.push(`bid ${bidText(v.bids[i])}`); if (!bidding) chips.push(`took ${v.tricks[i]}`); }
    return seatBlock({ name: v.players[i].name, bot: v.players[i].bot, count: v.counts[i], active: (bidding || v.phase === "play") && v.turn === i, chips, pos: relPos(i, me), you: i === me, score: v.scores[S.teamOf(i)] });
  };
  const felt = el("div", { className: "ct-felt" }, [
    el("div", { className: "ct-pos t" }, [seat((me + 2) % 4)]),
    el("div", { className: "ct-pos l" }, [seat((me + 1) % 4)]),
    el("div", { className: "ct-pos r" }, [seat((me + 3) % 4)]),
    el("div", { className: "ct-mid" }, [bidding ? el("div", { className: "sp-trump", "aria-label": "Spades are trump" }, [icons.spades(), el("span", { text: "Spades are trump" })]) : trickArea(v.trick, me, `${v.handNo}:${v.trickNo}`)]),
    el("div", { className: "ct-pos b" }, [el("div", { className: "ct-youline" }, [
      el("span", { className: "ct-hint" + (v.broken ? " on" : ""), text: v.broken ? "♠ broken" : "♤ not broken" }),
    ])]),
  ]);
  nodes.push(el("div", { className: "ct spades" }, [felt]));

  if (v.me >= 0) {
    if (sel && !hand.includes(sel)) sel = null;
    nodes.push(el("div", { className: "ct-hand" }, [cardRow(hand, (c) => cardFace(c, {
      selected: sel === c,
      dim: legal ? !legal.has(c) : false,
      onTap: bidding || !myTurn ? null : () => tap(ui, v, c, legal),
    }), "hand-row")]));
    nodes.push(bidding && myTurn ? bidBar(ui, v) : playBar(ui, myTurn));
  } else nodes.push(el("p", { className: "muted center", text: "You are watching this table." }));
  return nodes;
}

function partnerNote(v, me) {
  const p = v.bids[S.partnerOf(me)];
  return p === null ? "Your partner has not bid yet" : `Your partner bid ${bidText(p)}`;
}

function bidBar(ui, v) {
  const nums = [];
  for (let n = v.nil ? 0 : 1; n <= 13; n++) nums.push(n);
  return el("div", { className: "sp-bid" }, [
    el("div", { className: "sp-bidgrid", role: "group", "aria-label": "Your bid" }, nums.map((n) => el("button", {
      type: "button", className: "sp-b" + (bidSel === n ? " on" : "") + (n === 0 ? " nil" : ""), text: bidText(n), "aria-pressed": bidSel === n ? "true" : "false",
      onClick: () => { bidSel = n; ui.redraw(); },
    }))),
    el("button", { className: "btn", type: "button", disabled: bidSel === null, text: bidSel === null ? "Pick a bid" : bidSel === 0 ? "Bid Nil" : `Bid ${bidSel}`, onClick: () => { const n = bidSel; bidSel = null; ui.act({ type: "bid", bid: n }); } }),
  ]);
}

function playBar(ui, myTurn) {
  if (!myTurn) return el("div", { className: "ct-actions quiet" });
  return el("div", { className: "ct-actions" }, [el("button", {
    className: "btn", type: "button", disabled: !sel, text: sel ? `Play ${cardName(sel)}` : "Tap a card to play it",
    onClick: () => { if (sel) playIt(ui, sel); },
  })]);
}

function tap(ui, v, card, legal) {
  if (legal && !legal.has(card)) { toast(S.refusal(v, v.myHand)); return; }
  if (sel === card) { playIt(ui, card); return; }
  sel = card;
  ui.redraw();
}
function playIt(ui, card) { sel = null; ui.act({ type: "play", card }); }

function renderScoring(ui) {
  clearSweeps();
  const v = ui.view;
  const sm = v.summary;
  const me = v.me >= 0 ? v.me : 0;
  const myTeam = S.teamOf(me);
  const rows = [myTeam, 1 - myTeam].map((t) => {
    const seats = [t, t + 2];
    const detail = seats.map((i) => `${i === v.me ? "You" : v.players[i].name} bid ${bidText(sm.bids[i])}, took ${sm.tricks[i]}`).join(" · ");
    return el("div", { className: "sp-row" + (t === myTeam ? " you" : "") }, [
      el("div", { className: "sp-row-top" }, [
        el("span", { className: "hx-rname", text: teamNames(v, t, v.me >= 0 ? me : -1) }),
        el("span", { className: "hx-gain" + (sm.gain[t] < 0 ? " bad" : sm.gain[t] > 0 ? " good" : ""), text: sm.gain[t] > 0 ? `+${sm.gain[t]}` : String(sm.gain[t]) }),
        el("span", { className: "hx-total", text: String(sm.scores[t]) }),
      ]),
      el("div", { className: "sp-row-sub", text: detail }),
      sm.notes[t].length ? el("div", { className: "sp-row-sub", text: sm.notes[t].join(" · ") + (sm.bags[t] ? ` · ${sm.bags[t]} bag${sm.bags[t] === 1 ? "" : "s"} so far` : "") }) : null,
    ]);
  });
  return [
    turnBanner(`Hand ${sm.hand} is done`, false),
    el("div", { className: "panel center hx-sum" }, [
      el("div", { className: "hx-rows" }, rows),
      el("p", { className: "muted", style: "margin:10px 0 0; font-size:0.85rem;", text: `First to ${v.target} wins. Ten bags cost 100 points.` }),
      el("button", { className: "btn", type: "button", style: "margin-top:12px;", text: "Next hand", onClick: () => ui.act({ type: "next" }) }),
    ]),
  ];
}

function renderDone(ui) {
  const v = ui.view;
  clearSweeps();
  forget("sp.");
  const w = v.winner;
  const rows = S.standings(v).map((r) => ({ name: r.name, score: r.score }));
  const me = v.me;
  return [
    el("div", { className: "panel center" }, [
      el("h2", { text: `${teamNames(v, w, me).replace(" & ", " and ")} win!` }),
      podium(rows, "pts"),
    ]),
    ui.footer(),
  ];
}

export const start = makeGame({
  id: "spades",
  engine: S,
  title: "Spades",
  icon: () => icons.spades(),
  blurb: "Bid your tricks, partner across the table, and watch the bags. Four players: friends online or on one phone, with the computer in any empty seat.",
  localNames: [""],
  localMin: 1,
  options: [
    { key: "target", label: "Play to", choices: [[300, "300"], [500, "500"], [750, "750"]] },
    { key: "nil", label: "Bids", toggle: true, hint: "Allow Nil (bid to take no tricks)" },
  ],
  rules: [
    "Four players in two partnerships: you and the player across the table against the other two. The computer plays any empty seat.",
    "Spades are always trump. Everyone gets 13 cards, and a hand is 13 tricks.",
    "First you bid how many tricks you expect to win. Your partner's bid adds to yours, and together you try to take at least that many. A bid of Nil means you expect to take no tricks at all.",
    "The player after the dealer leads. Follow suit if you can; if not, play anything. A spade beats every other suit, and the highest card of the suit led wins otherwise. Spades can't be led until one has been played, unless that's all you hold.",
    "Scoring: make your bid and you get 10 points a trick bid, plus 1 point for each extra trick (a bag). Miss it and you lose 10 a trick. Every 10 bags cost you 100 points.",
    "A Nil that takes no tricks scores +100. If the Nil player takes any trick, it's -100, and those tricks count as bags.",
    "The first partnership to the target wins. A partnership that falls to -200 loses.",
    "Tap a card to lift it, tap it again (or the button) to play it. Cards you can't play are dimmed.",
    "Pass and play: when more than one person shares the phone, it asks you to hand it over before each turn. With one person and computers, there is no handing over.",
  ],
  handoff: (v) => (v.phase === "bid" || v.phase === "play" ? { who: v.players[v.turn].name, key: `${v.phase}:${v.handNo}:${v.trickNo}:${v.trick.length}:${v.turn}` } : null),
  render,
});
