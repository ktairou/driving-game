import { Color3, Matrix, Mesh, MeshBuilder, PBRMaterial, Quaternion, Vector3, VertexBuffer } from "@babylonjs/core";
import { inTown } from "./road.js";
import { halfWidthAt } from "./motorway.js";
import { ROAD_HALF_WIDTH, SEA_LEVEL, TOWNS } from "./layout.js";
import { ISLAND_R } from "./roundabouts.js";

// Christmas trees, hung with coloured lights and a star on top that shine
// brighter after dark (not in the desert):
//  - along the main roads (each country's ring road and the main roads off
//    it; not the motorways or the far country lanes), in different layouts
//    by turns: a lone tree, a group of three, a pair either side of the road
//    like a gateway, a row of three, a little copse of five;
//  - in each town's park: one big tree, and rows of small ones down both
//    sides of the path across;
//  - in the middle of each roundabout, with a ring of small ones round it;
//  - small ones down each town's main street.
//
// One tree, drawn many times over (thin instances: four draws in all, per
// country so a country out of sight isn't drawn).

const SPACING = 75; // metres along the road between one group and the next
const BACK = 4.2; // metres beyond the road's edge
const TREE_H = 5.2;
// The road layouts: each tree's [along the road, further out (m), size].
const GROUPS = [
  [[0, 0, 0.95]], // a lone tree
  [[0, 0.8, 1.0], [-3.6, -0.6, 0.62], [3.6, -0.6, 0.62]], // a group of three, the middle one tallest
  "pair", // one either side of the road
  [[-7.5, 0, 0.78], [0, 0, 0.78], [7.5, 0, 0.78]], // a row of three
  [[0, 2.2, 1.2], [-4.2, 0, 0.8], [4.2, 0.4, 0.8], [-2, -2.2, 0.55], [2.6, -2.3, 0.55]], // a copse of five
];
// The town parks (parks.js: its path and plaza sizes).
const PARK = { path: 4, plaza: 11, ring: 3, big: 2.5, row: 0.6, rowGap: 7 };

// The trees in each town's park (before its other trees are planted: those
// in the way are left out of parkTrees). Returns [{ island, x, y, z, yaw, s }].
export function planParkXmas(world, colliders, parks, parkTrees) {
  const out = [];
  const clear = (x, z, r) => {
    for (let i = parkTrees.length - 1; i >= 0; i--) if (Math.hypot(parkTrees[i].x - x, parkTrees[i].z - z) < r) parkTrees.splice(i, 1);
  };
  parks.forEach((p, k) => {
    const isl = world.islands.find((i) => i.contains((p.x0 + p.x1) / 2, (p.z0 + p.z1) / 2));
    if (!isl || isl.def.climate === "desert") return;
    const D = p.z1 - p.z0;
    const W = p.x1 - p.x0;
    const cx = (p.x0 + p.x1) / 2;
    const zAt = (w) => (p.side > 0 ? p.z0 + w : p.z1 - w);
    const cz = zAt(D / 2);
    const R = Math.max(PARK.plaza + 10, Math.min(W, D) / 2 - 12);
    const toward = -p.side; // (the street)
    const add = (x, z, s, r) => {
      if (colliders.resolveCircle(x, z, r)) return false;
      clear(x, z, r + 2.5 * s);
      out.push({ island: isl.def.id, x, y: world.getHeight(x, z) - 0.03, z, yaw: (x * 0.37 + z * 0.61) % (Math.PI * 2), s });
      return true;
    };
    // The big one: on the lawn inside the ring, between the fountain and the
    // way in from the street, so it's seen from the street over the hedge.
    const d = (PARK.plaza + R) / 2 / Math.SQRT2;
    const sx = k % 2 ? 1 : -1;
    if (!add(cx + sx * d, cz + toward * d, PARK.big, 3.5)) add(cx - sx * d, cz + toward * d, PARK.big, 3.5);
    // Rows of small ones down both sides of the path across, outside the ring.
    const off = PARK.path / 2 + 2.6;
    for (const side of [-1, 1]) {
      for (const [a, b] of [
        [p.x0 + 8, cx - R - 5],
        [cx + R + 5, p.x1 - 8],
      ]) {
        for (let x = a; x <= b; x += PARK.rowGap) add(x, cz + side * off, PARK.row, 1);
      }
    }
  });
  return out;
}
// The lights' colours (the last, the star's).
const PALETTE = ["#ff3324", "#ffc933", "#4080ff", "#4dff66", "#ff73e6", "#fff8e0", "#ffd84d"];

