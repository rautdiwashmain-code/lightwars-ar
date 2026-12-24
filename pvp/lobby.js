// Ready-made lobby screen: name, host or join by code, colours, teams, start, results.
// mountLobby(element, pvp, {onPlay, onClose}) returns an unmount function. All player text is set as text, never HTML.
import { COLOURS, MODES } from './pvp.js?v=38';

const SAY = {
  room_not_found: 'No room with that code. Check it with the host.', room_full: 'That room is full.',
  match_running: 'That match has already started.', bad_code: 'The code is 4 letters.',
  cannot_connect: 'Could not reach the host. Put both phones on the same Wi-Fi and try again.',
  offline: 'No connection. Check your internet and try again.', host_gone: 'The host left, so the match is over.',
  removed: 'The host removed you from the room.', no_detector: 'The hit detector did not load. Reload the page.',
  need_players: 'Waiting for another player', need_both_teams: 'Each team needs a player',
};
const TEAM = { sun: 'Sun', moon: 'Moon' };
const CSS = `
.lwl{--ink:#f1f4fa;--lime:#9cbcff;--bg:#0f2a5c;--panel:#24497f;--line:#ffffff2b;--cut:polygon(12px 0,100% 0,100% calc(100% - 12px),calc(100% - 12px) 100%,0 100%,0 12px);color:var(--ink);background:var(--bg);font:16px/1.45 Saira,system-ui,sans-serif;box-sizing:border-box;min-height:100%;padding:max(20px,var(--sat,env(safe-area-inset-top))) max(20px,var(--sar,env(safe-area-inset-right))) max(20px,var(--sab,env(safe-area-inset-bottom))) max(20px,var(--sal,env(safe-area-inset-left)));display:flex;flex-direction:column;gap:16px}
.lwl *{box-sizing:border-box;min-width:0}.lwl h2{font:800 40px/1 'Saira Extra Condensed',Impact,sans-serif;margin:0;letter-spacing:.02em}
.lwl p{margin:0}.lwl button,.lwl input{font:inherit;min-height:48px;border-radius:4px;border:1px solid var(--line);background:var(--panel);color:inherit;padding:0 16px}
.lwl button{cursor:pointer;touch-action:manipulation}.lwl button:focus-visible,.lwl input:focus-visible{outline:3px solid #fff;outline-offset:2px}
.lwl button[aria-pressed=true]{border-color:#fff;box-shadow:inset 0 0 0 1px #fff}.lwl .go{background:#0fa65a;color:#fff;font-weight:700;border:0;min-height:56px;border-radius:0;clip-path:var(--cut);text-transform:uppercase;letter-spacing:.08em}
.lwl .go:disabled{background:var(--panel);color:#c3cde0;text-transform:none;letter-spacing:0}.lwl .row{display:flex;gap:10px}.lwl .row>*{flex:1}.lwl label{display:grid;gap:6px}
.lwl .head{display:flex;align-items:center;gap:14px;justify-content:space-between;flex-wrap:wrap}.lwl .code{display:flex;align-items:center;gap:10px;background:var(--panel);padding:6px 14px;clip-path:var(--cut);font-size:14px}.lwl .code b{font:800 44px/1 'Saira Extra Condensed',Impact,sans-serif;letter-spacing:.12em;color:#fff}
.lwl ul{list-style:none;margin:0;padding:0;display:grid;gap:8px}.lwl li{display:flex;align-items:center;gap:12px;padding:10px 0;border-top:1px solid var(--line)}.lwl li b{flex:1;overflow-wrap:anywhere}
.lwl .cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(145px,1fr));gap:10px}.lwl .card{position:relative;display:flex;flex-direction:column;align-items:stretch;gap:4px;padding:10px 12px 12px;background:var(--panel);border:0;border-bottom:4px solid var(--c,#9cbcff);min-height:148px}.lwl .card svg{width:100%;height:62px;color:#fff;margin:auto 0}.lwl .card b{flex:none;font-size:18px;line-height:1.2}.lwl .card small{font-size:13px;color:#c3cde0}.lwl .card .host{align-self:flex-start;font-size:12px;font-weight:700;letter-spacing:.08em;background:#fff;color:#0f2a5c;padding:1px 7px}.lwl .card button{min-height:44px;margin-top:4px;background:var(--bg)}.lwl .card.free{border:1.5px dashed var(--line);background:none;justify-content:center;text-align:center;color:#c3cde0}
.lwl .podium{display:flex;align-items:flex-end;justify-content:center;gap:6px;max-width:440px;width:100%;margin:6px auto 0}.lwl .podium>div{flex:1;text-align:center;display:grid;gap:6px;justify-items:center}.lwl .podium svg{width:min(100%,104px);height:44px}.lwl .podium b{overflow-wrap:anywhere;line-height:1.15}.lwl .podium .me{font-size:12px;font-weight:700;letter-spacing:.08em;background:#fff;color:#0f2a5c;padding:1px 7px}.lwl .podium i{font:800 54px/1 'Saira Extra Condensed',Impact,sans-serif;display:block;width:100%;background:var(--panel);padding-top:10px;height:var(--h)}.lwl .podium .first i{background:#0fa65a}
.lwl .dot{width:28px;height:28px;border-radius:50%;flex:none}.lwl .sw{flex:none;width:48px;padding:0;border-radius:50%}.lwl .wrap{display:flex;flex-wrap:wrap;gap:10px}.lwl .sw:disabled{opacity:.2}
.lwl .start{position:sticky;bottom:0;z-index:1;flex:none}.lwl .modes{display:grid;grid-template-columns:1fr 1fr;gap:10px}.lwl .rank{color:var(--lime);white-space:nowrap}.lwl .err{color:#ff9dac;min-height:1.45em}.lwl .out{opacity:.5}`;

