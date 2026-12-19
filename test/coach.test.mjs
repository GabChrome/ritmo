import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLoads, fitLoad, nextLoad, advise, overview, bests, isRecord } from '../coach.js';

const DAY = 864e5, now = Date.UTC(2026, 11, 18);
const S = (ago, ex, sets) => ({ end: now - ago * DAY, items: [{ ex, sets }] });
const set = (kg, reps, extra = {}) => ({ kg, reps, ...extra });

test('parseLoads: lists, ranges and steps', () => {
  assert.deepEqual(parseLoads('2-10/2, 12.5 15'), [2, 4, 6, 8, 10, 12.5, 15]);
  assert.equal(parseLoads(''), null);
  assert.equal(fitLoad(9, [2, 4, 8, 10]), 8);
  assert.equal(nextLoad(10, [2, 4, 8, 10], 2.5), null);
  assert.equal(nextLoad(40, null, 2.5), 42.5);
});

test('advise: weighted double progression', () => {
  const up = advise([S(3, 'x', [set(40, 12), set(40, 12), set(40, 12)])], 'x', { goal: 'ipertrofia', increment: 2.5, now });
  assert.equal(up.kind, 'carico'); assert.equal(up.kg, 42.5); assert.equal(up.reps, 8);
  const own = advise([S(3, 'x', [set(10, 12), set(10, 12)])], 'x', { goal: 'ipertrofia', loads: [8, 10, 14], now });
  assert.equal(own.kg, 14); // next dumbbell you own, not 12.5
  const more = advise([S(3, 'x', [set(40, 10), set(40, 9)])], 'x', { goal: 'ipertrofia', now });
  assert.equal(more.kind, 'ripetizioni'); assert.equal(more.reps, 10); assert.equal(more.kg, 40);
});

test('advise: stall → deload, long pause → restart lighter', () => {
  const h = [S(20, 'x', [set(50, 8)]), S(14, 'x', [set(50, 8)]), S(10, 'x', [set(50, 8)]), S(4, 'x', [set(50, 8)])];
  assert.equal(advise(h, 'x', { goal: 'ipertrofia', now }).kind, 'scarico');
  const r = advise([S(40, 'x', [set(50, 8)])], 'x', { goal: 'ipertrofia', now });
  assert.equal(r.kind, 'riprendi'); assert.equal(r.kg, 45);
});

test('advise: bodyweight and holds move to the next variant', () => {
  const step = { next: 'y', n: 10, nextN: 8 };
  const v = advise([S(2, 'x', [set('', 11)])], 'x', { goal: 'ipertrofia', step, nextName: 'Y', now });
  assert.equal(v.kind, 'variante'); assert.equal(v.next, 'y');
  assert.equal(advise([S(2, 'x', [set('', 6)])], 'x', { goal: 'ipertrofia', step, now }).reps, 7);
  const hold = advise([S(2, 'h', [set('', 12)])], 'h', { mode: 'time', step: { next: 'h2', n: 10, nextN: 10 }, now });
  assert.equal(hold.kind, 'variante');
  assert.equal(advise([S(2, 'h', [set('', 6)])], 'h', { mode: 'time', now }).reps, 8);
  assert.equal(advise([S(2, 'x', [set('', 20)])], 'x', { goal: 'ipertrofia', step, canNext: false, now }).kind, 'zavorra');
});

test('records: beats previous bests only', () => {
  const b = bests([S(5, 'x', [set(40, 8), set(30, 12, { type: 'riscaldamento' })])], 'x');
  assert.ok(isRecord(set(42.5, 5), b));
  assert.ok(isRecord(set(40, 10), b));
  assert.ok(!isRecord(set(40, 8), b));
  assert.ok(!isRecord(set(50, 5), bests([], 'x')));
  assert.ok(isRecord(set('', 31), bests([S(1, 'h', [set('', 30)])], 'h'), 'time'));
});

test('overview: flags push/pull imbalance', () => {
  const ex = id => ({ p: { muscles: ['petto'] }, s: { muscles: ['schiena'] } }[id]);
  const sessions = [1, 3, 5, 8, 10].map(d => ({ end: now - d * DAY, items: [{ ex: 'p', sets: Array(4).fill(set(40, 10)) }] }));
  sessions.push({ end: now - 2 * DAY, items: [{ ex: 's', sets: [set(40, 10)] }] });
  assert.ok(overview(sessions, ex, { now }).some(x => x.text.startsWith('Spingi molto')));
});

import { restFor } from '../coach.js';
import { EXERCISES as EX2 } from '../data.js';
test('rest scales with muscle size and skill', () => {
  const r = id => restFor(EX2.find(e => e.id === id));
  assert.ok(r('panca-piana') >= 150 && r('panca-piana') <= 180);
  assert.ok(r('curl-man') >= 90 && r('curl-man') <= 120 || r('curl-man') === 90);
  assert.ok(r('crunch') <= 90);
  assert.equal(r('corsa'), 0);
  assert.ok(r('full-fl') >= r('panca-piana'));
});
