// Cloud sync with the Ritmo Worker: API client plus pure merge helpers (no DOM, no storage).
export const API = 'https://ritmo-api.gabrielefornabaio.workers.dev';

export async function api(path, { method = 'GET', body, token } = {}) {
  let res;
  try {
    res = await fetch(API + path, { method, headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) });
  } catch { throw Object.assign(new Error('Connessione assente'), { offline: true }); }
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(j.error || `Errore ${res.status}`), { status: res.status });
  return j;
}

// Workouts: union by id; a deletion (local tombstone or server flag) wins over an existing copy.
// rows: [{ id, data, updated, deleted }], tomb: [{ id, at }]. Returns the merged list and what to push.
export function mergeSessions(local, rows, tomb) {
  const gone = new Set([...tomb.map(t => t.id), ...rows.filter(r => r.deleted).map(r => r.id)]);
  const byId = new Map(local.filter(s => !gone.has(s.id)).map(s => [s.id, s]));
  for (const r of rows) if (!r.deleted && !gone.has(r.id) && !byId.has(r.id)) byId.set(r.id, JSON.parse(r.data));
  const known = new Set(rows.map(r => r.id));
  const confirmed = new Set(rows.filter(r => r.deleted).map(r => r.id));
  const push = [
    ...local.filter(s => !known.has(s.id) && !gone.has(s.id)).map(s => ({ id: s.id, ended: s.end, data: JSON.stringify(s), updated: s.end, deleted: 0 })),
    ...tomb.filter(t => !confirmed.has(t.id)).map(t => ({ id: t.id, ended: 0, data: '{}', updated: t.at, deleted: 1 })),
  ];
  return { sessions: [...byId.values()].sort((a, b) => a.end - b.end), push };
}

// Templates/custom exercises/settings: whole-value, last writer wins.
// cur/snap: { key: json } (now / at last sync), at: { key: ms } last known edit time, rows: [{ k, data, updated }].
// A key never synced on this device takes the server copy when one exists, so a fresh device can't overwrite it.
export function mergeKv(cur, snap, at, rows, now = Date.now()) {
  const srv = Object.fromEntries(rows.map(r => [r.k, r])), apply = {}, push = [], nat = { ...at }, nsnap = { ...snap };
  const take = k => { apply[k] = srv[k].data; nat[k] = srv[k].updated; nsnap[k] = srv[k].data; };
  const send = k => { nat[k] = now; nsnap[k] = cur[k]; push.push({ k, data: cur[k], updated: now }); };
  for (const k of Object.keys(cur)) {
    if (!(k in snap)) srv[k] ? take(k) : send(k);
    else if (cur[k] !== snap[k]) send(k);
    else if (srv[k] && srv[k].updated > (at[k] || 0) && srv[k].data !== cur[k]) take(k);
  }
  return { apply, push, at: nat, snap: nsnap };
}
