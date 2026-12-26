// Draws the guards that players call in a friend match. The host's phone decides everything (pvp/summons.js); this only shows it.
// A phone knows which way its friends are, not where they stand. So a guard stands beside its owner as this phone last saw them,
// and beside you when it is your own. Everything here is in room directions, turned with the phone.

const STAND = 1.25, PERSON = 1.7, NEAR = 1.5, FAR = 6.5; // metres
const CLOSEST = 4.2; // a guard nearer than this fills a phone's narrow picture
const REACH = { khukuri: 2.6 };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** g is what the page gives the extras. bossAt() is where the boss is on this phone, seen from the camera, or null. */
export function createGuardsMatch(g, { bossAt = () => null, buzz = () => {} } = {}) {
  const { THREE, scene, camera, snd, look, toPhone, CONFIG, S } = g, V3 = THREE.Vector3;
  const world = new THREE.Group(), up = new Map(), places = new Map(), turn = new THREE.Quaternion(), ray = new V3(), tmp = new V3();
  let pair = null, loading = null, retry = 0, colours = '';
  scene.add(world);

  const css = document.createElement('style');
  css.textContent = `.gtag{position:fixed;left:0;top:0;z-index:2;pointer-events:none;text-align:center;font:700 11px/1.15 system-ui,sans-serif;color:#fff;text-shadow:0 1px 3px #000;white-space:nowrap}
.gtag i{display:block;width:64px;height:5px;margin:3px auto 0;border-radius:3px;background:#0009;overflow:hidden}.gtag i::after{content:"";display:block;height:100%;width:calc(var(--h)*100%);background:var(--c)}
.gtag b{display:none;margin:2px auto 0;padding:2px 8px;border-radius:9px;background:#d4142c;width:max-content}.gtag.aim b{display:block}`;
  document.head.append(css);

  const hash = (id) => [...String(id)].reduce((n, c) => (n * 31 + c.charCodeAt(0)) | 0, 7);
  const headingNow = () => { ray.set(0, 0, -1).applyQuaternion(turn); return Math.atan2(ray.x, -ray.z); };
  const at = (a, d, y = 0) => new V3(Math.sin(a) * d, y, -Math.cos(a) * d);

  function load() {
    if (pair || loading || performance.now() < retry) return;
    loading = import('./guards-pair.js?v=56').then(async (m) => {
      const p = m.createPair(THREE, { vis: g.vis, snd, floor: CONFIG.floor, eye: () => new V3(), buzz, scene, renderer: g.renderer });
      await p.load();
      pair = p;
    }).catch((e) => { console.warn('Guards did not load', e); retry = performance.now() + 5000; }).finally(() => { loading = null; });
  }

  /** Where a player is: { a: direction in the room, d: metres }. Kept after they leave the picture. */
  function locate(p) {
    const box = g.pvp.whereIs?.(p.id), k = g.pictureScale?.(), v = document.getElementById('cam');
    if (box && k && v?.videoWidth) {
      const w = v.videoWidth * k, h = v.videoHeight * k; // the picture's size, 3 m away
      tmp.set((box.x + box.w / 2 - 0.5) * w, 0, -3).applyQuaternion(turn);
      const now = { a: Math.atan2(tmp.x, -tmp.z), d: clamp(3 * PERSON / Math.max(0.1, box.h * h), NEAR, FAR) }, was = places.get(p.id);
      if (was?.real) { was.a = wrap(was.a + wrap(now.a - was.a) * 0.15); was.d += (now.d - was.d) * 0.1; } else places.set(p.id, { ...now, real: true });
    }
    if (!places.has(p.id)) places.set(p.id, { a: headingNow() + (hash(p.id) & 1 ? 0.75 : -0.75), d: 3.4, real: false }); // not seen yet: a guess, until the camera finds them
    return places.get(p.id);
  }

  /** The point a blow goes to, in the room. */
  function targetAt(id, s, own) {
    if (id === s.me) return new V3(0, -0.35, 0);
    if (id === 'boss') { const b = bossAt(); return b ? b.clone().applyQuaternion(turn) : at(headingNow(), 8, 1); }
    const p = s.players.find((q) => q.id === id);
    if (p && (places.get(id)?.real || g.pvp.whereIs?.(id))) { const w = locate(p); return at(w.a, w.d, -0.35); }
    return own.clone().setY(0).multiplyScalar(2.4).setY(-0.35); // somewhere behind him, for a player this phone has not seen
  }

  function tagOf(q, p, mine, mate) {
    const el = document.createElement('div');
    el.className = 'gtag';
    el.style.setProperty('--c', mine || mate ? '#b9f53a' : '#ff5a3c');
    el.append(q.man.name, document.createElement('br'), mine ? 'Your guard' : p.name + '\u2019s guard', document.createElement('i'), Object.assign(document.createElement('b'), { textContent: 'Attacking you' }));
    (document.getElementById('hud') || document.body).append(el);
    return el;
  }

  /** Nobody of your own side can be hurt, and neither can their guard. In Zombie Night the sides change while you play. */
  const isMate = (p, s, me) => s.mode === 'boss' || (!!p.team && p.team === me.team) || (s.twist?.kind === 'zombie' && !!p.zombie === !!me.zombie);
  function arrive(p, s, me) {
    const man = pair.make(p.keeper.kind), mine = p.id === s.me, mate = !mine && isMate(p, s, me);
    const q = { man, id: p.id, kind: p.keeper.kind, mine, mate, side: mine ? 1 : hash(p.id) & 2 ? 1 : -1, a: headingNow(), spot: null, aim: null, aimUntil: 0 };
    world.add(man.g);
    q.tag = tagOf(q, p, mine, mate);
    up.set(p.id, q);
  }
  /** why 'shot': he falls. Otherwise his time is over. */
  function part(q, why) {
    up.delete(q.id);
    q.tag.remove();
    leaving.add(q.man);
    q.man[why === 'shot' ? 'fall' : 'leave'](() => leaving.delete(q.man));
  }
  const leaving = new Set();

  function stand(q, p) {
    let v;
    if (q.mine) { // ahead of you and to the side, so the middle of the picture stays free; he moves when you turn away from him or onto him
      const h = headingNow();
      const beside = Math.abs(wrap(q.a + q.side * 0.36 - h));
      if (Math.abs(wrap(h - q.a)) > 0.9 || beside < 0.2) q.a = h;
      v = at(q.a + q.side * 0.36, 4.6);
    } else {
      const w = locate(p), d = Math.max(CLOSEST, w.d - 0.35);
      v = at(w.a + q.side * Math.asin(STAND / d), d);
    }
    if (!q.spot || q.spot.distanceTo(v) > (q.mine ? 0.3 : 0.55)) { q.spot = v; q.man.moveTo(v); }
  }

  function label(q, p) {
    const now = performance.now(), aimed = q.aim === g.pvp.state.me && now < q.aimUntil;
    tmp.copy(q.man.at).applyQuaternion(turn).setY(CONFIG.floor + q.man.height + 0.28).applyQuaternion(world.quaternion); // `at` comes as seen from the camera
    const behind = tmp.z > -0.1, high = tmp.project(camera).y > 1 - 224 / innerHeight; // his head is at the top of the picture: the name goes on his belt, not on his face
    if (high && !behind) tmp.copy(q.man.at).applyQuaternion(turn).setY(CONFIG.floor + q.man.height * 0.5).applyQuaternion(world.quaternion).project(camera);
    let x = (tmp.x * 0.5 + 0.5) * innerWidth, y = (0.5 - tmp.y * 0.5) * innerHeight, out = behind || x < 60 || x > innerWidth - 60;
    if (behind) x = x < innerWidth / 2 ? innerWidth : 0;
    q.tag.hidden = out && !aimed; // out of the picture he only shows at its edge while he attacks you
    if (q.tag.hidden) return;
    x = clamp(x, 70, innerWidth - 70); y = out ? innerHeight * 0.42 : clamp(y, 112, innerHeight - 90);
    const b = document.getElementById('arms')?.getBoundingClientRect(); // the name keeps clear of the Guns button
    if (b?.width && x > b.left - 48 && x < b.right + 48 && y > b.top - 2 && y - 34 < b.bottom) x = b.left - 50;
    q.tag.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`;
    q.tag.classList.toggle('aim', aimed);
    q.tag.style.setProperty('--h', p.keeper.hp);
  }

  function clear() {
    for (const q of up.values()) q.tag.remove();
    up.clear(); leaving.clear(); places.clear();
    pair?.clear();
  }

  function tick(dt, s, me) {
    const on = !!g.pvp.guardsReady?.().on;
    if (!on || !['countdown', 'live'].includes(s.phase)) { if (up.size || leaving.size) clear(); if (on) load(); return; }
    load();
    if (!pair) return;
    pair.ready();
    world.quaternion.copy(look.seen ? toPhone : camera.quaternion.clone().invert());
    turn.copy(world.quaternion).invert();
    if (g.room) { const [r, gg, b] = g.room.map((c) => clamp(0.42 + c * 1.5, 0.42, 1)); const key = [r, gg, b].map((c) => c.toFixed(2)).join(); if (key !== colours) { colours = key; pair.room(r, gg, b); } }
    for (const p of s.players) if (p.id !== s.me && (p.keeper || places.has(p.id)) && p.alive) locate(p);
    for (const p of s.players) {
      const q = up.get(p.id);
      if (!p.keeper) { if (q) part(q, 'time'); continue; }
      if (q && q.kind !== p.keeper.kind) part(q, 'time');
      if (!up.has(p.id)) arrive(p, s, me);
    }
    for (const [id, q] of up) {
      const p = s.players.find((x) => x.id === id);
      if (!p) { part(q, 'gone'); continue; }
      const mate = !q.mine && isMate(p, s, me);
      if (mate !== q.mate) { q.mate = mate; q.tag.style.setProperty('--c', mate ? '#b9f53a' : '#ff5a3c'); }
      stand(q, p);
      if (performance.now() > q.aimUntil && !q.mine) q.man.face(new V3(0, -0.3, 0));
      else if (q.aim) q.man.face(targetAt(q.aim, s, q.spot));
      else q.man.face(at(q.a, 6, -0.3));
      q.man.update(dt, new V3());
      label(q, p);
    }
    for (const man of [...leaving]) man.update(dt, new V3());
  }

  /** The guard under the crosshair, for pvp.fire: its owner's id, or null. Yours and your team's never stop a shot. */
  function hit(weapon) {
    let best = null, near = REACH[weapon] || Infinity;
    const wide = weapon === 'scatter' || weapon === 'grenade' || weapon === 'rocket' ? 0.05 : 0.018;
    for (const q of up.values()) {
      if (q.mine || q.mate) continue;
      for (const [x, y] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
        camera.getWorldDirection(ray); // the same help with aiming that a player gets
        ray.x += x * wide; ray.y += y * wide;
        const t = q.man.ray(new V3(), ray.normalize()); // his bones are already turned with the phone
        if (t !== null && t < near) { near = t; best = q; }
      }
    }
    if (best) { best.man.flinch(Math.random() - 0.5); S.hitT = 0.16; snd.fx('hit_armor'); }
    return best?.id ?? null;
  }

  const nameOf = (id) => g.pvp?.state?.players.find((p) => p.id === id)?.name || 'Someone';
  const events = {
    keeperUp: (d) => { if (d.id !== g.pvp.state.me && !up.get(d.id)?.mate) g.note(nameOf(d.id) + ' called a guard'); },
    keeperAim: (d) => {
      const q = up.get(d.id), s = g.pvp.state;
      if (d.target === s.me) buzz([40, 40, 40]);
      if (!q) return;
      q.aim = d.target; q.aimUntil = performance.now() + d.ms + 250;
      q.man.attack(targetAt(d.target, s, q.spot || at(q.a, 3)), d.ms, Math.random() < 0.4);
    },
    keeperBlow: () => {},
    keeperFlinch: (d) => { const q = up.get(d.id); if (q) { q.aimUntil = 0; q.man.flinch(1); } if (d.by === g.pvp.state.me) g.note('You stopped his blow'); },
    keeperDown: (d) => {
      const q = up.get(d.id), me = g.pvp.state.me;
      if (q) part(q, d.why);
      if (d.why === 'shot') g.note(d.id === me ? 'Your guard is down' : d.by === me ? 'You beat ' + nameOf(d.id) + '\u2019s guard' : nameOf(d.id) + '\u2019s guard is down');
      else if (d.id === me && d.why === 'time') g.note('Your guard has gone to rest');
    },
  };
  return { tick, hit, clear, events, get up() { return [...up.values()]; }, get loaded() { return !!pair; } };
}
