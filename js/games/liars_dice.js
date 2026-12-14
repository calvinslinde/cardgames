// Liar's Dice: the screen. The rules live in js/engines/liars_dice.js (the same file the online server runs).
// Online, the server only ever sends you your own cup; everyone's dice are shown together only when someone calls Liar.
import { el } from "../ui.js";
import { icons } from "../icons.js";
import { makeGame, turnBanner, podium } from "../gamekit.js";
import * as L from "../engines/liars_dice.js";
import { dieButton, dieFace } from "../dice_ui.js";
import { changed } from "../fx.js";

let count = 1;
let face = 2;
let bidKey = "";
let freshNow = false;   // true on the first redraw after something happened (a bid, a reveal), so dice can animate in once

function defaults(v) {
  const fs = L.faces(v);
  if (!v.bid) return { count: 1, face: fs[0] };
  const higher = fs.find((f) => f > v.bid.face);
  return higher !== undefined ? { count: v.bid.count, face: higher } : { count: v.bid.count + 1, face: fs[0] };
}

function faceChip(f, label) {
  const s = el("span", { className: "ld-face" }, [dieFace(f)]);
  return label ? el("span", { className: "ld-inline" }, [label, s]) : s;
}

function playersStrip(v) {
  return el("div", { className: "ld-players" }, v.players.map((p, i) => el("div", { className: "ld-player" + (v.phase === "bid" && i === v.turn ? " active" : "") + (p.dice === 0 ? " out" : "") }, [
    el("div", { className: "ld-pname", text: p.name }),
    el("div", { className: "ld-pdice", "aria-label": `${p.dice} dice`, text: p.dice === 0 ? "out" : "●".repeat(p.dice) }),
  ])));
}

function render(ui) {
  const v = ui.view;
  freshNow = changed("ld.seq", `${v.round}:${v.seq}:${v.phase}`);
  if (v.phase === "done") return renderDone(ui);
  if (v.phase === "reveal") return renderReveal(ui);

  const mine = ui.canAct;
  const name = v.players[v.turn].name;
  const total = L.diceInPlay(v);
  if (bidKey !== `${v.round}:${v.seq}`) { bidKey = `${v.round}:${v.seq}`; ({ count, face } = defaults(v)); }

  const nodes = [
    turnBanner(mine && !ui.local ? "Your bid" : `${name}'s bid`, mine),
    playersStrip(v),
  ];

  nodes.push(el("div", { className: "panel center ld-bid" + (freshNow && v.bid ? " pop" : "") }, v.bid
    ? [el("div", { className: "muted", style: "font-size:0.75rem; text-transform:uppercase; letter-spacing:1px;", text: `${v.bid.by} bid` }),
       el("div", { className: "ld-bid-big" }, [el("span", { text: `${v.bid.count} ×` }), faceChip(v.bid.face)])]
    : [el("p", { className: "muted", style: "margin:0;", text: "No bid yet" })]));

  // my cup
  if (v.myCup && v.myCup.length) {
    nodes.push(el("div", { className: "panel center tray leather ld-cup" }, [
      el("div", { className: "gk-label cup-label", text: ui.local ? `${name}'s dice` : "Your dice" }),
      el("div", { className: "dice-row", style: "min-height:0; margin:4px 0 0;" }, v.myCup.map((d) => dieButton(d, { disabled: true, scoring: v.wild && d === 1 }))),
    ]));
  }

  if (mine) {
    const minCount = v.bid ? v.bid.count : 1;
    const ok = L.bidIsHigher(v.bid, count, face) && count >= 1 && count <= total && L.faces(v).includes(face);
    const stepper = el("div", { className: "ld-stepper" }, [
      el("button", { className: "btn ghost", type: "button", "aria-label": "One fewer", text: "−", disabled: count <= minCount, onClick: () => { count--; ui.redraw(); } }),
      el("div", { className: "ld-count", "aria-live": "polite", text: String(count) }),
      el("button", { className: "btn ghost", type: "button", "aria-label": "One more", text: "+", disabled: count >= total, onClick: () => { count++; ui.redraw(); } }),
    ]);
    const faces = el("div", { className: "ld-faces", role: "group", "aria-label": "Face to bid on" }, L.faces(v).map((f) => dieButton(f, {
      kept: f === face, onTap: () => { face = f; ui.redraw(); }, aria: `bid on ${f}s`,
    })));
    nodes.push(el("div", { className: "panel center" }, [
      stepper, faces,
      el("button", { className: "btn", type: "button", style: "margin-top:12px;", disabled: !ok, text: ok ? `Bid ${count} × ${face}${count === 1 ? "" : "s"}` : "Raise the bid", onClick: () => ui.act({ type: "bid", count, face }) }),
      v.bid ? el("button", { className: "btn error", type: "button", style: "margin-top:8px;", text: `Call Liar on ${v.bid.by}!`, onClick: () => ui.act({ type: "liar" }) }) : null,
    ]));
  } else {
    // the banner already says whose turn it is
  }
  return nodes;
}

