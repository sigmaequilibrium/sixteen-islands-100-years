'use strict';

/*
 * The page: it holds the settings, moves the year on, and tells the map and the
 * panels when something they show has changed.
 */
const App = (() => {
  const { SYSTEMS, EVENTS } = Systems;
  const $ = (id) => document.getElementById(id);
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  const defaults = {
    seed: 2,
    weights: [5, 5, 5, 5, 5],
    selected: 0,
    compared: -1, // -1 for none
    assumptions: SYSTEMS.map((system) => system.assumptions),
  };

  const state = {
    ...Address.read(window.location.hash, defaults),
    events: [],
    histories: [],
    year: 0,
    speed: 4, // years a second
    playing: false,
    near: 0, // 0 shows all islands, 1 frames the selected one
    calm: reducedMotion.matches,
  };

  /* ---------- The century ---------- */

  let headlines = []; // for each year, the latest event or collapse so far

  function simulate() {
    state.events = Model.drawEvents(state.seed);
    state.histories = SYSTEMS.map((_, i) => Model.history(state.seed, i, state.assumptions[i], state.events));
    writeHeadlines();
  }

  // Only the selected system again. The others have their own random numbers and
  // stay as they are.
  function simulateSelected() {
    const i = state.selected;
    state.histories[i] = Model.history(state.seed, i, state.assumptions[i], state.events);
    writeHeadlines();
  }

  function writeHeadlines() {
    let latest = null;
    headlines = state.events.map((event, year) => {
      const fallen = SYSTEMS.map((_, i) => i).filter((i) => state.histories[i].collapses.includes(year));
      if (event || fallen.length) {
        const parts = [];
        if (event) parts.push(`${UI.capital(EVENTS[event.kind])}.`);
        if (fallen.length === 1) parts.push(`Island ${fallen[0] + 1}, ${SYSTEMS[fallen[0]].name}, collapses.`);
        else if (fallen.length > 6) parts.push(`${fallen.length} islands collapse.`);
        else if (fallen.length) parts.push(`Islands ${UI.list(fallen.map((i) => i + 1))} collapse.`);
        latest = { when: `Year ${year}`, text: parts.join(' ') };
      }
      return latest || { when: '', text: year ? 'No shared event so far.' : 'All sixteen islands start the same.' };
    });
  }

  /* ---------- Address ---------- */

  // Puts the settings into the link to copy and into the address. Browsers limit how
  // often the address may change, so it follows a moment later.
  let addressTimer = 0;
  function saveAddress() {
    $('link').value = window.location.href.split('#')[0] + Address.write(state, defaults);
    clearTimeout(addressTimer);
    addressTimer = setTimeout(() => {
      try {
        window.history.replaceState(null, '', Address.write(state, defaults));
      } catch (error) {
        // Some browsers refuse this for a page opened from disk. The page works without.
      }
    }, 300);
  }

  /* ---------- Panels ---------- */

  const ranking = RankingPanel.create({ state, onPick: visit, onWeights: weightsChanged });
  const system = SystemPanel.create({
    state,
    onSelect: select,
    onCompare(i) {
      state.compared = i;
      showSelection();
      saveAddress();
    },
    onAssumptions: assumptionsChanged,
    onReset() {
      state.assumptions[state.selected] = defaults.assumptions[state.selected].slice();
      assumptionsChanged();
      say('The original numbers are back.');
    },
  });
  const steps = TrialPanels.createSteps(state);
  const luck = TrialPanels.createLuck(state);

  function weightsChanged() {
    ranking.showWeights();
    ranking.showYear();
    system.showScores();
    steps.update();
    luck.update();
    saveAddress();
  }

  function assumptionsChanged() {
    simulateSelected();
    showSelection();
    showCentury();
    luck.update();
    saveAddress();
  }

  function showSelection() {
    map.mark(state.selected, state.compared);
    ranking.showSelected();
    system.showSystem();
    system.showYear();
    $('caption-name').textContent = SYSTEMS[state.selected].name;
    $('caption-number').textContent = state.selected + 1;
    steps.update();
    redraw();
  }

  function showCentury() {
    drawTicks();
    showYear();
    posed = false;
    redraw();
  }

  function showEverything() {
    ranking.showWeights();
    showSelection();
    showCentury();
    luck.update();
  }

  /* ---------- The year ---------- */

  const slider = $('year');
  let shownYear = -1;

  function setYear(year) {
    state.year = Math.min(Model.YEARS, Math.max(0, year));
    if (Math.round(state.year) !== shownYear) showYear();
    posed = false;
    redraw();
  }

  function showYear() {
    const year = Math.round(state.year);
    const { when, text } = headlines[year];
    shownYear = year;
    slider.value = year;
    slider.setAttribute('aria-valuetext', `Year ${year}`);
    $('year-now').textContent = year;
    $('news-year').textContent = when;
    $('news-text').textContent = text;
    if (state.playing && when) say(`${when}. ${text}`, true);
    ranking.showYear();
    system.showYear();
  }

  // Ticks under the timeline: shared events, and years in which an island collapsed.
  function drawTicks() {
    const ticks = (years, from, length) => years.map((year) => `M${year * 10} ${from}v${length}`).join('');
    const events = state.events.filter(Boolean).map((event) => event.year);
    const collapses = [...new Set(state.histories.flatMap((h) => h.collapses))];
    $('ticks').replaceChildren(
      Drawing.svg('path', { class: 'tick-event', d: ticks(events, 0, 11) }),
      Drawing.svg('path', { class: 'tick-fall', d: ticks(collapses, 14, 6) }),
    );
  }

  // Tells screen readers. News from the timeline comes at most every five seconds.
  let lastSaid = 0;
  function say(text, isNews) {
    const now = performance.now();
    if ((isNews && now - lastSaid < 5000) || $('say').textContent === text) return;
    lastSaid = now;
    $('say').textContent = text;
  }

  /* ---------- Playback ---------- */

  // A century starts from year 0, moving. Where motion is not wanted, it opens on
  // its last year, at rest.
  function begin() {
    state.playing = !state.calm;
    state.year = state.calm ? Model.YEARS : 0;
    showPlaying();
  }

  function play(on) {
    if (on && state.year >= Model.YEARS) setYear(0);
    state.playing = on;
    showPlaying();
    redraw();
  }

  function showPlaying() {
    $('play').classList.toggle('playing', state.playing);
    $('play-text').textContent = state.playing ? 'Pause' : state.year >= Model.YEARS ? 'Replay' : 'Play';
  }

  $('play').addEventListener('click', () => {
    play(!state.playing);
    say(state.playing ? 'Playing.' : `Paused in year ${Math.round(state.year)}.`);
  });
  UI.onSlide(slider, (year) => {
    state.playing = false;
    setYear(year);
    showPlaying();
  });
  for (const choice of document.querySelectorAll('input[name="speed"]')) {
    choice.addEventListener('change', () => { state.speed = Number(choice.value); });
  }

  $('new-history').addEventListener('click', () => {
    const last = state.seed;
    while (state.seed === last) state.seed = 1 + Math.floor(Math.random() * 999999);
    simulate();
    begin();
    showEverything();
    saveAddress();
    say(`New history, number ${state.seed}.`);
  });

  const copyButton = $('copy');
  const isFromDisk = window.location.protocol === 'file:'; // so only this device has the page
  copyButton.addEventListener('click', async () => {
    let copied = true;
    try {
      await navigator.clipboard.writeText($('link').value);
    } catch (error) {
      copied = false; // not allowed here, so the link is shown instead
    }
    $('link-box').hidden = copied;
    $('disk-note').hidden = !isFromDisk;
    say(`${copied ? 'Link copied.' : 'Copy the link from the box.'} ${isFromDisk ? 'It works on this device only.' : 'It opens this history with your settings.'}`);
    if (copied) {
      copyButton.textContent = 'Link copied';
      setTimeout(() => { copyButton.textContent = 'Copy link'; }, 2500);
    } else {
      $('link').select();
    }
  });

  /* ---------- The map ---------- */

  const stage = $('map');
  const canvas = $('scene');
  let scene = null; // the 3D map, where there is WebGL
  let flat = null; // the flat map, made when it is first needed
  let map = null; // whichever is on show
  let onScreen = true;

  function startMap() {
    try {
      scene = Scene.create(canvas);
    } catch (error) {
      console.warn('The 3D map could not start. The flat map is used instead.', error);
    }
    if (!scene) {
      showMap(true);
      return;
    }
    showMap(false);
    // A phone may take the graphics away, for example after a long time in the
    // background. The flat map stands in until they come back.
    canvas.addEventListener('webglcontextlost', () => showMap(true));
    canvas.addEventListener('webglcontextrestored', () => showMap(false));
    document.fonts.ready.then(() => {
      scene.repaint();
      redraw();
    });
  }

  function showMap(isFlat) {
    if (isFlat && !flat) flat = FlatMap.create(stage, tapped);
    if (flat) flat.show(isFlat);
    map = isFlat ? flat : scene;
    stage.classList.toggle('flat', isFlat);
    $('flat-note').hidden = !isFlat;
    $('howto').hidden = isFlat;
    stage.setAttribute('aria-label', `Map of the sixteen islands. ${isFlat ? '' : 'The left and right arrow keys spin it. '}Plus and minus zoom, and zero shows all islands.`);
    map.mark(state.selected, state.compared);
    map.fly(state.near, state.selected, true);
    fitMap();
  }

  // A canvas loses its picture when its size changes. So the map is drawn at once:
  // by the next frame, the browser would already have shown it empty.
  function fitMap() {
    map.resize($('log').offsetHeight, $('foot').offsetHeight);
    map.pose(state.histories, state.year);
    map.draw();
  }

  // Shows all islands (near = 0) or goes towards the selected one.
  function zoom(near) {
    state.near = Math.min(map.CLOSEST, Math.max(0, near));
    map.fly(state.near, state.selected, state.calm);
    $('zoom-in').setAttribute('aria-disabled', state.near === map.CLOSEST);
    $('zoom-out').setAttribute('aria-disabled', state.near === 0);
    redraw();
  }

  function select(i) {
    state.selected = i;
    showSelection();
    if (state.near > 0) zoom(state.near);
    saveAddress();
  }

  function tapped(i) {
    select(i);
    zoom(Math.max(1, state.near));
    say(`Island ${i + 1}, ${SYSTEMS[i].name}.`);
  }

  const scrollTo = (node) => node.scrollIntoView({ behavior: state.calm ? 'auto' : 'smooth', block: 'start' });

  // From a panel: go to an island, and bring the map back if it has scrolled away.
  function visit(i) {
    tapped(i);
    const { top, bottom, height } = stage.getBoundingClientRect();
    if (top < -height * 0.3 || bottom > window.innerHeight + height * 0.3) scrollTo($('sheet'));
  }

  $('zoom-in').addEventListener('click', () => zoom(state.near + 0.35));
  $('zoom-out').addEventListener('click', () => zoom(state.near - 0.35));
  $('zoom-all').addEventListener('click', () => zoom(0));
  $('caption').addEventListener('click', () => {
    scrollTo($('system'));
    $('selected').focus({ preventScroll: true });
  });

  // Swiping sideways spins the map. The browser keeps vertical swipes for scrolling
  // (see touch-action in the style sheet) and then cancels the pointer.
  const swipe = { id: null, startX: 0, startY: 0, x: 0, isTap: true, time: 0, speed: 0 };

  canvas.addEventListener('pointerdown', (event) => {
    if (swipe.id !== null || event.button !== 0) return;
    Object.assign(swipe, {
      id: event.pointerId, startX: event.clientX, startY: event.clientY, x: event.clientX, isTap: true, time: event.timeStamp, speed: 0,
    });
    canvas.setPointerCapture(event.pointerId);
    map.spin(0);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (event.pointerId !== swipe.id) return;
    if (Math.hypot(event.clientX - swipe.startX, event.clientY - swipe.startY) > 8) swipe.isTap = false;
    if (swipe.isTap) return; // a finger is never quite still
    const angle = ((event.clientX - swipe.x) / canvas.clientWidth) * 3;
    swipe.x = event.clientX;
    const seconds = Math.max(1, event.timeStamp - swipe.time) / 1000;
    swipe.speed += (angle / seconds - swipe.speed) * 0.4;
    swipe.time = event.timeStamp;
    map.turn(angle);
    redraw();
  });
  canvas.addEventListener('pointerup', (event) => {
    if (event.pointerId !== swipe.id) return;
    swipe.id = null;
    if (swipe.isTap) {
      const box = canvas.getBoundingClientRect();
      const i = map.pick(event.clientX - box.left, event.clientY - box.top);
      if (i >= 0) tapped(i);
    } else if (!state.calm && event.timeStamp - swipe.time < 60) {
      map.spin(Math.min(5, Math.max(-5, swipe.speed)));
      redraw();
    }
  });
  canvas.addEventListener('pointercancel', () => { swipe.id = null; });

  stage.addEventListener('keydown', (event) => {
    if (event.target !== stage || event.ctrlKey || event.metaKey || event.altKey) return;
    const { key } = event;
    if (key === 'ArrowLeft') map.turn(-0.2);
    else if (key === 'ArrowRight') map.turn(0.2);
    else if (key === '+' || key === '=') zoom(state.near + 0.35);
    else if (key === '-') zoom(state.near - 0.35);
    else if (key === '0') zoom(0);
    else return;
    event.preventDefault();
    redraw();
  });

  /* ---------- Frames ---------- */

  // A frame is only asked for when something moves or has changed.
  let waiting = 0;
  let lastFrame = 0;
  let posed = false; // whether the map already shows this moment

  function redraw() {
    if (waiting || document.hidden) return;
    lastFrame = 0;
    waiting = requestAnimationFrame(frame);
  }

  function frame(now) {
    const dt = lastFrame ? Math.min(0.25, (now - lastFrame) / 1000) : 1 / 60;
    if (state.playing) {
      setYear(state.year + dt * state.speed);
      if (state.year === Model.YEARS) {
        state.playing = false;
        showPlaying();
        say(`Year 100. ${headlines[Model.YEARS].text}`);
      }
    }
    let moving = false;
    if (onScreen) {
      moving = map.tick(dt, state.playing && !state.calm);
      if (!posed) map.pose(state.histories, state.year);
      posed = true;
      map.draw();
    }
    lastFrame = now;
    waiting = state.playing || moving ? requestAnimationFrame(frame) : 0;
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      cancelAnimationFrame(waiting);
      waiting = 0;
    } else {
      redraw();
    }
  });
  reducedMotion.addEventListener('change', () => { state.calm = reducedMotion.matches; });

  // A link to another history, opened in the same tab.
  window.addEventListener('hashchange', () => {
    if (!Address.speaks(window.location.hash)) return;
    Object.assign(state, Address.read(window.location.hash, defaults));
    simulate();
    begin();
    showEverything();
    if (state.near > 0) zoom(state.near);
    saveAddress();
  });

  /* ---------- Start ---------- */

  NotePanels.drawKey();
  NotePanels.listInvented(visit);
  simulate();
  startMap();
  begin();
  showEverything();
  zoom(0);
  saveAddress();
  const sizes = new ResizeObserver(fitMap);
  sizes.observe(stage);
  sizes.observe($('log'));
  sizes.observe($('foot')); // on a narrow screen a long name takes another line
  UI.watch(stage, (isSeen) => {
    onScreen = isSeen;
    if (isSeen) redraw();
  });

  return { state, get map() { return map; } };
})();
