// Blank Slate: the screens. The rules live in js/engines/blank_slate.js, which the online server runs, so every player
// writes secretly on their own phone and the reveal is the same for everyone.
import { el, store, shuffle } from "../ui.js";
import { icons } from "../icons.js";
import { BLANK_SLATE_PROMPTS } from "../data.js";
import { makeGame, turnBanner, podium } from "../gamekit.js";
import * as BS from "../engines/blank_slate.js";
import { isNew } from "../fx.js";

let word = "";
let wordKey = "";

// Phrases you haven't seen come first (kept on this device).
const SEEN = "blank_slate.seen";
function orderedPrompts() {
  let seen = new Set(store.get(SEEN, []));
  if (BLANK_SLATE_PROMPTS.every((p) => seen.has(p))) seen = new Set();
  return shuffle(BLANK_SLATE_PROMPTS.filter((p) => !seen.has(p))).concat(shuffle(BLANK_SLATE_PROMPTS.filter((p) => seen.has(p))));
}
function markSeen(...phrases) {
  const list = store.get(SEEN, []);
  let grew = false;
  for (const p of phrases) if (p && !list.includes(p)) { list.push(p); grew = true; }
  if (grew) store.set(SEEN, list.slice(-3000));
}

// "_____ HOUSE" becomes the phrase with an underlined gap
function phraseNode(text) {
  const parts = String(text).split("_____");
  const out = el("span", { className: "bs-phrase" });
  parts.forEach((part, i) => {
    out.appendChild(document.createTextNode(part));
    if (i < parts.length - 1) out.appendChild(el("span", { className: "bs-gap", text: "      " }));
  });
  return out;
}

function scoreChips(v) {
  return el("div", { className: "cah-scores", "aria-label": "Scores" }, v.players.map((p) => el("div", { className: "cah-chip" }, [
    el("span", { className: "cc-name", text: p.name }),
    el("span", { className: "cc-pts", text: `${p.score}` }),
  ])));
}

function render(ui) {
  const v = ui.view;
  if (v.phase === "done") return renderDone(ui, v);
  if (v.phase === "reveal") return renderReveal(ui, v);
  if (v.phase === "pick") return renderPick(ui, v);
  return renderWrite(ui, v);
}

function renderPick(ui, v) {
  const picker = ui.local ? ui.me : v.picker;
  const mine = ui.canAct || ui.local;
  markSeen(...(v.choices || []));
  const nodes = [turnBanner(mine && !ui.local ? "You choose the phrase" : `${v.picker} chooses`, mine && !ui.local)];
  if (mine && v.choices) {
    const fresh = isNew("bs.choices", `${v.round}`);
    nodes.push(el("div", { className: "bs-choices" + (fresh ? " deal" : "") }, v.choices.map((c, i) => el("button", {
      type: "button", className: "play-card response bs-card", style: `--i:${i}; --r:${i ? 3 : -3}deg`, onClick: () => ui.act({ type: "pick", index: i }),
    }, [phraseNode(c)]))));
  } else {
    nodes.push(el("div", { className: "panel center" }, [el("p", { className: "muted anim-pulse", style: "margin:6px 0;", text: `${v.picker} is picking a phrase…` })]));
  }
  nodes.push(scoreChips(v));
  return nodes;
}

