// Gin Rummy: the screen. The rules live in js/engines/ginrummy.js (the same file the online server runs, and the computer player uses).
// Your hand is laid out for you in melds (runs and sets) with the leftover deadwood at the end and its total underneath.
import { el, toast } from "../ui.js";
import { icons } from "../icons.js";
import { makeGame, turnBanner, podium } from "../gamekit.js";
import * as G from "../engines/ginrummy.js";
import { cardFace, cardBack, cardRow, backStack } from "../pcards.js";
import { cardName, sortHand, rankOf } from "../engines/cards52.js";

let sel = null;
let selKey = "";

const dw = (cards) => G.deadwoodValue(cards);

const lr = (c) => (c[0] === "A" ? 1 : rankOf(c));
// a run in rank order (the ace low), a set in suit order
function orderMeld(m) {
  const set = m.every((c) => c[0] === m[0][0]);
  return m.slice().sort(set ? (a, b) => "SHDC".indexOf(a[1]) - "SHDC".indexOf(b[1]) : (a, b) => lr(a) - lr(b));
}

function groups(hand) {
  const arr = G.bestArrangement(hand);
  const out = arr.melds.map((m) => ({ cards: orderMeld(m), meld: true }));
  out.sort((a, b) => lr(a.cards[0]) - lr(b.cards[0]));
  if (arr.deadwood.length) out.push({ cards: sortHand(arr.deadwood), meld: false });
  return { list: out, arr };
}

function handRow(cards, make) {
  const row = cardRow(cards, make, "gin-row");
  return row;
}

function renderHand(ui, v, myTurn) {
  const hand = v.myHand || [];
  if (sel && !hand.includes(sel)) sel = null;
  const { list, arr } = groups(hand);
  const canPick = myTurn && v.phase === "discard";
  const node = el("div", { className: "gin-hand" }, [
    el("div", { className: "gin-groups" }, list.map((g) => el("div", { className: "gin-group" + (g.meld ? " meld" : " dead"), style: `flex: ${g.cards.length} 1 0` }, [
      handRow(g.cards, (c) => cardFace(c, {
        selected: sel === c,
        dim: false,
        marked: v.taken === c && myTurn,
        onTap: canPick ? () => { sel = sel === c ? null : c; ui.redraw(); } : null,
      })),
      el("div", { className: "gin-cap", text: g.meld ? (g.cards.every((c) => c[0] === g.cards[0][0]) ? "set" : "run") : "deadwood" }),
    ]))),
  ]);
  return { node, arr };
}

function pileButtons(ui, v, myTurn) {
  const canTake = myTurn && ((v.phase === "first") || (v.phase === "draw" && !v.mustStock));
  const canStock = myTurn && v.phase === "draw";
  const top = v.top;
  const stock = el("button", {
    type: "button", className: "gin-pile stock" + (canStock ? " live" : ""), disabled: !canStock, "aria-label": `Draw from the stock, ${v.stockCount} cards left`,
    onClick: () => ui.act({ type: "draw", from: "stock" }),
  }, [backStack(Math.min(6, v.stockCount)), el("span", { className: "gin-pile-cap", text: `Stock · ${v.stockCount}` })]);
  const pileCards = v.discard || [];
  const disc = el("button", {
    type: "button", className: "gin-pile disc" + (canTake ? " live" : ""), disabled: !canTake || !top, "aria-label": top ? `${v.phase === "first" ? "Take" : "Draw"} the ${cardName(top)} from the discard pile` : "The discard pile is empty",
    onClick: () => ui.act(v.phase === "first" ? { type: "take" } : { type: "draw", from: "discard" }),
  }, [
    el("div", { className: "gin-disc" }, pileCards.slice(-3).map((c, i, a) => { const n = cardFace(c, i === a.length - 1 ? {} : {}); n.style.setProperty("--k", String(a.length - 1 - i)); return n; })),
    el("span", { className: "gin-pile-cap", text: top ? "Discard pile" : "Empty" }),
  ]);
  return el("div", { className: "gin-piles" }, [stock, disc]);
}

