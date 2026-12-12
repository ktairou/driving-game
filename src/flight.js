import { Vector3 } from "@babylonjs/core";
import { clamp, lerp, smoothstep } from "./noise.js";
import { buildCabin, SEAT } from "./world/planes.js";
import { airportAt } from "./world/airportGround.js";

// Flying from one airport to another as a passenger: down the runway, up,
// round and over the sea, and down onto the other runway. One path is worked
// out for the whole flight (Flight, below); Flights moves a plane along it,
// with you aboard or, now and then at an airport near you, without.

const SPIN_UP = 2.2; // seconds stood at the runway's start
const LIFT = 72; // m/s when the nose comes up
const CRUISE_TIME = 34; // the part in the air takes about this long...
const CRUISE = [95, 170]; // ...but goes no slower or faster than this
const HIGH = [230, 330]; // how high it flies (a longer flight, higher)
const ROLL = 430; // metres of runway to take off in
const TOUCH = 110; // it lands this far past the runway's start
const STOP = 400; // ...and slows down in this far
const OUT = 900; // it flies straight on for this far after the runway, and before landing
const STEP = 6; // metres between the path's points
export const VIEWS = ["Window", "Outside", "Front"];

// One flight's path: points every STEP metres, each with how high the wheels
// are, which way it points, and how much it leans and pitches.
class Flight {
  constructor(from, to, groundAt) {
    this.from = from;
    this.to = to;
    const ends = (a) => [[a.x0 + 12, 1, a.x1], [a.x1 - 12, -1, a.x0]].map(([x, d, far]) => ({ x, z: a.rz, d, far }));
    // Takes off and lands whichever ways need the least turning round.
    let best = null;
    for (const s of ends(from)) {
      for (const e of ends(to)) {
        const a = { x: s.far + s.d * OUT, z: s.z };
        const b = { x: e.x - e.d * OUT, z: e.z };
        const dist = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        const turn = (p) => Math.acos(clamp(p, -1, 1));
        const score = dist + 900 * (turn((s.d * (b.x - a.x)) / dist) + turn((e.d * (b.x - a.x)) / dist));
        if (!best || score < best.score) best = { s, e, a, b, dist, score };
      }
    }
    const { s, e, a, b, dist } = best;
    // The middle: a smooth curve from one straight to the other.
    const pull = Math.max(900, dist * 0.9);
    const raw = [[s.x, s.z], [a.x, a.z]];
    for (let k = 1; k < 60; k++) {
      const t = k / 60;
      const [h0, h1, h2, h3] = [2 * t ** 3 - 3 * t ** 2 + 1, t ** 3 - 2 * t ** 2 + t, -2 * t ** 3 + 3 * t ** 2, t ** 3 - t ** 2];
      raw.push([h0 * a.x + h1 * pull * s.d + h2 * b.x + h3 * pull * e.d, h0 * a.z + h2 * b.z]);
    }
    raw.push([b.x, b.z], [e.x + e.d * (TOUCH + STOP + 40), e.z]);
    const pts = [];
    let left = 0;
    for (let k = 0; k + 1 < raw.length; k++) {
      const [p, q] = [raw[k], raw[k + 1]];
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      for (; left < len; left += STEP) pts.push([lerp(p[0], q[0], left / len), lerp(p[1], q[1], left / len)]);
      left -= len;
    }
    const n = (this.n = pts.length);
    this.points = pts;
    this.length = (n - 1) * STEP;
    this.down = this.length - STOP - 40; // where the wheels touch
    const high = lerp(HIGH[0], HIGH[1], clamp((this.length - 3500) / 3000, 0, 1));
    // Height above the runway at each end, and between the two.
    const [g0, g1] = [from.ground, to.ground];
    this.y = pts.map((_, i) => {
      const d = i * STEP;
      const up = high * smoothstep(ROLL, ROLL + 2100, d) ** 1.1;
      const back = this.down - d;
      const off = back <= 0 ? 0 : Math.min(high, back * 0.052 + high * smoothstep(700, 2400, back));
      const flare = back > 0 && back < 160 ? off * (back / 160) ** 0.5 : off;
      return lerp(g0, g1, smoothstep(ROLL + 300, this.down - 900, d)) + Math.min(up, flare);
    });
    for (let pass = 0; pass < 30; pass++) {
      const was = this.y.slice();
      for (let i = 1; i < n - 1; i++) {
        const d = i * STEP;
        if (d > ROLL && d < this.down) this.y[i] = (was[i - 1] + was[i] * 2 + was[i + 1]) / 4;
      }
    }
    // (Well over any hill under it, once away from the runways.)
    for (let i = 0; i < n; i++) {
      const d = i * STEP;
      if (d < ROLL + 900 || d > this.down - 900) continue;
      this.y[i] = Math.max(this.y[i], groundAt(pts[i][0], pts[i][1]) + 60);
    }
    const slow = (list, times, w = 8) => {
      for (let t = 0; t < times; t++) {
        const was = list.slice();
        for (let i = 0; i < n; i++) list[i] = (was[Math.max(0, i - w)] + was[i] * 2 + was[Math.min(n - 1, i + w)]) / 4;
      }
      return list;
    };
    this.heading = pts.map((_, i) => {
      const [p, q] = [pts[Math.max(0, i - 1)], pts[Math.min(n - 1, i + 1)]];
      return Math.atan2(q[0] - p[0], q[1] - p[1]);
    });
    for (let i = 1; i < n; i++) while (Math.abs(this.heading[i] - this.heading[i - 1]) > Math.PI) this.heading[i] -= Math.sign(this.heading[i] - this.heading[i - 1]) * Math.PI * 2;
    slow(this.heading, 6);
    this.lean = slow(pts.map((_, i) => {
      const d = i * STEP;
      const air = smoothstep(ROLL + 500, ROLL + 900, d) * smoothstep(0, 500, this.down - 250 - d);
      return clamp((this.heading[Math.min(n - 1, i + 8)] - this.heading[Math.max(0, i - 8)]) * 2.6, -0.5, 0.5) * air;
    }), 14);
    this.pitch = slow(pts.map((_, i) => {
      const d = i * STEP;
      if (d < ROLL - 60 || d > this.down + 30) return 0;
      const climb = Math.atan2(this.y[Math.min(n - 1, i + 6)] - this.y[Math.max(0, i - 6)], 12 * STEP);
      return climb * 0.8 + 0.035 + 0.05 * smoothstep(160, 10, this.down - d);
    }), 4, 5);
    // (Wheels down on the runway: level, whatever the smoothing did.)
    for (let i = 0; i < n; i++) if (i * STEP < ROLL - 110 || i * STEP > this.down + 120) this.pitch[i] = 0;
    const air = this.down - ROLL - 900;
    this.cruise = clamp(air / CRUISE_TIME, ...CRUISE);
    this.s = 0;
    this.speed = 0;
    this.wait = SPIN_UP;
  }