function renderWrite(ui, v) {
  const writer = ui.me;
  const iCanWrite = !ui.watching && (ui.local || v.myWord === undefined);
  const nodes = [turnBanner(ui.local ? `${writer}, write a word` : v.myWord !== undefined ? "Locked in" : "Write a word", iCanWrite && !ui.local)];
  nodes.push(el("div", { className: "play-card prompt bs-prompt" }, [phraseNode(v.prompt)]));
  if (iCanWrite && v.myWord === undefined) {
    if (wordKey !== `${v.round}:${writer}`) { wordKey = `${v.round}:${writer}`; word = ""; }
    const lock = () => { const w = word.trim(); if (w) { word = ""; ui.act({ type: "write", word: w }); } };
    const button = el("button", { className: "btn", type: "button", disabled: !word.trim(), text: "Lock it in", onClick: lock });
    const input = el("input", {
      type: "text", maxlength: "24", value: word, placeholder: "Your word", "data-keep": "bs-word", enterkeyhint: "done", "aria-label": "Your word", autocomplete: "off", autocapitalize: "none", spellcheck: "false",
      style: "text-align:center; font-size:1.3rem; font-weight:700;",
      onInput: (e) => { word = e.target.value; button.disabled = !word.trim(); },
      onKeydown: (e) => { if (e.key === "Enter") lock(); },
    });
    nodes.push(el("div", { className: "panel center" }, [input, el("div", { style: "height:12px" }), button]));
  } else if (v.myWord !== undefined) {
    nodes.push(el("div", { className: "panel center" }, [el("div", { className: "bs-mine", text: v.myWord || "—" })]));
  }
  if (!ui.local) nodes.push(el("div", { className: "cah-status" }, v.players.map((p) => el("span", { className: "cah-pill" + (v.submitted.includes(p.name) ? " in" : "") }, [(v.submitted.includes(p.name) ? "✓ " : "") + p.name]))));
  return nodes;
}

function renderReveal(ui, v) {
  const r = v.result;
  const fresh = isNew("bs.reveal", `${v.round}`);
  const nodes = [turnBanner("The words", false)];
  nodes.push(el("div", { className: "bs-rows" + (fresh ? " reveal" : "") }, r.rows.map((row, i) => el("div", { className: "bs-row pts" + row.points, style: `--i:${i}` }, [
    el("div", { className: "bs-row-top" }, [
      el("span", { className: "bs-word", text: row.word }),
      el("span", { className: "bs-badge", text: row.points === 3 ? "+3 pair" : row.points === 1 ? "+1 match" : "no match" }),
    ]),
    el("div", { className: "bs-names", text: row.names.join(", ") }),
  ]))));
  if (r.skipped.length) nodes.push(el("p", { className: "muted center", style: "font-size:0.82rem; margin:8px 0;", text: `Sat out: ${r.skipped.join(", ")}` }));
  nodes.push(scoreChips(v));
  nodes.push(el("button", { className: "btn", type: "button", style: "margin-top:14px;", text: r.winnerFound ? "See final scores" : "Next round", onClick: () => ui.act({ type: "next" }) }));
  return nodes;
}

function renderDone(ui, v) {
  const rows = [...v.players].sort((a, b) => b.score - a.score);
  return [
    el("div", { className: "panel center" }, [
      el("h2", { text: `${rows[0].name} wins!` }),
      podium(rows.map((p) => ({ name: p.name, score: p.score })), "pts"),
    ]),
    ui.footer(),
  ];
}

export const start = makeGame({
  id: "blank_slate",
  engine: BS,
  title: "Blank Slate",
  icon: () => icons.slate(),
  localNames: ["", "", ""],
  localMin: 3,
  options: [],
  rules: [
    "Each round one player picks a phrase with a blank, like \"_____ HOUSE\".",
    "Everyone secretly writes the word they think will fit best, hoping to match exactly one other player.",
    "When all the words are in, they're revealed. Exactly two matching words score 3 points each. Three or more matching score 1 point each. A word nobody else wrote scores nothing.",
    "First to 25 points wins.",
    "Pass and play: the phone asks you to hand it over before each person writes so words stay secret.",
  ],
  payload: () => ({ prompts: orderedPrompts() }),
  handoff: (v, state) => {
    if (v.phase === "pick") return { who: v.picker, key: `${v.round}:pick` };
    if (v.phase === "write") { const who = BS.actor(state); return who ? { who, key: `${v.round}:${who}` } : null; }
    return null;
  },
  render,
});
