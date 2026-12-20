import { DynamicTexture, Mesh, VertexData, Matrix, Quaternion, Vector3, Color3, Texture } from "@babylonjs/core";
import { mulberry32 } from "./noise.js";
import { plainMaterial, rgb } from "./world/materials.js";

// Number plates on the other cars, front and back, in the style of the
// country each car comes from (the one it was first seen in): British (white
// at the front, yellow at the back), French (blue EU band, region number),
// Egyptian (blue band, Arabic numbers and letters) and American (a state's
// plate). Each car keeps its own plate.
//
// Only the cars near you wear them (a plate further off is a speck): a few
// plate "slots", each a pair of quads with its own small texture, are handed
// to the nearest cars and moved with them every frame (traffic.js draws the
// cars themselves as thin instances).

const SLOTS = 14;
const RANGE = 45; // metres from the camera
const TEX_W = 512;
const TEX_H = 256; // top half the front plate, bottom half the back one

// Sizes (metres): European plates are long and thin; American and Egyptian
// ones squarer.
const SIZE = {
  britain: [0.52, 0.111],
  france: [0.52, 0.11],
  egypt: [0.4, 0.17],
  usa: [0.305, 0.152],
};

const LETTERS = "ABCDEFGHJKLMNPRSTUVWXY";
const STATES = [
  ["CALIFORNIA", "#b3191e", "#1d3b8c"],
  ["TEXAS", "#1d3b8c", "#222222"],
  ["FLORIDA", "#e06a10", "#1b6b3a"],
  ["NEW YORK", "#1d3b8c", "#14306e"],
  ["NEVADA", "#1d3b8c", "#1d3b8c"],
  ["ARIZONA", "#9c2a17", "#9c2a17"],
];
const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const ARABIC_LETTERS = ["أ", "ب", "ج", "د", "ر", "س", "ص", "ط", "ع", "ف", "ق", "ل", "م", "ن", "هـ", "و", "ى"];

const pick = (rand, s) => s[Math.floor(rand() * s.length)];
const digits = (rand, n) => Array.from({ length: n }, () => Math.floor(rand() * 10)).join("");

// A new plate: { country, text, ... } (what's drawn on it).
export function makePlate(country, rand) {
  switch (country) {
    case "britain":
      return { country, text: `${pick(rand, LETTERS)}${pick(rand, LETTERS)}${digits(rand, 2)} ${pick(rand, LETTERS)}${pick(rand, LETTERS)}${pick(rand, LETTERS)}` };
    case "france":
      return { country, text: `${pick(rand, LETTERS)}${pick(rand, LETTERS)}-${digits(rand, 3)}-${pick(rand, LETTERS)}${pick(rand, LETTERS)}`, region: pick(rand, ["75", "13", "69", "33", "06", "59", "44", "67"]) };
    case "egypt": {
      const n = String(Math.floor(rand() * 9000) + 100);
      return { country, text: [...n].map((d) => ARABIC_DIGITS[+d]).join(""), letters: [pick(rand, ARABIC_LETTERS), pick(rand, ARABIC_LETTERS), pick(rand, ARABIC_LETTERS)].join(" ") };
    }
    default:
      return { country: "usa", text: `${Math.floor(rand() * 9) + 1}${pick(rand, LETTERS)}${pick(rand, LETTERS)}${pick(rand, LETTERS)}${digits(rand, 3)}`, state: Math.floor(rand() * STATES.length) };
  }
}

const FONT = "Segoe UI, Helvetica, Arial, sans-serif";

