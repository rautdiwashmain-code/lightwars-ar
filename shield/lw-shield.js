/*
 * Lightwars shield: raise your left hand in front of the rear camera and an energy shield appears in it.
 * The right hand holds the phone and fires. Load as a plain <script>. Needs three.js (passed in).
 *
 *   const sh = LWShield.create(THREE, { scene, camera, video, fov, on })
 *       fov  the vertical view angle that matches the un-zoomed camera picture (the game's CONFIG.fov)
 *       on   on(name), optional: 'raise' 'lower' 'block' 'break' 'ready' for sounds and buzzes
 *   sh.start()               load hand tracking, once the camera runs. Resolves true if it works.
 *   sh.stop()                stop tracking (leaving the match)
 *   sh.reset()               full strength, lowered (new game)
 *   sh.update(dt)            every frame, after the camera is placed and before render
 *   sh.setHeld(bool)         raise it with a button instead. For play without a camera.
 *   sh.stopBolt(pos, dmg)    true if a bolt at this world position was just stopped by the shield
 *   sh.block(from, dmg)      true if the shield covers this world direction (beams, explosions)
 *   sh.absorb(dmg)           PvP, direction unknown: returns the damage that still gets through
 *   sh.setHands(1|2)         2 when other people are in view, so a friend's hand cannot take the only slot
 *   sh.tracking              true while hand tracking runs. Show a shield button when it is false.
 *   sh.state                 { up, energy 0..1, broken, box } box = the hand in 0..1 video coordinates, or null
 *
 * Every call is safe at any time. If tracking cannot load, setHeld still works.
 */
