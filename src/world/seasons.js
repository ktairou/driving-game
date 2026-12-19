import { Effect, MaterialPluginBase, Mesh, RawTexture, ShaderMaterial, Texture, Vector4, VertexData } from "@babylonjs/core";
import { clamp, mulberry32 } from "../noise.js";
import { ISLANDS } from "./layout.js";
import { LEAVES_GLSL, seasonFx, weatherFx } from "./terrain.js";
import { wind } from "./wind.js";

// The seasons, in every country but the desert: by the real date, or the one
// picked in Settings.
//  - spring: fresh greens, blossom on some of the trees and its petals coming
//    down, low green crops;
//  - summer: as everything is drawn;
//  - autumn: each tree its own gold, orange or red, leaves falling near them
//    and lying under them, the crops cut;
//  - winter: bare trees, snow on the ground, the roofs and the firs.
//
// Nothing is built again for a season. The plants, lawns and roofs already
// there are coloured in their shaders (SeasonLook), and the ground in its own
// (terrain.js), all from `seasonFx`: how far into each season it looks (x
// spring, y autumn, z winter, 0 to 1; all 0 is summer), easing over a few
// seconds when it's changed. The broad trees' leaf cards show twigs in
// winter: a picture of them in place of the leaves'.

export const SEASONS = [
  { id: "spring", name: "Spring" },
  { id: "summer", name: "Summer" },
  { id: "autumn", name: "Autumn" },
  { id: "winter", name: "Winter" },
];

// By the calendar: winter is December to February, and so on.
export const seasonOf = (date = new Date()) => ["winter", "spring", "summer", "autumn"][Math.floor(((date.getMonth() + 1) % 12) / 3)];

const DESERT = ISLANDS.filter((i) => i.climate === "desert");
// Where the seasons show (GLSL): 0 in the desert countries, 1 elsewhere.
const SOMEWHERE = DESERT.map((d) => `(max(abs(vPositionW.x - ${d.cx.toFixed(1)}), abs(vPositionW.z - ${d.cz.toFixed(1)})) < ${(d.half + 60).toFixed(1)} ? 0.0 : 1.0)`).join(" * ") || "1.0";

// What is coloured, by the materials' names, and how.
const KINDS = [
  ["broad", /^leavesBroad$/],
  ["fir", /^leavesFir$/],
  ["crops", /^leavesCrops$/],
  ["plants", /^(groundCover|leavesWildLow|leavesWildTall|leavesHedge|leavesHedgeInside|leavesStraw)$/],
  ["grass", /^(parkLawn|homeLawn|townVerge|medianGrass|ringGrass|trackGrass)$/],
  ["track", /^forestTrack$/],
  ["top", /^(roofTiles|roof|hedge|homeHedge|homeBush|homeDark|homeTrim|archWood|canopyWhite|trackRoof|dragRoof|boulder|zooPaint)$/],
];

const HASH = `
  float seasonHash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  // Autumn's colours, from green-gold through orange to deep red.
  vec3 seasonGold(float t) {
    vec3 a = mix(vec3(0.42, 0.40, 0.05), vec3(0.86, 0.50, 0.035), smoothstep(0.0, 0.3, t));
    a = mix(a, vec3(0.86, 0.23, 0.015), smoothstep(0.3, 0.6, t));
    a = mix(a, vec3(0.56, 0.055, 0.02), smoothstep(0.6, 0.85, t));
    return mix(a, vec3(0.36, 0.15, 0.04), smoothstep(0.88, 1.0, t));
  }`;

