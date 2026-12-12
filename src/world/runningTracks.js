import { Color3, DynamicTexture, Texture } from "@babylonjs/core";
import { GeometryBuilder } from "../geom.js";
import { clamp, lerp, smoothstep } from "../noise.js";
import { inTown } from "./road.js";
import { ISLANDS, ROAD_HALF_WIDTH } from "./layout.js";
import { cleanTarmac, plainMaterial, rgb, surfaceMaterial } from "./materials.js";

// Running tracks: one athletics track in each country, beside a road just
// outside a town, to drive onto and hang about on. A 400 m oval of red
// rubber with eight lanes round a grass middle (with a football pitch
// marked on it), a grandstand along the far straight, floodlights at the
// corners, and a short drive in from the road. Planned before the ground is
// built, so the ground under each is levelled (like the car parks).
//
// Each has its own frame: u along the road, w away from it; the oval's
// middle is at w = MID, and (a, b) = (u, w - MID) are measured from there.
// Its straights run along u; the home straight (with the finish line) is the
// one nearer the road.

const EDGE = ROAD_HALF_WIDTH + 0.3; // the road's edge
const DRIVE = 12; // the drive from the road's edge to the track
const STRAIGHT = 84.39 / 2; // half a straight
const R0 = 36.5; // the inside edge of lane 1, from a bend's centre
const LANE = 1.22;
const LANES = 8;
const R1 = R0 + LANES * LANE; // the outside edge of lane 8
const MID = EDGE + DRIVE + R1; // the oval's middle, from the road's middle
const STAND = 9; // the grandstand's depth, behind the far straight
const LIFT = 0.04; // the track's top above the level it's built at
const FLOOD_H = 18;

// A track frame beside sample i of a road, on one side of it.
function frame(road, i, side) {
  const [ox, oz] = road.points[i];
  const [tx, tz] = road.tangents[i];
  const p = { road, index: i, side, ox, oz, tx, tz, nx: side * tz, nz: -side * tx, y: road.heights[i] };
  p.at = (u, w) => [p.ox + p.tx * u + p.nx * w, p.oz + p.tz * u + p.nz * w];
  return p;
}

// How far (a, b) is outside the oval of "radius" r (negative: inside it).
function stadium(a, b, r) {
  return Math.hypot(Math.max(Math.abs(a) - STRAIGHT, 0), b) - r;
}

// Is (u, w) on the ground the track takes up (the oval and a margin round
// it, the grandstand, the drive)?
function inFootprint(u, w) {
  const a = u;
  const b = w - MID;
  if (stadium(a, b, R1 + 4) < 0) return true;
  if (b > 0 && b < R1 + STAND + 3 && Math.abs(a) < 36) return true; // the grandstand
  return Math.abs(a) < 7 && w < MID; // the drive
}

// Picks a site for each country's track and levels the ground there.
export function planRunningTracks(world) {
  const tracks = [];
  for (const def of ISLANDS) {
    const site = bestSite(world, def) ?? bestSite(world, def, true);
    if (site) tracks.push(site);
    else console.warn("No room for a running track in", def.name);
  }
  for (const t of tracks) levelGround(world, t);
  world.clearAreas = (world.clearAreas ?? []).concat(
    tracks.map((t) => {
      // The road in front is kept clear too, so no guard rail is put across the drive.
      const w0 = -2;
      const w1 = MID + R1 + STAND + 4;
      const [x, z] = t.at(0, (w0 + w1) / 2);
      const hu = STRAIGHT + R1 + 5;
      return { x, z, r: Math.hypot(hu, (w1 - w0) / 2) + 1, ux: t.tx, uz: t.tz, hu, hw: (w1 - w0) / 2 };
    }),
  );
  return tracks;
}

