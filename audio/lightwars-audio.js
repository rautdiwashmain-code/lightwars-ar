/*
 * LightWars audio: sounds are synthesized here, in code. No dependencies.
 * The gunshots are recordings: lightwars-guns.mp3 beside this file, real shots from
 * The Free Firearm Sound Library (Still North Media, CC0). Until it has loaded, or if it cannot, the
 * synthesized shots play instead.
 * Two short voice lines are embedded near the end of this file. Load it as a plain <script>, or inline it.
 *
 *   LWAudio.unlock()                          call inside a click/touchend handler (Start button)
 *   LWAudio.play(name, {pan, volume, rate})   one-shot. pan -1 (left) .. 1 (right)
 *   LWAudio.shot(gun, {...})                  that gun's shot, or the plain blaster for an unknown gun
 *   LWAudio.reload(gun, {...})                that gun's reload, or the plain one
 *   LWAudio.cue(name, gun, {...})             one part of a reload, at the moment gun.onCue(name) names it:
 *                                             magOut magIn boltBack bolt slide shell pump coverOpen
 *                                             belt coverClose charge. Use it instead of reload().
 *   const h = LWAudio.loop(name, {...})       looping sound. h.set({pan, volume, rate}); h.stop()
 *   LWAudio.music('menu'|'battle'|'boss'|'off')   the scene. The game has no music, so this is silent;
 *                                             only the soundboard (LW_CLASSIC_MUSIC) plays tracks.
 *   LWAudio.intensity(0..1)                   brings in the drive and lead layers of battle/boss music
 *   LWAudio.setVolume({master, sfx, music})   each 0..1
 *   LWAudio.setMuted(true|false)
 *   LWAudio.ready                             promise: all sounds rendered
 *   LWAudio.song(url, {start})                a song of the page's own (not used by the game): it starts at
 *                                             the next tap, plays on through every music() change and
 *                                             loops back to `start` (seconds). song(null) removes it.
 *   LWAudio.songControl({pause, seek, start, rate}) hold it, jump to a second,
 *                                             move the start point, or play slightly faster or slower
 *   LWAudio.otherApp(true|false)              no music from the game, and on iPhone let a music app
 *                                             that is already playing carry on underneath
 *   LWAudio.session(type)                     iOS audio session, default 'playback' (plays with the
 *                                             ring switch on silent). Use 'play-and-record' if the
 *                                             page also records from the microphone.
 *
 * play('rush', {pan}) is the war cry "Aayo Gorkhali" over battle drums. It has a cooldown shared by
 * all callers (12 s), so call it at the start of every charge; it returns false while cooling down.
 * {force: true} skips the cooldown (soundboard only).
 *
 * The voice is computer speech, reshaped into a shout: Piper "ne_NP chitwan medium", trained on the
 * CC0 chitwan dataset and fine-tuned from the "lessac" voice. To use a real recording instead,
 * replace VOICES.rush.mp3 with a base64 MP3: leader's shout first, crowd's reply 1.6 s later.
 *
 * play('lucas_dead') is an announcer saying "Lucas kukur is dead", for when that player is knocked
 * out. Voice: Piper "en_US norman medium", trained on public domain recordings.
 *
 * Every call is safe at any time: before unlock, before rendering ends, or with no audio at all.
 */
