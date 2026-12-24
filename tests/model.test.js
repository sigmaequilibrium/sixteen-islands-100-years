'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Model = require('../js/model.js');
const { SYSTEMS, ASSUMPTIONS } = require('../js/systems.js');

const MEASURES = ['wealth', 'equality', 'freedom', 'stability', 'nature'];
const EQUAL = [5, 5, 5, 5, 5];
const NEUTRAL = [5, 5, 5, 5, 5, 5, 5];

const close = (actual, expected, message) => {
  assert.ok(Math.abs(actual - expected) < 1e-9, `${message}: ${actual} is not ${expected}`);
};
const historyOf = (seed, system, assumptions = SYSTEMS[system].assumptions) => (
  Model.history(seed, system, assumptions, Model.drawEvents(seed))
);

/* ---------- The brief ---------- */

// The systems as the brief lists them: growth drive, sharing, liberty, limits on
// power, learning, crisis teamwork, care for nature.
const BRIEF = [
  ['Free-market capitalism', 8, 3, 8, 6, 7, 5, 3],
  ['Social democracy', 7, 7, 8, 8, 7, 7, 6],
  ['Democratic socialism', 5, 8, 7, 7, 6, 6, 6],
  ['Soviet-style communism', 5, 7, 1, 1, 2, 7, 2],
  ['State capitalism', 8, 4, 2, 2, 6, 8, 3],
  ['Fascism', 5, 1, 0, 0, 2, 7, 2],
  ['Libertarianism', 8, 2, 9, 6, 7, 3, 2],
  ['Anarcho-capitalism', 7, 1, 7, 2, 6, 1, 1],
  ['Social anarchism', 4, 8, 8, 6, 5, 2, 7],
  ['Communist ideal', 5, 10, 8, 5, 4, 4, 7],
  ['Trialism', 6, 6, 8, 8, 9, 4, 6],
  ['Commonwealth Model', 7, 7, 8, 8, 6, 5, 8],
  ['The Archipelago', 7, 5, 9, 6, 8, 3, 5],
  ['The Relay', 6, 6, 7, 7, 6, 5, 8],
  ['The Mortal State', 6, 6, 7, 8, 8, 3, 5],
  ['The Two-Coin Republic', 5, 7, 7, 6, 6, 6, 6],
];

test('the sixteen systems, their order and their numbers are those of the brief', () => {
  assert.deepEqual(SYSTEMS.map(({ name, assumptions }) => [name, ...assumptions]), BRIEF);
  assert.deepEqual(ASSUMPTIONS.map(({ name }) => name.toLowerCase()), [
    'growth drive', 'sharing', 'liberty', 'limits on power', 'learning', 'crisis teamwork', 'care for nature',
  ]);
  assert.equal(SYSTEMS[9].note, 'theory, never reached');
});

test('every system is described in one sentence, and only three carry a main risk', () => {
  for (const { name, about } of SYSTEMS) assert.match(about, /^[A-Z][^.!?]+\.$/, name);
  assert.deepEqual(SYSTEMS.filter(({ risk }) => risk).map(({ name }) => name), ['The Relay', 'The Mortal State', 'The Two-Coin Republic']);
});

test('fascism and Soviet-style communism carry a line on the people they killed', () => {
  assert.deepEqual(SYSTEMS.filter(({ record }) => record).map(({ name }) => name), ['Soviet-style communism', 'Fascism']);
  assert.match(SYSTEMS[3].record, /executions.*Gulag.*famine/);
  assert.match(SYSTEMS[5].record, /killed millions.*six million Jews/);
});

