import { createRepCounter } from './reps.js';
import { EXERCISES, MUSCLES, EQUIPMENT, GEAR, LOADED, SKILLS, CALI_PLANS, nextStep } from './data.js';
import { advise, overview, bests, isRecord, parseLoads, restFor } from './coach.js';
import { GROUPS, e1rm, isWork, workSets, volume, weekStart, streak, weeklyVolume, volumeBins, prs, totals, groupLoad, bestByEx, skillLevel, exerciseHistory, trend, recoveryInfo, recovery as calcRecovery } from './stats.js';
import { bodySVG } from './body.js';
import { parsePlan, matchExercise } from './plan.js';
import { parseVoice } from './voice.js';
import { setBodyLoad } from './stats.js';
import { api, mergeSessions, mergeKv } from './sync.js';

// Signed-in users get their own local cache; signed-out use stays on the plain key.
let auth = JSON.parse(localStorage.getItem('ritmo.auth') || 'null');
const storageKey = () => (auth ? `ritmo.v1.${auth.user.email}` : 'ritmo.v1');
const DEFAULTS = {
  settings: { goal: 'ipertrofia', level: 'intermedio', minutes: 45, equipment: [...EQUIPMENT], rest: 90, sensitivity: 1.2, weeklyGoal: 3, increment: 2.5, bodyKg: 75, heightCm: 0, theme: 'auto', apiKey: '', place: 'palestra', places: null, holdPrep: 5, restMode: 'auto', restBy: {} },
  templates: [], sessions: [], active: null, custom: [], weights: [], skills: {}, folders: [],
  tomb: [], kvAt: {}, kvSnap: {}, // cloud sync bookkeeping
};
const SCHEME = { forza: { sets: 5, reps: 5 }, ipertrofia: { sets: 4, reps: 10 }, resistenza: { sets: 3, reps: 15 } };
const LEVELS = { principiante: { sets: -1, ex: 0.8 }, intermedio: { sets: 0, ex: 1 }, avanzato: { sets: 0, ex: 1.2 }, esperto: { sets: 1, ex: 1.3 } };
const SET_TYPES = [['normale', 'Normale', ''], ['riscaldamento', 'Riscaldamento', 'R'], ['cedimento', 'A cedimento', 'C'], ['drop', 'Drop set', 'D'], ['negativa', 'Negativa (solo discesa)', 'N'], ['assistita', 'Assistita (elastico)', 'A']];
const setShort = (s, j) => SET_TYPES.find(t => t[0] === (s.type || 'normale'))?.[2] || j + 1;
const RPE = ['', 6, 7, 7.5, 8, 8.5, 9, 9.5, 10];
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

const APP_VERSION = '2026-12-19 · filtro progressi';
let db = load();
const applyTheme = () => { const t = db.settings.theme; if (t === 'auto') document.documentElement.removeAttribute('data-theme'); else document.documentElement.dataset.theme = t; };
applyTheme();
let folderView = 'all'; // 'all' | 'none' | folder id
let draft = null, progEx = null, progMetric = 'kg', side = 'front';
let picker = null;                       // { swap: index } | null
let sensor = { idx: -1, counter: null, onMotion: null, timer: 0, mode: 'reps', secs: 0 };
let restEnd = 0, restTotal = 1, audio = null, lastRoute = null;
let period = '7g', calMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime(), calSel = null;
let tplEdit = null, importResult = null, busy = '';
const PERIODS = [['oggi', 'Oggi'], ['7g', '7 giorni'], ['1m', '1 mese'], ['3m', '3 mesi'], ['6m', '6 mesi'], ['9m', '9 mesi'], ['1a', '1 anno'], ['tot', 'Totale']];

function load(raw = localStorage.getItem(storageKey())) {
  try {
    const d = JSON.parse(raw) || {};
    return { ...structuredClone(DEFAULTS), ...d, settings: { ...DEFAULTS.settings, ...d.settings } };
  } catch { return structuredClone(DEFAULTS); }
}
const persist = () => localStorage.setItem(storageKey(), JSON.stringify(db));
const save = () => { persist(); if (auth) scheduleSync(); };
// New schede go into the folder you are looking at (the 'dup' and 'edit' paths keep their own).
function pushTpl(t) {
  if (t.folder === undefined && db.folders.some(f => f.id === folderView)) t.folder = folderView;
  db.templates.push(t);
}
const uid = () => Math.random().toString(36).slice(2, 10);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = s => document.querySelector(s);
// Share of body weight moved by a bodyweight exercise (rough, from biomechanics tables); 0 = not counted.
const BW_SHARE = [[/^(trazioni|muscle-up|dip$|dip-deficit|hspu|piegamenti-un-braccio)/, 1], [/^(pistol|shrimp)/, .85], [/^piegamenti-pike$|^pike-elevato/, .85], [/^pike-pushup/, .7],
  [/^(squat-libero|affondi-libero|cossack|squat-salto)/, .7], [/^(rematore-inverso|archer-row)/, .6], [/^dip-panca/, .55], [/^(piegamenti|typewriter)/, .65]];
const bwShare = e => (e.mode === 'reps' && BW_SHARE.find(([re]) => re.test(e.id))?.[1]) || 0;
const bodyLoadOf = e => Math.round(bwShare(e) * (+db.settings.bodyKg || 0) * 10) / 10;
setBodyLoad(id => { const e = exById(id); return e ? bodyLoadOf(e) : 0; });
const allEx = () => [...EXERCISES, ...db.custom];
const exById = id => allEx().find(e => e.id === id) || { id, name: id, eq: '', muscles: [], mode: 'reps' };
const fmtDate = t => new Date(t).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const fmtNum = n => Math.round(n).toLocaleString('it-IT');
const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const relDay = t => { const d = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5); return d <= 0 ? 'oggi' : d === 1 ? 'ieri' : `${d} giorni fa`; };
const route = () => { const r = location.hash.slice(1); return !VIEWS[r] || (r === 'allena' && !db.active) ? 'oggi' : r; };
const recovery = () => calcRecovery(db.sessions, exById, MUSCLES);
const state = p => (p >= 80 ? ['Recuperato', 'ok'] : p >= 50 ? ['Moderatamente affaticato', 'warn'] : ['Molto affaticato', 'bad']);
const tint = p => `var(--${state(p)[1]})`;
const unitOf = e => (e.mode === 'time' ? 's' : e.mode === 'cardio' ? 'min' : 'rip.');
const unitLong = e => (e.mode === 'time' ? 'Secondi' : e.mode === 'cardio' ? 'Minuti' : 'Ripetizioni');

// Where you train: each place lists the gear you have there and the loads you own.
const defaultPlaces = () => [
  { id: 'palestra', name: 'Palestra', eq: [...new Set([...(db.settings.equipment || EQUIPMENT), 'sbarra', 'parallele', 'panca'])], loads: {} },
  { id: 'casa', name: 'Casa', eq: ['corpo libero', 'sbarra', 'elastici'], loads: {} },
];
const places = () => (db.settings.places ||= defaultPlaces());
const place = () => places().find(p => p.id === db.settings.place) || places()[0];
const gear = () => place().eq;
const canDo = e => gear().includes(e.eq) && (e.needs || []).every(n => gear().includes(n));
const loadsFor = e => (LOADED.includes(e.eq) ? parseLoads(place().loads?.[e.eq]) : null);

/* ---------- training logic ---------- */

// Progressive overload: last top work weight, + increment if every work set hit the target reps.
// Coach advice for the next session of an exercise, using the active place's gear and loads.
function adviceFor(exId, reps) {
  const e = exById(exId), step = nextStep(exId);
  return advise(db.sessions, exId, { mode: e.mode, goal: db.settings.goal, reps, increment: db.settings.increment, loads: loadsFor(e), step, nextName: step && exById(step.next).name, canNext: step ? canDo(exById(step.next)) : false });
}

function generate() {
  const { goal, level, minutes } = db.settings, rec = recovery();
  const n = Math.max(2, Math.round((minutes / 10) * LEVELS[level].ex));
  const focus = MUSCLES.filter(m => rec[m] >= 60).sort((a, b) => rec[b] - rec[a] || Math.random() - 0.5).slice(0, Math.ceil(n / 2) + 1);
  const pool = allEx().filter(e => canDo(e) && e.mode !== 'cardio' && (!e.skill || ['avanzato', 'esperto'].includes(level)));
  const picked = [];
  for (let i = 0; picked.length < n && i < n * 4 && focus.length; i++) {
    const opts = pool.filter(e => e.muscles[0] === focus[i % focus.length] && !picked.includes(e));
    if (opts.length) picked.push(opts[Math.floor(Math.random() * opts.length)]);
  }
  const sc = SCHEME[goal], sets = Math.max(2, sc.sets + LEVELS[level].sets);
  return { name: `Su misura · ${goal}`, items: picked.map(e => ({ ex: e.id, sets: e.mode === 'time' ? 3 : sets, reps: e.mode === 'time' ? 20 + 10 * Object.keys(LEVELS).indexOf(level) : sc.reps })) };
}

function newItem(ex, sets, reps) {
  const a = adviceFor(ex, reps);
  const keep = a.kind === 'variante' || a.kind === 'nuovo'; // the advice is about another exercise or there is no history: keep the plan
  return { ex, target: { sets, reps: keep ? reps : a.reps || reps, kg: keep ? '' : a.kg || '' }, advice: { kind: a.kind, text: a.text, next: a.next || null }, sets: [], ss: false };
}

// past = { at: ms, min: minutes } logs a workout done earlier: no live timer, saved at that date.
function startFrom(tpl, past = null) {
  if (!tpl) return;
  if (db.active && !confirm('C\'è già un allenamento in corso. Sostituirlo?')) return;
  db.active = { id: uid(), name: tpl.name, tplId: tpl.id || null, start: null, acc: 0, past, items: tpl.items.map(x => ({ ...newItem(x.ex, x.sets, x.reps), ss: !!x.ss })) };
  save(); go('allena');
}

// Toast once when a set becomes a personal record.
function cheerRecord(i, j, was) {
  const it = db.active.items[i], e = exById(it.ex);
  if (!was && isRecord(it.sets[j], bests(db.sessions, it.ex), e.mode)) { toast(`Nuovo record su ${e.name}!`); navigator.vibrate?.([40, 40, 120]); }
}

function addSet(i, reps, auto = false, kg) {
  const it = db.active.items[i], prev = it.sets.at(-1);
  it.sets.push({ kg: kg ?? prev?.kg ?? it.target.kg ?? '', reps: reps ?? prev?.reps ?? it.target.reps, km: prev?.km ?? '', type: 'normale', rpe: '', auto });
  save(); render(); cheerRecord(i, it.sets.length - 1, false);
  if (!it.ss && !db.active.past) startRest(it.ex); // inside a superset, rest only after the last exercise of the group
}

const toTpl = items => items.map(it => ('target' in it ? { ex: it.ex, sets: workSets(it).length || it.target.sets, reps: it.target.reps, ss: !!it.ss } : it));

function saveTemplate(items, name) {
  name = prompt('Nome della scheda', name);
  if (!name) return;
  pushTpl({ id: uid(), name, items: toTpl(items) });
  save(); render(); toast('Scheda salvata');
}

// The workout clock runs only between Inizia and Pausa; acc holds the time of earlier runs.
const elapsedMs = a => (a.acc || 0) + (a.start ? Date.now() - a.start : 0);
function finish() {
  const a = db.active;
  a.items = a.items.filter(it => it.sets.length);
  if (!a.items.length) return alert('Nessuna serie registrata: niente da salvare.');
  const s = { ...a, end: Date.now() };
  s.start = s.end - Math.max(elapsedMs(a), 6e4); delete s.acc;
  if (a.past) { s.start = a.past.at; s.end = a.past.at + Math.max(1, a.past.min) * 6e4; delete s.past; }
  s.prs = prs(db.sessions.filter(x => x.end < s.end), s);
  db.sessions.push(s);
  db.sessions.sort((x, y) => x.end - y.end); // past entries slot in by date
  db.active = null; restEnd = 0; save();
  showSummary(s);
  calSel = dayKey(s.end); calMonth = new Date(new Date(s.end).getFullYear(), new Date(s.end).getMonth(), 1).getTime();
  go('diario');
}

/* ---------- derived stats ---------- */

function achievements() {
  const total = db.sessions.length;
  const vol = db.sessions.reduce((v, s) => v + volume(s), 0);
  const prCount = db.sessions.reduce((n, s) => n + (s.prs?.length || 0), 0);
  const sensorSets = db.sessions.reduce((n, s) => n + s.items.reduce((m, it) => m + it.sets.filter(x => x.auto).length, 0), 0);
  const stk = streak(db.sessions, db.settings.weeklyGoal);
  return [
    ['Primo passo', 'Completa il primo allenamento', total >= 1],
    ['Costanza', '10 allenamenti completati', total >= 10],
    ['Veterano', '50 allenamenti completati', total >= 50],
    ['Una tonnellata', '1.000 kg di volume totale', vol >= 1e3],
    ['Montagna', '100.000 kg di volume totale', vol >= 1e5],
    ['Da record', 'Primo record personale', prCount >= 1],
    ['Collezionista', '25 record personali', prCount >= 25],
    ['Inarrestabile', '4 settimane di fila', stk >= 4],
    ['Mano sensibile', '10 serie contate col sensore', sensorSets >= 10],
  ];
}

const thisWeek = () => db.sessions.filter(s => s.end >= weekStart(Date.now()));
const lastDone = tplId => db.sessions.findLast(s => s.tplId === tplId)?.end;
const tplRecovery = (tpl, rec) => {
  const ms = [...new Set(tpl.items.map(x => exById(x.ex).muscles[0]).filter(Boolean))];
  return ms.length ? Math.round(ms.reduce((a, m) => a + rec[m], 0) / ms.length) : 100;
};

/* ---------- small UI pieces ---------- */

function ring(p, size = 96, label = '') {
  return `<svg class="ring" viewBox="0 0 100 100" width="${size}" height="${size}" style="--p:${p};--rc:${tint(p)}" role="img" aria-label="${label || p + '%'}">
    <circle cx="50" cy="50" r="42" class="track"/><circle cx="50" cy="50" r="42" class="val" pathLength="100"/>
    <text x="50" y="50" dy=".35em"><tspan data-count="${p}">${p}</tspan>%</text></svg>`;
}

function bars(data, { h = 120, label }) {
  const max = Math.max(1, ...data.map(d => d.v));
  const w = 300 / data.length;
  return `<svg class="bars" viewBox="0 0 300 ${h + 18}" role="img" aria-label="${label}">
    <defs><linearGradient id="bg-grad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--accent)"/><stop offset="1" stop-color="var(--accent-2)"/></linearGradient></defs>
    ${data.map((d, i) => { const bh = Math.max(2, (d.v / max) * h); return `<rect x="${i * w + w * 0.18}" y="${h - bh}" width="${w * 0.64}" height="${bh}" rx="5" fill="url(#bg-grad)" class="grow" style="--d:${i * 45}ms"><title>${esc(d.t)}: ${fmtNum(d.v)}</title></rect>
      <text x="${i * w + w / 2}" y="${h + 14}" text-anchor="middle">${esc(d.l)}</text>`; }).join('')}</svg>`;
}

const fmtD = t => new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
const METRICS = { kg: ['Peso', x => x.kg, 'kg'], reps: ['Ripetizioni', x => x.maxReps, 'rip'], e1rm: ['1RM stimato', x => Math.round(x.e1rm * 10) / 10, 'kg'] };

function spark(h) {
  const v = h.slice(-10).map(x => x.score), lo = Math.min(...v), sp = Math.max(...v) - lo || 1;
  const pts = v.map((y, i) => `${((i / Math.max(1, v.length - 1)) * 56).toFixed(1)},${(16 - ((y - lo) / sp) * 14).toFixed(1)}`).join(' ');
  return `<svg class="spark" viewBox="-2 -1 60 19" aria-hidden="true"><polyline points="${pts}"/></svg>`;
}

