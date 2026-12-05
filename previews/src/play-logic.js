// The playable previews' game rules, engine-free (docs/preview-plan.md):
// driving, getting out, walking (bumping into walls, climbing stairs),
// doors, lights, the TV, and the fixed 40 s tour the "Run test" button plays.
// The engines only draw what this says. Same frame as play-world.js.
import { START, PARK, F0, F1 } from "./play-world.js";

export const TOUR = 40; // seconds

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, f) => a + (b - a) * f;
const ease = (f) => f * f * (3 - 2 * f);
const angLerp = (a, b, f) => a + (((((b - a) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) * f;
const fwd = (yaw) => [Math.sin(yaw), Math.cos(yaw)];
const right = (yaw) => [Math.cos(yaw), -Math.sin(yaw)];

const EYE = 1.62; // eye height on foot
const WALK_R = 0.28; // your width on foot (radius)
const WALK_SPEED = 2.6; // m/s with the stick pushed all the way
const WHEELBASE = 2.6;
const CAR_TOP = 22; // m/s (about 50 mph)

// ---------------- The tour ----------------
// The car: up the left lane, left into the drive, stop. Then on foot: into
// the house, lights and TV on, up the stairs, into the bedroom and study.
const R = 8; // the turn into the drive
const X0 = START.x;
const ZA = PARK.z - R;
const L1 = ZA - START.z;
const L2 = (Math.PI / 2) * R;
const L3 = X0 - R - PARK.x;
const DRIVE_LEN = L1 + L2 + L3;
const DRIVE_T = 11;
const OUT_T = 11.6; // you get out
const BLEND = 0.8; // the camera's move from behind the car to your eyes
function carPathAt(s) {
  if (s < L1) return { x: X0, z: START.z + s, yaw: 0 };
  if (s < L1 + L2) {
    const f = (s - L1) / R;
    return { x: X0 - R + R * Math.cos(f), z: ZA + R * Math.sin(f), yaw: -f };
  }
  return { x: X0 - R - (s - L1 - L2), z: ZA + R, yaw: -Math.PI / 2 };
}
const driveS = (t) => {
  const u = clamp(t / DRIVE_T, 0, 1);
  return DRIVE_LEN * u * (2 - u); // easing to a stop
};
// On foot: [time, x, z, yaw, pitch, upstairs].
const WALK = [
  [OUT_T + BLEND, PARK.x, PARK.z + 1.65, 0, -0.05, 0],
  [14.4, -31.0, -27.4, 0, 0, 0],
  [15.0, -31.0, -27.4, 0, 0, 0],
  [16.6, -31.6, -24.4, -0.6, 0, 0],
  [17.3, -32.0, -24.0, -1.3, 0, 0],
  [18.3, -33.0, -23.0, -Math.PI / 2, -0.06, 0],
  [20.0, -33.0, -23.0, -1.15, -0.06, 0],
  [21.0, -30.6, -21.6, 0.5, 0, 0],
  [22.4, -28.85, -18.7, -Math.PI / 2, 0.1, 0],
  [26.0, -35.9, -18.7, -Math.PI / 2, 0.12, 1],
  [27.0, -36.4, -19.9, Math.PI * 0.8, 0, 1],
  [28.4, -33.0, -20.25, Math.PI, 0, 1],
  [29.2, -33.0, -20.25, Math.PI, 0, 1],
  [30.6, -33.0, -23.0, -2.3, -0.05, 1],
  [31.8, -33.0, -23.0, -Math.PI / 2, -0.1, 1],
  [32.8, -33.0, -23.0, Math.PI, 0, 1],
  [33.8, -33.0, -20.4, -0.6, 0, 1],
  // (round the stairwell by the landing, not over it)
  [34.7, -35.9, -20.0, -1.6, 0, 1],
  [35.5, -36.1, -17.4, -0.2, 0, 1],
  [36.2, -34.5, -16.6, 0.2, 0, 1],
  [37.3, -34.5, -13.6, 0, -0.05, 1],
  [38.5, -34.5, -13.6, Math.PI / 2, 0, 1],
  [TOUR, -34.5, -13.6, -0.4, 0.05, 1],
];
// When things switch in the tour.
const TOUR_DOORS = { front: 14.4, bedroom: 28.6 };
const TOUR_LIGHTS = { living: 17.0, kitchen: 21.0, bedroom: 29.2 };
const TOUR_TV = 18.0;

export function createGame(W) {
  // ----- Standing on things -----
  const rampAt = (x, z) => {
    for (const r of W.ramps) {
      const lo = Math.min(r.xa, r.xb);
      const hi = Math.max(r.xa, r.xb);
      if (x >= lo && x <= hi && z >= r.z0 && z <= r.z1) return lerp(r.ya, r.yb, (x - r.xa) / (r.xb - r.xa));
    }
    return null;
  };
  // The highest floor under (x, z) you can step onto from height y.
  const floorAt = (x, z, y) => {
    let best = 0;
    for (const f of W.floors) if (f.y > best && f.y <= y + 0.45 && x >= f.x0 && x <= f.x1 && z >= f.z0 && z <= f.z1) best = f.y;
    const r = rampAt(x, z);
    if (r != null && r > best && r <= y + 0.45) best = r;
    return best;
  };

  // ----- State -----
  const S = {
    mode: "drive",
    car: { x: START.x, y: 0, z: START.z, yaw: START.yaw, speed: 0, steer: 0 },
    walker: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 },
    door: Object.fromEntries(W.doors.map((d) => [d.id, 0])), // 0 shut .. 1 open
    doorWant: Object.fromEntries(W.doors.map((d) => [d.id, 0])),
    light: Object.fromEntries(W.lights.map((l) => [l.id, false])),
    tv: false,
    clock: 0, // seconds, for the traffic and the TV picture
    cam: { pos: [START.x, 2.6, START.z - 7], target: [START.x, 1, START.z + 3] },
  };
  let blend = null; // { from: cam, t, dur }
  const doorYaw = (d) => d.closed + d.open * ease(S.door[d.id]);
  const doorEnd = (d) => {
    const [dx, dz] = right(doorYaw(d));
    return [d.hinge[0] + dx * d.w, d.hinge[2] + dz * d.w];
  };

  // ----- Bumping into things -----
  // Push a circle (x, z, r) between heights y0 and y1 out of everything solid.
  const pushOut = (p, r, y0, y1, carToo) => {
    let hit = false;
    for (let it = 0; it < 3; it++) {
      for (const c of W.colliders) {
        if (c.y1 <= y0 || c.y0 >= y1) continue;
        if (p.x < c.x0 - r || p.x > c.x1 + r || p.z < c.z0 - r || p.z > c.z1 + r) continue;
        const cx = clamp(p.x, c.x0, c.x1);
        const cz = clamp(p.z, c.z0, c.z1);
        const dx = p.x - cx;
        const dz = p.z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        hit = true;
        if (d2 > 1e-10) {
          const d = Math.sqrt(d2);
          p.x = cx + (dx / d) * r;
          p.z = cz + (dz / d) * r;
        } else {
          // (centre inside the box: out through the nearest side)
          const e = [p.x - c.x0, c.x1 - p.x, p.z - c.z0, c.z1 - p.z];
          const k = e.indexOf(Math.min(...e));
          if (k === 0) p.x = c.x0 - r;
          else if (k === 1) p.x = c.x1 + r;
          else if (k === 2) p.z = c.z0 - r;
          else p.z = c.z1 + r;
        }
      }
      // Doors: a thin slab from the hinge.
      for (const d of W.doors) {
        if (d.hinge[1] + d.h <= y0 || d.hinge[1] >= y1) continue;
        const [ex, ez] = doorEnd(d);
        if (segPush(p, d.hinge[0], d.hinge[2], ex, ez, r + 0.04)) hit = true;
      }
      // The parked car, when you're on foot: three circles along it.
      if (carToo && y0 < S.car.y + 1.4) {
        const [fx, fz] = fwd(S.car.yaw);
        for (const k of [-1.35, 0, 1.35]) if (circPush(p, S.car.x + fx * k, S.car.z + fz * k, r + 0.95)) hit = true;
      }
    }
    return hit;
  };
  const segPush = (p, ax, az, bx, bz, r) => {
    const vx = bx - ax;
    const vz = bz - az;
    const f = clamp(((p.x - ax) * vx + (p.z - az) * vz) / (vx * vx + vz * vz), 0, 1);
    return circPush(p, ax + vx * f, az + vz * f, r);
  };
  const circPush = (p, cx, cz, r) => {
    const dx = p.x - cx;
    const dz = p.z - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= r * r || d2 < 1e-10) return false;
    const d = Math.sqrt(d2);
    p.x = cx + (dx / d) * r;
    p.z = cz + (dz / d) * r;
    return true;
  };

  // ----- Cameras -----
  const chaseTarget = () => {
    const c = S.car;
    const [fx, fz] = fwd(c.yaw);
    return { pos: [c.x - fx * 6.8, c.y + 2.6, c.z - fz * 6.8], target: [c.x + fx * 3, c.y + 1.0, c.z + fz * 3] };
  };
  const eyeCam = () => {
    const w = S.walker;
    const cp = Math.cos(w.pitch);
    const eye = [w.x, w.y + EYE, w.z];
    return { pos: eye, target: [eye[0] + Math.sin(w.yaw) * cp, eye[1] + Math.sin(w.pitch), eye[2] + Math.cos(w.yaw) * cp] };
  };
  const mix = (a, b, f) => ({ pos: a.pos.map((v, i) => lerp(v, b.pos[i], f)), target: a.target.map((v, i) => lerp(v, b.target[i], f)) });

  // ----- Switching modes -----
  const getOut = () => {
    const c = S.car;
    const w = S.walker;
    const [rx, rz] = right(c.yaw);
    // The driver's side is the right (a British car); the left if that's blocked.
    for (const side of [1, -1]) {
      const p = { x: c.x + rx * 1.65 * side, z: c.z + rz * 1.65 * side };
      const y = floorAt(p.x, p.z, c.y + 0.3);
      const q = { ...p };
      pushOut(q, WALK_R, y + 0.35, y + 1.8, false);
      if (Math.hypot(q.x - p.x, q.z - p.z) < 0.05 || side === -1) {
        Object.assign(w, { x: q.x, z: q.z, y, yaw: c.yaw + (side * Math.PI) / 2, pitch: 0 });
        break;
      }
    }
    c.speed = 0;
    blend = { from: S.cam, t: 0, dur: BLEND };
    S.mode = "walk";
  };
  const getIn = () => {
    blend = { from: S.cam, t: 0, dur: BLEND };
    S.mode = "drive";
  };

  // What you could do right now: { label, run } or null.
  const action = () => {
    if (S.mode === "drive") return Math.abs(S.car.speed) < 1.2 ? { label: "Get out", run: getOut } : null;
    const w = S.walker;
    const eyeY = w.y + 1.2;
    let best = null;
    const consider = (x, y, z, reach, label, run) => {
      const dx = x - w.x;
      const dz = z - w.z;
      const d = Math.hypot(dx, dz);
      if (d > reach || Math.abs(y - eyeY) > 1.5) return;
      const off = Math.abs(angLerp(w.yaw, Math.atan2(dx, dz), 1) - w.yaw);
      if (d > 0.9 && off > 1.2) return; // (roughly in front of you)
      const score = d + off;
      if (!best || score < best.score) best = { label, run, score };
    };
    for (const d of W.doors) {
      const [ex, ez] = doorEnd(d);
      const open = S.doorWant[d.id] > 0.5;
      consider((d.hinge[0] + ex) / 2, d.hinge[1] + 1, (d.hinge[2] + ez) / 2, 1.9, open ? "Close door" : "Open door", () => (S.doorWant[d.id] = open ? 0 : 1));
    }
    for (const l of W.lights) consider(l.sw[0], l.sw[1], l.sw[2], 1.7, S.light[l.id] ? "Lights off" : "Lights on", () => (S.light[l.id] = !S.light[l.id]));
    consider(W.tv.pos[0], W.tv.pos[1], W.tv.pos[2], 7, S.tv ? "TV off" : "TV on", () => (S.tv = !S.tv));
    consider(S.car.x, S.car.y + 1.2, S.car.z, 3.0, "Get in", getIn);
    return best;
  };

  // ----- Free play: one step of dt seconds with the player's input -----
  // input: { steer -1..1, throttle 0..1, brake 0..1, moveX, moveY -1..1, lookX, lookY (radians) }
  const step = (dt, input) => {
    S.clock += dt;
    for (const d of W.doors) {
      const want = S.doorWant[d.id];
      S.door[d.id] = want > S.door[d.id] ? Math.min(want, S.door[d.id] + dt * 2.2) : Math.max(want, S.door[d.id] - dt * 2.2);
    }
    if (S.mode === "drive") {
      const c = S.car;
      const { throttle, brake } = input;
      if (brake > 0) {
        if (c.speed > 0.3) c.speed -= 11 * brake * dt;
        else c.speed = Math.max(c.speed - 3.5 * brake * dt, -6); // (held at a stop: reverse)
      }
      if (throttle > 0) {
        if (c.speed < -0.3) c.speed += 11 * throttle * dt;
        else c.speed = Math.min(c.speed + 5.5 * throttle * (1 - c.speed / CAR_TOP) * dt, CAR_TOP);
      }
      if (!throttle && !brake) c.speed -= Math.sign(c.speed) * Math.min(Math.abs(c.speed), (0.6 + Math.abs(c.speed) * 0.08) * dt);
      const want = input.steer * (0.55 / (1 + Math.abs(c.speed) / 10));
      c.steer += (want - c.steer) * Math.min(1, dt * 6);
      c.yaw += (c.speed / WHEELBASE) * Math.tan(c.steer) * dt;
      const [fx, fz] = fwd(c.yaw);
      c.x += fx * c.speed * dt;
      c.z += fz * c.speed * dt;
      // Bump: a circle at each end of the car.
      let moved = false;
      for (const k of [1.3, -1.3]) {
        const p = { x: c.x + fx * k, z: c.z + fz * k };
        if (pushOut(p, 0.95, c.y + 0.25, c.y + 1.3, false)) {
          c.x = p.x - fx * k;
          c.z = p.z - fz * k;
          moved = true;
        }
      }
      if (moved) c.speed *= 0.3;
      c.y += (floorAt(c.x, c.z, c.y + 0.3) - c.y) * Math.min(1, dt * 12);
      const goal = chaseTarget();
      const k = 1 - Math.exp(-dt * 5);
      S.cam = { pos: S.cam.pos.map((v, i) => lerp(v, goal.pos[i], k)), target: S.cam.target.map((v, i) => lerp(v, goal.target[i], k * 1.6 > 1 ? 1 : k * 1.6)) };
    } else {
      const w = S.walker;
      w.yaw += input.lookX;
      w.pitch = clamp(w.pitch - input.lookY, -1.2, 1.2);
      const [fx, fz] = fwd(w.yaw);
      const [rx, rz] = right(w.yaw);
      const mag = Math.min(1, Math.hypot(input.moveX, input.moveY));
      const sc = mag > 0 ? (WALK_SPEED * mag) / Math.max(mag, Math.hypot(input.moveX, input.moveY)) : 0;
      w.x += (fx * input.moveY + rx * input.moveX) * sc * dt;
      w.z += (fz * input.moveY + rz * input.moveX) * sc * dt;
      pushOut(w, WALK_R, w.y + 0.35, w.y + 1.8, true);
      const f = floorAt(w.x, w.z, w.y);
      w.y = f > w.y ? f : Math.max(f, w.y - 9 * dt);
      S.cam = eyeCam();
    }
    if (blend) {
      blend.t += dt;
      const f = ease(Math.min(1, blend.t / blend.dur));
      S.cam = mix(blend.from, S.mode === "drive" ? chaseTarget() : eyeCam(), f);
      if (blend.t >= blend.dur) blend = null;
    }
  };

  // ----- The tour: everything as it is at time t (no history) -----
  const tour = (t) => {
    S.clock = t;
    blend = null;
    const p = carPathAt(driveS(t));
    Object.assign(S.car, { x: p.x, y: 0, z: p.z, yaw: p.yaw, speed: t < DRIVE_T ? 1 : 0, steer: 0 });
    for (const d of W.doors) S.door[d.id] = S.doorWant[d.id] = ease(clamp((t - TOUR_DOORS[d.id]) / 0.45, 0, 1));
    for (const l of W.lights) S.light[l.id] = t >= TOUR_LIGHTS[l.id];
    S.tv = t >= TOUR_TV;
    // The chase camera from points on the path (no lag to settle).
    const s = driveS(t);
    const back = carPathAt(s - 6.8);
    const ahead = carPathAt(s + 3);
    const chase = { pos: [back.x, 2.6, back.z], target: [ahead.x, 1.0, ahead.z] };
    if (t < OUT_T) {
      S.mode = "drive";
      S.cam = chase;
      return;
    }
    S.mode = "walk";
    let i = 0;
    while (i < WALK.length - 2 && WALK[i + 1][0] <= t) i++;
    const a = WALK[i];
    const b = WALK[i + 1];
    const f = ease(clamp((t - a[0]) / (b[0] - a[0]), 0, 1));
    const w = S.walker;
    w.x = lerp(a[1], b[1], f);
    w.z = lerp(a[2], b[2], f);
    w.yaw = angLerp(a[3], b[3], f);
    w.pitch = lerp(a[4], b[4], f);
    const r = rampAt(w.x, w.z);
    w.y = r ?? floorAt(w.x, w.z, (f < 0.5 ? a[5] : b[5]) ? F1 + 0.1 : F0 + 0.1);
    const eye = eyeCam();
    S.cam = t < OUT_T + BLEND ? mix(chase, eye, ease((t - OUT_T) / BLEND)) : eye;
  };

  // Back to the start (after a test).
  const reset = () => {
    Object.assign(S.car, { x: START.x, y: 0, z: START.z, yaw: START.yaw, speed: 0, steer: 0 });
    S.mode = "drive";
    for (const d of W.doors) S.door[d.id] = S.doorWant[d.id] = 0;
    for (const l of W.lights) S.light[l.id] = false;
    S.tv = false;
    S.cam = chaseTarget();
    blend = null;
  };
  reset();

  return { S, step, tour, action, reset, doorYaw };
}