// The brief's model, written a second time and on its own. The two versions share
// nothing but the random numbers.
function briefCentury(seed, system, [growth, sharing, liberty, limits, learning, teamwork, care]) {
  const shared = Model.randomStream(seed, 0);
  const own = Model.randomStream(seed, system + 1);
  const noise = (a) => own() * a - a / 2;
  const clamp = (x) => (x < 0 ? 0 : x > 100 ? 100 : x);
  let w = 0, P = 30, equality = 50, freedom = 50, stability = 60, nature = 70;
  let collapses = 0;
  const years = [{ wealth: 20, equality, freedom, stability, nature, P, w, collapses }];

  for (let year = 1; year <= 100; year++) {
    let kind = '', z = 0;
    if (year >= 3) {
      const chance = shared(), which = shared(), size = shared();
      if (chance < 0.17) {
        kind = ['crash', 'pandemic', 'drought', 'war', 'scandal', 'boom'][Math.floor(which * 6)];
        z = 0.6 + size * (1.4 - 0.6);
      }
    }
    P = clamp(P + (95 - 8.5 * limits - P) * 0.05 + noise(2));
    freedom = clamp(freedom + (10 * liberty * (1 - P / 250) - freedom) * 0.08 + noise(2));
    equality = clamp(equality + (20 + 7.5 * sharing - 0.15 * P - equality) * 0.07 + noise(2));
    nature = clamp(nature + -0.12 * growth + 0.11 * care + 0.02 * learning + noise(1));
    w += (0.4 + 0.28 * growth + 0.1 * learning - 0.012 * P - 0.01 * (100 - nature) + noise(2)) / 100;
    const wealth = clamp(20 + 30 * w);

    const soft = 1.3 - 0.06 * teamwork - 0.03 * learning;
    let hit = 0;
    if (kind === 'crash') { w -= 0.1 * z * (0.5 + 0.08 * growth); hit = 11 * z * soft; }
    if (kind === 'pandemic') { w -= 0.05 * z * soft; hit = 15 * z * soft; }
    if (kind === 'drought') { nature = clamp(nature - 5 * z); w -= 0.04 * z; hit = 12 * z * (1.3 - 0.05 * care - 0.03 * teamwork); }
    if (kind === 'war') { w -= 0.06 * z * soft; hit = 17 * z * (1.4 - 0.09 * teamwork); }
    if (kind === 'scandal') { hit = 0.3 * z * P; P = clamp(P - z * limits); }
    if (kind === 'boom') { w += 0.012 * z * (growth + learning); equality = clamp(equality - 0.6 * z * (10 - sharing)); }

    const target = 22 + 0.25 * equality + 0.25 * freedom + 0.15 * wealth + 2 * teamwork - 0.15 * P;
    stability = clamp(stability + (target - stability) * 0.1 + noise(3) - hit);
    if (stability < 12) {
      w -= 0.35;
      P = 50;
      stability = 38;
      equality = clamp(equality - 5);
      collapses += 1;
    }
    years.push({ wealth: clamp(20 + 30 * w), equality, freedom, stability, nature, P, w, collapses });
  }
  return years;
}

test('the model matches a second implementation of the brief, year by year', () => {
  let collapses = 0;
  const kinds = new Set();
  for (const seed of [1, 2, 3, 77, 2026, 4294967295]) {
    for (const event of Model.drawEvents(seed)) if (event) kinds.add(event.kind);
    for (let system = 0; system < 16; system++) {
      // The defaults, and a mix that no system has.
      const mix = Model.randomStream(seed, 100 + system);
      const odd = NEUTRAL.map(() => Math.floor(mix() * 11));
      for (const assumptions of [SYSTEMS[system].assumptions, odd]) {
        const expected = briefCentury(seed, system, assumptions);
        const record = historyOf(seed, system, assumptions);
        expected.forEach((state, year) => {
          for (const key of [...MEASURES, 'P', 'w']) close(record[key][year], state[key], `seed ${seed}, system ${system + 1}, year ${year}, ${key}`);
        });
        assert.equal(record.collapses.length, expected[100].collapses);
        collapses += record.collapses.length;
      }
    }
  }
  assert.equal(kinds.size, 6, 'the seeds should cover every kind of event');
  assert.ok(collapses > 50, 'the seeds should cover collapses');
});

/* ---------- Random numbers ---------- */

test('the same seed gives the same century, and another seed another one', () => {
  assert.deepEqual(historyOf(2, 0), historyOf(2, 0));
  assert.deepEqual(Model.drawEvents(2), Model.drawEvents(2));
  assert.notDeepEqual(historyOf(2, 0).stability, historyOf(3, 0).stability);
  assert.notDeepEqual(Model.drawEvents(2), Model.drawEvents(3));
});

// A link holds a seed, not a century. If these numbers change, links that people
// have shared show something else.
test('seed 2 always gives this century, so a shared link keeps its history', () => {
  const events = Model.drawEvents(2).filter(Boolean).map(({ year, kind }) => `${year} ${kind}`);
  assert.deepEqual(events, [
    '22 war', '23 drought', '28 scandal', '29 pandemic', '34 boom', '37 crash', '43 drought', '50 scandal', '55 drought',
    '68 drought', '71 scandal', '73 scandal', '74 crash', '82 scandal', '92 war', '93 pandemic', '95 boom',
  ]);
  const scores = SYSTEMS.map((_, i) => Model.scoreInYear(historyOf(2, i), 100, EQUAL).toFixed(9));
  assert.deepEqual(scores, [
    '47.672481224', '69.636447866', '65.479879087', '23.204185985', '27.934666047', '10.208491429', '44.516534072', '18.952225170',
    '66.049426193', '66.113031142', '68.730603330', '72.535860965', '58.919378776', '67.566227780', '62.617377446', '61.407517482',
  ]);
});

