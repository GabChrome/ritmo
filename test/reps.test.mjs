import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRepCounter } from '../reps.js';

// Simulate N reps: vertical acceleration oscillating around gravity, sampled at 60 Hz.
function simulate(reps, { period = 2, amp = 3, noise = 0.2, hz = 60 } = {}) {
  const c = createRepCounter();
  let seed = 1;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2 * noise;
  for (let i = 0; i < reps * period * hz; i++) {
    const t = i / hz;
    c.push(rnd(), 9.81 + amp * Math.sin((2 * Math.PI * t) / period) + rnd(), rnd(), t);
  }
  return c.count;
}

test('counts rhythmic reps', () => {
  assert.equal(simulate(10), 10);
  assert.equal(simulate(8, { period: 1.2, amp: 4 }), 8);
});

test('ignores standing still', () => {
  assert.equal(simulate(10, { amp: 0 }), 0);
});
