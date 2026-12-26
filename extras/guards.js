// Your guard, and there is only one: Blitz, your dark side. A masked man in a torn black coat who comes with empty hands. He fights with fists, elbows, knees
// and feet, takes the weapon out of an enemy's hand when he feels like it, uses it better than its owner did, and throws it away. Nobody is above him. All our own.
import { MOVES, strike } from './moves.js?v=48';
const TAU = Math.PI * 2, LR = Math.PI / 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), rnd = (a, b) => a + Math.random() * (b - a), M = { metal: 0.9 };
export const GUARDS = [
  { id: 301, way: 'blitz', name: 'Blitz', title: 'your dark side', line: 'Rest your hands. I only need mine.', says: ['Too slow.', 'Was that your best?', 'Next.', 'You were brave to stand up.', 'I have not started yet.', 'Look up when you fall.'], takes: ['I will borrow this.', 'You were holding it wrong.', 'Mine now.'], drops: ['Useless.', 'I prefer my hands.'],
    hair: 'shaved', beard: 'stubble', under: 0x0b0b0d, main: 0x36373e, dark: 0x1d1d22, bone: 0xb9ab90, wrap: 0x5a5044, trim: 0x6d747c, glow: 0xa8dcff, lit: 0xc4ecff, cape: 0x1a191c, hem: 0x050506, wide: 0.19, long: 1.0, size: 1.16, bulk: 1.16, head: 0.95, hp: 1100, speed: 6.4, reach: 0.6 },
];

