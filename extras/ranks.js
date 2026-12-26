// Ranks, day streak and one mission a day. Lives on this phone only, no account.

export const RANKS = ['Lakhey', 'Gurkha', 'Sagarmatha'].flatMap((n) => ['I', 'II', 'III'].map((r) => n + ' ' + r));
export const STEPS = [0, 100, 250, 450, 700, 1000, 1400, 1900, 2500];
export const ABOUT = {
  Lakhey: 'Named for the masked guardian who dances through Kathmandu’s streets in Newar tradition.',
  Gurkha: 'Named for the soldiers from Nepal known across the world for their courage.',
  Sagarmatha: 'Nepal’s own name for Mount Everest. There is nothing higher.',
};
export const XP = { tag: 20, knife: 10, down: 1, boss: 25, played: 15, won: 40, mission: 60, day: 10 };
/** count: which happenings move it. Every mission can be done alone; tags on friends count for more. */
export const MISSIONS = [
  { text: 'Take down 25 drones, or tag friends 5 times', need: 25, count: { down: 1, tag: 5 } },
  { text: 'Make 5 khukuri cuts that finish a drone or a friend', need: 5, count: { knifeDown: 1, knife: 1 } },
  { text: 'Beat a boss, alone or with friends', need: 1, count: { boss: 1 } },
  { text: 'Clear 4 waves in one Solo game, or finish a friend match', need: 4, count: { wave: 1, played: 4 }, inOne: true },
  { text: 'Take down 8 drones without being hit, or tag 3 friends in a row', need: 1, count: { clean: 1, row: 1 } },
  { text: 'Pick up 6 crates', need: 6, count: { crate: 1 } },
];
const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dayNumber = (d) => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
export const rankAt = (xp) => STEPS.findLastIndex((s) => xp >= s);

export function createRanks({ store, now = () => new Date(), onUp = () => {}, onMission = () => {} }) {
  let me = { xp: 0, streak: 0, last: 0, day: '', did: 0, done: false };
  try { const old = JSON.parse(store.get('lw-rank') || '{}'); for (const k in me) if (typeof old[k] === typeof me[k] && (typeof me[k] !== 'number' || (Number.isFinite(old[k]) && old[k] >= 0))) me[k] = old[k]; } catch { /* starts fresh */ }
  me.xp = Math.max(0, Math.floor(me.xp) || 0);
  const save = () => store.set('lw-rank', JSON.stringify(me));
  function today() { const d = now(), key = dayKey(d); if (me.day !== key) Object.assign(me, { day: key, did: 0, done: false }); return dayNumber(d); }
  const mission = () => { const n = today(); return MISSIONS[n % MISSIONS.length]; };
  function add(xp) { const was = rankAt(me.xp); me.xp += xp; const is = rankAt(me.xp); if (is > was) onUp(RANKS[is], ABOUT[RANKS[is].split(' ')[0]]); }

  return {
    /** Something happened: tag, knife, down, knifeDown, boss, wave, played, won, clean, row, crate. */
    did(what) {
      const m = mission(), n = today();
      if (what === 'played' && me.last !== n) { me.streak = me.last === n - 1 ? me.streak + 1 : 1; me.last = n; }
      if (XP[what]) add(XP[what]);
      if (!me.done && m.count[what]) {
        me.did = Math.min(m.need, me.did + m.count[what]);
        if (me.did >= m.need) { me.done = true; const bonus = XP.mission + XP.day * Math.min(5, me.streak); onMission(m.text, bonus); add(bonus); }
      }
      save();
    },
    /** A new game starts: missions that must be done in one go begin again. */
    fresh() { if (mission().inOne && !me.done) me.did = 0; },
    get level() { return rankAt(me.xp); }, get name() { return RANKS[rankAt(me.xp)]; }, get about() { return ABOUT[RANKS[rankAt(me.xp)].split(' ')[0]]; },
    /** Missing a day starts the streak again, and nothing else is lost. */
    get streak() { const n = today(); return me.last >= n - 1 ? me.streak : 0; },
    get next() { const l = rankAt(me.xp); return l === STEPS.length - 1 ? null : { name: RANKS[l + 1], share: (me.xp - STEPS[l]) / (STEPS[l + 1] - STEPS[l]), left: STEPS[l + 1] - me.xp }; },
    get mission() { const m = mission(); return { text: m.text, need: m.need, did: me.did, done: me.done }; },
    get xp() { return me.xp; },
  };
}
