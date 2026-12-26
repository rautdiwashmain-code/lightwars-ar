// Shop and round screen for the Rounds mode. mountRounds(element, pvp) returns an unmount function.
// Draws over the game while a rounds match runs, and hides itself in the other modes. All player text is set as text, never HTML.
import { SHOP, AMMO, ROUNDS } from './rounds.js?v=42';
import { MED } from './med.js?v=42';

const SAY = {
  no_coins: 'Not enough coins', guns_full: 'Two guns is the limit. Hand one back first', ammo_full: 'You can’t carry more of that',
  have_it: 'You already have that', have_max: 'That is the most you can carry', no_gun: 'Buy the gun first', shop_closed: 'The shop is closed',
  not_earned: `Get ${ROUNDS.streakTags} tags without being out, or lead the match with ${ROUNDS.leadTags}, to open this`,
};
const TEAM = { sun: 'Sun', moon: 'Moon' };
const GROUPS = [['Guns', ['mg', 'scatter', 'rail']], ['Ammo', ['ammo:pulse', 'ammo:mg', 'ammo:scatter', 'ammo:rail']], ['Gear', ['vest', 'heavy', 'med']], ['Throwables', ['flash', 'grenade', 'rocket']]];
const ABOUT = {
  gun: (it, id) => `${AMMO[id].mag + AMMO[id].spare} rounds`, ammo: (it) => `${it.add} more rounds`, vest: (it) => `Soaks up ${it.add * 5} damage`,
  med: () => `Heals ${MED.heal * 5} in ${MED.ms / 1000} seconds`, kit: (it) => `Carry up to ${it.max}`,
};
const CSS = `
.lwr{--ink:#f1f4fa;--lime:#9cbcff;--blue:#9cbcff;--bg:#0f2a5c;--line:#ffffff2b;--dim:#c3cde0;color:var(--ink);font:16px/1.35 Saira,system-ui,sans-serif}
.lwr *{box-sizing:border-box;min-width:0}.lwr [hidden]{display:none!important}.lwr h2,.lwr .n{font:800 34px/1 'Saira Extra Condensed',Impact,sans-serif;margin:0}
.lwr button{font:inherit;color:inherit;cursor:pointer;touch-action:manipulation}.lwr button:focus-visible{outline:3px solid var(--blue);outline-offset:2px}
.lwr .shop{position:fixed;inset:0;z-index:5;background:var(--bg);display:flex;flex-direction:column;padding:max(14px,var(--sat,env(safe-area-inset-top))) max(16px,var(--sar,env(safe-area-inset-right))) max(14px,var(--sab,env(safe-area-inset-bottom))) max(16px,var(--sal,env(safe-area-inset-left)))}
.lwr .head{display:grid;grid-template-columns:1fr auto;gap:2px 12px;align-items:end;padding-bottom:10px;border-bottom:1px solid var(--line)}
.lwr .head.arrow{padding-left:56px;position:relative}.lwr .home{position:absolute;left:0;top:0;width:44px;height:44px;border:1px solid var(--line);background:#24497f;color:#fff;font-size:20px;font-weight:600}.lwr .head p{margin:0;color:var(--dim)}.lwr .coins{color:var(--lime);text-align:right}.lwr .clock{text-align:right}
.lwr .list{flex:1;overflow-y:auto;touch-action:pan-y;-webkit-overflow-scrolling:touch;padding:4px 0 12px}
@media(orientation:landscape){.lwr .list{display:grid;grid-template-columns:1fr 1fr;gap:0 20px;align-content:start}}
.lwr h3{font:600 15px/1 Saira,system-ui,sans-serif;color:var(--dim);margin:12px 0 6px}
.lwr .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(118px,1fr));gap:8px}
.lwr .cell{display:flex;flex-direction:column}
.lwr .item{flex:1;text-align:left;min-height:70px;padding:8px 10px;border-radius:0;border:1px solid var(--line);background:#24497f;display:flex;flex-direction:column;gap:2px}
.lwr .item b{font-weight:600}.lwr .item small{color:var(--dim);font-size:14px}.lwr .item .p{color:var(--lime);font-weight:600;margin-top:auto}
.lwr .item.got{border-color:var(--lime)}.lwr .item.no{background:none}.lwr .item.no b,.lwr .item.no .p{color:var(--dim)}
.lwr .back{min-height:44px;border:0;background:none;color:var(--blue)}
.lwr .foot{display:grid;grid-template-columns:1fr auto;align-items:center;gap:8px 16px;padding-top:10px;border-top:1px solid var(--line)}.lwr .msg{min-height:1.35em;margin:0;color:var(--dim)}
.lwr .go{min-height:48px;padding:0 34px;clip-path:polygon(12px 0,100% 0,calc(100% - 12px) 100%,0 100%);border:0;border-radius:0;background:#0fa65a;color:#fff;font-weight:700;text-transform:uppercase;letter-spacing:.08em}.lwr .go[aria-pressed=true]{background:#24497f;color:var(--lime);border:1px solid var(--lime)}
.lwr .end{position:fixed;inset:0;z-index:6;display:grid;place-content:center;justify-items:center;text-align:center;gap:8px;padding:24px;background:#0b110fd9}
.lwr .end h2{font-size:64px}.lwr .end .n{font-size:44px;color:var(--lime)}.lwr .end p{margin:0}
.lwr .watch{position:fixed;z-index:4;left:16px;right:16px;bottom:24%;text-align:center;text-shadow:0 1px 4px #000}.lwr .watch p{margin:6px 0 0}`;

