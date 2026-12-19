import { MaterialPluginBase, PBRMaterial, RawTexture, Texture } from "@babylonjs/core";
import { rgb } from "./materials.js";
import { weatherFx } from "./terrain.js";
import { WILD, drawWild } from "./wildPictures.js";
import { WindSway } from "./wind.js";

// What the things in the fields (fields.js) are painted with: one picture of
// the crops, the hedges' leaves and the straw, drawn here in code, and the
// materials that use it.

const SIZE = 1024;

// Where each picture is: [x0, y0, x1, y1] in pixels, y down.
export const CELLS = {
  wheat: [0, 0, 512, 256],
  rape: [512, 0, 1024, 256],
  corn: [0, 256, 512, 768],
  hedge: [512, 256, 1024, 512],
  wheatTop: [512, 512, 768, 768],
  rapeTop: [768, 512, 1024, 768],
  meadow: [0, 768, 512, 1024],
  straw: [512, 768, 768, 1024],
  baleEnd: [768, 768, 1024, 1024],
};

export const uvOf = (cell, u, v) => [(cell[0] + (cell[2] - cell[0]) * u) / SIZE, (cell[1] + (cell[3] - cell[1]) * v) / SIZE];

// (Drawn again a cell's width to each side, so a picture's left and right
// edges meet: cards stand in rows.)
function joined(c, [x0, , x1], draw) {
  const w = x1 - x0;
  for (const dx of [-w, 0, w]) {
    c.save();
    c.translate(dx, 0);
    draw();
    c.restore();
  }
}

function inCell(c, cell, draw) {
  c.save();
  c.beginPath();
  c.rect(cell[0], cell[1], cell[2] - cell[0], cell[3] - cell[1]);
  c.clip();
  draw(...cell);
  c.restore();
}

const line = (c, pts, width, colour) => {
  c.strokeStyle = colour;
  c.lineWidth = width;
  c.beginPath();
  c.moveTo(...pts[0]);
  if (pts.length === 3) c.quadraticCurveTo(...pts[1], ...pts[2]);
  else c.lineTo(...pts[1]);
  c.stroke();
};
const oval = (c, x, y, rx, ry, turn, colour) => {
  c.fillStyle = colour;
  c.beginPath();
  c.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2);
  c.fill();
};

function wheat(c, rand, cell) {
  inCell(c, cell, (x0, y0, x1, y1) => {
    for (let i = 0; i < 190; i++) {
      const x = x0 + rand() * (x1 - x0);
      const top = y0 + 22 + rand() * 62;
      const lean = (rand() - 0.5) * 26;
      const light = 40 + rand() * 20;
      const hue = 38 + rand() * 10;
      const ear = 15 + rand() * 9;
      const turn = lean * 0.02;
      joined(c, cell, () => {
        line(c, [[x, y1], [x, (y1 + top) / 2], [x + lean, top]], 2.6, `hsl(${hue}, 48%, ${light - 10}%)`);
        oval(c, x + lean, top, 4.4, ear, turn, `hsl(${hue}, 58%, ${light}%)`);
        for (let k = -2; k <= 2; k++) line(c, [[x + lean, top - ear * 0.5], [x + lean + k * 5, top - ear - 9]], 1, `hsl(${hue}, 55%, ${light + 10}%)`);
      });
    }
  });
}

function rape(c, rand, cell) {
  inCell(c, cell, (x0, y0, x1, y1) => {
    for (let i = 0; i < 95; i++) {
      const x = x0 + rand() * (x1 - x0);
      const top = y0 + 26 + rand() * 60;
      const lean = (rand() - 0.5) * 24;
      const blooms = Array.from({ length: 13 }, () => [(rand() - 0.5) * 40, rand() * 62 - 14, 4 + rand() * 4.5, 50 + rand() * 8, rand()]);
      const leaves = Array.from({ length: 3 }, () => [(rand() - 0.5) * 44, 80 + rand() * 90, rand() * 3]);
      joined(c, cell, () => {
        line(c, [[x, y1], [x, (y1 + top) / 2], [x + lean, top]], 3.4, "hsl(86, 38%, 26%)");
        for (const [dx, dy, t] of leaves) oval(c, x + dx * 0.6, top + dy, 15, 5, t, "hsl(92, 34%, 24%)");
        for (const [dx, dy, r, hue, k] of blooms) oval(c, x + lean + dx, top + dy, r, r * 0.8, k, `hsl(${hue}, 92%, ${44 + k * 12}%)`);
      });
    }
  });
}