function progChart(h, key) {
  const [, f, unit] = METRICS[key], pts = h.map(x => ({ t: x.t, v: f(x) }));
  if (pts.length < 2) return '<p class="muted">Servono almeno due allenamenti con questo esercizio per vedere l\'andamento.</p>';
  const W = 320, H = 160, L = 34, R = 12, T = 14, B = 26;
  const lo0 = Math.min(...pts.map(p => p.v)), hi0 = Math.max(...pts.map(p => p.v)), padV = (hi0 - lo0) * 0.15 || 1;
  const lo = Math.max(0, lo0 - padV), hi = hi0 + padV, t0 = pts[0].t, tN = pts.at(-1).t || 1;
  const x = t => L + ((t - t0) / (tN - t0 || 1)) * (W - L - R), y = v => H - B - ((v - lo) / (hi - lo)) * (H - B - T);
  const xy = pts.map(p => [x(p.t), y(p.v)]), d = xy.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
  const grid = [0, 0.5, 1].map(k => { const v = lo + (hi - lo) * k; return `<line x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" class="pgrid"/><text x="${L - 6}" y="${(y(v) + 3).toFixed(1)}" class="wlbl" text-anchor="end">${Math.round(v * 10) / 10}</text>`; }).join('');
  return `<svg class="pchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${METRICS[key][0]} da ${pts[0].v} a ${pts.at(-1).v} ${unit}">
    <defs><linearGradient id="parea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--accent)" stop-opacity=".3"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs>
    ${grid}<path d="${d} L${xy.at(-1)[0].toFixed(1)} ${H - B} L${xy[0][0].toFixed(1)} ${H - B} Z" fill="url(#parea)"/><path d="${d}" class="wline"/>
    ${xy.map((p, i) => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${i === xy.length - 1 ? 4.5 : 3}" class="wdot"><title>${fmtD(pts[i].t)}: ${pts[i].v} ${unit}</title></circle>`).join('')}
    <text x="${L}" y="${H - 7}" class="wlbl">${fmtD(t0)}</text><text x="${W - R}" y="${H - 7}" class="wlbl" text-anchor="end">${fmtD(tN)}</text></svg>`;
}

function progressCard(all, ses, from) {
  const used = all.filter(id => ses.some(s => s.items.some(i => i.ex === id && workSets(i).length)));
  const rows = used.map(id => { const h = exerciseHistory(ses, id); return { id, h, tr: trend(h) }; }).filter(r => r.tr);
  const up = rows.filter(r => r.tr.pct > 0 && !r.tr.stalled).sort((a, b) => b.tr.pct - a.tr.pct);
  const low = rows.filter(r => !(r.tr.pct > 0 && !r.tr.stalled)).sort((a, b) => a.tr.pct - b.tr.pct);
  const row = r => `<li><button class="prog-row ${r.id === progEx ? 'on' : ''}" data-act="prog-pick" data-id="${esc(r.id)}"><span class="pn">${esc(exById(r.id).name)}</span>${spark(r.h)}
    <b class="${r.tr.stalled ? 'flat' : r.tr.pct > 0 ? 'up' : 'down'}">${r.tr.stalled ? 'fermo' : (r.tr.pct > 0 ? '+' : '') + Math.round(r.tr.pct) + '%'}</b></button></li>`;
  if (!used.includes(progEx)) progEx = used[0];
  const h = exerciseHistory(ses, progEx), allBw = h.every(x => !x.kg);
  const key = allBw && progMetric !== 'e1rm' ? 'reps' : progMetric, tr = trend(h), f = METRICS[key][1], unit = METRICS[key][2];
  const first = h[0] && f(h[0]), last = h.at(-1) && f(h.at(-1)), best = h.length ? Math.max(...h.map(f)) : 0;
  const weeks = tr ? Math.max(1, Math.round(tr.days / 7)) : 0;
  const diff = tr && first ? ((last - first) / first) * 100 : 0;
  return `<section class="card" style="--i:3"><h2>Progressione esercizi</h2>
    ${rows.length ? `<p class="muted">Quanto sei migliorato su ogni esercizio, dal primo all'ultimo allenamento del periodo. "Fermo" = gli ultimi 3 allenamenti non superano il tuo meglio.</p>
      ${up.length ? `<p class="label">In crescita</p><ul class="plain">${up.map(row).join('')}</ul>` : ''}
      ${low.length ? `<p class="label">Da migliorare</p><ul class="plain">${low.map(row).join('')}</ul>` : ''}` : '<p class="muted">Registra lo stesso esercizio in almeno due allenamenti per vedere i progressi.</p>'}
  </section>
  <section class="card" style="--i:3"><h2>Dettaglio esercizio</h2>
    ${used.length ? `<select data-act-change="prog" aria-label="Esercizio">${used.map(id => `<option value="${esc(id)}" ${id === progEx ? 'selected' : ''}>${esc(exById(id).name)}</option>`).join('')}</select>
      <div class="chips" role="group" aria-label="Misura">${Object.entries(METRICS).map(([k, [l]]) => `<button class="chip ${k === key ? 'on' : ''}" data-act="prog-metric" data-k="${k}" aria-pressed="${k === key}">${l}</button>`).join('')}</div>
      ${tr ? `<div class="kpis"><div><span class="muted">Ultimo</span><b>${last}</b> ${unit}</div><div><span class="muted">Meglio</span><b>${best}</b> ${unit}</div><div><span class="muted">Da inizio</span><b class="${diff >= 0 ? 'up' : 'down'}">${diff > 0 ? '+' : ''}${Math.round(diff)}%</b></div></div>
        <p class="muted">Da ${first} a ${last} ${unit} in ${weeks} ${weeks === 1 ? 'settimana' : 'settimane'}.</p>` : ''}
      ${progChart(h, key)}
      <ul class="plain prog-log">${h.slice(-6).reverse().map(x => `<li class="lib"><span>${fmtD(x.t)}</span><span><b>${x.kg ? x.kg + ' kg × ' : ''}${x.reps}</b> <span class="muted">· ${x.sets} serie</span></span></li>`).join('')}</ul>`
      : '<p class="muted">Nessun allenamento in questo periodo.</p>'}</section>`;
}

function body3d(colorOf, interactive = true) {
  return `<div class="body3d" id="body3d"><div class="flip">
    ${bodySVG('front', colorOf, { interactive })}${bodySVG('back', colorOf, { interactive })}</div><div class="floor"></div></div>`;
}

/* ---------- account & cloud sync ---------- */

let syncTimer = 0, syncing = false, syncMsg = '', invite = '', adminData = null, newInvite = '';
const kvOf = () => ({ templates: JSON.stringify(db.templates), custom: JSON.stringify(db.custom), settings: JSON.stringify({ ...db.settings, apiKey: undefined }), weights: JSON.stringify(db.weights), skills: JSON.stringify(db.skills), folders: JSON.stringify(db.folders) });
const scheduleSync = () => { clearTimeout(syncTimer); syncTimer = setTimeout(sync, 2000); };
const clock = () => new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });

async function sync() {
  if (!auth || syncing || !navigator.onLine) return;
  syncing = true;
  try {
    const { workouts, kv } = await api('/api/data', { token: auth.token });
    const m = mergeSessions(db.sessions, workouts, db.tomb), k = mergeKv(kvOf(), db.kvSnap, db.kvAt, kv);
    const changed = m.sessions.length !== db.sessions.length || m.sessions.some((x, i) => x !== db.sessions[i]) || Object.keys(k.apply).length > 0;
    db.sessions = m.sessions;
    for (const [key, v] of Object.entries(k.apply)) {
      const val = JSON.parse(v);
      if (key === 'settings') db.settings = { ...DEFAULTS.settings, ...val, apiKey: db.settings.apiKey }; else db[key] = val;
    }
    if (m.push.length || k.push.length) await api('/api/data', { method: 'PUT', token: auth.token, body: { workouts: m.push, kv: k.push } });
    db.kvAt = k.at; db.kvSnap = k.snap; persist();
    syncMsg = `Sincronizzato alle ${clock()}`;
    if (changed && !['allena', 'scheda'].includes(route())) render();
  } catch (e) {
    if (e.status === 401) { signOutLocal(); toast('Sessione scaduta: accedi di nuovo'); }
    syncMsg = e.offline ? 'Offline: sincronizzo appena torna la rete' : e.message;
  } finally { syncing = false; if (route() === 'altro') render(); }
}

function signOutLocal() {
  auth = null; adminData = null; newInvite = '';
  localStorage.removeItem('ritmo.auth');
  db = load(); draft = null; render();
}

async function signIn(path, payload) {
  try {
    const r = await api(path, { method: 'POST', body: payload });
    const key = `ritmo.v1.${r.user.email}`, anon = localStorage.getItem('ritmo.v1');
    if (!localStorage.getItem(key) && anon && JSON.parse(anon).sessions?.length && confirm('Vuoi portare nel tuo account gli allenamenti già salvati su questo dispositivo?')) localStorage.setItem(key, anon);
    auth = { token: r.token, user: r.user };
    localStorage.setItem('ritmo.auth', JSON.stringify(auth));
    db = load(); invite = ''; history.replaceState(null, '', location.pathname + '#altro');
    render(); await sync(); toast(`Ciao, ${r.user.name}`);
  } catch (e) { alert(e.message); }
}

async function loadAdmin() {
  try {
    const [i, u] = await Promise.all([api('/api/invites', { token: auth.token }), api('/api/users', { token: auth.token })]);
    adminData = { invites: i.invites, users: u.users };
  } catch { adminData = { invites: [], users: [] }; }
  if (route() === 'altro') render();
}

const inviteLink = code => `${location.origin}${location.pathname}#invito=${code}`;
const field = id => $(`#${id}`)?.value.trim() || '';

function accountCard() {
  if (auth) {
    const a = adminData;
    return `<section class="card" style="--i:0"><h2>Account</h2>
      <p><b>${esc(auth.user.name)}</b><br><span class="muted">${esc(auth.user.email)}${auth.user.admin ? ' · amministratore' : ''}</span></p>
      <p class="muted" role="status">${esc(syncMsg || 'I tuoi dati sono salvati nel cloud.')}</p>
      <div class="row"><button class="btn" data-act="sync-now">Sincronizza ora</button><button class="btn" data-act="sign-out">Esci</button></div>
      ${auth.user.admin ? `<h3>Inviti</h3>
        <label>Nome dell'invitato (facoltativo)<input id="inv-label" maxlength="40" placeholder="Es. Marco"></label>
        <button class="btn primary" data-act="invite-new">Crea link di invito</button>
        ${newInvite ? `<div class="invite-box"><p class="muted">Mandalo alla persona: vale 7 giorni e una sola registrazione.</p><input readonly value="${esc(newInvite)}" aria-label="Link di invito"><button class="btn sm" data-act="invite-copy">Copia link</button></div>` : ''}
        ${a ? `${a.invites.length ? `<ul class="plain">${a.invites.map(i => `<li class="lib"><span><b>${esc(i.label || 'Invito')}</b><span class="muted"> · ${i.used ? 'usato' : new Date(i.expires) < Date.now() ? 'scaduto' : 'in attesa'}</span></span>${i.used ? '' : `<button class="icon" data-act="invite-rm" data-id="${esc(i.id)}" aria-label="Annulla invito">${ic('x')}</button>`}</li>`).join('')}</ul>` : ''}
        <h3>Utenti</h3><ul class="plain">${a.users.map(u => `<li class="lib"><span><b>${esc(u.name)}</b><span class="muted"> · ${esc(u.email)}</span></span><button class="btn sm" data-act="user-reset" data-email="${esc(u.email)}">Nuova password</button></li>`).join('')}</ul>` : '<p class="muted">Carico…</p>'}` : ''}
    </section>`;
  }
  const reg = !!invite;
  return `<section class="card" style="--i:0"><h2>${reg ? 'Crea il tuo account' : 'Accedi'}</h2>
    <p class="muted">${reg ? 'Hai ricevuto un invito: scegli nome, email e password (almeno 8 caratteri).' : 'Con un account i tuoi dati si sincronizzano tra i dispositivi. La registrazione è solo su invito.'}</p>
    ${reg ? '<label>Nome<input id="acc-name" autocomplete="name" maxlength="40"></label>' : ''}
    <label>Email<input id="acc-email" type="email" autocomplete="email"></label>
    <label>Password<input id="acc-pass" type="password" autocomplete="${reg ? 'new-password' : 'current-password'}"></label>
    <button class="btn primary" data-act="${reg ? 'register' : 'login'}">${reg ? 'Crea account' : 'Accedi'}</button>
    ${reg ? '<button class="btn" data-act="invite-cancel">Ho già un account</button>' : ''}
  </section>`;
}

