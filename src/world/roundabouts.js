import { GeometryBuilder } from "../geom.js";
import { lerp, smoothstep } from "../noise.js";
import { ROAD_SAMPLE_STEP, ROUNDABOUTS } from "./layout.js";
import { cleanTarmac, rgb, surfaceMaterial } from "./materials.js";

// Roundabouts (layout.js ROUNDABOUTS): where roads meet out in the country,
// a ring of road round a grass island instead of a plain junction.
//
// The ring is a road of its own (closed, style "ring"), added to the network
// last of all, so no other road's samples change number. The roads that met
// there stop at the ring: each is an "arm", from its `base` (the sample on
// the ring's middle line) outwards. Their samples between the bases (the old
// meeting, now under the ring and its island) are `gone`: not drawn, not
// driven, not stood on (network.js nearest, navigation.js, traffic.js).
// Each arm meets the ring like any road ending on another, with rounded
// corners (junctions.js buildJoins) and a give-way line (road.js).
//
// Traffic goes one way round, keeping the island on the side away from the
// lane it drives in: anticlockwise seen from above where cars keep right,
// clockwise in Britain. The ring is level, or tilted a little on a hillside,
// and the arms ease from it back to their own heights.

export const RING_R = 34; // the ring road's middle line, from the centre
export const RING_HW = 9; // half its width: two lanes, both going round the same way
export const ISLAND_R = RING_R - RING_HW; // the grass island's kerb
const BLEND = 70; // metres beyond the ring over which each arm eases back to its own level
const MAX_TILT = 0.04; // the ring's steepest slope
const KERB = 0.15; // the island's kerb above the road

export const isGone = (road, i) => !!road.gone?.[i];

