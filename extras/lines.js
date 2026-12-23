// Your own death line: up to 2.5 seconds of your voice, played on every phone in the match when you are out.
// Kept on this phone. It goes only to the phones in your room, which forget it when the room closes.

const RATE = 11025, SECONDS = 2.5, KEY = 'lw-line';
const MU = 255;
const pack = (x) => { const s = Math.sign(x), y = Math.log(1 + MU * Math.min(1, Math.abs(x))) / Math.log(1 + MU); return Math.round((s * y + 1) * 127.5); };
const unpack = (b) => { const y = b / 127.5 - 1; return Math.sign(y) * ((1 + MU) ** Math.abs(y) - 1) / MU; };

/** Raw sound to text: quiet ends cut off, made evenly loud, 8 bits a sample. '' when nothing was said. */
export function encode(pcm, rate) {
  const win = Math.round(rate * 0.02), loud = [];
  for (let i = 0; i + win <= pcm.length; i += win) { let e = 0; for (let j = 0; j < win; j++) e += pcm[i + j] ** 2; loud.push(Math.sqrt(e / win)); }
  const peak = Math.max(0, ...loud), first = loud.findIndex((e) => e > peak * 0.12), last = loud.findLastIndex((e) => e > peak * 0.12);
  if (peak < 0.008) return '';
  const a = Math.max(0, (first - 3) * win), b = Math.min(pcm.length, (last + 8) * win), top = pcm.slice(a, b).reduce((m, x) => Math.max(m, Math.abs(x)), 0);
  const n = Math.min(Math.floor((b - a) * RATE / rate), RATE * SECONDS), step = rate / RATE, bytes = new Uint8Array(n);
  for (let i = 0; i < n; i++) { // average over each step, so high notes do not turn into noise
    const from = a + Math.floor(i * step), to = Math.min(b, Math.max(from + 1, a + Math.floor((i + 1) * step)));
    let sum = 0; for (let j = from; j < to; j++) sum += pcm[j];
    bytes[i] = pack(sum / (to - from) / top * 0.95 * Math.min(1, i / 60, (n - i) / 200));
  }
  let s = ''; for (let i = 0; i < n; i += 4096) s += String.fromCharCode(...bytes.subarray(i, i + 4096));
  return btoa(s);
}
export function decode(text) { const s = atob(text), out = new Float32Array(Math.min(s.length, RATE * SECONDS)); for (let i = 0; i < out.length; i++) out[i] = unpack(s.charCodeAt(i)); return out; }

export function createLines({ snd, store, session = () => {} }) {
  const theirs = new Map(); // player id -> {parts, buffer}
  let mine = store.get(KEY) || '', hear = store.get('lw-lines') !== '0', stop = null;

  function buffer(text) { const pcm = decode(text), b = snd.ctx.createBuffer(1, pcm.length, RATE); b.getChannelData(0).set(pcm); return b; }
  function say(text) {
    if (!snd.ctx || !snd.out || !snd.on || !text) return false;
    try { const n = snd.ctx.createBufferSource(), g = snd.ctx.createGain(); n.buffer = buffer(text); g.gain.value = 1.6; n.connect(g).connect(snd.out); n.start(); return true; } catch { return false; }
  }
  /** Records until told to stop or time is up. Resolves with '' (nothing heard) or the line; rejects when the mic is refused. */
  async function record(onLevel = () => {}) {
    session('play-and-record');
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } }); } catch (e) { session('playback'); throw e; }
    const ctx = new (window.AudioContext || window.webkitAudioContext)(), src = ctx.createMediaStreamSource(stream), tap = ctx.createScriptProcessor(2048, 1, 1), got = [];
    await ctx.resume();
    let n = 0;
    await new Promise((ok) => {
      stop = ok;
      tap.onaudioprocess = (e) => { const d = e.inputBuffer.getChannelData(0); got.push(d.slice()); n += d.length; onLevel(Math.min(1, n / ctx.sampleRate / SECONDS)); if (n >= ctx.sampleRate * SECONDS) ok(); };
      src.connect(tap); tap.connect(ctx.destination); // stays silent; Safari only runs it when connected
      setTimeout(ok, SECONDS * 1000 + 1500);
    });
    stop = null; tap.onaudioprocess = null; src.disconnect(); tap.disconnect();
    stream.getTracks().forEach((t) => t.stop());
    const rate = ctx.sampleRate, pcm = new Float32Array(n); let at = 0; for (const d of got) { pcm.set(d, at); at += d.length; }
    ctx.close(); session('playback');
    const line = n ? encode(pcm, rate) : '';
    if (line) { mine = line; store.set(KEY, line); }
    return line;
  }
  return {
    record, finish: () => stop?.(), preview: () => say(mine),
    remove() { mine = ''; store.set(KEY, ''); },
    get mine() { return mine; }, get hear() { return hear; }, set hear(v) { hear = v; store.set('lw-lines', v ? '1' : '0'); },
    got({ id, i, n, d }) { if (!n) return void theirs.delete(id); const t = theirs.get(id); const parts = !t || t.length !== n || i === 0 ? Array(n).fill(null) : t; parts[i] = d; theirs.set(id, parts); },
    has(id, me) { return hear && (id === me ? !!mine : !!theirs.get(id)?.every((d) => d !== null)); },
    out(id, me) { return hear && this.has(id, me) && say(id === me ? mine : theirs.get(id).join('')); },
    forget() { theirs.clear(); },
  };
}
