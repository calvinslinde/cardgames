// Yahtzee: the screen. The rules live in js/engines/yahtzee.js (the same file the online server runs), so a move that
// isn't legal simply can't be made: no keeping dice before the first roll, no rolling with every die kept, no reset.
// The page itself carries no instructions; they are behind the "?" in the top right.
import { el, toast, store } from "../ui.js";
import { icons } from "../icons.js";
import { makeGame, turnBanner, podium } from "../gamekit.js";
import * as Y from "../engines/yahtzee.js";
import { dieButton, RollAnimator, rollTotalMs, clickTone } from "../dice_ui.js";
import { changed, isNew, countUp } from "../fx.js";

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
let keepGame = "";       // which table the marks on the dice belong to
let diceBtns = [];       // the die buttons on screen now, so a tap can mark one without redrawing the whole screen
let rollBtn = null;      // the Roll button on screen now
let curView = null;      // the view they were drawn from
let rollSent = { seq: -1, at: 0 };   // the roll just sent from this moment of the turn: a second tap must not send it again
const KEEP_STORE = "lakehouse.yz.keep";
let prevNums = null;               // the pencil numbers shown when the last throw landed: { turnId, rollSeq, nums }, so the next throw shows them (dimmed) instead of an empty card while the dice are in the air
let cardScroll = { top: 0, left: 0 };   // where the scorecard was scrolled, so a redraw does not send it back to the top

function resetUi() {
  sel = null; inkNow = null; viewTurn = -1; keep = [false, false, false, false, false]; keepKey = ""; keepGame = ""; entered = [0, 0, 0, 0, 0]; enteredKey = ""; viewing = null; lastMove = -1;
  diceBtns = []; rollBtn = null; curView = null; rollSent = { seq: -1, at: 0 }; store.del(KEEP_STORE); prevNums = null; cardScroll = { top: 0, left: 0 };
  anim.stop(); anim.seq = null;
}

// The marks on the dice are the player's own taps, so they are looked after carefully. Tapping a die marks it on screen at once and does not
// redraw the page (a redraw is what used to swallow taps), the roll button's count follows, and the marks are written down so that a reload or
// a phone that was put to sleep brings them back. The roll that is sent carries the marks as they are at that moment.
const noMarks = () => [false, false, false, false, false];
function startingMarks(v, game, turn) {
  if (!v.rolled || v.physical) return noMarks();
  const saved = store.get(KEEP_STORE, null);
  if (saved && saved.game === game && saved.turn === turn && saved.dice === v.dice.join("") && Array.isArray(saved.keep) && saved.keep.length === 5) return saved.keep.map(Boolean);
  return Array.isArray(v.held) ? v.held.map(Boolean) : noMarks();
}
function saveMarks() { if (curView) store.set(KEEP_STORE, { game: keepGame, turn: keepKey, dice: curView.dice.join(""), keep: keep.slice() }); }
function rollText(v) {
  const kept = keep.filter(Boolean).length;
  return !v.rolled || kept === 5 ? "Roll" : `Roll ${5 - kept}`;
}
function paintMarks() {
  diceBtns.forEach((b, i) => { if (!b.isConnected) return; b.classList.toggle("kept", !!keep[i]); b.setAttribute("aria-pressed", keep[i] ? "true" : "false"); });
  if (rollBtn && rollBtn.isConnected && curView) { rollBtn.disabled = anim.active || keep.every(Boolean); rollBtn.textContent = rollText(curView); }
}
function toggleDie(i) {
  // once Roll has been sent, the dice on screen are the ones being thrown away: marks go on the new roll, which is about to arrive
  if (curView && rollSent.seq === curView.rollSeq && Date.now() - rollSent.at < 1200) return;
  keep[i] = !keep[i]; saveMarks(); paintMarks();
}