function cupRow(entry, bid, wild, row) {
  const hits = (d) => d === bid.face || (wild && bid.face !== 1 && d === 1);
  const dice = entry.cup.map((d, i) => {
    const n = dieButton(d, { size: "small", disabled: true, hit: hits(d) });
    n.style.setProperty("--i", String(i));
    n.style.setProperty("--row", String(row));
    return n;
  });
  return el("div", { className: "ld-cup-row" }, [
    el("span", { className: "ld-cup-name", text: entry.name }),
    el("span", { className: "ld-cup-dice" }, dice.length ? dice : [el("span", { className: "muted", text: "out" })]),
  ]);
}

function renderReveal(ui) {
  const v = ui.view;
  const r = v.reveal;
  const nodes = [
    turnBanner("Cups up!", false),
    el("div", { className: "panel center" }, [
      el("p", { style: "margin:0 0 6px;", text: `${r.challenger} called ${r.bidder}'s bid:` }),
      el("div", { className: "ld-bid-big" }, [el("span", { text: `${r.bid.count} ×` }), faceChip(r.bid.face)]),
      el("div", { className: "ld-cups" + (freshNow ? " reveal" : "") }, r.cups.map((c, i) => cupRow(c, r.bid, v.wild, i))),
      el("h2", { className: r.bidWasTrue ? "ld-true" : "ld-false", text: r.bidWasTrue ? "The bid was good" : "Caught lying!" }),
      el("p", { className: "muted", text: `${r.counted} found, ${r.bid.count} bid` }),
      el("p", { style: "font-weight:700;", text: r.eliminated ? `${r.loser} loses their last die and is out!` : `${r.loser} loses a die.` }),
      el("button", { className: "btn", type: "button", text: "Next round", onClick: () => ui.act({ type: "next" }) }),
    ]),
  ];
  return nodes;
}

function renderDone(ui) {
  const v = ui.view;
  const rows = L.standings(v).map((r) => ({ name: r.name, score: r.score }));
  return [
    el("div", { className: "panel center" }, [
      el("h2", { text: `${v.winner} wins!` }),
      podium(rows, "dice left"),
    ]),
    ui.footer(),
  ];
}

export const start = makeGame({
  id: "liars_dice",
  engine: L,
  title: "Liar's Dice",
  icon: () => icons.dice(),
  blurb: "Bluff your way through. Bid on how many dice are on the table, and call Liar when you don't believe it. 2 to 8 players.",
  localNames: ["", "", ""],
  localMin: 2,
  options: [{ key: "wild", label: "House rule", toggle: true, hint: "Ones are wild (they count as any face)" }],
  rules: [
    "Everyone has five dice in a private cup. Look at yours, but keep them hidden.",
    "On your turn, bid how many dice of one face are on the whole table, for example \"four 5s\". Everyone's dice count, not just yours.",
    "Each bid must be higher than the last: more dice, or the same number of a higher face.",
    "Instead of bidding you can call Liar on the bid before yours. All cups are revealed. If there are at least as many as the bid, the challenger loses a die. If there are fewer, the bidder does.",
    "With wild ones on, a 1 counts as any face, so you bid on 2s through 6s. Turn it off to bid on any face with no wilds.",
    "Whoever lost a die opens the next round. Lose all your dice and you're out. The last player left wins.",
    "Pass and play: the phone asks you to hand it over before each turn so nobody sees your cup.",
  ],
  // Pass and play: the cup is secret, so the phone is handed over before every turn.
  handoff: (v) => (v.phase === "bid" ? { who: v.players[v.turn].name, key: `${v.round}:${v.seq}` } : null),
  render,
});
