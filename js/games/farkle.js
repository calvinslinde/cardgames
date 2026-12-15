// Farkle: the screen. The rules live in js/engines/farkle.js (the same file the online server runs).
// Tap the dice that score to set them aside, then roll the rest or bank. You can't roll without setting a scoring
// die aside, and you can't bank dice that don't score, so the old "free re-roll" and "lost held dice" slips are gone.
import { el, toast } from "../ui.js";
import { icons } from "../icons.js";
import { makeGame, turnBanner, podium } from "../gamekit.js";
import * as F from "../engines/farkle.js";
import { dieButton, RollAnimator, rollTotalMs } from "../dice_ui.js";
import { changed, countUp, forget } from "../fx.js";

const anim = new RollAnimator();
let pick = [];            // dice on the table (by position) the player has tapped to set aside
let pickKey = "";
let lastEvent = -1;
let lastSeq = -1;
let points = "";          // real-dice mode: the turn's points typed in
let fxNow = null;         // the event to play an effect for on this redraw (a bank, a farkle)
let hold = null;          // { ev, until, tumble } while the table is still looking at the roll that went wrong (or the bank that just happened)
let holdTimer = null;

function resetUi() {
  pick = []; pickKey = ""; lastEvent = -1; points = ""; fxNow = null; anim.stop(); anim.seq = null;
  hold = null; clearTimeout(holdTimer);
  forget("fk.total.");                         // a new game starts every score from zero, not from the last game's total
}

const fmt = (n) => Math.round(Number(n)).toLocaleString("en-US");

function announce(ui, v) {
  const ev = v.event;
  if (!ev) { lastEvent = 0; return null; }
  let fresh = null;
  if (lastEvent >= 0 && ev.seq > lastEvent) {
    fresh = ev;
    const me = !ui.local && ev.by === ui.me;
    if (ev.type === "farkle") toast(`💥 ${me ? "You" : ev.by} farkled${ev.lost ? ` and lost ${fmt(ev.lost)}` : ""}!`);
    else if (ev.type === "bank") { if (!me) toast(`${ev.by} banked ${fmt(ev.score)}`); }
    else if (ev.type === "final") toast(`${ev.by} passed ${fmt(F.TARGET)}! Everyone else gets one last turn.`);
    else if (ev.type === "hot") toast("🔥 Hot dice! Roll all six again.");
  }
  lastEvent = ev.seq;
  return fresh;
}

// A bad roll (or a bank) stays on the table for a moment before the next player's turn replaces it, so everyone sees what happened.
const HOLD_FARKLE_MS = 1700, HOLD_BANK_MS = 1500;
function startHold(ui, v, ev) {
  const tumble = ev.type === "farkle" && !v.physical && ev.dice && ev.dice.length > 0;
  const ms = (ev.type === "farkle" ? HOLD_FARKLE_MS : HOLD_BANK_MS) + (tumble ? rollTotalMs(ev.dice.length) : 0);
  hold = { ev, until: Date.now() + ms, tumble };
  anim.fresh(v.rollSeq);
  if (tumble) anim.begin(rollTotalMs(ev.dice.length));
  clearTimeout(holdTimer);
  holdTimer = setTimeout(() => { hold = null; ui.redraw(); }, ms + 30);
}

