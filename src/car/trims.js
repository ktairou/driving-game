import { Mesh, VertexData, PBRMaterial, RawTexture, Engine, Texture, Color3, Matrix, Vector3 } from "@babylonjs/core";

// Extra details on the outsides of the plain cars: grilles, running lights,
// badges, exhausts, stripes, spoilers, side steps, racks, and things carried
// on the roof. Flat ones are laid onto the car's own bodywork (found by
// looking straight at its triangles), so they follow its curves. All of one
// car's are a single mesh; one small chart of colours does for every part.
//
// Places are in metres from the middle of the car: x to its right, y up from
// the road, z to its front.

// [red, green, blue, how metal, how rough, glow red, green, blue]
const CELLS = {
  black: [16, 17, 19, 0.1, 0.35, 0, 0, 0],
  mesh: [9, 10, 12, 0.2, 0.75, 0, 0, 0],
  plastic: [34, 35, 38, 0, 0.7, 0, 0, 0],
  chrome: [235, 238, 242, 1, 0.1, 0, 0, 0],
  steel: [150, 155, 162, 1, 0.34, 0, 0, 0],
  pipe: [12, 11, 10, 0.4, 0.9, 0, 0, 0],
  led: [250, 252, 255, 0, 0.3, 225, 235, 255],
  red: [150, 8, 10, 0, 0.25, 190, 6, 8],
  reflect: [170, 14, 12, 0, 0.15, 30, 0, 0],
  lamp: [214, 222, 230, 0.9, 0.08, 40, 42, 44],
  white: [236, 238, 240, 0, 0.3, 0, 0, 0],
  hook: [204, 30, 24, 0.1, 0.4, 0, 0, 0],
  grey: [66, 70, 76, 0.1, 0.3, 0, 0, 0],
  tree: [26, 84, 40, 0, 0.9, 0, 0, 0],
  trunk: [92, 62, 38, 0, 0.9, 0, 0, 0],
  net: [224, 226, 220, 0, 0.8, 0, 0, 0],
  board1: [40, 170, 176, 0, 0.25, 0, 0, 0],
  board2: [244, 128, 46, 0, 0.25, 0, 0, 0],
  case1: [140, 88, 48, 0, 0.6, 0, 0, 0],
  case2: [42, 82, 130, 0, 0.5, 0, 0, 0],
  case3: [160, 40, 44, 0, 0.5, 0, 0, 0],
  bike: [30, 120, 200, 0.2, 0.3, 0, 0, 0],
};
const NAMES = Object.keys(CELLS);

export function trimMaterial(scene) {
  const w = 32;
  const colour = new Uint8Array(w * 4).fill(255);
  const metal = new Uint8Array(w * 4).fill(255);
  const glow = new Uint8Array(w * 4).fill(255);
  for (let i = 0; i < w; i++) {
    const [r, g, b, m, k, er, eg, eb] = CELLS[NAMES[Math.min(i, NAMES.length - 1)]];
    colour.set([r, g, b], i * 4);
    metal.set([255, k * 255, m * 255], i * 4);
    glow.set([er, eg, eb], i * 4);
  }
  const picture = (data) => new RawTexture(data, w, 1, Engine.TEXTUREFORMAT_RGBA, scene, false, false, Texture.NEAREST_SAMPLINGMODE);
  const m = new PBRMaterial("trims", scene);
  m.albedoTexture = picture(colour);
  m.metallicTexture = picture(metal);
  m.emissiveTexture = picture(glow);
  m.emissiveColor = Color3.White();
  m.useRoughnessFromMetallicTextureAlpha = false;
  m.useRoughnessFromMetallicTextureGreen = true;
  m.useMetallnessFromMetallicTextureBlue = true;
  m.metallic = 1;
  m.roughness = 1;
  return m;
}

// --- Finding the bodywork ----------------------------------------------------

const BIN = 0.08;
// Looking at the car from the front, back, side or top: which way is across,
// up and towards you, as [axis, sign].
const VIEWS = {
  front: { u: 0, v: 1, d: 2, s: 1 },
  rear: { u: 0, v: 1, d: 2, s: -1 },
  right: { u: 2, v: 1, d: 0, s: 1 },
  left: { u: 2, v: 1, d: 0, s: -1 },
  top: { u: 0, v: 2, d: 1, s: 1 },
};

class Body {
  constructor(meshes, space) {
    this.tris = [];
    const M = new Matrix();
    const p = new Vector3();
    for (const mesh of meshes) {
      const pos = mesh.getVerticesData("position");
      const ids = mesh.getIndices();
      if (!pos || !ids) continue;
      mesh.computeWorldMatrix(true).multiplyToRef(space, M);
      const out = new Float32Array(pos.length);
      for (let i = 0; i < pos.length; i += 3) {
        Vector3.TransformCoordinatesFromFloatsToRef(pos[i], pos[i + 1], pos[i + 2], M, p);
        out[i] = p.x;
        out[i + 1] = p.y;
        out[i + 2] = p.z;
      }
      this.tris.push([out, ids]);
    }
    this.bins = {};
  }

  // The triangles facing each way, by square of that view (as places in
  // `tris`: kept small, as a big car has a great many).
  _bins(name) {
    if (this.bins[name]) return this.bins[name];
    const { u, v, d, s } = VIEWS[name];
    const bins = new Map();
    const least = name === "top" ? 0.5 : 0.1;
    this.tris.forEach(([p, ids], k) => {
      for (let i = 0; i < ids.length; i += 3) {
        const a = ids[i] * 3;
        const b = ids[i + 1] * 3;
        const c = ids[i + 2] * 3;
        // (Only the half that faces this way.)
        if (Math.max(p[a + d] * s, p[b + d] * s, p[c + d] * s) < least) continue;
        const u0 = Math.floor(Math.min(p[a + u], p[b + u], p[c + u]) / BIN);
        const u1 = Math.floor(Math.max(p[a + u], p[b + u], p[c + u]) / BIN);
        const v0 = Math.floor(Math.min(p[a + v], p[b + v], p[c + v]) / BIN);
        const v1 = Math.floor(Math.max(p[a + v], p[b + v], p[c + v]) / BIN);
        for (let x = u0; x <= u1; x++) for (let y = v0; y <= v1; y++) {
          const key = x * 1000 + y;
          let list = bins.get(key);
          if (!list) bins.set(key, (list = []));
          list.push(i * 256 + k);
        }
      }
    });
    return (this.bins[name] = bins);
  }

