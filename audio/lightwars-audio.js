/*
 * LightWars audio: every sound and every bar of music is synthesized here, in code.
 * No asset files, no network, no dependencies. Load it as a plain <script>, or inline it.
 *
 *   LWAudio.unlock()                          call inside a click/touchend handler (Start button)
 *   LWAudio.play(name, {pan, volume, rate})   one-shot. pan -1 (left) .. 1 (right)
 *   const h = LWAudio.loop(name, {...})       looping sound. h.set({pan, volume, rate}); h.stop()
 *   LWAudio.music('menu'|'battle'|'boss'|'off')
 *   LWAudio.intensity(0..1)                   brings in the drive and lead layers of battle/boss music
 *   LWAudio.setVolume({master, sfx, music})   each 0..1
 *   LWAudio.setMuted(true|false)
 *   LWAudio.ready                             promise: all sounds rendered
 *   LWAudio.session(type)                     iOS audio session, default 'playback' (plays with the
 *                                             ring switch on silent). Use 'play-and-record' if the
 *                                             page also records from the microphone.
 *
 * Every call is safe at any time: before unlock, before rendering ends, or with no audio at all.
 */
(function (root) {
  'use strict';

  /* ------------------------------------------------------------------------------------------
   * Synthesis. Self-contained: this function's source is also what runs inside the worker.
   * ---------------------------------------------------------------------------------------- */
  function createSynth() {
    const TAU = Math.PI * 2;
    const SFX_RATE = 44100;
    const MUSIC_RATE = 32000;
    let sr = SFX_RATE;
    let seed = 1;

    function rand() { // mulberry32: same seed, same sound
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    const buf = (seconds) => new Float32Array(Math.round(seconds * sr));
    const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

    function blep(p, dp) { // softens the step in saw/pulse waves so high notes do not alias
      if (p < dp) { p /= dp; return p + p - p * p - 1; }
      if (p > 1 - dp) { p = (p - 1) / dp; return p * p + p + p + 1; }
      return 0;
    }
    function wave(type, p, dp) {
      if (type === 'sine') return Math.sin(TAU * p);
      if (type === 'tri') return 1 - 4 * Math.abs(p - 0.5);
      if (type === 'saw') return 2 * p - 1 - blep(p, dp);
      let q = p + 0.5; if (q >= 1) q -= 1; // square
      return (p < 0.5 ? 1 : -1) + blep(p, dp) - blep(q, dp);
    }
    // Linear attack, exponential decay (k = steepness), optional sustain hold, short closing fade.
    function envelope(t, d, a, k, hold) {
      if (t < a) return t / a;
      const x = t < hold ? 0 : (t - Math.max(a, hold)) / (d - Math.max(a, hold));
      return Math.exp(-k * x) * Math.min(1, (d - t) / Math.min(0.006, d * 0.2));
    }
    function makeFilter() { // state variable filter: low, band and high outputs
      let l = 0, b = 0;
      return function (x, freq, q, mode) {
        const g = Math.tan(Math.PI * clamp(freq, 20, sr * 0.45) / sr);
        const r = 1 / q;
        const h = (x - (r + g) * b - l) / (1 + g * (g + r));
        const bp = g * h + b; b = g * h + bp;
        const lp = g * bp + l; l = g * bp + lp;
        return mode === 'hp' ? h : mode === 'bp' ? bp * r : lp;
      };
    }

    // A pitched voice. f -> f2 sweeps exponentially; fm/fr add frequency modulation;
    // lp -> lp2 sweeps a low-pass; drive saturates. With wrap, tails fold back to the loop start.
    function tone(out, o) {
      const d = o.d, n = Math.round(d * sr), start = Math.round((o.t || 0) * sr);
      const f = o.f, f2 = o.f2 || f, sweep = o.sweep || 1, g = o.g === undefined ? 1 : o.g;
      const a = o.a || 0.002, k = o.k === undefined ? 5 : o.k, hold = o.hold || 0;
      const type = o.w || 'sine', filt = o.lp ? makeFilter() : null, lp2 = o.lp2 || o.lp;
      const vib = o.vib || 0, vr = o.vr || 6, fm = o.fm || 0, fr = o.fr || 1;
      let p = o.p || 0, m = 0;
      for (let i = 0; i < n; i++) {
        let j = start + i;
        if (o.wrap) j %= out.length; else if (j >= out.length) break;
        const t = i / sr, x = i / n;
        let hz = f * Math.pow(f2 / f, Math.pow(x, 1 / sweep));
        if (vib) hz *= 1 + vib * Math.sin(TAU * vr * t);
        m += hz * fr / sr; m -= Math.floor(m);
        if (fm) hz *= 1 + fm * (1 - x) * Math.sin(TAU * m);
        const dp = Math.min(0.49, Math.abs(hz) / sr);
        p += hz / sr; p -= Math.floor(p);
        let s = wave(type, p, dp);
        if (filt) s = filt(s, o.lp * Math.pow(lp2 / o.lp, x), o.q || 0.8, 'lp');
        s *= envelope(t, d, a, k, hold);
        if (o.drive) s = Math.tanh(s * o.drive);
        out[j] += s * g;
      }
    }
    // Filtered noise. mode lp/bp/hp, cutoff f -> f2.
    function noise(out, o) {
      const d = o.d, n = Math.round(d * sr), start = Math.round((o.t || 0) * sr);
      const f = o.f, f2 = o.f2 || f, g = o.g === undefined ? 1 : o.g, sweep = o.sweep || 1;
      const a = o.a || 0.001, k = o.k === undefined ? 5 : o.k, filt = makeFilter();
      for (let i = 0; i < n; i++) {
        let j = start + i;
        if (o.wrap) j %= out.length; else if (j >= out.length) break;
        const x = i / n;
        let s = filt(rand() * 2 - 1, f * Math.pow(f2 / f, Math.pow(x, 1 / sweep)), o.q || 0.8, o.m || 'lp');
        s *= envelope(i / sr, d, a, k, o.hold || 0);
        if (o.drive) s = Math.tanh(s * o.drive);
        out[j] += s * g;
      }
    }
    // Small room: four feedback echoes with damping.
    function room(out, amount, size) {
      const dry = out.slice();
      for (const ms of [29.7, 37.1, 41.1, 53.9]) {
        const len = Math.round(ms * (size || 1) * sr / 1000), line = new Float32Array(len);
        let damp = 0;
        for (let i = 0, w = 0; i < out.length; i++, w = (w + 1) % len) {
          const e = line[w];
          damp += (e - damp) * 0.45;
          line[w] = dry[i] + damp * 0.76;
          out[i] += e * amount * 0.4;
        }
      }
    }
    function finish(out, peak, looped) { // remove DC, set level, avoid clicks at the edges
      let mean = 0, top = 0;
      for (let i = 0; i < out.length; i++) mean += out[i];
      mean /= out.length;
      for (let i = 0; i < out.length; i++) { out[i] -= mean; top = Math.max(top, Math.abs(out[i])); }
      const s = peak / (top || 1), inN = Math.round(0.0008 * sr), outN = Math.min(out.length >> 2, Math.round(0.03 * sr));
      for (let i = 0; i < out.length; i++) {
        out[i] *= s;
        if (!looped) out[i] *= Math.min(1, i / inN, (out.length - 1 - i) / outN);
      }
      return out;
    }

    /* Sound effects. iPhone speakers barely reproduce anything under about 200 Hz, so every
     * heavy sound carries saturated midrange as well as the low end headphones will play. */
    const boom = (o, s) => {
      tone(o, { d: 0.9 * s, f: 190, f2: 34, sweep: 2.2, g: 1, k: 4, drive: 2.4 });
      noise(o, { d: 1.3 * s, f: 5200, f2: 160, sweep: 2, g: 1.1, k: 5.5, drive: 2.2 });
      noise(o, { d: 0.09, f: 2600, m: 'bp', g: 1.1, k: 5 });
      noise(o, { d: 0.8 * s, f: 1500, f2: 480, m: 'bp', g: 1.3, k: 4.5, drive: 2 });
      for (let i = 0; i < 9; i++) { // falling debris
        noise(o, { t: 0.14 + rand() * 0.75 * s, d: 0.03 + rand() * 0.05, f: 900 + rand() * 2600, m: 'bp', q: 3, g: 0.35 * (1 - i / 12) });
      }
    };
    const chord = (o, t, d, notes, extra) => notes.forEach((f) => tone(o, Object.assign({ t, d, f, w: 'saw', lp: 3200, lp2: 700, g: 0.3, k: 3, a: 0.008 }, extra)));

    const SFX = {
      // Your weapon: bright crack, falling beam, short body.
      fire: { d: 0.3, peak: 0.72, takes: 3, make(o, v) {
        const r = 1 + (v - 1) * 0.045;
        tone(o, { d: 0.2, f: 2900 * r, f2: 260 * r, sweep: 2.6, w: 'saw', lp: 9000, lp2: 1200, g: 0.7, k: 5 });
        tone(o, { d: 0.16, f: 1900 * r, f2: 180, sweep: 2.4, fm: 0.8, fr: 1.5, g: 0.6, k: 5 });
        tone(o, { d: 0.12, f: 420, f2: 90, w: 'tri', g: 0.7, k: 4, drive: 2 });
        noise(o, { d: 0.035, f: 5200, m: 'hp', g: 0.55 });
        room(o, 0.22, 0.6);
      } },
      // Drone shot: lower, buzzier and hollow, so you can tell incoming from outgoing.
      fire_enemy: { d: 0.34, peak: 0.6, takes: 2, make(o, v) {
        const r = 1 + v * 0.07;
        tone(o, { d: 0.26, f: 980 * r, f2: 210 * r, sweep: 1.6, w: 'square', lp: 3000, lp2: 600, q: 3, g: 0.6, k: 4 });
        tone(o, { d: 0.24, f: 660 * r, f2: 150, fm: 1.4, fr: 0.51, g: 0.5, k: 4 });
        room(o, 0.25, 0.8);
      } },
      fire_boss: { d: 0.8, peak: 0.82, make(o) {
        tone(o, { d: 0.6, f: 620, f2: 55, sweep: 1.8, w: 'saw', lp: 4200, lp2: 260, q: 2, g: 0.8, k: 4, drive: 2.6 });
        tone(o, { d: 0.5, f: 310, f2: 60, fm: 2, fr: 0.37, g: 0.7, k: 4 });
        noise(o, { d: 0.3, f: 3800, f2: 300, g: 0.6 });
        room(o, 0.3, 1.1);
      } },
      // Hit confirmation has to read instantly under everything else: two quick high ticks.
      hit: { d: 0.16, peak: 0.62, takes: 2, make(o, v) {
        const r = v ? 1.06 : 1;
        tone(o, { d: 0.05, f: 1760 * r, w: 'tri', g: 0.8 });
        tone(o, { t: 0.034, d: 0.1, f: 2640 * r, w: 'tri', g: 0.9, k: 4 });
        noise(o, { d: 0.05, f: 3400, m: 'bp', g: 0.6 });
      } },
      hit_armor: { d: 0.36, peak: 0.6, make(o) {
        [520, 1187, 1893, 2741].forEach((f, i) => tone(o, { d: 0.32 - i * 0.05, f, g: 0.5 / (i * 0.6 + 1), k: 5 }));
        noise(o, { d: 0.04, f: 2400, m: 'bp', g: 0.9 });
      } },
      crit: { d: 0.42, peak: 0.74, make(o) {
        [1318.5, 1975.5, 2637].forEach((f, i) => tone(o, { t: i * 0.036, d: 0.3, f, w: 'tri', g: 0.7, k: 5 }));
        tone(o, { d: 0.16, f: 500, f2: 110, w: 'saw', lp: 2600, g: 0.7, drive: 2 });
        noise(o, { d: 0.09, f: 4200, m: 'bp', g: 0.7 });
        room(o, 0.2, 0.7);
      } },
      // You are hit: dull thud and a sour electric buzz.
      hurt: { d: 0.5, peak: 0.84, make(o) {
        tone(o, { d: 0.26, f: 300, f2: 62, sweep: 2, g: 1, drive: 2.6 });
        tone(o, { d: 0.36, f: 233, f2: 150, w: 'square', lp: 4200, lp2: 1100, vib: 0.07, vr: 31, g: 0.75, k: 3.5 });
        tone(o, { d: 0.36, f: 494, f2: 316, w: 'saw', lp: 4200, lp2: 1100, g: 0.5, k: 3.5 });
        noise(o, { d: 0.12, f: 1500, g: 0.8 });
      } },
      shield_break: { d: 1.0, peak: 0.78, make(o) {
        noise(o, { d: 0.3, f: 6000, f2: 1200, m: 'bp', g: 0.9 });
        for (let i = 0; i < 16; i++) tone(o, { t: rand() * rand() * 0.45, d: 0.12 + rand() * 0.25, f: 1500 + rand() * 4200, g: 0.28, k: 6 });
        tone(o, { d: 0.7, f: 900, f2: 70, w: 'saw', lp: 3200, lp2: 300, g: 0.6, k: 4 });
        room(o, 0.3, 1);
      } },
      rocket_launch: { d: 1.2, peak: 0.82, make(o) {
        tone(o, { d: 0.22, f: 260, f2: 60, g: 0.9, drive: 2.5 });
        noise(o, { d: 1.15, f: 700, f2: 3400, m: 'bp', q: 0.9, a: 0.02, g: 1.2, k: 3.2, drive: 1.8 });
        noise(o, { d: 0.9, f: 900, f2: 240, g: 0.9, k: 3 });
        tone(o, { d: 0.9, f: 190, f2: 520, w: 'saw', lp: 1500, vib: 0.03, vr: 38, g: 0.25, k: 3 });
      } },
      explosion: { d: 1.7, peak: 0.95, takes: 2, make(o, v) { boom(o, 1 + v * 0.12); room(o, 0.3, 1.5); } },
      grenade_throw: { d: 0.34, peak: 0.5, make(o) {
        noise(o, { d: 0.3, f: 500, f2: 2600, m: 'bp', q: 1.6, a: 0.09, g: 1, k: 4 });
        tone(o, { d: 0.04, f: 2100, w: 'square', lp: 5000, g: 0.25 });
      } },
      grenade_bounce: { d: 0.2, peak: 0.5, make(o) {
        [740, 1630, 2480].forEach((f, i) => tone(o, { d: 0.15 - i * 0.03, f, g: 0.6 / (i + 1), k: 6 }));
        tone(o, { d: 0.06, f: 260, f2: 120, g: 0.8 });
      } },
      grenade_explode: { d: 1.35, peak: 0.95, make(o) {
        boom(o, 0.75);
        for (let i = 0; i < 3; i++) tone(o, { t: i * 0.05, d: 0.35, f: 1700 - i * 420, f2: 160, w: 'saw', lp: 5000, lp2: 500, g: 0.4 });
        room(o, 0.3, 1.2);
      } },
      // Crack, then the ringing ears. The player also muffles everything else for a moment.
      flash_bang: { d: 2.4, peak: 0.88, make(o) {
        noise(o, { d: 0.25, f: 9000, f2: 1800, g: 1.3, drive: 2.5, k: 6 });
        tone(o, { d: 0.18, f: 500, f2: 60, g: 0.9, drive: 2 });
        tone(o, { t: 0.03, d: 2.3, f: 3150, a: 0.03, g: 0.17, k: 3.5 });
        tone(o, { t: 0.03, d: 2.1, f: 3171, a: 0.03, g: 0.12, k: 3.5 });
      } },
      drone_spawn: { d: 0.75, peak: 0.55, make(o) {
        tone(o, { d: 0.55, f: 170, f2: 940, w: 'saw', lp: 700, lp2: 4200, q: 3, a: 0.06, g: 0.5, k: 2.5, vib: 0.05, vr: 24 });
        tone(o, { t: 0.4, d: 0.14, f: 1244.5, w: 'square', lp: 4000, g: 0.4, k: 4 });
        room(o, 0.35, 1);
      } },
      drone_die: { d: 1.05, peak: 0.86, takes: 2, make(o, v) {
        tone(o, { d: 0.65, f: 1250 - v * 190, f2: 75, sweep: 1.3, w: 'square', lp: 4200, lp2: 400, vib: 0.12, vr: 27, g: 0.5, k: 3.5 });
        tone(o, { t: 0.05, d: 0.5, f: 230, f2: 42, g: 0.9, drive: 2.4 });
        noise(o, { t: 0.05, d: 0.7, f: 4200, f2: 260, g: 0.9, k: 5, drive: 1.8 });
        for (let i = 0; i < 6; i++) noise(o, { t: 0.2 + rand() * 0.45, d: 0.025, f: 3000 + rand() * 3000, m: 'bp', q: 4, g: 0.4 });
        room(o, 0.22, 1);
      } },
      // Horn blast on a flattened second: something large has arrived.
      boss_spawn: { d: 3.0, peak: 0.92, make(o) {
        [[0, 1.0], [1.05, 1.8]].forEach(([t, d], i) => {
          [73.4, 110, 146.8, 147.9, 155.6].forEach((f) => tone(o, { t, d, f: f * (i ? 0.944 : 1), w: 'saw', lp: 500, lp2: 1900, a: 0.05, hold: d * 0.55, k: 5, g: 0.42 }));
          tone(o, { t, d: 0.6, f: 160, f2: 36, g: 1.1, drive: 2 });
          noise(o, { t, d: 0.5, f: 1800, f2: 200, g: 0.5 });
        });
        room(o, 0.4, 1.8);
      } },
      boss_charge: { d: 1.5, peak: 0.72, make(o) {
        tone(o, { d: 1.46, f: 95, f2: 1500, sweep: 0.55, w: 'saw', lp: 500, lp2: 6500, q: 2.5, a: 1.1, k: 1, g: 0.6 });
        tone(o, { d: 1.46, f: 190, f2: 3020, sweep: 0.55, a: 1.2, k: 1, g: 0.4, vib: 0.03, vr: 18 });
        noise(o, { d: 1.46, f: 500, f2: 6000, m: 'bp', a: 1.2, k: 1, g: 0.4 });
      } },
      boss_die: { d: 3.4, peak: 0.96, make(o) {
        tone(o, { d: 2.2, f: 700, f2: 38, sweep: 0.9, w: 'saw', lp: 3600, lp2: 200, vib: 0.09, vr: 15, g: 0.7, k: 2.5, drive: 1.6 });
        [0, 0.34, 0.6, 1.15].forEach((t, i) => {
          const b = buf(1.9); boom(b, i === 3 ? 1.35 : 0.6);
          const s = Math.round(t * sr), g = i === 3 ? 1.1 : 0.6;
          for (let j = 0; j < b.length && s + j < o.length; j++) o[s + j] += b[j] * g;
        });
        room(o, 0.35, 1.8);
      } },
      wave_start: { d: 1.3, peak: 0.74, make(o) {
        [[0, 164.8], [0.17, 164.8], [0.34, 246.9]].forEach(([t, f], i) => {
          chord(o, t, i === 2 ? 0.8 : 0.15, [f, f * 1.004, f * 2, f * 1.5], { k: i === 2 ? 3 : 2, g: 0.35 });
          tone(o, { t, d: 0.16, f: 180, f2: 55, g: 0.8, drive: 2 });
        });
        room(o, 0.35, 1.3);
      } },
      wave_clear: { d: 1.4, peak: 0.68, make(o) {
        [329.6, 415.3, 493.9, 659.3].forEach((f, i) => {
          tone(o, { t: i * 0.09, d: i === 3 ? 0.9 : 0.3, f, w: 'square', lp: 3600, lp2: 900, g: 0.4, k: 4 });
          tone(o, { t: i * 0.09, d: i === 3 ? 1 : 0.3, f: f * 2, w: 'tri', g: 0.35, k: 4 });
        });
        room(o, 0.35, 1.2);
      } },
      win: { d: 3.4, peak: 0.8, make(o) {
        [[0, 0.24, [329.6, 415.3, 493.9]], [0.26, 0.24, [329.6, 415.3, 493.9]], [0.52, 0.5, [440, 554.4, 659.3]],
          [1.04, 0.3, [493.9, 622.3, 740]], [1.36, 1.8, [329.6, 493.9, 659.3, 830.6, 164.8]]].forEach(([t, d, n]) => {
          chord(o, t, d, n, { hold: d * 0.4, k: 4, g: 0.3 });
          tone(o, { t, d: 0.18, f: 190, f2: 55, g: 0.7, drive: 2 });
          noise(o, { t, d: 0.1, f: 3000, m: 'hp', g: 0.2 });
        });
        [1318.5, 1661.2, 1975.5, 2637].forEach((f, i) => tone(o, { t: 1.5 + i * 0.09, d: 0.8, f, w: 'tri', g: 0.22 }));
        room(o, 0.4, 1.7);
      } },
      lose: { d: 3.0, peak: 0.76, make(o) {
        [[0, 0.5, 164.8], [0.5, 0.5, 155.6], [1.0, 1.8, 130.8]].forEach(([t, d, f]) =>
          chord(o, t, d, [f, f * 1.003, f * 1.189, f * 1.498], { lp: 1700, lp2: 260, hold: d * 0.4, a: 0.03, g: 0.36 }));
        tone(o, { t: 1, d: 1.7, f: 262, f2: 60, w: 'saw', lp: 1300, lp2: 180, g: 0.35, k: 3 });
        tone(o, { t: 1, d: 0.8, f: 150, f2: 32, g: 0.9, drive: 2 });
        room(o, 0.4, 1.8);
      } },
      aim_on: { d: 0.13, peak: 0.36, make(o) {
        tone(o, { d: 0.11, f: 720, f2: 1500, w: 'tri', g: 0.8, k: 3 });
        noise(o, { d: 0.02, f: 3600, m: 'bp', g: 0.6 });
      } },
      aim_off: { d: 0.13, peak: 0.32, make(o) { tone(o, { d: 0.11, f: 1300, f2: 600, w: 'tri', g: 0.8, k: 3 }); } },
      empty: { d: 0.14, peak: 0.46, make(o) {
        noise(o, { d: 0.025, f: 1900, m: 'bp', q: 2, g: 1 });
        noise(o, { t: 0.05, d: 0.03, f: 1200, m: 'bp', q: 2, g: 0.8 });
        tone(o, { d: 0.07, f: 180, w: 'square', lp: 900, g: 0.3 });
      } },
      reload: { d: 0.62, peak: 0.52, make(o) {
        noise(o, { d: 0.04, f: 1700, m: 'bp', q: 2, g: 1 });
        tone(o, { t: 0.08, d: 0.36, f: 320, f2: 1750, w: 'saw', lp: 1400, lp2: 4400, q: 2, a: 0.02, hold: 0.25, g: 0.35, k: 4 });
        noise(o, { t: 0.45, d: 0.05, f: 2600, m: 'bp', q: 2, g: 1.1 });
        tone(o, { t: 0.45, d: 0.1, f: 1760, w: 'tri', g: 0.5 });
      } },
      pickup: { d: 0.5, peak: 0.56, make(o) {
        [659.3, 987.8, 1318.5].forEach((f, i) => tone(o, { t: i * 0.06, d: 0.3, f, w: 'tri', g: 0.7, fm: 0.2, fr: 2 }));
        room(o, 0.25, 0.8);
      } },
      countdown: { d: 0.22, peak: 0.44, make(o) { tone(o, { d: 0.18, f: 659.3, w: 'square', lp: 3000, g: 0.7, hold: 0.07 }); } },
      countdown_go: { d: 0.8, peak: 0.7, make(o) {
        chord(o, 0, 0.65, [1318.5, 659.3, 987.8], { hold: 0.2, lp: 5000, lp2: 1500 });
        room(o, 0.3, 1);
      } },
      respawn: { d: 1.1, peak: 0.58, make(o) {
        noise(o, { d: 0.8, f: 400, f2: 5000, m: 'bp', q: 2, a: 0.4, g: 0.7 });
        [329.6, 493.9, 659.3, 987.8].forEach((f, i) => tone(o, { t: i * 0.1, d: 0.6, f, w: 'tri', a: 0.02, g: 0.5 }));
        room(o, 0.35, 1.2);
      } },
      ui_tap: { d: 0.08, peak: 0.36, make(o) { tone(o, { d: 0.06, f: 1150, f2: 880, w: 'tri', g: 0.8 }); } },

      // Loops. Every frequency completes whole cycles in the buffer, so the seam is silent.
      drone_hum: { d: 1, peak: 0.42, loop: true, make(o) {
        const n = o.length, f = makeFilter();
        for (let pass = 0; pass < 2; pass++) for (let i = 0; i < n; i++) { // first pass settles the filter
          const t = i / n, rotor = 0.62 + 0.38 * Math.sin(TAU * 22 * t);
          const s = wave('saw', (t * 148) % 1, 148 / sr) + wave('saw', (t * 151) % 1, 151 / sr) + 0.6 * wave('square', (t * 296) % 1, 296 / sr);
          o[i] = f(s, 1150 + 350 * Math.sin(TAU * 2 * t), 1.6, 'lp') * rotor + 0.18 * Math.sin(TAU * 888 * t) * rotor;
        }
      } },
      boss_hum: { d: 2, peak: 0.42, loop: true, make(o) {
        const n = o.length, f = makeFilter();
        for (let pass = 0; pass < 2; pass++) for (let i = 0; i < n; i++) {
          const t = i / n, throb = 0.6 + 0.4 * Math.sin(TAU * 7 * t);
          const s = wave('saw', (t * 110) % 1, 55 / sr) + wave('saw', (t * 111) % 1, 55.5 / sr) + wave('square', (t * 220) % 1, 110 / sr);
          o[i] = Math.tanh(1.6 * f(s, 620 + 260 * Math.sin(TAU * t), 2.2, 'lp')) * throb;
        }
      } },
      // Blaster drinking light from a real lamp. Raise the rate from about 0.8 to 2 as it fills.
      light_charge: { d: 1, peak: 0.42, loop: true, make(o) {
        const n = o.length, f = makeFilter();
        for (let pass = 0; pass < 2; pass++) for (let i = 0; i < n; i++) {
          const t = i / n, pulse = 0.65 + 0.35 * Math.sin(TAU * 8 * t);
          const s = wave('saw', (t * 220) % 1, 220 / sr) + wave('saw', (t * 331) % 1, 331 / sr) + 0.5 * wave('saw', (t * 442) % 1, 442 / sr);
          o[i] = f(s, 1500 + 900 * Math.sin(TAU * 4 * t), 3, 'lp') * pulse * 0.5
            + 0.22 * Math.sin(TAU * 1760 * t) * (1 - pulse * 0.6) + 0.14 * Math.sin(TAU * 2637 * t) * pulse;
        }
      } },
      low_health: { d: 1, peak: 0.6, loop: true, make(o) { // heartbeat
        [0.02, 0.27].forEach((t, i) => {
          tone(o, { t, d: 0.2, f: 150, f2: 48, g: i ? 0.75 : 1, drive: 2.6 });
          tone(o, { t, d: 0.13, f: 620, f2: 380, w: 'tri', g: i ? 0.5 : 0.7, k: 4 });
          noise(o, { t, d: 0.05, f: 900, m: 'bp', q: 1.5, g: 0.6 });
        });
      } },
    };

    /* Music. Each track is a set of layers of equal length that loop together. */
    const hz = (midi) => 440 * Math.pow(2, (midi - 69) / 12);
    function track(bpm, bars) {
      const step = 60 / bpm / 4, len = Math.round(step * 16 * bars * sr);
      const kick = (o, s, g) => {
        tone(o, { t: s * step, d: 0.24, f: 210, f2: 44, sweep: 3, g: g || 1, k: 4, drive: 2, wrap: true });
        noise(o, { t: s * step, d: 0.012, f: 3000, g: 0.35, wrap: true });
      };
      const snare = (o, s, g) => {
        noise(o, { t: s * step, d: 0.2, f: 2100, m: 'bp', q: 0.7, g: (g || 1) * 0.9, k: 5, wrap: true });
        tone(o, { t: s * step, d: 0.12, f: 260, f2: 160, g: (g || 1) * 0.5, wrap: true });
      };
      const hat = (o, s, g, open) => noise(o, { t: s * step, d: open ? 0.16 : 0.04, f: 7500, m: 'hp', g: g * 0.5, wrap: true });
      const tom = (o, s, f, g) => tone(o, { t: s * step, d: 0.3, f: f * 1.7, f2: f * 0.8, sweep: 2.5, g, k: 4, drive: 1.8, wrap: true });
      const note = (o, s, n, steps, extra) => tone(o, Object.assign({ t: s * step, d: steps * step, f: hz(n), wrap: true }, extra));
      // Stereo voice: slightly detuned copies left and right.
      const wide = (lr, s, n, steps, extra) => {
        const f = hz(n);
        tone(lr[0], Object.assign({ t: s * step, d: steps * step, f: f * 0.9965, wrap: true }, extra));
        tone(lr[1], Object.assign({ t: s * step, d: steps * step, f: f * 1.0035, p: 0.37, wrap: true }, extra));
      };
      // Ping-pong echo that wraps round the loop. Two passes let the tail reach a steady state.
      const echo = (lr, steps, feedback) => {
        const d = Math.round(steps * step * sr), [L, R] = lr, dl = L.slice(), dr = R.slice();
        for (let pass = 0; pass < 2; pass++) for (let i = 0; i < len; i++) {
          const j = (i - d + len) % len;
          const a = dl[i] + R[j] * feedback, b = dr[i] + L[j] * feedback;
          L[i] = a; R[i] = b;
        }
      };
      return { len, step, kick, snare, hat, tom, note, wide, echo, mono: () => [new Float32Array(len)], stereo: () => [new Float32Array(len), new Float32Array(len)] };
    }
    function level(channels, peak) { // soft limit, then set peak across both channels
      let sum = 0, count = 0, top = 0;
      channels.forEach((c) => { for (let i = 0; i < c.length; i++) sum += c[i] * c[i]; count += c.length; });
      const g = 0.3 / (Math.sqrt(sum / count) || 1);
      channels.forEach((c) => { for (let i = 0; i < c.length; i++) { c[i] = Math.tanh(c[i] * g); top = Math.max(top, Math.abs(c[i])); } });
      channels.forEach((c) => { for (let i = 0; i < c.length; i++) c[i] *= peak / top; });
      return channels;
    }

    const MUSIC = {
      // 84 BPM, E minor: wide pads and a slow signal in the dark.
      menu() {
        const T = track(84, 8), a = T.stereo();
        [[40, 59, 64, 67], [36, 60, 64, 67], [43, 59, 62, 67], [38, 57, 62, 66]].forEach((c, i) => {
          const s = i * 32;
          c.slice(1).forEach((n) => T.wide(a, s, n, 36, { w: 'saw', lp: 500, lp2: 1300, a: 0.9, hold: 3.6, k: 5, g: 0.2 }));
          T.wide(a, s, c[0], 32, { w: 'saw', lp: 420, a: 0.05, hold: 3, g: 0.4 });
          [0, 6, 12, 20, 26].forEach((o, j) => T.wide(a, s + o, c[1 + (j * 2) % 3] + 12, 5, { w: 'tri', g: 0.2, k: 5 }));
        });
        T.echo(a, 3, 0.42);
        return [level(a, 0.6)];
      },
      // 128 BPM, E minor with a Phrygian turn. Layers: pulse / drums and arpeggio / lead.
      battle() {
        const T = track(128, 16), pulse = T.mono(), drive = T.stereo(), lead = T.stereo();
        const roots = [40, 40, 36, 38, 40, 40, 41, 38], third = [3, 3, 4, 4, 3, 3, 4, 4];
        for (let bar = 0; bar < 16; bar++) {
          const s = bar * 16, r = roots[bar % 8], m = third[bar % 8], fill = bar % 8 === 7;
          for (let q = 0; q < 16; q += 4) T.kick(pulse[0], s + q, 1);
          for (let q = 0; q < 16; q++) if (q % 4) {
            T.note(pulse[0], s + q, r + (q % 8 === 6 ? 12 : 0), 0.95, { w: 'saw', lp: q % 4 === 2 ? 4200 : 2800, lp2: 600, q: 2.4, g: 0.65, k: 3, drive: 1.8 });
          }
          [4, 12].forEach((q) => [0, 1].forEach((c) => T.snare(drive[c], s + q, 1)));
          if (fill) [10, 13, 14, 15].forEach((q) => [0, 1].forEach((c) => T.snare(drive[c], s + q, 0.6 + q / 40)));
          for (let q = 0; q < 16; q++) { const c = q % 2; T.hat(drive[c], s + q, q % 4 === 2 ? 0.95 : 0.5, q % 4 === 2); T.hat(drive[1 - c], s + q, 0.3); }
          const arp = [0, 7, 12, 12 + m, 7, 12, 12 + m, 19];
          for (let q = 0; q < 16; q++) {
            const side = q % 2, n = r + 24 + arp[(q + (bar % 2) * 3) % 8];
            T.note(drive[side], s + q, n, 1.6, { w: 'square', lp: 3400, lp2: 700, g: 0.17, k: 4 });
            T.note(drive[1 - side], s + q, n, 1.6, { w: 'square', lp: 2400, lp2: 600, g: 0.07, k: 4 });
          }
        }
        [[0, 76, 6], [6, 79, 6], [12, 78, 4], [16, 76, 10], [28, 71, 4], [32, 72, 6], [38, 76, 6], [44, 79, 4], [48, 78, 8], [56, 74, 8],
          [64, 76, 6], [70, 79, 6], [76, 83, 4], [80, 81, 6], [86, 79, 10], [96, 77, 8], [104, 81, 8], [112, 78, 6], [118, 81, 4], [122, 74, 6]]
          .forEach(([s, n, l], i) => [0, 128].forEach((half) => {
            const up = half && s >= 64 && i % 2 ? 12 : 0;
            T.wide(lead, s + half, n + up, l, { w: 'saw', lp: 4600, lp2: 1500, a: 0.012, hold: l * T.step * 0.6, k: 4, g: 0.34, vib: 0.006, vr: 5.5 });
          }));
        for (let bar = 0; bar < 16; bar++) { // off-beat power stabs
          const r = roots[bar % 8] + 12;
          [3, 6, 11].forEach((q) => [0, 7, 12].forEach((n) => T.wide(lead, bar * 16 + q, r + n, 1.5, { w: 'saw', lp: 2600, lp2: 600, g: 0.18, k: 4 })));
        }
        T.echo(lead, 3, 0.3);
        return [level(pulse, 0.62), level(drive, 0.5), level(lead, 0.42)];
      },
      // 144 BPM, D Phrygian: galloping bass, toms, brass on the flattened second.
      boss() {
        const T = track(144, 16), pulse = T.mono(), drive = T.stereo(), lead = T.stereo();
        const roots = [38, 38, 39, 38, 38, 38, 41, 39];
        for (let bar = 0; bar < 16; bar++) {
          const s = bar * 16, r = roots[bar % 8];
          [0, 3, 6, 8, 11, 14].forEach((q) => T.kick(pulse[0], s + q, q % 8 ? 0.75 : 1.1));
          for (let q = 0; q < 16; q++) if (q % 4 !== 1) {
            T.note(pulse[0], s + q, r + (q === 14 ? 1 : 0), 0.95, { w: 'saw', lp: 4200, lp2: 700, q: 2, g: 0.65, k: 2.6, drive: 2.6 });
          }
          [4, 12].forEach((q) => [0, 1].forEach((c) => T.snare(drive[c], s + q, 1.15)));
          [2, 7, 10, 13, 15].forEach((q, i) => T.tom(drive[i % 2], s + q, 130 - i * 11, 0.6));
          for (let q = 0; q < 16; q += 2) T.hat(drive[(q / 2) % 2], s + q, 0.7, q % 8 === 6);
          if (bar % 4 === 3) [12, 13, 14, 15].forEach((q) => [0, 1].forEach((c) => T.snare(drive[c], s + q, 0.8)));
          for (let q = 0; q < 16; q++) T.note(drive[(q + 1) % 2], s + q, r + 24 + [0, 1, 0, 7, 0, 1, 8, 7][q % 8], 0.9, { w: 'square', lp: 2600, lp2: 800, g: 0.15 });
        }
        for (let p = 0; p < 4; p++) {
          const s = p * 64;
          [[0, 0, 10], [12, 1, 4], [16, 0, 12], [32, p % 2 ? 5 : 3, 10], [44, 1, 4], [48, p % 2 ? 7 : 1, 14]].forEach(([q, n, l]) => {
            [50, 57, 62].forEach((b) => T.wide(lead, s + q, b + n, l, { w: 'saw', lp: 900, lp2: 2600, a: 0.03, hold: l * T.step * 0.6, k: 4, g: 0.26 }));
          });
          [[24, 74], [26, 75], [28, 74], [30, 70], [56, 77], [58, 75], [60, 74], [62, 72]].forEach(([q, n]) =>
            T.wide(lead, s + q, n + (p > 1 ? 12 : 0), 1.8, { w: 'saw', lp: 4800, lp2: 1200, g: 0.3 }));
        }
        T.echo(lead, 3, 0.26);
        return [level(pulse, 0.66), level(drive, 0.54), level(lead, 0.5)];
      },
    };

    const FIRST = ['ui_tap', 'fire', 'hit', 'countdown', 'countdown_go', 'aim_on', 'aim_off', 'wave_start'];
    const names = FIRST.concat(Object.keys(SFX).filter((n) => !FIRST.includes(n)));
    // One job per sound take or music track, most urgent first.
    const jobs = [];
    names.forEach((name) => { for (let v = 0; v < (SFX[name].takes || 1); v++) jobs.push({ kind: 'sfx', name, take: v }); });
    ['menu', 'battle', 'boss'].forEach((name) => jobs.push({ kind: 'music', name }));

    function run(job) {
      seed = 7919 * (job.take || 0) + 17;
      for (let i = 0; i < job.name.length; i++) seed = (seed * 31 + job.name.charCodeAt(i)) | 0;
      if (job.kind === 'music') { sr = MUSIC_RATE; return { rate: sr, layers: MUSIC[job.name]() }; }
      sr = SFX_RATE;
      const def = SFX[job.name], out = buf(def.d);
      def.make(out, job.take);
      return { rate: sr, layers: [[finish(out, def.peak, def.loop)]] };
    }
    return { jobs, run, sfxNames: Object.keys(SFX).filter((n) => !SFX[n].loop), loopNames: Object.keys(SFX).filter((n) => SFX[n].loop), musicNames: Object.keys(MUSIC) };
  }

  if (typeof module !== 'undefined' && module.exports) { module.exports = { createSynth }; return; }

  /* ------------------------------------------------------------------------------------------
   * Player
   * ---------------------------------------------------------------------------------------- */
  const synth = createSynth();
  const Ctx = root.AudioContext || root.webkitAudioContext;
  const sounds = {};  // name -> AudioBuffer[] (takes)
  const songs = {};   // name -> AudioBuffer[] (layers)
  const volume = { master: 1, sfx: 1, music: 0.5 };
  const MAX_VOICES = 24;
  const MIN_GAP = 0.03;      // seconds between two starts of the same sound
  const DUCK = { explosion: 0.45, grenade_explode: 0.45, boss_die: 0.3, boss_spawn: 0.4, flash_bang: 0.2, rocket_launch: 0.7, win: 0.15, lose: 0.15 };

  let ctx = null, bus = null, muted = false, unlocked = false, sessionType = 'playback';
  let songWanted = 'off', song = null, energy = 0.5;
  const voices = new Set(), loops = new Set(), lastStart = {};

  const num = (x, d, lo, hi) => (typeof x === 'number' && isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d);
  const visible = () => root.document.visibilityState !== 'hidden';

  function applySession() {
    try { if (root.navigator.audioSession) root.navigator.audioSession.type = sessionType; } catch (e) { /* older iOS */ }
  }

  function store(job, result) {
    const buffers = result.layers.map((channels) => {
      const b = new AudioBuffer({ numberOfChannels: channels.length, length: channels[0].length, sampleRate: result.rate });
      channels.forEach((c, i) => b.copyToChannel(c, i));
      return b;
    });
    if (job.kind === 'music') { songs[job.name] = buffers; syncSong(); return; }
    (sounds[job.name] = sounds[job.name] || [])[job.take] = buffers[0];
    loops.forEach((l) => { if (l.name === job.name) l.start(); });
  }

  // Render off the main thread so the camera and game never stutter. If workers are not
  // available, render on the main thread one sound at a time with pauses in between.
  const ready = new Promise((resolve) => {
    if (!Ctx || !root.AudioBuffer) { resolve(false); return; }
    let next = 0, worker = null, url = null;
    const onMain = () => {
      if (next >= synth.jobs.length) { resolve(true); return; }
      const job = synth.jobs[next++];
      try { store(job, synth.run(job)); } catch (e) { console.warn('LWAudio: could not render', job.name, e); }
      setTimeout(onMain, 12);
    };
    const fallBack = () => { if (worker) { worker.terminate(); worker = null; onMain(); } };
    try {
      url = URL.createObjectURL(new Blob(['const s=(' + createSynth + ')();s.jobs.forEach((j,i)=>{const r=s.run(j);postMessage({i,r},r.layers.flat().map(c=>c.buffer))})'], { type: 'text/javascript' }));
      worker = new Worker(url);
      worker.onmessage = (e) => {
        next = e.data.i + 1;
        store(synth.jobs[e.data.i], e.data.r);
        if (next === synth.jobs.length) { worker.terminate(); worker = null; URL.revokeObjectURL(url); resolve(true); }
      };
      worker.onerror = (e) => { e.preventDefault(); fallBack(); };
    } catch (e) { worker = null; onMain(); }
  });

  function build() {
    ctx = new Ctx({ latencyHint: 'interactive' });
    const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; };
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -9; limiter.knee.value = 6; limiter.ratio.value = 12;
    limiter.attack.value = 0.002; limiter.release.value = 0.16;
    limiter.connect(ctx.destination);
    const master = gain(muted ? 0 : volume.master, limiter);
    const muffle = ctx.createBiquadFilter(); // closes after a flash bang
    muffle.type = 'lowpass'; muffle.frequency.value = 20000; muffle.Q.value = 0.3; muffle.connect(master);
    const sfx = gain(volume.sfx, muffle);
    const music = gain(volume.music, muffle);
    bus = { limiter, master, muffle, sfx, clear: gain(volume.sfx, master), music, duck: gain(1, music) };
  }

  function teardown() {
    voices.clear(); song = null;
    loops.forEach((l) => l.detach());
    try { ctx.close(); } catch (e) { /* already closed */ }
    ctx = null; bus = null;
  }

  /* iOS starts a context only from a tap, and parks it as "interrupted" after a call, Siri, or a
   * trip to the background. Sometimes it then reports "running" with a frozen clock (WebKit bug
   * 263627), so the clock is what we check. */
  function wake(fromTap) {
    if (!Ctx || !visible()) return;
    try {
      if (!ctx) {
        if (!fromTap) return;
        applySession();
        build();
      }
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
      if (fromTap) { // a silent sample started inside the tap opens output on older iOS
        const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, 22050); s.connect(ctx.destination); s.start(0);
      }
      unlocked = true;
      loops.forEach((l) => l.start());
      syncSong();
    } catch (e) { console.warn('LWAudio: audio is unavailable', e); }
  }

  let probing = false, frozenTaps = 0, lastTap = -1e9;
  function checkClock(fromTap) {
    if (!ctx || probing || !visible()) return;
    probing = true;
    const c = ctx, before = c.currentTime;
    setTimeout(() => {
      if (c !== ctx || !visible() || c.currentTime > before) { probing = false; frozenTaps = 0; return; }
      const nudge = c.state === 'running' ? c.suspend() : Promise.resolve();
      nudge.then(() => c.resume()).catch(() => {});
      setTimeout(() => {
        probing = false;
        // Still frozen after two taps in a row: discard it. The next tap builds a fresh one.
        // (One is not enough: a camera permission prompt can hold audio back for a while.)
        if (c !== ctx || !visible()) return;
        if (c.currentTime > before) frozenTaps = 0;
        else if (fromTap && ++frozenTaps >= 2) { frozenTaps = 0; teardown(); }
      }, 500);
    }, 250);
  }

  function onTap() { lastTap = performance.now(); wake(true); checkClock(true); }
  if (root.document) {
    ['touchend', 'click', 'keydown'].forEach((e) => root.document.addEventListener(e, onTap, { capture: true, passive: true }));
    root.document.addEventListener('visibilitychange', () => {
      if (!ctx) return;
      if (visible()) { applySession(); wake(false); checkClock(false); } else ctx.suspend().catch(() => {});
    });
    root.addEventListener('pageshow', () => { if (ctx) { wake(false); checkClock(false); } });
  }

  // source -> gain -> panner -> bus
  function chain(buffer, o, looped, out) {
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = buffer; src.loop = looped;
    src.playbackRate.value = o.rate; g.gain.value = o.volume;
    src.connect(g);
    let pan = null;
    if (ctx.createStereoPanner) { pan = ctx.createStereoPanner(); pan.pan.value = o.pan; g.connect(pan); pan.connect(out); } else g.connect(out);
    return { src, g, pan };
  }
  const options = (o) => ({ pan: num(o && o.pan, 0, -1, 1), volume: num(o && o.volume, 1, 0, 2), rate: num(o && o.rate, 1, 0.25, 4) });

  function play(name, opts) {
    const takes = sounds[name];
    if (!synth.sfxNames.includes(name)) { console.warn('LWAudio: unknown sound "' + name + '"'); return false; }
    // Never queue: a late shot is worse than none. The exception is the tap that is starting audio.
    if (!ctx || !takes || (ctx.state !== 'running' && performance.now() - lastTap > 300)) return false;
    const now = ctx.currentTime;
    if (now - (lastStart[name] || -1) < MIN_GAP) return false;
    lastStart[name] = now;
    if (voices.size >= MAX_VOICES) { const oldest = voices.values().next().value; voices.delete(oldest); try { oldest.stop(); } catch (e) { /* ended */ } }
    const o = options(opts), rendered = takes.filter(Boolean);
    if (takes.length > 1) o.rate *= 0.97 + Math.random() * 0.06;
    const v = chain(rendered[Math.floor(Math.random() * rendered.length)], o, false, name === 'flash_bang' ? bus.clear : bus.sfx);
    voices.add(v.src);
    v.src.onended = () => { voices.delete(v.src); (v.pan || v.g).disconnect(); };
    v.src.start();
    if (DUCK[name]) {
      const p = bus.duck.gain, long = name === 'win' || name === 'lose' ? 2.6 : 0.25;
      p.cancelScheduledValues(now); p.setTargetAtTime(DUCK[name], now, 0.015); p.setTargetAtTime(1, now + long, 0.35);
    }
    if (name === 'flash_bang') {
      const f = bus.muffle.frequency;
      f.cancelScheduledValues(now); f.setValueAtTime(20000, now);
      f.exponentialRampToValueAtTime(420, now + 0.05); f.setValueAtTime(420, now + 0.9); f.exponentialRampToValueAtTime(20000, now + 2.6);
    }
    return true;
  }

  function loop(name, opts) {
    if (!synth.loopNames.includes(name)) { console.warn('LWAudio: unknown loop "' + name + '"'); return { set() {}, stop() {} }; }
    const o = options(opts);
    let node = null;
    const l = {
      name,
      start() { // called again when the context or the sound becomes available
        if (node || !ctx || !sounds[name]) return;
        node = chain(sounds[name][0], o, true, bus.sfx);
        node.g.gain.value = 0; node.g.gain.setTargetAtTime(o.volume, ctx.currentTime, 0.05);
        node.src.start(0, Math.random() * node.src.buffer.duration * (name === 'low_health' ? 0 : 1));
      },
      detach() { node = null; },
    };
    loops.add(l); l.start();
    return {
      set(n) {
        Object.assign(o, options(Object.assign({}, o, n)));
        if (!node) return;
        const t = ctx.currentTime;
        node.g.gain.setTargetAtTime(o.volume, t, 0.04);
        node.src.playbackRate.setTargetAtTime(o.rate, t, 0.04);
        if (node.pan) node.pan.pan.setTargetAtTime(o.pan, t, 0.04);
      },
      stop() {
        if (!loops.delete(l) || !node) return;
        const n = node; node = null;
        n.src.onended = () => (n.pan || n.g).disconnect();
        n.g.gain.setTargetAtTime(0, ctx.currentTime, 0.04); n.src.stop(ctx.currentTime + 0.25);
      },
    };
  }

  // Layer mix: pulse always on, drive from 0.2, lead from 0.6.
  const layerGain = (i) => (i === 0 ? 1 : i === 1 ? Math.min(1, Math.max(0, (energy - 0.15) / 0.35)) : Math.min(1, Math.max(0, (energy - 0.55) / 0.3)));

  function syncSong() {
    if (!ctx || (song && song.name === songWanted)) return;
    if (songWanted !== 'off' && !songs[songWanted]) return; // starts itself once rendered
    const t = ctx.currentTime;
    if (song) {
      const old = song; song = null;
      old.out.gain.setTargetAtTime(0, t, 0.25);
      old.layers.forEach((l) => l.src.stop(t + 1.5));
      old.layers[0].src.onended = () => old.out.disconnect();
    }
    if (songWanted === 'off') return;
    const out = ctx.createGain(); out.connect(bus.duck);
    out.gain.value = 0; out.gain.setTargetAtTime(1, t, songWanted === 'menu' ? 0.5 : 0.08);
    const layers = songs[songWanted].map((b, i) => {
      const src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = b; src.loop = true; g.gain.value = layerGain(i);
      src.connect(g); g.connect(out); src.start(t + 0.05); // one shared start time keeps layers locked
      return { src, g };
    });
    song = { name: songWanted, out, layers };
  }

  root.LWAudio = {
    unlock: onTap,
    play,
    loop,
    music(name) {
      const n = name || 'off';
      if (n !== 'off' && !synth.musicNames.includes(n)) { console.warn('LWAudio: unknown music "' + n + '"'); return; }
      songWanted = n; syncSong();
    },
    intensity(x) {
      energy = num(x, energy, 0, 1);
      if (song) song.layers.forEach((l, i) => l.g.gain.setTargetAtTime(layerGain(i), ctx.currentTime, 0.4));
    },
    setVolume(v) {
      for (const k of ['master', 'sfx', 'music']) if (v && v[k] !== undefined) volume[k] = num(v[k], volume[k], 0, 1);
      if (!ctx) return;
      const t = ctx.currentTime;
      bus.master.gain.setTargetAtTime(muted ? 0 : volume.master, t, 0.02);
      bus.sfx.gain.setTargetAtTime(volume.sfx, t, 0.02);
      bus.clear.gain.setTargetAtTime(volume.sfx, t, 0.02);
      bus.music.gain.setTargetAtTime(volume.music, t, 0.02);
    },
    setMuted(m) { muted = !!m; this.setVolume({}); },
    session(type) { sessionType = type; applySession(); },
    ready,
    names: { play: synth.sfxNames, loop: synth.loopNames, music: synth.musicNames },
    get state() { return { unlocked, context: ctx ? ctx.state : 'none', muted, volume: Object.assign({}, volume), music: song ? song.name : 'off', intensity: energy }; },
    // For meters and tests: an analyser on the final output, or null before the first tap.
    tap() { if (!ctx) return null; const a = ctx.createAnalyser(); bus.limiter.connect(a); return a; },
  };
})(typeof window !== 'undefined' ? window : globalThis);
