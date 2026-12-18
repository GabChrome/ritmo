import { createRepCounter } from './reps.js';
import { EXERCISES, MUSCLES, EQUIPMENT } from './data.js';

const KEY = 'ritmo.v1';
const DEFAULTS = {
  settings: { goal: 'ipertrofia', minutes: 45, equipment: [...EQUIPMENT], rest: 90, sensitivity: 1.2 },
  templates: [], sessions: [], active: null, custom: [],
};
const SCHEME = { forza: { sets: 5, reps: 5 }, ipertrofia: { sets: 4, reps: 10 }, resistenza: { sets: 3, reps: 15 } };

let db = load();
let draft = null;      // generated workout preview
let progEx = null;     // exercise shown in the progress chart
let sensorIdx = -1, counter = null, onMotion = null;
let restEnd = 0, audio = null;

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
const exById = id => allEx().find(e => e.id === id) || { id, name: id, eq: '', muscles: [] };
const fmtDate = t => new Date(t).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const volume = s => s.items.reduce((v, it) => v + it.sets.reduce((a, x) => a + (+x.kg || 0) * (+x.reps || 0), 0), 0);
const e1rm = s => (+s.kg || 0) * (1 + (+s.reps || 0) / 30); // Epley
const route = () => location.hash.slice(1) || 'oggi';

/* ---------- logic ---------- */

// % recovered per muscle: each recent set adds fatigue that decays with ~24h time constant.
function recovery(now = Date.now()) {
  const fat = Object.fromEntries(MUSCLES.map(m => [m, 0]));
  for (const s of db.sessions) {
    const h = (now - s.end) / 36e5;
    if (h > 120) continue;
    const w = Math.exp(-h / 24);
    for (const it of s.items) exById(it.ex).muscles.forEach((m, i) => { if (m in fat) fat[m] += it.sets.length * w * (i ? 0.5 : 1); });
  }
  return Object.fromEntries(MUSCLES.map(m => [m, Math.max(0, Math.round(100 - fat[m] * 12))]));
}

// Progressive overload: last top weight, +increment if every set hit the target reps.
function suggestKg(exId, reps) {
  for (let i = db.sessions.length - 1; i >= 0; i--) {
    const it = db.sessions[i].items.find(x => x.ex === exId && x.sets.length);
    if (!it) continue;
    const top = Math.max(...it.sets.map(s => +s.kg || 0));
    if (!top) return '';
    return it.sets.every(s => +s.reps >= reps) ? top + (top >= 40 ? 2.5 : 1) : top;
  }
  return '';
}

function generate() {
  const { goal, minutes, equipment } = db.settings, rec = recovery();
  const n = Math.max(2, Math.round(minutes / 10));
  const focus = MUSCLES.filter(m => rec[m] >= 60).sort((a, b) => rec[b] - rec[a] || Math.random() - 0.5).slice(0, Math.ceil(n / 2) + 1);
  const pool = allEx().filter(e => equipment.includes(e.eq));
  const picked = [];
  for (let i = 0; picked.length < n && i < n * 4 && focus.length; i++) {
    const opts = pool.filter(e => e.muscles[0] === focus[i % focus.length] && !picked.includes(e));
    if (opts.length) picked.push(opts[Math.floor(Math.random() * opts.length)]);
  }
  const sc = SCHEME[goal];
  return { name: `Su misura · ${goal}`, items: picked.map(e => ({ ex: e.id, sets: sc.sets, reps: sc.reps })) };
}

function startFrom(tpl) {
  if (db.active && !confirm('C\'è già un allenamento in corso. Sostituirlo?')) return;
  db.active = {
    id: uid(), name: tpl.name, start: Date.now(),
    items: tpl.items.map(x => ({ ex: x.ex, target: { sets: x.sets, reps: x.reps, kg: suggestKg(x.ex, x.reps) }, sets: [] })),
  };
  save(); location.hash = 'allena'; render();
}

function addSet(i, reps, auto = false, kg) {
  const it = db.active.items[i];
  const prev = it.sets.at(-1);
  it.sets.push({ kg: kg ?? prev?.kg ?? it.target.kg ?? '', reps: reps ?? prev?.reps ?? it.target.reps, auto });
  save(); render(); startRest();
}

function saveTemplate(items, name) {
  name = prompt('Nome del modello', name);
  if (!name) return;
  db.templates.push({ id: uid(), name, items });
  save(); render();
}

/* ---------- rest timer & sound ---------- */

