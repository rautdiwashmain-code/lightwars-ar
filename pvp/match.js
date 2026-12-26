// Match rules. Runs only on the host's phone, which referees every hit. No DOM, no network.
import { COLOURS } from './vision.js?v=53';
import { Field } from './cover.js?v=53';
import { EXTRA_MODES, makeTwist } from './modes.js?v=53';
import { Rounds, ROUNDS } from './rounds.js?v=53';
import { Meds, MED } from './med.js?v=53';
import { Loot } from './loot.js?v=53';
import { Summons } from './summons.js?v=53';

export const MODES = {
  ffa: { name: 'Free For All', maxPlayers: 4, teams: false, scoreLimit: 10, seconds: 300 },
  teams: { name: 'Teams', maxPlayers: 6, perTeam: 3, teams: true, scoreLimit: 20, seconds: 480 },
  rounds: { name: 'Rounds', maxPlayers: 6, perTeam: 3, teams: true, rounds: true, scoreLimit: ROUNDS.firstTo, seconds: 0 },
  ...EXTRA_MODES,
};
export const RULES = { health: 100, countdownMs: 5000, respawnMs: 5000, shieldMs: 2500, blindMs: 2000, silentMs: 8000, goneMs: 8000, guardDamage: 60, rushEveryMs: 12000, raiseGraceMs: 250, healMax: 35, healEveryMs: 15000, markMs: 6000, markEveryMs: 700 };
const FALLBACK = {
  deagle: { damage: 34, rate: 2.2 }, ar15: { damage: 11, rate: 9 }, ak47: { damage: 15, rate: 7 }, scar: { damage: 19, rate: 6 },
  pulse: { damage: 10, rate: 6.5 }, mg: { damage: 5, rate: 14 }, scatter: { damage: 40, rate: 1.4 }, rail: { damage: 60, rate: 0.8 }, khukuri: { damage: 50, rate: 1.6 }, rocket: { damage: 130, rate: 1 },
  grenade: { damage: 60, rate: 1 }, flash: { damage: 0, rate: 1 },
};
export const weaponIds = Object.keys(FALLBACK);
const COLOUR_NAMES = Object.keys(COLOURS);
/** Guns that keep firing while the button is held. Their rounds arrive in small bundles. */
export const AUTOMATIC = ['mg', 'ar15', 'ak47', 'scar'];
const MAX_STAINS = 6;
const FUSED = ['grenade', 'flash'], MAX_FUSE = 3000; // milliseconds

/** Where on the body a hit landed. u: sideways from the middle, v: down from the top, both as shares of body height. */
/** The raised hand shield covers shoulders to mid thigh. A hit with no known spot (a mine, the boss, a splash) counts as covered. */
const behindShield = (at) => !at || (at.v >= 0.15 && at.v <= 0.65 && Math.abs(at.u - 0.03) <= 0.2);
function cleanSpot(spot) {
  const [u, v] = Array.isArray(spot) ? spot.map(Number) : [];
  if (!Number.isFinite(u) || !Number.isFinite(v)) return null;
  const s = { u: Math.max(-0.2, Math.min(0.2, u)), v: Math.max(0.03, Math.min(0.97, v)) };
  // No left or right: the camera cannot tell whether it sees someone's front or back.
  s.part = s.v < 0.15 ? 'head' : s.v > 0.55 ? 'leg' : Math.abs(s.u) > 0.12 ? 'arm' : s.v < 0.4 ? 'chest' : 'stomach';
  return s;
}
/** What each barrel or trigger part does to damage or fire rate. */
const PART = [1, 1.04, 1.08, 1.12];
/** Health is shown out of 500, so a part may add fifths of a point. */
const HEAL = { untilMs: 120000, waitMs: 1200, perSecond: 11, top: 70 };
const fifth = (n, up) => up ? Math.round(n * 5) / 5 : Math.round(n);
/** How a player's fighter looks: a few plain words. The page knows which ones exist and falls back for the rest. */
const LOOK = ['skin', 'hair', 'hairColor', 'beard', 'shirt', 'gun', 'parts'];
function cleanLook(look) {
  const out = {};
  for (const k of LOOK) if (typeof look?.[k] === 'string' && /^[a-zA-Z0-9]{1,12}$/.test(look[k])) out[k] = look[k];
  return Object.keys(out).length ? out : null;
}
const cleanName = (s) => String(s ?? '').replace(/[\p{C}<>]/gu, '').trim().slice(0, 14) || 'Player';

