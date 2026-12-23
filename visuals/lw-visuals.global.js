(function () {
/*
 * Lightwars AR visuals. Original models and effects, built entirely in code.
 *
 *   import { createVisuals } from './lw-visuals.js';
 *   const vis = createVisuals(THREE, { scene, camera, quality: 'high' });
 *   const d = vis.drone('scout');  scene.add(d.object3d);
 *   vis.update(dt);                // once per frame, before rendering
 *
 * Metres, Y up, every model faces -Z with its origin at the centre.
 * No lights, textures or model files are needed. See README.md for the full API.
 */
function createVisuals(THREE, opts = {}) {
  const { scene, camera, quality = 'high' } = opts;
  const LOW = quality === 'low';
  const V3 = THREE.Vector3;
  const TAU = Math.PI * 2;
  const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
  const clamp01 = (x) => Math.min(1, Math.max(0, x));
  const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

  /* ---------- palette ---------- */
  const C = {
    shell: 0xe6eae2, shell2: 0xc3c9c0, frame: 0x4d5853, dark: 0x2e3633, steel: 0x8c9891, gold: 0xe2b04a,
    scout: 0xffa52e, striker: 0xff4260, tank: 0xff7420, kamikaze: 0xff2446, sniper: 0xff4fb0, node: 0xff4260,
    warden: 0xa066ff, hydra: 0xff5a24, overlord: 0xff2f5e,
    pulse: 0xd2ff3c, scatter: 0x4dffa6, rail: 0x7d86ff, machinegun: 0xd2ff3c, sight: 0xd2ff3c,
    khukuri: 0xd2ff3c, wood: 0x6b3a22, brass: 0xd9a441, blade: 0xb4beba, edge: 0xf4f8f4,
    rocket: 0xff8a2a, grenade: 0xd2ff3c, flashbang: 0xeaf6ff, pickup: 0x59d8ff,
  };

  /* ---------- textures made in code ---------- */
  function matcapTexture() {
    const n = 128, d = new Uint8Array(n * n * 4);
    const key = new V3(-0.45, 0.75, 0.55).normalize(), fill = new V3(0.8, -0.1, 0.4).normalize();
    const half = key.clone().add(new V3(0, 0, 1)).normalize(), nn = new V3();
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      let u = (x + 0.5) / n * 2 - 1, v = (y + 0.5) / n * 2 - 1;
      const r = Math.hypot(u, v);
      if (r > 0.995) { u *= 0.995 / r; v *= 0.995 / r; }
      nn.set(u, v, Math.sqrt(Math.max(0, 1 - u * u - v * v)));
      const k = Math.max(0, nn.dot(key)), f = Math.max(0, nn.dot(fill));
      const spec = Math.pow(Math.max(0, nn.dot(half)), 40), rim = Math.pow(1 - nn.z, 3) * (0.45 + 0.55 * Math.max(0, v));
      const sky = 0.5 + 0.5 * v, i = (y * n + x) * 4;
      const base = 0.3 + 0.56 * k + 0.12 * f;
      d[i] = 255 * Math.min(1, base + 0.05 * f + spec * 0.5 + rim * 0.42);
      d[i + 1] = 255 * Math.min(1, base + 0.02 * sky + spec * 0.5 + rim * 0.5);
      d[i + 2] = 255 * Math.min(1, base + 0.08 * sky + spec * 0.5 + rim * 0.62);
      d[i + 3] = 255;
    }
    const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat);
    t.colorSpace = THREE.SRGBColorSpace; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
    return t;
  }
  // Effects atlas, 4 x 5 cells: glow, ring, streak, smoke / flare, hex, dot, small spot / two splashes, two bursts / scorch, then ink outlines
  const GLOW = 0, RING = 1, STREAK = 2, SMOKE = 3, FLARE = 4, HEX = 5, DOT = 6, SPOT = 7, SPLASH = 8, BURST = 10, SCORCH = 12, OUTLINE = 6, SLASH = 18;
  function atlasTexture() {
    const s = 160, W = s * 4, H = s * 5, d = new Uint8Array(W * H);
    const hash = (x, y) => { const q = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return q - Math.floor(q); };
    const noise = (x, y) => {
      const xi = Math.floor(x), yi = Math.floor(y), a = x - xi, b = y - yi, sx = a * a * (3 - 2 * a), sy = b * b * (3 - 2 * b);
      return (hash(xi, yi) * (1 - sx) + hash(xi + 1, yi) * sx) * (1 - sy) + (hash(xi, yi + 1) * (1 - sx) + hash(xi + 1, yi + 1) * sx) * sy;
    };
    // Ink shape: a lumpy pool with tapered runs and loose drops, melted together. Hard edged, like a comic panel.
    const splat = (seed, core, arms, reach, loose) => {
      const h = (i) => hash(seed * 7.3 + i * 1.7, seed + i * 3.1), list = [];
      for (let i = 0; i < 5; i++) { const a = (i + h(i + 300)) / 5 * TAU, d = core * (0.25 + 0.4 * h(i + 310)); list.push([Math.cos(a) * d, Math.sin(a) * d, Math.cos(a) * d, Math.sin(a) * d, core * (0.55 + 0.3 * h(i + 320)), 0]); }
      for (let i = 0; i < arms; i++) {
        const a = (i + 1.3 * h(i)) / arms * TAU, l = core + (reach - core) * Math.pow(h(i + 40), 1.5), w = core * (0.24 + 0.26 * h(i + 80)), c = Math.cos(a), n = Math.sin(a);
        list.push([c * core * 0.5, n * core * 0.5, c * l, n * l, w, w * 0.22]);
        if (h(i + 100) > 0.4) list.push([c * l, n * l, c * (l + 0.03), n * (l + 0.03), w * 0.42, w * 0.5]);
      }
      for (let i = 0; i < loose; i++) { const a = h(i + 120) * TAU, l = core * 1.3 + (reach - core * 1.3) * h(i + 160), z = 0.012 + 0.04 * Math.pow(h(i + 200), 2), k = 1 + z * 1.6; list.push([Math.cos(a) * l, Math.sin(a) * l, Math.cos(a) * l * k, Math.sin(a) * l * k, z, z * 0.6]); }
      return melt(list);
    };
    const melt = (list) => {
      return (u, v) => {
        let m = -1;
        for (const [x, y, x2, y2, r0, r1] of list) {
          const dx = x2 - x, dy = y2 - y, L = dx * dx + dy * dy, t = L ? clamp01(((u - x) * dx + (v - y) * dy) / L) : 0;
          const e = r0 + (r1 - r0) * t - Math.hypot(u - x - dx * t, v - y - dy * t), g = Math.max(0, 0.06 - Math.abs(e - m)) / 0.06;
          m = Math.max(e, m) + g * g * 0.015;
        }
        return m;
      };
    };
    const inks = [splat(3, 0.4, 5, 0.78, 6), splat(5, 0.42, 11, 0.86, 12), splat(12, 0.38, 12, 0.88, 14), splat(17, 0.36, 20, 0.9, 26), splat(29, 0.38, 18, 0.9, 30)];
    // one long cut that bows, a thin second scratch, two runs of ink pulled down, drops flung along the cut
    const cut = [[-0.94, -0.12, -0.35, 0, 0.003, 0.055], [-0.35, 0, 0.3, 0.03, 0.055, 0.088], [0.3, 0.03, 0.94, -0.05, 0.088, 0.003], [-0.5, 0.17, 0.1, 0.23, 0.004, 0.02], [0.1, 0.23, 0.62, 0.2, 0.02, 0.003], [0.1, -0.02, -0.06, -0.21, 0.04, 0.012], [0.38, -0.02, 0.29, -0.13, 0.034, 0.01]];
    for (const [x, y, z] of [[-0.72, 0.03, 0.013], [-0.62, -0.2, 0.02], [-0.8, -0.24, 0.012], [-0.42, -0.17, 0.014], [0.74, 0.12, 0.014], [-0.1, -0.29, 0.016]]) cut.push([x, y, x + z * 2, y + z * 0.4, z, z * 0.5]);
    const gash = melt(cut);
    const ink = (f, grow) => (u, v, r, i) => clamp01(((grow ? f.kept[i] : (f.kept ||= new Float32Array(s * s))[i] = f(u, v)) + grow) * 50 + 0.5);
    const cell = [
      (u, v, r) => { const f = Math.max(0, 1 - r); return f * f * (0.55 + 0.45 * f) + Math.max(0, 1 - r * 4) * 0.4; },
      (u, v, r) => Math.exp(-Math.pow((r - 0.82) * 14, 2)) + 0.3 * Math.exp(-Math.pow((r - 0.7) * 6, 2)) * (r < 0.82 ? 1 : 0),
      (u, v) => Math.exp(-v * v * 9) * (1 - Math.pow(Math.abs(v), 4)),
      (u, v, r) => {
        const m = noise(u * 3 + 9, v * 3 + 4) * 0.55 + noise(u * 7, v * 7 + 2) * 0.3 + noise(u * 15, v * 15) * 0.15;
        return clamp01((1 - r) * 2.1) * clamp01(m * 1.7 - 0.25 + (1 - r) * 0.35);
      },
      (u, v, r) => {
        const f = Math.max(0, 1 - r), ray = (a, w) => Math.exp(-Math.pow(a / w, 2));
        const g = (u + v) * 0.7071, h = (u - v) * 0.7071;
        return Math.min(1, f * f * f + f * (ray(u, 0.03) + ray(v, 0.03)) * 0.9 + f * f * (ray(g, 0.02) + ray(h, 0.02)) * 0.5);
      },
      (u, v, r) => {
        let x = u * 4.2, y = v * 4.2; const q = Math.sqrt(3);
        const ax = ((x % 1) + 1) % 1 - 0.5, ay = ((y % q) + q) % q - q / 2;
        const bx = (((x - 0.5) % 1) + 1) % 1 - 0.5, by = (((y - q / 2) % q) + q) % q - q / 2;
        const near = ax * ax + ay * ay < bx * bx + by * by ? [ax, ay] : [bx, by];
        const hx = Math.abs(near[0]), hy = Math.abs(near[1]), e = 0.5 - Math.max(hx * 0.5 + hy * 0.866, hx);
        return (Math.exp(-e * e * 420) + 0.12) * clamp01((1 - r) * 3) * (0.35 + 0.65 * r);
      },
      (u, v, r) => clamp01((0.92 - r) * 14),
...inks.map((f) => ink(f, 0)),
      (u, v, r) => { const a = Math.atan2(v, u), ray = 0.5 + 0.28 * noise(a * 5 + 20, 3) + 0.22 * noise(a * 13 + 60, 8); return clamp01((ray - r) * 3.2) * (0.7 + 0.3 * noise(u * 9 + 20, v * 9 + 20)); },
      ...inks.map((f) => ink(f, 0.035)), // the same shapes, fatter, for the outline
      ink(gash, 0), ink(gash, 0.035),
    ];
    cell.forEach((fn, c) => {
      const ox = (c % 4) * s, oy = Math.floor(c / 4) * s;
      for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
        const u = (x + 0.5) / s * 2 - 1, v = (y + 0.5) / s * 2 - 1;
        d[(oy + y) * W + ox + x] = 255 * clamp01(fn(u, v, Math.hypot(u, v), y * s + x));
      }
    });
    const t = new THREE.DataTexture(d, W, H, THREE.RedFormat);
    t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
    return t;
  }

  /* ---------- hard-surface geometry helpers ---------- */
  const shapeOf = (pts) => new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], p[1])));
  // Flat plate from an outline in XY, bevelled, centred in Z.
  function plate(pts, depth, bevel = 0.01, curve = 6) {
    const sh = Array.isArray(pts) ? shapeOf(pts) : pts;
    const inner = Math.max(0.0005, depth - bevel * 2);
    const g = new THREE.ExtrudeGeometry(sh, {
      depth: inner, bevelEnabled: bevel > 0, bevelSize: bevel, bevelOffset: -bevel, bevelThickness: bevel, bevelSegments: 1, steps: 1, curveSegments: curve,
    });
    g.translate(0, 0, -inner / 2);
    return g;
  }
  const box = (w, h, d, b = Math.min(w, h, d) * 0.18) => plate([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], d, b);
  // Outline drawn as [forward, up], extruded sideways. For guns and fins.
  const side = (pts, thick, bevel) => plate(pts, thick, bevel).rotateY(Math.PI / 2);
  // Outline drawn as [right, forward], extruded upwards. For wings and hulls.
  const top = (pts, thick, bevel) => plate(pts, thick, bevel).rotateX(-Math.PI / 2);
  // Solid of revolution about Z. Profile is [radius, forward], listed back to front.
  function turn(profile, seg = 12, a0 = 0, a1 = TAU) {
    const g = new THREE.LatheGeometry(profile.map((p) => new THREE.Vector2(p[0], p[1])), seg, a0, a1 - a0);
    return g.rotateX(-Math.PI / 2);
  }
  const barrel = (r, len, bore = 0.6, seg = 12) => turn([[0, -len / 2], [r, -len / 2], [r, len / 2 - r * 0.2], [r * 0.85, len / 2], [r * bore, len / 2], [r * bore, len / 2 - r * 0.8], [0, len / 2 - r * 0.8]], seg);
  const disc = (r, thick = 0.004, seg = 16) => turn([[0, -thick], [r, -thick], [r, thick * 0.3], [r * 0.7, thick], [0, thick]], seg);
  const hoop = (r, t, seg = 24, tube = 6) => new THREE.TorusGeometry(r, t, tube, seg);
  const ball = (r, w = 14, h = 10) => new THREE.SphereGeometry(r, w, h);
  function arc(r0, r1, a0, a1, depth, bevel, curve = 8) {
    const s = new THREE.Shape();
    s.absarc(0, 0, r1, a0, a1, false); s.absarc(0, 0, r0, a1, a0, true); s.closePath();
    return plate(s, depth, bevel, curve);
  }
  // Armour made of the faces of an icosahedron, pulled apart so light leaks out.
  function shards(r, detail, shrink, thick, keep = () => true) {
    const src = new THREE.IcosahedronGeometry(r, detail), p = src.attributes.position, out = [];
    const v = [new V3(), new V3(), new V3()], c = new V3();
    for (let i = 0; i < p.count; i += 3) {
      c.set(0, 0, 0); v.forEach((q, k) => { q.fromBufferAttribute(p, i + k); c.addScaledVector(q, 1 / 3); });
      if (!keep(c.clone().divideScalar(r))) continue;
      const a = v.map((q) => q.clone().lerp(c, 1 - shrink));
      const o = a.map((q) => q.clone().lerp(c, 0.16).multiplyScalar(1 + thick)), n = a.map((q) => q.clone().multiplyScalar(1 - thick));
      const tri = (x, y, z) => out.push(...x.toArray(), ...y.toArray(), ...z.toArray());
      tri(o[0], o[1], o[2]); tri(n[0], n[2], n[1]);
      for (let k = 0; k < 3; k++) {
        const j = (k + 1) % 3;
        tri(a[k], a[j], o[j]); tri(a[k], o[j], o[k]); tri(n[k], n[j], a[j]); tri(n[k], a[j], a[k]);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
    return g;
  }

  // Collects coloured pieces and merges them into one solid mesh and one glowing mesh.
  class Kit {
    constructor() { this.lists = { hull: [], glow: [] }; }
    add(geo, color, o = {}) {
      const m = new THREE.Matrix4().compose(
        new V3(...(o.p || [0, 0, 0])), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.r || [0, 0, 0]))),
        new V3(...(typeof o.s === 'number' ? [o.s, o.s, o.s] : o.s || [1, 1, 1])));
      if (o.m) m.premultiply(o.m);
      const list = this.lists[o.glow ? 'glow' : 'hull'];
      list.push({ geo, m, color, smooth: !!o.smooth });
      if (o.mirror) list.push({ geo, m: new THREE.Matrix4().makeScale(-1, 1, 1).multiply(m), color, smooth: !!o.smooth });
      return this;
    }
    light(geo, color, o = {}) { return this.add(geo, color, { ...o, glow: true }); }
    static merge(list) {
      if (!list.length) return null;
      const pos = [], nor = [], col = [], c = new THREE.Color();
      for (const it of list) {
        let g = it.geo.index ? it.geo.toNonIndexed() : it.geo.clone();
        g.applyMatrix4(it.m);
        if (it.m.determinant() < 0) {
          for (const k of ['position', 'normal']) {
            const a = g.attributes[k]; if (!a) continue;
            for (let i = 0; i < a.count; i += 3) for (let j = 0; j < 3; j++) {
              const t = a.array[(i + 1) * 3 + j]; a.array[(i + 1) * 3 + j] = a.array[(i + 2) * 3 + j]; a.array[(i + 2) * 3 + j] = t;
            }
          }
        }
        if (!it.smooth || !g.attributes.normal) { g.deleteAttribute('normal'); g.computeVertexNormals(); }
        c.setHex(it.color);
        const P = g.attributes.position.array, N = g.attributes.normal.array;
        for (let i = 0; i < P.length; i++) { pos.push(P[i]); nor.push(N[i]); }
        for (let i = 0; i < P.length; i += 3) col.push(c.r, c.g, c.b);
        g.dispose();
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.computeBoundingSphere();
      return g;
    }
    done() { return { hull: Kit.merge(this.lists.hull), glow: Kit.merge(this.lists.glow) }; }
  }

  const matcap = matcapTexture(), atlas = atlasTexture();
  const hullMat = () => new THREE.MeshMatcapMaterial({ matcap, vertexColors: true, side: THREE.DoubleSide });
  const glowMat = () => new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: false });

  /* ================= effects: every quad in one draw call ================= */
  const MAXQ = LOW ? 900 : 1800, MAXP = LOW ? 260 : 640;
  const amount = LOW ? 0.5 : 1;
  const qPos = new Float32Array(MAXQ * 12), qUv = new Float32Array(MAXQ * 8), qCol = new Uint8Array(MAXQ * 16);
  const qGeo = new THREE.BufferGeometry();
  {
    const idx = new Uint16Array(MAXQ * 6);
    for (let i = 0; i < MAXQ; i++) idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    qGeo.setIndex(new THREE.BufferAttribute(idx, 1));
    const dyn = (a, n, norm) => { const b = new THREE.BufferAttribute(a, n, norm); b.setUsage(THREE.DynamicDrawUsage); return b; };
    qGeo.setAttribute('position', dyn(qPos, 3)); qGeo.setAttribute('uv', dyn(qUv, 2)); qGeo.setAttribute('tint', dyn(qCol, 4, true));
  }
  // Premultiplied blending: tint.a = 0 adds light, tint.a = 1 covers like smoke.
  const qMat = new THREE.ShaderMaterial({
    uniforms: { map: { value: atlas } },
    vertexShader: 'attribute vec4 tint; varying vec2 vUv; varying vec4 vC; void main(){ vUv=uv; vC=tint; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: 'uniform sampler2D map; varying vec2 vUv; varying vec4 vC; void main(){ float m=texture2D(map,vUv).r; gl_FragColor=vec4(vC.rgb*m, vC.a*m); }',
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  });
  const qMesh = new THREE.Mesh(qGeo, qMat);
  qMesh.frustumCulled = false; qMesh.renderOrder = 10; qMesh.name = 'lw-effects';
  if (scene) scene.add(qMesh);

  let q = 0;
  const camR = new V3(), camU = new V3(), camP = new V3(), t1 = new V3(), t2 = new V3(), t3 = new V3(), t4 = new V3();
  const rgbCache = new Map();
  function rgb(hex) { // display values, so blending matches the screen
    let c = rgbCache.get(hex);
    if (!c) { c = [(hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255]; rgbCache.set(hex, c); }
    return c;
  }
  function putCell(i, cell) {
    const u0 = (cell % 4) / 4 + 0.004, v0 = Math.floor(cell / 4) / 5 + 0.003, u1 = u0 + 0.242, v1 = v0 + 0.194, o = i * 8;
    if (cell === STREAK) { const um = (u0 + u1) / 2; qUv[o] = qUv[o + 2] = qUv[o + 4] = qUv[o + 6] = um; }
    else { qUv[o] = u0; qUv[o + 2] = u1; qUv[o + 4] = u1; qUv[o + 6] = u0; }
    qUv[o + 1] = v0; qUv[o + 3] = v0; qUv[o + 5] = v1; qUv[o + 7] = v1;
  }
  function putCol(i, k0, k1, c, s, a) {
    for (let k = k0; k <= k1; k++) {
      const o = i * 16 + k * 4;
      qCol[o] = Math.min(255, c[0] * s * 255); qCol[o + 1] = Math.min(255, c[1] * s * 255); qCol[o + 2] = Math.min(255, c[2] * s * 255); qCol[o + 3] = Math.min(255, a * 255);
    }
  }
  function sprite(p, size, c, bright, cover, cell, rot = 0) {
    if (q >= MAXQ || size <= 0 || bright <= 0.003) return;
    const i = q++, o = i * 12, co = Math.cos(rot) * size, si = Math.sin(rot) * size;
    const ax = camR.x * co + camU.x * si, ay = camR.y * co + camU.y * si, az = camR.z * co + camU.z * si;
    const bx = camU.x * co - camR.x * si, by = camU.y * co - camR.y * si, bz = camU.z * co - camR.z * si;
    qPos[o] = p.x - ax - bx; qPos[o + 1] = p.y - ay - by; qPos[o + 2] = p.z - az - bz;
    qPos[o + 3] = p.x + ax - bx; qPos[o + 4] = p.y + ay - by; qPos[o + 5] = p.z + az - bz;
    qPos[o + 6] = p.x + ax + bx; qPos[o + 7] = p.y + ay + by; qPos[o + 8] = p.z + az + bz;
    qPos[o + 9] = p.x - ax + bx; qPos[o + 10] = p.y - ay + by; qPos[o + 11] = p.z - az + bz;
    putCell(i, cell); putCol(i, 0, 3, c, bright, cover * bright);
  }
  // Camera-facing strip from a to b. s0 and s1 are brightness at each end.
  function ribbon(a, b, w0, w1, c, s0, s1, cover) {
    if (q >= MAXQ) return;
    t1.subVectors(b, a); t2.subVectors(camP, a).cross(t1);
    const l = t2.length(); if (l < 1e-6) return; t2.divideScalar(l);
    const i = q++, o = i * 12;
    qPos[o] = a.x - t2.x * w0; qPos[o + 1] = a.y - t2.y * w0; qPos[o + 2] = a.z - t2.z * w0;
    qPos[o + 3] = b.x - t2.x * w1; qPos[o + 4] = b.y - t2.y * w1; qPos[o + 5] = b.z - t2.z * w1;
    qPos[o + 6] = b.x + t2.x * w1; qPos[o + 7] = b.y + t2.y * w1; qPos[o + 8] = b.z + t2.z * w1;
    qPos[o + 9] = a.x + t2.x * w0; qPos[o + 10] = a.y + t2.y * w0; qPos[o + 11] = a.z + t2.z * w0;
    putCell(i, STREAK);
    putCol(i, 0, 0, c, s0, cover * s0); putCol(i, 3, 3, c, s0, cover * s0); putCol(i, 1, 2, c, s1, cover * s1);
  }

  // Filled quad a b c d. sa..sd are the brightness at each corner.
  function sheet(a, b, c, d, col, sa, sb, sc2, sd, cover) {
    if (q >= MAXQ) return;
    const i = q++, o = i * 12, uo = i * 8, um = (DOT % 4 + 0.5) / 4, vm = (Math.floor(DOT / 4) + 0.5) / 5;
    a.toArray(qPos, o); b.toArray(qPos, o + 3); c.toArray(qPos, o + 6); d.toArray(qPos, o + 9);
    for (let k = 0; k < 4; k++) { qUv[uo + k * 2] = um; qUv[uo + k * 2 + 1] = vm; }
    putCol(i, 0, 0, col, sa, cover * sa); putCol(i, 1, 1, col, sb, cover * sb); putCol(i, 2, 2, col, sc2, cover * sc2); putCol(i, 3, 3, col, sd, cover * sd);
  }
  const WHITE = [1, 1, 1], HOT = [1, 0.86, 0.6];
  const parts = Array.from({ length: MAXP }, () => ({ on: false, p: new V3(), v: new V3() }));
  let pNext = 0;
  function emit(p, v, o) {
    const s = parts[pNext]; pNext = (pNext + 1) % MAXP;
    s.on = true; s.p.copy(p); s.v.copy(v); s.age = -(o.delay || 0); s.life = o.life; s.s0 = o.s0; s.s1 = o.s1 ?? o.s0; s.c = o.c; s.c2 = o.c2 || null;
    s.b = o.b ?? 1; s.cover = o.cover ?? 0.2; s.cell = o.cell ?? GLOW; s.drag = o.drag || 0; s.g = o.g || 0; s.stretch = o.stretch || 0;
    s.rot = o.rot ?? rand(TAU); s.spin = o.spin || 0; s.ease = o.ease || 1;
  }
  const ZERO = new V3(), dirV = new V3(), tmpC = [0, 0, 0];
  const randDir = (out) => { const z = rand(-1, 1), a = rand(TAU), r = Math.sqrt(1 - z * z); return out.set(r * Math.cos(a), z, r * Math.sin(a)); };

  // Solid debris
  const MAXD = LOW ? 30 : 80;
  const chunkGeo = Kit.merge([{ geo: new THREE.TetrahedronGeometry(1, 0), m: new THREE.Matrix4().makeScale(1, 0.45, 0.8), color: 0xffffff }]);
  const debris = new THREE.InstancedMesh(chunkGeo, hullMat(), MAXD);
  debris.frustumCulled = false; debris.count = 0; debris.name = 'lw-debris';
  for (let i = 0; i < MAXD; i++) debris.setColorAt(i, new THREE.Color(1, 1, 1));
  if (scene) scene.add(debris);
  const chunks = Array.from({ length: MAXD }, () => ({ on: false, p: new V3(), v: new V3(), q: new THREE.Quaternion(), ax: new V3(), col: new THREE.Color() }));
  let dNext = 0;
  const mat4 = new THREE.Matrix4(), qt = new THREE.Quaternion(), sc = new V3();

  const beams = Array.from({ length: 24 }, () => ({ on: false, a: new V3(), b: new V3() }));
  let bNext = 0;
  // Hit marks. size in metres, n marks per hit scattered over spread, drops thrown off, life in seconds.
  const MARKS = {
    machinegun: { cell: SPOT, alt: 1, size: 0.075, n: 1, spread: 0.13, drops: 3, life: 0.9, edge: 0.13, edgeN: 2 },
    pulse: { cell: SPLASH, alt: 2, size: 0.2, n: 1, spread: 0.03, drops: 8, life: 1.3, edge: 0.3, edgeN: 1 },
    rocket: { cell: BURST, alt: 2, size: 0.52, n: 1, spread: 0, drops: 20, life: 1.7, edge: 0.34, edgeN: 4 },
    grenade: { cell: BURST, alt: 2, size: 0.4, n: 1, spread: 0, extra: 4, drops: 16, life: 1.6, edge: 0.29, edgeN: 4 },
    scatter: { cell: SPOT, alt: 1, size: 0.09, n: 5, spread: 0.2, drops: 7, life: 1.1, edge: 0.18, edgeN: 4 },
    khukuri: { cell: SLASH, alt: 1, size: 0.34, n: 1, spread: 0, drops: 12, life: 1.4, edge: 0.4, edgeN: 1, rot: 0.75 }, // cut runs from upper right to lower left
    rail: { cell: SPLASH, alt: 2, size: 0.26, n: 1, spread: 0, drops: 14, life: 1.5, edge: 0.36, edgeN: 2 },
  };
  MARKS.mg = MARKS.machinegun;
  const INK = [0.93, 0.06, 0.16], INK_DARK = [0.27, 0, 0.05], INK_LIGHT = [1, 0.62, 0.62], SOOT = [0.03, 0.03, 0.035];
  const marks = Array.from({ length: LOW ? 30 : 60 }, () => ({ on: false, p: new V3(), o: null }));
  let mNext = 0;
  function addMark(pos, cell, size, life, scorch, on, rot = rand(TAU)) {
    const k = marks[mNext]; mNext = (mNext + 1) % marks.length;
    k.on = true; k.edge = false; k.p.copy(pos); k.o = on || null; k.cell = cell; k.size = size; k.life = life; k.age = 0; k.scorch = scorch; k.rot = rot;
    if (k.o) { k.o.updateWorldMatrix(true, false); k.o.worldToLocal(k.p.lerp(t4.setFromMatrixPosition(k.o.matrixWorld), 0.35)); } // sits on the body and moves with it
  }
  function drawInk(p, size, a, cell, rot) { // dark outline, flat red, small highlight
    sprite(p, size, INK_DARK, a, 1, cell === SLASH ? SLASH + 1 : cell + OUTLINE, rot); sprite(p, size, INK, a, 1, cell, rot);
    if (cell !== SLASH) t2.copy(p).addScaledVector(camR, -size * 0.12).addScaledVector(camU, size * 0.14); if (cell !== SLASH) sprite(t2, size * 0.07, INK_LIGHT, a, 1, DOT);
  }
  function updateMarks(dt, edge) {
    if (!camera) return;
    const e = camera.projectionMatrix.elements, D = 0.12, hy = D / e[5], hx = D / e[0];
    for (const k of marks) {
      if (!k.on || k.edge !== edge) continue;
      k.age += dt; const u = k.age / k.life; if (u >= 1) { k.on = false; k.o = null; continue; }
      const pop = Math.min(1, k.age / 0.07), grow = 0.35 + 0.65 * pop + 0.12 * Math.sin(pop * Math.PI), a = Math.min(1, (1 - u) * 2.2);
      if (edge) { // on the glass, sliding down a little as it fades
        t3.copy(camP).addScaledVector(camR, k.p.x * hx).addScaledVector(camU, (k.p.y - u * u * 0.12) * hy); t4.crossVectors(camU, camR); t3.addScaledVector(t4, D);
        drawInk(t3, k.size * grow * Math.min(hx, hy), a * 0.92, k.cell, k.rot); continue;
      }
      t3.copy(k.p); if (k.o) { if (!k.o.parent) { k.on = false; k.o = null; continue; } k.o.localToWorld(t3); }
      t4.subVectors(camP, t3); const d = t4.length() || 1; t3.addScaledVector(t4, Math.min(k.scorch ? 0.3 : 0.1, d * 0.3) / d);
      if (k.scorch) {
        if (k.cell === SLASH) { // a cut in metal: black gash, white-hot inside, cooling
          const h = Math.max(0, 1 - k.age / 0.8); sprite(t3, k.size * 1.5 * grow, SOOT, a, 1, SLASH + 1, k.rot); sprite(t3, k.size * 1.4 * grow, rgb(0xff6a1e), h, 0.8, SLASH, k.rot); sprite(t3, k.size * 1.15 * grow, HOT, h * h, 0.8, SLASH, k.rot);
          continue;
        }
        sprite(t3, k.size * grow, SOOT, a * 0.85, 1, SCORCH, k.rot);
        const hot = Math.max(0, 1 - k.age / 0.45); sprite(t3, k.size * 0.45, HOT, hot, 0.3, GLOW); sprite(t3, k.size * 0.8, rgb(0xff6a1e), hot * 0.8, 0.2, GLOW);
      } else drawInk(t3, k.size * grow, a, k.cell, k.rot);
    }
  }
  const trails = [], sights = [], BLACK = [0, 0, 0];

  const fx = {
    whiteout: 0,
    beam(from, to, { color = C.pulse, width = 0.018, life = 0.16 } = {}) {
      const b = beams[bNext]; bNext = (bNext + 1) % beams.length;
      b.on = true; b.a.copy(from); b.b.copy(to); b.c = rgb(color); b.w = width; b.life = life; b.age = 0;
    },
    muzzle(pos, dir, { color = C.pulse, size = 0.12 } = {}) {
      const c = rgb(color);
      emit(pos, ZERO, { life: 0.07, s0: size * 1.5, s1: size * 0.8, c: WHITE, cell: FLARE, b: 1.2 });
      emit(pos, ZERO, { life: 0.12, s0: size * 1.6, s1: size * 2.4, c, b: 0.9 });
      for (let i = 0; i < 7 * amount; i++) {
        randDir(dirV).multiplyScalar(0.35).add(dir).multiplyScalar(rand(1.5, 4) * size * 8);
        emit(pos, dirV, { life: rand(0.08, 0.2), s0: size * 0.06, s1: 0.001, c, stretch: 0.03, drag: 5 });
      }
    },
    impact(pos, { color = C.pulse, size = 0.15, normal } = {}) {
      const c = rgb(color);
      emit(pos, ZERO, { life: 0.1, s0: size, s1: size * 0.4, c: WHITE, cell: FLARE });
      emit(pos, ZERO, { life: 0.22, s0: size * 0.4, s1: size * 1.5, c, cell: RING, b: 0.8 });
      emit(pos, ZERO, { life: 0.2, s0: size * 1.2, s1: size * 0.5, c, b: 0.8 });
      for (let i = 0; i < 12 * amount; i++) {
        randDir(dirV); if (normal) dirV.addScaledVector(normal, 0.9);
        dirV.multiplyScalar(rand(1.5, 5) * size * 6);
        emit(pos, dirV, { life: rand(0.18, 0.45), s0: size * 0.055, s1: 0.001, c: i % 3 ? c : HOT, stretch: 0.045, drag: 3, g: 4 });
      }
    },
    explosion(pos, { size = 0.6, color = 0xff8a2a, debris: solid = true, hull = C.shell2 } = {}) {
      const c = rgb(color), s = size;
      emit(pos, ZERO, { life: 0.13, s0: s * 2.2, s1: s * 1.1, c: WHITE, cell: FLARE, b: 1.3 });
      emit(pos, ZERO, { life: 0.4, s0: s * 0.7, s1: s * 1.9, c, b: 1.1, cover: 0.3, ease: 0.5 });
      emit(pos, ZERO, { life: 0.42, s0: s * 0.3, s1: s * 2.3, c, cell: RING, b: 1, ease: 0.45 });
      emit(pos, ZERO, { delay: 0.06, life: 0.5, s0: s * 0.2, s1: s * 1.7, c: HOT, cell: RING, b: 0.55, ease: 0.45 });
      for (let i = 0; i < 9 * amount; i++) { // fire puffs that cool to the enemy colour
        randDir(dirV).multiplyScalar(rand(0.4, 1.5) * s); t3.copy(pos).addScaledVector(dirV, 0.18);
        emit(t3, dirV, { life: rand(0.3, 0.55), s0: s * 0.35, s1: s * 0.7, c: HOT, c2: c, cell: SMOKE, b: 1, cover: 0.45, drag: 3, spin: rand(-2, 2) });
      }
      for (let i = 0; i < 8 * amount; i++) { // smoke
        randDir(dirV).multiplyScalar(rand(0.3, 1) * s); dirV.y += 0.35 * s; t3.copy(pos).addScaledVector(dirV, 0.25);
        emit(t3, dirV, { delay: rand(0.08, 0.2), life: rand(0.7, 1.3), s0: s * 0.3, s1: s * 0.95, c: [0.2, 0.2, 0.23], cell: SMOKE, b: 0.75, cover: 1, drag: 2, spin: rand(-0.8, 0.8) });
      }
      for (let i = 0; i < 26 * amount; i++) {
        randDir(dirV).multiplyScalar(rand(3, 9) * s);
        emit(pos, dirV, { life: rand(0.3, 0.8), s0: s * 0.022, s1: 0.001, c: i % 2 ? HOT : c, stretch: 0.05, drag: 2.2, g: 3 });
      }
      if (solid) for (let i = 0; i < 10 * amount; i++) {
        const d = chunks[dNext]; dNext = (dNext + 1) % MAXD;
        d.on = true; d.p.copy(pos); randDir(d.v).multiplyScalar(rand(1.5, 4) * s); d.v.y += s * 1.2; randDir(d.ax); d.w = rand(4, 14);
        d.q.setFromAxisAngle(d.ax, rand(TAU)); d.s = s * rand(0.05, 0.13); d.age = 0; d.life = rand(0.7, 1.2); d.col.setHex(i % 3 ? hull : C.frame);
      }
    },
    flashbang(pos, { size = 1.2, range = 8 } = {}) {
      emit(pos, ZERO, { life: 0.5, s0: size * 2.6, s1: size * 1.2, c: WHITE, cell: FLARE, b: 1.4, cover: 0.6 });
      emit(pos, ZERO, { life: 0.7, s0: size * 1.6, s1: size * 3, c: rgb(C.flashbang), b: 1.2, cover: 0.6 });
      emit(pos, ZERO, { life: 0.5, s0: size * 0.3, s1: size * 3.4, c: rgb(C.pickup), cell: RING, b: 0.9, ease: 0.45 });
      for (let i = 0; i < 24 * amount; i++) {
        randDir(dirV).multiplyScalar(rand(3, 9) * size);
        emit(pos, dirV, { life: rand(0.3, 0.7), s0: 0.02 * size, s1: 0.001, c: WHITE, stretch: 0.05, drag: 3 });
      }
      if (camera) { // brighter when it is close and in view
        camera.getWorldPosition(t3); camera.getWorldDirection(t4); t2.subVectors(pos, t3);
        const near = clamp01(1 - t2.length() / range), facing = clamp01(0.35 + 0.65 * t4.dot(t2.normalize()));
        fx.whiteout = Math.max(fx.whiteout, near * facing);
      }
    },
    shield(pos, { color = C.pulse, size = 0.5 } = {}) {
      const c = rgb(color);
      emit(pos, ZERO, { life: 0.38, s0: size * 0.95, s1: size * 1.1, c, cell: HEX, b: 1.1, cover: 0.3, rot: 0 });
      emit(pos, ZERO, { life: 0.3, s0: size * 0.7, s1: size * 1.35, c, cell: RING, b: 0.9 });
    },
    spawn(pos, { color = C.warden, size = 0.6 } = {}) {
      const c = rgb(color);
      emit(pos, ZERO, { life: 0.55, s0: size * 2, s1: size * 0.2, c, cell: RING, b: 1 });
      emit(pos, ZERO, { delay: 0.42, life: 0.3, s0: size * 1.8, s1: size * 0.6, c: WHITE, cell: FLARE, b: 1.2 });
      emit(pos, ZERO, { delay: 0.42, life: 0.4, s0: size * 0.5, s1: size * 1.8, c, cell: RING, b: 0.9, ease: 0.5 });
      for (let i = 0; i < 22 * amount; i++) { // sparks pulled in to the arrival point
        randDir(dirV).multiplyScalar(size * rand(1.2, 2)); t3.copy(pos).add(dirV); dirV.multiplyScalar(-2.1);
        emit(t3, dirV, { life: 0.44, s0: size * 0.025, s1: size * 0.01, c, stretch: 0.08 });
      }
    },
    // Glowing tail behind a moving object. Call the returned stop() when it lands.
    trail(object3d, { color = C.rocket, width = 0.05, length = 14 } = {}) {
      const t = { o: object3d, c: rgb(color), w: width, pts: Array.from({ length }, () => new V3()), n: 0, acc: 1, stop: false };
      trails.push(t);
      return { stop() { t.stop = true; } };
    },
    // Mark left by a hit. weapon picks the shape: machinegun, pulse, rocket, grenade, scatter, rail. flash leaves none.
    // kind 'blood' is comic-style ink for people. kind 'scorch' is soot and sparks for drones; pass on: model.object3d so it sticks.
    hitMark(pos, weapon = 'pulse', { kind = 'blood', on = null, scale = 1 } = {}) {
      if (weapon === 'flash') return;
      const w = MARKS[weapon] || MARKS.pulse, scorch = kind === 'scorch';
      const n = w.n + (w.extra || 0);
      for (let i = 0; i < n; i++) {
        const far = i >= w.n, sp = (far ? w.size * 0.95 : w.spread) * scale, a = rand(TAU), l = far ? sp : sp * Math.sqrt(rand());
        t3.copy(pos).addScaledVector(camR, Math.cos(a) * l).addScaledVector(camU, Math.sin(a) * l);
        const size = (far ? w.size * 0.24 : w.size) * scale * rand(0.85, 1.15) * (scorch ? 0.6 : 1);
        addMark(t3, scorch && w.cell !== SLASH ? SCORCH : far ? SPOT : w.cell + Math.floor(rand(w.alt)), size, w.life * (scorch ? 0.8 : 1), scorch, on, w.rot === undefined ? undefined : w.rot + rand(-0.15, 0.15));
      }
      const big = Math.sqrt(w.size) * scale;
      for (let i = 0; i < w.drops * amount; i++) {
        randDir(dirV).multiplyScalar(rand(0.8, 2.4) * big * (scorch ? 2.4 : 1.6)); dirV.y += 0.7 * big;
        if (scorch) emit(pos, dirV, { life: rand(0.2, 0.5), s0: 0.009 * scale, s1: 0.001, c: i % 3 ? HOT : WHITE, stretch: 0.05, drag: 2, g: 5 });
        else emit(pos, dirV, { life: rand(0.35, 0.65), s0: rand(0.012, 0.03) * big * 1.6, s1: 0.004, c: INK, cell: DOT, cover: 0.99, b: 2, g: 4.5 });
      }
    },
    // Splatter on the edge of the player's own screen. angle in radians (0 right, PI/2 top) or left out for a random side.
    hurtSplat(weapon = 'pulse', { angle, scale = 1 } = {}) {
      if (weapon === 'flash') return;
      const w = MARKS[weapon] || MARKS.pulse;
      for (let i = 0; i < w.edgeN; i++) {
        const a = angle === undefined ? rand(TAU) : angle + rand(-0.5, 0.5), c = Math.cos(a), si = Math.sin(a), m = 1 / Math.max(Math.abs(c), Math.abs(si)), at = rand(0.8, 0.96);
        const k = marks[mNext]; mNext = (mNext + 1) % marks.length;
        k.on = k.edge = true; k.o = null; k.scorch = false; k.p.set(c * m * at, si * m * at, 0); k.cell = w.cell + Math.floor(rand(w.alt)); k.size = w.edge * scale * rand(0.8, 1.2) * 1.3; k.life = w.life * 0.9; k.age = 0; k.rot = w.rot === undefined ? rand(TAU) : w.rot + rand(-0.2, 0.2);
      }
    },
    clearMarks() { for (const k of marks) { k.on = false; k.o = null; } },
    // Steady aiming laser. Call set() every frame, before vis.update(). It copies its inputs and allocates nothing.
    // normal is the surface hit, or null when the laser points at nothing (dimmer dot, line fades out).
    sight({ color = C.sight } = {}) {
      const t = { a: new V3(), b: new V3(), n: new V3(), c: rgb(color), solid: false, on: false };
      sights.push(t);
      return {
        set(from, to, normal, on = true) { t.on = !!on; if (!t.on) return; t.a.copy(from); t.b.copy(to); t.solid = !!normal; if (normal) t.n.copy(normal); },
        dispose() { const i = sights.indexOf(t); if (i >= 0) sights.splice(i, 1); },
      };
    },
  };

  // Sizes here are in points on an 800-point-tall screen, so they look the same at any distance or zoom.
  function updateSights() {
    if (!camera || !sights.length) return;
    const pt = 2 / camera.projectionMatrix.elements[5] / 800;
    for (const s of sights) {
      if (!s.on) continue;
      t3.copy(s.b); if (s.solid) t3.addScaledVector(s.n, 0.01);
      t4.subVectors(camP, t3); const d = t4.length(); if (d < 1e-3) continue;
      t3.addScaledVector(t4, Math.min(0.06, d * 0.1) / d); // lift the dot off the surface
      const u0 = pt * Math.max(0.12, camP.distanceTo(s.a)), u1 = pt * d, end = s.solid ? 1 : 0.15, dot = s.solid ? 1 : 0.6;
      ribbon(s.a, t3, u0 * 5, u1 * 5, BLACK, 0.4, 0.4 * end, 1); // dark edge keeps it visible on white walls
      ribbon(s.a, t3, u0 * 3.4, u1 * 3.4, s.c, 0.8, end, 0.95);
      ribbon(s.a, t3, u0 * 1.3, u1 * 1.3, WHITE, 0.4, 0.8 * end, 0.8);
      sprite(t3, u1 * 20, s.c, 0.6 * dot, 0.6, GLOW);
      sprite(t3, u1 * 7.5, BLACK, 0.65 * dot, 1, DOT); sprite(t3, u1 * 6, s.c, dot, 1, DOT); sprite(t3, u1 * 2.8, WHITE, dot, 1, DOT);
    }
  }
  function updateFx(dt) {
    if (camera) {
      camera.updateWorldMatrix(true, false);
      const e = camera.matrixWorld.elements;
      camR.set(e[0], e[1], e[2]).normalize(); camU.set(e[4], e[5], e[6]).normalize(); camP.set(e[12], e[13], e[14]);
    }
    fx.whiteout = fx.whiteout > 0.004 ? fx.whiteout * Math.exp(-1.9 * dt) : 0;
    updateMarks(dt, false);
    // smoke first so light draws over it
    for (let pass = 0; pass < 2; pass++) for (const s of parts) {
      if (!s.on || (s.cover >= 1) !== (pass === 0)) continue;
      s.age += dt; if (s.age < 0) continue;
      const k = s.age / s.life; if (k >= 1) { s.on = false; continue; }
      if (s.drag) s.v.multiplyScalar(Math.exp(-s.drag * dt));
      s.v.y -= s.g * dt; s.p.addScaledVector(s.v, dt); s.rot += s.spin * dt;
      const e = s.ease === 1 ? k : Math.pow(k, s.ease), size = s.s0 + (s.s1 - s.s0) * e;
      let c = s.c; if (s.c2) { for (let i = 0; i < 3; i++) tmpC[i] = c[i] + (s.c2[i] - c[i]) * k; c = tmpC; }
      const fade = (pass === 0 ? Math.min(1, k * 6) : 1) * (1 - k) * s.b;
      if (s.stretch) { t3.copy(s.p).addScaledVector(s.v, -s.stretch); ribbon(t3, s.p, size * 0.5, size, c, 0, fade * 1.6, s.cover); }
      else sprite(s.p, size, c, fade, s.cover, s.cell, s.rot);
    }
    for (const b of beams) {
      if (!b.on) continue;
      const k = b.age / b.life; b.age += dt; if (k >= 1) { b.on = false; continue; }
      const f = 1 - k, w = b.w * (0.5 + 0.5 * f);
      ribbon(b.a, b.b, w * 3.2, w * 3.2, b.c, f * 0.55, f * 0.8, 0.25);
      ribbon(b.a, b.b, w * 1.4, w * 1.4, b.c, f, f, 0.5);
      ribbon(b.a, b.b, w * 0.6, w * 0.6, WHITE, f * f, f, 0.8);
    }
    for (let i = trails.length - 1; i >= 0; i--) {
      const t = trails[i], L = t.pts.length; t.acc += dt;
      if (!t.stop) t.o.getWorldPosition(t3);
      if (t.acc > 0.022) {
        t.acc = 0;
        if (t.stop) { if (--t.n <= 1) { trails.splice(i, 1); continue; } }
        else { const last = t.pts.pop(); last.copy(t3); t.pts.unshift(last); t.n = Math.min(L, t.n + 1); }
      } else if (!t.stop && t.n) t.pts[0].copy(t3);
      for (let j = 0; j < t.n - 1; j++) {
        const a = 1 - j / L, b = 1 - (j + 1) / L;
        ribbon(t.pts[j], t.pts[j + 1], t.w * a, t.w * b, t.c, a * a * 0.9, b * b * 0.9, 0.25);
      }
    }
    updateSights(); updateMarks(dt, true);
    let n = 0;
    for (const d of chunks) {
      if (!d.on) continue;
      d.age += dt; const k = d.age / d.life; if (k >= 1) { d.on = false; continue; }
      d.v.y -= 5 * dt; d.p.addScaledVector(d.v, dt); d.q.premultiply(qt.setFromAxisAngle(d.ax, d.w * dt));
      debris.setMatrixAt(n, mat4.compose(d.p, d.q, sc.setScalar(d.s * Math.min(1, (1 - k) * 3)))); debris.setColorAt(n, d.col); n++;
    }
    debris.count = n; debris.visible = n > 0;
    if (n) { debris.instanceMatrix.needsUpdate = true; debris.instanceColor.needsUpdate = true; }
  }
  function flushFx() {
    qGeo.setDrawRange(0, q * 6); qMesh.visible = q > 0;
    if (!q) return;
    for (const k of ['position', 'uv', 'tint']) {
      const a = qGeo.attributes[k];
      if (a.clearUpdateRanges) { a.clearUpdateRanges(); a.addUpdateRange(0, q * 4 * a.itemSize); }
      a.needsUpdate = true;
    }
  }

  /* ================= models ================= */
  const live = new Set(), cache = new Map();
  // Light of the real room on painted parts. room eases toward roomTo, so 5 updates a second still look smooth.
  const room = new THREE.Color(1, 1, 1), roomTo = new THREE.Color(1, 1, 1), ROOM_FLOOR = 0.42;
  function setRoomLight(r, g, b) {
    if (!(Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b))) return;
    r = clamp01(r); g = clamp01(g); b = clamp01(b);
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    // A normal lit room averages about 0.2, so full brightness is reached at 0.4 and darkness stops at the floor.
    const f = ROOM_FLOOR + (1 - ROOM_FLOOR) * Math.min(1, Math.pow(l / 0.4, 0.6));
    const tint = (c) => (l < 0.004 ? 1 : 1 + 0.55 * (Math.min(1.7, Math.max(0.4, c / l)) - 1)); // part of the room's colour, never all of it
    roomTo.setRGB(f * tint(r), f * tint(g), f * tint(b));
  }
  const Z = new V3(0, 0, 1);

  class Model {
    constructor(kind, type, def, o = {}) {
      this.kind = kind; this.type = type; this.def = def;
      this.color = def.color; this.radius = def.radius;
      this.object3d = new THREE.Group(); this.object3d.name = `lw-${kind}-${type}`; this.object3d.userData.lw = this;
      this.rig = new THREE.Group(); this.object3d.add(this.rig); this.size = def.scale || 1; this.rig.scale.setScalar(this.size); this.opts = o;
      this.hullMat = hullMat(); this.glowMat = glowMat();
      this.t = rand(100); this.flash = 0; this.kick = 0; this.health = 1; this.charge = 0; this.chargeNow = 0; this.phase = 1; this.aim = 0; this.aiming = false; this.shield = false; this.spin = 0; this.spinNow = 0;
      this.smoke = 0; this.part = {}; this.muzzles = []; this.anchors = []; this.weakPoints = [];
      const key = kind + type;
      if (!cache.has(key)) cache.set(key, def.parts());
      const spec = cache.get(key);
      for (const [name, s] of Object.entries(spec)) {
        const g = new THREE.Group(); g.name = name;
        if (s.p) g.position.set(...s.p); if (s.r) g.rotation.set(...s.r);
        g.userData.home = g.position.clone();
        if (s.count) {
          for (const k of ['hull', 'glow']) if (s.geo[k]) {
            const im = new THREE.InstancedMesh(s.geo[k], k === 'hull' ? this.hullMat : this.glowMat, s.count);
            im.frustumCulled = false; g.add(im); g.userData[k] = im;
          }
        } else {
          if (s.geo.hull) g.add(new THREE.Mesh(s.geo.hull, this.hullMat));
          if (s.geo.glow) g.add(new THREE.Mesh(s.geo.glow, this.glowMat));
        }
        (s.in ? this.part[s.in] : this.rig).add(g); this.part[name] = g;
      }
      for (const a of def.anchors || []) {
        const o = new THREE.Object3D(); o.position.set(...a.p); this.part[a.in].add(o);
        this.anchors.push({ o, size: a.size, c: rgb(a.color ?? def.color), charge: a.charge ?? 0.6, b: a.b ?? 0.75, on: 1 });
      }
      for (const m of def.muzzles || []) { const o = new THREE.Object3D(); o.position.set(...m.p); this.part[m.in].add(o); this.muzzles.push(o); }
      for (const w of def.weak || []) {
        const o = new THREE.Object3D(); if (w.p) o.position.set(...w.p); this.part[w.in].add(o);
        const wp = { object3d: o, radius: w.radius * this.size, alive: true, name: w.in, break: () => this.breakWeak(wp) };
        this.weakPoints.push(wp);
      }
      if (def.init) def.init(this);
      live.add(this);
    }
    hit() { this.flash = 1; }
    setHealth(h) { this.health = clamp01(h); }
    setCharge(c) { this.charge = clamp01(c); }
    setPhase(n) { if (n !== this.phase) { this.phase = n; this.flash = 1; } }
    setShield(b) { this.shield = !!b; }
    setSpin(v) { this.spin = clamp01(v); }
    setAim(b) { this.aiming = !!b; }
    slash() { this.cut = 0; return this.duration || 0; }
    fire() { this.kick = 1; if (this.def.onFire) this.def.onFire(this); }
    breakWeak(w) {
      if (!w.alive) return; w.alive = false; this.flash = 1;
      w.object3d.getWorldPosition(t4); fx.explosion(t4.clone(), { size: w.radius * 2, color: this.color });
      const p = this.part[w.name]; for (const a of this.anchors) if (a.o.parent === p) a.on = 0;
      p.traverse((o) => { if (o.isMesh && o.material === this.glowMat) o.visible = false; });
    }
    // Blow up, remove from the scene and free it.
    explode(o = {}) {
      this.object3d.getWorldPosition(t4);
      fx.explosion(t4.clone(), { size: this.radius * 1.7, color: this.color, ...o });
      this.object3d.removeFromParent(); this.dispose();
    }
    update(dt) { if (!this.stepped) { this.stepped = true; this.step(dt); } }
    step(dt) {
      this.t += dt; this.flash *= Math.exp(-11 * dt); this.kick *= Math.exp(-(this.def.recover || 12) * dt);
      this.chargeNow = damp(this.chargeNow, this.charge, 10, dt); this.aim = damp(this.aim, this.aiming ? 1 : 0, 12, dt);
      { const w = this.flash * 3.2; this.hullMat.color.setRGB(room.r * 1.12 + w, room.g * 1.12 + w, room.b * 1.12 + w); }
      const low = this.health < 0.35 && this.kind !== 'blaster' && this.kind !== 'melee';
      const flick = low ? (Math.sin(this.t * 31) + Math.sin(this.t * 47) > 0.3 ? 0.35 : 1) : 1;
      this.power = flick * (0.92 + 0.08 * Math.sin(this.t * 5)) + this.chargeNow * 0.9 + this.flash * 1.5;
      this.glowMat.color.setScalar(this.power);
      if (this.def.tick) this.def.tick(this, dt);
      if (!this.shown()) return;
      for (const a of this.anchors) {
        if (!a.on) continue;
        a.o.getWorldPosition(t3); this.object3d.getWorldScale(sc);
        const s = a.size * this.size * sc.x * (1 + this.chargeNow * a.charge);
        t4.subVectors(camP, t3); const d = t4.length(); if (d > 1e-4) t3.addScaledVector(t4, Math.min(s * 0.45, d * 0.5) / d);
        sprite(t3, s, a.c, a.on * a.b * Math.min(1.3, this.power), 0.22, GLOW);
        if (this.chargeNow > 0.05 && a.charge > 0.5) sprite(t3, s * 0.4 * this.chargeNow, WHITE, this.chargeNow * 0.8, 0.3, FLARE, this.t * 2);
      }
      if (low && (this.smoke -= dt) < 0) {
        this.smoke = LOW ? 0.16 : 0.09; this.object3d.getWorldPosition(t3);
        randDir(dirV).multiplyScalar(this.radius * 0.4); t3.add(dirV); dirV.set(rand(-0.1, 0.1), 0.45, rand(-0.1, 0.1));
        emit(t3, dirV, { life: 0.9, s0: this.radius * 0.18, s1: this.radius * 0.6, c: [0.16, 0.16, 0.19], cell: SMOKE, b: 0.65, cover: 1, spin: rand(-1, 1) });
      }
    }
    shown() { let o = this.object3d; while (o) { if (!o.visible) return false; if (o === scene) return true; o = o.parent; } return !scene; }
    dispose() { live.delete(this); this.hullMat.dispose(); this.glowMat.dispose(); this.object3d.traverse((o) => { if (o.isInstancedMesh) o.dispose(); }); }
  }
  const K = (fn) => { const k = new Kit(); fn(k); return k.done(); };

  /* ---------- drones ---------- */
  const DRONES = {
    // Wisp: small, quick, one curious eye between two fans.
    scout: {
      color: C.scout, radius: 0.34,
      parts: () => {
        const rotor = K((k) => {
          for (let i = 0; i < 3; i++) k.add(top([[-0.012, 0.01], [0.016, 0.01], [0.02, 0.082], [-0.004, 0.086]], 0.006, 0.002), C.steel, { r: [0, i * TAU / 3, 0] });
          k.add(ball(0.016, 8, 6), C.dark);
        });
        return {
          body: { geo: K((k) => {
            k.add(turn([[0, -0.15], [0.03, -0.15], [0.075, -0.09], [0.1, 0], [0.088, 0.07], [0.062, 0.105], [0, 0.105]], 12), C.frame);
            const sh = [[0.05, -0.155], [0.095, -0.09], [0.122, 0], [0.11, 0.085], [0.094, 0.118], [0.084, 0.108], [0.1, 0]];
            k.add(turn(sh, 6, Math.PI * 0.62, Math.PI * 1.38), C.shell);
            k.add(turn(sh, 4, -Math.PI * 0.24, Math.PI * 0.24), C.shell2);
            k.add(turn([[0.05, 0.08], [0.078, 0.095], [0.074, 0.13], [0.056, 0.134], [0.052, 0.11]], 16), C.dark);
            k.light(ball(0.05, 14, 8), C.scout, { p: [0, 0, -0.103], s: [1, 1, 0.55] });
            k.add(disc(0.019, 0.006, 10), C.dark, { p: [0, 0, -0.131] });
            k.add(side([[-0.2, 0.05], [-0.09, 0.05], [-0.06, 0.09], [-0.19, 0.155]], 0.016, 0.005), C.shell);
            k.add(box(0.1, 0.022, 0.05), C.frame, { p: [0.14, 0.006, 0.01], r: [0, 0, 0.1], mirror: true });
            const duct = turn([[0.094, -0.022], [0.112, -0.026], [0.12, 0], [0.11, 0.026], [0.096, 0.022], [0.094, -0.022]], 18).rotateX(-Math.PI / 2);
            k.add(duct, C.shell, { p: [0.262, 0.02, 0.01], r: [0, 0, -0.16], mirror: true });
            k.light(hoop(0.119, 0.0045, 24, 4).rotateX(Math.PI / 2), C.scout, { p: [0.262, 0.02, 0.01], r: [0, 0, -0.16], mirror: true });
            k.add(box(0.014, 0.012, 0.2), C.frame, { p: [0.262, 0.012, 0.01], r: [0, 0, -0.16], mirror: true });
          }) },
          rotorL: { geo: rotor, p: [-0.262, 0.024, 0.01] }, rotorR: { geo: rotor, p: [0.262, 0.024, 0.01] },
        };
      },
      anchors: [{ in: 'body', p: [0, 0, -0.13], size: 0.13 }], muzzles: [{ in: 'body', p: [0, 0, -0.15] }],
      tick(m, dt) {
        m.part.rotorL.rotation.y += dt * 34; m.part.rotorR.rotation.y -= dt * 34;
        m.rig.rotation.set(Math.sin(m.t * 1.7) * 0.07, Math.sin(m.t * 0.9) * 0.16, Math.sin(m.t * 2.3) * 0.1); m.rig.position.y = Math.sin(m.t * 3.1) * 0.012;
      },
    },
    // Lancer: a hawk with forward-swept wings and two guns.
    striker: {
      color: C.striker, radius: 0.44, scale: 0.95,
      parts: () => {
        const wing = (sx) => K((k) => {
          const M = new THREE.Matrix4().makeScale(sx, 1, 1);
          k.add(top([[0, -0.16], [0.13, -0.13], [0.4, 0.16], [0.43, 0.34], [0.36, 0.25], [0.15, 0.07], [0, 0.08]], 0.032, 0.012), C.shell, { m: M });
          k.add(top([[0.02, -0.12], [0.11, -0.1], [0.3, 0.1], [0.14, 0.02], [0.02, 0.03]], 0.046, 0.008), C.frame, { m: M });
          k.light(top([[0.17, 0.082], [0.36, 0.262], [0.43, 0.352], [0.352, 0.278]], 0.014, 0.003), C.striker, { m: M });
          k.add(barrel(0.022, 0.26, 0.55, 10), C.dark, { p: [0.19, -0.045, -0.06], m: M });
          k.add(box(0.045, 0.045, 0.11), C.frame, { p: [0.19, -0.04, 0.05], m: M });
          k.light(disc(0.013, 0.003, 8), C.striker, { p: [0.19, -0.045, -0.174], m: M });
        });
        return {
          body: { geo: K((k) => {
            k.add(top([[0, 0.42], [0.05, 0.3], [0.1, 0.05], [0.12, -0.2], [0.07, -0.3], [-0.07, -0.3], [-0.12, -0.2], [-0.1, 0.05], [-0.05, 0.3]], 0.1, 0.034), C.frame);
            k.add(top([[0, 0.36], [0.036, 0.24], [0.066, 0], [0.04, -0.26], [-0.04, -0.26], [-0.066, 0], [-0.036, 0.24]], 0.05, 0.02), C.shell, { p: [0, 0.056, 0] });
            k.add(side([[-0.3, 0.06], [-0.1, 0.07], [-0.17, 0.12], [-0.33, 0.2]], 0.016, 0.005), C.shell, { p: [0.07, 0, 0], r: [0, 0, -0.45], mirror: true });
            k.light(top([[0.012, 0.35], [0.052, 0.2], [0.062, 0.2], [0.02, 0.39]], 0.03, 0.006), C.striker, { p: [0, 0.03, 0], mirror: true });
            k.add(turn([[0, -0.06], [0.04, -0.07], [0.052, 0], [0.04, 0.07], [0, 0.07]], 10), C.dark, { p: [0.06, 0, 0.28], mirror: true });
            k.light(disc(0.033, 0.004, 10), C.striker, { p: [0.06, 0, 0.352], r: [0, Math.PI, 0], mirror: true });
            k.add(side([[0.18, -0.04], [0.02, -0.04], [-0.12, -0.1], [-0.02, -0.11]], 0.03, 0.01), C.shell2);
          }) },
          wingL: { geo: wing(-1), p: [-0.08, 0, 0] }, wingR: { geo: wing(1), p: [0.08, 0, 0] },
        };
      },
      anchors: [{ in: 'body', p: [0.06, 0, 0.37], size: 0.12, charge: 0 }, { in: 'body', p: [-0.06, 0, 0.37], size: 0.12, charge: 0 }, { in: 'body', p: [0, 0.03, -0.34], size: 0.1, charge: 0.1 },
        { in: 'wingL', p: [-0.19, -0.045, -0.18], size: 0.05, charge: 2, b: 0.6 }, { in: 'wingR', p: [0.19, -0.045, -0.18], size: 0.05, charge: 2, b: 0.6 }],
      muzzles: [{ in: 'wingL', p: [-0.19, -0.045, -0.2] }, { in: 'wingR', p: [0.19, -0.045, -0.2] }],
      tick(m) {
        const f = 0.12 + Math.sin(m.t * 2.2) * 0.07 - m.chargeNow * 0.3;
        m.part.wingL.rotation.z = -f; m.part.wingR.rotation.z = f; m.rig.rotation.set(Math.sin(m.t * 1.3) * 0.05, 0, Math.sin(m.t * 1.1) * 0.12);
      },
    },
    // Bulwark: a flying door. Loses an armour plate at 75%, 50% and 25% health.
    tank: {
      color: C.tank, radius: 0.46, scale: 0.85,
      parts: () => {
        const armour = K((k) => {
          k.add(plate([[-0.2, -0.13], [0.2, -0.13], [0.27, 0.02], [0.17, 0.15], [-0.17, 0.15], [-0.27, 0.02]], 0.07, 0.022), C.shell);
          k.add(box(0.2, 0.05, 0.03), C.frame, { p: [0, 0.03, -0.035] });
          k.light(box(0.15, 0.014, 0.01), C.tank, { p: [0, 0.03, -0.052] });
        });
        const shieldDoor = (sx) => K((k) => {
          const M = new THREE.Matrix4().makeScale(sx, 1, 1);
          k.add(plate([[0.012, -0.33], [0.2, -0.33], [0.36, -0.06], [0.36, 0.1], [0.23, 0.33], [0.012, 0.33]], 0.05, 0.018), C.shell, { m: M });
          k.add(plate([[0.06, -0.24], [0.16, -0.24], [0.27, -0.03], [0.27, 0.06], [0.18, 0.22], [0.06, 0.22]], 0.066, 0.01), C.frame, { m: M });
          k.light(plate([[0.1, -0.17], [0.135, -0.17], [0.225, 0.015], [0.15, 0.155], [0.1, 0.155], [0.18, 0.015]], 0.076, 0.004), C.tank, { m: M });
        });
        const at = (a) => ({ geo: armour, p: [Math.sin(a) * 0.33, Math.cos(a) * 0.33, -0.2], r: [-0.42 * Math.cos(a), 0.42 * Math.sin(a), -a] });
        return {
          body: { geo: K((k) => {
            k.add(turn([[0, -0.32], [0.17, -0.32], [0.3, -0.2], [0.33, 0], [0.27, 0.15], [0, 0.17]], 6), C.frame);
            k.add(turn([[0.2, -0.33], [0.3, -0.26], [0.36, -0.12], [0.34, -0.06], [0.2, -0.2]], 6), C.shell2);
            for (const y of [0.3, -0.3]) {
              k.add(box(0.26, 0.06, 0.09), C.dark, { p: [0.32, y * 0.72, 0.08], r: [0, 0, y > 0 ? 0.6 : -0.6], mirror: true });
              k.add(turn([[0, -0.13], [0.075, -0.14], [0.1, -0.03], [0.085, 0.1], [0.04, 0.14], [0, 0.14]], 8), C.shell, { p: [0.45, y, 0.08], mirror: true });
              k.add(turn([[0, -0.03], [0.09, -0.03], [0.09, 0.02], [0, 0.02]], 8), C.dark, { p: [0.45, y, 0.15], mirror: true });
              k.light(disc(0.06, 0.006, 12), C.tank, { p: [0.45, y, 0.222], r: [0, Math.PI, 0], mirror: true });
              k.light(hoop(0.099, 0.006, 16, 4), C.tank, { p: [0.45, y, 0.09], mirror: true });
            }
          }) },
          gun: { geo: K((k) => {
            k.add(turn([[0, -0.1], [0.17, -0.1], [0.18, 0], [0.13, 0.08], [0.115, 0.2], [0.14, 0.21], [0.14, 0.28], [0.1, 0.29], [0.085, 0.2], [0, 0.2]], 14), C.dark);
            for (let i = 0; i < 3; i++) k.light(hoop(0.125 - i * 0.004, 0.007, 20, 4), C.tank, { p: [0, 0, -0.1 - i * 0.035] });
            k.light(disc(0.082, 0.006, 14), C.tank, { p: [0, 0, -0.21] });
          }), p: [0, 0, -0.12] },
          doorL: { geo: shieldDoor(-1), p: [0, 0, -0.52] }, doorR: { geo: shieldDoor(1), p: [0, 0, -0.52] },
          plate0: at(0), plate1: at(TAU / 3), plate2: at(-TAU / 3),
        };
      },
      anchors: [{ in: 'gun', p: [0, 0, -0.29], size: 0.2, charge: 1 }, ...[[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([x, y]) => ({ in: 'body', p: [0.45 * x, 0.3 * y, 0.24], size: 0.12, charge: 0 }))],
      muzzles: [{ in: 'gun', p: [0, 0, -0.32] }],
      init(m) { m.off = [0, 0, 0]; m.shut = 0; },
      tick(m, dt) {
        m.rig.rotation.set(Math.sin(m.t * 0.8) * 0.04, Math.sin(m.t * 0.6) * 0.06, 0); m.part.gun.position.z = -0.12 + m.kick * 0.1 + m.chargeNow * 0.03;
        m.shut = damp(m.shut, m.shield ? 1 : 0, 9, dt); const open = 1 - m.shut;
        for (const [n, sx] of [['doorL', -1], ['doorR', 1]]) { const d = m.part[n]; d.position.set(sx * open * 0.42, 0, -0.52 + open * 0.3); d.rotation.y = -sx * open * 1.25; }
        if (m.shut > 0.6 && m.shown()) { m.part.gun.getWorldPosition(t3); m.object3d.getWorldDirection(t4); t3.addScaledVector(t4, -0.55 * m.object3d.scale.x); sprite(t3, 0.33 * m.object3d.scale.x, rgb(C.tank), (m.shut - 0.6) * (0.5 + m.flash * 2.5), 0.25, HEX); }
        for (let i = 0; i < 3; i++) {
          const p = m.part['plate' + i], h = p.userData.home, gone = m.health < 0.76 - i * 0.25;
          if (gone && m.off[i] === 0) { p.getWorldPosition(t3); fx.impact(t3.clone(), { color: C.tank, size: 0.3 }); }
          m.off[i] = gone ? Math.min(1, m.off[i] + dt * 1.6) : 0;
          const k = m.off[i]; p.visible = k < 1;
          p.position.set(h.x * (1 + k * 2.2), h.y * (1 + k * 2.2) - k * k * 0.7, h.z - k * 0.4); p.scale.setScalar(1 - k * k); if (k) p.rotation.x += dt * 6;
        }
      },
    },
    // Cinder: a cracked shell over a bomb. Opens and spins up as setCharge rises.
    kamikaze: {
      color: C.kamikaze, radius: 0.36, scale: 1.12,
      parts: () => ({
        core: { geo: K((k) => k.light(new THREE.IcosahedronGeometry(0.12, 1), C.kamikaze)) },
        shell: { geo: K((k) => {
          k.add(shards(0.17, 0, 0.8, 0.07), C.frame);
          const p = new THREE.IcosahedronGeometry(1, 0).attributes.position, seen = new Set(), v = new V3();
          const spike = new THREE.ConeGeometry(0.034, 0.17, 4).translate(0, 0.085, 0);
          for (let i = 0; i < p.count; i++) {
            v.fromBufferAttribute(p, i); const id = v.toArray().map((x) => x.toFixed(2)).join(); if (seen.has(id)) continue; seen.add(id);
            const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), v));
            k.add(spike, C.shell, { p: v.clone().multiplyScalar(0.15).toArray(), r: [e.x, e.y, e.z] });
          }
        }) },
      }),
      anchors: [{ in: 'core', p: [0, 0, 0], size: 0.26, charge: 0.5 }], muzzles: [{ in: 'core', p: [0, 0, 0] }],
      tick(m, dt) {
        const s = m.part.shell, sp = 1.3 + m.chargeNow * 13; s.rotation.x += dt * sp; s.rotation.y += dt * sp * 0.7;
        s.scale.setScalar(1 + m.chargeNow * 0.35 + Math.sin(m.t * (4 + m.chargeNow * 22)) * 0.03);
        m.part.core.scale.setScalar(1 + m.chargeNow * 0.35 + Math.sin(m.t * 9) * 0.05);
      },
    },
    // Needle: a long barrel through a floating lens. The lens closes in as it charges.
    sniper: {
      color: C.sniper, radius: 0.38,
      parts: () => ({
        body: { geo: K((k) => {
          k.add(turn([[0, -0.26], [0.04, -0.27], [0.085, -0.17], [0.08, -0.02], [0.045, 0.06], [0, 0.07]], 8), C.frame);
          k.add(turn([[0.05, -0.27], [0.1, -0.17], [0.096, -0.02], [0.082, -0.03], [0.085, -0.16]], 8, Math.PI * 0.6, Math.PI * 1.4), C.shell);
          k.add(barrel(0.02, 0.4, 0.55, 10), C.dark, { p: [0, 0, -0.22] }); k.add(turn([[0.02, -0.03], [0.034, -0.02], [0.034, 0.02], [0.026, 0.035], [0.02, 0.03]], 8), C.shell, { p: [0, 0, -0.4] });
          for (let i = 0; i < 3; i++) {
            const M = new THREE.Matrix4().makeRotationZ(i * TAU / 3);
            k.add(side([[-0.2, 0.07], [-0.02, 0.07], [-0.1, 0.18], [-0.34, 0.34], [-0.26, 0.17]], 0.02, 0.007), C.shell, { m: M });
            k.light(side([[-0.2, 0.17], [-0.12, 0.17], [-0.325, 0.315]], 0.024, 0.002), C.sniper, { m: M });
          }
          k.add(barrel(0.026, 0.11, 0.7, 10), C.dark, { p: [0, 0.118, -0.03] }); k.light(disc(0.018, 0.003, 10), C.sniper, { p: [0, 0.118, -0.077] });
          k.light(disc(0.034, 0.005, 12), C.sniper, { p: [0, 0, 0.27], r: [0, Math.PI, 0] });
        }) },
        lens: { p: [0, 0, -0.3], geo: K((k) => { for (let i = 0; i < 3; i++) { const a = i * TAU / 3; k.add(arc(0.12, 0.155, a + 0.14, a + TAU / 3 - 0.14, 0.035, 0.01, 6), C.shell2); k.light(arc(0.112, 0.12, a + 0.2, a + TAU / 3 - 0.2, 0.02, 0.001, 6), C.sniper); } }) },
      }),
      anchors: [{ in: 'body', p: [0, 0, -0.44], size: 0.08, charge: 2, b: 0.6 }, { in: 'body', p: [0, 0.118, -0.08], size: 0.07, charge: 0.2 }, { in: 'body', p: [0, 0, 0.29], size: 0.12, charge: 0 }],
      muzzles: [{ in: 'body', p: [0, 0, -0.46] }],
      tick(m, dt) {
        const c = m.chargeNow, l = m.part.lens; l.rotation.z += dt * (0.7 + c * 11); l.scale.setScalar(1 - c * 0.42); l.position.z = -0.3 - c * 0.13;
        m.rig.rotation.z = Math.sin(m.t * 0.7) * 0.25 * (1 - c); m.rig.position.z = m.kick * 0.12;
      },
    },
    // Node: the crystal that keeps a boss shielded.
    node: {
      color: C.node, radius: 0.3,
      parts: () => ({
        core: { geo: K((k) => k.light(new THREE.OctahedronGeometry(0.1, 0), C.node, { s: [1, 1.5, 1] })) },
        cage: { geo: K((k) => {
          for (let i = 0; i < 4; i++) {
            const M = new THREE.Matrix4().makeRotationY(i * TAU / 4 + TAU / 8);
            k.add(side([[0.13, -0.05], [0.2, 0], [0.13, 0.05], [0.03, 0.26], [0.015, 0.21], [0.1, 0], [0.015, -0.21], [0.03, -0.26]], 0.045, 0.012), C.shell, { m: M });
            k.add(box(0.06, 0.05, 0.05), C.dark, { p: [0, 0, -0.18], m: M });
          }
        }) },
        ring: { geo: K((k) => { k.light(hoop(0.245, 0.008, 32, 4).rotateX(Math.PI / 2), C.node); for (let i = 0; i < 3; i++) k.add(box(0.03, 0.045, 0.07), C.frame, { p: [0, 0, -0.245], m: new THREE.Matrix4().makeRotationY(i * TAU / 3) }); }) },
      }),
      anchors: [{ in: 'core', p: [0, 0, 0], size: 0.24, charge: 0.6 }], muzzles: [{ in: 'core', p: [0, 0, 0] }],
      tick(m, dt) { m.part.cage.rotation.y += dt * 0.9; m.part.core.rotation.y -= dt * 2; m.part.core.scale.setScalar(1 + 0.08 * Math.sin(m.t * 4)); m.part.ring.rotation.set(Math.sin(m.t) * 0.35, m.part.ring.rotation.y - dt * 1.4, Math.cos(m.t * 0.8) * 0.3); },
    },
  };

  /* ---------- bosses ---------- */
  const neckN = 8, bezA = new V3(), bezB = new V3(), bezC = new V3(), bezD = new V3(), up = new V3();
  const BOSSES = {
    // The Warden: a watching eye inside three turning rings. Break the four emitters.
    warden: {
      color: C.warden, radius: 0.95, scale: 0.85,
      parts: () => {
        const pod = K((k) => {
          k.add(turn([[0, -0.15], [0.09, -0.16], [0.14, -0.05], [0.13, 0.06], [0.08, 0.14], [0, 0.14]], 8), C.frame);
          k.add(turn([[0.08, -0.17], [0.13, -0.15], [0.17, -0.04], [0.155, 0.07], [0.12, 0.06]], 8), C.shell);
          k.light(ball(0.075, 12, 8), C.warden, { p: [0, 0, -0.115] });
        });
        const pods = {};
        for (let i = 0; i < 4; i++) { const a = i * TAU / 4 + TAU / 8; pods['pod' + i] = { geo: pod, in: 'ring3', p: [Math.cos(a) * 1.08, Math.sin(a) * 1.08, 0] }; }
        return {
          core: { geo: K((k) => {
            k.light(ball(0.33, 18, 12), 0x3a1470);
            k.add(shards(0.4, 1, 0.9, 0.05, (c) => c.z > -0.74), C.shell);
            k.add(turn([[0.2, 0.3], [0.31, 0.3], [0.29, 0.4], [0.24, 0.43], [0.19, 0.38]], 20), C.dark);
            k.add(turn([[0, 0.28], [0.2, 0.3], [0.2, 0.33], [0, 0.35]], 20), C.dark);
            for (let i = 0; i < 8; i++) k.add(side([[0.3, 0.27], [0.46, 0.27], [0.41, 0.36], [0.28, 0.42]], 0.04, 0.012), C.frame, { m: new THREE.Matrix4().makeRotationZ(i * TAU / 8) });
          }) },
          eye: { in: 'core', p: [0, 0, -0.36], geo: K((k) => {
            k.light(hoop(0.15, 0.016, 28, 6), C.warden); k.light(ball(0.085, 16, 10), 0xe6d4ff, { s: [1, 1, 0.5] });
            for (let i = 0; i < 6; i++) k.light(box(0.012, 0.045, 0.008, 0.002), C.warden, { p: [Math.cos(i * TAU / 6) * 0.115, Math.sin(i * TAU / 6) * 0.115, 0], r: [0, 0, i * TAU / 6 + TAU / 4] });
          }) },
          ring1: { geo: K((k) => { for (let i = 0; i < 6; i++) { const a = i * TAU / 6; k.add(arc(0.56, 0.66, a + 0.07, a + TAU / 6 - 0.07, 0.09, 0.02, 5), C.frame); k.light(arc(0.6, 0.62, a + 0.2, a + TAU / 6 - 0.2, 0.1, 0.002, 4), C.warden); } }) },
          ring2: { geo: K((k) => { for (let i = 0; i < 4; i++) { const a = i * TAU / 4; k.add(arc(0.74, 0.87, a + 0.1, a + TAU / 4 - 0.1, 0.07, 0.022, 8), C.shell); k.add(arc(0.77, 0.84, a + 0.45, a + TAU / 4 - 0.45, 0.1, 0.012, 5), C.gold); } }) },
          ring3: { geo: K((k) => {
            for (let i = 0; i < 4; i++) {
              const a = i * TAU / 4 + TAU / 8;
              k.add(arc(1.0, 1.15, a + 0.2, a + TAU / 4 - 0.2, 0.11, 0.028, 9), C.shell); k.add(arc(1.03, 1.12, a + 0.13, a + TAU / 4 - 0.13, 0.07, 0.01, 8), C.dark);
              k.light(arc(1.066, 1.084, a + 0.3, a + TAU / 4 - 0.3, 0.12, 0.002, 7), C.warden);
              k.add(plate([[1.12, -0.12], [1.2, -0.05], [1.36, 0], [1.2, 0.05], [1.12, 0.12]], 0.05, 0.015), C.shell2, { m: new THREE.Matrix4().makeRotationZ(a + TAU / 8) });
            }
          }) }, ...pods,
        };
      },
      anchors: [{ in: 'eye', p: [0, 0, -0.05], size: 0.42, charge: 1.2 }, ...[0, 1, 2, 3].map((i) => ({ in: 'pod' + i, p: [0, 0, -0.17], size: 0.2, charge: 0.3 }))],
      muzzles: [{ in: 'eye', p: [0, 0, -0.12] }, ...[0, 1, 2, 3].map((i) => ({ in: 'pod' + i, p: [0, 0, -0.2] }))],
      weak: [0, 1, 2, 3].map((i) => ({ in: 'pod' + i, radius: 0.19 })),
      init(m) { if (!m.opts.pods) { for (let i = 0; i < 4; i++) { m.part['pod' + i].visible = false; m.anchors[i + 1].on = 0; } m.weakPoints.length = 0; m.muzzles.length = 1; } },
      tick(m, dt) {
        const s = 0.5 + m.phase * 0.35 + m.chargeNow * 2.5, p = m.part;
        p.ring3.rotation.z += dt * 0.32 * s; p.ring3.rotation.x = Math.sin(m.t * 0.7) * 0.14; p.ring3.rotation.y = Math.sin(m.t * 0.53) * 0.18;
        for (let i = 0; i < 4; i++) p['pod' + i].rotation.z = -p.ring3.rotation.z;
        p.ring2.rotation.x = 0.35 * m.phase * Math.sin(m.t * 0.6 * s); p.ring2.rotation.z -= dt * 0.55 * s;
        p.ring1.rotation.y += dt * 0.9 * s * (m.phase > 1 ? 1 : 0.35); p.ring1.rotation.x = 0.5;
        p.core.rotation.set(Math.sin(m.t * 0.9) * 0.1, Math.sin(m.t * 0.63) * 0.16, 0); p.eye.rotation.z += dt * (0.8 + m.chargeNow * 9); p.eye.scale.setScalar(1 + m.chargeNow * 0.18);
        m.rig.position.y = Math.sin(m.t * 1.1) * 0.04;
      },
    },
    // The Hydra: three heads on long necks. Each head is a weak point.
    hydra: {
      color: C.hydra, radius: 0.95,
      parts: () => {
        const head = K((k) => {
          k.add(top([[-0.1, -0.17], [0.1, -0.17], [0.16, -0.04], [0.1, 0.16], [0.035, 0.3], [-0.035, 0.3], [-0.1, 0.16], [-0.16, -0.04]], 0.1, 0.034), C.shell, { p: [0, 0.055, 0] });
          k.add(top([[-0.07, -0.14], [0.07, -0.14], [0.09, 0], [0.03, 0.2], [-0.03, 0.2], [-0.09, 0]], 0.05, 0.015), C.frame, { p: [0, 0.115, 0] });
          k.add(side([[-0.36, 0.2], [-0.02, 0.1], [0.08, 0.1], [-0.12, 0.17]], 0.035, 0.012), C.shell2, { p: [0.09, 0, 0], r: [0, 0, -0.35], mirror: true });
          k.add(ball(0.1, 10, 8), C.dark, { p: [0, 0, 0.08] });
          k.light(box(0.075, 0.022, 0.05, 0.005), C.hydra, { p: [0.103, 0.068, -0.1], r: [0.1, -0.42, -0.35], mirror: true });
          k.light(ball(0.05, 10, 8), C.hydra, { p: [0, -0.005, -0.1], s: [1, 0.6, 1.5] });
          for (const z of [-0.14, -0.2, -0.255]) k.add(new THREE.ConeGeometry(0.012, 0.05, 4), C.shell, { p: [0.05 - (z + 0.14) * -0.25, -0.012, z], r: [Math.PI, 0, 0], mirror: true });
        });
        const jaw = K((k) => {
          k.add(top([[-0.09, -0.02], [0.09, -0.02], [0.085, 0.12], [0.03, 0.27], [-0.03, 0.27], [-0.085, 0.12]], 0.045, 0.015), C.frame, { p: [0, -0.03, 0] });
          for (const z of [-0.13, -0.19, -0.235]) k.add(new THREE.ConeGeometry(0.011, 0.045, 4), C.shell, { p: [0.042 + (z + 0.13) * 0.25, 0.012, z], mirror: true });
        });
        const out = {
          body: { geo: K((k) => {
            k.light(ball(0.31, 16, 12), 0x6e1c08, { s: [1, 1.12, 1] });
            k.add(shards(0.4, 1, 0.9, 0.05, (c) => !(c.z < -0.55 && Math.abs(c.y) < 0.5)), C.frame, { s: [1, 1.15, 1.05] });
            k.add(shards(0.53, 0, 0.6, 0.045, (c) => c.z > -0.45), C.shell, { s: [1, 1.15, 1.05] });
            k.add(plate([[0, -0.2], [0.15, -0.08], [0.15, 0.08], [0, 0.2], [-0.15, 0.08], [-0.15, -0.08]], 0.08, 0.02), C.dark, { p: [0, 0, -0.37] });
            k.light(plate([[0, -0.12], [0.085, -0.045], [0.085, 0.045], [0, 0.12], [-0.085, 0.045], [-0.085, -0.045]], 0.04, 0.015), C.hydra, { p: [0, 0, -0.41] });
            for (let i = 0; i < 4; i++) k.add(side([[-0.3, 0.1 - i * 0.02], [-0.7 + i * 0.07, 0.3 - i * 0.22], [-0.42, -0.02 - i * 0.03]], 0.04, 0.012), C.shell2, { p: [0.12, 0.1 - i * 0.1, 0], r: [0, 0.4, 0], mirror: true });
          }) },
          neck: { count: neckN * 3, geo: K((k) => {
            k.add(turn([[0, -0.075], [0.07, -0.075], [0.095, -0.03], [0.095, 0.02], [0.06, 0.06], [0, 0.06]], 8), C.frame);
            k.add(turn([[0.08, -0.05], [0.112, -0.035], [0.118, 0.03], [0.085, 0.03]], 8, Math.PI * 0.55, Math.PI * 1.45), C.shell);
            k.light(hoop(0.073, 0.009, 14, 4), C.hydra, { p: [0, 0, -0.058] });
          }) },
        };
        for (let i = 0; i < 3; i++) { out['head' + i] = { geo: head }; out['jaw' + i] = { geo: jaw, in: 'head' + i, p: [0, -0.02, 0] }; }
        return out;
      },
      anchors: [{ in: 'body', p: [0, 0, -0.43], size: 0.3, charge: 0.4 }, ...[0, 1, 2].map((i) => ({ in: 'head' + i, p: [0, -0.01, -0.2], size: 0.15, charge: 1.4, b: 0.65 }))],
      muzzles: [0, 1, 2].map((i) => ({ in: 'head' + i, p: [0, -0.01, -0.34] })),
      weak: [0, 1, 2].map((i) => ({ in: 'head' + i, p: [0, 0.04, -0.05], radius: 0.22 })),
      init(m) { m.dead = [0, 0, 0]; },
      tick(m, dt) {
        const base = [[0, 0.36, 0], [-0.34, -0.06, 0], [0.34, -0.06, 0]], tip = [[0, 0.78, -0.42], [-0.86, 0.12, -0.5], [0.86, 0.12, -0.5]], bow = [[0, 1.0, 0.3], [-0.95, -0.42, 0.15], [0.95, -0.42, 0.15]];
        const { hull, glow } = m.part.neck.userData, sp = 0.8 + m.phase * 0.25;
        for (let i = 0; i < 3; i++) {
          const alive = m.weakPoints[i].alive; m.dead[i] = damp(m.dead[i], alive ? 0 : 1, 3, dt);
          const D = m.dead[i], ph = m.t * sp + i * 2.1, h = m.part['head' + i];
          bezA.set(...base[i]); bezC.set(...tip[i]);
          bezC.x += Math.sin(ph) * 0.13; bezC.y += Math.sin(ph * 1.37) * 0.12 - D * 0.65; bezC.z += Math.sin(ph * 0.8) * 0.12 + m.chargeNow * 0.2 - m.kick * 0.15 + D * 0.25;
          bezB.set(...bow[i]); bezB.x += Math.sin(ph * 0.9 + 1) * 0.1;
          for (let j = 0; j < neckN; j++) {
            const u = (j + 0.3) / neckN, a = (1 - u) * (1 - u), b = 2 * u * (1 - u), c = u * u;
            bezD.set(bezA.x * a + bezB.x * b + bezC.x * c, bezA.y * a + bezB.y * b + bezC.y * c, bezA.z * a + bezB.z * b + bezC.z * c);
            up.set((bezB.x - bezA.x) * (1 - u) + (bezC.x - bezB.x) * u, (bezB.y - bezA.y) * (1 - u) + (bezC.y - bezB.y) * u, (bezB.z - bezA.z) * (1 - u) + (bezC.z - bezB.z) * u).normalize().negate();
            mat4.compose(bezD, qt.setFromUnitVectors(Z, up), sc.setScalar(1.12 - u * 0.35));
            hull.setMatrixAt(i * neckN + j, mat4);
            if (!alive) mat4.scale(sc.setScalar(0.001)); glow.setMatrixAt(i * neckN + j, mat4);
          }
          h.position.copy(bezC); h.rotation.set(Math.sin(ph * 1.1) * 0.12 + D * -0.9, -bezC.x * 0.22 + Math.sin(ph * 0.7) * 0.15, Math.sin(ph) * 0.12 + D * 0.6);
          m.part['jaw' + i].rotation.x = -(0.16 + 0.07 * Math.sin(ph * 2) + m.chargeNow * 0.5 + D * 0.3);
        }
        hull.instanceMatrix.needsUpdate = true; glow.instanceMatrix.needsUpdate = true;
        m.rig.position.y = Math.sin(m.t * 0.9) * 0.05;
      },
    },
    // The Overlord: a crowned flagship. Doors open on its core from phase 2, the crown detaches in phase 3.
    overlord: {
      color: C.overlord, radius: 0.95, scale: 0.85,
      parts: () => {
        const blade = K((k) => {
          k.add(plate([[-0.07, 0], [0.07, 0], [0.105, 0.2], [0.03, 0.62], [0, 0.7], [-0.03, 0.62], [-0.105, 0.2]], 0.05, 0.018), C.shell);
          k.add(plate([[-0.04, 0.02], [0.04, 0.02], [0.05, 0.2], [0, 0.42], [-0.05, 0.2]], 0.066, 0.008), C.gold);
          k.light(plate([[-0.008, 0.1], [0.008, 0.1], [0.004, 0.54], [-0.004, 0.54]], 0.074, 0.002), C.overlord);
        });
        const gun = K((k) => {
          k.add(box(0.13, 0.13, 0.26), C.frame); k.add(box(0.16, 0.06, 0.2), C.shell, { p: [0, 0.07, 0.01] });
          k.add(barrel(0.04, 0.3, 0.6, 10), C.dark, { p: [0, -0.01, -0.22] }); k.light(hoop(0.043, 0.007, 14, 4), C.overlord, { p: [0, -0.01, -0.28] }); k.light(disc(0.024, 0.004, 10), C.overlord, { p: [0, -0.01, -0.345] });
        });
        const door = K((k) => {
          k.add(arc(0.02, 0.24, -Math.PI / 2 + 0.05, Math.PI / 2 - 0.05, 0.05, 0.016, 8), C.shell); k.add(box(0.1, 0.05, 0.03), C.gold, { p: [0.11, 0, -0.025] });
        });
        const out = {
          body: { geo: K((k) => {
            k.add(turn([[0, -0.95], [0.03, -0.9], [0.1, -0.55], [0.26, -0.3], [0.33, 0], [0.27, 0.28], [0.2, 0.4], [0, 0.42]], 10).rotateX(Math.PI / 2), C.frame);
            for (let i = 0; i < 5; i++) k.add(plate([[-0.07, -0.72], [0.07, -0.72], [0.13, -0.3], [0.13, 0.12], [0.06, 0.3], [-0.06, 0.3], [-0.13, 0.12], [-0.13, -0.3]], 0.05, 0.018), C.shell, { p: [0, 0, 0.3], m: new THREE.Matrix4().makeRotationY((i - 2) * 0.92) });
            for (const y of [-0.5, -0.62, -0.74]) k.light(hoop(0.16 + (y + 0.5) * 0.35, 0.011, 18, 4).rotateX(Math.PI / 2), C.overlord, { p: [0, y, 0] });
            // crescent hull, horns reaching toward the player
            const cres = (r0, r1, t) => { const s = new THREE.Shape(); const a0 = -0.42, a1 = Math.PI + 0.42; s.absarc(0, 0, r1, a0, a1, false); s.absarc(0, -0.16, r0, a1 - 0.12, a0 + 0.12, true); s.closePath(); return plate(s, t, 0.035, 18).rotateX(Math.PI / 2); };
            k.add(cres(0.92, 1.3, 0.13), C.frame); k.add(cres(0.97, 1.24, 0.2), C.shell);
            k.light(new THREE.TorusGeometry(1.305, 0.014, 4, 40, Math.PI + 0.7).rotateZ(-0.35).rotateX(Math.PI / 2), C.overlord);
            for (const a of [0.35, 0.9, Math.PI / 2]) {
              const M = new THREE.Matrix4().makeRotationY(-a);
              k.add(box(0.85, 0.07, 0.11), C.dark, { p: [0.68, 0, 0], m: M, mirror: a < 1.5 }); k.add(box(0.13, 0.12, 0.16), C.gold, { p: [1.1, 0.07, 0], m: M, mirror: a < 1.5 });
              k.add(side([[-0.16, 0.06], [0.05, 0.06], [-0.05, 0.13], [-0.24, 0.3]], 0.035, 0.01).rotateY(Math.PI / 2), C.shell2, { p: [1.05, 0.05, 0], m: M, mirror: a < 1.5 });
            }
            k.add(turn([[0.22, 0.24], [0.3, 0.22], [0.31, 0.34], [0.26, 0.37], [0.22, 0.35]], 20), C.dark); k.add(turn([[0, 0.24], [0.23, 0.26], [0, 0.27]], 20), C.dark);
          }) },
          core: { p: [0, 0, -0.3], geo: K((k) => { k.light(ball(0.13, 16, 12), 0xffd0da); k.light(hoop(0.185, 0.014, 26, 5), C.overlord); }) },
          doorL: { geo: door, p: [0, 0, -0.38], r: [0, 0, Math.PI] }, doorR: { geo: door, p: [0, 0, -0.38] },
          crown: { p: [0, 0.36, 0], geo: K((k) => { k.add(turn([[0.16, -0.05], [0.25, -0.04], [0.27, 0.03], [0.2, 0.06], [0.16, 0.05]], 12).rotateX(-Math.PI / 2), C.gold); k.light(hoop(0.268, 0.01, 24, 4).rotateX(Math.PI / 2), C.overlord); }) },
        };
        for (let i = 0; i < 6; i++) { out['arm' + i] = { in: 'crown', r: [0, i * TAU / 6, 0], geo: { hull: null, glow: null } }; out['blade' + i] = { in: 'arm' + i, p: [0, 0.04, 0.21], geo: blade }; }
        [[-1.13, -0.13, -0.42], [-0.86, -0.13, 0.28], [0.86, -0.13, 0.28], [1.13, -0.13, -0.42]].forEach((p, i) => { out['gun' + i] = { geo: gun, p }; });
        return out;
      },
      anchors: [{ in: 'core', p: [0, 0, -0.08], size: 0.45, charge: 1 }, { in: 'body', p: [0, -0.86, 0], size: 0.26, charge: 0 }, ...[0, 1, 2, 3].map((i) => ({ in: 'gun' + i, p: [0, -0.01, -0.37], size: 0.09, charge: 1.6 }))],
      muzzles: [{ in: 'core', p: [0, 0, -0.2] }, ...[0, 1, 2, 3].map((i) => ({ in: 'gun' + i, p: [0, -0.01, -0.4] }))],
      weak: [0, 1, 2, 3].map((i) => ({ in: 'gun' + i, radius: 0.2 })).concat([{ in: 'core', radius: 0.24 }]),
      init(m) { m.open = 0; m.lift = 0; },
      tick(m, dt) {
        const p = m.part; m.open = damp(m.open, m.phase >= 2 ? 1 : m.chargeNow * 0.6, 4, dt); m.lift = damp(m.lift, m.phase >= 3 ? 1 : 0, 2.5, dt);
        p.doorR.position.x = m.open * 0.2; p.doorL.position.x = -m.open * 0.2; p.doorR.rotation.y = -m.open * 1.1; p.doorL.rotation.y = m.open * 1.1;
        m.anchors[0].b = 0.15 + 0.7 * m.open; p.core.scale.setScalar(1 + 0.05 * Math.sin(m.t * 6) + m.chargeNow * 0.2);
        p.crown.rotation.y += dt * (0.25 + m.lift * 1.5); p.crown.position.y = 0.36 + m.lift * 0.14 + Math.sin(m.t * 1.4) * 0.015;
        for (let i = 0; i < 6; i++) { const b = p['blade' + i]; b.rotation.x = 0.28 + m.lift * 0.6 + Math.sin(m.t * 1.5 + i) * 0.05; b.position.z = 0.21 + m.lift * 0.22; }
        for (let i = 0; i < 4; i++) { p['gun' + i].rotation.set(Math.sin(m.t * 0.8 + i) * 0.09, Math.sin(m.t * 0.6 + i * 1.7) * 0.16, 0); if (!m.weakPoints[i].alive) p['gun' + i].rotation.x = -0.6; }
        m.rig.position.y = Math.sin(m.t * 0.7) * 0.06; m.rig.rotation.z = Math.sin(m.t * 0.5) * 0.03;
      },
    },
  };

  /* ---------- blasters. Grip is under the origin, barrel points -Z ---------- */
  const grip = (k, x = -0.075) => {
    k.add(side([[x - 0.052, -0.135], [x + 0.004, -0.145], [x + 0.032, -0.02], [x - 0.018, -0.01]], 0.036, 0.009), C.dark);
    k.add(side([[x - 0.045, -0.12], [x - 0.02, -0.125], [x + 0.002, -0.035], [x - 0.02, -0.03]], 0.042, 0.004), C.frame);
    k.add(side([[x + 0.03, -0.022], [x + 0.09, -0.022], [x + 0.084, -0.066], [x + 0.036, -0.074], [x + 0.028, -0.066], [x + 0.078, -0.06], [x + 0.081, -0.03], [x + 0.032, -0.03]], 0.012, 0.002), C.dark);
  };
  const BLASTERS = {
    pulse: {
      color: C.pulse, radius: 0.2, recover: 16,
      parts: () => ({
        frame: { geo: K((k) => {
          grip(k);
          k.add(side([[-0.15, -0.024], [0.1, -0.028], [0.15, -0.012], [0.15, 0.022], [-0.14, 0.022], [-0.165, 0]], 0.044, 0.01), C.frame);
          k.add(side([[-0.16, -0.012], [-0.075, -0.012], [-0.095, 0.012], [-0.155, 0.012]], 0.05, 0.004), C.shell);
          k.add(barrel(0.017, 0.12, 0.6, 12), C.dark, { p: [0, 0.016, -0.2] });
          for (let i = 0; i < 4; i++) k.light(hoop(0.0185, 0.0035, 16, 4), C.pulse, { p: [0, 0.016, -0.17 - i * 0.02] });
          k.add(turn([[0.012, -0.012], [0.026, -0.012], [0.028, 0.008], [0.021, 0.016], [0.012, 0.012]], 12), C.shell, { p: [0, 0.016, -0.262] });
          k.light(box(0.047, 0.012, 0.07, 0.003), C.pulse, { p: [0, 0.002, -0.05] });
        }) },
        slide: { geo: K((k) => {
          k.add(side([[-0.15, 0.024], [0.135, 0.024], [0.15, 0.04], [0.1, 0.058], [-0.08, 0.062], [-0.158, 0.048]], 0.05, 0.012), C.shell);
          for (let i = 0; i < 4; i++) k.add(side([[-0.13 + i * 0.015, 0.03], [-0.123 + i * 0.015, 0.03], [-0.118 + i * 0.015, 0.052], [-0.125 + i * 0.015, 0.052]], 0.053, 0.0015), C.dark);
          k.light(side([[-0.04, 0.036], [0.11, 0.036], [0.1, 0.042], [-0.045, 0.042]], 0.053, 0.001), C.pulse);
          k.add(box(0.026, 0.008, 0.05), C.dark, { p: [0, 0.066, 0.05] });
          for (const x of [-0.013, 0.013]) k.add(box(0.004, 0.026, 0.02, 0.001), C.dark, { p: [x, 0.081, 0.04] });
          k.add(box(0.03, 0.004, 0.02, 0.001), C.dark, { p: [0, 0.095, 0.04] }); k.light(box(0.003, 0.003, 0.003, 0.0006), C.pulse, { p: [0, 0.08, 0.034] });
        }) },
      }),
      anchors: [{ in: 'frame', p: [0, 0.016, -0.275], size: 0.05, charge: 1, b: 0.5 }], muzzles: [{ in: 'frame', p: [0, 0.016, -0.285] }],
      tick(m) { m.part.slide.position.z = m.kick * 0.045; },
    },
    scatter: {
      color: C.scatter, radius: 0.24, recover: 8,
      parts: () => ({
        frame: { geo: K((k) => {
          grip(k, -0.1);
          k.add(side([[-0.2, -0.03], [0.05, -0.034], [0.08, -0.01], [0.08, 0.042], [0.03, 0.062], [-0.13, 0.062], [-0.22, 0.02]], 0.066, 0.015), C.frame);
          k.add(side([[-0.18, 0.024], [0.02, 0.024], [0.045, 0.05], [0.015, 0.074], [-0.11, 0.074], [-0.19, 0.036]], 0.076, 0.013), C.shell);
          k.add(side([[-0.3, -0.045], [-0.2, -0.018], [-0.2, 0.022], [-0.3, 0.02]], 0.038, 0.01), C.dark);
          k.light(box(0.079, 0.01, 0.1, 0.003), C.scatter, { p: [0, 0.012, 0.05] });
          for (let i = 0; i < 3; i++) k.light(ball(0.012, 8, 6), C.scatter, { p: [0.036, -0.012, 0.0 + i * 0.03], mirror: true });
        }) },
        barrels: { p: [0, 0.018, -0.17], geo: K((k) => {
          for (let i = 0; i < 3; i++) {
            const a = i * TAU / 3 + TAU / 4, p = [Math.cos(a) * 0.026, Math.sin(a) * 0.026, 0];
            k.add(barrel(0.021, 0.21, 0.68, 12), C.dark, { p }); k.light(disc(0.0135, 0.003, 10), C.scatter, { p: [p[0], p[1], -0.085] });
            k.add(turn([[0.021, -0.01], [0.025, -0.01], [0.025, 0.012], [0.021, 0.014]], 12), C.shell, { p: [p[0], p[1], -0.095] });
          }
          k.light(hoop(0.05, 0.004, 22, 4), C.scatter, { p: [0, 0, 0.03] }); k.add(turn([[0.02, -0.012], [0.054, -0.012], [0.054, 0.012], [0.02, 0.012]], 14), C.frame, { p: [0, 0, 0.052] });
        }) },
        pump: { p: [0, -0.04, -0.15], geo: K((k) => { k.add(side([[-0.055, -0.024], [0.045, -0.024], [0.062, 0.008], [-0.06, 0.008]], 0.062, 0.012), C.shell2); for (let i = 0; i < 4; i++) k.add(box(0.066, 0.02, 0.007, 0.002), C.dark, { p: [0, -0.012, -0.03 + i * 0.02] }); }) },
      }),
      anchors: [{ in: 'barrels', p: [0, 0, -0.12], size: 0.08, charge: 1, b: 0.45 }], muzzles: [0, 1, 2].map((i) => ({ in: 'barrels', p: [Math.cos(i * TAU / 3 + TAU / 4) * 0.026, Math.sin(i * TAU / 3 + TAU / 4) * 0.026, -0.12] })),
      init(m) { m.turn = 0; m.turnTo = 0; }, onFire(m) { m.turnTo += TAU / 3; },
      tick(m, dt) { m.turn = damp(m.turn, m.turnTo, 9, dt); m.part.barrels.rotation.z = m.turn; m.part.pump.position.z = -0.15 + Math.sin(clamp01(m.kick * 1.1) * Math.PI) * 0.055; },
    },
    rail: {
      color: C.rail, radius: 0.32, recover: 6,
      parts: () => ({
        frame: { geo: K((k) => {
          grip(k, -0.13);
          k.add(side([[-0.24, -0.03], [0.0, -0.034], [0.05, -0.01], [0.05, 0.03], [-0.02, 0.054], [-0.2, 0.054], [-0.26, 0.02]], 0.05, 0.012), C.frame);
          k.add(side([[-0.36, -0.06], [-0.24, -0.016], [-0.24, 0.036], [-0.36, 0.03], [-0.375, 0]], 0.032, 0.01), C.shell);
          k.light(box(0.03, 0.012, 0.42, 0.004), 0xb9beff, { p: [0, 0.01, -0.22] });
          k.add(barrel(0.017, 0.15, 0.75, 12), C.dark, { p: [0, 0.088, 0.06] }); k.light(disc(0.012, 0.002, 12), C.rail, { p: [0, 0.088, -0.003] }); k.add(box(0.014, 0.03, 0.06), C.frame, { p: [0, 0.066, 0.06] });
          for (let i = 0; i < 5; i++) { k.add(box(0.07, 0.05, 0.007, 0.002), C.steel, { p: [0, 0.01, 0.0 + i * 0.022] }); }
          k.light(box(0.056, 0.026, 0.1, 0.004), C.rail, { p: [0, 0.01, 0.044] });
        }) },
        railT: { geo: K((k) => { k.add(side([[-0.03, 0.026], [0.42, 0.024], [0.46, 0.034], [0.36, 0.05], [0.0, 0.058]], 0.036, 0.008), C.shell); for (let i = 0; i < 6; i++) k.add(box(0.042, 0.014, 0.018, 0.003), C.dark, { p: [0, 0.031, -0.06 - i * 0.056] }); }) },
        railB: { geo: K((k) => { k.add(side([[-0.03, -0.006], [0.42, -0.004], [0.46, -0.014], [0.36, -0.03], [0.0, -0.038]], 0.036, 0.008), C.shell); for (let i = 0; i < 6; i++) k.add(box(0.042, 0.014, 0.018, 0.003), C.dark, { p: [0, -0.011, -0.06 - i * 0.056] }); }) },
      }),
      anchors: [{ in: 'frame', p: [0, 0.01, -0.45], size: 0.07, charge: 1.4, b: 0.5 }, { in: 'frame', p: [0, 0.01, -0.25], size: 0.09, charge: 0.4, b: 0.35 }], muzzles: [{ in: 'frame', p: [0, 0.01, -0.47] }],
      tick(m) { const o = m.chargeNow * 0.009 + m.kick * 0.012; m.part.railT.position.y = o; m.part.railB.position.y = -o; m.rig.position.x = m.chargeNow * Math.sin(m.t * 90) * 0.0012; },
    },
    // Six turning barrels over a drum of light cells. Small recoil, made for 14 shots a second.
    machinegun: {
      color: C.machinegun, radius: 0.3, recover: 30, soft: 0.28,
      parts: () => ({
        frame: { geo: K((k) => {
          grip(k, -0.13);
          k.add(side([[-0.24, -0.032], [0.06, -0.036], [0.085, -0.014], [0.085, 0.04], [0.05, 0.056], [-0.19, 0.056], [-0.25, 0.026]], 0.082, 0.016), C.frame);
          k.add(side([[-0.2, 0.016], [0.02, 0.016], [0.055, 0.046], [0.03, 0.068], [-0.15, 0.068], [-0.21, 0.044]], 0.094, 0.014), C.shell);
          k.add(side([[-0.33, -0.05], [-0.23, -0.02], [-0.23, 0.03], [-0.33, 0.034]], 0.05, 0.012), C.dark);
          k.add(box(0.05, 0.05, 0.09), C.dark, { p: [0, -0.034, -0.03] });
          for (let i = 0; i < 4; i++) k.light(box(0.097, 0.018, 0.012, 0.003), C.machinegun, { p: [0, 0.032, 0.02 + i * 0.026] });
          for (let i = 0; i < 3; i++) k.add(box(0.05, 0.007, 0.016, 0.002), C.dark, { p: [0, 0.07, 0.02 + i * 0.032] });
          // fixed cage around the barrels
          k.add(turn([[0.03, -0.02], [0.056, -0.02], [0.056, 0.016], [0.048, 0.022], [0.03, 0.022]], 14), C.dark, { p: [0, 0.012, -0.095] });
          k.add(turn([[0.045, -0.011], [0.054, -0.011], [0.054, 0.011], [0.045, 0.011], [0.045, -0.011]], 14), C.shell, { p: [0, 0.012, -0.27] });
          for (const a of [0.5, Math.PI - 0.5, -Math.PI / 2]) k.add(box(0.014, 0.012, 0.18, 0.003), C.shell2, { p: [Math.cos(a) * 0.051, 0.012 + Math.sin(a) * 0.051, -0.185], r: [0, 0, a] });
        }) },
        barrels: { p: [0, 0.012, -0.21], geo: K((k) => {
          for (let i = 0; i < 6; i++) {
            const a = i * TAU / 6 + TAU / 4, x = Math.cos(a) * 0.029, y = Math.sin(a) * 0.029;
            k.add(barrel(0.0115, 0.25, 0.62, 8), i % 2 ? C.steel : C.dark, { p: [x, y, 0] }); k.light(disc(0.0072, 0.002, 8), C.machinegun, { p: [x, y, -0.117] });
          }
          k.add(barrel(0.013, 0.2, 0.5, 8), C.frame); k.light(hoop(0.0415, 0.0028, 18, 4), C.machinegun, { p: [0, 0, -0.02] });
          k.add(turn([[0.012, -0.007], [0.043, -0.007], [0.043, 0.007], [0.012, 0.007]], 12), C.frame, { p: [0, 0, -0.085] });
        }) },
        drum: { p: [0, -0.078, -0.03], geo: K((k) => {
          k.add(turn([[0, -0.042], [0.05, -0.042], [0.058, -0.032], [0.058, 0.032], [0.05, 0.042], [0, 0.042]], 16).rotateY(Math.PI / 2), C.frame);
          k.add(turn([[0.05, -0.012], [0.061, -0.012], [0.061, 0.012], [0.05, 0.012]], 16).rotateY(Math.PI / 2), C.shell);
          for (let i = 0; i < 6; i++) { const a = i * TAU / 6; k.light(ball(0.0125, 8, 6), C.machinegun, { p: [0.041, Math.cos(a) * 0.034, Math.sin(a) * 0.034], s: [0.5, 1, 1], mirror: true }); }
          k.add(turn([[0, -0.047], [0.014, -0.047], [0.014, 0.047], [0, 0.047]], 8).rotateY(Math.PI / 2), C.gold);
        }) },
      }),
      anchors: [{ in: 'frame', p: [0, 0.03, -0.345], size: 0.04, charge: 0.2, b: 0.4 }], muzzles: [{ in: 'frame', p: [0, 0.041, -0.345] }],
      tick(m, dt) {
        m.spinNow = damp(m.spinNow, m.spin, 7, dt);
        m.part.barrels.rotation.z += m.spinNow * 14 * TAU / 6 * dt; // one barrel per shot at 14 shots a second
        m.part.drum.rotation.x += m.spinNow * 2.4 * dt; m.anchors[0].b = 0.25 + 0.45 * m.spinNow;
      },
    },
  };
  for (const d of Object.values(BLASTERS)) {
    const tick = d.tick;
    const soft = d.soft ?? 1; // recoil strength
    d.tick = (m, dt) => { const k = m.kick * soft; m.rig.position.set(0, k * 0.012, k * 0.05); m.rig.rotation.set(k * 0.16, 0, 0); tick(m, dt); };
  }

  /* ---------- melee ---------- */
  // Khukuri. Outline is [height, spine, edge]: forward is the cutting side, so the blade leans into the cut.
  // The bite near the handle is the kaudi, the notch every khukuri carries.
  const KHUKURI = [
    [0.062, -0.013, 0.014], [0.07, -0.0135, 0.0145], [0.0735, -0.014, 0.0145], [0.0755, -0.014, 0.0065], [0.079, -0.0145, 0.005], [0.0805, -0.0145, 0.0105], [0.0825, -0.0147, 0.0105], [0.084, -0.0148, 0.005], [0.0875, -0.015, 0.0065], [0.0895, -0.015, 0.0165],
    [0.105, -0.0162, 0.0185], [0.125, -0.017, 0.023], [0.145, -0.0165, 0.0295], [0.165, -0.014, 0.038], [0.185, -0.009, 0.048], [0.205, -0.001, 0.0585], [0.225, 0.0095, 0.069], [0.245, 0.0225, 0.079], [0.265, 0.0375, 0.088], [0.285, 0.0545, 0.0955], [0.303, 0.0715, 0.1015], [0.32, 0.0895, 0.107], [0.333, 0.105, 0.112], [0.34, 0.1145, 0.115],
  ];
  // Band of the blade between two widths (0 spine, 1 edge) with half-thickness at each side.
  function bladeBand(w0, w1, h0, h1, from = 0, to = KHUKURI.length - 1) {
    const out = [], at = (i, w, x) => { const [u, a, b] = KHUKURI[i]; return [x, u, -(a + (b - a) * w)]; };
    const quad = (a, b, c, d) => out.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (let i = from; i < to; i++) {
      quad(at(i, w0, h0), at(i, w1, h1), at(i + 1, w1, h1), at(i + 1, w0, h0));
      quad(at(i, w0, -h0), at(i + 1, w0, -h0), at(i + 1, w1, -h1), at(i, w1, -h1));
      if (w0 === 0) quad(at(i, 0, h0), at(i + 1, 0, h0), at(i + 1, 0, -h0), at(i, 0, -h0));
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); return g;
  }
  const pose = (p, r) => ({ p: new V3(...p), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(...r, 'YXZ')) });
  // Held upright, drawn back over the shoulder, swept across to the lower left, returned.
  const HOLD = pose([0.02, -0.07, 0], [-0.3, 0.95, -0.62]), BACK = pose([0.07, 0.13, 0.05], [0.15, 0.75, -0.75]), MID = pose([-0.07, 0.06, -0.1], [-0.95, 0.55, 0.2]), DOWN = pose([-0.19, -0.1, -0.04], [-1.35, 0.75, 1.35]);
  const SWING = 0.36, KEYS = [[0, HOLD], [0.07, BACK], [0.18, DOWN], [0.21, DOWN], [SWING, HOLD]];
  const swA = new V3(), swB = new THREE.Quaternion();
  function swingAt(t, p, qo) {
    t = Math.min(SWING, Math.max(0, t)); let i = 0; while (i < KEYS.length - 2 && t > KEYS[i + 1][0]) i++;
    const [t0, a] = KEYS[i], [tb, b] = KEYS[i + 1]; let k = (t - t0) / (tb - t0); 
    if (i === 1) { // the cut itself: one smooth curve bent toward MID
      p.lerpVectors(a.p, MID.p, k).lerp(swA.lerpVectors(MID.p, b.p, k), k); qo.slerpQuaternions(a.q, MID.q, k).slerp(swB.slerpQuaternions(MID.q, b.q, k), k); return;
    }
    k = k * k * (3 - 2 * k);
    p.lerpVectors(a.p, b.p, k); qo.slerpQuaternions(a.q, b.q, k);
  }
  const swP = new V3(), swQ = new THREE.Quaternion(), sw = Array.from({ length: 4 }, () => new V3());
  const MELEE = {
    khukuri: {
      color: C.khukuri, radius: 0.24,
      parts: () => ({
        body: { geo: K((k) => {
          k.add(bladeBand(0, 0.58, 0.0042, 0.0038), C.blade);
          k.add(bladeBand(0.58, 0.9, 0.0038, 0.0012), C.steel);
          k.add(bladeBand(0.9, 1, 0.0012, 0.0002), C.edge);
          k.add(bladeBand(0.16, 0.22, 0.0046, 0.0046, 10, 20), C.dark); k.add(bladeBand(0.3, 0.34, 0.0045, 0.0045, 10, 19), C.dark); // grooves along the spine
          const lathe = (pts, seg = 14) => turn(pts, seg).rotateX(Math.PI / 2), oval = { s: [0.74, 1, 1] };
          k.add(lathe([[0, 0.05], [0.0185, 0.05], [0.0195, 0.056], [0.017, 0.066], [0, 0.066]]), C.brass, oval);
          k.add(lathe([[0, -0.062], [0.0225, -0.062], [0.019, -0.045], [0.0155, -0.022], [0.0165, -0.008], [0.0165, 0.012], [0.0158, 0.03], [0.018, 0.05], [0, 0.05]], 16), C.wood, { ...oval, smooth: true });
          for (const y of [-0.012, 0.004]) k.add(lathe([[0.012, y - 0.0022], [0.0178, y - 0.0022], [0.0186, y], [0.0178, y + 0.0022], [0.012, y + 0.0022]]), C.brass, oval); // ring pair in the grip
          k.add(lathe([[0.012, -0.0075], [0.0195, -0.0075], [0.0195, -0.0005], [0.012, -0.0005]]), C.wood, oval);
          k.add(lathe([[0, -0.07], [0.02, -0.069], [0.0245, -0.064], [0.0235, -0.0605], [0, -0.0605]]), C.brass, oval);
          k.add(new THREE.OctahedronGeometry(0.007, 0), C.brass, { p: [0, -0.071, 0], s: [1, 0.6, 1.4] });
        }) },
        glow: { geo: K((k) => k.light(bladeBand(0.95, 1.04, 0.0016, 0.0008, 10), C.khukuri)) }, // the edge lights up only in a swing
      }),
      muzzles: [{ in: 'body', p: [0, 0.33, -0.108] }],
      init(m) { m.cut = SWING; m.hitAt = 0.12; m.duration = SWING; },
      tick(m, dt) {
        m.cut = Math.min(SWING, m.cut + dt); const busy = m.cut < SWING;
        swingAt(m.cut, m.rig.position, m.rig.quaternion);
        if (!busy) { m.rig.position.y += Math.sin(m.t * 1.7) * 0.003; }
        m.part.glow.visible = busy && m.cut > 0.05;
        if (!m.part.glow.visible || !m.shown()) return;
        // trail: the blade's own path over the last moments, worked out from the swing, so it is smooth at any frame rate
        m.object3d.updateWorldMatrix(true, false); const n = 12, step = 0.0075;
        for (let i = 0; i <= n; i++) {
          const t = m.cut - i * step; if (t < 0.06) break;
          swingAt(Math.min(t, 0.18), swP, swQ);
          const a = sw[(i % 2) * 2], b = sw[(i % 2) * 2 + 1];
          a.set(0, 0.17, -0.04).applyQuaternion(swQ).add(swP).applyMatrix4(m.object3d.matrixWorld); b.set(0, 0.338, -0.114).applyQuaternion(swQ).add(swP).applyMatrix4(m.object3d.matrixWorld);
          if (!i) continue;
          const pa = sw[((i - 1) % 2) * 2], pb = sw[((i - 1) % 2) * 2 + 1], f0 = 1 - (i - 1) / n, f1 = 1 - i / n, c = rgb(C.khukuri);
          sheet(pa, pb, b, a, c, 0, f0 * 0.8, f1 * 0.8, 0, 0.75); ribbon(pb, b, 0.003, 0.003, WHITE, f0, f1, 0.8);
        }
      },
    },
  };

  /* ---------- projectiles ---------- */
  const PROJECTILES = {
    rocket: {
      color: C.rocket, radius: 0.08,
      parts: () => ({ body: { geo: K((k) => {
        k.add(turn([[0, -0.11], [0.026, -0.11], [0.03, -0.07], [0.03, 0.05], [0, 0.05]], 12), C.shell);
        k.add(turn([[0.03, 0.045], [0.036, 0.05], [0.034, 0.08], [0.018, 0.13], [0, 0.145]], 12), C.frame); k.light(hoop(0.0325, 0.004, 18, 4), C.rocket, { p: [0, 0, -0.045] });
        k.add(turn([[0.031, -0.03], [0.034, -0.03], [0.034, 0], [0.031, 0]], 12), C.dark);
        for (let i = 0; i < 4; i++) k.add(side([[-0.125, 0.025], [-0.045, 0.025], [-0.085, 0.075], [-0.14, 0.08]], 0.009, 0.003), C.frame, { m: new THREE.Matrix4().makeRotationZ(i * TAU / 4 + TAU / 8) });
        k.light(disc(0.021, 0.004, 10), 0xffd9a0, { p: [0, 0, 0.112], r: [0, Math.PI, 0] });
      }) } }),
      anchors: [{ in: 'body', p: [0, 0, 0.13], size: 0.13, b: 1 }], tick(m, dt) { m.rig.rotation.z += dt * 7; m.anchors[0].size = 0.12 + 0.03 * Math.sin(m.t * 60); },
    },
    grenade: {
      color: C.grenade, radius: 0.06,
      parts: () => ({ body: { geo: K((k) => {
        k.light(ball(0.037, 12, 8), 0x6f8a1e); k.add(shards(0.043, 0, 0.84, 0.05), C.frame); k.light(hoop(0.045, 0.0045, 22, 5).rotateX(Math.PI / 2), C.grenade);
        k.add(turn([[0, 0.034], [0.018, 0.034], [0.018, 0.058], [0.012, 0.064], [0, 0.064]], 10).rotateX(Math.PI / 2), C.shell); k.add(side([[-0.012, 0.058], [0.02, 0.062], [0.05, 0.02], [0.044, 0.016], [0.016, 0.052]], 0.012, 0.002), C.gold);
      }) } }),
      anchors: [{ in: 'body', p: [0, 0, 0], size: 0.1 }], tick(m) { const b = Math.pow(0.5 + 0.5 * Math.sin(m.t * (7 + m.chargeNow * 30)), 4); m.glowMat.color.setScalar(0.5 + b * 1.4); m.anchors[0].b = 0.12 + 0.5 * b; },
    },
    flashbang: {
      color: C.flashbang, radius: 0.06,
      parts: () => ({ body: { geo: K((k) => {
        k.light(turn([[0, -0.045], [0.022, -0.045], [0.022, 0.045], [0, 0.045]], 10).rotateX(Math.PI / 2), C.flashbang);
        for (const y of [-0.05, 0.05]) k.add(turn([[0, -0.012], [0.03, -0.012], [0.034, -0.004], [0.034, 0.006], [0.028, 0.012], [0, 0.012]], 12).rotateX(Math.PI / 2), C.shell, { p: [0, y, 0] });
        for (let i = 0; i < 6; i++) k.add(box(0.012, 0.09, 0.007, 0.002), C.frame, { p: [0, 0, 0.028], m: new THREE.Matrix4().makeRotationY(i * TAU / 6) });
        k.add(turn([[0.021, -0.006], [0.031, -0.006], [0.031, 0.006], [0.021, 0.006]], 12).rotateX(Math.PI / 2), C.gold); k.add(box(0.02, 0.02, 0.02), C.dark, { p: [0, 0.07, 0] });
        k.add(side([[-0.008, 0.086], [0.03, 0.086], [0.058, 0.01], [0.051, 0.008], [0.026, 0.078], [-0.008, 0.078]], 0.012, 0.002), C.gold);
      }) } }),
      anchors: [{ in: 'body', p: [0, 0, 0], size: 0.09, b: 0.5 }],
    },
  };

  const maker = (kind, table) => (type, o) => { if (!table[type]) throw new Error(`Lightwars visuals: no ${kind} called "${type}". Try: ${Object.keys(table).join(', ')}`); return new Model(kind, type, table[type], o); };

  return {
    version: 3, colors: C, fx, setRoomLight,
    types: { drone: Object.keys(DRONES), boss: Object.keys(BOSSES), blaster: Object.keys(BLASTERS), projectile: Object.keys(PROJECTILES), melee: Object.keys(MELEE) },
    drone: maker('drone', DRONES), boss: maker('boss', BOSSES), blaster: maker('blaster', BLASTERS), projectile: maker('projectile', PROJECTILES), melee: maker('melee', MELEE),
    // Build every model now, so nothing hitches when it first appears mid-fight.
    preload() { for (const [k, t] of [['drone', DRONES], ['boss', BOSSES], ['blaster', BLASTERS], ['projectile', PROJECTILES], ['melee', MELEE]]) for (const [n, d] of Object.entries(t)) if (!cache.has(k + n)) cache.set(k + n, d.parts()); },
    update(dt) {
      dt = Math.min(dt, 0.05); q = 0; room.lerp(roomTo, 1 - Math.exp(-6 * dt)); debris.material.color.copy(room); updateFx(dt);
      for (const m of live) { if (!m.stepped) m.step(dt); m.stepped = false; }
      flushFx();
    },
    dispose() {
      for (const m of [...live]) { m.object3d.removeFromParent(); m.dispose(); }
      for (const s of cache.values()) for (const p of Object.values(s)) { p.geo.hull?.dispose(); p.geo.glow?.dispose(); }
      cache.clear(); trails.length = 0; sights.length = 0; qMesh.removeFromParent(); debris.removeFromParent(); qGeo.dispose(); qMat.dispose(); chunkGeo.dispose(); debris.material.dispose(); debris.dispose(); matcap.dispose(); atlas.dispose();
    },
  };
}
window.LWVisuals = { createVisuals };

})();
