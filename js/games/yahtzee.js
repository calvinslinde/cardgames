// Yahtzee: the screen. The rules live in js/engines/yahtzee.js (the same file the online server runs), so a move that
// isn't legal simply can't be made: no keeping dice before the first roll, no rolling with every die kept, no reset.
// The page itself carries no instructions; they are behind the "?" in the top right.
import { el, toast } from "../ui.js";
import { icons } from "../icons.js";
import { makeGame, turnBanner, podium } from "../gamekit.js";
import * as Y from "../engines/yahtzee.js";
import { dieButton, RollAnimator, rollTotalMs, clickTone } from "../dice_ui.js";
import { changed, countUp } from "../fx.js";

const anim = new RollAnimator();
let sel = null;                 // the box tapped but not scored yet: { cat, col }
let keep = [false, false, false, false, false];
let keepKey = "";
let entered = [0, 0, 0, 0, 0];  // real-dice mode: the faces typed in so far
let enteredKey = "";
let viewing = null;             // Triple Yahtzee: whose card is on screen
let viewTurn = -1;
let lastSeq = -1;
let lastMove = -1;
let inkNow = null;       // the box to ink in on this redraw: { by, cat, col }

function resetUi() { sel = null; inkNow = null; viewTurn = -1; keep = [false, false, false, false, false]; keepKey = ""; entered = [0, 0, 0, 0, 0]; enteredKey = ""; viewing = null; lastMove = -1; anim.stop(); anim.seq = null; }

