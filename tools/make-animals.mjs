// Makes the zoo's animals (src/world/zooLife.js): node tools/make-animals.mjs
//
// Each is a set of rounded limbs melted together into one smooth skin (a
// distance field, turned into triangles by surface nets), with a colour, how
// much of its kind's markings (stripes, patches...) it has, and which limb it
// moves with, at every corner. Written to public/assets/animals.bin:
//   4 bytes: the header's length; the header (JSON); then for each kind its
//   corners, 16 bytes each (x, y, z as int16 / scale; normal int8 x 3; colour
//   uint8 x 3, square-rooted; markings uint8; limb uint8; how much int8), and
//   its triangles (uint16).
import { writeFileSync } from "node:fs";

const B = 0, F = 1, H = 2, HEAD = 3; // limbs: body, front legs, hind legs, head

class Animal {
  constructor(cell, pivots, k) {
    Object.assign(this, { cell: cell * 1.22, pivots, k, prims: [], eyes: [] }); // (bigger cells: fewer triangles)
  }

  // A rounded limb from a to b. `o`: { sq: squash per axis, k: how far it
  // melts in, col, pat: markings 0..1, one: not mirrored }.
  p(limb, a, b, ra, rb, col, o = {}) {
    const sides = a[0] === 0 && b[0] === 0 ? [1] : o.one ? [1] : [1, -1];
    for (const s of sides) this.prims.push({ limb, a: [a[0] * s, a[1], a[2]], b: [b[0] * s, b[1], b[2]], ra, rb, col, side: s, sq: o.sq ?? [1, 1, 1], k: o.k ?? this.k, pat: o.pat ?? 1 });
    return this;
  }

  ball(limb, c, r, col, o) {
    return this.p(limb, c, c, r, r, col, o);
  }

  eye(c, r, col = [0.012, 0.01, 0.01]) {
    for (const s of [1, -1]) this.eyes.push({ c: [c[0] * s, c[1], c[2]], r, col });
    return this;
  }

  // Four legs: at x, z, from the hip down (knee bent by `bend`), radii r.
  legs(front, back, r, col, { foot = col, pat = 1, toe = 0.06, footR = r[2] * 1.12, footPat = 0 } = {}) {
    for (const [limb, l] of [[F, front], [H, back]]) {
      const [x, z, hip, bend] = l;
      const knee = [x, hip * 0.5, z + bend];
      const low = [x, footR * 0.9, z + (limb === F ? 0 : bend * -0.3)];
      this.p(limb, [x, hip, z], knee, r[0], r[1], col, { pat });
      this.p(limb, knee, low, r[1], r[2], col, { pat });
      this.p(limb, low, [x, footR * 0.75, low[2] + toe], footR, footR * 0.8, foot, { pat: footPat, k: this.k * 0.4 });
    }
    return this;
  }
}

const dist = (q, p) => {
  const [sx, sy, sz] = q.sq;
  const ax = q.a[0], ay = q.a[1], az = q.a[2];
  const px = (p[0] - ax) / sx, py = (p[1] - ay) / sy, pz = (p[2] - az) / sz;
  const bx = (q.b[0] - ax) / sx, by = (q.b[1] - ay) / sy, bz = (q.b[2] - az) / sz;
  const l2 = bx * bx + by * by + bz * bz;
  const t = l2 ? Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / l2)) : 0;
  return (Math.hypot(px - bx * t, py - by * t, pz - bz * t) - (q.ra + (q.rb - q.ra) * t)) * Math.min(sx, sy, sz);
};
const field = (an, p) => {
  let d = 1e9;
  for (const q of an.prims) {
    const e = dist(q, p);
    const h = Math.max(q.k - Math.abs(d - e), 0) / q.k;
    d = Math.min(d, e) - (d > 1e8 ? 0 : h * h * q.k * 0.25);
  }
  return d;
};

