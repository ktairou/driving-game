import { GeometryBuilder, normalize, cross, sub } from "../geom.js";

// Simple solid shapes for things built in code (airports, planes, landmarks).
// Each is put into a named builder, one per material: `part("white")`. Shapes
// are given in the thing's own space (x, y up, z); `P` and `N` turn a point
// and a direction into the world's.
export class Solids {
  constructor(P = (x, y, z) => [x, y, z], N = (x, y, z) => [x, y, z]) {
    this.P = P;
    this.N = N;
    this.parts = {};
    this.tile = 4; // metres per repeat of a picture
  }

  part(name) {
    return (this.parts[name] ??= new GeometryBuilder());
  }

  quad(name, a, b, c, d, n, uvs = null) {
    const t = this.tile;
    const len = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) / t;
    const [u, v] = [len(a, b), len(b, c)];
    this.part(name).addQuad(this.P(...a), this.P(...b), this.P(...c), this.P(...d), this.N(...(n ?? normalize(cross(sub(b, a), sub(c, a))))), ...(uvs ?? [[0, 0], [u, 0], [u, v], [0, v]]));
  }

  tri(name, a, b, c, out) {
    const g = this.part(name);
    let n = normalize(cross(sub(b, a), sub(c, a)));
    if (out && n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0) n = n.map((v) => -v);
    const w = this.N(...n);
    g.addTriangle(g.addVertex(this.P(...a), w, [0, 0]), g.addVertex(this.P(...b), w, [1, 0]), g.addVertex(this.P(...c), w, [0, 1]), w);
  }

  // A box. `skip` names faces to leave out: "x0 x1 y0 y1 z0 z1".
  box(name, x0, x1, y0, y1, z0, z1, skip = "y0") {
    const q = (face, a, b, c, d, n) => skip.includes(face) || this.quad(name, a, b, c, d, n);
    q("y1", [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0]);
    q("y0", [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0]);
    q("z0", [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1]);
    q("z1", [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]);
    q("x0", [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0]);
    q("x1", [x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], [1, 0, 0]);
  }

  // A round shape: `rings` are [distance along the axis, radius] from one end
  // to the other, about an axis through (x, y, z) along "x", "y" or "z".
  // `from`..`to` (turns) draws part of the way round. `squash` flattens it.
  lathe(name, x, y, z, rings, { axis = "y", sides = 12, from = 0, to = 1, squash = 1, smooth = true } = {}) {
    const g = this.part(name);
    const put = (a, p, q) => (axis === "y" ? [p, a, q * squash] : axis === "x" ? [a, p * squash, q] : [p, q * squash, a]);
    const point = (i, j) => {
      const t = (from + ((to - from) * j) / sides) * Math.PI * 2;
      const [a, r] = rings[i];
      const [px, py, pz] = put(a, Math.cos(t) * r, Math.sin(t) * r);
      return this.P(x + px, y + py, z + pz);
    };
    const normal = (i0, i1, j) => {
      const t = (from + ((to - from) * j) / sides) * Math.PI * 2;
      const da = rings[i1][0] - rings[i0][0];
      const dr = rings[i1][1] - rings[i0][1];
      const l = Math.hypot(da, dr) || 1;
      const s = da < 0 ? -1 : 1;
      return this.N(...put((-dr / l) * s, (Math.abs(da) / l) * Math.cos(t), (Math.abs(da) / l) * Math.sin(t)));
    };
    const last = rings.length - 1;
    for (let i = 0; i < last; i++) {
      for (let j = 0; j < sides; j++) {
        const flat = normal(i, i + 1, j + 0.5);
        const at = (k, m) => (smooth ? normal(Math.max(0, k - 1), Math.min(last, k + 1), m) : normal(i, i + 1, j + 0.5));
        const u = [j / sides, (j + 1) / sides];
        g.addQuad(point(i, j), point(i, j + 1), point(i + 1, j + 1), point(i + 1, j), flat, [u[0], rings[i][0] / this.tile], [u[1], rings[i][0] / this.tile], [u[1], rings[i + 1][0] / this.tile], [u[0], rings[i + 1][0] / this.tile], [at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)]);
      }
    }
  }

  // A flat oval slab, its picture laid straight across it. `drop`: how far its edge goes down.
  disc(name, x, y, z, rx, rz = rx, sides = 32, drop = 0) {
    const g = this.part(name);
    const t = this.tile;
    const up = this.N(0, 1, 0);
    const at = (a, h) => this.P(x + Math.cos(a) * rx, h, z + Math.sin(a) * rz);
    const uv = (a) => [(Math.cos(a) * rx) / t, (Math.sin(a) * rz) / t];
    const mid = g.addVertex(this.P(x, y, z), up, [0, 0]);
    const rim = Array.from({ length: sides + 1 }, (_, i) => (i / sides) * Math.PI * 2);
    const ids = rim.map((a) => g.addVertex(at(a, y), up, uv(a)));
    for (let i = 0; i < sides; i++) {
      g.addTriangle(mid, ids[i], ids[i + 1], up);
      if (drop) this.quad(name, [x + Math.cos(rim[i]) * rx, y - drop, z + Math.sin(rim[i]) * rz], [x + Math.cos(rim[i + 1]) * rx, y - drop, z + Math.sin(rim[i + 1]) * rz], [x + Math.cos(rim[i + 1]) * rx, y, z + Math.sin(rim[i + 1]) * rz], [x + Math.cos(rim[i]) * rx, y, z + Math.sin(rim[i]) * rz], [Math.cos((rim[i] + rim[i + 1]) / 2), 0, Math.sin((rim[i] + rim[i + 1]) / 2)]);
    }
  }

  // An upright post with a flat top.
  post(name, x, z, y0, y1, r0, r1 = r0, sides = 8) {
    this.lathe(name, x, 0, z, r1 > 0.02 ? [[y0, r0], [y1, r1], [y1 + 0.001, 0]] : [[y0, r0], [y1, 0]], { sides, smooth: false });
  }

  ball(name, x, y, z, r, rows = 6, sides = 10) {
    this.lathe(name, x, y, z, Array.from({ length: rows + 1 }, (_, i) => [-Math.cos((i / rows) * Math.PI) * r, Math.sin((i / rows) * Math.PI) * r]), { sides });
  }

  // A bar of `sides` faces from p to q, r0 thick (its radius) at p, r1 at q.
  bar(name, p, q, r0, r1 = r0, sides = 4) {
    const g = this.part(name);
    const d = normalize(sub(q, p));
    const u = normalize(cross(d, Math.abs(d[1]) < 0.95 ? [0, 1, 0] : [1, 0, 0]));
    const v = cross(d, u);
    const len = Math.hypot(...sub(q, p)) / this.tile;
    for (let k = 0; k < sides; k++) {
      const [a, b] = [((k + 0.5) / sides) * Math.PI * 2, ((k + 1.5) / sides) * Math.PI * 2];
      const n = (t) => u.map((c, i) => c * Math.cos(t) + v[i] * Math.sin(t));
      const at = (o, t, r) => this.P(...n(t).map((c, i) => o[i] + c * r));
      const m = this.N(...n((a + b) / 2));
      g.addQuad(at(p, a, r0), at(p, b, r0), at(q, b, r1), at(q, a, r1), m, [0, 0], [0.25, 0], [0.25, len], [0, len], sides > 5 ? [this.N(...n(a)), this.N(...n(b)), this.N(...n(b)), this.N(...n(a))] : null);
    }
  }

  // One mesh for each part that has anything in it: { name: mesh }.
  meshes(prefix, scene, materials) {
    const out = {};
    for (const [name, g] of Object.entries(this.parts)) {
      if (!g.vertexCount) continue;
      const m = g.toMesh(`${prefix}_${name}`, scene);
      m.material = materials[name];
      m.isPickable = false;
      m.receiveShadows = true;
      out[name] = m;
    }
    return out;
  }
}
