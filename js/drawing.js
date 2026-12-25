'use strict';

/*
 * One island drawn as SVG, seen from the front and above. The flat map is made of
 * sixteen of these, and "How to read an island" uses them for its examples.
 */
const Drawing = (() => {
  const NS = 'http://www.w3.org/2000/svg';
  const DEPTH = 0.74; // how much of a length away from the viewer is seen
  const RISE = 0.7; // how much of a height is seen

  function svg(tag, attributes = {}, parent) {
    const node = document.createElementNS(NS, tag);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    if (parent) parent.append(node);
    return node;
  }

  const fix = (n) => n.toFixed(2);
  const css = (rgb) => `rgb(${rgb.map(Math.round).join(' ')})`;

  // A closed outline around a piece, `out` units beyond the given radii.
  const outline = (piece, radii, out, y) => `${Look.points(piece, radii, out)
    .map((p, i) => `${i ? 'L' : 'M'}${fix(p.x)} ${fix(p.z * DEPTH - y * RISE)}`).join('')}Z`;

  // Splits the wall of a piece into the stretch behind the houses and the one in front.
  function wallStretches(piece) {
    const corners = Look.points(piece, piece.land).map(({ x, z }) => [x, z * DEPTH - Look.EDGE * RISE]);
    const half = corners.length / 2;
    return { front: corners.slice(0, half + 1), back: [...corners.slice(half), corners[0]] };
  }

  const wallPath = (points, height) => {
    const base = points.map(([x, y], i) => `${i ? 'L' : 'M'}${fix(x)} ${fix(y)}`).join('');
    const top = points.slice().reverse().map(([x, y]) => `L${fix(x)} ${fix(y - height * RISE)}`).join('');
    return `${base}${top}Z`;
  };

  function island(index) {
    const { pieces, buildings, trees } = Look.ISLANDS[index];
    const node = svg('g', { class: 'island' });
    const shores = [], lands = [], walls = [], houses = [], woods = [];

    for (const p of pieces) svg('path', { class: 'shallow', d: outline(p, p.shore, 0.75, 0) }, node);
    for (const p of pieces.slice().sort((a, b) => a.z - b.z)) {
      shores.push(svg('path', { d: outline(p, p.shore, 0, 0) }, node));
      lands.push(svg('path', { d: outline(p, p.land, 0, Look.EDGE) }, node));
      const { front, back } = wallStretches(p);
      walls.push({ points: back, path: svg('path', { class: 'wall-back' }, node) });
      const inside = (thing) => Math.hypot(thing.x - p.x, thing.z - p.z) < Math.max(...p.land);
      const standing = [
        ...buildings.filter(inside).map((b) => ({ ...b, house: true })),
        ...trees.filter(inside),
      ].sort((a, b) => a.z - b.z);
      for (const thing of standing) {
        const place = svg('g', { transform: `translate(${fix(thing.x)} ${fix(thing.z * DEPTH - thing.y * RISE)})` }, node);
        if (thing.house) {
          const body = svg('g', {}, place);
          svg('path', { class: 'house', d: 'M-.36 0H.1V-1H-.36Z' }, body);
          svg('path', { class: 'house-shade', d: 'M.1 0H.36V-1H.1Z' }, body);
          const roof = svg('g', {}, place);
          svg('path', { class: 'roof', d: 'M-.46 0L-.04-.5L.12.04Z' }, roof);
          svg('path', { class: 'roof-shade', d: 'M.46 0L-.04-.5L.12.04Z' }, roof);
          houses.push({ tower: thing.tower, side: houses.length % 2 ? 1 : -1, body, roof });
        } else {
          const tree = svg('g', {}, place);
          svg('path', { class: 'trunk', d: 'M-.06 0H.06V-.35H-.06Z' }, tree);
          svg('path', { class: 'crown', d: 'M-.36-.3L-.24-.78L.02-.98L.28-.76L.36-.32L.04-.16Z' }, tree);
          woods.push({ rank: thing.rank, size: -1, tree });
        }
      }
      walls.push({ points: front, path: svg('path', { class: 'wall-front' }, node) });
    }
    const smoke = svg('g', { class: 'smoke' }, node);
    for (const [x, y, r] of [[0, -1.9, 0.5], [0.35, -2.7, 0.75], [1, -3.6, 1], [2, -4.5, 1.2]]) svg('circle', { cx: x, cy: y, r }, smoke);

    // Shows five measures. `fall` runs from 0 to 1: how much of a collapse to show.
    function show({ wealth, equality, freedom, stability, nature }, fall = 0) {
      const shore = css(Look.shoreColour(stability + (Model.COLLAPSE_BELOW - stability) * fall));
      const land = css(Look.landColour(nature));
      for (const s of shores) s.setAttribute('fill', shore);
      for (const l of lands) l.setAttribute('fill', land);
      const wall = Look.wallHeight(freedom);
      for (const w of walls) w.path.setAttribute('d', wallPath(w.points, wall));
      for (const h of houses) {
        const height = Look.buildingHeight(wealth, equality, h.tower) * RISE * (1 - 0.6 * fall);
        const lean = fall * 0.3 * h.side;
        h.body.setAttribute('transform', `matrix(1 0 ${fix(-lean * height)} ${fix(height)} 0 0)`);
        h.roof.setAttribute('transform', `translate(${fix(lean * height)} ${fix(-height)})`);
      }
      for (const w of woods) {
        const size = Look.treeSize(nature, w.rank);
        if (size === w.size) continue;
        w.size = size;
        w.tree.setAttribute('transform', `scale(${fix(size)})`);
      }
      smoke.setAttribute('opacity', fix(fall));
    }

    return { node, show };
  }

  return { svg, island, outline };
})();
