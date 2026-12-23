// Med kits: the numbers, the host's rules and the "are you walking?" check. No DOM.
import { rushDetector } from './rush.js?v=32';

/** heal: health per kit. ms: how long it takes. start: kits at the start of a life. max: how many you can carry. */
export const MED = { heal: 75, ms: 4000, start: 1, max: 3 };

/** Ordinary walking, much softer than the run in rush.js. An estimate until a real phone has been walked around with. */
export const WALK = { peak: 1.8, steps: 3, minGapMs: 250, maxGapMs: 900 };
/** Returns feed(accel, ms), true once the player has taken a few steps. Make a new one for each kit used. */
export const walkDetector = () => rushDetector(WALK);

/** The host's side of friend matches. A kit is only spent when the healing finishes. */
export class Meds {
  constructor(match) { this.m = match; }

  /** Where this player's kits are counted: the Rounds loadout, which the shop fills, or the player itself. */
  store(p) { return this.m.rounds ? this.m.rounds.bag(p.id).now : p; }
  stateOf(p) { return { meds: this.store(p).meds, healMs: p.healEnd ? Math.max(0, p.healEnd - this.m.now()) : 0 }; }

  /** Returns why it cannot start, or null. */
  start(id) {
    const p = this.m.players.get(id);
    if (this.m.phase !== 'live' || !p?.alive) return 'not_live';
    if (p.healEnd) return 'healing';
    if (this.store(p).meds < 1) return 'no_meds';
    if (p.health >= this.m.conf.health) return 'full_health';
    p.healEnd = this.m.now() + MED.ms;
    this.m.emit({ type: 'medStart', id, ms: MED.ms });
    return null;
  }
  stop(id) {
    const p = this.m.players.get(id);
    if (!p?.healEnd) return;
    p.healEnd = 0;
    this.m.emit({ type: 'medStop', id });
  }
  /** Returns true when someone was healed. */
  tick() {
    let changed = false;
    for (const p of this.m.players.values()) {
      if (!p.healEnd || this.m.now() < p.healEnd) continue;
      p.healEnd = 0;
      this.store(p).meds--;
      const amount = Math.min(MED.heal, this.m.conf.health - p.health);
      p.health += amount;
      this.m.emit({ type: 'healed', id: p.id, amount, health: p.health });
      changed = true;
    }
    return changed;
  }

  /** A kit from a crate. One per interval, and one may be saved up, because players reach crates at uneven times. */
  take(id) {
    const p = this.m.players.get(id), now = this.m.now(), every = this.m.conf.healEveryMs;
    if (this.m.rounds || !this.m.on('meds') || this.m.phase !== 'live' || !p?.alive || p.meds >= MED.max || now < p.healAt - every) return false;
    p.healAt = Math.max(now, p.healAt) + every;
    p.meds++;
    return true;
  }
}
