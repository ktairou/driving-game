import { GeometryBuilder, normalize, cross, sub } from "../geom.js";
import { surfaceMaterial, plainMaterial, rgb } from "./materials.js";
import { ROAD_SAMPLE_STEP } from "./layout.js";
import { halfWidthAt } from "./motorway.js";

// The bridges over the rivers (rivers.js), each of a kind named in layout.js:
//   stone    stone arches standing in the water, lamps along the top
//   royal    the same with a tall stone pillar at each corner, gold on top
//   pharaoh  sandstone arches, obelisks and painted lotus columns
//   arch     a steel bow over each side that the road hangs from
//   truss    a steel lattice box the road runs through
//   cable    one tall mast in the river with a fan of white cables
//   chain    a pair of stone gateways with chains hung between them
// road.js draws the road, its slab and its side walls (in `wallMaterial`);
// this adds the rest. Sizes are in metres: `s` along the road, `w` across it,
// heights are the world's own.

const TILE = 4;
const BED = -7.5;

const STONES = { britain: [0.52, 0.66, 0.98], france: [0.94, 0.9, 0.8], egypt: [1, 0.86, 0.62], usa: [0.46, 0.56, 0.8] };
const made = new Map();
const once = (key, f) => made.get(key) ?? made.set(key, f()).get(key);
const stoneOf = (scene, island) => once(`stone-${island}`, () => surfaceMaterial(scene, `riverStone_${island}`, "sandstone", { tint: rgb(...STONES[island]) }));
const paintOf = (scene, paint) => once(`paint-${paint}`, () => plainMaterial(scene, `riverPaint_${paint.map((v) => Math.round(v * 99)).join("_")}`, rgb(...paint), { metallic: 0.3, roughness: 0.45 }));
const STONY = new Set(["stone", "royal", "pharaoh", "chain"]);

// What the road's side walls over this bridge are made of (null: as ever).
export function wallMaterial(scene, road, span) {
  return STONY.has(span.kind) ? stoneOf(scene, road.island) : null;
}

