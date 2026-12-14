// Telestrations: the drawing-chain engine with its own starting settings (pick a phrase from three, no clocks).
export * from "./chain.js";
export const meta = { id: "telestrations", title: "Telestrations", min: 3, max: 10, onlineMin: 3 };
export const defaults = { start: "choose", writeSeconds: 0, drawSeconds: 0, chaos: "none", style: "normal", blur: 0, tts: false };