function mesh(an) {
  const c = an.cell;
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const q of an.prims) for (const e of [[q.a, q.ra], [q.b, q.rb]]) for (let i = 0; i < 3; i++) {
    lo[i] = Math.min(lo[i], e[0][i] - e[1] * q.sq[i] - c * 2);
    hi[i] = Math.max(hi[i], e[0][i] + e[1] * q.sq[i] + c * 2);
  }
  // (Even about the middle, so both sides match.)
  hi[0] = Math.max(hi[0], -lo[0]);
  const nx = Math.ceil(hi[0] / c) * 2 + 1;
  lo[0] = -((nx - 1) / 2) * c;
  const ny = Math.ceil((hi[1] - lo[1]) / c) + 1, nz = Math.ceil((hi[2] - lo[2]) / c) + 1;
  const at = (i, j, k) => i + nx * (j + ny * k);
  const P = (i, j, k) => [lo[0] + i * c, lo[1] + j * c, lo[2] + k * c];
  const v = new Float32Array(nx * ny * nz);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) v[at(i, j, k)] = field(an, P(i, j, k));
  const id = new Int32Array(v.length).fill(-1);
  const verts = [];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let n = 0;
    const s = [0, 0, 0];
    const corner = (q) => [i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2)];
    for (let q = 0; q < 8; q++) for (const bit of [1, 2, 4]) {
      if (q & bit) continue;
      const A = corner(q), D = corner(q | bit);
      const a = v[at(...A)], b = v[at(...D)];
      if (a < 0 === b < 0) continue;
      const t = a / (a - b);
      for (let x = 0; x < 3; x++) s[x] += A[x] + (D[x] - A[x]) * t;
      n++;
    }
    if (!n) continue;
    id[at(i, j, k)] = verts.length;
    let p = [lo[0] + (s[0] / n) * c, lo[1] + (s[1] / n) * c, lo[2] + (s[2] / n) * c];
    // (Pulled onto the true surface.)
    for (let it = 0; it < 2; it++) {
      const g = grad(an, p);
      const d = field(an, p);
      p = p.map((x, q) => x - g[q] * Math.max(-c * 0.5, Math.min(c * 0.5, d)));
    }
    verts.push(p);
  }
  const tris = [];
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = v[at(i, j, k)] < 0;
    for (const [di, dj, dk] of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) {
      const b = v[at(i + di, j + dj, k + dk)] < 0;
      if (a === b) continue;
      const q = di ? [[i, j - 1, k - 1], [i, j, k - 1], [i, j, k], [i, j - 1, k]] : dj ? [[i - 1, j, k - 1], [i - 1, j, k], [i, j, k], [i, j, k - 1]] : [[i - 1, j - 1, k], [i, j - 1, k], [i, j, k], [i - 1, j, k]];
      const f = q.map((r) => id[at(...r)]);
      if (f.some((x) => x < 0)) continue;
      tris.push(...(a ? [f[0], f[1], f[2], f[0], f[2], f[3]] : [f[0], f[2], f[1], f[0], f[3], f[2]]));
    }
  }
  return { verts, tris };
}

const grad = (an, p) => {
  const e = an.cell * 0.2;
  const g = [0, 1, 2].map((i) => {
    const a = [...p], b = [...p];
    a[i] += e;
    b[i] -= e;
    return field(an, a) - field(an, b);
  });
  const l = Math.hypot(...g) || 1;
  return g.map((x) => x / l);
};

// Colour, markings and limb at a point: those of what's nearest, blended.
function dress(an, p, n) {
  const soft = an.cell * 0.55;
  const ds = an.prims.map((q) => dist(q, p));
  const near = Math.min(...ds);
  let w = 0;
  const col = [0, 0, 0];
  let pat = 0;
  const limbs = [0, 0, 0, 0];
  let side = 0;
  ds.forEach((d, i) => {
    const q = an.prims[i];
    const k = Math.exp(-(d - near) / soft);
    const c = typeof q.col === "function" ? q.col(p, n) : q.col;
    w += k;
    for (let x = 0; x < 3; x++) col[x] += c[x] * k;
    pat += q.pat * k;
    const m = Math.exp(-(d - near) / (an.k * 0.7));
    limbs[q.limb] += m;
    if (q.limb === F || q.limb === H) side += m * q.side;
  });
  const all = limbs.reduce((a, b) => a + b, 0);
  let limb = 0, much = 0;
  if (limbs[HEAD] / all > 0.02) [limb, much] = [3, limbs[HEAD] / all];
  for (const l of [F, H]) {
    const share = limbs[l] / all;
    if (share <= 0.02 || share < much) continue;
    const hip = an.pivots[l][0];
    const down = Math.max(0, Math.min(1, (hip * 1.04 - p[1]) / (hip * 0.45)));
    [limb, much] = [l, share * down * down * (3 - 2 * down) * Math.sign(side || p[0]) * (l === F ? 1 : -1)];
  }
  return { col: col.map((x) => x / w), pat: pat / w, limb, much };
}

// --- The animals (metres; facing +z) -----------------------------------------

