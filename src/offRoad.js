import { SEA_LEVEL } from "./world/layout.js";
import { rayCircle } from "./world/colliders.js";
import { clamp } from "./noise.js";

// Driving a computer car (streetRace.js moveBody) across open ground, with no
// road to follow: over fields, between trees, round houses and fences.
//
// A few times a second it looks along a fan of directions, from straight at
// the goal round to nearly behind it, for how far each is clear of walls,
// posts, trunks, other cars, water and steep ground, and picks the best: near
// the goal's direction, clear a good way, and not a big change of mind. It
// goes only as fast as it could stop in the clear ground ahead. Up against
// something, it backs off a moment with the wheels turned, then takes that way
// round for a while. `gaveUp` is set when it gets no nearer for a long time.

const LOOK = 28; // metres it looks ahead, at most
const EVERY = 0.14; // seconds between looks
const FAN = [0, 0.18, -0.18, 0.38, -0.38, 0.62, -0.62, 0.9, -0.9, 1.25, -1.25, 1.65, -1.65, 2.1, -2.1, 2.6, -2.6];
const STEEP = 0.55; // metres up or down a metre, too steep to try
const BRAKE = 5; // m/s² on grass

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class OffRoad {
  constructor({ world, colliders, traffic }) {
    Object.assign(this, { world, colliders, traffic });
  }

  start(ai) {
    ai.field = { look: 0, way: ai.body.heading, clear: LOOK, side: 0, sideFor: 0, back: 0, stuck: 0, best: Infinity, bestFor: 0, gaveUp: false };
  }

  // How far from (x, z), at height y, the ground is clear along angle a.
  _clear(x, z, y, a, half, cars) {
    const dx = Math.sin(a);
    const dz = Math.cos(a);
    let d = LOOK;
    for (const s of [-half, half, 0]) d = this.colliders.rayDistance(x + dz * s, z - dx * s, dx, dz, d, y);
    for (const c of cars) d = Math.min(d, rayCircle(x, z, dx, dz, c.x, c.z, 1.5 + half));
    let was = this.world.getHeight(x, z);
    for (let t = 4; t < d + 4; t += 4) {
      const h = this.world.getHeight(x + dx * t, z + dz * t);
      if (h < SEA_LEVEL + 0.2 || Math.abs(h - was) > STEEP * 4) return Math.min(d, t - 4);
      was = h;
    }
    return d;
  }

  _look(ai, goal, d, skip) {
    const b = ai.body;
    const f = ai.field;
    const y = ai.car.y + 0.5;
    const half = b.halfTrack + 0.35;
    const cars = this.traffic.cars.filter((c) => c !== ai.car && c !== skip && Math.abs(c.x - b.x) < LOOK && Math.abs(c.z - b.z) < LOOK && Math.abs(c.y - ai.car.y) < 3);
    const to = Math.atan2(goal.x - b.x, goal.z - b.z);
    let best = -Infinity;
    for (const off of FAN) {
      const a = to + off;
      const clear = Math.min(this._clear(b.x, b.z, y, a, half, cars), LOOK);
      // (Clear as far as the goal is as clear as it needs to be.)
      const open = clamp(clear / Math.min(LOOK, Math.max(d, 6)), 0, 1);
      let score = open * 3 - Math.abs(off) * 0.9 - Math.abs(wrap(a - f.way)) * 0.35 - Math.abs(wrap(a - b.heading)) * 0.15;
      if (clear < 4) score -= 3;
      if (f.side && off * f.side < 0) score -= 1.6;
      if (score > best) {
        best = score;
        f.next = a;
        f.clear = clear;
      }
    }
    f.way = f.next;
  }

  // The controls for this frame, on the way to `goal`, no faster than `top`,
  // stopping `stop` metres short. `skip`: a car it may drive right up to.
  drive(ai, goal, { top, stop = 0, skip = null }, dt) {
    const b = ai.body;
    const f = ai.field;
    const d = Math.hypot(goal.x - b.x, goal.z - b.z);
    // Getting nowhere?
    f.bestFor += dt;
    if (d < f.best - 4 || d < stop + 6) {
      f.best = d;
      f.bestFor = 0;
    } else if (d > f.best + 40) f.best = d; // (the goal has moved off)
    if (f.bestFor > 25) f.gaveUp = true;
    f.sideFor -= dt;
    if (f.sideFor <= 0) f.side = 0;
    if (f.back > 0) {
      f.back -= dt;
      return { back: true, steerAngle: -f.side * 0.45, throttle: 0, brake: 1 };
    }
    f.look -= dt;
    if (f.look <= 0) {
      f.look = EVERY * (0.8 + Math.random() * 0.4);
      this._look(ai, goal, d, skip);
    }
    const err = wrap(f.way - b.heading);
    let v = Math.min(top, Math.sqrt(2 * BRAKE * Math.max(0, f.clear - 3)) + 1.5);
    if (Math.abs(err) > 0.35) v = Math.min(v, 5 + 4 / Math.abs(err));
    v = Math.min(v, Math.sqrt(2 * BRAKE * Math.max(0, d - stop)));
    // Up against something: back off, then round it one way for a while.
    f.stuck = b.speed < 0.7 && d > stop + 4 ? f.stuck + dt : 0;
    if (f.stuck > 1.1) {
      f.stuck = 0;
      f.back = 1.3;
      f.side = f.side ? -f.side : err >= 0 ? 1 : -1;
      f.sideFor = 7;
    }
    const e = v - b.speed;
    return { steerAngle: clamp(err * 1.3, -0.6, 0.6), throttle: e > 0 ? clamp(e * 0.4, 0.1, 0.9) : 0, brake: e < -0.3 ? clamp(-e * 0.4, 0, 1) : 0 };
  }

  // Backing off: a slow roll backwards (moveBody only goes forwards).
  backUp(ai, ctl, dt) {
    const b = ai.body;
    b.speed = b.forwardSpeed = 0;
    b.heading -= ((3 * Math.tan(ctl.steerAngle)) / b.L) * dt;
    b.vx = -Math.sin(b.heading) * 3;
    b.vz = -Math.cos(b.heading) * 3;
    b.x += b.vx * dt;
    b.z += b.vz * dt;
  }

  // Keeps the car out of walls, posts, trunks and the sea.
  bump(ai, was) {
    const b = ai.body;
    const y = ai.car.y + 0.5;
    const sin = Math.sin(b.heading);
    const cos = Math.cos(b.heading);
    for (const off of [b.length * 0.28, -b.length * 0.28]) {
      const cx = b.x + sin * off;
      const cz = b.z + cos * off;
      const hit = this.colliders.resolveCircle(cx, cz, b.halfTrack, y);
      if (!hit) continue;
      b.x += hit.x - cx;
      b.z += hit.z - cz;
      // (Head on it stops; along a wall it only slows.)
      const into = Math.abs(hit.nx * sin + hit.nz * cos);
      b.speed *= 1 - 0.7 * into;
    }
    // Pushed through something, or into the water: back where it was.
    const mx = b.x - was.x;
    const mz = b.z - was.z;
    const m = Math.hypot(mx, mz);
    if (this.world.getHeight(b.x, b.z) < SEA_LEVEL + 0.1 || (m > 0.01 && this.colliders.rayDistance(was.x, was.z, mx / m, mz / m, m, y) < m)) {
      b.x = was.x;
      b.z = was.z;
      b.speed = 0;
    }
  }
}
