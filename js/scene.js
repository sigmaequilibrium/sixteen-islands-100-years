'use strict';

/*
 * The 3D map: sixteen islands, the sea around them, a low sun and a camera.
 *
 * The map is eight meshes: one draw call each, and five more when the shadows change.
 * Walls, houses, roofs, trees, smoke and markers are instanced. When the year changes,
 * their heights and sizes are written straight into the arrays made at the start.
 * The code here creates no object and no array per frame, and a camera at rest is left alone.
 */
const Scene = (() => {
  const COUNT = 16;
  const FIELD_OF_VIEW = 30;
  const PUFFS = 9; // smoke over a collapse, per island
  const CLOSEST = 1.4; // how far the camera goes in: 0 shows all, 1 frames one island
  const TIP = 7; // no marker stands higher than this in All view
  const LOWEST = 1.7; // and none lower
  const ROOM = 0.5; // how much higher than that a marker must at least be able to stand
  // What has to be in the picture in All view: the shores and the markers.
  const CORNERS = Look.ISLANDS.flatMap(({ x, z, pieces }) => [
    { x, z, isMarker: true },
    ...pieces.flatMap((piece) => Look.points(piece, piece.shore).map((p) => ({ x: x + p.x, z: z + p.z, isMarker: false }))),
  ]);
  const TURN = Math.PI * 2;

  const { linear } = Sea;
  const ease = (t) => t * t * (3 - 2 * t);
  const toLinear = (byte) => {
    const c = byte / 255;
    return c < 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };

  /* ---------- Shapes ---------- */

  // Collects flat triangles, each with its own shade and tint number.
  function triangles() {
    const positions = [], normals = [], colours = [], tints = [];
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    return {
      add(p, q, r, tint, shade) {
        a.fromArray(p); b.fromArray(q); c.fromArray(r);
        const normal = b.sub(a).cross(c.sub(a)).normalize();
        for (const corner of [p, q, r]) {
          positions.push(...corner);
          normals.push(normal.x, normal.y, normal.z);
          colours.push(shade, shade, shade);
          tints.push(tint);
        }
      },
      geometry() {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
        g.setAttribute('aTint', new THREE.Float32BufferAttribute(tints, 1));
        return g;
      },
    };
  }

  // Every island in one geometry. Tints 0 to 15 are the shores, 16 to 31 the land.
  function landGeometry() {
    const faces = triangles();
    let grain = 1;
    const uneven = () => { // small repeatable differences, so that the facets show
      grain = (grain * 16807) % 2147483647;
      return grain / 2147483647 - 0.5;
    };
    Look.ISLANDS.forEach((island, i) => {
      for (const p of island.pieces) {
        const n = p.shore.length;
        const ring = (radii, factor, out, y, rough) => radii.map((r, k) => {
          const angle = (k / n) * TURN;
          const reach = r * factor + out;
          return [
            island.x + p.x + reach * Math.cos(angle),
            y + rough * uneven(),
            island.z + p.z + reach * Math.sin(angle),
          ];
        });
        const middle = (Look.EDGE + Look.CROWN) / 2 + 0.04;
        const rings = [
          { points: ring(p.shore, 1, 0.5, -0.4, 0), tint: i },
          { points: ring(p.shore, 1, 0, 0.05, 0), tint: i },
          { points: ring(p.land, 1, 0.02, 0.3, 0), tint: i },
          { points: ring(p.land, 1, 0, Look.EDGE, 0), tint: i + COUNT },
          { points: ring(p.land, 0.52, 0, middle, 0.12), tint: i + COUNT },
        ];
        const top = [island.x + p.x, Look.CROWN, island.z + p.z];
        for (let k = 0; k < n; k++) {
          const next = (k + 1) % n;
          for (let r = 1; r < rings.length; r++) {
            const outer = rings[r - 1].points, inner = rings[r].points;
            const shade = 1 + 0.1 * uneven();
            faces.add(outer[k], inner[next], outer[next], rings[r].tint, shade);
            faces.add(outer[k], inner[k], inner[next], rings[r].tint, shade);
          }
          const last = rings[rings.length - 1].points;
          faces.add(last[k], top, last[next], i + COUNT, 1 + 0.1 * uneven());
        }
      }
    });
    return faces.geometry();
  }

  // Joins simple shapes into one, each in its own colour, with flat faces.
  function joined(...parts) {
    const faces = { position: [], normal: [], color: [] };
    for (const { shape, colour } of parts) {
      const flat = shape.index ? shape.toNonIndexed() : shape;
      flat.computeVertexNormals();
      const c = linear(colour);
      faces.position.push(...flat.attributes.position.array);
      faces.normal.push(...flat.attributes.normal.array);
      for (let k = 0; k < flat.attributes.position.count; k++) faces.color.push(c.r, c.g, c.b);
    }
    const g = new THREE.BufferGeometry();
    for (const name of Object.keys(faces)) g.setAttribute(name, new THREE.Float32BufferAttribute(faces[name], 3));
    return g;
  }

  // Writes where an instance stands and how it is turned. sy is its height.
  function place(array, k, x, y, z, turn, sx, sy, sz) {
    const at = k * 16;
    const cos = Math.cos(turn), sin = Math.sin(turn);
    array[at] = cos * sx; array[at + 1] = 0; array[at + 2] = -sin * sx; array[at + 3] = 0;
    array[at + 4] = 0; array[at + 5] = sy; array[at + 6] = 0; array[at + 7] = 0;
    array[at + 8] = sin * sz; array[at + 9] = 0; array[at + 10] = cos * sz; array[at + 11] = 0;
    array[at + 12] = x; array[at + 13] = y; array[at + 14] = z; array[at + 15] = 1;
  }

  /* ---------- Markers ---------- */

  // Numbered discs that keep their size on screen. One texture holds all of them, in
  // a row for each look: plain, selected, compared and collapsing.
  const PLAIN = 0, SELECTED = 1, COMPARED = 2, COLLAPSING = 3;
  const BIG = 1.2; // how much larger the last three are drawn
  const DIGIT = 0.52; // the size of the digits, as a share of the marker
  const LOOKS = [['#ffffff', '#13252d', '#14252d8c'], ['#a3195b', '#ffffff', '#ffffff'], ['#0b66a8', '#ffffff', '#ffffff'], ['#d02f16', '#ffffff', '#ffffff']];
  function createMarkers() {
    const picture = document.createElement('canvas');
    const texture = new THREE.CanvasTexture(picture);
    texture.minFilter = texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;

    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    const spots = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 4), 4);
    const looks = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 2), 2);
    spots.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('aSpot', spots); // x, y, z and scale
    geometry.setAttribute('aLook', looks); // number and row
    geometry.instanceCount = COUNT;

    const uniforms = { uPicture: { value: texture }, uSize: { value: new THREE.Vector2() } };
    const material = new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      vertexShader: `
        attribute vec4 aSpot;
        attribute vec2 aLook;
        uniform vec2 uSize;
        varying vec2 vAt;
        void main() {
          vAt = vec2((aLook.x + position.x * 0.5 + 0.5) / 16.0, 1.0 - (aLook.y + 0.5 - position.y * 0.5) / 4.0);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(aSpot.xyz, 1.0);
          gl_Position.xy += (position.xy + vec2(0.0, 1.0)) * uSize * aSpot.w * gl_Position.w;
        }`,
      fragmentShader: `
        uniform sampler2D uPicture;
        varying vec2 vAt;
        void main() {
          gl_FragColor = texture2D(uPicture, vAt);
          if (gl_FragColor.a < 0.02) discard;
        }`,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;

    // size: the width of a disc with its point, in pixels of the screen itself
    function paint(size) {
      const cell = Math.ceil(size);
      picture.width = cell * 16;
      picture.height = cell * LOOKS.length;
      const pen = picture.getContext('2d');
      pen.textAlign = 'center';
      pen.textBaseline = 'alphabetic';
      pen.font = `700 ${cell * DIGIT}px "Radio Canada", system-ui, sans-serif`;
      LOOKS.forEach(([disc, ink, rim], row) => {
        for (let i = 0; i < COUNT; i++) {
          const x = (i + 0.5) * cell;
          const y = (row + 0.45) * cell;
          const r = cell * 0.385;
          pen.beginPath();
          pen.arc(x, y, r, Math.PI * 0.68, Math.PI * 0.32);
          pen.lineTo(x, (row + 0.94) * cell); // with its rim it stays inside the cell
          pen.closePath();
          pen.lineWidth = cell * 0.06;
          pen.strokeStyle = rim;
          pen.stroke();
          pen.fillStyle = disc;
          pen.fill();
          pen.fillStyle = ink;
          pen.fillText(String(i + 1), x, y + cell * DIGIT * 0.36);
        }
      });
      texture.needsUpdate = true;
    }

    return { mesh, spots, looks, uniforms, paint };
  }

  /* ---------- The map ---------- */

  // Returns null where the browser has no WebGL.
  function create(canvas) {
    if (typeof THREE === 'undefined') return null;
    const wanted = { alpha: false, antialias: true, depth: true, stencil: false };
    const context = canvas.getContext('webgl2', wanted) || canvas.getContext('webgl', wanted);
    if (!context) return null;

    const renderer = new THREE.WebGLRenderer({ canvas, context, antialias: true });
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.info.autoReset = false; // so that the count includes the shadows

    const scene = new THREE.Scene();
    scene.background = linear(0x12707c);
    const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 1, 1, 200);

    // The light stays put and the archipelago turns, so it is lit alike from every side.
    scene.add(new THREE.HemisphereLight(linear(0xcfe6f0), linear(0x5f6f63), 0.78));
    const sun = new THREE.DirectionalLight(linear(0xffd9a6), 1.12);
    sun.position.set(-31, 21, 15);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024); // coarse on purpose: it softens the edges
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.05;
    Object.assign(sun.shadow.camera, { left: -28, right: 28, top: 19, bottom: -19, near: 8, far: 75 });
    scene.add(sun);

    const world = new THREE.Group();
    scene.add(world);
    const sea = Sea.create();
    world.add(sea.mesh);

    const tints = new Float32Array(COUNT * 2 * 3);
    const landMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });
    landMaterial.onBeforeCompile = (shader) => {
      shader.uniforms.uTints = { value: tints };
      shader.vertexShader = shader.vertexShader
        .replace('void main() {', 'attribute float aTint;\nuniform vec3 uTints[32];\nvoid main() {')
        .replace('#include <color_vertex>', '#include <color_vertex>\nvColor *= uTints[int(aTint + 0.5)];');
    };
    const land = new THREE.Mesh(landGeometry(), landMaterial);
    land.castShadow = land.receiveShadow = true;
    world.add(land);

    function instances(geometry, material, count, shadows) {
      const mesh = new THREE.InstancedMesh(geometry, material, count);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = shadows;
      world.add(mesh);
      return mesh;
    }

    const painted = new THREE.MeshLambertMaterial({ vertexColors: true });
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const pyramid = new THREE.ConeGeometry(0.54, 0.46, 4).rotateY(Math.PI / 4).translate(0, 0.23, 0);
    const trunk = new THREE.CylinderGeometry(0.06, 0.09, 0.4, 5).translate(0, 0.2, 0);
    const crown = new THREE.IcosahedronGeometry(0.4, 0).scale(1, 1.25, 1).translate(0, 0.74, 0);
    const puff = new THREE.SphereGeometry(1, 12, 8);

    const walls = instances(joined({ shape: box, colour: 0x5b5866 }), painted, Look.ISLANDS.reduce((n, i) => n + i.walls.length, 0), true);
    const houses = instances(joined({ shape: box, colour: 0xf6ecdd }), painted, COUNT * Look.BUILDINGS, true);
    const roofs = instances(joined({ shape: pyramid, colour: 0x566a93 }), painted, COUNT * Look.BUILDINGS, true);
    const trees = instances(joined({ shape: trunk, colour: 0x6a5240 }, { shape: crown, colour: 0x2f7d4a }), painted, COUNT * Look.TREES, true);
    const haze = new THREE.MeshLambertMaterial({ color: linear(0x8b979f), emissive: linear(0x5d686f), transparent: true, opacity: 0.66, depthWrite: false });
    const smoke = instances(puff, haze, COUNT * PUFFS, false);
    const markers = createMarkers();
    world.add(markers.mesh);

    // Walls, houses and trees stay where they are, so their places are written only here.
    const wallOwner = new Uint8Array(walls.count);
    const wallMatrix = walls.instanceMatrix.array;
    const houseMatrix = houses.instanceMatrix.array;
    const roofMatrix = roofs.instanceMatrix.array;
    const treeMatrix = trees.instanceMatrix.array;
    const smokeMatrix = smoke.instanceMatrix.array;
    const spots = markers.spots.array;
    const turnOf = (k) => ((k * 0.754877666) % 1 - 0.5) * 0.7;
    let wallCount = 0;
    Look.ISLANDS.forEach((island, i) => {
      for (const w of island.walls) {
        wallOwner[wallCount] = i;
        place(wallMatrix, wallCount++, island.x + w.x, 0.16, island.z + w.z, Math.atan2(-w.dz, w.dx), Math.hypot(w.dx, w.dz) + 0.1, 0, 0.3);
      }
      island.buildings.forEach((b, k) => {
        const n = i * Look.BUILDINGS + k;
        place(houseMatrix, n, island.x + b.x, b.y - 0.12, island.z + b.z, turnOf(n), 0.68, 0, 0.68);
        place(roofMatrix, n, island.x + b.x, 0, island.z + b.z, turnOf(n), 1, 1, 1);
      });
      island.trees.forEach((t, k) => {
        place(treeMatrix, i * Look.TREES + k, island.x + t.x, t.y - 0.05, island.z + t.z, turnOf(k) * 6, 0, 0, 0);
      });
      spots[i * 4] = island.x;
      spots[i * 4 + 2] = island.z;
      markers.looks.array[i * 2] = i;
    });

    /* ---------- One moment of the century ---------- */

    const tops = new Float32Array(COUNT); // where each marker would like to stand: above the towers
    const falling = new Uint8Array(COUNT); // whether the marker of an island warns of a collapse
    const marked = { selected: 0, compared: -1 };
    let shadowsStale = true;

    function pose(histories, year) {
      const from = Math.min(Model.YEARS - 1, Math.floor(year));
      const part = year - from;
      for (let i = 0; i < COUNT; i++) {
        const h = histories[i];
        const wealth = h.wealth[from] + (h.wealth[from + 1] - h.wealth[from]) * part;
        const equality = h.equality[from] + (h.equality[from + 1] - h.equality[from]) * part;
        const freedom = h.freedom[from] + (h.freedom[from + 1] - h.freedom[from]) * part;
        const stability = h.stability[from] + (h.stability[from + 1] - h.stability[from]) * part;
        const nature = h.nature[from] + (h.nature[from + 1] - h.nature[from]) * part;
        const fall = Look.fallAt(h.collapses, year);
        const island = Look.ISLANDS[i];

        Look.shoreColour(stability + (Model.COLLAPSE_BELOW - stability) * fall, tints, i * 3);
        Look.landColour(nature, tints, (COUNT + i) * 3);
        for (let c = 0; c < 3; c++) {
          tints[i * 3 + c] = toLinear(tints[i * 3 + c]);
          tints[(COUNT + i) * 3 + c] = toLinear(tints[(COUNT + i) * 3 + c]);
        }

        const tower = Look.buildingHeight(wealth, equality, true) * (1 - 0.6 * fall);
        const house = Look.buildingHeight(wealth, equality, false) * (1 - 0.6 * fall);
        for (let k = 0; k < Look.BUILDINGS; k++) {
          const b = island.buildings[k];
          const at = (i * Look.BUILDINGS + k) * 16;
          const height = (b.tower ? tower : house) + 0.12;
          const lean = fall * 0.3 * (k % 2 ? 1 : -1); // walls give way to either side
          houseMatrix[at + 4] = lean * height;
          houseMatrix[at + 5] = height;
          roofMatrix[at + 12] = houseMatrix[at + 12] + lean * height;
          roofMatrix[at + 13] = b.y - 0.13 + height;
        }
        for (let k = 0; k < Look.TREES; k++) {
          const at = (i * Look.TREES + k) * 16;
          const size = Look.treeSize(nature, island.trees[k].rank);
          const turn = turnOf(k) * 6;
          treeMatrix[at] = treeMatrix[at + 10] = Math.cos(turn) * size;
          treeMatrix[at + 5] = size;
          treeMatrix[at + 8] = Math.sin(turn) * size;
          treeMatrix[at + 2] = -treeMatrix[at + 8];
        }
        for (let k = 0; k < PUFFS; k++) {
          // Each puff grows as it rises, and is gone by the time it starts again.
          const at = (i * PUFFS + k) * 16;
          const rise = (k / PUFFS + year * 0.31) % 1;
          const size = fall * (0.4 + 0.9 * rise) * Math.min(1, rise * 8, (1 - rise) * 4);
          smokeMatrix[at] = smokeMatrix[at + 5] = smokeMatrix[at + 10] = size;
          smokeMatrix[at + 12] = island.x + 2.4 * rise * rise + (k % 2 ? 0.25 : -0.25);
          smokeMatrix[at + 13] = 0.9 + 6.8 * rise;
          smokeMatrix[at + 14] = island.z + (k % 3 - 1) * 0.4;
          smokeMatrix[at + 15] = 1;
        }
        tops[i] = Look.CROWN + tower + 0.75;
        sea.marks.image.data[i * 4] = 255 * fall;
        falling[i] = fall > 0.25 ? 1 : 0;
      }
      for (let k = 0; k < wallCount; k++) {
        const h = histories[wallOwner[k]].freedom;
        wallMatrix[k * 16 + 5] = 0.25 + Look.wallHeight(h[from] + (h[from + 1] - h[from]) * part);
      }
      walls.instanceMatrix.needsUpdate = houses.instanceMatrix.needsUpdate = roofs.instanceMatrix.needsUpdate = true;
      trees.instanceMatrix.needsUpdate = smoke.instanceMatrix.needsUpdate = true;
      sea.marks.needsUpdate = true;
      dressMarkers();
      shadowsStale = true;
    }

    function mark(selected, compared) {
      marked.selected = selected;
      marked.compared = compared;
      for (let i = 0; i < COUNT; i++) {
        sea.marks.image.data[i * 4 + 1] = i === selected ? 255 : 0;
        sea.marks.image.data[i * 4 + 2] = i === compared ? 255 : 0;
      }
      sea.marks.needsUpdate = true;
      dressMarkers();
    }

    function dressMarkers() {
      for (let i = 0; i < COUNT; i++) {
        const look = i === marked.selected ? SELECTED : falling[i] ? COLLAPSING : i === marked.compared ? COMPARED : PLAIN;
        markers.looks.array[i * 2 + 1] = look;
        spots[i * 4 + 3] = look === PLAIN ? 1 : BIG;
      }
      markers.looks.needsUpdate = markers.spots.needsUpdate = true;
    }

    /* ---------- Camera ---------- */

    // `near` runs from 0, all islands, to 1, one island, and a little beyond.
    const eye = { near: 0, x: 0, z: 0, yaw: 0 };
    const flight = { t: 1, time: 1, near: 0, x: 0, z: 0, toNear: 0, toX: 0, toZ: 0, hop: 0 };
    const motion = {
      spin: 0, // speed left over from a swipe
      life: 0, // how strongly the water moves: 1 while anything happens, then it settles
    };
    let isAimed = false; // whether the camera stands where all this says
    let width = 1, height = 1, tall = 1; // tall: tangent of half the field of view
    let pitchAll = 0.8;
    let highest = 0; // how high a marker may stand in All view
    let cap = 0; // how high it may stand now, with the camera where it is
    const margins = { top: 0, bottom: 0 }; // pixels to keep free of islands in All view
    const fits = []; // how far back and how far aside to stand, for a quarter turn

    // Fits all islands into the picture, first with markers as high as they may ever
    // stand. Where the rows are too close together for that, it fits them again with
    // the room that the markers can use. Returns whether that is enough.
    function fitAll() {
      highest = TIP;
      fit();
      if (highest < TIP) {
        highest = Math.max(highest, LOWEST + ROOM);
        fit();
      }
      return highest >= LOWEST + ROOM;
    }

    // Finds the camera distance at which every island and marker is in the picture,
    // for 17 steps of a quarter turn. The grid is the same from all four sides.
    function fit() {
      const tip = highest;
      const aspect = width / height;
      const free = width / Math.max(1, height - margins.top - margins.bottom);
      pitchAll = Math.asin(Math.min(0.81, Math.max(0.66, (40 / free - 6) / 40)));
      const sin = Math.sin(pitchAll), cos = Math.cos(pitchAll);
      const disc = markers.pixels * BIG;
      const side = tall * aspect * (1 - 16 / width);
      const below = tall * (1 - (2 * margins.bottom + 16) / height);
      const above = tall * (1 - (2 * margins.top + 2 * disc + 12) / height);
      fits.length = 0;
      for (let step = 0; step <= 16; step++) {
        const yaw = (step / 16) * (Math.PI / 2);
        const yawCos = Math.cos(yaw), yawSin = Math.sin(yaw);
        let far = 0, shift = 0, low = -12, high = 12;
        for (let round = 0; round < 16; round++) {
          shift = (low + high) / 2;
          let wide = 0, up = 0, down = 0;
          for (const corner of CORNERS) {
            const x = corner.x * yawCos + corner.z * yawSin;
            const z = corner.z * yawCos - corner.x * yawSin - shift;
            const y = corner.isMarker ? tip : 0;
            const back = y * sin + z * cos;
            const rise = y * cos - z * sin;
            wide = Math.max(wide, Math.abs(x) / side + back);
            up = Math.max(up, rise / above + back);
            down = Math.max(down, -rise / below + back);
          }
          far = Math.max(wide, up, down);
          if (up > down) high = shift; else low = shift;
        }
        fits.push(far, shift);
        highest = Math.min(highest, clearance(far, shift, sin, cos, disc));
      }
    }

    // How high a marker may stand without covering the one on the island behind it,
    // even if that one stands as low as it can. All rows are tried.
    function clearance(far, shift, sin, cos, disc) {
      let least = TIP;
      for (let row = 0; row < 3; row++) {
        const back = (row - 1.5) * Look.SPACING - shift;
        const front = back + Look.SPACING;
        const lowest = (LOWEST * cos - back * sin) / (far - LOWEST * sin - back * cos);
        const limit = lowest - ((0.8 * disc + 3) / height) * 2 * tall;
        least = Math.min(least, (limit * (far - front * cos) + front * sin) / (cos + limit * sin));
      }
      return least;
    }

    function resize(top = 0, bottom = 0) {
      isAimed = false;
      margins.top = top;
      margins.bottom = bottom;
      width = Math.max(1, canvas.clientWidth);
      height = Math.max(1, canvas.clientHeight);
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      renderer.setPixelRatio(ratio);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      tall = Math.tan((FIELD_OF_VIEW * Math.PI) / 360);
      // Markers shrink where the rows are too close together to clear each other.
      markers.pixels = width < 520 ? 29 : 34;
      while (!fitAll() && markers.pixels > 16) markers.pixels -= 1;
      markers.uniforms.uSize.value.set(markers.pixels / width, markers.pixels / height);
      markers.paint(markers.pixels * BIG * ratio);
    }

    // Gets everything in place for a picture. A camera at rest is left alone.
    function aim() {
      if (!isAimed) aimCamera();
      isAimed = true;
      for (let i = 0; i < COUNT; i++) spots[i * 4 + 1] = Math.min(tops[i], cap);
      markers.spots.needsUpdate = true;
    }

    function aimCamera() {
      const hop = flight.t < 1 ? flight.hop * Math.sin(Math.PI * ease(flight.t)) : 0;
      const near = Math.max(0, eye.near - hop);
      const close = ease(Math.min(1, near));

      const quarter = (((eye.yaw / (Math.PI / 2)) % 1) + 1) % 1 * 16;
      const k = Math.min(15, Math.floor(quarter));
      const far = fits[k * 2] + (fits[k * 2 + 2] - fits[k * 2]) * (quarter - k);
      const shift = fits[k * 2 + 1] + (fits[k * 2 + 3] - fits[k * 2 + 1]) * (quarter - k);

      const framed = 7.4 / (tall * Math.min(1, camera.aspect * 1.04));
      const distance = far * Math.pow(framed / far, near);
      const pitch = pitchAll + (0.6 - pitchAll) * close;
      const cos = Math.cos(eye.yaw), sin = Math.sin(eye.yaw);
      const x = (eye.x * cos + eye.z * sin) * close;
      const z = (eye.z * cos - eye.x * sin) * close + shift * (1 - close);
      const y = 1.7 * close;
      camera.position.set(x, y + distance * Math.sin(pitch), z + distance * Math.cos(pitch));
      camera.lookAt(x, y, z);
      camera.near = distance * 0.2;
      camera.far = distance + 90;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      world.rotation.y = eye.yaw;
      world.updateMatrixWorld();
      cap = highest + TIP * close;
      sea.uniforms.uPixel.value = (2 * tall * distance) / height / Math.min(window.devicePixelRatio || 1, 2);
    }

    // Moves the camera to show all islands (near = 0) or to frame one of them.
    function fly(near, island, atOnce) {
      const target = Look.ISLANDS[island];
      if (eye.near < 0.02) { eye.x = target.x; eye.z = target.z; }
      const across = Math.hypot(target.x - eye.x, target.z - eye.z);
      Object.assign(flight, {
        t: 0, time: atOnce ? 0 : 0.75 + across * 0.02, near: eye.near, x: eye.x, z: eye.z,
        toNear: near, toX: target.x, toZ: target.z, hop: Math.min(0.45, across * 0.03) * Math.min(1, near),
      });
      motion.spin = 0;
      if (atOnce) advanceFlight(1);
    }

    function advanceFlight(dt) {
      flight.t = flight.time > 0 ? Math.min(1, flight.t + dt / flight.time) : 1;
      const t = ease(flight.t);
      eye.near = flight.near + (flight.toNear - flight.near) * t;
      eye.x = flight.x + (flight.toX - flight.x) * t;
      eye.z = flight.z + (flight.toZ - flight.z) * t;
      isAimed = false;
    }

    function turn(angle) {
      eye.yaw += angle;
      isAimed = false;
      shadowsStale = true;
    }

    /* ---------- Reading the screen ---------- */

    const point = new THREE.Vector3();
    // Where a place on an island is on the canvas, in CSS pixels.
    function onScreen(i, x, y, z) {
      point.set(Look.ISLANDS[i].x + x, y, Look.ISLANDS[i].z + z).applyMatrix4(world.matrixWorld).project(camera);
      point.x = (point.x * 0.5 + 0.5) * width;
      point.y = (0.5 - point.y * 0.5) * height;
      return point;
    }

    // The island at a point of the canvas, or -1. An island is caught by its shore,
    // its towers and its marker.
    function pick(px, py) {
      aim();
      let found = -1, best = 1.04;
      for (let i = 0; i < COUNT; i++) {
        const base = onScreen(i, 0, 0.4, 0);
        const bx = base.x, by = base.y;
        const half = Look.SPACING / 2;
        const edge = onScreen(i, half * Math.cos(eye.yaw), 0.4, half * Math.sin(eye.yaw));
        const reach = Math.max(22, Math.hypot(edge.x - bx, edge.y - by));
        const top = onScreen(i, 0, spots[i * 4 + 1], 0).y - markers.pixels;
        const flat = 0.72; // the shore is seen at a slant
        const dy = py > by ? (py - by) / flat : py < top ? top - py : 0;
        const nearShore = Math.hypot(px - bx, (py - by) / flat) / reach;
        const nearMast = Math.hypot(px - bx, dy) / Math.max(22, reach * 0.4);
        const miss = Math.min(nearShore, nearMast);
        if (miss < best) { best = miss; found = i; }
      }
      return found;
    }

    // For the tests: the box each island and its marker fill on the canvas.
    function boxes() {
      aim();
      return Look.ISLANDS.map((island, i) => {
        const box = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
        for (const p of island.pieces) {
          Look.points(p, p.shore).forEach(({ x, z }) => {
            const at = onScreen(i, x, 0, z);
            box.left = Math.min(box.left, at.x); box.right = Math.max(box.right, at.x);
            box.top = Math.min(box.top, at.y); box.bottom = Math.max(box.bottom, at.y);
          });
        }
        const tip = onScreen(i, 0, spots[i * 4 + 1], 0);
        const size = markers.pixels * spots[i * 4 + 3];
        return { ...box, marker: { x: tip.x, y: tip.y - size * 0.55, radius: size * 0.415, digits: size * DIGIT } };
      });
    }

    /* ---------- Frames ---------- */

    // Moves camera and water on. Returns whether another frame is needed.
    function tick(dt, lively) {
      const flying = flight.t < 1;
      if (flying) advanceFlight(dt);
      if (motion.spin) {
        turn(motion.spin * dt);
        motion.spin *= Math.exp(-4 * dt);
        if (Math.abs(motion.spin) < 0.02) motion.spin = 0;
      }
      const wanted = lively || flying || motion.spin ? 1 : 0;
      motion.life += (wanted - motion.life) * Math.min(1, dt * 2.5);
      if (!wanted && motion.life < 0.03) motion.life = 0;
      sea.uniforms.uTime.value += dt * motion.life;
      return wanted > 0 || motion.life > 0;
    }

    function draw() {
      aim();
      if (shadowsStale) renderer.shadowMap.needsUpdate = true;
      shadowsStale = false;
      renderer.info.reset();
      renderer.render(scene, camera);
    }

    resize();
    fly(0, 0, true);

    return {
      pose, mark, fly, turn, pick, boxes, tick, draw, resize,
      CLOSEST,
      spin(speed) { motion.spin = speed; },
      repaint() { markers.paint(markers.pixels * BIG * Math.min(window.devicePixelRatio || 1, 2)); },
      get yaw() { return eye.yaw; },
      get near() { return eye.near; },
      stats: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, frames: renderer.info.render.frame }),
      context,
    };
  }

  return { create };
})();