// The roll that went wrong, tumbling and then lying there with a verdict; or the bank that just happened.
function holdView(ui, v) {
  const ev = hold.ev;
  const bust = ev.type === "farkle";
  const nodes = [turnBanner(bust ? `${ev.by} farkled!` : `${ev.by} banked ${fmt(ev.score)}`, false)];
  const panel = el("div", { className: `panel center tray fk-panel fk-hold ${bust ? "bust" : "bank"}` });
  if (ev.set && ev.set.length) {
    panel.appendChild(el("div", { className: "fk-locked" }, [
      el("span", { className: "fk-locked-label", text: bust ? `Set aside ${fmt(ev.lost)}: lost` : `Set aside ${fmt(ev.pot)}` }),
      el("span", { className: "fk-mini" }, ev.set.map((d) => dieButton(d, { size: "small", set: true, disabled: true }))),
    ]));
  }
  const dice = ev.dice || [];
  if (dice.length) {
    const row = el("div", { className: "dice-row fk-table" });
    dice.forEach((d, i) => row.appendChild(dieButton(d, { disabled: true, dim: false, kept: !bust && (ev.kept || []).includes(i) })));
    panel.appendChild(row);
    if (anim.active && hold.tumble) anim.play(row, dice.map(() => true), dice, () => ui.redraw());
  }
  const landed = !anim.active;
  if (landed) {
    panel.appendChild(el("div", { className: `fk-verdict ${bust ? "bust shake" : "bank"}` }, bust
      ? [el("strong", { text: "FARKLE" }), el("span", { text: ev.lost ? `Nothing scores. ${fmt(ev.lost)} lost.` : "Nothing scores." })]
      : [el("strong", { text: `+${fmt(ev.score)}` }), el("span", { text: "banked" })]));
  }
  nodes.push(panel, standings(v, v.players.indexOf(ev.by)));
  return nodes;
}

function render(ui) {
  const v = ui.view;
  if (v.seq < lastSeq) resetUi();
  lastSeq = v.seq;
  const freshEvent = announce(ui, v);
  if (freshEvent && !v.physical && (freshEvent.type === "farkle" || freshEvent.type === "bank")) startHold(ui, v, freshEvent);   // real dice: there is no roll to look at, so no pause
  if (hold && Date.now() < hold.until) return holdView(ui, v);
  if (hold) hold = null;
  if (v.phase === "done") return renderDone(ui);

  const p = v.turn;
  const name = v.players[p];
  const mine = ui.canAct;
  const t = v.t;
  const key = `${p}:${v.rollSeq}`;
  if (pickKey !== key) { pick = []; pickKey = key; }

  const fresh = anim.fresh(v.rollSeq);
  if (fresh && v.t.rolled) anim.begin(rollTotalMs(v.t.dice.length));      // after a farkle the next player's empty table shows, so there is nothing to tumble
  const settled = !anim.active;
  // one-shot effects for the moment that just happened
  fxNow = v.event && changed("fk.event", v.event.seq) ? v.event : null;

  const banner = turnBanner(mine && !ui.local ? "Your turn" : `${name}'s turn`, mine);

  const panel = el("div", { className: "panel center tray fk-panel" });
  const nodes = [banner, panel];

  if (v.physical) {
    physicalPanel(ui, v, panel, mine);
  } else {
    virtualPanel(ui, v, panel, mine, settled);
  }

  if (anim.active && !v.physical && v.t.rolled) {
    const row = panel.querySelector(".fk-table");
    if (row) anim.play(row, v.t.dice.map(() => true), v.t.dice, () => ui.redraw());
  }

  nodes.push(standings(v));
  return nodes;
}

// The dice currently on the table. Dice that can't score are dimmed; tap the ones to set aside.
function tableDice(ui, v, mine, rolling) {
  const info = F.analyze(v.t.dice);
  const row = el("div", { className: "dice-row fk-table" });
  v.t.dice.forEach((d, i) => {
    const can = mine && !rolling && v.t.rolled;
    row.appendChild(dieButton(d, {
      kept: !rolling && pick.includes(i),
      dim: !rolling && !info.scoring[i],
      scoring: !rolling && info.scoring[i] && !pick.includes(i),
      disabled: !can,
      onTap: can ? () => { pick = pick.includes(i) ? pick.filter((x) => x !== i) : [...pick, i].sort((a, b) => a - b); ui.redraw(); } : null,
    }));
  });
  return row;
}