function beep() {
  try {
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = 880; o.connect(g); g.connect(audio.destination);
    g.gain.setValueAtTime(0.3, audio.currentTime); g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.6);
    o.start(); o.stop(audio.currentTime + 0.6);
  } catch { /* no audio available */ }
  navigator.vibrate?.(300);
}
function startRest() { restEnd = Date.now() + db.settings.rest * 1000; tick(); }
function tick() {
  const bar = $('#rest');
  const left = (restEnd - Date.now()) / 1000;
  bar.hidden = !restEnd;
  if (restEnd && left <= 0) { restEnd = 0; bar.hidden = true; beep(); }
  else if (restEnd) $('#rest-time').textContent = mmss(Math.ceil(left));
  const el = $('#elapsed');
  if (el && db.active) el.textContent = mmss((Date.now() - db.active.start) / 1000);
}
setInterval(tick, 250);

/* ---------- views ---------- */

const color = p => (p >= 80 ? 'var(--ok)' : p >= 50 ? 'var(--warn)' : 'var(--bad)');

function viewOggi() {
  const rec = recovery(), st = db.settings;
  return `
  <section class="card"><h2>Recupero muscolare</h2>
    ${MUSCLES.map(m => `<div class="rec-row"><span>${m}</span><div class="bar"><i style="width:${rec[m]}%;background:${color(rec[m])}"></i></div><b>${rec[m]}%</b></div>`).join('')}
  </section>
  <section class="card"><h2>Allenamento su misura</h2>
    <div class="grid2">
      <label>Obiettivo<select data-setting="goal">${Object.keys(SCHEME).map(g => `<option ${g === st.goal ? 'selected' : ''}>${g}</option>`).join('')}</select></label>
      <label>Durata (min)<input type="number" min="10" max="150" step="5" data-setting="minutes" value="${st.minutes}"></label>
    </div>
    <p class="label">Attrezzatura disponibile</p>
    <div class="chips">${EQUIPMENT.map(e => `<button class="chip ${st.equipment.includes(e) ? 'on' : ''}" data-act="eq" data-v="${e}" aria-pressed="${st.equipment.includes(e)}">${e}</button>`).join('')}</div>
    <button class="btn primary" data-act="generate">${draft ? 'Rigenera' : 'Genera allenamento'}</button>
    ${draft ? viewDraft() : ''}
  </section>
  <button class="btn" data-act="start-empty">Allenamento libero</button>`;
}

function viewDraft() {
  if (!draft.items.length) return '<p class="muted">Nessun muscolo abbastanza recuperato con l\'attrezzatura scelta.</p>';
  return `<ol class="draft">${draft.items.map(x => {
    const kg = suggestKg(x.ex, x.reps);
    return `<li><b>${esc(exById(x.ex).name)}</b><span class="muted">${x.sets}×${x.reps}${kg ? ` · ${kg} kg` : ''} · ${exById(x.ex).muscles[0]}</span></li>`;
  }).join('')}</ol>
  <div class="row"><button class="btn primary" data-act="start-draft">Inizia</button><button class="btn" data-act="save-draft">Salva come modello</button></div>`;
}

function viewAllena() {
  const a = db.active;
  if (!a) return `<section class="card empty"><p>Nessun allenamento in corso.</p>
    <button class="btn primary" data-act="start-empty">Inizia allenamento libero</button>
    <a class="btn" href="#oggi">Genera un allenamento</a></section>`;
  return `<div class="session-head"><h2>${esc(a.name)}</h2><span id="elapsed" class="pill"></span></div>
  ${a.items.map((it, i) => `<section class="card">
    <div class="ex-head"><h3>${esc(exById(it.ex).name)}</h3><button class="icon" data-act="rm-ex" data-i="${i}" aria-label="Rimuovi esercizio">✕</button></div>
    <p class="muted">Obiettivo ${it.target.sets}×${it.target.reps}${it.target.kg ? ` · ${it.target.kg} kg` : ''}</p>
    ${it.sets.length ? `<table><thead><tr><th>Serie</th><th>Kg</th><th>Rip.</th><th></th></tr></thead><tbody>
    ${it.sets.map((s, j) => `<tr><td>${j + 1}${s.auto ? ' <span class="tag">sensore</span>' : ''}</td>
      <td><input type="number" inputmode="decimal" step="0.5" min="0" aria-label="Kg serie ${j + 1}" data-field="kg" data-i="${i}" data-j="${j}" value="${esc(s.kg)}"></td>
      <td><input type="number" inputmode="numeric" min="0" aria-label="Ripetizioni serie ${j + 1}" data-field="reps" data-i="${i}" data-j="${j}" value="${esc(s.reps)}"></td>
      <td><button class="icon" data-act="rm-set" data-i="${i}" data-j="${j}" aria-label="Elimina serie ${j + 1}">✕</button></td></tr>`).join('')}
    </tbody></table>` : ''}
    <div class="row"><button class="btn" data-act="add-set" data-i="${i}">+ Serie</button><button class="btn" data-act="sensor" data-i="${i}">Conta col sensore</button></div>
  </section>`).join('')}
  <button class="btn" data-act="pick">+ Aggiungi esercizio</button>
  <div class="row"><button class="btn primary" data-act="finish">Termina e salva</button><button class="btn" data-act="save-active">Salva come modello</button></div>
  <button class="btn danger" data-act="discard">Annulla allenamento</button>`;
}

