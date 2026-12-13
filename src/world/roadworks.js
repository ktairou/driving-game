// Road works, on the motorways (layout.js ROADWORKS) and out in the country
// (COUNTRY_WORKS; what stands in them is roadworksSite.js): where each one's cones,
// signs and arrow board stand, which lane traffic keeps out of, and the
// lower speed limit through them. No drawing here (cones.js does that), so
// traffic, the speed limit and the planning tools can all use it.
import { COUNTRY_WORKS, ROADWORKS, MOTORWAY, ROAD_HALF_WIDTH, ROAD_LANE, ROAD_LANES, ROAD_SAMPLE_STEP } from "./layout.js";

export const WORKS_LIMIT = 80; // km/h, from the lane closed sign to the end
export const COUNTRY_LIMIT = 50; // ...out in the country
const TAPER = 60; // metres over which the cones close the lane at the start
const END_TAPER = 30; // ...and open it again at the end
const CONE_GAP = 9; // metres between cones along the closed lane
const TAPER_GAP = 5; // ...and across the tapers
const MOVE_OVER = 250; // metres before the cones that traffic leaves the lane
const LIMIT_FROM = 200; // metres before the cones that the lower limit starts
// The same out in the country, where everything is slower and closer together.
const COUNTRY = { half: 34, taper: 26, endTaper: 14, gap: 5, signs: [100, 72], limitFrom: 70, moveOver: 110 };
const LIFT = 0.04; // (the road surface sits this far above its centre line heights)

let zones = [];

// Where on the road (sample s, which may be fractional) and how far out from
// its middle (`off`, + to the right going up the samples): [x, y, z], and
// the direction along the road there.
function along(road, s, off) {
  const i = Math.max(0, Math.min(road.count - 2, Math.floor(s)));
  const t = Math.max(0, Math.min(1, s - i));
  const [ax, az] = road.points[i];
  const [bx, bz] = road.points[i + 1];
  const x = ax + (bx - ax) * t;
  const z = az + (bz - az) * t;
  const y = road.heights[i] + (road.heights[i + 1] - road.heights[i]) * t + LIFT;
  const [tx, tz] = road.tangents[i];
  return { p: [x + tz * off, y, z - tx * off], tx, tz };
}

// Plans every zone (once, at the start).
export function planRoadworks(world) {
  const { median, lane: L, lanes, shoulder } = MOTORWAY;
  zones = [];
  for (const def of ROADWORKS) {
    const road = world.network.roads.find((r) => r.id === def.motorway);
    if (!road) continue;
    const { dir, lane } = def;
    const S = (m) => m / ROAD_SAMPLE_STEP; // metres from the start -> samples
    const i0 = S(def.from);
    const i1 = S(def.to);
    // (+ to the right going up the samples) the side this carriageway is on.
    const side = (road.drive === "left" ? -1 : 1) * dir;
    // The closed lane's edges, out from the middle: near (next to the open
    // lanes) and far (the hard shoulder's or the central reserve's side).
    const inner = median + (lanes - 1 - lane) * L;
    const outer = inner + L;
    const nearEdge = lane === 0 ? inner : outer;
    const farEdge = lane === 0 ? outer - 0.4 : inner + 0.3;
    const line = nearEdge + (lane === 0 ? 0.35 : -0.35);
    const cones = [];
    const put = (s, off) => {
      const a = along(road, s, side * off);
      cones.push({ x: a.p[0], y: a.p[1], z: a.p[2], yaw: Math.atan2(a.tx * dir, a.tz * dir) });
    };
    // In along the taper, down the lane, and back out again at the end.
    const len = Math.abs(i1 - i0);
    for (let m = 0; m <= TAPER; m += TAPER_GAP) put(i0 - dir * S(TAPER - m), farEdge + (line - farEdge) * (m / TAPER));
    for (let m = CONE_GAP; m < len * ROAD_SAMPLE_STEP; m += CONE_GAP) put(i0 + dir * S(m), line);
    for (let m = 0; m <= END_TAPER; m += TAPER_GAP) put(i1 + dir * S(m), line + (farEdge - line) * (m / END_TAPER));
    // Signs on the hard shoulder, facing the traffic; the arrow board in the
    // closed lane just past the taper.
    const shoulderOff = median + lanes * L + shoulder - 0.8;
    const face = (s, off) => {
      const a = along(road, s, side * off);
      return { x: a.p[0], y: a.p[1], z: a.p[2], fx: a.tx * dir, fz: a.tz * dir };
    };
    const signs = [
      { kind: "works", ...face(S(def.signs[0]), shoulderOff) },
      { kind: "closed", ...face(S(def.signs[1]), shoulderOff) },
      { kind: "arrow", ...face(i0 + dir * S(10), (inner + outer) / 2) },
    ];
    // Which side of the open lanes the closed one is on, as the driver sees
    // it (the hard shoulder is on the right where they drive on the right):
    // the arrow points away from it, the sign shows it.
    const closedOnRight = (lane === 0) === (road.drive !== "left");
    const lo = Math.min(i0 - dir * S(LIMIT_FROM), i1 + dir * S(END_TAPER));
    const hi = Math.max(i0 - dir * S(LIMIT_FROM), i1 + dir * S(END_TAPER));
    const box = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = Math.floor(Math.max(0, lo)); i <= Math.min(road.count - 1, Math.ceil(hi)); i++) {
      const [x, z] = road.points[i];
      box[0] = Math.min(box[0], x - 20);
      box[1] = Math.min(box[1], z - 20);
      box[2] = Math.max(box[2], x + 20);
      box[3] = Math.max(box[3], z + 20);
    }
    zones.push({ road, dir, lane, i0, i1, side, cones, signs, closedOnRight, lo, hi, box, halfWidth: median + lanes * L + shoulder, limit: WORKS_LIMIT, moveOver: MOVE_OVER });
  }
  for (const def of COUNTRY_WORKS) countryZone(world, def);
  return zones;
}

