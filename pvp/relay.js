// The backup route: when two phones cannot open a direct line, the room's messages go through a free public
// message server (MQTT over a secure web socket, no account). Everyone can listen in on such a server, so every message is
// locked: the two phones agree on a fresh key (ECDH), mixed with the room code, and send nothing readable but that handshake.

export const SERVERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
const HI = 1, YES = 2, DATA = 3, MAX_LINKS = 12, QUIET_MS = 15000, PACK_MS = 50;
const utf8 = new TextEncoder(), text = new TextDecoder();
const join = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};
const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
const randomId = () => hex(crypto.getRandomValues(new Uint8Array(8)));

// ---- a very small MQTT 3.1.1 client: subscribe and publish, at most once ----
const str = (s) => { const b = utf8.encode(s); return join([b.length >> 8, b.length & 255], b); };
function packet(type, ...parts) {
  const body = join(...parts), size = [];
  let n = body.length;
  do { size.push((n % 128) | (n > 127 ? 128 : 0)); n = Math.floor(n / 128); } while (n);
  return join([type], size, body);
}

/** Stays connected until close(). onMessage(topic, bytes); onReady() after every (re)connection. */
function mqtt(url, topic, { onMessage, onReady = () => {} }) {
  let ws, timer, again, heard = 0, ready = false, stopped = false, wait = 1000;
  const put = (bytes) => { if (ws?.readyState === 1) ws.send(bytes); };
  function lost(socket) {
    if (socket !== ws) return;
    ready = false;
    ws = null;
    clearInterval(timer);
    try { socket.close(); } catch { /* already gone */ }
    if (!stopped) { clearTimeout(again); again = setTimeout(open, wait); wait = Math.min(wait * 2, 15000); }
  }
  function open() {
    clearTimeout(again);
    let socket, rest = new Uint8Array(0);
    try { socket = new WebSocket(url, 'mqtt'); } catch { return; }
    ws = socket;
    socket.binaryType = 'arraybuffer';
    heard = Date.now();
    timer = setInterval(() => {
      const quiet = Date.now() - heard;
      if (quiet > (ready ? 40000 : 10000)) lost(socket);
      else if (ready && quiet > 15000) put(packet(0xc0));
    }, 5000);
    socket.onopen = () => put(packet(0x10, str('MQTT'), [4, 2, 0, 60], str('lw' + randomId())));
    socket.onclose = socket.onerror = () => lost(socket);
    socket.onmessage = (e) => {
      if (socket !== ws) return;
      heard = Date.now();
      rest = join(rest, new Uint8Array(e.data));
      for (;;) {
        let size = 0, at = 1, shift = 0;
        for (;; at++, shift += 7) {
          if (at >= rest.length || at > 4) break;
          size += (rest[at] & 127) * 2 ** shift;
          if (!(rest[at] & 128)) { at++; shift = -1; break; }
        }
        if (shift !== -1 || rest.length < at + size) return;
        const type = rest[0] >> 4, body = rest.slice(at, at + size);
        rest = rest.slice(at + size);
        if (type === 2) { if (body[1]) return lost(socket); put(packet(0x82, [0, 1], str(topic), [0])); }
        else if (type === 9) { ready = true; wait = 1000; onReady(); }
        else if (type === 3) { const n = body[0] * 256 + body[1]; onMessage(text.decode(body.subarray(2, 2 + n)), body.subarray(2 + n)); }
      }
    };
  }
  open();
  return {
    publish(to, bytes) { if (ready) put(packet(0x30, str(to), bytes)); },
    /** After the phone was asleep: a socket can look open and be dead. */
    refresh() { if (stopped) return; if (ws) { const old = ws; wait = 0; lost(old); wait = 1000; } else { clearTimeout(again); open(); } },
    close() { stopped = true; clearTimeout(again); put(packet(0xe0)); if (ws) lost(ws); },
  };
}

// ---- keys ----
const CURVE = { name: 'ECDH', namedCurve: 'P-256' };
const newPair = () => crypto.subtle.generateKey(CURVE, false, ['deriveBits']);
const publicOf = async (pair) => new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
async function agree(pair, theirs, code, id) {
  const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', theirs, CURVE, false, []) }, pair.privateKey, 256);
  const base = await crypto.subtle.importKey('raw', shared, 'HKDF', false, ['deriveKey']);
  const key = (way) => crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: utf8.encode(code + ' ' + id), info: utf8.encode(way) }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  return { toGuest: await key('to guest'), toHost: await key('to host') };
}
const nonce = (n) => { const b = new Uint8Array(12); new DataView(b.buffer).setBigUint64(4, BigInt(n)); return b; };

