'use strict';

/*
 * Opens the page in a real browser and uses it: straight from disk, and in one test
 * from a web address. Run it with: npm run test:browser
 */

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const Model = require('../js/model.js');
const { SYSTEMS, ASSUMPTIONS, MEASURES } = require('../js/systems.js');

const ROOT = path.join(__dirname, '..', '/');
const HERE = pathToFileURL(ROOT).href;
const INDEX = `${HERE}index.html`;
const SITE = 'https://islands.example/sixteen-islands-100-years/'; // a web address, answered from ROOT
const TINY_PHONE = { width: 320, height: 568 };
const SMALL_PHONE = { width: 360, height: 740 };
const PHONE = { width: 390, height: 844 };
const SIDEWAYS = { width: 844, height: 390 }; // the same phone
const TABLET = { width: 768, height: 1024 };
const LARGE_TABLET = { width: 1024, height: 1366 };
const LOW = { width: 1000, height: 560 }; // the smallest window with the map beside the text
const DESKTOP = { width: 1280, height: 800 };
const SIZES = [TINY_PHONE, SMALL_PHONE, PHONE, SIDEWAYS, TABLET, LARGE_TABLET, LOW, DESKTOP];
// And for people who have set their browser to larger letters. 16 pixels is usual.
const LAYOUTS = [...SIZES, { ...SMALL_PHONE, letters: 24 }, { ...TABLET, letters: 24 }];
const label = ({ width, height, letters }) => `${width}x${height}${letters ? ` with letters of ${letters} pixels` : ''}`;

let browser; // draws WebGL in software, so that it works on any machine
let plainBrowser; // has no WebGL at all

before(async () => {
  browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  plainBrowser = await chromium.launch({ args: ['--disable-3d-apis'] });
});
after(async () => {
  await browser?.close();
  await plainBrowser?.close();
});

// Opens the page and hands it to `use`. Afterwards there must have been no error
// and no request to anything but the files beside index.html.
async function open({ size = PHONE, hash = '', calm = false, density = 1, graphics = 'WebGL 2', isOnline = false }, use) {
  const isPhone = Math.min(size.width, size.height) < 500;
  const context = await (graphics === 'none' ? plainBrowser : browser).newContext({
    viewport: { width: size.width, height: size.height },
    deviceScaleFactor: density,
    isMobile: isPhone,
    hasTouch: isPhone,
    reducedMotion: calm ? 'reduce' : 'no-preference',
  });
  if (isOnline) {
    await context.route(`${SITE}**`, (route) => {
      const file = new URL(route.request().url()).pathname.slice(new URL(SITE).pathname.length);
      return route.fulfill({ path: path.join(ROOT, file || 'index.html') });
    });
  }
  const problems = [];
  const page = await context.newPage();
  page.on('pageerror', (error) => problems.push(error.stack));
  page.on('console', (message) => { if (message.type() === 'error') problems.push(message.text()); });
  page.on('request', (request) => { if (![isOnline ? SITE : HERE, 'data:', 'blob:'].some((start) => request.url().startsWith(start))) problems.push(`request: ${request.url()}`); });
  if (graphics === 'WebGL 1') {
    await page.addInitScript(() => {
      const { getContext } = HTMLCanvasElement.prototype;
      HTMLCanvasElement.prototype.getContext = function only(kind, ...rest) {
        return kind === 'webgl2' ? null : getContext.call(this, kind, ...rest);
      };
    });
  }
  try {
    await page.goto((isOnline ? SITE : INDEX) + hash);
    if (size.letters) await page.addStyleTag({ content: `:root { font-size: ${size.letters}px }` });
    // The map takes its final size in the first frame after the font has arrived.
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(done)); });
    });
    await use(page);
    assert.deepEqual(problems, []);
  } finally {
    await context.close();
  }
}

/* ---------- Things a person does ---------- */

const text = (page, selector) => page.locator(selector).innerText();
const finished = (page) => page.waitForFunction(() => !App.state.playing);
const scrolled = (page) => page.evaluate(() => window.scrollY);

// Waits until ten frames in a row have changed nothing, however long a frame takes on
// this machine: the map was not drawn, the page did not scroll, no transition ran.
// Returns how often the map has been drawn so far.
const rest = (page) => page.evaluate(() => new Promise((done, fail) => {
  const drawn = () => App.map.stats?.().frames;
  let last = '', still = 0, tries = 0;
  (function look() {
    const now = `${drawn()} ${window.scrollY}`;
    const isMoving = document.getAnimations().some((animation) => animation.playState === 'running');
    still = now === last && !isMoving ? still + 1 : 0;
    last = now;
    if (still === 10) done(drawn());
    else if (++tries > 400) fail(new Error('the page does not come to rest'));
    else requestAnimationFrame(look);
  })();
}));
const setSlider = (page, selector, value) => page.locator(selector).evaluate((input, to) => {
  input.value = to;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}, value);
const rankingOrder = (page) => page.locator('#ranking .name').evaluateAll((names) => names.map((name) => name.firstChild.textContent));

// Where on the screen the number of an island is.
const markerOf = (page, i) => page.evaluate((k) => {
  const box = document.getElementById('scene').getBoundingClientRect();
  const { marker } = App.map.boxes()[k];
  return { x: box.left + marker.x, y: box.top + marker.y };
}, i);

async function tapIsland(page, i) {
  const { x, y } = await markerOf(page, i);
  await page.touchscreen.tap(x, y);
}

// A finger that lands on an element, `from` of the way along it, and moves. It may slip
// `aside` first. The browser decides whether that scrolls the page.
async function swipe(page, selector, across, down, from = 0.5, aside = 0) {
  const box = await page.locator(selector).boundingBox();
  const x = box.x + box.width * from, y = box.y + box.height / 2;
  const client = await page.context().newCDPSession(page);
  const touch = (type, ...touchPoints) => client.send('Input.dispatchTouchEvent', { type, touchPoints });
  await touch('touchStart', { x, y });
  if (aside) await touch('touchMove', { x: x + aside, y });
  for (let step = 1; step <= 12; step++) {
    await touch('touchMove', { x: x + aside + (across * step) / 12, y: y + (down * step) / 12 });
    await page.waitForTimeout(16);
  }
  await touch('touchEnd');
  await client.detach();
}

/* ---------- What a person sees ---------- */

const near = (actual, expected, most, what) => assert.ok(Math.abs(actual - expected) <= most, `${what} is ${actual}, and should be ${expected}`);
const minus = '\u2212';
const number = (x) => (Math.abs(x) < 0.05 ? '0.0' : x.toFixed(1).replace('-', minus));
const signed = (x) => (x >= 0.05 ? '+' : '') + number(x);
const averageOf = (measures, weights) => {
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  return MEASURES.reduce((sum, { key }, i) => sum + weights[i] * measures[key], 0) / total;
};
const centuryOf = (seed) => {
  const events = Model.drawEvents(seed);
  return SYSTEMS.map(({ assumptions }, i) => Model.history(seed, i, assumptions, events));
};
const inYear = (record, year) => Object.fromEntries(MEASURES.map(({ key }) => [key, record[key][year]]));

// The averages over the 200 centuries, for each variant: { system, assumptions }.
function runTrials(variants, weights) {
  const job = Model.trials(variants, weights);
  while (job.next());
  return job.summary();
}

// How much of a picture has which colour, from 0 to 1, and how far down the first roof is.
const coloursIn = (page, picture) => page.evaluate(async (data) => {
  const image = new Image();
  image.src = `data:image/png;base64,${data}`;
  await image.decode();
  const pen = new OffscreenCanvas(image.width, image.height).getContext('2d');
  pen.drawImage(image, 0, 0);
  const { data: bytes } = pen.getImageData(0, 0, image.width, image.height);
  const pixels = image.width * image.height;
  const seen = { gold: 0, red: 0, trees: 0, grass: 0, wall: 0, smoke: 0, roof: 1 };
  for (let i = 0; i < pixels; i++) {
    const [r, g, b] = [bytes[i * 4], bytes[i * 4 + 1], bytes[i * 4 + 2]];
    const light = Math.max(r, g, b), colour = light - Math.min(r, g, b);
    if (r > 150 && g > 0.62 * r && b < 0.62 * r) seen.gold += 1 / pixels;
    if (r > 110 && g < 0.35 * r && b < 0.35 * r) seen.red += 1 / pixels;
    if (g > r + 14 && g > b + 14) seen[r < 80 ? 'trees' : 'grass'] += 1 / pixels;
    if (light < 125 && colour < 26) seen.wall += 1 / pixels;
    if (light > 125 && light < 200 && colour < 30) seen.smoke += 1 / pixels;
    if (b > g + 18 && b > r + 26) seen.roof = Math.min(seen.roof, i / pixels);
  }
  return Object.fromEntries(Object.entries(seen).map(([name, part]) => [name, Number(part.toFixed(3))]));
}, picture.toString('base64'));

