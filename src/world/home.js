import { DynamicTexture, Mesh, MeshBuilder, Texture, Vector4, VertexBuffer } from "@babylonjs/core";
import { HOME, ROAD_HALF_WIDTH, SPAWN } from "./layout.js";
import { plainMaterial, surfaceMaterial, rgb, cleanPavers } from "./materials.js";
import { BRIGHT } from "../look.js";
import { inTown } from "./road.js";
import { clamp, lerp, smoothstep } from "../noise.js";
import { buildInside } from "./homeInside.js";
import { waterNormals } from "./terrain.js";

// Your house: a big plot beside a road in the hills north of Kingsford, with
// a three-floor mansion, a three-car garage, a drive, gardens and a pool. The game starts with your car on the drive; stopped
// there you can open the garage (main.js), and the map can take you home.
//
// Like a fuel station it has its own frame: u runs along the road, w away
// from it on the plot's side. Its place is frozen in layout.js (HOME: the
// road and the sample along it), found by searchHome below.

const EDGE = ROAD_HALF_WIDTH + 0.3; // the plot starts at the road edge
const PLOT_U = 24; // half its length along the road
const PLOT_W = 36; // how far back it goes
const BLEND = 10; // metres of ground eased from the plot's level back to nature
const DRIVE_U = -16.5; // the drive's middle, along the road (the garage is at its far end)
const DRIVE_HALF = 5;
const PARK_W = 7; // where your car stands on the drive
const ON_DRIVE = 9; // within this of that spot you're "at home"

function siteAt(world, road, i) {
  const def = world.islandById(road.island).def;
  const side = def.drive === "left" ? -1 : 1;
  const [ox, oz] = road.points[i];
  const [tx, tz] = road.tangents[i];
  return { road, index: i, island: def, side, ox, oz, tx, tz, nx: side * tz, nz: -side * tx, y: road.heights[i] };
}

// Looks for the plot: a straight, level stretch of an ordinary road in
// Britain with gentle ground beside it, off the towns, junctions, stations
// and everything else, as near the start as it can be. (For choosing HOME;
// the game uses the frozen one.)
export function searchHome(world, taken) {
  const net = world.network;
  let best = null;
  for (const road of net.roads) {
    if (road.island !== "britain" || road.style || road.motorway) continue;
    const isl = world.islandById(road.island);
    const n = road.count;
    const at = (i) => (road.closed ? ((i % n) + n) % n : i);
    for (let i = 20; i < n - 20; i += 3) {
      let bridge = false;
      for (let k = -14; k <= 14; k++) bridge ||= road.bridge[at(i + k)];
      if (bridge) continue;
      const s = siteAt(world, road, i);
      if (inTown(s.ox, s.oz, 60) || net.isNearMeeting(s.ox, s.oz, 60)) continue;
      if (Math.abs(road.heights[at(i + 9)] - road.heights[at(i - 9)]) > 0.8) continue;
      const [ax, az] = road.tangents[at(i - 9)];
      const [bx, bz] = road.tangents[at(i + 9)];
      if (ax * bx + az * bz < 0.97) continue;
      if (taken.some((p) => Math.hypot(p.x - s.ox, p.z - s.oz) < (p.r ?? 90))) continue;
      let ok = true;
      let rough = 0;
      for (let u = -PLOT_U - 5; u <= PLOT_U + 5 && ok; u += 4) {
        for (let w = EDGE + 2; w <= EDGE + PLOT_W + 6; w += 4) {
          const x = s.ox + s.tx * u + s.nx * w;
          const z = s.oz + s.tz * u + s.nz * w;
          const base = isl.contains(x, z) ? isl.baseHeight(x, z) : -10;
          if (base < 2.5 || inTown(x, z, 12) || world.getRoadDistance(x, z) < w - 2) ok = false;
          else if (s.island.landmarks.some((lm) => Math.hypot(x - lm.x, z - lm.z) < (lm.base ?? 30) / 2 + 30)) ok = false;
          rough = Math.max(rough, Math.abs(base - s.y));
          if (!ok) break;
        }
      }
      if (!ok || rough > 3.5) continue;
      const d = Math.hypot(s.ox - SPAWN.x, s.oz - SPAWN.z);
      const score = d + rough * 60;
      if (!best || score < best.score) best = { road: road.id, index: i, rough, d, score };
    }
  }
  return best;
}

// Puts the plot where layout.js froze it and levels its ground. Run with the
// stations, before the land is drawn.
export function planHome(world) {
  const road = world.network.roads.find((r) => r.id === HOME.road);
  const s = { ...siteAt(world, road, HOME.index), name: "Home" };
  s.at = (u, w) => [s.ox + s.tx * u + s.nx * w, s.oz + s.tz * u + s.nz * w];
  [s.x, s.z] = s.at(0, EDGE + PLOT_W / 2);
  // Where your car stands on the drive, nose to the road.
  const [px, pz] = s.at(DRIVE_U, EDGE + PARK_W);
  s.park = { x: px, z: pz, heading: Math.atan2(-s.nx, -s.nz) };
  // Where the self-driving brings you: on the road, level with the drive.
  const lane = 1.9;
  [s.roadX, s.roadZ] = s.at(DRIVE_U, -lane);
  const isl = world.islandById(s.island.id);
  const { size, cell, minX, minZ, heights } = isl;
  const reach = Math.hypot(PLOT_U + BLEND, EDGE + PLOT_W + BLEND) + cell;
  const gx0 = Math.max(0, Math.floor((s.x - reach - minX) / cell));
  const gx1 = Math.min(size - 1, Math.ceil((s.x + reach - minX) / cell));
  const gz0 = Math.max(0, Math.floor((s.z - reach - minZ) / cell));
  const gz1 = Math.min(size - 1, Math.ceil((s.z + reach - minZ) / cell));
  for (let gz = gz0; gz <= gz1; gz++) {
    for (let gx = gx0; gx <= gx1; gx++) {
      const rx = minX + gx * cell - s.ox;
      const rz = minZ + gz * cell - s.oz;
      const u = rx * s.tx + rz * s.tz;
      const w = rx * s.nx + rz * s.nz;
      if (w < EDGE + 0.4) continue;
      const out = Math.max(Math.abs(u) - PLOT_U - 1, w - (EDGE + PLOT_W + 1), 0);
      if (out > BLEND) continue;
      const i = gz * size + gx;
      heights[i] = lerp(s.y, heights[i], smoothstep(0, BLEND, out));
    }
  }
  world.clearAreas = (world.clearAreas ?? []).concat([{ x: s.x, z: s.z, r: Math.hypot(PLOT_U, PLOT_W) + 6 }]);
  // The pool is dug into the ground: no ground over it (cut to inside its walls).
  const [px0, pz0] = s.at(POOL_U, POOL_W);
  const cut = POOL_WALL * 0.6;
  world.terrainHoles = (world.terrainHoles ?? []).concat([{ x: px0, z: pz0, ux: s.tx, uz: s.tz, nx: s.nx, nz: s.nz, hu: POOL_HU + cut, hw: POOL_HW + cut }]);
  return s;
}

