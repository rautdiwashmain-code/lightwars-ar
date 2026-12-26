// Everything extra around the game: Gun Game, Zombie Night and Boss Fight on screen, best-moment clips, death lines,
// ranks with a daily mission, festival events, floor power-ups, the giant drone, the kill replay and Defend the temple. The page calls the hooks returned by create(); without this file it plays as before.
import { createClips } from './clips.js?v=54';
import { createLines } from './lines.js?v=54';
import { createRanks, RANKS } from './ranks.js?v=54';
import { createEvents } from './events.js?v=54';
import { createFour } from './four.js?v=54';
import { createAdventure } from './adventure.js?v=54';
import { createGuardsMatch } from './guards-match.js?v=54';
import { createGuardsSolo } from './guards-solo.js?v=54';
import { createRoomLight } from './roomlight.js?v=54';

const CSS = `
#lwx-dark{position:fixed;inset:0;z-index:2;pointer-events:none;opacity:0;transition:opacity .8s;background:radial-gradient(circle at 50% 50%,#04080a26 min(26vw,22vh),#04080ab8 min(62vw,48vh))}
.lwx-night #lwx-dark{opacity:1}.lwx-zombie #lwx-dark{opacity:1;background:radial-gradient(circle at 50% 50%,#3f7a1f3d min(30vw,26vh),#0a1a06b0 min(70vw,54vh))}
.lwx-nocover #mine,.lwx-nokit .kit>div,.lwx-boss #alive{display:none!important}
.lwx-boss #boss{right:calc(var(--r) + 64px)}.lwx-boss #bossn{right:calc(var(--r) + 64px);white-space:nowrap}
#lwx-aim{position:absolute;left:0;right:0;top:calc(50% + 50px);text-align:center;font-weight:600;font-size:15px}
#layout2{grid-column:auto!important}
.lwx-me{position:fixed;inset:0;z-index:7;overflow-y:auto;touch-action:pan-y;background:var(--bg);padding:max(20px,var(--t)) var(--r) var(--b) var(--l)}
.lwx-me>div{max-width:460px;margin:0 auto;display:grid;gap:22px}.lwx-me section{display:grid;gap:10px}.lwx-me p{margin:0}.lwx-me .dim{color:var(--dim)}
.lwx-me h2{font-size:60px;color:var(--you)}.lwx-me h3{font:600 17px/1.3 Saira,system-ui,sans-serif;margin:0}
.lwx-me i{display:block;height:9px;border-radius:5px;background:#2a322f;overflow:hidden}.lwx-me i::after{content:"";display:block;height:100%;width:calc(var(--v)*100%);background:var(--you)}
.lwx-me button{touch-action:manipulation}.lwx-pair{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.lwx-clip{display:flex;gap:14px;align-items:center;text-align:left}.lwx-clip canvas{width:112px;max-height:200px;border-radius:8px;background:#141c19;flex:none;object-fit:contain}
.lwx-clip>div{display:grid;gap:8px;flex:1;min-width:0}.lwx-clip p{margin:0;font-size:14px;color:var(--dim);line-height:1.35}
.lwx-clip button{min-height:48px;padding:0 14px;border:1.5px solid var(--you);border-radius:8px;color:var(--you);background:none;width:100%;touch-action:manipulation}
.lwx-replay{position:fixed;inset:0;z-index:9;background:#000;color:#fff}.lwx-replay canvas{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.lwx-replay::before,.lwx-replay::after{content:"";position:absolute;left:0;right:0;height:11%;background:#000;z-index:1}.lwx-replay::before{top:0}.lwx-replay::after{bottom:0}
.lwx-replay .r{position:absolute;z-index:2;left:max(24px,var(--l));top:15%;font:800 24px/1 "Saira Extra Condensed",sans-serif;letter-spacing:.08em;display:flex;align-items:center;gap:8px;text-shadow:0 1px 4px #000}.lwx-replay .r::before{content:"";width:12px;height:12px;border-radius:50%;background:#ff3b4e}
.lwx-replay .k{position:absolute;z-index:2;left:max(24px,var(--l));bottom:15%;text-shadow:0 2px 6px #000}.lwx-replay .k b{display:block;font:800 46px/.95 "Saira Extra Condensed",sans-serif;text-transform:uppercase}.lwx-replay .k span{font-weight:600;font-size:15px}
.lwx-replay .a{position:absolute;z-index:3;right:max(20px,var(--r));bottom:15%;display:flex;gap:8px}.lwx-replay button{min-height:44px;padding:0 18px;border:1.5px solid #ffffffb3;background:#0b1e42d9;color:#fff;border-radius:4px;touch-action:manipulation}.lwx-replay .p{background:#0fa65a;border-color:#0fa65a}
.lwx-replay em{position:absolute;z-index:3;right:max(20px,var(--r));bottom:calc(15% + 54px);font-style:normal;font-size:14px;max-width:320px;text-align:right;text-shadow:0 1px 4px #000}.lwx-replay [hidden]{display:none}
@media(orientation:portrait){.lwx-replay .k{bottom:calc(15% + 84px)}.lwx-replay .a{left:20px}.lwx-replay .a button{flex:1;padding:0 8px}}
.lwx-got{display:grid;gap:14px}.lwx-got>p{margin:0;color:var(--dim)}
@media(max-height:480px){#title .two{grid-template-columns:repeat(4,auto)!important}.lwx-clip canvas{max-height:110px;width:auto;max-width:170px}#lwx-aim{top:calc(50% + 40px)}}`;
const BIG = 3.4, FAR = 16; // the giant boss: scale, and metres away. So far off that it stands in the same direction for everyone in the room

