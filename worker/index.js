// Ritmo API: accounts by invite link, per-user data in D1. Every data query is filtered by the token's user_id.
const ORIGINS = ['https://gabchrome.github.io', 'http://localhost:5173', 'http://127.0.0.1:5173'];
const DAY = 864e5;
const enc = new TextEncoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const rand = n => hex(crypto.getRandomValues(new Uint8Array(n)));
const sha = async s => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
async function pbkdf2(pw, salt) {
  const key = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: 100000 }, key, 256));
}
const same = (a, b) => a.length === b.length && a.split('').reduce((d, c, i) => d | (c.charCodeAt(0) ^ b.charCodeAt(i)), 0) === 0;

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const bad = (status, msg) => { throw new HttpError(status, msg); };

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin');
    const cors = ORIGINS.includes(origin) ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE', Vary: 'Origin' } : {};
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    try {
      const out = await route(req, env, new URL(req.url).pathname);
      return Response.json(out ?? { ok: true }, { headers: cors });
    } catch (e) {
      if (!(e instanceof HttpError)) console.error(e);
      return Response.json({ error: e instanceof HttpError ? e.message : 'Errore del server' }, { status: e.status || 500, headers: cors });
    }
  },
};

async function body(req) { try { return await req.json(); } catch { return bad(400, 'Richiesta non valida'); } }

async function auth(req, env) {
  const t = (req.headers.get('Authorization') || '').replace(/^Bearer /, '');
  if (!t) bad(401, 'Accesso richiesto');
  const row = await env.DB.prepare('SELECT u.id, u.email, u.name, u.admin FROM tokens t JOIN users u ON u.id = t.user_id WHERE t.hash = ? AND t.expires > ?').bind(await sha(t), Date.now()).first();
  return row || bad(401, 'Sessione scaduta: accedi di nuovo');
}

async function newToken(env, userId) {
  const t = rand(32);
  await env.DB.prepare('INSERT INTO tokens (hash, user_id, expires) VALUES (?, ?, ?)').bind(await sha(t), userId, Date.now() + 30 * DAY).run();
  return t;
}

