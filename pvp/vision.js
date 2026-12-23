// Hit detection: "is there a player under the crosshair, and which one?"
// 1. A person detector runs on square crops around the crosshair. The tight crop acts as a
//    digital zoom so far players still cover enough pixels; the wide crop handles close ones.
// 2. The person under the crosshair is matched to a player by the bright colour each player wears
//    on top. Everyday clothes were tested and were not reliable enough.

/** Colours players wear, by hue in degrees. Spaced so they survive bad light; orange is left out, and yellow kept narrow, because skin is orange. */
export const COLOURS = {
  red: { hue: 355, css: '#ff3b30' },
  yellow: { hue: 54, width: 17, css: '#ffd60a' },
  green: { hue: 125, css: '#30d158' },
  cyan: { hue: 185, css: '#40e0e8' },
  blue: { hue: 225, css: '#2f6bff' },
  pink: { hue: 318, css: '#ff4fc3' },
};
const NAMES = Object.keys(COLOURS);
export const LIMITS = { minShare: 0.2, minLead: 1.6 };

/** Share of the pixels that show each player colour. */
export function colourShares({ data }) {
  const share = Object.fromEntries(NAMES.map((n) => [n, 0]));
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
    if (max < 45 || d / max < 0.35) continue; // too dark or too grey to name a colour
    const hue = 60 * (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4);
    let best = null, gap = Infinity;
    for (const n of NAMES) {
      const off = Math.abs((hue - COLOURS[n].hue + 540) % 360 - 180);
      if (off < gap && off <= (COLOURS[n].width || 28)) { gap = off; best = n; }
    }
    if (best) share[best]++;
  }
  for (const n of NAMES) share[n] /= data.length / 4;
  return share;
}

/**
 * Decide which player was hit. players: every other player as {id, colour}.
 * With one opponent any person counts, so two people can play with no colours at all.
 */
export function identify(shares, players, limits = LIMITS) {
  if (players.length === 1) return { id: players[0].id, confidence: 1, reason: 'only_opponent' };
  const ranked = players.map((p) => ({ id: p.id, score: shares[p.colour] || 0 })).sort((a, b) => b.score - a.score);
  const [first, second] = ranked;
  if (!first || first.score < limits.minShare) return { id: null, reason: 'unknown_person' };
  if (first.score < second.score * limits.minLead) return { id: null, reason: 'ambiguous' };
  return { id: first.id, confidence: first.score / (first.score + second.score), reason: 'match' };
}

/** Pick the person the crosshair is on. Boxes and point share one coordinate space. */
export function pickTarget(people, x, y, radius = 0) {
  let best = null;
  for (const p of people) {
    const pad = Math.max(radius, p.w * 0.05);
    if (x < p.x - pad || x > p.x + p.w + pad || y < p.y - pad || y > p.y + p.h + pad) continue;
    // When people overlap, the nearer one (feet lower in the picture) blocks the shot.
    const direct = x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + p.h;
    if (!best || (direct && !best.direct) || (direct === best.direct && p.y + p.h > best.y + best.h)) best = { ...p, direct };
  }
  return best;
}

/** True when a detected "person" is really the player's own hand. hand: {x,y,w,h} as shares of the picture. */
export function mostlyInside(p, hand, w, h) {
  const grow = 0.25, x = (hand.x - hand.w * grow) * w, y = (hand.y - hand.h * grow) * h;
  const x2 = x + hand.w * (1 + 2 * grow) * w, y2 = y + hand.h * (1 + 2 * grow) * h;
  const over = Math.max(0, Math.min(p.x + p.w, x2) - Math.max(p.x, x)) * Math.max(0, Math.min(p.y + p.h, y2) - Math.max(p.y, y));
  return over > 0.6 * p.w * p.h;
}

/**
 * Is a person at arm's-length-plus for the khukuri, roughly 1.4 to 2.6 m? Players should never need to touch.
 * Up close the feet and often the head leave the picture, so height alone cannot say "too close"; width can.
 */
export function reach(box, w, h) {
  const long = Math.max(w, h), edge = long * 0.01;
  const cutTop = box.y <= edge, cutBottom = box.y + box.h >= h - edge;
  if (box.w > 0.28 * long || (cutTop && cutBottom)) return 'too_close';
  const tall = box.h > 0.5 * long;
  // Held sideways, the picture is too short to show a near person's full height.
  const cutWide = w > h && cutBottom && box.w > 0.12 * long;
  return tall || cutWide ? 'in_reach' : 'too_far';
}

/**
 * The whole body's box, in source pixels. Near people run off the bottom of the picture, so their height is
 * then guessed from what an upright person's width suggests. It may reach past the picture's edge.
 */
export function wholeBody(box, h) {
  return box.y + box.h < h * 0.99 ? box : { ...box, h: Math.max(box.h, box.w * 2.6) };
}
/** A point on a body as [u, v], and back. Both use body height, because width changes as arms move. */
export const spotOn = (body, x, y) => [(x - body.x - body.w / 2) / body.h, (y - body.y) / body.h];
export const pointOf = (body, { u, v }) => [body.x + body.w / 2 + u * body.h, body.y + v * body.h];

const INPUT = 320;