  // How far out the car reaches at (x, y) in that view; null for none of it.
  at(name, x, y) {
    const { u, v, d, s } = VIEWS[name];
    let best = null;
    for (const t of this._bins(name).get(Math.floor(x / BIN) * 1000 + Math.floor(y / BIN)) ?? []) {
      const [p, ids] = this.tris[t % 256];
      const i = Math.floor(t / 256);
      const a = ids[i] * 3;
      const b = ids[i + 1] * 3;
      const c = ids[i + 2] * 3;
      const bu = p[b + u] - p[a + u];
      const bv = p[b + v] - p[a + v];
      const cu = p[c + u] - p[a + u];
      const cv = p[c + v] - p[a + v];
      const area = bu * cv - cu * bv;
      if (Math.abs(area) < 1e-9) continue;
      const k1 = ((x - p[a + u]) * cv - cu * (y - p[a + v])) / area;
      const k2 = (bu * (y - p[a + v]) - (x - p[a + u]) * bv) / area;
      if (k1 < -0.001 || k2 < -0.001 || k1 + k2 > 1.001) continue;
      const depth = (p[a + d] + k1 * (p[b + d] - p[a + d]) + k2 * (p[c + d] - p[a + d])) * s;
      if (best === null || depth > best) best = depth;
    }
    return best;
  }
}

// --- Making the parts ----------------------------------------------------------

class Maker {
  constructor(body = null) {
    this.body = body;
    this.P = [];
    this.N = [];
    this.U = [];
    this.I = [];
  }

  _add(p, n, part) {
    this.P.push(p[0], p[1], p[2]);
    this.N.push(n[0], n[1], n[2]);
    this.U.push((NAMES.indexOf(part) + 0.5) / 32, 0.5);
    return this.P.length / 3 - 1;
  }

  // A triangle or a flat four-sided face, facing `out`.
  face(q, part, out) {
    const a = q[1].map((v, i) => v - q[0][i]);
    const b = q[q.length - 1].map((v, i) => v - q[0][i]);
    let n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const l = Math.hypot(...n) || 1;
    n = n.map((v) => v / l);
    const flip = n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0;
    if (flip) n = n.map((v) => -v);
    const k = q.map((p) => this._add(p, n, part));
    for (let i = 2; i < k.length; i++) this.I.push(k[0], ...(flip ? [k[i - 1], k[i]] : [k[i], k[i - 1]]));
  }

