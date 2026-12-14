import { DynamicTexture, Color3 } from "@babylonjs/core";
import { GeometryBuilder } from "../geom.js";
import { lerp, mulberry32, smoothstep } from "../noise.js";
import { inTown } from "./road.js";
import { ISLANDS, ROAD_HALF_WIDTH } from "./layout.js";
import { cleanTarmac, plainMaterial, rgb } from "./materials.js";

// Car parks: one beside each town, on a straight, level stretch of road
// just outside it. A tarmac yard open along the road, with marked bays in
// three rows, a kerb round the other sides, lamps and a blue "P" sign, and
// some cars parked in it (traffic.js addParked). Planned before the ground
// is built, so the ground under each is levelled (like the fuel stations).
//
// Each has its own frame: u along the road, w away from it (the yard is at
// w > EDGE), heights above the road's middle there.
//
//   w from EDGE:  0 - 7      the way in, along the road
//                 7 - 12.5   a row of bays, entered from the way in
//                 12.5 - 18  a row back to back with it, entered from behind
//                 18 - 25    the back aisle (joined to the way in at both ends)
//                 25 - 30.5  the back row

export const EDGE = ROAD_HALF_WIDTH + 0.3; // the yard starts at the road's edge
export const PAD_U = 22; // half its length along the road
export const PAD_W = 31; // how far back it reaches from EDGE
const BAY = 2.7; // a bay's width
const DEPTH = 5.5; // and length
const END = 7; // the aisles round the ends of the middle rows
const BLEND = 14; // metres of ground eased back to nature round it
const LIFT = 0.04; // its top above the road's middle line height (as the road's own surface)

// Its rows of bays: [w of the bays' front edge, which way a car parked there faces (+1: away from the road), u0, u1].
const ROWS = [
  [7, 1, -PAD_U + END, PAD_U - END],
  [12.5, -1, -PAD_U + END, PAD_U - END],
  [25, 1, -PAD_U + 1, PAD_U - 1],
];

// Finds a place for each town's car park and levels the ground there.
export function planCarParks(world) {
  const parks = [];
  for (const def of ISLANDS) {
    for (const t of def.towns) {
      const site = bestSite(world, def, t, parks) ?? bestSite(world, def, t, parks, true);
      if (site) parks.push(site);
      else console.warn("No room for a car park by", t.name);
    }
  }
  for (const p of parks) levelGround(world, p);
  // Kept clear (of trees, flags, rails and the like): the yard and a little
  // round it, and the road in front of it, so no guard rail is put across
  // the way in.
  world.clearAreas = (world.clearAreas ?? []).concat(
    parks.map((p) => {
      const w0 = -2;
      const w1 = EDGE + PAD_W + 4;
      const [x, z] = p.at(0, (w0 + w1) / 2);
      return { x, z, r: Math.hypot(PAD_U + 4, (w1 - w0) / 2) + 1, ux: p.tx, uz: p.tz, hu: PAD_U + 4, hw: (w1 - w0) / 2 };
    }),
  );
  // The bays, and which have a car in (the same every time).
  const rand = mulberry32(9127);
  for (const p of parks) {
    p.bays = [];
    for (const [w0, face, u0, u1] of ROWS) {
      const n = Math.floor((u1 - u0) / BAY);
      const first = (u0 + u1) / 2 - (n * BAY) / 2 + BAY / 2;
      for (let k = 0; k < n; k++) {
        const [x, z] = p.at(first + k * BAY, EDGE + w0 + DEPTH / 2);
        const fx = p.nx * face;
        const fz = p.nz * face;
        p.bays.push({ x, z, yaw: Math.atan2(fx, fz), pick: rand() });
      }
    }
  }
  return parks;
}

