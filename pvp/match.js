// Match rules. Runs only on the host's phone, which referees every hit. No DOM, no network.
import { COLOURS } from './vision.js';

export const MODES = {
  ffa: { name: 'Free For All', maxPlayers: 4, teams: false, scoreLimit: 10, seconds: 300 },
  teams: { name: 'Teams', maxPlayers: 6, perTeam: 3, teams: true, scoreLimit: 20, seconds: 480 },
};
export const RULES = { health: 100, countdownMs: 5000, respawnMs: 5000, shieldMs: 2500, blindMs: 2000, silentMs: 8000, guardDamage: 60 };
const FALLBACK = {
  pulse: { damage: 10, rate: 6.5 }, rocket: { damage: 130, rate: 1 },
  grenade: { damage: 60, rate: 1 }, flash: { damage: 0, rate: 1 },
};
export const weaponIds = Object.keys(FALLBACK);
const COLOUR_NAMES = Object.keys(COLOURS);
const cleanName = (s) => String(s ?? '').replace(/[\p{C}<>]/gu, '').trim().slice(0, 14) || 'Player';

export class Match {
  /** emit(event) goes to every player. now() is a millisecond clock. */
  constructor({ mode = 'ffa', getWeapon, emit = () => {}, now = Date.now, rules = {} } = {}) {
    if (!MODES[mode]) throw new Error('unknown mode: ' + mode);
    Object.assign(this, { mode, emit, now, getWeapon, conf: { ...MODES[mode], ...RULES, ...rules } });
    this.players = new Map();
    this.phase = 'lobby';
    this.nextId = 1;
    this.result = null;
  }

  /** Returns {player} or {error}. `key` is private to one phone and lets it rejoin after a dropout. */
  join(key, name) {
    for (const p of this.players.values()) if (p.key === key) {
      Object.assign(p, { online: true, seen: this.now() });
      return { player: p, rejoined: true };
    }
    if (this.phase !== 'lobby') return { error: 'match_running' };
    if (this.players.size >= this.conf.maxPlayers) return { error: 'room_full' };
    const p = {
      id: 'p' + this.nextId++, key, name: cleanName(name), online: true, seen: this.now(),
      colour: COLOUR_NAMES.find((c) => !this.wearing(c)), team: this.conf.teams ? this.smallerTeam() : null,
      ...this.fresh(),
    };
    this.players.set(p.id, p);
    return { player: p };
  }

  fresh() {
    return { health: this.conf.health, alive: true, tags: 0, outs: 0, respawnAt: 0, shieldUntil: 0, shots: {}, guard: { up: false, energy: 0 } };
  }
  wearing(colour) { return [...this.players.values()].find((p) => p.colour === colour); }
  teamOf(t) { return [...this.players.values()].filter((p) => p.team === t); }
  smallerTeam() { return this.teamOf('sun').length <= this.teamOf('moon').length ? 'sun' : 'moon'; }

  leave(id) {
    const p = this.players.get(id);
    if (!p) return;
    if (this.phase === 'live' || this.phase === 'countdown') p.online = false; // keep the seat for a rejoin
    else this.players.delete(id);
  }
  remove(id) { this.players.delete(id); }

  setColour(id, colour) {
    const p = this.players.get(id);
    if (!p || this.phase !== 'lobby' || !COLOURS[colour] || this.wearing(colour)) return false;
    p.colour = colour;
    return true;
  }
  setTeam(id, team) {
    const p = this.players.get(id);
    if (!p || !this.conf.teams || this.phase !== 'lobby' || !['sun', 'moon'].includes(team)) return false;
    if (p.team !== team && this.teamOf(team).length >= this.conf.perTeam) return false;
    p.team = team;
    return true;
  }

  /** The hand shield, as reported by the player's own phone. */
  setGuard(id, up, energy) {
    const p = this.players.get(id);
    if (p) p.guard = { up: up === true, energy: Math.min(1, Math.max(0, Number(energy) || 0)) };
  }

  /** null when the match can start, else why not. */
  blocker() {
    if (this.phase !== 'lobby') return 'match_running';
    if (this.players.size < 2) return 'need_players';
    if (this.conf.teams && (!this.teamOf('sun').length || !this.teamOf('moon').length)) return 'need_both_teams';
    return null;
  }
  start() {
    const why = this.blocker();
    if (why) return why;
    for (const p of this.players.values()) Object.assign(p, this.fresh());
    this.result = null;
    this.phase = 'countdown';
    this.liveAt = this.now() + this.conf.countdownMs;
    return null;
  }
  backToLobby() {
    if (this.phase !== 'ended') return;
    this.phase = 'lobby';
    for (const p of [...this.players.values()]) if (!p.online) this.players.delete(p.id);
  }