function render(ui) {
  const v = ui.view;
  if (v.phase === "done") return renderDone(ui);
  const me = v.me >= 0 ? v.me : 0;
  const key = `${v.handNo}:${v.seq}`;
  if (key !== selKey) { selKey = key; sel = null; }
  if (v.phase === "scoring") return renderScoring(ui);

  const myTurn = v.me >= 0 && v.turn === me && ui.canAct;
  const other = 1 - me;
  let banner;
  const name = v.players[v.turn].name;
  if (v.phase === "first") banner = myTurn ? turnBanner(ui.hotseat ? `${name}: take the card?` : "Take the first card, or pass", true, v.offered === 0 ? "" : "The other player passed") : turnBanner(`${name} is deciding`, false);
  else if (v.phase === "draw") banner = myTurn ? turnBanner(ui.hotseat ? `${name}: draw a card` : "Draw a card", true, v.mustStock ? "Both passed the first card: draw from the stock" : "From the stock or the discard pile") : turnBanner(`${name}${v.players[v.turn].bot ? " is thinking" : "'s turn"}`, false);
  else banner = myTurn ? turnBanner("Discard a card", true, "Or knock if your deadwood is 10 or less") : turnBanner(`${name}${v.players[v.turn].bot ? " is thinking" : "'s turn"}`, false);

  const nodes = [banner];
  nodes.push(el("div", { className: "ct-teams gin-scores" }, [0, 1].map((i) => {
    const p = i === me ? me : other;
    return el("div", { className: "ct-team" + (p === me ? " mine" : "") + (v.turn === p ? " active" : "") }, [
      el("div", { className: "ct-team-names", text: v.players[p].name + (p === me && v.me >= 0 ? " (you)" : "") }),
      el("div", { className: "ct-team-n", text: String(v.scores[p]) }),
      el("div", { className: "ct-team-sub", text: `first to ${v.target} · ${v.handsWon[p]} hand${v.handsWon[p] === 1 ? "" : "s"} won` }),
    ]);
  })));

  const felt = el("div", { className: "ct-felt gin-felt" }, [
    el("div", { className: "gin-opp" }, [el("div", { className: "ct-seat t" + (v.turn === other ? " active" : "") }, [
      el("div", { className: "ct-name" }, [el("span", { text: v.players[other].name }), v.players[other].bot ? el("span", { className: "ct-bot", text: "computer" }) : null, el("span", { className: "ct-pscore", text: String(v.scores[other]) })]),
      backStack(v.counts[other]),
    ])]),
    pileButtons(ui, v, myTurn),
    el("div", { className: "gin-hint" }, [hintText(v, myTurn)]),
  ]);
  nodes.push(el("div", { className: "ct gin" }, [felt]));

  if (v.me >= 0) {
    const { node, arr } = renderHand(ui, v, myTurn);
    nodes.push(el("div", { className: "ct-hand gin-handwrap" }, [node]));
    nodes.push(actionBar(ui, v, myTurn, arr));
  } else nodes.push(el("p", { className: "muted center", text: "You are watching this table." }));
  return nodes;
}

function hintText(v, myTurn) {
  if (v.phase === "first" && myTurn) return el("span", { text: "Take the card to start your hand, or pass" });
  if (v.phase === "draw" && myTurn) return el("span", { text: "Tap the stock or the discard pile" });
  if (v.phase === "discard" && myTurn) return el("span", { text: sel ? `Discard the ${cardName(sel)}?` : "Tap the card you want to get rid of" });
  return el("span", { text: "" });
}

function actionBar(ui, v, myTurn, arr) {
  if (!myTurn) return el("div", { className: "ct-actions quiet" });
  if (v.phase === "first") return el("div", { className: "ct-actions" }, [el("button", { className: "btn ghost", type: "button", text: "Pass", onClick: () => ui.act({ type: "pass" }) })]);
  if (v.phase === "draw") return el("div", { className: "ct-actions quiet" });
  // discard phase: after throwing the selected card, what is left?
  const hand = v.myHand;
  const rest = sel ? hand.filter((c) => c !== sel) : null;
  const left = rest ? G.deadwoodOf(rest) : null;
  const canKnock = left !== null && left <= G.KNOCK_MAX;
  const blocked = sel && sel === v.taken;
  return el("div", { className: "gin-act" }, [
    el("div", { className: "gin-dw" + (canKnock ? " ok" : ""), text: sel ? `After discarding: ${left} deadwood${left === 0 ? " (gin!)" : canKnock ? " (you can knock)" : ""}` : `Your deadwood: ${arr.value}` }),
    el("div", { className: "eu-bid-row" }, [
      el("button", { className: "btn", type: "button", disabled: !sel || blocked, text: sel ? (blocked ? "You just took that card" : `Discard ${cardName(sel)}`) : "Pick a card to discard", onClick: () => { const c = sel; sel = null; ui.act({ type: "discard", card: c }); } }),
      canKnock && !blocked ? el("button", { className: "btn " + (left === 0 ? "" : "ghost") + " gin-knock", type: "button", text: left === 0 ? "Gin!" : "Knock", onClick: () => { const c = sel; sel = null; ui.act({ type: "knock", card: c }); } }) : null,
    ]),
  ]);
}

function laidSet(sh) { return new Set(sh.laid.map((l) => l.card)); }

function meldsView(melds, deadwood, laid) {
  return el("div", { className: "gin-show-hand" }, [
    ...melds.map(orderMeld).map((m) => el("div", { className: "gin-show-meld" }, m.map((c) => cardFace(c, { marked: laid && laid.has(c) })))),
    deadwood.length ? el("div", { className: "gin-show-meld dead" }, deadwood.map((c) => cardFace(c))) : null,
  ]);
}