export class HitDetector {
  /** source: a video, image or canvas showing the live camera. */
  constructor(source, { assetBase = new URL('./vendor/', import.meta.url).href, minScore = 0.35, delegate = 'GPU' } = {}) {
    Object.assign(this, { source, assetBase, minScore, delegate });
    this.crop = Object.assign(document.createElement('canvas'), { width: INPUT, height: INPUT });
    this.ctx = this.crop.getContext('2d', { willReadFrequently: true });
    this.patch = Object.assign(document.createElement('canvas'), { width: 24, height: 24 });
    this.pctx = this.patch.getContext('2d', { willReadFrequently: true });
  }

  async load() {
    // Shared with the hand shield, whichever loads first.
    globalThis.LWVision ??= import(this.assetBase + 'vision_bundle.mjs').then(async (vision) => ({
      vision, fileset: await vision.FilesetResolver.forVisionTasks(this.assetBase + 'wasm'),
    }));
    const shared = globalThis.LWVision;
    let kit;
    try { kit = await shared; } catch (e) { if (globalThis.LWVision === shared) globalThis.LWVision = undefined; throw e; }
    const { vision: { ObjectDetector }, fileset: files } = kit;
    const make = (delegate) => ObjectDetector.createFromOptions(files, {
      baseOptions: { modelAssetPath: this.assetBase + 'efficientdet_lite0.tflite', delegate },
      runningMode: 'IMAGE', scoreThreshold: this.minScore, categoryAllowlist: ['person'], maxResults: 8,
    });
    try { this.model = await make(this.delegate); } catch (e) {
      if (this.delegate === 'CPU') throw e;
      this.delegate = 'CPU';
      this.model = await make('CPU');
    }
  }

  size() {
    const s = this.source;
    return [s.videoWidth || s.naturalWidth || s.width, s.videoHeight || s.naturalHeight || s.height];
  }

  /** People inside a square crop of `side` source pixels centred on (cx, cy), in source pixels. */
  detectCrop(cx, cy, side) {
    const x0 = cx - side / 2, y0 = cy - side / 2, k = side / INPUT;
    this.ctx.fillStyle = '#808080';
    this.ctx.fillRect(0, 0, INPUT, INPUT);
    this.ctx.drawImage(this.source, x0, y0, side, side, 0, 0, INPUT, INPUT);
    const people = this.model.detect(this.crop).detections.map((d) => ({
      x: x0 + d.boundingBox.originX * k, y: y0 + d.boundingBox.originY * k,
      w: d.boundingBox.width * k, h: d.boundingBox.height * k, score: d.categories[0].score,
    }));
    const hand = this.ownHand?.();
    return hand ? people.filter((p) => !mostlyInside(p, hand, ...this.size())) : people;
  }

  /** Colours on a detected person's top: the middle of the box only, to keep background out. */
  colours(box) {
    this.pctx.drawImage(this.source, box.x + box.w * 0.3, box.y + box.h * 0.2, box.w * 0.4, box.h * 0.28, 0, 0, 24, 24);
    return colourShares(this.pctx.getImageData(0, 0, 24, 24));
  }

  /** The person under the crosshair now, or null. Crosshair is the frame centre unless given. */
  look({ x, y, radius = 0 } = {}) {
    if (!this.model) throw new Error('call load() first');
    const [w, h] = this.size();
    if (!w) return null;
    const cx = x ?? w / 2, cy = y ?? h / 2, short = Math.min(w, h), r = radius * short;
    // Wide view first; if it finds nobody, or only somebody tiny, look again zoomed in.
    this.people = this.detectCrop(cx, cy, short);
    let hit = pickTarget(this.people, cx, cy, r);
    if (!hit || hit.h < short * 0.25) hit = pickTarget(this.detectCrop(cx, cy, short * 0.4), cx, cy, r) || hit;
    return hit;
  }

  /** Every recognised player in the last wide view, one box each, the one under the crosshair first. */
  everyone(players, aimed) {
    const found = new Map();
    if (aimed.id) found.set(aimed.id, aimed.box);
    for (const p of [...this.people].sort((a, b) => b.h - a.h)) {
      const { id } = identify(this.colours(p), players);
      if (id && !found.has(id)) found.set(id, p);
    }
    return [...found].map(([id, box]) => ({ id, box }));
  }

  /** Resolve a khukuri swing. Same answer as shoot(), or reason 'too_close' / 'too_far'. */
  slash(players) {
    if (!this.model) throw new Error('call load() first');
    const [w, h] = this.size();
    if (!w) return { id: null, reason: 'no_person' };
    // The whole picture, because someone this near overflows the usual crops.
    const box = pickTarget(this.detectCrop(w / 2, h / 2, Math.max(w, h)), w / 2, h / 2);
    if (!box) return { id: null, reason: 'no_person' };
    const range = reach(box, w, h);
    if (range !== 'in_reach') return { id: null, reason: range, box };
    return { ...identify(this.colours(box), players), box };
  }

  /** Resolve a shot. players: every other player as {id, colour}. */
  shoot(players, opts) {
    const box = this.look(opts);
    const result = box ? { ...identify(this.colours(box), players), box } : { id: null, reason: 'no_person' };
    return { ...result, people: this.everyone(players, result) };
  }
}
