import { MOTORWAY, ROAD_HALF_WIDTH, LANE_OFFSET } from "./layout.js";
import { smoothstep } from "../noise.js";

// Measurements of a motorway (layout.js MOTORWAY), shared by the network,
// the ground, the drawing and the traffic.

// Half its full width: central reserve, three lanes, hard shoulder.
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

// The middle of lane k (0 by the hard shoulder, the slow lane; 2 by the
// central reserve, the fast lane), out from the middle of the road at sample
// i. Where it narrows, every lane eases to an ordinary road's one lane.
export function laneOffset(road, i, k = 0) {
  const share = widthShare(road, i);
  if (share <= 0) return LANE_OFFSET;
  const full = MOTORWAY.median + (MOTORWAY.lanes - k - 0.5) * MOTORWAY.lane;
  return LANE_OFFSET + (full - LANE_OFFSET) * share;
}

// Half the width of any road at sample i.
export const halfWidthAt = (road, i) => road.hws?.[Math.max(0, Math.min(road.count - 1, Math.round(i)))] ?? ROAD_HALF_WIDTH;
