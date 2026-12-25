// Dots and Boxes: the screen. The rules live in js/engines/dotsboxes.js (the same file the online server runs, and the computer player uses).
// Tap the space between two dots to draw a line. Finish the fourth side of a box and it is yours, and you go again.
import { el } from "../ui.js";
import { icons } from "../icons.js";
import { makeGame, turnBanner, podium } from "../gamekit.js";
import * as D from "../engines/dotsboxes.js";
import { reduced } from "../fx.js";
import { clickTone } from "../dice_ui.js";

const NS = "http://www.w3.org/2000/svg";
const S = (tag, attrs = {}, kids = []) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); for (const c of kids) n.appendChild(c); return n; };
const COLORS = ["#f0a25a", "#3fa3a8", "#e0614a", "#9b6bb3"];
const U = 100;                      // one box is 100 units wide in the drawing (so line widths and the letters are ordinary numbers)
let seenSeq = -1;

function boardSvg(ui, v, myTurn) {
  const n = v.size;
  const svg = S("svg", { viewBox: `${-0.45 * U} ${-0.45 * U} ${(n + 0.9) * U} ${(n + 0.9) * U}`, class: "db-svg", role: "group", "aria-label": `${n} by ${n} boxes` });
  const last = v.last;
  // boxes first, so lines and dots sit on top
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const o = v.owner[r][c];
    const fresh = last && last.boxes && o === last.by && D.boxesOf(v, last.kind, last.r, last.c).some(([br, bc]) => br === r && bc === c);
    svg.appendChild(S("rect", { x: (c + 0.07) * U, y: (r + 0.07) * U, width: 0.86 * U, height: 0.86 * U, rx: 10, fill: o >= 0 ? COLORS[o] : "rgba(255,255,255,0.025)", "fill-opacity": o >= 0 ? 0.42 : 1, class: "db-box" + (fresh ? " fresh" : "") }));
    if (o >= 0) svg.appendChild(S("text", { x: (c + 0.5) * U, y: (r + 0.5) * U, class: "db-init", "text-anchor": "middle", "dominant-baseline": "central", fill: "#fff6e2" }, [document.createTextNode(v.players[o].name[0].toUpperCase())]));
  }
  const lineNode = (kind, r, c) => {
    const owner = (kind === "h" ? v.h : v.v)[r][c];
    const x1 = c * U, y1 = r * U, x2 = (kind === "h" ? c + 1 : c) * U, y2 = (kind === "h" ? r : r + 1) * U;
    const g = S("g", { class: "db-line" + (owner >= 0 ? " drawn" : "") + (last && last.kind === kind && last.r === r && last.c === c ? " last" : "") });
    g.appendChild(S("line", { x1, y1, x2, y2, class: "vis", stroke: owner >= 0 ? COLORS[owner] : "rgba(255,255,255,0.16)", "stroke-width": owner >= 0 ? 10 : 4, "stroke-linecap": "round", "stroke-dasharray": owner >= 0 ? "none" : "2 10" }));
    if (owner < 0 && myTurn) {
      const hit = S("line", { x1, y1, x2, y2, class: "hit", stroke: "transparent", "stroke-width": 46, "stroke-linecap": "round", role: "button", tabindex: "0", "aria-label": `Draw the line from dot ${r + 1},${c + 1} ${kind === "h" ? "across" : "down"}` });
      hit.addEventListener("click", () => ui.act({ type: "line", kind, r, c }));
      hit.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); ui.act({ type: "line", kind, r, c }); } });
      g.appendChild(hit);
    }
    return g;
  };
  for (let r = 0; r <= n; r++) for (let c = 0; c < n; c++) svg.appendChild(lineNode("h", r, c));
  for (let r = 0; r < n; r++) for (let c = 0; c <= n; c++) svg.appendChild(lineNode("v", r, c));
  for (let r = 0; r <= n; r++) for (let c = 0; c <= n; c++) svg.appendChild(S("circle", { cx: c * U, cy: r * U, r: 7.5, class: "db-dot" }));
  return svg;
}

