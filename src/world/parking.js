import { mulberry32 } from "../noise.js";
import { TOWNS } from "./layout.js";

// Where cars may park along the towns' main streets. Each side of a main
// street is cut into 22 m slots, from 14 m in from each end; cars park in a
// slot (traffic.js). In Britain, as on real British streets, the kerb has
// double yellow lines (no parking) wherever it isn't a parking slot: near
// every junction, and along about a third of the rest, picked at random once
// and the same every time (road.js paints them).

export const SLOT = 22;
const FIRST = 14; // the first slot's middle, from the street's end
const NEAR_JUNCTION = 28; // no parking within this of a junction (or crossroads)
const YELLOW_SHARE = 0.35; // of the slots away from junctions, this many are double yellow

let cache = null;

// { [town name]: Set of "k,side" keys of the slots cars may park in }.
// `side` is which side of the street: 1 north of its line, -1 south.
function parkable(network) {
  if (cache) return cache;
  cache = {};
  const rand = mulberry32(4471);
  for (const t of TOWNS) {
    const s = t.street;
    const ok = new Set();
    for (let k = 0, x = s.x0 + FIRST; x < s.x1 - FIRST; k++, x += SLOT) {
      for (const side of [-1, 1]) {
        const yellow = t.island === "britain" && rand() < YELLOW_SHARE;
        if (yellow || network.isNearMeeting(x, s.z + side * 4, NEAR_JUNCTION)) continue;
        ok.add(`${k},${side}`);
      }
    }
    cache[t.name] = ok;
  }
  return cache;
}

// Every slot cars may park in: { town, x (its middle), side, k }.
export function parkingSlots(network) {
  const all = parkable(network);
  const out = [];
  for (const t of TOWNS) {
    const s = t.street;
    for (let k = 0, x = s.x0 + FIRST; x < s.x1 - FIRST; k++, x += SLOT) {
      for (const side of [-1, 1]) if (all[t.name].has(`${k},${side}`)) out.push({ town: t, x, side, k });
    }
  }
  return out;
}

// Is the kerb at (x, z) (a point by the edge of a town's main street) part of
// a parking slot? Points off a main street never are.
export function isParkingKerb(network, x, z) {
  for (const t of TOWNS) {
    const s = t.street;
    if (x < s.x0 || x > s.x1 || Math.abs(z - s.z) > 20) continue;
    const k = Math.round((x - (s.x0 + FIRST)) / SLOT);
    const mid = s.x0 + FIRST + k * SLOT;
    if (k < 0 || mid >= s.x1 - FIRST || Math.abs(x - mid) > SLOT / 2) return false;
    return parkable(network)[t.name].has(`${k},${z > s.z ? 1 : -1}`);
  }
  return false;
}
