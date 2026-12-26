// Blitz on his own, without waves or enemies: for friend matches, where the people he fights are real and only seen through the camera.
// createPair() is cheap. load() fetches the body once; make('blitz') then gives one guard to place, move and time blows with.
// Everything is in room coordinates: y up, the floor at `floor`. A guard walks inside its group g, which itself stays at zero, because his coat
// is moving cloth. To turn the whole picture with the phone, put g in a parent and turn the parent.
import { createPeople } from './people.js?v=56';
import { createGear } from './gear.js?v=56';
import { createGrowls } from './growls.js?v=56';
import { createWorkshop } from './workshop.js?v=56';
import { createGuards, createGuardFight, GUARDS } from './guards.js?v=56';
import { MOVES, strike } from './moves.js?v=56';
import { createShadows } from './shadows.js?v=56';
import { LIGHT } from './roomlight.js?v=56';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ROAM = 1.3, pick = (a) => a[Math.floor(Math.random() * a.length)];

/** vis: visuals module, snd: the page's sound object, floor: height of the floor under the eyes (negative), eye(): where the player looks from. */
export function createPair(THREE, { vis, snd, floor = -1.45, eye = () => new THREE.Vector3(), buzz = () => {}, scene = null, renderer = null }) {
  const V3 = THREE.Vector3, lamp = { value: new V3().copy(LIGHT.from) }, sun = { value: lamp.value.clone() }, tint = new THREE.Color(1, 1, 1), all = new Set();
  let gear = null, sound = null, busy = null;
  const BOUNDS = [['hips', 'neck', 0.2], ['neck', 'head', 0.14], ['armL', 'foreL', 0.09], ['foreL', 'handL', 0.08], ['armR', 'foreR', 0.09], ['foreR', 'handR', 0.08], ['thighL', 'shinL', 0.11], ['shinL', 'footL', 0.09], ['thighR', 'shinR', 0.11], ['shinR', 'footR', 0.09]];
  const load = () => (busy ||= (async () => { if (!vis || !(await vis.loadHuman())) throw new Error('No body'); gear = createGear(THREE, { lamp, room: () => tint }); sound = createGrowls({ snd, eye }); })().catch((e) => { busy = null; throw e; }));

  function make(kind) {
    if (!gear) throw new Error('Call load() first'); const d = GUARDS.find((q) => q.way === kind) || GUARDS[0], g = new THREE.Group(), people = createPeople(THREE, { vis, scene: g, floor, lamp }), craft = createWorkshop(THREE, { gear, scene: g, floor }), hero = createGuards(THREE, { people, gear, craft }).make(d), body = hero.body;
    const bonePos = (b, n, out) => out.setFromMatrixPosition(b.bone[n].matrixWorld), S = { shake: 0 }, jobs = []; let T = 0, gone = false, dead = 0, ended = null, home = new V3(0, floor, -3), aimT = 0, standing = null, fade = 0, greet = 0;
    const e = { hero, body, name: d.name, size: d.size, x: 0, z: -3, y: 0, yaw: Math.PI, rest: 1, foe: null, pos: new V3(), at_: () => bonePos(body, 'spine1', new V3()) };
    /** Whoever is being fought. There is no body of ours there, only a place. */
    const ghost = { ghost: true, size: 1, hp: 1e9, x: 0, z: 0, y: 0, pos: new V3(), body: { jolt() {}, act: null, flip: 0 }, at_: () => ghost.pos.clone() }, shade = { ...ghost, pos: new V3(), at_: () => shade.pos.clone() }; // shade: thin air within his reach, for the forms he does while he waits
    // light and smoke, in this guard's own group
    const shows = [], canvas = make.glow ||= (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), f = x.createRadialGradient(32, 32, 0, 32, 32, 32); f.addColorStop(0, '#fff'); f.addColorStop(0.3, '#fff9'); f.addColorStop(1, '#fff0'); x.fillStyle = f; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
    const glow = (color) => new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }), show = (m, life, f) => { g.add(m); shows.push({ m, t: 0, life, f }); return m; }, drop = (q) => { q.m.removeFromParent(); if (!q.m.isSprite) q.m.geometry.dispose(); q.m.material.dispose(); };
    const spark = (p, s, color, life = 0.35, add = true) => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvas, color, transparent: true, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: false })); m.position.copy(p); show(m, life, (q, k) => { q.scale.setScalar(s * (0.6 + k)); q.material.opacity = (1 - k) * (add ? 1 : 0.4); }); };
    const ringOf = (x, z, r, color, life = 0.7) => show(new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 56).rotateX(-Math.PI / 2), glow(color)), life, (m, k) => { m.position.set(x, floor + 0.03, z); m.scale.setScalar(Math.max(0.01, r * (1 - (1 - k) ** 3))); m.material.opacity = 1 - k; });
    const fx = { harm() {}, spark, ringOf, show, glow }, later = (s, f) => jobs.push([T + s, f]), dust = (p, s = 1) => spark(p, 0.5 * s, 0x8a7a64, 0.5, false), sayNothing = () => {};
    const face = (q, dt, k = 5, to = q.yaw) => { const a = wrap(to - q.yaw); q.yaw = wrap(q.yaw + clamp(a, -k * dt, k * dt)); return Math.abs(a); };
    function go(q, x, z, speed, dt, { turn = 5 } = {}) { const dx = x - q.x, dz = z - q.z, l = Math.hypot(dx, dz); if (l < 0.04) { body.speed *= 0.8; return l; } const v = Math.min(speed, l / dt); q.x += dx / l * v * dt; q.z += dz / l * v * dt; body.speed += (v - body.speed) * Math.min(1, dt * 9); face(q, dt, turn, Math.atan2(-dx, -dz)); body.strafe = 0; return l; }
    const fight = createGuardFight(THREE, { S, F: floor, g: { snd, buzz, damage() {} }, camera: { get position() { return eye(); } }, kit: () => ({ sound }), last: () => fx, foes: () => [ghost], bonePos, blood() {}, dust, go, face, free() {}, later, slow() {}, byAlly: (f) => f(), front: () => Math.atan2(home.x, -home.z), say: sayNothing, on: () => !gone, dim: sayNothing,
      /** The stunts stay round the place this guard was given. */ keep(x, z) { const dx = x - home.x, dz = z - home.z, l = Math.hypot(dx, dz), k = l > ROAM ? ROAM / l : 1; return [home.x + dx * k, home.z + dz * k]; } });
    const calm = () => !e.trick && !body.act, at = (v) => { ghost.x = v.x; ghost.z = v.z; ghost.pos.copy(v); }, toGhost = () => Math.atan2(-(ghost.x - e.x), -(ghost.z - e.z));
    function put() { body.place(e.x, e.z, e.yaw + (body.turnBy || 0), floor + e.y + (body.hop || 0)); body.pose(); body.o.updateMatrixWorld(true); bonePos(body, 'spine1', e.pos); }
    hero.power = 3; hero.proud(true); body.step(0.001); put();
    const shadow = scene && renderer ? createShadows(THREE, { scene, renderer, lamp: sun, floor, size: 256, reach: 2.3, home: g }) : null; if (shadow) { shadow.cast(body.o); shadow.cast(hero.cape.m); shadow.on = true; }
    let air = null; // a leap at something in the air: { v(), hit(), t, s, from, to, up }

    function flight(dt) {
      const p = air.v(); if (!air.s) {
        if (!p || (air.run += dt) > 3) { air = null; home.set(e.x, floor, e.z); return; } at(p); const l = Math.hypot(p.x - e.x, p.z - e.z);
        if (l > 1.7) { body.act = null; go(e, p.x, p.z, 6, dt, { turn: 10 }); return; }
        const top = clamp(p.y - floor - 1.05, 0.15, 2.3), k = Math.max(0, 1 - 0.55 / (l || 1)); Object.assign(air, { t: 0, s: 2 * Math.sqrt(2 * top / 9.8), top, x: e.x, z: e.z, tx: e.x + (p.x - e.x) * k, tz: e.z + (p.z - e.z) * k }); // up as high as it takes, falling as anyone would
        const m = pick(['m_side', 'm_flipkick', 'm_spin']), M = MOVES[m]; body.speed = 0; e.yaw = toGhost(); strike(body, m, { pace: M.d * M.hit / Math.max(0.16, air.s / 2) }); sound.play('whoosh', e.at_(), { rate: 1.1, volume: 0.8 }); spark(new V3(e.x, floor + 0.05, e.z), 0.9, 0x8a7a64, 0.5, false); }
      const q = air; q.t += dt; const k = Math.min(1, q.t / q.s), a = Math.min(1, k * 2); e.x = q.x + (q.tx - q.x) * a; e.z = q.z + (q.tz - q.z) * a; e.y = 4 * q.top * k * (1 - k); if (p) at(p); face(e, dt, 9, toGhost());
      if (!q.done && k >= 0.5) { q.done = true; if (p) { spark(p, 1.5, d.glow, 0.25); sound.play('thud', p, { rate: 0.8, volume: 1.3 }); q.hit(); } }
      if (k >= 1) { e.y = 0; air = null; home.set(e.x, floor, e.z); aimT = 0.4; ringOf(e.x, e.z, 1.1, d.glow, 0.45); sound.play('thud', e.at_(), { rate: 0.6, volume: 0.9 }); }
    }

    const me = {
      kind, name: d.name, title: d.title, colour: d.glow, g, height: 1.8 * d.size, /** The middle of the body now, a new vector. */ get at() { return e.at_(); }, get state() { return dead ? 'down' : e.trick?.name || (body.act ? 'act' : 'stand'); },
      /** Where he belongs. He walks or runs there; the first call puts him there at once, in a flash of light. */
      moveTo(v) { if (!air) home.set(v.x, floor, v.z); if (!me.placed) { me.placed = true; e.x = v.x; e.z = v.z; e.yaw = Math.atan2(e.x, e.z); e.y = 0; put(); ringOf(e.x, e.z, 2.2, d.glow, 0.9); spark(e.at_(), 3, d.glow, 0.5); sound.play('gate', e.at_(), { volume: 0.8, rate: 0.7 }); fight.flip(e); greet = 1.6; } },
      /** Whom or what he looks at. */ face(v) { at(v); },
      /** A blow at v that lands after ms. He strikes the air so hard that it arrives. big: the heavy one. */
      attack(v, ms = 900, big = false) {
        if (dead) return; at(v); standing = null; hero.proud(false); fight.drop(e); aimT = 0.6; const s = Math.max(0.15, ms / 1000), run = Math.min(0.24, s * 0.35);
        const m = pick(big ? ['m_tornado', 'm_spin', 'm_axe'] : ['m_palm', 'm_cross', 'm_round', 'm_side']), M = MOVES[m], need = clamp(M.d * M.hit, 0.18, 0.6), at_ = Math.max(0, s - run - need), blow = () => { if (!dead && !gone) { sound.play('whoosh', e.at_(), { rate: big ? 0.7 : 1.1, volume: 0.8 }); strike(body, m, { pace: M.d * M.hit / need }); } };
        if (at_ > 0.5) strike(body, 'm_scorn', { pace: 1.2 / at_ }); at_ > 0.03 ? later(at_, blow) : blow(); if (big) spark(e.at_(), 2, d.glow, s);
        later(s - run, () => { if (dead || gone) return; const a = e.at_(), dir = ghost.pos.clone().sub(a), l = dir.length(); dir.normalize(); ringOf(e.x, e.z, big ? 2.6 : 1.4, d.glow, 0.5); sound.play('thud', a, { rate: big ? 0.5 : 0.85, volume: 1.2 }); for (let i = 0; i < (big ? 3 : 1); i++) { const w = show(new THREE.Mesh(new THREE.RingGeometry(0.76, 1, 40), glow(i % 2 ? 0xffffff : d.glow)), run + i * 0.06, (q, k) => { q.position.copy(a).addScaledVector(dir, l * k); q.scale.setScalar((big ? 0.62 : 0.34) * (0.5 + k)); q.material.opacity = 1 - k * 0.6; }); w.position.copy(a); w.lookAt(ghost.pos); } });
      },
      /** Runs at something that flies, jumps and kicks it. v() is where it is now, or null when it is gone; hit() runs when the foot lands. */
      leap(v, hit) { if (dead || air) return false; standing = null; hero.proud(false); fight.drop(e); air = { v, hit, run: 0 }; return true; }, get busy() { return !!air || greet > 0; },
      /** Stands at v as a wall, looking the way of face(). */ guard(v) { if (dead) return; standing = v.clone(); home.set(v.x, floor, v.z); },
      /** Hit by a shot. */ flinch(side = 0) { if (!dead) { body.jolt(0.45, side); spark(e.at_(), 0.6, 0xffffff, 0.12); } },
      /** Beaten: he falls, and goes out like a light. done() runs when nothing is left. */ fall(done) { if (dead) return; dead = 0.001; ended = done; fight.drop(e); body.act = null; body.speed = 0; e.y = 0; put(); body.fall(); sound.play('dying', e.at_(), { rate: 0.7 }); },
      /** His time is over: he leaves in a flash. */ leave(done) { if (dead) return; dead = 9; fade = 0.001; ended = done; sound.play('gate', e.at_(), { rate: 1.3, volume: 0.6 }); spark(e.at_(), 2.6, d.glow, 0.5); },
      /** How far along the ray he is hit, or null. dir has length 1. */
      ray(o, dir) { if (dead || !me.placed) return null; let best = null; const a = new V3(), b = new V3(), u = new V3(), w = new V3(), p = new V3(); for (const [n, m, r] of BOUNDS) { bonePos(body, n, a); bonePos(body, m, b); if (m === 'head') b.y += 0.13 * d.size; u.subVectors(b, a); w.subVectors(o, a); const uu = u.dot(u), ud = u.dot(dir), wu = w.dot(u), wd = w.dot(dir), k = uu - ud * ud; let s = k > 1e-6 ? clamp((wu - ud * wd) / k, 0, 1) : 0; const t = Math.max(0, s * ud - wd); s = clamp((t * ud + wu) / (uu || 1), 0, 1); p.copy(o).addScaledVector(dir, t).sub(a).addScaledVector(u, -s); if (t > 0.05 && p.length() < r * d.size && (best === null || t < best)) best = t; } return best; },
      update(dt, look = eye()) {
        if (gone) return; dt = Math.min(dt, 0.06); T += dt; const up = g.parent; g.removeFromParent(); g.updateMatrixWorld(true); // worked out at zero, whatever the parent is turned to
        for (const j of [...jobs]) if (j[0] <= T) { jobs.splice(jobs.indexOf(j), 1); j[1](); }
        if (!dead) { aimT -= dt; greet -= dt; const off = Math.hypot(home.x - e.x, home.z - e.z);
          if (air) flight(dt);
          else if (greet > 0) { if (!body.act) hero.proud(true); face(e, dt, 5, Math.atan2(e.x, e.z)); fight.stand(e, 0); if (air) greet = 0; } // arms folded: first he looks at you
          else if (!e.trick && !body.act && off > (standing ? 0.25 : ROAM + 0.4)) { hero.proud(false); go(e, home.x, home.z, off > 2 ? 5.2 : 2.2, dt, { turn: 9 }); }
          else { if (!e.trick && !body.act && !e.combo) { hero.proud(!!standing || aimT < -1.2 && aimT > -2.6); if (!standing && aimT < -2.8) { aimT = 0; hero.proud(false); const a = toGhost(); shade.x = e.x - Math.sin(a) * 0.8; shade.z = e.z - Math.cos(a) * 0.8; shade.pos.set(shade.x, floor + 1.2, shade.z); fight.form(e, shade); } } fight.fight(e, e.combo ? shade : ghost, dt); }
          const L = body.landed; body.landed = null; L?.(); }
        else if (!fade && (dead += dt) > 1.7) fade = 0.001;
        body.step(dt); if (dead < 9 || !fade) { if (dead) { body.o.position.y = floor; body.pose(); body.o.updateMatrixWorld(true); } else put(); } hero.step(dt, look);
        if (fade) { fade = Math.min(1, fade + dt * 1.6); body.u.fade_.value = fade; for (const m of hero.mats) m.uniforms.fade.value = fade; if (fade >= 1) { up?.add(g); const f = ended; me.remove(); f?.(); return; } } else body.u.fade_.value = 0;
        for (let i = shows.length - 1; i >= 0; i--) { const q = shows[i], k = (q.t += dt) / q.life; if (k >= 1) { drop(q); shows.splice(i, 1); } else q.f(q.m, k); }
        if (up) { up.add(g); up.updateMatrixWorld(true); sun.value.copy(LIGHT.from).normalize(); lamp.value.copy(sun.value).transformDirection(up.matrixWorld); if (!dead) shadow?.draw(0, e); else if (shadow) shadow.on = false; } for (const m of hero.mats) m.uniforms.flash.value = body.h.flash;
      },
      remove() { if (gone) return; gone = true; shows.splice(0).forEach(drop); shadow?.free(); hero.free(); body.free(); for (const m of hero.mats) m.dispose?.(); g.removeFromParent(); all.delete(me); },
    }; all.add(me); return me;
  }
  return { load, make, GUARDS, /** How bright the room is, as in the page. */ room(r, gg, b) { tint.setRGB(r, gg, b); }, /** Call now and then until false: draws the growls. */ ready: () => sound?.ready(), get sound() { return sound; }, get all() { return [...all]; }, clear() { for (const q of [...all]) q.remove(); } };
}
