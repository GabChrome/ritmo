import { test } from 'node:test';
import assert from 'node:assert/strict';
import { streak, prs, volume, weekStart, recovery } from '../stats.js';

const DAY = 864e5;
const now = new Date(2026, 11, 18, 12).getTime(); // Friday
const sess = (end, items = []) => ({ end, items });

test('streak counts consecutive weeks meeting the goal', () => {
  const mon = weekStart(now);
  const s = [mon - 6 * DAY, mon - 5 * DAY, mon - 13 * DAY, mon - 12 * DAY, mon - 27 * DAY, mon - 26 * DAY].map(t => sess(t));
  assert.equal(streak(s, 2, now), 2);                     // current week not reached yet: doesn't break
  assert.equal(streak([...s, sess(mon + DAY), sess(mon + 2 * DAY)], 2, now), 3);
  assert.equal(streak([], 1, now), 0);
});

test('records ignore warm-ups and first attempts', () => {
  const a = sess(1, [{ ex: 'squat', sets: [{ kg: 100, reps: 5 }] }]);
  const b = sess(2, [{ ex: 'squat', sets: [{ kg: 120, reps: 1, type: 'riscaldamento' }, { kg: 100, reps: 8 }] },
                     { ex: 'panca', sets: [{ kg: 80, reps: 5 }] }]);
  assert.deepEqual(prs([], a), []);
  assert.deepEqual(prs([a], b).map(p => p.kind), ['1RM stimato']);
  assert.equal(volume(b), 800 + 400);
});

test('recovery drops after training and returns', () => {
  const s = [sess(now, [{ ex: 'x', sets: [{}, {}, {}, {}] }])];
  const lookup = () => ({ muscles: ['petto', 'tricipiti'] });
  assert.deepEqual(recovery(s, lookup, ['petto', 'tricipiti'], now), { petto: 52, tricipiti: 76 });
  assert.equal(recovery(s, lookup, ['petto'], now + 6 * DAY).petto, 100);
});
