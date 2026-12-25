// Service worker — caches the app shell for offline play.
// Bump this version (and js/version.js) on every deploy so clients auto-update.
const CACHE = "lakehouse-cards-v143";
const ASSETS = [
  "./",
  "./index.html",
  "./styles.css",
  "./manifest.webmanifest",
  "./js/app.js",
  "./js/ui.js",
  "./img/chess/h_w2.png",
  "./img/chess/h_w5.png",
  "./img/chess/h_r6.png",
  "./img/chess/h_w6.png",
  "./js/version.js",
  "./js/cam.js",
  "./js/meeting.js",
  "./js/deckgame.js",
  "./js/custom_cards_ui.js",
  "./js/catchphrase.js",
  "./js/catchphrase_words.js",
  "./js/cloud_sync.js",
  "./js/gartic.js",
  "./js/gallery.js",
  "./js/data.js",
  "./js/zesty_decks.js",
  "./js/icons.js",
  "./js/gamekit.js",
  "./js/net2.js",
  "./js/local.js",
  "./js/dice_ui.js",
  "./js/dice_timing.js",
  "./js/engines/core.js",
  "./js/engines/index.js",
  "./js/engines/yahtzee.js",
  "./js/engines/farkle.js",
  "./js/engines/liars_dice.js",
  "./js/engines/cards52.js",
  "./js/engines/hearts.js",
  "./js/engines/spades.js",
  "./js/engines/ohhell.js",
  "./js/engines/crazyeights.js",
  "./js/engines/euchre.js",
  "./js/engines/checkers.js",
  "./js/engines/ginrummy.js",
  "./js/engines/cribbage.js",
  "./js/engines/mancala.js",
  "./js/engines/codebreaker.js",
  "./js/engines/seabattle.js",
  "./js/engines/dominoes.js",
  "./js/engines/backgammon.js",
  "./js/engines/dotsboxes.js",
  "./js/engines/cah.js",
  "./js/engines/mlt.js",
  "./js/engines/deck.js",
  "./js/engines/blank_slate.js",
  "./js/engines/quiplash.js",
  "./js/engines/forehead.js",
  "./js/story_templates.js",
  "./js/engines/storybook.js",
  "./js/scribble_words.js",
  "./js/engines/scribble.js",
  "./js/draw_pad.js",
  "./js/chain_words.js",
  "./js/engines/gartic.js",
  "./js/engines/telestrations.js",
  "./js/engines/chain.js",
  "./js/engines/catchphrase.js",
  "./js/fx.js",
  "./js/registry.js",
  "./js/deck_compile.js",
  "./js/deck_customizer.js",
  "./js/games/dice_hub.js",
  "./js/games/quiplash.js",
  "./js/games/telestrations.js",
  "./js/games/chain_ui.js",
  "./js/games/scribblio.js",
  "./js/games/forehead.js",
  "./js/games/headsup.js",
  "./js/games/charades.js",
  "./js/games/farkle.js",
  "./js/games/yahtzee.js",
  "./js/games/liars_dice.js",
  "./js/games/hearts.js",
  "./js/games/spades.js",
  "./js/games/ohhell.js",
  "./js/games/crazyeights.js",
  "./js/games/euchre.js",
  "./js/games/checkers.js",
  "./js/games/ginrummy.js",
  "./js/games/cribbage.js",
  "./js/games/mancala.js",
  "./js/games/codebreaker.js",
  "./js/games/seabattle.js",
  "./js/games/dominoes.js",
  "./js/games/backgammon.js",
  "./js/games/dotsboxes.js",
  "./js/pcards.js",
  "./js/cardtable.js",
  "./js/games/picture_book.js",
  "./js/games/tv_host.js",
  "./js/games/blank_slate.js",
  "./fonts/fraunces-latin.woff2",
  "./fonts/figtree-latin.woff2",
  "./icons/icon.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-192.png",
  "./icons/icon-maskable-512.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => {
      const requests = ASSETS.map(asset => new Request(asset, { cache: "reload" }));
      return c.addAll(requests);
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  e.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req)
        .then((res) => {
          // Cache same-origin successful responses for next time.
          if (res.ok && new URL(req.url).origin === self.location.origin) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match("./index.html"));
    })
  );
});