function treeParts(scene) {
  // Foliage: four stacked cones, a little uneven, darker inside.
  const tiers = [
    [3.2, 1.0, 2.0],
    [2.6, 2.0, 1.9],
    [1.9, 2.9, 1.7],
    [1.15, 3.8, 1.5],
  ];
  const cones = tiers.map(([d, y, h], k) => {
    const c = MeshBuilder.CreateCylinder("xmasTier", { diameterTop: 0, diameterBottom: d, height: h, tessellation: 9 }, scene);
    c.position.y = y + h / 2 - 0.4;
    c.rotation.y = k * 0.7;
    return c;
  });
  const foliage = Mesh.MergeMeshes(cones, true, true);
  foliage.name = "xmasFoliage";
  const trunk = MeshBuilder.CreateCylinder("xmasTrunk", { diameter: 0.34, height: 1.0, tessellation: 7 }, scene);
  trunk.position.y = 0.5;
  trunk.bakeCurrentTransformIntoVertices();
  // Lights: little coloured beads in loose rings round each tier, and the star.
  // (Each bead's own colour, PALETTE; the last is the star's.)
  const COLS = PALETTE.slice(0, -1);
  const paint = (m, k) => {
    const hex = PALETTE[k];
    const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const cnt = m.getTotalVertices();
    const cols = new Float32Array(cnt * 4);
    for (let i = 0; i < cnt; i++) cols.set([...rgb, 1], i * 4);
    m.setVerticesData(VertexBuffer.ColorKind, cols);
  };
  const beads = [];
  let n = 0;
  for (const [d, y, h] of tiers) {
    const rings = 2;
    for (let r = 0; r < rings; r++) {
      const f = 0.25 + r * 0.4; // how far up the tier
      const ry = y - 0.4 + h * f;
      const rad = (d / 2) * (1 - f) + 0.06;
      const count = Math.max(5, Math.round(rad * 7));
      for (let k = 0; k < count; k++) {
        const a = (k / count) * Math.PI * 2 + r * 0.5 + y;
        const b = MeshBuilder.CreatePolyhedron("xmasBead", { type: 1, size: 0.1 }, scene);
        b.position.set(Math.cos(a) * rad, ry - 0.08 * Math.sin(a * 3), Math.sin(a) * rad);
        b.bakeCurrentTransformIntoVertices();
        paint(b, n++ % COLS.length);
        beads.push(b);
      }
    }
  }
  const star = MeshBuilder.CreatePolyhedron("xmasStar", { type: 2, size: 0.28 }, scene);
  star.position.y = tiers[3][1] + tiers[3][2] - 0.38;
  star.bakeCurrentTransformIntoVertices();
  paint(star, COLS.length);
  const lights = Mesh.MergeMeshes([...beads, star], true, true);
  lights.name = "xmasLights";
  return { foliage, trunk, lights };
}

