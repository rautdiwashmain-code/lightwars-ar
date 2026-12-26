// Four extras for the game, each with its own switch: floor power-ups (pads), the giant drone (giant), and Defend the temple (temple).
// The fourth, the kill replay, is in clips.js. lw-extras.js calls the hooks returned here; with the switches off none of them does anything.
import { createTemple } from './temple.js?v=47';

const CSS = `
#walk{position:absolute;right:calc(var(--r) + 122px);bottom:calc(var(--b) + 6px);width:66px;height:66px;border-radius:50%;border:2px solid #fff;background:var(--glass,#0b110f80);display:grid;place-items:center;align-content:center;font-size:13px;font-weight:600}
#walk[hidden]{display:none}#walk svg{width:28px;height:28px}#walk.down{background:#0fa65a}
@media(orientation:portrait){#walk{left:50%;right:auto;transform:translateX(-50%);bottom:calc(var(--b) + 150px)}}
#lamps,#core{position:absolute;left:50%;transform:translateX(-50%);top:calc(var(--t) + 62px)}#lamps[hidden],#core[hidden]{display:none}
#lamps{display:flex;gap:7px}#lamps svg{width:24px;height:28px;filter:drop-shadow(0 1px 2px #000a)}#lamps .off path:first-child{opacity:0}
#core{top:calc(var(--t) + 82px);width:min(46vw,380px);height:16px;background:#0b110fb3;border:1px solid #ffd23e;font:600 11px/14px Saira,sans-serif;text-align:center;overflow:hidden}#core i{position:absolute;inset:0;background:#ffb01f;transform-origin:0 50%}#core span{position:relative;text-shadow:0 1px 2px #000}
#glint{position:fixed;inset:0;pointer-events:none;opacity:0;z-index:3}
#temple{background:url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAzMDAgMjQwIiBwcmVzZXJ2ZUFzcGVjdFJhdGlvPSJ4TWlkWU1heCBzbGljZSI+PGRlZnM+PGxpbmVhckdyYWRpZW50IGlkPSJhIiB4Mj0iMCIgeTI9IjEiPjxzdG9wIHN0b3AtY29sb3I9IiMwZjhmOGEiLz48c3RvcCBvZmZzZXQ9IjEiIHN0b3AtY29sb3I9IiNmZmQ1OGEiLz48L2xpbmVhckdyYWRpZW50PjwvZGVmcz48cmVjdCB3aWR0aD0iMzAwIiBoZWlnaHQ9IjI0MCIgZmlsbD0idXJsKCNhKSIvPjxjaXJjbGUgY3g9IjIxNCIgY3k9IjU4IiByPSIyNCIgZmlsbD0iI2ZmZjBjMiIvPjxwYXRoIGZpbGw9IiNlOGYzZjIiIGQ9Ik0tMTAgMTUwTDQwIDkyIDYyIDExMiAxMDQgNjYgMTQyIDEwOCAxNjggODggMjIyIDEyOCAyNTggMTAwIDMxMCAxNDZWMjQwSC0xMHoiLz48cGF0aCBmaWxsPSIjNWY5YzhjIiBkPSJNLTEwIDI0MFYxNTBMNTAgMTMyIDExMCAxNTIgMTcwIDEzNCAyNDAgMTU2IDMxMCAxMzhWMjQweiIvPjxwYXRoIGZpbGw9IiMxZjVmNTUiIGQ9Ik0tMTAgMjQwVjE4Mkw2MCAxNjggMTMwIDE4NCAyMDAgMTcwIDMxMCAxODZWMjQweiIvPjwvc3ZnPg==") center/cover}#pick.four{grid-template-columns:repeat(4,1fr)}#pick.four .mode{padding-left:18px;padding-right:18px}#pick.four .mode b{font-size:19px}@media(orientation:portrait){#pick.four{grid-template-columns:1fr}}`;

/** A step is a jolt followed by quiet. The first jolt waits for a second one in walking rhythm, so a single knock or a flick does not count. */
export const STEP = { peak: 1.8, minGapMs: 300, maxGapMs: 950, maxTurn: 200, metres: 0.65 };
export function stepCounter(conf = STEP) {
  let last = -Infinity, high = false, walking = false;
  /** accel includes gravity, in m/s²; turn is in degrees a second. Answers how many steps to add. */
  return ({ x, y, z }, turn, ms) => {
    const jolt = Math.hypot(x, y, z) - 9.81;
    if (jolt < conf.peak / 2) high = false;
    if (ms - last > conf.maxGapMs) walking = false;
    if (high || jolt < conf.peak || turn > conf.maxTurn || ms - last < conf.minGapMs) return 0;
    high = true; const joins = ms - last <= conf.maxGapMs; last = ms;
    if (!joins) return 0;
    if (walking) return 1;
    walking = true; return 2;
  };
}

