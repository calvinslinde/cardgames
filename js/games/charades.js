// Charades: act out the word, silently, for the player with the phone on their forehead. The shared screen and rules are in
// js/games/forehead.js and js/engines/forehead.js.
import { makeForeheadGame } from "./forehead.js";

const CHARADES_DECKS = {
  actions: {
    name: "Lake House Outings 🛶",
    desc: "Lake and cabin activities. Act them out without making a single sound!",
    words: [
      "Paddling a Canoe", "Swatting Mosquitoes", "Catching a Massive Fish", "Toasting a Marshmallow",
      "Falling Off the Dock", "Steering a Boat", "Slipping on Wet Moss", "Applying Sticky Sunscreen",
      "Lighting a Campfire", "Sleeping Bag Caterpillar", "Splashing in the Lake", "Walking in Muddy Boots"
    ]
  },
  general: {
    name: "Action & Chores 🏃‍♂️",
    desc: "Goofy actions and chores. Get ready to move your body!",
    words: [
      "Walking a Tightrope", "Getting a Haircut", "Eating Slippery Spaghetti", "Climbing a Tall Mountain",
      "Driving a Race Car", "Bowling a Strike", "Brushing a Huge Dog", "Building a Beaver Dam",
      "Frying an Egg", "Washing a Dirty Car", "Taking a Cold Plunge", "Chopping Firewood"
    ]
  },
  movies: {
    name: "Iconic Movies 🎬",
    desc: "Classic scenes, characters, and film legends.",
    words: [
      "Jurassic Park T-Rex", "Titanic Rose & Jack", "Jaws Shark Attack", "Holding Up Baby Simba",
      "E.T. Phone Home", "Spider-Man Shooting Webs", "Tarzan Swinging", "Batman Flying",
      "Indiana Jones Whip", "Zombie Walking", "Sumo Wrestler", "Harry Potter Casting Spell"
    ]
  },
  legends: {
    name: "Famous Careers & Icons 👑",
    desc: "Well known professions and mythical legends.",
    words: [
      "Michael Jackson Moonwalk", "Bigfoot Sighting", "Stealthy Ninja", "Opera Singer",
      "Weightlifter", "Astronaut on the Moon", "Angry French Chef", "Deep Sea Diver",
      "Guitar Rock Star", "Police Officer", "Cowboy Lassoing", "Sleepwalker"
    ]
  }
};

export const start = makeForeheadGame({
  id: "charades",
  title: "Charades",
  decks: CHARADES_DECKS,
  clueLine: (name) => `Act it out for ${name}!`,
  rules: [
    "One player at a time holds the phone to their forehead, screen facing out. Everyone else sees the word.",
    "The others act it out, with no talking, until the guesser says it.",
    "Tilt the phone down (or tap Correct) when you get it. Tilt it up (or tap Pass) to skip a word.",
    "You have a set time for your turn. Every correct word is a point, and everyone gets one turn.",
    "Online, each phone shows the same word and the same clock. On one phone, pass it round between turns.",
  ],
});
