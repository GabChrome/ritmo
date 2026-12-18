import { createRepCounter } from './reps.js';
import { EXERCISES, MUSCLES, EQUIPMENT } from './data.js';
import { e1rm, isWork, workSets, volume, weekStart, streak, weeklyVolume, prs, recovery as calcRecovery } from './stats.js';
import { bodySVG } from './body.js';

const KEY = 'ritmo.v1';
const DEFAULTS = {
  settings: { goal: 'ipertrofia', level: 'intermedio', minutes: 45, equipment: [...EQUIPMENT], rest: 90, sensitivity: 1.2, weeklyGoal: 3, increment: 2.5 },
  templates: [], sessions: [], active: null, custom: [],
};
const SCHEME = { forza: { sets: 5, reps: 5 }, ipertrofia: { sets: 4, reps: 10 }, resistenza: { sets: 3, reps: 15 } };
const LEVELS = { principiante: { sets: -1, ex: 0.8 }, intermedio: { sets: 0, ex: 1 }, avanzato: { sets: 0, ex: 1.2 }, esperto: { sets: 1, ex: 1.3 } };
const SET_TYPES = ['normale', 'riscaldamento', 'drop'];
const RPE = ['', 6, 7, 7.5, 8, 8.5, 9, 9.5, 10];
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

let db = load();
let draft = null, progEx = null, side = 'front';
let picker = null;                       // { swap: index } | null
let sensor = { idx: -1, counter: null, onMotion: null, timer: 0, mode: 'reps', secs: 0 };
let restEnd = 0, restTotal = 1, audio = null, lastRoute = null;

function load(raw = localStorage.getItem(KEY)) {
  try {
    const d = JSON.parse(raw) || {};
    return { ...structuredClone(DEFAULTS), ...d, settings: { ...DEFAULTS.settings, ...d.settings } };
  } catch { return structuredClone(DEFAULTS); }
}
const save = () => localStorage.setItem(KEY, JSON.stringify(db));
const uid = () => Math.random().toString(36).slice(2, 10);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = s => document.querySelector(s);
const allEx = () => [...EXERCISES, ...db.custom];
const exById = id => allEx().find(e => e.id === id) || { id, name: id, eq: '', muscles: [], mode: 'reps' };
const fmtDate = t => new Date(t).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const fmtNum = n => Math.round(n).toLocaleString('it-IT');
const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const relDay = t => { const d = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5); return d <= 0 ? 'oggi' : d === 1 ? 'ieri' : `${d} giorni fa`; };
const route = () => (VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : 'oggi');
const recovery = () => calcRecovery(db.sessions, exById, MUSCLES);
const state = p => (p >= 80 ? ['Recuperato', 'ok'] : p >= 50 ? ['Moderatamente affaticato', 'warn'] : ['Molto affaticato', 'bad']);
const tint = p => `var(--${state(p)[1]})`;

/* ---------- training logic ---------- */

// Progressive overload: last top work weight, + increment if every work set hit the target reps.
function suggestKg(exId, reps) {
  for (let i = db.sessions.length - 1; i >= 0; i--) {
    const it = db.sessions[i].items.find(x => x.ex === exId && workSets(x).length);
    if (!it) continue;
    const sets = workSets(it), top = Math.max(...sets.map(s => +s.kg || 0));
    if (!top) return '';
    return sets.every(s => +s.reps >= reps) ? top + db.settings.increment : top;
  }
  return '';
}

function generate() {
  const { goal, level, minutes, equipment } = db.settings, rec = recovery();
  const n = Math.max(2, Math.round((minutes / 10) * LEVELS[level].ex));
  const focus = MUSCLES.filter(m => rec[m] >= 60).sort((a, b) => rec[b] - rec[a] || Math.random() - 0.5).slice(0, Math.ceil(n / 2) + 1);
  const pool = allEx().filter(e => equipment.includes(e.eq) && e.mode !== 'time');
  const picked = [];
  for (let i = 0; picked.length < n && i < n * 4 && focus.length; i++) {
    const opts = pool.filter(e => e.muscles[0] === focus[i % focus.length] && !picked.includes(e));
    if (opts.length) picked.push(opts[Math.floor(Math.random() * opts.length)]);
  }
  const sc = SCHEME[goal], sets = Math.max(2, sc.sets + LEVELS[level].sets);
  return { name: `Su misura · ${goal}`, items: picked.map(e => ({ ex: e.id, sets, reps: sc.reps })) };
}

