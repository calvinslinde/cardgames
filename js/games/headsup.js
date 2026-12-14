// Heads Up: hold the phone to your forehead and guess the word from your friends' clues. The shared screen and rules are in
// js/games/forehead.js and js/engines/forehead.js.
import { makeForeheadGame } from "./forehead.js";

const DECKS = {
  lake: {
    name: "Lake House Life 🛶",
    desc: "Cozy cabin, wild animals, and outdoor fun.",
    words: [
      "Canoe", "Marshmallow", "Campfire", "Mosquito", "Brown Bear", "Wooden Dock", 
      "Sleeping Bag", "S'mores", "Cooler", "Pinecone", "Fire Pit", "Sunburn", "Paddle",
      "Life Jacket", "Thermos", "Hiking Boot", "Starry Sky", "Fishing Rod", "Wet Socks",
      "Hammock", "Lake Monster", "Raccoon", "Beaver Dam", "Raft", "Hot Dog", "Watermelon"
    ]
  },
  animals: {
    name: "Animal Kingdom 🦁",
    desc: "From wild beasts to cute critters. Act them out!",
    words: [
      "Elephant", "Giraffe", "Kangaroo", "Lion", "Shark", "Penguin", "Monkey", "Beaver",
      "Raccoon", "Squirrel", "Green Frog", "Bat", "Owl", "Whale", "Dolphin", "Cheetah",
      "Flamingo", "Crocodile", "Hippo", "Chameleon", "Koala", "Sloth", "Snake", "Rooster"
    ]
  },
  blockbusters: {
    name: "Pop Culture & Movies 🎬",
    desc: "Famous movies, TV shows, and viral internet icons.",
    words: [
      "Spider-Man", "Shrek", "Harry Potter", "Barbie", "Batman", "Titanic", "Star Wars",
      "Minecraft", "TikTok", "Frozen", "Fortnite", "Iron Man", "The Matrix", "Jurassic Park",
      "Toy Story", "SpongeBob", "Wednesday Addams", "Taylor Swift", "Super Mario", "Pikachu"
    ]
  },
  accents: {
    name: "Accents & Impressions 🗣️",
    desc: "Must describe other words using these wild voices!",
    words: [
      "British Accent", "Pirate", "Texas Cowboy", "Robot", "Scary Zombie", "Laughing Baby",
      "Opera Singer", "Angry French Chef", "Deep Radio Host", "Surfer Bro", "Strict Teacher",
      "Dracula", "Whispering Spy", "Excited Dog", "Crying Toddler", "Alien", "High Pitch Voice"
    ]
  }
};

export const start = makeForeheadGame({
  id: "headsup",
  title: "Heads Up",
  decks: DECKS,
  clueLine: (name) => `Shout clues to ${name}!`,
  rules: [
    "One player at a time holds the phone to their forehead, screen facing out. Everyone else sees the word.",
    "The others give clues, without saying the word, until the guesser says it.",
    "Tilt the phone down (or tap Correct) when you get it. Tilt it up (or tap Pass) to skip a word.",
    "You have a set time for your turn. Every correct word is a point, and everyone gets one turn.",
    "Online, each phone shows the same word and the same clock. On one phone, pass it round between turns.",
  ],
});
