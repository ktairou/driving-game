import { Matrix, Quaternion, Vector3 } from "@babylonjs/core";
import { GeometryBuilder } from "../geom.js";
import { createNoise2D, mulberry32 } from "../noise.js";
import { cropOf, farmable, fieldAt } from "./farmland.js";
import { CELLS, cropMaterial, farmPicture, hedgeLeaves, hedgeMaterial, strawMaterial, uvOf, view } from "./farmPictures.js";
import { ROAD_HALF_WIDTH } from "./layout.js";
import { plainMaterial, rgb } from "./materials.js";
import { inTown } from "./road.js";

// What stands in the fields that the ground is painted with (farmland.js):
// wheat, rapeseed and corn, hedges between the fields with trees and gates in
// them, round bales where the hay has been cut, long grass and wild flowers in
// the meadows. (The tractors and the animals are in farmLife.js.)

const PITCH = 3; // metres between the clumps of a crop, in rows
const SECTOR = 170; // clumps are grouped in squares this big...
const ROAD_GAP = ROAD_HALF_WIDTH + 6; // nothing is nearer the middle of a road
const GRID = 6; // metres between the points the hedges are looked for at
const RING = 3; // metres between a hedge's rings
const GATE = 7; // the width of the way through at a gate
const HEIGHT = { wheat: 0.95, rape: 1.25, corn: 2.25, meadow: 0.75 };

// (The land as it is drawn. These are never on a road.)
const groundAt = (world, island, x, z) => world.surface.terrain(island, x, z);

// Somewhere a field's things can stand: its field (or only field `own`), or null.
function openField(world, island, x, z, gap = ROAD_GAP, own = null) {
  const f = fieldAt(island, x, z);
  if (!f || f.farm < 0.55 || (own && (f.ix !== own.ix || f.iz !== own.iz))) return null;
  if (world.getRoadDistance(x, z) < gap || !world.isClear(x, z) || world.deckHeight(x, z) !== null || inTown(x, z, 10)) return null;
  return farmable(world, x, z, f) > 0.5 ? f : null;
}

// --- Planning ------------------------------------------------------------------

// The hedges: where the field at one point of a grid isn't the field at the
// next, the border crosses between them. The crossings are joined into lines,
// one for each pair of fields.
function planHedges(world, island) {
  const { minX, minZ, def } = island;
  const n = Math.floor((2 * def.half) / GRID);
  const row = (j) => Array.from({ length: n + 1 }, (_, i) => openField(world, island, minX + i * GRID, minZ + j * GRID, ROAD_GAP + 1));
  const name = (f) => `${f.ix}_${f.iz}`;
  const pairs = new Map(); // "a|b" -> [[p, q], ...]
  const crossing = (ax, az, bx, bz, fa) => {
    const id = name(fa);
    for (let k = 0; k < 6; k++) {
      const [mx, mz] = [(ax + bx) / 2, (az + bz) / 2];
      const f = fieldAt(island, mx, mz);
      if (f && name(f) === id) [ax, az] = [mx, mz];
      else [bx, bz] = [mx, mz];
    }
    return [(ax + bx) / 2, (az + bz) / 2];
  };
  let below = row(0);
  for (let j = 0; j < n; j++) {
    const above = row(j + 1);
    for (let i = 0; i < n; i++) {
      const c = [below[i], below[i + 1], above[i + 1], above[i]];
      if (c.some((f) => !f)) continue;
      const at = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([a, b]) => [minX + a * GRID, minZ + b * GRID]);
      const cuts = [];
      for (let k = 0; k < 4; k++) {
        const q = (k + 1) % 4;
        if (name(c[k]) === name(c[q])) continue;
        // (From the lower corner to the higher, so two squares that share an edge agree.)
        const [a, b] = k === 2 || k === 3 ? [q, k] : [k, q];
        cuts.push({ p: crossing(...at[a], ...at[b], c[a]), pair: [name(c[k]), name(c[q])].sort().join("|") });
      }
      const add = (pair, p, q) => (pairs.has(pair) ? pairs.get(pair).push([p, q]) : pairs.set(pair, [[p, q]]));
      if (cuts.length === 2) add(cuts[0].pair, cuts[0].p, cuts[1].p);
      else if (cuts.length > 2) {
        const mid = [0, 1].map((a) => cuts.reduce((s, t) => s + t.p[a], 0) / cuts.length);
        for (const t of cuts) add(t.pair, t.p, mid);
      }
    }
    below = above;
  }
  // Each pair's pieces joined end to end.
  const lines = [];
  const key = ([x, z]) => `${Math.round(x * 20)}_${Math.round(z * 20)}`;
  for (const pieces of pairs.values()) {
    const ends = new Map();
    pieces.forEach((s, i) => s.forEach((p) => (ends.has(key(p)) ? ends.get(key(p)).push(i) : ends.set(key(p), [i]))));
    const used = new Set();
    // (From a loose end if there is one.)
    const order = pieces.map((_, i) => i).sort((a, b) => Math.min(...pieces[a].map((p) => ends.get(key(p)).length)) - Math.min(...pieces[b].map((p) => ends.get(key(p)).length)));
    for (const first of order) {
      if (used.has(first)) continue;
      used.add(first);
      const [a, b] = pieces[first];
      const line = ends.get(key(a)).length <= ends.get(key(b)).length ? [a, b] : [b, a];
      for (;;) {
        const tip = line[line.length - 1];
        const next = ends.get(key(tip)).find((i) => !used.has(i));
        if (next === undefined) break;
        used.add(next);
        const [p, q] = pieces[next];
        line.push(key(p) === key(tip) ? q : p);
      }
      if (line.length > 3) lines.push(line);
    }
  }
  return lines;
}

