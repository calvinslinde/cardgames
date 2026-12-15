// Scribbl.io: one player draws a secret word, everyone else races to guess it. The rules and scoring live in
// js/engines/scribble.js; the drawing itself travels between phones as short-lived messages while it is being made.
import { el } from "../ui.js";
import { makeGame, turnBanner, podium } from "../gamekit.js";
import { drawPad, viewer } from "../draw_pad.js";
import * as SC from "../engines/scribble.js";
import { WORD_POOL } from "../scribble_words.js";
import { clickTone } from "../dice_ui.js";
import { isNew } from "../fx.js";

let ticker = null, snapper = null;
let pad = null, padKey = "";          // the drawer's pad and the guessers' canvas survive redraws within one turn
let vw = null, vwKey = "";
let peek = false, peekTimer = null;   // one phone: the drawer can peek at the word
const draft = { key: "", text: "" };

const stopLive = () => {
  if (ticker) { clearInterval(ticker); ticker = null; }
  if (snapper) { clearInterval(snapper); snapper = null; }
};
const turnNo = (v) => v.turn + v.players.length * (v.round - 1);

function scoreboard(v, show = "score") {
  return el("div", { className: "cah-scores", "aria-label": "Scores" }, v.scores.map((p) => el("div", { className: "cah-chip" + (p.name === v.drawer && v.phase !== "result" && v.phase !== "done" ? " czar" : "") + (p.got ? " got" : "") }, [
    el("span", { className: "cc-name", text: (p.got ? "✓ " : "") + p.name }),
    el("span", { className: "cc-pts", text: String(p.score) }),
  ])));
}

// The guesses so far: wrong ones as typed, right ones without the word.
function chatList(v) {
  const chat = el("div", { className: "sc-chat", "aria-live": "polite" }, v.chat.map((c) => el("div", { className: "sc-msg" + (c.ok ? " ok" : "") }, c.ok ? [el("b", { text: c.who }), document.createTextNode(" got it!")] : [el("b", { text: c.who + ": " }), document.createTextNode(c.text)])));
  setTimeout(() => { chat.scrollTop = chat.scrollHeight; }, 0);
  return chat;
}

function clock(ui, v, node, beep = true) {
  const paint = () => {
    const left = Math.max(0, Math.ceil((v.deadline - ui.now()) / 1000));
    node.textContent = `${left}s`;
    node.classList.toggle("low", left <= 10 && left > 0);
    if (beep && left <= 5 && left > 0 && String(left) !== node.dataset.last) { node.dataset.last = String(left); clickTone(880, 0.04, 0.05); }
  };
  paint();
  ticker = setInterval(paint, 250);
}

function render(ui) {
  stopLive();
  ui.onDispose(() => { stopLive(); if (peekTimer) clearTimeout(peekTimer); peek = false; pad = null; padKey = ""; vw = null; vwKey = ""; });
  const v = ui.view;
  if (v.phase === "done") return finished(ui, v);
  if (v.phase === "result") return result(ui, v);
  if (v.phase === "draw") return drawing(ui, v);
  return picking(ui, v);
}

function picking(ui, v) {
  const mine = v.choices !== null;
  const timer = el("div", { className: "cp-timer big" });
  if (v.deadline) clock(ui, v, timer, false);
  if (mine) {
    return [
      turnBanner(ui.local ? `${v.drawer}: pick a word` : "Pick a word to draw", true, `Round ${v.round} of ${v.rounds}`),
      el("div", { className: "panel center" }, [
        v.deadline ? el("div", { className: "sc-timer-row" }, [timer]) : null,
        el("div", { className: "chain-choices" }, v.choices.map((w, i) => el("button", { type: "button", className: "chain-choice", text: w, onClick: () => ui.act({ type: "pick", index: i }) }))),
      ]),
      scoreboard(v),
    ];
  }
  return [
    turnBanner(`${v.drawer} is choosing a word`, false, `Round ${v.round} of ${v.rounds}`),
    el("div", { className: "panel center" }, [el("div", { className: "spin-indicator", style: "font-size:2rem;", text: "🎨" }), el("p", { className: "muted", text: "Get ready to guess." })]),
    scoreboard(v),
  ];
}

