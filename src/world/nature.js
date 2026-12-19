import { Mesh, MeshBuilder, Matrix, Quaternion, Vector3, PBRMaterial, VertexBuffer } from "@babylonjs/core";
import { GeometryBuilder, normalize, cross, add, sub, scale } from "../geom.js";
import { mulberry32, createNoise2D, fbm, smoothstep } from "../noise.js";
import { loadTexture, surfaceMaterial, rgb } from "./materials.js";
import { inTown } from "./road.js";
import { WindSway } from "./wind.js";
import { farmable, fieldAt } from "./farmland.js";
import { BRIGHT } from "../look.js";
import { treesAlong } from "./forestTracks.js";
import { ROAD_HALF_WIDTH, ISLANDS } from "./layout.js";

const WOODED = 0.66; // the share of a green country's trees that stand in its woods
const WOOD_R = 52; // a wood's size, metres from its middle...
const WOOD_TREES = 62; // ...how many trees it has, at most...
const WOOD_GAP = 230; // ...and how far it is from the next
const TREE_GAP = 6.6; // between the trees in one
const SECTOR = 900; // trees are grouped in 900 m squares so off-screen groups are skipped

// How thick the woods are (0..1; trees start at about 0.42). The ground shader
// gets the same value, so the forest floor is under the trees.
const FOREST = createNoise2D(77);
export function forestDensity(x, z) {
  return fbm(FOREST, x / 260, z / 260, 3) * 0.5 + 0.5;
}

// Image rectangles (pixels, 1024 atlas) of single sprigs in the leaf atlases.
// `stem` says which end of the rectangle the stem is on.
const BROAD_SPRIGS = [
  { x0: 160, y0: 25, x1: 1010, y1: 485, stem: "left" },
  { x0: 0, y0: 330, x1: 445, y1: 715, stem: "left" },
  { x0: 250, y0: 600, x1: 1024, y1: 1015, stem: "right" },
];
const FIR_SPRIGS = [
  { x0: 680, y0: 40, x1: 960, y1: 400, stem: "bottom" },
  { x0: 320, y0: 410, x1: 660, y1: 790, stem: "bottom" },
  { x0: 650, y0: 450, x1: 990, y1: 860, stem: "bottom" },
];

// Corner uvs for a card whose stem end is at the base: [baseL, baseR, tipR, tipL]
function sprigUVs(s) {
  const u0 = s.x0 / 1024;
  const u1 = s.x1 / 1024;
  const vTop = 1 - s.y0 / 1024;
  const vBot = 1 - s.y1 / 1024;
  switch (s.stem) {
    case "left": return [[u0, vBot], [u0, vTop], [u1, vTop], [u1, vBot]];
    case "right": return [[u1, vTop], [u1, vBot], [u0, vBot], [u0, vTop]];
    default: return [[u0, vBot], [u1, vBot], [u1, vTop], [u0, vTop]]; // bottom
  }
}

// A leaf card from `base` pointing along `dir`, normals bent toward `normalFrom`.
function addCard(g, base, dir, side, length, width, uvs, centre, roundness) {
  const tip = add(base, scale(dir, length));
  const hw = scale(side, width / 2);
  const p = [sub(base, hw), add(base, hw), add(tip, hw), sub(tip, hw)];
  const face = normalize(cross(dir, side));
  const ns = p.map((v) => normalize(add(scale(normalize(sub(v, centre)), roundness), scale(face, 1 - roundness))));
  const facing = face[1] < 0 ? scale(face, -1) : face;
  g.addQuad(p[0], p[1], p[2], p[3], facing, uvs[0], uvs[1], uvs[2], uvs[3], ns);
}

function randomUnit(rand) {
  const z = rand() * 2 - 1;
  const a = rand() * Math.PI * 2;
  const r = Math.sqrt(1 - z * z);
  return [r * Math.cos(a), z, r * Math.sin(a)];
}

