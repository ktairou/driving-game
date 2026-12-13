import { Constants, Effect, Mesh, ShaderMaterial, VertexData } from "@babylonjs/core";

// The Christmas trees' lights (xmas.js). Each tree has its own set of colours
// and its own way of lighting up: twinkling, chasing round, running up,
// fading from one colour to the next, taking turns, falling like snow, or a
// rainbow winding round it.
//
// Every light is a small square turned to face you, drawn as a round bulb
// with a soft glow round it after dark; all the trees' are one shape drawn
// many times over, and the patterns are worked out on the graphics chip.
// (They change gently, about once a second at most: no hard flashing.)

const hex = (h) => [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2);
// Six colours to a set. (The last set is the rainbow's: worked out instead.)
const SETS = {
  party: ["#ff2a1a", "#ffc21f", "#2f6dff", "#2fe04c", "#ff4fd8", "#ffd9a0"],
  candle: ["#ffc069", "#ffd08a", "#ffb457", "#ffdca6", "#ffc069", "#ffcb7d"],
  ice: ["#dff2ff", "#6fc0ff", "#2f74ff", "#dff2ff", "#4fe0ff", "#9fd2ff"],
  candy: ["#ff1f1f", "#fff4ec", "#ff1f1f", "#fff4ec", "#ff1f1f", "#fff4ec"],
  royal: ["#ffc02e", "#a13bff", "#ffd76a", "#7a2bff", "#ffc02e", "#d05cff"],
  holly: ["#17d43c", "#ff2418", "#17d43c", "#ffc02e", "#17d43c", "#ff2418"],
  sweets: ["#ff5fb8", "#2fe0d0", "#c79bff", "#ff8fd0", "#62f0e0", "#ffd0ec"],
  rainbow: ["#ff2a1a", "#ffc21f", "#2fe04c", "#2fc8ff", "#4a5cff", "#ff4fd8"],
};
const NAMES = Object.keys(SETS);
const WAYS = { twinkle: 0, chase: 1, climb: 2, fade: 3, turns: 4, snow: 5, rainbow: 6, sparkle: 7 };

// How a tree may look: [colours, way].
const LOOKS = [
  ["party", "twinkle"],
  ["candle", "sparkle"],
  ["ice", "snow"],
  ["candy", "chase"],
  ["royal", "fade"],
  ["holly", "turns"],
  ["sweets", "climb"],
  ["rainbow", "rainbow"],
  ["party", "climb"],
  ["ice", "twinkle"],
  ["candle", "climb"],
  ["holly", "chase"],
  ["sweets", "fade"],
  ["candy", "turns"],
];
const GRAND = [7, 2, 8, 4]; // (the big ones': rainbow, falling snow, climbing, fading)

// The look of the `n`th tree on a list (`s`: its size): its neighbours always
// have others.
export function lookOf(n, s) {
  const k = s >= 1.5 ? GRAND[n % GRAND.length] : n % LOOKS.length;
  const [set, way] = LOOKS[k];
  // [colours, way, how fast, where it starts]
  return [NAMES.indexOf(set), WAYS[way], 0.85 + ((n * 37) % 10) * 0.03, ((n * 53) % 97) / 9.7];
}