function drawing(ui, v) {
  const key = `${turnNo(v)}`;
  const timer = el("div", { className: "cp-timer big" });
  clock(ui, v, timer);
  const round = `round ${v.round} of ${v.rounds}`;

  // ── the drawer ──
  if (v.drawing || ui.local) {
    if (!pad || padKey !== key) {
      pad = drawPad({
        onStroke: ui.local ? null : (s) => ui.eph({ k: s.undo ? "u" : s.clear ? "c" : "s", t: turnNo(v), s }),
      });
      padKey = key;
      peek = false;
      if (!ui.local) ui.eph({ k: "c", t: turnNo(v) });
    }
    if (!ui.local) {
      // a snapshot every few seconds, so a phone that joins or reconnects mid-drawing catches up
      snapper = setInterval(() => { if (pad && pad.strokes().length) ui.eph({ k: "snap", t: turnNo(v), all: pad.strokes() }); }, 4000);
    }
    if (ui.local) {
      return [
        el("div", { className: "draw-stage" }, [
          el("div", { className: "draw-head" }, [
            el("div", { className: "dh-main" }, [
              el("span", { className: "dh-label", text: `${v.drawer} · ${round}` }),
              el("button", { type: "button", className: "btn ghost small sc-peek", text: peek ? v.word : "Show the word", onClick: () => { peek = true; ui.redraw(); clearTimeout(peekTimer); peekTimer = setTimeout(() => { peek = false; ui.redraw(); }, 3000); } }),
            ]),
            timer,
          ]),
          pad.node,
          el("div", { className: "sc-got" }, [
            el("div", { className: "chain-phrase-label", text: "Who guessed it?" }),
            el("div", { className: "sc-got-row" }, [
              ...v.players.filter((n) => n !== v.drawer).map((n) => el("button", { type: "button", className: "btn small", text: n, onClick: () => ui.act({ type: "award", name: n }) })),
              el("button", { type: "button", className: "btn ghost small", text: "Nobody got it", onClick: () => ui.act({ type: "giveup" }) }),
            ]),
          ]),
        ]),
      ];
    }
    return [
      el("div", { className: "draw-stage" }, [
        el("div", { className: "draw-head" }, [
          el("div", { className: "dh-main" }, [el("span", { className: "dh-label", text: `You're drawing · ${round}` }), el("div", { className: "dh-text", text: v.word })]),
          timer,
        ]),
        pad.node,
        chatList(v),
        el("div", { className: "draw-foot" }, [el("button", { type: "button", className: "btn ghost small", text: "Give up on this word", onClick: () => ui.act({ type: "giveup" }) })]),
        scoreboard(v),
      ]),
    ];
  }

  // ── everyone else: watch, guess ──
  if (!vw || vwKey !== key) { vw = viewer(); vwKey = key; }
  const view = vw;
  ui.onEph((m) => {
    const d = m.data;
    if (!d || d.t !== turnNo(v) || m.from !== v.drawer) return;
    if (d.k === "s" && d.s) view.add(d.s);
    else if (d.k === "u") view.undo();
    else if (d.k === "c") view.clear();
    else if (d.k === "snap" && Array.isArray(d.all)) view.set(d.all);
  });
  if (draft.key !== key) { draft.key = key; draft.text = ""; }
  const input = el("input", { type: "text", maxlength: "60", value: draft.text, placeholder: v.iGotIt ? "You got it!" : "Type your guess…", disabled: v.iGotIt || ui.watching, "aria-label": "Your guess", "data-keep": "sc-guess", enterkeyhint: "send", autocomplete: "off", autocapitalize: "none", spellcheck: "false" });
  input.addEventListener("input", () => { draft.text = input.value; });
  const send = () => { const t = input.value.trim(); if (!t) return; draft.text = ""; input.value = ""; ui.act({ type: "guess", text: t }); };
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") send(); });
  return [
    el("div", { className: "draw-stage" }, [
      el("div", { className: "draw-head" }, [
        el("div", { className: "dh-main" }, [el("span", { className: "dh-label", text: `${v.drawer} is drawing · ${round}` }), el("div", { className: "dh-text sc-mask", "aria-label": `${v.letters} letters`, text: v.mask })]),
        timer,
      ]),
      el("div", { className: "pad-frame" }, [view.node]),
      chatList(v),
      ui.watching ? null : el("div", { className: "sc-guess draw-foot" }, [input, el("button", { type: "button", className: "btn small", text: "Guess", disabled: v.iGotIt, onClick: send })]),
      v.iGotIt ? el("p", { className: "muted center", style: "margin:0;font-size:0.82rem;", text: "You got it. Keep quiet till the others finish." }) : null,
      scoreboard(v),
    ]),
  ];
}

