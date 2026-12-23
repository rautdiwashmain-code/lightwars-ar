// Phone-to-phone links. The host's phone is the hub; every other phone connects to it by room code.
// A network has host(code, on) and join(code, on), where `on` gets open(link), message(link, data), close(link).
// A link has send(data) and close().

const LETTERS = 'BCDFGHJKLMNPQRSTVWXZ'; // no vowels, so codes never spell words
export const makeCode = () => Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => LETTERS[n % LETTERS.length]).join('');
export const cleanCode = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
const fail = (code, message = code) => Object.assign(new Error(message), { code });

/** WebRTC through the public PeerJS introduction server. Game traffic then goes between the phones. */
export function peerNetwork({ assetBase, prefix = 'lightwars-ar-', options = {}, timeoutMs = 10000 } = {}) {
  let lib;
  const load = () => (lib ??= new Promise((ok, no) => {
    if (globalThis.Peer) return ok();
    const s = document.createElement('script');
    s.src = assetBase + 'peerjs.min.js';
    s.onload = ok;
    s.onerror = () => { lib = null; no(fail('offline', 'could not load the network library')); };
    document.head.append(s);
  }));
  const wrap = (conn) => ({ send: (d) => conn.open && conn.send(d), close: () => conn.close() });
  const wire = (conn, on) => {
    const link = wrap(conn);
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
  return {
    async host(code, on) {
      const peer = await opened(prefix + code);
      peer.on('connection', (conn) => { const link = wire(conn, on); conn.on('open', () => on.open(link)); });
      peer.on('error', () => {});
      // Losing the introduction server does not end the match, but new phones need it to join.
      peer.on('disconnected', () => setTimeout(() => !peer.destroyed && peer.reconnect(), 2000));
      return { close: () => peer.destroy() };
    },
    async join(code, on) {
      const peer = await opened();
      return new Promise((ok, no) => {
        const conn = peer.connect(prefix + code, { reliable: true, serialization: 'json' });
        const stop = (e) => { clearTimeout(timer); peer.destroy(); no(e); };
        const timer = setTimeout(() => stop(fail('cannot_connect')), timeoutMs);
        peer.on('error', (e) => stop(fail(e.type === 'peer-unavailable' ? 'room_not_found' : 'cannot_connect', e.message)));
        const link = wire(conn, on);
        conn.on('open', () => { clearTimeout(timer); ok({ ...link, close: () => peer.destroy() }); });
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
