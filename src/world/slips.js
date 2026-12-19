import { clamp, lerp, smoothstep } from "../noise.js";
import { DRAG_STRIPS, FUEL_STATIONS, HOME, ISLANDS, MOTORWAY, RACE_TRACKS, ROADWORKS, ROAD_HALF_WIDTH, ROAD_SAMPLE_STEP, ROUNDABOUTS, SLIPS, SPEED_TRAPS, TOWNS } from "./layout.js";
import { MOTORWAY_HW, widthShare } from "./motorway.js";

// Slip roads: short one-way roads between an ordinary road and a motorway
// running near it, so cars join and leave it at speed, part way along. Along
// the motorway a slip road runs beside the slow lane for a good way (an extra
// lane, to speed up or slow down in) and then tapers into it.
//
// Which ones there are was searched for once (searchSlips: clear of
// everything else, no bend too tight, no climb too steep) and frozen in
// layout.js SLIPS.
//
// A slip road is a road of its own in the network (style "slip"), always from
// the ordinary road (sample 0) to the motorway (its last sample), with:
//   slip: { on (leads onto the motorway), motorway, dir (the way the
//     carriageway goes along the motorway's samples), side (+1 its right),
//     gore (the sample from which it overlaps the motorway's edge),
//     toward (which side of it the motorway is, going up its samples: +1 right),
//     at (the motorway's sample beside its last one),
//     number (its junction's, counted along the motorway from its start),
//     w, beside (each sample's distance out from the motorway's middle, and
//     the motorway's sample beside it) }

const STEP = ROAD_SAMPLE_STEP;
export const SLIP_HW = 5; // half its width: one wide lane and its edges
const LANES_OUT = MOTORWAY.median + MOTORWAY.lanes * MOTORWAY.lane; // the slow lane's outer edge
const W_BESIDE = LANES_OUT + 2.3; // the extra lane's middle
const W_IN = LANES_OUT - MOTORWAY.lane / 2; // the slow lane's middle
const BESIDE = 70; // metres it runs beside the slow lane...
const TAPER = 56; // ...and then tapers into it
const MIN_RADIUS = 24;
const STEEPEST = 0.095;

// 0 to 1, as steadily as can be, with both ends eased (so nowhere much
// steeper than the whole).
const climb = (t) => {
  const E = 0.16;
  const k = 1 / (1 - E);
  return t < E ? (k * t * t) / (2 * E) : t > 1 - E ? 1 - (k * (1 - t) ** 2) / (2 * E) : k * (t - E / 2);
};

// Adds the slip roads to the network (network.js), once its other roads are
// laid. `buildCurve`: network.js's.
export function planSlips(net, world, buildCurve) {
  net.merges = []; // where each meets its motorway: { road, motorway, at, dir, on, side }
  for (const def of SLIPS) {
    const p = layOut(net, def, buildCurve);
    if (!p) {
      console.warn("No slip road at", def.motorway, def.i);
      continue;
    }
    const road = net._add(p.road);
    net.junctions.push({ road, end: 0, other: p.R, at: def.k, oneWay: road.slip.on ? "in" : "out" });
    net.merges.push({ road, motorway: p.M, at: road.slip.at, dir: road.slip.dir, on: road.slip.on, side: road.slip.side, other: p.R, i: def.i });
  }
  // The junctions' numbers: those near each other to the same road share one.
  for (const M of new Set(net.merges.map((m) => m.motorway))) {
    let number = 0;
    let last = null;
    for (const m of net.merges.filter((q) => q.motorway === M).sort((a, b) => a.i - b.i)) {
      if (!last || m.other !== last.other || m.i - last.i > 130) number++;
      m.number = m.road.slip.number = number;
      last = m;
    }
  }
}