  // Moves on by dt seconds. `done` once it has slowed right down.
  update(dt) {
    if (this.wait > 0) {
      this.wait -= dt;
      return;
    }
    const { s, down } = this;
    const back = down - s;
    let want;
    if (back < 0) want = Math.max(0, LIFT * Math.sqrt(Math.max(0, 1 + back / STOP)) - 1);
    else {
      want = lerp(LIFT + 14, this.cruise, smoothstep(ROLL + 100, ROLL + 1300, s));
      want = Math.min(want, lerp(LIFT, this.cruise, smoothstep(250, 1700, back)));
    }
    const gain = s < ROLL ? 8.5 + 4 * Math.min(1, this.speed / 30) : 14;
    this.speed = want > this.speed ? Math.min(want, this.speed + gain * dt) : Math.max(want, this.speed - 22 * dt);
    this.s = Math.min(this.length, s + this.speed * dt);
    if (back < 0 && this.speed < 9) this.done = true;
  }

  get stage() {
    if (this.wait > 0) return "Ready for take-off";
    if (this.s < ROLL + 900) return "Taking off";
    if (this.s > this.down) return "Landed";
    if (this.s > this.down - 1500) return "Coming in to land";
    return null;
  }

  // Puts a plane where the flight has got to.
  pose(plane) {
    const t = Math.min(this.n - 1.001, this.s / STEP);
    const i = Math.floor(t);
    const at = (list) => lerp(list[i], list[i + 1], t - i);
    const [p, q] = [this.points[i], this.points[i + 1]];
    // (A little bumping about: on the runway, and now and then in the air.)
    const onGround = this.s < ROLL || this.s > this.down;
    const bump = onGround ? Math.sin(this.s * 0.9) * 0.012 * Math.min(1, this.speed / 30) : Math.sin(this.s * 0.013) * Math.sin(this.s * 0.0047) * 0.5;
    plane.root.position.set(lerp(p[0], q[0], t - i), at(this.y) + bump, lerp(p[1], q[1], t - i));
    plane.root.rotation.set(-at(this.pitch), at(this.heading), -at(this.lean) + (onGround ? 0 : Math.sin(this.s * 0.0031) * 0.012));
    // The wheels fold away after take-off and come down before landing.
    const gear = Math.min(1 - smoothstep(ROLL + 350, ROLL + 620, this.s), 1) + smoothstep(this.down - 1500, this.down - 1150, this.s);
    plane.gear.setEnabled(gear > 0.02);
    plane.gear.scaling.y = Math.max(0.02, gear);
    plane.gear.position.y = 3 * (1 - gear);
  }
}

