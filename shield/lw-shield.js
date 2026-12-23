/*
 * Lightwars shield: raise your free hand in front of the rear camera and a medieval shield appears in it,
 * with the flag of Nepal, the player's name and their health on the front. The player looks at the inside of it:
 * oak, leather straps, their gloved arm and a small health plate. Cracks show how much strength it has left.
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
    cover: .9,           // radians around the shield's centre that count as covered
    reach: .8,           // metres from the eye at which bolts are stopped
    nearHand: .065,      // smallest palm, as a share of the picture's long side. Smaller = someone else's hand
    palm: .095,          // metres, wrist to knuckles
    radius: .22,         // metres, for one unit of the model. Held this close it hides the player's view of their lower half
    body: { top: .15, bottom: .65, side: .03 },   // what it covers on a rival, in body heights from the head down: shoulders to mid thigh. The friend match host blocks the same part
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

  // Oak boards with grain, knots and seams. Each seam and split has a dark side and a lit side, so it reads as depth.
  function paintBoards(g, r, boards, tone) {
    const bw = PIC.w / boards, H = PIC.h;
    for (let i = 0; i < boards; i++) {
      const k = tone * (.84 + r() * .3), x0 = i * bw, knot = { x: x0 + bw * (.25 + r() * .5), y: r() * H, s: 10 + r() * 16 }; g.save(); g.beginPath(); g.rect(x0, 0, bw + 1, H); g.clip();
      g.fillStyle = `rgb(${132 * k | 0},${88 * k | 0},${50 * k | 0})`; g.fillRect(x0, 0, bw + 1, H);
      for (let j = 0; j < 90; j++) {
        const x = x0 + r() * bw, s = 2 + r() * 8, dark = r() < .68; g.strokeStyle = dark ? `rgba(40,21,9,${.08 + r() * .26})` : `rgba(226,176,114,${.04 + r() * .16})`; g.lineWidth = .5 + r() * 2.2; g.beginPath();
        for (let y = 0; y <= H; y += 24) { const d = (y - knot.y) / (knot.s * 3.2), away = Math.sign(x - knot.x || 1) * knot.s * Math.exp(-d * d) * Math.exp(-Math.abs(x - knot.x) / 34); g[y ? 'lineTo' : 'moveTo'](x + Math.sin(y * .005 + i * 3 + j * .05) * s + away, y); }
        g.stroke();
      }
      for (let q = 5; q > 0; q--) { g.fillStyle = `rgba(${38 + q * 9},${20 + q * 6},${9 + q * 3},.5)`; g.beginPath(); g.ellipse(knot.x, knot.y, knot.s * q * .17, knot.s * q * .27, 0, 0, 7); g.fill(); }
      const e = g.createLinearGradient(x0, 0, x0 + bw, 0); e.addColorStop(0, '#ffe0b040'); e.addColorStop(.06, '#0000'); e.addColorStop(.86, '#0000'); e.addColorStop(1, '#180b0380'); g.fillStyle = e; g.fillRect(x0, 0, bw, H);
      g.restore();
    }
    for (let i = 1; i < boards; i++) { g.fillStyle = '#0d0603'; g.fillRect(i * bw - 2.5, 0, 4.5, H); g.fillStyle = '#ecc08a50'; g.fillRect(i * bw + 2, 0, 2, H); }
    for (let i = 0; i < 16; i++) { const x = r() * PIC.w, y = r() * H, l = 40 + r() * 150, b = (r() - .5) * 8; for (const [o, c, w] of [[1.6, '#f0c89038', 1.4], [0, '#160a04c0', 1.8]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(x + o, y); g.quadraticCurveTo(x + b + o, y + l / 2, x + o, y + l); g.stroke(); } }
  }
  const canvasFor = () => { const c = document.createElement('canvas'); c.width = PIC.w; c.height = PIC.h; return c; };
  // Dirt and shade gathering towards the rim
  function grime(g, amount) { const d = g.createRadialGradient(PIC.w * .48, PIC.h * .4, PIC.w * .2, PIC.w * .5, PIC.h * .45, PIC.w * .78); d.addColorStop(0, '#0000'); d.addColorStop(1, `rgba(20,10,4,${amount})`); g.fillStyle = d; g.fillRect(0, 0, PIC.w, PIC.h); }

  // The front: worn cream paint with the flag, over oak. Drawn once.
  function paintFace() {
    const c = canvasFor(), g = c.getContext('2d'), r = rng(7), boards = 6, bw = PIC.w / boards; paintBoards(g, r, boards, .95);
    // Paint on its own layer, so wear can take it off again
    const p = canvasFor(), q = p.getContext('2d');
    q.fillStyle = '#dfd3b4'; q.fillRect(0, 0, p.width, p.height);
    for (let i = 0; i < 260; i++) { q.fillStyle = r() < .5 ? '#fff6dc12' : '#6b4c2612'; q.beginPath(); q.ellipse(r() * PIC.w, r() * PIC.h, 20 + r() * 80, 30 + r() * 120, 0, 0, 7); q.fill(); }
    const u = (py(-.6) - py(.42)) / 4.3; drawFlag(q, px(-.36), py(-.6), u);
    q.globalCompositeOperation = 'destination-out';
    for (let i = 1; i < boards; i++) for (let y = 0; y < PIC.h; y += 9) { q.globalAlpha = .35 + r() * .6; q.fillRect(i * bw - 1.5 - r() * 3, y, 3 + r() * 5, 10); }
    for (let i = 0; i < 420; i++) { q.globalAlpha = .1 + r() * .4; q.fillRect(r() * PIC.w, r() * PIC.h, .8 + r() * 1.8, 12 + r() * 90); }
    // chips, most of them near the edge where blows land
    for (let i = 0; i < 90; i++) { const t = r() * 7, d = .55 + r() * .5, x = px(Math.cos(t) * .8 * d), y = py(Math.sin(t) * 1 * d - .08), s = 2 + r() * 9; q.globalAlpha = .9; q.beginPath(); for (let k = 0; k < 7; k++) q.lineTo(x + Math.cos(k * .9) * s * (.4 + r()), y + Math.sin(k * .9) * s * (.5 + r() * 1.3)); q.fill(); }
    q.globalCompositeOperation = 'source-over'; q.globalAlpha = 1;
    g.save(); g.shadowColor = '#000a'; g.shadowBlur = 3; g.shadowOffsetX = 1.5; g.shadowOffsetY = 2; g.drawImage(p, 0, 0); g.restore();
    // sword cuts: a dark groove with a lit lip
    for (let i = 0; i < 11; i++) { const x = PIC.w * (.1 + r() * .8), y = PIC.h * (.24 + r() * .6), l = 25 + r() * r() * 130, t = -1.3 + r() * 1.7, dx = Math.cos(t) * l, dy = Math.sin(t) * l; for (const [o, col, w] of [[2.5, '#fff2d480', 2], [0, '#4a2b15', 4]]) { g.fillStyle = col; g.beginPath(); g.moveTo(x, y + o); g.quadraticCurveTo(x + dx / 2 + w, y + dy / 2 + w + o, x + dx, y + dy + o); g.quadraticCurveTo(x + dx / 2 - w * .4, y + dy / 2 - w * .4 + o, x, y + o); g.fill(); } }
    grime(g, .72); return c;
  }

  // Where the arm lies on the inside, in the shield's units: its angle, the middle of the fist, and its size
  const ARM = { t: .47, size: .74, fist: [.2, .1] }, along = (d, up = 0) => [ARM.fist[0] + Math.cos(ARM.t) * d - Math.sin(ARM.t) * up, ARM.fist[1] + Math.sin(ARM.t) * d + Math.cos(ARM.t) * up];
  // The inside: bare oak, a stitched leather pad for the arm, and the shadows the arm and straps throw. Drawn once.
  function paintInside() {
    const c = canvasFor(), g = c.getContext('2d'), r = rng(23); paintBoards(g, r, 6, .86);
    const k = PIC.w / (PIC.x1 - PIC.x0) * ARM.size; g.save(); g.translate(px(ARM.fist[0]), py(ARM.fist[1])); g.rotate(-ARM.t);
    const box = (x, y, w, h, rad) => { g.beginPath(); g.moveTo(x + rad, y); g.arcTo(x + w, y, x + w, y + h, rad); g.arcTo(x + w, y + h, x, y + h, rad); g.arcTo(x, y + h, x, y, rad); g.arcTo(x, y, x + w, y, rad); g.closePath(); };
    const X = -.86 * k, Y = -.36 * k, W = 1.2 * k, H = .72 * k;
    g.save(); g.shadowColor = '#000c'; g.shadowBlur = 22; g.shadowOffsetX = -5; g.shadowOffsetY = 9; g.fillStyle = '#53301a'; box(X, Y, W, H, 46); g.fill(); g.restore();
    box(X, Y, W, H, 46); g.save(); g.clip(); for (let i = 0; i < 2600; i++) { g.fillStyle = r() < .5 ? '#1c0d0530' : '#b9793f22'; g.beginPath(); g.arc(X + r() * W, Y + r() * H, 1 + r() * 3.4, 0, 7); g.fill(); }
    for (let i = 0; i < 26; i++) { g.strokeStyle = r() < .5 ? '#1c0d0560' : '#c98a4c38'; g.lineWidth = 1 + r() * 1.5; const x = X + r() * W, y = Y + r() * H; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 30, y + r() * 30 - 15, x + 50 + r() * 60, y + r() * 40 - 20); g.stroke(); } g.restore();
    g.lineWidth = 3; g.strokeStyle = '#c58d5670'; box(X + 2, Y + 2, W - 4, H - 4, 45); g.stroke(); g.setLineDash([13, 8]); g.lineWidth = 4; g.strokeStyle = '#1a0c05'; box(X + 17, Y + 19, W - 34, H - 34, 34); g.stroke(); g.strokeStyle = '#d9bb86'; g.lineWidth = 3; box(X + 17, Y + 17, W - 34, H - 34, 34); g.stroke(); g.setLineDash([]);
    // shadows of the arm and fist: only the blur is wanted, so the shape itself is drawn far outside the picture
    g.shadowColor = '#000d'; g.shadowBlur = 46; g.shadowOffsetX = 4000 - 8; g.shadowOffsetY = 26; g.fillStyle = '#000'; box(-1.5 * k - 4000, -.2 * k, 1.72 * k, .42 * k, 70); g.fill();
    g.restore(); grime(g, .82); return c;
  }

  // The steel plate across the top: name above, health below. Redrawn only when one of them changes.
  const PLATE = { x0: -.7, x1: .7, y0: .47, y1: .85 }, TAG = { x0: -.1, x1: .68, y0: .52, y1: .72 };   // the front plate, and the small one inside, right of the buttons
  function drawPlate(c, name, hp) {
    const g = c.getContext('2d'), W = c.width, H = c.height, k = Math.min(1, Math.max(0, hp / 100)), low = hp <= 30, font = '"Saira Extra Condensed","Arial Narrow",Impact,"Noto Sans Devanagari",sans-serif';
    const s = g.createLinearGradient(0, 0, 0, H); s.addColorStop(0, '#3b4146'); s.addColorStop(.5, '#22272b'); s.addColorStop(1, '#15191c'); g.fillStyle = s; g.fillRect(0, 0, W, H);
    g.strokeStyle = '#8d979d'; g.lineWidth = 8; g.strokeRect(4, 4, W - 8, H - 8);
    g.textBaseline = 'middle'; g.textAlign = 'center'; g.fillStyle = '#fff'; let size = 128; do g.font = `800 ${size}px ${font}`; while (g.measureText(name).width > W - 70 && (size -= 6) > 40);
    g.fillText(name, W / 2, H * .3);
    const x = 34, y = H * .57, w = W - 68, h = H * .32; g.fillStyle = '#050708'; g.fillRect(x, y, w, h); g.fillStyle = low ? '#e01f3d' : '#2f9e44'; g.fillRect(x + 5, y + 5, (w - 10) * k, h - 10);
    g.fillStyle = '#fff'; g.font = `800 ${h * .86 | 0}px ${font}`; g.lineWidth = 8; g.lineJoin = 'round'; g.strokeStyle = '#000b'; const t = 'HP ' + Math.max(0, Math.ceil(hp * 5)); g.strokeText(t, W / 2, y + h * .54); g.fillText(t, W / 2, y + h * .54);
  }

  // The small plate inside, for the player: only their health
  function drawTag(c, hp) {
    const g = c.getContext('2d'), W = c.width, H = c.height, k = clamp(hp / 100, 0, 1), font = '"Saira Extra Condensed","Arial Narrow",Impact,sans-serif';
    const s = g.createLinearGradient(0, 0, W, H); s.addColorStop(0, '#6d5a35'); s.addColorStop(.45, '#a88c54'); s.addColorStop(1, '#57452a'); g.fillStyle = s; g.fillRect(0, 0, W, H);
    g.strokeStyle = '#2b1f0e'; g.lineWidth = 10; g.strokeRect(5, 5, W - 10, H - 10); g.strokeStyle = '#e2c98a'; g.lineWidth = 3; g.strokeRect(12, 12, W - 24, H - 24);
    for (const x of [38, W - 38]) { g.fillStyle = '#2b1f0e'; g.beginPath(); g.arc(x, H / 2 + 3, 16, 0, 7); g.fill(); g.fillStyle = '#e9d6a2'; g.beginPath(); g.arc(x, H / 2, 13, 0, 7); g.fill(); }
    const x = 72, y = 40, w = W - 144, h = H - 80; g.fillStyle = '#0a0805'; g.fillRect(x, y, w, h); g.fillStyle = hp <= 30 ? '#e01f3d' : '#2f9e44'; g.fillRect(x + 6, y + 6, (w - 12) * k, h - 12);
    g.textBaseline = 'middle'; g.textAlign = 'center'; g.font = `800 ${h * .9 | 0}px ${font}`; g.lineWidth = 12; g.lineJoin = 'round'; g.strokeStyle = '#000c'; g.fillStyle = '#fff'; const t = 'HP ' + Math.max(0, Math.ceil(hp * 5)); g.strokeText(t, W / 2, y + h * .55); g.fillText(t, W / 2, y + h * .55);
  }

  // The small plate inside, for the player: only their health
  function drawTag(c, hp) {
    const g = c.getContext('2d'), W = c.width, H = c.height, k = clamp(hp / 100, 0, 1), font = '"Saira Extra Condensed","Arial Narrow",Impact,sans-serif';
    const s = g.createLinearGradient(0, 0, W, H); s.addColorStop(0, '#6d5a35'); s.addColorStop(.45, '#a88c54'); s.addColorStop(1, '#57452a'); g.fillStyle = s; g.fillRect(0, 0, W, H);
    g.strokeStyle = '#2b1f0e'; g.lineWidth = 10; g.strokeRect(5, 5, W - 10, H - 10); g.strokeStyle = '#e2c98a'; g.lineWidth = 3; g.strokeRect(12, 12, W - 24, H - 24);
    for (const x of [38, W - 38]) { g.fillStyle = '#2b1f0e'; g.beginPath(); g.arc(x, H / 2 + 3, 16, 0, 7); g.fill(); g.fillStyle = '#e9d6a2'; g.beginPath(); g.arc(x, H / 2, 13, 0, 7); g.fill(); }
    const x = 72, y = 40, w = W - 144, h = H - 80; g.fillStyle = '#0a0805'; g.fillRect(x, y, w, h); g.fillStyle = hp <= 30 ? '#e01f3d' : '#2f9e44'; g.fillRect(x + 6, y + 6, (w - 12) * k, h - 12);
    g.textBaseline = 'middle'; g.textAlign = 'center'; g.font = `800 ${h * .9 | 0}px ${font}`; g.lineWidth = 12; g.lineJoin = 'round'; g.strokeStyle = '#000c'; g.fillStyle = '#fff'; const t = 'HP ' + Math.max(0, Math.ceil(hp)); g.strokeText(t, W / 2, y + h * .55); g.fillText(t, W / 2, y + h * .55);
  }

  const LIGHT = `vec3 light(vec3 m, float gloss){ float d = .5 + .5 * max(0., dot(m, normalize(vec3(.3, .8, .55)))) + .12 * max(0., dot(m, normalize(vec3(-.7, -.1, .5)))); float s = pow(max(0., dot(m, normalize(vec3(.2, .55, .8)))), 30.) * gloss; return vec3(d, s, 0.); }`;
  // Everything thins out close to the crosshair, so a raised shield never quite hides what is coming.
  const PEEK = `uniform vec3 sight; float peek(){ return sight.z <= 0. ? 1. : mix(.42, 1., smoothstep(sight.z * .7, sight.z * 1.3, distance(gl_FragCoord.xy, sight.xy))); }`;
  const FACE_V = `varying vec2 p; varying vec3 n; void main(){ p = position.xy; n = normalMatrix * normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
  const NOISE = `float h1(vec2 q){ return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5); } float vn(vec2 q){ vec2 i = floor(q), f = fract(q); f *= f * (3. - 2. * f); return mix(mix(h1(i), h1(i + vec2(1., 0.)), f.x), mix(h1(i + vec2(0., 1.)), h1(i + 1.), f.x), f.y); }`;
  const faceShader = P => `precision highp float; varying vec2 p; varying vec3 n; uniform sampler2D face, plate; uniform float t, open, energy, broken, flash; uniform vec3 color; uniform vec3 hits[4]; ${PEEK} ${LIGHT}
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
      vec2 q = (p - vec2(${P.x0}, ${P.y0})) / vec2(${(P.x1 - P.x0).toFixed(3)}, ${(P.y1 - P.y0).toFixed(3)}); bool on = q.x > 0. && q.x < 1. && q.y > 0. && q.y < 1.;
      if (on) c = texture2D(plate, q).rgb * (.8 + .3 * l.x) + l.y * .5;
      for (int i = 0; i < 4; i++) { float a = t - hits[i].z; if (a < .5) { float d = distance(p, hits[i].xy); c += (color * exp(-pow((d - a * 2.6) * 8., 2.)) + vec3(1., .85, .6) * exp(-d * d * 60.) * 1.6) * (1. - a / .5) * (on ? .35 : 1.); } }
      c += color * flash * .08; if (broken > .5 && !on) c = mix(vec3(dot(c, vec3(.33))), c, .3) * .5;
      float a = open * peek() * (broken > .5 ? (on ? .85 : .34) : 1.); gl_FragColor = vec4(c, a);
    }`;
  const STEEL_V = `varying vec3 n; varying vec3 o; void main(){ n = normalize(normalMatrix * normal); o = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
  // Old forged steel: a dark room mirrored in it, hammer marks, scratches worn bright and rust in the low spots
  const STEEL_F = `precision highp float; varying vec3 n, o; uniform float t, open, energy, broken, flash; uniform vec3 color; ${PEEK} ${LIGHT} ${NOISE}
    void main(){ vec3 m = normalize(n); m = normalize(m + .16 * vec3(vn(o.xy * 13.) - .5, vn(o.yx * 13. + 7.) - .5, 0.));
      float sky = smoothstep(-.3, .75, m.y + m.x * .25), lamp = smoothstep(.12, 0., abs(m.y - .52 + m.x * .2)); vec3 l = light(m, .55);
      vec3 c = mix(vec3(.1, .105, .115), vec3(.56, .58, .6), sky) * (.7 + .4 * l.x) + lamp * .2 + l.y;
      float fine = vn(o.xy * vec2(160., 22.)) * .6 + vn(o.xy * vec2(26., 190.)) * .4, rust = smoothstep(.56, .8, vn(o.xy * 6.) * .6 + vn(o.xy * 31.) * .4);
      c *= .78 + .36 * fine; c = mix(c, vec3(.24, .115, .05) * (.45 + .9 * l.x), rust * .7);
      c += color * (.02 + flash * .5) * energy * (1. - broken); if (broken > .5) c *= .45;
      gl_FragColor = vec4(c, open * peek() * (broken > .5 ? .5 : 1.)); }`;
  // Arm, straps and battens in one mesh. k: 0 leather, 1 quilted cloth, 2 oak, 3 brass. q: along the piece, and across it (-1..1)
  const PART_V = `attribute vec3 tint; attribute vec3 mark; varying vec3 n, o, c0, q; void main(){ n = normalMatrix * normal; o = position; c0 = tint; q = mark; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
  const PART_F = `precision highp float; varying vec3 n, o, c0, q; uniform float open, broken, flash; uniform vec3 color; ${PEEK} ${LIGHT} ${NOISE}
    void main(){ vec3 m = normalize(n); if (!gl_FrontFacing) m = -m; vec3 c = c0; float gloss = .2, grain = vn(o.xy * 60. + o.z * 40.) * .6 + vn(o.xy * 140. + o.z * 90.) * .4;
      if (q.z < .5) { float crease = smoothstep(.35, .75, vn(vec2(q.x * 26., q.y * 1.4))); m = normalize(m + .22 * vec3(grain - .5, vn(o.yx * 60.) - .5, 0.)); c *= .7 + .32 * grain + .24 * crease; c = mix(c, c * 1.7 + .03, smoothstep(.72, .95, abs(q.y)) * .4); }
      else if (q.z < 1.5) { float d = abs(fract(q.x * 5.5) - .5) * 2., seam = smoothstep(.82, 1., d); m = normalize(m + vec3(.35 * sign(fract(q.x * 5.5) - .5) * d * d, 0., 0.)); float weave = .5 + .25 * sin(o.x * 420.) + .25 * sin(o.y * 420.); c *= (.72 + .22 * weave + .25 * vn(o.xy * 9.)) * (1. - seam * .6); gloss = 0.; }
      else if (q.z < 2.5) { c *= .6 + .7 * vn(vec2(q.x * 3., q.y * 9. + o.z * 30.)); gloss = .06; }
      else { float s = smoothstep(-.3, .8, m.y); c *= .45 + .95 * s; gloss = .7; }
      vec3 l = light(m, gloss); float deep = smoothstep(-.12, .3, o.z + .1 - .22 * o.x * o.x * step(abs(o.x), .9)); c = c * l.x * mix(.45, 1.08, deep) + l.y; c *= .72 + .28 * smoothstep(-.6, .5, m.y);
      c += color * flash * .06; if (broken > .5) c = mix(vec3(dot(c, vec3(.33))), c, .4) * .6;
      gl_FragColor = vec4(c, open * peek() * (broken > .5 ? .8 : 1.)); }`;

  /* The arm that carries it: a quilted sleeve and a leather glove closed around the grip, held by two straps with buckles.
     Every piece is a tube swept along a path with an oval or box-like section, all merged into one mesh. */
  function buildArm(THREE) {
    const pos = [], tint = [], mark = [], index = [], V = (x, y, z) => new THREE.Vector3(x, y, z), N = 14;
    const A = (d, up, z) => { const [x, y] = along(d, up); return V(x, y, z); }, across = V(-Math.sin(ARM.t), Math.cos(ARM.t), 0), lengthways = V(Math.cos(ARM.t), Math.sin(ARM.t), 0);
    // size(t) gives the half-width along `side` and the half-thickness. box: 1 oval, towards 0 square
    function tube(path, side, size, color, kind, steps = 16, box = 1) {
      const curve = new THREE.CatmullRomCurve3(path), len = curve.getLength(), T = V(), S = V(), U = V(), col = new THREE.Color().setHex(color, THREE.LinearSRGBColorSpace), base = pos.length / 3, sq = v => Math.sign(v) * Math.pow(Math.abs(v), box);
      const add = (p, t, c) => { pos.push(p.x, p.y, p.z); tint.push(col.r, col.g, col.b); mark.push(t * len, c, kind); };
      for (let i = 0; i <= steps; i++) {
        const t = i / steps, p = curve.getPoint(t), [w, h] = size(t); curve.getTangent(t, T); U.crossVectors(T, side).normalize(); S.crossVectors(U, T).normalize();
        for (let j = 0; j < N; j++) { const f = j / N * Math.PI * 2, c = sq(Math.cos(f)), s = sq(Math.sin(f)); add(p.clone().addScaledVector(S, c * w).addScaledVector(U, s * h), t, c); if (i < steps) { const a = base + i * N + j, b = base + i * N + (j + 1) % N; index.push(a, a + N, b, b, a + N, b + N); } }
      }
      for (const [i, flip] of [[0, 0], [steps, 1]]) { const m = pos.length / 3; add(curve.getPoint(i / steps), i / steps, 0); for (let j = 0; j < N; j++) { const a = base + i * N + j, b = base + i * N + (j + 1) % N; index.push(m, flip ? b : a, flip ? a : b); } }
    }
    const round = (w, h = w, end = .12) => t => { const e = Math.min(1, Math.min(t, 1 - t) / end), k = Math.sqrt(Math.max(.02, 1 - (1 - e) * (1 - e))); return [w * k, h * k]; }, flat = (w, h) => () => [w, h];
    const GLOVE = 0x6b4023, DARK = 0x40230f, STRAP = 0x5a2f16, CLOTH = 0x7d1f2b, BRASS = 0xb08d4a;

    // oak battens across the boards
    for (const y of [.37, -.6]) { const w = halfWidth(y) - .07, p = []; for (let i = 0; i <= 8; i++) { const x = (i / 4 - 1) * w; p.push(V(x, y, bend(x) + .025)); } tube(p, V(0, 1, 0), round(.055, .034, .03), 0x7a4c28, 2, 20, .45); for (const x of [-.8, -.4, 0, .4, .8]) tube([V(x * w, y, bend(x * w) + .045), V(x * w, y, bend(x * w) + .075)], V(1, 0, 0), t => [.02 - t * .006, .02 - t * .006], BRASS, 3, 2); }
    const arm = pos.length;
    // forearm, from the elbow outside the shield to the wrist
    tube([A(-2.7, -.25, 1.55), A(-1.75, -.12, .92), A(-1.2, -.05, .52), A(-.75, 0, .25), A(-.5, 0, .17)], across, t => [.29 - .085 * t, .26 - .085 * t], CLOTH, 1, 56);
    // glove: flared cuff, back of the hand, grip, four fingers closed around it, thumb over them
    tube([A(-.62, 0, .21), A(-.45, 0, .16), A(-.28, 0, .145)], across, t => [.232 - .062 * Math.sqrt(t), .205 - .062 * Math.sqrt(t)], GLOVE, 0, 12); tube([A(-.635, 0, .215), A(-.605, 0, .205)], across, flat(.243, .215), DARK, 0, 3);
    tube([A(-.34, 0, .14), A(-.18, 0, .13), A(-.02, .0, .1), A(.1, 0, .07)], across, t => [.155 + .075 * Math.sin(t * 2.2), .135 - .04 * t], GLOVE, 0, 14);
    tube([A(.05, -.44, -.07), A(.05, -.34, .1), A(.05, -.2, .16), A(.05, .2, .16), A(.05, .34, .1), A(.05, .44, -.07)], lengthways, flat(.06, .045), STRAP, 0, 30, .7);
    [[.168, .066, .98], [.056, .07, 1.06], [-.058, .068, 1.02], [-.166, .06, .88]].forEach(([up, w, k]) => tube([A(.02, up, .06), A(.13 * k, up, .075), A(.2 * k, up, .155), A(.16 * k, up, .25), A(.05, up * .98, .272), A(-.055, up * .96, .235)], across, round(w, w * .94, .1), GLOVE, 0, 22));
    tube([A(-.24, .13, .19), A(-.12, .215, .235), A(.0, .2, .3), A(.09, .13, .33), A(.14, .07, .325)], across, t => { const [w] = round(.063, .06, .13)(t); return [w, w * .92]; }, GLOVE, 0, 20);
    // the arm straps, with a buckle each
    for (const [d, w, h, z] of [[-.86, .085, .33, .57], [-.47, .065, .25, .345]]) {
      const x = along(d)[0], floor = bend(clamp(x, -.8, .8)); tube([A(d, -h - .1, floor + .01), A(d, -h, floor + .05), A(d, -h * .86, z * .62), A(d, 0, z + .02), A(d, h * .86, z * .62), A(d, h, floor + .05), A(d, h + .1, floor + .01)], lengthways, flat(w, .017), STRAP, 0, 40, .4);
      const c = u => A(d + u[0] * w * 1.35, .02 + u[1] * .075, z + .045), ring = [[-1, -1], [1, -1], [1, 1], [-1, 1]]; ring.forEach((u, i) => tube([c(u), c(ring[(i + 1) % 4])], V(0, 0, 1), flat(.014, .014), BRASS, 3, 2)); tube([A(d, -.06, z + .05), A(d, .1, z + .062)], lengthways, flat(.011, .011), BRASS, 3, 2);
    }
    for (let i = arm; i < pos.length; i += 3) { pos[i] = ARM.fist[0] + (pos[i] - ARM.fist[0]) * ARM.size; pos[i + 1] = ARM.fist[1] + (pos[i + 1] - ARM.fist[1]) * ARM.size; pos[i + 2] = (pos[i + 2] + .12) * ARM.size - .12; }
    const g = new THREE.BufferGeometry(); for (const [k, v] of [['position', pos], ['tint', tint], ['mark', mark]]) g.setAttribute(k, new THREE.Float32BufferAttribute(v, 3)); g.setIndex(index); g.computeVertexNormals(); return g;
  }

  const art = {};   // one painting of each side, for every shield on screen
  // mine: seen from behind, by the player who holds it. Otherwise seen from the front, on a rival.
  function buildModel(THREE, colors, mine) {
    const curve = x => mine ? bend(x) : -bend(x);
    const group = new THREE.Group(), body = new THREE.Group(); group.add(body); group.visible = false;
    const canvas = document.createElement('canvas'); canvas.width = 1024; canvas.height = mine ? 256 : 278;
    const side = mine ? 'inside' : 'front'; art[side] = art[side] || (mine ? paintInside() : paintFace()); const face = new THREE.CanvasTexture(art[side]), plate = new THREE.CanvasTexture(canvas); face.anisotropy = plate.anisotropy = 4;
    const u = { t: { value: 0 }, open: { value: 0 }, energy: { value: 1 }, broken: { value: 0 }, flash: { value: 0 }, color: { value: new THREE.Color().setHex(colors.you, THREE.LinearSRGBColorSpace) }, sight: { value: new THREE.Vector3() }, face: { value: face }, plate: { value: plate }, hits: { value: [0, 1, 2, 3].map(() => new THREE.Vector3(0, 0, -9)) } };

    // Boards: a grid squeezed into the outline, then bent
    const ROWS = 40, COLS = 14, pos = [], index = [];
    for (let i = 0; i <= ROWS; i++) { const y = TOP + (TIP - TOP) * i / ROWS, w = halfWidth(y); for (let j = 0; j <= COLS; j++) { const x = (j / COLS * 2 - 1) * w; pos.push(x, y, curve(x)); if (i < ROWS && j < COLS) { const a = i * (COLS + 1) + j, b = a + COLS + 1; index.push(a, b, a + 1, b, b + 1, a + 1); } } }
    const boards = new THREE.BufferGeometry(); boards.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); boards.setIndex(index); boards.computeVertexNormals();
    const mat = (vertexShader, fragmentShader, side) => new THREE.ShaderMaterial({ uniforms: u, vertexShader, fragmentShader, transparent: true, side });
    const faceMesh = new THREE.Mesh(boards, mat(FACE_V, faceShader(mine ? TAG : PLATE), THREE.DoubleSide)); faceMesh.renderOrder = 5;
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
    const rivetMesh = new THREE.Mesh(rivets, steel); rivetMesh.renderOrder = 7; body.add(faceMesh, rimMesh, rivetMesh); const meshes = [faceMesh, rimMesh, rivetMesh];
    if (mine) { const arm = new THREE.Mesh(buildArm(THREE), mat(PART_V, PART_F, THREE.DoubleSide)); arm.renderOrder = 8; arm.frustumCulled = false; body.add(arm); meshes.push(arm); }

    let shown = '';
    return {
      group, body, u,
      label(name, hp) { const key = name + '|' + Math.ceil(hp); if (key === shown) return; shown = key; mine ? drawTag(canvas, hp) : drawPlate(canvas, name, hp); plate.needsUpdate = true; },
      relabel() { shown = ''; },
      free() { for (const m of meshes) { m.geometry.dispose(); m.material.dispose(); } face.dispose(); plate.dispose(); },
    };
  }

  /* ---------- Putting it together ---------- */

  function create(THREE, opt) {
    const { scene, camera, video } = opt, fov = () => opt.fov || 62, say = n => { try { opt.on && opt.on(n); } catch (e) { console.warn(e); } };
    const colors = Object.assign({ you: 0xd2ff3c }, opt.colors);
    const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), hand = new ShieldHand(), frame = new Frame(), model = buildModel(THREE, colors, true);
    scene.add(model.group); setTimeout(() => { art.front = art.front || paintFace(); }, 1500);   // ready before the first rival raises theirs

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
      goal.p.x = clamp(goal.p.x, -halfW * .5, halfW * .5); goal.p.y = clamp(goal.p.y, -halfH * .75, halfH * .16 - TOP * RULES.radius);   // a close hand can be centred outside the screen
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
      // A body cut off by the bottom of the picture is taller than its box: same estimate as the friend match uses
      const B = RULES.body, cut = v.box.y + v.box.h >= .99, tall = cut ? Math.max(v.box.h, v.box.w * 2.6 * video.videoWidth / video.videoHeight) : v.box.h, unit = (B.bottom - B.top) / (TOP - TIP);
      const depth = 3, x = v.box.x + v.box.w / 2 + B.side * tall * video.videoHeight / video.videoWidth, y = v.box.y + tall * (B.top + TOP * unit); place(x, y, depth, a); place(x, y + tall * unit, depth, b); const size = Math.max(.05, a.distanceTo(b));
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
          const half = Math.tan(fov() * Math.PI / 360) * .55; goal.p.set(-Math.min(.16, half * camera.aspect * .3), .01 - TOP * RULES.radius + Math.sin(clock * 1.7) * .004, -.55); goal.q.setFromAxisAngle(Y, .16);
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
