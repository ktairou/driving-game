import { clamp, lerp, smoothstep } from "../noise.js";
import { ROAD_SAMPLE_STEP, TOWNS } from "./layout.js";
import { halfWidthAt } from "./motorway.js";

// Where a road ends on another (a T-junction): the shape of the corners
// between them. Worked out once here (network.js) and used by everything
// that draws or rests on it: the road, its gravel edge and paint (road.js),
// the driving surface (surface.js), the ground carved round it (islands.js)
// and the pavements in towns (town.js).
//
// Each corner is rounded: a curve touching the edge of the road joined and
// the edge of the joining road. The joining road stops a little way back
// (its "trim"), and a piece of road (the "apron") fills from there to the
// edge of the road joined and out to the two curves. Its height eases from
// the joining road's to the joined road's, which may climb across the mouth
// (the joining road is level across, so it can't meet it by itself).
//
// Worked out in the joined road's own frame: s metres along it, o metres
// out to its right (as road.js: right = [tz, -tx]). There its edge is the
// straight line o = ±half width, however it curves.

const STEP = ROAD_SAMPLE_STEP;
const LIFT = 0.04; // road.js: the surface sits this far above the centre line heights
const RADIUS = 10; // the corners' curve in the country...
const RADIUS_TOWN = 7; // ...and in towns (pavements wrap round it)
const MAX_TANGENT = 17; // at a sharp angle, a tighter curve, reaching no further than this along either edge
const ROW = 0.8; // metres between the apron's rows
const ACROSS = 6; // pieces across each row

const townAt = (x, z, margin) => TOWNS.find((t) => Math.abs(x - t.cx) < t.hx + margin && Math.abs(z - t.cz) < t.hz + margin) ?? null;

// A road's frame at fractional sample u: centre, tangent, height, and the
// surface's normal (tilted with the road's climb, as road.js).
class Along {
  constructor(road) {
    this.road = road;
    this.n = road.count;
  }

  idx(k) {
    return this.road.closed ? ((k % this.n) + this.n) % this.n : clamp(k, 0, this.n - 1);
  }

  at(u) {
    const k = Math.floor(u);
    const t = u - k;
    const { points, tangents, heights } = this.road;
    const i = this.idx(k);
    const j = this.idx(k + 1);
    let tx = lerp(tangents[i][0], tangents[j][0], t);
    let tz = lerp(tangents[i][1], tangents[j][1], t);
    const l = Math.hypot(tx, tz) || 1;
    tx /= l;
    tz /= l;
    return { x: lerp(points[i][0], points[j][0], t), z: lerp(points[i][1], points[j][1], t), tx, tz, h: lerp(heights[i], heights[j], t) };
  }

  normal(u) {
    const f = this.at(u);
    const slope = (this.at(u + 0.5).h - this.at(u - 0.5).h) / STEP;
    // (cross([tx, slope, tz], [tz, 0, -tx]))
    const l = Math.hypot(slope * f.tx, 1, slope * f.tz);
    return [(-slope * f.tx) / l, 1 / l, (-slope * f.tz) / l];
  }

  // The point o metres to the right of sample u.
  world(u, o) {
    const f = this.at(u);
    return [f.x + f.tz * o, f.z - f.tx * o];
  }

  // (u, o) of a point near sample u0: the nearest piece of centre line, then
  // refined so that world(u, o) gives the point back exactly.
  local(x, z, u0, span = 40) {
    let best = null;
    for (let k = Math.floor(u0) - span; k < Math.floor(u0) + span; k++) {
      if (!this.road.closed && (k < 0 || k >= this.n - 1)) continue;
      const a = this.road.points[this.idx(k)];
      const b = this.road.points[this.idx(k + 1)];
      const abx = b[0] - a[0];
      const abz = b[1] - a[1];
      const t = clamp(((x - a[0]) * abx + (z - a[1]) * abz) / (abx * abx + abz * abz || 1), 0, 1);
      const d = Math.hypot(x - a[0] - abx * t, z - a[1] - abz * t);
      if (!best || d < best.d) best = { d, u: k + t };
    }
    let u = best.u;
    for (let it = 0; it < 5; it++) {
      const f = this.at(u);
      const k = Math.floor(u);
      const a = this.road.points[this.idx(k)];
      const b = this.road.points[this.idx(k + 1)];
      u += ((x - f.x) * f.tx + (z - f.z) * f.tz) / (Math.hypot(b[0] - a[0], b[1] - a[1]) || STEP);
      if (!this.road.closed) u = clamp(u, 0, this.n - 1);
    }
    const f = this.at(u);
    return { u, o: (x - f.x) * f.tz - (z - f.z) * f.tx };
  }
}