// What has to change in the picture of an island when one measure goes from low to high,
// and when it collapses.
const SIGNALS = [
  ['wealth', 'the towers should be taller', (low, high) => low.roof - high.roof > 0.1],
  ['equality', 'the towers should be lower', (low, high) => high.roof - low.roof > 0.1],
  ['freedom', 'the wall should be lower', (low, high) => low.wall > 3 * high.wall],
  ['stability', 'the shore should go from red to gold', (low, high) => low.red > 0.03 && low.gold < 0.01 && high.gold > 0.03 && high.red < 0.01],
  ['nature', 'there should be more trees and greener land', (low, high) => high.trees > 5 * low.trees && high.grass > 1.2 * low.grass],
  ['collapse', 'the shore should be red, the houses lower, and there should be smoke', (before, after) => (
    before.red < 0.01 && after.red > 0.03 && after.roof - before.roof > 0.05 && after.smoke - before.smoke > 0.02)],
];

// `take(name, step)` gives the picture for the low (0) or the high (1) value of a measure.
async function checkSignals(page, take) {
  for (const [name, what, holds] of SIGNALS) {
    const low = await coloursIn(page, await take(name, 0));
    const high = await coloursIn(page, await take(name, 1));
    assert.ok(holds(low, high), `${name}: ${what}. Low: ${JSON.stringify(low)}. High: ${JSON.stringify(high)}`);
  }
}

// Puts made-up numbers on the map: an ordinary island 3, in the back row, with one measure
// low or high. The others stay flat, so that nothing covers it.
const poseIsland = (page, name, step) => page.evaluate(([key, isHigh]) => {
  const century = (measures, collapses = []) => ({
    ...Object.fromEntries(Object.entries(measures).map(([measure, value]) => [measure, new Float64Array(101).fill(value)])), collapses,
  });
  const ordinary = { wealth: 45, equality: 70, freedom: 72, stability: 70, nature: 60 };
  const shown = key === 'collapse'
    ? century(ordinary, isHigh ? [50] : [])
    : century({ ...ordinary, [key]: isHigh ? 95 : key === 'stability' ? 14 : 5 });
  const others = century({ ...ordinary, wealth: 0, freedom: 100 });
  App.map.pose(App.state.histories.map((_, i) => (i === 2 ? shown : others)), 50);
  App.map.draw();
}, [name, step === 1]);

/* ---------- Playback ---------- */

test('opens from disk, plays by itself and stops in year 100', { timeout: 120000 }, () => open({ size: DESKTOP }, async (page) => {
  assert.ok(await page.evaluate(() => App.state.playing && App.state.year < 50), 'it should start by itself');
  await page.locator('input[name="speed"][value="10"]').check({ force: true });
  await page.waitForFunction(() => { const year = Number(document.getElementById('year-now').textContent); return year > 20 && year < 95; });
  await page.waitForFunction(() => document.getElementById('year-now').textContent === '100', null, { timeout: 90000 });
  await finished(page);
  assert.equal(await text(page, '#play'), 'Replay');
  assert.equal(await page.locator('#year').inputValue(), '100');
  assert.equal(await text(page, '#ranking-year'), 'Ranking in year 100');
  assert.match(await text(page, '.news'), /^Year 95 Technology boom\.$/);
  assert.ok(await page.evaluate(() => [...document.fonts].some((font) => font.family.includes('Radio Canada') && font.status === 'loaded')));
}));

test('pauses, scrubs and starts again', () => open({ size: DESKTOP }, async (page) => {
  await page.click('#play');
  assert.equal(await text(page, '#play'), 'Play');
  const year = await text(page, '#year-now');
  await page.waitForTimeout(400);
  assert.equal(await text(page, '#year-now'), year, 'the year should stand still');
  await setSlider(page, '#year', 28);
  assert.equal(await text(page, '#year-now'), '28');
  assert.equal(await text(page, '.news'), 'Year 28 Corruption scandal. Islands 4, 5 and 6 collapse.');
  await page.focus('#year');
  await page.keyboard.press('ArrowRight');
  assert.equal(await text(page, '#year-now'), '29');
  await page.click('#play');
  await page.waitForFunction(() => Number(document.getElementById('year-now').textContent) > 30);
}));

test('slow, normal and fast play 2, 4 and 10 years a second', () => open({ calm: true }, async (page) => {
  await page.locator('#limits-title').scrollIntoViewIfNeeded(); // the map is not drawn then, which is quicker
  await rest(page);
  // From here on, time passes only when the test says so. An ordinary click would wait for it.
  await page.clock.install();
  const press = (locator) => locator.evaluate((node) => node.click());
  for (const [name, speed] of [['Slow', 2], ['Normal', 4], ['Fast', 10]]) {
    await press(page.getByLabel(name, { exact: true }));
    await setSlider(page, '#year', 0);
    await press(page.locator('#play'));
    await page.clock.runFor(1000);
    const from = await page.evaluate(() => App.state.year);
    await page.clock.runFor(5000);
    near(await page.evaluate(() => App.state.year) - from, 5 * speed, 0.3, `the way in five seconds at ${name}`);
    await press(page.locator('#play'));
  }
}));

test('with reduced motion it opens on year 100, at rest', () => open({ calm: true }, async (page) => {
  assert.equal(await text(page, '#year-now'), '100');
  assert.equal(await page.evaluate(() => App.state.playing), false);
  await page.click('#new-history');
  assert.equal(await text(page, '#year-now'), '100');
  assert.equal(await page.evaluate(() => App.state.playing), false);
}));

test('a new history is another century, from the start', () => open({ size: DESKTOP }, async (page) => {
  await setSlider(page, '#year', 100);
  const before = await page.evaluate(() => App.state.events.map((event) => event && event.kind).join());
  await page.click('#new-history');
  assert.ok(await page.evaluate(() => App.state.year < 50 && App.state.playing));
  assert.notEqual(await page.evaluate(() => App.state.events.map((event) => event && event.kind).join()), before);
}));

/* ---------- The map ---------- */

test('tapping an island, and tapping it in the ranking, both fly to it', () => open({ calm: true }, async (page) => {
  await tapIsland(page, 6);
  assert.equal(await text(page, '#caption-name'), 'Libertarianism');
  assert.equal(await page.locator('#selected').inputValue(), '6');
  assert.equal(await page.evaluate(() => App.map.near), 1);

  await page.locator('#ranking button', { hasText: 'Fascism' }).tap();
  assert.equal(await text(page, '#caption-name'), 'Fascism');
  assert.equal(await page.evaluate(() => App.map.near), 1);
  const map = await page.locator('#map').boundingBox();
  assert.ok(map.y >= -1 && map.y < 200, `the map should be back on screen, and is at ${map.y}`);

  await page.click('#zoom-all');
  assert.equal(await page.evaluate(() => App.map.near), 0);
  await page.click('#zoom-in');
  assert.ok(await page.evaluate(() => App.map.near > 0));
  await page.click('#zoom-out');
  assert.equal(await page.evaluate(() => App.map.near), 0);

  // Every marker can be hit.
  for (let i = 0; i < 16; i++) {
    await tapIsland(page, i);
    assert.equal(await page.evaluate(() => App.state.selected), i);
    await page.click('#zoom-all');
  }
}));

test('swiping sideways spins the map, and swiping up scrolls the page', () => open({ calm: true }, async (page) => {
  const before = await markerOf(page, 0);
  await swipe(page, '#scene', 150, 0);
  await rest(page);
  const yaw = await page.evaluate(() => App.map.yaw);
  assert.ok(yaw > 0.5, `a swipe to the right should turn the map, and turned it by ${yaw}`);
  const after = await markerOf(page, 0);
  assert.ok(Math.hypot(after.x - before.x, after.y - before.y) > 30, 'the islands should have moved');
  assert.equal(await scrolled(page), 0);

  await swipe(page, '#scene', 0, -200);
  await rest(page);
  assert.ok(await scrolled(page) > 120, `the page should scroll, and is at ${await scrolled(page)}`);
  assert.ok(Math.abs(await page.evaluate(() => App.map.yaw) - yaw) < 0.1);
  assert.equal(await page.evaluate(() => App.state.selected), 0, 'a swipe is not a tap');
}));

