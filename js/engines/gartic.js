// Telephone Doodles: the drawing-chain engine with its own starting settings (write anything, a clock on every step).
export * from "./chain.js";
export const meta = { id: "gartic", title: "Telephone Doodles", min: 3, max: 10, onlineMin: 3 };
export const defaults = { start: "write", writeSeconds: 60, drawSeconds: 90, chaos: "none", style: "normal", blur: 0, tts: false };