function result(ui, v) {
  if (isNew("sc.result", turnNo(v))) clickTone(v.reason === "time" || v.reason === "giveup" ? 260 : 660, 0.25, 0.08);
  const why = { all: "Everyone got it!", time: "Time's up.", award: "Got it!", giveup: "Given up on." }[v.reason] || "";
  const last = v.round >= v.rounds && v.turn + 1 >= v.players.length;
  return [
    el("div", { className: "panel center sc-result" }, [
      el("div", { className: "chain-phrase-label", text: why }),
      el("div", { className: "sc-answer", text: v.word }),
      el("div", { className: "sc-gains" }, v.scores.filter((p) => p.gain > 0).map((p) => el("div", { className: "sc-gain" }, [el("span", { text: p.name }), el("b", { text: `+${p.gain}` })]))),
      v.scores.every((p) => p.gain === 0) ? el("p", { className: "muted", text: "Nobody scored." }) : null,
    ]),
    scoreboard(v),
    el("button", { type: "button", className: "btn", style: "margin-top:14px;", text: last ? "See the winner" : "Next drawing", onClick: () => ui.act({ type: "next", turn: turnNo(v) }) }),
  ];
}

function finished(ui, v) {
  const rows = [...v.scores].sort((a, b) => b.score - a.score);
  return [
    el("div", { className: "panel center" }, [
      el("h2", { text: rows.length > 1 && rows[0].score === rows[1].score ? "A tie!" : `${rows[0].name} wins!` }),
      podium(rows.map((p) => ({ name: p.name, score: p.score })), "pts"),
    ]),
    ui.footer(),
  ];
}

export const start = makeGame({
  id: "scribblio",
  engine: SC,
  title: "Scribbl.io",
  localNames: ["", ""],
  localMin: 2,
  options: [
    { key: "rounds", label: "Rounds", choices: [[1, "1"], [2, "2"], [3, "3"], [4, "4"]] },
    { key: "seconds", label: "Drawing time", choices: [[45, "45s"], [60, "60s"], [90, "90s"], [120, "2 min"]] },
  ],
  payload: () => ({ words: WORD_POOL }),
  handoff: (v) => (v.phase === "pick" ? { who: v.drawer, key: `p${turnNo(v)}` } : null),
  rules: [
    "Each round, every player takes a turn drawing. The drawer picks one of three words and has the clock to draw it, with no letters or numbers.",
    "Everyone else types guesses. The faster you guess, the more you score, and the drawer scores too, for every player who gets it.",
    "When everybody has guessed it, or time runs out, the word is shown and the next player draws.",
    "On one phone, the drawer draws on the shared screen, hides the word (tap to peek), and taps who called it out first.",
  ],
  render,
});
