import { Mesh, MeshBuilder } from "@babylonjs/core";
import { HOME, ROAD_HALF_WIDTH, SPAWN } from "./layout.js";
import { plainMaterial, rgb } from "./materials.js";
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

// The house, garage, drive and hedge. Everything is a box turned to the plot.
export function buildHome(scene, world, colliders, s) {
  const yaw = Math.atan2(s.tx, s.tz); // a box's own z runs along the road
  const groups = new Map();
  const box = (mat, u, w, y, su, sy, sw) => {
    const m = MeshBuilder.CreateBox("homePart", { width: sw, height: sy, depth: su }, scene);
    const [x, z] = s.at(u, w);
    m.position.set(x, s.y + y + sy / 2, z);
    m.rotation.y = yaw;
    if (!groups.has(mat)) groups.set(mat, []);
    groups.get(mat).push(m);
    return m;
  };
  const mats = {
    wall: plainMaterial(scene, "homeWall", rgb(0.86, 0.82, 0.74), { roughness: 0.9 }),
    roof: plainMaterial(scene, "homeRoof", rgb(0.27, 0.2, 0.18), { roughness: 0.85 }),
    trim: plainMaterial(scene, "homeTrim", rgb(0.95, 0.95, 0.93), { roughness: 0.7 }),
    door: plainMaterial(scene, "homeDoor", rgb(0.1, 0.24, 0.36), { roughness: 0.5 }),
    glass: plainMaterial(scene, "homeGlass", rgb(0.2, 0.3, 0.38), { metallic: 0.6, roughness: 0.15 }),
    drive: plainMaterial(scene, "homeDrive", rgb(0.36, 0.36, 0.37), { roughness: 0.95 }),
    path: plainMaterial(scene, "homePath", rgb(0.62, 0.6, 0.56), { roughness: 0.95 }),
    hedge: plainMaterial(scene, "homeHedge", rgb(0.13, 0.3, 0.12), { roughness: 1 }),
    post: plainMaterial(scene, "homePost", rgb(0.75, 0.1, 0.1), { roughness: 0.6 }),
  };
  const W0 = EDGE; // the road edge
  // The drive: from the road to the garage door.
  box("drive", DRIVE_U, W0 + 9, 0.02, DRIVE_HALF * 2, 0.06, 18.4);
  // The garage, at the end of the drive: its door faces the road.
  const GW = W0 + 21.5;
  box("wall", DRIVE_U, GW, 0, 7.6, 3.1, 6.4);
  box("roof", DRIVE_U, GW, 3.1, 8.1, 0.28, 6.9);
  box("trim", DRIVE_U, GW - 3.22, 0.1, 5.8, 2.5, 0.08);
  for (let k = 0; k < 4; k++) box("door", DRIVE_U, GW - 3.27, 0.2 + k * 0.6, 5.5, 0.5, 0.06);
  // The house, beside it: two floors, a pitched roof (two leaning slabs and a ridge).
  const HU = 6.5;
  const HW = W0 + 19;
  box("wall", HU, HW, 0, 11, 5.6, 8);
  for (const sgn of [-1, 1]) {
    const m = box("roof", HU, HW + sgn * 2.15, 5.5, 11.8, 0.3, 5.3);
    // (Leaning down from the ridge: a roll about the box's own long axis.
    // Its own x points away from the road on one side of it, towards on the other.)
    m.rotation.z = -sgn * s.side * 0.52;
    m.position.y += 1.25;
  }
  box("wall", HU, HW, 5.6, 11, 1.2, 3.4); // the gable's middle, under the ridge
  box("roof", HU, HW, 6.95, 11.8, 0.34, 0.9);
  box("wall", HU + 3.6, HW + 1.2, 6.2, 0.9, 2.3, 0.9); // chimney
  // Front door, step and windows (facing the road).
  const FRONT = HW - 4.03;
  box("trim", HU - 1.2, FRONT - 0.02, 0, 1.5, 2.4, 0.08);
  box("door", HU - 1.2, FRONT - 0.07, 0.08, 1.15, 2.15, 0.08);
  box("path", HU - 1.2, FRONT - 0.7, 0, 2, 0.18, 1.3);
  for (const [u, y] of [[HU + 2.6, 1.0], [HU - 4.2, 1.0], [HU + 2.6, 3.5], [HU - 1.2, 3.5], [HU - 4.2, 3.5]]) {
    box("trim", u, FRONT - 0.02, y - 0.1, 1.9, 1.6, 0.08);
    box("glass", u, FRONT - 0.07, y, 1.7, 1.4, 0.08);
  }
  // A path from the drive to the door, a hedge round the plot (open at the
  // drive), and a red post box by the road.
  box("path", (DRIVE_U + DRIVE_HALF + HU - 1.2) / 2 + 0.6, FRONT - 1.6, 0.01, HU - 1.2 - DRIVE_U - DRIVE_HALF + 1.6, 0.05, 1.2);
  const hedge = (u0, u1, w0, w1) => box("hedge", (u0 + u1) / 2, (w0 + w1) / 2, 0, Math.max(0.9, u1 - u0), 1.1, Math.max(0.9, w1 - w0));
  hedge(-PLOT_U, DRIVE_U - DRIVE_HALF - 0.6, W0 + 1.4, W0 + 2.3);
  hedge(DRIVE_U + DRIVE_HALF + 0.6, PLOT_U, W0 + 1.4, W0 + 2.3);
  hedge(-PLOT_U, -PLOT_U + 0.9, W0 + 1.4, W0 + PLOT_W);
  hedge(PLOT_U - 0.9, PLOT_U, W0 + 1.4, W0 + PLOT_W);
  hedge(-PLOT_U, PLOT_U, W0 + PLOT_W - 0.9, W0 + PLOT_W);
  box("post", DRIVE_U + DRIVE_HALF + 1.4, W0 + 0.7, 0, 0.42, 1.25, 0.42);

  const meshes = [];
  for (const [name, list] of groups) {
    const m = Mesh.MergeMeshes(list, true, true);
    m.name = `home_${name}`;
    m.material = mats[name];
    m.receiveShadows = true;
    m.isPickable = false;
    m.freezeWorldMatrix();
    meshes.push(m);
  }
  // Solid: the house, the garage, and the hedges.
  const solid = (u, w, hu, hw) => {
    const [x, z] = s.at(u, w);
    colliders.addBox(x, z, hw, hu, yaw);
  };
  solid(HU, HW, 5.5, 4);
  solid(DRIVE_U, GW, 3.8, 3.2);
  solid((-PLOT_U + DRIVE_U - DRIVE_HALF - 0.6) / 2, W0 + 1.85, (DRIVE_U - DRIVE_HALF - 0.6 + PLOT_U) / 2, 0.45);
  solid((DRIVE_U + DRIVE_HALF + 0.6 + PLOT_U) / 2, W0 + 1.85, (PLOT_U - DRIVE_U - DRIVE_HALF - 0.6) / 2, 0.45);
  solid(-PLOT_U + 0.45, W0 + PLOT_W / 2 + 0.7, 0.45, PLOT_W / 2 - 0.7);
  solid(PLOT_U - 0.45, W0 + PLOT_W / 2 + 0.7, 0.45, PLOT_W / 2 - 0.7);
  solid(0, W0 + PLOT_W - 0.45, PLOT_U, 0.45);
  return { meshes, casters: meshes.filter((m) => !/drive|path/.test(m.name)) };
}