(function (root) {
  'use strict';

  /* ------------------------------------------------------------------------------------------
   * Synthesis. Self-contained: this function's source is also what runs inside the worker.
   * ---------------------------------------------------------------------------------------- */
  function createSynth(classic, theme) {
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

    /* A gunshot in three parts: a thump around 300 to 450 Hz, the crack and ring of the blast, and
     * the room dying away. late = seconds the crack trails the thump. The thump stays above what a
     * phone speaker loses, so the shot has weight without headphones. */
    const gunshot = (o, { r = 1, thump = 380, thumpG = 1, body = 0.07, crack = 1400, crackG = 1, crackD = 0.3, late = 0.008, snap = 0.5, tail = 0.5, tailF = 420, tailG = 0.12 }) => {
      noise(o, { d: 0.012, f: 3600, m: 'hp', g: snap });
      tone(o, { d: body * 1.8, f: thump * 1.25 * r, f2: thump * 0.72 * r, sweep: 1.6, g: thumpG, k: 4, drive: 2.6 });
      noise(o, { d: body * 1.6, f: thump * 1.3 * r, m: 'bp', q: 1.1, g: thumpG * 1.1, k: 4, drive: 1.6 });
      noise(o, { t: late, d: crackD, f: crack * 1.15 * r, f2: crack * 0.8 * r, m: 'bp', q: 0.9, a: 0.004 + late * 0.3, g: crackG, k: 4.6, drive: 1.8 });
      noise(o, { t: late, d: crackD * 0.5, f: crack * 2.3 * r, m: 'bp', q: 1, a: 0.003, g: crackG * 0.35, k: 4.5 });
      noise(o, { t: 0.02, d: tail, f: tailF * 1.6, f2: tailF * 0.6, m: 'lp', a: 0.03, g: tailG, k: 3.6 });
    };
    // Reload: dry separate clicks with silence between. [seconds, pitch, loudness]; r = pitch of the whole gun
    const clicks = (o, list, r = 1) => list.forEach(([t, f, g]) => {
      noise(o, { t, d: 0.045, f: f * r, m: 'bp', q: 2.2, g, k: 5 });
      noise(o, { t: t + 0.014, d: 0.05, f: f * r * 0.72, m: 'bp', q: 3, g: g * 0.5, k: 5 });
      tone(o, { t, d: 0.05, f: f * r * 0.5, w: 'tri', g: g * 0.16, k: 5 });
    });
    // Magazine out, new one in, then the slide or bolt: two clicks 0.16 s apart at the very end.
    const magazine = (o, d, r, weight) => clicks(o, [[0.06, 1000, 0.8], [d * 0.44, 3000, 0.9], [d - 0.34, 4600, 1], [d - 0.18, 2100, 0.9 + weight * 0.12]], r);

    /* Parts of a reload, one sound for each thing the hands do. Metal is a hard tick plus a few short
     * uneven ringing notes; a slide of metal on metal is a moving hiss. All sit above 500 Hz, where a
     * phone speaker is clear. */
    const metal = (o, t, f, g, ring = 0.06, weight = 0) => {
      noise(o, { t, d: 0.012, f: f * 1.6, m: 'bp', q: 0.9, g: g * 1.5, k: 4 });
      noise(o, { t, d: 0.04, f, m: 'bp', q: 2, g: g * 1.1, k: 5 });
      [1, 1.62, 2.41, 3.37].forEach((m, i) => tone(o, { t, d: ring * (1 - i * 0.16), f: f * m * 0.8, g: g * 0.3 / (i + 1), k: 5 }));
      if (weight) { tone(o, { t, d: 0.05, f: 620, f2: 380, sweep: 2, g: g * weight, k: 4.5, drive: 1.8 }); noise(o, { t, d: 0.03, f: 700, m: 'bp', q: 1.2, g: g * weight, k: 4 }); }
    };
    const scrape = (o, t, d, f, f2, g) => noise(o, { t, d, f, f2, m: 'bp', q: 2, a: d * 0.35, g, k: 3 });

    const SFX = {
      // Your first gun: thump, then a crack that rings.
      fire: { d: 0.85, peak: 0.8, takes: 3, make(o, v) {
        gunshot(o, { r: 1 + (v - 1) * 0.04, thump: 390, thumpG: 1.2, body: 0.05, crack: 1050, crackG: 1, crackD: 0.62, late: 0.03, tail: 0.78, tailF: 600, tailG: 0.42 });
        room(o, 0.2, 0.9);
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
      grenade_explode: { d: 1.35, peak: 0.95, make(o) { // deep boom with its weight where a phone speaker still plays it
        boom(o, 0.75);
        tone(o, { d: 0.5, f: 430, f2: 170, sweep: 1.5, g: 1.6, k: 3.4, drive: 2.6 });
        noise(o, { d: 0.8, f: 340, m: 'bp', q: 0.9, g: 2.6, k: 3.6, drive: 2 });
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
      reload: { d: 1.45, peak: 0.34, make(o) { magazine(o, 1.45, 1, 0); } },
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
      // Machine gun: a heavy knock with a metal bolt. Short, so 14 a second stays clean.
      // Machine gun: a hard knock, short enough that 14 a second stays clean. The tail is only heard after the last one.
      mg_shot: { d: 0.6, peak: 0.6, takes: 3, make(o, v) {
        gunshot(o, { r: 1 + (v - 1) * 0.05, thump: 400, thumpG: 0.4, body: 0.022, crack: 1050, crackG: 1.35, crackD: 0.16, late: 0.002, tail: 0.58, tailF: 230, tailG: 0.42 });
        noise(o, { t: 0.04, d: 0.018, f: 2700, m: 'bp', q: 3, g: 0.3 }); // bolt
      } },
      mg_spin_down: { d: 1.0, peak: 0.4, make(o) {
        tone(o, { d: 0.95, f: 620, f2: 70, sweep: 0.9, w: 'saw', lp: 2600, lp2: 350, q: 1.5, a: 0.02, g: 0.4, k: 2.2 });
        tone(o, { d: 0.95, f: 1240, f2: 140, sweep: 0.9, w: 'tri', a: 0.02, g: 0.3, k: 2.6 });
        for (let i = 0, t = 0; t < 0.85; i++, t += 0.045 + i * 0.011) noise(o, { t, d: 0.02, f: 2300 - i * 90, m: 'bp', q: 2.5, g: 0.55 * (1 - t) });
      } },
      weapon_swap: { d: 0.3, peak: 0.52, make(o) {
        noise(o, { d: 0.035, f: 1500, m: 'bp', q: 2, g: 1 });
        tone(o, { d: 0.05, f: 420, f2: 210, w: 'square', lp: 1600, g: 0.35 });
        noise(o, { t: 0.11, d: 0.05, f: 2500, m: 'bp', q: 1.6, g: 1.2 });
        [880, 2130].forEach((f, i) => tone(o, { t: 0.11, d: 0.14, f, g: 0.3 / (i + 1), k: 6 }));
        tone(o, { t: 0.11, d: 0.08, f: 260, f2: 110, g: 0.7, drive: 2 });
      } },
      // Khukuri: a heavy forward-curved blade, so the swing is lower and fuller than a sword's.
      khukuri_draw: { d: 0.75, peak: 0.5, make(o) {
        noise(o, { d: 0.05, f: 700, m: 'bp', q: 1.5, g: 0.8 }); // leaves the wooden sheath
        noise(o, { t: 0.03, d: 0.3, f: 2200, f2: 6800, m: 'bp', q: 3.5, a: 0.12, hold: 0.2, k: 5, g: 1.1 });
        [2310, 3745, 5480, 7120].forEach((f, i) => tone(o, { t: 0.24, d: 0.48 - i * 0.07, f, a: 0.012, g: 0.26 / (i * 0.7 + 1), k: 4.5 }));
        room(o, 0.22, 0.8);
      } },
      khukuri_slash: { d: 0.36, peak: 0.6, takes: 3, make(o, v) {
        const r = 1 + (v - 1) * 0.12;
        noise(o, { d: 0.15, f: 600 * r, f2: 3600 * r, m: 'bp', q: 1.7, a: 0.1, k: 2, g: 1.3 });
        noise(o, { t: 0.1, d: 0.22, f: 3600 * r, f2: 700 * r, m: 'bp', q: 1.7, a: 0.012, k: 4.5, g: 1.4 });
        tone(o, { t: 0.09, d: 0.2, f: 3900 * r, f2: 3500 * r, a: 0.02, g: 0.07, k: 4 });
      } },
      khukuri_hit: { d: 0.6, peak: 0.8, takes: 2, make(o, v) {
        const r = 1 + v * 0.07;
        noise(o, { d: 0.05, f: 3800, m: 'bp', q: 0.8, g: 1.6, drive: 2 });
        tone(o, { d: 0.13, f: 460 * r, f2: 120, sweep: 2, w: 'tri', g: 1, k: 4, drive: 2.4 });
        [913, 1570, 2447, 3718, 5210].forEach((f, i) => tone(o, { d: 0.5 - i * 0.07, f: f * r, g: 0.34 / (i * 0.4 + 1), k: 5 }));
        noise(o, { t: 0.02, d: 0.14, f: 5200, f2: 2600, m: 'bp', q: 3, g: 0.6 }); // edge scraping free
        room(o, 0.2, 0.8);
      } },
      scatter_shot: { d: 0.85, peak: 0.9, takes: 2, make(o, v) {
        const r = 1 - v * 0.06;
        tone(o, { d: 0.3, f: 330 * r, f2: 52, sweep: 2.4, g: 1.1, k: 4, drive: 3 });
        noise(o, { d: 0.45, f: 6500 * r, f2: 320, sweep: 1.6, g: 1.4, k: 5, drive: 2.6 });
        for (let i = 0; i < 7; i++) tone(o, { t: i * 0.007, d: 0.13, f: (1500 + rand() * 1400) * r, f2: 260, sweep: 2.2, w: 'saw', lp: 6000, lp2: 900, g: 0.24 });
        room(o, 0.32, 1.2);
      } },
      rail_shot: { d: 1.3, peak: 0.86, make(o) {
        noise(o, { d: 0.04, f: 6500, m: 'hp', g: 1.5, drive: 2.5 });
        tone(o, { d: 0.12, f: 5200, f2: 180, sweep: 2.8, w: 'saw', lp: 12000, lp2: 1500, g: 1.1, k: 4, drive: 2 });
        tone(o, { d: 0.22, f: 260, f2: 55, g: 0.9, k: 4, drive: 2.5 });
        tone(o, { t: 0.03, d: 1.1, f: 1420, f2: 510, w: 'saw', lp: 5200, lp2: 700, q: 2.5, vib: 0.02, vr: 43, a: 0.01, g: 0.26, k: 4 });
        tone(o, { t: 0.03, d: 1.0, f: 2130, f2: 780, fm: 0.5, fr: 0.13, g: 0.2, k: 4 });
        for (let i = 0; i < 12; i++) noise(o, { t: 0.05 + rand() * rand() * 0.7, d: 0.012, f: 3500 + rand() * 4000, m: 'bp', q: 3, g: 0.6 }); // stray arcs
        room(o, 0.3, 1.4);
      } },
      // Four rifles and pistols. Each is short enough to stay clear at its own rate of fire.
      deagle_shot: { d: 1, peak: 0.92, takes: 2, make(o, v) { // one huge pistol boom
        gunshot(o, { r: 1 - v * 0.05, thump: 320, thumpG: 1.6, body: 0.085, crack: 1250, crackG: 1.2, crackD: 0.7, late: 0.035, snap: 0.9, tail: 0.95, tailF: 520, tailG: 0.6 });
        room(o, 0.26, 1.25);
      } },
      ar15_shot: { d: 0.6, peak: 0.72, takes: 3, make(o, v) { // light, sharp crack
        gunshot(o, { r: 1 + (v - 1) * 0.04, thump: 440, thumpG: 0.55, body: 0.026, crack: 1500, crackG: 1.2, crackD: 0.17, late: 0.003, snap: 0.7, tail: 0.58, tailF: 260, tailG: 0.4 });
        tone(o, { t: 0.055, d: 0.06, f: 3150, g: 0.06, k: 5 }); // buffer spring
      } },
      ak47_shot: { d: 0.65, peak: 0.82, takes: 3, make(o, v) { // deeper and rough
        gunshot(o, { r: 1 + (v - 1) * 0.05, thump: 330, thumpG: 0.95, body: 0.04, crack: 900, crackG: 1.3, crackD: 0.18, late: 0.004, snap: 0.6, tail: 0.63, tailF: 230, tailG: 0.55 });
        noise(o, { t: 0.075, d: 0.022, f: 1900, m: 'bp', q: 2.5, g: 0.4 }); // bolt rattle
      } },
      scar_shot: { d: 0.65, peak: 0.84, takes: 3, make(o, v) { // heavy, tight thump
        gunshot(o, { r: 1 + (v - 1) * 0.04, thump: 370, thumpG: 0.9, body: 0.04, crack: 1150, crackG: 1.25, crackD: 0.19, late: 0.005, snap: 0.8, tail: 0.63, tailF: 250, tailG: 0.55 });
      } },
      deagle_reload: { d: 2, peak: 0.34, make(o) { magazine(o, 2, 0.9, 1); } },
      ar15_reload: { d: 2.2, peak: 0.34, make(o) { magazine(o, 2.2, 1.25, 0); } },
      ak47_reload: { d: 2.5, peak: 0.34, make(o) { magazine(o, 2.5, 0.75, 2); } },
      scar_reload: { d: 2.4, peak: 0.34, make(o) { magazine(o, 2.4, 0.95, 2); } },
      // The parts of a reload, played by LWAudio.cue(name, gun) as the hands get there.
      cue_magOut: { d: 0.2, peak: 0.34, takes: 2, make(o, v) { // catch pressed, magazine slides free
        metal(o, 0, 1500 + v * 90, 0.8, 0.04); scrape(o, 0.02, 0.15, 1900, 1000, 0.9);
      } },
      cue_magIn: { d: 0.18, peak: 0.42, takes: 2, make(o, v) { // home with the heel of the hand, then the catch
        metal(o, 0, 1150 + v * 60, 1, 0.06, 0.9); metal(o, 0.035, 2900, 0.7, 0.05);
      } },
      cue_boltBack: { d: 0.12, peak: 0.36, takes: 2, make(o, v) { // short, because the bolt slams home right after
        scrape(o, 0, 0.07, 1700, 3000, 0.9); metal(o, 0.045, 2100 + v * 120, 0.8, 0.05);
      } },
      cue_bolt: { d: 0.22, peak: 0.46, takes: 2, make(o, v) {
        metal(o, 0, 1750 + v * 80, 1.1, 0.11, 1.1); metal(o, 0.018, 3600, 0.5, 0.06);
      } },
      cue_slide: { d: 0.2, peak: 0.46, takes: 2, make(o, v) { // lighter and brighter than a bolt
        scrape(o, 0, 0.03, 2600, 4200, 0.6); metal(o, 0.014, 2300 + v * 100, 1.1, 0.09, 0.7); metal(o, 0.034, 4600, 0.5, 0.05);
      } },
      cue_shell: { d: 0.17, peak: 0.36, takes: 4, make(o, v) { // plastic and brass pushed past a spring
        const r = 1 + (v - 1.5) * 0.05;
        scrape(o, 0, 0.06, 900 * r, 1500 * r, 0.8); metal(o, 0.05, 1350 * r, 0.8, 0.035, 0.5); metal(o, 0.085, 3100 * r, 0.45, 0.04);
      } },
      cue_pump: { d: 0.36, peak: 0.5, takes: 2, make(o, v) { // back, then forward
        scrape(o, 0, 0.07, 1300, 900, 0.7); metal(o, 0.03, 1250 + v * 60, 0.9, 0.06, 0.9);
        scrape(o, 0.1, 0.06, 1000, 1700, 0.7); metal(o, 0.145, 1600 + v * 60, 1.15, 0.09, 1.1);
      } },
      cue_coverOpen: { d: 0.3, peak: 0.36, make(o) { // latch, then the hinge up to its stop
        metal(o, 0, 2400, 0.9, 0.05); scrape(o, 0.03, 0.15, 800, 1500, 0.6); metal(o, 0.17, 950, 0.6, 0.11, 0.4);
      } },
      cue_belt: { d: 0.4, peak: 0.34, make(o) { // linked rounds rattle over the tray, then settle
        [0, 0.035, 0.064, 0.1, 0.13, 0.168, 0.2, 0.245].forEach((t, i) => metal(o, t, 2500 + rand() * 1700, 0.45 + rand() * 0.4, 0.06));
        metal(o, 0.29, 1300, 0.9, 0.05, 0.5);
      } },
      cue_coverClose: { d: 0.28, peak: 0.48, make(o) { // sheet steel pressed shut, then the latch
        metal(o, 0, 880, 1.2, 0.13, 1.2); metal(o, 0.055, 2700, 0.7, 0.05);
      } },
      cue_charge: { d: 0.34, peak: 0.44, make(o) { // handle back and let go; the pitch stays mechanical
        scrape(o, 0, 0.13, 1200, 2500, 0.9); metal(o, 0.12, 1900, 0.8, 0.05); metal(o, 0.2, 1500, 1.1, 0.09, 1);
      } },
      // Doom hits under the announcer: one to open, one on the word "dead".
      lucas_dead: { d: 3.4, peak: 0.8, make(o) {
        [[0, 0.8], [1.6, 1.1]].forEach(([t, g]) => {
          tone(o, { t, d: 1.1, f: 210, f2: 38, sweep: 2.4, g, k: 4, drive: 2.6 });
          noise(o, { t, d: 0.5, f: 1500, f2: 180, g: g * 0.6, k: 5 });
          [220, 311, 523].forEach((f, i) => tone(o, { t, d: 1.6, f, g: 0.13 * g / (i + 1), k: 4 }));
        });
        [73.4, 110, 116.5].forEach((f) => tone(o, { t: 0.05, d: 3.1, f, w: 'saw', lp: 420, lp2: 260, a: 0.2, hold: 1.7, k: 4, g: 0.16 }));
        room(o, 0.35, 1.8);
      } },
      // War drums and a long curved-horn swell. The cry is a separate voice laid on top: the
      // leader enters at 0.12 s and the crowd answers at 1.73 s, both on a big drum hit.
      rush: { d: 5.2, peak: 0.85, make(o) {
        const drum = (t, g, f) => {
          tone(o, { t, d: 0.5, f: (f || 150) * 1.9, f2: (f || 150) * 0.5, sweep: 2.6, g, k: 4, drive: 2.4 });
          noise(o, { t, d: 0.09, f: 1100, m: 'bp', g: g * 0.7 });
          noise(o, { t, d: 0.25, f: 600, f2: 150, g: g * 0.5 });
        };
        const beat = 0.2683; // six beats between the leader and the crowd
        [0, 1.5, 2, 3, 4.5, 5, 5.5].forEach((b, i) => drum(0.12 + b * beat, [1, 0.45, 0.7, 0.9, 0.5, 0.6, 0.75][i], [125, 190, 160, 125, 190, 190, 175][i]));
        [0, 0.5, 1, 1.5, 2, 3, 3.5, 4, 4.5, 5, 6, 6.5, 7, 7.25, 7.5, 7.75].forEach((b, i) => drum(1.73 + b * beat, i % 5 ? 0.6 : 1, i % 2 ? 185 : 130));
        drum(1.73 + 8 * beat, 1.3, 105); drum(1.73 + 8 * beat, 0.8, 165);
        [[0, 1.6, 146.8], [1.73, 2.3, 146.8], [1.73, 2.3, 220]].forEach(([t, d, f]) => [1, 1.004, 2.003].forEach((m) =>
          tone(o, { t, d, f: f * 0.94 * m, f2: f * m, sweep: 4, w: 'saw', lp: 350, lp2: 900, a: 0.25, hold: d * 0.7, k: 4, g: 0.16, vib: 0.008, vr: 5 })));
        room(o, 0.35, 1.7);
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
      /* The game's own song: 88 BPM Nepali street hip-hop in D minor, original melody, no samples.
       * Drums and 808 / madal (hand drum) and plucked lute / sarangi (fiddle), bansuri (flute), crowd. */
      theme() {
        const T = track(88, 16), beat = T.mono(), band = T.stereo(), lead = T.stereo(), st = T.step;
        const both = (f) => [0, 1].forEach(f);
        // 808: long, saturated, so the line is still heard on a phone speaker
        const sub = (at, n, steps, to) => {
          const f = 440 * Math.pow(2, (n - 69) / 12), f2 = to ? 440 * Math.pow(2, (to - 69) / 12) : f;
          tone(beat[0], { t: at * st, d: steps * st, f, f2, sweep: 0.4, g: 0.46, k: 2.2, hold: steps * st * 0.45, drive: 4, wrap: true });
          tone(beat[0], { t: at * st, d: steps * st, f: f * 2, f2: f2 * 2, sweep: 0.4, w: 'saw', lp: 900, lp2: 260, q: 1.6, g: 0.34, k: 3, wrap: true });
        };
        const clap = (at, g) => [0, 0.011, 0.024].forEach((late, i) => noise(beat[0], { t: at * st + late, d: i === 2 ? 0.17 : 0.02, f: 1500, m: 'bp', q: 0.9, g: g * 0.8, k: 5, wrap: true }));
        // Madal: a deep skin that bends upward and a dry ringing one
        const dhin = (at, g) => { tone(band[0], { t: at * st, d: 0.26, f: 128, f2: 176, g: g * 0.9, k: 4.5, drive: 2.2, wrap: true }); tone(band[1], { t: at * st, d: 0.26, f: 126, f2: 174, g: g * 0.6, k: 4.5, drive: 2.2, wrap: true }); };
        const ta = (at, g) => { tone(band[1], { t: at * st, d: 0.11, f: 418, f2: 396, fm: 0.35, fr: 1.52, g: g * 0.55, k: 5, wrap: true }); noise(band[1], { t: at * st, d: 0.018, f: 2600, m: 'bp', g: g * 0.5, wrap: true }); tone(band[0], { t: at * st, d: 0.08, f: 420, g: g * 0.2, wrap: true }); };
        const pluck = (at, n, steps, g) => {
          T.wide(band, at, n, steps, { w: 'saw', lp: 5200, lp2: 500, q: 1.8, g: g * 0.34, k: 6 });
          T.wide(band, at + 0.12, n + 12, steps * 0.7, { w: 'tri', g: g * 0.12, k: 7 });
        };
        // Bowed: slides into each note, nasal, with a slow wide vibrato
        const bow = (at, n, steps, from) => {
          const f = 440 * Math.pow(2, (n - 69) / 12), f0 = 440 * Math.pow(2, ((from || n - 1) - 69) / 12), len = steps * st;
          both((c) => {
            const cents = c ? 1.003 : 0.997;
            tone(lead[c], { t: at * st, d: 0.075, f: f0 * cents, f2: f * cents, w: 'saw', lp: 2300, q: 2.2, a: 0.02, k: 0.3, g: 0.3, wrap: true });
            tone(lead[c], { t: at * st + 0.065, d: len, f: f * cents, w: 'saw', lp: 3400, lp2: 2000, q: 2.2, a: 0.012, hold: len * 0.7, k: 4, vib: 0.011, vr: 5.6, g: 0.3, wrap: true });
          });
        };
        const flute = (at, n, steps) => {
          T.wide(lead, at, n, steps, { w: 'sine', a: 0.04, hold: steps * st * 0.65, k: 4, vib: 0.007, vr: 5, g: 0.3 });
          T.wide(lead, at, n + 12, steps, { w: 'sine', a: 0.05, hold: steps * st * 0.5, k: 5, g: 0.06 });
          noise(lead[0], { t: at * st, d: steps * st * 0.8, f: 440 * Math.pow(2, (n - 57) / 12), m: 'bp', q: 5, a: 0.03, g: 0.16, k: 2, wrap: true });
        };
        // A crowd shouting "hey": many rough voices through two vowel bands
        const hey = (at, g) => { for (let i = 0; i < 9; i++) {
          const f = 150 + rand() * 120, c = i % 2, late = rand() * 0.03;
          tone(lead[c], { t: at * st + late, d: 0.27, f: f * 1.12, f2: f * 0.86, w: 'saw', lp: 1900, lp2: 900, q: 3.2, a: 0.018, hold: 0.09, k: 4, g: g * 0.13, wrap: true });
        } both((c) => noise(lead[c], { t: at * st, d: 0.2, f: 1750, m: 'bp', q: 1.6, a: 0.015, k: 4, g: g * 0.4, wrap: true })); };

        const roots = [38, 38, 34, 36, 38, 38, 41, 33]; // D D Bb C | D D F A
        for (let bar = 0; bar < 16; bar++) {
          const s = bar * 16, r = roots[bar % 8], second = bar >= 8, stop = bar === 7 || bar === 15;
          (stop ? [0, 3, 6] : bar % 2 ? [0, 3, 7, 10] : [0, 6, 10]).forEach((q) => T.kick(beat[0], s + q, q ? 0.95 : 1.15));
          if (stop) { sub(s, r, 7); } else { sub(s, r, 5.6); sub(s + 6, r, 3.6); sub(s + 10, bar % 4 === 3 ? r + 2 : r, 5.6, bar % 2 ? r + 12 : 0); }
          [4, 12].forEach((q) => { if (stop && q === 12) return; T.snare(beat[0], s + q, 1.1); clap(s + q, 0.9); });
          if (!stop) {
            for (let q = 0; q < 16; q += 2) T.hat(beat[0], s + q, q % 4 ? 0.62 : 0.42, q === 14 && bar % 4 === 1);
            if (bar % 2) [13, 13.33, 13.66].forEach((q) => T.hat(beat[0], s + q, 0.4)); else [7, 15].forEach((q) => T.hat(beat[0], s + q, 0.34));
            if (bar % 4 === 2) for (let q = 0; q < 4; q++) T.hat(beat[0], s + 10 + q / 2, 0.24 + q * 0.09);
          }
          if (stop) { [8, 9, 10, 11, 12, 12.5, 13, 13.5, 14, 14.5, 15, 15.5].forEach((q, i) => (i % 3 === 0 ? dhin : ta)(s + q, 0.75 + i * 0.03)); }
          else { [0, 6, 8, 11].forEach((q) => dhin(s + q, q % 8 ? 0.6 : 0.8)); [2, 3, 5, 7, 10, 13, 14, 15].forEach((q) => ta(s + q, q % 4 === 3 ? 0.8 : 0.5)); }
          // the hook: a stubborn low lute riff that answers itself
          const riff = bar % 2 ? [[0, 62, 3], [3, 65, 3], [6, 63, 2], [8, 62, 4], [12, 57, 2], [14, 60, 2]] : [[0, 62, 3], [3, 62, 3], [6, 65, 2], [8, 67, 2], [10, 65, 4], [14, 60, 2]];
          (stop ? riff.slice(0, 3) : riff).forEach(([q, n, l]) => { pluck(s + q, n - 12, l + 0.6, 1); if (second) pluck(s + q, n, l, 0.55); });
          if (!stop) hey(s + (bar % 2 ? 14 : 6), bar % 2 ? 1 : 0.7);
          if (stop) [4, 6].forEach((q) => hey(s + q, 1));
        }
        [[0, 74, 5], [6, 77, 3, 74], [10, 75, 2], [12, 74, 7], [20, 72, 3], [24, 69, 7], [32, 70, 5], [38, 74, 3, 70], [42, 72, 6], [48, 72, 4], [52, 75, 3], [56, 74, 7],
          [64, 74, 5], [70, 77, 3, 74], [74, 79, 6, 77], [82, 77, 3], [86, 75, 2], [88, 74, 7], [96, 77, 5], [102, 75, 3], [106, 72, 5], [112, 69, 6]].forEach(([q, n, l, from]) => bow(q, n, l, from));
        [[0, 86, 6], [6, 84, 2], [8, 81, 7], [18, 82, 2], [20, 84, 3], [24, 86, 7], [34, 89, 4], [38, 87, 2], [40, 86, 7], [50, 84, 3], [54, 82, 2], [56, 81, 7],
          [64, 86, 4], [68, 89, 3], [72, 91, 7], [82, 89, 3], [86, 87, 2], [88, 86, 7], [98, 84, 3], [102, 87, 2], [104, 86, 6], [112, 81, 6]].forEach(([q, n, l]) => flute(128 + q, n, l));
        [[8, 62, 7], [24, 57, 7], [40, 60, 7], [56, 62, 7], [72, 67, 7], [88, 62, 7], [104, 60, 6]].forEach(([q, n, l]) => bow(128 + q, n, l)); // fiddle answers the flute
        T.echo(lead, 3, 0.24);
        return [level(beat, 0.7), level(band, 0.42), level(lead, 0.4)];
      },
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
    // Only the song in use is rendered. The older per-mode tracks stay available to the soundboard.
    if (classic) ['menu', 'battle', 'boss'].forEach((name) => jobs.push({ kind: 'music', name }));
    else if (theme) jobs.splice(FIRST.length + 2, 0, { kind: 'music', name: 'theme' });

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
  const classic = !!root.LW_CLASSIC_MUSIC; // set before this file loads: menu, battle and boss each get their own track
  const here = root.document && root.document.currentScript && root.document.currentScript.src;
  const synth = createSynth(classic);
  const Ctx = root.AudioContext || root.webkitAudioContext;
  const sounds = {};  // name -> AudioBuffer[] (takes)
  const songs = {};   // name -> AudioBuffer[] (layers)
  const volume = { master: 1, sfx: 1, music: 0.5 };
  const SCENES = ['menu', 'battle', 'boss'];
  // Seconds of each take in lightwars-guns.mp3, counted from the click at its start.
  const GUN_CLIPS = {
    fire: [[0.1, 0.72], [0.94, 0.72], [1.78, 0.72]],
    ar15_shot: [[2.62, 0.67], [3.41, 0.67], [4.2, 0.67]],
    ak47_shot: [[4.99, 0.77], [5.88, 0.77], [6.77, 0.77]],
    scar_shot: [[7.66, 0.77], [8.55, 0.77], [9.44, 0.77]],
    mg_shot: [[10.33, 0.62], [11.07, 0.62], [11.81, 0.62]],
    deagle_shot: [[12.55, 1.17], [13.84, 1.17], [15.13, 1.17]],
    scatter_shot: [[16.42, 1.17], [17.71, 1.17]],
    rail_shot: [[19.0, 1.27]],
  };
  const GUN_LEVEL = { fire: 0.74, ar15_shot: 0.76, ak47_shot: 0.82, scar_shot: 0.84, mg_shot: 0.7, deagle_shot: 0.95, scatter_shot: 0.95, rail_shot: 0.9 };
  const MAX_VOICES = 24;
  const COOLDOWN = { rush: 12, lucas_dead: 4 }; // seconds, shared by all callers
  const LONG_DUCK = { win: 2.6, lose: 2.6, rush: 3.6, lucas_dead: 2.4 };
  const MIN_GAP = 0.03;      // seconds between two starts of the same sound
  const CUE_PITCH = { mg: 0.84, ak47: 0.88, scatter: 0.92, scar: 0.95, deagle: 1, pulse: 1.05, rail: 1.1, ar15: 1.12 }; // heavy guns sound lower
  const DUCK = { deagle_shot: 0.75, explosion: 0.45, grenade_explode: 0.45, boss_die: 0.3, boss_spawn: 0.4, flash_bang: 0.2, rocket_launch: 0.7, rush: 0.3, lucas_dead: 0.25, scatter_shot: 0.65, rail_shot: 0.65, win: 0.15, lose: 0.15 };

  const voiceBuffers = {};
  let ctx = null, bus = null, muted = false, unlocked = false, sessionType = 'playback';
  let songWanted = 'off', song = null, energy = 0.5;
  const voices = new Set(), loops = new Set(), lastStart = {};
  const recorded = {}, lastOf = {}; // guns with a real recording; the newest shot of each gun, and the newest reload part

  const num = (x, d, lo, hi) => (typeof x === 'number' && isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d);
  const visible = () => root.document.visibilityState !== 'hidden';

  /* The player's own song. It streams from an <audio> element, because decoding a whole song would
   * hold about 60 MB. An element can feed only one context, so each context gets a new element.
   * It goes straight to the speakers, past the limiter, so nothing that records the game's own
   * sound can pick it up. */
  let own = null;      // { url, start, at, paused }; at = where to carry on after a context is replaced
  let player = null;   // { el, gain }
  let outside = false; // the player's music app is in charge
  const OWN_LEVEL = 0.8;
  // Silent only while the microphone is recording a voice line, which asks for music('off').
  const ownLevel = () => (muted || (songWanted === 'off' && sessionType === 'play-and-record') ? 0 : OWN_LEVEL * volume.master * volume.music);

  function dropPlayer() {
    if (!player) return;
    const p = player; player = null;
    p.el.onended = p.el.onseeked = p.el.onloadedmetadata = null;
    p.el.pause(); p.el.removeAttribute('src'); p.el.load();
    try { p.gain.disconnect(); } catch (e) { /* context already closed */ }
  }
  /* Phones let an <audio> element play later, without a tap, only if it was once played inside one.
   * So every tap leaves a ready element behind, for a song that arrives from a friend. */
  let spare = null;
  const SILENCE = 'data:audio/wav;base64,UklGRiwAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQgAAAAAAAAAAAAAAA==';
  function prime() {
    if (spare || outside) return;
    const el = spare = new root.Audio(SILENCE);
    el.play().catch(() => { if (spare === el) spare = null; });
  }
  function syncOwn() {
    if (!own || outside) return dropPlayer();
    if (!ctx || !visible()) return;
    if (!player) {
      const el = spare || new root.Audio(), gain = ctx.createGain(), duck = ctx.createGain(), song = own, from = own.at;
      gain.gain.value = 0; duck.connect(gain); gain.connect(ctx.destination);
      spare = null;
      const mine = player = { el, gain, duck, seeking: from > 0 };
      const jump = (t) => { try { el.currentTime = t; } catch (e) { /* not loaded yet */ } };
      const audible = () => { mine.seeking = false; if (player === mine) gain.gain.setTargetAtTime(ownLevel(), ctx.currentTime, 0.05); };
      el.preload = 'auto'; el.playsInline = true;
      el.onloadedmetadata = () => { if (from > 0 && from < el.duration - 1) jump(from); else audible(); };
      el.onseeked = audible; // silent until the start point is reached
      el.onended = () => { jump(song.start < el.duration - 1 ? song.start : 0); el.play().catch(() => {}); };
      ctx.createMediaElementSource(el).connect(duck);
      el.src = own.url;
    }
    // Refused outside a tap: the next tap comes through here again.
    if (own.paused) player.el.pause();
    else if (player.el.paused) player.el.play().catch(() => {});
    if (!player.seeking) player.gain.gain.setTargetAtTime(ownLevel(), ctx.currentTime, 0.04);
  }
  /* The game plays sound effects only. Music exists just for the soundboard (LW_CLASSIC_MUSIC). */
  const wantedNow = () => {
    if (own || outside) return 'off';
    if (classic) return songWanted;
    return 'off';
  };

  function applySession() {
    // 'ambient' is the one type that mixes with music from other apps
    try { if (root.navigator.audioSession) root.navigator.audioSession.type = outside && sessionType === 'playback' ? 'ambient' : sessionType; } catch (e) { /* older iOS */ }
  }

  function store(job, result) {
    const buffers = result.layers.map((channels) => {
      const b = new AudioBuffer({ numberOfChannels: channels.length, length: channels[0].length, sampleRate: result.rate });
      channels.forEach((c, i) => b.copyToChannel(c, i));
      return b;
    });
    if (job.kind === 'music') { songs[job.name] = buffers; syncSong(); return; }
    if (recorded[job.name]) return;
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
      url = URL.createObjectURL(new Blob(['const s=(' + createSynth + ')(' + classic + ');s.jobs.forEach((j,i)=>{const r=s.run(j);postMessage({i,r},r.layers.flat().map(c=>c.buffer))})'], { type: 'text/javascript' }));
      worker = new Worker(url);
      worker.onmessage = (e) => {
        next = e.data.i + 1;
        store(synth.jobs[e.data.i], e.data.r);
        if (next === synth.jobs.length) { worker.terminate(); worker = null; URL.revokeObjectURL(url); resolve(true); }
      };
      worker.onerror = (e) => { e.preventDefault(); fallBack(); };
    } catch (e) { worker = null; onMain(); }
  });

  // Swap the synthesized shots for the recorded ones. The click tells where the sound really starts,
  // because browsers add different amounts of silence in front of an MP3.
  function loadGuns(tries) {
    const Off = root.OfflineAudioContext || root.webkitOfflineAudioContext;
    if (!Ctx || !Off || !here || !root.fetch) return;
    root.fetch(here.replace(/[^/]*$/, '') + 'lightwars-guns.mp3' + (here.match(/\?.*$/) || [''])[0])
      .then((res) => { if (!res.ok) throw new Error('HTTP ' + res.status); return res.arrayBuffer(); })
      .then((bytes) => new Promise((ok, no) => new Off(1, 1, 44100).decodeAudioData(bytes, ok, no)))
      .then((b) => {
        const x = b.getChannelData(0), sr = b.sampleRate, end = Math.round(0.19 * sr);
        let click = 0;
        for (let i = 1; i < end; i++) if (Math.abs(x[i]) > Math.abs(x[click])) click = i;
        if (Math.abs(x[click]) < 0.2) throw new Error('no start click');
        for (const name in GUN_CLIPS) {
          sounds[name] = GUN_CLIPS[name].map(([at, d]) => {
            const from = click + Math.round(at * sr), out = new AudioBuffer({ numberOfChannels: 1, length: Math.round(d * sr), sampleRate: sr });
            const y = out.getChannelData(0), g = GUN_LEVEL[name];
            for (let i = 0; i < y.length; i++) y[i] = (x[from + i] || 0) * g;
            return out;
          });
          recorded[name] = true;
        }
      })
      .catch((e) => { if (tries > 1) setTimeout(() => loadGuns(tries - 1), 4000); else console.warn('LWAudio: gun recordings did not load', e); });
  }

  function loadVoice(name) { // decoding needs no tap; if it fails, the backing plays alone
    try {
      const bytes = Uint8Array.from(root.atob(VOICES[name].mp3), (c) => c.charCodeAt(0));
      const Off = root.OfflineAudioContext || root.webkitOfflineAudioContext;
      new Off(1, 1, 44100).decodeAudioData(bytes.buffer, (b) => { voiceBuffers[name] = b; }, () => console.warn('LWAudio: voice did not decode:', name));
    } catch (e) { console.warn('LWAudio: voice is unavailable:', name, e); }
  }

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
    if (player) own.at = player.el.currentTime;
    dropPlayer();
    for (const n in lastStart) delete lastStart[n]; // the next context's clock restarts at zero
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
      syncSong(); syncOwn();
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

  function onTap() { lastTap = performance.now(); wake(true); prime(); checkClock(true); }
  if (root.document) {
    ['touchend', 'click', 'keydown'].forEach((e) => root.document.addEventListener(e, onTap, { capture: true, passive: true }));
    root.document.addEventListener('visibilitychange', () => {
      if (!ctx) return;
      if (visible()) { applySession(); wake(false); checkClock(false); } else { if (player) player.el.pause(); ctx.suspend().catch(() => {}); }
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
    const gap = COOLDOWN[name] && !(opts && opts.force) ? COOLDOWN[name] : MIN_GAP;
    if (name in lastStart && now - lastStart[name] < gap) return false;
    lastStart[name] = now;
    if (voices.size >= MAX_VOICES) { const oldest = voices.values().next().value; voices.delete(oldest); try { oldest.stop(); } catch (e) { /* ended */ } }
    const o = options(opts), rendered = takes.filter(Boolean);
    if (takes.length > 1) o.rate *= 0.97 + Math.random() * 0.06;
    const v = chain(rendered[Math.floor(Math.random() * rendered.length)], o, false, name === 'flash_bang' ? bus.clear : bus.sfx);
    voices.add(v.src);
    v.src.onended = () => { voices.delete(v.src); (v.pan || v.g).disconnect(); };
    v.src.start();
    // The next shot of a gun pushes the last one's echo down, so fast fire stays crisp. Reload parts
    // do the same to each other, so a quick reload is still separate clicks.
    const part = name.startsWith('cue_'), group = part ? 'cue' : GUN_LEVEL[name] ? name : '';
    if (group) {
      const last = lastOf[group];
      if (last && voices.has(last.src)) last.g.gain.setTargetAtTime(last.level * (part ? 0.12 : 0.3), now, part ? 0.012 : 0.02);
      lastOf[group] = { src: v.src, g: v.g, level: o.volume };
    }
    if (voiceBuffers[name]) {
      const c = chain(voiceBuffers[name], { pan: o.pan * 0.5, volume: o.volume, rate: 1 }, false, bus.sfx);
      c.src.onended = () => (c.pan || c.g).disconnect();
      c.src.start(now + VOICES[name].at);
    }
    if (DUCK[name]) {
      const p = bus.duck.gain, long = LONG_DUCK[name] || 0.25;
      p.cancelScheduledValues(now); p.setTargetAtTime(DUCK[name], now, 0.015); p.setTargetAtTime(1, now + long, 0.35);
      if (player) { // a finished song is louder and denser than the game's music, so it dips the same way
        const d = player.duck.gain;
        d.cancelScheduledValues(now); d.setTargetAtTime(DUCK[name], now, 0.015); d.setTargetAtTime(1, now + long, 0.35);
      }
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
  // In the one-song mix every part is always there; a hard fight only pushes the band and lead up.
  const layerGain = (i) => (!classic ? (i === 0 ? 1 : 0.7 + 0.3 * energy) : i === 0 ? 1 : i === 1 ? Math.min(1, Math.max(0, (energy - 0.15) / 0.35)) : Math.min(1, Math.max(0, (energy - 0.55) / 0.3)));

  function syncSong() {
    const want = wantedNow();
    if (!ctx || (song && song.name === want)) return;
    if (want !== 'off' && !songs[want]) return; // starts itself once rendered
    const t = ctx.currentTime;
    if (song) {
      const old = song; song = null;
      old.out.gain.setTargetAtTime(0, t, 0.25);
      old.layers.forEach((l) => l.src.stop(t + 1.5));
      old.layers[0].src.onended = () => old.out.disconnect();
    }
    if (want === 'off') return;
    const out = ctx.createGain(); out.connect(bus.duck);
    out.gain.value = 0; out.gain.setTargetAtTime(1, t, want === 'menu' ? 0.5 : 0.08);
    const layers = songs[want].map((b, i) => {
      const src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = b; src.loop = true; g.gain.value = layerGain(i);
      src.connect(g); g.connect(out); src.start(t + 0.05, src.loopStart); // one shared start time keeps layers locked
      return { src, g };
    });
    song = { name: want, out, layers };
  }

  const VOICE_LUCAS = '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59oX4yqpLt1aqMwomaqUOa8cQZ8Ajy4sdk4Ky0smVUEiLExIdP7PpWZteO4iHL7IdS6RydbHbLJZ9iCy0YjeDVF/BynEX1kjqVzMR1Afb1q59VyGpauhE5Kw60OQHhPAKpaKwig8GQES//NwxNQic7YkCGBHzQEaIyHFe42Y0XPbNcttZtOTlxm/2Okx9WM3rM+NS2L4xrD2YMaqq/Sqox1Ye3/se1ExW+kBOphS2P4pMawCFLwCcBIManxqsP/MKCArwV1fWLDCoxrFgoKCFgIZ1UxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/83LE8ymUFegCewcwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVUxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/83LEVQAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVUxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/83LEVQAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVUxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/83LEVQAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVUxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/83LEVQAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVUxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/83LEVQAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/83DEVgAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/zcsRVAAADSAAAAABVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/zcsRVAAADSAAAAABVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/zcsRVAAADSAAAAABVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/zcsRVAAADSAAAAABVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/zcsRVAAADSAAAAABVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVQ==';
  const VOICE_RUSH = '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0ShYFQeGi6i6iaSZw4uw25pCRFSqSaSaypY6dKI2HuaVSq6uSqxU4cLqNw3JX/GUZKr/83LE/yrT5dwCwwcdx06ovCebn+ZMoYKCBA0dHlkpGTKGBgwVSyy2ORqyyWWWWSoZGrWyyxQQMGEdDI1n9isFBAgaOR/+RkyhgYME6WWWwyNWCggVpppoiLJaar1VVw1VakxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/83LE/SoDjVDMwkbdVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVUxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/83LEVQAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVUxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/83LEVQAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVUxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/83LEVQAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/83DEVgAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/zcsRVAAADSAAAAABVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/zcsRVAAADSAAAAABVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/zcsRVAAADSAAAAABVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/zcsRVAAADSAAAAABVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/zcsRVAAADSAAAAABVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/zcsRVAAADSAAAAABVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/zcMRWAAADSAAAAABVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NyxFUAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NyxFUAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NyxFUAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NyxFUAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NyxFUAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NyxFUAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVUxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NwxFYAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVU=';
  // at: seconds into the backing sound where the voice starts
  const VOICES = {
    rush: { at: 0.12, mp3: VOICE_RUSH },
    lucas_dead: { at: 0.3, mp3: VOICE_LUCAS },
  };
  Object.keys(VOICES).forEach(loadVoice);
  loadGuns(3);

  root.LWAudio = {
    unlock: onTap,
    play,
    loop,
    shot: (gun, o) => play(synth.sfxNames.includes(gun + '_shot') ? gun + '_shot' : 'fire', o),
    reload: (gun, o) => play(synth.sfxNames.includes(gun + '_reload') ? gun + '_reload' : 'reload', o),
    // One part of a reload. False if the name is unknown, so the page can fall back.
    cue: (name, gun, o) => synth.sfxNames.includes('cue_' + name) && play('cue_' + name, Object.assign({}, o, { rate: (CUE_PITCH[gun] || 1) * ((o && o.rate) || 1) })),
    music(name) {
      const n = name || 'off';
      if (n !== 'off' && !SCENES.includes(n)) { console.warn('LWAudio: unknown music "' + n + '"'); return; }
      songWanted = n; syncSong(); syncOwn();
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
      if (player && !player.seeking) player.gain.gain.setTargetAtTime(ownLevel(), t, 0.02);
    },
    setMuted(m) { muted = !!m; this.setVolume({}); },
    session(type) { sessionType = type; applySession(); if (ctx) syncSong(); if (player) syncOwn(); },
    song(url, o) {
      dropPlayer();
      const start = num(o && o.start, 0, 0, 86400);
      own = url ? { url, start, at: num(o && o.at, start, 0, 86400), paused: false } : null;
      if (ctx) syncSong();
      syncOwn();
    },
    songControl(o) {
      if (!own) return;
      if (o.start !== undefined) own.start = num(o.start, own.start, 0, 86400);
      if (o.pause !== undefined) own.paused = !!o.pause;
      if (o.rate !== undefined && player) player.el.playbackRate = num(o.rate, 1, 0.9, 1.1);
      if (o.seek !== undefined) {
        own.at = num(o.seek, 0, 0, 86400);
        if (player && player.el.readyState > 0) player.el.currentTime = own.at;
        else dropPlayer(); // not loaded yet: begin again from there
      }
      syncOwn();
    },
    otherApp(on) { outside = !!on; applySession(); if (ctx) syncSong(); syncOwn(); },
    ready,
    names: { play: synth.sfxNames, loop: synth.loopNames, music: SCENES },
    get state() { return { recorded: Object.keys(recorded).length, unlocked, context: ctx ? ctx.state : 'none', muted, volume: Object.assign({}, volume), music: player ? 'own' : song ? song.name : 'off', ownAt: player ? player.el.currentTime : null, ownPlaying: !!player && !player.el.paused, ownSeeking: !!player && player.el.seeking, ownLength: player ? player.el.duration || 0 : 0, intensity: energy }; },
    // For meters and tests: an analyser on the final output, or null before the first tap.
    tap() { if (!ctx) return null; const a = ctx.createAnalyser(); bus.limiter.connect(a); return a; },
  };
})(typeof window !== 'undefined' ? window : globalThis);
