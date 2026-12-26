// The two guards on their own, without waves or enemies: for friend matches, where the people they fight are real and only seen through the camera.
// createPair() is cheap. load() fetches the body once; make('pride' | 'silence') then gives one guard to place, move and time blows with.
// Everything is in room coordinates: y up, the floor at `floor`. A guard walks inside its group g, which itself stays at zero, because cape and scarf
// are moving cloth. To turn the whole picture with the phone, put g in a parent and turn the parent.
import { createPeople } from './people.js?v=47';
import { createGear } from './gear.js?v=47';
import { createGrowls } from './growls.js?v=47';
import { createWorkshop } from './workshop.js?v=47';
import { createGuards, createGuardFight, GUARDS } from './guards.js?v=47';
import { strike } from './moves.js?v=47';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ROAM = 1.3;

/** vis: visuals module, snd: the page's sound object, floor: height of the floor under the eyes (negative), eye(): where the player looks from. */
export function createPair(THREE, { vis, snd, floor = -1.45, eye = () => new THREE.Vector3(), buzz = () => {} }) {
  const V3 = THREE.Vector3, LIGHT = new V3(-0.42, 0.8, 0.43).normalize(), lamp = { value: LIGHT.clone() }, tint = new THREE.Color(1, 1, 1), all = new Set();
  let gear = null, sound = null, busy = null;
  const BOUNDS = [['hips', 'neck', 0.2], ['neck', 'head', 0.14], ['armL', 'foreL', 0.09], ['foreL', 'handL', 0.08], ['armR', 'foreR', 0.09], ['foreR', 'handR', 0.08], ['thighL', 'shinL', 0.11], ['shinL', 'footL', 0.09], ['thighR', 'shinR', 0.11], ['shinR', 'footR', 0.09]];
  const load = () => (busy ||= (async () => { if (!vis || !(await vis.loadHuman())) throw new Error('No body'); gear = createGear(THREE, { lamp, room: () => tint }); sound = createGrowls({ snd, eye }); })().catch((e) => { busy = null; throw e; }));

  function make(kind) {
    if (!gear) throw new Error('Call load() first'); const d = GUARDS.find((q) => q.way === kind), g = new THREE.Group(), people = createPeople(THREE, { vis, scene: g, floor }), craft = createWorkshop(THREE, { gear, scene: g, floor }), hero = createGuards(THREE, { people, gear, craft }).make(d), body = hero.body, pride = kind === 'pride';
    const bonePos = (b, n, out) => out.setFromMatrixPosition(b.bone[n].matrixWorld), S = { shake: 0 }, jobs = []; let T = 0, gone = false, dead = 0, ended = null, home = new V3(0, floor, -3), aimT = 0, standing = null, fade = 0;
    const e = { hero, body, name: d.name, size: d.size, x: 0, z: -3, y: 0, yaw: Math.PI, rest: 1, foe: null, pos: new V3(), at_: () => bonePos(body, 'spine1', new V3()) };
    /** Whoever is being fought. There is no body of ours there, only a place. */
    const ghost = { ghost: true, size: 1, hp: 1e9, x: 0, z: 0, y: 0, pos: new V3(), body: { jolt() {}, act: null, flip: 0 }, at_: () => ghost.pos.clone() };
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

    const me = {
      kind, name: d.name, title: d.title, colour: d.glow, g, height: 1.8 * d.size, /** The middle of the body now, a new vector. */ get at() { return e.at_(); }, get state() { return dead ? 'down' : e.trick?.name || (body.act ? 'act' : 'stand'); },
      /** Where he belongs. He walks or runs there; the first call puts him there at once, in a flash of light. */
      moveTo(v) { home.set(v.x, floor, v.z); if (!me.placed) { me.placed = true; e.x = v.x; e.z = v.z; e.yaw = Math.atan2(e.x, e.z); e.y = pride ? 2.2 : 0; put(); ringOf(e.x, e.z, 2.2, d.glow, 0.9); spark(e.at_(), 3, d.glow, 0.5); sound.play('gate', e.at_(), { volume: 0.8, rate: pride ? 0.6 : 1.3 }); if (!pride) { fight.flip(e); e.y = 0; } } },
      /** Whom or what he looks at. */ face(v) { at(v); },
      /** A blow that lands on v after ms. Silence fires then, Pride strikes the air so hard that it arrives. big: the heavy one. */
      attack(v, ms = 900, big = false) {
        if (dead) return; at(v); standing = null; hero.proud(false); aimT = 0.6; const s = Math.max(0.15, ms / 1000);
        if (pride) { body.act = null; const m = big ? 'slam' : Math.random() < 0.5 ? 'swat' : 'punch', M = { slam: [1.6, 0.6], swat: [0.85, 0.48], punch: null }[m] || [0.7, 0.5], go_ = () => { if (dead || gone) return; strike(body, m, { pace: clamp(M[0] * M[1] / Math.min(s, 1.4), 0.4, 3) }); }, wait = Math.max(0, s - 1.4); wait ? later(wait, go_) : go_();
          if (big) spark(e.at_(), 2.4, d.glow, s); later(s, () => { if (dead || gone) return; const a = bonePos(body, 'handR', new V3()), dir = ghost.pos.clone().sub(a), l = dir.length(); ringOf(e.x, e.z, big ? 3 : 1.5, d.glow, 0.6); sound.play('thud', a, { rate: big ? 0.45 : 0.7, volume: 1.3 }); dir.normalize(); const w = show(new THREE.Mesh(new THREE.RingGeometry(0.72, 1, 40), glow(d.glow)), 0.3, (q, k) => { q.position.copy(a).addScaledVector(dir, l * k); q.scale.setScalar((big ? 0.8 : 0.4) * (0.5 + k)); q.material.opacity = 1 - k * 0.7; }); w.lookAt(ghost.pos); w.position.copy(a); }); }
        else { e.rounds = 12; for (const t of big ? [-0.24, -0.12, 0] : [0]) later(Math.max(0, s + t), () => { if (!dead && !gone) { e.rounds = Math.max(e.rounds, 3); fight.shoot(e, 0, ghost); } }); }
      },
      /** Stands at v as a wall, looking the way of face(). */ guard(v) { if (dead) return; standing = v.clone(); home.set(v.x, floor, v.z); },
      /** Hit by a shot. Pride hardly notices. */ flinch(side = 0) { if (!dead) { body.jolt(pride ? 0.18 : 0.8, side); spark(e.at_(), 0.6, 0xffffff, 0.12); } },
      /** Beaten: he falls, and goes out like a light. done() runs when nothing is left. */ fall(done) { if (dead) return; dead = 0.001; ended = done; fight.drop(e); body.act = null; body.speed = 0; e.y = 0; put(); body.fall(); sound.play('dying', e.at_(), { rate: pride ? 0.55 : 0.8 }); },
      /** His time is over: he leaves in a flash. */ leave(done) { if (dead) return; dead = 9; fade = 0.001; ended = done; sound.play('gate', e.at_(), { rate: 1.3, volume: 0.6 }); spark(e.at_(), 2.6, d.glow, 0.5); },
      /** How far along the ray he is hit, or null. dir has length 1. */
      ray(o, dir) { if (dead || !me.placed) return null; let best = null; const a = new V3(), b = new V3(), u = new V3(), w = new V3(), p = new V3(); for (const [n, m, r] of BOUNDS) { bonePos(body, n, a); bonePos(body, m, b); if (m === 'head') b.y += 0.13 * d.size; u.subVectors(b, a); w.subVectors(o, a); const uu = u.dot(u), ud = u.dot(dir), wu = w.dot(u), wd = w.dot(dir), k = uu - ud * ud; let s = k > 1e-6 ? clamp((wu - ud * wd) / k, 0, 1) : 0; const t = Math.max(0, s * ud - wd); s = clamp((t * ud + wu) / (uu || 1), 0, 1); p.copy(o).addScaledVector(dir, t).sub(a).addScaledVector(u, -s); if (t > 0.05 && p.length() < r * d.size && (best === null || t < best)) best = t; } return best; },
      update(dt, look = eye()) {
        if (gone) return; dt = Math.min(dt, 0.06); T += dt; const up = g.parent; g.removeFromParent(); g.updateMatrixWorld(true); // worked out at zero, whatever the parent is turned to
        for (const j of [...jobs]) if (j[0] <= T) { jobs.splice(jobs.indexOf(j), 1); j[1](); }
        if (!dead) { aimT -= dt; if (pride) { if (e.y > 0) { e.y = Math.max(0, e.y - dt * (0.5 + e.y * 1.5)); if (!e.y) { hero.proud(!!standing); ringOf(e.x, e.z, 2.4, d.glow, 0.8); sound.play('thud', e.pos, { rate: 0.5, volume: 1.4 }); } } else if (!body.act && Math.hypot(home.x - e.x, home.z - e.z) > 0.25) { hero.proud(false); go(e, home.x, home.z, 1.6, dt, { turn: 3 }); } else { body.speed *= Math.exp(-6 * dt); if (!body.act) hero.proud(aimT < -1.2); face(e, dt, 4, toGhost()); } }
          else if (!e.trick && Math.hypot(home.x - e.x, home.z - e.z) > ROAM + 0.4) { body.act = null; go(e, home.x, home.z, 5.2, dt, { turn: 9 }); } else fight.fight(e, ghost, dt); body.landed = null; }
        else if (!fade && (dead += dt) > 1.7) fade = 0.001;
        body.step(dt); if (dead < 9 || !fade) { if (dead) { body.o.position.y = floor; body.pose(); body.o.updateMatrixWorld(true); } else put(); } hero.step(dt, look);
        if (fade) { fade = Math.min(1, fade + dt * 1.6); body.u.fade_.value = fade; for (const m of hero.mats) m.uniforms.fade.value = fade; if (fade >= 1) { up?.add(g); const f = ended; me.remove(); f?.(); return; } } else body.u.fade_.value = 0;
        for (let i = shows.length - 1; i >= 0; i--) { const q = shows[i], k = (q.t += dt) / q.life; if (k >= 1) { drop(q); shows.splice(i, 1); } else q.f(q.m, k); }
        if (up) { up.add(g); up.updateMatrixWorld(true); lamp.value.copy(LIGHT).transformDirection(up.matrixWorld); } for (const m of hero.mats) m.uniforms.flash.value = body.h.flash;
      },
      remove() { if (gone) return; gone = true; shows.splice(0).forEach(drop); hero.free(); body.free(); for (const m of hero.mats) m.dispose?.(); g.removeFromParent(); all.delete(me); },
    }; all.add(me); return me;
  }
  return { load, make, GUARDS, /** How bright the room is, as in the page. */ room(r, gg, b) { tint.setRGB(r, gg, b); }, /** Call now and then until false: draws the growls. */ ready: () => sound?.ready(), get all() { return [...all]; }, clear() { for (const q of [...all]) q.remove(); } };
}