function chart(id) {
  const pts = db.sessions.map(s => {
    const it = s.items.find(x => x.ex === id);
    return it && it.sets.length ? { t: s.end, v: Math.max(...it.sets.map(e1rm)) } : null;
  }).filter(Boolean);
  if (!pts.length) return '';
  const best = Math.max(...pts.map(p => p.v));
  if (pts.length < 2) return `<p>Massimale stimato: <b>${best.toFixed(1)} kg</b></p>`;
  const lo = Math.min(...pts.map(p => p.v)), span = best - lo || 1;
  const xy = pts.map((p, i) => `${(i / (pts.length - 1)) * 300},${110 - ((p.v - lo) / span) * 100}`).join(' ');
  return `<p>Massimale stimato: <b>${pts.at(-1).v.toFixed(1)} kg</b> · record ${best.toFixed(1)} kg</p>
    <svg viewBox="-5 0 310 120" class="chart" role="img" aria-label="Andamento del massimale stimato"><polyline points="${xy}"/></svg>`;
}

function viewStorico() {
  const used = [...new Set(db.sessions.flatMap(s => s.items.filter(i => i.sets.length).map(i => i.ex)))];
  if (!used.includes(progEx)) progEx = used[0];
  return `<section class="card"><h2>Progressi</h2>
    ${used.length ? `<select data-act-change="prog" aria-label="Esercizio">${used.map(id => `<option value="${esc(id)}" ${id === progEx ? 'selected' : ''}>${esc(exById(id).name)}</option>`).join('')}</select>${chart(progEx)}`
      : '<p class="muted">Completa un allenamento per vedere i progressi.</p>'}
  </section>
  ${[...db.sessions].reverse().map(s => `<section class="card">
    <div class="ex-head"><h3>${esc(s.name)}</h3><button class="icon" data-act="rm-session" data-id="${s.id}" aria-label="Elimina allenamento">✕</button></div>
    <p class="muted">${fmtDate(s.end)} · ${Math.round((s.end - s.start) / 60000)} min · ${Math.round(volume(s))} kg di volume</p>
    <ul class="plain">${s.items.filter(it => it.sets.length).map(it => `<li><b>${esc(exById(it.ex).name)}</b> ${it.sets.map(x => `${esc(x.reps)}×${esc(x.kg || 0)}`).join(' · ')}</li>`).join('')}</ul>
  </section>`).join('')}`;
}

function exList(q = '', m = '') {
  q = q.toLowerCase();
  return allEx().filter(e => e.name.toLowerCase().includes(q) && (!m || e.muscles.includes(m)));
}

function viewEsercizi() {
  return `<section class="card"><h2>Libreria esercizi</h2>
    <div class="grid2"><input type="search" id="lib-q" placeholder="Cerca…" aria-label="Cerca esercizio">
    <select id="lib-m" aria-label="Muscolo"><option value="">Tutti i muscoli</option>${MUSCLES.map(m => `<option>${m}</option>`).join('')}</select></div>
    <ul class="plain" id="lib-list">${libItems()}</ul>
  </section>
  <section class="card"><h2>Nuovo esercizio</h2>
    <form id="custom-form" class="grid2">
      <input name="name" required placeholder="Nome" aria-label="Nome esercizio">
      <select name="muscle" aria-label="Muscolo principale">${MUSCLES.map(m => `<option>${m}</option>`).join('')}</select>
      <select name="eq" aria-label="Attrezzatura">${EQUIPMENT.map(e => `<option>${e}</option>`).join('')}</select>
      <button class="btn primary">Aggiungi</button>
    </form>
  </section>`;
}
const libItems = (q, m) => exList(q, m).map(e => `<li class="lib"><span><b>${esc(e.name)}</b><span class="muted">${esc(e.eq)} · ${e.muscles.map(esc).join(', ')}</span></span>${e.custom ? `<button class="icon" data-act="rm-custom" data-id="${e.id}" aria-label="Elimina ${esc(e.name)}">✕</button>` : ''}</li>`).join('');

