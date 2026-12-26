// Blitz in the games where drones come: Solo and Defend the temple. He stands on your floor, runs under a drone, jumps and breaks it.
// The drones stay as they are; he is there on top of them. His button is the one of Adventure and the friend matches.
const RULES = { first: 6, stay: 24, rest: 32, every: 0.5, hurt: 45, far: 5.6, reach: 7.4, top: 1.9, near: 2.2 };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** g is what the page gives the extras. */
export function createGuardsSolo(g) {
  const { THREE, S, CONFIG, scene, camera, snd, ex } = g, V3 = THREE.Vector3, F = CONFIG.floor, world = new THREE.Group();
  let pair = null, loading = null, retry = 0, man = null, left = 0, rest = 0, next = 0, foe = null, spot = null, side = 1; const leaving = new Set(); scene.add(world);
  const on = () => S.mode === 'play' && !S.adventure && !!g.vis && ex('guards'), heading = () => g.heading(camera.quaternion);
  function load() {
    if (pair || loading || performance.now() < retry) return;
    loading = import('./guards-pair.js?v=56').then(async (m) => { const p = m.createPair(THREE, { vis: g.vis, snd, floor: F, eye: () => camera.position, buzz: g.buzz, scene, renderer: g.renderer }); await p.load(); pair = p; })
      .catch((e) => { console.warn('Blitz did not load', e); retry = performance.now() + 5000; }).finally(() => { loading = null; });
  }
  function clear() { man = foe = spot = null; leaving.clear(); pair?.clear(); }
  function send() { const m = man; if (!m) return; man = foe = null; rest = RULES.rest; leaving.add(m); m.leave(() => leaving.delete(m)); }

  /** The drone to go for: one you do not look at, near him, and of a boss first the nodes that shield it. */
  function choose() {
    const a = heading(), me = man.at, can = S.foes.filter((e) => e.pos && !e.dies && !(e.type === 'boss' && e.nodes?.some((n) => n.hp > 0)) && Math.hypot(e.pos.x, e.pos.z) < 17 && Math.hypot(e.pos.x, e.pos.z) > RULES.near);
    const cost = (e) => me.distanceTo(e.pos) + (Math.abs(wrap(Math.atan2(e.pos.x, -e.pos.z) - a)) > 1.1 ? 6 : 0) + Math.max(0, e.pos.y - RULES.top) * 2;
    return can.sort((x, y) => cost(x) - cost(y))[0] || null;
  }
  const here = (e) => S.foes.includes(e), land = (e, n) => { if (S.mode === 'play' && here(e)) { g.damage(e, n, true); S.shake = Math.max(S.shake, 0.08); } };
  function fight() {
    if (man.busy || next > 0) return; foe = choose(); if (!foe) return; const e = foe, r = Math.hypot(e.pos.x, e.pos.z); man.face(e.pos);
    if (r < RULES.reach && e.pos.y < RULES.top) { man.leap(() => (here(e) && Math.hypot(e.pos.x, e.pos.z) < RULES.reach + 1 ? e.pos : null), () => land(e, RULES.hurt)); next = RULES.every; return; }
    // too far or too high to jump at: from below, with a blow through the air
    const k = Math.min(1, RULES.far / r); spot = new V3(e.pos.x * k, F, e.pos.z * k); if (Math.hypot(man.at.x - spot.x, man.at.z - spot.z) > 2) { man.moveTo(spot); next = 0.15; return; }
    man.attack(e.pos, 700, !!e.big); next = 1.5; setTimeout(() => man && land(e, RULES.hurt * 0.8), 700);
  }
  function stand() { const h = heading(), v = new V3(Math.sin(h + side * 0.34) * 4.4, F, -Math.cos(h + side * 0.34) * 4.4); if (!spot || spot.distanceTo(v) > 1.4) { spot = v; man.moveTo(v); } man.face(new V3(Math.sin(h) * 7, 0, -Math.cos(h) * 7)); }

  return {
    clear, newGame() { clear(); rest = RULES.first; if (on()) load(); }, get here() { return !!man; }, get man() { return man; }, get pair() { return pair; },
    /** Why he does not come, or null. */
    call() { if (!on()) return 'off'; if (man) return 'one_at_a_time'; if (rest > 0) return 'not_ready'; if (!pair) { load(); return 'loading'; } const h = heading(); side = Math.random() < 0.5 ? -1 : 1; man = pair.make('blitz'); world.add(man.g); left = RULES.stay; next = 0.4; spot = new V3(Math.sin(h + side * 0.2) * 4, F, -Math.cos(h + side * 0.2) * 4); man.moveTo(spot); g.say(man.name, 'Watch me'); return null; },
    /** What the button shows. */
    state() { return { on: on() && (!!pair || !!loading), can: true, up: man ? 'blitz' : null, wait: man ? 0 : Math.max(rest * 1000, pair ? 0 : 1000) }; },
    tick(dt) {
      if (!on()) { if (man || leaving.size) clear(); return; } load(); if (!man) rest = Math.max(0, rest - dt); if (!pair) return; pair.ready(); const c = g.room; pair.room(...c.map((x) => clamp(0.42 + x * 1.5, 0.42, 1)));
      if (man) { next -= dt; left -= dt; if (left <= 0 && !man.busy) send(); else { fight(); if (!foe) stand(); else if (!here(foe)) foe = null; } man?.update(dt, camera.position); } for (const m of [...leaving]) m.update(dt, camera.position);
    },
  };
}