// A line's points again, smoothed, `step` metres apart.
function evenly(line, step) {
  let pts = line;
  for (let pass = 0; pass < 2; pass++) pts = pts.map((p, i) => (i === 0 || i === pts.length - 1 ? p : [(pts[i - 1][0] + 2 * p[0] + pts[i + 1][0]) / 4, (pts[i - 1][1] + 2 * p[1] + pts[i + 1][1]) / 4]));
  const out = [pts[0]];
  let left = step;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [a, b] = [pts[i], pts[i + 1]];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let at = left;
    for (; at <= d; at += step) out.push([a[0] + ((b[0] - a[0]) * at) / d, a[1] + ((b[1] - a[1]) * at) / d]);
    left = at - d;
  }
  return out;
}

// Before the trees are planted: { hedges: [runs of { x, z, tx, tz, y }], gates, trees }.
export function planFields(world) {
  const rand = mulberry32(8080);
  const hedges = [];
  const gates = [];
  const trees = [];
  for (const island of world.islands.filter((i) => i.mask)) {
    for (const line of planHedges(world, island)) {
      const pts = evenly(line, RING);
      const n = pts.length;
      if (n < 5) continue;
      const rings = pts.map(([x, z], i) => {
        const [a, b] = [pts[Math.max(0, i - 1)], pts[Math.min(n - 1, i + 1)]];
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        return { x, z, tx: (b[0] - a[0]) / l, tz: (b[1] - a[1]) / l, y: groundAt(world, island, x, z) };
      });
      // A way through every 70 m or so, the middle one with a gate.
      const open = new Set();
      const ways = Math.max(1, Math.round((n * RING) / 70));
      for (let k = 0; k < ways; k++) {
        const i = Math.round(((k + 0.5) / ways) * (n - 1) + (rand() - 0.5) * 3);
        if (i < 1 || i > n - 2) continue;
        open.add(i);
        if (k === Math.floor(ways / 2)) gates.push({ ...rings[i], swing: 0.5 + rand() * 0.9, side: rand() < 0.5 ? 1 : -1 });
      }
      let run = [];
      const end = () => {
        if (run.length > 1) hedges.push(run);
        run = [];
      };
      rings.forEach((r, i) => {
        if (open.has(i)) {
          // (Cut back to the gate's posts.)
          const before = run[run.length - 1];
          const cut = (from, sign) => ({ ...from, x: r.x + r.tx * sign * (GATE / 2), z: r.z + r.tz * sign * (GATE / 2) });
          if (before && Math.hypot(before.x - r.x, before.z - r.z) <= GATE / 2) run.pop();
          if (run.length) run.push(cut(r, -1));
          end();
          run.push(cut(r, 1));
          return;
        }
        if (run.length === 1 && Math.hypot(run[0].x - r.x, run[0].z - r.z) < 1) return;
        run.push(r);
        if (!open.has(i + 1) && !open.has(i - 1) && rand() < 0.035) trees.push({ x: r.x + (rand() - 0.5), z: r.z + (rand() - 0.5), y: r.y });
      });
      end();
    }
  }
  return { hedges, gates, trees };
}