test('events are shared, start in year 3, and have the odds and sizes of the brief', () => {
  const counts = { crash: 0, pandemic: 0, drought: 0, war: 0, scandal: 0, boom: 0 };
  let years = 0, events = 0, smallest = 9, largest = 0;
  for (let seed = 1; seed <= 4000; seed++) {
    const drawn = Model.drawEvents(seed);
    assert.equal(drawn.length, 101);
    assert.deepEqual(drawn.slice(0, 3), [null, null, null]);
    for (const event of drawn.slice(3)) {
      years++;
      if (!event) continue;
      events++;
      counts[event.kind]++;
      smallest = Math.min(smallest, event.size);
      largest = Math.max(largest, event.size);
    }
  }
  assert.ok(Math.abs(events / years - 0.17) < 0.003, `events in ${events / years} of the years`);
  for (const [kind, n] of Object.entries(counts)) assert.ok(Math.abs(n / events - 1 / 6) < 0.006, `${kind}: ${n / events}`);
  assert.ok(smallest >= 0.6 && smallest < 0.601 && largest < 1.4 && largest > 1.399, `${smallest} to ${largest}`);
});

test('every system has noise of its own', () => {
  const streams = SYSTEMS.map((_, i) => {
    const next = Model.randomStream(5, i + 1);
    return Array.from({ length: 4000 }, () => next() - 0.5);
  });
  streams.forEach((a, i) => {
    assert.ok(Math.abs(a.reduce((sum, x) => sum + x, 0) / a.length) < 0.02, `the mean of stream ${i + 1} is not 0`);
    for (const b of streams.slice(0, i)) {
      const correlation = a.reduce((sum, x, k) => sum + x * b[k], 0) / a.length * 12;
      assert.ok(Math.abs(correlation) < 0.07, `streams ${i + 1} and ${streams.indexOf(b) + 1} go together: ${correlation}`);
    }
  });
});

test('changing one island leaves the other fifteen exactly as they were', () => {
  const events = Model.drawEvents(9);
  const all = (changed) => SYSTEMS.map(({ assumptions }, i) => Model.history(9, i, i === 6 ? changed : assumptions, events));
  const before = all(SYSTEMS[6].assumptions);
  const after = all([0, 10, 0, 10, 0, 10, 0]);
  before.forEach((record, i) => (i === 6 ? assert.notDeepEqual : assert.deepEqual)(after[i], record));
});

/* ---------- Extremes, collapses, scores ---------- */

test('every number stays finite and in range at the ends of every dial', () => {
  const extremes = [NEUTRAL.map(() => 0), NEUTRAL.map(() => 10)];
  for (let dial = 0; dial < 7; dial++) {
    for (const value of [0, 10]) {
      extremes.push(NEUTRAL.map((n, i) => (i === dial ? value : n)));
      extremes.push(NEUTRAL.map((n, i) => (i === dial ? value : 10 - value)));
    }
  }
  for (const assumptions of extremes) {
    for (let seed = 1; seed <= 40; seed++) {
      const record = historyOf(seed, seed % 16, assumptions);
      for (const key of [...MEASURES, 'P']) {
        for (const x of record[key]) assert.ok(x >= 0 && x <= 100, `${key} is ${x} with ${assumptions}`);
      }
      assert.ok(record.w.every(Number.isFinite));
    }
  }
});

test('a system collapses below 12, and only below 12', () => {
  const at = (stability) => ({ ...Model.startState(), w: 1, P: 70, equality: 3, wealth: 50, stability });
  const standing = at(12);
  assert.equal(Model.rebuildIfFallen(standing), false);
  assert.deepEqual(standing, at(12));
  const fallen = at(11.999);
  assert.equal(Model.rebuildIfFallen(fallen), true);
  assert.deepEqual([fallen.w, fallen.P, fallen.stability, fallen.equality], [0.65, 50, 38, 0]);
  close(fallen.wealth, 39.5, 'wealth after the rebuild');
});

test('collapses are counted, logged and end in a rebuilt system', () => {
  let seen = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const events = Model.drawEvents(seed);
    for (const system of [3, 5, 7]) {
      const record = Model.history(seed, system, SYSTEMS[system].assumptions, events);
      const logged = record.log.filter(({ kind }) => kind === 'collapse');
      assert.deepEqual(logged.map(({ year }) => year), record.collapses);
      assert.equal(Model.finalYear(seed, system, SYSTEMS[system].assumptions, events).collapses, record.collapses.length);
      for (const { year, low } of logged) {
        seen++;
        assert.ok(low < 12);
        assert.equal(record.stability[year], 38);
        assert.equal(record.P[year], 50);
      }
      record.stability.forEach((x, year) => assert.ok(x >= 12, `year ${year} ends at ${x}`));
    }
  }
  assert.ok(seen > 200);
});

