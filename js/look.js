'use strict';

/*
 * What an island looks like: sixteen shorelines, where things stand on them, and
 * how the five measures become heights, sizes and colours. The 3D scene, the flat
 * map and the drawings on the page all use it, so a number always looks the same.
 *
 * Lengths are in map units. x runs right, z runs towards the viewer, y runs up.
 */
const Look = (() => {
  const SPACING = 10; // between the centres of neighbouring islands
  const BUILDINGS = 12;
  const TOWERS = 3;
  const TREES = 20;
  const EDGE = 0.42; // height of the land at the wall
  const CROWN = 0.85; // height of the land in the middle
  const TURN = Math.PI * 2;

  /* ---------- Shorelines ---------- */

  // An island is one or more pieces of land. A piece has a centre and a list of
  // radii: the distance to the shore in evenly spaced directions, clockwise from
  // the right as seen on a map. A smooth curve joins them.
  const piece = (x, z, ...radii) => ({ x, z, radii });
  const SHORES = [
    /*  1 harbour   */ [piece(0, 0, 4.4, 4.0, 1.9, 1.7, 3.6, 4.4, 4.3, 4.0, 4.1, 4.3, 4.2, 3.9, 4.0, 4.3, 4.4, 4.3)],
    /*  2 square    */ [piece(0, 0, 3.5, 3.8, 4.8, 3.8, 3.5, 3.8, 4.8, 3.8, 3.5, 3.8, 4.8, 3.8, 3.5, 3.8, 4.8, 3.8)],
    /*  3 oval      */ [piece(0, 0, 4.8, 4.3, 3.5, 3.0, 2.9, 3.0, 3.5, 4.3, 4.8, 4.3, 3.5, 3.0, 2.9, 3.0, 3.5, 4.3)],
    /*  4 slab      */ [piece(0, 0, 2.9, 3.2, 4.2, 4.6, 4.3, 4.6, 4.2, 3.2, 2.9, 3.2, 4.2, 4.6, 4.3, 4.6, 4.2, 3.2)],
    /*  5 diamond   */ [piece(0, 0, 4.8, 3.65, 3.25, 3.65, 4.65, 3.65, 3.25, 3.65, 4.8, 3.65, 3.25, 3.65, 4.65, 3.65, 3.25, 3.65)],
    /*  6 drop      */ [piece(0, 0.7, 3.4, 3.4, 3.5, 3.5, 3.5, 3.5, 3.5, 3.4, 3.4, 3.2, 3.0, 3.4, 5.0, 3.4, 3.0, 3.2)],
    /*  7 star      */ [piece(0, 0, 3.0, 4.7, 3.0, 4.9, 3.0, 4.7, 3.0, 4.8, 3.0, 4.8)],
    /*  8 fragments */ [
      piece(-1.4, -1.0, 2.9, 2.6, 2.5, 2.7, 2.8, 2.5, 2.8, 2.7),
      piece(2.9, 1.0, 1.7, 1.9, 1.6, 1.6, 1.8, 1.5),
      piece(-0.5, 3.3, 1.8, 1.4, 1.5, 1.7, 1.4, 1.5),
      piece(2.7, -3.0, 1.4, 1.5, 1.3, 1.5, 1.4),
    ],
    /*  9 petals    */ [piece(0, 0, 4.4, 3.0, 4.6, 3.0, 4.6, 3.0, 4.4, 3.0, 4.6, 3.0, 4.6, 3.0)],
    /* 10 circle    */ [piece(0, 0, 4.1, 4.1, 4.1, 4.1, 4.1, 4.1, 4.1, 4.1)],
    /* 11 clover    */ [piece(0.15, 0, 2.4, 4.3, 4.3, 2.4, 4.3, 4.3, 2.4, 4.4, 4.4)],
    /* 12 bean      */ [piece(0, -0.3, 4.9, 4.7, 4.1, 3.6, 3.5, 3.6, 4.1, 4.7, 4.9, 4.5, 4.0, 2.3, 1.7, 2.3, 4.0, 4.5)],
    /* 13 islets    */ [
      piece(0, -3.1, 1.75, 1.75, 1.75, 1.75), piece(2.95, -0.96, 1.75, 1.75, 1.75, 1.75),
      piece(1.82, 2.51, 1.75, 1.75, 1.75, 1.75), piece(-1.82, 2.51, 1.75, 1.75, 1.75, 1.75),
      piece(-2.95, -0.96, 1.75, 1.75, 1.75, 1.75),
    ],
    /* 14 chain     */ [
      piece(0, 0, 2.1, 2.1, 2.1, 2.1),
      piece(-3.05, 3.0, 1.85, 1.85, 1.85, 1.85),
      piece(3.05, -3.0, 1.85, 1.85, 1.85, 1.85),
    ],
    /* 15 crescent  */ [piece(-1.2, 0, 1.6, 1.9, 3.5, 4.75, 4.3, 3.7, 3.3, 3.0, 2.9, 3.0, 3.3, 3.7, 4.3, 4.75, 3.5, 1.9)],
    /* 16 eight     */ [piece(0, 0, 4.8, 4.5, 3.5, 2.1, 1.7, 2.1, 3.5, 4.5, 4.8, 4.5, 3.5, 2.1, 1.7, 2.1, 3.5, 4.5)],
  ];

  // The distance from a centre to the curve through its radii (Catmull-Rom).
  function curve(radii, angle) {
    const n = radii.length;
    const at = ((angle / TURN) % 1 + 1) % 1 * n;
    const k = Math.floor(at);
    const t = at - k;
    const a = radii[(k + n - 1) % n], b = radii[k % n], c = radii[(k + 1) % n], d = radii[(k + 2) % n];
    return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  }

  // The same outline moved inwards by `gap`, so that it keeps that distance to every
  // point of the shore. For each direction: the last point before the ray from the
  // centre comes closer than `gap` to any shore point.
  function inset(shore, gap) {
    const n = shore.length;
    return shore.map((_, i) => {
      let reach = Infinity;
      for (let k = 0; k < n; k++) {
        const between = ((k - i) / n) * TURN;
        const aside = shore[k] * Math.sin(between);
        const along = shore[k] * Math.cos(between);
        if (along > 0 && Math.abs(aside) < gap) reach = Math.min(reach, along - Math.sqrt(gap * gap - aside * aside));
      }
      return Math.max(0.05, reach);
    });
  }

  // The corners of an outline, `out` further from the middle of its piece.
  const points = (piece, radii, out = 0) => radii.map((r, i) => {
    const angle = (i / radii.length) * TURN;
    return { x: piece.x + (r + out) * Math.cos(angle), z: piece.z + (r + out) * Math.sin(angle) };
  });

  const areaOf = (radii) => radii.reduce((sum, r) => sum + r * r, 0) * (Math.PI / radii.length);

  /* ---------- Where things stand ---------- */

  // Spreads `count` points evenly over an outline, from the middle outwards.
  function spread(radii, count) {
    const n = radii.length;
    const upTo = [0];
    radii.forEach((r, i) => upTo.push(upTo[i] + r * r));
    const points = [];
    for (let k = 0; k < count; k++) {
      const share = ((k + 0.5) * 0.6180339887) % 1 * upTo[n];
      let i = 0;
      while (upTo[i + 1] < share) i++;
      const at = i + (share - upTo[i]) / (radii[i] * radii[i]);
      const angle = (at / n) * TURN;
      const r = curve(radii, angle) * Math.sqrt((k + 0.5) / count);
      points.push({ x: r * Math.cos(angle), z: r * Math.sin(angle) });
    }
    return points;
  }

  // Pushes neighbours apart until houses have room, and keeps everything on the land.
  function makeRoom(points, houses, radii) {
    for (let round = 0; round < 60; round++) {
      for (let i = 0; i < points.length; i++) {
        for (let k = 0; k < i; k++) {
          const a = points[i], b = points[k];
          const dx = a.x - b.x, dz = a.z - b.z;
          const apart = Math.hypot(dx, dz) || 0.001;
          const room = i < houses ? 0.92 : k < houses ? 0.7 : 0.55;
          if (apart >= room) continue;
          const push = (room - apart) / apart / 4;
          a.x += dx * push; a.z += dz * push;
          b.x -= dx * push; b.z -= dz * push;
        }
      }
      for (const p of points) {
        const reach = curve(radii, Math.atan2(p.z, p.x)) / Math.hypot(p.x, p.z);
        if (reach < 1) { p.x *= reach; p.z *= reach; }
      }
    }
    return points;
  }

  // Shares `total` things between pieces by their area.
  function shareOut(total, areas) {
    const all = areas.reduce((sum, a) => sum + a, 0);
    const counts = areas.map((a) => Math.floor((total * a) / all));
    const order = areas.map((a, i) => i).sort((i, j) => (total * areas[j]) / all % 1 - (total * areas[i]) / all % 1);
    for (let i = 0; counts.reduce((sum, c) => sum + c, 0) < total; i++) counts[order[i]]++;
    return counts;
  }

  // Straight stretches of wall along an outline.
  function wallAlong(piece) {
    const corners = points(piece, piece.land);
    return corners.map((a, i) => {
      const b = corners[(i + 1) % corners.length];
      return { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, dx: b.x - a.x, dz: b.z - a.z };
    });
  }

  function build(shoreline, index) {
    const pieces = shoreline.map(({ x, z, radii }) => {
      const mean = radii.reduce((sum, r) => sum + r, 0) / radii.length;
      const sides = mean > 2.4 ? 40 : 22;
      const shore = Array.from({ length: sides }, (_, i) => curve(radii, (i / sides) * TURN));
      const beach = Math.min(0.82, mean * 0.28);
      return { x, z, shore, land: inset(shore, beach), town: inset(shore, beach + 0.42), beach };
    });
    const areas = pieces.map((p) => areaOf(p.town));
    const houses = shareOut(BUILDINGS, areas);
    const woods = shareOut(TREES, areas);
    const island = {
      x: (index % 4 - 1.5) * SPACING,
      z: (Math.floor(index / 4) - 1.5) * SPACING,
      pieces, buildings: [], trees: [], walls: [],
    };
    pieces.forEach((p, k) => {
      const ground = (x, z) => {
        const angle = Math.atan2(z, x);
        return CROWN + (EDGE - CROWN) * Math.min(1, Math.hypot(x, z) / curve(p.land, angle));
      };
      makeRoom(spread(p.town, houses[k] + woods[k]), houses[k], p.town).forEach(({ x, z }, i) => {
        const place = { x: p.x + x, z: p.z + z, y: ground(x, z), nth: i };
        (i < houses[k] ? island.buildings : island.trees).push(place);
      });
      island.walls.push(...wallAlong(p));
    });
    // The towers are the innermost buildings, one piece after the other.
    island.buildings.sort((a, b) => a.nth - b.nth).forEach((b, i) => { b.tower = i < TOWERS; });
    // Trees disappear in a scattered order, not from one side.
    island.trees.forEach((t, i) => { t.rank = (i * 7) % TREES; });
    return island;
  }

  const ISLANDS = SHORES.map(build);

  /* ---------- From numbers to looks ---------- */

  const clamp01 = (x) => Math.min(1, Math.max(0, x));

  // Wealth sets the average height. Inequality moves height from the nine houses to
  // the three towers and leaves the average alone.
  function buildingHeight(wealth, equality, tower) {
    const gap = 1 - equality / 100;
    return (0.35 + 0.021 * wealth) * (tower ? 1 + 2.1 * gap : 1 - 0.7 * gap);
  }

  const wallHeight = (freedom) => 2.3 * Math.pow(1 - freedom / 100, 1.5);

  // 0 for a missing tree, 1 for a grown one. Every 5 points of nature add a tree.
  const treeSize = (nature, rank) => clamp01((nature / 100) * TREES - rank);

  // How much of a collapse to show, from 0 to 1: it builds up in the half year
  // before the collapse and clears over the four years after it.
  function fallAt(collapses, year) {
    let most = 0;
    for (let i = 0; i < collapses.length; i++) {
      const since = year - collapses[i];
      if (since > -0.5 && since < 4) most = Math.max(most, since < 0 ? 1 + 2 * since : 1 - since / 4);
    }
    return most;
  }

  // Mixes a list of [position, r, g, b] stops into `out`, starting at `at`. `out` is always
  // a Float32Array: with a second kind of array, every number stored here would take
  // memory of its own, and the 3D map comes here for each island in each frame.
  function mix(stops, value, out, at) {
    let i = 1;
    while (i < stops.length - 1 && value > stops[i][0]) i++;
    const from = stops[i - 1], to = stops[i];
    const t = clamp01((value - from[0]) / (to[0] - from[0]));
    for (let c = 0; c < 3; c++) out[at + c] = from[c + 1] + (to[c + 1] - from[c + 1]) * t;
    return out;
  }

  // Red at 12, where a system collapses. Gold from 62 up.
  const SHORE = [[12, 196, 34, 27], [36, 236, 122, 44], [62, 247, 199, 72]];
  const LAND = [[0, 168, 148, 120], [45, 152, 163, 92], [100, 74, 156, 78]];
  const shoreColour = (stability, out = new Float32Array(3), at = 0) => mix(SHORE, stability, out, at);
  const landColour = (nature, out = new Float32Array(3), at = 0) => mix(LAND, nature, out, at);

  return {
    SPACING, BUILDINGS, TOWERS, TREES, EDGE, CROWN, ISLANDS, points,
    buildingHeight, wallHeight, treeSize, fallAt, shoreColour, landColour,
  };
})();

if (typeof module === 'object') module.exports = Look;
