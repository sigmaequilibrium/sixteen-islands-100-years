'use strict';

/*
 * The part of the web address after "#". It holds a history, so that a link opens
 * the same one: #seed=42&weights=5-5-5-0-5&island=14&with=2&a14=6-6-7-9-6-5-8
 *
 * `with` is the compared island. a1 to a16 hold the seven assumptions of a system,
 * and are only there when they were changed. Whatever is missing or makes no
 * sense is ignored, and the default stands.
 */
const Address = (() => {
  const HIGHEST_SEED = 4294967295;

  function readNumber(text, lowest, highest) {
    if (!/^\d{1,10}$/.test(text || '')) return null;
    const n = Number(text);
    return n >= lowest && n <= highest ? n : null;
  }

  // "5-0-10" gives [5, 0, 10]. Only exactly `count` whole numbers from 0 to 10 will do.
  function readDials(text, count) {
    if (!/^\d{1,2}(-\d{1,2})*$/.test(text || '')) return null;
    const dials = text.split('-').map(Number);
    return dials.length === count && dials.every((n) => n <= 10) ? dials : null;
  }

  // Whether a hash says anything about a history at all.
  function speaks(hash) {
    return /(^#?|&)(seed|weights|island|with|a\d+)=/.test(hash);
  }

  // Settings from a hash. `defaults` has the same shape: { seed, weights, selected,
  // compared, assumptions }, where assumptions is a list of seven for each system.
  function read(hash, defaults) {
    const parts = new URLSearchParams(String(hash).replace(/^#/, ''));
    const systems = defaults.assumptions.length;
    const selected = readNumber(parts.get('island'), 1, systems);
    const compared = readNumber(parts.get('with'), 1, systems);
    return {
      seed: readNumber(parts.get('seed'), 0, HIGHEST_SEED) ?? defaults.seed,
      weights: readDials(parts.get('weights'), defaults.weights.length) ?? defaults.weights.slice(),
      selected: selected === null ? defaults.selected : selected - 1,
      compared: compared === null ? defaults.compared : compared - 1,
      assumptions: defaults.assumptions.map((dials, i) => readDials(parts.get(`a${i + 1}`), dials.length) ?? dials.slice()),
    };
  }

  function write(settings, defaults) {
    const parts = [
      `seed=${settings.seed}`,
      `weights=${settings.weights.join('-')}`,
      `island=${settings.selected + 1}`,
    ];
    if (settings.compared >= 0) parts.push(`with=${settings.compared + 1}`);
    settings.assumptions.forEach((dials, i) => {
      const text = dials.join('-');
      if (text !== defaults.assumptions[i].join('-')) parts.push(`a${i + 1}=${text}`);
    });
    return `#${parts.join('&')}`;
  }

  return { read, write, speaks };
})();

if (typeof module === 'object') module.exports = Address;
