import { lerp } from "../noise.js";
import { RIVERS } from "./layout.js";
import { buildCurve } from "./network.js";

// The rivers (layout.js RIVERS): a channel cut into the land down to the sea's
// level, so the sea's own water fills it and any road across it becomes a
// bridge (network.js; drawn by riverBridges.js).

const BED = -6; // the river bed
const EDGE = -1.2; // the ground at the water's edge (a step under the water)
const CELL = 100; // the lookup grid's squares
const REACH = 130; // banks reach no further than this from the water's edge

// The middle line of every river, and which of its points are near each square.
let cells = null;
let lines = null;
function build() {
  lines = RIVERS.map((r) => ({ ...r, line: buildCurve(r.points, 8, false) }));
  cells = new Map();
  for (const r of lines) {
    const n = r.line.length;
    r.line.forEach(([x, z], i) => {
      // (A river starts narrow, at its spring: its last point.)
      const hw = r.hw * lerp(0.45, 1, Math.min(1, (n - 1 - i) / 40));
      const R = REACH + hw;
      for (let cx = Math.floor((x - R) / CELL); cx <= Math.floor((x + R) / CELL); cx++) {
        for (let cz = Math.floor((z - R) / CELL); cz <= Math.floor((z + R) / CELL); cz++) {
          const k = `${cx},${cz}`;
          if (!cells.has(k)) cells.set(k, []);
          cells.get(k).push([x, z, hw]);
        }
      }
    });
  }
}

// Metres from the nearest river's edge (less than 0: in the river), or Infinity.
export function riverDistance(x, z) {
  if (!cells) build();
  const list = cells.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`);
  if (!list) return Infinity;
  let best = Infinity;
  for (const [px, pz, hw] of list) {
    const d = Math.hypot(x - px, z - pz) - hw;
    if (d < best) best = d;
  }
  return best;
}

// The ground's height with the rivers cut into it: banks that start gently
// and get steeper, down to a flat bed.
export function carveRiver(h, x, z) {
  const d = riverDistance(x, z);
  if (d > REACH) return h;
  const bank = d < 0 ? Math.max(BED, EDGE + d * 0.4) : EDGE + d * 0.42 + d * d * 0.014;
  if (bank >= h + 4) return h;
  // (Rounded where the bank meets the land.)
  const t = Math.min(1, Math.max(0, (h - bank + 4) / 8));
  return Math.min(h, lerp(h, bank, t) - 4 * t * (1 - t) * 0.5);
}

// Where a road crosses a river: [{ i0, i1, kind, paint }] (sample numbers),
// with the kind of bridge its river has for that road.
export function riverSpans(id, points) {
  if (!lines) build();
  const spans = [];
  points.forEach(([x, z], i) => {
    if (riverDistance(x, z) > 5) return;
    const last = spans[spans.length - 1];
    if (last && i - last.i1 < 4) last.i1 = i;
    else spans.push({ i0: i, i1: i });
  });
  let k = 0;
  const kinds = RIVERS.flatMap((r) => r.bridges[id] ?? []);
  for (const s of spans) Object.assign(s, kinds[k++] ?? { kind: "stone" });
  return spans;
}