function virtualPanel(ui, v, panel, mine, settled) {
  const t = v.t;
  const p = v.turn;
  const selVals = pick.map((i) => t.dice[i]);
  const selScore = F.selectionScore(selVals);
  const diceAfter = t.left - pick.length === 0 ? 6 : t.left - pick.length;
  // everything on the table that scores comes along when you bank, tapped or not; this number is what Bank will put in your total
  const info = t.rolled ? F.analyze(t.dice) : null;
  const onTable = info ? info.bestScore : 0;
  const bankTotal = t.score + onTable;

  if (!t.rolled) {
    // what's already set aside this turn (a piggyback)
    if (t.score > 0) {
      panel.appendChild(el("div", { className: "fk-locked" }, [
        el("span", { className: "fk-locked-label", text: `Set aside ${fmt(t.score)}${t.piggy ? " · piggyback" : ""}` }),
        el("span", { className: "fk-mini" }, t.set.map((d) => dieButton(d, { size: "small", set: true, disabled: true }))),
      ]));
    }
    panel.appendChild(el("div", { className: "dice-row fk-table" }, Array.from({ length: t.left }, () => dieButton(0, { disabled: true }))));
    if (mine) {
      panel.appendChild(el("button", { className: "btn", type: "button", disabled: !settled, text: `Roll ${t.left}`, onClick: () => ui.act({ type: "roll" }) }));
      if (F.canPiggyback(v)) {
        panel.appendChild(el("button", {
          className: "btn success", type: "button", style: "margin-top:8px;", disabled: !settled,
          text: `🔥 Piggyback on ${v.last.name}: ${fmt(v.last.score)} + ${v.last.left} ${v.last.left === 1 ? "die" : "dice"}`,
          onClick: () => ui.act({ type: "roll", piggy: true }),
        }));
      }
    }
    return;
  }

  // the pot: always the same number the Bank button will bank, for everyone watching and for the player
  if (settled) {
    panel.appendChild(el("div", { className: "fk-pot" }, [
      el("div", { className: "fk-pot-main" }, [el("span", { className: "fk-pot-label", text: "This turn" }), el("strong", { className: "fk-pot-num", text: fmt(bankTotal) })]),
      el("div", { className: "fk-pot-sub", text: `${fmt(t.score)} set aside${t.piggy ? " (piggyback)" : ""} + ${fmt(onTable)} on the table` }),
    ]));
  }
  if (t.score > 0 && t.set.length) {
    panel.appendChild(el("div", { className: "fk-locked" }, [
      el("span", { className: "fk-locked-label", text: "Set aside" }),
      el("span", { className: "fk-mini" }, t.set.map((d) => dieButton(d, { size: "small", set: true, disabled: true }))),
    ]));
  }
  panel.appendChild(tableDice(ui, v, mine, anim.active));
  if (!mine) return;

  if (pick.length && !selScore) panel.appendChild(el("p", { className: "yz-note bad", text: "Every die you set aside has to score." }));

  const canRoll = settled && selScore > 0;
  const needsBoard = !v.onBoard[p] && bankTotal < F.ON_BOARD;
  const canBank = settled && bankTotal > 0 && !needsBoard;
  panel.appendChild(el("div", { className: "fk-actions" }, [
    el("button", {
      className: "btn", type: "button", disabled: !canRoll,
      text: canRoll ? `Roll ${diceAfter}${diceAfter === 6 && pick.length === t.left ? " 🔥" : ""}` : "Roll",
      onClick: () => { const k = pick.slice(); pick = []; ui.act({ type: "roll", keep: k }); },
    }),
    el("button", {
      className: "btn success", type: "button", disabled: !canBank,
      text: bankTotal > 0 ? `Bank ${fmt(bankTotal)}` : "Bank",
      onClick: () => { pick = []; ui.act({ type: "bank" }); },
    }),
  ]));
  if (settled && bankTotal > 0 && needsBoard) panel.appendChild(el("p", { className: "yz-note", text: `${F.ON_BOARD} needed to get on the board` }));
}

