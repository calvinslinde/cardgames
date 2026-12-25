// Playing cards drawn in the page (no pictures to download): faces with real pip layouts, court cards with a framed letter, and a card back.
// Sizes follow the CSS variable --cw (the card's width), so one rule scales a hand, a trick and a stack of little backs.
import { el } from "./ui.js";
import { rankOf, suitOf, isRed, rankLabel, cardName } from "./engines/cards52.js";

const NS = "http://www.w3.org/2000/svg";
function svg(tag, attrs = {}, kids = []) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  for (const c of kids) n.appendChild(c);
  return n;
}

// One suit, drawn in a 100 by 100 box with the current text colour.
export function suitSvg(suit, cls = "") {
  const root = svg("svg", { viewBox: "0 0 100 100", class: "pc-suit " + cls, "aria-hidden": "true", focusable: "false" });
  if (suit === "H") root.appendChild(svg("path", { d: "M50 91 C18 63 5 48 5 32 C5 17 17 8 30 8 C39 8 46 13 50 22 C54 13 61 8 70 8 C83 8 95 17 95 32 C95 48 82 63 50 91 Z" }));
  else if (suit === "D") root.appendChild(svg("path", { d: "M50 3 C61 22 78 38 93 50 C78 62 61 78 50 97 C39 78 22 62 7 50 C22 38 39 22 50 3 Z" }));
  else if (suit === "S") root.appendChild(svg("path", { d: "M50 3 C57 23 95 40 95 65 C95 79 85 87 73 87 C64 87 57 83 53 75 C54 86 58 93 67 97 L33 97 C42 93 46 86 47 75 C43 83 36 87 27 87 C15 87 5 79 5 65 C5 40 43 23 50 3 Z" }));
  else {
    root.appendChild(svg("circle", { cx: 50, cy: 27, r: 23 }));
    root.appendChild(svg("circle", { cx: 26, cy: 62, r: 23 }));
    root.appendChild(svg("circle", { cx: 74, cy: 62, r: 23 }));
    root.appendChild(svg("path", { d: "M50 45 C50 70 46 86 36 97 L64 97 C54 86 50 70 50 45 Z" }));
  }
  return root;
}

// Pip positions (percent of the middle panel) for 2 to 10: [column, row, upside down]. Columns: 0 left, 1 centre, 2 right.
const COL = [27, 50, 73];
const L = 0, C = 1, R = 2;
const PIPS = {
  2: [[C, 11], [C, 89, 1]],
  3: [[C, 11], [C, 50], [C, 89, 1]],
  4: [[L, 11], [R, 11], [L, 89, 1], [R, 89, 1]],
  5: [[L, 11], [R, 11], [C, 50], [L, 89, 1], [R, 89, 1]],
  6: [[L, 11], [R, 11], [L, 50], [R, 50], [L, 89, 1], [R, 89, 1]],
  7: [[L, 11], [R, 11], [C, 30], [L, 50], [R, 50], [L, 89, 1], [R, 89, 1]],
  8: [[L, 11], [R, 11], [C, 30], [L, 50], [R, 50], [C, 70, 1], [L, 89, 1], [R, 89, 1]],
  9: [[L, 11], [R, 11], [L, 37], [R, 37], [C, 50], [L, 63, 1], [R, 63, 1], [L, 89, 1], [R, 89, 1]],
  10: [[L, 11], [R, 11], [C, 24], [L, 37], [R, 37], [L, 63, 1], [R, 63, 1], [C, 76, 1], [L, 89, 1], [R, 89, 1]],
};

function indexMark(card, flip) {
  return el("span", { className: "pc-idx" + (flip ? " flip" : ""), "aria-hidden": "true" }, [
    el("b", { text: rankLabel(card) }),
    suitSvg(suitOf(card)),
  ]);
}

// A face-up card. Options: onTap (makes it a button), selected, dim, fresh, marked (a small dot, e.g. "you were just passed this").
export function cardFace(card, opts = {}) {
  const { onTap, selected, dim, fresh, marked, extra = "" } = opts;
  const r = rankOf(card), su = suitOf(card);
  const body = el("div", { className: "pc-body" });
  if (r === 14) body.appendChild(suitSvg(su, "pc-ace"));
  else if (r >= 11) {
    body.appendChild(el("div", { className: "pc-court" }, [
      el("span", { className: "pc-court-letter", text: card[0] }),
      suitSvg(su, "pc-court-suit a"),
      suitSvg(su, "pc-court-suit b"),
    ]));
  } else {
    for (const [col, row, flip] of PIPS[r]) {
      const p = suitSvg(su, "pc-pip" + (flip ? " flip" : ""));
      p.style.left = COL[col] + "%"; p.style.top = row + "%";
      body.appendChild(p);
    }
  }
  const cls = `pc face ${isRed(card) ? "red" : "black"}${selected ? " sel" : ""}${dim ? " dim" : ""}${fresh ? " fresh" : ""}${marked ? " marked" : ""}${extra ? " " + extra : ""}`;
  const node = el(onTap ? "button" : "div", { className: cls, "aria-label": cardName(card), ...(onTap ? { type: "button", onClick: onTap } : { role: "img" }) }, [
    indexMark(card, false), body, indexMark(card, true),
  ]);
  node.dataset.card = card;
  return node;
}

// A card face-down.
export function cardBack(opts = {}) {
  const { extra = "", fresh } = opts;
  return el("div", { className: "pc back" + (fresh ? " fresh" : "") + (extra ? " " + extra : ""), "aria-hidden": "true" }, [el("div", { className: "pc-back-in" })]);
}

// A row of cards that overlaps when there are too many to fit: each card sits in a slot that shrinks, the card itself overflowing to the right.
export function cardRow(cards, make, cls = "") {
  const row = el("div", { className: "pc-row " + cls }, cards.map((c, i) => {
    const slot = el("div", { className: "pc-slot" }, [make(c, i)]);
    return slot;
  }));
  row.style.setProperty("--n", String(cards.length));
  return row;
}

// A small stack of backs for an opponent: shows how many cards they hold.
export function backStack(n, cls = "") {
  const stack = el("div", { className: "pc-stack " + cls }, []);
  const shown = Math.min(n, 13);
  for (let i = 0; i < shown; i++) { const b = cardBack(); b.style.setProperty("--i", String(i)); stack.appendChild(b); }
  stack.style.setProperty("--n", String(Math.max(1, shown)));
  return stack;
}
