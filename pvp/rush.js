// Spots a player running, from the phone's own accelerometer. No DOM except in watchRush.

export const RUSH = { peak: 5, steps: 4, minGapMs: 200, maxGapMs: 480 };

/** Returns feed(accel, ms). It answers true once when quick, hard steps come in a row. accel includes gravity, in m/s². */
export function rushDetector(conf = RUSH) {
  let steps = 0, last = -Infinity, above = false, calls = false;
  return ({ x, y, z }, ms) => {
    // Length of the vector ignores how the phone is held; at rest it is just gravity.
    const jolt = Math.hypot(x, y, z) - 9.81;
    if (ms - last > conf.maxGapMs) { steps = 0; calls = false; }
    if (jolt < conf.peak / 2) above = false;
    if (above || jolt < conf.peak || ms - last < conf.minGapMs) return false;
    above = true;
    steps++;
    last = ms;
    if (steps < conf.steps || calls) return false;
    calls = true; // one call per run, however long it lasts
    return true;
  };
}

/** Calls onRush when this phone's owner starts running. The page must already have motion permission. */
export function watchRush(onRush, conf) {
  if (typeof window === 'undefined') return () => {};
  const feed = rushDetector(conf);
  const hear = (e) => { const a = e.accelerationIncludingGravity; if (a && a.x != null && feed(a, e.timeStamp)) onRush(); };
  window.addEventListener('devicemotion', hear);
  return () => window.removeEventListener('devicemotion', hear);
}

/**
 * Spots an opponent running at this phone, from how fast their box grows. Returns see(id, boxHeight, ms), where
 * boxHeight is a share of the picture's long side. Turning does not change the height, and zooming jumps too fast to count.
 */
export function chargeDetector({ minSpeed = 2.5, maxSpeed = 9, windowMs = 1200, within = 15 } = {}) {
  const FOCAL = 0.77, TALL = 1.7; // an iPhone main camera and an average person, so metres are approximate
  let who = null, seen = [], called = false;
  return (id, h, ms) => {
    const d = FOCAL * TALL / h, prev = seen.at(-1);
    const jump = prev && Math.abs(prev.d - d) > maxSpeed * (ms - prev.ms) / 1000 + d * 0.12;
    if (id !== who || !prev || ms - prev.ms > 600 || jump) { who = id; seen = [{ ms, d }]; called = false; return false; }
    seen.push({ ms, d });
    seen = seen.filter((s) => ms - s.ms <= windowMs);
    if (seen.length < 5 || ms - seen[0].ms < 700) return false;
    // Straight-line fit, so one shaky box does not decide it.
    const n = seen.length, mt = seen.reduce((a, s) => a + s.ms, 0) / n, md = seen.reduce((a, s) => a + s.d, 0) / n;
    const speed = -1000 * seen.reduce((a, s) => a + (s.ms - mt) * (s.d - md), 0) / seen.reduce((a, s) => a + (s.ms - mt) ** 2, 0);
    const closed = seen[0].d - d;
    if (speed < minSpeed / 2) called = false;
    if (called || speed < minSpeed || speed > maxSpeed || d > within || closed < 2 || closed < seen[0].d * 0.2) return false;
    called = true;
    return true;
  };
}