function corn(c, rand, cell) {
  inCell(c, cell, (x0, y0, x1, y1) => {
    const plants = 9;
    for (let layer = 0; layer < 2; layer++) {
      for (let i = 0; i < plants; i++) {
        const x = x0 + ((i + (layer ? 0.5 : 0) + (rand() - 0.5) * 0.3) / plants) * (x1 - x0);
        const top = y0 + 40 + rand() * 45;
        const dark = layer ? 0 : -8;
        const leaves = Array.from({ length: 11 }, (_, k) => ({ t: 0.04 + (k / 11) * 0.86 + rand() * 0.04, side: k % 2 ? 1 : -1, len: 62 + rand() * 48, up: 40 + rand() * 46, hue: 88 + rand() * 18, light: 25 + rand() * 14 + dark }));
        const cobs = [0.45 + rand() * 0.1, 0.56 + rand() * 0.1];
        joined(c, cell, () => {
          line(c, [[x, y1], [x, top]], 7, `hsl(84, 34%, ${30 + dark}%)`);
          for (const l of leaves) {
            const y = y1 - (y1 - top) * l.t;
            const [ex, ey] = [x + l.side * l.len, y + 12];
            c.fillStyle = `hsl(${l.hue}, 42%, ${l.light}%)`;
            c.beginPath();
            c.moveTo(x, y + 8);
            c.quadraticCurveTo(x + l.side * l.len * 0.4, y - l.up - 8, ex, ey);
            c.quadraticCurveTo(x + l.side * l.len * 0.35, y - l.up + 12, x, y - 8);
            c.fill();
          }
          for (const t of cobs) {
            oval(c, x + 7, y1 - (y1 - top) * t, 6, 20, 0.2, "hsl(76, 40%, 36%)");
            oval(c, x + 11, y1 - (y1 - top) * t - 18, 3, 6, 0.2, "hsl(30, 45%, 34%)");
          }
          for (let k = -2; k <= 2; k++) line(c, [[x, top + 10], [x + k * 5, top - 28 + Math.abs(k) * 5]], 2.2, "hsl(48, 34%, 42%)");
        });
      }
    }
  });
}

function leafy(c, rand, cell) {
  inCell(c, cell, (x0, y0, x1, y1) => {
    const h = y1 - y0;
    const twigs = Array.from({ length: 34 }, () => [x0 + rand() * (x1 - x0), y0 + 14 + rand() * 74, (rand() - 0.5) * 40]);
    joined(c, cell, () => {
      for (const [x, y, lean] of twigs) line(c, [[x - lean, y1], [x, (y + y1) / 2], [x, y]], 3, "hsl(40, 24%, 18%)");
    });
    for (let i = 0; i < 2300; i++) {
      const twig = twigs[Math.floor(rand() * twigs.length)];
      const t = rand();
      const x = twig[0] + (rand() - 0.5) * (26 + t * 60);
      const y = Math.min(y1 - 2, twig[1] + t * (y1 - twig[1]));
      const light = 11 + (1 - (y - y0) / h) * 15 + rand() * 9;
      const [rx, ry, turn, hue] = [4 + rand() * 5, 3 + rand() * 2.5, rand() * 3, 74 + rand() * 30];
      joined(c, cell, () => oval(c, x, y, rx, ry, turn, `hsl(${hue}, ${30 + light * 0.4}%, ${light}%)`));
    }
    // Hawthorn berries here and there.
    for (let i = 0; i < 46; i++) oval(c, x0 + 12 + rand() * (x1 - x0 - 24), y0 + 70 + rand() * (h - 90), 3, 3, 0, "hsl(4, 70%, 40%)");
  });
}

