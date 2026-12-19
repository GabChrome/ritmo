// Training coach: pure functions that read the log and propose the next step. No DOM, no storage.
import { workSets, e1rm, exerciseHistory, trend, groupLoad } from './stats.js';

// Rep range per goal: reach the top on every set, then make it harder (double progression).
export const RANGES = { forza: [3, 6], ipertrofia: [8, 12], resistenza: [12, 20] };
// Bodyweight reps that earn a harder variant when no skill path says otherwise.
const BW_TOP = { forza: 8, ipertrofia: 15, resistenza: 25 };
const HOLD_TOP = 45;          // seconds of a hold before moving on
const PAUSE_DAYS = 21;        // after this long off an exercise, restart lighter
// Weekly work sets per muscle group that make sense for each goal.
export const WEEKLY_SETS = { forza: [6, 15], ipertrofia: [10, 20], resistenza: [8, 20] };

// "2-20/2, 25, 30" → [2, 4, …, 20, 25, 30]; decimals with a dot (12.5). Empty text means no limit (null).
export function parseLoads(text) {
  const out = new Set();
  for (const part of String(text || '').split(/[,;\s]+/).filter(Boolean)) {
    const m = part.match(/^(\d+(?:\.\d+)?)(?:-(\d+(?:\.\d+)?)(?:\/(\d+(?:\.\d+)?))?)?$/);
    if (!m) continue;
    const a = +m[1], b = m[2] ? +m[2] : a, step = m[3] ? +m[3] : 1;
    for (let v = a; v <= b + 1e-9 && out.size < 400; v += step) out.add(Math.round(v * 100) / 100);
  }
  return out.size ? [...out].sort((x, y) => x - y) : null;
}
// Heaviest load you own that is not above kg (or the lightest one).
export const fitLoad = (kg, loads) => (loads ? [...loads].reverse().find(v => v <= kg + 1e-9) ?? loads[0] : Math.round(kg * 2) / 2);
// Next load above kg: the next one you own, or kg + increment.
export const nextLoad = (kg, loads, inc) => (loads ? loads.find(v => v > kg + 1e-9) ?? null : kg + inc);

const lastItem = (sessions, id) => {
  for (let i = sessions.length - 1; i >= 0; i--) {
    const it = sessions[i].items.find(x => x.ex === id && workSets(x).length);
    if (it) return { s: sessions[i], sets: workSets(it) };
  }
  return null;
};

/*
 * Next-session advice for one exercise.
 * ctx: { mode: 'reps'|'time'|'cardio', goal, reps (planned reps/seconds, optional), increment,
 *        loads (array|null), step: nextStep() result or null, nextName, canNext, now }
 * Returns { kind, text, reps, kg, next } — kind: nuovo, carico, ripetizioni, variante, zavorra, scarico, riprendi, tenuta, cardio.
 */
