// Every online game, by id. The room server and the browser both import this.
import * as yahtzee from "./yahtzee.js";
import * as farkle from "./farkle.js";
import * as liars_dice from "./liars_dice.js";
import * as cah from "./cah.js";
import * as mlt from "./mlt.js";
import * as deck from "./deck.js";
import * as blank_slate from "./blank_slate.js";
import * as quiplash from "./quiplash.js";
import * as forehead from "./forehead.js";
import * as catchphrase from "./catchphrase.js";
import * as telestrations from "./telestrations.js";
import * as gartic from "./gartic.js";
import * as scribble from "./scribble.js";
import * as storybook from "./storybook.js";
import * as hearts from "./hearts.js";
import * as spades from "./spades.js";
import * as euchre from "./euchre.js";
import * as checkers from "./checkers.js";
import * as ginrummy from "./ginrummy.js";
import * as cribbage from "./cribbage.js";
import * as mancala from "./mancala.js";
import * as codebreaker from "./codebreaker.js";
import * as seabattle from "./seabattle.js";
import * as dominoes from "./dominoes.js";
import * as backgammon from "./backgammon.js";
import * as dotsboxes from "./dotsboxes.js";
import * as ohhell from "./ohhell.js";
import * as crazyeights from "./crazyeights.js";

// Cabin Fever and Cards Against Monkeys are the same game with different decks.
export const engines = { hearts, spades, euchre, checkers, ginrummy, cribbage, mancala, codebreaker, seabattle, dominoes, backgammon, dotsboxes, ohhell, crazyeights, yahtzee, farkle, liars_dice, blank_slate, quiplash, headsup: forehead, charades: forehead, catchphrase, telestrations, gartic, scribblio: scribble, chronicles: storybook, cam: cah, cabin: cah, meeting: mlt, cabin_meeting: mlt,
  // the draw-a-card decks
  cabin_wyr: deck, wyr: deck, cabin_flags: deck, flags: deck, truths: deck, zesty_truths: deck, cabin_roasts: deck, roasts: deck, rizz: deck };