// --- Shapes ---------------------------------------------------------------------

// An upright card from (x0, z0) to (x1, z1), lit like the ground.
function upright(g, cell, x0, z0, x1, z1, h, flip = false, y = 0) {
  const l = Math.hypot(x1 - x0, z1 - z0);
  const face = [-(z1 - z0) / l, 0, (x1 - x0) / l];
  const up = [face[0] * 0.25, 0.97, face[2] * 0.25];
  const [a, b] = flip ? [1, 0] : [0, 1];
  g.addQuad([x0, y, z0], [x1, y, z1], [x1, y + h, z1], [x0, y + h, z0], face, uvOf(cell, a, 0.995), uvOf(cell, b, 0.995), uvOf(cell, b, 0.005), uvOf(cell, a, 0.005), [up, up, up, up]);
}

// One square of a standing crop: rows one way, a few across, and its top.
function cropShape(kind) {
  const g = new GeometryBuilder();
  const half = PITCH / 2 + 0.04;
  const h = HEIGHT[kind];
  const cell = CELLS[kind];
  for (let k = 0; k < 3; k++) upright(g, cell, -half, k - 1, half, k - 1 + (k - 1) * 0.06, h, k === 1);
  for (const x of [-0.95, 0.1, 1.1]) upright(g, cell, x, -half, x, half, h * 0.97, x > 0);
  const top = CELLS[`${kind}Top`];
  if (top) {
    const y = h * 0.8;
    g.addQuad([-half, y, -half], [half, y, -half], [half, y, half], [-half, y, half], [0, 1, 0], uvOf(top, 0.01, 0.01), uvOf(top, 0.99, 0.01), uvOf(top, 0.99, 0.99), uvOf(top, 0.01, 0.99));
  }
  return g;
}

function meadowShape(rand) {
  const g = new GeometryBuilder();
  for (let k = 0; k < 5; k++) {
    const a = rand() * Math.PI;
    const [cx, cz] = [(rand() - 0.5) * 2.6, (rand() - 0.5) * 2.6];
    const w = 0.75 + rand() * 0.35;
    const [dx, dz] = [Math.cos(a) * w, Math.sin(a) * w];
    const h = HEIGHT.meadow * (0.75 + rand() * 0.5);
    upright(g, CELLS.meadow, cx - dx, cz - dz, cx + dx, cz + dz, h);
    upright(g, CELLS.meadow, cx + dz, cz - dx, cx - dz, cz + dx, h * 0.9);
  }
  return g;
}

