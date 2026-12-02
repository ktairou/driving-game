// Looks for ground for a race track (a closed loop of road with a short link
// to a public road) on an island, the way plan-dragstrips.mjs does for the
// strips:
//
//   node tools/plan-track.mjs [island, default britain] [--size 1.0]
//
// It tries a fixed track shape (a twisty loop about 1.5 km round) at many
// places and turns, and keeps those that are all on land, clear of every
// road, town, landmark, fuel station and drag strip, and gentle enough;
// then prints the best few as RACE_TRACKS entries for src/world/layout.js.
import * as L from "../src/world/layout.js";

const argv = process.argv.slice(2);
const islandId = argv.find((a) => !a.startsWith("--") && Number.isNaN(Number(a))) ?? "britain";
const sizeAt = argv.indexOf("--size");
const SIZE = sizeAt >= 0 ? Number(argv[sizeAt + 1]) : 1;

const { World } = await import("../src/world/world.js");
const { buildCurve } = await import("../src/world/network.js");
const { planStations } = await import("../src/world/stations.js");
const world = new World();
const stations = planStations(world);
const net = world.network;
const isl = world.islandById(islandId);

// The shape, in metres about its middle: a long main straight along the
// bottom (the start line is on it), a hairpin, a sweep and an S.
const SHAPE = [
  [-260, -130], [-120, -140], [40, -140], [200, -135], [300, -90], [330, 0], [280, 85], [180, 110],
  [90, 70], [20, 10], [-60, 20], [-90, 100], [-40, 180], [-120, 230], [-240, 200], [-320, 110], [-340, -20], [-320, -100],
].map(([x, z]) => [x * SIZE, z * SIZE]);

const ROAD_GAP = 60; // from any other road
const TOWN_GAP = 70;
const LANDMARK_GAP = 80;
const STATION_GAP = 70;
const STRIP_GAP = 80;
const GRADE = 0.06;
const LINK_MAX = 420;

const towns = L.TOWNS;
const landmarks = L.ISLANDS.flatMap((d) => d.landmarks.map((lm) => ({ ...lm, s: 1 })));
const roadPts = [];
for (const r of net.roads) for (let i = 0; i < r.count; i += 3) roadPts.push([r.points[i][0], r.points[i][1], r]);
const CELL = 100;
const grid = new Map();
for (const p of roadPts) {
  const k = `${Math.floor(p[0] / CELL)},${Math.floor(p[1] / CELL)}`;
  if (!grid.has(k)) grid.set(k, []);
  grid.get(k).push(p);
}
const nearestRoad = (x, z, reach = 5) => {
  let best = Infinity;
  let at = null;
  const gx = Math.floor(x / CELL);
  const gz = Math.floor(z / CELL);
  for (let a = -reach; a <= reach; a++) for (let b = -reach; b <= reach; b++) for (const p of grid.get(`${gx + a},${gz + b}`) ?? []) {
    const d = Math.hypot(p[0] - x, p[1] - z);
    if (d < best) {
      best = d;
      at = p;
    }
  }
  return { d: best, at };
};
const townGap = (x, z) => Math.min(...towns.map((t) => Math.hypot(x - t.x * L.WORLD_SCALE, z - t.z * L.WORLD_SCALE) - (t.radius ?? 260)));
const stripGap = (x, z) => {
  let best = Infinity;
  for (const s of L.DRAG_STRIPS) {
    const fx = Math.sin(s.heading), fz = Math.cos(s.heading);
    const u = Math.max(0, Math.min(s.length, (x - s.x) * fx + (z - s.z) * fz));
    best = Math.min(best, Math.hypot(x - (s.x + fx * u), z - (s.z + fz * u)));
  }
  return best;
};