  // A sheet laid on the bodywork: between the line `top` and the line
  // `bottom` (as many points in each), in that view.
  panel(view, top, bottom, part, lift = 0.006, size = 0.07) {
    const { u, v, d, s } = VIEWS[view];
    const at = (i, j, rows) => {
      const t = j / rows;
      return [top[i][0] + (bottom[i][0] - top[i][0]) * t, top[i][1] + (bottom[i][1] - top[i][1]) * t];
    };
    const tall = Math.max(...top.map((p, i) => Math.hypot(p[0] - bottom[i][0], p[1] - bottom[i][1])));
    const rows = Math.max(1, Math.round(tall / size));
    // (The points along it, filled in between.)
    const lines = [];
    for (let i = 0; i < top.length; i++) {
      if (i) {
        const n = Math.max(1, Math.round(Math.hypot(top[i][0] - top[i - 1][0], top[i][1] - top[i - 1][1]) / size));
        for (let k = 1; k < n; k++) {
          const f = k / n;
          const mix = (a, b) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
          lines.push([mix(top[i - 1], top[i]), mix(bottom[i - 1], bottom[i])]);
        }
      }
      lines.push([top[i], bottom[i]]);
    }
    top = lines.map((l) => l[0]);
    bottom = lines.map((l) => l[1]);
    const grid = top.map((_, i) =>
      Array.from({ length: rows + 1 }, (_, j) => {
        const [a, b] = at(i, j, rows);
        const depth = this.body.at(view, a, b);
        if (depth === null) return null;
        const p = [0, 0, 0];
        p[u] = a;
        p[v] = b;
        p[d] = (depth + lift) * s;
        return p;
      }),
    );
    const out = [0, 0, 0];
    out[d] = s;
    for (let i = 0; i + 1 < grid.length; i++) for (let j = 0; j < rows; j++) {
      const q = [grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]];
      if (q.includes(null)) continue;
      const ds = q.map((p) => p[d]);
      if (Math.max(...ds) - Math.min(...ds) > 0.16) continue; // (over an edge)
      this.face([q[0], q[1], q[2]], part, out);
      this.face([q[0], q[2], q[3]], part, out);
    }
  }

  // The same on both sides of the car (or both halves of its front or back).
  pair(view, top, bottom, part, lift, size) {
    if (view === "side") {
      this.panel("right", top, bottom, part, lift, size);
      this.panel("left", top, bottom, part, lift, size);
      return;
    }
    this.panel(view, top, bottom, part, lift, size);
    const m = (l) => l.map(([a, b]) => [-a, b]);
    this.panel(view, m(top), m(bottom), part, lift, size);
  }

  // A strip `h` tall along a line.
  strip(view, line, h, part, { both = false, lift = 0.008, size = 0.07 } = {}) {
    const top = line.map(([a, b]) => [a, b + h / 2]);
    const bottom = line.map(([a, b]) => [a, b - h / 2]);
    if (both) this.pair(view, top, bottom, part, lift, size);
    else this.panel(view, top, bottom, part, lift, size);
  }

  box(x0, x1, y0, y1, z0, z1, part, taper = 0) {
    const t = taper;
    const b = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]];
    const a = [[x0 + t, y1, z0 + t], [x1 - t, y1, z0 + t], [x1 - t, y1, z1 - t], [x0 + t, y1, z1 - t]];
    this.face(a, part, [0, 1, 0]);
    this.face(b, part, [0, -1, 0]);
    this.face([b[0], b[1], a[1], a[0]], part, [0, 0, -1]);
    this.face([b[2], b[3], a[3], a[2]], part, [0, 0, 1]);
    this.face([b[1], b[2], a[2], a[1]], part, [1, 0, 0]);
    this.face([b[3], b[0], a[0], a[3]], part, [-1, 0, 0]);
  }

  // A round bar through `points`, `r` thick (or [r0, r1, ...] at each).
  bar(points, r, part, n = 7, ends = true) {
    const rings = points.map((p, i) => {
      const a = points[Math.max(0, i - 1)];
      const b = points[Math.min(points.length - 1, i + 1)];
      const d = Vector3.Normalize(new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
      const side = Vector3.Normalize(Vector3.Cross(d, Math.abs(d.y) > 0.9 ? Vector3.Right() : Vector3.Up()));
      const up = Vector3.Cross(side, d);
      const k = Array.isArray(r) ? r[i] : r;
      return Array.from({ length: n }, (_, j) => {
        const t = (j / n) * Math.PI * 2;
        const c = Math.cos(t);
        const s = Math.sin(t);
        const o = [side.x * c + up.x * s, side.y * c + up.y * s, side.z * c + up.z * s];
        return { o, p: [p[0] + o[0] * k, p[1] + o[1] * k, p[2] + o[2] * k] };
      });
    });
    for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < n; j++) {
      const m = (j + 1) % n;
      const A = rings[i];
      const B = rings[i + 1];
      const out = [A[j].o[0] + A[m].o[0], A[j].o[1] + A[m].o[1], A[j].o[2] + A[m].o[2]];
      this.face([A[j].p, A[m].p, B[m].p, B[j].p], part, out);
    }
    if (!ends) return;
    for (const [ring, i, k] of [[rings[0], 0, 1], [rings[rings.length - 1], points.length - 1, points.length - 2]]) {
      const out = points[i].map((v, a) => v - points[k][a]);
      this.face(ring.map((q) => q.p), part, out);
    }
  }

  // An exhaust pipe's bright end, sticking out of the back at (x, y).
  exhaust(x, y, r = 0.038) {
    const back = this.body.at("rear", x, y + 0.06) ?? this.body.at("rear", x, y + 0.14);
    if (back === null) return;
    const z = -back;
    for (const s of [-1, 1]) {
      this.bar([[x * s, y, z + 0.16], [x * s, y, z - 0.035]], r, "chrome", 12, false);
      const ring = (k, zz) => Array.from({ length: 12 }, (_, i) => [x * s + Math.cos((i / 6) * Math.PI) * k, y + Math.sin((i / 6) * Math.PI) * k, zz]);
      const a = ring(r, z - 0.035);
      const b = ring(r * 0.78, z - 0.035);
      for (let i = 0; i < 12; i++) this.face([a[i], a[(i + 1) % 12], b[(i + 1) % 12], b[i]], "chrome", [0, 0, -1]);
      this.face(ring(r * 0.78, z - 0.02), "pipe", [0, 0, -1]);
    }
  }

  // A round lamp on the front (or held in the air, given its z).
  lamp(x, y, r, z = null, glow = "lamp") {
    for (const s of x ? [-1, 1] : [1]) {
      const d = z ?? (this.body.at("front", x, y) ?? NaN) + 0.004;
      if (!(d === d)) continue;
      const ring = (k, zz) => Array.from({ length: 12 }, (_, i) => [x * s + Math.cos((i / 6) * Math.PI) * k, y + Math.sin((i / 6) * Math.PI) * k, zz]);
      const rim = ring(r, d + 0.018);
      const in1 = ring(r * 0.82, d + 0.02);
      const base = ring(r, d - (z === null ? 0.03 : 0.06));
      for (let i = 0; i < 12; i++) {
        const j = (i + 1) % 12;
        const out = [Math.cos(((i + 0.5) / 6) * Math.PI), Math.sin(((i + 0.5) / 6) * Math.PI), 0];
        this.face([rim[i], rim[j], in1[j], in1[i]], "chrome", [0, 0, 1]);
        this.face([base[i], base[j], rim[j], rim[i]], "black", out);
      }
      this.face(ring(r * 0.82, d + 0.016), glow, [0, 0, 1]);
      if (z !== null) this.face(base, "black", [0, 0, -1]);
    }
  }

  // Our own badge: a ring with a bar across it.
  badge(view, x, y, r) {
    const { d, s } = VIEWS[view];
    const depth = this.body.at(view, x, y);
    if (depth === null) return;
    const z = (depth + 0.012) * s;
    const at = (k, a) => [x + Math.cos(a) * k * 1.25, y + Math.sin(a) * k, z];
    const out = [0, 0, 0];
    out[d] = s;
    for (let i = 0; i < 16; i++) {
      const a = (i / 8) * Math.PI;
      const b = ((i + 1) / 8) * Math.PI;
      this.face([at(r, a), at(r, b), at(r * 0.72, b), at(r * 0.72, a)], "chrome", out);
    }
    this.face([[x - r * 0.9, y - r * 0.13, z], [x + r * 0.9, y - r * 0.13, z], [x + r * 0.9, y + r * 0.13, z], [x - r * 0.9, y + r * 0.13, z]], "chrome", out);
  }

  // A shark's-fin aerial on the roof.
  fin(z, part = "black") {
    const y = this.body.at("top", 0, z);
    if (y === null) return;
    const base = [[0.03, y - 0.01, z - 0.07], [0, y - 0.01, z + 0.1], [-0.03, y - 0.01, z - 0.07]];
    const tip = [0, y + 0.075, z - 0.06];
    this.face([base[0], base[1], tip], part, [1, 0.3, 0]);
    this.face([base[2], base[1], tip], part, [-1, 0.3, 0]);
    this.face([base[0], base[2], tip], part, [0, 0, -1]);
  }

  // A wing across the back: its middle at z, its blade `up` above the body.
  wing(z, half, up, part = "black", deep = 0.2) {
    const y = this.body.at("top", half * 0.6, z);
    if (y === null) return;
    const top = y + up;
    for (const s of [-1, 1]) if (up > 0.03) this.box(s * half * 0.6 - 0.02, s * half * 0.6 + 0.02, y - 0.04, top, z - 0.05, z + 0.05, part);
    const n = 8;
    for (let i = 0; i < n; i++) {
      const x0 = -half + (i / n) * half * 2;
      const x1 = x0 + (half * 2) / n;
      const bow = (x) => -0.05 * (x / half) ** 2;
      const q = (x) => [[x, top + bow(x) * 0.3, z + deep * 0.5 + bow(x)], [x, top + 0.04 + bow(x) * 0.3, z - deep * 0.5 + bow(x)], [x, top + 0.012 + bow(x) * 0.3, z - deep * 0.5 + bow(x)], [x, top - 0.02 + bow(x) * 0.3, z + deep * 0.4 + bow(x)]];
      const a = q(x0);
      const b = q(x1);
      this.face([a[0], b[0], b[1], a[1]], part, [0, 1, 0]);
      this.face([a[3], b[3], b[2], a[2]], part, [0, -1, 0]);
      this.face([a[1], b[1], b[2], a[2]], part, [0, 0, -1]);
      this.face([a[0], b[0], b[3], a[3]], part, [0, 0, 1]);
      if (i === 0) this.face(a, part, [-1, 0, 0]);
      if (i === n - 1) this.face(b, part, [1, 0, 0]);
    }
  }

  // Two stripes nose to tail over the top, between the z's given.
  stripes(x0, x1, parts, part = "white") {
    for (const [z0, z1] of parts) this.pair("top", [[x0, z0], [x0, z1]], [[x1, z0], [x1, z1]], part, 0.006, 0.09);
  }

  // Tubes to step on, along both sides.
  steps(x, y, z0, z1, part = "chrome") {
    for (const s of [-1, 1]) {
      this.bar([[x * s * 0.86, y + 0.05, z1 + 0.08], [x * s, y, z1], [x * s, y, z0], [x * s * 0.86, y + 0.05, z0 - 0.08]], 0.034, part, 8);
      for (const z of [z0 + 0.25, (z0 + z1) / 2, z1 - 0.25]) this.box(x * s - 0.055, x * s + 0.055, y + 0.025, y + 0.04, z - 0.14, z + 0.14, "plastic");
    }
  }

  reflectors(x0, x1, y) {
    this.pair("rear", [[x0, y + 0.018], [x1, y + 0.018]], [[x0, y - 0.018], [x1, y - 0.018]], "reflect", 0.016);
  }

  data() {
    const d = new VertexData();
    d.positions = this.P;
    d.normals = this.N;
    d.uvs = this.U;
    d.indices = this.I;
    return d;
  }
}

