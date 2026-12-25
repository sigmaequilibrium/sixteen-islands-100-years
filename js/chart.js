'use strict';

/*
 * The 100-year chart: the score of the selected system, and of a compared one, with
 * the collapses marked. A cursor follows the timeline. A pointer over the chart
 * reads any other year.
 */
const Chart = (() => {
  const { svg } = Drawing;
  const HEIGHT = 216;
  const PAD = { left: 32, right: 8, top: 10, bottom: 26 };
  const ROLES = ['compared', 'selected']; // the selected line lies on top
  const CROSS = 'M-5-5L5 5M5-5L-5 5';

  function create(host, onRead) {
    const root = svg('svg', { class: 'chart', height: HEIGHT, role: 'img' });
    host.append(root);
    const grid = svg('g', { class: 'grid' }, root);
    const eventTicks = svg('path', { class: 'events' }, root);
    const lines = ROLES.map((role) => svg('path', { class: `line ${role}` }, root));
    const crosses = svg('g', { class: 'crosses' }, root);
    const rule = svg('line', { class: 'cursor', y1: PAD.top, y2: HEIGHT - PAD.bottom }, root);
    const dots = ROLES.map((role) => svg('circle', { class: role, r: 5 }, root));

    let width = 0;
    let data = null; // { selected, compared, collapses, events }
    let year = 0;
    let reading = null; // the year under the pointer

    const x = (at) => PAD.left + ((width - PAD.left - PAD.right) * at) / 100;
    const y = (score) => HEIGHT - PAD.bottom - ((HEIGHT - PAD.top - PAD.bottom) * score) / 100;
    const point = (at, score) => `${x(at).toFixed(1)} ${y(score).toFixed(1)}`;

    function drawGrid() {
      grid.replaceChildren();
      for (const step of [0, 25, 50, 75, 100]) {
        svg('line', { x1: PAD.left, x2: width - PAD.right, y1: y(step), y2: y(step) }, grid);
        svg('text', { x: PAD.left - 7, y: y(step) + 4.5, 'text-anchor': 'end' }, grid).textContent = step;
        const anchor = step === 0 ? 'start' : step === 100 ? 'end' : 'middle';
        svg('text', { x: x(step), y: HEIGHT - 5, 'text-anchor': anchor }, grid).textContent = step === 0 ? 'Year 0' : step;
      }
    }

    function drawLines() {
      ROLES.forEach((role, i) => {
        const scores = data[role] || [];
        lines[i].setAttribute('d', scores.map((score, at) => `${at ? 'L' : 'M'}${point(at, score)}`).join(''));
      });
      eventTicks.setAttribute('d', data.events.map((at) => `M${point(at, 0)}v-6`).join(''));
      crosses.replaceChildren(...data.collapses.map((at) => {
        const cross = svg('g', { transform: `translate(${point(at, data.selected[at])})` });
        svg('path', { class: 'ring', d: CROSS }, cross);
        svg('path', { d: CROSS }, cross);
        return cross;
      }));
    }

    function drawCursor() {
      const at = reading ?? year;
      rule.setAttribute('x1', x(at));
      rule.setAttribute('x2', x(at));
      ROLES.forEach((role, i) => {
        dots[i].style.display = data[role] ? '' : 'none';
        if (data[role]) dots[i].setAttribute('transform', `translate(${point(at, data[role][at])})`);
      });
      onRead(at);
    }

    function draw() {
      if (!width || !data) return;
      drawLines();
      drawCursor();
    }

    function read(event) {
      const at = (event.clientX - root.getBoundingClientRect().left - PAD.left) / (width - PAD.left - PAD.right);
      reading = Math.round(Math.min(1, Math.max(0, at)) * 100);
      drawCursor();
    }
    function stopReading() {
      reading = null;
      drawCursor();
    }
    root.addEventListener('pointerdown', read);
    root.addEventListener('pointermove', read);
    root.addEventListener('pointerleave', stopReading);
    root.addEventListener('pointercancel', stopReading);

    new ResizeObserver(() => {
      if (host.clientWidth === width) return;
      width = host.clientWidth;
      root.setAttribute('viewBox', `0 0 ${width} ${HEIGHT}`);
      drawGrid();
      draw();
    }).observe(host);

    return {
      show(next, description) {
        data = next;
        root.setAttribute('aria-label', description);
        draw();
      },
      showYear(next) {
        year = next;
        if (width && data) drawCursor();
      },
    };
  }

  return { create };
})();
