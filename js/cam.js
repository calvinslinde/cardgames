// Cabin Fever and Cards Against Monkeys: the screens. The rules live in js/engines/cah.js, which the online server runs, so
// hands stay private, a player who drops out is played for, and nobody is thrown out of the game when their phone sleeps.
import { el, toast, fillPrompt } from "./ui.js";
import { icons } from "./icons.js";
import { BLANK, CUSTOM_CARD_TEXT } from "./data.js";
import { makeGame as makeKit, turnBanner, podium, askText } from "./gamekit.js";
import * as CAH from "./engines/cah.js";
import { compileDecks } from "./deck_compile.js";
import { openDeckCustomizer } from "./deck_customizer.js";
import { isNew } from "./fx.js";

// The player's picks this round. Positions in the hand (not card text), so two "write your own" cards stay distinct.
let picked = [];
let written = {};          // hand position -> text written on a blank card
let handKey = "";
let chosen = null;         // the Czar's pick, by position in the list
let chosenKey = "";
let lastSeq = -1;

let dealNow = false;      // a new hand just arrived: deal the cards in
function freshFor(key) {
  if (handKey !== key) { handKey = key; picked = []; written = {}; }
  dealNow = isNew("cah.hand", key);
}

function scoreChips(v) {
  return el("div", { className: "cah-scores", "aria-label": "Scores" }, v.players.map((p) => el("div", { className: "cah-chip" + (p.name === v.czar ? " czar" : "") }, [
    el("span", { className: "cc-name", text: (p.name === v.czar ? "👑 " : "") + p.name }),
    el("span", { className: "cc-pts", text: `${p.score}/${v.target}` }),
  ])));
}

function promptCard(v, fills = []) {
  return el("div", { className: "play-card prompt" }, [
    fillPrompt(v.prompt.text, BLANK, fills),
    el("div", { className: "corner", text: v.prompt.pick === 2 ? "Pick 2" : "Pick 1" }),
  ]);
}