  /** A phone says its shot landed on `target`. The host decides. Returns why it was refused, or null. */
  claim(shooterId, { weapon, target, aimed } = {}) {
    const now = this.now(), s = this.players.get(shooterId), t = this.players.get(target);
    if (this.phase !== 'live') return 'not_live';
    if (!s || !s.alive) return 'shooter_out';
    if (!Object.hasOwn(FALLBACK, weapon)) return 'bad_weapon';
    const w = { ...FALLBACK[weapon], ...this.getWeapon?.(weapon) };
    const gap = 1000 / (w.rate || FALLBACK[weapon].rate) / (weapon === 'pulse' && aimed ? 0.7 : 1);
    // Shots are paced with a small credit, so network jitter does not eat honest shots.
    const next = s.shots[weapon] ?? 0;
    if (now < next - 250) return 'too_fast';
    s.shots[weapon] = Math.max(now, next) + gap;
    if (!t || t === s || !t.online) return 'no_target';
    if (this.conf.teams && t.team === s.team) return 'friendly';
    if (!t.alive) return 'target_out';
    if (now < t.shieldUntil) return 'shielded';
    if (weapon === 'flash') {
      this.emit({ type: 'blinded', id: t.id, by: s.id, ms: this.conf.blindMs });
      return null;
    }
    const raw = Math.round((Number(w.damage) || 0) * (weapon === 'pulse' && aimed ? 1.5 : 1));
    const blocked = t.guard.up ? Math.min(raw, Math.round(t.guard.energy * this.conf.guardDamage)) : 0;
    t.guard.energy = Math.max(0, t.guard.energy - blocked / this.conf.guardDamage);
    const damage = Math.min(t.health, raw - blocked);
    t.health -= damage;
    this.emit({ type: 'damaged', id: t.id, by: s.id, weapon, raw, blocked, damage, health: t.health });
    if (t.health <= 0) {
      Object.assign(t, { alive: false, health: 0, respawnAt: now + this.conf.respawnMs });
      t.outs++;
      s.tags++;
      this.emit({ type: 'eliminated', id: t.id, by: s.id, weapon, respawnMs: this.conf.respawnMs });
      if (this.scoreOf(s) >= this.conf.scoreLimit) this.finish('score');
    }
    return null;
  }

  scoreOf(p) { return this.conf.teams ? this.teamScore(p.team) : p.tags; }
  teamScore(team) { return this.teamOf(team).reduce((n, p) => n + p.tags, 0); }

  /** Call a few times a second. Returns true when something changed. */
  tick() {
    const now = this.now();
    let changed = false;
    for (const p of [...this.players.values()]) if (p.online && now - p.seen > this.conf.silentMs) {
      this.leave(p.id);
      changed = true;
    }
    if (this.phase === 'countdown' && now >= this.liveAt) {
      this.phase = 'live';
      this.endsAt = now + this.conf.seconds * 1000;
      this.emit({ type: 'matchStart' });
      changed = true;
    }
    if (this.phase !== 'live') return changed;
    for (const p of this.players.values()) if (!p.alive && now >= p.respawnAt) {
      Object.assign(p, { alive: true, health: this.conf.health, shieldUntil: now + this.conf.shieldMs });
      this.emit({ type: 'respawn', id: p.id, shieldMs: this.conf.shieldMs });
      changed = true;
    }
    const here = [...this.players.values()].filter((p) => p.online);
    const sides = new Set(here.map((p) => (this.conf.teams ? p.team : p.id)));
    if (sides.size < 2) {
      // Give a dropped phone time to come back before calling it.
      this.aloneSince ??= now;
      if (now - this.aloneSince > 15000) { this.finish('opponents_left'); changed = true; }
    } else this.aloneSince = undefined;
    if (this.phase === 'live' && now >= this.endsAt) { this.finish('time'); changed = true; }
    return changed;
  }

  finish(reason) {
    const sides = this.conf.teams
      ? ['sun', 'moon'].map((t) => ({ id: t, score: this.teamScore(t), here: this.teamOf(t).some((p) => p.online) }))
      : [...this.players.values()].map((p) => ({ id: p.id, score: p.tags, here: p.online }));
    const pool = reason === 'opponents_left' ? sides.filter((s) => s.here) : sides;
    const top = Math.max(...pool.map((s) => s.score));
    this.phase = 'ended';
    this.result = { reason, winners: pool.filter((s) => s.score === top).map((s) => s.id) }; // several = draw
    this.emit({ type: 'matchEnd', ...this.result });
  }

  /** What every phone sees. Times are durations because phone clocks disagree. */
  view() {
    const now = this.now(), left = (t) => Math.max(0, (t || 0) - now);
    return {
      mode: this.mode, phase: this.phase, blocker: this.blocker(), result: this.result,
      scoreLimit: this.conf.scoreLimit, maxPlayers: this.conf.maxPlayers,
      msLeft: this.phase === 'live' ? left(this.endsAt) : this.phase === 'countdown' ? left(this.liveAt) : 0,
      teams: this.conf.teams ? { sun: this.teamScore('sun'), moon: this.teamScore('moon') } : null,
      players: [...this.players.values()].map((p) => ({
        id: p.id, name: p.name, colour: p.colour, team: p.team, online: p.online, health: p.health, alive: p.alive,
        tags: p.tags, outs: p.outs, respawnMs: p.alive ? 0 : left(p.respawnAt), shieldMs: left(p.shieldUntil), guardUp: p.guard.up,
      })),
    };
  }
}