const newItem = (ex, sets, reps) => ({ ex, target: { sets, reps, kg: suggestKg(ex, reps) }, sets: [], ss: false });

function startFrom(tpl) {
  if (!tpl) return;
  if (db.active && !confirm('C\'è già un allenamento in corso. Sostituirlo?')) return;
  db.active = { id: uid(), name: tpl.name, tplId: tpl.id || null, start: Date.now(), items: tpl.items.map(x => ({ ...newItem(x.ex, x.sets, x.reps), ss: !!x.ss })) };
  save(); go('allena');
}

function addSet(i, reps, auto = false, kg) {
  const it = db.active.items[i], prev = it.sets.at(-1);
  it.sets.push({ kg: kg ?? prev?.kg ?? it.target.kg ?? '', reps: reps ?? prev?.reps ?? it.target.reps, type: 'normale', rpe: '', auto });
  save(); render();
  if (!it.ss) startRest(); // inside a superset, rest only after the last exercise of the group
}

const toTpl = items => items.map(it => ('target' in it ? { ex: it.ex, sets: workSets(it).length || it.target.sets, reps: it.target.reps, ss: !!it.ss } : it));

function saveTemplate(items, name) {
  name = prompt('Nome del modello', name);
  if (!name) return;
  db.templates.push({ id: uid(), name, items: toTpl(items) });
  save(); render(); toast('Modello salvato');
}

function finish() {
  const a = db.active;
  a.items = a.items.filter(it => it.sets.length);
  if (!a.items.length) return alert('Nessuna serie registrata: niente da salvare.');
  const s = { ...a, end: Date.now() };
  s.prs = prs(db.sessions, s);
  db.sessions.push(s);
  db.active = null; restEnd = 0; save();
  showSummary(s);
  go('storico');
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

function lineChart(id) {
  const pts = db.sessions.map(s => { const it = s.items.find(x => x.ex === id); const ws = it ? workSets(it) : []; return ws.length ? Math.max(...ws.map(e1rm)) : null; }).filter(v => v !== null);
  if (!pts.length) return '<p class="muted">Nessun dato.</p>';
  const best = Math.max(...pts), last = pts.at(-1);
  const head = `<div class="kpis"><div><span class="muted">1RM stimato</span><b data-count="${Math.round(last)}">${Math.round(last)}</b> kg</div><div><span class="muted">Record</span><b>${best.toFixed(1)}</b> kg</div></div>`;
  if (pts.length < 2) return head;
  const lo = Math.min(...pts), span = best - lo || 1;
  const xy = pts.map((v, i) => [(i / (pts.length - 1)) * 300, 105 - ((v - lo) / span) * 90]);
  const d = xy.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
  return `${head}<svg viewBox="-6 0 312 120" class="line" role="img" aria-label="Andamento del massimale stimato">
    <defs><linearGradient id="area" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--accent)" stop-opacity=".35"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs>
    <path d="${d} L300 120 L0 120 Z" fill="url(#area)" class="fade"/><path d="${d}" class="stroke" pathLength="1"/>
    ${xy.map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="3.5" class="dot-pt"/>`).join('')}</svg>`;
}

function body3d(colorOf, interactive = true) {
  return `<div class="body3d" id="body3d"><div class="flip" style="--ry:${side === 'front' ? 0 : 180}deg">
    ${bodySVG('front', colorOf, { interactive })}${bodySVG('back', colorOf, { interactive })}</div><div class="floor"></div></div>`;
}

/* ---------- views ---------- */

function viewOggi() {
  const rec = recovery(), st = db.settings;
  const avg = Math.round(MUSCLES.reduce((a, m) => a + rec[m], 0) / MUSCLES.length);
  const wk = thisWeek().length, stk = streak(db.sessions, st.weeklyGoal);
  const tpls = [...db.templates].map(t => ({ t, r: tplRecovery(t, rec) })).sort((a, b) => b.r - a.r);
  return `
  <section class="card hero" style="--i:0">
    <div class="hero-top">
      <div><p class="eyebrow">Recupero complessivo</p>${ring(avg, 92, `Recupero complessivo ${avg}%`)}</div>
      <div class="hero-stats">
        <div class="stat"><b data-count="${stk}">${stk}</b><span>settimane di fila</span></div>
        <div class="stat"><b>${wk}/${st.weeklyGoal}</b><span>questa settimana</span></div>
      </div>
    </div>
    ${body3d(m => tint(rec[m]))}
    <div class="body-ctrl"><button class="btn ghost sm" data-act="flip" aria-label="Ruota il corpo">↻ ${side === 'front' ? 'Retro' : 'Fronte'}</button>
      <p id="muscle-info" class="muted" aria-live="polite">Tocca un muscolo o trascina per ruotare</p></div>
    <div class="legend"><span><i style="background:var(--ok)"></i>Recuperato</span><span><i style="background:var(--warn)"></i>Moderato</span><span><i style="background:var(--bad)"></i>Affaticato</span></div>
  </section>
  <section class="card" style="--i:1"><h2>Allenamento su misura</h2>
    <div class="grid2">
      <label>Obiettivo<select data-setting="goal">${Object.keys(SCHEME).map(g => `<option ${g === st.goal ? 'selected' : ''}>${g}</option>`).join('')}</select></label>
      <label>Livello<select data-setting="level">${Object.keys(LEVELS).map(g => `<option ${g === st.level ? 'selected' : ''}>${g}</option>`).join('')}</select></label>
    </div>
    <label>Durata: <output id="min-out">${st.minutes}</output> min<input type="range" min="15" max="120" step="5" data-setting="minutes" value="${st.minutes}"></label>
    <p class="label">Attrezzatura disponibile</p>
    <div class="chips">${EQUIPMENT.map(e => `<button class="chip ${st.equipment.includes(e) ? 'on' : ''}" data-act="eq" data-v="${e}" aria-pressed="${st.equipment.includes(e)}">${e}</button>`).join('')}</div>
    <button class="btn primary glow" data-act="generate">✦ ${draft ? 'Rigenera' : 'Genera allenamento'}</button>
    ${draft ? viewDraft() : ''}
  </section>
  ${tpls.length ? `<section class="card" style="--i:2"><h2>I tuoi modelli</h2>${tpls.slice(0, 4).map(({ t, r }) => tplRow(t, r)).join('')}<a class="link" href="#altro">Tutti i modelli →</a></section>` : ''}
  <button class="btn" data-act="start-empty" style="--i:3">Allenamento libero</button>`;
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
    const e = exById(x.ex), kg = suggestKg(x.ex, x.reps);
    return `<li style="--i:${i}"><span class="num">${i + 1}</span><span><b>${esc(e.name)}</b><span class="muted">${x.sets}×${x.reps}${kg ? ` · ${kg} kg` : ''} · ${e.muscles[0]}</span></span></li>`;
  }).join('')}</ol>
  <div class="row"><button class="btn primary" data-act="start-draft">Inizia</button><button class="btn" data-act="save-draft">Salva come modello</button></div>`;
}

