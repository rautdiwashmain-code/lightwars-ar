/*
 * Music chooser: the player's own song, the game's music, or whatever their music app is playing.
 *
 * The song file is read from the phone and kept in this browser's own storage (IndexedDB). It is
 * never uploaded to any site and never part of a saved clip (clips have no sound).
 *
 *   const music = LWMySong.create({ buttons: [el, ...], note: text => {} })
 *   music.open()
 *   music.current          this phone's song while it is the choice: { id, blob, start }, else null
 *   music.guest({ blob, start } | null)   a song lent by the host of a room (lw-songshare.js). It plays
 *                          instead of the game's music, is never saved, and the player can turn it off
 *
 * Each button opens the screen and shows the current choice. Load after lightwars-audio.js.
 */
(function (root) {
  'use strict';
  const doc = root.document, KEY = 'lw-music-2', START = 'lw-song-start', MAX = 80e6;
  const TYPES = { mp3: 'audio/mpeg', m4a: 'audio/mp4', mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', aac: 'audio/aac', wav: 'audio/wav', flac: 'audio/flac', ogg: 'audio/ogg' };
  const LABEL = { mine: 'my song', game: 'game music', app: 'my music app', friend: 'friend’s song' };
  const get = (k) => { try { return root.localStorage.getItem(k); } catch (e) { return null; } };
  const set = (k, v) => { try { root.localStorage.setItem(k, v); } catch (e) { /* private mode */ } };
  const clock = (s) => { s = Math.max(0, s || 0); return Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0'); };

  function db(mode, work) {
    return new Promise((ok, no) => {
      const open = root.indexedDB.open('lw-music', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('songs');
      open.onerror = () => no(open.error);
      open.onsuccess = () => {
        const t = open.result.transaction('songs', mode), q = work(t.objectStore('songs'));
        t.oncomplete = () => { open.result.close(); ok(q.result); };
        t.onerror = t.onabort = () => { open.result.close(); no(t.error); };
      };
    });
  }

  function el(tag, props, ...kids) {
    const e = Object.assign(doc.createElement(tag), props);
    e.append(...kids.filter(Boolean));
    return e;
  }

  const CSS = `
.lwm{position:fixed;inset:0;z-index:8;overflow-y:auto;touch-action:pan-y;background:var(--bg,#0b110f);color:var(--ink,#f4f7ef);padding:max(20px,var(--t,20px)) var(--r,16px) max(20px,var(--b,20px)) var(--l,16px)}
.lwm>div{max-width:460px;margin:0 auto;display:grid;gap:18px}.lwm h2{font-size:60px;color:var(--you,#d2ff3c)}.lwm p{margin:0}.lwm .dim{color:var(--dim,#a9b5ab);font-size:15px}
.lwm button{touch-action:manipulation}.lwm section{display:grid;gap:12px}.lwm .name{font-weight:600;font-size:18px;overflow-wrap:anywhere}
.lwm input[type=range]{width:100%;height:44px;margin:0;accent-color:var(--you,#d2ff3c);touch-action:none}
.lwm .time{display:flex;justify-content:space-between;font-variant-numeric:tabular-nums}.lwm .row{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.lwm .pick{text-align:left;padding:12px 16px;display:grid;gap:2px;border:1.5px solid #ffffff40;border-radius:6px;font-weight:600}.lwm .pick small{font-weight:400;font-size:14px;color:var(--dim,#a9b5ab);line-height:1.35}
.lwm .pick[aria-pressed=true]{border-color:var(--you,#d2ff3c);box-shadow:inset 0 0 0 1px var(--you,#d2ff3c)}`;

  function create(opts) {
    const audio = root.LWAudio, buttons = (opts && opts.buttons) || [];
    if (!audio || !audio.song) return null;
    let song = null;   // { name, url }
    let choice = ['mine', 'app'].includes(get(KEY)) ? get(KEY) : 'game';
    let lent = null, lentOff = false; // { url, start } from the room's host
    let start = Math.max(0, parseFloat(get(START)) || 0);
    let trouble = '', busy = false, wasPlaying = false, dragging = false, timer = 0, dirty = false;

    audio.setMuted(get('lw-mute') === '1'); // the first tap must respect it too

    function apply() {
      const now = playing();
      audio.otherApp(now === 'app');
      if (now === 'friend') { audio.song(lent.url, { start: lent.start, at: lent.at }); lent.at = undefined; } else audio.song(now === 'mine' ? song.url : null, { start });
      label();
    }
    const playing = () => (choice === 'game' && lent && !lentOff ? 'friend' : choice === 'mine' && !song ? 'game' : choice);
    function label() { const t = 'Music: ' + LABEL[busy ? 'mine' : playing()]; buttons.forEach((b) => { b.textContent = t; b.hidden = false; }); }
    function use(rec) {
      if (song) root.URL.revokeObjectURL(song.url);
      const blob = new root.Blob([rec.data], { type: rec.type });
      song = { name: rec.name, blob, url: root.URL.createObjectURL(blob) };
    }

    const loaded = db('readonly', (s) => s.get('mine')).then((rec) => { if (rec && !dirty) { use(rec); if (choice === 'mine') apply(); } }, () => {}).then(label);

    // Resolves false only if the phone says it cannot play the file
    const playable = (url) => new Promise((ok) => {
      const a = new root.Audio(), done = (v) => { clearTimeout(t); a.onerror = a.onloadedmetadata = null; a.removeAttribute('src'); ok(v); }, t = setTimeout(() => done(true), 5000);
      a.preload = 'metadata'; a.onloadedmetadata = () => done(a.duration > 1); a.onerror = () => done(false); a.src = url;
    });

    async function choose(file) {
      if (!file) return;
      trouble = ''; busy = true; draw();
      try {
        if (file.size > MAX) throw new Error('That file is over 80 MB. Pick a normal song file.');
        const ext = (file.name.split('.').pop() || '').toLowerCase();
        const rec = { name: file.name.replace(/\.[a-z0-9]{2,4}$/i, ''), type: TYPES[ext] || file.type || 'audio/mpeg', data: await file.arrayBuffer() };
        const test = root.URL.createObjectURL(new root.Blob([rec.data], { type: rec.type })), good = await playable(test);
        root.URL.revokeObjectURL(test);
        if (!good) throw new Error('This phone can’t play that file. MP3, M4A, WAV and MP4 videos work. Songs downloaded inside Spotify or Apple Music are locked to those apps.');
        dirty = true; use(rec); choice = 'mine'; start = 0;
        // a name like "Song (start 1-05).m4a" carries its own start point
        song.name = rec.name = rec.name.replace(/\s*\(start (\d+)-(\d+(?:\.\d+)?)\).*$/i, (all, m, sec) => { start = m * 60 + +sec; return ''; });
        set(START, start); set(KEY, choice); apply();
        try {
          await db('readwrite', (s) => s.put(rec, 'mine'));
          root.navigator.storage?.persist?.().catch(() => {});
        } catch (e) { trouble = 'The song plays now, but this phone wouldn’t save it. Private browsing or full storage can cause that, and you would have to pick it again next time.'; }
      } catch (e) { trouble = e.message; }
      busy = false; draw();
    }

    async function forget() {
      dirty = true; choice = 'game'; set(KEY, choice); start = 0; set(START, 0);
      const old = song; song = null; apply(); if (old) root.URL.revokeObjectURL(old.url);
      try { await db('readwrite', (s) => s.delete('mine')); } catch (e) { trouble = 'The song could not be deleted from this phone. Try again.'; }
      draw();
    }

    function startAt(s) {
      start = Math.max(0, Math.round(s * 10) / 10); set(START, start);
      audio.songControl({ start, seek: start, pause: false }); draw();
    }

    doc.head.append(el('style', { textContent: CSS }));
    const page = el('div', { className: 'lwm', hidden: true }), box = el('div'); page.append(box); doc.body.append(page);
    // A tap anywhere starts the sound, so remember how things stood before this one
    page.addEventListener('pointerdown', () => { wasPlaying = audio.state.ownPlaying; }, true);
    const file = el('input', { type: 'file', accept: 'audio/*,.mp3,.m4a,.aac,.wav,video/mp4,video/quicktime', hidden: true, id: 'lwm-file' });
    file.onchange = () => { const f = file.files[0]; choose(f); file.value = ''; };
    page.append(file);
    let bar, now, end, play;

    function tick() {
      const s = audio.state; if (!bar) return;
      if (s.ownLength) { bar.max = s.ownLength; end.textContent = clock(s.ownLength); }
      if (!dragging && s.ownAt !== null) { bar.value = s.ownAt; now.textContent = clock(s.ownAt); }
      play.textContent = s.ownPlaying ? 'Pause' : 'Play';
    }

    const option = (id, title, text) => el('button', {
      className: 'pick', onclick: () => {
        if (id === 'mine' && !song) return file.click();
        if (id === 'friend') { choice = 'game'; lentOff = false; } else { choice = id; lentOff = id === 'game'; }
        set(KEY, choice); trouble = ''; apply(); draw();
      },
    }, title, el('small', { textContent: text }));

    function draw() {
      bar = null;
      const editor = el('section');
      if (song && choice === 'mine') {
        bar = el('input', { type: 'range', min: 0, max: audio.state.ownLength || 1, step: 0.1, value: start });
        bar.setAttribute('aria-label', 'Place in the song');
        bar.oninput = () => { dragging = true; now.textContent = clock(+bar.value); };
        bar.onchange = () => { dragging = false; audio.songControl({ seek: +bar.value }); };
        now = el('span'); end = el('span');
        play = el('button', { className: 'line', id: 'lwm-play', onclick: () => { audio.songControl({ pause: wasPlaying }); setTimeout(tick, 60); } });
        editor.append(
          el('p', { className: 'name', textContent: song.name }),
          el('div', {}, bar, el('div', { className: 'time' }, now, end)),
          el('div', { className: 'row' }, play, el('button', { className: 'line', textContent: 'Play from start', onclick: () => audio.songControl({ seek: start, pause: false }) })),
          el('button', { className: 'big', id: 'lwm-here', textContent: 'Start here', onclick: () => startAt(audio.state.ownAt === null ? 0 : audio.state.ownAt - 0.3) }), // a tap lands a little after the word
          el('p', { textContent: start ? 'The song starts at ' + clock(start) + '.' + Math.round((start % 1) * 10) % 10 + ' every time.' : 'Play it, and tap "Start here" when your part comes.' }),
          el('div', { className: 'row' }, el('button', { className: 'line', textContent: 'Half a second earlier', onclick: () => startAt(start - 0.5) }), el('button', { className: 'line', textContent: 'Half a second later', onclick: () => startAt(start + 0.5) })),
          el('div', { className: 'row' }, el('button', { className: 'line', textContent: 'Change song', onclick: () => file.click() }), el('button', { className: 'line', textContent: 'Remove song', onclick: forget })),
        );
        if (get('lw-mute') === '1') editor.prepend(el('p', { textContent: 'Sound is off. Turn it on from the pause screen to hear this.' }));
      }
      const ids = ['mine', 'game', 'app'].concat(lent ? 'friend' : []);
      const picks = el('section', {},
        option('mine', song ? 'My song' : busy ? 'Opening your song' : 'My song: choose a file', 'Plays through the whole game, from the part you choose. A song file or a video both work. Friends in a room you host hear it too, straight from this phone.'),
        option('game', 'Game music', 'The Lightwars battle rap. It plays by itself.'),
        option('app', 'My music app', 'Start a song in Spotify or Apple Music, then come back here. Turn off silent mode to hear the game too.'),
        lent && option('friend', 'Friend’s song', 'Comes from the host’s phone while you are in the room. Nothing is saved here.'));
      [...picks.children].forEach((b, i) => b.setAttribute('aria-pressed', playing() === ids[i]));
      box.replaceChildren(el('h2', { textContent: 'Music' }), picks, ...(trouble ? [el('p', { role: 'alert', textContent: trouble })] : []), ...(bar ? [editor] : []), el('button', { className: bar ? 'line' : 'big', id: 'lwm-done', textContent: 'Done', onclick: close }));
      label(); tick();
    }
    function open() { trouble = ''; page.hidden = false; draw(); clearInterval(timer); timer = setInterval(tick, 200); }
    function close() { page.hidden = true; clearInterval(timer); dragging = false; if (choice === 'mine' && song) audio.songControl({ seek: start, pause: false }); }

    buttons.forEach((b) => b.addEventListener('click', open));
    apply();
    let shared = null; // one object per song and start point, so a room can tell when it changes
    function guest(g) {
      if (lent) root.URL.revokeObjectURL(lent.url);
      lent = g ? { url: root.URL.createObjectURL(g.blob), start: g.start, at: g.at } : null;
      if (!g) lentOff = false;
      if (choice === 'game') apply();
      if (!page.hidden) draw();
    }
    return {
      open, close, choose, loaded, guest,
      get playing() { return playing(); },
      get wantsGuest() { return choice === 'game'; },
      get current() {
        if (playing() !== 'mine') return null;
        if (!shared || shared.blob !== song.blob || shared.start !== start) shared = { id: Math.random().toString(36).slice(2), blob: song.blob, start };
        return shared;
      }, 
      get choice() { return choice; }, get start() { return start; }, get song() { return song && song.name; },
    };
  }

  root.LWMySong = { create };
})(typeof window !== 'undefined' ? window : globalThis);
