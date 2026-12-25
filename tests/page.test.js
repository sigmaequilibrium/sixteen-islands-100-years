'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { SYSTEMS } = require('../js/systems.js');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const exists = (file) => fs.existsSync(path.join(ROOT, file));

const page = read('index.html');
const styles = read('css/page.css');
const readme = read('README.md');
const scripts = [...page.matchAll(/<script src="([^"]+)"><\/script>/g)].map((match) => match[1]);
const ownScripts = scripts.filter((file) => !file.startsWith('js/vendor/'));

/* ---------- Files and requests ---------- */

test('index.html and the style sheet use only files that are here', () => {
  const inPage = [...page.matchAll(/\b(?:src|href)="([^"]*)"/g)].map((match) => match[1]);
  assert.equal(inPage.length, scripts.length + 2, 'the scripts, the icon and the style sheet');
  for (const file of inPage) assert.ok(!/^\w+:|^\//.test(file) && exists(file), file);

  const inStyles = [...styles.matchAll(/url\("([^"]*)"\)/g)].map((match) => match[1]).filter((file) => !file.startsWith('data:'));
  assert.deepEqual(inStyles, ['../fonts/radio-canada-latin.woff2']);
  assert.ok(exists(path.join('css', inStyles[0])));
});

test('nothing of ours asks for anything remote, or needs a server', () => {
  for (const file of ['index.html', 'css/page.css', 'icon.svg', ...ownScripts]) {
    const text = read(file).replaceAll('http://www.w3.org/2000/svg', ''); // a name, not a request
    assert.doesNotMatch(text, /https?:|["'(]\/\/|@import/, file);
    assert.doesNotMatch(text, /\bfetch\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|\bimport\s*[({'"*]|type="module"/, file);
  }
});

test('index.html loads every script once', () => {
  const files = fs.readdirSync(path.join(ROOT, 'js')).filter((name) => name.endsWith('.js')).map((name) => `js/${name}`);
  assert.deepEqual([...ownScripts].sort(), files.sort());
  assert.deepEqual(scripts.filter((file) => !ownScripts.includes(file)), ['js/vendor/three.min.js']);
});

test('the parts made by others are the right ones and carry their licence', () => {
  assert.equal(require('../js/vendor/three.min.js').REVISION, '128');
  assert.match(read('js/vendor/three.LICENSE.txt'), /MIT License[\s\S]*three\.js authors/);
  assert.match(read('fonts/radio-canada.LICENSE.txt'), /Radio-Canada Project Authors[\s\S]*SIL Open Font License, Version 1\.1/);
});

test('every element that a script looks for is on the page, once', () => {
  const ids = [...page.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(new Set(ids).size, ids.length, 'an id is used twice');
  for (const file of ownScripts) {
    for (const [, id] of read(file).matchAll(/(?:\$|getElementById)\('([^']+)'\)/g)) assert.ok(ids.includes(id), `${file} looks for #${id}`);
  }
});

test('the panels, and what is in them, come in the order of the brief', () => {
  const inBrief = [
    'map', 'year', 'play', 'new-history', // the map and the century
    'key', // how to read an island
    'weights', 'ranking', // what matters to you
    'selected', 'about', 'bars', 'collapses', 'chart', 'assumptions', 'reset', // the selected system
    'invented', // the three invented systems
    'luck-run', 'luck-table', // was it just luck
    'limits-title', // what this can't tell you
  ];
  const places = inBrief.map((id) => page.indexOf(` id="${id}"`));
  assert.ok(places.every((place, i) => place > (places[i - 1] ?? 0)), places.join());
});

/* ---------- Words ---------- */

test('the page and the README open by saying that this is not evidence', () => {
  const statement = 'This is a thought experiment, not evidence.';
  assert.ok(page.slice(page.indexOf('<h1>'), page.indexOf('</header>')).includes(statement));
  assert.ok(readme.slice(0, 400).includes(statement));
});

test('the README lists the sixteen systems as they are', () => {
  const rows = readme.split('\n').filter((line) => /^\| \d+ \|/.test(line)).map((line) => line.slice(2, -2).split(' | '));
  assert.deepEqual(rows, SYSTEMS.map(({ name, note, assumptions }, i) => [i + 1, note ? `${name} (${note})` : name, ...assumptions].map(String)));
});

test('the README names every file, and nothing that is not here', () => {
  const [, block] = readme.match(/## Files\n\n```\n([\s\S]+?)\n```/);
  const listed = block.split('\n').map((line) => line.split(/\s{2,}/)[0]);
  const linked = [...readme.matchAll(/\]\(([^)]+)\)/g)].map((match) => match[1]).filter((target) => !target.startsWith('https:'));
  const quoted = [...readme.matchAll(/`((?:js|fonts|css|tests|docs)\/[^`]+)`/g)].map((match) => match[1]);
  for (const file of [...listed, ...linked, ...quoted]) assert.ok(exists(file), file);
  for (const file of ['index.html', 'css/page.css', ...ownScripts]) assert.ok(listed.includes(file), `${file} is not listed`);
  const { scripts: commands } = JSON.parse(read('package.json'));
  for (const [, command] of readme.matchAll(/npm run ([\w:]+)/g)) assert.ok(commands[command], `npm run ${command}`);
});