// A slip road's line and heights. def: { motorway (id), i (the motorway's
// sample where it comes alongside), side (+1 the right of its samples), e
// (+1: it goes on up the samples from there), road (id), k (that road's
// sample it starts from), a and b (how far its curve swings out at each
// end, as shares of the way across: 0.42 and 0.5 unless it says) }.
export function layOut(net, def, buildCurve) {
  const M = net.roads.find((r) => r.id === def.motorway);
  const R = net.roads.find((r) => r.id === def.road);
  if (!M || !R) return null;
  const { side, e } = def;
  const n = M.count;
  const dir = side * (M.drive === "left" ? -1 : 1); // the way this side's carriageway goes
  const on = e === dir;
  // A point beside the motorway, a metres further on than `i` and w metres out.
  const beside = (a, w) => {
    const u = clamp(def.i + (e * a) / STEP, 0, n - 1.001);
    const i = Math.floor(u);
    const t = u - i;
    const tx = lerp(M.tangents[i][0], M.tangents[i + 1][0], t);
    const tz = lerp(M.tangents[i][1], M.tangents[i + 1][1], t);
    return [lerp(M.points[i][0], M.points[i + 1][0], t) + side * tz * w, lerp(M.points[i][1], M.points[i + 1][1], t) - side * tx * w];
  };
  const P = R.points[def.k];
  const T = R.tangents[def.k];
  const G = beside(0, W_BESIDE);
  // A smooth curve: out square from the ordinary road, in alongside the motorway.
  const s = Math.sign((G[0] - P[0]) * T[1] - (G[1] - P[1]) * T[0]) || 1;
  const N = [T[1] * s, -T[0] * s];
  const gap = Math.hypot(G[0] - P[0], G[1] - P[1]);
  const on1 = beside(4, W_BESIDE);
  const al = Math.hypot(on1[0] - G[0], on1[1] - G[1]) || 1;
  const D = [(on1[0] - G[0]) / al, (on1[1] - G[1]) / al];
  const l0 = gap * (def.a ?? 0.42);
  const l1 = gap * (def.b ?? 0.5);
  const ctrl = [];
  for (let j = 0; j <= 10; j++) {
    const t = j / 10;
    const v = 1 - t;
    const B = [v * v * v, 3 * v * v * t, 3 * v * t * t, t * t * t];
    ctrl.push([0, 1].map((x) => B[0] * P[x] + B[1] * (P[x] + N[x] * l0) + B[2] * (G[x] - D[x] * l1) + B[3] * G[x]));
  }
  const end = BESIDE + TAPER;
  for (let a = 18; a <= end; a += 18) ctrl.push(beside(a, lerp(W_BESIDE, W_IN, smoothstep(BESIDE, end, a))));
  const points = buildCurve(ctrl, STEP, false);
  const m = points.length;
  // Each sample's place beside the motorway.
  const reach = Math.ceil((gap + 60) / STEP);
  const at = points.map(([x, z]) => {
    let bi = 0;
    let bd = Infinity;
    for (let i = Math.max(0, def.i - reach); i <= Math.min(n - 1, def.i + reach); i++) {
      const d = (M.points[i][0] - x) ** 2 + (M.points[i][1] - z) ** 2;
      if (d < bd) {
        bd = d;
        bi = i;
      }
    }
    const [tx, tz] = M.tangents[bi];
    // (The fraction of a sample on from it, for its height.)
    const f = clamp(((x - M.points[bi][0]) * tx + (z - M.points[bi][1]) * tz) / STEP, -0.5, 0.5);
    const j = clamp(bi + Math.sign(f), 0, n - 1);
    return { i: bi, w: ((x - M.points[bi][0]) * tz - (z - M.points[bi][1]) * tx) * side, h: lerp(M.heights[bi], M.heights[j], Math.abs(f)) };
  });
  let g = m - 1;
  while (g > 0 && at[g - 1].w < MOTORWAY_HW + SLIP_HW) g--;
  if (g < 22) return null;
  // Heights: from the ordinary road's to the motorway's, level with it from
  // where they overlap.
  const h0 = R.heights[def.k];
  const h1 = at[g].h;
  const heights = points.map((_, i) => (i >= g ? at[i].h : lerp(h0, h1, climb(clamp((i - 8) / (g - 9), 0, 1)))));
  return {
    M,
    R,
    road: {
      id: `slip-${M.id}-${def.i}-${side > 0 ? "r" : "l"}-${on ? "on" : "off"}`,
      island: M.island,
      closed: false,
      points,
      heights,
      bridge: points.map(() => false),
      drive: M.drive,
      style: "slip",
      hw: SLIP_HW,
      lanes: 1,
      laneW: 4.6,
      oneWay: on ? 1 : -1,
      slip: { on, motorway: M, dir, side, toward: -side * e, gore: g, at: at[m - 1].i, w: at.map((a) => a.w), beside: at.map((a) => a.i) },
    },
  };
}

// The slip road lying against a motorway's edge (one side) at its sample i,
// if any: no barrier there, and dashes instead of the edge line.
// (`from`: only from that many of the slip road's samples further on.)
export function slipBeside(net, motorway, i, side, from = -6) {
  for (const m of net.merges ?? []) {
    if (m.motorway !== motorway || m.side !== side) continue;
    const { beside: b, gore } = m.road.slip;
    const a0 = b[clamp(gore + from, 0, b.length - 1)];
    const a1 = b[b.length - 1];
    if (i >= Math.min(a0, a1) && i < Math.max(a0, a1)) return m;
  }
  return null;
}

// --- Choosing them (a planning tool: the game uses layout.js SLIPS) -----------