// --- Each car's ------------------------------------------------------------------

const CARS = {
  gt(m) {
    // Its plain nose gets three air intakes with bars, and running lights.
    m.panel("front", [[-0.4, 0.47], [0.4, 0.47]], [[-0.3, 0.3], [0.3, 0.3]], "mesh");
    for (const y of [0.345, 0.385, 0.425]) m.strip("front", [[-0.31 - (y - 0.3) * 0.55, y], [0.31 + (y - 0.3) * 0.55, y]], 0.008, "steel", { lift: 0.012 });
    m.strip("front", [[-0.42, 0.478], [0.42, 0.478]], 0.014, "chrome", { lift: 0.01 });
    m.pair("front", [[0.5, 0.45], [0.8, 0.53]], [[0.56, 0.3], [0.78, 0.31]], "mesh");
    m.strip("front", [[0.54, 0.36], [0.79, 0.4]], 0.008, "steel", { both: true, lift: 0.012 });
    m.strip("front", [[0.47, 0.6], [0.66, 0.625], [0.85, 0.68]], 0.02, "led", { both: true, lift: 0.01 });
    m.badge("front", 0, 0.575, 0.045);
    // The back: a light right across, four pipes and a small wing.
    m.strip("rear", [[-0.82, 0.755], [-0.4, 0.735], [0.4, 0.735], [0.82, 0.755]], 0.07, "black", { lift: 0.008 });
    m.strip("rear", [[-0.8, 0.755], [-0.4, 0.735], [0.4, 0.735], [0.8, 0.755]], 0.026, "red", { lift: 0.016 });
    m.badge("rear", 0, 0.64, 0.042);
    m.exhaust(0.38, 0.33, 0.042);
    m.exhaust(0.49, 0.33, 0.042);
    m.wing(-1.62, 0.72, 0.1);
    // Air vents behind the front wheels.
    for (const z of [0.8, 0.87, 0.94]) m.pair("side", [[z - 0.02, 0.72], [z + 0.02, 0.72]], [[z - 0.07, 0.57], [z - 0.03, 0.57]], "black", 0.006, 0.05);
  },
  sedan(m) {
    m.badge("front", 0, 0.79, 0.032);
    m.strip("front", [[0.47, 0.575], [0.8, 0.585]], 0.018, "led", { both: true });
    m.strip("front", [[-0.64, 0.5], [0.64, 0.5]], 0.014, "chrome");
    m.strip("rear", [[-0.42, 0.715], [0.42, 0.715]], 0.018, "chrome");
    m.badge("rear", 0, 0.77, 0.03);
    m.reflectors(0.58, 0.74, 0.38);
    m.exhaust(0.43, 0.275);
    m.strip("side", [[-0.82, 0.4], [0.86, 0.4]], 0.022, "chrome", { both: true });
    m.fin(-0.72);
  },
  hatchback(m) {
    m.badge("front", 0, 0.72, 0.034);
    m.strip("front", [[0.44, 0.6], [0.78, 0.625]], 0.018, "led", { both: true });
    m.lamp(0.6, 0.37, 0.045);
    m.strip("front", [[-0.5, 0.275], [0.5, 0.275]], 0.02, "black");
    m.wing(-1.62, 0.5, 0.012, "black", 0.24);
    m.badge("rear", 0, 0.82, 0.032);
    m.reflectors(0.5, 0.66, 0.4);
    m.exhaust(0.4, 0.27);
    m.strip("side", [[-0.72, 0.4], [0.74, 0.4]], 0.05, "black", { both: true });
    m.strip("side", [[-0.72, 0.445], [0.74, 0.445]], 0.012, "white", { both: true });
    m.fin(-1.1);
  },
  compact(m) {
    m.stripes(0.06, 0.15, [[1.04, 1.52], [-1.08, 0.22]]);
    m.badge("front", 0, 0.6, 0.03);
    m.lamp(0.46, 0.34, 0.04, null, "led");
    m.strip("rear", [[-0.3, 0.72], [0.3, 0.72]], 0.02, "chrome");
    m.reflectors(0.42, 0.56, 0.4);
    m.exhaust(0.3, 0.27, 0.032);
    m.strip("side", [[-0.6, 0.36], [0.6, 0.36]], 0.035, "white", { both: true });
    m.fin(-0.9);
  },
  coupe(m) {
    m.stripes(0.06, 0.2, [[0.8, 1.9], [-0.58, 0.22]]);
    // An air scoop on the bonnet.
    const y = m.body.at("top", 0, 1.2);
    if (y !== null) {
      m.box(-0.17, 0.17, y - 0.03, y + 0.055, 0.98, 1.34, "black", 0.03);
      m.box(-0.13, 0.13, y + 0.0, y + 0.035, 1.3, 1.345, "mesh");
    }
    m.strip("front", [[0.3, 0.515], [0.72, 0.525]], 0.016, "led", { both: true });
    m.strip("front", [[-0.6, 0.215], [0.6, 0.215]], 0.03, "black", { lift: 0.03 });
    m.badge("rear", 0, 0.72, 0.032);
    m.exhaust(0.33, 0.25, 0.046);
    m.strip("side", [[-0.75, 0.31], [0.78, 0.31]], 0.03, "white", { both: true });
  },
  sport(m) {
    m.stripes(0.05, 0.15, [[1.3, 1.84]]);
    for (const z of [1.42, 1.51, 1.6]) m.pair("top", [[0.27, z], [0.46, z - 0.03]], [[0.27, z - 0.04], [0.46, z - 0.07]], "black", 0.008, 0.06);
    m.strip("front", [[0.26, 0.5], [0.66, 0.53]], 0.018, "led", { both: true });
    m.badge("front", 0, 0.56, 0.032);
    m.strip("rear", [[-0.62, 0.62], [0.62, 0.62]], 0.018, "red", { lift: 0.012 });
    m.exhaust(0.22, 0.16, 0.048);
    m.strip("side", [[-0.7, 0.22], [0.75, 0.22]], 0.03, "black", { both: true });
  },
  wagon(m) {
    m.badge("front", 0, 0.79, 0.032);
    m.strip("front", [[0.47, 0.575], [0.8, 0.585]], 0.018, "led", { both: true });
    m.strip("front", [[-0.64, 0.5], [0.64, 0.5]], 0.014, "chrome");
    m.strip("rear", [[-0.46, 0.8], [0.46, 0.8]], 0.02, "chrome");
    m.badge("rear", 0, 0.87, 0.03);
    m.reflectors(0.58, 0.74, 0.4);
    m.exhaust(0.43, 0.275);
    m.strip("side", [[-0.82, 0.4], [0.86, 0.4]], 0.022, "chrome", { both: true });
  },
  minivan(m) {
    m.badge("front", 0, 0.9, 0.036);
    m.strip("front", [[0.5, 0.62], [0.78, 0.66]], 0.02, "led", { both: true });
    m.strip("rear", [[-0.42, 0.95], [0.42, 0.95]], 0.03, "chrome");
    m.badge("rear", 0, 1.02, 0.034);
    m.reflectors(0.58, 0.76, 0.42);
    m.exhaust(0.45, 0.22);
    m.strip("side", [[-0.9, 0.4], [0.95, 0.4]], 0.024, "chrome", { both: true });
  },
  suv(m) {
    m.badge("front", 0, 0.99, 0.045);
    m.strip("front", [[0.62, 0.61], [0.86, 0.61]], 0.024, "led", { both: true });
    m.panel("front", [[-0.34, 0.35], [0.34, 0.35]], [[-0.28, 0.27], [0.28, 0.27]], "steel", 0.012);
    m.steps(0.97, 0.34, -0.72, 0.74);
    m.badge("rear", 0, 0.92, 0.04);
    m.reflectors(0.6, 0.78, 0.47);
    m.exhaust(0.5, 0.3, 0.045);
    m.fin(-1.3);
    towBall(m, 0.36);
  },
  offroad(m) {
    const roof = m.body.at("top", 0, 0.1) ?? 1.57;
    // A rack with a rail round it, and a row of lamps along its front.
    const [z0, z1] = [-1.45, 0.28];
    for (const s of [-1, 1]) {
      m.bar([[0.56 * s, roof + 0.16, z0], [0.56 * s, roof + 0.16, z1]], 0.016, "black");
      m.bar([[0.56 * s, roof + 0.07, z0], [0.56 * s, roof + 0.07, z1]], 0.016, "black");
      for (const z of [z0, -0.6, z1]) m.bar([[0.56 * s, roof - 0.01, z], [0.56 * s, roof + 0.16, z]], 0.014, "black");
    }
    for (const z of [z0, z1]) for (const y of [0.07, 0.16]) m.bar([[-0.56, roof + y, z], [0.56, roof + y, z]], 0.016, "black");
    for (let z = z0 + 0.2; z < z1; z += 0.2) m.box(-0.56, 0.56, roof + 0.06, roof + 0.075, z - 0.04, z + 0.04, "black");
    for (const x of [0.14, 0.42]) m.lamp(x, roof + 0.18, 0.075, z1 + 0.06);
    // Its breathing pipe up the windscreen post.
    m.bar([[0.66, 0.99, 0.95], [0.74, 1.04, 0.78], [0.73, 1.14, 0.64], [0.66, 1.56, 0.4], [0.66, 1.64, 0.4]], 0.035, "plastic", 8);
    m.box(0.61, 0.71, 1.63, 1.73, 0.34, 0.48, "plastic", 0.01);
    m.steps(0.92, 0.36, -0.55, 0.5, "black");
    const z = m.body.at("front", 0.36, 0.48) ?? 1.75;
    for (const s of [-1, 1]) m.bar([[0.36 * s - 0.035, 0.46, z - 0.02], [0.36 * s - 0.035, 0.46, z + 0.06], [0.36 * s + 0.035, 0.46, z + 0.06], [0.36 * s + 0.035, 0.46, z - 0.02]], 0.013, "hook");
    m.reflectors(0.66, 0.8, 0.52);
  },
  pickup(m) {
    m.badge("front", 0, 0.99, 0.045);
    m.strip("front", [[0.62, 0.6], [0.86, 0.6]], 0.024, "led", { both: true });
    m.panel("front", [[-0.34, 0.35], [0.34, 0.35]], [[-0.28, 0.27], [0.28, 0.27]], "steel", 0.012);
    m.steps(0.97, 0.34, -0.8, 0.9);
    // A bar over the back of the cab, with lamps on it.
    for (const s of [-1, 1]) {
      m.bar([[0.7 * s, 1.02, -0.92], [0.7 * s, 1.5, -0.92], [0.62 * s, 1.72, -0.92], [0, 1.78, -0.92]], 0.036, "chrome", 8);
      m.bar([[0.7 * s, 1.5, -0.92], [0.7 * s, 1.04, -1.75]], 0.03, "chrome", 8);
    }
    for (const x of [0.16, 0.44]) m.lamp(x, 1.86 - x * 0.08, 0.075, -0.86);
    m.reflectors(0.62, 0.78, 0.5);
    m.exhaust(0.5, 0.3, 0.045);
    towBall(m, 0.42);
  },
  police(m) {
    // Bars on the front for pushing, and its aerials.
    const z = (m.body.at("front", 0, 0.55) ?? 2.5) + 0.05;
    for (const s of [-1, 1]) {
      m.box(0.24 * s - 0.03, 0.24 * s + 0.03, 0.3, 0.86, z, z + 0.05, "black");
      m.bar([[0.24 * s, 0.8, z + 0.02], [0.6 * s, 0.76, z - 0.04], [0.64 * s, 0.5, z - 0.06], [0.24 * s, 0.42, z + 0.02]], 0.022, "black");
    }
    for (const y of [0.42, 0.6, 0.78]) m.box(-0.24, 0.24, y - 0.025, y + 0.025, z, z + 0.04, "black");
    for (const x of [-0.25, 0.25]) {
      const y = m.body.at("top", x, -1.75);
      if (y !== null) m.bar([[x, y, -1.75], [x, y + 0.5, -1.82]], [0.008, 0.004], "black", 5);
    }
    m.reflectors(0.6, 0.76, 0.42);
    m.exhaust(0.45, 0.27);
  },
  taxi(m) {
    m.strip("front", [[0.5, 0.56], [0.84, 0.59]], 0.018, "led", { both: true });
    m.strip("rear", [[-0.4, 0.6], [0.4, 0.6]], 0.016, "chrome");
    m.reflectors(0.6, 0.76, 0.42);
    m.exhaust(0.45, 0.27);
    m.fin(-0.75);
  },
};