export class Match {
  /** emit(event) goes to every player. now() is a millisecond clock. */
  constructor({ mode = 'ffa', getWeapon, emit = () => {}, now = Date.now, rules = {} } = {}) {
    if (!MODES[mode]) throw new Error('unknown mode: ' + mode);
    Object.assign(this, { emit, now, getWeapon, rules });
    this.players = new Map();
    this.wanted = rules.extras || null; // the host's switches, read again at every start
    this.extras = this.wanted && { ...this.wanted };
    this.setUp(mode);
    this.thrown = []; // bombs in the air
    this.phase = 'lobby';
    this.nextId = 1;
    this.result = null;
  }

  setUp(mode) {
    Object.assign(this, { mode, conf: { ...RULES, ...MODES[mode], ...this.rules } });
    this.cover = new Field(this); // walls and landmines
    this.twist = makeTwist(this); // Gun Game, Zombie Night, Boss Fight
    this.meds = new Meds(this);
    this.summons = new Summons(this); // guards called by players
    this.loot = this.conf.rounds || this.conf.twist === 'gungame' ? null : new Loot(this);
    this.rounds = this.conf.rounds ? new Rounds(this) : null; // shop, ammo and rounds
  }

  /** The host may pick another mode while everyone waits in the room. */
  setMode(mode) {
    if (!MODES[mode] || this.phase !== 'lobby' || this.players.size > MODES[mode].maxPlayers) return false;
    if (mode === this.mode) return true;
    this.setUp(mode);
    const all = [...this.players.values()];
    for (const p of all) p.team = null;
    for (const p of all) Object.assign(p, this.fresh(), { team: this.conf.teams ? this.smallerTeam() : null });
    return true;
  }

  /** Is this extra on? The modes beyond Free For All and Teams are built on the extras and always have them. */
  on(extra) { return !this.extras || !['ffa', 'teams'].includes(this.mode) || !!this.extras[extra]; }
  /** One life each, as in the original: only when the host's switches say so. */
  get oneLife() { return !this.on('respawn'); }
  get firstMeds() { return this.on('meds') ? MED.start : 0; }

  /** Returns {player} or {error}. `key` is private to one phone and lets it rejoin after a dropout. */
  join(key, name) {
    for (const p of this.players.values()) if (p.key === key) {
      this.back(p);
      return { player: p, rejoined: true };
    }
    if (this.phase !== 'lobby') return { error: this.phase === 'ended' ? 'match_over' : 'match_running' };
    if (this.players.size >= this.conf.maxPlayers) return { error: 'room_full' };
    const p = {
      id: 'p' + this.nextId++, key, name: cleanName(name), online: true, seen: this.now(),
      colour: COLOUR_NAMES.find((c) => !this.wearing(c)), team: this.conf.teams ? this.smallerTeam() : null,
      ...this.fresh(),
    };
    this.players.set(p.id, p);
    return { player: p };
  }

  back(p) { Object.assign(p, { online: true, quit: false, goneAt: undefined, seen: this.now() }); }

  fresh() {
    return { health: this.conf.health, alive: true, tags: 0, outs: 0, respawnAt: 0, shieldUntil: 0, shots: {}, healAt: 0, healEnd: 0, meds: this.firstMeds, stains: [], guard: { up: false, energy: 0, since: 0 } };
  }
  wearing(colour) { return [...this.players.values()].find((p) => p.colour === colour); }
  teamOf(t) { return [...this.players.values()].filter((p) => p.team === t); }
  smallerTeam() { return this.teamOf('sun').length <= this.teamOf('moon').length ? 'sun' : 'moon'; }

  /** `quit`: they chose to go, so nobody waits for them to come back. */
  leave(id, quit = false) {
    const p = this.players.get(id);
    if (!p) return;
    if (this.phase !== 'lobby') { Object.assign(p, { online: false, quit, goneAt: this.now() }); this.cover.leave(id); this.meds.stop(id); } // keep the seat for a rejoin, and the name for the results
    else this.players.delete(id);
  }
  remove(id) { this.players.delete(id); }

