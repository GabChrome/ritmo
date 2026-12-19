import { test } from 'node:test';
import assert from 'node:assert/strict';
import { streak, prs, volume, weekStart, recovery, recoveryInfo, groupLoad } from '../stats.js';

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
  assert.deepEqual(recovery(s, lookup, ['petto', 'tricipiti'], now), { petto: 53, tricipiti: 77 });
  assert.equal(recovery(s, lookup, ['petto'], now + 6 * DAY).petto, 100);
});

test('recovery depends on effort and muscle size', () => {
  const lookup = id => ({ muscles: id === 'a' ? ['petto'] : ['bicipiti'] });
  const heavy = (ex, rpe) => sess(now, [{ ex, sets: [{ kg: 100, reps: 5, rpe }, { kg: 100, reps: 5, rpe }] }]);
  const light = sess(now - 10 * DAY, [{ ex: 'a', sets: [{ kg: 100, reps: 5 }] }]);
  const hard = recovery([light, heavy('a', 10)], lookup, ['petto'], now).petto;
  const easy = recovery([light, sess(now, [{ ex: 'a', sets: [{ kg: 40, reps: 5, rpe: 5 }, { kg: 40, reps: 5, rpe: 5 }] }])], lookup, ['petto'], now).petto;
  assert.ok(hard < easy);                                       // harder sets leave you more tired
  const info = recoveryInfo([heavy('a'), heavy('b')], lookup, ['petto', 'bicipiti'], now + DAY);
  assert.ok(info.petto.readyH > info.bicipiti.readyH);          // chest takes longer than biceps
  assert.equal(info.petto.last, now);
  assert.equal(recoveryInfo([], lookup, ['petto'], now).petto.readyH, 0);
});

test('groupLoad counts secondary muscles at half', () => {
  const lookup = () => ({ muscles: ['petto', 'tricipiti'] });
  const g = groupLoad([sess(now, [{ ex: 'x', sets: [{}, {}, { type: 'riscaldamento' }] }])], lookup);
  assert.deepEqual([g[0].sets, g[3].sets], [2, 1]);
  assert.equal(groupLoad([sess(now - 9 * DAY, [{ ex: 'x', sets: [{}] }])], lookup, now - 7 * DAY)[0].sets, 0);
});

import { exerciseHistory, trend } from '../stats.js';
test('exerciseHistory: one point per session with top set', () => {
  const S = (t, sets) => ({ end: t, items: [{ ex: 'a', sets }] });
  const h = exerciseHistory([S(2, [{ kg: 22, reps: 8 }, { kg: 20, reps: 12 }]), S(1, [{ kg: 20, reps: 10 }, { kg: 20, reps: 5, type: 'riscaldamento' }])], 'a');
  assert.equal(h.length, 2);
  assert.deepEqual([h[0].kg, h[0].reps, h[1].kg, h[1].reps, h[1].maxReps], [20, 10, 22, 8, 12]);
});
test('trend: gain and stall', () => {
  const H = (...v) => v.map((score, i) => ({ score, t: i * 864e5 }));
  assert.equal(trend(H(10)), null);
  assert.equal(Math.round(trend(H(20, 22)).pct), 10);
  assert.equal(trend(H(30, 40, 35, 38, 36)).stalled, true);
  assert.equal(trend(H(30, 32, 34, 36)).stalled, false);
});

import { bestByEx, skillLevel } from '../stats.js';
test('skillLevel: logs and manual marks', () => {
  const sk = { levels: [{ ex: 'a', n: 10 }, { ex: 'b', n: 8 }, { ex: 'c', n: 5 }] };
  const best = bestByEx([{ end: 1, items: [{ ex: 'a', sets: [{ reps: 12 }, { reps: 3, type: 'riscaldamento' }] }, { ex: 'b', sets: [{ reps: 6 }] }] }]);
  assert.deepEqual(skillLevel(sk, best), { auto: 0, done: 0 });
  assert.equal(skillLevel(sk, best, 2).done, 2);
  assert.equal(skillLevel(sk, {}).done, -1);
});

import { CALI_PLANS, SKILLS, EXERCISES } from '../data.js';
test('ready-made plans and skill paths only use known exercises', () => {
  const ids = new Set(EXERCISES.map(e => e.id));
  for (const p of CALI_PLANS) for (const [ex] of p.items) assert.ok(ids.has(ex), `${p.name}: ${ex}`);
  for (const sk of SKILLS) for (const l of sk.levels) assert.ok(ids.has(l.ex), `${sk.id}: ${l.ex}`);
});

import { setBodyLoad, volume as vol2 } from '../stats.js';
test('volume counts body weight for bodyweight exercises', () => {
  const s = { items: [{ ex: 'dip', sets: [{ kg: 10, reps: 5 }] }, { ex: 'panca', sets: [{ kg: 50, reps: 2 }] }] };
  assert.equal(vol2(s), 50 + 100);
  setBodyLoad(id => (id === 'dip' ? 80 : 0));
  assert.equal(vol2(s), 90 * 5 + 100);
  setBodyLoad(() => 0);
});

import { volumeBins } from '../stats.js';
test('volume bins follow the period length', () => {
  const now = new Date(2026, 11, 19, 12).getTime(), day = 864e5;
  const s = (ago, kg) => ({ end: now - ago * day, name: 'x', items: [{ ex: 'a', sets: [{ kg, reps: 1 }] }] });
  const ses = [s(0, 10), s(2, 20), s(40, 30), s(200, 40)];
  const d7 = volumeBins(ses, now - 7 * day, now), w3 = volumeBins(ses, now - 90 * day, now), m = volumeBins(ses, 0, now);
  assert.equal(d7.length, 8); assert.equal(d7.reduce((a, b) => a + b.v, 0), 30);
  assert.ok(w3.length >= 12 && w3.length <= 14); assert.equal(w3.reduce((a, b) => a + b.v, 0), 60);
  assert.equal(m.reduce((a, b) => a + b.v, 0), 100); assert.ok(m.length >= 7);
  assert.deepEqual(volumeBins(ses, new Date(now).setHours(0, 0, 0, 0), now, true).map(b => b.v), [10]);
});