function towBall(m, y) {
  const z = -(m.body.at("rear", 0, y + 0.06) ?? 2.3);
  m.box(-0.05, 0.05, y - 0.03, y + 0.02, z - 0.1, z + 0.1, "black");
  m.bar([[0, y, z - 0.08], [0, y + 0.07, z - 0.08]], 0.014, "steel", 6);
  m.bar([[0, y + 0.06, z - 0.08], [0, y + 0.085, z - 0.08], [0, y + 0.11, z - 0.08]], [0.02, 0.028, 0.016], "chrome", 8);
}

// --- Things carried ------------------------------------------------------------

// Made about the middle of the roof, standing on y = 0: two bars across and
// what's on them.
const bars = (m, half = 0.5, z = 0.45) => {
  for (const s of [-1, 1]) {
    m.box(-half, half, 0.05, 0.08, z * s - 0.025, z * s + 0.025, "black");
    for (const x of [-1, 1]) m.box(half * x - 0.035, half * x + 0.035, -0.06, 0.06, z * s - 0.035, z * s + 0.035, "black");
  }
};
const LOADS = {
  // A roof box.
  box(m) {
    bars(m);
    const q = (z, w, h) => [[-w, 0.09, z], [w, 0.09, z], [w, 0.09 + h * 0.75, z], [w * 0.82, 0.09 + h, z], [-w * 0.82, 0.09 + h, z], [-w, 0.09 + h * 0.75, z]];
    const rings = [q(-0.85, 0.34, 0.2), q(-0.6, 0.38, 0.3), q(0.3, 0.38, 0.3), q(0.8, 0.3, 0.16), q(0.95, 0.22, 0.06)];
    for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < 6; j++) {
      const k = (j + 1) % 6;
      const [a, b, c, d] = [rings[i][j], rings[i][k], rings[i + 1][k], rings[i + 1][j]];
      m.face([a, b, c, d], "grey", [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 0.2, 0]);
    }
    m.face(rings[0], "grey", [0, 0, -1]);
    m.face(rings[4], "grey", [0, 0, 1]);
    for (const s of [-1, 1]) m.box(s * 0.375 - 0.012, s * 0.375 + 0.012, 0.2, 0.225, -0.75, 0.4, "chrome");
  },
  // A Christmas tree tied on, in its net.
  tree(m) {
    bars(m);
    const pts = [[-1.15, 0.03], [-1.0, 0.035], [-0.98, 0.27], [-0.5, 0.25], [0.2, 0.17], [0.8, 0.09], [1.15, 0.015]];
    m.bar(pts.slice(0, 2).map(([z]) => [0, 0.27, z]), 0.05, "trunk", 8);
    const body = pts.slice(2);
    m.bar(body.map(([z, r]) => [0, 0.26 - (0.27 - r) * 0.3, z]), body.map((p) => p[1]), "tree", 10);
    // Tufts sticking out of it.
    for (let i = 0; i < 54; i++) {
      const t = ((i * 37) % 54) / 54;
      const z = -0.95 + t * 1.9;
      const r = 0.27 * (1 - t) + 0.03;
      const a = i * 2.4;
      const c = [Math.cos(a) * r * 0.85, 0.26 - (0.27 - r) * 0.3 + Math.sin(a) * r * 0.85, z];
      const out = [Math.cos(a), Math.sin(a), 0.55];
      const p = out.map((v, k) => c[k] + v * 0.1);
      const w = 0.07;
      const side = [-Math.sin(a) * w, Math.cos(a) * w, 0];
      const l = [c[0] + side[0], c[1] + side[1], c[2] - 0.05];
      const rr = [c[0] - side[0], c[1] - side[1], c[2] - 0.05];
      m.face([l, rr, p], "tree", out);
      m.face([l, rr, p], "tree", out.map((v) => -v));
    }
    for (const z of [-0.45, 0.45]) {
      const r = 0.27 * (1 - (z + 0.95) / 1.9) + 0.055;
      const y = 0.26 - (0.27 - r) * 0.3;
      const pts = Array.from({ length: 11 }, (_, i) => [Math.cos((i / 10) * Math.PI) * r, y + Math.sin((i / 10) * Math.PI) * r, z]);
      m.bar([[0.45, 0.08, z], ...pts, [-0.45, 0.08, z]], 0.011, "hook", 5);
    }
  },
  // Two surfboards.
  surf(m) {
    bars(m);
    for (const [x, part] of [[-0.24, "board1"], [0.24, "board2"]]) {
      const pts = [[-1.05, 0.03], [-0.95, 0.12], [-0.6, 0.2], [0, 0.22], [0.6, 0.18], [1.0, 0.08], [1.15, 0.01]];
      const y = (z) => 0.1 + Math.max(0, z - 0.5) ** 2 * 0.2;
      for (let i = 0; i + 1 < pts.length; i++) {
        const [a, wa] = pts[i];
        const [b, wb] = pts[i + 1];
        const q = (z, w, u) => [x + w, y(z) + u, z];
        m.face([q(a, -wa, 0.045), q(a, wa, 0.045), q(b, wb, 0.045), q(b, -wb, 0.045)], part, [0, 1, 0]);
        m.face([q(a, -wa, 0), q(a, wa, 0), q(b, wb, 0), q(b, -wb, 0)], "white", [0, -1, 0]);
        for (const s of [-1, 1]) m.face([q(a, s * wa, 0), q(b, s * wb, 0), q(b, s * wb, 0.045), q(a, s * wa, 0.045)], "white", [s, 0, 0]);
        m.face([q(a, -0.012, 0.048), q(a, 0.012, 0.048), q(b, 0.012, 0.048), q(b, -0.012, 0.048)], "white", [0, 1, 0]);
      }
      m.face([[x, 0.14, -0.95], [x, 0.14, -0.75], [x, 0.27, -0.98]], "black", [1, 0, 0]);
      m.face([[x, 0.14, -0.95], [x, 0.14, -0.75], [x, 0.27, -0.98]], "black", [-1, 0, 0]);
    }
    for (const z of [-0.45, 0.45]) m.box(-0.48, 0.48, 0.148, 0.158, z - 0.02, z + 0.02, "black");
  },
  // Holiday luggage.
  cases(m) {
    bars(m);
    m.box(-0.44, 0.1, 0.09, 0.33, -0.62, 0.05, "case1", 0.015);
    m.box(0.13, 0.45, 0.09, 0.37, -0.6, 0.0, "case2", 0.015);
    m.box(-0.42, 0.42, 0.09, 0.3, 0.1, 0.55, "case3", 0.015);
    m.box(-0.36, 0.02, 0.33, 0.5, -0.5, -0.08, "case2", 0.02);
    for (const z of [-0.42, 0.32]) m.box(-0.47, 0.47, z > 0 ? 0.302 : 0.375, z > 0 ? 0.312 : 0.385, z - 0.02, z + 0.02, "net");
    for (const z of [-0.5, -0.1]) m.box(-0.445, 0.105, 0.17, 0.2, z - 0.02, z + 0.02, "black");
  },
  // Two bicycles, standing up.
  bikes(m) {
    bars(m);
    for (const [x, part, s] of [[-0.24, "bike", 1], [0.24, "hook", -1]]) {
      const y = 0.38;
      for (const z of [-0.48, 0.48]) {
        const ring = Array.from({ length: 15 }, (_, i) => [x, y + Math.sin((i / 14) * Math.PI * 2) * 0.29, z + Math.cos((i / 14) * Math.PI * 2) * 0.29]);
        m.bar(ring, 0.014, "black", 5, false);
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI;
          m.bar([[x, y + Math.sin(a) * 0.28, z + Math.cos(a) * 0.28], [x, y - Math.sin(a) * 0.28, z - Math.cos(a) * 0.28]], 0.004, "steel", 4, false);
        }
      }
      const P = { back: [x, y, -0.48 * s], crank: [x, y - 0.02, -0.05 * s], seat: [x, y + 0.36, -0.16 * s], head: [x, y + 0.34, 0.34 * s], front: [x, y, 0.48 * s] };
      for (const [a, b] of [["back", "crank"], ["back", "seat"], ["crank", "seat"], ["crank", "head"], ["seat", "head"], ["head", "front"]]) m.bar([P[a], P[b]], 0.017, part, 6);
      m.bar([P.seat, [x, y + 0.44, -0.18 * s]], 0.012, "steel", 5);
      m.box(x - 0.04, x + 0.04, y + 0.43, y + 0.46, -0.28 * s - 0.0, -0.28 * s + 0.2 * Math.abs(s), "black");
      m.bar([P.head, [x, y + 0.46, 0.31 * s]], 0.013, "steel", 5);
      m.bar([[x - 0.17, y + 0.47, 0.3 * s], [x + 0.17, y + 0.47, 0.3 * s]], 0.012, "black", 5);
    }
  },
};

