// Flat (top-down) collision shapes for things the car can hit: tree trunks,
// lamp posts and rocks are circles; building walls and guard rails are line
// segments. Stored in a coarse grid so each query only checks nearby shapes.
const CELL = 16;

export class Colliders {
  constructor() {
    this.cells = new Map();
  }

  _key(gx, gz) {
    return gx * 73856093 ^ gz * 19349663;
  }

  _insert(minX, minZ, maxX, maxZ, shape) {
    const gx0 = Math.floor(minX / CELL);
    const gx1 = Math.floor(maxX / CELL);
    const gz0 = Math.floor(minZ / CELL);
    const gz1 = Math.floor(maxZ / CELL);
    for (let gz = gz0; gz <= gz1; gz++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        const k = this._key(gx, gz);
        let list = this.cells.get(k);
        if (!list) this.cells.set(k, (list = []));
        list.push(shape);
      }
    }
  }

  // (With y0 and y1, a shape only stands between those heights: a wall along
  // a bridge doesn't stop anything on the road underneath it. Ask with a
  // height, below, to have those left out; ask without, and everything counts.)
  addCircle(x, z, r, y0, y1) {
    this._insert(x - r, z - r, x + r, z + r, { type: 0, x, z, r, y0, y1 });
  }

  addSegment(ax, az, bx, bz, y0, y1) {
    this._insert(Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz), { type: 1, ax, az, bx, bz, y0, y1 });
  }

  // Box given by centre, half sizes and yaw (radians).
  addBox(cx, cz, hx, hz, yaw = 0) {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const corner = (lx, lz) => [cx + lx * c + lz * s, cz - lx * s + lz * c];
    const p = [corner(-hx, -hz), corner(hx, -hz), corner(hx, hz), corner(-hx, hz)];
    for (let i = 0; i < 4; i++) {
      const a = p[i];
      const b = p[(i + 1) % 4];
      this.addSegment(a[0], a[1], b[0], b[1]);
    }
  }

  // How far along a ray from (x, z), in the direction (dx, dz) (of length
  // 1), the first thing is, up to `maxD` (maxD if nothing). For the parking
  // sensors (parking.js).
  rayDistance(x, z, dx, dz, maxD, y) {
    let best = maxD;
    const ex = x + dx * maxD;
    const ez = z + dz * maxD;
    const gx0 = Math.floor(Math.min(x, ex) / CELL);
    const gx1 = Math.floor(Math.max(x, ex) / CELL);
    const gz0 = Math.floor(Math.min(z, ez) / CELL);
    const gz1 = Math.floor(Math.max(z, ez) / CELL);
    for (let gz = gz0; gz <= gz1; gz++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        const list = this.cells.get(this._key(gx, gz));
        if (!list) continue;
        for (const s of list) {
          if (y !== undefined && s.y0 !== undefined && (y < s.y0 || y > s.y1)) continue;
          const t = s.type === 0 ? rayCircle(x, z, dx, dz, s.x, s.z, s.r) : raySegment(x, z, dx, dz, s.ax, s.az, s.bx, s.bz);
          if (t < best) best = t;
        }
      }
    }
    return best;
  }

  // Pushes a circle (x, z, r) out of everything it overlaps (at height y,
  // if given). Returns { x, z, nx, nz, depth } for the deepest contact, or null.
  resolveCircle(x, z, r, y) {
    const seen = new Set();
    let hit = null;
    const gx0 = Math.floor((x - r) / CELL);
    const gx1 = Math.floor((x + r) / CELL);
    const gz0 = Math.floor((z - r) / CELL);
    const gz1 = Math.floor((z + r) / CELL);
    for (let gz = gz0; gz <= gz1; gz++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        const list = this.cells.get(this._key(gx, gz));
        if (!list) continue;
        for (const s of list) {
          if (seen.has(s)) continue;
          seen.add(s);
          if (y !== undefined && s.y0 !== undefined && (y < s.y0 || y > s.y1)) continue;
          let px;
          let pz;
          let rr = r;
          if (s.type === 0) {
            px = s.x;
            pz = s.z;
            rr = r + s.r;
          } else {
            const abx = s.bx - s.ax;
            const abz = s.bz - s.az;
            const len2 = abx * abx + abz * abz || 1e-6;
            let t = ((x - s.ax) * abx + (z - s.az) * abz) / len2;
            t = t < 0 ? 0 : t > 1 ? 1 : t;
            px = s.ax + abx * t;
            pz = s.az + abz * t;
          }
          const dx = x - px;
          const dz = z - pz;
          const d = Math.hypot(dx, dz);
          if (d < rr && d > 1e-5) {
            const depth = rr - d;
            const nx = dx / d;
            const nz = dz / d;
            x += nx * depth;
            z += nz * depth;
            if (!hit || depth > hit.depth) hit = { nx, nz, depth };
          }
        }
      }
    }
    return hit ? { x, z, ...hit } : null;
  }
}

// Where a ray (from x, z along unit dx, dz) first meets a circle: the
// distance, 0 if it starts inside, Infinity if it misses.
export function rayCircle(x, z, dx, dz, cx, cz, r) {
  const ox = x - cx;
  const oz = z - cz;
  const c = ox * ox + oz * oz - r * r;
  if (c <= 0) return 0;
  const b = ox * dx + oz * dz;
  if (b > 0) return Infinity;
  const disc = b * b - c;
  return disc < 0 ? Infinity : -b - Math.sqrt(disc);
}

// ...and a line segment from (ax, az) to (bx, bz).
function raySegment(x, z, dx, dz, ax, az, bx, bz) {
  const sx = bx - ax;
  const sz = bz - az;
  const den = dx * sz - dz * sx;
  if (Math.abs(den) < 1e-9) return Infinity;
  const qx = ax - x;
  const qz = az - z;
  const t = (qx * sz - qz * sx) / den;
  const u = (qx * dz - qz * dx) / den;
  return t >= 0 && u >= 0 && u <= 1 ? t : Infinity;
}