function physicalPanel(ui, v, panel, mine) {
  const p = v.turn;
  if (!mine) return;
  const n = points === "" ? NaN : Number(points);
  const valid = Number.isInteger(n) && n > 0 && n % 50 === 0 && n <= 20000;
  const needsBoard = valid && !v.onBoard[p] && n < F.ON_BOARD;
  panel.appendChild(el("input", {
    type: "number", inputmode: "numeric", step: "50", min: "0", placeholder: "Points this turn", value: points, "data-keep": "fk-points", "aria-label": "Points this turn",
    style: "text-align:center; font-size:1.4rem; font-weight:700; margin-bottom:10px;",
    onInput: (e) => { points = e.target.value; ui.redraw(); },
  }));
  panel.appendChild(el("div", { className: "fk-actions" }, [
    el("button", { className: "btn error ghost", type: "button", text: "Farkle", onClick: () => { points = ""; ui.act({ type: "log", points: 0 }); } }),
    el("button", { className: "btn success", type: "button", disabled: !valid || needsBoard, text: valid ? `Bank ${fmt(n)}` : "Bank", onClick: () => { const pts = n; points = ""; ui.act({ type: "log", points: pts }); } }),
  ]));
  if (needsBoard) panel.appendChild(el("p", { className: "yz-note", text: `${F.ON_BOARD} needed to get on the board` }));
}

function standings(v, lit) {
  const active = lit === undefined || lit < 0 ? v.turn : lit;
  return el("div", { className: "panel fk-standings" }, v.players.map((name, i) => {
    const total = el("div", { className: "fk-total" });
    countUp(`fk.total.${i}`, total, v.totals[i], 900, fmt);
    const flash = fxNow && fxNow.type === "bank" && fxNow.by === name;
    return el("div", { className: "fk-row" + (i === active ? " active" : "") + (flash ? " flash" : "") }, [
      el("div", { className: "fk-name" }, [
        el("div", { style: "display:flex; align-items:center; gap:8px;" }, [
          el("strong", { text: name }),
          v.onBoard[i] ? null : el("span", { className: "badge", text: "not on board" }),
          v.finalFrom === i ? el("span", { className: "badge", text: "passed 10,000" }) : null,
        ]),
      ]),
      total,
    ]);
  }));
}

function renderDone(ui) {
  const v = ui.view;
  const rows = F.standings(v);
  const top = rows[0].score;
  const winners = rows.filter((r) => r.score === top);
  return [
    el("div", { className: "panel center" }, [
      el("h2", { text: winners.length > 1 ? `A tie at ${fmt(top)}!` : `${winners[0].name} wins!` }),
      podium(rows.map((r) => ({ ...r, score: fmt(r.score) })), ""),
    ]),
    ui.footer(),
  ];
}

export const start = makeGame({
  id: "farkle",
  engine: F,
  title: "Farkle",
  icon: () => icons.roasts(),
  blurb: "Roll six dice, set aside what scores, and push your luck. First to 10,000. 1 to 8 players.",
  localNames: ["", ""],
  options: [
    { key: "piggyback", label: "House rule", toggle: true, hint: "Piggyback: take over the last player's points and leftover dice" },
    { key: "dice", label: "Dice", choices: [["virtual", "Virtual dice"], ["physical", "My own dice"]] },
  ],
  rules: [
    "Roll all six dice. Set aside at least one that scores, then bank your points or roll the rest.",
    "Scoring: each 1 is 100, each 5 is 50. Three of a kind is the number times 100 (three 1s is 1,000). Four, five and six of a kind are 1,000, 2,000 and 3,000. A 1 to 6 straight or three pairs is 1,500, and two triplets is 2,500.",
    "Farkle! If a roll has nothing that scores, you lose everything you've set aside this turn and the turn passes.",
    "Hot dice: score with all six dice and you roll all six again.",
    "You need 500 in a single turn to get on the board.",
    "When someone passes 10,000, everyone else gets one last turn, and the highest total wins.",
    "Piggyback (optional): when someone banks with dice left over, the next player may take over their points and those dice.",
  ],
  render,
});
