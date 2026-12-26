// Cover walls and landmines in friend matches. Runs only on the host's phone. No DOM, no network.
//
// No phone knows where anyone stands, only which way it points and who it sees. So:
// - A wall belongs to a direction from the players behind it. It ends when they walk away.
// - When two phones see each other at about the same moment they point in opposite directions. That gives
//   the turn between their two headings. Before that, the compass stands in for it.
// - "Near" means a person fills the camera picture, which happens inside about 3 metres.

export const COVER = {
  walls: 0, mines: 2,          // per player, per match. Walls are switched off: 4 brings them back
  wallHp: 200, wallMs: 30000,
  width: 1.3, away: 1.2, nearest: 1, farthest: 4, // metres. How far off it stands is up to the player
  riseMs: 350,                 // chest high after this long; until then shots pass
  leanOut: 0.8,                // metres a player's eye moves at a full lean, enough to clear the wall's edge
  standing: 3,                 // per player at one time. One more and the oldest comes down
  slack: 0.12, compassSlack: 0.35, // extra for shots coming in, because headings are not exact
  near: 0.85,                  // person's height as a share of the picture's short side
  mineDamage: 90, mineArmMs: 2000, mineHalf: 0.7,
  freshMs: 1000, pairMs: 800, gapMs: 700,
};
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const near = (a, b, half) => Math.abs(wrap(a - b)) < half;
const okYaw = (y) => typeof y === 'number' && Number.isFinite(y);

/** Radians either side of a wall's middle that it covers. */
const half = (w) => Math.atan(COVER.width / 2 / w.away);

export class Field {
  /** m is the Match. It provides players, conf, phase, now(), emit() and harm(). */
  constructor(m) { this.m = m; this.reset(); }

  reset() {
    this.walls = []; this.mines = []; this.turn = new Map(); this.sight = new Map(); this.nextId = 1; this.kit = new Map(); this.leans = new Map();
  }
  left(id) {
    if (!this.kit.has(id)) this.kit.set(id, { walls: COVER.walls, mines: COVER.mines, at: 0 });
    return this.kit.get(id);
  }
  ready(id) {
    const p = this.m.players.get(id);
    return this.m.phase === 'live' && p?.alive ? null : 'not_live';
  }

  // ---- directions ----

  /** Player a has b under the crosshair. size: b's height as a share of the picture's short side. */
  see(a, b, { yaw, north, size } = {}) {
    const A = this.m.players.get(a), B = this.m.players.get(b), now = this.m.now();
    if (!A?.alive || !B?.alive || a === b) return;
    const mine = { yaw: okYaw(yaw) ? wrap(yaw) : null, north: !!north, size: Number(size) || 0, at: now };
    this.sight.set(a + '>' + b, mine);
    const back = this.sight.get(b + '>' + a);
    if (back && now - back.at < COVER.pairMs && mine.yaw !== null && back.yaw !== null) {
      const t = wrap(back.yaw + Math.PI - mine.yaw);
      this.turn.set(a + '>' + b, t);
      this.turn.set(b + '>' + a, -t);
    }
    if (mine.size >= COVER.near) this.stepOnMines(a, b, mine);
  }

  /** What to add to a's heading to get b's heading for the same direction. null when unknown. */
  between(a, b, bothNorth) {
    const t = this.turn.get(a + '>' + b);
    if (t !== undefined) return { turn: t, sure: true };
    return bothNorth ? { turn: 0, sure: false } : null;
  }
  isNorth(id) { return [...this.sight].some(([k, s]) => k.startsWith(id + '>') && s.north) || !!this.left(id).north; }

  /** Direction from t back to shooter s, in t's own heading. */
  towards(s, t, yaw, north) {
    if (!okYaw(yaw)) return null;
    const b = this.between(s, t, !!north && this.isNorth(t));
    return b && { yaw: wrap(yaw + Math.PI + b.turn), sure: b.sure };
  }

  // ---- walls ----