const ICONS = {
  x: '<path d="M6 6l12 12M18 6L6 18"/>', plus: '<path d="M12 5v14M5 12h14"/>', flip: '<path d="M20 12a8 8 0 1 1-2.6-5.9M20 4v5h-5"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>', down: '<path d="M12 5v14M6 13l6 6 6-6"/>', link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/>', copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>',
  spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H4a3 3 0 0 0 4 4M16 6h4a3 3 0 0 1-4 4M12 13v4M8 20h8M10 17h4"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  share: '<path d="M12 15V4M8 8l4-4 4 4M5 13v6h14v-6"/>', timer: '<circle cx="12" cy="13" r="7"/><path d="M12 9v4l2.5 1.5M9.5 3h5"/>',
  left: '<path d="M15 5l-7 7 7 7"/>', right: '<path d="M9 5l7 7-7 7"/>',
};
const ic = (n, fill) => `<svg class="ic${fill ? ' fill' : ''}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;
const dayKey = t => new Date(t).setHours(0, 0, 0, 0);
const toLocalInput = t => { const d = new Date(t); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
const ago = t => { const h = (Date.now() - t) / 36e5; return h < 1 ? 'meno di un\'ora fa' : h < 24 ? `${Math.round(h)} ore fa` : `${Math.round(h / 24)} giorni fa`; };
const fmtDur = m => (m >= 60 ? `${Math.floor(m / 60)} h ${Math.round(m % 60)} min` : `${Math.round(m)} min`);
const isTimed = id => exById(id).mode !== 'reps'; // holds and cardio: no reps to count

function periodFrom(key, now = new Date()) {
  const d = new Date(now);
  if (key === 'oggi') return dayKey(d);
  if (key === '7g') return d.getTime() - 7 * 864e5;
  if (key === '1a') { d.setFullYear(d.getFullYear() - 1); return d.getTime(); }
  if (key === 'tot') return 0;
  d.setMonth(d.getMonth() - parseInt(key, 10)); // '1m' '3m' '6m' '9m'
  return d.getTime();
}

function sessionCard(s) {
  return `<section class="card">
    <div class="ex-head"><h3>${esc(s.name)}</h3><button class="icon" data-act="rm-session" data-id="${s.id}" aria-label="Elimina allenamento">${ic('x')}</button></div>
    <p class="muted">${fmtDate(s.end)} · ${new Date(s.start).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })} · ${fmtDur((s.end - s.start) / 6e4)} · ${fmtNum(volume(s))} kg</p>
    ${s.prs?.length ? `<div class="chips">${s.prs.map(p => `<span class="chip pr-chip">${ic('trophy')} ${esc(exById(p.ex).name)} · ${esc(p.kind)} ${esc(p.value)}</span>`).join('')}</div>` : ''}
    ${s.items.map(it => { const e = exById(it.ex); return `<div class="log-ex"><b>${esc(e.name)}</b>
      <table class="log"><tbody>${it.sets.map((x, j) => `<tr class="${isWork(x) ? '' : 'muted'}"><td>${setShort(x, j)}</td>
        <td>${e.mode === 'cardio' ? `${esc(x.km || 0)} km` : `${esc(x.kg || 0)} kg`}</td><td>${esc(x.reps)} ${unitOf(e)}</td><td>${x.rpe ? 'RPE ' + esc(x.rpe) : ''}${x.auto ? ' <span class="tag">sensore</span>' : ''}</td></tr>`).join('')}</tbody></table></div>`; }).join('')}
  </section>`;
}

function calendar() {
  const m = new Date(calMonth), y = m.getFullYear(), mo = m.getMonth();
  const days = new Date(y, mo + 1, 0).getDate(), offset = (new Date(y, mo, 1).getDay() + 6) % 7;
  const vol = new Map();
  for (const s of db.sessions) vol.set(dayKey(s.end), (vol.get(dayKey(s.end)) || 0) + volume(s) + 1);
  const max = Math.max(1, ...vol.values()), today = dayKey(Date.now());
  const inMonth = db.sessions.filter(s => s.end >= calMonth && s.end < new Date(y, mo + 1, 1).getTime()).length;
  const cells = [...Array(offset)].map(() => '<span></span>').concat([...Array(days)].map((_, i) => {
    const k = new Date(y, mo, i + 1).getTime(), v = vol.get(k);
    return `<button class="day${v ? ' trained' : ''}${k === today ? ' today' : ''}${k === calSel ? ' sel' : ''}" style="--v:${v ? 0.35 + 0.65 * (v / max) : 0}"
      data-act="cal-day" data-k="${k}" aria-label="${new Date(k).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' })}${v ? ', allenamento registrato' : ''}" aria-pressed="${k === calSel}">${i + 1}</button>`;
  }));
  return `<div class="cal-head"><button class="icon" data-act="cal-prev" aria-label="Mese precedente">${ic('left')}</button>
    <div><b>${m.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' })}</b><span class="muted">${inMonth} allenamenti</span></div>
    <button class="icon" data-act="cal-next" aria-label="Mese successivo">${ic('right')}</button></div>
    <div class="cal">${['L', 'M', 'M', 'G', 'V', 'S', 'D'].map(d => `<span class="wd">${d}</span>`).join('')}${cells.join('')}</div>`;
}

function viewDiario() {
  const t = totals(db.sessions, periodFrom(period), Infinity, db.settings.bodyKg, isTimed);
  const sel = calSel !== null ? db.sessions.filter(s => dayKey(s.end) === calSel) : [];
  return `
  <section class="card" style="--i:0">${calendar()}
    ${calSel !== null ? `<div class="day-detail"><h3>${new Date(calSel).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
      ${sel.length ? '' : '<p class="muted">Nessun allenamento in questo giorno.</p>'}</div>` : '<p class="muted">Tocca un giorno per vedere l\'allenamento.</p>'}
    <button class="btn" data-act="log-past">${ic('plus')} Registra allenamento passato${calSel !== null ? ' in questo giorno' : ''}</button>
  </section>
  ${sel.map(sessionCard).join('')}
  <section class="card" style="--i:1"><h2>Totali</h2>
    <div class="chips periods" role="group" aria-label="Periodo">${PERIODS.map(([k, l]) => `<button class="chip ${k === period ? 'on' : ''}" data-act="period" data-k="${k}" aria-pressed="${k === period}">${l}</button>`).join('')}</div>
    <div class="tiles five">
      <div class="tile"><b data-count="${Math.round(t.volume)}">${fmtNum(t.volume)}</b><span>kg sollevati</span></div>
      <div class="tile"><b data-count="${t.workouts}">${t.workouts}</b><span>allenamenti</span></div>
      <div class="tile"><b>${fmtDur(t.minutes)}</b><span>tempo totale</span></div>
      <div class="tile"><b data-count="${t.kcal}">${fmtNum(t.kcal)}</b><span>kcal stimate</span></div>
      <div class="tile"><b data-count="${t.reps}">${fmtNum(t.reps)}</b><span>ripetizioni</span></div>
    </div>
    <p class="muted">Calorie stimate dal tempo di allenamento e dal tuo peso (${db.settings.bodyKg} kg, impostabile in Impostazioni).</p>
  </section>
  <h2 class="section-title">Registro · ${PERIODS.find(p => p[0] === period)[1].toLowerCase()}</h2>
  ${[...t.sessions].reverse().map(sessionCard).join('') || '<p class="muted">Nessun allenamento in questo periodo.</p>'}`;
}

function planPreview() {
  if (busy) return `<div class="card busy" role="status"><span class="spinner"></span>${esc(busy)}</div>`;
  if (!importResult) return '';
  if (!importResult.length) return '<p class="muted">Non ho trovato esercizi nel formato "Nome 4x10". Prova con l\'AI o correggi il testo.</p>';
  return `<div class="plans">${importResult.map((p, i) => `<div class="plan">
    <b>${esc(p.name)}</b>
    <ol>${p.items.map(x => `<li>${esc(x.name)} <span class="muted">${x.sets}×${x.reps}${x.timed ? ' s' : ''}</span>${x.ex ? '' : ' <span class="tag">nuovo esercizio</span>'}</li>`).join('')}</ol>
    <div class="row"><button class="btn primary sm" data-act="plan-save" data-i="${i}">Salva</button><button class="btn sm" data-act="plan-edit" data-i="${i}">Modifica prima</button></div>
  </div>`).join('')}
  ${importResult.length > 1 ? '<button class="btn primary" data-act="plan-save-all">Salva tutte</button>' : ''}</div>`;
}

const shown = () => db.templates.filter(t => folderView === 'all' || (folderView === 'none' ? !db.folders.some(f => f.id === t.folder) : t.folder === folderView));
function folderBar() {
  const n = id => db.templates.filter(t => (id === 'none' ? !db.folders.some(f => f.id === t.folder) : t.folder === id)).length;
  const chip = (id, label, count) => `<button class="chip ${folderView === id ? 'on' : ''}" data-act="folder" data-id="${id}" aria-pressed="${folderView === id}">${esc(label)} <span class="muted">${count}</span></button>`;
  const cur = db.folders.find(f => f.id === folderView);
  return `<div class="chips folders" role="group" aria-label="Cartelle">${chip('all', 'Tutte', db.templates.length)}${db.folders.map(f => chip(f.id, f.name, n(f.id))).join('')}${db.folders.length ? chip('none', 'Senza cartella', n('none')) : ''}<button class="chip" data-act="folder-new">${ic('plus')} Cartella</button></div>
    ${cur ? `<div class="mini"><button data-act="folder-rename">${ic('edit')} Rinomina "${esc(cur.name)}"</button><button data-act="folder-rm">Elimina cartella</button></div>` : ''}`;
}

function viewSchede() {
  const rec = recovery(), hasKey = !!db.settings.apiKey;
  return `${incoming ? `<section class="card span2" style="--i:0"><h2>Scheda condivisa: ${esc(incoming.name)}</h2><p class="muted">${incoming.items.map(i => esc(exById(i.ex)?.name || i.ex)).join(' · ')}</p><div class="row"><button class="btn primary" data-act="incoming-save">Aggiungi alle mie schede</button><button class="btn" data-act="incoming-no">Ignora</button></div></section>` : ''}<section class="card span2" style="--i:0"><div class="ex-head"><h2>Le mie schede</h2><button class="btn primary sm" data-act="new-tpl">${ic('plus')} Nuova</button></div>
    ${folderBar()}
    ${shown().length ? shown().map(t => `${tplRow(t, tplRecovery(t, rec))}<div class="mini"><button data-act="edit-tpl" data-id="${t.id}">${ic('edit')} Modifica</button><button data-act="dup-tpl" data-id="${t.id}">${ic('copy')} Duplica</button><button data-act="share-tpl" data-id="${t.id}">${ic('share')} Condividi</button>${db.folders.length ? `<label class="move" title="Sposta in una cartella"><span>${ic('folder')} ${esc(db.folders.find(f => f.id === t.folder)?.name || 'Senza cartella')}</span><select data-move="${t.id}" aria-label="Sposta ${esc(t.name)} in una cartella"><option value="">Senza cartella</option>${db.folders.map(f => `<option value="${f.id}" ${f.id === t.folder ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select></label>` : ''}<button data-act="rm-tpl" data-id="${t.id}">Elimina</button></div>`).join('')
      : `<p class="muted">${db.templates.length ? 'Nessuna scheda in questa cartella: spostane una con il menu "Sposta" o creane una nuova.' : 'Crea la tua prima scheda, generala con l\'AI o importala da un PDF.'}</p>`}</section>
  <section class="card ai-card" style="--i:1"><h2>${ic('spark')} Crea con l'AI</h2>
    <label for="ai-prompt">Descrivi obiettivo, giorni, attrezzatura e preferenze</label>
    <textarea id="ai-prompt" rows="4" placeholder="Es. Voglio aumentare la massa muscolare, 4 giorni a settimana da 60 minuti, ho bilanciere, manubri e cavi. Niente squat per un problema al ginocchio."></textarea>
    <button class="btn primary glow" data-act="ai-generate" ${busy ? 'disabled' : ''}>${ic('spark')} Crea la scheda</button>
    ${hasKey ? '' : '<p class="muted">Serve la tua chiave API di Claude: inseriscila in <a class="link inline" href="#altro">Impostazioni</a>.</p>'}
  </section>
  <section class="card" style="--i:2"><h2>Importa una scheda</h2>
    <label>File PDF o di testo<input type="file" id="plan-file" accept="application/pdf,.pdf,text/plain,.txt"></label>
    <label for="plan-text">Oppure incolla il testo</label>
    <textarea id="plan-text" rows="4" placeholder="Giorno A:&#10;Panca piana 4x8&#10;Rematore 4x10"></textarea>
    <button class="btn" data-act="import-run" ${busy ? 'disabled' : ''}>Estrai la scheda</button>
    <p class="muted">${hasKey ? 'Uso l\'AI: legge anche PDF scansionati e formati liberi.' : 'Senza chiave API leggo i PDF con testo e le righe tipo "Panca piana 4x10".'}</p>
  </section>
  ${planPreview()}
  <div class="row span2"><a class="btn" href="#skill">Skill calisthenics →</a><a class="btn" href="#esercizi">Libreria esercizi →</a></div>`;
}

function viewScheda() {
  if (!tplEdit) return '<section class="card empty"><p>Nessuna scheda in modifica.</p><a class="btn" href="#schede">Torna alle schede</a></section>';
  const t = tplEdit;
  return `<section class="card" style="--i:0"><h2>${db.templates.some(x => x.id === t.id) ? 'Modifica scheda' : 'Nuova scheda'}</h2>
    <label>Nome<input data-tpl="name" value="${esc(t.name)}" placeholder="Es. Push A" required></label>
    ${t.items.map((x, i) => { const e = exById(x.ex); return `<div class="tpl-item${x.ss ? ' linked' : ''}">
      <div class="ex-head"><button class="ex-name" data-act="info" data-id="${esc(e.id)}">${esc(e.name)}<span class="muted">${esc(e.eq)} · ${e.muscles.map(esc).join(', ') || 'muscolo non indicato'}</span></button>
        <button class="icon" data-act="tpl-rm" data-i="${i}" aria-label="Rimuovi ${esc(e.name)}">${ic('x')}</button></div>
      <div class="grid2"><label>Serie<input type="number" min="1" max="20" data-tpl="sets" data-i="${i}" value="${x.sets}"></label>
        <label>${unitLong(e)}<input type="number" min="1" max="600" data-tpl="reps" data-i="${i}" value="${x.reps}"></label></div>
      <div class="mini"><button data-act="tpl-up" data-i="${i}" ${i ? '' : 'disabled'}>${ic('up')} Su</button><button data-act="tpl-down" data-i="${i}" ${i < t.items.length - 1 ? '' : 'disabled'}>${ic('down')} Giù</button>
        ${i < t.items.length - 1 ? `<button data-act="tpl-ss" data-i="${i}" aria-pressed="${!!x.ss}">${x.ss ? `${ic('link')} Scollega` : `${ic('link')} Superset col successivo`}</button>` : ''}</div>
    </div>`; }).join('') || '<p class="muted">Aggiungi gli esercizi della scheda.</p>'}
    <button class="btn" data-act="pick">${ic('plus')} Aggiungi esercizio</button>
    <div class="row"><button class="btn primary" data-act="tpl-save">Salva scheda</button><button class="btn" data-act="tpl-cancel">Annulla</button></div>
  </section>`;
}

// Turn parsed/AI plans into stored templates, creating custom exercises for unknown names.
function planToTemplate(p) {
  const items = p.items.map(x => {
    let ex = x.ex || matchExercise(x.name, allEx())?.id;
    if (!ex) {
      ex = 'c-' + uid();
      db.custom.push({ id: ex, name: x.name, eq: 'corpo libero', muscles: [], mode: x.timed ? 'time' : 'reps', custom: true });
    }
    return { ex, sets: Math.max(1, x.sets | 0), reps: Math.max(1, x.reps | 0), ss: false };
  });
  return { id: uid(), name: p.name || 'Scheda', items };
}

// file/text are captured before runBusy re-renders the form.
async function readPlanInput(file, text) {
  if (file && file.size > 20e6) throw new Error('File troppo grande (massimo 20 MB).');
  const isPdf = file && (file.type === 'application/pdf' || /\.pdf$/i.test(file.name));
  if (db.settings.apiKey) {
    const { aiPlans } = await import('./ai.js');
    const pdfBase64 = isPdf ? await new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = ko; r.readAsDataURL(file); }) : null;
    const body = isPdf ? text : [file && !isPdf ? await file.text() : '', text].filter(Boolean).join('\n');
    return fromAi(await aiPlans({ apiKey: db.settings.apiKey, prompt: body, pdfBase64, library: allEx().map(e => e.name), mode: 'leggi' }));
  }
  let src = text;
  if (file) src = (isPdf ? await (await import('./ai.js')).pdfText(await file.arrayBuffer()) : await file.text()) + '\n' + text;
  return parsePlan(src, allEx(), file ? file.name.replace(/\.\w+$/, '') : 'Scheda importata');
}

const fromAi = schede => schede.map(s => ({ name: s.nome, items: s.esercizi.map(e => { const m = matchExercise(e.nome, allEx()); return { name: m?.name || e.nome, ex: m?.id || null, sets: e.serie, reps: e.ripetizioni, timed: e.a_tempo }; }) }));

async function runBusy(label, fn) {
  busy = label; importResult = null; render();
  try { importResult = await fn(); }
  catch (e) { alert(e.message || 'Qualcosa è andato storto.'); }
  finally { busy = ''; render(); document.querySelector('.plans')?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' }); }
}

/* ---------- views ---------- */

const DOW = ['D', 'L', 'M', 'M', 'G', 'V', 'S'];
const DOW_FULL = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
// Training weekdays: your habit over the last 8 weeks, topped up with evenly spread days up to the weekly goal.
function planDays() {
  const goal = Math.min(7, db.settings.weeklyGoal), cnt = Array(7).fill(0), since = Date.now() - 56 * 864e5;
  for (const s of db.sessions) if (s.end >= since) cnt[new Date(s.end).getDay()]++;
  const days = cnt.map((n, d) => [n, d]).filter(x => x[0] > 1).sort((a, b) => b[0] - a[0]).slice(0, goal).map(x => x[1]);
  for (const d of [1, 3, 5, 0, 2, 4, 6]) if (days.length < goal && !days.includes(d) && !days.some(x => Math.abs(x - d) === 1)) days.push(d);
  for (const d of [1, 3, 5, 0, 2, 4, 6]) if (days.length < goal && !days.includes(d)) days.push(d);
  return days;
}
function adviceCard(rec, tpls) {
  const days = planDays(), today = new Date().getDay(), trainedToday = db.sessions.some(s => new Date(s.end).toDateString() === new Date().toDateString());
  const info = recoveryInfo(db.sessions, exById, MUSCLES);
  const ready = GROUPS.filter(([, ms]) => ms.every(m => info[m].readyH <= 0)).map(g => g[0]);
  const best = tpls.find(x => x.r >= 85);
  const soon = Math.min(...MUSCLES.map(m => info[m].readyH).filter(h => h > 0), Infinity);
  const isPlanDay = days.includes(today);
  const title = trainedToday ? 'Allenamento di oggi fatto' : best ? `Oggi conviene: ${esc(best.t.name)}` : ready.length ? `Oggi conviene: ${ready.slice(0, 3).join(', ')}` : 'Oggi meglio riposare';
  const sub = trainedToday ? 'Ottimo lavoro. Il recupero è già in corso.'
    : best ? `I muscoli coinvolti sono recuperati al ${best.r}%.`
    : ready.length ? (ready.length === GROUPS.length ? 'Sei recuperato dappertutto: scegli quello che preferisci.' : 'Questi gruppi sono recuperati e pronti.')
    : `Tutti i muscoli sono ancora in recupero. Il prossimo gruppo è pronto tra circa ${fmtDur(soon * 60)}.`;
  return `<section class="card advice" style="--i:1"><div class="ex-head"><h2>${title}</h2>${isPlanDay && !trainedToday ? '<span class="tag">giorno in programma</span>' : ''}</div>
    <p class="muted">${sub}</p>
    <div class="week" role="img" aria-label="Giorni consigliati: ${[1, 2, 3, 4, 5, 6, 0].filter(d => days.includes(d)).map(d => DOW_FULL[d]).join(', ')}">${[1, 2, 3, 4, 5, 6, 0].map(d => `<span class="${days.includes(d) ? 'plan' : ''} ${d === today ? 'today' : ''}">${DOW[d]}</span>`).join('')}</div>
    <p class="muted">Giorni consigliati in base alle tue abitudini e all'obiettivo di ${db.settings.weeklyGoal} a settimana.</p>
    <div class="row">${best && !trainedToday ? `<button class="btn primary glow" data-act="start-tpl" data-id="${best.t.id}">Inizia ${esc(best.t.name)}</button>` : ''}<button class="btn ${best && !trainedToday ? '' : 'primary'}" data-act="start-empty">Allenamento libero</button></div></section>`;
}

function viewOggi() {
  const rec = recovery(), st = db.settings;
  const avg = Math.round(MUSCLES.reduce((a, m) => a + rec[m], 0) / MUSCLES.length);
  const wk = thisWeek().length, stk = streak(db.sessions, st.weeklyGoal);
  const tpls = [...db.templates].map(t => ({ t, r: tplRecovery(t, rec) })).sort((a, b) => b.r - a.r);
  return `
  <section class="card hero" style="--i:0">
    <div class="hero-top">
      <div><p class="muted cap">Recupero complessivo</p>${ring(avg, 92, `Recupero complessivo ${avg}%`)}</div>
      <div class="hero-stats">
        <div class="stat"><b data-count="${stk}">${stk}</b><span>settimane di fila</span></div>
        <div class="stat"><b>${wk}/${st.weeklyGoal}</b><span>questa settimana</span></div>
      </div>
    </div>
    ${body3d(m => tint(rec[m]))}
    <div class="body-ctrl"><button class="btn ghost sm" data-act="flip" aria-label="Ruota il corpo">${ic('flip')} ${side === 'front' ? 'Retro' : 'Fronte'}</button>
      <p id="muscle-info" class="muted" aria-live="polite">Tocca un muscolo o trascina per ruotare</p></div>
    <div class="legend"><span><i style="background:var(--ok)"></i>Recuperato</span><span><i style="background:var(--warn)"></i>Moderato</span><span><i style="background:var(--bad)"></i>Affaticato</span></div>
  </section>
  ${adviceCard(rec, tpls)}
  <section class="card" style="--i:2"><h2>Allenamento su misura</h2>
    <div class="grid2">
      <label>Obiettivo<select data-setting="goal">${Object.keys(SCHEME).map(g => `<option ${g === st.goal ? 'selected' : ''}>${g}</option>`).join('')}</select></label>
      <label>Livello<select data-setting="level">${Object.keys(LEVELS).map(g => `<option ${g === st.level ? 'selected' : ''}>${g}</option>`).join('')}</select></label>
    </div>
    <label><span>Durata: <output id="min-out">${st.minutes}</output> min</span><input type="range" min="15" max="120" step="5" data-setting="minutes" value="${st.minutes}"></label>
    <p class="label">Dove ti alleni</p>
    <div class="chips">${placeChips()}<a class="chip" href="#altro">${ic('edit')} Attrezzatura</a></div>
    <button class="btn primary glow" data-act="generate">${ic('spark')} ${draft ? 'Rigenera' : 'Genera allenamento'}</button>
    ${draft ? viewDraft() : ''}
  </section>
  ${auth ? '' : '<a class="card nudge" href="#altro"><b>Accedi per sincronizzare</b><span class="muted">Salva i dati nel cloud e usali su ogni dispositivo. Se usi l\'app dalla Home dell\'iPhone, accedi anche lì: è separata da Safari.</span></a>'}
  ${tpls.length ? `<section class="card" style="--i:3"><h2>Le tue schede</h2>${tpls.slice(0, 4).map(({ t, r }) => tplRow(t, r)).join('')}<a class="link" href="#schede">Tutte le schede →</a></section>` : ''}
`;
}

const placeChips = () => places().map(p => `<button class="chip ${p.id === place().id ? 'on' : ''}" data-act="place" data-id="${p.id}" aria-pressed="${p.id === place().id}">${esc(p.name)}</button>`).join('');

function placeCard() {
  const p = place(), hasLoad = LOADED.filter(k => p.eq.includes(k));
  const hint = { manubri: 'Manubri che hai (kg)', kettlebell: 'Kettlebell che hai (kg)', bilanciere: 'Carichi possibili col bilanciere (kg)' };
  const ph = { manubri: 'Es. 2-20/2, 24, 30', kettlebell: 'Es. 8, 12, 16, 24', bilanciere: 'Es. 20-100/2.5' };
  return `<section class="card" id="luoghi" style="--i:0"><h2>Dove ti alleni</h2>
    <p class="muted">Allenamento su misura, carichi suggeriti e progressione usano il luogo attivo: esercizi e pesi che non hai lì non vengono proposti.</p>
    <div class="chips" role="group" aria-label="Luogo attivo">${placeChips()}<button class="chip" data-act="place-add">${ic('plus')} Nuovo luogo</button></div>
    <label>Nome<input data-place="name" value="${esc(p.name)}" maxlength="30"></label>
    <p class="label">Attrezzatura a ${esc(p.name)}</p>
    <div class="chips">${GEAR.map(g => `<button class="chip ${p.eq.includes(g) ? 'on' : ''}" data-act="eq" data-v="${g}" aria-pressed="${p.eq.includes(g)}">${g}</button>`).join('')}</div>
    ${hasLoad.map(k => `<label>${hint[k]}<input data-place="${k}" value="${esc(p.loads?.[k] || '')}" placeholder="${ph[k]}" inputmode="text" autocomplete="off"></label>`).join('')}
    ${hasLoad.length ? '<p class="muted">Intervalli con passo: 2-20/2 vuol dire da 2 a 20 ogni 2 kg. Lascia vuoto se non hai limiti.</p>' : ''}
    ${places().length > 1 ? `<button class="btn danger sm" data-act="place-rm">Elimina ${esc(p.name)}</button>` : ''}</section>`;
}

function tplRow(t, r) {
  const ld = lastDone(t.id);
  return `<div class="tpl"><div class="tpl-ring">${ring(r, 44, `Recupero ${r}%`)}</div>
    <span><b>${esc(t.name)}</b><span class="muted">${t.items.length} esercizi · ${ld ? 'ultima volta ' + relDay(ld) : 'mai fatto'}</span></span>
    <button class="btn primary sm" data-act="start-tpl" data-id="${t.id}">Inizia</button></div>`;
}

function viewDraft() {
  if (!draft.items.length) return '<p class="muted">Nessun muscolo abbastanza recuperato con l\'attrezzatura scelta.</p>';
  return `<ol class="draft">${draft.items.map((x, i) => {
    const e = exById(x.ex), kg = adviceFor(x.ex, x.reps).kg;
    return `<li style="--i:${i}"><span class="num">${i + 1}</span><span><b>${esc(e.name)}</b><span class="muted">${x.sets}×${x.reps}${e.mode === 'reps' ? '' : ' ' + unitOf(e)}${kg ? ` · ${kg} kg` : ''} · ${e.muscles[0]}</span></span></li>`;
  }).join('')}</ol>
  <div class="row"><button class="btn primary" data-act="start-draft">Inizia</button><button class="btn" data-act="save-draft">Salva come scheda</button></div>`;
}

function exCard(it, i) {
  const e = exById(it.ex), timed = e.mode === 'time', cardio = e.mode === 'cardio', last = db.active.items[i + 1];
  const pb = bests(db.sessions, it.ex), col1 = cardio ? 'km' : 'kg';
  const a = it.advice, nextOk = a?.next && canDo(exById(a.next));
  return `<section class="card ex-card">
    <div class="ex-head"><button class="ex-name" data-act="info" data-id="${esc(e.id)}">${esc(e.name)}<span class="muted">${esc(e.eq)} · ${e.muscles.map(esc).join(', ')}</span></button>
      <button class="icon" data-act="rm-ex" data-i="${i}" aria-label="Rimuovi ${esc(e.name)}">${ic('x')}</button></div>
    <p class="target">Obiettivo <b>${it.target.sets}×${it.target.reps}${e.mode === 'reps' ? '' : ' ' + unitOf(e)}</b>${it.target.kg ? ` · <b>${it.target.kg} kg</b>` : ''}</p>
    ${e.mode === 'cardio' ? '' : `<label class="rest-edit">Recupero <input type="number" inputmode="numeric" min="0" step="15" placeholder="${restOf(e)}" data-restby="${esc(e.id)}" value="${db.settings.restBy?.[e.id] ?? ''}" aria-label="Recupero in secondi per ${esc(e.name)}"> s <span class="muted">${db.settings.restBy?.[e.id] != null ? 'tuo' : db.settings.restMode === 'fisso' ? 'fisso' : 'automatico'}</span></label>`}
    ${bodyLoadOf(e) ? `<p class="muted">Muovi circa ${bodyLoadOf(e)} kg del tuo peso (${db.settings.bodyKg} kg)${+it.sets.at(-1)?.kg ? `, più ${it.sets.at(-1).kg} kg extra = ${Math.round((bodyLoadOf(e) + +it.sets.at(-1).kg) * 10) / 10} kg` : ''}. Nel volume conta tutto.</p>` : ''}
    ${a?.text ? `<p class="hint">${ic('spark')}<span>${esc(a.text)}</span></p>` : ''}
    ${nextOk ? `<button class="btn sm accent-line" data-act="to-variant" data-i="${i}">${ic('up')} Passa a ${esc(exById(a.next).name)}</button>` : ''}
    ${it.sets.length ? `<table><thead><tr><th>Serie</th><th>${cardio ? 'Km' : e.eq === 'corpo libero' ? 'Kg extra' : 'Kg'}</th><th>${timed ? 'Sec' : cardio ? 'Min' : 'Rip.'}</th><th>RPE</th><th></th></tr></thead><tbody>
    ${it.sets.map((s, j) => { const rec = isRecord(s, pb, e.mode); return `<tr class="set-row ${s.type || 'normale'}${rec ? ' is-pr' : ''}">
      <td class="set-cell"><label class="set-type" title="Tipo di serie"><span>${setShort(s, j)}</span>
        <select data-field="type" data-i="${i}" data-j="${j}" aria-label="Tipo della serie ${j + 1}${rec ? ', record personale' : ''}">${SET_TYPES.map(([v, l]) => `<option value="${v}" ${v === (s.type || 'normale') ? 'selected' : ''}>${l}</option>`).join('')}</select></label>${rec ? `<span class="pr-mark" title="Record personale">${ic('trophy')}</span>` : ''}${s.auto ? '<span class="tag">auto</span>' : ''}</td>
      <td><input type="number" inputmode="decimal" step="${cardio ? 0.1 : 0.5}" aria-label="${cardio ? 'Km' : 'Kg'} serie ${j + 1}" data-field="${col1}" data-i="${i}" data-j="${j}" value="${esc(s[col1])}"></td>
      <td><input type="number" inputmode="numeric" min="0" aria-label="${unitLong(e)} serie ${j + 1}" data-field="reps" data-i="${i}" data-j="${j}" value="${esc(s.reps)}"></td>
      <td><select aria-label="RPE serie ${j + 1}" data-field="rpe" data-i="${i}" data-j="${j}">${RPE.map(r => `<option ${String(r) === String(s.rpe ?? '') ? 'selected' : ''} value="${r}">${r || '–'}</option>`).join('')}</select></td>
      <td><button class="icon" data-act="rm-set" data-i="${i}" data-j="${j}" aria-label="Elimina serie ${j + 1}">${ic('x')}</button></td></tr>`; }).join('')}
    </tbody></table>` : ''}
    <div class="row"><button class="btn" data-act="add-set" data-i="${i}">${ic('plus')} Serie</button>
      ${cardio ? '' : `<button class="btn accent-line" data-act="sensor" data-i="${i}">${timed ? `${ic('timer')} Timer tenuta` : '◉ Conta col sensore'}</button>`}</div>
    <div class="mini"><button data-act="swap" data-i="${i}">⇄ Sostituisci</button>
      ${last ? `<button data-act="ss" data-i="${i}" aria-pressed="${!!it.ss}">${ic('link')} ${it.ss ? 'Scollega' : 'Superset col successivo'}</button>` : ''}</div>
  </section>`;
}

function viewAllena() {
  const a = db.active;
  if (!a) return `<section class="card empty" style="--i:0"><div class="empty-ico">◎</div><p>Nessun allenamento in corso.</p>
    <button class="btn primary" data-act="start-empty">Inizia allenamento libero</button>
    <a class="btn" href="#oggi">Genera allenamento</a></section>`;
  const sets = a.items.reduce((n, it) => n + workSets(it).length, 0);
  let html = '';
  for (let i = 0; i < a.items.length;) {
    const g = [i];
    while (a.items[g.at(-1)].ss && g.at(-1) + 1 < a.items.length) g.push(g.at(-1) + 1);
    const cards = g.map(k => exCard(a.items[k], k)).join('');
    html += g.length > 1 ? `<div class="superset"><span class="ss-label">${g.length > 2 ? 'Circuito' : 'Superset'} · recupero dopo l'ultimo esercizio</span>${cards}</div>` : cards;
    i = g.at(-1) + 1;
  }
  const head = a.past
    ? `<div class="session-head"><h2>${esc(a.name)} <span class="tag">passato</span></h2></div>
      <div class="grid2"><label>Data e ora<input type="datetime-local" data-past="at" value="${toLocalInput(a.past.at)}" max="${toLocalInput(Date.now())}"></label>
      <label>Durata (min)<input type="number" min="1" max="600" data-past="min" value="${a.past.min}"></label></div>`
    : `<div class="session-head"><h2>${esc(a.name)}</h2><span id="elapsed" class="pill"></span>
      <button class="btn sm ${a.start ? '' : 'primary'}" data-act="clock">${a.start ? 'Pausa' : a.acc ? 'Riprendi' : 'Inizia'}</button></div>
      ${!a.start && !a.acc ? '<p class="muted">Il cronometro parte quando premi Inizia: intanto guarda gli esercizi e prepara l\'attrezzatura.</p>' : ''}`;
  return `${head}
  <div class="live"><div><b>${sets}</b><span>serie</span></div><div><b>${fmtNum(volume(a))}</b><span>kg volume</span></div><div><b>${a.items.length}</b><span>esercizi</span></div></div>
  ${html}
  <section class="voice" aria-label="Inserimento vocale">
    ${SR ? `<button class="btn ${listening ? 'primary glow' : ''}" data-act="voice-mic" aria-pressed="${!!listening}">${ic('mic')} ${listening ? 'Ti ascolto… tocca per finire' : 'Detta una serie'}</button>` : ''}
    <p id="voice-live" class="muted" aria-live="polite">${listening ? '' : esc(voiceMsg)}</p>
    <div class="voice-type"><input id="voice-text" type="text" enterkeyhint="send" autocomplete="off" placeholder="${SR ? 'Oppure scrivi' : 'Scrivi o detta con la tastiera'}: 4 serie curl Z 30 kg 12 rip" aria-label="Frase della serie"><button class="btn sm" data-act="voice-text">Aggiungi</button></div>
  </section>
  <button class="btn" data-act="pick">${ic('plus')} Aggiungi esercizio</button>
  <div class="timer-row"><span class="muted">${ic('timer')} Timer</span>${[30, 60, 90, 120, 180].map(n => `<button class="chip" data-act="timer" data-s="${n}">${n < 60 ? n + ' s' : n / 60 + ' min'}</button>`).join('')}</div>
  <div class="row"><button class="btn primary glow" data-act="finish">Termina e salva</button><button class="btn" data-act="save-active">Salva come scheda</button></div>
  <button class="btn danger" data-act="discard">Annulla allenamento</button>`;
}

// Hexagon radar: one axis per muscle group, scaled to the busiest group.
function radar(data) {
  const R = 78, C = 110, n = data.length, max = Math.max(1, ...data.map(d => d.sets));
  const pt = (i, r) => [C + r * Math.sin(2 * Math.PI * i / n), C - r * Math.cos(2 * Math.PI * i / n)].map(v => v.toFixed(1)).join(',');
  const ring = f => data.map((_, i) => pt(i, R * f)).join(' ');
  return `<svg class="radar" viewBox="0 0 220 220" role="img" aria-label="Serie per gruppo muscolare: ${data.map(d => `${d.name} ${Math.round(d.sets)}`).join(', ')}">
    ${[.25, .5, .75, 1].map(f => `<polygon points="${ring(f)}" class="grid ring"/>`).join('')}
    ${data.map((d, i) => `<polygon points="${C},${C} ${pt(i, R * d.sets / max)} ${pt((i + 1) % n, R * data[(i + 1) % n].sets / max)}" class="wedge"/>`).join('')}
    ${data.map((_, i) => `<line x1="${C}" y1="${C}" x2="${pt(i, R).split(',')[0]}" y2="${pt(i, R).split(',')[1]}" class="grid spoke"/>`).join('')}
    <polygon points="${data.map((d, i) => pt(i, R * d.sets / max)).join(' ')}" class="area"/>
    ${[.5, 1].map(f => `<text x="${C + 4}" y="${(C - R * f).toFixed(1)}" class="tick">${Math.round(max * f)}</text>`).join('')}
    ${data.map((d, i) => { const [x, y] = pt(i, R * d.sets / max).split(','); return `<circle cx="${x}" cy="${y}" r="3.5" class="dot"/>`; }).join('')}
    ${data.map((d, i) => { const [x, y] = pt(i, R + 20).split(','); return `<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="middle">${d.name}</text>`; }).join('')}
  </svg>`;
}

const todayKey = () => new Date().toISOString().slice(0, 10);
function logWeight(kg) {
  if (!(kg > 0)) return;
  const d = todayKey(), w = db.weights.find(x => x.d === d);
  if (w) w.kg = kg; else db.weights.push({ d, kg });
  db.weights.sort((a, b) => a.d.localeCompare(b.d));
}
function weightChart(from = 0) {
  const w = db.weights.filter(x => new Date(x.d).getTime() >= dayKey(from)).slice(-60);
  if (w.length < 2) return '<p class="muted">Registra il peso in due giorni diversi per vedere il grafico.</p>';
  const W = 320, H = 130, pad = 22, lo = Math.min(...w.map(x => x.kg)) - 1, hi = Math.max(...w.map(x => x.kg)) + 1;
  const x = i => pad + (i * (W - 2 * pad)) / (w.length - 1), y = kg => H - pad - ((kg - lo) / (hi - lo)) * (H - 2 * pad);
  const pts = w.map((p, i) => `${x(i).toFixed(1)},${y(p.kg).toFixed(1)}`).join(' ');
  const diff = w.at(-1).kg - w[0].kg;
  return `<svg class="wchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Peso da ${w[0].kg} a ${w.at(-1).kg} chili">
    <polyline points="${pts}" class="wline"/>${w.map((p, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(p.kg).toFixed(1)}" r="${i === w.length - 1 ? 4 : 2.2}" class="wdot"><title>${p.d}: ${p.kg} kg</title></circle>`).join('')}
    <text x="${pad}" y="12" class="wlbl">${hi.toFixed(1)}</text><text x="${pad}" y="${H - 6}" class="wlbl">${lo.toFixed(1)}</text></svg>
    <p class="muted">Da ${w[0].kg} a <b>${w.at(-1).kg} kg</b> (${diff > 0 ? '+' : ''}${diff.toFixed(1)} kg) dal ${new Date(w[0].d).toLocaleDateString('it-IT')}.</p>`;
}

const lastDoneEx = id => { for (let i = db.sessions.length - 1; i >= 0; i--) if (db.sessions[i].items.some(x => x.ex === id && workSets(x).length)) return db.sessions[i].end; return 0; };
const KIND = { carico: 'Sali di carico', ripetizioni: 'Più ripetizioni', variante: 'Variante successiva', zavorra: 'Aggiungi zavorra', scarico: 'Sblocca lo stallo', riprendi: 'Riprendi', tenuta: 'Tenuta più lunga', cardio: 'Cardio', nuovo: 'Nuovo' };
const KIND_ORDER = ['scarico', 'variante', 'carico', 'zavorra', 'riprendi', 'tenuta', 'ripetizioni', 'cardio', 'nuovo'];

// Analysis of the whole log plus the next step for each exercise done in the last 6 weeks.
function coachCard(used) {
  const recent = used.filter(id => lastDoneEx(id) > Date.now() - 42 * 864e5);
  const tips = recent.map(id => ({ id, a: adviceFor(id) })).sort((x, y) => KIND_ORDER.indexOf(x.a.kind) - KIND_ORDER.indexOf(y.a.kind));
  const ins = overview(db.sessions, exById, { goal: db.settings.goal, weeklyGoal: db.settings.weeklyGoal });
  return `<section class="card span2-d" style="--i:3"><h2>${ic('spark')} Come progredire</h2>
    <ul class="plain insights">${ins.map(x => `<li class="${x.tone}">${esc(x.text)}</li>`).join('')}</ul>
    ${tips.length ? `<p class="label">Prossimo allenamento, esercizio per esercizio</p><ul class="plain tips">${tips.slice(0, 12).map(({ id, a }) => `<li><span class="tip-head"><b>${esc(exById(id).name)}</b><span class="tag k-${a.kind}">${KIND[a.kind] || a.kind}</span></span><span class="muted">${esc(a.text)}</span></li>`).join('')}</ul>` : ''}
    <p class="muted">Calcolato da serie, ripetizioni, carichi, RPE e frequenza dei tuoi allenamenti, con l'obiettivo "${db.settings.goal}" e l'attrezzatura del luogo "${esc(place().name)}".</p></section>`;
}

function recordsCard(used) {
  const rows = used.map(id => {
    const e = exById(id), b = bests(db.sessions, id);
    const v = e.mode === 'cardio' ? (b.km ? `${b.km} km` : `${b.reps} min`) : e.mode === 'time' ? `${b.reps} s${b.kg ? ` con ${b.kg} kg` : ''}` : b.kg ? `${b.kg} kg · 1RM ~${b.e1rm.toFixed(1)} kg` : `${b.reps} ripetizioni`;
    return { id, v, t: lastDoneEx(id) };
  }).sort((x, y) => y.t - x.t);
  return rows.length ? `<section class="card" style="--i:4"><h2>${ic('trophy')} Record personali</h2><ul class="plain">${rows.slice(0, 12).map(r => `<li class="lib"><span><b>${esc(exById(r.id).name)}</b><span class="muted"> · ${relDay(r.t)}</span></span><span class="pr">${r.v}</span></li>`).join('')}</ul></section>` : '';
}

function viewStorico() {
  const used = [...new Set(db.sessions.flatMap(s => s.items.filter(i => workSets(i).length).map(i => i.ex)))];
  if (!used.includes(progEx)) progEx = used[0];
  const from = periodFrom(period), ses = db.sessions.filter(s => s.end >= from), pName = PERIODS.find(p => p[0] === period)[1].toLowerCase();
  const vol = ses.reduce((v, s) => v + volume(s), 0);
  const prCount = ses.reduce((n, s) => n + (s.prs?.length || 0), 0);
  const wv = volumeBins(db.sessions, from, Date.now(), period === 'oggi');
  const perMuscle = MUSCLES.map(m => ({ m, n: ses.reduce((a, s) => a + s.items.filter(it => exById(it.ex).muscles[0] === m).reduce((b, it) => b + workSets(it).length, 0), 0) }));
  const maxM = Math.max(1, ...perMuscle.map(x => x.n));
  const radarData = groupLoad(db.sessions, exById, from);
  const ach = achievements();
  return `
  <div class="chips periods page-filter" role="group" aria-label="Periodo di tutta la pagina">${PERIODS.map(([k, l]) => `<button class="chip ${k === period ? 'on' : ''}" data-act="period" data-k="${k}" aria-pressed="${k === period}">${l}</button>`).join('')}</div>
  <div class="tiles" style="--i:0">
    <div class="tile"><b data-count="${ses.length}">${ses.length}</b><span>${ses.length === 1 ? 'allenamento' : 'allenamenti'}</span></div>
    <div class="tile"><b data-count="${Math.round(vol)}">${fmtNum(vol)}</b><span>kg totali</span></div>
    <div class="tile"><b data-count="${prCount}">${prCount}</b><span>record</span></div>
    <div class="tile"><b data-count="${streak(db.sessions, db.settings.weeklyGoal)}">0</b><span>settimane di fila</span></div>
  </div>
  <section class="card" style="--i:1"><h2>Volume · ${pName}</h2>${wv.some(d => d.v) ? bars(wv, { label: `Volume (kg) nel periodo: ${pName}` }) : '<p class="muted">Nessun allenamento in questo periodo.</p>'}</section>
  <section class="card" style="--i:2"><h2>Equilibrio muscolare</h2>
    ${radarData.some(d => d.sets) ? radar(radarData) : '<p class="muted">Nessun allenamento in questo periodo.</p>'}
    <p class="muted">Serie svolte per gruppo (i muscoli secondari valgono metà). Più l'area è ampia in un angolo, più quel gruppo è stato allenato.</p></section>
  <section class="card" style="--i:2"><h2>Serie per muscolo · ${pName}</h2>
    ${perMuscle.map(x => `<div class="rec-row"><span>${x.m}</span><div class="bar"><i class="grow-x" style="width:${(x.n / maxM) * 100}%"></i></div><b>${x.n}</b></div>`).join('')}</section>
  ${progressCard(used, ses, from)}
  ${coachCard(used)}
  ${recordsCard(used)}
  <section class="card"><div class="ex-head"><h2>Peso corporeo</h2><span class="pill">${db.weights.at(-1)?.kg ?? db.settings.bodyKg} kg</span></div>
    <div class="row"><input type="number" id="w-in" min="30" max="250" step="0.1" placeholder="Peso di oggi (kg)" aria-label="Peso di oggi"><button class="btn primary sm" data-act="log-weight">Registra</button></div>
    ${weightChart(from)}</section>
  <section class="card" style="--i:5"><h2>Traguardi <span class="muted">${ach.filter(a => a[2]).length}/${ach.length}</span></h2>
    <div class="badges">${ach.map(([t, d, ok]) => `<div class="badge ${ok ? 'won' : ''}"><div class="medal">${ic('star', ok)}</div><b>${t}</b><span>${d}</span></div>`).join('')}</div></section>
  <a class="btn" href="#diario">Storico completo nel Diario →</a>`;
}

const exList = (q = '', m = '') => allEx().filter(e => e.name.toLowerCase().includes(q.toLowerCase()) && (!m || e.muscles.includes(m)));
const libItems = (q, m) => exList(q, m).map(e => `<li class="lib"><button class="ex-name" data-act="info" data-id="${esc(e.id)}"><b>${esc(e.name)}</b><span class="muted">${esc(e.eq)} · ${e.muscles.map(esc).join(', ')}${e.mode === 'time' ? ' · a tempo' : ''}</span></button>${e.custom ? `<button class="icon" data-act="rm-custom" data-id="${e.id}" aria-label="Elimina ${esc(e.name)}">${ic('x')}</button>` : ''}</li>`).join('');

function viewEsercizi() {
  return `<section class="card" style="--i:0"><h2>Libreria esercizi <span class="muted">${allEx().length}</span></h2>
    <div class="grid2"><input type="search" id="lib-q" placeholder="Cerca…" aria-label="Cerca esercizio">
    <select id="lib-m" aria-label="Muscolo"><option value="">Tutti i muscoli</option>${MUSCLES.map(m => `<option>${m}</option>`).join('')}</select></div>
    <ul class="plain" id="lib-list">${libItems()}</ul></section>
  <section class="card" style="--i:1"><h2>Nuovo esercizio</h2>
    <form id="custom-form" class="grid2">
      <input name="name" required placeholder="Nome" aria-label="Nome esercizio">
      <select name="muscle" aria-label="Muscolo principale">${MUSCLES.map(m => `<option>${m}</option>`).join('')}</select>
      <select name="second" aria-label="Muscolo secondario"><option value="">Nessun secondario</option>${MUSCLES.map(m => `<option>${m}</option>`).join('')}</select>
      <select name="eq" aria-label="Attrezzatura">${EQUIPMENT.map(e => `<option>${e}</option>`).join('')}</select>
      <select name="mode" aria-label="Come si misura"><option value="reps">Peso e ripetizioni</option><option value="time">Tempo (tenute)</option><option value="cardio">Distanza e tempo (cardio)</option></select>
      <button class="btn primary">Aggiungi</button>
    </form></section>`;
}

function viewAltro() {
  const st = db.settings;
  if (auth?.user.admin && !adminData) loadAdmin();
  const bmi = st.heightCm > 100 ? st.bodyKg / ((st.heightCm / 100) ** 2) : 0;
  return `${accountCard()}<section class="card" style="--i:0"><h2>Il tuo profilo</h2>
    <div class="grid2">
      <label>Peso (kg)<input type="number" min="30" max="250" step="0.5" data-setting="bodyKg" value="${st.bodyKg}"></label>
      <label>Altezza (cm)<input type="number" min="100" max="230" data-setting="heightCm" value="${st.heightCm || ''}" placeholder="175"></label>
      <label>Obiettivo<select data-setting="goal">${Object.keys(SCHEME).map(g => `<option ${g === st.goal ? 'selected' : ''}>${g}</option>`).join('')}</select></label>
      <label>Livello<select data-setting="level">${Object.keys(LEVELS).map(g => `<option ${g === st.level ? 'selected' : ''}>${g}</option>`).join('')}</select></label>
    </div>
    ${bmi ? `<p class="muted">Indice di massa corporea: <b>${bmi.toFixed(1)}</b> (indicativo: non distingue muscoli e grasso).</p>` : ''}
    <p class="muted">Peso, obiettivo e livello servono per calorie, allenamenti su misura, progressione e schede create con l'AI.</p></section>
  ${placeCard()}
  <section class="card" style="--i:0"><h2>Impostazioni</h2>
    <div class="grid2">
      <label>Recupero tra le serie<select data-setting="restMode"><option value="auto" ${st.restMode !== 'fisso' ? 'selected' : ''}>Automatico per esercizio</option><option value="fisso" ${st.restMode === 'fisso' ? 'selected' : ''}>Sempre uguale</option></select></label>
      <label>Recupero fisso (s)<input type="number" min="0" step="5" data-setting="rest" value="${st.rest}"></label>
      <label>Obiettivo settimanale<input type="number" min="1" max="14" data-setting="weeklyGoal" value="${st.weeklyGoal}"></label>
      <label>Tema<select data-setting="theme">${[['auto', 'Come il telefono'], ['dark', 'Scuro'], ['light', 'Chiaro']].map(([v, l]) => `<option value="${v}" ${v === st.theme ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>Incremento carico (kg)<input type="number" min="0.5" step="0.5" data-setting="increment" value="${st.increment}"></label>
      <label>Preparazione prima delle tenute (s)<input type="number" min="0" max="30" data-setting="holdPrep" value="${st.holdPrep}"></label>
    </div>
    <label><span>Sensibilità del sensore: <output id="sens-out">${st.sensitivity}</output></span>
      <input type="range" min="0.5" max="3" step="0.1" data-setting="sensitivity" value="${st.sensitivity}"></label>
    <p class="muted">Più bassa conta movimenti più lenti o piccoli; più alta evita falsi conteggi.</p></section>
  <section class="card" style="--i:1"><h2>Intelligenza artificiale</h2>
    <label>Chiave API di Claude<input type="password" autocomplete="off" spellcheck="false" data-setting="apiKey" value="${esc(st.apiKey)}" placeholder="sk-ant-…"></label>
    <p class="muted">Serve per creare schede con l'AI e leggere PDF complessi. La chiave resta solo su questo dispositivo e viene inviata soltanto ad Anthropic. Ogni scheda costa pochi centesimi, addebitati sul tuo account della Claude Console (console.anthropic.com).</p></section>
  <section class="card" style="--i:2"><h2>Backup</h2>
    <p class="muted">${auth ? 'Allenamenti, schede e peso sono copiati nel cloud a ogni sincronizzazione. ' : 'Accedi per avere anche una copia nel cloud. '}Su questo dispositivo tengo in automatico una copia al giorno, per gli ultimi giorni.</p>
    ${backups().length ? `<ul class="plain">${backups().map((b, i) => `<li class="lib"><span><b>${new Date(b.at).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</b><span class="muted"> · ${b.n} allenamenti</span></span><button class="btn sm" data-act="restore" data-i="${i}">Ripristina</button></li>`).join('')}</ul>` : '<p class="muted">Nessuna copia ancora: la prima arriva al prossimo avvio.</p>'}</section>
  <section class="card" style="--i:2"><h2>App</h2>
    <p class="muted">Versione <b>${APP_VERSION}</b>. Se non vedi le ultime novità, forza l'aggiornamento: ricarico l'app dal sito senza toccare i tuoi dati.</p>
    <button class="btn" data-act="force-update">${ic('flip')} Aggiorna l'app</button></section>
  <section class="card" style="--i:2"><h2>Dati</h2>
    <p class="muted">Esporta e importa il file per spostare i dati a mano tra dispositivi.</p>
    <div class="row"><button class="btn" data-act="export">Esporta backup</button><button class="btn" data-act="export-csv">Esporta CSV</button>
    <label class="btn">Importa backup<input type="file" accept="application/json" id="import" hidden></label></div>
    <button class="btn danger" data-act="reset">Cancella tutti i dati</button></section>`;
}

const addCaliPlan = p => pushTpl({ id: uid(), name: p.name, items: p.items.map(([ex, sets, reps, ss]) => ({ ex, sets, reps, ss: !!ss })) });

function viewSkill() {
  const best = bestByEx(db.sessions);
  return `<section class="card" style="--i:0"><h2>Skill calisthenics</h2>
    <p class="muted">Ogni skill è un percorso a gradini. Sblocchi il gradino quando in una serie raggiungi l'obiettivo (ripetizioni o secondi). Lo calcolo dai tuoi allenamenti; se lo sapevi già fare, toccalo per segnarlo.</p></section>
  ${SKILLS.map((sk, n) => {
    const { done, auto } = skillLevel(sk, best, db.skills[sk.id] ?? -1), cur = Math.min(done + 1, sk.levels.length - 1), l = sk.levels[cur], e = exById(l.ex), unit = e.mode === 'time' ? 's' : 'rip.';
    const pct = done >= sk.levels.length - 1 ? 100 : Math.min(100, Math.round(((best[l.ex] || 0) / l.n) * 100));
    return `<section class="card skill" style="--i:${n + 1}"><div class="ex-head"><h2>${esc(sk.name)}</h2><span class="pill">${done + 1}/${sk.levels.length}</span></div>
      <ol class="steps">${sk.levels.map((lv, i) => `<li><button class="step ${i <= done ? 'done' : i === done + 1 ? 'now' : ''}" data-act="skill-set" data-s="${sk.id}" data-i="${i}" aria-pressed="${i <= done}" aria-label="${esc(exById(lv.ex).name)}, obiettivo ${lv.n} ${exById(lv.ex).mode === 'time' ? 'secondi' : 'ripetizioni'}${i <= done ? ', raggiunto' : ''}"><b>${i <= done ? ic('check') : i + 1}</b><span>${esc(exById(lv.ex).name)}</span><small>${lv.n}${exById(lv.ex).mode === 'time' ? ' s' : ' rip.'}</small></button></li>`).join('')}</ol>
      ${done >= sk.levels.length - 1 ? '<p class="up"><b>Skill completata.</b></p>' : `<p class="muted">Prossimo: <b>${esc(e.name)}</b> · il tuo meglio ${best[l.ex] || 0} / ${l.n} ${unit}</p><div class="bar"><i style="width:${pct}%"></i></div>`}
      <button class="btn" data-act="skill-train" data-s="${sk.id}">${ic('plus')} Allenati su ${esc(e.name)}</button></section>`;
  }).join('')}
  <section class="card" style="--i:13"><h2>Schede pronte</h2><p class="muted">Schede a corpo libero da aggiungere alle tue. Le tenute sono in secondi.</p>
    <button class="btn primary" data-act="cali-add-group" data-g="Variante calisthenics">Aggiungi le 4 schede "Variante" in una cartella</button>
    <button class="btn" data-act="cali-add-all">Aggiungi le 4 schede "3+1" (Push, Pull, Full body, Jolly)</button>
    <ul class="plain">${CALI_PLANS.map((p, i) => `<li class="lib"><span><b>${esc(p.name)}</b><span class="muted"> · ${p.items.length} esercizi</span></span><button class="btn sm" data-act="cali-add" data-i="${i}">Aggiungi</button></li>`).join('')}</ul></section>
  <a class="btn" href="#schede">← Schede</a>`;
}

const VIEWS = { skill: viewSkill, oggi: viewOggi, allena: viewAllena, diario: viewDiario, storico: viewStorico, schede: viewSchede, scheda: viewScheda, esercizi: viewEsercizi, altro: viewAltro };

function render() {
  const r = route();
  $('#main').innerHTML = VIEWS[r]();
  $('#main').dataset.view = r;
  $('#main').classList.toggle('enter', r !== lastRoute && !(document.startViewTransition && !reduced));
  lastRoute = r;
  document.querySelectorAll('nav a').forEach(a => a.setAttribute('aria-current', a.getAttribute('href') === '#' + r ? 'page' : 'false'));
  liveBar();
  countUp(); bindBody(); tick();
}

function liveBar() {
  const b = $('#live-bar');
  b.hidden = !db.active || route() === 'allena';
  if (db.active) $('#live-name').textContent = db.active.past ? 'Allenamento passato' : db.active.name;
}

// In-page changes (filters, month, day): a soft cross-fade instead of a hard swap.
function smooth(fn) {
  if (!document.startViewTransition || reduced) return fn();
  const root = document.documentElement;
  root.classList.add('vt-soft');
  document.startViewTransition(fn).finished.finally(() => root.classList.remove('vt-soft'));
}

function go(r) {
  if (location.hash.slice(1) === r) return render();
  location.hash = r; // hashchange renders
}

function countUp() {
  if (reduced) return;
  document.querySelectorAll('#main [data-count]').forEach(el => {
    const to = +el.dataset.count, t0 = performance.now();
    const step = t => { const k = Math.min(1, (t - t0) / 800); el.textContent = fmtNum(to * (1 - (1 - k) ** 3)); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  });
}

let selMuscle = null;

function showMuscle(m) {
  selMuscle = m;
  const p = recovery()[m], info = recoveryInfo(db.sessions, exById, MUSCLES)[m];
  document.querySelectorAll('.mu.sel').forEach(x => x.classList.remove('sel'));
  document.querySelectorAll(`.mu[data-m="${m}"]`).forEach(x => x.classList.add('sel'));
  $('#muscle-info').innerHTML = `<b style="color:${tint(p)}">${m} · ${p}%</b> · ${state(p)[0]}<br><span class="muted">${info.last ? `Ultimo allenamento: ${ago(info.last)}. ` : 'Mai allenato. '}${info.readyH > 0 ? `Pronto tra circa ${fmtDur(info.readyH * 60)}.` : 'Pronto da allenare.'}</span>`;
}

// Drag horizontally to spin the body; release snaps to front or back.
// The figure turns like a card: faces are squeezed on X and swapped at 90°. Plain 2D, so it works on every browser.
let bodyAng = 0, spinRaf = 0;
const sideAt = ang => (Math.cos(ang * Math.PI / 180) > 0 ? 'front' : 'back');
function applySpin(box, ang) {
  const c = Math.cos(ang * Math.PI / 180), f = box.querySelector('.face.front'), k = box.querySelector('.face.back');
  f.style.visibility = c > 0 ? 'visible' : 'hidden'; k.style.visibility = c > 0 ? 'hidden' : 'visible';
  f.style.transform = k.style.transform = `scaleX(${Math.max(Math.abs(c), 0.015)})`;
}
function spinTo(box, to) {
  cancelAnimationFrame(spinRaf);
  const from = bodyAng, t0 = performance.now(), dur = reduced ? 0 : 520;
  const step = now => {
    const t = dur ? Math.min(1, (now - t0) / dur) : 1;
    bodyAng = from + (to - from) * (1 - (1 - t) ** 3);
    applySpin(box, bodyAng);
    if (t < 1) spinRaf = requestAnimationFrame(step);
    else { bodyAng = ((to % 360) + 360) % 360; side = sideAt(bodyAng); updateFlipBtn(); }
  };
  spinRaf = requestAnimationFrame(step);
}
function bindBody() {
  const box = $('#body3d');
  if (!box) return;
  applySpin(box, bodyAng);
  let x0 = null, base = 0, moved = false;
  box.addEventListener('pointerdown', e => { cancelAnimationFrame(spinRaf); x0 = e.clientX; base = bodyAng; moved = false; });
  box.addEventListener('pointermove', e => {
    if (x0 === null) return;
    const dx = e.clientX - x0;
    if (Math.abs(dx) > 5) { moved = true; box.setPointerCapture?.(e.pointerId); }
    if (moved) { bodyAng = base + dx * 1.4; applySpin(box, bodyAng); }
  });
  const end = () => {
    if (x0 === null) return;
    x0 = null;
    if (!moved) return;
    box.dataset.dragged = '1'; setTimeout(() => delete box.dataset.dragged, 50);
    spinTo(box, Math.round(bodyAng / 180) * 180);
  };
  box.addEventListener('pointerup', end);
  box.addEventListener('pointercancel', end);
}
const updateFlipBtn = () => { const b = $('[data-act=flip]'); if (b) b.innerHTML = `${ic('flip')} ${side === 'front' ? 'Retro' : 'Fronte'}`; };

/* ---------- rest timer, sound, toast ---------- */

// Short tones; the default double beep also vibrates.
function beep(delays = [0, 0.25], freq = 880, len = 0.2, buzz = [200, 100, 200]) {
  try {
    delays.forEach(d => {
      const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + d;
      o.frequency.value = freq; o.connect(g); g.connect(audio.destination);
      g.gain.setValueAtTime(0.3, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
      o.start(t); o.stop(t + len);
    });
  } catch { /* no audio */ }
  if (buzz) navigator.vibrate?.(buzz);
}
// Voice log: "4 serie di curl con bilanciere a Z, 30 kg, 12 ripetizioni" adds the exercise (if missing) and its sets.
let voiceMsg = '', listening = null;
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
function applyVoice(text) {
  const a = db.active; if (!a || !text.trim()) return;
  const v = parseVoice(text, allEx(), a.items.map(it => exById(it.ex)).filter(Boolean));
  if (!v.ex) { voiceMsg = `Non ho trovato l'esercizio${v.name ? ` "${v.name}"` : ''}: ripeti dicendo il nome come nella libreria.`; return render(); }
  let i = a.items.findLastIndex(it => it.ex === v.ex.id);
  if (i < 0) { a.items.push(newItem(v.ex.id, v.sets, v.reps || 10)); i = a.items.length - 1; }
  const it = a.items[i], m = v.ex.mode, prev = it.sets.at(-1);
  for (let n = 0; n < v.sets; n++) it.sets.push({
    kg: m === 'reps' ? v.kg || prev?.kg || it.target.kg || '' : '',
    reps: m === 'time' ? v.secs || v.reps || prev?.reps || it.target.reps : m === 'cardio' ? v.min || v.reps || '' : v.reps || prev?.reps || it.target.reps,
    km: m === 'cardio' ? v.km || '' : '', type: 'normale', rpe: '', auto: false });
  const was = it.sets.length - v.sets - 1;
  save();
  voiceMsg = `${v.ex.name}: ${v.sets > 1 ? v.sets + ' serie aggiunte' : '1 serie aggiunta'}${m === 'reps' && v.kg ? ` · ${v.kg} kg` : ''}${v.reps ? ` · ${v.reps} rip` : ''}`;
  render(); cheerRecord(i, it.sets.length - 1, false);
  if (!it.ss && !a.past) startRest(it.ex);
}
function voiceListen() {
  if (listening) return listening.stop();
  const r = listening = new SR(); r.lang = 'it-IT'; r.interimResults = true; r.maxAlternatives = 1;
  let text = '';
  const live = t => { const el = $('#voice-live'); if (el) el.textContent = t; };
  r.onresult = e => { text = [...e.results].map(x => x[0].transcript).join(' '); live(text); };
  r.onerror = e => { voiceMsg = e.error === 'not-allowed' ? 'Microfono non consentito: abilitalo per questo sito, oppure scrivi la frase qui sotto.' : e.error === 'no-speech' ? 'Non ho sentito nulla.' : `Dettatura non riuscita (${e.error}).`; };
  r.onend = () => { listening = null; text ? applyVoice(text) : render(); };
  r.start(); navigator.vibrate?.(20); render();
}
// Rest for one exercise: your own value for it, else the automatic one by muscle (or the fixed default).
const restOf = e => db.settings.restBy?.[e.id] ?? (db.settings.restMode === 'fisso' ? db.settings.rest : restFor(e));
function startRest(exId) {
  const e = exId && exById(exId); restTotal = e ? restOf(e) : db.settings.rest; if (!restTotal) return; restEnd = Date.now() + restTotal * 1000; tick(); }
function tick() {
  const bar = $('#rest'), left = (restEnd - Date.now()) / 1000;
  bar.hidden = !restEnd;
  if (restEnd && left <= 0) { restEnd = 0; bar.hidden = true; beep(); toast('Recupero finito: prossima serie!'); }
  else if (restEnd) {
    $('#rest-time').textContent = mmss(Math.ceil(left));
    bar.style.setProperty('--k', Math.max(0, left / restTotal));
  }
  const el = $('#elapsed'), lt = $('#live-time');
  if (db.active) { const t = mmss(elapsedMs(db.active) / 1000); if (el) el.textContent = t; if (lt) lt.textContent = db.active.past ? '' : t; }
}
setInterval(tick, 250);

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.classList.remove('show'); void t.offsetWidth; t.classList.add('show');
}

/* ---------- dialogs ---------- */

function renderPicker() {
  const swapM = picker?.swap !== undefined ? exById(db.active.items[picker.swap].ex).muscles[0] : '';
  const list = exList($('#pick-q').value, $('#pick-m').value)
    .filter(e => !swapM || e.muscles[0] === swapM)
    .sort((a, b) => canDo(b) - canDo(a));
  $('#pick-list').innerHTML = list.map(e => `<li><button class="pick" data-act="pick-ex" data-id="${esc(e.id)}"><b>${esc(e.name)}</b><span class="muted">${esc(e.eq)} · ${e.muscles.join(', ')}${canDo(e) ? '' : ' · non disponibile qui'}</span></button></li>`).join('');
}
function openPicker(swap) {
  picker = swap === undefined ? null : { swap };
  $('#pick-title').textContent = swap === undefined ? 'Aggiungi esercizio' : `Sostituisci ${exById(db.active.items[swap].ex).name}`;
  $('#pick-q').value = ''; $('#pick-m').value = '';
  renderPicker(); $('#pick-dlg').showModal();
}

function showInfo(id) {
  const e = exById(id);
  const color = m => (m === e.muscles[0] ? 'var(--accent)' : e.muscles.includes(m) ? 'var(--accent-2)' : null);
  const all = db.sessions.filter(s => s.items.some(x => x.ex === id && workSets(x).length));
  const lastS = all.at(-1), lastIt = lastS?.items.find(x => x.ex === id);
  $('#info-body').innerHTML = `<h2>${esc(e.name)}</h2><p class="muted">${esc(e.eq)}${e.mode === 'time' ? ' · a tempo' : ''}</p>
    <div class="mini-bodies">${bodySVG('front', color)}${bodySVG('back', color)}</div>
    <div class="legend"><span><i style="background:var(--accent)"></i>Principale: ${esc(e.muscles[0] || '–')}</span>${e.muscles.length > 1 ? `<span><i style="background:var(--accent-2)"></i>Secondari: ${e.muscles.slice(1).map(esc).join(', ')}</span>` : ''}</div>
    ${lastIt ? `<p>Ultima volta (${relDay(lastS.end)}): ${lastIt.sets.map(x => `${esc(x.reps)}×${esc(x.kg || 0)}`).join(' · ')}</p>${progChart(exerciseHistory(db.sessions, id), 'e1rm')}` : '<p class="muted">Non ancora eseguito.</p>'}`;
  $('#info-dlg').showModal();
}

function showSummary(s) {
  const sets = s.items.reduce((n, it) => n + workSets(it).length, 0);
  $('#sum-body').innerHTML = `<div class="sum-burst">✓</div><h2>Allenamento completato</h2><p class="muted">${esc(s.name)}</p>
    <div class="tiles">
      <div class="tile"><b>${mmss((s.end - s.start) / 1000)}</b><span>durata</span></div>
      <div class="tile"><b>${fmtNum(volume(s))}</b><span>kg volume</span></div>
      <div class="tile"><b>${sets}</b><span>serie</span></div>
      <div class="tile"><b>${s.prs.length}</b><span>record</span></div></div>
    ${s.prs.length ? `<ul class="plain prs">${s.prs.map((p, i) => `<li style="--i:${i}">${ic('trophy')} <b>${esc(exById(p.ex).name)}</b> · ${esc(p.kind)} <span class="pr">${esc(p.value)}</span></li>`).join('')}</ul>` : ''}
    <div class="row">${s.tplId && db.templates.some(t => t.id === s.tplId) ? `<button class="btn" data-act="update-tpl" data-id="${s.id}">Aggiorna la scheda</button>` : ''}
    <button class="btn primary" data-act="close-sum">Fatto</button></div>`;
  $('#sum-dlg').showModal();
}

const sensorMsg = t => { $('#sensor-msg').textContent = t; };

async function sensorStart() {
  if (sensor.onMotion || sensor.timer) return;
  $('#sensor-start').hidden = true;
  if (sensor.mode === 'time') {
    // Hold timer: get-ready countdown with ticks, then count up and signal when the target is reached.
    const prep = Math.max(0, +db.settings.holdPrep || 0), t0 = Date.now() + prep * 1000, target = sensor.target || 0;
    let lastTick = null, reached = false, started = !prep;
    $('#sensor-dlg').classList.add('live');
    if (!prep) beep([0], 1320, 0.35, [120]);
    sensor.timer = setInterval(() => {
      const ms = Date.now() - t0, c = $('#sensor-count');
      if (ms < 0) {
        const left = Math.ceil(-ms / 1000);
        c.textContent = left; $('#sensor-unit').textContent = 'preparati';
        if (left !== lastTick) { lastTick = left; if (left <= 3) beep([0], 660, 0.12, [30]); }
        return;
      }
      if (!started) { started = true; beep([0], 1320, 0.35, [120]); sensorMsg(target ? `Tieni! Obiettivo ${target} s.` : 'Tieni la posizione.'); }
      sensor.secs = Math.floor(ms / 1000);
      c.textContent = sensor.secs; $('#sensor-unit').textContent = target ? `secondi · obiettivo ${target}` : 'secondi';
      if (target && !reached && sensor.secs >= target) { reached = true; beep(); c.classList.add('pop'); sensorMsg('Obiettivo raggiunto! Continua se riesci, poi premi Salva serie.'); }
    }, 100);
    return sensorMsg(prep ? `Mettiti in posizione: parte tra ${prep} s.` : 'Tieni la posizione.');
  }
  if (typeof DeviceMotionEvent === 'undefined') return sensorMsg('Sensore di movimento non disponibile su questo dispositivo.');
  if (typeof DeviceMotionEvent.requestPermission === 'function') {
    const p = await DeviceMotionEvent.requestPermission().catch(() => 'denied');
    if (p !== 'granted') { $('#sensor-start').hidden = false; return sensorMsg('Permesso negato. Su iPhone consentilo da Impostazioni › Safari › Movimento e orientamento.'); }
  }
  sensor.counter = createRepCounter({ threshold: db.settings.sensitivity });
  let got = false, lastN = 0;
  sensor.onMotion = e => {
    const a = e.accelerationIncludingGravity;
    if (!a || a.x == null) return;
    got = true;
    const n = sensor.counter.push(a.x, a.y, a.z, e.timeStamp / 1000);
    if (n !== lastN) { lastN = n; const c = $('#sensor-count'); c.textContent = n; c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop'); navigator.vibrate?.(30); }
  };
  addEventListener('devicemotion', sensor.onMotion);
  sensorMsg('Conteggio in corso: esegui le ripetizioni tenendo il telefono in mano o sul braccio.');
  $('#sensor-dlg').classList.add('live');
  setTimeout(() => { if (sensor.onMotion && !got) sensorMsg('Nessun dato dal sensore. Sul PC non c\'è: usa l\'iPhone.'); }, 1500);
}

function sensorStop() {
  if (sensor.onMotion) removeEventListener('devicemotion', sensor.onMotion);
  clearInterval(sensor.timer);
  sensor.onMotion = null; sensor.timer = 0;
  $('#sensor-dlg').classList.remove('live');
}

/* ---------- events ---------- */

const ACTIONS = {
  eq: b => {
    const p = place(), v = b.dataset.v;
    p.eq = p.eq.includes(v) ? p.eq.filter(x => x !== v) : [...p.eq, v];
    save(); render();
  },
  generate: () => { draft = generate(); render(); },
  folder: b => { folderView = b.dataset.id; render(); },
  'folder-new': () => {
    const name = prompt('Nome della cartella (es. Allenamento 1)')?.trim(); if (!name) return;
    const f = { id: uid(), name }; db.folders.push(f); folderView = f.id; save(); render();
  },
  'folder-rename': () => {
    const f = db.folders.find(x => x.id === folderView), name = f && prompt('Nuovo nome', f.name)?.trim();
    if (name) { f.name = name; save(); render(); }
  },
  'folder-rm': () => {
    const f = db.folders.find(x => x.id === folderView);
    if (!f || !confirm(`Eliminare la cartella "${f.name}"? Le sue schede restano, senza cartella.`)) return;
    db.templates.forEach(t => { if (t.folder === f.id) delete t.folder; });
    db.folders = db.folders.filter(x => x.id !== f.id); folderView = 'all'; save(); render();
  },
  place: b => { db.settings.place = b.dataset.id; draft = null; save(); render(); toast(`Ti alleni: ${place().name}`); },
  'place-add': () => {
    const name = prompt('Nome del luogo (es. Parco, Ufficio)'); if (!name?.trim()) return;
    const p = { id: uid(), name: name.trim(), eq: ['corpo libero'], loads: {} };
    places().push(p); db.settings.place = p.id; save(); render();
  },
  'place-rm': () => {
    if (places().length < 2 || !confirm(`Eliminare il luogo "${place().name}"?`)) return;
    db.settings.places = places().filter(p => p.id !== place().id); db.settings.place = places()[0].id; save(); render();
  },
  'to-variant': b => {
    const i = +b.dataset.i, it = db.active.items[i], a = it.advice;
    const n = newItem(a.next, it.target.sets, nextStep(it.ex)?.nextN ? Math.max(3, Math.round(nextStep(it.ex).nextN / 2)) : it.target.reps);
    Object.assign(it, { ex: n.ex, target: n.target, advice: n.advice }); save(); render(); toast(`Passi a ${exById(n.ex).name}`);
  },
  'start-draft': () => { const d = draft; draft = null; startFrom(d); },
  'save-draft': () => saveTemplate(draft.items, draft.name),
  clock: () => {
    const a = db.active;
    if (a.start) { a.acc = elapsedMs(a); a.start = null; } else a.start = Date.now();
    save(); render();
  },
  'voice-mic': voiceListen,
  'voice-text': () => { const el = $('#voice-text'); applyVoice(el.value); },
  'start-empty': () => startFrom({ name: 'Allenamento libero', items: [] }),
  'start-tpl': b => startFrom(db.templates.find(t => t.id === b.dataset.id)),
  'rm-tpl': b => { if (confirm('Eliminare la scheda?')) { db.templates = db.templates.filter(t => t.id !== b.dataset.id); save(); render(); } },
  'rename-tpl': b => { const t = db.templates.find(x => x.id === b.dataset.id); const n = prompt('Nuovo nome', t.name); if (n) { t.name = n; save(); render(); } },
  flip: () => { const box = $('#body3d'); if (box) spinTo(box, Math.round(bodyAng / 180) * 180 + 180); },
  muscle: b => { if (!$('#body3d')?.dataset.dragged) showMuscle(b.dataset.m); },
  'add-set': b => addSet(+b.dataset.i),
  'rm-set': b => { db.active.items[+b.dataset.i].sets.splice(+b.dataset.j, 1); save(); render(); },
  'rm-ex': b => { if (confirm('Rimuovere l\'esercizio?')) { db.active.items.splice(+b.dataset.i, 1); save(); render(); } },
  ss: b => { const it = db.active.items[+b.dataset.i]; it.ss = !it.ss; save(); render(); },
  swap: b => openPicker(+b.dataset.i),
  pick: () => openPicker(),
  'pick-ex': b => {
    const { goal, level } = db.settings, sc = SCHEME[goal];
    if (route() === 'scheda' && tplEdit) {
      tplEdit.items.push({ ex: b.dataset.id, sets: Math.max(2, sc.sets + LEVELS[level].sets), reps: exById(b.dataset.id).mode === 'time' ? 30 : sc.reps, ss: false });
    } else if (picker) {
      const it = db.active.items[picker.swap];
      const n = newItem(b.dataset.id, it.target.sets, it.target.reps); Object.assign(it, { ex: n.ex, target: n.target, advice: n.advice });
      toast('Esercizio sostituito');
    } else db.active.items.push(newItem(b.dataset.id, Math.max(2, sc.sets + LEVELS[level].sets), sc.reps));
    save(); $('#pick-dlg').close(); render();
  },
  info: b => showInfo(b.dataset.id),
  sensor: b => {
    const i = +b.dataset.i, it = db.active.items[i], e = exById(it.ex);
    sensor = { ...sensor, idx: i, mode: e.mode === 'time' ? 'time' : 'reps', secs: 0, counter: null, target: e.mode === 'time' ? +it.target.reps || 0 : 0 };
    $('#sensor-title').textContent = e.name;
    $('#sensor-unit').textContent = sensor.mode === 'time' ? 'secondi' : 'ripetizioni';
    $('#sensor-count').textContent = '0';
    $('#sensor-kg').value = it.sets.at(-1)?.kg ?? it.target.kg ?? '';
    $('#sensor-start').hidden = false;
    sensorMsg(sensor.mode === 'time' ? `Premi Avvia: hai ${db.settings.holdPrep || 0} s per metterti in posizione${sensor.target ? `, obiettivo ${sensor.target} s` : ''}.` : 'Premi Avvia, poi esegui la serie.');
    $('#sensor-dlg').showModal();
  },
  'sensor-start': sensorStart,
  'sensor-save': () => {
    const n = sensor.mode === 'time' ? sensor.secs : sensor.counter?.count || 0;
    sensorStop(); $('#sensor-dlg').close();
    if (n > 0) addSet(sensor.idx, n, sensor.mode !== 'time', $('#sensor-kg').value);
  },
  'sensor-cancel': () => { sensorStop(); $('#sensor-dlg').close(); },
  timer: b => { restTotal = +b.dataset.s; restEnd = Date.now() + restTotal * 1000; tick(); },
  'rest-skip': () => { restEnd = 0; tick(); },
  'rest-add': () => { restEnd += 15000; restTotal += 15; tick(); },
  finish,
  'save-active': () => saveTemplate(db.active.items, db.active.name),
  'update-tpl': b => {
    const s = db.sessions.find(x => x.id === b.dataset.id), t = db.templates.find(x => x.id === s.tplId);
    t.items = toTpl(s.items); save(); toast('Scheda aggiornata'); $('#sum-dlg').close(); render();
  },
  'close-sum': () => $('#sum-dlg').close(),
  login: () => signIn('/api/login', { email: field('acc-email'), password: $('#acc-pass').value }),
  register: () => signIn('/api/register', { code: invite, name: field('acc-name'), email: field('acc-email'), password: $('#acc-pass').value }),
  'invite-cancel': () => { invite = ''; render(); },
  'sign-out': async () => { try { await api('/api/logout', { method: 'POST', token: auth.token }); } catch { /* offline: token expires on its own */ } signOutLocal(); },
  'sync-now': () => { syncMsg = 'Sincronizzo…'; render(); sync(); },
  'invite-new': async () => {
    try { const r = await api('/api/invites', { method: 'POST', token: auth.token, body: { label: field('inv-label') } }); newInvite = inviteLink(r.code); await loadAdmin(); }
    catch (e) { alert(e.message); }
  },
  'invite-copy': async () => { try { await navigator.clipboard.writeText(newInvite); toast('Link copiato'); } catch { $('.invite-box input').select(); toast('Selezionato: copialo a mano'); } },
  'invite-rm': async b => { try { await api(`/api/invites/${b.dataset.id}`, { method: 'DELETE', token: auth.token }); await loadAdmin(); } catch (e) { alert(e.message); } },
  'user-reset': async b => {
    const pw = prompt(`Nuova password per ${b.dataset.email} (almeno 8 caratteri)`);
    if (!pw) return;
    try { await api('/api/reset', { method: 'POST', token: auth.token, body: { email: b.dataset.email, password: pw } }); toast('Password cambiata'); } catch (e) { alert(e.message); }
  },
  'cal-prev': () => { const d = new Date(calMonth); calMonth = new Date(d.getFullYear(), d.getMonth() - 1, 1).getTime(); smooth(render); },
  'cal-next': () => { const d = new Date(calMonth); calMonth = new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime(); smooth(render); },
  'cal-day': b => { calSel = +b.dataset.k === calSel ? null : +b.dataset.k; smooth(render); },
  'prog-pick': b => { progEx = b.dataset.id; smooth(render); const d = [...document.querySelectorAll('main h2')].find(h => h.textContent === 'Dettaglio esercizio'); d?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' }); },
  'prog-metric': b => { progMetric = b.dataset.k; smooth(render); },
  period: b => { period = b.dataset.k; smooth(render); },
  'log-past': () => {
    const base = calSel ?? dayKey(Date.now());
    const at = Math.min(Date.now() - 60 * 6e4, base + 18 * 36e5); // default 18:00, never in the future
    startFrom({ name: 'Allenamento registrato', items: [] }, { at, min: 60 });
  },
  'new-tpl': () => { tplEdit = { id: uid(), name: '', items: [] }; go('scheda'); },
  'edit-tpl': b => { tplEdit = structuredClone(db.templates.find(t => t.id === b.dataset.id)); go('scheda'); },
  'dup-tpl': b => { const t = structuredClone(db.templates.find(x => x.id === b.dataset.id)); pushTpl({ ...t, id: uid(), name: t.name + ' (copia)' }); save(); render(); toast('Scheda duplicata'); },
  'tpl-rm': b => { tplEdit.items.splice(+b.dataset.i, 1); render(); },
  'tpl-up': b => { const i = +b.dataset.i, a = tplEdit.items; [a[i - 1], a[i]] = [a[i], a[i - 1]]; render(); },
  'tpl-down': b => { const i = +b.dataset.i, a = tplEdit.items; [a[i + 1], a[i]] = [a[i], a[i + 1]]; render(); },
  'tpl-ss': b => { const x = tplEdit.items[+b.dataset.i]; x.ss = !x.ss; render(); },
  'tpl-save': () => {
    if (!tplEdit.name.trim()) return alert('Dai un nome alla scheda.');
    if (!tplEdit.items.length) return alert('Aggiungi almeno un esercizio.');
    const i = db.templates.findIndex(t => t.id === tplEdit.id);
    if (i >= 0) db.templates[i] = tplEdit; else pushTpl(tplEdit);
    tplEdit = null; save(); go('schede'); toast('Scheda salvata');
  },
  'tpl-cancel': () => { tplEdit = null; go('schede'); },
  'ai-generate': () => {
    const prompt = $('#ai-prompt').value.trim();
    if (!db.settings.apiKey) { alert('Inserisci prima la tua chiave API di Claude in Impostazioni.'); return go('altro'); }
    if (!prompt) return alert('Descrivi cosa vuoi ottenere.');
    runBusy('Sto creando la scheda con l\'AI…', async () => {
      const { aiPlans } = await import('./ai.js');
      const { level, goal, bodyKg, heightCm } = db.settings, equipment = gear();
      return fromAi(await aiPlans({ apiKey: db.settings.apiKey, prompt: `${prompt}\n\nProfilo: obiettivo ${goal}, livello ${level}${bodyKg ? `, peso ${bodyKg} kg` : ''}${heightCm ? `, altezza ${heightCm} cm` : ''}. Luogo: ${place().name}, attrezzatura disponibile: ${equipment.join(', ')}.`, library: allEx().map(e => e.name), mode: 'crea' }));
    });
  },
  'import-run': () => {
    const file = $('#plan-file').files[0], text = $('#plan-text').value.trim();
    if (!file && !text) return alert('Scegli un file o incolla il testo della scheda.');
    runBusy(db.settings.apiKey ? 'Leggo la scheda con l\'AI…' : 'Leggo la scheda…', () => readPlanInput(file, text));
  },
  'plan-save': b => { pushTpl(planToTemplate(importResult[+b.dataset.i])); importResult.splice(+b.dataset.i, 1); save(); render(); toast('Scheda salvata'); },
  'plan-save-all': () => { importResult.forEach(p => pushTpl(planToTemplate(p))); importResult = null; save(); render(); toast('Schede salvate'); },
  'plan-edit': b => { tplEdit = planToTemplate(importResult[+b.dataset.i]); save(); go('scheda'); },
  discard: () => { if (confirm('Annullare l\'allenamento? Le serie registrate andranno perse.')) { db.active = null; restEnd = 0; save(); render(); } },
  'rm-session': b => { if (confirm('Eliminare questo allenamento dallo storico?')) { db.sessions = db.sessions.filter(s => s.id !== b.dataset.id); db.tomb.push({ id: b.dataset.id, at: Date.now() }); save(); render(); } },
  'rm-custom': b => { db.custom = db.custom.filter(e => e.id !== b.dataset.id); save(); render(); },
  export: () => download(JSON.stringify(db, null, 2), 'json', 'application/json'),
  'export-csv': () => {
    const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [['data', 'allenamento', 'esercizio', 'serie', 'tipo', 'kg', 'ripetizioni', 'rpe', 'sensore']];
    for (const s of db.sessions) for (const it of s.items) it.sets.forEach((x, j) =>
      rows.push([new Date(s.end).toISOString(), s.name, exById(it.ex).name, j + 1, x.type || 'normale', x.kg, x.reps, x.rpe, x.auto ? 'si' : 'no']));
    download(rows.map(r => r.map(q).join(',')).join('\n'), 'csv', 'text/csv');
  },
  'skill-set': b => {
    const id = b.dataset.s, i = +b.dataset.i, cur = db.skills[id] ?? -1;
    db.skills[id] = cur === i ? i - 1 : i; save(); render();
  },
  'skill-train': b => {
    const sk = SKILLS.find(x => x.id === b.dataset.s), { done } = skillLevel(sk, bestByEx(db.sessions), db.skills[sk.id] ?? -1);
    const l = sk.levels[Math.min(done + 1, sk.levels.length - 1)], timed = exById(l.ex).mode === 'time';
    startFrom({ name: sk.name, items: [{ ex: l.ex, sets: timed ? 5 : 4, reps: Math.max(1, Math.round(l.n * 0.7)) }] });
  },
  'cali-add': b => { addCaliPlan(CALI_PLANS[+b.dataset.i]); save(); render(); toast('Scheda aggiunta'); },
  'cali-add-group': b => {
    const name = b.dataset.g, list = CALI_PLANS.filter(p => p.group === name).filter(p => !db.templates.some(t => t.name === p.name));
    if (!list.length) return toast('Queste schede ci sono già');
    let f = db.folders.find(x => x.name === name); if (!f) db.folders.push(f = { id: uid(), name });
    list.forEach(p => { const t = { id: uid(), name: p.name, folder: f.id, items: p.items.map(([ex, sets, reps, ss]) => ({ ex, sets, reps, ss: !!ss })) }; db.templates.push(t); });
    folderView = f.id; save(); render(); toast(`${list.length} schede nella cartella ${name}`);
  },
  'cali-add-all': () => { const list = CALI_PLANS.filter(p => p.name.includes('3+1')).filter(p => !db.templates.some(t => t.name === p.name)); list.forEach(addCaliPlan); save(); render(); toast(list.length ? `${list.length} schede aggiunte` : 'Le schede 3+1 ci sono già'); },
  'force-update': async () => {
    try { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); for (const k of await caches.keys()) await caches.delete(k); } catch { /* no service worker */ }
    location.reload();
  },
  'log-weight': () => {
    const v = +$('#w-in').value;
    if (!(v >= 30 && v <= 250)) return toast('Inserisci un peso tra 30 e 250 kg');
    logWeight(v); db.settings.bodyKg = v; save(); render(); toast('Peso registrato');
  },
  'share-tpl': async b => {
    const t = db.templates.find(x => x.id === b.dataset.id); if (!t) return;
    const url = shareLink(t);
    if (navigator.share) { try { await navigator.share({ title: `Scheda: ${t.name}`, url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(url); toast('Link copiato'); } catch { prompt('Copia il link', url); }
  },
  'incoming-save': () => {
    for (const c of incoming.custom) if (c && typeof c.id === 'string' && !allEx().some(e => e.id === c.id)) db.custom.push({ ...c, name: String(c.name).slice(0, 60) });
    pushTpl({ id: uid(), name: incoming.name, items: incoming.items.filter(i => allEx().some(e => e.id === i.ex)) });
    incoming = null; save(); render(); toast('Scheda aggiunta');
  },
  'incoming-no': () => { incoming = null; render(); },
  restore: b => {
    const snap = backups()[+b.dataset.i]; if (!snap) return;
    if (!confirm(`Ripristinare la copia del ${new Date(snap.at).toLocaleString('it-IT')}? I dati attuali verranno sostituiti.`)) return;
    const apiKey = db.settings.apiKey; db = load(snap.data); db.settings.apiKey = apiKey; save(); render(); toast('Copia ripristinata');
  },
  reset: () => { if (confirm('Cancellare tutti i dati? Non si può annullare.')) { const tomb = [...db.tomb, ...db.sessions.map(s => ({ id: s.id, at: Date.now() }))]; db = { ...structuredClone(DEFAULTS), tomb }; draft = null; save(); render(); } },
};

/* ---------- local daily backups ---------- */
const bkKey = () => storageKey() + '.backups';
const backups = () => { try { return JSON.parse(localStorage.getItem(bkKey()) || '[]'); } catch { return []; } };
function autoBackup() {
  const list = backups(), now = Date.now();
  if (list[0] && now - list[0].at < 20 * 36e5) return;
  if (!db.sessions.length && !db.templates.length) return;
  const snap = { at: now, n: db.sessions.length, data: JSON.stringify({ ...db, settings: { ...db.settings, apiKey: '' } }) };
  try { localStorage.setItem(bkKey(), JSON.stringify([snap, ...list].slice(0, 4))); } catch { /* storage full: skip */ }
}

/* ---------- share a workout via link ---------- */
const b64 = o => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = t => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))));
function shareLink(t) {
  const customs = db.custom.filter(c => t.items.some(i => i.ex === c.id));
  return `${location.origin}${location.pathname}#scheda=${b64({ n: t.name, i: t.items.map(i => [i.ex, i.sets, i.reps, i.ss ? 1 : 0]), c: customs })}`;
}
let incoming = null;
const takeShared = () => {
  const m = location.hash.match(/^#scheda=([\w-]+)$/);
  if (!m) return;
  try {
    const d = unb64(m[1]);
    if (typeof d.n !== 'string' || !Array.isArray(d.i) || d.i.length > 40) throw new Error('formato');
    incoming = { name: d.n.slice(0, 60), items: d.i.map(([ex, sets, reps, ss]) => ({ ex: String(ex), sets: Math.min(20, Math.max(1, +sets || 3)), reps: Math.min(100, Math.max(1, +reps || 10)), ss: !!ss })), custom: Array.isArray(d.c) ? d.c.slice(0, 20) : [] };
  } catch { toast('Link della scheda non valido'); }
  history.replaceState(null, '', location.pathname + '#schede');
};

function download(text, ext, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = `ritmo-${new Date().toISOString().slice(0, 10)}.${ext}`;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  if (!audio) { try { audio = new AudioContext(); } catch { /* no audio */ } } // must be created on a user gesture (iOS)
  audio?.resume?.();
  ACTIONS[b.dataset.act]?.(b);
});

document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.setting) {
    db.settings[t.dataset.setting] = t.type === 'number' || t.type === 'range' ? +t.value : t.value.trim();
    if (t.dataset.setting === 'bodyKg') logWeight(+t.value);
    if (t.dataset.setting === 'theme') applyTheme();
    save();
  } else if (t.dataset.past && db.active?.past) {
    const v = t.dataset.past === 'at' ? new Date(t.value).getTime() : +t.value;
    if (Number.isFinite(v) && v > 0) db.active.past[t.dataset.past] = t.dataset.past === 'at' ? Math.min(v, Date.now()) : v;
    save();
  } else if (t.dataset.restby) {
    const r = { ...db.settings.restBy };
    if (t.value === '') delete r[t.dataset.restby]; else r[t.dataset.restby] = Math.max(0, +t.value);
    db.settings.restBy = r; save(); render();
  } else if (t.dataset.move) {
    const tpl = db.templates.find(x => x.id === t.dataset.move);
    if (t.value) tpl.folder = t.value; else delete tpl.folder;
    save(); render(); toast(t.value ? `Spostata in ${db.folders.find(f => f.id === t.value).name}` : 'Tolta dalla cartella');
  } else if (t.dataset.place) {
    const p = place();
    if (t.dataset.place === 'name') { if (t.value.trim()) p.name = t.value.trim(); }
    else { p.loads = { ...p.loads, [t.dataset.place]: t.value.trim() }; if (t.value.trim() && !parseLoads(t.value)) toast('Formato non valido: usa ad esempio 2-20/2, 25, 30'); }
    save(); render();
  } else if (t.dataset.tpl && tplEdit) {
    if (t.dataset.tpl === 'name') tplEdit.name = t.value;
    else tplEdit.items[+t.dataset.i][t.dataset.tpl] = Math.max(1, +t.value || 1);
  } else if (t.dataset.field) {
    const i = +t.dataset.i, j = +t.dataset.j, it = db.active.items[i], set = it.sets[j];
    const was = isRecord(set, bests(db.sessions, it.ex), exById(it.ex).mode);
    set[t.dataset.field] = t.dataset.field === 'type' ? t.value : t.value === '' ? '' : +t.value;
    save(); render(); cheerRecord(i, j, was);
  } else if (t.dataset.actChange === 'prog') { progEx = t.value; render(); }
  else if (t.id === 'import' && t.files[0]) {
    t.files[0].text().then(txt => {
      const d = JSON.parse(txt);
      if (!Array.isArray(d.sessions) || !Array.isArray(d.templates)) throw new Error('formato');
      if (!confirm(`Importare ${d.sessions.length} allenamenti? I dati attuali verranno sostituiti.`)) return;
      db = load(txt); save(); render(); toast('Dati importati');
    }).catch(() => alert('File non valido.'));
  }
});

