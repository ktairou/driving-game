import { DynamicTexture, PBRMaterial, RawTexture, Texture } from "@babylonjs/core";
import { GeometryBuilder } from "../geom.js";
import { mulberry32 } from "../noise.js";
import { inTown } from "./road.js";
import { FORESTS, ISLANDS, LANES, ROAD_HALF_WIDTH } from "./layout.js";
import { planLane } from "./lanes.js";
import { plainMaterial, rgb } from "./materials.js";
import { forestDensity } from "./nature.js";
import { fieldAt } from "./farmland.js";

// Dirt tracks to drive through the forests. Each leaves a road, winds through
// thick woods and comes out on a road again somewhere else, under a wooden
// arch with its name at either end. The trees stand close beside it
// (nature.js plants them along it), never on it.
//
// A track isn't a road: the traffic and the self-driver keep off it. It is a
// strip of earth laid on the ground. Where each goes is frozen in layout.js
// (FORESTS), found by searchForests below.

export const TRACK_HW = 2.7; // half its width
const CLEAR = 4.9; // trees keep this far from its middle
const STEP = 1.5; // metres between its samples
const CELL = 12;

// Its samples, [{ x, z, tx, tz }], along a smooth line through `knots` (the
// first and last of them on the road it leaves and the one it comes out on).
export function trackLine(knots) {
  // A smooth line through them (Catmull-Rom), sampled evenly.
  const fine = [];
  for (let k = 1; k + 2 < knots.length; k++) {
    const [p0, p1, p2, p3] = [knots[k - 1], knots[k], knots[k + 1], knots[k + 2]];
    for (let s = 0; s < 40; s++) {
      const t = s / 40;
      const f = (i) => 0.5 * (2 * p1[i] + (p2[i] - p0[i]) * t + (2 * p0[i] - 5 * p1[i] + 4 * p2[i] - p3[i]) * t * t + (3 * p1[i] - p0[i] - 3 * p2[i] + p3[i]) * t * t * t);
      fine.push([f(0), f(1)]);
    }
  }
  fine.push(knots[knots.length - 2]);
  const points = [fine[0]];
  let left = STEP;
  for (let k = 1; k < fine.length; k++) {
    let [ax, az] = fine[k - 1];
    const [bx, bz] = fine[k];
    let d = Math.hypot(bx - ax, bz - az);
    while (d >= left) {
      [ax, az] = [ax + ((bx - ax) * left) / d, az + ((bz - az) * left) / d];
      points.push([ax, az]);
      d -= left;
      left = STEP;
    }
    left -= d;
  }
  return points.map(([x, z], i) => {
    const [a, b] = [points[Math.max(0, i - 1)], points[Math.min(points.length - 1, i + 1)]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return { x, z, tx: (b[0] - a[0]) / l, tz: (b[1] - a[1]) / l };
  });
}

// Lays them out (and the thin country lanes: lanes.js), and keeps everything
// planned after them off them (isClear).
export function planForests(world) {
  const tracks = [];
  for (const def of FORESTS) {
    const line = trackLine(def.knots);
    tracks.push({ ...def, line, length: line.length * STEP });
  }
  const lanes = LANES.map((def) => planLane(def, trackLine(def.knots)));
  const cells = new Map();
  for (const t of [...tracks, ...lanes]) {
    for (const p of t.line) {
      const k = `${Math.floor(p.x / CELL)}_${Math.floor(p.z / CELL)}`;
      cells.has(k) ? cells.get(k).push(p) : cells.set(k, [p]);
    }
  }
  // How far (x, z) is from the middle of a track, up to 12 m (else 12).
  world.trackDistance = (x, z) => {
    let best = CELL;
    const [cx, cz] = [Math.floor(x / CELL), Math.floor(z / CELL)];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const p of cells.get(`${cx + i}_${cz + j}`) ?? []) best = Math.min(best, Math.hypot(p.x - x, p.z - z) - (p.more ?? 0)); // (more: a lane's passing place)
    return best;
  };
  world.trackClear = CLEAR;
  world.lanes = lanes;
  return (world.forests = tracks);
}