  place(id, { yaw, north, away } = {}) {
    const why = this.ready(id);
    if (why) return why;
    if (!okYaw(yaw)) return 'no_heading';
    const k = this.left(id), now = this.m.now();
    if (k.walls < 1) return 'no_walls';
    if (now - k.at < COVER.gapMs) return 'too_fast';
    if (this.walls.some((w) => w.behind.has(id) && near(w.behind.get(id), yaw, half(w)))) return 'wall_there';
    const mine = this.walls.filter((w) => w.owner === id);
    if (mine.length >= COVER.standing) this.fall(mine[0], 'oldest');
    k.walls--; k.at = now; k.north = !!north;
    const w = { n: this.nextId++, owner: id, hp: COVER.wallHp, at: now,
      away: Number.isFinite(away) ? Math.min(COVER.farthest, Math.max(COVER.nearest, away)) : COVER.away,
      until: now + COVER.wallMs, behind: new Map([[id, wrap(yaw)]]) };
    this.walls.push(w);
    this.m.emit({ type: 'wall', id, n: w.n });
    return null;
  }

  /** Step in behind a wall that anyone placed: stand close to a player who is behind it and point at them. */
  join(id, otherId, { yaw, north } = {}) {
    const why = this.ready(id);
    if (why) return why;
    const w = this.walls.filter((x) => x.behind.has(otherId) && !x.behind.has(id)).at(-1);
    if (!w) return 'no_wall_here';
    const now = this.m.now(), seen = [this.sight.get(id + '>' + otherId), this.sight.get(otherId + '>' + id)];
    if (!seen.some((s) => s && now - s.at < COVER.freshMs && s.size >= COVER.near)) return 'too_far';
    this.left(id).north = !!north;
    const b = this.between(otherId, id, !!north && this.isNorth(otherId));
    if (!b || !okYaw(yaw)) return 'no_heading';
    w.behind.set(id, wrap(w.behind.get(otherId) + b.turn));
    this.m.emit({ type: 'wallShared', id, by: otherId, n: w.n });
    return null;
  }

  /** The owner takes down the wall they face. The use is not given back. */
  drop(id, { yaw } = {}) {
    const w = this.walls.find((x) => x.owner === id && x.behind.has(id) && okYaw(yaw) && near(x.behind.get(id), yaw, half(x)));
    if (!w) return 'no_wall_here';
    this.fall(w, 'taken');
    return null;
  }

  fall(w, why, by = null) {
    this.walls = this.walls.filter((x) => x !== w);
    this.m.emit({ type: 'wallDown', id: w.owner, n: w.n, why, by });
  }

  /** The player walked away, was tagged or dropped out. Mines they had not used come back to them. */
  leave(id) {
    this.leans.delete(id);
    for (const w of [...this.walls]) if (w.behind.delete(id) && !w.behind.size) this.fall(w, 'left');
    const mine = this.mines.filter((x) => x.owner === id);
    if (mine.length) {
      this.mines = this.mines.filter((x) => x.owner !== id);
      this.left(id).mines += mine.length;
      this.m.emit({ type: 'minesBack', id, count: mine.length });
    }
  }

  /** Player id leans out past wall n. v: -1 left to 1 right, 0 is back in cover. */
  lean(id, { n, v } = {}) {
    if (!Number.isFinite(v) || !this.walls.some((w) => w.n === n && w.behind.has(id))) return;
    this.leans.set(id, { n, v: Math.max(-1, Math.min(1, v)) });
  }
  leanAt(id, w) { const l = this.leans.get(id); return l?.n === w.n ? l.v : 0; }

  /** Does w stand between id and direction yaw (in id's own heading)? Leaning right moves the wall to the player's left. */
  covers(w, id, yaw, slack = 0) {
    const v = this.leanAt(id, w), at = -v * COVER.leanOut, r = wrap(yaw - w.behind.get(id)), s = slack * (1 - Math.abs(v));
    return r > Math.atan((at - COVER.width / 2) / w.away) - s && r < Math.atan((at + COVER.width / 2) / w.away) + s;
  }

  /** The wall that covers t from s, or null. */
  wallFor(s, t, yaw, north, looks = false) {
    const theirs = this.walls.filter((w) => w.behind.has(t));
    if (!theirs.length) return null;
    const from = this.towards(s, t, yaw, north);
    if (!from) return null; // side unknown: the shot goes through, rather than a wall blocking the wrong side
    const slack = from.sure ? COVER.slack : COVER.compassSlack, now = this.m.now();
    const wall = theirs.find((w) => (looks ? near(w.behind.get(t), from.yaw, half(w) + slack) : now - w.at >= COVER.riseMs && this.covers(w, t, from.yaw, slack)));
    return wall ? { wall, off: wrap(wall.behind.get(t) - from.yaw) } : null;
  }

