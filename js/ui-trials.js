'use strict';

/*
 * The two panels that run many centuries: "Which assumption matters most?" for the
 * selected system, and "Was it just luck?" for all sixteen. Both use the same 200
 * random centuries every time, so a difference between two runs comes from the
 * settings and never from the dice.
 */
const TrialPanels = (() => {
  const { el, number, signed } = UI;
  const { SYSTEMS, ASSUMPTIONS } = Systems;
  const $ = (id) => document.getElementById(id);

  /* ---------- Which assumption matters most? ---------- */

  // Runs by itself, shortly after the last change, while the panel is on screen.
  function createSteps(state) {
    const host = $('steps');
    const answer = $('steps-answer');
    let isSeen = false;
    let shownFor = ''; // the settings behind the bars on show
    let stop = () => {};

    const settings = () => [state.selected, state.weights, state.assumptions[state.selected]].join('|');

    function draw(now, results) {
      const base = results[0].average;
      const rows = ASSUMPTIONS.map(({ name }, i) => {
        const steps = results.filter((r) => r.moved === i).map((r) => ({ to: r.to, change: r.average - base }));
        // At an end of its dial an assumption has only one step.
        const size = steps.reduce((sum, { change }) => sum + Math.abs(change), 0) / steps.length;
        return { name, now: now[i], steps, size };
      }).sort((a, b) => b.size - a.size);
      const largest = Math.max(...results.map((r) => Math.abs(r.average - base)));
      const scale = Math.max(1, largest);

      host.replaceChildren(...rows.map((row) => {
        const lines = row.steps.map(({ to, change }) => {
          const bar = el('i');
          bar.style.setProperty('--size', Math.abs(change) / scale);
          return el('span', { class: 'step' },
            el('span', { class: 'to' }, `to ${to}`),
            el('span', { class: 'plot' }, el('span', { class: change < 0 ? 'less' : 'more' }, bar, signed(change))));
        });
        return el('li', {}, el('strong', {}, row.name), ' ', el('small', {}, `now ${row.now}`), ...lines);
      }));

      const { name, steps } = rows[0];
      const effects = steps.map(({ to, change }) => `${signed(change)} at ${to}`);
      answer.textContent = largest < 0.05
        ? 'None of these steps changes the average final score by a tenth of a point.'
        : `${name} matters most here. The average final score changes by ${UI.list(effects)}.`;
    }

    function run() {
      const system = state.selected;
      const now = state.assumptions[system].slice();
      const variants = [{ system, assumptions: now }];
      now.forEach((value, moved) => {
        for (const to of [value - 1, value + 1]) {
          if (to < 0 || to > 10) continue;
          const assumptions = now.slice();
          assumptions[moved] = to;
          variants.push({ system, assumptions, moved, to });
        }
      });
      const wanted = settings();
      stop = UI.inSlices(Model.trials(variants, state.weights.slice()), () => {}, (summary) => {
        shownFor = wanted;
        host.classList.remove('stale');
        draw(now, summary.map((result, k) => ({ ...result, ...variants[k] })));
      });
    }

    function update() {
      stop();
      const isStale = settings() !== shownFor;
      host.classList.toggle('stale', isStale);
      if (!isStale || !isSeen) return;
      const pause = setTimeout(run, 250);
      stop = () => clearTimeout(pause);
    }

    UI.watch($('steps-panel'), (seen) => {
      isSeen = seen;
      update();
    });
    return { update };
  }

  /* ---------- Was it just luck? ---------- */

  // Runs when asked. The numbers are marked as out of date once a setting changes.
  function createLuck(state) {
    const button = $('luck-run');
    const status = $('luck-status');
    const progress = $('luck-progress');
    const table = $('luck-table');
    let isRunning = false;
    let shownFor = ''; // the settings behind the numbers on show

    const settings = () => [state.weights, ...state.assumptions].join('|');

    function draw(results) {
      const order = Model.ranking(results.map((result) => result.average));
      table.tBodies[0].replaceChildren(...order.map((i) => {
        const { average, low, high, collapses } = results[i];
        const range = el('span', { class: 'range' }, el('i'), el('b'));
        range.style.setProperty('--low', low / 100);
        range.style.setProperty('--high', high / 100);
        range.style.setProperty('--average', average / 100);
        return el('tr', { role: 'row' },
          el('th', { role: 'rowheader', scope: 'row' }, UI.disc(i), SYSTEMS[i].name),
          el('td', { role: 'cell' }, number(average)),
          el('td', { role: 'cell' }, collapses.toFixed(1)),
          el('td', { role: 'cell' }, range, `${number(low)} to ${number(high)}`));
      }));
      table.hidden = false;
      $('luck-help').hidden = false;
    }

    function update() {
      if (isRunning || !shownFor) return;
      const isStale = settings() !== shownFor;
      table.classList.toggle('stale', isStale);
      status.classList.toggle('warn', isStale);
      status.textContent = isStale
        ? 'Out of date: a weight or an assumption has changed since this run.'
        : 'Done, with the current weights and assumptions.';
    }

    button.addEventListener('click', () => {
      if (isRunning) return;
      isRunning = true;
      const wanted = settings();
      const variants = SYSTEMS.map((_, system) => ({ system, assumptions: state.assumptions[system].slice() }));
      const job = Model.trials(variants, state.weights.slice());
      button.setAttribute('aria-disabled', 'true');
      status.classList.remove('warn');
      status.textContent = `Running ${job.count} centuries.`;
      progress.max = job.count;
      progress.value = 0;
      progress.hidden = false;
      UI.inSlices(job, (done) => { progress.value = done; }, (results) => {
        isRunning = false;
        shownFor = wanted;
        button.setAttribute('aria-disabled', 'false');
        button.textContent = 'Run again';
        progress.hidden = true;
        draw(results);
        update();
      });
    });

    return { update };
  }

  return { createSteps, createLuck };
})();
