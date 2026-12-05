// The street's shapes as plain arrays (positions, normals, uvs, colours,
// indices), the same for every engine. Built in Babylon's left-handed frame
// (x east, y up, z north); a right-handed engine negates z on positions and
// normals, which also turns the triangles the right way round for it.
import { BUILDINGS, MAIN, SIDE, ROAD_HALF, PAVE, KERB, rand } from "./scene-data.js";

// How many metres one copy of each surface picture covers.
export const TILE = { asphalt: 6, pavers: 3, grass: 8, brick: 4, plaster: 4, sandstone: 5 };
const tile = (kind) => TILE[kind] ?? 4;

export class Geo {
  constructor() {
    this.p = [];
    this.n = [];
    this.uv = [];
    this.c = [];
    this.i = [];
  }
  get empty() {
    return this.i.length === 0;
  }
  get vertexCount() {
    return this.p.length / 3;
  }
  // Four corners in any order round the face; wound to face `n`.
  quad(a, b, c, d, n, uvs, shade = [1, 1, 1, 1]) {
    const k = this.p.length / 3;
    for (const [j, v] of [a, b, c, d].entries()) {
      this.p.push(...v);
      this.n.push(...n);
      this.uv.push(...uvs[j]);
      this.c.push(shade[j], shade[j], shade[j], 1);
    }
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    // (Babylon's front faces wind so that this cross product points away from the normal.)
    if (cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] < 0) this.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
    else this.i.push(k, k + 2, k + 1, k, k + 3, k + 2);
  }
  // A flat rectangle at height y.
  flat(x0, z0, x1, z1, y, t) {
    this.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], [0, 1, 0], [[x0 / t, z0 / t], [x1 / t, z0 / t], [x1 / t, z1 / t], [x0 / t, z1 / t]]);
  }
  // A box, with no bottom unless `bottom` (a ceiling seen from below). `ao`
  // darkens the walls near the ground (a cheap stand-in for the shadow a
  // wall casts at its foot).
  box(x0, y0, z0, x1, y1, z1, t, ao = false, bottom = false) {
    if (bottom) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], [[x0 / t, z0 / t], [x1 / t, z0 / t], [x1 / t, z1 / t], [x0 / t, z1 / t]]);
    const lo = ao && y0 < 0.5 ? 0.62 : 1;
    const sh = [lo, lo, 1, 1];
    const u = (v) => v / t;
    this.quad([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], [1, 0, 0], [[u(z0), u(y0)], [u(z1), u(y0)], [u(z1), u(y1)], [u(z0), u(y1)]], sh);
    this.quad([x0, y0, z1], [x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [-1, 0, 0], [[u(-z1), u(y0)], [u(-z0), u(y0)], [u(-z0), u(y1)], [u(-z1), u(y1)]], sh);
    this.quad([x1, y0, z1], [x0, y0, z1], [x0, y1, z1], [x1, y1, z1], [0, 0, 1], [[u(-x1), u(y0)], [u(-x0), u(y0)], [u(-x0), u(y1)], [u(-x1), u(y1)]], sh);
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1], [[u(x0), u(y0)], [u(x1), u(y0)], [u(x1), u(y1)], [u(x0), u(y1)]], sh);
    this.flat(x0, z0, x1, z1, y1, t);
  }
}

