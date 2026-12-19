// Pure training statistics: no DOM, no storage. Sets: { kg, reps, type?, rpe?, auto? }.
export const e1rm = s => (+s.kg || 0) * (1 + (+s.reps || 0) / 30); // Epley
export const isWork = s => s.type !== 'riscaldamento';
export const workSets = it => it.sets.filter(isWork);
// kg of body weight an exercise moves (0 for loaded exercises); set by the app from the profile weight.
let bodyLoad = () => 0;
export const setBodyLoad = f => { bodyLoad = f; };
export const volume = session => session.items.reduce((v, it) => v + workSets(it).reduce((a, s) => a + ((+s.kg || 0) + bodyLoad(it.ex)) * (+s.reps || 0), 0), 0);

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

// Volume bars for a period: one bar per workout (a single day), per day (up to ~a month), per week (up to ~6 months) or per month.
export function volumeBins(sessions, from, now = Date.now(), single = false) {
  const day = t => new Date(t).setHours(0, 0, 0, 0), monthStart = t => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), 1).getTime(); };
  const inRange = sessions.filter(s => s.end >= from && s.end <= now);
  const fmt = (t, o) => new Date(t).toLocaleDateString('it-IT', o);
  let bins;
  if (single) bins = inRange.map(s => ({ t: s.end, key: s.end, l: new Date(s.end).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }), title: s.name }));
  else {
    const start = from > 0 ? from : Math.min(now, ...inRange.map(s => s.end)), span = (now - start) / 864e5;
    const unit = span <= 32 ? 'd' : span <= 190 ? 'w' : 'm', key = unit === 'd' ? day : unit === 'w' ? weekStart : monthStart;
    const next = t => (unit === 'd' ? day(t + 36e5 * 30) : unit === 'w' ? weekStart(t + 7 * 864e5 + 36e5) : monthStart(t + 32 * 864e5));
    bins = [];
    for (let t = key(start); t <= now; t = next(t)) bins.push({ t, key: t, l: unit === 'm' ? fmt(t, { month: 'short' }) : fmt(t, { day: 'numeric', month: 'numeric' }), title: unit === 'd' ? fmt(t) : unit === 'w' ? 'Settimana del ' + fmt(t) : fmt(t, { month: 'long', year: 'numeric' }) });
    bins = bins.slice(unit === 'd' ? -33 : -24);
    for (const s of inRange) { const b = bins.find(x => x.key === key(s.end)); if (b) b.v = (b.v || 0) + volume(s); }
    const step = Math.ceil(bins.length / 8); // keep the axis readable
    bins.forEach((b, i) => { if (i % step) b.l = ''; });
    return bins.map(b => ({ ...b, v: b.v || 0 }));
  }
  return bins.map(b => ({ ...b, v: volume(sessions.find(s => s.end === b.t)) }));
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

// Recovery time constant in hours: big muscles recover slower than small ones.
// shortcut: typical population averages, not personal data; tune here if they feel off.
export const TAU = { petto: 30, schiena: 34, spalle: 24, bicipiti: 20, tricipiti: 20, quadricipiti: 36, femorali: 36, glutei: 34, polpacci: 18, addome: 18, avambracci: 16 };
const FATIGUE_PER_PCT = 13; // one unit of fatigue costs this many % of recovery
const READY = 90;           // a muscle counts as ready at this %

// Effort of one set: heavier relative to your best (e1RM) and higher RPE cost more.
function effort(set, best) {
  const ratio = +set.kg > 0 && best > 0 ? Math.min(1, Math.max(0.4, e1rm(set) / best)) : 0.8;
  return (0.5 + 0.5 * ratio) * (+set.rpe ? 0.5 + set.rpe / 16 : 1);
}

function fatigue(sessions, exById, muscles, now) {
  const best = {};
  for (const s of sessions) for (const it of s.items) for (const x of workSets(it)) best[it.ex] = Math.max(best[it.ex] || 0, e1rm(x));
  const fat = Object.fromEntries(muscles.map(m => [m, 0])), last = {};
  for (const s of sessions) {
    const h = (now - s.end) / 36e5;
    if (h > 240 || h < 0) continue;
    for (const it of s.items) {
      const sets = workSets(it);
      if (!sets.length) continue;
      const e = sets.reduce((a, x) => a + effort(x, best[it.ex]), 0);
      exById(it.ex).muscles.forEach((m, i) => {
        if (!(m in fat)) return;
        fat[m] += e * Math.exp(-h / (TAU[m] || 24)) * (i ? 0.5 : 1);
        last[m] = Math.max(last[m] || 0, s.end);
      });
    }
  }
  return { fat, last };
}