// Every T-junction's corners (none where a road meets a drag strip, at a
// bridge, or too close to another junction on the same side: those keep the
// plain meeting). Each road joined gets `mouths` (on which side, between
// which samples, it has no edge of its own) and each joining road a `trim`
// (the samples at its end it no longer draws).
export function buildJoins(network) {
  const joins = [];
  for (const j of network.junctions) {
    const join = makeJoin(j);
    if (join) joins.push(join);
  }
  // A crossroads: the road crossing, either side of the one it crosses, as
  // two roads joining it (in a town, the one crossing its main street).
  for (const c of network.crossings) {
    const t = townAt(c.x, c.z, 20);
    const alongX = (r, i) => Math.abs(r.tangents[i][0]) > 0.9;
    // (A wide road over a narrow back street, whichever way they run.)
    const wa = halfWidthAt(c.a, c.i);
    const wb = halfWidthAt(c.b, c.j);
    const aMain = wa !== wb ? wa > wb : t ? alongX(c.a, c.i) : true;
    const [M, at, S, base] = aMain ? [c.a, c.i, c.b, c.j] : [c.b, c.j, c.a, c.i];
    for (const dir of [1, -1]) {
      const join = makeJoin({ road: S, other: M, at, base, dir, crossing: c });
      if (join) joins.push(join);
    }
  }
  // Each arm of a roundabout ends on its ring (roundabouts.js): from its
  // base, on the ring's middle line, outwards.
  for (const rb of network.roundabouts ?? []) {
    for (const a of rb.arms) {
      const join = makeJoin({ road: a.road, other: rb.ring, at: a.k, base: a.base, dir: a.out, roundabout: rb });
      if (join) joins.push(join);
      else console.warn("A roundabout arm without corners", a.road.id, a.base);
    }
  }
  // Two on the same side of a road whose corners would overlap: both stay plain.
  const clash = new Set();
  for (const a of joins) {
    for (const b of joins) {
      if (a === b || a.main !== b.main || a.side !== b.side) continue;
      if (a.main.ring) continue; // (a roundabout's arms are spaced round it: roundabouts.js)
      const n = a.main.count;
      let d = b.mid - a.mid;
      if (a.main.closed) d = ((d % n) + n * 1.5) % n - n / 2;
      if (Math.abs(d) < (a.k1 - a.k0 + b.k1 - b.k0) / 2 + 2) clash.add(a).add(b);
    }
  }
  const out = joins.filter((jn) => !clash.has(jn));
  for (const jn of out) {
    (jn.main.mouths ??= []).push({ side: jn.side, k0: jn.k0, k1: jn.k1 });
    (jn.road.trims ??= []).push(jn.trim);
  }
  return out;
}