function exCard(it, i) {
  const e = exById(it.ex), timed = e.mode === 'time', last = db.active.items[i + 1];
  return `<section class="card ex-card">
    <div class="ex-head"><button class="ex-name" data-act="info" data-id="${esc(e.id)}">${esc(e.name)}<span class="muted">${esc(e.eq)} · ${e.muscles.map(esc).join(', ')}</span></button>
      <button class="icon" data-act="rm-ex" data-i="${i}" aria-label="Rimuovi ${esc(e.name)}">✕</button></div>
    <p class="target">Obiettivo <b>${it.target.sets}×${it.target.reps}${timed ? ' s' : ''}</b>${it.target.kg ? ` · <b>${it.target.kg} kg</b> <span class="tag">progressione</span>` : ''}</p>
    ${it.sets.length ? `<table><thead><tr><th>Serie</th><th>Kg</th><th>${timed ? 'Sec' : 'Rip.'}</th><th>RPE</th><th></th></tr></thead><tbody>
    ${it.sets.map((s, j) => `<tr class="set-row ${s.type || 'normale'}">
      <td><button class="set-type" data-act="set-type" data-i="${i}" data-j="${j}" aria-label="Tipo serie: ${s.type || 'normale'}">${s.type === 'riscaldamento' ? 'R' : s.type === 'drop' ? 'D' : j + 1}</button>${s.auto ? '<span class="tag">auto</span>' : ''}</td>
      <td><input type="number" inputmode="decimal" step="0.5" aria-label="Kg serie ${j + 1}" data-field="kg" data-i="${i}" data-j="${j}" value="${esc(s.kg)}"></td>
      <td><input type="number" inputmode="numeric" min="0" aria-label="${timed ? 'Secondi' : 'Ripetizioni'} serie ${j + 1}" data-field="reps" data-i="${i}" data-j="${j}" value="${esc(s.reps)}"></td>
      <td><select aria-label="RPE serie ${j + 1}" data-field="rpe" data-i="${i}" data-j="${j}">${RPE.map(r => `<option ${String(r) === String(s.rpe ?? '') ? 'selected' : ''} value="${r}">${r || '–'}</option>`).join('')}</select></td>
      <td><button class="icon" data-act="rm-set" data-i="${i}" data-j="${j}" aria-label="Elimina serie ${j + 1}">✕</button></td></tr>`).join('')}
    </tbody></table>` : ''}
    <div class="row"><button class="btn" data-act="add-set" data-i="${i}">+ Serie</button>
      <button class="btn accent-line" data-act="sensor" data-i="${i}">${timed ? '⏱ Cronometro' : '◉ Conta col sensore'}</button></div>
    <div class="mini"><button data-act="swap" data-i="${i}">⇄ Sostituisci</button>
      ${last ? `<button data-act="ss" data-i="${i}" aria-pressed="${!!it.ss}">${it.ss ? '⛓ Scollega' : '⛓ Superserie col successivo'}</button>` : ''}</div>
  </section>`;
}

