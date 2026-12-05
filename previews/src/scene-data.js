// The one test scene every preview draws (docs/preview-plan.md). Engine-free:
// plain numbers only, so a three.js or PlayCanvas preview can read the same
// file and draw exactly the same things.
//
// Axes: x east, y up, z north (Babylon's left-handed frame; a right-handed
// engine flips z). Britain drives on the left, so a car going north keeps to
// x < 0.

export const LANE = 3.5; // lane width
export const ROAD_HALF = LANE; // two lanes
export const PAVE = 3; // pavement width each side
export const KERB = 0.15; // pavement height

// The high street, north-south, and a side road east at the junction.
export const MAIN = { x: 0, z0: -230, z1: 230 };
export const SIDE = { z: 100, x0: ROAD_HALF, x1: 210 };

// A tiny repeatable random, so every engine places the same things.
export function rand(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Buildings: { x, z, w (along x), d (along z), h, kind, rot }
// kind: "brick" | "plaster" | "sandstone". Both sides of the high street
// and along the side road, set back behind the pavement.
export const BUILDINGS = (() => {
  const r = rand(11);
  const out = [];
  const kinds = ["brick", "plaster", "sandstone"];
  const back = ROAD_HALF + PAVE + 0.5;
  // West side of the high street.
  for (let z = -200; z < 200; ) {
    const d = 18 + r() * 10;
    const w = 12 + r() * 6;
    out.push({ x: -(back + w / 2), z: z + d / 2, w, d, h: 8 + r() * 14, kind: kinds[out.length % 3] });
    z += d + 2 + r() * 4;
  }
  // East side, south of the junction (north of it is a park).
  for (let z = -200; z < SIDE.z - ROAD_HALF - PAVE - 18; ) {
    const d = 18 + r() * 10;
    const w = 12 + r() * 6;
    out.push({ x: back + w / 2, z: z + d / 2, w, d, h: 8 + r() * 14, kind: kinds[out.length % 3] });
    z += d + 2 + r() * 4;
  }
  // South side of the side road.
  for (let x = 40; x < 200; ) {
    const w = 18 + r() * 10;
    const d = 12 + r() * 6;
    out.push({ x: x + w / 2, z: SIDE.z - (back + d / 2), w, d, h: 7 + r() * 10, kind: kinds[out.length % 3] });
    x += w + 3 + r() * 4;
  }
  return out;
})();

// Trees: { x, z, s (scale), kind: "broad" | "fir" }. In the park north-east
// of the junction, and along the pavements.
export const TREES = (() => {
  const r = rand(23);
  const out = [];
  // Street trees on the east pavement north of the junction, and the side road's north pavement.
  for (let z = SIDE.z + 14; z < 225; z += 14) out.push({ x: ROAD_HALF + PAVE - 0.9, z, s: 0.8 + r() * 0.3, kind: "broad" });
  for (let x = 20; x < 205; x += 16) out.push({ x, z: SIDE.z + ROAD_HALF + PAVE - 0.9, s: 0.8 + r() * 0.3, kind: "broad" });
  // The park.
  while (out.length < 60) {
    const x = ROAD_HALF + PAVE + 6 + r() * 120;
    const z = SIDE.z + ROAD_HALF + PAVE + 6 + r() * 115;
    if (out.some((t) => Math.hypot(t.x - x, t.z - z) < 6)) continue;
    out.push({ x, z, s: 0.75 + r() * 0.5, kind: r() < 0.3 ? "fir" : "broad" });
  }
  return out;
})();

// Street lamps: { x, z, face } (face: +1 the arm points east, -1 west).
export const LAMPS = (() => {
  const out = [];
  for (let z = -210; z < 225; z += 30) {
    out.push({ x: -(ROAD_HALF + 0.5), z, face: 1 });
    if (z < SIDE.z - 10 || z > SIDE.z + 10) out.push({ x: ROAD_HALF + 0.5, z: z + 15, face: -1 });
  }
  return out;
})();

// The traffic's four kinds (the garage's light "_lod" copies) and the car you
// follow (full detail; the low-poly and cartoon previews use its light copy).
export const TRAFFIC_KINDS = ["bmw-m3-e92", "tesla-model-3", "mini-cooper-s", "land-rover-defender"];
export const PLAYER_CAR = "vw-golf-gti";
export const TRAFFIC_LEVELS = [20, 60, 120];