function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k.startsWith('aria-') ? n.setAttribute(k, v) : (n[k] = v);
  n.append(...kids.filter((k) => k != null));
  return n;
}

// A gun's outline, from the path the game gives as options.gun (40 by 20 units).
function gunArt(d) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  svg.setAttribute('viewBox', '0 0 56 24'); svg.setAttribute('aria-hidden', 'true'); path.setAttribute('fill', 'currentColor'); path.setAttribute('d', d); svg.append(path);
  return svg;
}

export function mountLobby(root, pvp, { onPlay = () => {}, onClose, extra, gun = '', first, modes = () => true } = {}) {
  const art = (p) => (typeof gun === 'function' ? gun(p) : gunArt(gun));
  let mode = 'ffa', busy = false, playing = false, name = '';
  try { name = localStorage.getItem('lw-name') || ''; } catch { /* private browsing */ }
  const box = el('section', { className: 'lwl' });
  const err = el('p', { className: 'err', role: 'status' });
  const oops = (code) => { err.textContent = SAY[code] || 'Something went wrong. Try again.'; };
  root.replaceChildren(el('style', { textContent: CSS }), box);

  async function attempt(f) {
    if (busy) return;
    busy = true;
    err.textContent = 'Connecting…';
    try { localStorage.setItem('lw-name', name); } catch { /* fine without */ }
    try { await f(); err.textContent = ''; } catch (e) { oops(e.code); }
    busy = false;
    draw();
  }

  function front() {
    const nameIn = el('input', { value: name, maxLength: 14, autocomplete: 'nickname', oninput: () => { name = nameIn.value; } });
    const codeIn = el('input', { maxLength: 4, autocapitalize: 'characters', autocomplete: 'off', spellcheck: false, placeholder: 'ABCD' });
    const joinIt = () => attempt(() => pvp.join(codeIn.value, name));
    codeIn.onkeydown = (e) => { if (e.key === 'Enter') joinIt(); };
    if (first) return [ // opened from Free For All, Teams or Join on the home screen
      el('h2', { textContent: first.join ? 'Join a room' : MODES[first.mode].name }), el('label', {}, 'Your name', nameIn),
      first.join ? el('label', {}, 'The host’s room code', el('div', { className: 'row' }, codeIn, el('button', { className: 'go', textContent: 'Join', onclick: joinIt })))
        : el('button', { className: 'go', textContent: 'Open a room', onclick: () => attempt(() => pvp.host(name, first.mode)) }),
      err, onClose && el('button', { textContent: 'Back', onclick: onClose })];
    return [
      el('h2', { textContent: 'Play with friends' }), el('label', {}, 'Your name', nameIn),
      el('div', { className: 'modes' }, ...Object.entries(MODES).filter(([id]) => modes() || id === 'ffa' || id === 'teams').map(([id, m]) => el('button', {
        textContent: m.name, 'aria-pressed': String(mode === id), onclick: () => { mode = id; draw(); },
      }))),
      MODES[mode].about && el('p', { textContent: MODES[mode].about }),
      el('button', { className: 'go', textContent: 'Host a room', onclick: () => attempt(() => pvp.host(name, mode)) }),
      el('label', {}, 'Or enter a friend’s room code', el('div', { className: 'row' }, codeIn, el('button', { textContent: 'Join', onclick: joinIt }))),
      mode === 'rounds' && el('p', { textContent: 'Two teams of 1 to 3. First to 4 rounds. Buy guns and ammo before each round, and once you are out you wait for the next one.' }),
      err, onClose && el('button', { textContent: 'Back', onclick: onClose }),
    ];
  }

  function person(p, s) {
    return el('li', { className: p.online ? '' : 'out' },
      s.players.length > 2 ? el('span', { className: 'dot', style: `background:${COLOURS[p.colour].css}` }) : null,
      el('b', { textContent: p.name + (p.id === s.me ? ' (you)' : '') + (p.online ? '' : ', disconnected') }),
      s.teams ? el('span', { textContent: TEAM[p.team] }) : null,
      pvp.rankName?.(p.rank) && s.phase !== 'ended' ? el('span', { className: 'rank', textContent: pvp.rankName(p.rank) }) : null,
      s.phase === 'ended' ? el('span', { textContent: s.mode === 'boss' ? `${p.dealt * 5} damage` : `${p.tags} ${p.tags === 1 ? 'tag' : 'tags'}` }) : null,
      s.phase === 'lobby' && s.isHost && p.id !== s.me ? el('button', { textContent: 'Remove', onclick: () => pvp.kick(p.id) }) : null);
  }

  // One card per player in the room, and an empty card while the host is alone.
  function card(p, s) {
    const kick = s.isHost && p.id !== s.me;
    return el('li', { className: 'card' + (p.online ? '' : ' out'), style: `--c:${s.teams ? (p.team === 'sun' ? '#ffb23e' : '#8fb4ff') : COLOURS[p.colour].css}` },
      p.id === s.players[0].id ? el('span', { className: 'host', textContent: 'HOST' }) : null, art(p),
      el('b', { textContent: p.name + (p.id === s.me ? ' (you)' : '') }),
      el('small', { textContent: [p.online ? '' : 'Disconnected', s.teams ? TEAM[p.team] + ' team' : '', pvp.rankName?.(p.rank) || ''].filter(Boolean).join(', ') }),
      kick ? el('button', { textContent: 'Remove', onclick: () => pvp.kick(p.id) }) : null);
  }

  // The top three on steps. Equal scores share a place.
  function podium(s, order, score) {
    const place = (p) => 1 + order.filter((o) => score(o) > score(p)).length;
    return el('div', { className: 'podium' }, ...[order[1], order[0], order[2]].filter(Boolean).map((p) => {
      const n = place(p);
      return el('div', { className: n === 1 ? 'first' : '' }, p.id === s.me ? el('span', { className: 'me', textContent: 'YOU' }) : null,
        art(p), el('b', { textContent: p.name }), el('i', { textContent: String(n), style: `--h:${[0, 116, 84, 66][n]}px` }));
    }));
  }

  function lobby(s) {
    const mine = s.players.find((p) => p.id === s.me), many = s.players.length > 2 && s.mode !== 'boss';
    return [
      el('div', { className: 'head' }, el('h2', { textContent: MODES[s.mode].name }), el('div', { className: 'code' }, 'Room code', el('b', { textContent: s.code }), `${s.players.length}/${s.maxPlayers}`)),
      el('ul', { className: 'cards' }, ...s.players.map((p) => card(p, s)), s.players.length < 2 ? el('li', { className: 'card free', textContent: 'Give a friend the room code to fill this place' }) : null),
      extra,
      s.teams && el('div', { className: 'row' }, ...Object.keys(TEAM).map((t) => el('button', { textContent: `${TEAM[t]} team`, 'aria-pressed': String(mine?.team === t), onclick: () => pvp.setTeam(t) }))),
      many && el('p', { textContent: `Wear a bright ${mine?.colour} top. With 3 or more players, that is how the phones tell you apart.` }),
      many && el('div', { className: 'wrap' }, ...Object.entries(COLOURS).map(([c, v]) => el('button', {
        className: 'sw', style: `background:${v.css}`, 'aria-label': c, 'aria-pressed': String(mine?.colour === c),
        disabled: s.players.some((p) => p.colour === c && p.id !== s.me), onclick: () => pvp.setColour(c),
      }))),
      el('p', { textContent: 'Play in a clear, open space. Watch where you are walking, and keep other people out of the arena.' }),
      s.isHost ? el('button', { className: 'go start', disabled: !!s.blocker, textContent: s.blocker ? SAY[s.blocker] : 'Start match', onclick: () => pvp.start() })
        : el('p', { textContent: 'The host starts the match.' }),
      err, el('button', { textContent: 'Leave room', onclick: async () => { await pvp.leave(); if (first && onClose) onClose(); else draw(); } }),
    ];
  }

  function results(s) {
    const w = s.result.winners, named = (id) => s.players.find((p) => p.id === id)?.name ?? 'Nobody';
    const twist = { boss_down: 'Boss down', boss_won: 'The boss wins', boss_time: 'The boss got away', all_turned: 'Everyone turned', survived: w.length === 1 ? `${named(w[0])} survived` : 'The survivors win' }[s.result.reason];
    const order = [...s.players].sort((a, b) => (b.dealt ?? b.step ?? 0) - (a.dealt ?? a.step ?? 0) || b.tags - a.tags);
    const solo = !s.teams && s.mode !== 'boss' && s.mode !== 'zombie';
    const title = twist ? twist : w.length > 1 ? 'Draw' : s.teams ? `${TEAM[w[0]]} team wins` : w[0] === s.me ? 'You win' : `${s.players.find((p) => p.id === w[0])?.name ?? 'Nobody'} wins`;
    return [
      el('h2', { textContent: title }), s.teams && el('p', { textContent: `Sun ${s.teams.sun}, Moon ${s.teams.moon}${s.round ? ' in rounds' : ''}` }),
      solo && order.length > 1 && podium(s, order, (p) => (w.length === 1 && p.id === w[0] ? 1e6 : 0) + (p.step ?? 0) * 1e3 + p.tags),
      el('ul', {}, ...order.map((p) => person(p, s))),
      extra,
      pvp.resultCard,
      s.isHost ? el('button', { className: 'go', textContent: 'Play again', onclick: () => pvp.rematch() }) : el('p', { textContent: 'The host can start another match.' }),
      err, el('button', { textContent: 'Leave room', onclick: async () => { await pvp.leave(); if (first && onClose) onClose(); else draw(); } }),
    ];
  }

  let shown = '';
  function draw() {
    const s = pvp.state, live = s && (s.phase === 'countdown' || s.phase === 'live');
    if (live !== playing) { playing = live; box.hidden = !!live; box.style.display = live ? 'none' : ''; root.scrollTop = box.scrollTop = 0; if (live) onPlay(s); }
    if (live) { shown = ''; return; }
    // Redraw only on a real change, so taps and typing are not interrupted.
    const key = s ? JSON.stringify([s.phase, s.players.map((p) => [p.id, p.name, p.colour, p.team, p.online, p.rank, p.look?.gun]), s.blocker]) : 'front' + mode;
    if (key === shown) return;
    shown = key;
    box.replaceChildren(...(!s ? front() : s.phase === 'ended' ? results(s) : lobby(s)).filter(Boolean));
  }
  const offs = [pvp.on('state', draw), pvp.on('error', (e) => { draw(); oops(e.code); }),
    pvp.on('connection', ({ ok }) => { err.textContent = ok ? '' : 'Connection lost. Reconnecting…'; })];
  draw();
  if (first?.mode) attempt(() => pvp.host(name, first.mode)); // straight into your own room
  return () => { offs.forEach((f) => f()); root.replaceChildren(); };
}
globalThis.LightwarsLobby = { mount: mountLobby };