// One out in the country: the lane by the verge closed, for traffic going up
// the road's samples.
function countryZone(world, def) {
  const C = COUNTRY;
  const road = world.network.roads.find((r) => r.id === def.road);
  if (!road) return;
  const S = (m) => m / ROAD_SAMPLE_STEP;
  const left = world.islandAt(...road.points[def.at])?.def.drive === "left";
  const side = left ? -1 : 1;
  const inner = (ROAD_LANES - 1) * ROAD_LANE;
  const outer = inner + ROAD_LANE;
  const line = inner + 0.3;
  const i0 = def.at - S(C.half);
  const i1 = def.at + S(C.half);
  const cones = [];
  const put = (s, off) => {
    const a = along(road, s, side * off);
    cones.push({ x: a.p[0], y: a.p[1], z: a.p[2], yaw: Math.atan2(a.tx, a.tz) });
  };
  for (let m = 0; m <= C.taper; m += 3.7) put(i0 - S(C.taper - m), outer + (line - outer) * (m / C.taper));
  for (let m = C.gap; m < C.half * 2; m += C.gap) put(i0 + S(m), line);
  for (let m = 0; m <= C.endTaper; m += 3.5) put(i1 + S(m), line + (outer - line) * (m / C.endTaper));
  // (The signs on the grass, just off the road, and no trees in front of them.)
  const signs = C.signs.map((m, k) => {
    const a = along(road, i0 - S(m), side * (ROAD_HALF_WIDTH + 1.5));
    (world.clearAreas ??= []).push({ x: a.p[0] - a.tx * 9, z: a.p[2] - a.tz * 9, r: 11 });
    return { kind: k ? "closed" : "works", x: a.p[0], y: world.getHeight(a.p[0], a.p[2]), z: a.p[2], fx: a.tx, fz: a.tz };
  });
  {
    const a = along(road, i0 + S(9), side * (inner + ROAD_LANE / 2));
    signs.push({ kind: "arrow", x: a.p[0], y: a.p[1], z: a.p[2], fx: a.tx, fz: a.tz });
  }
  const lo = i0 - S(C.limitFrom);
  const hi = i1 + S(C.endTaper);
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = Math.floor(Math.max(0, lo - S(40))); i <= Math.min(road.count - 1, Math.ceil(hi)); i++) {
    const [x, z] = road.points[i];
    box[0] = Math.min(box[0], x - 20);
    box[1] = Math.min(box[1], z - 20);
    box[2] = Math.max(box[2], x + 20);
    box[3] = Math.max(box[3], z + 20);
  }
  // Where things stand in the closed lane: u metres past its middle point, w
  // out from the middle of the lane.
  const spot = (u, w) => along(road, def.at + S(u), side * (inner + ROAD_LANE / 2 + w));
  zones.push({ road, dir: 1, lane: 0, i0, i1, side, cones, signs, closedOnRight: !left, lo, hi, box, halfWidth: ROAD_HALF_WIDTH + 1, limit: COUNTRY_LIMIT, moveOver: C.moveOver, country: true, spot });
}

export const roadworks = () => zones;

// The lane traffic going `dir` at sample s of `road` must keep out of
// (from a way before the cones to just past them), or -1.
export function closedLane(road, s, dir) {
  for (const z of zones) {
    if (z.road !== road || z.dir !== dir) continue;
    const p = (s - z.i0) * dir * ROAD_SAMPLE_STEP; // metres past the start of the cones
    const len = Math.abs(z.i1 - z.i0) * ROAD_SAMPLE_STEP;
    if (p > -z.moveOver && p < len + END_TAPER + 10) return z.lane;
  }
  return -1;
}

// The speed limit at (x, z) if it's on a carriageway through road works
// (from the lane closed sign to the end), else null.
export function worksLimitAt(x, z) {
  for (const w of zones) {
    if (x < w.box[0] || x > w.box[2] || z < w.box[1] || z > w.box[3]) continue;
    const r = w.road;
    let best = -1;
    let bestD = Infinity;
    for (let i = Math.floor(Math.max(0, w.lo)); i <= Math.min(r.count - 1, Math.ceil(w.hi)); i += 2) {
      const d = (r.points[i][0] - x) ** 2 + (r.points[i][1] - z) ** 2;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    if (best < 0) continue;
    const [px, pz] = r.points[best];
    const [tx, tz] = r.tangents[best];
    const across = (x - px) * tz - (z - pz) * tx; // + to the right going up the samples
    if (across * w.side > 0 && Math.abs(across) < w.halfWidth + 1) return w.limit;
  }
  return null;
}