// (`loose`: a second try, for a town in hilly country: a gentler road and
// rougher, further-off land allowed.)
export function bestSite(world, def, t, taken, loose = false, why = {}) {
  const SLOPE = loose ? 1.0 : 0.5;
  const ROUGH = loose ? 9 : 6;
  const no = (k) => (why[k] = (why[k] ?? 0) + 1);
  const net = world.network;
  const isl = world.islandById(def.id);
  let best = null;
  for (const road of net.roads) {
    if (road.island !== def.id || road.style || road.motorway) continue;
    const n = road.count;
    const at = (i) => (road.closed ? ((i % n) + n) % n : i);
    for (let i = 14; i < n - 14; i += 3) {
      const [ox, oz] = road.points[i];
      const out = Math.max(Math.abs(ox - t.cx) - t.hx, Math.abs(oz - t.cz) - t.hz);
      if (out < 25 || out > (loose ? 320 : 220)) continue;
      if (inTown(ox, oz, 20) || net.isNearMeeting(ox, oz, PAD_U + 20)) {
        no("meet");
        continue;
      }
      let bad = false;
      for (let k = -14; k <= 14 && !bad; k++) bad = road.bridge[at(i + k)] || !!road.gone?.[at(i + k)];
      if (bad) {
        no("bridge");
        continue;
      }
      const y = road.heights[i];
      if (Math.abs(road.heights[at(i + 12)] - y) > SLOPE || Math.abs(road.heights[at(i - 12)] - y) > SLOPE) {
        no("slope");
        continue;
      }
      // The yard slopes evenly along the road (see p.grade), so the road
      // beside it must too: a dip or crest there would leave a step at the
      // yard's edge.
      const grade = (road.heights[at(i + 11)] - road.heights[at(i - 11)]) / 44;
      let dev = 0;
      for (let k = -12; k <= 12; k++) dev = Math.max(dev, Math.abs(road.heights[at(i + k)] - (y + grade * 2 * k)));
      if (dev > 0.06) {
        no("crest");
        continue;
      }
      const [tx, tz] = road.tangents[i];
      const [ax, az] = road.tangents[at(i - 12)];
      const [bx, bz] = road.tangents[at(i + 12)];
      if (ax * tx + az * tz < 0.985 || bx * tx + bz * tz < 0.985) {
        no("bend");
        continue; // straight
      }
      for (const side of [1, -1]) {
        const nx = side * tz;
        const nz = -side * tx;
        let rough = 0;
        let ok = true;
        for (let u = -PAD_U - 4; u <= PAD_U + 4 && ok; u += 4) {
          for (let w = EDGE + 1; w <= EDGE + PAD_W + 6; w += 4) {
            const x = ox + tx * u + nx * w;
            const z = oz + tz * u + nz * w;
            const base = isl.contains(x, z) ? isl.baseHeight(x, z) : -10;
            // Not in the sea, a town, another road, or anything kept clear
            // (stations, strips, your house, roundabouts), nor by a landmark
            // or another car park.
            const r = base < 2.5 ? "sea" : inTown(x, z, 8) ? "town" : world.getRoadDistance(x, z) < w - 2 ? "road" : !world.isClear(x, z) ? "clear" : def.landmarks.some((lm) => Math.hypot(x - lm.x, z - lm.z) < (lm.base ?? 30) / 2 + 25) ? "landmark" : taken.some((p) => Math.hypot(x - p.x, z - p.z) < 90) ? "taken" : null;
            if (r) {
              no(r);
              ok = false;
              break;
            }
            rough = Math.max(rough, Math.abs(base - y));
          }
        }
        if (ok && rough > ROUGH) no("rough");
        if (!ok || rough > ROUGH) continue;
        const drive = def.drive === "left" ? -1 : 1;
        const score = Math.abs(out - 70) / 60 + rough * 0.4 + (side === drive ? 0 : 1);
        if (!best || score < best.score) best = { road, index: i, island: def, town: t, side, ox, oz, tx, tz, nx, nz, y, score };
      }
    }
  }
  if (!best) return null;
  const p = best;
  p.at = (u, w) => [p.ox + p.tx * u + p.nx * w, p.oz + p.tz * u + p.nz * w];
  // It slopes along the road as the road does there (across, it's level).
  const n = p.road.count;
  const hAt = (k) => p.road.heights[p.road.closed ? (((p.index + k) % n) + n) % n : p.index + k];
  p.grade = (hAt(11) - hAt(-11)) / 44;
  [p.x, p.z] = p.at(0, EDGE + PAD_W / 2);
  p.name = `${t.name} car park`;
  return p;
}

// Car-park-frame coordinates of a world point.
function toPark(p, x, z) {
  const rx = x - p.ox;
  const rz = z - p.oz;
  return { u: rx * p.tx + rz * p.tz, w: rx * p.nx + rz * p.nz };
}

