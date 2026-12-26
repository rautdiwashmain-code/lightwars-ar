// Ready-made room screens: make a room in one tap, join by link, QR code or four letters, start, results.
// mountLobby(element, pvp, {onPlay, onClose, first}) returns an unmount function. `first` is {mode} to make a room at once,
// or {join: true, code} to join one; without a code the letters are asked for. All player text is set as text, never HTML.
import { COLOURS, MODES } from './pvp.js?v=42';
import { LETTERS, cleanCode } from './net.js?v=42';

const SAY = {
  room_not_found: 'No room with that code. Check the letters, and ask the host to keep the game open on their screen.', room_full: 'That room is full.',
  match_running: 'That match has already started.', match_over: 'Their match just ended. Ask the host to tap Play again, then join.', left: '', bad_code: 'The code is 4 letters.',
  cannot_connect: 'The host’s phone did not answer. Ask them to open the game on their screen, then try again.',
  offline: 'No connection. Check your internet and try again.', host_gone: 'The host left, so the match is over.',
  removed: 'The host removed you from the room.', no_detector: 'The hit detector did not load. Reload the page.',
  need_players: 'Waiting for a friend to join', need_both_teams: 'Each team needs a player',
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
.lwl .start{position:sticky;bottom:0;z-index:1;flex:none}.lwl .modes{display:grid;grid-template-columns:1fr 1fr;gap:10px}.lwl .rank{color:var(--lime);white-space:nowrap}.lwl .err{color:#ff9dac;min-height:1.45em}.lwl .out{opacity:.5}
.lwl .rm-top{display:flex;align-items:center;gap:12px;flex:none}.lwl .rm-top h2{flex:1;font:italic 700 20px/1.1 Saira,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.05em}
.lwl .rm-top .rm-name{display:flex;align-items:center;gap:8px;font-size:14px}.lwl .rm-top .rm-name input{width:150px;min-height:44px}
.lwl .rm-room{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.15fr);gap:14px;align-items:start}
.lwl .rm-invite,.lwl .rm-side{display:flex;flex-direction:column;gap:10px}.lwl .rm-invite{background:var(--panel);clip-path:var(--cut);padding:14px 16px}
.lwl .rm-invite .rm-how{display:flex;gap:16px;align-items:center;flex:1}.lwl .rm-qr{filter:none!important;flex:none;width:124px;height:124px;background:#fff;display:block}.lwl .rm-qr:not([src]){visibility:hidden}
.lwl .rm-big4{font:800 clamp(40px,6.9vw,58px)/1 'Saira Extra Condensed',Impact,sans-serif;letter-spacing:.14em;margin-right:-.14em;white-space:nowrap}.lwl .rm-invite small,.lwl .rm-fine{font-size:14px;color:#dbe6f7}
.lwl .rm-who{gap:6px}.lwl .rm-who li{min-height:44px;padding:0 0 0 14px;border:0;border-left:4px solid var(--c);background:var(--panel)}.lwl .rm-who li b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.lwl .rm-who small{font-size:13px;color:#dbe6f7;white-space:nowrap;padding-right:12px}.lwl .rm-who button{border:0;background:none;min-height:44px;font-size:14px}
.lwl .rm-free{border-left-style:dashed!important;color:#dbe6f7}.lwl .rm-seg{display:flex;flex-wrap:wrap;gap:6px}.lwl .rm-seg button{flex:1 0 auto;min-height:44px;padding:0 10px;font-size:14px;font-weight:600}.lwl .rm-seg [aria-pressed=true]{background:#2d6db8}
.lwl .rm-side .go{margin-top:auto;position:sticky;bottom:8px;z-index:1}.lwl .rs{align-items:start}.lwl details{border-top:1px solid var(--line)}.lwl summary{min-height:48px;display:flex;align-items:center;gap:10px;cursor:pointer;font-weight:600}.lwl summary::before{content:'+';font-size:22px;width:16px}.lwl details[open] summary::before{content:'–'}.lwl summary::-webkit-details-marker{display:none}
.lwl .rm-typing{display:grid;grid-template-columns:auto minmax(0,1fr);gap:22px;align-items:center;flex:1}.lwl .rm-boxes{display:flex;gap:8px;justify-content:center}.lwl .rm-boxes i{width:58px;height:74px;display:grid;place-items:center;background:var(--panel);border-bottom:4px solid var(--line);font:800 52px/1 'Saira Extra Condensed',Impact,sans-serif}.lwl .rm-boxes i.on{border-color:#fff}
.lwl .rm-pad{display:grid;grid-template-columns:repeat(7,1fr);gap:6px}.lwl .rm-pad button{padding:0;min-height:54px;font-size:22px;font-weight:700}.lwl .rm-pad:disabled button{opacity:.45}.lwl fieldset{border:0;margin:0;padding:0}
@media(orientation:portrait){.lwl .rm-room,.lwl .rm-typing{grid-template-columns:1fr}}@media(max-width:720px) and (orientation:landscape){.lwl .rm-qr{width:96px;height:96px}.lwl .rm-invite .rm-how{gap:12px}.lwl .rm-big4{font-size:36px;letter-spacing:.1em;margin-right:-.1em}}@media(max-height:350px){.lwl .rm-pad button{min-height:46px}.lwl .rm-qr{width:100px;height:100px}.lwl .rm-big4{font-size:46px}
.lwl{gap:8px;padding-top:max(8px,var(--sat,0px));padding-bottom:max(8px,var(--sab,0px))}.lwl .rm-top .back{min-height:44px}.lwl .rm-room{align-items:start}.lwl .rm-invite{padding:8px 12px;gap:6px}.lwl .rm-invite .rm-big4~small{display:none}.lwl .rm-side{gap:6px}.lwl .rm-who{gap:4px}.lwl .rm-who li,.lwl .rm-who button{min-height:36px}.lwl .rm-side .go{min-height:46px;position:sticky;bottom:8px;z-index:1}
.lwl .rm-boxes i{width:min(58px,9vw);height:56px;font-size:42px}.lwl .rm-pad{gap:4px}.lwl .rs{gap:12px;align-items:start}.lwl .rs>div:last-child{gap:6px}.lwl .rs .go,.lwl .rs button{min-height:44px}.lwl .rs .podium img{height:38px}.lwl .rs .podium>div{gap:3px}.lwl .rs .podium i{font-size:32px;padding-top:4px;height:calc(var(--h)*.5)}}
@media(max-height:300px){.lwl .rm-side{display:grid;grid-template-columns:1fr 1fr}.lwl .rm-side>*{grid-column:1/-1;order:3}.lwl .rm-side .rm-who{order:1}.lwl .rm-side .rm-seg{grid-column:1;order:2;flex-wrap:nowrap;overflow-x:auto}.lwl .rm-seg button{padding:0 5px;font-size:12px;line-height:1.1}.lwl .rm-side .go{grid-column:2;order:2;padding:0 6px;font-size:14px;letter-spacing:.02em}.lwl .rs .sheet b{font-size:14px;white-space:nowrap}.lwl .rs .sheet span{font-size:10.5px}.lwl .rm-typing{gap:14px;align-items:start}.lwl .rm-pad button{min-height:44px}.lwl .rm-typing .go{min-height:46px}.lwl .rs .podium img{display:none}.lwl .rs .podium i{height:calc(var(--h)*.42)}}`;

function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k.startsWith('aria-') ? n.setAttribute(k, v) : (n[k] = v);
  n.append(...kids.filter((k) => k != null && k !== false));
  return n;
}

// A gun's outline, from the path the game gives as options.gun (40 by 20 units).
function gunArt(d) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  svg.setAttribute('viewBox', '0 0 56 24'); svg.setAttribute('aria-hidden', 'true'); path.setAttribute('fill', 'currentColor'); path.setAttribute('d', d); svg.append(path);
  return svg;
}

export function mountLobby(root, pvp, { onPlay = () => {}, onClose, extra, gun = '', first, modes = () => true, sheet = () => null } = {}) {
  const art = (p) => (typeof gun === 'function' ? gun(p) : gunArt(gun));
  let busy = '', playing = false, name = '', typed = cleanCode(first?.code), named = false, open = false, note = null;
  try { name = localStorage.getItem('lw-name') || ''; } catch { /* private browsing */ }
  named = !!name.trim();
  const box = el('section', { className: 'lwl' });
  const err = el('p', { className: 'err', role: 'status' });
  const oops = (code) => { err.textContent = SAY[code] ?? 'Something went wrong. Try again.'; };
  root.replaceChildren(el('style', { textContent: CSS }), box);

  async function attempt(f, what) {
    if (busy) return;
    busy = what;
    err.textContent = '';
    draw();
    const slow = setTimeout(() => { err.textContent = 'Still trying, by another way in. The host should keep the game open.'; }, 5000);
    try { localStorage.setItem('lw-name', name.trim()); } catch { /* fine without */ }
    let failed;
    try { await f(); } catch (e) { failed = e.code || 'unknown'; }
    clearTimeout(slow);
    busy = '';
    draw();
    if (failed) oops(failed); else err.textContent = '';
  }
  const make = () => attempt(() => pvp.host(name, first?.mode || 'ffa'), 'Making your room');
  const joinIt = () => attempt(() => pvp.join(typed, name), `Joining room ${typed}`);
  const leave = async () => { await pvp.leave(); if (onClose) onClose(); else { typed = ''; draw(); } };
  const top = (title, back, ...more) => el('div', { className: 'rm-top' }, back && el('button', { className: 'back', textContent: '‹', 'aria-label': 'Back', onclick: back }), el('h2', { textContent: title }), ...more);
  const nameBox = () => el('label', { className: 'rm-name' }, 'Your name', el('input', { value: name, maxLength: 14, placeholder: 'Player', autocomplete: 'nickname', oninput: (e) => { name = e.target.value; } }));

  function press(letter) {
    if (busy) return;
    err.textContent = '';
    typed = letter ? cleanCode(typed + letter) : typed.slice(0, -1);
    draw();
    if (letter && typed.length === 4 && named) joinIt();
  }
  // A real keyboard works too.
  const onKey = (e) => {
    if (!first?.join || pvp.state || e.target.tagName === 'INPUT' || e.ctrlKey || e.metaKey) return;
    if (e.key === 'Backspace') press(''); else if (e.key === 'Enter') { if (typed.length === 4) joinIt(); } else if (/^[a-z]$/i.test(e.key) && LETTERS.includes(e.key.toUpperCase())) press(e.key.toUpperCase());
  };
  document.addEventListener('keydown', onKey);

  /** Before there is a room: the letters to join one, or the button to make one. */
  function front() {
    if (!first?.join) return [
      top(busy || 'Play with friends', onClose, busy ? null : nameBox()),
      busy ? el('p', { textContent: 'One moment.' }) : el('button', { className: 'go', textContent: 'Make a room', onclick: make }),
      !busy && el('button', { textContent: 'Join a friend’s room', onclick: () => { first = { join: true }; draw(); } }), err,
    ];
    const invited = cleanCode(first.code) === typed && typed.length === 4;
    return [
      top(busy || (invited ? 'You are invited' : 'Join a room'), onClose, nameBox()),
      el('div', { className: 'rm-typing' },
        el('div', { style: 'display:grid;gap:14px' }, el('div', { className: 'rm-boxes', role: 'img', 'aria-label': typed ? `Room code so far: ${[...typed].join(' ')}` : 'Room code, empty' }, ...[0, 1, 2, 3].map((i) => el('i', { className: i === typed.length ? 'on' : '', textContent: typed[i] || '' }))),
          el('button', { className: 'go', disabled: typed.length < 4 || !!busy, textContent: busy ? 'Joining…' : 'Join', onclick: joinIt })),
        el('fieldset', { className: 'rm-pad', disabled: !!busy }, ...[...LETTERS].map((c) => el('button', { textContent: c, onclick: () => press(c) })), el('button', { textContent: '⌫', 'aria-label': 'Delete a letter', onclick: () => press('') }))),
      err.textContent || busy ? null : el('p', { className: 'rm-fine', textContent: invited ? 'Add your name and tap Join.' : 'Tap the four letters on the host’s screen, or point your phone’s camera at their square code.' }), err,
    ];
  }

  // ---- inviting ----
  const linkFor = (code) => { const u = new URL('./', location.href); u.searchParams.set('room', code); return u.href; };
  const qr = el('img', { className: 'rm-qr', alt: 'Square code that opens this room' });
  let qrFor = '';
  async function drawQr(code) {
    if (qrFor === code) return;
    qrFor = code;
    qr.removeAttribute('src');
    try {
      const { default: qrcode } = await import('./qrcode.js?v=42');
      const q = qrcode(0, 'M');
      q.addData(linkFor(code));
      q.make();
      if (qrFor === code) qr.src = q.createDataURL(6, 18);
    } catch { qrFor = ''; } // the letters and the link still work
  }
  async function invite(code, button) {
    const url = linkFor(code), say = (t) => { button.textContent = t; clearTimeout(note); note = setTimeout(() => { button.textContent = 'Send invite link'; }, 2500); };
    if (navigator.share && matchMedia('(pointer:coarse)').matches) {
      try { await navigator.share({ title: 'Lightwars AR', text: `Join my Lightwars room ${code}`, url }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(url); say('Link copied'); } catch { err.textContent = url; }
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

  // One line per player. With 3 or more, the bar shows the top they wear.
  function seat(p, s) {
    const colour = s.teams ? (p.team === 'sun' ? '#ffb23e' : '#8fb4ff') : COLOURS[p.colour].css;
    return el('li', { className: p.online ? '' : 'out', style: `--c:${colour}` },
      el('b', { textContent: p.name + (p.id === s.me ? ' (you)' : '') }),
      el('small', { textContent: [p.online ? '' : 'Disconnected', p.id === s.players[0].id ? 'Host' : '', s.teams ? TEAM[p.team] : '', pvp.rankName?.(p.rank) || ''].filter(Boolean).join(', ') }),
      s.isHost && p.id !== s.me ? el('button', { textContent: 'Remove', onclick: () => pvp.kick(p.id) }) : null);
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
    const mine = s.players.find((p) => p.id === s.me), many = s.players.length > 2 && s.mode !== 'boss', host = s.players[0];
    drawQr(s.code);
    const send = el('button', { textContent: 'Send invite link', onclick: () => invite(s.code, send) });
    const picks = Object.entries(MODES).filter(([id]) => modes() || id === 'ffa' || id === 'teams' || id === s.mode);
    return [
      top(s.isHost ? 'Your room' : `${host.name}’s room`, leave),
      el('div', { className: 'rm-room' },
        el('div', { className: 'rm-invite' },
          el('div', { className: 'rm-how' }, qr, el('div', {}, el('small', { textContent: 'Room code' }), el('div', { className: 'rm-big4', textContent: s.code }), el('small', { textContent: 'Friends scan the square with their camera, or type the letters.' }))),
          send),
        el('div', { className: 'rm-side' },
          el('ul', { className: 'rm-who' }, ...s.players.map((p) => seat(p, s)), s.players.length < 2 ? el('li', { className: 'rm-free', textContent: 'Waiting for a friend…' }) : null),
          s.isHost ? el('div', { className: 'rm-seg', role: 'group', 'aria-label': 'Mode' }, ...picks.map(([id, m]) => el('button', { textContent: m.name, 'aria-pressed': String(s.mode === id), onclick: () => { err.textContent = pvp.setMode(id) ? '' : `${m.name} is for up to ${m.maxPlayers} players.`; } })))
            : el('p', { textContent: MODES[s.mode].name }),
          s.teams && el('button', { textContent: `Switch to ${TEAM[mine?.team === 'sun' ? 'moon' : 'sun']} team`, onclick: () => pvp.setTeam(mine?.team === 'sun' ? 'moon' : 'sun') }),
          err,
          s.isHost ? el('button', { className: 'go', disabled: !!s.blocker, textContent: s.blocker ? SAY[s.blocker] : 'Start match', onclick: () => { err.textContent = ''; pvp.start(); } })
            : el('p', { textContent: `You are in. ${host.name} starts the match.` }))),
      MODES[s.mode].about && el('p', { className: 'rm-fine', textContent: MODES[s.mode].about }),
      s.mode === 'rounds' && el('p', { className: 'rm-fine', textContent: 'Two teams of 1 to 3. First to 4 rounds. Buy guns and ammo before each round, and once you are out you wait for the next one.' }),
      many && el('p', { textContent: `Wear a bright ${mine?.colour} top. With 3 or more players, that is how the phones tell you apart.` }),
      many && el('div', { className: 'wrap' }, ...Object.entries(COLOURS).map(([c, v]) => el('button', {
        className: 'sw', style: `background:${v.css}`, 'aria-label': c, 'aria-pressed': String(mine?.colour === c),
        disabled: s.players.some((p) => p.colour === c && p.id !== s.me), onclick: () => pvp.setColour(c),
      }))),
      extra && el('details', { open, ontoggle: (e) => { open = e.target.open; } }, el('summary', { textContent: 'Gun, look and other options' }), extra),
      el('p', { className: 'rm-fine', textContent: 'Play in a clear, open space, and watch where you step.' }),
    ];
  }

  function results(s) {
    const w = s.result.winners, named = (id) => s.players.find((p) => p.id === id)?.name ?? 'Nobody';
    const twist = { boss_down: 'Boss down', boss_won: 'The boss wins', boss_time: 'The boss got away', all_turned: 'Everyone turned', survived: w.length === 1 ? `${named(w[0])} survived` : 'The survivors win' }[s.result.reason];
    const order = [...s.players].sort((a, b) => w.includes(b.id) - w.includes(a.id) || (b.dealt ?? b.step ?? 0) - (a.dealt ?? a.step ?? 0) || b.tags - a.tags);
    const solo = !s.teams && s.mode !== 'boss' && s.mode !== 'zombie';
    const title = twist ? twist : w.length > 1 ? 'Draw' : s.teams ? `${TEAM[w[0]]} team wins` : w[0] === s.me ? 'You win' : `${s.players.find((p) => p.id === w[0])?.name ?? 'Nobody'} wins`;
    return [
      top(title, leave), s.teams && el('p', { textContent: `Sun ${s.teams.sun}, Moon ${s.teams.moon}${s.round ? ' in rounds' : ''}` }),
      el('div', { className: 'rs' },
        solo && order.length > 1 ? podium(s, order, (p) => (w.includes(p.id) ? 1e6 : 0) + (p.step ?? 0) * 1e3 + p.tags) : el('ul', {}, ...order.map((p) => person(p, s))),
        el('div', {}, sheet(s), s.isHost ? el('div', { className: 'row' }, el('button', { textContent: 'Home', onclick: leave }), el('button', { className: 'go', textContent: 'Play again', onclick: () => pvp.rematch() }))
          : el('div', { className: 'row' }, el('button', { textContent: 'Home', onclick: leave }), el('p', { textContent: s === kept ? 'The host left, so this room is closed.' : `${s.players[0].name} can start another match.` })))),
      err,
      solo && order.length > 1 && el('ul', {}, ...order.map((p) => person(p, s))),
      pvp.resultCard,
      extra && el('details', { open, ontoggle: (e) => { open = e.target.open; } }, el('summary', { textContent: 'Gun, look and other options' }), extra),
    ];
  }

  let shown = '', kept = null, last = null; // kept: the results stay up when the host goes home
  function draw() {
    if (pvp.state) { last = pvp.state; kept = null; }
    const s = pvp.state || kept, live = s && (s.phase === 'countdown' || s.phase === 'live');
    if (live !== playing) { playing = live; box.hidden = !!live; box.style.display = live ? 'none' : ''; root.scrollTop = box.scrollTop = 0; if (live) onPlay(s); }
    if (live) { shown = ''; return; }
    // Redraw only on a real change, so taps and typing are not interrupted.
    const key = s ? JSON.stringify([s.phase, s.players.map((p) => [p.id, p.name, p.colour, p.team, p.online, p.rank, p.look?.gun]), s.blocker, s.mode, !!kept]) : JSON.stringify(['front', busy, typed, !!first?.join]);
    if (key === shown) return;
    shown = key;
    box.replaceChildren(...(!s ? front() : s.phase === 'ended' ? results(s) : lobby(s)).filter(Boolean));
  }
  const offs = [pvp.on('state', draw), pvp.on('error', (e) => {
    if (e.code === 'host_gone' && last?.phase === 'ended') kept = last;
    if (e.code === 'host_gone') { typed = ''; last = null; }
    draw(); if (kept) err.textContent = ''; else oops(e.code);
  }),
    pvp.on('connection', ({ ok }) => { err.textContent = ok ? '' : 'Connection lost. Reconnecting…'; })];
  draw();
  if (first?.mode) make(); // straight into your own room
  else if (first?.join && typed.length === 4 && named) joinIt(); // from an invite link
  return () => { clearTimeout(note); document.removeEventListener('keydown', onKey); offs.forEach((f) => f()); root.replaceChildren(); };
}
globalThis.LightwarsLobby = { mount: mountLobby };
