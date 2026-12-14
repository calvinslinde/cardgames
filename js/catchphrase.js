// Lake House Catchphrase: the screens. The rules (teams, the clock, scoring) live in js/engines/catchphrase.js and the
// phrases in js/catchphrase_words.js. One phone passed between two teams, or each player on their own phone.
import { el, store } from "./ui.js";
import { makeGame, turnBanner, podium } from "./gamekit.js";
import * as CP from "./engines/catchphrase.js";
import { FAM_WORDS, ONLINE_WORDS, ADULT_WORDS } from "./catchphrase_words.js";
import { clickTone } from "./dice_ui.js";
import { isNew } from "./fx.js";

let ticker = null;
let lastBeep = -1;
const stopLive = () => { if (ticker) { clearInterval(ticker); ticker = null; } };

const unlocked = () => localStorage.getItem("lakehouse.weird_unlocked") === "true";

// The phrases for a game: the chosen list plus any the family wrote in Settings.
function pool(category) {
  const base = category === "online" ? ONLINE_WORDS : category === "adult" ? ADULT_WORDS : FAM_WORDS;
  const customs = store.get("catchphrase.game.v1.custom_cards", []);
  return base.concat(Array.isArray(customs) ? customs.map(String) : []);
}

function options() {
  const rows = [
    { key: "target", label: "Points to win", choices: [[5, "5"], [7, "7"], [10, "10"], [15, "15"]] },
    { key: "seconds", label: "Round timer", choices: [[30, "30s"], [45, "45s"], [60, "60s"], [90, "90s"]] },
  ];
  if (unlocked()) rows.push({ key: "category", label: "Phrases", choices: [["family", "Wholesome"], ["online", "Brain-rot"], ["adult", "Unhinged"]] });
  return rows;
}

const scoreboard = (v) => el("div", { className: "cp-scores", "aria-label": "Scores" }, v.teams.map((t, k) => el("div", { className: `cp-team t${k}` + (k === v.active && v.phase !== "done" ? " active" : "") }, [
  el("span", { className: "cp-dot" }), el("span", { className: "cp-name", text: t.name }), el("span", { className: "cp-pts", text: `${t.score}/${v.target}` }),
])));

// The team lists in the lobby. The host taps a name to move that player to the other team.
function lobbyExtra(app, s, isHost) {
  const names = s.roster.map((r) => r.name);
  const picked = (s.options && s.options.teams) || {};
  const side = CP.assignTeams(names, picked);
  const col = (k) => el("div", { className: `cp-col t${k}` }, [
    el("div", { className: "cp-col-title" }, [el("span", { className: "cp-dot" }), el("span", { text: CP.TEAM_NAMES[k] })]),
    ...names.map((n, i) => (side[i] === k ? el("button", {
      type: "button", className: "cp-chip", disabled: !isHost, "aria-label": isHost ? `Move ${n} to the other team` : n,
      onClick: () => app.client.setOptions({ teams: { ...picked, [n]: side[i] === 0 ? 2 : 1 } }),
    }, [el("span", { text: n }), isHost ? el("span", { className: "cp-swap", text: "⇄" }) : null]) : null)),
  ]);
  return el("div", { className: "cp-teams" }, [col(0), col(1)]);
}

// Time on the clock, from the game's own clock when it is running.
function showClock(ui, v, node) {
  const left = () => (v.phase === "describing" ? Math.max(0, Math.ceil((v.deadline - ui.now()) / 1000)) : Math.ceil(v.left / 1000));
  const paint = () => {
    const s = left();
    node.textContent = `${s}s`;
    node.classList.toggle("low", v.phase === "describing" && s <= 10);
    if (v.phase === "describing" && s <= 10 && s > 0 && s !== lastBeep) { lastBeep = s; clickTone(880, 0.04, 0.05); }
  };
  paint();
  if (v.phase === "describing") ticker = setInterval(paint, 200);
}

function render(ui) {
  stopLive();
  ui.onDispose(stopLive);
  const v = ui.view;
  if (v.phase === "done") return done(ui, v);
  if (v.phase === "buzzed") return buzzed(ui, v);
  if (v.phase === "describing") return describing(ui, v);
  return claim(ui, v);
}

// Before the clock starts: who is up.
function claim(ui, v) {
  const team = v.teams[v.active];
  const timer = el("div", { className: "cp-timer" });
  showClock(ui, v, timer);
  if (ui.local) {
    return [
      turnBanner(`${team.name} starts`, true),
      el("div", { className: `panel center cp-claim t${v.active}` }, [
        el("div", { className: "cp-round", text: `Round ${v.round}` }),
        timer,
        el("button", { className: "btn cp-start", type: "button", text: "Start the clock", onClick: () => ui.act({ type: "start", round: v.round }) }),
      ]),
      scoreboard(v),
    ];
  }
  const mine = ui.canAct;
  const members = team.members;
  const next = members[(members.indexOf(v.cur) + 1) % members.length];
  return [
    turnBanner(mine ? "You're up" : `${team.name}: ${v.cur} is up`, mine),
    el("div", { className: `panel center cp-claim t${v.active}` }, [
      el("div", { className: "cp-round", text: `Round ${v.round}` }),
      timer,
      mine
        ? [
            el("button", { className: "btn cp-start", type: "button", text: "Start the clock", onClick: () => ui.act({ type: "start", round: v.round }) }),
            members.length > 1 ? el("button", { className: "btn ghost", type: "button", style: "margin-top:8px;", text: `Pass to ${next}`, onClick: () => ui.act({ type: "pass" }) }) : null,
          ]
        : el("p", { className: "muted anim-pulse", style: "margin:10px 0 0;", text: v.mine === v.active ? `Get ready to guess what ${v.cur} describes.` : `${v.cur} is getting ready.` }),
    ].flat().filter(Boolean)),
    scoreboard(v),
  ];
}

