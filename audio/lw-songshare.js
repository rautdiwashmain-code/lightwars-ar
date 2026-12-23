/*
 * The host's song on friends' phones, only while they are in the host's room.
 * The file goes straight from phone to phone on its own link, apart from hits and voice. A friend's
 * phone holds it in memory, never saves it, and forgets it on leaving the room.
 *
 *   const share = LWSongShare.create({ pvp, music })     music is what LWMySong.create returned
 *   share.destroy()                                      when friends mode closes
 *
 * Phones in one room would sound like an echo if they drifted, so each friend keeps asking the host
 * where the song is and gently catches up.
 */
(function (root) {
  'use strict';
  const PIECE = 16384, ROOM = 256 * 1024, FAST = 2.5e6, GENTLE = 4e5, MAX = 80e6, SETUP_MS = 15000;
  const STUN = [{ urls: 'stun:stun.l.google.com:19302' }];

  function create({ pvp, music, config } = {}) {
    if (!root.RTCPeerConnection || !pvp || !pvp.voice || !music || !music.guest) return null;
    const audio = root.LWAudio;
    const out = new Map(); // host: friend id -> link
    let from = null;       // friend: { link, meta, parts, got, song }
    let refusedBy = null;  // friend: the host whose song was turned down for this phone's own choice
    let dead = false;
    const say = (id, m) => pvp.voice(id, m);
    const servers = () => (root.peerjs && root.peerjs.util && root.peerjs.util.defaultConfig && root.peerjs.util.defaultConfig.iceServers) || STUN;

    function link(id, sid) {
      const pc = new root.RTCPeerConnection(config || { iceServers: servers() });
      const l = { id, sid, pc, ch: null, waiting: [], ready: false, since: Date.now(), tries: 0 };
      pc.onicecandidate = (e) => { if (e.candidate) say(id, { k: 'song-ice', sid, ice: e.candidate.toJSON() }); };
      return l;
    }
    function drop(l) { if (!l) return; if (l.ch) l.ch.onmessage = l.ch.onopen = null; l.pc.onicecandidate = l.pc.ondatachannel = null; l.pc.close(); }
    async function late(l) { l.ready = true; for (const ice of l.waiting.splice(0)) await l.pc.addIceCandidate(ice).catch(() => {}); }

    // ---- host ----
    async function offer(id, song, tries) {
      const l = link(id, Math.random().toString(36).slice(2));
      l.song = song; l.sentTo = 0; l.tries = tries; out.set(id, l);
      try { song.data = song.data || await song.blob.arrayBuffer(); } catch (e) { l.refused = true; return; }
      if (dead || out.get(id) !== l) return;
      l.ch = l.pc.createDataChannel('song'); l.ch.binaryType = 'arraybuffer';
      l.ch.onmessage = (e) => {
        if (e.data === 'have') l.sentTo = song.data.byteLength;
        else if (e.data === 'go') l.going = true;
        else if (typeof e.data === 'string' && e.data[0] === '?') { const s = audio.state; l.ch.send(JSON.stringify({ q: e.data.slice(1), at: s.ownPlaying ? s.ownAt : null })); }
      };
      try {
        await l.pc.setLocalDescription(await l.pc.createOffer());
        say(id, { k: 'song-offer', sid: l.sid, sdp: l.pc.localDescription.sdp, meta: { id: song.id, size: song.data.byteLength, type: song.blob.type, start: song.start } });
      } catch (e) { console.warn('[song] link failed', e); drop(l); }
    }
    function pump() { // small steps, so hits and voice keep their share of the connection
      if (dead) return;
      const live = pvp.state && pvp.state.phase === 'live', busy = [...out.values()].filter((l) => l.going && l.ch && l.ch.readyState === 'open' && l.sentTo < l.song.data.byteLength);
      for (const l of busy) {
        let left = (live ? GENTLE : FAST) * 0.05 / busy.length;
        while (left > 0 && l.sentTo < l.song.data.byteLength && l.ch.bufferedAmount < ROOM) {
          const end = Math.min(l.sentTo + PIECE, l.song.data.byteLength);
          l.ch.send(l.song.data.slice(l.sentTo, end)); left -= end - l.sentTo; l.sentTo = end;
        }
      }
    }

    // ---- friend ----
    async function take(id, m) {
      const meta = m.meta || {};
      if (!(meta.size > 0 && meta.size <= MAX) || typeof m.sdp !== 'string') return;
      if (!music.wantsGuest) { refusedBy = id; return say(id, { k: 'song-no', sid: m.sid }); }
      refusedBy = null;
      const known = from && from.song && from.meta.id === meta.id ? from.song : null;
      if (from) { drop(from.link); clearInterval(from.timer); }
      const l = link(id, m.sid), f = from = { link: l, meta, parts: [], got: 0, song: known, timer: 0 };
      l.pc.ondatachannel = (e) => {
        l.ch = e.channel; l.ch.binaryType = 'arraybuffer';
        const begin = () => { l.ch.send(known ? 'have' : 'go'); if (known) follow(f); };
        l.ch.onmessage = (ev) => {
          if (typeof ev.data === 'string') return position(f, ev.data);
          if (f.song) return;
          f.parts.push(ev.data); f.got += ev.data.byteLength;
          if (f.got >= meta.size) {
            f.song = new root.Blob(f.parts, { type: /^(audio|video)\/[\w.+-]+$/.test(meta.type) ? meta.type : 'audio/mpeg' }); f.parts = [];
            f.begin = (at) => { f.begin = null; if (f === from) music.guest({ blob: f.song, start: Math.max(0, +meta.start || 0), at }); };
            setTimeout(() => f.begin && f.begin(), 500); // no answer about the place: play from the start point
            follow(f, true);
          }
        };
        if (l.ch.readyState === 'open') begin(); else l.ch.onopen = begin;
      };
      try {
        await l.pc.setRemoteDescription({ type: 'offer', sdp: m.sdp });
        await l.pc.setLocalDescription(await l.pc.createAnswer());
        say(id, { k: 'song-answer', sid: m.sid, sdp: l.pc.localDescription.sdp });
        await late(l);
      } catch (e) { console.warn('[song] link failed', e); }
    }
    function follow(f, first) {
      const ask = () => { if (f.link.ch && f.link.ch.readyState === 'open' && (first || music.playing === 'friend')) f.link.ch.send('?' + performance.now().toFixed(1)); };
      ask(); first = false; f.timer = setInterval(ask, 1000);
    }
    function position(f, text) {
      let m; try { m = JSON.parse(text); } catch (e) { return; }
      const trip = performance.now() - m.q, s = audio.state;
      if (f.begin) return f.begin(typeof m.at === 'number' && trip < 400 ? m.at + trip / 2000 + 0.25 : undefined); // loading takes a moment
      if (f !== from || music.playing !== 'friend' || typeof m.at !== 'number' || !s.ownPlaying || s.ownSeeking || !(trip >= 0 && trip < 400)) return;
      const late_ = m.at + trip / 2000 - s.ownAt; // seconds this phone is behind
      if (Math.abs(late_) > 0.6) audio.songControl({ seek: m.at + trip / 2000 + 0.1, rate: 1 }); // 0.1: a jump takes a moment
      else audio.songControl({ rate: Math.abs(late_) < 0.03 ? 1 : 1 + Math.max(-0.05, Math.min(0.05, late_ * 0.5)) });
    }
    function forget() { if (!from) return; drop(from.link); clearInterval(from.timer); from = null; music.guest(null); }

    // ---- both ----
    async function heard({ from: id, data: m }) {
      if (dead || !m || typeof m.k !== 'string' || !m.k.startsWith('song-')) return;
      const s = pvp.state; if (!s || !s.players.some((p) => p.id === id) || id === s.me) return;
      if (m.k === 'song-offer' && !s.isHost) return take(id, m);
      if (m.k === 'song-stop' && !s.isHost && from && from.link.id === id) return forget();
      if (m.k === 'song-ask' && s.isHost) { const o = out.get(id); if (o) { drop(o); out.delete(id); } return tick(); }
      const l = s.isHost ? out.get(id) : from && from.link;
      if (!l || l.sid !== m.sid) return;
      if (m.k === 'song-no') l.refused = true;
      else if (m.k === 'song-answer' && s.isHost) { try { await l.pc.setRemoteDescription({ type: 'answer', sdp: m.sdp }); await late(l); } catch (e) { console.warn('[song] link failed', e); } }
      else if (m.k === 'song-ice' && m.ice) { if (l.ready) l.pc.addIceCandidate(m.ice).catch(() => {}); else l.waiting.push(m.ice); }
    }
    function tick() {
      if (dead) return;
      const s = pvp.state;
      if (!s) { for (const l of out.values()) drop(l); out.clear(); return forget(); }
      if (s.isHost) {
        const song = music.current, here = new Set(s.players.filter((p) => p.id !== s.me && p.online !== false).map((p) => p.id));
        for (const [id, l] of out) {
          const st = l.pc.connectionState, broken = !l.refused && (st === 'failed' || st === 'closed' || (st !== 'connected' && st !== 'disconnected' && Date.now() - l.since > SETUP_MS));
          if (here.has(id) && song && l.song.id === song.id && !broken) continue;
          if (broken && here.has(id) && song && l.tries >= 3) { l.refused = true; continue; } // weak link: they keep their own music
          drop(l); out.delete(id);
          if (!song && here.has(id)) say(id, { k: 'song-stop' });
          if (broken && song && here.has(id)) offer(id, song, l.tries + 1);
        }
        if (song) for (const id of here) if (!out.has(id)) offer(id, song, 0);
      } else if (refusedBy && music.wantsGuest) { say(refusedBy, { k: 'song-ask' }); refusedBy = null; }
    }

    const off = pvp.on('voice', heard), timer = setInterval(tick, 1000), mover = setInterval(pump, 50);
    tick();
    return {
      destroy() { if (dead) return; dead = true; if (off) off(); clearInterval(timer); clearInterval(mover); for (const l of out.values()) drop(l); out.clear(); forget(); },
      get stats() { return { sent: [...out.values()].map((l) => l.sentTo), got: from ? from.got : 0, playing: music.playing }; },
    };
  }
  root.LWSongShare = { create };
})(typeof window !== 'undefined' ? window : globalThis);
