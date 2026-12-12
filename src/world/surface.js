import { ROAD_HALF_WIDTH } from "./layout.js";
import { halfWidthAt } from "./motorway.js";
import { apronHeight } from "./junctions.js";

// The surface you actually see, for things that rest on it (your car's
// wheels, you on foot, parked cars). The height grid (islands.js) is finer
// than the drawn ground and a little below the drawn roads, so a car resting
// on the grid looked sunk: 4 cm into every road, more into the home drive
// and the drag strips, and up to a few tens of centimetres in dips, where the
// drawn ground (a 6 m mesh) is higher than the 2 m grid under it.
//
// Here instead:
//  - on a road: the road ribbon exactly as road.js draws it (flat across, at
//    its centre line height plus LIFT, the gravel shoulder sloping 8 cm down
//    over 1.6 m). Where roads overlap (junctions), the highest one: the one
//    you see on top.
//  - off the road: the drawn terrain mesh itself (terrain.js), triangle by
//    triangle, including where it is tucked under the road edge.
//  - pads (home drive and lawn, forecourts, drag strips): their tops.

const LIFT = 0.04; // road.js: the road surface sits this far above its centre line heights
const SHOULDER = 1.6; // road.js: gravel out to this past the edge...
const SHOULDER_DROP = 0.075; // ...falling this much
const STEP = 6; // terrain.js: metres between terrain mesh points
const CELL = 16; // road pieces are filed in squares this big

export class Surface {
  constructor(world) {
    this.world = world;
    this.cells = new Map();
    this.pads = [];
    for (const road of world.network.roads) {
      const n = road.count;
      const segs = road.closed ? n : n - 1;
      // (A road's end where it joins another is the junction's apron instead: below.)
      const trimmed = (i) => road.trims?.some(([a, b]) => i >= a && i < b);
      for (let i = 0; i < segs; i++) {
        if (trimmed(i)) continue;
        const j = (i + 1) % n;
        const a = road.points[i];
        const b = road.points[j];
        const hw = Math.max(halfWidthAt(road, i), halfWidthAt(road, j));
        // (Ends with no segment beyond them: the road stops square there.)
        const openA = (!road.closed && i === 0) || trimmed((i - 1 + n) % n);
        const openB = (!road.closed && j === n - 1) || trimmed(j);
        const seg = { ax: a[0], az: a[1], bx: b[0], bz: b[1], ha: road.heights[i] + LIFT, hb: road.heights[j] + LIFT, wa: halfWidthAt(road, i), wb: halfWidthAt(road, j), openA, openB };
        const reach = hw + SHOULDER + 0.2;
        const gx0 = Math.floor((Math.min(a[0], b[0]) - reach) / CELL);
        const gx1 = Math.floor((Math.max(a[0], b[0]) + reach) / CELL);
        const gz0 = Math.floor((Math.min(a[1], b[1]) - reach) / CELL);
        const gz1 = Math.floor((Math.max(a[1], b[1]) + reach) / CELL);
        for (let gz = gz0; gz <= gz1; gz++) {
          for (let gx = gx0; gx <= gx1; gx++) {
            const k = gx * 100003 + gz;
            let list = this.cells.get(k);
            if (!list) this.cells.set(k, (list = []));
            list.push(seg);
          }
        }
      }
    }
    // Junctions' aprons (junctions.js), filed the same way.
    for (const jn of world.network.joins ?? []) {
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (let v = 0; v < jn.pos.length; v += 3) {
        x0 = Math.min(x0, jn.pos[v]);
        x1 = Math.max(x1, jn.pos[v]);
        z0 = Math.min(z0, jn.pos[v + 2]);
        z1 = Math.max(z1, jn.pos[v + 2]);
      }
      const file = (x0, x1, z0, z1, item) => {
        for (let gz = Math.floor(z0 / CELL); gz <= Math.floor(z1 / CELL); gz++) {
          for (let gx = Math.floor(x0 / CELL); gx <= Math.floor(x1 / CELL); gx++) {
            const k = gx * 100003 + gz;
            let list = this.cells.get(k);
            if (!list) this.cells.set(k, (list = []));
            list.push(item);
          }
        }
      };
      file(x0, x1, z0, z1, { apron: jn });
      // Its gravel edges in the country (road.js: drawJoins), as a road's.
      if (jn.town) continue;
      for (const sd of jn.sides) {
        for (let i = 0; i + 1 < sd.pts.length; i++) {
          const a = sd.pts[i];
          const b = sd.pts[i + 1];
          const r = SHOULDER + 0.2;
          file(Math.min(a.x, b.x) - r, Math.max(a.x, b.x) + r, Math.min(a.z, b.z) - r, Math.max(a.z, b.z) + r, { verge: [a, b] });
        }
      }
    }
  }