function render(ui) {
  const v = ui.view;
  if (v.seq < lastSeq) resetUi();
  lastSeq = v.seq;

  // say what someone else just scored
  if (v.last) {
    if (lastMove >= 0 && v.last.seq > lastMove && !ui.local && v.last.by !== ui.me) {
      toast(`${v.last.by} scored ${v.last.value} in ${Y.CAT[v.last.cat].name}${v.last.bonus ? " (+100 bonus!)" : ""}`);
    } else if (lastMove >= 0 && v.last.seq > lastMove && v.last.bonus) toast("YAHTZEE bonus: +100!");
    lastMove = v.last.seq;
  } else lastMove = 0;

  if (v.phase === "done") return renderDone(ui);

  const players = v.players;
  const turnName = players[v.turn];
  const mine = ui.canAct;
  const turnKey = `${v.turn}:${v.rollSeq}`;
  // The dice kept for a roll stay kept for the next one (tap a die to let it go), so rolling again never throws away dice you meant to keep.
  // After a reload or a rejoin the same marks come back from the saved roll (v.held).
  if (keepKey !== turnKey) { keep = v.rolled && !v.physical && Array.isArray(v.held) ? v.held.map(Boolean) : [false, false, false, false, false]; keepKey = turnKey; }
  if (enteredKey !== String(v.turn)) { entered = v.rolled ? v.dice.slice() : [0, 0, 0, 0, 0]; enteredKey = String(v.turn); }
  if (viewing === null || viewing >= players.length || viewTurn !== v.turn) { viewing = v.turn; viewTurn = v.turn; }   // the card follows whoever is playing

  const fresh = anim.fresh(v.rollSeq);
  if (fresh) anim.begin(rollTotalMs(5));
  const settled = !anim.active;
  // the box that was just scored gets inked in (once)
  inkNow = v.last && changed("yz.last", v.last.seq) ? { by: v.last.by, cat: v.last.cat, col: v.last.col } : null;

  // If the box I'd picked stopped being legal (a new roll, the joker rule), forget it.
  if (sel && !(mine && v.rolled && settled && Y.legalCells(v).some((c) => c.cat === sel.cat && c.col === sel.col))) sel = null;

  // ── The dice: one compact strip ─────────────────────────────────────────────────────────────────────────────────
  const rollerPanel = el("div", { className: "panel tray yz-roller" });
  const buildDice = () => {
    const row = el("div", { className: "dice-row" });
    for (let i = 0; i < 5; i++) {
      if (v.physical) {
        const val = mine ? entered[i] : v.dice[i];
        row.appendChild(dieButton(val, {
          disabled: !mine,
          onTap: mine ? () => { entered[i] = entered[i] >= 6 ? 1 : entered[i] + 1; ui.redraw(); } : null,
          aria: `die ${i + 1}: ${val || "not entered"}`,
        }));
        continue;
      }
      const choosing = mine && v.rolled && v.rollsLeft > 0 && settled;
      const wasKept = v.held[i] && v.rolled;
      row.appendChild(dieButton(v.dice[i], {
        kept: choosing ? keep[i] : wasKept && v.rollsLeft < 3,
        onTap: choosing ? () => { keep[i] = !keep[i]; ui.redraw(); } : null,
        disabled: !choosing,
      }));
    }
    return row;
  };
  const diceNode = buildDice();
  rollerPanel.appendChild(diceNode);

  // one line under the dice: rolls left, and the button
  const foot = el("div", { className: "yz-foot" });
  if (!v.physical) foot.appendChild(el("div", { className: "yz-rolls", "aria-label": `${v.rollsLeft} rolls left` }, [0, 1, 2].map((i) => el("span", { className: "pipdot" + (i < v.rollsLeft ? " on" : "") }))));
  if (v.physical && mine) {
    const all = entered.every((d) => d >= 1);
    const same = all && v.rolled && entered.join() === v.dice.join();
    foot.appendChild(el("button", { className: "btn", type: "button", disabled: !all || same, text: v.rolled ? (same ? "Dice entered" : "Update dice") : "Use these dice", onClick: () => ui.act({ type: "set_dice", dice: entered.slice() }) }));
  } else if (!v.physical && mine && v.rollsLeft > 0) {
    const keptCount = keep.filter(Boolean).length;
    const allKept = keptCount === 5;
    foot.appendChild(el("button", {
      className: "btn", type: "button", disabled: !settled || allKept,
      text: !v.rolled ? "Roll" : allKept ? "Roll" : `Roll ${5 - keptCount}`,
      // (the kept marks are not cleared here: if the move does not go through, they are still there; the new roll sets them from what was kept)
      onClick: () => { ui.act(v.rolled ? { type: "roll", keep: keep.slice() } : { type: "roll" }); },
    }));
  }
  rollerPanel.appendChild(foot);
  // the only thing worth saying here: why some boxes are locked
  if (mine && v.rolled && settled && !v.triple && Y.jokerFor(v, 0)) {
    rollerPanel.appendChild(el("p", { className: "yz-note", text: `Extra YAHTZEE: use ${Y.CATS.find((c) => c.face === v.dice[0]).name} or a lower box` }));
  }

  if (anim.active && !v.physical) anim.play(diceNode, v.dice.map((_, i) => !v.held[i]), v.dice, () => ui.redraw());

  // ── Scorecard ───────────────────────────────────────────────────────────────────────────────────────────────────
  const legal = mine && v.rolled && settled ? Y.legalCells(v) : [];
  const isLegal = (cat, col) => legal.some((c) => c.cat === cat && c.col === col);
  const card = v.triple ? tripleCard(ui, v, legal, isLegal) : standardCard(ui, v, legal, isLegal);
  if (settled && mine && v.rolled && changed("yz.settle", `${v.turn}:${v.rollSeq}`)) card.classList.add("fresh-preview");

  const nodes = [turnBanner(mine && !ui.local ? "Your turn" : `${turnName}'s turn`, mine), rollerPanel];
  if (v.triple) nodes.push(tripleTabs(ui, v));
  nodes.push(card);

  // One button commits the pick. A box your dice don't fit simply scores 0; there is no separate "enter 0".
  if (sel) {
    const val = Y.valueFor(v, sel.cat, sel.col);
    nodes.push(el("div", { className: "yz-confirm" }, [
      el("div", { className: "yz-confirm-text" }, [el("strong", { text: Y.CAT[sel.cat].name + (v.triple ? ` ×${sel.col + 1}` : "") })]),
      el("button", {
        className: "btn" + (val === 0 ? " ghost error" : ""), type: "button", text: `Score ${val}`,
        onClick: () => { const s = sel; sel = null; ui.act({ type: "score", cat: s.cat, col: s.col }); },
      }),
    ]));
  }
  return nodes;
}

