import { Matrix, Quaternion, Vector3 } from "@babylonjs/core";
import { GeometryBuilder } from "../geom.js";
import { lerp, mulberry32, smoothstep } from "../noise.js";
import { standingMaterial, strawMaterial, wildPicture } from "./farmPictures.js";
import { WILD } from "./wildPictures.js";
import { ROAD_HALF_WIDTH } from "./layout.js";
import { cropOf, farmable, fieldAt } from "./farmland.js";
import { inTown } from "./road.js";

// What grows under the trees of the green countries' woods: ferns and
// foxgloves, brambles, bushes taller than a person, young trees, and trunks
// that have fallen over. (nature.js plants the trees; groundCover.js lines the
// roads, with the same bushes.)

const SECTOR = 460; // grouped in squares this big...
const NEAR = 230; // ...the low things drawn this near,
const FAR = 420; // ...the tall ones this near
const AROUND = 8.5; // metres from its tree

const uvOf = (cell, u, v) => [(cell[0] + (cell[2] - cell[0]) * u) / 1024, (cell[1] + (cell[3] - cell[1]) * v) / 1024];

// An upright card on the ground, its middle at (x, z), lit mostly from above
// so that a clump's cards don't show.
function card(g, cell, x, z, yaw, w, h, { y = 0, lean = 0, flip = false } = {}) {
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  const [dx, dz] = [(c * w) / 2, (s * w) / 2];
  const [fx, fz] = [-s, c];
  const [a, b] = flip ? [1, 0] : [0, 1];
  // (Each corner faces a little outwards, so a bush is rounded by the light.)
  const n = (side, up) => {
    const v = [c * side * 0.7 + fx * 0.15, up, s * side * 0.7 + fz * 0.15];
    const l = Math.hypot(...v);
    return v.map((q) => q / l);
  };
  g.addQuad(
    [x - dx, y, z - dz],
    [x + dx, y, z + dz],
    [x + dx + fx * lean, y + h, z + dz + fz * lean],
    [x - dx + fx * lean, y + h, z - dz + fz * lean],
    [fx, 0, fz],
    uvOf(cell, a, 0.995),
    uvOf(cell, b, 0.995),
    uvOf(cell, b, 0.005),
    uvOf(cell, a, 0.005),
    [n(-1, 0.75), n(1, 0.75), n(1, 1.1), n(-1, 1.1)],
  );
}

// A bush about 2 m tall (before each one's own size): crossed cards, and lower
// ones round them that hide the cross.
function bushShape(rand, cell) {
  const g = new GeometryBuilder();
  const turn = rand() * 3;
  for (let k = 0; k < 3; k++) card(g, cell, (rand() - 0.5) * 0.3, (rand() - 0.5) * 0.3, turn + (k * Math.PI) / 3, 2.5, 2.05, { lean: (rand() - 0.5) * 0.3, flip: k === 1 });
  for (let k = 0; k < 4; k++) {
    const a = turn + (k / 4) * Math.PI * 2 + rand() * 0.5;
    card(g, cell, Math.cos(a) * 0.72, Math.sin(a) * 0.72, a + Math.PI / 2 + (rand() - 0.5) * 0.5, 1.7, 1.2 + rand() * 0.35, { lean: -0.15, flip: k % 2 === 1 });
  }
  return g;
}

// Ferns: fronds arching out from the middle, and a foxglove or two.
function fernShape(rand) {
  const g = new GeometryBuilder();
  for (const [cx, cz, n, size] of [[0, 0, 9, 1], [1.15, 0.7, 7, 0.78]]) {
    for (let k = 0; k < n; k++) {
      const yaw = (k / n) * Math.PI * 2 + rand() * 0.4;
      const len = (1.15 + rand() * 0.35) * size;
      const lift = 1.15 - rand() * 0.35;
      const dir = [Math.cos(yaw), Math.sin(yaw)];
      const side = [-dir[1], dir[0]];
      let p = [cx, 0, cz];
      const steps = 3;
      for (let s = 0; s < steps; s++) {
        const [t0, t1] = [s / steps, (s + 1) / steps];
        const a = lift - 1.5 * t0;
        const q = [p[0] + dir[0] * Math.cos(a) * (len / steps), p[1] + Math.sin(a) * (len / steps), p[2] + dir[1] * Math.cos(a) * (len / steps)];
        const w = 0.25 * size;
        const at = (c, sgn) => [c[0] + side[0] * w * sgn, c[1], c[2] + side[1] * w * sgn];
        const up = [dir[0] * 0.35, 0.93, dir[1] * 0.35];
        g.addQuad(at(p, -1), at(q, -1), at(q, 1), at(p, 1), [0, 1, 0], uvOf(WILD.fern, t0, 0.02), uvOf(WILD.fern, t1, 0.02), uvOf(WILD.fern, t1, 0.98), uvOf(WILD.fern, t0, 0.98), [up, up, up, up]);
        p = q;
      }
    }
  }
  const a = rand() * 3;
  for (const t of [a, a + Math.PI / 2]) card(g, WILD.foxglove, -0.55, 0.75, t, 0.36, 1.45);
  return g;
}