function viewAltro() {
  const st = db.settings;
  return `<section class="card"><h2>Modelli</h2>
    ${db.templates.length ? db.templates.map(t => `<div class="tpl"><span><b>${esc(t.name)}</b><span class="muted">${t.items.map(x => esc(exById(x.ex).name)).join(', ')}</span></span>
      <div class="row"><button class="btn primary" data-act="start-tpl" data-id="${t.id}">Inizia</button><button class="icon" data-act="rm-tpl" data-id="${t.id}" aria-label="Elimina modello">✕</button></div></div>`).join('')
      : '<p class="muted">Salva un allenamento generato o in corso come modello.</p>'}
  </section>
  <section class="card"><h2>Impostazioni</h2>
    <label>Recupero tra le serie (secondi)<input type="number" min="0" step="5" data-setting="rest" value="${st.rest}"></label>
    <label>Sensibilità del sensore: <output id="sens-out">${st.sensitivity}</output>
      <input type="range" min="0.5" max="3" step="0.1" data-setting="sensitivity" value="${st.sensitivity}"></label>
    <p class="muted">Più bassa conta movimenti più lenti o piccoli; più alta evita falsi conteggi.</p>
  </section>
  <section class="card"><h2>Dati</h2>
    <p class="muted">I dati restano su questo dispositivo. Esporta e importa il file per spostarli tra iPhone e PC.</p>
    <div class="row"><button class="btn" data-act="export">Esporta</button>
    <label class="btn">Importa<input type="file" accept="application/json" id="import" hidden></label></div>
    <button class="btn danger" data-act="reset">Cancella tutti i dati</button>
  </section>`;
}

const VIEWS = { oggi: viewOggi, allena: viewAllena, storico: viewStorico, esercizi: viewEsercizi, altro: viewAltro };

function render() {
  const r = VIEWS[route()] ? route() : 'oggi';
  $('#main').innerHTML = VIEWS[r]();
  document.querySelectorAll('nav a').forEach(a => a.setAttribute('aria-current', a.getAttribute('href') === '#' + r ? 'page' : 'false'));
  $('#nav-dot').hidden = !db.active;
  tick();
}

/* ---------- pickers & dialogs ---------- */

function renderPicker() {
  $('#pick-list').innerHTML = exList($('#pick-q').value, $('#pick-m').value)
    .map(e => `<li><button class="pick" data-act="pick-ex" data-id="${e.id}"><b>${esc(e.name)}</b><span class="muted">${esc(e.eq)} · ${e.muscles[0]}</span></button></li>`).join('');
}

const sensorMsg = t => { $('#sensor-msg').textContent = t; };

async function sensorStart() {
  if (onMotion) return;
  if (typeof DeviceMotionEvent === 'undefined') return sensorMsg('Sensore di movimento non disponibile su questo dispositivo.');
  if (typeof DeviceMotionEvent.requestPermission === 'function') {
    const p = await DeviceMotionEvent.requestPermission().catch(() => 'denied');
    if (p !== 'granted') return sensorMsg('Permesso negato. Su iPhone consentilo da Impostazioni › Safari › Movimento e orientamento.');
  }
  counter = createRepCounter({ threshold: db.settings.sensitivity });
  let got = false;
  onMotion = e => {
    const a = e.accelerationIncludingGravity;
    if (!a || a.x == null) return;
    got = true;
    $('#sensor-count').textContent = counter.push(a.x, a.y, a.z, e.timeStamp / 1000);
  };
  addEventListener('devicemotion', onMotion);
  sensorMsg('Conteggio in corso: esegui le ripetizioni tenendo il telefono in mano o sul braccio.');
  $('#sensor-start').hidden = true;
  setTimeout(() => { if (onMotion && !got) sensorMsg('Nessun dato dal sensore. Sul PC non c\'è: usa l\'iPhone.'); }, 1500);
}

