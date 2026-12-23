/*
 * Lightwars mini-map for friend battles. Plain script, sets window.LWMap. Free: the phone's own GPS, no map service.
 *
 *   const map = LWMap.create({ pvp, canvas, heading, zoom, note, onChange });
 *   mountLobby(div, pvp, { extra: map.panel });  // the sharing switch, for the lobby and results
 *   map.draw(dt);                                // every frame of a match
 *   map.share(true | false); map.sharing; map.destroy();
 *
 * pvp      needs state, video, on('state' | 'aim' | 'map') and place(position | null). patch_pvp.py adds what is new.
 * heading  () => ({yaw, north}) | null: which way the phone points, radians clockwise, and whether that is from north.
 * zoom     () => how much the camera itself is zoomed in, 1 when it is not.
 * onChange called when sharing turns on or off.
 *
 * Two kinds of dot:
 * - Shared positions, through the host, which decides who may see whom (pvp/radar.js). Only while this player shares.
 * - People this phone's camera saw: direction plus a distance judged from their height. Needs no sharing and stays here.
 *
 * Privacy: sharing starts off, needs a tap, and is asked again for every room. Positions go out only between the
 * countdown and the end of a match. Nothing is stored.
 *
 * setSource({frame, read}) swaps GPS for a room tracker: read() gives {x, y, acc, yaw} in metres in a frame that all
 * phones share, yaw clockwise from +y, or null while tracking is lost. LWMap.inPicture() makes such a position from
 * a phone and a picture on the wall that both sit in the phone's own room space.
 */