function viewAllena() {
  const a = db.active;
  if (!a) return `<section class="card empty" style="--i:0"><div class="empty-ico">◎</div><p>Nessun allenamento in corso.</p>
    <button class="btn primary" data-act="start-empty">Inizia allenamento libero</button>
    <a class="btn" href="#oggi">Genera un allenamento</a></section>`;
  const sets = a.items.reduce((n, it) => n + workSets(it).length, 0);
  let html = '';
  for (let i = 0; i < a.items.length;) {
    const g = [i];
    while (a.items[g.at(-1)].ss && g.at(-1) + 1 < a.items.length) g.push(g.at(-1) + 1);
    const cards = g.map(k => exCard(a.items[k], k)).join('');
    html += g.length > 1 ? `<div class="superset"><span class="ss-label">${g.length > 2 ? 'Circuito' : 'Superserie'}</span>${cards}</div>` : cards;
    i = g.at(-1) + 1;
  }
  return `<div class="session-head"><div><p class="eyebrow">In corso</p><h2>${esc(a.name)}</h2></div><span id="elapsed" class="pill"></span></div>
  <div class="live"><div><b>${sets}</b><span>serie</span></div><div><b>${fmtNum(volume(a))}</b><span>kg volume</span></div><div><b>${a.items.length}</b><span>esercizi</span></div></div>
  ${html}
  <button class="btn" data-act="pick">+ Aggiungi esercizio</button>
  <div class="row"><button class="btn primary glow" data-act="finish">Termina e salva</button><button class="btn" data-act="save-active">Salva come modello</button></div>
  <button class="btn danger" data-act="discard">Annulla allenamento</button>`;
}

