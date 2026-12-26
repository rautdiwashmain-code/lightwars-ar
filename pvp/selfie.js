// The optional selfie badge. Off until the player takes a picture in the room; for one match, in memory only.
//
//   const panel = selfiePanel(pvp, { pauseCamera, resumeCamera });  // panel.el goes in the lobby, panel.destroy() when leaving
//   const photos = badgePhotos(layer, pvp, { below });              // layer: an empty element over the 3D canvas; below: the message
//   photos.tick(camera, [[id, sprite], ...]);                       // every drawn frame: the badge sprite of each fallen fighter
//   photos.tagged(id);                                              // when `id` is tagged out, beside the message
//   photos.destroy();
//
// Pictures are page elements, not part of the 3D picture, so best-moment clips never contain them.
import { cleanBadge } from './badge.js?v=41';

const SIDE = 256;
const CSS = `
.lws{display:grid;gap:10px}.lws p{margin:0}.lws .row{display:flex;gap:10px}.lws .row>*{flex:1}
.lws .top{display:flex;align-items:center;gap:12px;min-height:48px}.lws .top b{flex:1}
.lws .round{width:min(56vw,220px);aspect-ratio:1;border-radius:50%;object-fit:cover;background:#141c19;border:4px solid #f4f6f2;justify-self:center}
.lws video.round{transform:scaleX(-1)}.lws img.small{width:48px;height:48px;border-radius:50%;object-fit:cover;border:2px solid #f4f6f2}
.lwb{position:absolute;inset:0;overflow:hidden;pointer-events:none}
.lwb img{position:absolute;left:0;top:0;border-radius:50%;object-fit:cover}
.lwb .tag{width:60px;height:60px;border:3px solid #f4f6f2;transition:opacity .25s}`;

function el(tag, props = {}, ...kids) {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids.filter(Boolean));
  return n;
}

/** The middle square of a camera frame, as a small jpeg. Nothing else about the picture is changed. */
export function snapshot(video) {
  const w = video.videoWidth, h = video.videoHeight, s = Math.min(w, h);
  if (!s) return null;
  const c = el('canvas', { width: SIDE, height: SIDE });
  c.getContext('2d').drawImage(video, (w - s) / 2, (h - s) / 2, s, s, 0, 0, SIDE, SIDE);
  for (const quality of [0.88, 0.75, 0.6]) {
    const url = cleanBadge(c.toDataURL('image/jpeg', quality));
    if (url) return url;
  }
  return null;
}

/** pauseCamera() frees the game's camera, because a phone gives out one at a time; resumeCamera() takes it back. */
export function selfiePanel(pvp, { pauseCamera = () => {}, resumeCamera = () => {} } = {}) {
  const root = el('div', { className: 'lws' });
  let stage = 'off', shot = null, stream = null, video = null, problem = '', mine = null, turn = 0;

  function stop() {
    turn++;
    if (stage !== 'camera') return;
    stream?.getTracks().forEach((t) => t.stop());
    if (video) video.srcObject = null;
    stream = video = null;
    stage = mine ? 'on' : 'off';
    resumeCamera();
  }
  async function open() {
    const now = ++turn;
    problem = '';
    shot = null;
    stage = 'camera';
    video = el('video', { className: 'round', muted: true, playsInline: true, autoplay: true });
    draw();
    pauseCamera();
    try {
      const got = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'user' }, width: { ideal: 640 }, height: { ideal: 640 } } });
      if (now !== turn) { got.getTracks().forEach((t) => t.stop()); return; }
      stream = got;
      video.srcObject = got;
      await video.play();
    } catch {
      if (now !== turn) return;
      stop();
      problem = 'The front camera did not open. Allow the camera for this page and try again.';
      draw();
    }
  }
  function take() {
    const url = video && snapshot(video);
    if (!url) return;
    stop();
    shot = url;
    stage = 'check';
    draw();
  }
  function use() {
    const ok = pvp.setBadge(shot);
    mine = ok ? shot : null;
    problem = ok ? '' : 'That did not work. Take another one.';
    shot = null;
    stage = ok ? 'on' : 'off';
    draw();
  }
  function remove() {
    pvp.setBadge(null);
    mine = shot = null;
    stage = 'off';
    draw();
  }
  const button = (textContent, onclick, className = '') => el('button', { type: 'button', textContent, onclick, className });

  function draw() {
    const over = pvp.state?.phase === 'ended';
    root.replaceChildren(
      el('style', { textContent: CSS }),
      el('div', { className: 'top' }, el('b', { textContent: 'Selfie badge' }), mine ? el('img', { className: 'small', src: mine, alt: 'Your selfie' }) : null, el('span', { textContent: mine ? 'On' : 'Off' })),
      ...(over ? [el('p', { textContent: 'Selfies from that match are deleted. You can take a new one for the next match.' })]
        : stage === 'camera' ? [video, el('div', { className: 'row' }, button('Take photo', take, 'go'), button('Cancel', () => { stop(); draw(); }))]
          : stage === 'check' ? [el('img', { className: 'round', src: shot, alt: 'Your new selfie' }), el('p', { textContent: 'Everyone in this room will be able to see it.' }), el('div', { className: 'row' }, button('Use this photo', use, 'go'), button('Retake', open)), button('Cancel', () => { shot = null; stage = mine ? 'on' : 'off'; draw(); })]
            : [el('p', { textContent: 'Optional. When you are tagged out, players in this room see your photo in a round badge with your name. It goes only to their phones and is deleted when the match ends.' }),
              el('div', { className: 'row' }, button(mine ? 'Take a new one' : 'Take a selfie', open), mine ? button('Delete photo', remove) : null)]),
      problem ? el('p', { className: 'err', textContent: problem }) : '',
    );
  }

  let phase = pvp.state?.phase;
  const offs = [
    pvp.on('state', (s) => {
      if (s?.phase === phase) return;
      phase = s?.phase;
      // The match does not wait for a selfie.
      if (phase !== 'lobby') { stop(); shot = null; if (stage === 'check') stage = mine ? 'on' : 'off'; }
      if (phase === 'ended') { mine = null; stage = 'off'; }
      draw();
    }),
    pvp.on('badge', ({ id, image }) => {
      if (image || id !== pvp.state?.me || !mine) return;
      mine = null;
      if (stage === 'on') stage = 'off';
      draw();
    }),
  ];
  offs.push(pvp.on('left', () => { stop(); mine = shot = null; problem = ''; stage = 'off'; phase = undefined; draw(); }));
  const hidden = () => { if (document.hidden && stage === 'camera') { stop(); draw(); } };
  document.addEventListener('visibilitychange', hidden);
  draw();
  return {
    el: root,
    destroy() {
      offs.forEach((f) => f());
      document.removeEventListener('visibilitychange', hidden);
      resumeCamera = () => {}; // the page decides what happens to its camera after this
      stop();
      mine = shot = null;
      root.replaceChildren();
    },
  };
}