(function (root) {
  'use strict';
  const R = 6378137, WRAP = 20000, WORST = 60, ROUGH = 12;
  const SEEN_MS = 4000, RANGES = [15, 30, 60, 120, 250, 500, 1000];
  const FOCAL = .77, TALL = 1.7; // an iPhone main camera and an average person, the same guess as pvp/rush.js
  const RAD = Math.PI / 180, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  const YOU = '#d2ff3c', FOE = '#ff4260', MATE = '#59d8ff';

  /** Mercator metres that repeat every 20 km: enough to compare nearby phones, not enough to find one on Earth. */
  function fromGps({ latitude, longitude }) {
    const cut = v => v - WRAP * Math.floor(v / WRAP);
    return { x: cut(R * longitude * RAD), y: cut(R * Math.log(Math.tan(Math.PI / 4 + latitude * RAD / 2))), scale: Math.cos(latitude * RAD) };
  }
  /** Metres to a standing person. h: their height as a share of the picture's long side. */
  const distance = h => FOCAL * TALL / h;

  /**
   * Where a phone stands, measured from a picture on the wall: x to the right as you face the picture, y into the wall.
   * Both are {position: {x,y,z}, rotation: {x,y,z,w}}, metres, Y up. The picture's own front is its +Z.
   */
  function inPicture(phone, picture) {
    const turn = (q, x, y, z) => { const a = 2 * (q.y * z - q.z * y), b = 2 * (q.z * x - q.x * z), c = 2 * (q.x * y - q.y * x); return [x + q.w * a + q.y * c - q.z * b, z + q.w * c + q.x * b - q.y * a]; };
    const [ix, iz] = turn(picture.rotation, 0, 0, -1), n = Math.hypot(ix, iz) || 1, fx = ix / n, fz = iz / n; // into the wall
    const dx = phone.position.x - picture.position.x, dz = phone.position.z - picture.position.z, [lx, lz] = turn(phone.rotation, 0, 0, -1);
    const right = (x, z) => -x * fz + z * fx, into = (x, z) => x * fx + z * fz;
    return { x: right(dx, dz), y: into(dx, dz), yaw: Math.atan2(right(lx, lz), into(lx, lz)) };
  }

  const CSS = `.lwmap{display:grid;gap:8px}.lwmap button{width:100%}.lwmap p{font-size:14px;color:#a9b5ab}`;

  function create({ pvp, canvas, heading = () => null, zoom = () => 1, note = () => {}, onChange = () => {}, geo = root.navigator?.geolocation }) {
    const doc = root.document, g = canvas?.getContext('2d'), offs = [];
    const style = doc.createElement('style'), panel = doc.createElement('div'), btn = doc.createElement('button'), tip = doc.createElement('p');
    style.textContent = CSS; doc.head.append(style); panel.className = 'lwmap'; panel.append(btn, tip); btn.type = 'button'; tip.setAttribute('role', 'status');
    let on = false, asking = false, polling = false, watch = null, fix = null, why = '', source = null, sentAt = 0, blips = null, blipsAt = 0, range = 30, room = null, dead = false;
    const seen = new Map(), glide = new Map();
    const running = () => ['countdown', 'live'].includes(pvp.state?.phase);

    function words() {
      btn.textContent = asking ? 'Finding your position. Tap to stop' : on ? 'Sharing location: on' : 'Share my location on the mini-map'; btn.setAttribute('aria-pressed', String(on));
      tip.textContent = why || (!on ? 'Best outdoors. During the match your team always sees you, and opponents see you for 3 seconds after you shoot. You see them only while you share too.'
        : fix && fix.acc > ROUGH ? `Your position is rough here, up to about ${Math.round(fix.acc)} m off. It gets better under open sky.` : fix ? `Position good to about ${Math.max(1, Math.round(fix.acc))} m. Sharing stops when you leave the room.` : 'Allow location if your phone asks.');
    }
    function stopWatch() { if (watch !== null) geo?.clearWatch(watch); watch = null; fix = null; polling = false; }
    function startWatch() {
      if (watch !== null || source || !geo) return;
      watch = geo.watchPosition(gotFix, e => {
        if (e.code !== 1) return; // still searching
        why = 'Location is blocked. On iPhone, open Settings, Privacy & Security, Location Services, Safari Websites and allow it. Then reload this page.'; share(false, true); note('Location is off, so you are not on the map');
      }, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
    }
    function gotFix(p) {
      if (!on || source) return;
      asking = polling = false; const c = p.coords; fix = { ...fromGps(c), acc: Math.max(1, c.accuracy || WORST), at: Date.now() }; words(); send();
    }
    /** A phone that stands still may report nothing new, so ask again when it goes quiet. */
    function poke() {
      if (watch === null || polling || !fix || Date.now() - fix.at < 3000) return;
      polling = true; geo.getCurrentPosition(gotFix, () => { polling = false; }, { enableHighAccuracy: true, maximumAge: 0, timeout: 5000 });
    }
    function share(want, keepWhy) {
      if (!keepWhy) why = '';
      if (want && !source && !geo) { why = 'This phone does not offer its location here.'; want = false; }
      const was = on; on = !!want; asking = on && !source && !fix;
      if (on) startWatch(); else { stopWatch(); asking = false; blips = null; glide.clear(); if (was) pvp.place?.(null); }
      words(); if (was !== on) onChange(on);
    }
    /** At most once a second, and only while a match runs. */
    function send() {
      if (!on || !running()) return; const now = Date.now(); if (now - sentAt < 900) return; poke();
      let p = null;
      if (source) { const r = source.read(); if (r) p = { x: r.x, y: r.y, acc: r.acc ?? .5, frame: source.frame }; }
      else if (fix && now - fix.at < 30000 && fix.acc <= WORST) p = { x: fix.x, y: fix.y, acc: fix.acc, frame: 'gps' };
      if (p) { sentAt = now; pvp.place?.(p); }
    }

    offs.push(pvp.on('map', list => { blips = on ? list : null; blipsAt = Date.now(); }));
    offs.push(pvp.on('state', s => {
      if (room && room !== s.code) share(false); room = s.code; // a new room asks again
      if (s.phase === 'lobby' || s.phase === 'ended') { seen.clear(); glide.clear(); blips = null; }
    }));
    offs.push(pvp.on('aim', a => {
      const v = pvp.video, h = heading(); if (!a.id || !a.box || !h || !v?.videoWidth) return;
      const tall = a.box.h * v.videoHeight / Math.max(v.videoWidth, v.videoHeight) / (zoom() || 1); if (!(tall > 0)) return;
      seen.set(a.id, { yaw: h.yaw, d: Math.min(60, distance(tall)), at: Date.now() });
    }));

    /** Dots around the player: [{id, a, d, acc, kind, alpha}], a = radians clockwise from straight ahead, d in metres. */
    function dots() {
      const s = pvp.state, now = Date.now(), out = new Map(); if (!s) return [];
      const me = s.players.find(p => p.id === s.me), h = heading(), face = source ? source.read()?.yaw : h?.north ? h.yaw : null;
      const who = id => s.players.find(p => p.id === id), mate = p => !!me?.team && p.team === me.team;
      if (on && blips && now - blipsAt < 4000 && face != null) for (const b of blips) {
        const p = who(b.id); if (!p) continue; const k = b.frame === 'gps' ? fix?.scale : 1; if (!k) continue;
        out.set(b.id, { id: b.id, a: wrap(Math.atan2(b.x, b.y) - face), d: Math.hypot(b.x, b.y) * k, acc: b.acc, kind: mate(p) ? 'mate' : 'foe', why: b.why, out: !p.alive, alpha: 1 });
      }
      // What the camera saw is more exact than GPS, so it wins while it is fresh.
      if (h) for (const [id, e] of seen) {
        const age = now - e.at, p = who(id); if (age > SEEN_MS || !p?.alive) { seen.delete(id); continue; }
        if (age > 1200 && out.has(id)) continue;
        out.set(id, { id, a: wrap(e.yaw - h.yaw), d: e.d, acc: e.d * .2, kind: mate(p) ? 'mate' : 'foe', why: 'seen', alpha: Math.min(1, (SEEN_MS - age) / 1500) });
      }
      return [...out.values()];
    }
    /** One line under the map, so an empty map never looks broken. */
    function label() {
      if (on && !source) { if (!fix) return 'Finding you'; if (!heading()?.north) return 'No compass'; if (fix.acc > ROUGH) return `Rough ±${Math.round(fix.acc)} m`; }
      return on ? range + ' m' : 'Camera only';
    }

    function draw(dt = .016) {
      send(); if (!g) return;
      const W = canvas.width, C = W / 2, list = dots(), k = Math.min(1, dt * 8);
      const far = Math.max(8, ...list.map(d => d.d)); range = RANGES.find(r => r >= far) || RANGES.at(-1);
      const edge = C - 6, m = (edge - 12) / range; g.clearRect(0, 0, W, canvas.height);
      g.save(); g.beginPath(); g.arc(C, C, edge, 0, 7); g.fillStyle = '#0b110fb8'; g.fill(); g.clip();
      g.strokeStyle = '#ffffff26'; g.lineWidth = 2; for (const q of [1 / 3, 2 / 3]) { g.beginPath(); g.arc(C, C, (edge - 12) * q, 0, 7); g.stroke(); }
      g.fillStyle = '#ffffff24'; g.beginPath(); g.moveTo(C, C); g.arc(C, C, edge, -Math.PI / 2 - .42, -Math.PI / 2 + .42); g.fill();
      const keep = new Set();
      for (const d of list) {
        keep.add(d.id); const x = Math.sin(d.a) * d.d, y = Math.cos(d.a) * d.d, was = glide.get(d.id), p = was ? { x: was.x + (x - was.x) * k, y: was.y + (y - was.y) * k } : { x, y }; glide.set(d.id, p);
        const px = C + p.x * m, py = C - p.y * m, color = d.kind === 'mate' ? MATE : FOE; g.globalAlpha = d.alpha * (d.out ? .4 : 1);
        g.fillStyle = color + '38'; g.beginPath(); g.arc(px, py, Math.max(12, d.acc * m), 0, 7); g.fill();
        g.fillStyle = color; g.strokeStyle = '#0b110f'; g.lineWidth = 3; g.beginPath();
        if (d.kind === 'mate') g.arc(px, py, 9, 0, 7); else { g.moveTo(px, py - 12); g.lineTo(px + 11, py); g.lineTo(px, py + 12); g.lineTo(px - 11, py); g.closePath(); } // shape too, not colour alone
        g.stroke(); g.fill();
      }
      g.globalAlpha = 1; for (const id of glide.keys()) if (!keep.has(id)) glide.delete(id);
      g.fillStyle = YOU; g.strokeStyle = '#0b110f'; g.lineWidth = 3; g.beginPath(); g.moveTo(C, C - 14); g.lineTo(C + 10, C + 10); g.lineTo(C, C + 5); g.lineTo(C - 10, C + 10); g.closePath(); g.stroke(); g.fill();
      g.restore(); g.beginPath(); g.arc(C, C, edge, 0, 7); g.strokeStyle = '#ffffff66'; g.lineWidth = 3; g.stroke();
      const t = label(); g.font = '600 26px Saira,system-ui,sans-serif'; g.textAlign = 'center'; g.lineWidth = 6; g.lineJoin = 'round'; g.strokeStyle = '#0b110f'; g.strokeText(t, C, canvas.height - 6); g.fillStyle = '#f4f7ef'; g.fillText(t, C, canvas.height - 6);
    }

    btn.onclick = () => share(!on); words();
    return {
      panel, draw, dots, label, share, get sharing() { return on; },
      setSource(s) { source = s; if (on) { stopWatch(); if (!s) startWatch(); } words(); },
      destroy() { if (dead) return; dead = true; share(false); offs.forEach(f => f()); panel.remove(); style.remove(); g?.clearRect(0, 0, canvas.width, canvas.height); },
    };
  }
  root.LWMap = { create, fromGps, distance, inPicture };
})(typeof window === 'undefined' ? globalThis : window);
