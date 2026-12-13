import { Mesh, VertexData, PBRMaterial, RawTexture, Engine, Texture, Color3, Matrix, Quaternion, Vector3 } from "@babylonjs/core";

// Wheels: fourteen designs, drawn here rather than in the models, for the
// plain cars (the garage's, and the traffic's). One material does for all of
// them: its picture is a small chart of colours, a row to each finish.
//
// A wheel is made 1 in radius and 1 in half width, its outside facing +X, and
// is stretched to the tyre it replaces.

// Parts (the chart's columns) and finishes (its rows): [red, green, blue,
// how metal, how rough].
const PARTS = ["tyre", "tread", "lip", "face", "side", "barrel", "hub", "accent"];
const RUBBER = [[26, 27, 30, 0, 0.82], [17, 18, 20, 0, 0.95]];
const FINISHES = {
  silver: [[214, 218, 224, 1, 0.22], [196, 201, 208, 1, 0.28], [112, 118, 126, 1, 0.4], [34, 36, 40, 0.6, 0.6], [206, 211, 218, 1, 0.2], [28, 30, 34, 0.2, 0.5]],
  chrome: [[240, 242, 245, 1, 0.06], [236, 239, 243, 1, 0.08], [150, 156, 164, 1, 0.16], [40, 42, 46, 0.7, 0.5], [240, 242, 245, 1, 0.06], [176, 24, 28, 0.2, 0.3]],
  cut: [[220, 224, 230, 1, 0.14], [214, 218, 225, 1, 0.16], [22, 23, 26, 0.3, 0.4], [18, 19, 22, 0.4, 0.6], [26, 27, 30, 0.3, 0.35], [208, 213, 220, 1, 0.2]],
  black: [[40, 42, 46, 0.6, 0.26], [30, 31, 35, 0.5, 0.24], [17, 18, 20, 0.4, 0.4], [12, 13, 15, 0.3, 0.6], [30, 31, 35, 0.5, 0.24], [196, 28, 30, 0.1, 0.35]],
  grey: [[112, 117, 124, 1, 0.3], [92, 97, 104, 1, 0.32], [52, 55, 60, 0.9, 0.42], [26, 28, 31, 0.5, 0.6], [100, 105, 112, 1, 0.3], [226, 229, 233, 1, 0.2]],
  bronze: [[190, 138, 82, 1, 0.26], [168, 116, 62, 1, 0.3], [96, 62, 32, 1, 0.42], [28, 25, 23, 0.4, 0.6], [176, 124, 70, 1, 0.28], [30, 30, 32, 0.3, 0.4]],
  gold: [[228, 231, 236, 1, 0.12], [236, 186, 76, 1, 0.22], [156, 110, 32, 1, 0.36], [30, 28, 26, 0.5, 0.6], [236, 186, 76, 1, 0.2], [236, 238, 242, 1, 0.14]],
  white: [[238, 240, 243, 0.1, 0.3], [232, 235, 239, 0.1, 0.3], [168, 174, 182, 0.1, 0.4], [36, 38, 42, 0.5, 0.6], [232, 235, 239, 0.1, 0.3], [200, 30, 34, 0.1, 0.3]],
  steel: [[70, 73, 78, 0.6, 0.45], [58, 60, 65, 0.6, 0.48], [34, 36, 39, 0.5, 0.55], [18, 19, 21, 0.4, 0.7], [212, 216, 222, 1, 0.14], [186, 191, 198, 1, 0.2]],
};
const ROWS = Object.keys(FINISHES);

