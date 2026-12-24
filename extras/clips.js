// Best-tag clips. The last few seconds of play are kept as small pictures in this phone's memory. When a good moment happens,
// they are set aside; a video is made only when the player taps for it. The replay plays the same pictures full screen. Nothing is uploaded, and leaving the page forgets it all.

const FPS = 12, BEFORE = 3.5, AFTER = 1.3, LONG = 640;

export function createClips({ video, gl, store, note = () => {} }) {
  const film = document.createElement('canvas'), pen = film.getContext('2d', { alpha: false });
  const able = !!(film.toBlob && film.captureStream && window.MediaRecorder);
  let on = able && store.get('lw-clips') !== '0', roll = [], due = 0, slow = 0, busy = false, best = null, open = null, step = 1 / FPS, stopped = false;

  let limit = 12, smooth = false; // milliseconds one picture may cost

  /** Same crop as the page: the camera picture covers the screen, the 3D layer lies over it. */
  function draw(scale, extra) {
    const W = innerWidth, H = innerHeight, k = LONG / Math.max(W, H), w = Math.round(W * k / 2) * 2, h = Math.round(H * k / 2) * 2;
    if (film.width !== w || film.height !== h) { film.width = w; film.height = h; }
    const vw = video.videoWidth, vh = video.videoHeight;
    if (vw && !video.hidden) {
      const c = Math.max(w / vw, h / vh) * scale;
      pen.drawImage(video, (w - vw * c) / 2, (h - vh * c) / 2, vw * c, vh * c);
    } else { pen.fillStyle = '#0b110f'; pen.fillRect(0, 0, w, h); }
    pen.drawImage(gl, 0, 0, w, h);
    extra?.(pen, w, h);
  }

  /** Call right after the 3D picture is drawn. */
  function frame(dt, live, scale = 1, extra) {
    if (!on || stopped || !live) { if (!live && roll.length && !open) roll = []; return; }
    if ((due -= dt) > 0 || busy) return;
    due = Math.max(0, due + (smooth ? step * FPS / 18 : step)); // the slow replay needs more pictures
    const t0 = performance.now();
    try { draw(scale, extra); } catch { stopped = true; return; }
    busy = true;
    const list = roll, at = t0 / 1000;
    film.toBlob((blob) => { busy = false; if (blob) { list.push({ at, blob }); trim(); } }, 'image/jpeg', 0.72);
    // Playing smoothly comes first: on a phone that is slow at this, take fewer pictures, then none.
    slow += ((performance.now() - t0) - slow) * 0.1;
    if (slow > limit && list.length > 10) { if (step < 0.15) { step *= 1.5; slow = 6; } else { stopped = true; note('Clips are off: this phone needs the power to play'); } }
    if (open && at >= open.until) close();
  }
  function trim() { const now = performance.now() / 1000; if (!open) while (roll.length && now - roll[0].at > BEFORE + 0.5) roll.shift(); }

  /** Something worth keeping just happened. The highest score of a match is the one that stays. x and y say where on the picture, -1 to 1. */
  function mark(score, title, detail = '', x = 0, y = 0) {
    if (!on || stopped || !roll.length) return;
    const now = performance.now() / 1000;
    if (open) { if (score >= open.score) Object.assign(open, { score, title, detail, x, y, tag: now, until: now + AFTER }); return; }
    if (best && score < best.score) return;
    open = { score, title, detail, x, y, tag: now, until: now + AFTER };
  }
  function close() {
    const from = open.tag - BEFORE, frames = roll.filter((f) => f.at >= from);
    if (frames.length > 8 && (!best || open.score >= best.score)) best = { ...open, frames, start: frames[0].at };
    open = null;
    trim();
  }
  const finish = () => { if (open) close(); };
  const reset = () => { roll = []; best = open = null; closeReplay(); };

  // ---- playing it back, and making the video ----
  const load = (f) => new Promise((ok, no) => { const i = new Image(), u = URL.createObjectURL(f.blob); i.onload = () => { URL.revokeObjectURL(u); ok(i); }; i.onerror = no; i.src = u; });
  function paint(ctx, img, c, t) {
    const { width: w, height: h } = ctx.canvas, tag = c.tag - c.start, since = t - tag;
    const zoom = since > 0 ? 1 + 0.12 * Math.min(1, since / 0.25) : 1; // a small push in on the tag
    ctx.drawImage(img, w / 2 - w * zoom / 2, h / 2 - h * zoom / 2, w * zoom, h * zoom);
    const u = Math.min(w, h) / 360;
    ctx.textAlign = 'center'; ctx.shadowColor = '#000c'; ctx.shadowBlur = 6 * u;
    if (since > 0) {
      ctx.fillStyle = '#d2ff3c'; ctx.font = `800 ${64 * u}px "Saira Extra Condensed",Impact,sans-serif`;
      ctx.fillText(c.title, w / 2, h * 0.24, w * 0.92);
      ctx.fillStyle = '#fff'; ctx.font = `600 ${19 * u}px Saira,system-ui,sans-serif`;
      ctx.fillText(c.detail, w / 2, h * 0.24 + 28 * u, w * 0.92);
    }
    ctx.fillStyle = '#fff'; ctx.font = `800 ${26 * u}px "Saira Extra Condensed",Impact,sans-serif`;
    ctx.fillText('Lightwars AR', w / 2, h - 22 * u);
    ctx.shadowBlur = 0;
  }
  // ---- the replay: fills the screen at the end of a round, slow around the kill, moving in on it ----
  let show = null;
  const closeReplay = () => { if (!show) return; show.over = true; show.el.remove(); const { done } = show; show = null; done?.(); };
  /** Plays the best moment over the whole screen. Answers false when there is none. The game never waits for it, and Skip is always there. */
  function replay({ people = false, sound, done } = {}) {
    finish(); closeReplay();
    if (!best) return false;
    const c = best, me = show = { over: false, done }, make = (tag, cls, text = '') => Object.assign(document.createElement(tag), { className: cls, textContent: text });
    const el = me.el = make('section', 'lwx-replay'), view = document.createElement('canvas'), name = make('div', 'k'), bar = make('div', 'a'), hint = make('em', '', people ? 'It shows your friend, so ask before you post it.' : '');
    const again = make('button', '', 'Watch again'), share = make('button', '', 'Make video'), skip = make('button', 'p', 'Skip');
    name.append(make('b', '', c.title), make('span', '', c.detail)); bar.append(again, share, skip); el.append(view, make('div', 'r', 'REPLAY'), name, hint, bar); el.setAttribute('aria-label', 'Replay of your best moment'); document.body.append(el);
    again.hidden = share.hidden = hint.hidden = true; skip.onclick = closeReplay; let images = null, file = null, turn = 0;
    const ctx = view.getContext('2d'), tag = c.tag - c.start, end = c.frames.at(-1).at - c.start, from = Math.max(0, tag - 1.9);
    async function play() {
      const mine = ++turn; let t = from, last = performance.now(), hit = false; again.hidden = share.hidden = hint.hidden = true; skip.textContent = 'Skip';
      while (!me.over && mine === turn && t < end) {
        const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now; t = Math.min(end, t + dt * (t > tag - 0.35 && t < tag + 0.55 ? 0.3 : 1));
        if (!hit && t >= tag) { hit = true; sound?.(); }
        let i = c.frames.findIndex((f) => f.at - c.start > t); if (i < 0) i = c.frames.length - 1; const a = Math.max(0, i - 1), ta = c.frames[a].at, tb = c.frames[i].at, mix = tb > ta ? Math.min(1, Math.max(0, (t + c.start - ta) / (tb - ta))) : 1;
        const e = Math.min(1, Math.max(0, (t - tag + 0.9) / 0.9)), z = 1 + 0.5 * e * e * (3 - 2 * e), w = view.width, h = view.height, fx = Math.max(-0.75, Math.min(0.75, c.x)) * w / 2, fy = -Math.max(-0.6, Math.min(0.6, c.y)) * h / 2;
        ctx.setTransform(z, 0, 0, z, w / 2 - fx * (z - 1) - w / 2 * z, h / 2 - fy * (z - 1) - h / 2 * z); ctx.globalAlpha = 1; ctx.drawImage(images[a], 0, 0); ctx.globalAlpha = mix; ctx.drawImage(images[i], 0, 0); ctx.globalAlpha = 1;
        await new Promise((r) => setTimeout(r, 16));
      }
      if (!me.over && mine === turn) { again.hidden = share.hidden = false; hint.hidden = !people; skip.textContent = 'Continue'; }
    }
    again.onclick = play;
    share.onclick = async () => {
      if (file) return void give(file);
      share.disabled = again.disabled = true; share.textContent = 'Making video';
      try { file = await makeVideo(c, images); share.textContent = navigator.canShare?.({ files: [file] }) ? 'Save or share' : 'Save video'; share.disabled = false; }
      catch (e) { console.warn('[clips]', e); share.textContent = 'This phone could not make the video'; }
      again.disabled = false;
    };
    Promise.all(c.frames.map(load)).then((all) => { images = all; view.width = all[0].naturalWidth; view.height = all[0].naturalHeight; return play(); }).catch((e) => { console.warn('[clips]', e); if (show === me) closeReplay(); });
    return true;
  }
  /** The video of a clip, made on a canvas of its own. */
  async function makeVideo(c, images) { const v = document.createElement('canvas'); v.width = images[0].naturalWidth; v.height = images[0].naturalHeight; return record(v.getContext('2d'), c, images); }

  /** Runs the clip on a canvas in real time. Slows down just after the tag. */
  async function run(ctx, c, images, alive, once) {
    const end = c.frames.at(-1).at - c.start, tag = c.tag - c.start;
    do {
      const t0 = performance.now();
      for (;;) {
        if (!alive()) return;
        let t = (performance.now() - t0) / 1000;
        if (t > tag) t = tag + (t - tag) * 0.6;
        if (t > end) break;
        let i = c.frames.findIndex((f) => f.at - c.start > t);
        i = i < 0 ? c.frames.length - 1 : Math.max(0, i - 1);
        paint(ctx, images[i], c, t);
        await new Promise((r) => setTimeout(r, 33));
      }
      if (!once) await new Promise((r) => setTimeout(r, 500));
    } while (!once);
  }
  async function record(ctx, c, images) {
    const type = ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((x) => MediaRecorder.isTypeSupported(x));
    const stream = ctx.canvas.captureStream(30), rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 3e6 }), bits = [];
    rec.ondataavailable = (e) => { if (e.data.size) bits.push(e.data); };
    const done = new Promise((ok, no) => { rec.onstop = ok; rec.onerror = no; setTimeout(() => no(new Error('recorder stalled')), 20000); });
    rec.start(500);
    await run(ctx, c, images, () => true, true);
    await new Promise((r) => setTimeout(r, 150));
    rec.stop();
    await done;
    stream.getTracks().forEach((t) => t.stop());
    const kind = (rec.mimeType || type).split(';')[0], blob = new Blob(bits, { type: kind });
    if (blob.size < 5000) throw new Error('empty video');
    return new File([blob], 'lightwars-best-tag.' + (kind.includes('mp4') ? 'mp4' : 'webm'), { type: kind });
  }

  /** A card with the best moment playing and a button to save it, or null when there is none. */
  function card({ people = false } = {}) {
    finish();
    if (!best) return null;
    const c = best, el = document.createElement('div'), view = document.createElement('canvas'), side = document.createElement('div');
    const head = document.createElement('b'), text = document.createElement('p'), go = document.createElement('button');
    el.className = 'lwx-clip'; head.textContent = 'Your best moment';
    text.textContent = c.title + (c.detail ? ', ' + c.detail : '') + '. ' + (people ? 'It shows your friend, so ask before you post it. ' : '') + 'It stays on this phone until you share it.';
    go.textContent = 'Make video';
    side.append(head, text, go); el.append(view, side);
    let images = null, playing = 0, file = null;
    const ready = (async () => {
      images = await Promise.all(c.frames.map(load));
      view.width = images[0].naturalWidth; view.height = images[0].naturalHeight;
    })();
    // The loop stops by itself once the card has left the page.
    const play = () => { const mine = ++playing; let seen = false; run(view.getContext('2d'), c, images, () => mine === playing && (el.isConnected ? (seen = true) : !seen), false); };
    ready.then(play, () => el.remove());
    go.onclick = async () => {
      if (file) return void give(file);
      go.disabled = true; go.textContent = 'Making video';
      try {
        await ready; playing++;
        file = await record(view.getContext('2d'), c, images);
        go.textContent = navigator.canShare?.({ files: [file] }) ? 'Save or share' : 'Save video';
      } catch (e) { console.warn('[clips]', e); go.textContent = 'This phone could not make the video'; return; }
      finally { play(); }
      go.disabled = false;
    };
    return el;
  }
  // Sharing needs its own tap, so it is never part of making the video.
  async function give(file) {
    if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    const a = document.createElement('a'), u = URL.createObjectURL(file);
    a.href = u; a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 60000);
  }

  return { frame, mark, card, replay, closeReplay, reset, able, get on() { return on; }, set on(v) { on = able && v; store.set('lw-clips', v ? '1' : '0'); reset(); }, set limit(v) { limit = v; }, set smooth(v) { smooth = v; }, get showing() { return !!show; }, get best() { return best; }, get stopped() { return stopped; } };
}
