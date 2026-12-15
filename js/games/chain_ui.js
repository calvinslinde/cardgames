// The screens for the drawing-chain games (Telestrations and Telephone Doodles). The rules live in js/engines/chain.js, the
// drawing pad in js/draw_pad.js. Each game gives this file its own name, rules, options and starting phrases.
import { el } from "../ui.js";
import { makeGame, turnBanner } from "../gamekit.js";
import { drawPad, picture } from "../draw_pad.js";
import { clickTone } from "../dice_ui.js";
import { isNew, reduced } from "../fx.js";
import { STARTING_WORDS } from "../chain_words.js";

let ticker = null;
let pad = null;            // the drawing in progress; it survives redraws within one step
let padKey = "";
const shownAt = new Map(); // when a drawing first appeared on this phone, for Whisper mode
const draft = { key: "", text: "", own: "" };   // what is typed so far, kept when the screen redraws mid-sentence
const fresh = (key) => { if (draft.key !== key) { draft.key = key; draft.text = ""; draft.own = ""; } };

const stopLive = () => { if (ticker) { clearInterval(ticker); ticker = null; } };
const hash = (s) => { let h = 0; for (let i = 0; i < s.length; i++) { h = (h << 5) - h + s.charCodeAt(i); h |= 0; } return Math.abs(h); };

// Classified mode: some of the words in a phrase are blacked out.
function redact(text, step) {
  return text.split(" ").map((w, i) => (hash(text + i + step) % 100 < 45 ? "█".repeat(w.length) : w)).join(" ");
}

const LABEL = { choose: "Pick your secret phrase", write: "Write a phrase", draw: "Draw it", guess: "What is this?" };