// Which loads each kind may carry in traffic (how often), where on it ([z of
// its middle, y: null for the roof's own height]), and what yours has.
const CARRY = {
  sedan: { share: 0.35, kinds: ["tree", "cases", "surf"], z: -0.3 },
  hatchback: { share: 0.35, kinds: ["tree", "box", "bikes"], z: -0.35 },
  compact: { share: 0.3, kinds: ["tree", "cases"], z: -0.3 },
  wagon: { share: 0.7, kinds: ["box", "tree", "bikes", "surf"], z: -0.55, own: "box" },
  minivan: { share: 0.6, kinds: ["box", "surf", "cases", "bikes"], z: -0.55, own: "surf" },
  suv: { share: 0.5, kinds: ["box", "tree", "bikes"], z: -0.55 },
  offroad: { share: 1, kinds: ["cases"], z: -0.58, own: "cases", up: 0.02 },
  pickup: { share: 0.7, kinds: ["tree", "cases"], z: -1.72, y: 1.02, own: "tree" },
};

export const hasTrims = (id) => !!CARS[id];

// The details for a car made of `meshes`, as one mesh in their space (or in
// the space `inverse` takes world places to). `own`: with what yours carries.
export function makeTrims(scene, id, meshes, material, { inverse = Matrix.Identity(), own = false } = {}) {
  const body = new Body(meshes.filter((m) => !/interior|wheel|caliper/i.test(m.name)), inverse);
  const m = new Maker(body);
  CARS[id](m);
  const c = CARRY[id];
  if (own && c?.own) {
    const load = new Maker();
    LOADS[c.own](load);
    const y = roofAt(body, c);
    const base = m.P.length / 3;
    for (let i = 0; i < load.P.length; i += 3) m.P.push(load.P[i], load.P[i + 1] + y, load.P[i + 2] + c.z);
    m.N.push(...load.N);
    m.U.push(...load.U);
    for (const i of load.I) m.I.push(i + base);
  }
  const mesh = new Mesh("trims", scene);
  m.data().applyToMesh(mesh);
  mesh.material = material;
  mesh.metadata = c ? { carry: { ...c, y: roofAt(body, c) } } : null;
  return mesh;
}

