// The forehead word games (Heads Up and Charades): one screen shared by both. The rules live in js/engines/forehead.js and the
// clock is the server's, so the timer is the same on every phone. Tilt the phone down (or tap Correct) when you get it, up
// (or tap Pass) to skip.
import { el } from "../ui.js";
import { makeGame, turnBanner, podium } from "../gamekit.js";
import * as FH from "../engines/forehead.js";
import { clickTone } from "../dice_ui.js";
import { isNew } from "../fx.js";

let ticker = null;
let tilt = null;
let lastBeep = -1;

function stopLive() {
  if (ticker) { clearInterval(ticker); ticker = null; }
  if (tilt) { window.removeEventListener("deviceorientation", tilt); tilt = null; }
}

// iOS only hands out the motion sensors after a tap that asks for them.
function askMotion() {
  try {
    if (typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission === "function") DeviceOrientationEvent.requestPermission().catch(() => {});
  } catch (_) { /* buttons still work */ }
}

export function makeForeheadGame({ id, title, decks, rules, clueLine }) {
  const deckKeys = Object.keys(decks);

  function render(ui) {
    stopLive();
    ui.onDispose(stopLive);
    const v = ui.view;
    if (v.phase === "done") return renderDone(ui, v);
    if (v.phase === "summary") return renderSummary(ui, v);
    if (v.phase === "countdown") return renderCountdown(ui, v);
    if (v.phase === "play") return renderPlay(ui, v);
    return renderReady(ui, v);
  }

  function scoreChips(v) {
    return el("div", { className: "cah-scores", "aria-label": "Scores" }, v.players.map((p) => el("div", { className: "cah-chip" + (p.name === v.guesser ? " czar" : "") }, [
      el("span", { className: "cc-name", text: p.name }), el("span", { className: "cc-pts", text: String(p.score) }),
    ])));
  }

  function renderReady(ui, v) {
    const mine = ui.canAct;
    const nodes = [turnBanner(ui.local ? `${v.guesser}, you're up` : mine ? "You're up" : `${v.guesser} is up`, mine)];
    nodes.push(el("div", { className: "panel center fh-ready" }, [
      el("div", { className: "fh-deck", text: v.deckName }),
      el("div", { className: "fh-turn", text: `Turn ${v.round} of ${v.total}` }),
      mine
        ? el("button", { className: "btn fh-start", type: "button", text: "Start", onClick: () => { askMotion(); ui.act({ type: "begin", round: v.round }); } })
        : el("p", { className: "muted anim-pulse", style: "margin:10px 0 0;", text: `${v.guesser} is getting ready…` }),
    ]));
    nodes.push(scoreChips(v));
    return nodes;
  }

  // 3, 2, 1 on the game's clock
  function renderCountdown(ui, v) {
    const big = el("div", { className: "fh-count", text: String(Math.max(1, Math.ceil((v.deadline - ui.now()) / 1000))) });
    ticker = setInterval(() => {
      const left = Math.max(0, Math.ceil((v.deadline - ui.now()) / 1000));
      if (left > 0 && String(left) !== big.textContent) { big.textContent = String(left); clickTone(420, 0.1, 0.06); }
    }, 100);
    return [el("div", { className: "fh-stage countdown" }, [
      el("div", { className: "fh-caption", text: ui.canAct ? "Phone on your forehead, screen facing out!" : `${v.guesser} is getting ready` }),
      big,
      el("div", { className: "fh-deck", text: v.deckName }),
    ])];
  }

  function renderPlay(ui, v) {
    const guesser = ui.canAct;                       // this phone is the guesser's
    const timer = el("div", { className: "fh-timer" });
    const flash = v.flash && isNew("fh.flash", v.flash.seq) ? (v.flash.correct ? " flash-correct" : " flash-pass") : "";
    const stage = el("div", { className: "fh-stage play" + flash }, [
      el("div", { className: "fh-top" }, [
        el("div", { className: "fh-who", text: guesser ? v.deckName : clueLine(v.guesser) }),
        timer,
      ]),
      el("div", { className: "fh-word", text: v.word || "" }),
      guesser
        ? el("div", { className: "fh-buttons" }, [
            el("button", { className: "btn error fh-btn", type: "button", text: "Pass", onClick: () => ui.act({ type: "mark", result: "pass" }) }),
            el("button", { className: "btn success fh-btn", type: "button", text: "Correct", onClick: () => ui.act({ type: "mark", result: "correct" }) }),
          ])
        : el("div", { className: "fh-count-line", text: `${v.correct} correct` }),
    ]);
    const update = () => {
      const left = Math.max(0, Math.ceil((v.deadline - ui.now()) / 1000));
      timer.textContent = `${left}s`;
      if (left <= 10 && left > 0 && left !== lastBeep) { lastBeep = left; clickTone(880, 0.04, 0.05); }
    };
    update();
    ticker = setInterval(update, 200);
    if (guesser) {
      // Tilt: screen up = correct, screen down = pass. The phone has to come back upright between words, so one tilt is one
      // mark, and a phone that is already tilted when the turn starts does not score a word by itself.
      let armed = false;
      let last = 0;
      tilt = (e) => {
        const zone = FH.tiltZone(e.beta, e.gamma);
        if (zone === "neutral") { armed = true; return; }
        const now = Date.now();
        if (!armed || !zone || now - last < 700) return;
        armed = false;
        last = now;
        ui.act({ type: "mark", result: zone });
      };
      window.addEventListener("deviceorientation", tilt);
    }
    return [stage];
  }

  function renderSummary(ui, v) {
    const got = v.history.filter((h) => h.correct).length;
    const last = v.round >= v.total;
    return [
      el("div", { className: "panel center" }, [
        el("h2", { text: v.skipped ? `${v.guesser} was away` : `${v.guesser} got ${got}` }),
        v.skipped ? null : el("div", { className: "fh-words" }, v.history.map((h) => el("div", { className: "fh-w" + (h.correct ? " ok" : "") }, [el("span", { text: h.correct ? "✓" : "✗" }), el("span", { text: h.word })]))),
      ]),
      scoreChips(v),
      el("button", { className: "btn", type: "button", style: "margin-top:14px;", text: last ? "See final scores" : "Next player", onClick: () => ui.act({ type: "next", round: v.round }) }),
    ];
  }

  function renderDone(ui, v) {
    const rows = [...v.players].sort((a, b) => b.score - a.score);
    return [
      el("div", { className: "panel center" }, [
        el("h2", { text: rows.length > 1 && rows[0].score === rows[1].score ? "A tie!" : `${rows[0].name} wins!` }),
        podium(rows.map((p) => ({ name: p.name, score: p.score })), "pts"),
      ]),
      ui.footer(),
    ];
  }

  return makeGame({
    id,
    engine: FH,
    title,
    localNames: ["", ""],
    localMin: 2,
    options: [
      { key: "deck", label: "Deck", choices: deckKeys.map((k) => [k, decks[k].name]) },
      { key: "seconds", label: "Turn length", choices: [[30, "30s"], [45, "45s"], [60, "60s"], [90, "90s"]] },
    ],
    rules,
    payload: (opts) => { const d = decks[opts.deck] || decks[deckKeys[0]]; return { deckName: d.name, words: d.words }; },
    render,
  });
}
