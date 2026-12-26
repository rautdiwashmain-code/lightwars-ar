/* Lightwars AR: button layouts. Players drag, resize and fade the on-screen buttons and keep up to three named presets.
   window.LWControls.create({ hud, onOpen, onClose, onChange }) -> { open, close, refresh, isOpen, name }
   A new button joins the editor by itself: give it an id and data-ctl="Label" inside #hud.
   On the Default layout nothing here touches the page, so the stylesheet stays in charge. */
(() => {
  const KEY = 'lw-buttons', SLOTS = 3, SIZE = [60, 180], FADE = [20, 100];
  const LABELS = { fire: 'Fire', aim: 'Aim', shield: 'Shield', rocket: 'Rocket', grenade: 'Grenade', flash: 'Flash bang', dodge: 'Dodge', pbtn: 'Pause', mine: 'Mine' };
  // Only exists in some modes, and shifts its neighbours when it does, so it is left out while hidden
  const BAGGED = ['rocket', 'flash', 'mine', 'mark'];
  const SOMETIMES = ['dodge', 'walk', 'camera'];
  const clamp = (v, a, b) => Math.min(Math.max(a, b), Math.max(a, v));
  const copy = v => JSON.parse(JSON.stringify(v));
  const blank = i => ({ name: 'Preset ' + (i + 1), p: {}, l: {}, known: [] });

  const CSS = `
.lwc-pin{position:fixed!important;margin:0!important}
.lwc-set #slots{transform:none!important}
.lwc-fade:not(.down){filter:opacity(var(--lwc-o))}
.lwc-edit .screen{display:none!important}
.lwc-edit #hud .lwc{opacity:1!important;outline:1.5px dashed #ffffff80;outline-offset:3px}
.lwc-edit #hud .lwc[hidden]:not(.lwc-out){display:grid!important;place-items:center;place-content:center}
.lwc-edit #hud .lwc-bad{outline-color:#ff4260}
.lwc-edit #hud .lwc-sel{outline:2.5px solid #d2ff3c}
.lwc-edit #hud #msg,.lwc-edit #hud #hint,.lwc-edit #hud #arrows,.lwc-edit #hud #buff{visibility:hidden}
#lwc{position:fixed;inset:0;z-index:8;touch-action:none;color:#f4f7ef;font:600 15px/1.2 Saira,system-ui,sans-serif}
#lwc-dim{position:fixed;inset:0;background:#0b110fb3;pointer-events:none}
#lwc .panel{position:absolute;left:max(12px,var(--sal,env(safe-area-inset-left)));right:max(12px,var(--sar,env(safe-area-inset-right)));top:max(12px,var(--sat,env(safe-area-inset-top)));max-width:480px;margin:0 auto;padding:10px;display:grid;gap:8px;background:#0b110ff2;border:1.5px solid #ffffff4d;border-radius:8px;transition:opacity .12s}
#lwc .panel.low{top:auto;bottom:max(12px,var(--sab,env(safe-area-inset-bottom)))}
#lwc.moving .panel{opacity:.12;pointer-events:none}
#lwc button{min-height:44px;padding:0 6px;border-radius:6px;border:1.5px solid #ffffff4d;font:inherit;color:inherit;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#lwc button:disabled{opacity:.4}
#lwc .tabs,#lwc .acts{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}
#lwc .tabs .on{border:2.5px solid #d2ff3c;color:#d2ff3c}
#lwc .done{background:#d2ff3c;color:#10160a;border-color:#d2ff3c}
#lwc .name{display:grid;grid-template-columns:1fr 84px;gap:6px}
#lwc input[type=text]{min-height:44px;padding:0 12px;border-radius:6px;border:1.5px solid #ffffff66;background:#0b110f;color:inherit;font:600 17px Saira,system-ui,sans-serif;user-select:text;-webkit-user-select:text;touch-action:auto}
#lwc .who{display:grid;grid-template-columns:52px 1fr 52px;gap:6px;align-items:center;text-align:center;font-size:17px}
#lwc .who svg{display:block;margin:auto}
#lwc .sl{display:grid;gap:0 16px}
#lwc label{display:grid;grid-template-columns:60px 1fr 48px;gap:8px;align-items:center;min-height:40px}
#lwc output{text-align:right;font-variant-numeric:tabular-nums}
#lwc input[type=range]{-webkit-appearance:none;appearance:none;width:100%;height:40px;margin:0;background:none;touch-action:none}
#lwc input[type=range]::-webkit-slider-runnable-track{height:6px;border-radius:3px;background:#ffffff40}
#lwc input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:28px;height:28px;margin-top:-11px;border-radius:50%;background:#d2ff3c;border:0}
#lwc input[type=range]::-moz-range-track{height:6px;border-radius:3px;background:#ffffff40}
#lwc input[type=range]::-moz-range-thumb{width:28px;height:28px;border-radius:50%;background:#d2ff3c;border:0}
#lwc p{margin:0;font-weight:400;font-size:14px;color:#c3ccc4;text-align:center;min-height:17px}
#lwc :focus-visible{outline:3px solid #fff;outline-offset:2px}
.right:has(>#pbtn.lwc-pin){padding-right:54px}
@media(max-width:350px){#lwc .tabs button{font-size:13px;padding:0 1px}}
@media(max-height:480px){#lwc .panel{max-width:440px;gap:5px;padding:8px}#lwc .sl{grid-template-columns:1fr 1fr}#lwc label{grid-template-columns:54px 1fr 42px}}`;

  const LOOK = 2; // Presets made for an earlier look stay saved, but the player starts on the default one.

  function load() {
    let d = null; try { d = JSON.parse(localStorage.getItem(KEY)); } catch {}
    const sets = Array.from({ length: SLOTS }, (_, i) => {
      const s = d?.sets?.[i], out = blank(i); if (!s || typeof s !== 'object') return out;
      if (typeof s.name === 'string' && s.name.trim()) out.name = s.name.trim().slice(0, 12);
      if (Array.isArray(s.known)) out.known = s.known.filter(k => typeof k === 'string');
      for (const o of ['p', 'l']) for (const [id, v] of Object.entries(s[o] || {})) {
        const n = {}; if (!v) continue;
        if (Number.isFinite(v.x) && Number.isFinite(v.y) && 'lcr'.includes(v.ax) && 'tcb'.includes(v.ay)) Object.assign(n, { ax: v.ax, x: v.x, ay: v.ay, y: v.y });
        if (Number.isFinite(v.s)) n.s = clamp(v.s, ...SIZE); if (Number.isFinite(v.o)) n.o = clamp(v.o, ...FADE);
        out[o][id] = n;
      }
      return out;
    });
    return { look: LOOK, on: d?.look === LOOK && Number.isInteger(d?.on) && d.on >= -1 && d.on < SLOTS ? d.on : -1, sets };
  }

  function create({ hud, onOpen, onClose, onChange } = {}) {
    const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding:var(--sat,env(safe-area-inset-top)) var(--sar,env(safe-area-inset-right)) var(--sab,env(safe-area-inset-bottom)) var(--sal,env(safe-area-inset-left))'; document.body.append(probe);
    const data = load(); let editing = false, placed = new Map();
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); return true; } catch { return false; } };
    const side = () => innerWidth > innerHeight ? 'l' : 'p';
    const current = () => data.sets[data.on] || null;

    function items() {
      const list = [], add = (id, label, el) => { if (el && !list.some(i => i.el === el)) { el.classList.add('lwc'); list.push({ id, label, el }); } };
      for (const id in LABELS) add(id, LABELS[id], hud.querySelector('#' + id));
      [...(hud.querySelector('#slots')?.children || [])].forEach((el, i) => add('slot' + (i + 1), 'Gun slot ' + (i + 1), el));
      for (const el of hud.querySelectorAll('[data-ctl]')) if (el.id) add(el.id, el.dataset.ctl, el);
      return list.filter(i => { const out = SOMETIMES.includes(i.id) && i.el.hidden; i.el.classList.toggle('lwc-out', out); return !out; });
    }
    function unpin(el) {
      el.classList.remove('lwc-pin', 'lwc-fade'); for (const k of ['left', 'top', 'width', 'height', 'right', 'bottom', 'scale', '--lwc-o']) el.style.removeProperty(k);
    }
    /* Where the stylesheet alone would put every button on this screen */
    function natural(list) {
      const shut = hud.hidden, bag = hud.classList.contains('bagged'), wasEdit = document.body.classList.contains('lwc-edit'), out = new Map();
      document.body.classList.remove('lwc-edit'); hud.hidden = false; hud.classList.remove('lwc-set'); hud.classList.add('bagged'); for (const i of list) unpin(i.el);
      for (const { id, el } of list) {
        const h = el.hidden, down = el.classList.contains('down'); el.hidden = false; el.classList.remove('down');
        const r = el.getBoundingClientRect(); out.set(id, { cx: r.left + r.width / 2, cy: r.top + r.height / 2, w: r.width, h: r.height }); el.hidden = h; el.classList.toggle('down', down);
      }
      hud.hidden = shut; hud.classList.toggle('bagged', bag); document.body.classList.toggle('lwc-edit', wasEdit); return out;
    }
    /* Kept in pixels from the nearest edge, so a layout stays under the thumb when the browser bars come and go */
    const enc = (cx, cy) => {
      const W = innerWidth, H = innerHeight, ax = cx < W * .4 ? 'l' : cx > W * .6 ? 'r' : 'c', ay = cy < H * .4 ? 't' : cy > H * .6 ? 'b' : 'c', n = v => Math.round(v * 10) / 10;
      return { ax, x: n(ax === 'l' ? cx : ax === 'r' ? W - cx : cx - W / 2), ay, y: n(ay === 't' ? cy : ay === 'b' ? H - cy : cy - H / 2) };
    };
    const dec = v => ({ cx: v.ax === 'l' ? v.x : v.ax === 'r' ? innerWidth - v.x : innerWidth / 2 + v.x, cy: v.ay === 't' ? v.y : v.ay === 'b' ? innerHeight - v.y : innerHeight / 2 + v.y });
    function inside(b) {
      const c = getComputedStyle(probe), f = k => (parseFloat(c[k]) || 0) + 4, w = b.w * b.s / 200, h = b.h * b.s / 200;
      b.cx = clamp(b.cx, f('paddingLeft') + w, innerWidth - f('paddingRight') - w); b.cy = clamp(b.cy, f('paddingTop') + h, innerHeight - f('paddingBottom') - h); return b;
    }
    const clash = (a, b, gap = 0) => Math.abs(a.cx - b.cx) < (a.w * a.s + b.w * b.s) / 200 + gap && Math.abs(a.cy - b.cy) < (a.h * a.s + b.h * b.s) / 200 + gap;
    function draw(i, b) {
      const st = i.el.style; i.el.classList.add('lwc-pin'); i.el.classList.toggle('lwc-fade', b.o < 100);
      for (const [k, v] of [['width', b.w], ['height', b.h], ['left', b.cx - b.w / 2], ['top', b.cy - b.h / 2]]) st.setProperty(k, v + 'px', 'important'); st.setProperty('right', 'auto', 'important'); st.setProperty('bottom', 'auto', 'important'); st.scale = b.s / 100; st.setProperty('--lwc-o', b.o / 100);
    }

    function refresh() {
      const list = items(), set = current(); placed = new Map();
      hud.classList.toggle('lwc-set', !!set || editing); if (!set && !editing) { for (const i of list) unpin(i.el); return; }
      const nat = natural(list); for (const i of [...list]) if (!nat.get(i.id).w) list.splice(list.indexOf(i), 1); // not on this screen at all
      hud.classList.add('lwc-set'); const mine = set?.[side()] || {}, fresh = [];
      for (const i of list) {
        const v = mine[i.id] || {}, b = { ...nat.get(i.id), s: v.s ?? 100, o: v.o ?? 100 }; if (v.ax) Object.assign(b, dec(v)); placed.set(i.id, inside(b));
        if (set?.known.length && !set.known.includes(i.id) && !mine[i.id]) fresh.push(b);
      }
      // A button added to the game after this preset was made must not land under one the player moved
      for (const b of fresh) {
        const x = b.cx, y = b.cy, free = () => [...placed.values()].every(o => o === b || !clash(b, o, 4));
        for (let r = 0; r <= 400 && !free(); r += 12) for (let a = 0; a < 16; a++) { b.cx = x + Math.cos(a * Math.PI / 8) * r; b.cy = y + Math.sin(a * Math.PI / 8) * r; inside(b); if (free()) break; }
        if (!free()) { b.cx = x; b.cy = y; inside(b); }
      }
      // gadgets stay in the bag until the player gives them a place of their own
      for (const i of list) !editing && BAGGED.includes(i.id) && !mine[i.id] ? unpin(i.el) : draw(i, placed.get(i.id));
      if (editing) panel();
    }

    /* ---------- Editor ---------- */
    let root, dim, sel = 'fire', undo = [], wasHidden = false, renaming = false, tip = '', opener = null;
    const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
    const button = (text, fn, cls) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = fn; return b; };
    const ui = {};
    function build() {
      root = el('div'); root.id = 'lwc'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Customize buttons'); dim = el('div'); dim.id = 'lwc-dim';
      const p = ui.panel = el('div', 'panel');
      ui.tabs = el('div', 'tabs'); for (let i = -1; i < SLOTS; i++) ui.tabs.append(button('', () => choose(i)));
      ui.name = el('div', 'name'); ui.input = el('input'); Object.assign(ui.input, { type: 'text', maxLength: 12, autocomplete: 'off', enterKeyHint: 'done' }); ui.input.setAttribute('aria-label', 'Preset name');
      ui.name.append(ui.input, button('OK', named, 'done'));
      const arrow = d => { const b = button('', () => cycle(d)); b.innerHTML = `<svg width="12" height="18" fill="none" stroke="currentColor" stroke-width="3"><path d="${d < 0 ? 'M10 2L3 9l7 7' : 'M2 2l7 7-7 7'}"/></svg>`; b.setAttribute('aria-label', d < 0 ? 'Previous button' : 'Next button'); return b; };
      const who = el('div', 'who'); ui.who = el('b'); who.append(arrow(-1), ui.who, arrow(1));
      const sl = el('div', 'sl');
      for (const [k, text, [min, max]] of [['s', 'Size', SIZE], ['o', 'Opacity', FADE]]) {
        const l = el('label'), r = el('input'), o = el('output'); Object.assign(r, { type: 'range', min, max, step: 5 }); l.append(el('span', '', text), r, o); sl.append(l); ui[k] = r; ui[k + 'o'] = o;
        let live = false; r.oninput = () => { if (!live) { if (!begin()) return panel(); live = true; } put(sel, { [k]: +r.value }); }; r.onchange = () => { live = false; };
      }
      ui.tip = el('p'); ui.tip.setAttribute('role', 'status');
      const acts = el('div', 'acts'); ui.undo = button('Undo', back); ui.reset = button('Reset', reset); acts.append(ui.undo, button('Mirror', flip), ui.reset, button('Done', () => close(), 'done'));
      p.append(ui.tabs, ui.name, who, sl, ui.tip, acts); root.append(p);
      drag();
    }
    function panel() {
      const set = current(), b = placed.get(sel), list = items().filter(i => placed.has(i.id)), on = list.find(i => i.id === sel);
      [...ui.tabs.children].forEach((t, n) => { const me = n - 1 === data.on; t.textContent = n ? data.sets[n - 1].name : 'Default'; t.classList.toggle('on', me); t.setAttribute('aria-pressed', me); });
      ui.tabs.hidden = renaming; ui.name.hidden = !renaming; ui.who.textContent = on?.label || '';
      if (b) for (const k of ['s', 'o']) { ui[k].value = b[k]; ui[k + 'o'].textContent = b[k] + '%'; }
      ui.undo.disabled = !undo.length; ui.reset.disabled = !set || !Object.keys({ ...set.p, ...set.l }).length;
      // Small screens ship with a few buttons touching, so only warn about ones the player moved
      const mine = set?.[side()] || {}; let bad = 0; const arrow = hud.querySelector('#leave')?.getBoundingClientRect(), al = arrow?.width && { cx: arrow.left + arrow.width / 2, cy: arrow.top + arrow.height / 2, w: arrow.width, h: arrow.height, s: 100 };
      for (const i of list) { const me = placed.get(i.id), hit = !!(al && mine[i.id] && clash(me, al, -8)) || [...placed].some(([id, o]) => id !== i.id && (mine[id] || mine[i.id]) && clash(me, o, -8)); bad += hit; i.el.classList.toggle('lwc-bad', hit); i.el.classList.toggle('lwc-sel', i.id === sel); }
      ui.tip.textContent = bad ? 'Buttons outlined in red overlap' : tip || (set ? 'Drag a button to move it. Tap ' + set.name + ' to rename' : 'Drag any button to start your own preset');
      if (b) { const need = ui.panel.offsetHeight + 24, top = b.cy - b.h * b.s / 200, low = b.cy + b.h * b.s / 200; ui.panel.classList.toggle('low', top < need && low < innerHeight - need); }
    }
    /* Before any change: leave Default alone by moving to an unused preset, and remember the state for Undo */
    function begin() {
      if (!current()) {
        const free = data.sets.findIndex(s => !Object.keys(s.p).length && !Object.keys(s.l).length);
        if (free < 0) { tip = 'All 3 presets are in use. Pick one to change it'; return false; }
        data.on = free; tip = 'Saving to ' + data.sets[free].name; undo = [];
      }
      undo.push(JSON.stringify([data.on, current()])); if (undo.length > 50) undo.shift(); return true;
    }
    function put(id, change) {
      const b = placed.get(id), i = items().find(n => n.id === id), set = current(); if (!b || !i || !set) return;
      Object.assign(b, change); inside(b); const v = set[side()][id] ||= {};
      if ('s' in change) v.s = b.s; if ('o' in change) v.o = b.o; Object.assign(v, enc(b.cx, b.cy));
      set.known = [...new Set([...set.known, ...placed.keys()])]; draw(i, b); save(); panel();
    }
    function choose(i) {
      if (i === data.on && i >= 0) { renaming = true; panel(); ui.input.value = current().name; ui.input.focus(); ui.input.select(); return; }
      data.on = i; undo = []; tip = ''; save(); refresh();
    }
    function named() { const n = ui.input.value.trim().slice(0, 12); if (n) current().name = n; renaming = false; ui.input.blur(); save(); panel(); }
    function cycle(d) { const l = items().filter(i => placed.has(i.id)), n = l.findIndex(i => i.id === sel); sel = l[(n + d + l.length) % l.length].id; panel(); }
    function back() { const u = undo.pop(); if (!u) return; const [on, set] = JSON.parse(u); data.on = on; data.sets[on] = { ...set, name: data.sets[on].name }; save(); refresh(); }
    function reset() { if (!current() || !begin()) return; const s = current(); s.p = {}; s.l = {}; s.known = []; tip = 'Reset. Undo brings it back'; save(); refresh(); }
    function flip() { if (!begin()) return panel(); for (const [id, b] of [...placed]) if (id !== 'pbtn') put(id, { cx: innerWidth - b.cx }); }

    function drag() {
      const at = new Map(); let grab = null, pinch = null;
      const dist = () => { const [a, b] = [...at.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
      root.addEventListener('pointerdown', e => {
        if (e.target !== root) return; e.preventDefault(); if (renaming) named(); try { root.setPointerCapture(e.pointerId); } catch {}
        at.set(e.pointerId, [e.clientX, e.clientY]);
        if (at.size === 2) { const b = placed.get(sel); pinch = b && { d: Math.max(20, dist()), s: b.s, live: !!grab?.live }; grab = null; return; }
        if (at.size > 2) return;
        const under = [...placed].filter(([, b]) => Math.abs(e.clientX - b.cx) < b.w * b.s / 200 + 6 && Math.abs(e.clientY - b.cy) < b.h * b.s / 200 + 6).sort((a, b) => a[1].w * a[1].h * a[1].s ** 2 - b[1].w * b[1].h * b[1].s ** 2);
        // Where buttons overlap, the chosen one keeps the finger, and a plain tap moves on to the next one under it
        const mine = under.findIndex(([id]) => id === sel), hit = under[Math.max(0, mine)];
        if (hit) { sel = hit[0]; grab = { x: e.clientX, y: e.clientY, cx: hit[1].cx, cy: hit[1].cy, live: false, next: mine >= 0 && under.length > 1 ? under[(mine + 1) % under.length][0] : null }; panel(); }
      });
      root.addEventListener('pointermove', e => {
        if (!at.has(e.pointerId)) return; at.set(e.pointerId, [e.clientX, e.clientY]);
        if (pinch && at.size === 2) {
          const s = clamp(Math.round(pinch.s * dist() / pinch.d / 5) * 5, ...SIZE); if (s === placed.get(sel)?.s) return;
          if (!pinch.live) { if (!begin()) { pinch = null; return panel(); } pinch.live = true; root.classList.add('moving'); } put(sel, { s });
        } else if (grab) {
          const dx = e.clientX - grab.x, dy = e.clientY - grab.y;
          if (!grab.live) { if (Math.hypot(dx, dy) < 5) return; if (!begin()) { grab = null; return panel(); } grab.live = true; root.classList.add('moving'); }
          put(sel, { cx: grab.cx + dx, cy: grab.cy + dy });
        }
      });
      const end = e => { if (!at.delete(e.pointerId)) return; if (e.type === 'pointerup' && grab && !grab.live && grab.next) { sel = grab.next; panel(); } grab = null; if (at.size < 2) pinch = null; if (!at.size) root.classList.remove('moving'); };
      root.addEventListener('pointerup', end); root.addEventListener('pointercancel', end);
    }
    // The game listens to the same keys, so it must not hear them while the editor is open
    function keys(e) {
      if (!editing) return; e.stopImmediatePropagation(); if (e.type !== 'keydown') return;
      if (e.key === 'Enter' && e.target === ui.input) return named();
      if (e.key === 'Escape') { e.preventDefault(); if (renaming) { renaming = false; panel(); } else close(); return; }
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], b = placed.get(sel);
      if (d && b && e.target.tagName !== 'INPUT') { e.preventDefault(); if (e.repeat || begin()) put(sel, { cx: b.cx + d[0] * 4, cy: b.cy + d[1] * 4 }); else panel(); }
    }
    for (const t of ['keydown', 'keyup']) addEventListener(t, keys, true);

    function open() {
      if (editing) return; if (!root) build(); editing = true; undo = []; tip = ''; renaming = false; opener = document.activeElement; wasHidden = hud.hidden; onOpen?.();
      hud.hidden = false; hud.prepend(dim); document.body.append(root); document.body.classList.add('lwc-edit'); if (!items().some(i => i.id === sel)) sel = items()[0]?.id; refresh();
    }
    function close() {
      if (!editing) return; if (renaming) named(); editing = false; root.classList.remove('moving'); root.remove(); dim.remove(); document.body.classList.remove('lwc-edit');
      for (const i of items()) i.el.classList.remove('lwc-sel', 'lwc-bad'); refresh(); hud.hidden = wasHidden; opener?.focus?.({ preventScroll: true }); onChange?.(api.name); onClose?.();
    }
    addEventListener('resize', refresh); document.fonts?.ready.then(refresh);
    const api = { open, close, refresh, get isOpen() { return editing; }, get name() { return current()?.name || 'Default'; } };
    refresh(); return api;
  }
  window.LWControls = { create };
})();
