// The Rounds mode: two teams, first to 4 rounds, a shop before each round, no way back in until the next one.
// Runs only on the host's phone, like cover.js. No DOM, no network. All names, prices and amounts are our own.

export const ROUNDS = {
  firstTo: 4, maxRounds: 9,          // rounds nobody wins still count towards maxRounds, so a match always ends
  shopMs: 25000, breakMs: 5000,      // the break shows who won, then the shop opens
  seconds: { 1: 90, 2: 120, 3: 150 }, // by the size of the larger team
  coins: { start: 500, win: 1500, lose: 900, streak: 300, loseMax: 1800, draw: 900, tag: 200, max: 9000 },
  // Per opponent more than your own side has, shared out over your side.
  short: { coins: 300, ammo: 24 },
  goneMs: 6000,                      // offline this long means out for the round
  medHeal: 50, medEveryMs: 5000, freeMeds: 1,
  leadTags: 2, streakTags: 3,        // what opens the earned gun
};
/** Magazine and spare rounds each gun comes with. One wall has 200 HP, so breaking one costs a real share. */
export const AMMO = {
  pulse: { mag: 12, spare: 36 }, mg: { mag: 40, spare: 80 }, scatter: { mag: 4, spare: 8 }, rail: { mag: 3, spare: 3 },
};
const full = (g) => AMMO[g].mag + AMMO[g].spare;
/** kind: gun, ammo, kit, vest or med. max: how many you can hold (guns: one each, two in all). */
export const SHOP = {
  mg: { name: 'Machine gun', kind: 'gun', price: 1200 },
  scatter: { name: 'Scatter gun', kind: 'gun', price: 1400 },
  rail: { name: 'Rail gun', kind: 'gun', price: 2000, earned: true },
  'ammo:pulse': { name: 'Blaster ammo', kind: 'ammo', gun: 'pulse', add: 24, price: 100 },
  'ammo:mg': { name: 'Machine gun ammo', kind: 'ammo', gun: 'mg', add: 40, price: 200 },
  'ammo:scatter': { name: 'Scatter ammo', kind: 'ammo', gun: 'scatter', add: 4, price: 200 },
  'ammo:rail': { name: 'Rail ammo', kind: 'ammo', gun: 'rail', add: 3, price: 400 },
  vest: { name: 'Light vest', kind: 'vest', add: 30, price: 300 },
  heavy: { name: 'Heavy vest', kind: 'vest', add: 60, price: 700 },
  med: { name: 'Med kit', kind: 'med', max: 3, price: 200 },
  flash: { name: 'Flash bang', kind: 'kit', max: 2, price: 200 },
  grenade: { name: 'Grenade', kind: 'kit', max: 2, price: 300 },
  rocket: { name: 'Rocket', kind: 'kit', max: 1, price: 900 },
};
const MAX_GUNS = 2;
const other = (team) => (team === 'sun' ? 'moon' : 'sun');
const copy = (l) => ({ ...l, guns: [...l.guns], ammo: { ...l.ammo }, kit: { ...l.kit } });

/** Adds an item to a loadout with its coins. Returns why not, or null. */
function add(l, item, earned) {
  const it = Object.hasOwn(SHOP, item) ? SHOP[item] : null;
  if (!it) return 'no_item';
  if (it.earned && !earned) return 'not_earned';
  if (it.kind === 'gun') {
    if (l.guns.includes(item)) return 'have_it';
    if (l.guns.length >= MAX_GUNS) return 'guns_full';
  } else if (it.kind === 'ammo') {
    if (it.gun !== 'pulse' && !l.guns.includes(it.gun)) return 'no_gun';
    if (l.ammo[it.gun] + it.add > full(it.gun) * 2) return 'ammo_full';
  } else if (it.kind === 'vest') {
    if (l.vest >= it.add) return 'have_it';
  } else if ((it.kind === 'med' ? l.meds : l.kit[item]) >= it.max) return 'have_max';
  if (l.coins < it.price) return 'no_coins';
  l.coins -= it.price;
  if (it.kind === 'gun') { l.guns.push(item); l.ammo[item] = full(item); }
  else if (it.kind === 'ammo') l.ammo[it.gun] += it.add;
  else if (it.kind === 'vest') l.vest = it.add;
  else if (it.kind === 'med') l.meds++;
  else l.kit[item]++;
  return null;
}