export class Flights {
  constructor(scene, world, airports, planes) {
    this.scene = scene;
    this.world = world;
    this.airports = airports;
    this.planes = planes;
    this.flight = null; // yours
    this.view = 0;
    this.look = { yaw: 0, pitch: 0, rest: 0 };
    this.eye = new Vector3();
    this.target = new Vector3();
    this.other = null; // a plane with nobody you know aboard: { flight, plane }
    this.next = 6;
    this.over = (x, z) => Math.max(0, world.getHeight(x, z));
  }

  // The airport (x, z) is in, if any.
  at(x, z) {
    return airportAt(x, z);
  }

  start(from, to) {
    if (!this.cabin) {
      this.cabin = buildCabin(this.scene);
      // (Lit by its own lamps, not by the sun through the roof.)
      for (const l of this.scene.lights) l.excludedMeshes.push(...this.cabin.meshes);
    }
    this._dropOther();
    this.flight = new Flight(from, to, this.over);
    this.plane = this.planes.make(from.island);
    this.cabin.root.parent = this.plane.root;
    this.flight.pose(this.plane);
    this.time = 0;
    this.look.yaw = this.look.pitch = this.look.rest = 0;
    this.setView(this.view);
  }

  setView(i) {
    this.view = i;
    this.cabin?.root.setEnabled(!!this.flight && VIEWS[i] === "Window");
    return VIEWS[i];
  }

  nextView() {
    return this.setView((this.view + 1) % VIEWS.length);
  }

  // Off the plane: where you've flown to.
  finish() {
    const to = this.flight.to;
    this.cabin.root.parent = null;
    this.cabin.root.setEnabled(false);
    this._drop(this.plane);
    this.flight = this.plane = null;
    this.next = 20;
    return to;
  }

  _drop(plane) {
    for (const c of plane.copies) c.dispose();
    plane.gear.dispose();
    plane.root.dispose();
  }

  _dropOther() {
    if (this.other) this._drop(this.other.plane);
    this.other = null;
  }

  // Drag to look about.
  drag(dx, dy) {
    this.look.yaw += dx * 0.005;
    this.look.pitch = clamp(this.look.pitch - dy * 0.004, -0.9, 0.7);
    this.look.rest = 2.5;
  }

  // How loud the engines are, 0 to 1.
  get noise() {
    const f = this.flight;
    if (!f) return 0;
    const power = f.s < ROLL + 1200 ? 1 : f.s > f.down ? clamp(1 + (f.down - f.s) / 260, 0.15, 0.8) : 0.55;
    return f.wait > 0 ? lerp(0.5, 0.15, f.wait / SPIN_UP) : power;
  }