function render(ui) {
  const v = ui.view;
  const me = v.me >= 0 ? v.me : 0;
  const myTurn = ui.canAct && !v.result && v.me >= 0 && v.turn === v.me;
  let banner;
  if (v.result) {
    const r = v.result;
    banner = r.winner === null ? turnBanner("A draw", false, r.scores.join(" - ")) : turnBanner(`${v.players[r.winner].name} wins`, r.winner === v.me, `${r.scores[r.winner]} boxes${r.resigned !== undefined ? ` (${v.players[r.resigned].name} resigned)` : ""}`);
  } else if (myTurn) banner = turnBanner(ui.hotseat ? `${v.players[v.turn].name}'s turn` : "Your turn", true, v.last && v.last.by === v.turn && v.last.boxes ? "You got a box: go again" : "");
  else banner = turnBanner(`${v.players[v.turn].name}${v.players[v.turn].bot ? " is thinking" : "'s turn"}`, false, v.last && v.last.by === v.turn && v.last.boxes ? "Got a box: going again" : "");
  if (v.seq !== seenSeq) {
    const first = seenSeq === -1; seenSeq = v.seq;
    if (!first && v.last) { try { clickTone(v.last.boxes ? 520 : 300, v.last.boxes ? 0.14 : 0.04, 0.07, "triangle"); } catch (_) { /* sound is optional */ } }
  }
  return [el("div", { className: "db-wrap" }, [
    el("div", { className: "ck-banner" }, [banner]),
    el("div", { className: "db-chips" }, v.players.map((p, i) => el("div", { className: "db-chip" + (v.turn === i && !v.result ? " active" : "") + (i === v.me ? " you" : "") }, [
      el("span", { className: "cb-dot", style: `background:${COLORS[i]}` }),
      el("span", { className: "db-chip-name", text: p.name + (i === v.me ? " (you)" : "") }),
      p.bot ? el("span", { className: "gk-cpu-tag", text: "computer" }) : null,
      el("span", { className: "db-chip-n", text: String(v.scores[i]) }),
    ]))),
    el("div", { className: "db-board" }, [boardSvg(ui, v, myTurn)]),
    el("div", { className: "ck-actions" }, [
      !v.result && v.me >= 0 ? el("button", { className: "btn ghost small", type: "button", text: "Resign", onClick: async () => { if (await ui.confirm("Resign this game?", "Resign", "Keep playing")) ui.act({ type: "resign" }); } }) : null,
      v.result ? ui.footer() : null,
    ]),
  ])];
}

export const start = makeGame({
  id: "dotsboxes",
  engine: D,
  title: "Dots and Boxes",
  icon: () => icons.gem(),
  blurb: "Draw lines, close boxes, go again. Two to four players, online, on one phone, or against the computer.",
  localNames: [""],
  localMin: 1,
  options: [
    { key: "size", label: "Board (boxes across)", choices: [[3, "3"], [4, "4"], [5, "5"], [6, "6"]] },
    { key: "level", label: "Computer skill", choices: [["easy", "Easy"], ["normal", "Normal"], ["hard", "Hard"]] },
    { key: "youFirst", label: "Who starts", toggle: true, hint: "You draw first (against the computer)" },
  ],
  rules: [
    "A grid of dots. Players take turns drawing one line between two neighbouring dots: tap the gap between them.",
    "When your line completes the fourth side of a box, that box is yours (it takes your colour and initial) and you draw again.",
    "When every line is drawn, whoever owns the most boxes wins.",
    "The trick: drawing the third side of a box lets the next player take it. Try to avoid being the one who has to give boxes away, and look for long chains.",
    "Two to four can play. Pass and play: people share the phone and take turns. Against the computer, pick its skill on the start screen.",
  ],
  render,
});
