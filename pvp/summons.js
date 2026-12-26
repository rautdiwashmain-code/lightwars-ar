// Guards that a player calls into a friend match. Runs only on the host's phone, like cover.js. No DOM, no network.
// In code a called guard is a "keeper", because `guard` already means the hand shield. The drawing is in extras/guards-match.js.
// Only an extra, for the modes below: the host switches `guards` on for the room. In Boss Fight a guard
// fights the boss beside you. In Zombie Night only survivors have one. In Rounds everyone may call one again in each round. A guard scores in no mode.

export const GUARD_MODES = ['ffa', 'teams', 'boss', 'rounds', 'gungame', 'zombie'];
export const KEEPERS = {
  firstMs: 8000,   // nobody opens a match with one
  restMs: 45000,   // from the moment the last one left
  stayMs: 15000,
  most: 36,        // health one visit may take from one player, of 100
  bossTimes: 3,    // blows count this many times against the boss
  kinds: {
    // Bare hands. He takes a quarter of what is aimed at his owner, and strikes from a distance after a warning.
    blitz: { hp: 190, soak: 0.25, damage: 9, firstMs: 2000, everyMs: 2600, warnMs: 1100, flinch: 34 },
  },
};
/** A shot at a guard names its owner like this. */
export const keeperTarget = (ownerId) => 'g:' + ownerId;

export class Summons {
  /** m is the Match. It provides players, conf, phase, now(), emit(), on(), foul(). */
  constructor(m) { this.m = m; this.reset(); }
  reset() { this.up = new Map(); this.readyAt = new Map(); this.foes = new Map(); this.from = null; }
  begin() { this.reset(); this.from = this.m.now() + KEEPERS.firstMs; }
  get allowed() { return GUARD_MODES.includes(this.m.mode) && !!this.m.extras?.guards; }
  waitOf(id) { return Math.max(0, Math.max(this.from ?? 0, this.readyAt.get(id) || 0) - this.m.now()); }

  /** Zombies fight alone. */
  turned(id) { return !!this.m.twist?.is?.(id); }
  /** Between two rounds nobody has a guard. */
  rest() { for (const id of [...this.up.keys()]) this.leave(id, 'time'); }

  /** Returns why not, or null. */
  call(id, { kind, target } = {}) {
    const m = this.m, p = m.players.get(id), k = Object.hasOwn(KEEPERS.kinds, kind) && KEEPERS.kinds[kind];
    if (!this.allowed) return 'off';
    if (m.phase !== 'live' || !p?.alive) return 'out';
    if (this.turned(id)) return 'zombie';
    if (!k) return 'bad_kind';
    if (this.up.has(id)) return 'one_at_a_time';
    if (this.waitOf(id)) return 'not_ready';
    const now = m.now();
    this.up.set(id, { kind, hp: k.hp, until: now + KEEPERS.stayMs, next: now + k.firstMs, blow: null, took: new Map(), wanted: typeof target === 'string' ? target : null });
    m.emit({ type: 'keeperUp', id, kind, ms: KEEPERS.stayMs });
    return null;
  }

  leave(id, why, by) {
    const g = this.up.get(id);
    if (!g) return;
    this.up.delete(id);
    this.readyAt.set(id, this.m.now() + KEEPERS.restMs);
    this.m.emit({ type: 'keeperDown', id, kind: g.kind, why, ...(by && { by }) });
  }

  /** Whoever hurt the owner last is the one to go for. */
  provoked(id, by) { if (by !== id) this.foes.set(id, by); }

  /** The boss, when this match has one that still stands. */
  get boss() { const t = this.m.twist; return t?.struck && t.hp > 0 ? t : null; }

  fair(owner, id) {
    const t = this.m.players.get(id);
    return t && t.alive && !this.m.foul(owner, t) && this.m.now() >= t.shieldUntil ? t : null;
  }
  pick(owner, g) {
    if (this.m.twist?.struck) return this.boss;
    const fresh = (id) => id && (g.took.get(id) || 0) < KEEPERS.most && this.fair(owner, id);
    const first = fresh(this.foes.get(owner.id)) || fresh(g.wanted);
    if (first) return first;
    const all = [...this.m.players.keys()].map(fresh).filter(Boolean);
    return all[Math.floor((this.m.conf.random ?? Math.random)() * all.length)] || null;
  }

