'use strict';

/*
 * "What matters to you?": five weights and the ranking that follows from them.
 *
 * Each system keeps its own row for as long as the page is open. When the order
 * changes, the rows are moved around the one that has the keyboard focus, so
 * that the focus is never lost.
 */
const RankingPanel = (() => {
  const { el } = UI;

  function create({ state, onWeights, onPick }) {
    const list = document.getElementById('ranking');
    const heading = document.getElementById('ranking-year');
    let isSeen = false;
    UI.watch(list, (seen) => { isSeen = seen; });

    const dials = Systems.MEASURES.map(({ key, name }, i) => {
      const dial = UI.dial({
        id: `weight-${key}`, name,
        onInput(value) {
          state.weights[i] = value;
          onWeights();
        },
      });
      document.getElementById('weights').append(dial.node);
      return dial;
    });

    const rows = Systems.SYSTEMS.map((system, i) => {
      const place = el('span', { class: 'place' });
      const name = el('span', { class: 'name' }, system.name);
      if (system.note) name.append(el('small', {}, system.note));
      const fill = el('i');
      const score = el('span', { class: 'score' });
      const button = el('button', { type: 'button' }, place, UI.disc(i), name, el('span', { class: 'bar' }, fill), score);
      button.addEventListener('click', () => onPick(i));
      const node = el('li', {}, button);
      list.append(node);
      return { node, button, place, fill, score };
    });
    let order = rows.map((_, i) => i);

    // The rows stand still while one is pressed, so that a click or tap lands on the
    // row it began on. The pause lets the click arrive first.
    let isPressed = false;
    list.addEventListener('pointerdown', () => { isPressed = true; });
    for (const type of ['pointerup', 'pointercancel']) {
      window.addEventListener(type, () => {
        if (!isPressed) return;
        setTimeout(() => {
          isPressed = false;
          showYear();
        }, 60);
      });
    }

    // Puts the rows in a new order. The row with the focus is never taken out.
    function reorder(next) {
      const before = order;
      order = next;
      const focused = next.find((i) => rows[i].node.contains(document.activeElement)) ?? next[0];
      let passed = false;
      for (const i of next) {
        if (i === focused) passed = true;
        else if (passed) list.append(rows[i].node);
        else list.insertBefore(rows[i].node, rows[focused].node);
      }
      if (state.calm || !isSeen) return;
      const height = rows[0].node.offsetHeight;
      next.forEach((i, at) => {
        const from = (before.indexOf(i) - at) * height;
        if (from) rows[i].node.animate([{ transform: `translateY(${from}px)` }, { transform: 'none' }], { duration: 220, easing: 'ease-out' });
      });
    }

    function showYear() {
      if (isPressed) return;
      const year = Math.round(state.year);
      const scores = state.histories.map((record) => Model.scoreInYear(record, year, state.weights));
      const next = Model.ranking(scores);
      const level = scores[next[0]] === scores[next[next.length - 1]];
      heading.textContent = level ? `Year ${year}: all sixteen are level` : `Ranking in year ${year}`;
      next.forEach((i, at) => {
        rows[i].place.textContent = level ? '=' : at + 1;
        rows[i].score.textContent = UI.number(scores[i]);
        rows[i].fill.style.transform = `scaleX(${scores[i] / 100})`;
      });
      if (next.some((i, at) => i !== order[at])) reorder(next);
    }

    function showWeights() {
      dials.forEach((dial, i) => dial.set(state.weights[i]));
      document.getElementById('weights-note').hidden = state.weights.some((weight) => weight > 0);
    }

    function showSelected() {
      rows.forEach(({ node, button }, i) => {
        node.classList.toggle('selected', i === state.selected);
        node.classList.toggle('compared', i === state.compared);
        button.setAttribute('aria-current', i === state.selected);
      });
    }

    return { showYear, showWeights, showSelected };
  }

  return { create };
})();