export function createGuards(THREE, { people, gear, craft }) {
  const { box, rod, ball, cone, ring, cap, flat } = gear.geo, { loft, smooth, along, bump, wrap, TORSO, muscle, Cape, auraOf } = craft, two = (f) => [-1, 1].flatMap(f), plate = smooth(TORSO, 6);
  /** A place on the chest: a goes round from the front, y is the height, out is how far off the skin. */
  const on = (a, y, out = 0.004) => { let i = plate.findIndex((r) => r[0] >= y); i = Math.max(1, i); const p = plate[i - 1], q = plate[i], t = (y - p[0]) / (q[0] - p[0]), v = p.map((x, k) => x + (q[k] - x) * t), k = 1 + muscle(a, y) + v[4] * (Math.abs(Math.sin(a) * Math.cos(a)) * 2) ** 2 * 0.22; return [Math.sin(a) * (v[1] * k + out), y, v[3] - Math.cos(a) * (v[2] * k + out)]; };
  /** Long cloth from the belt, open where a0 and a1 end. It goes where the legs go. */
  function skirt(a0, a1, rx, rz, y, len, flare = 0.3, torn = 0) { const n = 30, m = 12, P = [], I = []; for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n, k = j / m, f = 1 + flare * k + 0.05 * k * Math.sin(a * 9), d = k * len * (1 - torn * Math.abs(Math.sin(i * 2.1))); P.push(Math.sin(a) * rx * f, y - d, -Math.cos(a) * rz * f); } for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + n + 1; I.push(a, a + 1, b, b, a + 1, b + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return g; }
  const legs = (x, y) => [x > 0 ? 'thighR' : 'thighL', clamp((0.93 - y) / 0.42, 0, 1) * 0.85 * clamp(Math.abs(x) / 0.06, 0.25, 1)];
  const sleeve = (R, a, b, rows, c, o = {}) => { const A = R[a], B = R[b], l = A.distanceTo(B); return [loft(smooth(rows.map(([t, x, z]) => [t * l, x, z ?? x]), 5), 22, (q, y) => (o.metal > 0.5 ? 0 : 0.035 * Math.sin(y * 95 + Math.sin(q) * 2.2))), c, { ...along(A, B), ...o }]; };

  /** A boot over the whole shoe. Feet point a little outwards. */
  const boot = (R, k, c, t) => { const f = R['foot' + k], s = f.x > 0 ? 1 : -1, q = -s * 0.3; return [[ball(1, 24, 16), c, { at: [f.x + s * 0.022, 0.05, f.z - 0.068], turn: [0, q, 0], size: [0.072, 0.068, 0.19], metal: 0.5 }], [box(0.1, 0.02, 0.24), 0x070708, { at: [f.x + s * 0.026, 0.012, f.z - 0.08], turn: [0, q, 0] }], [rod(0.056, 0.062, 0.14, 18), c, { at: [f.x, 0.1, f.z + 0.004], metal: 0.4 }], [ring(0.06, 0.006, 20), t, { at: [f.x, 0.14, f.z + 0.004], turn: [LR, 0, 0], ...M }]]; };
  const DRESS = {
    blitz(c, R) {
      const L = c.lit, y = R.head.y + 0.115, Z = -0.012, cloth = { metal: 0.03 }, bone = { metal: 0.12 }, coat = (h, k) => plate.filter((r) => r[0] >= h).map((r) => [r[0], r[1] * k + 0.008, r[2] * k + 0.01, r[3], r[4]]);
      const chest = [[loft(plate, 48, (a, h) => 0.9 * muscle(a, h)), 0x2a2a2f, { metal: 0.2 }], [loft(coat(0.98, 1.07).map((q) => { const w = 1 - 0.13 * bump(q[0], 1.05, 0.09); return [q[0], q[1] * w, q[2] * w, q[3], q[4]]; }), 48, (a, h) => 0.024 * Math.sin(h * 60 + a * 3) * Math.abs(Math.sin(a)), 0.42, TAU - 0.42), c.main, cloth]];
      // bandages across the chest, pulled tight, and a chain with nothing left on it
      for (const [q, h] of [[0.5, 1.2], [0.56, 1.235], [-0.46, 1.17]]) chest.push([ring(0.216, 0.012, 34), c.wrap, { at: [0, h, 0], turn: [LR, q, 0], size: [1.0, 0.75, 1.5] }]);
      // a mantle of torn cloth over the shoulders: black points, one row over the other
      for (let j = 0; j < 4; j++) for (let i = 0; i < 26; i++) { const a = 0.42 + (TAU - 0.84) * (i + (j % 2) * 0.5) / 26, r = [0.13, 0.172, 0.215, 0.25][j], h = [1.5, 1.468, 1.43, 1.385][j], l = 0.15 + 0.05 * Math.abs(Math.sin(i * 2.3 + j)); const t = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.5 + 0.12 * Math.sin(i * 1.7), -a, 0.1 * Math.sin(i * 3.1), 'YXZ'))); chest.push([flat([[0, 0.045], [0.026, 0.02], [0.03, -0.02], [0.014, -l * 0.8], [0.002, -l], [-0.012, -l * 0.7], [-0.03, -0.02], [-0.026, 0.02]], 0.007, 0.003), [0x1a1a1f, 0x2a2a30, 0x3a3a42][(i * 7 + j) % 3], { at: [Math.sin(a) * r * 1.12, h - 0.02, 0.018 - Math.cos(a) * r * 0.86], turn: [t.x, t.y, t.z], ...cloth }]); }
      // the collar, high and open
      chest.push([loft(smooth([[1.44, 0.135, 0.12, 0.025], [1.51, 0.128, 0.128, 0.036], [1.565, 0.138, 0.14, 0.05]], 5), 34, (a, h) => 0.03 * Math.sin(h * 70 + a * 5), 0.72, TAU - 0.72), c.dark, cloth], [loft(smooth([[1.45, 0.1, 0.098, 0.018], [1.5, 0.112, 0.112, 0.02], [1.54, 0.1, 0.105, 0.02]], 5), 34, (a, h) => 0.07 * Math.sin(h * 130 + a * 2.5)), 0x121214, cloth]);
      // the hood: deep and heavy. Its opening closes above the brow and hangs forward, so that only the eyes come out of the dark
      const H_ = smooth([[y - 0.2, 0.152, 0.14, 0.035, 0.62], [y - 0.12, 0.124, 0.146, 0.012, 0.6], [y - 0.05, 0.117, 0.153, 0.0, 0.6], [y + 0.008, 0.115, 0.158, -0.002, 0.52], [y + 0.044, 0.109, 0.152, 0.0, 0.3], [y + 0.07, 0.103, 0.146, 0.004, 0.02], [y + 0.112, 0.088, 0.13, 0.01, 0.0], [y + 0.146, 0.058, 0.094, 0.024, 0.0], [y + 0.166, 0.004, 0.012, 0.06, 0.0]], 5);
      const cowl = (k, d) => { const n = 46, P = [], I = []; for (const [h, rx, rz, z, open] of H_) for (let i = 0; i <= n; i++) { const o = Math.max(0, open) + d, a = o + (TAU - 2 * o) * i / n, w = 1 + 0.022 * Math.sin(a * 5 + h * 30) + 0.014 * Math.sin(a * 13); P.push(Math.sin(a) * rx * k * w, h - (1 - k) * 0.16, z - Math.cos(a) * rz * k * w); } for (let j = 0; j < H_.length - 1; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + n + 1; I.push(a, a + 1, b, b, a + 1, b + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return g; };
      const lip = (s) => H_.filter((r) => r[4] > 0.01).map(([h, rx, rz, z, o], i) => new THREE.Vector3(s * Math.sin(o) * rx, h + 0.002 * Math.sin(i * 2.4), z - Math.cos(o) * rz)), brim = [...lip(-1), ...lip(1).reverse()];
      const head = [[cowl(1, 0), c.main, cloth], [cowl(0.94, 0.015), 0x020203, cloth], [new THREE.TubeGeometry(new THREE.CatmullRomCurve3(brim), 90, 0.0075, 7), 0x2b2b30, cloth]];
      // black cloth over the brow, cut low and slanted: his eyes are always angry
      head.push([loft([[y + 0.012, 0.086, 0.118, Z - 0.002], [y + 0.05, 0.089, 0.121, Z], [y + 0.1, 0.075, 0.1, Z]], 26, () => 0, -1.5, 1.5), 0x060607, {}], ...two((s) => [[flat([[0, -0.012], [0.056, 0.008], [0.056, 0.03], [0, 0.026]].map(([a, b]) => [s * a, b]), 0.006, 0.003), 0x0b0b0d, { at: [s * 0.004, y + 0.0045, Z - 0.121], turn: [0, -s * 0.42, 0] }], [loft([[y - 0.03, 0.0825, 0.114, Z - 0.002], [y + 0.02, 0.0865, 0.117, Z - 0.002]], 8, () => 0, s > 0 ? 0.72 : -1.45, s > 0 ? 1.45 : -0.72), 0x070708, {}]]));
      // the mask: the lower half of a face, carved from bone, with teeth, cracked and black in the lines
      head.push([loft(smooth([[y - 0.158, 0.034, 0.08, Z - 0.012], [y - 0.135, 0.056, 0.104, Z - 0.012], [y - 0.095, 0.078, 0.117, Z - 0.008], [y - 0.05, 0.085, 0.121, Z - 0.004], [y - 0.022, 0.082, 0.119, Z - 0.003], [y - 0.008, 0.074, 0.114, Z - 0.003]], 5), 34, (a, h) => 0.1 * bump(Math.abs(a), 0, 0.17) * bump(h, y - 0.03, 0.028) + 0.06 * bump(Math.abs(a), 0.62, 0.2) * bump(h, y - 0.042, 0.02) - 0.07 * bump(h, y - 0.088, 0.008) * bump(Math.abs(a), 0, 0.62) - 0.05 * bump(Math.abs(a), 0.62, 0.17) * bump(h, y - 0.085, 0.022), -1.35, 1.35), c.bone, bone]);
      const face = (a, h, out = 0.003) => { const k = 0.121 + out; return [Math.sin(a) * 0.081 * (k / 0.119), h, Z - 0.006 - Math.cos(a) * k]; };
      head.push([loft([[y - 0.096, 0.077, 0.1175, Z - 0.0085], [y - 0.08, 0.0805, 0.1195, Z - 0.0075]], 26, () => 0, -0.72, 0.72), 0x050405, {}]);
      for (let i = 0; i < 9; i++) { const a = (i - 4) * 0.165, big = Math.abs(i - 4) === 2, l = big ? 0.034 : 0.017; head.push([cone(big ? 0.0072 : 0.0058, l, 6), 0xd9cdb2, { at: face(a, y - 0.07 - l * 0.45, -0.0005), turn: [Math.PI, 0, 0], ...bone }]); if (i < 8) { const q = (i - 3.5) * 0.165, low = i === 1 || i === 6; head.push([cone(low ? 0.0065 : 0.0052, low ? 0.027 : 0.014, 6), 0xd2c5a8, { at: face(q, y - 0.1 + (low ? 0.0095 : 0.004), -0.001), turn: [0, 0, 0], ...bone }]); } }
      for (const s of [-1, 1]) { head.push([box(0.0065, 0.0045, 0.004), 0x050405, { at: face(s * 0.11, y - 0.047, 0.008), turn: [0, 0, s * 0.5] }]); for (const pts of [[[s * 0.42, y - 0.012], [s * 0.5, y - 0.035], [s * 0.44, y - 0.052], [s * 0.56, y - 0.074]], [[s * 0.95, y - 0.02], [s * 0.88, y - 0.05], [s * 0.98, y - 0.08]]]) head.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([a, h]) => new THREE.Vector3(...face(a, h, 0.0005)))), 14, 0.0014, 5), 0x0b0908, {}]); }
      // one broken line of light runs down through the left eye: the only thing he ever let anyone leave on him
      head.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[-0.3, y + 0.028], [-0.36, y - 0.004], [-0.3, y - 0.028], [-0.4, y - 0.066]].map(([a, h]) => new THREE.Vector3(...face(a, h, 0.002)))), 18, 0.0017, 5), L, { lit: 0.75 }]);
      // the belt, wide and wound, with his sign: a ring that something has split
      const hips = [[loft(smooth([[0.93, 0.184, 0.152], [0.965, 0.2, 0.166], [1.005, 0.186, 0.154]], 4), 40, (a, h) => 0.03 * Math.sin(h * 190 + a)), c.wrap, cloth], [ring(0.034, 0.0055, 26, 4.6), c.trim, { at: [0, 0.968, -0.172], turn: [0, 0, 0.9], ...M }], [flat([[-0.006, 0.06], [0.012, 0.012], [0.002, 0.008], [0.008, -0.06], [-0.012, -0.004], [-0.002, 0.002]], 0.008, 0.002), L, { at: [0, 0.968, -0.178], lit: 0.8 }], ...two((s) => [[flat([[-0.028, 0], [0.028, 0], [0.034, -0.36], [0.012, -0.44], [0.004, -0.38], [-0.02, -0.47], [-0.032, -0.3]], 0.008, 0.003), s > 0 ? 0x121214 : c.wrap, { at: [s * 0.05, 0.96, -0.166], turn: [-0.07, -s * 0.2, s * 0.04] }]])];
      return [[chest, 'chest'], [head, 'head'], [hips, 'hips'], [[[skirt(0.62, 2.0, 0.2, 0.168, 0.985, 0.62, 0.34, 0.36), c.main, cloth], [skirt(2.06, 3.08, 0.2, 0.168, 0.985, 0.72, 0.4, 0.34), c.dark, cloth], [skirt(3.2, 4.22, 0.2, 0.168, 0.985, 0.72, 0.4, 0.34), c.dark, cloth], [skirt(4.28, TAU - 0.62, 0.2, 0.168, 0.985, 0.62, 0.34, 0.36), c.main, cloth], [skirt(0.7, TAU - 0.7, 0.192, 0.16, 0.98, 0.5, 0.3, 0.42), 0x2b2629, cloth]], 'hips', legs],
        ...two((s) => { const k = s > 0 ? 'R' : 'L', a = R['shin' + k], A = R['arm' + k], H = R['hand' + k], F_ = R['fore' + k], d = new THREE.Vector3().subVectors(H, F_).normalize(), T = along(F_, H).turn;
          return [[[sleeve(R, 'arm' + k, 'fore' + k, [[-0.12, 0.06], [0.0, 0.092, 0.095], [0.3, 0.083], [0.62, 0.075], [0.8, 0.079]], c.main, cloth), ...[0, 1, 2, 3, 4, 5, 6].map((i) => { const q = i / 7 * TAU; return [cone(0.022, 0.07 + 0.03 * (i % 3), 4), i % 2 ? c.dark : c.main, { at: [A.x + (F_.x - A.x) * 0.86 + Math.cos(q) * 0.055, A.y + (F_.y - A.y) * 0.86, A.z + Math.sin(q) * 0.068], turn: [T[0] + Math.PI, T[1], T[2]], size: [1, 1, 0.5] }]; }), [cap(0.105, 1.3, 24), 0x1a1a1d, { at: [A.x + s * 0.016, A.y - 0.004, A.z], turn: [0, 0, -s * 0.55], size: [1.04, 0.82, 1.08], metal: 0.55 }], [ring(0.1, 0.006, 26), c.trim, { at: [A.x + s * 0.02, A.y + 0.002, A.z], turn: [LR, -s * 0.55, 0], size: [1.04, 1.08, 1], ...M }]], 'arm' + k],
          // forearms wound in cloth, down over the knuckles, and iron laid across them
          [[...[0.02, 0.13, 0.24, 0.35, 0.46, 0.57, 0.68, 0.79, 0.9].map((t, i) => { const g = sleeve(R, 'fore' + k, 'hand' + k, [[t - 0.075, 0.052 - i * 0.0012], [t, 0.0595 - i * 0.0016], [t + 0.075, 0.052 - i * 0.0014]], i % 3 === 1 ? 0x2c2722 : c.wrap, cloth); return g; }), ...[0.3, 0.5, 0.7].map((t) => [flat([[0, 0.032], [0.021, 0.0], [0, -0.046], [-0.021, 0.0]], 0.012, 0.004), 0x34373c, { at: [F_.x + (H.x - F_.x) * t + s * 0.05, F_.y + (H.y - F_.y) * t + 0.03, F_.z], turn: [0, LR, s * 0.75], ...M }])], 'fore' + k],
          [[...[1.1, 1.2, 1.3].map((t, i) => sleeve(R, 'fore' + k, 'hand' + k, [[t - 0.06, 0.03, 0.044], [t, 0.034, 0.05], [t + 0.06, 0.03, 0.045]], i === 1 ? 0x2c2722 : c.wrap, cloth))], 'hand' + k],
          [[...[0.3, 0.42, 0.54, 0.66, 0.78, 0.9].map((t, i) => sleeve(R, 'shin' + k, 'foot' + k, [[t - 0.085, 0.066], [t, 0.077 - i * 0.002], [t + 0.085, 0.066]], i % 2 ? 0x2c2722 : c.wrap, cloth)), [cap(0.084, 1.15, 18), 0x232428, { at: [a.x, a.y + 0.008, a.z - 0.022], turn: [-LR, 0, 0], size: [0.92, 0.85, 1], metal: 0.6 }]], 'shin' + k], [[...boot(R, k, 0x131316, c.wrap), [ball(1, 22, 14), 0x131316, { at: [R['foot' + k].x + s * 0.012, 0.058, R['foot' + k].z - 0.045], turn: [0, -s * 0.22, 0], size: [0.064, 0.066, 0.165], metal: 0.4 }], [ball(1, 18, 12), 0x131316, { at: [R['foot' + k].x, 0.052, R['foot' + k].z + 0.03], size: [0.058, 0.064, 0.072], metal: 0.4 }]], 'foot' + k]]; })];
    },
  };
  /** Blitz, dressed and ready. */
  function make(c) {
    const body = people.body({ size: c.size, bulk: c.bulk, head: c.head, look: { skin: 'brown', hair: c.hair, hairColor: 'black', beard: c.beard, shirt: 'black', style: 'human', pants: c.under, eyes: 0xd6f1ff } }), R = body.rest, mat = gear.skin(); body.h.mat.uniforms.shirt.value.set(c.under); body.u.aura.value.set(c.glow); mat.uniforms.aura.value.set(c.glow); mat.uniforms.fine.value = mat.uniforms.clean.value = 1; body.u.eyesK.value = 1.5;
    gear.suit(body, 'guard' + c.id, () => DRESS[c.way](c, R), mat);
    // ready: one open hand towards you, the other behind his back. At rest: the arms folded, the chin up
    const rest = { R: [0.12, 0.0, -0.47, 0.8, -0.9, 0.1], L: [-0.07, -0.36, 0.21, -1, -0.3, 0.3] }, still = { R: [-0.12, -0.13, -0.33, 1, -0.5, -0.1], L: [0.12, -0.08, -0.29, -1, -0.5, -0.1] };
    body.guard = rest; const cape = new Cape(body, c, mat), aura = auraOf(c, c.size);
    return { c, body, mats: [mat], two: false, reach: c.reach, cape, aura, power: 1, grown: 1,
      proud(v) { body.guard = v ? still : rest; body.lean = v ? -0.1 : -0.04; return this; },
      step(dt, eye) { this.power += (1 - this.power) * Math.min(1, dt * 0.5); const p = body.o.position; aura.u.power.value = this.power * 0.4; aura.step(dt, p.x, p.y, p.z, eye); body.u.auraK.value = 0.12 * this.power; mat.uniforms.auraK.value = 0.1 * this.power; body.o.updateMatrixWorld(true); cape.wind = 1.1 + body.speed * 0.5 + (this.power - 1); cape.step(dt); const v = body.o.visible; cape.m.visible = aura.flame.visible = aura.ground.visible = v; },
      free() { cape.free(); aura.free(); mat.dispose(); } };
  }
  return { make, GUARDS };
}

