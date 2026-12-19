import { clamp, lerp, smoothstep } from "../noise.js";
import { RACE_TRACKS, ISLANDS, CONNECTORS, EXTRA_ROADS, COUNTRY_ROADS, DRAG_STRIPS, DRAG_STRIP, MOTORWAYS, ROAD_SAMPLE_STEP, ROAD_HALF_WIDTH, BRIDGE_DECK, NARROW, TOWNS, BACK, BACK_STREETS, RIVER_DECK, AIRPORTS, VOLCANOES, ROAD_NUMBERS } from "./layout.js";

// A drag strip's road ends this many metres before the strip's far end (its
// tyre wall), so a car following it or put back on it stops clear of it.
const DRAG_END_CLEAR = 8;
import { dualShares, motorwayWidths, MOTORWAY_HW } from "./motorway.js";
import { buildJoins } from "./junctions.js";
import { planRoundabouts, RING_R, RING_HW } from "./roundabouts.js";
import { planSlips } from "./slips.js";
import { riverSpans } from "./rivers.js";

// A motorway crossing a road goes over it on a bridge (a flyover): its
// surface this far above the road's, which leaves 5.5 m of headroom under
// its 1.6 m deck and a little to spare.
const FLYOVER_RISE = 7.5;

// Where a motorway's centre line (samples `points`) crosses another road's:
// [{ i (fractional sample on the motorway), h (the other road's height
// there), sin (of the angle between them) }]. Not within 40 m of the
// motorway's own ends (they join roads there).
function crossingsWith(points, road) {
  const out = [];
  const n = points.length;
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, z] of points) {
    box[0] = Math.min(box[0], x);
    box[1] = Math.min(box[1], z);
    box[2] = Math.max(box[2], x);
    box[3] = Math.max(box[3], z);
  }
  const m = road.count;
  const segs = road.closed ? m : m - 1;
  for (let k = 0; k < segs; k++) {
    const c = road.points[k];
    const d = road.points[(k + 1) % m];
    if (Math.max(c[0], d[0]) < box[0] || Math.min(c[0], d[0]) > box[2] || Math.max(c[1], d[1]) < box[1] || Math.min(c[1], d[1]) > box[3]) continue;
    for (let i = 20; i < n - 21; i++) {
      const a = points[i];
      const b = points[i + 1];
      if (Math.max(a[0], b[0]) < Math.min(c[0], d[0]) - 1 || Math.min(a[0], b[0]) > Math.max(c[0], d[0]) + 1) continue;
      if (Math.max(a[1], b[1]) < Math.min(c[1], d[1]) - 1 || Math.min(a[1], b[1]) > Math.max(c[1], d[1]) + 1) continue;
      const rx = b[0] - a[0];
      const rz = b[1] - a[1];
      const sx = d[0] - c[0];
      const sz = d[1] - c[1];
      const den = rx * sz - rz * sx;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((c[0] - a[0]) * sz - (c[1] - a[1]) * sx) / den;
      const u = ((c[0] - a[0]) * rz - (c[1] - a[1]) * rx) / den;
      if (t < 0 || t > 1 || u < 0 || u > 1) continue;
      const h = road.heights[k] + (road.heights[(k + 1) % m] - road.heights[k]) * u;
      out.push({ i: i + t, h, sin: Math.abs(den) / (Math.hypot(rx, rz) * Math.hypot(sx, sz)) });
    }
  }
  return out;
}

const TOWER_BRIDGES = ISLANDS.flatMap((isl) => isl.landmarks).filter((lm) => lm.type === "towerBridge");

// Centripetal Catmull-Rom through a list of 2D points, resampled so
// consecutive samples are `step` metres apart. `closed` joins the ends.
export function buildCurve(points, step, closed) {
  const n = points.length;
  const dense = [];
  const get = (i) => (closed ? points[(i + n) % n] : points[clamp(i, 0, n - 1)]);
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    let p0 = get(i - 1);
    const p1 = get(i);
    const p2 = get(i + 1);
    let p3 = get(i + 2);
    // Open ends: mirror so the curve leaves the end point straight.
    if (!closed && i === 0) p0 = [2 * p1[0] - p2[0], 2 * p1[1] - p2[1]];
    if (!closed && i === segs - 1) p3 = [2 * p2[0] - p1[0], 2 * p2[1] - p1[1]];
    const d = (a, b) => Math.pow(Math.hypot(b[0] - a[0], b[1] - a[1]), 0.5) || 1e-4;
    const t0 = 0;
    const t1 = t0 + d(p0, p1);
    const t2 = t1 + d(p1, p2);
    const t3 = t2 + d(p2, p3);
    const steps = 120;
    for (let s = 0; s < steps; s++) {
      const t = t1 + ((t2 - t1) * s) / steps;
      const out = [0, 0];
      for (let k = 0; k < 2; k++) {
        const a1 = ((t1 - t) / (t1 - t0)) * p0[k] + ((t - t0) / (t1 - t0)) * p1[k];
        const a2 = ((t2 - t) / (t2 - t1)) * p1[k] + ((t - t1) / (t2 - t1)) * p2[k];
        const a3 = ((t3 - t) / (t3 - t2)) * p2[k] + ((t - t2) / (t3 - t2)) * p3[k];
        const b1 = ((t2 - t) / (t2 - t0)) * a1 + ((t - t0) / (t2 - t0)) * a2;
        const b2 = ((t3 - t) / (t3 - t1)) * a2 + ((t - t1) / (t3 - t1)) * a3;
        out[k] = ((t2 - t) / (t2 - t1)) * b1 + ((t - t1) / (t2 - t1)) * b2;
      }
      dense.push(out);
    }
  }
  if (!closed) dense.push(points[n - 1]);
  // Resample by arc length.
  const samples = [dense[0]];
  let carry = 0;
  const last = closed ? dense.length : dense.length - 1;
  for (let i = 0; i < last; i++) {
    const a = dense[i];
    const b = dense[(i + 1) % dense.length];
    const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let along = step - carry;
    while (along <= segLen) {
      const t = along / segLen;
      samples.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      along += step;
    }
    carry = segLen - (along - step);
  }
  if (closed) {
    const end = samples[samples.length - 1];
    if (Math.hypot(end[0] - samples[0][0], end[1] - samples[0][1]) < step * 0.5) samples.pop();
  } else {
    samples.push(points[n - 1]);
  }
  return samples;
}

