import { AIRPORTS, AIRPORT } from "./layout.js";
import { lerp, smoothstep } from "../noise.js";

// The level ground of the airports (layout.js AIRPORTS), built out into the
// sea where there isn't enough land, as many real ones are.

// Each airport's box: [x0, x1, z0, z1].
export function airportBox(a) {
  const near = a.rz - a.side * 36;
  const far = a.rz + a.side * AIRPORT.depth;
  return [a.x0 - 16, a.x1 + 16, Math.min(near, far), Math.max(near, far)];
}

const boxes = AIRPORTS.map((a) => ({ a, box: airportBox(a) }));

export function airportAt(x, z, margin = 0) {
  return boxes.find(({ box }) => x > box[0] - margin && x < box[1] + margin && z > box[2] - margin && z < box[3] + margin)?.a ?? null;
}

// Where the airport's tarmac is, from the runway's middle: [x0, x1, v0, v1].
export function tarmac(a) {
  const { x0, x1, tx } = a;
  return {
    runway: [x0 - 6, x1 + 6, -22, 22],
    taxi: [x0, x1, 38, 54],
    apron: [Math.max(x0, tx - 125), Math.min(x1 + 8, tx + 110), AIRPORT.apron, 108],
  };
}

// The ground is a little lower under the middle of the tarmac, so the grass
// never shows through it from far away.
function underTarmac(a, x, z) {
  const v = (z - a.rz) * a.side;
  return Object.values(tarmac(a)).some(([x0, x1, v0, v1]) => x > x0 + 3 && x < x1 - 3 && v > v0 + 3 && v < v1 - 3);
}

// The level ground's height inside an airport's box, or null.
export function airportLevel(x, z) {
  for (const { a, box } of boxes) {
    if (x >= box[0] && x <= box[1] && z >= box[2] && z <= box[3]) return a.h - (underTarmac(a, x, z) ? 0.35 : 0);
  }
  return null;
}

export function levelForAirport(h, x, z) {
  for (const { a, box } of boxes) {
    if (x < box[0] - AIRPORT.margin || x > box[1] + AIRPORT.margin || z < box[2] - AIRPORT.margin || z > box[3] + AIRPORT.margin) continue;
    const d = Math.hypot(Math.max(box[0] - x, 0, x - box[1]), Math.max(box[2] - z, 0, z - box[3]));
    if (d === 0) return a.h - (underTarmac(a, x, z) ? 0.35 : 0);
    if (d < AIRPORT.margin) return lerp(a.h, h, smoothstep(0, AIRPORT.margin, d));
  }
  return h;
}
