// Who each soldier of the Ash Host is. Every kind has its own clan: colours, fire, temper, voice, way of standing, one mocking habit and one
// special move that no other kind has. host.js reads the look, adventure.js and laststand.js read the rest.
import { MOVES, track } from './moves.js?v=50';
const rnd = (a, b) => a + Math.random() * (b - a), TAU = Math.PI * 2;

/**
 * steel, dark, trim: the metal. wool, rag: the cloth. glow: the fire inside. coat: other cloths of that kind, old colour to new.
 * temper: what you read the first time it comes. voice: [sound, rate]. pose: { sit, lean, sway }: how it stands. hp, dmg, speed: times the base.
 */
export const SOULS = {
  sword: { steel: 0x83888f, dark: 0x2b2d33, trim: 0xa8a29a, wool: 0x2c1014, rag: 0x8c1016, glow: 0xff3a22, temper: 'Swordsman', about: 'Vain. He dances before he cuts', voice: ['groan', 1.25], pose: { sit: 0.03, lean: 0, sway: 1.6 }, taunt: 't_flourish', hp: 1.35, dmg: 1.1, speed: 1.15 },
  axe: { steel: 0x6e3f2a, dark: 0x2a1712, trim: 0xb8a888, wool: 0x46301f, rag: 0x5e1c0c, glow: 0xff1a0c, temper: 'Berserker', about: 'He laughs when it hurts', voice: ['shriek', 0.7], pose: { sit: 0.05, lean: 0.16, sway: 3.2 }, taunt: 't_laugh', hp: 1.45, dmg: 1.1, speed: 1.1 },
  gun: { steel: 0x5a4a34, dark: 0x1d1712, trim: 0xc8942c, wool: 0x3c2a14, rag: 0x9a6a10, glow: 0xffd428, coat: { 0x3a2c22: 0x5c3c1e, 0x7a4c12: 0xc48a14, 0x1e1712: 0x2e2013, 0x241b15: 0x3a2817 }, temper: 'Gunman', about: 'Polite. He tips his hat, then shoots', voice: ['moan', 1.15], pose: { sit: 0, lean: -0.05, sway: 0.7 }, taunt: 't_hat', hp: 1.35, dmg: 1.05, speed: 1.1 },
  archer: { steel: 0x47523a, dark: 0x1c2418, trim: 0x8a8f3c, wool: 0x2b3a26, rag: 0x40543a, glow: 0x86ff3c, temper: 'Archer', about: 'Patient. She has already chosen the spot', voice: ['hiss', 0.7], pose: { sit: 0.02, lean: 0.02, sway: 0.4 }, taunt: 't_still', hp: 1.35, dmg: 1.1, speed: 1.15 },
  spear: { steel: 0x8f99a6, dark: 0x1c2740, trim: 0xc9d2dc, wool: 0x1c2a42, rag: 0x2a4670, glow: 0x4a96ff, coat: { 0x7a1a10: 0x2a4c80, 0x5a1510: 0x22385c }, temper: 'Spearman', about: 'Drilled. He never takes a step he did not plan', voice: ['grunt', 0.9], pose: { sit: 0.06, lean: 0.04, sway: 0.3 }, taunt: 't_plant', hp: 1.4, dmg: 1.1, speed: 1.1 },
  bomber: { steel: 0x5a3a2a, dark: 0x201612, trim: 0xd06a1c, wool: 0x5c3a22, rag: 0x8e4a1c, glow: 0xffa018, coat: { 0x3a271a: 0x7a4824, 0x5a3820: 0x74241a }, temper: 'Bomber', about: 'He giggles. The fuse is always lit', voice: ['shriek', 1.5], pose: { sit: 0.09, lean: 0.12, sway: 5 }, taunt: 't_giggle', hp: 1.4, dmg: 1.05, speed: 1.15 },
  shield: { steel: 0x6f7a5c, dark: 0x3a3f2e, trim: 0xb0803a, wool: 0x163c3a, rag: 0x17605a, glow: 0x2ff0c4, temper: 'Shield bearer', about: 'Stubborn. He does not step back, ever', voice: ['growl', 0.8], pose: { sit: 0.08, lean: 0.08, sway: 0.2 }, taunt: 't_bang', hp: 1.5, dmg: 1.1, speed: 1.2 },
  stalker: { steel: 0x5c5268, dark: 0x17111f, trim: 0x7a5aa0, wool: 0x20152e, rag: 0x3c1f5c, glow: 0xb45aff, skin: 0x1c1428, coat: { 0x2c2320: 0x2c1c42, 0x2a1d17: 0x1f1530, 0x231c1a: 0x1a1128 }, temper: 'Assassin', about: 'Silent. It comes from where you do not look', voice: ['hiss', 1.05], pose: { sit: 0.17, lean: 0.3, sway: 0.8 }, taunt: 't_creep', hp: 1.4, dmg: 1.1, speed: 1.2 },
  mage: { steel: 0x8a8474, dark: 0x3a352c, trim: 0xb8a888, wool: 0x8f8874, rag: 0x176a78, glow: 0x3ce4ff, coat: { 0x241414: 0xa09880, 0x34130f: 0x6e6852, 0x4a1512: 0x14586a }, temper: 'Fire caller', about: 'She prays to a cold fire, and it answers', voice: ['moan', 0.7], pose: { sit: 0, lean: -0.08, sway: 0.5 }, taunt: 't_pray', hp: 1.35, dmg: 1.05, speed: 1.1 },
  captain: { steel: 0x26262c, dark: 0x101014, trim: 0xd6a436, wool: 0x4a4436, rag: 0xc4baa4, glow: 0xffd878, temper: 'Ash captain', about: 'Honour first. He salutes you before he starts', voice: ['roar', 0.95], pose: { sit: 0, lean: -0.06, sway: 0.3 }, taunt: 't_salute', hp: 1.35, dmg: 1.1, speed: 1.15 },
  brute: { steel: 0x2a2624, dark: 0x141110, trim: 0x8a3a14, wool: 0x2a1a12, rag: 0x5a1a08, glow: 0xff6a14, temper: 'Furnace', about: 'Slow, and always angry', voice: ['bellow', 1], pose: { sit: 0.04, lean: 0.14, sway: 0.5 }, taunt: 't_beat', hp: 1.3, dmg: 1.05, speed: 1.15 },
  king: { steel: 0x45403c, dark: 0x26221f, trim: 0x7a4a26, wool: 0x3b2a22, rag: 0x4a1512, glow: 0xff5a14, temper: 'Kharvok, the Ash King', voice: ['growl', 1], pose: { sit: 0, lean: 0, sway: 0.3 }, hp: 1, dmg: 1, speed: 1 },
};
const OLD = { steel: 0x45403c, dark: 0x26221f, trim: 0x7a4a26, wool: 0x3b2a22, rag: 0x4a1512, glow: 0xff5a14 }, FIRE = new Set([0xff5a14, 0xffc060, 0xffb040, 0xff9a2a, 0xff7a24, 0xff8a24, 0xff6a14, 0xffc46a]);
/** The same armour in the colours of its clan. Lists may lie inside lists; a piece is [geometry, colour, options]. */
export function dye(parts, kind) {
  const S = SOULS[kind], map = new Map(Object.keys(OLD).map((k) => [OLD[k], S[k]])); map.set(0x5c5652, S.steel); map.set(0x6b6560, S.steel); for (const k in S.coat || {}) map.set(+k, S.coat[k]);
  const pale = (h, k) => [16, 8, 0].reduce((s, b) => s | Math.min(255, Math.round(((h >> b) & 255) * (1 - k) + 255 * k)) << b, 0);
  const walk = (p) => (Array.isArray(p) ? (p[0]?.isBufferGeometry ? [p[0], p[2]?.lit && FIRE.has(p[1]) && kind !== 'brute' && kind !== 'king' ? pale(S.glow, [0xffc060, 0xffb040, 0xffc46a].includes(p[1]) ? 0.45 : 0.05) : map.get(p[1]) ?? p[1], ...p.slice(2)] : p.map(walk)) : p); return walk(parts);
}