const GREY = [0.15, 0.138, 0.13], BLACK = [0.018, 0.017, 0.018], WHITE = [0.8, 0.78, 0.73], HOOF = [0.05, 0.042, 0.036];
const made = {
  elephant() {
    const a = new Animal(0.1, [0, [1.75, 0.72], [1.75, -0.85], [2.4, 1.0]], 0.35);
    a.p(B, [0, 2.1, -0.75], [0, 2.15, 0.6], 0.86, 0.84, GREY).p(B, [0, 1.75, -0.5], [0, 1.78, 0.5], 0.8, 0.76, GREY);
    a.legs([0.47, 0.72, 1.7, 0.06], [0.47, -0.9, 1.7, 0.1], [0.4, 0.29, 0.27], GREY, { foot: [0.15, 0.14, 0.13], toe: 0.08, footR: 0.31, footPat: 1 });
    a.p(HEAD, [0, 2.35, 0.9], [0, 2.55, 1.35], 0.62, 0.55, GREY).p(HEAD, [0, 2.8, 1.45], [0, 2.55, 1.75], 0.5, 0.42, GREY);
    a.p(HEAD, [0, 2.45, 1.95], [0, 1.65, 2.3], 0.28, 0.19, GREY, { k: 0.25 }).p(HEAD, [0, 1.65, 2.3], [0, 0.85, 2.25], 0.19, 0.135, GREY, { k: 0.1 }).p(HEAD, [0, 0.85, 2.25], [0, 0.45, 2.5], 0.135, 0.11, GREY, { k: 0.1 });
    a.ball(HEAD, [0.82, 2.5, 1.2], 0.72, [0.24, 0.2, 0.19], { sq: [0.16, 1, 0.85], k: 0.12 });
    a.p(HEAD, [0.27, 2.1, 1.95], [0.36, 1.72, 2.6], 0.085, 0.06, [0.75, 0.7, 0.55], { k: 0.04, pat: 0 });
    a.p(B, [0, 2.35, -1.55], [0, 1.3, -1.78], 0.07, 0.055, GREY, { k: 0.15 }).ball(B, [0, 1.2, -1.8], 0.09, BLACK, { k: 0.04 });
    return a.eye([0.43, 2.72, 1.78], 0.05);
  },
  giraffe() {
    const C = [0.62, 0.48, 0.28], L = [0.66, 0.55, 0.38];
    const a = new Animal(0.085, [0, [2.35, 0.45], [2.25, -0.75], [3.1, 0.65]], 0.28);
    a.p(B, [0, 2.6, -0.6], [0, 2.85, 0.45], 0.47, 0.53, C).p(B, [0, 2.4, -0.4], [0, 2.5, 0.3], 0.42, 0.45, C);
    a.legs([0.24, 0.48, 2.25, 0.03], [0.24, -0.8, 2.2, -0.1], [0.25, 0.12, 0.085], C, { foot: HOOF, toe: 0.05, footR: 0.115, pat: 0.75 });
    a.p(HEAD, [0, 3.0, 0.65], [0, 4.65, 1.35], 0.36, 0.17, C).p(HEAD, [0, 4.82, 1.42], [0, 4.6, 1.98], 0.185, 0.115, L, { k: 0.12, pat: 0.3 });
    a.p(HEAD, [0, 3.4, 0.62], [0, 4.85, 1.26], 0.1, 0.08, [0.2, 0.09, 0.035], { sq: [0.45, 1, 1], k: 0.06, pat: 0 });
    a.p(HEAD, [0.085, 4.95, 1.4], [0.1, 5.2, 1.35], 0.05, 0.055, [0.12, 0.07, 0.04], { k: 0.05, pat: 0 });
    a.p(HEAD, [0.16, 4.88, 1.35], [0.36, 4.95, 1.3], 0.06, 0.06, L, { k: 0.06, pat: 0 });
    a.p(B, [0, 2.8, -1.05], [0, 1.9, -1.2], 0.06, 0.05, C, { k: 0.1 }).ball(B, [0, 1.75, -1.2], 0.085, BLACK, { k: 0.04, pat: 0, sq: [1, 2, 1] });
    return a.eye([0.165, 4.82, 1.55], 0.04);
  },
  lion() {
    const T = [0.5, 0.31, 0.12], M = [0.17, 0.068, 0.022], PALE = [0.62, 0.47, 0.28];
    const a = new Animal(0.045, [0, [0.82, 0.38], [0.82, -0.62], [1.05, 0.5]], 0.14);
    cat(a, T, PALE);
    a.ball(HEAD, [0, 1.17, 0.74], 0.35, M, { sq: [0.92, 1.02, 0.55], pat: 0.2, k: 0.08 }).p(HEAD, [0, 1.05, 0.55], [0, 0.74, 0.58], 0.26, 0.13, M, { k: 0.1 });
    a.ball(B, [0, 0.5, -1.5], 0.075, M, { k: 0.03, sq: [1, 1, 1.6] });
    return a;
  },
  tiger() {
    const T = (p) => ((p[1] < 0.74 && Math.abs(p[0]) < 0.13) || p[1] < 0.16 ? [0.72, 0.62, 0.48] : [0.62, 0.22, 0.035]);
    const a = new Animal(0.045, [0, [0.82, 0.38], [0.82, -0.62], [1.05, 0.5]], 0.14);
    cat(a, T, [0.74, 0.68, 0.58], [0.6, 0.23, 0.045]);
    a.ball(HEAD, [0.14, 1.12, 0.96], 0.12, [0.72, 0.64, 0.52], { k: 0.08 });
    return a;
  },
  zebra() {
    const a = new Animal(0.045, [0, [1.0, 0.4], [1.0, -0.52], [1.3, 0.5]], 0.15);
    a.p(B, [0, 1.16, -0.48], [0, 1.16, 0.4], 0.33, 0.32, WHITE).p(B, [0, 1.04, -0.3], [0, 1.04, 0.25], 0.31, 0.3, WHITE);
    a.legs([0.15, 0.42, 0.98, 0.02], [0.16, -0.56, 1.0, -0.07], [0.16, 0.072, 0.05], WHITE, { foot: HOOF, toe: 0.03, footR: 0.068 });
    a.p(HEAD, [0, 1.28, 0.5], [0, 1.72, 0.88], 0.25, 0.15, WHITE).p(HEAD, [0, 1.78, 0.93], [0, 1.5, 1.32], 0.145, 0.09, WHITE, { k: 0.08 }).ball(HEAD, [0, 1.46, 1.37], 0.092, BLACK, { k: 0.04, pat: 0 });
    a.p(HEAD, [0, 1.5, 0.45], [0, 2.0, 0.84], 0.12, 0.1, BLACK, { sq: [0.38, 1, 1], k: 0.04, pat: 0.6 });
    a.p(HEAD, [0.085, 1.88, 0.86], [0.12, 2.06, 0.84], 0.05, 0.035, WHITE, { k: 0.04, pat: 0.4 });
    a.p(B, [0, 1.25, -0.78], [0, 0.62, -0.92], 0.05, 0.055, BLACK, { k: 0.08, pat: 0.3 });
    return a.eye([0.118, 1.74, 1.04], 0.026);
  },
  rhino() {
    const G = [0.125, 0.115, 0.105];
    const a = new Animal(0.075, [0, [1.0, 0.62], [1.0, -0.75], [1.2, 0.75]], 0.25);
    a.p(B, [0, 1.15, -0.65], [0, 1.22, 0.55], 0.62, 0.6, G).p(B, [0, 0.98, -0.5], [0, 1.0, 0.4], 0.58, 0.55, G);
    a.legs([0.34, 0.62, 0.95, 0.03], [0.34, -0.78, 0.95, 0.05], [0.28, 0.21, 0.18], G, { foot: [0.12, 0.11, 0.1], toe: 0.06, footR: 0.2, footPat: 1 });
    a.p(HEAD, [0, 1.25, 0.85], [0, 1.1, 1.25], 0.46, 0.35, G).p(HEAD, [0, 1.12, 1.3], [0, 0.82, 1.85], 0.31, 0.21, G, { k: 0.15 });
    a.p(HEAD, [0, 1.02, 1.9], [0, 1.5, 2.12], 0.13, 0.05, [0.34, 0.29, 0.22], { k: 0.08, pat: 0 }).p(HEAD, [0, 1.22, 1.6], [0, 1.45, 1.66], 0.1, 0.05, [0.34, 0.29, 0.22], { k: 0.06, pat: 0 });
    a.p(HEAD, [0.2, 1.42, 1.15], [0.27, 1.62, 1.12], 0.085, 0.07, G, { k: 0.06 });
    a.p(B, [0, 1.3, -1.22], [0, 0.75, -1.32], 0.05, 0.05, G, { k: 0.1 });
    return a.eye([0.245, 1.12, 1.52], 0.035);
  },
  hippo() {
    const G = (p) => (p[1] < 0.55 ? [0.25, 0.12, 0.11] : [0.1, 0.066, 0.07]);
    const a = new Animal(0.075, [0, [0.65, 0.55], [0.65, -0.7], [1.0, 0.7]], 0.25);
    a.p(B, [0, 0.95, -0.7], [0, 0.95, 0.5], 0.66, 0.6, G);
    a.legs([0.34, 0.55, 0.65, 0.0], [0.34, -0.75, 0.65, 0.0], [0.26, 0.2, 0.17], G, { foot: [0.2, 0.14, 0.14], toe: 0.06, footR: 0.19, footPat: 1 });
    a.p(HEAD, [0, 1.02, 0.8], [0, 1.05, 1.2], 0.46, 0.36, G).p(HEAD, [0, 1.0, 1.25], [0, 0.86, 1.65], 0.3, 0.3, G, { sq: [1.25, 1, 1], k: 0.15 });
    a.ball(HEAD, [0.17, 1.1, 1.84], 0.085, [0.27, 0.18, 0.18], { k: 0.06 });
    a.p(HEAD, [0.24, 1.38, 1.02], [0.3, 1.5, 1.0], 0.075, 0.065, [0.4, 0.22, 0.2], { k: 0.05 }).ball(HEAD, [0.23, 1.3, 1.22], 0.09, G, { k: 0.06 });
    return a.eye([0.275, 1.33, 1.27], 0.04);
  },
  bear() {
    return bear([0.15, 0.072, 0.03], [0.15, 0.072, 0.03], [0.3, 0.17, 0.08], [0.1, 0.05, 0.022]);
  },
  panda() {
    const a = bear((p) => (p[2] > 0.22 && p[2] < 0.62 && p[1] > 0.5 ? BLACK : WHITE), BLACK, WHITE, BLACK);
    a.ball(HEAD, [0.12, 1.145, 1.155], 0.1, BLACK, { k: 0.03, sq: [0.9, 1.15, 0.75] });
    return a;
  },
  camel() {
    const T = [0.47, 0.3, 0.145], D = [0.27, 0.155, 0.065];
    const a = new Animal(0.065, [0, [1.4, 0.45], [1.4, -0.62], [1.5, 0.6]], 0.2);
    a.p(B, [0, 1.55, -0.55], [0, 1.58, 0.45], 0.4, 0.43, T).p(B, [0, 1.95, -0.1], [0, 2.15, -0.08], 0.34, 0.2, D, { k: 0.3 });
    a.legs([0.2, 0.48, 1.38, 0.03], [0.2, -0.68, 1.4, -0.08], [0.2, 0.1, 0.075], T, { foot: D, toe: 0.07, footR: 0.12 });
    a.p(HEAD, [0, 1.6, 0.65], [0, 1.42, 1.12], 0.3, 0.2, T).p(HEAD, [0, 1.42, 1.12], [0, 2.12, 1.5], 0.2, 0.135, T, { k: 0.15 }).p(HEAD, [0, 2.22, 1.5], [0, 2.08, 1.95], 0.145, 0.1, T, { k: 0.08 });
    a.p(HEAD, [0.1, 2.32, 1.43], [0.16, 2.43, 1.4], 0.05, 0.045, D, { k: 0.05 }).ball(HEAD, [0, 1.95, 1.48], 0.1, D, { k: 0.08 });
    a.p(B, [0, 1.6, -0.95], [0, 1.0, -1.05], 0.05, 0.055, D, { k: 0.1 });
    return a.eye([0.125, 2.22, 1.64], 0.032);
  },
  crocodile() {
    const G = (p) => (p[1] < 0.2 ? [0.42, 0.4, 0.22] : [0.085, 0.12, 0.04]);
    const a = new Animal(0.05, [0, [0.3, 0.5], [0.3, -0.55], [0.3, 0.7]], 0.1);
    a.p(B, [0, 0.3, -0.6], [0, 0.31, 0.5], 0.27, 0.25, G, { sq: [1.15, 0.75, 1] });
    a.p(B, [0, 0.28, -0.75], [0, 0.18, -1.6], 0.22, 0.11, G, { sq: [1, 0.85, 1] }).p(B, [0, 0.18, -1.6], [0.0, 0.1, -2.4], 0.11, 0.045, G);
    for (let z = -2.1; z < 0.6; z += 0.17) a.ball(B, [z < -0.9 ? 0 : 0.1, z < -0.9 ? 0.3 + (z + 0.9) * 0.1 : 0.49, z], 0.05, [0.06, 0.085, 0.03], { k: 0.03 });
    for (const [l, z] of [[F, 0.42], [H, -0.55]]) a.p(l, [0.25, 0.28, z], [0.42, 0.2, z - 0.05], 0.1, 0.075, G).p(l, [0.42, 0.2, z - 0.05], [0.45, 0.05, z + 0.08], 0.07, 0.055, G, { k: 0.05 });
    a.p(HEAD, [0, 0.32, 0.65], [0, 0.32, 0.95], 0.21, 0.18, G, { sq: [1, 0.8, 1] }).p(HEAD, [0, 0.28, 1.0], [0, 0.22, 1.75], 0.14, 0.085, G, { sq: [1.15, 0.8, 1], k: 0.08 });
    a.ball(HEAD, [0.1, 0.46, 0.95], 0.06, G, { k: 0.04 }).ball(HEAD, [0, 0.28, 1.76], 0.065, G, { k: 0.04 });
    return a.eye([0.125, 0.485, 0.98], 0.03, [0.5, 0.38, 0.02]);
  },
  kangaroo() {
    const T = [0.42, 0.235, 0.12], P = [0.58, 0.45, 0.32];
    const a = new Animal(0.04, [0, [1.1, 0.2], [0.6, 0], [1.2, 0.2]], 0.12);
    a.p(B, [0, 0.72, -0.12], [0, 1.12, 0.14], 0.25, 0.165, T).ball(B, [0, 0.72, 0.08], 0.19, P, { k: 0.06 });
    a.p(H, [0.15, 0.68, -0.06], [0.19, 0.42, 0.16], 0.19, 0.11, T).p(H, [0.19, 0.42, 0.16], [0.18, 0.12, -0.16], 0.085, 0.05, T, { k: 0.06 }).p(H, [0.18, 0.06, -0.18], [0.19, 0.045, 0.3], 0.055, 0.045, [0.2, 0.11, 0.06], { k: 0.04 });
    a.p(B, [0.14, 1.08, 0.2], [0.17, 0.85, 0.36], 0.055, 0.04, T, { k: 0.05 }).p(B, [0.17, 0.85, 0.36], [0.13, 0.8, 0.5], 0.04, 0.035, [0.2, 0.11, 0.06], { k: 0.04 });
    a.p(HEAD, [0, 1.18, 0.16], [0, 1.4, 0.26], 0.13, 0.095, T).p(HEAD, [0, 1.46, 0.3], [0, 1.4, 0.52], 0.105, 0.06, T, { k: 0.05 }).ball(HEAD, [0, 1.41, 0.565], 0.042, BLACK, { k: 0.02 });
    a.p(HEAD, [0.055, 1.54, 0.25], [0.1, 1.76, 0.22], 0.045, 0.04, T, { k: 0.03, sq: [1, 1, 0.7] });
    a.p(B, [0, 0.6, -0.3], [0, 0.16, -0.75], 0.15, 0.085, T).p(B, [0, 0.16, -0.75], [0, 0.07, -1.3], 0.085, 0.045, T, { k: 0.06 });
    return a.eye([0.088, 1.48, 0.37], 0.022);
  },
  penguin() {
    const coat = (p) => (p[2] > 0.035 + Math.abs(p[0]) * 0.55 && p[1] > 0.1 && p[1] < 0.74 ? (p[1] > 0.66 ? [0.82, 0.6, 0.16] : WHITE) : [0.02, 0.022, 0.028]);
    const a = new Animal(0.032, [0, [0.2, 0.02], [0.2, 0.02], [0.72, 0]], 0.1);
    a.p(B, [0, 0.27, 0], [0, 0.6, 0.0], 0.2, 0.145, coat, { sq: [1, 1, 0.95] }).p(HEAD, [0, 0.72, 0.01], [0, 0.88, 0.03], 0.11, 0.105, [0.02, 0.022, 0.028], { k: 0.08 });
    a.p(HEAD, [0, 0.885, 0.12], [0, 0.865, 0.24], 0.034, 0.024, [0.55, 0.2, 0.04], { k: 0.025 }).ball(HEAD, [0.085, 0.82, 0.04], 0.045, [0.85, 0.5, 0.06], { k: 0.03 });
    a.p(B, [0.175, 0.62, 0], [0.265, 0.3, -0.03], 0.055, 0.04, [0.02, 0.022, 0.028], { sq: [0.6, 1, 1], k: 0.03 });
    a.p(F, [0.08, 0.1, 0.05], [0.09, 0.035, 0.15], 0.045, 0.04, [0.06, 0.05, 0.05], { k: 0.04 }).p(B, [0, 0.14, -0.15], [0, 0.05, -0.24], 0.06, 0.035, [0.02, 0.022, 0.028], { k: 0.05 });
    return a.eye([0.082, 0.905, 0.085], 0.015, [0.3, 0.12, 0.02]);
  },
  flamingo() {
    const P = [0.86, 0.27, 0.28], D = [0.78, 0.1, 0.12];
    const a = new Animal(0.03, [0, [0.85, 0], [0.85, 0], [1.0, 0.12]], 0.09);
    a.p(B, [0, 0.98, -0.12], [0, 1.0, 0.06], 0.16, 0.15, P, { sq: [0.9, 0.95, 1.1] }).p(B, [0, 0.98, -0.22], [0, 0.9, -0.42], 0.11, 0.05, D);
    a.ball(B, [0.12, 1.0, -0.1], 0.15, D, { sq: [0.35, 0.75, 1.3], k: 0.04 });
    for (const l of [F]) a.p(l, [0.065, 0.88, -0.03], [0.065, 0.45, -0.07], 0.045, 0.024, D, { k: 0.05 }).p(l, [0.065, 0.45, -0.07], [0.065, 0.04, 0.0], 0.026, 0.022, D, { k: 0.02 }).p(l, [0.065, 0.025, 0.0], [0.065, 0.02, 0.1], 0.026, 0.03, D, { k: 0.02, sq: [1.5, 0.7, 1] });
    a.p(HEAD, [0, 1.05, 0.15], [0, 1.2, 0.3], 0.075, 0.043, P).p(HEAD, [0, 1.2, 0.3], [0, 1.42, 0.2], 0.043, 0.035, P, { k: 0.03 }).p(HEAD, [0, 1.42, 0.2], [0, 1.56, 0.27], 0.035, 0.04, P, { k: 0.03 });
    a.ball(HEAD, [0, 1.565, 0.31], 0.058, P, { k: 0.03 }).p(HEAD, [0, 1.55, 0.37], [0, 1.48, 0.44], 0.032, 0.026, [0.8, 0.66, 0.55], { k: 0.02 }).p(HEAD, [0, 1.47, 0.445], [0, 1.43, 0.44], 0.026, 0.02, BLACK, { k: 0.01 });
    return a.eye([0.048, 1.58, 0.335], 0.012, [0.7, 0.5, 0.05]);
  },
  ostrich() {
    const N = [0.46, 0.3, 0.25], K = [0.025, 0.022, 0.022];
    const a = new Animal(0.05, [0, [1.2, 0], [1.2, 0], [1.5, 0.3]], 0.14);
    a.p(B, [0, 1.4, -0.28], [0, 1.45, 0.18], 0.36, 0.33, K).p(B, [0, 1.45, -0.5], [0, 1.6, -0.8], 0.2, 0.15, WHITE).ball(B, [0.32, 1.4, -0.12], 0.3, K, { sq: [0.4, 0.8, 1.25], k: 0.06 }).ball(B, [0.36, 1.3, -0.45], 0.12, WHITE, { k: 0.05, sq: [0.5, 0.8, 1.3] });
    a.p(F, [0.15, 1.25, -0.02], [0.14, 0.72, 0.08], 0.15, 0.065, N).p(F, [0.14, 0.72, 0.08], [0.14, 0.08, -0.05], 0.06, 0.045, N, { k: 0.04 }).p(F, [0.14, 0.05, -0.05], [0.14, 0.045, 0.16], 0.06, 0.05, N, { k: 0.04 });
    a.p(HEAD, [0, 1.55, 0.38], [0, 1.85, 0.58], 0.13, 0.065, N).p(HEAD, [0, 1.85, 0.58], [0, 2.45, 0.55], 0.065, 0.055, N, { k: 0.05 }).ball(HEAD, [0, 2.5, 0.6], 0.095, N, { k: 0.04, sq: [0.9, 0.85, 1.15] }).p(HEAD, [0, 2.48, 0.69], [0, 2.455, 0.83], 0.05, 0.035, [0.6, 0.42, 0.2], { k: 0.02, sq: [1.2, 0.7, 1] });
    return a.eye([0.08, 2.53, 0.65], 0.026);
  },
  tortoise() {
    const S = [0.2, 0.135, 0.055], K = [0.19, 0.17, 0.12];
    const a = new Animal(0.042, [0, [0.36, 0.38], [0.36, -0.38], [0.4, 0.4]], 0.07);
    a.ball(B, [0, 0.4, 0], 0.5, S, { sq: [0.95, 0.72, 1.25], k: 0.05 }).ball(B, [0, 0.3, 0], 0.48, [0.36, 0.28, 0.14], { sq: [0.98, 0.35, 1.25], k: 0.05, pat: 0 });
    for (const [l, z, d] of [[F, 0.4, 0.06], [H, -0.42, 0]]) a.p(l, [0.3, 0.3, z], [0.4, 0.09, z + d], 0.13, 0.105, K, { pat: 0 });
    a.p(HEAD, [0, 0.36, 0.5], [0, 0.47, 0.76], 0.1, 0.075, K, { pat: 0 }).p(HEAD, [0, 0.5, 0.8], [0, 0.48, 0.89], 0.088, 0.07, K, { pat: 0, k: 0.04 });
    a.p(B, [0, 0.25, -0.58], [0, 0.18, -0.72], 0.05, 0.03, K, { pat: 0 });
    return a.eye([0.075, 0.53, 0.86], 0.02);
  },
};