// The whole street: ground, roads, pavements, markings and buildings.
// Returns a Map of key -> { kind, geo }. With `merge`, one shape per kind
// (fewest draw calls); without, one per object (as the game draws today).
// `wallKind(building, k)` can repaint walls (the cartoon look). The playable
// previews leave some buildings out (`keep`) and drop the west kerb for a
// drive (`westGap`: [z0, z1]).
export function buildStreet({ merge, wallKind = (b) => b.kind, keep = () => true, westGap = null }) {
  const geos = new Map();
  const geo = (kind, obj = "") => {
    const key = merge ? kind : `${kind}#${obj}`;
    if (!geos.has(key)) geos.set(key, { kind, geo: new Geo() });
    return geos.get(key).geo;
  };
  geo("grass", "ground").flat(-600, -600, 600, 600, -0.03, tile("grass"));
  geo("asphalt", "main").flat(-ROAD_HALF, MAIN.z0, ROAD_HALF, MAIN.z1, 0, tile("asphalt"));
  geo("asphalt", "side").flat(SIDE.x0, SIDE.z - ROAD_HALF, SIDE.x1, SIDE.z + ROAD_HALF, 0, tile("asphalt"));
  const pave = (x0, z0, x1, z1, obj) => geo("pavers", obj).box(x0, -0.05, z0, x1, KERB, z1, tile("pavers"));
  const ZS0 = SIDE.z - ROAD_HALF;
  const ZS1 = SIDE.z + ROAD_HALF;
  if (westGap) {
    pave(-ROAD_HALF - PAVE, MAIN.z0, -ROAD_HALF, westGap[0], "pw");
    pave(-ROAD_HALF - PAVE, westGap[1], -ROAD_HALF, MAIN.z1, "pw2");
    geo("pavers", "pwgap").flat(-ROAD_HALF - PAVE, westGap[0], -ROAD_HALF, westGap[1], 0.02, tile("pavers"));
  } else pave(-ROAD_HALF - PAVE, MAIN.z0, -ROAD_HALF, MAIN.z1, "pw");
  pave(ROAD_HALF, MAIN.z0, ROAD_HALF + PAVE, ZS0, "pe1");
  pave(ROAD_HALF, ZS1, ROAD_HALF + PAVE, MAIN.z1, "pe2");
  pave(ROAD_HALF + PAVE, ZS0 - PAVE, SIDE.x1, ZS0, "ps1");
  pave(ROAD_HALF + PAVE, ZS1, SIDE.x1, ZS1 + PAVE, "ps2");
  // Road markings: dashed centre lines, a give-way line at the side road.
  const paint = geo("paint", "lines");
  for (let z = MAIN.z0 + 2; z < MAIN.z1; z += 9) if (z + 3 < ZS0 - 1 || z > ZS1 + 1) paint.flat(-0.07, z, 0.07, z + 3, 0.012, 4);
  for (let x = SIDE.x0 + 4; x < SIDE.x1; x += 9) paint.flat(x, SIDE.z - 0.07, x + 3, SIDE.z + 0.07, 0.012, 4);
  for (let z = ZS0 + 0.2; z < SIDE.z - 0.2; z += 0.9) paint.flat(SIDE.x0 + 0.4, z, SIDE.x0 + 0.7, z + 0.5, 0.012, 4);
  // Buildings: walls, a roof slab, and windows on every side.
  BUILDINGS.forEach((b, k) => {
    if (!keep(b)) return;
    const x0 = b.x - b.w / 2;
    const x1 = b.x + b.w / 2;
    const z0 = b.z - b.d / 2;
    const z1 = b.z + b.d / 2;
    geo(wallKind(b, k), k).box(x0, -0.05, z0, x1, b.h, z1, tile(b.kind), true);
    geo("roof", k).box(x0 - 0.25, b.h, z0 - 0.25, x1 + 0.25, b.h + 0.45, z1 + 0.25, 4);
    const win = geo("window", k);
    const o = 0.06;
    for (let y = 1.4; y + 2 < b.h; y += 3.3) {
      const hh = y < 2 ? 2.2 : 1.7; // shop windows on the ground floor
      for (let s = 2; s + 1.5 < b.d - 1; s += 3.2) {
        win.box(x0 - o, y, z0 + s, x0, y + hh, z0 + s + 1.5, 4);
        win.box(x1, y, z0 + s, x1 + o, y + hh, z0 + s + 1.5, 4);
      }
      for (let s = 2; s + 1.5 < b.w - 1; s += 3.2) {
        win.box(x0 + s, y, z0 - o, x0 + s + 1.5, y + hh, z0, 4);
        win.box(x0 + s, y, z1, x0 + s + 1.5, y + hh, z1 + o, 4);
      }
    }
  });
  for (const [key, g] of geos) if (g.geo.empty) geos.delete(key);
  return geos;
}