function baleShape() {
  const g = new GeometryBuilder();
  const [r, half, n] = [0.82, 0.68, 18];
  const at = (a) => [Math.cos(a) * r, Math.sin(a) * r + r - 0.06];
  for (let k = 0; k < n; k++) {
    const [a, b] = [(k / n) * Math.PI * 2, ((k + 1) / n) * Math.PI * 2];
    const [[x0, y0], [x1, y1]] = [at(a), at(b)];
    const [na, nb] = [[Math.cos(a), Math.sin(a), 0], [Math.cos(b), Math.sin(b), 0]];
    const v = (k % 6) / 6;
    g.addQuad([x0, y0, -half], [x1, y1, -half], [x1, y1, half], [x0, y0, half], [Math.cos((a + b) / 2), Math.sin((a + b) / 2), 0], uvOf(CELLS.straw, 0.02, v), uvOf(CELLS.straw, 0.02, v + 0.16), uvOf(CELLS.straw, 0.98, v + 0.16), uvOf(CELLS.straw, 0.98, v), [na, nb, nb, na]);
    for (const s of [-1, 1]) {
      const uv = (c) => uvOf(CELLS.baleEnd, 0.5 + Math.cos(c) * 0.48, 0.5 + Math.sin(c) * 0.48);
      const i = [g.addVertex([0, r - 0.06, half * s], [0, 0, s], uvOf(CELLS.baleEnd, 0.5, 0.5)), g.addVertex([x0, y0, half * s], [0, 0, s], uv(a)), g.addVertex([x1, y1, half * s], [0, 0, s], uv(b))];
      g.addTriangle(...i, [0, 0, s]);
    }
  }
  return g;
}

// A hedge: a lumpy bank of leaves along its line, and cards of twigs standing
// out of its top and sides so its outline isn't smooth.
function hedgeShapes(hedges) {
  const lump = createNoise2D(515);
  const rand = mulberry32(909);
  const inside = new Map();
  const leaves = new Map();
  const part = (map, r) => {
    const k = `${Math.floor(r.x / 420)}_${Math.floor(r.z / 420)}`;
    if (!map.has(k)) map.set(k, new GeometryBuilder());
    return map.get(k);
  };
  // Round it: [how far out, how high, the way it faces (out, up)], as shares.
  const PROFILE = [[1, -0.12, 1, 0], [1.12, 0.45, 1, 0.2], [0.85, 0.9, 0.7, 0.8], [0, 1.02, 0, 1], [-0.85, 0.9, -0.7, 0.8], [-1.12, 0.45, -1, 0.2], [-1, -0.12, -1, 0]];
  for (const run of hedges) {
    const ring = (r, end) => {
      const h = (1.5 + lump(r.x / 9, r.z / 9) * 0.28) * (r.tall ?? 1) * end;
      const w = (0.62 + lump(r.x / 5 + 40, r.z / 5) * 0.14) * (0.6 + 0.4 * end);
      const [nx, nz] = [r.tz, -r.tx];
      return { h, w, pts: PROFILE.map(([o, u]) => [r.x + nx * o * w, r.y + u * h, r.z + nz * o * w]), ns: PROFILE.map(([, , o, u]) => { const l = Math.hypot(o, u); return [(nx * o) / l, u / l, (nz * o) / l]; }) };
    };
    let along = 0;
    let last = null;
    run.forEach((r, i) => {
      const end = i === 0 || i === run.length - 1 ? 0.72 : 1;
      const now = ring(r, end);
      if (last) {
        const g = part(inside, r);
        const d = Math.hypot(r.x - last.r.x, r.z - last.r.z);
        const [u0, u1] = [along / 1.9, (along + d) / 1.9];
        along += d;
        for (let k = 0; k + 1 < PROFILE.length; k++) {
          const mid = [0, 1, 2].map((a) => last.ns[k][a] + last.ns[k + 1][a]);
          const [v0, v1] = [k * 0.45, (k + 1) * 0.45];
          g.addQuad(last.pts[k], now.pts[k], now.pts[k + 1], last.pts[k + 1], mid, [u0, v0], [u1, v0], [u1, v1], [u0, v1], [last.ns[k], now.ns[k], now.ns[k + 1], last.ns[k + 1]]);
        }
        const l = part(leaves, r);
        for (const side of [-0.45, 0.45]) {
          const j = () => side + (rand() - 0.5) * 0.3;
          const [a, b] = [j(), j()];
          const y = (last.r.y + r.y) / 2 + 0.55;
          upright(l, CELLS.hedge, last.r.x + r.tz * a, last.r.z - r.tx * a, r.x + r.tz * b, r.z - r.tx * b, now.h * (0.78 + rand() * 0.22), rand() < 0.5, y);
        }
      }
      // (Its ends closed.)
      if (i === 0 || i === run.length - 1) {
        const g = part(inside, r);
        const s = i === 0 ? -1 : 1;
        const n = [r.tx * s, 0, r.tz * s];
        const c = g.addVertex([r.x, r.y + now.h * 0.4, r.z], n, [0.5, 0.5]);
        const ids = now.pts.map((p, k) => g.addVertex(p, n, [(k % 4) * 0.3, p[1] - r.y]));
        for (let k = 0; k < ids.length; k++) g.addTriangle(c, ids[k], ids[(k + 1) % ids.length], n);
      }
      last = { ...now, r };
    });
  }
  return { inside, leaves };
}