  setColour(id, colour) {
    const p = this.players.get(id);
    if (!p || this.phase !== 'lobby' || !COLOURS[colour] || this.wearing(colour)) return false;
    p.colour = colour;
    return true;
  }
  setLook(id, look) {
    const p = this.players.get(id);
    if (p) p.look = cleanLook(look);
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
    if (!p) return;
    const since = p.guard.up ? p.guard.since : this.now();
    p.guard = { up: up === true, energy: Math.min(1, Math.max(0, Number(energy) || 0)), since };
  }

  /** A health crate. One per interval, and one may be saved up, because players reach crates at uneven times. */
  heal(id, amount) {
    const p = this.players.get(id), now = this.now(), every = this.conf.healEveryMs;
    if (this.rounds || this.phase !== 'live' || !p?.alive || !(amount > 0) || p.health >= this.conf.health) return false;
    if (now < p.healAt - every) return false;
    p.healAt = Math.max(now, p.healAt) + every;
    const gained = Math.min(this.conf.health - p.health, this.conf.healMax, Math.round(amount));
    p.health += gained;
    this.emit({ type: 'healed', id, amount: gained, health: p.health });
    return true;
  }

  /** `id` is charging, reported by their own phone or by an opponent who sees them coming. One war cry at a time. */
  rush(id, reporter = id) {
    const p = this.players.get(id), r = this.players.get(reporter), now = this.now();
    if (!r?.alive || (p && p !== r && ((this.conf.teams && p.team === r.team) || this.twist?.friends(r, p)))) return false;
    if (this.phase !== 'live' || !p?.alive || now < (this.nextRush ?? 0)) return false;
    this.nextRush = now + this.conf.rushEveryMs;
    this.emit({ type: 'rush', id });
    return true;
  }

  /**
   * `by` points out an opponent. Their own team sees it for a few seconds, or until the opponent is out.
   * `size` and `yaw` say how big and in which direction the opponent looked from the phone that marked them.
   */
  mark(by, id, { size, yaw, north } = {}) {
    const s = this.players.get(by), t = this.players.get(id), now = this.now();
    if (this.phase !== 'live' || !s?.alive) return 'not_live';
    if (!t?.alive || !t.online || t === s) return 'no_target';
    if ((this.conf.teams && t.team === s.team) || this.twist?.friends(s, t)) return 'friendly';
    if (now < (s.markAt ?? 0)) return 'too_fast';
    s.markAt = now + this.conf.markEveryMs;
    const from = north === true && Number.isFinite(yaw) && Number.isFinite(size) ? { yaw, size } : null;
    this.emit({ type: 'marked', id, by, team: s.team, ms: this.conf.markMs, from });
    return null;
  }

  /** null when the match can start, else why not. */
  blocker() {
    if (this.phase !== 'lobby') return 'match_running';
    if (this.players.size < (this.conf.min ?? 2)) return 'need_players';
    if (this.conf.teams && (!this.teamOf('sun').length || !this.teamOf('moon').length)) return 'need_both_teams';
    return null;
  }
  start() {
    const why = this.blocker();
    if (why) return why;
    if (this.wanted) this.extras = { ...this.wanted };
    for (const p of this.players.values()) Object.assign(p, this.fresh());
    this.cover.reset();
    this.result = null;
    this.nextRush = 0;
    this.phase = 'countdown';
    this.thrown = [];
    this.summons.reset();
    this.liveAt = this.now() + this.conf.countdownMs;
    this.twist?.open();
    this.rounds?.open();
    return null;
  }
  backToLobby() {
    if (this.phase !== 'ended') return;
    this.phase = 'lobby';
    for (const p of [...this.players.values()]) if (!p.online) this.players.delete(p.id);
  }