function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k.startsWith('aria-') ? n.setAttribute(k, v) : (n[k] = v);
  n.append(...kids.filter((k) => k != null));
  return n;
}

export function mountRounds(root, pvp, { onSound = () => {}, onBack } = {}) {
  const wrap = el('div', { className: 'lwr' });
  const title = el('h2'), coins = el('div', { className: 'n coins' }), sub = el('p'), clock = el('p', { className: 'clock' });
  const list = el('div', { className: 'list' }), msg = el('p', { className: 'msg', role: 'status' });
  const go = el('button', { className: 'go', onclick: () => { const l = mine()?.load; if (l) pvp.ready(!l.ready); } });
  const shop = el('section', { className: 'shop', hidden: true }, el('div', { className: onBack ? 'head arrow' : 'head' }, onBack ? el('button', { className: 'home', textContent: '‹', ariaLabel: 'Back', onclick: onBack }) : '', title, coins, sub, clock), list, el('div', { className: 'foot' }, msg, go));
  const endT = el('h2'), endS = el('div', { className: 'n' }), endP = el('p'), end = el('section', { className: 'end', hidden: true, role: 'status' }, endT, endS, endP);
  const watchT = el('h2', { textContent: 'You are out' }), watchP = el('p'), watch = el('div', { className: 'watch', hidden: true }, watchT, watchP);
  wrap.append(shop, end, watch);
  root.replaceChildren(el('style', { textContent: CSS }), wrap);

  const mine = (s = pvp.state) => s?.players.find((p) => p.id === s.me);
  const cells = {};
  for (const [name, ids] of GROUPS) {
    const grid = el('div', { className: 'grid' });
    for (const id of ids) {
      const it = SHOP[id], price = el('span', { className: 'p' }), about = el('small');
      const item = el('button', { className: 'item', onclick: () => { msg.textContent = ''; pvp.buy(id); } }, el('b', { textContent: it.name }), about, price);
      const back = el('button', { className: 'back', textContent: 'Hand back', 'aria-label': `Hand back ${it.name}`, hidden: true, onclick: () => { msg.textContent = ''; pvp.sell(id); } });
      const cell = el('div', { className: 'cell' }, item, back);
      cells[id] = { cell, item, back, price, about, id, it };
      grid.append(cell);
    }
    list.append(el('section', {}, el('h3', { textContent: name }), grid));
  }

  function drawShop(s, p) {
    const l = p.load, r = s.round, foes = s.players.filter((q) => q.team !== p.team && q.online).length, side = s.players.filter((q) => q.team === p.team && q.online).length;
    title.textContent = `Round ${r.n}`;
    coins.textContent = `${l.coins.toLocaleString('en-US')} coins`;
    sub.textContent = `You ${r.wins[p.team]}, them ${r.wins[p.team === 'sun' ? 'moon' : 'sun']}. First to ${r.firstTo}`;
    clock.textContent = `${Math.ceil(s.msLeft / 1000)} s left`;
    for (const c of Object.values(cells)) {
      const { it, id } = c, n = it.kind === 'gun' ? +l.guns.includes(id) : it.kind === 'ammo' ? 0 : it.kind === 'vest' ? +(l.vest >= it.add) : it.kind === 'med' ? l.meds : l.kit[id];
      const locked = it.earned && !l.earned, max = it.kind === 'gun' || it.kind === 'vest' ? 1 : it.max ?? Infinity;
      c.cell.hidden = it.kind === 'ammo' && it.gun !== 'pulse' && !l.guns.includes(it.gun);
      c.item.className = 'item' + (n ? ' got' : '') + (locked || n >= max || l.coins < it.price ? ' no' : '');
      c.about.textContent = locked ? 'Earned with tags' : it.kind === 'ammo' ? `${it.add} more. You have ${l.ammo[it.gun]}` : ABOUT[it.kind](it, id);
      c.price.textContent = n >= max && !locked ? 'You have it' : `${it.price} coins${n ? `, you have ${n}` : ''}`;
      c.back.hidden = !l.cart.includes(id);
    }
    go.textContent = l.ready ? 'Ready. Waiting for the others' : 'Ready';
    go.setAttribute('aria-pressed', String(l.ready));
    if (!msg.textContent) msg.textContent = side < foes ? 'Your side is smaller, so you get extra coins and Carbine ammo.' : 'Walk back to your side while you shop.';
  }

  let stage = null;
  function draw() {
    const s = pvp.state, p = mine(s), r = s?.round, now = r && p ? r.stage : null;
    if (now !== stage) {
      if (now === 'shop') { msg.textContent = ''; list.scrollTop = 0; }
      stage = now;
    }
    shop.hidden = now !== 'shop';
    end.hidden = now !== 'break';
    watch.hidden = !(now === 'fight' && !p.alive);
    if (now === 'shop') drawShop(s, p);
    if (now === 'break') {
      const w = r.last?.winner, them = p.team === 'sun' ? 'moon' : 'sun';
      endT.textContent = !w ? 'Nobody takes it' : w === p.team ? 'Round won' : 'Round lost';
      endS.textContent = `${r.wins[p.team]} : ${r.wins[them]}`;
      endP.textContent = r.last?.why === 'time' ? (w ? `Time ran out with ${TEAM[w]} team ahead` : 'Time ran out with both sides level') : w ? `${TEAM[them === w ? p.team : them]} team is all out` : '';
    }
    if (!watch.hidden) {
      const up = s.players.filter((q) => q.team === p.team && q.alive).length;
      watchP.textContent = up ? `${up} of your team still fighting. You are back next round` : 'You are back next round';
    }
  }
  const offs = [pvp.on('state', draw), pvp.on('error', draw),
    pvp.on('shotRefused', ({ reason }) => { if (stage === 'shop' && SAY[reason]) { msg.textContent = SAY[reason]; onSound('no'); } }),
    pvp.on('earned', (e) => { if (e.mine) onSound('earned'); })];
  draw();
  return () => { offs.forEach((f) => f()); root.replaceChildren(); };
}
globalThis.LightwarsRounds = { mount: mountRounds };