// % recovered per muscle (100 = fresh).
export function recovery(sessions, exById, muscles, now = Date.now()) {
  const { fat } = fatigue(sessions, exById, muscles, now);
  return Object.fromEntries(muscles.map(m => [m, Math.max(0, Math.round(100 - fat[m] * FATIGUE_PER_PCT))]));
}

// Per muscle: last time trained and hours until it is back to READY %.
export function recoveryInfo(sessions, exById, muscles, now = Date.now()) {
  const { fat, last } = fatigue(sessions, exById, muscles, now), limit = (100 - READY) / FATIGUE_PER_PCT;
  return Object.fromEntries(muscles.map(m => [m, { last: last[m] || null, readyH: fat[m] > limit ? (TAU[m] || 24) * Math.log(fat[m] / limit) : 0 }]));
}

export const GROUPS = [['Petto', ['petto']], ['Schiena', ['schiena']], ['Spalle', ['spalle']], ['Braccia', ['bicipiti', 'tricipiti', 'avambracci']], ['Gambe', ['quadricipiti', 'femorali', 'polpacci']], ['Core e glutei', ['addome', 'glutei']]];

// Work sets per muscle group for sessions ending in [from, to): primary muscle 1, secondary 0.5.
export function groupLoad(sessions, exById, from = 0, to = Infinity) {
  const out = GROUPS.map(([name]) => ({ name, sets: 0 }));
  for (const s of sessions) {
    if (s.end < from || s.end >= to) continue;
    for (const it of s.items) {
      const n = workSets(it).length;
      exById(it.ex).muscles.forEach((m, i) => { const g = GROUPS.findIndex(x => x[1].includes(m)); if (g >= 0) out[g].sets += n * (i ? 0.5 : 1); });
    }
  }
  return out;
}

// Per-session history of one exercise: heaviest set, best reps, estimated 1RM. Bodyweight exercises (no kg) score by reps.
export function exerciseHistory(sessions, id) {
  const out = [];
  for (const s of sessions) {
    const it = s.items.find(x => x.ex === id), ws = it ? workSets(it).filter(x => (+x.reps || 0) > 0) : [];
    if (!ws.length) continue;
    const top = ws.reduce((a, b) => ((+b.kg || 0) - (+a.kg || 0) || (+b.reps || 0) - (+a.reps || 0)) > 0 ? b : a);
    const maxReps = Math.max(...ws.map(x => +x.reps || 0)), best = Math.max(...ws.map(e1rm));
    out.push({ t: s.end, kg: +top.kg || 0, reps: +top.reps || 0, maxReps, e1rm: best, score: best > 0 ? best : maxReps, sets: ws.length });
  }
  return out.sort((a, b) => a.t - b.t);
}

// Overall change first→last session, and whether the last 3 sessions failed to beat everything before them.
export function trend(h) {
  if (h.length < 2) return null;
  const first = h[0].score, last = h.at(-1).score;
  const pct = first ? ((last - first) / first) * 100 : 0;
  const stalled = h.length >= 4 && Math.max(...h.slice(-3).map(x => x.score)) <= Math.max(...h.slice(0, -3).map(x => x.score));
  return { pct, stalled, days: (h.at(-1).t - h[0].t) / 864e5 };
}

// Best single set per exercise (reps, or seconds for holds) across all sessions.
export function bestByEx(sessions) {
  const m = {};
  for (const s of sessions) for (const it of s.items) for (const x of workSets(it)) { const v = +x.reps || 0; if (v > (m[it.ex] || 0)) m[it.ex] = v; }
  return m;
}

// Highest reached step of a skill path: the best of what the logs prove and what you marked by hand (-1 = none yet).
export function skillLevel(skill, best, manual = -1) {
  let auto = -1;
  skill.levels.forEach((l, i) => { if ((best[l.ex] || 0) >= l.n) auto = i; });
  return { auto, done: Math.max(auto, manual) };
}
