import { VOLCANOES, VOLCANO } from "./layout.js";
import { clamp, createNoise2D, lerp, smoothstep } from "../noise.js";

// The volcanoes' shape in the land (layout.js VOLCANOES): a steep cone with
// gullies down its sides and a crater in the top, on level ground that carries
// the road round it.

const { cone, rim, height, crater, level, margin } = VOLCANO;
const noise = createNoise2D(4177);

// How high the cone stands above its level ground, r metres from its middle.
function coneAt(x, z, r) {
  if (r < rim) return height - crater * smoothstep(rim, rim * 0.5, r);
  // Gullies and ridges running down, deeper lower down.
  const a = Math.atan2(z, x);
  const ridge = noise(Math.cos(a) * 2.6 + 9, Math.sin(a) * 2.6) * 0.09 + noise(Math.cos(a) * 7, Math.sin(a) * 7 + 4) * 0.05;
  const k = clamp((r * (1 + ridge * smoothstep(rim, rim + 50, r)) - rim) / (cone - rim), 0, 1);
  return height * Math.pow(1 - k, 1.55);
}

// The height on a volcano or its level ground, or null further out.
export function volcanoLevel(x, z) {
  for (const v of VOLCANOES) {
    const dx = x - v.x;
    const dz = z - v.z;
    if (Math.abs(dx) > level || Math.abs(dz) > level) continue;
    const r = Math.hypot(dx, dz);
    if (r <= level) return v.h + coneAt(dx, dz, r);
  }
  return null;
}

export function levelForVolcano(h, x, z) {
  for (const v of VOLCANOES) {
    const dx = x - v.x;
    const dz = z - v.z;
    if (Math.abs(dx) > level + margin || Math.abs(dz) > level + margin) continue;
    const r = Math.hypot(dx, dz);
    if (r > level + margin) continue;
    return lerp(v.h + coneAt(dx, dz, r), h, smoothstep(level, level + margin, r));
  }
  return h;
}
