'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Address = require('../js/address.js');
const { randomStream } = require('../js/model.js');
const { SYSTEMS } = require('../js/systems.js');

const DEFAULTS = {
  seed: 2,
  weights: [5, 5, 5, 5, 5],
  selected: 0,
  compared: -1,
  assumptions: SYSTEMS.map(({ assumptions }) => assumptions),
};
const read = (hash) => Address.read(hash, DEFAULTS);
const write = (settings) => Address.write(settings, DEFAULTS);

test('an address holds seed, weights, island, comparison and changed assumptions', () => {
  const settings = read('');
  settings.seed = 482913;
  settings.weights = [0, 10, 5, 7, 1];
  settings.selected = 13;
  settings.compared = 1;
  settings.assumptions[3] = [5, 7, 1, 10, 2, 7, 2];
  const hash = write(settings);
  assert.equal(hash, '#seed=482913&weights=0-10-5-7-1&island=14&with=2&a4=5-7-1-10-2-7-2');
  assert.deepEqual(read(hash), settings);
});

test('any settings survive the round trip', () => {
  const next = randomStream(1, 0);
  const upTo = (n) => Math.floor(next() * (n + 1));
  for (let round = 0; round < 500; round++) {
    const settings = {
      seed: upTo(4294967295),
      weights: DEFAULTS.weights.map(() => upTo(10)),
      selected: upTo(15),
      compared: upTo(16) - 1,
      assumptions: DEFAULTS.assumptions.map((dials) => (next() < 0.5 ? dials : dials.map(() => upTo(10)))),
    };
    assert.deepEqual(read(write(settings)), settings);
  }
});

test('an empty address gives the defaults, as copies that can be changed', () => {
  assert.deepEqual(read(''), DEFAULTS);
  assert.deepEqual(read('#'), DEFAULTS);
  const settings = read('');
  settings.weights[0] = 9;
  settings.assumptions[0][0] = 1;
  assert.deepEqual(read(''), DEFAULTS);
  assert.equal(SYSTEMS[0].assumptions[0], 8);
});

test('a malformed value is ignored, and the others still count', () => {
  const good = 'weights=1-2-3-4-5&';
  const expected = { ...DEFAULTS, weights: [1, 2, 3, 4, 5] };
  for (const bad of [
    'seed=-1', 'seed=1.5', 'seed=1e3', 'seed=4294967296', 'seed=99999999999999', 'seed=', 'seed=NaN', 'seed= 7', 'seed=0x10',
    'island=0', 'island=17', 'island=two', 'with=0', 'with=17', 'with=-1',
    'a1=1-2-3', 'a1=1-2-3-4-5-6-11', 'a1=1-2-3-4-5-6-7-8', 'a1=1--2-3-4-5-6', 'a1=a-b-c-d-e-f-g', 'a1=1,2,3,4,5,6,7',
    'a0=1-1-1-1-1-1-1', 'a17=1-1-1-1-1-1-1', '__proto__=1', 'constructor=1', 'weights', '%', '%E0%A4%A', '=', '&&&', '<img src=x>',
  ]) {
    assert.deepEqual(read(`#${good}${bad}`), expected, bad);
  }
  for (const bad of ['5-5', '5-5-5-5-5-5', '5-5-5-5-11', '-5-5-5-5-5', '5-5-5-5-', '05-005-5-5-5']) {
    assert.deepEqual(read(`#seed=7&weights=${bad}`), { ...DEFAULTS, seed: 7 }, bad);
  }
});

test('noise never throws, and always gives usable settings', () => {
  const next = randomStream(2, 0);
  const alphabet = 'seedwightsaland=&-#%0123456789.+ \u0000\u00e9\ud800';
  const inRange = (n, low, high) => Number.isInteger(n) && n >= low && n <= high;
  for (let round = 0; round < 3000; round++) {
    const length = Math.floor(next() * 60);
    const hash = Array.from({ length }, () => alphabet[Math.floor(next() * alphabet.length)]).join('');
    const { seed, weights, selected, compared, assumptions } = read(hash);
    assert.ok(inRange(seed, 0, 4294967295) && inRange(selected, 0, 15) && inRange(compared, -1, 15), hash);
    assert.ok(weights.length === 5 && weights.every((n) => inRange(n, 0, 10)), hash);
    assert.ok(assumptions.length === 16 && assumptions.every((dials) => dials.length === 7 && dials.every((n) => inRange(n, 0, 10))), hash);
  }
});

test('an address that says nothing about a history is told apart', () => {
  for (const hash of ['#seed=1', '#x=1&weights=1-1-1-1-1', '#a12=1', '#with=3']) assert.ok(Address.speaks(hash), hash);
  for (const hash of ['', '#', '#luck', '#reseed=4', '#data=5']) assert.ok(!Address.speaks(hash), hash);
});