function broadleafTemplate(rand) {
  const g = new GeometryBuilder();
  const uvSets = BROAD_SPRIGS.map(sprigUVs);
  // A few overlapping leaf clumps make a fuller, less round crown.
  const clumps = [
    { c: [0, 5.6, 0], r: [3.4, 2.4, 3.4], n: 46 },
    { c: [1.6, 4.4, 0.8], r: [2.2, 1.8, 2.2], n: 18 },
    { c: [-1.4, 4.6, -1.2], r: [2.2, 1.8, 2.2], n: 18 },
    { c: [0.2, 7.2, -0.4], r: [2.2, 1.6, 2.2], n: 16 },
  ];
  const crown = [0, 5.4, 0];
  let k = 0;
  for (const cl of clumps) {
    for (let i = 0; i < cl.n; i++, k++) {
      let d = randomUnit(rand);
      if (d[1] < -0.5) d[1] *= -0.4; // fewer cards hanging straight down
      d = normalize(d);
      const r = 0.15 + rand() * 0.6;
      const base = [cl.c[0] + d[0] * cl.r[0] * r, cl.c[1] + d[1] * cl.r[1] * r, cl.c[2] + d[2] * cl.r[2] * r];
      const dir = normalize(add(d, [rand() * 0.7 - 0.35, rand() * 0.5 - 0.15, rand() * 0.7 - 0.35]));
      const side = normalize(cross(dir, randomUnit(rand)));
      const len = 2.2 + rand() * 1.3;
      addCard(g, base, dir, side, len, len * 0.6, uvSets[k % 3], crown, 0.75);
    }
  }
  return g;
}

function firTemplate(rand) {
  const g = new GeometryBuilder();
  const uvSets = FIR_SPRIGS.map(sprigUVs);
  const top = 11.5;
  for (let y = 1.8, w = 0; y < top - 0.6; y += 0.52, w++) {
    const t = (y - 1.8) / (top - 1.8);
    const len = (1 - t) * 3.3 + 0.5;
    const count = 9;
    const offset = rand() * Math.PI;
    for (let k = 0; k < count; k++) {
      const a = offset + (k / count) * Math.PI * 2 + rand() * 0.3;
      const dir = normalize([Math.cos(a), -0.22 - rand() * 0.12, Math.sin(a)]);
      const side = normalize(cross(dir, [0, 1, 0]));
      const base = [Math.cos(a) * 0.1, y, Math.sin(a) * 0.1];
      addCard(g, base, dir, side, len, Math.max(0.9, len * 0.7), uvSets[(w + k) % 3], [0, y - 1.0, 0], 0.65);
    }
  }
  // Tip
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI;
    const side = [Math.cos(a), 0, Math.sin(a)];
    addCard(g, [0, top - 1.4, 0], [0, 1, 0], side, 2.0, 0.9, uvSets[0], [0, top - 2.5, 0], 0.5);
  }
  return g;
}

function trunkMesh(scene, name, height, r0, r1) {
  const m = MeshBuilder.CreateCylinder(name, { height, diameterBottom: r0 * 2, diameterTop: r1 * 2, tessellation: 8 }, scene);
  m.bakeTransformIntoVertices(Matrix.Translation(0, height / 2 - 0.3, 0));
  return m;
}