function fromAbove(c, rand, cell, count, colour, size) {
  inCell(c, cell, () => {
    const [x0, y0, x1, y1] = cell;
    for (let i = 0; i < count; i++) {
      const x = x0 + rand() * (x1 - x0);
      const y = y0 + rand() * (y1 - y0);
      oval(c, x, y, size * (0.7 + rand() * 0.6), size * (0.3 + rand() * 0.3), rand() * 3.14, colour(rand));
    }
  });
}

function meadow(c, rand, cell) {
  inCell(c, cell, (x0, y0, x1, y1) => {
    for (let i = 0; i < 230; i++) {
      const x = x0 + 60 + rand() * (x1 - x0 - 120);
      const top = y0 + 40 + rand() * 120;
      const lean = (rand() - 0.5) * 110;
      line(c, [[x, y1], [x + lean * 0.2, (y1 + top) / 2], [x + lean, top]], 2.5 + rand() * 2, `hsl(${68 + rand() * 28}, ${30 + rand() * 20}%, ${20 + rand() * 18}%)`);
    }
    const flowers = ["#f7f5ec", "#f3cf3a", "#d63b2c", "#9a78d0", "#f7f5ec", "#e86fa0"];
    for (let i = 0; i < 10; i++) {
      const x = x0 + 50 + rand() * (x1 - x0 - 100);
      const y = y0 + 40 + rand() * 110;
      line(c, [[x, y], [x + (rand() - 0.5) * 14, y1]], 2.4, "hsl(92, 36%, 26%)");
      const colour = flowers[Math.floor(rand() * flowers.length)];
      for (let k = 0; k < 6; k++) oval(c, x + Math.cos(k * 1.047) * 6.5, y + Math.sin(k * 1.047) * 6.5, 5, 5, 0, colour);
      oval(c, x, y, 4, 4, 0, "#dcae20");
    }
  });
}

function straw(c, rand, cell) {
  inCell(c, cell, (x0, y0, x1, y1) => {
    c.fillStyle = "#9a7a34";
    c.fillRect(x0, y0, x1 - x0, y1 - y0);
    for (let i = 0; i < 1500; i++) {
      const x = x0 + rand() * (x1 - x0);
      const y = y0 + rand() * (y1 - y0);
      line(c, [[x - 20, y + (rand() - 0.5) * 9], [x + 20, y + (rand() - 0.5) * 9]], 1.5, `hsl(${40 + rand() * 8}, ${46 + rand() * 18}%, ${38 + rand() * 28}%)`);
    }
    for (const t of [0.2, 0.5, 0.8]) line(c, [[x0 + (x1 - x0) * t, y0], [x0 + (x1 - x0) * t, y1]], 2, "#6f5a2a");
  });
}

function baleEnd(c, rand, cell) {
  straw(c, rand, cell);
  inCell(c, cell, (x0, y0, x1, y1) => {
    const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
    c.lineWidth = 2.2;
    for (let pass = 0; pass < 3; pass++) {
      c.strokeStyle = ["rgba(80,58,20,0.75)", "rgba(226,194,112,0.8)", "rgba(120,90,36,0.6)"][pass];
      c.beginPath();
      for (let a = 0; a < Math.PI * 2 * 13; a += 0.12) {
        const r = (a / (Math.PI * 2 * 13)) * 126 + pass * 3 + Math.sin(a * 3.1) * 1.6;
        c.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      }
      c.stroke();
    }
  });
}

export const farmPicture = (scene, rand) =>
  plantPicture(scene, "farmPlants", CELLS, (c) => {
    wheat(c, rand, CELLS.wheat);
    rape(c, rand, CELLS.rape);
    corn(c, rand, CELLS.corn);
    leafy(c, rand, CELLS.hedge);
    fromAbove(c, rand, CELLS.wheatTop, 900, (r) => `hsl(${38 + r() * 10}, 56%, ${40 + r() * 22}%)`, 11);
    fromAbove(c, rand, CELLS.rapeTop, 800, (r) => `hsl(${49 + r() * 9}, 92%, ${42 + r() * 14}%)`, 9);
    meadow(c, rand, CELLS.meadow);
    straw(c, rand, CELLS.straw);
    baleEnd(c, rand, CELLS.baleEnd);
  });