function smoothHeights(h, closed, radius, passes) {
  const n = h.length;
  const at = (i) => (closed ? h[(i + n) % n] : h[clamp(i, 0, n - 1)]);
  for (let pass = 0; pass < passes; pass++) {
    const next = new Array(n);
    for (let i = 0; i < n; i++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) sum += at(i + k);
      next[i] = sum / (2 * radius + 1);
    }
    for (let i = 0; i < n; i++) h[i] = next[i];
  }
}

// Keep slopes drivable: at most `grade` rise per metre.
function limitGrade(h, closed, grade, pinned) {
  const n = h.length;
  const maxRise = grade * ROAD_SAMPLE_STEP;
  for (let pass = 0; pass < 8; pass++) {
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const j = (i + 1) % n;
      if (!pinned?.has(j)) h[j] = clamp(h[j], h[i] - maxRise, h[i] + maxRise);
    }
    for (let i = n - 1; i >= (closed ? 0 : 1); i--) {
      const j = (i - 1 + n) % n;
      if (!pinned?.has(j)) h[j] = clamp(h[j], h[i] - maxRise, h[i] + maxRise);
    }
  }
}

// Holds samples i0..i1 at one height and eases the road either side into it.
// Each side's blend is the shortest that is nowhere steeper than half of
// `grade` (if one up to 200 m long manages that), else than `grade` itself,
// or than the road already was there. It starts and ends level with what it
// joins, so there is no kink to bounce on.
function levelSpan(h, i0, i1, height, grade) {
  const n = h.length;
  const orig = h.slice();
  for (let i = i0; i <= i1; i++) h[i] = height;
  for (const dir of [-1, 1]) {
    const edge = dir < 0 ? i0 : i1;
    const at = (k) => edge + dir * k;
    // (Never reaching the ends, which join other roads at their height.)
    const room = dir < 0 ? edge - 2 : n - 3 - edge;
    // What the blend eases into: the road as it was, except where it dips
    // below the span and climbs back past it within 120 m (it came down off a
    // higher bridge): there it stays level until the climb, smoothed (three
    // passes over 34 m) so the road bends gently into the climb, with no kink.
    // (A dip and rise just off the end would throw fast cars off the crest.)
    const goal = Array.from({ length: room + 2 }, (_, k) => (k ? orig[at(k)] : height));
    const back = goal[1] < height ? goal.findIndex((v, k) => k > 1 && k <= 60 && v >= height) : -1;
    let end = 0;
    if (back > 0) {
      const R = 8;
      end = Math.min(back + 3 * R, room - R);
      for (let k = 1; k < back; k++) goal[k] = height;
      for (let pass = 0; pass < 3; pass++) {
        const was = goal.slice();
        for (let k = 1; k <= end; k++) {
          let sum = 0;
          for (let j = k - R; j <= k + R; j++) sum += j < 0 ? height : was[j];
          goal[k] = sum / (2 * R + 1);
        }
      }
    }
    const make = (len, maxRise) => {
      const blend = [height];
      for (let k = 1; k <= len + 1; k++) blend.push(lerp(height, goal[k], smoothstep(0, len, k)));
      for (let k = 1; k < blend.length; k++) if (Math.abs(blend[k] - blend[k - 1]) > Math.max(maxRise, k > 1 ? Math.abs(goal[k] - goal[k - 1]) : 0) + 1e-6) return null;
      return blend;
    };
    let blend = null;
    for (const [rise, longest] of [[grade / 2, 100], [grade, room]]) {
      for (let len = 10; len <= Math.min(room, longest) && !blend; len += 5) blend = make(len, rise * ROAD_SAMPLE_STEP);
      if (blend) break;
    }
    if (!blend) {
      console.warn("road too steep beside a level span", i0, i1);
      continue;
    }
    for (let k = 1; k < blend.length; k++) h[at(k)] = blend[k];
    for (let k = blend.length; k <= end; k++) h[at(k)] = goal[k];
  }
}

