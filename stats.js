// Pure training statistics: no DOM, no storage. Sets: { kg, reps, type?, rpe?, auto? }.
export const e1rm = s => (+s.kg || 0) * (1 + (+s.reps || 0) / 30); // Epley
export const isWork = s => s.type !== 'riscaldamento';
export const workSets = it => it.sets.filter(isWork);
export const volume = session => session.items.reduce((v, it) => v + workSets(it).reduce((a, s) => a + (+s.kg || 0) * (+s.reps || 0), 0), 0);

export function weekStart(t) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // Monday
  return d.getTime();
}
const prevWeek = w => weekStart(w - 3 * 864e5); // DST-safe step back

// Consecutive weeks reaching the goal; the current week counts only once reached.
export function streak(sessions, goal, now = Date.now()) {
  const counts = new Map();
  for (const s of sessions) counts.set(weekStart(s.end), (counts.get(weekStart(s.end)) || 0) + 1);
  let w = weekStart(now), n = (counts.get(w) || 0) >= goal ? 1 : 0;
  for (w = prevWeek(w); (counts.get(w) || 0) >= goal; w = prevWeek(w)) n++;
  return n;
}

export function weeklyVolume(sessions, weeks = 8, now = Date.now()) {
  const out = [];
  for (let w = weekStart(now), i = 0; i < weeks; i++, w = prevWeek(w)) out.unshift({ week: w, kg: 0 });
  for (const s of sessions) { const b = out.find(o => o.week === weekStart(s.end)); if (b) b.kg += volume(s); }
  return out;
}

// Personal records set by `session` versus all `prior` sessions (first time doing an exercise is not a record).
export function prs(prior, session) {
  const out = [];
  for (const it of session.items) {
    const now = workSets(it);
    const before = prior.flatMap(s => s.items.filter(x => x.ex === it.ex).flatMap(workSets));
    if (!now.length || !before.length) continue;
    const max = (arr, f) => Math.max(0, ...arr.map(f));
    const kg = max(now, s => +s.kg || 0);
    if (kg > 0) {
      if (kg > max(before, s => +s.kg || 0)) out.push({ ex: it.ex, kind: 'Peso massimo', value: `${kg} kg` });
      const e = max(now, e1rm);
      if (e > max(before, e1rm)) out.push({ ex: it.ex, kind: '1RM stimato', value: `${e.toFixed(1)} kg` });
    } else {
      const r = max(now, s => +s.reps || 0);
      if (r > max(before, s => +s.reps || 0)) out.push({ ex: it.ex, kind: 'Ripetizioni', value: `${r}` });
    }
  }
  return out;
}

// Totals for sessions ending in [from, to). Calories: strength training ≈ 5 MET × body kg × hours.
// shortcut: flat MET estimate, no heart rate; upgrade if a HR source is ever available.
export function totals(sessions, from = 0, to = Infinity, bodyKg = 75, isTimed = () => false) {
  const list = sessions.filter(s => s.end >= from && s.end < to);
  const minutes = list.reduce((m, s) => m + Math.max(0, s.end - s.start) / 6e4, 0);
  const reps = list.reduce((n, s) => n + s.items.filter(it => !isTimed(it.ex)).reduce((a, it) => a + workSets(it).reduce((b, x) => b + (+x.reps || 0), 0), 0), 0);
  return {
    sessions: list, workouts: list.length, minutes, reps,
    volume: list.reduce((v, s) => v + volume(s), 0),
    kcal: Math.round(5 * bodyKg * (minutes / 60)),
  };
}

// % recovered per muscle: each recent work set adds fatigue decaying with a ~24h time constant.
export function recovery(sessions, exById, muscles, now = Date.now()) {
  const fat = Object.fromEntries(muscles.map(m => [m, 0]));
  for (const s of sessions) {
    const h = (now - s.end) / 36e5;
    if (h > 120 || h < 0) continue;
    const w = Math.exp(-h / 24);
    for (const it of s.items) {
      const n = workSets(it).length;
      exById(it.ex).muscles.forEach((m, i) => { if (m in fat) fat[m] += n * w * (i ? 0.5 : 1); });
    }
  }
  return Object.fromEntries(muscles.map(m => [m, Math.max(0, Math.round(100 - fat[m] * 12))]));
}
