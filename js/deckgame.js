// Draw-a-card decks (Would You Rather, Red Flag / Green Flag, Truth or Dare, Roasts, Rizz Roulette): the screens.
// The rules live in js/engines/deck.js, which the online server runs, so every phone shows the same card and two quick
// taps never skip one.
import { el, shuffle, store } from "./ui.js";
import { icons } from "./icons.js";
import { makeGame as makeKit, turnBanner } from "./gamekit.js";
import * as DECK from "./engines/deck.js";
import { isNew } from "./fx.js";

const TAG_ICON = {
  "Would You Rather": icons.wyr,
  "Never Have I Ever": icons.monkeys,
  "Truth": icons.truths,
  "Dare": icons.fire,
  "Challenge": icons.fire,
  "Most Likely To": icons.speak,
  "Red or Green?": icons.flags,
  "Rizz Challenge": icons.rizz,
  "Confession": icons.eyeOff,
  "Hot Take": icons.sparkles,
  "Custom": icons.pen,
};

export function makeGame({ title, source, saveKey }) {
  const id = (saveKey || "deck").split(".")[0];
  const isTod = title === "Truth or Dare" || title === "Zesty Truth or Dare";

  // The card pool for this deck: the built-in cards plus any custom decks switched on.
  function fullSource() {
    // Family ("cabin_") decks keep their own custom-card namespace so adult cards never surface in a family deck.
    const customKey = saveKey ? (saveKey.startsWith("cabin_") ? saveKey : saveKey.replace("zesty_", "")) : "";
    const enabled = customKey ? store.get(customKey + ".enabled_decks", ["core"]) : ["core"];
    const customDecks = customKey ? store.get(customKey + ".custom_decks", []) : [];
    let pool = [];
    if (enabled.includes("core")) pool = pool.concat(source);
    for (const deck of customDecks) {
      if (!enabled.includes(deck.id)) continue;
      pool = pool.concat((deck.responses || deck.cards || []).map((text) => ({ tag: deck.name, text })));
    }
    return pool.length ? pool : source;
  }

  // Cards you haven't seen come first (kept on this device), so a new game doesn't open with last time's cards.
  const seenKey = saveKey + ".seen";
  function ordered() {
    const pool = fullSource();
    let seen = new Set(store.get(seenKey, []));
    if (pool.every((c) => seen.has(c.text))) seen = new Set();
    return shuffle(pool.filter((c) => !seen.has(c.text))).concat(shuffle(pool.filter((c) => seen.has(c.text))));
  }
  function markSeen(text) {
    const list = store.get(seenKey, []);
    if (!list.includes(text)) { list.push(text); store.set(seenKey, list.slice(-5000)); }
  }

  function render(ui) {
    const v = ui.view;
    const nodes = [];
    if (v.tod && !ui.local) nodes.push(turnBanner(ui.canAct ? "Your turn" : `${v.player}'s turn`, ui.canAct));

    if (v.choosing) {
      if (ui.canAct) {
        nodes.push(el("div", { className: "panel center deck-choice" }, [
          el("button", { className: "btn success deck-pick", type: "button", onClick: () => ui.act({ type: "choose", kind: "truth" }) }, [
            el("span", { className: "dp-icon" }, [icons.truths()]), el("span", { text: "Truth" }),
          ]),
          el("button", { className: "btn error deck-pick", type: "button", onClick: () => ui.act({ type: "choose", kind: "dare" }) }, [
            el("span", { className: "dp-icon" }, [icons.fire()]), el("span", { text: "Dare" }),
          ]),
        ]));
      } else {
        nodes.push(el("div", { className: "panel center deck-card waiting" }, [el("div", { className: "deck-text muted anim-pulse", text: `${v.player} is choosing…` })]));
      }
      return nodes;
    }

    const card = v.card;
    markSeen(card.text);
    const fresh = isNew("deck.card", `${v.seq}`);
    const Icon = TAG_ICON[card.tag];
    nodes.push(el("div", { className: "deck-card" + (fresh ? " fresh" : ""), "data-tag": card.tag }, [
      el("span", { className: "deck-tag", "data-tag": card.tag }, [
        Icon ? el("span", { className: "dt-icon" }, [Icon()]) : null,
        el("span", { text: card.tag }),
      ]),
      el("div", { className: "deck-text", text: card.text }),
    ]));
    nodes.push(el("button", {
      className: "btn", type: "button",
      text: v.tod ? "Next player" : "Next card",
      onClick: () => ui.act({ type: "next", from: v.seq }),
    }));
    return nodes;
  }

  return makeKit({
    id,
    engine: DECK,
    title,
    icon: () => (TAG_ICON[title] ? TAG_ICON[title]() : icons.canoe()),
    noNames: true,
    options: [],
    rules: isTod
      ? [
        "Take turns. On your turn, choose Truth or Dare, and a card of that kind comes up for everyone.",
        "Read it out and do it (or answer it). Then tap Next player.",
        "The deck reshuffles by itself when it runs out. Cards you've already seen come last in a new game.",
      ]
      : [
        "A card comes up for everyone. Read it out and talk it over.",
        "Tap Next card for the next one. The deck reshuffles by itself when it runs out.",
        "Online, every phone (and the TV) shows the same card, and anyone can tap Next.",
        "Cards you've already seen come last in a new game.",
      ],
    payload: () => ({ cards: ordered(), tod: isTod }),
    render,
  });
}