export class Rounds {
  /** m is the Match. It provides players, conf, phase, now(), emit(), finish(), fresh() and cover. */
  constructor(m) { this.m = m; this.reset(); }

  reset() {
    this.n = 0; this.wins = { sun: 0, moon: 0 }; this.lost = { sun: 0, moon: 0 }; this.last = null;
    this.bags = new Map(); this.shopAt = 0; this.settled = true;
  }
  /** Called by Match.start(), after everyone has been reset. */
  open() {
    this.reset();
    this.nextRound(0);
  }

  bag(id) {
    if (!this.bags.has(id)) this.bags.set(id, {
      now: { coins: ROUNDS.coins.start, guns: [], ammo: { pulse: 0 }, kit: { rocket: 0, grenade: 0, flash: 0 }, vest: 0, meds: 0 },
      was: null, cart: [], hits: {}, spent: {}, earned: false, streak: 0, ready: false, medAt: 0,
    });
    return this.bags.get(id);
  }
  /** How many opponents more than your own side has, per player on your side, rounded up. */
  shortBy(team) {
    const size = (t) => this.m.teamOf(t).filter((p) => p.online).length, mine = size(team) || 1;
    return Math.ceil(Math.max(0, size(other(team)) - mine) / mine);
  }
  get stage() {
    if (this.m.phase === 'live') return 'fight';
    if (this.m.phase !== 'countdown') return null;
    return this.settled ? 'shop' : 'break';
  }

  // ---- between rounds ----

  nextRound(breakMs) {
    const m = this.m, now = m.now();
    m.phase = 'countdown';
    this.shopAt = now + breakMs;
    m.liveAt = this.shopAt + (m.conf.shopMs ?? ROUNDS.shopMs);
    this.settled = false;
    if (!breakMs) this.settle();
  }

  /** The shop opens: everyone back on their feet, with what they kept and the round's free ammo. */
  settle() {
    this.settled = true;
    this.n++;
    for (const p of this.m.players.values()) {
      const b = this.bag(p.id), l = b.now, out = !p.alive;
      for (const g of Object.keys(l.ammo)) l.ammo[g] = this.leftOver(b, g);
      for (const k of Object.keys(l.kit)) l.kit[k] = Math.max(0, l.kit[k] - this.used(b, k));
      if (out) Object.assign(l, { guns: [], ammo: { pulse: 0 }, kit: { rocket: 0, grenade: 0, flash: 0 }, vest: 0, meds: 0 });
      const extra = this.shortBy(p.team);
      l.ammo.pulse = Math.max(l.ammo.pulse, full('pulse') + extra * ROUNDS.short.ammo);
      l.meds = Math.max(l.meds, ROUNDS.freeMeds);
      l.coins = Math.min(ROUNDS.coins.max, l.coins + extra * ROUNDS.short.coins);
      Object.assign(b, { was: copy(l), cart: [], hits: {}, spent: {}, ready: false, medAt: 0 });
      this.m.cover.leave(p.id); // standing walls go, unused mines come back; walls already used stay used
      const { tags, outs, guard, ...clean } = this.m.fresh();
      Object.assign(p, clean);
    }
    this.m.emit({ type: 'shopOpen', n: this.n });
  }