// Draws one plate into the rectangle (x, y, w, h) of a canvas.
function drawPlate(c, plate, x, y, w, h, back) {
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  c.textAlign = "center";
  c.textBaseline = "middle";
  const edge = (colour, r = 10) => {
    c.fillStyle = colour;
    c.beginPath();
    c.roundRect(x + 2, y + 2, w - 4, h - 4, r);
    c.fill();
  };
  if (plate.country === "britain") {
    c.fillStyle = "#151515";
    c.fillRect(x, y, w, h);
    edge(back ? "#f6c818" : "#f4f4ee");
    // The blue band with UK on it.
    c.fillStyle = "#1f49a8";
    c.fillRect(x + 6, y + 6, w * 0.085, h - 12);
    c.fillStyle = "#ffffff";
    c.font = `bold ${h * 0.24}px ${FONT}`;
    c.fillText("UK", x + 6 + w * 0.0425, y + h * 0.72);
    c.fillStyle = "#111111";
    c.font = `bold ${h * 0.72}px ${FONT}`;
    c.fillText(plate.text, x + w * 0.545, y + h * 0.54, w * 0.86);
  } else if (plate.country === "france") {
    c.fillStyle = "#151515";
    c.fillRect(x, y, w, h);
    edge("#f6f6f2");
    const band = w * 0.085;
    c.fillStyle = "#1f49a8";
    c.fillRect(x + 6, y + 6, band, h - 12);
    c.fillRect(x + w - 6 - band, y + 6, band, h - 12);
    // The EU's ring of stars (dots), the F, the region number.
    c.fillStyle = "#f2c500";
    const cx = x + 6 + band / 2;
    const cy = y + h * 0.36;
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      c.beginPath();
      c.arc(cx + Math.cos(a) * h * 0.15, cy + Math.sin(a) * h * 0.15, h * 0.028, 0, Math.PI * 2);
      c.fill();
    }
    c.fillStyle = "#ffffff";
    c.font = `bold ${h * 0.28}px ${FONT}`;
    c.fillText("F", cx, y + h * 0.76);
    c.font = `bold ${h * 0.3}px ${FONT}`;
    c.fillText(plate.region, x + w - 6 - band / 2, y + h * 0.7);
    c.fillStyle = "#111111";
    c.font = `bold ${h * 0.66}px ${FONT}`;
    c.fillText(plate.text, x + w / 2, y + h * 0.54, w * 0.76);
  } else if (plate.country === "egypt") {
    c.fillStyle = "#151515";
    c.fillRect(x, y, w, h);
    edge("#f6f6f2", 14);
    c.fillStyle = "#2a6fc0";
    c.fillRect(x + 6, y + 6, w - 12, h * 0.26);
    c.fillStyle = "#ffffff";
    c.font = `bold ${h * 0.17}px ${FONT}`;
    c.fillText("EGYPT", x + w * 0.25, y + 6 + h * 0.135);
    c.fillText("مصر", x + w * 0.75, y + 6 + h * 0.135);
    c.fillStyle = "#111111";
    c.fillRect(x + w / 2 - 2, y + h * 0.32, 4, h * 0.6);
    c.font = `bold ${h * 0.46}px ${FONT}`;
    c.fillText(plate.letters, x + w * 0.27, y + h * 0.64, w * 0.44);
    c.fillText(plate.text, x + w * 0.74, y + h * 0.64, w * 0.44);
  } else {
    const [state, top, num] = STATES[plate.state];
    c.fillStyle = "#3a3a3a";
    c.fillRect(x, y, w, h);
    edge("#f7f7f2", 18);
    c.fillStyle = top;
    c.font = `bold italic ${h * 0.2}px ${FONT}`;
    c.fillText(state, x + w / 2, y + h * 0.17, w * 0.8);
    c.fillStyle = num;
    c.font = `bold ${h * 0.5}px ${FONT}`;
    c.fillText(plate.text, x + w / 2, y + h * 0.57, w * 0.88);
    c.fillStyle = top;
    c.font = `bold ${h * 0.11}px ${FONT}`;
    c.fillText("USA", x + w / 2, y + h * 0.88);
  }
  c.restore();
}

// Real cars whose own model already has a plate, or a dark space for one,
// at the back or front (painted on: there's no shape to find it by), and its
// height (metres up): ours go over it, so there's never two.
const OWN_SPOT = {
  "alfa-giulia-sprint": { back: 0.5 },
  "audi-quattro": { back: 0.5 },
  "chevrolet-impala-1967": { back: 0.49, front: 0.4 },
  "fiat-500": { back: 0.54 },
  "ford-mustang-1965": { back: 0.42, front: 0.29 },
  "jaguar-e-type": { back: 0.54 },
  "mazda-rx7": { front: 0.49 },
  "mercedes-amg-gt": { back: 0.44 },
  "mercedes-g63": { back: 1.14 },
  "nissan-skyline-r34": { back: 0.48 },
  "renault-captur-2015": { back: 0.81 },
  "renault-clio-2023": { back: 0.5 },
  "aston-vantage-v600": { front: 0.37 },
  "tesla-model-3": { back: 0.75, front: 0.41 },
  "toyota-ae86": { back: 0.64 },
  "vauxhall-zafira-2015": { back: 0.64, front: 0.43 },
  "vw-golf-gti": { back: 0.5, front: 0.47 },
};