  update(dt) {
    if (!this.flight) return;
    this.time += dt;
    this.flight.update(dt);
    this.flight.pose(this.plane);
    this.look.rest -= dt;
    if (this.look.rest < 0) {
      const k = Math.exp(-dt * 1.6);
      this.look.yaw *= k;
      this.look.pitch *= k;
    }
  }

  camera(cam) {
    const { root } = this.plane;
    const { yaw, pitch } = this.look;
    const view = VIEWS[this.view];
    const m = root.computeWorldMatrix(true);
    const put = (out, x, y, z) => Vector3.TransformCoordinatesFromFloatsToRef(x, y, z, m, out);
    cam.upVector.set(0, 1, 0);
    cam.maxZ = Math.max(cam.maxZ, 4200); // (leaving puts it back: main.js)
    if (view === "Window") {
      // From your seat, out and a little forwards, over the wing.
      cam.minZ = 0.06;
      cam.fov = 1.0;
      put(this.eye, SEAT.x, SEAT.y, SEAT.z);
      const a = 0.98 + clamp(yaw, -1.9, 1.2);
      const b = -0.13 + pitch;
      put(this.target, SEAT.x + Math.sin(a) * Math.cos(b), SEAT.y + Math.sin(b), SEAT.z + Math.cos(a) * Math.cos(b));
      // (You lean with the plane, so the horizon tips outside.)
      cam.upVector.copyFrom(Vector3.TransformNormal(new Vector3(0, 1, 0), m));
    } else if (view === "Front") {
      cam.minZ = 0.5;
      cam.fov = 1.05;
      put(this.eye, 0, 4.4, 17.2);
      put(this.target, Math.sin(yaw) * 30, 2.6 + pitch * 30, 17.2 + Math.cos(yaw) * 30);
      cam.upVector.copyFrom(Vector3.TransformNormal(new Vector3(0, 1, 0), m));
    } else {
      // Beside and behind it, drifting slowly round.
      cam.minZ = 0.6;
      cam.fov = 0.85;
      const p = root.position;
      const a = root.rotation.y + Math.PI + 0.75 * Math.sin(this.time * 0.12 + 0.6) + yaw;
      const b = clamp(0.2 + pitch * -0.8, -0.1, 1.2);
      const R = 46;
      this.eye.set(p.x + Math.sin(a) * Math.cos(b) * R, p.y + 4 + Math.sin(b) * R, p.z + Math.cos(a) * Math.cos(b) * R);
      this.eye.y = Math.max(this.eye.y, this.over(this.eye.x, this.eye.z) + 1.5);
      this.target.set(p.x, p.y + 4, p.z);
    }
    cam.position.copyFrom(this.eye);
    cam.setTarget(this.target);
  }

  // Now and then, near an airport, a plane takes off or comes in to land.
  traffic(dt, x, z) {
    if (this.flight) return;
    const o = this.other;
    if (o) {
      // (It only flies while you could see it: skip the middle of the trip.)
      o.flight.update(dt);
      o.flight.pose(o.plane);
      const p = o.plane.root.position;
      if (o.flight.done || Math.hypot(p.x - x, p.z - z) > 3200 || (o.leaving && Math.hypot(p.x - x, p.z - z) > 2300)) {
        this._dropOther();
        this.next = 25 + Math.random() * 25;
      }
      return;
    }
    this.next -= dt;
    if (this.next > 0) return;
    this.next = 8;
    const near = this.airports.find((a) => Math.hypot((a.x0 + a.x1) / 2 - x, a.rz - z) < 1300);
    // (Not with you on the runway.)
    if (!near || (Math.abs(z - near.rz) < 34 && x > near.x0 - 30 && x < near.x1 + 30)) return;
    const others = this.airports.filter((a) => a !== near);
    const far = others[Math.floor(Math.random() * others.length)];
    const leaving = Math.random() < 0.5;
    const flight = leaving ? new Flight(near, far, this.over) : new Flight(far, near, this.over);
    if (!leaving) {
      flight.wait = 0;
      flight.s = Math.max(0, flight.down - 2200);
      flight.speed = flight.cruise;
    }
    const plane = this.planes.make((leaving ? near : far).island);
    flight.pose(plane);
    this.other = { flight, plane, leaving };
  }
}