test('dragging with a mouse spins the map, and a click flies to an island', () => open({ size: DESKTOP, calm: true }, async (page) => {
  const from = await markerOf(page, 9);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 200, from.y, { steps: 8 });
  await page.mouse.up();
  assert.ok(await page.evaluate(() => App.map.yaw) > 0.5);
  assert.equal(await page.evaluate(() => App.state.selected), 0, 'a drag is not a click');
  const { x, y } = await markerOf(page, 9);
  await page.mouse.click(x, y);
  assert.equal(await text(page, '#caption-name'), 'Communist ideal');
  assert.equal(await page.evaluate(() => App.map.near), 1);
}));

test('the arrow keys spin the map, and plus, minus and zero zoom', () => open({ size: DESKTOP, calm: true }, async (page) => {
  await page.focus('#map');
  await page.keyboard.press('ArrowRight');
  assert.ok(await page.evaluate(() => App.map.yaw) > 0.1);
  await page.keyboard.press('+');
  assert.ok(await page.evaluate(() => App.map.near) > 0.3);
  await page.keyboard.press('0');
  assert.equal(await page.evaluate(() => App.map.near), 0);
}));

for (const size of LAYOUTS) {
  test(`all sixteen islands fit at ${label(size)}, and no marker covers another`, () => open({ size, calm: true, hash: '#with=2' }, async (page) => {
    const found = await page.evaluate(() => {
      const canvas = document.getElementById('scene');
      const top = document.getElementById('log').offsetHeight - 1;
      const bottom = canvas.clientHeight - document.getElementById('foot').offsetHeight + 1;
      const next = Model.randomStream(1, 0);
      const always = (x) => new Float64Array(101).fill(x);
      const problems = [];
      const check = (histories, what) => {
        App.map.pose(histories, 50);
        const boxes = App.map.boxes();
        boxes.forEach((a, i) => {
          if (a.left < 0 || a.right > canvas.clientWidth || a.bottom > bottom || a.marker.y - a.marker.radius < top) problems.push(`${what}: island ${i + 1} sticks out`);
          if (a.marker.digits < 13) problems.push(`${what}: number ${i + 1} is ${a.marker.digits} pixels high`);
          for (const b of boxes.slice(0, i)) {
            if (Math.hypot(a.marker.x - b.marker.x, a.marker.y - b.marker.y) < a.marker.radius + b.marker.radius) problems.push(`${what}: marker ${i + 1} covers another`);
          }
        });
      };
      for (let turn = 0; turn < 24; turn++) {
        check(App.state.histories, `turn ${turn}`);
        // The harshest mix: huge towers next to islands with nothing on them.
        const extreme = () => always(next() < 0.5 ? 0 : 100);
        check(Array.from({ length: 16 }, () => ({
          wealth: extreme(), equality: extreme(), freedom: extreme(), stability: extreme(), nature: extreme(), collapses: next() < 0.3 ? [50] : [],
        })), `extremes, turn ${turn}`);
        App.map.turn(Math.PI / 12);
      }
      return problems;
    });
    assert.deepEqual(found, []);
  }));
}

test('the 3D map shows the five signals and a collapse', () => open({ size: DESKTOP, calm: true }, async (page) => {
  await page.evaluate(() => App.map.fly(1, 2, true));
  await checkSignals(page, async (name, step) => {
    await poseIsland(page, name, step);
    const clip = await page.evaluate(() => {
      const { left, right, top, bottom } = App.map.boxes()[2];
      const canvas = document.getElementById('scene').getBoundingClientRect();
      const above = 1.1 * (bottom - top); // room for towers and smoke
      return { x: canvas.x + left, y: canvas.y + top - above, width: right - left, height: bottom - top + above };
    });
    return page.screenshot({ clip });
  });
}));

test('the map stands beside the text on a wide window, and above it on a tall one', () => open({ size: DESKTOP, calm: true }, async (page) => {
  for (const [size, isBeside] of [[DESKTOP, true], [LOW, true], [LARGE_TABLET, false], [TABLET, false], [PHONE, false]]) {
    await page.setViewportSize(size);
    await rest(page);
    const map = await page.locator('#map').boundingBox();
    assert.equal(map.width < size.width - 1, isBeside, `at ${label(size)} the map is ${map.width} wide`);
    // The camera has taken its new place. Asked to find it once more, it stays there.
    const [places, again] = await page.evaluate(() => {
      const read = () => App.map.boxes().map(({ marker }) => `${marker.x.toFixed(1)} ${marker.y.toFixed(1)}`);
      const now = read();
      App.map.turn(0);
      return [now, read()];
    });
    assert.deepEqual(places, again, `the camera at ${label(size)}`);
  }
}));

test('a change of size never shows an empty map', () => open({ size: DESKTOP, calm: true }, async (page) => {
  // This observer is younger than the one of the page. So it runs after it, right
  // before the browser paints, and sees what a person would see.
  await page.evaluate(() => {
    window.seen = [];
    new ResizeObserver(() => {
      const gl = App.map.context;
      const middle = new Uint8Array(4);
      gl.readPixels(gl.drawingBufferWidth / 2, gl.drawingBufferHeight / 2, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, middle);
      window.seen.push(middle[0] + middle[1] + middle[2] > 0);
    }).observe(document.getElementById('map'));
  });
  await page.waitForFunction(() => window.seen.length === 1);
  for (const size of [{ width: 1240, height: 780 }, PHONE, DESKTOP]) {
    const before = await page.evaluate(() => window.seen.length);
    await page.setViewportSize(size);
    await page.waitForFunction((n) => window.seen.length > n, before);
  }
  assert.ok((await page.evaluate(() => window.seen.slice(1))).every(Boolean));
}));

test('stays within the budget, and rests when nothing changes', () => open({ density: 3 }, async (page) => {
  const drawings = () => page.evaluate(() => App.map.stats().frames);
  await page.waitForFunction(() => App.map.stats().frames > 3);
  const { calls, triangles } = await page.evaluate(() => App.map.stats());
  assert.ok(calls > 5 && calls <= 60, `${calls} draw calls`);
  assert.ok(triangles > 10000 && triangles <= 250000, `${triangles} triangles`);
  assert.ok(await page.evaluate(() => { const canvas = document.getElementById('scene'); return canvas.width === 2 * canvas.clientWidth; }), 'twice the pixels are enough');

  // Off screen, the century goes on without drawing.
  await page.locator('#limits-title').scrollIntoViewIfNeeded();
  const offScreen = await rest(page);
  const year = await page.evaluate(() => App.state.year);
  assert.ok(year < 97, 'nothing should be drawn off screen, not even until the century is over');
  await page.waitForFunction((from) => App.state.year > from + 2, year);
  assert.equal(await drawings(), offScreen, 'nothing should be drawn off screen');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForFunction((n) => App.map.stats().frames > n, offScreen);

  // Paused, the water settles and then nothing is drawn.
  await page.click('#play');
  const paused = await rest(page);
  await page.waitForTimeout(600);
  assert.equal(await drawings(), paused, 'nothing should be drawn while nothing changes');

  // In a hidden tab, nothing is drawn even while playing.
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    document.getElementById('play').click();
  });
  await page.waitForTimeout(500);
  assert.equal(await drawings(), paused, 'nothing should be drawn in a hidden tab');
}));