function cat(a, T, PALE, face = T) {
  a.p(B, [0, 0.93, -0.58], [0, 0.97, 0.4], 0.25, 0.28, T).p(B, [0, 0.83, -0.35], [0, 0.84, 0.35], 0.21, 0.25, T);
  a.legs([0.16, 0.38, 0.85, 0.02], [0.16, -0.64, 0.88, -0.06], [0.155, 0.085, 0.07], T, { toe: 0.07, footR: 0.088, footPat: 0.4 });
  a.p(HEAD, [0, 1.04, 0.5], [0, 1.18, 0.78], 0.24, 0.2, face).ball(HEAD, [0, 1.22, 0.93], 0.2, face, { k: 0.08, sq: [1, 0.95, 1] });
  a.p(HEAD, [0, 1.15, 1.05], [0, 1.12, 1.15], 0.12, 0.1, PALE, { k: 0.06, pat: 0.1 }).ball(HEAD, [0, 1.19, 1.235], 0.042, [0.16, 0.05, 0.045], { k: 0.015, pat: 0 });
  a.ball(HEAD, [0.135, 1.4, 0.9], 0.07, face, { k: 0.04, sq: [1, 1, 0.6], pat: 0.3 });
  a.p(B, [0, 1.0, -0.8], [0, 0.6, -1.12], 0.05, 0.04, T, { k: 0.08 }).p(B, [0, 0.6, -1.12], [0, 0.5, -1.5], 0.04, 0.036, T, { k: 0.04 });
  a.eye([0.092, 1.27, 1.1], 0.026, [0.3, 0.16, 0.01]);
}

