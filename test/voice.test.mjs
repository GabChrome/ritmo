import test from 'node:test';
import assert from 'node:assert/strict';
import { parseVoice } from '../voice.js';
import { EXERCISES } from '../data.js';

const p = s => parseVoice(s, EXERCISES);
test('the example sentence', () => {
  const r = p('guarda ho fatto 4 serie di curl con bilanciere a Z 30 kg totali 12 ripetizioni');
  assert.equal(r.ex?.id, 'curl-z'); assert.deepEqual([r.sets, r.kg, r.reps], [4, 30, 12]);
});
test('number words and "una serie"', () => {
  const r = p('ho appena fatto una serie di curl con bilanciere a zeta trenta chili dodici ripetizioni');
  assert.equal(r.ex?.id, 'curl-z'); assert.deepEqual([r.sets, r.kg, r.reps], [1, 30, 12]);
});
test('decimals and compound numbers', () => {
  assert.equal(p('trazioni 27 virgola 5 kg 8 ripetizioni').kg, 27.5);
  assert.equal(p('trazioni ventidue chili 8 rip').kg, 22);
  assert.equal(p('trazioni venti due chili 8 rip').kg, 22);
});
test('holds use seconds, bare numbers are reps then kg', () => {
  const h = p('3 serie di handstand 20 secondi'); assert.equal(h.ex?.id, 'handstand'); assert.deepEqual([h.sets, h.secs], [3, 20]);
  const b = p('dip 8 30'); assert.equal(b.ex?.id, 'dip'); assert.deepEqual([b.reps, b.kg], [8, 30]);
});
test('unknown exercise gives no match', () => assert.equal(p('4 serie di flessioni sul trampolino 10 rip').ex, null));
test('"e mezzo"', () => assert.equal(p('trazioni trenta e mezzo chili 8 rip').kg, 30.5));
test('English names and "alla sbarra" go to the Italian exercise', () => {
  for (const s of ['pull up alla sbarra 5 rip', 'pull-up 5 rip', 'trazioni alla sbarra 5 rip', 'trazione 5 rip']) assert.equal(p(s).ex?.id, 'trazioni', s);
  assert.equal(p('muscle up 3 rip').ex?.id, 'muscle-up');
  assert.equal(p('push up 10 rip').ex?.id, 'piegamenti');
  assert.equal(p('bench press 60 kg 8 rip').ex?.id, 'panca-piana');
  assert.equal(p('deadlift 100 kg 5 rip').ex?.id, 'stacco');
  assert.equal(p('romanian deadlift 60 kg 8 rip').ex?.id, 'stacco-rumeno');
  assert.equal(p('military press 40 kg 8 rip').ex?.id, 'lento-avanti');
  assert.equal(p('hammer curl 12 kg 10 rip').ex?.id, 'curl-martello');
  assert.equal(p('chin up 6 rip').ex?.id, 'trazioni-chin');
});
