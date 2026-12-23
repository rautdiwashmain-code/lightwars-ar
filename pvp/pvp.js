// Player-versus-player laser tag. See README.md for how the game page uses it.
import { HitDetector, COLOURS } from './vision.js';
import { Match, MODES, weaponIds } from './match.js';
import { peerNetwork, memoryNetwork, makeCode, cleanCode } from './net.js';

const ASSETS = new URL('./vendor/', import.meta.url).href;
// How far off the crosshair a blast still counts, as a share of the picture's short side.
const REACH = { pulse: 0, rocket: 0.06, grenade: 0.14, flash: 0.2 };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function create({ video, getWeapon, getShield = () => globalThis.LWShield, network, detector, assetBase = ASSETS, rules } = {}) {
  const net = network || peerNetwork({ assetBase });
  const eyes = detector || new HitDetector(video, { assetBase });
  eyes.ownHand = () => getShield()?.state?.box;
  const listeners = {};
  let room = null; // {code, isHost, meId, state, match, link...}
  let loading, aimTimer, wake;

  const emit = (type, data = {}) => (listeners[type] || []).slice().forEach((f) => {
    try { f(data); } catch (e) { console.error('[pvp] listener for', type, e); }
  });
  const on = (type, f) => { (listeners[type] ||= []).push(f); return () => { listeners[type] = listeners[type].filter((g) => g !== f); }; };
  const me = () => room?.state?.players.find((p) => p.id === room.meId) || null;
  const others = () => (room?.state?.players || []).filter((p) => p.id !== room.meId).map((p) => ({ id: p.id, colour: p.colour }));

  /** Load the person detector. Safe to call early and more than once. */
  const prepare = () => (loading ??= Promise.resolve(eyes.load?.()).catch((e) => { loading = null; throw e; }));

  // ---- what every phone does with news from the host ----
  function news(r, msg) {
    if (r !== room || !msg) return;
    if (msg.t === 'state') {
      if (msg.you) r.meId = msg.you;
      const before = r.state?.phase;
      r.state = msg.state;
      emit('state', api.state);
      if (r.state.phase === 'lobby') emit('lobby', api.state);
      if (r.state.phase !== before) phaseChanged(r.state.phase);
    } else if (msg.t === 'event') {
      const { type, ...data } = msg.event;
      const mine = data.id === r.meId, byMe = data.by === r.meId;
      emit(type, { ...data, mine, byMe });
      if (type === 'damaged' && byMe) emit('hitConfirmed', data);
    } else if (msg.t === 'refused') emit('shotRefused', { reason: msg.reason });
  }

  async function phaseChanged(phase) {
    clearTimeout(aimTimer);
    if (phase === 'live') aimLoop();
    if (phase === 'countdown') {
      prepare().catch(() => emit('error', { code: 'no_detector' }));
      getShield()?.setHands?.(2); // a friend's hand must not take the only tracking slot
      // A sleeping screen would drop the player, so hold it awake. Not every phone allows it.
      try { wake = await navigator.wakeLock?.request('screen'); } catch { /* plays on without it */ }
    }
    if (phase === 'ended') wake?.release?.().catch(() => {});
  }

  /** Keep looking at who is under the crosshair, so FIRE has a fresh answer and the page can light up the sight. */
  function aimLoop() {
    if (room?.state?.phase !== 'live') return;
    const t0 = performance.now();
    let pause = 60;
    shareGuard();
    if (me()?.alive && !getShield()?.busy) {
      try { look(); } catch { pause = 500; }
      // Leave the phone at least as much time to draw as the look took.
      pause = Math.max(pause, performance.now() - t0);
    }
    aimTimer = setTimeout(aimLoop, pause);
  }
  /** Tell the host about the hand shield when it changes, a few times a second at most. */
  function shareGuard() {
    const g = getShield()?.state;
    if (!g) return;
    const now = { up: !!g.up, energy: Math.round((g.energy ?? 0) * 50) / 50 }, was = room.guard;
    if (was && was.up === now.up && (was.energy === now.energy || performance.now() - was.at < 250)) return;
    room.guard = { ...now, at: performance.now() };
    room.send({ t: 'guard', ...now });
  }
  function look(radius = 0) {
    const seen = eyes.shoot(others(), { radius });
    if (radius === 0) {
      const id = seen.id || null, person = seen.reason !== 'no_person';
      if (id !== room.aim?.id || person !== room.aim?.person) emit('aim', { id, person });
      room.aim = { id, person, seen, at: performance.now() };
    }
    return seen;
  }

  // ---- host ----
  async function host(name, mode = 'ffa') {
    await leave();
    const r = { isHost: true, seats: new Map() };
    const tell = (link, msg) => { if (link === 'me') queueMicrotask(() => news(r, msg)); else link.send(msg); };
    const everyone = (msg) => { for (const link of r.seats.keys()) tell(link, msg); };
    const match = r.match = new Match({ mode, getWeapon, rules, emit: (event) => everyone({ t: 'event', event }) });
    r.sync = () => { const state = match.view(); for (const [link, id] of r.seats) tell(link, { t: 'state', state, you: id }); };
    const sit = (link, key, who) => {
      const { player, error } = match.join(key, who);
      if (error) { link.send({ t: 'sorry', reason: error }); return; }
      for (const [old, id] of r.seats) if (id === player.id && old !== link) { r.seats.delete(old); old.close?.(); }
      r.seats.set(link, player.id);
      r.sync();
    };
    r.handle = (link, msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.t === 'hello') { if (!r.seats.has(link) && typeof msg.key === 'string') sit(link, msg.key, msg.name); return; }
      const id = r.seats.get(link), p = match.players.get(id);
      if (!p) return;
      p.seen = Date.now();
      if (msg.t === 'shot') {
        const reason = match.claim(id, msg);
        if (reason) tell(link, { t: 'refused', reason });
      } else if (msg.t === 'colour') match.setColour(id, msg.colour);
      else if (msg.t === 'guard') match.setGuard(id, msg.up, msg.energy);
      else if (msg.t === 'team') match.setTeam(id, msg.team);
      else if (msg.t === 'bye') { r.seats.delete(link); match.leave(id); }
      if (msg.t !== 'ping' && msg.t !== 'guard') r.sync();
    };
    const hooks = {
      open() {},
      message: r.handle,
      close(link) { const id = r.seats.get(link); if (r.seats.delete(link)) { match.leave(id); r.sync(); } },
    };
    for (let tries = 0; ; tries++) {
      r.code = makeCode();
      try { r.server = await net.host(r.code, hooks); break; } catch (e) { if (e.code !== 'code_taken' || tries > 4) throw e; }
    }
    room = r;
    r.send = (msg) => r.handle('me', msg);
    sit('me', 'host', name);
    let beat = 0;
    r.timer = setInterval(() => {
      const mine = match.players.get(r.seats.get('me'));
      if (mine) mine.seen = Date.now();
      const changed = match.tick();
      if (changed || ++beat % 5 === 0) r.sync();
    }, 200);
    await wait(0);
    return r.code;
  }

  // ---- everyone else ----
  async function join(code, name) {
    await leave();
    code = cleanCode(code);
    if (code.length !== 4) throw Object.assign(new Error('bad code'), { code: 'bad_code' });
    const r = { isHost: false, code, key: crypto.randomUUID() };
    const connect = () => new Promise((ok, no) => {
      const refuse = (reason) => no(Object.assign(new Error(reason), { code: reason }));
      let mine = null, dead = false;
      const slow = setTimeout(() => { dead = true; mine?.close(); refuse('cannot_connect'); }, 12000);
      net.join(code, {
        open() {},
        message(_, msg) {
          if (dead) return;
          if (msg?.t === 'sorry') { r.over = true; clearTimeout(slow); refuse(msg.reason); if (room === r && r.meId) dropped(msg.reason); return; }
          r.heard = Date.now();
          if (msg?.t === 'state') { clearTimeout(slow); ok(); }
          news(r, msg);
        },
        close() {
          // An old link closing late must not disturb the new one.
          if (dead || (r.link && r.link !== mine)) return;
          dead = true;
          r.link = null;
          if (room === r && !r.over) retry();
        },
      }).then((link) => {
        mine = link;
        if (dead) { link.close(); return; }
        r.link = link;
        r.heard = Date.now();
        link.send({ t: 'hello', key: r.key, name });
      }, (e) => { clearTimeout(slow); no(e); });
    });
    const dropped = async (reason) => { await leave(); emit('error', { code: reason }); };
    const retry = async () => {
      if (r.retrying) return;
      r.retrying = true;
      emit('connection', { ok: false });
      const giveUp = Date.now() + 25000;
      for (let i = 0; Date.now() < giveUp && room === r; i++) {
        await wait(Math.min(500 * 2 ** i, 3000));
        if (room !== r) return;
        try { await connect(); r.retrying = false; emit('connection', { ok: true }); return; } catch (e) { if (r.over) return; }
      }
      if (room === r) dropped('host_gone');
    };
    room = r;
    r.send = (msg) => r.link?.send(msg);
    try { await connect(); } catch (e) { if (room === r) { r.over = true; await leave(); } throw e; }
    r.timer = setInterval(() => {
      r.send({ t: 'ping' });
      if (r.link && Date.now() - r.heard > 6000) { const l = r.link; r.link = null; l.close(); retry(); }
    }, 1500);
    return code;
  }

  async function leave() {
    const r = room;
    room = null;
    clearTimeout(aimTimer);
    wake?.release?.().catch(() => {});
    if (!r) return;
    clearInterval(r.timer);
    if (r.isHost) r.server.close();
    else if (r.link) { r.over = true; r.link.send({ t: 'bye' }); const l = r.link; setTimeout(() => l.close(), 100); }
  }

  /** Call when FIRE is pressed. Returns straight away what this phone saw; the host's verdict arrives as an event. */
  function fire(weapon, { aimed = false } = {}) {
    if (!weaponIds.includes(weapon)) throw new Error('unknown weapon: ' + weapon);
    if (room?.state?.phase !== 'live' || !me()?.alive) return { id: null, reason: 'not_live' };
    let seen;
    const recent = room.aim && performance.now() - room.aim.at < 180;
    try { seen = REACH[weapon] || !recent ? look(REACH[weapon]) : room.aim.seen; } catch { return { id: null, reason: 'no_detector' }; }
    if (seen.id) room.send({ t: 'shot', weapon, target: seen.id, aimed: !!aimed });
    return { id: seen.id, reason: seen.reason, box: seen.box };
  }

  const hostOnly = (f) => (...a) => { if (!room?.isHost) return 'host_only'; const out = f(...a); room.sync(); return out ?? null; };
  const api = {
    on, prepare, host, join, leave, fire,
    start: hostOnly(() => room.match.start()),
    rematch: hostOnly(() => room.match.backToLobby()),
    kick: hostOnly((id) => {
      if (id === room.meId) return;
      for (const [link, seat] of room.seats) if (seat === id) { link.send({ t: 'sorry', reason: 'removed' }); room.seats.delete(link); }
      room.match.remove(id);
    }),
    setColour: (colour) => room?.send({ t: 'colour', colour }),
    setTeam: (team) => room?.send({ t: 'team', team }),
    get state() { return room?.state ? { ...room.state, code: room.code, isHost: room.isHost, me: room.meId } : null; },
  };
  return api;
}

export { COLOURS, MODES, memoryNetwork, peerNetwork };
globalThis.LightwarsPvP = { create, COLOURS, MODES, memoryNetwork, peerNetwork };