// A broad tree's trunk with its limbs: seen among the leaves, and the whole
// tree in winter (seasons.js).
function limbedTrunk(scene, trunk) {
  const rand = mulberry32(515);
  const parts = [trunk.clone("limbTrunk")];
  const limb = (from, dir, len, r0, r1, sides) => {
    const m = MeshBuilder.CreateCylinder("limb", { height: len, diameterBottom: r0 * 2, diameterTop: r1 * 2, tessellation: sides, cap: Mesh.NO_CAP }, scene);
    const up = new Vector3(0, 1, 0);
    const d = new Vector3(...dir);
    m.bakeTransformIntoVertices(Matrix.Translation(0, len / 2, 0).multiply(Matrix.Compose(new Vector3(1, 1, 1), Quaternion.FromUnitVectorsToRef(up, d, new Quaternion()), new Vector3(...from))));
    parts.push(m);
    return add(from, scale(dir, len));
  };
  const TOP = 4.85;
  limb([0, TOP - 0.1, 0], normalize([0.12, 1, -0.08]), 2.6, 0.14, 0.03, 5);
  const count = 9;
  for (let k = 0; k < count; k++) {
    const t = k / (count - 1);
    const a = k * 2.4 + rand() * 0.5;
    const y = 2.9 + t * 2.0;
    const rise = 0.35 + t * 0.75;
    const dir = normalize([Math.cos(a), rise, Math.sin(a)]);
    const len = 2.9 - t * 0.7;
    const from = [Math.cos(a) * 0.08, y, Math.sin(a) * 0.08];
    limb(from, dir, len, 0.1, 0.03, 4);
    for (const s of [-1, 1]) {
      const at = add(from, scale(dir, len * (0.4 + rand() * 0.25)));
      limb(at, normalize([Math.cos(a + s * 0.8), rise + 0.2 + rand() * 0.3, Math.sin(a + s * 0.8)]), len * 0.55, 0.05, 0.018, 3);
    }
  }
  const m = Mesh.MergeMeshes(parts, true, true);
  m.name = "broadTrunk";
  return m;
}

function rockTemplate(scene, name, seed) {
  const m = MeshBuilder.CreateIcoSphere(name, { radius: 1, subdivisions: 3, flat: false }, scene);
  const noise = createNoise2D(seed);
  const pos = m.getVerticesData(VertexBuffer.PositionKind);
  for (let i = 0; i < pos.length; i += 3) {
    const [x, y, z] = [pos[i], pos[i + 1], pos[i + 2]];
    const n = 1 + fbm(noise, x * 1.3 + y * 0.7, z * 1.3 - y * 0.5, 3) * 0.35;
    pos[i] = x * n * 1.3;
    pos[i + 1] = y * n * 0.75;
    pos[i + 2] = z * n;
  }
  m.updateVerticesData(VertexBuffer.PositionKind, pos);
  m.createNormals(true);
  return m;
}

function sectorKey(x, z) {
  return `${Math.floor(x / SECTOR)}_${Math.floor(z / SECTOR)}`;
}

// Thin-instance a template once per sector so whole groups get culled.
function instanceBySector(template, items, makeMatrix, withColor) {
  const groups = new Map();
  for (const it of items) {
    const k = sectorKey(it.x, it.z);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(it);
  }
  const meshes = [];
  for (const [k, list] of groups) {
    const mesh = template.clone(`${template.name}_${k}`);
    mesh.makeGeometryUnique();
    mesh.geometry.fixed = true; // (memory.js lets go of its copy)
    const mats = new Float32Array(list.length * 16);
    const cols = withColor ? new Float32Array(list.length * 4) : null;
    list.forEach((it, i) => {
      makeMatrix(it).copyToArray(mats, i * 16);
      if (cols) cols.set(it.color, i * 4);
    });
    mesh.thinInstanceSetBuffer("matrix", mats, 16, true);
    if (cols) mesh.thinInstanceSetBuffer("color", cols, 4, true);
    mesh.thinInstanceRefreshBoundingInfo(true);
    mesh.isPickable = false;
    mesh.receiveShadows = true;
    meshes.push(mesh);
  }
  template.setEnabled(false);
  return meshes;
}

