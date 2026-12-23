/** Loot on the ground, laid out like a battle royale: in small groups all the way round, more of it for more players,
    first come first served, and now and then a supply drop. The host owns the list; every phone draws the same crates. */
export const LOOT = { base: 2, perPlayer: 2, near: 2.4, far: 4.4, every: 12000, dropFirst: 40000, dropEvery: 70000, apart: 0.6 };
export const lootAmount = (players) => LOOT.base + LOOT.perPlayer * Math.max(1, players);
const WEIGHTS = { ammo: 30, repair: 20, kit: 20, guard: 15, full: 5 };
/** Guns in crates and how often. The page passes rules.crateGuns with the ones it can draw. */
const GUNS = { scatter: 15 };
const TURN = Math.PI * 2, gap = (a, b) => Math.abs(((a - b) % TURN + TURN * 1.5) % TURN - Math.PI);

/** A free direction: the emptiest of a few tries, so crates never pile up on one side. */
export function freeSpot(taken, random = Math.random) {
  let best = null, room = -1;
  for (let i = 0; i < 9; i++) {
    const a = random() * TURN, r = Math.min(Math.PI, ...taken.map((t) => gap(a, t.a)));
    if (r > room) { room = r; best = a; }
  }
  return { a: best, r: LOOT.near + random() * (LOOT.far - LOOT.near) };
}
export function pickKind(random = Math.random, without = [], weights = { ...WEIGHTS, ...GUNS }) {
  const list = Object.entries(weights).filter(([k]) => !without.includes(k));
  let n = random() * list.reduce((sum, [, w]) => sum + w, 0);
  for (const [k, w] of list) if ((n -= w) < 0) return k;
  return 'ammo';
}
/** One group. A gun always lies next to its ammo. */
export function group(taken, kind, random = Math.random, guns = GUNS) {
  const at = freeSpot(taken, random), out = [{ kind, ...at }];
  if (Object.hasOwn(guns, kind)) out.push({ kind: 'ammo', a: at.a + LOOT.apart / at.r, r: at.r });
  return out;
}

export class Loot {
  constructor(match, random = Math.random) { Object.assign(this, { m: match, random, items: [], next: 1, max: 0, guns: match.conf?.crateGuns || GUNS }); }
  pick(without) { return pickKind(this.random, without, { ...WEIGHTS, ...this.guns }); }
  add(kind) { for (const it of group(this.items, kind, this.random, this.guns)) this.items.push({ i: this.next++, ...it }); }
  begin() {
    const now = this.m.now(), players = [...this.m.players.values()].filter((p) => p.online).length;
    this.items = []; this.max = lootAmount(players); this.refillAt = now + LOOT.every; this.dropAt = now + LOOT.dropFirst;
    this.add(pickKind(this.random, [], this.guns)); this.add('repair');
    while (this.items.length < this.max) this.add(this.pick(this.max - this.items.length < 2 ? Object.keys(this.guns) : []));
  }
  tick() {
    const now = this.m.now(); let changed = false;
    if (now >= this.refillAt) {
      this.refillAt = now + LOOT.every;
      if (this.items.length < this.max) { this.add(this.pick()); changed = true; }
    }
    if (now >= this.dropAt) {
      this.dropAt = now + LOOT.dropEvery;
      if (!this.items.some((it) => it.kind === 'air')) { this.add('air'); this.m.emit({ type: 'supplyDrop' }); changed = true; }
    }
    return changed;
  }
  /** The first phone to ask gets it. */
  take(id, i) {
    const p = this.m.players.get(id), at = this.items.findIndex((it) => it.i === i);
    if (this.m.phase !== 'live' || !p?.alive || at < 0) return false;
    const [it] = this.items.splice(at, 1);
    this.m.emit({ type: 'looted', id, i, kind: it.kind });
    return true;
  }
  view() { return this.m.phase === 'live' ? this.items.map((it) => ({ i: it.i, kind: it.kind, a: Math.round(it.a * 100) / 100, r: Math.round(it.r * 100) / 100 })) : []; }
}