test('the map moves on without making anything new in memory', () => open({ calm: true }, async (page) => {
  // The browser counts what the scripts ask for. That is more in the first rounds, until
  // it has compiled them for speed.
  const client = await page.context().newCDPSession(page);
  const FRAMES = 1500;
  let bytes = Infinity;
  for (let round = 0; round < 20 && bytes > 100; round++) {
    await client.send('HeapProfiler.startSampling', { samplingInterval: 128, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
    await page.evaluate((frames) => {
      for (let i = 0; i < frames; i++) {
        App.map.pose(App.state.histories, (i * 0.0613) % 100);
        App.map.tick(0.016, true);
        App.map.turn(0.001);
      }
    }, FRAMES);
    const { profile } = await client.send('HeapProfiler.stopSampling');
    const ours = ({ callFrame, selfSize, children }) => (callFrame.url.startsWith(`${HERE}js/`) ? selfSize : 0) + children.reduce((sum, child) => sum + ours(child), 0);
    bytes = ours(profile.head) / FRAMES;
  }
  assert.ok(bytes <= 100, `${bytes.toFixed(0)} bytes a frame`);
}));

test('goes on without the graphics context, and picks it up again', () => open({ calm: true, hash: '#seed=2&island=12' }, async (page) => {
  const picture = async () => (await page.locator('#map').screenshot()).toString('base64');
  await rest(page);
  const before = await picture();
  await page.evaluate(() => {
    window.lost = document.getElementById('scene').getContext('webgl2').getExtension('WEBGL_lose_context');
    window.lost.loseContext();
  });
  await page.waitForSelector('.tile');
  await page.locator('.tile').nth(3).tap();
  assert.equal(await text(page, '#caption-name'), 'Soviet-style communism');
  await page.click('#zoom-all');
  await page.selectOption('#selected', '11');

  await page.evaluate(() => window.lost.restoreContext());
  await page.waitForSelector('.tile', { state: 'hidden' });
  await rest(page);
  const share = await page.evaluate(async (pictures) => {
    const pixels = await Promise.all(pictures.map(async (data) => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const pen = canvas.getContext('2d');
      pen.drawImage(image, 0, 0);
      return pen.getImageData(0, 0, image.width, image.height).data;
    }));
    let different = 0;
    for (let i = 0; i < pixels[0].length; i += 4) {
      if ([0, 1, 2].some((c) => Math.abs(pixels[0][i + c] - pixels[1][i + c]) > 12)) different++;
    }
    return different / (pixels[0].length / 4);
  }, [before, await picture()]);
  assert.ok(share < 0.01, `the map should look as before, and ${Math.round(share * 100)}% of it does not`);
}));

/* ---------- Sliders ---------- */

const DIALS = [...MEASURES.map(({ key }) => `weight-${key}`), ...ASSUMPTIONS.map((_, i) => `assumption-${i}`)];
const settings = (page) => page.evaluate(() => ({
  year: App.state.year,
  weights: App.state.weights.join(),
  assumptions: App.state.assumptions.join(),
  shown: [...document.querySelectorAll('input[type="range"]')].map((slider) => slider.value).join(),
}));
const toMiddle = (page, id) => page.locator(`#${id}`).evaluate((node) => node.scrollIntoView({ block: 'center' }));

// Where a slider stands, from 0 to 1.
const standOf = (page, id) => page.locator(`#${id}`).evaluate((slider) => slider.value / slider.max);

test('a finger that lands on a slider and scrolls the page changes nothing', () => open({ calm: true }, async (page) => {
  await setSlider(page, '#year', 40);
  const before = await settings(page);
  const swipes = ['year', ...DIALS].map((id) => ({ id, aside: 0 }));
  for (const { id, aside } of [...swipes, { id: 'year', aside: -12 }, { id: 'weight-freedom', aside: -12 }]) {
    await toMiddle(page, id);
    const from = await scrolled(page);
    await swipe(page, `#${id}`, 5, -200, 0.95, aside);
    await rest(page);
    assert.ok(await scrolled(page) > from + 100, `the page should scroll from ${id}`);
    assert.deepEqual(await settings(page), before, `after a swipe over ${id} that began ${aside} pixels aside`);
  }

  // While the years go by, they go on from where they were.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator('input[name="speed"][value="2"]').check({ force: true });
  await page.click('#play');
  await swipe(page, '#year', 5, -200, 0.95);
  await page.waitForFunction((from) => window.scrollY > 100 && App.state.year > from + 1, before.year);
  assert.ok(await page.evaluate(() => App.state.playing && App.state.year < 80), 'the century should go on');

  // Firefox puts the slider back by itself when it takes the touch, and reports that as input.
  await page.locator('#year').evaluate((slider) => {
    const from = slider.value;
    const finger = (type) => slider.dispatchEvent(new PointerEvent(type, { pointerType: 'touch' }));
    const moveTo = (value) => {
      slider.value = value;
      slider.dispatchEvent(new Event('input'));
    };
    finger('pointerdown');
    moveTo(95);
    finger('pointercancel');
    moveTo(from);
  });
  assert.ok(await page.evaluate(() => App.state.playing && App.state.year < 90), 'the century should go on in Firefox too');
}));

test('a tap and a sideways drag do move a slider', () => open({ calm: true }, async (page) => {
  for (const id of ['year', 'weight-freedom', 'assumption-3']) {
    await toMiddle(page, id);
    const box = await page.locator(`#${id}`).boundingBox();
    await page.touchscreen.tap(box.x + 0.8 * box.width, box.y + box.height / 2);
    near(await standOf(page, id), 0.8, 0.07, `${id} after a tap`);
    await swipe(page, `#${id}`, -0.5 * box.width, 0, 0.8);
    near(await standOf(page, id), 0.3, 0.07, `${id} after a drag`);
  }
  const { year, weights, assumptions, shown } = await settings(page);
  const [shownYear, ...dials] = shown.split(',').map(Number);
  assert.equal(year, shownYear);
  assert.equal(weights, dials.slice(0, 5).join());
  assert.equal(assumptions.split(',').slice(0, 7).join(), dials.slice(5).join());
}));

test('a mouse can catch every slider anywhere, also on its coloured line', () => open({ size: DESKTOP, calm: true }, async (page) => {
  for (const id of ['year', ...DIALS]) {
    await toMiddle(page, id);
    const slider = page.locator(`#${id}`);
    await setSlider(page, `#${id}`, id === 'year' ? 90 : 9);
    const covered = await slider.evaluate((node) => {
      const { left, right, top, bottom } = node.getBoundingClientRect();
      let points = 0;
      for (let y = top + 0.5; y < bottom; y++) for (let x = left + 1; x < right; x += 5) if (document.elementFromPoint(x, y) !== node) points++;
      return points;
    });
    assert.equal(covered, 0, `${covered} points of ${id} are covered`);
    const box = await slider.boundingBox();
    await page.mouse.click(box.x + 0.3 * box.width, box.y + box.height / 2);
    near(await standOf(page, id), 0.3, 0.05, `${id} after a click`);
  }
}));

test('a slider stays under the finger while its own value, or the year, changes', () => open({ size: SMALL_PHONE, calm: true, hash: '#island=8' }, async (page) => {
  // Not every browser makes up for text that grows above. So this one may not either.
  await page.addStyleTag({ content: '* { overflow-anchor: none !important; }' });
  for (const id of DIALS) {
    await toMiddle(page, id);
    const moved = await page.locator(`#${id}`).evaluate(async (slider) => {
      const put = async (node, value) => {
        node.value = value;
        node.dispatchEvent(new Event('input', { bubbles: true }));
        await new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(done)); });
        return slider.getBoundingClientRect().top;
      };
      const usual = slider.value;
      const tops = [slider.getBoundingClientRect().top];
      for (const value of [0, 3, 7, 10, usual]) tops.push(await put(slider, value));
      for (const year of [0, 25, 50, 75, 100]) tops.push(await put(document.getElementById('year'), year));
      return Math.max(...tops) - Math.min(...tops);
    });
    assert.ok(moved < 1, `${id} moved by ${moved} pixels`);
  }
}));

/* ---------- Panels ---------- */