// The designs. `rim`: how big the metal is in the tyre (the rest is
// sidewall); `lip`: how wide its bright edge is; `dish`: how far in the
// middle sits (0 flush with the edge, 1 half the wheel's width); `spokes`:
// [{ n, w0, w1 (width at the hub and the edge, in radiuses), turn (how far
// round, in radians, each has swung by the edge), split (opens into two
// towards the edge), pair (two side by side, this far apart) }].
const DESIGNS = {
  five: { finish: "silver", rim: 0.7, lip: 0.05, dish: 0.35, spokes: [{ n: 5, w0: 0.2, w1: 0.16 }], nuts: 5 },
  star: { finish: "cut", rim: 0.76, lip: 0.03, dish: 0.4, spokes: [{ n: 5, w0: 0.1, w1: 0.08, pair: 0.17 }], nuts: 5 },
  split: { finish: "grey", rim: 0.75, lip: 0.04, dish: 0.45, spokes: [{ n: 5, w0: 0.16, w1: 0.07, split: 0.26 }], nuts: 5 },
  mesh: { finish: "gold", rim: 0.73, lip: 0.1, dish: 0.6, spokes: [{ n: 10, w0: 0.05, w1: 0.05, turn: 0.42 }, { n: 10, w0: 0.05, w1: 0.05, turn: -0.42 }], nuts: 0 },
  turbine: { finish: "cut", rim: 0.74, lip: 0.04, dish: 0.25, spokes: [{ n: 14, w0: 0.06, w1: 0.12, turn: 0.4 }], nuts: 0 },
  ten: { finish: "black", rim: 0.77, lip: 0.035, dish: 0.5, spokes: [{ n: 10, w0: 0.07, w1: 0.06 }], nuts: 5 },
  six: { finish: "bronze", rim: 0.72, lip: 0.05, dish: 0.45, spokes: [{ n: 6, w0: 0.14, w1: 0.12 }], nuts: 6 },
  multi: { finish: "silver", rim: 0.74, lip: 0.04, dish: 0.35, spokes: [{ n: 15, w0: 0.05, w1: 0.05 }], nuts: 5 },
  blade: { finish: "grey", rim: 0.77, lip: 0.03, dish: 0.3, spokes: [{ n: 7, w0: 0.12, w1: 0.2, turn: 0.28 }], nuts: 5 },
  rally: { finish: "white", rim: 0.7, lip: 0.05, dish: 0.4, spokes: [{ n: 8, w0: 0.13, w1: 0.13 }], nuts: 5 },
  aero: { finish: "cut", rim: 0.74, lip: 0.04, dish: 0.12, spokes: [{ n: 5, w0: 0.3, w1: 0.46 }], nuts: 0 },
  deep: { finish: "chrome", rim: 0.74, lip: 0.18, dish: 0.8, spokes: [{ n: 5, w0: 0.18, w1: 0.12 }], nuts: 5 },
  trail: { finish: "black", rim: 0.6, lip: 0.07, dish: 0.4, spokes: [{ n: 8, w0: 0.14, w1: 0.12 }], nuts: 6, knobs: true, beads: 16 },
  steel: { finish: "steel", rim: 0.66, lip: 0.05, dish: 0.3, spokes: [{ n: 10, w0: 0.17, w1: 0.27 }], nuts: 5, cap: 0.27 },
};

// Which ones each kind of car may have (traffic: any of them, car by car).
// The first is the one on yours.
const FITTED = {
  gt: ["star", "mesh", "split", "ten", "deep", "blade", "turbine"],
  sedan: ["multi", "split", "turbine", "five"],
  hatchback: ["split", "rally", "steel", "ten"],
  compact: ["aero", "steel", "five"],
  coupe: ["mesh", "deep", "six", "rally"],
  sport: ["ten", "blade", "star", "mesh"],
  wagon: ["blade", "multi", "five"],
  minivan: ["turbine", "aero", "steel"],
  suv: ["deep", "six", "split"],
  offroad: ["trail"],
  pickup: ["six", "trail", "deep"],
  taxi: ["five"],
  police: ["steel"],
  // (Three of the real cars: their models' own wheels are too rough.)
  "toyota-supra-mk4": ["five"],
  "land-rover-defender": ["trail"],
  "chevrolet-impala-1967": ["deep"],
};

export const hasRims = (id) => !!FITTED[id];
export const rimFor = (id) => FITTED[id]?.[0] ?? null;
export function anyRim(id, rand) {
  const list = FITTED[id];
  return list ? list[Math.floor(rand() * list.length)] : null;
}

// (The car you drive has one of its own: swapping cars throws away the old
// car's materials.)
function rimMaterial(scene) {
  const w = 8;
  const h = 16;
  const colour = new Uint8Array(w * h * 4).fill(255);
  const metal = new Uint8Array(w * h * 4).fill(255);
  ROWS.forEach((name, y) => {
    [...RUBBER, ...FINISHES[name]].forEach(([r, g, b, m, k], x) => {
      const o = (y * w + x) * 4;
      colour.set([r, g, b, 255], o);
      metal.set([255, k * 255, m * 255, 255], o); // (green: roughness, blue: metal)
    });
  });
  const picture = (data) => new RawTexture(data, w, h, Engine.TEXTUREFORMAT_RGBA, scene, false, false, Texture.NEAREST_SAMPLINGMODE);
  const m = new PBRMaterial("rims", scene);
  m.albedoTexture = picture(colour);
  m.metallicTexture = picture(metal);
  m.useRoughnessFromMetallicTextureAlpha = false;
  m.useRoughnessFromMetallicTextureGreen = true;
  m.useMetallnessFromMetallicTextureBlue = true;
  m.metallic = 1;
  m.roughness = 1;
  m.albedoColor = Color3.White();
  return m;
}