function render(ui) {
  const v = ui.view;
  if (v.seq < lastSeq) resetUi();
  lastSeq = v.seq;
  { const old = document.querySelector(".yz-card-wrap"); if (old) cardScroll = { top: old.scrollTop, left: old.scrollLeft }; }

  // say what someone else just scored
  if (v.last) {
    if (lastMove >= 0 && v.last.seq > lastMove && !ui.local && v.last.by !== ui.me) {
      toast(`${v.last.by} scored ${v.last.value} in ${Y.CAT[v.last.cat].name}${v.last.bonus ? " (+100 bonus!)" : ""}`);
    } else if (lastMove >= 0 && v.last.seq > lastMove && v.last.bonus) toast("YAHTZEE bonus: +100!");
    lastMove = v.last.seq;
  } else lastMove = 0;

  if (v.phase === "done") { store.del(KEEP_STORE); return renderDone(ui); }

  const players = v.players;
  const turnName = players[v.turn];
  const mine = ui.canAct;
  const turnKey = `${v.turn}:${v.rollSeq}`;
  // The dice kept for a roll stay kept for the next one (tap a die to let it go), so rolling again never throws away dice you meant to keep.
  // After a reload or a rejoin the same marks come back: the ones tapped but not rolled yet from where they were written down, otherwise the saved roll (v.held).
  const game = (ui.local ? "local" : (ui.snap && ui.snap.code) || "") + "|" + v.players.join(",");
  if (keepKey !== turnKey || keepGame !== game) { keep = startingMarks(v, game, turnKey); keepKey = turnKey; keepGame = game; }
  curView = v; rollBtn = null;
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
      // Dice can be marked from the moment the roll lands on the table, not only once the animation has finished.
      const choosing = mine && v.rolled && v.rollsLeft > 0;
      const wasKept = v.held[i] && v.rolled;
      row.appendChild(dieButton(v.dice[i], {
        kept: choosing ? keep[i] : wasKept && v.rollsLeft < 3,
        onTap: choosing ? () => toggleDie(i) : null,
        disabled: !choosing,
      }));
    }
    return row;
  };
  const diceNode = buildDice();
  diceBtns = v.physical ? [] : [...diceNode.children];
  rollerPanel.appendChild(diceNode);

  // one line under the dice: rolls left, and the button
  const foot = el("div", { className: "yz-foot" });
  if (!v.physical) foot.appendChild(el("div", { className: "yz-rolls", "aria-label": `${v.rollsLeft} rolls left` }, [0, 1, 2].map((i) => el("span", { className: "pipdot" + (i < v.rollsLeft ? " on" : "") }))));
  if (v.physical && mine) {
    const all = entered.every((d) => d >= 1);
    const same = all && v.rolled && entered.join() === v.dice.join();
    foot.appendChild(el("button", { className: "btn", type: "button", disabled: !all || same, text: v.rolled ? (same ? "Dice entered" : "Update dice") : "Use these dice", onClick: () => ui.act({ type: "set_dice", dice: entered.slice() }) }));
  } else if (!v.physical && mine && v.rollsLeft > 0) {
    const btn = el("button", {
      className: "btn", type: "button", disabled: !settled || keep.every(Boolean),
      text: rollText(v),
      // (the kept marks are not cleared here: if the move does not go through, they are still there; the new roll sets them from what was kept.
      // `at` says which roll this one follows, so the table can tell a repeat of the same tap from a new roll.)
      onClick: () => {
        if (rollSent.seq === v.rollSeq && Date.now() - rollSent.at < 1200) return;        // that roll is already on its way
        rollSent = { seq: v.rollSeq, at: Date.now() };
        const ok = ui.act(v.rolled ? { type: "roll", keep: keep.slice(), at: v.rollSeq } : { type: "roll", at: v.rollSeq });
        if (ok === false) rollSent = { seq: -1, at: 0 }; else store.del(KEEP_STORE);
      },
    });
    foot.appendChild(btn);
    rollBtn = btn;
    // the button wakes up the moment the dice have landed, whether or not the screen is redrawn then
    if (anim.active) setTimeout(() => { if (rollBtn === btn) paintMarks(); }, Math.max(0, anim.until - Date.now()) + 5);
  }
  rollerPanel.appendChild(foot);
  // the only thing worth saying here: why some boxes are locked (a message that comes and goes, not a line that pushes the card down)
  if (mine && v.rolled && settled && !v.triple && Y.jokerFor(v, 0) && isNew("yz.joker", `${v.turn}:${v.rollSeq}`)) {
    toast(`Extra YAHTZEE: use ${Y.CATS.find((c) => c.face === v.dice[0]).name} or a lower box`);
  }

  if (anim.active && !v.physical) anim.play(diceNode, v.dice.map((_, i) => !v.held[i]), v.dice, () => ui.redraw());

  // ── Scorecard ───────────────────────────────────────────────────────────────────────────────────────────────────
  // The card keeps one shape for the whole game: every square is the same box whether it holds a score, a pencil preview or nothing, and the player whose turn it is
  // has their open squares drawn all turn. Between throws only the numbers inside change (his 12/18 ask: "not jump around so much ... numbers can update").
  const legal = mine && v.rolled && settled ? Y.legalCells(v) : [];
  const isLegal = (cat, col) => legal.some((c) => c.cat === cat && c.col === col);
  const turnId = v.last ? v.last.seq : 0;                            // changes only when a box is scored
  let stale = null;
  if (settled && mine && v.rolled) prevNums = { turnId, rollSeq: v.rollSeq, nums: new Map(legal.map((c) => [`${c.cat}:${c.col}`, Y.valueFor(v, c.cat, c.col)])) };
  else if (!settled && prevNums && prevNums.turnId === turnId && prevNums.rollSeq < v.rollSeq) stale = prevNums.nums;       // the dice are in the air: last throw's numbers, dimmed
  const ctx = { settled, isLegal, stale };
  const card = v.triple ? tripleCard(ui, v, ctx) : standardCard(ui, v, ctx);
  queueMicrotask(() => { const c = document.querySelector(".yz-card-wrap"); if (c) { c.scrollTop = cardScroll.top; c.scrollLeft = cardScroll.left; } });

  const nodes = [turnBanner(mine && !ui.local ? "Your turn" : `${turnName}'s turn`, mine), rollerPanel];
  if (v.triple) nodes.push(tripleTabs(ui, v));
  nodes.push(card);

  // One button commits the pick. A box your dice don't fit simply scores 0; there is no separate "enter 0". The bar is always there for the player whose turn it is
  // (hidden until a box is picked), so picking a box and scoring it never changes how tall the page is.
  if (mine) {
    const val = sel ? Y.valueFor(v, sel.cat, sel.col) : 0;
    nodes.push(el("div", { className: "yz-confirm" + (sel ? "" : " off"), "aria-hidden": sel ? null : "true" }, [
      el("div", { className: "yz-confirm-text" }, [el("strong", { text: sel ? Y.CAT[sel.cat].name + (v.triple ? ` ×${sel.col + 1}` : "") : "Pick a box" })]),
      el("button", {
        className: "btn" + (val === 0 && sel ? " ghost error" : ""), type: "button", text: `Score ${val}`, disabled: !sel, tabindex: sel ? null : "-1",
        onClick: () => { const s = sel; if (!s) return; sel = null; ui.act({ type: "score", cat: s.cat, col: s.col }); },
      }),
    ]));
  }
  return nodes;
}

