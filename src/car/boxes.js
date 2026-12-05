// Cars as flat boxes seen from above, for car-to-car bumps. A row of circles
// left gaps at the corners and dents along the sides (you could sink 25 cm
// into a car's side and slide along it in bumps); boxes meet flush.
//
// A box: { x, z, fx, fz, hl, hw }: its middle, its forward direction (a unit
// vector), half its length along that and half its width across it.

export function carBox(x, z, heading, hl, hw, offset = 0) {
  const fx = Math.sin(heading);
  const fz = Math.cos(heading);
  return { x: x + fx * offset, z: z + fz * offset, fx, fz, hl, hw };
}

function corners(b) {
  // right = (fz, -fx)
  const ax = b.fx * b.hl;
  const az = b.fz * b.hl;
  const bx = b.fz * b.hw;
  const bz = -b.fx * b.hw;
  return [
    [b.x + ax + bx, b.z + az + bz],
    [b.x + ax - bx, b.z + az - bz],
    [b.x - ax - bx, b.z - az - bz],
    [b.x - ax + bx, b.z - az + bz],
  ];
}

// How far box A must move to stop overlapping box B, the way it must go
// (nx, nz, from B towards A) and where they touch (cx, cz); or null.
export function boxOverlap(A, B) {
  const dx = A.x - B.x;
  const dz = A.z - B.z;
  const axes = [
    [A.fx, A.fz, true],
    [A.fz, -A.fx, true],
    [B.fx, B.fz, false],
    [B.fz, -B.fx, false],
  ];
  let best = null;
  for (const [ax, az, ofA] of axes) {
    const extA = A.hl * Math.abs(A.fx * ax + A.fz * az) + A.hw * Math.abs(A.fz * ax - A.fx * az);
    const extB = B.hl * Math.abs(B.fx * ax + B.fz * az) + B.hw * Math.abs(B.fz * ax - B.fx * az);
    const d = dx * ax + dz * az;
    const depth = extA + extB - Math.abs(d);
    if (depth <= 0) return null;
    if (!best || depth < best.depth) {
      const s = d < 0 ? -1 : 1;
      best = { nx: ax * s, nz: az * s, depth, ofA };
    }
  }
  // Where they touch: the corner pushed in furthest. On one of B's faces,
  // A's deepest corner; on one of A's faces, B's.
  const pts = corners(best.ofA ? B : A);
  let pick = pts[0];
  let k = Infinity;
  for (const p of pts) {
    const v = (p[0] * best.nx + p[1] * best.nz) * (best.ofA ? -1 : 1);
    if (v < k) {
      k = v;
      pick = p;
    }
  }
  return { nx: best.nx, nz: best.nz, depth: best.depth, cx: pick[0], cz: pick[1] };
}