// A wooden gate on its posts, half open.
function gateShape(g, at) {
  const { x, z, tx, tz, y } = at;
  const box = (cx, cy, cz, ux, uz, hu, hy, hv) => {
    const [vx, vz] = [uz, -ux];
    const p = (a, b, c) => [cx + ux * a * hu + vx * c * hv, cy + b * hy, cz + uz * a * hu + vz * c * hv];
    const uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
    for (const s of [-1, 1]) {
      g.addQuad(p(-1, -1, s), p(1, -1, s), p(1, 1, s), p(-1, 1, s), [vx * s, 0, vz * s], ...uv);
      g.addQuad(p(s, -1, -1), p(s, -1, 1), p(s, 1, 1), p(s, 1, -1), [ux * s, 0, uz * s], ...uv);
    }
    g.addQuad(p(-1, 1, -1), p(1, 1, -1), p(1, 1, 1), p(-1, 1, 1), [0, 1, 0], ...uv);
  };
  const half = GATE / 2 - 0.35;
  for (const s of [-1, 1]) box(x + tx * half * s, y + 0.65, z + tz * half * s, tx, tz, 0.1, 0.75, 0.1);
  // Swung into the field from its post.
  const [c, s] = [Math.cos(at.swing), Math.sin(at.swing) * at.side];
  const [ux, uz] = [tx * c - tz * s, tz * c + tx * s];
  const long = 1.75;
  const [gx, gz] = [x - tx * half + ux * (long + 0.12), z - tz * half + uz * (long + 0.12)];
  for (let k = 0; k < 5; k++) box(gx, y + 0.3 + k * 0.21, gz, ux, uz, long, 0.045, 0.025);
  for (const e of [-1, 0, 1]) box(gx + ux * long * 0.97 * e, y + 0.72, gz + uz * long * 0.97 * e, ux, uz, 0.05, 0.5, 0.04);
  return [[x - tx * half, z - tz * half], [x + tx * half, z + tz * half], [gx, gz, ux, uz, long]];
}

// --- Putting them in ---------------------------------------------------------------

