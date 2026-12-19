import { MOTORWAY, ROAD_HALF_WIDTH, ROAD_LANE, ROAD_LANES } from "./layout.js";
import { smoothstep } from "../noise.js";

// Measurements of the roads' lanes and widths, shared by the network, the
// ground, the drawing and the traffic.
//
// A road is an ordinary one (layout.js ROAD_LANES each way), or has its own
// half width and lanes (`hw`, `lanes`, `laneW` on it: the race track, a
// roundabout's ring, a slip road), or is a motorway (`hws`: half widths all
// along it, narrowing to an ordinary road's at the ends that join one). A dual
// carriageway (`dual`) is as wide as an ordinary road, but grass takes the
// place of the lane nearest the middle on each side.

// Half a motorway's full width: central reserve, lanes, hard shoulder.
export const MOTORWAY_HW = MOTORWAY.median + MOTORWAY.lanes * MOTORWAY.lane + MOTORWAY.shoulder;

// Half widths along a motorway (one per sample): full, narrowing to an
// ordinary road's over the last `taper` metres before an end that joins one.
export function motorwayWidths(count, step, joinsStart, joinsEnd) {
  const out = new Array(count);
  for (let i = 0; i < count; i++) {
    const a = joinsStart ? smoothstep(20, MOTORWAY.taper, i * step) : 1;
    const b = joinsEnd ? smoothstep(20, MOTORWAY.taper, (count - 1 - i) * step) : 1;
    out[i] = ROAD_HALF_WIDTH + (MOTORWAY_HW - ROAD_HALF_WIDTH) * Math.min(a, b);
  }
  return out;
}

// How far (0 to 1) a road has opened out to full motorway width at sample i
// (0 everywhere on an ordinary road).
export function widthShare(road, i) {
  if (!road.hws) return 0;
  const k = Math.max(0, Math.min(road.count - 1, Math.round(i)));
  return (road.hws[k] - ROAD_HALF_WIDTH) / (MOTORWAY_HW - ROAD_HALF_WIDTH);
}

// Along a dual carriageway (one per sample): how far its grass has opened out,
// 0 at its ends to 1, and half the grass's full width.
export const MEDIAN = 3.7;
export const dualShares = (count, step) => Array.from({ length: count }, (_, i) => smoothstep(26, 80, Math.min(i, count - 1 - i) * step));

// How many lanes each way.
export const lanesOf = (road) => (road.hws ? MOTORWAY.lanes : road.dual ? ROAD_LANES - 1 : (road.lanes ?? ROAD_LANES));

// The lane self-driving (and anything put on the road) keeps to: the middle
// one; on a road of two, the one by the edge.
export const midLane = (road) => Math.floor((lanesOf(road) - 1) / 2);

// The middle of lane k (0 by the edge, the slow lane; the last one nearest
// the middle of the road, the fast lane), out from the middle of the road at
// sample i. Where a motorway narrows, its lanes run together into an
// ordinary road's. (A slip road is all one lane, down its middle.)
export function laneOffset(road, i, k = midLane(road)) {
  if (road.slip) return 0;
  // (Round a roundabout, both lanes go the same way: one outside its middle line, one inside.)
  if (road.ring) return k ? -road.laneW : road.laneW;
  if (!road.hws) {
    const n = road.lanes ?? ROAD_LANES; // (a dual carriageway's two are an ordinary road's outer two)
    return (n - Math.min(k, n - 1) - 0.5) * (road.laneW ?? ROAD_LANE);
  }
  const full = MOTORWAY.median + (MOTORWAY.lanes - k - 0.5) * MOTORWAY.lane;
  const share = widthShare(road, i);
  if (share >= 1) return full;
  const into = Math.round((k * (ROAD_LANES - 1)) / (MOTORWAY.lanes - 1));
  const narrow = (ROAD_LANES - into - 0.5) * ROAD_LANE;
  return narrow + (full - narrow) * share;
}

// Half the width of any road at sample i.
export const halfWidthAt = (road, i) => road.hws?.[Math.max(0, Math.min(road.count - 1, Math.round(i)))] ?? road.hw ?? ROAD_HALF_WIDTH;