document.addEventListener('input', e => {
  const id = e.target.id;
  if (id === 'lib-q' || id === 'lib-m') $('#lib-list').innerHTML = libItems($('#lib-q').value, $('#lib-m').value);
  if (id === 'pick-q' || id === 'pick-m') renderPicker();
  if (e.target.dataset.setting === 'sensitivity') $('#sens-out').textContent = e.target.value;
  if (e.target.dataset.setting === 'minutes') $('#min-out').textContent = e.target.value;
});

document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'voice-text') { e.preventDefault(); applyVoice(e.target.value); } });
document.addEventListener('submit', e => {
  if (e.target.id !== 'custom-form') return;
  e.preventDefault();
  const f = new FormData(e.target), name = f.get('name').trim();
  if (!name) return;
  const muscles = [...new Set([f.get('muscle'), f.get('second')].filter(Boolean))];
  db.custom.push({ id: 'c-' + uid(), name, eq: f.get('eq'), muscles, mode: f.get('mode'), custom: true });
  save(); render(); toast('Esercizio aggiunto');
});

$('#sensor-dlg').addEventListener('close', sensorStop);
$('#pick-m').innerHTML = `<option value="">Tutti</option>${MUSCLES.map(m => `<option>${m}</option>`).join('')}`;
const takeInvite = () => {
  const m = location.hash.match(/^#invito=([0-9a-f]+)$/i);
  if (m) { invite = m[1]; history.replaceState(null, '', location.pathname + '#altro'); }
};
takeInvite(); takeShared(); autoBackup();
addEventListener('hashchange', () => { takeInvite(); takeShared(); document.startViewTransition && !reduced ? document.startViewTransition(render) : render(); });
render();
if (auth) sync();
addEventListener('online', sync);
document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });

if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
