# Lightwars PvP module

Phone-versus-phone laser tag for the Lightwars page. Plain ES modules, no build step, relative paths.

    import { create } from './pvp/pvp.js';          // also sets window.LightwarsPvP
    import { mountLobby } from './pvp/lobby.js';    // optional ready-made lobby and results screen

    const pvp = create({ video, getWeapon });       // video: the live rear-camera element
    mountLobby(div, pvp, { onPlay, onClose });      // hides itself while a match runs
    pvp.fire('pulse', { aimed });                   // on FIRE, after the ammo check

Weapon ids, also in `pvp.weaponIds`: `pulse`, `mg`, `scatter`, `rail`, `deagle`, `ar15`, `ak47`, `scar`, `khukuri`, `rocket`, `grenade`, `flash`. The hand shield is read from `window.LWShield`, or pass `getShield: () => ({state, busy, setHands})`.

Import both only when the player opens PvP: the detector files are about 18 MB. Call `pvp.prepare()` when the lobby opens.
Camera: ask for `facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 }`. Resolution sets the range.
The crosshair must sit on the centre of the camera picture (`object-fit: cover`, centred).

## Calls
`host(name, 'ffa' | 'teams')` gives the room code. `join(code, name)`, `leave()`, `fire(weapon, {aimed, delay})`, `setColour(c)`, `setTeam('sun' | 'moon')`.
Host only: `start()`, `rematch()`, `kick(id)`, `setMode(id)` (before the start; false when too many players are in). `pvp.state` has mode, phase (`lobby`, `countdown`, `live`, `ended`), msLeft, teams, players, me, isHost, code.
`host` and `join` reject with an error whose `code` is one of the keys in `SAY` in lobby.js.

## Events: `pvp.on(name, fn)`, returns an unsubscribe function
| Event | Data |
|---|---|
| `state`, `lobby` | the whole state, at least once a second |
| `aim` | `{id, person, box}`: who is under the crosshair, on every look while someone is there and once when they leave. Also `pvp.state.aim` |
| `matchStart`, `matchEnd` | end: `{reason, winners}`, more than one winner is a draw |
| `damaged` | `{id, by, weapon, hits, raw, blocked, damage, health, mine, byMe}`. When `mine`, call `LWShield.absorb(raw)` if `blocked` |
| | On the shooter's phone `damaged` and `hitConfirmed` also carry `box`, where the target was |
| | `eliminated` carries `box` too, on every phone that had the player in view: the whole body at that moment, which may reach past the picture's edge. Null when out of view |
| `hitConfirmed` | same data (`hits` is above 1 for bundled `mg` rounds), only for hits this phone made |
| `healed` | `{id, amount, health, mine}` after `pvp.heal(35)`. One per 15 s, and one can be saved up; refused at full health |
| `eliminated`, `respawn`, `blinded` | `{id, by, mine, ...}`; `blinded` with `mine` is the 2 s whiteout |
| `marked` | `{id, by, ms, byMe}`: an opponent was marked. Only the marker's own team hears it |
| `rush` | `{id, mine}`: player `id` is charging, at most once per 12 s for the room. Play the war cry on it. Seen by the runner's own accelerometer (needs motion permission) or by an opponent's camera |
| `left` | This phone is no longer in a room |
| `shotRefused` | `{reason}`: `friendly`, `shield_up`, `target_out`, `shielded`, `too_fast` and so on |
| `connection`, `error` | `{ok}`, `{code}` |

Every `box` is `{x, y, w, h}` from 0 to 1 of the camera picture itself, before `object-fit: cover` crops it, or null.
Players in the state carry `guardUp` and `guardEnergy` (0 to 1) for the hand shield. `fire()` is refused while it is up. It soaks hits from shoulders to mid thigh (`v` 0.15 to 0.65, `u` within 0.2 of 0.03); head and leg hits get through, and hits without a spot are soaked.

`fire('grenade' | 'flash', {delay})` takes the throw time in milliseconds, up to 3000. Target and heading are taken at the throw; the host lands the hit when the bomb goes off, and drops it if the target is out by then or the round is over. A thrower who is tagged out meanwhile still counts. Grenades still go over walls and wear them down.

`mg`, `ar15`, `ak47` and `scar` are automatic: call `fire()` once per round, and rounds go out in bundles every tenth of a second. Guns found in crates come from `create({rules: {crateGuns: {scatter: 15, deagle: 6}}})`, name and weight; without it only `scatter` drops. The Rounds shop and Gun Game do not hold the four newer guns.

`fire('khukuri')` lands at roughly 1.4 to 2.6 m. Outside that it returns reason `too_close` or `too_far` and sends nothing.

`pvp.stains()`, called once per drawn frame, returns the marks to draw: `[{id, n, weapon, x, y, size, alpha}]`. `x` and `y` are
0 to 1 of the camera picture, `size` is the body's height as a share of the picture's height, and `n` never changes for one
stain, so use it to pick the splatter shape. Every phone gets the same stains, at most 6 per player, cleared on respawn.
`damaged` carries `spot: {u, v, part}` or null. `part` is `head`, `chest`, `stomach`, `arm` or `leg`.