function viewStorico() {
  const used = [...new Set(db.sessions.flatMap(s => s.items.filter(i => workSets(i).length).map(i => i.ex)))];
  if (!used.includes(progEx)) progEx = used[0];
  const vol = db.sessions.reduce((v, s) => v + volume(s), 0);
  const prCount = db.sessions.reduce((n, s) => n + (s.prs?.length || 0), 0);
  const wv = weeklyVolume(db.sessions, 8).map(w => ({ v: w.kg, l: new Date(w.week).toLocaleDateString('it-IT', { day: 'numeric', month: 'numeric' }), t: 'Settimana del ' + new Date(w.week).toLocaleDateString('it-IT') }));
  const perMuscle = MUSCLES.map(m => ({ m, n: thisWeek().reduce((a, s) => a + s.items.filter(it => exById(it.ex).muscles[0] === m).reduce((b, it) => b + workSets(it).length, 0), 0) }));
  const maxM = Math.max(1, ...perMuscle.map(x => x.n));
  const best = used.map(id => ({ id, v: Math.max(0, ...db.sessions.flatMap(s => s.items.filter(x => x.ex === id).flatMap(workSets)).map(e1rm)) })).filter(x => x.v > 0).sort((a, b) => b.v - a.v);
  const ach = achievements();
  return `
  <div class="tiles" style="--i:0">
    <div class="tile"><b data-count="${db.sessions.length}">${db.sessions.length}</b><span>allenamenti</span></div>
    <div class="tile"><b data-count="${Math.round(vol)}">${fmtNum(vol)}</b><span>kg totali</span></div>
    <div class="tile"><b data-count="${prCount}">${prCount}</b><span>record</span></div>
    <div class="tile"><b data-count="${streak(db.sessions, db.settings.weeklyGoal)}">0</b><span>settimane di fila</span></div>
  </div>
  <section class="card" style="--i:1"><h2>Volume settimanale</h2>${bars(wv, { label: 'Volume per settimana, ultime 8 settimane' })}</section>
  <section class="card" style="--i:2"><h2>Serie per muscolo · questa settimana</h2>
    ${perMuscle.map(x => `<div class="rec-row"><span>${x.m}</span><div class="bar"><i class="grow-x" style="width:${(x.n / maxM) * 100}%"></i></div><b>${x.n}</b></div>`).join('')}</section>
  <section class="card" style="--i:3"><h2>Andamento esercizio</h2>
    ${used.length ? `<select data-act-change="prog" aria-label="Esercizio">${used.map(id => `<option value="${esc(id)}" ${id === progEx ? 'selected' : ''}>${esc(exById(id).name)}</option>`).join('')}</select>${lineChart(progEx)}`
      : '<p class="muted">Completa un allenamento per vedere i progressi.</p>'}</section>
  ${best.length ? `<section class="card" style="--i:4"><h2>Record personali</h2><ul class="plain">${best.slice(0, 8).map(b => `<li class="lib"><span><b>${esc(exById(b.id).name)}</b></span><span class="pr">${b.v.toFixed(1)} kg</span></li>`).join('')}</ul></section>` : ''}
  <section class="card" style="--i:5"><h2>Traguardi <span class="muted">${ach.filter(a => a[2]).length}/${ach.length}</span></h2>
    <div class="badges">${ach.map(([t, d, ok]) => `<div class="badge ${ok ? 'won' : ''}"><div class="medal">${ok ? '★' : '☆'}</div><b>${t}</b><span>${d}</span></div>`).join('')}</div></section>
  <h2 class="section-title">Storico</h2>
  ${[...db.sessions].reverse().map(s => `<section class="card">
    <div class="ex-head"><h3>${esc(s.name)}</h3><button class="icon" data-act="rm-session" data-id="${s.id}" aria-label="Elimina allenamento">✕</button></div>
    <p class="muted">${fmtDate(s.end)} · ${Math.round((s.end - s.start) / 60000)} min · ${fmtNum(volume(s))} kg</p>
    ${s.prs?.length ? `<div class="chips">${s.prs.map(p => `<span class="chip pr-chip">🏆 ${esc(exById(p.ex).name)} · ${esc(p.kind)} ${esc(p.value)}</span>`).join('')}</div>` : ''}
    <ul class="plain">${s.items.map(it => `<li><b>${esc(exById(it.ex).name)}</b> ${it.sets.map(x => `<span class="${isWork(x) ? '' : 'muted'}">${esc(x.reps)}×${esc(x.kg || 0)}</span>`).join(' · ')}</li>`).join('')}</ul>
  </section>`).join('') || '<p class="muted">Ancora nessun allenamento.</p>'}`;
}