// Where the trees go along a track: rows either side, closest first, thinning
// out away from it. `treeSpot`: the ground's height where one can stand, else
// null (nature.js). About `want` of them.
export function treesAlong(track, want, firAbove, treeSpot) {
  const rand = mulberry32(Math.round(track.line[0].x * 7 + track.line[0].z));
  const out = [];
  const spot = (x, z) => {
    if (out.some((o) => Math.hypot(o.x - x, o.z - z) < 4.6)) return;
    const y = treeSpot(x, z);
    if (y !== null) out.push({ x, z, y, r: rand(), firAbove, wood: true });
  };
  for (const [w, gap, share] of [[5.8, 7, 1], [12, 7.5, 0.92], [18.5, 8.5, 0.8], [26, 10, 0.7], [34, 12, 0.55]]) {
    for (let s = 8; s < track.length - 8 && out.length < want; s += gap) {
      for (const side of [-1, 1]) {
        if (rand() > share) continue;
        const p = track.line[Math.min(track.line.length - 1, Math.round((s + (rand() - 0.5) * gap * 0.7) / STEP))];
        const off = side * (w + rand() * 2.6);
        spot(p.x + p.tz * off, p.z - p.tx * off);
      }
    }
  }
  return out;
}

// The earth: two worn ruts with grass coming up between them, its edges
// broken. u across, v along (4 m).
function earthPicture(scene) {
  const [w, h] = [128, 256];
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext("2d", { willReadFrequently: true });
  const rand = mulberry32(404);
  c.fillStyle = "rgb(112, 84, 56)";
  c.fillRect(0, 0, w, h);
  const spots = (n, make) => {
    for (let i = 0; i < n; i++) {
      const [x, y, r, colour, flat = 1] = make();
      c.fillStyle = colour;
      for (const dy of [-h, 0, h]) {
        c.beginPath();
        c.ellipse(x, y + dy, r, r * flat, rand() * 3, 0, 7);
        c.fill();
      }
    }
  };
  spots(500, () => [rand() * w, rand() * h, 3 + rand() * 9, `rgba(${90 + rand() * 60}, ${66 + rand() * 46}, ${42 + rand() * 32}, 0.3)`, 0.8]);
  // Ruts, packed darker.
  for (const x of [w * 0.28, w * 0.72]) {
    const g = c.createLinearGradient(x - 17, 0, x + 17, 0);
    g.addColorStop(0, "rgba(72, 51, 33, 0)");
    g.addColorStop(0.3, "rgba(72, 51, 33, 0.75)");
    g.addColorStop(0.7, "rgba(72, 51, 33, 0.75)");
    g.addColorStop(1, "rgba(72, 51, 33, 0)");
    c.fillStyle = g;
    c.fillRect(x - 17, 0, 34, h);
  }
  // Grass down the middle and at the sides; stones; a few old leaves.
  spots(260, () => [w / 2 + (rand() + rand() - 1) * 15, rand() * h, 1.5 + rand() * 3, `rgba(${72 + rand() * 34}, ${104 + rand() * 40}, ${36 + rand() * 20}, 0.75)`, 0.5]);
  spots(300, () => [(rand() < 0.5 ? 0 : w) + (rand() + rand() - 1) * 24, rand() * h, 2 + rand() * 4, `rgba(${66 + rand() * 34}, ${98 + rand() * 40}, ${34 + rand() * 20}, 0.8)`, 0.6]);
  spots(120, () => [rand() * w, rand() * h, 0.8 + rand() * 1.8, `rgba(${150 + rand() * 50}, ${140 + rand() * 45}, ${124 + rand() * 40}, 0.8)`, 0.7]);
  const img = c.getImageData(0, 0, w, h);
  const px = img.data;
  const edge = (y) => 9 + 4 * Math.sin((y / h) * 12.566) + 3 * Math.sin((y / h) * 31.416 + 1);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const d = Math.min(x - edge(y), w - 1 - edge((y + 90) % h) - x);
      px[(y * w + x) * 4 + 3] = Math.max(0, Math.min(255, 128 + d * 18 + (rand() - 0.5) * 70));
    }
  }
  canvas.width = canvas.height = 1;
  const t = RawTexture.CreateRGBATexture(new Uint8Array(px.buffer), w, h, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
  t.name = "trackEarth";
  t.hasAlpha = true;
  t.wrapU = Texture.CLAMP_ADDRESSMODE;
  t.wrapV = Texture.WRAP_ADDRESSMODE;
  t.anisotropicFilteringLevel = 8;
  if (t._texture) t._texture._bufferView = null;
  return t;
}