// Where a kind of car carries its plates, in its own space (x across, y up,
// z forwards; as traffic.js draws it): found once from its shape, on the
// middle of the car at plate height, just proud of the body.
function plateSpots(mesh, id) {
  const p = mesh.getVerticesData("position");
  if (!p) return null;
  let top = 0;
  for (let i = 1; i < p.length; i += 3) top = Math.max(top, p[i]);
  const spot = (yWant, end) => {
    let best = end > 0 ? -Infinity : Infinity;
    for (let i = 0; i < p.length; i += 3) {
      if (Math.abs(p[i]) > 0.35 || Math.abs(p[i + 1] - yWant) > 0.07) continue;
      const z = p[i + 2];
      if (end > 0 ? z > best : z < best) best = z;
    }
    return Number.isFinite(best) ? best + end * 0.03 : null;
  };
  // A model with plates of its own (a "License" part): there, exactly.
  const own = { back: null, front: null };
  const subs = mesh.material?.subMaterials;
  const idx = mesh.getIndices();
  if (subs && idx) {
    for (const sm of mesh.subMeshes ?? []) {
      if (!/licen[cs]e|plate/i.test(subs[sm.materialIndex]?.name ?? "")) continue;
      let y0 = Infinity, y1 = -Infinity, zMin = Infinity, zMax = -Infinity;
      for (let k = sm.indexStart; k < sm.indexStart + sm.indexCount; k++) {
        const i = idx[k] * 3;
        y0 = Math.min(y0, p[i + 1]);
        y1 = Math.max(y1, p[i + 1]);
        zMin = Math.min(zMin, p[i + 2]);
        zMax = Math.max(zMax, p[i + 2]);
      }
      const end = zMin + zMax < 0 ? "back" : "front";
      own[end] = { y: (y0 + y1) / 2, z: end === "back" ? zMin - 0.01 : zMax + 0.01 };
    }
  }
  // Otherwise low on the back (on the bumper, or just above it) and lower
  // still at the front.
  const known = OWN_SPOT[id] ?? {};
  const yBack = known.back ?? own.back?.y ?? Math.min(1.0, Math.max(0.42, top * 0.34));
  const yFront = known.front ?? own.front?.y ?? Math.min(0.85, Math.max(0.36, top * 0.28));
  const zBack = own.back?.z ?? spot(yBack, -1);
  const zFront = own.front?.z ?? spot(yFront, 1);
  if (zBack === null || zFront === null) return null;
  return { yBack, zBack, yFront, zFront };
}

export class Plates {
  constructor(scene, world, traffic) {
    this.world = world;
    this.traffic = traffic;
    this.rand = mulberry32(2026);
    this.spots = new Map(); // traffic type -> plateSpots
    this._q = new Quaternion();
    this._p = new Vector3();
    this.slots = [];
    for (let k = 0; k < SLOTS; k++) {
      const tex = new DynamicTexture(`plates${k}`, { width: TEX_W, height: TEX_H }, scene, true, Texture.TRILINEAR_SAMPLINGMODE);
      const mat = plainMaterial(scene, `plates${k}`, rgb(1, 1, 1), { roughness: 0.4 });
      mat.albedoTexture = tex;
      mat.emissiveTexture = tex;
      mat.emissiveColor = new Color3(0.12, 0.12, 0.12);
      mat.backFaceCulling = false; // (each plate is only ever seen from its own side)
      const mesh = new Mesh(`plates${k}`, scene);
      mesh.material = mat;
      mesh.isPickable = false;
      mesh.receiveShadows = true;
      mesh.alwaysSelectAsActiveMesh = true; // (moved by hand every frame)
      mesh.setEnabled(false);
      // (Each its own matrix: a frozen mesh keeps the one it's given.)
      this.slots.push({ mesh, tex, car: null, drawn: null, shape: null, matrix: new Matrix() });
    }
  }