function brambleShape(rand) {
  const g = new GeometryBuilder();
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 + rand() * 0.6;
    card(g, WILD.bramble, Math.cos(a) * 0.55, Math.sin(a) * 0.55, a + 1.1 + rand() * 0.6, 2.5, 1.2 + rand() * 0.25, { lean: (rand() - 0.5) * 0.3, flip: k % 2 === 1 });
  }
  return g;
}

// A young tree, 4 m or so.
function saplingShape(rand) {
  const g = new GeometryBuilder();
  for (let k = 0; k < 3; k++) card(g, WILD.sapling, 0, 0, (k * Math.PI) / 3 + rand() * 0.2, 2.3, 4.2, { flip: k === 1 });
  return g;
}

// A fallen trunk along x, 5 m long, moss along its top and a broken branch.
function logShape(rand) {
  const g = new GeometryBuilder();
  const tube = (from, to, r0, r1, n) => {
    const d = to.map((v, i) => v - from[i]);
    const l = Math.hypot(...d);
    const ax = d.map((v) => v / l);
    const side = Math.abs(ax[1]) > 0.9 ? [1, 0, 0] : [-ax[2], 0, ax[0]].map((v) => v / Math.hypot(ax[0], ax[2]));
    const up = [side[1] * ax[2] - side[2] * ax[1], side[2] * ax[0] - side[0] * ax[2], side[0] * ax[1] - side[1] * ax[0]].map((v, _, all) => v * (all[1] < 0 ? -1 : 1));
    const round = (a) => [0, 1, 2].map((i) => side[i] * Math.cos(a) + up[i] * Math.sin(a));
    const at = (p, r, a) => round(a).map((v, i) => p[i] + v * r);
    for (let k = 0; k < n; k++) {
      const [a, b] = [(k / n) * Math.PI * 2, ((k + 1) / n) * Math.PI * 2];
      // (v runs from the moss at the top down each side.)
      const v = (q) => Math.min(0.98, Math.acos(Math.max(-1, Math.min(1, Math.sin(q)))) / Math.PI + 0.01);
      g.addQuad(at(from, r0, a), at(to, r1, a), at(to, r1, b), at(from, r0, b), round((a + b) / 2), uvOf(WILD.bark, 0.01, v(a)), uvOf(WILD.bark, 0.99, v(a)), uvOf(WILD.bark, 0.99, v(b)), uvOf(WILD.bark, 0.01, v(b)), [round(a), round(a), round(b), round(b)]);
      for (const [p, r, s] of [[from, r0, -1], [to, r1, 1]]) {
        const out = ax.map((q) => q * s);
        const uv = (q) => uvOf(WILD.rings, 0.5 + Math.cos(q) * 0.47, 0.5 + Math.sin(q) * 0.47);
        g.addTriangle(g.addVertex(p, out, uvOf(WILD.rings, 0.5, 0.5)), g.addVertex(at(p, r, a), out, uv(a)), g.addVertex(at(p, r, b), out, uv(b)), out);
      }
    }
  };
  tube([-2.5, 0.27, 0], [2.5, 0.2, 0.15], 0.36, 0.25, 11);
  tube([0.7, 0.35, 0.05], [1.35, 1.05, -0.65 - rand() * 0.2], 0.1, 0.05, 6);
  return g;
}

// Copies of a shape in squares, each hidden once it is `far` off.
function copies(template, items, far, meshes) {
  const groups = new Map();
  for (const it of items) {
    const k = `${Math.floor(it.x / SECTOR)}_${Math.floor(it.z / SECTOR)}`;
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
      Matrix.Compose(new Vector3(it.s, it.s * (it.tall ?? 1), it.s), Quaternion.RotationYawPitchRoll(it.yaw, 0, it.tilt ?? 0), new Vector3(it.x, it.y - 0.05, it.z)).copyToArray(mats, i * 16);
      cols.set([...it.tint, 1], i * 4);
    });
    mesh.thinInstanceSetBuffer("matrix", mats, 16, true);
    mesh.thinInstanceSetBuffer("color", cols, 4, true);
    mesh.thinInstanceRefreshBoundingInfo(true);
    mesh.isPickable = false;
    mesh.receiveShadows = false;
    mesh.freezeWorldMatrix();
    mesh.addLODLevel(far + SECTOR * 0.5, null);
    meshes.push(mesh);
  }
  template.setEnabled(false);
}