export function buildRiverBridge(scene, road, F, span, keep, nearCasters) {
  const n = road.count;
  const step = ROAD_SAMPLE_STEP;
  const S0 = Math.max(0, span.i0 - 6) * step;
  const S1 = Math.min(n - 1, span.i1 + 6) * step;
  const L = S1 - S0;
  const mid = (S0 + S1) / 2;
  const hw = halfWidthAt(road, Math.round(mid / step));
  const W = hw + 0.6; // the side walls' outer face
  const builders = {};
  const G = (name) => (builders[name] ??= new GeometryBuilder());

  // --- Where things are ---
  const spot = (s) => {
    const t = Math.min(n - 1.001, Math.max(0, s / step));
    const i = Math.floor(t);
    const [a, b, u] = [F[i], F[i + 1], t - i];
    const mix = (p, q) => p + (q - p) * u;
    return { x: mix(a.c[0], b.c[0]), y: mix(a.c[1], b.c[1]), z: mix(a.c[2], b.c[2]), rx: mix(a.right[0], b.right[0]), rz: mix(a.right[2], b.right[2]) };
  };
  const at = (s, w, y) => {
    const p = spot(s);
    return [p.x + p.rx * w, y, p.z + p.rz * w];
  };
  const deck = (s) => spot(s).y;
  const across = (s, side) => {
    const p = spot(s);
    return [p.rx * side, 0, p.rz * side];
  };
  const along = (s, dir) => {
    const p = spot(s);
    return [-p.rz * dir, 0, p.rx * dir];
  };

  // --- Shapes ---
  const uv = (a, b) => [a / TILE, b / TILE];
  // Four walls and a top; `taper` draws the top in (metres each side).
  const block = (g, s0, s1, w0, w1, y0, y1, taper = 0) => {
    const c = [[s0, w0], [s1, w0], [s1, w1], [s0, w1]];
    const t = [[s0 + taper, w0 + taper], [s1 - taper, w0 + taper], [s1 - taper, w1 - taper], [s0 + taper, w1 - taper]];
    const m = (s0 + s1) / 2;
    const out = [across(m, -1), along(m, 1), across(m, 1), along(m, -1)];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      const len = Math.hypot(c[j][0] - c[i][0], c[j][1] - c[i][1]);
      g.addQuad(at(...c[i], y0), at(...c[j], y0), at(...t[j], y1), at(...t[i], y1), out[i], uv(0, y0), uv(len, y0), uv(len, y1), uv(0, y1));
    }
    if (s1 - s0 > 2 * taper + 0.01) g.addQuad(...t.map((q) => at(...q, y1)), [0, 1, 0], uv(0, 0), uv(s1 - s0, 0), uv(s1 - s0, w1 - w0), uv(0, w1 - w0));
  };
  // An upright round post, r0 wide at the foot, r1 at the top.
  const post = (g, s, w, y0, y1, r0, r1 = r0, sides = 8) => {
    const [x, , z] = at(s, w, 0);
    for (let i = 0; i < sides; i++) {
      const [a, b] = [(i / sides) * Math.PI * 2, ((i + 1) / sides) * Math.PI * 2];
      const [na, nb] = [[Math.cos(a), 0, Math.sin(a)], [Math.cos(b), 0, Math.sin(b)]];
      const p = (d, r, y) => [x + d[0] * r, y, z + d[2] * r];
      g.addQuad(p(na, r0, y0), p(nb, r0, y0), p(nb, r1, y1), p(na, r1, y1), normalize([na[0] + nb[0], 0, na[2] + nb[2]]), uv(i, y0), uv(i + 1, y0), uv(i + 1, y1), uv(i, y1), [na, nb, nb, na]);
      if (r1 > 0.03) g.addTriangle(g.addVertex([x, y1, z], [0, 1, 0], [0, 0]), g.addVertex(p(na, r1, y1), [0, 1, 0], [0, 0]), g.addVertex(p(nb, r1, y1), [0, 1, 0], [0, 0]), [0, 1, 0]);
    }
  };
  const ball = (g, s, w, y, r) => {
    const [x, , z] = at(s, w, 0);
    const rows = 5;
    const sides = 8;
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < sides; i++) {
        const d = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([u, v]) => {
          const a = (u / sides) * Math.PI * 2;
          const b = (v / rows) * Math.PI - Math.PI / 2;
          return [Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)];
        });
        g.addQuad(...d.map((q) => [x + q[0] * r, y + q[1] * r, z + q[2] * r]), normalize([0, 1, 2].map((k) => d[0][k] + d[1][k] + d[2][k] + d[3][k])), [0, 0], [1, 0], [1, 1], [0, 1], d);
      }
    }
  };
  // A square bar between two points of the world.
  const bar = (g, p, q, w, h = w) => {
    const d = normalize(sub(q, p));
    let s = cross(d, [0, 1, 0]);
    s = Math.hypot(...s) < 1e-3 ? across(mid, 1) : normalize(s);
    const u = normalize(cross(s, d));
    const c = (o, i, j) => [0, 1, 2].map((k) => o[k] + s[k] * i * w * 0.5 + u[k] * j * h * 0.5);
    const len = Math.hypot(...sub(q, p));
    for (const [i0, j0, i1, j1, m] of [[1, -1, 1, 1, s], [-1, -1, -1, 1, s.map((v) => -v)], [-1, 1, 1, 1, u], [-1, -1, 1, -1, u.map((v) => -v)]]) {
      g.addQuad(c(p, i0, j0), c(q, i0, j0), c(q, i1, j1), c(p, i1, j1), m, [0, 0], [len / TILE, 0], [len / TILE, 0.25], [0, 0.25]);
    }
  };

  // --- Parts shared by several kinds ---
  // A lamp on a post: a glowing globe.
  const lamp = (s, w, y, metal = "iron") => {
    post(G(metal), s, w, y, y + 2.6, 0.13, 0.08, 6);
    ball(G("globe"), s, w, y + 2.85, 0.34);
  };
  // Stone arches from end to end: the walls over them, their undersides, and
  // piers with rounded fronts that run up into the side walls.
  const arches = (wide) => {
    const g = G("stone");
    const count = Math.max(1, Math.round(L / wide));
    const size = L / count;
    const PIER = 3;
    const SPRING = 0.7;
    const under = (s) => {
      const u = ((s - S0) % size) - size / 2;
      const r = (size - PIER) / 2;
      if (Math.abs(u) >= r) return SPRING;
      return SPRING + (deck(s) - 1.9 - SPRING) * Math.sqrt(1 - (u / r) ** 2);
    };
    const stops = [];
    for (let k = 0; k < count; k++) {
      const a = S0 + k * size;
      stops.push(a);
      const r = (size - PIER) / 2;
      for (let j = 0; j <= 14; j++) stops.push(a + size / 2 - r * Math.cos((j / 14) * Math.PI));
    }
    stops.push(S1);
    const bottom = (s, i, next) => (i % 16 === 0 || (next && i % 16 === 15) ? SPRING : under(s));
    for (let i = 0; i + 1 < stops.length; i++) {
      const [a, b] = [stops[i], stops[i + 1]];
      if (b - a < 0.01) continue;
      const [ya, yb] = [bottom(a, i), bottom(b, i + 1)];
      for (const side of [-1, 1]) {
        const w = side * (W + 0.05);
        g.addQuad(at(a, w, ya), at(b, w, yb), at(b, w, deck(b) - 0.04), at(a, w, deck(a) - 0.04), across(a, side), uv(a, ya), uv(b, yb), uv(b, deck(b)), uv(a, deck(a)));
        // A ledge at the road's level, all along.
        const e = side * (W + 0.3);
        const [da, db] = [deck(a), deck(b)];
        g.addQuad(at(a, e, da - 0.35), at(b, e, db - 0.35), at(b, e, db - 0.05), at(a, e, da - 0.05), across(a, side), uv(a, 0), uv(b, 0), uv(b, 0.3), uv(a, 0.3));
        g.addQuad(at(a, w, da - 0.05), at(b, w, db - 0.05), at(b, e, db - 0.05), at(a, e, da - 0.05), [0, 1, 0], uv(a, 0), uv(b, 0), uv(b, 0.3), uv(a, 0.3));
      }
      const u = ((a + b) / 2 - S0) % size - size / 2;
      g.addQuad(at(a, -W, ya), at(b, -W, yb), at(b, W, yb), at(a, W, ya), normalize([along(a, 1)[0] * -Math.sign(u) * 0.5, -1, along(a, 1)[2] * -Math.sign(u) * 0.5]), uv(a, 0), uv(b, 0), uv(b, 2 * W), uv(a, 2 * W));
    }
    const piers = [];
    for (let k = 0; k <= count; k++) {
      const s = Math.min(S1 - 0.5, Math.max(S0 + 0.5, S0 + k * size));
      block(g, s - PIER / 2, s + PIER / 2, -W, W, BED, SPRING);
      for (const side of [-1, 1]) {
        post(g, s, side * (W + 0.35), BED, deck(s) + 1.25, 1.75, 1.35, 8);
        post(g, s, side * (W + 0.35), deck(s) + 1.2, deck(s) + 1.5, 1.6, 1.5, 8);
      }
      piers.push(s);
    }
    return piers;
  };
  // A painted beam along the road's edge, hiding the slab's side.
  const girder = (g, w0, w1) => {
    for (let s = S0; s < S1 - 0.1; s += 4) {
      const e = Math.min(S1, s + 4);
      for (const side of [-1, 1]) {
        const [a, b] = side > 0 ? [w0, w1] : [-w1, -w0];
        const o = side * w1;
        const [ya, yb] = [deck(s), deck(e)];
        g.addQuad(at(s, o, ya - 1.5), at(e, o, yb - 1.5), at(e, o, yb + 0.25), at(s, o, ya + 0.25), across(s, side), [s / 4, 0], [e / 4, 0], [e / 4, 1], [s / 4, 1]);
        g.addQuad(at(s, a, ya + 0.25), at(e, a, yb + 0.25), at(e, b, yb + 0.25), at(s, b, ya + 0.25), [0, 1, 0], [0, 0], [1, 0], [1, 1], [0, 1]);
        g.addQuad(at(s, a, ya - 1.5), at(e, a, yb - 1.5), at(e, b, yb - 1.5), at(s, b, ya - 1.5), [0, -1, 0], [0, 0], [1, 0], [1, 1], [0, 1]);
      }
    }
  };
  // Plain piers of three round legs under the road.
  const legs = (list) => {
    for (const s of list) {
      const g = G("concrete");
      for (const w of [-hw * 0.72, 0, hw * 0.72]) post(g, s, w, BED, deck(s) - 2.2, 1.1, 1.1, 10);
      block(g, s - 1.3, s + 1.3, -hw * 0.95, hw * 0.95, deck(s) - 2.5, deck(s) - 1.35);
    }
  };

  // --- The kinds ---
  const kinds = {
    stone() {
      arches(17).forEach((s, i) => i % 2 === 0 && [-1, 1].forEach((side) => lamp(s, side * (W + 0.35), deck(s) + 1.5)));
    },
    royal() {
      arches(24).slice(1, -1).forEach((s) => [-1, 1].forEach((side) => lamp(s, side * (W + 0.35), deck(s) + 1.5, "gold")));
      for (const s of [S0 + 0.5, S1 - 0.5]) {
        for (const side of [-1, 1]) {
          const w = side * (W + 2.4);
          const y = deck(s);
          const g = G("stone");
          block(g, s - 2.4, s + 2.4, w - 2.4, w + 2.4, BED, y + 2);
          block(g, s - 1.8, s + 1.8, w - 1.8, w + 1.8, y + 2, y + 13, 0.15);
          block(g, s - 2.3, s + 2.3, w - 2.3, w + 2.3, y + 13, y + 13.9);
          const o = G("gold");
          // A golden winged figure.
          post(o, s, w, y + 13.9, y + 16.6, 0.8, 0.3);
          ball(o, s, w, y + 17, 0.45);
          for (const d of [-1, 1]) bar(o, at(s, w, y + 15.4), at(s + d * 2.2, w, y + 18.2), 0.16, 1.1);
          for (const d of [-1, 1]) bar(o, at(s - 1.9 * d, w - 1.9, y + 2.6), at(s - 1.9 * d, w + 1.9, y + 2.6), 0.14, 0.5);
        }
      }
    },
    pharaoh() {
      for (const s of arches(19).slice(1, -1)) {
        for (const side of [-1, 1]) {
          const w = side * (W + 0.35);
          const y = deck(s) + 1.5;
          post(G("stone"), s, w, y, y + 4.2, 0.62, 0.5, 10);
          post(G("blue"), s, w, y + 0.5, y + 1.1, 0.66, 0.64, 10);
          post(G("red"), s, w, y + 3.2, y + 3.6, 0.58, 0.58, 10);
          post(G("blue"), s, w, y + 4.2, y + 5.4, 0.5, 1.15, 10);
          post(G("gold"), s, w, y + 5.4, y + 5.65, 1.2, 1.2, 10);
        }
      }
      for (const s of [S0 + 0.5, S1 - 0.5]) {
        for (const side of [-1, 1]) {
          const w = side * (W + 2.2);
          const y = deck(s);
          const g = G("stone");
          block(g, s - 2.1, s + 2.1, w - 2.1, w + 2.1, BED, y + 1.8, 0.1);
          block(g, s - 1.15, s + 1.15, w - 1.15, w + 1.15, y + 1.8, y + 15, 0.4);
          block(G("gold"), s - 0.75, s + 0.75, w - 0.75, w + 0.75, y + 15, y + 16.6, 0.745);
          for (const h of [3.4, 6.4, 9.4]) block(G("blue"), s - 1.16 + h * 0.022, s + 1.16 - h * 0.022, w - 1.16 + h * 0.022, w + 1.16 - h * 0.022, y + h, y + h + 0.35);
        }
      }
    },
    arch() {
      const g = G("paint");
      girder(g, W, W + 1.5);
      legs([S0 + 8, S1 - 8]);
      const [a, b] = [S0 + 6, S1 - 6];
      const rise = Math.min(15, (b - a) * 0.21);
      const N = 18;
      const point = (i, side) => {
        const s = a + ((b - a) * i) / N;
        const u = (2 * i) / N - 1;
        return [s, side * (W + 0.8), deck(s) + 0.2 + rise * (1 - u * u)];
      };
      for (const side of [-1, 1]) {
        for (let i = 0; i < N; i++) bar(g, at(...point(i, side)), at(...point(i + 1, side)), 1.15, 1.35);
        for (let i = 2; i <= N - 2; i++) {
          const p = point(i, side);
          bar(G("cable"), at(p[0], p[1], deck(p[0])), at(...p), 0.16);
        }
      }
      // Struts between the two bows, where they are well above the cars.
      for (let i = 0; i <= N; i++) {
        const [p, q] = [point(i, -1), point(i, 1)];
        if (p[2] - deck(p[0]) < 8 || i % 2) continue;
        bar(g, at(...p), at(...q), 0.6, 0.6);
        if (i + 2 <= N && point(i + 2, 1)[2] - deck(p[0]) >= 8) {
          bar(g, at(...p), at(...point(i + 2, 1)), 0.28);
          bar(g, at(...q), at(...point(i + 2, -1)), 0.28);
        }
      }
    },
    truss() {
      const g = G("paint");
      girder(g, W, W + 1.1);
      legs([S0 + 6, mid, S1 - 6]);
      const [a, b] = [S0 + 3, S1 - 3];
      const N = Math.max(6, Math.round((b - a) / 7.5));
      const H = 8.6;
      const w = W + 0.6;
      const low = (i, side) => {
        const s = a + ((b - a) * i) / N;
        return at(s, side * w, deck(s) + 0.5);
      };
      const top = (i, side) => {
        const s = a + ((b - a) * i) / N;
        return at(s, side * w, deck(s) + H);
      };
      for (const side of [-1, 1]) {
        for (let i = 0; i < N; i++) {
          if (i > 0 && i < N - 1) bar(g, top(i, side), top(i + 1, side), 0.62);
          if (i > 0) bar(g, low(i, side), top(i, side), 0.4);
          // (The end posts slope up; the diagonals lean towards the middle.)
          if (i === 0) bar(g, low(0, side), top(1, side), 0.62);
          else if (i === N - 1) bar(g, top(N - 1, side), low(N, side), 0.62);
          else if (i < N / 2) bar(g, top(i, side), low(i + 1, side), 0.32);
          else bar(g, low(i, side), top(i + 1, side), 0.32);
        }
      }
      for (let i = 1; i < N; i++) {
        bar(g, top(i, -1), top(i, 1), 0.42, 0.6);
        if (i < N - 1) {
          bar(g, top(i, -1), top(i + 1, 1), 0.22);
          bar(g, top(i, 1), top(i + 1, -1), 0.22);
        }
        if (i === 1 || i === N - 1) {
          const drop = (p) => [p[0], p[1] - 1.6, p[2]];
          bar(g, drop(top(i, -1)), drop(top(i, 1)), 0.35);
          for (let j = 0; j < 8; j++) {
            const mix = (t, d) => top(i, -1).map((v, k) => v + (top(i, 1)[k] - v) * t - (k === 1 ? d : 0));
            bar(g, mix(j / 8, j % 2 ? 1.6 : 0), mix((j + 1) / 8, j % 2 ? 0 : 1.6), 0.22);
          }
        }
      }
    },
    cable() {
      const y = deck(mid);
      const g = G("white");
      const TOP = Math.max(38, hw * 2.4);
      const JOIN = TOP * 0.66;
      girder(g, W, W + 0.8);
      block(G("concrete"), mid - 3.5, mid + 3.5, -W - 5, W + 5, BED, 1.2, 0.5);
      for (const side of [-1, 1]) {
        bar(g, at(mid, side * (W + 2.4), 0.5), at(mid, side * (W + 2.4), y + 7), 2.2, 2.8);
        bar(g, at(mid, side * (W + 2.4), y + 6.4), at(mid, side * 0.7, y + JOIN), 2, 2.4);
      }
      bar(g, at(mid, -W - 3, y - 2.1), at(mid, W + 3, y - 2.1), 2.4, 1.4);
      block(g, mid - 1.3, mid + 1.3, -1.6, 1.6, y + JOIN - 1.5, y + TOP, 0.35);
      ball(G("red"), mid, 0, y + TOP + 0.5, 0.5);
      const N = Math.floor((L / 2 - 8) / 5);
      for (let i = 0; i < N; i++) {
        const out = 10 + i * ((L / 2 - 11) / Math.max(1, N - 1));
        const h = y + JOIN + 1 + ((TOP - JOIN - 2) * i) / Math.max(1, N - 1);
        for (const d of [-1, 1]) for (const side of [-1, 1]) bar(G("cable"), at(mid + d * 0.8, side * 0.9, h), at(mid + d * out, side * (W + 0.45), deck(mid + d * out) + 0.2), 0.17);
      }
    },
    chain() {
      const g = G("paint");
      const stone = G("stone");
      girder(g, W, W + 0.9);
      const ends = [S0 + 7, S1 - 7];
      const H = 16;
      for (const s of ends) {
        const y = deck(s);
        for (const side of [-1, 1]) {
          const w = side * (W + 2.6);
          block(stone, s - 2.3, s + 2.3, w - 2, w + 2, BED, y + 1.4);
          block(stone, s - 1.9, s + 1.9, w - 1.7, w + 1.7, y + 1.4, y + H - 1, 0.25);
          block(stone, s - 2.2, s + 2.2, w - 2, w + 2, y + H - 1, y + H);
          block(stone, s - 1.5, s + 1.5, w - 1.3, w + 1.3, y + H, y + H + 2.2, 1.25);
        }
        // The gateway: a beam across, over a shallow arch.
        const N = 10;
        const x = (i) => -W - 1 + ((2 * W + 2) * i) / N;
        const arc = (i) => y + 8.6 + 2.2 * Math.sqrt(Math.max(0, 1 - ((2 * i) / N - 1) ** 2));
        for (let i = 0; i < N; i++) {
          for (const d of [-1, 1]) stone.addQuad(at(s + d * 1.2, x(i), arc(i)), at(s + d * 1.2, x(i + 1), arc(i + 1)), at(s + d * 1.2, x(i + 1), y + 12.6), at(s + d * 1.2, x(i), y + 12.6), along(s, d), uv(x(i), arc(i)), uv(x(i + 1), arc(i + 1)), uv(x(i + 1), y + 12.6), uv(x(i), y + 12.6));
          stone.addQuad(at(s - 1.2, x(i), arc(i)), at(s + 1.2, x(i), arc(i)), at(s + 1.2, x(i + 1), arc(i + 1)), at(s - 1.2, x(i + 1), arc(i + 1)), [0, -1, 0], uv(0, 0), uv(2.4, 0), uv(2.4, 2), uv(0, 2));
          stone.addQuad(at(s - 1.2, x(i), y + 12.6), at(s + 1.2, x(i), y + 12.6), at(s + 1.2, x(i + 1), y + 12.6), at(s - 1.2, x(i + 1), y + 12.6), [0, 1, 0], uv(0, 0), uv(2.4, 0), uv(2.4, 2), uv(0, 2));
        }
      }
      // The chains, sagging from gateway to gateway, with rods down to the road.
      const [a, b] = ends;
      const N = Math.max(8, Math.round((b - a) / 4));
      const link = (i, side) => {
        const s = a + ((b - a) * i) / N;
        const u = (2 * i) / N - 1;
        return at(s, side * (W + 1.6 + 0.4 * u * u), deck(s) + 2.4 + (H - 4.4) * u * u);
      };
      for (const side of [-1, 1]) {
        for (let i = 0; i < N; i++) {
          bar(g, link(i, side), link(i + 1, side), 0.3, 0.55);
          if (i > 0) {
            const p = link(i, side);
            bar(G("cable"), [p[0], deck(a + ((b - a) * i) / N), p[2]], p, 0.15);
          }
        }
        for (const [s, d] of [[a, -1], [b, 1]]) bar(g, at(s, side * (W + 2), deck(s) + H - 2), at(s + d * 17, side * (W + 2), deck(s + d * 17) - 1), 0.3, 0.55);
      }
    },
  };
  kinds[span.kind]();

  // --- Drawn: one mesh for each material ---
  const mats = {
    stone: () => stoneOf(scene, road.island),
    paint: () => paintOf(scene, span.paint ?? [0.5, 0.5, 0.5]),
    white: () => paintOf(scene, [0.86, 0.88, 0.9]),
    cable: () => paintOf(scene, [0.8, 0.82, 0.84]),
    iron: () => paintOf(scene, [0.06, 0.07, 0.07]),
    blue: () => paintOf(scene, [0.05, 0.28, 0.55]),
    red: () => paintOf(scene, [0.7, 0.09, 0.05]),
    gold: () => once("gold", () => plainMaterial(scene, "riverGold", rgb(0.9, 0.66, 0.22), { metallic: 1, roughness: 0.3 })),
    globe: () => once("globe", () => {
      const m = plainMaterial(scene, "riverLampGlobe", rgb(0.95, 0.9, 0.78), { roughness: 0.3 });
      m.emissiveColor = rgb(0.55, 0.46, 0.28);
      return m;
    }),
    concrete: () => once("concrete", () => surfaceMaterial(scene, "riverConcrete", "plaster", { tint: rgb(0.75, 0.75, 0.73) })),
  };
  const meshes = [];
  for (const [name, g] of Object.entries(builders)) {
    if (!g.vertexCount) continue;
    const m = keep(g.toMesh(`riverBridge_${road.id}_${span.i0}_${name}`, scene), mats[name]());
    if (name === "stone" || name === "paint" || name === "white") meshes.push(m);
  }
  const p = spot(mid);
  const R = L / 2 + 25;
  if (meshes.length) nearCasters.push({ meshes, box: [p.x - R, p.z - R, p.x + R, p.z + R] });
}