// Copies of a shape, grouped by square, each group hidden once it is `far` off.
function copies(template, items, far, meshes, sector = SECTOR) {
  const groups = new Map();
  for (const it of items) {
    const k = `${Math.floor(it.x / sector)}_${Math.floor(it.z / sector)}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(it);
  }
  for (const [k, list] of groups) {
    const mesh = template.clone(`${template.name}_${k}`);
    mesh.makeGeometryUnique();
    mesh.geometry.fixed = true; // (memory.js lets go of its copy)
    const mats = new Float32Array(list.length * 16);
    const cols = new Float32Array(list.length * 4);
    list.forEach((it, i) => {
      Matrix.Compose(new Vector3(it.s ?? 1, it.h ?? it.s ?? 1, it.s ?? 1), Quaternion.RotationYawPitchRoll(it.yaw, 0, 0), new Vector3(it.x, it.y, it.z)).copyToArray(mats, i * 16);
      // (Sheared to lie along a slope, still upright: rows follow the hills.)
      if (it.slope) for (const k of [0, 8]) mats[i * 16 + k + 1] = mats[i * 16 + k] * it.slope[0] + mats[i * 16 + k + 2] * it.slope[1];
      cols.set([...(it.tint ?? [1, 1, 1]), 1], i * 4);
    });
    mesh.thinInstanceSetBuffer("matrix", mats, 16, true);
    mesh.thinInstanceSetBuffer("color", cols, 4, true);
    mesh.thinInstanceRefreshBoundingInfo(true);
    mesh.isPickable = false;
    mesh.receiveShadows = false;
    mesh.freezeWorldMatrix();
    if (far) mesh.addLODLevel(far + sector * 0.72, null);
    meshes.push(mesh);
  }
  template.setEnabled(false);
}

// `quality.fields`: how far off the crops are seen standing (0: not at all).
export function buildFields(scene, world, colliders, quality, plan) {
  const rand = mulberry32(7171);
  const picture = farmPicture(scene, rand);
  const reach = quality.fields;
  view.reach = Math.max(1, reach);
  const crops = [];
  const solid = [];
  const casters = [];

  // --- The crops, in rows the way the furrows run ---
  const items = { wheat: [], rape: [], corn: [], meadow: [] };
  const bales = [];
  const spots = { meadow: new Map(), plough: new Map() }; // where the animals and tractors can be: field -> [[x, z], ...]
  const shade = createNoise2D(313);
  for (const island of world.islands.filter((i) => i.mask)) {
    const { minX, minZ, def } = island;
    // Each field has rows of its own, so it is gone over on its own grid.
    const fields = new Map();
    for (let x = minX; x < minX + 2 * def.half; x += 20) {
      for (let z = minZ; z < minZ + 2 * def.half; z += 20) {
        const f = fieldAt(island, x, z);
        if (!f || f.farm < 0.4) continue;
        const id = `${f.ix}_${f.iz}`;
        const b = fields.get(id) ?? { ix: f.ix, iz: f.iz, x0: x, x1: x, z0: z, z1: z };
        fields.set(id, { ...b, x0: Math.min(b.x0, x), x1: Math.max(b.x1, x), z0: Math.min(b.z0, z), z1: Math.max(b.z1, z) });
      }
    }
    for (const b of fields.values()) {
      const { kind, turn } = cropOf(b.ix, b.iz);
      const pitch = { meadow: 4.4, hay: 19, plough: 10 }[kind] ?? PITCH;
      const [cx, cz] = [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2];
      const r = Math.hypot(b.x1 - b.x0, b.z1 - b.z0) / 2 + 22;
      const [c, s] = [Math.cos(turn), Math.sin(turn)];
      const loose = kind === "meadow" || kind === "hay" ? 0.8 : 0;
      for (let u = -r; u < r; u += pitch) {
        for (let v = -r; v < r; v += pitch) {
          const [ju, jv] = loose ? [u + (rand() - 0.5) * pitch * loose, v + (rand() - 0.5) * pitch * loose] : [u, v];
          const x = cx + ju * c - jv * s;
          const z = cz + ju * s + jv * c;
          const f = openField(world, island, x, z, ROAD_GAP, b);
          if (!f || f.edge < (kind === "hay" ? 5 : 3.4)) continue;
          const y = groundAt(world, island, x, z);
          if (kind === "hay") {
            const yaw = rand() * Math.PI * 2;
            bales.push({ x, y, z, yaw });
            colliders.addCircle(x, z, 0.75);
          } else if (kind === "plough" || (kind === "meadow" && rand() < 0.12)) {
            const id = `${island.def.id}_${b.ix}_${b.iz}`;
            const at = spots[kind];
            if (!at.has(id)) at.set(id, { island, turn, ix: b.ix, iz: b.iz, spots: [] });
            at.get(id).spots.push([x, z]);
          }
          if (!items[kind] || !reach) continue;
          const n = world.getNormal(x, z, 2);
          const t = 0.9 + shade(x / 23, z / 23) * 0.12 + (rand() - 0.5) * 0.08;
          // (Turned half round now and then, so the rows don't repeat.)
          const yaw = kind === "meadow" ? rand() * Math.PI * 2 : -turn + (rand() < 0.5 ? Math.PI : 0);
          items[kind].push({ x, y: y - 0.04, z, yaw, h: 0.92 + shade(x / 11 + 70, z / 11) * 0.14, tint: [t, t, t], slope: [-n[0] / n[1], -n[2] / n[1]] });
        }
      }
    }
  }
  const plants = cropMaterial(scene, picture);
  if (reach) {
    for (const kind of ["wheat", "rape", "corn"]) {
      const m = cropShape(kind).toMesh(`crop_${kind}`, scene);
      m.material = plants;
      copies(m, items[kind], reach, crops);
    }
    const m = meadowShape(rand).toMesh("crop_meadow", scene);
    m.material = plants;
    copies(m, items.meadow, reach, crops);
  }
  const bale = baleShape().toMesh("bale", scene);
  bale.material = strawMaterial(scene, picture);
  copies(bale, bales, 700, solid, 400);
  casters.push(...solid);

  // --- Hedges and gates ---
  const shapes = hedgeShapes(plan.hedges);
  const [bank, twigs] = [hedgeMaterial(scene, rand), hedgeLeaves(scene, picture)];
  for (const [map, name, mat, far] of [[shapes.inside, "hedge", bank, 0], [shapes.leaves, "hedgeTwigs", twigs, 620]]) {
    for (const [k, g] of map) {
      const m = g.toMesh(`${name}_${k}`, scene);
      m.material = mat;
      m.isPickable = false;
      m.receiveShadows = true;
      m.freezeWorldMatrix();
      if (far) m.addLODLevel(far, null);
      solid.push(m);
      if (name === "hedge") casters.push(m);
    }
  }
  for (const run of plan.hedges) {
    for (let i = 0; i + 1 < run.length; i += 2) {
      const [a, b] = [run[i], run[Math.min(run.length - 1, i + 2)]];
      colliders.addSegment(a.x, a.z, b.x, b.z);
    }
  }
  const gates = new GeometryBuilder();
  for (const at of plan.gates) {
    const [a, b, [gx, gz, ux, uz, long]] = gateShape(gates, at);
    colliders.addCircle(...a, 0.15);
    colliders.addCircle(...b, 0.15);
    colliders.addSegment(gx - ux * long, gz - uz * long, gx + ux * long, gz + uz * long);
  }
  if (gates.vertexCount) {
    const m = gates.toMesh("farmGates", scene);
    m.material = plainMaterial(scene, "gateWood", rgb(0.3, 0.2, 0.11), { roughness: 0.9 });
    m.isPickable = false;
    m.receiveShadows = true;
    m.freezeWorldMatrix();
    solid.push(m);
  }

  return {
    meshes: [...crops, ...solid],
    casters,
    spots,
    plan,
    counts: { wheat: items.wheat.length, rape: items.rape.length, corn: items.corn.length, meadow: items.meadow.length, bales: bales.length, hedges: plan.hedges.length, gates: plan.gates.length, crops: crops.length },
    // Every frame: where you look from, and your car (none while you're on foot).
    update(eye, car, size) {
      view.eye = [eye.x, eye.y, eye.z];
      view.car = [car.x, car.y + 0.6, car.z];
      view.dir = [Math.sin(car.heading), Math.cos(car.heading)];
      view.half = [(size.halfWidth ?? 1) + 0.12, (size.length ?? 4.6) / 2 + 0.15];
    },
    setEnabled(on) {
      for (const m of crops) m.setEnabled(on);
    },
  };
}