test('the log holds every shared event and what it changed that year', () => {
  for (const seed of [2, 5, 8]) {
    const events = Model.drawEvents(seed);
    const { assumptions } = SYSTEMS[7];
    const record = Model.history(seed, 7, assumptions, events);
    const logged = record.log.filter(({ kind }) => kind !== 'collapse');
    assert.deepEqual(logged.map(({ year, kind, size }) => ({ year, kind, size })), events.filter(Boolean));
    for (const { year, change } of logged) {
      // The same century, but this one year goes by without its event.
      const calm = events.map((event) => (event && event.year === year ? null : event));
      const without = Model.history(seed, 7, assumptions, calm);
      if (record.collapses.includes(year) || without.collapses.includes(year)) continue;
      for (const key of MEASURES) close(change[key], record[key][year] - without[key][year], `year ${year}, ${key}`);
    }
  }
});

test('the last year of a history is what the many-century runs use', () => {
  const events = Model.drawEvents(31);
  SYSTEMS.forEach(({ assumptions }, i) => {
    const end = Model.finalYear(31, i, assumptions, events);
    const record = Model.history(31, i, assumptions, events);
    for (const key of MEASURES) assert.equal(end[key], record[key][100]);
  });
});

test('a score is the weighted average, and the plain average when all weights are 0', () => {
  const measures = { wealth: 10, equality: 20, freedom: 30, stability: 40, nature: 100 };
  assert.equal(Model.score(measures, [5, 5, 5, 5, 5]), 40);
  assert.equal(Model.score(measures, [0, 0, 0, 0, 0]), 40);
  assert.equal(Model.score(measures, [0, 0, 7, 0, 0]), 30);
  assert.equal(Model.score(measures, [10, 0, 0, 0, 5]), 40);
  assert.equal(Model.score(measures, [1, 2, 3, 4, 0]), 30);
  const record = historyOf(4, 3);
  const inYear = Object.fromEntries(MEASURES.map((key) => [key, record[key][50]]));
  assert.equal(Model.scoreInYear(record, 50, [1, 2, 3, 4, 5]), Model.score(inYear, [1, 2, 3, 4, 5]));
});

test('the ranking runs from high to low and keeps the order of equal scores', () => {
  assert.deepEqual(Model.ranking([3, 9, 3, 1, 9]), [1, 4, 0, 2, 3]);
});

/* ---------- Two hundred centuries ---------- */

test('a run takes 200 steps, gives the same numbers every time, and deals every variant the same centuries', () => {
  const variant = { system: 7, assumptions: SYSTEMS[7].assumptions };
  const run = () => {
    const job = Model.trials([variant, variant], EQUAL);
    let calls = 1;
    while (job.next()) calls++;
    assert.deepEqual([calls, job.done, job.count, job.next()], [200, 200, 200, false]);
    return job.summary();
  };
  const summary = run();
  assert.deepEqual(run(), summary);
  assert.deepEqual(summary[0], summary[1]);
});

test('a run sums up what the timeline would show in 200 centuries, for every system', () => {
  const weights = [1, 2, 3, 4, 5];
  const job = Model.trials(SYSTEMS.map(({ assumptions }, system) => ({ system, assumptions })), weights);
  while (job.next());
  const seeds = Array.from({ length: 200 }, (_, n) => Model.trialSeed(n + 1));
  assert.equal(new Set(seeds).size, 200);
  const mean = (values) => values.reduce((sum, x) => sum + x, 0) / 200;
  job.summary().forEach(({ average, low, high, collapses }, i) => {
    const records = seeds.map((seed) => historyOf(seed, i));
    const scores = records.map((record) => Model.scoreInYear(record, 100, weights)).sort((a, b) => a - b);
    close(average, mean(scores), `average of system ${i + 1}`);
    // The middle 80% leaves out the 20 lowest and the 20 highest.
    assert.deepEqual([low, high], [scores[20], scores[179]], `middle 80% of system ${i + 1}`);
    close(collapses, mean(records.map((record) => record.collapses.length)), `collapses of system ${i + 1}`);
  });
});

test('the Commonwealth Model usually comes first at equal weights, as the page says', () => {
  let first = 0;
  for (let seed = 1; seed <= 500; seed++) {
    const events = Model.drawEvents(seed);
    const scores = SYSTEMS.map(({ assumptions }, i) => Model.score(Model.finalYear(seed, i, assumptions, events), EQUAL));
    if (Model.ranking(scores)[0] === 11) first++;
  }
  assert.ok(first > 400, `first in ${first} of 500 centuries`);
});