  /** A phone says its shot landed on `target`; `count` bundles rounds of an automatic gun. The host decides. Returns why it was refused, or null. */
  claim(shooterId, { weapon, target, aimed, count = 1, yaw, north, spot, delay } = {}) {
    const now = this.now(), s = this.players.get(shooterId), t = this.players.get(target);
    if (this.phase !== 'live') return 'not_live';
    if (!s || !s.alive) return 'shooter_out';
    if (!Object.hasOwn(FALLBACK, weapon)) return 'bad_weapon';
    // Shots fired just before the shield went up may still be on their way.
    if (s.guard.up && now - s.guard.since > this.conf.raiseGraceMs) return 'shield_up';
    const barred = this.twist?.refuse(s, weapon);
    if (barred) return barred;
    const dry = this.rounds?.refuse(s.id, weapon);
    if (dry) return dry;
    const w = this.boost(s, weapon, { ...FALLBACK[weapon], ...this.getWeapon?.(weapon) });
    const gap = 1000 / (w.rate || FALLBACK[weapon].rate) / (weapon === 'pulse' && aimed ? 0.7 : 1);
    // Shots are paced with a small credit, so network jitter does not eat honest shots.
    // Fast weapons get more, because a late packet holds up more rounds. The long-run rate stays the same.
    const credit = AUTOMATIC.includes(weapon) ? 600 : 250;
    const asked = AUTOMATIC.includes(weapon) && Number.isInteger(count) ? Math.min(8, Math.max(1, count)) : 1;
    let hits = 0;
    while (hits < asked && now >= (s.shots[weapon] ?? 0) - credit) {
      s.shots[weapon] = Math.max(now, s.shots[weapon] ?? 0) + gap;
      hits++;
    }
    if (!hits) return 'too_fast';
    if (this.rounds) hits = this.rounds.take(s.id, weapon, hits);
    const raw = fifth((Number(w.damage) || 0) * (weapon === 'pulse' && aimed ? 1.5 : 1), w.up) * hits;
    const hit = { s, target, weapon, raw, hits, yaw, north, spot };
    if (!FUSED.includes(weapon) || !(delay > 0)) return this.strike(hit);
    // A thrown bomb is paced and paid for now. Who it hits is settled when it goes off.
    const foul = target === this.twist?.id || String(target).startsWith('g:') ? null : this.foul(s, t);
    if (foul) return foul;
    this.thrown.push({ ...hit, at: now + Math.min(MAX_FUSE, delay) });
    return null;
  }

  /** Barrel and trigger parts of the player's own gun, when the host allows them. `look.parts` is two digits, 0 to 3. */
  boost(s, weapon, w) {
    if (this.rounds || this.twist || !this.extras?.upgrades || s.look?.gun !== weapon || !/^[0-3]{2}$/.test(s.look.parts || '')) return w;
    const [barrel, trigger] = s.look.parts;
    return { ...w, damage: w.damage * PART[barrel], rate: w.rate * PART[trigger], up: true };
  }

  /** Why s may never hit t, or null. */
  foul(s, t) {
    if (!t || t === s || !t.online) return 'no_target';
    if (this.conf.teams && t.team === s.team) return 'friendly';
    return this.twist?.friends(s, t) ? 'friendly' : null;
  }

  /** The bombs whose time has come. Returns true when one went off. */
  land() {
    if (this.phase !== 'live') { this.thrown = []; return false; }
    const now = this.now(), due = this.thrown.filter((b) => now >= b.at);
    this.thrown = this.thrown.filter((b) => now < b.at);
    for (const b of due) if (this.phase === 'live') this.strike(b);
    return due.length > 0;
  }

  /** The hit happens now. Returns why it does not count, or null. */
  strike({ s, target, weapon, raw, hits, yaw, north, spot }) {
    const t = this.players.get(target);
    if (this.twist?.struck && target === this.twist.id) return this.twist.struck(s, weapon, raw);
    if (String(target).startsWith('g:')) return this.summons.struck(s, target.slice(2), weapon, raw);
    const foul = this.foul(s, t);
    if (foul) return foul;
    if (!t.alive) return 'target_out';
    if (this.now() < t.shieldUntil) return 'shielded';
    if (weapon === 'flash') {
      this.emit({ type: 'blinded', id: t.id, by: s.id, ms: this.conf.blindMs });
      return null;
    }
    if (this.cover.stops(s.id, t.id, weapon, raw, { yaw, north })) return null;
    this.harm(s, t, weapon, raw, hits, spot);
    return null;
  }

