# Sixteen islands, 100 years

An interactive 3D page that compares 16 political and economic systems over 100 years. Every system starts from the same island and faces the same random events.

**This is a thought experiment, not evidence.** The author chose every number and every rule. Change the numbers, and the order can change. The page never calls one system best.

![Sixteen low-poly islands with numbered markers on a teal sea, beside the text of the page](docs/screenshot.jpg)

## Open it

Download the repository and double-click `index.html`. There is nothing to install or build. It works without a network connection.

To open it on a phone, publish it first.

## Publish it on GitHub Pages

1. Put the files on the `main` branch.
2. On GitHub, open the repository's **Settings**.
3. In the sidebar, under "Code, planning, and automation", choose **Pages**.
4. Under "Build and deployment", set "Source" to **Deploy from a branch**.
5. Choose the branch `main` and the folder `/ (root)`, then **Save**.

GitHub can take up to 10 minutes. The page is then at: https://sigmaequilibrium.github.io/sixteen-islands-100-years/

With a free GitHub account, the repository has to be public.

## What you can do

- Play a century at 2, 4 or 10 years a second, or drag the year slider.
- Swipe the map sideways to spin it, and tap an island to fly there.
- Weigh the five measures. The ranking follows.
- Change any of the seven assumptions of a system.
- Compare its score with that of another system, year by year.
- Read what each event and each collapse did to an island.
- See which assumption matters most for a system.
- Run 200 random centuries, to see how much was luck.
- Copy a link that opens the same history with your settings. If you opened the page from disk, the link works on your device only.

If a device asks for reduced motion, the page opens on year 100, paused. Without WebGL it shows a flat map with the same five signals.

| Measure | On the island |
|---|---|
| Wealth | Height of the buildings |
| Equality | Even heights. A few towers over small houses mean a wide gap. |
| Freedom | A wall that rises as freedom falls |
| Stability | Colour of the shore, from gold to red near a collapse |
| Nature | Number of trees, and how green the land is |

## The model

Each system has seven assumptions from 0 to 10: growth drive, sharing, liberty, limits on power, learning, crisis teamwork and care for nature.

The model tracks five measures from 0 to 100: wealth, equality, freedom, stability and nature. It also tracks two hidden numbers: concentrated power `P` and wealth growth `w`.

Every system starts with `w = 0`, `P = 30`, equality 50, freedom 50, stability 60 and nature 70. Its wealth is then 20.

### One year

`noise(a)` is a random number from `-a/2` to `a/2`. `P` and the five measures are kept between 0 and 100 after every line. A year runs in this order:

```
P += (95 - 8.5*limits - P)*0.05 + noise(2)
freedom += (10*liberty*(1 - P/250) - freedom)*0.08 + noise(2)
equality += (20 + 7.5*sharing - 0.15*P - equality)*0.07 + noise(2)
nature += -0.12*growth + 0.11*care + 0.02*learning + noise(1)
w += (0.4 + 0.28*growth + 0.1*learning - 0.012*P - 0.01*(100-nature) + noise(2))/100
wealth = 20 + 30*w
the event of the year, if there is one
stability += (22 + 0.25*equality + 0.25*freedom + 0.15*wealth + 2*teamwork - 0.15*P - stability)*0.1 + noise(3) - hit
```

An event changes `w` after `wealth` has been worked out. The stability line therefore uses the wealth from before the event. The page shows the wealth at the end of the year. An event therefore shows in the year it struck.

### Events

From year 3 on, each year has a 17% chance of one event. The six kinds are equally likely. The size `z` runs from 0.6 to 1.4. All systems get the same events.

Teamwork and learning soften the blow: `soft = 1.3 - 0.06*teamwork - 0.03*learning`

| Event | What it changes | `hit` to stability |
|---|---|---|
| Financial crash | `w -= 0.1*z*(0.5+0.08*growth)` | `11*z*soft` |
| Pandemic | `w -= 0.05*z*soft` | `15*z*soft` |
| Long drought | `nature -= 5*z` and `w -= 0.04*z` | `12*z*(1.3-0.05*care-0.03*teamwork)` |
| War threat | `w -= 0.06*z*soft` | `17*z*(1.4-0.09*teamwork)` |
| Corruption scandal | `P -= z*limits`, after the hit | `0.3*z*P` |
| Technology boom | `w += 0.012*z*(growth+learning)` and `equality -= 0.6*z*(10-sharing)` | 0 |

### Collapse

If stability falls below 12, the system collapses and rebuilds in the same year: `w -= 0.35`, `P = 50`, `stability = 38`, `equality -= 5`. The page counts it.

### Score

The score is the average of the five measures, weighted by what matters to you. All weights start at 5. If all weights are 0, the score is the plain average, and the page says so.

