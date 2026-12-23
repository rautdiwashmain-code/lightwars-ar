// Who may see whom on the mini-map. Runs only on the host's phone. No DOM, no network.
//
// Every phone sends its own position, if its player allowed it. The host passes on only what each viewer may see,
// as a distance from that viewer. Positions live in memory, and go when the player stops sharing or the match ends.
//
// A position belongs to a frame: 'gps', or the name of a shared room. Two phones compare only inside one frame.
// x is east and y is north. In 'gps' they are Web Mercator metres that wrap every 20 km, so the host cannot tell where on
// Earth anyone is. The viewer's phone turns them into real metres, because that needs its latitude.

export const RADAR = { shotMs: 3000, staleMs: 8000, loudEveryMs: 400, wrap: 20000, far: 1000, worst: 60 };
const num = (n) => typeof n === 'number' && Number.isFinite(n);
const near = (d) => d - RADAR.wrap * Math.round(d / RADAR.wrap); // the short way round
const round = (n) => Math.round(n * 10) / 10;

export class Radar {
  /** m is the Match. It provides players, conf, phase and now(). */
  constructor(m) { this.m = m; this.clear(); }
  clear() { this.at = new Map(); this.shown = new Map(); }

  /** A phone reports where it is. acc is the phone's own guess of its error in metres. */
  place(id, { x, y, acc, frame } = {}) {
    if (!['countdown', 'live'].includes(this.m.phase) || !this.m.players.has(id)) return false;
    if (!num(x) || !num(y) || Math.abs(x) > RADAR.wrap || Math.abs(y) > RADAR.wrap || !num(acc) || acc < 0 || acc > RADAR.worst) return false;
    if (typeof frame !== 'string' || !frame || frame.length > 40) return false;
    this.at.set(id, { x, y, acc, frame, ms: this.m.now() });
    return true;
  }
  /** The player stopped sharing. */
  forget(id) { this.at.delete(id); this.shown.delete(id); }

  /** The player fired a gun, so opponents see where they are for a moment. */
  loud(id) { if (this.m.players.get(id)?.alive) this.show(id, 'all', RADAR.shotMs, 'shot'); }
  /** `by` marked an enemy: `by` and their team see it for `ms`. */
  reveal(id, by, ms = RADAR.shotMs) {
    const p = this.m.players.get(by);
    if (p && this.m.players.get(id)?.alive) this.show(id, p.team || by, ms, 'marked');
  }
  show(id, to, ms, why) {
    if (this.m.phase !== 'live') return;
    if (!this.shown.has(id)) this.shown.set(id, new Map());
    this.shown.get(id).set(to, { until: this.m.now() + ms, why });
  }

  /** What `viewer` sees: [{id, x, y, acc, frame, why}], x and y from the viewer. null while they are not sharing. */
  view(viewer) {
    const now = this.m.now(), me = this.m.players.get(viewer), mine = this.at.get(viewer);
    if (!me || !mine || now - mine.ms > RADAR.staleMs || !['countdown', 'live'].includes(this.m.phase)) return null;
    const out = [];
    for (const p of this.m.players.values()) {
      const a = this.at.get(p.id);
      if (p === me || !a || !p.online || a.frame !== mine.frame || now - a.ms > RADAR.staleMs) continue;
      const why = me.team && p.team === me.team ? 'team' : p.alive ? this.reason(p.id, me) : null;
      if (!why) continue;
      const gps = a.frame === 'gps', x = gps ? near(a.x - mine.x) : a.x - mine.x, y = gps ? near(a.y - mine.y) : a.y - mine.y;
      if (Math.hypot(x, y) > RADAR.far) continue;
      out.push({ id: p.id, x: round(x), y: round(y), acc: round(Math.hypot(a.acc, mine.acc)), frame: a.frame, why });
    }
    return out;
  }
  reason(id, me) {
    const s = this.shown.get(id), now = this.m.now();
    return [s?.get(me.team || me.id), s?.get('all')].find((r) => r && r.until > now)?.why ?? null;
  }
}
