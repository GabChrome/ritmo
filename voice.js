// Turns a dictated Italian sentence into a logged exercise:
// "ho fatto 4 serie di curl con bilanciere a Z, 30 chili, 12 ripetizioni".
import { norm, matchExercise } from './plan.js';

const UNITS = { zero: 0, un: 1, uno: 1, una: 1, due: 2, tre: 3, quattro: 4, cinque: 5, sei: 6, sette: 7, otto: 8, nove: 9, dieci: 10, undici: 11, dodici: 12, tredici: 13, quattordici: 14, quindici: 15, sedici: 16, diciassette: 17, diciotto: 18, diciannove: 19 };
const TENS = { venti: 20, trenta: 30, quaranta: 40, cinquanta: 50, sessanta: 60, settanta: 70, ottanta: 80, novanta: 90 };

// One word to a number ("ventidue" -> 22, "cento" -> 100); null when it is not a number.
function wordNum(w) {
  if (w in UNITS) return UNITS[w];
  if (w in TENS) return TENS[w];
  if (w.startsWith('cento')) { const r = w.slice(5) ? wordNum(w.slice(5)) : 0; return r === null ? null : 100 + r; }
  for (const [t, v] of Object.entries(TENS)) { // ventuno, ventotto: the final vowel of the tens drops
    const n = w.startsWith(t) ? UNITS[w.slice(t.length)] : w.startsWith(t.slice(0, -1)) ? UNITS[w.slice(t.length - 1)] : undefined;
    if (n >= 1 && n <= 9) return v + n;
  }
  return null;
}

// Words to tokens: numbers become numbers, "venti due" / "27 virgola 5" / "30 e mezzo" are joined.
function tokens(text) {
  const out = [];
  for (const w of norm(text).replace(/(\d)[,.](\d)/g, '$1.$2').split(' ')) {
    const n = /^\d+(\.\d+)?$/.test(w) ? +w : wordNum(w), last = out.at(-1);
    if (n === null) {
      if (w === 'mezzo' && last === 'e' && typeof out.at(-2) === 'number') { out.pop(); out[out.length - 1] += 0.5; }
      else if (w === 'mezzo' && typeof last === 'number') out[out.length - 1] += 0.5;
      else out.push(w);
    } else if (last === 'virgola' && typeof out.at(-2) === 'number') { out.pop(); out.push(+`${out.pop()}.${n}`); }
    else if (typeof last === 'number' && last >= 20 && last < 100 && last % 10 === 0 && n >= 1 && n <= 9) out[out.length - 1] += n;
    else out.push(n);
  }
  return out;
}

const UNIT_OF = {
  kg: /^(kg|chili|chilo|kili|chilogrammi|chilogrammo)$/, reps: /^(ripetizioni|ripetizione|rip|reps|volte)$/, sets: /^(serie|set)$/,
  secs: /^(secondi|secondo|sec)$/, min: /^(minuti|minuto|min)$/, km: /^(km|chilometri|chilometro)$/,
};
const NOISE = new Set(['ho', 'fatto', 'appena', 'guarda', 'allora', 'ok', 'segna', 'salva', 'aggiungi', 'serie', 'set', 'una', 'un', 'totali', 'totale', 'virgola', 'x']);