// What each kind does to its colour (surfaceAlbedo, linear) and see-throughness.
const snowOn = (from, to, most) => `surfaceAlbedo = mix(surfaceAlbedo, vec3(0.84, 0.88, 0.94), max(seasonNow.z, seasonNow.w) * smoothstep(${from}, ${to}, vNormalW.y) * ${most});`;
const CODE = {
  broad: `
    float seaTree = seasonHash(floor(vSeasonAt * 4.0));
    float seaLeaf = seasonHash(floor(vAlbedoUV * 46.0) + floor(seaTree * 90.0));
    float seaLight = dot(surfaceAlbedo, vec3(0.3, 0.59, 0.11)) / 0.2;
    vec3 seaGold = seasonGold(clamp(seaTree + (seaLeaf - 0.5) * 0.22, 0.0, 1.0)) * (0.25 + 0.75 * seaLight);
    surfaceAlbedo = mix(surfaceAlbedo, seaGold, seasonNow.y);
    if (seaLeaf < seasonNow.y * 0.2) alpha = 0.0; // (some have fallen already)
    // Blossom on about two trees in five: pink, or white.
    vec3 seaBlossom = mix(vec3(0.95, 0.46, 0.6), vec3(0.95, 0.9, 0.88), step(0.22, seaTree)) * (0.45 + 0.55 * seaLight);
    float seaBloom = step(seaTree, 0.4) * step(0.22, seaLeaf);
    surfaceAlbedo = mix(surfaceAlbedo, mix(surfaceAlbedo * vec3(1.12, 1.16, 0.9), seaBlossom, seaBloom), seasonNow.x);
    // Twigs, with snow along the tops of them.
    vec3 seaTwig = vec3(0.12, 0.085, 0.06) * (0.5 + seaLight);
    surfaceAlbedo = mix(surfaceAlbedo, mix(seaTwig, vec3(0.84, 0.88, 0.94), 0.3 * step(0.45, seaLeaf)), step(0.5, seasonNow.z));`,
  fir: snowOn("0.15", "0.75", "0.8"),
  crops: `
    float seaGreen = dot(surfaceAlbedo, vec3(0.3, 0.59, 0.11));
    float seaRipe = smoothstep(1.08, 1.3, surfaceAlbedo.r / max(surfaceAlbedo.g, 0.001));
    surfaceAlbedo = mix(surfaceAlbedo, seaGreen * vec3(0.62, 1.2, 0.3), seasonNow.x * seaRipe);
    surfaceAlbedo = mix(surfaceAlbedo, (seaGreen + 0.06) * vec3(1.45, 0.98, 0.42), max(seasonNow.y, seasonNow.z) * 0.85);
    surfaceAlbedo = mix(surfaceAlbedo, vec3(0.8, 0.84, 0.9), seasonNow.z * 0.5);`,
  plants: `
    float seaLum = dot(surfaceAlbedo, vec3(0.3, 0.59, 0.11));
    float seaLeafy = smoothstep(0.95, 1.2, surfaceAlbedo.g / max(surfaceAlbedo.r, 0.001));
    float seaPick = seasonHash(floor(vPositionW.xz * 0.7));
    surfaceAlbedo = mix(surfaceAlbedo, min(seaLum, 0.35) * mix(vec3(1.5, 0.78, 0.12), vec3(1.5, 0.42, 0.08), seaPick), seasonNow.y * seaLeafy * (0.6 + 0.35 * seaPick));
    surfaceAlbedo = mix(surfaceAlbedo, (seaLum + 0.01) * vec3(1.3, 0.97, 0.62), seasonNow.z * 0.75);
    surfaceAlbedo = mix(surfaceAlbedo, vec3(0.84, 0.88, 0.94), seasonNow.z * (0.28 + 0.4 * seaPick));
    surfaceAlbedo *= 1.0 + 0.12 * seasonNow.x;`,
  grass: `
    surfaceAlbedo *= mix(vec3(1.0), vec3(1.3, 0.95, 0.75), seasonNow.y * 0.7);
    surfaceAlbedo = leavesLying(surfaceAlbedo, vPositionW.xz, seasonNow.y * 0.12, length(fwidth(vPositionW.xz)));
    surfaceAlbedo *= mix(vec3(1.0), vec3(1.02, 1.12, 0.9), seasonNow.x);
    ${snowOn("0.3", "0.8", "0.86")}`,
  // (Worn through the snow by the wheels.)
  track: `
    surfaceAlbedo = leavesLying(surfaceAlbedo, vPositionW.xz, seasonNow.y * 0.35, length(fwidth(vPositionW.xz)));
    float seaRut = abs(abs(vAlbedoUV.x - 0.5) - 0.22);
    surfaceAlbedo = mix(surfaceAlbedo, vec3(0.84, 0.88, 0.94), max(seasonNow.z, seasonNow.w) * mix(0.3, 0.85, smoothstep(0.04, 0.12, seaRut)));`,
  top: snowOn("0.25", "0.6", "0.9"),
};

