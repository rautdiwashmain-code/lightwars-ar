/*
 * Lightwars voice chat: friends in the same room talk to each other, straight from phone to phone.
 * Plain script, sets window.LWVoice. Free: no voice server. The room's own link introduces the phones.
 *
 *   const voice = LWVoice.create({ pvp, button, chips, session, onTalk, note });
 *   mountLobby(div, pvp, { extra: voice.panel });   // mic button and friends list for the lobby and results
 *   voice.destroy();                                // when friends mode closes
 *
 * pvp      needs state, on('state'|'voice'), voice(toId, data). patch_pvp.py adds the last two.
 * button   the mic button in the game HUD. chips: an empty element there that shows who is talking.
 * session  called with 'play-and-record' before the mic opens and 'playback' after it closes (LWAudio.session).
 * onTalk   called with true or false when a friend starts or stops talking, to turn the music down.
 * note     shows a short message to the player.
 *
 * Rules: the mic starts off and opens only on a tap. While a team match runs, only teammates get the sound; the
 * check is made before sending and again on arrival. Leaving the room or hiding the page closes the mic.
 */
(function (root) {
  'use strict';
  const STUN = [{ urls: 'stun:stun.l.google.com:19302' }];
  const LOUD = 0.012, SETUP_MS = 15000;
  const ICON = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="2.500" width="6" height="11" rx="3" fill="currentColor"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3.500"/><path class="off" d="M4 3l16 18"/></svg>';
  const CSS = `.lwv-on .off{display:none}.lwv{display:grid;gap:10px}.lwl .lwv .lwv-mic{display:flex;align-items:center;justify-content:center;gap:10px;width:100%}
.lwl .lwv .lwv-on{border-color:var(--lime);color:var(--lime)}.lwv-list{display:flex;flex-wrap:wrap;gap:8px}
.lwl .lwv-list button[aria-pressed=true]{border-color:var(--line);box-shadow:none;opacity:.6;text-decoration:line-through}
.lwl .lwv-list .lwv-talk{border-color:var(--lime);box-shadow:inset 0 0 0 1px var(--lime)}
.lwv-chip{display:block;width:max-content;max-width:42vw;margin-left:auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:600 15px/1.2 Saira,system-ui,sans-serif;color:#d2ff3c;background:#0b110f99;border-radius:6px;padding:5px 9px;margin-top:6px}`;
  const supported = () => !!(root.RTCPeerConnection && root.navigator.mediaDevices?.getUserMedia);

  function create({ pvp, button, chips, session = () => {}, onTalk = () => {}, note = () => {}, config } = {}) {
    if (!supported() || !pvp?.voice) return null;
    const doc = root.document, friends = new Map(), silenced = new Set(); // friends: id -> {id, link, told, mic, talk, ...}
    let mic = null, opening = false, talking = false, dead = false, shown = '';

    const style = doc.createElement('style');
    style.textContent = CSS;
    doc.head.append(style);
    const panel = doc.createElement('div'), big = doc.createElement('button'), list = doc.createElement('div'), tip = doc.createElement('p');
    panel.className = 'lwv'; list.className = 'lwv-list';
    panel.append(big, list, tip);
    big.onclick = () => setMic(!mic);
    if (button) button.onclick = () => setMic(!mic);

    // ---- who may hear whom ----
    const inTeamMatch = (s) => !!s.teams && (s.phase === 'countdown' || s.phase === 'live');
    function allowed(id) {
      const s = pvp.state, me = s?.players.find((p) => p.id === s.me), p = s?.players.find((q) => q.id === id);
      return !!(me && p && p.online !== false && (!inTeamMatch(s) || p.team === me.team));
    }

    // ---- one direct link per friend; the player with the lower id makes the offer ----
    function dial(f, sid) {
      hangUp(f);
      const servers = root.peerjs?.util?.defaultConfig?.iceServers || STUN;
      const pc = new root.RTCPeerConnection(config || { iceServers: servers });
      const l = f.link = { pc, sid, waiting: [], since: Date.now(), sent: null };
      const send = (data) => pvp.voice(f.id, { ...data, sid });
      pc.onicecandidate = (e) => { if (e.candidate) send({ k: 'ice', ice: e.candidate.toJSON() }); };
      pc.ontrack = (e) => {
        l.receiver = e.receiver;
        l.audio = doc.createElement('audio');
        l.audio.autoplay = true;
        l.audio.setAttribute('playsinline', '');
        l.audio.muted = true; // tick() opens it
        l.audio.srcObject = new root.MediaStream([e.track]);
        tick();
      };
      return { l, send };
    }
    function hangUp(f) {
      const l = f.link;
      f.link = null;
      f.talk = false;
      if (!l) return;
      l.pc.onicecandidate = l.pc.ontrack = null;
      l.pc.close();
      if (l.audio) { l.audio.pause(); l.audio.srcObject = null; }
    }
    async function offer(f) {
      const { l, send } = dial(f, Math.random().toString(36).slice(2));
      try {
        l.tx = l.pc.addTransceiver('audio', { direction: 'sendrecv' });
        await l.pc.setLocalDescription(await l.pc.createOffer());
        send({ k: 'offer', sdp: l.pc.localDescription.sdp });
      } catch (e) { fault(f, l, e); }
    }
    async function answer(f, m) {
      const { l, send } = dial(f, m.sid);
      try {
        await l.pc.setRemoteDescription({ type: 'offer', sdp: m.sdp });
        l.tx = l.pc.getTransceivers()[0];
        l.tx.direction = 'sendrecv';
        await l.pc.setLocalDescription(await l.pc.createAnswer());
        send({ k: 'answer', sdp: l.pc.localDescription.sdp });
        await late(l);
      } catch (e) { fault(f, l, e); }
    }
    async function late(l) {
      l.ready = true;
      for (const ice of l.waiting.splice(0)) await l.pc.addIceCandidate(ice).catch(() => {});
    }
    function fault(f, l, e) { if (f.link === l) { console.warn('[voice] link failed', e); hangUp(f); f.retryAt = Date.now() + 3000; } }

    async function heard({ from, data: m }) {
      const s = pvp.state;
      if (dead || !m || !s?.players.some((p) => p.id === from) || from === s.me) return;
      const f = friend(from), l = f.link;
      if (m.k === 'mic') { f.mic = !!m.on; draw(); } else if (m.k === 'offer' && from < s.me && typeof m.sdp === 'string') await answer(f, m);
      else if (!l || l.sid !== m.sid) return;
      else if (m.k === 'answer') {
        try { await l.pc.setRemoteDescription({ type: 'answer', sdp: m.sdp }); await late(l); } catch (e) { fault(f, l, e); }
      } else if (m.k === 'ice' && m.ice) { if (l.ready) l.pc.addIceCandidate(m.ice).catch(() => {}); else l.waiting.push(m.ice); }
      tick();
    }
    const friend = (id) => { if (!friends.has(id)) friends.set(id, { id, link: null, told: false, mic: false, talk: false, retryAt: 0 }); return friends.get(id); };

    // ---- the regular check: who is here, who gets my voice, who is talking ----
    function tick() {
      if (dead) return;
      const s = pvp.state, here = new Set((s?.players || []).filter((p) => p.id !== s.me && p.online !== false).map((p) => p.id));
      for (const [id, f] of friends) if (!here.has(id)) { hangUp(f); friends.delete(id); }
      if (!s && (mic || opening)) setMic(false);
      for (const id of here) {
        const f = friend(id), l = f.link, state = l?.pc.connectionState;
        if (l && (state === 'failed' || state === 'closed' || (state !== 'connected' && Date.now() - l.since > SETUP_MS && state !== 'disconnected'))) { hangUp(f); f.retryAt = Date.now() + 3000; }
        if (!f.link && s.me < id && Date.now() >= f.retryAt) offer(f);
        if (f.told !== !!mic) { f.told = !!mic; pvp.voice(id, { k: 'mic', on: f.told }); }
        route(f);
      }
      const any = [...friends.values()].some((f) => f.talk);
      if (any !== talking) onTalk(talking = any);
      draw();
    }
    function route(f) {
      const l = f.link, ok = allowed(f.id);
      if (!l) return;
      const track = ok ? mic : null;
      if (l.tx && l.sent !== track) { l.sent = track; l.tx.sender.replaceTrack(track).catch(() => { l.sent = undefined; }); }
      if (!l.audio) return;
      l.audio.muted = !ok || silenced.has(f.id);
      if (l.audio.paused && f.mic) l.audio.play().catch(() => {}); // refused until a tap: tried again on the next one
      const src = l.receiver.getSynchronizationSources?.()[0], now = Date.now();
      if (src && src.timestamp !== l.stamp) { l.stamp = src.timestamp; l.fresh = now; }
      if (src && now - l.fresh < 500 && src.audioLevel > LOUD) l.loudAt = now;
      f.talk = !l.audio.muted && now - (l.loudAt || 0) < 600; // hold through the gaps between words
    }

    // ---- my mic ----
    async function setMic(on) {
      if (!on) {
        opening = false;
        if (mic) { mic.onended = null; mic.enabled = false; mic.stop(); mic = null; session('playback'); }
        return void tick();
      }
      if (mic || opening || !pvp.state) return;
      opening = true;
      draw();
      session('play-and-record');
      let track = null, why = null;
      try {
        track = (await root.navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })).getAudioTracks()[0];
      } catch (e) { why = e; }
      if (!opening || dead || !pvp.state) { track?.stop(); if (!mic) session('playback'); opening = false; return void draw(); }
      opening = false;
      if (!track) {
        session('playback');
        tell(why?.name === 'NotAllowedError' ? 'The mic is blocked. Allow the microphone for this page in your browser, then tap again.' : 'No mic found. Close other apps that use it, then tap again.');
        return void draw();
      }
      mic = track;
      mic.onended = () => setMic(false); // a phone call or the system took it
      tell('');
      tick();
    }
    let trouble = '';
    function tell(text) { trouble = text; if (text) note(text); }

    // ---- what the player sees ----
    function draw() {
      const s = pvp.state, on = !!mic, names = (s?.players || []).filter((p) => friends.has(p.id)).map((p) => ({ id: p.id, name: p.name, ...pick(friends.get(p.id)), quiet: silenced.has(p.id), ok: allowed(p.id) }));
      const key = JSON.stringify([on, opening, names, trouble, !!s?.teams, s?.phase]);
      if (key === shown) return;
      shown = key;
      for (const b of [big, button]) if (b) { b.classList.toggle('lwv-on', on); b.setAttribute('aria-label', on ? 'Turn mic off' : 'Turn mic on'); b.setAttribute('aria-pressed', String(on)); }
      big.className = 'lwv-mic' + (on ? ' lwv-on' : '');
      big.innerHTML = ICON;
      big.append(opening ? 'Opening mic' : on ? 'Mic on. Tap to turn off' : 'Talk to friends: turn mic on');
      if (button && !button.firstElementChild) button.innerHTML = ICON;
      list.replaceChildren(...names.map((n) => {
        const b = doc.createElement('button');
        b.textContent = n.name + (n.quiet ? ' muted' : n.talk ? ' talking' : n.mic ? ' mic on' : ' mic off');
        b.className = n.talk ? 'lwv-talk' : '';
        b.setAttribute('aria-pressed', String(n.quiet));
        b.setAttribute('aria-label', (n.quiet ? 'Unmute ' : 'Mute ') + n.name);
        b.onclick = () => { if (!silenced.delete(n.id)) silenced.add(n.id); tick(); };
        return b;
      }));
      tip.textContent = trouble || (names.length ? 'Tap a name to mute them.' : '') + (s?.teams ? ' During the match only your team hears you.' : '');
      chips?.replaceChildren(...names.filter((n) => n.talk).map((n) => { const c = doc.createElement('span'); c.className = 'lwv-chip'; c.textContent = n.name; return c; }));
    }
    const pick = ({ mic: m, talk }) => ({ mic: m, talk });

    const offs = [pvp.on('voice', heard), pvp.on('state', tick)], timer = setInterval(tick, 100);
    const tapped = () => { for (const f of friends.values()) if (f.link?.audio?.paused) f.link.audio.play().catch(() => {}); };
    const hidden = () => { if (doc.hidden && (mic || opening)) { setMic(false); } };
    doc.addEventListener('click', tapped, true);
    doc.addEventListener('visibilitychange', hidden);
    draw();
    return {
      panel, setMic,
      get on() { return !!mic; },
      destroy() {
        if (dead) return;
        setMic(false);
        dead = true;
        clearInterval(timer);
        offs.forEach((f) => f());
        for (const f of friends.values()) hangUp(f);
        friends.clear();
        if (talking) onTalk(false);
        doc.removeEventListener('click', tapped, true);
        doc.removeEventListener('visibilitychange', hidden);
        chips?.replaceChildren(); panel.remove(); style.remove();
      },
    };
  }
  root.LWVoice = { create, supported };
})(window);