// The wheel's shape, as plain numbers. `fine`: for the car you drive.
const shapes = new Map();
function shape(name, fine) {
  const key = `${name}${fine ? "+" : ""}`;
  if (shapes.has(key)) return shapes.get(key);
  const d = DESIGNS[name];
  const P = [];
  const N = [];
  const U = [];
  const I = [];
  const row = (ROWS.indexOf(d.finish) + 0.5) / 16;
  const uv = (part) => [(PARTS.indexOf(part) + 0.5) / 8, row];
  const add = (p, n, part) => {
    P.push(...p);
    N.push(...n);
    U.push(...uv(part));
    return P.length / 3 - 1;
  };
  // A flat four-sided face, its corners in order round it, facing `out`.
  const face = (q, part, out) => {
    const a = q[1].map((v, i) => v - q[0][i]);
    const b = q[3].map((v, i) => v - q[0][i]);
    let n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const l = Math.hypot(...n) || 1;
    n = n.map((v) => v / l);
    const flip = n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0;
    if (flip) n = n.map((v) => -v);
    const k = q.map((p) => add(p, n, part));
    // (Babylon's front faces run the other way round from the cross product.)
    if (flip) I.push(k[0], k[1], k[2], k[0], k[2], k[3]);
    else I.push(k[0], k[2], k[1], k[0], k[3], k[2]);
  };
  const seg = fine ? 40 : 18;
  // Turned on a lathe: between one ring and the next, [x, radius] each.
  const lathe = (from, to, part, n = seg) => {
    const dx = to[0] - from[0];
    const dr = to[1] - from[1];
    const l = Math.hypot(dx, dr) || 1;
    const nx = -dr / l;
    const nr = dx / l;
    const base = P.length / 3;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      const s = Math.sin(a);
      const c = Math.cos(a);
      add([from[0], from[1] * c, from[1] * s], [nx, nr * c, nr * s], part);
      add([to[0], to[1] * c, to[1] * s], [nx, nr * c, nr * s], part);
    }
    for (let i = 0; i < n; i++) {
      const k = base + i * 2;
      I.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  };
  const R = d.rim;
  // The tyre, from its inner side round to its outer one.
  lathe([-1, R], [-1, 0.84], "tyre");
  lathe([-1, 0.84], [-0.8, 0.97], "tyre");
  if (fine) {
    // (Three grooves round the tread.)
    let x = -0.8;
    for (const g of [-0.42, 0, 0.42]) {
      lathe([x, x === -0.8 ? 0.97 : 1], [g - 0.06, 1], "tread");
      lathe([g - 0.06, 0.972], [g + 0.06, 0.972], "barrel");
      x = g + 0.06;
    }
    lathe([x, 1], [0.8, 0.97], "tread");
  } else lathe([-0.8, 0.985], [0.8, 0.985], "tread");
  lathe([0.8, 0.97], [1, 0.84], "tyre");
  lathe([1, 0.84], [0.96, R + 0.02], "tyre");
  // Blocks round the edge of an off-road tyre.
  if (d.knobs) {
    const n = fine ? 26 : 14;
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.25) / n) * Math.PI * 2;
      const b = ((i + 0.75) / n) * Math.PI * 2;
      const at = (x, r, t) => [x, r * Math.cos(t), r * Math.sin(t)];
      for (const s of [-1, 1]) {
        const mid = at(0, 1, (a + b) / 2);
        face([at(0.5 * s, 1.03, a), at(0.5 * s, 1.03, b), at(0.98 * s, 0.97, b), at(0.98 * s, 0.97, a)], "tyre", mid);
        face([at(0.98 * s, 0.97, a), at(0.98 * s, 0.97, b), at(1.06 * s, 0.85, b), at(1.06 * s, 0.85, a)], "tyre", [s, 0, 0]);
      }
    }
  }
  // The rim: its edge, the step in, and the barrel behind the spokes.
  const inner = R - d.lip;
  const deep = 0.94 - d.dish; // where the spokes' middles sit
  lathe([0.96, R + 0.02], [0.98, R - 0.012], "lip");
  const step = d.lip > 0.08 ? 0.94 - d.dish * 0.7 : 0.9;
  lathe([0.98, R - 0.012], [step, inner], "lip");
  lathe([step, inner], [-0.5, inner - 0.02], "barrel");
  // Behind it all: the brake disc, with dark round it.
  lathe([-0.3, inner], [-0.3, 0.02], "barrel");
  lathe([-0.2, inner * 0.8], [-0.2, 0.16], d.finish === "steel" ? "barrel" : "side", fine ? 32 : 12);

  // The spokes: solid bars from the hub to the rim, their faces bright and
  // their sides in the darker shade.
  const at = (x, r, a, across) => [x, r * Math.cos(a) - across * Math.sin(a), r * Math.sin(a) + across * Math.cos(a)];
  const bar = (r0, r1, a0, a1, o0, o1, w0, w1, x0, x1) => {
    const t = 0.72; // (the face is narrower than the foot)
    const back = 0.34;
    const q = (r, a, o, w, x) => [at(x, r, a, o - (w / 2) * t), at(x, r, a, o + (w / 2) * t), at(x - back, r, a, o + w / 2), at(x - back, r, a, o - w / 2)];
    const A = q(r0, a0, o0, w0, x0);
    const B = q(r1, a1, o1, w1, x1);
    const m = (a0 + a1) / 2;
    const side = [0, -Math.sin(m), Math.cos(m)];
    face([A[0], A[1], B[1], B[0]], "face", [1, 0, 0]);
    face([A[1], A[2], B[2], B[1]], "side", side);
    face([A[0], A[3], B[3], B[0]], "side", side.map((v) => -v));
  };
  const hub = 0.2;
  const edge = step - 0.03;
  for (const s of d.spokes) {
    for (let i = 0; i < s.n; i++) {
      const a = (i / s.n) * Math.PI * 2;
      const b = a + (s.turn ?? 0);
      if (s.pair) for (const o of [-1, 1]) bar(hub * 0.7, inner + 0.01, a, a, o * s.pair * 0.36, o * s.pair * 0.6, s.w0, s.w1, deep, edge);
      else if (s.split) {
        const mid = hub + (inner - hub) * 0.32;
        bar(hub * 0.7, mid, a, a, 0, 0, s.w0, s.w0 * 0.95, deep, deep + (edge - deep) * 0.35);
        for (const o of [-1, 1]) bar(mid - 0.03, inner + 0.01, a, a + o * s.split, o * 0.025, 0, s.w0 * 0.52, s.w1, deep + (edge - deep) * 0.3, edge);
      } else if (s.turn && fine) {
        // (A curve, in four pieces.)
        const part = (u, v0, v1) => v0 + (v1 - v0) * u;
        for (let k = 0; k < 4; k++) {
          const u = k / 4;
          const v = (k + 1) / 4;
          bar(part(u, hub * 0.7, inner + 0.01), part(v, hub * 0.7, inner + 0.01), a + s.turn * u, a + s.turn * v, 0, 0, part(u, s.w0, s.w1), part(v, s.w0, s.w1), part(u, deep, edge), part(v, deep, edge));
        }
      } else bar(hub * 0.7, inner + 0.01, a, b, 0, 0, s.w0, s.w1, deep, edge);
    }
  }
  // The hub, its cap, and the nuts round it.
  const n = fine ? 24 : 10;
  const cap = d.cap ?? 0.085;
  lathe([deep - 0.3, hub + 0.02], [deep + 0.03, hub], "side", n);
  lathe([deep + 0.03, hub], [deep + 0.07, cap], "face", n);
  lathe([deep + 0.05, cap], [deep + (d.cap ? 0.2 : 0.13), cap * 0.75], "hub", n);
  lathe([deep + (d.cap ? 0.2 : 0.13), cap * 0.75], [deep + (d.cap ? 0.22 : 0.14), 0.001], d.cap ? "hub" : "accent", n);
  const nuts = d.cap ? 0 : d.nuts;
  for (let i = 0; i < nuts; i++) {
    const a = ((i + 0.5) / nuts) * Math.PI * 2;
    const x = deep + 0.11;
    const [, y, z] = at(0, 0.142, a, 0);
    const k = 0.02;
    face([[x, y - k, z - k], [x, y + k, z - k], [x, y + k, z + k], [x, y - k, z + k]], "accent", [1, 0, 0]);
    if (!fine) continue;
    for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const p = [x, y + u * k + v * k, z + v * k - u * k];
      const q = [x, y + u * k - v * k, z + v * k + u * k];
      face([p, q, [x - 0.08, q[1], q[2]], [x - 0.08, p[1], p[2]]], "accent", [0, u, v]);
    }
  }
  // Bolts round the edge of an off-road rim.
  if (d.beads) {
    for (let i = 0; i < d.beads; i++) {
      const a = (i / d.beads) * Math.PI * 2;
      const [, y, z] = at(0, R - 0.035, a, 0);
      const k = 0.016;
      face([[1.0, y - k, z - k], [1.0, y + k, z - k], [1.0, y + k, z + k], [1.0, y - k, z + k]], "hub", [1, 0, 0]);
    }
  }
  const out = { positions: P, normals: N, uvs: U, indices: I };
  shapes.set(key, out);
  return out;
}

