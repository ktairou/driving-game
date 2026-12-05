// Where everything is at time t (seconds into the 30 s loop). Engine-free, so
// every preview moves the car, the camera and the traffic identically.
import { LANE, MAIN, SIDE, TRAFFIC_KINDS } from "./scene-data.js";

export const LOOP = 30; // seconds

// Your route: up the high street in the left lane, right at the junction,
// along the side road. Pose: { x, z, yaw } (yaw 0 = north, PI/2 = east).
const X0 = MAIN.x - LANE / 2;
const Z_START = -200;
const R = 8; // the turn's radius
const ZA = SIDE.z + LANE / 2 - R; // where the turn starts
const L1 = ZA - Z_START;
const L2 = (Math.PI / 2) * R;
const L3 = SIDE.x1 - 10 - (X0 + R);
export const ROUTE_LENGTH = L1 + L2 + L3;
export const SPEED = ROUTE_LENGTH / LOOP; // about 60 km/h

export function poseAt(s) {
  if (s < L1) return { x: X0, z: Z_START + s, yaw: 0 };
  if (s < L1 + L2) {
    const f = (s - L1) / R;
    return { x: X0 + R - R * Math.cos(f), z: ZA + R * Math.sin(f), yaw: f };
  }
  return { x: X0 + R + (s - L1 - L2), z: ZA + R, yaw: Math.PI / 2 };
}

// The camera: behind and above you, looking just ahead. Taken from points on
// your own route, so it swings smoothly round the corner with no lag to tune.
export function cameraAt(t) {
  const s = SPEED * t;
  const back = poseAt(s - 7.5);
  const ahead = poseAt(s + 4);
  return { pos: [back.x, 2.7, back.z], target: [ahead.x, 1.0, ahead.z] };
}

// ---------------- Traffic ----------------
// Moving cars keep to the high street at your speed (so they never meet you):
// northbound (the lane you start in) and southbound. The rest are parked
// along the side road's south kerb. Spots that would put a car on top of
// yours (in your lane, or crossing your turn) are left empty.
const SPAN = MAIN.z1 - MAIN.z0;
const NB_X = MAIN.x - LANE / 2;
const SB_X = MAIN.x + LANE / 2;
const PARK_Z = SIDE.z - LANE + 1.1;
const wrap = (v) => ((v % SPAN) + SPAN) % SPAN;

const nbZ = (off, t) => MAIN.z0 + wrap(off + SPEED * t);
const sbZ = (off, t) => MAIN.z1 - wrap(off + SPEED * t);
const TURN_T0 = (L1 - 6) / SPEED;
const TURN_T1 = (L1 + L2 + 6) / SPEED;

function clearOfYou(lane, off) {
  if (lane === "nb") {
    // You start at z = Z_START in this lane: keep 14 m either side of you.
    const d = Math.abs(wrap(off - (Z_START - MAIN.z0) + SPAN / 2) - SPAN / 2);
    return d > 14;
  }
  // Southbound: nobody at the junction while you turn across it.
  for (let t = TURN_T0; t <= TURN_T1; t += 0.1) if (Math.abs(sbZ(off, t) - SIDE.z) < 13) return false;
  return true;
}

// The cars for a traffic level: [{ kind, lane: "nb"|"sb"|"park", off | x }]
export function trafficLayout(count) {
  const moving = Math.round(count * 0.85);
  const perLane = Math.ceil(moving / 2);
  const cars = [];
  for (const lane of ["nb", "sb"]) {
    const gap = SPAN / perLane;
    for (let i = 0; i < perLane && cars.length < moving; i++) {
      const off = (i + (lane === "sb" ? 0.5 : 0)) * gap;
      if (clearOfYou(lane, off)) cars.push({ lane, off });
    }
  }
  for (let x = SIDE.x0 + 16; cars.length < count && x < SIDE.x1 - 4; x += 6.2) cars.push({ lane: "park", x });
  return cars.map((c, i) => ({ ...c, kind: TRAFFIC_KINDS[i % TRAFFIC_KINDS.length] }));
}

export function trafficPose(car, t) {
  if (car.lane === "nb") return { x: NB_X, z: nbZ(car.off, t), yaw: 0 };
  if (car.lane === "sb") return { x: SB_X, z: sbZ(car.off, t), yaw: Math.PI };
  return { x: car.x, z: PARK_Z, yaw: -Math.PI / 2 };
}
