/*
 * Lightwars bombs: thrown grenades and flash bangs. Hold to aim along a throw line, let go to throw. They fly in an arc,
 * bounce off the floor, walls and drones, roll, and go off when the fuse ends. Plain <script>, needs three.js (passed in).
 *
 *   const bombs = LWBombs.create(THREE, { scene, vis, floor: -1.45, on })
 *       on(name, data)   'pull' 'tick' 'bounce' 'boom'. boom: { kind, pos, inHand, data }  pos = where to draw the blast, data = what let() was given
 *   bombs.hold(kind)     'grenade' or 'flash': pull the pin and show the throw line. The fuse runs from here
 *   bombs.cancel = bool  the finger slid off the button: hide the line, let() will put the bomb back
 *   bombs.let(data)      throw it. Returns { kind, ms } with the fuse that is left, or null when it was cancelled
 *   bombs.putBack()      stop aiming, nothing is thrown
 *   bombs.frame(dt, { origin, dir, turn, cover, foes })   every frame, before vis.update
 *       origin, dir      the eye and where it looks, in the room
 *       turn             friend matches: inverse of the phone's turn, as cover.show takes. Leave out in Solo
 *       cover            the walls module, for bounces. foes: [{ pos, r }] things in the air it can bounce off
 *   bombs.held           { kind, left } while aiming, else null
 *   bombs.clear()        new game, or leaving one
 */
