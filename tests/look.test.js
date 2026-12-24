'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Look = require('../js/look.js');

const STEPS = Array.from({ length: 21 }, (_, i) => i * 5);
const rises = (values) => values.every((x, i) => i === 0 || x > values[i - 1]);
const falls = (values) => values.every((x, i) => i === 0 || x < values[i - 1]);

/* ---------- Five signals ---------- */

test('buildings grow with wealth', () => {
  for (const isTower of [true, false]) {
    assert.ok(rises(STEPS.map((wealth) => Look.buildingHeight(wealth, 40, isTower))));
  }
});

test('inequality raises a few towers over small houses, and leaves the average height alone', () => {
  const tower = STEPS.map((equality) => Look.buildingHeight(60, equality, true));
  const house = STEPS.map((equality) => Look.buildingHeight(60, equality, false));
  assert.ok(falls(tower) && rises(house));
  assert.equal(tower[20], house[20]);
  assert.ok(tower[0] > 9 * house[0]);
  const average = (i) => (Look.TOWERS * tower[i] + (Look.BUILDINGS - Look.TOWERS) * house[i]) / Look.BUILDINGS;
  for (let i = 0; i < 21; i++) assert.ok(Math.abs(average(i) - average(20)) < 1e-12);
});

test('the wall rises as freedom falls, and is gone at 100', () => {
  assert.ok(falls(STEPS.map(Look.wallHeight)));
  assert.equal(Look.wallHeight(100), 0);
});

test('nature adds trees, one at a time, and greens the land', () => {
  const trees = (nature) => Array.from({ length: Look.TREES }, (_, rank) => Look.treeSize(nature, rank)).reduce((sum, size) => sum + size, 0);
  assert.ok(rises(STEPS.map(trees)));
  assert.equal(trees(0), 0);
  assert.equal(trees(100), Look.TREES);
  assert.ok(falls(STEPS.map((nature) => { const [r, g] = Look.landColour(nature); return r - g; })));
});

test('the shore runs from red, where a system collapses, to gold', () => {
  const shore = (stability) => [...Look.shoreColour(stability)];
  assert.deepEqual(shore(12), [196, 34, 27]);
  assert.deepEqual(shore(0), shore(12));
  assert.deepEqual(shore(62), [247, 199, 72]);
  assert.deepEqual(shore(100), shore(62));
  assert.ok(rises([12, 20, 30, 40, 50, 62].map((stability) => shore(stability)[1])));
  // Written straight into a larger array, as the 3D map does.
  assert.deepEqual([...Look.shoreColour(12, Float32Array.of(1, 2, 3, 4, 5, 6), 3)], [1, 2, 3, 196, 34, 27]);
});

test('a collapse shows fully in its year and clears afterwards', () => {
  const shown = [49, 49.75, 50, 51, 53, 54, 60].map((year) => Look.fallAt([20, 50], year));
  assert.deepEqual(shown, [0, 0.5, 1, 0.75, 0.25, 0, 0]);
  assert.equal(Look.fallAt([50, 52], 52), 1);
  assert.equal(Look.fallAt([], 50), 0);
});

/* ---------- Sixteen islands ---------- */

// Whether a point lies on a piece, by its outline.
function isOn(piece, outline, x, z) {
  const dx = x - piece.x, dz = z - piece.z;
  const n = outline.length;
  const at = ((Math.atan2(dz, dx) / (2 * Math.PI) + 1) % 1) * n;
  const k = Math.floor(at) % n;
  return Math.hypot(dx, dz) <= outline[k] + (outline[(k + 1) % n] - outline[k]) * (at % 1) + 1e-6;
}

test('there are sixteen islands in a 4 by 4 grid, each with its own twelve buildings and twenty trees', () => {
  assert.equal(Look.ISLANDS.length, 16);
  assert.equal(new Set(Look.ISLANDS.map(({ x, z }) => `${x} ${z}`)).size, 16);
  Look.ISLANDS.forEach(({ pieces, buildings, trees }, i) => {
    assert.equal(buildings.length, 12, `island ${i + 1}`);
    assert.equal(buildings.filter(({ tower }) => tower).length, 3);
    assert.equal(trees.length, 20);
    assert.deepEqual(trees.map(({ rank }) => rank).sort((a, b) => a - b), trees.map((_, k) => k));
    for (const { x, z } of [...buildings, ...trees]) {
      assert.ok(pieces.some((piece) => isOn(piece, piece.land, x, z)), `something stands in the sea off island ${i + 1}`);
    }
  });
});

test('buildings have room, and every island has water around it', () => {
  const shores = Look.ISLANDS.map((island) => island.pieces.flatMap((piece) => Look.points(piece, piece.shore)));
  Look.ISLANDS.forEach((island, i) => {
    island.buildings.forEach((a, k) => {
      for (const b of island.buildings.slice(0, k)) {
        assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 0.8, `two buildings of island ${i + 1} stand in one another`);
      }
    });
    Look.ISLANDS.slice(0, i).forEach((other, k) => {
      let least = Infinity;
      for (const p of shores[i]) {
        for (const q of shores[k]) least = Math.min(least, Math.hypot(island.x + p.x - other.x - q.x, island.z + p.z - other.z - q.z));
      }
      // The ring around a selected island lies up to 0.68 off its shore.
      assert.ok(least > 1.35, `islands ${k + 1} and ${i + 1} are ${least.toFixed(2)} apart`);
    });
  });
});

test('no two islands have the same outline', () => {
  // The part of a fine grid that is covered by one island but not by the other.
  const cells = [];
  for (let x = -4.9; x < 5; x += 0.2) for (let z = -4.9; z < 5; z += 0.2) cells.push([x, z]);
  const covers = Look.ISLANDS.map(({ pieces }) => cells.map(([x, z]) => pieces.some((piece) => isOn(piece, piece.shore, x, z))));
  covers.forEach((a, i) => {
    for (let k = 0; k < i; k++) {
      const b = covers[k];
      const either = a.filter((on, c) => on || b[c]).length;
      const onlyOne = a.filter((on, c) => on !== b[c]).length;
      assert.ok(onlyOne / either > 0.15, `islands ${k + 1} and ${i + 1} look alike: ${(onlyOne / either).toFixed(2)}`);
    }
  });
});
