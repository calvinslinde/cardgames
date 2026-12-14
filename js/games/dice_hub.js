// The standalone dice roller (for any board game), plus the small dice helpers the TV screen still uses.
import { el, mount } from "../ui.js";
import { icons } from "../icons.js";
import { dieButton, dieFace, RollAnimator, randomFace, rollTotalMs, clickTone } from "../dice_ui.js";
import { showHelpSheet, helpButton } from "../gamekit.js";

// Kept for the TV screen (js/games/tv_host.js).
export function renderDiceFaceSVG(val) { return dieFace(val); }
export const playClickTone = clickTone;

// A roller that behaves like real dice: roll them all, tap a die to set it aside, and roll the rest.
// You can only set a die aside once it has been rolled, and you can't roll when every die is set aside.
export function startStandaloneRoller(home = () => {}) {
  let n = 5;
  let dice = Array(n).fill(0);
  let locked = Array(n).fill(false);
  const anim = new RollAnimator();
  const panel = el("div", { className: "panel center", style: "max-width:480px; margin:0 auto;" });

  const reset = (count) => { n = count; dice = Array(n).fill(0); locked = Array(n).fill(false); anim.stop(); anim.until = 0; };

  function draw() {
    const rolling = anim.active;
    const rolled = dice.some((d) => d > 0);
    const free = locked.filter((l) => !l).length;
    const row = el("div", { className: "dice-row" }, dice.map((d, i) => dieButton(d, {
      kept: locked[i],
      disabled: !rolled || rolling, onTap: rolled && !rolling ? () => { locked[i] = !locked[i]; draw(); } : null,
      aria: locked[i] ? `die ${i + 1}: ${d}, locked` : `die ${i + 1}: ${d || "not rolled"}`,
    })));
    const counts = el("div", { className: "gk-seg", role: "group", "aria-label": "Number of dice" }, [1, 2, 3, 4, 5, 6, 7, 8].map((c) => el("button", {
      type: "button", className: c === n ? "on" : "", text: String(c), disabled: rolling, "aria-pressed": c === n ? "true" : "false",
      onClick: () => { reset(c); draw(); },
    })));
    const sum = dice.reduce((a, b) => a + b, 0);
    panel.replaceChildren(
      counts,
      el("div", { className: "tray roller-tray" }, [row, el("p", { className: "yz-total", text: rolled && !rolling ? `Total ${sum}` : "" })]),
      el("button", {
        className: "btn", type: "button", disabled: rolling || free === 0,
        text: free === 0 ? "Everything is set aside" : rolled ? `Roll ${free} ${free === 1 ? "die" : "dice"}` : `Roll ${n} ${n === 1 ? "die" : "dice"}`,
        onClick: roll,
      }),
    );
    return row;
  }

  function roll() {
    if (anim.active) return;
    const finals = dice.map((d, i) => (locked[i] ? d : randomFace()));
    anim.begin(rollTotalMs(n));
    const row = draw();
    anim.play(row, locked.map((l) => !l), finals, () => { dice = finals; clickTone(780, 0.08); draw(); });
  }

  reset(n);

  mount(
    el("div", { className: "topbar" }, [
      el("button", { className: "back", type: "button", onClick: () => { anim.stop(); home(); } }, [
        el("span", { style: "width:16px; height:16px; display:inline-block;" }, [icons.back()]),
        el("span", { text: "Back" }),
      ]),
      el("div", { className: "title", text: "Dice Roller" }),
      helpButton(() => showHelpSheet("the Dice Roller", [
        "Pick how many dice, then tap Roll.",
        "After a roll, tap any die to set it aside. Set-aside dice stay put when you roll the rest.",
        "You can't roll once every die is set aside. Tap a set-aside die to put it back in play.",
      ])),
    ]),
    panel,
  );
  draw();
}
