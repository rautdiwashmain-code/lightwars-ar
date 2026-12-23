/*
 * Lightwars cover: deployable walls and landmines. Original design, built in code. Plain <script>, needs three.js (passed in).
 *
 *   const cv = LWCover.create(THREE, { scene, camera, floor: -1.45, on, vis })
 *       on(name, data)   'wall' 'down' 'hit' 'mine' 'armed' 'left' : for sounds and hints
 *       vis              optional, the visuals module: walls and mines take its worn-metal finish
 *   cv.reset()                      new game: 4 walls, 2 mines, nothing standing
 *   cv.update(dt)                   every frame, before render
 *   cv.wallsLeft, cv.minesLeft
 *
 * Solo (this file keeps the rules):
 *   cv.wall(yaw, away)              put a wall up in that direction, `away` metres off (1.2 if left out). Returns 'up' or null
 *   cv.lean(q)                      each frame, both modes: phone tilted left or right leans the player out past the wall they face.
 *                                   Returns {id, v} with v from -1 (left) to 1 (right), or null when no wall is there
 *   cv.drop(yaw)                    take down your wall there
 *   cv.mine(origin, dir)            throw a mine where the player points. Returns its position or null
 *   cv.stops(from, to, dmg)         true if a wall stood in the way of that line, and took the damage
 *   cv.reach(origin, dir)           distance to the first wall along a ray, or Infinity
 *   cv.tripped(points)              mines that have something over them: array of positions. Those mines are gone
 *
 * Aiming, both modes:
 *   cv.aim(q, ok)                   each frame while aiming: outline where the crosshair meets the floor. q = phone turn. Returns {yaw, away}. cv.aim(null) hides it
 *
 * Friend matches (the host keeps the rules, see pvp/cover.js; this only draws):
 *   cv.show(me, toPhone, bias)      each frame. me = this player's entry in pvp.state. toPhone = inverse phone turn
 *   cv.rival({box, hp, off, away, age, lean}, video, fov)   a wall in front of a person in the picture. Fades 0.4 s after the last call
 *   cv.rivalBroke()                 that wall shatters
 *   cv.broken(n)                    this player's wall n is about to go because it broke, so shatter it
 *
 * Direction and walking:
 *   LWCover.heading(q)              {yaw, north}: which way the phone points. north is true once the compass has answered
 *   LWCover.onWalk(fn)              fn() once the player has walked about 7 metres without a stop. LWCover.stay() starts counting again
 */
