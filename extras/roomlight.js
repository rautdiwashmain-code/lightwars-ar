// The light of your real room, read from the camera picture a few times a second and shared by everything that stands on your floor:
// where it comes from, how strong it is, its colour from above and off the floor, and the noise of the picture. Nothing leaves the phone.
const lin = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2.2), W = 24, H = 14, SIDES = 16, clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Uniforms for the shaders. Without a camera they stay as they are here, which is the light the game always had. */
export const LIGHT = { from: { x: -0.42, y: 0.8, z: 0.43 }, key: { value: 1 }, high: { value: [1, 1, 1] }, low: { value: [1, 1, 1] }, grain: { value: 0 }, soft: 0, seen: false };
const START = { ...LIGHT.from };

/** THREE, video: the element with the camera picture, scale(): size of one of its pixels 3 m away. */
export function createRoomLight(THREE, { video, scale }) {
  const V3 = THREE.Vector3, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d', { willReadFrequently: true }), map = new Float32Array(SIDES * 3), known = new Uint8Array(SIDES * 3), d = new V3(), sum = new V3(), want = new V3(START.x, START.y, START.z), now = want.clone(); let wait = 0, first = true;
  function reset() { map.fill(0); known.fill(0); first = true; LIGHT.seen = false; LIGHT.soft = 0; LIGHT.key.value = 1; LIGHT.grain.value = 0; LIGHT.high.value = [1, 1, 1]; LIGHT.low.value = [1, 1, 1]; want.set(START.x, START.y, START.z); now.copy(want); }
  /** turn: how the phone is held, in the room. */
  function read(turn) {
    const k = scale?.(), w = video.videoWidth, h = video.videoHeight; if (!k || !w) { if (LIGHT.seen) reset(); return; }
    let p; try { x.drawImage(video, 0, 0, W, H); p = x.getImageData(0, 0, W, H).data; } catch { return; }
    const cell = new Float32Array(SIDES * 3), n = new Uint16Array(SIDES * 3), up = [0, 0, 0], low = [0, 0, 0]; let all = 0, nu = 0, nl = 0;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const o = (j * W + i) * 4, r = lin[p[o]], g = lin[p[o + 1]], b = lin[p[o + 2]], l = 0.2126 * r + 0.7152 * g + 0.0722 * b; all += l;
      d.set(((i + 0.5) / W - 0.5) * w * k, (0.5 - (j + 0.5) / H) * h * k, -3).normalize().applyQuaternion(turn);
      const s = ((Math.round(Math.atan2(d.x, -d.z) / (Math.PI * 2) * SIDES) % SIDES) + SIDES) % SIDES, row = d.y > 0.12 ? 2 : d.y > -0.25 ? 1 : 0; cell[s * 3 + row] += l; n[s * 3 + row]++;
      if (d.y < -0.25) { low[0] += r; low[1] += g; low[2] += b; nl++; } else { up[0] += r; up[1] += g; up[2] += b; nu++; }
    }
    all /= W * H; for (let i = 0; i < cell.length; i++) if (n[i] > 3) { const v = cell[i] / n[i]; map[i] += (v - map[i]) * (known[i] ? 0.25 : 1); known[i] = 1; }
    // the bright places pull the light towards them; a floor in the sun does so a little less than a window
    let mean = 0, m = 0, top = 0; for (let i = 0; i < map.length; i++) if (known[i]) { mean += map[i]; m++; top = Math.max(top, map[i]); } mean /= m || 1; sum.set(0, 0, 0); let pull = 0;
    for (let s = 0; s < SIDES; s++) for (let row = 0; row < 3; row++) { const i = s * 3 + row; if (!known[i]) continue; const v = Math.max(0, map[i] - mean * 1.12) * [0.45, 1, 0.8][row], a = s / SIDES * Math.PI * 2; sum.x += Math.sin(a) * v; sum.z -= Math.cos(a) * v; pull += v; }
    const l = Math.hypot(sum.x, sum.z), sure = clamp((top / (mean + 0.02) - 1.25) / 1.6, 0, 1) * clamp(l / (pull + 1e-4) * 1.3, 0, 1); LIGHT.soft += (sure - LIGHT.soft) * 0.3;
    if (l > 1e-4 && sure > 0.05) want.set(sum.x / l * (0.35 + 0.65 * sure), 1.02 - 0.3 * sure, sum.z / l * (0.35 + 0.65 * sure)).normalize(); else want.set(START.x * 0.5, 1, START.z * 0.5).normalize();
    const e = first ? 1 : 0.25, tone = (q, k3, to) => { const z = q.map((v) => v / Math.max(1, k3)), L = 0.2126 * z[0] + 0.7152 * z[1] + 0.0722 * z[2] + 1e-4, f = clamp(Math.sqrt(L / (all + 1e-3)), 0.72, 1.35); z.forEach((v, i) => { to[i] += (f * (1 + 0.6 * (clamp(v / L, 0.5, 1.6) - 1)) - to[i]) * e; }); };
    if (nu) tone(up, nu, LIGHT.high.value); if (nl) tone(low, nl, LIGHT.low.value); LIGHT.key.value += (0.72 + 0.4 * sure - LIGHT.key.value) * e; LIGHT.grain.value = 0.018 + 0.04 * clamp(1 - all / 0.22, 0, 1); if (first) now.copy(want); first = false; LIGHT.seen = true;
  }
  return { tick(dt, turn) { if ((wait -= dt) <= 0) { wait = 0.2; read(turn); } now.lerp(want, Math.min(1, dt * 2.2)).normalize(); Object.assign(LIGHT.from, { x: now.x, y: now.y, z: now.z }); }, reset, LIGHT };
}
