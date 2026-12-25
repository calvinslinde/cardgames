// The table for the trick-taking card games (Hearts, Spades, Euchre): a felt table in a wooden rim, the other players around it,
// the trick in the middle, your hand underneath. Seats are numbered clockwise; you always sit at the bottom.
import { el } from "./ui.js";
import { cardFace, backStack } from "./pcards.js";
import { reduced } from "./fx.js";

// Where a seat sits on your screen: b (you), l, t, r. Play goes clockwise, so the next seat after yours is on your left.
export const relPos = (seat, me) => ["b", "l", "t", "r"][(((seat - me) % 4) + 4) % 4];

// One player around the table.
export function seatBlock({ name, bot, count, active, chips = [], pos, you, sub, score }) {
  return el("div", { className: `ct-seat ${pos}${active ? " active" : ""}${you ? " you" : ""}` }, [
    el("div", { className: "ct-name" }, [
      el("span", { text: name }),
      bot ? el("span", { className: "ct-bot", text: "computer" }) : null,
      score !== undefined ? el("span", { className: "ct-pscore", text: String(score) }) : null,
    ]),
    count !== undefined ? backStack(count) : null,
    sub ? el("div", { className: "ct-sub", text: sub }) : null,
    chips.length ? el("div", { className: "ct-chips" }, chips.map((t) => el("span", { className: "ct-chip", text: t }))) : null,
  ]);
}

// The cards in the middle. `trick` is [{ seat, card }]; cards that were not on the table at the last redraw arrive with a little flight.
const seenInTrick = new Set();
export function trickArea(trick, me, key) {
  const keyNow = key + ":" + trick.map((t) => t.card).join();
  if (!trick.length || !trick.some((t) => seenInTrick.has(t.card))) seenInTrick.clear();
  const area = el("div", { className: "ct-trick" }, trick.map((t) => {
    const pos = relPos(t.seat, me);
    const fresh = !seenInTrick.has(t.card);
    const node = cardFace(t.card, { fresh, extra: "ct-tcard" });
    return el("div", { className: `ct-tc ${pos}` }, [node]);
  }));
  for (const t of trick) seenInTrick.add(t.card);
  area.dataset.k = keyNow;
  return area;
}

// A card that is being taken away: the four cards of a finished trick rest for a moment where they were played, then slide to whoever won them.
// The overlay lives on the page itself, so a redraw of the table underneath cannot cut it short.
export function sweepTrick(trick, winnerSeat, me, points = 0) {
  const area = document.querySelector(".ct-trick");
  if (!area || !trick || !trick.length) return;
  const r = area.getBoundingClientRect();
  if (!r.width) return;
  const cs = getComputedStyle(area);
  const overlay = el("div", { className: "ct-sweep", "aria-hidden": "true" });
  overlay.style.cssText = `left:${r.left}px; top:${r.top}px; width:${r.width}px; height:${r.height}px; --cw:${cs.getPropertyValue("--cw") || "48px"};`;
  for (const t of trick) overlay.appendChild(el("div", { className: `ct-tc ${relPos(t.seat, me)}` }, [cardFace(t.card, { extra: "ct-tcard" })]));
  document.body.appendChild(overlay);
  const to = { b: [0, 150], t: [0, -150], l: [-150, 0], r: [150, 0] }[relPos(winnerSeat, me)];
  const tag = points ? el("div", { className: "ct-pts" + (points > 0 ? " bad" : " good"), text: (points > 0 ? "+" : "") + points }) : null;
  if (tag) { overlay.appendChild(tag); }
  const finish = () => overlay.remove();
  if (reduced() || !overlay.animate) { setTimeout(finish, 900); return; }
  const cards = [...overlay.querySelectorAll(".ct-tc > .pc")];
  const hold = 950, slide = 420;
  for (const c of cards) c.animate([{ transform: "translate(0,0) scale(1)", opacity: 1, offset: 0 }, { transform: "translate(0,0) scale(1)", opacity: 1, offset: hold / (hold + slide) },
    { transform: `translate(${to[0]}px, ${to[1]}px) scale(0.55)`, opacity: 0, offset: 1 }], { duration: hold + slide, easing: "ease-in", fill: "forwards" });
  if (tag) tag.animate([{ opacity: 0, transform: "translate(-50%, 4px)" }, { opacity: 1, transform: "translate(-50%, -6px)", offset: 0.15 }, { opacity: 1, transform: "translate(-50%, -12px)", offset: 0.8 }, { opacity: 0, transform: "translate(-50%, -22px)" }], { duration: hold + slide, fill: "forwards" });
  setTimeout(finish, hold + slide + 60);
}

// A finished trick must not linger over a screen that has no table (the score screen, the end of the game).
export function clearSweeps() { for (const n of document.querySelectorAll(".ct-sweep")) n.remove(); }

// Names and scores in a row above the table.
export function scoreStrip(players, scores, subs, active, me) {
  return el("div", { className: "ct-scores" }, players.map((p, i) => el("div", { className: "ct-score" + (i === active ? " active" : "") + (i === me ? " you" : "") }, [
    el("div", { className: "ct-score-name", text: p.name + (i === me ? " (you)" : "") }),
    el("div", { className: "ct-score-n", text: String(scores[i]) }),
    subs && subs[i] !== undefined && subs[i] !== "" ? el("div", { className: "ct-score-sub", text: subs[i] }) : null,
  ])));
}

// Two partnerships side by side: "You & Walt" against "Ruth & June". Each team: { names, score, sub, active, mine }.
export function teamStrip(teams) {
  return el("div", { className: "ct-teams" }, teams.map((t) => el("div", { className: "ct-team" + (t.active ? " active" : "") + (t.mine ? " mine" : "") }, [
    el("div", { className: "ct-team-names", text: t.names }),
    el("div", { className: "ct-team-n", text: String(t.score) }),
    t.sub ? el("div", { className: "ct-team-sub", text: t.sub }) : null,
  ])));
}
