// Rep counter from raw accelerometer samples (m/s², gravity included).
// shortcut: threshold + hysteresis peak detection on |a| minus a slow gravity baseline;
// works for rhythmic exercises with the phone in hand/armband, not a trained per-exercise model.
export function createRepCounter({ threshold = 1.2, minGap = 0.6 } = {}) {
  let base = null, smooth = 0, armed = true, last = -Infinity, count = 0;
  return {
    push(x, y, z, t) {
      const m = Math.hypot(x, y, z);
      base = base === null ? m : base * 0.995 + m * 0.005;
      smooth = smooth * 0.8 + (m - base) * 0.2;
      if (armed && smooth > threshold && t - last >= minGap) { count++; last = t; armed = false; }
      else if (!armed && smooth < threshold * 0.3) armed = true;
      return count;
    },
    get count() { return count; },
  };
}
