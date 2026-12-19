import { clamp, lerp, smoothstep } from "../noise.js";

// Where the fields are, worked out just as the ground's shader does (terrain.js
// paints them), so that what stands in them (fields.js) is in the right ones.
// A field is a cell of a jittered grid about 150 m across; a hash of its
// number picks what grows there.

export const FIELD_SIZE = 150;
export const MEADOW = 0.24; // this share of the fields is grass, with animals
// What's in the others: up to each number of the hash.
export const CROPS = { corn: 0.2, wheat: 0.42, rape: 0.57, plough: 0.76, hay: 2 };

const f32 = Math.fround;
const fract = (v) => f32(v - Math.floor(v));
// (As fieldHash in terrain.js, in the same 32-bit sums.)
export function fieldHash(x, y) {
  let a = fract(f32(f32(x) * f32(0.1031)));
  let b = fract(f32(f32(y) * f32(0.103)));
  let c = fract(f32(f32(x) * f32(0.0973)));
  const d = f32(f32(f32(a * f32(b + f32(33.33))) + f32(b * f32(c + f32(33.33)))) + f32(c * f32(a + f32(33.33))));
  a = f32(a + d);
  b = f32(b + d);
  c = f32(c + d);
  return [fract(f32(f32(a + b) * c)), fract(f32(f32(a + c) * b))];
}

// The ground's shader data (terrain.js keeps it on the island), between its points.
function maskAt(island, x, z) {
  const m = island.mask;
  if (!m) return null;
  const fx = (x - island.minX) / m.step;
  const fz = (z - island.minZ) / m.step;
  const i = Math.floor(fx);
  const j = Math.floor(fz);
  if (i < 0 || j < 0 || i >= m.n - 1 || j >= m.n - 1) return null;
  const u = fx - i;
  const v = fz - j;
  const k = j * m.n + i;
  const at = (a) => lerp(lerp(a[k], a[k + 1], u), lerp(a[k + m.n], a[k + m.n + 1], u), v) / 255;
  return { macro: at(m.macro), forest: at(m.forest), farm: at(m.farm) };
}

// The field at (x, z): { farm: how much it is farmland (0..1, steep and high
// ground not counted), id: "i_j", kind, edge: about how many metres to the
// next field, turn: the way its rows run (radians) }, or null off the land.
export function fieldAt(island, x, z) {
  const m = island && maskAt(island, x, z);
  if (!m) return null;
  const px = x / FIELD_SIZE + (m.macro - 0.5) * 0.3;
  const pz = z / FIELD_SIZE + (m.forest - 0.5) * 0.3;
  const bx = Math.floor(px);
  const bz = Math.floor(pz);
  let d1 = 8;
  let d2 = 8;
  let ix = bx;
  let iz = bz;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const h = fieldHash(bx + i, bz + j);
      const ox = i + 0.15 + 0.7 * h[0] - (px - bx);
      const oz = j + 0.15 + 0.7 * h[1] - (pz - bz);
      const d = ox * ox + oz * oz;
      if (d < d1) {
        d2 = d1;
        d1 = d;
        ix = bx + i;
        iz = bz + j;
      } else if (d < d2) d2 = d;
    }
  }
  return { farm: m.farm, macro: m.macro, forest: m.forest, ix, iz, edge: (Math.sqrt(d2) - Math.sqrt(d1)) * FIELD_SIZE * 0.5 };
}

// What grows in field (ix, iz), and the way its rows run.
export function cropOf(ix, iz) {
  const pick = fieldHash(ix + 17, iz + 17);
  const kind = fieldHash(ix + 3, iz + 3)[0] < MEADOW ? "meadow" : Object.keys(CROPS).find((k) => pick[1] <= CROPS[k]);
  return { kind, turn: pick[0] * 6.283 };
}

// Level enough, and low enough, to be farmed (as the shader fades it out).
export function farmable(world, x, z, f) {
  const slope = 1 - world.getNormal(x, z, 3)[1];
  const h = world.getHeight(x, z) + (f.macro - 0.5) * 12;
  return f.farm * (1 - smoothstep(0.05, 0.12, slope)) * (1 - smoothstep(28, 38, h)) * clamp(world.getHeight(x, z) - 3, 0, 1);
}