// English / gym slang -> the Italian names used in the library (applied to normalised text).
const ALIASES = [
  [/\bpull ?ups?\b/g, 'trazioni'], [/\bchin ?ups?\b/g, 'trazioni presa supina'], [/\bpush ?ups?\b/g, 'piegamenti'],
  [/\bpike piegamenti\b/g, 'piegamenti pike'], [/\bsit ?ups?\b/g, 'crunch'], [/\bdips?\b/g, 'dip'],
  [/\bbench press\b/g, 'panca piana'], [/\bincline bench( press)?\b/g, 'panca inclinata'],
  [/\bromanian dead ?lift\b/g, 'stacco rumeno'], [/\bdead ?lift\b/g, 'stacco da terra'],
  [/\bbulgarian( split)? squats?\b/g, 'squat bulgaro'], [/\blunges?\b/g, 'affondi'], [/\baffondo\b/g, 'affondi'],
  [/\b(military|overhead|shoulder) press\b/g, 'lento avanti'], [/\blat (pull ?down|machine)\b/g, 'lat machine'],
  [/\b(inverted|australian) rows?\b/g, 'rematore inverso'], [/\brows?\b/g, 'rematore'],
  [/\b(bicep|biceps) curls?\b/g, 'curl'], [/\bhammer curls?\b/g, 'curl a martello'],
  [/\bhanging leg raises?\b/g, 'raise gambe alla sbarra'], [/\bleg raises?\b/g, 'sollevamento gambe'],
  [/\b(tricep|triceps) extensions?\b/g, 'french press'], [/\bskull ?crushers?\b/g, 'french press'],
  [/\bjump squats?\b/g, 'squat con salto'], [/\b(jump rope|skipping)\b/g, 'salto della corda'],
  [/\b(running|run)\b/g, 'corsa'], [/\browing\b/g, 'vogatore'], [/\b(bike|bicicletta)\b/g, 'cyclette'],
  [/\bhspu\b/g, 'handstand push up al muro'], [/\bwall handstand\b/g, 'verticale al muro'],
  [/\btrazione\b/g, 'trazioni'], [/\bpiegamento\b/g, 'piegamenti'], [/\bflessioni\b/g, 'piegamenti'],
  [/\bsbarra\b/g, 'sbarra'],
];
const aliased = s => ALIASES.reduce((t, [re, to]) => t.replace(re, to), s);
// "trazioni alla sbarra" is just "trazioni": the generic place/equipment tail would otherwise favour longer names.
const bare = s => s.replace(/\b(alla sbarra|alle parallele|a corpo libero)\b/g, '').replace(/\s+/g, ' ').trim();

function findExercise(name, exercises, prefer) {
  const cands = [...new Set([aliased(name), bare(aliased(name)), name].filter(Boolean))];
  for (const c of cands) { // exact name or id first: "pull up" must never fuzzy-match "muscle up"
    const hit = exercises.find(e => norm(e.name) === c || e.id.replace(/-/g, ' ') === c);
    if (hit) return hit;
  }
  for (const c of cands) { const e = matchExercise(c, prefer) || matchExercise(c, exercises); if (e) return e; }
  return null;
}

export function parseVoice(text, exercises, prefer = []) {
  const t = tokens(text), r = { sets: 0, reps: 0, kg: 0, secs: 0, min: 0, km: 0 }, used = new Set();
  t.forEach((tok, i) => {
    if (typeof tok !== 'number') return;
    for (const [k, re] of Object.entries(UNIT_OF)) if (typeof t[i + 1] === 'string' && re.test(t[i + 1]) && !r[k]) { r[k] = tok; used.add(i).add(i + 1); return; }
  });
  // "12 per 30" without units: reps first, then weight (only when no time/distance was said)
  const bare = t.map((x, i) => i).filter(i => typeof t[i] === 'number' && !used.has(i));
  if (!r.reps && !r.secs && !r.min && bare.length) { r.reps = t[bare[0]]; used.add(bare.shift()); }
  if (!r.kg && !r.secs && !r.min && bare.length) { r.kg = t[bare[0]]; used.add(bare[0]); }
  const name = t.filter((x, i) => typeof x === 'string' && !used.has(i) && !NOISE.has(x)).map(x => (x === 'zeta' ? 'z' : x)).join(' ')
    .replace(/^(di|da|per|e)\s+/, '').replace(/\s+(di|da|per|e)$/, '');
  const ex = findExercise(name, exercises, prefer);
  return { ex, name, sets: r.sets || 1, reps: r.reps, kg: r.kg, secs: r.secs, min: r.min, km: r.km };
}