  /** `raw` damage reaches t from s: hand shield first, then health. */
  harm(s, t, weapon, raw, hits = 1, spot = null) {
    const now = this.now();
    const mark = cleanSpot(spot);
    const blocked = t.guard.up && behindShield(mark) ? Math.min(raw, Math.round(t.guard.energy * this.conf.guardDamage)) : 0;
    t.guard.energy = Math.max(0, t.guard.energy - blocked / this.conf.guardDamage);
    const vest = this.rounds?.wear(t.id, raw - blocked) || 0;
    const kept = this.summons.soak(t.id, raw - blocked - vest, s.id); // a guard standing in front takes its part
    const damage = Math.min(t.health, raw - blocked - vest - kept);
    if (this.players.has(s.id)) this.summons.provoked(t.id, s.id);
    t.hurtAt = now;
    t.health = Math.round((t.health - damage) * 5) / 5;
    if (mark && damage > 0) {
      this.stainCount = (this.stainCount || 0) + 1;
      t.stains = [...t.stains, { n: this.stainCount, weapon, u: mark.u, v: mark.v }].slice(-MAX_STAINS);
    }
    this.emit({ type: 'damaged', id: t.id, by: s.id, weapon, hits, raw, blocked, vest, damage, health: t.health, spot: mark });
    if (t.health <= 0) {
      Object.assign(t, { alive: false, health: 0, respawnAt: now + this.conf.respawnMs });
      t.outs++;
      s.tags++;
      this.cover.leave(t.id);
      this.meds.stop(t.id);
      this.emit({ type: 'eliminated', id: t.id, by: s.id, weapon, respawnMs: this.rounds || this.oneLife ? 0 : this.conf.respawnMs });
      if (this.rounds) this.rounds.tagged(s, t);
      else if (this.twist) this.twist.tagged(s, t, weapon);
      else if (this.oneLife) this.lastOne();
      else if (this.scoreOf(s) >= this.conf.scoreLimit) this.finish('score');
    }
  }

  /** With one life, a phone that is gone for good cannot win or keep the others waiting. */
  dropOut(now) {
    let any = false;
    for (const p of this.players.values()) if (!p.online && p.alive && (p.quit || now - (p.goneAt ?? now) > this.conf.goneMs)) {
      Object.assign(p, { alive: false, health: 0, respawnAt: now });
      any = true;
    }
    if (any) this.lastOne();
    return any;
  }

  /** Ends the match when only one player, or one team, is still standing. */
  lastOne() {
    const up = [...this.players.values()].filter((p) => p.alive);
    if (new Set(up.map((p) => (this.conf.teams ? p.team : p.id))).size < 2) this.finish('last');
  }

  /** For the first two minutes, health comes back by itself after a pause without a hit, but never past 70%. */
  recover(now) {
    const dt = Math.min(500, now - (this.healedAt ?? now)) / 1000, spent = this.conf.seconds * 1000 - (this.endsAt - now);
    this.healedAt = now;
    if (spent >= HEAL.untilMs) {
      if (!this.sudden) { this.sudden = true; this.emit({ type: 'suddenDeath' }); return true; }
      return false;
    }
    let changed = false;
    for (const p of this.players.values()) if (p.alive && p.health < HEAL.top && now - (p.hurtAt || 0) > HEAL.waitMs) {
      p.health = Math.min(HEAL.top, Math.round((p.health + HEAL.perSecond * dt) * 100) / 100);
      changed = true;
    }
    return changed;
  }

  scoreOf(p) { return this.conf.teams ? this.teamScore(p.team) : p.tags; }
  teamScore(team) { return this.rounds ? this.rounds.wins[team] : this.teamOf(team).reduce((n, p) => n + p.tags, 0); }

