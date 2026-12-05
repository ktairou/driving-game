import { Color3, Matrix, Mesh, MeshBuilder, PBRMaterial, Quaternion, Vector3, VertexBuffer } from "@babylonjs/core";
import { inTown } from "./road.js";
import { halfWidthAt } from "./motorway.js";
import { ROAD_HALF_WIDTH, SEA_LEVEL, TOWNS } from "./layout.js";

// Christmas trees along the main roads (each country's ring road and the
// main roads off it; not the desert, not the motorways or the far country
// lanes): a fir every 50 m or so, on alternate sides, hung with coloured
// lights and a star on top that shine brighter after dark.
//
// One tree, drawn many times over (thin instances: four draws in all, per
// country so a country out of sight isn't drawn).

const SPACING = 50; // metres along the road between trees
const BACK = 4.2; // metres beyond the road's edge
const TREE_H = 5.2;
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

export function buildXmas(scene, world, colliders) {
  // Where: for each main road, a spot every SPACING metres, sides taking turns.
  const spots = new Map(); // island id -> [{ x, y, z, yaw }]
  for (const road of world.network.roads) {
    if (road.motorway || road.style || !road.island || road.country) continue;
    const isl = world.islandById(road.island);
    if (!isl || isl.def.climate === "desert") continue;
    const list = spots.get(road.island) ?? [];
    spots.set(road.island, list);
    let run = SPACING / 2;
    let side = 1;
    for (let i = 1; i < road.count; i++) {
      const [ax, az] = road.points[i - 1];
      const [x, z] = road.points[i];
      run += Math.hypot(x - ax, z - az);
      if (run < SPACING) continue;
      run = 0;
      side = -side;
      if (road.bridge[i]) continue;
      const [tx, tz] = road.tangents[i];
      const off = halfWidthAt(road, i) + 1.6 + BACK;
      const px = x + tz * side * off;
      const pz = z - tx * side * off;
      if (inTown(px, pz, 15) || world.network.isNearMeeting(px, pz, 28) || !world.isClear(px, pz)) continue;
      if (world.getRoadDistance(px, pz) < off - 1.5) continue; // (another road there)
      if (colliders.resolveCircle(px, pz, 1.4)) continue; // (a tree, a sign, a post already there)
      if (isl.def.landmarks.some((lm) => Math.hypot(px - lm.x, pz - lm.z) < (lm.base ?? 30) / 2 + 12)) continue;
      const y = world.getHeight(px, pz);
      if (y < SEA_LEVEL + 1 || Math.abs(y - road.heights[i]) > 2.5) continue;
      const s = 0.85 + ((i * 7) % 5) * 0.07;
      list.push({ x: px, y: y - 0.05, z: pz, yaw: (i * 2.399) % (Math.PI * 2), s });
      // (As wide as the lowest branches at bonnet height, not just the trunk,
      // so a car stops at the branches instead of driving into them.)
      colliders.addCircle(px, pz, 1.2 * s);
    }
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
        if (world.network.isNearMeeting(x, z, 13) || colliders.resolveCircle(x, z, 0.9)) continue;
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
    setDusk(d) {
      dusk = d;
    },
  };
}
