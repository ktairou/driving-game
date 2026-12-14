import { clamp, lerp } from "./noise.js";
import { ROAD_SAMPLE_STEP as STEP } from "./world/layout.js";
import { laneOffset, lanesOf } from "./world/motorway.js";

// A stretch of one road, going one way (`dir` along its samples): where its
// lanes are, and where something is along and across it. For the driving
// school (lessonMore.js), whose lessons happen on one road each.
export class Stretch {
  constructor(world, id, dir = 1) {
    this.world = world;
    this.road = world.network.roads.find((r) => r.id === id);
    this.dir = dir;
    this.i = 0; // the sample you were last nearest
    const [x, z] = this.road.points[this.road.count >> 1];
    this.side = (world.islandAt(x, z)?.def.drive ?? "left") === "left" ? -1 : 1;
  }

  // The middle of lane k (0: by the edge) at sample s: { x, z, y, yaw }.
  spot(s, k) {
    const { road, dir, side } = this;
    const i = clamp(Math.floor(s), 0, road.count - 2);
    const t = clamp(s - i, 0, 1);
    const [ax, az] = road.points[i];
    const [bx, bz] = road.points[i + 1];
    const [tx, tz] = road.tangents[t > 0.5 ? i + 1 : i];
    const k0 = Math.floor(k);
    const off = lerp(laneOffset(road, i, k0), laneOffset(road, i, Math.min(k0 + 1, lanesOf(road) - 1)), k - k0) * side * dir;
    return { x: lerp(ax, bx, t) + tz * off, z: lerp(az, bz, t) - tx * off, y: lerp(road.heights[i], road.heights[i + 1], t), yaw: Math.atan2(tx * dir, tz * dir) };
  }

  // Where a car is: { s, lane (the nearest), off (metres from its middle) }.
  // It's looked for near where it was last time.
  place(v, near = this.i) {
    const { points, tangents, count } = this.road;
    let best = near;
    let bd = Infinity;
    for (let i = Math.max(0, near - 60); i < Math.min(count, near + 60); i++) {
      const d = (points[i][0] - v.x) ** 2 + (points[i][1] - v.z) ** 2;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    const [px, pz] = points[best];
    const [tx, tz] = tangents[best];
    const out = ((v.x - px) * tz - (v.z - pz) * tx) * this.side * this.dir; // (out from the middle, on its own side)
    const s = best + ((v.x - px) * tx + (v.z - pz) * tz) / STEP;
    let lane = 0;
    let off = Infinity;
    for (let k = 0; k < lanesOf(this.road); k++) {
      const d = out - laneOffset(this.road, best, k);
      if (Math.abs(d) < Math.abs(off)) {
        off = d;
        lane = k;
      }
    }
    return { s, lane, off };
  }
}

// Another vehicle with a part to play (a slow truck, an ambulance): drawn by
// the traffic but moved from here, along its stretch, in the lane and at the
// speed it's told. It stops for whatever is in its way.
export class RoadActor {
  constructor(stretch, traffic, type, { s, lane = 0, speed = 0, colour = [0.92, 0.92, 0.9] }) {
    Object.assign(this, { stretch, traffic, s, lane, laneTo: lane, speed: 0, want: speed, gone: false });
    this.car = { moving: true, rescue: true, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, speed: 0, stopTimer: 0, brakeHold: 0, type, colour };
    this.traffic.cars.push(this.car);
    this._put();
  }

  // Metres from its nose to the back of `you` ahead of it, if you're in its
  // way (else far); and the same for other cars.
  _room(you) {
    const c = this.car;
    const fx = Math.sin(c.yaw);
    const fz = Math.cos(c.yaw);
    let room = Infinity;
    const look = (o, length, half) => {
      const rx = o.x - c.x;
      const rz = o.z - c.z;
      const ahead = rx * fx + rz * fz;
      if (ahead > 0 && ahead < 90 && Math.abs(rx * fz - rz * fx) < c.type.halfWidth + half + 0.4) room = Math.min(room, ahead - (c.type.length + length) / 2);
    };
    if (you) look(you, you.length, 1);
    for (const o of this.traffic.cars) if (o !== c && !o.kerb && Math.abs(o.y - c.y) < 3) look(o, o.type.length, o.type.halfWidth);
    return room;
  }

  update(dt, you) {
    if (this.gone) return;
    const room = this._room(you);
    const want = Math.min(this.want, Math.sqrt(2 * 4 * Math.max(0, room - 5)));
    const was = this.speed;
    this.speed += clamp(want - was, -8 * dt, 3.4 * dt);
    this.lane += clamp(this.laneTo - this.lane, -0.5 * dt, 0.5 * dt);
    this.s += (this.stretch.dir * this.speed * dt) / STEP;
    if (this.s < 4 || this.s > this.stretch.road.count - 5) {
      this.remove();
      return;
    }
    const c = this.car;
    c.brakeHold = this.blink ? (performance.now() % 900 < 450 ? 1 : 0) : want < was - 0.3 || this.speed < 0.3 ? 0.4 : Math.max(0, c.brakeHold - dt);
    this._put();
  }

  _put() {
    const c = this.car;
    const { world, dir } = this.stretch;
    const p = this.stretch.spot(this.s, this.lane);
    const half = (c.type.length * 0.35) / STEP;
    const up = (s) => {
      const q = this.stretch.spot(s, this.lane);
      return world.surfaceHeight(q.x, q.z, q.y + 1.5);
    };
    const front = up(this.s + dir * half);
    const back = up(this.s - dir * half);
    const lean = clamp(this.laneTo - this.lane, -1, 1) * 0.06 * Math.min(1, this.speed / 8) * -this.stretch.side * -1;
    Object.assign(c, { x: p.x, z: p.z, y: (front + back) / 2 + 0.04, yaw: p.yaw + lean, pitch: -Math.atan2(front - back, half * 2 * STEP), speed: this.speed });
  }

  // How far ahead of you it is along the road (behind: below 0), middle to middle.
  aheadOf(s) {
    return (this.s - s) * this.stretch.dir * STEP;
  }

  remove() {
    this.gone = true;
    this.traffic.remove(this.car);
  }
}