function cellButton(ui, v, cat, col, ctx, p) {
  const val = v.cells[p][cat.id][col];
  if (val !== null) {
    const inked = inkNow && inkNow.by === v.players[p] && inkNow.cat === cat.id && inkNow.col === col;
    return el("span", { className: "yz-cell yz-num" + (inked ? " inked" : ""), text: String(val) });
  }
  // another player's open squares, or yours while someone else plays: the same box, nothing in it
  if (p !== v.turn || !ui.canAct) return el("span", { className: "yz-cell yz-blank", "aria-hidden": "true" });
  if (v.rolled && ctx.settled && ctx.isLegal(cat.id, col)) {
    const preview = Y.valueFor(v, cat.id, col);
    const on = sel && sel.cat === cat.id && sel.col === col;
    return el("button", {
      type: "button", className: "yz-cell score-cell empty preview-score" + (on ? " sel" : "") + (preview === 0 ? " zero" : ""),
      "aria-label": `${cat.name}: ${preview} points`, "aria-pressed": on ? "true" : "false",
      text: String(preview),
      onClick: () => { sel = on ? null : { cat: cat.id, col }; ui.redraw(); },
    });
  }
  // your turn but nothing to pick yet (before the first throw, dice in the air, or a box the Joker rule rules out): the same dashed box, not pressable;
  // while the dice are in the air it still shows last throw's number, dimmed, instead of going empty and then popping back
  const key = `${cat.id}:${col}`;
  const old = v.rolled && !ctx.settled && ctx.stale && ctx.stale.has(key) ? ctx.stale.get(key) : null;
  return el("span", { className: "yz-cell score-cell empty preview-score idle" + (old !== null ? " stale" : ""), "aria-hidden": "true", text: old !== null ? String(old) : "" });
}

// the columns keep their widths whatever is written in them (fixed layout; a table with more players than fit scrolls sideways instead of squeezing)
const cardTable = (nCols, head, rows) => el("table", { className: "yahtzee-table", "aria-label": "Scorecard", style: `min-width:${106 + nCols * 58}px` }, [
  el("colgroup", {}, [el("col", { className: "yz-col-cat" }), ...Array.from({ length: nCols }, () => el("col"))]), el("thead", {}, [head]), el("tbody", {}, rows)]);