// Round things the slip roads keep clear of: [x, z, r].
export function keepOffs(net) {
  return [
    ...ISLANDS.flatMap((isl) => isl.landmarks.map((lm) => [lm.x, lm.z, (lm.base ?? 30) / 2 + 14])),
    ...[...FUEL_STATIONS, HOME].map((f) => {
      const p = net.roads.find((r) => r.id === f.road).points[f.index];
      return [p[0], p[1], 50];
    }),
    ...ROUNDABOUTS.map((r) => [r.x, r.z, 92]),
    ...SPEED_TRAPS.map((t) => [t.x, t.z, 40]),
    ...RACE_TRACKS.flatMap((t) => t.points.map(([x, z]) => [x, z, 40])),
    ...DRAG_STRIPS.flatMap((s) => Array.from({ length: 30 }, (_, k) => [s.x + (Math.sin(s.heading) * s.length * k) / 29, s.z + (Math.cos(s.heading) * s.length * k) / 29, 55])),
  ];
}

// Whether each of SLIPS still fits, now that other things have been built.
export function checkSlips(net, world, buildCurve) {
  return SLIPS.map((def) => [def.motorway, def.i, fits(net, world, def, buildCurve, keepOffs(net), (why) => why, true)]);
}

// Every slip road that would fit, best first, each clear of those before it.
export function searchSlips(net, world, buildCurve, { most = 6, apart = 190, loose = 1, fine = 1, shapes = [[0.42, 0.5]], clear = () => true } = {}) {
  const keepOff = keepOffs(net);
  const found = [];
  const why = {};
  const no = (k) => ((why[k] = (why[k] ?? 0) + 1), null);
  const near = (p) => net.junctions.some((j) => Math.hypot(j.road.points[j.end][0] - p[0], j.road.points[j.end][1] - p[1]) < (j.road.slip ? 55 : 75));
  const ordinary = net.roads.filter((r) => !r.motorway && !r.style?.match(/drag|slip|ring/));
  for (const M of net.roads.filter((r) => r.motorway)) {
    for (let i = 10; i < M.count - 10; i += 8 / fine) {
      for (const side of [1, -1]) {
        const [tx, tz] = M.tangents[i];
        const G = [M.points[i][0] + side * tz * W_BESIDE, M.points[i][1] - side * tx * W_BESIDE];
        for (const e of [1, -1]) {
          const i1 = i + (e * (BESIDE + TAPER + 10)) / STEP;
          let ok = i1 > 4 && i1 < M.count - 5;
          for (let q = Math.min(i - e * 6, i1); ok && q <= Math.max(i - e * 6, i1); q++) if (M.bridge[q] || widthShare(M, q) < 0.99) ok = false;
          for (const w of ROADWORKS) {
            const way = side * (M.drive === "left" ? -1 : 1);
            if (w.motorway === M.id && w.dir === way && Math.max(i, i1) > Math.min(w.from, w.to, ...w.signs) / STEP - 50 && Math.min(i, i1) < Math.max(w.from, w.to, ...w.signs) / STEP + 50) ok = false;
          }
          if (!ok) continue;
          for (const R of ordinary) {
            for (let k = 32; k < R.count - 32; k += 6 / fine) {
              const dx = R.points[k][0] - G[0];
              const dz = R.points[k][1] - G[1];
              if (Math.abs(dx) > 300 || Math.abs(dz) > 300) continue;
              const back = -(dx * tx + dz * tz) * e; // how far behind
              const out = (dx * tz - dz * tx) * side; // how far out
              if (back < 40 || out < 26 || back > 320 || out > 240 || out > back * 2.4) continue;
              if (R.bridge[k] || R.gone?.[k] || near(R.points[k]) || TOWNS.some((t) => Math.abs(R.points[k][0] - t.cx) < t.hx + 25 && Math.abs(R.points[k][1] - t.cz) < t.hz + 25)) continue;
              for (const [a, b] of shapes) {
                const def = { motorway: M.id, i, side, e, road: R.id, k, a, b };
                const score = fits(net, world, def, buildCurve, keepOff, no, false, loose, clear);
                if (score !== null) found.push({ def, score });
              }
            }
          }
        }
      }
    }
  }
  found.sort((a, b) => a.score - b.score);
  const picked = [];
  const leadsOn = (d) => d.e === d.side * (net.roads.find((r) => r.id === d.motorway).drive === "left" ? -1 : 1);
  // (First the best one onto each motorway and the best one off it.)
  const firsts = [];
  for (const id of new Set(found.map((f) => f.def.motorway))) for (const on of [true, false]) firsts.push(...found.filter((f) => f.def.motorway === id && leadsOn(f.def) === on).slice(0, 60));
  for (const f of [...firsts, ...found]) {
    const mine = picked.filter((p) => p.def.motorway === f.def.motorway);
    if (mine.length >= most || (firsts.includes(f) && mine.some((p) => leadsOn(p.def) === leadsOn(f.def)))) continue;
    // Not close behind another on the same side, nor touching any other.
    if (mine.some((p) => p.def.side === f.def.side && Math.abs(p.def.i - f.def.i) * STEP < apart + BESIDE + TAPER)) continue;
    const a = layOut(net, f.def, buildCurve).road.points;
    if (picked.some((p) => p.points.some((q) => a.some((v) => Math.hypot(q[0] - v[0], q[1] - v[1]) < 34)))) continue;
    picked.push({ ...f, points: a });
  }
  return { count: found.length, on: found.filter((f) => leadsOn(f.def)).map((f) => f.def.motorway).reduce((o, k) => ({ ...o, [k]: (o[k] ?? 0) + 1 }), {}), why, picked: picked.map((p) => ({ on: leadsOn(p.def), ...p.def, score: +p.score.toFixed(1) })) };
}

