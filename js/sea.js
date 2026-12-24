'use strict';

/*
 * The sea: a flat sheet coloured like the depth tints of a nautical chart. It is
 * pale along a shore and darker further out, with a line where each tint ends.
 */
const Sea = (() => {
  const SIZE = 48; // the square around the islands for which depths are known
  const TEXELS = 256;
  const FURTHEST = 2.6; // the greatest distance to a shore that is measured

  // For every point of the square: how far the nearest shore is, and whose it is.
  // The shader reads both from textures, so this is worked out only once.
  function survey() {
    const nearest = new Float32Array(TEXELS * TEXELS).fill(FURTHEST);
    const owners = new Uint8Array(TEXELS * TEXELS);
    const step = SIZE / TEXELS;
    Look.ISLANDS.forEach((island, i) => {
      for (const p of island.pieces) {
        const n = p.shore.length;
        const corners = new Float32Array(n * 2 + 2);
        for (let k = 0; k <= n; k++) {
          const angle = (k / n) * Math.PI * 2;
          corners[k * 2] = p.shore[k % n] * Math.cos(angle);
          corners[k * 2 + 1] = p.shore[k % n] * Math.sin(angle);
        }
        const widest = Math.max(...p.shore);
        const cx = island.x + p.x + SIZE / 2;
        const cz = island.z + p.z + SIZE / 2;
        const from = (c) => Math.max(0, Math.floor((c - widest - FURTHEST) / step));
        const to = (c) => Math.min(TEXELS - 1, Math.ceil((c + widest + FURTHEST) / step));
        for (let row = from(cz); row <= to(cz); row++) {
          for (let col = from(cx); col <= to(cx); col++) {
            const at = row * TEXELS + col;
            const x = (col + 0.5) * step - cx;
            const z = (row + 0.5) * step - cz;
            const r = Math.hypot(x, z);
            if (r - widest >= nearest[at]) continue;
            const side = ((Math.atan2(z, x) / (Math.PI * 2) + 1) % 1) * n;
            const k = Math.floor(side) % n;
            if (r < p.shore[k] + (p.shore[(k + 1) % n] - p.shore[k]) * (side % 1)) {
              nearest[at] = 0; // on land
              owners[at] = i;
              continue;
            }
            let squared = nearest[at] * nearest[at];
            for (let c = 0; c < n * 2; c += 2) {
              const ax = corners[c], az = corners[c + 1];
              const bx = corners[c + 2] - ax, bz = corners[c + 3] - az;
              const t = Math.min(1, Math.max(0, ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz)));
              const dx = x - ax - bx * t, dz = z - az - bz * t;
              squared = Math.min(squared, dx * dx + dz * dz);
            }
            if (squared < nearest[at] * nearest[at]) owners[at] = i;
            nearest[at] = Math.sqrt(squared);
          }
        }
      }
    });
    return { depths: Uint8Array.from(nearest, (d) => (d / FURTHEST) * 255), owners };
  }

  const VERTEX = `
    varying vec2 vMap;
    varying vec2 vAir;
    void main() {
      vMap = position.xz;
      vAir = (modelMatrix * vec4(position, 1.0)).xz;`;

  const FRAGMENT = `
    uniform sampler2D uDepths;
    uniform sampler2D uOwners;
    uniform sampler2D uMarks;
    uniform float uTime;
    uniform float uPixel;
    uniform vec3 uDeep;
    uniform vec3 uMiddle;
    uniform vec3 uShallow;
    uniform vec3 uFoam;
    uniform vec3 uRust;
    uniform vec3 uGlow;
    varying vec2 vMap;
    varying vec2 vAir;

    float scatter(vec2 p) {
      p = fract(p * vec2(0.1031, 0.1030));
      p += dot(p, p.yx + 33.33);
      return fract((p.x + p.y) * p.x);
    }

    float line(float distance, float width) {
      return 1.0 - smoothstep(width, width + 1.5 * uPixel, abs(distance));
    }
    void main() {`;

  const COLOUR = `
      vec2 swell = vec2(
        sin(vMap.y * 1.35 + uTime * 0.9) + sin(vMap.x * 0.8 - uTime * 0.55),
        sin(vMap.x * 1.55 - uTime * 0.8) + sin(vMap.y * 0.7 + uTime * 0.5));
      float away = texture2D(uDepths, (vMap + 0.055 * swell) / SIZE + 0.5).r * FURTHEST;
      float still = texture2D(uDepths, vMap / SIZE + 0.5).r * FURTHEST;

      // The island this water belongs to, and what is marked there: r a collapse,
      // g selected, b compared.
      float owner = floor(texture2D(uOwners, vMap / SIZE + 0.5).r * 255.0 + 0.5);
      vec4 mark = texture2D(uMarks, vec2((owner + 0.5) / 16.0, 0.5));

      float shallow = 1.0 - smoothstep(0.62 - uPixel, 0.62 + uPixel, away);
      float middle = 1.0 - smoothstep(1.5 - uPixel, 1.5 + uPixel, away);
      float roll = 0.5 + 0.5 * sin(vAir.x * 0.21 + vAir.y * 0.33 + 1.3 * sin(vAir.x * 0.13 - uTime * 0.12));
      vec3 sea = mix(uDeep * (0.9 + 0.2 * roll), uMiddle, middle);
      sea = mix(sea, mix(uShallow, uRust, mark.r), shallow);
      sea = mix(sea, uFoam, 0.38 * line(away - 1.5, 0.02) + 0.3 * line(away - 2.35, 0.015));

      // Waves lap at the shore. A collapse stirs them up.
      float lap = 0.1 + 0.06 * sin(uTime * 1.3 + vMap.x * 1.1 + vMap.y * 0.9) + 0.25 * mark.r;
      sea = mix(sea, uFoam, 0.85 * (1.0 - smoothstep(lap, lap + 0.05 + uPixel, away)));

      // The selected island is ringed in full, the compared one in dashes.
      vec2 around = vMap - (vec2(mod(owner, 4.0), floor(owner / 4.0)) - 1.5) * SPACING;
      float dash = step(0.0, sin(atan(around.y, around.x) * 20.0));
      sea = mix(sea, vec3(1.0), line(still - 0.62, 0.055) * max(mark.g, mark.b * dash));

      // Low sun on the water: short bright strokes that come and go.
      vec2 grid = vAir * vec2(0.55, 1.7);
      vec2 spot = floor(grid);
      vec2 in_ = fract(grid) - 0.5;
      float luck = scatter(spot);
      float shine = smoothstep(0.55, 1.0, sin(uTime * (0.5 + luck) + luck * 60.0));
      float stroke = (1.0 - smoothstep(0.1, 0.42, abs(in_.x))) * (1.0 - smoothstep(0.03, 0.12 + uPixel, abs(in_.y)));
      totalEmissiveRadiance += uGlow * step(0.86, luck) * shine * stroke * smoothstep(0.75, 1.3, away);

      diffuseColor.rgb = sea;`;

  // Colours are chosen as they appear on screen. The renderer works in linear light.
  const linear = (hex) => new THREE.Color(hex).convertSRGBToLinear();

  function create() {
    const { depths, owners } = survey();
    const chart = (values, filter) => {
      const texture = new THREE.DataTexture(values, TEXELS, TEXELS, THREE.LuminanceFormat);
      texture.magFilter = texture.minFilter = filter;
      texture.needsUpdate = true;
      return texture;
    };
    const marks = new THREE.DataTexture(new Uint8Array(16 * 4), 16, 1, THREE.RGBAFormat);
    marks.needsUpdate = true;

    const uniforms = {
      uDepths: { value: chart(depths, THREE.LinearFilter) },
      uOwners: { value: chart(owners, THREE.NearestFilter) },
      uMarks: { value: marks },
      uTime: { value: 0 },
      uPixel: { value: 0.1 },
      uDeep: { value: linear(0x12707c) },
      uMiddle: { value: linear(0x1f8d93) },
      uShallow: { value: linear(0x54bdb2) },
      uFoam: { value: linear(0xf3fbf4) },
      uRust: { value: linear(0xa65a45) },
      uGlow: { value: linear(0xffdca0) },
    };
    const material = new THREE.MeshLambertMaterial();
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader.replace('void main() {', VERTEX);
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', FRAGMENT)
        .replace('#include <color_fragment>', COLOUR)
        .replace(/\bSIZE\b/g, SIZE.toFixed(1))
        .replace(/\bSPACING\b/g, Look.SPACING.toFixed(1))
        .replace(/\bFURTHEST\b/g, FURTHEST.toFixed(1));
    };
    const geometry = new THREE.PlaneGeometry(200, 200);
    geometry.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    return { mesh, uniforms, marks };
  }

  return { create, linear };
})();