  tick() {
    const m = this.m, now = m.now();
    let changed = false;
    for (const [id, g] of [...this.up]) {
      const owner = m.players.get(id), k = KEEPERS.kinds[g.kind];
      const why = !owner?.online ? 'gone' : !owner.alive || this.turned(id) ? 'owner_out' : now >= g.until ? 'time' : null;
      if (why) { this.leave(id, why); changed = true; continue; }
      if (g.blow && now >= g.blow.at) {
        const { target } = g.blow;
        g.blow = null;
        const boss = this.boss, t = boss ? null : this.fair(owner, target), hard = k.damage * KEEPERS.bossTimes;
        const damage = boss ? hard : t ? this.bite(owner, t, g, k.damage) : 0;
        if (boss) boss.struck(owner, 'keeper', hard);
        m.emit({ type: 'keeperBlow', id, kind: g.kind, target, damage });
        changed = true;
      } else if (!g.blow && now >= g.next && now + k.warnMs < g.until) {
        const t = this.pick(owner, g);
        g.next = now + (t ? k.everyMs : 500);
        if (!t) continue;
        g.blow = { target: t.id, at: now + k.warnMs, felt: 0 };
        m.emit({ type: 'keeperAim', id, kind: g.kind, target: t.id, ms: k.warnMs });
      }
    }
    return changed;
  }

  /** The hand shield soaks a blow as usual. A guard never takes the last of anyone's health: only players tag players out. */
  bite(owner, t, g, raw) {
    const m = this.m, blocked = t.guard.up ? Math.min(raw, Math.round(t.guard.energy * m.conf.guardDamage)) : 0;
    t.guard.energy = Math.max(0, t.guard.energy - blocked / m.conf.guardDamage);
    const damage = Math.max(0, Math.min(raw - blocked, KEEPERS.most - (g.took.get(t.id) || 0), t.health - 1));
    g.took.set(t.id, (g.took.get(t.id) || 0) + damage);
    if (damage > 0) { t.hurtAt = m.now(); t.health = Math.round((t.health - damage) * 5) / 5; m.meds?.stop(t.id); }
    m.emit({ type: 'damaged', id: t.id, by: owner.id, weapon: 'keeper', keeper: g.kind, hits: 1, raw, blocked, vest: 0, damage, health: t.health, spot: null });
    return damage;
  }

  /** Damage on its way to a guard's owner. Returns the part the guard takes on itself. */
  soak(id, damage, by) {
    const g = this.up.get(id), part = g && KEEPERS.kinds[g.kind].soak;
    if (!part) return 0;
    const taken = Math.min(g.hp, Math.round(damage * part * 5) / 5);
    this.wound(id, g, taken, by);
    return taken;
  }

  /** A shot at the guard of `ownerId`. Returns why it does not count, or null. */
  struck(s, ownerId, weapon, raw) {
    const g = this.up.get(ownerId), owner = this.m.players.get(ownerId), k = g && KEEPERS.kinds[g.kind];
    if (!g || !owner) return 'target_out';
    const foul = s.id === ownerId ? 'friendly' : this.m.foul(s, owner);
    if (foul) return foul;
    const now = this.m.now();
    if (g.blow && (g.blow.felt += weapon === 'flash' ? k.flinch : raw) >= k.flinch) {
      g.blow = null;
      g.next = now + k.everyMs;
      this.m.emit({ type: 'keeperFlinch', id: ownerId, kind: g.kind, by: s.id });
    }
    this.wound(ownerId, g, raw, s.id);
    return null;
  }
  wound(id, g, n, by) {
    g.hp -= n;
    if (g.hp <= 0) this.leave(id, 'shot', by);
  }

  stateOf(id) {
    if (!this.allowed) return {};
    const g = this.up.get(id);
    return { keeper: g ? { kind: g.kind, hp: Math.max(0, Math.round(g.hp / KEEPERS.kinds[g.kind].hp * 100) / 100), ms: Math.max(0, g.until - this.m.now()) } : null, keeperWait: g ? 0 : this.waitOf(id) };
  }
}