  /** Call for a shot that would hit. True when a wall took it instead. */
  stops(s, t, weapon, raw, { yaw, north } = {}) {
    if (weapon === 'flash') return false;
    if (weapon === 'grenade') { // goes over, but the blast still wears the wall down
      const w = this.wallFor(s, t, yaw, north)?.wall;
      if (w) this.wear(w, s, t, raw);
      return false;
    }
    const own = okYaw(yaw) && this.walls.find((w) => w.behind.has(s) && this.m.now() - w.at >= COVER.riseMs && this.covers(w, s, yaw));
    if (own) { this.m.emit({ type: 'wallHit', id: own.owner, by: s, n: own.n, target: t, own: true, hp: own.hp }); return true; }
    const hit = this.wallFor(s, t, yaw, north);
    if (!hit) return false;
    this.wear(hit.wall, s, t, raw);
    return true;
  }
  wear(w, s, t, raw) {
    w.hp = Math.max(0, w.hp - raw);
    this.m.emit({ type: 'wallHit', id: w.owner, by: s, n: w.n, target: t, own: false, hp: w.hp });
    if (!w.hp) this.fall(w, 'broken', s);
  }

  /** What viewer v should see in front of t: {hp 0..1, off} or null. */
  view(v, t) {
    const s = this.sight.get(v + '>' + t);
    const hit = s && this.m.now() - s.at < COVER.freshMs ? this.wallFor(v, t, s.yaw, s.north, true) : null;
    return hit && { hp: hit.wall.hp / COVER.wallHp, off: hit.off, away: hit.wall.away, age: this.m.now() - hit.wall.at, lean: this.leanAt(t, hit.wall) };
  }

  // ---- landmines ----

  lay(id, { yaw, north } = {}) {
    const why = this.ready(id);
    if (why) return why;
    if (!okYaw(yaw)) return 'no_heading';
    const k = this.left(id), now = this.m.now();
    if (k.mines < 1) return 'no_mines';
    if (now - k.at < COVER.gapMs) return 'too_fast';
    k.mines--; k.at = now; k.north = !!north;
    const mine = { n: this.nextId++, owner: id, yaw: wrap(yaw), armAt: now + COVER.mineArmMs };
    this.mines.push(mine);
    this.m.emit({ type: 'mine', id, n: mine.n });
    return null;
  }

  /** a sees b close up. Either of them may be walking into the other's mine. */
  stepOnMines(a, b, sight) {
    const check = (owner, foe, dir) => {
      const O = this.m.players.get(owner), F = this.m.players.get(foe), now = this.m.now();
      if (dir === null || !O.alive || !F.alive || now < F.shieldUntil || (this.m.conf.teams && O.team === F.team) || this.m.twist?.friends(O, F)) return;
      const mine = this.mines.find((x) => x.owner === owner && now >= x.armAt && near(x.yaw, dir, COVER.mineHalf));
      if (!mine) return;
      this.mines = this.mines.filter((x) => x !== mine);
      this.m.emit({ type: 'mineBlast', id: foe, by: owner, n: mine.n });
      this.m.harm(O, F, 'mine', COVER.mineDamage);
    };
    check(a, b, sight.yaw);
    if (this.m.phase === 'live') check(b, a, this.towards(a, b, sight.yaw, sight.north)?.yaw ?? null);
  }

  /** Call a few times a second. Returns true when something changed. */
  tick() {
    const now = this.m.now(), old = this.walls.filter((w) => now >= w.until);
    for (const w of old) this.fall(w, 'time');
    return old.length > 0;
  }

  /** Fields to add to one player in the shared state. */
  stateOf(id) {
    const k = this.left(id), now = this.m.now();
    return {
      wallsLeft: k.walls, minesLeft: k.mines,
      walls: this.walls.filter((w) => w.behind.has(id)).map((w) => ({
        n: w.n, yaw: w.behind.get(id), away: w.away, hp: w.hp / COVER.wallHp, ms: Math.max(0, w.until - now), own: w.owner === id,
      })),
      mines: this.mines.filter((x) => x.owner === id).map((x) => ({ n: x.n, yaw: x.yaw, armed: now >= x.armAt })),
    };
  }
}