function bear(coat, limb, muzzle, ear) {
  const a = new Animal(0.052, [0, [0.75, 0.4], [0.75, -0.5], [1.0, 0.45]], 0.16);
  a.p(B, [0, 0.85, -0.42], [0, 0.93, 0.38], 0.44, 0.42, coat).p(B, [0, 0.75, -0.3], [0, 0.78, 0.3], 0.4, 0.38, coat);
  a.legs([0.25, 0.42, 0.78, 0.03], [0.25, -0.52, 0.76, 0.02], [0.21, 0.155, 0.13], limb, { toe: 0.09, footR: 0.145, footPat: 1 });
  const head = typeof coat === "function" ? WHITE : coat;
  a.p(HEAD, [0, 1.0, 0.55], [0, 1.08, 0.82], 0.33, 0.27, head).ball(HEAD, [0, 1.12, 0.97], 0.255, head, { k: 0.1 });
  a.p(HEAD, [0, 1.04, 1.12], [0, 1.01, 1.28], 0.135, 0.1, muzzle, { k: 0.07 }).ball(HEAD, [0, 1.07, 1.37], 0.045, BLACK, { k: 0.015 });
  a.ball(HEAD, [0.19, 1.35, 0.92], 0.09, ear, { k: 0.04, sq: [1, 1, 0.65] }).ball(B, [0, 0.9, -0.84], 0.1, head, { k: 0.06 });
  return a.eye([0.105, 1.155, 1.2], 0.026);
}