function standardCard(ui, v, ctx) {
  const head = el("tr", {}, [el("th", { className: "yz-cat", text: "" }), ...v.players.map((n, p) => el("th", { className: p === v.turn ? "active" : "", text: n }))]);
  const rows = [];
  const totals = v.players.map((_, p) => Y.totals(v, p));
  for (const cat of Y.CATS.filter((c) => c.section === "upper")) rows.push(catRow(ui, v, cat, ctx));
  rows.push(el("tr", { className: "sum" }, [el("td", { className: "yz-cat", text: "Bonus (63+)" }), ...v.players.map((_, p) => el("td", { text: totals[p].cols[0].upperBonus ? "+35" : `${totals[p].cols[0].upper}/63` }))]));
  for (const cat of Y.CATS.filter((c) => c.section === "lower")) rows.push(catRow(ui, v, cat, ctx));
  if (v.bonus.some((b) => b[0] > 0)) rows.push(el("tr", { className: "sum" }, [el("td", { className: "yz-cat", text: "Yahtzee bonus" }), ...v.players.map((_, p) => el("td", { text: totals[p].cols[0].yahtzeeBonus ? `+${totals[p].cols[0].yahtzeeBonus}` : "" }))]));
  rows.push(el("tr", { className: "total" }, [el("td", { className: "yz-cat", text: "Total" }), ...v.players.map((_, p) => { const td = el("td", { text: "" }); countUp(`yz.total.${p}`, td, totals[p].grand, 400); return td; })]));
  return el("div", { className: "yz-card-wrap" }, [cardTable(v.players.length, head, rows)]);
}

function catRow(ui, v, cat, ctx) {
  return el("tr", {}, [
    el("td", { className: "yz-cat" }, [el("div", { className: "yz-cat-name", text: cat.name }), el("div", { className: "yz-cat-hint", text: cat.hint })]),
    ...v.players.map((_, p) => el("td", { className: p === v.turn ? "active" : "" }, [cellButton(ui, v, cat, 0, ctx, p)])),
  ]);
}

function tripleTabs(ui, v) {
  return el("div", { className: "triple-tabs-container" }, v.players.map((n, p) => el("button", {
    type: "button", className: "triple-tab-btn btn small" + (p === viewing ? "" : " ghost") + (p === v.turn ? " turn" : ""),
    onClick: () => { viewing = p; ui.redraw(); },
  }, [el("span", { className: "tt-name", text: n }), el("span", { className: "tt-pts", text: `${Y.totals(v, p).grand}` })])));
}

function tripleCard(ui, v, ctx) {
  const p = viewing;
  const t = Y.totals(v, p);
  const head = el("tr", {}, [el("th", { className: "yz-cat", text: "" }), ...[1, 2, 3].map((m) => el("th", { text: `×${m}` }))]);
  const rows = [];
  const catRow3 = (cat) => el("tr", {}, [
    el("td", { className: "yz-cat" }, [el("div", { className: "yz-cat-name", text: cat.name }), el("div", { className: "yz-cat-hint", text: cat.hint })]),
    ...[0, 1, 2].map((col) => el("td", { className: p === v.turn ? "active" : "" }, [cellButton(ui, v, cat, col, ctx, p)])),
  ]);
  for (const cat of Y.CATS.filter((c) => c.section === "upper")) rows.push(catRow3(cat));
  rows.push(el("tr", { className: "sum" }, [el("td", { className: "yz-cat", text: "Bonus (63+)" }), ...t.cols.map((c) => el("td", { text: c.upperBonus ? "+35" : `${c.upper}/63` }))]));
  for (const cat of Y.CATS.filter((c) => c.section === "lower")) rows.push(catRow3(cat));
  rows.push(el("tr", { className: "sum" }, [el("td", { className: "yz-cat", text: "Yahtzee bonus" }), ...t.cols.map((c) => el("td", { text: c.yahtzeeBonus ? `+${c.yahtzeeBonus}` : "" }))]));
  rows.push(el("tr", { className: "sum" }, [el("td", { className: "yz-cat", text: "Column × multiplier" }), ...t.cols.map((c) => el("td", { text: String(c.scaled) }))]));
  rows.push(el("tr", { className: "total" }, [el("td", { className: "yz-cat", text: "Total" }), (() => { const td = el("td", { colSpan: "3", text: "" }); countUp(`yz.total.${p}`, td, t.grand, 400); return td; })()]));
  return el("div", { className: "yz-card-wrap" }, [cardTable(3, head, rows)]);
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