test('the bars, the ranking and the chart show the numbers of the model', () => open({ size: DESKTOP, calm: true, hash: '#seed=2&weights=1-2-3-4-5&island=5&with=12' }, async (page) => {
  const weights = [1, 2, 3, 4, 5], year = 73;
  const records = centuryOf(2);
  const selected = records[4], compared = records[11];
  const scoreOf = (record, at) => averageOf(inYear(record, at), weights);
  await setSlider(page, '#year', year);

  // Five bars, their numbers, and the marks of the compared system.
  const bars = await page.locator('#bars li').evaluateAll((rows) => rows.map((row) => {
    const track = row.querySelector('.bar').getBoundingClientRect();
    const [bar, mark] = ['i', 'b'].map((part) => row.querySelector(part).getBoundingClientRect());
    const at = (x) => (100 * (x - track.left)) / track.width;
    return { words: [row.firstChild.textContent, row.querySelector('.value').textContent], from: at(bar.left), to: at(bar.right), mark: at(mark.left + mark.width / 2) };
  }));
  MEASURES.forEach(({ key, name }, i) => {
    assert.deepEqual(bars[i].words, [name, String(Math.round(selected[key][year]))]);
    near(bars[i].from, 0, 0.5, `the start of the bar of ${key}`);
    near(bars[i].to, selected[key][year], 0.5, `the bar of ${key}`);
    near(bars[i].mark, compared[key][year], 0.5, `the mark on ${key}`);
  });
  assert.deepEqual(selected.collapses, [28, 73]);
  assert.equal(await text(page, '#collapses'), '2 collapses so far, in years 28 and 73.');

  // The ranking: order, scores and bars.
  const rows = await page.locator('#ranking li').evaluateAll((all) => all.map((row) => {
    const [track, bar] = ['.bar', '.bar i'].map((part) => row.querySelector(part).getBoundingClientRect());
    return { words: ['.place', '.disc', '.score'].map((part) => row.querySelector(part).textContent), from: bar.left - track.left, part: (100 * bar.width) / track.width };
  }));
  const scores = records.map((record) => scoreOf(record, year));
  SYSTEMS.map((_, i) => i).sort((a, b) => scores[b] - scores[a]).forEach((i, place) => {
    assert.deepEqual(rows[place].words, [String(place + 1), String(i + 1), number(scores[i])]);
    near(rows[place].from, 0, 0.5, `the start of the bar of system ${i + 1}`);
    near(rows[place].part, scores[i], 0.5, `the bar of system ${i + 1}`);
  });

  // The chart, read against its own grid.
  const chart = await page.locator('#chart svg').evaluate((svg) => {
    const get = (node, ...names) => names.map((name) => Number(node.getAttribute(name)));
    const lines = [...svg.querySelectorAll('.grid line')].map((line) => get(line, 'x1', 'x2', 'y1'));
    const [[left, right, bottom]] = lines, top = lines[4][2];
    const read = (x, y) => [(100 * (x - left)) / (right - left), (100 * (bottom - y)) / (bottom - top)];
    const line = (role) => svg.querySelector(`.line.${role}`).getAttribute('d').slice(1).split('L').map((pair) => read(...pair.split(' ').map(Number)));
    return {
      labels: [...svg.querySelectorAll('.grid text')].map((label) => [label.textContent, ...get(label, 'x', 'y')]),
      left, right, top, bottom,
      selected: line('selected'),
      compared: line('compared'),
      crosses: [...svg.querySelectorAll('.crosses g')].map((cross) => read(...cross.getAttribute('transform').match(/[\d.]+/g).map(Number))),
      cursor: read(get(svg.querySelector('.cursor'), 'x1')[0], 0)[0],
    };
  });
  assert.ok(chart.top < chart.bottom);
  for (const [label, y] of [['0', chart.bottom], ['100', chart.top]]) {
    assert.ok(chart.labels.some(([words, x, at]) => words === label && x < chart.left && Math.abs(at - y) < 8), `${label} should stand beside its line`);
  }
  for (const [role, record] of [['selected', selected], ['compared', compared]]) {
    assert.equal(chart[role].length, 101);
    chart[role].forEach(([x, y], at) => {
      near(x, at, 0.1, `the place of year ${at} on the ${role} line`);
      near(y, scoreOf(record, at), 0.1, `the ${role} line in year ${at}`);
    });
  }
  assert.equal(chart.crosses.length, 2);
  selected.collapses.forEach((at, k) => {
    near(chart.crosses[k][0], at, 0.1, 'the year of a cross');
    near(chart.crosses[k][1], scoreOf(selected, at), 0.1, 'the score of a cross');
  });
  near(chart.cursor, year, 0.1, 'the cursor');
  assert.equal(await text(page, '#chart-year'), `Year ${year}`);
  assert.deepEqual((await page.locator('#legend li').allInnerTexts()).map((item) => item.replace(/\s+/g, ' ').trim()), [
    `State capitalism ${number(scoreOf(selected, year))}`, `Commonwealth Model ${number(scoreOf(compared, year))}`,
  ]);
}));

test('the chronicle and the 200 centuries show the numbers of the model', () => open({ size: DESKTOP, calm: true, hash: '#seed=2&weights=1-2-3-4-5&island=5' }, async (page) => {
  const weights = [1, 2, 3, 4, 5];
  await page.click('#chronicle-more');
  const entries = await page.locator('#chronicle li:visible').evaluateAll((all) => all.map((entry) => (
    ['.when', '.what strong', '.what span', '.effect'].map((part) => entry.querySelector(part).textContent))));
  const log = centuryOf(2)[4].log.slice().reverse();
  assert.equal(entries.length, log.length);
  log.forEach(({ year, kind, change }, k) => {
    const [when, title, detail, effect] = entries[k];
    assert.deepEqual([when, title === 'Collapse', effect], [String(year), kind === 'collapse', signed(averageOf(change, weights))]);
    for (const { key, name } of MEASURES) {
      if (kind === 'collapse' && key === 'stability') continue; // told in words
      const isTold = detail.toLowerCase().includes(`${name.toLowerCase()} ${signed(change[key])}`);
      assert.equal(isTold, Math.abs(change[key]) >= 0.05, `${key} changed by ${change[key]} in year ${year}: "${detail}"`);
    }
  });

  await page.click('#luck-run');
  await page.waitForFunction(() => document.getElementById('luck-status').textContent.startsWith('Done'));
  const shown = await page.locator('#luck-table tbody tr').evaluateAll((all) => all.map((row) => {
    const track = row.querySelector('.range').getBoundingClientRect();
    const [line, mark] = ['.range i', '.range b'].map((part) => row.querySelector(part).getBoundingClientRect());
    const at = (x) => (100 * (x - track.left)) / track.width;
    return { words: [...row.cells].map((cell) => cell.innerText.replace(/\s+/g, ' ').trim()), low: at(line.left), high: at(line.right), average: at(mark.left + mark.width / 2) };
  }));
  const results = runTrials(SYSTEMS.map(({ assumptions }, system) => ({ system, assumptions })), weights).map((result, i) => ({ ...result, i }));
  results.sort((a, b) => b.average - a.average).forEach(({ i, average, low, high, collapses }, k) => {
    assert.deepEqual(shown[k].words, [`${i + 1} ${SYSTEMS[i].name}`, number(average), collapses.toFixed(1), `${number(low)} to ${number(high)}`]);
    near(shown[k].low, low, 0.5, `the low end for system ${i + 1}`);
    near(shown[k].high, high, 0.5, `the high end for system ${i + 1}`);
    near(shown[k].average, average, 0.5, `the mark for system ${i + 1}`);
  });
}));

test('the page stays where it is when rows change places', () => open({ size: DESKTOP, calm: true }, async (page) => {
  for (let row = 0; row < 8; row++) {
    await setSlider(page, '#year', 100);
    await page.locator('#ranking li').nth(row).evaluate((node) => window.scrollBy(0, node.getBoundingClientRect().top - 10));
    await rest(page);
    const from = await scrolled(page);
    await setSlider(page, '#year', 3);
    await rest(page);
    assert.equal(await scrolled(page), from, `with row ${row + 1} at the top`);
  }
}));

test('a weight reorders the ranking, and a focused row keeps the focus', () => open({ size: DESKTOP, calm: true }, async (page) => {
  const before = await rankingOrder(page);
  assert.equal(before[0], 'Commonwealth Model');
  await page.focus('#weight-wealth');
  for (let press = 0; press < 5; press++) await page.keyboard.press('ArrowRight');
  for (const measure of ['equality', 'freedom', 'stability', 'nature']) {
    await page.focus(`#weight-${measure}`);
    await page.keyboard.press('Home');
  }
  const after = await rankingOrder(page);
  assert.notDeepEqual(after, before);
  assert.deepEqual([...after].sort(), [...before].sort());
  const wealth = await page.evaluate(() => Systems.SYSTEMS.map(({ name }, i) => ({ name, x: App.state.histories[i].wealth[100] })).sort((a, b) => b.x - a.x).map(({ name }) => name));
  assert.deepEqual(after, wealth, 'with one weight left, the ranking follows that measure');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'weight-nature');

  // Rows move around the one with the focus while the years go by.
  const row = page.locator('#ranking button', { hasText: 'State capitalism' });
  await row.focus();
  const orders = new Set();
  for (const year of [0, 20, 40, 60, 80, 100]) {
    await setSlider(page, '#year', year);
    orders.add((await rankingOrder(page)).join());
    assert.ok(await row.evaluate((node) => node === document.activeElement), `the focus was lost in year ${year}`);
  }
  assert.ok(orders.size > 2);
}));

