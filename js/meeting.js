// Most Likely To (Cabin and Zesty): the screens. The rules live in js/engines/mlt.js, which the online server runs.
// Everyone votes secretly on their own phone at the same time (the old online version only let the host vote).
import { el } from "./ui.js";
import { icons } from "./icons.js";
import { store } from "./ui.js";
import { makeGame as makeKit, turnBanner, podium } from "./gamekit.js";
import * as MLT from "./engines/mlt.js";

// The prompts for this game, from this device's deck settings (decks switched on, custom decks).
function promptsFor(cfg) {
  const saveKey = cfg.saveKey;
  // Family ("cabin_") decks keep their own custom-card namespace so adult cards can never surface in a family one.
  const customKey = saveKey ? (saveKey.startsWith("cabin_") ? saveKey : saveKey.replace("zesty_", "")) : "";
  const enabled = customKey ? store.get(customKey + ".enabled_decks", ["core"]) : ["core"];
  const customDecks = customKey ? store.get(customKey + ".custom_decks", []) : [];
  let pool = [];
  if (enabled.includes("core")) pool = pool.concat(cfg.source);
  for (const deck of customDecks) if (enabled.includes(deck.id)) pool = pool.concat(deck.prompts || []);
  if (!pool.length) pool = cfg.source;
  return pool;
}

export function makeGame(cfg) {
  const id = cfg.saveKey && cfg.saveKey.startsWith("cabin_") ? "cabin_meeting" : "meeting";

  function render(ui) {
    const v = ui.view;
    if (v.phase === "done") return renderDone(ui, v);
    if (v.phase === "reveal") return renderReveal(ui, v);
    return renderVote(ui, v);
  }

  function renderVote(ui, v) {
    const me = ui.me;
    const nodes = [turnBanner(ui.local ? `${me} votes` : v.myVote ? "Vote cast" : "Who is it?", !v.myVote)];
    nodes.push(el("div", { className: "panel center" }, [
      el("div", { className: "gk-label", style: "text-align:center; margin-top:0;", text: "Who is most likely to" }),
      el("div", { className: "play-card prompt mlt-card" }, [el("span", { text: v.prompt })]),
    ]));
    if (!ui.watching) {
      nodes.push(el("div", { className: "menu" }, v.players.filter((p) => p.name !== me).map((p) => el("button", {
        type: "button", className: "tile" + (v.myVote === p.name ? " picked" : ""), "aria-pressed": v.myVote === p.name ? "true" : "false",
        onClick: () => ui.act({ type: "vote", target: p.name }),
      }, [
        el("div", { className: "icon", style: "width:36px; height:36px;" }, [icons.truths()]),
        el("div", { className: "meta" }, [el("h3", { text: p.name })]),
      ]))));
    }
    if (!ui.local) nodes.push(el("div", { className: "cah-status" }, v.players.map((p) => el("span", { className: "cah-pill" + (v.voted.includes(p.name) ? " in" : "") }, [(v.voted.includes(p.name) ? "✓ " : "") + p.name]))));
    return nodes;
  }

  function renderReveal(ui, v) {
    const r = v.result;
    return [
      el("div", { className: "panel center" }, [
        el("h2", { text: r.tie ? "Standoff!" : `${r.ejected[0]} was ejected` }),
        r.tie ? el("p", { className: "muted", text: `${r.ejected.join(" & ")} tied. Nobody goes.` }) : null,
        el("div", { className: "scoreboard", style: "margin-top:12px;" }, r.counts.map((c) => el("div", { className: "score-row" + (r.ejected.includes(c.name) ? " leader" : "") }, [
          el("span", { className: "nm", text: (r.ejected.includes(c.name) && !r.tie ? "🚪 " : "") + c.name }),
          el("span", { className: "pts", text: `${c.votes} vote${c.votes === 1 ? "" : "s"}` }),
        ]))),
      ]),
      el("button", { className: "btn", type: "button", text: "Next round", onClick: () => ui.act({ type: "next" }) }),
      ui.isHost ? el("button", { className: "btn ghost", type: "button", style: "margin-top:8px;", text: "End game", onClick: () => ui.act({ type: "end" }) }) : null,
    ];
  }

  function renderDone(ui, v) {
    const rows = [...v.players].sort((a, b) => b.sus - a.sus);
    return [
      el("div", { className: "panel center" }, [
        el("h2", { text: rows[0].sus > 0 ? `${rows[0].name} is the prime suspect` : "No suspects" }),
        podium(rows.map((p) => ({ name: p.name, score: p.sus })), "sus"),
      ]),
      ui.footer(),
    ];
  }

  return makeKit({
    id,
    engine: MLT,
    title: cfg.title,
    icon: () => icons.meeting(),
    theme: "spaceship-theme",
    localNames: ["", "", ""],
    localMin: 3,
    options: [],
    rules: [
      "Each round a prompt appears: \"Who is most likely to…\".",
      "Everyone votes for the player it fits best, secretly and all at once. You can't vote for yourself.",
      "When the last vote is in, the tallies are shown. The single player with the most votes is ejected and earns a sus point. A tie ejects nobody.",
      "Play as many rounds as you like. The host ends the game, and the player with the most sus points is the prime suspect.",
      "Pass and play: the phone asks you to hand it over before each person votes so ballots stay secret.",
    ],
    payload: () => ({ prompts: promptsFor(cfg) }),
    handoff: (v, state) => {
      if (v.phase !== "vote") return null;
      const who = MLT.actor(state);
      return who ? { who, key: `${v.round}:${who}` } : null;
    },
    render,
  });
}
