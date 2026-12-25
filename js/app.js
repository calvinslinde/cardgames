// Lake House Card Games — app shell, home menu, routing, PWA wiring.
import { el, mount, toast, HTTP_BASE, WS_BASE } from "./ui.js";
import { APP_VERSION } from "./version.js";
import { makeGame as makeCardGame } from "./cam.js";
import * as meeting from "./meeting.js";
import { makeGame as makeDeck } from "./deckgame.js";
import { PROMPTS, RESPONSES, NORMAL_PROMPTS, NORMAL_RESPONSES, FAMILY_PROMPTS, FAMILY_RESPONSES, CAMPFIRE_ROASTS, LAKE_TRUTHS, WOULD_YOU_RATHER, MOST_LIKELY, RED_GREEN, RIZZ_ROULETTE, COZY_WOULD_YOU_RATHER, COZY_MOST_LIKELY, COZY_RED_GREEN, COZY_CAMPFIRE_ROASTS, COZY_TRUTHS_DARES, ZESTY_TRUTHS_DARES } from "./data.js";
import { openCustomCardsManager } from "./custom_cards_ui.js";
import { ensureZestyDecks } from "./zesty_decks.js";
import * as catchphrase from "./catchphrase.js";
import { pullFromCloud } from "./cloud_sync.js";
import * as gartic from "./gartic.js";
import * as gallery from "./gallery.js";
import { icons } from "./icons.js";
import { starters, nav } from "./registry.js";
import { start as startYahtzee } from "./games/yahtzee.js";
import { start as startFarkle } from "./games/farkle.js";
import { start as startLiarsDice } from "./games/liars_dice.js";
import { start as startHearts } from "./games/hearts.js";
import { start as startSpades } from "./games/spades.js";
import { start as startEuchre } from "./games/euchre.js";
import { start as startCheckers } from "./games/checkers.js";
import { start as startGinRummy } from "./games/ginrummy.js";
import { start as startCribbage } from "./games/cribbage.js";
import { start as startMancala } from "./games/mancala.js";
import { start as startCodeBreaker } from "./games/codebreaker.js";
import { start as startSeaBattle } from "./games/seabattle.js";
import { start as startDominoes } from "./games/dominoes.js";
import { start as startBackgammon } from "./games/backgammon.js";
import { start as startDotsBoxes } from "./games/dotsboxes.js";
import { start as startOhHell } from "./games/ohhell.js";
import { start as startCrazyEights } from "./games/crazyeights.js";
import { startStandaloneRoller as startDiceRoller } from "./games/dice_hub.js";
import { start as startQuiplash } from "./games/quiplash.js";
import { start as startTelestrations } from "./games/telestrations.js";
import { start as startScribblio } from "./games/scribblio.js";
import { start as startHeadsup } from "./games/headsup.js";
import { start as startCharades } from "./games/charades.js";
import { start as startChronicles } from "./games/picture_book.js";
import { start as startTVHost } from "./games/tv_host.js";
import { start as startBlankSlate } from "./games/blank_slate.js";

// Force wholesome normal mode on every app restart/page load
localStorage.setItem("lakehouse.weird_unlocked", "false");

// Pull any cards other devices have added — fire-and-forget, merges silently into localStorage.
pullFromCloud();

let deferredInstall = null;

// The Zesty decks are not stored in this repository. They are downloaded once
// (then kept on the device) the first time a Zesty game starts.
const zesty = (start) => async (home) => {
  const ok = await ensureZestyDecks();
  if (!ok) { toast("Connect to the internet once to download the Zesty decks."); return; }
  return start(home);
};

const monkeys = zesty(makeCardGame({
  title: "Cards Against Monkeys", icon: icons.monkeys,
  prompts: PROMPTS, responses: RESPONSES,
  winnerTitle: "Goon Commander",
  blurb: "A chronically-online party game. One player is the Card Czar each round; everyone else fills in the blank with their funniest card. The Czar picks the winner. Pass the device around — hands stay secret.",
  footer: "Chronically online humor. Best with friends who can take a joke.",
  saveKey: "cam.game.v1", namesKey: "cam.names.v1", targetKey: "cam.target", physicalKey: "cam.physical",
}));

const combinedCabinPrompts = [...NORMAL_PROMPTS, ...FAMILY_PROMPTS];
const combinedCabinResponses = [
  "✍️ [Write your own answer...]",
  ...NORMAL_RESPONSES.filter(r => r !== "✍️ [Write your own answer...]"),
  ...FAMILY_RESPONSES.filter(r => r !== "✍️ [Write your own answer...]")
];

const cabin = makeCardGame({
  title: "Cabin Fever", icon: icons.cabin,
  prompts: combinedCabinPrompts, responses: combinedCabinResponses,
  winnerTitle: "Round Winner",
  blurb: "A cozy and unhinged fill-in-the-blank party game. Complete prompts using your funniest response cards; the judge decides the winner. Pass the device, hands stay secret.",
  footer: "Absurd, witty, and cozy card-game humor.",
  saveKey: "cabin.game.v1", namesKey: "cabin.names.v1", targetKey: "cabin.target", physicalKey: "cabin.physical",
});
const rizzRoulette = zesty(makeDeck({ title: "Rizz Roulette", source: RIZZ_ROULETTE, saveKey: "rizz.game.v1" }));
const cozyWouldYouRather = makeDeck({ title: "Cabin Would You Rather", source: COZY_WOULD_YOU_RATHER, saveKey: "cabin_wyr.game.v1" });
const zestyWouldYouRather = zesty(makeDeck({ title: "Zesty Would You Rather", source: WOULD_YOU_RATHER, saveKey: "wyr.game.v1" }));
const cozyRedGreen = makeDeck({ title: "Cabin Red Flag / Green Flag", source: COZY_RED_GREEN, saveKey: "cabin_flags.game.v1" });
const zestyRedGreen = zesty(makeDeck({ title: "Zesty Red Flag / Green Flag", source: RED_GREEN, saveKey: "flags.game.v1" }));
const cozyTruths = makeDeck({ title: "Truth or Dare", source: COZY_TRUTHS_DARES, saveKey: "truths.game.v1" });
const zestyTruths = zesty(makeDeck({ title: "Zesty Truth or Dare", source: ZESTY_TRUTHS_DARES, saveKey: "zesty_truths.game.v1" }));
const cozyRoasts = makeDeck({ title: "Cabin Roasts", source: COZY_CAMPFIRE_ROASTS, saveKey: "cabin_roasts.game.v1" });
const zestyRoasts = zesty(makeDeck({ title: "Zesty Roasts", source: CAMPFIRE_ROASTS, saveKey: "roasts.game.v1" }));
const cozyMeeting = meeting.makeGame({ title: "Cabin Most Likely To", source: COZY_MOST_LIKELY, saveKey: "cabin_meeting.game.v1" });
const zestyMeeting = zesty(meeting.makeGame({ title: "Zesty Most Likely To", source: MOST_LIKELY, saveKey: "meeting.game.v1" }));


const GAME_STARTERS = {
          scribblio: startScribblio, gartic: h => gartic.start(h),
          chronicles: startChronicles, quiplash: startQuiplash,
          telestrations: startTelestrations, blank_slate: startBlankSlate,
          farkle: startFarkle, headsup: startHeadsup, charades: startCharades,
          liars_dice: startLiarsDice, yahtzee: startYahtzee, hearts: startHearts, spades: startSpades, euchre: startEuchre, checkers: startCheckers, ginrummy: startGinRummy, cribbage: startCribbage, mancala: startMancala, codebreaker: startCodeBreaker, seabattle: startSeaBattle, dominoes: startDominoes, backgammon: startBackgammon, dotsboxes: startDotsBoxes, ohhell: startOhHell, crazyeights: startCrazyEights,
          catchphrase: catchphrase.start,
          // Cozy and Zesty Most Likely To are separate decks — routing every
          // "meeting" room to the Zesty one silently swapped the deck.
          meeting: h => zestyMeeting(h), cabin_meeting: h => cozyMeeting(h),
          // Listed in GAME_LABELS but previously had no handler, so joining a
          // Cards Against Monkeys / Cabin Fever room was always refused.
          cam: monkeys, cabin: cabin,
          // Deck games are reachable from the browser now too.
          rizz: rizzRoulette,
          cabin_wyr: cozyWouldYouRather, wyr: zestyWouldYouRather,
          cabin_flags: cozyRedGreen, flags: zestyRedGreen,
          truths: cozyTruths, zesty_truths: zestyTruths,
          cabin_roasts: cozyRoasts, roasts: zestyRoasts,
        };

Object.assign(starters, GAME_STARTERS);
nav.main = () => home();

