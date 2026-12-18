import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePlan, matchExercise } from '../plan.js';
import { totals } from '../stats.js';
import { EXERCISES } from '../data.js';

test('parses a multi-day plan and matches library exercises', () => {
  const text = `Giorno A - Petto e tricipiti:
1. Panca piana 4x8-10 rec 90"
- Croci ai cavi 3 x 12
• Pushdown ai cavi 3 serie da 15 ripetizioni
Giorno B:
Squat 5x5
Plank 3x45s
Esercizio strano 3x10`;
  const plans = parsePlan(text, EXERCISES);
  assert.equal(plans.length, 2);
  assert.equal(plans[0].name, 'Giorno A - Petto e tricipiti');
  assert.deepEqual(plans[0].items.map(i => [i.ex, i.sets, i.reps]), [['panca-piana', 4, 8], ['croci-cavi', 3, 12], ['pushdown', 3, 15]]);
  assert.deepEqual(plans[1].items.map(i => [i.ex, i.sets, i.reps, i.timed]),
    [['squat', 5, 5, false], ['plank', 3, 45, true], [null, 3, 10, false]]);
  assert.equal(plans[1].items[2].name, 'Esercizio strano');
});

test('plain list without headings gets a default name', () => {
  const [p] = parsePlan('Trazioni 4x6\nCurl con manubri 3x12', EXERCISES);
  assert.equal(p.name, 'Scheda importata');
  assert.equal(p.items.length, 2);
  assert.equal(matchExercise('curl manubri', EXERCISES).id, 'curl-man');
});

test('totals for a period', () => {
  const s = [{ start: 0, end: 36e5, items: [{ ex: 'a', sets: [{ kg: 10, reps: 10 }, { kg: 10, reps: 8, type: 'riscaldamento' }] }, { ex: 'plank', sets: [{ reps: 60 }] }] },
             { start: 50e5, end: 60e5, items: [] }];
  const t = totals(s, 0, 40e5, 80, id => id === 'plank');
  assert.deepEqual([t.workouts, t.volume, t.minutes, t.reps, t.kcal], [1, 100, 60, 10, 400]);
  assert.equal(totals(s).workouts, 2);
});
