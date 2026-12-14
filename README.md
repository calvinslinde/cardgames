# Lake House Card Games

A party-game web app for family and friends. It runs in the browser, installs on a phone's home screen, and works offline. Plain HTML, CSS, and JavaScript, with no build step and no dependencies.

**Play:** https://calvinslinde.github.io/cardgames/

## The games

Every game plays on one phone passed around the table, and most also play online in a room with a four-letter code.

- **Cozy card games:** Cabin Fever and Cards Against Monkeys (fill in the blank), Most Likely To, Would You Rather, Red Flag / Green Flag, Truth or Dare, Roasts, Rizz Roulette.
- **Dice and scoreboards:** Yahtzee (including Triple Yahtzee), Farkle, Liar's Dice, and a dice roller.
- **Party words:** Blank Slate, Quiplash, Catchphrase, Heads Up, Charades.
- **Creative and drawing:** Telestrations, Scribbl.io, Telephone Doodles, Cozy Chronicles.

There are also rejoin-by-name, a game history, custom cards, a doodle gallery, and a TV mode that shows a room on a second screen. Decks written for adults are not stored in this repository.

## How it works

The **server runs the rules**. Every game has an engine in `js/engines/`: a plain module that knows the rules and nothing about screens or networks. The same file runs in the browser (pass and play) and in the room server (online), which means:

- a move that breaks the rules is refused, whoever's phone it came from;
- each player is sent only what they may see (your hand, your dice), so secrets stay secret;
- there is no "host phone" holding the game: a player whose phone sleeps rejoins the same seat, and a dropped player is played for after a short wait (the host can also skip them);
- finished games are saved to the history.

Drawings are small JPEGs handed in as part of a move. While someone draws in Scribbl.io, their strokes go to the other phones as short-lived messages that the server passes on and never stores. The old message relay (`RoomLobby` in `worker.js`) is still there only so an older copy of the app that is still cached on a phone keeps working.

## Layout

```
index.html, styles.css          app shell and theme (fonts are in fonts/)
manifest.webmanifest, sw.js     install and offline cache
js/app.js                       home menu and routing
js/gamekit.js                   the shared frame for rebuilt games: setup, lobby, pass-the-phone, reconnecting, help
js/net2.js, js/local.js         the connection to a room, and a pass-and-play game with save/resume
js/engines/                     the rules, one module per game (core.js documents the contract)
js/games/, js/cam.js, ...       the screens for each game
js/dice_ui.js, js/draw_pad.js   dice drawing and animation, the drawing pad shared by the drawing games
js/fx.js                        small motion helpers
js/*_words.js, js/story_templates.js   the phrases, words and stories the games deal from
worker.js, room.js              the Cloudflare Worker and the Durable Objects (rooms, history, open-room list)
tools/                          tests (see below)
```

## Run it locally

A service worker needs HTTP, so serve the folder, and run the worker for online rooms:

```
python3 -m http.server 8000
npx wrangler dev --port 8787
```

Open `http://localhost:8000/?server=127.0.0.1:8787` so the page talks to your local worker instead of the live one.

## Tests

```
node tools/test_yahtzee.mjs          # one per engine: rules, then hundreds of simulated games
node tools/test_room.mjs             # the room server over real WebSockets (starts wrangler dev)
py -3.11 tools/play_yahtzee.py       # real browsers, pass and play and several phones online (one per game)
python tools/check_assets.py         # every file is in the offline cache and the versions agree
```

## Releasing

Bump the version in all three places together: `js/version.js`, the `CACHE` name in `sw.js`, and `var V` in `index.html`. Add any new file to the list in `sw.js`. Push `main` (GitHub Pages serves it) and run `npx wrangler deploy` for the worker.