// Are you on the drive (near enough to where the car stands)?
export function atHome(home, x, z) {
  return Math.hypot(x - home.park.x, z - home.park.z) < ON_DRIVE;
}



const TILE = 2.4; // metres of wall one repeat of a wall picture covers
const STOREY = 3.3; // one floor's height outside
const HALF_U = 12; // the house: 24 m along the road...
const HALF_W = 7; // ...and 14 m deep, outside and in
const DOOR_REACH = 3.4; // within this of the front door you can go in

// The pool, beside the house (its middle; its water 5 m along the road and
// 11 m back), heights above the plot's level.
const POOL_U = 1 + HALF_U + 5.4;
const POOL_W = EDGE + 14 + HALF_W + 0.5;
const POOL_HU = 2.5;
const POOL_HW = 5.5;
const POOL_WALL = 0.2; // its walls' thickness
const WATER = 0.12; // the water's surface
const TERRACE = 0.16; // the stone round it
const SHALLOW = -1.0; // the floor at the shallow end (the road end)...
const DEEP = -1.9; // ...and at the deep end
const STEPS_U = 1.4; // steps down in the shallow end's corner nearer the house, this wide...
const TREADS = [-0.22, -0.5, -0.78]; // ...their tops, each 0.4 m deep
const FLOAT = 1.3; // water deeper than this, you swim; shallower, you wade
// Builds boxes (and balls) in a frame: `at(u, w)` gives the ground point,
// `y0` the floor's height, `yaw` turns a box's own z along u. Pieces are
// gathered by material and merged at the end.
function kit(scene, at, y0, yaw) {
  const groups = new Map();
  const add = (mat, m) => {
    if (!groups.has(mat)) groups.set(mat, []);
    groups.get(mat).push(m);
    return m;
  };
  const [ox, oz] = at(0, 0);
  const [ux, uz] = at(1, 0).map((v, i) => v - [ox, oz][i]);
  const [wx, wz] = at(0, 1).map((v, i) => v - [ox, oz][i]);
  return {
    // (`tile`: metres per repeat of a picture, so bricks are the same size on every wall.
    // `o.roll`: tipped this much along w (a sloping pool floor, a hand rail).
    // `o.lay`: the top's picture laid from the plot's corner, not the box's, so
    // boxes side by side (round a hole) join without a seam.)
    box(mat, u, w, y, su, sy, sw, tile = 0, o = {}) {
      const opts = { width: sw, height: sy, depth: su };
      if (tile) {
        const f = (a, b) => new Vector4(0, 0, a / tile, b / tile);
        opts.faceUV = [f(sw, sy), f(sw, sy), f(su, sy), f(su, sy), f(sw, su), f(sw, su)];
        opts.wrap = true;
      }
      const m = MeshBuilder.CreateBox("homePart", opts, scene);
      const [x, z] = at(u, w);
      m.position.set(x, y0 + y + sy / 2, z);
      m.rotation.y = yaw;
      if (o.roll) m.rotation.z = o.roll;
      if (o.lay && tile) {
        const P = m.getVerticesData(VertexBuffer.PositionKind);
        const N = m.getVerticesData(VertexBuffer.NormalKind);
        const UV = m.getVerticesData(VertexBuffer.UVKind);
        const c = Math.cos(yaw);
        const sn = Math.sin(yaw);
        for (let i = 0; i < P.length / 3; i++) {
          if (N[i * 3 + 1] < 0.5) continue;
          const px = x + P[i * 3] * c + P[i * 3 + 2] * sn - ox;
          const pz = z - P[i * 3] * sn + P[i * 3 + 2] * c - oz;
          UV[i * 2] = (px * wx + pz * wz) / tile;
          UV[i * 2 + 1] = (px * ux + pz * uz) / tile;
        }
        m.setVerticesData(VertexBuffer.UVKind, UV);
      }
      return add(mat, m);
    },
    // A flat sheet facing up (the pool's water).
    flat(mat, u, w, y, su, sw) {
      const m = MeshBuilder.CreateGround("homePart", { width: sw, height: su }, scene);
      const [x, z] = at(u, w);
      m.position.set(x, y0 + y, z);
      m.rotation.y = yaw;
      return add(mat, m);
    },
    // A flat pane seen from one side only: from (ou, ow), its outside. (Window
    // glass: from the garden it shines; from indoors you see straight through.)
    pane(mat, u, w, y, wide, tall, ou, ow, tile = 0) {
      const m = MeshBuilder.CreatePlane("homePart", { width: wide, height: tall }, scene);
      if (tile) {
        const uv = m.getVerticesData(VertexBuffer.UVKind);
        for (let i = 0; i < uv.length; i += 2) {
          uv[i] *= wide / tile;
          uv[i + 1] *= tall / tile;
        }
        m.setVerticesData(VertexBuffer.UVKind, uv);
      }
      const [x, z] = at(u, w);
      const [x0, z0] = at(0, 0);
      const [x1, z1] = at(ou, ow);
      m.position.set(x, y0 + y + tall / 2, z);
      // (A plane faces its -z: turn that outwards.)
      m.rotation.y = Math.atan2(-(x1 - x0), -(z1 - z0));
      return add(mat, m);
    },
    ball(mat, u, w, y, d, squash = 1) {
      const m = MeshBuilder.CreateSphere("homePart", { diameterX: d, diameterZ: d, diameterY: d * squash, segments: 6 }, scene);
      const [x, z] = at(u, w);
      m.position.set(x, y0 + y, z);
      return add(mat, m);
    },
    merge(mats, prefix) {
      const meshes = [];
      for (const [name, list] of groups) {
        const m = Mesh.MergeMeshes(list, true, true);
        m.name = `${prefix}_${name}`;
        m.material = mats[name];
        m.isPickable = false;
        m.freezeWorldMatrix();
        meshes.push(m);
      }
      groups.clear(); // (the pieces aren't kept once they're joined)
      return meshes;
    },
  };
}

