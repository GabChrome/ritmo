import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../worker/index.js';

// Minimal D1 stand-in on node:sqlite so the real Worker code and schema run unchanged.
function d1() {
  const sql = new DatabaseSync(':memory:');
  sql.exec(readFileSync(new URL('../worker/schema.sql', import.meta.url), 'utf8'));
  const stmt = (q, args = []) => ({
    bind: (...a) => stmt(q, a),
    first: async () => sql.prepare(q).get(...args) ?? null,
    all: async () => ({ results: sql.prepare(q).all(...args) }),
    run: async () => { sql.prepare(q).run(...args); return { success: true }; },
  });
  return { prepare: q => stmt(q), batch: async list => { sql.exec('BEGIN'); try { for (const s of list) await s.run(); sql.exec('COMMIT'); } catch (e) { sql.exec('ROLLBACK'); throw e; } } };
}

const env = { DB: d1(), SETUP_KEY: 'setup-secret' };
const call = async (path, { method = 'GET', body, token } = {}) => {
  const res = await worker.fetch(new Request('https://x.test' + path, { method, headers: { Origin: 'https://gabchrome.github.io', ...(token && { Authorization: `Bearer ${token}` }), ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) }), env);
  return { status: res.status, json: await res.json(), cors: res.headers.get('Access-Control-Allow-Origin') };
};

test('first account needs the setup code and becomes admin; then only invites work', async () => {
  const bad = await call('/api/register', { method: 'POST', body: { code: 'nope', email: 'a@b.it', name: 'Admin', password: '12345678' } });
  assert.equal(bad.status, 403);
  const admin = await call('/api/register', { method: 'POST', body: { code: 'setup-secret', email: 'A@b.it', name: 'Admin', password: '12345678' } });
  assert.equal(admin.status, 200);
  assert.equal(admin.json.user.admin, true);
  assert.equal(admin.cors, 'https://gabchrome.github.io');
  env.admin = admin.json.token;
  const again = await call('/api/register', { method: 'POST', body: { code: 'setup-secret', email: 'c@d.it', name: 'X', password: '12345678' } });
  assert.equal(again.status, 403);                       // setup code is dead once a user exists
});

test('invites are single-use, admin-only and revocable', async () => {
  assert.equal((await call('/api/invites', { method: 'POST', body: {} })).status, 401);
  const { json: { code } } = await call('/api/invites', { method: 'POST', body: { label: 'Marco' }, token: env.admin });
  const reg = await call('/api/register', { method: 'POST', body: { code, email: 'm@x.it', name: 'Marco', password: 'password1' } });
  assert.equal(reg.status, 200);
  assert.equal(reg.json.user.admin, false);
  env.marco = reg.json.token;
  assert.equal((await call('/api/register', { method: 'POST', body: { code, email: 'n@x.it', name: 'N', password: 'password1' } })).status, 403);
  assert.equal((await call('/api/invites', { token: env.marco })).status, 403);
  const { json: { invites } } = await call('/api/invites', { token: env.admin });
  assert.equal(invites[0].used, true);
  const second = (await call('/api/invites', { method: 'POST', body: {}, token: env.admin })).json.code;
  const list = (await call('/api/invites', { token: env.admin })).json.invites;
  await call(`/api/invites/${list.find(i => !i.used).id}`, { method: 'DELETE', token: env.admin });
  assert.equal((await call('/api/register', { method: 'POST', body: { code: second, email: 'q@x.it', name: 'Q', password: 'password1' } })).status, 403);
});

test('login, wrong password lockout, password reset', async () => {
  assert.equal((await call('/api/login', { method: 'POST', body: { email: 'm@x.it', password: 'password1' } })).status, 200);
  for (let i = 0; i < 5; i++) assert.equal((await call('/api/login', { method: 'POST', body: { email: 'm@x.it', password: 'wrong' } })).status, 401);
  assert.equal((await call('/api/login', { method: 'POST', body: { email: 'm@x.it', password: 'password1' } })).status, 429);
  const r = await call('/api/reset', { method: 'POST', body: { email: 'm@x.it', password: 'newpassword' }, token: env.admin });
  assert.equal(r.status, 200);
  assert.equal((await call('/api/me', { token: env.marco })).status, 401);   // reset revokes sessions
});

test('every user only sees their own data; newer writes win', async () => {
  const put = (token, workouts = [], kv = []) => call('/api/data', { method: 'PUT', token, body: { workouts, kv } });
  const w = (id, updated, deleted = 0) => ({ id, ended: updated, data: JSON.stringify({ id }), updated, deleted });
  await put(env.admin, [w('a', 1), w('b', 2)], [{ k: 'templates', data: '[1]', updated: 5 }]);
  await put(env.admin, [w('a', 9, 1)], [{ k: 'templates', data: '[old]', updated: 3 }]);
  const mine = (await call('/api/data', { token: env.admin })).json;
  assert.deepEqual(mine.workouts.map(x => [x.id, x.deleted]).sort(), [['a', 1], ['b', 0]]);
  assert.equal(mine.kv[0].data, '[1]');                  // stale write ignored
  await env.DB.prepare('DELETE FROM fails').run();       // lift the lockout from the previous test
  const { json: { token } } = await call('/api/login', { method: 'POST', body: { email: 'm@x.it', password: 'newpassword' } });
  const theirs = (await call('/api/data', { token })).json;
  assert.deepEqual([theirs.workouts.length, theirs.kv.length], [0, 0]);
});