function cellButton(ui, v, cat, col, legal, isLegal, p) {
  const val = v.cells[p][cat.id][col];
  if (val !== null) {
    const inked = inkNow && inkNow.by === v.players[p] && inkNow.cat === cat.id && inkNow.col === col;
    return el("span", { className: "yz-num" + (inked ? " inked" : ""), text: String(val) });
  }
  const active = p === v.turn && ui.canAct && v.rolled;
  if (active && isLegal(cat.id, col)) {
    const preview = Y.valueFor(v, cat.id, col);
    const on = sel && sel.cat === cat.id && sel.col === col;
    return el("button", {
      type: "button", className: "score-cell empty preview-score" + (on ? " sel" : "") + (preview === 0 ? " zero" : ""),
      "aria-label": `${cat.name}: ${preview} points`, "aria-pressed": on ? "true" : "false",
      text: String(preview),
      onClick: () => { sel = on ? null : { cat: cat.id, col }; ui.redraw(); },
    });
  }
  return el("span", { className: "yz-empty", text: "" });
}

function standardCard(ui, v, legal, isLegal) {
  const head = el("tr", {}, [el("th", { className: "yz-cat", text: "" }), ...v.players.map((n, p) => el("th", { className: p === v.turn ? "active" : "", text: n }))]);
  const rows = [];
  const totals = v.players.map((_, p) => Y.totals(v, p));
  for (const cat of Y.CATS.filter((c) => c.section === "upper")) rows.push(catRow(ui, v, cat, legal, isLegal));
  rows.push(el("tr", { className: "sum" }, [el("td", { className: "yz-cat", text: "Bonus (63+)" }), ...v.players.map((_, p) => el("td", { text: totals[p].cols[0].upperBonus ? "+35" : `${totals[p].cols[0].upper}/63` }))]));
  for (const cat of Y.CATS.filter((c) => c.section === "lower")) rows.push(catRow(ui, v, cat, legal, isLegal));
  if (v.bonus.some((b) => b[0] > 0)) rows.push(el("tr", { className: "sum" }, [el("td", { className: "yz-cat", text: "Yahtzee bonus" }), ...v.players.map((_, p) => el("td", { text: totals[p].cols[0].yahtzeeBonus ? `+${totals[p].cols[0].yahtzeeBonus}` : "" }))]));
  rows.push(el("tr", { className: "total" }, [el("td", { className: "yz-cat", text: "Total" }), ...v.players.map((_, p) => { const td = el("td", { text: "" }); countUp(`yz.total.${p}`, td, totals[p].grand, 800); return td; })]));
  return el("div", { className: "yz-card-wrap" }, [el("table", { className: "yahtzee-table", "aria-label": "Scorecard" }, [el("thead", {}, [head]), el("tbody", {}, rows)])]);
}

function catRow(ui, v, cat, legal, isLegal) {
  return el("tr", {}, [
    el("td", { className: "yz-cat" }, [el("div", { className: "yz-cat-name", text: cat.name }), el("div", { className: "yz-cat-hint", text: cat.hint })]),
    ...v.players.map((_, p) => el("td", { className: p === v.turn ? "active" : "" }, [cellButton(ui, v, cat, 0, legal, isLegal, p)])),
  ]);
}

function tripleTabs(ui, v) {
  return el("div", { className: "triple-tabs-container" }, v.players.map((n, p) => el("button", {
    type: "button", className: "triple-tab-btn btn small" + (p === viewing ? "" : " ghost") + (p === v.turn ? " turn" : ""),
    onClick: () => { viewing = p; ui.redraw(); },
  }, [el("span", { className: "tt-name", text: n }), el("span", { className: "tt-pts", text: `${Y.totals(v, p).grand}` })])));
}