(function (root) {
  'use strict';
  const RULES = {
    grenade: { fuse: 3, radius: 3, size: .08 }, flash: { fuse: 2, radius: 4, size: .08 },
    speed: 8.4, lift: 2.7,     // metres per second along the view, and upwards
    burst: .5,                // goes off at once this close to a flying drone, which a bomb on the floor would not reach
    gravity: 9.8, bounce: .42, // share of the speed kept straight back from a surface
    grip: .7,                  // share kept along the surface
    step: 1 / 60, dots: 34,
  };

  function create(THREE, opt) {
    const { scene, vis } = opt, floor = opt.floor ?? -1.45, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), say = (n, d) => { try { opt.on && opt.on(n, d); } catch (e) { console.warn(e); } };
    const world = new THREE.Group(), dot = new THREE.SphereGeometry(1, 8, 6), ink = new THREE.MeshBasicMaterial({ color: 0xd2ff3c, transparent: true, opacity: .9, depthTest: false, toneMapped: false });
    const line = new THREE.InstancedMesh(dot, ink, RULES.dots), ringGeo = new THREE.RingGeometry(.975, 1, 72).rotateX(-Math.PI / 2), ring = new THREE.Mesh(ringGeo, ink), spot = new THREE.Mesh(new THREE.RingGeometry(.05, .085, 24), ink);
    for (const o of [line, ring, spot]) { o.frustumCulled = false; o.renderOrder = 8; o.visible = false; world.add(o); } scene.add(world);
    let held = null, flying = [], clock = 0; const m = new THREE.Matrix4(), path = [], SAFE = new THREE.Color(0xd2ff3c), HOT = new THREE.Color(0xff5a3c), n = V(), d = V();

    // One step of a thrown bomb. Returns the speed of a knock, or 0. quiet = only looking ahead for the throw line
    function move(b, dt, cover, foes) {
      let knock = 0; b.v.y -= RULES.gravity * dt; const len = b.v.length() * dt;
      const off = (normal, keep) => { const into = b.v.dot(normal); if (into >= 0) return; knock = Math.max(knock, -into); b.v.addScaledVector(normal, -into).multiplyScalar(keep).addScaledVector(normal, -into * RULES.bounce); };
      if (cover && cover.walls && cover.walls.length && len > 1e-4) {
        d.copy(b.v).normalize(); if (cover.reach(b.p, d) < len + b.r) { let near = null, gap = Infinity; for (const w of cover.walls) { const g = Math.abs(b.p.dot(w.n) - w.away); if (g < gap) { gap = g; near = w; } } if (near) { n.copy(near.n).multiplyScalar(b.p.dot(near.n) < near.away ? -1 : 1); off(n, .85); } }
      }
      if (foes) for (const f of foes) { n.subVectors(b.p, f.pos); const l = n.length(); if (l < f.r + b.r && l > 1e-4) { n.divideScalar(l); off(n, .8); b.p.copy(f.pos).addScaledVector(n, f.r + b.r); } }
      b.p.addScaledVector(b.v, dt);
      if (b.p.y < floor + b.r) { b.p.y = floor + b.r; off(n.set(0, 1, 0), RULES.grip); if (b.v.y < .5) b.v.y = 0; if (!b.v.y) { const k = Math.exp(-1.6 * dt); b.v.x *= k; b.v.z *= k; } }
      return knock;
    }
    const hits = (p, foes) => !!foes && foes.some(f => p.distanceTo(f.pos) < f.r + RULES.burst);
    const start = (o, dir) => ({ p: V(0, -.16, 0).add(o).addScaledVector(dir, .4), v: V().copy(dir).multiplyScalar(RULES.speed).add(V(0, RULES.lift, 0)), r: RULES.grenade.size });
    function model(kind) { const g = new THREE.Group(), pv = vis && vis.projectile(kind === 'flash' ? 'flashbang' : 'grenade'); if (pv) g.add(pv.object3d); else g.add(new THREE.Mesh(dot, ink)).children[0].scale.setScalar(.05); world.add(g); return { g, pv }; }
    const drawn = p => world.localToWorld(p.clone());
    function drop(b) { b.trail && b.trail.stop(); b.pv && b.pv.dispose(); b.g.removeFromParent(); }
    function hide() { line.visible = ring.visible = spot.visible = false; }
    let eye = V(), look = V(0, 0, -1);

    const api = {
      RULES, cancel: false,
      get held() { return held && { kind: held.kind, left: held.left }; },
      get flying() { return flying.length; },
      hold(kind) { if (held || !RULES[kind] || !RULES[kind].fuse) return false; held = { kind, left: RULES[kind].fuse, t: 0, ...model(kind) }; api.cancel = false; say('pull', { kind }); return true; },
      let(data) {
        if (!held) return null; if (api.cancel) { api.putBack(); return null; }
        const b = Object.assign(start(eye, look), { kind: held.kind, left: held.left, g: held.g, pv: held.pv, data, spin: 9 }); held = null; hide(); b.g.position.copy(b.p); b.g.scale.setScalar(1.7); // a little larger than life, so it can be followed on a phone
        if (vis) b.trail = vis.fx.trail(b.g, { color: 0xd2ff3c, width: .03 }); flying.push(b); return { kind: b.kind, ms: Math.round(b.left * 1000) };
      },
      putBack() { if (held) drop(held); held = null; hide(); },
      clear() { api.putBack(); for (const b of flying) drop(b); flying = []; },
      frame(dt, { origin, dir, turn, cover, foes } = {}) {
        clock += dt; if (origin) eye.copy(origin); if (dir) look.copy(dir); if (turn) world.quaternion.copy(turn); else world.quaternion.identity(); world.updateMatrixWorld(true);
        if (held) {
          const h = held, R = RULES[h.kind]; h.t += dt; const was = h.left; h.left -= dt; if (Math.ceil(was * 2) !== Math.ceil(h.left * 2) && h.left > 0) say('tick', { left: h.left });
          const side = n.crossVectors(look, V(0, 1, 0)).normalize(); h.g.position.copy(eye).addScaledVector(look, .55).addScaledVector(side, -.095).addScaledVector(d.crossVectors(side, look), -.075); h.g.scale.setScalar(.75); h.g.rotation.set(.2, clock * .7, 0); h.pv && h.pv.setCharge(1 - h.left / R.fuse);
          if (h.left <= 0) { const pos = drawn(h.g.position); held = null; hide(); drop(h); say('boom', { kind: h.kind, pos, inHand: true }); }
          else if (api.cancel || h.t < .12) hide(); else {   // the way it will go until it goes off
            const b = start(eye, look), T = h.left; path.length = 0; let t = 0, air = false; while (t < T) { if (path.length < 240) path.push(b.p.clone()); move(b, RULES.step, cover, null); t += RULES.step; if (hits(b.p, foes)) { air = true; break; } }
            // dots at even distances, running forwards; those after the second bounce would only confuse
            let far = 0, i = 1, k = 0; const gap = .3, first = .7 + (clock * .9 % 1) * gap; let next = first; for (; i < path.length && k < RULES.dots; i++) { const s = path[i].distanceTo(path[i - 1]); while (far + s >= next && k < RULES.dots) { const p = d.copy(path[i - 1]).lerp(path[i], s ? (next - far) / s : 0), z = Math.max(.007, .0042 * p.distanceTo(eye)) * (1 - .45 * k / RULES.dots); line.setMatrixAt(k++, m.makeScale(z, z, z).setPosition(p)); next += gap; } far += s; }
            line.count = k; line.instanceMatrix.needsUpdate = true; line.visible = true; ink.color.copy(SAFE).lerp(HOT, h.left < 1.2 ? .5 + .5 * Math.sin(clock * 22) : 0);
            const end = b.p; ring.visible = !air; spot.visible = true; ring.position.set(end.x, floor + .015, end.z); ring.scale.setScalar(R.radius); spot.position.copy(air ? end : ring.position); spot.scale.setScalar(air ? 4 : 1); if (air) spot.lookAt(world.localToWorld(d.copy(eye))); else spot.rotation.set(-Math.PI / 2, 0, 0);
          }
        }
        for (const b of [...flying]) {
          b.left -= dt; for (let t = dt; t > 1e-5; t -= RULES.step) { const k = move(b, Math.min(t, RULES.step), cover, foes); if (hits(b.p, foes)) { b.left = 0; break; } if (k > .9) say('bounce', { pos: drawn(b.p), hard: Math.min(1, k / 6) }); }
          b.g.position.copy(b.p); const roll = Math.hypot(b.v.x, b.v.z); b.g.rotation.x -= dt * (b.v.y ? b.spin : roll / b.r * .35); b.g.rotation.z += dt * roll * .6; b.pv && b.pv.setCharge(1 - b.left / RULES[b.kind].fuse);
          if (b.left <= 0) { flying.splice(flying.indexOf(b), 1); world.updateMatrixWorld(true); const pos = drawn(b.p); drop(b); say('boom', { kind: b.kind, pos, inHand: false, data: b.data }); }
        }
      },
      dispose() { api.clear(); world.removeFromParent(); dot.dispose(); ringGeo.dispose(); spot.geometry.dispose(); ink.dispose(); line.dispose(); },
    };
    return api;
  }
  root.LWBombs = { create, RULES };
})(window);