(function (root) {
  'use strict';
  const RULES = { walls: 0, mines: 2, hp: 200, life: 30, melt: 4, width: 1.3, height: 1.95, away: 1.2, nearest: 1, farthest: 4, rise: .8, standing: 3, leanFrom: 8, leanFull: 20, leanOut: .8, mineArm: 1.5, mineNear: 1.1, stepsAway: 10 };
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), half = away => Math.atan(RULES.width / 2 / away);

  /* ---------- Compass and steps ---------- */
  const sense = { n: 0, x: 0, y: 0, north: false, alpha: null, steps: 0, run: 0, last: 0, high: false, base: 9.8, fn: null };
  // A running average: a compass wobbles by many degrees, and following it would swing everything that stands in the room.
  function learn(bias) { const k = Math.max(1 / ++sense.n, .0004); sense.x += (Math.cos(bias) - sense.x) * k; sense.y += (Math.sin(bias) - sense.y) * k; sense.north = true; }
  const R = Math.PI / 180;
  addEventListener('deviceorientation', e => {
    if (e.alpha == null) return; sense.alpha = e.alpha;
    // iOS: compass degrees clockwise from north; alpha counts the other way from an arbitrary start.
    if (e.webkitCompassHeading >= 0 && !(e.webkitCompassAccuracy < 0)) learn((e.webkitCompassHeading + e.alpha) * R);
    else if (e.absolute) learn(0);
  });
  addEventListener('deviceorientationabsolute', e => { if (e.alpha != null && sense.alpha != null) learn((sense.alpha - e.alpha) * R); });
  addEventListener('devicemotion', e => {
    const a = e.accelerationIncludingGravity, w = e.rotationRate; if (!a || a.x == null) return; const now = e.timeStamp || performance.now();
    const m = Math.hypot(a.x, a.y, a.z), turn = w ? Math.hypot(w.alpha || 0, w.beta || 0, w.gamma || 0) : 0; sense.base += (m - sense.base) * .04; const d = m - sense.base;
    if (!sense.high && d > 1.4) {
      sense.high = true; const gap = now - sense.last; if (gap < 260) return; if (gap > 5000) sense.steps = 0; // small shuffles do not add up to a walk
      sense.last = now;
      // Steps come in a steady rhythm. A knock, a turn or the kick of a button press does not.
      sense.run = gap < 950 && turn < 140 ? sense.run + 1 : 0;
      if (sense.run >= 3) { sense.steps += sense.run === 3 ? 3 : 1; if (sense.steps >= RULES.stepsAway) { sense.steps = sense.run = 0; sense.fn && sense.fn(); } }
    } else if (d < .4) sense.high = false;
  });
  const biasNow = () => sense.north ? Math.atan2(sense.y, sense.x) : 0;
  function heading(q) { const x = -2 * (q.x * q.z + q.w * q.y), z = -(1 - 2 * (q.x * q.x + q.y * q.y)); return { yaw: wrap(Math.atan2(x, -z) + biasNow()), north: sense.north }; }

  /* ---------- Models ---------- */
  function kit(THREE, colors, vis) {
    const V = THREE.Vector3, W = RULES.width, H = RULES.height;
    const std = (color, o) => new THREE.MeshStandardMaterial({ color, roughness: .55, metalness: .25, ...o });
    const box = new THREE.BoxGeometry(1, 1, 1);
    // Four crack pictures, each with everything the one before had and more
    const crackTex = [2, 4, 7, 11].map(count => {
      const c = document.createElement('canvas'); c.width = 512; c.height = 768; const g = c.getContext('2d'); let s = 11; const r = () => (s = s * 16807 % 2147483647) / 2147483647; g.strokeStyle = '#fff'; g.lineCap = 'round';
      const run = (x, y, a, n, w) => { g.lineWidth = w; g.beginPath(); g.moveTo(x, y); for (let i = 0; i < n; i++) { a += (r() - .5) * .9; const L = 14 + r() * 26; x += Math.cos(a) * L; y += Math.sin(a) * L; g.lineTo(x, y); if (w > 1.6 && r() < .3) { g.stroke(); run(x, y, a + (r() < .5 ? .9 : -.9), 3, w * .5); g.lineWidth = w; g.beginPath(); g.moveTo(x, y); } } g.stroke(); };
      for (let i = 0; i < count; i++) { const x = 40 + r() * 432, y = 60 + r() * 640, k = 5 + (r() * 4 | 0); for (let j = 0; j < k; j++) run(x, y, j * 6.283 / k + r() * .6, 4 + r() * 4, 4); g.lineWidth = 2; for (const q of [10, 22]) { g.beginPath(); for (let j = 0; j <= 8; j++) g.lineTo(x + Math.cos(j * .785) * q * (.8 + r() * .4), y + Math.sin(j * .785) * q * (.8 + r() * .4)); g.stroke(); } }
      return new THREE.CanvasTexture(c);
    });
    // Scuffed, poured surface, so the slabs do not look like flat plastic
    const skin = (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#dcdcdc'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 2600; i++) { const v = 170 + Math.random() * 85 | 0; g.fillStyle = `rgba(${v},${v},${v},.35)`; const q = Math.random() * 5 + 1; g.fillRect(Math.random() * 256, Math.random() * 256, q, q); } g.strokeStyle = '#8885'; for (let i = 0; i < 26; i++) { g.lineWidth = Math.random() * 1.5; g.beginPath(); const x = Math.random() * 256, y = Math.random() * 256; g.moveTo(x, y); g.lineTo(x + Math.random() * 60 - 30, y + Math.random() * 40 - 20); g.stroke(); } const f = g.createLinearGradient(0, 0, 0, 256); f.addColorStop(0, '#fff0'); f.addColorStop(1, '#4b453b55'); g.fillStyle = f; g.fillRect(0, 0, 256, 256); const t = new THREE.CanvasTexture(c); return t; })();

    // Box with cut edges, for the worn-metal finish of the visuals module
    const plate = (w, h, d, b = Math.min(w, h, d) * .16) => { const s = new THREE.Shape(), x = w / 2 - b, y = h / 2 - b; s.moveTo(-x, -y); s.lineTo(x, -y); s.lineTo(x, y); s.lineTo(-x, y); const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * b, bevelEnabled: true, bevelSegments: 1, bevelSize: b, bevelThickness: b, steps: 1 }); g.translate(0, 0, b - d / 2); const N = g.attributes.normal, e = new Float32Array(N.count); for (let i = 0; i < e.length; i++) e[i] = Math.max(Math.abs(N.getX(i)), Math.abs(N.getY(i)), Math.abs(N.getZ(i))) < .95 ? 1 : 0; g.setAttribute('edge', new THREE.BufferAttribute(e, 1)); return g; }; // edge: where the paint chips
    const spare = []; // own walls with that finish take a moment to build, so they are used again

    // Soft dark patch where something touches the floor. It ties the object to its spot.
    const shade = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 4, 32, 32, 32); r.addColorStop(0, '#000c'); r.addColorStop(.6, '#0006'); r.addColorStop(1, '#0000'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }); })();
    const shadow = (g, w, d) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, d), shade); o.rotation.x = -Math.PI / 2; o.position.y = .004; o.renderOrder = -1; g.add(o); };

    // Where a wall would stand while the player is still aiming it
    function ghost() {
      const g = new THREE.Group(), line = new THREE.LineBasicMaterial({ transparent: true }), fill = new THREE.MeshBasicMaterial({ transparent: true, opacity: .16, side: THREE.DoubleSide, depthWrite: false });
      const b = new THREE.BoxGeometry(W, H, .1), m = new THREE.Mesh(b, fill), l = new THREE.LineSegments(new THREE.EdgesGeometry(b), line), foot = new THREE.Mesh(new THREE.PlaneGeometry(W + .1, .34), fill); foot.rotation.x = -Math.PI / 2; foot.position.y = .01; m.position.y = l.position.y = H / 2; g.add(m, l, foot); g.visible = false;
      return { g, ok(yes) { line.color.setHex(yes ? colors.you : colors.foe); fill.color.copy(line.color); } };
    }

    // Thick armoured glass: smears and a pale reflection
    const smear = (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'), l = g.createLinearGradient(0, 0, 256, 200); l.addColorStop(0, '#fff6'); l.addColorStop(.3, '#fff1'); l.addColorStop(.45, '#fff5'); l.addColorStop(.52, '#fff1'); l.addColorStop(1, '#fff3'); g.fillStyle = l; g.fillRect(0, 0, 256, 256); g.strokeStyle = '#fff4'; for (let i = 0; i < 40; i++) { g.lineWidth = Math.random() * 1.6; g.beginPath(); const x = Math.random() * 256, y = Math.random() * 256; g.moveTo(x, y); g.lineTo(x + Math.random() * 80 - 40, y + Math.random() * 24 - 12); g.stroke(); } return new THREE.CanvasTexture(c); })();
    // Painted on the hiding side, so the wall itself says how to use it
    const stencil = (() => { const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#23282a'; g.textAlign = 'center'; g.font = '700 66px "Arial Narrow", Arial, sans-serif'; g.fillText('TILT TO LEAN', 256, 96); g.fillText('OUT AND FIRE', 256, 170); for (const k of [-1, 1]) { g.beginPath(); g.moveTo(256 + k * 120, 200); g.lineTo(256 + k * 170, 222); g.lineTo(256 + k * 120, 244); g.fill(); } g.fillRect(150, 217, 212, 10); g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 260; i++) { g.globalAlpha = Math.random() * .7; g.fillRect(Math.random() * 512, Math.random() * 256, Math.random() * 7, Math.random() * 4); } return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, opacity: .85, depthWrite: false }); })();

    // A folding barricade: dark frame, three armour leaves, light in the seams, a glass window at eye height.
    // `solid` is a wall seen from outside, with dark glass. Otherwise it is the player's own, seen from the hiding side.
    function wall(solid) {
      if (!solid && spare.length) return spare.pop();
      const g = new THREE.Group(), body = new THREE.Group(); g.add(body); shadow(g, W + .5, .9);
      const dark = std(colors.dark, { metalness: .5 }), hull = std(colors.hull, { map: skin, bumpMap: skin, bumpScale: 1.5, roughness: .8 }), light = new THREE.MeshBasicMaterial({ color: colors.you }), seam = vis ? .014 : .025, glass = new THREE.MeshBasicMaterial({ map: solid ? null : smear, color: solid ? 0x10191b : 0xa9cdbf, transparent: true, side: THREE.DoubleSide, depthWrite: false });
      const cracks = new THREE.MeshBasicMaterial({ map: crackTex[0], color: colors.dark, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }), chips = cracks.clone(); chips.color.setHex(0xffffff);
      const built = [], still = [], real = m => vis && (m === dark || m === hull);
      const finish = (m, w, h, d) => ({ geometry: plate(w, h, d), color: m === dark ? 0x4d5255 : 0xb4b5ab, kind: m === dark ? 'metal' : 'paint' });
      const model = (list, parent) => { const b = vis.build(list, { tile: 1.6, wear: .8 }); for (const x of list) x.geometry.dispose(); built.push(b); parent.add(b.object3d); return b.object3d; };
      const add = (m, w, h, d, x, y, z, ry = 0, parent = body, moves = false) => {
        if (real(m) && moves) { const o = model([finish(m, w, h, d)], parent); o.position.set(x, y, z); return o; }
        if (real(m)) { const a = parent.rotation.y, q = parent.position; still.push({ ...finish(m, w, h, d), position: [q.x + x * Math.cos(a) + z * Math.sin(a), y, q.z - x * Math.sin(a) + z * Math.cos(a)], rotation: [0, a + ry, 0] }); return null; }
        const o = new THREE.Mesh(box, m); o.scale.set(w, h, d); o.position.set(x, y, z); o.rotation.y = ry; parent.add(o); return o; };
      const leaf = W / 3, fold = .32, wing = leaf * Math.cos(fold), back = leaf * Math.sin(fold);
      const slabs = [];
      for (const k of [-1, 0, 1]) {
        const p = new THREE.Group(); p.position.set(k * (leaf / 2 + wing / 2), 0, Math.abs(k) * back / 2); p.rotation.y = -k * fold; body.add(p);
        const w = leaf - .035;
        if (k) {
          slabs.push(add(hull, w, .74, .05, 0, .5, 0, 0, p, k < 0), add(hull, w, .44, .05, 0, 1.13, 0, 0, p), add(hull, w, .42, .05, 0, 1.64, 0, 0, p, true));
          for (const y of [.89, 1.39]) add(light, w * .82, seam, .062, 0, y, 0, 0, p);
          add(dark, w, H - .1, .02, 0, H / 2, 0, 0, p); // nothing shows through the gaps
        } else {
          slabs.push(add(hull, w, .74, .05, 0, .5, 0, 0, p), add(hull, w, .28, .05, 0, 1.05, 0, 0, p), add(hull, w, .11, .05, 0, 1.8, 0, 0, p));
          add(light, w * .82, seam, .062, 0, .89, 0, 0, p); add(dark, w, 1.18, .02, 0, .61, 0, 0, p);
          for (const y of [1.215, 1.725]) add(dark, w, .045, .085, 0, y, 0, 0, p);
          for (const x of [-1, 1]) add(dark, .035, .5, .08, x * (w / 2 - .012), 1.47, 0, 0, p);
          for (const [m, z] of [[glass, 0], [chips, .012]]) { const o = new THREE.Mesh(new THREE.PlaneGeometry(w - .05, .47), m); o.position.set(0, 1.47, z); p.add(o); }
        }
        add(dark, leaf, .09, .1, 0, .06, 0, 0, p); add(dark, leaf, .07, .09, 0, H - .035, 0, 0, p);
        add(dark, .1, .3, .064, 0, .42, 0, 0, p); add(light, .035, .2, .072, 0, .42, 0, 0, p);
        const tall = k ? H - .15 : 1.1, cg = new THREE.PlaneGeometry(w, tall), uv = cg.attributes.uv; for (let i = 0; i < 4; i++) uv.setX(i, (uv.getX(i) + k + 1) / 3); // one picture across all three leaves
        const c = new THREE.Mesh(cg, cracks); c.position.set(0, k ? H / 2 : .075 + tall / 2, -.034); c.rotation.y = Math.PI; p.add(c); const c2 = c.clone(); c2.position.z = .034; c2.rotation.y = 0; p.add(c2);
      }
      for (const k of [-1, 1]) { add(dark, .055, H, .09, k * leaf / 2, H / 2, 0); add(dark, .06, H, .09, k * (leaf / 2 + wing), H / 2, back, 0); add(dark, .1, .05, .42, k * leaf / 2, .03, .12); }
      if (vis) {
        for (const x of [-1, 1]) for (const y of [.12, .7, 1.25, 1.86]) for (const z of [-1, 1]) still.push({ geometry: new THREE.CylinderGeometry(.013, .015, .012, 6), color: 0xb6babb, kind: 'metal', position: [x * leaf / 2, y, z * .049], rotation: [Math.PI / 2, 0, 0] });
        if (!solid) { // what the player leans against: ribs, grab bars, hinges
          const piece = (geometry, color, kind, x, y, z, r = [0, 0, 0]) => still.push({ geometry, color, kind, position: [x, y, z], rotation: r });
          for (const k of [-1, 1]) {
            const x = k * (leaf / 2 + wing / 2), at = back / 2;
            for (const y of [.89, 1.39]) piece(plate(leaf - .06, .05, .035), 0x4d5255, 'metal', x, y, at + .045, [0, -k * fold, 0]);
            piece(new THREE.CylinderGeometry(.013, .013, .34, 10), 0xb6babb, 'metal', x, 1.13, at + .1); for (const y of [.97, 1.29]) piece(new THREE.CylinderGeometry(.011, .011, .075, 8), 0xb6babb, 'metal', x, y, at + .062, [Math.PI / 2, 0, 0]);
            piece(new THREE.CylinderGeometry(.02, .02, .26, 10), 0x202325, 'polymer', x, 1.13, at + .1);
            for (const y of [.35, .98, 1.6]) piece(new THREE.CylinderGeometry(.02, .02, .13, 10), 0xb6babb, 'metal', k * leaf / 2, y, .062);
          }
        }
        model(still, body);
      }
      if (!solid) { const o = new THREE.Mesh(new THREE.PlaneGeometry(.36, .18), stencil); o.position.set(0, 1.055, .03); body.add(o); }
      const mats = [dark, hull, light, glass, cracks, chips], tint = new THREE.Color(colors.you), low = new THREE.Color(colors.foe), white = new THREE.Color(0xffffff);
      return {
        g, body,
        set(hp, rise, flash, melt = 0) {
          body.scale.set(.7 + .3 * Math.min(1, rise), Math.max(.02, rise * (1 - melt * .9)), 1); body.rotation.x = flash * .035;
          const n = hp > .9 ? 0 : hp > .7 ? 1 : hp > .45 ? 2 : hp > .22 ? 3 : 4; if (n && cracks.map !== crackTex[n - 1]) cracks.map = chips.map = crackTex[n - 1]; cracks.opacity = n ? .6 + n * .1 : 0; chips.opacity = n ? .35 + n * .12 : 0;
          // worn slabs slip out of line, then drop out
          slabs[8].rotation.z = n > 2 ? -.07 : 0; slabs[0].rotation.z = n > 2 ? .05 : 0; slabs[2].visible = n < 4;
          light.color.copy(low).lerp(tint, clamp(hp * 1.6 - .2, 0, 1)); if (flash) light.color.lerp(white, flash); glass.opacity = solid ? .85 : .3 + flash * .35;
        },
        free() { if (vis && !solid) { this.set(1, 0, 0); spare.push(this); return; } built.forEach(b => b.dispose()); mats.forEach(m => m.dispose()); g.traverse(o => { if (o.isMesh && o.geometry !== box) o.geometry.dispose(); }); },
      };
    }
    function mine() {
      const shaped = vis && vis.prop('mine', { color: colors.you });
      const g = new THREE.Group(), dark = std(colors.dark, { metalness: .5 }), hull = std(colors.hull), light = new THREE.MeshBasicMaterial({ color: colors.you });
      const cyl = (r1, r2, h, m, y) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, 20), m); o.position.y = y; g.add(o); return o; };
      if (shaped) { shaped.object3d.scale.setScalar(1.3); g.add(shaped.object3d); }
      else { cyl(.17, .21, .05, dark, .025); cyl(.12, .16, .035, hull, .066); cyl(.045, .05, .03, light, .098);
      for (let i = 0; i < 6; i++) { const o = new THREE.Mesh(box, i % 2 ? light : dark); o.scale.set(.045, .02, .07); o.position.set(Math.sin(i * Math.PI / 3) * .175, .052, Math.cos(i * Math.PI / 3) * .175); o.rotation.y = i * Math.PI / 3; g.add(o); } }
      const ring = new THREE.Mesh(new THREE.RingGeometry(RULES.mineNear - .03, RULES.mineNear, 48), new THREE.MeshBasicMaterial({ color: colors.you, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.y = .02; g.add(ring); shadow(g, .7, .7);
      return { g, blink(t, armed) { shaped?.setCharge(armed ? 1 : 0); light.color.setHex(armed && t % 1 < .18 ? 0xffffff : armed ? colors.you : 0x55603a); ring.material.opacity = armed ? .16 + .12 * Math.max(0, Math.sin(t * 3)) : 0; }, free() { if (shaped) { shaped.object3d.removeFromParent(); shaped.dispose(); } g.traverse(o => { if (o.isMesh) { if (o.geometry !== box) o.geometry.dispose(); if (o.material !== shade) o.material.dispose(); } }); } };
    }
    const chunk = new THREE.DodecahedronGeometry(1, 0), stone = std(colors.hull, { flatShading: true, roughness: .85 }), steel = std(colors.dark, { flatShading: true, metalness: .5 }), spark = new THREE.MeshBasicMaterial({ color: colors.you });
    return { wall, mine, ghost, shard: k => new THREE.Mesh(chunk, k % 5 === 4 ? spark : k % 4 === 3 ? steel : stone), V };
  }

  function create(THREE, opt) {
    const { scene, camera } = opt, floor = opt.floor ?? -1.45, say = (n, d) => { try { opt.on && opt.on(n, d); } catch (e) { console.warn(e); } };
    const colors = Object.assign({ you: 0xd2ff3c, foe: 0xff4260, hull: opt.vis?.build ? 0xb4b5ab : 0xe6eae2, dark: 0x2a322f }, opt.colors), make = kit(THREE, colors, opt.vis?.build ? opt.vis : null), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
    const world = new THREE.Group(); scene.add(world);          // turned against the phone in friend matches
    if (opt.vis?.build && RULES.walls) make.wall(false).free();                // built while loading, so the first wall does not hitch
    let walls = [], mines = [], shards = [], clock = 0, wallsLeft = RULES.walls, minesLeft = RULES.mines, them = null;

    const ghost = make.ghost(); world.add(ghost.g);
    const place = (g, yaw, away) => { g.position.set(Math.sin(yaw) * away, floor, -Math.cos(yaw) * away); g.rotation.y = -yaw; };
    function stand(id, yaw, away = RULES.away) {
      const m = make.wall(false); place(m.g, yaw, away); world.add(m.g);
      const w = { id, yaw, away, lean: 0, want: 0, m, hp: 1, t: 0, flash: 0, n: V(Math.sin(yaw), 0, -Math.cos(yaw)) }; walls.push(w); return w;
    }
    // Pieces thrown off a wall: n small chips at a hit, or the whole wall coming down
    function pieces(g, n, big, spot) {
      for (let i = 0; i < n; i++) {
        const o = make.shard(big ? i : 0), q = big ? .035 + Math.random() * .1 : .012 + Math.random() * .025, p = spot ? spot.clone().add(V((Math.random() - .5) * .1, (Math.random() - .5) * .1, 0)) : V((Math.random() - .5) * RULES.width, Math.random() * RULES.height, .05);
        g.updateMatrix(); o.scale.set(q * (1 + Math.random()), q, q * (.4 + Math.random() * .5)); o.rotation.set(Math.random() * 6, Math.random() * 6, 0); o.position.copy(p).applyMatrix4(g.matrix); g.parent.add(o);
        const v = V((Math.random() - .5) * 2 + p.x, (big ? .4 : .8) + Math.random() * 1.8, (Math.random() - .35) * (big ? 1.6 : 1.2)).applyQuaternion(g.quaternion);
        shards.push({ o, v, t: 0, life: big ? 1.6 + Math.random() * .6 : .6, y: g.position.y + q * .4, s: o.scale.clone(), spin: 4 + Math.random() * 8 });
      }
    }
    function fall(w, broken) { walls = walls.filter(x => x !== w); if (broken) pieces(w.m.g, 46, true); world.remove(w.m.g); w.m.free(); }
    function put(id, p) { const m = make.mine(); m.g.position.copy(p); world.add(m.g); const x = { id, m, t: 0, p: p.clone(), armed: false }; mines.push(x); return x; }
    function lift(x) { mines = mines.filter(y => y !== x); world.remove(x.m.g); x.m.free(); }
    const up = t => { const k = Math.min(1, t / RULES.rise); return k * (2 - k); }; // how much of a wall is out of the ground: fast at first
    // where the line a -> b crosses the wall's face, as 0..1 along the line, or null
    const c = V();
    function cross(w, a, b) {
      const da = a.dot(w.n) - w.away, db = b.dot(w.n) - w.away; if (da * db > 0 || da === db) return null; const k = da / (da - db); c.copy(b).sub(a).multiplyScalar(k).add(a);
      const side = c.x * -w.n.z + c.z * w.n.x + w.lean * RULES.leanOut; return Math.abs(side) <= RULES.width / 2 && c.y >= floor - .1 && c.y <= floor + RULES.height * up(w.t) ? k : null;
    }
    function hurt(w, dmg, at) { w.hp = w.hp - dmg / RULES.hp < 1e-6 ? 0 : w.hp - dmg / RULES.hp; w.flash = 1; if (dmg && at) { w.m.g.updateMatrix(); pieces(w.m.g, 5, false, at.applyMatrix4(w.m.g.matrix.clone().invert())); } if (w.hp <= 0) { fall(w, true); say('down', { why: 'broken' }); } else say('hit', { hp: w.hp }); }

    const api = {
      get wallsLeft() { return wallsLeft; }, get minesLeft() { return minesLeft; }, get walls() { return walls; }, get mines() { return mines; },
      reset() { for (const w of [...walls]) fall(w); for (const x of [...mines]) lift(x); for (const s of shards) s.o.removeFromParent(); shards = []; ghost.g.visible = false; wallsLeft = RULES.walls; minesLeft = RULES.mines; world.quaternion.identity(); if (them) them.age = 9, them.m.g.visible = false; },
      facing(yaw) { return walls.find(w => Math.abs(wrap(w.yaw - yaw)) < half(w.away)) || null; },
      aim(q, ok = true) {
        ghost.g.visible = !!q; if (!q) return null;
        const d = c.set(0, 0, -1).applyQuaternion(q), flat = Math.hypot(d.x, d.z), away = d.y < -.05 ? clamp((camera.position.y - floor) / -d.y * flat, RULES.nearest, RULES.farthest) : RULES.farthest, yaw = Math.atan2(d.x, -d.z);
        place(ghost.g, yaw, away); ghost.ok(ok); return { yaw, away };
      },
      wall(yaw, away) {
        if (api.facing(yaw) || wallsLeft < 1) return null; if (walls.length >= RULES.standing) { fall(walls[0]); say('down', { why: 'oldest' }); }
        wallsLeft--; stand('s' + clock, yaw, away); say('wall', { left: wallsLeft }); return 'up';
      },
      // The wall slides across the view as if the player had leaned out past its edge. Shots both ways follow from where it is then.
      lean(q) {
        for (const w of walls) w.want = 0; if (!q) return null;
        c.set(0, 0, -1).applyQuaternion(q); const yaw = Math.atan2(c.x, -c.z), roll = -Math.asin(clamp(c.set(1, 0, 0).applyQuaternion(q).y, -1, 1)) * 180 / Math.PI; let w = null, near = 9;
        for (const x of walls) { const d = Math.abs(wrap(x.yaw - yaw)); if (d < near && d < half(x.away) + .35 && x.t > .4) { near = d; w = x; } } if (!w) return null;
        const k = clamp((Math.abs(roll) - RULES.leanFrom) / (RULES.leanFull - RULES.leanFrom), 0, 1); w.want = Math.sign(roll) * k * k * (3 - 2 * k); return { id: w.id, v: w.want };
      },
      drop(yaw) { const w = api.facing(yaw); if (w) { fall(w); say('down', { why: 'taken' }); } return !!w; },
      mine(origin, dir) {
        if (minesLeft < 1) return null; minesLeft--; const flat = Math.hypot(dir.x, dir.z) || 1, d = dir.y < -.05 ? clamp((origin.y - floor) / -dir.y * flat, 2.5, 6) : 4.5;
        const p = V(origin.x + dir.x / flat * d, floor, origin.z + dir.z / flat * d); put('s' + clock, p); say('mine', { left: minesLeft }); return p;
      },
      stops(from, to, dmg) { let best = null, k = 2; for (const w of walls) { const x = cross(w, from, to); if (x !== null && x < k) { k = x; best = w; } } if (best) hurt(best, dmg, V().copy(to).sub(from).multiplyScalar(k).add(from)); return !!best; },
      reach(origin, dir) { const far = c.clone().copy(dir).multiplyScalar(60).add(origin); let k = Infinity; for (const w of walls) { const x = cross(w, origin, far); if (x !== null) k = Math.min(k, x * 60); } return k; },
      tripped(points) {
        const out = []; for (const x of [...mines]) if (x.armed && points.some(p => Math.hypot(p.x - x.p.x, p.z - x.p.z) < RULES.mineNear)) { out.push(x.p.clone()); lift(x); } return out;
      },
      show(me, toPhone) {
        wallsLeft = me.wallsLeft ?? 0; minesLeft = me.minesLeft ?? 0; world.quaternion.copy(toPhone); const b = biasNow();
        for (const w of [...walls]) if (!me.walls?.some(x => x.n === w.id)) fall(w, w.gone === 'broken');
        for (const x of me.walls || []) { let w = walls.find(y => y.id === x.n); if (!w) w = stand(x.n, wrap(x.yaw - b), x.away); // from here on it stays where it was put, whatever the compass says later
          if (x.hp < w.hp) { w.flash = 1; pieces(w.m.g, 5, false, V((Math.random() - .5) * .8, .8 + Math.random() * .8, .05)); } w.hp = x.hp; w.left = x.ms / 1000; }
        for (const x of [...mines]) if (!me.mines?.some(y => y.n === x.id)) lift(x);
        for (const x of me.mines || []) { let m = mines.find(y => y.id === x.n); if (!m) { const yaw = x.yaw - b; m = put(x.n, V(Math.sin(yaw) * 2, floor, -Math.cos(yaw) * 2)); } m.armed = x.armed; m.host = true; }
      },
      broken(n) { const w = walls.find(x => x.id === n); if (w) w.gone = 'broken'; },
      rival(r, video, fov) {
        if (!them) { them = { m: make.wall(true), age: 9 }; scene.add(them.m.g); }
        const vw = video.videoWidth || 720, vh = video.videoHeight || 1280, s = Math.max(innerWidth / vw, innerHeight / vh), k = 2 * Math.tan(fov * Math.PI / 360) / innerHeight, b = r.box;
        // A standing person is about 1.75 m, so the height of their box gives the distance. The wall stands a step in front of them.
        const px = Math.max(20, b.h * vh * s), d = clamp(1.75 / (px * k), 1.6, 40), at = Math.max(1, d - (r.away ?? RULES.away)), x = (b.x + b.w / 2 - .5) * vw * s * k * d, y = (.5 - b.y - b.h) * vh * s * k * d;
        const p = V(x + (r.lean || 0) * RULES.leanOut, y, -at), fresh = them.age > .4; if (fresh) them.m.g.position.copy(p); else them.m.g.position.lerp(p, .5);
        them.m.g.rotation.y = Math.PI + clamp(r.off || 0, -.6, .6); if (r.hp < them.hp && !fresh) { them.flash = 1; pieces(them.m.g, 5, false, V((Math.random() - .5) * .3, .9 + Math.random() * .5, -.06)); } them.hp = r.hp; them.rise = r.age >= 0 ? up(r.age / 1000) : 1; if (fresh) them.flash = 0; them.age = 0;
      },
      rivalBroke() { if (them && them.age < .4) { pieces(them.m.g, 46, true); them.age = 9; } },
      update(dt) {
        clock += dt;
        for (const w of [...walls]) { w.t += dt; w.lean += (w.want - w.lean) * (1 - Math.exp(-dt * 14)); if (Math.abs(w.want - w.lean) < .002) w.lean = w.want; place(w.m.g, w.yaw, w.away); w.m.g.position.x -= Math.cos(w.yaw) * w.lean * RULES.leanOut; w.m.g.position.z -= Math.sin(w.yaw) * w.lean * RULES.leanOut; w.flash = Math.max(0, w.flash - dt * 5);  const left = w.left ?? RULES.life - w.t; if (w.left !== undefined) w.left -= dt; w.m.set(w.hp, up(w.t), w.flash, clamp(1 - left / RULES.melt, 0, 1) ** 2); if (typeof w.id === 'string' && w.t > RULES.life) { fall(w); say('down', { why: 'time' }); } }
        for (const x of mines) { x.t += dt; if (!x.host && !x.armed && x.t > RULES.mineArm) { x.armed = true; say('armed', x); } x.m.blink(x.t, x.armed); }
        for (const s of shards) { s.t += dt; s.v.y -= 9.8 * dt; s.o.position.addScaledVector(s.v, dt); if (s.o.position.y < s.y) { s.o.position.y = s.y; s.v.set(s.v.x * .5, Math.abs(s.v.y) > 1 ? -s.v.y * .25 : 0, s.v.z * .5); s.spin *= .4; } s.o.rotation.x += dt * s.spin; s.o.rotation.z += dt * s.spin * .7; s.o.scale.copy(s.s).multiplyScalar(clamp((s.life - s.t) * 4, .01, 1)); if (s.t > s.life) s.o.removeFromParent(); } shards = shards.filter(s => s.t <= s.life);
        if (them) { them.age += dt; them.flash = Math.max(0, (them.flash || 0) - dt * 5); them.m.g.visible = them.age < .4; if (them.m.g.visible) them.m.set(them.hp, them.rise, them.flash); }
      },
      get rivalShown() { return !!them && them.m.g.visible; },
    };
    return api;
  }
  root.LWCover = { create, half, models: kit, heading, RULES, onWalk(fn) { sense.fn = fn; }, stay() { sense.steps = sense.run = 0; }, bias: biasNow };
})(window);