  buy(id, item) {
    if (this.stage !== 'shop' || !this.m.players.has(id)) return 'shop_closed';
    const b = this.bag(id), why = add(b.now, item, b.earned);
    if (!why) { b.cart.push(item); b.ready = false; }
    return why;
  }
  /** Hand back something bought in this shop, for its full price. */
  sell(id, item) {
    if (this.stage !== 'shop' || !this.m.players.has(id)) return 'shop_closed';
    const b = this.bag(id), at = b.cart.lastIndexOf(item);
    if (at < 0) return 'not_bought';
    const cart = b.cart.filter((_, i) => i !== at);
    // Replay the rest, so ammo for a returned gun is paid back too.
    b.now = copy(b.was);
    b.cart = cart.filter((x) => add(b.now, x, b.earned) === null);
    b.ready = false;
    return null;
  }
  setReady(id, ready = true) {
    if (this.stage !== 'shop' || !this.m.players.has(id)) return 'shop_closed';
    this.bag(id).ready = ready === true;
    const here = [...this.m.players.values()].filter((p) => p.online);
    if (here.every((p) => this.bag(p.id).ready)) this.m.liveAt = Math.min(this.m.liveAt, this.m.now() + 3000);
    return null;
  }

  // ---- ammo ----

  /** Why this shot cannot count, or null. */
  refuse(id, weapon) {
    if (weapon === 'khukuri') return null;
    return this.given(this.bag(id), weapon) - (this.bag(id).hits[weapon] || 0) > 0 ? null : 'no_ammo';
  }
  given(b, weapon) {
    if (weapon in b.now.kit) return b.now.kit[weapon];
    return weapon === 'pulse' || b.now.guns.includes(weapon) ? b.now.ammo[weapon] || 0 : 0;
  }
  /** Take rounds for a shot that landed. Returns how many of them were really there. */
  take(id, weapon, hits) {
    if (weapon === 'khukuri') return hits;
    const b = this.bag(id), n = Math.min(hits, this.given(b, weapon) - (b.hits[weapon] || 0));
    b.hits[weapon] = (b.hits[weapon] || 0) + n;
    return n;
  }
  /** A phone reports every round it fired in round n, misses too: totals so far, so a lost message does no harm. */
  report(id, n, shots) {
    if (n !== this.n || !shots || typeof shots !== 'object') return;
    const b = this.bag(id);
    for (const w of [...Object.keys(AMMO), 'rocket', 'grenade', 'flash']) {
      const v = Math.floor(Number(shots[w]));
      if (v > (b.spent[w] || 0)) b.spent[w] = Math.min(v, this.given(b, w));
    }
  }
  leftOver(b, g) { return Math.max(0, (b.now.ammo[g] || 0) - this.used(b, g)); }
  used(b, w) { return Math.max(b.hits[w] || 0, b.spent[w] || 0); }

  med(id) {
    const p = this.m.players.get(id), b = this.bag(id), now = this.m.now();
    if (this.m.phase !== 'live' || !p?.alive) return 'not_live';
    if (b.now.meds < 1) return 'no_meds';
    if (p.health >= this.m.conf.health) return 'full_health';
    if (now < b.medAt) return 'too_fast';
    b.now.meds--;
    b.medAt = now + ROUNDS.medEveryMs;
    const amount = Math.min(ROUNDS.medHeal, this.m.conf.health - p.health);
    p.health += amount;
    this.m.emit({ type: 'healed', id, amount, health: p.health });
    return null;
  }
  /** The vest takes half of what gets past the hand shield, until it is worn out. Returns what it took. */
  wear(id, damage) {
    const l = this.bag(id).now, soaked = Math.min(l.vest, Math.floor(damage / 2));
    l.vest -= soaked;
    return soaked;
  }

  // ---- the fight ----

  /** The shop closes. */
  begin() {
    if (!this.settled) this.settle();
    const size = Math.max(this.m.teamOf('sun').length, this.m.teamOf('moon').length, 1);
    this.m.endsAt = this.m.now() + (this.m.conf.roundSeconds ?? ROUNDS.seconds[Math.min(3, size)]) * 1000;
    this.m.emit({ type: 'roundStart', n: this.n });
  }