// (`loose`: a second try: further from town, rougher ground.)
export function bestSite(world, def, loose = false, why = {}) {
  const no = (k) => (why[k] = (why[k] ?? 0) + 1);
  const net = world.network;
  const isl = world.islandById(def.id);
  const ROUGH = loose ? 22 : 9;
  const FAR = loose ? 450 : 320;
  let best = null;
  for (const road of net.roads) {
    if (road.island !== def.id || road.style || road.motorway) continue;
    const n = road.count;
    const at = (i) => (road.closed ? ((i % n) + n) % n : i);
    for (let i = 10; i < n - 10; i += 4) {
      const [ox, oz] = road.points[i];
      let town = null;
      let out = Infinity;
      for (const t of def.towns) {
        const o = Math.max(Math.abs(ox - t.cx) - t.hx, Math.abs(oz - t.cz) - t.hz);
        if (o < out) [out, town] = [o, t];
      }
      if (out < 20 || out > FAR) continue;
      if (inTown(ox, oz, 15) || net.isNearMeeting(ox, oz, 30)) {
        no("meet");
        continue;
      }
      let bad = false;
      for (let k = -6; k <= 6 && !bad; k++) bad = road.bridge[at(i + k)] || !!road.gone?.[at(i + k)];
      if (bad) {
        no("bridge");
        continue;
      }
      const y = road.heights[i];
      if (Math.abs(road.heights[at(i + 4)] - y) > 0.25 || Math.abs(road.heights[at(i - 4)] - y) > 0.25) {
        no("slope"); // (the drive meets the road here, level)
        continue;
      }
      for (const side of [1, -1]) {
        const f = frame(road, i, side);
        let rough = 0;
        let fail = null;
        // Coarse first, then fine where it passes.
        for (const step of [10, 5]) {
          for (let u = -STRAIGHT - R1 - 6; u <= STRAIGHT + R1 + 6 && !fail; u += step) {
            for (let w = EDGE + 1; w <= MID + R1 + STAND + 4; w += step) {
              if (!inFootprint(u, w)) continue;
              const [x, z] = f.at(u, w);
              const base = isl.contains(x, z) ? isl.baseHeight(x, z) : -10;
              fail =
                base < 2.5 ? "sea"
                : inTown(x, z, 6) ? "town"
                : world.getRoadDistance(x, z) < Math.min(w - 3, ROAD_HALF_WIDTH + 25) ? "road"
                : !world.isClear(x, z) ? "clear"
                : def.landmarks.some((lm) => Math.hypot(x - lm.x, z - lm.z) < (lm.base ?? 30) / 2 + 30) ? "landmark"
                : null;
              if (fail) break;
              rough = Math.max(rough, Math.abs(base - y));
            }
          }
          if (fail || rough > ROUGH) break;
        }
        if (fail) {
          no(fail);
          continue;
        }
        if (rough > ROUGH) {
          no("rough");
          continue;
        }
        const drive = def.drive === "left" ? -1 : 1;
        const score = Math.abs(out - 90) / 80 + rough * 0.35 + (side === drive ? 0 : 0.6);
        if (!best || score < best.score) best = { ...f, island: def, town, rough, score };
      }
    }
  }
  if (!best) return null;
  [best.x, best.z] = best.at(0, MID);
  best.name = `${best.town.name} running track`;
  best.blend = clamp(best.rough * 4.5, 16, 90);
  return best;
}

// Flattens the ground under the track (just below its top) and eases it back
// to the land around over `blend` metres. The road itself is left alone.
function levelGround(world, t) {
  const isl = world.islandById(t.island.id);
  const { size, cell, minX, minZ, heights } = isl;
  const reach = Math.hypot(STRAIGHT + R1 + t.blend + 6, MID + R1 + STAND + t.blend) + cell;
  const gx0 = Math.max(0, Math.floor((t.ox - reach - minX) / cell));
  const gx1 = Math.min(size - 1, Math.ceil((t.ox + reach - minX) / cell));
  const gz0 = Math.max(0, Math.floor((t.oz - reach - minZ) / cell));
  const gz1 = Math.min(size - 1, Math.ceil((t.oz + reach - minZ) / cell));
  for (let gz = gz0; gz <= gz1; gz++) {
    for (let gx = gx0; gx <= gx1; gx++) {
      const rx = minX + gx * cell - t.ox;
      const rz = minZ + gz * cell - t.oz;
      const u = rx * t.tx + rz * t.tz;
      const w = rx * t.nx + rz * t.nz;
      if (w < EDGE + 0.4) continue;
      const b = w - MID;
      // How far outside the levelled ground: the oval and a margin, the
      // grandstand, the drive.
      let out = stadium(u, b, R1 + 3);
      if (b > 0) out = Math.min(out, Math.max(Math.abs(u) - 34, b - (R1 + STAND + 2)));
      out = Math.min(out, Math.max(Math.abs(u) - 6, b));
      out = Math.max(out, 0);
      if (out > t.blend) continue;
      const i = gz * size + gx;
      // (Never over the road itself, which bends and climbs away past the track.)
      const off = smoothstep(ROAD_HALF_WIDTH + 1.5, ROAD_HALF_WIDTH + 7, world.getRoadDistance(minX + gx * cell, minZ + gz * cell));
      heights[i] = lerp(heights[i], lerp(t.y - 0.1, heights[i], smoothstep(0, t.blend, out)), off);
    }
  }
}

