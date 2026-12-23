# Lightwars AR

A light-blaster game that puts drones in your room through your phone camera. Your blaster runs on real light: point it at a lamp or a bright wall to recharge.

**Play:** https://rautdiwashmain-code.github.io/lightwars-ar/ (open in Safari or Chrome on a phone, then allow motion and camera)

- Turn your phone to look and aim. Hold **FIRE**, hold **AIM** to zoom.
- Rockets, grenades and flash bangs sit between the two buttons.
- Tap a slot to switch guns: blaster, machine gun, a third slot for a gun you find or earn, and the khukuri, which reaches 3 metres. The laser dot marks where the next shot lands.
- Eight drone kills without being hit unlock the rail gun. In friend battles, three tags in a row or taking the lead does it.
- Loot crates appear in random directions. Hold the circle on one, or shoot it, to take it.
- While the shield is up you cannot shoot. Lower it to fire.
- A quick side-step dodges. Every fourth wave is a boss: break its four nodes, then hit the core.
- **Play with friends:** one phone hosts a room, the others enter the room code. Two players can wear anything; with three or more, everyone wears a different bright top.
- Hold your left hand up in front of the camera to raise a shield. It blocks shots until its energy runs out.
- Clear some space first, and never point the camera at the sun.
- No camera? It plays in a 3D arena: drag to look. On a computer, use the mouse, Space, Shift, 1, 2, 3, E to switch guns, Q for the shield, A and D.

The camera picture stays on the phone. Nothing is recorded or uploaded. Friend battles connect the phones to each other through the public PeerJS server, and only game messages are sent.

## Files
`index.html` holds the game. All tuning and colours are in `CONFIG` at the top of its script. `visuals/` and `audio/` are generated in code and optional. `vendor/` is three.js 0.170.0 (MIT). `pvp/` is friend battles, with PeerJS (MIT) and MediaPipe (Apache 2.0) in `pvp/vendor/`. `shield/` is the left-hand shield, with MediaPipe's hand model. There is no build step: serve the folder over HTTPS.