// Everything of `kind` takes on the season's colours.
class SeasonLook extends MaterialPluginBase {
  constructor(material, kind) {
    super(material, "SeasonLook", 215, { SEASONLOOK: false });
    this.kind = kind;
    this._enable(true);
  }

  getClassName() {
    return `SeasonLook${this.kind}`;
  }

  prepareDefines(defines) {
    defines.SEASONLOOK = true;
  }

  getUniforms() {
    const own = "#ifdef SEASONLOOK\nuniform vec4 seasonIs;\n#endif";
    return { ubo: [{ name: "seasonIs", size: 4, type: "vec4" }], vertex: own, fragment: own };
  }

  bindForSubMesh(ubo) {
    ubo.updateFloat4("seasonIs", seasonFx.x, seasonFx.y, seasonFx.z, weatherFx.y);
  }

  getCustomCode(shaderType) {
    const tree = this.kind === "broad";
    if (shaderType === "vertex") {
      return {
        CUSTOM_VERTEX_DEFINITIONS: tree ? "varying vec2 vSeasonAt;" : "",
        CUSTOM_VERTEX_UPDATE_WORLDPOS: tree
          ? "vSeasonAt = finalWorld[3].xz;"
          : this.kind === "crops"
            ? // (Half grown in spring, stubble once they're cut.)
              `worldPos.y = mix(finalWorld[3].y, worldPos.y, 1.0 - 0.45 * seasonIs.x - 0.72 * seasonIs.y - 0.82 * seasonIs.z);
               vPositionW = vec3(worldPos);`
            : "",
      };
    }
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `${tree ? "varying vec2 vSeasonAt;" : ""}\n${HASH}${this.kind === "grass" || this.kind === "track" ? LEAVES_GLSL : ""}`,
      CUSTOM_FRAGMENT_UPDATE_ALBEDO: `
        #ifdef SEASONLOOK
          vec4 seasonNow = vec4(seasonIs.xyz * (${SOMEWHERE}), seasonIs.w);
          ${CODE[this.kind]}
        #endif
      `,
    };
  }
}

// Called once everything is made, before any of it is drawn.
export function dressForSeasons(scene) {
  for (const [kind, names] of KINDS) for (const m of scene.materials) if (names.test(m.name)) new SeasonLook(m, kind);
}

// The twigs, drawn where the leaves' picture has its three sprigs (nature.js),
// each growing from the same end.
const TWIGS = [
  { from: [165, 260], to: [1000, 240], wide: 190 },
  { from: [8, 520], to: [440, 520], wide: 170 },
  { from: [1018, 810], to: [262, 800], wide: 180 },
];
function twigPicture(scene) {
  const n = 512;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = n;
  const c = canvas.getContext("2d", { willReadFrequently: true });
  const rand = mulberry32(88);
  // (The first row of a raw picture is its bottom.)
  c.setTransform(0.5, 0, 0, -0.5, 0, n);
  c.lineCap = "round";
  const grow = (x, y, a, len, width, depth) => {
    const steps = 5;
    for (let i = 0; i < steps; i++) {
      const [x2, y2] = [x + (Math.cos(a) * len) / steps, y + (Math.sin(a) * len) / steps];
      c.strokeStyle = `hsl(${24 + rand() * 12}, ${18 + rand() * 12}%, ${30 + rand() * 16}%)`;
      c.lineWidth = Math.max(5, width * (1 - (i / steps) * 0.6));
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x2, y2);
      c.stroke();
      [x, y] = [x2, y2];
      if (depth > 0) for (const s of [-1, 1]) if (rand() < 0.85) grow(x, y, a + s * (0.45 + rand() * 0.5), len * (0.34 + rand() * 0.2) * (1 - i * 0.1), width * 0.5, depth - 1);
      a += (rand() - 0.5) * 0.3;
    }
  };
  for (const t of TWIGS) {
    const [dx, dy] = [t.to[0] - t.from[0], t.to[1] - t.from[1]];
    c.save();
    c.beginPath();
    c.rect(Math.min(t.from[0], t.to[0]), t.from[1] - t.wide, Math.abs(dx), t.wide * 2);
    c.clip();
    grow(...t.from, Math.atan2(dy, dx), Math.hypot(dx, dy) * 0.95, 17, 2);
    c.restore();
  }
  const img = c.getImageData(0, 0, n, n);
  const px = img.data;
  for (let k = 0; k < px.length; k += 4) if (px[k + 3] < 8) [px[k], px[k + 1], px[k + 2]] = [96, 80, 68];
  canvas.width = canvas.height = 1;
  const t = RawTexture.CreateRGBATexture(new Uint8Array(px.buffer), n, n, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
  t.name = "twigs";
  t.hasAlpha = true;
  t.anisotropicFilteringLevel = 4;
  if (t._texture) t._texture._bufferView = null;
  return t;
}

