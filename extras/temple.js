// A small three-roofed temple in the style of the Kathmandu valley, for Defend the temple.
// It is made up, not a copy of a real one, and shows no god. It is never destroyed: its lamps go out instead.

/** Turns a finished group into one mesh per material, so a phone draws about a dozen things instead of hundreds. */
function join(THREE, g) {
  g.updateMatrixWorld(true);
  const sets = new Map(), out = new THREE.Group(), n = new THREE.Matrix3(), v = new THREE.Vector3();
  g.traverse((m) => {
    if (!m.isMesh) return;
    const s = sets.get(m.material) || { p: [], n: [], u: [] }; sets.set(m.material, s);
    const a = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry; n.getNormalMatrix(m.matrixWorld);
    const { position: p, normal: q, uv } = a.attributes;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); s.p.push(v.x, v.y, v.z);
      v.fromBufferAttribute(q, i).applyMatrix3(n).normalize(); s.n.push(v.x, v.y, v.z);
      s.u.push(uv.getX(i), uv.getY(i));
    }
    if (a !== m.geometry) a.dispose(); m.geometry.dispose();
  });
  for (const [mat, s] of sets) {
    const geo = new THREE.BufferGeometry();
    for (const [k, list, size] of [['position', s.p, 3], ['normal', s.n, 3], ['uv', s.u, 2]]) geo.setAttribute(k, new THREE.Float32BufferAttribute(list, size));
    out.add(new THREE.Mesh(geo, mat));
  }
  return out;
}

