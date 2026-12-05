import { DynamicTexture, Mesh, MeshBuilder, PointLight, StandardMaterial, Color3, Vector3, Vector4 } from "@babylonjs/core";
import { HOME, ROAD_HALF_WIDTH, SPAWN } from "./layout.js";
import { plainMaterial, surfaceMaterial, rgb } from "./materials.js";
import { inTown } from "./road.js";
import { lerp, smoothstep } from "../noise.js";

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
  return s;
}

// Are you on the drive (near enough to where the car stands)?
export function atHome(home, x, z) {
  return Math.hypot(x - home.park.x, z - home.park.z) < ON_DRIVE;
}



const TILE = 2.4; // metres of wall one repeat of a wall picture covers
const STOREY = 3.3; // one floor's height outside
const INSIDE_DOWN = 80; // the rooms are built this far under the plot (only ever seen from inside)
const FLOOR_STEP = 5; // ...each floor apart from the next
const CEIL = 2.9;
const HALF_U = 12; // the house: 24 m along the road...
const HALF_W = 7; // ...and 14 m deep, outside and in
const HALL = 3; // the hall runs through the middle, this far each side
const EYE = 1.62;
const DOOR_REACH = 3.4; // within this of the front door you can go in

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
  return {
    // (`tile`: metres per repeat of a picture, so bricks are the same size on every wall.)
    box(mat, u, w, y, su, sy, sw, tile = 0) {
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
      return meshes;
    },
  };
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
  mats.water.emissiveColor = rgb(0.02, 0.12, 0.18);
  // (A little of their own light, so the side in shade isn't black against the sky.)
  for (const m of [mats.wall, mats.stone]) {
    m.emissiveTexture = m.albedoTexture;
    m.emissiveColor = rgb(0.2, 0.2, 0.2);
  }
  const W0 = EDGE; // the road edge
  const { box, ball } = K;
  const HU = 1; // the house's middle, along the road
  const FRONT = W0 + 14;
  const HW = FRONT + HALF_W;
  const BACK = FRONT + HALF_W * 2;
  const TOP = STOREY * 3;

  // Lawn over the plot; a wide paved drive from the gates to the garage, and a path to the front door.
  box("lawn", 0, W0 + PLOT_W / 2 + 0.8, 0.0, PLOT_U * 2 - 1.6, 0.05, PLOT_W - 3.4, 3);
  box("drive", DRIVE_U, W0 + 7, 0.03, DRIVE_HALF * 2, 0.06, 14, 2);
  box("drive", (DRIVE_U + DRIVE_HALF + HU) / 2 + 0.75, FRONT - 3.2, 0.03, HU + 1.5 - DRIVE_U - DRIVE_HALF, 0.05, 2.2, 2);
  box("drive", HU, FRONT - 1.6, 0.03, 4.4, 0.05, 3.2, 2);

  // The house: a stone ground floor, two white floors above, dark bands between them, a flat roof with a parapet.
  box("stone", HU, HW, 0, HALF_U * 2, STOREY, HALF_W * 2, TILE);
  box("wall", HU, HW, STOREY, HALF_U * 2, STOREY * 2, HALF_W * 2, TILE);
  for (const y of [STOREY, STOREY * 2]) box("dark", HU, HW, y - 0.12, HALF_U * 2 + 0.3, 0.24, HALF_W * 2 + 0.3);
  box("dark", HU, HW, TOP, HALF_U * 2 + 0.6, 0.3, HALF_W * 2 + 0.6);
  for (const [u, w, su, sw] of [[HU, FRONT + 0.15, HALF_U * 2, 0.3], [HU, BACK - 0.15, HALF_U * 2, 0.3], [HU - HALF_U + 0.15, HW, 0.3, HALF_W * 2], [HU + HALF_U - 0.15, HW, 0.3, HALF_W * 2]]) box("wall", u, w, TOP + 0.3, su, 0.7, sw);
  // A roof room with its own little roof (the stairs' top), and a wooden screen up the front beside the door.
  box("dark", HU, HW + 2, TOP + 0.3, 6, 2.4, 5);
  box("dark", HU, HW + 2, TOP + 2.7, 6.8, 0.2, 5.8);
  for (let k = 0; k < 9; k++) box("wood", HU - 4.4 + k * 0.32, FRONT - 0.12, 0, 0.14, TOP, 0.16);

  // Windows: wide dark-framed glass on every floor, all round.
  const glassAt = (u, w, y, wide, tall, alongRoad) => {
    const out = (k) => (alongRoad ? [u, w + Math.sign(w - HW) * k] : [u + Math.sign(u - HU) * k, w]);
    const size = (a, b) => (alongRoad ? [a, tall + b, 0.12] : [0.12, tall + b, a]);
    let [su, sy, sw] = size(wide + 0.3, 0.3);
    box("dark", ...out(0.02), y - 0.15, su, sy, sw);
    [su, sy, sw] = size(wide, 0);
    box("glass", ...out(0.06), y, su, sy, sw);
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
  box("dark", HU, FRONT - 0.04, 0, 4.6, STOREY - 0.3, 0.12);
  box("wood", HU, FRONT - 0.1, 0.08, 1.5, 2.6, 0.12);
  box("lamp", HU + 0.52, FRONT - 0.2, 1.05, 0.06, 0.5, 0.06);
  for (const du of [-1.5, 1.5]) box("glass", HU + du, FRONT - 0.1, 0.08, 1.1, 2.6, 0.1);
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

  // The pool beside the house, in a stone terrace, with loungers and a parasol; a hedge-lined back garden.
  const PU = HU + HALF_U + 5.4;
  const PW = HW + 0.5;
  box("stone", PU, PW, 0.02, 8.4, 0.14, 15, TILE);
  box("water", PU, PW, 0.1, 5, 0.1, 11);
  box("white", PU, PW - 5.6, 0.1, 1.2, 0.5, 0.08);
  for (const dw of [-3, 0, 3]) {
    box("white", PU - 3.4, PW + dw, 0.16, 0.7, 0.28, 1.9);
    box("white", PU - 3.4, PW + dw + 0.75, 0.44, 0.7, 0.06, 0.5);
  }
  box("dark", PU + 3.4, PW - 5.5, 0.16, 0.08, 2.3, 0.08);
  box("red", PU + 3.4, PW - 5.5, 2.4, 2.6, 0.12, 2.6);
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
  solid(PU, PW, 2.5, 5.5);
  solid((-PLOT_U + G0) / 2, W0 + 1.8, (G0 + PLOT_U) / 2, 0.35);
  solid((G1 + PLOT_U) / 2, W0 + 1.8, (PLOT_U - G1) / 2, 0.35);
  solid(-PLOT_U + 0.3, W0 + PLOT_W / 2 + 0.7, 0.3, PLOT_W / 2 - 0.7);
  solid(PLOT_U - 0.3, W0 + PLOT_W / 2 + 0.7, 0.3, PLOT_W / 2 - 0.7);
  solid(0, W0 + PLOT_W - 0.3, PLOT_U, 0.3);

  // Where you stand to go in (on the step), and where you come out.
  const [dx, dz] = s.at(HU, FRONT - 1.4);
  const door = { x: dx, z: dz, heading: Math.atan2(-s.nx, -s.nz) };
  const inside = buildInside(scene, s, yaw);
  return {
    meshes,
    casters: meshes.filter((m) => !/drive|lawn|soil|water/.test(m.name)),
    glass: mats.glass,
    lamp: mats.lamp,
    door,
    inside,
    nearDoor: (x, z) => Math.hypot(x - door.x, z - door.z) < DOOR_REACH,
  };
}