// Their names, carved and painted on boards.
const [BOARD_W, BOARD_H] = [512, 96];
function boardPicture(scene, tracks) {
  const t = new DynamicTexture("forestBoards", { width: BOARD_W, height: BOARD_H * tracks.length }, scene, true);
  const c = t.getContext();
  const rand = mulberry32(5);
  tracks.forEach((tr, k) => {
    const y = k * BOARD_H;
    c.fillStyle = "#6b4526";
    c.fillRect(0, y, BOARD_W, BOARD_H);
    for (let i = 0; i < 26; i++) {
      c.fillStyle = `rgba(${rand() < 0.5 ? "40, 22, 8" : "170, 120, 70"}, ${0.08 + rand() * 0.14})`;
      c.fillRect(0, y + rand() * BOARD_H, BOARD_W, 1 + rand() * 3);
    }
    c.strokeStyle = "#f3e3b8";
    c.lineWidth = 4;
    c.strokeRect(7, y + 7, BOARD_W - 14, BOARD_H - 14);
    // A little tree at each end.
    for (const x of [44, BOARD_W - 44]) {
      c.fillStyle = "#f3e3b8";
      c.fillRect(x - 3, y + 62, 6, 14);
      for (const [top, wide] of [[20, 12], [32, 17], [44, 22]]) {
        c.beginPath();
        c.moveTo(x, y + top);
        c.lineTo(x - wide, y + top + 22);
        c.lineTo(x + wide, y + top + 22);
        c.fill();
      }
    }
    c.textAlign = "center";
    c.textBaseline = "middle";
    let s = 48;
    do c.font = `700 ${s}px Georgia, serif`;
    while (c.measureText(tr.name).width > BOARD_W - 150 && --s > 20);
    c.fillText(tr.name, BOARD_W / 2, y + BOARD_H / 2 + 2);
  });
  t.update();
  return t;
}

export function buildForests(scene, world, colliders, tracks) {
  if (!tracks.length) return { meshes: [], casters: [] };
  const earth = new PBRMaterial("forestTrack", scene);
  earth.albedoTexture = earthPicture(scene);
  earth.useAlphaFromAlbedoTexture = true;
  earth.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
  earth.metallic = 0;
  earth.roughness = 1;
  earth.zOffset = -2;
  const wood = plainMaterial(scene, "archWood", rgb(0.2, 0.115, 0.055), { roughness: 0.9 });
  const board = plainMaterial(scene, "forestBoard", rgb(1, 1, 1), { roughness: 0.8 });
  board.albedoTexture = boardPicture(scene, tracks);
  const meshes = [];
  const casters = [];
  const boards = new GeometryBuilder();
  const frames = new GeometryBuilder();
  const box = (u, n, o, [u0, u1], [y0, y1], [n0, n1]) => {
    const at = (a, y, b) => [o[0] + u[0] * a + n[0] * b, o[1] + y, o[2] + u[1] * a + n[1] * b];
    const side = (p, q, r, s, d) => frames.addQuad(p, q, r, s, d, [0, 0], [1, 0], [1, 1], [0, 1]);
    side(at(u0, y0, n1), at(u1, y0, n1), at(u1, y1, n1), at(u0, y1, n1), [n[0], 0, n[1]]);
    side(at(u0, y0, n0), at(u1, y0, n0), at(u1, y1, n0), at(u0, y1, n0), [-n[0], 0, -n[1]]);
    side(at(u1, y0, n0), at(u1, y0, n1), at(u1, y1, n1), at(u1, y1, n0), [u[0], 0, u[1]]);
    side(at(u0, y0, n0), at(u0, y0, n1), at(u0, y1, n1), at(u0, y1, n0), [-u[0], 0, -u[1]]);
    side(at(u0, y1, n0), at(u1, y1, n0), at(u1, y1, n1), at(u0, y1, n1), [0, 1, 0]);
    side(at(u0, y0, n0), at(u1, y0, n0), at(u1, y0, n1), at(u0, y0, n1), [0, -1, 0]);
  };
  tracks.forEach((t, k) => {
    const g = new GeometryBuilder();
    const across = [-1, -0.5, 0, 0.5, 1];
    t.line.forEach((p, i) => {
      for (const a of across) {
        const [x, z] = [p.x + p.tz * a * TRACK_HW, p.z - p.tx * a * TRACK_HW];
        g.addVertex([x, world.surfaceHeight(x, z) + 0.035, z], world.getNormal(x, z, 3), [(a + 1) / 2, (i * STEP) / 4]);
      }
      if (!i) return;
      const b = i * 5;
      for (let q = 0; q < 4; q++) {
        g.addTriangle(b - 5 + q, b - 4 + q, b + 1 + q, [0, 1, 0]);
        g.addTriangle(b - 5 + q, b + 1 + q, b + q, [0, 1, 0]);
      }
    });
    const m = g.toMesh(`forestTrack_${k}`, scene);
    m.material = earth;
    m.receiveShadows = true;
    m.isPickable = false;
    m.freezeWorldMatrix();
    meshes.push(m);
    // The arch at each end, its board facing out to the road.
    for (const i of [Math.round(8 / STEP), t.line.length - 1 - Math.round(8 / STEP)]) {
      const p = t.line[i];
      const out = i < t.line.length / 2 ? -1 : 1;
      const n = [p.tx * out, p.tz * out];
      const u = [n[1], -n[0]]; // (to the right of somebody looking at it)
      const half = 3.7;
      const feet = [-1, 1].map((s) => world.getHeight(p.x + u[0] * s * half, p.z + u[1] * s * half));
      const y = Math.max(...feet);
      const o = [p.x, y, p.z];
      for (const [s, foot] of [[-1, feet[0]], [1, feet[1]]]) {
        box(u, n, o, [s * half - 0.19, s * half + 0.19], [foot - y - 0.4, 4.7], [-0.19, 0.19]);
        colliders.addCircle(p.x + u[0] * s * half, p.z + u[1] * s * half, 0.24);
      }
      box(u, n, o, [-half - 0.7, half + 0.7], [4.7, 5.0], [-0.17, 0.17]);
      // (The board hangs from the beam.)
      box(u, n, o, [-2.3, 2.3], [3.72, 4.62], [-0.05, 0.05]);
      const [v0, v1] = [1 - (k + 1) / tracks.length, 1 - k / tracks.length];
      for (const f of [1, -1]) {
        const at = (a, h) => [o[0] + u[0] * a * f + n[0] * 0.085 * f, o[1] + h, o[2] + u[1] * a * f + n[1] * 0.085 * f];
        boards.addQuad(at(-2.25, 3.75), at(2.25, 3.75), at(2.25, 4.59), at(-2.25, 4.59), [n[0] * f, 0, n[1] * f], [1, v0], [0, v0], [0, v1], [1, v1]);
      }
    }
  });
  for (const [g, name, mat] of [[frames, "forestArches", wood], [boards, "forestBoards", board]]) {
    const m = g.toMesh(name, scene);
    m.material = mat;
    m.receiveShadows = true;
    m.isPickable = false;
    m.freezeWorldMatrix();
    meshes.push(m);
    casters.push(m);
  }
  return { meshes, casters };
}

