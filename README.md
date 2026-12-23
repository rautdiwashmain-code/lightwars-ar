# Lightwars AR

A light-blaster game that puts drones in your room through your phone camera. Your blaster runs on real light: point it at a lamp or a bright wall to recharge.

**Play:** https://rautdiwashmain-code.github.io/lightwars-ar/ (open in Safari or Chrome on a phone, then allow motion and camera)

- Turn your phone to look and aim. Hold **FIRE**, hold **AIM** to zoom.
- Rockets, grenades and flash bangs sit between the two buttons.
- A quick side-step dodges. Every fourth wave is a boss: break its four nodes, then hit the core.
- Clear some space first, and never point the camera at the sun.
- No camera? It plays in a 3D arena: drag to look. On a computer, use the mouse, Space, Shift, 1, 2, 3, A and D.

The camera picture stays on the phone. Nothing is recorded or uploaded.

## Files
`index.html` holds the game. All tuning and colours are in `CONFIG` at the top of its script. `visuals/` and `audio/` are generated in code and optional. `vendor/` is three.js 0.170.0 (MIT). There is no build step: serve the folder over HTTPS.
