// Phone-to-phone links. The host's phone is the hub; every other phone connects to it by room code.
// A network has host(code, on) and join(code, on), where `on` gets open(link), message(link, data), close(link).
// A link has send(data) and close().

import { relayHost, relayJoin } from './relay.js?v=50';

export const LETTERS = 'BCDFGHJKLMNPQRSTVWXZ'; // no vowels, so codes never spell words
export const makeCode = () => Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => LETTERS[n % LETTERS.length]).join('');
export const cleanCode = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
const fail = (code, message = code) => Object.assign(new Error(message), { code });

// These only tell a phone its own outside address, which two phones need to reach each other directly.
// PeerJS's built-in relays (*.turn.peerjs.com) are gone since 2026; relay.js is the way around instead.
const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];

/**
 * Direct phone to phone where the networks allow it (WebRTC, introduced by the public PeerJS server).
 * A guest who gets no direct line after `headStartMs`, or whose host is not known there, also tries the locked backup route.
 * Whichever opens first is used. `relay: false` turns the backup off.
 */
export function peerNetwork({ assetBase, prefix = 'lightwars-ar-', options = {}, relay = {}, timeoutMs = 10000, joinMs = 25000, notFoundMs = 6500, headStartMs = 2500 } = {}) {
  let lib;
  const load = () => (lib ??= new Promise((ok, no) => {
    if (globalThis.Peer) return ok();
    const s = document.createElement('script');
    s.src = assetBase + 'peerjs.min.js';
    s.onload = ok;
    s.onerror = () => { lib = null; no(fail('offline', 'could not load the network library')); };
    document.head.append(s);
  }).then(() => { if (globalThis.peerjs?.util) peerjs.util.defaultConfig = { iceServers: ICE, sdpSemantics: 'unified-plan' }; })); // voice chat reads it too
  const wire = (conn, on) => {
    const link = { via: 'direct', send: (d) => conn.open && conn.send(d), close: () => conn.close() };
    let closed = false;
    const end = () => { if (!closed) { closed = true; on.close(link); } };
    conn.on('data', (d) => on.message(link, d));
    conn.on('close', end);
    conn.on('error', end);
    return link;
  };
  const opened = async (id) => {
    await load();
    return new Promise((ok, no) => {
      const peer = id ? new Peer(id, options) : new Peer(options);
      const timer = setTimeout(() => { peer.destroy(); no(fail('offline')); }, timeoutMs);
      peer.once('open', () => { clearTimeout(timer); ok(peer); });
      peer.once('error', (e) => { clearTimeout(timer); peer.destroy(); no(fail(e.type === 'unavailable-id' ? 'code_taken' : 'offline', e.message)); });
    });
  };

  /** One direct attempt. `gone()` when the introduction server does not know the room. */
  async function direct(code, on, live) {
    const peer = await opened();
    if (!live()) { peer.destroy(); return new Promise(() => {}); }
    return new Promise((ok, no) => {
      const stop = (e) => { clearTimeout(timer); peer.destroy(); no(e); };
      const timer = setTimeout(() => stop(fail('cannot_connect')), timeoutMs);
      let open = false;
      // Once the line is open, trouble with the introduction server no longer matters.
      peer.on('error', (e) => { if (!open) stop(fail(e.type === 'peer-unavailable' ? 'room_not_found' : 'cannot_connect', e.message)); });
      const conn = peer.connect(prefix + code, { reliable: true, serialization: 'json' });
      const link = wire(conn, { message: (l, d) => open && on.message(l, d), close: (l) => (open ? on.close(l) : stop(fail('cannot_connect'))) });
      conn.on('open', () => { clearTimeout(timer); open = true; link.close = () => peer.destroy(); ok(link); });
    });
  }

  return {
    async host(code, on) {
      const canRelay = relay && globalThis.crypto?.subtle;
      let peer = null, trouble;
      try { peer = await opened(prefix + code); } catch (e) { if (e.code === 'code_taken' || !canRelay) throw e; trouble = e; }
      const backup = canRelay ? await relayHost(code, on, relay) : null;
      if (!peer) { // the introduction server is down: the room can still run on the backup route alone
        if (!await Promise.race([backup.ready, new Promise((ok) => setTimeout(ok, timeoutMs, false))])) { backup.close(); throw trouble; }
        return { close: () => backup.close() };
      }
      peer.on('connection', (conn) => { const link = wire(conn, on); conn.on('open', () => on.open(link)); });
      peer.on('error', () => {});
      // Losing the introduction server does not end the match, but new phones need it to join.
      let soon;
      const back = () => { clearTimeout(soon); if (!peer.destroyed && peer.disconnected) peer.reconnect(); };
      peer.on('disconnected', () => { clearTimeout(soon); soon = setTimeout(back, 2000); });
      // Hosts leave the page to text the code. The phone then freezes it and its lines die without a word, so renew them on return.
      let hidden = 0;
      const wake = () => {
        if (document.hidden) { hidden = Date.now(); return; }
        if (!hidden || Date.now() - hidden < 2000) return;
        hidden = 0;
        renew();
      };
      const renew = () => { if (peer.destroyed) return; if (!peer.disconnected) peer.disconnect(); back(); backup?.refresh(); };
      document.addEventListener('visibilitychange', wake);
      addEventListener('online', renew);
      return { close: () => { document.removeEventListener('visibilitychange', wake); removeEventListener('online', renew); clearTimeout(soon); peer.destroy(); backup?.close(); } };
    },

    join(code, on) {
      return new Promise((ok, no) => {
        const start = Date.now();
        let live = true, backup = null, last = fail('cannot_connect'), unknown = false;
        const finish = (settle, value) => { if (!live) return; live = false; clearTimeout(limit); clearTimeout(head); if (value !== backup?.won) backup?.cancel(); settle(value); };
        const limit = setTimeout(() => finish(no, last), joinMs);
        const tryRelay = () => {
          if (!live || backup || !relay || !globalThis.crypto?.subtle) return;
          backup = relayJoin(code, on, relay);
          backup.link.then((link) => { backup.won = link; if (live) finish(ok, link); else link.close(); }, () => {});
        };
        const head = setTimeout(tryRelay, headStartMs);
        const again = () => direct(code, on, () => live).then((link) => { if (live) finish(ok, link); else link.close(); }, (e) => {
          if (!live) return;
          last = e;
          unknown = e.code === 'room_not_found';
          tryRelay();
          // A host whose phone was asleep comes back within seconds, so an unknown code is asked for more than once.
          if (unknown && Date.now() - start > (relay ? notFoundMs : 0)) return finish(no, e);
          if (!relay && !unknown) return finish(no, e);
          setTimeout(() => live && again(), 1500);
        });
        again();
      });
    },
  };
}

/** Same-page network for tests and demos. */
export function memoryNetwork({ delay = 0 } = {}) {
  const rooms = new Map();
  const later = (f) => setTimeout(f, delay);
  return {
    async host(code, on) {
      if (rooms.has(code)) throw fail('code_taken');
      const links = new Set();
      rooms.set(code, { on, links });
      return { close: () => { rooms.delete(code); for (const l of links) l.close(); } };
    },
    async join(code, on) {
      const room = rooms.get(code);
      if (!room) throw fail('room_not_found');
      let open = true;
      const copy = (d) => JSON.parse(JSON.stringify(d));
      const close = () => { if (!open) return; open = false; room.links.delete(a); later(() => { room.on.close(a); on.close(b); }); };
      const a = { send: (d) => { d = copy(d); later(() => open && on.message(b, d)); }, close };
      const b = { send: (d) => { d = copy(d); later(() => open && room.on.message(a, d)); }, close };
      room.links.add(a);
      later(() => room.on.open(a));
      return b;
    },
  };
}