  // After traffic has moved: hand the slots to the nearest cars and put
  // each slot's plates on its car.
  update(camera) {
    const cx = camera.globalPosition.x;
    const cz = camera.globalPosition.z;
    // The nearest cars, in range.
    const near = [];
    for (const car of this.traffic.cars) {
      if (car.unseen || car.type.plain) continue; // (`plain`: it has none)
      const d = Math.abs(car.x - cx) + Math.abs(car.z - cz);
      if (d < RANGE * 1.4 && Math.hypot(car.x - cx, car.z - cz) < RANGE) near.push([d, car]);
    }
    near.sort((a, b) => a[0] - b[0]);
    const want = new Set(near.slice(0, SLOTS).map(([, car]) => car));
    // Keep the slots that still have a wanted car; free the rest.
    for (const s of this.slots) {
      if (s.car && want.has(s.car)) want.delete(s.car);
      else s.car = null;
    }
    for (const car of want) {
      const s = this.slots.find((q) => !q.car);
      if (!s) break;
      s.car = car;
    }
    for (const s of this.slots) {
      const car = s.car;
      if (!car) {
        s.mesh.setEnabled(false);
        continue;
      }
      if (!car.plate) car.plate = makePlate(this.world.islandAt(car.x, car.z)?.def.id ?? "usa", this.rand);
      if (!this._fit(s, car)) {
        s.mesh.setEnabled(false);
        continue;
      }
      Quaternion.RotationYawPitchRollToRef(car.yaw, car.pitch, 0, this._q);
      this._p.set(car.x, car.y, car.z);
      Matrix.ComposeToRef(Vector3.OneReadOnly, this._q, this._p, s.matrix);
      s.mesh.freezeWorldMatrix(s.matrix);
      s.mesh.setEnabled(true);
    }
  }

  // Shapes a slot's quads for this car's kind and plate, and draws the
  // plate into its texture (only when either has changed). False if this
  // kind of car has no place for plates.
  _fit(s, car) {
    const type = car.type;
    if (!this.spots.has(type)) this.spots.set(type, plateSpots(type.mesh, type.id));
    const spot = this.spots.get(type);
    if (!spot) return false;
    const plate = car.plate;
    const shape = `${type.id}|${plate.country}`;
    if (s.shape !== shape) {
      s.shape = shape;
      const [w, h] = SIZE[plate.country];
      const positions = [];
      const normals = [];
      const uvs = [];
      const indices = [];
      // Front (facing +z): seen from in front, +x is on your left; back
      // (facing -z): seen from behind, on your right.
      const quad = (z, y, nz, v0, v1) => {
        const b = positions.length / 3;
        const xs = nz > 0 ? [w / 2, -w / 2] : [-w / 2, w / 2];
        positions.push(xs[0], y - h / 2, z, xs[1], y - h / 2, z, xs[1], y + h / 2, z, xs[0], y + h / 2, z);
        for (let k = 0; k < 4; k++) normals.push(0, 0, nz);
        uvs.push(0, v0, 1, v0, 1, v1, 0, v1);
        indices.push(b, b + 2, b + 1, b, b + 3, b + 2);
      };
      // (The texture's top half is the front plate: v 0.5..1; the bottom the back: 0..0.5.)
      quad(spot.zFront, spot.yFront, 1, 0.5, 1);
      quad(spot.zBack, spot.yBack, -1, 0, 0.5);
      const vd = new VertexData();
      vd.positions = positions;
      vd.normals = normals;
      vd.uvs = uvs;
      vd.indices = indices;
      vd.applyToMesh(s.mesh, true);
    }
    if (s.drawn !== plate) {
      s.drawn = plate;
      const c = s.tex.getContext();
      c.clearRect(0, 0, TEX_W, TEX_H);
      const [w, h] = SIZE[plate.country];
      // Drawn at the plate's own shape, centred in each half (the rest is never seen).
      const pw = TEX_W;
      const ph = Math.min(TEX_H / 2, (TEX_W * h) / w);
      drawPlate(c, plate, 0, (TEX_H / 2 - ph) / 2, pw, ph, false);
      drawPlate(c, plate, 0, TEX_H / 2 + (TEX_H / 2 - ph) / 2, pw, ph, true);
      s.tex.update();
      // The quads' texture coordinates cover only the drawn part.
      const v = (TEX_H / 2 - ph) / 2 / TEX_H;
      const uv = s.mesh.getVerticesData("uv");
      if (uv) {
        // front: v from 0.5 + v .. 1 - v ; back: v .. 0.5 - v (the texture's v runs up from its bottom)
        const set = (b, v0, v1) => {
          uv[b * 2 + 1] = v0;
          uv[b * 2 + 3] = v0;
          uv[b * 2 + 5] = v1;
          uv[b * 2 + 7] = v1;
        };
        set(0, 0.5 + v, 1 - v);
        set(4, v, 0.5 - v);
        s.mesh.updateVerticesData("uv", uv);
      }
    }
    return true;
  }
}