function rubberTexture(scene) {
  const size = 256;
  const t = new DynamicTexture("trackRubber", { width: size, height: size }, scene, true, Texture.TRILINEAR_SAMPLINGMODE);
  const c = t.getContext();
  const img = c.createImageData(size, size);
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < size * size; i++) {
    const v = (rnd() - 0.5) * 26;
    img.data[i * 4] = 178 + v;
    img.data[i * 4 + 1] = 70 + v * 0.6;
    img.data[i * 4 + 2] = 52 + v * 0.5;
    img.data[i * 4 + 3] = 255;
  }
  c.putImageData(img, 0, 0);
  t.update();
  t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE;
  return t;
}

// Lane numbers, painted at the finish line (1 nearest the grass).
function numbersTexture(scene) {
  const t = new DynamicTexture("trackNumbers", { width: 1024, height: 128 }, scene, true);
  const c = t.getContext();
  c.clearRect(0, 0, 1024, 128);
  c.fillStyle = "#ffffff";
  c.font = "bold 104px Segoe UI, Helvetica, Arial, sans-serif";
  c.textAlign = "center";
  c.textBaseline = "middle";
  for (let k = 0; k < LANES; k++) c.fillText(String(k + 1), 64 + k * 128, 68);
  t.hasAlpha = true;
  t.update();
  return t;
}