// The clock is running.
function describing(ui, v) {
  const team = v.teams[v.active];
  const timer = el("div", { className: "cp-timer big" });
  showClock(ui, v, timer);
  const head = el("div", { className: `cp-head t${v.active}` }, [el("span", { className: "cp-dot" }), el("span", { text: v.local ? `${team.name} is holding it` : team.name }), timer]);

  const describer = ui.canAct;
  if (v.word) {
    // the phrase, for whoever is describing it
    return [
      el("div", { className: "panel cp-play" }, [
        head,
        el("div", { className: "cp-card" }, [el("div", { className: "cp-word", text: v.word })]),
        el("button", { className: "btn success cp-go", type: "button", text: ui.local ? "Guessed! Pass it on" : "Guessed!", onClick: () => ui.act({ type: "guessed" }) }),
        el("button", { className: "btn ghost", type: "button", style: "margin-top:8px;", text: "Skip (−2 seconds)", onClick: () => ui.act({ type: "skip" }) }),
      ]),
      scoreboard(v),
    ];
  }
  if (ui.local) {
    // the phone has just been passed: the next phrase stays covered until the receiving team taps
    return [
      el("div", { className: "panel cp-play" }, [
        head,
        el("div", { className: "cp-card covered" }, [el("div", { className: "cp-pass", text: `Pass it to ${team.name}` })]),
        el("button", { className: "btn cp-go", type: "button", text: "Show the phrase", onClick: () => ui.act({ type: "reveal" }) }),
      ]),
      scoreboard(v),
    ];
  }
  // online, a guesser: nothing to see but the clock
  const mine = v.mine === v.active;
  return [
    turnBanner(describer ? "You're describing" : mine ? `Guess ${v.cur}'s phrase` : `${v.cur} is describing`, describer),
    el("div", { className: "panel cp-play" }, [
      head,
      el("div", { className: "cp-card covered" }, [el("div", { className: "cp-pass", text: mine ? "Listen closely!" : "Shhh. They're describing." })]),
    ]),
    scoreboard(v),
  ];
}

// Time's up.
function buzzed(ui, v) {
  if (isNew("cp.buzz", v.round)) clickTone(170, 0.7, 0.13, "sawtooth");
  const caught = v.teams[v.last.caught], scorer = v.teams[v.last.scorer];
  const over = scorer.score >= v.target;
  return [
    el("div", { className: "panel center cp-buzz" }, [
      el("div", { className: "cp-times-up", text: "TIME'S UP" }),
      el("p", { className: "cp-line", text: ui.local ? `${caught.name} was holding the phone.` : `${caught.name} was caught holding it.` }),
      el("p", { className: "cp-line strong", text: `${scorer.name} scores a point.` }),
    ]),
    scoreboard(v),
    el("button", { className: "btn", type: "button", style: "margin-top:14px;", text: over ? "See the winner" : "Next round", onClick: () => ui.act({ type: "next", round: v.round }) }),
  ];
}

function done(ui, v) {
  const rows = [...v.teams].sort((a, b) => b.score - a.score);
  return [
    el("div", { className: "panel center" }, [
      el("h2", { text: `${rows[0].name} wins!` }),
      podium(rows.map((t) => ({ name: t.name, score: t.score })), "pts"),
    ]),
    ui.footer(),
  ];
}

export const start = makeGame({
  id: "catchphrase",
  engine: CP,
  title: "Catchphrase",
  localNames: ["Team Blue", "Team Green"],
  localMin: 2,
  localMax: 2,
  localLabel: "Teams",
  namePlaceholder: (i) => `Team ${i + 1}`,
  options,
  lobbyExtra,
  payload: (opts) => ({ words: pool(opts.category) }),
  rules: [
    "Two teams. One person at a time describes a phrase to their own team, without saying any word on the card.",
    "When the team guesses it, tap Guessed and the phone goes to the other team, with the next phrase.",
    "When the clock runs out, the team holding the phone loses the round and the other team scores a point. The team that scored starts the next round.",
    "Skipping a phrase costs 2 seconds. First team to the target score wins.",
    "On one phone, pass it fast: the clock never stops, and each new phrase stays covered until the team that gets the phone taps to show it.",
    "Online, only the describer sees the phrase, and the clock waits while the next describer gets ready. The host sets the teams in the lobby by tapping a name.",
  ],
  render,
});