// What grows in the woods (undergrowth.js).
export const wildPicture = (scene, rand) => plantPicture(scene, "wildPlants", WILD, (c) => drawWild(c, rand));

// A picture of plants, `cells` drawn on it by `draw`.
function plantPicture(scene, name, cells, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const c = canvas.getContext("2d", { willReadFrequently: true });
  c.lineCap = "round";
  draw(c);
  const img = c.getImageData(0, 0, SIZE, SIZE);
  const px = img.data;
  // See-through pixels take their picture's average colour (as in groundCover.js).
  for (const [x0, y0, x1, y1] of Object.values(cells)) {
    const sum = [0, 0, 0, 0];
    for (let pass = 0; pass < 2; pass++) {
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const k = (y * SIZE + x) * 4;
          if (!pass && px[k + 3] >= 128) {
            for (let i = 0; i < 3; i++) sum[i] += px[k + i];
            sum[3]++;
          } else if (pass && px[k + 3] <= 8) for (let i = 0; i < 3; i++) px[k + i] = sum[i] / Math.max(1, sum[3]);
        }
      }
    }
  }
  canvas.width = canvas.height = 1;
  const t = RawTexture.CreateRGBATexture(new Uint8Array(px.buffer), SIZE, SIZE, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
  t.name = name;
  t.hasAlpha = true;
  t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE;
  t.anisotropicFilteringLevel = 4;
  // (The copy in the page's memory has done its job: memory.js.)
  if (t._texture) t._texture._bufferView = null;
  return t;
}

// What the plants' shader needs to know, the same for all of them: where you
// look from, your car, and how far off they're drawn. fields.js fills it in.
export const view = { eye: [0, 0, 0], car: [0, -1000, 0], dir: [0, 1], half: [1, 2.3], reach: 140 };

// Standing crops: they sink into the ground as they get far off (where the
// ground is painted their colour), never stand inside your car, and leave a
// clear way to see it. Thin stalks don't fade away with distance, as their
// picture's smaller copies would have them (KeepCoverage in groundCover.js).
class Standing extends MaterialPluginBase {
  // `reach`: how far off they're drawn, if not as far as the crops. `snow`:
  // how much of it lies on them (0 to 1).
  constructor(material, reach = null, snow = 1) {
    super(material, "Standing", 220, { STANDING: false });
    this.reach = reach;
    this.snow = snow;
    this._enable(true);
  }

  getClassName() {
    return "Standing";
  }

  prepareDefines(defines) {
    defines.STANDING = true;
  }

  getUniforms() {
    const names = ["standEye", "standCar", "standDir"];
    const all = names.map((n) => `uniform vec4 ${n};`).join("\n");
    return { ubo: names.map((name) => ({ name, size: 4, type: "vec4" })), vertex: `#ifdef STANDING\n${all}\n#endif`, fragment: `#ifdef STANDING\n${all}\n#endif` };
  }

  bindForSubMesh(ubo) {
    ubo.updateFloat4("standEye", view.eye[0], view.eye[1], view.eye[2], this.reach ?? view.reach);
    ubo.updateFloat4("standCar", view.car[0], view.car[1], view.car[2], weatherFx.y * this.snow);
    ubo.updateFloat4("standDir", view.dir[0], view.dir[1], view.half[0], view.half[1]);
  }