// The island's box, from its main loop road.
const loop = net.roads.find((r) => r.id === islandId);
let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
for (const [x, z] of loop.points) {
  x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
}
const found = [];
const why = { sea: 0, road: 0, strip: 0, landmark: 0, station: 0, link: 0, town: 0, tried: 0 };
for (let cx = x0 - 500; cx <= x1 + 500; cx += 40) for (let cz = z0 - 500; cz <= z1 + 500; cz += 40) {
  if (world.islandAt(cx, cz) !== isl) continue;
  for (let turn = 0; turn < 8; turn++) {
    const a = (turn / 8) * Math.PI * 2;
    const ca = Math.cos(a), sa = Math.sin(a);
    const ctrl = SHAPE.map(([x, z]) => [cx + x * ca - z * sa, cz + x * sa + z * ca]);
    const pts = buildCurve(ctrl, L.ROAD_SAMPLE_STEP, true);
    let ok = true;
    let lo = Infinity, hi = -Infinity, roadMin = Infinity, linkTo = null;
    const h = [];
    why.tried++;
    for (let i = 0; i < pts.length && ok; i += 2) {
      const [x, z] = pts[i];
      const b = world.baseHeight(x, z);
      if (b < 4 || world.islandAt(x, z) !== isl) { ok = false; why.sea++; break; }
      h.push(b);
      lo = Math.min(lo, b); hi = Math.max(hi, b);
      const nr = nearestRoad(x, z);
      if (nr.d < ROAD_GAP) { ok = false; why.road++; break; }
      if (nr.d < roadMin && !nr.at[2].motorway && nr.at[2].style !== "drag" && !nr.at[2].bridge?.some?.(Boolean)) {
        roadMin = nr.d;
        linkTo = { from: [x, z], to: [nr.at[0], nr.at[1]], road: nr.at[2].id, i };
      }
      if (stripGap(x, z) < STRIP_GAP) { ok = false; why.strip++; break; }
      for (const lm of landmarks) if (Math.hypot(x - lm.x * L.WORLD_SCALE, z - lm.z * L.WORLD_SCALE) < LANDMARK_GAP + (lm.hill?.r ?? 40)) ok = false;
      for (const s of stations) if (Math.hypot(x - s.x, z - s.z) < STATION_GAP) ok = false;
    }
    if (ok && (!linkTo || roadMin > LINK_MAX)) why.link++;
    if (!ok || !linkTo || roadMin > LINK_MAX) continue;
    if (townGap(cx, cz) < TOWN_GAP) continue;
    // Roughness: the steepest climb over 20 m of track on the raw ground.
    let steep = 0;
    for (let i = 0; i < h.length; i++) steep = Math.max(steep, Math.abs(h[(i + 5) % h.length] - h[i]) / (5 * 2 * L.ROAD_SAMPLE_STEP));
    // The link's ground: all land.
    let linkOk = true;
    for (let t = 0; t <= 1; t += 0.05) if (world.baseHeight(linkTo.from[0] + (linkTo.to[0] - linkTo.from[0]) * t, linkTo.from[1] + (linkTo.to[1] - linkTo.from[1]) * t) < 3) linkOk = false;
    if (!linkOk) continue;
    found.push({ cx, cz, turn, a, range: hi - lo, steep, link: roadMin, linkTo, ctrl, length: pts.length * L.ROAD_SAMPLE_STEP, score: steep * 100 + (hi - lo) * 0.3 + roadMin * 0.01 });
  }
}
found.sort((p, q) => p.score - q.score);
console.log(JSON.stringify(why));
console.log(`${found.length} places on ${islandId}; the best:`);
const r1 = (v) => Math.round(v * 10) / 10;
const seen = [];
for (const f of found) {
  if (seen.some((s) => Math.hypot(s.cx - f.cx, s.cz - f.cz) < 300)) continue;
  seen.push(f);
  console.log(`  at ${f.cx},${f.cz} turn ${f.turn}: ${Math.round(f.length)} m round, heights span ${r1(f.range)} m, steepest raw ${r1(f.steep * 100)} %, link ${Math.round(f.link)} m to ${f.linkTo.road}`);
  console.log(`    { id: "track-${islandId}", name: "", island: "${islandId}", points: ${JSON.stringify(f.ctrl.map((p) => p.map(r1)))}, link: ${JSON.stringify([f.linkTo.to.map(r1), f.linkTo.from.map(r1)])} },`);
  if (seen.length >= 5) break;
}
