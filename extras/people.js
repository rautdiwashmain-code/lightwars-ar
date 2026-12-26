// Bodies that walk, fight and fall: the zombies and the fighters of Adventure. They reuse the human body of the visuals module
// (one body, one texture, one draw call each) and give it its own skin, clothes and movement. All movement is worked out here, no clips:
// feet are placed on the floor and stay there while the body passes over them, so nobody slides.

// Added to the body's own shader. style picks what the body is made of; everything is drawn from the place on the body, so no extra pictures are needed.
export const STYLE = { human: 0, zombie: 1, stone: 2, metal: 3, lava: 4, ice: 5, mummy: 6, scales: 7, shadow: 8, bones: 9, ninja: 10, ash: 11 };
import { LIGHT } from './roomlight.js?v=56';
const HEAD = `
  uniform vec3 high, low; uniform float keyK, grain_;
  uniform int style; uniform float seed, gore, glowK, flat_, floorY, fade_; uniform vec3 pants, glow, tone, eyes, soak; uniform float pantsK, eyesK, soakK, auraK; uniform vec3 aura, woundC; uniform vec4 wounds[8];
  float nz(vec3 p, float f) { p = p * f + seed; vec3 w = vec3(0.4, 0.2, 0.4); return texture2D(detail, p.xy).b * w.x + texture2D(detail, p.zy + 0.37).b * w.z + texture2D(detail, p.xz + 0.71).b * w.y; }
  float h1(vec3 p) { p = fract(p * 0.1031 + seed * 0.07); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
  float vn(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h1(i), h1(i + vec3(1, 0, 0)), f.x), mix(h1(i + vec3(0, 1, 0)), h1(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(h1(i + vec3(0, 0, 1)), h1(i + vec3(1, 0, 1)), f.x), mix(h1(i + vec3(0, 1, 1)), h1(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
  float fb(vec3 p) { return vn(p) * 0.6 + vn(p * 2.7) * 0.28 + vn(p * 6.1) * 0.12; }
  vec3 lit_ = vec3(0.0); float shine_ = 0.0, bump_ = 0.0, bumpK_ = 0.0, matte_ = 0.0;
  void dress(inout vec3 c, vec3 t, vec3 k, float cloth, float hair, float isHead, bool loose) {
    vec3 p = vRest; float skin = k.r * (1.0 - hair), jeans = (1.0 - k.r) * (1.0 - cloth) * (1.0 - isHead) * smoothstep(0.1, 0.13, p.y), lum = dot(t, vec3(0.33));
    c = mix(c, pants * (0.35 + lum * 1.9), jeans * pantsK);
    float eyeL = length((p - vec3(-0.0325, 1.692, -0.118)) * vec3(1.0, 1.35, 0.6)), eyeR = length((p - vec3(0.0325, 1.692, -0.118)) * vec3(1.0, 1.35, 0.6)), eye = min(eyeL, eyeR) , ball = isHead * (1.0 - smoothstep(0.0105, 0.0145, eye));
    lit_ = aura * auraK * pow(1.0 - abs(dot(normalize(vN), normalize(cameraPosition - vP))), 2.2);
    if (loose) { if (style >= 2 && style != 8) c = tone * 0.4; return; }
    vec3 own = c;
    if (style == 1) {
      float a = nz(p, 2.1), b = nz(p, 7.0), f = nz(p, 19.0), g = dot(c, vec3(0.33));
      vec3 dead = tone * (0.16 + 2.1 * g); dead = mix(dead, vec3(0.13, 0.12, 0.11), smoothstep(0.54, 0.72, a) * 0.6); dead = mix(dead, vec3(0.27, 0.13, 0.14), smoothstep(0.58, 0.7, b) * 0.4);
      float vein = 1.0 - smoothstep(0.0, 0.035, abs(b - 0.47)); dead = mix(dead, vec3(0.10, 0.10, 0.13), vein * 0.3);
      c = mix(c, dead, skin * 0.95);
      // sunken eyes and cheeks
      float pit = isHead * (1.0 - smoothstep(0.014, 0.036, eye)); c = mix(c, vec3(0.05, 0.032, 0.03), pit * 0.82 * (1.0 - ball));
      vec2 ch = vec2(abs(p.x) - 0.052, p.y - 1.635); c *= 1.0 - 0.5 * isHead * skin * (1.0 - smoothstep(0.01, 0.035, length(ch * vec2(1.0, 0.7))));
      // open wounds: raw middle, dark rim
      float w = nz(p + 3.1, 3.3) * 0.72 + f * 0.28, hole = smoothstep(0.605 - gore * 0.09, 0.63 - gore * 0.09, w), rim = smoothstep(0.56 - gore * 0.09, 0.605 - gore * 0.09, w) - hole;
      vec3 raw = mix(vec3(0.075, 0.008, 0.006), vec3(0.20, 0.035, 0.024), f); float wound = hole * (1.0 - ball) * (isHead > 0.5 ? step(0.035, eye) : 1.0) * (1.0 - hair);
      c = mix(c, vec3(0.07, 0.018, 0.014), rim * 0.75 * (1.0 - hair)); c = mix(c, raw, wound); shine_ = wound * 0.6; bump_ = w; bumpK_ = 0.9 * max(wound, rim);
      // dirt on the clothes, old blood from the mouth down the chest
      float grime = smoothstep(0.4, 0.68, a * 0.6 + b * 0.4); c *= 1.0 - 0.62 * grime * (cloth + jeans); c = mix(c, c * vec3(0.72, 0.6, 0.42), (cloth + jeans) * 0.75);
      float mouth = isHead * (1.0 - smoothstep(0.012, 0.045, length((p - vec3(0.0, 1.622, -0.125)) * vec3(0.75, 1.0, 0.5)))), front = smoothstep(0.02, -0.08, p.z);
      float drip = front * smoothstep(0.0, 0.18, 0.15 + (b - 0.5) * 0.45 - abs(p.x) - max(0.0, 1.3 - p.y) * 0.22) * smoothstep(0.95, 1.4, p.y) * (1.0 - isHead);
      float chin = isHead * front * (1.0 - smoothstep(0.02, 0.055, abs(p.x) + (0.5 - b) * 0.05)) * step(p.y, 1.625);
      float hands = smoothstep(0.42, 0.56, abs(p.x)) * smoothstep(0.35, 0.6, b); float bl = clamp(max(max(mouth, chin), max(drip, hands)) * (0.45 + gore), 0.0, 1.0);
      c = mix(c, mix(vec3(0.035, 0.006, 0.004), vec3(0.11, 0.012, 0.008), f), bl * (1.0 - ball) * 0.88); shine_ = max(shine_, bl * 0.3);
      c = mix(c, vec3(0.62, 0.62, 0.52) * (0.55 + 0.7 * lum), ball); 
    } else if (style == 2) { float a = fb(p * 8.0), b = vn(p * 30.0), f = vn(p * 110.0), cr = 1.0 - smoothstep(0.0, 0.028, abs(a - 0.5)); c = tone * (0.45 + 0.5 * b + 0.35 * f) * (0.6 + 0.55 * lum); c *= 1.0 - 0.75 * cr; bump_ = b + f * 0.5 - cr; bumpK_ = 1.5; lit_ = glow * cr * glowK; }
    else if (style == 3) { vec3 q = fract(p * vec3(9.0, 11.0, 9.0)); float seam = max(step(0.955, q.x), step(0.95, q.y)), f = nz(p, 17.0); c = tone * (0.55 + 0.35 * f) * (0.7 + 0.5 * lum) * (1.0 - 0.7 * seam); shine_ = 0.9; bump_ = f * 0.3 - seam; bumpK_ = 0.7; lit_ = glow * glowK * smoothstep(0.052, 0.045, length(p.xy - vec2(0.0, 1.27))) * step(p.z, 0.0); }
    else if (style == 4) { float a = fb(p * 9.0), b = vn(p * 60.0), cr = 1.0 - smoothstep(0.0, 0.06, abs(a - 0.5)); c = mix(vec3(0.05, 0.035, 0.03), vec3(0.15, 0.11, 0.1), b); lit_ = glow * pow(cr, 1.6) * 1.7 * glowK; bump_ = b - cr; bumpK_ = 1.3; }
    else if (style == 5) { float a = fb(p * 7.0), b = vn(p * 40.0), cr = 1.0 - smoothstep(0.0, 0.016, abs(a - 0.5)); c = mix(tone * 0.45, tone * 0.95, a * 0.7 + b * 0.3) * (0.75 + 0.4 * lum) + cr * 0.22; shine_ = 1.0; bump_ = a + b * 0.4; bumpK_ = 1.2; lit_ = glow * 0.12 * glowK; }
    else if (style == 6) { float f = nz(p, 17.0), y = (p.y + p.x * 0.28 * sin(p.y * 9.0) + abs(p.x) * 0.9) * 26.0, s = fract(y + nz(p, 1.3) * 1.5), gap = smoothstep(0.12, 0.0, s) + smoothstep(0.9, 1.0, s) * 0.6; c = tone * (0.55 + 0.6 * f) * (1.0 - 0.72 * gap) * (0.65 + 0.7 * nz(p, 2.7)); bump_ = s * 0.8 - gap; bumpK_ = 1.1; c = mix(c, vec3(0.02), isHead * (1.0 - smoothstep(0.013, 0.022, eye))); }
    else if (style == 7) { vec2 u = vec2(atan(p.z, abs(p.x) > 0.3 ? p.y - 1.1 : p.x) * 5.0, p.y * 34.0); u.x += 0.5 * mod(floor(u.y), 2.0); vec2 q = fract(u) - vec2(0.5, 0.35); float s = 1.0 - smoothstep(0.2, 0.62, length(q)), a = nz(p, 2.6); vec3 sc = tone * (0.35 + 0.8 * s) * (0.6 + 0.8 * a); c = mix(sc, c * 0.6, clamp(cloth * 0.0 + jeans * 0.85, 0.0, 1.0)); shine_ = 0.4 * s; bump_ = s; bumpK_ = 1.0; }
    else if (style == 8) { float a = nz(p, 2.4); c = tone * (0.25 + 0.3 * lum); lit_ += glow * glowK * pow(1.0 - abs(dot(normalize(vN), normalize(cameraPosition - vP))), 2.2) * (0.6 + a); }
    else if (style == 9) { float x = abs(p.x), rib = smoothstep(0.35, 0.6, abs(sin((p.y + x * x * 3.0) * 62.0))) * step(1.08, p.y) * step(p.y, 1.44) * step(x, 0.165) * step(0.012, abs(x - 0.02)), spine = step(x, 0.02) * step(0.93, p.y) * step(p.y, 1.55), hip = step(abs(length(vec2(x - 0.07, p.y - 0.97)) - 0.055), 0.022), leg = step(abs(x - 0.105 + max(0.0, p.y - 0.8) * 0.12), 0.024) * step(p.y, 0.86) * step(0.03, abs(p.y - 0.49)), arm = step(0.2, x) * smoothstep(0.03, 0.02, abs(p.y - (1.43 - (x - 0.21) * 0.98))), sk = isHead * step(1.56, p.y); float bn = clamp(rib + spine + hip + leg + arm + sk, 0.0, 1.0), f = nz(p, 14.0); if (bn < 0.5) discard; c = tone * (0.6 + 0.5 * f); bump_ = bn; bumpK_ = 0.8; float so = isHead * (1.0 - smoothstep(0.016, 0.024, eye)); c = mix(c, vec3(0.01), max(so, isHead * step(length((p.xy - vec2(0.0, 1.663)) * vec2(1.6, 1.0)), 0.013))); c = mix(c, vec3(0.02), isHead * step(abs(p.y - 1.622), 0.012) * step(x, 0.035) * step(0.45, abs(fract(x * 130.0) - 0.5) + 0.12)); }
    else if (style == 10) { // dark cloth from head to foot, wound with bands below the elbow and the knee; only the eyes are bare
      float ax = abs(p.x), a = nz(p, 2.3), f = nz(p, 21.0), g = nz(p, 47.0), along = (ax - 0.21 + 1.43 - p.y) * 0.707, arm = step(0.2, ax) * step(0.9, p.y);
      float fore = arm * smoothstep(0.275, 0.29, along) * smoothstep(0.53, 0.515, along), hand = arm * smoothstep(0.515, 0.53, along), shin = smoothstep(0.1, 0.12, p.y) * smoothstep(0.46, 0.44, p.y), foot = step(p.y, 0.11), band = max(fore, shin);
      float q = mix(along * 34.0, p.y * 27.0, step(fore, 0.5)) + (a - 0.5) * 0.9 + p.z * 5.0, s = fract(q), edge = max(smoothstep(0.12, 0.0, s), smoothstep(0.93, 1.0, s));
      float fold = 0.55 + 1.5 * lum * (cloth + jeans) + 0.5 * (1.0 - cloth - jeans); c = tone * fold * (0.62 + 0.5 * f + 0.35 * g); c = mix(c, pants * (0.5 + 0.55 * f + 0.4 * s) * (1.0 - 0.62 * edge), band); c = mix(c, vec3(0.022, 0.02, 0.019) * (0.7 + 0.9 * f), max(hand, foot));
      c = mix(c, c * 1.5 + vec3(0.03, 0.024, 0.016), smoothstep(0.52, 0.75, a) * smoothstep(1.0, 0.0, p.y) * 0.5); bump_ = mix(f * 0.5 + g * 0.35, s * 0.9 - edge, band); bumpK_ = mix(0.4, 0.45, band);
      float bare = isHead * smoothstep(0.027, 0.021, abs(p.y - 1.697)) * smoothstep(-0.035, -0.06, p.z); c = mix(c, own * mix(0.72, 1.0, smoothstep(0.012, 0.03, eye) ), bare); bumpK_ *= 1.0 - bare; matte_ = 0.94 * (1.0 - bare); }
    else if (style == 11) { // the Ash Host: skin burnt to coal with fire still under it, and scorched wool
      float a = nz(p, 2.3), f = nz(p, 17.0), g = nz(p, 43.0), q = fb((p + (vec3(vn(p * 19.0), vn(p * 19.0 + 7.0), vn(p * 19.0 + 13.0)) - 0.5) * 0.04) * 11.0), fine_ = vn(p * 70.0), bare = skin, near = exp(-3.2 * length((p - vec3(0.0, 1.36, -0.05)) * vec3(0.8, 0.7, 1.0))) + isHead * 0.55 + smoothstep(0.42, 0.6, abs(p.x)) * 0.5;
      float hot_ = 0.3 + 0.7 * vn(p * 34.0), cr = smoothstep(0.02 * hot_, 0.0, abs(q - 0.5)) * hot_, deep = smoothstep(0.075, 0.01, abs(q - 0.5)); vec3 coal = mix(vec3(0.035, 0.028, 0.025), vec3(0.135, 0.112, 0.1), smoothstep(0.3, 0.75, f)) * (0.55 + 1.3 * lum); coal = mix(coal, vec3(0.34, 0.31, 0.29), smoothstep(0.6, 0.76, a * 0.6 + g * 0.4) * 0.55); coal *= 1.0 - 0.7 * deep;
      float quilt = pow(abs(sin(atan(p.x, -p.z) * 11.0)), 0.35) * (1.0 - jeans) + jeans; quilt = mix(quilt, pow(abs(sin(length(p.xy - vec2(sign(p.x) * 0.2, 1.43)) * 75.0)), 0.35), step(0.215, abs(p.x)) * (1.0 - jeans)); vec3 wool = tone * (0.35 + 1.5 * lum) * (0.6 + 0.5 * f + 0.3 * g) * (0.45 + 0.6 * quilt); wool = mix(wool, vec3(0.02, 0.016, 0.014), smoothstep(0.5, 0.68, a) * 0.8); wool = mix(wool, vec3(0.22, 0.2, 0.185), smoothstep(0.62, 0.8, nz(p + 4.0, 5.0)) * 0.35);
      c = mix(wool, coal, bare); float pit = isHead * (1.0 - smoothstep(0.014, 0.034, eye)); c = mix(c, vec3(0.008), pit * 0.85); lit_ += glow * glowK * (cr * 1.5 + deep * deep * 0.16 * hot_) * bare * clamp(near, 0.0, 1.0) * (1.0 - pit); bump_ = mix(f * 0.4 + g * 0.3 + quilt * 0.9, q * 0.9 + fine_ * 0.35 - deep * 0.7, bare); bumpK_ = mix(0.45, 1.2, bare); matte_ = 0.75; c = mix(c, vec3(0.02), ball); }
    if (style == 0 && soakK > 0.0) { float a = nz(p, 5.0); c = mix(c, soak, soakK * smoothstep(0.45, 0.6, a) * (cloth + jeans)); }
    // where shots landed: a torn hole, a wet rim, and a run of blood under it
    for (int i = 0; i < 8; i++) { if (wounds[i].w <= 0.0) continue; vec3 o = p - wounds[i].xyz; float f = nz(p, 15.0), r = length(o) / wounds[i].w + (f - 0.5) * 0.9, run = smoothstep(0.45, 0.1, abs(o.x + (f - 0.5) * 0.02) / wounds[i].w) * step(o.y, 0.0) * smoothstep(-6.0, 0.0, o.y / wounds[i].w) * smoothstep(2.0, 1.0, abs(o.z) / wounds[i].w); float hole = smoothstep(0.62, 0.45, r), wet = max(smoothstep(1.5, 0.7, r), run * 0.9); c = mix(c, woundC * (0.5 + 0.8 * f), wet * 0.88); c = mix(c, woundC * 0.16, hole); shine_ = max(shine_, wet * 0.7); }
    lit_ += eyes * ball * eyesK;
  }`;