// Called by the road network once its roads and junctions are laid
// (before crossings, joins and the ground are worked out).
// (`limitGrade`: network.js's, which keeps a road's slope no steeper than a grade.)
export function planRoundabouts(net, world, limitGrade) {
  net.roundabouts = [];
  for (const def of ROUNDABOUTS) {
    const here = net.junctions.filter((j) => j.road.style !== "drag" && Math.hypot(j.road.points[j.end][0] - def.x, j.road.points[j.end][1] - def.z) < 6);
    const M = here[0]?.other;
    if (!M || here.some((j) => j.other !== M)) {
      console.warn("No junction for a roundabout at", def.x, def.z);
      continue;
    }
    const at = here[0].at;
    const [cx, cz] = M.points[at];
    const dist = (r, i) => Math.hypot(r.points[i][0] - cx, r.points[i][1] - cz);
    const wrap = (r, i) => (r.closed ? ((i % r.count) + r.count) % r.count : i);
    // An arm: from `from`, step by step (`out`), to the first sample at
    // least the ring's radius away.
    const arm = (road, from, out) => {
      for (let m = 0; m < road.count; m++) {
        const i = wrap(road, from + out * m);
        if (i < 0 || i >= road.count) return null;
        if (dist(road, i) >= RING_R) return { road, base: i, out };
      }
      return null;
    };
    const arms = [arm(M, at, -1), arm(M, at, 1), ...here.map((j) => arm(j.road, j.end, j.end === 0 ? 1 : -1))];
    if (arms.some((a) => !a)) {
      console.warn("A roundabout's road is too short", def.x, def.z);
      continue;
    }
    const [back, fwd] = arms;
    if (back.base > fwd.base) {
      console.warn("A roundabout across the start of a loop", def.x, def.z);
      continue;
    }

    // The ring's level: a plane through the arms' heights just outside it,
    // no steeper than MAX_TILT.
    const pts = [];
    for (const a of arms) {
      for (let m = 0; m < 10; m++) {
        const i = wrap(a.road, a.base + a.out * m);
        pts.push([a.road.points[i][0] - cx, a.road.points[i][1] - cz, a.road.heights[i]]);
      }
    }
    const plane = fitPlane(pts);
    const tilt = Math.hypot(plane.gx, plane.gz);
    if (tilt > MAX_TILT) {
      plane.gx *= MAX_TILT / tilt;
      plane.gz *= MAX_TILT / tilt;
    }
    const level = (x, z) => plane.h + plane.gx * (x - cx) + plane.gz * (z - cz);

    // Each arm eases from the ring's level to its own; inside, gone.
    for (const a of arms) {
      const r = a.road;
      r.gone ??= new Uint8Array(r.count);
      for (let m = 0; m < r.count; m++) {
        const i = wrap(r, a.base + a.out * m);
        if (i < 0 || i >= r.count) break;
        const d = dist(r, i);
        if (d > RING_R + BLEND) break;
        r.heights[i] = lerp(level(...r.points[i]), r.heights[i], smoothstep(RING_R, RING_R + BLEND, d));
      }
      [a.x, a.z] = r.points[a.base];
    }
    // Gone: the main road between its two arms, and each side road from
    // its arm to its end.
    for (let i = back.base + 1; i < fwd.base; i++) {
      M.gone[i] = 1;
      M.heights[i] = level(...M.points[i]);
    }
    (M.trims ??= []).push([back.base, fwd.base]);
    // (No steeper than the roads were built: where an arm comes down a long
    // way to the ring, the ease is longer. Only along the arm's first 300 m:
    // its base keeps the ring's level, and the far end, and any bridge,
    // their own.)
    for (const a of arms) {
      const r = a.road;
      const idx = [];
      for (let m = 0; m <= 150; m++) {
        const i = wrap(r, a.base + a.out * m);
        if (i < 0 || i >= r.count || (m && r.gone[i])) break;
        idx.push(i);
      }
      const h = idx.map((i) => r.heights[i]);
      const pins = new Set([0, idx.length - 1]);
      idx.forEach((i, m) => r.bridge[i] && pins.add(m));
      limitGrade(h, false, r.closed ? 0.09 : 0.085, pins);
      idx.forEach((i, m) => (r.heights[i] = h[m]));
    }
    for (const a of arms.slice(2)) {
      const r = a.road;
      const end = a.out > 0 ? 0 : r.count - 1;
      for (let i = Math.min(end, a.base) + (a.out > 0 ? 0 : 1); i <= Math.max(end, a.base) - (a.out > 0 ? 1 : 0); i++) {
        r.gone[i] = 1;
        r.heights[i] = level(...r.points[i]);
      }
      (r.trims ??= []).push(a.out > 0 ? [0, a.base] : [a.base, r.count - 1]);
    }

    // The ring: a circle of samples, one way round.
    const island = world.islandAt(cx, cz);
    const drive = island?.def.drive ?? M.drive;
    const n = Math.round((2 * Math.PI * RING_R) / ROAD_SAMPLE_STEP);
    const points = [];
    for (let k = 0; k < n; k++) {
      const th = (2 * Math.PI * k) / n;
      points.push([cx + Math.cos(th) * RING_R, cz + Math.sin(th) * RING_R]);
    }
    const rb = { x: cx, z: cz, level, arms, drive, island: island?.def.id ?? M.island };
    // (Going up the samples, the right of the way you go is outwards:
    // traffic.js puts cars that way where they keep right.)
    const ring = net._add({
      id: `ring-${net.roundabouts.length}`,
      island: rb.island,
      closed: true,
      points,
      heights: points.map(([x, z]) => level(x, z)),
      bridge: points.map(() => false),
      drive,
      style: "ring",
      hw: RING_HW,
      lanes: 2,
      laneW: 4.3,
      ring: rb,
      oneWay: drive === "left" ? -1 : 1,
    });
    rb.ring = ring;
    for (const a of arms) {
      a.rb = rb;
      let best = Infinity;
      for (let k = 0; k < n; k++) {
        const d = Math.hypot(points[k][0] - a.x, points[k][1] - a.z);
        if (d < best) {
          best = d;
          a.k = k;
        }
      }
      (a.road.rbArms ??= []).push(a);
    }
    net.junctions = net.junctions.filter((j) => !here.includes(j));
    net.roundabouts.push(rb);
    // No trees or rocks on the island, the ring or its verge.
    world.clearAreas = (world.clearAreas ?? []).concat([{ x: cx, z: cz, r: RING_R + RING_HW + 3 }]);
  }
}

// Least squares: h = h0 + gx x + gz z through [x, z, h] points.
function fitPlane(pts) {
  let sx = 0, sz = 0, sh = 0, sxx = 0, szz = 0, sxz = 0, sxh = 0, szh = 0;
  for (const [x, z, h] of pts) {
    sx += x;
    sz += z;
    sh += h;
    sxx += x * x;
    szz += z * z;
    sxz += x * z;
    sxh += x * h;
    szh += z * h;
  }
  const N = pts.length;
  // Solve the normal equations by Cramer's rule.
  const A = [
    [N, sx, sz],
    [sx, sxx, sxz],
    [sz, sxz, szz],
  ];
  const B = [sh, sxh, szh];
  const det3 = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const D = det3(A);
  if (Math.abs(D) < 1e-6) return { h: sh / N, gx: 0, gz: 0 };
  const col = (c) => A.map((row, r) => row.map((v, k) => (k === c ? B[r] : v)));
  return { h: det3(col(0)) / D, gx: det3(col(1)) / D, gz: det3(col(2)) / D };
}