const GAMES = [
  {
    id: "cabin", icon: icons.cabin, title: "Cabin Fever",
    blurb: "Complete prompts using your funniest response cards. The judge decides the winner. 3+ players.",
    start: cabin,
    familyFriendly: true,
    badgeColor: "linear-gradient(145deg, hsl(24,88%,58%), hsl(24,78%,40%))",
  },
  {
    id: "cam", icon: icons.monkeys, title: "Cards Against Monkeys",
    blurb: "Fill in the blanks to complete prompts using response cards. Features internet culture topics. 3+ players.",
    start: monkeys,
    familyFriendly: false,
    badgeColor: "linear-gradient(145deg, hsl(340,70%,50%), hsl(340,62%,34%))",
  },
  {
    id: "cabin_wyr", icon: icons.wyr, title: "Cabin Would You Rather",
    blurb: "Read a clean, cozy dilemma with two choices, and have players vote on their preference. 2+ players.",
    start: cozyWouldYouRather,
    familyFriendly: true,
    badgeColor: "linear-gradient(145deg, hsl(36,70%,50%), hsl(36,60%,34%))",
  },
  {
    id: "wyr", icon: icons.wyr, title: "Zesty Would You Rather",
    blurb: "Read an unhinged, chronically-online dilemma with two sussy choices, and vote. 2+ players.",
    start: zestyWouldYouRather,
    familyFriendly: false,
    badgeColor: "linear-gradient(145deg, hsl(36,90%,55%), hsl(36,80%,38%))",
  },
  {
    id: "cabin_meeting", icon: icons.meeting, title: "Cabin Most Likely To",
    blurb: "Identify the suspect! Vote on which player is most likely to match a clean cabin prompt. 3+ players.",
    start: cozyMeeting,
    familyFriendly: true,
    badgeColor: "linear-gradient(145deg, hsl(207,62%,46%), hsl(207,52%,30%))",
  },
  {
    id: "meeting", icon: icons.meeting, title: "Zesty Most Likely To",
    blurb: "Initiate voting protocol! Vote on which crewmate is the most suspicious or zesty. 3+ players.",
    start: zestyMeeting,
    familyFriendly: false,
    badgeColor: "linear-gradient(145deg, hsl(207,82%,56%), hsl(207,72%,38%))",
  },
  {
    id: "cabin_flags", icon: icons.flags, title: "Cabin Red / Green Flag",
    blurb: "Discuss and judge funny, normal-life character traits as positive, negative, or neutral. 2+ players.",
    start: cozyRedGreen,
    familyFriendly: true,
    badgeColor: "linear-gradient(145deg, hsl(116,45%,38%), hsl(116,38%,24%))",
  },
  {
    id: "flags", icon: icons.flags, title: "Zesty Red / Green Flag",
    blurb: "Discuss and judge chronically-online, sussy, and zesty traits. 2+ players.",
    start: zestyRedGreen,
    familyFriendly: false,
    badgeColor: "linear-gradient(145deg, hsl(116,55%,48%), hsl(116,48%,32%))",
  },
  {
    id: "truths", icon: icons.truths, title: "Cabin Truth or Dare",
    blurb: "Choose between answering a clean truth question or completing a goofy cabin dare. Suitable for any group size.",
    start: cozyTruths,
    familyFriendly: true,
    badgeColor: "linear-gradient(145deg, hsl(48,70%,45%), hsl(48,60%,30%))",
  },
  {
    id: "zesty_truths", icon: icons.fire, title: "Zesty Truth or Dare",
    blurb: "The adult version of Truth or Dare. Choose between revealing sussy secrets or doing exotic dares. 2+ players.",
    start: zestyTruths,
    familyFriendly: false,
    badgeColor: "linear-gradient(145deg, hsl(340,85%,55%), hsl(340,75%,38%))",
  },
  {
    id: "cabin_roasts", icon: icons.roasts, title: "Cabin Roasts",
    blurb: "Lighthearted group roasts, clean dares, and funny social dilemmas. 3+ players.",
    start: cozyRoasts,
    familyFriendly: true,
    badgeColor: "linear-gradient(145deg, hsl(18,65%,45%), hsl(18,55%,30%))",
  },
  {
    id: "roasts", icon: icons.roasts, title: "Zesty Roasts",
    blurb: "Absurd group roasts, edgy dares, and unhinged campfire dilemmas. 3+ players.",
    start: zestyRoasts,
    familyFriendly: false,
    badgeColor: "linear-gradient(145deg, hsl(18,85%,55%), hsl(18,75%,38%))",
  },
  {
    id: "rizz", icon: icons.rizz, title: "Rizz Roulette",
    blurb: "Draw cards to complete interactive zesty dares, confess secrets, or defend hot takes. 2+ players.",
    start: rizzRoulette,
    familyFriendly: false,
    badgeColor: "linear-gradient(145deg, hsl(310,65%,52%), hsl(310,55%,36%))",
  },
  {
    id: "catchphrase", icon: icons.catchphrase, title: "Catchphrase",
    blurb: "Describe the phrase, pass it on, and don't be the team holding the phone when the clock runs out. Two teams, online or on one phone.",
    start: catchphrase.start,
    familyFriendly: true,
    badgeColor: "linear-gradient(145deg, hsl(270,60%,58%), hsl(270,52%,40%))",
  },
  {
    id: "doodles", icon: icons.doodles, title: "Telephone Doodles",
    blurb: "Write it, draw it, describe it, and watch the phrase fall apart. 3-10 players, online or on one phone.",
    start: (home) => gartic.start(home),
    familyFriendly: true,
    badgeColor: "linear-gradient(145deg, hsl(170,60%,45%), hsl(170,52%,30%))",
  },
  {
    id: "quiplash", icon: icons.meeting, title: "Quiplash",
    blurb: "Write hilarious answers to wacky prompts, then pass the device secretly to vote on the funniest combination. 3-8 players.",
    start: startQuiplash,
    familyFriendly: true,
    badgeColor: "linear-gradient(145deg, hsl(195,75%,48%), hsl(195,65%,32%))",
  },
  {
    id: "telestrations", icon: icons.doodles, title: "Telestrations",
    blurb: "A telephone chain of drawings and guesses. See how the phrase mutates by the end. 3-10 players, online or on one phone.",
    start: startTelestrations,
    familyFriendly: true,
    badgeColor: "linear-gradient(145deg, hsl(140,55%,44%), hsl(140,48%,30%))",
  },
  {
    id: "scribblio", icon: icons.sibling, title: "Scribbl.io",
    blurb: "One player draws a secret word while everyone else races to guess it. 2-10 players, online or on one phone.",
    start: startScribblio,
    familyFriendly: true,
    badgeColor: "linear-gradient(145deg, hsl(155,58%,42%), hsl(155,50%,28%))",
  },
  {
    id: "headsup", icon: icons.rizz, title: "Heads Up",
    blurb: "Forehead word guessing game! Hold the phone to your head and guess words from your friends' clues. 2+ players.",
    start: startHeadsup,
    familyFriendly: true,
    badgeColor: "linear-gradient(145deg, hsl(207,82%,56%), hsl(207,72%,38%))",
  },
  {
    id: "charades", icon: icons.flags, title: "Charades",
    blurb: "Forehead acting game! Guess the words from your friends' silent physical gestures. 2+ players.",
    start: startCharades,
    familyFriendly: true,
    badgeColor: "linear-gradient(145deg, hsl(180,62%,44%), hsl(180,55%,30%))",
  },
  {
    id: "yahtzee", icon: icons.dice, title: "Yahtzee",
    blurb: "Roll five dice, keep the best, and fill your scorecard. Online or pass and play, 1-6 players.",
    start: startYahtzee,
    familyFriendly: true,
    badgeColor: "linear-gradient(145deg, hsl(270,60%,58%), hsl(270,52%,40%))",
  },
  {
    id: "farkle", icon: icons.dice, title: "Farkle",
    blurb: "Push your luck: set aside scoring dice, bank your points, and try not to Farkle! Online or pass and play, 1-8 players.",
    start: startFarkle,
    familyFriendly: true,
    badgeColor: "linear-gradient(145deg, hsl(288,58%,54%), hsl(288,50%,38%))",
  },
  {
    id: "liars_dice", icon: icons.dice, title: "Liar's Dice",
    blurb: "A classic bluffing game! Bid on the dice on the table, and call your friends out. Online or pass and play, 2-8 players.",
    start: startLiarsDice,
    familyFriendly: true,
    badgeColor: "linear-gradient(145deg, hsl(250,65%,56%), hsl(250,55%,40%))",
  },
  {
    id: "hearts", icon: icons.hearts, title: "Hearts",
    blurb: "Dodge the hearts and the queen of spades, or shoot the moon. Four players, and the computer fills any empty seat.",
    start: startHearts,
    familyFriendly: true,
    badgeColor: "linear-gradient(145deg, hsl(350,68%,52%), hsl(350,60%,34%))",
  },
  {
    id: "crazyeights", icon: icons.eights, title: "Crazy Eights",
    blurb: "Match the suit or the number and be first out; an eight is wild. Two to six players, with optional twists.",
    start: startCrazyEights,
    familyFriendly: true,
    badgeColor: "linear-gradient(145deg, hsl(196,52%,42%), hsl(204,54%,26%))",
  },
  {
    id: "ohhell", icon: icons.cardfan, title: "Oh Hell",
    blurb: "Bid exactly how many tricks you'll win, then take exactly that many. Four players, and the computer fills any empty seat.",
    start: startOhHell,
    familyFriendly: true,
    badgeColor: "linear-gradient(145deg, hsl(8,56%,46%), hsl(4,56%,28%))",
  },
  {
    id: "spades", icon: icons.spades, title: "Spades",
    blurb: "Bid your tricks, partner across the table, and watch the bags. Four players, and the computer fills any empty seat.",
    start: startSpades,
    familyFriendly: true,
    badgeColor: "linear-gradient(145deg, hsl(215,30%,40%), hsl(215,34%,22%))",
  },
  {
    id: "euchre", icon: icons.clubs, title: "Euchre",
    blurb: "Bowers, trump and loners. Four players in partnerships, and the computer fills any empty seat.",
    start: startEuchre,
    familyFriendly: true,
    badgeColor: "linear-gradient(145deg, hsl(160,48%,38%), hsl(160,52%,22%))",
  },
  {
    id: "ginrummy", icon: icons.cardfan, title: "Gin Rummy",
    blurb: "Make runs and sets, then knock before your friend does. Online, on one phone, or against the computer.",
    start: startGinRummy,
    familyFriendly: true,
    badgeColor: "linear-gradient(145deg, hsl(32,70%,46%), hsl(30,66%,28%))",
  },
  {
    id: "cribbage", icon: icons.pegboard, title: "Cribbage",
    blurb: "Fifteens, pairs and runs on a wooden pegging board. Online, on one phone, or against the computer.",
    start: startCribbage,
    familyFriendly: true,
    badgeColor: "linear-gradient(145deg, hsl(28,58%,42%), hsl(24,60%,24%))",
  },
  {
    id: "mancala", icon: icons.gem, title: "Mancala",
    blurb: "Sow the stones round the board, win extra turns and capture. A friend online, on one phone, or the computer.",
    start: startMancala,
    familyFriendly: true,
    badgeColor: "linear-gradient(145deg, hsl(172,44%,38%), hsl(176,48%,22%))",
  },
  {
    id: "codebreaker", icon: icons.gem, title: "Code Breaker",
    blurb: "Make a secret colour code, or crack your friend's from the black and white pins. A friend online, on one phone, or the computer.",
    start: startCodeBreaker,
    familyFriendly: true,
    badgeColor: "linear-gradient(145deg, hsl(262,44%,46%), hsl(258,46%,28%))",
  },
  {
    id: "seabattle", icon: icons.canoe, title: "Sea Battle",
    blurb: "Hide your fleet, then hunt theirs on a grid. A friend online, on one phone, or the computer.",
    start: startSeaBattle,
    familyFriendly: true,
    badgeColor: "linear-gradient(145deg, hsl(205,50%,40%), hsl(210,56%,22%))",
  },
  {
    id: "dominoes", icon: icons.dominoes, title: "Dominoes",
    blurb: "Match the ends and be first out. Two to four players, online, on one phone, or against the computer.",
    start: startDominoes,
    familyFriendly: true,
    badgeColor: "linear-gradient(145deg, hsl(40,12%,42%), hsl(30,14%,22%))",
  },
  {
    id: "backgammon", icon: icons.dice, title: "Backgammon",
    blurb: "Race your checkers home, hit blots, bear off first. A friend online, on one phone, or the computer.",
    start: startBackgammon,
    familyFriendly: true,
    badgeColor: "linear-gradient(145deg, hsl(22,56%,40%), hsl(18,60%,22%))",
  },
  {
    id: "dotsboxes", icon: icons.gem, title: "Dots and Boxes",
    blurb: "Draw lines, close boxes, go again. Two to four players, online, on one phone, or against the computer.",
    start: startDotsBoxes,
    familyFriendly: true,
    badgeColor: "linear-gradient(145deg, hsl(36,60%,44%), hsl(30,58%,26%))",
  },
  {
    id: "checkers", icon: icons.checkers, title: "Checkers",
    blurb: "Jump to capture and crown your kings on a wooden board. A friend online, on one phone, or the computer.",
    start: startCheckers,
    familyFriendly: true,
    badgeColor: "linear-gradient(145deg, hsl(18,62%,44%), hsl(18,60%,26%))",
  },
  {
    id: "virtual_roller", icon: icons.dice, title: "Virtual Dice Roller",
    blurb: "Need dice for another game? Roll up to 8 dice and set aside the ones you want to keep.",
    start: startDiceRoller,
    familyFriendly: true,
    badgeColor: "linear-gradient(145deg, hsl(230,70%,58%), hsl(230,60%,40%))",
  },
  {
    id: "chronicles", icon: icons.pen, title: "Cozy Chronicles",
    blurb: "Everyone secretly gives the words, then draws one page of the story. Read the finished book together. 3-8 players, online or on one phone.",
    start: startChronicles,
    familyFriendly: true,
    badgeColor: "linear-gradient(145deg, hsl(160,58%,44%), hsl(160,50%,30%))",
  },
  {
    id: "blank_slate", icon: icons.slate, title: "Blank Slate",
    blurb: "Write secret words to complete phrases! Score 3 points if you match exactly one other player, and 1 point if you match multiple. 3-8 players.",
    start: startBlankSlate,
    familyFriendly: true,
    badgeColor: "linear-gradient(145deg, hsl(200,80%,55%), hsl(200,70%,38%))",
  },
];

