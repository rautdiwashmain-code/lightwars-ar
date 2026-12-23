// Extra friend modes: Gun Game, Zombie Night and Boss Fight. Runs only on the host's phone, like cover.js. No DOM, no network.
// Match asks a "twist" at a few points: open, refuse, friends, tagged, tick, view, stateOf, score, winners.

export const EXTRA_MODES = {
  gungame: { name: 'Gun Game', maxPlayers: 4, teams: false, twist: 'gungame', scoreLimit: 5, seconds: 480,
    about: 'Every tag gives you the next gun. The last tag must be with the khukuri. A khukuri tag before that moves you up and knocks them back one gun.' },
  zombie: { name: 'Zombie Night', maxPlayers: 6, teams: false, twist: 'zombie', scoreLimit: 0, seconds: 180, respawnMs: 4000,
    about: 'One player starts as the zombie, with only a khukuri. Everyone they tag turns. Last 3 minutes and the survivors win. Best with 3 or more. Leave the room lights on: the game darkens the picture for you.' },
  boss: { name: 'Boss Fight', maxPlayers: 6, min: 1, coop: true, teams: false, twist: 'boss', scoreLimit: 0, seconds: 300, respawnMs: 8000,
    about: 'All of you against one giant boss. Raise your shield when it aims at you, or hit it hard to break its attack. If everyone is down at once, it wins.' },
};

/** The order of guns. The last one must be the khukuri. */
export const LADDER = ['mg', 'scatter', 'rail', 'pulse', 'khukuri'];
const THROWN = ['rocket', 'grenade', 'flash'];

class Twist {
  /** m is the Match. It provides players, conf, phase, now(), emit(), finish(), harm() and cover. */
  constructor(m) { this.m = m; this.won = null; }
  open() { this.won = null; }
  refuse() { return null; }
  friends() { return false; }
  tagged() {}
  tick() { return false; }
  view() { return { kind: this.m.conf.twist }; }
  stateOf() { return {}; }
  score(p) { return p.tags; }
  /** Ids of the winners, or null to let the match pick the best score. */
  winners() { return this.won; }
  end(reason, ids) { this.won = ids; this.m.finish(reason); }
  get here() { return [...this.m.players.values()].filter((p) => p.online); }
}

class GunGame extends Twist {
  open() { super.open(); this.steps = new Map(); }
  step(id) { return this.steps?.get(id) || 0; }
  refuse(s, weapon) { return weapon === 'khukuri' || weapon === LADDER[this.step(s.id)] ? null : 'wrong_gun'; }
  move(id, by, why) {
    this.steps.set(id, this.step(id) + by);
    this.m.emit({ type: 'step', id, step: this.step(id), gun: LADDER[this.step(id)], why });
  }
  tagged(s, t, weapon) {
    const at = this.step(s.id);
    if (weapon !== LADDER[at] && weapon !== 'khukuri') return; // a landmine scores a tag, but no new gun
    if (at === LADDER.length - 1) { this.steps.set(s.id, LADDER.length); this.end('ladder', [s.id]); return; }
    if (weapon === 'khukuri' && this.step(t.id) > 0) this.move(t.id, -1, 'knocked');
    this.move(s.id, 1, weapon === 'khukuri' ? 'khukuri' : 'tag');
  }
  score(p) { return this.step(p.id); }
  view() { return { kind: 'gungame', ladder: LADDER }; }
  stateOf(id) { return { step: Math.min(this.step(id), LADDER.length - 1) }; }
}

export const ZOMBIE = { goneMs: 10000 };
class Zombie extends Twist {
  open() {
    super.open();
    // Someone else starts next time, when there is anyone else.
    const all = this.here, fresh = all.filter((p) => p.id !== this.first), pool = fresh.length ? fresh : all;
    this.first = pool[Math.floor((this.m.conf.random ?? Math.random)() * pool.length)].id;
    this.zombies = new Set([this.first]);
    this.lastStand = false;
    this.quiet = undefined;
    this.m.emit({ type: 'turned', id: this.first, first: true });
  }
  is(id) { return !!this.zombies?.has(id); }
  refuse(s, weapon) { return this.is(s.id) && weapon !== 'khukuri' ? 'zombie_hands' : null; }
  friends(s, t) { return this.is(s.id) === this.is(t.id); }
  get survivors() { return this.here.filter((p) => !this.is(p.id)); }
  tagged(s, t) {
    if (this.is(t.id) || !this.is(s.id)) return;
    this.zombies.add(t.id);
    this.m.emit({ type: 'turned', id: t.id, by: s.id });
    this.check();
  }
  check() {
    const left = this.survivors;
    if (!left.length) { this.end('all_turned', [this.first]); return; }
    if (left.length === 1 && this.m.players.size > 2 && !this.lastStand) {
      this.lastStand = true;
      this.m.emit({ type: 'lastStand', id: left[0].id });
    }
  }
  tick() {
    const m = this.m, now = m.now(), humans = this.survivors, hunting = this.here.some((p) => this.is(p.id));
    if (now >= m.endsAt) { this.end('survived', humans.map((p) => p.id)); return true; }
    // A side whose phones have all dropped gets a little time to come back.
    if (humans.length && hunting) { this.quiet = undefined; return false; }
    this.quiet ??= now;
    if (now - this.quiet < ZOMBIE.goneMs) return false;
    if (humans.length) this.end('opponents_left', humans.map((p) => p.id));
    else this.end('all_turned', [this.first]);
    return true;
  }
  view() { return { kind: 'zombie', survivors: this.zombies ? this.survivors.length : 0 }; }
  stateOf(id) { return { zombie: this.is(id) }; }
}

