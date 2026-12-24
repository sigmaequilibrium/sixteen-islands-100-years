'use strict';

/* The two panels that stay the same all century: the key to the map, and the three
 * invented systems with their main risks. */
const NotePanels = (() => {
  const { el, disc } = UI;
  const { svg, island, outline } = Drawing;
  const { SYSTEMS } = Systems;

  // An ordinary island. Each example in the key changes one of its measures.
  const ORDINARY = { wealth: 45, equality: 70, freedom: 72, stability: 70, nature: 60 };
  const KEY = [
    ['Wealth', 'Taller buildings mean more wealth.', { wealth: 5 }, { wealth: 100 }],
    ['Equality', 'Even heights mean equality. A few towers over small houses mean a wide gap.', { equality: 5 }, { equality: 95 }],
    ['Freedom', 'The wall rises as freedom falls.', { freedom: 5 }, { freedom: 95 }],
    ['Stability', 'The shore is gold when an island is stable, and red when it is near collapse.', { stability: 14 }, { stability: 90 }],
    ['Nature', 'More trees and greener land mean healthier nature.', { nature: 5 }, { nature: 95 }],
  ];
  const EXAMPLE = 9; // the round island

  function picture(measures, fall) {
    const drawing = island(EXAMPLE);
    drawing.show({ ...ORDINARY, ...measures }, fall);
    const frame = svg('svg', { viewBox: '-5.1 -5.3 10.2 9.4', 'aria-hidden': 'true' });
    frame.append(drawing.node);
    return frame;
  }

  function drawKey() {
    const row = (name, text, ...pictures) => el('li', {}, el('p', {}, el('strong', {}, name), ` ${text}`), ...pictures);
    document.getElementById('key').append(
      ...KEY.map(([name, text, low, high]) => row(name, text, picture(low), picture(high))),
      row('Collapse', 'When stability falls below 12, houses give way and smoke rises. The island then rebuilds.', picture({}, 0), picture({}, 1)),
    );
  }

  // The outline of an island as a small chart, to find it on the map.
  function chartlet(i) {
    const frame = svg('svg', { viewBox: '-5.8 -4.5 11.6 9', class: 'chartlet', 'aria-hidden': 'true' });
    const { pieces } = Look.ISLANDS[i];
    for (const p of pieces) svg('path', { class: 'shallow', d: outline(p, p.shore, 0.7, 0) }, frame);
    for (const p of pieces) svg('path', { class: 'land', d: outline(p, p.shore, 0, 0) }, frame);
    return frame;
  }

  function listInvented(onVisit) {
    SYSTEMS.forEach((system, i) => {
      if (!system.risk) return;
      const button = el('button', { type: 'button' }, 'See island ', disc(i));
      button.setAttribute('aria-label', `See island ${i + 1}, ${system.name}`);
      button.addEventListener('click', () => onVisit(i));
      document.getElementById('invented').append(el('li', {},
        chartlet(i),
        el('div', {},
          el('h3', {}, system.name),
          el('p', {}, system.about),
          el('p', {}, el('strong', {}, 'Main risk: '), system.risk[0].toLowerCase() + system.risk.slice(1)),
          button)));
    });
  }

  return { drawKey, listInvented };
})();