// A drag strip's level height: halfway between the lowest and highest natural
// ground under its lanes, so the deepest cut or fill is as small as it can be.
export function stripHeight(world, s) {
  const fx = Math.sin(s.heading);
  const fz = Math.cos(s.heading);
  let lo = Infinity;
  let hi = -Infinity;
  for (let u = -10; u <= s.length + 10; u += 6) {
    for (const w of [-10, 0, 10]) {
      const b = world.baseHeight(s.x + fx * u + fz * w, s.z + fz * u - fx * w);
      lo = Math.min(lo, b);
      hi = Math.max(hi, b);
    }
  }
  return (lo + hi) / 2;
}

function tangentsOf(points, closed) {
  const n = points.length;
  return points.map((p, i) => {
    const a = closed ? points[(i - 1 + n) % n] : points[Math.max(0, i - 1)];
    const b = closed ? points[(i + 1) % n] : points[Math.min(n - 1, i + 1)];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const l = Math.hypot(dx, dz) || 1;
    return [dx / l, dz / l];
  });
}

// Keeps a road dead straight on its town's main street (the curve through
// its points wanders a metre or two either side, and with lanes right up to
// the pavement that puts lamp posts in the road). Eases in and out past the
// street's ends.
function straighten(points) {
  for (const t of TOWNS) {
    const { x0, x1, z } = t.street;
    const n = points.length;
    const along = (i) => Math.abs(points[Math.min(n - 1, i + 2)][0] - points[Math.max(0, i - 2)][0]) > 3.6 * ROAD_SAMPLE_STEP;
    const mark = points.map((p, i) => (p[0] > x0 - 60 && p[0] < x1 + 60 && Math.abs(p[1] - z) < 12 && along(i) ? smoothstep(60, 12, Math.max(x0 - p[0], p[0] - x1, 0)) : 0));
    for (let i = 0; i < n; i++) if (mark[i]) points[i] = [points[i][0], lerp(points[i][1], z, mark[i])];
  }
}

// A town's back street (layout.js BACK_STREETS): out from the street it
// leaves, round a bend, along behind the main street, and back again; or
// straight on to the road it runs to. Keeps its ends (x0, x1) in `def`.
function backStreet(net, def) {
  const { z, z0 } = def;
  const R = BACK.bend;
  const s = Math.sign(z - z0);
  const meets = (id) => {
    const r = net.roads.find((q) => q.id === id);
    return r.points[net._nearestAlong(r, z)][0];
  };
  const pts = [];
  const corner = (x, way) => {
    const out = [[x, z0]];
    for (let d = 10; d < Math.abs(z - z0) - R - 4; d += 10) out.push([x, z0 + s * d]);
    for (let k = 0; k <= 4; k++) {
      const a = (k / 4) * (Math.PI / 2);
      out.push([x + way * R * (1 - Math.cos(a)), z - s * R * (1 - Math.sin(a))]);
    }
    return out;
  };
  if (def.to0) def.x0 = meets(def.to0);
  if (def.to1) def.x1 = meets(def.to1);
  const a = def.to0 ? [[def.x0, z]] : corner(def.x0, 1);
  const b = def.to1 ? [[def.x1, z]] : corner(def.x1, -1).reverse();
  pts.push(...a);
  const from = pts[pts.length - 1][0];
  for (let x = from + 12; x < b[0][0] - 8; x += 12) pts.push([x, z]);
  pts.push(...b);
  return buildCurve(pts, ROAD_SAMPLE_STEP, false);
}

// Opens out an open road's tightest bends (near where it joins another), so
// the inside edge of the wide road still goes round smoothly. Its ends stay.
function relaxBends(points, minR = 30) {
  const n = points.length;
  for (let pass = 0; pass < 90; pass++) {
    const move = new Float32Array(n); // how much of the smoothing each sample gets
    let any = false;
    for (let i = 3; i < n - 3; i++) {
      const [ax, az] = [points[i][0] - points[i - 3][0], points[i][1] - points[i - 3][1]];
      const [bx, bz] = [points[i + 3][0] - points[i][0], points[i + 3][1] - points[i][1]];
      if (Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz)) * minR <= 3 * ROAD_SAMPLE_STEP) continue;
      any = true;
      for (let k = Math.max(3, i - 16); k <= Math.min(n - 4, i + 16); k++) move[k] = Math.max(move[k], 0.5 * (1 - Math.abs(k - i) / 17));
    }
    if (!any) break;
    const was = points.map((p) => p);
    for (let i = 3; i < n - 3; i++) {
      if (!move[i]) continue;
      const m = Math.min(4, i, n - 1 - i);
      points[i] = [0, 1].map((k) => lerp(was[i][k], (was[i - m][k] + was[i + m][k]) / 2, move[i]));
    }
  }
  // Evened out, so the lines along it run smoothly.
  for (let pass = 0; pass < 6; pass++) {
    const was = points.map((p) => p);
    for (let i = 2; i < n - 2; i++) points[i] = [0, 1].map((k) => was[i][k] * 0.5 + (was[i - 1][k] + was[i + 1][k]) * 0.25);
  }
}