// Leaves (or, in spring, petals) coming down round you, tumbling as they go.
Effect.ShadersStore.leafFallVertexShader = `
precision highp float;
attribute vec3 position;   // random spot inside the box (0..1)
attribute vec2 uv;         // corner of the leaf
uniform mat4 viewProjection;
uniform vec3 cameraPos;
uniform vec4 fall;         // time, the share that show, the wind, 1 = petals
varying vec2 vUV;
varying vec3 vTone;
const vec3 box = vec3(38.0, 15.0, 38.0);
void main() {
  float a = fract(position.x * 91.7);
  float b = fract(position.z * 57.3);
  vec3 p = position * box;
  p.y -= fall.x * (0.8 + 0.7 * a);
  p.x += sin(fall.x * (0.9 + b) + a * 40.0) * 0.9 + fall.x * (0.5 + fall.z * 2.0);
  p.z += cos(fall.x * (0.7 + a) + b * 40.0) * 0.9 + fall.x * (0.3 + fall.z * 1.3);
  vec3 origin = cameraPos - box * vec3(0.5, 0.35, 0.5);
  p = origin + mod(p - origin, box);
  float turn = fall.x * (1.6 + 2.0 * b) + a * 30.0;
  float spin = fall.x * (0.8 + a) + b * 30.0;
  vec3 along = vec3(cos(spin), sin(turn) * 0.7, sin(spin));
  vec3 over = vec3(-sin(spin) * cos(turn), sin(turn), cos(spin) * cos(turn));
  float size = mix(0.15 + 0.09 * b, 0.06, fall.w) * step(fract(a * 7.0 + b * 3.0), fall.y);
  size *= step(3.5, distance(p, cameraPos)); // (never right in front of your eyes)
  vec3 world = p + (along * (uv.x - 0.5) + over * (uv.y - 0.5) * 0.7) * size;
  vUV = uv;
  vec3 gold = mix(mix(vec3(0.85, 0.62, 0.1), vec3(0.85, 0.4, 0.06), smoothstep(0.2, 0.5, a)), vec3(0.65, 0.16, 0.06), smoothstep(0.6, 0.9, a));
  vTone = mix(gold * (0.75 + 0.35 * b), mix(vec3(1.0, 0.74, 0.82), vec3(1.0, 0.96, 0.96), step(0.5, b)), fall.w);
  gl_Position = viewProjection * vec4(world, 1.0);
}`;
Effect.ShadersStore.leafFallFragmentShader = `
precision highp float;
varying vec2 vUV;
varying vec3 vTone;
uniform float light;
void main() {
  vec2 c = (vUV - 0.5) * 2.0;
  if (abs(c.y) > 0.75 * (1.0 - c.x * c.x)) discard; // a pointed leaf
  gl_FragColor = vec4(vTone * light * (1.0 - 0.35 * step(abs(c.y), 0.06)), 1.0);
}`;

