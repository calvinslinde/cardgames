// The playable-deck customizer: switch whole decks or single cards on and off. Opened from a card game's setup.
import { el, mount, store, toast } from "./ui.js";
import { icons } from "./icons.js";
import { CUSTOM_CARD_TEXT } from "./data.js";

let cfg = null;
let goBack = () => {};

/* ---------------- Playable Deck Customizer Overlay ---------------- */
let customizerTab = "responses"; // "responses" | "prompts"
let customizerSearch = "";

export function openDeckCustomizer(config, back) {
  cfg = config;
  goBack = back;
  customizerSearch = "";
  renderCustomizer();
}

function renderCustomizer() {
  const localPrompts = store.get(cfg.saveKey + ".custom_prompts", []);
  const localCustoms = store.get(cfg.saveKey + ".custom_cards", []);

  const disabledPrompts = store.get(cfg.saveKey + ".disabled_prompts", []);
  const disabledResponses = store.get(cfg.saveKey + ".disabled_responses", []);

  // Topbar
  const topbarEl = el("div", { className: "topbar" }, [
    el("button", { className: "back", text: "‹ Setup", onClick: () => goBack() }),
    el("div", { className: "title", text: "Customize Playable Deck" }),
    el("span", { style: "width:64px" })
  ]);

  // Tab buttons
  const tabRow = el("div", { className: "btn-row", style: "margin-bottom:12px; gap:8px;" }, [
    el("button", {
      className: "btn small" + (customizerTab === "responses" ? "" : " ghost"),
      style: "flex:1; font-weight:700; margin:0; padding:10px;",
      text: `⚪ White Cards (Responses)`,
      onClick: () => { customizerTab = "responses"; renderCustomizer(); }
    }),
    el("button", {
      className: "btn small" + (customizerTab === "prompts" ? "" : " ghost"),
      style: "flex:1; font-weight:700; margin:0; padding:10px;",
      text: `⚫ Black Cards (Prompts)`,
      onClick: () => { customizerTab = "prompts"; renderCustomizer(); }
    })
  ]);

  // Search input
  const searchBar = el("input", {
    type: "text",
    placeholder: "🔍 Search deck cards...",
    value: customizerSearch,
    style: "border-radius:12px; font-size:0.95rem; margin-bottom:12px;",
    onInput: (e) => {
      customizerSearch = e.target.value;
      filterCardRows();
    }
  });

  // Bulk Actions
  const bulkRow = el("div", { className: "btn-row", style: "margin-bottom:12px; gap:10px;" }, [
    el("button", {
      className: "btn small ghost",
      style: "flex:1; padding:6px; font-size:0.8rem; border-color:#2e7d32; color:#a5d6a7; margin:0;",
      text: "✅ Enable All",
      onClick: () => {
        if (customizerTab === "responses") {
          store.set(cfg.saveKey + ".disabled_responses", []);
        } else {
          store.set(cfg.saveKey + ".disabled_prompts", []);
        }
        renderCustomizer();
        toast("All cards active!");
      }
    }),
    el("button", {
      className: "btn small ghost",
      style: "flex:1; padding:6px; font-size:0.8rem; border-color:#c62828; color:#ef5350; margin:0;",
      text: "❌ Filter All",
      onClick: () => {
        if (customizerTab === "responses") {
          const allResp = cfg.responses.filter(c => c !== CUSTOM_CARD_TEXT).concat(localCustoms);
          store.set(cfg.saveKey + ".disabled_responses", allResp);
        } else {
          const allPromptsText = cfg.prompts.concat(localPrompts).map(p => p.text);
          store.set(cfg.saveKey + ".disabled_prompts", allPromptsText);
        }
        renderCustomizer();
        toast("All cards filtered out!");
      }
    })
  ]);

  // Create list wrap
  const listWrap = el("div", { className: "scoreboard", style: "max-height: 420px; overflow-y: auto;" });

  function filterCardRows() {
    listWrap.innerHTML = "";
    const term = customizerSearch.toLowerCase().trim();

    if (customizerTab === "responses") {
      const allResponses = cfg.responses.filter(c => c !== CUSTOM_CARD_TEXT).concat(localCustoms);
      
      allResponses.forEach(cardText => {
        if (term && !cardText.toLowerCase().includes(term)) return;

        const isDisabled = disabledResponses.includes(cardText);
        const toggleBtn = el("button", {
          className: "btn small" + (isDisabled ? " ghost" : ""),
          style: `width:92px; margin:0; padding:4px 8px; font-size:0.78rem; font-weight:700; ${isDisabled ? "border-color:#ef9a9a; color:#ef5350; background:rgba(198,40,40,0.05);" : "background:#2e7d32; color:#fff;"}`,
          text: isDisabled ? "❌ Filtered" : "✅ Active",
          onClick: () => {
            const list = store.get(cfg.saveKey + ".disabled_responses", []);
            if (isDisabled) {
              const idx = list.indexOf(cardText);
              if (idx !== -1) list.splice(idx, 1);
            } else {
              if (!list.includes(cardText)) list.push(cardText);
            }
            store.set(cfg.saveKey + ".disabled_responses", list);
            renderCustomizer();
          }
        });

        listWrap.appendChild(el("div", {
          className: "score-row",
          style: "padding:8px 10px; display:flex; align-items:center; justify-content:space-between;"
        }, [
          el("span", { style: "font-size:0.92rem; font-weight:700; color:#fff; word-break:break-word; flex:1; margin-right:8px;", text: cardText }),
          toggleBtn
        ]));
      });
    } else {
      const allPrompts = cfg.prompts.concat(localPrompts);

      allPrompts.forEach(p => {
        const displayPrompt = p.text.replace(/_______/g, "_");
        if (term && !displayPrompt.toLowerCase().includes(term)) return;

        const isDisabled = disabledPrompts.includes(p.text);
        const toggleBtn = el("button", {
          className: "btn small" + (isDisabled ? " ghost" : ""),
          style: `width:92px; margin:0; padding:4px 8px; font-size:0.78rem; font-weight:700; ${isDisabled ? "border-color:#ef9a9a; color:#ef5350; background:rgba(198,40,40,0.05);" : "background:#2e7d32; color:#fff;"}`,
          text: isDisabled ? "❌ Filtered" : "✅ Active",
          onClick: () => {
            const list = store.get(cfg.saveKey + ".disabled_prompts", []);
            if (isDisabled) {
              const idx = list.indexOf(p.text);
              if (idx !== -1) list.splice(idx, 1);
            } else {
              if (!list.includes(p.text)) list.push(p.text);
            }
            store.set(cfg.saveKey + ".disabled_prompts", list);
            renderCustomizer();
          }
        });

        const pickBadge = el("span", {
          className: "badge",
          style: "background:rgba(0,0,0,0.3); color:var(--water-foam); font-size:0.7rem; font-weight:700; margin:0 8px 0 0; padding:2px 6px; border:1px solid rgba(255,255,255,0.1);",
          text: `Pick ${p.pick}`
        });

        listWrap.appendChild(el("div", {
          className: "score-row",
          style: "padding:8px 10px; display:flex; align-items:center; justify-content:space-between;"
        }, [
          el("div", { style: "display:flex; align-items:center; flex:1; margin-right:8px;" }, [
            pickBadge,
            el("span", { style: "font-size:0.92rem; font-weight:700; color:#fff; word-break:break-word;", text: displayPrompt })
          ]),
          toggleBtn
        ]));
      });
    }

    if (listWrap.children.length === 0) {
      listWrap.appendChild(el("p", {
        className: "muted center",
        style: "margin:16px 0; font-style:italic;",
        text: "No matching cards found."
      }));
    }
  }

  filterCardRows();

  const shuffleDeckBoxBtn = el("button", {
    className: "btn small ghost",
    style: "width:100%; margin-top:12px; display:flex; align-items:center; justify-content:center; gap:6px; font-weight:700;",
    onClick: () => {
      store.del(cfg.saveKey + ".persistent_prompt_deck");
      toast("Prompt deck box shuffled!");
    }
  }, [
    el("span", { style: "width:14px; height:14px; display:inline-block;" }, [icons.refresh()]),
    el("span", { text: "Reshuffle Prompt Deck Box Now" })
  ]);

  mount(
    topbarEl,
    tabRow,
    searchBar,
    bulkRow,
    listWrap,
    shuffleDeckBoxBtn
  );
}
