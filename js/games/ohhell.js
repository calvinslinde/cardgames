// Oh Hell: the screen. The rules live in js/engines/ohhell.js (the same file the online server runs, and the computer players use).
import { el, toast } from "../ui.js";
import { icons } from "../icons.js";
import { makeGame, turnBanner, podium } from "../gamekit.js";
import * as O from "../engines/ohhell.js";
import { cardFace, cardRow, suitSvg } from "../pcards.js";
import { seatBlock, trickArea, sweepTrick, clearSweeps, scoreStrip, relPos } from "../cardtable.js";
import { changed, forget } from "../fx.js";
import { cardName, SUIT_NAMES } from "../engines/cards52.js";

let sel = null;
let bidSel = null;
let selKey = "";

function render(ui) {
  const v = ui.view;
  if (v.phase === "done") return renderDone(ui);
  const me = v.me >= 0 ? v.me : 0;
  const key = `${v.round}:${v.phase}`;
  if (key !== selKey) { selKey = key; sel = null; bidSel = null; }
  if (v.phase === "scoring") return renderScoring(ui);
  if (changed("oh.trick", `${v.round}:${v.trickNo}`) && v.lastTrick && v.trickNo > 0) setTimeout(() => sweepTrick(v.lastTrick.cards, v.lastTrick.winner, me, 0), 0);

  const bidding = v.phase === "bid";
  const myTurn = v.me >= 0 && v.turn === me && ui.canAct;
  const hand = v.myHand || [];
  const legal = !bidding && myTurn ? new Set(O.legalPlays(hand, v.trick)) : null;
  const roundNote = `Round ${v.round + 1} of ${v.plan.length} · ${v.k} card${v.k === 1 ? "" : "s"}`;

  let banner;
  if (bidding) banner = myTurn ? turnBanner(ui.hotseat ? `${v.players[me].name}: your bid` : "Your bid", true, `${roundNote}${v.forbidden !== null ? ` · you can't bid ${v.forbidden}` : ""}`) : turnBanner(`${v.players[v.turn].name} is bidding`, false, roundNote);
  else if (myTurn) banner = turnBanner("Your turn", true, roundNote);
  else banner = turnBanner(`${v.players[v.turn].name}'s turn`, false, roundNote);

  const subs = v.players.map((_, i) => (v.bids[i] === null ? "" : `bid ${v.bids[i]} · won ${v.tricks[i]}`));
  const nodes = [banner, scoreStrip(v.players, v.scores, subs, v.turn, v.me)];
  const seat = (i) => seatBlock({ name: v.players[i].name, bot: v.players[i].bot, count: v.counts[i], active: v.turn === i, chips: v.bids[i] === null ? [] : [`bid ${v.bids[i]}`, `won ${v.tricks[i]}`], pos: relPos(i, me), you: i === me, score: v.scores[i] });
  const felt = el("div", { className: "ct-felt" }, [
    el("div", { className: "eu-trump", "aria-label": `Trump is ${SUIT_NAMES[v.trump]}` }, [
      el("span", { className: "eu-trump-suit " + (v.trump === "H" || v.trump === "D" ? "red" : "black") }, [suitSvg(v.trump)]),
      el("span", { className: "eu-trump-text", text: "trump" }),
    ]),
    el("div", { className: "ct-pos t" }, [seat((me + 2) % 4)]),
    el("div", { className: "ct-pos l" }, [seat((me + 1) % 4)]),
    el("div", { className: "ct-pos r" }, [seat((me + 3) % 4)]),
    el("div", { className: "ct-mid" }, [bidding ? el("div", { className: "eu-centre" }, [cardFace(v.turnUp, { extra: "eu-up" }), el("div", { className: "eu-cap", text: "Turned up: trump is " + SUIT_NAMES[v.trump] })]) : trickArea(v.trick, me, `${v.round}:${v.trickNo}`)]),
    el("div", { className: "ct-pos b" }, [el("div", { className: "ct-youline" }, [el("span", { className: "ct-hint on", text: `${v.players[v.dealer].name} dealt` })])]),
  ]);
  nodes.push(el("div", { className: "ct ohhell" }, [felt]));
  if (v.me >= 0) {
    if (sel && !hand.includes(sel)) sel = null;
    nodes.push(el("div", { className: "ct-hand" }, [cardRow(hand, (c) => cardFace(c, { selected: sel === c, dim: legal ? !legal.has(c) : false, onTap: bidding || !myTurn ? null : () => tap(ui, v, c, legal) }), "hand-row")]));
    if (bidding && myTurn) {
      const nums = Array.from({ length: v.k + 1 }, (_, n) => n);
      nodes.push(el("div", { className: "sp-bid" }, [
        el("div", { className: "sp-bidgrid oh", role: "group", "aria-label": "Your bid" }, nums.map((n) => el("button", { type: "button", className: "sp-b" + (bidSel === n ? " on" : ""), disabled: n === v.forbidden, text: String(n), "aria-pressed": bidSel === n ? "true" : "false", onClick: () => { bidSel = n; ui.redraw(); } }))),
        el("button", { className: "btn", type: "button", disabled: bidSel === null, text: bidSel === null ? "Pick a bid" : `Bid ${bidSel}`, onClick: () => { const n = bidSel; bidSel = null; ui.act({ type: "bid", bid: n }); } }),
      ]));
    } else if (!bidding && myTurn) {
      nodes.push(el("div", { className: "ct-actions" }, [el("button", { className: "btn", type: "button", disabled: !sel, text: sel ? `Play ${cardName(sel)}` : "Tap a card to play it", onClick: () => { if (sel) { const c = sel; sel = null; ui.act({ type: "play", card: c }); } } })]));
    } else nodes.push(el("div", { className: "ct-actions quiet" }));
  } else nodes.push(el("p", { className: "muted center", text: "You are watching this table." }));
  return nodes;
}

function tap(ui, v, card, legal) {
  if (legal && !legal.has(card)) { toast(O.refusal(v, v.myHand)); return; }
  if (sel === card) { sel = null; ui.act({ type: "play", card }); return; }
  sel = card; ui.redraw();
}

function renderScoring(ui) {
  clearSweeps();
  const v = ui.view;
  const sm = v.summary;
  const rows = v.players.map((p, i) => ({ i, name: p.name, bid: sm.bids[i], took: sm.tricks[i], gain: sm.gain[i], total: sm.scores[i] })).sort((a, b) => b.total - a.total);
  return [
    turnBanner(`Round ${sm.round} is done`, false, `${sm.k} card${sm.k === 1 ? "" : "s"}`),
    el("div", { className: "panel center hx-sum" }, [
      el("div", { className: "hx-rows" }, rows.map((r) => el("div", { className: "oh-row" + (r.i === v.me ? " you" : "") + (r.gain > 0 ? " made" : "") }, [
        el("span", { className: "hx-rname", text: r.name + (r.i === v.me ? " (you)" : "") }),
        el("span", { className: "oh-bt", text: `bid ${r.bid}, won ${r.took}` }),
        el("span", { className: "hx-gain" + (r.gain > 0 ? " good" : ""), text: r.gain > 0 ? `+${r.gain}` : "0" }),
        el("span", { className: "hx-total", text: String(r.total) }),
      ]))),
      el("p", { className: "muted", style: "margin:10px 0 0; font-size:0.85rem;", text: `${v.plan.length - sm.round} round${v.plan.length - sm.round === 1 ? "" : "s"} to go. Exactly the bid scores 10 plus the bid.` }),
      el("button", { className: "btn", type: "button", style: "margin-top:12px;", text: "Next round", onClick: () => ui.act({ type: "next" }) }),
    ]),
  ];
}

function renderDone(ui) {
  const v = ui.view;
  clearSweeps(); forget("oh.");
  const rows = O.standings(v).map((r) => ({ name: r.name, score: r.score }));
  return [el("div", { className: "panel center" }, [el("h2", { text: `${v.players[v.winner].name} wins!` }), podium(rows, "pts")]), ui.footer()];
}

export const start = makeGame({
  id: "ohhell",
  engine: O,
  title: "Oh Hell",
  icon: () => icons.cardfan(),
  blurb: "Bid exactly how many tricks you'll win, then try to take exactly that many. Four players, and the computer fills any empty seat.",
  localNames: [""],
  localMin: 1,
  options: [{ key: "most", label: "Most cards dealt", choices: [[5, "5"], [7, "7"], [10, "10"]] }],
  rules: [
    "Four players (the computer plays any empty seat). The first round has one card each, then two, then three, up to the most you chose, and then back down to one.",
    "After the deal one more card is turned up: its suit is trump for the round.",
    "Starting left of the dealer, everyone bids how many tricks they will win. The dealer bids last, and may not make the bids add up to the number of tricks, so someone always has to miss.",
    "The player left of the dealer leads. Follow suit if you can; trump beats every other suit, and otherwise the highest card of the suit led wins the trick. Whoever wins a trick leads the next.",
    "Score exactly what you bid and you get 10 plus your bid. Miss it, by one trick or more, and you get nothing. Most points after the last round wins.",
    "Tap a card to lift it, tap it again (or the button) to play it. Cards you can't play are dimmed.",
    "Pass and play: when more than one person shares the phone, it asks you to hand it over before each turn. With one person and computers, there is no handing over.",
  ],
  handoff: (v) => (v.phase === "bid" || v.phase === "play" ? { who: v.players[v.turn].name, key: `${v.phase}:${v.round}:${v.trickNo}:${v.trick.length}:${v.turn}` } : null),
  render,
});