// ---------- habits: what they do when they only want you to look ----------
const R = [0.2, -0.22, -0.3], L = [-0.17, -0.18, -0.34], UP = [-0.1, 0.8, -0.6], rest = { R, L, tip: UP, lean: 0, twist: 0, dip: 0, nod: 0, jaw: 0, side: 0, z: 0 };
const habit = (d, ...f) => ({ d, hit: 0.5, f: track([0, rest], ...f, [1, rest]) }), beat = (n, a, b) => Array.from({ length: n * 2 }, (_, i) => [0.15 + i * 0.7 / (n * 2), i % 2 ? a : b]);
const BOTH = (d, ...f) => { const h = habit(d, ...f); h.two = h.f; return h; };
Object.assign(MOVES, {
  t_flourish: BOTH(1.5, [0.2, { R: [0.42, 0.1, -0.3], L: [-0.42, 0.1, -0.3], tip: [1, 0, -0.3] }], [0.35, { tip: [0, -1, -0.3], turn: 1.6 }], [0.5, { tip: [-1, 0, -0.3], turn: 3.2 }], [0.62, { tip: [0, 1, -0.3], turn: TAU }], [0.8, { R: [0.34, 0.2, -0.36], L: [-0.34, 0.2, -0.36], tip: [-0.7, 0.8, -0.3], lean: -0.1, nod: 0.12, turn: TAU }]),
  t_laugh: BOTH(1.7, [0.15, { R: [0.55, 0.05, -0.1], L: [-0.55, 0.05, -0.1], tip: [0.8, 0.6, 0], lean: -0.3, nod: 0.45, jaw: 0.7 }], ...[0.28, 0.4, 0.52, 0.64, 0.76].map((t, i) => [t, { lean: i % 2 ? -0.32 : -0.18, jaw: i % 2 ? 0.75 : 0.35, dip: i % 2 ? 0 : 0.05 }])),
  t_hat: BOTH(1.4, [0.25, { L: [-0.05, 0.36, -0.2], R: [0.2, -0.3, -0.24], tip: [0, 0.6, -0.8] }], [0.5, { L: [-0.05, 0.3, -0.26], nod: -0.4, lean: 0.24, side: 0.1 }], [0.7, { L: [-0.22, 0.32, -0.36], nod: 0.1, lean: 0 }]),
  t_still: BOTH(1.6, [0.3, { nod: 0.06, side: 0.3, twist: 0.2 }], [0.65, { nod: 0.06, side: 0.3, twist: 0.2, R: [0.04, 0.18, -0.34], tip: [0, 0.1, -1] }]),
  t_plant: BOTH(1.3, [0.2, { R: [0.24, 0.16, -0.32], tip: [0, 1, -0.05], L: [-0.2, -0.4, 0], dip: 0 }], [0.34, { R: [0.24, -0.14, -0.32], tip: [0, 1, -0.05], dip: 0.03 }], [0.52, { R: [0.24, 0.16, -0.32] }], [0.66, { R: [0.24, -0.14, -0.32], dip: 0.03, jaw: 0.5 }]),
  t_giggle: BOTH(1.5, ...beat(5, { y: 0.1, side: 0.16, jaw: 0.6, R: [0.3, 0.24, -0.3], L: [-0.2, 0.2, -0.3] }, { y: 0, side: -0.16, jaw: 0.2, R: [0.34, 0.08, -0.3], L: [-0.24, 0.05, -0.3] }), [0.9, { y: 0 }]),
  t_bang: BOTH(1.6, ...beat(3, { R: [-0.02, -0.06, -0.52], tip: [-0.8, 0.4, -0.5], L: [-0.1, -0.1, -0.42], lean: 0.12 }, { R: [0.42, 0.1, -0.25], tip: [0.3, 0.9, -0.2], L: [-0.1, -0.06, -0.44], lean: 0 })),
  t_creep: BOTH(1.6, [0.3, { dip: 0.16, side: 0.4, nod: 0.3, R: [0.06, 0.16, -0.32], tip: [-1, 0.1, -0.1], L: [-0.44, -0.3, -0.1] }], [0.6, { side: -0.35, R: [-0.1, 0.17, -0.3], tip: [-1, 0.1, 0.1], nod: 0.2 }], [0.75, { side: 0, dip: 0.12 }]),
  t_pray: BOTH(2.2, [0.3, { R: [0.42, 0.42, -0.1], L: [-0.42, 0.42, -0.1], tip: [0, 1, 0], lean: -0.25, nod: 0.5, jaw: 0.3 }], [0.7, { R: [0.46, 0.46, -0.06], L: [-0.46, 0.46, -0.06], turn: TAU }], [0.85, { turn: TAU }]),
  t_salute: BOTH(1.5, [0.28, { R: [0.02, 0.02, -0.34], tip: [0, 1, -0.02], L: [-0.1, -0.4, 0.18], lean: -0.05 }], [0.55, { R: [0.02, 0.04, -0.34], tip: [0, 1, -0.02], nod: -0.25 }], [0.72, { R: [0.5, -0.3, -0.2], tip: [0.7, -0.6, -0.5], nod: 0.05 }]),
  t_beat: BOTH(1.7, ...beat(4, { L: [-0.02, 0.0, -0.24], R: [0.4, -0.05, -0.2], lean: -0.1, jaw: 0.7 }, { L: [-0.45, 0.15, -0.3], R: [0.3, -0.05, -0.2], lean: -0.22, jaw: 0.5 })),
  // the special moves
  s_scissor: { d: 0.8, hit: 0.56, f: track([0, { ...rest, y: 0, flip: 0, tuck: 0 }], [0.18, { dip: 0.2, lean: 0.3 }], [0.42, { dip: 0, flip: -3.2, tuck: 1, y: 0.7, R: [0.4, 0.4, 0], L: [-0.4, 0.4, 0] }], [0.56, { flip: -TAU, tuck: 0, y: 0.1, R: [-0.2, -0.05, -0.5], L: [0.2, -0.05, -0.5], tip: [-0.6, -0.3, -1], lean: 0.3, dip: 0.15 }], [0.72, { flip: -TAU, y: 0, R: [0.5, -0.1, -0.2], L: [-0.5, -0.1, -0.2], tip: [1, 0, -0.2], dip: 0.2 }], [1, { ...rest, flip: -TAU, y: 0, tuck: 0 }]) },
  s_hip: { d: 1.3, hit: 0.35, f: track([0, rest], [0.3, { R: [0.2, -0.2, -0.24], L: [0.08, -0.16, -0.5], tip: [-0.1, 0.05, -1], lean: -0.05, dip: 0.08, twist: -0.4 }], [0.85, { R: [0.2, -0.2, -0.24], L: [0.08, -0.16, -0.5], tip: [-0.1, 0.05, -1], twist: 0.2 }], [1, rest]) },
  s_flykick: { ...MOVES.m_flykick },
});
for (const k of ['s_scissor', 's_hip', 's_flykick']) MOVES[k].two ||= MOVES[k].f;

