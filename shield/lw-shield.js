/*
 * Lightwars shield: raise your free hand in front of the rear camera and a medieval shield appears in it,
 * with the flag of Nepal, the player's name and their health. Cracks show how much strength it has left.
 * The right hand holds the phone and fires. Load as a plain <script>. Needs three.js (passed in).
 *
 *   const sh = LWShield.create(THREE, { scene, camera, video, fov, on })
 *       fov  the vertical view angle that matches the un-zoomed camera picture (the game's CONFIG.fov)
 *       on   on(name), optional: 'raise' 'lower' 'block' 'break' 'ready' for sounds and buzzes, 'nohand' when none was found for a while
 *   sh.start()               load hand tracking, once the camera runs. Resolves true if it works.
 *   sh.stop()                stop tracking (leaving the match)
 *   sh.reset()               full strength, lowered (new game)
 *   sh.repair()              full strength at once, also ends the wait after it broke. Does not raise or lower it
 *   sh.update(dt)            every frame, after the camera is placed and before render
 *   sh.setPlayer({name, hp}) what is written on it: the player's name and health, 0..100. Cheap to call every frame
 *   sh.setRival({name, hp, energy, box} | null)
 *                            draw the shield of the person at box (0..1 video coordinates). Call again with each new box
 *   sh.setHeld(bool)         raise it with a button instead. Works at any time, also while tracking runs
 *   sh.stopBolt(pos, dmg)    true if a bolt at this world position was just stopped by the shield
 *   sh.block(from, dmg)      true if the shield covers this world direction (beams, explosions)
 *   sh.absorb(dmg)           PvP, direction unknown: returns the damage that still gets through
 *   sh.setHands(1|2)         2 when other people are in view, so a friend's hand cannot take the only slot
 *   sh.tracking              true while hand tracking runs. Keep the button on screen either way
 *   sh.status                { code, ms, via } code: off loading looking far seen slow failed; ms per look; via GPU or CPU
 *   sh.state                 { up, energy 0..1, broken, box }  up = it blocks right now, and the game locks the gun box = the hand in 0..1 video coordinates, or null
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
    radius: .13,         // metres, for one unit of the model: about 22 cm wide and 27 cm tall
    tooSlow: 80,         // milliseconds per look at which tracking gives up and the button takes over
  };

  // Runs once on an empty picture, so the slow first look happens before the fight.
  function warmUp(marker) { const c = document.createElement('canvas'); c.width = c.height = 64; c.getContext('2d').fillRect(0, 0, 64, 64); try { marker.detectForVideo(c, performance.now()); } catch (e) { console.warn(e); } }

  // Which processor found a hand last time on this phone
  const remembered = () => { try { return localStorage.getItem('lw-hand'); } catch (e) { return null; } };
  const remember = v => { try { localStorage.setItem('lw-hand', v); } catch (e) { /* private browsing */ } };
  const cleanName = s => String(s == null ? '' : s).replace(/[\p{C}<>]/gu, '').trim().slice(0, 14) || 'Player';   // same rule as the friends lobby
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

  async function openLandmarker(hands, delegate) {
    const { vision, fileset } = await loadVision();
    let last;
    for (const modelAssetPath of [BASE + 'hand_landmarker.task', MODEL]) {
      try {
        return await vision.HandLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath, delegate }, runningMode: 'VIDEO', numHands: hands,
          minHandDetectionConfidence: .4, minHandPresenceConfidence: .4, minTrackingConfidence: .4,
        });
      } catch (e) { last = e; }
    }
    throw last;
  }

  /* The picture handed to the tracker, with a grey margin around it. The player's hand is close to the phone and
     often overfills the picture; the margin makes it small enough to be found. While searching, the margins take turns. */
  const MARGINS = [.6, .15, 1.2], FRAME = 512;
  class Frame {
    constructor() { this.canvas = document.createElement('canvas'); this.g = this.canvas.getContext('2d'); }
    draw(video, margin) {
      const vw = video.videoWidth, vh = video.videoHeight, k = FRAME / Math.max(vw, vh), W = Math.round(vw * k), H = Math.round(vh * k), c = this.canvas;
      if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
      const w = W / (1 + margin), h = H / (1 + margin); this.g.fillStyle = '#777'; this.g.fillRect(0, 0, W, H); this.g.drawImage(video, (W - w) / 2, (H - h) / 2, w, h); return c;
    }
  }
  const unframe = (result, margin) => { for (const lm of result.landmarks) for (const p of lm) { p.x = (p.x - .5) * (1 + margin) + .5; p.y = (p.y - .5) * (1 + margin) + .5; } return result; };

  // Palm length in pixels. The longest of several spans, so a tilted or closed hand still measures right.
  function palmSize(lm, w, h) {
    const d = (a, b) => Math.hypot((lm[a].x - lm[b].x) * w, (lm[a].y - lm[b].y) * h);
    return Math.max(d(0, 5), d(0, 9), d(0, 17), d(5, 17) * 1.25);
  }

  /* Finds the player's own hand and holds on through single missing frames. The other hand holds the phone, so any
     hand this close is the shield hand: left or right is only a tie-breaker, because the tracker mixes them up on
     fists and half-hidden hands. */
  class ShieldHand {
    constructor() { this.clear(); }
    clear() { this.looks = 0; this.lm = null; this.world = null; this.palm = 0; this.up = false; this.age = 9; this.far = false; }
    see(result, w, h) {
      let best = null, bestScore = 0; this.far = false;
      result.landmarks.forEach((lm, i) => {
        const palm = palmSize(lm, w, h); if (palm < RULES.nearHand * Math.max(w, h)) { this.far = true; return; }
        const c = result.handedness[i][0], near = this.lm && Math.hypot((lm[9].x - this.lm[9].x) * w, (lm[9].y - this.lm[9].y) * h) < palm * 1.5;
        const score = (c.categoryName === 'Left' ? c.score : 1 - c.score) + (near ? .6 : 0) + palm / Math.max(w, h);
        if (!best || score > bestScore) { best = { lm, palm, world: result.worldLandmarks[i] }; bestScore = score; }
      });
      if (!best) return false;
      this.up = ++this.looks > 1; this.age = 0;              // two looks in a row, so a flicker does not raise it
      this.lm = best.lm; this.world = best.world; this.palm = best.palm; return true;
    }
    // Kept short: the shield locks the gun.
    tick(dt, every) { const keep = Math.max(.18, every * 1.6); this.age += dt; if (this.age > keep) { this.up = false; this.looks = 0; this.lm = null; } }
  }

  /* ---------- The shield model: a medieval heater shield, oak and steel, carrying the flag of Nepal ---------- */

  // Outline in the shield's own units: half-width at height y. Straight sides, then two arcs to the point.
  const TOP = .92, TIP = -1.1, HALF = .8;
  const halfWidth = y => y > .15 ? HALF : Math.max(0, -.5766 + Math.sqrt(Math.max(0, 1.895 - (y - .15) * (y - .15))));
  const bend = x => .22 * x * x - .12;                       // bulges away from whoever carries it
  const PIC = { w: 1024, h: 1280, x0: -.86, x1: .86, y0: -1.17, y1: .98 };   // what part of that space the painting covers
  const px = x => (x - PIC.x0) / (PIC.x1 - PIC.x0) * PIC.w, py = y => (PIC.y1 - y) / (PIC.y1 - PIC.y0) * PIC.h;

  /* The flag, drawn by the construction in the Constitution of Nepal (Schedule 1). Unit: a third of the base line.
     (x, y) is the lower left corner of the crimson field, u the length of one unit in pixels. */
  function drawFlag(g, x, y, u) {
    const X = a => x + a * u, Y = b => y - b * u, line = pts => { g.beginPath(); pts.forEach(([a, b], i) => i ? g.lineTo(X(a), Y(b)) : g.moveTo(X(a), Y(b))); g.closePath(); };
    const e = 3 - 3 / Math.SQRT2, F = 3 / Math.SQRT2, H = .75;                              // E = (e, F), G = (3, F)
    const L = (4 + F) / 2, M = L + H / 3 * (F - L), MN = (H + M - 3) / Math.SQRT2, N = M - MN; // centres on the line HI
    const LN = L - N, MQ = Math.sqrt(LN * LN - (L - M) * (L - M));
    const a = MN * MN / (2 * LN), T = N + a, TS = Math.sqrt(MN * MN - a * a), TM = M - T, W = F / 2, border = T - N;
    const field = [[0, 0], [3, 0], [e, F], [3, F], [0, 4]];
    g.save(); g.lineJoin = 'miter'; g.miterLimit = 20;
    line(field); g.strokeStyle = '#003893'; g.lineWidth = border * 2 * u; g.stroke(); g.fillStyle = '#dc143c'; g.fill();
    g.fillStyle = '#fff';
    const star = (cy, inner, outer, n, first, from, to) => { g.beginPath(); for (let i = from; i <= to; i++) { const t = first + i * Math.PI / n, r = i % 2 ? inner : outer; g[i === from ? 'moveTo' : 'lineTo'](X(H + Math.cos(t) * r), Y(cy + Math.sin(t) * r)); } g.closePath(); g.fill(); };
    // Moon: the crescent between two circles, and eight rays rising from it
    g.beginPath(); g.arc(X(H), Y(M), MQ * u, 0, Math.PI); g.arc(X(H), Y(L), LN * u, Math.PI - Math.asin((L - M) / LN), Math.asin((L - M) / LN), true); g.closePath(); g.fill();
    star(T, TM, TS, 16, Math.PI / 16, -1, 15);
    g.beginPath(); g.arc(X(H), Y(T), TM * u, 0, 7); g.fill();
    star(W, MN, LN, 12, Math.PI / 2, 0, 24);                                                // sun, twelve rays
    g.restore();
  }

  function rng(seed) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  // Oak boards under worn cream paint, with the flag painted on. Drawn once.
  function paintFace() {
    const c = document.createElement('canvas'); c.width = PIC.w; c.height = PIC.h; const g = c.getContext('2d'), r = rng(7), boards = 6, bw = PIC.w / boards;
    for (let i = 0; i < boards; i++) {
      const k = .82 + r() * .3; g.fillStyle = `rgb(${120 * k | 0},${80 * k | 0},${46 * k | 0})`; g.fillRect(i * bw, 0, bw + 1, PIC.h);
      for (let j = 0; j < 46; j++) { const x = (i + r()) * bw, s = 3 + r() * 9; g.strokeStyle = r() < .7 ? `rgba(46,26,12,${.1 + r() * .25})` : `rgba(214,164,104,${r() * .2})`; g.lineWidth = .6 + r() * 2; g.beginPath(); g.moveTo(x, 0); for (let y = 0; y <= PIC.h; y += 64) g.lineTo(x + Math.sin(y * .006 + j) * s, y); g.stroke(); }
    }
    // Paint on its own layer, so wear can take it off again
    const p = document.createElement('canvas'); p.width = c.width; p.height = c.height; const q = p.getContext('2d');
    q.fillStyle = '#e4dac0'; q.fillRect(0, 0, p.width, p.height);
    const u = (py(-.6) - py(.42)) / 4.3; drawFlag(q, px(-.36), py(-.6), u);
    q.globalCompositeOperation = 'destination-out';
    for (let i = 1; i < boards; i++) for (let y = 0; y < PIC.h; y += 9) { q.globalAlpha = .35 + r() * .5; q.fillRect(i * bw - 1 - r() * 2.5, y, 2 + r() * 4, 10); }
    for (let i = 0; i < 300; i++) { q.globalAlpha = .12 + r() * .4; const x = r() * PIC.w, y = r() * PIC.h; q.fillRect(x, y, .8 + r() * 1.8, 12 + r() * 90); }
    for (let i = 0; i < 20; i++) { const x = r() * PIC.w, y = r() * PIC.h, l = 25 + r() * 85, t = -.9 + r() * .7; q.globalAlpha = .75; q.beginPath(); q.moveTo(x, y); q.lineTo(x + Math.cos(t) * l, y + Math.sin(t) * l); q.lineTo(x + Math.cos(t) * l * .5 + 3, y + Math.sin(t) * l * .5 + 4); q.fill(); }
    g.drawImage(p, 0, 0);
    const d = g.createRadialGradient(PIC.w * .46, PIC.h * .4, PIC.w * .25, PIC.w * .5, PIC.h * .46, PIC.w * .82); d.addColorStop(0, '#0000'); d.addColorStop(1, '#1a0e06b0'); g.fillStyle = d; g.fillRect(0, 0, PIC.w, PIC.h);
    return c;
  }

  // The steel plate across the top: name above, health below. Redrawn only when one of them changes.
  const PLATE = { x: .7, y0: .47, y1: .85 };
  function drawPlate(c, name, hp) {
    const g = c.getContext('2d'), W = c.width, H = c.height, k = Math.min(1, Math.max(0, hp / 100)), low = hp <= 30, font = '"Saira Extra Condensed","Arial Narrow",Impact,"Noto Sans Devanagari",sans-serif';
    const s = g.createLinearGradient(0, 0, 0, H); s.addColorStop(0, '#3b4146'); s.addColorStop(.5, '#22272b'); s.addColorStop(1, '#15191c'); g.fillStyle = s; g.fillRect(0, 0, W, H);
    g.strokeStyle = '#8d979d'; g.lineWidth = 8; g.strokeRect(4, 4, W - 8, H - 8);
    g.textBaseline = 'middle'; g.textAlign = 'center'; g.fillStyle = '#fff'; let size = 128; do g.font = `800 ${size}px ${font}`; while (g.measureText(name).width > W - 70 && (size -= 6) > 40);
    g.fillText(name, W / 2, H * .3);
    const x = 34, y = H * .57, w = W - 68, h = H * .32; g.fillStyle = '#050708'; g.fillRect(x, y, w, h); g.fillStyle = low ? '#e01f3d' : '#2f9e44'; g.fillRect(x + 5, y + 5, (w - 10) * k, h - 10);
    g.fillStyle = '#fff'; g.font = `800 ${h * .86 | 0}px ${font}`; g.lineWidth = 8; g.lineJoin = 'round'; g.strokeStyle = '#000b'; const t = 'HP ' + Math.max(0, Math.ceil(hp)); g.strokeText(t, W / 2, y + h * .54); g.fillText(t, W / 2, y + h * .54);
  }

  const LIGHT = `vec3 light(vec3 m, float gloss){ float d = .5 + .5 * max(0., dot(m, normalize(vec3(.3, .8, .55)))) + .12 * max(0., dot(m, normalize(vec3(-.7, -.1, .5)))); float s = pow(max(0., dot(m, normalize(vec3(.2, .55, .8)))), 30.) * gloss; return vec3(d, s, 0.); }`;
  // Everything thins out close to the crosshair, so a raised shield never quite hides what is coming.
  const PEEK = `uniform vec3 sight; float peek(){ return sight.z <= 0. ? 1. : mix(.42, 1., smoothstep(sight.z * .7, sight.z * 1.3, distance(gl_FragCoord.xy, sight.xy))); }`;
  const FACE_V = `varying vec2 p; varying vec3 n; void main(){ p = position.xy; n = normalMatrix * normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
  const FACE_F = `precision highp float; varying vec2 p; varying vec3 n; uniform sampler2D face, plate; uniform float t, open, energy, broken, flash; uniform vec3 color; uniform vec3 hits[4]; ${PEEK} ${LIGHT}
    vec2 h2(vec2 q){ return fract(sin(vec2(dot(q, vec2(127.1, 311.7)), dot(q, vec2(269.5, 183.3)))) * 43758.5); }
    // distance to the border between two random cells: the crack lines
    float crack(vec2 q){ vec2 i = floor(q), f = fract(q), mg, mr; float md = 9.; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), r = g + h2(i + g) - f; float d = dot(r, r); if (d < md) { md = d; mr = r; mg = g; } }
      md = 9.; for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { vec2 g = mg + vec2(x, y), r = g + h2(i + g) - f; if (dot(mr - r, mr - r) > .00001) md = min(md, dot(.5 * (mr + r), normalize(r - mr))); } return md; }
    void main(){
      vec2 uv = vec2((p.x - (${PIC.x0})) / ${(PIC.x1 - PIC.x0).toFixed(3)}, (p.y - (${PIC.y0})) / ${(PIC.y1 - PIC.y0).toFixed(3)}); vec3 m = normalize(n); if (!gl_FrontFacing) m = -m;
      vec3 c = texture2D(face, uv).rgb, l = light(m, .12); c = c * l.x + l.y;
      // cracks start at the edges and reach the middle as strength drops
      float wear = 1. - energy, grow = smoothstep(1.25 - wear * 1.35, 1.45 - wear * 1.35, length(p * vec2(1.1, .85)) + .25 * h2(floor(p * 3.)).x);
      vec2 rough = vec2(sin(p.y * 23. + sin(p.x * 31.)), sin(p.x * 27. + sin(p.y * 37.) * 1.3)) * .07 + vec2(sin(p.y * 71.), sin(p.x * 83.)) * .018;
      float k = crack(p * vec2(3.4, 2.1) + rough), line = 1. - smoothstep(.006, .034 * grow + .008, k);
      c = mix(c, vec3(.05, .03, .02), line * grow * .95);
      c += vec3(1., .5, .16) * (1. - smoothstep(0., .014, k)) * grow * (.6 + .25 * sin(t * 5.)) * (1. - broken);
      vec2 q = (p - vec2(${-PLATE.x}, ${PLATE.y0})) / vec2(${2 * PLATE.x}, ${(PLATE.y1 - PLATE.y0).toFixed(3)}); bool on = q.x > 0. && q.x < 1. && q.y > 0. && q.y < 1.;
      if (on) c = texture2D(plate, q).rgb * (.8 + .3 * l.x) + l.y * .5;
      for (int i = 0; i < 4; i++) { float a = t - hits[i].z; if (a < .5) { float d = distance(p, hits[i].xy); c += (color * exp(-pow((d - a * 2.6) * 8., 2.)) + vec3(1., .85, .6) * exp(-d * d * 60.) * 1.6) * (1. - a / .5) * (on ? .35 : 1.); } }
      c += color * flash * .08; if (broken > .5 && !on) c = mix(vec3(dot(c, vec3(.33))), c, .3) * .5;
      float a = open * peek() * (broken > .5 ? (on ? .85 : .34) : 1.); gl_FragColor = vec4(c, a);
    }`;
  const STEEL_V = `varying vec3 n; varying vec3 o; void main(){ n = normalize(normalMatrix * normal); o = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
  const STEEL_F = `precision highp float; varying vec3 n, o; uniform float t, open, energy, broken, flash; uniform vec3 color; ${PEEK} ${LIGHT}
    void main(){ vec3 m = normalize(n); float sky = smoothstep(-.25, .35, m.y + m.x * .25), band = smoothstep(.1, .0, abs(m.y - .1)) * .25; float grit = fract(sin(dot(floor(o.xy * 90.), vec2(12.9, 78.2))) * 43758.5);
      vec3 l = light(m, .9), c = mix(vec3(.2, .21, .23), vec3(.74, .77, .8), sky) * (.75 + .35 * l.x) - band + l.y; c *= .95 + .07 * grit;
      c += color * (.02 + flash * .5) * energy * (1. - broken); if (broken > .5) c *= .45;
      gl_FragColor = vec4(c, open * peek() * (broken > .5 ? .5 : 1.)); }`;

  let faceArt = null;   // one painting for every shield on screen
  // mine: seen from behind, by the player who holds it. Otherwise seen from the front, on a rival.
  function buildModel(THREE, colors, mine) {
    const curve = x => mine ? bend(x) : -bend(x);
    const group = new THREE.Group(), body = new THREE.Group(); group.add(body); group.visible = false;
    const canvas = document.createElement('canvas'); canvas.width = 1024; canvas.height = 278;
    faceArt = faceArt || paintFace(); const face = new THREE.CanvasTexture(faceArt), plate = new THREE.CanvasTexture(canvas); face.anisotropy = plate.anisotropy = 4;
    const u = { t: { value: 0 }, open: { value: 0 }, energy: { value: 1 }, broken: { value: 0 }, flash: { value: 0 }, color: { value: new THREE.Color().setHex(colors.you, THREE.LinearSRGBColorSpace) }, sight: { value: new THREE.Vector3() }, face: { value: face }, plate: { value: plate }, hits: { value: [0, 1, 2, 3].map(() => new THREE.Vector3(0, 0, -9)) } };

    // Boards: a grid squeezed into the outline, then bent
    const ROWS = 40, COLS = 14, pos = [], index = [];
    for (let i = 0; i <= ROWS; i++) { const y = TOP + (TIP - TOP) * i / ROWS, w = halfWidth(y); for (let j = 0; j <= COLS; j++) { const x = (j / COLS * 2 - 1) * w; pos.push(x, y, curve(x)); if (i < ROWS && j < COLS) { const a = i * (COLS + 1) + j, b = a + COLS + 1; index.push(a, b, a + 1, b, b + 1, a + 1); } } }
    const boards = new THREE.BufferGeometry(); boards.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); boards.setIndex(index); boards.computeVertexNormals();
    const mat = (vertexShader, fragmentShader, side) => new THREE.ShaderMaterial({ uniforms: u, vertexShader, fragmentShader, transparent: true, side });
    const faceMesh = new THREE.Mesh(boards, mat(FACE_V, FACE_F, THREE.DoubleSide)); faceMesh.renderOrder = 5;
    if (mine) { const size = new THREE.Vector2(); faceMesh.onBeforeRender = renderer => { renderer.getDrawingBufferSize(size); u.sight.value.set(size.x / 2, size.y / 2, 42 * size.y / innerHeight); }; }

    // Steel rim and rivets
    const edge = [], P = (x, y) => new THREE.Vector3(x, y, curve(x) + .005);
    for (let x = -HALF; x < HALF - .01; x += .1) edge.push(P(x, TOP)); for (let y = TOP; y > TIP; y -= .08) edge.push(P(halfWidth(y), y)); edge.push(P(0, TIP));
    for (let y = TIP + (TOP - TIP) % .08; y < TOP - .01; y += .08) edge.push(P(-halfWidth(y), y));
    const rim = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge, true, 'catmullrom', .1), 150, .05, 8, true);
    const steel = mat(STEEL_V, STEEL_F, THREE.FrontSide), rimMesh = new THREE.Mesh(rim, steel); rimMesh.renderOrder = 6;
    const studs = []; for (const x of [-.62, -.31, 0, .31, .62]) studs.push([x, TOP - .005]); for (const y of [.62, .3, -.02, -.34, -.64, -.88]) for (const s of [-1, 1]) studs.push([s * (halfWidth(y) + .002), y]);
    const stud = new THREE.SphereGeometry(1, 10, 6).toNonIndexed(), n = stud.attributes.position.count, sp = new Float32Array(n * 3 * studs.length), sn = new Float32Array(sp.length);
    studs.forEach(([x, y], i) => { for (let k = 0; k < n; k++) { const a = stud.attributes.position, o = (i * n + k) * 3; sp.set([x + a.getX(k) * .034, y + a.getY(k) * .034, curve(x) + .05 + a.getZ(k) * .024], o); sn.set([a.getX(k), a.getY(k), a.getZ(k)], o); } });
    const rivets = new THREE.BufferGeometry(); rivets.setAttribute('position', new THREE.BufferAttribute(sp, 3)); rivets.setAttribute('normal', new THREE.BufferAttribute(sn, 3));
    const rivetMesh = new THREE.Mesh(rivets, steel); rivetMesh.renderOrder = 7; body.add(faceMesh, rimMesh, rivetMesh);

    let shown = '';
    return {
      group, body, u,
      label(name, hp) { const key = name + '|' + Math.ceil(hp); if (key === shown) return; shown = key; drawPlate(canvas, name, hp); plate.needsUpdate = true; },
      relabel() { shown = ''; },
      free() { for (const m of [faceMesh, rimMesh, rivetMesh]) { m.geometry.dispose(); m.material.dispose(); } face.dispose(); plate.dispose(); },
    };
  }

  /* ---------- Putting it together ---------- */

  function create(THREE, opt) {
    const { scene, camera, video } = opt, fov = () => opt.fov || 62, say = n => { try { opt.on && opt.on(n); } catch (e) { console.warn(e); } };
    const colors = Object.assign({ you: 0xd2ff3c }, opt.colors);
    const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), hand = new ShieldHand(), frame = new Frame(), model = buildModel(THREE, colors, true);
    scene.add(model.group);

    let marker = null, running = false, hands = 1, wait = 0, every = .1, cost = 12, lastStamp = 0, held = false;
    const trackers = {}, bad = {};                             // trackers by processor, and why one cannot be used
    let known = remembered(), via = known || 'GPU', problem = '', turn = 0, margin = MARGINS[0], searching = 0, since = 0, everSeen = false, told = false;
    let strength = RULES.strength, idle = 9, broken = 0, open = 0, up = false, clock = 0, hitN = 0;
    const pose = { p: V(-.07, -.1, -.5), q: new THREE.Quaternion(), r: RULES.radius, set: false };   // in camera space
    const goal = { p: V(), q: new THREE.Quaternion(), r: RULES.radius };
    let me = { name: 'Player', hp: 100 }, rival = null;
    if (document.fonts) document.fonts.load('800 100px "Saira Extra Condensed"').then(() => { model.relabel(); if (rival) rival.model.relabel(); }).catch(() => {});
    const state = { up: false, energy: 1, broken: false, box: null };
    const a = V(), b = V(), c = V(), m4 = new THREE.Matrix4(), qa = new THREE.Quaternion(), Y = V(0, 1, 0);

    // Video picture (object-fit: cover) to a point in camera space at this depth. The game's zoom scales both alike.
    function place(x, y, depth, out) {
      const W = innerWidth, H = innerHeight, vw = video.videoWidth, vh = video.videoHeight, s = Math.max(W / vw, H / vh), k = 2 * Math.tan(fov() * Math.PI / 360) * depth / H;
      return out.set((x - .5) * vw * s * k, (.5 - y) * vh * s * k, -depth);
    }

    function look() {
      if (!running || !marker || !video || video.readyState < 2 || !video.videoWidth) return;
      const t0 = performance.now(), stamp = lastStamp = Math.max(lastStamp + 1, t0), vw = video.videoWidth, vh = video.videoHeight;
      if (!hand.lm) margin = MARGINS[turn++ % MARGINS.length];
      let found; root.LWShield.busy = true;
      try { found = hand.see(unframe(marker.detectForVideo(frame.draw(video, margin), stamp), margin), vw, vh); } catch (e) { console.warn('Shield tracking stopped', e); drop('failed'); return; } finally { root.LWShield.busy = false; }
      cost += (performance.now() - t0 - cost) * .2;
      // At most a quarter of the phone's time, and slower while there is no hand to follow.
      wait = every = clamp(cost * 4, hand.lm ? 45 : 80, 300) / 1000;
      if (found) { if (!everSeen && hand.up) { everSeen = true; known = via; remember(via); } if (hand.up) follow(); }
      if (cost > RULES.tooSlow) { console.warn('Hand tracking is slow on ' + via + ': ' + Math.round(cost) + ' ms'); drop('slow'); }
    }

    // Some phones run the tracker on the graphics chip without any error but never find a hand. So until a hand has been
    // found once on this phone, the two processors take turns. The one that finds it is remembered.
    const other = () => via === 'GPU' ? 'CPU' : 'GPU';
    function use(v) { via = v; marker = null; cost = 12; since = 0; hand.clear(); state.box = null; return ready(); }
    function drop(why) { bad[via] = why; const t = trackers[via]; delete trackers[via]; if (t) t.then(m => m.close()).catch(() => {}); marker = null; hand.clear(); state.box = null; if (known === via) known = null; return bad[other()] ? giveUp(why) : use(other()); }
    function giveUp(why) { running = false; problem = why; }
    async function ready() {
      const mine = via;
      try {
        const m = await (trackers[mine] = trackers[mine] || openLandmarker(hands, mine).then(m => { warmUp(m); return m; }));
        if (mine === via && !bad[mine]) { lastStamp = performance.now(); marker = m; }
      } catch (e) { console.warn('Hand tracking is not available on ' + mine, e); if (mine === via && !bad[mine]) return drop('failed'); }
    }

    function follow() {
      const lm = hand.lm, w = hand.world, vw = video.videoWidth, vh = video.videoHeight, s = Math.max(innerWidth / vw, innerHeight / vh);
      const depth = clamp(RULES.palm * innerHeight / (2 * Math.tan(fov() * Math.PI / 360) * hand.palm * s), .46, .85), halfH = Math.tan(fov() * Math.PI / 360) * depth, halfW = halfH * innerWidth / innerHeight;
      place((lm[0].x + lm[5].x + lm[9].x + lm[17].x) / 4, (lm[0].y + lm[5].y + lm[9].y + lm[17].y) / 4, depth, goal.p);
      goal.p.x = clamp(goal.p.x, -halfW * .5, halfW * .5); goal.p.y = clamp(goal.p.y, -halfH * .5, halfH * .3);   // a close hand can be centred outside the screen
      // Tilt with the palm, but never far from upright and facing the player, so the name and health stay readable.
      const at = i => V(w[i].x, -w[i].y, -w[i].z), wrist = at(0), n = at(5).sub(wrist).cross(at(17).sub(wrist)).normalize(); if (n.z < 0) n.negate();
      n.multiplyScalar(.45).add(V(0, 0, 1)).normalize();
      const dir = V((lm[9].x - lm[0].x) * vw, -(lm[9].y - lm[0].y) * vh, 0); const lean = clamp(Math.atan2(dir.x, dir.y) * .6, -.3, .3); dir.set(Math.sin(lean), Math.cos(lean), 0);
      const x = dir.cross(n).normalize(), y = n.clone().cross(x).normalize(); goal.q.setFromRotationMatrix(m4.makeBasis(x, y, n));
      let x0 = 1, y0 = 1, x1 = 0, y1 = 0; for (const p of lm) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
      state.box = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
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

    // A rival's shield, on their left arm, where the person detector last saw them
    function drawRival(dt) {
      const v = rival; if (!v) return; v.age += dt; v.open = clamp(v.open + (v.want && v.age < .4 ? dt / .2 : -dt / .25), 0, 1);
      const g = v.model.group, u = v.model.u; g.visible = v.open > 0 && !!video.videoWidth; if (!g.visible) return;
      const depth = 3, x = v.box.x + v.box.w * .7, y = v.box.y + v.box.h * .4; place(x, y, depth, a); place(x, y + v.box.h * .2, depth, b); const size = Math.max(.05, a.distanceTo(b));   // two units tall: 40% of the person
      if (v.fresh) { v.at.copy(a); v.size = size; v.fresh = false; } else { const k = 1 - Math.exp(-dt * 14); v.at.lerp(a, k); v.size += (size - v.size) * k; }
      g.position.copy(v.at); camera.localToWorld(g.position); g.quaternion.copy(camera.quaternion); g.scale.setScalar(v.size);
      u.t.value = clock; u.open.value = v.open; u.energy.value = v.energy; u.flash.value = Math.max(0, u.flash.value - dt * 5); v.model.label(v.name, v.hp);
    }

    const api = {
      state,
      get tracking() { return running && !!marker; },
      get cost() { return cost; },
      get status() {
        const code = problem || (!running ? 'off' : !marker ? 'loading' : hand.up ? 'seen' : hand.far ? 'far' : 'looking');
        return { code, ms: Math.round(cost), via };
      },
      async start() {
        if (!video) return false; running = true; problem = ''; searching = since = 0; everSeen = told = false;
        for (const v in bad) if (bad[v] === 'failed') delete bad[v];         // perhaps the connection is back
        if (bad.GPU && bad.CPU) { giveUp(bad[via]); return false; }
        await (bad[via] ? use(other()) : ready()); return api.tracking;
      },
      stop() { running = held = false; hand.clear(); state.box = null; },
      reset() { strength = RULES.strength; broken = 0; idle = 9; open = 0; up = held = false; hand.clear(); model.group.visible = false; api.setRival(null); Object.assign(state, { up: false, energy: 1, broken: false, box: null }); },
      repair() { strength = RULES.strength; state.energy = 1; if (broken > 0) { broken = 0; state.broken = false; say('ready'); } },
      setPlayer(p) { if (p.name !== undefined) me.name = cleanName(p.name); if (p.hp !== undefined) me.hp = p.hp; },
      setRival(p) {
        if (!p || !p.box) { if (rival) rival.want = false; return; }
        if (!rival) { rival = { model: buildModel(THREE, Object.assign({}, colors, { you: 0xff4260 }), false), open: 0, at: V(), size: 1 }; scene.add(rival.model.group); }
        if (p.energy < rival.energy - .01) rival.model.u.flash.value = 1;
        rival.fresh = rival.fresh || rival.open === 0 || p.name !== rival.name; Object.assign(rival, { want: true, age: 0, name: cleanName(p.name), hp: p.hp, energy: p.energy === undefined ? 1 : p.energy, box: p.box });
      },
      setHeld(v) { held = !!v; },
      setHands(n) { hands = n; for (const v in trackers) trackers[v].then(m => m.setOptions({ numHands: n })).catch(e => console.warn(e)); },
      covers(from) { return state.up && covered(from); },
      stopBolt(pos, dmg) { return state.up && pos.distanceTo(camera.position) < RULES.reach && covered(pos) && take(pos, dmg); },
      block(from, dmg) { return state.up && covered(from) && take(from, dmg); },
      absorb(dmg) { if (!state.up) return dmg; const left = Math.max(0, dmg - strength); take(null, dmg); return left; },
      update(dt) {
        clock += dt; hand.tick(dt, every); if ((wait -= dt) <= 0) look();
if (running && marker && !everSeen && !held) {
          searching += dt; since += dt; if (searching > 9 && !told) { told = true; say('nohand'); }
          if (!known && since > 5 && !bad[other()]) use(other());
        }
        idle += dt; if (broken > 0) { if ((broken -= dt) <= 0) { broken = 0; strength = RULES.strength / 2; say('ready'); } } else if (idle > RULES.refillWait) strength = Math.min(RULES.strength, strength + RULES.refill * dt);
        const want = held || hand.up; if (want !== up) { up = want; if (!broken) say(up ? 'raise' : 'lower'); }
        open = clamp(open + (up ? dt / .28 : -dt / .16), 0, 1);

        if (held && !hand.up) {   // no camera: a steady left-hand hold, bobbing a little, inside any screen shape
          const half = Math.tan(fov() * Math.PI / 360) * .55; goal.p.set(-Math.min(.13, half * camera.aspect * .42), -.115 + Math.sin(clock * 1.7) * .004, -.55); goal.q.setFromAxisAngle(Y, .22);
        }
        if (open === 0 || !pose.set) { pose.p.copy(goal.p); pose.q.copy(goal.q); pose.set = up; } else { pose.p.lerp(goal.p, 1 - Math.exp(-dt * 20)); pose.q.slerp(goal.q, 1 - Math.exp(-dt * 12)); }

        state.broken = broken > 0; state.up = up && !broken && open > .5; state.energy = strength / RULES.strength;
        const g = model.group, u = model.u; g.visible = open > 0; camera.updateMatrixWorld();
        drawRival(dt);
        if (g.visible) {
          model.label(me.name, me.hp);
          a.copy(pose.p); camera.localToWorld(a); g.position.copy(a); g.quaternion.copy(camera.quaternion).multiply(pose.q);
          const ease = 1 - Math.pow(1 - open, 3); g.scale.setScalar(pose.r * (.55 + .45 * ease) * (1 + u.flash.value * .05));
          u.t.value = clock; u.open.value = open; u.energy.value = broken ? .15 * (1 - broken / RULES.brokenFor) : state.energy; u.broken.value = broken ? 1 : 0;
        }
        u.flash.value = Math.max(0, u.flash.value - dt * 5);
      },
      dispose() { api.stop(); scene.remove(model.group); model.free(); if (rival) { scene.remove(rival.model.group); rival.model.free(); rival = null; } for (const v in trackers) trackers[v].then(m => m.close()).catch(() => {}); marker = null; },
    };
    return api;
  }

  root.LWShield = { create, RULES, busy: false, ShieldHand, loadVision };
})(window);