// Small pool tiles: 8 by 8 to the picture (a picture to the metre), pale
// blue, each a touch different, with white grout.
function poolTiles(scene) {
  const S = 256;
  const t = new DynamicTexture("homePoolTiles", { width: S, height: S }, scene, true, Texture.TRILINEAR_SAMPLINGMODE);
  const ctx = t.getContext();
  ctx.fillStyle = "#e9f1f2";
  ctx.fillRect(0, 0, S, S);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const n = 8;
  const c = S / n;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = (rnd() - 0.5) * 18;
      ctx.fillStyle = `rgb(${120 + k}, ${196 + k}, ${214 + k * 0.6})`;
      ctx.fillRect(i * c + 1.5, j * c + 1.5, c - 3, c - 3);
    }
  }
  t.update(true);
  t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE;
  return t;
}

// The mansion, garage, drive, gardens and pool; and, far below, its rooms.
export function buildHome(scene, world, colliders, s) {
  const yaw = Math.atan2(s.tx, s.tz); // a box's own z runs along the road
  const K = kit(scene, s.at, s.y, yaw);
  const mats = {
    wall: surfaceMaterial(scene, "homeWall", "plaster", { tile: 1, tint: rgb(0.96, 0.95, 0.92) }),
    stone: surfaceMaterial(scene, "homeStone", "sandstone", { tile: 1, tint: rgb(0.8, 0.78, 0.74) }),
    dark: plainMaterial(scene, "homeDark", rgb(0.2, 0.21, 0.23), { metallic: 0.3, roughness: 0.5 }),
    wood: plainMaterial(scene, "homeWood", rgb(0.42, 0.27, 0.15), { roughness: 0.6 }),
    trim: plainMaterial(scene, "homeTrim", rgb(0.95, 0.95, 0.94), { roughness: 0.6 }),
    garage: plainMaterial(scene, "homeGarageDoor", rgb(0.2, 0.21, 0.23), { metallic: 0.4, roughness: 0.45 }),
    // (Dark by day; main.js lights the windows at dusk.)
    glass: plainMaterial(scene, "homeGlass", rgb(0.36, 0.5, 0.6), { metallic: 0.55, roughness: 0.12 }),
    rail: plainMaterial(scene, "homeRail", rgb(0.5, 0.62, 0.68), { metallic: 0.8, roughness: 0.1 }),
    drive: surfaceMaterial(scene, "homeDrive", "pavers", { tile: 1 }),
    lawn: surfaceMaterial(scene, "homeLawn", "grass", { tile: 1 }),
    water: plainMaterial(scene, "homeWater", rgb(0.08, 0.45, 0.62), { metallic: 0.2, roughness: 0.05 }),
    soil: plainMaterial(scene, "homeSoil", rgb(0.2, 0.14, 0.1), { roughness: 1 }),
    hedge: plainMaterial(scene, "homeHedge", rgb(0.09, 0.2, 0.08), { roughness: 1 }),
    bush: plainMaterial(scene, "homeBush", rgb(0.13, 0.28, 0.11), { roughness: 1 }),
    red: plainMaterial(scene, "homeRed", rgb(0.75, 0.1, 0.1), { roughness: 0.6 }),
    yellow: plainMaterial(scene, "homeYellow", rgb(0.92, 0.75, 0.15), { roughness: 0.8 }),
    white: plainMaterial(scene, "homeWhite", rgb(0.95, 0.95, 0.95), { roughness: 0.8 }),
    lamp: plainMaterial(scene, "homeLamp", rgb(0.9, 0.88, 0.8), { roughness: 0.3 }),
  };
  if (BRIGHT) {
    // The bright look (look.js): smooth painted walls (white above, warm
    // sand below) instead of the stained plaster and stone, lighter greys,
    // fresher greens and clean rosy block paving.
    for (const k of ["wall", "stone", "drive"]) mats[k].dispose(false, true);
    mats.wall = plainMaterial(scene, "homeWall", rgb(0.93, 0.92, 0.88), { roughness: 0.85 });
    mats.stone = plainMaterial(scene, "homeStone", rgb(0.86, 0.7, 0.5), { roughness: 0.85 });
    mats.drive = cleanPavers(scene, "homeDrive");
    mats.dark.albedoColor = rgb(0.32, 0.34, 0.37);
    mats.garage.albedoColor = rgb(0.36, 0.38, 0.41);
    mats.hedge.albedoColor = rgb(0.1, 0.3, 0.07);
    mats.bush.albedoColor = rgb(0.14, 0.4, 0.1);
  }
  // The pool: clear water you see the tiled floor through, rippling and
  // shining with the sky; small pale blue tiles; white stone round the edge.
  mats.water.albedoColor = rgb(0.06, 0.34, 0.42);
  mats.water.alpha = 0.42;
  mats.water.emissiveColor = rgb(0.01, 0.05, 0.07);
  mats.water.bumpTexture = waterNormals(scene);
  mats.water.bumpTexture.uScale = POOL_HW;
  mats.water.bumpTexture.vScale = POOL_HU;
  mats.water.bumpTexture.level = 0.35;
  scene.onBeforeRenderObservable.add(() => {
    const t = performance.now() / 1000;
    mats.water.bumpTexture.uOffset = (t * 0.013) % 1;
    mats.water.bumpTexture.vOffset = (t * 0.009) % 1;
  });
  mats.tile = plainMaterial(scene, "homePoolTile", rgb(1, 1, 1), { roughness: 0.35 });
  mats.tile.albedoTexture = poolTiles(scene);
  mats.coping = plainMaterial(scene, "homeCoping", rgb(0.9, 0.88, 0.84), { roughness: 0.75 });
  mats.line = plainMaterial(scene, "homePoolLine", rgb(0.05, 0.16, 0.36), { roughness: 0.35 });
  // (A little of their own light, so the side in shade isn't black against the sky.)
  for (const m of [mats.wall, mats.stone]) {
    m.emissiveTexture = m.albedoTexture;
    m.emissiveColor = m.albedoTexture ? rgb(0.2, 0.2, 0.2) : m.albedoColor.scale(0.2);
  }
  const W0 = EDGE; // the road edge
  const { box, ball } = K;
  const HU = 1; // the house's middle, along the road
  const FRONT = W0 + 14;
  const HW = FRONT + HALF_W;
  const BACK = FRONT + HALF_W * 2;
  const TOP = STOREY * 3;

  // A slab with the pool's hole left out of it: four boxes round the hole.
  const PU = POOL_U;
  const PW = POOL_W;
  const hole = { u0: PU - POOL_HU - POOL_WALL, u1: PU + POOL_HU + POOL_WALL, w0: PW - POOL_HW - POOL_WALL, w1: PW + POOL_HW + POOL_WALL };
  const slab = (mat, u, w, y, su, sy, sw, tile) => {
    const part = (a0, a1, b0, b1) => {
      if (a1 - a0 > 0.01 && b1 - b0 > 0.01) box(mat, (a0 + a1) / 2, (b0 + b1) / 2, y, a1 - a0, sy, b1 - b0, tile, { lay: true });
    };
    const [u0, u1, w0, w1] = [u - su / 2, u + su / 2, w - sw / 2, w + sw / 2];
    part(u0, hole.u0, w0, w1);
    part(hole.u1, u1, w0, w1);
    part(hole.u0, hole.u1, w0, hole.w0);
    part(hole.u0, hole.u1, hole.w1, w1);
  };

  // Lawn over the plot; a wide paved drive from the gates to the garage, and a path to the front door.
  slab("lawn", 0, W0 + PLOT_W / 2 + 0.8, 0.0, PLOT_U * 2 - 1.6, 0.05, PLOT_W - 3.4, 3);
  box("drive", DRIVE_U, W0 + 7, 0.03, DRIVE_HALF * 2, 0.06, 14, 2);
  box("drive", (DRIVE_U + DRIVE_HALF + HU) / 2 + 0.75, FRONT - 3.2, 0.03, HU + 1.5 - DRIVE_U - DRIVE_HALF, 0.05, 2.2, 2);
  box("drive", HU, FRONT - 1.6, 0.03, 4.4, 0.05, 3.2, 2);

  // The house: a stone ground floor, two white floors above, dark bands between them, a flat roof with a parapet.
  // (Its walls are a skin seen only from outside, like its glass: the rooms are inside it, homeInside.js.)
  const skin = (mat, y, h) => {
    K.pane(mat, HU, FRONT, y, HALF_U * 2, h, 0, -1, TILE);
    K.pane(mat, HU, BACK, y, HALF_U * 2, h, 0, 1, TILE);
    K.pane(mat, HU - HALF_U, HW, y, HALF_W * 2, h, -1, 0, TILE);
    K.pane(mat, HU + HALF_U, HW, y, HALF_W * 2, h, 1, 0, TILE);
  };
  skin("stone", 0, STOREY);
  skin("wall", STOREY, STOREY * 2);
  for (const y of [STOREY, STOREY * 2]) {
    for (const sgn of [-1, 1]) {
      box("dark", HU, HW + sgn * (HALF_W + 0.075), y - 0.12, HALF_U * 2 + 0.3, 0.24, 0.15);
      box("dark", HU + sgn * (HALF_U + 0.075), HW, y - 0.12, 0.15, 0.24, HALF_W * 2);
    }
  }
  box("dark", HU, HW, TOP, HALF_U * 2 + 0.6, 0.3, HALF_W * 2 + 0.6);
  for (const [u, w, su, sw] of [[HU, FRONT + 0.15, HALF_U * 2, 0.3], [HU, BACK - 0.15, HALF_U * 2, 0.3], [HU - HALF_U + 0.15, HW, 0.3, HALF_W * 2], [HU + HALF_U - 0.15, HW, 0.3, HALF_W * 2]]) box("wall", u, w, TOP + 0.3, su, 0.7, sw);
  // A roof room with its own little roof (the stairs' top), and a wooden screen up the front beside the door.
  box("dark", HU, HW + 2, TOP + 0.3, 6, 2.4, 5);
  box("dark", HU, HW + 2, TOP + 2.7, 6.8, 0.2, 5.8);
  for (let k = 0; k < 9; k++) box("wood", HU - 4.4 + k * 0.32, FRONT - 0.12, 0, 0.14, TOP, 0.16);

  // Windows: wide dark-framed glass on every floor, all round. (A frame round
  // the edge, not a board behind: from indoors you look out through it.)
  const ring = (alongRoad, out, y, wide, tall, k = 0.15) => {
    const b = (du, dy, a, h) => {
      const p = out(0.02);
      if (alongRoad) box("dark", p[0] + du, p[1], dy, a, h, 0.12);
      else box("dark", p[0], p[1] + du, dy, 0.12, h, a);
    };
    b(0, y - k, wide + 2 * k, k);
    b(0, y + tall, wide + 2 * k, k);
    for (const s of [-1, 1]) b(s * (wide / 2 + k / 2), y, k, tall);
  };
  const glassAt = (u, w, y, wide, tall, alongRoad) => {
    const dir = alongRoad ? [0, Math.sign(w - HW)] : [Math.sign(u - HU), 0];
    const out = (k) => [u + dir[0] * k, w + dir[1] * k];
    ring(alongRoad, out, y, wide, tall);
    K.pane("glass", ...out(0.11), y, wide, tall, ...dir);
    for (let k = 1; k < Math.round(wide / 1.5); k++) {
      const off = -wide / 2 + (k * wide) / Math.round(wide / 1.5);
      const p = alongRoad ? [u + off, out(0.1)[1]] : [out(0.1)[0], w + off];
      box("dark", p[0], p[1], y, alongRoad ? 0.07 : 0.12, tall, alongRoad ? 0.12 : 0.07);
    }
  };
  for (let f = 0; f < 3; f++) {
    const y = f * STOREY + 0.55;
    const tall = STOREY - 1.15;
    for (const u of [HU + 7.5, HU - 8.2]) glassAt(u, FRONT, y, 4.4, tall, true);
    for (const u of [HU + 7.5, HU, HU - 7.5]) glassAt(u, BACK, y, 4.4, tall, true);
    for (const sgn of [-1, 1]) for (const w of [HW - 3.4, HW + 3.4]) glassAt(HU + sgn * HALF_U, w, y, 3.2, tall, false);
    if (f > 0) glassAt(HU, FRONT, y, 3.2, tall, true);
  }
  // The front door: tall, of wood, between glass side lights, under a deep canopy on two columns;
  // a balcony with a glass rail on the canopy.
  ring(true, (k) => [HU, FRONT - k - 0.02], 0.08, 4.1, 2.6, 0.2);
  for (const du of [-0.85, 0.85]) box("dark", HU + du, FRONT - 0.06, 0.08, 0.2, 2.6, 0.1);
  box("wood", HU, FRONT - 0.1, 0.08, 1.5, 2.6, 0.12);
  box("lamp", HU + 0.52, FRONT - 0.2, 1.05, 0.06, 0.5, 0.06);
  for (const du of [-1.5, 1.5]) K.pane("glass", HU + du, FRONT - 0.12, 0.08, 1.1, 2.6, 0, -1);
  box("dark", HU, FRONT - 1.7, STOREY - 0.2, 6, 0.28, 3.4);
  for (const du of [-2.7, 2.7]) box("stone", HU + du, FRONT - 3.1, 0, 0.45, STOREY - 0.2, 0.45, TILE);
  for (const [u, w, su, sw] of [[HU, FRONT - 3.35, 6, 0.06], [HU - 2.97, FRONT - 1.7, 0.06, 3.3], [HU + 2.97, FRONT - 1.7, 0.06, 3.3]]) box("rail", u, w, STOREY + 0.08, su, 1.0, sw);
  box("stone", HU, FRONT - 1.1, 0, 5, 0.22, 2.2, TILE);
  for (const du of [-2.0, 2.0]) box("lamp", HU + du, FRONT - 0.12, 2.1, 0.22, 0.4, 0.14);

  // The garage: three dark doors, a white roof edge, joined to the house.
  const GU = DRIVE_U;
  const GW = FRONT + 3.6;
  box("stone", GU, GW, 0, 11, STOREY, 7.2, TILE);
  box("dark", GU, GW, STOREY, 11.5, 0.3, 7.7);
  for (let k = -1; k <= 1; k++) {
    box("dark", GU + k * 3.5, FRONT - 0.02, 0, 3.1, 2.7, 0.1);
    for (let p = 0; p < 4; p++) box("garage", GU + k * 3.5, FRONT - 0.07, 0.08 + p * 0.64, 2.9, 0.58, 0.08);
    box("lamp", GU + k * 3.5, FRONT - 0.1, 2.85, 0.6, 0.1, 0.12);
  }

  // The pool beside the house, dug in (the ground has a hole for it:
  // terrain.js): tiled walls, a floor sloping from the shallow end to the
  // deep end with a dark line down it, steps in the shallow end's corner with
  // a hand rail, a ladder at the deep end, lights in the walls, white stone
  // round the edge; a stone terrace round it with loungers and a parasol.
  const ph = POOL_HU;
  const pw = POOL_HW;
  const WL = POOL_WALL;
  const side = s.side; // (a box's own +x runs along +w times this: kit())
  const tip = (rise, run) => -side * Math.atan2(rise, run); // roll for falling `rise` over `run` along w
  slab("stone", PU, PW, 0.02, 8.4, TERRACE - 0.02, 15, TILE);
  const WB = DEEP - 0.12;
  box("tile", PU, PW - pw - WL / 2, WB, 2 * ph + 2 * WL, WATER + 0.01 - WB, WL, 1);
  box("tile", PU, PW + pw + WL / 2, WB, 2 * ph + 2 * WL, WATER + 0.01 - WB, WL, 1);
  for (const sg of [-1, 1]) box("tile", PU + sg * (ph + WL / 2), PW, WB, WL, WATER + 0.01 - WB, 2 * pw, 1);
  const SLOPE0 = -1.5; // the floor slopes between these (w from the pool's middle)
  const SLOPE1 = 1.5;
  const slopeLen = Math.hypot(SLOPE1 - SLOPE0, SHALLOW - DEEP);
  const slopeRoll = tip(SHALLOW - DEEP, SLOPE1 - SLOPE0);
  box("tile", PU, PW + (-pw + SLOPE0) / 2, SHALLOW - 0.1, 2 * ph, 0.1, SLOPE0 + pw, 1);
  box("tile", PU, PW + (SLOPE0 + SLOPE1) / 2, (SHALLOW + DEEP) / 2 - 0.1, 2 * ph, 0.1, slopeLen, 1, { roll: slopeRoll });
  box("tile", PU, PW + (SLOPE1 + pw) / 2, DEEP - 0.1, 2 * ph, 0.1, pw - SLOPE1, 1);
  // (The line: along the floor, up the end walls a little, a bar across at each end.)
  const LW = 0.24;
  box("line", PU, PW + (-pw + 0.6 + SLOPE0) / 2, SHALLOW, LW, 0.006, SLOPE0 + pw - 0.6);
  box("line", PU, PW + (SLOPE0 + SLOPE1) / 2, (SHALLOW + DEEP) / 2 - 0.004, LW, 0.006, slopeLen, 0, { roll: slopeRoll });
  box("line", PU, PW + (SLOPE1 + pw - 0.6) / 2, DEEP, LW, 0.006, pw - SLOPE1 - 0.6);
  box("line", PU, PW + pw - 0.6, DEEP, 1.0, 0.006, LW);
  box("line", PU, PW + pw - 0.004, DEEP, LW, 1.1, 0.006);
  box("line", PU + 0.5, PW - pw + 0.004, SHALLOW, LW, 0.6, 0.006);
  // Steps: three treads, each with a white edge to see it by; a rail down beside them.
  const SU1 = -ph + STEPS_U;
  TREADS.forEach((top, k) => {
    const w = PW - pw + 0.2 + 0.4 * k;
    box("tile", PU - ph + STEPS_U / 2, w, SHALLOW, STEPS_U, top - SHALLOW, 0.4, 1);
    box("coping", PU - ph + STEPS_U / 2, w + 0.17, top, STEPS_U, 0.008, 0.06);
  });
  const railTop = [-pw - 0.3, 0.95];
  const railEnd = [-pw + 1.05, TREADS[2] + 0.75];
  const railLen = Math.hypot(railEnd[0] - railTop[0], railEnd[1] - railTop[1]);
  box("rail", PU + SU1 + 0.06, PW + (railTop[0] + railEnd[0]) / 2, (railTop[1] + railEnd[1]) / 2 - 0.025, 0.05, 0.05, railLen, 0, { roll: tip(railTop[1] - railEnd[1], railEnd[0] - railTop[0]) });
  box("rail", PU + SU1 + 0.06, PW + railTop[0], TERRACE, 0.05, railTop[1] - TERRACE + 0.02, 0.05);
  box("rail", PU + SU1 + 0.06, PW + railEnd[0], SHALLOW, 0.05, railEnd[1] - SHALLOW + 0.02, 0.05);
  // The ladder at the deep end: two rails over the edge, three rungs.
  const LU = 1.0;
  for (const d of [-0.25, 0.25]) {
    box("rail", PU + LU + d, PW + pw - 0.12, DEEP + 0.7, 0.05, 0.95 - DEEP - 0.7, 0.05);
    box("rail", PU + LU + d, PW + pw + 0.09, 0.92, 0.05, 0.05, 0.47);
    box("rail", PU + LU + d, PW + pw + 0.3, TERRACE, 0.05, 0.95 - TERRACE, 0.05);
  }
  for (const y of [-0.95, -0.6, -0.25]) box("rail", PU + LU, PW + pw - 0.15, y, 0.5, 0.03, 0.08);
  // Lights in the long walls under the water (they come on at dusk, like the lamps), and a skimmer.
  for (const sg of [-1, 1]) for (const dw of [-2.5, 0.5, 3.5]) box("lamp", PU + sg * (ph - 0.01), PW + dw, -0.62, 0.03, 0.22, 0.22);
  box("coping", PU + 1.6, PW - pw + 0.01, WATER - 0.12, 0.38, 0.13, 0.03);
  // White stone round the edge, standing a little proud of the terrace.
  const CO = 0.4;
  const cy = WATER + 0.01;
  const ch = TERRACE + 0.04 - cy;
  box("coping", PU, PW - pw - CO / 2 + 0.05, cy, 2 * ph + 2 * CO - 0.1, ch, CO);
  box("coping", PU, PW + pw + CO / 2 - 0.05, cy, 2 * ph + 2 * CO - 0.1, ch, CO);
  for (const sg of [-1, 1]) box("coping", PU + sg * (ph + CO / 2 - 0.05), PW, cy, CO, ch, 2 * pw - 0.1);
  K.flat("water", PU, PW, WATER, 2 * ph, 2 * pw);
  // Loungers: a wooden bed on thin legs, a white cushion, its back raised;
  // little tables between them, a folded towel on one. A parasol with a
  // weighted base, its canvas in two tiers.
  for (const dw of [-3, 0, 3]) {
    const u = PU - 3.4;
    const w = PW + dw;
    for (const [a, b] of [[-0.28, -0.85], [0.28, -0.85], [-0.28, 0.85], [0.28, 0.85]]) box("dark", u + a, w + b, TERRACE, 0.05, 0.22, 0.05);
    box("wood", u, w, TERRACE + 0.22, 0.68, 0.05, 1.95);
    box("white", u, w - 0.3, TERRACE + 0.27, 0.62, 0.08, 1.25);
    const L = 0.66;
    const ang = 0.7;
    box("white", u, w + 0.33 + (Math.cos(ang) * L) / 2, TERRACE + 0.31 + (Math.sin(ang) * L) / 2 - 0.04, 0.62, 0.08, L, 0, { roll: tip(-Math.sin(ang), Math.cos(ang)) });
  }
  box("line", PU - 3.4, PW - 0.6, TERRACE + 0.35, 0.4, 0.07, 0.3);
  for (const dw of [-1.5, 1.5]) {
    box("wood", PU - 3.4, PW + dw, TERRACE, 0.42, 0.4, 0.42);
    box("dark", PU - 3.4, PW + dw, TERRACE + 0.4, 0.46, 0.03, 0.46);
  }
  box("dark", PU + 3.4, PW - 5.5, TERRACE, 0.55, 0.1, 0.55);
  box("dark", PU + 3.4, PW - 5.5, TERRACE, 0.06, 2.4, 0.06);
  box("coping", PU + 3.4, PW - 5.5, 2.3, 2.7, 0.06, 2.7);
  box("coping", PU + 3.4, PW - 5.5, 2.36, 1.4, 0.12, 1.4);
  box("dark", PU + 3.4, PW - 5.5, 2.48, 0.1, 0.12, 0.1);
  // Flower beds along the front, round bushes, clipped cones by the door, lamps along the drive and path.
  for (const [u0, u1] of [[HU - 11.5, HU - 5], [HU + 3.5, HU + 11.5]]) {
    box("soil", (u0 + u1) / 2, FRONT - 0.7, 0.02, u1 - u0, 0.14, 1.1);
    for (let u = u0 + 0.4, k = 0; u < u1 - 0.3; u += 0.6, k++) ball(["red", "yellow", "white"][k % 3], u, FRONT - 0.7 + ((k % 2) - 0.5) * 0.4, 0.34, 0.34);
    for (let u = u0 + 0.9; u < u1 - 0.5; u += 2.2) ball("bush", u, FRONT - 0.5, 0.45, 0.9, 0.9);
  }
  for (const du of [-3.4, 3.4]) {
    box("stone", HU + du, FRONT - 3.2, 0, 0.7, 0.5, 0.7, TILE);
    ball("bush", HU + du, FRONT - 3.2, 1.25, 1.0, 1.6);
  }
  for (const [u, w, d] of [[PLOT_U - 3, W0 + 6, 2.4], [PLOT_U - 3, W0 + PLOT_W - 3.4, 2.6], [-PLOT_U + 3, W0 + PLOT_W - 3.4, 2.6], [HU + 6, W0 + 6, 2.0], [HU - 5, W0 + 5.5, 1.6], [0, W0 + PLOT_W - 3.6, 2.2]]) ball("bush", u, w, d * 0.38, d, 0.85);
  const lampPost = (u, w) => {
    box("dark", u, w, 0, 0.12, 2.6, 0.12);
    box("lamp", u, w, 2.6, 0.36, 0.42, 0.36);
    box("dark", u, w, 3.02, 0.48, 0.06, 0.48);
    const [x, z] = s.at(u, w);
    colliders.addCircle(x, z, 0.12);
  };
  for (const [u, w] of [[DRIVE_U + DRIVE_HALF + 0.8, W0 + 4], [DRIVE_U + DRIVE_HALF + 0.8, W0 + 11], [HU + 3.6, FRONT - 5.4], [PU - 4.6, PW - 7]]) lampPost(u, w);

  // Round the plot: a low stone wall with a hedge on it, stone gate posts with lamps at the drive, a post box.
  const fence = (u0, u1, w0, w1) => {
    box("stone", (u0 + u1) / 2, (w0 + w1) / 2, 0, Math.max(0.6, u1 - u0), 0.6, Math.max(0.6, w1 - w0), TILE);
    box("hedge", (u0 + u1) / 2, (w0 + w1) / 2, 0.6, Math.max(0.5, u1 - u0 - 0.1), 0.9, Math.max(0.5, w1 - w0 - 0.1));
  };
  const G0 = DRIVE_U - DRIVE_HALF - 0.6;
  const G1 = DRIVE_U + DRIVE_HALF + 0.6;
  fence(-PLOT_U, G0, W0 + 1.5, W0 + 2.1);
  fence(G1, PLOT_U, W0 + 1.5, W0 + 2.1);
  fence(-PLOT_U, -PLOT_U + 0.6, W0 + 1.5, W0 + PLOT_W);
  fence(PLOT_U - 0.6, PLOT_U, W0 + 1.5, W0 + PLOT_W);
  fence(-PLOT_U, PLOT_U, W0 + PLOT_W - 0.6, W0 + PLOT_W);
  for (const u of [G0, G1]) {
    box("stone", u, W0 + 1.8, 0, 0.9, 2.3, 0.9, TILE);
    box("dark", u, W0 + 1.8, 2.3, 1.05, 0.1, 1.05);
    box("lamp", u, W0 + 1.8, 2.4, 0.4, 0.45, 0.4);
  }
  box("red", G1 + 1.3, W0 + 0.8, 0, 0.42, 1.2, 0.42);

  // What wheels and feet rest on (surface.js): the lawn, the drive, the paths, the door step, the pool terrace.
  const pad = (u, w, su, sw, top) => world.surface.addPad(...s.at(u, w), s.tx, s.tz, su / 2, sw / 2, s.y + top);
  pad(0, W0 + PLOT_W / 2 + 0.8, PLOT_U * 2 - 1.6, PLOT_W - 3.4, 0.05);
  pad(DRIVE_U, W0 + 7, DRIVE_HALF * 2, 14, 0.09);
  pad((DRIVE_U + DRIVE_HALF + HU) / 2 + 0.75, FRONT - 3.2, HU + 1.5 - DRIVE_U - DRIVE_HALF, 2.2, 0.08);
  pad(HU, FRONT - 1.6, 4.4, 3.2, 0.08);
  pad(HU, FRONT - 1.1, 5, 2.2, 0.22);
  pad(PU, PW, 8.4, 15, 0.16);
  const meshes = K.merge(mats, "home");
  for (const m of meshes) m.receiveShadows = true;
  // Solid: the house, the garage, the canopy's columns, the pool (so you don't drive in), the walls.
  const solid = (u, w, hu, hw) => {
    const [x, z] = s.at(u, w);
    colliders.addBox(x, z, hw, hu, yaw);
  };
  solid(HU, HW, HALF_U, HALF_W);
  solid(GU, GW, 5.5, 3.6);
  for (const du of [-2.7, 2.7]) solid(HU + du, FRONT - 3.1, 0.25, 0.25);
  // (The pool's edge all round, but for a gap at the top of the steps: room
  // to walk in, too narrow for a car.)
  const edge = (u0, w0, u1, w1) => colliders.addSegment(...s.at(PU + u0, PW + w0), ...s.at(PU + u1, PW + w1));
  edge(-ph, -pw, -ph, pw);
  edge(-ph, pw, ph, pw);
  edge(ph, pw, ph, -pw);
  edge(ph, -pw, SU1, -pw);
  solid((-PLOT_U + G0) / 2, W0 + 1.8, (G0 + PLOT_U) / 2, 0.35);
  solid((G1 + PLOT_U) / 2, W0 + 1.8, (PLOT_U - G1) / 2, 0.35);
  solid(-PLOT_U + 0.3, W0 + PLOT_W / 2 + 0.7, 0.3, PLOT_W / 2 - 0.7);
  solid(PLOT_U - 0.3, W0 + PLOT_W / 2 + 0.7, 0.3, PLOT_W / 2 - 0.7);
  solid(0, W0 + PLOT_W - 0.3, PLOT_U, 0.3);
  // ...and the smaller things you'd bump into: loungers, the parasol, the
  // planters by the door, the gate posts, the post box, the bigger bushes.
  for (const dw of [-3, 0, 3]) solid(PU - 3.4, PW + dw, 0.35, 1.0);
  for (const dw of [-1.5, 1.5]) solid(PU - 3.4, PW + dw, 0.23, 0.23);
  const round = (u, w, r) => colliders.addCircle(...s.at(u, w), r);
  round(PU + 3.4, PW - 5.5, 0.12);
  for (const du of [-3.4, 3.4]) solid(HU + du, FRONT - 3.2, 0.38, 0.38);
  for (const u of [G0, G1]) solid(u, W0 + 1.8, 0.48, 0.48);
  round(G1 + 1.3, W0 + 0.8, 0.26);
  for (const [u, w, d] of [[PLOT_U - 3, W0 + 6, 2.4], [PLOT_U - 3, W0 + PLOT_W - 3.4, 2.6], [-PLOT_U + 3, W0 + PLOT_W - 3.4, 2.6], [HU + 6, W0 + 6, 2.0], [HU - 5, W0 + 5.5, 1.6], [0, W0 + PLOT_W - 3.6, 2.2]]) round(u, w, d * 0.42);

  // Where you stand to go in (on the step), and where you come out.
  const [dx, dz] = s.at(HU, FRONT - 1.4);
  const door = { x: dx, z: dz, heading: Math.atan2(-s.nx, -s.nz) };
  // The rooms, inside the house itself (homeInside.js): its middle, its frame, and its ground floor's height.
  const [hx, hz] = s.at(HU, HW);
  const inside = buildInside(scene, { x: hx, z: hz, tx: s.tx, tz: s.tz, nx: s.nx, nz: s.nz, y: s.y + 0.22, yaw, roads: world.network.roads });

  // Swimming (main.js): walk in down the steps, or jump in from the side; out
  // again up the steps, or by the ladder. In the shallow end you wade; deeper,
  // you swim, lying in the water while you move and treading water when you
  // stop. (Heights here are above the plot's level, s.y.)
  const [pcx, pcz] = s.at(PU, PW);
  const local = (x, z) => {
    const rx = x - pcx;
    const rz = z - pcz;
    return [rx * s.tx + rz * s.tz, rx * s.nx + rz * s.nz];
  };
  const floorAt = (lu, lw) => {
    if (lw < -pw) return TERRACE; // (out through the gap at the top of the steps)
    if (lu < SU1 && lw < -pw + 0.4 * TREADS.length) return TREADS[Math.max(0, Math.floor((lw + pw) / 0.4))];
    return lw < SLOPE0 ? SHALLOW : lw > SLOPE1 ? DEEP : SHALLOW + ((DEEP - SHALLOW) * (lw - SLOPE0)) / (SLOPE1 - SLOPE0);
  };
  const BODY = 0.3; // how near the walls you get
  const pool = {
    swimming: false,
    // (For tests: the pool's frame, from its middle; the floor under a point.)
    _at: (lu, lw) => s.at(PU + lu, PW + lw),
    _local: local,
    _floor: (lu, lw) => s.y + floorAt(lu, lw),
    _y0: s.y,
    contains(x, z) {
      const [lu, lw] = local(x, z);
      return Math.abs(lu) < ph && Math.abs(lw) < pw;
    },
    // On foot: walked into the water (down the steps)? Then you're in.
    check(p) {
      if (!this.swimming && this.contains(p.x, p.z)) this.swimming = true;
    },
    stop(p) {
      this.swimming = false;
      p.pitch = 0;
      p.clip = null;
      p.look = null;
    },
    // Each frame while in: the stick moves you, as on land. Returns "out"
    // when you've walked out up the steps.
    swim(dt, stickX, stickY, cameraYaw, p) {
      let [lu, lw] = local(p.x, p.z);
      // (Taken somewhere else while in the water - the map, a car: not swimming.)
      if (Math.abs(lu) > ph + 1.5 || Math.abs(lw) > pw + 1.5) {
        this.stop(p);
        return "out";
      }
      const deepHere = WATER - floorAt(lu, lw) >= FLOAT;
      const mag = Math.min(1, Math.hypot(stickX, stickY));
      const speed = mag < 0.1 ? 0 : deepHere ? 0.5 + 1.3 * mag : 0.35 + 0.75 * mag;
      if (speed > 0) {
        const a = cameraYaw + Math.atan2(stickX, -stickY);
        const [nu, nw] = local(p.x + Math.sin(a) * speed * dt, p.z + Math.cos(a) * speed * dt);
        // Inside the walls; only in line with the steps can you go on out past the end.
        const atGap = lw < -pw + BODY;
        lu = clamp(nu, -ph + BODY, atGap ? SU1 - BODY : ph - BODY);
        lw = clamp(nw, lu < SU1 - BODY ? -pw - 1 : -pw + BODY, pw - BODY);
        [p.x, p.z] = s.at(PU + lu, PW + lw);
        let d = a - p.heading;
        while (d > Math.PI) d -= 2 * Math.PI;
        while (d < -Math.PI) d += 2 * Math.PI;
        p.heading += clamp(d, -6 * dt, 6 * dt);
      }
      if (lw < -pw - 0.05) {
        // Up the steps and out onto the stone.
        this.stop(p);
        return "out";
      }
      const floor = floorAt(lu, lw);
      const deep = WATER - floor >= FLOAT;
      const moving = speed > 0;
      // Wading: feet on the floor or a step. Swimming: just under the surface;
      // treading water: upright, your head out.
      const bob = Math.sin(performance.now() / 650) * 0.04;
      const want = !deep ? floor : moving ? WATER - 0.3 : WATER - 1.42 + bob;
      p.y = Math.max(lerp(p.y, s.y + want, 1 - Math.exp(-dt * 4)), s.y + floor);
      p.pitch = deep && moving ? 1.42 : 0;
      p.clip = moving ? (deep ? "run" : "walk") : "idle";
      p.clipRate = deep ? 0.7 : 0.75;
      p.look = deep && moving ? 0.5 : deep ? 1.5 : null;
      p.speed = speed;
      return null;
    },
    // Buttons for where you are: on the stone by the water, jump in; in the
    // deep end by the ladder, climb out.
    actions(p) {
      const [lu, lw] = local(p.x, p.z);
      if (this.swimming) return Math.hypot(lu - LU, lw - pw) < 1.4 ? [{ id: "poolOut", label: "Climb out" }] : [];
      const out = Math.max(Math.abs(lu) - ph, Math.abs(lw) - pw);
      return out > 0 && out < 1.3 ? [{ id: "poolIn", label: "Jump in" }] : [];
    },
    act(id, p) {
      const [lu, lw] = local(p.x, p.z);
      if (id === "poolIn") {
        // Into the water just in from where you stand, facing across it.
        const iu = clamp(lu, -ph + 0.8, ph - 0.8);
        const iw = clamp(lw, -pw + 0.8, pw - 0.8);
        [p.x, p.z] = s.at(PU + iu, PW + iw);
        const [hx2, hz2] = s.at(PU + iu + (iu - lu), PW + iw + (iw - lw));
        p.heading = Math.atan2(hx2 - p.x, hz2 - p.z);
        p.y = s.y + WATER - 0.9;
        this.swimming = true;
      } else if (id === "poolOut") {
        // Up the ladder: onto the stone beside it, facing away from the water.
        [p.x, p.z] = s.at(PU + LU, PW + pw + 0.8);
        p.y = s.y + TERRACE;
        p.heading = Math.atan2(s.nx, s.nz);
        this.stop(p);
      }
    },
  };

  // At dusk the pool's lights come on: its tiles glow blue through the water.
  mats.tile.emissiveTexture = mats.tile.albedoTexture;
  mats.tile.emissiveColor = rgb(0, 0, 0);
  const setDusk = (d) => {
    mats.tile.emissiveColor.set(0.1 * d, 0.36 * d, 0.46 * d);
    mats.water.emissiveColor.set(0.01 + 0.03 * d, 0.05 + 0.16 * d, 0.07 + 0.2 * d);
  };

  return {
    pool,
    setDusk,
    meshes,
    casters: meshes.filter((m) => !/drive|lawn|soil|water/.test(m.name)),
    glass: mats.glass,
    lamp: mats.lamp,
    door,
    inside,
    nearDoor: (x, z) => Math.hypot(x - door.x, z - door.z) < DOOR_REACH,
  };
}