// ── Shared AudioContext (reused to prevent CPU spikes) ─────────────────────
let _audioCtx = null;
function getAudioCtx() {
  if (!_audioCtx) {
    _audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (_audioCtx.state === "suspended") {
    _audioCtx.resume();
  }
  return _audioCtx;
}

function playQuack() {
  try {
    const audioCtx = getAudioCtx();
    const osc = audioCtx.createOscillator();
    const filter = audioCtx.createBiquadFilter();
    const gain = audioCtx.createGain();

    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(280, audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(450, audioCtx.currentTime + 0.05);
    osc.frequency.exponentialRampToValueAtTime(260, audioCtx.currentTime + 0.18);

    filter.type = "bandpass";
    filter.frequency.setValueAtTime(800, audioCtx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(1000, audioCtx.currentTime + 0.05);
    filter.frequency.exponentialRampToValueAtTime(700, audioCtx.currentTime + 0.18);
    filter.Q.setValueAtTime(4, audioCtx.currentTime);

    gain.gain.setValueAtTime(0.01, audioCtx.currentTime);
    gain.gain.linearRampToValueAtTime(0.25, audioCtx.currentTime + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.18);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(audioCtx.destination);

    osc.start();
    osc.stop(audioCtx.currentTime + 0.2);
  } catch (e) {
    console.warn("Web Audio API is not supported or was blocked by browser autoplay policy:", e);
  }
}

function playDoubleQuack() {
  playQuack();
  setTimeout(playQuack, 130);
}

// Spawn `count` ducks (and yellow chicks if word is long) flying in random directions.
// Chaos level (angle spread, speed, spin) also increases with count.
function rainDucks(count, includeChicks = false) {
  const container = document.body;
  const W = window.innerWidth;
  const H = window.innerHeight;

  // Above a certain count we let ducks fly in ALL directions (not just downward)
  const omnidirectional = count > 20;

  for (let i = 0; i < count; i++) {
    // Stagger more tightly for big bursts so they all feel simultaneous
    const delay = i * Math.max(8, Math.floor(1200 / count));
    setTimeout(() => {
      const bird = document.createElement("div");
      bird.style.position = "fixed";
      bird.style.pointerEvents = "none";
      bird.style.zIndex = "99999";
      bird.style.fontSize = "2.5rem";
      bird.style.lineHeight = "1";
      bird.style.userSelect = "none";

      // Select emoji: ducks by default, yellow chicks if long word
      let emoji = "🦆";
      if (includeChicks) {
        const pool = ["🦆", "🦆", "🦆", "🐥", "🐣", "🐤"];
        emoji = pool[Math.floor(Math.random() * pool.length)];
      }
      bird.textContent = emoji;

      // Travel duration varies slightly per bird for organic feel
      const duration = 1400 + Math.random() * 800;
      bird.style.transition = `transform ${duration}ms linear, opacity ${duration}ms ease-out`;

      let startX, startY, targetX, targetY;

      if (omnidirectional) {
        // Pick a random edge to spawn from
        const edge = Math.floor(Math.random() * 4); // 0=top 1=bottom 2=left 3=right
        if (edge === 0) {
          // Top edge → fly downward, diagonally
          startX = Math.random() * W;
          startY = -40;
          targetX = (Math.random() - 0.5) * W * 1.2;
          targetY = H + 60 + Math.random() * 100;
        } else if (edge === 1) {
          // Bottom edge → fly upward, diagonally
          startX = Math.random() * W;
          startY = H + 40;
          targetX = (Math.random() - 0.5) * W * 1.2;
          targetY = -(H + 60 + Math.random() * 100);
        } else if (edge === 2) {
          // Left edge → fly rightward, diagonally
          startX = -40;
          startY = Math.random() * H;
          targetX = W + 60 + Math.random() * 100;
          targetY = (Math.random() - 0.5) * H * 1.2;
        } else {
          // Right edge → fly leftward, diagonally
          startX = W + 40;
          startY = Math.random() * H;
          targetX = -(W + 60 + Math.random() * 100);
          targetY = (Math.random() - 0.5) * H * 1.2;
        }
      } else {
        // Low count: classic rain from top, mild sway
        startX = Math.random() * W;
        startY = -40;
        targetX = (Math.random() - 0.5) * 200;
        targetY = H + 60;
      }

      bird.style.left = `${startX}px`;
      bird.style.top = `${startY}px`;
      container.appendChild(bird);

      // Force reflow before animating
      bird.offsetHeight;

      // Spin amount grows with count
      const maxSpin = Math.min(30 + count * 12, 1440);
      const rotate = (Math.random() - 0.5) * maxSpin;

      bird.style.transform = `translate(${targetX}px, ${targetY}px) rotate(${rotate}deg)`;
      bird.style.opacity = "0";

      setTimeout(() => bird.remove(), duration + 50);
    }, delay);
  }
}

// textLen = length of wrong text typed into the duck prompt
function startDuckStorm(textLen) {
  // 1 char → 5 ducks, each extra char adds ~3 more, hard cap at 120
  const count = Math.min(5 + (textLen || 0) * 3, 120);

  // If word is longer than 6 letters, yellow chicks are mixed in!
  const includeChicks = textLen > 6;
  rainDucks(count, includeChicks);

  // More quacks for longer text
  const quackCount = Math.min(2 + Math.floor(textLen / 3), 10);
  playDoubleQuack();
  for (let q = 1; q < quackCount; q++) {
    setTimeout(playDoubleQuack, q * 350);
  }
}

const CATEGORIES = [
  {
    id: "cards",
    title: "Cozy Card Games",
    blurb: "Fill-in-the-blank prompts, anonymous voting, truths, dares & campfire roasts.",
    icon: () => icons.monkeys(),
    theme: "blue",
    gameIds: ["cabin", "cam", "cabin_wyr", "wyr", "cabin_meeting", "meeting", "cabin_flags", "flags", "truths", "zesty_truths", "cabin_roasts", "roasts", "rizz"]
  },
  {
    id: "drawing",
    title: "Creative & Drawing",
    blurb: "Sketch-sharing, canvas guessers, round-robin book chains & illustrated chronicles.",
    icon: () => icons.doodles(),
    theme: "green",
    gameIds: ["chronicles", "doodles", "telestrations", "scribblio"]
  },
  {
    id: "guessing",
    title: "Party Words & Action",
    blurb: "Fast team word guessers, forehead actor screens & wacky response vote-offs.",
    icon: () => icons.meeting(),
    theme: "orange",
    gameIds: ["catchphrase", "headsup", "charades", "quiplash", "blank_slate"]
  },
  {
    id: "dice",
    title: "Dice & Scoreboards",
    blurb: "Farkle, Yahtzee, Liar's Dice & a premium 3D virtual dice roller.",
    icon: () => icons.dice(),
    theme: "purple",
    gameIds: ["yahtzee", "farkle", "liars_dice", "virtual_roller"]
  },
  {
    id: "classic_cards",
    title: "Card Classics",
    blurb: "Hearts and other old favourites on a felt table. Play friends online, on one phone, or against the computer.",
    icon: () => icons.cardfan(),
    theme: "felt",
    gameIds: ["hearts", "spades", "euchre", "ohhell", "crazyeights", "ginrummy", "cribbage"]
  },
  {
    id: "classic_boards",
    title: "Board Classics",
    blurb: "Wooden boards and pieces for two. Play a friend online, on one phone, or against the computer.",
    icon: () => icons.checkers(),
    theme: "wood",
    gameIds: ["checkers", "backgammon", "dominoes", "mancala", "codebreaker", "seabattle", "dotsboxes"]
  }
];

// Inject animated bokeh bubbles once into the DOM
(function injectBokeh() {
  if (document.querySelector(".bokeh-layer")) return;
  const layer = document.createElement("div");
  layer.className = "bokeh-layer";
  const bubbles = [
    { w: 280, x: 8,  y: 5,  dur: 18, delay: 0,    tx: 30,  ty: -50, olo: 0.35, ohi: 0.65 },
    { w: 180, x: 72, y: 12, dur: 14, delay: -3,   tx: -20, ty: -40, olo: 0.25, ohi: 0.55 },
    { w: 340, x: 55, y: 45, dur: 22, delay: -7,   tx: 40,  ty: 30,  olo: 0.2,  ohi: 0.45 },
    { w: 150, x: 85, y: 68, dur: 16, delay: -2,   tx: -30, ty: -25, olo: 0.3,  ohi: 0.6  },
    { w: 220, x: 20, y: 75, dur: 20, delay: -10,  tx: 25,  ty: -35, olo: 0.2,  ohi: 0.5  },
    { w: 120, x: 45, y: 88, dur: 12, delay: -5,   tx: -15, ty: -20, olo: 0.4,  ohi: 0.7  },
    { w: 200, x: 90, y: 20, dur: 17, delay: -8,   tx: -25, ty: 30,  olo: 0.25, ohi: 0.5  },
    { w: 160, x: 35, y: 30, dur: 13, delay: -1,   tx: 20,  ty: 25,  olo: 0.3,  ohi: 0.6  },
  ];
  bubbles.forEach(b => {
    const d = document.createElement("div");
    d.className = "bokeh-bubble";
    d.style.cssText = [
      `width:${b.w}px`, `height:${b.w}px`,
      `left:${b.x}%`,  `top:${b.y}%`,
      `--dur:${b.dur}s`, `--delay:${b.delay}s`,
      `--tx:${b.tx}px`,  `--ty:${b.ty}px`,
      `--op-lo:${b.olo}`, `--op-hi:${b.ohi}`,
    ].join(";");
    layer.appendChild(d);
  });
  document.body.insertBefore(layer, document.body.firstChild);
}());

// ─── Online Lobby Browser ────────────────────────────────────────────────────
const GAME_LABELS = {
  scribblio: "Scribbl.io", gartic: "Telephone Doodles", chronicles: "Cozy Chronicles",
  quiplash: "Quiplash", telestrations: "Telestrations", blank_slate: "Blank Slate",
  farkle: "Farkle", headsup: "Heads Up", charades: "Charades",
  liars_dice: "Liar's Dice", yahtzee: "Yahtzee", catchphrase: "Catchphrase", hearts: "Hearts", spades: "Spades", ohhell: "Oh Hell", crazyeights: "Crazy Eights", euchre: "Euchre", checkers: "Checkers", ginrummy: "Gin Rummy", cribbage: "Cribbage", mancala: "Mancala", codebreaker: "Code Breaker", seabattle: "Sea Battle", dominoes: "Dominoes", backgammon: "Backgammon", dotsboxes: "Dots and Boxes",
  meeting: "Zesty Most Likely To", cabin_meeting: "Cabin Most Likely To",
  cam: "Cards Against Monkeys", cabin: "Cabin Fever",
  // Draw decks — these register rooms now, so label them properly instead of
  // falling through to a raw id.
  rizz: "Rizz Roulette",
  cabin_wyr: "Cabin Would You Rather", wyr: "Zesty Would You Rather",
  cabin_flags: "Cabin Red / Green Flag", flags: "Zesty Red / Green Flag",
  truths: "Cabin Truth or Dare", zesty_truths: "Zesty Truth or Dare",
  cabin_roasts: "Cabin Roasts", roasts: "Zesty Roasts",
};

/* ── Rejoin from anywhere, and permanent game history ─────────────────────────
 * The relay indexes every player by name when they join a room, and archives a
 * result whenever a game finishes. So the same name on ANY device can find its
 * way back into a live game, and past results are kept indefinitely. */

async function rejoinMyGame() {
  const name = (localStorage.getItem("lakehouse.playerName") || "").trim();
  if (!name) { toast("Enter your name above first."); return; }
  toast("Looking for your game…");
  let rec = null;
  try {
    rec = await fetch(`${HTTP_BASE}/session/lookup?name=${encodeURIComponent(name)}`).then(r => r.json());
  } catch (_) { toast("Couldn't reach the server."); return; }
  if (!rec || !rec.code) { toast(`No active game found for "${name}".`); return; }
  const startFn = GAME_STARTERS[rec.game];
  if (!startFn) { toast(`Found room ${rec.code}, but can't reopen that game automatically.`); return; }
  // Hand off through the same token every game's auto-join already understands.
  sessionStorage.setItem("lakehouse.pendingJoin",
    JSON.stringify({ code: rec.code, game: rec.game, ts: Date.now() }));
  toast(`Rejoining room ${rec.code}…`);
  startFn(home);
}

function renderGameHistory() {
  const name = (localStorage.getItem("lakehouse.playerName") || "").trim();
  let mineOnly = !!name;
  const listEl = el("div", { style: "display:flex; flex-direction:column; gap:8px; margin-top:10px;" });

  const load = async () => {
    listEl.replaceChildren(el("p", { className: "muted center", text: "Loading…" }));
    let rows = [];
    try {
      const q = mineOnly && name ? `?name=${encodeURIComponent(name)}&limit=50` : "?limit=50";
      rows = await fetch(`${HTTP_BASE}/results/list${q}`).then(r => r.json());
    } catch (_) {
      listEl.replaceChildren(el("p", { className: "muted center", text: "Couldn't reach the server." }));
      return;
    }
    if (!Array.isArray(rows) || rows.length === 0) {
      listEl.replaceChildren(el("p", { className: "muted center",
        text: mineOnly ? `No finished games yet for "${name}".` : "No finished games recorded yet." }));
      return;
    }
    listEl.replaceChildren();
    rows.forEach(r => {
      const players = Array.isArray(r.players) ? r.players.slice() : [];
      const scored = players.filter(p => typeof p.score === "number");
      if (scored.length) scored.sort((a, b) => b.score - a.score);
      const ranked = scored.length ? scored : players;
      const when = r.at ? new Date(r.at).toLocaleString() : "";
      listEl.appendChild(el("div", { className: "panel", style: "padding:12px; margin:0;" }, [
        el("div", { style: "display:flex; justify-content:space-between; gap:8px; align-items:baseline;" }, [
          el("strong", { style: "color:var(--sunset-soft);", text: GAME_LABELS[r.game] || r.game || "Game" }),
          el("span", { className: "muted", style: "font-size:0.72rem;", text: when })
        ]),
        el("div", { style: "margin-top:6px; display:flex; flex-direction:column; gap:2px;" },
          ranked.map((p, i) => el("div", {
            style: `display:flex; justify-content:space-between; font-size:0.85rem; ${i === 0 && scored.length ? "font-weight:700; color:var(--sunset-soft);" : ""}`
          }, [
            el("span", { text: `${i === 0 && scored.length ? "🏆 " : ""}${p.name || "?"}` }),
            el("span", { text: typeof p.score === "number" ? String(p.score) : "" })
          ]))
        )
      ]));
    });
  };

  const toggle = el("button", {
    className: "btn ghost small",
    style: "width:100%; margin-bottom:4px;",
    text: mineOnly ? "Showing your games — show everyone's" : "Showing all games — show only mine",
    onClick: () => {
      mineOnly = !mineOnly;
      toggle.textContent = mineOnly ? "Showing your games — show everyone's" : "Showing all games — show only mine";
      load();
    }
  });

  mount(
    el("div", { className: "topbar" }, [
      el("button", { className: "back", text: "‹ Home", onClick: home }),
      el("div", { className: "title", text: "Game History" }),
      el("span", { style: "width:64px" })
    ]),
    el("div", { className: "panel" }, [
      el("p", { className: "muted", style: "margin-top:0;", text: "Finished games are kept indefinitely." }),
      name ? toggle : null,
      listEl
    ])
  );
  load();
}

function renderLobbyBrowser() {
  let refreshTimer = null;
  const listEl = el("div", { style: "display:flex; flex-direction:column; gap:8px;" });

  const loadRooms = async () => {
    try {
      listEl.innerHTML = '<p class="muted center" style="margin:12px 0;">Loading rooms…</p>';
      const rooms = await fetch(`${HTTP_BASE}/rooms/list`).then(r => r.json());
      listEl.innerHTML = "";
      const live = rooms.filter(r => !r.private);
      if (live.length === 0) {
        listEl.innerHTML = '<p class="muted center" style="margin:16px 0;">No open rooms right now. Start a game and invite friends!</p>';
        return;
      }
      live.forEach(r => {
        const gameLabel = GAME_LABELS[r.game] || r.game;
        const startFn = GAME_STARTERS[r.game];
        const row = el("div", { className: "room-row" }, [
          el("div", { style: "text-align:left; flex:1; min-width:0;" }, [
            el("div", {}, [
              el("strong", { style: "color:var(--sunset-soft);", text: gameLabel }),
              document.createTextNode(" · Room "),
              el("strong", { text: String(r.code || "") })
            ]),
            el("div", { className: "muted", style: "font-size:0.75rem;", text: `Host: ${r.host} · ${r.playerCount} player${r.playerCount !== 1 ? "s" : ""}` })
          ]),
          el("button", {
            className: "btn small",
            style: "margin:0; padding:6px 14px; flex-shrink:0;",
            text: "Join",
            onClick: () => {
              // Bail BEFORE stopping the refresh timer, otherwise a refused
              // join left the room list frozen and never refreshing again.
              if (!startFn) { toast(`Can't auto-join ${gameLabel} yet.`); return; }
              const name = localStorage.getItem("lakehouse.playerName") || "";
              if (!name) { toast("Enter your name first!"); return; }
              if (refreshTimer) clearInterval(refreshTimer);
              sessionStorage.setItem("lakehouse.pendingJoin",
                JSON.stringify({ code: r.code, game: r.game, ts: Date.now() }));
              startFn(home);
            }
          })
        ]);
        listEl.appendChild(row);
      });
    } catch (_) {
      listEl.innerHTML = '<p class="muted center" style="margin:16px 0;">Couldn’t reach server.</p>';
    }
  };

  loadRooms();
  refreshTimer = setInterval(loadRooms, 6000);

  mount(
    el("div", { className: "topbar" }, [
      el("button", { className: "back", onClick: () => { clearInterval(refreshTimer); home(); } }, [
        el("span", { style: "width:16px; height:16px; display:inline-block;" }, [icons.back()]),
        el("span", { text: "Home" })
      ]),
      el("div", { className: "title", text: "Open Online Rooms" }),
      el("span", { style: "width:64px" })
    ]),
    el("div", { className: "panel center" }, [
      el("p", { className: "muted", style: "margin:0; font-size:0.82rem;", text: "Live public lobbies across all games. Set your online name on the home screen first!" })
    ]),
    el("div", { className: "panel" }, [listEl])
  );
}

function openSubLobby(cat) {
  const weirdUnlocked = localStorage.getItem("lakehouse.weird_unlocked") === "true";
  const catGames = GAMES.filter(g => cat.gameIds.includes(g.id) && (weirdUnlocked || g.familyFriendly));

  // Game-list row layout
  const menu = el("div", { className: "menu game-list" });
  catGames.forEach((g) => {
    // Icon badge with per-game gradient color
    const iconBadge = el("div", { className: "icon" }, [g.icon()]);
    iconBadge.style.background = g.badgeColor || "linear-gradient(145deg, hsl(207,82%,56%), hsl(207,72%,38%))";

    const titleNode = el("h3", {}, [document.createTextNode(g.title)]);
    if (!g.familyFriendly) {
      titleNode.appendChild(el("span", { className: "badge", text: "Adult" }));
    }

    const tile = el("button", { className: "tile", onClick: () => g.start(() => openSubLobby(cat)) }, [
      iconBadge,
      el("div", { className: "meta" }, [
        titleNode,
        el("p", { text: g.blurb }),
      ]),
    ]);
    menu.appendChild(tile);
  });

  const topbar = el("div", { className: "topbar" }, [
    el("button", { className: "back", onClick: home }, [
      el("span", { style: "width:16px; height:16px; display:inline-block;" }, [icons.back()]),
      el("span", { text: "Back" })
    ]),
    el("div", { className: "title", text: cat.title }),
    el("span", { style: "width:64px" })
  ]);

  // Blurb panel in Aero glass style
  const blurbPanel = el("div", { className: "panel", style: "margin: 0 0 12px; padding: 16px 18px; display:flex; align-items:center; gap:14px;" }, [
    el("div", { style: "width:40px; height:40px; flex-shrink:0; color:var(--aero-sky-deep);" }, [cat.icon()]),
    el("p", { style: "margin:0; font-size:0.88rem; color:var(--text-mid); line-height:1.4;", text: cat.blurb })
  ]);

  mount(
    topbar,
    blurbPanel,
    menu
  );
}

// The word games live in their own apps with their own looks; these tiles open them. Each tile is drawn in its own game's style, not the lake house's.
const WORD_GAMES = [
  { id: "scrabble", title: "Scrabble Table", blurb: "A wooden 3D board and a velvet bag. Live with friends, or a move a day.", href: "https://scrabble-table.gameassassin777.workers.dev/",
    art: '<svg viewBox="0 0 72 72" aria-hidden="true"><rect width="72" height="72" rx="16" fill="#2a140c"/><g transform="rotate(-7 28 38)"><rect x="9" y="21" width="38" height="38" rx="5" fill="#b9995c"/><rect x="9" y="17" width="38" height="38" rx="5" fill="#ecd9a8"/><text x="27" y="46" text-anchor="middle" font-family="Helvetica Neue,Arial,sans-serif" font-weight="800" font-size="29" fill="#241a12">S</text><text x="43" y="52" text-anchor="end" font-family="Helvetica Neue,Arial,sans-serif" font-weight="700" font-size="8" fill="#241a12">1</text></g><g transform="rotate(8 50 36)"><rect x="35" y="15" width="30" height="30" rx="4" fill="#b9995c"/><rect x="35" y="12" width="30" height="30" rx="4" fill="#ecd9a8"/><text x="49" y="34" text-anchor="middle" font-family="Helvetica Neue,Arial,sans-serif" font-weight="800" font-size="22" fill="#241a12">B</text><text x="62" y="39" text-anchor="end" font-family="Helvetica Neue,Arial,sans-serif" font-weight="700" font-size="7" fill="#241a12">3</text></g></svg>' },
  { id: "wordle", title: "Wordle Versus", blurb: "Make a word. Crack theirs. Live, or a day apart with the family.", href: "https://wordle-versus.gameassassin777.workers.dev/",
    art: '<svg viewBox="0 0 72 72" aria-hidden="true"><rect width="72" height="72" rx="16" fill="#e3e3e1"/><g transform="translate(9 9) scale(.87)"><rect x="1.5" y="1.5" width="59" height="59" rx="8" fill="#121212"/><g fill="#fff"><rect x="5" y="5" width="16" height="16" rx="1"/><rect x="23" y="5" width="16" height="16" rx="1"/><rect x="41" y="5" width="16" height="16" rx="1"/><rect x="5" y="23" width="16" height="16" rx="1"/></g><rect x="23" y="23" width="16" height="16" rx="1" fill="#d1b036"/><g fill="#6aaa64"><rect x="41" y="23" width="16" height="16" rx="1"/><rect x="5" y="41" width="16" height="16" rx="1"/><rect x="23" y="41" width="16" height="16" rx="1"/><rect x="41" y="41" width="16" height="16" rx="1"/></g></g></svg>' },
  { id: "connections", title: "Connections Table", blurb: "Everyone types words; the setter turns them into a puzzle.", href: "https://connections-table.gameassassin777.workers.dev/",
    art: '<svg viewBox="0 0 72 72" aria-hidden="true"><rect width="72" height="72" rx="16" fill="#b5a8fc"/><rect x="9" y="9" width="54" height="54" rx="6" fill="#121212"/><rect x="12.5" y="14.5" width="47" height="9" rx="1.5" fill="#f9df6d"/><rect x="12.5" y="25.7" width="47" height="9" rx="1.5" fill="#a0c35a"/><rect x="12.5" y="36.9" width="47" height="9" rx="1.5" fill="#b0c4ef"/><rect x="12.5" y="48.1" width="47" height="9" rx="1.5" fill="#ba81c5"/></svg>' },
  { id: "lettergrid", cls: "wg-chess", title: "Letter Grid", blurb: "A real-time word hunt for two to six: drag across the tiles.", href: "https://lettergrid-table.gameassassin777.workers.dev/",
    art: '<svg viewBox="0 0 72 72" aria-hidden="true"><rect width="72" height="72" rx="16" fill="#2a140c"/><g font-family="Helvetica Neue,Arial,sans-serif" font-weight="800" font-size="13" text-anchor="middle" fill="#2a1a0c">' + [["W", "O", "R"], ["L", "D", "S"], ["A", "B", "C"]].map((row, r) => row.map((ch, c) => `<rect x="${12 + c * 17}" y="${12 + r * 17}" width="15" height="15" rx="3" fill="${r === 0 ? "#f0c36a" : "#e9d9ae"}"/><text x="${19.5 + c * 17}" y="${24 + r * 17}">${ch}</text>`).join("")).join("") + '</g></svg>' },
  { id: "wordy", title: "A Little Wordy", blurb: "The secret-word tile game for 2 to 12 players, or teams.", href: "https://wordy-table.gameassassin777.workers.dev/",
    art: '<svg viewBox="0 0 72 72" aria-hidden="true"><rect width="72" height="72" rx="16" fill="#5b636e"/><g transform="rotate(-8 28 38)"><rect x="9" y="25" width="27" height="27" rx="5" fill="#44596b"/><rect x="9" y="22" width="27" height="27" rx="5" fill="#8aa3b6"/><text x="22.5" y="43" text-anchor="middle" font-family="Montserrat,Arial,sans-serif" font-weight="800" font-size="17" fill="#fff">A</text></g><g transform="rotate(7 48 34)"><rect x="34" y="18" width="28" height="28" rx="5" fill="#8f3427"/><rect x="34" y="15" width="28" height="28" rx="5" fill="#f55d55"/><text x="48" y="36" text-anchor="middle" font-family="Montserrat,Arial,sans-serif" font-weight="800" font-size="19" fill="#fff">W</text></g><path d="M12 58 Q36 52 60 58 L60 64 Q36 58 12 64Z" fill="#f14b4b"/></svg>' },
];

// ── Board Games: doors to Chess Table, each tile drawn in its own wooden style ─────────────────────────────────────────────
const BOARD_URL = "https://chess-table.gameassassin777.workers.dev/";
function checkerSvg(x, y, n, cell, light, dark, skip) {
  let out = "";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (skip && skip(r, c)) continue;
    out += `<rect x="${x + c * cell}" y="${y + r * cell}" width="${cell}" height="${cell}" fill="${(r + c) % 2 ? dark : light}"/>`;
  }
  return out;
}
const BOARD_GAMES = [
  { id: "chess", title: "Chess Table", blurb: "A wooden 3D board. Live or a move a day, with Chess960, Crazyhouse and more.", href: BOARD_URL + "#/new/chess",
    art: `<svg viewBox="0 0 72 72" aria-hidden="true"><rect width="72" height="72" rx="16" fill="#2a140c"/>${checkerSvg(12, 14, 4, 12, "#e2c690", "#6a3a1c")}<rect x="12" y="14" width="48" height="48" fill="none" stroke="#c9a24a" stroke-width="1.5"/><image href="img/chess/h_w2.png" x="23" y="10" width="26" height="38"/></svg>` },
  { id: "four", title: "Four-Player Chess", blurb: "Four armies on a cross-shaped board. Free for all, or in teams of two.", href: BOARD_URL + "#/new/four",
    art: `<svg viewBox="0 0 72 72" aria-hidden="true"><rect width="72" height="72" rx="16" fill="#2a140c"/>${checkerSvg(9, 9, 6, 9, "#e2c690", "#6a3a1c", (r, c) => (r < 2 || r > 3) && (c < 2 || c > 3))}<circle cx="36" cy="57" r="4.5" fill="#e2483c"/><circle cx="15" cy="36" r="4.5" fill="#3f73dc"/><circle cx="36" cy="15" r="4.5" fill="#f6cc3c"/><circle cx="57" cy="36" r="4.5" fill="#3fa65d"/></svg>` },
  { id: "bug", title: "Bughouse", blurb: "Two boards, two teams. Pass your captures to your partner and drop them back.", href: BOARD_URL + "#/new/bug",
    art: `<svg viewBox="0 0 72 72" aria-hidden="true"><rect width="72" height="72" rx="16" fill="#2a140c"/>${checkerSvg(8, 22, 4, 7, "#e2c690", "#6a3a1c")}${checkerSvg(36, 22, 4, 7, "#e2c690", "#6a3a1c")}<path d="M33 19l-3 3h6zM39 27l3-3h-6z" fill="#c9a24a"/><path d="M30 16c3-4 9-4 12 0" fill="none" stroke="#c9a24a" stroke-width="2" stroke-linecap="round"/><image href="img/chess/h_w5.png" x="42" y="8" width="20" height="32"/></svg>` },
];

function gameShelf(title, blurb, list, cls) {
  const grid = el("div", { className: "wg-grid" }, list.map((g) => el("a", { className: `wg wg-${g.id}${g.cls ? " " + g.cls : ""}`, href: g.href, rel: "noopener", "aria-label": `${g.title}: ${g.blurb}` }, [
    el("span", { className: "wg-art", html: g.art }),
    el("span", { className: "wg-text" }, [
      el("span", { className: "wg-title", text: g.title }),
      el("span", { className: "wg-blurb", text: g.blurb }),
    ]),
    el("span", { className: "wg-go", "aria-hidden": "true", text: "\u203A" }),
  ])));
  return el("section", { className: `wordgames ${cls || ""}` }, [
    el("div", { className: "wg-head" }, [
      el("h2", { text: title }),
      el("p", { text: blurb }),
    ]),
    grid,
  ]);
}
// The standalone Table apps built from the same kit as Chess Table: each has its own home page, live or a-move-a-day games, a computer, chat and rematches.
const TABLE_URL = (slug) => `https://${slug}.gameassassin777.workers.dev/`;
const disc = (cx, cy, r, f, st) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${f}"${st ? ` stroke="${st}" stroke-width="1"` : ""}/>`;
const TABLE_GAMES = [
  { id: "checkers-table", cls: "wg-chess", title: "Checkers Table", blurb: "American, Russian, Brazilian and 10x10 draughts. Live, or a move a day.", href: TABLE_URL("checkers-table"),
    art: `<svg viewBox="0 0 72 72" aria-hidden="true"><rect width="72" height="72" rx="16" fill="#2a140c"/>${checkerSvg(12, 12, 4, 12, "#e2c690", "#6a3a1c")}${disc(30, 18, 4.6, "#b23a26", "#5a1209")}${disc(54, 30, 4.6, "#b23a26", "#5a1209")}${disc(18, 42, 4.6, "#f1e6c8", "#8a7440")}${disc(42, 54, 4.6, "#f1e6c8", "#8a7440")}<path d="M38 52l1.5-3 2.5 2 2.5-2 1.5 3z" fill="#c9a24a"/></svg>` },
  { id: "reversi-table", cls: "wg-chess", title: "Reversi Table", blurb: "Flip their discs by trapping them. 8x8 or a quick 6x6.", href: TABLE_URL("reversi-table"),
    art: `<svg viewBox="0 0 72 72" aria-hidden="true"><rect width="72" height="72" rx="16" fill="#2a140c"/><rect x="11" y="11" width="50" height="50" rx="4" fill="#1f6a4a" stroke="#c9a24a" stroke-width="1.6"/><path d="M11 24h50M11 36h50M11 48h50M24 11v50M36 11v50M48 11v50" stroke="rgba(0,0,0,.35)" stroke-width="1"/>${disc(30, 30, 5, "#1b1513")}${disc(42, 30, 5, "#f3ead0")}${disc(30, 42, 5, "#f3ead0")}${disc(42, 42, 5, "#1b1513")}${disc(54, 42, 5, "#1b1513")}</svg>` },
  { id: "mancala-table", cls: "wg-chess", title: "Mancala Table", blurb: "Kalah and Oware with glass stones. The board stands up on a phone.", href: TABLE_URL("mancala-table"),
    art: `<svg viewBox="0 0 72 72" aria-hidden="true"><rect width="72" height="72" rx="16" fill="#2a140c"/><rect x="7" y="20" width="58" height="32" rx="14" fill="#7a4d27" stroke="#c9a24a" stroke-width="1.5"/>${[0, 1, 2, 3].map((i) => disc(21 + i * 10, 29, 4.2, "#2b170a") + disc(21 + i * 10, 43, 4.2, "#2b170a")).join("")}<rect x="10.5" y="24" width="6" height="24" rx="3" fill="#2b170a"/><rect x="55.5" y="24" width="6" height="24" rx="3" fill="#2b170a"/>${disc(31, 29, 1.7, "#3fa3a8")}${disc(41, 43, 1.7, "#f0a25a")}${disc(21, 43, 1.7, "#e0614a")}${disc(51, 29, 1.7, "#f4e7c4")}${disc(58.5, 36, 1.7, "#3fa3a8")}${disc(13.5, 36, 1.7, "#f0a25a")}</svg>` },
  { id: "fourinarow-table", cls: "wg-chess", title: "Four in a Row", blurb: "Drop discs and line up four. Classic, big, five in a row and Pop Out.", href: TABLE_URL("fourinarow-table"),
    art: `<svg viewBox="0 0 72 72" aria-hidden="true"><rect width="72" height="72" rx="16" fill="#2a140c"/><rect x="10" y="12" width="52" height="46" rx="6" fill="#1b5d63" stroke="#c9a24a" stroke-width="1.5"/>${[0, 1, 2, 3, 4].map((c) => [0, 1, 2, 3].map((r) => disc(18 + c * 9, 22 + r * 9.5, 3.6, (c === 1 && r === 3) || (c === 2 && r === 2) || (c === 3 && r === 1) || (c === 4 && r === 0) ? "#f0a25a" : (c + r) % 3 === 0 ? "#2fb3b8" : "#0f3f44")).join("")).join("")}</svg>` },
  { id: "dominoes-table", cls: "wg-chess", title: "Dominoes Table", blurb: "Draw, Block or All Fives for two to four. Hidden hands are really hidden.", href: TABLE_URL("dominoes-table"),
    art: `<svg viewBox="0 0 72 72" aria-hidden="true"><rect width="72" height="72" rx="16" fill="#3a1520"/><g transform="rotate(-14 30 40)"><rect x="12" y="28" width="38" height="19" rx="3.5" fill="#f1e6c8" stroke="#8a7440"/><path d="M31 29v17" stroke="#8a7440"/>${disc(19, 33, 1.7, "#2a140c")}${disc(24, 38, 1.7, "#2a140c")}${disc(19, 42, 1.7, "#2a140c")}${disc(38, 34, 1.7, "#2a140c")}${disc(43, 41, 1.7, "#2a140c")}</g><g transform="rotate(10 50 28)"><rect x="40" y="14" width="22" height="19" rx="3.5" fill="#f1e6c8" stroke="#8a7440"/><path d="M51 15v17" stroke="#8a7440"/>${disc(45, 23.5, 1.7, "#2a140c")}${disc(57, 20, 1.7, "#2a140c")}${disc(57, 27, 1.7, "#2a140c")}</g></svg>` },
  { id: "seabattle-table", cls: "wg-chess", title: "Sea Battle Table", blurb: "Hidden fleets on a grid: Classic, Hit again and Salvo. Live or a move a day.", href: TABLE_URL("seabattle-table"),
    art: `<svg viewBox="0 0 72 72" aria-hidden="true"><rect width="72" height="72" rx="16" fill="#12303f"/><rect x="10" y="10" width="52" height="52" rx="4" fill="#2a6684" stroke="#c9a24a" stroke-width="1.5"/><path d="M10 23h52M10 36h52M10 49h52M23 10v52M36 10v52M49 10v52" stroke="rgba(255,255,255,.18)" stroke-width="1"/><rect x="14" y="39" width="30" height="8" rx="4" fill="#6a7682"/>${disc(30, 20, 3.6, "#e0392a")}${disc(43, 30, 2.8, "#f2f2ee")}${disc(22, 56, 2.8, "#f2f2ee")}${disc(54, 44, 3.6, "#e0392a")}</svg>` },
  { id: "codebreaker-table", cls: "wg-chess", title: "Code Breaker Table", blurb: "Make a code or crack one. Duel or Race, with computers that do both.", href: TABLE_URL("codebreaker-table"),
    art: `<svg viewBox="0 0 72 72" aria-hidden="true"><rect width="72" height="72" rx="16" fill="#2a140c"/><rect x="9" y="12" width="54" height="48" rx="8" fill="#7a4d27" stroke="#c9a24a" stroke-width="1.5"/>${[["#d8483b", "#3a7bd5", "#f2cf4a", "#3fa66b"], ["#8e5bc0", "#d8483b", "#3fa66b", "#ec8b36"], ["#3a7bd5", "#3a7bd5", "#d8483b", "#e87fb0"]].map((row, r) => row.map((c, k) => disc(18 + k * 10, 22 + r * 14, 4.2, c, "rgba(0,0,0,.4)")).join("") + `${disc(55, 19 + r * 14, 1.7, "#111")}${disc(59.5, 19 + r * 14, 1.7, "#f2f2ee")}${disc(55, 24 + r * 14, 1.7, "#f2f2ee")}${disc(59.5, 24 + r * 14, 1.7, "#222")}`).join("")}</svg>` },
];
BOARD_GAMES.push(...TABLE_GAMES);
const boardGames = () => gameShelf("Board Games", "Wooden boards, each in its own app: live with friends or a move a day. Tap one to open it.", BOARD_GAMES, "boardgames");

function wordGames() {
  const grid = el("div", { className: "wg-grid" }, WORD_GAMES.map((g) => el("a", { className: `wg wg-${g.id}`, href: g.href, rel: "noopener", "aria-label": `${g.title}: ${g.blurb}` }, [
    el("span", { className: "wg-art", html: g.art }),
    el("span", { className: "wg-text" }, [
      el("span", { className: "wg-title", text: g.title }),
      el("span", { className: "wg-blurb", text: g.blurb }),
    ]),
    el("span", { className: "wg-go", "aria-hidden": "true", text: "\u203A" }),
  ])));
  return el("section", { className: "wordgames" }, [
    el("div", { className: "wg-head" }, [
      el("h2", { text: "Word Games" }),
      el("p", { text: "Their own tables, each with its own look. Tap one to open it." }),
    ]),
    grid,
  ]);
}

function home() {
  const weirdUnlocked = localStorage.getItem("lakehouse.weird_unlocked") === "true";

  const getCatGamesCount = (cat) => {
    return GAMES.filter(g => cat.gameIds.includes(g.id) && (weirdUnlocked || g.familyFriendly)).length;
  };

  // 2×2 category grid
  const menu = el("div", { className: "menu" });
  CATEGORIES.forEach((cat) => {
    const count = getCatGamesCount(cat);
    if (count === 0) return;

    // Header strip (colored gloss, houses icon + title)
    const header = el("div", { className: "tile-header" }, [
      el("div", { className: "tile-icon" }, [cat.icon()]),
      el("div", { className: "meta" }, [
        el("h3", {}, [document.createTextNode(cat.title)]),
      ]),
    ]);

    // Body below the colored header
    const body = el("div", { className: "tile-body" }, [
      el("p", { className: "meta", text: cat.blurb }),
      el("span", { className: "tile-count", text: `${count} game${count !== 1 ? "s" : ""} →` }),
    ]);

    const tile = el("button", {
      // `category-tile` gives the stacked layout an explicit hook, so it does
      // not depend on :has() (unsupported before Safari 15.4).
      className: "tile category-tile",
      onClick: () => openSubLobby(cat)
    }, [header, body]);

    // Attach the theme so CSS can color it
    tile.dataset.theme = cat.theme;

    menu.appendChild(tile);
  });

  const settingsPanel = el("div", {
    className: "panel",
    style: "margin-top: 14px; padding: 14px 16px;"
  }, [
    el("div", { style: "display:flex; align-items:center; gap:6px; margin-bottom:4px;" }, [
      
      el("span", { text: "Online Name", style: "font-size:0.75rem; font-weight:600; color:var(--text-mid); letter-spacing:0.5px; text-transform:uppercase;" })
    ]),
    el("input", {
      type: "text",
      placeholder: "Your name for online games…",
      value: localStorage.getItem("lakehouse.playerName") || "",
      maxlength: "14",
      style: "width:100%; font-size:0.95rem; border-radius:10px; text-align:center; margin-bottom:8px; box-sizing:border-box;",
      onInput: (e) => { localStorage.setItem("lakehouse.playerName", e.target.value.trim()); }
    }),
    el("button", {
      className: "btn ghost small",
      style: "width:100%; margin-bottom:8px; display:flex; align-items:center; justify-content:center; gap:6px;",
      onClick: () => renderLobbyBrowser()
    }, [
      el("span", { text: "→" }),
      el("span", { text: "Browse Open Rooms" })
    ]),
    el("div", { style: "display:flex; gap:8px; margin-bottom:10px;" }, [
      el("button", {
        className: "btn ghost small",
        style: "flex:1; display:flex; align-items:center; justify-content:center; gap:6px;",
        onClick: () => rejoinMyGame()
      }, [el("span", { text: "↺" }), el("span", { text: "Rejoin My Game" })]),
      el("button", {
        className: "btn ghost small",
        style: "flex:1; display:flex; align-items:center; justify-content:center; gap:6px;",
        onClick: () => renderGameHistory()
      }, [el("span", { text: "🏆" }), el("span", { text: "Game History" })])
    ]),
    el("hr", { style: "border:none; border-top:1px solid rgba(255,255,255,0.06); margin: 4px 0 10px;" }),
    el("div", { style: "display:flex; gap:10px; flex-wrap:wrap; margin-bottom:10px;" }, [
      el("button", {
        className: "btn ghost small",
        style: "flex:1; display:flex; align-items:center; justify-content:center; gap:8px; min-width:140px;",
        onClick: () => openCustomCardsManager(home)
      }, [
        el("span", { style: "width:18px; height:18px; display:inline-block;" }, [icons.settings()]),
        el("span", { text: "Custom Cards" })
      ]),
      el("button", {
        className: "btn ghost small",
        style: "flex:1; display:flex; align-items:center; justify-content:center; gap:8px; min-width:140px;",
        onClick: () => gallery.start(home)
      }, [
        el("span", { style: "width:18px; height:18px; display:inline-block;" }, [icons.eye()]),
        el("span", { text: "Doodle Gallery" })
      ]),
    ]),
    el("hr", { style: "border:none; border-top:1px solid rgba(0,80,180,0.1); border-bottom:1px solid rgba(255,255,255,0.5); margin: 6px 0 10px;" }),
    el("div", { className: "tv-switch-container" }, [
      el("div", { style: "text-align: left;" }, [
        el("div", { className: "tv-switch-label" }, [
          el("span", { style: "display:inline-block; font-size:1.2rem; line-height:1; margin-right:4px;" }, [document.createTextNode("📺")]),
          el("span", { text: "TV Broadcast Device" })
        ]),
        el("div", { className: "tv-switch-subtext", text: "Transform this screen into a live game monitor" })
      ]),
      el("label", { className: "ios-switch" }, [
        el("input", {
          type: "checkbox",
          id: "tv-device-toggle",
          onChange: (e) => {
            if (e.target.checked) {
              playQuack();
              startTVHost(home);
            }
          }
        }),
        el("span", { className: "ios-switch-slider" })
      ])
    ])
  ]);

  // Clickable Duck Easter Egg to unlock secret adult/weird modes!
  const duckSpan = el("span", {
    style: "cursor: pointer; display: inline-block; transition: transform 0.2s; font-size: 2.2rem; line-height: 1; vertical-align: middle; user-select: none;",
    onClick: (e) => {
      e.stopPropagation();
      e.currentTarget.style.transform = "scale(1.4) rotate(15deg)";
      setTimeout(() => { e.currentTarget.style.transform = "scale(1)"; }, 150);

      const answer = prompt("💬 What do you want to say to the duck?");
      if (answer !== null) {
        if (answer.trim().toLowerCase() === "monkeys") {
          const nowUnlocked = !weirdUnlocked;
          localStorage.setItem("lakehouse.weird_unlocked", String(nowUnlocked));
          if (nowUnlocked) ensureZestyDecks();
          if (nowUnlocked) {
            toast("Sus & Chronically Online modes unlocked!");
          } else {
            toast("Wholesome Family Lock Activated!");
          }
          home(); // Re-render!
        } else {
          // Reset to wholesome normal mode and re-render instantly
          localStorage.setItem("lakehouse.weird_unlocked", "false");
          toast("*The duck stares at you blankly, then starts quacking hysterically!*");
          startDuckStorm(answer.trim().length);
          home(); // Re-render instantly to hide everything
        }
      }
    }
  }, [document.createTextNode("🦆")]);

  const logoScene = el("div", { 
    className: "scene",
    style: "display: flex; align-items: center; justify-content: center; gap: 18px; margin-bottom: 16px; font-size: 2rem; line-height: 1; user-select: none;"
  }, [
    el("span", { style: "display: inline-block; transition: transform 0.2s;" }, [document.createTextNode("🌙")]),
    el("span", { style: "display: inline-block; transition: transform 0.2s;" }, [document.createTextNode("🛶")]),
    el("span", { style: "display: inline-block; transition: transform 0.2s;" }, [document.createTextNode("🏡")]),
    duckSpan
  ]);

  const taglineText = weirdUnlocked 
    ? "Cozy by the water. Unhinged at the table." 
    : "Cozy by the water. Playful at the table.";

  const activeGames = GAMES.filter(g => weirdUnlocked || g.familyFriendly);

  const nodes = [
    el("div", { className: "brand" }, [
      logoScene,
      el("div", { className: "logo", html: 'Lake House <span class="em">Card Games</span>' }),
      el("div", { className: "tagline", text: taglineText }),
    ]),
    menu
  ];

  nodes.push(wordGames());
  nodes.push(boardGames());
  nodes.push(settingsPanel);

  if (deferredInstall) nodes.push(installBanner());

  nodes.push(el("div", { className: "footer-note", html: `${activeGames.length} games &nbsp;·&nbsp; works offline &nbsp;·&nbsp; v${APP_VERSION}` }));

  mount(...nodes);
}

function installBanner() {
  return el("div", { className: "install-banner" }, [
    el("div", { style: "width: 28px; height: 28px; color: var(--sunset-soft);" }, [icons.public()]),
    el("p", { text: "Install Lake House Card Games for offline, full-screen play." }),
    el("button", {
      className: "btn small", style: "width:auto", text: "Install",
      onClick: async () => {
        if (!deferredInstall) return;
        deferredInstall.prompt();
        await deferredInstall.userChoice;
        deferredInstall = null;
        home();
      },
    }),
  ]);
}

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredInstall = e;
  if (document.querySelector(".brand")) home();
});