async function route(req, env, path) {
  const m = req.method;
  if (path === '/api/register' && m === 'POST') {
    const { code, email, name, password } = await body(req);
    const mail = String(email || '').trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(mail)) bad(400, 'Email non valida');
    if (String(password || '').length < 8) bad(400, 'La password deve avere almeno 8 caratteri');
    if (!String(name || '').trim()) bad(400, 'Inserisci un nome');
    const first = !(await env.DB.prepare('SELECT 1 FROM users LIMIT 1').first());
    const ch = await sha(String(code || ''));
    if (first) { if (!env.SETUP_KEY || !same(String(code || ''), env.SETUP_KEY)) bad(403, 'Codice di invito non valido'); }
    else {
      const inv = await env.DB.prepare('SELECT 1 FROM invites WHERE hash = ? AND used_by IS NULL AND expires > ?').bind(ch, Date.now()).first();
      if (!inv) bad(403, 'Invito non valido, scaduto o già usato');
    }
    if (await env.DB.prepare('SELECT 1 FROM users WHERE email = ?').bind(mail).first()) bad(409, 'Email già registrata');
    const id = rand(8), salt = rand(16);
    const stmts = [env.DB.prepare('INSERT INTO users (id, email, name, salt, hash, admin, created) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, mail, String(name).trim().slice(0, 40), salt, await pbkdf2(password, salt), first ? 1 : 0, Date.now())];
    if (!first) stmts.push(env.DB.prepare('UPDATE invites SET used_by = ? WHERE hash = ? AND used_by IS NULL').bind(id, ch));
    await env.DB.batch(stmts);
    return { token: await newToken(env, id), user: { email: mail, name: String(name).trim(), admin: first } };
  }
  if (path === '/api/login' && m === 'POST') {
    const { email, password } = await body(req);
    const mail = String(email || '').trim().toLowerCase(), key = `${mail}|${req.headers.get('CF-Connecting-IP')}`;
    const f = await env.DB.prepare('SELECT n, since FROM fails WHERE k = ?').bind(key).first();
    if (f && f.n >= 5 && Date.now() - f.since < 15 * 6e4) bad(429, 'Troppi tentativi: riprova tra 15 minuti');
    const u = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(mail).first();
    const ok = u && same(await pbkdf2(String(password || ''), u.salt), u.hash);
    if (!ok) {
      const fresh = !f || Date.now() - f.since >= 15 * 6e4;
      await env.DB.prepare('INSERT INTO fails (k, n, since) VALUES (?, 1, ?) ON CONFLICT(k) DO UPDATE SET n = ?, since = ?').bind(key, Date.now(), fresh ? 1 : f.n + 1, fresh ? Date.now() : f.since).run();
      bad(401, 'Email o password errate');
    }
    await env.DB.prepare('DELETE FROM fails WHERE k = ?').bind(key).run();
    return { token: await newToken(env, u.id), user: { email: u.email, name: u.name, admin: !!u.admin } };
  }
  const user = await auth(req, env);
  if (path === '/api/me') return { user: { email: user.email, name: user.name, admin: !!user.admin } };
  if (path === '/api/logout' && m === 'POST') {
    await env.DB.prepare('DELETE FROM tokens WHERE hash = ?').bind(await sha(req.headers.get('Authorization').slice(7))).run();
    return;
  }
  if (path === '/api/data' && m === 'GET') {
    const w = await env.DB.prepare('SELECT id, data, updated, deleted FROM workouts WHERE user_id = ?').bind(user.id).all();
    const k = await env.DB.prepare('SELECT k, data, updated FROM kv WHERE user_id = ?').bind(user.id).all();
    return { workouts: w.results, kv: k.results };
  }
  if (path === '/api/data' && m === 'PUT') {
    const { workouts = [], kv = [] } = await body(req);
    if (workouts.length > 2000 || kv.length > 20) bad(413, 'Troppi dati in una volta');
    const st = [];
    for (const w of workouts) st.push(env.DB.prepare('INSERT INTO workouts (user_id, id, ended, data, updated, deleted) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(user_id, id) DO UPDATE SET data = excluded.data, ended = excluded.ended, updated = excluded.updated, deleted = excluded.deleted WHERE excluded.updated > workouts.updated').bind(user.id, String(w.id), +w.ended || 0, String(w.data), +w.updated || 0, w.deleted ? 1 : 0));
    for (const e of kv) st.push(env.DB.prepare('INSERT INTO kv (user_id, k, data, updated) VALUES (?, ?, ?, ?) ON CONFLICT(user_id, k) DO UPDATE SET data = excluded.data, updated = excluded.updated WHERE excluded.updated > kv.updated').bind(user.id, String(e.k), String(e.data), +e.updated || 0));
    if (st.length) await env.DB.batch(st);
    return;
  }
  // admin only
  if (!user.admin) bad(403, 'Solo l\'amministratore');
  if (path === '/api/invites' && m === 'GET') return { invites: (await env.DB.prepare('SELECT hash, label, created, expires, used_by FROM invites ORDER BY created DESC').all()).results.map(i => ({ id: i.hash.slice(0, 12), label: i.label, created: i.created, expires: i.expires, used: !!i.used_by })) };
  if (path === '/api/invites' && m === 'POST') {
    const { label } = await body(req), code = rand(16);
    await env.DB.prepare('INSERT INTO invites (hash, label, created, expires) VALUES (?, ?, ?, ?)').bind(await sha(code), String(label || '').slice(0, 40), Date.now(), Date.now() + 7 * DAY).run();
    return { code };
  }
  if (path.startsWith('/api/invites/') && m === 'DELETE') {
    await env.DB.prepare('DELETE FROM invites WHERE hash LIKE ? AND used_by IS NULL').bind(path.split('/').pop() + '%').run();
    return;
  }
  if (path === '/api/users' && m === 'GET') return { users: (await env.DB.prepare('SELECT email, name, admin, created FROM users ORDER BY created').all()).results };
  if (path === '/api/reset' && m === 'POST') {
    const { email, password } = await body(req);
    if (String(password || '').length < 8) bad(400, 'La password deve avere almeno 8 caratteri');
    const u = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(String(email || '').trim().toLowerCase()).first();
    if (!u) bad(404, 'Utente non trovato');
    const salt = rand(16);
    await env.DB.batch([env.DB.prepare('UPDATE users SET salt = ?, hash = ? WHERE id = ?').bind(salt, await pbkdf2(password, salt), u.id), env.DB.prepare('DELETE FROM tokens WHERE user_id = ?').bind(u.id)]);
    return;
  }
  bad(404, 'Non trovato');
}
