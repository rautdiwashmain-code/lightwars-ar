// Player-versus-player laser tag. See README.md for how the game page uses it.
import { HitDetector, COLOURS, wholeBody, spotOn, pointOf } from './vision.js?v=54';
import { keeperTarget, GUARD_MODES } from './summons.js?v=54';
import { Match, MODES, weaponIds, AUTOMATIC } from './match.js?v=54';
import { Radar, RADAR } from './radar.js?v=54';
import { cleanBadge, badgeParts, BadgeInbox } from './badge.js?v=54';
import { watchRush, chargeDetector } from './rush.js?v=54';
import { Lines, LINE } from './modes.js?v=54';
import { peerNetwork, memoryNetwork, makeCode, cleanCode } from './net.js?v=54';

const ASSETS = new URL('./vendor/', import.meta.url).href;
// How far off the crosshair a blast still counts, as a share of the picture's short side.
const REACH = { pulse: 0, mg: 0, deagle: 0, ar15: 0, ak47: 0, scar: 0, scatter: 0.03, rail: 0, khukuri: 0, rocket: 0.06, grenade: 0.14, flash: 0.2 };
// Announcer lines for certain names, played on every phone when that player is out.
const CALLS = { lucas: 'lucas_dead' };
const SNAP = 0.2; // a mark jumps to an opponent this close to the crosshair, as a share of the picture's short side
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** The seat this phone holds as a guest, so a page that reloads in the middle of a match is known again. It lives as long as this tab. */
const seatStore = {
  get() { try { return JSON.parse(sessionStorage.getItem('lw-seat')); } catch { return null; } },
  set(v) { try { if (v) sessionStorage.setItem('lw-seat', JSON.stringify(v)); else sessionStorage.removeItem('lw-seat'); } catch { /* private browsing */ } },
};
export function create({ video, getWeapon, getShield = () => globalThis.LWShield, getHeading = () => null, hitFoe = () => false, hitKeeper = () => null, hasLine = () => false, getZoom = () => 1, network, detector, assetBase = ASSETS, rules } = {}) {
  const net = network || peerNetwork({ assetBase });
  const eyes = detector || new HitDetector(video, { assetBase });
  eyes.ownHand = () => getShield()?.state?.box;
  const zoom = () => { const z = Number(getZoom()); return z > 0 ? z : 1; }; // of the camera itself: people look this much bigger
  const listeners = {};
  let room = null; // {code, isHost, meId, state, match, link...}
  let myLook = null;
  let loading, aimTimer, wake, stopRush;

  const emit = (type, data = {}) => (listeners[type] || []).slice().forEach((f) => {
    try { f(data); } catch (e) { console.error('[pvp] listener for', type, e); }
  });
  const on = (type, f) => { (listeners[type] ||= []).push(f); return () => { listeners[type] = listeners[type].filter((g) => g !== f); }; };
  const me = () => room?.state?.players.find((p) => p.id === room.meId) || null;
  const others = () => (room?.state?.players || []).filter((p) => p.id !== room.meId).map((p) => ({ id: p.id, colour: p.colour }));

  // Phones let go of the awake screen whenever the page is hidden.
  globalThis.document?.addEventListener?.('visibilitychange', () => { if (!document.hidden && ['countdown', 'live'].includes(room?.state?.phase)) navigator.wakeLock?.request('screen').then((w) => { wake = w; }, () => {}); });

  /** Load the person detector. Safe to call early and more than once. */
  const prepare = () => (loading ??= Promise.resolve(eyes.load?.()).catch((e) => { loading = null; throw e; }));

  // ---- what every phone does with news from the host ----
  function news(r, msg) {
    if (r !== room || !msg) return;
    if (msg.t === 'state') {
      if (msg.you) r.meId = msg.you;
      const before = r.state?.phase;
      r.state = msg.state;
      r.stateAt = performance.now();
      emit('state', api.state);
      if (r.state.phase === 'lobby') emit('lobby', api.state);
      if (r.state.phase !== before) phaseChanged(r.state.phase);
    } else if (msg.t === 'event') {
      const { type, ...data } = msg.event;
      const mine = data.id === r.meId, byMe = data.by === r.meId;
      if (type === 'marked') {
        if (!byMe && !(data.team && data.team === me()?.team)) return; // the other side is not told
        (r.marks ??= new Map()).set(data.id, { by: data.by, from: byMe ? null : data.from, until: performance.now() + data.ms });
      } else if (type === 'eliminated') {
        r.marks?.delete(data.id);
        if (mine) r.marks?.clear();
        // Where they were in this phone's picture, or null when out of view. The whole body, so it may reach past the edge.
        const k = r.tracks?.get(data.id);
        data.box = k && performance.now() - k.at < 900 ? share(k.goal) : byMe ? r.boxes?.get(data.id) ?? null : null;
        const name = r.state?.players.find((p) => p.id === data.id)?.name.trim().toLowerCase();
        if (Object.hasOwn(CALLS, name) && !hasLine(data.id)) globalThis.LWAudio?.play?.(CALLS[name]);
      }
      // On the shooter's phone, say where the target was in the picture, so effects can land on them.
      if (type === 'damaged' && byMe) data.box = r.boxes?.get(data.id) ?? null;
      emit(type, { ...data, mine, byMe });
      if (type === 'damaged' && byMe && data.weapon !== 'keeper') emit('hitConfirmed', data);
    } else if (msg.t === 'cover') {
      (r.behind ??= new Map()).set(msg.id, !!msg.wall);
      emit('cover', { id: msg.id, wall: msg.wall });
    }
    else if (msg.t === 'badge') {
      const image = (r.inbox ??= new BadgeInbox()).take(msg.id, msg);
      if (image !== undefined && r.state?.phase !== 'ended') showBadge(r, msg.id, image);
    }
    else if (msg.t === 'voice') emit('voice', { from: msg.from, data: msg.data });
    else if (msg.t === 'map') emit('map', msg.dots);
    else if (msg.t === 'line') emit('line', { id: msg.id, i: msg.i, n: msg.n, d: msg.d });
    else if (msg.t === 'refused') emit('shotRefused', { reason: msg.reason });
  }

  function showBadge(r, id, image) {
    const badges = (r.badges ??= new Map());
    if (!image && !badges.has(id)) return;
    if (image) badges.set(id, image); else badges.delete(id);
    emit('badge', { id, image });
  }
  /** Pictures live no longer than the match they were shared for. */
  function dropBadges(r) {
    r.pictures?.clear();
    r.inbox = null;
    for (const id of [...(r.badges?.keys() || [])]) showBadge(r, id, null);
  }
  /**
   * Share a small picture for this match, or null to take it back. Only call it once the player has said yes.
   * Returns false when there is no room, the match is over, or it is not a jpeg, png or webp data address of at most 60,000 characters.
   */
  function setBadge(image) {
    if (!room?.meId || room.state?.phase === 'ended' || (image && !cleanBadge(image))) return false;
    room.mine = image || null;
    sendBadge();
    return true;
  }
  function sendBadge() { for (const part of badgeParts(room.mine)) room.send({ t: 'badge', ...part }); }

  async function phaseChanged(phase) {
    if (phase === 'ended') { room.mine = null; dropBadges(room); }
    clearTimeout(aimTimer);
    stopRush?.();
    stopRush = phase === 'live' ? watchRush(() => { if (room) { room.ranAt = performance.now(); room.send({ t: 'rush' }); } }) : null;
    room?.marks?.clear();
    room?.behind?.clear();
    if (phase === 'live') aimLoop();
    if (phase === 'countdown') {
      prepare().catch(() => emit('error', { code: 'no_detector' }));
      getShield()?.setHands?.(2); // a friend's hand must not take the only tracking slot
      // A sleeping screen would drop the player, so hold it awake. Not every phone allows it.
      try { const old = wake; wake = await navigator.wakeLock?.request('screen'); old?.release?.().catch(() => {}); } catch { /* plays on without it */ }
    }
    if (phase === 'ended') wake?.release?.().catch(() => {});
  }

  /** Keep looking at who is under the crosshair, so FIRE has a fresh answer and the page can light up the sight. */
  function aimLoop() {
    if (room?.state?.phase !== 'live') return;
    const t0 = performance.now();
    let pause = 60;
    shareGuard();
    if (me()?.alive && !getShield()?.busy && !room.state.twist?.foe) { // nobody to recognise when all of you fight one boss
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
  /** A box in source pixels as 0..1 shares of the camera picture. */
  function share(box) {
    const [w, h] = eyes.size?.() || [];
    return box && w ? { x: box.x / w, y: box.y / h, w: box.w / w, h: box.h / h } : null;
  }
  function watchCharge(id, box, at) {
    const foe = room.state.players.find((p) => p.id === id);
    if (!foe?.alive || !box || (foe.team && foe.team === me().team)) return;
    const [w, h] = eyes.size();
    // While this player is running too, the gap closes because of them.
    if (at - (room.ranAt ?? -1e9) < 3000) return;
    if ((room.charge ??= chargeDetector())(id, box.h * h / Math.max(w, h) / zoom(), at)) room.send({ t: 'rush', who: id });
  }
  /** Remember where each recognised player is, for the stains drawn on them. */
  function follow(people = []) {
    const [, h] = eyes.size?.() || [], at = performance.now();
    if (!h) return;
    const tracks = (room.tracks ??= new Map());
    for (const { id, box } of people) {
      const goal = wholeBody(box, h), was = tracks.get(id);
      const lost = !was || at - was.at > 700 || Math.abs(was.goal.h - goal.h) > goal.h * 0.5;
      tracks.set(id, { goal, now: lost ? goal : was.now, at, drawn: lost ? at : was.drawn });
    }
  }
  /** Move a tracked box towards where the last look found it. Asking twice in one frame does no harm. */
  function glide(k, t) {
    const ease = 1 - Math.exp(-(t - k.drawn) / 90);
    k.drawn = t;
    k.now = Object.fromEntries(['x', 'y', 'w', 'h'].map((a) => [a, k.now[a] + (k.goal[a] - k.now[a]) * ease]));
  }
  /**
   * Opponents to label this frame: [{id, name, health, marked, by, box, alpha, turn}]. Call once per drawn frame.
   * box: where they are, in 0..1 of the camera picture, for everyone this camera can see. An opponent behind a wall is left out.
   * A marked opponent this camera cannot see comes with box null. `turn` is then the rough way to look, in radians, right
   * positive, or null when it cannot be told: phones know which way they point, not where they stand.
   */
  function markers() {
    const out = [], [w, h] = eyes.size?.() || [], t = performance.now(), my = me();
    if (!w || room?.state?.phase !== 'live' || !my?.alive) return out;
    for (const p of room.state.players) {
      if (p.id === my.id || !p.alive || (p.team && p.team === my.team)) continue;
      let mark = room.marks?.get(p.id);
      if (mark && t > mark.until) { room.marks.delete(p.id); mark = null; }
      const k = room.tracks?.get(p.id), seen = k && t - k.at < 900, base = { id: p.id, name: p.name, health: p.health, marked: !!mark, by: mark?.by ?? null };
      if (seen) {
        if (room.behind?.get(p.id)) continue;
        glide(k, t);
        out.push({ ...base, box: share(k.now), alpha: Math.min(1, (900 - (t - k.at)) / 400), turn: null });
      } else if (mark) out.push({ ...base, box: null, alpha: Math.min(1, (mark.until - t) / 600), turn: turnTo(mark.from) });
    }
    return out;
  }
  /** Only for opponents who looked small, so far off: there, standing a few steps apart changes the direction little. */
  function turnTo(from) {
    const mine = facing();
    if (!from || !mine.north || from.size > 0.6) return null;
    return Math.atan2(Math.sin(from.yaw - mine.yaw), Math.cos(from.yaw - mine.yaw));
  }
  /** Mark the opponent at or near the crosshair for your team. Returns {id, reason}. */
  function mark() {
    if (room?.state?.phase !== 'live' || !me()?.alive) return { id: null, reason: 'not_live' };
    let seen;
    try { seen = room.aim?.id && performance.now() - room.aim.at < 300 ? room.aim.seen : look(SNAP); } catch { return { id: null, reason: 'no_detector' }; }
    const foe = room.state.players.find((p) => p.id === seen.id);
    if (!foe) return { id: null, reason: seen.reason };
    if (foe.team && foe.team === me().team) return { id: null, reason: 'friendly' };
    if (room.behind?.get(foe.id)) return { id: null, reason: 'no_person' };
    const [w, h] = eyes.size();
    room.send({ t: 'mark', id: foe.id, size: Math.round(seen.box.h / Math.min(w, h) / zoom() * 100) / 100, ...facing() });
    return { id: foe.id, reason: seen.reason };
  }
  /**
   * Stains to draw this frame: [{id, n, weapon, x, y, size, alpha}]. x and y are 0..1 of the camera picture; size is the
   * body's height as a share of the picture's height. Call once per drawn frame; it glides between looks.
   */
  function stains() {
    const out = [], [w, h] = eyes.size?.() || [], t = performance.now();
    if (!w || room?.state?.phase !== 'live') return out;
    for (const [id, k] of room.tracks || []) {
      const age = t - k.at, p = room.state.players.find((q) => q.id === id);
      if (age > 900 || !p) { room.tracks.delete(id); continue; }
      glide(k, t);
      const alpha = Math.min(1, (900 - age) / 400);
      for (const s of p.stains || []) {
        const [x, y] = pointOf(k.now, s);
        out.push({ id, n: s.n, weapon: s.weapon, x: x / w, y: y / h, size: k.now.h / h, alpha });
      }
    }
    return out;
  }
  /** Where the crosshair is on this person's body, for the host to mark. */
  function spotAt(box) {
    const [w, h] = eyes.size?.() || [];
    return box && w ? spotOn(wholeBody(box, h), w / 2, h / 2).map((n) => Math.round(n * 1000) / 1000) : undefined;
  }

  function look(radius = 0) {
    const seen = eyes.shoot(others(), { radius });
    follow(seen.people);
    if (radius === 0) {
      const id = seen.id || null, person = seen.reason !== 'no_person', was = room.aim, at = performance.now();
      room.aim = { id, person, box: share(seen.box), seen, at };
      if (person || was?.person !== false) emit('aim', { id, person, box: room.aim.box });
      watchCharge(id, room.aim.box, at);
      if (id) shareSight(id, seen.box, at);
    }
    return seen;
  }

  /** Which way this phone points, so the host can tell which side of a wall a shot comes from. */
  const facing = () => { const h = getHeading(); return h && Number.isFinite(h.yaw) ? { yaw: Math.round(h.yaw * 1000) / 1000, north: !!h.north } : {}; };
  function shareSight(id, box, at) {
    if (!box || at - (room.sawAt ?? -1e9) < 250) return;
    room.sawAt = at;
    const [w, h] = eyes.size?.() || [];
    room.send({ t: 'see', id, size: w ? Math.round(box.h / Math.min(w, h) / zoom() * 100) / 100 : 0, ...facing() });
  }

  // ---- host ----
  async function host(name, mode = 'ffa') {
    await leave();
    const turn = left;
    const r = { isHost: true, seats: new Map(), lines: new Lines() };
    const tell = (link, msg) => { if (link === 'me') queueMicrotask(() => news(r, msg)); else link.send(msg); };
    const everyone = (msg) => { for (const link of r.seats.keys()) tell(link, msg); };
    const match = r.match = new Match({ mode, getWeapon, rules, emit: (event) => everyone({ t: 'event', event }) });
    r.radar = new Radar(match); // who sees whom on the mini-map
    r.sync = () => { clearTimeout(r.soon); r.soon = null; const state = match.view(); for (const [link, id] of r.seats) tell(link, { t: 'state', state, you: id }); };
    // Pictures pass through here in memory, to the phones in this room only.
    r.pictures = new Map();
    const passOn = (id, image, links = r.seats.keys()) => { for (const link of [...links]) for (const part of badgeParts(image)) tell(link, { t: 'badge', id, ...part }); };
    const forget = (id) => { if (r.pictures.delete(id)) passOn(id, null); };
    const incoming = new BadgeInbox();
    const sit = (link, key, who) => {
      const { player, error } = match.join(key, who);
      if (error) { link.send({ t: 'sorry', reason: error }); return; }
      for (const [old, id] of r.seats) if (id === player.id && old !== link) { r.seats.delete(old); old.close?.(); }
      r.seats.set(link, player.id);
      for (const part of r.lines.parts()) tell(link, { t: 'line', ...part });
      r.sync();
      for (const [id, image] of r.pictures) passOn(id, image, [link]);
    };
    r.handle = (link, msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.t === 'hello') { if (!r.seats.has(link) && typeof msg.key === 'string') sit(link, msg.key, msg.name); return; }
      const id = r.seats.get(link), p = match.players.get(id);
      if (!p) { if (r.seats.delete(link)) link.send?.({ t: 'again' }); return; } // it slept so long that its seat was given up: let it knock again
      p.seen = Date.now();
      if (!p.online && msg.t !== 'bye') { match.back(p); r.soon ??= setTimeout(r.sync, 100); }
      if (msg.t === 'pos') return void r.radar.place(id, msg);
      if (msg.t === 'nopos') return void r.radar.forget(id);
      if (msg.t === 'loud') return void r.radar.loud(id);
      if (msg.t === 'badge') {
        const image = incoming.take(id, msg);
        if (image === undefined || match.phase === 'ended') return;
        if (image) { r.pictures.set(id, image); passOn(id, image); } else forget(id);
        return;
      }
      if (msg.t === 'voice') { // only introduces two phones; the sound itself never passes through here
        for (const [other, seat] of r.seats) if (seat === msg.to && seat !== id) tell(other, { t: 'voice', from: id, data: msg.data });
        return;
      }
      if (['shot', 'wall', 'mine'].includes(msg.t)) match.meds.stop(id); // busy hands end the healing
      if (msg.t === 'shot') {
        const reason = match.claim(id, msg);
        if (reason) tell(link, { t: 'refused', reason });
        else if (msg.delay > 0) setTimeout(() => { if (room === r && match.land()) r.soon ??= setTimeout(r.sync, 100); }, Math.min(3000, msg.delay) + 5);
        r.soon ??= setTimeout(r.sync, 100); // events carry the news; the full state follows at most 10 times a second
      } else if (msg.t === 'colour') match.setColour(id, msg.colour);
      else if (msg.t === 'guard') match.setGuard(id, msg.up, msg.energy);
      else if (msg.t === 'heal') match.heal(id, msg.amount);
      else if (msg.t === 'face') match.twist?.face?.(id, msg);
      else if (msg.t === 'rank') p.rank = Number.isInteger(msg.rank) && msg.rank >= 0 && msg.rank < 9 ? msg.rank : null;
      else if (msg.t === 'line') {
        const part = match.phase === 'lobby' ? r.lines.take(id, msg) : null;
        if (part) for (const [other, seat] of r.seats) if (seat !== id) tell(other, { t: 'line', ...part });
        return;
      }
      else if (msg.t === 'medstop') match.meds.stop(id);
      else if (msg.t === 'medtake') match.meds.take(id);
      else if (msg.t === 'loot') match.loot?.take(id, Number(msg.i));
      else if (msg.t === 'med') {
        const reason = match.meds.start(id);
        if (reason) tell(link, { t: 'refused', reason });
      }
      else if (msg.t === 'spent') match.rounds?.report(id, msg.n, msg.shots);
      else if (['buy', 'sell', 'ready'].includes(msg.t)) {
        const r = match.rounds, reason = !r ? 'not_rounds' : msg.t === 'buy' ? r.buy(id, msg.item) : msg.t === 'sell' ? r.sell(id, msg.item) : r.setReady(id, msg.ready);
        if (reason) tell(link, { t: 'refused', reason });
      }
      else if (msg.t === 'mark') { if (!match.mark(id, msg.id, msg)) r.radar?.reveal(msg.id, id, match.conf.markMs); }
      else if (msg.t === 'rush') match.rush(msg.who ?? id, id);
      else if (msg.t === 'see') {
        const mines = match.cover.mines.length;
        match.cover.see(id, msg.id, msg);
        if (match.cover.mines.length < mines) r.soon ??= setTimeout(r.sync, 100); // one went off
        // Tell this phone when a wall hides the player it looks at, so it can draw the wall.
        const wall = match.cover.view(id, msg.id);
        if (wall || p.sawWall) tell(link, { t: 'cover', id: msg.id, wall });
        p.sawWall = !!wall;
      } else if (['wall', 'join', 'drop', 'mine'].includes(msg.t)) {
        const c = match.cover, reason = msg.t === 'wall' ? c.place(id, msg) : msg.t === 'join' ? c.join(id, msg.id, msg) : msg.t === 'drop' ? c.drop(id, msg) : c.lay(id, msg);
        if (reason) tell(link, { t: 'refused', reason });
      } else if (msg.t === 'summon') {
        const reason = match.summons.call(id, msg);
        if (reason) tell(link, { t: 'refused', reason: 'guard_' + reason });
      } else if (msg.t === 'walked') match.cover.leave(id);
      else if (msg.t === 'lean') match.cover.lean(id, msg);
      else if (msg.t === 'team') match.setTeam(id, msg.team);
      else if (msg.t === 'look') match.setLook(id, msg.look);
      else if (msg.t === 'bye') { r.seats.delete(link); match.leave(id, true); forget(id); }
      if (!['ping', 'guard', 'rush', 'shot', 'see', 'spent', 'mark', 'lean'].includes(msg.t)) r.sync();
    };
    const hooks = {
      open() {},
      message: r.handle,
      close(link) { const id = r.seats.get(link); if (r.seats.delete(link)) { match.leave(id); forget(id); r.sync(); } },
    };
    for (let tries = 0; ; tries++) {
      r.code = makeCode();
      try { r.server = await net.host(r.code, hooks); break; } catch (e) { if (e.code !== 'code_taken' || tries > 4) throw e; }
    }
    if (turn !== left) { r.server.close(); throw Object.assign(new Error('left'), { code: 'left' }); } // went home while the room was being made
    room = r;
    r.send = (msg) => r.handle('me', msg);
    sit('me', 'host', name);
    if (myLook) match.setLook(r.seats.get('me'), myLook);
    let beat = 0;
    r.timer = setInterval(() => {
      const mine = match.players.get(r.seats.get('me'));
      if (mine) mine.seen = Date.now();
      const changed = match.tick();
      if (changed || ++beat % 5 === 0) r.sync();
      // Positions only live as long as the match.
      if (match.phase === 'lobby' || match.phase === 'ended') r.radar.clear();
      else for (const [link, id] of r.seats) { const dots = r.radar.view(id); if (dots) tell(link, { t: 'map', dots }); }
    }, 200);
    await wait(0);
    return r.code;
  }

  // ---- everyone else ----
  async function join(code, name) {
    await leave();
    code = cleanCode(code);
    if (code.length !== 4) throw Object.assign(new Error('bad code'), { code: 'bad_code' });
    const held = seatStore.get(), r = { isHost: false, code, key: held?.code === code && typeof held.key === 'string' ? held.key : crypto.randomUUID() };
    const connect = () => new Promise((ok, no) => {
      const refuse = (reason) => no(Object.assign(new Error(reason), { code: reason }));
      let mine = null, dead = false;
      const late = () => { dead = true; mine?.close(); refuse('cannot_connect'); };
      let slow = setTimeout(late, 30000); // the network gives up by itself before this
      net.join(code, {
        open() {},
        message(_, msg) {
          if (dead) return;
          if (msg?.t === 'sorry') { r.over = true; seatStore.set(null); clearTimeout(slow); refuse(msg.reason); if (room === r && r.meId) dropped(msg.reason); return; }
          r.heard = Date.now();
          if (msg?.t === 'again') { mine?.send({ t: 'hello', key: r.key, name }); if (myLook) mine?.send({ t: 'look', look: myLook }); return; }
          if (msg?.t === 'state') { clearTimeout(slow); ok(); if (room === r && Date.now() - (r.seatAt || 0) > 5000) { r.seatAt = Date.now(); seatStore.set({ code, key: r.key, at: r.seatAt }); } }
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
        if (dead || room !== r) { dead = true; clearTimeout(slow); link.close(); refuse('cannot_connect'); return; }
        clearTimeout(slow);
        slow = setTimeout(late, 8000); // the host's answer
        r.link = link;
        r.heard = Date.now();
        link.send({ t: 'hello', key: r.key, name });
        if (myLook) link.send({ t: 'look', look: myLook });
        if (r.mine) for (const part of badgeParts(r.mine)) link.send({ t: 'badge', ...part }); // after a dropout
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

  let left = 0;
  async function leave() {
    left++;
    const r = room;
    room = null;
    clearTimeout(aimTimer);
    stopRush?.();
    stopRush = null;
    wake?.release?.().catch(() => {});
    if (!r) return;
    if (!r.isHost) seatStore.set(null); // went home on purpose, or the room is gone
    r.mine = null;
    dropBadges(r);
    clearInterval(r.timer);
    clearTimeout(r.soon);
    clearTimeout(r.burst?.timer);
    if (r.isHost) { for (const link of r.seats.keys()) if (link !== 'me') link.send({ t: 'sorry', reason: 'host_gone' }); setTimeout(() => r.server.close(), 250); }
    else if (r.link) { r.over = true; r.link.send({ t: 'bye' }); const l = r.link; setTimeout(() => l.close(), 100); }
    emit('left');
  }

  /** Machine gun rounds travel in bundles, ten messages a second instead of fourteen or more. */
  function sendRound(weapon, target, spot) {
    const r = room;
    r.burst ??= { rounds: new Map(), timer: null };
    const key = weapon + ' ' + target, b = r.burst.rounds.get(key);
    if (b) { b.count++; b.spot = spot; } else r.burst.rounds.set(key, { weapon, target, count: 1, spot, ...facing() }); // heading at the first round, not at sending
    r.burst.timer ??= setTimeout(() => {
      for (const b of r.burst.rounds.values()) r.send({ t: 'shot', ...b });
      r.burst = null;
    }, 100);
  }

  /** Rounds mode: rounds of this weapon still in hand, magazine and spare together. null in the other modes. */
  function ammoLeft(weapon) {
    const load = me()?.load, n = room?.state?.round?.n;
    if (!load || weapon === 'khukuri') return null;
    const given = weapon in load.kit ? load.kit[weapon] : weapon === 'pulse' || load.guns.includes(weapon) ? load.ammo[weapon] || 0 : 0;
    const mine = room.shots?.n === n ? room.shots.by[weapon] || 0 : 0;
    return Math.max(0, given - (room.state.phase === 'live' ? Math.max(mine, load.used[weapon] || 0) : 0));
  }
  /** Count a shot, hit or miss, and tell the host the totals a few times a second. */
  function spend(weapon) {
    const r = room, n = r.state.round.n;
    // After a reconnect the host may know of more shots than this phone does.
    if (r.shots?.n !== n) r.shots = { n, by: { ...me().load.used } };
    r.shots.by[weapon] = (r.shots.by[weapon] || 0) + 1;
    r.telling ??= setTimeout(() => { r.telling = null; if (r === room) r.send({ t: 'spent', ...{ n: r.shots.n, shots: r.shots.by } }); }, 300);
  }

  /** Call when FIRE is pressed. Returns straight away what this phone saw; the host's verdict arrives as an event. */
  function fire(weapon, { aimed = false, delay } = {}) {
    if (!weaponIds.includes(weapon)) throw new Error('unknown weapon: ' + weapon);
    if (room?.state?.phase !== 'live' || !me()?.alive) return { id: null, reason: 'not_live' };
    shareGuard(); // before the shot, so the host never sees a lowered shield as still up
    if (getShield()?.state?.up) return { id: null, reason: 'shield_up' };
    const left = ammoLeft(weapon);
    if (left === 0) return { id: null, reason: 'no_ammo' };
    if (left !== null) spend(weapon);
    if (me().healMs) room.send({ t: 'medstop' }); // a miss never reaches the host by itself
    const now = performance.now(); // a shot, hit or miss, gives this player's place away on the mini-map
    if (weapon !== 'khukuri' && now - (room.loudAt ?? -1e9) > RADAR.loudEveryMs) { room.loudAt = now; room.send({ t: 'loud' }); }
    if (room.state.twist?.foe) {
      const hit = hitFoe(weapon);
      if (hit && AUTOMATIC.includes(weapon)) sendRound(weapon, 'boss');
      else if (hit) room.send({ t: 'shot', weapon, target: 'boss', aimed: !!aimed, delay });
      return { id: hit ? 'boss' : null, reason: hit ? 'match' : 'no_person', box: null };
    }
    // Another player's guard under the crosshair takes the shot, also when its owner stands behind it.
    const keeper = hitKeeper(weapon);
    if (keeper) {
      if (AUTOMATIC.includes(weapon)) sendRound(weapon, keeperTarget(keeper));
      else room.send({ t: 'shot', weapon, target: keeperTarget(keeper), aimed: !!aimed, delay });
      return { id: null, keeper, reason: 'keeper', box: null };
    }
    let seen;
    const recent = room.aim && performance.now() - room.aim.at < (AUTOMATIC.includes(weapon) ? 450 : 180);
    try { seen = weapon === 'khukuri' ? eyes.slash(others()) : REACH[weapon] || !recent ? look(REACH[weapon]) : room.aim.seen; } catch { return { id: null, reason: 'no_detector' }; }
    const box = share(seen.box);
    if (seen.id) (room.boxes ??= new Map()).set(seen.id, box);
    if (seen.id && AUTOMATIC.includes(weapon)) sendRound(weapon, seen.id, spotAt(seen.box));
    else if (seen.id) room.send({ t: 'shot', weapon, target: seen.id, aimed: !!aimed, delay, spot: spotAt(seen.box), ...facing() });
    return { id: seen.id, reason: seen.reason, box };
  }

  const hostOnly = (f) => (...a) => { if (!room?.isHost) return 'host_only'; const out = f(...a); room.sync(); return out ?? null; };
  const api = {
    on, stains, markers, mark, prepare, host, join, leave, fire, weaponIds: [...weaponIds],
    heal: (amount = 35) => room?.send({ t: 'heal', amount }),
    // Cover: a wall or mine in the direction this phone points. A refusal comes back as `shotRefused`.
    placeWall: (away) => room?.send({ t: 'wall', ...facing(), away }),
    joinWall: (id) => room?.send({ t: 'join', id, ...facing() }),
    dropWall: () => room?.send({ t: 'drop', ...facing() }),
    layMine: () => room?.send({ t: 'mine', ...facing() }),
    // Leaning out past wall n: v from -1 (left) to 1 (right). null, 0 when no wall is there. Call it every frame, it only sends changes.
    lean(n, v) {
      const now = performance.now(), k = Math.round(v * 4) / 4, last = room?.leaned;
      n ??= last?.n;
      if (!room || (last ? last.n === n && last.v === k : !k) || (k && Math.abs(k) < 1 && now - (last?.at ?? 0) < 120)) return;
      room.leaned = { n, v: k, at: now }; room.send({ t: 'lean', n, v: k });
    },
    walkedAway: () => room?.send({ t: 'walked' }),
    /** Where a player was last seen, in 0..1 of the camera picture, or null when that is over a second ago. */
    whereIs(id) { const k = room?.tracks?.get(id); return k && performance.now() - k.at < 900 ? share(k.goal) : null; },
    /** What the Guards button shows: is it in this room, which one is out, and how long until the next. */
    guardsReady() {
      const s = room?.state, p = me(), on = !!s?.rules?.extras?.guards && GUARD_MODES.includes(s.mode);
      return { on, can: on && !p?.zombie, up: p?.keeper?.kind ?? null, wait: on ? Math.max(0, (p?.keeperWait || 0) - (performance.now() - (room.stateAt ?? 0))) : 0 };
    },
    /** Call a guard: 'blitz'. Returns null when asked for, or why not. `target` is a player id; without it, whoever is under the crosshair. */
    summon(kind, target = null) {
      const g = api.guardsReady();
      const why = !g.on ? 'off' : !g.can ? 'zombie' : room.state.phase !== 'live' || !me()?.alive ? 'out' : g.up ? 'one_at_a_time' : g.wait > 0 ? 'not_ready' : null;
      if (why) return why;
      const seen = room.aim && performance.now() - room.aim.at < 3000 ? room.aim.seen?.id : null;
      room.send({ t: 'summon', kind, target: target ?? seen ?? undefined });
      return null;
    },
    // Med kits, in every mode. medStart, medStop and healed come back as events.
    useMed: () => room?.send({ t: 'med' }),
    stopMed: () => room?.send({ t: 'medstop' }),
    takeMed: () => room?.send({ t: 'medtake' }),
    // Asks the host for a crate from state.loot. `looted` tells everyone who got it.
    takeLoot: (i) => room?.send({ t: 'loot', i }),
    // Rounds mode. Refusals come back as `shotRefused`.
    ammoLeft,
    buy: (item) => room?.send({ t: 'buy', item }),
    sell: (item) => room?.send({ t: 'sell', item }),
    ready: (ready = true) => room?.send({ t: 'ready', ready }),
    voice: (to, data) => room?.send({ t: 'voice', to, data }),
    // Mini-map: this phone's position, or null to stop sharing it. The `map` event brings the dots this player may see.
    video,
    place: (p) => room?.send(p ? { t: 'pos', x: p.x, y: p.y, acc: p.acc, frame: p.frame } : { t: 'nopos' }),
    // Which way this phone faces, so the boss can stand in one place for everybody.
    face: () => room?.send({ t: 'face', ...facing() }),
    setRank: (rank) => room?.send({ t: 'rank', rank }),
    /** Share this player's recorded line with the room: base64 text, or '' to take it back. */
    shareLine: (data) => {
      const n = Math.ceil(data.length / LINE.chars);
      if (n > LINE.parts) return false;
      if (!n) room?.send({ t: 'line', i: 0, n: 0, d: '' });
      for (let i = 0; i < n; i++) room?.send({ t: 'line', i, n, d: data.slice(i * LINE.chars, (i + 1) * LINE.chars) });
      return true;
    },
    start: hostOnly(() => room.match.start()),
    rematch: hostOnly(() => room.match.backToLobby()),
    /** Before the match: another mode for the same room. False when too many players are in for it. */
    setMode: hostOnly((mode) => room.match.setMode(mode)),
    kick: hostOnly((id) => {
      if (id === room.meId) return;
      for (const [link, seat] of room.seats) if (seat === id) { link.send({ t: 'sorry', reason: 'removed' }); room.seats.delete(link); }
      room.match.remove(id);
      room.lines.forget(id);
    }),
    setColour: (colour) => room?.send({ t: 'colour', colour }),
    /** {skin, hair, hairColor, beard, shirt}, one word each. Remembered for later rooms; players carry it as `look`. */
    setLook: (look) => { myLook = look; room?.send({ t: 'look', look }); },
    setBadge, badge: (id) => room?.badges?.get(id) ?? null,
    setTeam: (team) => room?.send({ t: 'team', team }),
    get state() { return room?.state ? { ...room.state, code: room.code, isHost: room.isHost, me: room.meId, aim: room.aim ? { id: room.aim.id, box: room.aim.box, at: room.aim.at } : null } : null; },
  };
  return api;
}

export { COLOURS, MODES, memoryNetwork, peerNetwork };
globalThis.LightwarsPvP = { create, COLOURS, MODES, memoryNetwork, peerNetwork };