// ---------- Inside -------------------------------------------------------------
// Three floors, each a hall through the middle (stairs at the back) with two
// rooms on one side and one big room on the other:
//   ground: kitchen, dining room | hall, front door, garage door | living room
//   first:  bathroom, bedroom    | landing                        | main bedroom
//   second: gym, study           | landing                        | cinema
// They are built far under the plot, where nothing else can be seen, each
// floor lit by its own lamps and drawn only while you're on it. You walk
// about looking through your own eyes; near things, buttons offer what you
// can do there (sit, lie down, sleep, the TV, the stairs, the garage...).
function buildInside(scene, s, yaw) {
  const base = s.y - INSIDE_DOWN;
  const [ox, oz] = s.at(0, EDGE + PLOT_W / 2);
  const at = (u, w) => [ox + s.tx * u + s.nx * w, oz + s.tz * u + s.nz * w];
  const c = (r, g, b, o) => plainMaterial(scene, "homeIn", rgb(r, g, b), o);
  const mats = {
    wood: c(0.52, 0.37, 0.23, { roughness: 0.4 }),
    tile: c(0.82, 0.83, 0.84, { roughness: 0.25 }),
    carpet: c(0.5, 0.48, 0.46, { roughness: 1 }),
    wall: c(0.92, 0.9, 0.86, { roughness: 0.95 }),
    feature: c(0.2, 0.27, 0.33, { roughness: 0.9 }),
    ceiling: c(0.96, 0.96, 0.95, { roughness: 1 }),
    trim: c(0.97, 0.97, 0.96, { roughness: 0.6 }),
    sofa: c(0.22, 0.3, 0.38, { roughness: 0.95 }),
    cream: c(0.86, 0.82, 0.74, { roughness: 0.95 }),
    cushion: c(0.85, 0.58, 0.2, { roughness: 0.95 }),
    oak: c(0.4, 0.26, 0.15, { roughness: 0.45 }),
    walnut: c(0.2, 0.13, 0.08, { roughness: 0.4 }),
    rug: c(0.6, 0.22, 0.2, { roughness: 1 }),
    black: c(0.03, 0.03, 0.04, { metallic: 0.6, roughness: 0.2 }),
    steel: c(0.72, 0.74, 0.77, { metallic: 0.85, roughness: 0.28 }),
    counter: c(0.16, 0.16, 0.18, { roughness: 0.25 }),
    cupboard: c(0.88, 0.89, 0.87, { roughness: 0.45 }),
    plant: c(0.12, 0.34, 0.14, { roughness: 1 }),
    pot: c(0.72, 0.4, 0.26, { roughness: 0.9 }),
    book1: c(0.6, 0.15, 0.15, { roughness: 0.8 }),
    book2: c(0.15, 0.3, 0.55, { roughness: 0.8 }),
    book3: c(0.8, 0.7, 0.3, { roughness: 0.8 }),
    linen: c(0.95, 0.95, 0.93, { roughness: 1 }),
    blanket: c(0.14, 0.2, 0.36, { roughness: 1 }),
    water: c(0.3, 0.62, 0.75, { metallic: 0.2, roughness: 0.05 }),
    red: c(0.7, 0.1, 0.1, { roughness: 0.5 }),
    art: c(0.85, 0.45, 0.25, { roughness: 0.9 }),
    art2: c(0.2, 0.5, 0.55, { roughness: 0.9 }),
    // (These glow by themselves: the windows' daylight, the lamps, the fire.)
    sky: c(0.55, 0.72, 0.9, { roughness: 1 }),
    lamp: c(1, 0.95, 0.8, { roughness: 0.5 }),
    fire: c(1, 0.5, 0.1, { roughness: 0.6 }),
  };
  mats.sky.emissiveColor = rgb(0.75, 0.9, 1.1);
  mats.lamp.emissiveColor = rgb(1.6, 1.4, 1.0);
  mats.fire.emissiveColor = rgb(2.2, 0.9, 0.2);

  // The TVs: one moving picture shared by every screen (drawn in code, ten times a second while one is on).
  const tvTex = new DynamicTexture("homeTv", { width: 256, height: 144 }, scene, false);
  const tvMat = new StandardMaterial("homeTvMat", scene);
  tvMat.disableLighting = true;
  // (The picture is drawn top down; on the screen it would come out upside down.)
  tvTex.vScale = -1;
  tvTex.vOffset = 1;
  tvMat.emissiveTexture = tvTex;
  tvMat.diffuseColor = Color3.Black();
  tvMat.specularColor = Color3.Black();
  tvMat.fogEnabled = false;
  const CHANNELS = ["Race day", "Weather", "Music", "Kingsford News"];
  const tv = { on: false, channel: 0, t: 0, due: 0 };
  const drawTv = () => {
    const g = tvTex.getContext();
    const W = 256;
    const H = 144;
    const t = tv.t;
    if (!tv.on) {
      g.fillStyle = "#050506";
      g.fillRect(0, 0, W, H);
      tvTex.update(false);
      return;
    }
    if (tv.channel === 0) {
      // Cars going round an oval, with a lap board.
      g.fillStyle = "#2f7d3a";
      g.fillRect(0, 0, W, H);
      g.strokeStyle = "#3a3d42";
      g.lineWidth = 22;
      g.beginPath();
      g.ellipse(128, 78, 88, 40, 0, 0, Math.PI * 2);
      g.stroke();
      g.strokeStyle = "#f1f1f1";
      g.lineWidth = 1;
      g.setLineDash([6, 6]);
      g.beginPath();
      g.ellipse(128, 78, 88, 40, 0, 0, Math.PI * 2);
      g.stroke();
      g.setLineDash([]);
      [["#e02020", 1.0, 0], ["#2060e0", 0.93, 2], ["#f0c020", 0.97, 4], ["#f4f4f4", 0.9, 5.2]].forEach(([col, sp, ph], k) => {
        const a = t * sp * 1.4 + ph;
        g.fillStyle = col;
        g.fillRect(128 + Math.cos(a) * (84 + (k % 2) * 8) - 5, 78 + Math.sin(a) * (37 + (k % 2) * 6) - 3, 10, 6);
      });
      g.fillStyle = "rgba(0,0,0,0.6)";
      g.fillRect(6, 6, 92, 20);
      g.fillStyle = "#fff";
      g.font = "bold 13px sans-serif";
      g.fillText(`LAP ${1 + (Math.floor((t * 1.4) / (Math.PI * 2)) % 20)} / 20`, 12, 21);
    } else if (tv.channel === 1) {
      // A weather map: four countries, each with a sun or a cloud.
      g.fillStyle = "#1c4f8a";
      g.fillRect(0, 0, W, H);
      g.fillStyle = "#fff";
      g.font = "bold 14px sans-serif";
      g.fillText("WEATHER", 10, 20);
      [["Britain", 128, 70, 14], ["France", 200, 66, 19], ["USA", 50, 70, 24], ["Egypt", 128, 118, 33]].forEach(([name, x, y, deg], k) => {
        g.fillStyle = "#3c9a52";
        g.beginPath();
        g.ellipse(x, y, 30, 15, 0, 0, Math.PI * 2);
        g.fill();
        const sunny = (Math.floor(t / 6) + k) % 3 !== 0;
        g.fillStyle = sunny ? "#ffd23a" : "#dfe4ea";
        g.beginPath();
        g.arc(x - 14, y - 4 + Math.sin(t * 2 + k) * 1.5, sunny ? 7 : 9, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = "#fff";
        g.font = "bold 11px sans-serif";
        g.fillText(`${name} ${deg + ((Math.floor(t / 6) + k) % 4)}°`, x - 8, y + 4);
      });
    } else if (tv.channel === 2) {
      // Music: bars that jump about.
      g.fillStyle = "#12091f";
      g.fillRect(0, 0, W, H);
      for (let k = 0; k < 24; k++) {
        const h = 16 + 90 * Math.abs(Math.sin(t * (2 + (k % 5) * 0.7) + k * 1.3)) * (0.5 + 0.5 * Math.sin(t * 0.9 + k));
        g.fillStyle = `hsl(${(k * 15 + t * 40) % 360}, 85%, 58%)`;
        g.fillRect(8 + k * 10, H - 12 - Math.abs(h), 7, Math.abs(h));
      }
      g.fillStyle = "#fff";
      g.font = "bold 13px sans-serif";
      g.fillText("♪ Now playing", 10, 20);
    } else {
      // News: a presenter's desk, a headline and a line of words that runs along the bottom.
      g.fillStyle = "#7a1420";
      g.fillRect(0, 0, W, H);
      g.fillStyle = "#f3d9b0";
      g.beginPath();
      g.arc(70, 62, 16, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "#223";
      g.fillRect(44, 80, 52, 40);
      g.fillStyle = "#fff";
      g.font = "bold 14px sans-serif";
      g.fillText("KINGSFORD NEWS", 112, 44);
      g.font = "12px sans-serif";
      g.fillText(["New race track opens", "London Eye: longer queues", "Traffic: lighter today", "Desert Circuit record falls"][Math.floor(t / 5) % 4], 112, 66);
      g.fillStyle = "#111";
      g.fillRect(0, H - 22, W, 22);
      g.fillStyle = "#ffd23a";
      g.font = "bold 12px sans-serif";
      const line = "Motorway road works continue  ·  Sunny spells in Britain  ·  New cars seen on the roads  ·  ";
      g.fillText(line + line, 6 - ((t * 38) % 520), H - 7);
    }
    tvTex.update(false);
  };
  drawTv();

  const floors = [];
  const HU0 = -HALL;
  const HU1 = HALL;
  for (let f = 0; f < 3; f++) {
    const K = kit(scene, at, base + f * FLOOR_STEP, yaw);
    const { box, ball } = K;
    const F = { y: base + f * FLOOR_STEP, walk: [], blocks: [], spots: [], tvRooms: [], screens: [] };
    const block = (u, w, su, sw) => F.blocks.push([u - su / 2 - 0.28, u + su / 2 + 0.28, w - sw / 2 - 0.28, w + sw / 2 + 0.28]);
    // A thing that stands on the floor and blocks the way.
    const thing = (mat, u, w, y, su, sy, sw) => {
      box(mat, u, w, y, su, sy, sw);
      block(u, w, su, sw);
    };
    const R = { hall: [HU0, HU1, -HALF_W, HALF_W], lf: [-HALF_U, HU0, -HALF_W, 0], lb: [-HALF_U, HU0, 0, HALF_W], right: [HU1, HALF_U, -HALF_W, HALF_W] };
    for (const r of Object.values(R)) F.walk.push([r[0] + 0.35, r[1] - 0.35, r[2] + 0.35, r[3] - 0.35]);
    F.walk.push([HU0 - 0.5, HU0 + 0.5, -3.95, -3.05], [HU0 - 0.5, HU0 + 0.5, 3.05, 3.95], [HU1 - 0.5, HU1 + 0.5, -0.95, 0.95]);
    // Floors and ceilings: wood in the hall and the big room, tiles or carpet in the others.
    const floorOf = [["wood", "tile", "wood", "wood"], ["wood", "tile", "carpet", "carpet"], ["wood", "carpet", "wood", "carpet"]][f];
    Object.values(R).forEach((r, k) => box(floorOf[k], (r[0] + r[1]) / 2, (r[2] + r[3]) / 2, -0.1, r[1] - r[0], 0.1, r[3] - r[2]));
    box("ceiling", 0, 0, CEIL, HALF_U * 2, 0.1, HALF_W * 2);
    // Walls, with door openings 2.2 m high.
    const wallU = (w, u0, u1, gaps = [], mat = "wall") => {
      let a = u0;
      for (const [g0, g1] of [...gaps, [u1, u1]]) {
        if (g0 > a) box(mat, (a + g0) / 2, w, 0, g0 - a, CEIL, 0.14);
        if (g1 > g0) box(mat, (g0 + g1) / 2, w, 2.2, g1 - g0, CEIL - 2.2, 0.14);
        a = g1;
      }
    };
    const wallW = (u, w0, w1, gaps = [], mat = "wall") => {
      let a = w0;
      for (const [g0, g1] of [...gaps, [w1, w1]]) {
        if (g0 > a) box(mat, u, (a + g0) / 2, 0, 0.14, CEIL, g0 - a);
        if (g1 > g0) box(mat, u, (g0 + g1) / 2, 2.2, 0.14, CEIL - 2.2, g1 - g0);
        a = g1;
      }
    };
    wallU(-HALF_W, -HALF_U, HALF_U);
    wallU(HALF_W, -HALF_U, HALF_U);
    wallW(-HALF_U, -HALF_W, HALF_W);
    wallW(HALF_U, -HALF_W, HALF_W, [], f === 2 ? "feature" : "wall");
    wallW(HU0, -HALF_W, HALF_W, [[-4.2, -2.8], [2.8, 4.2]]);
    wallW(HU1, -HALF_W, HALF_W, [[-1.2, 1.2]]);
    const arch = f === 0 ? [[-9, -6]] : [];
    wallU(0, -HALF_U, HU0, arch);
    if (f === 0) F.walk.push([-8.75, -6.25, -0.5, 0.5]);
    // Windows full of daylight (dark at night: setNight).
    const win = (u, w, wide, alongRoad) => {
      const inn = (k) => (alongRoad ? [u, w - Math.sign(w) * k] : [u - Math.sign(u) * k, w]);
      box("trim", ...inn(0.08), 0.5, alongRoad ? wide + 0.2 : 0.06, 2.0, alongRoad ? 0.06 : wide + 0.2);
      box("sky", ...inn(0.11), 0.6, alongRoad ? wide : 0.05, 1.8, alongRoad ? 0.05 : wide);
      for (let k = 1; k < Math.round(wide / 1.4); k++) {
        const off = -wide / 2 + (k * wide) / Math.round(wide / 1.4);
        const p = alongRoad ? [u + off, inn(0.14)[1]] : [inn(0.14)[0], w + off];
        box("trim", p[0], p[1], 0.6, alongRoad ? 0.06 : 0.05, 1.8, alongRoad ? 0.05 : 0.06);
      }
    };
    win(7.5, -HALF_W, 5, true);
    win(-8.2, -HALF_W, 5, true);
    win(7.5, HALF_W, 5, true);
    win(-7.5, HALF_W, 5, true);
    for (const w of [-3.4, 3.4]) win(-HALF_U, w, 3.6, false);
    if (f !== 2) for (const w of [-3.4, 3.4]) win(HALF_U, w, 3.6, false);
    if (f > 0) win(0, -HALF_W, 3.6, true);
    // Lamps in every ceiling.
    for (const [u, w] of [[0, -3.5], [0, 2], [7.5, -3.3], [7.5, 3.3], [-7.5, -3.5], [-7.5, 3.5]]) {
      box("steel", u, w, CEIL - 0.07, 0.5, 0.07, 0.5);
      box("lamp", u, w, CEIL - 0.11, 0.4, 0.04, 0.4);
    }

    // The stairs: up on the left of the hall's back, down (a railed well) on the right.
    if (f < 2) {
      for (let k = 0; k < 13; k++) box("oak", -1.7, 2.45 + k * 0.32, 0, 1.8, 0.22 * (k + 1), 0.32);
      box("steel", -0.78, 4.5, 0, 0.05, 2.9, 0.05);
      box("trim", -0.78, 4.4, 0.9, 0.06, 0.06, 4.2);
      F.blocks.push([-2.65, -0.7, 2.25, 6.65]);
      F.spots.push({ u: -1.7, w: 1.7, r: 1.2, id: "up", label: "Go upstairs" });
    }
    if (f > 0) {
      box("black", 1.7, 4.45, 0.0, 1.8, 0.02, 4.2);
      for (let k = 0; k < 5; k++) box("oak", 1.7, 2.5 + k * 0.32, 0.02 - 0.03 * k, 1.7, 0.02, 0.3);
      for (const [u, w, su, sw] of [[0.78, 4.45, 0.05, 4.3], [2.62, 4.45, 0.05, 4.3], [1.7, 6.58, 1.9, 0.05]]) box("sky", u, w, 0, su, 1.0, sw);
      F.blocks.push([0.7, 2.65, 2.25, 6.65]);
      F.spots.push({ u: 1.7, w: 1.7, r: 1.2, id: "down", label: "Go downstairs" });
    }

    // Seats and beds: where your eye goes, which way you face, how high.
    const sit = (u, w, look, label = "Sit down") => F.spots.push({ u, w, r: 1.45, id: "sit", label, pose: { u, w, yaw: look, h: 1.12, kind: "sit" } });
    const lie = (u, w, look, label, extra = {}) => F.spots.push({ u, w, r: 1.7, id: "lie", label, pose: { u, w, yaw: look, h: 0.92, kind: "lie", ...extra } });
    const screen = (u, w, y, wide, tall, facePlusU) => {
      const p = MeshBuilder.CreatePlane("homeScreen", { width: wide, height: tall }, scene);
      const [x, z] = at(u, w);
      p.position.set(x, F.y + y + tall / 2, z);
      p.rotation.y = facePlusU ? yaw + Math.PI : yaw;
      p.material = tvMat;
      p.isPickable = false;
      F.screens.push(p);
    };
    const sofa = (u, w, su, sw, back, mat = "sofa") => {
      // (`back`: which side its back is on: "+u", "-u", "+w" or "-w".)
      thing(mat, u, w, 0, su, 0.42, sw);
      const b = { "+u": [u + su / 2 - 0.12, w, 0.24, sw], "-u": [u - su / 2 + 0.12, w, 0.24, sw], "+w": [u, w + sw / 2 - 0.12, su, 0.24], "-w": [u, w - sw / 2 + 0.12, su, 0.24] }[back];
      box(mat, b[0], b[1], 0.42, b[2], 0.48, b[3]);
    };
    const plant = (u, w, tall = 1) => {
      thing("pot", u, w, 0, 0.42, 0.42, 0.42);
      ball("plant", u, w, 0.5 + 0.5 * tall, 0.95, 1.3 * tall);
    };
    const picture = (u, w, wide, mat, alongRoad) => {
      box("black", u, w, 1.3, alongRoad ? wide + 0.1 : 0.04, 1.0, alongRoad ? 0.04 : wide + 0.1);
      const k = alongRoad ? [u, w - Math.sign(w) * 0.03] : [u - Math.sign(u - 0.001) * 0.03, w];
      box(mat, k[0], k[1], 1.35, alongRoad ? wide : 0.02, 0.9, alongRoad ? 0.02 : wide);
    };
    const bed = (u, w, wide, label) => {
      // (Its head against the +u wall; you lie looking back down the room.)
      thing("walnut", u, w, 0, 2.2, 0.3, wide + 0.1);
      box("linen", u, w, 0.3, 2.1, 0.24, wide);
      box("blanket", u - 0.45, w, 0.54, 1.2, 0.05, wide + 0.02);
      box("walnut", u + 1.06, w, 0, 0.1, 1.15, wide + 0.1);
      for (const dw of wide > 1.6 ? [-wide / 4, wide / 4] : [0]) box("linen", u + 0.7, w + dw, 0.54, 0.45, 0.14, 0.7);
      // (Offered from anywhere round the bed.)
      F.spots.push({ u, w, r: 2.3 + wide / 4, id: "lie", label, pose: { u: u + 0.55, w, yaw: -Math.PI / 2, h: 0.92, kind: "lie", sleep: true } });
    };

    if (f === 0) {
      // Hall: the front door, a console table and mirror, a plant, the garage's door at the back.
      box("oak", 0, -HALF_W + 0.09, 0.02, 1.5, 2.5, 0.06);
      box("lamp", 0.5, -HALF_W + 0.14, 1.05, 0.06, 0.4, 0.05);
      F.spots.push({ u: 0, w: -6.0, r: 1.6, id: "outside", label: "Go outside" });
      thing("walnut", -2.45, -5.2, 0, 1.4, 0.85, 0.4);
      box("sky", -2.88, -5.2, 1.1, 0.03, 0.9, 1.0);
      plant(2.3, -6.2, 1.2);
      box("rug", 0, -3.5, 0, 1.8, 0.02, 4.5);
      box("steel", 1.7, HALF_W - 0.09, 0.02, 1.2, 2.2, 0.06);
      F.spots.push({ u: 1.7, w: 5.9, r: 1.5, id: "garage", label: "Open garage" });
      // Living room: a corner sofa facing a big TV, a rug and low table; armchairs by a fire; books, plants, pictures.
      box("rug", 8.6, -2.6, 0, 4.2, 0.02, 4.2);
      sofa(6.0, -2.6, 1.0, 4.4, "-u");
      sofa(8.0, -5.6, 3.0, 1.0, "-w");
      for (const w of [-4.0, -2.6, -1.2]) box("cushion", 5.72, w, 0.46, 0.16, 0.36, 0.5);
      sit(6.25, -3.3, Math.PI / 2);
      sit(6.25, -1.9, Math.PI / 2);
      sit(8.0, -5.4, 0.5);
      thing("walnut", 8.6, -2.6, 0, 1.4, 0.36, 0.8);
      box("book2", 8.4, -2.6, 0.36, 0.3, 0.05, 0.22);
      thing("walnut", HALF_U - 0.4, -2.6, 0, 0.5, 0.5, 3.0);
      box("black", HALF_U - 0.14, -2.6, 0.75, 0.08, 1.45, 2.5);
      screen(HALF_U - 0.19, -2.6, 0.8, 2.4, 1.35, false);
      F.tvRooms.push(R.right);
      box("feature", 7.5, HALF_W - 0.25, 0, 2.6, CEIL, 0.4);
      box("black", 7.5, HALF_W - 0.48, 0.25, 1.5, 0.9, 0.1);
      box("fire", 7.5, HALF_W - 0.52, 0.3, 1.1, 0.45, 0.06);
      sofa(5.9, 4.4, 1.0, 1.0, "-u", "cream");
      sofa(9.1, 4.4, 1.0, 1.0, "+u", "cream");
      sit(6.1, 4.4, 0.9);
      sit(8.9, 4.4, -0.9);
      thing("oak", 7.5, 4.2, 0, 0.7, 0.4, 0.7);
      thing("oak", 3.4, 4.8, 0, 0.36, 2.1, 2.6);
      for (let row = 0; row < 4; row++) for (let k = 0; k < 12; k++) box(["book1", "book2", "book3"][(row + k) % 3], 3.5, 3.7 + k * 0.19, 0.2 + row * 0.5, 0.22, 0.32 + ((k * 7 + row) % 3) * 0.03, 0.14);
      plant(11.3, 6.2, 1.3);
      plant(3.7, -6.3, 1.1);
      picture(HALF_U - 0.09, 3.4, 1.6, "art", false);
      // Kitchen: units along two walls, a hob, a sink, a tall fridge, an island with two stools.
      thing("cupboard", -7.6, -6.62, 0, 7.8, 0.88, 0.62);
      box("counter", -7.6, -6.6, 0.88, 7.9, 0.05, 0.68);
      box("steel", -6, -6.6, 0.93, 0.7, 0.02, 0.5);
      box("steel", -9, -6.55, 0.9, 0.8, 0.04, 0.45);
      box("steel", -9, -6.8, 0.94, 0.04, 0.3, 0.04);
      thing("steel", -11.5, -1.0, 0, 0.8, 2.0, 0.9);
      F.spots.push({ u: -10.7, w: -1.3, r: 1.3, id: "snack", label: "Have a snack" });
      thing("cupboard", -11.62, -3.6, 0, 0.62, 0.88, 3.6);
      box("counter", -11.6, -3.6, 0.88, 0.68, 0.05, 3.7);
      thing("cupboard", -7.4, -3.3, 0, 2.6, 0.9, 1.0);
      box("counter", -7.4, -3.3, 0.9, 2.8, 0.05, 1.2);
      for (const u of [-8.0, -6.8]) {
        box("steel", u, -2.4, 0, 0.06, 0.66, 0.06);
        box("black", u, -2.4, 0.66, 0.4, 0.06, 0.4);
        sit(u, -2.3, Math.PI);
      }
      box("pot", -7.4, -3.3, 0.95, 0.3, 0.12, 0.3);
      for (const [du, m] of [[-0.08, "red"], [0.08, "cushion"], [0, "plant"]]) ball(m, -7.4 + du, -3.3 + du, 1.1, 0.13);
      // Dining room: a long table and six chairs, a sideboard, a picture.
      thing("oak", -7.5, 3.6, 0.7, 3.2, 0.07, 1.2);
      for (const du of [-1.4, 1.4]) for (const dw of [-0.45, 0.45]) box("oak", -7.5 + du, 3.6 + dw, 0, 0.09, 0.7, 0.09);
      for (const du of [-1.0, 0, 1.0]) for (const sgn of [-1, 1]) {
        box("sofa", -7.5 + du, 3.6 + sgn * 1.0, 0.42, 0.46, 0.07, 0.46);
        box("sofa", -7.5 + du, 3.6 + sgn * 1.2, 0.49, 0.46, 0.5, 0.06);
        sit(-7.5 + du, 3.6 + sgn * 1.05, sgn > 0 ? Math.PI : 0);
      }
      block(-7.5, 3.6, 3.2, 2.9);
      thing("walnut", -7.5, 6.6, 0, 2.4, 0.9, 0.5);
      picture(-7.5, HALF_W - 0.09, 1.6, "art2", true);
      plant(-11.3, 6.2, 1.2);
    } else if (f === 1) {
      // Landing: a bench and a plant.
      sofa(-2.5, -4.5, 0.7, 1.8, "-u", "cream");
      sit(-2.3, -4.5, Math.PI / 2);
      plant(2.3, -6.2, 1.1);
      box("rug", 0, -3.2, 0, 1.8, 0.02, 4);
      // Main bedroom: a big bed, a TV at its foot, a wardrobe wall, an armchair, a dressing table.
      bed(10.7, 0, 2.2, "Lie down");
      for (const dw of [-1.6, 1.6]) {
        thing("walnut", 11.5, dw, 0, 0.5, 0.5, 0.5);
        box("lamp", 11.5, dw, 0.5, 0.2, 0.3, 0.2);
      }
      box("rug", 8.6, 0, 0, 2.6, 0.02, 4);
      thing("walnut", 5.2, 0, 0, 0.5, 0.6, 2.2);
      box("black", 5.0, 0, 0.75, 0.08, 1.1, 1.9);
      screen(5.06, 0, 0.8, 1.8, 1.0, true);
      F.tvRooms.push(R.right);
      thing("cupboard", 7.5, HALF_W - 0.45, 0, 6.5, 2.4, 0.7);
      for (let k = 0; k < 5; k++) box("steel", 4.9 + k * 1.3, HALF_W - 0.82, 0.9, 0.03, 0.5, 0.03);
      sofa(4.3, -5.5, 1.0, 1.0, "-u", "cream");
      sit(4.5, -5.5, 1.2);
      thing("oak", 9.5, -6.5, 0, 1.6, 0.78, 0.5);
      box("sky", 9.5, -6.85, 1.0, 1.0, 0.8, 0.03);
      picture(HU1 + 0.09, 4.0, 1.4, "art", false);
      // Bathroom: a bath you can lie in, a shower, a basin and mirror, a loo.
      thing("linen", -9.5, -6.2, 0, 2.0, 0.6, 0.95);
      box("water", -9.5, -6.2, 0.5, 1.8, 0.06, 0.75);
      lie(-8.9, -6.1, -Math.PI / 2, "Have a bath", { h: 0.75 });
      box("sky", -11.3, -1.2, 0, 0.05, 2.2, 1.4);
      box("sky", -10.6, -0.5, 0, 1.4, 2.2, 0.05);
      box("steel", -11.8, -0.4, 2.0, 0.06, 0.06, 0.3);
      F.blocks.push([-12, -9.85, -2.0, 0]);
      thing("cupboard", -5.6, -6.6, 0, 1.6, 0.85, 0.55);
      box("linen", -5.6, -6.6, 0.85, 0.6, 0.08, 0.4);
      box("sky", -5.6, -6.88, 1.1, 1.3, 0.9, 0.03);
      thing("linen", -11.5, -4.2, 0, 0.7, 0.42, 0.45);
      box("linen", -11.82, -4.2, 0.42, 0.14, 0.45, 0.45);
      sit(-11.4, -4.2, Math.PI / 2, "Sit down");
      box("rug", -8, -3.5, 0, 1.6, 0.02, 1.0);
      // Second bedroom: a bed, a desk and chair, shelves.
      bed(-4.25, 1.3, 1.5, "Lie down");
      thing("oak", -10.5, 6.5, 0.7, 1.8, 0.06, 0.7);
      for (const du of [-0.8, 0.8]) box("oak", -10.5 + du, 6.5, 0, 0.07, 0.7, 0.6);
      box("black", -10.5, 6.75, 0.78, 0.7, 0.45, 0.04);
      box("sofa", -10.5, 5.6, 0.42, 0.46, 0.07, 0.46);
      box("sofa", -10.5, 5.38, 0.49, 0.46, 0.5, 0.06);
      sit(-10.5, 5.6, 0);
      block(-10.5, 6.2, 1.8, 1.5);
      thing("oak", -11.75, 2.2, 0, 0.36, 1.9, 1.8);
      for (let row = 0; row < 4; row++) for (let k = 0; k < 8; k++) box(["book1", "book2", "book3"][(row + k) % 3], -11.65, 1.5 + k * 0.19, 0.2 + row * 0.45, 0.22, 0.3, 0.14);
      box("rug", -7.5, 2.4, 0, 2.4, 0.02, 1.8);
    } else {
      // Top landing: a window seat.
      sofa(0, -6.4, 2.4, 0.8, "-w", "cream");
      sit(0, -6.2, 0);
      plant(2.3, 1.2, 1.2);
      // Cinema: a screen the size of the wall, two rows of big seats, dark walls.
      box("black", HALF_U - 0.12, 0, 0.45, 0.06, 2.3, 7.4);
      screen(HALF_U - 0.17, 0, 0.5, 7.2, 2.2, false);
      F.tvRooms.push(R.right);
      box("carpet", 7.5, 0, 0, 8.8, 0.02, 13);
      for (const [u, raise] of [[8.1, 0], [5.7, 0.25]]) {
        if (raise) box("walnut", u, 0, 0, 2.0, raise, 8);
        for (const w of [-2.4, 0, 2.4]) {
          box("red", u, w, raise, 1.0, 0.42, 1.6);
          box("red", u - 0.42, w, raise + 0.42, 0.22, 0.6, 1.6);
          for (const dw of [-0.86, 0.86]) box("black", u, w + dw, raise + 0.3, 1.0, 0.3, 0.14);
          F.spots.push({ u: u + 0.1, w, r: 1.5, id: "sit", label: "Sit down", pose: { u: u + 0.05, w, yaw: Math.PI / 2, h: 1.15 + raise, kind: "sit" } });
        }
      }
      F.blocks.push([7.3, 8.9, -3.5, 3.5], [4.5, 6.9, -4.2, 4.2]);
      // Gym: a running machine, a weights bench you can lie on, a rack of weights, a mirror wall.
      box("sky", -7.5, -HALF_W + 0.1, 0.3, 6, 2.2, 0.03);
      thing("black", -10.2, -3.6, 0, 0.8, 0.2, 1.9);
      box("steel", -10.2, -4.5, 0.2, 0.7, 1.1, 0.06);
      thing("black", -6.5, -2.0, 0.36, 0.5, 0.1, 1.5);
      for (const dw of [-0.6, 0.6]) box("steel", -6.5, -2.0 + dw, 0, 0.4, 0.36, 0.06);
      for (const du of [-0.55, 0.55]) box("steel", -6.5 + du, -2.5, 0, 0.05, 1.1, 0.05);
      box("steel", -6.5, -2.5, 1.08, 1.7, 0.04, 0.04);
      for (const du of [-0.75, 0.75]) box("black", -6.5 + du, -2.5, 0.93, 0.06, 0.34, 0.34);
      lie(-6.5, -1.85, 0, "Lie on the bench", { h: 0.7 });
      thing("steel", -4.2, -6.4, 0, 1.4, 0.9, 0.5);
      for (let k = 0; k < 5; k++) box("black", -4.7 + k * 0.25, -6.4, 0.9, 0.16, 0.16, 0.36);
      box("rug", -8.4, -1.4, 0, 1.6, 0.02, 0.7);
      // Study: a desk with a screen, a chair, a sofa, shelves, a picture.
      thing("walnut", -8, 6.3, 0.72, 2.2, 0.06, 0.9);
      for (const du of [-1.0, 1.0]) box("walnut", -8 + du, 6.3, 0, 0.08, 0.72, 0.8);
      box("black", -8, 6.6, 0.8, 0.9, 0.55, 0.05);
      box("sky", -8, 6.56, 0.84, 0.82, 0.47, 0.02);
      box("black", -8, 5.4, 0.42, 0.5, 0.08, 0.5);
      box("black", -8, 5.16, 0.5, 0.5, 0.6, 0.07);
      sit(-8, 5.4, 0);
      block(-8, 6.0, 2.2, 1.6);
      sofa(-4.0, 1.5, 1.0, 2.2, "+u");
      sit(-4.2, 1.5, -Math.PI / 2);
      thing("oak", -11.75, 3.5, 0, 0.36, 2.1, 3.4);
      for (let row = 0; row < 4; row++) for (let k = 0; k < 16; k++) box(["book1", "book2", "book3"][(row * 2 + k) % 3], -11.65, 2.0 + k * 0.19, 0.2 + row * 0.5, 0.22, 0.32, 0.14);
      picture(-5.5, 0.09, 1.4, "art2", true);
      box("rug", -7.5, 3.2, 0, 2.6, 0.02, 2);
    }

    F.meshes = K.merge(mats, `homeIn${f}`);
    // Lit by its own lamps only (never the sun), and drawn only while you're on this floor.
    F.lights = [[-7.5, 0], [0, 0], [7.5, 0]].map(([u, w], k) => {
      const [lx, lz] = at(u, w);
      const light = new PointLight(`homeLight${f}${k}`, new Vector3(lx, F.y + CEIL - 1.0, lz), scene);
      light.diffuse = rgb(1, 0.94, 0.84);
      light.intensity = f === 2 && k === 2 ? 5 : 12;
      light.range = 15;
      light.includedOnlyMeshes = F.meshes;
      light.setEnabled(false);
      return light;
    });
    for (const m of [...F.meshes, ...F.screens]) m.setEnabled(false);
    for (const m of F.meshes) m.material.fogEnabled = false;
    floors.push(F);
  }

  const st = { on: false, f: 0, u: 0, w: -5.4, yaw: 0, pitch: 0, pose: null, lookYaw: 0, lookPitch: 0 };
  const show = (f, on) => {
    for (const m of [...floors[f].meshes, ...floors[f].screens]) m.setEnabled(on);
    for (const l of floors[f].lights) l.setEnabled(on);
  };
  const goTo = (f, u, w, look) => {
    show(st.f, false);
    st.f = f;
    st.u = u;
    st.w = w;
    st.yaw = look;
    st.pitch = 0;
    st.pose = null;
    show(f, true);
  };
  const inRect = (r, u, w) => u > r[0] && u < r[1] && w > r[2] && w < r[3];
  const free = (u, w) => {
    const F = floors[st.f];
    return F.walk.some((r) => inRect(r, u, w)) && !F.blocks.some((r) => inRect(r, u, w));
  };
  const tvHere = () => floors[st.f].tvRooms.some((r) => inRect(r, st.pose ? st.pose.u : st.u, st.pose ? st.pose.w : st.w));
  return {
    meshes: floors.flatMap((F) => F.meshes),
    get on() {
      return st.on;
    },
    get floor() {
      return st.f;
    },
    // Come in: just inside the front door, facing down the hall.
    enter() {
      st.on = true;
      goTo(0, 0, -5.6, 0);
    },
    leave() {
      st.on = false;
      st.pose = null;
      show(st.f, false);
    },
    // (For tests: stand somewhere on a floor, looking a given way.)
    _go: goTo,
    // Windows go dark at night.
    setNight(n) {
      const d = 1 - n;
      mats.sky.emissiveColor.set(0.04 + 0.71 * d, 0.06 + 0.84 * d, 0.14 + 0.96 * d);
    },
    // Each frame: the stick walks (up and down) and turns (sideways); sitting or lying, it looks about.
    update(dt, stickX, stickY) {
      if (tv.on && tvHere()) {
        tv.t += dt;
        if ((tv.due -= dt) <= 0) {
          tv.due = 0.1;
          drawTv();
        }
      }
      if (st.pose) {
        st.lookYaw = Math.max(-1.5, Math.min(1.5, st.lookYaw + stickX * 1.6 * dt));
        st.lookPitch = Math.max(-0.7, Math.min(0.9, st.lookPitch - stickY * 1.1 * dt));
        return;
      }
      st.yaw += stickX * 1.9 * dt;
      const step = -stickY * 2.6 * dt;
      const du = Math.sin(st.yaw) * step;
      const dw = Math.cos(st.yaw) * step;
      if (free(st.u + du, st.w + dw)) {
        st.u += du;
        st.w += dw;
      } else if (free(st.u + du, st.w)) st.u += du;
      else if (free(st.u, st.w + dw)) st.w += dw;
    },
    // What you can do right now: up to three [{ id, label }].
    actions() {
      const out = [];
      if (st.pose) {
        out.push({ id: "stand", label: st.pose.kind === "lie" ? "Get up" : "Stand up" });
        if (st.pose.sleep) out.push({ id: "sleep", label: "Sleep until morning" });
      } else {
        const near = floors[st.f].spots
          .map((p, i) => ({ p, i, d: Math.hypot(p.u - st.u, p.w - st.w) }))
          .filter((o) => o.d < o.p.r)
          .sort((a, b) => a.d - b.d)
          .slice(0, 2);
        for (const o of near) out.push({ id: `spot:${o.i}`, label: o.p.label });
      }
      if (tvHere()) {
        if (out.length < 3) out.push({ id: "tv", label: tv.on ? "TV off" : "TV on" });
        if (tv.on && out.length < 3) out.push({ id: "channel", label: `Next channel (${CHANNELS[tv.channel]})` });
      }
      return out;
    },
    // Do one. Returns what main.js must do about it, if anything:
    // "outside", "garage", "sleep", or { toast }.
    act(id) {
      if (id === "stand") {
        st.pose = null;
        return null;
      }
      if (id === "sleep") return "sleep";
      if (id === "tv") {
        tv.on = !tv.on;
        drawTv();
        return null;
      }
      if (id === "channel") {
        tv.channel = (tv.channel + 1) % CHANNELS.length;
        drawTv();
        return null;
      }
      const p = floors[st.f].spots[Number(id.split(":")[1])];
      if (!p) return null;
      if (p.id === "outside" || p.id === "garage") return p.id;
      if (p.id === "snack") return { toast: "You had a snack" };
      if (p.id === "up") goTo(st.f + 1, 1.7, 1.5, Math.PI);
      else if (p.id === "down") goTo(st.f - 1, -1.7, 1.5, Math.PI);
      else if (p.pose) {
        st.pose = p.pose;
        st.lookYaw = 0;
        st.lookPitch = p.pose.kind === "lie" ? 0.25 : 0;
      }
      return null;
    },
    // Your eye, and a point one metre ahead of it.
    view() {
      const F = floors[st.f];
      const P = st.pose;
      const [x, z] = at(P ? P.u : st.u, P ? P.w : st.w);
      const look = P ? P.yaw + st.lookYaw : st.yaw;
      const pitch = P ? st.lookPitch : st.pitch;
      const fu = Math.sin(look) * Math.cos(pitch);
      const fw = Math.cos(look) * Math.cos(pitch);
      const y = F.y + (P ? P.h : EYE);
      return { eye: [x, y, z], ahead: [x + s.tx * fu + s.nx * fw, y + Math.sin(pitch), z + s.tz * fu + s.nz * fw] };
    },
  };
}