// (`built`: it's there already; not compared with itself.)
export function fits(net, world, def, buildCurve, keepOff, no, built = false, loose = 1.15, clear = () => true) {
  const p = layOut(net, def, buildCurve);
  if (!p) return no("gore");
  const { points, heights } = p.road;
  const { gore: g, w } = p.road.slip;
  const n = points.length;
  let tight = Infinity;
  for (let i = 4; i < n - 4; i++) {
    const a = Math.atan2(points[i][0] - points[i - 4][0], points[i][1] - points[i - 4][1]);
    const b = Math.atan2(points[i + 4][0] - points[i][0], points[i + 4][1] - points[i][1]);
    let d = Math.abs(a - b);
    if (d > Math.PI) d = 2 * Math.PI - d;
    tight = Math.min(tight, d > 1e-3 ? (4 * STEP) / d : Infinity);
  }
  if (tight < MIN_RADIUS / loose) return no("bend");
  let steep = 0;
  for (let i = 2; i < n; i++) steep = Math.max(steep, Math.abs(heights[i] - heights[i - 2]) / (2 * STEP));
  if (steep > STEEPEST * loose) return no("steep");
  // (Only overlapping the motorway once, at its end.)
  for (let i = 0; i < g; i++) if (w[i] < MOTORWAY_HW + SLIP_HW) return no("edge");
  // (Nor where the motorway is on a bridge: the bridge's wall would be across it.)
  for (let i = Math.max(0, g - 4); i < n; i++) if (p.M.bridge[p.road.slip.beside[i]]) return no("deck");
  let cut = 0;
  for (let i = 3; i < g; i += 3) {
    const [x, z] = points[i];
    const base = world.baseHeight(x, z);
    if (base < 3) return no("sea");
    if (i > 9 && !clear(x, z)) return no("clear");
    // (How far through a hill, or up off the ground: the hill as it was, or as
    // the roads round it have already cut it.)
    cut = Math.max(cut, Math.min(Math.abs(base - heights[i]), built || !world.getHeight ? Infinity : Math.abs(world.getHeight(x, z) - heights[i]) * 1.2));
    if (TOWNS.some((t) => Math.abs(x - t.cx) < t.hx + 25 && Math.abs(z - t.cz) < t.hz + 25)) return no("town");
    if (keepOff.some(([kx, kz, r]) => Math.abs(kx - x) < r && Math.abs(kz - z) < r && Math.hypot(kx - x, kz - z) < r)) return no("near");
  }
  if (cut > 12 * loose * loose) return no("cut");
  if (net.junctions.some((j) => !(built && j.road.slip) && Math.hypot(j.road.points[j.end][0] - points[0][0], j.road.points[j.end][1] - points[0][1]) < (j.road.slip ? 55 : 75))) return no("junction");
  for (let q = -14; q <= 14; q++) if (p.R.bridge[clamp(def.k + q, 0, p.R.count - 1)]) return no("bridge");
  for (const r of net.roads) {
    if (r === p.M || (built && r.slip)) continue;
    const clear = (r.hws ? MOTORWAY_HW : (r.hw ?? ROAD_HALF_WIDTH)) + SLIP_HW + 6;
    for (let i = r === p.R ? 24 : 0; i < n; i += 3) {
      const j = net._nearestOn(r, points[i], clear);
      if (j >= 0 && Math.hypot(r.points[j][0] - points[i][0], r.points[j][1] - points[i][1]) < clear) return no("road");
    }
  }
  return cut + n * 0.03 + 60 / tight + steep * 30;
}