// Flattens the ground under the yard to the road's height, easing back to
// the land around it. The road itself is left alone.
export function levelGround(world, p) {
  const isl = world.islandById(p.island.id);
  const { size, cell, minX, minZ, heights } = isl;
  const reach = Math.hypot(PAD_U + BLEND, EDGE + PAD_W + BLEND) + cell;
  const gx0 = Math.max(0, Math.floor((p.ox - reach - minX) / cell));
  const gx1 = Math.min(size - 1, Math.ceil((p.ox + reach - minX) / cell));
  const gz0 = Math.max(0, Math.floor((p.oz - reach - minZ) / cell));
  const gz1 = Math.min(size - 1, Math.ceil((p.oz + reach - minZ) / cell));
  for (let gz = gz0; gz <= gz1; gz++) {
    for (let gx = gx0; gx <= gx1; gx++) {
      const { u, w } = toPark(p, minX + gx * cell, minZ + gz * cell);
      if (w < EDGE + 0.4) continue;
      const out = Math.max(Math.abs(u) - PAD_U - 1, w - (EDGE + PAD_W + 1), 0);
      if (out > BLEND) continue;
      const i = gz * size + gx;
      heights[i] = lerp(p.y + p.grade * Math.max(-PAD_U, Math.min(PAD_U, u)) - 0.05, heights[i], smoothstep(0, BLEND, out));
    }
  }
}

function signTexture(scene) {
  const t = new DynamicTexture("carParkSign", { width: 256, height: 256 }, scene, true);
  const c = t.getContext();
  c.fillStyle = "#ffffff";
  c.fillRect(0, 0, 256, 256);
  c.fillStyle = "#1f4fa8";
  c.fillRect(10, 10, 236, 236);
  c.fillStyle = "#ffffff";
  c.font = "bold 200px Segoe UI, Helvetica, Arial, sans-serif";
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillText("P", 128, 140);
  t.update();
  return t;
}