const GRAB = 0.8, REST = 14, ROOM = 1.9; // metres to a pad that count as standing on it, seconds until the next one, and how far from the starting spot pads may lie
const GIANT = { name: 'Goliath', scale: 3.3, r: 1.9, hp: 700, core: 80, power: 4.5, far: 12 };
const RAIDS = 6, AT = [5.4, 7]; // Defend the temple: raids to survive, and the temple's distance in metres without and with the camera, which sees less at once

export function createFour(g, { events, ranks }) {
  const { THREE, $, S, CONFIG, scene, camera, snd, say, note, look, ex } = g, V3 = THREE.Vector3, F = CONFIG.floor, RED = CONFIG.colors.foe;
  const rnd = (a, b) => a + Math.random() * (b - a), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const el = (html, to) => { const t = document.createElement('template'); t.innerHTML = html.trim(); const e = t.content.firstChild; to.append(e); return e; };
  document.head.append(Object.assign(document.createElement('style'), { textContent: CSS }));
  const lampEl = el('<div id="lamps" hidden></div>', $('hud')), coreEl = el('<div id="core" hidden><i></i><span></span></div>', $('hud')), glint = el('<div id="glint"></div>', document.body), walkEl = $('walk');
  lampEl.innerHTML = '<svg viewBox="0 0 24 28"><path d="M12 1c3 4 5 6 5 9a5 5 0 0 1-10 0c0-3 2-5 5-9z" fill="#ffb01f"/><path d="M2 16h20c0 6-4 10-10 10S2 22 2 16z" fill="#c4622e" stroke="#fff" stroke-width="1.200"/></svg>'.repeat(5);

  // Things that happen a little later in game time, so a pause holds them too.
  let clock = 0, jobs = [];
  const later = (s, f) => jobs.push([clock + s, f]);

  // ---------- floor power-ups ----------
  // The phone knows its direction but not its place, so steps are counted and taken to go the way the phone faces.
  // Pads stay near the spot where the player started. That way following them never leads far across the room.
  const at = new V3(), to = new V3(), step = new V3(); let pads = [], held = false, shine = 0, counted = false;
  const ahead = (m) => { const h = g.heading(camera.quaternion); return step.set(Math.sin(h) * m, 0, -Math.cos(h) * m); };
  const count = stepCounter();
  addEventListener('devicemotion', (e) => {
    const a = e.accelerationIncludingGravity, w = e.rotationRate; if (!pads.length || !look.motion || S.mode !== 'play' || !a || a.x == null) return;
    const n = count(a, w ? Math.hypot(w.alpha || 0, w.beta || 0, w.gamma || 0) : 0, e.timeStamp); if (n) { counted = true; to.add(ahead(n * STEP.metres)); }
  });
  const hold = (on) => { held = on; walkEl.classList.toggle('down', on); };
  walkEl.addEventListener('pointerdown', (e) => { e.preventDefault(); try { walkEl.setPointerCapture(e.pointerId); } catch {} hold(true); });
  for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) walkEl.addEventListener(k, () => hold(false));

  function buildPad(kind) {
    const green = kind === 'health', color = green ? '#39ff7a' : '#ffc02e', o = new THREE.Group(), c = document.createElement('canvas'); c.width = c.height = 256; const q = c.getContext('2d');
    q.translate(128, 128); q.strokeStyle = q.fillStyle = color; q.globalAlpha = 0.24; q.beginPath(); q.arc(0, 0, 118, 0, 7); q.fill(); q.globalAlpha = 1; q.lineWidth = 9; q.beginPath(); q.arc(0, 0, 116, 0, 7); q.stroke(); q.lineWidth = 3; q.beginPath(); q.arc(0, 0, 98, 0, 7); q.stroke();
    for (let i = 0; i < 12; i++) { q.rotate(Math.PI / 6); q.fillRect(-4, -96, 8, 14); }
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
    const disc = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false })); disc.rotation.x = -Math.PI / 2; disc.position.y = 0.02;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 1.5, 40, 1, true), new THREE.ShaderMaterial({ uniforms: { c: { value: new THREE.Color(color) }, a: { value: 0.5 } }, transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'varying float h; varying float f; void main(){ h = uv.y; vec4 p = modelViewMatrix * vec4(position, 1.); vec3 n = normalize(normalMatrix * normal); f = abs(dot(n, normalize(p.xyz))); gl_Position = projectionMatrix * p; }',
      fragmentShader: 'uniform vec3 c; uniform float a; varying float h; varying float f; void main(){ gl_FragColor = vec4(c, a * pow(1. - h, 1.8) * smoothstep(.0, .75, f)); }' })); beam.position.y = 0.75;
    const icon = new THREE.Group(), body = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.35, roughness: 0.3, metalness: 0.25 });
    if (green) {
      const cross = new THREE.Shape([[-.07, -.2], [.07, -.2], [.07, -.07], [.2, -.07], [.2, .07], [.07, .07], [.07, .2], [-.07, .2], [-.07, .07], [-.2, .07], [-.2, -.07], [-.07, -.07]].map(([x, y]) => new THREE.Vector2(x, y)));
      const m = new THREE.Mesh(new THREE.ExtrudeGeometry(cross, { depth: 0.09, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2 }), body); m.position.z = -0.045; icon.add(m);
    } else {
      const tip = new THREE.MeshStandardMaterial({ color: '#f5f7f2', roughness: 0.4 });
      for (const x of [-0.11, 0.11]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.24, 20), body), n = new THREE.Mesh(new THREE.SphereGeometry(0.062, 20, 12, 0, 7, 0, Math.PI / 2), tip); n.scale.y = 1.9; b.position.set(x, -0.08, 0); n.position.set(x, 0.04, 0); icon.add(b, n); }
      const lc = document.createElement('canvas'); lc.width = 128; lc.height = 64; const l = lc.getContext('2d'); l.font = '800 62px "Saira Extra Condensed",Arial'; l.textAlign = 'center'; l.fillStyle = '#ffe08a'; l.strokeStyle = '#3a2500'; l.lineWidth = 8; l.strokeText('2×', 64, 54); l.fillText('2×', 64, 54);
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(lc), transparent: true })); s.scale.set(0.5, 0.25, 1); s.position.y = 0.36; icon.add(s);
    }
    icon.position.y = 0.8; o.add(disc, beam, icon); scene.add(o);
    const p = { kind, o, disc, beam, icon, x: 0, z: 0, wait: 0, show: 0 }; pads.push(p); return p;
  }
  /** A fresh spot near the start: a few steps from the player, and not on top of the other pad. */
  function lay(p, first) {
    let best = -1;
    for (let i = 0; i < 24; i++) {
      const a = first ? g.heading(camera.quaternion) + rnd(-0.45, 0.45) : rnd(0, 6.283), r = first ? rnd(2.1, 2.5) : ROOM * Math.sqrt(Math.random()), x = Math.sin(a) * r, z = -Math.cos(a) * r;
      const other = pads.filter((q) => q !== p && !q.wait).map((q) => Math.hypot(q.x - x, q.z - z)), score = Math.min(1.6, Math.hypot(x - to.x, z - to.z)) + Math.min(1.4, ...other);
      if (score > best) { best = score; p.x = x; p.z = z; }
    }
  }
  function grab(p) {
    const green = p.kind === 'health', spot = new V3(p.x - at.x, F + 0.5, p.z - at.z).add(ahead(0.8)); p.wait = REST; p.show = 1.25; p.laid = false;
    snd.up(); snd.play('triangle', 420, 1260, 0.45, 0.2); g.buzz(40); g.vis?.fx.impact(spot, { color: green ? 0x39ff7a : 0xffc02e, size: 1.1 }); glint.style.boxShadow = `inset 0 0 110px 40px ${green ? '#39ff7a' : '#ffc02e'}`; shine = 1;
    if (green) { const n = Math.min(50, CONFIG.player.hp - S.hp); S.hp += n; note('Health +' + Math.round(n * 5)); } else { S.dbl = 12; note('Double damage for 12 seconds'); }
  }
  function tickPads(dt) {
    if (!ex('pads') || temple || S.adventure) { if (pads.length) dropPads(); return; }
    if (!pads.length) { for (const k of ['health', 'double']) lay(buildPad(k), true); note(look.motion ? 'Walk onto a floor pad. Look down for it' : 'Hold Walk to step onto a floor pad'); }
    walkEl.hidden = !!look.motion; if (held && !walkEl.hidden) to.add(ahead(1.7 * dt));
    const gap = to.distanceTo(at); if (gap > 0) at.lerp(to, Math.min(1, dt * 2.4 / gap)); // the pads glide by at walking speed
    for (const p of pads) {
      if (p.wait && !(p.wait = Math.max(0, p.wait - dt))) lay(p);
      p.show += ((p.wait ? 0 : 1) - p.show) * Math.min(1, dt * 8); p.o.visible = p.show > 0.02; p.o.scale.setScalar(Math.max(0.01, p.show)); p.o.position.set(p.x - at.x, F, p.z - at.z);
      p.icon.rotation.y = clock * 1.5; p.icon.position.y = 0.8 + Math.sin(clock * 2.2) * 0.05; p.disc.rotation.z = clock * 0.3; p.beam.material.uniforms.a.value = 0.5 + Math.sin(clock * 3) * 0.12;
      const d = Math.hypot(p.o.position.x, p.o.position.z); if (p.wait || d > GRAB) { if (d > GRAB) p.full = false; continue; }
      if (p.kind === 'health' && S.hp >= CONFIG.player.hp) { if (!p.full) { p.full = true; note('Health is full. The pad waits for you'); } } else grab(p);
    }
  }
  function dropPads() { for (const p of pads) { scene.remove(p.o); p.o.traverse((m) => { m.geometry?.dispose(); m.material?.map?.dispose(); m.material?.dispose(); }); } pads = []; walkEl.hidden = true; hold(false); }

  // ---------- drones that follow their own plan (the page calls brain(e, dt) instead of moving them) ----------
  const settle = (e) => { e.pos.copy(e.at); e.az = Math.atan2(e.at.x, -e.at.z); e.r = Math.hypot(e.at.x, e.at.z); };
  const fly = (e, goal, speed, dt) => { const v = goal.clone().sub(e.at), d = v.length(); if (d > 0.01) e.at.addScaledVector(v, Math.min(1, speed * dt / d)); return d; };
  const strong = () => 1 + Math.max(0, S.wave - 1) * 0.05;

  // ---------- the giant drone in Solo ----------
  let boss = null;
  /** Comes instead of the usual boss. Shooting its core while it charges stops the big shot and stuns it. */
  function giant() {
    if (!ex('giant')) return false;
    const h = g.heading(camera.quaternion), e = g.spawn('gunner', h, GIANT.far), turn = (x, y, z) => new V3(x, y, z).applyAxisAngle(camera.up, -h);
    Object.assign(e, { d: { ...e.d, r: GIANT.r, dmg: 8, pts: 2500 }, big: GIANT.scale, nodes: [], hp: GIANT.hp * strong(), max: GIANT.hp * strong(), at: turn(0, 13, -15), turn, power: 0, broke: 0, chargeIn: 6, gunT: 2, brain: titan, take: (n) => { const k = e.stun > 0 ? 2 : 1; if (e.power > 0 && (e.broke += n) >= GIANT.core) crack(e); return n * k; }, onKill: () => { S.shake = 0.6; for (let i = 0; i < 7; i++) later(0.12 + i * 0.16, () => { const p = e.pos.clone().add(new V3(rnd(-2, 2), rnd(-1.4, 1.2), rnd(-1, 1))); g.vis?.fx.explosion(p, { size: rnd(1.4, 2.6), color: RED, kind: 'drone' }); if (i % 2) snd.boom(p, true); }); } });
    e.pos.copy(e.at); S.bossE = boss = e; snd.fx('boss_spawn'); return true;
  }
  /** Checked on every hit, so it also counts while a flash bang has it stunned. */
  function crack(e) { e.power = e.charge = 0; e.stun = 3.6; e.chargeIn = 7; say('Core broken', 'Double damage. Fire now'); snd.fx('shield_break'); g.vis?.fx.explosion(e.pos, { size: 1.6, color: 0xffb01f, kind: 'drone' }); }
  function titan(e, dt) {
    const home = e.turn(0, 2.05, -GIANT.far);
    if (!e.landed) { e.at.lerp(home, Math.min(1, dt * 2.2)); if (e.at.y < 2.35) { e.landed = true; S.shake = 0.35; snd.boom(e.at, true); } return settle(e); }
    const w = S.t * 0.42; fly(e, e.turn(Math.sin(w) * 2.5, 1.95 + Math.sin(w * 2.3) * 0.35, -GIANT.far + Math.cos(w * 0.8) * 0.9), 1.6, dt); settle(e);
    if (e.power > 0) {
      e.power -= dt; e.charge = 0.65 * clamp(e.power / GIANT.power, 0.02, 1);
      if (e.power <= 0) { e.charge = 0; e.chargeIn = 6; g.beam(e.pos, g.eye().add(new V3(0.2, -0.3, 0)), RED, 0.16, 0.5); snd.fx('rail_shot'); if (!g.shield?.block(e.pos, 20)) g.hurt(20, e.pos); }
    } else if ((e.chargeIn -= dt) <= 0) { e.power = GIANT.power; e.broke = 0; note('It is charging. Hit it to break the core'); snd.fx('boss_charge'); }
    else if ((e.gunT -= dt) <= 0) { e.gunT = rnd(1.2, 2.1); for (let i = 0; i < 3; i++) later(i * 0.16, () => { if (S.foes.includes(e) && !e.stun) g.shootAt(e, rnd(-0.7, 0.7), rnd(-0.4, 0.4)); }); }
    if (!e.called && e.hp < e.max * 0.55) { e.called = true; note(GIANT.name + ' called for help'); g.spawn('scout'); g.spawn('scout'); }
  }

  // ---------- Defend the temple ----------
  let temple = null, lampHp = 100, raid = 0, coming = 0, won = false, ended = false, kills = 0;
  const lit = () => Math.ceil(lampHp / 20), goalAt = (y) => new V3(temple.o.position.x, F + y, temple.o.position.z);
  const lights = () => { temple.light(lit()); [...lampEl.children].forEach((s, i) => s.classList.toggle('off', i >= lit())); };
  const bell = () => { for (const [f, v, d] of [[523, 0.2, 2.4], [1046, 0.1, 1.6], [1412, 0.07, 1.1], [2093, 0.03, 0.7]]) snd.play('sine', f, f * 0.998, d, v); };
  function startTemple() {
    temple = createTemple(THREE, events.diyo); temple.o.position.set(-0.4, F, -AT[look.motion ? 1 : 0]); temple.o.rotation.y = 0.2; scene.add(temple.o);
    lampHp = 100; raid = coming = kills = 0; won = ended = false; lights(); lampEl.hidden = false;
    say('Defend the temple', ex('khukuri') ? 'Keep the lamps burning. A khukuri kill lights one again' : 'Keep the lamps burning. Six kills light one again'); later(2.6, nextRaid);
  }
  function dropTemple() { if (!temple) return; scene.remove(temple.o); temple.free(); temple = null; lampEl.hidden = true; }
  function raider(type, side, you) {
    const az = rnd(0.25, 0.75) * (side || (Math.random() < 0.5 ? -1 : 1)), e = g.spawn(type, az, 16), hp = { gunner: 40, sniper: 30 }[type] || 20;
    Object.assign(e, { d: { ...e.d, dmg: type === 'bomber' ? 16 : you ? 7 : 5 }, hp: hp * strong(), max: hp * strong(), at: g.polar(az, 16, rnd(1.4, 2.8)), side, you, slot: rnd(0, 6), fire: rnd(1.6, 3.4), brain: type === 'bomber' ? diver : circler });
    e.goal = you ? null : goalAt(0.9); settle(e);
    e.onKill = () => { if (ended) return; const blade = S.gun === 'khukuri'; if (!blade && (ex('khukuri') || ++kills % 6)) return; const out = lit() < 5; lampHp = Math.min(100, lampHp + 20); lights(); if (out) { snd.play('triangle', 620, 1240, 0.4, 0.16); note(blade ? 'Khukuri kill. A lamp is lit again' : 'Six down. A lamp is lit again'); } };
  }
  function circler(e, dt) {
    e.slot += dt * 0.5; const goal = goalAt(1.75).add(new V3(Math.sin(e.slot * 0.7 + e.side * 1.5) + e.side * 2.4, Math.sin(e.slot * 1.7) * 0.3, -0.6 + Math.cos(e.slot) * 0.7)), d = fly(e, goal, 4.2, dt); settle(e);
    if (d < 2.5 && (e.fire -= dt) <= 0) { e.fire = rnd(2.6, 4); e.charge = 0; g.shootAt(e); } else e.charge = e.fire < 0.6 ? Math.max(0.02, e.fire) : 0;
  }
  function diver(e, dt) {
    const d = fly(e, e.you ? g.eye().setY(-0.15) : goalAt(0.75), e.r < 7 ? 3 : 4.4, dt); settle(e); if (d > (e.you ? 0.95 : 0.8)) return;
    S.foes.splice(S.foes.indexOf(e), 1); g.gone(e); snd.boom(e.pos, true); g.vis?.fx.explosion(e.pos, { size: 1.1, color: RED, kind: 'bomber' });
    if (!e.you) strike(12); else if (!g.shield?.block(e.pos, 16)) g.hurt(16, e.pos);
  }
  function strike(n) {
    const was = lit(); lampHp = Math.max(0, lampHp - n); const now = lit(); if (now === was || ended) return; lights(); snd.play('noise', 900, 120, 0.5, 0.25);
    if (!now) return finish(false); note(now > 1 ? 'A lamp went out' : 'One lamp left. ' + (ex('khukuri') ? 'Use the khukuri to light more' : 'Hold on'));
  }
  function nextRaid() {
    raid++; S.wave = raid; const divers = raid > 1 ? Math.min(raid, 5) + 1 : 0, last = raid === RAIDS; say('Wave ' + raid, raid === 2 ? 'Divers come close. Slash them' : last ? 'The last one' : ''); if (raid === 2 && ex('khukuri')) note('Divers come close. Slash them with the khukuri'); snd.wave(last);
    S.kit.grenade = Math.min(5, S.kit.grenade + (raid > 1 ? 1 : 0));
    for (const s of raid === 1 ? [-1, 1, 0] : raid % 2 ? [-1, 1] : [raid % 4 ? 1 : -1]) raider(raid > 2 ? 'gunner' : 'scout', s); if (raid > 3) raider('scout', 0);
    for (let i = 0; i < divers; i++) { coming++; later(0.8 + i * Math.max(1.6, 2.7 - raid * 0.18), () => { coming--; raider('bomber', 0, i % 2 === 0); }); }
  }
  function finish(saved) {
    if (ended) return; ended = true; won = saved; jobs = [];
    if (saved) { S.score += lit() * 500; say('The lamps still burn', lit() + ' of 5 lamps'); for (let i = 0; i < 3; i++) later(i * 0.75, bell); later(2.8, g.end); } else { say('The last lamp went out'); later(1.4, g.end); }
  }
  function tickTemple(dt) {
    temple.tick(dt); if (ended || S.foes.length || coming || !raid || nextAt) return;
    if (raid === RAIDS) finish(true); else { snd.fx('wave_clear'); ranks.did('wave'); nextAt = true; later(1.8, () => { nextAt = false; nextRaid(); }); }
  }
  let nextAt = false;

  // ---------- hooks ----------
  function clean() { jobs = []; nextAt = false; boss = null; dropPads(); dropTemple(); coreEl.hidden = true; shine = 0; glint.style.opacity = 0; }
  return {
    GIANT, giant,
    newGame() { clean(); at.set(0, 0, 0); to.set(0, 0, 0); if (S.temple && ex('temple')) startTemple(); else S.temple = false; },
    /** Every step of a Solo game. */
    solo(dt) {
      clock += dt; for (const j of [...jobs]) if (j[0] <= clock && jobs.includes(j)) { jobs.splice(jobs.indexOf(j), 1); j[1](); if (S.mode !== 'play') return; }
      tickPads(dt); if (temple) tickTemple(dt);
      if (shine > 0) glint.style.opacity = (shine = Math.max(0, shine - dt * 1.6)) * 0.8;
      const on = !!(boss && S.foes.includes(boss) && boss.power > 0); g.set('core', on, (v) => coreEl.hidden = !v);
      if (on) { coreEl.firstChild.style.transform = `scaleX(${clamp(1 - boss.broke / GIANT.core, 0, 1)})`; g.set('coret', Math.ceil(boss.power), (v) => coreEl.lastChild.textContent = 'BREAK THE CORE ' + v); }
    },
    /** A drone's shot that was aimed at the temple. The page moves it; this says whether it arrived. */
    boltHit(b) { if (b.o.position.distanceTo(b.goal) > 0.55) return; b.life = 0; g.vis?.fx.impact(b.o.position, { color: RED, size: 0.8 }); if (temple) strike(b.dmg); },
    clean, safe: () => !!temple && ended, giantHere: () => !!boss && S.foes.includes(boss),
    get ownWaves() { return !!temple; }, get temple() { return temple && { lampHp, raid, won, ended }; }, get pads() { return pads; }, get walked() { return { at, counted }; }, move: (m) => to.add(ahead(m)),
    title: () => (S.temple ? (won ? 'The lamps still burn' : lampHp > 0 ? 'Lights out' : 'The temple went dark') : 'Lights out'),
  };
}