// A tree's leaf cards (alpha-tested pictures round the crown, like the
// game's trees in world/nature.js), in the tree's own frame. Double-sided.
export function treeCards(kind) {
  const r = rand(kind === "fir" ? 5 : 3);
  const g = new Geo();
  const norm = (v) => {
    const l = Math.hypot(...v) || 1;
    return v.map((x) => x / l);
  };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const add = (base, dir, side, len, wid, uv) => {
    const tip = base.map((v, i) => v + dir[i] * len);
    const hw = side.map((v) => (v * wid) / 2);
    const p = [base.map((v, i) => v - hw[i]), base.map((v, i) => v + hw[i]), tip.map((v, i) => v + hw[i]), tip.map((v, i) => v - hw[i])];
    const up = cross(dir, side);
    g.quad(p[0], p[1], p[2], p[3], up[1] < 0 ? up.map((v) => -v) : up, uv);
  };
  const unit = () => {
    const z = r() * 2 - 1;
    const a = r() * Math.PI * 2;
    const s = Math.sqrt(1 - z * z);
    return [s * Math.cos(a), z, s * Math.sin(a)];
  };
  if (kind === "broad") {
    const uv = [[0.16, 0.53], [0.16, 0.98], [0.99, 0.98], [0.99, 0.53]];
    for (const cl of [{ c: [0, 5.6, 0], rr: [3.4, 2.4, 3.4], n: 46 }, { c: [1.6, 4.4, 0.8], rr: [2.2, 1.8, 2.2], n: 18 }, { c: [-1.4, 4.6, -1.2], rr: [2.2, 1.8, 2.2], n: 18 }, { c: [0.2, 7.2, -0.4], rr: [2.2, 1.6, 2.2], n: 16 }]) {
      for (let i = 0; i < cl.n; i++) {
        const d = unit();
        const f = 0.15 + r() * 0.6;
        const base = cl.c.map((v, j) => v + d[j] * cl.rr[j] * f);
        const dir = norm([d[0] + r() * 0.7 - 0.35, d[1] + r() * 0.5 - 0.15, d[2] + r() * 0.7 - 0.35]);
        const side = norm(cross(dir, unit()));
        const len = 2.2 + r() * 1.3;
        add(base, dir, side, len, len * 0.6, uv);
      }
    }
  } else {
    const uv = [[0.66, 0.61], [0.94, 0.61], [0.94, 0.96], [0.66, 0.96]];
    for (let y = 1.8; y < 10.9; y += 0.52) {
      const t = (y - 1.8) / 9.7;
      const len = (1 - t) * 3.3 + 0.5;
      const o = r() * Math.PI;
      for (let k = 0; k < 9; k++) {
        const a = o + (k / 9) * Math.PI * 2;
        const dir = norm([Math.cos(a), -0.25, Math.sin(a)]);
        add([Math.cos(a) * 0.1, y, Math.sin(a) * 0.1], dir, norm(cross(dir, [0, 1, 0])), len, Math.max(0.9, len * 0.7), uv);
      }
    }
  }
  return g;
}
// The trunk under the cards: [height, bottom radius, top radius].
export const TRUNK = { broad: [5.5, 0.25, 0.125], fir: [10, 0.25, 0.125] };
// Where a tree stands (on the pavement if it's a street tree) and how it's turned.
export const treeSpot = (t) => ({ x: t.x, y: Math.abs(t.x) < 8 ? KERB : 0, z: t.z, yaw: t.x * 7.1, s: t.s });