function roofAt(body, c) {
  if (c.y !== undefined) return c.y;
  const ys = [-0.4, 0, 0.4].map((dz) => body.at("top", 0.42, c.z + dz)).filter((y) => y !== null);
  return (ys.length ? Math.max(...ys) : 1.4) + (c.up ?? 0);
}

// What the traffic carries: all of one kind drawn together.
export class TrafficLoads {
  constructor(scene, most) {
    this.scene = scene;
    this.most = most;
    this.pools = new Map();
    this._m = new Matrix();
  }

  // What a car of this kind has on its roof: a load's name, or null.
  pick(carry) {
    return carry && Math.random() < carry.share ? carry.kinds[Math.floor(Math.random() * carry.kinds.length)] : null;
  }

  _pool(name) {
    let p = this.pools.get(name);
    if (p) return p;
    const m = new Maker();
    LOADS[name](m);
    const mesh = new Mesh(`load_${name}`, this.scene);
    m.data().applyToMesh(mesh);
    mesh.material = this.material ??= trimMaterial(this.scene);
    mesh.isPickable = false;
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.receiveShadows = true;
    p = { mesh, matrices: new Float32Array(this.most * 16), count: 0 };
    mesh.thinInstanceSetBuffer("matrix", p.matrices, 16, false);
    mesh.thinInstanceCount = 0;
    this.pools.set(name, p);
    return p;
  }

  begin() {
    for (const p of this.pools.values()) p.count = 0;
  }

  add(name, body, carry) {
    const p = this._pool(name);
    if (p.count >= this.most) return;
    Matrix.TranslationToRef(0, carry.y, carry.z, this._m);
    this._m.multiplyToRef(body, this._m);
    this._m.copyToArray(p.matrices, p.count++ * 16);
  }

  end() {
    for (const p of this.pools.values()) {
      p.mesh.thinInstanceCount = p.count;
      p.mesh.setEnabled(p.count > 0);
      if (p.count) p.mesh.thinInstanceBufferUpdated("matrix");
    }
  }
}
