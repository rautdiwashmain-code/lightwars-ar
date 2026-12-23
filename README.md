# Lightwars AR

A light-blaster game that puts drones in your room through your phone camera. Ammo is limited, and pointing at a lamp or a bright wall makes you reload up to 2.5 times faster.

**Play:** https://rautdiwashmain-code.github.io/lightwars-ar/ (open in Safari or Chrome on a phone, then allow motion and camera)

- Turn your phone to look and aim. Hold **FIRE**, hold **AIM** to zoom, and slide up on it for more: 3x on the blaster, 2x on the machine gun, 8x on the rail gun.
- Each gun has a magazine and a fixed reserve. Tap the active slot to reload. Ammo crates add rounds; light does not.
- **Med kit** heals 75 over 4 seconds while you stand still. You start with one and carry up to three; crates hold more.
- **Wall** puts up cover (4 per game): tap for a wall right in front, or hold, point at the floor and let go. Hold it at your own wall to take it down. Tilt the phone sideways to lean out and shoot. Enemy shots wear a wall down until it shatters.
- **Mine** sets a landmine (2 per game).
- **Customize buttons** on the title and pause screens lets you drag, resize and fade every button, and save three presets.
- **Camera** turns the real camera on or off in Solo, in the game and on the pause screen, where phones that offer it also get the wide lens. If the camera is blocked or lost, the game says why and has **Try again**.
- **Mini-map** in friend battles shows who the camera has seen, and friends who chose to share their location. Sharing is off until you turn it on in that room.
- **Mark** in friend battles points out an enemy to your team.
- A red arc around the sight points to where a hit came from.
- Rockets, grenades and flash bangs sit between the two buttons. Hold a grenade or flash bang to aim the throw, let go to throw, slide off to keep it. The fuse starts when you press.
- Tap a slot to switch guns: blaster, machine gun, a third slot for a gun you find or earn, and the khukuri, which reaches 3 metres. The laser dot marks where the next shot lands.
- Eight drone kills without being hit unlock the rail gun. In friend battles, three tags in a row or taking the lead does it.
- Loot lies on the ground all around you. Hold the circle on a crate, or shoot it, to take it. In friend battles there is more of it with more players, and the first to grab a crate gets it. Now and then a supply drop comes down by parachute.
- While the shield is up you cannot shoot. Lower it to fire.
- A quick side-step dodges. Every fourth wave is a boss: break its four nodes, then hit the core.
- **Play with friends:** one phone hosts a room, the others enter the room code. Two players can wear anything; with three or more, everyone wears a different bright top.
- Friend modes: Free For All, Teams, and **Rounds**: first to 4 rounds, with a shop for guns and ammo before each one. The host picks.
- More friend modes: **Gun Game** (a new gun for every tag, the khukuri wins), **Zombie Night** (tagged players turn) and **Boss Fight** (everyone against one boss).
- **Your fighter** in the room sets the skin, hair, beard and shirt of the character friends see fall when you are out.
- **Selfie badge** in the room is optional. A selfie goes only to the phones in the room, and is deleted when the match ends.
- The rank button on the title opens ranks, a daily mission, festival events, your own death line and best-moment clips. They stay on your phone; a death line goes only to the friends in your room.
- **Mic** lets friends in a room talk, phone to phone. It is off until you tap it, and in team matches only your team hears you.
- Hold your left hand up in front of the camera to raise a shield. It blocks shots until its energy runs out. In friend battles it covers shoulders to mid thigh, so head and legs stay open.
- Clear some space first, and never point the camera at the sun.
- No camera? It plays in a 3D arena: drag to look. On a computer, use the mouse, Space, Shift, 1, 2, 3, E to switch guns, Q for the shield, 4 for a wall, 5 for a mine, 6 for a med kit, A and D.

The camera picture stays on the phone. Nothing is recorded or uploaded. Friend battles connect the phones to each other through the public PeerJS server, and only game messages are sent, plus your voice, location or death line, or a selfie, if you turn those on.

## Files
`index.html` holds the game. All tuning and colours are in `CONFIG` at the top of its script. `visuals/` and `audio/` are generated in code and optional. `vendor/` is three.js 0.170.0 (MIT). `pvp/` is friend battles, with PeerJS (MIT) and MediaPipe (Apache 2.0) in `pvp/vendor/`. `shield/` is the left-hand shield, with MediaPipe's hand model. `cover/` is the walls and landmines. `controls/` is the button editor. `voice/` is voice chat. `map/` is the mini-map. `extras/` holds the extra modes' screens, clips, ranks and events. `visuals/human.bin` is made from a Microsoft Rocketbox avatar (MIT, see `visuals/human-LICENSE.txt`). `roomtest/` is a separate test page for room tracking; it loads the 8th Wall engine from jsDelivr under Niantic Spatial's XR Engine License Agreement. There is no build step: serve the folder over HTTPS.