// One wheel for the car you drive, its axle along X, its middle at the
// origin: `left` ones face -X.
export const wheelMaterial = rimMaterial;
export function makeWheel(scene, name, { radius, half, left, material }) {
  const s = shape(name, true);
  const data = new VertexData();
  const turn = left ? -1 : 1; // (turned about, not mirrored)
  data.positions = s.positions.map((v, i) => (i % 3 === 0 ? v * half * turn : i % 3 === 1 ? v * radius : v * radius * turn));
  const n = [];
  for (let i = 0; i < s.normals.length; i += 3) {
    const a = s.normals[i] / half;
    const b = s.normals[i + 1] / radius;
    const c = s.normals[i + 2] / radius;
    const l = Math.hypot(a, b, c) || 1;
    n.push((a * turn) / l, b / l, (c * turn) / l);
  }
  data.normals = n;
  data.uvs = s.uvs;
  data.indices = s.indices;
  const mesh = new Mesh("rim", scene);
  data.applyToMesh(mesh);
  mesh.material = material;
  return mesh;
}

// The traffic's wheels: every car near you has its own design (car.rim), all
// those of one design drawn together, turning as they go and steering at
// the front.
export class TrafficWheels {
  constructor(scene, most) {
    this.scene = scene;
    this.material = rimMaterial(scene);
    this.most = most * 4;
    this.pools = new Map(); // design -> { mesh, matrices, count }
    this._q = new Quaternion();
    this._m = new Matrix();
    this._p = new Vector3();
    this._s = new Vector3();
  }