// Marks where a road crosses the rivers as bridge, high enough over the
// water, and says where (rivers.js riverSpans).
function overRivers(id, points, h, bridge) {
  const spans = riverSpans(id, points);
  for (const s of spans) {
    for (let i = s.i0; i <= s.i1; i++) bridge[i] = true;
    for (let i = Math.max(0, s.i0 - 8); i <= Math.min(points.length - 1, s.i1 + 8); i++) h[i] = Math.max(h[i], RIVER_DECK);
  }
  return spans;
}

// (layout.js NARROW: one lane each way.)
const narrow = { hw: NARROW.hw, lanes: NARROW.lanes, laneW: NARROW.lane };

// All roads in the world, with heights, bridge sections and how they join.
export class RoadNetwork {
  constructor(world) {
    this.world = world;
    this.roads = [];

    for (const isl of ISLANDS) {
      const points = buildCurve(isl.road, ROAD_SAMPLE_STEP, true);
      straighten(points);
      const island = world.islandById(isl.id);
      const raw = points.map(([x, z]) => Math.max(world.dryHeight(x, z), 2.5));
      const bridge = points.map(([x, z]) => world.dryHeight(x, z) < 1.5);
      raw.forEach((v, i) => bridge[i] && (raw[i] = BRIDGE_DECK.beam));
      const rivers = overRivers(isl.id, points, raw, bridge);
      smoothHeights(raw, true, 22, 4);
      for (let i = 0; i < points.length; i++) {
        const town = island.townBlend(points[i][0], points[i][1], 70);
        raw[i] = lerp(raw[i], town.h, town.w);
      }
      limitGrade(raw, true, 0.09);
      this._add({ id: isl.id, island: isl.id, closed: true, points, heights: raw, bridge, rivers, drive: isl.drive, style: null });
    }

    // Open roads: the roads inside each country first, then the bridges
    // between countries, then the country roads (which may join any of
    // those). Each end joins the nearest road already built, at that road's height.
    this.junctions = [];
    const open = [
      ...EXTRA_ROADS.map((r) => ({ ...r, bridgeStyle: "beam", drive: world.islandById(r.island).def.drive })),
      ...CONNECTORS.map((c) => ({ ...c, bridgeStyle: c.bridge, drive: world.islandById(c.from).def.drive })),
      ...COUNTRY_ROADS.map((r) => ({ ...r, bridgeStyle: "beam", drive: world.islandById(r.island).def.drive, country: true })),
      ...BACK_STREETS.map((r) => ({ ...r, bridgeStyle: "beam", drive: world.islandById(r.island).def.drive, country: true, back: r })),
      ...AIRPORTS.map((a) => ({ id: `${a.id}-road`, island: a.island, points: a.road, bridgeStyle: "beam", drive: world.islandById(a.island).def.drive, country: true, airport: a })),
      // (No traffic on the roads round the volcanoes.)
      ...VOLCANOES.map((v) => ({ id: `${v.id}-road`, island: v.island, points: v.road, bridgeStyle: "beam", drive: world.islandById(v.island).def.drive, country: true, volcano: v })),
    ];
    for (const c of open) {
      const points = c.back ? backStreet(this, c.back) : buildCurve(c.points, ROAD_SAMPLE_STEP, false);
      if (!c.back && !c.airport && !c.volcano) straighten(points);
      if (!c.back) relaxBends(points);
      this._reach(points);
      const deck = BRIDGE_DECK[c.bridgeStyle];
      const base = points.map(([x, z]) => world.dryHeight(x, z));
      const bridge = base.map((b) => b < 1.5);
      const h = base.map((b, i) => (bridge[i] ? deck : Math.max(b, 2.5)));
      const sea = bridge.slice();
      const rivers = overRivers(c.id, points, h, bridge);
      smoothHeights(h, false, 22, 4);
      const n = points.length;
      // Flat through towns, like the main streets they cross.
      for (const isl of world.islands) {
        for (let i = 0; i < n; i++) {
          const town = isl.townBlend(points[i][0], points[i][1], 70);
          h[i] = lerp(h[i], town.h, town.w);
        }
      }
      const startJ = this._snap(points[0]);
      const endJ = this._snap(points[n - 1]);
      for (let i = 0; i < n; i++) {
        // (The volcanoes' roads are level till they're well off the other road.)
        const [flat, long] = c.volcano ? [9, 60] : [0, 25];
        if (startJ) h[i] = lerp(startJ.road.heights[startJ.at], h[i], smoothstep(flat, long, i));
        if (endJ) h[i] = lerp(endJ.road.heights[endJ.at], h[i], smoothstep(flat, long, n - 1 - i));
      }
      limitGrade(h, false, 0.085, new Set([0, n - 1]));
      // Bridges keep their deck height over the water itself.
      for (let i = 0; i < n; i++) if (sea[i]) h[i] = Math.max(h[i], deck * 0.6);
      // (And the road climbs up to it: no step at the shore.)
      const CLIMB = 0.08 * ROAD_SAMPLE_STEP;
      if (sea.includes(true)) {
        for (let i = 20; i < n - 1; i++) if (!sea[i]) h[i] = Math.max(h[i], h[i - 1] - CLIMB);
        for (let i = n - 21; i > 0; i--) if (!sea[i]) h[i] = Math.max(h[i], h[i + 1] - CLIMB);
      }
      // Tower Bridge: it runs over all of this road's water, from one shore to
      // the other, and its deck is level from end to end.
      let towerSpan = null;
      const tower = TOWER_BRIDGES.find((lm) => lm.road === c.id);
      if (tower) {
        const i0 = bridge.indexOf(true);
        const i1 = bridge.lastIndexOf(true);
        if (i0 < 1 || i1 >= n - 1 || bridge.slice(i0, i1 + 1).includes(false)) console.warn("Tower Bridge isn't all over water", c.id, i0, i1);
        levelSpan(h, i0, i1, BRIDGE_DECK.tower, 0.08);
        towerSpan = { i0, i1, height: BRIDGE_DECK.tower, pairs: tower.pairs ?? 1 };
        // Its middle, for anything that wants to know where it is.
        [tower.x, tower.z] = points[Math.round((i0 + i1) / 2)];
      }
      const road = this._add({ id: c.id, island: c.island ?? null, closed: false, points, heights: h, bridge, rivers, drive: c.drive, style: c.bridge ?? null, from: c.from, to: c.to, towerSpan, country: !!c.country, ...(c.dual ? { dual: dualShares(n, ROAD_SAMPLE_STEP) } : {}), ...(c.back || c.airport || c.volcano ? { back: c.back ?? null, airport: c.airport ?? null, volcano: c.volcano ?? null, hw: BACK.hw, lanes: BACK.lanes, laneW: BACK.laneW } : {}) });
      if (startJ) this.junctions.push({ road, end: 0, other: startJ.road, at: startJ.at });
      if (endJ) this.junctions.push({ road, end: n - 1, other: endJ.road, at: endJ.at });
    }

    // Drag strips (layout.js): each strip is a road of its own, dead straight
    // and dead level, with a link road from the public road to its staging
    // box. Both have style "drag", which keeps traffic off them.
    for (const s of DRAG_STRIPS) {
      const fx = Math.sin(s.heading);
      const fz = Math.cos(s.heading);
      // (The road stops short of the far end, so nothing that follows it,
      // or is put back on it, ends up in the tyre wall: dragstrips.js.)
      const count = Math.round((s.length - DRAG_END_CLEAR) / ROAD_SAMPLE_STEP) + 1;
      const points = Array.from({ length: count }, (_, i) => [s.x + fx * i * ROAD_SAMPLE_STEP, s.z + fz * i * ROAD_SAMPLE_STEP]);
      s.height = stripHeight(world, s);
      const drive = world.islandById(s.island).def.drive;
      const strip = this._add({ id: s.id, island: s.island, closed: false, points, heights: points.map(() => s.height), bridge: points.map(() => false), drive, style: "drag", strip: s, ...narrow });
      // The link: from the public road (at that road's height) to the strip
      // (at the strip's), following the ground in between.
      const lp = buildCurve(s.link, ROAD_SAMPLE_STEP, false);
      const n = lp.length;
      const h = lp.map(([x, z]) => Math.max(world.baseHeight(x, z), 2.5));
      smoothHeights(h, false, 22, 4);
      const startJ = this._snap(lp[0]);
      const at = s.entry === "back" ? 0 : Math.round(DRAG_STRIP.stage / 2 / ROAD_SAMPLE_STEP);
      for (let i = 0; i < n; i++) {
        if (startJ) h[i] = lerp(startJ.road.heights[startJ.at], h[i], smoothstep(0, 25, i));
        h[i] = lerp(s.height, h[i], smoothstep(0, 25, n - 1 - i));
      }
      // Its last few metres are as level as the strip (dragstrips.js levels the ground there).
      for (let i = n - 4; i < n; i++) h[i] = s.height;
      limitGrade(h, false, 0.085, new Set([0, n - 4, n - 3, n - 2, n - 1]));
      const link = this._add({ id: `${s.id}-link`, island: s.island, closed: false, points: lp, heights: h, bridge: lp.map(() => false), drive, style: "drag", linkOf: s, ...narrow });
      if (startJ) this.junctions.push({ road: link, end: 0, other: startJ.road, at: startJ.at });
      this.junctions.push({ road: link, end: n - 1, other: strip, at });
      s.road = strip;
      s.linkRoad = link;
    }

    // Motorways (layout.js MOTORWAYS): wide, with long gentle climbs, over
    // the sea on long bridges. Built last of all, so no other road changes.
    // Each end that comes within 30 m of a road joins it, and the motorway
    // narrows to that road's width as it gets there (motorway.js).
    for (const m of MOTORWAYS) {
      const points = buildCurve(m.points, ROAD_SAMPLE_STEP, false);
      const n = points.length;
      const deck = BRIDGE_DECK.motorway;
      const base = points.map(([x, z]) => world.dryHeight(x, z));
      const bridge = base.map((b) => b < 1.5);
      const sea = bridge.slice();
      const h = base.map((b, i) => (bridge[i] ? deck : Math.max(b, 2.5)));
      const rivers = overRivers(m.id, points, h, bridge);
      smoothHeights(h, false, 40, 5);
      for (const isl of world.islands) {
        for (let i = 0; i < n; i++) {
          const town = isl.townBlend(points[i][0], points[i][1], 70);
          h[i] = lerp(h[i], town.h, town.w);
        }
      }
      const startJ = this._snap(points[0]);
      const endJ = this._snap(points[n - 1]);
      for (let i = 0; i < n; i++) {
        if (startJ) h[i] = lerp(startJ.road.heights[startJ.at], h[i], smoothstep(0, 40, i));
        if (endJ) h[i] = lerp(endJ.road.heights[endJ.at], h[i], smoothstep(0, 40, n - 1 - i));
      }
      // Over every road it crosses, on a flyover: a deck high above that road,
      // all the way across it (more of it, the more slanting the crossing), and
      // ramps up to it no steeper than the motorway's other climbs. (Its
      // surface stays clear of the ground under it, so the road below keeps its own.)
      const flyover = new Set();
      for (const r of this.roads) {
        if (r.motorway) continue;
        for (const c of crossingsWith(points, r)) {
          const sin = Math.max(0.3, c.sin);
          const cos = Math.sqrt(1 - Math.min(1, c.sin * c.sin));
          const half = (ROAD_HALF_WIDTH + 5) / sin + (MOTORWAY_HW * cos) / sin + 14;
          const k0 = Math.max(1, Math.floor(c.i - half / ROAD_SAMPLE_STEP));
          const k1 = Math.min(n - 2, Math.ceil(c.i + half / ROAD_SAMPLE_STEP));
          for (let k = k0; k <= k1; k++) {
            h[k] = Math.max(h[k], c.h + FLYOVER_RISE);
            bridge[k] = true;
            flyover.add(k);
          }
        }
      }
      limitGrade(h, false, 0.05, new Set([0, n - 1, ...flyover]));
      for (let i = 0; i < n; i++) if (sea[i] && !flyover.has(i)) h[i] = Math.max(h[i], deck * 0.6);
      // Round off the sharp tops and bottoms of the climbs (at the top of a
      // flyover's ramp, a sharp edge throws a fast car off the road for a
      // moment): each height becomes the average of those within 16 m either
      // side. That is never steeper, and leaves a steady climb as it was;
      // only the very ends of a deck come down a little (20 cm at most,
      // beyond the road under it). Not near the motorway's own ends, which
      // meet their roads exactly. (Only on motorways that cross roads: the
      // sea motorways keep their shape.)
      if (flyover.size) {
        const ROUND = 8;
        const avg = h.map((_, i) => {
          let sum = 0;
          for (let k = -ROUND; k <= ROUND; k++) sum += h[clamp(i + k, 0, n - 1)];
          return sum / (2 * ROUND + 1);
        });
        for (let i = 0; i < n; i++) h[i] = lerp(h[i], avg[i], smoothstep(ROUND, 3 * ROUND, Math.min(i, n - 1 - i)));
      }
      const drive = world.islandById(m.island).def.drive;
      const hws = motorwayWidths(n, ROAD_SAMPLE_STEP, !!startJ, !!endJ);
      const road = this._add({ id: m.id, name: m.name, island: m.island, closed: false, points, heights: h, bridge, rivers, drive, style: null, motorway: true, hws, flyover, signs: m.signs ?? null });
      if (startJ) this.junctions.push({ road, end: 0, other: startJ.road, at: startJ.at });
      if (endJ) this.junctions.push({ road, end: n - 1, other: endJ.road, at: endJ.at });
    }

    // Race tracks (layout.js): each a closed loop of road, gentler than a
    // public road (6 %), and a link to it from a public road. Style "drag",
    // like the strips: no traffic, no lights where the link leaves the road.
    for (const t of RACE_TRACKS) {
      const points = buildCurve(t.points, ROAD_SAMPLE_STEP, true);
      const h = points.map(([x, z]) => Math.max(world.baseHeight(x, z), 2.5));
      smoothHeights(h, true, 30, 6);
      limitGrade(h, true, 0.06, new Set());
      const drive = world.islandById(t.island).def.drive;
      const track = this._add({ id: t.id, name: t.name, island: t.island, closed: true, points, heights: h, bridge: points.map(() => false), drive, style: "drag", track: t, ...narrow });
      const lp = buildCurve(t.link, ROAD_SAMPLE_STEP, false);
      const n = lp.length;
      const lh = lp.map(([x, z]) => Math.max(world.baseHeight(x, z), 2.5));
      smoothHeights(lh, false, 22, 4);
      const startJ = this._snap(lp[0]);
      const at = this._nearestOn(track, lp[n - 1]);
      for (let i = 0; i < n; i++) {
        if (startJ) lh[i] = lerp(startJ.road.heights[startJ.at], lh[i], smoothstep(0, 25, i));
        lh[i] = lerp(h[at], lh[i], smoothstep(0, 25, n - 1 - i));
      }
      limitGrade(lh, false, 0.085, new Set([0, n - 1]));
      const link = this._add({ id: `${t.id}-link`, island: t.island, closed: false, points: lp, heights: lh, bridge: lp.map(() => false), drive, style: "drag", linkOf: t, ...narrow });
      if (startJ) this.junctions.push({ road: link, end: 0, other: startJ.road, at: startJ.at });
      this.junctions.push({ road: link, end: n - 1, other: track, at });
      t.road = track;
      t.linkRoad = link;
    }

    // Slip roads between the motorways and the ordinary roads near them.
    planSlips(this, world, buildCurve);

    // Roundabouts in place of some junctions (roundabouts.js): before the
    // crossings, joins and ground are worked out from the roads.
    planRoundabouts(this, world, limitGrade);

    // Places where two roads cross (e.g. an avenue across a main street).
    // (Not motorways: they cross nothing, or go over or under it.)
    // Samples go in a coarse grid so only nearby pairs are compared.
    const CELL = 8;
    const grid = new Map();
    const key = (gx, gz) => (gx + 2000) * 5000 + (gz + 2000);
    for (const r of this.roads) {
      r.points.forEach(([x, z], i) => {
        const k = key(Math.floor(x / CELL), Math.floor(z / CELL));
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push([r, i]);
      });
    }
    this.crossings = [];
    const endsNear = (x, z) => this.junctions.some((jn) => Math.hypot(jn.road.points[jn.end][0] - x, jn.road.points[jn.end][1] - z) < 20);
    for (const A of this.roads) {
      if (A.motorway || A.ring || A.slip) continue;
      for (let i = 0; i < A.count; i++) {
        if (A.gone?.[i]) continue;
        const [x, z] = A.points[i];
        const gx = Math.floor(x / CELL);
        const gz = Math.floor(z / CELL);
        for (let dz = -1; dz <= 1; dz++) {
          for (let dx = -1; dx <= 1; dx++) {
            for (const [B, j] of grid.get(key(gx + dx, gz + dz)) ?? []) {
              if (B.index <= A.index || B.motorway || B.ring || B.slip || B.gone?.[j]) continue;
              const d = Math.hypot(B.points[j][0] - x, B.points[j][1] - z);
              if (d > 2.2 || Math.abs(A.heights[i] - B.heights[j]) > 1.5) continue;
              if (this.crossings.some((c) => Math.hypot(c.x - x, c.z - z) < 30) || endsNear(x, z)) continue;
              this.crossings.push({ a: A, i, b: B, j, x, z });
            }
          }
        }
      }
    }
    // Every spot where roads meet, for leaving gaps in barriers and paint.
    this.meetingPoints = [
      ...this.junctions.map((j) => ({ x: j.road.points[j.end][0], z: j.road.points[j.end][1] })),
      ...this.crossings.map((c) => ({ x: c.x, z: c.z })),
      // (A roundabout: where each arm meets the ring, and the whole ring,
      // `extra` metres further.)
      ...this.roundabouts.flatMap((rb) => [{ x: rb.x, z: rb.z, extra: RING_R + RING_HW }, ...rb.arms.map((a) => ({ x: a.x, z: a.z }))]),
    ];
    // Rounded corners where a road ends on another or crosses it
    // (junctions.js). The rest (drag strips, junctions too close together)
    // stay plain: road.js just leaves gaps in the paint and gravel round them.
    this.joins = buildJoins(this);
    const joined = new Set(this.joins.map((jn) => jn.junction));
    const crossed = (c) => this.joins.filter((jn) => jn.junction.crossing === c).length === 2;
    this.plainPoints = [
      ...this.junctions.filter((j) => !joined.has(j)).map((j) => ({ x: j.road.points[j.end][0], z: j.road.points[j.end][1] })),
      ...this.crossings.filter((c) => !crossed(c)).map((c) => ({ x: c.x, z: c.z })),
    ];
  }