test('the rows stand still while one is pressed, so a click lands where it began', () => open({ size: DESKTOP, calm: true }, async (page) => {
  await setSlider(page, '#year', 3);
  const row = page.locator('#ranking li').nth(7);
  await row.scrollIntoViewIfNeeded();
  const { x, y } = await row.boundingBox();
  const before = await rankingOrder(page);
  await page.mouse.move(x + 150, y + 20);
  await page.mouse.down();
  await page.evaluate(() => document.getElementById('play').click());
  await page.waitForFunction(() => App.state.year > 20);
  assert.deepEqual(await rankingOrder(page), before);
  await page.mouse.up();
  assert.equal(await text(page, '#caption-name'), before[7]);
  await page.waitForFunction(() => document.getElementById('ranking-year').textContent !== 'Ranking in year 3');
  assert.notDeepEqual(await rankingOrder(page), before, 'the order should catch up afterwards');
}));

test('with all weights at 0 the page says that it uses the plain average', () => open({ size: DESKTOP, calm: true }, async (page) => {
  assert.ok(await page.locator('#weights-note').isHidden());
  const scores = await page.locator('#ranking .score').allInnerTexts();
  for (const measure of ['wealth', 'equality', 'freedom', 'stability', 'nature']) await setSlider(page, `#weight-${measure}`, 0);
  assert.ok(await page.locator('#weights-note').isVisible());
  assert.deepEqual(await page.locator('#ranking .score').allInnerTexts(), scores);
}));

test('an assumption changes one island only, and can be reset', () => open({ size: DESKTOP, calm: true, hash: '#island=7' }, async (page) => {
  await page.evaluate(() => { window.before = App.state.histories.slice(); });
  const same = () => page.evaluate(() => App.state.histories.map((history, i) => history.stability.join() === window.before[i].stability.join()));
  await page.focus('#assumption-3');
  await page.keyboard.press('End');
  assert.deepEqual(await same(), Array.from({ length: 16 }, (_, i) => i !== 6));
  assert.equal(await text(page, '#changed'), '1 number changed.');
  await page.waitForFunction(() => location.hash.includes('a7=8-2-9-10-7-3-2'));
  await page.click('#reset');
  assert.ok((await same()).every(Boolean));
  assert.equal(await text(page, '#changed'), 'These are the original numbers.');
  await page.waitForFunction(() => !location.hash.includes('a7='));
}));

test('a second system can be drawn beside the selected one', () => open({ size: DESKTOP, calm: true, hash: '#island=14' }, async (page) => {
  const line = page.locator('#chart .line.compared');
  assert.equal(await line.getAttribute('d'), '');
  await page.selectOption('#compared', '1');
  assert.equal((await line.getAttribute('d')).split('L').length, 101, 'one point for each year');
  assert.match(await text(page, '#legend'), /The Relay\s+67\.6\s+Social democracy\s+69\.6/);
  // It stays while other islands are visited, and steps aside for itself.
  await page.selectOption('#selected', '4');
  assert.match(await text(page, '#legend'), /State capitalism[\s\S]*Social democracy/);
  await page.selectOption('#selected', '1');
  assert.doesNotMatch(await text(page, '#legend'), /Social democracy[\s\S]*Social democracy/);
  // Collapses are marked on the line of the selected system.
  await page.selectOption('#selected', '5');
  assert.equal(await page.locator('#chart .crosses g').count(), 5);
  // A pointer over the chart reads another year.
  await page.locator('#chart svg').hover({ position: { x: 32, y: 60 } });
  assert.equal(await text(page, '#chart-year'), 'Year 0');
}));

test('the chronicle tells what each event did, up to the current year', () => open({ size: DESKTOP, calm: true, hash: '#seed=2&island=6' }, async (page) => {
  const entries = page.locator('#chronicle li:visible');
  await setSlider(page, '#year', 10);
  assert.equal(await entries.count(), 0);
  assert.ok(await page.locator('#chronicle-empty').isVisible());
  await setSlider(page, '#year', 28);
  const size = (year) => page.evaluate((at) => App.state.events[at].size.toFixed(1), year);
  const titles = (await entries.allInnerTexts()).map((entry) => entry.split('\n').slice(0, 2).join(' '));
  assert.deepEqual(titles, [
    '28 Collapse', `28 Corruption scandal, size ${await size(28)}`, `23 Long drought, size ${await size(23)}`, `22 War threat, size ${await size(22)}`,
  ]);
  await setSlider(page, '#year', 100);
  assert.equal(await entries.count(), 6);
  await page.click('#chronicle-more');
  assert.equal(await entries.count(), 22);
}));

test('shows which assumption matters most, the largest changes first', () => open({ size: DESKTOP, calm: true, hash: '#island=5' }, async (page) => {
  const { assumptions } = SYSTEMS[4];
  const withStep = (i, to) => ({ system: 4, assumptions: assumptions.map((value, k) => (k === i ? to : value)) });
  const [base, ...steps] = runTrials([{ system: 4, assumptions }, ...assumptions.flatMap((value, i) => [withStep(i, value - 1), withStep(i, value + 1)])], [5, 5, 5, 5, 5]).map(({ average }) => average);
  const expected = ASSUMPTIONS.map(({ name }, i) => ({ name, now: assumptions[i], changes: [steps[2 * i] - base, steps[2 * i + 1] - base] }))
    .sort((a, b) => Math.abs(b.changes[0]) + Math.abs(b.changes[1]) - Math.abs(a.changes[0]) - Math.abs(a.changes[1]));
  const largest = Math.max(...expected.flatMap(({ changes }) => changes.map(Math.abs)));
  assert.notEqual(largest, Math.max(...expected[0].changes.map(Math.abs)), 'the largest single change should belong to another assumption here');

  await page.locator('#steps-panel').scrollIntoViewIfNeeded();
  await page.waitForFunction(() => document.querySelectorAll('#steps li').length === 7 && !document.querySelector('#steps.stale'));
  const shown = await page.locator('#steps li').evaluateAll((rows) => rows.map((row) => ({
    words: [row.querySelector('strong').textContent, row.querySelector('small').textContent],
    steps: [...row.querySelectorAll('.step')].map((step) => {
      const [plot, bar] = ['.plot', '.plot i'].map((part) => step.querySelector(part).getBoundingClientRect());
      const middle = plot.left + plot.width / 2;
      return { words: [step.querySelector('.to').textContent, step.querySelector('.plot').textContent], from: bar.left - middle, to: bar.right - middle };
    }),
  })));
  const longest = Math.max(...shown.flatMap((row) => row.steps.map(({ from, to }) => Math.max(-from, to))));
  expected.forEach(({ name, now, changes }, k) => {
    assert.deepEqual(shown[k].words, [name, `now ${now}`]);
    assert.deepEqual(shown[k].steps.map((step) => step.words), changes.map((change, side) => [`to ${now + 2 * side - 1}`, signed(change)]));
    changes.forEach((change, side) => {
      const { from, to } = shown[k].steps[side];
      near((change < 0 ? from : to) / longest, change / largest, 0.02, `the end of the bar of ${name}`);
      near(change < 0 ? to : from, 0, 1, `the start of the bar of ${name}`);
    });
  });
  const [{ name, now, changes }] = expected;
  assert.equal(await text(page, '#steps-answer'), `${name} matters most here. The average final score changes by ${signed(changes[0])} at ${now - 1} and ${signed(changes[1])} at ${now + 1}.`);

  // At the end of a dial there is only one step to take.
  await setSlider(page, '#assumption-0', 10);
  await page.waitForFunction(() => document.querySelectorAll('#steps .step').length === 13 && !document.querySelector('#steps.stale'));
}));