// Looks for places for them (run in the finished game; the best go in
// layout.js): the gentlest ways through the thick of the forest from one
// place on a country's roads to another, off everything else.
const GRID = 8;
// (With `lane`, the country lanes of lanes.js instead: over open farmland,
// on flatter ground, in every country.)
export function searchForests(world, { min = 420, max = 900, each = 3, starts = 70, lane = false } = {}) {
  const found = [];
  for (const isl of ISLANDS.filter((i) => lane || i.climate !== "desert")) {
    const n = Math.floor((isl.half * 2) / GRID);
    const [x0, z0] = [isl.cx - isl.half, isl.cz - isl.half];
    const at = (k) => [x0 + (k % n) * GRID, z0 + Math.floor(k / n) * GRID];
    const cellOf = (x, z) => Math.round((z - z0) / GRID) * n + Math.round((x - x0) / GRID);
    const island = world.islandById(isl.id);
    const high = new Float32Array(n * n);
    const cost = new Float32Array(n * n).fill(Infinity);
    for (let k = 0; k < n * n; k++) {
      const [x, z] = at(k);
      if ((high[k] = world.getHeight(x, z)) < 4 || inTown(x, z, 25) || world.getRoadDistance(x, z) < ROAD_HALF_WIDTH + 11 || world.deckHeight(x, z) !== null) continue;
      if (![[0, 0], [9, 0], [-9, 0], [0, 9], [0, -9]].every(([a, b]) => world.isClear(x + a, z + b))) continue;
      const flat = world.getNormal(x, z, 4)[1];
      if (flat < (lane ? 0.86 : 0.89)) continue;
      const f = fieldAt(island, x, z);
      if (lane) cost[k] = 1 + (1 - flat) * 30 + forestDensity(x, z) * 3 + (f ? 1 - f.farm : 1);
      else cost[k] = 1 + (1 - flat) * 16 + 5 * Math.max(0, 0.66 - forestDensity(x, z)) * 4 + (f ? f.farm * 7 : 0);
    }
    // Ways in: from an ordinary road, straight off it to the first free cell.
    const ways = [];
    for (const road of world.network.roads) {
      if (road.island !== isl.id || road.motorway || road.slip || road.dual || road.hw || road.strip) continue;
      for (let i = 14; i + 14 < road.count; i += 7) {
        if (road.bridge[i]) continue;
        const [[px, pz], [tx, tz]] = [road.points[i], road.tangents[i]];
        for (const side of [-1, 1]) {
          const off = (w) => [px + tz * side * w, pz - tx * side * w];
          const [ix, iz] = off(ROAD_HALF_WIDTH + 17);
          const k = cellOf(ix, iz);
          const step = Math.abs(world.getHeight(ix, iz) - road.heights[i]);
          if (!(cost[k] < 4.5) || step > 3.2 || world.network.isNearMeeting(px, pz, 45) || !world.isClear(...off(ROAD_HALF_WIDTH + 4)) || !world.isClear(...off(ROAD_HALF_WIDTH + 10))) continue;
          ways.push({ k, knots: [off(ROAD_HALF_WIDTH - 7), off(ROAD_HALF_WIDTH - 0.5), off(ROAD_HALF_WIDTH + 9)], x: ix, z: iz, dense: forestDensity(ix, iz), road: road.id, i });
        }
      }
    }
    ways.sort((a, b) => (lane ? a.dense - b.dense : b.dense - a.dense));
    const from = [];
    for (const w of ways) if (from.length < starts && from.every((q) => Math.hypot(q.x - w.x, q.z - w.z) > 45)) from.push(w);
    const list = [];
    for (const a of from) {
      // The cheapest way from it to everywhere near (Dijkstra, in steps of cost).
      const best = new Float32Array(n * n).fill(Infinity);
      const prev = new Int32Array(n * n).fill(-1);
      const queue = [[a.k]];
      best[a.k] = 0;
      for (let d = 0; d < queue.length && d < 4000; d++) {
        for (const k of queue[d] ?? []) {
          if (Math.floor(best[k] * 2) !== d) continue;
          for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
            const q = k + i + j * n;
            if (!(cost[q] < Infinity)) continue;
            const l = i && j ? 1.414 : 1;
            const grade = Math.abs(high[q] - high[k]) / (GRID * l);
            if (grade > (lane ? 0.2 : 0.24)) continue;
            const c = best[k] + l * cost[q] * (1 + grade * 9);
            if (c < best[q] - 0.001) {
              best[q] = c;
              prev[q] = k;
              (queue[Math.floor(c * 2)] ??= []).push(q);
            }
          }
        }
        queue[d] = null;
      }
      for (const b of from) {
        if (b === a || best[b.k] === Infinity) continue;
        const path = [];
        for (let k = b.k; k >= 0; k = prev[k]) path.push(at(k));
        path.reverse();
        const length = path.length * GRID * 1.12;
        if (length < min || length > max) continue;
        const dense = path.reduce((s, p) => s + forestDensity(...p), 0) / path.length;
        list.push({ a, b, path, length, score: (lane ? -dense : dense) + Math.min(length, 700) / 7000 - best[b.k] / path.length / 40 });
      }
    }
    list.sort((p, q) => q.score - p.score);
    const picks = [];
    for (const c of list) {
      const near = picks.some((p) => c.path.some((u, i) => i % 4 === 0 && p.path.some((v, j) => j % 4 === 0 && Math.hypot(u[0] - v[0], u[1] - v[1]) < 130)));
      if (near) continue;
      // Every fifth step of the way, weaving a little from side to side.
      const knots = [...c.a.knots];
      for (let i = 4, s = 1; i < c.path.length - 3; i += 5, s = -s) {
        const [p, q, r] = [c.path[i - 2], c.path[i], c.path[i + 2] ?? c.path[i]];
        const l = Math.hypot(r[0] - p[0], r[1] - p[1]) || 1;
        knots.push([q[0] - ((r[1] - p[1]) / l) * 5 * s, q[1] + ((r[0] - p[0]) / l) * 5 * s]);
      }
      knots.push(...[...c.b.knots].reverse());
      picks.push({ ...c, knots: knots.map((p) => p.map((v) => Math.round(v * 10) / 10)) });
      if (picks.length >= each) break;
    }
    found.push({ island: isl.id, ways: from.length, options: list.length, picks: picks.map(({ a, b, length, score, knots, path }) => ({ from: [a.road, a.i], to: [b.road, b.i], length: Math.round(length), score, dense: path.reduce((s, p) => s + forestDensity(...p), 0) / path.length, knots })) });
  }
  return found;
}