// Is sample k passed going from a to b (dir ±1) along a road? (On a loop,
// the way round.)
export function passed(road, a, b, k, dir) {
  if (!road.closed) return dir > 0 ? a < k && b >= k : a > k && b <= k;
  const n = road.count;
  const ahead = ((((k - a) * dir) % n) + n) % n;
  return ahead > 0 && ahead <= Math.abs(b - a);
}

// The islands: a low dome of grass (sand in the desert) inside a stone kerb,
// which the car bumps against.
export function buildRoundabouts(scene, world, colliders) {
  const list = world.network.roundabouts ?? [];
  if (!list.length) return;
  const grass = surfaceMaterial(scene, "ringGrass", "grass", { tile: 1 });
  const sand = surfaceMaterial(scene, "ringSand", "sandstone", { tile: 1, tint: rgb(1.0, 0.9, 0.72) });
  const kerbMat = cleanTarmac(scene, "ringKerb", [182, 180, 174]);
  const turf = { grass: new GeometryBuilder(), sand: new GeometryBuilder() };
  const kerb = new GeometryBuilder();
  const SEGS = 96;
  const RINGS = 8;
  for (const rb of list) {
    const desert = world.islandById(rb.island)?.def.climate === "desert";
    const g = turf[desert ? "sand" : "grass"];
    const top = (x, z, r) => rb.level(x, z) + KERB + 0.04 + 0.7 * (1 - (r / ISLAND_R) ** 2) - 0.12;
    const P = (th, r) => {
      const x = rb.x + Math.cos(th) * r;
      const z = rb.z + Math.sin(th) * r;
      return [x, top(x, z, r), z];
    };
    // The dome: rings of quads from the kerb's inner edge to the middle.
    const inner = ISLAND_R - 0.3;
    const base = g.vertexCount;
    for (let q = 0; q <= RINGS; q++) {
      const r = inner * (1 - q / RINGS);
      for (let s = 0; s <= SEGS; s++) {
        const th = (2 * Math.PI * s) / SEGS;
        const p = P(th, r);
        g.addVertex(p, [0, 1, 0], [p[0] / 6, p[2] / 6]);
      }
    }
    for (let q = 0; q < RINGS; q++) {
      for (let s = 0; s < SEGS; s++) {
        const a = base + q * (SEGS + 1) + s;
        const b = a + SEGS + 1;
        g.addTriangle(a, b, a + 1, [0, 1, 0]);
        g.addTriangle(a + 1, b, b + 1, [0, 1, 0]);
      }
    }
    // The kerb: its face down to the road, its top, and its inside down into the grass.
    const L = (x, z) => rb.level(x, z) + 0.04;
    for (let s = 0; s < SEGS; s++) {
      const t0 = (2 * Math.PI * s) / SEGS;
      const t1 = (2 * Math.PI * (s + 1)) / SEGS;
      const at = (th, r, y) => {
        const x = rb.x + Math.cos(th) * r;
        const z = rb.z + Math.sin(th) * r;
        return [x, L(x, z) + y, z];
      };
      const out = [Math.cos((t0 + t1) / 2), 0, Math.sin((t0 + t1) / 2)];
      const u0 = (t0 * ISLAND_R) / 2;
      const u1 = (t1 * ISLAND_R) / 2;
      kerb.addQuad(at(t0, ISLAND_R, -0.05), at(t1, ISLAND_R, -0.05), at(t1, ISLAND_R, KERB), at(t0, ISLAND_R, KERB), out, [u0, 0], [u1, 0], [u1, 0.1], [u0, 0.1]);
      kerb.addQuad(at(t0, ISLAND_R, KERB), at(t1, ISLAND_R, KERB), at(t1, inner, KERB), at(t0, inner, KERB), [0, 1, 0], [u0, 0], [u1, 0], [u1, 0.15], [u0, 0.15]);
      kerb.addQuad(at(t0, inner, KERB), at(t1, inner, KERB), at(t1, inner, -0.2), at(t0, inner, -0.2), [-out[0], 0, -out[2]], [u0, 0], [u1, 0], [u1, 0.2], [u0, 0.2]);
    }
    colliders.addCircle(rb.x, rb.z, ISLAND_R, rb.level(rb.x, rb.z) - 6, rb.level(rb.x, rb.z) + 6);
  }
  if (turf.grass.vertexCount) turf.grass.toMesh("ringGrass", scene).material = grass;
  if (turf.sand.vertexCount) turf.sand.toMesh("ringSand", scene).material = sand;
  const km = kerb.toMesh("ringKerb", scene);
  km.material = kerbMat;
  km.receiveShadows = true;
}

