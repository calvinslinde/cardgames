// Cozy Chronicles: everyone secretly supplies a few words, the story is filled in, and each player draws one page of it.
// Then the storybook is read out a page at a time. The rules live in js/engines/storybook.js, the stories in
// js/story_templates.js, and the drawing pad in js/draw_pad.js. Finished books are kept in the Doodle Gallery.
import { el } from "../ui.js";
import { makeGame, turnBanner } from "../gamekit.js";
import { drawPad, picture } from "../draw_pad.js";
import * as SB from "../engines/storybook.js";
import { isNew, reduced } from "../fx.js";

let pad = null, padKey = "";
let draftKey = "";
let draft = {};                        // what is typed in each blank so far, kept when the screen redraws

const dots = (v) => el("div", { className: "chain-dots" }, v.players.map((p) => el("span", { className: "chain-dot" + (v.done.includes(p) ? " on" : ""), title: p })));

function render(ui) {
  ui.onDispose(() => { pad = null; padKey = ""; draft = {}; draftKey = ""; });
  const v = ui.view;
  if (v.phase === "words") return words(ui, v);
  if (v.phase === "draw") return drawing(ui, v);
  if (v.phase === "review") return page(ui, v);
  return finished(ui, v);
}

function words(ui, v) {
  if (v.submitted) {
    return [
      el("div", { className: "panel center" }, [el("h3", { text: "Words are in" }), el("p", { className: "muted", text: `Waiting for ${v.waiting.join(", ")}` }), dots(v)]),
    ];
  }
  const key = `${ui.me}`;
  if (draftKey !== key) { draftKey = key; draft = {}; }
  const fields = v.mine.map((b) => {
    const input = el("input", { type: "text", maxlength: "24", value: draft[b.key] || "", placeholder: "Type a word…", "aria-label": b.label, "data-keep": `sb-${b.key}`, autocomplete: "off", spellcheck: "false" });
    input.addEventListener("input", () => { draft[b.key] = input.value; button.disabled = !v.mine.every((x) => (draft[x.key] || "").trim()); });
    return el("label", { className: "sb-field" }, [el("span", { className: "sb-label", text: b.label }), input]);
  });
  const send = () => { const w = {}; for (const b of v.mine) w[b.key] = (draft[b.key] || "").trim(); if (v.mine.every((b) => w[b.key])) ui.act({ type: "words", words: w }); };
  const button = el("button", { type: "button", className: "btn", style: "margin-top:12px;", text: "Lock in my words", disabled: !v.mine.every((b) => (draft[b.key] || "").trim()), onClick: send });
  return [
    turnBanner(ui.local ? `${ui.me}: your words` : v.mine.length > 1 ? "Your secret words" : "Your secret word", false, v.title),
    el("div", { className: "panel" }, [...fields, button]),
  ];
}

function drawing(ui, v) {
  if (v.submitted) {
    return [el("div", { className: "panel center" }, [el("h3", { text: "Page handed in" }), el("p", { className: "muted", text: v.waiting.length ? `Waiting for ${v.waiting.join(", ")}` : "Everyone's in." }), dots(v)])];
  }
  const key = `${ui.me}`;
  if (!pad || padKey !== key) { pad = drawPad({}); padKey = key; }
  const mine = pad;
  const hand = async () => {
    if (mine.blank() && !(await ui.confirm("Hand in a blank page?", "Hand it in", "Keep drawing"))) return;
    ui.act({ type: "draw", image: mine.image(0.6) });
  };
  return [
    el("div", { className: "draw-stage" }, [
      el("div", { className: "draw-head" }, [
        el("div", { className: "dh-main chain-phrase" }, [
          el("span", { className: "dh-label chain-phrase-label", text: `${ui.local ? `${ui.me} · ` : ""}Illustrate · ${v.title}` }),
          el("div", { className: "dh-text small sb-sentence", text: `“${v.sentence}”` }),
        ]),
      ]),
      mine.node,
      el("div", { className: "draw-foot" }, [el("button", { type: "button", className: "btn", text: "Hand it in", onClick: hand })]),
    ]),
  ];
}

function page(ui, v) {
  const fresh = isNew("sb.page", v.page);
  if (fresh && !reduced()) setTimeout(() => { const n = document.querySelector(".sb-page"); if (n && n.scrollIntoView) n.scrollIntoView({ behavior: "smooth", block: "start" }); }, 60);
  const may = ui.local || ui.me === v.illustrator || ui.isHost;
  const last = v.page + 1 >= v.pages;
  return [
    el("div", { className: "chain-head" }, [el("div", { className: "chain-title", text: v.title }), el("div", { className: "chain-count", text: `Page ${v.page + 1} of ${v.pages}` })]),
    el("div", { className: "panel center sb-page" + (fresh ? " new" : "") }, [
      el("div", { className: "chain-author", text: `Illustrated by ${v.illustrator}` }),
      picture(v.drawing),
      el("div", { className: "sb-sentence big", text: `“${v.sentence}”` }),
    ]),
    may
      ? el("button", { type: "button", className: "btn", style: "margin-top:14px;", text: last ? "Close the book" : "Turn the page", onClick: () => ui.act({ type: "page", at: v.page }) })
      : el("p", { className: "muted center anim-pulse", style: "margin-top:14px;", text: `Waiting for ${v.illustrator} to turn the page…` }),
  ];
}

function finished(ui, v) {
  return [
    el("div", { className: "panel center" }, [
      el("h2", { text: "The End" }),
      el("p", { className: "sb-sentence", text: v.title }),
      el("p", { className: "muted", text: "It's saved in the Doodle Gallery." }),
    ]),
    ui.footer(),
  ];
}

export const start = makeGame({
  id: "chronicles",
  engine: SB,
  title: "Cozy Chronicles",
  localNames: ["", "", ""],
  localMin: 3,
  handoff: (v, state) => {
    if (v.phase !== "words" && v.phase !== "draw") return null;
    const who = SB.actor(state);
    return who ? { who, key: `${v.phase}:${who}` } : null;
  },
  rules: [
    "A story is chosen with one sentence for each player, with blanks in it. You can't see it yet.",
    "Everyone secretly gives a few words (a noun, an adjective, a verb...). When the last word is in, the sentences are filled in.",
    "Each player gets one sentence and draws that page. Nobody sees the others' sentences until the end.",
    "Then the storybook is read out a page at a time. Whoever drew a page turns it.",
    "On one phone, you pass it around for your words and then for your page. Finished books are saved in the Doodle Gallery.",
  ],
  render,
});
