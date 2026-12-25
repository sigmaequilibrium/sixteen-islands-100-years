'use strict';

/*
 * The model: one century for one system, and many centuries side by side.
 *
 * Nothing here touches the page, the clock or Math.random. The same seed and
 * settings always give the same numbers, on every browser: there is only basic
 * arithmetic, rounding and bit operations, which the language defines exactly.
 */
const Model = (() => {
  const YEARS = 100;
  const MEASURES = ['wealth', 'equality', 'freedom', 'stability', 'nature'];

  const FIRST_EVENT_YEAR = 3;
  const EVENT_CHANCE = 0.17;
  const EVENT_KINDS = ['crash', 'pandemic', 'drought', 'war', 'scandal', 'boom'];
  const COLLAPSE_BELOW = 12;

  const clamp = (x) => Math.min(100, Math.max(0, x));
  const wealthFrom = (w) => clamp(20 + 30 * w);
  // u is a random number from 0 to 1. The result runs from -a/2 to a/2.
  const noise = (u, a) => (u - 0.5) * a;

  /* ---------- Random numbers ---------- */

  // Scrambles a 32-bit number, so that neighbouring inputs give unrelated outputs.
  function scramble(n) {
    n = Math.imul(n ^ (n >>> 16), 0x85ebca6b);
    n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35);
    return (n ^ (n >>> 16)) >>> 0;
  }

  // A generator (sfc32) of numbers from 0 up to 1. Each stream of a seed is
  // independent: stream 0 deals the events, streams 1 to 16 the noise of a system.
  function randomStream(seed, stream) {
    let a = scramble(seed ^ 0x9e3779b9);
    let b = scramble(seed + Math.imul(stream + 1, 0x6c8e9cf5));
    let c = scramble(stream ^ 0x51ab3c17);
    let count = 1;
    function next() {
      const sum = (a + b + count) | 0;
      count = (count + 1) | 0;
      a = b ^ (b >>> 9);
      b = (c + (c << 3)) | 0;
      c = ((c << 21) | (c >>> 11)) + sum | 0;
      return (sum >>> 0) / 4294967296;
    }
    for (let i = 0; i < 12; i++) next();
    return next;
  }

  /* ---------- Shared events ---------- */

  // The events of one century, indexed by year: null, or { year, kind, size }.
  // Three numbers are drawn every year, so one year never shifts the next.
  function drawEvents(seed) {
    const next = randomStream(seed, 0);
    const events = new Array(YEARS + 1).fill(null);
    for (let year = FIRST_EVENT_YEAR; year <= YEARS; year++) {
      const chance = next();
      const kind = EVENT_KINDS[Math.floor(next() * EVENT_KINDS.length)];
      const size = 0.6 + 0.8 * next();
      if (chance < EVENT_CHANCE) events[year] = { year, kind, size };
    }
    return events;
  }

  /* ---------- One year ---------- */

  function startState() {
    return { w: 0, P: 30, wealth: 20, equality: 50, freedom: 50, stability: 60, nature: 70 };
  }

  // Lets one event act on a system. Returns the hit to stability.
  function strike(s, a, { kind, size: z }) {
    const growth = a[0], sharing = a[1], limits = a[3], learning = a[4], teamwork = a[5], care = a[6];
    const soft = 1.3 - 0.06 * teamwork - 0.03 * learning;
    let hit = 0;
    if (kind === 'crash') {
      s.w -= 0.1 * z * (0.5 + 0.08 * growth);
      hit = 11 * z * soft;
    } else if (kind === 'pandemic') {
      s.w -= 0.05 * z * soft;
      hit = 15 * z * soft;
    } else if (kind === 'drought') {
      s.nature = clamp(s.nature - 5 * z);
      s.w -= 0.04 * z;
      hit = 12 * z * (1.3 - 0.05 * care - 0.03 * teamwork);
    } else if (kind === 'war') {
      s.w -= 0.06 * z * soft;
      hit = 17 * z * (1.4 - 0.09 * teamwork);
    } else if (kind === 'scandal') {
      hit = 0.3 * z * s.P;
      s.P = clamp(s.P - z * limits);
    } else if (kind === 'boom') {
      s.w += 0.012 * z * (growth + learning);
      s.equality = clamp(s.equality - 0.6 * z * (10 - sharing));
    }
    return hit;
  }

  // Moves a system through one year, up to but not including a collapse.
  //   s      the state, changed in place
  //   a      the seven assumptions, 0 to 10
  //   u      six random numbers from 0 to 1, one for each noise term
  //   event  this year's shared event, or null
  function liveYear(s, a, u, event) {
    const growth = a[0], sharing = a[1], liberty = a[2], limits = a[3], learning = a[4], teamwork = a[5], care = a[6];
    s.P = clamp(s.P + (95 - 8.5 * limits - s.P) * 0.05 + noise(u[0], 2));
    s.freedom = clamp(s.freedom + (10 * liberty * (1 - s.P / 250) - s.freedom) * 0.08 + noise(u[1], 2));
    s.equality = clamp(s.equality + (20 + 7.5 * sharing - 0.15 * s.P - s.equality) * 0.07 + noise(u[2], 2));
    s.nature = clamp(s.nature - 0.12 * growth + 0.11 * care + 0.02 * learning + noise(u[3], 1));
    s.w += (0.4 + 0.28 * growth + 0.1 * learning - 0.012 * s.P - 0.01 * (100 - s.nature) + noise(u[4], 2)) / 100;
    const wealth = wealthFrom(s.w);
    const hit = event ? strike(s, a, event) : 0;
    const pull = 22 + 0.25 * s.equality + 0.25 * s.freedom + 0.15 * wealth + 2 * teamwork - 0.15 * s.P;
    s.stability = clamp(s.stability + (pull - s.stability) * 0.1 + noise(u[5], 3) - hit);
    // An event moves w after the line above has read it. The year is recorded
    // with the wealth it ended on, so an event shows in the year it struck.
    s.wealth = wealthFrom(s.w);
  }

  // Rebuilds a system whose stability fell below 12. Returns whether it did.
  function rebuildIfFallen(s) {
    if (s.stability >= COLLAPSE_BELOW) return false;
    s.w -= 0.35;
    s.P = 50;
    s.stability = 38;
    s.equality = clamp(s.equality - 5);
    s.wealth = wealthFrom(s.w);
    return true;
  }

  /* ---------- One century ---------- */

  const drawn = new Float64Array(6);

  // The state a system ends on, and how often it collapsed.
  function finalYear(seed, system, assumptions, events) {
    const next = randomStream(seed, system + 1);
    const s = startState();
    s.collapses = 0;
    for (let year = 1; year <= YEARS; year++) {
      for (let i = 0; i < 6; i++) drawn[i] = next();
      liveYear(s, assumptions, drawn, events[year]);
      if (rebuildIfFallen(s)) s.collapses++;
    }
    return s;
  }

  // Every year of the same century, plus a log that says what each event and
  // collapse changed. An event is compared with the same year without it.
  function history(seed, system, assumptions, events) {
    const next = randomStream(seed, system + 1);
    const record = { P: new Float64Array(YEARS + 1), w: new Float64Array(YEARS + 1), collapses: [], log: [] };
    for (const m of MEASURES) record[m] = new Float64Array(YEARS + 1);
    const write = (year, s) => {
      record.P[year] = s.P;
      record.w[year] = s.w;
      for (const m of MEASURES) record[m][year] = s[m];
    };

    const s = startState();
    write(0, s);
    for (let year = 1; year <= YEARS; year++) {
      for (let i = 0; i < 6; i++) drawn[i] = next();
      const event = events[year];
      const quiet = event ? { ...s } : null;
      liveYear(s, assumptions, drawn, event);
      if (event) {
        liveYear(quiet, assumptions, drawn, null);
        record.log.push({ year, kind: event.kind, size: event.size, change: difference(s, quiet) });
      }
      const fallen = { ...s };
      if (rebuildIfFallen(s)) {
        record.collapses.push(year);
        record.log.push({ year, kind: 'collapse', low: fallen.stability, change: difference(s, fallen) });
      }
      write(year, s);
    }
    return record;
  }

  function difference(after, before) {
    const change = {};
    for (const m of MEASURES) change[m] = after[m] - before[m];
    return change;
  }

  /* ---------- Scores ---------- */

  // The weighted average of five measures. If every weight is 0, the plain average.
  // It is linear, so the score of a change is the change in the score.
  function average(weights, valueOf) {
    let total = 0;
    let sum = 0;
    for (let i = 0; i < 5; i++) total += weights[i];
    for (let i = 0; i < 5; i++) sum += (total === 0 ? 1 : weights[i]) * valueOf(MEASURES[i]);
    return sum / (total === 0 ? 5 : total);
  }
  const score = (measures, weights) => average(weights, (m) => measures[m]);
  const scoreInYear = (record, year, weights) => average(weights, (m) => record[m][year]);

  // System numbers from the highest score to the lowest. Equal scores keep their order.
  function ranking(scores) {
    return Array.from(scores, (_, i) => i).sort((a, b) => scores[b] - scores[a] || a - b);
  }

  /* ---------- Many centuries ---------- */

  // The seed of the n-th random century, counted from 1. Every run uses the same ones,
  // so results change only when a setting changes.
  const trialSeed = (n) => scramble(n);

  // Runs several variants through the same random centuries, one century per call
  // of next(), so that the page can stop for breath in between.
  //   variants  [{ system, assumptions }]
  function trials(variants, weights, count = 200) {
    const scores = variants.map(() => new Float64Array(count));
    const collapses = variants.map(() => 0);
    let done = 0;
    return {
      count,
      get done() { return done; },
      next() {
        if (done >= count) return false;
        const seed = trialSeed(done + 1);
        const events = drawEvents(seed);
        variants.forEach((v, i) => {
          const end = finalYear(seed, v.system, v.assumptions, events);
          scores[i][done] = score(end, weights);
          collapses[i] += end.collapses;
        });
        done++;
        return done < count;
      },
      // The average, the middle 80% (the lowest and highest tenth left out) and
      // the average number of collapses, for each variant.
      summary() {
        const tenth = Math.round(done / 10);
        return variants.map((v, i) => {
          const sorted = scores[i].slice(0, done).sort();
          return {
            average: sorted.reduce((sum, x) => sum + x, 0) / done,
            low: sorted[tenth],
            high: sorted[done - 1 - tenth],
            collapses: collapses[i] / done,
          };
        });
      },
    };
  }

  return {
    YEARS, MEASURES, COLLAPSE_BELOW,
    randomStream, drawEvents, startState, rebuildIfFallen,
    finalYear, history, score, scoreInYear, ranking, trialSeed, trials,
  };
})();

if (typeof module === 'object') module.exports = Model;
