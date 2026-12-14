// Telestrations: a secret phrase is drawn, guessed, drawn again... and the booklets are read out at the end. The screens are
// shared with Telephone Doodles in js/games/chain_ui.js and the rules are in js/engines/chain.js.
import { makeChainGame } from "./chain_ui.js";
import * as T from "../engines/telestrations.js";

export const start = makeChainGame({
  id: "telestrations",
  engine: T,
  title: "Telestrations",
  words: true,
  options: [
    { key: "writeSeconds", onlineOnly: true, label: "Writing timer", choices: [[0, "None"], [30, "30s"], [60, "60s"], [90, "90s"]] },
    { key: "drawSeconds", onlineOnly: true, label: "Drawing timer", choices: [[0, "None"], [60, "60s"], [90, "90s"], [120, "2 min"]] },
  ],
  rules: [
    "Everyone starts with a secret phrase: pick one of three, or write your own.",
    "Booklets rotate one seat every round. If you get a phrase, draw it. If you get a drawing, write what you think it shows.",
    "That repeats until every booklet has been through every player.",
    "Then each booklet is read out, one entry at a time, so you can watch the phrase turn into something else. Whoever started a booklet reads it out.",
    "On one phone, you pass it around for every turn. Online, everyone plays at the same time. With a timer on, anything not handed in is filled in for you.",
  ],
});
