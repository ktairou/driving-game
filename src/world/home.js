import { Mesh, MeshBuilder, PointLight, Vector3, Vector4 } from "@babylonjs/core";
import { HOME, ROAD_HALF_WIDTH, SPAWN } from "./layout.js";
import { plainMaterial, surfaceMaterial, rgb } from "./materials.js";
import { inTown } from "./road.js";
import { lerp, smoothstep } from "../noise.js";

// Your house: a plot beside a road just outside Kingsford, with a drive, a
// house and a garage. The game starts with your car on the drive; stopped
// there you can open the garage (main.js), and the map can take you home.
//
// Like a fuel station it has its own frame: u runs along the road, w away
// from it on the plot's side. Its place is frozen in layout.js (HOME: the
// road and the sample along it), found by searchHome below.

const EDGE = ROAD_HALF_WIDTH + 0.3; // the plot starts at the road edge
const PLOT_U = 15; // half its length along the road
const PLOT_W = 26; // how far back it goes
const BLEND = 10; // metres of ground eased from the plot's level back to nature
const DRIVE_U = -7; // the drive's middle, along the road (the garage is at its far end)
const DRIVE_HALF = 3.2;
const PARK_W = 6.5; // where your car stands on the drive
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


const BRICK = 2.4; // metres of wall one repeat of the brick picture covers
const INSIDE_DOWN = 60; // the rooms are built this far under the plot (only ever seen from inside)
const ROOM = { u: 5.2, w: 3.6, h: 2.75 }; // half sizes along and across, and the ceiling's height
const EYE = 1.62;
const DOOR_REACH = 3.2; // within this of the front door you can go in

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
    groups,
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