export function makeGame(config) {
  const id = (config.saveKey || "cam").split(".")[0];

  function render(ui) {
    const v = ui.view;
    if (v.seq < lastSeq) { picked = []; written = {}; handKey = ""; chosen = null; }
    lastSeq = v.seq;
    if (v.phase === "done") return renderDone(ui, v);
    if (v.phase === "result") return renderResult(ui, v);
    if (v.phase === "judge") return renderJudge(ui, v);
    return renderSubmit(ui, v);
  }

  // ── Collecting answers ──────────────────────────────────────────────────────────────────────────────────────────
  function renderSubmit(ui, v) {
    const iAmCzar = ui.me === v.czar;
    const nodes = [];
    // Pass and play: the phone is with whoever has to play now. Online: only the player themselves has a hand.
    const canPlay = !ui.watching && !iAmCzar && v.hand && !v.mySub;

    if (canPlay) {
      freshFor(`${v.round}:${v.prompt.text}:${v.hand.length}`);
      nodes.push(turnBanner(ui.local ? `${ui.me}'s cards` : "Your cards", true));
      nodes.push(promptCard(v, picked.map((i) => written[i] || v.hand[i])));
      const need = v.prompt.pick;
      const hand = el("div", { className: "hand" + (dealNow ? " deal" : "") }, v.hand.map((card, i) => {
        const order = picked.indexOf(i);
        const isBlank = card === CUSTOM_CARD_TEXT || card === CAH.BLANK_CARD;
        const text = written[i] || (isBlank ? "✍️ Write your own…" : card);
        const node = el("div", {
          style: `--i:${i}; --r:${(i % 2 ? 1 : -1) * (2 + (i % 3))}deg`,
          className: "play-card response" + (order >= 0 ? " selected" : "") + (isBlank && !written[i] ? " blank" : ""),
          role: "button", tabindex: "0", "aria-pressed": order >= 0 ? "true" : "false",
          onClick: async () => {
            if (isBlank && !written[i]) {
              const t = await askText("Write your own answer", "Keep it fun", 120);
              if (!t) return;
              written[i] = t;
            }
            if (order >= 0) picked = picked.filter((x) => x !== i);
            else if (picked.length >= need) { if (need === 1) picked = [i]; else { toast(`Only pick ${need}.`); return; } }
            else picked = [...picked, i];
            ui.redraw();
          },
        }, [el("span", { text })]);
        if (order >= 0 && need === 2) node.appendChild(el("div", { className: "pick-order", text: String(order + 1) }));
        if (order < 0 && !written[i]) {
          node.appendChild(el("div", { className: "card-foot" }, [el("button", {
            className: "icon-btn card-trash", type: "button", "aria-label": "Throw this card away", text: "✕",
            onClick: (e) => { e.stopPropagation(); picked = []; written = {}; handKey = ""; ui.act({ type: "discard", card }); },
          })]));
        }
        return node;
      }));
      nodes.push(hand);
      const ready = picked.length === need;
      nodes.push(el("button", {
        className: "btn", type: "button", disabled: !ready,
        text: ready ? "Play" : `Pick ${need - picked.length} more`,
        onClick: () => { const cards = picked.map((i) => written[i] || v.hand[i]); picked = []; written = {}; handKey = ""; ui.act({ type: "submit", cards }); },
      }));
    } else {
      nodes.push(turnBanner(iAmCzar ? "You're the Czar" : v.mySub ? "Played" : `${v.czar} is the Czar`, iAmCzar));
      nodes.push(promptCard(v, v.mySub || []));
      nodes.push(el("div", { className: "cah-status" }, v.players.filter((p) => p.name !== v.czar).map((p) => el("span", { className: "cah-pill" + (v.submitted.includes(p.name) ? " in" : "") }, [(v.submitted.includes(p.name) ? "✓ " : "") + p.name]))));
      if (iAmCzar && !v.submitted.length) {
        nodes.push(el("button", { className: "btn ghost small", type: "button", style: "margin:4px auto 0; display:flex;", text: "Skip this prompt", onClick: () => ui.act({ type: "skip_prompt" }) }));
      }
    }
    nodes.push(scoreChips(v));
    return nodes;
  }

  // ── The Czar chooses ────────────────────────────────────────────────────────────────────────────────────────────
  function renderJudge(ui, v) {
    const iAmCzar = ui.me === v.czar;
    const nodes = [];
    if (v.physical) {
      nodes.push(turnBanner(iAmCzar ? "Who won?" : `${v.czar} is choosing`, iAmCzar));
      nodes.push(promptCard(v));
      if (iAmCzar) {
        if (chosenKey !== `${v.round}`) { chosen = null; chosenKey = `${v.round}`; }
        nodes.push(el("div", { className: "menu" }, v.players.filter((p) => p.name !== v.czar).map((p) => el("button", {
          type: "button", className: "tile" + (chosen === p.name ? " picked" : ""), "aria-pressed": chosen === p.name ? "true" : "false",
          onClick: () => { chosen = chosen === p.name ? null : p.name; ui.redraw(); },
        }, [el("div", { className: "icon", text: "🃏" }), el("div", { className: "meta" }, [el("h3", { text: p.name })])]))));
        nodes.push(el("button", { className: "btn", type: "button", disabled: !chosen, text: chosen ? `${chosen} wins` : "Pick the winner", onClick: () => { const w = chosen; chosen = null; ui.act({ type: "pick", player: w }); } }));
      }
      nodes.push(scoreChips(v));
      return nodes;
    }
    nodes.push(turnBanner(iAmCzar ? "Pick the winner" : `${v.czar} is choosing`, iAmCzar));
    if (!iAmCzar) nodes.push(promptCard(v));
    if (chosenKey !== `${v.round}`) { chosen = null; chosenKey = `${v.round}`; }
    const flipNow = isNew("cah.judge", `${v.round}:${v.phase}`);
    nodes.push(el("div", { className: "submission-list" + (flipNow ? " reveal" : "") }, v.entries.map((e, i) => el("div", {
      style: `--i:${i}`,
      className: "submission" + (iAmCzar && chosen === i ? " selected" : ""), role: iAmCzar ? "button" : undefined, "aria-pressed": iAmCzar && chosen === i ? "true" : undefined,
      onClick: iAmCzar ? () => { chosen = chosen === i ? null : i; ui.redraw(); } : null,
    }, [el("div", { className: "stack" }, [el("div", { className: "play-card prompt" }, [fillPrompt(v.prompt.text, BLANK, e.cards)])])]))));
    if (iAmCzar) nodes.push(el("button", { className: "btn", type: "button", disabled: chosen === null, text: "👑 Crown it", onClick: () => { const i = chosen; chosen = null; ui.act({ type: "pick", index: i }); } }));
    nodes.push(scoreChips(v));
    return nodes;
  }

  // ── Round result ────────────────────────────────────────────────────────────────────────────────────────────────
  function renderResult(ui, v) {
    const w = v.winner;
    const iAmCzar = ui.me === v.czar;
    const spoken = w.cards ? v.prompt.text.split(BLANK).map((part, i) => part + (w.cards[i] ? ` ${w.cards[i]} ` : "")).join("") : "";
    const nodes = [
      el("div", { className: "panel center" }, [
        el("h2", { text: `${w.name} wins the round!` }),
        w.cards ? el("div", { className: "play-card prompt", style: "text-align:left;" }, [fillPrompt(v.prompt.text, BLANK, w.cards)]) : null,
        w.cards && window.speechSynthesis ? el("button", {
          className: "icon-btn", type: "button", "aria-label": "Read it aloud", text: "🔊", style: "margin-top:8px;",
          onClick: () => { window.speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(spoken); u.rate = 0.88; window.speechSynthesis.speak(u); },
        }) : null,
      ]),
      scoreChips(v),
    ];
    if (iAmCzar || ui.local) nodes.push(el("button", { className: "btn", type: "button", text: v.final ? "See final scores" : "Next round", onClick: () => ui.act({ type: "next" }) }));
    else nodes.push(el("p", { className: "muted center anim-pulse", text: `Waiting for ${v.czar}…` }));
    return nodes;
  }

  function renderDone(ui, v) {
    const rows = [...v.players].sort((a, b) => b.score - a.score);
    return [
      el("div", { className: "panel center" }, [
        el("h2", { text: `${rows[0].name} is the ${config.winnerTitle || "winner"}!` }),
        podium(rows.map((p) => ({ name: p.name, score: p.score })), "pts"),
      ]),
      ui.footer(),
    ];
  }

  return makeKit({
    id,
    engine: CAH,
    title: config.title,
    icon: config.icon,
    localNames: ["", "", ""],
    localMin: 3,
    options: [
      { key: "target", label: "Points to win", choices: [[3, "3"], [5, "5"], [7, "7"], [10, "10"]] },
      { key: "physical", label: "Cards", choices: [[false, "Digital hand"], [true, "Physical cards"]] },
    ],
    rules: [
      "Each round one player is the Card Czar. Everyone else plays cards from their hand to fill in the blank.",
      "The Czar picks the funniest answer and that player scores a point. First to the target wins.",
      "Tap a card to play it (tap two, in order, when the prompt says Pick 2), then Play.",
      "Throw away a card you don't want with the ✕ on it. You'll get a fresh one next round.",
      "The \"Write your own\" card lets you type an answer. If it wins, it's saved to the deck for good.",
      "Physical cards: play with real cards. The app shows each prompt, rotates the Czar and keeps score, and the Czar just taps who won.",
      "Pass and play: the phone asks you to hand it over before each player's turn so hands stay secret.",
    ],
    // The host's device builds the deck (which decks are on, which cards are filtered, custom cards) and the server deals from it.
    payload: () => compileDecks(config),
    setupExtra: (app) => {
      const off = (JSON.parse(localStorage.getItem(config.saveKey + ".disabled_prompts") || "[]").length) + (JSON.parse(localStorage.getItem(config.saveKey + ".disabled_responses") || "[]").length);
      return el("button", {
        className: "btn ghost small", type: "button", style: "width:100%; margin-top:10px;",
        text: off > 0 ? `Customize deck (${off} filtered)` : "Customize deck",
        onClick: () => openDeckCustomizer(config, () => app.back()),
      });
    },
    // Pass and play: hands are secret, so the phone is handed over before every player acts.
    handoff: (v, state) => {
      if (v.physical) return null;
      const who = CAH.actor(state);
      if (!who) return null;
      if (v.phase === "submit") return { who, key: `${v.round}:${who}` };
      if (v.phase === "judge") return { who: v.czar, key: `${v.round}:judge` };
      return null;
    },
    render,
  });
}