// ---------- how he fights ----------
/** What each bare-handed blow needs and does: g the distance to the other man's middle, h what it does to him, s the sound, v how loud. */
const BLOW = {
  jab: { g: 0.82, h: 'snap', pace: 1.05 }, cross: { g: 0.84, h: 'snap' }, hook: { g: 0.74, h: 'spin' }, upper: { g: 0.7, h: 'lift' }, elbow: { g: 0.62, h: 'snap' }, backelbow: { g: 0.62, h: 'snap' }, palm: { g: 0.82, h: 'stumble', ring: 1 }, one: { g: 0.86, h: 'stumble', ring: 1 },
  knee: { g: 0.56, h: 'fold' }, front: { g: 1.08, h: 'stumble' }, low: { g: 0.96, h: 'buckle' }, round: { g: 0.95, h: 'spin' }, roundL: { g: 0.95, h: 'snap', side: 1 }, side: { g: 1.08, h: 'stumble' }, spin: { g: 1.04, h: 'stumble' }, axe: { g: 0.92, h: 'buckle' }, sweep: { g: 0.95, h: 'floor' },
  flyknee: { g: 0.66, h: 'stumble' }, flykick: { g: 1.05, h: 'stumble' }, tornado: { g: 0.96, h: 'spin' }, flipkick: { g: 0.84, h: 'lift' }, stomp: { g: 0.42, low: 1 }, down: { g: 0.5, low: 1 }, parry: { g: 0.95, meet: 1 }, block: { g: 0.9, meet: 1 }, slip: { g: 0.85, meet: 1 }, catch: { g: 0.82, meet: 1, take: 1 }, throw: { g: 0.55, hold: 1 },
};
/** His combinations. The last blow finishes the man. */
const FORMS = [
  ['jab', 'cross', 'elbow', 'spin'], ['parry', 'elbow', 'knee', 'round'], ['low', 'roundL', 'spin'], ['front', 'flyknee'], ['parry', 'throw', 'stomp'], ['sweep', 'axe'], ['jab', 'hook', 'upper'], ['slip', 'cross', 'backelbow', 'side'], ['block', 'one'], ['parry', 'parry', 'palm'], ['roundL', 'tornado'], ['jab', 'flipkick'], ['knee', 'sweep', 'down'], ['slip', 'low', 'elbow', 'tornado'], ['flykick'],
];
/** Against somebody huge: never standing still in front of him. */
const HUGE = [['low', 'roundL', 'spin'], ['jab', 'cross', 'hook', 'knee'], ['flyknee', 'elbow', 'side'], ['flykick', 'low'], ['tornado', 'cross', 'spin'], ['slip', 'cross', 'upper', 'flipkick'], ['low', 'low', 'axe']];
/** What he does with the thing he took: how far away, the moves, how often, and whether it needs both hands. */
const TAKEN = {
  blade: { g: 1.12, moves: ['slash', 'back', 'whirl', 'thrust', 'chop'], n: 4 }, great: { g: 1.35, two: true, moves: ['slash', 'whirl', 'chop', 'back'], n: 4 }, axe: { g: 1.05, moves: ['chop', 'slash', 'whirl'], n: 3 }, spear: { g: 1.7, two: true, moves: ['thrust', 'whirl', 'thrust', 'slash'], n: 4 },
  staff: { g: 1.25, moves: ['whirl', 'slash', 'back'], n: 3 }, gun: { g: 2.6, two: true, moves: ['shoot'], n: 4, far: 1 }, bow: { g: 2.8, moves: ['draw'], n: 3, far: 1 }, bomb: { n: 0 },
};
const STYLE = { sword: 'blade', captain: 'great', stalker: 'blade', axe: 'axe', shield: 'axe', spear: 'spear', mage: 'staff', gun: 'gun', archer: 'bow', bomber: 'bomb' };