const pack = (mat) => {
  const swap = (a, b) => { if (!mat.fragmentShader.includes(a)) throw new Error('The body shader has changed: ' + a); mat.fragmentShader = mat.fragmentShader.replace(a, b); };
  swap('void main() {', HEAD + '\nvoid main() {\n if (vP.y < floorY || (fade_ > 0.0 && h1(floor(vRest * 90.0)) < fade_)) discard;');
  swap('vec3 n = normalize(vN), V', 'dress(c, t.rgb, k, cloth, hair, isHead, loose); if (style != 0) { skin = c; }\n vec3 n = normalize(vN), V');
  swap('float ao = mix(0.32', 'if (bumpK_ > 0.0) { vec3 dx = dFdx(vP), dy = dFdy(vP), r1 = cross(dy, n), r2 = cross(n, dx); float d = dot(dx, r1); n = normalize(abs(d) * n - sign(d) * (dFdx(bump_) * r1 + dFdy(bump_) * r2) * bumpK_ * 0.012); }\n float ao = mix(0.32');
  swap('col = col * tint', 'col -= shine * key * matte_; col += shine_ * (0.28 * pow(nh, 26.0) + 0.16 * rim) * step(0.0, l + 0.2);\n col = col * tint + lit_');
  swap('vec3 sky = mix(vec3(0.3, 0.27, 0.24), vec3(0.72, 0.76, 0.82), n.y * 0.5 + 0.5)', 'vec3 sky = mix(vec3(0.3, 0.27, 0.24) * low, vec3(0.72, 0.76, 0.82) * high, n.y * 0.5 + 0.5)'); swap('+ key * 1.05', '+ key * keyK * 1.05'); swap('gl_FragColor = vec4(col, 1.0);', 'col += col * (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233)) + lamp.x * 97.0 + tint.x * 53.0) * 43758.5) - 0.5) * grain_ * 4.0; gl_FragColor = vec4(col, 1.0);');
  const u = mat.uniforms, V = u.lo.value.constructor, C = u.shirt.value.constructor;
  Object.assign(u, { keyK: LIGHT.key, grain_: LIGHT.grain, high: LIGHT.high, low: LIGHT.low, style: { value: 0 }, seed: { value: 0 }, gore: { value: 0 }, glowK: { value: 1 }, flat_: { value: 0 }, floorY: { value: -99 }, fade_: { value: 0 }, pants: { value: new C() }, pantsK: { value: 0 }, glow: { value: new C() }, tone: { value: new C() }, eyes: { value: new C() }, eyesK: { value: 0 }, soak: { value: new C() }, soakK: { value: 0 }, aura: { value: new C() }, auraK: { value: 0 }, woundC: { value: new C(0.16, 0.012, 0.008) }, wounds: { value: new Float32Array(32) } });
  mat.needsUpdate = true; return u;
};

const TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), frac = (x) => x - Math.floor(x), smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }, mix = (a, b, k) => a + (b - a) * k;

export function createPeople(THREE, { vis, scene, floor, lamp }) {
  const V3 = THREE.Vector3, Q = THREE.Quaternion, X = new V3(1, 0, 0), Y = new V3(0, 1, 0), Z = new V3(0, 0, 1);
  const a = new V3(), b = new V3(), c = new V3(), d = new V3(), e = new V3(), q1 = new Q(), q2 = new Q(), q3 = new Q(), eu = new THREE.Euler();

  /**
   * A body. x, z, yaw and size place it; m is what it is doing. Call step(dt) every frame.
   * look: { skin, hair, hairColor, beard, shirt, pants, style, tone, glow, eyes, gore }. size 1 is 1.8 m.
   */
  class Body {
    constructor({ look = {}, size = 1, bulk = 1, head = 1, gait = 'walk' } = {}) {
      const h = (this.h = vis.human({ armed: false, look: { skin: look.skin ?? 'tan', hair: look.hair ?? 'short', hairColor: look.hairColor ?? 'black', beard: look.beard ?? 'none', shirt: look.shirt ?? 'grey' } }));
      this.o = h.object3d; this.size = size; this.bone = h.bone; this.rest = {}; this.gait = gait; this.look = look; this.head = head;
      { const at = {}; for (const n of h.bones) at[n.name] = n.position.clone().add(at[n.parent?.name] || new V3()); this.rest = at; }
      this.u = pack(h.mat); if (lamp) this.u.lamp = lamp; const u = this.u, set = (k, v) => v !== undefined && u[k].value.set(v);
      u.style.value = STYLE[look.style] ?? 0; u.seed.value = look.seed ?? Math.random() * 9; u.gore.value = look.gore ?? 0.5; set('tone', look.tone ?? 0x7d8a63); set('pants', look.pants); u.pantsK.value = look.pants === undefined ? 0 : 1; set('glow', look.glow); u.glowK.value = look.glow === undefined ? 0 : 1; set('eyes', look.eyes); u.eyesK.value = look.eyes === undefined ? 0 : 1.6;
      this.o.scale.setScalar(size); this.bulk(bulk, head);
      this.p = Math.random(); this.t = Math.random() * 9; this.speed = 0; this.act = null; this.lean = 0; this.hitV = 0; this.hitA = 0; this.hitZ = 0; this.hitZV = 0; this.up = 1; this.dead = -1; this.jaw = 0; this.kit = [];
      this.hand = { L: { p: new V3(), pole: new V3() }, R: { p: new V3(), pole: new V3() } }; this.held = []; this.turnBy = 0; this.hop = 0; this.strafe = 0; this.guard = { L: null, R: null };
      h.pose = () => this.pose(); h.shadow0 = h.shadow; scene.add(this.o);
    }
    /** Broad shoulders and thick arms without changing the head or the height. */
    bulk(k, head) { if (k !== 1) { this.bone.spine1.scale.set(k, 1, mix(1, k, 0.8)); this.bone.neck.scale.set(1 / k, 1, 1 / mix(1, k, 0.8)); } if (head !== 1) this.bone.head.scale.setScalar(head); }
    /** Two bones reaching for a point, both in the space of `inv` (the turn of the parent). */
    reach(up, low, end, from, to, pole, parent) {
      const A = this.rest[up], B = this.rest[low], C = this.rest[end], l1 = a.subVectors(B, A).length(), l2 = b.subVectors(C, B).length();
      d.subVectors(to, from); const L = clamp(d.length(), 0.08, (l1 + l2) * 0.998); d.normalize();
      c.copy(pole).addScaledVector(d, -pole.dot(d)).normalize(); const k = clamp((l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), -1, 1), s = Math.sqrt(1 - k * k);
      e.copy(d).multiplyScalar(k * l1).addScaledVector(c, s * l1); // the elbow or knee, from the shoulder or hip
      a.normalize(); b.normalize(); q1.setFromUnitVectors(a, c.copy(e).normalize()); q2.setFromUnitVectors(b, c.copy(d).multiplyScalar(L).sub(e).normalize());
      this.bone[up].quaternion.copy(q3.copy(parent).invert()).multiply(q1); this.bone[low].quaternion.copy(q3.copy(q1).invert()).multiply(q2); return q2;
    }
    pose() {
      const B = this.bone, R = this.rest, T = this.t, z = this.gait === 'zombie' || this.gait === 'rush';
      const v = this.speed / this.size, run = smooth((v - 1.4) / 1.6), duty = mix(z ? 0.66 : 0.6, 0.36, run), stride = clamp(v * (z ? 0.95 : 0.62), 0, z ? 0.62 : 1.05), sway = Math.min(1, stride / 0.35);
      const act = this.act, k = act ? clamp(act.t / act.d, 0, 1) : 0, A = act ? act.f(k, this) : null; // { lean, twist, dip, L, R, step, tip }
      const lean = this.lean + (A?.lean || 0) + (z ? 0.2 : 0.05) + run * 0.2 + this.hitA, twist = (A?.twist || 0) + (z ? Math.sin(this.p * TAU) * 0.16 : Math.sin(this.p * TAU) * 0.1 * sway) + this.hitZ, roll = (z ? Math.sin(this.p * TAU + 0.6) * 0.1 * (0.4 + sway) + Math.sin(T * 0.9) * 0.03 : Math.sin(this.p * TAU) * 0.03 * sway) + (A?.side || 0);
      // hips
      const dip = (A?.dip || 0) + (z ? 0.045 : this.guard.R ? 0.05 : 0.012) + run * 0.05, bob = Math.abs(Math.sin(this.p * TAU)) * 0.028 * sway + run * 0.03 * Math.sin(this.p * TAU * 2), hip = B.hips.position;
      hip.set((z ? 0.035 : 0.02) * Math.sin(this.p * TAU) * sway, 0.895 - dip + bob - (this.sit || 0), (A?.z || 0)); B.hips.quaternion.setFromEuler(eu.set(-lean * 0.25, twist * 0.35, roll, 'YXZ'));
      const hq = B.hips.quaternion;
      B.spine.quaternion.setFromEuler(eu.set(-lean * 0.3, twist * 0.25, -roll * 0.6)); B.spine1.quaternion.setFromEuler(eu.set(-lean * 0.35, twist * 0.35, -roll * 0.6)); B.chest.quaternion.setFromEuler(eu.set(-lean * 0.3, twist * 0.35, (z ? 0.05 * Math.sin(T * 1.3) : 0)));
      B.neck.quaternion.setFromEuler(eu.set(lean * 0.45 + (z ? -0.1 : 0), -twist * 0.5, 0)); B.head.quaternion.setFromEuler(eu.set(lean * 0.5 + (A?.nod || 0) + (z ? 0.08 + Math.sin(T * 1.7) * 0.07 : 0), -twist * 0.4 + (z ? Math.sin(T * 0.8) * 0.12 : 0), z ? 0.26 * Math.sin(this.u.seed.value * 7) + Math.sin(T * 1.1) * 0.08 : 0));
      // feet, planted
      for (const [s, sx, off] of [['L', -1, 0], ['R', 1, 0.5]]) {
        const ph = frac(this.p + off), drag = z && s === 'L', on = ph < duty, x = on ? ph / duty : (ph - duty) / (1 - duty), w = on ? x - 0.5 : 0.5 - smooth(x), lift = on ? 0 : Math.sin(x * Math.PI) * mix(drag ? 0.02 : 0.085, 0.24, run) * sway;
        const side = sx * (z ? 0.1 : this.guard.R ? 0.15 : 0.1), sp = this.strafe, fz = w * stride * Math.cos(sp), fx = -w * stride * Math.sin(sp);
        const stance = this.guard.R ? (s === 'L' ? -0.17 : 0.15) * (1 - sway * 0.6) : 0; let ax = side + fx, ay = 0.102 + lift, az = fz + stance + 0.015;
        const kick = s === 'R' ? A?.kick : A?.kickL; if (A?.tuck) { ay = mix(ay, 0.5, A.tuck); az = mix(az, -0.2, A.tuck); } if (kick) { ax = mix(ax, kick[0], kick[3]); ay = mix(ay, kick[1], kick[3]); az = mix(az, kick[2], kick[3]); }
        b.copy(R['thigh' + s]).sub(R.spine).applyQuaternion(q1.copy(B.hips.quaternion).multiply(B.spine.quaternion)).add(a.copy(R.spine).sub(R.hips).applyQuaternion(hq)).add(hip); const from = this.tA.copy(b), par = this.qA.copy(q1);
        this.reach('thigh' + s, 'shin' + s, 'foot' + s, from, this.tB.set(ax, ay, az), this.tC.set(sx * (z ? 0.05 : 0.16) + (kick?.[4] || 0), 0, -1), par);
        const tip = on ? Math.max(0, x - 0.72) * 1.6 * sway : (1 - x) * 0.45 * sway * (drag ? 1.5 : 1); B['foot' + s].quaternion.copy(this.qB.copy(q2).invert()).multiply(q3.setFromEuler(eu.set(-tip, -sx * (z ? 0.25 : 0.14), 0))); if (kick?.[3] > 0) B['foot' + s].quaternion.slerp(q3.setFromEuler(eu.set(-0.55, 0, 0)), Math.min(1, kick[3])); /* in a kick the foot goes along with the shin */
      }
      // hands, in the space of the chest
      const swing = Math.sin(this.p * TAU);
      for (const [s, sx] of [['L', -1], ['R', 1]]) {
        const H = this.hand[s], g = A?.[s] || this.guard[s]; let p = this.tA;
        if (g) { p.set(g[0], g[1], g[2]); if (!A?.[s]) p.y += Math.sin(T * 2.1 + sx) * 0.008; H.pole.set(g[3] ?? sx * 0.7, g[4] ?? -0.8, g[5] ?? 0.3); }
        else if (z) { const n = Math.sin(this.u.seed.value * 5 + sx * 2), up = this.gait === 'rush' ? Math.sin(this.p * TAU + sx) * 0.16 : 0; p.set(sx * (0.2 + 0.05 * n) + Math.sin(T * 1.3 + sx) * 0.03, -0.06 + n * 0.14 + Math.sin(T * 1.7 + sx * 2) * 0.035 + up, -0.5 - 0.06 * n + sx * swing * 0.05); H.pole.set(sx * 0.6, -1, 0.1); }
        else { const w = -sx * swing * sway; p.set(sx * (0.27 - run * 0.03), mix(-0.5, -0.26, run) + Math.abs(w) * 0.05 * (1 + run * 3), mix(-0.05, -0.12, run) + w * mix(0.17, 0.3, run)); H.pole.set(sx * 0.25, -0.2, 1); }
        const fresh = !H.set; H.set = true; H.p.lerp(p, fresh ? 1 : 1 - Math.exp(-(A?.[s] ? 34 : 13) * this.dt));
        const from = this.tB.copy(R['arm' + s]).sub(R.chest), cl = this.tC.copy(R['clav' + s]).sub(R.chest); void cl; B['clav' + s].quaternion.identity();
        const wq = this.reach('arm' + s, 'fore' + s, 'hand' + s, from, H.p, H.pole, this.qA.identity());
        const droop = z ? 0.5 + 0.35 * Math.sin(T * 1.9 + sx * 1.4) : 0; B['hand' + s].quaternion.setFromEuler(eu.set(-droop * (act ? 0.2 : 1), 0, 0)); H.q = (H.q || new Q()).copy(wq);
      }
      // jaw and lids
      const open = clamp(this.jaw + (A?.jaw || 0) + (z ? 0.16 + 0.1 * Math.sin(T * 2.3) : 0), 0, 0.6); B.jaw.rotation.set(-open, 0, 0);
      if (this.bare) B.head.scale.setScalar(1);
      for (const w of this.held) this.hold(w, A);
      if (this.dead >= 0) { // falling: the simulated fall takes over from whatever the body was doing
        const w = smooth(this.dead / 0.28), keep = this.keep ||= this.h.bones.map((n) => n.quaternion.clone()), hp = this.keepHip ||= B.hips.position.clone(); this.h.constructor.prototype.pose.call(this.h, this.dead);
        this.h.bones.forEach((n, i) => { n.quaternion.slerpQuaternions(keep[i], q3.copy(n.quaternion), w); }); B.hips.position.lerpVectors(hp, a.copy(B.hips.position), w); B.jaw.rotation.set(-0.25 * w, 0, 0);
      }
    }
    /** Turns the held weapon: it points from the hand along act.tip, or the resting direction. */
    hold(w, A) {
      const T = A?.tip, tip = this.tA.set(...(T || w.rest)); if (T && w.side === 'L') tip.x *= -1; tip.normalize(); w.now ||= tip.clone(); w.now.lerp(tip, 1 - Math.exp(-(T ? 30 : 12) * this.dt)).normalize();
      // the hand's turn in chest space is H.q; the weapon hangs on the hand bone
      const inv = this.qA.copy(this.hand[w.side].q).multiply(this.bone['hand' + w.side].quaternion).invert(); q1.setFromUnitVectors(this.tB.set(0, 0, -1), w.now); w.o.quaternion.copy(inv).multiply(q1);
    }
    /** Puts a weapon ({ o } from gear.weapon) in a hand. rest is where it points when nothing happens. */
    hold_(side, w, rest = [-0.1, 0.8, -0.6], size = 1) { w.o.position.copy(this.rest['hand' + side]).sub(this.rest['fore' + side]).normalize().multiplyScalar(0.075); w.o.scale.setScalar(size); this.bone['hand' + side].add(w.o); const it = { o: w.o, rest, side, mat: w.o.material }; this.held.push(it); return it; }
    step(dt) {
      this.dt = dt; if (this.dead >= 0) { this.dead += dt; return; } this.t += dt; const v = this.speed / this.size, z = this.gait === 'zombie' || this.gait === 'rush', run = smooth((v - 1.4) / 1.6), duty = mix(z ? 0.66 : 0.6, 0.36, run), stride = clamp(v * (z ? 0.95 : 0.62), 0, z ? 0.62 : 1.05);
      if (stride > 0.02) this.p = frac(this.p + v * dt * duty / stride);
      this.hitV += (-this.hitA * 130 - this.hitV * 13) * dt; this.hitA += this.hitV * dt; this.hitZV += (-this.hitZ * 130 - this.hitZV * 13) * dt; this.hitZ += this.hitZV * dt; this.jaw *= Math.exp(-3 * dt);
      if (this.act && (this.act.t += dt) >= this.act.d) { const done = this.act.done; this.act = null; done?.(); }
    }
    /** flip turns the whole body head over heels round its middle, for rolls and somersaults. */
    place(x, z, yaw, y = floor) { const f = this.flip || 0; this.o.position.set(x, y, z); this.o.rotation.set(f, yaw, 0, 'YXZ'); if (f) { const c = 0.82 * this.size, d = -c * Math.sin(f); this.o.position.y += c * (1 - Math.cos(f)); this.o.position.x += Math.sin(yaw) * d; this.o.position.z += Math.cos(yaw) * d; } }
    /** A shot lands: the body jerks. side is -1 to 1. */
    jolt(n = 1, side = 0) { this.hitV -= 3.2 * n; this.hitZV += side * 5 * n; this.h.flash = Math.min(0.16, this.h.flash + 0.09); this.jaw = Math.min(0.5, this.jaw + 0.25); }
    play(f, d, done) { this.act = { f, d, t: 0, done }; }
    fall() { this.dead = 0; this.h.playing = true; this.h.stay = true; }
    at(name, out = new V3()) { return this.bone[name].getWorldPosition(out); }
    /** Hangs something on a bone. Its places are those of the standing body, in metres from the floor. */
    wear(o, bone, model) { const r = this.rest[bone]; o.position.sub(r); this.bone[bone].add(o); this.kit.push(model || { dispose() {} }); return o; }
    free() { for (const m of this.kit) m.dispose?.(); this.kit = []; this.o.removeFromParent(); this.h.dispose(); }
  }
  for (const k of ['tA', 'tB', 'tC']) Body.prototype[k] = null;
  const make = (o) => { const r = Object.create(Body.prototype); void r; return new Body(o); };
  Object.assign(Body.prototype, { tA: new V3(), tB: new V3(), tC: new V3(), qA: new Q(), qB: new Q(), dt: 0.016 });
  void X; void Y; void Z;
  return { body: make, Body };
}