// The house, garage, drive and garden; and, far below, its rooms.
export function buildHome(scene, world, colliders, s) {
  const yaw = Math.atan2(s.tx, s.tz); // a box's own z runs along the road
  const K = kit(scene, s.at, s.y, yaw);
  const mats = {
    brick: surfaceMaterial(scene, "homeBrick", "brick", { tile: 1 }),
    plaster: surfaceMaterial(scene, "homePlaster", "plaster", { tile: 1, tint: rgb(0.93, 0.9, 0.84) }),
    roof: plainMaterial(scene, "homeRoof", rgb(0.2, 0.2, 0.23), { roughness: 0.75 }),
    trim: plainMaterial(scene, "homeTrim", rgb(0.94, 0.94, 0.92), { roughness: 0.6 }),
    door: plainMaterial(scene, "homeDoor", rgb(0.07, 0.2, 0.3), { roughness: 0.4 }),
    garage: plainMaterial(scene, "homeGarageDoor", rgb(0.3, 0.32, 0.35), { metallic: 0.3, roughness: 0.5 }),
    // (Dark by day; main.js lights the windows at dusk.)
    glass: plainMaterial(scene, "homeGlass", rgb(0.12, 0.17, 0.22), { metallic: 0.7, roughness: 0.12 }),
    drive: surfaceMaterial(scene, "homeDrive", "pavers", { tile: 1 }),
    lawn: surfaceMaterial(scene, "homeLawn", "grass", { tile: 1 }),
    soil: plainMaterial(scene, "homeSoil", rgb(0.2, 0.14, 0.1), { roughness: 1 }),
    hedge: plainMaterial(scene, "homeHedge", rgb(0.09, 0.2, 0.08), { roughness: 1 }),
    bush: plainMaterial(scene, "homeBush", rgb(0.13, 0.28, 0.11), { roughness: 1 }),
    red: plainMaterial(scene, "homeRed", rgb(0.75, 0.1, 0.1), { roughness: 0.6 }),
    yellow: plainMaterial(scene, "homeYellow", rgb(0.92, 0.75, 0.15), { roughness: 0.8 }),
    pink: plainMaterial(scene, "homePink", rgb(0.88, 0.4, 0.6), { roughness: 0.8 }),
    metal: plainMaterial(scene, "homeMetal", rgb(0.12, 0.12, 0.13), { metallic: 0.5, roughness: 0.5 }),
    lamp: plainMaterial(scene, "homeLamp", rgb(0.9, 0.88, 0.8), { roughness: 0.3 }),
  };
  const W0 = EDGE; // the road edge
  const { box, ball } = K;

  // The lawn over the whole plot, and the drive of pavers from the road to the garage.
  box("lawn", 0, W0 + PLOT_W / 2 + 0.6, 0.0, PLOT_U * 2 - 1.6, 0.05, PLOT_W - 3, 3);
  box("drive", DRIVE_U, W0 + 9.2, 0.03, DRIVE_HALF * 2, 0.06, 18.4, 2);

  // The garage at the end of the drive: plastered, with a panelled door and a flat roof with a white edge.
  const GW = W0 + 21.5;
  box("plaster", DRIVE_U, GW, 0, 7.6, 3.0, 6.4, 3);
  box("trim", DRIVE_U, GW, 3.0, 8.0, 0.22, 6.8);
  box("roof", DRIVE_U, GW, 3.2, 7.7, 0.08, 6.5);
  box("trim", DRIVE_U, GW - 3.22, 0.05, 5.9, 2.55, 0.1);
  for (let k = 0; k < 4; k++) box("garage", DRIVE_U, GW - 3.28, 0.12 + k * 0.6, 5.6, 0.54, 0.08);
  box("lamp", DRIVE_U, GW - 3.3, 2.7, 0.5, 0.12, 0.14);

  // The house: two floors of brick, white corner strips, a slate roof with eaves, a chimney.
  const HU = 6.5;
  const HW = W0 + 19;
  const HALF_U = 5.5;
  const HALF_W = 4;
  box("brick", HU, HW, 0, HALF_U * 2, 5.6, HALF_W * 2, BRICK);
  box("trim", HU, HW, 0, HALF_U * 2 + 0.1, 0.35, HALF_W * 2 + 0.1); // a pale plinth round the bottom
  box("trim", HU, HW, 2.75, HALF_U * 2 + 0.08, 0.14, HALF_W * 2 + 0.08); // and a band between the floors
  for (const sgn of [-1, 1]) {
    const m = box("roof", HU, HW + sgn * 2.3, 5.45, HALF_U * 2 + 1.2, 0.26, 5.7);
    // (Leaning down from the ridge: a roll about the box's own long axis.
    // Its own x points away from the road on one side of it, towards on the other.)
    m.rotation.z = -sgn * s.side * 0.5;
    m.position.y += 1.25;
  }
  box("brick", HU, HW, 5.6, HALF_U * 2, 1.15, 3.6, BRICK); // the gable ends, under the ridge
  box("brick", HU, HW, 6.7, HALF_U * 2, 0.5, 1.6, BRICK);
  box("roof", HU, HW, 7.05, HALF_U * 2 + 1.2, 0.3, 0.8);
  box("brick", HU + 3.4, HW + 1.3, 6.0, 0.9, 2.5, 0.9, BRICK);
  box("trim", HU + 3.4, HW + 1.3, 8.5, 1.05, 0.14, 1.05);

  // Windows: a white frame, the glass, a bar across and down it, and a sill.
  const windowAt = (u, w, y, wide, tall, alongRoad) => {
    const [su, sw] = alongRoad ? [wide, 0.1] : [0.1, wide];
    const grow = (k) => (alongRoad ? [su + k, sw] : [su, sw + k]);
    box("trim", u, w, y - 0.1, ...[grow(0.24)[0], tall + 0.24, grow(0.24)[1]]);
    const out = alongRoad ? [u, w + Math.sign(w - HW) * 0.04] : [u + Math.sign(u - HU) * 0.04, w];
    box("glass", out[0], out[1], y, su === 0.1 ? 0.1 : wide, tall, sw === 0.1 ? 0.1 : wide);
    const bar = alongRoad ? [u, w + Math.sign(w - HW) * 0.07] : [u + Math.sign(u - HU) * 0.07, w];
    box("trim", bar[0], bar[1], y + tall / 2 - 0.03, alongRoad ? wide : 0.1, 0.06, alongRoad ? 0.1 : wide);
    box("trim", bar[0], bar[1], y, alongRoad ? 0.06 : 0.1, tall, alongRoad ? 0.1 : 0.06);
    const sill = alongRoad ? [u, w + Math.sign(w - HW) * 0.1] : [u + Math.sign(u - HU) * 0.1, w];
    box("trim", sill[0], sill[1], y - 0.2, alongRoad ? wide + 0.4 : 0.26, 0.1, alongRoad ? 0.26 : wide + 0.4);
  };
  const FRONT = HW - HALF_W;
  const BACK = HW + HALF_W;
  for (const [u, y] of [[HU + 2.7, 0.95], [HU - 4.0, 0.95], [HU + 2.7, 3.45], [HU - 1.2, 3.45], [HU - 4.0, 3.45]]) windowAt(u, FRONT, y, 1.7, 1.45, true);
  for (const [u, y] of [[HU + 2.7, 0.95], [HU - 2.7, 0.95], [HU + 2.7, 3.45], [HU - 2.7, 3.45]]) windowAt(u, BACK, y, 1.7, 1.45, true);
  for (const sgn of [-1, 1]) for (const y of [0.95, 3.45]) windowAt(HU + sgn * HALF_U, HW, y, 1.5, 1.45, false);

  // The front door under a porch: a step, two posts, a little roof, a lamp beside it.
  const DOOR_U = HU - 1.2;
  box("trim", DOOR_U, FRONT - 0.03, 0, 1.5, 2.45, 0.1);
  box("door", DOOR_U, FRONT - 0.08, 0.1, 1.14, 2.2, 0.1);
  box("lamp", DOOR_U + 0.38, FRONT - 0.15, 1.1, 0.06, 0.16, 0.06); // the handle
  box("glass", DOOR_U, FRONT - 0.14, 1.55, 0.6, 0.5, 0.05);
  box("trim", DOOR_U, FRONT - 0.9, 0, 2.6, 0.2, 1.8);
  for (const du of [-1.15, 1.15]) box("trim", DOOR_U + du, FRONT - 1.6, 0.2, 0.16, 2.4, 0.16);
  box("roof", DOOR_U, FRONT - 0.95, 2.6, 2.9, 0.16, 2.0);
  box("trim", DOOR_U, FRONT - 0.95, 2.5, 2.7, 0.1, 1.8);
  box("lamp", DOOR_U - 1.0, FRONT - 0.1, 1.9, 0.2, 0.3, 0.16);

  // A path of pavers from the drive to the porch; flower beds under the front
  // windows; round bushes by the porch and in the corners; a lamp post by the drive.
  const pathU0 = DRIVE_U + DRIVE_HALF;
  box("drive", (pathU0 + DOOR_U + 1.3) / 2, FRONT - 2.4, 0.03, DOOR_U + 1.3 - pathU0, 0.05, 1.3, 2);
  for (const [u0, u1] of [[HU - 5.3, HU - 2.7], [HU + 0.4, HU + 5.3]]) {
    box("soil", (u0 + u1) / 2, FRONT - 0.55, 0.02, u1 - u0, 0.14, 0.9);
    for (let u = u0 + 0.3, k = 0; u < u1 - 0.2; u += 0.42, k++) {
      box("bush", u, FRONT - 0.55 + ((k % 2) - 0.5) * 0.3, 0.12, 0.2, 0.26, 0.2);
      ball(["red", "yellow", "pink"][k % 3], u, FRONT - 0.55 + ((k % 2) - 0.5) * 0.3, 0.46, 0.22);
    }
  }
  for (const [u, w, d] of [[DOOR_U - 2.0, FRONT - 1.7, 1.0], [DOOR_U + 2.0, FRONT - 1.7, 1.0], [PLOT_U - 2.6, W0 + 5, 1.8], [PLOT_U - 3.2, W0 + PLOT_W - 3, 2.2], [-PLOT_U + 2.4, W0 + PLOT_W - 3, 2.0]]) ball("bush", u, w, d * 0.36, d, 0.8);
  const LAMP_U = DRIVE_U + DRIVE_HALF + 0.9;
  box("metal", LAMP_U, W0 + 3.4, 0, 0.12, 2.4, 0.12);
  box("lamp", LAMP_U, W0 + 3.4, 2.4, 0.34, 0.4, 0.34);
  box("metal", LAMP_U, W0 + 3.4, 2.8, 0.44, 0.06, 0.44);

  // The hedge round the plot (open at the drive), and a red post box by the road.
  const hedge = (u0, u1, w0, w1) => box("hedge", (u0 + u1) / 2, (w0 + w1) / 2, 0, Math.max(0.8, u1 - u0), 1.0, Math.max(0.8, w1 - w0));
  hedge(-PLOT_U, DRIVE_U - DRIVE_HALF - 0.6, W0 + 1.4, W0 + 2.2);
  hedge(DRIVE_U + DRIVE_HALF + 0.6, PLOT_U, W0 + 1.4, W0 + 2.2);
  hedge(-PLOT_U, -PLOT_U + 0.8, W0 + 1.4, W0 + PLOT_W);
  hedge(PLOT_U - 0.8, PLOT_U, W0 + 1.4, W0 + PLOT_W);
  hedge(-PLOT_U, PLOT_U, W0 + PLOT_W - 0.8, W0 + PLOT_W);
  box("red", DRIVE_U + DRIVE_HALF + 1.4, W0 + 0.7, 0, 0.42, 1.2, 0.42);
  box("metal", DRIVE_U + DRIVE_HALF + 1.4, W0 + 0.7, 1.2, 0.48, 0.06, 0.48);

  const meshes = K.merge(mats, "home");
  for (const m of meshes) m.receiveShadows = true;
  // Solid: the house, the garage, the porch posts' line, and the hedges.
  const solid = (u, w, hu, hw) => {
    const [x, z] = s.at(u, w);
    colliders.addBox(x, z, hw, hu, yaw);
  };
  solid(HU, HW, HALF_U, HALF_W);
  solid(DRIVE_U, GW, 3.8, 3.2);
  solid((-PLOT_U + DRIVE_U - DRIVE_HALF - 0.6) / 2, W0 + 1.8, (DRIVE_U - DRIVE_HALF - 0.6 + PLOT_U) / 2, 0.4);
  solid((DRIVE_U + DRIVE_HALF + 0.6 + PLOT_U) / 2, W0 + 1.8, (PLOT_U - DRIVE_U - DRIVE_HALF - 0.6) / 2, 0.4);
  solid(-PLOT_U + 0.4, W0 + PLOT_W / 2 + 0.7, 0.4, PLOT_W / 2 - 0.7);
  solid(PLOT_U - 0.4, W0 + PLOT_W / 2 + 0.7, 0.4, PLOT_W / 2 - 0.7);
  solid(0, W0 + PLOT_W - 0.4, PLOT_U, 0.4);
  const [lx, lz] = s.at(LAMP_U, W0 + 3.4);
  colliders.addCircle(lx, lz, 0.12);

  // Where you stand to go in (on the porch step), and where you come out.
  const [dx, dz] = s.at(DOOR_U, FRONT - 1.1);
  const door = { x: dx, z: dz, heading: Math.atan2(-s.nx, -s.nz) };
  const inside = buildInside(scene, s, yaw);
  return {
    meshes,
    casters: meshes.filter((m) => !/drive|lawn|soil/.test(m.name)),
    glass: mats.glass,
    lamp: mats.lamp,
    door,
    inside,
    nearDoor: (x, z) => Math.hypot(x - door.x, z - door.z) < DOOR_REACH,
  };
}