## Looks and badge pictures
`setLook({skin, hair, hairColor, beard, shirt})`: one word each, any time, also before joining. Every player in the state carries `look`, or null.
`setBadge(dataUrl)` shares a small picture for this match only, and `setBadge(null)` takes it back. Call it only after the player has turned it on, and
again for each match. It returns false when refused: over 60,000 characters (256 px as jpeg is about half that), another format, no room, or the match is over.
Read one with `badge(id)`; the `badge` event brings `{id, image}`, with `image` null when it must disappear. Do that at once, and drop your own copies.
Pictures go through the host's phone to the phones in the room, are held in memory only, and are dropped on every phone when the match ends or that player leaves or drops out.

## Marking enemies
`mark()` points out the opponent at or near the crosshair and returns `{id, reason}`. The mark lasts 6 s, or until that player is out, and the marker's team sees it.
`marks.js` draws it all: `const marks = mountMarks(layer, pvp, video)`, `marks.tick()` every drawn frame, `marks.unmount()`. Every opponent this
camera sees gets a name and a health bar; a marked one gets a second, blinking chevron. An opponent hidden by a cover wall gets nothing.
Phones know which way they point, not where they stand. So a team mate who cannot see the marked opponent gets their name, and an arrow only
when both phones know north (`getHeading` with `north: true`) and the opponent looked far off. The arrow is rough: the closer they are, the more it is off.
To draw it yourself use `markers()`: `[{id, name, health, marked, by, box, alpha, turn}]`.
Pass `getZoom: () => factor` to `create` when the camera itself is zoomed, so distance estimates stay right.

An opponent named in `CALLS` (pvp.js) gets their own announcer line, played through `LWAudio` on every phone when they are out.

## How a hit is decided
A person detector looks at the picture around the crosshair. With two players, any person counts as the opponent, so
nobody else should be in the arena. With three or more, each player wears a different bright top (red, yellow, green,
cyan, blue, pink) and the phone matches the colour. The host's phone checks every hit and keeps the score.

## Network
PeerJS introduces the phones through its public server, then they talk directly. If the host leaves, the match ends.

Third-party files in vendor/: MediaPipe Tasks Vision 1.5.0 and EfficientDet-Lite0 (Apache 2.0), PeerJS 1.5.5 (MIT).

## Cover walls and landmines

Cover walls are switched off (`COVER.walls` is 0): the page has no Wall button and the host answers `no_walls`. Landmines are on. Everything about walls below applies only if they are switched back on.
Rules are in cover.js and run on the host. Pass `getHeading: () => ({yaw, north})` to `create`: which way the phone points, in radians clockwise, and whether that is measured from north.
Calls: `placeWall(away)` (metres off, 1 to 4, default 1.2), `dropWall()`, `joinWall(id)`, `layMine()`, `walkedAway()`, `lean(n, v)` (lean out past wall n, -1 left to 1 right). A refusal arrives as `shotRefused` (`no_heading`, `no_walls`, `no_mines`, `wall_there`, `too_far`, `no_wall_here`).
Events: `wall`, `wallShared`, `wallHit` `{id, by, target, own, hp}`, `wallDown` `{why: broken|time|left|taken}`, `mine`, `mineBlast`, `minesBack`, and `cover` `{id, wall: {hp, off} | null}`: the player you look at is behind a wall.
Players in the state gain `wallsLeft`, `minesLeft`, `walls`, `mines`.
The host learns the turn between two phones when both see each other within 0.8 s. Until then it uses the compass, with a wider wall. With neither, the shot goes through.

## Selfie badge (selfie.js)

Optional and off until the player takes a photo in the room, for one match at a time. `selfiePanel(pvp, {pauseCamera, resumeCamera})` gives the lobby panel (`el`, `destroy()`); the page frees its camera first because a phone gives out one at a time. `badgePhotos(layer, pvp, {below})` shows the photos: `tick(camera, [[id, badgeSprite], ...])` each frame, `tagged(id)` on an elimination, `clear()`, `destroy()`. The photo is cropped to a square and nothing else is changed.

Photos live in memory and go only to the phones in the room. They are dropped on every phone when the match ends, and when their owner removes them or leaves. They are page elements over the 3D picture, never drawn into it, so best-moment clips do not contain them. Keep it that way: do not pass a photo to `setBadge` on the fighter model.

## How phones connect
net.js tries a direct line first (WebRTC, introduced by the public PeerJS server, two STUN servers). After 2.5 s without one, or when the host is not known there, relay.js also
knocks on two free public message servers (EMQX and HiveMQ, MQTT over secure web sockets, no account). The first way in wins. PeerJS's own relays are gone, so before this a pair
of phones without a direct path could never join, even on one Wi-Fi.
- Anyone can listen on those servers, so every message is locked with AES-256-GCM. The key is fresh for each pair of phones (ECDH) and mixed with the room code. The servers still see
  the phones' internet addresses, message sizes and times, and a hash of the room code. Four letters can be guessed, so this keeps listeners out but not a determined attacker who gets between the phones.
- They are shared test services without a promise: they can be slow or go away. Change the list in `SERVERS` (relay.js), or pass `peerNetwork({relay: {servers: []}})`; `relay: false` turns it off.
- Voice chat needs the direct line. On the backup route the match works and voice does not.
- The host's lines are renewed when the page comes back from the background or the network returns.
- Invite links are the page's address plus `?room=ABCD`; the room screen also shows it as a QR code (qrcode.js, Kazuhiko Arase, MIT).
