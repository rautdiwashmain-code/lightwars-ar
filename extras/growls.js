// The voices and blows of Adventure, worked out in code: no recordings, no music. Each sound is drawn once and then played at changing pitch and place.
const TAU = Math.PI * 2, SR = 24000;
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
const env = (t, a, d, end) => Math.min(1, t / a) * Math.min(1, Math.max(0, (end - t) / d)), mix = (a, b, k) => a + (b - a) * Math.min(1, Math.max(0, k));
/** A filter that lets one band through. f may change on every sample. */
const band = (q) => { let lo = 0, bp = 0; return (x, f) => { const g = 2 * Math.sin(Math.PI * Math.min(f, SR / 6.5) / SR); lo += g * bp; const hi = x - lo - bp / q; bp += g * hi; return bp; }; };
const low = () => { let y = 0; return (x, f) => (y += (1 - Math.exp(-TAU * f / SR)) * (x - y)); };
const draw = (s, f) => { const n = Math.round(s * SR), out = new Float32Array(n); let top = 1e-6; for (let i = 0; i < n; i++) { out[i] = f(i / SR, i); top = Math.max(top, Math.abs(out[i])); } for (let i = 0; i < n; i++) out[i] *= 0.92 / top; return out; };

/** A throat: a rough buzz and breath through three moving resonances. */
function throat({ s, pitch, rough = 0.5, breath = 0.3, form, loud, drive = 2.2, pulse = 0 }) {
  const b = [band(6), band(7), band(8)], lp = low(); let ph = 0, wob = 0, cr = 1;
  return draw(s, (t) => {
    const k = t / s; wob += (rnd() - wob) * 0.004; const f0 = pitch(k) * (1 + wob * rough * 2.2 + 0.02 * Math.sin(TAU * 5.3 * t)); ph += f0 / SR; if (ph >= 1) { ph -= 1; cr = 1 - rough * (0.5 + 0.5 * rnd()) * 0.9; }
    const buzz = (Math.exp(-ph * 7) - 0.14) * cr, am = pulse ? 0.45 + 0.55 * Math.max(0, Math.sin(TAU * pulse * t + wob * 9)) : 1, x = (buzz * (1 - breath) + rnd() * breath * 0.45) * am, F = form(k);
    let y = b[0](x, F[0]) + b[1](x, F[1]) * 0.6 + b[2](x, F[2]) * 0.3 + lp(x, 180) * 0.5; y = Math.tanh(y * drive); return y * loud(t, k);
  });
}
const MAKE = {
  groan: () => throat({ s: 1.5, pitch: (k) => mix(92, 68, k) + 12 * Math.sin(k * 5), rough: 0.75, breath: 0.35, form: (k) => [mix(340, 620, Math.sin(k * Math.PI)), mix(800, 1050, k), 2300], loud: (t) => env(t, 0.22, 0.6, 1.5) }),
  moan: () => throat({ s: 1.9, pitch: (k) => mix(76, 58, k), rough: 0.9, breath: 0.5, form: (k) => [mix(520, 300, k), mix(980, 700, k), 2100], loud: (t) => env(t, 0.35, 0.8, 1.9) }),
  shriek: () => throat({ s: 0.9, pitch: (k) => mix(230, 330, Math.sin(k * 3)), rough: 0.95, breath: 0.45, form: (k) => [mix(700, 1000, k), 1700, 3100], loud: (t) => env(t, 0.05, 0.35, 0.9), drive: 4 }),
  dying: () => throat({ s: 1.2, pitch: (k) => mix(120, 48, k), rough: 0.9, breath: 0.5, form: (k) => [mix(700, 280, k), mix(1150, 700, k), 2200], loud: (t) => env(t, 0.03, 0.8, 1.2) }),
  grunt: () => throat({ s: 0.34, pitch: (k) => mix(165, 105, k), rough: 0.4, breath: 0.4, form: (k) => [mix(640, 420, k), 1150, 2500], loud: (t) => env(t, 0.015, 0.2, 0.34), drive: 3 }),
  growl: () => throat({ s: 1.8, pitch: (k) => 44 + 9 * Math.sin(k * 7), rough: 0.9, breath: 0.4, form: (k) => [240 + 60 * Math.sin(k * 6), 520, 1300], loud: (t) => env(t, 0.3, 0.7, 1.8), pulse: 24 }),
  roar: () => throat({ s: 1.7, pitch: (k) => mix(70, 118, Math.sin(Math.min(1, k * 1.6) * Math.PI / 2)) * mix(1, 0.6, k * k), rough: 0.95, breath: 0.5, form: (k) => [mix(330, 760, Math.sin(k * Math.PI)), mix(800, 1250, Math.sin(k * Math.PI)), 2500], loud: (t) => env(t, 0.09, 0.8, 1.7), drive: 6, pulse: 31 }),
  bellow: () => throat({ s: 1.6, pitch: (k) => mix(38, 30, k), rough: 0.6, breath: 0.35, form: () => [150, 360, 900], loud: (t) => env(t, 0.12, 0.8, 1.6), drive: 5, pulse: 19 }),
  hiss: () => { const b = band(1.4), c = band(3); return draw(1.1, (t) => { const x = rnd(); return (b(x, 4200) + c(x, 2600 + 500 * Math.sin(t * 40)) * 0.5) * env(t, 0.08, 0.6, 1.1) * (0.75 + 0.25 * Math.sin(t * 95)); }); },
  snap: () => { const l = low(), b = band(4); return draw(0.3, (t) => { const c = Math.exp(-t * 55), x = rnd(); return Math.sin(TAU * (90 * t + 9 * Math.exp(-t * 30))) * Math.exp(-t * 16) + b(x, 1900) * c * 1.6 + l(x, 700) * Math.exp(-t * 20) * (Math.sin(t * 260) > 0 ? 1.4 : 0.3); }); },
  cut: () => { const b = band(2.2), l = low(); return draw(0.28, (t) => { const x = rnd(); return b(x, mix(5200, 900, t / 0.16)) * Math.exp(-t * 17) + l(x, 420) * Math.exp(-Math.abs(t - 0.05) * 34) * 2.4; }); },
  thud: () => { const l = low(); return draw(0.4, (t) => Math.sin(TAU * (58 * t + 4.5 * (1 - Math.exp(-t * 26)))) * Math.exp(-t * 11) * 1.3 + l(rnd(), 900) * Math.exp(-t * 32) * 2.2); },
  step: () => { const l = low(); return draw(0.2, (t) => l(rnd(), 300) * Math.exp(-t * 26) * 3 + Math.sin(TAU * 64 * t) * Math.exp(-t * 32)); },
  clank: () => draw(0.6, (t) => [620, 1130, 1810, 2690, 3950].reduce((s, f, i) => s + Math.sin(TAU * f * t + i) * Math.exp(-t * (7 + i * 5)) / (1 + i * 0.6), 0) + rnd() * Math.exp(-t * 80)),
  dirt: () => { const l = low(), b = band(1.5); let k = 0; return draw(1.2, (t) => { if (Math.random() < 0.0035) k = 0.4 + 0.6 * Math.random(); k *= 0.9965; const x = rnd(); return (l(x, 130) * 4 + b(x, 1300) * k * 0.9) * env(t, 0.05, 0.7, 1.2); }); },
  whoosh: () => { const b = band(1.8); return draw(0.36, (t) => b(rnd(), 500 + 2100 * Math.sin(t / 0.36 * Math.PI)) * Math.sin(t / 0.36 * Math.PI) ** 2); },
  whistle: () => { let p = 0; const b = band(6); return draw(1.15, (t) => { const f = mix(1900, 520, (t / 1.15) ** 1.5); p += f / SR; return (Math.sin(TAU * p) * 0.5 + b(rnd(), f) * 0.9) * env(t, 0.25, 0.06, 1.15) * (0.3 + 0.7 * t / 1.15); }); },
  poof: () => { const l = low(); return draw(0.5, (t) => l(rnd(), mix(1500, 200, t / 0.4)) * env(t, 0.01, 0.4, 0.5) * Math.exp(-t * 5)); },
  roll: () => { const b = band(2.5), l = low(); return draw(0.7, (t) => { const r = Math.max(0, Math.sin(TAU * 15 * t)) ** 3, x = rnd(); return (b(x, 1700) * r * 0.7 + l(x, 260) * 1.5) * env(t, 0.06, 0.3, 0.7); }); },
  crew: () => { let p = 0; const b = band(5), c = band(6); return draw(0.62, (t) => { const n = Math.floor(t / 0.13), u = (t % 0.13) / 0.13, f = [620, 860, 700, 980, 760][n % 5] * (1 + 0.35 * Math.sin(u * Math.PI)); p += f / SR; p %= 1; const x = Math.exp(-p * 5) - 0.19 + rnd() * 0.06; return (b(x, 1300 + 700 * Math.sin(u * 3 + n)) + c(x, 2900) * 0.6) * Math.sin(Math.min(1, u * 1.15) * Math.PI) ** 0.6 * env(t, 0.01, 0.05, 0.62); }); },
  lead: () => { const l = low(); return draw(0.3, (t) => Math.tanh(l(rnd(), mix(5200, 500, t / 0.1)) * 6) * Math.exp(-t * 15) + Math.sin(TAU * 74 * t) * Math.exp(-t * 16) * 0.8); },
  string: () => draw(0.35, (t) => Math.sin(TAU * (190 * t - 60 * t * t)) * Math.exp(-t * 14) + rnd() * Math.exp(-t * 60) * 0.5),
  gate: () => { const b = band(3), l = low(); let p = 0; return draw(1.5, (t) => { p += mix(110, 330, t / 0.9) / SR; const x = rnd(); return (Math.sin(TAU * p) * 0.35 + Math.sin(TAU * p * 1.503) * 0.25 + Math.sin(TAU * p * 3.01) * 0.12 * (0.5 + 0.5 * Math.sin(t * 60)) + b(x, mix(600, 3600, t / 0.8)) * 0.8 + l(x, 200) * 1.4) * env(t, 0.25, 0.9, 1.5); }); },
  horn: () => { const l = low(); let p = 0; return draw(2.6, (t) => { const f = (t < 0.42 ? 98 : 147) * (1 + 0.004 * Math.sin(TAU * 5 * t)) * (1 - 0.03 * Math.exp(-t * 14)); p += f / SR; let s = 0; for (let h = 1; h < 9; h++) s += Math.sin(TAU * p * h) / h; return Math.tanh(l(s + rnd() * 0.05, 500 + 1500 * env(t, 0.5, 1, 2.6)) * 1.8) * env(t, 0.06, 0.9, 2.6); }); },
  zap: () => { let p = 0; return draw(0.45, (t) => { p += mix(1500, 210, t / 0.3) / SR; return (Math.sin(TAU * p + 3 * Math.sin(TAU * p * 2.51)) * 0.8 + rnd() * 0.15) * env(t, 0.01, 0.3, 0.45); }); },
};
export const SOUNDS = Object.keys(MAKE), RATE = SR;
export const wave = (name) => MAKE[name]();

