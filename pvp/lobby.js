// Ready-made lobby screen: name, host or join by code, colours, teams, start, results.
// mountLobby(element, pvp, {onPlay, onClose}) returns an unmount function. All player text is set as text, never HTML.
import { COLOURS, MODES } from './pvp.js?v=16';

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
.lwl{--ink:#e6eae2;--lime:#d2ff3c;--bg:#0b110f;--line:#2a322f;color:var(--ink);background:var(--bg);font:16px/1.45 Saira,system-ui,sans-serif;box-sizing:border-box;min-height:100%;padding:max(20px,env(safe-area-inset-top)) 20px max(20px,env(safe-area-inset-bottom));display:flex;flex-direction:column;gap:16px;overflow-y:auto}
.lwl *{box-sizing:border-box;min-width:0}.lwl h2{font:800 40px/1 'Saira Extra Condensed',Impact,sans-serif;margin:0}
.lwl p{margin:0}.lwl button,.lwl input{font:inherit;min-height:48px;border-radius:10px;border:1px solid var(--line);background:#141c19;color:inherit;padding:0 16px}
.lwl button{cursor:pointer;touch-action:manipulation}.lwl button:focus-visible,.lwl input:focus-visible{outline:3px solid #59d8ff;outline-offset:2px}
.lwl button[aria-pressed=true]{border-color:var(--lime);box-shadow:inset 0 0 0 1px var(--lime)}.lwl .go{background:var(--lime);color:#0b110f;font-weight:700;border:0;min-height:56px}
.lwl .go:disabled{opacity:.45}.lwl .row{display:flex;gap:10px}.lwl .row>*{flex:1}.lwl label{display:grid;gap:6px}
.lwl .code{font:800 88px/1 'Saira Extra Condensed',Impact,sans-serif;letter-spacing:.08em;color:var(--lime)}
.lwl ul{list-style:none;margin:0;padding:0;display:grid;gap:8px}.lwl li{display:flex;align-items:center;gap:12px;padding:10px 0;border-top:1px solid var(--line)}.lwl li b{flex:1;overflow-wrap:anywhere}
.lwl .dot{width:28px;height:28px;border-radius:50%;flex:none}.lwl .sw{flex:none;width:48px;padding:0;border-radius:50%}.lwl .wrap{display:flex;flex-wrap:wrap;gap:10px}.lwl .sw:disabled{opacity:.2}
.lwl .modes{display:grid;grid-template-columns:1fr 1fr;gap:10px}.lwl .rank{color:var(--lime);white-space:nowrap}.lwl .err{color:#ff8ea0;min-height:1.45em}.lwl .out{opacity:.5}`;

function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k.startsWith('aria-') ? n.setAttribute(k, v) : (n[k] = v);
  n.append(...kids.filter((k) => k != null));
  return n;
}

export function mountLobby(root, pvp, { onPlay = () => {}, onClose, extra } = {}) {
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
    return [
      el('h2', { textContent: 'Play with friends' }), el('label', {}, 'Your name', nameIn),
      el('div', { className: 'modes' }, ...Object.entries(MODES).map(([id, m]) => el('button', {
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
      s.phase === 'ended' ? el('span', { textContent: s.mode === 'boss' ? `${p.dealt} damage` : `${p.tags} ${p.tags === 1 ? 'tag' : 'tags'}` }) : null,
      s.phase === 'lobby' && s.isHost && p.id !== s.me ? el('button', { textContent: 'Remove', onclick: () => pvp.kick(p.id) }) : null);
  }

  function lobby(s) {
    const mine = s.players.find((p) => p.id === s.me), many = s.players.length > 2 && s.mode !== 'boss';
    return [
      el('h2', { textContent: MODES[s.mode].name }),
      el('div', {}, el('p', { textContent: 'Room code' }), el('p', { className: 'code', textContent: s.code })),
      el('ul', {}, ...s.players.map((p) => person(p, s))),
      extra,
      s.teams && el('div', { className: 'row' }, ...Object.keys(TEAM).map((t) => el('button', { textContent: `${TEAM[t]} team`, 'aria-pressed': String(mine?.team === t), onclick: () => pvp.setTeam(t) }))),
      many && el('p', { textContent: `Wear a bright ${mine?.colour} top. With 3 or more players, that is how the phones tell you apart.` }),
      many && el('div', { className: 'wrap' }, ...Object.entries(COLOURS).map(([c, v]) => el('button', {
        className: 'sw', style: `background:${v.css}`, 'aria-label': c, 'aria-pressed': String(mine?.colour === c),
        disabled: s.players.some((p) => p.colour === c && p.id !== s.me), onclick: () => pvp.setColour(c),
      }))),
      el('p', { textContent: 'Play in a clear, open space. Watch where you are walking, and keep other people out of the arena.' }),
      s.isHost ? el('button', { className: 'go', disabled: !!s.blocker, textContent: s.blocker ? SAY[s.blocker] : 'Start match', onclick: () => pvp.start() })
        : el('p', { textContent: 'The host starts the match.' }),
      err, el('button', { textContent: 'Leave room', onclick: async () => { await pvp.leave(); draw(); } }),
    ];
  }

  function results(s) {
    const w = s.result.winners, named = (id) => s.players.find((p) => p.id === id)?.name ?? 'Nobody';
    const twist = { boss_down: 'Boss down', boss_won: 'The boss wins', boss_time: 'The boss got away', all_turned: 'Everyone turned', survived: w.length === 1 ? `${named(w[0])} survived` : 'The survivors win' }[s.result.reason];
    const title = twist ? twist : w.length > 1 ? 'Draw' : s.teams ? `${TEAM[w[0]]} team wins` : w[0] === s.me ? 'You win' : `${s.players.find((p) => p.id === w[0])?.name ?? 'Nobody'} wins`;
    return [
      el('h2', { textContent: title }), s.teams && el('p', { textContent: `Sun ${s.teams.sun}, Moon ${s.teams.moon}${s.round ? ' in rounds' : ''}` }),
      el('ul', {}, ...[...s.players].sort((a, b) => (b.dealt ?? b.step ?? 0) - (a.dealt ?? a.step ?? 0) || b.tags - a.tags).map((p) => person(p, s))),
      extra,
      pvp.resultCard,
      s.isHost ? el('button', { className: 'go', textContent: 'Play again', onclick: () => pvp.rematch() }) : el('p', { textContent: 'The host can start another match.' }),
      err, el('button', { textContent: 'Leave room', onclick: async () => { await pvp.leave(); draw(); } }),
    ];
  }

  let shown = '';
  function draw() {
    const s = pvp.state, live = s && (s.phase === 'countdown' || s.phase === 'live');
    if (live !== playing) { playing = live; box.hidden = !!live; box.style.display = live ? 'none' : ''; if (live) onPlay(s); }
    if (live) { shown = ''; return; }
    // Redraw only on a real change, so taps and typing are not interrupted.
    const key = s ? JSON.stringify([s.phase, s.players.map((p) => [p.id, p.name, p.colour, p.team, p.online, p.rank]), s.blocker]) : 'front' + mode;
    if (key === shown) return;
    shown = key;
    box.replaceChildren(...(!s ? front() : s.phase === 'ended' ? results(s) : lobby(s)).filter(Boolean));
  }
  const offs = [pvp.on('state', draw), pvp.on('error', (e) => { draw(); oops(e.code); }),
    pvp.on('connection', ({ ok }) => { err.textContent = ok ? '' : 'Connection lost. Reconnecting…'; })];
  draw();
  return () => { offs.forEach((f) => f()); root.replaceChildren(); };
}
globalThis.LightwarsLobby = { mount: mountLobby };