### Random numbers

The same seed gives the same century in every browser. One stream of random numbers deals the shared events. Each system has a stream of its own for its noise. A change to one island therefore leaves the other fifteen exactly as they were.

### 200 centuries

"Was it just luck?" and "Which assumption matters most?" run the same 200 random centuries every time. A different result therefore comes from your settings. The middle 80% leaves out the 20 lowest and the 20 highest scores.

"Which assumption matters most?" moves each assumption one step down and one step up. The one whose changes are largest on average comes first.

## The sixteen systems

| # | System | Growth drive | Sharing | Liberty | Limits on power | Learning | Crisis teamwork | Care for nature |
|--:|---|--:|--:|--:|--:|--:|--:|--:|
| 1 | Free-market capitalism | 8 | 3 | 8 | 6 | 7 | 5 | 3 |
| 2 | Social democracy | 7 | 7 | 8 | 8 | 7 | 7 | 6 |
| 3 | Democratic socialism | 5 | 8 | 7 | 7 | 6 | 6 | 6 |
| 4 | Soviet-style communism | 5 | 7 | 1 | 1 | 2 | 7 | 2 |
| 5 | State capitalism | 8 | 4 | 2 | 2 | 6 | 8 | 3 |
| 6 | Fascism | 5 | 1 | 0 | 0 | 2 | 7 | 2 |
| 7 | Libertarianism | 8 | 2 | 9 | 6 | 7 | 3 | 2 |
| 8 | Anarcho-capitalism | 7 | 1 | 7 | 2 | 6 | 1 | 1 |
| 9 | Social anarchism | 4 | 8 | 8 | 6 | 5 | 2 | 7 |
| 10 | Communist ideal (theory, never reached) | 5 | 10 | 8 | 5 | 4 | 4 | 7 |
| 11 | Trialism | 6 | 6 | 8 | 8 | 9 | 4 | 6 |
| 12 | Commonwealth Model | 7 | 7 | 8 | 8 | 6 | 5 | 8 |
| 13 | The Archipelago | 7 | 5 | 9 | 6 | 8 | 3 | 5 |
| 14 | The Relay | 6 | 6 | 7 | 7 | 6 | 5 | 8 |
| 15 | The Mortal State | 6 | 6 | 7 | 8 | 8 | 3 | 5 |
| 16 | The Two-Coin Republic | 5 | 7 | 7 | 6 | 6 | 6 | 6 |

These numbers are opinions, not measurements. Systems 11 to 16 are untested, and their numbers are probably too kind. No score shows what a system costs in lives: fascist and Soviet-style regimes killed millions of people.

## Change a system

1. Open `js/systems.js` and find the system.
2. Edit its seven `assumptions`, in the order of the table above. The words are there too.
3. Reload the page.

A link holds all seven numbers of each system that was changed on the page. An old link keeps those. For every other system it follows your new numbers.

The tests hold the original numbers and some of their results. After a change, run them to see what to update.

## Files

```
index.html          the page
icon.svg            its icon
css/page.css        its look
js/systems.js       the sixteen systems, in numbers and words
js/model.js         the model, with no page code in it
js/address.js       the settings in the web address
js/look.js          shorelines, and how numbers become heights and colours
js/scene.js         the 3D map
js/sea.js           the sea in the 3D map
js/drawing.js       one island as a flat drawing
js/flatmap.js       the map without WebGL
js/chart.js         the 100-year chart
js/ui.js            helpers for the panels
js/ui-ranking.js    "What matters to you?"
js/ui-system.js     "Selected system"
js/ui-trials.js     the two panels that run 200 centuries
js/ui-notes.js      "How to read an island" and the invented systems
js/app.js           settings, playback and touch: it ties the rest together
js/vendor/          Three.js
fonts/              the typeface
docs/               the picture above
tests/              the tests
package.json        the test commands
package-lock.json   the exact versions the tests use
.github/            runs the tests on GitHub
.nojekyll           tells GitHub Pages to serve the files as they are
```

## Run the tests

You need Node.js 22.

```
npm ci
npx playwright install chromium
npm test
npm run test:browser
```

`npm test` checks the numbers, the address, the islands and the files. It includes a second implementation of the model, written from the equations above. It works without the first two commands.

`npm run test:browser` opens the page in Chromium and uses it like a visitor. It covers screens from 320 to 1280 pixels wide, with and without WebGL. It takes several minutes.

GitHub runs both on every pull request and on every push to `main`.

## Made with

- [Three.js](https://threejs.org) r128, under the MIT licence: `js/vendor/three.LICENSE.txt`
- [Radio Canada](https://github.com/cbcrc/radiocanadafonts), a typeface under the SIL Open Font License 1.1: `fonts/radio-canada.LICENSE.txt`