  getCustomCode(shaderType) {
    if (shaderType === "vertex") {
      return {
        CUSTOM_VERTEX_UPDATE_WORLDPOS: `
          #ifdef STANDING
            float standFar = distance(finalWorld[3].xz, standEye.xz);
            worldPos.y = mix(worldPos.y, finalWorld[3].y - 0.15, smoothstep(0.72, 1.0, standFar / standEye.w));
            vPositionW = vec3(worldPos);
          #endif
        `,
      };
    }
    return {
      CUSTOM_FRAGMENT_UPDATE_ALBEDO: `
        #ifdef STANDING
          vec2 standTexels = fwidth(vAlbedoUV) * ${SIZE}.0;
          alpha = min(1.0, alpha * (1.0 + max(0.0, log2(max(standTexels.x, standTexels.y))) * 0.35));
          vec3 standTo = vPositionW - standCar.xyz;
          vec2 standIn = vec2(standTo.x * standDir.y - standTo.z * standDir.x, standTo.x * standDir.x + standTo.z * standDir.y);
          if (abs(standIn.x) < standDir.z && abs(standIn.y) < standDir.w && abs(standTo.y) < 3.0) alpha = 0.0;
          // (The way from your eye to the car.)
          vec3 standRay = standEye.xyz - standCar.xyz;
          float standT = clamp(dot(standTo, standRay) / max(dot(standRay, standRay), 0.01), 0.0, 1.0);
          if (length(standTo - standRay * standT) < 1.3) alpha = 0.0;
          // (Snow lies on it, most at the top.)
          surfaceAlbedo = mix(surfaceAlbedo, vec3(0.8, 0.84, 0.88), standCar.w * 0.5);
        #endif
      `,
    };
  }
}

function leafMaterial(scene, name, picture) {
  const m = new PBRMaterial(name, scene);
  m.albedoTexture = picture;
  m.useAlphaFromAlbedoTexture = true;
  m.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
  m.alphaCutOff = 0.4;
  m.backFaceCulling = false;
  m.metallic = 0;
  m.roughness = 0.9;
  return m;
}

// (The names begin "leaves" so that weather.js puts snow on them.)
export function cropMaterial(scene, picture) {
  const m = leafMaterial(scene, "leavesCrops", picture);
  new WindSway(m, { reach: 1.4, bend: 0.22 });
  new Standing(m);
  return m;
}

export function standingMaterial(scene, name, picture, { reach, sway }) {
  const m = leafMaterial(scene, name, picture);
  new WindSway(m, sway);
  new Standing(m, reach, 0.4);
  return m;
}

export function hedgeLeaves(scene, picture) {
  const m = leafMaterial(scene, "leavesHedge", picture);
  m.albedoColor = rgb(0.72, 0.78, 0.66);
  m._baseTint = m.albedoColor.clone();
  return m;
}

export function strawMaterial(scene, picture) {
  const m = new PBRMaterial("leavesStraw", scene);
  m.albedoTexture = picture;
  m.metallic = 0;
  m.roughness = 0.95;
  return m;
}

// The hedges themselves: a small picture of leaves that repeats.
export function hedgeMaterial(scene, rand) {
  const n = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = n;
  const c = canvas.getContext("2d", { willReadFrequently: true });
  c.fillStyle = "hsl(88, 34%, 8%)";
  c.fillRect(0, 0, n, n);
  for (let i = 0; i < 1500; i++) {
    const [x, y, rx, ry, turn] = [rand() * n, rand() * n, 5 + rand() * 5, 3 + rand() * 3, rand() * 3.14];
    const colour = `hsl(${76 + rand() * 28}, ${30 + rand() * 18}%, ${9 + (i / 1500) * 12 + rand() * 8}%)`;
    for (const dx of [-n, 0, n]) for (const dy of [-n, 0, n]) oval(c, x + dx, y + dy, rx, ry, turn, colour);
  }
  const t = RawTexture.CreateRGBATexture(new Uint8Array(c.getImageData(0, 0, n, n).data.buffer), n, n, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
  t.name = "hedgeLeaves";
  t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE;
  t.anisotropicFilteringLevel = 4;
  if (t._texture) t._texture._bufferView = null;
  const m = new PBRMaterial("leavesHedgeInside", scene);
  m.albedoTexture = t;
  m.albedoColor = rgb(1.5, 1.6, 1.4);
  m._baseTint = m.albedoColor.clone(); // (weather.js works from this)
  m.metallic = 0;
  m.roughness = 1;
  return m;
}