test('says so when no assumption matters', () => open({ size: DESKTOP, calm: true, hash: '#weights=0-0-0-0-5&island=5&a5=10-0-0-0-0-0-0' }, async (page) => {
  await page.locator('#steps-panel').scrollIntoViewIfNeeded(); // nature is used up here, whatever a single step changes
  await page.waitForSelector('#steps li');
  assert.equal(await text(page, '#steps-answer'), 'None of these steps changes the average final score by a tenth of a point.');
}));

test('runs 200 centuries once at a time, and says when the numbers are out of date', () => open({ size: DESKTOP, calm: true }, async (page) => {
  await page.evaluate(() => {
    window.runs = 0;
    window.progress = [];
    const { trials } = Model;
    Model.trials = (variants, ...rest) => {
      if (variants.length === 16) window.runs++;
      return trials(variants, ...rest);
    };
    const bar = document.getElementById('luck-progress');
    new MutationObserver(() => window.progress.push(bar.value)).observe(bar, { attributeFilter: ['value'] });
    const button = document.getElementById('luck-run');
    button.click();
    button.click();
    button.click();
  });
  assert.equal(await page.locator('#luck-run').getAttribute('aria-disabled'), 'true');
  await page.waitForFunction(() => document.getElementById('luck-status').textContent.startsWith('Done'));
  assert.equal(await page.evaluate(() => window.runs), 1, 'three clicks should start one run');
  assert.ok(await page.evaluate(() => window.progress.some((n) => n > 0 && n < 200)), 'the progress should show on the way');

  const averages = (await page.locator('#luck-table td:nth-child(2)').allInnerTexts()).map(Number);
  assert.equal(averages.length, 16);
  assert.deepEqual(averages, [...averages].sort((a, b) => b - a));
  assert.match(await page.locator('#luck-table tbody tr').first().innerText(), /Commonwealth Model\s+71\.9\s+0\.0\s+66\.9 to 77\.0/);

  await setSlider(page, '#weight-nature', 9);
  assert.match(await text(page, '#luck-status'), /^Out of date/);
  assert.ok(await page.locator('#luck-table.stale').isVisible());
  await setSlider(page, '#weight-nature', 5);
  assert.match(await text(page, '#luck-status'), /^Done/);
  await setSlider(page, '#assumption-2', 0);
  assert.match(await text(page, '#luck-status'), /^Out of date/);
  await page.click('#luck-run');
  await page.waitForFunction(() => document.getElementById('luck-status').textContent.startsWith('Done'));
  assert.equal(await page.evaluate(() => window.runs), 2);
}));

test('the three invented systems name their main risk and lead to their islands', () => open({ calm: true }, async (page) => {
  const cards = page.locator('#invented li');
  assert.equal(await cards.count(), 3);
  for (const [i, name] of [[0, 'The Relay'], [1, 'The Mortal State'], [2, 'The Two-Coin Republic']]) {
    assert.match(await cards.nth(i).innerText(), new RegExp(`^${name}\\n[\\s\\S]*Main risk: `));
    await cards.nth(i).locator('button').tap();
    assert.equal(await text(page, '#caption-name'), name);
  }
}));

/* ---------- Address ---------- */

test('a copied address opens the same history', () => open({ size: DESKTOP, calm: true }, async (page) => {
  await page.click('#new-history');
  await page.selectOption('#selected', '10');
  await page.selectOption('#compared', '3');
  await setSlider(page, '#weight-freedom', 9);
  await setSlider(page, '#assumption-1', 2);
  await page.waitForFunction(() => /island=11.*a11=6-2-/.test(location.hash));
  const hash = await page.evaluate(() => location.hash);
  const showing = async (from) => [
    await settings(from),
    ...await from.evaluate(() => ['caption', 'ranking', 'about', 'bars', 'collapses', 'legend', 'chronicle', 'changed'].map((id) => document.getElementById(id).innerText)),
  ];
  const here = await showing(page);
  await open({ size: DESKTOP, calm: true, hash }, async (other) => {
    assert.deepEqual(await showing(other), here);
  });
}));

// Stands in for the clipboard, which a test may not always use.
const fakeClipboard = (page) => page.evaluate(() => {
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (link) => { window.copied = link; } }, configurable: true });
});

test('the copy button copies that address, or shows it where copying is not allowed', () => open({ size: DESKTOP, calm: true, hash: '#seed=7&island=3' }, async (page) => {
  await fakeClipboard(page);
  assert.ok(await page.locator('#disk-note').isHidden());
  await page.click('#copy');
  await page.waitForFunction(() => document.getElementById('copy').textContent === 'Link copied');
  const expected = `${INDEX}#seed=7&weights=5-5-5-5-5&island=3`;
  assert.equal(await page.evaluate(() => window.copied), expected);
  assert.ok(await page.locator('#link-box').isHidden());
  // Nobody else has this file, and the page says so.
  assert.ok(await page.locator('#disk-note').isVisible());
  assert.equal(await text(page, '#disk-note'), 'This page was opened from disk, so the link works on this device only.');
  assert.equal(await page.locator('#say').textContent(), 'Link copied. It works on this device only.');

  await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('not allowed')); });
  await page.click('#copy');
  await page.locator('#link-box').waitFor();
  assert.equal(await page.locator('#link').inputValue(), expected);
  assert.equal(await page.locator('#say').textContent(), 'Copy the link from the box. It works on this device only.');
  // The box follows the settings, and an address that is typed in.
  await setSlider(page, '#weight-nature', 8);
  assert.equal(await page.locator('#link').inputValue(), `${INDEX}#seed=7&weights=5-5-5-5-8&island=3`);
  await page.evaluate(() => { location.hash = '#seed=12'; });
  await page.waitForFunction(() => document.getElementById('link').value.endsWith('#seed=12&weights=5-5-5-5-5&island=1'));
}));

test('works from a web address, where a copied link works for everyone', () => open({ isOnline: true, hash: '#seed=7&island=3' }, async (page) => {
  await page.waitForFunction(() => App.state.year > 1 && App.map.stats().triangles > 10000);
  assert.equal(await text(page, '#caption-name'), 'Democratic socialism');
  await fakeClipboard(page);
  await page.tap('#copy');
  await page.waitForFunction(() => window.copied);
  assert.equal(await page.evaluate(() => window.copied), `${SITE}#seed=7&weights=5-5-5-5-5&island=3`);
  assert.equal(await page.locator('#say').textContent(), 'Link copied. It opens this history with your settings.');
  assert.ok(await page.locator('#disk-note').isHidden());
}));

test('a broken address opens the usual page', () => open({ size: DESKTOP, calm: true, hash: '#seed=abc&weights=9-9&island=99&a3=%E0%A4%A&with=-4' }, async (page) => {
  assert.equal(await text(page, '#caption-name'), 'Free-market capitalism');
  await page.waitForFunction(() => location.hash === '#seed=2&weights=5-5-5-5-5&island=1');
}));

/* ---------- Less graphics, or none ---------- */

test('draws the same map with WebGL 1', () => open({ calm: true, graphics: 'WebGL 1' }, async (page) => {
  assert.equal(await page.evaluate(() => App.map.context.constructor.name), 'WebGLRenderingContext');
  await page.waitForFunction(() => App.map.stats().triangles > 10000);
  assert.equal(await page.evaluate(() => App.map.context.getError()), 0);
  await tapIsland(page, 9);
  assert.equal(await text(page, '#caption-name'), 'Communist ideal');
}));