// `trees`: nature.js's, those in the thick of a wood marked `wood`; `roadside`:
// the bushes along the roads, from groundCover.js ({ x, y, z, s, yaw, color }).
export function buildUndergrowth(scene, world, colliders, quality, trees, roadside) {
  const meshes = [];
  const counts = {};
  const done = { meshes, counts, setEnabled: (on) => meshes.forEach((m) => m.setEnabled(on)) };
  if (!quality.wood) return done;
  const rand = mulberry32(9191);
  const items = { bushA: [], bushB: [], fern: [], bramble: [], sapling: [], log: [] };
  const open = (x, z, gap) => world.getRoadDistance(x, z) > ROAD_HALF_WIDTH + gap && world.isClear(x, z) && !inTown(x, z, 6) && world.deckHeight(x, z) === null;
  const CROPS = new Set(["wheat", "rape", "corn"]);
  const inCrops = (x, z) => {
    const isl = world.islandAt(x, z);
    const f = isl?.mask && fieldAt(isl, x, z);
    return !!f && CROPS.has(cropOf(f.ix, f.iz).kind) && farmable(world, x, z, f) > 0.4;
  };
  const tone = (y) => {
    const shade = 0.85 + rand() * 0.3;
    const dry = smoothstep(18, 40, y);
    return [shade * lerp(0.96, 1.12, dry), shade, shade * lerp(0.9, 0.72, dry)];
  };

  for (const b of roadside) {
    // (Kept back from the road by its own width.)
    if (!open(b.x, b.z, 3.6) || inCrops(b.x, b.z)) continue;
    items[rand() < 0.55 ? "bushA" : "bushB"].push({ ...b, s: 0.85 + rand() * 0.5, tall: 0.95 + rand() * 0.3, tint: b.color.slice(0, 3) });
  }

  // Round the trees of the woods, more of it where you can see it from a road.
  const woods = trees.filter((t) => t.wood).map((t) => ({ ...t, d: (world.trackDistance?.(t.x, t.z) ?? 12) < 12 ? 20 : world.getRoadDistance(t.x, t.z) }));
  const weight = (t) => (t.d < 70 ? 1 : t.d < 130 ? 0.55 : 0.2);
  const each = quality.wood / Math.max(1, woods.reduce((sum, t) => sum + weight(t), 0));
  for (const t of woods) {
    const want = Math.floor(each * weight(t) + rand());
    for (let k = 0; k < want; k++) {
      const a = rand() * Math.PI * 2;
      const r = 1.1 + Math.sqrt(rand()) * AROUND;
      const [x, z] = [t.x + Math.cos(a) * r, t.z + Math.sin(a) * r];
      const pick = rand();
      const kind = pick < 0.4 ? "fern" : pick < 0.56 ? "bramble" : pick < 0.69 ? "bushA" : pick < 0.8 ? "bushB" : pick < 0.965 ? "sapling" : "log";
      if (!open(x, z, kind === "sapling" ? 6 : kind === "log" ? 7 : 4)) continue;
      const y = world.getHeight(x, z);
      const n = world.getNormal(x, z, 2);
      if (y < 4 || n[1] < 0.8) continue;
      const it = { x, y, z, yaw: rand() * Math.PI * 2, s: 0.85 + rand() * 0.45, tint: tone(y) };
      if (kind === "log") {
        // (Lying along the slope, never down it. A turn of `yaw` takes x to (cos, -sin).)
        it.yaw = Math.atan2(-n[0], -n[2]) + (rand() - 0.5) * 0.3;
        const [ux, uz] = [Math.cos(it.yaw), -Math.sin(it.yaw)];
        const half = 2.4 * it.s;
        if (!open(x + ux * half, z + uz * half, 5) || !open(x - ux * half, z - uz * half, 5)) continue;
        if (items.log.some((o) => Math.hypot(o.x - x, o.z - z) < 14) || trees.some((o) => Math.hypot(o.x - x, o.z - z) < 1.2)) continue;
        // (Not over a bump or a dip, where its ends would hang in the air.)
        if (Math.abs((world.getHeight(x + ux * half, z + uz * half) + world.getHeight(x - ux * half, z - uz * half)) / 2 - y) > 0.18) continue;
        it.tilt = Math.atan2(world.getHeight(x + ux * half, z + uz * half) - world.getHeight(x - ux * half, z - uz * half), 2 * half);
        colliders.addSegment(x - ux * half, z - uz * half, x + ux * half, z + uz * half);
      } else if (kind.startsWith("bush")) it.tall = 0.95 + rand() * 0.35;
      items[kind].push(it);
    }
  }

  const picture = wildPicture(scene, rand);
  const low = standingMaterial(scene, "leavesWildLow", picture, { reach: NEAR, sway: { reach: 1.4, bend: 0.12 } });
  const high = standingMaterial(scene, "leavesWildTall", picture, { reach: FAR, sway: { reach: 4, bend: 0.22 } });
  const logs = strawMaterial(scene, picture);
  logs.name = "leavesLogs";
  const put = (kind, shape, mat, far) => {
    counts[kind] = items[kind].length;
    if (!items[kind].length) return;
    const m = shape.toMesh(`wild_${kind}`, scene);
    m.material = mat;
    copies(m, items[kind], far, meshes);
  };
  put("bushA", bushShape(rand, WILD.bushA), high, FAR);
  put("bushB", bushShape(rand, WILD.bushB), high, FAR);
  put("sapling", saplingShape(rand), high, FAR);
  put("fern", fernShape(rand), low, NEAR);
  put("bramble", brambleShape(rand), low, NEAR);
  put("log", logShape(rand), logs, FAR);
  counts.woodTrees = woods.length;
  return done;
}