/** Balance of the boss fight. One player's own ammo is about 1,100 damage, plus throwables and crates. */
export const BOSS = {
  hp: { base: 400, each: 900 },
  firstMs: 6000, everyMs: [6500, 4500],  // time between attacks: healthy, then below half health
  chargeMs: [2600, 2200],
  breakAt: 60,                           // damage per standing player, during a charge, that breaks the attack
  stunMs: 3500, stunBonus: 1.5, flashBreak: 60,
  damage: 45, sweep: 0.9,                // sweep: radians it wanders either side of its middle
};
class Boss extends Twist {
  open() {
    super.open();
    this.max = this.hp = BOSS.hp.base + BOSS.hp.each * this.m.players.size;
    this.dealt = new Map();
    this.charge = null; this.stunUntil = 0; this.nextAt = null; this.north = null; this.turn = 0; this.n = 0; this.wasAt = null;
  }
  get id() { return 'boss'; }
  get phase() { return this.hp > this.max / 2 ? 0 : 1; }
  standing() { return this.here.filter((p) => p.alive); }
  refuse(s, weapon) { return weapon === 'khukuri' ? 'boss_far' : null; }
  friends() { return true; } // nobody can hit a teammate
  /** Which way a phone faces at the start. The first one that knows north decides where the boss stands for all that do. */
  face(id, { yaw, north } = {}) { if (north === true && Number.isFinite(yaw)) this.north ??= yaw; }

  struck(s, weapon, raw) {
    const now = this.m.now();
    if (this.charge) this.charge.took += weapon === 'flash' ? BOSS.flashBreak : raw;
    const damage = Math.min(this.hp, Math.round(raw * (now < this.stunUntil ? BOSS.stunBonus : 1)));
    this.hp -= damage;
    this.dealt.set(s.id, (this.dealt.get(s.id) || 0) + damage);
    if (this.hp <= 0) { this.charge = null; this.m.emit({ type: 'bossDown', by: s.id }); this.end('boss_down', [...this.m.players.keys()]); return null; }
    if (this.charge && this.charge.took >= this.charge.need) {
      this.charge = null;
      this.stunUntil = now + BOSS.stunMs;
      this.nextAt = this.stunUntil + 2500;
      this.m.emit({ type: 'bossBroken', by: s.id, ms: BOSS.stunMs });
    }
    return null;
  }

  tick() {
    const m = this.m, now = m.now(), up = this.standing();
    this.nextAt ??= now + BOSS.firstMs;
    if (now >= this.stunUntil) this.turn += Math.min(500, now - (this.wasAt ?? now)) / 1000;
    this.wasAt = now;
    if (now >= m.endsAt) { this.end('boss_time', []); return true; }
    if (!this.charge && now >= this.nextAt && up.length) {
      const all = this.phase === 1 && ++this.n % 2 === 0;
      const ids = all ? up.map((p) => p.id) : [up[Math.floor((m.conf.random ?? Math.random)() * up.length)].id];
      const ms = BOSS.chargeMs[this.phase];
      this.charge = { ids, at: now + ms, ms, took: 0, need: BOSS.breakAt * up.length };
      m.emit({ type: 'bossCharge', ids, ms });
      return true;
    }
    if (this.charge && now >= this.charge.at) { this.strike(this.charge.ids); return true; }
    return false;
  }
  strike(ids) {
    const m = this.m, now = m.now();
    this.charge = null;
    this.nextAt = now + BOSS.everyMs[this.phase];
    m.emit({ type: 'bossStrike', ids });
    for (const id of ids) {
      const p = m.players.get(id);
      if (!p?.alive || !p.online || now < p.shieldUntil) continue;
      m.harm({ id: 'boss', tags: 0 }, p, 'boss', BOSS.damage);
      if (m.phase !== 'live') return;
    }
  }
  tagged() { if (!this.standing().length) this.end('boss_won', []); }
  score(p) { return this.dealt?.get(p.id) || 0; }

  view() {
    const m = this.m, now = m.now(), c = this.charge;
    return { kind: 'boss', foe: this.max ? {
      id: 'boss', hp: this.hp / this.max, north: this.north, yaw: Math.sin(this.turn * 0.16) * BOSS.sweep, phase: this.phase,
      stunMs: Math.max(0, this.stunUntil - now), charge: c ? { ids: c.ids, ms: Math.max(0, c.at - now), of: c.ms, broken: Math.min(1, c.took / c.need) } : null,
    } : null };
  }
  stateOf(id) { return { dealt: this.dealt?.get(id) || 0 }; }
}

export const makeTwist = (m) => (m.conf.twist ? new { gungame: GunGame, zombie: Zombie, boss: Boss }[m.conf.twist](m) : null);
export { THROWN };

// ---- recorded lines, passed between the phones of one room and never stored ----

export const LINE = { chars: 11000, parts: 5 }; // one message must stay under PeerJS's 16 KB
/** Keeps every player's line while the room is open, so phones that join later get them too. */
export class Lines {
  constructor() { this.all = new Map(); }
  /** Returns the clean part to pass on, or null. */
  take(id, { i, n, d } = {}) {
    if (n === 0) { this.all.delete(id); return { id, i: 0, n: 0, d: '' }; }
    if (!Number.isInteger(n) || n < 1 || n > LINE.parts || !Number.isInteger(i) || i < 0 || i >= n) return null;
    if (typeof d !== 'string' || d.length > LINE.chars || !/^[A-Za-z0-9+/=]*$/.test(d)) return null;
    if (this.all.get(id)?.length !== n || i === 0) this.all.set(id, Array(n).fill(null));
    this.all.get(id)[i] = d;
    return { id, i, n, d };
  }
  forget(id) { this.all.delete(id); }
  *parts() { for (const [id, list] of this.all) if (list.every((d) => d !== null)) for (const [i, d] of list.entries()) yield { id, i, n: list.length, d }; }
}
