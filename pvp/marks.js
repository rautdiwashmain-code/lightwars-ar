// Draws the enemy markers of a friend battle over the camera picture: name and health above every opponent in view,
// a brighter sign over the ones your team marked, and a hint for marked opponents this phone cannot see.
//
//   const marks = mountMarks(layer, pvp, video);  // layer: an empty element that covers the screen, under the buttons
//   marks.tick();                                 // every drawn frame
//   marks.unmount();

const CSS = `
.pvm{position:absolute;inset:0;overflow:hidden;pointer-events:none;font:800 17px/1 "Saira Extra Condensed","Arial Narrow",sans-serif;color:#fff}
.pvm>div{position:absolute;left:0;top:0;display:grid;justify-items:center;gap:3px;will-change:transform}
.pvm b{max-width:130px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-shadow:0 0 3px #000,0 1px 2px #000}
.pvm i{display:block;width:58px;height:5px;background:#0b110fb3;border-radius:3px;overflow:hidden}
.pvm i::after{content:"";display:block;height:100%;width:var(--hp);background:#ff4260}
.pvm svg{width:20px;height:16px;overflow:visible;fill:#ff4260;stroke:#0b110f;stroke-width:1.5;stroke-linejoin:round}
.pvm .two{opacity:0}
.pvm .on b{color:#ff8a9c}.pvm .on svg{width:30px;height:24px}.pvm .on .two{opacity:1;animation:pvm 1s infinite}
.pvm .far{padding:6px 9px;background:#0b110fb3;border-left:3px solid #ff4260;border-radius:4px;font-size:15px}
.pvm .far i{display:none}.pvm .far svg{width:22px;height:18px;transform:rotate(var(--way))}.pvm .far.lost svg{display:none}
@keyframes pvm{50%{opacity:.25}}
@media(prefers-reduced-motion:reduce){.pvm .on .two{animation:none}}`;
// Two chevrons pointing at the opponent below; the outer one shows only when marked.
const SIGN = '<svg viewBox="0 0 30 24" aria-hidden="true"><path class="two" d="M3 0l12 8L27 0v5L15 13 3 5z"/><path d="M3 9l12 8 12-8v6l-12 9L3 15z"/></svg>';

export function mountMarks(layer, pvp, video) {
  const root = document.createElement('div'), tags = new Map();
  root.className = 'pvm';
  root.innerHTML = `<style>${CSS}</style>`;
  layer.append(root);

  function tagFor(id) {
    let el = tags.get(id);
    if (!el) {
      el = document.createElement('div');
      el.innerHTML = '<b></b><i></i>' + SIGN;
      root.append(el);
      tags.set(id, el);
    }
    return el;
  }

  function tick() {
    const list = pvp.markers(), W = root.clientWidth, H = root.clientHeight;
    // The picture fills the screen with its edges cut off, and grows while aiming.
    const r = video.getBoundingClientRect(), vw = video.videoWidth || 1, vh = video.videoHeight || 1;
    const k = Math.max(r.width / vw, r.height / vh), home = root.getBoundingClientRect();
    const midX = r.left + r.width / 2 - home.left, midY = r.top + r.height / 2 - home.top;
    let unseen = 0;
    for (const m of list) {
      const el = tagFor(m.id), away = !m.box;
      const who = away ? pvp.state.players.find((p) => p.id === m.by)?.name : null;
      const text = away ? (who ? `${m.name}, marked by ${who}` : `${m.name}, marked`) : m.name;
      if (el.firstChild.textContent !== text) el.firstChild.textContent = text;
      el.className = away ? (m.turn === null ? 'far lost' : 'far') : m.marked ? 'on' : '';
      el.style.opacity = m.alpha;
      el.style.setProperty('--hp', m.health + '%');
      let x, y;
      if (away) {
        x = W / 2;
        y = H * 0.24 + 40 * unseen++;
        // The sign points down when at rest; ahead is up.
        if (m.turn !== null) el.style.setProperty('--way', `${m.turn + Math.PI}rad`);
      } else {
        x = midX + (m.box.x + m.box.w / 2 - 0.5) * vw * k;
        y = midY + (m.box.y - 0.5) * vh * k - 6;
        if (x < -20 || x > W + 20) { el.style.opacity = 0; continue; }
        // Someone near fills the picture; keep the label below the top bar.
        x = Math.min(W - 40, Math.max(40, x));
        y = Math.max(H * 0.24, y);
      }
      el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`;
    }
    for (const [id, el] of tags) if (!list.some((m) => m.id === id)) { el.remove(); tags.delete(id); }
  }
  return { tick, unmount() { root.remove(); tags.clear(); } };
}