function leafFall(scene, count) {
  const positions = [];
  const uvs = [];
  const indices = [];
  const rand = mulberry32(19);
  for (let i = 0; i < count; i++) {
    const p = [rand(), rand(), rand()];
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      positions.push(...p);
      uvs.push(u, v);
    }
    indices.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  }
  const mesh = new Mesh("leafFall", scene);
  Object.assign(new VertexData(), { positions, uvs, indices }).applyToMesh(mesh);
  mesh.alwaysSelectAsActiveMesh = true; // the vertex shader moves it to the camera
  mesh.isPickable = false;
  const m = new ShaderMaterial("leafFallMat", scene, "leafFall", { attributes: ["position", "uv"], uniforms: ["viewProjection", "cameraPos", "fall", "light"] });
  m.backFaceCulling = false;
  mesh.material = m;
  mesh.setEnabled(false);
  return { mesh, material: m };
}

const NEAR = 42; // metres: trees this close drop their leaves on you
const CELL = 42;

export class Seasons {
  // trees: those that lose their leaves, [{ x, z }].
  constructor(scene, world, trees, quality) {
    this.scene = scene;
    this.world = world;
    this.time = 0;
    this.choice = "auto";
    this.leaves = scene.materials.find((m) => m.name === "leavesBroad");
    this.leafPicture = this.leaves?.albedoTexture;
    this.fall = leafFall(scene, Math.round(900 * clamp(quality.precip ?? 1, 0.4, 1)));
    this.around = 0; // how many trees are near (0 to 1)
    this.look = 0;
    this.cells = new Map();
    for (const t of trees) {
      const k = `${Math.floor(t.x / CELL)}_${Math.floor(t.z / CELL)}`;
      this.cells.has(k) ? this.cells.get(k).push(t) : this.cells.set(k, [t]);
    }
  }

  // "auto" (by the date) or a season's id. `now`: without easing into it.
  set(id, now = false) {
    this.choice = SEASONS.some((s) => s.id === id) ? id : "auto";
    this.id = this.choice === "auto" ? seasonOf() : this.choice;
    if (now) this._ease(1);
  }

  _ease(k) {
    const to = { x: this.id === "spring" ? 1 : 0, y: this.id === "autumn" ? 1 : 0, z: this.id === "winter" ? 1 : 0 };
    for (const a of ["x", "y", "z"]) {
      const d = to[a] - seasonFx[a];
      seasonFx[a] = Math.abs(d) <= k ? to[a] : seasonFx[a] + Math.sign(d) * k;
    }
    // The leaves' picture, or the twigs', as winter comes and goes.
    const bare = seasonFx.z >= 0.5;
    if (this.leaves && bare !== !!this.bare) {
      this.bare = bare;
      if (bare) this.twigs ??= twigPicture(this.scene);
      this.leaves.albedoTexture = bare ? this.twigs : this.leafPicture;
    }
  }

  _treesNear(x, z) {
    let n = 0;
    const [cx, cz] = [Math.floor(x / CELL), Math.floor(z / CELL)];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const t of this.cells.get(`${cx + i}_${cz + j}`) ?? []) if (Math.hypot(t.x - x, t.z - z) < NEAR) n++;
    return n;
  }

  // `light`: how bright the day is (0 to 1). `outside`: not in your house or a shop.
  update(dt, camera, light, outside) {
    this._ease(dt / 2.5);
    this.time = (this.time + dt) % 3600;
    const eye = camera.globalPosition;
    this.look -= dt;
    if (this.look <= 0) {
      this.look = 0.5;
      this.near = clamp(this._treesNear(eye.x, eye.z) / 9, 0, 1);
    }
    this.around += ((this.near ?? 0) - this.around) * Math.min(1, dt * 0.8);
    const spring = seasonFx.x > seasonFx.y;
    const share = this.around * Math.max(seasonFx.x * 0.45, seasonFx.y);
    const on = outside && share > 0.03;
    this.fall.mesh.setEnabled(on);
    if (!on) return;
    const m = this.fall.material;
    m.setVector3("cameraPos", eye);
    m.setVector4("fall", (this.v ??= new Vector4()).set(this.time, share, wind.strength, spring ? 1 : 0));
    m.setFloat("light", 0.12 + 0.88 * light);
  }
}
