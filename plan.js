// Turns free text (a pasted plan or text extracted from a PDF) into workout plans.
// shortcut: line-based heuristics ("Panca piana 4x10"); the AI path handles messy or scanned plans.
export const norm = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

export function matchExercise(name, exercises) {
  const n = norm(name);
  if (!n) return null;
  const words = new Set(n.split(' '));
  let best = null, score = 0;
  for (const e of exercises) {
    const en = norm(e.name);
    if (en === n) return e;
    const ew = en.split(' ');
    const s = ew.filter(w => words.has(w)).length / Math.max(ew.length, words.size);
    if (s > score) { score = s; best = e; }
  }
  return score >= 0.5 ? best : null;
}

const SCHEME = /(\d+)\s*(?:serie|sets?)?\s*(?:x|×|\*|da|of)\s*(\d+)(?:\s*[-–/]\s*\d+)?\s*(?:(s|sec|secondi|")\b|ripetizioni|rip|reps)?/i;
const HEADING = /^(giorno|day|seduta|scheda|allenamento|workout|sessione|lunedi|martedi|mercoledi|giovedi|venerdi|sabato|domenica|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/;

export function parsePlan(text, exercises, fallbackName = 'Scheda importata') {
  const plans = [];
  let cur = null;
  const start = name => { cur = { name, items: [] }; plans.push(cur); };
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.replace(/^\s*(?:[•\-*–]|\d+[.)])\s*/, '').trim();
    if (!line) continue;
    const m = line.match(SCHEME);
    if (!m) {
      if (line.length <= 40 && (/:$/.test(line) || HEADING.test(norm(line)))) start(line.replace(/:$/, '').trim());
      continue;
    }
    const name = line.replace(m[0], ' ').replace(/\b(rec|recupero|rest|riposo)\b.*$/i, '')
      .replace(/^[\s\-–:|,]+|[\s\-–:|,]+$/g, '').trim();
    if (!name) continue;
    if (!cur) start(fallbackName);
    const ex = matchExercise(name, exercises);
    cur.items.push({ name: ex?.name || name, ex: ex?.id || null, sets: +m[1], reps: +m[2], timed: !!m[3] });
  }
  return plans.filter(p => p.items.length);
}