function tripleCard(ui, v, legal, isLegal) {
  const p = viewing;
  const t = Y.totals(v, p);
  const head = el("tr", {}, [el("th", { className: "yz-cat", text: "" }), ...[1, 2, 3].map((m) => el("th", { text: `×${m}` }))]);
  const rows = [];
  const catRow3 = (cat) => el("tr", {}, [
    el("td", { className: "yz-cat" }, [el("div", { className: "yz-cat-name", text: cat.name }), el("div", { className: "yz-cat-hint", text: cat.hint })]),
    ...[0, 1, 2].map((col) => el("td", { className: p === v.turn ? "active" : "" }, [cellButton(ui, v, cat, col, legal, isLegal, p)])),
  ]);
  for (const cat of Y.CATS.filter((c) => c.section === "upper")) rows.push(catRow3(cat));
  rows.push(el("tr", { className: "sum" }, [el("td", { className: "yz-cat", text: "Bonus (63+)" }), ...t.cols.map((c) => el("td", { text: c.upperBonus ? "+35" : `${c.upper}/63` }))]));
  for (const cat of Y.CATS.filter((c) => c.section === "lower")) rows.push(catRow3(cat));
  rows.push(el("tr", { className: "sum" }, [el("td", { className: "yz-cat", text: "Yahtzee bonus" }), ...t.cols.map((c) => el("td", { text: c.yahtzeeBonus ? `+${c.yahtzeeBonus}` : "" }))]));
  rows.push(el("tr", { className: "sum" }, [el("td", { className: "yz-cat", text: "Column × multiplier" }), ...t.cols.map((c) => el("td", { text: String(c.scaled) }))]));
  rows.push(el("tr", { className: "total" }, [el("td", { className: "yz-cat", text: "Total" }), (() => { const td = el("td", { colSpan: "3", text: "" }); countUp(`yz.total.${p}`, td, t.grand, 800); return td; })()]));
  return el("div", { className: "yz-card-wrap" }, [el("table", { className: "yahtzee-table", "aria-label": "Scorecard" }, [el("thead", {}, [head]), el("tbody", {}, rows)])]);
}

function renderDone(ui) {
  const v = ui.view;
  const rows = Y.standings(v);
  const top = rows[0].score;
  const winners = rows.filter((r) => r.score === top);
  return [
    el("div", { className: "panel center" }, [
      el("h2", { text: winners.length > 1 ? `A tie at ${top}!` : `${winners[0].name} wins!` }),
      podium(rows, ""),
    ]),
    ui.footer(),
  ];
}

// The "?" sheet's scoring reference.
function scoringHelp() {
  return el("div", { className: "help-table" }, [
    el("h4", { text: "What each box scores" }),
    ...Y.CATS.map((c) => el("div", { className: "help-row" }, [el("span", { className: "hr-name", text: c.name }), el("span", { className: "hr-text", text: c.hint })])),
  ]);
}

export const start = makeGame({
  id: "yahtzee",
  engine: Y,
  title: "Yahtzee",
  icon: () => icons.canoe(),
  localNames: ["", ""],
  options: [
    { key: "variant", label: "Game", choices: [["standard", "Standard"], ["triple", "Triple Yahtzee"]] },
    { key: "dice", label: "Dice", choices: [["virtual", "Virtual dice"], ["physical", "My own dice"]] },
  ],
  rules: [
    "On your turn, roll the five dice. Tap the dice you want to keep, then roll the rest. You get three rolls, and you can stop sooner.",
    "Then tap one box on the scorecard and confirm. It scores what your dice are worth there, or 0 if they don't fit, and the box is used up.",
    "Get 63 or more in the top six boxes for a 35 point bonus.",
    "A second YAHTZEE after you've scored 50 in the YAHTZEE box earns +100. The Joker rule then applies: use the matching top box if it's open, otherwise any lower box (Full House, Small and Large Straight score in full).",
    "Triple Yahtzee has three columns worth ×1, ×2 and ×3, and 39 turns each.",
    "Using your own dice? Choose \"My own dice\" and tap each die to enter what you rolled.",
  ],
  helpExtra: scoringHelp,
  render,
});