/** One special move for each kind. c holds the tools of the fight. Each gets the soldier and what to call at the end. */
export function createTricks(c) {
  const { V3, F, act, swing, hop, fire, hit, later, sound, bonePos, dust, ring, spark, burst, lob, far, alive, foes, puff } = c, G = (e) => SOULS[e.kind].glow, hand = (e, s = 'R') => bonePos(e.body, 'hand' + s, new V3());
  return {
    sword: { every: 6, from: 2.4, to: 4.6, go(e, end) { sound('grunt', e.pos, { rate: 1.4 }); hop(e, -(far(e) - e.reach - 0.7), 0.5, 1); swing(e, 's_scissor', { dmg: 1.35, more: 0.7, after: () => swing(e, 'back', { pace: 1.6, dmg: 0.6, after: end(1.4) }) }); spark(e.at_(), 0.8, G(e), 0.25); } },
    axe: { every: 7, from: 3, to: 7.5, go(e, end) { sound('shriek', e.pos, { rate: 0.8 }); act(e, 'hurl', { pace: 1.1, land: () => { fire(e, hand(e), { speed: 9, dmg: e.dmg, look: 'axe', spin: 16, size: 1 }); sound('whoosh', e.pos, { rate: 0.7, volume: 1.2 }); }, done: end(0.8) }); } },
    gun: { every: 8, from: 3, to: 8, go(e, end) { act(e, 's_hip', { land: () => { for (let i = 0; i < 3; i++) later(i * 0.17, () => { if (!alive(e)) return; const p = hand(e, 'L'); c.shot(p); spark(p, 0.6, G(e), 0.1); fire(e, p, { speed: 19, dmg: e.dmg * 0.5, size: 0.8, color: G(e), wide: 0.3 }); }); }, done: () => act(e, 't_hat', { pace: 1.3, done: end(1.6) }) }); } },
    archer: { every: 8, from: 3.6, to: 9, go(e, end) { hop(e, 0.8, 0.5, 1); act(e, 'draw', { pace: 1.35, land: () => { sound('string', e.pos, {}); for (let i = -1; i < 2; i++) { const p = hand(e, 'L'); p.x += i * 0.18; fire(e, p, { speed: 9.5 + Math.abs(i), dmg: e.dmg * 0.55, look: 'arrow', color: G(e), wide: 0.1 + Math.abs(i) * 0.25 }); } }, done: end(1.8) }); } },
    spear: { every: 7, from: 2, to: 4, go(e, end) { sound('grunt', e.pos, { rate: 0.8 }); hop(e, -(far(e) - e.reach - 0.5), 0.45, 1); act(e, 's_flykick', { land: () => hit(e, e.reach + 1.2, Math.round(e.dmg * 0.8), 'thud'), done: () => swing(e, 'thrust', { pace: 1.4, more: 1.2, after: end(1.3) }) }); } },
    bomber: { every: 9, from: 3.4, to: 8, go(e, end) { act(e, 't_giggle', { pace: 1.4, done: () => act(e, 'hurl', { pace: 1.2, land: () => { lob(e); later(0.18, () => alive(e) && lob(e)); }, done: end(2.4) }) }); } },
    shield: { every: 8, from: 2.2, to: 5.5, go(e, end) { sound('clank', e.pos, { rate: 0.6, volume: 1.4 }); act(e, 't_bang', { pace: 1.7, done: () => { e.dash = 6.5; sound('bellow', e.pos, { rate: 1.2 }); swing(e, 'bash', { pace: 0.75, dmg: 1.4, more: 0.7, after: () => { dust(new V3(e.x, F, e.z), 1.2); end(1.6)(); } }); } }); } },
    stalker: { every: 6, from: 2, to: 6, go(e, end) { puff(e); hop(e, 1.6, 0.6, 1, e.side * 0.8); act(e, 'm_flipkick', { land: () => { sound('whoosh', e.pos, { rate: 1.6 }); for (let i = -1; i < 2; i++) fire(e, e.at_().add(new V3(i * 0.2, 0.2, 0)), { speed: 13, dmg: e.dmg * 0.45, look: 'sickle', spin: 14, wide: 0.1 + Math.abs(i) * 0.3 }); }, done: end(1.2) }); } },
    mage: { every: 9, from: 3, to: 9, go(e, end) { sound('zap', e.pos, { rate: 0.4, volume: 1 }); act(e, 't_pray', { land: () => { ring(e.x, e.z, 2, G(e), 1); for (let i = 0; i < 5; i++) later(i * 0.2, () => { if (!alive(e)) return; const a = i / 5 * TAU, p = e.at_().add(new V3(Math.cos(a) * 0.9, 0.7 + Math.sin(a) * 0.7, 0)); spark(p, 0.7, G(e), 0.2); fire(e, p, { speed: 6.5, dmg: e.dmg * 0.45, size: 1.9, color: G(e), wide: 0.35 }); sound('zap', p, { rate: 1 + i * 0.1, volume: 0.5 }); }); }, done: end(2) }); } },
    captain: { every: 10, from: 2, to: 8, go(e, end) { sound('horn', e.pos, { rate: 1.3, volume: 0.8 }); act(e, 'roar', { land: () => { ring(e.x, e.z, 3.4, G(e), 0.9); for (const f of foes()) if (f !== e && !f.gone && f.state !== 'rise') { f.rest = Math.min(f.rest, 0.2); f.urge = 5; burst(f.at_(), G(e), 10, 1.4); } }, done: end(0.3) }); } },
    brute: { every: 9, from: 2.6, to: 7, go(e, end) { sound('bellow', e.pos, { rate: 0.7, volume: 1.3 }); hop(e, -Math.max(0, far(e) - e.reach - 1), 0.85, 1); act(e, 'smash', { two: true, pace: 1.5, land: () => { dust(new V3(e.x, F, e.z), 3); ring(e.x, e.z, 3, G(e), 0.7); burst(new V3(e.x, F + 0.1, e.z), G(e), 50, 4); c.shake(0.4); sound('thud', e.pos, { rate: 0.5, volume: 1.6 }); hit(e, e.reach + 1.9, Math.round(e.dmg * 0.9)); }, done: end(2) }); } },
  };
}