const exList = (q = '', m = '') => allEx().filter(e => e.name.toLowerCase().includes(q.toLowerCase()) && (!m || e.muscles.includes(m)));
const libItems = (q, m) => exList(q, m).map(e => `<li class="lib"><button class="ex-name" data-act="info" data-id="${esc(e.id)}"><b>${esc(e.name)}</b><span class="muted">${esc(e.eq)} · ${e.muscles.map(esc).join(', ')}${e.mode === 'time' ? ' · a tempo' : ''}</span></button>${e.custom ? `<button class="icon" data-act="rm-custom" data-id="${e.id}" aria-label="Elimina ${esc(e.name)}">✕</button>` : ''}</li>`).join('');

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
      <select name="mode" aria-label="Misura"><option value="reps">Ripetizioni</option><option value="time">Tempo</option></select>
      <button class="btn primary">Aggiungi</button>
    </form></section>`;
}

function viewAltro() {
  const st = db.settings, rec = recovery();
  return `<section class="card" style="--i:0"><h2>Modelli</h2>
    ${db.templates.length ? db.templates.map(t => `${tplRow(t, tplRecovery(t, rec))}<div class="mini"><button data-act="rm-tpl" data-id="${t.id}">Elimina</button><button data-act="rename-tpl" data-id="${t.id}">Rinomina</button></div>`).join('')
      : '<p class="muted">Salva un allenamento generato o in corso come modello.</p>'}</section>
  <section class="card" style="--i:1"><h2>Impostazioni</h2>
    <div class="grid2">
      <label>Recupero tra le serie (s)<input type="number" min="0" step="5" data-setting="rest" value="${st.rest}"></label>
      <label>Obiettivo settimanale<input type="number" min="1" max="14" data-setting="weeklyGoal" value="${st.weeklyGoal}"></label>
      <label>Incremento carico (kg)<input type="number" min="0.5" step="0.5" data-setting="increment" value="${st.increment}"></label>
    </div>
    <label>Sensibilità del sensore: <output id="sens-out">${st.sensitivity}</output>
      <input type="range" min="0.5" max="3" step="0.1" data-setting="sensitivity" value="${st.sensitivity}"></label>
    <p class="muted">Più bassa conta movimenti più lenti o piccoli; più alta evita falsi conteggi.</p></section>
  <section class="card" style="--i:2"><h2>Dati</h2>
    <p class="muted">I dati restano su questo dispositivo. Esporta e importa il file per spostarli tra iPhone e PC.</p>
    <div class="row"><button class="btn" data-act="export">Esporta backup</button><button class="btn" data-act="export-csv">Esporta CSV</button>
    <label class="btn">Importa backup<input type="file" accept="application/json" id="import" hidden></label></div>
    <button class="btn danger" data-act="reset">Cancella tutti i dati</button></section>`;
}

const VIEWS = { oggi: viewOggi, allena: viewAllena, storico: viewStorico, esercizi: viewEsercizi, altro: viewAltro };

function render() {
  const r = route();
  $('#main').innerHTML = VIEWS[r]();
  $('#main').classList.toggle('enter', r !== lastRoute);
  lastRoute = r;
  document.querySelectorAll('nav a').forEach(a => a.setAttribute('aria-current', a.getAttribute('href') === '#' + r ? 'page' : 'false'));
  $('#nav-dot').hidden = !db.active;
  countUp(); bindBody(); tick();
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

// Drag horizontally to spin the body; release snaps to front or back.
function bindBody() {
  const box = $('#body3d');
  if (!box) return;
  const flip = box.querySelector('.flip');
  let x0 = null, base = 0, moved = false;
  box.addEventListener('pointerdown', e => { x0 = e.clientX; base = side === 'front' ? 0 : 180; moved = false; flip.classList.add('dragging'); });
  box.addEventListener('pointermove', e => {
    if (x0 === null) return;
    const dx = e.clientX - x0;
    if (Math.abs(dx) > 6) { moved = true; box.setPointerCapture?.(e.pointerId); }
    flip.style.setProperty('--ry', `${base + dx * 0.9}deg`);
  });
  const end = e => {
    if (x0 === null) return;
    flip.classList.remove('dragging');
    const ang = base + (e.clientX - x0) * 0.9;
    const norm = ((ang % 360) + 360) % 360;
    side = norm > 90 && norm < 270 ? 'back' : 'front';
    flip.style.setProperty('--ry', `${side === 'front' ? 0 : 180}deg`);
    x0 = null;
    if (moved) { box.dataset.dragged = '1'; setTimeout(() => delete box.dataset.dragged, 50); updateFlipBtn(); }
  };
  box.addEventListener('pointerup', end);
  box.addEventListener('pointercancel', end);
}
const updateFlipBtn = () => { const b = $('[data-act=flip]'); if (b) b.textContent = `↻ ${side === 'front' ? 'Retro' : 'Fronte'}`; };

/* ---------- rest timer, sound, toast ---------- */

function beep() {
  try {
    [0, 0.25].forEach(d => {
      const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + d;
      o.frequency.value = 880; o.connect(g); g.connect(audio.destination);
      g.gain.setValueAtTime(0.3, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      o.start(t); o.stop(t + 0.2);
    });
  } catch { /* no audio */ }
  navigator.vibrate?.([200, 100, 200]);
}
function startRest() { restTotal = db.settings.rest; restEnd = Date.now() + restTotal * 1000; tick(); }
function tick() {
  const bar = $('#rest'), left = (restEnd - Date.now()) / 1000;
  bar.hidden = !restEnd;
  if (restEnd && left <= 0) { restEnd = 0; bar.hidden = true; beep(); toast('Recupero finito: prossima serie!'); }
  else if (restEnd) {
    $('#rest-time').textContent = mmss(Math.ceil(left));
    bar.style.setProperty('--k', Math.max(0, left / restTotal));
  }
  const el = $('#elapsed');
  if (el && db.active) el.textContent = mmss((Date.now() - db.active.start) / 1000);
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
    .sort((a, b) => !!swapM && (db.settings.equipment.includes(b.eq) - db.settings.equipment.includes(a.eq)));
  $('#pick-list').innerHTML = list.map(e => `<li><button class="pick" data-act="pick-ex" data-id="${esc(e.id)}"><b>${esc(e.name)}</b><span class="muted">${esc(e.eq)} · ${e.muscles.join(', ')}</span></button></li>`).join('');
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
    ${lastIt ? `<p>Ultima volta (${relDay(lastS.end)}): ${lastIt.sets.map(x => `${esc(x.reps)}×${esc(x.kg || 0)}`).join(' · ')}</p>${lineChart(id)}` : '<p class="muted">Non ancora eseguito.</p>'}`;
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
    ${s.prs.length ? `<ul class="plain prs">${s.prs.map((p, i) => `<li style="--i:${i}">🏆 <b>${esc(exById(p.ex).name)}</b> · ${esc(p.kind)} <span class="pr">${esc(p.value)}</span></li>`).join('')}</ul>` : ''}
    <div class="row">${s.tplId && db.templates.some(t => t.id === s.tplId) ? `<button class="btn" data-act="update-tpl" data-id="${s.id}">Aggiorna il modello</button>` : ''}
    <button class="btn primary" data-act="close-sum">Fatto</button></div>`;
  $('#sum-dlg').showModal();
}

const sensorMsg = t => { $('#sensor-msg').textContent = t; };

async function sensorStart() {
  if (sensor.onMotion || sensor.timer) return;
  $('#sensor-start').hidden = true;
  if (sensor.mode === 'time') {
    const t0 = Date.now();
    sensor.timer = setInterval(() => { sensor.secs = Math.floor((Date.now() - t0) / 1000); $('#sensor-count').textContent = sensor.secs; }, 200);
    return sensorMsg('Tieni la posizione. Premi Salva quando hai finito.');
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
    const eq = db.settings.equipment, v = b.dataset.v;
    db.settings.equipment = eq.includes(v) ? eq.filter(x => x !== v) : [...eq, v];
    save(); render();
  },
  generate: () => { draft = generate(); render(); },
  'start-draft': () => { const d = draft; draft = null; startFrom(d); },
  'save-draft': () => saveTemplate(draft.items, draft.name),
  'start-empty': () => startFrom({ name: 'Allenamento libero', items: [] }),
  'start-tpl': b => startFrom(db.templates.find(t => t.id === b.dataset.id)),
  'rm-tpl': b => { if (confirm('Eliminare il modello?')) { db.templates = db.templates.filter(t => t.id !== b.dataset.id); save(); render(); } },
  'rename-tpl': b => { const t = db.templates.find(x => x.id === b.dataset.id); const n = prompt('Nuovo nome', t.name); if (n) { t.name = n; save(); render(); } },
  flip: () => { side = side === 'front' ? 'back' : 'front'; $('#body3d .flip').style.setProperty('--ry', `${side === 'front' ? 0 : 180}deg`); updateFlipBtn(); },
  muscle: b => {
    if ($('#body3d')?.dataset.dragged) return;
    const m = b.dataset.m, p = recovery()[m];
    document.querySelectorAll('.mu.sel').forEach(x => x.classList.remove('sel'));
    document.querySelectorAll(`.mu[data-m="${m}"]`).forEach(x => x.classList.add('sel'));
    $('#muscle-info').innerHTML = `<b style="color:${tint(p)}">${m} · ${p}%</b> · ${state(p)[0]}`;
  },
  'add-set': b => addSet(+b.dataset.i),
  'rm-set': b => { db.active.items[+b.dataset.i].sets.splice(+b.dataset.j, 1); save(); render(); },
  'set-type': b => {
    const s = db.active.items[+b.dataset.i].sets[+b.dataset.j];
    s.type = SET_TYPES[(SET_TYPES.indexOf(s.type || 'normale') + 1) % SET_TYPES.length];
    save(); render(); toast(`Serie: ${s.type}`);
  },
  'rm-ex': b => { if (confirm('Rimuovere l\'esercizio?')) { db.active.items.splice(+b.dataset.i, 1); save(); render(); } },
  ss: b => { const it = db.active.items[+b.dataset.i]; it.ss = !it.ss; save(); render(); },
  swap: b => openPicker(+b.dataset.i),
  pick: () => openPicker(),
  'pick-ex': b => {
    const { goal, level } = db.settings, sc = SCHEME[goal];
    if (picker) {
      const it = db.active.items[picker.swap];
      Object.assign(it, { ex: b.dataset.id, target: { ...it.target, kg: suggestKg(b.dataset.id, it.target.reps) } });
      toast('Esercizio sostituito');
    } else db.active.items.push(newItem(b.dataset.id, Math.max(2, sc.sets + LEVELS[level].sets), sc.reps));
    save(); $('#pick-dlg').close(); render();
  },
  info: b => showInfo(b.dataset.id),
  sensor: b => {
    const i = +b.dataset.i, it = db.active.items[i], e = exById(it.ex);
    sensor = { ...sensor, idx: i, mode: e.mode === 'time' ? 'time' : 'reps', secs: 0, counter: null };
    $('#sensor-title').textContent = e.name;
    $('#sensor-unit').textContent = sensor.mode === 'time' ? 'secondi' : 'ripetizioni';
    $('#sensor-count').textContent = '0';
    $('#sensor-kg').value = it.sets.at(-1)?.kg ?? it.target.kg ?? '';
    $('#sensor-start').hidden = false;
    sensorMsg(sensor.mode === 'time' ? 'Premi Avvia e tieni la posizione.' : 'Premi Avvia, poi esegui la serie.');
    $('#sensor-dlg').showModal();
  },
  'sensor-start': sensorStart,
  'sensor-save': () => {
    const n = sensor.mode === 'time' ? sensor.secs : sensor.counter?.count || 0;
    sensorStop(); $('#sensor-dlg').close();
    if (n > 0) addSet(sensor.idx, n, sensor.mode !== 'time', $('#sensor-kg').value);
  },
  'sensor-cancel': () => { sensorStop(); $('#sensor-dlg').close(); },
  'rest-skip': () => { restEnd = 0; tick(); },
  'rest-add': () => { restEnd += 15000; restTotal += 15; tick(); },
  finish,
  'save-active': () => saveTemplate(db.active.items, db.active.name),
  'update-tpl': b => {
    const s = db.sessions.find(x => x.id === b.dataset.id), t = db.templates.find(x => x.id === s.tplId);
    t.items = toTpl(s.items); save(); toast('Modello aggiornato'); $('#sum-dlg').close(); render();
  },
  'close-sum': () => $('#sum-dlg').close(),
  discard: () => { if (confirm('Annullare l\'allenamento? Le serie registrate andranno perse.')) { db.active = null; restEnd = 0; save(); render(); } },
  'rm-session': b => { if (confirm('Eliminare questo allenamento dallo storico?')) { db.sessions = db.sessions.filter(s => s.id !== b.dataset.id); save(); render(); } },
  'rm-custom': b => { db.custom = db.custom.filter(e => e.id !== b.dataset.id); save(); render(); },
  export: () => download(JSON.stringify(db, null, 2), 'json', 'application/json'),
  'export-csv': () => {
    const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [['data', 'allenamento', 'esercizio', 'serie', 'tipo', 'kg', 'ripetizioni', 'rpe', 'sensore']];
    for (const s of db.sessions) for (const it of s.items) it.sets.forEach((x, j) =>
      rows.push([new Date(s.end).toISOString(), s.name, exById(it.ex).name, j + 1, x.type || 'normale', x.kg, x.reps, x.rpe, x.auto ? 'si' : 'no']));
    download(rows.map(r => r.map(q).join(',')).join('\n'), 'csv', 'text/csv');
  },
  reset: () => { if (confirm('Cancellare tutti i dati? Non si può annullare.')) { db = structuredClone(DEFAULTS); draft = null; save(); render(); } },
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
    db.settings[t.dataset.setting] = t.type === 'number' || t.type === 'range' ? +t.value : t.value;
    save();
  } else if (t.dataset.field) {
    db.active.items[+t.dataset.i].sets[+t.dataset.j][t.dataset.field] = t.value === '' ? '' : +t.value;
    save();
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
addEventListener('hashchange', () => (document.startViewTransition && !reduced ? document.startViewTransition(render) : render()));
render();

if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js');