export function buildCarParks(scene, world, colliders, parks) {
  const mats = {
    yard: cleanTarmac(scene, "carParkTarmac", [86, 89, 95]),
    line: plainMaterial(scene, "carParkLines", rgb(0.92, 0.92, 0.88), { roughness: 0.8 }),
    kerb: cleanTarmac(scene, "carParkKerb", [182, 180, 174]),
    metal: plainMaterial(scene, "carParkMetal", rgb(0.2, 0.21, 0.22), { metallic: 0.4, roughness: 0.5 }),
    glow: plainMaterial(scene, "carParkLamps", rgb(0.9, 0.9, 0.86), { roughness: 0.4 }),
    sign: plainMaterial(scene, "carParkSignMat", rgb(1, 1, 1), { roughness: 0.5 }),
  };
  mats.sign.albedoTexture = signTexture(scene);
  mats.sign.emissiveTexture = mats.sign.albedoTexture;
  mats.sign.emissiveColor = new Color3(0.25, 0.25, 0.25);
  mats.glow.metadata = { windows: true }; // (lit at night: nightlights.js)
  mats.glow.emissiveColor = new Color3(0, 0, 0);

  const builders = new Map();
  const g = (mat) => {
    if (!builders.has(mat)) builders.set(mat, new GeometryBuilder());
    return builders.get(mat);
  };
  const lampSpots = [];
  for (const p of parks) {
    const P = (u, y, w) => {
      const [x, z] = p.at(u, w);
      return [x, p.y + p.grade * u + y, z];
    };
    const N = (nu, ny, nw) => [p.tx * nu + p.nx * nw, ny, p.tz * nu + p.nz * nw];
    const box = (mat, u0, u1, y0, y1, w0, w1, tile = 2) => {
      const b = g(mat);
      const du = (u1 - u0) / tile;
      const dy = (y1 - y0) / tile;
      const dw = (w1 - w0) / tile;
      b.addQuad(P(u0, y1, w0), P(u1, y1, w0), P(u1, y1, w1), P(u0, y1, w1), N(0, 1, 0), [0, 0], [du, 0], [du, dw], [0, dw]);
      b.addQuad(P(u0, y0, w0), P(u1, y0, w0), P(u1, y1, w0), P(u0, y1, w0), N(0, 0, -1), [0, 0], [du, 0], [du, dy], [0, dy]);
      b.addQuad(P(u0, y0, w1), P(u1, y0, w1), P(u1, y1, w1), P(u0, y1, w1), N(0, 0, 1), [0, 0], [du, 0], [du, dy], [0, dy]);
      b.addQuad(P(u0, y0, w0), P(u0, y0, w1), P(u0, y1, w1), P(u0, y1, w0), N(-1, 0, 0), [0, 0], [dw, 0], [dw, dy], [0, dy]);
      b.addQuad(P(u1, y0, w0), P(u1, y0, w1), P(u1, y1, w1), P(u1, y1, w0), N(1, 0, 0), [0, 0], [dw, 0], [dw, dy], [0, dy]);
    };
    const flat = (mat, u0, u1, w0, w1, y, tile = 6) => {
      g(mat).addQuad(P(u0, y, w0), P(u1, y, w0), P(u1, y, w1), P(u0, y, w1), N(0, 1, 0), [u0 / tile, w0 / tile], [u1 / tile, w0 / tile], [u1 / tile, w1 / tile], [u0 / tile, w1 / tile]);
    };

    // The yard (wheels rest on it: surface.js), and its sides down to the ground.
    flat(mats.yard, -PAD_U, PAD_U, EDGE, EDGE + PAD_W, LIFT);
    world.surface.addPad(...p.at(0, EDGE + PAD_W / 2), p.tx, p.tz, PAD_U, PAD_W / 2, p.y + LIFT, p.grade);
    // The bays: a line between each, and along the back of each row.
    const L = 0.12;
    for (const [w0, , u0, u1] of ROWS) {
      const n = Math.floor((u1 - u0) / BAY);
      const first = (u0 + u1) / 2 - (n * BAY) / 2;
      for (let k = 0; k <= n; k++) {
        const u = first + k * BAY;
        flat(mats.line, u - L / 2, u + L / 2, EDGE + w0, EDGE + w0 + DEPTH, LIFT + 0.012, 1);
      }
      if (w0 !== 7) continue; // (the middle rows share one line down their backs)
      flat(mats.line, first, first + n * BAY, EDGE + w0 + DEPTH - L / 2, EDGE + w0 + DEPTH + L / 2, LIFT + 0.012, 1);
    }
    // A low kerb round the sides and back.
    const K = 0.3;
    box(mats.kerb, -PAD_U - K, -PAD_U, -0.3, LIFT + 0.14, EDGE + 1, EDGE + PAD_W + K, 1);
    box(mats.kerb, PAD_U, PAD_U + K, -0.3, LIFT + 0.14, EDGE + 1, EDGE + PAD_W + K, 1);
    box(mats.kerb, -PAD_U - K, PAD_U + K, -0.3, LIFT + 0.14, EDGE + PAD_W, EDGE + PAD_W + K, 1);
    // Lamps: at both ends of the middle rows and along the back.
    const lamps = [
      [-PAD_U + END - 0.6, 12.5],
      [PAD_U - END + 0.6, 12.5],
      [-PAD_U / 2, PAD_W + 0.15],
      [PAD_U / 2, PAD_W + 0.15],
    ];
    for (const [u, w0] of lamps) {
      const w = EDGE + w0;
      box(mats.metal, u - 0.1, u + 0.1, 0, 6.2, w - 0.1, w + 0.1, 1);
      box(mats.metal, u - 0.35, u + 0.35, 6.1, 6.3, w - 0.6, w + 0.6, 1);
      box(mats.glow, u - 0.3, u + 0.3, 6.06, 6.1, w - 0.55, w + 0.55, 1);
      colliders.addCircle(...p.at(u, w), 0.2);
      const [x, z] = p.at(u, w);
      lampSpots.push({ x, y: p.y + p.grade * u, z, lightHeight: 6 });
    }
    // The sign: a blue "P" on a post by the road, at the end you come to
    // first (driving on your own side of the road).
    const su = (p.side === (p.island.drive === "left" ? -1 : 1) ? -1 : 1) * (PAD_U + 2.5);
    const sw = EDGE + 2.5;
    box(mats.metal, su - 0.08, su + 0.08, -0.3, 2.6, sw - 0.08, sw + 0.08, 1);
    for (const [u0, u1, nu] of [[su - 0.1, su - 0.1, -1], [su + 0.1, su + 0.1, 1]]) {
      // Square to the road, readable from both ways along it.
      const m = nu < 0;
      g(mats.sign).addQuad(P(u0, 2.6, sw - 0.6), P(u1, 2.6, sw + 0.6), P(u1, 3.8, sw + 0.6), P(u0, 3.8, sw - 0.6), N(nu, 0, 0), m ? [1, 0] : [0, 0], m ? [0, 0] : [1, 0], m ? [0, 1] : [1, 1], m ? [1, 1] : [0, 1]);
    }
    colliders.addCircle(...p.at(su, sw), 0.15);
  }
  const meshes = [];
  for (const [mat, b] of builders) {
    const m = b.toMesh(`carParks_${mat.name}`, scene);
    m.material = mat;
    m.receiveShadows = true;
    m.isPickable = false;
    m.freezeWorldMatrix();
    meshes.push(m);
  }
  const casters = meshes.filter((m) => m.material === mats.metal);
  return { meshes, casters, lampSpots, mats };
}