  // The road surface under (x, z): { h, core } for the highest road whose
  // drawn surface covers the point (`core`: on the asphalt, not the
  // shoulder), or null. With `y`, none more than `stepUp` above it (a bridge
  // overhead doesn't count).
  road(x, z, y, stepUp) {
    const list = this.cells.get(Math.floor(x / CELL) * 100003 + Math.floor(z / CELL));
    if (!list) return null;
    let core = null; // the highest asphalt over the point
    let edge = null; // the highest shoulder
    let wedge = null; // asphalt only round the outside of a bend (the nearest sample's)
    let wedgeD = Infinity;
    for (const s of list) {
      if (s.apron) {
        const h = apronHeight(s.apron, x, z);
        if (h !== null && (y === undefined || h <= y + stepUp)) core = core === null ? h : Math.max(core, h);
        continue;
      }
      if (s.verge) {
        const [a, b] = s.verge;
        const abx = b.x - a.x;
        const abz = b.z - a.z;
        const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / (abx * abx + abz * abz || 1e-6)));
        const nx = a.n[0] + (b.n[0] - a.n[0]) * t;
        const nz = a.n[1] + (b.n[1] - a.n[1]) * t;
        const d = (x - a.x - abx * t) * nx + (z - a.z - abz * t) * nz;
        if (d < 0 || d > SHOULDER || Math.hypot(x - a.x - abx * t, z - a.z - abz * t) > d + 0.05) continue;
        const h = a.y + (b.y - a.y) * t - 0.005 - (SHOULDER_DROP * d) / SHOULDER;
        if (y === undefined || h <= y + stepUp) edge = edge === null ? h : Math.max(edge, h);
        continue;
      }
      const abx = s.bx - s.ax;
      const abz = s.bz - s.az;
      const len2 = abx * abx + abz * abz || 1e-6;
      const t0 = ((x - s.ax) * abx + (z - s.az) * abz) / len2;
      const t = t0 < 0 ? 0 : t0 > 1 ? 1 : t0;
      const hw = s.wa + (s.wb - s.wa) * t;
      const d = Math.hypot(x - (s.ax + abx * t), z - (s.az + abz * t));
      if (t0 < -0.02 || t0 > 1.02) {
        // (Past a sample where the road bends on, within its width of that
        // sample: the outside of the bend, which no segment covers square on.)
        if (t0 < -1 || t0 > 2 || (t0 < 0 ? s.openA : s.openB) || d > hw + 0.04 || d >= wedgeD) continue;
        const h = t0 < 0 ? s.ha : s.hb;
        if (y === undefined || h <= y + stepUp) {
          wedge = h;
          wedgeD = d;
        }
        continue;
      }
      if (d > hw + SHOULDER) continue;
      const on = d <= hw + 0.04; // (a hair over: no slit between it and a junction's apron)
      const h = s.ha + (s.hb - s.ha) * t - (on ? 0 : (SHOULDER_DROP * (d - hw)) / SHOULDER);
      if (y !== undefined && h > y + stepUp) continue;
      if (on) core = core === null ? h : Math.max(core, h);
      else edge = edge === null ? h : Math.max(edge, h);
    }
    // (Where another road joins, road.js leaves its shoulder out: asphalt wins.
    // But not a road far below: the edge of a flyover over it is what you're on.)
    if (core === null) core = wedge;
    if (core !== null && (edge === null || core >= edge - 0.3)) return { h: core, core: true };
    return edge === null ? null : { h: edge, core: false };
  }

  // The drawn terrain mesh's height at (x, z) on an island (terrain.js:
  // points every STEP metres, each cell cut corner to corner).
  terrain(island, x, z) {
    const fx = (x - island.minX) / STEP;
    const fz = (z - island.minZ) / STEP;
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const tx = fx - i;
    const tz = fz - j;
    const p = (ii, jj) => island.groundPoint(ii, jj);
    const h00 = p(i, j);
    const h11 = p(i + 1, j + 1);
    // (terrain.js: triangles (i,j)(i+1,j)(i+1,j+1) and (i,j)(i+1,j+1)(i,j+1).)
    if (tx >= tz) {
      const h10 = p(i + 1, j);
      return h00 + tx * (h10 - h00) + tz * (h11 - h10);
    }
    const h01 = p(i, j + 1);
    return h00 + tz * (h01 - h00) + tx * (h11 - h01);
  }

  // A flat top drawn over levelled ground (a drive, a forecourt, a strip):
  // centre (x, z), half sizes hu along (ux, uz) and hw across it. (`grade`:
  // it rises this much per metre along (ux, uz), as a car park beside a road
  // that climbs.)
  addPad(x, z, ux, uz, hu, hw, top, grade = 0) {
    this.pads.push({ x, z, ux, uz, hu, hw, top, grade, r: Math.hypot(hu, hw) });
  }

  // The same, the shape of a running track (two half circles of radius r
  // joined by straights): its middle (x, z), the straights along (ux, uz),
  // half a straight's length hs.
  addStadium(x, z, ux, uz, hs, r, top) {
    this.pads.push({ x, z, ux, uz, hs, rad: r, top, r: hs + r });
  }

  // The same, a triangle (the pavement round a town junction's corners).
  addTriPad(a, b, c, top) {
    const x = (a[0] + b[0] + c[0]) / 3;
    const z = (a[1] + b[1] + c[1]) / 3;
    const r = Math.max(...[a, b, c].map((p) => Math.max(Math.abs(p[0] - x), Math.abs(p[1] - z))));
    this.pads.push({ x, z, tri: [a, b, c], top, r });
  }

  pad(x, z, y, stepUp, top) {
    for (const p of this.pads) {
      if (p.tri) {
        if (Math.abs(x - p.x) > p.r || Math.abs(z - p.z) > p.r || !inTriangle(x, z, p.tri)) continue;
        if (p.top > top && (y === undefined || p.top <= y + stepUp)) top = p.top;
        continue;
      }
      const rx = x - p.x;
      const rz = z - p.z;
      if (Math.abs(rx) > p.r || Math.abs(rz) > p.r) continue;
      const along = rx * p.ux + rz * p.uz;
      if (p.rad) {
        if (Math.hypot(Math.max(Math.abs(along) - p.hs, 0), rx * p.uz - rz * p.ux) > p.rad) continue;
        if (p.top > top && (y === undefined || p.top <= y + stepUp)) top = p.top;
        continue;
      }
      if (Math.abs(along) > p.hu || Math.abs(rx * p.uz - rz * p.ux) > p.hw) continue;
      const pt = p.top + (p.grade ? p.grade * along : 0);
      if (pt > top && (y === undefined || pt <= y + stepUp)) top = pt;
    }
    return top;
  }
}

function inTriangle(x, z, [a, b, c]) {
  const s = (p, q) => (q[0] - p[0]) * (z - p[1]) - (q[1] - p[1]) * (x - p[0]);
  const d1 = s(a, b);
  const d2 = s(b, c);
  const d3 = s(c, a);
  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
}
