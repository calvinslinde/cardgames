// Lake House Doodles (Telephone Doodles): write anything, someone draws it, someone else writes what they see... with a clock on
// every step and optional twists. The screens are shared with Telestrations in js/games/chain_ui.js; the rules are in
// js/engines/chain.js. Finished games are kept in the Doodle Gallery.
import { makeChainGame } from "./games/chain_ui.js";
import * as G from "./engines/gartic.js";

export const start = makeChainGame({
  id: "gartic",
  engine: G,
  title: "Telephone Doodles",
  words: false,
  options: [
    { key: "writeSeconds", onlineOnly: true, label: "Writing timer", choices: [[30, "30s"], [60, "60s"], [90, "90s"], [0, "None"]] },
    { key: "drawSeconds", onlineOnly: true, label: "Drawing timer", choices: [[60, "60s"], [90, "90s"], [120, "2 min"], [0, "None"]] },
    { key: "style", label: "Drawing twist", choices: [["normal", "Normal"], ["mirror", "Mirror"], ["night", "Night"], ["impressionist", "Big brush"], ["speeddemon", "Speed demon"]] },
    { key: "chaos", label: "Chaos", choices: [["none", "None"], ["rorschach", "Rorschach"], ["whisper", "Whisper"], ["classified", "Classified"], ["threewords", "Three words"]] },
    { key: "blur", label: "Blur drawings", choices: [[0, "Off"], [5, "A little"], [10, "Some"], [20, "A lot"]] },
    { key: "tts", label: "Read aloud", toggle: true },
  ],
  rules: [
    "Everyone writes a phrase. Then the chains rotate one seat each round: if you get a phrase, draw it; if you get a drawing, write what you think it is.",
    "At the end each chain is shown one entry at a time, starting with the phrase it began with. Whoever started a chain reads it out.",
    "Twists: Mirror flips your canvas, Night draws on black, Big brush has only fat brushes, Speed demon gives you 15 seconds to write and 20 to draw.",
    "Chaos: Rorschach turns and blurs the drawing you get, Whisper hides it after 5 seconds, Classified blacks out words in the phrase you must draw, Three words limits every phrase.",
    "Anything not handed in when the clock runs out is filled in for you. Finished games are saved to the Doodle Gallery.",
  ],
});