/** c: what the mode lends him. fight(e, foe, dt) moves him for a frame, power(e) is the big one, stand(e, dt) is what he does with nobody left. */
export function createGuardFight(THREE, c) {
  const V3 = THREE.Vector3, { S, F, g } = c, ease = (k) => k * k * (3 - 2 * k), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), face = (e, o) => Math.atan2(-(o.x - e.x), -(o.z - e.z)), sound = (n, p, o) => c.kit().sound.play(n, p, o), pick = (a) => a[Math.random() * a.length | 0];
  const harm = (...a) => c.last().harm(...a), spark = (...a) => c.last().spark(...a), ringOf = (...a) => c.last().ringOf(...a), show = (...a) => c.last().show(...a), glow = (...a) => c.last().glow(...a), alive = () => c.foes().filter((f) => !f.gone && f.state !== 'rise' && f.state !== 'appear' && f.state !== 'drop' && !(f.vanish > 0));
  const small = (o) => !o.ghost && !o.big && o.size <= 1.3 && o.kind !== 'king', near = (e, r, not) => alive().filter((f) => f !== not && dist(e, f) < r).sort((x, y) => dist(e, x) - dist(e, y))[0];
  /** Runs f(k) every frame for s seconds, whatever becomes of him meanwhile. */
  const over = (s, f, end) => { let last = false; show(new THREE.Mesh(new THREE.BufferGeometry(), glow(0)), s + 0.05, (m, k) => { m.visible = false; const u = Math.min(1, k * (s + 0.05) / s); if (last) return; f(u); if (u >= 1) { last = true; end?.(); } }); };
  const say = (e, list, s = 1.4) => { const now = performance.now(); if (c.on() && now - (say.at || 0) > 5500) { say.at = now; c.say(e.name, pick(list), s); } };

  // ---------- where he goes ----------
  /** Keeps a place where you can see him: not on top of you, not out of the room, not behind your back. */
  function fit(x, z, min = 1.5) { let r = Math.hypot(x, z) || 0.01, a = wrap(Math.atan2(x, -z) - c.front()); a = clamp(a, -1.2, 1.2) + c.front(); r = clamp(r, min, 6.6); return c.keep ? c.keep(Math.sin(a) * r, -Math.cos(a) * r) : [Math.sin(a) * r, -Math.cos(a) * r]; }
  /** From where to hit o: close to where he is, rather from the side than in your line of sight, so that you see the blow land. */
  function post(e, o, r) {
    let best = null, least = 1e9; const now = Math.atan2(e.x - o.x, e.z - o.z), you = Math.atan2(-o.x, -o.z);
    for (let i = -5; i <= 5; i++) { const a = now + i * 0.5, x = o.x + Math.sin(a) * r, z = o.z + Math.cos(a) * r, d = Math.hypot(x, z), w = Math.abs(wrap(Math.atan2(x, -z) - c.front())), cost = Math.abs(i) * 0.24 + Math.max(0, 1.55 - d) * 4 + Math.max(0, w - 1.1) * 3 - 0.7 * Math.abs(Math.sin(a - you)); if (cost < least) { least = cost; best = [x, z]; } }
    return best;
  }
  /** One piece of a fight: from here to x, z in d seconds. at: the share of the time when it lands. */
  function trick(e, name, x, z, d, o = {}) { e.trick = { name, t: 0, d, x0: e.x, z0: e.z, x1: x, z1: z, h: 0, turn: 'foe', by: 1, ...o }; return e.trick; }
  function hold(e, o) { if (!small(o) || o.gone) return; o.hold_ = true; o.holder = e; o.shock = 1; o.body.landed = null; o.body.speed = 0; o.y = Math.max(0, o.y); c.free(o); if (o.toss) o.toss = null; }
  function loose(o, s = 0.7) { if (!o?.hold_) return; o.hold_ = false; o.holder = null; if (o.gone) return; o.shock = s; if (o.lie) { o.lie = false; o.y = 0; o.body.flip = 0; } }

  // ---------- what a blow does to a body ----------
  function push(o, from, m, s = 0.3) { const l = dist(o, from) || 1, x = (o.x - from.x) / l * m, z = (o.z - from.z) / l * m; let was = 0; over(s, (k) => { const u = 1 - (1 - k) ** 2; if (!o.gone) { o.x += x * (u - was); o.z += z * (u - was); } was = u; }); }
  function react(e, o, h, s = Math.random() < 0.5 ? -1 : 1) {
    if (o.ghost || o.gone) return; const b = o.body; if (!small(o)) { b.jolt(o.kind === 'king' ? 0.35 : 0.7, s); return; }
    b.landed = null; b.act = null; b.turnBy = b.hop = 0; const w = (k) => Math.sin(Math.PI * Math.min(1, k * 1.02) ** 0.6), out = { R: [0.42, -0.1, -0.1], L: [-0.42, -0.02, -0.14], tip: [0.8, 0.1, -0.3] }, belly = { R: [0.07, -0.24, -0.24], L: [-0.07, -0.2, -0.26], tip: [0.3, -0.9, -0.3] };
    if (h === 'snap') { b.play((k) => ({ ...out, lean: -0.4 * w(k), nod: 0.45 * w(k), twist: s * 0.85 * w(k), side: s * 0.14 * w(k) }), 0.42); push(o, e, 0.18); }
    else if (h === 'fold') { b.play((k) => ({ ...belly, lean: 1.05 * w(k), nod: -0.3 * w(k), dip: 0.13 * w(k) }), 0.6); push(o, e, 0.12); }
    else if (h === 'buckle') { b.play((k) => ({ ...belly, lean: 0.55 * w(k), dip: 0.4 * w(k), side: s * 0.3 * w(k) }), 0.62); }
    else if (h === 'spin') { b.play((k, q) => { q.turnBy = s * TAU * ease(k); return { ...out, lean: 0.35 * w(k), side: s * 0.3 * w(k), dip: 0.1 * w(k) }; }, 0.55, () => { b.turnBy = 0; }); push(o, e, 0.4, 0.45); }
    else if (h === 'lift') { b.play((k, q) => { q.hop = 0.28 * Math.sin(Math.PI * k); return { ...out, lean: -0.6 * w(k), nod: 0.6 * w(k) }; }, 0.5, () => { b.hop = 0; }); push(o, e, 0.3); }
    else if (h === 'stumble') { b.play((k) => ({ ...out, lean: -0.55 * w(k) + 0.2 * k, dip: 0.12 * w(k), nod: -0.3 * w(k) }), 0.7); push(o, e, 0.9, 0.45); }
  }
  /** Puts a man on his back: over the shoulder, or with his feet swept away. */
  function floor_(o, s, over_, done) { const b = o.body, y1 = -0.67 * o.size, f1 = over_ ? -Math.PI * 1.5 : Math.PI / 2; b.act = null; b.landed = null; o.lie = true; const f0 = b.flip || 0, y0 = o.y; b.guard = { R: [0.46, 0.05, -0.1], L: [-0.48, -0.1, -0.05] }; over(s, (k) => { if (o.gone || !o.lie) return; b.flip = f0 + (f1 - f0) * (over_ ? ease(k) : k); o.y = y0 + (y1 - y0) * k * k + (over_ ? 0.95 : 0.4) * Math.sin(Math.PI * k); }, () => { if (o.gone || !o.lie) return; sound('thud', o.pos, { rate: 0.7, volume: 1.3 }); c.dust(new V3(o.x, F + 0.05, o.z), 1.3); S.shake = Math.max(S.shake, 0.08); done?.(); }); }
  /** The blow lands on o. end: this one finishes him. */
  function hit(e, o, name, B, end) {
    if (!o || o.gone) return; if (B.meet) return; const p = B.low ? new V3(o.x, F + 0.25, o.z) : o.at_(); if (!B.low) p.y += (B.h === 'snap' || B.h === 'spin' || B.h === 'lift' ? 0.32 : B.h === 'buckle' || B.h === 'floor' ? -0.35 : 0.08) * o.size; const heavy = end || B.ring;
    sound('thud', p, { volume: heavy ? 1.25 : 0.8, rate: heavy ? 0.8 : rnd(1.05, 1.35) }); if (heavy) sound('whoosh', p, { rate: 0.6, volume: 0.6 }); spark(p, heavy ? 1.1 : 0.55, heavy ? e.hero.c.glow : 0xffffff, heavy ? 0.2 : 0.11); if (!o.ghost) c.blood(o, p, heavy ? 0.7 : 0.35);
    if (heavy) { S.shake = Math.max(S.shake, 0.1); shock(p, e.hero.c.glow, B.ring ? 1.5 : 0.9); }
    if (o.ghost) return; if (!small(o)) { react(e, o, B.h); harm(o, end ? 90 : 44, null); return; }
    if (B.h === 'floor') { harm(o, Math.min(16, Math.max(0, (o.hp - 5) / 1.5)), null); floor_(o, 0.4, false); return; }
    if (!end) { react(e, o, B.h, B.side ? 1 : undefined); harm(o, Math.min(20, Math.max(0, (o.hp - 5) / 1.5)), null); return; }
    kill(e, o, B.h === 'lift' ? [1.6, 5.2] : B.ring ? [7, 2.6] : B.h === 'stumble' ? [6, 2.4] : [3.6, 3]);
  }
  /** Ends a man, and sends him flying [along, up]. */
  function kill(e, o, [far, up] = [3, 3]) { if (o.gone) return; o.hold_ = false; o.body.hop = 0; harm(o, 900, o.lie ? null : e); if (!o.gone) { loose(o); return; } if (o.toss && !o.lie) { const l = Math.hypot(o.toss.x, o.toss.z) || 1; o.toss.set(o.toss.x / l * far, up, o.toss.z / l * far); } e.wins = (e.wins || 0) + 1; }
  /** Air pushed out of the way: a pale ring at the fist. */
  const shock = (p, color, s) => show(new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 44), glow(color)), 0.28, (m, k) => { m.position.copy(p); m.lookAt(c.camera.position); m.scale.setScalar(s * (0.15 + 0.85 * (1 - (1 - k) ** 3))); m.material.opacity = (1 - k) * 0.9; });
  const trail = (a, b, w = 1) => { const l = a.distanceTo(b); if (l < 0.3) return; for (const [r, col, o] of [[0.2 * w, 0x3f6f9a, 0.3], [0.03 * w, 0xdff0ff, 0.8]]) show(new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.15, l, 8, 1, true), glow(col)), 0.4, (q, k) => { q.position.lerpVectors(a, b, 0.5); q.quaternion.setFromUnitVectors(new V3(0, 1, 0), new V3().subVectors(b, a).normalize()); q.material.opacity = o * (1 - k); }); };
  /** The path of a blade, left in the air for a moment. */
  const arc = (p, yaw, r = 1) => show(new THREE.Mesh(new THREE.RingGeometry(0.56, 0.66, 34, 1, 0, 2.6), glow(0xdff0ff)), 0.22, (m, k) => { m.position.copy(p); m.rotation.set(-1.25, yaw, k * 1.6 + 0.3, 'YXZ'); m.scale.setScalar(r * (0.9 + k * 0.6)); m.material.opacity = 1 - k; });

  // ---------- a combination ----------
  function begin(e, o, list) { e.combo = { list: [...list], o, n: 0 }; next(e); }
  function next(e) {
    const q = e.combo; e.trick = null; if (!q) return; if (!q.list.length) return finish(e); const was = q.o;
    if (q.n && small(was) && !was.lie && !BLOW[q.list[0]]?.hold && Math.random() < 0.45) { const p = near(e, 2.1, was); if (p && small(p) && !p.shield) { loose(was, 0.9); q.o = p; } } // there are more of them: the next blow is for the next man
    if (!q.o || q.o.gone) { q.o = near(e, 2.4); if (!q.o) return finish(e); } const o = (e.foe = q.o), name = q.list.shift(), B = BLOW[name]; q.n++;
    if ((B.hold || B.h === 'floor') && !small(o)) return next(e); if (B.low && !o.lie) return step(e, o, 'round', !q.list.length); step(e, o, name, !q.list.length);
  }
  function step(e, o, name, end) {
    const B = BLOW[name]; hold(e, o); if (B.hold) return throw_(e, o); const M = MOVES['m_' + name], pace = (B.pace || 1) * rnd(1, 1.12), d = M.d / pace, [x, z] = post(e, o, (B.g + (small(o) || o.ghost ? 0 : 0.34 * (o.size - 1) + 0.1)) * (0.5 * (e.size + Math.min(1.3, o.size))));
    if (B.meet && small(o) && !o.lie) { strike(o.body, pick(['slash', 'chop', 'thrust']), { two: o.two, pace: 1.9 }); sound('grunt', o.pos, { rate: 1.2, volume: 0.5 }); }
    sound('whoosh', e.pos, { rate: rnd(1.1, 1.5), volume: 0.4 }); strike(e.body, 'm_' + name, { pace });
    trick(e, name, x, z, d, { by: M.hit * 0.85, at: M.hit, mid: () => { if (B.meet) { const p = c.bonePos(e.body, 'handL', new V3()); if (small(o) && !o.gone && name !== 'slip') { sound('clank', p, { volume: 0.6, rate: 1.3 }); spark(p, 0.5, 0xffe0b0, 0.1); if (!B.take) react(e, o, 'snap', -1); } } else hit(e, o, name, B, end); }, end: () => { if (B.take) take(e, o); else next(e); } });
  }
  function finish(e) {
    const o = e.combo?.o; e.combo = null; e.trick = null; loose(o); for (const f of c.foes()) if (f.holder === e) loose(f);
    if (o?.ghost) { e.rest = rnd(0.9, 2); return; } const close = near(e, 2.6);
    if (e.wins && Math.random() < 0.4) say(e, e.hero.c.says); if (!close && Math.random() < 0.75) { strike(e.body, 'm_scorn', { pace: 1.35 }); trick(e, 'scorn', e.x, e.z, 1.2 / 1.35, { turn: 'you' }); } else trick(e, 'breath', e.x, e.z, 0.12); e.wins = 0;
  }
  /** Takes hold of an arm, turns, and puts the man on the floor on the other side. */
  function throw_(e, o) {
    const [x, z] = post(e, o, 0.6 * (0.5 * (e.size + o.size))); trick(e, 'reach', x, z, 0.16, { end: () => {
      if (o.gone) return next(e); hold(e, o); const a = Math.atan2(o.x - e.x, o.z - e.z), side = pick([-1, 1]) * 2.2; sound('grunt', o.pos, { rate: 1.15 }); sound('whoosh', o.pos); floor_(o, 0.56, true);
      trick(e, 'throw', e.x, e.z, 0.66, { turn: 'hold', tick: (k) => { if (o.gone) return; const u = ease(clamp(k * 1.2, 0, 1)), w = a + side * u; o.x = e.x + Math.sin(w) * (0.6 + 0.4 * u); o.z = e.z + Math.cos(w) * (0.6 + 0.4 * u); e.yaw = Math.atan2(-Math.sin(w), -Math.cos(w)); }, end: () => next(e) });
      e.body.play((k) => { const u = Math.min(1, k * 1.2); return { R: [0.28 - 0.5 * u, 0.1 + 0.42 * Math.sin(u * 3), -0.42 + 0.1 * u], L: [-0.1 - 0.2 * u, 0.15 + 0.35 * Math.sin(u * 3), -0.44], lean: 0.15 + 0.75 * u, twist: -side * 0.25 * Math.sin(u * 3), dip: 0.16 * Math.sin(u * 3) }; }, 0.62);
    } });
  }

  // ---------- other people's weapons ----------
  const armed = (o) => small(o) && !o.robbed && STYLE[o.kind] && o.body.held?.length > 0;
  /** The weapon changes hands. */
  function take(e, o) {
    if (o.gone || !armed(o)) return next(e); const had = o.body.held[0], how = TAKEN[STYLE[o.kind]], left = STYLE[o.kind] === 'bow'; o.robbed = true; had.o.visible = false;
    const m = c.kit().gear.mesh(had.o.geometry), it = e.body.hold_(left ? 'L' : 'R', { o: m }, left ? [-0.05, 0, -1] : [0.25, -0.5, -0.8], had.o.scale.x); m.material.uniforms.fine.value = 1; e.mats.push(m.material); e.arm = { it, how, kind: o.kind, look: STYLE[o.kind], n: how.n, i: Math.random() * 5 | 0 };
    sound('clank', e.pos, { rate: 1.5 }); say(e, e.hero.c.takes, 1.3); react(e, o, 'spin'); harm(o, 6, null); e.combo = null; loose(o, 1.4); trick(e, 'took', e.x, e.z, 0.14);
  }
  /** Lets go of it. Answers the thing itself, out of his hand. */
  function release(e) { const a = e.arm; if (!a) return null; e.arm = null; const H = e.body.held; H.splice(H.indexOf(a.it), 1); e.mats.splice(e.mats.indexOf(a.it.mat), 1); const m = a.it.o, p = m.getWorldPosition(new V3()), q = m.getWorldQuaternion(new THREE.Quaternion()), s = m.getWorldScale(new V3()); m.removeFromParent(); m.position.copy(p); m.quaternion.copy(q); m.scale.copy(s); return m; }
  function use(e) {
    const a = e.arm, how = a.how, ok = alive().filter((f) => !f.gone); if (!ok.length) return toss(e, null); const by = [...ok].sort((x, y) => dist(e, x) - dist(e, y)), o = (e.foe = how.far ? pick(by.slice(0, 4)) : by[0]); if (a.n-- <= 0) { const far = by.filter((f) => dist(e, f) > 1.5); return toss(e, pick(far.length ? far : by)); }
    if (how.far) return aimed(e, o, a); const m = how.moves[a.i++ % how.moves.length], M = MOVES[m], pace = m === 'whirl' ? 1.5 : 1.6, d = M.d / pace, [x, z] = post(e, o, how.g * 0.5 * (e.size + o.size)), far = Math.hypot(x - e.x, z - e.z); if (far > 1.6) return dash(e, o, how.g);
    hold(e, o); strike(e.body, m, { two: !!how.two, pace }); sound('whoosh', e.pos, { rate: 0.95, volume: 0.6 });
    trick(e, 'armed', x, z, d, { by: M.hit * 0.85, at: M.hit, mid: () => { const p = o.at_(); arc(p, e.yaw, how.two ? 1.35 : 1); sound('cut', p, { rate: 1.1 }); if (a.look === 'staff') { spark(p, 1.6, 0xff8a2a, 0.25); g.burst(p, 0xff7a20, 26, 3); } const all = m === 'whirl' ? alive().filter((f) => dist(f, e) < how.g + 0.7) : [o]; for (const f of all) { if (f.gone) continue; f.hold_ = false; if (small(f)) { kill(e, f, [3, 2.6]); } else { harm(f, 95, null); f.body.jolt(0.8, 1); } } S.shake = Math.max(S.shake, 0.08); }, end: () => { loose(o); e.trick = null; } });
  }
  /** Rifle and bow: one after the other, without hurry. */
  function aimed(e, o, a) {
    const bow = a.look === 'bow', m = bow ? 'draw' : 'shoot', M = MOVES[m], pace = bow ? 2.6 : 1.25; strike(e.body, m, { pace }); trick(e, 'armed', e.x, e.z, M.d / pace, { quick: true, at: M.hit, mid: () => {
      if (!o || o.gone) return; const h = c.bonePos(e.body, bow ? 'handL' : 'handR', new V3()), to = o.at_(); to.y += 0.16 * o.size; const d = new V3().subVectors(to, h), l = d.length(); d.normalize(); if (!bow) h.addScaledVector(d, 0.6); const w = bow ? 0.012 : 0.006;
      if (bow) sound('string', h); else { spark(h, 0.6, 0xffd9a0, 0.09); g.snd.fx('ak47_shot', h, () => sound('lead', h), 0.45); }
      show(new THREE.Mesh(new THREE.CylinderGeometry(w, w * 0.4, l, 5), glow(bow ? 0xffb060 : 0xe8f4ff)), 0.13, (q, k) => { q.position.lerpVectors(h, to, 0.5); q.quaternion.setFromUnitVectors(new V3(0, 1, 0), d); q.material.opacity = 1 - k; }); c.blood(o, to, 0.8); if (small(o)) kill(e, o, [2.6, 2]); else { harm(o, 80, null); o.body.jolt(0.8, rnd(-1, 1)); }
    }, end: () => { e.trick = null; } });
  }
  /** He is done with it. Through somebody, if there is somebody, or over his shoulder without a look. */
  function toss(e, o) {
    const bomb = e.arm.look === 'bomb', spin = e.arm.look === 'spear' ? 0 : 17, fall = (m, v, yaw) => { const a = m.position.clone(); let y = 0; show(m, 1.1, (q, k) => { const t = k * 1.1; q.position.set(a.x + v.x * t, Math.max(F + 0.03, a.y + v.y * t - 4.9 * t * t), a.z + v.z * t); if (q.position.y > F + 0.04) { q.rotation.set(t * 9, yaw, t * 5); } else if (!y) { y = 1; sound('clank', q.position, { volume: 0.5 }); } if (k > 0.8) q.scale.multiplyScalar(0.86); }); };
    if (!o) { strike(e.body, 'm_scorn', { pace: 1.5 }); trick(e, 'drop', e.x, e.z, 0.8, { turn: 'you', at: 0.45, mid: () => { const m = release(e); if (m) fall(m, new V3(Math.sin(e.yaw) * 1.4 + 0.5, 1.6, Math.cos(e.yaw) * 1.4), e.yaw); say(e, e.hero.c.drops, 1.2); }, end: () => { e.trick = null; } }); return; }
    strike(e.body, 'hurl', { pace: 1.7 }); trick(e, 'hurl', e.x, e.z, 0.5, { quick: true, at: 0.56, mid: () => {
      const m = release(e); if (!m) return; const a = m.position.clone(), l = a.distanceTo(o.at_()), s = Math.max(0.12, l / 13), to = o.at_(), yaw = Math.atan2(-(to.x - a.x), -(to.z - a.z)); sound('whoosh', a, { rate: 0.7 }); let done = false;
      show(m, s, (q, k) => { if (!o.gone) to.copy(o.at_()); q.position.lerpVectors(a, to, k); q.position.y += Math.sin(k * Math.PI) * l * 0.05; q.rotation.set(-spin * k * s, yaw, 0, 'YXZ'); });
      c.later(s, () => { if (done || !c.on()) return; done = true; if (bomb) { c.byAlly(() => g.blast(to, 2.6, 260, 'explosion', 'grenade')); c.dust(to, 3, 0x3a2a20); S.shake = 0.35; return; } sound('cut', to, { rate: 0.9 }); sound('clank', to, { volume: 0.5 }); spark(to, 0.9, 0xffffff, 0.12); if (o.gone) return; c.blood(o, to, 1); if (small(o)) kill(e, o, [4.5, 2.6]); else harm(o, 120, null); });
    }, end: () => { e.trick = null; if (Math.random() < 0.5) say(e, e.hero.c.drops, 1.2); } });
  }

  // ---------- one frame ----------
  /** Lightning: he is here, and then he is there. */
  function dash(e, o, gap = 1) { const [x, z] = post(e, o, gap * 0.5 * (e.size + o.size) + 0.15), from = e.at_(), l = Math.hypot(x - e.x, z - e.z), d = clamp(l / 11, 0.12, 0.42); strike(e.body, 'm_flash', { pace: 0.22 / d }); sound('whoosh', e.pos, { rate: 0.7, volume: 0.7 }); trick(e, 'blitz', x, z, d, { run: true, end: () => { trail(from, e.at_()); c.dust(new V3(e.x, F + 0.04, e.z), 0.6); e.trick = null; } }); }
  function fight(e, o, dt) {
    const b = e.body, q = e.trick; e.rest = (e.rest || 0) - dt;
    if (q) {
      q.t += dt; const k = clamp(q.t / q.d, 0, 1), u = ease(clamp(k / q.by, 0, 1)), px = e.x, pz = e.z; if (q.turn !== 'hold') { e.x = q.x0 + (q.x1 - q.x0) * u; e.z = q.z0 + (q.z1 - q.z0) * u; } q.tick?.(k); const v = Math.hypot(e.x - px, e.z - pz) / Math.max(dt, 0.001), f = e.combo?.o || e.foe;
      if (q.turn === 'foe' && f && !f.gone) c.face(e, dt, q.quick ? 16 : 13, face(e, f)); else if (q.turn === 'you') c.face(e, dt, 5, Math.atan2(e.x, e.z)); b.speed += ((q.run ? Math.min(5, v) : 0) - b.speed) * Math.min(1, dt * 14); b.strafe = 0; if (f?.hold_ && !f.lie && !f.gone) c.face(f, dt, 11, face(f, e));
      if (q.mid && k >= q.at) { const m = q.mid; q.mid = null; m(); } if (k >= 1 && e.trick === q) { e.trick = null; q.end?.(); } return;
    }
    e.y = Math.max(0, (e.y || 0) - 4 * dt); if (e.arm) { if (e.arm.look === 'bomb') { const l = alive().sort((x, y) => dist(e, y) - dist(e, x))[0]; return toss(e, l); } return use(e); }
    if (!o || o.gone) return stand(e, dt); const r = dist(e, o);
    if (o.ghost) { b.speed *= Math.exp(-6 * dt); c.face(e, dt, 5, face(e, o)); return; }
    if (r > 2.1) { if (r > 3.4 && e.stroll === undefined && Math.random() < 0.6) e.stroll = rnd(0.35, 0.8); if ((e.stroll = (e.stroll ?? 0) - dt) > 0) { c.go(e, o.x, o.z, 1.25, dt, { turn: 6, near: 1.6 }); return; } e.stroll = undefined; return dash(e, o); }
    const rob = armed(o) && (e.robAt || 0) <= 0; e.robAt = (e.robAt ?? 0) - 1; if (rob && Math.random() < 0.7) { e.robAt = 2; return begin(e, o, ['catch']); }
    const list = (small(o) ? FORMS : HUGE).filter((f) => !(e.done_ || []).includes(f)), form = pick(list); e.done_ = [form, ...(e.done_ || [])].slice(0, 4); begin(e, o, form);
  }
  function stand(e, dt) { const b = e.body; b.speed *= Math.exp(-7 * dt); b.strafe = 0; e.y = Math.max(0, (e.y || 0) - 4 * dt); /* nobody left to fight: he turns to you */ c.face(e, dt, 4, Math.atan2(e.x, e.z)); if (e.arm && !e.trick) toss(e, null); }
  /** Somebody strikes at him. True when he catches it, and he nearly always does. */
  function meet(e, o) { const p = c.bonePos(e.body, 'handL', new V3()); if (Math.random() > 0.8) { sound('thud', p, { volume: 0.7 }); return false; } sound('clank', p, { rate: 1.3, volume: 0.6 }); spark(p, 0.6, 0xffe0b0, 0.1); if (small(o)) { o.shock = Math.max(o.shock || 0, 0.7); o.body.jolt(1, 1); } if (!e.trick && !e.body.act) strike(e.body, pick(['m_parry', 'm_block'])); return true; }

  // ---------- the big one ----------
  /** One word, and they are on their knees. Then he goes through them faster than anyone can look, stops, turns his back, and only then do they fall. */
  function power(e) {
    drop(e); e.charge_ = 0; e.tired = 7; e.hero.power = 3.4; c.say(e.name, 'Kneel.', 1.8); sound('gate', e.pos, { rate: 0.45, volume: 1.4 }); sound('bellow', e.pos, { rate: 0.5, volume: 0.9 }); c.dim(3); S.shake = 0.25; for (let i = 0; i < 3; i++) c.later(i * 0.12, () => ringOf(e.x, e.z, 3 + i * 2, e.hero.c.glow, 0.9));
    const all = alive().filter((f) => dist(f, e) < 8.5); for (const f of all) { f.kneel = f.kind === 'king' ? 1.4 : 4; f.body.act = null; f.body.landed = null; c.free(f); } const list = [...all].sort((x, y) => dist(e, x) - dist(e, y)).slice(0, 7), marked = new Set(); let n = 0;
    const end = () => { e.hero.proud(true); strike(e.body, 'm_scorn', { pace: 1.1 }); trick(e, 'still', e.x, e.z, 1.05, { turn: 'you', at: 0.42, mid: () => { S.shake = 0.5; g.buzz([60, 30, 120]); sound('thud', e.pos, { rate: 0.4, volume: 2 }); for (let i = 0; i < 3; i++) c.later(i * 0.07, () => ringOf(e.x, e.z, 3 + i * 1.6, i % 2 ? 0xffffff : e.hero.c.glow, 0.8)); for (const f of all) { if (f.gone) continue; f.kneel = 0; const p = f.at_(); spark(p, 1.4, e.hero.c.glow, 0.25); harm(f, f.kind === 'king' ? 430 : f.big ? 330 : 500, e); } }, end: () => { e.hero.proud(false); e.trick = null; } }); };
    const go = () => { let f; while ((f = list[n]) && f.gone) n++; n++; if (!f || e.gone) return end(); e.foe = f; const [x, z] = post(e, f, 0.95 * 0.5 * (e.size + f.size) + 0.1), from = e.at_(), m = ['m_one', 'm_spin', 'm_elbow', 'm_tornado', 'm_knee', 'm_round', 'm_upper'][(n - 1) % 7]; strike(e.body, m, { pace: MOVES[m].d / 0.3 }); sound('whoosh', e.pos, { rate: 1.4, volume: 0.6 }); trick(e, 'blitz', x, z, 0.3, { by: 0.35, at: 0.5, quick: true, mid: () => { trail(from, e.at_(), 1.3); if (f.gone) return; marked.add(f); const p = f.at_(); sound('thud', p, { rate: 1.2 }); shock(p, e.hero.c.glow, 1); spark(p, 0.9, 0xffffff, 0.12); f.body.jolt(0.5, pick([-1, 1])); }, end: go }); };
    e.hero.proud(true); trick(e, 'word', e.x, e.z, 0.85, { turn: 'foe', end: () => { e.hero.proud(false); c.slow(1.5, 0.45); go(); } });
  }
  /** Lets go of everything, when he is called away or falls. */
  function drop(e) { e.combo = null; e.trick = null; e.y = 0; for (const f of c.foes()) if (f.holder === e) loose(f); if (e.arm) { const m = release(e); m?.material.dispose(); } const b = e.body; b.act = null; b.flip = b.sit = b.turnBy = b.hop = 0; }
  return { calm: (e) => !e.trick && !e.combo && !e.arm, flip: (e) => strike(e.body, 'vault', { pace: 0.8 }), fight, power, stand, drop, meet, shock, trail, /** For places without enemies of ours: a few forms at nothing. */ form(e, o) { begin(e, o, pick([['jab', 'cross', 'spin'], ['round', 'roundL'], ['tornado'], ['elbow', 'backelbow', 'one'], ['sweep', 'axe'], ['flipkick'], ['low', 'side'], ['palm']])); } };
}
