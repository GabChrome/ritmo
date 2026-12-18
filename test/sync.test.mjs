import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeSessions, mergeKv } from '../sync.js';

const s = (id, end) => ({ id, end, items: [] });
const row = (x, deleted = 0) => ({ id: x.id, data: JSON.stringify(x), updated: x.end, deleted });

test('sessions merge by id, push only what the server lacks', () => {
  const a = s('a', 1), b = s('b', 2), c = s('c', 3);
  const m = mergeSessions([a, c], [row(a), row(b)], []);
  assert.deepEqual(m.sessions.map(x => x.id), ['a', 'b', 'c']);
  assert.deepEqual(m.push.map(p => p.id), ['c']);
});

test('deletions win in both directions and are pushed until confirmed', () => {
  const a = s('a', 1), b = s('b', 2);
  const local = mergeSessions([a, b], [row(a), row(b)], [{ id: 'a', at: 9 }]);
  assert.deepEqual(local.sessions.map(x => x.id), ['b']);
  assert.deepEqual(local.push.map(p => [p.id, p.deleted]), [['a', 1]]);
  const remote = mergeSessions([a, b], [row(a, 1), row(b)], []);
  assert.deepEqual(remote.sessions.map(x => x.id), ['b']);
  assert.equal(remote.push.length, 0);
  assert.equal(mergeSessions([], [row(a, 1)], [{ id: 'a', at: 9 }]).push.length, 0);
});

test('kv: new device takes the server copy, local edit wins, newer server value is applied', () => {
  const rows = [{ k: 'templates', data: '[1]', updated: 50 }];
  const fresh = mergeKv({ templates: '[]', custom: '[]' }, {}, {}, rows, 100);
  assert.deepEqual(fresh.apply, { templates: '[1]' });
  assert.deepEqual(fresh.push.map(p => p.k), ['custom']);
  const edited = mergeKv({ templates: '[2]' }, { templates: '[1]' }, { templates: 50 }, rows, 100);
  assert.deepEqual(edited.push, [{ k: 'templates', data: '[2]', updated: 100 }]);
  const newer = mergeKv({ templates: '[1]' }, { templates: '[1]' }, { templates: 50 }, [{ k: 'templates', data: '[3]', updated: 80 }], 100);
  assert.deepEqual(newer.apply, { templates: '[3]' });
  assert.equal(newer.at.templates, 80);
});