  /** Call a few times a second. Returns true when something changed. */
  tick() {
    const now = this.now();
    let changed = false;
    for (const p of [...this.players.values()]) if (p.online && now - p.seen > this.conf.silentMs) {
      this.leave(p.id);
      changed = true;
    }
    if (this.land()) changed = true;
    if (this.rounds?.tick()) changed = true;
    if (this.phase === 'countdown' && now >= this.liveAt) {
      this.phase = 'live';
      this.endsAt = now + this.conf.seconds * 1000;
      this.sudden = false; this.healedAt = undefined;
      if (this.rounds) this.rounds.begin();
      else this.emit({ type: 'matchStart' });
      if (this.on('crates')) this.loot?.begin();
      this.summons.begin();
      changed = true;
    }
    if (this.phase !== 'live') { if (this.phase === 'countdown' && this.summons.up.size) { this.summons.rest(); changed = true; } return changed; }
    if (this.twist?.tick()) changed = true;
    if (this.phase !== 'live') return changed;
    if (this.cover.tick()) changed = true;
    if (this.meds.tick()) changed = true;
    if (this.summons.tick()) changed = true;
    if (this.on('crates') && this.loot?.tick()) changed = true;
    if (this.oneLife && !this.rounds && !this.twist && this.dropOut(now)) changed = true;
    if (this.phase !== 'live') return changed;
    if (this.oneLife && this.recover(now)) changed = true;
    if (!this.oneLife) for (const p of this.players.values()) if (!this.rounds && !p.alive && now >= p.respawnAt) {
      Object.assign(p, { alive: true, health: this.conf.health, meds: Math.max(p.meds, this.firstMeds), stains: [], shieldUntil: now + this.conf.shieldMs });
      this.emit({ type: 'respawn', id: p.id, shieldMs: this.conf.shieldMs });
      changed = true;
    }
    const here = [...this.players.values()].filter((p) => p.online);
    const sides = new Set(here.map((p) => (this.conf.teams ? p.team : p.id)));
    if (sides.size < 2 && !this.conf.coop && this.conf.twist !== 'zombie') {
      // Give a dropped phone time to come back before calling it.
      this.aloneSince ??= now;
      const gone = [...this.players.values()].filter((p) => !p.online);
      if (now - this.aloneSince > (gone.every((p) => p.quit) ? 1500 : 15000)) { this.finish('opponents_left'); changed = true; }
    } else this.aloneSince = undefined;
    if (!this.rounds && this.phase === 'live' && now >= this.endsAt) { this.finish('time'); changed = true; }
    return changed;
  }

  finish(reason) {
    const last = reason === 'last', timed = reason === 'time' && this.oneLife && !this.rounds && !this.twist, up = (list) => list.some((p) => p.alive); // out of a one-life match means out of the running
    const sides = this.conf.teams
      ? ['sun', 'moon'].map((t) => ({ id: t, score: last ? +up(this.teamOf(t)) : timed && !up(this.teamOf(t)) ? -1 : this.teamScore(t), here: this.teamOf(t).some((p) => p.online) }))
      : [...this.players.values()].map((p) => ({ id: p.id, score: last ? +p.alive : timed && !p.alive ? -1 : this.twist?.score(p) ?? p.tags, here: p.online }));
    const pool = reason === 'opponents_left' ? sides.filter((s) => s.here) : sides;
    const top = Math.max(...pool.map((s) => s.score));
    this.phase = 'ended';
    this.result = { reason, winners: this.twist?.winners() ?? pool.filter((s) => s.score === top).map((s) => s.id) }; // several = draw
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
      round: this.rounds?.view() ?? null, rules: { loot: !this.rounds, extras: this.phase === 'countdown' || this.phase === 'live' ? this.extras : this.wanted }, loot: this.on('crates') ? this.loot?.view() ?? null : null,
      twist: this.twist?.view() ?? null,
      players: [...this.players.values()].map((p) => ({
        id: p.id, name: p.name, look: p.look ?? null, colour: p.colour, team: p.team, online: p.online, health: p.health, alive: p.alive,
        tags: p.tags, outs: p.outs, respawnMs: p.alive || this.rounds ? 0 : left(p.respawnAt), shieldMs: left(p.shieldUntil), guardUp: p.guard.up, guardEnergy: p.guard.energy, stains: p.stains, ...this.cover.stateOf(p.id), ...this.summons.stateOf(p.id), rank: p.rank ?? null, ...this.twist?.stateOf(p.id), ...this.meds.stateOf(p), ...this.rounds?.stateOf(p.id),
      })),
    };
  }
}