export function buildRunningTracks(scene, world, colliders, tracks) {
  const mats = {
    rubber: plainMaterial(scene, "trackRubberMat", rgb(1, 1, 1), { roughness: 0.92 }),
    line: plainMaterial(scene, "trackLines", rgb(0.94, 0.94, 0.92), { roughness: 0.8 }),
    grass: surfaceMaterial(scene, "trackGrass", "grass", { tile: 1 }),
    kerb: cleanTarmac(scene, "trackKerb", [182, 180, 174]),
    drive: cleanTarmac(scene, "trackDrive"),
    concrete: plainMaterial(scene, "trackConcrete", rgb(0.62, 0.62, 0.6), { roughness: 0.85 }),
    seats: plainMaterial(scene, "trackSeats", rgb(0.1, 0.32, 0.62), { roughness: 0.6 }),
    roof: plainMaterial(scene, "trackRoof", rgb(0.85, 0.86, 0.86), { roughness: 0.5 }),
    steel: plainMaterial(scene, "trackSteel", rgb(0.55, 0.57, 0.58), { metallic: 0.5, roughness: 0.4 }),
    flood: plainMaterial(scene, "trackFloods", rgb(0.9, 0.9, 0.86), { roughness: 0.4 }),
    white: plainMaterial(scene, "trackGoals", rgb(0.95, 0.95, 0.95), { roughness: 0.5 }),
    numbers: plainMaterial(scene, "trackNumbersMat", rgb(1, 1, 1), { roughness: 0.8 }),
  };
  mats.rubber.albedoTexture = rubberTexture(scene);
  mats.numbers.albedoTexture = numbersTexture(scene);
  mats.numbers.useAlphaFromAlbedoTexture = true;
  mats.numbers.transparencyMode = 1; // alpha test
  mats.flood.metadata = { windows: true }; // (lit at night: nightlights.js)
  mats.flood.emissiveColor = new Color3(0, 0, 0);

  const builders = new Map();
  const g = (mat) => {
    if (!builders.has(mat)) builders.set(mat, new GeometryBuilder());
    return builders.get(mat);
  };
  const lampSpots = [];
  // The oval's middle line, as (a, b) of points on it with their outward
  // directions: along the near straight, round one bend, back along the far
  // straight and round the other.
  const spine = [];
  for (let a = -STRAIGHT; a < STRAIGHT; a += 4) spine.push([a, 0, 0, -1]);
  for (let k = 0; k < 60; k++) {
    const th = -Math.PI / 2 + (Math.PI * k) / 60;
    spine.push([STRAIGHT, 0, Math.cos(th), Math.sin(th)]);
  }
  for (let a = STRAIGHT; a > -STRAIGHT; a -= 4) spine.push([a, 0, 0, 1]);
  for (let k = 0; k < 60; k++) {
    const th = Math.PI / 2 + (Math.PI * k) / 60;
    spine.push([-STRAIGHT, 0, Math.cos(th), Math.sin(th)]);
  }
  spine.push(spine[0]);

  for (const t of tracks) {
    const P = (u, y, w) => {
      const [x, z] = t.at(u, w);
      return [x, t.y + y, z];
    };
    const N = (nu, ny, nw) => [t.tx * nu + t.nx * nw, ny, t.tz * nu + t.nz * nw];
    const UP = N(0, 1, 0);
    const box = (mat, u0, u1, y0, y1, w0, w1, tile = 2) => {
      const bld = g(mat);
      const du = (u1 - u0) / tile;
      const dy = (y1 - y0) / tile;
      const dw = (w1 - w0) / tile;
      bld.addQuad(P(u0, y1, w0), P(u1, y1, w0), P(u1, y1, w1), P(u0, y1, w1), UP, [0, 0], [du, 0], [du, dw], [0, dw]);
      bld.addQuad(P(u0, y0, w0), P(u1, y0, w0), P(u1, y1, w0), P(u0, y1, w0), N(0, 0, -1), [0, 0], [du, 0], [du, dy], [0, dy]);
      bld.addQuad(P(u0, y0, w1), P(u1, y0, w1), P(u1, y1, w1), P(u0, y1, w1), N(0, 0, 1), [0, 0], [du, 0], [du, dy], [0, dy]);
      bld.addQuad(P(u0, y0, w0), P(u0, y0, w1), P(u0, y1, w1), P(u0, y1, w0), N(-1, 0, 0), [0, 0], [dw, 0], [dw, dy], [0, dy]);
      bld.addQuad(P(u1, y0, w0), P(u1, y0, w1), P(u1, y1, w1), P(u1, y1, w0), N(1, 0, 0), [0, 0], [dw, 0], [dw, dy], [0, dy]);
    };
    const flat = (mat, u0, u1, w0, w1, y, tile = 6) => {
      g(mat).addQuad(P(u0, y, w0), P(u1, y, w0), P(u1, y, w1), P(u0, y, w1), UP, [u0 / tile, w0 / tile], [u1 / tile, w0 / tile], [u1 / tile, w1 / tile], [u0 / tile, w1 / tile]);
    };
    // A band round the oval from "radius" r0 to r1, at height y.
    const band = (mat, r0, r1, y, tile = 4) => {
      const bld = g(mat);
      let s = 0;
      for (let k = 0; k + 1 < spine.length; k++) {
        const [a0, , na0, nb0] = spine[k];
        const [a1, , na1, nb1] = spine[k + 1];
        const step = Math.hypot(a1 - a0, 0) + Math.abs(Math.atan2(na0 * nb1 - nb0 * na1, na0 * na1 + nb0 * nb1)) * r1;
        const q = (a, na, nb, r) => P(a + na * r, y, MID + nb * r);
        bld.addQuad(q(a0, na0, nb0, r0), q(a0, na0, nb0, r1), q(a1, na1, nb1, r1), q(a1, na1, nb1, r0), UP, [s / tile, r0 / tile], [s / tile, r1 / tile], [(s + step) / tile, r1 / tile], [(s + step) / tile, r0 / tile]);
        s += step;
      }
    };
    // The grass in the middle (wheels rest on it all: surface.js).
    band(mats.grass, 0, R0, LIFT, 6);
    band(mats.rubber, R0, R1, LIFT, 3);
    world.surface.addStadium(t.x, t.z, t.tx, t.tz, STRAIGHT, R1, t.y + LIFT);
    // The lane lines, a raised kerb round the outside.
    for (let k = 0; k <= LANES; k++) {
      const r = R0 + k * LANE;
      band(mats.line, r - (k === 0 ? 0 : 0.025), r + (k === LANES ? 0 : 0.025), LIFT + 0.006, 50);
    }
    band(mats.kerb, R1, R1 + 0.3, LIFT + 0.015, 2);
    // (and its outer face, down to the ground)
    {
      const bld = g(mats.kerb);
      for (let k = 0; k + 1 < spine.length; k++) {
        const [a0, , na0, nb0] = spine[k];
        const [a1, , na1, nb1] = spine[k + 1];
        const r = R1 + 0.3;
        const p0 = (y) => P(a0 + na0 * r, y, MID + nb0 * r);
        const p1 = (y) => P(a1 + na1 * r, y, MID + nb1 * r);
        bld.addQuad(p0(-0.3), p1(-0.3), p1(LIFT + 0.015), p0(LIFT + 0.015), N((na0 + na1) / 2, 0, (nb0 + nb1) / 2), [0, 0], [1, 0], [1, 1], [0, 1]);
      }
    }
    // The finish line across the home straight, and the lane numbers before it.
    flat(mats.line, STRAIGHT - 0.05, STRAIGHT + 0.05, MID - R1, MID - R0, LIFT + 0.008, 1);
    {
      const u0 = STRAIGHT - 2.6;
      const u1 = STRAIGHT - 1.4;
      const w0 = MID - R0;
      const w1 = MID - R1;
      // (Read by someone running towards the line.)
      g(mats.numbers).addQuad(P(u0, LIFT + 0.01, w0), P(u0, LIFT + 0.01, w1), P(u1, LIFT + 0.01, w1), P(u1, LIFT + 0.01, w0), UP, [0, 0], [1, 0], [1, 1], [0, 1]);
    }
    // A football pitch marked on the grass, with a goal at each end.
    {
      const L = 50;
      const W = 32;
      const y = LIFT + 0.006;
      const T = 0.06;
      const line = (u0, u1, w0, w1) => flat(mats.line, u0, u1, MID + w0, MID + w1, y, 50);
      line(-L, L, -W - T, -W + T);
      line(-L, L, W - T, W + T);
      line(-L - T, -L + T, -W, W);
      line(L - T, L + T, -W, W);
      line(-T, T, -W, W);
      for (const s of [-1, 1]) {
        // The penalty box.
        line(s * L - (s > 0 ? 16.5 : 0), s * L + (s < 0 ? 16.5 : 0), -20.15 - T, -20.15 + T);
        line(s * L - (s > 0 ? 16.5 : 0), s * L + (s < 0 ? 16.5 : 0), 20.15 - T, 20.15 + T);
        line(s * (L - 16.5) - T, s * (L - 16.5) + T, -20.15, 20.15);
        // The goal: two posts and a bar.
        const gu = s * (L + 0.2);
        for (const gw of [-3.66, 3.66]) {
          box(mats.white, gu - 0.06, gu + 0.06, LIFT, LIFT + 2.44, MID + gw - 0.06, MID + gw + 0.06, 1);
          colliders.addCircle(...t.at(gu, MID + gw), 0.1);
        }
        box(mats.white, gu - 0.06, gu + 0.06, LIFT + 2.38, LIFT + 2.5, MID - 3.72, MID + 3.72, 1);
      }
      // The centre circle.
      const bld = g(mats.line);
      for (let k = 0; k < 48; k++) {
        const t0 = (2 * Math.PI * k) / 48;
        const t1 = (2 * Math.PI * (k + 1)) / 48;
        const q = (th, r) => P(Math.cos(th) * r, y, MID + Math.sin(th) * r);
        bld.addQuad(q(t0, 9.15 - T), q(t0, 9.15 + T), q(t1, 9.15 + T), q(t1, 9.15 - T), UP, [0, 0], [1, 0], [1, 1], [0, 1]);
      }
    }
    // The drive in from the road, meeting the middle of the home straight.
    flat(mats.drive, -5, 5, EDGE, MID - R1 + 0.05, LIFT - 0.005, 6);
    world.surface.addPad(...t.at(0, (EDGE + MID - R1) / 2), t.tx, t.tz, 5, (MID - R1 - EDGE) / 2, t.y + LIFT - 0.005);
    // The grandstand, behind the far straight, facing the finish.
    {
      const u0 = -30;
      const u1 = 30;
      const w0 = MID + R1 + 2;
      const STEP_W = 1.15;
      const STEP_H = 0.45;
      for (let k = 0; k < 6; k++) {
        const a = w0 + k * STEP_W;
        box(mats.concrete, u0, u1, -0.5, STEP_H * (k + 1), a, a + STEP_W, 3);
        box(mats.seats, u0 + 0.5, u1 - 0.5, STEP_H * (k + 1), STEP_H * (k + 1) + 0.38, a + 0.15, a + 0.55, 2);
      }
      const back = w0 + 6 * STEP_W;
      box(mats.concrete, u0, u1, -0.5, 5, back, back + 0.3, 3);
      box(mats.concrete, u0 - 0.3, u0, -0.5, 5, w0, back + 0.3, 3);
      box(mats.concrete, u1, u1 + 0.3, -0.5, 5, w0, back + 0.3, 3);
      box(mats.roof, u0 - 0.5, u1 + 0.5, 5, 5.15, w0 - 0.8, back + 0.3, 4);
      for (let u = u0 + 1; u <= u1 - 1; u += 14.5) box(mats.steel, u - 0.1, u + 0.1, STEP_H, 5, w0 - 0.5, w0 - 0.3, 1);
      colliders.addBox(...t.at(0, (w0 + back + 0.3) / 2), (back + 0.3 - w0) / 2, (u1 - u0) / 2 + 0.3, Math.atan2(t.tx, t.tz));
    }
    // Floodlights at the four corners, their lamps turned in towards the middle.
    for (const su of [-1, 1]) {
      for (const sw of [-1, 1]) {
        const u = su * (STRAIGHT + R1 * 0.72 + 2);
        const w = MID + sw * (R1 * 0.72 + 2);
        box(mats.steel, u - 0.25, u + 0.25, -0.4, FLOOD_H, w - 0.25, w + 0.25, 1);
        box(mats.steel, u - 1.6, u + 1.6, FLOOD_H, FLOOD_H + 2.2, w - 0.15, w + 0.15, 1);
        // The lamps: a panel facing in.
        const fw = w - sw * 0.2;
        g(mats.flood).addQuad(P(u - 1.5, FLOOD_H + 0.1, fw), P(u + 1.5, FLOOD_H + 0.1, fw), P(u + 1.5, FLOOD_H + 2.1, fw), P(u - 1.5, FLOOD_H + 2.1, fw), N(0, 0, -sw), [0, 0], [1, 0], [1, 1], [0, 1]);
        colliders.addCircle(...t.at(u, w), 0.4);
        const [x, z] = t.at(su * (STRAIGHT + R1 * 0.4), MID + sw * R1 * 0.4);
        lampSpots.push({ x, y: t.y, z, lightHeight: FLOOD_H - 1 });
      }
    }
  }
  const meshes = [];
  for (const [mat, b] of builders) {
    const m = b.toMesh(`tracks_${mat.name}`, scene);
    m.material = mat;
    m.receiveShadows = true;
    m.isPickable = false;
    m.freezeWorldMatrix();
    meshes.push(m);
  }
  const casters = meshes.filter((m) => [mats.concrete, mats.seats, mats.roof, mats.steel, mats.white].includes(m.material));
  return { meshes, casters, lampSpots };
}