/** Where a badge sprite's round picture lies on screen: {x, y, r} in pixels, or null when it is behind the camera. */
export function badgeSpot(sprite, camera, W, H) {
  sprite.updateWorldMatrix(true, false);
  const m = sprite.matrixWorld.elements, v = camera.matrixWorldInverse.elements, p = camera.projectionMatrix.elements;
  const at = (row) => v[row] * m[12] + v[row + 4] * m[13] + v[row + 8] * m[14] + v[row + 12];
  const x = at(0), y = at(1), z = at(2);
  if (z > -0.05) return null;
  const wide = Math.hypot(m[0], m[1], m[2]), tall = Math.hypot(m[4], m[5], m[6]);
  // The visuals module draws the circle at (160, 148) with radius 128 on a 320 by 384 picture, its white ring 5 inside.
  return {
    x: W / 2 * (1 + (p[0] * x + p[8] * z) / -z), y: H / 2 * (1 - (p[5] * (y + tall * (0.5 - 148 / 384)) + p[9] * z) / -z),
    r: W / 2 * p[0] * wide * (124 / 320) / -z,
  };
}

export function badgePhotos(layer, pvp, { below } = {}) {
  const root = el('div', { className: 'lwb' }, el('style', { textContent: CSS })), up = new Map();
  let tag = null, timer;
  layer.append(root);
  const drop = (id) => { const e = up.get(id); if (e) { e.remove(); e.removeAttribute('src'); up.delete(id); } };
  const untag = () => { clearTimeout(timer); if (tag) { tag.img.remove(); tag.img.removeAttribute('src'); tag = null; } };
  const off = pvp.on('badge', ({ id, image }) => { drop(id); if (!image && tag?.id === id) untag(); });

  function tick(camera, fallen) {
    const seen = new Set();
    for (const [id, sprite] of fallen) {
      const image = sprite && pvp.badge(id), at = image && badgeSpot(sprite, camera, root.clientWidth, root.clientHeight);
      if (!at) continue;
      seen.add(id);
      let img = up.get(id);
      if (!img) { img = el('img', { src: image, alt: '' }); up.set(id, img); root.append(img); }
      img.style.width = img.style.height = `${(at.r * 2).toFixed(1)}px`;
      img.style.transform = `translate(${(at.x - at.r).toFixed(1)}px,${(at.y - at.r).toFixed(1)}px)`;
      img.style.opacity = sprite.material.opacity;
    }
    for (const id of [...up.keys()]) if (!seen.has(id)) drop(id);
  }
  function tagged(id) {
    untag();
    const image = pvp.badge(id);
    if (!image) return;
    const img = el('img', { className: 'tag', src: image, alt: '' });
    root.append(img);
    const place = () => { const b = below?.getBoundingClientRect(); img.style.left = `${(b ? b.left + b.width / 2 : innerWidth / 2) - 30}px`; img.style.top = `${b ? b.bottom + 6 : innerHeight * 0.3}px`; };
    place();
    requestAnimationFrame(place); // once the new message is laid out
    tag = { id, img };
    timer = setTimeout(() => { img.style.opacity = 0; timer = setTimeout(untag, 300); }, 2400);
  }
  return { tick, tagged, clear() { untag(); for (const id of [...up.keys()]) drop(id); }, destroy() { off(); this.clear(); root.remove(); } };
}