export function makeChainGame({ id, engine, title, rules, options, words }) {
  const CH = engine;

  function render(ui) {
    stopLive();
    ui.onDispose(() => { stopLive(); pad = null; padKey = ""; });
    const v = ui.view;
    if (v.phase === "work") return work(ui, v);
    return reveal(ui, v);
  }

  // ── a step: pick/write, draw or guess ──
  function work(ui, v) {
    const me = ui.me || "";
    // a drawing step gets the whole screen: its label, phrase and clock share one header line instead of a banner and a pill
    const stage = !v.submitted && v.kind === "draw";
    const nodes = stage ? [] : [turnBanner(ui.local ? `${me}: ${LABEL[v.kind]}` : LABEL[v.kind], false, `Step ${v.step + 1} of ${v.n}`)];
    const clock = v.deadline ? el("div", { className: "chain-clock" }) : null;
    if (clock && !stage) nodes.push(clock);

    let autosend = null;                                 // what to hand in if the clock runs out
    if (v.submitted) {
      nodes.push(el("div", { className: "panel center" }, [
        el("h3", { text: "Handed in" }),
        el("p", { className: "muted", text: v.waiting.length ? `Waiting for ${v.waiting.join(", ")}` : "Everyone's in." }),
        el("div", { className: "chain-dots" }, v.players.map((p) => el("span", { className: "chain-dot" + (v.done.includes(p) ? " on" : ""), title: p }))),
      ]));
    } else if (v.kind === "choose") nodes.push(chooseCard(ui, v));
    else if (v.kind === "write") { const c = textCard(ui, v, "Write a phrase", "Anything at all. The next player will draw it."); nodes.push(c.node); autosend = c.value; }
    else if (v.kind === "guess") { const c = textCard(ui, v, "What do you see?", null, true); nodes.push(c.node); autosend = c.value; }
    else { const c = drawCard(ui, v, clock); nodes.push(c.node); autosend = c.value; }

    if (clock) {
      const tick = () => {
        const left = Math.max(0, Math.ceil((v.deadline - ui.now()) / 1000));
        clock.textContent = `${left}s`;
        clock.classList.toggle("low", left <= 10);
        if (left <= 1 && autosend && !v.submitted) {                    // hand in what there is before the clock cuts it off
          const content = autosend();
          autosend = null;
          if (content) ui.act({ type: "submit", step: v.step, content });
        }
      };
      tick();
      ticker = setInterval(tick, 250);
    }
    return nodes;
  }

  function chooseCard(ui, v) {
    fresh(`${ui.me}:${v.step}`);
    const own = el("input", { type: "text", maxlength: "80", value: draft.own, placeholder: "Or write your own…", "aria-label": "Your own phrase", "data-keep": "chain-own", enterkeyhint: "send", onInput: (e) => { draft.own = e.target.value; } });
    const send = (text) => { const t = String(text || "").trim(); if (t) ui.act({ type: "submit", step: v.step, content: t }); };
    own.addEventListener("keydown", (e) => { if (e.key === "Enter") send(own.value); });
    return el("div", { className: "panel center" }, [
      el("div", { className: "chain-choices" }, v.choices.map((w) => el("button", { type: "button", className: "chain-choice", text: w, onClick: () => send(w) }))),
      el("div", { className: "chain-own" }, [own, el("button", { type: "button", className: "btn ghost small", text: "Use mine", onClick: () => send(own.value) })]),
    ]);
  }

  // Writing a phrase, or guessing what a drawing shows.
  function textCard(ui, v, placeholder, hint, withPicture = false) {
    const cfg = v.opt;
    fresh(`${ui.me}:${v.step}`);
    const input = el("input", { type: "text", maxlength: "100", value: draft.text, placeholder: cfg.chaos === "threewords" ? "Three words at most…" : placeholder, "aria-label": placeholder, "data-keep": "chain-text", enterkeyhint: "send" });
    input.addEventListener("input", () => {
      if (cfg.chaos === "threewords") { const w = input.value.trim().split(/\s+/).filter(Boolean); if (w.length > 3) input.value = w.slice(0, 3).join(" "); }
      draft.text = input.value;
    });
    const send = () => { const t = input.value.trim(); if (t) ui.act({ type: "submit", step: v.step, content: t }); };
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") send(); });
    const body = [];
    if (withPicture && v.prompt) {
      const rotate = cfg.chaos === "rorschach" ? [0, 90, 180, 270][hash(`${ui.me}${v.step}`) % 4] : 0;
      const blur = cfg.chaos === "rorschach" ? Math.max(4, cfg.blur) : cfg.blur;
      const key = `${ui.me}:${v.step}`;
      if (!shownAt.has(key)) shownAt.set(key, Date.now());
      const hidden = cfg.chaos === "whisper" && Date.now() - shownAt.get(key) > 5000;
      const img = picture(v.prompt.content, { blur: hidden ? 30 : blur, rotate });
      if (hidden) img.style.filter = "blur(30px) brightness(0.1)";
      else if (cfg.chaos === "whisper" && v.prompt.content) setTimeout(() => { img.style.filter = "blur(30px) brightness(0.1)"; }, Math.max(0, 5000 - (Date.now() - shownAt.get(key))));
      body.push(img);
      if (cfg.chaos === "whisper") body.push(el("p", { className: "chain-note", text: "It fades in a few seconds." }));
    } else if (hint) body.push(el("p", { className: "muted chain-hint", text: hint }));
    body.push(input, el("button", { type: "button", className: "btn", style: "margin-top:10px;", text: "Hand it in", onClick: send }));
    if (!input.value) setTimeout(() => { if (document.activeElement === document.body) input.focus(); }, 120);
    return { node: el("div", { className: "panel" }, body), value: () => input.value.trim() };
  }

  function drawCard(ui, v, clock) {
    const cfg = v.opt;
    const key = `${ui.me}:${v.step}`;
    if (!pad || padKey !== key) {
      pad = drawPad({ night: cfg.style === "night", mirror: cfg.style === "mirror", big: cfg.style === "impressionist" });
      padKey = key;
    }
    let phrase = v.prompt && v.prompt.content ? v.prompt.content : "";
    if (cfg.chaos === "classified") phrase = redact(phrase, v.step);
    const mine = pad;
    const hand = async () => {
      if (mine.blank() && !(await ui.confirm("Hand in a blank drawing?", "Hand it in", "Keep drawing"))) return;
      ui.act({ type: "submit", step: v.step, content: mine.image(0.6) });
    };
    return {
      node: el("div", { className: "draw-stage" }, [
        el("div", { className: "draw-head" }, [
          el("div", { className: "dh-main chain-phrase" }, [
            el("span", { className: "dh-label chain-phrase-label", text: `${ui.local ? `${ui.me} · ` : ""}Draw · step ${v.step + 1} of ${v.n}` }),
            el("div", { className: "dh-text chain-phrase-text", text: phrase || "anything you like" }),
          ]),
          clock,
        ]),
        mine.node,
        el("div", { className: "draw-foot" }, [el("button", { type: "button", className: "btn", text: "Hand it in", onClick: hand })]),
      ]),
      value: () => (mine.blank() ? "" : mine.image(0.6)),
    };
  }

  // ── the reveal: one entry at a time ──
  function reveal(ui, v) {
    const r = v.reveal;
    const pos = r.chain * v.n + r.shown;
    const fresh = isNew("chain.reveal", pos);
    const done = ui.done;
    const newest = r.entries[r.entries.length - 1];
    if (fresh && v.opt.tts && newest.type === "text" && "speechSynthesis" in window) {
      try { window.speechSynthesis.cancel(); window.speechSynthesis.speak(new SpeechSynthesisUtterance(newest.content)); } catch (_) { /* optional */ }
    }
    const cards = r.entries.map((e, k) => el("div", { className: "chain-entry" + (k === r.entries.length - 1 && fresh ? " new" : "") }, [
      el("div", { className: "chain-author", text: e.author }),
      e.type === "text" ? el("div", { className: "chain-text", text: `“${e.content}”` }) : picture(e.content),
    ]));
    if (fresh && !reduced()) setTimeout(() => { const n = document.querySelector(".chain-entry.new"); if (n && n.scrollIntoView) n.scrollIntoView({ behavior: "smooth", block: window.matchMedia("(orientation: landscape)").matches ? "nearest" : "center", inline: "center" }); }, 80);

    if (done) {
      return [
        el("div", { className: "panel center" }, [el("h2", { text: "That's every chain" }), el("p", { className: "muted", text: "They're saved in the Doodle Gallery." })]),
        ui.footer(),
      ];
    }
    const mayAdvance = ui.local || ui.me === r.owner || ui.isHost;
    const more = r.shown < r.total;
    const lastChain = r.chain + 1 >= r.chains;
    const label = more ? "Next" : lastChain ? "Finish" : "Next chain";
    return [
      el("div", { className: "chain-head" }, [el("div", { className: "chain-title", text: `${r.owner}'s chain` }), el("div", { className: "chain-count", text: `${r.chain + 1} of ${r.chains}` })]),
      el("div", { className: "chain-entries" }, cards),
      mayAdvance
        ? el("div", { className: "chain-next" }, [el("button", { type: "button", className: "btn", text: label, onClick: () => ui.act({ type: "reveal", at: pos }) })])
        : el("p", { className: "muted center anim-pulse", style: "margin-top:14px;", text: `Waiting for ${r.owner} to carry on…` }),
    ];
  }

  // pass the phone before each player's turn on one phone
  const handoff = (v, state) => {
    if (v.phase !== "work") return null;
    const who = CH.actor(state);
    return who ? { who, key: `${v.step}:${who}` } : null;
  };

  return makeGame({
    id, engine: CH, title,
    localNames: ["", "", ""], localMin: 3,
    options,
    payload: () => ({ words: words ? STARTING_WORDS : [], monkey: localStorage.getItem("lakehouse.weird_unlocked") === "true" }),
    rules, handoff, render,
  });
}