/* ---------------- Universal Swipe-Back Gesture ---------------- */
let touchStartX = 0;
let touchStartY = 0;
let touchStartTime = 0;

window.addEventListener("touchstart", (e) => {
  if (e.touches.length !== 1) return;
  const touch = e.touches[0];
  touchStartX = touch.clientX;
  touchStartY = touch.clientY;
  touchStartTime = Date.now();
}, { passive: true });

window.addEventListener("touchend", (e) => {
  if (e.changedTouches.length !== 1) return;
  const touch = e.changedTouches[0];
  const deltaX = touch.clientX - touchStartX;
  const deltaY = touch.clientY - touchStartY;
  const duration = Date.now() - touchStartTime;

  // Swiped left-to-right starting from left edge, reasonably quick, vertical deviation within bounds
  if (
    touchStartX < 80 &&
    deltaX > 70 &&
    Math.abs(deltaX) > Math.abs(deltaY) * 1.5 &&
    duration < 400 &&
    !document.querySelector("canvas")
  ) {
    const backBtn = document.querySelector(".topbar button.back");
    if (backBtn) {
      backBtn.click();
    }
  }
}, { passive: true });

/* ---------------- Bulletproof Auto-Update via Force Cache-Busting ---------------- */
async function checkForForcedUpdates() {
  try {
    const res = await fetch(`js/version.js?cb=${Date.now()}`);
    if (!res.ok) return;
    const text = await res.text();
    const match = text.match(/APP_VERSION\s*=\s*"([^"]+)"/);
    if (match && match[1] !== APP_VERSION) {
      toast(`New update v${match[1]} detected! Syncing fresh files…`);
      if ("serviceWorker" in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        for (const reg of regs) {
          await reg.unregister();
        }
      }
      const cacheKeys = await caches.keys();
      for (const key of cacheKeys) {
        await caches.delete(key);
      }
      setTimeout(() => {
        window.location.reload(true);
      }, 1200);
    }
  } catch (_) {}
}

/* ---------------- Auto-update via service worker ----------------
 * On every load we register the SW and ask it to check for a new version.
 * A freshly-installed SW calls skipWaiting() and takes control, which fires
 * `controllerchange` — we reload once so the user always gets the latest. */
if ("serviceWorker" in navigator) {
  let reloading = false;
  // Only auto-reload on an *update* (a controller already existed), not the
  // very first install — avoids a needless reload on a user's first visit.
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController || reloading) return;
    reloading = true;
    window.location.reload();
  });

  window.addEventListener("load", async () => {
    try {
      const reg = await navigator.serviceWorker.register("sw.js");
      // Check for an update immediately on this load.
      reg.update();
      reg.addEventListener("updatefound", () => {
        const sw = reg.installing;
        if (!sw) return;
        sw.addEventListener("statechange", () => {
          // A new version is ready while an old one controls the page.
          if (sw.state === "installed" && navigator.serviceWorker.controller) {
            toast("Updating to the latest version…");
          }
        });
      });
    } catch { /* offline support is optional */ }
  });
}

// TV direct-entry auto-detection disabled - only manually activated via settings
home();
checkForForcedUpdates();
