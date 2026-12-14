// Builds the deck a card game is played with, from this device's settings: which decks are on, which single cards are
// filtered out, and the custom cards people have written (including ones synced from other devices).
import { store } from "./ui.js";
import { CUSTOM_CARD_TEXT } from "./data.js";

export function compileDecks(cfg) {
  const key = cfg.saveKey;
  const enabled = store.get(key + ".enabled_decks", ["core"]);
  const customDecks = store.get(key + ".custom_decks", []);
  const offPrompts = store.get(key + ".disabled_prompts", []);
  const offResponses = store.get(key + ".disabled_responses", []);

  let prompts = [];
  let responses = [];
  if (enabled.includes("core")) {
    prompts = cfg.prompts.filter((p) => !offPrompts.includes(p.text));
    responses = cfg.responses.filter((c) => c !== CUSTOM_CARD_TEXT && !offResponses.includes(c));
  }
  for (const deck of customDecks) {
    if (!enabled.includes(deck.id)) continue;
    const dp = (deck.prompts || []).map((p) => {
      if (typeof p === "string") return { text: p.replace(/_/g, "_______"), pick: Math.max(1, (p.match(/_/g) || []).length) };
      return p;
    }).filter((p) => p && p.text && !offPrompts.includes(p.text));
    prompts = prompts.concat(dp);
    responses = responses.concat((deck.responses || deck.cards || []).filter((c) => !offResponses.includes(c)));
  }
  // Cards written during play and kept for good (they sync between a person's devices).
  const savedPrompts = store.get(key + ".custom_prompts", []);
  const savedCards = store.get(key + ".custom_cards", []);
  prompts = prompts.concat(savedPrompts.filter((p) => p && p.text && !offPrompts.includes(p.text)));
  responses = responses.concat(savedCards.filter((c) => typeof c === "string" && c.trim() && !offResponses.includes(c)));

  // nothing switched on: fall back to the main deck
  if (!prompts.length) prompts = cfg.prompts.filter((p) => !offPrompts.includes(p.text));
  if (!responses.length) responses = cfg.responses.filter((c) => c !== CUSTOM_CARD_TEXT && !offResponses.includes(c));
  return { prompts: dedupe(prompts, (p) => p.text), responses: dedupe(responses, (c) => c) };
}

function dedupe(list, keyOf) {
  const seen = new Set();
  return list.filter((x) => { const k = keyOf(x); if (seen.has(k)) return false; seen.add(k); return true; });
}