// (parkSpots: planParkXmas's.)
export function buildXmas(scene, world, colliders, parkSpots = []) {
  // Where: for each main road, a group every SPACING metres, the layouts
  // and sides taking turns.
  const spots = new Map(); // island id -> [{ x, y, z, yaw, s }]
  const listOf = (id) => {
    if (!spots.has(id)) spots.set(id, []);
    return spots.get(id);
  };
  const kinds = { single: 0, three: 0, pair: 0, row: 0, copse: 0 };
  world.network.roads.forEach((road, ri) => {
    if (road.motorway || road.style || !road.island || road.country) return;
    const isl = world.islandById(road.island);
    if (!isl || isl.def.climate === "desert") return;
    const list = listOf(road.island);
    let run = SPACING / 2;
    let side = 1;
    let turn = ri * 3;
    // One tree: false if it doesn't fit there.
    const plant = (i, px, pz, s, off) => {
      if (inTown(px, pz, 15) || world.network.isNearMeeting(px, pz, 36) || !world.isClear(px, pz)) return false;
      if (world.getRoadDistance(px, pz) < off - 1.5) return false; // (another road there)
      if (colliders.resolveCircle(px, pz, 1.4)) return false; // (a tree, a sign, a post already there)
      if (isl.def.landmarks.some((lm) => Math.hypot(px - lm.x, pz - lm.z) < (lm.base ?? 30) / 2 + 12)) return false;
      const y = world.getHeight(px, pz);
      if (y < SEA_LEVEL + 1 || Math.abs(y - road.heights[i]) > 2.5) return false;
      list.push({ x: px, y: y - 0.05, z: pz, yaw: (px * 0.71 + pz * 1.13) % (Math.PI * 2), s });
      // (As wide as the lowest branches at bonnet height, not just the trunk,
      // so a car stops at the branches instead of driving into them.)
      colliders.addCircle(px, pz, 1.2 * s);
      return true;
    };
    for (let i = 1; i < road.count; i++) {
      const [ax, az] = road.points[i - 1];
      const [x, z] = road.points[i];
      run += Math.hypot(x - ax, z - az);
      if (run < SPACING) continue;
      run = 0;
      side = -side;
      if (road.bridge[i]) continue;
      const [tx, tz] = road.tangents[i];
      const edge = halfWidthAt(road, i) + 1.6;
      const g = GROUPS[turn++ % GROUPS.length];
      const vary = 0.9 + ((i * 7) % 5) * 0.05;
      let n = 0;
      if (g === "pair") {
        for (const sd of [-1, 1]) n += plant(i, x + tz * sd * (edge + BACK), z - tx * sd * (edge + BACK), 0.9 * vary, edge + BACK);
        if (n) kinds.pair++;
        continue;
      }
      for (const [along, out, s] of g) {
        const off = edge + BACK + out;
        n += plant(i, x + tx * along + tz * side * off, z + tz * along - tx * side * off, s * vary, off);
      }
      if (n) kinds[["single", "three", "pair", "row", "copse"][GROUPS.indexOf(g)]]++;
    }
  });
  // In the middle of each roundabout: a big tree on the island's mound, and
  // a ring of small ones round it. (The island's kerb keeps cars off.)
  for (const rb of world.network.roundabouts ?? []) {
    const isl = world.islandById(rb.island);
    if (!isl || isl.def.climate === "desert") continue;
    const list = listOf(rb.island);
    // (roundabouts.js: the mound is 0.7 m higher in the middle, less the kerb's dip.)
    const top = (x, z) => rb.level(x, z) + 0.15 + 0.04 + 0.7 * (1 - (Math.hypot(x - rb.x, z - rb.z) / ISLAND_R) ** 2) - 0.12;
    list.push({ x: rb.x, y: top(rb.x, rb.z) - 0.05, z: rb.z, yaw: rb.x % 6, s: 1.7 });
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + 0.3;
      const px = rb.x + Math.cos(a) * ISLAND_R * 0.58;
      const pz = rb.z + Math.sin(a) * ISLAND_R * 0.58;
      list.push({ x: px, y: top(px, pz) - 0.05, z: pz, yaw: k * 1.9, s: 0.6 });
    }
  }
  // The town parks' (planned before their other trees went in).
  for (const t of parkSpots) {
    listOf(t.island).push(t);
    colliders.addCircle(t.x, t.z, 1.2 * t.s);
  }
  // ...and smaller ones down each town's main street, on the pavement by the
  // kerb, between the street lamps (town.js: a lamp every 32 m from 10 m in).
  for (const t of TOWNS) {
    const { x0, x1, z: sz } = t.street;
    const isl = world.islands.find((i) => i.contains((x0 + x1) / 2, sz));
    if (!isl || isl.def.climate === "desert") continue;
    const list = spots.get(isl.def.id) ?? [];
    spots.set(isl.def.id, list);
    for (let x = x0 + 26, k = 0; x < x1 - 8; x += 32, k++) {
      for (const side of [-1, 1]) {
        const z = sz + side * (ROAD_HALF_WIDTH + 1.4);
        if (world.network.isNearMeeting(x, z, 21) || colliders.resolveCircle(x, z, 0.9)) continue;
        list.push({ x, y: world.getHeight(x, z) - 0.02, z, yaw: (k * 1.7 + side) % (Math.PI * 2), s: 0.55 });
        colliders.addCircle(x, z, 0.7);
      }
    }
  }

  const parts = treeParts(scene);
  const green = new PBRMaterial("xmasGreen", scene);
  green.albedoColor = new Color3(0.035, 0.16, 0.06);
  green.metallic = 0;
  green.roughness = 0.95;
  const bark = new PBRMaterial("xmasBark", scene);
  bark.albedoColor = new Color3(0.22, 0.13, 0.07);
  bark.metallic = 0;
  bark.roughness = 1;
  // (Unlit: the beads' own colours, brighter at night.)
  const glow = new PBRMaterial("xmasGlow", scene);
  glow.unlit = true;
  glow.albedoColor = new Color3(1, 1, 1);
  glow.fogEnabled = false;
  parts.foliage.material = green;
  parts.trunk.material = bark;
  parts.lights.material = glow;

  const meshes = [];
  const m = new Matrix();
  const q = new Quaternion();
  const sc = new Vector3();
  const pos = new Vector3();
  for (const [id, list] of spots) {
    if (!list.length) continue;
    const buf = new Float32Array(list.length * 16);
    list.forEach((t, k) => {
      Quaternion.RotationYawPitchRollToRef(t.yaw, 0, 0, q);
      sc.setAll(t.s * (TREE_H / 5.2));
      pos.set(t.x, t.y, t.z);
      Matrix.ComposeToRef(sc, q, pos, m);
      m.copyToArray(buf, k * 16);
    });
    for (const base of [parts.foliage, parts.trunk, parts.lights]) {
      const mesh = base.clone(`${base.name}_${id}`);
      // (Its own copy: thin instances live with the geometry, which clones share.)
      mesh.makeGeometryUnique();
      mesh.thinInstanceSetBuffer("matrix", buf.slice(), 16, true);
      mesh.isPickable = false;
      mesh.alwaysSelectAsActiveMesh = false;
      mesh.thinInstanceRefreshBoundingInfo(false);
      mesh.freezeWorldMatrix();
      meshes.push(mesh);
    }
  }
  for (const b of [parts.foliage, parts.trunk, parts.lights]) b.dispose();

  // The lights twinkle a little, and shine out at dusk.
  let dusk = 0;
  scene.onBeforeRenderObservable.add(() => {
    const t = performance.now() / 1000;
    const k = (0.8 + 1.1 * dusk) * (0.92 + 0.08 * Math.sin(t * 3.1));
    glow.albedoColor.set(k, k, k);
  });
  return {
    meshes,
    count: [...spots.values()].reduce((s, l) => s + l.length, 0),
    kinds,
    parkCount: parkSpots.length,
    spots, // (for checking)
    parkSpots,
    setDusk(d) {
      dusk = d;
    },
  };
}