  /** s has just put t out. */
  tagged(s, t) {
    const b = this.bag(s.id);
    this.bag(t.id).streak = 0;
    if (s.team !== t.team) b.now.coins = Math.min(ROUNDS.coins.max, b.now.coins + ROUNDS.coins.tag);
    b.streak++;
    const best = Math.max(0, ...[...this.m.players.values()].filter((p) => p !== s).map((p) => p.tags));
    if (!b.earned && (b.streak >= ROUNDS.streakTags || (s.tags >= ROUNDS.leadTags && s.tags > best))) {
      b.earned = true;
      this.m.emit({ type: 'earned', id: s.id, item: 'rail', why: b.streak >= ROUNDS.streakTags ? 'streak' : 'lead' });
    }
    this.check();
  }

  standing(team) { return this.m.teamOf(team).filter((p) => p.alive); }
  check() {
    if (this.m.phase !== 'live') return;
    const sun = this.standing('sun').length, moon = this.standing('moon').length;
    if (!sun || !moon) this.end(sun ? 'sun' : moon ? 'moon' : null, 'out');
  }

  /** Call from Match.tick(). Returns true when something changed. */
  tick() {
    const m = this.m, now = m.now();
    for (const p of m.players.values()) p.goneAt = p.online ? undefined : p.goneAt ?? now;
    if (m.phase === 'countdown' && !this.settled && now >= this.shopAt) { this.settle(); return true; }
    if (m.phase !== 'live') return false;
    let changed = false;
    // A side with nobody online is left to the match's own "opponents left" rule.
    if (['sun', 'moon'].every((t) => m.teamOf(t).some((p) => p.online))) {
      for (const p of m.players.values()) {
        if (p.online || !p.alive || now - p.goneAt < ROUNDS.goneMs) continue;
        Object.assign(p, { alive: false, health: 0 });
        changed = true;
      }
      if (changed) this.check();
    }
    if (m.phase === 'live' && now >= m.endsAt) { this.timeUp(); changed = true; }
    return changed;
  }

  /** More players standing wins, then more health between them. Level on both: nobody gets the round. */
  timeUp() {
    const sum = (t) => { const up = this.standing(t); return up.length * 1000 + up.reduce((n, p) => n + p.health, 0); };
    const sun = sum('sun'), moon = sum('moon');
    this.end(sun === moon ? null : sun > moon ? 'sun' : 'moon', 'time');
  }

  end(winner, why) {
    const m = this.m, c = ROUNDS.coins;
    if (winner) { this.wins[winner]++; this.lost[winner] = 0; this.lost[other(winner)]++; }
    for (const p of m.players.values()) {
      const l = this.bag(p.id).now;
      const pay = !winner ? c.draw : p.team === winner ? c.win : Math.min(c.loseMax, c.lose + c.streak * (this.lost[p.team] - 1));
      l.coins = Math.min(c.max, l.coins + pay);
    }
    this.last = { winner, why, n: this.n };
    m.emit({ type: 'roundEnd', winner, why, n: this.n });
    if (winner && this.wins[winner] >= m.conf.scoreLimit) m.finish('score');
    else if (this.n >= ROUNDS.maxRounds) m.finish('rounds');
    else this.nextRound(m.conf.breakMs ?? ROUNDS.breakMs);
  }

  // ---- what every phone sees ----

  view() {
    return { n: this.n, stage: this.stage, wins: { ...this.wins }, firstTo: this.m.conf.scoreLimit, last: this.last,
      breakMs: this.stage === 'break' ? Math.max(0, this.shopAt - this.m.now()) : 0 };
  }
  stateOf(id) {
    const b = this.bag(id), l = b.now;
    return { load: { coins: l.coins, guns: l.guns, ammo: l.ammo, kit: l.kit, vest: l.vest, meds: l.meds, used: Object.fromEntries([...Object.keys(l.ammo), ...Object.keys(l.kit)].map((w) => [w, this.used(b, w)])), cart: b.cart, earned: b.earned, ready: b.ready } };
  }
}
