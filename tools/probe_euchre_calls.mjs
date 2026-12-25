// node tools/probe_euchre_calls.mjs: how often the computers order up, call in round two, are stuck, make it and get euchred, for a few threshold settings. For tuning, not a test.
import * as E from '../js/engines/euchre.js';
import { seeded } from '../js/engines/core.js';
const NAMES = ['Ann', 'Bo', 'Cy', 'Di'];
function run(tune, games) {
  Object.assign(E.TUNE, tune);
  const st = { r1: 0, r2: 0, stuck: 0, made: 0, euchred: 0, hands: 0, loner: 0, lonerMade: 0, thrown: 0 };
  for (let g = 0; g < games; g++) {
    const rng = seeded(1000 + g);
    const s = E.init(NAMES, { target: 10 }, { rng, now: 0, local: true });
    let n = 0, lastPhase = null;
    while (!E.isDone(s) && n++ < 20000) {
      if (s.phase === 'scoring') { const sm = s.summary; st.hands++; if (sm.team === E.teamOf(sm.maker)) st.made++; else st.euchred++; if (sm.alone) { st.loner++; if (sm.team === E.teamOf(sm.maker) && sm.points >= 1) st.lonerMade++; } E.reduce(s, { type: 'next' }, { who: 'Ann', rng, now: 0, local: true }); continue; }
      const before = s.phase;
      const who = E.pending(s)[0];
      E.autoplay(s, who, { rng, now: 0, local: true });
      if (before === 'bid1' && s.phase !== 'bid1' && s.phase !== 'bid2') st.r1++;
      if (before === 'bid2' && (s.phase === 'play')) { st.r2++; if (s.stick && E.pending(s)[0] && false) st.stuck++; }
    }
  }
  return st;
}
for (const t of [{ order: 5.4, call: 4.8, alone: 8.8 }, { order: 5.4, call: 4.8, alone: 9.4 }]) {
  const r = run({ ...t }, 60);
  const calls = r.r1 + r.r2;
  console.log(`order>=${t.order} call>=${t.call}: ${r.hands} hands; ordered up ${r.r1}, named in round two ${r.r2}; makers made it ${(100 * r.made / r.hands).toFixed(0)}% , euchred ${(100 * r.euchred / r.hands).toFixed(0)}%; loners ${r.loner} (${r.lonerMade} made)`);
}