// A green country's woods: about `want` trees standing close together in
// patches beside its roads, where the forest is thickest (`spots`), clear of
// the fields. (undergrowth.js fills in under them.) Its own random numbers.
function plantWoods(world, island, spots, want, treeSpot) {
  const rand = mulberry32(6400);
  const fits = (s) => {
    const d = world.getRoadDistance(s.x, s.z);
    return d > 34 && d < 72;
  };
  const middles = spots.filter(fits).map((s) => [s.density + rand() * 0.12, s]).sort((a, b) => b[0] - a[0]).map(([, s]) => s);
  const out = [];
  const used = [];
  for (const m of middles) {
    if (out.length >= want) break;
    if (used.some((u) => Math.hypot(u.x - m.x, u.z - m.z) < WOOD_GAP)) continue;
    const wood = [];
    for (let u = -WOOD_R; u <= WOOD_R; u += TREE_GAP) {
      for (let v = -WOOD_R; v <= WOOD_R; v += TREE_GAP) {
        const [x, z] = [m.x + u + (rand() - 0.5) * 4.6, m.z + v + (rand() - 0.5) * 4.6];
        if (rand() < smoothstep(0.55, 1, Math.hypot(x - m.x, z - m.z) / WOOD_R) || rand() < 0.15) continue;
        const f = fieldAt(island, x, z);
        if (f && farmable(world, x, z, f) > 0.3) continue;
        const y = treeSpot(x, z);
        // (Room for a car to squeeze between them.)
        if (y !== null && !wood.some((o) => Math.hypot(o.x - x, o.z - z) < 4.8)) wood.push({ x, z, y, r: rand(), firAbove: island.def.trees.firAbove, wood: true });
      }
    }
    if (wood.length < WOOD_TREES * 0.5) continue; // (not enough room here)
    for (let i = wood.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [wood[i], wood[j]] = [wood[j], wood[i]];
    }
    used.push(m);
    out.push(...wood.slice(0, Math.min(WOOD_TREES, want - out.length)));
  }
  return out;
}