// --- Out to the file -----------------------------------------------------------

const header = [];
const blocks = [];
let total = 0;
for (const [id, make] of Object.entries(made)) {
  const an = make();
  const { verts, tris } = mesh(an);
  const out = verts.map((p) => {
    const n = grad(an, p);
    return { p, n, ...dress(an, p, n) };
  });
  // Eyes: small balls of their own.
  for (const e of an.eyes) {
    const first = out.length;
    const [A, U] = [8, 5];
    for (let j = 0; j <= U; j++) for (let i = 0; i < A; i++) {
      const [t, f] = [(j / U) * Math.PI, (i / A) * Math.PI * 2];
      const n = [Math.sin(t) * Math.cos(f), Math.cos(t), Math.sin(t) * Math.sin(f)];
      const { limb, much } = dress(an, e.c, n);
      out.push({ p: n.map((x, q) => e.c[q] + x * e.r), n, col: e.col, pat: 0, limb, much });
    }
    for (let j = 0; j < U; j++) for (let i = 0; i < A; i++) {
      const [a, b] = [first + j * A + i, first + j * A + ((i + 1) % A)];
      tris.push(a, b + A, a + A, a, b, b + A);
    }
  }
  if (out.length > 65535) throw new Error(id);
  // (Wound to match: Babylon's front faces are clockwise from outside, left-handed.)
  let wrong = 0;
  for (let i = 0; i < tris.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((q) => out[tris[i + q]]);
    const u = a.p.map((x, q) => x - b.p[q]), w = c.p.map((x, q) => x - b.p[q]);
    const f = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const m = [0, 1, 2].map((q) => a.n[q] + b.n[q] + c.n[q]);
    if (f[0] * m[0] + f[1] * m[1] + f[2] * m[2] < 0) {
      [tris[i + 1], tris[i + 2]] = [tris[i + 2], tris[i + 1]];
      wrong++;
    }
  }
  const big = Math.max(...out.flatMap((v) => v.p.map(Math.abs)));
  const scale = 32000 / big;
  const v = Buffer.alloc(out.length * 16);
  const i8 = (x) => Math.max(-127, Math.min(127, Math.round(x * 127)));
  const u8 = (x) => Math.max(0, Math.min(255, Math.round(x * 255)));
  out.forEach((o, i) => {
    const b = i * 16;
    for (let q = 0; q < 3; q++) {
      v.writeInt16LE(Math.round(o.p[q] * scale), b + q * 2);
      v.writeInt8(i8(o.n[q]), b + 6 + q);
      v.writeUInt8(u8(Math.sqrt(Math.max(0, o.col[q]))), b + 9 + q);
    }
    v.writeUInt8(u8(o.pat), b + 12);
    v.writeUInt8(o.limb, b + 13);
    v.writeInt8(i8(o.much), b + 14);
  });
  const t = Buffer.from(new Uint16Array(tris).buffer);
  const pad = Buffer.alloc((4 - (t.length % 4)) % 4);
  header.push({ id, scale, vertices: out.length, indices: tris.length, pivots: an.pivots.slice(1), high: Math.max(...out.map((o) => o.p[1])), long: Math.max(...out.map((o) => Math.abs(o.p[2]))) });
  blocks.push(v, t, pad);
  total += tris.length / 3;
  console.log(id.padEnd(10), out.length, "corners", tris.length / 3, "triangles");
}
let head = JSON.stringify(header);
while ((head.length + 4) % 4) head += " ";
const len = Buffer.alloc(4);
len.writeUInt32LE(head.length);
const file = Buffer.concat([len, Buffer.from(head), ...blocks]);
writeFileSync("public/assets/animals.bin", file);
console.log(Math.round(file.length / 1024), "KB,", total, "triangles");