function renderScoring(ui) {
  const v = ui.view;
  const sh = v.show;
  const me = v.me >= 0 ? v.me : 0;
  const nm = (i) => (i === v.me ? "You" : v.players[i].name);
  let title, text;
  if (sh.kind === "draw") { title = "A draw"; text = "The stock ran down to two cards and nobody went out. No score this hand."; }
  else if (sh.kind === "gin") { title = `${nm(sh.knocker)} went gin!`; text = `${sh.knocker === v.me ? "You score" : v.players[sh.knocker].name + " scores"} 25 plus ${sh.otherValue} for the other hand's deadwood: ${sh.delta[sh.knocker]}.`; }
  else if (sh.kind === "knock") { title = `${nm(sh.knocker)} knocked`; text = `${nm(sh.knocker)} had ${sh.knockerValue} in deadwood against ${sh.otherValue}${sh.laid.length ? ` (after laying off ${sh.laid.length} card${sh.laid.length === 1 ? "" : "s"})` : ""}: ${sh.delta[sh.knocker]} point${sh.delta[sh.knocker] === 1 ? "" : "s"}.`; }
  else { const o = 1 - sh.knocker; title = `${nm(o)} undercut!`; text = `${nm(sh.knocker)} knocked with ${sh.knockerValue}, but ${nm(o)} had only ${sh.otherValue}: the difference plus 25 is ${sh.delta[o]}.`; }
  const parts = [];
  if (sh.kind !== "draw") {
    const laid = laidSet(sh);
    parts.push(el("div", { className: "gin-show" }, [
      el("div", { className: "gk-label", text: `${nm(sh.knocker)}${sh.kind === "gin" ? " (gin)" : ""}: ${sh.knockerValue} deadwood` }),
      meldsView(sh.knockerMelds, sh.knockerDeadwood, laid),
      el("div", { className: "gk-label", style: "margin-top:12px;", text: `${nm(1 - sh.knocker)}: ${sh.otherValue} deadwood${sh.laid.length ? " (gold dots: laid off)" : ""}` }),
      meldsView(sh.otherMelds, sh.otherDeadwood),
    ]));
  }
  return [
    turnBanner(title, false, `Hand ${sh.hand}`),
    el("div", { className: "panel center hx-sum" }, [
      el("p", { className: "hx-moon", text: text }),
      ...parts,
      el("div", { className: "hx-rows", style: "margin-top:12px;" }, [0, 1].map((i) => el("div", { className: "hx-row" + (i === v.me ? " you" : "") }, [
        el("span", { className: "hx-rname", text: nm(i) }),
        el("span", { className: "hx-gain" + (sh.delta[i] > 0 ? " good" : ""), text: sh.delta[i] > 0 ? `+${sh.delta[i]}` : "0" }),
        el("span", { className: "hx-total", text: String(sh.scores[i]) }),
      ]))),
      el("p", { className: "muted", style: "margin:10px 0 0; font-size:0.85rem;", text: `First to ${v.target} wins.` }),
      el("button", { className: "btn", type: "button", style: "margin-top:12px;", text: "Next hand", onClick: () => ui.act({ type: "next" }) }),
    ]),
  ];
}

function renderDone(ui) {
  const v = ui.view;
  const rows = G.standings(v).map((r) => ({ name: r.name, score: r.score }));
  const sh = v.show;
  return [
    el("div", { className: "panel center" }, [
      el("h2", { text: `${v.players[v.winner].name} wins!` }),
      sh ? el("p", { className: "muted", text: sh.kind === "draw" ? "" : `The last hand: ${sh.kind === "gin" ? "gin" : sh.kind === "knock" ? "a knock" : "an undercut"}.` }) : null,
      podium(rows, "pts"),
    ]),
    ui.footer(),
  ];
}

export const start = makeGame({
  id: "ginrummy",
  engine: G,
  title: "Gin Rummy",
  icon: () => icons.cardfan(),
  blurb: "Make runs and sets, then knock before your friend does. Online, on one phone, or against the computer.",
  localNames: [""],
  localMin: 1,
  options: [{ key: "target", label: "Play to", choices: [[50, "50"], [100, "100"], [150, "150"]] }],
  rules: [
    "Two players, ten cards each. Make melds: sets (three or four cards of one rank) and runs (three or more in a row of one suit; the ace is low). Cards that are in no meld are deadwood.",
    "The player who didn't deal can take the first card from the pile, or pass; then the dealer can. If both pass, the first player draws from the stock.",
    "Each turn you draw one card, from the stock or the top of the discard pile, and then discard one. You can't throw back the card you just took from the pile.",
    "Your hand is laid out for you with its melds, and the deadwood is totalled underneath. Aces are 1, face cards are 10, the rest are worth their number.",
    "When your deadwood is 10 or less you can knock: pick the card to discard and tap Knock. If all your cards are in melds, it's Gin.",
    "After a knock the other player lays out their hand and may add spare cards to the knocker's melds (that is done for you). Knocker has less deadwood: they score the difference. Otherwise it's an undercut: the other player scores the difference plus 25. Gin scores 25 plus the other player's deadwood, with no adding on.",
    "If the stock is down to two cards and nobody has knocked, the hand is a draw. The first player to the target score wins.",
    "Pass and play: the phone asks you to hand it over before each turn. Against the computer there is no handing over.",
  ],
  handoff: (v) => (["first", "draw", "discard"].includes(v.phase) ? { who: v.players[v.turn].name, key: `${v.phase}:${v.handNo}:${v.seq}` } : null),
  render,
});