export function advise(sessions, id, ctx) {
  const { mode = 'reps', goal = 'ipertrofia', increment = 2.5, loads = null, step = null, now = Date.now() } = ctx;
  const last = lastItem(sessions, id);
  const [glo, ghi] = RANGES[goal] || RANGES.ipertrofia;
  // The goal's range, unless the plan asks for reps outside it: then the range starts at the planned reps.
  const inGoal = !ctx.reps || (ctx.reps >= glo && ctx.reps <= ghi), lo = inGoal ? glo : ctx.reps, hi = inGoal ? ghi : lo + (ghi - glo);
  if (!last) {
    if (mode === 'time') return { kind: 'nuovo', text: 'Prima volta: tieni la posizione pulita, anche pochi secondi vanno bene.', reps: ctx.reps || 10 };
    if (mode === 'cardio') return { kind: 'nuovo', text: 'Prima volta: tieni un ritmo con cui riesci a parlare.', reps: ctx.reps || 20 };
    return { kind: 'nuovo', text: `Prima volta: scegli un carico con cui arrivi a ${lo} ripetizioni lasciandone 1-2 di margine.`, reps: lo };
  }
  const days = (now - last.s.end) / 864e5;
  const topKg = Math.max(0, ...last.sets.map(x => +x.kg || 0));
  const best = Math.max(0, ...last.sets.map(x => +x.reps || 0));
  const nextOk = step && ctx.canNext !== false;
  const toNext = (why, reps) => ({ kind: 'variante', next: step.next, reps, text: `${why}: passa a ${ctx.nextName || step.next}${step.nextN ? ` (obiettivo ${step.nextN}${mode === 'time' ? ' s' : ' ripetizioni'})` : ''}. Tieni la variante attuale come riscaldamento.` });

  if (days > PAUSE_DAYS) {
    const kg = topKg ? fitLoad(topKg * 0.9, loads) : 0;
    return { kind: 'riprendi', kg, reps: mode === 'reps' ? lo : Math.max(5, Math.round(best * 0.8)), text: `Non lo fai da ${Math.round(days / 7)} settimane: riparti un po' più leggero${kg ? ` (${kg} kg)` : ''} e risali in 1-2 allenamenti.` };
  }

  if (mode === 'cardio') {
    const km = Math.max(0, ...last.sets.map(x => +x.km || 0));
    return { kind: 'cardio', reps: Math.round(best * 1.1) || 20, text: `Ultima volta ${best} min${km ? ` e ${km} km` : ''}: aumenta la durata o la distanza di circa il 10%, non entrambe insieme.` };
  }

  if (mode === 'time') {
    const top = step?.n || Math.max(HOLD_TOP, ctx.reps || 0);
    if (best >= top && nextOk) return toNext(`Tieni ${best} s`, Math.max(5, Math.round((step.nextN || 10) / 2)));
    if (best >= top) return { kind: 'tenuta', reps: best + 5, text: `Tieni già ${best} s: aggiungi una serie o un po' di zavorra, oppure allunga di 5 s.` };
    const t = Math.min(top, best + (best < 20 ? 2 : 5));
    return { kind: 'tenuta', reps: t, text: `Migliore tenuta ${best} s: punta a ${t} s per serie (a ${top} s passi oltre).` };
  }

  const tr = trend(exerciseHistory(sessions, id));
  if (topKg > 0) {
    const atTop = last.sets.filter(x => (+x.kg || 0) === topKg);
    const minReps = Math.min(...atTop.map(x => +x.reps || 0));
    const rpes = atTop.map(x => +x.rpe).filter(Boolean), hard = rpes.length > 0 && Math.max(...rpes) >= 9.5;
    if (tr?.stalled) {
      const kg = fitLoad(topKg * 0.9, loads);
      return { kind: 'scarico', kg, reps: lo, text: `Fermo da 3 allenamenti: scarica a ${kg} kg per una settimana, ${lo} ripetizioni pulite e lente, poi riprova a salire.` };
    }
    if (minReps >= hi && !hard) {
      const kg = nextLoad(topKg, loads, increment);
      if (kg == null) {
        if (nextOk) return toNext(`Usi già il carico più alto che hai (${topKg} kg)`, lo);
        return { kind: 'ripetizioni', kg: topKg, reps: hi + 2, text: `${topKg} kg è il carico più alto che hai: aggiungi ripetizioni o una serie, oppure rallenta la discesa.` };
      }
      return { kind: 'carico', kg, reps: lo, text: `Hai chiuso tutte le serie a ${hi} ripetizioni: sali a ${kg} kg e riparti da ${lo}.` };
    }
    const r = Math.min(hi, Math.max(lo, minReps + 1));
    return { kind: 'ripetizioni', kg: topKg, reps: r, text: `Resta a ${topKg} kg e punta a ${r} ripetizioni per serie${hard ? ' (ultima volta eri al limite)' : ''}. A ${hi} su tutte le serie sali di carico.` };
  }

  // Bodyweight reps.
  const top = step?.n || Math.max(BW_TOP[goal] || 15, hi);
  if (best >= top && nextOk) return toNext(`Fai ${best} ripetizioni`, Math.max(3, Math.round((step.nextN || lo) / 2)));
  if (best >= top) return { kind: 'zavorra', kg: increment, reps: lo, text: `Fai ${best} ripetizioni: aggiungi ${increment} kg di zavorra (zaino o cintura) e riparti da ${lo}.` };
  if (tr?.stalled) return { kind: 'scarico', reps: best, text: 'Fermo da 3 allenamenti: aggiungi serie negative (discesa in 4-5 s) o assistite con l\'elastico per superare il blocco.' };
  const r = Math.min(top, best + (best < 10 ? 1 : 2));
  return { kind: 'ripetizioni', reps: r, text: `Migliore serie ${best} ripetizioni: punta a ${r}. A ${top} passi alla variante successiva.` };
}

