// The drawing pad shared by the drawing games (Telestrations, Telephone Doodles, Scribbl.io, Cozy Chronicles).
//
//   const pad = drawPad({ night, mirror, big, onStroke });
//   pad.node            the whole pad: canvas, colours, brush sizes, eraser, undo, clear
//   pad.image()         a small JPEG of the drawing, as a data URL
//   pad.blank()         true until something has been drawn
//   pad.strokes()       the strokes so far, small enough to send to other phones
//
// A stroke is { c: colour, w: width, e: 1 for the eraser, p: [[x, y], ...] } with x and y as fractions of the pad, so the same
// stroke draws the same picture at any size. `strokeTo(ctx, ...)` replays one, so a viewer can watch a drawing grow.
import { el } from "./ui.js";

export const PAD_W = 560;        // a tall pad (4:5): the phone is held upright, so the picture gets the screen's width and most of its height
export const PAD_H = 700;

const DAY = ["#1b1b1b", "#e53935", "#fb8c00", "#fdd835", "#43a047", "#1e88e5", "#8e24aa", "#8d6e63", "#ffffff"];
const NIGHT = ["#39ff14", "#ff073a", "#00d4ff", "#ff6600", "#ffff00", "#ff69b4", "#ffffff", "#7c4dff", "#b0bec5"];

export function background(night) { return night ? "#0b0b12" : "#ffffff"; }

// Draws one stroke onto a canvas context of any size.
export function strokeTo(ctx, w, h, stroke, bg) {
  const pts = stroke.p;
  if (!pts || !pts.length) return;
  const scale = w / PAD_W;
  const width = (stroke.e ? stroke.w * 4 : stroke.w) * scale;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = stroke.e ? bg : stroke.c;
  ctx.fillStyle = stroke.e ? bg : stroke.c;
  ctx.lineWidth = width;
  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0][0] * w, pts[0][1] * h, width / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.beginPath();
  ctx.moveTo(pts[0][0] * w, pts[0][1] * h);
  for (let i = 1; i < pts.length - 1; i++) {
    // curve through the midpoints so a stroke looks smooth, not like joined segments
    const mx = ((pts[i][0] + pts[i + 1][0]) / 2) * w, my = ((pts[i][1] + pts[i + 1][1]) / 2) * h;
    ctx.quadraticCurveTo(pts[i][0] * w, pts[i][1] * h, mx, my);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last[0] * w, last[1] * h);
  ctx.stroke();
}

export function paint(canvas, strokes, night) {
  const ctx = canvas.getContext("2d");
  const bg = background(night);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (const s of strokes) strokeTo(ctx, canvas.width, canvas.height, s, bg);
}

// A canvas that shows strokes as they arrive (for the people watching someone draw).
export function viewer({ night = false } = {}) {
  const canvas = el("canvas", { className: "pad-canvas view", width: PAD_W, height: PAD_H, "aria-label": "The drawing" });
  const strokes = [];
  paint(canvas, strokes, night);
  return {
    node: canvas,
    add(s) { strokes.push(s); strokeTo(canvas.getContext("2d"), canvas.width, canvas.height, s, background(night)); },
    set(all) { strokes.length = 0; strokes.push(...all); paint(canvas, strokes, night); },
    clear() { strokes.length = 0; paint(canvas, strokes, night); },
    undo() { strokes.pop(); paint(canvas, strokes, night); },
    count: () => strokes.length,
  };
}