// The inside: one big room (sitting room at one end, dining table and kitchen
// at the other), built far under the plot where nothing else can be seen, lit
// by its own lamp. You walk about in it looking through your own eyes.
function buildInside(scene, s, yaw) {
  const y0 = s.y - INSIDE_DOWN;
  const [ox, oz] = s.at(0, EDGE + PLOT_W / 2);
  const at = (u, w) => [ox + s.tx * u + s.nx * w, oz + s.tz * u + s.nz * w];
  const K = kit(scene, at, y0, yaw);
  const { box, ball } = K;
  const c = (r, g, b, o) => plainMaterial(scene, "homeIn", rgb(r, g, b), o);
  const mats = {
    floor: c(0.5, 0.36, 0.22, { roughness: 0.45 }),
    wall: c(0.9, 0.87, 0.8, { roughness: 0.95 }),
    ceiling: c(0.95, 0.95, 0.94, { roughness: 1 }),
    trim: c(0.96, 0.96, 0.95, { roughness: 0.6 }),
    sofa: c(0.2, 0.32, 0.42, { roughness: 0.95 }),
    cushion: c(0.85, 0.6, 0.2, { roughness: 0.95 }),
    wood: c(0.36, 0.23, 0.13, { roughness: 0.5 }),
    rug: c(0.62, 0.2, 0.18, { roughness: 1 }),
    black: c(0.03, 0.03, 0.04, { metallic: 0.6, roughness: 0.2 }),
    steel: c(0.7, 0.72, 0.75, { metallic: 0.8, roughness: 0.3 }),
    counter: c(0.2, 0.2, 0.22, { roughness: 0.3 }),
    cupboard: c(0.85, 0.86, 0.84, { roughness: 0.5 }),
    plant: c(0.12, 0.34, 0.14, { roughness: 1 }),
    pot: c(0.72, 0.4, 0.26, { roughness: 0.9 }),
    book1: c(0.6, 0.15, 0.15, { roughness: 0.8 }),
    book2: c(0.15, 0.3, 0.55, { roughness: 0.8 }),
    book3: c(0.8, 0.7, 0.3, { roughness: 0.8 }),
    door: c(0.07, 0.2, 0.3, { roughness: 0.4 }),
    // (These three glow by themselves: the windows' daylight, the picture on the TV, the lamps.)
    sky: c(0.55, 0.72, 0.9, { roughness: 1 }),
    screen: c(0.1, 0.25, 0.45, { roughness: 0.2 }),
    lamp: c(1, 0.95, 0.8, { roughness: 0.5 }),
    art: c(0.85, 0.45, 0.25, { roughness: 0.9 }),
  };
  mats.sky.emissiveColor = rgb(0.75, 0.9, 1.1);
  mats.screen.emissiveColor = rgb(0.15, 0.4, 0.8);
  mats.lamp.emissiveColor = rgb(1.6, 1.4, 1.0);
  const { u: RU, w: RW, h: RH } = ROOM;
  // Floor, ceiling, walls (the road side is w = -RW: the front door is in it).
  box("floor", 0, 0, -0.1, RU * 2, 0.1, RW * 2);
  box("ceiling", 0, 0, RH, RU * 2, 0.1, RW * 2);
  box("wall", 0, -RW - 0.05, 0, RU * 2, RH, 0.1);
  box("wall", 0, RW + 0.05, 0, RU * 2, RH, 0.1);
  box("wall", -RU - 0.05, 0, 0, 0.1, RH, RW * 2);
  box("wall", RU + 0.05, 0, 0, 0.1, RH, RW * 2);
  for (const [u, w, su, sw] of [[0, -RW + 0.03, RU * 2, 0.06], [0, RW - 0.03, RU * 2, 0.06], [-RU + 0.03, 0, 0.06, RW * 2], [RU - 0.03, 0, 0.06, RW * 2]]) box("trim", u, w, 0, su, 0.12, sw);
  // The front door (the way out), and windows full of daylight.
  const DOOR_U = -1.2;
  box("trim", DOOR_U, -RW + 0.04, 0, 1.4, 2.3, 0.08);
  box("door", DOOR_U, -RW + 0.08, 0.02, 1.1, 2.15, 0.06);
  box("lamp", DOOR_U + 0.38, -RW + 0.13, 1.05, 0.06, 0.14, 0.05);
  const win = (u, w, wide, alongRoad) => {
    box("trim", u, w, 0.85, alongRoad ? wide + 0.2 : 0.08, 1.6, alongRoad ? 0.08 : wide + 0.2);
    const k = alongRoad ? [u, w - Math.sign(w) * 0.03] : [u - Math.sign(u) * 0.03, w];
    box("sky", k[0], k[1], 0.95, alongRoad ? wide : 0.06, 1.4, alongRoad ? 0.06 : wide);
    const b = alongRoad ? [u, w - Math.sign(w) * 0.06] : [u - Math.sign(u) * 0.06, w];
    box("trim", b[0], b[1], 0.95, alongRoad ? 0.06 : 0.05, 1.4, alongRoad ? 0.05 : 0.06);
    box("trim", b[0], b[1], 1.62, alongRoad ? wide : 0.05, 0.06, alongRoad ? 0.05 : wide);
  };
  win(2.7, -RW + 0.04, 1.7, true);
  win(-4.0, -RW + 0.04, 1.7, true);
  win(2.7, RW - 0.04, 1.7, true);
  win(-2.7, RW - 0.04, 1.7, true);
  win(-RU + 0.04, 0, 1.5, false);
  win(RU - 0.04, 0.6, 1.5, false);

  // Things you can't walk through: [u0, u1, w0, w1].
  const blocks = [];
  const block = (u, w, su, sw) => blocks.push([u - su / 2 - 0.3, u + su / 2 + 0.3, w - sw / 2 - 0.3, w + sw / 2 + 0.3]);
  // The sitting end (towards +u): a rug, a corner sofa with cushions, a low table, the TV on a unit, a plant, a floor lamp.
  box("rug", 2.9, 0.4, 0, 3.2, 0.02, 2.4);
  box("sofa", 3.0, 2.55, 0, 3.0, 0.42, 0.95);
  box("sofa", 3.0, 3.0, 0.42, 3.0, 0.5, 0.25);
  box("sofa", 4.55, 1.6, 0, 0.95, 0.42, 1.9);
  box("sofa", 4.95, 1.6, 0.42, 0.25, 0.5, 1.9);
  for (const u of [2.0, 3.0, 4.0]) box("cushion", u, 2.72, 0.44, 0.5, 0.36, 0.16);
  block(3.0, 2.7, 3.0, 1.2);
  block(4.6, 1.6, 1.0, 1.9);
  box("wood", 2.9, 0.5, 0, 1.2, 0.36, 0.7);
  box("book2", 2.7, 0.5, 0.36, 0.3, 0.05, 0.22);
  block(2.9, 0.5, 1.2, 0.7);
  box("wood", 2.9, -3.2, 0, 2.2, 0.45, 0.5);
  box("black", 2.9, -3.42, 0.62, 1.75, 1.0, 0.07);
  box("screen", 2.9, -3.38, 0.67, 1.65, 0.9, 0.02);
  block(2.9, -3.25, 2.2, 0.5);
  box("pot", 4.7, -3.0, 0, 0.4, 0.4, 0.4);
  ball("plant", 4.7, -3.0, 0.95, 0.9, 1.25);
  box("steel", 4.75, 3.15, 0, 0.05, 1.6, 0.05);
  box("lamp", 4.75, 3.15, 1.55, 0.36, 0.34, 0.36);
  // A picture over the sofa, and a bookcase by the door.
  box("black", 3.0, RW - 0.04, 1.45, 1.5, 0.95, 0.04);
  box("art", 3.0, RW - 0.07, 1.5, 1.4, 0.85, 0.02);
  box("wood", 0.55, -3.38, 0, 1.3, 2.0, 0.32);
  for (let row = 0; row < 4; row++) for (let k = 0; k < 7; k++) box(["book1", "book2", "book3"][(row + k) % 3], 0.02 + k * 0.17, -3.3, 0.18 + row * 0.47, 0.13, 0.3 + ((k * 7 + row) % 3) * 0.03, 0.2);
  block(0.55, -3.4, 1.3, 0.35);
  // The other end (towards -u): a dining table with four chairs, and a kitchen along the back wall.
  box("wood", -2.9, -0.6, 0.7, 1.7, 0.06, 0.95);
  for (const [du, dw] of [[-0.75, -0.38], [0.75, -0.38], [-0.75, 0.38], [0.75, 0.38]]) box("wood", -2.9 + du, -0.6 + dw, 0, 0.07, 0.7, 0.07);
  for (const [du, dw] of [[-0.45, -0.85], [0.45, -0.85], [-0.45, 0.85], [0.45, 0.85]]) {
    box("sofa", -2.9 + du, -0.6 + dw, 0.4, 0.42, 0.06, 0.42);
    box("sofa", -2.9 + du, -0.6 + dw + Math.sign(dw) * 0.19, 0.46, 0.42, 0.45, 0.05);
    for (const [a, b] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]]) box("wood", -2.9 + du + a, -0.6 + dw + b, 0, 0.04, 0.4, 0.04);
  }
  block(-2.9, -0.6, 1.7, 2.2);
  box("pot", -2.9, -0.6, 0.76, 0.2, 0.16, 0.2);
  ball("plant", -2.9, -0.6, 1.1, 0.4, 1.1);
  box("cupboard", -2.6, 3.28, 0, 4.6, 0.86, 0.6);
  box("counter", -2.6, 3.26, 0.86, 4.7, 0.05, 0.66);
  box("cupboard", -2.6, 3.42, 1.5, 4.6, 0.7, 0.34);
  box("steel", -1.4, 3.26, 0.9, 0.6, 0.02, 0.5); // the hob
  box("steel", -3.6, 3.2, 0.88, 0.7, 0.04, 0.45); // the sink
  box("steel", -3.6, 3.4, 0.92, 0.04, 0.3, 0.04);
  box("steel", -4.85, 2.9, 0, 0.7, 1.9, 0.7); // the fridge
  block(-2.6, 3.3, 4.6, 0.62);
  block(-4.85, 2.9, 0.7, 0.7);
  // Lamps in the ceiling.
  for (const u of [-2.9, 2.9]) {
    box("steel", u, 0, RH - 0.5, 0.03, 0.5, 0.03);
    ball("lamp", u, 0, RH - 0.62, 0.36, 0.7);
  }

  const meshes = K.merge(mats, "homeIn");
  // Lit by its own lamp only (never the sun), and drawn only while you're in.
  const [lx, lz] = at(0, 0);
  const light = new PointLight("homeLight", new Vector3(lx, y0 + RH - 1.15, lz), scene);
  light.diffuse = rgb(1, 0.93, 0.8);
  light.intensity = 13;
  light.range = 16;
  light.includedOnlyMeshes = meshes;
  light.setEnabled(false);
  for (const m of meshes) {
    m.material.fogEnabled = false;
    m.setEnabled(false);
  }
  const st = { u: DOOR_U, w: -RW + 0.9, yaw: 0, pitch: 0, on: false };
  return {
    meshes,
    light,
    get on() {
      return st.on;
    },
    // Come in: just inside the front door, facing the room.
    enter() {
      st.on = true;
      st.u = DOOR_U;
      st.w = -RW + 0.9;
      st.yaw = 0.35;
      st.pitch = 0;
      light.setEnabled(true);
      for (const m of meshes) m.setEnabled(true);
    },
    leave() {
      st.on = false;
      light.setEnabled(false);
      for (const m of meshes) m.setEnabled(false);
    },
    // The stick: up and down walk, left and right turn. (`yaw` 0 looks into the room, away from the road.)
    walk(dt, stickX, stickY) {
      st.yaw += stickX * 1.9 * dt;
      const step = -stickY * 2.2 * dt;
      const du = Math.sin(st.yaw) * step;
      const dw = Math.cos(st.yaw) * step;
      const free = (u, w) => Math.abs(u) < RU - 0.35 && Math.abs(w) < RW - 0.35 && !blocks.some(([u0, u1, w0, w1]) => u > u0 && u < u1 && w > w0 && w < w1);
      if (free(st.u + du, st.w + dw)) {
        st.u += du;
        st.w += dw;
      } else if (free(st.u + du, st.w)) st.u += du;
      else if (free(st.u, st.w + dw)) st.w += dw;
    },
    // By the front door (to go back out)?
    get atDoor() {
      return Math.hypot(st.u - DOOR_U, st.w + RW) < 1.7;
    },
    // Your eye, and a point one metre ahead of it.
    view() {
      const [x, z] = at(st.u, st.w);
      const fu = Math.sin(st.yaw);
      const fw = Math.cos(st.yaw);
      return { eye: [x, y0 + EYE, z], ahead: [x + s.tx * fu + s.nx * fw, y0 + EYE + st.pitch, z + s.tz * fu + s.nz * fw] };
    },
  };
}