  // The sample of a road crossing a town north to south nearest the line z,
  // within the towns.
  _nearestAlong(road, z) {
    let best = 0;
    for (let i = 1; i < road.count; i++) if (Math.abs(road.points[i][1] - z) < Math.abs(road.points[best][1] - z)) best = i;
    return best;
  }

  // Nearest sample on any road built so far, if one is within 30 m. (The
  // very end of an open road counts as a little further, so where two roads
  // end at the same point on a third, a crossroads, both join the third.)
  _snap(p) {
    let best = null;
    for (const road of this.roads) {
      const at = this._nearestOn(road, p);
      const d = Math.hypot(road.points[at][0] - p[0], road.points[at][1] - p[1]) + (!road.closed && (at === 0 || at === road.count - 1) ? 1 : 0);
      if (d < 30 && (!best || d < best.d)) best = { road, at, d };
    }
    return best;
  }

  // Where an open road's far end stops short of the road it joins (that
  // road curves away from the spot the layout gives), carry it on straight,
  // in whole samples, to within a metre of that road's middle, so it doesn't
  // stop in the grass. (Only the far end: the samples before it keep their
  // numbers.)
  _reach(points) {
    const n = points.length;
    const j = this._snap(points[n - 1]);
    if (!j || n < 2) return;
    const [px, pz] = points[n - 1];
    const l = Math.hypot(px - points[n - 2][0], pz - points[n - 2][1]) || 1;
    const dx = (px - points[n - 2][0]) / l;
    const dz = (pz - points[n - 2][1]) / l;
    const o = j.road;
    const m = o.count;
    let lam = null;
    for (let k = j.at - 30; k < j.at + 30; k++) {
      if (!o.closed && (k < 0 || k + 1 >= m)) continue;
      const a = o.points[((k % m) + m) % m];
      const b = o.points[(((k + 1) % m) + m) % m];
      const sx = b[0] - a[0];
      const sz = b[1] - a[1];
      const den = dx * sz - dz * sx;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((a[0] - px) * sz - (a[1] - pz) * sx) / den;
      const u = ((a[0] - px) * dz - (a[1] - pz) * dx) / den;
      if (u >= 0 && u <= 1 && (lam === null || Math.abs(t) < Math.abs(lam))) lam = t;
    }
    if (lam === null || lam < 1 || lam > 30) return;
    const k = Math.round(lam / ROAD_SAMPLE_STEP);
    for (let i = 1; i <= k; i++) points.push([px + dx * i * ROAD_SAMPLE_STEP, pz + dz * i * ROAD_SAMPLE_STEP]);
  }