// (Into it: `uv`, which corner, -1 to 1; `bead`, how far up the tree, how far
// round and any number, all 0 to 1, and 1 for the star; `look`, the tree's
// colours, way, speed and start. `pixel`: how big a dot is, a metre away. Out
// of it: `vColour`, the colour and how bright; `vShape`, 1 for the star and
// how many bulbs wide the square is. No comments beside those lines: the
// engine's own reading of them trips over a comma there.)
Effect.ShadersStore.xmasVertexShader = `
precision highp float;
attribute vec3 position;
attribute vec2 uv;
attribute vec4 bead;
attribute vec4 look;
#include<instancesDeclaration>
uniform mat4 view;
uniform mat4 viewProjection;
uniform vec3 colours[48];
uniform float time;
uniform float dusk;
uniform float pixel;
varying vec2 vAt;
varying vec4 vColour;
varying vec2 vShape;

vec3 colourOf(float set, float n) {
  return colours[int(set + 0.5) * 6 + int(mod(n, 6.0))];
}
vec3 hue(float h) {
  return pow(clamp(abs(fract(h + vec3(0.0, 0.6667, 0.3333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0), vec3(1.6));
}

void main() {
  #include<instancesVertex>
  float t = time * look.z + look.w;
  float n = floor(bead.z * 60.0);
  vec3 c = colourOf(look.x, n);
  float b = 1.0;
  float way = look.y;
  if (way < 0.5) {          // twinkle: each in its own time
    b = 0.25 + 0.95 * pow(0.5 + 0.5 * sin(t * (1.6 + bead.z * 2.4) + bead.z * 40.0), 2.0);
  } else if (way < 1.5) {   // chase: bright runs going round
    float r = fract(bead.y * 3.0 + bead.x * 1.5 - t * 0.5);
    b = 0.18 + 1.05 * smoothstep(0.0, 0.25, r) * (1.0 - smoothstep(0.45, 0.85, r));
    c = colourOf(look.x, floor(bead.y * 3.0 + bead.x * 1.5 - t * 0.5 + 24.0));
  } else if (way < 2.5) {   // climb: bands of colour going up
    float u = bead.x * 3.0 - t * 0.55 + 60.0;
    c = mix(colourOf(look.x, floor(u)), colourOf(look.x, floor(u) + 1.0), smoothstep(0.75, 1.0, fract(u)));
    b = 0.55 + 0.5 * sin(fract(u) * 3.1416);
  } else if (way < 3.5) {   // fade: all together, from one colour to the next
    float u = t * 0.32;
    c = mix(colourOf(look.x, floor(u)), colourOf(look.x, floor(u) + 1.0), smoothstep(0.55, 1.0, fract(u)));
    b = 0.85 + 0.15 * sin(t * 1.3 + bead.x * 5.0);
  } else if (way < 4.5) {   // turns: one half, then the other
    float s = 0.5 + 0.5 * sin(t * 2.2 + mod(n, 2.0) * 3.1416);
    b = 0.15 + 1.0 * smoothstep(0.25, 0.75, s);
  } else if (way < 5.5) {   // snow: lights falling down it
    float f = fract(bead.x + t * 0.35 + floor(bead.y * 11.0) * 0.381);
    b = 0.16 + 1.25 * pow(1.0 - f, 5.0);
  } else if (way < 6.5) {   // a rainbow winding round and up
    c = hue(bead.x * 0.9 + bead.y - t * 0.12);
    b = 0.95;
  } else {                  // sparkle: steady, with a flash of white here and there
    float s = pow(0.5 + 0.5 * sin(t * 1.9 + bead.z * 97.0), 24.0);
    c = mix(c, vec3(1.0), s);
    b = 0.75 + 1.1 * s;
  }
  float star = bead.w;
  if (star > 0.5) {
    // (Gold, or ice blue on an icy tree: bluer by day, to show against the sky.)
    c = look.x > 1.5 && look.x < 2.5 ? mix(vec3(0.16, 0.5, 1.0), vec3(0.7, 0.88, 1.0), dusk) : vec3(1.0, 0.68, 0.16);
    b = 1.05 + 0.15 * sin(t * 1.7);
  }
  vec4 at = finalWorld * vec4(position, 1.0);
  float size = length(finalWorld[0].xyz);
  vec4 clip = viewProjection * at;
  // (Never less than a dot or so across, or far trees would flicker.)
  float bulb = max((star > 0.5 ? 0.34 : 0.072) * size, pixel * clip.w * (star > 0.5 ? 1.8 : 0.8));
  float wide = star > 0.5 ? 1.0 + 1.3 * dusk : 1.15 + 2.6 * dusk;
  vec3 right = vec3(view[0][0], view[1][0], view[2][0]);
  vec3 up = vec3(view[0][1], view[1][1], view[2][1]);
  at.xyz += (right * uv.x + up * uv.y) * bulb * wide;
  gl_Position = viewProjection * at;
  // (A little towards you, so the glow isn't cut by the branches behind.)
  gl_Position.z -= 0.0006 * gl_Position.w * min(1.0, 12.0 / max(gl_Position.w, 1.0));
  vAt = uv * wide;
  vShape = vec2(star, wide);
  vColour = vec4(c, b);
}`;

Effect.ShadersStore.xmasFragmentShader = `
precision highp float;
uniform float dusk;
varying vec2 vAt;
varying vec4 vColour;
varying vec2 vShape;
void main() {
  float d = length(vAt);
  float core;
  if (vShape.x > 0.5) {
    // Five points.
    float a = mod(atan(vAt.x, vAt.y) / 6.28318 * 5.0 + 5.0, 1.0);
    float edge = mix(1.0, 0.42, 1.0 - abs(a - 0.5) * 2.0);
    core = 1.0 - smoothstep(edge - 0.1, edge, d);
  } else core = 1.0 - smoothstep(0.75, 1.0, d);
  float halo = pow(max(0.0, 1.0 - d / vShape.y), 2.5) * dusk;
  vec3 c = vColour.rgb;
  float b = vColour.a;
  // The bulb: its colour, whiter in the middle when it's bright.
  vec3 lit = mix(c, vec3(1.0), (1.0 - d) * 0.35 * min(b, 1.0) * step(d, 1.0));
  vec3 bulb = lit * (b * (1.15 + 1.4 * dusk) + 0.2 * (1.0 - dusk) + 0.1);
  vec3 rgb = bulb * core + c * halo * b * 0.55;
  if (core + halo < 0.004) discard;
  gl_FragColor = vec4(rgb, core);
}`;

// `beads`: [{ x, y, z, up, round, star }] (xmas.js). The shape all the trees
// share, with its material.
export function makeLights(scene, beads) {
  const P = [];
  const U = [];
  const B = [];
  const I = [];
  beads.forEach((b, k) => {
    const n = (k * 0.61803) % 1;
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      P.push(b.x, b.y, b.z);
      U.push(u, v);
      B.push(b.up, b.round, n, b.star ? 1 : 0);
    }
    const i = k * 4;
    I.push(i, i + 1, i + 2, i, i + 2, i + 3);
  });
  const mesh = new Mesh("xmasLights", scene);
  const d = new VertexData();
  d.positions = P;
  d.uvs = U;
  d.indices = I;
  d.applyToMesh(mesh);
  mesh.setVerticesData("bead", B, false, 4);
  const m = new ShaderMaterial("xmasGlow", scene, "xmas", {
    attributes: ["position", "uv", "bead", "look"],
    uniforms: ["world", "view", "viewProjection", "colours", "time", "dusk", "pixel"],
    needAlphaBlending: true,
  });
  m.alphaMode = Constants.ALPHA_PREMULTIPLIED;
  m.backFaceCulling = false;
  m.setArray3("colours", NAMES.flatMap((n) => SETS[n].flatMap(hex)));
  m.setFloat("dusk", 0);
  mesh.material = m;
  return {
    mesh,
    update(dusk) {
      m.setFloat("time", (performance.now() / 1000) % 3600);
      m.setFloat("dusk", dusk);
      const e = scene.getEngine();
      const cam = scene.activeCamera;
      m.setFloat("pixel", (2 * Math.tan((cam?.fov ?? 0.8) / 2)) / Math.max(1, e.getRenderHeight()));
    },
  };
}