(function (root) {
  'use strict';

  const BASE = (document.currentScript && document.currentScript.src || location.href).replace(/[^/]*$/, '');
  const CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0';
  const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

  const RULES = {
    strength: 60,        // damage it takes before it breaks
    refill: 9,           // strength per second...
    refillWait: 1.2,     // ...this long after the last hit
    brokenFor: 4,        // seconds until it comes back, at half strength
    cover: .62,          // radians around the shield's centre that count as covered
    reach: .8,           // metres from the eye at which bolts are stopped
    nearHand: .065,      // smallest palm, as a share of the picture's long side. Smaller = someone else's hand
    palm: .095,          // metres, wrist to knuckles
    radius: .14,         // metres
    tooSlow: 80,         // milliseconds per look at which tracking gives up and the button takes over
  };

  // Runs once on an empty picture, so the slow first look happens before the fight.
  function warmUp(marker) { const c = document.createElement('canvas'); c.width = c.height = 64; c.getContext('2d').fillRect(0, 0, 64, 64); try { marker.detectForVideo(c, performance.now()); } catch (e) { console.warn(e); } }

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  /* ---------- Finding the hand ---------- */

  // The wasm runtime is big, so the person detector and this module share one copy through window.LWVision.
  // It holds a promise for { vision, fileset }. Our own hosted copy first, then the public one.
  function loadVision() {
    if (!root.LWVision) {
      const from = async url => { const vision = await import(url + '/vision_bundle.mjs'); return { vision, fileset: await vision.FilesetResolver.forVisionTasks(url + '/wasm') }; };
      root.LWVision = from(new URL('../pvp/vendor', BASE).href).catch(() => from(CDN));
      root.LWVision.catch(() => { root.LWVision = null; });
    }
    return Promise.resolve(root.LWVision);
  }

  async function openLandmarker(hands) {
    const { vision, fileset } = await loadVision();
    let last;
    for (const [modelAssetPath, delegate] of [[BASE + 'hand_landmarker.task', 'GPU'], [MODEL, 'GPU'], [BASE + 'hand_landmarker.task', 'CPU'], [MODEL, 'CPU']]) {
      try {
        return await vision.HandLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath, delegate }, runningMode: 'VIDEO', numHands: hands,
          minHandDetectionConfidence: .5, minHandPresenceConfidence: .5, minTrackingConfidence: .5,
        });
      } catch (e) { last = e; }
    }
    throw last;
  }

  // Palm length in pixels. The longest of several spans, so a tilted or closed hand still measures right.
  function palmSize(lm, w, h) {
    const d = (a, b) => Math.hypot((lm[a].x - lm[b].x) * w, (lm[a].y - lm[b].y) * h);
    return Math.max(d(0, 5), d(0, 9), d(0, 17), d(5, 17) * 1.25);
  }

  /* Decides which hand is the player's own left one, and holds on through single wrong or missing frames. */
  class LeftHand {
    constructor() { this.clear(); }
    clear() { this.vote = 0; this.lm = null; this.world = null; this.palm = 0; this.up = false; this.age = 9; }
    see(result, w, h) {
      let best = null, bestScore = 0;
      result.landmarks.forEach((lm, i) => {
        const palm = palmSize(lm, w, h); if (palm < RULES.nearHand * Math.max(w, h)) return;
        const c = result.handedness[i][0], left = c.categoryName === 'Left' ? c.score : 1 - c.score;
        const near = this.lm && Math.hypot((lm[9].x - this.lm[9].x) * w, (lm[9].y - this.lm[9].y) * h) < palm * 1.5;
        const score = left + (near ? .6 : 0);
        if (!best || score > bestScore) { best = { lm, palm, left, near, world: result.worldLandmarks[i] }; bestScore = score; }
      });
      if (!best) return;
      if (!best.near) this.vote = this.up ? this.vote * .5 : 0;
      this.vote += (best.left - this.vote) * .55;
      this.up = this.vote > (this.up ? .25 : .6); this.age = 0;
      this.lm = best.lm; this.world = best.world; this.palm = best.palm;
    }
    // A hand that leaves the picture keeps its shield for a quarter of a second, or two looks on a slow phone.
    tick(dt, every) { const keep = Math.max(.25, every * 2.2); this.age += dt; if (this.age > keep) { this.up = false; if (this.age > keep + .35) { this.vote = 0; this.lm = null; } } }
  }

  /* ---------- The shield model ---------- */

  const HEX = `float hexR(float a){ float s = 1.0471976; return .8660254 / cos(mod(a, s) - s * .5); }`;
  const PANE_V = `varying vec2 p; varying vec3 n, v;
    void main(){ p = position.xy; n = normalMatrix * normal; vec4 m = modelViewMatrix * vec4(position, 1.); v = -m.xyz; gl_Position = projectionMatrix * m; }`;
  const PANE_F = `precision highp float; varying vec2 p; varying vec3 n, v;
    uniform float t, open, energy, broken; uniform vec3 color; uniform vec3 hits[4]; ${HEX}
    // distance to the nearest edge of a honeycomb cell, and that cell's centre
    vec3 comb(vec2 q){ vec2 r = vec2(1., 1.7320508), h = r * .5, a = mod(q, r) - h, b = mod(q - h, r) - h; vec2 g = dot(a,a) < dot(b,b) ? a : b; vec2 k = abs(g); return vec3(.5 - max(dot(k, normalize(r)), k.x), q - g); }
    float hash(vec2 q){ return fract(sin(dot(q, vec2(12.9, 78.2))) * 43758.5); }
    void main(){
      float r = length(p) / hexR(atan(p.y, p.x)), S = 5.5; if (r > 1.) discard;
      vec3 c = comb(p * S); vec2 cell = c.yz / S; float w = fwidth(c.x) + .012, line = 1. - smoothstep(.02, .02 + w * 1.6, c.x);
      float born = smoothstep(0., .22, open * 1.25 - length(cell)); float fresh = born * (1. - smoothstep(.22, .6, open * 1.25 - length(cell)));
      float live = step(hash(cell + 3.), .12 + energy * .95);                    // cells go dark as strength drops
      float edge = smoothstep(.62, 1., r), ripple = 0.;
      for (int i = 0; i < 4; i++) { float a = t - hits[i].z; if (a < .55) { float d = distance(p, hits[i].xy); ripple += (exp(-pow((d - a * 3.2) * 7., 2.)) + exp(-d * d * 22.) * 1.4) * (1. - a / .55); } }
      float sweep = exp(-pow((fract(t * .32) * 3. - 1.5 - p.x - p.y * .5) * 5., 2.));
      float a = (line * (.2 + .5 * edge) + .035 + .3 * edge * edge) * mix(.35, 1., live) + sweep * line * .3 + ripple * (.3 + line) + fresh * .8;
      a *= born * mix(1., .12 + .1 * step(.5, fract(t * 7.)), broken);
      gl_FragColor = vec4(mix(color, vec3(1.), clamp(ripple * .5 + fresh * .5 + line * edge * .25, 0., .85)), clamp(a, 0., .92));
    }`;
  const HULL_V = `varying vec3 n; varying vec3 c; attribute vec3 tint; void main(){ n = normalize(normalMatrix * normal); c = tint; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
  const HULL_F = `precision mediump float; varying vec3 n; varying vec3 c; uniform vec3 color; uniform float energy, flash;
    void main(){ if (c.r < 0.) { gl_FragColor = vec4(color * (.25 + .9 * energy) + flash, 1.); return; }
      vec3 m = normalize(n); float l = .42 + .5 * max(0., dot(m, normalize(vec3(.35, .8, .5)))) + .22 * max(0., dot(m, normalize(vec3(-.6, -.2, .7)))); gl_FragColor = vec4(c * l + color * flash * .5, 1.); }`;

  function buildModel(THREE, colors) {
    const group = new THREE.Group(), body = new THREE.Group(); group.add(body); group.visible = false;
    const lift = r => -.24 * (1 - r * r);                                 // bulges away from the player (local -Z)
    const u = { t: { value: 0 }, open: { value: 0 }, energy: { value: 1 }, broken: { value: 0 }, flash: { value: 0 }, color: { value: new THREE.Color(colors.you) }, hits: { value: [0, 1, 2, 3].map(() => new THREE.Vector3(0, 0, -9)) } };

    // Energy pane: a disc pulled into a hexagon and bulged.
    const pane = new THREE.RingGeometry(.0001, 1, 48, 8), q = pane.attributes.position;
    for (let i = 0; i < q.count; i++) {
      const x = q.getX(i), y = q.getY(i), r = Math.hypot(x, y), a = Math.atan2(y, x), s = Math.PI / 3, k = .8660254 / Math.cos(((a % s) + s) % s - s / 2);
      q.setXYZ(i, x * k, y * k, lift(r));
    }
    pane.computeVertexNormals();
    const paneMesh = new THREE.Mesh(pane, new THREE.ShaderMaterial({ uniforms: u, vertexShader: PANE_V, fragmentShader: PANE_F, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    paneMesh.renderOrder = 5; body.add(paneMesh);

    // Frame: six bars, six corner blocks, six light strips, in one draw call.
    const parts = [], hull = new THREE.Color(colors.hull), dark = new THREE.Color(colors.dark), LIGHT = { r: -1, g: 0, b: 0 };
    const box = (w, h, d, tint, r, turn, z, tilt = 0) => {
      const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(), m = new THREE.Matrix4().makeRotationZ(turn).multiply(new THREE.Matrix4().makeTranslation(r, 0, z)).multiply(new THREE.Matrix4().makeRotationY(tilt));
      g.applyMatrix4(m); const n = g.attributes.position.count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.set([tint.r, tint.g, tint.b], i * 3);
      parts.push({ p: g.attributes.position.array, n: g.attributes.normal.array, c });
    };
    for (let i = 0; i < 6; i++) {
      const side = (i + .5) * Math.PI / 3, corner = i * Math.PI / 3;
      box(.055, .74, .06, hull, .875, side, 0); box(.02, .5, .075, LIGHT, .875, side, 0); box(.05, .3, .085, dark, .915, side, 0);
      box(.15, .17, .1, dark, .965, corner, 0); box(.05, .09, .12, LIGHT, .985, corner, 0);
    }
    const join = k => { const a = new Float32Array(parts.reduce((s, x) => s + x[k].length, 0)); let o = 0; for (const x of parts) { a.set(x[k], o); o += x[k].length; } return new THREE.BufferAttribute(a, 3); };
    const frame = new THREE.BufferGeometry(); frame.setAttribute('position', join('p')); frame.setAttribute('normal', join('n')); frame.setAttribute('tint', join('c'));
    const frameMesh = new THREE.Mesh(frame, new THREE.ShaderMaterial({ uniforms: u, vertexShader: HULL_V, fragmentShader: HULL_F })); body.add(frameMesh);

    return { group, body, u, frameMesh, free() { for (const m of [paneMesh, frameMesh]) { m.geometry.dispose(); m.material.dispose(); } } };
  }

  // Invisible stand-in for the real hand: it only fills the depth buffer, so the shield passes behind the fingers.
  const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17], [0, 9], [0, 13]];
  function buildMask(THREE) {
    const mesh = new THREE.InstancedMesh(new THREE.CapsuleGeometry(1, 1, 3, 8), new THREE.MeshBasicMaterial({ colorWrite: false }), BONES.length);
    mesh.frustumCulled = false; mesh.renderOrder = -10; mesh.visible = false; return mesh;
  }

  /* ---------- Putting it together ---------- */

  function create(THREE, opt) {
    const { scene, camera, video } = opt, fov = opt.fov || 62, say = n => { try { opt.on && opt.on(n); } catch (e) { console.warn(e); } };
    const colors = Object.assign({ you: 0xd2ff3c, hull: 0xe6eae2, dark: 0x2a322f }, opt.colors);
    const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), hand = new LeftHand(), model = buildModel(THREE, colors), mask = buildMask(THREE);
    scene.add(model.group, mask);

    let marker = null, opening = null, running = false, hands = 1, wait = 0, every = .1, cost = 12, lastTime = -1, lastStamp = 0, held = false;
    let strength = RULES.strength, idle = 9, broken = 0, open = 0, up = false, clock = 0, hitN = 0;
    const pose = { p: V(-.07, -.1, -.5), q: new THREE.Quaternion(), r: RULES.radius, set: false };   // in camera space
    const goal = { p: V(), q: new THREE.Quaternion(), r: RULES.radius };
    const state = { up: false, energy: 1, broken: false, box: null };
    const a = V(), b = V(), c = V(), m4 = new THREE.Matrix4(), qa = new THREE.Quaternion(), Y = V(0, 1, 0), pts = Array.from({ length: 21 }, () => V());

    // Video picture (object-fit: cover) to a point in camera space at this depth. The game's zoom scales both alike.
    function place(x, y, depth, out) {
      const W = innerWidth, H = innerHeight, vw = video.videoWidth, vh = video.videoHeight, s = Math.max(W / vw, H / vh), k = 2 * Math.tan(fov * Math.PI / 360) * depth / H;
      return out.set((x - .5) * vw * s * k, (.5 - y) * vh * s * k, -depth);
    }

    function look() {
      if (!running || !marker || !video || video.readyState < 2 || !video.videoWidth || video.currentTime === lastTime) return;
      lastTime = video.currentTime; const t0 = performance.now(), stamp = lastStamp = Math.max(lastStamp + 1, t0);
      let res; root.LWShield.busy = true;
      try { res = marker.detectForVideo(video, stamp); } catch (e) { console.warn('Shield tracking stopped', e); running = false; hand.clear(); return; } finally { root.LWShield.busy = false; }
      cost += (performance.now() - t0 - cost) * .2;
      if (cost > RULES.tooSlow) { console.warn('Hand tracking is too slow on this phone: ' + Math.round(cost) + ' ms'); running = false; hand.clear(); return; }
      hand.see(res, video.videoWidth, video.videoHeight);
      // At most a quarter of the phone's time, and slower while there is no hand to follow.
      wait = every = clamp(cost * 4, hand.lm ? 45 : 110, 300) / 1000;
      if (hand.up && hand.age === 0) follow();
    }

    function follow() {
      const lm = hand.lm, w = hand.world, vw = video.videoWidth, vh = video.videoHeight, s = Math.max(innerWidth / vw, innerHeight / vh);
      const depth = clamp(RULES.palm * innerHeight / (2 * Math.tan(fov * Math.PI / 360) * hand.palm * s), .28, .85);
      place((lm[0].x + lm[5].x + lm[9].x + lm[17].x) / 4, (lm[0].y + lm[5].y + lm[9].y + lm[17].y) / 4, depth, goal.p);
      // Tilt with the palm, but never more than about 40 degrees away from facing forward, so it always reads as a shield.
      const at = i => V(w[i].x, -w[i].y, -w[i].z), wrist = at(0), n = at(5).sub(wrist).cross(at(17).sub(wrist)).normalize(); if (n.z < 0) n.negate();
      n.multiplyScalar(.75).add(V(0, 0, .9)).normalize();
      const dir = V((lm[9].x - lm[0].x) * vw, -(lm[9].y - lm[0].y) * vh, 0); if (dir.lengthSq() < 1) dir.set(0, 1, 0);
      const x = dir.cross(n).normalize(), y = n.clone().cross(x).normalize(); goal.q.setFromRotationMatrix(m4.makeBasis(x, y, n));
      // Fingers and palm in front of the pane
      for (let i = 0; i < 21; i++) place(lm[i].x, lm[i].y, depth - .03, pts[i]);
      let x0 = 1, y0 = 1, x1 = 0, y1 = 0; for (const p of lm) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
      state.box = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    }

    function drawMask() {
      mask.visible = open > .05 && hand.up && !held && cost < 60; if (!mask.visible) return;
      mask.position.copy(camera.position); mask.quaternion.copy(camera.quaternion);
      const thick = hand.palm ? pts[0].distanceTo(pts[9]) : .09;
      BONES.forEach(([i, j], n) => {
        a.copy(pts[i]); b.copy(pts[j]).sub(a); const L = Math.max(.001, b.length()), r = thick * (i === 0 && j ? .2 : j % 4 === 0 ? .075 : j % 4 === 1 ? .17 : .095);
        qa.setFromUnitVectors(Y, c.copy(b).divideScalar(L)); a.addScaledVector(b, .5); mask.setMatrixAt(n, m4.compose(a, qa, c.set(r, L / 3 + r * .2, r)));
      });
      mask.instanceMatrix.needsUpdate = true;
    }

    const covered = from => { a.copy(from); camera.worldToLocal(a); return a.lengthSq() < 1e-6 || a.angleTo(pose.p) < RULES.cover; };
    function take(from, dmg) {
      idle = 0; strength -= dmg; model.u.flash.value = 1;
      a.set(0, 0, -1); if (from) { a.copy(from); camera.worldToLocal(a); }
      // where the line from the eye crosses the shield, in the shield's own units
      b.copy(a).normalize().multiplyScalar(pose.p.length()).sub(pose.p).applyQuaternion(qa.copy(pose.q).invert()).divideScalar(pose.r);
      const l = Math.hypot(b.x, b.y), k = l > .7 ? .7 / l : 1; model.u.hits.value[hitN++ % 4].set(b.x * k, b.y * k, clock);
      if (strength <= 0) { strength = 0; broken = RULES.brokenFor; say('break'); } else say('block');
      return true;
    }

    const api = {
      state,
      get tracking() { return running && !!marker; },
      get cost() { return cost; },
      async start() {
        if (!video) return false; running = true; opening = opening || openLandmarker(hands);
        try { const m = await opening; if (!marker) { warmUp(m); lastStamp = performance.now(); marker = m; } return running; } catch (e) { console.warn('Hand tracking is not available', e); opening = null; running = false; return false; }
      },
      stop() { running = held = false; hand.clear(); state.box = null; lastTime = -1; },
      reset() { strength = RULES.strength; broken = 0; idle = 9; open = 0; up = held = false; hand.clear(); model.group.visible = mask.visible = false; Object.assign(state, { up: false, energy: 1, broken: false, box: null }); },
      setHeld(v) { held = !!v; },
      setHands(n) { hands = n; if (marker) marker.setOptions({ numHands: n }).catch(e => console.warn(e)); },
      covers(from) { return state.up && covered(from); },
      stopBolt(pos, dmg) { return state.up && pos.distanceTo(camera.position) < RULES.reach && covered(pos) && take(pos, dmg); },
      block(from, dmg) { return state.up && covered(from) && take(from, dmg); },
      absorb(dmg) { if (!state.up) return dmg; const left = Math.max(0, dmg - strength); take(null, dmg); return left; },
      update(dt) {
        clock += dt; hand.tick(dt, every); if ((wait -= dt) <= 0) look(); if (!hand.lm) state.box = null;
        idle += dt; if (broken > 0) { if ((broken -= dt) <= 0) { broken = 0; strength = RULES.strength / 2; say('ready'); } } else if (idle > RULES.refillWait) strength = Math.min(RULES.strength, strength + RULES.refill * dt);
        const want = held || hand.up; if (want !== up) { up = want; if (!broken) say(up ? 'raise' : 'lower'); }
        open = clamp(open + (up ? dt / .28 : -dt / .16), 0, 1);

        if (held && !hand.up) {   // no camera: a steady left-hand hold, bobbing a little, inside any screen shape
          const half = Math.tan(fov * Math.PI / 360) * .55; goal.p.set(-Math.min(.13, half * camera.aspect * .42), -.075 + Math.sin(clock * 1.7) * .004, -.55); goal.q.setFromAxisAngle(Y, .22);
        }
        if (open === 0 || !pose.set) { pose.p.copy(goal.p); pose.q.copy(goal.q); pose.set = up; } else { pose.p.lerp(goal.p, 1 - Math.exp(-dt * 20)); pose.q.slerp(goal.q, 1 - Math.exp(-dt * 12)); }

        state.broken = broken > 0; state.up = up && !broken && open > .5; state.energy = strength / RULES.strength;
        const g = model.group, u = model.u; g.visible = open > 0; camera.updateMatrixWorld();
        if (g.visible) {
          a.copy(pose.p); camera.localToWorld(a); g.position.copy(a); g.quaternion.copy(camera.quaternion).multiply(pose.q);
          const ease = 1 - Math.pow(1 - open, 3); g.scale.setScalar(pose.r * (.55 + .45 * ease) * (1 + u.flash.value * .05)); model.frameMesh.scale.setScalar(.35 + .65 * ease);
          u.t.value = clock; u.open.value = open; u.energy.value = broken ? .15 * (1 - broken / RULES.brokenFor) : state.energy; u.broken.value = broken ? 1 : 0;
        }
        u.flash.value = Math.max(0, u.flash.value - dt * 5); drawMask();
      },
      dispose() { api.stop(); scene.remove(model.group, mask); model.free(); mask.geometry.dispose(); mask.material.dispose(); if (marker) marker.close(); marker = opening = null; },
    };
    return api;
  }

  root.LWShield = { create, RULES, busy: false, LeftHand, loadVision };
})(window);