export function createGrowls({ snd, eye }) {
  const kept = {}, last = {}; let busy = 0;
  return {
    /** Draws the next sound that is still missing. Answers false when all are ready. */
    ready() { const c = snd.ctx, n = SOUNDS.find((x) => !kept[x]); if (!c || !n) return false; const w = wave(n), b = c.createBuffer(1, w.length, SR); b.getChannelData(0).set(w); kept[n] = b; return true; },
    log: null,
    play(name, pos, { volume = 1, rate = 1, gap = 0.05 } = {}) {
      const now = performance.now() / 1000; this.log?.(name, pos, volume, rate); const c = snd.ctx; if (!snd.on || !c || !snd.out || !kept[name] || now - (last[name] || -9) < gap || busy > 14) return; last[name] = now;
      const d = pos ? pos.distanceTo(eye()) : 1.5, s = c.createBufferSource(), g = c.createGain(); s.buffer = kept[name]; s.playbackRate.value = rate * (0.94 + Math.random() * 0.12); g.gain.value = volume * Math.min(1, 2.6 / (1.2 + d)); s.connect(g); let out = g;
      if (pos && c.createStereoPanner) { out = c.createStereoPanner(); out.pan.value = snd.pan(pos) * 0.85; g.connect(out); } out.connect(snd.out); busy++; s.onended = () => busy--; s.start();
    },
  };
}
