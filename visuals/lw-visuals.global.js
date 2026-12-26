(() => {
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
const HERE = document.currentScript?.src || location.href; // where this file is, to find human.bin beside it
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
    shell: 0xb4b5ab, shell2: 0x8b8d84, frame: 0x7c8285, dark: 0x202325, steel: 0xb6babb, gold: 0xc79a4a,
    slate: 0x3a4042, olive: 0x5d6350, black: 0x4d5255, bore: 0x050505, bright: 0xd6d9d8, rubber: 0x1b1c1c, red: 0x9c2a22, copper: 0xb87349,
    scout: 0xffa52e, striker: 0xff4260, tank: 0xff7420, kamikaze: 0xff2446, sniper: 0xff4fb0, node: 0xff4260,
    warden: 0xa066ff, hydra: 0xff5a24, overlord: 0xff2f5e,
    pulse: 0xd2ff3c, scatter: 0x4dffa6, rail: 0x7d86ff, machinegun: 0xd2ff3c, sight: 0xd2ff3c,
    khukuri: 0xd2ff3c, wood: 0x74492a, brass: 0xc9a050, night: 0x3a3d40, sand: 0xa58d66, blade: 0xb9bdbe, edge: 0xe9ecec,
    rocket: 0xff8a2a, grenade: 0xd2ff3c, flashbang: 0xeaf6ff, pickup: 0x59d8ff,
  };

  /* ---------- textures made in code ---------- */
  // What each colour is made of: [kind, roughness, metalness]. Kinds: 0 paint over metal, 1 machined metal, 2 polymer, 3 wood, 4 polished.
  const PAINT = 0, METAL = 1, POLYMER = 2, WOOD = 3, POLISHED = 4;
  const SURF = new Map([
    [C.shell, [PAINT, 0.5, 0]], [C.shell2, [PAINT, 0.55, 0]], [C.slate, [PAINT, 0.48, 0]], [C.olive, [PAINT, 0.62, 0]], [C.red, [PAINT, 0.45, 0]], [C.night, [PAINT, 0.5, 0]], [C.sand, [POLYMER, 0.66, 0]],
    [C.frame, [METAL, 0.44, 1]], [C.steel, [METAL, 0.32, 1]], [C.gold, [METAL, 0.3, 1]], [C.brass, [METAL, 0.26, 1]], [C.copper, [METAL, 0.3, 1]], [C.bright, [METAL, 0.2, 1]], [C.black, [METAL, 0.38, 1]],
    [C.dark, [POLYMER, 0.62, 0]], [C.rubber, [POLYMER, 0.85, 0]], [C.bore, [POLYMER, 1, 0]], [C.wood, [WOOD, 0.42, 0]], [C.blade, [POLISHED, 0.24, 1]], [C.edge, [POLISHED, 0.1, 1]],
  ]);
  // One tiling texture gives every surface its grain. R fine grain, G long streaks, B blotches, A scratches and dents.
  function detailTexture() {
    const n = LOW ? 128 : 256, d = new Uint8Array(n * n * 4);
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const lattice = (gx, gy) => { // smooth noise that repeats at the edges
      const g = Float32Array.from({ length: gx * gy }, rnd), out = new Float32Array(n * n);
      for (let y = 0; y < n; y++) {
        const fy = y / n * gy, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty), r0 = (y0 % gy) * gx, r1 = ((y0 + 1) % gy) * gx;
        for (let x = 0; x < n; x++) {
          const fx = x / n * gx, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx), a = x0 % gx, b = (x0 + 1) % gx;
          out[y * n + x] = (g[r0 + a] * (1 - sx) + g[r0 + b] * sx) * (1 - sy) + (g[r1 + a] * (1 - sx) + g[r1 + b] * sx) * sy;
        }
      }
      return out;
    };
    const f1 = lattice(n / 2, n / 2), f2 = lattice(n / 4, n / 4), s1 = lattice(4, n / 2), s2 = lattice(9, n / 4), s3 = lattice(3, 18), b1 = lattice(5, 5), b2 = lattice(12, 12), b3 = lattice(34, 34), b4 = lattice(n / 3 | 0, n / 3 | 0);
    const cuts = new Float32Array(n * n);
    for (let i = 0; i < 46; i++) { // thin scratches, a few long, most short
      let x = rnd() * n, y = rnd() * n; const a = rnd() * TAU, l = n * (i < 7 ? 0.3 + rnd() * 0.3 : 0.03 + rnd() * 0.1), h = 0.35 + rnd() * 0.65, bend = (rnd() - 0.5) * 0.01;
      for (let t = 0; t < l; t++) {
        x += Math.cos(a + bend * t); y += Math.sin(a + bend * t); const k = h * Math.sin(t / l * Math.PI);
        const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
        for (const [dx, dy, w] of [[0, 0, (1 - fx) * (1 - fy)], [1, 0, fx * (1 - fy)], [0, 1, (1 - fx) * fy], [1, 1, fx * fy]]) { const o = (((yi + dy) % n + n) % n) * n + ((xi + dx) % n + n) % n; cuts[o] = Math.max(cuts[o], w * k * 1.3); }
      }
    }
    for (let i = 0; i < n * n; i++) {
      d[i * 4] = 255 * (f1[i] * 0.6 + f2[i] * 0.4); d[i * 4 + 1] = 255 * (s1[i] * 0.45 + s2[i] * 0.3 + s3[i] * 0.25);
      d[i * 4 + 2] = 255 * clamp01((b1[i] * 0.36 + b2[i] * 0.27 + b3[i] * 0.2 + b4[i] * 0.17 - 0.5) * 1.5 + 0.5); d[i * 4 + 3] = 255 * clamp01(cuts[i]);
    }
    const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = LOW ? 1 : 4; t.needsUpdate = true;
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
    return tagEdges(g, (nx, ny, nz) => { const z = Math.abs(nz); return z > 0.2 && z < 0.97; });
  }
  // Marks chamfers, where paint wears through first.
  function tagEdges(g, worn) {
    const n = g.attributes.normal, e = new Float32Array(n.count);
    for (let i = 0; i < n.count; i++) e[i] = worn(n.getX(i), n.getY(i), n.getZ(i), i) ? 1 : 0;
    g.setAttribute('edge', new THREE.BufferAttribute(e, 1)); return g;
  }
  // Same outline with every corner rounded off by r.
  function soft(pts, r) {
    const s = new THREE.Shape(), n = pts.length;
    pts.forEach((p, i) => {
      const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
      const ka = Math.min(r, la * 0.48) / la, kb = Math.min(r, lb * 0.48) / lb;
      const x0 = p[0] + (a[0] - p[0]) * ka, y0 = p[1] + (a[1] - p[1]) * ka, x1 = p[0] + (b[0] - p[0]) * kb, y1 = p[1] + (b[1] - p[1]) * kb;
      if (i) s.lineTo(x0, y0); else s.moveTo(x0, y0); s.quadraticCurveTo(p[0], p[1], x1, y1);
    });
    s.closePath(); return s;
  }
  const box = (w, h, d, b = Math.min(w, h, d) * 0.18) => plate([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], d, b);
  // Outline drawn as [forward, up], extruded sideways. For guns and fins.
  const side = (pts, thick, bevel) => plate(pts, thick, bevel).rotateY(Math.PI / 2);
  // Outline drawn as [right, forward], extruded upwards. For wings and hulls.
  const top = (pts, thick, bevel) => plate(pts, thick, bevel).rotateX(-Math.PI / 2);
  // Solid of revolution about Z. Profile is [radius, forward], listed back to front.
  function turn(profile, seg = 12, a0 = 0, a1 = TAU) {
    if (LOW) seg = Math.min(seg, 14); else if (seg >= 12 && seg < 20) seg = Math.round(seg * 1.4);
    const g = new THREE.LatheGeometry(profile.map((p) => new THREE.Vector2(p[0], p[1])), seg, a0, a1 - a0).toNonIndexed();
    g.computeVertexNormals(); // faces only: Kit works out which edges are smooth
    const big = Math.max(...profile.map((p) => p[0])), P = g.attributes.position;
    const e = new Float32Array(P.count); // short slanted steps are chamfers
    for (let i = 0; i < P.count; i += 3) {
      const r = [0, 1, 2].map((k) => Math.hypot(P.getX(i + k), P.getZ(i + k))), y = [0, 1, 2].map((k) => P.getY(i + k));
      const dr = Math.max(...r) - Math.min(...r), dy = Math.max(...y) - Math.min(...y);
      if (dr > big * 0.01 && dy > big * 0.01 && Math.hypot(dr, dy) < big * 0.13) e[i] = e[i + 1] = e[i + 2] = 1;
    }
    g.setAttribute('edge', new THREE.BufferAttribute(e, 1));
    return g.rotateX(-Math.PI / 2);
  }
  const barrel = (r, len, bore = 0.6, seg = 12) => turn([[0, -len / 2], [r, -len / 2], [r, len / 2 - r * 0.2], [r * 0.85, len / 2], [r * bore, len / 2], [r * bore, len / 2 - r * 0.8], [0, len / 2 - r * 0.8]], seg);
  const disc = (r, thick = 0.004, seg = 16) => turn([[0, -thick], [r, -thick], [r, thick * 0.3], [r * 0.7, thick], [0, thick]], seg);
  const hoop = (r, t, seg = 24, tube = 8) => new THREE.TorusGeometry(r, t, tube, seg);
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
      list.push({ geo, m, color, surf: o.surf, grain: !!o.grain });
      if (o.mirror) list.push({ geo, m: new THREE.Matrix4().makeScale(-1, 1, 1).multiply(m), color, surf: o.surf, grain: !!o.grain });
      return this;
    }
    light(geo, color, o = {}) { return this.add(geo, color, { ...o, glow: true }); }
    static merge(list) {
      if (!list.length) return null;
      let total = 0;
      const gs = list.map((it) => { const g = it.geo.index ? it.geo.toNonIndexed() : it.geo.clone(); total += g.attributes.position.count; return g; });
      const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2), tone = new Uint8Array(total * 4), surf = new Uint8Array(total * 4);
      let at = 0;
      list.forEach((it, li) => {
        const g = gs[li], E = g.attributes.edge?.array, n = g.attributes.position.count;
        g.applyMatrix4(it.m);
        const P = g.attributes.position.array;
        if (it.m.determinant() < 0) for (let i = 0; i < n; i += 3) for (let j = 0; j < 3; j++) { const a = (i + 1) * 3 + j, b = (i + 2) * 3 + j, t = P[a]; P[a] = P[b]; P[b] = t; }
        pos.set(P, at * 3); Kit.normals(P, nor, at * 3);
        const [kind, rough, metal] = it.surf || SURF.get(it.color) || [PAINT, 0.5, 0], r = it.color >> 16 & 255, gr = it.color >> 8 & 255, bl = it.color & 255, ou = (li * 0.377) % 1, ov = (li * 0.619) % 1;
        for (let i = 0; i < n; i += 3) {
          const o = i * 3, ax = P[o + 3] - P[o], ay = P[o + 4] - P[o + 1], az = P[o + 5] - P[o + 2], bx = P[o + 6] - P[o], by = P[o + 7] - P[o + 1], bz = P[o + 8] - P[o + 2];
          const nx = Math.abs(ay * bz - az * by), ny = Math.abs(az * bx - ax * bz), nz = Math.abs(ax * by - ay * bx);
          for (let k = 0; k < 3; k++) {
            const x = P[o + k * 3], y = P[o + k * 3 + 1], z = P[o + k * 3 + 2], v = at + i + k;
            let a = nz > nx && nz > ny ? x : z, b = nx >= ny && nx >= nz ? y : nz > ny ? y : x; if (it.grain) [a, b] = [b, a];
            uv[v * 2] = a + ou; uv[v * 2 + 1] = b + ov; // metres, so grain is the same size on every piece
            tone[v * 4] = r; tone[v * 4 + 1] = gr; tone[v * 4 + 2] = bl; tone[v * 4 + 3] = E && E[i + k] ? 255 : 0;
            surf[v * 4] = rough * 255; surf[v * 4 + 1] = metal * 255; surf[v * 4 + 2] = kind * 32; surf[v * 4 + 3] = (li * 61) % 256;
          }
        }
        at += n; g.dispose();
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      g.setAttribute('tone', new THREE.BufferAttribute(tone, 4, true)); g.setAttribute('surf', new THREE.BufferAttribute(surf, 4, true));
      g.computeBoundingSphere();
      return g;
    }
    // Smooth where faces meet gently, crisp where they don't. Weighted by area, so a one-step chamfer shades like a rounded edge.
    static normals(P, out, at) {
      const nt = P.length / 9, F = new Float32Array(nt * 3), U = new Float32Array(nt * 3), cell = new Map(), id = new Int32Array(nt * 3), q = (x) => Math.round(x * 5e3) + 32768;
      for (let t = 0; t < nt; t++) {
        const o = t * 9, ax = P[o + 3] - P[o], ay = P[o + 4] - P[o + 1], az = P[o + 5] - P[o + 2], bx = P[o + 6] - P[o], by = P[o + 7] - P[o + 1], bz = P[o + 8] - P[o + 2];
        const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, l = Math.hypot(x, y, z) || 1;
        F[t * 3] = x; F[t * 3 + 1] = y; F[t * 3 + 2] = z; U[t * 3] = x / l; U[t * 3 + 1] = y / l; U[t * 3 + 2] = z / l;
        for (let k = 0; k < 3; k++) { const p = o + k * 3, key = (q(P[p]) * 65536 + q(P[p + 1])) * 65536 + q(P[p + 2]); let c = cell.get(key); if (!c) cell.set(key, c = []); c.push(t); id[t * 3 + k] = 0; }
      }
      for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) {
        const p = t * 9 + k * 3, c = cell.get((q(P[p]) * 65536 + q(P[p + 1])) * 65536 + q(P[p + 2]));
        let x = 0, y = 0, z = 0;
        for (const j of c) if (U[t * 3] * U[j * 3] + U[t * 3 + 1] * U[j * 3 + 1] + U[t * 3 + 2] * U[j * 3 + 2] > 0.62) { x += F[j * 3]; y += F[j * 3 + 1]; z += F[j * 3 + 2]; }
        const l = Math.hypot(x, y, z) || 1; out[at + p] = x / l; out[at + p + 1] = y / l; out[at + p + 2] = z / l;
      }
    }
    done() { return { hull: Kit.merge(this.lists.hull), glow: Kit.merge(this.lists.glow) }; }
  }

  /* ---------- materials ---------- */
  const atlas = atlasTexture(), detail = detailTexture();
  const tiny = (d, w = 1) => { const t = new THREE.DataTexture(d, w, w, THREE.RGBAFormat); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
  const roomPix = new Uint8Array(16 * 16 * 4).fill(128), roomTex = tiny(roomPix, 16), noVol = new THREE.Data3DTexture(new Uint8Array([0, 0]), 1, 1, 1);
  noVol.format = THREE.RGFormat; noVol.needsUpdate = true;
  // Shared by every model. The lamp is up and to the left of where the player first faces.
  const shared = { detail: { value: detail }, roomMap: { value: roomTex }, roomMix: { value: 0 }, lamp: { value: new V3(-0.42, 0.8, 0.43).normalize() },
    // What the camera picture says about the light: colour from above, from the floor, how much the right side outshines the left, how strong the lamp is, and picture noise.
    skyC: { value: new THREE.Color(1, 1, 1) }, floorC: { value: new THREE.Color(1, 1, 1) }, lean: { value: 0 }, key: { value: 1 }, grain: { value: new THREE.Vector2(0, 0) } };
  const hullVert = `
    attribute vec4 tone; attribute vec4 surf; attribute vec3 cell;
    varying vec3 vN, vW, vC, vA, vAn, vAl; varying vec4 vS; varying vec2 vUv; varying float vE;
    uniform vec3 lamp;
    #ifdef FINISH
      varying vec3 vP;
    #endif
    void main() {
      #ifdef FINISH
        vP = position;
      #endif
      vec3 p = position, n = normal; vC = pow(tone.rgb, vec3(2.2)); vE = tone.a; vS = surf; vUv = uv;
      #ifdef USE_INSTANCING
        p = (instanceMatrix * vec4(p, 1.0)).xyz; n = mat3(instanceMatrix) * n;
      #endif
      #ifdef USE_INSTANCING_COLOR
        vC *= instanceColor;
      #endif
      vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz; mat3 M = mat3(modelMatrix); vN = M * (n / vec3(dot(M[0], M[0]), dot(M[1], M[1]), dot(M[2], M[2]))); // right even when the gun is squeezed for the zoom
      vA = cell; if (surf.z * 8.0 > 4.4) vA = vec3(uv, 0.0); vAn = normal; vAl = normalize(lamp * mat3(modelMatrix));
      gl_Position = projectionMatrix * viewMatrix * w;
    }`;
  // Lit by a made-up room: ceiling, floor, a window-shaped lamp and a cool strip behind. It ignores the scene's own lights, so models look the same everywhere.
  const hullFrag = `
    precision highp sampler3D;
    uniform sampler2D detail, roomMap; uniform sampler3D vol;
    #ifdef FINISH
      varying vec3 vP; uniform vec4 fin; uniform vec3 finA, finB, finC;
      float h31(vec3 p) { p = fract(p * vec3(0.1031, 0.1130, 0.1371)); p += dot(p, p.yzx + 3.33); return fract((p.x + p.y) * p.z); }
      float cloud(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h31(i), h31(i + vec3(1, 0, 0)), f.x), mix(h31(i + vec3(0, 1, 0)), h31(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(h31(i + vec3(0, 0, 1)), h31(i + vec3(1, 0, 1)), f.x), mix(h31(i + vec3(0, 1, 1)), h31(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
    #endif
    uniform vec3 volStep, tint, lamp; uniform float tile, flash, wear, roomMix, fade, lean, key; uniform vec3 fadeColor, skyC, floorC; uniform vec2 grain;
    varying vec3 vN, vW, vC, vA, vAn, vAl; varying vec4 vS; varying vec2 vUv; varying float vE;
    float pane(vec3 r, vec3 d, vec3 x, vec2 size, float blur) {
      float k = dot(r, d); if (k < 0.02) return 0.0; vec3 y = cross(d, x); vec2 q = abs(vec2(dot(r, x), dot(r, y)) / k);
      vec2 e = smoothstep(size + blur, max(size - blur, vec2(-0.3)), q); return e.x * e.y;
    }
    vec3 room(vec3 r, float a, float lit) {
      float w = 0.06 + a * 0.8;
      vec3 c = mix(vec3(0.17, 0.155, 0.14) * floorC, vec3(0.62, 0.64, 0.66) * skyC, smoothstep(-w, w, r.y));
      c += vec3(0.32, 0.33, 0.34) * smoothstep(0.35 - w, 0.95 + w, r.y);
      float clutter = texture2D(detail, vec2(atan(r.x, r.z) * 0.159, r.y * 0.35 + 0.5)).b; // things standing about the room
      c *= mix(1.0, 0.45 + 1.1 * smoothstep(0.3, 0.7, clutter), (1.0 - smoothstep(0.1, 0.6, a)) * smoothstep(0.75, 0.2, abs(r.y)));
      vec3 lx = normalize(cross(lamp, vec3(0.0, 1.0, 0.0)));
      float mull = 1.0 - 0.75 * (1.0 - smoothstep(0.015, 0.03, abs(dot(r, lx) / max(dot(r, lamp), 0.05)))) * (1.0 - smoothstep(0.08, 0.25, a));
      c += lit * key * mull * vec3(5.2, 5.0, 4.6) * pane(r, lamp, lx, vec2(0.34, 0.24), 0.03 + a * 1.1) / (1.0 + a * a * 9.0);
      c += mix(vec3(1.5, 1.75, 2.0), vec3(0.8) * skyC, roomMix) * pane(r, normalize(vec3(0.75, 0.25, -0.6)), vec3(0.0, 1.0, 0.0), vec2(0.7, 0.1), 0.04 + a) / (1.0 + a * a * 5.0);
      if (roomMix > 0.0) { vec3 v = mat3(viewMatrix) * r; c *= mix(vec3(1.0), texture2D(roomMap, v.xy * 0.46 + 0.5).rgb * 2.0, roomMix); }
      return c;
    }
    void main() {
      vec3 V = normalize(cameraPosition - vW), N = normalize(vN); if (dot(N, V) < 0.0 && !gl_FrontFacing) N = -N;
      vec2 uv = vUv * tile; vec4 d = texture2D(detail, uv); float big = texture2D(detail, uv * 0.23 + 0.31).b;
      
      #ifdef DISSOLVE
        float burn = d.b * 0.55 + big * 0.3 + d.r * 0.15 - fade * 1.15 + 0.1; if (fade > 0.001 && burn < 0.0) discard;
      #endif
      float kind = floor(vS.z * 8.0 + 0.4), rough = vS.x, metal = vS.y, bump = 0.0; vec3 c = vC;
      #ifdef FINISH
        c = mix(c, min(c * 1.5 + 0.012, vec3(0.8)), vE * 0.5 * step(kind, 2.5) * step(dot(c, vec3(0.333)), 0.25)); // corners catch the light
        float bright = dot(c, vec3(0.333));
        if (fin.x > 0.5 && rough < 0.8 && (kind < 0.5 || (kind > 1.5 && kind < 3.5) || (fin.y > 0.5 && (kind < 1.5 || kind > 3.5) && bright > 0.45) || (fin.z > 0.5 && kind < 1.5 && vP.z > -0.075 && vP.z < 0.24 && vP.y > -0.035 && vP.y < 0.064))) {
          bool plain = kind > 1.5 && kind < 2.5 && bright < 0.03; vec3 q = vP + 7.0, f = plain ? finB : finA; if (kind > 2.5 || kind > 0.5 && kind < 1.5) { kind = 0.0; metal = 0.0; rough = 0.5; }
          if (fin.x < 1.5) {}
          else if (fin.x < 2.5) { float n = cloud(q * 34.0) * 0.65 + cloud(q * 81.0) * 0.35, n2 = cloud(q * 29.0 + 17.0) * 0.7 + cloud(q * 74.0) * 0.3; f = mix(mix(finA, finB, smoothstep(0.545, 0.56, n)), finC, smoothstep(0.6, 0.615, n2)); rough = 0.62; }
          else if (fin.x < 3.5) { float n = cloud(vec3(q.x * 30.0, q.y * 95.0 + q.z * 40.0, q.z * 18.0)) * 0.8 + cloud(q * 120.0) * 0.2; f = mix(finA, mix(finC, finB, step(0.5, cloud(q * 12.0))), smoothstep(0.56, 0.6, n) * (plain ? 0.0 : 0.85)); if (plain) f = finB; rough = 0.66; }
          else if (fin.x < 4.5) { vec2 w = vUv * 210.0, u = fract(w), o2 = floor(w); float t = mod(o2.x + o2.y, 2.0), r = t > 0.5 ? abs(u.x - 0.5) : abs(u.y - 0.5), far = 1.0 - smoothstep(0.25, 0.8, fwidth(w.x) + fwidth(w.y)); f = mix(finA, mix(finB, finC, (1.0 - r * 2.0) * (0.45 + 0.55 * t)), far); rough = 0.3; }
          else if (fin.x < 5.5) { if (plain) f = finB; else { kind = 1.0; metal = 1.0; rough = 0.24; f = mix(finA, finC, 0.35 * cloud(q * 40.0)); } }
          else { vec3 g = floor(q * 210.0) / 210.0; float n = cloud(g * 40.0) * 0.6 + cloud(g * 95.0) * 0.4; f = n > 0.57 ? finB : n < 0.41 ? finC : finA; rough = 0.55; }
          c = f;
        }
      #endif
      // how closed in this spot is, and whether the lamp reaches it
      vec3 an = normalize(vAn); if (vS.z * 8.0 > 4.4) an *= 0.0; float near = texture(vol, vA + an * volStep * 1.7).r, wide = texture(vol, vA + an * volStep * 3.6).g;
      float ao = clamp(1.0 - near * 0.95, 0.0, 1.0) * clamp(1.12 - wide * 2.3, 0.0, 1.0), lit = 1.0;
      #ifdef SOFT_SHADOW
        vec3 lp = vA + an * volStep * 1.6; float o = 0.0;
        o += texture(vol, lp + vAl * volStep * 1.5).r; o += texture(vol, lp + vAl * volStep * 3.0).r; o += texture(vol, lp + vAl * volStep * 5.0).r; o += texture(vol, lp + vAl * volStep * 8.0).r;
        lit = exp(-o * 1.7);
      #endif
      if (kind < 0.5) { // paint: faded, scuffed, chipped to bare metal on the edges
        float n = d.b * 0.7 + big * 0.3, chip = smoothstep(0.0, 0.05, vE * wear * 0.5 - n); float line = smoothstep(0.45, 0.8, d.a) * wear;
        c *= 0.86 + 0.22 * big + 0.06 * (d.r - 0.5); c = mix(c, c * vec3(0.55, 0.5, 0.43), smoothstep(0.75, 0.2, ao) * 0.55);
        rough += (d.b - 0.5) * 0.3 + (d.r - 0.5) * 0.12; bump = d.r * 0.25 - line * 0.8;
        c = mix(c, c * 1.35 + 0.03, line * 0.6);
        float rim = smoothstep(0.0, 0.05, vE * wear * 0.5 - n + 0.06); c = mix(c, c * 0.45, rim * (1.0 - chip) * 0.7);
        c = mix(c, vec3(0.46, 0.45, 0.43), chip); metal = chip; rough = mix(rough, 0.34 + d.r * 0.2, chip); bump -= chip * 1.2;
      } else if (kind < 1.5) { // machined metal: streaks, stains, bright edges
        c *= 0.82 + 0.3 * d.g; c = mix(c, min(c * 1.9 + 0.08, vec3(0.8)), vE * wear * smoothstep(0.75, 0.35, d.b)); c *= mix(1.0, 0.8, smoothstep(0.55, 0.8, big));
        rough += (d.g - 0.5) * 0.26 + (big - 0.5) * 0.3; bump = d.g * 0.5 - d.a * 0.6; c = mix(c, min(c * 1.6, vec3(0.8)), smoothstep(0.5, 0.9, d.a) * 0.6);
      } else if (kind < 2.5) { // moulded polymer: fine grain, rubbed shiny on corners
        c *= 0.85 + 0.3 * d.r; rough += (d.r - 0.5) * 0.2 + (big - 0.5) * 0.18 - vE * 0.16 * wear; c += vE * 0.012; bump = d.r * 0.55;
      } else if (kind < 3.5) { // oiled wood
        float g = d.g * 0.7 + texture2D(detail, uv * vec2(0.35, 0.45)).g * 0.6; c *= 0.35 + 1.05 * smoothstep(0.35, 0.9, g); c = mix(c, c * vec3(1.12, 0.97, 0.82), big); rough += (0.6 - g) * 0.35; bump = g * 0.7;
      } else if (kind > 4.5) { // gloves and sleeves: sculpted, so the creases are already dark
        ao = vS.w; vec2 st = vA.xy; float far = 1.0 - smoothstep(0.25, 0.9, fwidth(st.y) * 330.0);
        if (kind < 5.5) { c *= 0.78 + 0.34 * d.b + 0.22 * (d.r - 0.5); rough += (d.b - 0.5) * 0.22; bump = d.b * 0.9 + d.r * 0.5; } // leather: fine creases
        else if (kind < 6.5) { vec2 q = st * vec2(120.0, 330.0); q.x += step(0.5, fract(q.y * 0.5)) * 0.5; vec2 k = abs(fract(q) - 0.5); float h = 1.0 - smoothstep(0.18, 0.5, max(k.x, k.y)); c *= mix(0.92, 0.7 + 0.42 * h, far) * (0.88 + 0.24 * big); bump = h * 1.1 * far; } // knit
        else { vec2 q = st * vec2(150.0, 420.0); float h = abs(sin((q.x + q.y) * 3.1416)); c *= mix(0.9, 0.76 + 0.26 * h, far) * (0.84 + 0.3 * big + 0.1 * (d.b - 0.5)); bump = h * 0.6 * far + d.b * 0.4; } // twill
        c *= mix(0.62, 1.0, ao);
      } else { rough += (d.g - 0.5) * 0.14 + (big - 0.5) * 0.12 + d.a * 0.15; c *= 0.9 + 0.16 * d.g; bump = -d.a * 0.35 + d.g * 0.1; }
      #ifdef BUMP
        vec3 px = dFdx(vW), py = dFdy(vW), r1 = cross(py, N), r2 = cross(N, px); float det = dot(px, r1), hs = 0.00028 * bumpSize;
        float sharp = 1.0 - smoothstep(0.35, 1.2, length(fwidth(uv)) * 60.0); // fades out before it can shimmer
        vec3 grad = sign(det) * (dFdx(bump) * r1 + dFdy(bump) * r2) * hs * sharp; N = normalize(abs(det) * N - grad);
      #endif
      rough = clamp(rough, 0.07, 1.0); float nv = clamp(dot(N, V), 0.02, 1.0); vec3 R = reflect(-V, N);
      vec3 f0 = mix(vec3(0.04), c, metal), diff = c * (1.0 - metal);
      vec4 k0 = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04); float k1 = min(k0.x * k0.x, exp2(-9.28 * nv)) * k0.x + k0.y; vec2 fg = vec2(-1.04, 1.04) * k1 + k0.zw;
      vec3 vNow = mat3(viewMatrix) * N, amb = mix(vec3(0.2, 0.18, 0.16) * floorC, vec3(0.62, 0.64, 0.67) * skyC, N.y * 0.5 + 0.5) + vec3(0.16, 0.19, 0.22) * (1.0 - roomMix) * max(0.0, dot(N, vec3(0.75, 0.25, -0.6)));
      amb *= 1.0 + (0.35 * (1.0 - key) + lean * vNow.x * 0.55);
      vec3 E = amb * ao + vec3(1.2, 1.16, 1.08) * key * max(0.0, dot(N, lamp) * 0.86 + 0.14 * (1.0 - key)) * lit;
      float so = clamp(pow(nv + ao, exp2(-16.0 * rough - 1.0)) - 1.0 + ao, 0.0, 1.0);
      vec3 col = diff * E + room(R, rough, lit) * (f0 * fg.x + fg.y) * so;
      col *= tint; col = mix(col, vec3(1.0, 0.97, 0.92), clamp(flash * 0.75, 0.0, 0.85));
      col = col * (1.0 + col * 0.12) / (1.0 + col * 0.42); // soft shoulder, like a camera
      #ifdef DISSOLVE
        if (fade > 0.001) col += (fadeColor * 1.6 + 0.35) * smoothstep(0.075, 0.0, burn);
      #endif
      if (grain.x > 0.0) { col = col * (1.0 - 0.6 * grain.x) + grain.x * 0.05 * tint; col *= 1.0 + grain.x * 1.6 * (fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy * 0.5) + grain.y, vec2(0.06711056, 0.00583715)))) - 0.5); } // a phone picture is never perfectly clean or perfectly black
      gl_FragColor = vec4(col, 1.0);
      #include <colorspace_fragment>
    }`;
  const VOL = LOW ? 36 : 56;
  function hullMat({ vol, tile = 6, wear = 1, bump = true, dissolve = false, finish = false, color = 0xffffff } = {}) {
    const m = new THREE.ShaderMaterial({
      uniforms: { ...shared, vol: { value: vol ? vol.tex : noVol }, volStep: { value: vol ? vol.step : new V3() }, tint: { value: new THREE.Color(1, 1, 1) }, flash: { value: 0 }, tile: { value: tile }, wear: { value: wear }, fade: { value: 0 }, fadeColor: { value: new THREE.Color(color) } },
      vertexShader: hullVert, fragmentShader: hullFrag.replaceAll('bumpSize', (6 / tile).toFixed(3)), side: THREE.DoubleSide, defines: { ...(LOW ? {} : { SOFT_SHADOW: '' }), ...(bump && !LOW ? { BUMP: '' } : {}), ...(dissolve ? { DISSOLVE: '' } : {}), ...(finish ? { FINISH: '' } : {}) },
    });
    if (finish) Object.assign(m.uniforms, { fin: { value: new THREE.Vector4() }, finA: { value: new THREE.Color() }, finB: { value: new THREE.Color() }, finC: { value: new THREE.Color() } });
    m.color = m.uniforms.tint.value; return m;
  }
  // Lit parts: a bright core behind coloured glass.
  function glowMat() {
    const m = new THREE.ShaderMaterial({
      uniforms: { color: { value: new THREE.Color(1, 1, 1) } }, toneMapped: false,
      vertexShader: `attribute vec4 tone; varying vec3 vC, vN, vV; void main() { vec3 p = position, n = normal;
        #ifdef USE_INSTANCING
          p = (instanceMatrix * vec4(p, 1.0)).xyz; n = mat3(instanceMatrix) * n;
        #endif
        vec4 v = modelViewMatrix * vec4(p, 1.0); vC = pow(tone.rgb, vec3(2.2)); vN = normalMatrix * n; vV = -v.xyz; gl_Position = projectionMatrix * v; }`,
      fragmentShader: `uniform vec3 color; varying vec3 vC, vN, vV; void main() { float k = abs(dot(normalize(vN), normalize(vV))); vec3 c = vC * color; c = c * (0.45 + 0.6 * k) + dot(c, vec3(0.33)) * 0.55 * k * k * k; gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
    });
    m.color = m.uniforms.color.value; return m;
  }
  // Rough 3D picture of a finished model: which space is filled. Shading reads it for dirt, contact shadow and self shadow.
  function bakeVolume(spec) {
    const items = [], lo = new V3(1e9, 1e9, 1e9), hi = lo.clone().negate(), mats = {}, p = new V3(), one = new V3(1, 1, 1);
    const place = (name) => mats[name] ||= (() => { const q = spec[name], m = new THREE.Matrix4().compose(new V3(...(q.bake || q.p || [0, 0, 0])), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(q.r || [0, 0, 0]))), one); return q.in ? m.premultiply(place(q.in)) : m; })();
    for (const name of Object.keys(spec)) for (const g of [spec[name].geo.hull, spec[name].geo.glow]) {
      if (!g) continue; if (spec[name].count) { g.setAttribute('cell', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3)); continue; }
      const P = g.attributes.position, out = new Float32Array(P.count * 3), m = place(name);
      for (let i = 0; i < P.count; i++) { p.fromBufferAttribute(P, i).applyMatrix4(m); lo.min(p); hi.max(p); p.toArray(out, i * 3); }
      items.push([g, out]);
    }
    if (!items.length) return null;
    const size = hi.clone().sub(lo), h = Math.max(size.x, size.y, size.z) / VOL, n = ['x', 'y', 'z'].map((k) => Math.ceil(size[k] / h) + 12), [nx, ny, nz] = n, N = nx * ny * nz;
    lo.addScalar(-6 * h); let a = new Float32Array(N), b = new Float32Array(N);
    for (const [, P] of items) for (let i = 0; i < P.length; i += 9) {
      const ux = P[i + 3] - P[i], uy = P[i + 4] - P[i + 1], uz = P[i + 5] - P[i + 2], vx = P[i + 6] - P[i], vy = P[i + 7] - P[i + 1], vz = P[i + 8] - P[i + 2];
      const st = Math.max(1, Math.ceil(Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz)) / (h * 0.8)));
      for (let j = 0; j <= st; j++) for (let k = 0; k <= st - j; k++) {
        const s = j / st, t = k / st; a[((((P[i + 2] + uz * s + vz * t - lo.z) / h | 0) * ny) + ((P[i + 1] + uy * s + vy * t - lo.y) / h | 0)) * nx + ((P[i] + ux * s + vx * t - lo.x) / h | 0)] = 1;
      }
    }
    const blur = () => { for (const s of [1, nx, nx * ny]) { for (let i = s; i < N - s; i++) b[i] = a[i] * 0.5 + (a[i - s] + a[i + s]) * 0.25; [a, b] = [b, a]; } };
    const d = new Uint8Array(N * 2); blur(); for (let i = 0; i < N; i++) d[i * 2] = a[i] * 255; blur(); blur(); blur(); blur(); for (let i = 0; i < N; i++) d[i * 2 + 1] = Math.min(255, a[i] * 255);
    const tex = new THREE.Data3DTexture(d, nx, ny, nz); tex.format = THREE.RGFormat; tex.unpackAlignment = 1; tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
    const seen = new Set(); // pieces used twice keep the place they were first put
    for (const [g, P] of items) { if (seen.has(g)) continue; seen.add(g); for (let i = 0; i < P.length; i += 3) { P[i] = (P[i] - lo.x) / h / nx; P[i + 1] = (P[i + 1] - lo.y) / h / ny; P[i + 2] = (P[i + 2] - lo.z) / h / nz; } g.setAttribute('cell', new THREE.BufferAttribute(P, 3)); }
    return { tex, step: new V3(1 / nx, 1 / ny, 1 / nz) };
  }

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

  const BLACK = [0, 0, 0];
  let q = 0, floorY = null;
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
  // Soft dark patch lying on the floor.
  function shade(x, y, z, rx, rz, a) {
    if (q >= MAXQ || a < 0.01) return; const i = q++, o = i * 12;
    qPos.set([x - rx, y, z - rz, x + rx, y, z - rz, x + rx, y, z + rz, x - rx, y, z + rz], o); putCell(i, GLOW); putCol(i, 0, 3, BLACK, 1, a);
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
  // Fired cases: one shape for all of them, sized and coloured per case
  const MAXS = LOW ? 14 : 36, caseGeo = Kit.merge([{ geo: turn([[0, -0.5], [0.5, -0.5], [0.5, -0.47], [0.42, -0.45], [0.5, -0.42], [0.48, 0.22], [0.36, 0.32], [0.36, 0.5], [0.27, 0.5], [0.27, 0.1], [0, 0.1]], 10), m: new THREE.Matrix4(), color: 0xffffff, surf: [POLISHED, 0.26, 1] }]);
  const casings = new THREE.InstancedMesh(caseGeo, hullMat(), MAXS), spent = Array.from({ length: MAXS }, () => ({ on: false, p: new V3(), v: new V3(), q: new THREE.Quaternion(), ax: new V3(), s: new V3(), col: new THREE.Color() })); let sLast = 0;
  casings.frustumCulled = false; casings.count = 0; casings.name = 'lw-cases'; casings.setColorAt(0, new THREE.Color(1, 1, 1)); if (scene) scene.add(casings);
  function stepCases(dt) {
    let n = 0;
    for (const d of spent) {
      if (!d.on) continue; d.age += dt; if (d.age > d.life) { d.on = false; continue; }
      d.v.addScaledVector(floorUp, -9.8 * dt); d.p.addScaledVector(d.v, dt); const under = 0.006 - above(d.p); if (under > 0) { d.p.addScaledVector(floorUp, under); const f = d.v.dot(floorUp); d.v.multiplyScalar(0.6).addScaledVector(floorUp, -f * 0.6 + Math.max(0, -f) * 0.35); d.w *= 0.6; }
      casings.setMatrixAt(n, mat4.compose(d.p, d.q.premultiply(qt.setFromAxisAngle(d.ax, d.w * dt)), d.s)); casings.setColorAt(n++, d.col);
    }
    casings.count = n; casings.visible = n > 0; if (n) { casings.instanceMatrix.needsUpdate = true; casings.instanceColor.needsUpdate = true; casings.material.color.copy(room); }
  }
  const mat4 = new THREE.Matrix4(), qt = new THREE.Quaternion(), sc = new V3();


  /* ---------- blasts: fire that burns down to smoke, one draw call ---------- */
  // Four billowing puffs, drawn once while loading. r = thickness, g = light from above, b = noise.
  function puffTexture() {
    const n = LOW ? 128 : 192, W = n * 2, d = new Uint8Array(W * W * 4), H = new Float32Array(n * n); let seed = 5; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const lat = Float32Array.from({ length: 4096 }, rnd), L = (x, y) => lat[(x & 63) + (y & 63) * 64];
    const noise = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), a = x - xi, b = y - yi, k = a * a * (3 - 2 * a), m = b * b * (3 - 2 * b); return (L(xi, yi) * (1 - k) + L(xi + 1, yi) * k) * (1 - m) + (L(xi, yi + 1) * (1 - k) + L(xi + 1, yi + 1) * k) * m; };
    const dent = new Float32Array(n * n), wx = new Float32Array(n * n), wy = new Float32Array(n * n), tmp = new Float32Array(n * n); // wx, wy bend the round lumps out of shape
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const u = i / n * 2, v = j / n * 2, o = j * n + i; wx[o] = (noise(u * 6, v * 6) - 0.5) * 0.17 + (noise(u * 15 + 5, v * 15) - 0.5) * 0.08; wy[o] = (noise(u * 6 + 31, v * 6 + 7) - 0.5) * 0.17 + (noise(u * 15 + 40, v * 15 + 9) - 0.5) * 0.08; }
    const soften = (A, w) => { for (const [sx, sy] of [[1, 0], [0, 1]]) { tmp.set(A); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let t = 0; for (let k = -w; k <= w; k++) t += tmp[Math.min(n - 1, Math.max(0, j + k * sy)) * n + Math.min(n - 1, Math.max(0, i + k * sx))]; A[j * n + i] = t / (2 * w + 1); } } };
    for (let c = 0; c < 4; c++) {
      H.fill(0); dent.fill(0); const balls = [];
      const add = (k, far, r0, r1, z) => { for (let i = 0; i < k; i++) { const a = rnd() * TAU, l = far * Math.sqrt(rnd()); balls.push([Math.cos(a) * l, Math.sin(a) * l, z * rnd() * (1 - l), r0 + (r1 - r0) * rnd()]); } };
      add(7, 0.3, 0.3, 0.42, 0.25); add(26, 0.56, 0.13, 0.25, 0.5); add(70, 0.72, 0.05, 0.12, 0.62);
      for (const [x, y, z, R] of balls) {
        const x0 = Math.max(0, Math.floor((x - R + 1) * n / 2)), x1 = Math.min(n - 1, Math.ceil((x + R + 1) * n / 2)), y0 = Math.max(0, Math.floor((y - R + 1) * n / 2)), y1 = Math.min(n - 1, Math.ceil((y + R + 1) * n / 2));
        for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) { const o0 = j * n + i, u = (i + 0.5) * 2 / n - 1 - x + wx[o0], v = (j + 0.5) * 2 / n - 1 - y + wy[o0], q2 = R * R - u * u - v * v; if (q2 > 0) { const h = z + Math.sqrt(q2), o = j * n + i; if (h > H[o]) { H[o] = h; dent[o] = Math.sqrt(q2) / R; } } }
      }
      soften(H, LOW ? 1 : 2); soften(H, LOW ? 1 : 2); soften(dent, LOW ? 1 : 2);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const o = j * n + i, at = (a, b) => H[Math.min(n - 1, Math.max(0, b)) * n + Math.min(n - 1, Math.max(0, a))], u = (i + 0.5) * 2 / n - 1, v = (j + 0.5) * 2 / n - 1;
        const f = noise(u * 5 + 9 * c, v * 5) * 0.5 + noise(u * 11, v * 11 + 7 * c) * 0.3 + noise(u * 25 + c, v * 25) * 0.2, gx = (at(i - 2, j) - at(i + 2, j)) * n / 8, gy = (at(i, j - 2) - at(i, j + 2)) * n / 8, l = 1 / Math.sqrt(gx * gx + gy * gy + 1);
        const lit = clamp01(0.42 + 0.5 * (gx * -0.42 + gy * 0.78 + 0.46) * l) * (0.74 + 0.26 * dent[o]) + (f - 0.5) * 0.34, k = ((c >> 1) * n + j) * W * 4 + ((c & 1) * n + i) * 4, edge = clamp01((1 - Math.hypot(u, v)) * 6);
        d[k] = 255 * clamp01(H[o] * 1.15 * (0.7 + 0.6 * f)) * edge; d[k + 1] = 255 * clamp01(lit); d[k + 2] = 255 * clamp01((f - 0.5) * 1.9 + 0.5); d[k + 3] = 255;
      }
    }
    const t = new THREE.DataTexture(d, W, W, THREE.RGBAFormat); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
  }
  const MAXF = LOW ? 48 : 110, puffTex = puffTexture(), puffGeo = new THREE.InstancedBufferGeometry();
  puffGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); puffGeo.setIndex([0, 1, 2, 0, 2, 3]);
  const fAt = new Float32Array(MAXF * 4), fHow = new Float32Array(MAXF * 4), fCol = new Float32Array(MAXF * 4);
  for (const [k, a] of [['at', fAt], ['how', fHow], ['smoke', fCol]]) { const b = new THREE.InstancedBufferAttribute(a, 4); b.setUsage(THREE.DynamicDrawUsage); puffGeo.setAttribute(k, b); }
  const puffMat = new THREE.ShaderMaterial({
    uniforms: { map: { value: puffTex }, room: { value: new THREE.Color(1, 1, 1) }, up: { value: new V3(0, 1, 0) } },
    // at: place and size. how: turn, wear 0..1, heat, cell + strength. smoke: colour
    vertexShader: `attribute vec4 at, how, smoke; varying vec2 vUv; varying vec3 vHow; varying vec4 vSmoke;
      void main(){ float cell=floor(how.w); vec2 p=position.xy; if(mod(cell,4.)!=cell) p.x=-p.x; cell=mod(cell,4.); vUv=(p*.495+.5+vec2(mod(cell,2.),floor(cell*.5)))*.5; vHow=vec3(how.y,how.z,fract(how.w)); vSmoke=smoke;
        float c=cos(how.x), s=sin(how.x); vec4 m=modelViewMatrix*vec4(at.xyz,1.); m.xy+=mat2(c,s,-s,c)*position.xy*at.w; gl_Position=projectionMatrix*m; }`,
    fragmentShader: `uniform sampler2D map; uniform vec3 room; varying vec2 vUv; varying vec3 vHow; varying vec4 vSmoke;
      void main(){ vec3 t=texture2D(map,vUv).rgb; float a=smoothstep(vHow.x,vHow.x+.5,t.r*(.72+.56*t.b))*vHow.z*1.02; if(a<.004) discard;
        float h=vHow.y*(.72+.62*t.r)-(1.-t.b)*.55-(1.-t.g)*.22, f=clamp(h*1.6,0.,1.);
        vec3 fire=mix(vec3(.45,.05,.01),vec3(1.,.33,.04),smoothstep(.05,.4,h)); fire=mix(fire,vec3(1.,.72,.22),smoothstep(.35,.75,h)); fire=mix(fire,vec3(1.,.97,.86),smoothstep(.7,1.15,h));
        vec3 s=vSmoke.rgb*(.5+.8*t.g)*room+vec3(.5,.17,.04)*vSmoke.a*t.r;
        gl_FragColor=vec4(mix(s,fire,f)*a,a*mix(1.,.86,f)); }`,
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  });
  const puffMesh = new THREE.Mesh(puffGeo, puffMat); puffMesh.frustumCulled = false; puffMesh.renderOrder = 9; puffMesh.visible = false; puffMesh.name = 'lw-blast'; if (scene) scene.add(puffMesh);
  const puffs = Array.from({ length: MAXF }, () => ({ on: false, p: new V3(), v: new V3(), z: 0 })), puffOrder = puffs.slice();
  let fNext = 0, glare = 0;
  const floorX = new V3(1, 0, 0), floorUp = new V3(0, 1, 0), floorZ = new V3(0, 0, 1), turnQ = new THREE.Quaternion(), turnD = new THREE.Quaternion(), scorches = Array.from({ length: 8 }, () => ({ on: false, p: new V3() })), later = [], shakeNow = { t: 9, k: 0, seed: 0, on: false };
  const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches; let sNext = 0;
  // heat: 1.3 white hot, 0 smoke. cool: seconds until the fire is out. grow: how fast it swells. rise: metres per second
  function puff(p, v, o) {
    const s = puffs[fNext]; fNext = (fNext + 1) % MAXF; s.on = true; s.p.copy(p); s.v.copy(v); s.age = -(o.delay || 0); s.life = o.life; s.s0 = o.s0; s.s1 = o.s1; s.heat = o.heat || 0; s.cool = o.cool || 0.4; s.c = o.c; s.a = o.a ?? 0.95; s.drag = o.drag ?? 4; s.rise = o.rise || 0; s.grow = o.grow || 5;
    s.rot = rand(-0.6, 0.6); s.spin = rand(-0.35, 0.35); s.cell = Math.floor(rand(8));
  }
  // Flat picture on the floor, turned with it.
  function flat(p, size, c, bright, cover, cell, rot = 0) {
    if (q >= MAXQ || bright < 0.004) return; const i = q++, o = i * 12, co = Math.cos(rot) * size, si = Math.sin(rot) * size;
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b], k) => { t1.copy(p).addScaledVector(floorX, a * co - b * si).addScaledVector(floorZ, a * si + b * co).toArray(qPos, o + k * 3); });
    putCell(i, cell); putCol(i, 0, 3, c, bright, cover * bright);
  }
  const above = (p) => (floorY === null ? Infinity : p.dot(floorUp) - floorY);
  function shake(pos, R) { // stronger when big and near. The game shows it through fx.view
    if (calm || !camera) return; camera.getWorldPosition(t4); const d = Math.max(0.4, t4.distanceTo(pos)), k = Math.min(1, R / 3) * Math.min(1, 1.5 * R / (d + R * 0.5)); if (k < shakeNow.k * Math.exp(-shakeNow.t * 5)) return; shakeNow.t = 0; shakeNow.k = k; shakeNow.seed = rand(TAU); shakeNow.on = true;
  }
  const DUST = [0.62, 0.55, 0.46], ASH = [0.17, 0.16, 0.16], ASH2 = [0.3, 0.29, 0.28], ORANGE = [1, 0.45, 0.1];
  const BLAST = { grenade: { fire: 11, smoke: 7, bits: 9, sparks: 34 }, rocket: { fire: 12, smoke: 6, bits: 7, sparks: 40 }, mine: { fire: 11, smoke: 8, bits: 16, sparks: 30, up: 1 }, bomber: { fire: 12, smoke: 6, bits: 16, sparks: 40 }, drone: { fire: 7, smoke: 3, bits: 12, sparks: 22 }, boss: { fire: 16, smoke: 10, bits: 26, sparks: 60, more: 6 } };
  function blastAt(pos, R, kind, tint, hull, solid) {
    const K = BLAST[kind] || BLAST.grenade, F = Math.min(1.45, R * (kind === 'drone' ? 0.6 : 0.4)), many = (n) => Math.max(1, Math.round(n * (LOW ? 0.5 : 1))), h = above(pos), low = h < F * 1.1, c = rgb(tint);
    const at = new V3().copy(pos); if (low) at.addScaledVector(floorUp, Math.max(0, F * 0.3 - h));
    // flash: two frames of white, a glow that lights the floor, then the pressure wave out to the real damage radius
    emit(at, ZERO, { life: 0.09, s0: F * 2.4, s1: F * 1.8, c: WHITE, cell: FLARE, b: 1, cover: 0.4 }); emit(at, ZERO, { life: 0.09, s0: F * 1.9, s1: F * 2.2, c: WHITE, b: 1, cover: 0.5 }); emit(at, ZERO, { life: 0.3, s0: F * 2.6, s1: F * 3.4, c: ORANGE, b: 0.8, cover: 0 });
    waves.push({ p: at.clone().addScaledVector(floorUp, low ? floorY + 0.02 - at.dot(floorUp) : 0), R, t: 0, low, c, F });
    for (let i = 0, n = many(K.fire); i < n; i++) { // the same puffs are fire first and smoke afterwards
      randDir(dirV); const e = dirV.dot(floorUp); if (low && e < 0) dirV.addScaledVector(floorUp, -1.7 * e); if (K.up) dirV.addScaledVector(floorUp, 0.8).normalize(); const w = i ? rand(0.45, 1) : 0;
      t3.copy(at).addScaledVector(dirV, F * 0.22 * w); dirV.multiplyScalar(F * 5 * w); const l = rand(1.3, 2.3);
      puff(t3, dirV, { life: l, s0: F * 0.22, s1: F * (i ? rand(0.5, 0.78) : 0.95), heat: rand(1.15, 1.45), cool: rand(0.32, 0.6), c: i % 3 ? ASH : ASH2, drag: 5.5, rise: F * rand(0.12, 0.35), grow: 9, a: 0.97 });
    }
    for (let i = 0, n = many(K.smoke); i < n; i++) { randDir(dirV); if (dirV.dot(floorUp) < 0) dirV.reflect(floorUp); t3.copy(at).addScaledVector(dirV, F * 0.35); dirV.multiplyScalar(F * 1.6); puff(t3, dirV, { delay: rand(0.05, 0.25), life: rand(2.3, 3.6), s0: F * 0.3, s1: F * rand(0.75, 1.15), heat: 0.45, cool: 0.35, c: i % 2 ? ASH2 : ASH, drag: 2.6, rise: F * rand(0.15, 0.4), grow: 1.8, a: 0.66 }); }
    if (low) { // dust pushed out along the floor, and what stays behind
      for (let i = 0, n = many(12), a0 = rand(TAU); i < n; i++) { const a = a0 + i / n * TAU + rand(-0.15, 0.15); dirV.set(0, 0, 0).addScaledVector(floorX, Math.cos(a)).addScaledVector(floorZ, Math.sin(a)); t3.copy(waves[waves.length - 1].p).addScaledVector(dirV, F * 0.4).addScaledVector(floorUp, F * 0.08); dirV.multiplyScalar(R * rand(1.9, 2.7)); puff(t3, dirV, { life: rand(0.9, 1.5), s0: F * 0.12, s1: F * rand(0.35, 0.5), c: DUST, a: 0.5, drag: 3.6, rise: 0.12, grow: 4 }); }
      const m = scorches[sNext]; sNext = (sNext + 1) % scorches.length; m.on = true; m.p.copy(waves[waves.length - 1].p).addScaledVector(floorUp, -0.008); m.size = Math.min(1.1, F * 0.8); m.rot = rand(TAU); m.age = 0; m.life = 14;
    }
    for (let i = 0, n = many(K.sparks); i < n; i++) { randDir(dirV); if (low && dirV.dot(floorUp) < 0) dirV.reflect(floorUp); dirV.multiplyScalar(R * rand(1.6, 5.5)); emit(at, dirV, { life: rand(0.35, 1.1), s0: 0.006 + F * 0.012, s1: 0.002, c: i % 3 ? HOT : i % 2 ? ORANGE : c, stretch: 0.035, drag: 1.9, g: 5, cover: 0 }); }
    if (solid) for (let i = 0, n = many(K.bits); i < n; i++) { const d = chunks[dNext]; dNext = (dNext + 1) % MAXD; d.on = true; d.p.copy(at); randDir(d.v); if (low && d.v.dot(floorUp) < 0) d.v.reflect(floorUp); d.v.multiplyScalar(rand(1.8, 5) * (0.6 + F)).addScaledVector(floorUp, 1.2 * F); randDir(d.ax); d.w = rand(6, 20); d.q.setFromAxisAngle(d.ax, rand(TAU)); d.s = F * rand(0.025, i % 4 ? 0.06 : 0.11); d.age = 0; d.life = rand(1.1, 2.2); d.col.setHex(kind === 'drone' || kind === 'boss' || kind === 'bomber' ? (i % 3 ? hull : C.frame) : i % 3 ? 0x2b2c2c : 0x6d6a64); d.hot = i % 3 === 0 && !LOW ? rand(0.4, 0.9) : 0; d.acc = 0; }
    glare = Math.max(glare, Math.min(1.2, F)); shake(pos, R);
    if (K.more) for (let i = 0; i < K.more; i++) { randDir(dirV); later.push({ t: 0.12 + i * 0.11 + rand(0.05), p: new V3().copy(pos).addScaledVector(dirV, F * 0.75), R: R * rand(0.28, 0.42), tint, hull }); }
  }
  const waves = [];
  function updateBlasts(dt) {
    glare *= Math.exp(-9 * dt);
    for (let i = later.length - 1; i >= 0; i--) if ((later[i].t -= dt) <= 0) { const b = later.splice(i, 1)[0]; blastAt(b.p, b.R, 'drone', b.tint, b.hull, true); }
    for (const m of scorches) { if (!m.on) continue; m.age += dt; const k = m.age / m.life; if (k >= 1) { m.on = false; continue; } const a = Math.min(1, (1 - k) * 3) * Math.min(1, m.age / 0.08), hot = Math.max(0, 1 - m.age / 1.6); flat(m.p, m.size * 1.25, SOOT, a * 0.5, 1, GLOW); flat(m.p, m.size, SOOT, a * 0.85, 1, SCORCH, m.rot); flat(m.p, m.size * 0.62, ORANGE, hot * hot * 0.75, 0.1, SCORCH, m.rot + 1); }
    for (let i = waves.length - 1; i >= 0; i--) { const w = waves[i]; w.t += dt; const k = w.t / 0.32; if (k >= 1) { waves.splice(i, 1); continue; } const e = 1 - (1 - k) * (1 - k), f = 1 - k; if (w.low) { flat(w.p, w.R * e / 0.82, WHITE, f * 0.34, 0.5, RING); flat(w.p, w.F * 3.2, ORANGE, f * f * 0.75, 0, GLOW); } else sprite(w.p, w.R * e * 0.7, WHITE, f * 0.22, 0.4, RING); }
    let n = 0;
    for (const s of puffs) { if (!s.on) { s.z = -1e9; continue; } s.age += dt; if (s.age >= s.life) { s.on = false; s.z = -1e9; continue; } if (s.age < 0) { s.z = -1e9; continue; } s.v.multiplyScalar(Math.exp(-s.drag * dt)); s.p.addScaledVector(s.v, dt).addScaledVector(floorUp, s.rise * dt); s.rot += s.spin * dt; s.z = t3.subVectors(s.p, camP).dot(t4.crossVectors(camU, camR)); n++; }
    puffMesh.visible = n > 0; if (n) {
      for (let i = 1; i < MAXF; i++) { const s = puffOrder[i]; let j = i; while (j && puffOrder[j - 1].z < s.z) { puffOrder[j] = puffOrder[j - 1]; j--; } puffOrder[j] = s; } // far to near, hidden ones last
      for (let i = 0; i < n; i++) { const s = puffOrder[i], o = i * 4, k = s.age / s.life, size = s.s0 + (s.s1 - s.s0) * (1 - Math.exp(-s.grow * s.age)), heat = Math.max(0, s.heat * (1 - s.age / s.cool)), near = clamp01((s.z - size * 0.15) / 0.35), wear = Math.max(0, (k - 0.25) / 0.75);
        fAt[o] = s.p.x; fAt[o + 1] = s.p.y; fAt[o + 2] = s.p.z; fAt[o + 3] = size; fHow[o] = s.rot; fHow[o + 1] = 0.05 + 0.85 * wear * wear * (3 - 2 * wear); fHow[o + 2] = heat; fHow[o + 3] = s.cell + 0.97 * s.a * near * Math.min(1, s.age / 0.03 + 0.4) * (1 - Math.pow(k, 1.3)); fCol[o] = s.c[0]; fCol[o + 1] = s.c[1]; fCol[o + 2] = s.c[2]; fCol[o + 3] = glare * 0.4; }
      puffGeo.instanceCount = n; for (const a of ['at', 'how', 'smoke']) puffGeo.attributes[a].needsUpdate = true; puffMat.uniforms.room.value.copy(room);
    }
    if (shakeNow.on && !down) { const v = fx.view, t = (shakeNow.t += dt), k = shakeNow.k * Math.exp(-t * 5.5), S2 = shakeNow.seed; if (k < 0.02) { shakeNow.on = false; shakeNow.k = 0; v.roll = v.drop = 0; v.zoom = 1; } else { v.roll = k * 0.05 * Math.sin(t * 47 + S2) + k * 0.018 * Math.sin(t * 83); if (Math.abs(v.roll) < 0.0011) v.roll = 0.0011; v.drop = k * 0.022 * Math.sin(t * 61 + S2 * 2); const c2 = Math.cos(v.roll), n2 = Math.abs(Math.sin(v.roll)), A = camera.aspect || 0.5; v.zoom = Math.max((A * n2 + c2) / (1 - 2 * Math.abs(v.drop)), c2 + n2 / A); } } else if (down) shakeNow.on = false;
  }
  // Friend matches keep the camera still and turn the world: what is in the air and on the floor turns along.
  let turned = false;
  function setTurn(to) {
    turned = !!to;
    turnD.copy(to || turnD.identity()); turnQ.invert().premultiply(turnD); const d = turnQ.clone(); turnQ.copy(turnD); if (Math.abs(d.w) > 0.9999999) return;
    floorX.set(1, 0, 0).applyQuaternion(turnQ); floorUp.set(0, 1, 0).applyQuaternion(turnQ); floorZ.set(0, 0, 1).applyQuaternion(turnQ);
    for (const L of [puffs, parts, chunks, spent]) for (const s of L) if (s.on) { s.p.applyQuaternion(d); s.v.applyQuaternion(d); } for (const L of [scorches, waves, later]) for (const s of L) s.p.applyQuaternion(d); for (const t of trails) for (const p of t.pts) p.applyQuaternion(d);
  }

  const beams = Array.from({ length: 24 }, () => ({ on: false, a: new V3(), b: new V3() }));
  let bNext = 0;
  // Hit marks. size in metres, n marks per hit scattered over spread, drops thrown off, life in seconds.
  const MARKS = {
    machinegun: { cell: SPOT, alt: 1, stain: 0.04, size: 0.075, n: 1, spread: 0.13, drops: 3, life: 0.9, edge: 0.13, edgeN: 2 },
    pulse: { cell: SPLASH, alt: 2, stain: 0.078, size: 0.2, n: 1, spread: 0.03, drops: 8, life: 1.3, edge: 0.3, edgeN: 1 },
    rocket: { cell: BURST, alt: 2, stain: 0.112, size: 0.52, n: 1, spread: 0, drops: 20, life: 1.7, edge: 0.34, edgeN: 4 },
    grenade: { cell: BURST, alt: 2, stain: 0.105, size: 0.4, n: 1, spread: 0, extra: 4, drops: 16, life: 1.6, edge: 0.29, edgeN: 4 },
    scatter: { cell: SPOT, alt: 1, stain: 0.042, size: 0.09, n: 5, spread: 0.2, drops: 7, life: 1.1, edge: 0.18, edgeN: 4 },
    khukuri: { cell: SLASH, alt: 1, stain: 0.104, size: 0.34, n: 1, spread: 0, drops: 12, life: 1.4, edge: 0.4, edgeN: 1, rot: 0.75 }, // cut runs from upper right to lower left
    rail: { cell: SPLASH, alt: 2, stain: 0.09, size: 0.26, n: 1, spread: 0, drops: 14, life: 1.5, edge: 0.36, edgeN: 2 },
  };
  MARKS.mg = MARKS.ar15 = MARKS.machinegun; MARKS.ak47 = MARKS.scar = { ...MARKS.machinegun, stain: 0.05, size: 0.095, drops: 5 }; MARKS.deagle = { ...MARKS.pulse, cell: SPOT, alt: 1, stain: 0.065, size: 0.13, spread: 0.02, drops: 9, edge: 0.2, edgeN: 2 };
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
  const stains = new Set();
  let down = null;
  function updateDown(dt) {
    if (!down) return; const d = down, v = fx.view, T = (d.t += dt), hop = (a, b) => { const x = clamp01((T - a) / (b - a)); return x * x; };
    if (d.up) d.up = Math.min(1, d.up + dt / 0.45); const back = 1 - d.up * d.up * (3 - 2 * d.up);
    // buckle to the knees, a breath, then over sideways with one small bounce
    const knees = hop(0.1, 0.6), over = hop(0.95, 1.4), jolt = Math.exp(-T * 9) * Math.sin(T * 40) * 0.05, bump = T > 1.4 ? Math.exp(-(T - 1.4) * 7) * Math.sin((T - 1.4) * 22) * 0.06 : 0;
    v.roll = (jolt + (over * 0.72 - bump) * d.side) * back; v.drop = (knees * 0.07 + over * 0.06 + Math.abs(bump) * 0.15) * back; { const c = Math.cos(v.roll), n = Math.abs(Math.sin(v.roll)), A = camera ? camera.aspect : 0.5; v.zoom = Math.max((A * n + c) / (1 - 2 * v.drop), c + n / A); } v.grey = clamp01(T / 1.6) * 0.85 * back; v.dark = (0.25 * knees + 0.4 * over + (T > 1.5 ? 0.06 * Math.sin(T * 3) : 0)) * back;
    if (d.gun) { const g = d.gun.object3d, f = Math.min(1, T / 0.7) * back; g.position.set(d.p.x + f * 0.05 * d.side, d.p.y - f * f * 0.5, d.p.z - f * 0.06); g.rotation.set(d.r.x + f * f * 1.6, d.r.y + f * 0.5 * d.side, d.r.z + f * 1.3 * d.side); }
    if (d.up >= 1) { if (d.gun) { d.gun.object3d.position.copy(d.p); d.gun.object3d.rotation.copy(d.r); } v.roll = v.drop = v.dark = v.grey = 0; v.zoom = 1; down = null; }
  }
  const trails = [], sights = [];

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
    // size is the blast's radius in metres: the pressure wave on the floor stops exactly there. kind: grenade rocket mine bomber drone boss. color only tints a few sparks.
    explosion(pos, { size = 0.6, color = 0xff8a2a, debris: solid = true, hull = C.shell2, kind = size < 1.3 ? 'drone' : 'grenade' } = {}) { blastAt(pos, size, kind, color, hull, solid); },
    flashbang(pos, { size = 1.2, range = 8 } = {}) {
      emit(pos, ZERO, { life: 0.5, s0: size * 2.6, s1: size * 1.2, c: WHITE, cell: FLARE, b: 1.4, cover: 0.6 });
      emit(pos, ZERO, { life: 0.7, s0: size * 1.6, s1: size * 3, c: rgb(C.flashbang), b: 1.2, cover: 0.6 });
      emit(pos, ZERO, { life: 0.5, s0: size * 0.3, s1: size * 3.4, c: rgb(C.pickup), cell: RING, b: 0.9, ease: 0.45 });
      for (let i = 0; i < 24 * amount; i++) {
        randDir(dirV).multiplyScalar(rand(3, 9) * size);
        emit(pos, dirV, { life: rand(0.3, 0.7), s0: 0.02 * size, s1: 0.001, c: WHITE, stretch: 0.05, drag: 3 });
      }
      for (let i = 0; i < (LOW ? 4 : 8); i++) { randDir(dirV).multiplyScalar(size * 1.6); puff(pos, dirV, { delay: 0.05, life: rand(1, 1.8), s0: size * 0.2, s1: size * rand(0.45, 0.7), c: [0.78, 0.78, 0.8], a: 0.5, drag: 3, rise: 0.15, grow: 4 }); } glare = 1.2; shake(pos, size * 1.2);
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
    // Blood that stays on a person until told to go. Call set() every frame before vis.update(), dispose() when it is gone.
    // height is the person's height in metres at that spot, seed picks the shape and is the same on every phone.
    stain(weapon = 'pulse', { seed = 0 } = {}) {
      const w = MARKS[weapon] || MARKS.pulse, h = (i) => { const x = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453; return x - Math.floor(x); };
      const s = { p: new V3(), size: 0, a: 0, bits: [] };
      if (weapon !== 'flash') for (let i = 0, n = Math.min(3, w.n); i < n; i++) s.bits.push({ x: n > 1 ? (h(i + 1) - 0.5) * 0.11 : 0, y: n > 1 ? (h(i + 5) - 0.5) * 0.11 : 0, r: (w.stain || 0.07) * (0.88 + 0.12 * h(i + 9)), cell: w.cell + Math.floor(h(i + 13) * w.alt), rot: w.rot === undefined ? h(i + 17) * TAU : w.rot + (h(i + 17) - 0.5) * 0.5 });
      stains.add(s);
      return { set(pos, height = 1.75, alpha = 1) { s.p.copy(pos); s.size = height; s.a = clamp01(alpha); }, dispose() { stains.delete(s); } };
    },
    // A fighter drops where a player was tagged: hit, knees, falls, breaks into light. feet is the ground under them, height theirs in metres.
    // Runs by itself for 3.1 s. With stay: true the body lies there until leave() (breaks into light) or stop() (gone at once).
    // look is that player's fighter, badge { name, image } floats above. Returns { move(feet, height), leave(), stop(), done, model }.
    fallen(feet, { height = 1.75, color = C.striker, flip = Math.random() < 0.5, look, badge, stay = false, clip } = {}) {
      if (human) {
        const m = new Human({ look, color, flip, clip: clip ?? Math.floor(rand(human.clips.length)) }), o = m.object3d, h = { model: m, move(p, t = height) { o.position.copy(p); o.scale.setScalar(t / 1.8); }, leave() { m.leave(); }, stop() { o.removeFromParent(); m.dispose(); }, get done() { return !live.has(m); } };
        for (const k of marks) if (!k.edge && !k.o) k.on = false;
        h.move(feet); if (camera) { camera.getWorldPosition(t3); o.rotation.y = Math.atan2(o.position.x - t3.x, o.position.z - t3.z); }
        if (badge) m.setBadge(badge); m.fresh = true; m.stay = stay; m.fall(); scene.add(o); return h;
      }
      const m = new Model('fighter', 'fighter', FIGHTERS.fighter, { color, flip }), h = { move(p, t = height) { m.object3d.position.copy(p); m.object3d.scale.setScalar(t / 1.75); }, stop() { if (!m.over) { m.over = true; m.object3d.removeFromParent(); m.dispose(); } }, get done() { return !!m.over; }, leave() { h.stop(); } };
      for (const k of marks) if (!k.edge && !k.o) k.on = false; // the marks belong to the person, not the figure
      h.move(feet); if (camera) { camera.getWorldPosition(t3); m.object3d.rotation.y = Math.atan2(m.object3d.position.x - t3.x, m.object3d.position.z - t3.z); }
      scene.add(m.object3d); t4.copy(feet); t4.y += height * 0.6;
      emit(t4, ZERO, { life: 0.16, s0: height * 0.5, s1: height * 0.25, c: WHITE, cell: FLARE, b: 0.9 }); emit(t4, ZERO, { life: 0.4, s0: height * 0.12, s1: height * 0.6, c: rgb(color), cell: RING, b: 0.8, ease: 0.5 }); return h;
    },
    // The eliminated player's own view. gun is the model in the hand: it drops out of view. Then read fx.view every frame:
    // as CSS on the picture, rotate(-roll rad) scale(zoom) translateY(-drop * 100%) with filter grayscale(grey) brightness(1 - dark). zoom keeps the corners covered. rise() brings it all back.
    goDown(gun) {
      down = { t: 0, up: 0, gun, p: gun ? gun.object3d.position.clone() : null, r: gun ? gun.object3d.rotation.clone() : null, side: Math.random() < 0.5 ? -1 : 1 };
      for (let i = 0, a = rand(TAU); i < 3; i++) fx.hurtSplat('scatter', { angle: a + i / 3 * TAU, scale: 1.25 });
    },
    rise() { if (down && !down.up) down.up = 0.0001; },
    view: { roll: 0, drop: 0, zoom: 1, dark: 0, grey: 0 },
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
    for (const s of stains) if (s.a > 0.01) for (const b of s.bits) { t3.copy(s.p).addScaledVector(camR, b.x * s.size).addScaledVector(camU, b.y * s.size); drawInk(t3, b.r * s.size, s.a, b.cell, b.rot); }
    updateMarks(dt, false); updateBlasts(dt);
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
      d.v.addScaledVector(floorUp, -7 * dt); d.p.addScaledVector(d.v, dt);
      const under = d.s * 0.5 - above(d.p); if (under > 0) { d.p.addScaledVector(floorUp, under); const f = d.v.dot(floorUp); d.v.multiplyScalar(0.55).addScaledVector(floorUp, -f * 0.55 + Math.max(0, -f) * 0.32); d.w *= 0.55; }
      if (d.hot > d.age && (d.acc += dt) > 0.03) { d.acc = 0; emit(d.p, ZERO, { life: 0.45, s0: d.s * 0.9, s1: d.s * 2.2, c: [0.22, 0.21, 0.21], cell: SMOKE, b: 0.6, cover: 1 }); emit(d.p, ZERO, { life: 0.12, s0: d.s * 1.6, s1: d.s, c: ORANGE, b: 0.9, cover: 0 }); } d.q.premultiply(qt.setFromAxisAngle(d.ax, d.w * dt));
      debris.setMatrixAt(n, mat4.compose(d.p, d.q, sc.setScalar(d.s * Math.min(1, (1 - k) * 3)))); debris.setColorAt(n, d.col); n++;
    }
    stepCases(dt); debris.count = n; debris.visible = n > 0;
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
  const room = new THREE.Color(1, 1, 1), roomTo = new THREE.Color(1, 1, 1), roomEased = new THREE.Color(1, 1, 1), ROOM_FLOOR = 0.42;
  function setRoomLight(r, g, b) {
    if (!(Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b))) return;
    r = clamp01(r); g = clamp01(g); b = clamp01(b);
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    // A normal lit room averages about 0.2, so full brightness is reached at 0.4 and darkness stops at the floor.
    const f = ROOM_FLOOR + (1 - ROOM_FLOOR) * Math.min(1, Math.pow(l / 0.4, 0.6));
    const tint = (c) => (l < 0.004 ? 1 : 1 + 0.55 * (Math.min(1.7, Math.max(0.4, c / l)) - 1)); // part of the room's colour, never all of it
    roomTo.setRGB(f * tint(r), f * tint(g), f * tint(b));
  }
  // Lets metal reflect the real room. pixels is a 16 x 16 RGBA camera picture, top row first (getImageData). A few times a second is plenty.
  function setRoomImage(pixels) {
    if (!pixels || pixels.length < 1024) { shared.roomMix.value = shared.lean.value = shared.grain.value.x = 0; shared.key.value = 1; shared.skyC.value.setRGB(1, 1, 1); shared.floorC.value.setRGB(1, 1, 1); shared.lamp.value.copy(LAMP); return; }
    let r = 0, g = 0, b = 0; for (let i = 0; i < 1024; i += 4) { r += pixels[i]; g += pixels[i + 1]; b += pixels[i + 2]; }
    const l = Math.max(12, (0.2126 * r + 0.7152 * g + 0.0722 * b) / 256), first = shared.roomMix.value === 0, k = first ? 1 : 0.35;
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) for (let c = 0; c < 3; c++) { const o = ((15 - y) * 16 + x) * 4 + c, v = Math.min(255, pixels[(y * 16 + x) * 4 + c] / l * 128); roomPix[o] += (v - roomPix[o]) * k; }
    roomTex.needsUpdate = true; shared.roomMix.value = 0.6; readLight(pixels, k);
  }
  // Reads the same small picture for where the light comes from. The lamp stays above the player and leans to the bright side of the view.
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
  const LAMP = shared.lamp.value.clone(), lampTo = LAMP.clone(), sky3 = [0, 0, 0], low3 = [0, 0, 0], lin = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2.2);
  function readLight(px, k) {
    let all = 1e-4, left = 0, right = 0, peak = 0, sx = 0, sw = 1e-4; sky3.fill(0); low3.fill(0);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const o = (y * 16 + x) * 4, r = lin[px[o]], g = lin[px[o + 1]], b = lin[px[o + 2]], l = 0.2126 * r + 0.7152 * g + 0.0722 * b, t = y < 6 ? sky3 : y > 9 ? low3 : null, w = l * l;
      all += l / 256; if (x < 8) left += l; else right += l; if (l > peak) peak = l; sx += w * (x - 7.5) / 7.5; sw += w; if (t) { t[0] += r / 96; t[1] += g / 96; t[2] += b / 96; }
    }
    const ease = (u, to) => { u.value += (to - u.value) * k; }, soft = clamp01((peak / all - 1.6) / 6); // an evenly lit room has a weak lamp and gentle shadows
    ease(shared.lean, clamp((right - left) / (right + left + 1e-4), -0.7, 0.7)); ease(shared.key, 0.58 + 0.42 * soft); ease({ get value() { return shared.grain.value.x; }, set value(n) { shared.grain.value.x = n; } }, 0.05 + 0.07 * clamp01(1 - all / 0.25));
    for (const [c, m] of [[shared.skyC.value, sky3], [shared.floorC.value, low3]]) {
      const l = 0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2] + 1e-4, f = clamp(Math.sqrt(l / all), 0.7, c === shared.floorC.value ? 2.2 : 1.25), h = (n) => f * (1 + 0.6 * (clamp(n / l, 0.45, 1.6) - 1));
      c.r += (h(m[0]) - c.r) * k; c.g += (h(m[1]) - c.g) * k; c.b += (h(m[2]) - c.b) * k;
    }
    if (!camera) return; camera.getWorldQuaternion(qt); lampTo.set(clamp(sx / sw, -1, 1) * 0.9, 0, 0.3).applyQuaternion(qt); lampTo.y = 0.85; shared.lamp.value.lerp(lampTo.normalize(), k).normalize();
  }
  const Z = new V3(0, 0, 1);
  const build = (key, def) => { const parts = def.parts(); cache.set(key, { parts, vol: bakeVolume(parts) }); };

  class Model {
    constructor(kind, type, def, o = {}) {
      this.kind = kind; this.type = type; this.def = def;
      this.sight = def.sight || 0; // height of the sight line over the origin, to line it up with the middle of the picture
      this.color = o.color ?? def.color; this.radius = def.radius;
      this.object3d = new THREE.Group(); this.object3d.name = `lw-${kind}-${type}`; this.object3d.userData.lw = this;
      this.rig = new THREE.Group(); this.object3d.add(this.rig); this.size = def.scale || 1; this.rig.scale.setScalar(this.size); this.opts = o;
      const key = kind + type;
      if (!o.ready && !cache.has(key)) build(key, def);
      const { parts: spec, vol } = o.ready || cache.get(key);
      this.hullMat = hullMat({ vol, tile: def.tile || (kind === 'drone' ? 2.2 : kind === 'boss' ? 1 : 6), wear: def.wear ?? (kind === 'blaster' ? 0.75 : 1), bump: kind !== 'drone' && kind !== 'boss' && kind !== 'fighter', dissolve: kind === 'fighter', finish: kind === 'blaster', color: o.color ?? def.color }); this.glowMat = glowMat();
      this.t = rand(100); this.flash = 0; this.kick = 0; this.health = 1; this.charge = 0; this.chargeNow = 0; this.phase = 1; this.aim = 0; this.aiming = false; this.shield = false; this.spin = 0; this.spinNow = 0;
      this.smoke = 0; this.part = {}; this.muzzles = []; this.anchors = []; this.weakPoints = [];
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
        this.anchors.push({ o, size: a.size, c: rgb(a.color ?? this.color), charge: a.charge ?? 0.6, b: a.b ?? 0.75, on: 1 });
      }
      for (const m of def.muzzles || []) { const o = new THREE.Object3D(); o.position.set(...m.p); this.part[m.in].add(o); this.muzzles.push(o); }
      for (const w of def.weak || []) {
        const o = new THREE.Object3D(); if (w.p) o.position.set(...w.p); this.part[w.in].add(o);
        const wp = { object3d: o, radius: w.radius * this.size, alive: true, name: w.in, break: () => this.breakWeak(wp) };
        this.weakPoints.push(wp);
      }
      this.lights = []; this.rig.traverse((x) => { if (x.isMesh && x.material === this.glowMat) this.lights.push(x); });
      if (def.init) def.init(this);
      live.add(this);
    }
    hit() { this.flash = 1; }
    setHealth(h) { this.health = clamp01(h); }
    setCharge(c) { this.charge = clamp01(c); if (!this.reload && this.kind === 'blaster') this.gauge = this.charge; }
    setPhase(n) { if (n !== this.phase) { this.phase = n; this.flash = 1; } }
    setShield(b) { this.shield = !!b; }
    setSpin(v) { this.spin = clamp01(v); }
    setAim(b) { this.aiming = !!b; }
    setSupport(b) { this.oneHand = !b; if (this.hold) { if (this.act) this.act.dirty = true; else for (const h of this.hold) if (h.userData.support) h.visible = !!b; } } // false while the left hand is busy, such as with the shield
    // 0 to 1 through a reload. left is how full the magazine still was, 0 to 1: an empty gun also has its bolt or slide worked, and a scatter gun gets only the shells it lacks.
    setReload(k, left) { k = clamp01(k); if (k && !this.reload) { this.left = clamp01(left ?? 0); this.cued = 0; } this.reload = k; }
    // The look of the paint. Ids are in finishes; 'factory' is as it was made.
    setFinish(id) {
      const f = FINISHES.find((x) => x.id === id), u = this.hullMat.uniforms; if (!f || !u.fin) return; this.finish = id;
      u.fin.value.set(f.how, this.type === 'deagle' ? 1 : 0, this.type === 'ak47' ? 1 : 0, 0); if (f.how) { u.finA.value.setHex(f.a); u.finB.value.setHex(f.b); u.finC.value.setHex(f.c); }
    }
    // Fitted parts: { optic, muzzle, barrel, mag, grip }, each 0 to 3. 0 is the gun as it was made.
    setParts(want = {}) {
      const M = MOUNTS[this.type]; if (!M || !this.part.frame) return; const was = this.parts || {}, now = {}; this.fitted ||= {};
      for (const s of Object.keys(PART)) {
        const n = now[s] = Math.max(0, Math.min(3, Math.floor(want[s]) || 0)); if (n === (was[s] || 0)) continue;
        if (this.fitted[s]) { const g = this.fitted[s]; g.removeFromParent(); g.userData.mat.dispose(); delete this.fitted[s]; } if (!n) continue;
        const key = this.type + s + n; if (!partCache.has(key)) { const geo = K((k) => PART[s](k, n, M, this.type)); partCache.set(key, { geo, vol: bakeVolume({ a: { geo } }) }); }
        const { geo, vol } = partCache.get(key), mat = hullMat({ vol, tile: this.hullMat.uniforms.tile.value, wear: 0.3, finish: true }), u = mat.uniforms, U = this.hullMat.uniforms, g = new THREE.Group();
        for (const n2 of ['tint', 'flash', 'fin', 'finA', 'finB', 'finC']) u[n2] = U[n2]; g.add(new THREE.Mesh(geo.hull, mat)); if (geo.glow) g.add(new THREE.Mesh(geo.glow, this.glowMat)); g.userData.mat = mat; g.name = 'part-' + s; ((s === 'mag' && !M.tube && (this.part.mag || this.part.drum)) || (s === 'optic' && this.part.cover) || this.part.frame).add(g); this.fitted[s] = g;
      }
      this.parts = now; if (this.part.optic) this.part.optic.visible = !now.optic; this.sight = now.optic ? M.rail[0] + LIFT[now.optic] : this.def.sight;
      const on = BARREL[now.barrel]; if (this.fitted.muzzle) this.fitted.muzzle.position.set(0, M.tip[0], M.tip[1] - on);
      const more = on + LONG[now.muzzle] * (M.tip[2] > 0.03 ? 1.25 : 1); this.muzzles.forEach((o, i) => { o.position.z = this.def.muzzles[i].p[2] - more; }); this.def.anchors.forEach((a, i) => { if (i === 0) this.anchors[0].o.position.z = a.p[2] - more; });
    }
    // Middle and size of a part, in the gun's own space, for a close-up picture.
    focus(slot) {
      const M = MOUNTS[this.type], p = this.parts || {}; if (!M) return { p: [0, 0, 0], size: 0.4 }; const on = BARREL[p.barrel || 0], at = (y, z, size) => ({ p: [0, y, z], size });
      return slot === 'optic' ? at(this.sight, M.rail[1], 0.19) : slot === 'muzzle' ? at(M.tip[0], M.tip[1] - on - LONG[p.muzzle || 0] / 2, 0.17 + LONG[p.muzzle || 0] * 0.6) : slot === 'barrel' ? at(M.tip[0], M.tip[1] - on / 2, 0.2 + on) : slot === 'mag' ? at(M.mag[0] + (M.drum || M.tube ? 0 : 0.03), M.mag[1], 0.24) : slot === 'grip' ? (M.under ? at(M.under[0] - 0.03, M.under[1], 0.2) : at(-0.09, 0.09, 0.22)) : at(-0.01, -0.03, 0.9);
    }
    // Where to hold it in view: camera space, for a picture of this shape and vertical angle (the wide one, before any zoom). Turn is [x, y] for object3d.
    stance(aspect, fov, aiming, out = {}) {
      const h = Math.tan(fov * Math.PI / 360), tall = aspect < 1, small = this.type === 'deagle', knife = this.kind === 'melee', z = aiming ? 0.33 : knife ? 0.44 : small ? (tall ? 0.42 : 0.5) : tall ? 0.36 : 0.4, H = h * z, W = H * aspect; out.z = -z;
      out.scale = knife ? 0.85 : 0.95; out.x = knife ? W * (tall ? 0.36 : 0.4) : Math.min(W * (tall ? 0.62 : 0.29), 0.1); out.y = -H * (tall ? knife ? 0.42 : small ? 0.5 : 0.66 : knife ? 0.7 : small ? 0.56 : 0.88); out.turn = [0.03, knife ? 0 : tall ? 0.045 : 0.012];
      if (!tall) out.scale *= Math.min(1.5, Math.max(1, h / 0.36)); // as large in a wide view as in the narrow one of a phone camera
      if (aiming && !knife) { out.scale = 0.9; out.x = 0; out.y = -(this.sight + (this.type === 'rail' && !this.parts?.optic ? 0.05 : 0.002)) * out.scale; out.turn = [0, 0]; }
      return out;
    }
    slash() { this.cut = 0; return this.duration || 0; }
    fire() { this.kick = 1; if (this.act) shot(this); if (this.def.onFire) this.def.onFire(this); }
    breakWeak(w) {
      if (!w.alive) return; w.alive = false; this.flash = 1;
      w.object3d.getWorldPosition(t4); fx.explosion(t4.clone(), { size: w.radius * 2, color: this.color });
      const p = this.part[w.name]; for (const a of this.anchors) if (a.o.parent === p) a.on = 0;
      p.traverse((o) => { if (o.isMesh && o.material === this.glowMat) o.visible = false; });
    }
    // Blow up, remove from the scene and free it.
    explode(o = {}) {
      this.object3d.getWorldPosition(t4);
      fx.explosion(t4.clone(), { size: this.radius * (this.kind === 'boss' ? 2.4 : 2.2), color: this.color, kind: this.kind === 'boss' ? 'boss' : 'drone', ...o });
      this.object3d.removeFromParent(); this.dispose();
    }
    update(dt) { if (!this.stepped) { this.stepped = true; this.step(dt); } }
    step(dt) {
      if (HOLDS[this.type] && camera && !this.hold && !this.bare) inHand(this);
      this.t += dt; this.flash *= Math.exp(-11 * dt); this.kick *= Math.exp(-(this.def.recover || 12) * dt);
      this.chargeNow = damp(this.chargeNow, this.charge, 10, dt); this.aim = damp(this.aim, this.aiming ? 1 : 0, 12, dt);
      this.hullMat.color.copy(room); this.hullMat.uniforms.flash.value = this.flash;
      const low = this.health < 0.35 && this.kind !== 'blaster' && this.kind !== 'melee' && this.kind !== 'prop' && this.kind !== 'fighter';
      const flick = low ? (Math.sin(this.t * 31) + Math.sin(this.t * 47) > 0.3 ? 0.35 : 1) : 1;
      this.power = flick * (0.92 + 0.08 * Math.sin(this.t * 5)) + this.chargeNow * 0.9 + this.flash * 1.5;
      this.glowMat.color.setScalar(this.power);
      if (this.def.tick) this.def.tick(this, dt);
      if (this.kind === 'prop') this.glowMat.color.setHex(this.color).multiplyScalar(this.power);
      if (!this.shown()) return;
      for (const a of this.anchors) {
        if (!a.on) continue;
        a.o.getWorldPosition(t3); this.object3d.getWorldScale(sc);
        const s = a.size * this.size * sc.x * (1 + this.chargeNow * a.charge);
        t4.subVectors(camP, t3); const d = t4.length(); if (d > 1e-4) t3.addScaledVector(t4, Math.min(s * 0.45, d * 0.5) / d);
        sprite(t3, s, a.c, a.on * a.b * Math.min(1.3, this.power), 0.22, GLOW);
        if (this.chargeNow > 0.05 && a.charge > 0.5 && this.kind !== 'blaster') sprite(t3, s * 0.4 * this.chargeNow, WHITE, this.chargeNow * 0.8, 0.3, FLARE, this.t * 2);
      }
      if (low && (this.smoke -= dt) < 0) {
        this.smoke = LOW ? 0.16 : 0.09; this.object3d.getWorldPosition(t3);
        randDir(dirV).multiplyScalar(this.radius * 0.4); t3.add(dirV); dirV.set(rand(-0.1, 0.1), 0.45, rand(-0.1, 0.1));
        emit(t3, dirV, { life: 0.9, s0: this.radius * 0.18, s1: this.radius * 0.6, c: [0.16, 0.16, 0.19], cell: SMOKE, b: 0.65, cover: 1, spin: rand(-1, 1) });
      }
    }
    shown() { let o = this.object3d; while (o) { if (!o.visible) return false; if (o === scene) return true; o = o.parent; } return !scene; }
    dispose() { live.delete(this); this.hullMat.dispose(); this.glowMat.dispose(); for (const g of Object.values(this.fitted || {})) g.userData.mat.dispose(); this.object3d.traverse((o) => { if (o.isInstancedMesh) o.dispose(); }); }
  }
  const K = (fn) => { const k = new Kit(); fn(k); return k.done(); };

  // Small hardware shared by the guns. x is the side face it sits on; both sides get one unless one is given.
  const screw = (k, x, y, z, r = 0.004, o = {}) => {
    const M = new THREE.Matrix4().makeRotationY(-Math.PI / 2).setPosition(x, y, z);
    k.add(turn([[0, -0.001], [r, -0.001], [r, 0.0004], [r * 0.82, 0.001], [0, 0.001]], 10), o.c || C.steel, { m: M, mirror: !o.one }); k.add(turn([[0, 0], [r * 0.5, 0], [r * 0.5, 0.00115], [0, 0.00115]], 6), C.bore, { m: M, mirror: !o.one });
  };
  const railTop = (k, y, z0, z1, w = 0.02, c = C.black) => { // the slotted mounting rail real sights clamp to
    k.add(box(w * 0.78, 0.005, z1 - z0, 0.0008), c, { p: [0, y + 0.0015, (z0 + z1) / 2] });
    for (let z = z0 + 0.004; z < z1 - 0.003; z += 0.0105) k.add(plate([[-w * 0.4, 0], [w * 0.4, 0], [w / 2, 0.0025], [w * 0.38, 0.005], [-w * 0.38, 0.005], [-w / 2, 0.0025]], 0.0056, 0.0006), c, { p: [0, y + 0.0035, z] });
  };
  const slab = (w, h, len, cut, b = 0.002) => plate([[-w / 2 + cut * 0.4, -h / 2], [w / 2 - cut * 0.4, -h / 2], [w / 2, -h / 2 + cut * 0.4], [w / 2, h / 2 - cut], [w / 2 - cut, h / 2], [-w / 2 + cut, h / 2], [-w / 2, h / 2 - cut], [-w / 2, -h / 2 + cut * 0.4]], len, b);
  const lamps = (k, x, y, z, w, h, c) => { k.add(box(x * 2, h * 2.1, w + h * 1.4, 0.0008), C.bore, { p: [0, y, z] }); k.light(box(x * 2 + 0.0006, h, w, 0.0003), c, { p: [0, y, z] }); }; // light sunk in a black slot
  const slot = (k, x, y, z, w, h) => k.add(box(x * 2, h * 2.1, w + h * 1.4, 0.0008), C.bore, { p: [0, y, z] });
  /* ---------- drones ---------- */
  const lift = (p, n = 16) => turn(p, n).rotateX(Math.PI / 2); // solid of revolution about Y, profile listed bottom to top
  // Round bar between two points.
  const rod = (k, a, b, r, c = C.black, o = {}) => {
    const A = new V3(...a), B = new V3(...b), l = A.distanceTo(B), M = new THREE.Matrix4().compose(A.clone().lerp(B, 0.5), new THREE.Quaternion().setFromUnitVectors(new V3(0, 0, -1), B.clone().sub(A).normalize()), new V3(1, 1, 1));
    k.add(turn([[0, -l / 2], [r, -l / 2], [r * (o.taper || 1), l / 2], [0, l / 2]], o.seg || 10), c, { m: M, mirror: o.mirror });
  };
  const bolts = (k, n, r, z, size, c = C.steel, a0 = 0) => { for (let i = 0; i < n; i++) { const a = a0 + i * TAU / n; k.add(turn([[0, 0], [size, 0], [size, size * 0.6], [0, size * 0.6]], 6), c, { p: [Math.cos(a) * r, Math.sin(a) * r, z] }); } };
  const bolt = (k, x, y, z, r, o = {}) => k.add(turn([[0, 0], [r, 0], [r, r * 0.55], [0, r * 0.55]], 6), C.steel, { p: [x, y, z], ...o });
  const motor = (k, p, s = 1, o = {}) => {
    const q = { ...o, p, s };
    k.add(lift([[0, -0.022], [0.017, -0.022], [0.019, -0.018], [0.019, -0.012], [0, -0.012]]), C.black, q); k.add(lift([[0, -0.012], [0.0145, -0.012], [0.0145, -0.004], [0, -0.004]]), C.copper, q);
    k.add(lift([[0, -0.004], [0.019, -0.004], [0.0195, 0.008], [0.016, 0.013], [0.006, 0.014], [0.0045, 0.022], [0, 0.022]]), C.frame, q);
  };
  const blades = (r, n = 2, w = 1) => K((k) => {
    for (let i = 0; i < n; i++) k.add(top(soft([[0.004, -0.007 * w], [r * 0.3, -0.0125 * w], [r * 0.85, -0.0085 * w], [r, 0], [r * 0.95, 0.005 * w], [r * 0.4, 0.0095 * w], [0.004, 0.006 * w]], r * 0.04), 0.0026, 0.0009), C.dark, { r: [0, i * TAU / n, 0] });
    k.add(lift([[0, -0.004], [0.0085, -0.004], [0.009, 0.004], [0.005, 0.0075], [0, 0.008]], 12), C.steel);
  });
  // Camera eye: a deep machined barrel under a hood, dark glass, and a red iris that is lit from inside. Looks down -Z.
  const RED = 0xff2412, EMBER = 0xff8a5c;
  const eye = (k, p, r) => {
    const q = [p[0], p[1], p[2] - r * 0.27];
    k.add(turn([[0, -r * 0.9], [r, -r * 0.9], [r * 1.12, -r * 0.6], [r * 1.12, r * 0.3], [r * 1.02, r * 0.48], [r * 0.86, r * 0.48], [r * 0.8, r * 0.18], [0, r * 0.18]], 28), C.black, { p }); k.add(turn([[r * 1.12, -r * 0.3], [r * 1.2, -r * 0.26], [r * 1.2, -r * 0.02], [r * 1.12, r * 0.02]], 28), C.steel, { p });
    for (let i = 0; i < 8; i++) { const a = i * TAU / 8 + TAU / 16; k.add(box(r * 0.1, r * 0.22, r * 0.1, r * 0.02), C.bore, { p: [p[0] + Math.cos(a) * r * 0.93, p[1] + Math.sin(a) * r * 0.93, p[2] - r * 0.46], r: [0, 0, a - TAU / 4] }); }
    k.add(ball(r * 0.76, 22, 14), 0x140606, { p, s: [1, 1, 0.5], surf: [POLISHED, 0.06, 1] });
    k.light(hoop(r * 0.6, r * 0.085, 36, 8), RED, { p: [q[0], q[1], q[2] - r * 0.02], s: [1, 1, 0.5] }); k.light(disc(r * 0.36, r * 0.03, 24), RED, { p: [q[0], q[1], q[2] - r * 0.1] }); k.light(ball(r * 0.15, 12, 8), EMBER, { p: [q[0], q[1], q[2] - r * 0.13], s: [1, 1, 0.5] });
  };
  // Ducted fan: a thick rounded ring round the blades, struts under it, a motor in the middle, lit marks on the outside. Stands on Y.
  const duct = (k, p, r, h, c, o = {}) => {
    const q = { ...o, p }, w = o.w || 0.022;
    k.add(lift([[r, -h * 0.5], [r + w * 0.45, -h * 0.5], [r + w * 0.95, -h * 0.3], [r + w, -h * 0.12], [r + w, h * 0.2], [r + w * 0.8, h * 0.42], [r + w * 0.4, h * 0.5], [r + w * 0.12, h * 0.44], [r, h * 0.28], [r, -h * 0.5]], LOW ? 18 : 28), o.paint || C.night, q);
    k.add(lift([[r + w, -h * 0.02], [r + w * 1.1, 0], [r + w * 1.1, h * 0.17], [r + w, h * 0.19]], LOW ? 18 : 28), C.black, q); k.add(lift([[r + w * 0.93, -h * 0.34], [r + w * 1.04, -h * 0.3], [r + w * 1.06, -h * 0.17], [r + w, -h * 0.13]], LOW ? 18 : 28), C.steel, q);
    for (let i = 0; i < 3; i++) k.light(turn([[r + w * 1.08, h * 0.05], [r + w * 1.17, h * 0.06], [r + w * 1.17, h * 0.12], [r + w * 1.08, h * 0.13]], 10, i * TAU / 3 + 0.2, i * TAU / 3 + 1.35).rotateX(Math.PI / 2), c, q);
    for (let i = 0; i < 3; i++) { const a = i * TAU / 3 + (o.turn || 0.5); k.add(slab(r * 1.02, h * 0.22, 0.014, 0.003, 0.002).translate(r * 0.5, 0, 0).rotateY(a), C.black, { ...o, p: [p[0], p[1] - h * 0.32, p[2]] }); }
    k.add(lift([[0, -h * 0.5], [r * 0.2, -h * 0.46], [r * 0.25, -h * 0.3], [r * 0.25, 0], [r * 0.2, h * 0.04], [0, h * 0.05]], 18), C.steel, q);
    if (!LOW) for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + 0.35; k.add(lift([[0, 0], [w * 0.2, 0], [w * 0.2, 0.003], [0, 0.003]], 6), C.steel, { ...o, p: [p[0] + Math.cos(a) * (r + w * 0.42), p[1] + h * 0.485, p[2] + Math.sin(a) * (r + w * 0.42)] }); }
  };
  const DRONES = {
    // The common drone: an armoured hull between four thick ducted fans, one red eye in front, two short barrels under it.
    scout: {
      color: C.scout, radius: 0.34, tile: 3, wear: 0.45,
      parts: () => {
        const out = { body: { geo: K((k) => {
          k.add(side(soft([[-0.15, -0.03], [-0.158, 0.025], [-0.11, 0.066], [0.05, 0.074], [0.118, 0.05], [0.14, 0.012], [0.135, -0.04], [0.08, -0.07], [-0.09, -0.068]], 0.02), 0.122, 0.024), C.night);
          k.add(side(soft([[-0.115, 0.05], [-0.07, 0.092], [0.03, 0.094], [0.085, 0.066], [0.06, 0.05]], 0.012), 0.076, 0.014), C.slate); for (let i = 0; i < 4; i++) k.add(box(0.042, 0.004, 0.0075, 0.001), C.bore, { p: [0, 0.0945, 0.05 - i * 0.017] });
          k.add(side(soft([[-0.105, -0.035], [-0.105, 0.03], [-0.07, 0.046], [0.03, 0.046], [0.075, 0.02], [0.07, -0.038]], 0.01), 0.134, 0.006), C.frame); for (const [y, z] of [[0.03, 0.075], [-0.026, 0.09], [0.024, -0.045], [-0.026, -0.056]]) bolt(k, 0.0675, y, z, 0.0042, { r: [0, -Math.PI / 2, 0], mirror: true });
          k.add(box(0.1365, 0.004, 0.09, 0.001), C.bore, { p: [0, -0.012, 0.02] }); for (let i = 0; i < 3; i++) k.add(box(0.1362, 0.012, 0.006, 0.001), C.bore, { p: [0, 0.024, 0.045 + i * 0.012], r: [0.4, 0, 0] });
          // brow over the eye, cheeks beside it
          k.add(plate(soft([[-0.07, 0.036], [-0.05, 0.066], [0.05, 0.066], [0.07, 0.036], [0.052, 0.046], [-0.052, 0.046]], 0.004), 0.062, 0.006), C.slate, { p: [0, 0.004, -0.147], r: [0.1, 0, 0] }); k.add(slab(0.022, 0.062, 0.05, 0.007, 0.004), C.frame, { p: [0.068, -0.006, -0.128], mirror: true }); k.light(box(0.004, 0.03, 0.004, 0.001), C.scout, { p: [0.0755, -0.004, -0.1535], mirror: true });
          eye(k, [0, -0.004, -0.14], 0.049);
          // arms: deep beams, bolted at the root
          for (const z of [-0.155, 0.155]) { rod(k, [0.04, 0.012, z * 0.42], [0.115, 0.03, z * 0.76], 0.026, C.frame, { mirror: true, taper: 0.8, seg: 8 }); rod(k, [0.04, -0.03, z * 0.4], [0.13, 0.012, z * 0.8], 0.0085, C.steel, { mirror: true }); duct(k, [0.2, 0.04, z], 0.098, 0.062, C.scout, { mirror: true, turn: z < 0 ? 0.6 : -0.6 }); }
          // twin barrels, battery, tail lamps
          k.add(slab(0.11, 0.034, 0.12, 0.008, 0.004), C.dark, { p: [0, -0.084, 0.02] }); k.add(slab(0.026, 0.028, 0.08, 0.006, 0.003), C.slate, { p: [0.036, -0.083, -0.06], mirror: true }); k.add(turn([[0, -0.05], [0.0078, -0.05], [0.0078, 0.03], [0.0108, 0.034], [0.0108, 0.052], [0.006, 0.053], [0.0055, 0.03], [0, 0.03]], 14), C.black, { p: [0.036, -0.083, -0.12], mirror: true });
          for (const x of [-0.03, 0, 0.03]) k.light(box(0.02, 0.005, 0.004, 0.001), RED, { p: [x, 0.03, 0.128], r: [0.5, 0, 0] }); k.add(slab(0.07, 0.03, 0.02, 0.006, 0.003), C.bore, { p: [0, -0.018, 0.137] }); for (let i = 0; i < 3; i++) k.add(box(0.066, 0.003, 0.004, 0.0008), C.steel, { p: [0, -0.026 + i * 0.008, 0.148] });
          k.add(side(soft([[0.02, -0.095], [0.045, -0.095], [0.06, -0.13], [0.05, -0.132]], 0.003), 0.012, 0.003), C.black, { p: [0.045, 0, 0], mirror: true }); rod(k, [0.03, 0.08, 0.07], [0.036, 0.135, 0.095], 0.003, C.rubber, { seg: 8 });
        }) } };
        const p = blades(0.094, 5, 1.9); [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([x, z], i) => { out['rotor' + i] = { geo: p, p: [x * 0.2, 0.048, z * 0.155] }; }); return out;
      },
      anchors: [{ in: 'body', p: [0, -0.004, -0.18], size: 0.11, b: 0.55, color: RED }], muzzles: [{ in: 'body', p: [0, -0.02, -0.19] }],
      tick(m, dt) {
        for (let i = 0; i < 4; i++) m.part['rotor' + i].rotation.y += dt * (i === 0 || i === 3 ? 41 : -41);
        m.rig.rotation.set(Math.sin(m.t * 1.7) * 0.06, Math.sin(m.t * 0.9) * 0.16, Math.sin(m.t * 2.3) * 0.08); m.rig.position.y = Math.sin(m.t * 3.1) * 0.01;
      },
    },
    // A gunship: lift fans in the wings, two jet pipes, a gun under each wing.
    striker: {
      color: C.striker, radius: 0.44, scale: 0.95, tile: 2.4, wear: 0.45,
      parts: () => {
        const wing = (sx) => K((k) => {
          const M = new THREE.Matrix4().makeScale(sx, 1, 1), w = soft([[0, -0.17], [0.16, -0.15], [0.38, 0.05], [0.42, 0.2], [0.39, 0.22], [0.22, 0.12], [0, 0.13]], 0.02), h = new THREE.Path(); h.absarc(0.142, -0.015, 0.082, 0, TAU, true); w.holes.push(h);
          k.add(top(w, 0.036, 0.012), C.night, { m: M });
duct(k, [0.142 * sx, 0, 0.015], 0.083, 0.066, C.striker, { w: 0.024, turn: sx * 0.5 });
          k.add(top([[0.03, -0.115], [0.14, -0.105], [0.142, -0.109], [0.03, -0.119]], 0.0275, 0.0004), C.bore, { m: M }); k.light(top([[0.3, 0.171], [0.385, 0.2245], [0.387, 0.2215], [0.302, 0.167]], 0.018, 0.0006), C.striker, { m: M });
          k.add(plate(soft([[-0.004, 0], [0.004, 0], [0.004, -0.045], [-0.004, -0.045]], 0.002), 0.07, 0.002), C.frame, { p: [0.265, -0.005, -0.02], m: M });
          k.add(slab(0.04, 0.036, 0.13, 0.009, 0.004), C.slate, { p: [0.265, -0.056, 0.0], m: M }); k.add(turn([[0, -0.09], [0.0095, -0.09], [0.0095, 0.04], [0.0135, 0.046], [0.0135, 0.084], [0.011, 0.088], [0.0065, 0.088], [0.006, 0.07], [0, 0.07]], 14), C.black, { p: [0.265, -0.056, -0.125], m: M }); k.add(turn([[0.0095, -0.004], [0.0125, -0.003], [0.0125, 0.003], [0.0095, 0.004]], 14), C.steel, { p: [0.265, -0.056, -0.1], m: M }); k.light(disc(0.006, 0.001, 10), C.striker, { p: [0.265, -0.056, -0.198], m: M });
        });
        const fan = blades(0.075, 6, 1.7);
        return {
          body: { geo: K((k) => {
            k.add(top(soft([[0.05, 0.35], [0.075, 0.3], [0.09, 0.14], [0.1, -0.12], [0.075, -0.31], [-0.075, -0.31], [-0.1, -0.12], [-0.09, 0.14], [-0.075, 0.3], [-0.05, 0.35]], 0.03), 0.115, 0.036), C.night);
            k.add(top(soft([[0, 0.3], [0.032, 0.23], [0.05, 0.02], [0.034, -0.24], [-0.034, -0.24], [-0.05, 0.02], [-0.032, 0.23]], 0.02), 0.05, 0.018), C.frame, { p: [0, 0.06, 0] });
            for (const z of [-0.16, 0.05]) k.add(top([[-0.09, z], [0.09, z], [0.09, z + 0.0025], [-0.09, z + 0.0025]], 0.0905, 0.0003), C.bore); for (let i = 0; i < 5; i++) k.add(box(0.04, 0.003, 0.006, 0.0008), C.bore, { p: [0, 0.0755, 0.03 + i * 0.016] });
            k.add(side(soft([[-0.31, 0.03], [-0.17, 0.03], [-0.25, 0.15], [-0.31, 0.17]], 0.012), 0.012, 0.004), C.slate, { p: [0.062, 0, 0], r: [0, 0, -0.42], mirror: true });
            k.add(slab(0.05, 0.045, 0.16, 0.012, 0.006), C.frame, { p: [0.098, 0.0, -0.05], mirror: true }); k.add(slab(0.038, 0.032, 0.01, 0.008, 0.002), C.bore, { p: [0.098, 0.0, -0.132], mirror: true }); // intakes
            k.add(turn([[0.03, -0.07], [0.036, -0.072], [0.041, -0.03], [0.046, 0.04], [0, 0.04]].map(([r, z]) => [r, z]), 20), C.black, { p: [0.044, 0, 0.3], mirror: true }); bolts(k, 8, 0.0385, 0.33, 0.003); k.light(disc(0.03, 0.002, 16), 0xffb08a, { p: [0.044, 0, 0.352], r: [0, Math.PI, 0], mirror: true });
            k.add(slab(0.13, 0.13, 0.1, 0.03, 0.008), C.frame, { p: [0, -0.012, -0.325] }); eye(k, [0, -0.012, -0.375], 0.054);
            k.light(top([[0.0445, 0.33], [0.074, 0.19], [0.0765, 0.19], [0.0475, 0.333]], 0.006, 0.0006), C.striker, { p: [0, 0.012, 0], mirror: true });
          }) },
          wingL: { geo: wing(-1), p: [-0.085, 0, 0] }, wingR: { geo: wing(1), p: [0.085, 0, 0] }, fanL: { geo: fan, in: 'wingL', p: [-0.142, 0.002, 0.015] }, fanR: { geo: fan, in: 'wingR', p: [0.142, 0.002, 0.015] },
        };
      },
      anchors: [{ in: 'body', p: [0.044, 0, 0.37], size: 0.11, charge: 0, b: 0.5 }, { in: 'body', p: [-0.044, 0, 0.37], size: 0.11, charge: 0, b: 0.5 }, { in: 'body', p: [0, -0.012, -0.42], size: 0.11, charge: 0.1, b: 0.55, color: RED },
        { in: 'wingL', p: [-0.265, -0.056, -0.21], size: 0.04, charge: 2.6, b: 0.45 }, { in: 'wingR', p: [0.265, -0.056, -0.21], size: 0.04, charge: 2.6, b: 0.45 }],
      muzzles: [{ in: 'wingL', p: [-0.265, -0.056, -0.22] }, { in: 'wingR', p: [0.265, -0.056, -0.22] }],
      tick(m, dt) {
        const f = 0.1 + Math.sin(m.t * 2.2) * 0.05 - m.chargeNow * 0.2; m.part.fanL.rotation.y += dt * 37; m.part.fanR.rotation.y -= dt * 37;
        m.part.wingL.rotation.z = -f; m.part.wingR.rotation.z = f; m.rig.rotation.set(Math.sin(m.t * 1.3) * 0.05, 0, Math.sin(m.t * 1.1) * 0.12);
      },
    },
    // Bulwark: a flying door. Loses an armour plate at 75%, 50% and 25% health.
    tank: {
      color: C.tank, radius: 0.46, scale: 0.85, tile: 2, wear: 0.5,
      parts: () => {
        const armour = K((k) => {
          k.add(plate(soft([[-0.2, -0.13], [0.2, -0.13], [0.27, 0.02], [0.17, 0.15], [-0.17, 0.15], [-0.27, 0.02]], 0.018), 0.06, 0.013), C.night); k.add(plate(soft([[-0.14, -0.09], [0.14, -0.09], [0.19, 0.02], [0.12, 0.105], [-0.12, 0.105], [-0.19, 0.02]], 0.014), 0.074, 0.006), C.frame);
          for (const [x, y] of [[-0.175, -0.108], [0.175, -0.108], [0.225, 0.02], [-0.225, 0.02], [0.15, 0.128], [-0.15, 0.128]]) k.add(turn([[0, 0], [0.011, 0], [0.011, 0.006], [0, 0.006]], 6), C.steel, { p: [x, y, -0.029] });
          k.add(slab(0.12, 0.022, 0.01, 0.004, 0.002), C.bore, { p: [0, 0.03, -0.036] }); k.light(box(0.1, 0.006, 0.006, 0.001), C.tank, { p: [0, 0.03, -0.04] });
        });
        const shieldDoor = (sx) => K((k) => {
          const M = new THREE.Matrix4().makeScale(sx, 1, 1);
          k.add(plate(soft([[0.012, -0.33], [0.2, -0.33], [0.36, -0.06], [0.36, 0.1], [0.23, 0.33], [0.012, 0.33]], 0.016), 0.045, 0.011), C.night, { m: M }); k.add(plate(soft([[0.06, -0.25], [0.165, -0.25], [0.285, -0.04], [0.285, 0.07], [0.19, 0.24], [0.06, 0.24]], 0.016), 0.06, 0.007), C.slate, { m: M });
          for (const y of [-0.16, 0, 0.16]) k.add(slab(0.17, 0.03, 0.012, 0.005, 0.003), C.black, { p: [0.15, y, -0.034], m: M }); for (const [x, y] of [[0.035, -0.29], [0.035, 0.29], [0.035, 0.1], [0.035, -0.1], [0.185, -0.29], [0.325, -0.04], [0.325, 0.08], [0.21, 0.285]]) k.add(turn([[0, 0], [0.01, 0], [0.01, 0.006], [0, 0.006]], 6), C.steel, { p: [x, y, -0.022], m: M });
          k.light(box(0.004, 0.44, 0.006, 0.001), C.tank, { p: [0.052, 0, -0.024], m: M });
        });
        const at = (a) => ({ geo: armour, p: [Math.sin(a) * 0.33, Math.cos(a) * 0.33, -0.2], r: [-0.42 * Math.cos(a), 0.42 * Math.sin(a), -a] });
        return {
          body: { geo: K((k) => {
            k.add(turn([[0, -0.32], [0.17, -0.32], [0.29, -0.21], [0.32, -0.19], [0.32, 0], [0.27, 0.13], [0.24, 0.15], [0, 0.17]], 8), C.slate); k.add(turn([[0.3, -0.12], [0.335, -0.12], [0.335, -0.07], [0.3, -0.07]], 8), C.frame);
            for (let i = 0; i < 8; i++) k.add(slab(0.09, 0.012, 0.1, 0.002, 0.002), C.bore, { p: [0, 0.292, 0.145], r: [0.5, 0, 0], m: new THREE.Matrix4().makeRotationZ((i + 0.5) * TAU / 8) });
            for (const y of [0.3, -0.3]) {
              rod(k, [0.2, y * 0.5, 0.06], [0.45, y, 0.06], 0.032, C.frame, { mirror: true }); rod(k, [0.22, y * 0.75, 0.11], [0.42, y * 1.05, 0.1], 0.012, C.steel, { mirror: true });
              k.add(turn([[0.078, -0.12], [0.088, -0.13], [0.1, -0.09], [0.1, 0.08], [0.09, 0.12], [0.078, 0.11], [0.074, 0], [0.078, -0.12]], 22), C.slate, { p: [0.45, y, 0.08], mirror: true }); k.add(turn([[0.1, -0.012], [0.105, -0.008], [0.105, 0.008], [0.1, 0.012]], 22), C.black, { p: [0.45, y, 0.03], mirror: true });
              for (let i = 0; i < 7; i++) k.add(box(0.066, 0.004, 0.026, 0.001), C.black, { p: [0.038, 0, 0], r: [0.7, 0, 0], m: new THREE.Matrix4().makeRotationZ(i * TAU / 7).setPosition(0.45, y, 0.02), mirror: true }); k.add(turn([[0, -0.1], [0.02, -0.08], [0.024, 0.05], [0, 0.075]], 14), C.steel, { p: [0.45, y, 0.05], mirror: true });
              k.light(hoop(0.062, 0.004, 28, 6), C.tank, { p: [0.45, y, 0.17], mirror: true });
            }
          }) },
          gun: { geo: K((k) => {
            k.add(turn([[0, -0.1], [0.17, -0.1], [0.18, -0.08], [0.18, 0.0], [0.14, 0.05], [0.11, 0.06], [0.11, 0.17], [0.128, 0.18], [0.134, 0.19], [0.134, 0.265], [0.128, 0.275], [0.095, 0.275], [0.085, 0.25], [0.08, 0.12], [0, 0.12]], 26), C.black); bolts(k, 12, 0.158, -0.03, 0.009);
            for (let i = 0; i < 3; i++) { k.add(turn([[0.11, -0.008], [0.122, -0.006], [0.122, 0.006], [0.11, 0.008]], 24), C.frame, { p: [0, 0, -0.075 - i * 0.035] }); k.light(hoop(0.1108, 0.0022, 32, 5), C.tank, { p: [0, 0, -0.0925 - i * 0.035] }); }
            for (let i = 0; i < 8; i++) { const a = i * TAU / 8; k.add(box(0.02, 0.004, 0.045, 0.001), C.bore, { p: [Math.cos(a) * 0.134, Math.sin(a) * 0.134, -0.228], r: [0, 0, a + TAU / 4] }); } k.light(disc(0.05, 0.004, 18), C.tank, { p: [0, 0, -0.13] }); k.add(turn([[0.048, -0.01], [0.082, -0.01], [0.082, 0.004], [0.05, 0.01]], 20), C.steel, { p: [0, 0, -0.13] });
          }), p: [0, 0, -0.12] },
          doorL: { geo: shieldDoor(-1), p: [0, 0, -0.52], bake: [-0.55, 0, -0.35] }, doorR: { geo: shieldDoor(1), p: [0, 0, -0.52], bake: [0.55, 0, -0.35] },
          plate0: at(0), plate1: at(TAU / 3), plate2: at(-TAU / 3),
        };
      },
      anchors: [{ in: 'gun', p: [0, 0, -0.24], size: 0.15, charge: 1.4, b: 0.5 }, ...[[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([x, y]) => ({ in: 'body', p: [0.45 * x, 0.3 * y, 0.2], size: 0.1, charge: 0, b: 0.45 }))],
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
    // Cinder: a contact mine that flies. The casing opens and spins up as setCharge rises.
    kamikaze: {
      color: C.kamikaze, radius: 0.36, scale: 1.12, tile: 2.6, wear: 0.7,
      parts: () => ({
        core: { geo: K((k) => k.light(ball(0.118, 20, 14), C.kamikaze)) },
        shell: { geo: K((k) => {
          k.add(shards(0.178, 1, 0.94, 0.05), C.slate); const g = new THREE.IcosahedronGeometry(1, 0).attributes.position, seen = new Set(), v = new V3();
          for (let i = 0; i < g.count; i++) {
            v.fromBufferAttribute(g, i); const id = v.toArray().map((x) => x.toFixed(2)).join(); if (seen.has(id)) continue; seen.add(id);
            const M = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, 0, -1), v)), n = seen.size;
            k.add(turn([[0, 0.15], [0.05, 0.15], [0.052, 0.176], [0.044, 0.186], [0.028, 0.19], [0, 0.19]], 18), n % 3 ? C.frame : C.red, { m: M }); for (let j = 0; j < 6; j++) { const a = j * TAU / 6; k.add(turn([[0, 0], [0.0055, 0], [0.0055, 0.004], [0, 0.004]], 6), C.steel, { p: [Math.cos(a) * 0.0385, Math.sin(a) * 0.0385, -0.1865], m: M }); }
            k.add(turn([[0, 0.185], [0.017, 0.185], [0.0155, 0.235], [0.011, 0.24], [0.011, 0.262], [0.008, 0.272], [0, 0.275]], 14), C.black, { m: M }); k.add(turn([[0, 0.266], [0.0125, 0.266], [0.0125, 0.278], [0.0085, 0.287], [0, 0.29]], 14), C.brass, { m: M }); k.light(hoop(0.0172, 0.0013, 20, 5), C.kamikaze, { p: [0, 0, -0.196], m: M });
          }
        }) },
      }),
      anchors: [{ in: 'core', p: [0, 0, 0], size: 0.26, charge: 0.5, b: 0.4 }], muzzles: [{ in: 'core', p: [0, 0, 0] }],
      tick(m, dt) {
        const s = m.part.shell, sp = 1.3 + m.chargeNow * 13; s.rotation.x += dt * sp; s.rotation.y += dt * sp * 0.7;
        s.scale.setScalar(1 + m.chargeNow * 0.35 + Math.sin(m.t * (4 + m.chargeNow * 22)) * 0.02);
        m.part.core.scale.setScalar(1 + m.chargeNow * 0.35 + Math.sin(m.t * 9) * 0.05);
      },
    },
    // Needle: a flying rifle on three rotors. The ring slides up the barrel as it charges.
    sniper: {
      color: C.sniper, radius: 0.38, tile: 3, wear: 0.45,
      parts: () => {
        const out = {
          body: { geo: K((k) => {
            k.add(turn([[0, -0.24], [0.035, -0.24], [0.06, -0.215], [0.066, -0.18], [0.066, 0.0], [0.05, 0.035], [0.032, 0.05], [0, 0.05]], 20), C.slate); k.add(turn([[0.066, -0.1], [0.0685, -0.098], [0.0685, -0.03], [0.066, -0.028]], 20), C.night); k.add(turn([[0.066, -0.17], [0.0685, -0.168], [0.0685, -0.15], [0.066, -0.148]], 20), C.night);
            for (let i = 0; i < 6; i++) k.add(box(0.011, 0.004, 0.07, 0.0015), C.bore, { p: [0, 0.0665, 0.11], m: new THREE.Matrix4().makeRotationZ((i + 0.5) * TAU / 6) });
            k.add(turn([[0, -0.1], [0.021, -0.1], [0.021, -0.03], [0.0165, -0.02], [0.0135, 0.2], [0, 0.2]], 16), C.steel, { p: [0, 0, -0.12] }); // barrel, then brake
            k.add(turn([[0.0135, -0.05], [0.021, -0.048], [0.022, -0.044], [0.022, 0.046], [0.02, 0.05], [0.0105, 0.05], [0.0095, 0.02], [0, 0.02]], 18), C.black, { p: [0, 0, -0.38] }); for (let i = 0; i < 3; i++) k.add(box(0.0455, 0.011, 0.012, 0.0015), C.bore, { p: [0, 0, -0.355 - i * 0.022] });
            for (let i = 0; i < 3; i++) { const a = i * TAU / 3 + TAU / 12, x = Math.cos(a), y = Math.sin(a); rod(k, [x * 0.06, y * 0.06, -0.02], [x * 0.137, y * 0.137, -0.1], 0.005, C.steel); rod(k, [x * 0.137, y * 0.137, -0.09], [x * 0.137, y * 0.137, -0.46], 0.0042, C.steel); }
            k.add(slab(0.018, 0.04, 0.09, 0.004, 0.002), C.frame, { p: [0, 0.08, 0.02] }); k.add(turn([[0, -0.1], [0.022, -0.1], [0.022, -0.07], [0.017, -0.05], [0.017, 0.03], [0.026, 0.055], [0.026, 0.1], [0.022, 0.102], [0.02, 0.085], [0, 0.085]], 20), C.black, { p: [0, 0.112, 0.0] }); k.add(ball(0.0205, 18, 10), 0x140c18, { p: [0, 0.112, -0.082], s: [1, 1, 0.3], surf: [POLISHED, 0.05, 1] }); k.light(hoop(0.0215, 0.0014, 28, 5), C.sniper, { p: [0, 0.112, -0.0985] }); k.light(ball(0.005, 10, 6), C.sniper, { p: [0, 0.112, -0.089], s: [1, 1, 0.4] });
            for (let i = 0; i < 3; i++) { const a = i * TAU / 3 + TAU / 4 + TAU / 6, x = Math.cos(a), y = Math.sin(a) * 0.35, e = [x * 0.24, y * 0.24 + 0.02, i === 1 ? 0.3 : 0.08]; if (i === 1) { e[0] = 0; e[1] = 0.03; } rod(k, [x * 0.04, 0.0, 0.1], e, 0.02, C.slate, { taper: 0.8 }); duct(k, [e[0], e[1] + 0.03, e[2]], 0.086, 0.054, C.sniper, { turn: a }); k.light(ball(0.0045, 10, 6), C.sniper, { p: [e[0], e[1] - 0.013, e[2]] }); }
          }) },
          lens: { p: [0, 0, -0.3], geo: K((k) => {
            k.add(turn([[0.126, -0.014], [0.146, -0.014], [0.15, -0.01], [0.15, 0.01], [0.146, 0.014], [0.126, 0.014], [0.123, 0], [0.126, -0.014]], 40), C.black); for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + TAU / 12; k.add(slab(0.026, 0.03, 0.036, 0.005, 0.003), i % 2 ? C.slate : C.frame, { p: [Math.cos(a) * 0.143, Math.sin(a) * 0.143, 0], r: [0, 0, a + TAU / 4] }); }
            k.light(hoop(0.1235, 0.002, 48, 5), C.sniper);
          }) },
        };
        const p = blades(0.082, 5, 1.9); [[-0.208, 0.062, 0.08], [0, 0.03, 0.3], [0.208, 0.062, 0.08]].forEach((q0, i) => { out['rotor' + i] = { geo: p, p: [q0[0], q0[1] + 0.038, q0[2]] }; }); return out;
      },
      anchors: [{ in: 'body', p: [0, 0, -0.44], size: 0.06, charge: 2.6, b: 0.4 }, { in: 'body', p: [0, 0.112, -0.105], size: 0.055, charge: 0.2, b: 0.45 }],
      muzzles: [{ in: 'body', p: [0, 0, -0.44] }],
      tick(m, dt) {
        const c = m.chargeNow, l = m.part.lens; l.position.z = -0.17 - c * 0.26; for (let i = 0; i < 3; i++) m.part['rotor' + i].rotation.y += dt * (i % 2 ? -41 : 41);
        m.rig.rotation.z = Math.sin(m.t * 0.7) * 0.2 * (1 - c); m.rig.position.z = m.kick * 0.12;
      },
    },
    // Node: the generator that keeps a boss shielded.
    node: {
      color: C.node, radius: 0.3, tile: 3, wear: 0.8,
      parts: () => ({
        core: { geo: K((k) => { k.light(lift([[0, -0.1], [0.028, -0.1], [0.04, -0.06], [0.04, 0.06], [0.028, 0.1], [0, 0.1]], 18), C.node); }) },
        cage: { geo: K((k) => {
          for (const s of [1, -1]) { const S = [1, s, 1]; k.add(lift([[0, 0.1], [0.075, 0.1], [0.088, 0.112], [0.088, 0.14], [0.07, 0.155], [0.05, 0.16], [0.04, 0.2], [0.026, 0.215], [0.026, 0.25], [0.016, 0.265], [0, 0.268]], 22), C.frame, { s: S }); for (let i = 0; i < 4; i++) k.add(hoop(0.054, 0.0052, 26, 7).rotateX(Math.PI / 2), C.copper, { p: [0, s * (0.092 - i * 0.0105), 0] }); }
          for (let i = 0; i < 4; i++) {
            const M = new THREE.Matrix4().makeRotationY(i * TAU / 4 + TAU / 8); k.add(side(soft([[0.082, -0.15], [0.1, -0.15], [0.15, -0.05], [0.15, 0.05], [0.1, 0.15], [0.082, 0.15], [0.128, 0.045], [0.128, -0.045]], 0.012), 0.03, 0.005), C.shell2, { m: M });
            for (const y of [-0.13, 0.13]) k.add(turn([[0, 0], [0.007, 0], [0.007, 0.004], [0, 0.004]], 6), C.steel, { p: [0, y, -0.104], m: M });
          }
        }) },
        ring: { geo: K((k) => {
          k.add(lift([[0.232, -0.009], [0.248, -0.009], [0.252, -0.005], [0.252, 0.005], [0.248, 0.009], [0.232, 0.009], [0.23, 0], [0.232, -0.009]], 40), C.black); k.light(hoop(0.2522, 0.0016, 56, 5).rotateX(Math.PI / 2), C.node);
          for (let i = 0; i < 3; i++) { const M = new THREE.Matrix4().makeRotationY(i * TAU / 3); k.add(slab(0.05, 0.05, 0.045, 0.01, 0.004), C.slate, { p: [0, 0, -0.243], m: M }); k.light(box(0.02, 0.004, 0.004, 0.0008), C.node, { p: [0, 0, -0.2665], m: M }); }
        }) },
      }),
      anchors: [{ in: 'core', p: [0, 0, 0], size: 0.2, charge: 0.6, b: 0.45 }], muzzles: [{ in: 'core', p: [0, 0, 0] }],
      tick(m, dt) { m.part.cage.rotation.y += dt * 0.6; m.part.core.scale.setScalar(1 + 0.04 * Math.sin(m.t * 4)); m.part.ring.rotation.set(Math.sin(m.t) * 0.3, m.part.ring.rotation.y - dt * 1.2, Math.cos(m.t * 0.8) * 0.26); },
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
            k.light(ball(0.33, 18, 12), 0x1c0a38);
            k.add(shards(0.4, 1, 0.9, 0.05, (c) => c.z > -0.74), C.shell);
            k.add(turn([[0.2, 0.3], [0.31, 0.3], [0.315, 0.33], [0.29, 0.4], [0.27, 0.425], [0.235, 0.43], [0.215, 0.42], [0.19, 0.37]], 36), C.black); bolts(k, 16, 0.262, -0.422, 0.008);
            k.add(turn([[0, 0.28], [0.2, 0.3], [0.2, 0.33], [0, 0.35]], 20), C.dark);
            for (let i = 0; i < 8; i++) k.add(side([[0.3, 0.27], [0.46, 0.27], [0.41, 0.36], [0.28, 0.42]], 0.04, 0.012), C.frame, { m: new THREE.Matrix4().makeRotationZ(i * TAU / 8) });
          }) },
          eye: { in: 'core', p: [0, 0, -0.36], geo: K((k) => {
            k.light(hoop(0.158, 0.007, 44, 6), C.warden); k.add(ball(0.148, 26, 16), 0x0d0a16, { p: [0, 0, 0.02], s: [1, 1, 0.45], surf: [POLISHED, 0.05, 1] }); k.light(ball(0.042, 18, 12), 0xe6d4ff, { p: [0, 0, -0.045], s: [1, 1, 0.4] }); k.light(hoop(0.066, 0.003, 32, 5), C.warden, { p: [0, 0, -0.05] });
            for (let i = 0; i < 6; i++) k.light(box(0.004, 0.03, 0.006, 0.001), C.warden, { p: [Math.cos(i * TAU / 6) * 0.105, Math.sin(i * TAU / 6) * 0.105, -0.034], r: [0, 0, i * TAU / 6 + TAU / 4] });
          }) },
          ring1: { geo: K((k) => { for (let i = 0; i < 6; i++) { const a = i * TAU / 6; k.add(arc(0.56, 0.66, a + 0.07, a + TAU / 6 - 0.07, 0.08, 0.011, 9), C.slate); k.add(arc(0.594, 0.626, a + 0.18, a + TAU / 6 - 0.18, 0.086, 0.002, 7), C.bore); k.light(arc(0.607, 0.613, a + 0.2, a + TAU / 6 - 0.2, 0.09, 0.001, 7), C.warden); for (const d of [0.12, TAU / 6 - 0.12]) for (const r of [0.58, 0.64]) bolt(k, Math.cos(a + d) * r, Math.sin(a + d) * r, -0.039, 0.008); } }) },
          ring2: { geo: K((k) => { for (let i = 0; i < 4; i++) { const a = i * TAU / 4; k.add(arc(0.74, 0.87, a + 0.1, a + TAU / 4 - 0.1, 0.066, 0.012, 14), C.shell2); k.add(arc(0.765, 0.845, a + 0.4, a + TAU / 4 - 0.4, 0.08, 0.005, 9), C.black); for (let j = 0; j < 9; j++) k.add(box(0.066, 0.012, 0.096, 0.004), C.copper, { p: [Math.cos(a + 0.45 + j * 0.084) * 0.805, Math.sin(a + 0.45 + j * 0.084) * 0.805, 0], r: [0, 0, a + 0.45 + j * 0.084] }); for (const d of [0.17, 0.33, TAU / 4 - 0.17, TAU / 4 - 0.33]) bolt(k, Math.cos(a + d) * 0.805, Math.sin(a + d) * 0.805, -0.032, 0.012); } }) },
          ring3: { geo: K((k) => {
            for (let i = 0; i < 4; i++) {
              const a = i * TAU / 4 + TAU / 8;
              k.add(arc(1.0, 1.15, a + 0.2, a + TAU / 4 - 0.2, 0.1, 0.015, 16), C.shell); k.add(arc(1.045, 1.105, a + 0.27, a + TAU / 4 - 0.27, 0.107, 0.003, 14), C.slate); for (const d of [0.235, TAU / 4 - 0.235]) for (const r of [1.03, 1.12]) bolt(k, Math.cos(a + d) * r, Math.sin(a + d) * r, -0.049, 0.013); k.add(arc(1.03, 1.12, a + 0.13, a + TAU / 4 - 0.13, 0.07, 0.01, 8), C.dark);
              k.light(arc(1.071, 1.079, a + 0.3, a + TAU / 4 - 0.3, 0.112, 0.001, 14), C.warden);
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
          k.add(ball(0.1, 16, 12), C.black, { p: [0, 0, 0.08] }); for (const z of [-0.06, 0.02, 0.1]) k.add(turn([[0, 0], [0.009, 0], [0.009, 0.005], [0, 0.005]], 6).rotateX(Math.PI / 2), C.steel, { p: [0.055, 0.139, z], mirror: true }); for (let i = 0; i < 4; i++) k.add(box(0.05, 0.004, 0.01, 0.001), C.bore, { p: [0, 0.1405, -0.05 + i * 0.022] });
          k.light(box(0.06, 0.009, 0.045, 0.002), C.hydra, { p: [0.103, 0.068, -0.1], r: [0.1, -0.42, -0.35], mirror: true });
          k.light(ball(0.05, 10, 8), C.hydra, { p: [0, -0.005, -0.1], s: [1, 0.6, 1.5] });
          for (const z of [-0.14, -0.2, -0.255]) k.add(new THREE.ConeGeometry(0.012, 0.05, 8), C.bright, { p: [0.05 - (z + 0.14) * -0.25, -0.012, z], r: [Math.PI, 0, 0], mirror: true });
        });
        const jaw = K((k) => {
          k.add(top([[-0.09, -0.02], [0.09, -0.02], [0.085, 0.12], [0.03, 0.27], [-0.03, 0.27], [-0.085, 0.12]], 0.045, 0.015), C.frame, { p: [0, -0.03, 0] });
          for (const z of [-0.13, -0.19, -0.235]) k.add(new THREE.ConeGeometry(0.011, 0.045, 8), C.bright, { p: [0.042 + (z + 0.13) * 0.25, 0.012, z], mirror: true });
        });
        const out = {
          body: { geo: K((k) => {
            k.light(ball(0.3, 16, 12), 0x3c0f05, { s: [1, 1.12, 1] }); k.add(lift([[0.31, -0.03], [0.345, -0.026], [0.345, 0.026], [0.31, 0.03]], 30), C.steel, { p: [0, 0.1, 0] }); k.add(lift([[0.31, -0.03], [0.345, -0.026], [0.345, 0.026], [0.31, 0.03]], 30), C.steel, { p: [0, -0.1, 0] });
            k.add(shards(0.4, 1, 0.9, 0.05, (c) => !(c.z < -0.55 && Math.abs(c.y) < 0.5)), C.slate, { s: [1, 1.15, 1.05] });
            k.add(shards(0.53, 0, 0.6, 0.045, (c) => c.z > -0.45), C.shell, { s: [1, 1.15, 1.05] });
            k.add(turn([[0, 0.28], [0.17, 0.28], [0.185, 0.3], [0.185, 0.37], [0.17, 0.4], [0.135, 0.41], [0.12, 0.39], [0.11, 0.35], [0, 0.35]], 32), C.black); bolts(k, 12, 0.158, -0.402, 0.009); k.light(hoop(0.116, 0.005, 40, 6), C.hydra, { p: [0, 0, -0.388] }); k.add(ball(0.108, 24, 14), 0x140805, { p: [0, 0, -0.355], s: [1, 1, 0.4], surf: [POLISHED, 0.06, 1] }); k.light(ball(0.05, 16, 10), C.hydra, { p: [0, 0, -0.385], s: [1, 1, 0.4] });
            for (let i = 0; i < 4; i++) k.add(side([[-0.3, 0.1 - i * 0.02], [-0.7 + i * 0.07, 0.3 - i * 0.22], [-0.42, -0.02 - i * 0.03]], 0.04, 0.012), C.shell2, { p: [0.12, 0.1 - i * 0.1, 0], r: [0, 0.4, 0], mirror: true });
          }) },
          neck: { count: neckN * 3, geo: K((k) => {
            k.add(turn([[0, -0.075], [0.07, -0.075], [0.095, -0.03], [0.095, 0.02], [0.06, 0.06], [0, 0.06]], 8), C.frame);
            k.add(turn([[0.08, -0.05], [0.112, -0.035], [0.118, 0.03], [0.085, 0.03]], 8, Math.PI * 0.55, Math.PI * 1.45), C.shell);
            k.light(hoop(0.07, 0.004, 22, 5), C.hydra, { p: [0, 0, -0.0585] }); for (let i = 0; i < 3; i++) { const a = i * TAU / 3 - TAU / 4, x = Math.cos(a) * 0.098, y = Math.sin(a) * 0.098; k.add(turn([[0, -0.06], [0.011, -0.06], [0.011, 0.02], [0.006, 0.022], [0.006, 0.07], [0, 0.07]], 10), C.steel, { p: [x, y, 0] }); }
          }) },
        };
        for (let i = 0; i < 3; i++) { out['head' + i] = { geo: head, bake: [(i ? i * 2 - 3 : 0) * 0.86, i ? 0.12 : 0.85, -0.5] }; out['jaw' + i] = { geo: jaw, in: 'head' + i, p: [0, -0.02, 0] }; }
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
          k.add(plate([[-0.04, 0.02], [0.04, 0.02], [0.05, 0.2], [0, 0.42], [-0.05, 0.2]], 0.066, 0.006), C.black); for (const y of [0.05, 0.12]) bolt(k, 0, y, -0.034, 0.012);
          k.light(plate([[-0.0035, 0.18], [0.0035, 0.18], [0.0025, 0.54], [-0.0025, 0.54]], 0.071, 0.001), C.overlord);
        });
        const gun = K((k) => {
          k.add(slab(0.13, 0.13, 0.26, 0.026, 0.007), C.frame); k.add(slab(0.16, 0.05, 0.2, 0.014, 0.006), C.shell2, { p: [0, 0.075, 0.01] }); for (const z of [-0.06, 0.08]) screw(k, 0.0655, -0.01, z, 0.011); for (let i = 0; i < 4; i++) k.add(box(0.134, 0.05, 0.008, 0.002), C.bore, { p: [0, 0.0, -0.02 + i * 0.022] });
          k.add(turn([[0, -0.15], [0.05, -0.15], [0.05, -0.08], [0.036, -0.07], [0.036, 0.06], [0.044, 0.07], [0.044, 0.142], [0.038, 0.15], [0.026, 0.15], [0.024, 0.12], [0, 0.12]], 22), C.black, { p: [0, -0.01, -0.22] }); k.light(hoop(0.0365, 0.0028, 28, 5), C.overlord, { p: [0, -0.01, -0.26] }); k.light(disc(0.024, 0.004, 10), C.overlord, { p: [0, -0.01, -0.345] });
        });
        const door = K((k) => {
          k.add(arc(0.02, 0.24, -Math.PI / 2 + 0.05, Math.PI / 2 - 0.05, 0.045, 0.01, 14), C.shell); k.add(arc(0.06, 0.19, -Math.PI / 2 + 0.3, Math.PI / 2 - 0.3, 0.054, 0.005, 12), C.slate); k.add(slab(0.09, 0.034, 0.03, 0.008, 0.004), C.steel, { p: [0.12, 0, -0.03] }); for (const a of [-1.15, -0.6, 0.6, 1.15]) bolt(k, Math.cos(a) * 0.214, Math.sin(a) * 0.214, -0.022, 0.0095);
        });
        const out = {
          body: { geo: K((k) => {
            k.add(turn([[0, -0.95], [0.03, -0.9], [0.1, -0.55], [0.26, -0.3], [0.33, 0], [0.27, 0.28], [0.2, 0.4], [0, 0.42]], 28).rotateX(Math.PI / 2), C.frame);
            for (let i = 0; i < 5; i++) k.add(plate([[-0.07, -0.72], [0.07, -0.72], [0.13, -0.3], [0.13, 0.12], [0.06, 0.3], [-0.06, 0.3], [-0.13, 0.12], [-0.13, -0.3]], 0.05, 0.018), C.shell, { p: [0, 0, 0.3], m: new THREE.Matrix4().makeRotationY((i - 2) * 0.92) });
            for (const y of [-0.5, -0.62, -0.74]) { const r = 0.155 + (y + 0.5) * 0.35; k.add(lift([[r - 0.03, -0.022], [r + 0.012, -0.018], [r + 0.012, 0.018], [r - 0.03, 0.022]], 26), C.black, { p: [0, y, 0] }); k.light(hoop(r + 0.012, 0.0035, 36, 5).rotateX(Math.PI / 2), C.overlord, { p: [0, y, 0] }); }
            // crescent hull, horns reaching toward the player
            const cres = (r0, r1, t) => { const s = new THREE.Shape(); const a0 = -0.42, a1 = Math.PI + 0.42; s.absarc(0, 0, r1, a0, a1, false); s.absarc(0, -0.16, r0, a1 - 0.12, a0 + 0.12, true); s.closePath(); return plate(s, t, 0.035, 18).rotateX(Math.PI / 2); };
            k.add(cres(0.92, 1.3, 0.12), C.slate); k.add(cres(0.97, 1.24, 0.18), C.shell2); for (let i = 0; i < 15; i++) { const a = -0.3 + i / 14 * (Math.PI + 0.6); k.add(lift([[0, 0], [0.017, 0], [0.017, 0.01], [0, 0.01]], 6), C.steel, { p: [Math.cos(a) * 1.195, 0.09, -Math.sin(a) * -1.195] }); if (i % 2) k.add(box(0.2, 0.004, 0.008, 0.001), C.bore, { p: [Math.cos(a) * 1.09, 0.0895, Math.sin(a) * 1.09], r: [0, -a, 0] }); }
            k.light(new THREE.TorusGeometry(1.303, 0.006, 5, 60, Math.PI + 0.7).rotateZ(-0.35).rotateX(Math.PI / 2), C.overlord);
            for (const a of [0.35, 0.9, Math.PI / 2]) {
              const M = new THREE.Matrix4().makeRotationY(-a);
              k.add(box(0.85, 0.07, 0.11), C.dark, { p: [0.68, 0, 0], m: M, mirror: a < 1.5 }); k.add(slab(0.15, 0.13, 0.17, 0.03, 0.01), C.frame, { p: [1.1, 0.07, 0], m: M, mirror: a < 1.5 });
              k.add(side([[-0.16, 0.06], [0.05, 0.06], [-0.05, 0.13], [-0.24, 0.3]], 0.035, 0.01).rotateY(Math.PI / 2), C.shell2, { p: [1.05, 0.05, 0], m: M, mirror: a < 1.5 });
            }
            k.add(turn([[0.22, 0.24], [0.3, 0.22], [0.315, 0.25], [0.315, 0.33], [0.3, 0.36], [0.255, 0.372], [0.235, 0.36], [0.22, 0.33]], 40), C.black); bolts(k, 16, 0.278, -0.366, 0.01); k.add(turn([[0, 0.24], [0.23, 0.26], [0, 0.27]], 24), C.bore);
          }) },
          core: { p: [0, 0, -0.3], geo: K((k) => { k.light(ball(0.09, 18, 12), 0xffd0da); k.light(hoop(0.185, 0.006, 40, 6), C.overlord); for (let i = 0; i < 8; i++) k.add(box(0.014, 0.07, 0.02, 0.003), C.copper, { p: [Math.cos(i * TAU / 8) * 0.14, Math.sin(i * TAU / 8) * 0.14, 0.01], r: [0, 0, i * TAU / 8 + TAU / 4] }); }) },
          doorL: { geo: door, p: [0, 0, -0.38], r: [0, 0, Math.PI] }, doorR: { geo: door, p: [0, 0, -0.38] },
          crown: { p: [0, 0.36, 0], geo: K((k) => { k.add(turn([[0.16, -0.05], [0.25, -0.04], [0.27, 0.03], [0.2, 0.06], [0.16, 0.05]], 32).rotateX(-Math.PI / 2), C.brass); k.light(hoop(0.27, 0.004, 44, 5).rotateX(Math.PI / 2), C.overlord); }) },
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
  const grip = (k, x = -0.075, panel = C.rubber) => {
    k.add(side(soft([[x - 0.056, -0.132], [x + 0.004, -0.142], [x + 0.021, -0.062], [x + 0.034, -0.016], [x - 0.036, -0.004], [x - 0.031, -0.05]], 0.012), 0.031, 0.008), C.dark);
    k.add(side(soft([[x - 0.045, -0.12], [x - 0.004, -0.127], [x + 0.013, -0.05], [x - 0.022, -0.044]], 0.01), 0.0355, 0.004), panel);
    for (let i = 0; i < 7; i++) k.add(box(0.0362, 0.0016, 0.03 - i * 0.0006, 0.0006), panel, { p: [0, -0.056 - i * 0.0095, -(x - 0.006 - i * 0.0022)], r: [0.16, 0, 0] });
    k.add(side(soft([[x - 0.06, -0.126], [x + 0.007, -0.137], [x + 0.005, -0.15], [x - 0.061, -0.139]], 0.003), 0.034, 0.003), C.slate); screw(k, 0.0182, -0.112, -(x - 0.022), 0.0036);
    const g = soft([[x + 0.012, -0.012], [x + 0.108, -0.012], [x + 0.1, -0.066], [x + 0.018, -0.074]], 0.016); g.holes.push(soft([[x + 0.02, -0.018], [x + 0.1, -0.018], [x + 0.093, -0.06], [x + 0.025, -0.067]], 0.013));
    k.add(side(g, 0.012, 0.0022), C.dark);
    k.add(side(soft([[x + 0.045, -0.012], [x + 0.062, -0.012], [x + 0.059, -0.036], [x + 0.067, -0.054], [x + 0.059, -0.056], [x + 0.049, -0.038]], 0.005), 0.0075, 0.002), C.black);
  };
  // Open sights with a clear middle: the target stays in view while you aim. y is where they clamp on, z their middle.
  const redDot = (k, y, z) => {
    k.add(box(0.026, 0.009, 0.05, 0.002), C.black, { p: [0, y + 0.002, z] }); screw(k, 0.0132, y + 0.002, z + 0.012, 0.004); k.add(turn([[0, 0], [0.006, 0], [0.0064, 0.0015], [0.0064, 0.006], [0, 0.007]], 14).rotateY(-Math.PI / 2), C.black, { p: [0.0165, y + 0.022, z + 0.002] });
    k.add(turn([[0.0158, -0.03], [0.0186, -0.03], [0.0192, -0.028], [0.0192, -0.02], [0.018, -0.017], [0.018, 0.016], [0.0192, 0.019], [0.0192, 0.029], [0.0186, 0.031], [0.0158, 0.031], [0.0158, -0.03]], 28), C.night, { p: [0, y + 0.0245, z] }); k.add(box(0.014, 0.01, 0.03, 0.002), C.black, { p: [0, y + 0.008, z] }); k.light(ball(0.0008, 8, 6), C.red, { p: [0, y + 0.0245, z - 0.03] });
  };
  const windowSight = (k, y, z) => {
    k.add(side(soft([[-z - 0.045, y - 0.003], [-z + 0.045, y - 0.003], [-z + 0.045, y + 0.012], [-z - 0.045, y + 0.012]], 0.003), 0.034, 0.003), C.night); for (const d of [-0.028, 0.028]) screw(k, 0.0172, y + 0.0045, z + d, 0.0036);
    const w = soft([[-0.0235, y + 0.008], [0.0235, y + 0.008], [0.0235, y + 0.046], [0.0185, y + 0.052], [-0.0185, y + 0.052], [-0.0235, y + 0.046]], 0.003); w.holes.push(soft([[-0.0192, y + 0.0135], [0.0192, y + 0.0135], [0.0192, y + 0.044], [0.016, y + 0.0478], [-0.016, y + 0.0478], [-0.0192, y + 0.044]], 0.003));
    k.add(plate(w, 0.05, 0.002), C.night, { p: [0, 0, z - 0.008] }); k.add(turn([[0, 0], [0.0068, 0], [0.0072, 0.0015], [0.0072, 0.006], [0, 0.007]], 14).rotateY(Math.PI / 2), C.black, { p: [-0.017, y + 0.0045, z + 0.018] }); for (const x of [-0.006, 0.006]) k.add(ball(0.0026, 10, 6), C.rubber, { p: [x, y + 0.0065, z + 0.045] });
    k.light(ball(0.0008, 8, 6), C.red, { p: [0, y + 0.0305, z - 0.03] });
  };
  // A large window in a thick rounded hood. You look straight through it.
  const hoodSight = (k, y, z) => {
    k.add(side(soft([[-z - 0.05, y - 0.004], [-z + 0.052, y - 0.004], [-z + 0.052, y + 0.006], [-z + 0.04, y + 0.0135], [-z - 0.05, y + 0.0135]], 0.004), 0.042, 0.004), C.night); for (const d of [-0.03, 0.03]) screw(k, 0.0212, y + 0.0045, z + d, 0.0042, { c: C.black });
    const ring = (w, h, r) => soft([[-w, y + 0.009], [w, y + 0.009], [w, y + 0.009 + h - r], [w - r, y + 0.009 + h], [-w + r, y + 0.009 + h], [-w, y + 0.009 + h - r]], 0.006);
    const a = ring(0.0315, 0.0555, 0.013), b = ring(0.0288, 0.0515, 0.012), hole = (w, h, r, lift) => soft([[-w, y + lift], [w, y + lift], [w, y + lift + h - r], [w - r, y + lift + h], [-w + r, y + lift + h], [-w, y + lift + h - r]], 0.004);
    a.holes.push(hole(0.0252, 0.0418, 0.0085, 0.0165)); b.holes.push(hole(0.0252, 0.0418, 0.0085, 0.0165));
    k.add(plate(a, 0.018, 0.0032), C.night, { p: [0, 0, z + 0.03] }); k.add(plate(b, 0.058, 0.0024), C.night, { p: [0, 0, z - 0.004] });
    k.add(turn([[0, 0], [0.0088, 0], [0.0095, 0.002], [0.0095, 0.0085], [0.0086, 0.0105], [0, 0.0105]], 20).rotateY(-Math.PI / 2), C.black, { p: [-0.0275, y + 0.02, z - 0.01], r: [0, Math.PI, 0] });
    for (const x of [-1, 1]) screw(k, 0.0322, y + 0.018, z + 0.03, 0.0032, { c: C.black }); for (const q of [-0.008, 0.008]) k.add(ball(0.003, 12, 8), C.rubber, { p: [q, y + 0.0095, z + 0.05] });
    k.light(ball(0.0009, 8, 6), C.red, { p: [0, y + 0.0385, z - 0.03] });
  };
  /* ---------- upgrade parts and finishes ---------- */
  // Small stamped letters, 3 x 5 dots each. Reads the right way round on the side it is put on (s: 1 right, -1 left).
  const FONT = { A: '25755', B: '65656', C: '34443', D: '65556', E: '74647', F: '74644', G: '34553', H: '55755', I: '72227', K: '55655', L: '44447', M: '57755', N: '65555', O: '25552', P: '65644', R: '65655', S: '34216', T: '72222', U: '55557', V: '55552', W: '55775', X: '55255', Y: '55222', Z: '71247', 0: '75557', 1: '26227', 2: '61247', 3: '61216', 4: '55711', 5: '74616', 6: '34757', 7: '71122', 8: '75757', 9: '75716', '-': '00700', '.': '00002', '/': '11244' };
  const stamp = (k, text, s, x, y, z, h, c = C.shell2) => {
    if (LOW) return; const u = h / 5;
    [...text].forEach((ch, i) => { const f = FONT[ch]; if (!f) return; for (let r = 0; r < 5; r++) { const row = +f[r]; for (let a = 0; a < 3; a++) { if (!(row & 4 >> a)) continue; let b = a; while (b < 2 && row & 4 >> b + 1) b++; const m = (a + b + 1) / 2 + i * 4; k.add(new THREE.PlaneGeometry(u * (b - a + 1), u).rotateY(s * Math.PI / 2), c, { p: [s * x, y + h - (r + 0.5) * u, z - s * m * u], surf: [PAINT, 0.9, 0] }); a = b; } } });
  };
  // Where parts go. rail: height and place of the sight; tip: height, end and thickness of the barrel; mag: foot of the magazine, its lean and size; under: where a front grip hangs.
  // The two rounds that show at the lips of a full magazine. b and f are the back and front of it, forward counted up.
  const rounds = (k, y, b, f, r) => { for (const [x, dy] of [[r * 0.45, r * 0.55], [-r * 0.45, -r * 0.35]]) { const L = f - b - 0.003, q = { p: [x, y + dy, -b - 0.0015] };
    k.add(turn([[0, 0], [r, 0], [r, L * 0.03], [r * 0.86, L * 0.04], [r, L * 0.06], [r * 0.97, L * 0.58], [r * 0.62, L * 0.66], [r * 0.62, L * 0.74], [0, L * 0.74]], 12), C.brass, { ...q, surf: [POLISHED, 0.24, 1] }); k.add(turn([[0, L * 0.73], [r * 0.6, L * 0.73], [r * 0.54, L * 0.84], [r * 0.24, L * 0.97], [0, L]], 10), C.copper, { ...q, surf: [POLISHED, 0.28, 1] }); } };
  const MOUNTS = {
    pulse: { rail: [0.0725, 0.052], tip: [0.0435, -0.464, 0.0124], mag: [-0.186, -0.045, 0.14, 0.0225, 0.056], under: [0.0205, -0.287] },
    ar15: { rail: [0.0705, 0.05], tip: [0.043, -0.4945, 0.0113], mag: [-0.191, -0.052, 0.33, 0.0215, 0.056], under: [0.0195, -0.285] },
    ak47: { rail: [0.0665, 0.085], tip: [0.034, -0.4655, 0.0112], mag: [-0.176, -0.094, 0.84, 0.023, 0.054], under: [0.006, -0.196] },
    scar: { rail: [0.0765, 0.035], tip: [0.041, -0.4805, 0.0116], mag: [-0.158, -0.036, 0.2, 0.0225, 0.06], under: [0.0175, -0.272] },
    deagle: { rail: [0.0695, -0.06], tip: [0.046, -0.1735, 0.0108], mag: [-0.1445, 0.103, -0.14, 0.03, 0.056], under: null, pistol: true },
    machinegun: { rail: [0.0695, 0.05], tip: [0.036, -0.4985, 0.0145], mag: [-0.128, -0.045, 0, 0, 0], under: [-0.0045, -0.24], drum: true },
    scatter: { rail: [0.071, 0.045], tip: [0.028, -0.309, 0.0365], mag: [-0.026, -0.235, 0, 0, 0], under: null, tube: true },
    rail: { rail: [0.054, 0.09], tip: [0.01, -0.455, 0.0375], mag: [-0.0845, -0.031, 0, 0.025, 0.066], under: [-0.031, -0.25] },
  };
  const LIFT = [0, 0.0215, 0.032, 0.0365]; // middle of each sight over the rail
  const clampOn = (k, y, z, l, w = 0.027) => { k.add(box(w, 0.0095, l, 0.0022), C.black, { p: [0, y + 0.0028, z] }); for (const d of [-0.32, 0.32]) screw(k, w / 2 + 0.0002, y + 0.0028, z + l * d, 0.0034); };
  const OPTIC = [null, (k, y, z) => { // small open dot sight
    clampOn(k, y, z, 0.044); k.add(side(soft([[-z - 0.024, y + 0.006], [-z + 0.022, y + 0.006], [-z + 0.022, y + 0.011], [-z - 0.024, y + 0.015]], 0.002), 0.026, 0.002), C.night);
    const w = soft([[-0.0165, y + 0.008], [0.0165, y + 0.008], [0.0165, y + 0.031], [0.0125, y + 0.036], [-0.0125, y + 0.036], [-0.0165, y + 0.031]], 0.004); w.holes.push(soft([[-0.0138, y + 0.012], [0.0138, y + 0.012], [0.0138, y + 0.0295], [0.0108, y + 0.0332], [-0.0108, y + 0.0332], [-0.0138, y + 0.0295]], 0.0035));
    k.add(plate(w, 0.011, 0.0012), C.night, { p: [0, 0, z - 0.014] }); for (const x of [-0.0065, 0.0065]) k.add(ball(0.0021, 10, 6), C.rubber, { p: [x, y + 0.0122, z + 0.012] }); k.light(ball(0.0007, 8, 6), RED, { p: [0, y + 0.0215, z - 0.014] });
  }, (k, y, z) => { // large ring
    clampOn(k, y, z, 0.056, 0.031); k.add(box(0.017, 0.006, 0.044, 0.002), C.night, { p: [0, y + 0.0062, z] });
    k.add(turn([[0.0212, -0.034], [0.0246, -0.034], [0.0254, -0.0315], [0.0254, -0.022], [0.0238, -0.019], [0.0238, 0.019], [0.0254, 0.022], [0.0254, 0.0315], [0.0246, 0.034], [0.0212, 0.034], [0.0212, -0.034]], 34), C.night, { p: [0, y + 0.032, z] });
    k.add(turn([[0.0209, -0.0338], [0.0236, -0.0344], [0.0236, -0.0336], [0.0212, -0.033], [0.0212, 0.033], [0.0236, 0.0336], [0.0236, 0.0344], [0.0209, 0.0338], [0.0209, -0.0338]], 34), C.rubber, { p: [0, y + 0.032, z] });
    for (let i = 0; i < 3; i++) k.add(turn([[0.0238, -0.0012], [0.0246, -0.001], [0.0246, 0.001], [0.0238, 0.0012]], 34), C.black, { p: [0, y + 0.032, z - 0.009 + i * 0.009] }); k.add(turn([[0, 0], [0.0072, 0], [0.0078, 0.0016], [0.0078, 0.0075], [0.007, 0.009], [0, 0.009]], 18).rotateY(-Math.PI / 2), C.black, { p: [0.0225, y + 0.033, z] });
    k.add(turn([[0, 0], [0.0058, 0], [0.0058, 0.006], [0, 0.007]], 14).rotateX(Math.PI / 2), C.black, { p: [0, y + 0.0545, z + 0.006] }); k.light(ball(0.0008, 8, 6), RED, { p: [0, y + 0.032, z - 0.03] });
  }, (k, y, z) => { // long scope, open all the way through
    const Y = y + 0.0365; clampOn(k, y, z, 0.075, 0.03);
    k.add(turn([[0.0172, -0.092], [0.0205, -0.092], [0.0212, -0.089], [0.0212, -0.062], [0.0192, -0.05], [0.0192, 0.045], [0.0234, 0.066], [0.0234, 0.104], [0.0224, 0.107], [0.0196, 0.107], [0.0172, 0.06], [0.0172, -0.092]], 32), C.black, { p: [0, Y, z] });
    for (const d of [-0.03, 0.028]) { k.add(turn([[0.0191, -0.0065], [0.0224, -0.0065], [0.0224, 0.0065], [0.0191, 0.0065]], 30), C.night, { p: [0, Y, z + d] }); k.add(box(0.016, 0.018, 0.012, 0.0018), C.night, { p: [0, y + 0.0125, z + d] }); }
    for (const r of [[-Math.PI / 2, 0], [0, -Math.PI / 2], [0, Math.PI / 2]]) k.add(turn([[0.0, 0.016], [0.0088, 0.016], [0.0092, 0.018], [0.0092, 0.0275], [0.0082, 0.03], [0, 0.03]], 18).rotateX(-r[0]).rotateY(r[1]), C.black, { p: [0, Y, z + 0.0] });
    for (let i = 0; i < 12; i++) { const a = i * TAU / 12; k.add(box(0.0022, 0.0012, 0.016, 0.0004), C.night, { p: [Math.cos(a) * 0.0214, Y + Math.sin(a) * 0.0214, z + 0.076], r: [0, 0, a + TAU / 4] }); } k.add(turn([[0.0205, 0.1], [0.0246, 0.1], [0.0246, 0.108], [0.0205, 0.108]], 32), C.rubber, { p: [0, Y, z - 0.004] });
    k.light(ball(0.0007, 8, 6), RED, { p: [0, Y, z - 0.09] });
  }];
  // Muzzle parts sit at the tip and reach forward by LONG. Drawn for a rifle barrel and scaled up for the big ones.
  const LONG = [0, 0.044, 0.062, 0.148];
  const MUZZLE = [null, (k, s) => {
    k.add(turn([[0.0066, -0.002], [0.0132, -0.004], [0.0142, 0.0], [0.0142, 0.036], [0.0132, 0.042], [0.0066, 0.042], [0.0066, -0.002]], 24), C.black, { s }); for (let i = 0; i < 3; i++) for (const r of [0, TAU / 4]) k.add(box(0.0292, 0.0085, 0.0055, 0.001), C.bore, { p: [0, 0, -(0.01 + i * 0.011) * s[2]], r: [0, 0, r], s });
  }, (k, s) => {
    const o = soft([[-0.0165, -0.0125], [0.0165, -0.0125], [0.021, -0.006], [0.021, 0.006], [0.0165, 0.0125], [-0.0165, 0.0125], [-0.021, 0.006], [-0.021, -0.006]], 0.002), h = new THREE.Path(); h.absarc(0, 0, 0.0068, 0, TAU, true); o.holes.push(h);
    k.add(turn([[0.0066, -0.004], [0.0138, -0.004], [0.0138, 0.012], [0.0066, 0.012]], 22), C.steel, { s }); k.add(plate(o, 0.052, 0.0024), C.black, { p: [0, 0, -0.035 * s[2]], s }); for (let i = 0; i < 3; i++) k.add(slab(0.0432, 0.0135, 0.0088, 0.002, 0.0008), C.bore, { p: [0, 0, -(0.0215 + i * 0.0145) * s[2]], s }); for (const z of [0.0215, 0.036]) k.add(box(0.006, 0.0258, 0.005, 0.001), C.bore, { p: [0, 0, -z * s[2]], s });
  }, (k, s) => {
    k.add(turn([[0.0066, -0.006], [0.0128, -0.006], [0.0162, 0.0], [0.0178, 0.004], [0.0178, 0.136], [0.0166, 0.142], [0.0142, 0.1445], [0.0072, 0.1445], [0.0066, 0.13], [0.0066, -0.006]], 30), s[0] > 2 ? C.black : C.night, { s });
    for (const z of [0.012, 0.018, 0.127]) k.add(turn([[0.0178, z], [0.0184, z + 0.0006], [0.0184, z + 0.0028], [0.0178, z + 0.0034]], 30), C.black, { s }); for (let i = 0; i < 10; i++) { const a = i * TAU / 10; k.add(box(0.0034, 0.0012, 0.018, 0.0004), C.black, { p: [Math.cos(a) * 0.0178 * s[0], Math.sin(a) * 0.0178 * s[1], -0.034 * s[2]], r: [0, 0, a + TAU / 4], s: [s[0], s[1], s[2]] }); }
  }];
  const BARREL = [0, 0.045, 0.08, 0.12];
  const PART = {
    optic: (k, n, M) => OPTIC[n](k, M.rail[0], M.rail[1]),
    muzzle: (k, n, M) => { const q = new Kit(), f = M.tip[2] / 0.0115, s = [f, f, f > 2 ? 1.25 : 1]; MUZZLE[n](q, s); for (const l of ['hull', 'glow']) k.lists[l].push(...q.lists[l]); },
    barrel: (k, n, M) => { // a heavier sleeve over the old tip, then the longer barrel
      const [y, z, r] = M.tip, L = BARREL[n], big = r > 0.03, a = r + 0.0014, b = big ? r : r * 0.92, i = big ? r * 0.78 : 0.0062;
      k.add(turn([[i, -0.052], [a * 0.94, -0.052], [a, -0.048], [a, 0.006], [b, 0.012], [b, L], [i, L], [i, L - 0.02], [i, -0.052]], 28), C.black, { p: [0, y, z] }); for (let j = 0; j < 8; j++) { const t = j * TAU / 8, c = big ? 0.012 : 0.0026; k.add(box(c, 0.0014, 0.036, 0.0005), C.bore, { p: [Math.cos(t) * a, y + Math.sin(t) * a, z + 0.022], r: [0, 0, t + TAU / 4] }); }
      if (n > 1) for (let j = 0; j < n; j++) k.add(turn([[b, -0.003], [b + 0.0022, -0.002], [b + 0.0022, 0.002], [b, 0.003]], 28), C.black, { p: [0, y, z - L + 0.012 + j * 0.013] });
    },
    mag: (k, n, M, type) => {
      const [y, z, lean, w, l] = M.mag, L = 0.028 + n * 0.022;
      if (M.drum) { // a deeper box under the first one
        const T = 0.014 + n * 0.016; k.add(side(soft([[-0.006, y + 0.004], [0.096, y + 0.004], [0.096, y - T + 0.007], [0.089, y - T], [0.001, y - T], [-0.006, y - T + 0.007]], 0.005), 0.0605, 0.004), C.olive, { p: [0.004, 0, 0] }); k.add(slab(0.071, 0.008, 0.115, 0.002, 0.0016), C.black, { p: [0.004, y + 0.001, z] });
        for (let j = 0; j < n; j++) for (const x of [-0.0285, 0.0365]) k.add(box(0.0022, 0.0055, 0.082, 0.0009), C.olive, { p: [x, y - 0.012 - j * 0.0155, z] }); stamp(k, ['', 'PLUS', 'LARGE', 'MAX'][n], -1, 0.0296, y - 0.0125, z - 0.032, 0.0075, C.shell); return;
      }
      if (M.tube) { const T = 0.03 + n * 0.024; k.add(turn([[0, -0.02], [0.0136, -0.02], [0.0136, T], [0.0122, T + 0.006], [0, T + 0.006]], 20), C.black, { p: [0, y, z] }); for (let j = 0; j <= n; j++) k.add(turn([[0.0136, -0.002], [0.0148, -0.0014], [0.0148, 0.0014], [0.0136, 0.002]], 20), C.steel, { p: [0, y, z - j * 0.022] }); k.add(slab(0.018, 0.034, 0.014, 0.004, 0.002), C.black, { p: [0, y + 0.012, z - T + 0.012] }); return; }
      if (type === 'ak47') { // follows the curve of the magazine
        const at = (t, d) => { const a = t * 0.92; return [0.228 - Math.cos(a) * (0.205 + d), -0.012 - Math.sin(a) * (0.205 + d)]; }, band = (a, b, t0, t1, q = 8) => { const o = []; for (let i = 0; i <= q; i++) o.push(at(t0 + (t1 - t0) * i / q, b)); for (let i = q; i >= 0; i--) o.push(at(t0 + (t1 - t0) * i / q, a)); return o; }, e = 1.02 + L * 4.6;
        k.add(side(band(-0.03, 0.03, 0.97, e), 0.0228, 0.0024), C.black); for (const d of [-0.017, 0, 0.017]) k.add(side(band(d - 0.0032, d + 0.0032, 1.05, e - 0.03), 0.0258, 0.0016), C.black); k.add(side(band(-0.033, 0.033, 0.97, 1.03, 2), 0.0272, 0.0018), C.black); k.add(side(band(-0.0325, 0.0325, e - 0.015, e + 0.035, 2), 0.0268, 0.0018), C.rubber); return;
      }
      const m = new THREE.Matrix4().makeRotationX(lean).setPosition(0, y, z); // the new piece carries on where the magazine ends
      k.add(side(soft([[-l / 2, 0.012], [l / 2, 0.012], [l / 2 + L * 0.05, -L], [-l / 2 + L * 0.05, -L]], 0.004), w + 0.0036, 0.0028), C.dark, { m }); k.add(side(soft([[-l / 2 - 0.003, 0.014], [l / 2 + 0.003, 0.014], [l / 2 + 0.003, 0.003], [-l / 2 - 0.003, 0.003]], 0.002), w + 0.0068, 0.0018), C.black, { m });
      for (let j = 0; j < n; j++) k.add(side([[-l / 2 + 0.007, -0.008 - j * 0.022], [l / 2 - 0.007, -0.008 - j * 0.022], [l / 2 - 0.007, -0.02 - j * 0.022], [-l / 2 + 0.007, -0.02 - j * 0.022]], w + 0.005, 0.0008), C.dark, { m }); k.add(side(soft([[-l / 2 - 0.002, -L + 0.004], [l / 2 + 0.006, -L + 0.004], [l / 2 + 0.006, -L - 0.008], [-l / 2 - 0.002, -L - 0.008]], 0.003), w + 0.0076, 0.0024), C.rubber, { m });
    },
    grip: (k, n, M, type) => {
      if (!M.under) { // no room in front: the handle itself gets a better hold
        const x = type === 'deagle' ? -0.075 : -0.1; for (const s of [-1, 1]) { k.add(side(soft([[x - 0.05, -0.124], [x, -0.132], [x + 0.018, -0.052], [x + 0.022, -0.024], [x - 0.028, -0.02], [x - 0.026, -0.05]], 0.01), 0.003, 0.0012), n > 1 ? C.wood : C.rubber, { p: [s * (0.0172 + n * 0.0006), 0, 0] }); for (let i = 0; i < 6; i++) k.add(box(0.0014, 0.0022, 0.036, 0.0006), C.rubber, { p: [s * (0.0192 + n * 0.0006), -0.052 - i * 0.012, -(x - 0.004 - i * 0.0024)], r: [0.5, 0, 0] }); }
        if (n > 1) k.add(side(soft([[x - 0.064, -0.13], [x + 0.012, -0.142], [x + 0.022, -0.156], [x - 0.064, -0.145]], 0.004), 0.042, 0.004), C.dark); if (n > 2) k.add(side(soft([[x + 0.012, -0.142], [x + 0.034, -0.132], [x + 0.036, -0.142], [x + 0.014, -0.156]], 0.003), 0.03, 0.003), C.dark); return;
      }
      const [y, z] = M.under; k.add(box(0.026, 0.009, 0.05, 0.002), C.black, { p: [0, y - 0.003, z] }); for (const d of [-0.014, 0.014]) screw(k, 0.0132, y - 0.003, z + d, 0.0032);
      if (n === 1) { k.add(side(soft([[-z - 0.02, y - 0.004], [-z + 0.022, y - 0.004], [-z + 0.018, y - 0.03], [-z + 0.004, y - 0.038], [-z - 0.012, y - 0.03]], 0.006), 0.022, 0.005), C.dark); for (let i = 0; i < 3; i++) k.add(box(0.0236, 0.002, 0.02, 0.0006), C.rubber, { p: [0, y - 0.016 - i * 0.006, z - 0.002] }); }
      if (n === 2) { k.add(lift([[0, y - 0.09], [0.0142, y - 0.09], [0.0152, y - 0.086], [0.0152, y - 0.078], [0.0128, y - 0.07], [0.0136, y - 0.045], [0.0128, y - 0.02], [0.0156, y - 0.005], [0, y - 0.005]], 20), C.dark, { p: [0, 0, z] }); for (let i = 0; i < 6; i++) k.add(lift([[0.0128, -0.0014], [0.0144, -0.001], [0.0144, 0.001], [0.0128, 0.0014]], 20), C.rubber, { p: [0, y - 0.026 - i * 0.0085, z] }); }
      if (n === 3) { k.add(side(soft([[-z - 0.055, y - 0.004], [-z + 0.024, y - 0.004], [-z + 0.026, y - 0.05], [-z + 0.012, y - 0.054], [-z - 0.05, y - 0.014]], 0.006), 0.024, 0.006), C.dark); for (let i = 0; i < 5; i++) k.add(box(0.0252, 0.0022, 0.008, 0.0006), C.rubber, { p: [0, y - 0.018 - i * 0.0068, z + 0.03 - i * 0.0098], r: [0.6, 0, 0] }); k.add(side(soft([[-z + 0.0, y - 0.012], [-z + 0.014, y - 0.012], [-z + 0.015, y - 0.036], [-z + 0.01, y - 0.036]], 0.003), 0.0252, 0.0006), C.bore); }
    },
  };
  const partCache = new Map(), PART_NAMES = { optic: ['Standard sight', 'Small dot', 'Ring sight', 'Long scope'], muzzle: ['Standard tip', 'Brake', 'Heavy brake', 'Suppressor'], barrel: ['Standard barrel', 'Longer barrel', 'Long barrel', 'Longest barrel'], mag: ['Standard magazine', 'Extended', 'Large', 'Largest'], grip: ['Standard grip', 'Short grip', 'Upright grip', 'Angled grip'] };
  // how: 1 plain colours, 2 camouflage, 3 brush strokes, 4 woven carbon, 5 polished metal, 6 square dots. a, b, c are its colours, b also the plastic parts.
  const FINISHES = [
    { id: 'factory', name: 'Factory', how: 0, swatch: 'linear-gradient(135deg,#565b60,#2b2e31)' },
    { id: 'desert', name: 'Desert', how: 3, a: 0xb49a70, b: 0x7c6442, c: 0xcdb78f }, { id: 'everest', name: 'Everest', how: 2, a: 0xd9dee2, b: 0x8f9ca8, c: 0x4a5764 },
    { id: 'jungle', name: 'Jungle', how: 2, a: 0x55623a, b: 0x2c3322, c: 0x8a7a50 }, { id: 'midnight', name: 'Midnight', how: 6, a: 0x24344f, b: 0x10161f, c: 0x4a6588 },
    { id: 'redsteel', name: 'Red steel', how: 5, a: 0xa3121a, b: 0x16181a, c: 0x5e0a10 }, { id: 'carbon', name: 'Carbon', how: 4, a: 0x35393d, b: 0x0f1113, c: 0x5a6066 }, { id: 'gold', name: 'Gold', how: 5, a: 0xd9a441, b: 0x1c1712, c: 0x9a6a1e },
  ].map((f) => ({ ...f, swatch: f.swatch || (() => { const h = (n) => '#' + n.toString(16).padStart(6, '0'); return `linear-gradient(135deg,${h(f.a)} 0 45%,${h(f.c)} 45% 65%,${h(f.b)} 65%)`; })() }));
  // Everything small on the starting carbine, seen from where the player holds it.
  const finePulse = (k) => {
    stamp(k, 'LW-C1', -1, 0.0238, 0.037, 0.107, 0.0078); stamp(k, 'CAL 6.5  NO 0417', -1, 0.0238, 0.031, 0.107, 0.0036); stamp(k, 'SAFE', -1, 0.01445, 0.0075, 0.146, 0.0032); stamp(k, 'FIRE', -1, 0.01445, -0.0115, 0.162, 0.0032, C.red); stamp(k, 'LW-C1', 1, 0.0238, 0.04, -0.035, 0.0075);
    // folded rear sight, charging handle and end plate, right in front of the eye
    k.add(slab(0.031, 0.009, 0.03, 0.003, 0.0014), C.black, { p: [0, 0.0765, 0.178] }); k.add(slab(0.02, 0.006, 0.026, 0.002, 0.001), C.night, { p: [0, 0.0825, 0.176] }); k.add(hoop(0.0042, 0.0012, 16, 6).rotateX(Math.PI / 2), C.black, { p: [0, 0.0862, 0.17] }); for (const x of [-1, 1]) k.add(turn([[0, 0], [0.0046, 0], [0.005, 0.001], [0.005, 0.004], [0, 0.0048]], 14).rotateY(-x * Math.PI / 2), C.steel, { p: [x * 0.0152, 0.0775, 0.187] });
    k.add(box(0.056, 0.0072, 0.013, 0.0022), C.black, { p: [0, 0.0585, 0.2255] }); for (const x of [-1, 1]) for (let i = 0; i < 4; i++) k.add(box(0.0013, 0.0078, 0.0136, 0.0004), C.bore, { p: [x * (0.0165 + i * 0.0028), 0.0588, 0.2262] });
    k.add(turn([[0.0158, -0.004], [0.0232, -0.004], [0.0242, -0.0028], [0.0242, 0.0028], [0.0232, 0.004], [0.0158, 0.004]], 26), C.black, { p: [0, 0.043, 0.2245], s: [1, 0.92, 1] }); for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + 0.5; k.add(box(0.0036, 0.0022, 0.0086, 0.0005), C.bore, { p: [Math.cos(a) * 0.0236, 0.043 + Math.sin(a) * 0.0217, 0.2245], r: [0, 0, a + TAU / 4] }); }
    k.add(hoop(0.0075, 0.0017, 20, 7).rotateY(0.5), C.steel, { p: [-0.0285, 0.028, 0.224] });
    // left side: raised spine, grooves, bolt release, sling socket, pins with a slot
    k.add(side(soft([[-0.2, 0.0565], [0.066, 0.0565], [0.07, 0.0595], [0.066, 0.0625], [-0.2, 0.0625]], 0.002), 0.0022, 0.0009), C.night, { p: [-0.0222, 0, 0] }); for (let i = 0; i < 7; i++) k.add(side(soft([[-0.186 + i * 0.0062, 0.0325], [-0.1835 + i * 0.0062, 0.0325], [-0.1795 + i * 0.0062, 0.0505], [-0.182 + i * 0.0062, 0.0505]], 0.001), 0.0008, 0.0002), C.bore, { p: [-0.0229, 0, 0] });
    k.add(side(soft([[-0.036, -0.013], [-0.022, -0.013], [-0.018, 0.0], [-0.008, 0.008], [-0.012, 0.016], [-0.03, 0.012]], 0.003), 0.0042, 0.0012), C.black, { p: [-0.0158, 0, 0] }); for (let i = 0; i < 4; i++) k.add(box(0.0008, 0.0009, 0.011, 0.0002), C.bore, { p: [-0.0181, -0.0085 + i * 0.0032, 0.0275] });
    k.add(turn([[0.0042, 0], [0.0074, 0], [0.0078, 0.0008], [0.0078, 0.0022], [0.0072, 0.003], [0.0042, 0.003]], 22).rotateY(Math.PI / 2), C.steel, { p: [-0.0215, 0.043, -0.0775] }); k.add(disc(0.0043, 0.0006, 14).rotateY(Math.PI / 2), C.bore, { p: [-0.0225, 0.043, -0.0775] });
    for (const [y, z] of [[0.007, -0.062], [0.008, 0.184]]) k.add(turn([[0, 0], [0.0056, 0], [0.0056, 0.0012], [0.0046, 0.0018], [0, 0.0018]], 18).rotateY(Math.PI / 2), C.steel, { p: [-0.0142, y, z] });
    for (const z of [-0.012, 0.024, 0.06, 0.096, 0.132]) k.add(turn([[0, 0], [0.0017, 0], [0.0014, 0.0008], [0, 0.001]], 10).rotateY(Math.PI / 2), C.steel, { p: [-0.0213, 0.0265, z] });
    // handguard: a switch pad with its lead, a light on the right, cuts between the rail and the tube
    k.add(slab(0.0165, 0.0062, 0.05, 0.002, 0.0012), C.rubber, { p: [0, 0.0765, -0.118] }); for (let i = 0; i < 6; i++) k.add(box(0.012, 0.0012, 0.0026, 0.0004), C.dark, { p: [0, 0.0799, -0.101 - i * 0.0068] }); for (const [a, b] of [[[0.004, 0.0775, -0.143], [0.013, 0.0775, -0.158]], [[0.013, 0.0775, -0.158], [0.024, 0.069, -0.176]], [[0.024, 0.069, -0.176], [0.0295, 0.058, -0.196]]]) rod(k, a, b, 0.0016, C.rubber, { seg: 7 });
    k.add(turn([[0, -0.05], [0.0078, -0.05], [0.0082, -0.046], [0.0082, 0.018], [0.0112, 0.028], [0.0116, 0.031], [0.0116, 0.046], [0.0106, 0.048], [0.0092, 0.043], [0, 0.043]], 20), C.black, { p: [0.0325, 0.05, -0.235] }); k.add(disc(0.0092, 0.0008, 18), 0x9aa4ae, { p: [0.0325, 0.05, -0.2785], surf: [POLISHED, 0.08, 1] }); for (let i = 0; i < 4; i++) k.add(turn([[0.0082, -0.0008], [0.0089, -0.0005], [0.0089, 0.0005], [0.0082, 0.0008]], 20), C.black, { p: [0.0325, 0.05, -0.2 - i * 0.0045] }); k.add(slab(0.014, 0.012, 0.022, 0.002, 0.001), C.black, { p: [0.024, 0.05, -0.225] });
    for (let i = 0; i < 9; i++) k.add(box(0.0375, 0.0016, 0.011, 0.0003), C.bore, { p: [0, 0.0635, -0.098 - i * 0.0235] });
    k.add(turn([[0, 0], [0.006, 0], [0.006, 0.0015], [0, 0.002]], 16).rotateY(Math.PI / 2), C.black, { p: [-0.0142, 0.014, 0.29] });
  };
  const fineSight = (k) => {
    // sight: buttons, cap, adjusting screw with its marks
    k.add(turn([[0, 0], [0.0072, 0], [0.0076, 0.001], [0.0076, 0.0034], [0.0064, 0.0042], [0, 0.0042]], 20).rotateX(Math.PI / 2), C.black, { p: [0, 0.137, 0.052] }); k.add(box(0.0098, 0.0008, 0.0014, 0.0002), C.bore, { p: [0, 0.1413, 0.052] }); for (let i = 0; i < 3; i++) k.add(box(0.0006, 0.0012, 0.02, 0.0002), C.bore, { p: [-0.0308, 0.108 + i * 0.005, 0.04] }); stamp(k, 'LW-H', -1, 0.0305, 0.096, 0.062, 0.0044);
  };
  // A name, a number and slotted pins on the other rifles.
  const fineSide = (k, name, no, x, y, z, h = 0.0075, c) => { stamp(k, name, -1, x, y, z, h, c); stamp(k, no, -1, x, y - h * 0.75, z, h * 0.48, c); stamp(k, name, 1, x, y, z - 0.09, h, c); };
  const BLASTERS = {
    // The gun everyone starts with: a compact carbine in dark grey, our own design. Rounded receiver, long slotted handguard, big hooded window sight.
    pulse: {
      color: C.pulse, radius: 0.3, recover: 17, soft: 0.5, sight: 0.1135, wear: 0.3,
      parts: () => ({
        frame: { geo: K((k) => {
          const G = C.night, R = (w, h, c, b = c) => soft([[-w + b, -h], [w - b, -h], [w, -h + b], [w, h - c], [w - c, h], [-w + c, h], [-w, h - c], [-w, -h + b]], Math.min(c, b) * 0.7), S = (pts, r, th, b, c, x = 0, surf) => k.add(side(soft(pts, r), th, b), c, { p: [x, 0, 0], ...(surf ? { surf } : {}) });
          grip(k, -0.13);
          // lower: trigger housing and a flared well for the magazine
          S([[-0.215, 0.022], [-0.214, -0.002], [-0.182, -0.015], [-0.02, -0.0165], [-0.012, -0.05], [0.052, -0.057], [0.06, -0.02], [0.074, 0.0], [0.074, 0.022]], 0.006, 0.0285, 0.0034, G);
          S([[-0.016, -0.046], [0.057, -0.055], [0.06, -0.043], [-0.013, -0.034]], 0.003, 0.0335, 0.0024, G);
          for (const x of [-1, 1]) S([[-0.004, -0.028], [0.046, -0.034], [0.054, -0.006], [0.0, -0.006]], 0.006, 0.0016, 0.0007, C.dark, x * 0.0142);
          // upper: one long rounded shell with a raised panel each side
          k.add(plate(R(0.0212, 0.0235, 0.0105, 0.006), 0.292, 0.0032), G, { p: [0, 0.0435, 0.072] });
          k.add(box(0.0428, 0.0009, 0.286, 0.0003), C.bore, { p: [0, 0.0212, 0.072] });
          for (const x of [-1, 1]) { S([[-0.196, 0.03], [-0.128, 0.03], [-0.112, 0.041], [-0.112, 0.053], [-0.196, 0.053]], 0.004, 0.003, 0.0012, G, x * 0.0212); S([[0.0, 0.032], [0.062, 0.032], [0.062, 0.0535], [0.012, 0.0535]], 0.004, 0.003, 0.0012, G, x * 0.0212); }
          S([[-0.094, 0.0315], [-0.014, 0.0315], [-0.014, 0.0545], [-0.094, 0.0545]], 0.0035, 0.0016, 0.0005, C.bore, 0.0209); // ejection port, the bolt is its own part
          S([[-0.108, 0.031], [-0.096, 0.036], [-0.096, 0.052], [-0.108, 0.047]], 0.003, 0.008, 0.0024, G, 0.0225);
          { k.add(side(soft([[-0.082, 0.0455], [0.002, 0.0455], [0.002, 0.0505], [-0.082, 0.0505]], 0.0022), 0.0012, 0.0003), C.bore, { p: [-0.0212, 0, 0] }); }
          for (const [y, z] of [[0.008, 0.184], [0.007, -0.062], [-0.006, 0.09], [0.034, 0.186]]) screw(k, y > 0.03 ? 0.0222 : 0.0147, y, z, 0.0036, { c: C.black });
          k.add(turn([[0, 0], [0.006, 0], [0.006, 0.0026], [0, 0.003]], 16).rotateY(Math.PI / 2), C.black, { p: [-0.0142, -0.001, 0.146] }); k.add(box(0.0024, 0.0046, 0.021, 0.0009), C.black, { p: [-0.0168, 0.002, 0.14], r: [0.5, 0, 0] });
          k.add(turn([[0, 0], [0.0054, 0], [0.0054, 0.0024], [0, 0.0028]], 16).rotateY(-Math.PI / 2), C.black, { p: [0.0142, -0.004, 0.016] });
          railTop(k, 0.0675, -0.07, 0.205, 0.021, G);
          S([[-0.0085, -0.0475], [0.0495, -0.0545], [0.0495, -0.0555], [-0.0085, -0.0485]], 0.0004, 0.0235, 0.0002, C.bore); // the empty well
          // handguard: a rounded tube, long slots cut into every side, a collar at the back
          k.add(plate(R(0.0218, 0.0228, 0.0112), 0.236, 0.003), C.dark, { p: [0, 0.0435, -0.196], surf: [POLYMER, 0.56, 0] }); k.add(plate(R(0.0234, 0.0246, 0.0116), 0.016, 0.0018), G, { p: [0, 0.0435, -0.0775] });
          for (let i = 0; i < 4; i++) { const z = -0.118 - i * 0.05; for (const x of [-1, 1]) { k.add(side(soft([[-z - 0.018, 0.0385], [-z + 0.018, 0.0385], [-z + 0.018, 0.0485], [-z - 0.018, 0.0485]], 0.0046), 0.0014, 0.0003), C.bore, { p: [x * 0.0214, 0, 0] }); k.add(box(0.0076, 0.0012, 0.034, 0.0004), C.bore, { p: [x * 0.0182, 0.0247, z], r: [0, 0, x * 0.78] }); } k.add(box(0.0082, 0.0012, 0.034, 0.0004), C.bore, { p: [0, 0.0205, z] }); }
          railTop(k, 0.0675, -0.306, -0.082, 0.021, G); k.add(plate(R(0.0205, 0.0215, 0.0108), 0.005, 0.0016), C.black, { p: [0, 0.0435, -0.316] });
          // folded front sight, barrel, muzzle brake
          k.add(side(soft([[0.268, 0.073], [0.302, 0.073], [0.3, 0.0795], [0.272, 0.081]], 0.002), 0.017, 0.0016), C.black);
          k.add(turn([[0, -0.05], [0.0092, -0.05], [0.0092, 0.0], [0.0082, 0.003], [0.0082, 0.05], [0, 0.05]], 20), C.black, { p: [0, 0.0435, -0.36] });
          k.add(turn([[0, -0.034], [0.0104, -0.034], [0.0122, -0.031], [0.0122, 0.024], [0.0112, 0.03], [0.0072, 0.03], [0.0072, 0.004], [0, 0.004]], 22), C.black, { p: [0, 0.0435, -0.428] }); for (const z of [-0.41, -0.424, -0.438]) k.add(box(0.0248, 0.009, 0.0062, 0.0012), C.bore, { p: [0, 0.0445, z] });
          // stock: tube, cheek piece and a rubber butt
          k.add(turn([[0, -0.05], [0.0148, -0.05], [0.0155, -0.047], [0.0155, 0.06], [0, 0.06]], 22), C.black, { p: [0, 0.043, 0.262] });
          k.add(plate(R(0.0195, 0.0145, 0.0095, 0.006), 0.15, 0.005), C.dark, { p: [0, 0.052, 0.327] }); S([[-0.402, 0.046], [-0.258, 0.046], [-0.264, 0.024], [-0.318, 0.012], [-0.352, -0.05], [-0.378, -0.082], [-0.404, -0.082]], 0.008, 0.029, 0.007, C.dark); S([[-0.386, 0.02], [-0.336, 0.012], [-0.36, -0.035], [-0.386, -0.05]], 0.005, 0.0298, 0.0006, C.bore);
          for (const x of [-1, 1]) for (let i = 0; i < 3; i++) k.add(box(0.0012, 0.0026, 0.05, 0.0005), C.bore, { p: [x * 0.0194, 0.046 + i * 0.0062, 0.332] }); S([[-0.414, -0.088], [-0.4, -0.088], [-0.398, 0.066], [-0.41, 0.066]], 0.005, 0.034, 0.006, C.rubber);
        }) },
        mag: { geo: K((k) => {
          const S = (pts, r, th, b, c) => k.add(side(soft(pts, r), th, b), c);
          // magazine, straight and ribbed
          S([[-0.008, -0.04], [0.049, -0.047], [0.068, -0.17], [0.012, -0.18]], 0.005, 0.0225, 0.003, C.dark); for (let i = 0; i < 4; i++) S([[0.002 + i * 0.012, -0.066], [0.007 + i * 0.012, -0.0665], [0.022 + i * 0.012, -0.162], [0.017 + i * 0.012, -0.163]], 0.0015, 0.0242, 0.0008, C.dark);
          S([[0.008, -0.176], [0.071, -0.165], [0.074, -0.176], [0.01, -0.188]], 0.003, 0.0275, 0.0024, C.rubber);
          S([[-0.0075, -0.045], [0.0485, -0.052], [0.0455, 0.004], [-0.0105, 0.009]], 0.003, 0.0205, 0.002, C.dark);
        }) },
        rounds: { in: 'mag', geo: K((k) => rounds(k, 0.0095, -0.0095, 0.047, 0.0046)) },
        bolt: { geo: K((k) => k.add(side(soft([[-0.09, 0.0335], [-0.018, 0.0335], [-0.018, 0.0525], [-0.09, 0.0525]], 0.0025), 0.0016, 0.0005), C.steel, { p: [0.0212, 0, 0], surf: [METAL, 0.34, 1] })) },
        knob: { geo: K((k) => {
          k.add(turn([[0, 0], [0.0062, 0], [0.0068, 0.002], [0.0068, 0.012], [0.0055, 0.0145], [0, 0.0145]], 16).rotateY(Math.PI / 2), C.black, { p: [-0.0195, 0.048, 0.0125] }); // cocking knob on the left
        }) },
        fine: { in: 'frame', geo: K((k) => finePulse(k)) },
        optic: { in: 'frame', geo: K((k) => { hoodSight(k, 0.075, 0.052); fineSight(k); }) },
      }),
      anchors: [{ in: 'frame', p: [0, 0.0435, -0.462], size: 0.03, charge: 0, b: 0 }], muzzles: [{ in: 'frame', p: [0, 0.0435, -0.464] }], tick() {},
    },
    // Large-calibre pistol in brushed steel: wedge barrel with a rail on top, short moving slide behind it.
    deagle: {
      color: C.pulse, radius: 0.2, recover: 9, sight: 0.0845,
      parts: () => ({
        frame: { geo: K((k) => {
          const ST = { surf: [POLISHED, 0.3, 1] }, x = -0.075;
          // handle: rubber wrapped round, swell for the palm, diamond checkering
          k.add(side(soft([[x - 0.053, -0.13], [x + 0.002, -0.139], [x + 0.012, -0.1], [x + 0.021, -0.062], [x + 0.036, -0.018], [x + 0.03, 0.0], [x - 0.052, 0.0], [x - 0.0535, -0.0085], [x - 0.036, -0.03], [x - 0.031, -0.06], [x - 0.043, -0.1]], 0.012), 0.029, 0.009), C.rubber);
          k.add(side(soft([[x - 0.044, -0.119], [x - 0.004, -0.126], [x + 0.004, -0.096], [x + 0.013, -0.06], [x + 0.02, -0.03], [x - 0.018, -0.026], [x - 0.022, -0.058], [x - 0.034, -0.096]], 0.009), 0.0352, 0.0035), C.rubber);
          for (const s of [-1, 1]) { for (let r = 0; r < 13; r++) for (let c = 0; c < 6; c++) { const y = -0.044 - r * 0.0056, w = 0.029, f = x - 0.001 - (r * 0.0056) * 0.29 + (c + (r % 2) / 2 - 2.75) * w / 6; if (!LOW && Math.hypot((f - x + 0.018) / 0.0105, (y + 0.077) / 0.0105) > 1) k.add(new THREE.ConeGeometry(0.0031, 0.0015, 4, 1, true).rotateZ(-s * Math.PI / 2), C.rubber, { p: [s * 0.0179, y, -f] }); }
            k.add(turn([[0, 0], [0.0088, 0], [0.0088, 0.0006], [0.0076, 0.0014], [0, 0.0014]], 24).rotateY(-s * Math.PI / 2), C.bright, { p: [s * 0.0174, -0.077, -(x - 0.018)], ...ST }); stamp(k, 'LW', s, 0.0189, -0.0798, -(x - 0.018) + s * 0.0039, 0.0056, C.dark); }
          screw(k, 0.0178, -0.1185, -(x - 0.02), 0.0032, { c: C.black }); k.add(side([[x - 0.047, -0.1295], [x - 0.0045, -0.1365], [x - 0.0045, -0.1385], [x - 0.047, -0.1315]], 0.0215, 0.0002), C.bore);
          // steel frame: slim under the slide, high tang behind the hand, nose cut back under the barrel
          k.add(side(soft([[-0.146, 0.0143], [-0.1555, 0.0125], [-0.158, 0.0075], [-0.152, 0.0025], [-0.138, -0.002], [-0.127, -0.0105], [-0.12, -0.0185], [0.118, -0.0185], [0.127, -0.0125], [0.127, 0.0143]], 0.0036), 0.0295, 0.003), C.bright, ST);
          k.add(side(soft([[-0.03, -0.0055], [0.1, -0.0055], [0.108, 0.0015], [-0.03, 0.0015]], 0.003), 0.0318, 0.0008), C.bright, ST); // step along the frame
          // squared trigger guard with a grooved front, wide curved trigger
          const g = soft([[x + 0.012, -0.014], [x + 0.128, -0.014], [x + 0.12, -0.036], [x + 0.121, -0.062], [x + 0.108, -0.0695], [x + 0.02, -0.0715]], 0.007); g.holes.push(soft([[x + 0.022, -0.0205], [x + 0.108, -0.0205], [x + 0.109, -0.05], [x + 0.1, -0.0615], [x + 0.028, -0.0635]], 0.011)); k.add(side(g, 0.0155, 0.0026), C.bright, ST);
          for (let i = 0; i < 6; i++) k.add(box(0.0135, 0.0013, 0.0022, 0.0004), C.bore, { p: [0, -0.0395 - i * 0.0038, -(x + 0.1198)] });
          const T = [[x + 0.05, -0.013], [x + 0.068, -0.013], [x + 0.0645, -0.03], [x + 0.066, -0.043], [x + 0.073, -0.053], [x + 0.066, -0.0565], [x + 0.0555, -0.0465], [x + 0.0515, -0.031]]; k.add(side(soft(T, 0.004), 0.0095, 0.0022), C.black);
          for (const [y, z] of [[-0.0095, 0.09], [-0.0105, 0.012], [0.006, -0.07]]) k.add(turn([[0, 0], [0.0031, 0], [0.0031, 0.0006], [0.0024, 0.0012], [0, 0.0012]], 14).rotateY(-Math.PI / 2), C.black, { p: [0.0148, y, z], mirror: true });
          k.add(side(soft([[-0.068, -0.0065], [-0.02, -0.004], [-0.008, 0.002], [-0.014, 0.0075], [-0.036, 0.007], [-0.044, 0.0025], [-0.068, 0.0005]], 0.0025), 0.0035, 0.0011), C.black, { p: [-0.0166, 0, 0] }); for (let i = 0; i < 5; i++) k.add(box(0.0009, 0.0085, 0.0011, 0.0002), C.bore, { p: [-0.0187, 0.0018, 0.016 + i * 0.0035] }); // slide catch, left
          k.add(turn([[0, 0], [0.0052, 0], [0.0052, 0.0022], [0.0042, 0.003], [0, 0.0026]], 18).rotateY(Math.PI / 2), C.black, { p: [-0.0155, -0.0245, 0.052] }); // magazine button
          // barrel: long, fixed, sides leaning in to a ribbed top
          const nose = [[-0.0158, 0.031], [0.0158, 0.031], [0.017, 0.036], [0.0165, 0.0465], [0.0102, 0.0625], [0.0085, 0.0675], [-0.0085, 0.0675], [-0.0102, 0.0625], [-0.0165, 0.0465], [-0.017, 0.036]];
          k.add(plate(soft(nose, 0.0022), 0.172, 0.0028), C.bright, { p: [0, 0, -0.0865], surf: [POLISHED, 0.27, 1] }); railTop(k, 0.0662, -0.158, -0.01, 0.0185, C.bright);
          k.add(plate(soft([[-0.0125, 0.0165], [0.0125, 0.0165], [0.0125, 0.033], [-0.0125, 0.033]], 0.003), 0.15, 0.0018), C.black, { p: [0, 0, -0.08] }); // gas tube housing below it
          k.add(turn([[0.0078, -0.012], [0.0078, 0.0006], [0.0092, 0.002], [0.0116, 0.002], [0.0122, 0.0], [0.0122, -0.012]], 30), C.bright, { p: [0, 0.046, -0.1735], ...ST }); k.add(turn([[0, 0], [0.0079, 0], [0.0079, 0.012], [0, 0.0002]], 26), C.bore, { p: [0, 0.046, -0.161] });
          stamp(k, 'LW .50', -1, 0.0182, 0.0375, -0.066, 0.0062, C.dark); stamp(k, '.50 CAL', 1, 0.0182, 0.0375, -0.022, 0.0062, C.dark);
          k.add(side(soft([[0.146, 0.069], [0.167, 0.069], [0.164, 0.0838], [0.1575, 0.0845]], 0.0008), 0.0036, 0.0006), C.black); k.light(ball(0.0012, 8, 6), 0xd8dccf, { p: [0, 0.0818, -0.157] });
        }) },
        mag: { geo: K((k) => {
          const x = -0.075; k.add(side(soft([[x - 0.058, -0.1285], [x + 0.006, -0.139], [x + 0.0045, -0.149], [x - 0.06, -0.1385]], 0.0025), 0.033, 0.003), C.black);
          k.add(side(soft([[-0.1215, -0.134], [-0.0835, -0.141], [-0.0485, -0.02], [-0.0845, -0.012]], 0.003), 0.0195, 0.002), C.steel); for (const s of [-1, 1]) for (let i = 0; i < 6; i++) k.add(ball(0.0021, 8, 6), C.bore, { p: [s * 0.0092, -0.04 - i * 0.0135, 0.072 + i * 0.0039], s: [0.5, 1, 1] });
        }) },
        rounds: { in: 'mag', geo: K((k) => rounds(k, -0.0115, -0.0825, -0.0495, 0.0062)) },
        slide: { geo: K((k) => {
          const ST = { surf: [POLISHED, 0.29, 1] };
          // block behind the barrel, with a stepped and rounded back
          k.add(plate(soft([[-0.0178, 0.0148], [0.0178, 0.0148], [0.0182, 0.02], [0.0178, 0.0475], [0.0118, 0.0625], [0.0095, 0.0665], [-0.0095, 0.0665], [-0.0118, 0.0625], [-0.0178, 0.0475], [-0.0182, 0.02]], 0.0026), 0.146, 0.0032), C.bright, { p: [0, 0, 0.0785], ...ST });
          // arms that run forward on both sides, nearly to the muzzle
          for (const s of [-1, 1]) k.add(side(soft([[-0.008, 0.0148], [0.15, 0.0148], [0.159, 0.0205], [0.159, 0.031], [-0.008, 0.031]], 0.0022), 0.0056, 0.001), C.bright, { p: [s * 0.01555, 0, 0], ...ST });
          k.add(plate(soft([[-0.0165, 0.0162], [0.0165, 0.0162], [0.0165, 0.0292], [-0.0165, 0.0292]], 0.003), 0.007, 0.0014), C.bright, { p: [0, 0, -0.1505], ...ST });
          for (const s of [-1, 1]) for (let i = 0; i < 10; i++) k.add(side([[-0.1445 + i * 0.0043, 0.0195], [-0.1427 + i * 0.0043, 0.0195], [-0.1405 + i * 0.0043, 0.046], [-0.1423 + i * 0.0043, 0.046]], 0.0012, 0.0003), C.bore, { p: [s * 0.0179, 0, 0] });
          // open port: dark well, bolt face and extractor
          k.add(box(0.027, 0.02, 0.05, 0.0014), C.bore, { p: [0.0062, 0.0585, 0.034] }); k.add(turn([[0, -0.02], [0.0098, -0.02], [0.0098, 0.018], [0.0085, 0.02], [0, 0.02]], 22), C.steel, { p: [0, 0.0465, 0.036], ...ST }); k.add(box(0.0022, 0.0045, 0.034, 0.0007), C.black, { p: [0.0178, 0.046, 0.042] });
          stamp(k, 'LW-50  NO 0077', -1, 0.0193, 0.0235, 0.018, 0.0056, C.dark);
          // back: dark plate with the firing pin, safety on both sides, spurred hammer
          k.add(slab(0.0245, 0.034, 0.0035, 0.005, 0.0012), C.black, { p: [0, 0.0355, 0.1535] }); k.add(turn([[0, 0], [0.0042, 0], [0.0042, 0.0012], [0.003, 0.0018], [0, 0.001]], 16).rotateY(Math.PI), C.steel, { p: [0, 0.0265, 0.155] }); k.add(box(0.0102, 0.026, 0.004, 0.0008), C.bore, { p: [0, 0.0465, 0.1545] });
          k.add(side(soft([[-0.15, 0.038], [-0.158, 0.041], [-0.1615, 0.0505], [-0.1695, 0.0555], [-0.1715, 0.0605], [-0.167, 0.0645], [-0.16, 0.0635], [-0.1535, 0.056]], 0.0026), 0.0078, 0.0016), C.black); for (let i = 0; i < 4; i++) k.add(box(0.0075, 0.0009, 0.0011, 0.0002), C.bore, { p: [0, 0.0594 + i * 0.0014, 0.1708 - i * 0.0014], r: [-0.8, 0, 0] });
          for (const s of [-1, 1]) { k.add(turn([[0, 0], [0.0062, 0], [0.0062, 0.0024], [0.005, 0.0034], [0, 0.0034]], 20).rotateY(-s * Math.PI / 2), C.black, { p: [s * 0.0178, 0.034, 0.139] }); k.add(side(soft([[-0.139, 0.0305], [-0.118, 0.0345], [-0.114, 0.039], [-0.119, 0.042], [-0.139, 0.0385]], 0.0022), 0.0034, 0.001), C.black, { p: [s * 0.0198, 0, 0] }); k.add(ball(0.0011, 8, 6), C.red, { p: [s * 0.0185, 0.0445, 0.133] }); }
          // rear sight in a dovetail
          k.add(slab(0.0215, 0.0065, 0.013, 0.0015, 0.0008), C.black, { p: [0, 0.0685, 0.142] }); for (const x of [-0.0072, 0.0072]) { k.add(box(0.0078, 0.0125, 0.0105, 0.001), C.black, { p: [x, 0.0766, 0.142] }); k.light(ball(0.0012, 8, 6), 0xd8dccf, { p: [x, 0.079, 0.1475] }); }
        }) },
      }),
      anchors: [{ in: 'frame', p: [0, 0.046, -0.178], size: 0.03, charge: 0, b: 0 }], muzzles: [{ in: 'frame', p: [0, 0.046, -0.178] }],
      tick() {},
    },
    // Black carbine: flat-top receiver, slotted handguard, curved magazine, open red-dot sight.
    ar15: {
      color: C.pulse, radius: 0.3, recover: 20, soft: 0.42, sight: 0.1035,
      parts: () => ({
        frame: { geo: K((k) => {
          grip(k, -0.13);
          k.add(side(soft([[-0.212, 0.02], [-0.21, -0.004], [-0.18, -0.014], [-0.018, -0.0155], [-0.014, -0.048], [0.05, -0.054], [0.054, 0.0], [0.05, 0.02]], 0.004), 0.0265, 0.0022), C.night);
          k.add(side(soft([[-0.017, -0.046], [0.0535, -0.053], [0.0535, -0.046], [-0.017, -0.039]], 0.002), 0.0305, 0.0016), C.night); // flared mouth of the magazine well
          k.add(side(soft([[-0.21, 0.019], [0.055, 0.019], [0.055, 0.062], [-0.2, 0.064], [-0.212, 0.055]], 0.005), 0.0285, 0.0032), C.night);
          k.add(side([[-0.208, 0.0185], [0.053, 0.0185], [0.053, 0.0196], [-0.208, 0.0196]], 0.0288, 0.0002), C.bore);
          k.add(side(soft([[-0.088, 0.0305], [-0.012, 0.0305], [-0.012, 0.05], [-0.088, 0.05]], 0.003), 0.0012, 0.0004), C.bore, { p: [0.0144, 0, 0] }); k.add(slab(0.0016, 0.0175, 0.072, 0.0006, 0.0004), C.black, { p: [0.0205, 0.0225, 0.05], r: [0, 0, 0.62] }); // port, its cover hanging open
          k.add(turn([[0, -0.036], [0.0021, -0.036], [0.0021, 0.036], [0, 0.036]], 8), C.steel, { p: [0.0152, 0.0295, 0.05] }); // hinge of the cover
          k.add(side(soft([[-0.106, 0.03], [-0.09, 0.034], [-0.09, 0.052], [-0.106, 0.048]], 0.002), 0.008, 0.002), C.night, { p: [0.0148, 0, 0] });
          k.add(turn([[0, 0], [0.0062, 0], [0.0062, 0.019], [0.0078, 0.021], [0.0078, 0.027], [0, 0.027]], 14).rotateY(-Math.PI / 2 - 0.55), C.black, { p: [0.011, 0.041, 0.128] }); // forward assist
          k.add(turn([[0, 0], [0.0052, 0], [0.0052, 0.0022], [0, 0.0026]], 14).rotateY(-Math.PI / 2), C.black, { p: [0.0132, -0.004, 0.014] }); k.add(side(soft([[-0.02, -0.012], [-0.006, -0.012], [-0.004, 0.006], [-0.016, 0.01]], 0.002), 0.0036, 0.0008), C.black, { p: [-0.0145, 0, 0] });
          k.add(turn([[0, 0], [0.0056, 0], [0.0056, 0.0024], [0, 0.0028]], 14).rotateY(Math.PI / 2), C.black, { p: [-0.0132, -0.001, 0.144] }); k.add(box(0.0022, 0.0042, 0.02, 0.0008), C.black, { p: [-0.0155, 0.002, 0.138], r: [0.5, 0, 0] }); // safety lever
          for (const [y, z] of [[0.007, 0.178], [0.007, -0.044], [-0.007, 0.082]]) screw(k, 0.0134, y, z, 0.0034, { c: C.black });
          k.add(box(0.034, 0.0055, 0.014, 0.0012), C.black, { p: [0, 0.0595, 0.215] }); k.add(box(0.012, 0.0052, 0.03, 0.001), C.black, { p: [0, 0.0595, 0.202] }); // charging handle
          railTop(k, 0.0655, -0.05, 0.2, 0.0205, C.night);
          k.add(side([[-0.0125, -0.0478], [0.0485, -0.0538], [0.0485, -0.0548], [-0.0125, -0.0488]], 0.0225, 0.0002), C.bore); // the empty well
          // handguard: eight sides, slots along each
          const oct = (w, h, c) => [[-w + c, -h], [w - c, -h], [w, -h + c], [w, h - c], [w - c, h], [-w + c, h], [-w, h - c], [-w, -h + c]];
          k.add(plate(oct(0.0205, 0.0225, 0.0085), 0.262, 0.0014), C.night, { p: [0, 0.043, -0.188] }); k.add(plate(oct(0.0218, 0.0238, 0.0088), 0.014, 0.0012), C.black, { p: [0, 0.043, -0.064] });
          for (let i = 0; i < 6; i++) { const z = -0.092 - i * 0.0385; k.add(box(0.0417, 0.0072, 0.026, 0.0008), C.bore, { p: [0, 0.043, z] }); k.add(box(0.0075, 0.0456, 0.026, 0.0008), C.bore, { p: [0, 0.0428, z] }); for (const x of [-1, 1]) k.add(box(0.0062, 0.0006, 0.024, 0.0002), C.bore, { p: [x * 0.01635, 0.0246, z], r: [0, 0, x * 0.785] }); }
          railTop(k, 0.0655, -0.317, -0.06, 0.0205, C.night);
          k.add(turn([[0, -0.07], [0.0088, -0.07], [0.0088, 0.0], [0.0077, 0.004], [0.0077, 0.07], [0, 0.07]], 18), C.black, { p: [0, 0.043, -0.375] }); // barrel
          k.add(turn([[0, -0.03], [0.0098, -0.03], [0.0108, -0.028], [0.0108, 0.014], [0.0102, 0.018], [0.0112, 0.02], [0.0112, 0.031], [0.0098, 0.032], [0.0064, 0.032], [0.0064, 0.01], [0, 0.01]], 20), C.black, { p: [0, 0.043, -0.462] });
          for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + TAU / 12; k.add(box(0.0034, 0.0016, 0.03, 0.0006), C.bore, { p: [Math.cos(a) * 0.0105, 0.043 + Math.sin(a) * 0.0105, -0.461], r: [0, 0, a + TAU / 4] }); }
          k.add(hoop(0.0071, 0.0006, 22, 5), C.black, { p: [0, 0.043, -0.4942] });
          // stock on its tube
          k.add(turn([[0, -0.075], [0.0135, -0.075], [0.0145, -0.072], [0.0145, 0.07], [0.0168, 0.072], [0.0168, 0.079], [0, 0.079]], 20), C.black, { p: [0, 0.041, 0.29] });
          k.add(side(soft([[-0.4, 0.058], [-0.27, 0.06], [-0.262, 0.05], [-0.262, 0.02], [-0.3, 0.016], [-0.345, -0.026], [-0.372, -0.072], [-0.408, -0.074]], 0.007), 0.03, 0.006), C.dark); const hole = side(soft([[-0.385, 0.014], [-0.325, 0.014], [-0.35, -0.012], [-0.376, -0.045], [-0.388, -0.045]], 0.004), 0.0308, 0.0006); k.add(hole, C.bore);
          k.add(side(soft([[-0.413, -0.078], [-0.402, -0.078], [-0.396, 0.06], [-0.407, 0.061]], 0.003), 0.034, 0.005), C.rubber);
        }) },
        mag: { geo: K((k) => {
          // magazine
          const mag = [[-0.01, -0.04], [0.046, -0.046], [0.05, -0.09], [0.061, -0.135], [0.078, -0.178], [0.022, -0.196], [0.004, -0.148], [-0.006, -0.095]];
          k.add(side(soft(mag, 0.004), 0.0215, 0.0026), C.dark); for (let i = 0; i < 3; i++) k.add(side(soft([[0.006 + i * 0.013, -0.062], [0.012 + i * 0.013, -0.063], [0.016 + i * 0.013, -0.1], [0.026 + i * 0.013, -0.14], [0.037 + i * 0.0125, -0.17], [0.031 + i * 0.0125, -0.172], [0.019 + i * 0.013, -0.142], [0.0095 + i * 0.013, -0.1]], 0.0015), 0.0236, 0.0008), C.dark);
          k.add(side(soft([[0.019, -0.19], [0.08, -0.171], [0.083, -0.18], [0.021, -0.201]], 0.002), 0.0255, 0.0016), C.rubber);
          k.add(box(0.0222, 0.0028, 0.012, 0.0004), C.bore, { p: [0, -0.155, -0.046], r: [-0.3, 0, 0] });
          k.add(side(soft([[-0.0085, -0.044], [0.0445, -0.049], [0.0425, 0.004], [-0.0095, 0.008]], 0.003), 0.0198, 0.002), C.dark);
        }) },
        rounds: { in: 'mag', geo: K((k) => rounds(k, 0.0085, -0.0085, 0.043, 0.0042)) },
        bolt: { geo: K((k) => k.add(side(soft([[-0.086, 0.0325], [-0.014, 0.0325], [-0.014, 0.0485], [-0.086, 0.0485]], 0.002), 0.0014, 0.0004), C.steel, { p: [0.0147, 0, 0], surf: [METAL, 0.34, 1] })) },
        optic: { in: 'frame', geo: K((k) => { redDot(k, 0.0725, 0.05); }) },
        fine: { in: 'frame', geo: K((k) => { fineSide(k, 'LW-15', '5.56  NO 2041', 0.0146, 0.034, 0.17); stamp(k, 'SAFE', -1, 0.0136, 0.009, 0.158, 0.003); stamp(k, 'FIRE', -1, 0.0136, -0.0095, 0.17, 0.003, C.red); k.add(slab(0.028, 0.0085, 0.026, 0.003, 0.0014), C.black, { p: [0, 0.074, 0.172] }); k.add(slab(0.018, 0.0055, 0.022, 0.002, 0.001), C.night, { p: [0, 0.0795, 0.17] }); }) },
      }),
      anchors: [{ in: 'frame', p: [0, 0.043, -0.5], size: 0.03, charge: 0, b: 0 }], muzzles: [{ in: 'frame', p: [0, 0.043, -0.5] }], tick() {},
    },
    // Wood and dark steel: ribbed top cover, long curved magazine, tall front sight.
    ak47: {
      color: C.scatter, radius: 0.3, recover: 13, soft: 0.62, sight: 0.0925,
      parts: () => ({
        frame: { geo: K((k) => {
          grip(k, -0.13, C.wood);
          k.add(side(soft([[-0.205, 0.036], [-0.205, -0.01], [-0.19, -0.0145], [0.04, -0.0145], [0.046, -0.006], [0.046, 0.036]], 0.003), 0.0325, 0.0016), C.black); // stamped receiver
          k.add(side(soft([[-0.0, -0.004], [0.032, -0.004], [0.032, 0.012], [0.0, 0.012]], 0.004), 0.0312, 0.0004), C.bore); for (const [y, z] of [[0.027, 0.19], [-0.004, 0.19], [0.026, 0.08], [0.028, -0.026], [-0.006, -0.036], [0.0, 0.066], [0.0, 0.1]]) screw(k, 0.0162, y, z, 0.0031);
          k.add(plate(soft([[-0.0155, 0.034], [0.0155, 0.034], [0.0155, 0.052], [0.0095, 0.063], [-0.0095, 0.063], [-0.0155, 0.052]], 0.004), 0.212, 0.002), C.black, { p: [0, 0, 0.095] }); for (let i = 0; i < 6; i++) k.add(plate(soft([[-0.0162, 0.036], [0.0162, 0.036], [0.0162, 0.0523], [0.01, 0.0641], [-0.01, 0.0641], [-0.0162, 0.0523]], 0.004), 0.006, 0.002), C.black, { p: [0, 0, 0.055 + i * 0.024] });
          k.add(box(0.0014, 0.015, 0.075, 0.0004), C.bore, { p: [0.0158, 0.042, 0.03] }); // slot of the bolt handle
          k.add(side(soft([[-0.174, 0.018], [-0.158, 0.026], [-0.06, 0.0135], [-0.052, 0.006], [-0.058, 0.002], [-0.15, 0.012], [-0.17, 0.01]], 0.003), 0.002, 0.0006), C.steel, { p: [0.0175, 0, 0] }); // long safety lever
          k.add(side(soft([[0.02, 0.034], [0.082, 0.034], [0.086, 0.05], [0.076, 0.066], [0.03, 0.07], [0.02, 0.06]], 0.004), 0.027, 0.003), C.black); // rear sight block
          // wood
          k.add(plate(soft([[-0.015, 0.006], [0.015, 0.006], [0.0235, 0.018], [0.0225, 0.043], [-0.0225, 0.043], [-0.0235, 0.018]], 0.007), 0.148, 0.005), C.wood, { p: [0, 0, -0.126] }); for (let i = 0; i < 2; i++) k.add(box(0.0462, 0.0036, 0.09, 0.0014), C.bore, { p: [0, 0.0265 + i * 0.0068, -0.128] });
          k.add(plate(soft([[-0.0165, 0.047], [0.0165, 0.047], [0.0165, 0.06], [0.008, 0.0715], [-0.008, 0.0715], [-0.0165, 0.06]], 0.005), 0.112, 0.004), C.wood, { p: [0, 0, -0.14] });
          for (const z of [-0.0535, -0.2035]) k.add(plate(soft([[-0.0155, 0.0045], [0.0155, 0.0045], [0.0245, 0.017], [0.0235, 0.045], [-0.0235, 0.045], [-0.0245, 0.017]], 0.007), 0.0075, 0.0018), C.black, { p: [0, 0, z] });
          k.add(turn([[0, -0.03], [0.0098, -0.03], [0.0098, 0.028], [0, 0.028]], 16), C.black, { p: [0, 0.0605, -0.215] }); k.add(side(soft([[0.222, 0.024], [0.25, 0.024], [0.262, 0.052], [0.254, 0.07], [0.234, 0.071], [0.222, 0.06]], 0.004), 0.02, 0.0036), C.black); // gas block
          k.add(turn([[0, -0.11], [0.0088, -0.11], [0.0078, 0.11], [0, 0.11]], 18), C.black, { p: [0, 0.034, -0.315] }); k.add(barrel(0.0026, 0.2, 0.1, 8), C.steel, { p: [0, 0.0185, -0.31] }); // barrel and rod
          k.add(side(soft([[0.362, 0.022], [0.396, 0.022], [0.394, 0.046], [0.386, 0.064], [0.374, 0.064], [0.366, 0.046]], 0.003), 0.0185, 0.003), C.black); k.add(turn([[0, 0], [0.0019, 0], [0.0015, 0.024], [0, 0.024]], 8).rotateX(Math.PI / 2), C.steel, { p: [0, 0.064, -0.38] }); for (const x of [-0.0078, 0.0078]) k.add(side(soft([[0.373, 0.06], [0.387, 0.06], [0.386, 0.097], [0.376, 0.097]], 0.002), 0.0022, 0.0008), C.black, { p: [x, 0, 0] });
          k.light(ball(0.0013, 8, 6), 0xd8dccf, { p: [0, 0.0885, -0.3785] });
          k.add(turn([[0, -0.018], [0.0102, -0.018], [0.0112, -0.016], [0.0112, 0.014], [0.0104, 0.018], [0.0066, 0.018], [0.0066, 0.002], [0, 0.002]], 18), C.black, { p: [0, 0.034, -0.44] }); k.add(hoop(0.0074, 0.0006, 22, 5), C.black, { p: [0, 0.034, -0.458] });
          k.add(box(0.0235, 0.001, 0.061, 0.0002), C.bore, { p: [0, -0.0148, -0.0235] }); // the empty well
          k.add(side(soft([[-0.014, -0.014], [-0.006, -0.014], [-0.008, -0.036], [-0.014, -0.034]], 0.002), 0.012, 0.001), C.steel); // magazine catch
          // stock
          k.add(side(soft([[-0.2, 0.033], [-0.2, -0.008], [-0.25, -0.022], [-0.425, -0.092], [-0.438, 0.012], [-0.3, 0.03]], 0.008), 0.032, 0.009), C.wood, { grain: false }); k.add(side(soft([[-0.424, -0.095], [-0.431, -0.095], [-0.445, 0.013], [-0.437, 0.0145]], 0.002), 0.0325, 0.0016), C.steel);
          slot(k, 0.0163, 0.0225, 0.14, 0.03, 0.0024);
        }) },
        mag: { geo: K((k) => {
          // magazine: an even curve, pressed ribs
          const arcAt = (t, w) => { const a = t * 0.92, R = 0.205, cx = 0.228, cy = -0.012; return [cx - Math.cos(a) * (R + w), cy - Math.sin(a) * (R + w)]; }, band = (w0, w1, t0, t1, n = 12) => { const L = []; for (let i = 0; i <= n; i++) L.push(arcAt(t0 + (t1 - t0) * i / n, w1)); for (let i = n; i >= 0; i--) L.push(arcAt(t0 + (t1 - t0) * i / n, w0)); return L; };
          k.add(side(band(-0.03, 0.03, 0, 1), 0.0225, 0.0024), C.black); for (const w of [-0.017, 0, 0.017]) k.add(side(band(w - 0.0032, w + 0.0032, 0.2, 0.93), 0.0256, 0.0016), C.black); for (let i = 0; i < 6; i++) k.add(side(band(0.026, 0.0325, 0.2 + i * 0.12, 0.235 + i * 0.12, 2), 0.0236, 0.001), C.black); k.add(side(band(-0.032, 0.032, 0.98, 1.02, 2), 0.0262, 0.0016), C.black);
          k.add(side(soft([[-0.004, -0.02], [0.05, -0.02], [0.049, 0.004], [-0.004, 0.008]], 0.003), 0.0208, 0.002), C.black);
        }) },
        rounds: { in: 'mag', geo: K((k) => rounds(k, 0.0085, -0.003, 0.049, 0.0052)) },
        bolt: { geo: K((k) => {
          k.add(side(soft([[-0.034, 0.0365], [0.004, 0.0365], [0.004, 0.0475], [-0.034, 0.0475]], 0.002), 0.0014, 0.0004), C.steel, { p: [0.0162, 0, 0], surf: [METAL, 0.34, 1] });
          k.add(turn([[0, 0], [0.0048, 0], [0.0042, 0.006], [0.0042, 0.018], [0.0056, 0.022], [0.0046, 0.027], [0, 0.028]], 14).rotateY(-Math.PI / 2), C.steel, { p: [0.0145, 0.0405, 0.002] });
        }) },
        optic: { in: 'frame', geo: K((k) => {
          k.add(side(soft([[0.012, 0.063], [0.07, 0.066], [0.068, 0.0735], [0.012, 0.078]], 0.0014), 0.0105, 0.0008), C.black); // rear sight ramp
          for (const x of [-0.0052, 0.0052]) k.add(box(0.0062, 0.0165, 0.0035, 0.0006), C.black, { p: [x, 0.0825, -0.0145] });
        }) },
        fine: { in: 'frame', geo: K((k) => { fineSide(k, 'LW-47', '7.62  NO 1108', 0.0176, 0.019, 0.105, 0.0065); }) },
      }),
      anchors: [{ in: 'frame', p: [0, 0.034, -0.465], size: 0.03, charge: 0, b: 0 }], muzzles: [{ in: 'frame', p: [0, 0.034, -0.465] }], tick() {},
    },
    // Sand-coloured heavy rifle: one long upper with rails all round, boot-shaped stock, wide window sight.
    scar: {
      color: C.rail, radius: 0.32, recover: 14, soft: 0.55, sight: 0.1075,
      parts: () => ({
        frame: { geo: K((k) => {
          grip(k, -0.13);
          k.add(side(soft([[-0.2, 0.024], [-0.2, -0.004], [-0.182, -0.0145], [-0.02, -0.0155], [-0.016, -0.05], [0.056, -0.055], [0.062, -0.006], [0.068, 0.024]], 0.005), 0.031, 0.003), C.sand);
          k.add(side(soft([[-0.019, -0.046], [0.0585, -0.0525], [0.0595, -0.043], [-0.0185, -0.037]], 0.002), 0.0345, 0.002), C.sand); k.add(side(soft([[-0.008, -0.03], [0.044, -0.032], [0.046, 0.008], [-0.008, 0.008]], 0.004), 0.0322, 0.0006), C.sand); for (let i = 0; i < 5; i++) k.add(box(0.033, 0.0015, 0.045, 0.0004), C.sand, { p: [0, -0.024 + i * 0.0065, -0.019] });
          const up = [[-0.0148, 0.02], [0.0148, 0.02], [0.0188, 0.026], [0.0188, 0.058], [0.0125, 0.069], [-0.0125, 0.069], [-0.0188, 0.058], [-0.0188, 0.026]];
          k.add(plate(up, 0.478, 0.0016), C.sand, { p: [0, 0, -0.033], surf: [PAINT, 0.55, 0] }); k.add(box(0.0384, 0.0016, 0.474, 0.0004), C.bore, { p: [0, 0.0275, -0.033] });
          k.add(box(0.0382, 0.0072, 0.115, 0.0008), C.bore, { p: [0, 0.047, -0.0] }); k.add(box(0.036, 0.0115, 0.062, 0.001), C.black, { p: [0.0012, 0.0455, 0.045] }); // slot for the handle, bolt
          for (const z of [0.18, 0.09, -0.075, -0.255]) screw(k, 0.0189, 0.038, z, 0.0036, { c: C.black }); for (let i = 0; i < 4; i++) k.add(box(0.0384, 0.0085, 0.02, 0.002), C.bore, { p: [0, 0.0535, -0.1 - i * 0.034] });
          railTop(k, 0.0705, -0.27, 0.2, 0.0205); for (const x of [-1, 1]) for (let i = 0; i < 8; i++) k.add(box(0.0052, 0.017, 0.0055, 0.0008), C.black, { p: [x * 0.0202, 0.0385, -0.152 - i * 0.0105] }); for (const x of [-1, 1]) k.add(box(0.0036, 0.013, 0.088, 0.0006), C.black, { p: [x * 0.0192, 0.0385, -0.189] });
          k.add(box(0.017, 0.006, 0.12, 0.0012), C.black, { p: [0, 0.0185, -0.2] });
          // barrel, gas block, muzzle
          k.add(turn([[0, -0.08], [0.0098, -0.08], [0.0098, -0.01], [0.0084, -0.004], [0.0084, 0.08], [0, 0.08]], 18), C.black, { p: [0, 0.041, -0.345] }); k.add(side(soft([[0.27, 0.03], [0.302, 0.03], [0.302, 0.05], [0.296, 0.07], [0.274, 0.07]], 0.003), 0.022, 0.003), C.black); k.add(turn([[0, -0.012], [0.0055, -0.012], [0.0055, 0.014], [0.0045, 0.016], [0, 0.016]], 14), C.steel, { p: [0, 0.0615, -0.312] });
          k.add(turn([[0, -0.034], [0.0104, -0.034], [0.0118, -0.031], [0.0118, 0.028], [0.0108, 0.034], [0.0068, 0.034], [0.0068, 0.012], [0, 0.012]], 20), C.black, { p: [0, 0.041, -0.442] }); for (const z of [-0.428, -0.444, -0.46]) k.add(box(0.0242, 0.0058, 0.0085, 0.001), C.bore, { p: [0, 0.041, z] }); k.add(hoop(0.0076, 0.0006, 22, 5), C.black, { p: [0, 0.041, -0.4762] });
          k.add(side([[-0.0145, -0.0498], [0.0535, -0.0555], [0.0535, -0.0565], [-0.0145, -0.0508]], 0.0262, 0.0002), C.bore); // the empty well
          // folding stock
          k.add(box(0.03, 0.05, 0.02, 0.003), C.black, { p: [0, 0.04, 0.21] });
          k.add(side(soft([[-0.216, 0.066], [-0.216, 0.012], [-0.27, 0.004], [-0.312, -0.03], [-0.336, -0.078], [-0.402, -0.082], [-0.41, -0.05], [-0.402, 0.05], [-0.39, 0.062]], 0.012), 0.034, 0.006), C.sand); k.add(side(soft([[-0.236, 0.06], [-0.24, 0.078], [-0.35, 0.08], [-0.366, 0.062]], 0.007), 0.031, 0.007), C.sand); for (let i = 0; i < 4; i++) k.add(box(0.0352, 0.0028, 0.06, 0.0008), C.bore, { p: [0, 0.044 - i * 0.0075, 0.32] }); screw(k, 0.0173, 0.018, 0.252, 0.0048, { c: C.black });
          k.add(side(soft([[-0.4, -0.088], [-0.411, -0.088], [-0.42, -0.05], [-0.413, 0.054], [-0.402, 0.054], [-0.409, -0.05]], 0.004), 0.0375, 0.005), C.rubber);
          slot(k, 0.0192, 0.0345, 0.135, 0.05, 0.0026);
        }) },
        mag: { geo: K((k) => {
          // magazine
          k.add(side(soft([[-0.012, -0.044], [0.052, -0.05], [0.058, -0.1], [0.068, -0.146], [0.006, -0.16], [-0.004, -0.11]], 0.004), 0.0248, 0.0028), C.black); for (let i = 0; i < 3; i++) k.add(side(soft([[0.004 + i * 0.015, -0.066], [0.011 + i * 0.015, -0.0665], [0.016 + i * 0.015, -0.104], [0.024 + i * 0.015, -0.138], [0.016 + i * 0.015, -0.14], [0.009 + i * 0.015, -0.105]], 0.0016), 0.0274, 0.0014), C.black); k.add(side(soft([[0.003, -0.156], [0.07, -0.141], [0.072, -0.15], [0.004, -0.166]], 0.002), 0.029, 0.002), C.dark);
          k.add(side(soft([[-0.0105, -0.048], [0.0505, -0.054], [0.0485, 0.004], [-0.012, 0.008]], 0.003), 0.0228, 0.002), C.black);
        }) },
        rounds: { in: 'mag', geo: K((k) => rounds(k, 0.0085, -0.011, 0.049, 0.0055)) },
        bolt: { geo: K((k) => {
          k.add(turn([[0, 0], [0.0042, 0], [0.0042, 0.012], [0.0068, 0.015], [0.0068, 0.026], [0.005, 0.029], [0, 0.029]], 14).rotateY(Math.PI / 2), C.black, { p: [-0.017, 0.047, -0.03] });
        }) },
        optic: { in: 'frame', geo: K((k) => { windowSight(k, 0.0775, 0.035); }) },
        fine: { in: 'frame', geo: K((k) => { fineSide(k, 'LW-H', '7.62  NO 0932', 0.0197, 0.046, 0.18, 0.0085, C.dark); k.add(slab(0.029, 0.0085, 0.028, 0.003, 0.0014), C.black, { p: [0, 0.079, 0.16] }); k.add(slab(0.019, 0.0055, 0.024, 0.002, 0.001), C.dark, { p: [0, 0.0845, 0.158] }); }) },
      }),
      anchors: [{ in: 'frame', p: [0, 0.041, -0.482], size: 0.03, charge: 0, b: 0 }], muzzles: [{ in: 'frame', p: [0, 0.041, -0.482] }], tick() {},
    },
    // Three barrels, walnut stock and pump.
    scatter: {
      color: C.scatter, radius: 0.24, recover: 8, sight: 0.078,
      parts: () => ({
        frame: { geo: K((k) => {
          grip(k, -0.1, C.wood);
          k.add(slab(0.05, 0.078, 0.24, 0.012, 0.003), C.night, { p: [0, 0.018, 0.055] });
          k.add(side(soft([[-0.16, -0.008], [0.045, -0.012], [0.05, 0.03], [-0.155, 0.036]], 0.008), 0.0535, 0.0016), C.slate); for (const z of [-0.03, 0.14]) screw(k, 0.0272, 0.012, z, 0.0042);
          k.add(slab(0.032, 0.014, 0.2, 0.004, 0.0015), C.black, { p: [0, 0.06, 0.05] }); railTop(k, 0.0665, -0.03, 0.12, 0.018);
          k.add(side(soft([[-0.385, -0.088], [-0.365, 0.026], [-0.29, 0.026], [-0.172, 0.044], [-0.172, -0.012], [-0.23, -0.02]], 0.014), 0.036, 0.01), C.wood, { grain: false }); k.add(side(soft([[-0.398, -0.088], [-0.383, -0.09], [-0.363, 0.028], [-0.378, 0.03]], 0.004), 0.034, 0.005), C.rubber);
          slot(k, 0.0271, 0.02, 0.06, 0.05, 0.003);
          k.add(slab(0.0545, 0.02, 0.05, 0.004, 0.001), C.bore, { p: [0, 0.041, 0.0] }); k.add(turn([[0, -0.018], [0.0085, -0.018], [0.0085, 0.018], [0, 0.018]], 14), C.brass, { p: [0.0195, 0.041, 0.0] }); // shell in the port
          k.add(barrel(0.011, 0.19, 0.5, 14), C.black, { p: [0, -0.026, -0.15] });
        }) },
        shell: { geo: K((k) => { // the one in the hand
          k.add(turn([[0, -0.03], [0.0106, -0.03], [0.0106, -0.0275], [0.0098, -0.027], [0.0098, -0.012], [0, -0.012]], 18), C.brass, { surf: [POLISHED, 0.24, 1] }); k.add(turn([[0, -0.012], [0.0096, -0.012], [0.0096, 0.028], [0.0086, 0.031], [0, 0.0305]], 18), C.red, { surf: [POLYMER, 0.42, 0] });
        }) },
        barrels: { p: [0, 0.028, -0.17], geo: K((k) => {
          for (let i = 0; i < 3; i++) {
            const a = i * TAU / 3 + TAU / 4, p = [Math.cos(a) * 0.0175, Math.sin(a) * 0.0175, 0];
            k.add(barrel(0.0152, 0.25, 0.74, 16), C.steel, { p: [p[0], p[1], -0.01] }); k.add(disc(0.0105, 0.001, 12), C.black, { p: [p[0], p[1], -0.095] });
          }
          for (const z of [-0.1, -0.02]) k.add(turn([[0.03, -0.006], [0.035, -0.006], [0.0362, -0.004], [0.0362, 0.004], [0.035, 0.006], [0.03, 0.006]], 20), C.black, { p: [0, 0, z] });
          k.add(turn([[0.014, -0.03], [0.036, -0.03], [0.039, -0.026], [0.039, 0.022], [0.034, 0.028], [0.014, 0.028]], 20), C.night, { p: [0, 0, 0.086] }); k.add(hoop(0.0362, 0.0011, 26, 5), C.black, { p: [0, 0, 0.055] });
        }) },
        pump: { p: [0, -0.028, -0.15], geo: K((k) => { k.add(turn([[0.012, -0.058], [0.022, -0.058], [0.0255, -0.05], [0.0265, 0], [0.0245, 0.046], [0.02, 0.054], [0.012, 0.054]], 18), C.wood, { s: [1, 0.92, 1] }); for (let i = 0; i < 6; i++) k.add(turn([[0.02, -0.0014], [0.0268, -0.0014], [0.0268, 0.0014], [0.02, 0.0014]], 18), C.bore, { p: [0, 0, -0.03 + i * 0.011], s: [1, 0.92, 1] }); }) },
      }),
      anchors: [{ in: 'barrels', p: [0, 0, -0.14], size: 0.05, charge: 0, b: 0 }], muzzles: [0, 1, 2].map((i) => ({ in: 'barrels', p: [Math.cos(i * TAU / 3 + TAU / 4) * 0.0175, Math.sin(i * TAU / 3 + TAU / 4) * 0.0175, -0.14] })),
      init(m) { m.turn = 0; m.turnTo = 0; }, onFire(m) { m.turnTo += TAU / 3; },
      tick(m, dt) { m.turn = damp(m.turn, m.turnTo, 9, dt); m.part.barrels.rotation.z = m.turn; },
    },
    // Two bare rails, copper windings, a glass scope.
    rail: {
      color: C.rail, radius: 0.32, recover: 6, sight: 0.088,
      parts: () => {
        const bar = (up) => K((k) => {
          const y = up ? 0.032 : -0.012;
          k.add(slab(0.022, 0.014, 0.46, 0.003, 0.0015), C.steel, { p: [0, y, -0.225] }); k.add(slab(0.03, 0.014, 0.3, 0.004, 0.0015), C.slate, { p: [0, y + (up ? 0.01 : -0.01), -0.13] });
          for (let i = 0; i < 4; i++) k.add(box(0.034, 0.024, 0.012, 0.002), C.black, { p: [0, y + (up ? 0.003 : -0.003), -0.06 - i * 0.105] }); for (let i = 0; i < 4; i++) screw(k, 0.0172, y, -0.06 - i * 0.105, 0.0032);
        });
        return {
          frame: { geo: K((k) => {
            grip(k, -0.13);
            k.add(slab(0.046, 0.076, 0.25, 0.01, 0.003), C.night, { p: [0, 0.01, 0.115] }); k.add(side(soft([[-0.225, -0.012], [-0.09, -0.016], [-0.085, 0.03], [-0.22, 0.034]], 0.007), 0.0495, 0.0015), C.night); for (const z of [0.105, 0.21]) screw(k, 0.0252, 0.022, z, 0.004);
            k.add(side(soft([[-0.4, -0.075], [-0.385, 0.03], [-0.24, 0.036], [-0.24, -0.02], [-0.29, -0.024]], 0.01), 0.03, 0.007), C.dark); k.add(side(soft([[-0.412, -0.076], [-0.398, -0.077], [-0.383, 0.032], [-0.396, 0.033]], 0.003), 0.032, 0.005), C.rubber);
            k.add(box(0.006, 0.006, 0.42, 0.002), C.copper, { p: [0, 0.01, -0.22] });
            k.add(turn([[0, -0.045], [0.021, -0.045], [0.021, 0.045], [0, 0.045]], 18), C.black, { p: [0, 0.01, 0.036] }); for (let i = 0; i < 12; i++) k.add(hoop(0.0225, 0.0034, 22, 7), C.copper, { p: [0, 0.01, -0.004 + i * 0.0072], surf: [METAL, 0.24, 1] }); // windings
            slot(k, 0.025, 0.036, 0.16, 0.07, 0.0026);
            railTop(k, 0.049, 0.0, 0.2, 0.02);

          }) },
        mag: { geo: K((k) => { // power cell
          k.add(side(soft([[-0.006, -0.03], [0.064, -0.03], [0.066, -0.078], [0.0, -0.084]], 0.004), 0.027, 0.003), C.night); k.add(side(soft([[-0.002, -0.012], [0.06, -0.012], [0.06, -0.034], [-0.002, -0.034]], 0.002), 0.022, 0.0016), C.black);
          for (const f of [0.012, 0.046]) k.add(side(soft([[f - 0.005, -0.02], [f + 0.005, -0.02], [f + 0.005, -0.0135], [f - 0.005, -0.0135]], 0.001), 0.024, 0.0006), C.copper, { surf: [METAL, 0.24, 1] }); k.add(side(soft([[-0.004, -0.076], [0.07, -0.07], [0.07, -0.08], [-0.003, -0.087]], 0.002), 0.031, 0.002), C.rubber);
          for (let i = 0; i < 3; i++) k.add(side(soft([[0.012 + i * 0.015, -0.04], [0.018 + i * 0.015, -0.04], [0.019 + i * 0.015, -0.066], [0.013 + i * 0.015, -0.066]], 0.0015), 0.0285, 0.0006), C.bore);
        }) },
          optic: { in: 'frame', geo: K((k) => {
            k.add(turn([[0.0125, -0.075], [0.0175, -0.075], [0.018, -0.045], [0.0125, -0.03], [0.0125, 0.03], [0.0205, 0.05], [0.0205, 0.082], [0.0175, 0.083], [0.0165, 0.07], [0, 0.07]], 20), C.black, { p: [0, 0.088, 0.09] });
            k.add(turn([[0, 0], [0.0166, 0]], 20), 0x1a2440, { p: [0, 0.088, 0.018], surf: [POLISHED, 0.06, 1] }); k.add(turn([[0, 0], [0.0145, 0]], 18), 0x141c30, { p: [0, 0.088, 0.163], surf: [POLISHED, 0.06, 1] });
            for (const z of [0.062, 0.118]) { k.add(turn([[0.0125, -0.006], [0.0155, -0.006], [0.0155, 0.006], [0.0125, 0.006]], 18), C.night, { p: [0, 0.088, z] }); k.add(box(0.014, 0.022, 0.011, 0.0015), C.night, { p: [0, 0.066, z] }); }
            k.add(turn([[0, 0], [0.0075, 0], [0.0075, 0.009], [0.0065, 0.011], [0, 0.011]], 14).rotateX(-Math.PI / 2).rotateX(Math.PI), C.black, { p: [0, 0.099, 0.09] }); k.add(turn([[0, 0], [0.0075, 0], [0.0075, 0.009], [0.0065, 0.011], [0, 0.011]], 14).rotateY(-Math.PI / 2), C.black, { p: [0.011, 0.088, 0.09] });
          }) },
          railT: { geo: bar(true) }, railB: { geo: bar(false) },
        };
      },
      anchors: [{ in: 'frame', p: [0, 0.01, -0.45], size: 0.05, charge: 0, b: 0 }, { in: 'frame', p: [0, 0.01, -0.25], size: 0.07, charge: 0, b: 0 }], muzzles: [{ in: 'frame', p: [0, 0.01, -0.47] }],
      tick(m) { const o = m.chargeNow * 0.006 + m.kick * 0.01; m.part.railT.position.y = o; m.part.railB.position.y = -o; m.rig.position.x += m.chargeNow * Math.sin(m.t * 90) * 0.0008; },
    },
    // Belt-fed machine gun: ribbed feed cover, brass belt from a box, vented barrel cover, folded legs.
    machinegun: {
      color: C.machinegun, radius: 0.3, recover: 30, soft: 0.28, sight: 0.0965,
      parts: () => ({
        frame: { geo: K((k) => {
          grip(k, -0.13);
          // receiver: a long riveted box with a stiffening rib and a rounded lower edge
          k.add(side(soft([[-0.212, 0.044], [-0.212, -0.004], [-0.2, -0.017], [0.034, -0.017], [0.05, -0.004], [0.05, 0.044]], 0.004), 0.043, 0.0024), C.night);
          k.add(side(soft([[-0.19, 0.008], [-0.19, 0.0015], [0.03, 0.0015], [0.036, 0.008]], 0.003), 0.0462, 0.0012), C.night); k.add(side([[-0.2, 0.0405], [0.05, 0.0405], [0.05, 0.0435], [-0.2, 0.0435]], 0.0475, 0.0008), C.black);
          for (const [y, z] of [[0.032, 0.198], [-0.006, 0.198], [0.032, 0.165], [-0.0085, 0.15], [-0.0085, 0.075], [0.032, -0.036], [-0.006, -0.03], [-0.0085, 0.01]]) screw(k, 0.0217, y, z, 0.0033);
          stamp(k, 'LW-M6', -1, 0.0243, 0.022, 0.112, 0.0085); stamp(k, '7.62  NO 0286', -1, 0.0243, 0.0145, 0.112, 0.004); stamp(k, 'LW-M6', 1, 0.0243, 0.0195, 0.184, 0.0085);
          // feed tray on the left, where the belt goes in
          k.add(slab(0.03, 0.007, 0.07, 0.002, 0.001), C.black, { p: [-0.031, 0.0385, -0.004] }); k.add(box(0.004, 0.0115, 0.066, 0.001), C.black, { p: [-0.0445, 0.036, -0.004], r: [0, 0, 0.35] }); k.add(box(0.012, 0.0125, 0.058, 0.0006), C.bore, { p: [-0.0195, 0.0485, -0.004] });
          k.add(slab(0.04, 0.003, 0.17, 0.001, 0.0008), C.black, { p: [0, 0.0438, 0.06] }); for (const x of [-0.0125, 0.0125]) k.add(box(0.003, 0.004, 0.16, 0.0008), C.steel, { p: [x, 0.0466, 0.06] }); k.add(box(0.017, 0.0024, 0.055, 0.0006), C.bore, { p: [0, 0.0455, 0.0] }); // under the cover
          // back plate: buffer cap and sling loop, right in front of the eye
          k.add(slab(0.047, 0.066, 0.011, 0.007, 0.002), C.black, { p: [0, 0.0145, 0.2145] }); k.add(turn([[0, -0.012], [0.0165, -0.012], [0.0172, -0.01], [0.0172, 0.01], [0, 0.01]], 22), C.black, { p: [0, 0.017, 0.226] }); for (const [x, y] of [[-0.017, 0.04], [0.017, 0.04], [-0.017, -0.012], [0.017, -0.012]]) k.add(turn([[0, 0], [0.0032, 0], [0.0032, 0.0016], [0, 0.0016]], 10).rotateY(Math.PI), C.steel, { p: [x, y, 0.22] });
          k.add(hoop(0.0085, 0.0017, 20, 7).rotateY(0.4), C.steel, { p: [-0.0285, 0.006, 0.2] });
          // right side: ejection port with its door, cocking handle in a slot
          k.add(box(0.0014, 0.016, 0.05, 0.0004), C.bore, { p: [0.0222, 0.0225, -0.004] }); k.add(box(0.0024, 0.005, 0.052, 0.001), C.black, { p: [0.0232, 0.0118, -0.004], r: [0, 0, -0.5] }); k.add(box(0.0014, 0.0045, 0.1, 0.0004), C.bore, { p: [0.0222, 0.0345, 0.09] });
          // handguard with slots and grip ribs
          k.add(plate(soft([[-0.0165, -0.0045], [0.0165, -0.0045], [0.0238, 0.006], [0.0238, 0.0265], [0.019, 0.032], [-0.019, 0.032], [-0.0238, 0.0265], [-0.0238, 0.006]], 0.006), 0.196, 0.004), C.dark, { p: [0, 0, -0.151] }); for (let i = 0; i < 7; i++) k.add(box(0.0484, 0.0052, 0.0145, 0.0014), C.bore, { p: [0, 0.0215, -0.078 - i * 0.0245] }); for (let i = 0; i < 9; i++) k.add(box(0.03, 0.0022, 0.006, 0.0008), C.dark, { p: [0, -0.0052, -0.08 - i * 0.018] });
          k.add(slab(0.05, 0.04, 0.009, 0.007, 0.0016), C.black, { p: [0, 0.0145, -0.0535] });
          // barrel, heat cover with round holes, gas tube and block
          k.add(turn([[0, -0.21], [0.0142, -0.21], [0.0142, -0.13], [0.0118, -0.118], [0.0112, 0.1], [0.0102, 0.11], [0.0102, 0.21], [0, 0.21]], 22), C.black, { p: [0, 0.036, -0.245] });
          { const a = []; for (let i = 0; i <= 12; i++) { const t = (28 + i * 124 / 12) * Math.PI / 180; a.push([Math.cos(t) * 0.0205, 0.036 + Math.sin(t) * 0.0205]); } for (let i = 12; i >= 0; i--) { const t = (28 + i * 124 / 12) * Math.PI / 180; a.push([Math.cos(t) * 0.0188, 0.036 + Math.sin(t) * 0.0188]); }
            k.add(plate(a, 0.205, 0.0005), C.night, { p: [0, 0, -0.158] }); for (let i = 0; i < 9; i++) for (const t of [52, 90, 128]) { const r = t * Math.PI / 180; k.add(box(0.0072, 0.0012, 0.0125, 0.0005), C.bore, { p: [Math.cos(r) * 0.0203, 0.036 + Math.sin(r) * 0.0203, -0.072 - i * 0.0215], r: [0, 0, r - TAU / 4] }); } }
          k.add(turn([[0, -0.05], [0.0082, -0.05], [0.0082, 0.04], [0.0095, 0.042], [0.0095, 0.052], [0.006, 0.056], [0, 0.056]], 18), C.black, { p: [0, 0.0135, -0.29] });
          k.add(side(soft([[0.296, 0.004], [0.326, 0.004], [0.33, 0.02], [0.33, 0.05], [0.322, 0.056], [0.302, 0.056], [0.294, 0.044]], 0.004), 0.027, 0.0032), C.black); screw(k, 0.0139, 0.036, -0.312, 0.0032); screw(k, 0.0139, 0.0135, -0.312, 0.0032);
          k.add(side(soft([[0.302, 0.052], [0.324, 0.052], [0.318, 0.078], [0.308, 0.078]], 0.002), 0.0085, 0.0012), C.black); k.add(turn([[0, 0], [0.0017, 0], [0.0014, 0.0205], [0, 0.0205]], 8).rotateX(Math.PI / 2), C.steel, { p: [0, 0.0765, -0.313] }); for (const x of [-0.0092, 0.0092]) k.add(side(soft([[0.303, 0.06], [0.323, 0.06], [0.32, 0.1015], [0.309, 0.1015]], 0.003), 0.0024, 0.0008), C.black, { p: [x, 0, 0] }); k.light(ball(0.0012, 8, 6), 0xd8dccf, { p: [0, 0.0955, -0.311] });
          for (let i = 0; i < 5; i++) k.add(turn([[0.0102, -0.0012], [0.0122, -0.0008], [0.0122, 0.0008], [0.0102, 0.0012]], 22), C.black, { p: [0, 0.036, -0.346 - i * 0.006] });
          // flash hider: a slotted cone
          k.add(turn([[0.0066, -0.03], [0.0138, -0.03], [0.0138, -0.018], [0.0118, -0.012], [0.0126, 0.02], [0.0148, 0.0285], [0.0148, 0.033], [0.0098, 0.033], [0.0066, 0.012], [0.0066, -0.03]], 26), C.black, { p: [0, 0.036, -0.4665] }); for (let i = 0; i < 6; i++) { const t = i * TAU / 6; k.add(box(0.0042, 0.0016, 0.028, 0.0006), C.bore, { p: [Math.cos(t) * 0.0122, 0.036 + Math.sin(t) * 0.0122, -0.4705], r: [0, 0, t + TAU / 4] }); }
          k.add(disc(0.0066, 0.001, 16), C.bore, { p: [0, 0.036, -0.478] });
          // carrying handle, folded to the right so it stays out of the sight line
          k.add(turn([[0.0142, -0.009], [0.0182, -0.009], [0.0182, 0.009], [0.0142, 0.009]], 24), C.black, { p: [0, 0.036, -0.27] }); rod(k, [0.014, 0.044, -0.27], [0.036, 0.0545, -0.27], 0.0036, C.steel); rod(k, [0.036, 0.0545, -0.274], [0.036, 0.0545, -0.18], 0.0034, C.steel); k.add(turn([[0, -0.042], [0.0074, -0.042], [0.0092, -0.036], [0.0086, -0.012], [0.0094, 0.01], [0.0086, 0.032], [0.0072, 0.04], [0, 0.04]], 18), C.rubber, { p: [0.036, 0.0545, -0.216] });
          // two legs, folded forward under the barrel
          k.add(slab(0.036, 0.013, 0.022, 0.003, 0.0016), C.black, { p: [0, 0.0005, -0.312] }); for (const s of [-1, 1]) { rod(k, [s * 0.0155, 0.0, -0.312], [s * 0.0125, 0.0105, -0.41], 0.0046, C.black, { seg: 12 }); rod(k, [s * 0.0125, 0.0105, -0.4], [s * 0.0115, 0.014, -0.446], 0.0032, C.steel, { seg: 10 }); k.add(slab(0.0095, 0.018, 0.0075, 0.002, 0.001), C.rubber, { p: [s * 0.0115, 0.012, -0.449] }); }
          // stock: cheek rest, hollow web, thick pad
          const st = soft([[-0.216, 0.041], [-0.216, -0.004], [-0.262, -0.016], [-0.3, -0.03], [-0.36, -0.086], [-0.386, -0.086], [-0.386, 0.036], [-0.3, 0.043]], 0.009); st.holes.push(soft([[-0.286, 0.004], [-0.365, 0.004], [-0.365, -0.058], [-0.312, -0.018]], 0.007));
          k.add(side(st, 0.033, 0.007), C.dark); k.add(side(soft([[-0.386, -0.091], [-0.402, -0.09], [-0.405, 0.034], [-0.386, 0.0385]], 0.004), 0.036, 0.0045), C.rubber); for (let i = 0; i < 7; i++) k.add(box(0.0366, 0.002, 0.003, 0.0006), C.bore, { p: [0, -0.074 + i * 0.0155, 0.4035] }); k.add(side(soft([[-0.238, 0.0405], [-0.352, 0.0375], [-0.352, 0.0455], [-0.246, 0.0485]], 0.003), 0.028, 0.0035), C.rubber);
        }) },
        cover: { geo: K((k) => {
          // feed cover: sloped shoulders, pressed ribs, hinge in front, latch behind
          k.add(plate(soft([[-0.0232, 0.0445], [0.0232, 0.0445], [0.0232, 0.054], [0.0165, 0.0655], [-0.0165, 0.0655], [-0.0232, 0.054]], 0.003), 0.19, 0.0026), C.night, { p: [0, 0, 0.058] });
          for (const s of [-1, 1]) { for (let i = 0; i < 4; i++) k.add(box(0.0016, 0.0115, 0.02, 0.0006), C.night, { p: [s * 0.0203, 0.0598, 0.013 + i * 0.034], r: [0, 0, s * 0.527] }); k.add(turn([[0, 0], [0.0052, 0], [0.0052, 0.005], [0, 0.0062]], 14).rotateY(-s * Math.PI / 2), C.steel, { p: [s * 0.0222, 0.0495, -0.041] }); }
          k.add(barrel(0.0055, 0.044, 0.1, 14).rotateY(Math.PI / 2), C.black, { p: [0, 0.0495, -0.041] }); k.add(slab(0.03, 0.0085, 0.017, 0.003, 0.0014), C.black, { p: [0, 0.0605, 0.159] }); for (const s of [-1, 1]) k.add(box(0.006, 0.009, 0.012, 0.0014), C.black, { p: [s * 0.0225, 0.056, 0.159] });
          for (let i = 0; i < 4; i++) k.add(box(0.026, 0.0012, 0.0016, 0.0003), C.bore, { p: [0, 0.0649, 0.154 + i * 0.0034] }); railTop(k, 0.0645, -0.03, 0.142, 0.021);
          k.add(box(0.034, 0.0022, 0.165, 0.0006), C.black, { p: [0, 0.0452, 0.062] }); k.add(slab(0.02, 0.004, 0.06, 0.001, 0.0008), C.steel, { p: [0, 0.0432, 0.0] });
        }) },
        bolt: { geo: K((k) => {
          k.add(box(0.013, 0.0085, 0.013, 0.0014), C.black, { p: [0.0275, 0.0345, 0.048] }); k.add(turn([[0, 0], [0.0052, 0], [0.0066, 0.004], [0.0066, 0.021], [0.0055, 0.025], [0, 0.026]], 16).rotateY(-Math.PI / 2), C.rubber, { p: [0.029, 0.0345, 0.048] });
        }) },
        optic: { in: 'cover', geo: K((k) => { // ring rear sight between two ears
          k.add(slab(0.027, 0.0085, 0.024, 0.002, 0.0012), C.black, { p: [0, 0.0735, 0.122] }); for (const x of [-0.0118, 0.0118]) k.add(side(soft([[-0.132, 0.074], [-0.112, 0.074], [-0.117, 0.104], [-0.128, 0.104]], 0.003), 0.0026, 0.0008), C.black, { p: [x, 0, 0] });
          k.add(hoop(0.0066, 0.0013, 22, 7), C.black, { p: [0, 0.0965, 0.122] }); k.add(box(0.0055, 0.0135, 0.0024, 0.0006), C.black, { p: [0, 0.084, 0.122] }); k.add(turn([[0, 0], [0.0052, 0], [0.0056, 0.001], [0.0056, 0.0045], [0, 0.0052]], 16).rotateY(-Math.PI / 2), C.steel, { p: [0.0135, 0.083, 0.122] });
        }) },
        belt: { in: 'frame', geo: K((k) => { // brass rounds in black links, from the box up into the tray
          const P = [[-0.024, -0.047], [-0.034, -0.038], [-0.0425, -0.0275], [-0.0485, -0.0155], [-0.0515, -0.0025], [-0.051, 0.0108], [-0.0475, 0.0235], [-0.041, 0.035], [-0.0325, 0.045], [-0.0205, 0.0495]];
          P.forEach(([x, y], i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], t = Math.atan2(b[1] - a[1], b[0] - a[0]);
            k.add(turn([[0, -0.027], [0.0056, -0.027], [0.0056, -0.0255], [0.0048, -0.0248], [0.0056, -0.0238], [0.0054, 0.007], [0.0036, 0.0115], [0.0036, 0.016], [0, 0.016]], 12), C.brass, { p: [x, y, -0.002], surf: [POLISHED, 0.24, 1] }); k.add(turn([[0, 0.0155], [0.0034, 0.0155], [0.003, 0.022], [0.0014, 0.028], [0, 0.029]], 10), C.copper, { p: [x, y, -0.002], surf: [POLISHED, 0.28, 1] });
            for (const z of [-0.01, 0.005]) k.add(turn([[0.0054, -0.003], [0.0063, -0.003], [0.0063, 0.003], [0.0054, 0.003]], 12), C.black, { p: [x, y, z] }); if (i < P.length - 1) k.add(box(0.0095, 0.0014, 0.011, 0.0004), C.black, { p: [(x + P[i + 1][0]) / 2 + Math.sin(t) * 0.0052, (y + P[i + 1][1]) / 2 - Math.cos(t) * 0.0052, -0.0025], r: [0, 0, t] }); });
        }) },
        drum: { in: 'frame', geo: K((k) => { // ammunition box
          k.add(side(soft([[-0.008, -0.026], [0.098, -0.026], [0.098, -0.124], [0.09, -0.132], [0.0, -0.132], [-0.008, -0.124]], 0.005), 0.062, 0.004), C.olive, { p: [0.004, 0, 0] }); k.add(slab(0.07, 0.013, 0.114, 0.004, 0.002), C.olive, { p: [0.004, -0.031, -0.045] });
          for (const x of [-0.0282, 0.0362]) for (const y of [-0.062, -0.106]) k.add(side(soft([[0.006, y - 0.0035], [0.084, y - 0.0035], [0.084, y + 0.0035], [0.006, y + 0.0035]], 0.003), 0.0022, 0.0009), C.olive, { p: [x, 0, 0] });
          k.add(slab(0.018, 0.028, 0.0045, 0.003, 0.0012), C.black, { p: [0.004, -0.045, 0.0105] }); k.add(barrel(0.0022, 0.022, 0.1, 10).rotateY(Math.PI / 2), C.steel, { p: [0.004, -0.036, 0.0135] }); k.add(slab(0.018, 0.028, 0.0045, 0.003, 0.0012), C.black, { p: [0.004, -0.045, -0.1005] });
          stamp(k, '7.62', -1, 0.0298, -0.089, -0.078, 0.0095, C.shell); stamp(k, 'BELT FED', -1, 0.0298, -0.0975, -0.078, 0.005, C.shell); k.add(slab(0.024, 0.016, 0.05, 0.003, 0.0014), C.black, { p: [0.002, -0.021, -0.04] });
        }) },
      }),
      anchors: [{ in: 'frame', p: [0, 0.036, -0.505], size: 0.035, charge: 0, b: 0 }], muzzles: [{ in: 'frame', p: [0, 0.036, -0.502] }],
      tick(m, dt) { // while it fires, the belt climbs one round per shot, 14 a second, and the box shakes a little
        m.spinNow = damp(m.spinNow, m.spin, 7, dt); m.feed = ((m.feed || 0) + dt * 14 * m.spinNow) % 1; const on = Math.min(1, m.spinNow * 3), f = m.feed;
        if (!m.reload) m.part.belt.position.set(-0.001 * on * Math.sin(f * TAU), 0.0126 * (f < 0.6 ? f / 0.6 : (1 - f) / 0.4) * 0.45 * on, 0); if (!m.reload) m.part.drum.position.y = Math.sin(f * TAU) * 0.0007 * on; m.anchors[0].b = 0.12 + 0.3 * m.spinNow;
      },
    },
  };
  /* ---------- how the guns work: recoil, weight, moving parts and reloads ---------- */
  // Recoil as springs. w is how fast the gun settles (heavy guns are slow), then how far it goes: back, up, sideways, twist.
  const FEEL = {
    pulse: { w: 27, d: 0.62, back: 0.017, up: 0.044, side: 0.006, roll: 0.018 }, ar15: { w: 30, d: 0.62, back: 0.014, up: 0.034, side: 0.005, roll: 0.014 }, ak47: { w: 23, d: 0.55, back: 0.024, up: 0.062, side: 0.012, roll: 0.034 },
    scar: { w: 22, d: 0.6, back: 0.026, up: 0.058, side: 0.007, roll: 0.022 }, machinegun: { w: 28, d: 0.5, back: 0.014, up: 0.022, side: 0.006, roll: 0.016 }, deagle: { w: 15, d: 0.62, back: 0.034, up: 0.25, side: 0.018, roll: 0.05 },
    scatter: { w: 14, d: 0.66, back: 0.055, up: 0.17, side: 0.012, roll: 0.04 }, rail: { w: 10, d: 0.75, back: 0.06, up: 0.13, side: 0, roll: 0.02 },
  };
  // What moves when it fires. zr: the bolt is seen through a port and its front edge draws back to zr. go: the part itself travels. lock: stays open on an empty magazine.
  const ACTION = {
    pulse: { part: 'bolt', zr: 0.09, lock: true, t: [0.022, 0.05] }, ar15: { part: 'bolt', zr: 0.086, lock: true, t: [0.02, 0.045] }, ak47: { part: 'bolt', go: 0.058, t: [0.026, 0.06] }, scar: { part: 'bolt', go: 0.07, lock: true, t: [0.026, 0.06] },
    deagle: { part: 'slide', go: 0.047, lock: true, t: [0.035, 0.095] }, scatter: { part: 'pump', go: 0.062, wait: 0.2, t: [0.13, 0.17] },
  };
  // Where the empty case leaves, which way, how long and thick it is.
  const CASES = {
    pulse: [[0.025, 0.044, 0.045], [1.5, 1.1, 0.5], 0.03, 0.0092], ar15: [[0.02, 0.042, 0.045], [1.6, 1.0, 0.45], 0.032, 0.0088], ak47: [[0.02, 0.046, 0.02], [1.9, 1.4, -0.35], 0.034, 0.0108], scar: [[0.022, 0.046, 0.03], [1.7, 1.2, -0.2], 0.038, 0.0112],
    machinegun: [[0.026, 0.018, -0.004], [1.5, 0.1, 0.25], 0.038, 0.0112], deagle: [[0.012, 0.068, 0.03], [0.9, 2.0, 0.55], 0.032, 0.0132], scatter: [[0.03, 0.043, 0.0], [1.3, 0.9, 0.4], 0.056, 0.0205, C.red],
  };
  /* A reload is a set of tracks over 0 to 1. Each key is [time, ...numbers], with an optional 'in' (falls, snaps shut) or 'out' for how it arrives.
     gun: how the gun is brought up and tilted. mag: the magazine off its place, turned about pivot. home: the left hand off its place. free: a hand on its own.
     who: which left hand shows from when. right: the same for the right one. bolt: how far the action is held open. gone: when the magazine is out of view. */
  const both = (f) => { const c = [f(false), f(true)]; return { who: [...c[0].who, ...c[1].who], right: [...(c[0].right || []), ...(c[1].right || [])], obj: 'mag', hand: 'mag', ...c[1], pick: (left) => c[left > 0 ? 0 : 1] }; };
  // Straight magazines that drop free at the press of a button. down: the way out of the well.
  const dropFree = (o) => both((empty) => {
    const [dy, dz] = o.down, G = o.gun;
    return {
      gun: [[0, 0, 0, 0, 0, 0, 0], [0.12, ...G], [0.3, G[0] + 0.004, G[1] - 0.004, G[2], G[3] + 0.03, G[4], G[5] - 0.05], [0.52, ...G], [0.6, G[0], G[1] + 0.012, G[2], G[3] + 0.05, G[4], G[5] + 0.03, 'out'], [0.68, ...G], ...(empty ? [[0.76, ...o.turn], [0.82, o.turn[0] + 0.006, o.turn[1] - 0.01, o.turn[2] + 0.008, o.turn[3] - 0.02, o.turn[4], o.turn[5] + 0.03]] : []), [1, 0, 0, 0, 0, 0, 0]],
      mag: [[0, 0, 0, 0, 0, 0, 0], [0.1, 0, 0, 0, 0, 0, 0], [0.15, 0, -0.045 * dy, -0.045 * dz, 0, 0, 0, 'in'], [0.27, -0.03, -0.36, -0.05, 0.5, 0.1, 0.35, 'in'], [0.3, -0.12, -0.3, 0.06, 0.25, 0, -0.3], [0.44, -0.035, -0.115 * dy - 0.01, -0.115 * dz + 0.012, 0.1, 0, -0.14], [0.52, 0, -0.05 * dy, -0.05 * dz, 0, 0, 0], [0.575, 0, -0.008 * dy, 0, 0, 0, 0, 'in'], [0.6, 0, 0, 0, 0, 0, 0, 'in']],
      gone: [0.27, 0.3], pivot: o.pivot || [0, 0, 0], grab: o.grab, fresh: 0.28,
      home: [[0, 0, 0, 0, 0, 0, 0], [0.2, -0.07, -0.26, 0.17, 0, 0, -0.5], [0.66, -0.03, -0.12, 0.16, 0, 0, -0.5], [empty ? 0.86 : 0.7, -0.02, -0.07, 0.12, 0, 0, -0.35], [1, 0, 0, 0, 0, 0, 0]],
      who: [[0, 'home'], [0.28, 'mag'], ...(empty ? [[0.67, 'pull'], [0.87, 'home']] : [[0.68, 'home']])],
      free: empty ? o.free : null, knob: empty ? o.knob : null, bolt: empty ? o.bolt : null,
      cues: [[0.1, 'magOut'], [0.6, 'magIn'], ...(empty ? o.cues : [])],
    };
  });
  const RELOADS = {
    // Carbine: magazine stripped out by hand, cocking knob on the left pulled and let go.
    pulse: both((empty) => {
      const G = [0.045, 0.095, -0.12, 0.24, -0.55, 0.08];
      return {
        gun: [[0, 0, 0, 0, 0, 0, 0], [0.13, ...G], [0.21, G[0], G[1] - 0.014, G[2], G[3] - 0.05, G[4], G[5] + 0.05], [0.34, ...G], [0.58, ...G], [0.65, G[0], G[1] + 0.014, G[2], G[3] + 0.05, G[4], G[5] - 0.03, 'out'], ...(empty ? [[0.785, -0.02, 0.07, -0.01, 0.08, 0.14, -0.28], [0.865, -0.02, 0.066, 0.01, 0.1, 0.14, -0.28], [0.89, -0.02, 0.07, -0.02, 0.05, 0.12, -0.26, 'in']] : [[0.72, ...G]]), [1, 0, 0, 0, 0, 0, 0]],
        mag: [[0, 0, 0, 0, 0, 0, 0], [0.16, 0, 0, 0, 0, 0, 0], [0.22, 0, -0.06, -0.012, 0, 0, 0, 'out'], [0.35, -0.13, -0.34, 0.07, 0.2, 0, -0.5, 'in'], [0.42, -0.13, -0.32, 0.07, 0.2, 0, -0.4], [0.54, -0.025, -0.1, -0.012, 0.06, 0, -0.1], [0.6, 0, -0.045, -0.009, 0, 0, 0], [0.645, 0, 0, 0, 0, 0, 0, 'in']],
        gone: [0.355, 0.415], fresh: 0.38, pivot: [0, 0, 0], grab: [[0, -0.128, -0.042], [0.16, 0, 0]],
        home: [[0, 0, 0, 0, 0, 0, 0], [0.13, -0.01, -0.15, 0.15, 0, 0, -0.7], [0.7, -0.01, -0.13, 0.15, 0, 0, -0.6], [empty ? 0.9 : 0.72, -0.02, -0.03, 0.12, 0, 0, -0.3], [1, 0, 0, 0, 0, 0, 0]],
        who: [[0, 'home'], [0.12, 'mag'], ...(empty ? [[0.71, 'pull'], [0.915, 'home']] : [[0.72, 'home']])],
        free: empty ? [[0.7, -0.05, -0.05, 0.0, 0, 0, 0], [0.785, -0.031, 0.048, 0.012, 0, 0, 0], [0.86, -0.031, 0.048, 0.07, 0, 0, 0], [0.92, -0.06, 0.035, 0.03, 0, 0, -0.2]] : null,
        knob: empty ? [[0.785, 0], [0.86, 0.058], [0.885, 0, 'in']] : null, bolt: empty ? [[0, 1], [0.865, 1], [0.89, 0, 'in']] : null,
        cues: [[0.18, 'magOut'], [0.64, 'magIn'], ...(empty ? [[0.86, 'boltBack'], [0.89, 'bolt']] : [])],
      };
    }),
    // AR-15: the old magazine falls free, a new one goes straight up, a slap on the catch lets the bolt go.
    ar15: dropFree({ gun: [0.045, 0.1, -0.11, 0.24, -0.56, 0.08], down: [1, 0.08], grab: [[0, -0.128, -0.04], [0.24, 0, 0]], turn: [-0.02, 0.085, -0.01, 0.12, 0.12, -0.34], free: [[0.66, -0.055, -0.06, 0.02, 0, 0, 0], [0.75, -0.05, 0.004, 0.0, 0, 0.1, 0], [0.785, -0.0225, -0.002, -0.006, 0, 0.1, 0, 'in'], [0.82, -0.026, -0.002, -0.006, 0, 0.1, 0], [0.88, -0.06, -0.02, -0.03, 0, 0, -0.2]], bolt: [[0, 1], [0.785, 1], [0.805, 0, 'in']], cues: [[0.8, 'bolt']] }),
    // SCAR: the same, then the left hand works the handle that rides on the bolt.
    scar: dropFree({ gun: [0.05, 0.088, -0.12, 0.23, -0.54, 0.08], down: [1, 0.1], grab: [[0, -0.108, -0.032], [0.14, 0, 0]], turn: [-0.02, 0.07, -0.01, 0.1, 0.14, -0.3], free: [[0.66, -0.06, -0.04, 0.03, 0, 0, 0], [0.745, -0.034, 0.047, 0.04, 0, 0, 0], [0.785, -0.034, 0.047, 0.052, 0, 0, 0], [0.87, -0.07, 0.03, 0.0, 0, 0, -0.2]], bolt: [[0, 1], [0.745, 1], [0.785, 1.12], [0.81, 0, 'in']], cues: [[0.785, 'boltBack'], [0.81, 'bolt']] }),
    // Desert Eagle: the magazine slides out of the handle, the slide stands open until the catch is pressed.
    deagle: both((empty) => {
      const G = [-0.045, 0.17, -0.04, 0.3, 0.6, -0.22], n = [0.958, -0.287], go = (d) => [-d * n[0], -d * n[1]];
      return {
        gun: [[0, 0, 0, 0, 0, 0, 0], [0.13, ...G], [0.3, G[0], G[1] - 0.006, G[2], G[3] + 0.05, G[4], G[5] + 0.05], [0.52, ...G], [0.62, G[0], G[1] + 0.018, G[2], G[3] + 0.06, G[4], G[5] - 0.03, 'out'], ...(empty ? [[0.78, -0.03, 0.09, -0.02, 0.12, 0.34, -0.12], [0.84, -0.03, 0.082, -0.026, 0.06, 0.3, -0.1]] : [[0.7, ...G]]), [1, 0, 0, 0, 0, 0, 0]],
        mag: [[0, 0, 0, 0, 0, 0, 0], [0.1, 0, 0, 0, 0, 0, 0], [0.17, 0, ...go(0.07), 0, 0, 0, 'in'], [0.27, -0.02, -0.36, 0.06, -0.3, 0, 0.3, 'in'], [0.3, -0.12, -0.3, 0.12, 0, 0, -0.3], [0.44, -0.02, ...go(0.15), 0, 0, -0.08], [0.53, 0, ...go(0.075), 0, 0, 0], [0.6, 0, ...go(0.012), 0, 0, 0], [0.62, 0, 0, 0, 0, 0, 0, 'in']],
        gone: [0.27, 0.3], fresh: 0.28, pivot: [0, 0, 0], grab: [[0.002, -0.166, 0.115], [-0.28, 0, 0]],
        home: [[0, 0, 0, 0, 0, 0, 0], [0.18, -0.11, -0.2, 0.05, 0, 0, -0.3], [0.64, -0.03, -0.09, 0.03, 0, 0, -0.2], [0.8, 0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0, 0]],
        who: [[0, 'home'], [0.28, 'mag'], [0.66, 'home']], bolt: empty ? [[0, 1], [0.8, 1], [0.825, 0, 'in']] : null,
        cues: [[0.1, 'magOut'], [0.62, 'magIn'], ...(empty ? [[0.82, 'slide']] : [])],
      };
    }),
    // AK-47: the magazine rocks forward out of its front hook and back in; the right hand works the bolt.
    ak47: both((empty) => {
      const G = [0.02, 0.128, -0.08, 0.24, -0.59, 0.08], H = [-0.05, 0.09, -0.06, 0.14, -0.38, 0.12];
      return {
        gun: [[0, 0, 0, 0, 0, 0, 0], [0.11, ...G], [0.2, G[0], G[1] - 0.012, G[2], G[3] - 0.05, G[4], G[5] + 0.06], [0.34, ...G], [0.54, ...G], [0.63, G[0], G[1] + 0.014, G[2], G[3] + 0.05, G[4], G[5] - 0.04, 'out'], ...(empty ? [[0.76, ...H], [0.84, H[0], H[1], H[2] + 0.02, H[3] + 0.03, H[4], H[5]], [0.87, H[0], H[1], H[2] - 0.012, H[3] - 0.04, H[4], H[5], 'in']] : [[0.7, ...G]]), [1, 0, 0, 0, 0, 0, 0]],
        mag: [[0, 0, 0, 0, 0, 0, 0], [0.13, 0, 0, 0, 0, 0, 0], [0.2, 0, 0, 0, 0.5, 0, 0, 'out'], [0.24, 0, -0.045, -0.02, 0.55, 0, 0], [0.36, -0.13, -0.34, 0.03, 0.4, 0, -0.4, 'in'], [0.41, -0.13, -0.32, 0.03, 0.4, 0, -0.35], [0.52, -0.012, -0.045, -0.02, 0.55, 0, -0.04], [0.57, 0, 0, 0, 0.5, 0, 0], [0.63, 0, 0, 0, 0, 0, 0, 'in']],
        gone: [0.365, 0.405], fresh: 0.38, pivot: [0, -0.012, -0.053], grab: [[0, -0.118, -0.05], [0.52, 0, 0]],
        home: [[0, 0, 0, 0, 0, 0, 0], [0.11, -0.01, -0.13, 0.09, 0, 0, -0.7], [0.66, -0.01, -0.12, 0.09, 0, 0, -0.6], [empty ? 0.78 : 1, 0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0, 0]],
        who: [[0, 'home'], [0.1, 'mag'], [0.67, 'home']],
        right: empty ? [[0, 'grip'], [0.67, 'rpull'], [0.94, 'grip']] : null, free: empty ? [[0.66, 0.05, -0.05, 0.1, 0, 0, 0.1], [0.76, 0.036, 0.0405, 0.002, 0, 0, 0.1], [0.84, 0.036, 0.0405, 0.06, 0, 0, 0.1], [0.875, 0.055, 0.03, 0.06, 0, 0, 0.1], [0.95, 0.045, -0.04, 0.11, 0, 0, 0.1]] : null, bolt: empty ? [[0.76, 0], [0.84, 1], [0.87, 0, 'in']] : null,
        cues: [[0.16, 'magOut'], [0.63, 'magIn'], ...(empty ? [[0.84, 'boltBack'], [0.87, 'bolt']] : [])],
      };
    }),
    // Machine gun: cover up, old box off, new box on, belt laid in, cover shut, handle worked with the right hand.
    machinegun: both((empty) => {
      const G = [0.045, 0.045, -0.13, 0.12, 0.34, -0.2], H = [0.02, 0.05, -0.09, 0.1, -0.3, 0.08];
      return {
        obj: 'drum', hand: 'box', gun: [[0, 0, 0, 0, 0, 0, 0], [0.08, ...G], [0.2, G[0], G[1] - 0.012, G[2], G[3] + 0.04, G[4], G[5]], [0.3, G[0], G[1] + 0.02, G[2], G[3] + 0.02, G[4], G[5] - 0.06], [0.47, G[0], G[1] + 0.01, G[2], G[3], G[4], G[5]], [0.535, G[0], G[1] + 0.03, G[2], G[3] + 0.03, G[4], G[5], 'out'], [0.68, ...G], [0.76, G[0], G[1] - 0.016, G[2], G[3] - 0.06, G[4], G[5], 'in'], ...(empty ? [[0.83, ...H], [0.89, H[0], H[1], H[2] + 0.02, H[3] + 0.02, H[4], H[5]], [0.915, H[0], H[1], H[2] - 0.01, H[3] - 0.03, H[4], H[5], 'in']] : []), [1, 0, 0, 0, 0, 0, 0]],
        cover: [[0.09, 0], [0.17, -0.92, 'out'], [0.2, -0.86], [0.69, -0.86], [0.75, 0, 'in']],
        mag: [[0, 0, 0, 0, 0, 0, 0], [0.24, 0, 0, 0, 0, 0, 0], [0.28, 0, -0.03, 0, 0, 0, 0], [0.37, -0.12, -0.3, 0.06, 0.1, 0, -0.35, 'in'], [0.41, -0.12, -0.3, 0.06, 0.1, 0, -0.3], [0.49, -0.01, -0.05, 0.004, 0, 0, -0.05], [0.53, 0, 0, 0, 0, 0, 0, 'in']],
        belt: [[0.18, 0, 0, 0], [0.22, -0.025, 0.03, 0.5], [0.24, -0.03, 0.02, 0.8], [0.53, -0.02, 0.012, 1.0], [0.56, -0.02, 0.02, 0.9], [0.64, 0, 0.006, 0.05], [0.67, 0, 0, 0]], beltGone: [0.24, 0.53],
        gone: [0.375, 0.405], fresh: 0, pivot: [0, 0, 0], grab: [[0.004, -0.136, -0.045], [0, 0, 0]],
        home: [[0, 0, 0, 0, 0, 0, 0], [0.06, -0.03, -0.02, 0.1, 0, 0, -0.3], [0.76, -0.03, 0.0, 0.12, 0, 0, -0.3], [0.84, 0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0, 0]],
        who: [[0, 'home'], [0.05, 'pull'], [0.23, 'box'], [0.54, 'pull'], [0.78, 'home']],
        right: empty ? [[0, 'grip'], [0.79, 'rpull'], [0.96, 'grip']] : null,
        free: [[0.05, -0.06, 0.02, 0.02, 0, -0.4, -0.2], [0.09, -0.032, 0.056, 0.135, 0, -0.3, 0.1], [0.12, -0.036, 0.085, 0.12, 0, -0.3, 0.1, 'out'], [0.17, -0.085, -0.02, 0.05, 0, -0.3, 0], [0.23, -0.09, -0.06, 0.0, 0, -0.3, 0], [0.53, -0.08, -0.05, 0, 0, -0.5, 0], [0.56, -0.056, 0.03, 0.0, 0, -0.35, 0.1], [0.64, -0.036, 0.05, 0.0, 0, -0.35, 0.1], [0.7, -0.045, 0.1, 0.05, 0, -0.35, 0.1], [0.75, -0.036, 0.062, 0.08, 0, -0.35, 0.1, 'in'], [0.78, -0.06, 0.03, 0.06, 0, -0.35, 0],
          ...(empty ? [[0.785, 0.055, -0.03, 0.11, 0, 0, 0.1], [0.83, 0.046, 0.0345, 0.048, 0, 0, 0.1], [0.89, 0.046, 0.0345, 0.13, 0, 0, 0.1], [0.915, 0.06, 0.02, 0.12, 0, 0, 0.1], [0.96, 0.05, -0.04, 0.12, 0, 0, 0.1]] : [])],
        knob: empty ? [[0.83, 0], [0.89, 0.082], [0.915, 0, 'in']] : null,
        cues: [[0.11, 'coverOpen'], [0.26, 'magOut'], [0.53, 'magIn'], [0.62, 'belt'], [0.75, 'coverClose'], ...(empty ? [[0.89, 'boltBack'], [0.915, 'bolt']] : [])],
      };
    }),
    // Rail gun: the spent cell comes down, a charged one goes up.
    rail: both(() => {
      const G = [0.02, 0.115, -0.08, 0.2, -0.56, 0.08];
      return {
        gun: [[0, 0, 0, 0, 0, 0, 0], [0.12, ...G], [0.22, G[0], G[1] - 0.012, G[2], G[3] - 0.04, G[4], G[5] + 0.05], [0.5, ...G], [0.61, G[0], G[1] + 0.014, G[2], G[3] + 0.04, G[4], G[5] - 0.03, 'out'], [0.72, ...G], [0.9, -0.004, 0.02, 0, 0.03, -0.03, -0.06], [1, 0, 0, 0, 0, 0, 0]],
        mag: [[0, 0, 0, 0, 0, 0, 0], [0.17, 0, 0, 0, 0, 0, 0], [0.22, 0, -0.035, 0, 0, 0, 0, 'out'], [0.35, -0.12, -0.3, 0.06, 0.2, 0, -0.45, 'in'], [0.4, -0.12, -0.3, 0.06, 0.2, 0, -0.4], [0.52, -0.01, -0.06, 0, 0, 0, -0.05], [0.57, 0, -0.028, 0, 0, 0, 0], [0.61, 0, 0, 0, 0, 0, 0, 'in']],
        gone: [0.355, 0.395], fresh: 0, pivot: [0, 0, 0], grab: [[0, -0.088, -0.031], [0, 0, 0]],
        home: [[0, 0, 0, 0, 0, 0, 0], [0.14, -0.01, -0.09, 0.11, 0, 0, -0.6], [0.68, -0.01, -0.08, 0.11, 0, 0, -0.5], [0.86, 0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0, 0]],
        who: [[0, 'home'], [0.13, 'mag'], [0.69, 'home']], cues: [[0.19, 'magOut'], [0.61, 'magIn'], [0.72, 'charge']],
      };
    }),
    // Scatter gun: shells go into the tube from below one at a time, then the pump is worked.
    scatter: (() => {
      const c = [1, 2, 3, 4].map((n) => {
        const a = 0.12, b = 0.8, L = (b - a) / n, free = [], gun = [[0, 0, 0, 0, 0, 0, 0], [0.1, 0.03, 0.1, -0.11, 0.22, 0.42, -0.65]], cues = [], shell = []; const reach = Math.min(0.5, 0.17 / L), push = Math.min(0.25, 0.05 / L);
        for (let i = 0; i < n; i++) { const t = a + i * L, on = t + L * (1 - push * 2), up = Math.max(t + 0.02, on - L * reach); free.push([t, -0.08, -0.2, 0.1, 0, 0, -0.2], [up, -0.06, -0.15, 0.08, 0, 0, -0.2], [on, -0.004, -0.056, 0.03, 0, 0, 0], [on + L * push, -0.002, -0.05, -0.02, 0, 0, 0, 'in']); shell.push([t + 0.004, on + L * push]); cues.push([on + L * push, 'shell']); gun.push([on, 0.03, 0.1, -0.11, 0.22, 0.42, -0.65], [on + L * push, 0.03, 0.107, -0.118, 0.25, 0.42, -0.62, 'out']); }
        free.push([0.83, -0.05, -0.1, 0.02, 0, 0, -0.2]); gun.push([0.88, -0.02, 0.08, -0.02, 0.1, 0.3, -0.12], [0.92, -0.02, 0.076, 0.0, 0.14, 0.3, -0.12], [0.955, -0.016, 0.06, -0.03, 0.05, 0.22, -0.08], [1, 0, 0, 0, 0, 0, 0]);
        return { gun, free, shell, home: [[0, 0, 0, 0, 0, 0, 0], [0.1, -0.05, -0.14, 0.14, 0, 0, -0.5], [0.8, -0.04, -0.07, 0.1, 0, 0, -0.4], [0.87, 0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0, 0]], who: [[0, 'home'], [a, 'feed'], [0.81, 'home']], bolt: [[0.88, 0], [0.92, 1], [0.955, 0]], cues: [...cues, [0.9, 'pump']] };
      });
      return { who: c[0].who, pick: (left) => c[Math.max(1, Math.min(4, Math.round((1 - left) * 4))) - 1] };
    })(),
  };
  const cuesOf = (R, left) => R.pick(left).cues;
  const EASE = { in: (x) => x * x, out: (x) => 1 - (1 - x) * (1 - x) };
  function along(T, t, out) { // a track at a moment
    let i = 0; const n = out.length; while (i < T.length - 1 && t >= T[i + 1][0]) i++; const a = T[i], b = T[i + 1];
    if (t <= a[0] || !b) { for (let j = 0; j < n; j++) out[j] = a[j + 1]; return out; }
    let x = (t - a[0]) / (b[0] - a[0]); const e = EASE[b[n + 1]]; x = e ? e(x) : x * x * (3 - 2 * x); for (let j = 0; j < n; j++) out[j] = a[j + 1] + (b[j + 1] - a[j + 1]) * x; return out;
  }
  const six = [0, 0, 0, 0, 0, 0], one1 = [0], three = [0, 0, 0], held = new V3(), heldE = new THREE.Euler();
  const setAt = (o, v, piv) => { o.rotation.set(v[3], v[4], v[5]); o.position.set(v[0], v[1], v[2]); if (piv) { held.set(...piv); o.position.add(held); o.position.sub(held.applyEuler(heldE.set(v[3], v[4], v[5]))); } };
  const showAt = (W, t) => { let n = W[0][1]; for (const w of W) if (t >= w[0]) n = w[1]; return n; };
  // How fast the player turns, for the lag of a heavy gun
  const feelQ = new THREE.Quaternion(), feelP = new THREE.Quaternion(), feel = { x: 0, y: 0, on: false };
  function feelTurn(dt) {
    if (!camera || dt <= 0) return; if (turned) feelQ.copy(turnQ).invert(); else camera.getWorldQuaternion(feelQ);
    if (feel.on) { feelP.invert().multiply(feelQ); const s = (feelP.w < 0 ? -2 : 2) / dt, lim = (v) => Math.max(-3.5, Math.min(3.5, v)); feel.x = damp(feel.x, lim(feelP.x * s), 16, dt); feel.y = damp(feel.y, lim(feelP.y * s), 16, dt); }
    feelP.copy(feelQ); feel.on = true;
  }
  const push = (A, i, far, f) => { A.v[i] += far * f.w / 0.46; }; // sends a spring about this far
  function throwCase(m) {
    const S = CASES[m.type]; if (!S || !m.hold || !scene) return; const d = spent[sLast]; sLast = (sLast + 1) % MAXS; m.rig.updateWorldMatrix(true, false); const M = m.rig.matrixWorld;
    d.on = true; d.age = 0; d.life = 1.1; d.p.set(...S[0]).applyMatrix4(M); M.decompose(held, d.q, d.s); d.v.set(S[1][0] * rand(0.8, 1.2), S[1][1] * rand(0.8, 1.25), S[1][2] + rand(-0.2, 0.2)).applyQuaternion(d.q);
    randDir(d.ax); d.w = rand(14, 30); const big = d.s.y; d.s.set(S[3], S[3], S[2]).multiplyScalar(big); d.col.setHex(S[4] || C.brass);
  }
  function shot(m) {
    const A = m.act, f = FEEL[m.type], k = m.aiming ? 0.45 : 1, w = rand(0.85, 1.15); A.since = 0; A.heat = Math.min(1.6, A.heat + (m.type === 'machinegun' ? 0.07 : 0.14)); A.lean = damp(A.lean, rand(-1, 1), 6, 0.1);
    push(A, 0, f.back * (m.aiming ? 0.7 : 1), f); push(A, 1, f.up * w * k, f); push(A, 2, f.side * rand(-1, 1) * k, f); push(A, 3, f.roll * (rand(-0.6, 1)) * k, f); if (!ACTION[m.type]?.wait) throwCase(m); else A.owed = true;
  }
  const JOLT = { magIn: [0.004, 0.02, 0.012], magOut: [0, -0.012, -0.004], bolt: [-0.012, -0.018, 0], slide: [-0.012, -0.05, 0], shell: [-0.006, 0.012, 0.004], coverClose: [0, -0.02, -0.012], coverOpen: [0, 0.01, 0], boltBack: [0.006, 0.008, 0], charge: [0, 0.008, 0] };
  function work(m, dt) {
    const A = m.act, f = FEEL[m.type], P = m.part, k = m.reload || 0, T = k > 0 ? A.R.pick(m.left || 0) : null, L = m.hold;
    // springs, in short steps so a slow phone feels the same
    for (let n = Math.ceil(dt / 0.008), h = dt / n, i = 0; i < n; i++) for (let j = 0; j < 5; j++) { A.v[j] += (-f.w * f.w * A.p[j] - 2 * f.d * f.w * A.v[j]) * h; A.p[j] += A.v[j] * h; }
    const p = A.p, r = m.rig, a = m.aim, soft = 1 - a * 0.88; r.position.set(0, p[4] + Math.max(0, p[1]) * 0.05, Math.min(0.09, p[0])); r.rotation.set(Math.min(0.42, p[1]), p[2], p[3]);
    if (L) { // breathing, and a gun that trails behind a quick turn and swings past when it stops
      const t = m.t, w = 9; A.gv[0] += (w * w * (feel.y - A.g[0]) - 1.15 * w * A.gv[0]) * dt; A.gv[1] += (w * w * (feel.x - A.g[1]) - 1.15 * w * A.gv[1]) * dt; A.g[0] += A.gv[0] * dt; A.g[1] += A.gv[1] * dt; const heavy = (14 / f.w + 0.55) * soft, gy = Math.max(-4, Math.min(4, A.g[0])) * heavy, gx = Math.max(-4, Math.min(4, A.g[1])) * heavy;
      r.position.x += gy * 0.0055 + Math.sin(t * 0.83) * 0.0013 * soft; r.position.y += -gx * 0.0045 + Math.sin(t * 1.66) * 0.0017 * soft; r.rotation.x += -gx * 0.022 + Math.sin(t * 1.66 + 0.6) * 0.0035 * soft; r.rotation.y += -gy * 0.024 + Math.sin(t * 0.83 + 0.4) * 0.003 * soft; r.rotation.z += gy * 0.03; r.rotation.z -= Math.sin(a * Math.PI) * 0.07;
    }
    // the action: worked by the shot, by hand, or standing open on an empty magazine
    A.since += dt; const Q = ACTION[m.type]; let open = 0;
    if (Q) { const t = A.since - (Q.wait || 0); open = t < 0 ? 0 : t < Q.t[0] ? EASE.out(t / Q.t[0]) : Math.max(0, 1 - (t - Q.t[0]) / Q.t[1]); if (A.owed && t > Q.t[0] * 0.6) { A.owed = false; throwCase(m); m.onCue?.('pump'); }
      if (T?.bolt) open = Math.max(open, along(T.bolt, k, one1)[0]); else if (!T && Q.lock && L && m.gauge === 0) open = Math.max(open, A.since < Q.t[0] ? 0 : 1);
      const b = P[Q.part]; if (Q.zr) { const s = Math.max(0.12, 1 - open * 0.85); b.scale.z = s; b.position.z = Q.zr * (1 - s); } else b.position.z = b.userData.home.z + open * Q.go; }
    const knob = P.knob || (m.type === 'machinegun' && P.bolt); if (knob) knob.position.z = T?.knob ? along(T.knob, k, one1)[0] : 0;
    // smoke from a hot barrel once the shooting stops
    A.heat = Math.max(0, A.heat - dt * 0.45); if (L && A.heat > 0.55 && A.since > 0.12 && (A.puff -= dt) < 0 && m.shown()) { A.puff = LOW ? 0.12 : 0.06; m.muzzles[0].getWorldPosition(t3); dirV.set(rand(-0.03, 0.03), 0.22, rand(-0.03, 0.03)); emit(t3, dirV, { life: 0.8, s0: 0.006, s1: 0.045, c: [0.3, 0.3, 0.31], cell: SMOKE, b: 0.22 * Math.min(1, A.heat), cover: 0.4, spin: rand(-1, 1) }); }
    if (!T) { if (A.was) rest(m); return; }
    A.was = true; along(T.gun, k, six); r.position.x += six[0]; r.position.y += six[1]; r.position.z += six[2]; r.rotation.x += six[3]; r.rotation.y += six[4]; r.rotation.z += six[5];
    while (m.cued < T.cues.length && k >= T.cues[m.cued][0]) { const c = T.cues[m.cued++][1], j = JOLT[c]; if (j) { push(A, 0, j[0], f); push(A, 1, j[1], f); push(A, 4, j[2], f); } m.onCue?.(c); }
    const O = P[A.R.obj]; if (O && T.mag) { setAt(O, along(T.mag, k, six), T.pivot); O.visible = k < T.gone[0] || k > T.gone[1]; if (P.rounds) P.rounds.visible = k > T.fresh || m.left > 0; }
    if (T.cover) { six.fill(0); six[3] = along(T.cover, k, one1)[0]; setAt(P.cover, six, [0, 0.0495, -0.041]); }
    if (T.belt) { along(T.belt, k, three); six.fill(0); six[0] = three[0]; six[1] = three[1]; six[5] = three[2]; setAt(P.belt, six, [-0.024, -0.047, 0]); P.belt.visible = k < T.beltGone[0] || k > T.beltGone[1]; }
    if (P.shell) P.shell.visible = false;
    if (L) {
      const who = showAt(T.who, k), rw = T.right ? showAt(T.right, k) : 'grip', free = T.free && along(T.free, k, six);
      for (const n of ['mag', 'box', 'pull', 'feed']) if (A[n]) { A[n].visible = who === n && !m.oneHand; if (A[n].visible && n !== A.R.hand) setAt(A[n], free); }
      if (A.rpull) { A.rpull.visible = rw === 'rpull'; if (A.rpull.visible) setAt(A.rpull, free); } A.grip.visible = rw === 'grip'; if (P.shell && who === 'feed') { P.shell.visible = T.shell.some(([a, b]) => k > a && k < b); P.shell.position.set(six[0], six[1], six[2] - 0.048); P.shell.rotation.set(six[3], six[4], six[5]); }
      if (A.home) { const h = A.home, g = h.userData.home; along(T.home, k, six); setAt(h, six); h.position.add(g); h.visible = !m.oneHand && (who === 'home' || !A[who]); }
    }
  }
  function rest(m) { // everything back in its place
    const A = m.act, P = m.part; A.was = false; for (const n of ['mag', 'drum', 'belt', 'cover']) if (P[n]) { P[n].position.set(0, 0, 0); P[n].rotation.set(0, 0, 0); P[n].visible = true; } if (P.rounds) P.rounds.visible = true; if (P.shell) P.shell.visible = false; A.dirty = true;
  }
  for (const [type, d] of Object.entries(BLASTERS)) {
    const { tick, init } = d; d.init = (m) => { m.act = { R: RELOADS[type], p: [0, 0, 0, 0, 0], v: [0, 0, 0, 0, 0], g: [0, 0], gv: [0, 0], since: 9, heat: 0, puff: 0, lean: 0 }; if (m.part.shell) m.part.shell.visible = false; if (init) init(m); };
    d.tick = (m, dt) => { work(m, dt); const A = m.act; if (A.dirty && m.hold && !(m.reload > 0)) { A.dirty = false; for (const n of ['mag', 'box', 'pull', 'feed', 'rpull']) if (A[n]) A[n].visible = false; A.grip.visible = true; if (A.home) { A.home.visible = !m.oneHand; A.home.position.copy(A.home.userData.home); A.home.rotation.set(0, 0, 0); } } tick(m, dt); };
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

  /* ---------- gloved hands ---------- */
  // Sculpted shapes from hands.bin. Each sits on the part it holds, so it moves with the recoil, the pump and the slash.
  const HOLDS = {
    pulse: [['grip', 'rig', [0, 0, 0.055]], ['cup', 'rig', [0, 0.0405, -0.2], 'support']], scatter: [['grip', 'rig', [0, 0, 0.025]], ['cup', 'pump', [0, 0, 0], 'support']],
    rail: [['grip', 'rig', [0, 0, 0.055]], ['cup', 'rig', [0, -0.006, -0.15], 'support']], machinegun: [['grip', 'rig', [0, 0, 0.055]], ['cup', 'rig', [0, 0.0165, -0.16], 'support']],
    deagle: [['grip', 'rig', [0, 0, 0]], ['wrap', 'rig', [0, 0, 0], 'support']], ar15: [['grip', 'rig', [0, 0, 0.055]], ['cup', 'rig', [0, 0.0415, -0.18], 'support']],
    ak47: [['grip', 'rig', [0, 0, 0.055]], ['cup', 'rig', [0, 0.031, -0.125], 'support']], scar: [['grip', 'rig', [0, 0, 0.055]], ['cup', 'rig', [0, 0.0405, -0.185], 'support']],
    khukuri: [['fist', 'body', [0, 0, 0]]],
  };
  const LONGER = { fist: [[0.0948, -0.9011, 0.4231], 0.17, 5.5], grip: [[0.264, -0.4761, 0.8388], 0.36, 3], cup: [[-0.3, -0.64, 0.7], 0.27, 3], wrap: [[-0.531, -0.617, 0.581], 0.34, 3] }; // arm direction, where the sleeve starts to stretch, by how much
  let hands = null, handsLoad = null; const handMat = hullMat({ tile: 6, wear: 0 });
  async function readHands(url) {
    const r = await fetch(url); if (!r.ok) throw new Error(`hands.bin: ${r.status}`);
    const buf = await r.arrayBuffer(), view = new DataView(buf); if (view.getUint32(0) !== 0x4c574844) throw new Error('hands.bin is not a hands file');
    const n = view.getUint32(4, true), H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n))), out = {};
    for (const [name, h] of Object.entries(H)) {
      const at = (k, T) => new T(buf, 8 + n + h[k][0], h[k][1] / T.BYTES_PER_ELEMENT), q = at('position', Uint16Array), P = new Float32Array(h.verts * 3), f = at('uv', Uint16Array), F = new Float32Array(h.verts * 3);
      for (let i = 0; i < h.verts; i++) for (let k = 0; k < 3; k++) P[i * 3 + k] = h.lo[k] + q[i * 4 + k] / 65535 * h.size[k];
      // The knife hand sweeps across the view, so its sleeve runs on far enough that the cut end never shows.
      if (LONGER[name]) for (let i = 0, [D, from, by] = LONGER[name]; i < P.length; i += 3) { const more = P[i] * D[0] + P[i + 1] * D[1] + P[i + 2] * D[2] - from; if (more > 0) for (let k = 0; k < 3; k++) P[i + k] += D[k] * more * by; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(at('normal', Int8Array), 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(f, 2, true));
      g.setAttribute('tone', new THREE.BufferAttribute(at('tone', Uint8Array), 4, true)); g.setAttribute('surf', new THREE.BufferAttribute(at('surf', Uint8Array), 4, true)); g.setIndex(new THREE.BufferAttribute(at('index', Uint16Array), 1)); g.computeBoundingSphere(); out[name] = g;
    }
    return out;
  }
  // Only a gun the player holds, so one that hangs on the camera, gets hands. Not the ones on the ground or in a friend's hand.
  function inHand(m) { let o = m.object3d; while (o && o !== camera) o = o.parent; if (!o) return; if (hands) takeHold(m); else if (handsLoad === null) loadHands(); }
  const loadHands = (url = new URL('hands.bin', HERE).href) => (handsLoad ||= readHands(url).then((h) => { hands = h; return true; }).catch((e) => { console.warn('Lightwars visuals: no hands.', e); return false; }));
  function takeHold(m) {
    if (!hands || m.hold || !HOLDS[m.type] || m.bare) return; m.hold = []; const put = (name, p, to, support) => { const h = new THREE.Mesh(hands[name], handMat); h.position.set(...p); h.name = 'lw-hand'; h.userData.support = support; h.userData.home = h.position.clone(); to.add(h); m.hold.push(h); return h; };
    for (const [name, on, p, role] of HOLDS[m.type]) { const h = put(name, p, m.part[on] || m.rig, role === 'support'); h.visible = !(h.userData.support && m.oneHand); if (m.act) m.act[role === 'support' ? 'home' : 'grip'] = h; }
    if (m.act && hands.mag) { const R = m.act.R; for (const n of new Set([...R.who, ...(R.right || [])].map((w) => w[1]))) if (!m.act[n]) { const h = put(n === 'rpull' ? 'pull' : n, [0, 0, 0], n === R.hand ? m.part[R.obj] : m.rig, n !== 'rpull'); if (n === 'rpull') h.scale.x = -1; if (n === R.hand) { h.position.set(...R.grab[0]); h.rotation.set(...R.grab[1]); } h.visible = false; m.act[n] = h; } }
  }

  /* ---------- projectiles ---------- */
  // Safety lever and pull ring shared by the hand-thrown pair. y is the top of the body, r its radius.
  const fuze = (k, y, r) => {
    k.add(turn([[0, y - 0.004], [0.0125, y - 0.004], [0.0125, y + 0.004], [0.0095, y + 0.006], [0.0095, y + 0.018], [0.0075, y + 0.021], [0, y + 0.021]], 14).rotateX(Math.PI / 2), C.steel);
    k.add(side(soft([[-0.012, y + 0.0215], [0.014, y + 0.0215], [r + 0.009, y - 0.008], [r + 0.0075, -0.012], [r + 0.0045, -0.012], [r + 0.0055, y - 0.009], [0.012, y + 0.0175], [-0.012, y + 0.0175]], 0.004), 0.0105, 0.0012), C.steel);
    k.add(hoop(0.0115, 0.0011, 24, 6), C.bright, { p: [-0.0215, y + 0.009, 0] }); k.add(turn([[0, -0.013], [0.0011, -0.013], [0.0011, 0.013], [0, 0.013]], 8).rotateY(Math.PI / 2), C.bright, { p: [0, y + 0.0115, 0] });
  };
  const PROJECTILES = {
    rocket: {
      color: C.rocket, radius: 0.08,
      parts: () => ({ body: { geo: K((k) => {
        k.add(turn([[0, -0.112], [0.0195, -0.112], [0.0215, -0.108], [0.0215, -0.062], [0.0275, -0.052], [0.0275, 0.03], [0, 0.03]], 18), C.olive);
        k.add(turn([[0.0275, 0.026], [0.0335, 0.034], [0.0335, 0.058], [0.029, 0.082], [0.0205, 0.108], [0.0105, 0.126], [0.0065, 0.13], [0, 0.13]], 20), C.slate);
        k.add(turn([[0, 0.128], [0.0062, 0.128], [0.0062, 0.136], [0.0035, 0.143], [0, 0.144]], 12), C.brass);
        k.add(turn([[0.0335, 0.04], [0.0341, 0.0405], [0.0341, 0.0465], [0.0335, 0.047]], 20), C.gold, { surf: [PAINT, 0.5, 0] });
        for (const z of [-0.03, 0.012]) k.add(turn([[0.0275, z - 0.003], [0.0288, z - 0.0022], [0.0288, z + 0.0022], [0.0275, z + 0.003]], 18), C.black);
        k.light(hoop(0.0277, 0.0009, 24, 5), C.rocket, { p: [0, 0, 0.044] });
        k.add(turn([[0.013, -0.128], [0.0185, -0.13], [0.0195, -0.126], [0.0165, -0.108], [0.012, -0.108], [0.013, -0.128]], 16), C.black); k.light(disc(0.0125, 0.001, 14), 0xffd9a0, { p: [0, 0, 0.115], r: [0, Math.PI, 0] });
        for (let i = 0; i < 4; i++) { const M = new THREE.Matrix4().makeRotationZ(i * TAU / 4 + TAU / 8); k.add(side(soft([[-0.122, 0.019], [-0.066, 0.019], [-0.09, 0.06], [-0.128, 0.064]], 0.004), 0.0032, 0.001), C.frame, { m: M }); k.add(box(0.007, 0.006, 0.05, 0.0015), C.black, { p: [0, 0.0225, 0.094], m: M }); }
      }) } }),
      anchors: [{ in: 'body', p: [0, 0, 0.135], size: 0.11, b: 0.9 }], tick(m, dt) { m.rig.rotation.z += dt * 7; m.anchors[0].size = 0.1 + 0.025 * Math.sin(m.t * 60); },
    },
    grenade: {
      color: C.grenade, radius: 0.06,
      parts: () => ({ body: { geo: K((k) => {
        const b = []; for (let i = 0; i <= 16; i++) { const a = -Math.PI / 2 + i / 16 * Math.PI, r = 0.037 * Math.cos(a), y = 0.04 * Math.sin(a); if (Math.abs(y) < 0.004) continue; b.push([Math.max(0, r), y]); if (Math.abs(y + 0.0078) < 0.0035) b.push([0.0369, -0.0028], [0.0352, -0.0022], [0.0352, 0.0022], [0.0369, 0.0028]); }
        k.add(turn(b, 22).rotateX(Math.PI / 2), C.olive); k.light(hoop(0.0355, 0.0009, 36, 5).rotateX(Math.PI / 2), C.grenade);
        for (let i = 0; i < 4; i++) k.add(box(0.0018, 0.017, 0.0015, 0.0004), C.gold, { surf: [PAINT, 0.6, 0], p: [0, 0.018, -0.0334], r: [0.46, 0, 0], m: new THREE.Matrix4().makeRotationY(0.35 + i * 0.16) }); // stencilled marks
        fuze(k, 0.042, 0.037);
      }) } }),
      anchors: [{ in: 'body', p: [0, 0, 0], size: 0.085 }], tick(m) { const b = Math.pow(0.5 + 0.5 * Math.sin(m.t * (7 + m.chargeNow * 30)), 4); m.glowMat.color.setScalar(0.5 + b * 1.4); m.anchors[0].b = 0.05 + 0.4 * b; },
    },
    flashbang: {
      color: C.flashbang, radius: 0.06,
      parts: () => ({ body: { geo: K((k) => {
        k.light(turn([[0, -0.045], [0.0165, -0.045], [0.0165, 0.045], [0, 0.045]], 12).rotateX(Math.PI / 2), C.flashbang);
        // perforated sleeve: strips between rows of openings
        for (let i = 0; i < 6; i++) k.add(arc(0.0195, 0.0225, i * TAU / 6 + 0.21, (i + 1) * TAU / 6 - 0.21, 0.088, 0.0008, 5).rotateX(Math.PI / 2), C.frame);
        for (const y of [-0.034, -0.0115, 0.0115, 0.034]) k.add(turn([[0.0192, y - 0.0042], [0.0228, y - 0.0042], [0.0228, y + 0.0042], [0.0192, y + 0.0042]], 22).rotateX(Math.PI / 2), C.frame);
        for (const y of [-0.049, 0.045]) k.add(turn([[0, y - 0.007], [0.025, y - 0.007], [0.0275, y - 0.005], [0.0275, y + 0.006], [0.025, y + 0.008], [0, y + 0.008]], 6).rotateX(Math.PI / 2), C.black);
        k.add(turn([[0.022, -0.0405], [0.0236, -0.0405], [0.0236, -0.0375], [0.022, -0.0375]], 20).rotateX(Math.PI / 2), C.brass);
        fuze(k, 0.056, 0.0265);
      }) } }),
      anchors: [{ in: 'body', p: [0, 0, 0], size: 0.07, b: 0.25 }],
    },
  };

  /* ---------- things that lie about. Pass { color } to change the light ---------- */
  const PROPS = {
    // Supply case, fits a 0.34 m cube.
    crate: {
      color: C.pickup, radius: 0.2, tile: 3.2, wear: 1.05,
      parts: () => ({
        body: { geo: K((k) => {
          k.add(slab(0.3, 0.15, 0.224, 0.014, 0.006), C.olive, { p: [0, -0.055, 0] }); for (const x of [-0.09, 0, 0.09]) k.add(slab(0.026, 0.12, 0.238, 0.005, 0.004), C.olive, { p: [x, -0.058, 0] }); for (const z of [-0.055, 0.055]) k.add(slab(0.312, 0.12, 0.022, 0.005, 0.004), C.olive, { p: [0, -0.058, z] });
          k.add(slab(0.288, 0.014, 0.212, 0.002, 0.001), C.bore, { p: [0, 0.026, 0] }); k.light(slab(0.292, 0.005, 0.216, 0.001, 0.0008), 0xffffff, { p: [0, 0.026, 0] });
          for (const x of [-0.143, 0.143]) for (const z of [-0.105, 0.105]) k.add(slab(0.032, 0.05, 0.032, 0.006, 0.003), C.black, { p: [x, -0.112, z] });
          for (const x of [-0.075, 0.075]) { k.add(slab(0.034, 0.062, 0.01, 0.004, 0.002), C.steel, { p: [x, 0.024, -0.121] }); k.add(box(0.02, 0.03, 0.007, 0.002), C.black, { p: [x, 0.02, -0.127] }); }
          const h = soft([[-0.05, 0], [0.05, 0], [0.05, 0.028], [-0.05, 0.028]], 0.01); h.holes.push(soft([[-0.04, 0.0], [0.04, 0.0], [0.04, 0.019], [-0.04, 0.019]], 0.006)); k.add(plate(h, 0.012, 0.003), C.rubber, { p: [0.156, -0.04, 0], r: [0, Math.PI / 2, 0], mirror: true });
        }) },
        lid: { p: [0, 0.066, 0], geo: K((k) => {
          k.add(slab(0.3, 0.066, 0.224, 0.016, 0.006), C.olive); for (const x of [-0.09, 0.09]) k.add(slab(0.026, 0.074, 0.236, 0.006, 0.003), C.olive, { p: [x, 0, 0] });
          k.add(slab(0.13, 0.004, 0.13, 0.001, 0.001), C.slate, { p: [0, 0.034, 0] }); for (const x of [-0.143, 0.143]) for (const z of [-0.105, 0.105]) k.add(slab(0.032, 0.034, 0.032, 0.007, 0.003), C.black, { p: [x, 0.021, z] });
        }) },
      }),
    },
    // Pressure mine, 0.3 m across, origin on the ground. setCharge(1) when armed: the light blinks.
    mine: {
      color: C.pulse, radius: 0.15, tile: 5,
      parts: () => ({ body: { geo: K((k) => {
        const up = (p, n = 24) => turn(p, n).rotateX(Math.PI / 2);
        k.add(up([[0, 0], [0.138, 0], [0.147, 0.005], [0.15, 0.012], [0.15, 0.026], [0.143, 0.034], [0.112, 0.04], [0.108, 0.034], [0, 0.034]], 26), C.olive);
        for (let i = 0; i < 12; i++) k.add(box(0.012, 0.016, 0.006, 0.002), C.olive, { p: [0, 0.018, -0.15], m: new THREE.Matrix4().makeRotationY(i * TAU / 12) });
        k.add(up([[0, 0.034], [0.1, 0.034], [0.102, 0.038], [0.102, 0.046], [0.096, 0.051], [0.05, 0.053], [0.046, 0.049], [0, 0.049]]), C.slate); k.light(hoop(0.105, 0.0014, 48, 5).rotateX(Math.PI / 2), 0xffffff, { p: [0, 0.0405, 0] });
        k.add(up([[0, 0.048], [0.034, 0.048], [0.036, 0.051], [0.034, 0.058], [0.024, 0.061], [0, 0.061]], 18), C.black); k.light(ball(0.006, 12, 8), 0xffffff, { p: [0, 0.061, 0], s: [1, 0.6, 1] });
        for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + 0.3; k.add(up([[0, 0], [0.0055, 0], [0.0055, 0.002], [0.0042, 0.0032], [0, 0.0032]], 6), C.steel, { p: [Math.cos(a) * 0.076, 0.0515, Math.sin(a) * 0.076] }); }
        const h = soft([[-0.03, 0], [0.03, 0], [0.03, 0.022], [-0.03, 0.022]], 0.008); h.holes.push(soft([[-0.024, 0.001], [0.024, 0.001], [0.024, 0.016], [-0.024, 0.016]], 0.005)); k.add(plate(h, 0.007, 0.002), C.steel, { p: [0, 0.016, 0.148], r: [Math.PI / 2, 0, 0] });
      }) } }),
      anchors: [{ in: 'body', p: [0, 0.064, 0], size: 0.09, charge: 0.2, b: 0.4 }],
      tick(m) { const b = m.charge > 0.5 ? Math.pow(0.5 + 0.5 * Math.sin(m.t * 6), 6) : 0.12; m.power = 0.35 + b * 1.3; m.anchors[0].b = b * 0.6; },
    },
  };

  /* ---------- fallen fighter: a game character that goes down where a player was tagged ---------- */
  // Origin at the feet, 1.75 m tall, faces -Z. Joints: hips, chest, head, arm, fore, thigh, shin.
  const limb = (k, r0, r1, len, c = C.dark) => k.add(turn([[0, 0.02], [r0 * 0.7, 0.012], [r0, -0.02], [(r0 + r1) / 2 * 1.02, -len * 0.5], [r1, -len + 0.02], [r1 * 0.7, -len - 0.01], [0, -len - 0.015]].reverse(), 14).rotateX(Math.PI / 2), c);
  const guard = (k, w, h, d, y, z, c = C.shell, b = 0.012) => k.add(slab(w, h, d, Math.min(w, h) * 0.24, b), c, { p: [0, y, z] });
  const FIGHTERS = {
    fighter: {
      color: C.striker, radius: 0.9, tile: 3.5, wear: 0.66,
      parts: () => {
        const arm = K((k) => { limb(k, 0.056, 0.044, 0.27); k.add(turn([[0, -0.075], [0.045, -0.07], [0.078, -0.03], [0.084, 0.02], [0.06, 0.055], [0, 0.066]], 14).rotateX(Math.PI / 2), C.shell, { p: [0, -0.02, 0], s: [0.95, 1, 1] }); guard(k, 0.074, 0.1, 0.04, -0.175, -0.042, C.shell2, 0.008); });
        const fore = K((k) => {
          limb(k, 0.045, 0.034, 0.23); k.add(turn([[0.03, -0.09], [0.042, -0.088], [0.054, 0.04], [0.05, 0.07], [0.036, 0.075]], 12).rotateX(Math.PI / 2), C.shell, { p: [0, -0.12, 0] }); k.light(box(0.006, 0.09, 0.004, 0.001), 0xffffff, { p: [0, -0.12, -0.0515] });
          k.add(slab(0.05, 0.075, 0.07, 0.014, 0.01), C.rubber, { p: [0, -0.275, -0.006] }); k.add(slab(0.052, 0.034, 0.03, 0.008, 0.006), C.slate, { p: [0, -0.262, -0.034] });
        });
        const thigh = K((k) => { limb(k, 0.084, 0.06, 0.42); guard(k, 0.13, 0.22, 0.06, -0.19, -0.066, C.shell, 0.012); guard(k, 0.05, 0.1, 0.09, -0.16, 0.055, C.slate, 0.008); });
        const shin = K((k) => {
          limb(k, 0.058, 0.044, 0.38); k.add(turn([[0, -0.05], [0.042, -0.046], [0.062, -0.02], [0.062, 0.01], [0.03, 0.04], [0, 0.042]], 12).rotateY(Math.PI), C.shell2, { p: [0, 0.0, -0.05] }); guard(k, 0.098, 0.25, 0.056, -0.205, -0.047, C.shell, 0.012); k.light(box(0.03, 0.005, 0.004, 0.001), 0xffffff, { p: [0, -0.13, -0.0755] });
          k.add(side(soft([[-0.09, -0.46], [0.17, -0.46], [0.175, -0.43], [0.1, -0.39], [0.05, -0.34], [-0.07, -0.34]], 0.03), 0.09, 0.016), C.rubber); k.add(slab(0.092, 0.03, 0.09, 0.01, 0.008), C.shell2, { p: [0, -0.405, -0.1], r: [0.35, 0, 0] });
        });
        const gun = BLASTERS.deagle.parts(), sides = {};
        for (const [n, x] of [['L', -1], ['R', 1]]) Object.assign(sides, {
          ['arm' + n]: { geo: arm, in: 'chest', p: [x * 0.225, 0.37, 0.01] }, ['fore' + n]: { geo: fore, in: 'arm' + n, p: [0, -0.285, 0] },
          ['thigh' + n]: { geo: thigh, in: 'hips', p: [x * 0.105, -0.03, 0] }, ['shin' + n]: { geo: shin, in: 'thigh' + n, p: [0, -0.43, 0] },
        });
        return {
          hips: { p: [0, 0.93, 0], geo: K((k) => {
            k.add(slab(0.29, 0.17, 0.19, 0.05, 0.03), C.dark, { p: [0, 0.0, 0] }); k.add(slab(0.32, 0.05, 0.225, 0.012, 0.01), C.rubber, { p: [0, 0.075, 0] }); k.add(slab(0.07, 0.05, 0.02, 0.01, 0.005), C.steel, { p: [0, 0.075, -0.115] });
            for (const x of [-0.12, 0.12]) k.add(slab(0.075, 0.085, 0.05, 0.012, 0.008), C.olive, { p: [x, 0.055, -0.118] }); guard(k, 0.12, 0.13, 0.04, -0.03, -0.095, C.shell2);
          }) },
          chest: { in: 'hips', p: [0, 0.11, 0], geo: K((k) => {
            k.add(turn([[0, -0.03], [0.135, -0.02], [0.14, 0.1], [0.185, 0.27], [0.19, 0.36], [0.12, 0.43], [0.06, 0.46], [0, 0.465]], 18).rotateX(Math.PI / 2), C.dark, { s: [1, 1, 0.66] });
            k.add(plate(soft([[-0.17, 0.4], [-0.075, 0.43], [0.075, 0.43], [0.17, 0.4], [0.185, 0.27], [0.12, 0.185], [-0.12, 0.185], [-0.185, 0.27]], 0.03), 0.07, 0.016), C.shell, { p: [0, 0, -0.118] });
            k.add(plate(soft([[-0.1, 0.17], [0.1, 0.17], [0.085, 0.03], [-0.085, 0.03]], 0.02), 0.045, 0.01), C.shell2, { p: [0, 0, -0.095] }); for (const y of [0.075, 0.12]) k.add(box(0.17, 0.006, 0.05, 0.001), C.bore, { p: [0, y, -0.0945] });
            k.light(plate(soft([[-0.045, 0.318], [0.045, 0.318], [0.028, 0.288], [-0.028, 0.288]], 0.006), 0.012, 0.002), 0xffffff, { p: [0, 0, -0.15] });
            k.add(slab(0.27, 0.3, 0.11, 0.05, 0.02), C.slate, { p: [0, 0.25, 0.145] }); for (const x of [-0.075, 0.075]) k.add(turn([[0, -0.13], [0.03, -0.13], [0.04, -0.11], [0.04, 0.11], [0.03, 0.13], [0, 0.13]], 14).rotateX(Math.PI / 2), C.steel, { p: [x, 0.25, 0.205] });
            for (const x of [-0.115, 0.115]) k.add(slab(0.05, 0.05, 0.24, 0.012, 0.01), C.rubber, { p: [x, 0.425, 0], r: [0, 0, x < 0 ? 0.3 : -0.3] }); k.add(turn([[0.05, -0.03], [0.085, -0.03], [0.08, 0.03], [0.055, 0.035]], 16).rotateX(Math.PI / 2), C.rubber, { p: [0, 0.465, 0] });
          }) },
          head: { in: 'chest', p: [0, 0.49, 0], geo: K((k) => {
            k.add(ball(0.118, 22, 16), C.shell, { p: [0, 0.135, 0.012], s: [0.93, 1.08, 1.1] }); k.add(slab(0.15, 0.07, 0.14, 0.03, 0.018), C.dark, { p: [0, 0.055, -0.035] }); k.add(slab(0.075, 0.05, 0.05, 0.016, 0.012), C.shell2, { p: [0, 0.05, -0.095] });
            k.add(ball(0.112, 20, 14), 0x15181c, { p: [0, 0.125, -0.012], s: [0.9, 0.62, 1.08], surf: [POLISHED, 0.07, 1] }); k.light(box(0.11, 0.004, 0.004, 0.001), 0xffffff, { p: [0, 0.128, -0.133] });
            for (const x of [-0.108, 0.108]) k.add(turn([[0, -0.016], [0.036, -0.016], [0.04, -0.008], [0.04, 0.01], [0.03, 0.018], [0, 0.018]], 16).rotateY(Math.PI / 2), C.black, { p: [x, 0.115, 0.012] }); k.add(slab(0.03, 0.03, 0.2, 0.008, 0.006), C.shell2, { p: [0, 0.252, 0.02] });
          }) },
          ...sides, gun: { geo: gun.frame.geo, p: [0.1, 1.2, -0.34] }, gunTop: { geo: gun.slide.geo, in: 'gun' },
        };
      },
      init(m) { m.age = 0; m.free = m.dispose; m.puff = 0; },
      tick(m, dt) {
        const T = (m.age += dt), P = FALL; let i = 0; while (i < P.length - 2 && T >= P[i + 1].t) i++;
        const a = P[i], b = P[i + 1], x = clamp01((T - a.t) / (b.t - a.t)), k = b.ease === 'drop' ? x * x : x * x * (3 - 2 * x), v = (n, j) => { const p = a[n] ? a[n][j] : 0, q0 = b[n] ? b[n][j] : 0; return p + (q0 - p) * k; }, M = m.opts.flip ? -1 : 1;
        m.part.hips.position.set(v('at', 0) * M, v('at', 1), v('at', 2)); m.part.hips.rotation.set(v('hips', 0), v('hips', 1) * M, v('hips', 2) * M);
        for (const n of ['chest', 'head']) m.part[n].rotation.set(v(n, 0), v(n, 1) * M, v(n, 2) * M);
        for (const n of ['arm', 'fore', 'thigh', 'shin']) for (const s of ['L', 'R']) { const f = n + (M > 0 ? s : s === 'L' ? 'R' : 'L'); m.part[n + s].rotation.set(v(f, 0), v(f, 1) * M, v(f, 2) * M); }
        m.part.gun.position.set(v('gun', 0) * M, v('gun', 1), v('gun', 2)); m.part.gun.rotation.set(v('gun', 3), v('gun', 4) * M, v('gun', 5) * M);
        // light knits it together, then takes it apart
        const gone = clamp01((T - FADE) / (END - FADE)), come = 1 - clamp01(T / 0.16); m.hullMat.uniforms.fade.value = Math.max(gone * 1.02, come); m.power = (T < 0.5 ? 1.3 : 0.35 + 0.65 * (Math.sin(T * 38) > 0 ? 1 : 0.2) * (1 - gone)) * (1 - gone); m.glowMat.color.setHex(m.color).multiplyScalar(m.power);
        for (const o of m.lights) o.visible = gone < 0.5 && come < 0.5;
        if (gone > 0 && m.shown()) for (m.puff += dt * (LOW ? 90 : 210) * Math.sin(gone * Math.PI); m.puff > 1; m.puff--) {
          const n = BONES[Math.floor(rand(BONES.length))], s = m.object3d.scale.x; t3.set(rand(-0.1, 0.1), n[0] === 'h' ? rand(0, 0.2) : n === 'chest' ? rand(0, 0.45) : rand(-0.4, 0), rand(-0.12, 0.1)); m.part[n].localToWorld(t3);
          dirV.set(rand(-0.12, 0.12), rand(0.25, 0.9), rand(-0.12, 0.12)).multiplyScalar(s); emit(t3, dirV, { life: rand(0.5, 1.1), s0: rand(0.006, 0.016) * s, s1: 0.001, c: rand() < 0.3 ? WHITE : rgb(m.color), cell: rand() < 0.5 ? DOT : GLOW, b: 1.1, drag: 0.6 });
        }
        if (T >= END) { m.object3d.removeFromParent(); m.dispose(); m.over = true; }
      },
    },
  };
  const BONES = ['hips', 'chest', 'chest', 'head', 'armL', 'armR', 'foreL', 'foreR', 'thighL', 'thighR', 'shinL', 'shinR'];
  // Poses over time in seconds. at is where the hips are; the rest are joint turns. Falls to the viewer's right.
  const FADE = 2.15, END = 3.1, HANG = { armL: [0.1, 0, -0.12], armR: [0.1, 0, 0.12] };
  const LYING = { at: [0.1, 0.17, 0], hips: [-0.12, 0.25, 1.5], chest: [-0.2, 0.15, 0.05], head: [-0.25, 0.1, 0.2], armL: [1.25, 0, 0.1], foreL: [0.55, 0, 0], armR: [0.5, 0, 0.12], foreR: [0.55, 0, 0], thighL: [0.55, 0, 0], shinL: [-1.2, 0, 0], thighR: [0.95, 0, -0.1], shinR: [-1.45, 0, 0], gun: [0.52, 0.03, -0.42, 0, 1.2, 1.5] };
  const FALL = [
    { t: 0, at: [0, 0.93, 0], armL: [0.95, 0, 0.35], foreL: [0.75, 0, 0], armR: [0.75, 0, -0.12], foreR: [0.95, 0, 0], thighL: [0.12, 0, -0.05], shinL: [-0.15, 0, 0], thighR: [-0.08, 0, 0.05], shinR: [-0.1, 0, 0], gun: [0.12, 1.26, -0.47, 0, 0, 0] },
    { t: 0.24, ...HANG, at: [0, 0.91, 0.1], hips: [0.08, 0.1, 0], chest: [0.34, 0.25, 0.08], head: [0.4, 0.2, 0], armL: [0.7, 0, -0.75], foreL: [0.5, 0, 0], armR: [0.45, 0, 0.85], foreR: [0.6, 0, 0], thighL: [0.35, 0, -0.05], shinL: [-0.5, 0, 0], thighR: [-0.2, 0, 0.05], shinR: [-0.2, 0, 0], gun: [0.3, 1.32, -0.5, 1.1, 0.4, 0.4] },
    { t: 0.6, ...HANG, at: [0, 0.74, 0.07], hips: [-0.1, 0.05, 0], chest: [-0.15, 0.1, 0], head: [-0.2, 0.1, 0], armL: [0.35, 0, -0.25], foreL: [0.4, 0, 0], armR: [0.3, 0, 0.3], foreR: [0.45, 0, 0], thighL: [0.72, 0, -0.06], shinL: [-1.2, 0, 0], thighR: [0.42, 0, 0.06], shinR: [-1.12, 0, 0], gun: [0.46, 0.55, -0.45, 2.6, 0.9, 1.1] },
    { t: 0.86, ease: 'drop', ...HANG, at: [0, 0.5, 0.04], hips: [-0.04, 0, 0], chest: [-0.42, 0.05, 0], head: [-0.5, 0, 0.05], foreL: [0.25, 0, 0], foreR: [0.25, 0, 0], thighL: [0.06, 0, -0.1], shinL: [-1.5, 0, 0], thighR: [0.02, 0, 0.1], shinR: [-1.48, 0, 0], gun: [0.5, 0.03, -0.42, 3.14, 1.1, 1.5] },
    { t: 1.22, ...HANG, at: [0.03, 0.51, 0.04], hips: [0, 0, 0.05], chest: [-0.2, 0.05, 0.1], head: [-0.3, 0, 0.25], foreL: [0.15, 0, 0], foreR: [0.15, 0, 0], thighL: [0.02, 0, -0.1], shinL: [-1.52, 0, 0], thighR: [0, 0, 0.1], shinR: [-1.5, 0, 0], gun: [0.52, 0.03, -0.42, 3.14, 1.2, 1.5] },
    { ...LYING, t: 1.68, ease: 'drop', gun: [0.52, 0.03, -0.42, 3.14, 1.2, 1.5] },
    { ...LYING, t: 1.8, at: [0.08, 0.21, 0], hips: [-0.12, 0.25, 1.42], head: [-0.2, 0.1, 0.05], gun: [0.52, 0.03, -0.42, 3.14, 1.2, 1.5] },
    { ...LYING, t: 1.95, ease: 'drop', gun: [0.52, 0.03, -0.42, 3.14, 1.2, 1.5] },
    { ...LYING, t: END + 1, gun: [0.52, 0.03, -0.42, 3.14, 1.2, 1.5] },
  ];

  /* ---------- human fighter: a made-up person in human.bin, set up by each player ---------- */
  // Origin at the feet, 1.8 m tall, faces -Z. Body from the Microsoft Rocketbox Avatar Library (MIT licence), falls from a physics simulation.
  const LOOKS = {
    skin: { fair: 0xe9bd9c, light: 0xd9a27c, tan: 0xbd8459, brown: 0x946548, deep: 0x6f432b, dark: 0x472a1d },
    hair: ['curtain', 'short', 'ponytail', 'shaved'],
    hairColor: { black: 0x17130f, brown: 0x3b2415, chestnut: 0x64381e, blond: 0xb08a50, red: 0x86381a, grey: 0x8c8a86 },
    beard: { none: 0, stubble: 0.52, short: 0.78, full: 0.92 },
    shirt: { navy: 0x141b30, black: 0x1c1d20, white: 0xb9b8b2, red: 0x9c2723, green: 0x2f5a3a, blue: 0x2b5fa8, yellow: 0xd0a02c, grey: 0x74777a },
  };
  const LOOK = { skin: 'brown', hair: 'curtain', hairColor: 'black', beard: 'stubble', shirt: 'navy' };
  let human = null, humanLoad = null;
  async function readHuman(url) {
    const r = await fetch(url); if (!r.ok) throw new Error(`human.bin: ${r.status}`);
    const buf = await r.arrayBuffer(), view = new DataView(buf); if (view.getUint32(0) !== 0x4c57484d) throw new Error('human.bin is not a fighter file');
    const n = view.getUint32(4, true), H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n))), at = (k, T) => new T(buf, 8 + n + H.arrays[k][0], H.arrays[k][1] / T.BYTES_PER_ELEMENT);
    const picture = async (k, srgb) => {
      const link = URL.createObjectURL(new Blob([at(k, Uint8Array)], { type: 'image/webp' })), im = new Image(); im.src = link;
      try { await im.decode(); } finally { URL.revokeObjectURL(link); }
      const t = new THREE.Texture(im); t.flipY = false; t.anisotropy = LOW ? 1 : 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
    };
    const [map, bumps, mask] = await Promise.all([picture('color', true), picture('normalMap'), picture('mask')]);
    const p = at('position', Uint16Array), P = new Uint16Array(H.verts * 4), occ = new Uint8Array(H.verts * 4);
    for (let i = 0; i < H.verts; i++) { P.set(p.subarray(i * 4, i * 4 + 3), i * 4); occ[i * 4] = p[i * 4 + 3] >> 8; }
    const attrs = { position: new THREE.BufferAttribute(P, 4, true), occ: new THREE.BufferAttribute(occ, 4, true), normal: new THREE.BufferAttribute(at('normal', Int8Array), 4, true), uv: new THREE.BufferAttribute(at('uv', Uint16Array), 2, true), skinIndex: new THREE.BufferAttribute(at('skinIndex', Uint8Array), 4), skinWeight: new THREE.BufferAttribute(at('skinWeight', Uint8Array), 4, true) };
    // one shape per hair style, sharing every corner
    const index = at('index', Uint16Array), geo = {};
    for (const style of LOOKS.hair) {
      const g = new THREE.BufferGeometry(), use = ['body', 'lashes', ...(style === 'shaved' ? [] : ['wisps']), ...(style === 'curtain' ? ['curtain'] : style === 'ponytail' ? ['tail'] : [])].map((k) => index.subarray(H.groups[k][0], H.groups[k][0] + H.groups[k][1]));
      const all = new Uint16Array(use.reduce((a, x) => a + x.length, 0)); let o = 0; for (const x of use) { all.set(x, o); o += x.length; }
      for (const k in attrs) g.setAttribute(k, attrs[k]); g.setIndex(new THREE.BufferAttribute(all, 1)); geo[style] = g;
    }
    return { H, geo, map, bumps, mask, clips: H.clips.map((frames, i) => ({ frames, q: at('q' + i, Int16Array), h: at('h' + i, Float32Array), g: at('g' + i, Float32Array) })) };
  }
  const humanVert = `
    #include <skinning_pars_vertex>
    uniform vec3 lo, size; attribute vec4 occ; varying vec2 vUv; varying vec3 vN, vP, vRest; varying float vO;
    void main() {
      vUv = uv; vO = occ.x; vRest = lo + position * size;
      #include <skinbase_vertex>
      mat4 m = skinWeight.x * boneMatX + skinWeight.y * boneMatY + skinWeight.z * boneMatZ + skinWeight.w * boneMatW; m = bindMatrixInverse * m * bindMatrix;
      vN = mat3(modelMatrix) * (mat3(m) * normal); vec4 w = modelMatrix * (m * vec4(vRest, 1.0)); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;
    }`;
  const humanFrag = `
    uniform sampler2D map, bumps, mask, detail; uniform vec3 tint, lamp, skinBody, skinHead, hairColor, shirt, fadeColor; uniform float beard, shaved, fade, flash;
    varying vec2 vUv; varying vec3 vN, vP, vRest; varying float vO;
    void main() {
      vec4 t = texture2D(map, vUv); vec2 at = vUv / vec2(1.0, 0.8); bool loose = vUv.y > 0.8, cards = loose && vUv.x > 0.25; if (loose && t.a < (cards ? 0.42 : 0.3)) discard;
      vec3 k = loose ? vec3(0.0, 0.0, 1.0) : texture2D(mask, at).rgb; float isHead = step(0.5, vUv.x), g = dot(t.rgb, vec3(0.33));
      vec3 skin = t.rgb * mix(skinBody, skinHead, isHead), c = mix(t.rgb, skin, k.r); float cloth = k.g * (1.0 - isHead), hair = k.b;
      c = mix(c, shirt * (0.35 + g * 2.3), cloth);
      float grain = texture2D(detail, vRest.xy * 34.0 + vRest.z * 21.0).r, stub = k.g * isHead * beard * step(0.001, beard);
      vec3 strand = hairColor * (0.3 + (cards ? 4.2 : loose ? 1.2 : 2.6) * g); if (!loose) c = mix(c, mix(strand, skinHead * vec3(0.5, 0.27, 0.16) * (0.3 + 0.26 * grain), shaved), hair);
      else c = cards ? strand : mix(t.rgb, hairColor, 0.5);
      c = mix(c, mix(c, hairColor * (0.55 + 0.9 * grain) + c * 0.1, 0.86), stub * smoothstep(0.92 - beard, 1.28 - beard, grain * 0.75 + 0.25 * beard + 0.12));
      vec3 n = normalize(vN), V = normalize(cameraPosition - vP); if (loose && dot(n, V) < 0.0) n = -n;
      #ifdef BUMP
        if (!loose) {
          vec3 dx = dFdx(vP), dy = dFdy(vP); vec2 ux = dFdx(vUv), uy = dFdy(vUv); vec3 a = cross(dy, n), b = cross(n, dx), T = a * ux.x + b * uy.x, B = a * ux.y + b * uy.y; float s = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-12));
          vec3 m = texture2D(bumps, at).xyz * 2.0 - 1.0; n = normalize(T * s * m.x - B * s * m.y * HAND + n * max(m.z, 0.25));
        }
      #endif
      float ao = mix(0.32, 1.0, vO), l = dot(n, lamp), skinny = k.r * (1.0 - stub), wrap = 0.18 + 0.2 * skinny;
      vec3 key = vec3(1.0, 0.96, 0.9) * mix(vec3(max(0.0, (l + wrap) / (1.0 + wrap))), vec3(max(0.0, (l + 0.42) / 1.42), max(0.0, (l + 0.2) / 1.2), max(0.0, (l + 0.14) / 1.14)), skinny);
      vec3 sky = mix(vec3(0.3, 0.27, 0.24), vec3(0.72, 0.76, 0.82), n.y * 0.5 + 0.5), E = sky * ao + key * 1.05 * mix(0.55, 1.0, vO);
      vec3 h = normalize(lamp + V); float nh = max(dot(n, h), 0.0), nv = max(dot(n, V), 0.0), rim = pow(1.0 - nv, 4.0);
      float shine = skinny * (0.10 * pow(nh, 22.0) + 0.05 * pow(nh, 70.0)) * step(0.0, l + 0.2) + cloth * rim * 0.05 + hair * (1.0 - shaved) * 0.16 * pow(max(0.0, 1.0 - abs(dot(normalize(vec3(0.0, 1.0, 0.0) - n * n.y + 1e-4), h))), 5.0) * g * 1.8;
      vec3 col = c * E + shine * key + rim * 0.05 * sky * ao;
      col = col * tint + flash * vec3(0.8);
      if (fade > 0.0) { float q = texture2D(detail, vRest.xy * 2.1 + vRest.z).b * 0.6 + texture2D(detail, vRest.zy * 9.0).r * 0.4, e = q - fade * 1.15 + 0.08; if (e < 0.0) discard; col += fadeColor * 2.4 * smoothstep(0.07, 0.0, e); }
      gl_FragColor = vec4(col, 1.0);
      #include <colorspace_fragment>
    }`;
  const pickLook = (table, v, or) => (typeof v === 'number' ? v : table[v] ?? table[or]);
  class Human {
    constructor({ look, color = C.striker, flip = false, clip = 0, armed = true } = {}) {
      const { H, geo, map, bumps, mask } = human; this.kind = 'human'; this.type = 'human'; this.radius = 0.9; this.color = color; this.clip = human.clips[clip % human.clips.length]; this.time = 0; this.playing = false; this.breath = rand(9); this.flash = 0; this.gone = 0; this.come = 0; this.leaving = -1; this.puff = 0;
      this.object3d = new THREE.Group(); this.object3d.name = 'lw-human'; this.rig = new THREE.Group(); this.rig.scale.x = flip ? -1 : 1; this.object3d.add(this.rig);
      this.bones = H.bones.map((n, i) => { const b = new THREE.Bone(), p = H.parent[i], r = H.rest[i]; b.name = n; b.position.set(...(p < 0 ? r : r.map((x, k) => x - H.rest[p][k]))); return b; }); this.bones.forEach((b, i) => { if (H.parent[i] >= 0) this.bones[H.parent[i]].add(b); });
      this.bone = Object.fromEntries(this.bones.map((b) => [b.name, b])); this.lid = this.bone.lidL.position.clone();
      this.mat = new THREE.ShaderMaterial({ uniforms: { map: { value: map }, bumps: { value: bumps }, mask: { value: mask }, detail: shared.detail, lamp: shared.lamp, lo: { value: new V3(...H.lo) }, size: { value: new V3(...H.size) }, tint: { value: new THREE.Color(1, 1, 1) }, skinBody: { value: new V3() }, skinHead: { value: new V3() }, hairColor: { value: new THREE.Color() }, shirt: { value: new THREE.Color() }, beard: { value: 0 }, shaved: { value: 0 }, fade: { value: 0 }, flash: { value: 0 }, fadeColor: { value: new THREE.Color(color) } }, vertexShader: humanVert, fragmentShader: humanFrag, side: THREE.DoubleSide, defines: { HAND: flip ? '-1.0' : '1.0', ...(LOW ? {} : { BUMP: '' }) } });
      this.mesh = new THREE.SkinnedMesh(geo.short, this.mat); this.mesh.frustumCulled = false; this.rig.add(this.bones[0], this.mesh);
      this.skeleton = new THREE.Skeleton(this.bones, H.rest.map((r) => new THREE.Matrix4().makeTranslation(-r[0], -r[1], -r[2]))); this.mesh.bind(this.skeleton, new THREE.Matrix4());
      if (armed) { this.gun = new Model('blaster', 'deagle', BLASTERS.deagle); this.rig.add(this.gun.object3d); }
      this.setLook(look); this.pose(0); live.add(this);
    }
    // { skin, hair, hairColor, beard, shirt }: names from vis.looks, or colours as numbers. Leave out what should not change.
    setLook(o = {}) {
      const L = (this.look = { ...LOOK, ...this.look, ...o }), u = this.mat.uniforms, c = new THREE.Color();
      c.setHex(pickLook(LOOKS.skin, L.skin, LOOK.skin)); u.skinBody.value.set(c.r / 0.62, c.g / 0.342, c.b / 0.211); u.skinHead.value.set(c.r / 0.554, c.g / 0.289, c.b / 0.162);
      u.hairColor.value.setHex(pickLook(LOOKS.hairColor, L.hairColor, LOOK.hairColor)); u.shirt.value.setHex(pickLook(LOOKS.shirt, L.shirt, LOOK.shirt)); u.beard.value = pickLook(LOOKS.beard, L.beard, LOOK.beard);
      const style = LOOKS.hair.includes(L.hair) ? L.hair : LOOK.hair; u.shaved.value = style === 'shaved' ? 1 : 0; this.mesh.geometry = human.geo[style];
    }
    fall() { this.time = 0; this.playing = true; }
    leave() { if (this.leaving < 0) this.leaving = 0; }
    pose(t) {
      const { frames, q: Q, h, g } = this.clip, f = Math.min(frames - 1.001, Math.max(0, t * 30)), i = Math.floor(f), k = f - i, n = this.bones.length;
      for (let b = 0; b < n; b++) { const a = (i * n + b) * 4, c = a + n * 4; q0.set(Q[a + 1], Q[a + 2], Q[a + 3], Q[a]).normalize(); q1.set(Q[c + 1], Q[c + 2], Q[c + 3], Q[c]).normalize(); this.bones[b].quaternion.slerpQuaternions(q0, q1, k); }
      const mix = (A, s, j) => A[i * s + j] * (1 - k) + A[(i + 1) * s + j] * k; this.bones[0].position.set(mix(h, 3, 0), mix(h, 3, 1), mix(h, 3, 2));
      if (this.gun) { const o = this.gun.object3d; o.position.set(mix(g, 7, 0), mix(g, 7, 1), mix(g, 7, 2)); q0.set(g[i * 7 + 4], g[i * 7 + 5], g[i * 7 + 6], g[i * 7 + 3]); q1.set(g[i * 7 + 11], g[i * 7 + 12], g[i * 7 + 13], g[i * 7 + 10]); o.quaternion.slerpQuaternions(q0, q1, k); }
      const shut = this.playing ? clamp01((t - 0.85) / 0.35) : Math.max(0, 1 - Math.abs((this.breath % 3.7) - 0.1) / 0.08); for (const s of ['lidL', 'lidR']) { const b = this.bone[s]; b.position.y = this.lid.y - 0.0018 - 0.0095 * shut; b.position.z = this.lid.z - 0.0015 * shut; }
      this.bone.jaw.rotation.x = this.playing ? 0.1 * clamp01((t - 0.2) / 0.5) : 0;
    }
    step(dt) {
      this.breath += dt; this.flash *= Math.exp(-11 * dt); this.come = Math.min(1, this.come + dt / 0.16); if (this.playing) this.time += dt; this.pose(this.time);
      if (!this.playing) { const b = Math.sin(this.breath * 1.7); q0.setFromAxisAngle(t3.set(1, 0, 0), b * 0.012); this.bone.chest.quaternion.multiply(q0); this.bone.head.quaternion.multiply(q0.invert()); }
      if (this.leaving >= 0) { this.leaving += dt; this.gone = clamp01(this.leaving / 0.95); }
      const u = this.mat.uniforms, f = Math.max(this.gone * 1.02, this.fresh ? 1 - this.come : 0); u.fade.value = f; u.flash.value = this.flash; u.tint.value.copy(room); if (this.gun) this.gun.object3d.visible = f < 0.55;
      if (this.gone > 0 && this.shown()) { this.object3d.updateWorldMatrix(true, true); for (this.puff += dt * (LOW ? 90 : 210) * Math.sin(this.gone * Math.PI); this.puff > 1; this.puff--) {
        const b = this.bones[Math.floor(rand(this.bones.length))], s = this.object3d.scale.x; b.getWorldPosition(t3); t3.x += rand(-0.09, 0.09) * s; t3.y += rand(0, 0.08) * s; t3.z += rand(-0.09, 0.09) * s;
        dirV.set(rand(-0.12, 0.12), rand(0.25, 0.9), rand(-0.12, 0.12)).multiplyScalar(s); emit(t3, dirV, { life: rand(0.5, 1.1), s0: rand(0.006, 0.016) * s, s1: 0.001, c: rand() < 0.3 ? WHITE : rgb(this.color), cell: rand() < 0.5 ? DOT : GLOW, b: 1.1, drag: 0.6 });
      } }
      if (this.badge) { this.over(this.badge.position); const w = 1 - this.gone; this.badge.material.opacity = w * (this.playing ? clamp01((this.time - 1) / 0.35) : 1); }
      if (this.playing && !this.stay && this.time > FADE && this.fresh) this.leave();
      if (this.gone >= 1) { this.object3d.removeFromParent(); this.dispose(); }
    }
    // Where a name or picture belongs: above the head while standing, above the middle of the body once down. In this model's own space.
    over(out = new V3()) { const h = this.bones[0].position, down = this.playing ? clamp01((this.time - 0.5) / 0.7) : 0, x = h.x * this.rig.scale.x; return out.set(x * (1 + 0.6 * down), 2.12 - 1.32 * down * down * (3 - 2 * down), h.z * 0.6); }
    // A round picture with a name under it. image is an <img>, <canvas> or ImageBitmap and is drawn as it is. Without one, a plain outline of a person.
    setBadge(o) {
      if (this.badge) { this.badge.removeFromParent(); this.badge.material.map.dispose(); this.badge.material.dispose(); this.badge = null; } if (!o) return;
      const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = 320; c.height = 384; x.save(); x.beginPath(); x.arc(160, 148, 128, 0, TAU); x.fillStyle = '#39443f'; x.fill(); x.clip();
      if (o.image) { const w = o.image.naturalWidth || o.image.width, h = o.image.naturalHeight || o.image.height, s = 256 / Math.min(w, h); x.drawImage(o.image, 160 - w * s / 2, 148 - h * s / 2, w * s, h * s); }
      else { x.fillStyle = '#93a19a'; x.beginPath(); x.arc(160, 122, 48, 0, TAU); x.fill(); x.beginPath(); x.ellipse(160, 268, 92, 82, 0, 0, TAU); x.fill(); }
      x.restore(); x.lineWidth = 10; x.strokeStyle = '#f4f6f2'; x.beginPath(); x.arc(160, 148, 128, 0, TAU); x.stroke();
      const name = [...String(o.name || 'Player')].slice(0, 14).join(''); let s = 50; do x.font = `700 ${s}px system-ui, sans-serif`; while (x.measureText(name).width > 270 && --s > 20); const w = x.measureText(name).width + 44;
      x.fillStyle = 'rgba(12,16,15,.86)'; x.beginPath(); x.roundRect(160 - w / 2, 300, w, 72, 36); x.fill(); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(name, 160, 338);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; this.badge = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false, toneMapped: false })); this.badge.scale.set(0.35, 0.42, 1); this.badge.renderOrder = 12; this.object3d.add(this.badge); this.over(this.badge.position);
    }
    shadow() {
      this.object3d.updateWorldMatrix(true, true); this.object3d.getWorldPosition(t4); const s = this.object3d.scale.x, y = t4.y, a = 1 - this.gone;
      for (const n of ['hips', 'chest', 'head', 'shinL', 'shinR', 'footL', 'footR', 'foreL', 'foreR']) { const o = this.bone[n].getWorldPosition(t3), up = Math.max(0, o.y - y) / s, r = (n === 'hips' || n === 'chest' ? 0.3 : 0.17) * s * (1 + up * 0.5); shade(o.x, y + 0.012, o.z, r, r, 0.42 * a / (1 + up * 3.2)); }
    }
    shown() { return Model.prototype.shown.call(this); }
    dispose() { if (!live.delete(this)) return; this.over_ = true; this.setBadge(null); this.gun?.dispose(); this.mat.dispose(); this.skeleton.dispose(); }
  }
  const q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion();

  // The same finish for other people's shapes. pieces: [{ geometry, color, kind, rough, metal, position, rotation, scale, light }].
  // kind is 'paint', 'metal', 'polymer', 'wood' or 'polished'. Leave kind out and a colour from vis.colors brings its own.
  const KINDS = { paint: [PAINT, 0.5, 0], metal: [METAL, 0.36, 1], polymer: [POLYMER, 0.65, 0], wood: [WOOD, 0.42, 0], polished: [POLISHED, 0.16, 1] };
  function assemble(pieces, { tile = 4, wear = 1, color } = {}) {
    const k = new Kit();
    for (const p of pieces) {
      const b = KINDS[p.kind] || SURF.get(p.color) || KINDS.paint;
      k.add(p.geometry, p.color, { p: p.position, r: p.rotation, s: p.scale, glow: !!p.light, surf: [b[0], p.rough ?? b[1], p.metal ?? b[2]] });
    }
    const def = { color: color ?? C.pulse, radius: 1, tile, wear }, parts = { body: { geo: k.done() } }, m = new Model('built', 'custom', def, { ready: { parts, vol: bakeVolume(parts) } }), free = m.dispose.bind(m);
    m.dispose = () => { free(); m.opts.ready.vol?.tex.dispose(); parts.body.geo.hull?.dispose(); parts.body.geo.glow?.dispose(); };
    return m;
  }
  const maker = (kind, table) => (type, o) => { if (!table[type]) throw new Error(`Lightwars visuals: no ${kind} called "${type}". Try: ${Object.keys(table).join(', ')}`); return new Model(kind, type, table[type], o); };

  return {
    version: 15, finishes: FINISHES.map(({ id, name, swatch }) => ({ id, name, swatch })), partNames: PART_NAMES, colors: C, fx, setRoomLight, setRoomImage,
    // The human fighter. Load once, early (about 500 kB). Resolves true when it is ready; until then fx.fallen uses the armoured figure.
    loadHuman(url = new URL('human.bin', HERE).href) { return (humanLoad ||= readHuman(url).then((h) => { human = h; return true; }).catch((e) => { console.warn('Lightwars visuals: no human fighter.', e); humanLoad = null; return false; })); },
    // Gloved hands on the guns in view. Loaded by itself with the first gun that hangs on the camera; without the file the guns float as before.
    loadHands, get _hands() { return { geo: hands, mat: handMat }; },
    // When each sound of a reload belongs, 0 to 1: [[at, name]]. left as in setReload. gun.onCue = (name) => ... is called at the same moments.
    reloadCues(type, left = 0) { const R = RELOADS[type]; return R ? cuesOf(R, left).map((c) => [...c]) : []; },
    // A standing fighter for a set-up screen: { object3d, setLook(look), setBadge({ name, image }), fall(), leave(), dispose() }. null until loadHuman() is done.
    human(o) { return human ? new Human(o) : null; },
    looks: LOOKS,
    // Height of the real floor, for soft shadows under drones and bosses. null turns them off.
    setTurn, // friend matches: the inverse of the phone's turn, every frame before update
    setFloor(y) { floorY = Number.isFinite(y) ? y : null; },
    types: { drone: Object.keys(DRONES), boss: Object.keys(BOSSES), blaster: Object.keys(BLASTERS), projectile: Object.keys(PROJECTILES), melee: Object.keys(MELEE), prop: Object.keys(PROPS) },
    drone: maker('drone', DRONES), boss: maker('boss', BOSSES), blaster: maker('blaster', BLASTERS), projectile: maker('projectile', PROJECTILES), melee: maker('melee', MELEE), prop: maker('prop', PROPS), build: assemble,
    // Build every model now, so nothing hitches when it first appears mid-fight.
    preload() { for (const [k, t] of [['drone', DRONES], ['boss', BOSSES], ['blaster', BLASTERS], ['projectile', PROJECTILES], ['melee', MELEE], ['prop', PROPS], ['fighter', FIGHTERS]]) for (const [n, d] of Object.entries(t)) if (!cache.has(k + n)) build(k + n, d); },
    update(dt) {
      dt = Math.min(dt, 0.05); q = 0; roomEased.lerp(roomTo, 1 - Math.exp(-6 * dt)); room.setRGB(roomEased.r + glare * 0.6, roomEased.g + glare * 0.33, roomEased.b + glare * 0.12); debris.material.color.copy(room);
      for (const m of live) { // shadows first, so everything else draws over them
        if (m.kind === 'human') { if (m.shown()) m.shadow(); continue; }
        const fallen = m.kind === 'fighter'; if (!fallen && (floorY === null || turned || (m.kind !== 'drone' && m.kind !== 'boss'))) continue; if (!m.shown()) continue;
        m.object3d.getWorldPosition(t3); const s = m.object3d.scale.x;
        if (fallen) { const h = m.part.hips.position, low = clamp01((0.93 - h.y) / 0.76), u = m.hullMat.uniforms.fade.value; shade(t3.x + h.x * s * 1.6, t3.y + 0.012, t3.z, (0.42 + low * 0.55) * s, 0.34 * s, 0.6 * (1 - u)); continue; }
        const up = Math.max(0, t3.y - floorY), r = m.radius * s; shade(t3.x, floorY + 0.01, t3.z, r * (1.1 + up * 0.35), r * (1.1 + up * 0.35), 0.5 / (1 + up * 0.7));
      }
      updateFx(dt); updateDown(dt); feelTurn(dt);
      handMat.color.copy(room); for (const m of live) { if (!m.stepped) m.step(dt); m.stepped = false; }
      flushFx();
    },
    dispose() {
      for (const m of [...live]) { m.object3d.removeFromParent(); m.dispose(); }
      for (const s of cache.values()) { s.vol?.tex.dispose(); for (const p of Object.values(s.parts)) { p.geo.hull?.dispose(); p.geo.glow?.dispose(); } }
      if (human) { for (const g of Object.values(human.geo)) g.dispose(); human.map.dispose(); human.bumps.dispose(); human.mask.dispose(); human = null; }
      if (hands) for (const g of Object.values(hands)) g.dispose(); handMat.dispose();
      for (const s of partCache.values()) { s.vol?.tex.dispose(); s.geo.hull?.dispose(); s.geo.glow?.dispose(); } partCache.clear(); cache.clear(); trails.length = 0; sights.length = 0; qMesh.removeFromParent(); debris.removeFromParent(); casings.removeFromParent(); caseGeo.dispose(); casings.material.dispose(); casings.dispose(); qGeo.dispose(); qMat.dispose(); puffMesh.removeFromParent(); puffGeo.dispose(); puffMat.dispose(); puffTex.dispose(); chunkGeo.dispose(); debris.material.dispose(); debris.dispose(); atlas.dispose(); detail.dispose(); roomTex.dispose(); noVol.dispose(); stains.clear();
    },
  };
}
window.LWVisuals = { createVisuals };
})();
