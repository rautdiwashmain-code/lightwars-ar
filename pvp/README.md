# Lightwars PvP module

Phone-versus-phone laser tag for the Lightwars page. Plain ES modules, no build step, relative paths.

    import { create } from './pvp/pvp.js';          // also sets window.LightwarsPvP
    import { mountLobby } from './pvp/lobby.js';    // optional ready-made lobby and results screen

    const pvp = create({ video, getWeapon });       // video: the live rear-camera element
    mountLobby(div, pvp, { onPlay, onClose });      // hides itself while a match runs
    pvp.fire('pulse', { aimed });                   // on FIRE, after the ammo check

Import both only when the player opens PvP: the detector files are about 18 MB. Call `pvp.prepare()` when the lobby opens.
Camera: ask for `facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 }`. Resolution sets the range.
The crosshair must sit on the centre of the camera picture (`object-fit: cover`, centred).

## Calls
`host(name, 'ffa' | 'teams')` gives the room code. `join(code, name)`, `leave()`, `fire(weapon, {aimed})`, `setColour(c)`, `setTeam('sun' | 'moon')`.
Host only: `start()`, `rematch()`, `kick(id)`. `pvp.state` has mode, phase (`lobby`, `countdown`, `live`, `ended`), msLeft, teams, players, me, isHost, code.
`host` and `join` reject with an error whose `code` is one of the keys in `SAY` in lobby.js.

## Events: `pvp.on(name, fn)`, returns an unsubscribe function
| Event | Data |
|---|---|
| `state`, `lobby` | the whole state, at least once a second |
| `aim` | `{id, person}`: who is under the crosshair, for colouring the sight |
| `matchStart`, `matchEnd` | end: `{reason, winners}`, more than one winner is a draw |
| `damaged` | `{id, by, weapon, raw, blocked, damage, health, mine, byMe}`. When `mine`, call `LWShield.absorb(raw)` if `blocked` |
| `hitConfirmed` | same data, only for hits this phone made |
| `eliminated`, `respawn`, `blinded` | `{id, by, mine, ...}`; `blinded` with `mine` is the 2 s whiteout |
| `shotRefused` | `{reason}`: `friendly`, `target_out`, `shielded`, `too_fast` and so on |
| `connection`, `error` | `{ok}`, `{code}` |

## How a hit is decided
A person detector looks at the picture around the crosshair. With two players, any person counts as the opponent, so
nobody else should be in the arena. With three or more, each player wears a different bright top (red, yellow, green,
cyan, blue, pink) and the phone matches the colour. The host's phone checks every hit and keeps the score.

## Network
PeerJS introduces the phones through its public server, then they talk directly. If the host leaves, the match ends.

Third-party files in vendor/: MediaPipe Tasks Vision 1.5.0 and EfficientDet-Lite0 (Apache 2.0), PeerJS 1.5.5 (MIT).