function sensorStop() {
  if (onMotion) removeEventListener('devicemotion', onMotion);
  onMotion = null;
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
  'add-set': b => addSet(+b.dataset.i),
  'rm-set': b => { db.active.items[+b.dataset.i].sets.splice(+b.dataset.j, 1); save(); render(); },
  'rm-ex': b => { if (confirm('Rimuovere l\'esercizio?')) { db.active.items.splice(+b.dataset.i, 1); save(); render(); } },
  pick: () => { $('#pick-q').value = ''; renderPicker(); $('#pick-dlg').showModal(); },
  'pick-ex': b => {
    if (!db.active) startFrom({ name: 'Allenamento libero', items: [] });
    const reps = SCHEME[db.settings.goal].reps;
    db.active.items.push({ ex: b.dataset.id, target: { sets: SCHEME[db.settings.goal].sets, reps, kg: suggestKg(b.dataset.id, reps) }, sets: [] });
    save(); $('#pick-dlg').close(); render();
  },
  sensor: b => {
    sensorIdx = +b.dataset.i;
    const it = db.active.items[sensorIdx];
    $('#sensor-title').textContent = exById(it.ex).name;
    $('#sensor-count').textContent = '0';
    $('#sensor-kg').value = it.sets.at(-1)?.kg ?? it.target.kg ?? '';
    $('#sensor-start').hidden = false;
    sensorMsg('Premi Avvia, poi esegui la serie.');
    $('#sensor-dlg').showModal();
  },
  'sensor-start': sensorStart,
  'sensor-save': () => {
    const n = counter?.count || 0;
    sensorStop(); $('#sensor-dlg').close();
    if (n > 0) addSet(sensorIdx, n, true, $('#sensor-kg').value);
  },
  'sensor-cancel': () => { sensorStop(); $('#sensor-dlg').close(); },
  'rest-skip': () => { restEnd = 0; tick(); },
  'rest-add': () => { restEnd += 15000; tick(); },
  finish: () => {
    const a = db.active;
    a.items = a.items.filter(it => it.sets.length);
    if (!a.items.length) { alert('Nessuna serie registrata: niente da salvare.'); return; }
    db.sessions.push({ ...a, end: Date.now() });
    db.active = null; restEnd = 0; save(); location.hash = 'storico'; render();
  },
  'save-active': () => saveTemplate(db.active.items.map(it => ({ ex: it.ex, sets: it.sets.length || it.target.sets, reps: it.target.reps })), db.active.name),
  discard: () => { if (confirm('Annullare l\'allenamento? Le serie registrate andranno perse.')) { db.active = null; restEnd = 0; save(); render(); } },
  'rm-session': b => { if (confirm('Eliminare questo allenamento dallo storico?')) { db.sessions = db.sessions.filter(s => s.id !== b.dataset.id); save(); render(); } },
  'rm-custom': b => { db.custom = db.custom.filter(e => e.id !== b.dataset.id); save(); render(); },
  export: () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' }));
    a.download = `ritmo-${new Date().toISOString().slice(0, 10)}.json`;
    a.click(); URL.revokeObjectURL(a.href);
  },
  reset: () => { if (confirm('Cancellare tutti i dati? Non si può annullare.')) { db = structuredClone(DEFAULTS); draft = null; save(); render(); } },
};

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
      db = load(txt); save(); render();
    }).catch(() => alert('File non valido.'));
  }
});

document.addEventListener('input', e => {
  if (e.target.id === 'lib-q' || e.target.id === 'lib-m') $('#lib-list').innerHTML = libItems($('#lib-q').value, $('#lib-m').value);
  if (e.target.id === 'pick-q' || e.target.id === 'pick-m') renderPicker();
  if (e.target.dataset.setting === 'sensitivity') $('#sens-out').textContent = e.target.value;
});

document.addEventListener('submit', e => {
  if (e.target.id !== 'custom-form') return;
  e.preventDefault();
  const f = new FormData(e.target);
  const name = f.get('name').trim();
  if (!name) return;
  db.custom.push({ id: 'c-' + uid(), name, eq: f.get('eq'), muscles: [f.get('muscle')], custom: true });
  save(); render();
});

$('#sensor-dlg').addEventListener('close', sensorStop);
$('#pick-m').innerHTML = `<option value="">Tutti</option>${MUSCLES.map(m => `<option>${m}</option>`).join('')}`;
addEventListener('hashchange', render);
render();

if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js');
