'use strict';

/* Small helpers shared by the panels. */
const UI = (() => {
  // el('p', { class: 'hint' }, 'Some text', anotherNode)
  function el(tag, attributes = {}, ...children) {
    const node = document.createElement(tag);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    node.append(...children);
    return node;
  }

  const capital = (text) => text[0].toUpperCase() + text.slice(1);

  // One decimal, with a real minus sign.
  const number = (x) => (Math.abs(x) < 0.05 ? '0.0' : x.toFixed(1).replace('-', '\u2212'));
  const signed = (x) => (x >= 0.05 ? '+' : '') + number(x);
  const times = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

  // "4", "4 and 6", "4, 6 and 8"
  function list(items) {
    if (items.length < 2) return items.join('');
    return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
  }

  // The numbered disc that stands for an island everywhere on the page.
  const disc = (i) => el('span', { class: 'disc', 'aria-hidden': 'true' }, String(i + 1));

  // Calls act(value) when a person moves a slider. A finger moves it as soon as it lands
  // there, even if it goes on to scroll the page. So a touch counts only once the finger
  // has moved sideways or is lifted. Until then the slider stays where it was.
  function onSlide(slider, act) {
    const far = 16; // pixels. Chromium needs 15 to decide whether a touch scrolls the page.
    let touch = null; // the touch, while it is undecided
    slider.addEventListener('pointerdown', (event) => {
      if (event.pointerType !== 'mouse') touch = { x: event.clientX, y: event.clientY, from: slider.value, to: null };
    });
    slider.addEventListener('input', () => {
      if (touch) {
        touch.to = slider.value;
        slider.value = touch.from;
      } else {
        act(Number(slider.value));
      }
    });
    function accept() {
      const to = touch && touch.to;
      touch = null;
      if (to === null) return;
      slider.value = to;
      act(Number(to));
    }
    slider.addEventListener('pointermove', (event) => {
      if (!touch) return;
      const across = Math.abs(event.clientX - touch.x);
      if (across > far && across > Math.abs(event.clientY - touch.y)) accept();
    });
    slider.addEventListener('pointerup', accept);
    // The browser has taken the touch to scroll. Firefox then puts the slider back and
    // reports that as input too, so the touch is forgotten a moment later.
    slider.addEventListener('pointercancel', () => { setTimeout(() => { touch = null; }); });
  }

  // A slider from 0 to 10 with its name, its value and, if given, a line of help.
  // set(value, usual) moves it. A tick shows the usual value, if there is one.
  function dial({ id, name, help, onInput }) {
    const input = el('input', { type: 'range', id, min: 0, max: 10, step: 1 });
    const output = el('output', { for: id });
    const node = el('div', { class: 'dial' },
      el('label', { for: id }, name), output, el('div', { class: 'dial-track' }, input));
    if (help) {
      input.setAttribute('aria-describedby', `${id}-help`);
      node.append(el('p', { class: 'dial-help', id: `${id}-help` }, help));
    }
    onSlide(input, onInput);

    function set(value, usual = value) {
      input.value = value;
      output.textContent = value;
      node.style.setProperty('--part', value / 10);
      node.style.setProperty('--usual', usual / 10);
      node.classList.toggle('changed', value !== usual);
    }
    return { node, set };
  }

  // Runs a job from Model.trials a few milliseconds at a time, so that the page
  // stays usable. Returns a function that stops it.
  function inSlices(job, onProgress, onDone) {
    let timer = setTimeout(slice, 0);
    function slice() {
      const until = performance.now() + 8;
      let more = true;
      while (more && performance.now() < until) more = job.next();
      onProgress(job.done);
      if (more) timer = setTimeout(slice, 0);
      else onDone(job.summary());
    }
    return () => clearTimeout(timer);
  }

  // Tells whether a node is on screen, now and whenever that changes.
  function watch(node, onChange) {
    new IntersectionObserver((entries) => onChange(entries[entries.length - 1].isIntersecting)).observe(node);
  }

  return { el, capital, number, signed, times, list, disc, onSlide, dial, inSlices, watch };
})();