export function createTemple(THREE, diyo) {
  const g = new THREE.Group(), textures = [];
  const picture = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; textures.push(t); return t; };
  const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.85, ...o }), mesh = (geo, mat, x = 0, y = 0, z = 0, to = g) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); to.add(m); return m; };
  const bricks = picture(256, 256, (x) => { x.fillStyle = '#6d4a3a'; x.fillRect(0, 0, 256, 256); for (let r = 0; r < 16; r++) for (let c = -1; c < 7; c++) { const v = Math.random() * 30; x.fillStyle = `rgb(${142 + v},${58 + v * 0.6},${42 + v * 0.4})`; x.fillRect(c * 42 + (r % 2) * 21, r * 16, 39, 13.5); } });
  const tiles = picture(256, 256, (x) => { x.fillStyle = '#5b2f22'; x.fillRect(0, 0, 256, 256); for (let r = 0; r < 12; r++) for (let c = 0; c < 16; c++) { const v = Math.random() * 28, q = x.createLinearGradient(c * 16, 0, c * 16 + 16, 0); q.addColorStop(0, `rgb(${120 + v},${58 + v * 0.6},${40 + v * 0.5})`); q.addColorStop(0.5, `rgb(${176 + v},${92 + v * 0.6},${62 + v * 0.5})`); q.addColorStop(1, `rgb(${104 + v},${48 + v * 0.6},${34 + v * 0.5})`); x.fillStyle = q; x.beginPath(); x.rect(c * 16 + 0.5, r * 21.3, 15, 13); x.arc(c * 16 + 8, r * 21.3 + 13, 7.5, 0, 7); x.fill(); } });
  const wall = std({ map: bricks }), wood = std({ color: '#4a2a18', roughness: 0.7 }), dark = std({ color: '#2a170e' }), tile = std({ map: tiles, side: THREE.DoubleSide }), edge = std({ color: '#b59c86' }), stone = std({ color: '#a99482' });
  const gold = std({ color: '#e6ad3c', roughness: 0.28, metalness: 0.55, emissive: '#5a3a08', emissiveIntensity: 0.55 }), red = std({ color: '#c3272b', side: THREE.DoubleSide }), yellow = std({ color: '#e8b53a', side: THREE.DoubleSide });
  /** A brick box whose bricks keep one size, whatever the size of the box. */
  const brick = (w, h, y) => { const geo = new THREE.BoxGeometry(w, h, w), uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w * 1.6, uv.getY(i) * h * 2.4); mesh(geo, wall, 0, y, 0); };

  for (let i = 0; i < 4; i++) { const w = 2.1 - i * 0.26; brick(w, 0.13, 0.065 + i * 0.13); mesh(new THREE.BoxGeometry(w + 0.05, 0.028, w + 0.05), edge, 0, 0.13 + i * 0.13, 0); }
  for (let i = 0; i < 4; i++) mesh(new THREE.BoxGeometry(0.46, 0.13 * (i + 1), 0.13), stone, 0, 0.065 * (i + 1), 1.19 - i * 0.13);
  /** A roof with corners that turn up, its cloth border, bells and struts. */
  const roof = (w, h, y, top) => {
    const n = 10, pos = [], uv = [], idx = [];
    for (let s = 0; s < 4; s++) { const a = s * Math.PI / 2, c = Math.cos(a), d = Math.sin(a), base = pos.length / 3; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const v = j / n, u = i / n * 2 - 1, half = top + (w - top) * v, x = u * half, z = half, yy = h * (1 - v) ** 1.18 + 0.075 * w * Math.abs(u) ** 5 * v ** 3; pos.push(x * c + z * d, yy, -x * d + z * c); uv.push(u * half * 2.4, -v * h * 4.4); if (i < n && j < n) { const k = base + j * (n + 1) + i; idx.push(k, k + n + 1, k + 1, k + 1, k + n + 1, k + n + 2); } } }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
    mesh(geo, tile, 0, y, 0); mesh(new THREE.BoxGeometry(w * 1.94, 0.035, w * 1.94), wood, 0, y - 0.005, 0);
    for (let s = 0; s < 4; s++) {
      const p = new THREE.Group(); p.rotation.y = s * Math.PI / 2; p.position.y = y; g.add(p);
      mesh(new THREE.PlaneGeometry(w * 1.96, 0.085), red, 0, -0.055, w * 0.985, p); mesh(new THREE.PlaneGeometry(w * 1.96, 0.02), yellow, 0, -0.1, w * 0.987, p);
      for (let i = -3; i <= 3; i++) mesh(new THREE.ConeGeometry(0.017, 0.045, 7), gold, i / 3 * w * 0.9, -0.135, w * 0.985, p);
      for (const i of [-0.75, -0.25, 0.25, 0.75]) mesh(new THREE.BoxGeometry(0.035, 0.42 * w, 0.035), wood, i * top * 1.5, -0.15 * w, top + (w - top) * 0.36, p).rotation.x = 0.85;
    }
  };
  const tier = (w, h, y) => brick(w * 2, h, y + h / 2);
  tier(0.4, 0.62, 0.52); roof(0.86, 0.34, 1.1, 0.34); tier(0.29, 0.34, 1.36); roof(0.62, 0.27, 1.66, 0.23); tier(0.19, 0.26, 1.88); roof(0.41, 0.3, 2.1, 0.03);
  for (let s = 0; s < 4; s++) { // doors and windows
    const p = new THREE.Group(); p.rotation.y = s * Math.PI / 2; g.add(p); const add = (w, h, x, y, z, m) => mesh(new THREE.BoxGeometry(w, h, 0.03), m, x, y, z, p);
    add(0.34, 0.5, 0, 0.78, 0.405, wood); add(0.24, 0.42, 0, 0.75, 0.414, dark); add(0.44, 0.05, 0, 1.0, 0.41, wood); add(0.025, 0.42, 0, 0.75, 0.42, gold); for (const x of [-0.29, 0.29]) { add(0.13, 0.24, x, 0.82, 0.405, wood); add(0.08, 0.17, x, 0.82, 0.413, dark); }
    add(0.24, 0.2, 0, 1.53, 0.293, wood); add(0.16, 0.12, 0, 1.53, 0.301, dark); add(0.14, 0.13, 0, 2.0, 0.193, wood);
  }
  mesh(new THREE.CylinderGeometry(0.05, 0.075, 0.07, 14), gold, 0, 2.42, 0); mesh(new THREE.SphereGeometry(0.06, 16, 12), gold, 0, 2.49, 0); mesh(new THREE.ConeGeometry(0.035, 0.2, 12), gold, 0, 2.62, 0);

  const root = join(THREE, g), glowTex = picture(64, 64, (x) => { const f = x.createRadialGradient(32, 32, 0, 32, 32, 32); f.addColorStop(0, '#fff'); f.addColorStop(1, '#fff0'); x.fillStyle = f; x.fillRect(0, 0, 64, 64); });
  // the soft shadow and the ring that tie it to the real floor
  const flat = (geo, o, y) => { const m = mesh(geo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, ...o }), 0, y, 0, root); m.rotation.x = -Math.PI / 2; return m; };
  flat(new THREE.PlaneGeometry(4.2, 4.2), { map: glowTex, color: 0x000000, opacity: 0.55 }, 0.004);
  const ring = flat(new THREE.RingGeometry(1.75, 1.82, 64), { color: '#ffc35a', opacity: 0.6 }, 0.012);
  // five oil lamps on the steps are the temple's life
  const lamps = [[-0.42, 0.86], [0.42, 0.86], [-0.72, 0.98], [0.72, 0.98], [0, 1.36]].map(([x, z]) => {
    const d = diyo(), o = new THREE.Group(); d.o.rotation.set(0, 0, 0); d.o.scale.setScalar(0.62); o.add(d.o); o.position.set(x, x ? 0.19 : 0.06, z); root.add(o);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#ff9a3a', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); glow.scale.setScalar(0.5); glow.position.set(0, 0.12, 0.1); o.add(glow);
    return { d, glow, flame: d.o.children[0].children[3], on: true };
  });
  let t = 0;
  return {
    o: root,
    light(n) { lamps.forEach((l, i) => { l.on = l.flame.visible = l.glow.visible = i < n; }); },
    tick(dt) { t += dt; lamps.forEach((l, i) => { if (l.on) { l.d.tick(t); l.glow.material.opacity = 0.55 + Math.sin(t * 11 + i * 2) * 0.12; } }); ring.material.opacity = 0.45 + Math.sin(t * 2) * 0.2; },
    free() { for (const l of lamps) l.d.free(); root.traverse((m) => { m.geometry?.dispose(); m.material?.dispose?.(); }); for (const x of textures) x.dispose(); },
  };
}
