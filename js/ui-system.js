'use strict';

/*
 * "Selected system": what it is, how it stands this year, its score over the
 * century, its seven assumptions, and what happened to it.
 */
const SystemPanel = (() => {
  const { el, number, signed, times } = UI;
  const { SYSTEMS, ASSUMPTIONS, MEASURES, EVENTS } = Systems;
  const SHORT = 6; // chronicle entries shown before "Show all"
  const $ = (id) => document.getElementById(id);

  function create({ state, onSelect, onCompare, onAssumptions, onReset }) {
    /* ---------- Which system ---------- */

    const chooser = $('selected');
    const companion = $('compared');
    companion.append(el('option', { value: -1 }, 'no other system'));
    SYSTEMS.forEach(({ name }, i) => {
      const text = `${i + 1}. ${name}`;
      chooser.append(el('option', { value: i }, text));
      companion.append(el('option', { value: i }, text));
    });
    chooser.addEventListener('change', () => onSelect(Number(chooser.value)));
    companion.addEventListener('change', () => onCompare(Number(companion.value)));

    // The system beside the selected one, or -1. Nothing is compared with itself.
    const compared = () => (state.compared === state.selected ? -1 : state.compared);

    /* ---------- Five bars ---------- */

    const bars = MEASURES.map(({ key, name }) => {
      const fill = el('i');
      const other = el('b');
      const value = el('span', { class: 'value' });
      $('bars').append(el('li', {}, el('span', {}, name), el('span', { class: 'bar' }, fill, other), value));
      return { key, fill, other, value };
    });

    /* ---------- Score chart ---------- */

    const legend = ['selected', 'compared'].map((role) => {
      const name = el('span');
      const value = el('strong');
      const node = el('li', { class: role }, el('span', { class: 'swatch' }), name, value);
      $('legend').append(node);
      return { role, node, name, value };
    });
    let lines = {};
    const chart = Chart.create($('chart'), (year) => {
      $('chart-year').textContent = `Year ${year}`;
      for (const { role, value } of legend) {
        if (lines[role]) value.textContent = number(lines[role][year]);
      }
    });

    function showLines() {
      const scoresOf = (i) => Array.from({ length: Model.YEARS + 1 }, (_, year) => Model.scoreInYear(state.histories[i], year, state.weights));
      const shown = { selected: state.selected, compared: compared() };
      const { collapses } = state.histories[state.selected];
      lines = {};
      const sentences = [];
      for (const { role, node, name } of legend) {
        const i = shown[role];
        node.hidden = i < 0;
        if (i < 0) continue;
        lines[role] = scoresOf(i);
        name.textContent = SYSTEMS[i].name;
        sentences.push(`${SYSTEMS[i].name} starts at ${number(lines[role][0])} and ends at ${number(lines[role][Model.YEARS])}.`);
      }
      const events = state.events.filter(Boolean).map((event) => event.year);
      chart.show({ ...lines, collapses, events }, `Line chart of the score over 100 years. ${sentences.join(' ')}`);
    }

    /* ---------- What happened here ---------- */

    const more = $('chronicle-more');
    let entries = [];
    let showsAll = false;

    function describe({ kind, size, low, change }) {
      const isCollapse = kind === 'collapse';
      const changes = MEASURES
        .filter(({ key }) => Math.abs(change[key]) >= 0.05 && !(isCollapse && key === 'stability'))
        .sort((a, b) => Math.abs(change[b.key]) - Math.abs(change[a.key]))
        .map(({ key, name }) => `${name.toLowerCase()} ${signed(change[key])}`);
      const detail = `${UI.capital(changes.join(', ') || 'no change')}.`;
      return isCollapse
        ? ['Collapse', `Stability fell to ${number(low)}. The rebuild set it to 38. ${detail}`]
        : [`${UI.capital(EVENTS[kind])}, size ${number(size)}`, detail];
    }

    function writeChronicle() {
      entries = state.histories[state.selected].log.slice().reverse().map((entry) => {
        const [title, detail] = describe(entry);
        const effect = el('span', { class: 'effect' });
        const node = el('li', { class: entry.kind },
          el('span', { class: 'when' }, String(entry.year)),
          el('span', { class: 'what' }, el('strong', {}, title), el('span', {}, detail)),
          effect);
        return { ...entry, node, effect };
      });
      $('chronicle').replaceChildren(...entries.map((entry) => entry.node));
      showEffects();
    }

    function showEffects() {
      for (const { effect, change } of entries) effect.textContent = signed(Model.score(change, state.weights));
    }

    // Shows what has happened up to this year, the latest first.
    function showChronicle() {
      const year = Math.round(state.year);
      const past = entries.filter((entry) => entry.year <= year);
      for (const entry of entries) entry.node.hidden = true;
      for (const entry of showsAll ? past : past.slice(0, SHORT)) entry.node.hidden = false;
      $('chronicle-empty').hidden = past.length > 0;
      more.hidden = past.length <= SHORT;
      more.textContent = showsAll ? `Show the latest ${SHORT}` : `Show all ${past.length}`;
      more.setAttribute('aria-expanded', showsAll);
    }
    more.addEventListener('click', () => {
      showsAll = !showsAll;
      showChronicle();
    });

    /* ---------- Assumptions ---------- */

    const dials = ASSUMPTIONS.map(({ name, effect }, i) => {
      const dial = UI.dial({
        id: `assumption-${i}`, name, help: effect,
        onInput(value) {
          state.assumptions[state.selected][i] = value;
          onAssumptions();
        },
      });
      $('assumptions').append(dial.node);
      return dial;
    });
    let changed = 0;
    $('reset').addEventListener('click', () => { if (changed) onReset(); });

    function showDials() {
      const usual = SYSTEMS[state.selected].assumptions;
      const now = state.assumptions[state.selected];
      dials.forEach((dial, i) => dial.set(now[i], usual[i]));
      changed = now.filter((value, i) => value !== usual[i]).length;
      $('reset').setAttribute('aria-disabled', changed === 0);
      $('changed').textContent = changed ? `${times(changed, 'number')} changed.` : 'These are the original numbers.';
    }

    /* ---------- The whole panel ---------- */

    function showSystem() {
      const { about, record } = SYSTEMS[state.selected];
      const other = compared();
      chooser.value = state.selected;
      companion.value = other;
      $('bars-note').hidden = other < 0;
      if (other >= 0) $('bars-note').textContent = `Upright marks: ${SYSTEMS[other].name}.`;
      for (const option of companion.options) option.disabled = Number(option.value) === state.selected;
      $('about').textContent = about;
      $('record').hidden = !record;
      $('record').textContent = record || '';
      showDials();
      showLines();
      writeChronicle();
    }

    function showYear() {
      const year = Math.round(state.year);
      const record = state.histories[state.selected];
      const other = state.histories[compared()];
      for (const bar of bars) {
        const value = record[bar.key][year];
        bar.fill.style.transform = `scaleX(${value / 100})`;
        bar.value.textContent = Math.round(value);
        bar.other.hidden = !other;
        if (other) bar.other.style.left = `${other[bar.key][year]}%`;
      }
      const fallen = record.collapses.filter((at) => at <= year);
      $('bars-year').textContent = `In year ${year}`;
      $('collapses').textContent = fallen.length === 0
        ? 'No collapse so far.'
        : `${times(fallen.length, 'collapse')} so far, in ${fallen.length === 1 ? 'year' : 'years'} ${UI.list(fallen)}.`;
      chart.showYear(year);
      showChronicle();
    }

    function showScores() {
      showLines();
      showEffects();
    }

    return { showSystem, showYear, showScores };
  }

  return { create };
})();