function makeJoin(j) {
  const S = j.road;
  const M = j.other;
  if (M.strip || M.motorway) return null;
  const n = S.count;
  // (Samples counted away from where it meets the other road: from its end,
  // or for a crossroads from the crossing, one way.)
  const base = j.base ?? (j.end === 0 ? 0 : n - 1);
  const dir = j.dir ?? (j.end === 0 ? 1 : -1);
  const room = S.closed ? n : dir > 0 ? n - 1 - base : base;
  const idx = (m) => (S.closed ? (((base + dir * m) % n) + n) % n : base + dir * m);
  const A = new Along(M);
  const hwM = halfWidthAt(M, j.at);
  const centre = (m) => S.points[idx(m)];
  const rightS = (m) => {
    const t = S.tangents[idx(m)];
    return [t[1], -t[0]];
  };
  const edge = (m, sd) => {
    const c = centre(m);
    const r = rightS(m);
    const w = halfWidthAt(S, idx(m)) * sd;
    return [c[0] + r[0] * w, c[1] + r[1] * w];
  };
  const mMax = Math.min(room - 2, 50);
  if (mMax < 12) return null;
  for (let k = -12; k <= 12; k++) if (M.bridge[A.idx(j.at + k)]) return null;
  for (let m = 0; m <= mMax; m++) if (S.bridge[idx(m)]) return null;

  // Which side of the joined road it comes from.
  const ref = A.local(...centre(Math.min(18, mMax)), j.at);
  const side = Math.sign(ref.o);
  if (!side || Math.abs(ref.o) < hwM) return null;

  // Its two edges, in the joined road's frame (s in metres).
  const edges = [1, -1].map((sd) => {
    const pts = [];
    let u = j.at;
    for (let m = 0; m <= mMax; m++) {
      const w = edge(m, sd);
      const l = A.local(w[0], w[1], u, m === 0 ? 40 : 12);
      u = l.u;
      pts.push({ s: l.u * STEP, o: l.o, x: w[0], z: w[1] });
    }
    return pts;
  });
  // Each edge as a straight line, from just outside the joined road on.
  const fit = (pts) => {
    const i1 = pts.findIndex((p) => p.o * side > hwM + 1);
    if (i1 < 0 || i1 + 2 >= pts.length) return null;
    const p1 = pts[i1];
    const p2 = pts[Math.min(pts.length - 1, i1 + 6)];
    const l = Math.hypot(p2.s - p1.s, p2.o - p1.o) || 1;
    const d = [(p2.s - p1.s) / l, (p2.o - p1.o) / l];
    if (d[1] * side < 0.2) return null; // (too nearly alongside)
    const lam = (side * hwM - p1.o) / d[1];
    return { d, C: [p1.s + d[0] * lam, side * hwM], pts };
  };
  let FA = fit(edges[0]);
  let FB = fit(edges[1]);
  if (!FA || !FB) return null;
  if (FA.C[0] > FB.C[0]) [FA, FB] = [FB, FA]; // (A: the corner further back along the joined road)
  if (FB.C[0] - FA.C[0] < 4) return null;

  const end = S.points[idx(0)];
  // (In a town, on its main street: kerbs and pavements round it, town.js.)
  const tw = townAt(end[0], end[1], 20);
  const town = !!tw && Math.abs(end[1] - tw.street.z) < 18;
  const corner = (F, away) => {
    const d = F.d;
    const alpha = Math.acos(clamp(away * d[0], -1, 1));
    let R = town ? RADIUS_TOWN : RADIUS;
    let T = R / Math.tan(alpha / 2);
    if (T > MAX_TANGENT) {
      T = MAX_TANGENT;
      R = T * Math.tan(alpha / 2);
    }
    const T2 = [F.C[0] + away * T, F.C[1]];
    const T1 = [F.C[0] + d[0] * T, F.C[1] + d[1] * T];
    const bx = away + d[0];
    const bo = d[1];
    const bl = Math.hypot(bx, bo) || 1;
    const dist = R / Math.sin(alpha / 2);
    const O = [F.C[0] + (bx / bl) * dist, F.C[1] + (bo / bl) * dist];
    const a2 = Math.atan2(T2[1] - O[1], T2[0] - O[0]);
    let da = Math.atan2(T1[1] - O[1], T1[0] - O[0]) - a2;
    while (da > Math.PI) da -= 2 * Math.PI;
    while (da < -Math.PI) da += 2 * Math.PI;
    const k = Math.max(2, Math.ceil((Math.abs(da) * R) / 0.6));
    const arc = [];
    for (let i = 0; i <= k; i++) arc.push([O[0] + R * Math.cos(a2 + (da * i) / k), O[1] + R * Math.sin(a2 + (da * i) / k)]);
    return { T, R, T1, T2, arc };
  };
  const cA = corner(FA, -1);
  const cB = corner(FB, 1);
  // How far past the end of its curve a point on an edge is.
  const beyond = (F, c, p) => (p.s - F.C[0]) * F.d[0] + (p.o - F.C[1]) * F.d[1] - c.T;
  let mCut = -1;
  for (let m = 2; m <= mMax; m++) {
    if (beyond(FA, cA, FA.pts[m]) > 1 && beyond(FB, cB, FB.pts[m]) > 1) {
      mCut = m;
      break;
    }
  }
  if (mCut < 0) return null;

  // Each side of the apron, from the joined road's edge round the curve and
  // up the joining road's edge to where it now stops (exact points there).
  const chain = (F, c) => {
    const pts = c.arc.map(([s, o]) => ({ s, o }));
    for (let m = 0; m <= mCut; m++) {
      const p = F.pts[m];
      if (m === mCut || (beyond(F, c, p) > 0.3 && beyond(F, c, p) < beyond(F, c, F.pts[mCut]) - 0.3)) pts.push({ s: p.s, o: p.o, w: [p.x, p.z] });
    }
    for (const p of pts) p.w ??= A.world(p.s / STEP, p.o);
    return pts;
  };
  const chA = chain(FA, cA);
  const chB = chain(FB, cB);
  const lengthOf = (ch) => {
    const L = [0];
    for (let i = 1; i < ch.length; i++) L.push(L[i - 1] + Math.hypot(ch[i].w[0] - ch[i - 1].w[0], ch[i].w[1] - ch[i - 1].w[1]));
    return L;
  };
  const LA = lengthOf(chA);
  const LB = lengthOf(chB);
  const rows = clamp(Math.ceil(Math.max(LA[LA.length - 1], LB[LB.length - 1]) / ROW), 6, 80);
  const pick = (ch, L, f) => {
    const target = L[L.length - 1] * f;
    let i = 0;
    while (i < ch.length - 2 && L[i + 1] < target) i++;
    const t = clamp((target - L[i]) / (L[i + 1] - L[i] || 1), 0, 1);
    const a = ch[i];
    const b = ch[i + 1];
    return { s: lerp(a.s, b.s, t), o: lerp(a.o, b.o, t), w: [lerp(a.w[0], b.w[0], t), lerp(a.w[1], b.w[1], t)] };
  };

  // Heights: the joined road's at its edge, the joining road's at the cut,
  // eased between them by how far out from the joined road a point is (so
  // the curve of a sharp corner, which stays close beside it, keeps nearly
  // its height, as does the ground there).
  const hS = (x, z) => {
    let best = null;
    for (let m = 0; m <= mCut + 1 && m + 1 <= mMax; m++) {
      const a = centre(m);
      const b = centre(m + 1);
      const abx = b[0] - a[0];
      const abz = b[1] - a[1];
      const t = clamp(((x - a[0]) * abx + (z - a[1]) * abz) / (abx * abx + abz * abz || 1), 0, 1);
      const d = Math.hypot(x - a[0] - abx * t, z - a[1] - abz * t);
      if (!best || d < best.d) best = { d, m: m + t };
    }
    const m = Math.floor(best.m);
    return lerp(S.heights[idx(m)], S.heights[idx(m + 1)], best.m - m) + LIFT;
  };
  // (Near enough, the joining road's normal at the cut all over.)
  const ns = new Along(S).normal(idx(mCut));

  // The apron: rows from the joined road's edge (row 0) to the cut, each
  // from side A to side B.
  const cut0 = centre(mCut);
  const rc = rightS(mCut);
  const tc = S.tangents[idx(mCut)];
  const hwCut = halfWidthAt(S, idx(mCut));
  const pos = [];
  const nrm = [];
  const uv = [];
  const grid = [];
  const outA = Math.abs(chA[chA.length - 1].o) - hwM;
  const outB = Math.abs(chB[chB.length - 1].o) - hwM;
  for (let i = 0; i <= rows; i++) {
    const f = i / rows;
    const a = pick(chA, LA, f);
    const b = pick(chB, LB, f);
    const toLine = smoothstep(0.4, 1, f);
    const row = [];
    for (let k = 0; k <= ACROSS; k++) {
      const g = k / ACROSS;
      const s = lerp(a.s, b.s, g);
      const o = lerp(a.o, b.o, g);
      const w = i === rows ? 1 : smoothstep(0, 1, (Math.abs(o) - hwM) / lerp(outA, outB, g));
      const p1 = A.world(s / STEP, o);
      let x = lerp(p1[0], lerp(a.w[0], b.w[0], g), toLine);
      let z = lerp(p1[1], lerp(a.w[1], b.w[1], g), toLine);
      if (k === 0) [x, z] = a.w;
      if (k === ACROSS) [x, z] = b.w;
      if (i === 0) [x, z] = p1;
      const u = s / STEP;
      const hm = A.at(u).h + LIFT;
      const y = lerp(hm, hS(x, z), w);
      const nm = A.normal(u);
      const nn = [lerp(nm[0], ns[0], w), lerp(nm[1], ns[1], w), lerp(nm[2], ns[2], w)];
      const nl = Math.hypot(nn[0], nn[1], nn[2]);
      row.push(pos.length / 3);
      pos.push(x, y, z);
      nrm.push(nn[0] / nl, nn[1] / nl, nn[2] / nl);
      // (Texture continuing the joining road's: metres across and along it.)
      const dx = x - cut0[0];
      const dz = z - cut0[1];
      uv.push(dx * rc[0] + dz * rc[1] + hwCut, idx(mCut) * STEP + dx * tc[0] + dz * tc[1]);
    }
    grid.push(row);
  }
  const tris = [];
  for (let i = 0; i < rows; i++) {
    for (let k = 0; k < ACROSS; k++) {
      const a = grid[i][k];
      const b = grid[i][k + 1];
      const c = grid[i + 1][k + 1];
      const d = grid[i + 1][k];
      tris.push(a, b, c, a, c, d);
    }
  }

  // The outline of each side (for the gravel edge and the paint): from the
  // sample of the joined road where its own edge now stops, along that edge
  // to the curve, then the apron's side.
  const kA = Math.floor(cA.T2[0] / STEP - 1e-6);
  const kB = Math.ceil(cB.T2[0] / STEP + 1e-6);
  const outline = (col, k) => {
    const out = [];
    const u = k;
    const p = A.world(u, side * hwM);
    out.push({ x: p[0], y: A.at(u).h + LIFT, z: p[1] });
    for (const row of grid) {
      const v = row[col];
      out.push({ x: pos[v * 3], y: pos[v * 3 + 1], z: pos[v * 3 + 2] });
    }
    return out;
  };
  const f0 = A.at(kA);
  const f1 = A.at(kB);
  const sideA = { pts: outline(0, kA), out0: [side * f0.tz, -side * f0.tx], outEnd: null };
  const sideB = { pts: outline(ACROSS, kB), out0: [side * f1.tz, -side * f1.tx], outEnd: null };
  // (At the cut, square to the joining road, as its own edge is.)
  const ra = rightS(mCut);
  for (const sd of [sideA, sideB]) {
    const last = sd.pts[sd.pts.length - 1];
    const sign = Math.sign((last.x - cut0[0]) * ra[0] + (last.z - cut0[1]) * ra[1]);
    sd.outEnd = [ra[0] * sign, ra[1] * sign];
    outwards(sd);
  }

  // The trim: the joining road's last mCut segments.
  const trim = dir > 0 ? [base, base + mCut] : [base - mCut, base];
  if (trim[0] < 0 || trim[1] > n - 1) return null; // (across the start of a loop)
  return {
    junction: j,
    road: S,
    end: j.end,
    dir,
    pt: S.points[idx(0)],
    main: M,
    side,
    town,
    k0: kA,
    k1: kB,
    mid: (kA + kB) / 2,
    trim,
    mCut,
    hwM,
    across: ACROSS,
    pos,
    nrm,
    uv,
    tris,
    sides: [sideA, sideB],
    frame: A,
    corners: [cA, cB],
    fits: [FA, FB],
    centre,
    idx,
    island: M.island ?? S.island,
    drive: S.drive,
  };
}