test('without WebGL a flat map does the same work', { timeout: 120000 }, () => open({ graphics: 'none' }, async (page) => {
  assert.equal(await page.evaluate(() => document.createElement('canvas').getContext('webgl')), null, 'WebGL should be blocked here');
  assert.ok(await page.locator('#flat-note').isVisible());
  assert.equal(await page.locator('.tile').count(), 16);

  await page.locator('input[name="speed"][value="10"]').check({ force: true });
  await page.waitForFunction(() => document.getElementById('year-now').textContent === '100', null, { timeout: 60000 });
  await finished(page);

  // The five signals and a collapse, on the island of Fascism in year 28.
  const drawing = () => page.locator('.tile').nth(5).evaluate((tile) => ({
    drawn: tile.querySelector('.island').outerHTML, collapsing: tile.classList.contains('collapsing'),
  }));
  const end = await drawing();
  await setSlider(page, '#year', 28);
  await page.waitForFunction(() => document.querySelectorAll('.tile.collapsing').length === 3);
  const fallen = await drawing();
  assert.ok(fallen.collapsing && !end.collapsing && fallen.drawn !== end.drawn);

  for (const i of [0, 9, 15]) {
    await page.locator('.tile').nth(i).tap();
    assert.equal(await page.evaluate(() => App.state.selected), i);
    await rest(page);
    const tile = await page.locator('.tile').nth(i).boundingBox();
    assert.ok(tile.x > -10 && tile.x + tile.width < 400 && tile.width > 200, `tile ${i + 1} should fill the map, and is ${JSON.stringify(tile)}`);
    // The Tab key does not go to islands that are out of the picture. A screen reader
    // may, and then the year and the buttons stay where they are.
    await page.locator('.tile').nth(i).press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'caption');
    await page.locator('.tile').nth((i + 8) % 16).focus();
    assert.equal(await page.locator('#map').evaluate((map) => map.scrollLeft + map.scrollTop), 0);
    await page.click('#zoom-all');
    await rest(page);
  }
  await page.locator('#ranking button', { hasText: 'Trialism' }).tap();
  assert.equal(await text(page, '#caption-name'), 'Trialism');
  await page.locator('#luck-run').tap();
  await page.waitForFunction(() => document.getElementById('luck-status').textContent.startsWith('Done'));
  assert.equal(await page.locator('#luck-table tbody tr').count(), 16);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), PHONE.width);
}));

test('the flat map shows the five signals and a collapse', () => open({ size: DESKTOP, graphics: 'none', calm: true }, (page) => (
  checkSignals(page, async (name, step) => {
    await poseIsland(page, name, step);
    return page.locator('.tile').nth(2).screenshot();
  })
)));

test('"How to read an island" draws the five signals and a collapse, low on the left', () => open({ size: DESKTOP, calm: true }, async (page) => {
  const rows = page.locator('#key li');
  assert.deepEqual((await rows.locator('strong').allInnerTexts()).map((name) => name.toLowerCase()), SIGNALS.map(([name]) => name));
  await checkSignals(page, (name, step) => rows.nth(SIGNALS.findIndex(([signal]) => signal === name)).locator('svg').nth(step).screenshot());
  const [low, high] = await Promise.all([0, 1].map((step) => rows.first().locator('svg').nth(step).boundingBox()));
  assert.ok(low.x + low.width <= high.x, 'the low drawing should be on the left');
}));

test('the flat map fits every screen, from afar and from close by', () => open({ graphics: 'none', calm: true }, async (page) => {
  for (const size of SIZES) {
    await page.setViewportSize(size);
    await rest(page);
    const found = await page.evaluate(() => {
      const map = document.getElementById('map').getBoundingClientRect();
      const top = document.getElementById('log').getBoundingClientRect().bottom - 1;
      const bottom = document.getElementById('foot').getBoundingClientRect().top + 1;
      const tiles = [...document.querySelectorAll('.tile')];
      const problems = [];
      const check = (tile, what) => {
        for (const part of tile.querySelectorAll('.shallow, circle')) {
          const box = part.getBoundingClientRect();
          if (box.left < map.left || box.right > map.right || box.top < top || box.bottom > bottom) problems.push(`${what} sticks out`);
        }
        const number = tile.querySelector('text');
        const digits = parseFloat(getComputedStyle(number).fontSize) * number.getScreenCTM().a;
        if (digits < 13) problems.push(`${what}: the number is ${digits} pixels high`);
      };
      tiles.forEach((tile, i) => check(tile, `island ${i + 1}`));
      for (const near of [1, App.map.CLOSEST]) {
        tiles.forEach((tile, i) => {
          App.map.fly(near, i);
          check(tile, `island ${i + 1}, ${near} near,`);
        });
      }
      App.map.fly(0, 0);
      return problems;
    });
    assert.deepEqual(found, [], `at ${size.width}x${size.height}`);
  }
}));

test('a name that needs three lines does not cover an island', () => open({ size: { width: 320, height: 640 }, graphics: 'none', calm: true, hash: '#island=6' }, async (page) => {
  const measure = () => page.evaluate(() => {
    const foot = document.getElementById('foot').getBoundingClientRect();
    const shores = [...document.querySelectorAll('.tile .shallow')].map((shore) => shore.getBoundingClientRect().bottom);
    return { height: foot.height, room: foot.top - Math.max(...shores) };
  });
  const short = await measure();
  await page.selectOption('#selected', '14');
  await rest(page);
  const long = await measure();
  assert.ok(long.height > short.height, 'the name should need another line here');
  assert.ok(short.room >= 0 && long.room >= 0, `the room is ${short.room} and ${long.room} pixels`);
}));

/* ---------- Layout ---------- */

for (const size of LAYOUTS) {
  test(`at ${label(size)} nothing sticks out or overlaps, and everything is large enough to read and to touch`, () => open({ size, calm: true, hash: '#island=16&with=10' }, async (page) => {
    await page.locator('#steps-panel').scrollIntoViewIfNeeded();
    await page.waitForSelector('#steps li');
    await page.click('#luck-run');
    await page.waitForSelector('#luck-table tbody tr');
    await page.evaluate(() => { for (const id of ['link-box', 'disk-note']) document.getElementById(id).hidden = false; });
    // The width comes from here: on a phone, window.innerWidth grows with a page that is too wide.
    const problems = await page.evaluate((screen) => {
      const found = [];
      if (document.documentElement.scrollWidth > screen) found.push(`the page is ${document.documentElement.scrollWidth} wide`);
      const isShown = (node) => node.getClientRects().length > 0 && !node.closest('.unseen, .flat-sheet');
      for (const node of document.querySelectorAll('body *')) {
        if (!isShown(node) || node.closest('script, noscript')) continue;
        const { left, right, width: wide, height: high } = node.getBoundingClientRect();
        const name = `${node.tagName.toLowerCase()}#${node.id}.${node.getAttribute('class') || ''}`;
        if (!node.closest('svg') && !node.matches('input[type="range"]') && (left < -1 || right > screen + 1)) found.push(`${name} sticks out`);
        if (node.matches('button, select, input') && (high < 43.9 || wide < 43.9)) found.push(`${name} is ${wide.toFixed(0)} by ${high.toFixed(0)}`);
        const hasText = [...node.childNodes].some((child) => child.nodeType === Node.TEXT_NODE && child.textContent.trim());
        if (hasText && !node.closest('.tile') && parseFloat(getComputedStyle(node).fontSize) < 13) found.push(`${name} has text of ${getComputedStyle(node).fontSize}`);
      }

      // No word is broken in the middle, and no two texts lie on top of each other.
      const lines = [];
      const range = document.createRange();
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.data.trim() || !isShown(node.parentElement) || node.parentElement.closest('script, noscript, option, svg')) continue;
        for (const word of node.data.matchAll(/[a-z]+/gi)) {
          range.setStart(node, word.index);
          range.setEnd(node, word.index + word[0].length);
          if (new Set([...range.getClientRects()].map((box) => Math.round(box.top))).size > 1) found.push(`"${word[0]}" is broken`);
        }
        range.selectNodeContents(node);
        for (const { left, right, top, bottom, height } of range.getClientRects()) {
          lines.push({ node, left, right, top: top + height / 5, bottom: bottom - height / 5 });
        }
      }
      lines.forEach((a, i) => {
        for (const b of lines.slice(0, i)) {
          if (a.node !== b.node && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) {
            found.push(`"${a.node.data}" lies on "${b.node.data}"`);
          }
        }
      });

      // The longest news has room above the islands, and the room stays the same.
      const log = document.getElementById('log');
      const news = document.getElementById('news-text');
      const room = log.offsetHeight;
      document.getElementById('news-year').textContent = 'Year 100';
      for (const who of [...Systems.SYSTEMS.map(({ name }, i) => `Island ${i + 1}, ${name}, collapses`), 'Islands 10, 11, 12, 13, 14 and 15 collapse']) {
        news.textContent = `Corruption scandal. ${who}.`;
        const box = news.parentElement.getBoundingClientRect(), strip = log.getBoundingClientRect();
        if (log.offsetHeight !== room || box.top < strip.top || box.bottom > strip.bottom) found.push(`no room for "${news.textContent}"`);
      }
      return found;
    }, size.width);
    assert.deepEqual(problems, []);
  }));
}