/** One locked line. Messages are packed together for a moment, numbered, and never accepted twice. */
function line({ out, into, publish, onData, onEnd }) {
  let packing = [], timer = null, sent = 0, got = 0, open = true, sending = Promise.resolve(), reading = Promise.resolve();
  const flush = () => {
    clearTimeout(timer);
    timer = null;
    if (!packing.length) return;
    const plain = utf8.encode(JSON.stringify(packing)), n = ++sent;
    packing = [];
    sending = sending.then(async () => {
      const locked = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce(n) }, out, plain));
      publish(join([DATA], nonce(n).subarray(4), locked));
    }).catch(() => {});
  };
  const end = () => { if (!open) return; open = false; clearInterval(watch); onEnd(link); };
  const link = {
    via: 'relay', heard: Date.now(),
    send(d) { if (!open) return; packing.push(d); timer ??= setTimeout(flush, PACK_MS); },
    close() { if (!open) return; packing.push({ relay: 'bye' }); flush(); end(); return sending; },
  };
  const watch = setInterval(() => { if (Date.now() - link.heard > QUIET_MS) end(); }, 3000);
  link.read = (bytes) => {
    reading = reading.then(async () => {
      if (!open || bytes.length < 25) return;
      const n = Number(new DataView(bytes.buffer, bytes.byteOffset + 1, 8).getBigUint64(0));
      if (n <= got) return;
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce(n) }, into, bytes.subarray(9));
      got = n;
      link.heard = Date.now();
      for (const d of JSON.parse(text.decode(plain))) { if (d?.relay === 'bye') return end(); if (open) onData(link, d); }
    }).catch(() => {}); // not from our friend: ignored
  };
  return link;
}

async function roomTopic(code) {
  return 'lwar1/' + hex(new Uint8Array(await crypto.subtle.digest('SHA-256', utf8.encode('lightwars room ' + code)))).slice(0, 24);
}

/** The host listens on every server, so a guest can use whichever one works for them. */
export async function relayHost(code, on, { servers = SERVERS } = {}) {
  const room = await roomTopic(code), links = new Map();
  let closed = false, up;
  const ready = new Promise((ok) => { up = ok; });
  const hello = async (server, id, theirs) => {
    let seat = links.get(id);
    if (!seat) {
      if (links.size >= MAX_LINKS) return;
      seat = { server };
      links.set(id, seat);
      try {
        const pair = await newPair(), keys = await agree(pair, theirs, code, id);
        // The proof shows the guest that this phone knows the room code.
        const proof = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce(0) }, keys.toGuest, utf8.encode('welcome')));
        seat.yes = join([YES], await publicOf(pair), proof);
        if (closed) return;
        seat.link = line({ out: keys.toGuest, into: keys.toHost, publish: (b) => server.publish(`${room}/g/${id}`, b), onData: on.message, onEnd: (l) => { links.delete(id); on.close(l); } });
        on.open(seat.link);
      } catch { links.delete(id); return; }
    }
    if (seat.yes && seat.server === server) server.publish(`${room}/g/${id}`, seat.yes);
  };
  const lines = servers.map((url) => {
    const server = mqtt(url, `${room}/h/+`, {
      onReady: () => up(true),
      onMessage(topic, bytes) {
        const id = topic.split('/').pop();
        if (bytes[0] === HI && bytes.length === 66 && /^[0-9a-f]{16}$/.test(id)) hello(server, id, bytes.slice(1));
        else if (bytes[0] === DATA) links.get(id)?.link?.read(bytes);
      },
    });
    return server;
  });
  return {
    ready, // true once a server has taken the room
    refresh: () => lines.forEach((s) => s.refresh()),
    async close() { closed = true; await Promise.all([...links.values()].map((s) => s.link?.close())); lines.forEach((s) => s.close()); },
  };
}

/** Knocks on every server until the host answers. Rejects never; cancel() gives up. */
export function relayJoin(code, on, { servers = SERVERS } = {}) {
  const id = randomId();
  let done = false, lines = [], knock, reached = false;
  const cancel = () => { if (done) return; done = true; clearInterval(knock); lines.forEach((s) => s.close()); };
  const link = (async () => {
    const room = await roomTopic(code), pair = await newPair(), hi = join([HI], await publicOf(pair));
    if (done) return new Promise(() => {});
    return new Promise((ok) => {
      const ask = (server) => { if (!done) server.publish(`${room}/h/${id}`, hi); };
      lines = servers.map((url) => {
        let mine = null, busy = false;
        const server = mqtt(url, `${room}/g/${id}`, {
          onReady() { reached = true; ask(server); },
          async onMessage(_, bytes) {
            if (bytes[0] === DATA) return mine?.read(bytes);
            if (bytes[0] !== YES || bytes.length !== 89 || done || busy) return;
            busy = true;
            try {
              const keys = await agree(pair, bytes.slice(1, 66), code, id);
              await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce(0) }, keys.toGuest, bytes.slice(66));
              if (done) return;
              done = true;
              clearInterval(knock);
              for (const s of lines) if (s !== server) s.close();
              mine = line({ out: keys.toHost, into: keys.toGuest, publish: (b) => server.publish(`${room}/h/${id}`, b), onData: on.message, onEnd: (l) => { setTimeout(() => server.close(), 300); on.close(l); } });
              ok(mine);
            } catch { /* not our host */ } finally { busy = false; }
          },
        });
        return server;
      });
      knock = setInterval(() => lines.forEach(ask), 1500);
    });
  })();
  return { link, cancel, reached: () => reached };
}