// Each outline point's way out, away from the road (n: [x, z]): square to
// the outline, the same way round all along it, and exactly as the roads'
// own edges at its two ends.
function outwards(sd) {
  const P = sd.pts;
  let prev = sd.out0;
  P.forEach((p, i) => {
    const a = P[Math.max(0, i - 1)];
    const b = P[Math.min(P.length - 1, i + 1)];
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    let n = [(b.z - a.z) / l, -(b.x - a.x) / l];
    if (n[0] * prev[0] + n[1] * prev[1] < 0) n = [-n[0], -n[1]];
    if (i === 0) n = sd.out0;
    if (i === P.length - 1) n = sd.outEnd;
    p.n = n;
    prev = n;
  });
}

// The apron's outline, all the way round: [x, z, y] points (its first row,
// along the road joined, then up side B, back along the cut, down side A).
export function apronOutline(join) {
  if (join._ring) return join._ring;
  const P = join.pos;
  const cols = join.across + 1;
  const rows = P.length / 3 / cols;
  const at = (i, k) => {
    const v = (i * cols + k) * 3;
    return [P[v], P[v + 2], P[v + 1]];
  };
  const ring = [];
  for (let k = 0; k < cols; k++) ring.push(at(0, k));
  for (let i = 1; i < rows; i++) ring.push(at(i, cols - 1));
  for (let k = cols - 2; k >= 0; k--) ring.push(at(rows - 1, k));
  for (let i = rows - 2; i > 0; i--) ring.push(at(i, 0));
  join._ring = ring;
  return ring;
}