// extraTrees: [{ x, z, y }] planted on top of the countryside ones (the parks' trees).
export function buildNature(scene, world, colliders, quality, extraTrees = []) {
  const rand = mulberry32(4242);

  // --- Pick spots, island by island ---------------------------------------------
  const totalShare = ISLANDS.reduce((s, i) => s + i.trees.share, 0);
  const awayFromLandmarks = (x, z) => ISLANDS.every((isl) => isl.landmarks.every((lm) => Math.hypot(x - lm.x, z - lm.z) > (lm.base ?? 30) / 2 + 20));
  // The ground's height where a tree can stand, else null.
  const treeSpot = (x, z) => {
    // Keep trunks and branches well clear of every road.
    if (world.getRoadDistance(x, z) < ROAD_HALF_WIDTH + 10) return null;
    if (inTown(x, z, 12) || !awayFromLandmarks(x, z) || !world.isClear(x, z)) return null;
    const y = world.getHeight(x, z);
    if (y < 4 || world.getNormal(x, z, 2)[1] < 0.84) return null; // beach, water or rock
    return y;
  };
  const chosen = [];
  for (const island of world.islands) {
    const def = island.def;
    const spots = [];
    const spacing = 11;
    const lim = def.coast - 40;
    for (let z = def.cz - lim; z < def.cz + lim; z += spacing) {
      for (let x = def.cx - lim; x < def.cx + lim; x += spacing) {
        const px = x + (rand() - 0.5) * spacing * 0.9;
        const pz = z + (rand() - 0.5) * spacing * 0.9;
        const density = forestDensity(px, pz);
        if (rand() > smoothstep(0.42, 0.7, density)) continue;
        const y = treeSpot(px, pz);
        if (y === null) continue;
        spots.push({ x: px, z: pz, y, r: rand(), firAbove: def.trees.firAbove, density });
      }
    }
    // Shuffle then keep this island's share of the quality level's tree count.
    for (let i = spots.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [spots[i], spots[j]] = [spots[j], spots[i]];
    }
    const want = Math.round((quality.trees * def.trees.share) / totalShare);
    let left = want;
    if (def.climate !== "desert") {
      // Along the tracks first, then in woods beside the roads.
      const along = (world.forests ?? []).filter((t) => t.island === def.id).flatMap((t) => treesAlong(t, Math.round(quality.trees * 0.075), def.trees.firAbove, treeSpot));
      const woods = plantWoods(world, island, spots, Math.round(want * WOODED) - Math.round(along.length * 0.6), treeSpot);
      chosen.push(...along, ...woods);
      left = Math.max(Math.round(want * (1 - WOODED)), left - along.length - woods.length);
    }
    chosen.push(...spots.slice(0, left));
  }
  for (const t of extraTrees) chosen.push({ ...t, r: rand(), firAbove: Infinity, planted: true });
  const broad = [];
  const firs = [];
  const dry = []; // (broad ones in the desert)
  for (const s of chosen) {
    const isFir = s.y > s.firAbove || (s.y > s.firAbove * 0.5 && s.r < 0.45);
    // (Those in parks, gardens and hedges are kept smaller than the wild ones.
    // A few in the thick of the woods, well back from the road, are giants.)
    const giant = s.wood && s.r > 0.9 && world.getRoadDistance(s.x, s.z) > ROAD_HALF_WIDTH + 18;
    const grown = s.planted ? 1.1 : giant ? 1.75 : 1.28;
    const scl = ((isFir ? 0.8 : 0.75) + rand() * 0.55) * grown;
    const tall = s.planted ? 1.08 : 1.2; // (stretched upwards, over its own size)
    const tint = 0.82 + rand() * 0.3;
    const item = { x: s.x, z: s.z, y: s.y, s: scl, tall, yaw: rand() * Math.PI * 2, color: [tint * (0.92 + rand() * 0.12), tint, tint * (0.85 + rand() * 0.1), 1] };
    (isFir ? firs : world.islandAt(s.x, s.z)?.def.climate === "desert" ? dry : broad).push(item);
    colliders.addCircle(s.x, s.z, 0.35 * scl);
  }

  // --- Materials ---------------------------------------------------------------
  // The leaves sway in the wind (wind.js), more the higher up they are; the
  // trunks stay put. `sway`: how far (m) the top of the crown moves at
  // strength 1, and how high (m, before each tree's own scale) the top is.
  const leafMat = (name, file, sway, tone, picture = null) => {
    const m = new PBRMaterial(name, scene);
    m.albedoTexture = picture ?? loadTexture(scene, file, { hasAlpha: true });
    m.useAlphaFromAlbedoTexture = true;
    m.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
    m.alphaCutOff = 0.45;
    m.backFaceCulling = false;
    m.metallic = 0;
    m.roughness = 0.75;
    // The bright look (look.js): fresher, springier greens than the photo leaves.
    m.albedoColor = BRIGHT ? rgb(...tone) : rgb(1.0, 1.0, 1.0);
    m._baseTint = m.albedoColor.clone(); // weather.js works from this
    new WindSway(m, sway);
    return m;
  };
  const broadLeaves = leafMat("leavesBroad", "leaves_broad", { reach: 9, bend: 0.3 }, [0.86, 1.14, 0.62]);
  const firLeaves = leafMat("leavesFir", "leaves_fir", { reach: 11.5, bend: 0.32 }, [0.84, 1.1, 0.7]);
  const bark = surfaceMaterial(scene, "bark", "bark", { bump: 0.8 });
  bark.albedoTexture.vScale = 3;
  bark.bumpTexture.vScale = 3;
  bark.metallicTexture.vScale = 3;

  // --- Templates ---------------------------------------------------------------
  const broadCanopy = broadleafTemplate(rand).toMesh("broadCanopy", scene);
  broadCanopy.material = broadLeaves;
  // (The plain trunk is lent to the desert palms in groundCover.js.)
  const trunk = trunkMesh(scene, "palmTrunk", 5.2, 0.32, 0.14);
  trunk.material = bark;
  trunk.setEnabled(false);
  const broadTrunk = limbedTrunk(scene, trunk);
  broadTrunk.material = bark;
  // (The desert's have no seasons, so their leaves are a material of their own.)
  const dryCanopy = broadCanopy.clone("dryCanopy");
  dryCanopy.material = leafMat("leavesDry", "leaves_broad", { reach: 9, bend: 0.3 }, [0.86, 1.14, 0.62], broadLeaves.albedoTexture);
  const dryTrunk = broadTrunk.clone("dryTrunk");
  const firCanopy = firTemplate(rand).toMesh("firCanopy", scene);
  firCanopy.material = firLeaves;
  const firTrunk = trunkMesh(scene, "firTrunk", 11.6, 0.28, 0.05);
  firTrunk.material = bark;

  const treeMatrix = (it) =>
    Matrix.Compose(new Vector3(it.s, it.s * it.tall, it.s), Quaternion.RotationYawPitchRoll(it.yaw, 0, 0), new Vector3(it.x, it.y - 0.1, it.z));

  const meshes = [
    ...instanceBySector(broadCanopy, broad, treeMatrix, true),
    ...instanceBySector(dryCanopy, dry, treeMatrix, true),
    ...instanceBySector(dryTrunk, dry, treeMatrix, false),
    ...instanceBySector(broadTrunk, broad, treeMatrix, false),
    ...instanceBySector(firCanopy, firs, treeMatrix, true),
    ...instanceBySector(firTrunk, firs, treeMatrix, false),
  ];

  // --- Rocks ---------------------------------------------------------------------
  const rockMat = surfaceMaterial(scene, "boulder", "rock", { tint: rgb(0.85, 0.83, 0.8) });
  rockMat.albedoTexture.uScale = rockMat.albedoTexture.vScale = 2;
  const rockTemplates = [0, 1, 2].map((i) => {
    const r = rockTemplate(scene, `rock${i}`, 300 + i);
    r.material = rockMat;
    return r;
  });
  const rockItems = [[], [], []];
  let placed = 0;
  for (const island of world.islands) {
    const def = island.def;
    // Deserts get a bigger share of rocks to make up for having few trees.
    const want = Math.round((quality.rocks / ISLANDS.length) * (def.climate === "desert" ? 1.8 : 0.9));
    let made = 0;
    for (let tries = 0; tries < want * 14 && made < want; tries++) {
      const x = def.cx + (rand() * 2 - 1) * (def.coast - 40);
      const z = def.cz + (rand() * 2 - 1) * (def.coast - 40);
      const d = world.getRoadDistance(x, z);
      const s = 0.5 + Math.pow(rand(), 2) * 3.2;
      if (d < ROAD_HALF_WIDTH + 4 + s * 1.4 || inTown(x, z, 5) || !awayFromLandmarks(x, z) || !world.isClear(x, z)) continue;
      const y = world.getHeight(x, z);
      if (y < 1) continue;
      const n = world.getNormal(x, z, 2);
      // Rocks like slopes and road cuttings (and open desert).
      if (n[1] > 0.93 && rand() > (def.climate === "desert" ? 0.5 : 0.15)) continue;
      const it = { x, z, y: y - s * 0.35, s, yaw: rand() * Math.PI * 2, tilt: (rand() - 0.5) * 0.4 };
      rockItems[placed % 3].push(it);
      if (s > 1.1) colliders.addCircle(x, z, s * 1.0);
      placed++;
      made++;
    }
  }
  const rockMatrix = (it) =>
    Matrix.Compose(new Vector3(it.s, it.s, it.s), Quaternion.RotationYawPitchRoll(it.yaw, it.tilt, it.tilt * 0.5), new Vector3(it.x, it.y, it.z));
  rockTemplates.forEach((t, i) => meshes.push(...instanceBySector(t, rockItems[i], rockMatrix, false)));

  return { meshes, casters: meshes, counts: { broad: broad.length + dry.length, firs: firs.length, rocks: placed }, trunk, trees: chosen, broad };
}