// Whole-log analysis: frequency, weekly volume per group, push/pull balance, trends.
export function overview(sessions, exById, { goal = 'ipertrofia', weeklyGoal = 3, now = Date.now() } = {}) {
  const out = [], DAY = 864e5;
  if (!sessions.length) return [{ tone: 'info', text: 'Registra qualche allenamento: qui troverai l\'analisi dei tuoi progressi e cosa migliorare.' }];
  const last28 = sessions.filter(s => s.end > now - 28 * DAY);
  const perWeek = last28.length / 4;
  if (perWeek < weeklyGoal - 0.5) out.push({ tone: 'warn', text: `Nelle ultime 4 settimane ti alleni ${perWeek.toFixed(1)} volte a settimana contro un obiettivo di ${weeklyGoal}. La costanza conta più di tutto: meglio sessioni brevi che saltarle.` });
  else out.push({ tone: 'ok', text: `Costanza buona: ${perWeek.toFixed(1)} allenamenti a settimana nell'ultimo mese.` });

  const [min, max] = WEEKLY_SETS[goal] || WEEKLY_SETS.ipertrofia;
  const week = groupLoad(sessions, exById, now - 7 * DAY);
  const low = week.filter(g => g.sets < min).map(g => `${g.name.toLowerCase()} (${Math.round(g.sets)})`);
  const high = week.filter(g => g.sets > max + 5).map(g => g.name.toLowerCase());
  if (low.length) out.push({ tone: 'warn', text: `Negli ultimi 7 giorni pochi stimoli per ${low.join(', ')}: con l'obiettivo ${goal} punta ad almeno ${min} serie a settimana per gruppo.` });
  if (high.length) out.push({ tone: 'warn', text: `Volume molto alto per ${high.join(', ')}: oltre ${max} serie a settimana il recupero ne risente più dei risultati.` });

  const month = groupLoad(sessions, exById, now - 28 * DAY), get = n => month.find(g => g.name === n)?.sets || 0;
  const push = get('Petto') + get('Spalle'), pull = get('Schiena');
  if (push + pull >= 12 && push > pull * 1.5) out.push({ tone: 'warn', text: `Spingi molto più di quanto tiri (${Math.round(push)} serie di petto e spalle contro ${Math.round(pull)} di schiena nell'ultimo mese): aggiungi trazioni o rematori per proteggere le spalle.` });
  if (push + pull >= 12 && pull > push * 1.8) out.push({ tone: 'warn', text: 'Tiri molto più di quanto spingi: aggiungi piegamenti, dip o distensioni.' });
  if (last28.length >= 4 && get('Gambe') < 4) out.push({ tone: 'warn', text: 'Le gambe sono quasi ferme nell\'ultimo mese: anche nel calisthenics squat, affondi e pistol fanno la differenza.' });

  const ids = [...new Set(last28.flatMap(s => s.items.map(i => i.ex)))];
  let up = 0, stalled = 0;
  for (const id of ids) { const t = trend(exerciseHistory(sessions, id)); if (!t) continue; if (t.stalled) stalled++; else if (t.pct > 2) up++; }
  if (up) out.push({ tone: 'ok', text: `Stai migliorando su ${up} ${up === 1 ? 'esercizio' : 'esercizi'}.` });
  if (stalled) out.push({ tone: 'warn', text: `${stalled} ${stalled === 1 ? 'esercizio è fermo' : 'esercizi sono fermi'} da almeno 3 allenamenti: sotto trovi come sbloccarli.` });
  return out;
}

// Best marks so far: heaviest set, best e1RM, most reps (or seconds, or minutes), longest distance.
export function bests(sessions, id) {
  const b = { kg: 0, e1rm: 0, reps: 0, km: 0, any: false };
  for (const s of sessions) for (const it of s.items) if (it.ex === id) for (const x of workSets(it)) {
    b.any = true; b.kg = Math.max(b.kg, +x.kg || 0); b.e1rm = Math.max(b.e1rm, e1rm(x)); b.reps = Math.max(b.reps, +x.reps || 0); b.km = Math.max(b.km, +x.km || 0);
  }
  return b;
}
// Does this set beat the previous bests? The first time you do an exercise never counts.
export function isRecord(set, b, mode = 'reps') {
  if (!b.any || set.type === 'riscaldamento' || !(+set.reps > 0)) return false;
  if (mode === 'cardio') return (+set.km || 0) > b.km;
  if (mode === 'reps' && +set.kg > 0) return +set.kg > b.kg || (b.e1rm > 0 && e1rm(set) > b.e1rm + 0.05);
  return (+set.kg || 0) >= b.kg && +set.reps > b.reps;
}

// Suggested rest between sets (seconds): big muscles and hard skills need longer, small muscles and core less.
const REST_BY_MUSCLE = { petto: 150, schiena: 150, quadricipiti: 165, glutei: 150, femorali: 150, spalle: 120, bicipiti: 90, tricipiti: 90, avambracci: 60, addome: 60, polpacci: 60 };
export function restFor(e) {
  if (e.mode === 'cardio') return 0;
  if (e.skill) return 180; // hard skills and isometric holds are neurally taxing
  let r = REST_BY_MUSCLE[e.muscles?.[0]] ?? 90;
  if (e.mode === 'time') return Math.min(r, 90);
  if (e.muscles?.length === 1 && r >= 150) r -= 30; // an isolation lift on a big muscle
  return r;
}