// The apron's height at (x, z), or null off it.
export function apronHeight(join, x, z) {
  const P = join.pos;
  const T = join.tris;
  if (!join._box) {
    const b = (join._box = [Infinity, Infinity, -Infinity, -Infinity]);
    for (let v = 0; v < P.length; v += 3) {
      b[0] = Math.min(b[0], P[v]);
      b[1] = Math.min(b[1], P[v + 2]);
      b[2] = Math.max(b[2], P[v]);
      b[3] = Math.max(b[3], P[v + 2]);
    }
  }
  const b = join._box;
  if (x < b[0] || x > b[2] || z < b[1] || z > b[3]) return null;
  for (let i = 0; i < T.length; i += 3) {
    const a = T[i] * 3;
    const b = T[i + 1] * 3;
    const c = T[i + 2] * 3;
    const d = (P[b + 2] - P[c + 2]) * (P[a] - P[c]) + (P[c] - P[b]) * (P[a + 2] - P[c + 2]);
    if (Math.abs(d) < 1e-9) continue;
    const l1 = ((P[b + 2] - P[c + 2]) * (x - P[c]) + (P[c] - P[b]) * (z - P[c + 2])) / d;
    const l2 = ((P[c + 2] - P[a + 2]) * (x - P[c]) + (P[a] - P[c]) * (z - P[c + 2])) / d;
    const l3 = 1 - l1 - l2;
    if (l1 >= -1e-4 && l2 >= -1e-4 && l3 >= -1e-4) return l1 * P[a + 1] + l2 * P[b + 1] + l3 * P[c + 1];
  }
  return null;
}

// (x, z), or if it is on a junction's apron, the nearest point of the
// apron's curved sides, `gap` out beyond them (for posts placed by the road).
export function offAprons(joins, x, z, gap) {
  for (const jn of joins) {
    if (apronHeight(jn, x, z) === null) continue;
    let best = null;
    let bd = Infinity;
    for (const sd of jn.sides) {
      for (const p of sd.pts) {
        const d = Math.hypot(p.x - x, p.z - z);
        if (d < bd) {
          bd = d;
          best = p;
        }
      }
    }
    return [best.x + best.n[0] * gap, best.z + best.n[1] * gap];
  }
  return [x, z];
}