export function create(g) {
  const on_ = g.ex || (() => true);
  const { THREE, $, S, CONFIG, scene, camera, snd, say, note, buzz, store, look, slots, set } = g, V3 = THREE.Vector3;
  const el = (tag, o = {}, ...kids) => { const n = Object.assign(document.createElement(tag), o); n.append(...kids.filter((k) => k != null)); return n; };
  document.head.append(el('style', { textContent: CSS }));
  document.body.append(el('div', { id: 'lwx-dark' }));
  const aimText = el('div', { id: 'lwx-aim' }); $('hud').append(aimText);
  const cls = (name, on) => document.body.classList.toggle('lwx-' + name, !!on);

  const clips = createClips({ video: $('cam'), gl: $('gl'), store, note });
  const lines = createLines({ snd, store, session: (t) => window.LWAudio?.session?.(t) });
  const events = createEvents(THREE, { store, scene, on: () => on_('ranks') });
  let gained = [];
  const ranks = createRanks({ store,
    onUp: (name, about) => { if (!on_('ranks')) return; gained.push('New rank: ' + name); setTimeout(() => { say(name, about); snd.up(); }, 1600); },
    onMission: (text, xp) => { if (!on_('ranks')) return; gained.push('Mission done: +' + xp); setTimeout(() => { say('Mission done', '+' + xp + ' points'); snd.up(); }, 300); } });

  const mine = (s = g.pvp?.state) => s?.players.find((p) => p.id === s.me), kind = () => g.pvp?.state?.twist?.kind || null;
  const keepers = createGuardsMatch(g, { buzz, bossAt: () => foe?.at || null }), guest = createGuardsSolo(g), adventure = createAdventure(g, { ranks, guest }), four = createFour(g, { events, ranks }), giant = () => on_('giant') && !!g.vis;
  const bossName = () => (four.giantHere() || (giant() && !S.bossE) ? four.GIANT.name : events.now() === 'yeti' ? 'Yeti' : null), filming = () => on_('clips') || on_('replay');

  // the light of the real room, for everyone who stands in it
  const light = createRoomLight(THREE, { video: $('cam'), scale: () => (scene.background ? 0 : g.pictureScale()) }), held = new THREE.Quaternion();
  const seeRoom = (dt) => light.tick(dt, S.mode === 'pvp' && look.seen ? held.copy(g.toPhone).invert() : camera.quaternion);

  // ---------- Solo ----------
  const kites = [];
  let kiteAt = 5, recent = [], clean = 0, lastHp = 100;
  function clearKites() { for (const k of kites.splice(0)) k.free(); }
  function newGame() { clearKites(); clips.reset(); ranks.fresh(); gained = []; recent = []; clean = 0; lastHp = S.hp; kiteAt = 5; $('over').querySelector('.lwx-got')?.remove(); light.reset(); four.newGame(); adventure.newGame(); guest.newGame(); }
  function solo(dt) {
    seeRoom(dt); four.solo(dt); if (S.mode !== 'play') return; guest.tick(dt); if (S.mode !== 'play') return; adventure.solo(dt); if (S.mode !== 'play') return;
    if (S.hp < lastHp) clean = 0; lastHp = S.hp;
    events.snowfall(events.now() === 'yeti' && S.bossE, dt);
    if (events.now() === 'dashain' && kites.length < 2 && (kiteAt -= dt) <= 0) { kiteAt = 9 + Math.random() * 6; kites.push(events.kite()); note('A kite is up. Look high and shoot it down'); }
    for (let i = kites.length - 1; i >= 0; i--) if (!kites[i].tick(dt)) kites.splice(i, 1)[0].free();
  }
  function cut(k) {
    if (k.cut) return; k.cut = 0.01; S.score += 200; say('Changa chet!', '+200'); snd.up(); buzz(30);
    if (g.left('pulse') + g.left('mg') < 60) g.placeLoot('ammo');
  }
  function killed(e, big) {
    if (e.type === 'node') return;
    const p = e.pos.clone().project(camera), seen = p.z < 1 && Math.abs(p.x) < 1 && Math.abs(p.y) < 1, x = seen ? p.x : 0, y = seen ? p.y : 0;
    ranks.did(S.gun === 'khukuri' && S.slash <= 0 && !big ? 'knifeDown' : 'none'); ranks.did(big ? 'boss' : 'down');
    if (++clean === 8) { clean = 0; ranks.did('clean'); }
    const now = performance.now(); recent = recent.filter((t) => now - t < 2500); recent.push(now);
    if (big) clips.mark(60, 'Boss down', S.bossName, x, y); else if (!seen) return; else if (recent.length > 1) clips.mark(recent.length * 8, ['', '', 'Double', 'Triple'][recent.length] || recent.length + ' in a row', 'Wave ' + S.wave, x, y); else if (S.gun === 'khukuri') clips.mark(7, 'Khukuri', 'Wave ' + S.wave, x, y); else clips.mark(4, e.dies ? e.name || 'Down' : 'Drone down', 'Wave ' + S.wave, x, y);
  }
  function summary(people) {
    const card = on_('clips') ? clips.card({ people }) : null, box = el('div', { className: 'lwx-got' }), m = ranks.mission, n = ranks.next;
    if (!card && !on_('ranks')) return null;
    box.append(...[card, on_('ranks') && el('p', { textContent: [...gained, ranks.name + (n ? `, ${n.left} points to ${n.name}` : ', the top rank'), m.done ? null : `Today: ${m.text} (${m.did}/${m.need})`].filter(Boolean).join('. ') })].filter(Boolean));
    return box;
  }
  function over() { clearKites(); events.snowfall(false, 0); ranks.did('played'); $('over').querySelector('.lwx-got')?.remove(); { const got = summary(false), text = adventure.summary(); if (got) $('gain').after(got); if (text) { const p = el('p', { textContent: text }); if (got) got.prepend(p); else $('gain').after(el('div', { className: 'lwx-got' }, p)); } } chip(); replay(false); }
  const replay = (people) => { if (on_('replay')) clips.replay({ people, sound: () => snd.boom(null, false, 'drone_die') }); };

  // ---------- friend modes ----------
  let foe = null, front = null, faceT = 0, dry = 0, row = 0, step = -1, wasZombie = null, warned = 0;
  function loadout() {
    const k = kind(), me = mine(); if (!me || S.mode !== 'pvp') return;
    if (k === 'gungame') {
      const id = g.pvp.state.twist.ladder[me.step], G = CONFIG.guns[id];
      S.kit = { rocket: 0, grenade: 0, flash: 0 }; g.setLoadout(G.melee ? {} : { [id]: { mag: G.mag, reserve: G.reserve } }); S.lastGun = 'khukuri'; dry = 0;
    } else if (k === 'zombie' && me.zombie) { S.kit = { rocket: 0, grenade: 0, flash: 0 }; g.setLoadout({}); }
    if (!slots.includes(S.gun) || !S.ammo[S.gun]) if (k === 'gungame' || me.zombie) g.useGun(slots.find((x) => x && S.ammo[x]) || 'khukuri');
  }
  function clearFoe() { if (!foe) return; scene.remove(foe.g); foe.v?.dispose(); foe = null; $('boss').hidden = $('bossn').hidden = true; }
  function tidy() { clearFoe(); adventure.unmatch(); keepers.clear(); for (const c of ['night', 'zombie', 'nocover', 'nokit', 'boss']) cls(c, false); aimText.textContent = ''; events.snowfall(false, 0); }
  function begin() {
    tidy(); light.reset(); guest.clear(); four.clean(); adventure.clean(); clips.reset(); ranks.fresh(); gained = []; row = 0; step = -1; wasZombie = null; front = null; faceT = 0; warned = 0;
    const k = kind(); cls('nocover', k === 'boss'); cls('nokit', k === 'gungame'); cls('boss', k === 'boss'); cls('night', k === 'zombie');
    loadout();
  }
  function tick(dt, s, me, live) {
    seeRoom(dt); adventure.match(dt, live); keepers.tick(dt, s, me);
    const k = s.twist?.kind; if (!k) return;
    if (k === 'gungame') {
      if (me.step !== step) { step = me.step; loadout(); }
      // Out of rounds is not the end: a magazine arrives after a wait, so the ladder can never get stuck.
      const id = s.twist.ladder[me.step]; dry = live && !CONFIG.guns[id].melee && !g.left(id) ? dry + dt : 0;
      if (dry > 8) { loadout(); note('New rounds are in'); } else if (dry > 0.5 && dry < 0.6) note('Empty. New rounds in 8 seconds, or use the khukuri');
    }
    if (k === 'zombie' && me.zombie !== wasZombie) { wasZombie = me.zombie; cls('zombie', me.zombie); cls('nocover', me.zombie); cls('nokit', me.zombie); if (me.zombie) loadout(); }
    if (k === 'boss') bossTick(dt, s, me, live);
  }
  function build() {
    const o = new THREE.Group(), v = giant() ? g.vis.drone('striker') : events.now() === 'yeti' ? events.yeti() : g.vis?.boss('overlord');
    if (v && giant()) v.object3d.scale.multiplyScalar(CONFIG.droneSize * four.GIANT.scale / BIG);
    if (v) { v.object3d.rotation.y = Math.PI; o.add(v.object3d); } else o.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.9, 1), new THREE.MeshStandardMaterial({ color: 0x2a322f, emissive: 0xff4260, emissiveIntensity: 0.3 })));
    o.scale.setScalar(BIG); scene.add(o); snd.wave(true); return { g: o, v, pos: new V3(), base: null, hp: 1 };
  }
  function bossTick(dt, s, me, live) {
    const f = s.twist.foe; if (!f || s.phase !== 'live') return;
    foe ??= build();
    const here = look.seen ? g.heading(look.q) : 0, h = look.seen ? window.LWCover?.heading(look.q) : null;
    front ??= here;
    if (f.north === null && (faceT -= dt) <= 0) { faceT = 2; g.pvp.face?.(); }
    // With a compass on both phones the boss stands in one real direction for everyone. Without, it stands in front of you.
    const goal = f.north !== null && h?.north ? f.north - (h.yaw - here) : front, turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    foe.base = foe.base === null ? goal : foe.base + turn(goal - foe.base) * Math.min(1, dt * 0.8);
    const yaw = foe.base + (foe.yaw = (foe.yaw ?? f.yaw) + (f.yaw - (foe.yaw ?? f.yaw)) * Math.min(1, dt * 3)) * (look.seen ? 1 : 0.12);
    const o = foe.g; foe.pos.set(Math.sin(yaw) * FAR, CONFIG.floor + 1.05 * BIG, -Math.cos(yaw) * FAR); o.position.copy(foe.pos); o.up.set(0, 1, 0); o.lookAt(0, foe.pos.y * 0.6, 0);
    if (f.stunMs > 0) o.rotateZ(Math.sin(performance.now() / 110) * 0.1);
    if (look.seen) { o.position.applyQuaternion(g.toPhone); o.quaternion.premultiply(g.toPhone); }
    foe.at = o.position; const c = f.charge, share = c ? 1 - c.ms / c.of : 0; foe.charge = c ? Math.min(1, Math.max((foe.charge || 0) + dt / (c.of / 1000), share)) : 0;
    if (f.hp < foe.hp - 0.0005) foe.v?.hit(); foe.hp = f.hp;
    foe.v?.setHealth(f.hp); foe.v?.setCharge(foe.charge); foe.v?.setPhase?.(f.phase + 2); events.snowfall(events.now() === 'yeti', dt);
    $('boss').hidden = $('bossn').hidden = false; $('boss').firstChild.style.transform = `scaleX(${f.hp.toFixed(3)})`;
    set('xb', (bossName() || 'Overseer') + (c ? `: break its attack ${Math.round(c.broken * 100)}%` : f.stunMs > 0 ? ': stunned, hit it now' : ''), (t) => $('bossn').textContent = t);
    const on = live && !!hitFoe(null); S.seen = on; g.sight(on);
    // Point the way when it is out of view
    const v = foe.at.clone().normalize(), off = v.z > -0.8, a = g.arrow; if (a) { a.style.opacity = off && live ? 1 : 0; if (off) { const ang = Math.atan2(v.x, v.z > 0 ? v.y * 0.3 : v.y); a.style.transform = `rotate(${ang}rad) translateY(${-Math.min(innerWidth, innerHeight) * 0.33}px)`; } }
  }
  /** Is the giant boss under the crosshair? Wider for blasts. Shows the hit straight away; the host counts it. */
  function hitFoe(weapon) {
    if (!foe?.at) return false;
    if (weapon === 'khukuri') { g.tell('The khukuri cannot reach it. Use a gun', true); return false; }
    const d = -foe.at.z, r = 0.86 * BIG + { rocket: 1, grenade: 1.6, flash: 4, scatter: 0.5 }[weapon] * 1 || 0.86 * BIG;
    const hit = d > 0 && Math.hypot(foe.at.x, foe.at.y) < r * (foe.at.length() / FAR);
    if (hit && weapon && weapon !== 'flash') { S.hitT = 0.14; snd.fx('hit'); g.vis?.fx.impact(new V3(0, 0, -d + BIG * 0.6), { color: CONFIG.colors.you, size: 1.2 }); }
    return hit;
  }

  const who = (id) => g.who(id);
  const on = {
    state: (s) => {
      if (s.phase !== 'live' && s.phase !== 'countdown') { if (S.mode !== 'pvp') tidy(); }
      if (s.phase === 'countdown' || s.phase === 'lobby') clips.closeReplay();
      if (s.phase === 'lobby') { g.pvp.resultCard = null; if (told !== s.code + s.me) { told = s.code + s.me; g.pvp.setRank?.(ranks.level); if (lines.mine) g.pvp.shareLine?.(lines.mine); } }
    },
    line: (d) => lines.got(d),
    matchStart: () => { const k = kind(); if (k === 'gungame') say('Go', 'Every tag gives you the next gun'); else if (k === 'boss') say(bossName() || 'Overseer', 'Fight it together'); else if (k === 'zombie') mine()?.zombie ? say('Hunt', 'Tag them with your khukuri') : say('Survive', 'Three minutes. Keep them away from you'); },
    step: (d) => { if (d.mine) { if (d.why === 'knocked') { say('Knocked back', 'Back to the ' + CONFIG.guns[d.gun].name.toLowerCase()); buzz([60, 40, 60]); } else { setTimeout(() => { say(CONFIG.guns[d.gun].name, d.gun === 'khukuri' ? 'One khukuri tag wins it' : 'Gun ' + (d.step + 1) + ' of 5'); snd.up(); }, 700); } } else if (d.gun === 'khukuri') note(who(d.id) + ' is on the khukuri. Keep your distance'); },
    turned: (d) => {
      if (d.mine) { say('You are the zombie', d.first ? 'Khukuri only. Everyone you tag turns' : 'Hunt the others when you are back'); buzz([80, 40, 80, 40, 200]); snd.fx('boss_spawn'); } else if (d.first) { say(who(d.id) + ' is the zombie', 'Keep away from their khukuri'); snd.fx('boss_spawn'); } else note(who(d.id) + ' turned');
    },
    lastStand: (d) => { d.mine ? say('Last one standing', 'Hold on until time runs out') : note(who(d.id) + ' is the last survivor'); },
    aim: (a) => { const s = g.pvp?.state, p = a.id && s?.players.find((q) => q.id === a.id), t = kind() === 'zombie' && p ? (p.zombie ? 'Zombie: ' : 'Survivor: ') + p.name : ''; set('xa', t, (v) => aimText.textContent = v); },
    bossCharge: (d) => { const me = d.ids.includes(g.pvp.state.me); snd.fx('boss_charge'); if (me) { say('It aims at you', 'Shield up, or keep hitting it'); buzz([50, 50, 50]); } else if (performance.now() - warned > 6000) { warned = performance.now(); note('It aims at ' + d.ids.map(who).join(', ') + '. Hit it hard to stop it'); } },
    bossBroken: () => { say('Attack broken', 'It is stunned. Hit it now'); snd.fx('shield_break'); },
    bossStrike: (d) => {
      snd.fx('fire_boss'); if (!foe?.at) return; const me = d.ids.includes(g.pvp.state.me), from = foe.at.clone(), ice = events.now() === 'yeti' ? 0x9fe4ff : CONFIG.colors.foe;
      for (let i = 0; i < 4; i++) { const to = me ? new V3((Math.random() - 0.5) * 1.2, -0.5 - Math.random() * 0.5, -0.8) : from.clone().multiplyScalar(0.3).add(new V3(from.z * 0.4 * (i % 2 ? 1 : -1), -1, 0)); g.vis?.fx.beam(from, to, { color: ice, width: 0.16, life: 0.35 }); }
    },
    bossDown: () => { if (foe) { g.vis?.fx.explosion(foe.at, { size: 7, color: CONFIG.colors.foe }); } snd.fx('boss_die'); ranks.did('boss'); clips.mark(60, 'Boss down', 'Together'); },
    eliminated: (d) => {
      const s = g.pvp?.state, k = kind();
      if (on_('lines')) lines.out(d.id, s?.me);
      if (d.mine) { row = 0; if (k === 'boss') say('You are down', 'Back in 8 seconds, if a friend stays up'); else if (k === 'zombie' && !mine().zombie) say('They got you', who(d.by) + ' tagged you'); }
      if (!d.byMe) return;
      ranks.did('tag'); if (d.weapon === 'khukuri') ranks.did('knife'); if (++row === 3) ranks.did('row');
      clips.mark(10 + (d.weapon === 'khukuri' ? 15 : d.weapon === 'rail' ? 8 : 0) + Math.min(5, row) * 4, k === 'zombie' && mine().zombie ? 'Turned' : d.weapon === 'khukuri' ? 'Khukuri' : row > 2 ? row + ' in a row' : 'Tagged', who(d.id));
    },
    respawn: (d) => { if (d.mine) loadout(); },
    shotRefused: (d) => { const t = { friendly: kind() === 'zombie' ? 'Same side. Find the others' : '', wrong_gun: 'That gun does not count right now' }[d.reason]; if (t) g.tell(t, true); },
    matchEnd: (d) => { const s = g.pvp.state, me = mine(s); ranks.did('played'); if (d.winners.includes(me?.team || me?.id)) ranks.did('won'); clips.mark(0, '', ''); g.pvp.resultCard = summary(s.mode !== 'boss'); tidy();
      // Victory or Defeat has the screen first. If the next match is already starting, there is no replay.
      if (on_('replay')) setTimeout(() => { if (S.mode === 'lobby' && !['live', 'countdown', 'lobby'].includes(g.pvp?.state?.phase)) replay(s.mode !== 'boss'); }, d.winners.includes(me?.team || me?.id) ? 2100 : 3300); },
  };
  let told = '';
  function enter(pvp) { told = ''; pvp.rankName = (n) => (on_('ranks') && RANKS[n]) || ''; pvp.resultCard = null; return [...Object.entries(on), ...Object.entries(keepers.events)].map(([k, f]) => pvp.on(k, f)); }
  function leave() { tidy(); lines.forget(); clips.reset(); chip(); }

  // ---------- your page: rank, mission, event, clips, death line ----------
  const open = el('button', { id: 'lwx-open', className: 'line', onclick: () => show() }); $('go2').after(open);
  const chip = () => { open.textContent = ranks.name; open.setAttribute('aria-label', 'Your rank, mission and extras. ' + ranks.name); };
  const page = el('div', { className: 'lwx-me', hidden: true }); document.body.append(page);
  let recording = false, trouble = '';
  function show() {
    const m = ranks.mission, n = ranks.next, bar = (v) => { const i = el('i'); i.style.setProperty('--v', v.toFixed(3)); return i; };
    const toggle = (text, get, flip) => el('button', { className: 'line', textContent: text + ': ' + (get() ? 'on' : 'off'), onclick: () => { flip(!get()); show(); } });
    const rec = el('button', { className: 'line', textContent: recording ? 'Stop' : lines.mine ? 'Record again' : 'Record', onclick: () => recordLine() });
    const level = bar(0); level.id = 'lwx-level'; level.hidden = !recording;
    const done = () => { lines.finish(); page.hidden = true; };
    page.replaceChildren(el('button', { className: 'back fix', textContent: '‹', ariaLabel: 'Back', onclick: done }), el('div', {},
      el('section', {}, el('h2', { textContent: ranks.name }), el('p', { textContent: ranks.about }), n ? bar(n.share) : null,
        el('p', { className: 'dim', textContent: (n ? `${n.left} points to ${n.name}. ` : 'You are at the top. ') + (ranks.streak ? `${ranks.streak} ${ranks.streak === 1 ? 'day' : 'days'} in a row.` : 'Finish a game today to start a day streak.') })),
      el('section', {}, el('h3', { textContent: m.done ? 'Today’s mission: done' : 'Today’s mission' }), el('p', { textContent: m.text }), bar(m.did / m.need), el('p', { className: 'dim', textContent: m.done ? 'A new one comes tomorrow.' : `${m.did} of ${m.need}` })),
      el('section', {}, el('h3', { textContent: 'Festival event' }), el('p', { textContent: events.about }), el('button', { className: 'line', textContent: 'Event: ' + events.label, onclick: () => { events.pick = events.order[(events.order.indexOf(events.pick) + 1) % events.order.length]; show(); } })),
      el('section', {}, el('h3', { textContent: 'Your death line' }), el('p', { textContent: 'Say something, up to 2.5 seconds. Everyone in the match hears it when you are out. It is kept on this phone and sent only to the friends in your room.' }),
        level, el('div', { className: 'lwx-pair' }, rec, el('button', { className: 'line', textContent: 'Play it', disabled: !lines.mine || recording, onclick: () => { snd.start(); lines.preview(); } })),
        lines.mine && !recording ? el('button', { className: 'line', textContent: 'Delete it', onclick: () => { lines.remove(); show(); } }) : null, trouble ? el('p', { textContent: trouble }) : null,
        toggle('Hear death lines', () => lines.hear, (v) => lines.hear = v)),
      el('section', {}, el('h3', { textContent: 'Best-moment clip' }), el('p', { textContent: clips.able ? 'Your best moment of each game can be made into a short video. It stays on this phone until you share it.' : 'This browser cannot make videos.' }), clips.able ? toggle('Clips', () => clips.on, (v) => clips.on = v) : null),
      el('button', { className: 'big', textContent: 'Done', onclick: done })));
    page.hidden = false; chip();
  }
  async function recordLine() {
    if (recording) return lines.finish();
    snd.start(); recording = true; trouble = ''; snd.music('off'); show();
    try { if (!await lines.record((v) => $('lwx-level')?.style.setProperty('--v', v.toFixed(2)))) trouble = 'Nothing was heard. Hold the phone closer and try again.'; }
    catch (e) { console.warn('[lines]', e); trouble = e.name === 'NotAllowedError' ? 'The mic is blocked. Allow the microphone for this page, then try again.' : 'The mic could not be opened. Close other apps that use it and try again.'; }
    recording = false; snd.music('menu'); if (!page.hidden) { show(); if (!trouble) lines.preview(); }
  }
  chip();

  const night = (x, w, h) => { const f = x.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.26, w / 2, h / 2, Math.min(w, h) * 0.62); f.addColorStop(0, '#0000'); f.addColorStop(1, '#04080aa8'); x.fillStyle = f; x.fillRect(0, 0, w, h); };
  return {
    hitKeeper: (w) => keepers.hit(w), keepers, guest, light, kites, clips, lines, ranks, events, four, safe: () => four.safe(), giant: () => giant() && four.giant(), won: () => adventure.won(), title: () => adventure.title() || four.title(), trigger: () => adventure.trigger(), slow: dt => adventure.slow(dt), warm: () => adventure.load().catch(() => {}), adventure, boltHit: (b) => four.boltHit(b), get ownWaves() { return four.ownWaves || adventure.on; }, bestKey: () => adventure.bestKey() || (S.temple ? 'lw-best-temple' : 'lw-best'), newGame, solo, cut, killed, over, begin, tick, hitFoe, enter, leave, show, get foe() { return foe; },
    did: (what) => ranks.did(what),
    boss: () => (events.now() === 'yeti' ? events.yeti() : null), bossName,
    /** Loot looks like an oil lamp during Tihar. */
    dress(o) {
      if (events.now() !== 'tihar') return; const d = events.diyo(), old = o.userData.free; o.userData.box.visible = false; d.o.position.y = -0.02; d.o.scale.setScalar(0.85); o.add(d.o);
      const icon = o.children.find((c) => c.isSprite && c.renderOrder === 3); if (icon) { icon.position.y = 0.34; icon.scale.setScalar(0.15); } d.face = () => { d.o.rotation.y = Math.atan2(camera.position.x - o.position.x, camera.position.z - o.position.z); }; lamps.add(d); o.userData.free = () => { lamps.delete(d); d.free(); old?.(); };
    },
    locked: () => S.mode === 'pvp' && (kind() === 'gungame' || !!mine()?.zombie),
    noLoot: () => kind() === 'gungame' || !!mine()?.zombie,
    goal: (s, me) => ({ gungame: 'Gun ' + (me.step + 1) + ' of 5', zombie: s.twist?.survivors + (s.twist?.survivors === 1 ? ' survivor' : ' survivors'), boss: 'Damage' }[s.twist?.kind]),
    role: (s, me) => ({ zombie: me.zombie ? 'Zombie' : 'Survivor', boss: 'Boss' }[s.twist?.kind]),
    foeName: (id) => (id === 'boss' ? 'The ' + (bossName() || 'Overseer') : null),
    bossMusic: () => kind() === 'boss',
    hasLine: (id) => lines.has(id, g.pvp?.state?.me),
    frame(dt) {
      events.tick(dt); clock += dt; for (const d of lamps) { d.tick(clock); d.face(); }
      const live = S.mode === 'play' || (S.mode === 'pvp' && g.pvp?.state?.phase === 'live');
      clips.smooth = on_('replay'); if (filming()) clips.frame(dt, live, g.zoom(), kind() === 'zombie' ? night : undefined);
      if (S.mode === 'title') { if (kites.length) clearKites(); if (four.pads.length || four.temple) four.clean(); if (adventure.on) adventure.clean(); if (guest.here) guest.clear(); adventure.unmatch(); }
    },
  };
}
const lamps = new Set(); let clock = 0;