  _pool(name) {
    let p = this.pools.get(name);
    if (p) return p;
    const s = shape(name, false);
    const data = new VertexData();
    Object.assign(data, s);
    const mesh = new Mesh(`trafficRim_${name}`, this.scene);
    data.applyToMesh(mesh);
    mesh.material = this.material;
    mesh.isPickable = false;
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.receiveShadows = true;
    p = { mesh, matrices: new Float32Array(this.most * 16), count: 0 };
    mesh.thinInstanceSetBuffer("matrix", p.matrices, 16, false);
    mesh.thinInstanceCount = 0;
    mesh.setEnabled(false);
    this.pools.set(name, p);
    return p;
  }

  begin() {
    for (const p of this.pools.values()) p.count = 0;
  }

  // A car's wheels: `body` its matrix, `wheels` [{ x, y, z, r, w (half
  // width), front }], `roll` how far round they are (radians), `steer`.
  add(name, body, wheels, roll, steer) {
    const p = this._pool(name);
    for (const w of wheels) {
      if (p.count >= this.most) return;
      // Turned round to face out on the left, rolled, then steered.
      const left = w.x < 0;
      Quaternion.RotationYawPitchRollToRef((w.front ? steer : 0) + (left ? Math.PI : 0), left ? -roll : roll, 0, this._q);
      this._p.set(w.x, w.y, w.z);
      this._s.set(w.w, w.r, w.r);
      Matrix.ComposeToRef(this._s, this._q, this._p, this._m);
      this._m.multiplyToRef(body, this._m);
      this._m.copyToArray(p.matrices, p.count++ * 16);
    }
  }

  end() {
    for (const p of this.pools.values()) {
      p.mesh.thinInstanceCount = p.count;
      p.mesh.setEnabled(p.count > 0);
      if (p.count) p.mesh.thinInstanceBufferUpdated("matrix");
    }
  }
}