export function drawPad({ night = false, mirror = false, big = false, onStroke = null, onChange = null, locked = false } = {}) {
  const canvas = el("canvas", { className: "pad-canvas", width: PAD_W, height: PAD_H, "aria-label": "Drawing area" });
  if (mirror) canvas.classList.add("mirror");
  const bg = background(night);
  const colors = night ? NIGHT : DAY;
  const sizes = big ? [["L", 22], ["XL", 36]] : [["S", 3], ["M", 7], ["L", 14]];
  let color = colors[0];
  let size = big ? 22 : 7;
  let eraser = false;
  let strokes = [];
  let live = null;

  const ctx = canvas.getContext("2d");
  const redraw = () => paint(canvas, strokes, night);
  redraw();

  const pos = (e) => {
    const r = canvas.getBoundingClientRect();
    const x = mirror ? r.right - e.clientX : e.clientX - r.left;
    return [Math.min(1, Math.max(0, x / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))];
  };
  const round = (p) => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000];

  canvas.addEventListener("pointerdown", (e) => {
    if (locked || e.isPrimary === false) return;                 // a second finger (a pinch, a resting palm) is not a stroke
    e.preventDefault();
    try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* not every browser allows it */ }
    live = { c: color, w: size, e: eraser ? 1 : 0, p: [round(pos(e))] };
    strokeTo(ctx, canvas.width, canvas.height, live, bg);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!live) return;
    e.preventDefault();
    // a fast finger moves further than one event per frame: take every point the browser saw in between, so lines stay smooth
    const seen = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
    for (const ev of seen.length ? seen : [e]) {
      const p = round(pos(ev));
      const prev = live.p[live.p.length - 1];
      if (Math.abs(p[0] - prev[0]) < 0.0015 && Math.abs(p[1] - prev[1]) < 0.0015) continue;
      live.p.push(p);
      // draw just the newest piece so a long stroke stays fast
      strokeTo(ctx, canvas.width, canvas.height, { ...live, p: live.p.slice(-2) }, bg);
    }
  });
  const finish = () => {
    if (!live) return;
    const s = live;
    live = null;
    strokes.push(s);
    redraw();                                   // redraw smoothly from the full stroke
    if (onStroke) onStroke(s);
    if (onChange) onChange();
  };
  canvas.addEventListener("pointerup", finish);
  canvas.addEventListener("pointercancel", finish);

  const swatchRow = el("div", { className: "pad-swatches", role: "group", "aria-label": "Colours" });
  const sizeRow = el("div", { className: "pad-sizes", role: "group", "aria-label": "Brush size" });
  const refresh = () => {
    for (const b of swatchRow.children) b.classList.toggle("on", !eraser && b.dataset.c === color);
    for (const b of sizeRow.querySelectorAll("[data-w]")) b.classList.toggle("on", !eraser && Number(b.dataset.w) === size);
    eraserBtn.classList.toggle("on", eraser);
  };
  for (const c of colors) {
    swatchRow.appendChild(el("button", {
      type: "button", className: "pad-swatch", "data-c": c, "aria-label": `Colour ${c}`, style: `--c:${c}`,
      onClick: () => { color = c; eraser = false; refresh(); },
    }));
  }
  for (const [label, w] of sizes) {
    sizeRow.appendChild(el("button", { type: "button", className: "pad-size", "data-w": String(w), "aria-label": `Brush ${label}`, onClick: () => { size = w; eraser = false; refresh(); } }, [el("span", { style: `width:${Math.min(22, 4 + w * 0.7)}px;height:${Math.min(22, 4 + w * 0.7)}px` })]));
  }
  const eraserBtn = el("button", { type: "button", className: "pad-tool", "aria-label": "Eraser", text: "Erase", onClick: () => { eraser = true; refresh(); } });
  const undoBtn = el("button", { type: "button", className: "pad-tool", "aria-label": "Undo", text: "Undo", onClick: () => { strokes.pop(); redraw(); if (onChange) onChange(); if (onStroke) onStroke({ undo: 1 }); } });
  const clearBtn = el("button", { type: "button", className: "pad-tool danger", "aria-label": "Clear the drawing", text: "Clear", onClick: () => { strokes = []; redraw(); if (onChange) onChange(); if (onStroke) onStroke({ clear: 1 }); } });
  if (!big) sizeRow.appendChild(eraserBtn);
  sizeRow.append(undoBtn, clearBtn);

  const node = el("div", { className: "pad" + (night ? " night" : "") }, [el("div", { className: "pad-frame" }, [canvas]), swatchRow, sizeRow]);
  refresh();

  return {
    node,
    canvas,
    image(quality = 0.6) { return canvas.toDataURL("image/jpeg", quality); },
    blank: () => strokes.length === 0,
    strokes: () => strokes.slice(),
    set(all) { strokes = all.slice(); redraw(); },
    lock(v) { locked = !!v; node.classList.toggle("locked", locked); },
  };
}

// A drawing, shown (an <img> with an optional blur for the chaos modes).
export function picture(src, { blur = 0, rotate = 0, alt = "A drawing" } = {}) {   // any shape: older gallery drawings are 4:3, new ones square
  if (!src) return el("div", { className: "pad-picture empty", role: "img", "aria-label": "No drawing" }, [el("span", { text: "(no drawing)" })]);
  const img = el("img", { className: "pad-picture", src, alt, draggable: "false" });
  if (blur > 0) img.style.filter = `blur(${blur}px)`;
  if (rotate) img.style.transform = `rotate(${rotate}deg)`;
  return img;
}