  isNearMeeting(x, z, r) {
    return this.meetingPoints.some((m) => {
      const R = r + (m.extra ?? 0);
      return Math.abs(m.x - x) < R && Math.abs(m.z - z) < R && Math.hypot(m.x - x, m.z - z) < R;
    });
  }

  // Near a meeting point without rounded corners (see joins above)?
  isNearPlain(x, z, r) {
    return this.plainPoints.some((m) => Math.abs(m.x - x) < r && Math.abs(m.z - z) < r && Math.hypot(m.x - x, m.z - z) < r);
  }

  _add(r) {
    r.count = r.points.length;
    r.tangents = tangentsOf(r.points, r.closed);
    r.length = r.count * ROAD_SAMPLE_STEP;
    r.index = this.roads.length;
    r.ref = ROAD_NUMBERS[r.id] ?? null;
    this.roads.push(r);
    return r;
  }

  // Index of the nearest sample of `road` to a point. With `within`, returns
  // -1 unless the road's bounding box comes within that distance.
  _nearestOn(road, [x, z], within) {
    if (within !== undefined) {
      if (!road.box) {
        road.box = [Infinity, Infinity, -Infinity, -Infinity];
        for (const [px, pz] of road.points) {
          road.box[0] = Math.min(road.box[0], px);
          road.box[1] = Math.min(road.box[1], pz);
          road.box[2] = Math.max(road.box[2], px);
          road.box[3] = Math.max(road.box[3], pz);
        }
      }
      const b = road.box;
      if (x < b[0] - within || x > b[2] + within || z < b[1] - within || z > b[3] + within) return -1;
    }
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < road.count; i++) {
      const d = (road.points[i][0] - x) ** 2 + (road.points[i][1] - z) ** 2;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  // Nearest road sample to a point: { road, index, dist }.
  // The road sample nearest (x, z). With y (how high you are), where a
  // motorway flies over a road, only the one on your level counts: not the
  // deck when you're on the road below, nor that road when you're up on the
  // deck. (Everywhere else, y changes nothing.)
  nearest(x, z, y) {
    const skip = y === undefined ? null : (r, i) => this._otherLevel(r, i, y);
    let best = null;
    for (const r of this.roads) {
      for (let i = 0; i < r.count; i += 4) {
        if (r.gone?.[i]) continue; // (under a roundabout: roundabouts.js)
        if (r.slip && i > r.slip.gore) break; // (beside a motorway, part of it)
        const d = (r.points[i][0] - x) ** 2 + (r.points[i][1] - z) ** 2;
        if ((!best || d < best.d) && !skip?.(r, i)) best = { road: r, index: i, d };
      }
    }
    if (!best) return this.nearest(x, z);
    // Refine around the coarse hit.
    const r = best.road;
    for (let k = -4; k <= 4; k++) {
      const i = r.closed ? (best.index + k + r.count) % r.count : clamp(best.index + k, 0, r.count - 1);
      const d = (r.points[i][0] - x) ** 2 + (r.points[i][1] - z) ** 2;
      if (d < best.d && !skip?.(r, i) && !r.gone?.[i] && !(r.slip && i > r.slip.gore)) best = { road: r, index: i, d };
    }
    return { road: best.road, index: best.index, dist: Math.sqrt(best.d) };
  }

  // Is sample i of road r on another level from height y? A flyover's deck
  // well above you, or (within 30 m of a flyover) a road well below you.
  _otherLevel(r, i, y) {
    if (r.flyover?.has(i)) return y < r.heights[i] - 3;
    if (!this._underFlyover) {
      // (Once: every sample of an ordinary road within 30 m of a flyover.)
      this._underFlyover = new Map();
      const decks = this.roads.filter((m) => m.flyover?.size).flatMap((m) => [...m.flyover].map((k) => m.points[k]));
      for (const q of this.roads) {
        if (q.motorway || !decks.length) continue;
        const set = new Set();
        for (let k = 0; k < q.count; k++) {
          const [px, pz] = q.points[k];
          if (decks.some(([dx, dz]) => Math.abs(dx - px) < 30 && Math.abs(dz - pz) < 30 && Math.hypot(dx - px, dz - pz) < 30)) set.add(k);
        }
        if (set.size) this._underFlyover.set(q, set);
      }
    }
    return !!this._underFlyover.get(r)?.has(i) && y > r.heights[i] + 3;
  }
}
