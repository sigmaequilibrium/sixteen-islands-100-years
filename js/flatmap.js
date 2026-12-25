'use strict';

/*
 * The map without WebGL: sixteen drawn tiles on a flat sea. It shows the same five
 * signals as the 3D map and answers the same calls, so that every control works.
 */
const FlatMap = (() => {
  const { svg, island } = Drawing;
  const CLOSEST = 1.4;
  const WIDE = 11.6, HIGH = 11.2; // the size of a tile, in map units
  const DIGIT = 1.95; // the size of its number

  function create(host, onPick) {
    const sheet = UI.el('div', { class: 'flat-sheet' });
    host.prepend(sheet); // below the year and the buttons
    const tiles = Systems.SYSTEMS.map((system, i) => {
      const drawing = island(i);
      const frame = svg('svg', { viewBox: `-5.8 -6.6 ${WIDE} ${HIGH}`, 'aria-hidden': 'true' });
      const marker = svg('g', { class: 'marker', transform: 'translate(-4.2 -4.8)' });
      svg('circle', { r: 1.65 }, marker);
      svg('text', { y: 0.7, 'text-anchor': 'middle', 'font-size': DIGIT }, marker).textContent = i + 1;
      frame.append(drawing.node, marker);
      const node = UI.el('button', { type: 'button', class: 'tile', 'aria-label': `Island ${i + 1}, ${system.name}` });
      node.append(frame);
      node.addEventListener('click', () => onPick(i));
      sheet.append(node);
      return { node, drawing };
    });
    const measures = {};
    let columns = 4;
    let closer = 1; // how much larger a tile is once the map has gone to it
    let look = { near: 0, i: 0 };

    // Enlarges the sheet around one tile, but never shows what lies beyond its edge.
    function fly(near, i) {
      look = { near, i };
      const scale = 1 + (closer - 1) * near;
      const aside = (at, count) => {
        const most = (scale - 1) / 2;
        return Math.min(most, Math.max(-most, (0.5 - (at + 0.5) / count) * scale)) * 100;
      };
      sheet.style.transform = `translate(${aside(i % columns, columns)}%, ${aside(Math.floor(i / columns), 16 / columns)}%) scale(${scale})`;
      sheet.style.setProperty('--shrink', Math.pow(scale, -0.7)); // the numbers grow less than the islands
      // From close by, the Tab key skips the islands that are out of the picture.
      tiles.forEach(({ node }, k) => { node.tabIndex = near > 0 && k !== i ? -1 : 0; });
    }

    // Four rows of four, or two rows of eight where that makes the tiles larger.
    // `top` and `bottom` are the pixels that the year and the buttons need.
    function resize(top, bottom) {
      const across = (host.clientWidth - 8) / WIDE;
      const down = (host.clientHeight - top - bottom) / HIGH;
      const unit = (count) => Math.min(across / count, (down * count) / 16);
      columns = unit(8) > unit(4) ? 8 : 4;
      const size = unit(columns); // the pixels in a map unit
      closer = (0.72 * Math.min(across, down)) / size;
      sheet.style.inset = `${top}px 4px ${bottom}px`;
      sheet.style.gridTemplate = `repeat(${16 / columns}, 1fr) / repeat(${columns}, 1fr)`;
      sheet.style.setProperty('--grow', Math.max(1, 13.5 / (DIGIT * size))); // no number is too small to read
      fly(look.near, look.i);
    }

    function pose(histories, year) {
      const from = Math.min(Model.YEARS - 1, Math.floor(year));
      tiles.forEach(({ node, drawing }, i) => {
        for (const m of Model.MEASURES) {
          const values = histories[i][m];
          measures[m] = values[from] + (values[from + 1] - values[from]) * (year - from);
        }
        const fall = Look.fallAt(histories[i].collapses, year);
        drawing.show(measures, fall);
        node.classList.toggle('collapsing', fall > 0.25);
      });
    }

    function mark(selected, compared) {
      tiles.forEach(({ node }, i) => {
        node.classList.toggle('selected', i === selected);
        node.classList.toggle('compared', i === compared);
        node.setAttribute('aria-pressed', i === selected);
      });
    }

    return {
      CLOSEST, fly, pose, mark, resize,
      show(on) { sheet.hidden = !on; },
      // There is nothing to spin or to redraw here.
      turn() {}, spin() {}, draw() {},
      tick: () => false,
    };
  }

  return { create };
})();
