// Festival events: Dashain kites, Tihar oil lamps, a winter Yeti. Models are made in code.
// Dashain and Tihar follow the lunar calendar, so their dates are listed by year. Add new years here.
// 2027: Ghatasthapana 30 Sep to Kojagrat Purnima 14 Oct, and Kaag Tihar 27 Oct to Bhai Tika 31 Oct.
export const DATES = { dashain: [['2027-09-30', '2027-10-14']], tihar: [['2027-10-27', '2027-10-31']] };
export const EVENTS = {
  dashain: { name: 'Dashain kites', about: 'Kites fly over your Solo game. Shoot one to cut its string: changa chet!' },
  tihar: { name: 'Tihar lights', about: 'Loot comes as diyo, the oil lamps of Tihar.' },
  yeti: { name: 'Winter Yeti', about: 'The Yeti takes the place of every boss, alone or with friends.' },
};
export function inSeason(d = new Date()) {
  const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  for (const id in DATES) if (DATES[id].some(([a, b]) => key >= a && key <= b)) return id;
  return /-(12|01|02)-/.test(key) ? 'yeti' : null;
}

export function createEvents(THREE, { store, scene, on = () => true }) {
  const V3 = THREE.Vector3, order = ['auto', 'dashain', 'tihar', 'yeti', 'off'];
  let pick = order.includes(store.get('lw-event')) ? store.get('lw-event') : 'auto';
  const now = () => (pick === 'off' || !on() ? null : pick === 'auto' ? inSeason() : pick);
  const rnd = (a, b) => a + Math.random() * (b - a);
  const paint = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...o });

  // ---- Dashain: a paper kite with a bridle, a cross of sticks and a tail ----
  const PAPERS = [['#e2263c', '#ffd23f'], ['#1f7ae0', '#ffffff'], ['#18a558', '#ffd23f'], ['#8d3bd1', '#ff8a3c'], ['#ff6a1f', '#ffffff']];
  function paper(i) {
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), [a, b] = PAPERS[i];
    x.fillStyle = a; x.fillRect(0, 0, 128, 128); x.fillStyle = b; x.fillRect(0, 0, 64, 64); x.fillRect(64, 64, 64, 64);
    x.fillStyle = a; x.beginPath(); x.arc(64, 64, 26, 0, 7); x.fill(); x.fillStyle = b; x.beginPath(); x.arc(64, 64, 15, 0, 7); x.fill();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  function kite() {
    const g = new THREE.Group(), body = new THREE.Group(), i = Math.floor(rnd(0, PAPERS.length)), map = paper(i), s = 0.55;
    // Slightly bowed, so it catches the light like paper under tension
    const geo = new THREE.PlaneGeometry(1, 1, 8, 8), p = geo.attributes.position; for (let k = 0; k < p.count; k++) p.setZ(k, -0.22 * Math.abs(p.getX(k) + p.getY(k)) ** 2); geo.rotateZ(Math.PI / 4); geo.computeVertexNormals();
    const sheet = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide, roughness: 0.9, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.25 }));
    const stick = paint(0x8a6536), a = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1.41, 6), stick), b = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.008, 6, 24, 1.62), stick);
    a.position.z = -0.02; b.rotation.z = Math.PI / 2 - 0.81; b.position.y = -0.72;
    const tail = []; for (let k = 0; k < 9; k++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.13), new THREE.MeshStandardMaterial({ color: PAPERS[i][k % 2], side: THREE.DoubleSide, roughness: 0.9 })); body.add(m); tail.push(m); }
    body.add(sheet, a, b); body.scale.setScalar(s * 1.5); g.add(body);
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 13 }, () => new V3())), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 })); line.frustumCulled = false;
    scene.add(g, line);
    const az = rnd(-Math.PI, Math.PI), up = rnd(0.42, 0.72), far = rnd(8, 11), k = { o: g, kind: 'kite', life: 26, r: 0.62, t: rnd(0, 9), cut: 0 };
    const hand = new V3(Math.sin(az + 0.5) * 16, -1.4, -Math.cos(az + 0.5) * 16), at = new V3(), drop = new V3();
    k.tick = (dt) => {
      k.t += dt; k.life -= dt;
      if (k.cut) { // the string is gone: it tumbles away down the wind
        k.cut += dt; drop.y -= dt * 0.9; at.addScaledVector(drop, dt); at.x += Math.sin(k.t * 3) * dt * 1.2; at.z -= dt * 1.4; body.rotation.set(Math.sin(k.t * 4) * 0.9, k.t * 2.4, Math.sin(k.t * 3) * 0.8); if (k.cut > 2.6) k.life = 0;
      } else {
        const a2 = az + Math.sin(k.t * 0.5) * 0.28, e = up + Math.sin(k.t * 0.9) * 0.09; at.set(Math.sin(a2) * Math.cos(e) * far, Math.sin(e) * far, -Math.cos(a2) * Math.cos(e) * far);
        body.rotation.set(-0.25, 0, Math.sin(k.t * 1.4) * 0.25);
      }
      g.position.copy(at); g.lookAt(0, 0, 0); if (!k.cut) body.rotation.z += 0;
      tail.forEach((m, n) => { m.position.set(Math.sin(k.t * 5 - n * 0.7) * 0.05 * n, -0.76 - n * 0.14, -0.02); m.rotation.y = Math.sin(k.t * 6 - n) * 0.9; });
      const pos = line.geometry.attributes.position; for (let n = 0; n < 13; n++) { const f = n / 12; pos.setXYZ(n, at.x + (hand.x - at.x) * f, at.y + (hand.y - at.y) * f - Math.sin(Math.PI * f) * 1.1, at.z + (hand.z - at.z) * f); } pos.needsUpdate = true; line.material.opacity = k.cut ? Math.max(0, 0.55 - k.cut) : 0.55;
      return k.life > 0;
    };
    k.free = () => { scene.remove(g, line); map.dispose(); line.geometry.dispose(); line.material.dispose(); g.traverse((m) => { m.geometry?.dispose(); m.material?.dispose?.(); }); };
    k.tick(0);
    return k;
  }

  // ---- Tihar: a diyo, a small clay oil lamp, with marigolds around it ----
  function diyo() {
    const g = new THREE.Group(), clay = paint(0xa9512c, { roughness: 0.95 });
    const bowl = new THREE.Mesh(new THREE.LatheGeometry([[0, -0.085], [0.07, -0.085], [0.125, -0.05], [0.165, 0.01], [0.172, 0.03], [0.155, 0.03], [0.115, -0.02], [0, -0.045]].map(([x, y]) => new THREE.Vector2(x, y)), 32), clay);
    { const p = bowl.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); if (z > 0.06 && Math.abs(x) < 0.09) p.setZ(i, z * (1 + 0.38 * (1 - Math.abs(x) / 0.09))); } bowl.geometry.computeVertexNormals(); } // the lip that holds the wick
    const oil = new THREE.Mesh(new THREE.CircleGeometry(0.142, 28), paint(0xd9952b, { roughness: 0.15, metalness: 0.1 })); oil.rotation.x = -Math.PI / 2; oil.position.y = 0.012;
    const wick = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.011, 0.09, 8), paint(0xefe3c8)); wick.position.set(0, 0.03, 0.175); wick.rotation.x = 0.7;
    const fire = (r, h, color, o) => { const pts = [[0, 0], [0.55, 0.12], [1, 0.32], [0.8, 0.55], [0.4, 0.8], [0, 1]].map(([x, y]) => new THREE.Vector2(x * r, y * h)); return new THREE.Mesh(new THREE.LatheGeometry(new THREE.SplineCurve(pts).getPoints(16).map((q) => new THREE.Vector2(Math.max(0, q.x), q.y)), 14), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false })); };
    const flame = new THREE.Group(); flame.add(fire(0.034, 0.16, 0xff8a1f, 0.85), fire(0.019, 0.1, 0xfff0b0, 1)); flame.position.set(0, 0.06, 0.2);
    const petal = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.034, 1), paint(0xffffff, { roughness: 1, flatShading: true }), 18), m = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color();
    for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2; m.compose(new V3(Math.cos(a) * 0.2, -0.082, Math.sin(a) * 0.2), q.setFromAxisAngle(new V3(0, 1, 0), i), new V3(1, 0.75, 1)); petal.setMatrixAt(i, m); petal.setColorAt(i, col.set(i % 2 ? 0xff9a14 : 0xffc62b)); }
    const set = new THREE.Group(); set.add(bowl, oil, wick, flame, petal); set.rotation.y = 0.6; g.add(set); g.rotation.order = 'YXZ'; g.rotation.x = 0.55; // tipped towards you, lip to one side
    const t0 = Math.random() * 9;
    return { o: g, tick(t) { const f = 1 + 0.12 * Math.sin((t + t0) * 11) + 0.07 * Math.sin((t + t0) * 23); flame.scale.set(1, f, 1); flame.rotation.z = 0.08 * Math.sin((t + t0) * 5); }, free() { g.traverse((x) => { x.geometry?.dispose(); x.material?.dispose?.(); }); petal.dispose(); } };
  }

  // ---- Winter: the Yeti. Same handles as the game's other bosses: faces -Z, about 1 m in radius ----
  const live = new Set();
  function yeti() {
    const root = new THREE.Group(), g = new THREE.Group(); root.add(g); g.rotation.y = Math.PI; // built facing +Z
    const skin = paint(0x4d6b86, { roughness: 0.6 }), dark = paint(0x16222d), horn = paint(0xcdbf9c, { roughness: 0.5 }), ice = paint(0xbfe9ff, { roughness: 0.15, emissive: 0x3d9bd0, emissiveIntensity: 0.5 });
    const eyeM = new THREE.MeshStandardMaterial({ color: 0xff4260, emissive: 0xff4260, emissiveIntensity: 2.2 }), core = new THREE.MeshStandardMaterial({ color: 0xff4260, emissive: 0xff4260, emissiveIntensity: 0.6, transparent: true, opacity: 0.9 });
    const add = (to, geo, mat, p, s = [1, 1, 1], r = [0, 0, 0]) => { const m = new THREE.Mesh(geo, mat); m.position.set(...p); m.scale.set(...s); m.rotation.set(...r); to.add(m); return m; };
    const ball = new THREE.SphereGeometry(1, 24, 18), cone = new THREE.ConeGeometry(1, 1, 8);
    const tuft = new THREE.ConeGeometry(0.045, 0.3, 5, 3); { const p = tuft.attributes.position; for (let i = 0; i < p.count; i++) { const f = (p.getY(i) + 0.15) / 0.3; p.setZ(i, p.getZ(i) + f * f * 0.07); } tuft.translate(0, 0.12, 0); tuft.computeVertexNormals(); }
    const furM = paint(0xffffff, { roughness: 1 }), under = paint(0xa9bccb, { roughness: 1 });
    // Fur: tufts that lie along the body and hang down, whiter on top, blue-grey below
    function fur(to, [cx, cy, cz], [rx, ry, rz], n, size = 1, skip = () => false) {
      add(to, ball, under, [cx, cy, cz], [rx * 0.97, ry * 0.97, rz * 0.97]);
      const list = [], up = new V3(0, 1, 0), d = new V3(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color();
      for (let i = 0; i < n; i++) { const y = 1 - 2 * (i + 0.5) / n, a = i * 2.39996, s = Math.sqrt(1 - y * y), v = new V3(Math.cos(a) * s, y, Math.sin(a) * s); if (!skip(v)) list.push(v); }
      const mesh = new THREE.InstancedMesh(tuft, furM, list.length);
      list.forEach((v, i) => { d.set(v.x / rx, v.y / ry, v.z / rz).normalize().multiplyScalar(0.55).add(new V3(rnd(-0.25, 0.25), -0.95, rnd(-0.25, 0.25))).normalize(); q.setFromUnitVectors(up, d); const k = size * rnd(0.8, 1.35); m.compose(new V3(cx + v.x * rx, cy + v.y * ry, cz + v.z * rz), q, new V3(k, k, k)); mesh.setMatrixAt(i, m); mesh.setColorAt(i, c.setHSL(0.57, 0.22, 0.66 + 0.2 * v.y + rnd(-0.05, 0.08))); });
      to.add(mesh); return mesh;
    }
    const face = (v) => v.z > 0.55 && Math.abs(v.x) < 0.62 && v.y < 0.55 && v.y > -0.75;
    fur(g, [0, -0.12, 0], [0.62, 0.66, 0.48], 620); fur(g, [0, 0.22, 0.02], [0.7, 0.42, 0.46], 380);
    const head = new THREE.Group(); head.position.set(0, 0.62, 0.2); g.add(head);
    fur(head, [0, 0, 0], [0.34, 0.36, 0.32], 330, 0.75, face);
    add(head, ball, skin, [0, -0.03, 0.14], [0.235, 0.25, 0.2]); add(head, ball, skin, [0, 0.085, 0.27], [0.2, 0.05, 0.07]); // brow
    const eyes = [-1, 1].map((s) => { add(head, ball, dark, [s * 0.095, 0.03, 0.3], [0.058, 0.04, 0.03]); return add(head, ball, eyeM, [s * 0.095, 0.028, 0.32], [0.03, 0.022, 0.02]); });
    add(head, ball, skin, [0, -0.035, 0.33], [0.06, 0.04, 0.05]);
    const jaw = new THREE.Group(); jaw.position.set(0, -0.11, 0.18); head.add(jaw); add(jaw, ball, skin, [0, -0.07, 0.05], [0.18, 0.075, 0.12]); add(head, ball, dark, [0, -0.135, 0.25], [0.13, 0.05, 0.08]);
    for (const s of [-1, 1]) { add(jaw, cone, horn, [s * 0.085, 0.015, 0.14], [0.02, 0.1, 0.02]); add(head, cone, horn, [s * 0.05, -0.135, 0.32], [0.014, 0.055, 0.014], [Math.PI, 0, 0]);
      const curl = new THREE.CatmullRomCurve3([[0.2, 0.2, 0], [0.38, 0.33, -0.04], [0.5, 0.26, 0.05], [0.5, 0.12, 0.17]].map(([x, y, z]) => new V3(x * s, y, z))), hg = new THREE.TubeGeometry(curl, 22, 0.062, 10); { const p = hg.attributes.position, c = new V3(); for (let i = 0; i <= 22; i++) { curl.getPointAt(i / 22, c); const k = (1 - 0.88 * (i / 22)) * (1 + 0.1 * Math.sin(i * 2.6)); for (let j = 0; j <= 10; j++) { const n = i * 11 + j; p.setXYZ(n, c.x + (p.getX(n) - c.x) * k, c.y + (p.getY(n) - c.y) * k, c.z + (p.getZ(n) - c.z) * k); } } hg.computeVertexNormals(); } head.add(new THREE.Mesh(hg, horn)); }
    const arms = [-1, 1].map((s) => {
      const arm = new THREE.Group(); arm.position.set(s * 0.6, 0.32, 0.05); g.add(arm); fur(arm, [s * 0.08, -0.2, 0], [0.23, 0.36, 0.23], 230, 0.9);
      const low = new THREE.Group(); low.position.set(s * 0.13, -0.48, 0.04); arm.add(low); fur(low, [0, -0.18, 0.06], [0.2, 0.32, 0.2], 220, 0.85);
      add(low, ball, skin, [0, -0.52, 0.12], [0.17, 0.15, 0.15]); for (let k = 0; k < 4; k++) { add(low, ball, skin, [(k - 1.5) * 0.085, -0.6, 0.21], [0.047, 0.08, 0.055], [-0.5, 0, 0]); add(low, cone, dark, [(k - 1.5) * 0.085, -0.665, 0.262], [0.026, 0.09, 0.026], [Math.PI - 0.6, 0, 0]); }
      for (let k = 0; k < 3; k++) add(arm, cone, ice, [s * (0.12 + k * 0.05), 0.12 - k * 0.09, -0.12 + k * 0.05], [0.05, 0.3 - k * 0.06, 0.05], [-0.3, 0, -s * (0.6 + k * 0.25)]);
      return { arm, low, s };
    });
    for (const s of [-1, 1]) { fur(g, [s * 0.28, -0.72, 0], [0.25, 0.3, 0.25], 190, 0.9); add(g, ball, skin, [s * 0.29, -1.0, 0.1], [0.19, 0.085, 0.27]); }
    const heart = add(g, new THREE.IcosahedronGeometry(1, 0), core, [0, 0.12, 0.5], [0.13, 0.17, 0.09]);
    const breath = new THREE.Object3D(); breath.position.set(0, 0.5, 0.65); g.add(breath);
    let t = 0, flash = 0, charge = 0, hp = 1, shown = 0;
    const y = {
      object3d: root, radius: 0.95, color: 0xff4260, muzzles: [breath], weakPoints: [],
      hit() { flash = 1; }, setHealth(v) { hp = v; }, setCharge(v) { charge = v; }, setPhase() {}, fire() { shown = 0; }, break() {},
      tick(dt) {
        t += dt * (1 + (1 - hp) * 0.6); flash = Math.max(0, flash - dt * 7); shown += (charge - shown) * Math.min(1, dt * 9);
        g.position.y = Math.sin(t * 1.6) * 0.02; g.scale.set(1, 1 + 0.012 * Math.sin(t * 3.2), 1); g.rotation.z = Math.sin(t * 0.9) * 0.03; head.rotation.set(-0.28 * shown + Math.sin(t * 1.1) * 0.05, Math.sin(t * 0.7) * 0.16 * (1 - shown), 0); jaw.position.y = -0.11 - 0.1 * shown - 0.012 * Math.sin(t * 3.2);
        for (const { arm, low, s } of arms) { arm.rotation.set(-0.15 - 2.2 * shown + Math.sin(t * 1.6 + s) * 0.08, 0, s * (0.16 + 0.35 * shown)); low.rotation.x = -0.35 - 0.35 * shown; }
        eyeM.emissiveIntensity = 2.2 + shown * 4 + flash * 3; core.emissiveIntensity = 0.7 + 0.3 * Math.sin(t * 4) + shown * 3; heart.rotation.y = t * 0.8; furM.emissive.setScalar(flash * 0.5); skin.emissive.setScalar(flash * 0.35); furM.emissive.r += (1 - hp) * 0.05;
      },
      dispose() { live.delete(y); root.traverse((m) => { m.geometry?.dispose(); if (m.isInstancedMesh) m.dispose(); }); for (const m of [skin, dark, horn, ice, eyeM, core, furM, under]) m.dispose(); },
    };
    y.explode = () => { root.removeFromParent(); y.dispose(); };
    y.tick(0); live.add(y);
    return y;
  }

  // ---- snow around the player while the Yeti is near ----
  let snow = null;
  function snowfall(on, dt) {
    if (on && !snow) {
      const n = 260, p = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const a = rnd(0, 6.283), r = rnd(1.2, 9); p.set([Math.cos(a) * r, rnd(-1.4, 4), Math.sin(a) * r], i * 3); }
      const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'), f = x.createRadialGradient(16, 16, 0, 16, 16, 16); f.addColorStop(0, '#fff'); f.addColorStop(0.5, '#fffa'); f.addColorStop(1, '#fff0'); x.fillStyle = f; x.fillRect(0, 0, 32, 32);
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(p, 3)); snow = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.055, map: new THREE.CanvasTexture(c), transparent: true, opacity: 0.85, depthWrite: false })); snow.frustumCulled = false; scene.add(snow);
    }
    if (!snow) return;
    snow.visible = !!on; if (!on) return;
    const p = snow.geometry.attributes.position; snow.userData.t = (snow.userData.t || 0) + dt;
    for (let i = 0; i < p.count; i++) { let y = p.getY(i) - dt * (0.45 + (i % 7) * 0.07); if (y < -1.45) y = 4; p.setY(i, y); p.setX(i, p.getX(i) + Math.sin(snow.userData.t + i) * dt * 0.12); }
    p.needsUpdate = true;
  }

  return {
    order, now, kite, diyo, yeti, snowfall, tick(dt) { for (const y of live) y.tick(dt); },
    get pick() { return pick; }, set pick(v) { pick = v; store.set('lw-event', v); },
    get label() { const id = now(); return pick === 'off' ? 'off' : (id ? EVENTS[id].name : 'none right now') + (pick === 'auto' ? ', by date' : ''); },
    get about() { const id = now(); return id ? EVENTS[id].about : 'Dashain, Tihar and winter each bring something new. Tap to try one any time.'; },
  };
}
