import { clamp, lerp, smoothstep } from "./noise.js";
import { inTown } from "./world/road.js";
import { speedLimitAt } from "./world/trafficLights.js";
import { LANE_OFFSET, ROAD_LANE, ROAD_SAMPLE_STEP } from "./world/layout.js";
import { laneOffset } from "./world/motorway.js";

// Route finding over the road network (every road sample is a node) and a
// simple "chauffeur" that drives the player's car along a route.

class MinHeap {
  constructor() {
    this.items = [];
  }
  push(node, cost) {
    const a = this.items;
    a.push([cost, node]);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p][0] <= a[i][0]) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop() {
    const a = this.items;
    const top = a[0];
    const last = a.pop();
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
  get size() {
    return this.items.length;
  }
}

export class Navigator {
  constructor(world) {
    this.world = world;
    const roads = world.network.roads;
    this.offset = [];
    let total = 0;
    for (const r of roads) {
      this.offset.push(total);
      total += r.count;
    }
    this.total = total;
    this.adj = Array.from({ length: total }, () => []);
    const link = (a, b, cost) => {
      this.adj[a].push([b, cost]);
      this.adj[b].push([a, cost]);
    };
    for (const r of roads) {
      const o = this.offset[r.index];
      const n = r.count;
      // (Round a roundabout, one way only; and nothing through its island:
      // roundabouts.js.)
      const step = (i) => {
        const j = (i + 1) % n;
        if (r.gone?.[i] || r.gone?.[j]) return;
        if (r.oneWay > 0) this.adj[o + i].push([o + j, ROAD_SAMPLE_STEP]);
        else if (r.oneWay < 0) this.adj[o + j].push([o + i, ROAD_SAMPLE_STEP]);
        else link(o + i, o + j, ROAD_SAMPLE_STEP);
      };
      for (let i = 0; i + 1 < n; i++) step(i);
      if (r.closed) step(n - 1);
    }
    for (const rb of world.network.roundabouts ?? []) for (const a of rb.arms) link(this.offset[a.road.index] + a.base, this.offset[rb.ring.index] + a.k, 1);
    for (const j of world.network.junctions) link(this.offset[j.road.index] + j.end, this.offset[j.other.index] + j.at, 1);
    // Slip roads onto and off the motorways, one way each (slips.js).
    for (const m of world.network.merges) {
      const a = this.offset[m.road.index] + m.road.count - 1;
      const b = this.offset[m.motorway.index] + m.at;
      if (m.on) this.adj[a].push([b, 1]);
      else this.adj[b].push([a, 1]);
    }
    for (const c of world.network.crossings) link(this.offset[c.a.index] + c.i, this.offset[c.b.index] + c.j, 1);
  }

  _node(x, z, y) {
    const { road, index } = this.world.network.nearest(x, z, y);
    return this.offset[road.index] + index;
  }

  _point(node) {
    let ri = 0;
    while (ri + 1 < this.offset.length && this.offset[ri + 1] <= node) ri++;
    const road = this.world.network.roads[ri];
    const i = node - this.offset[ri];
    // (Which side to drive on, for bridges between countries.)
    // (`lane`: how far out from this line to drive, the middle lane of three
    // or five: motorway.js. `fast`: on a motorway.)
    return { road, i, x: road.points[i][0], z: road.points[i][1], y: road.heights[i], drive: road.drive, lane: laneOffset(road, i), fast: !!road.hws };
  }

  // Shortest drive between two points, as a list of road points. (With
  // heights, under or over a flyover, from and to the road on that level.)
  route(fx, fz, tx, tz, fy, ty) {
    const start = this._node(fx, fz, fy);
    const goal = this._node(tx, tz, ty);
    // (The same two lists every time, not new ones: hide and seek asks for
    // a lot of routes, and every new pair would be rubbish to clear up.)
    const dist = (this._dist ??= new Float64Array(this.total)).fill(Infinity);
    const prev = (this._prev ??= new Int32Array(this.total)).fill(-1);
    const heap = new MinHeap();
    dist[start] = 0;
    heap.push(start, 0);
    while (heap.size) {
      const [d, u] = heap.pop();
      if (u === goal) break;
      if (d > dist[u]) continue;
      for (const [v, w] of this.adj[u]) {
        const nd = d + w;
        if (nd < dist[v]) {
          dist[v] = nd;
          prev[v] = u;
          heap.push(v, nd);
        }
      }
    }
    if (!isFinite(dist[goal])) return null;
    const nodes = [];
    for (let u = goal; u !== -1; u = prev[u]) nodes.push(u);
    nodes.reverse();
    const points = nodes.map((n) => this._point(n));
    this._joinMotorway(points);
    // Round off sharp corners (e.g. turning onto a bridge road) so the
    // car follows a curve instead of a right angle (wide enough for the lane,
    // well out from the middle of the road, to have one too). `lane` eases the
    // same way, from a slip road's to a motorway's.
    for (let pass = 0; pass < 3; pass++) {
      const src = points.map((p) => ({ ...p }));
      for (let i = 1; i < points.length - 1; i++) {
        const R = Math.min(5, i, points.length - 1 - i);
        let sx = 0;
        let sz = 0;
        let sl = 0;
        for (let k = -R; k <= R; k++) {
          sx += src[i + k].x;
          sz += src[i + k].z;
          sl += src[i + k].lane;
        }
        points[i].x = sx / (2 * R + 1);
        points[i].z = sz / (2 * R + 1);
        points[i].lane = sl / (2 * R + 1);
      }
    }
    return { points, length: dist[goal] };
  }

  // Where a route goes onto a motorway from a slip road, or off it onto one:
  // the slip road meets the motorway at its slow lane, well out from the line
  // down its middle that the route otherwise follows. So the route itself
  // moves over, from (or to) the slow lane, over the next (last) 200 m.
  _joinMotorway(points) {
    const OVER = 100; // samples
    const n = points.length;
    for (let k = 1; k < n; k++) {
      const a = points[k - 1];
      const b = points[k];
      const on = !!a.road.slip && b.road === a.road.slip.motorway;
      const off = !!b.road.slip && a.road === b.road.slip.motorway;
      if (!on && !off) continue;
      const slip = (on ? a : b).road.slip;
      const w = slip.w[slip.w.length - 1];
      for (let m = 0; m < OVER; m++) {
        const p = points[on ? k + m : k - 1 - m];
        if (!p || p.road !== slip.motorway || p.moved) break;
        const t = smoothstep(0, OVER, m);
        const lane = p.lane * t;
        const out = lerp(w, p.lane, t) - lane; // how far the route is out from the middle
        const [tx, tz] = p.road.tangents[p.i];
        p.x += slip.side * tz * out;
        p.z -= slip.side * tx * out;
        p.lane = lane;
        p.moved = true;
      }
    }
    for (const p of points) delete p.moved;
  }

  // Road points between `min` and `max` metres' drive from (x, z), not on
  // the way to a drag strip: [{ x, z, d }] (d: metres). For picking where a
  // vehicle sent to you sets off from (rescue.js).
  around(x, z, min, max) {
    const start = this._node(x, z);
    const dist = new Map([[start, 0]]);
    const heap = new MinHeap();
    heap.push(start, 0);
    const out = [];
    while (heap.size) {
      const [d, u] = heap.pop();
      if (d > dist.get(u)) continue;
      if (d >= min) {
        let ri = 0;
        while (ri + 1 < this.offset.length && this.offset[ri + 1] <= u) ri++;
        const road = this.world.network.roads[ri];
        if (road.style !== "drag") {
          const [px, pz] = road.points[u - this.offset[ri]];
          out.push({ x: px, z: pz, d });
        }
      }
      for (const [v, w] of this.adj[u]) {
        const nd = d + w;
        if (nd <= max && nd < (dist.get(v) ?? Infinity)) {
          dist.set(v, nd);
          heap.push(v, nd);
        }
      }
    }
    return out;
  }
}

// For racing: the fastest speed (m/s) at each point of a route, so the car
// can take every bend (at `lat` m/s² sideways) and brake down for it in time
// (at `brake` m/s²), no faster than `town` in towns or `top` anywhere, and
// stopped at the end.
export function raceProfile(points, { lat, brake, town, top }) {
  const n = points.length;
  const v = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const i0 = Math.max(0, i - 4);
    const i1 = Math.min(n - 1, i + 4);
    const p = points[i];
    let turn = 0;
    if (i0 < i && i < i1) {
      turn = Math.abs(Math.atan2(points[i1].x - p.x, points[i1].z - p.z) - Math.atan2(p.x - points[i0].x, p.z - points[i0].z));
      if (turn > Math.PI) turn = 2 * Math.PI - turn;
    }
    // (The two chords meet over about half the span between their ends.)
    const radius = turn > 1e-4 ? ((i1 - i0) * ROAD_SAMPLE_STEP) / 2 / turn : 1e6;
    v[i] = Math.min(top, Math.sqrt(lat * radius), inTown(p.x, p.z, 15) ? town : Infinity);
  }
  v[n - 1] = 0;
  for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] * v[i + 1] + 2 * brake * ROAD_SAMPLE_STEP));
  return v;
}

// Drives along a route: steers toward a point a little way ahead (in the
// correct lane for the country), keeps to a sensible speed, and stops at the end.
const HOLD = { steer: 0, steerAngle: 0, throttle: 0, brake: 0, reverse: 0, handbrake: true, steerAnalog: true };
const FULL_LOCK = 0.6;

// Drives the car along a route by itself. Normally it just follows the road;
// when it has to, it can also turn round in the road (a three-point turn) and
// back out of trouble after bumping into something.
export class AutoDriver {
  constructor(world, navigator) {
    this.world = world;
    this.navigator = navigator;
    this.colliders = null; // walls and posts to look out for (set by the game)
    this.route = null;
    this.progress = 0;
    this.arrived = false;
    this.mode = "drive";
  }

  start(route) {
    this.route = route;
    this.progress = 0;
    this.arrived = false;
    this.mode = "drive";
    this.stuck = 0;
    this.lastImpact = 0;
    this.passCar = null;
    this.race = null;
  }

  // Racing (a street race rival, streetRace.js): no speed limits or red
  // lights, as fast as `profile` (raceProfile) allows everywhere on the
  // route, and overtaking slower cars when nothing is coming the other way.
  // `self` is its own traffic car (to ignore), `others` more cars to look out
  // for (you).
  startRace(route, { profile, self, others }) {
    this.start(route);
    this.race = { profile, self, others };
    this.offBy = 0;
    this._out ??= { steer: 0, steerAngle: 0, throttle: 0, brake: 0, reverse: 0, handbrake: false, steerAnalog: true };
  }

  stop() {
    this.route = null;
  }

  get active() {
    return !!this.route;
  }

  remaining(v) {
    if (!this.route) return 0;
    const pts = this.route.points;
    const end = pts[pts.length - 1];
    return Math.max(Math.hypot(end.x - v.x, end.z - v.z), (pts.length - 1 - this.progress) * ROAD_SAMPLE_STEP);
  }

  // How far the car could move forwards (dir 1) or backwards (dir -1) before
  // touching a wall, post or other car, looking up to `max` metres.
  clearance(v, dir, max, traffic) {
    const fx = Math.sin(v.heading) * dir;
    const fz = Math.cos(v.heading) * dir;
    // The same circle the car uses for its own bumps, at that end of the car.
    const r = v.halfTrack * 0.98;
    const end = dir > 0 ? v.a - 0.15 : v.b - 0.1;
    for (let d = 0.25; d <= max; d += 0.5) {
      const x = v.x + fx * (end + d);
      const z = v.z + fz * (end + d);
      if (this.colliders?.resolveCircle(x, z, r, v.y)) return d - 0.25;
      if (traffic) for (const c of traffic.cars) if (Math.abs(c.x - x) < 3 && Math.abs(c.z - z) < 3 && Math.abs(c.y - v.y) < 3 && Math.hypot(c.x - x, c.z - z) < r + 1.0) return d - 0.25;
    }
    return Infinity;
  }

  // Is a parked car out in the road (one left there), not in a parking
  // space at the kerb (traffic.js marks those)? Kerbside spaces are outside
  // the lanes: never in our way, never gone round.
  _inRoad(c) {
    return !c.kerb;
  }

  // Is there a parked car in our lane just ahead that we should go round
  // (and nothing coming the other way)? Keeps going round it until it's
  // well behind.
  // (Where there's a lane to spare on our own side, nothing comes the other
  // way in it: no need to look.)
  _passing(v, traffic, spare = false) {
    if (!traffic) return false;
    const fx = Math.sin(v.heading);
    const fz = Math.cos(v.heading);
    const rel = (c) => {
      const rx = c.x - v.x;
      const rz = c.z - v.z;
      return { along: rx * fx + rz * fz, side: rx * fz - rz * fx };
    };
    // (Something coming the other way in the road ahead of us.)
    const oncoming = (ahead, wide) =>
      traffic.cars.some((o) => {
        if (!o.moving || Math.sin(o.yaw) * fx + Math.cos(o.yaw) * fz > -0.5) return false;
        const r = rel(o);
        return r.along > -5 && r.along < ahead && Math.abs(r.side) < wide;
      });
    if (this.passCar) {
      if (!traffic.cars.includes(this.passCar) || rel(this.passCar).along < -9) this.passCar = null;
      // One coming the other way before we've really started: back into our
      // lane behind it, and let that one by.
      else if (!spare && rel(this.passCar).along > 6 && oncoming(35, 4)) this.passCar = null;
      else return true;
    }
    for (const c of traffic.cars) {
      if (c.moving || !this._inRoad(c)) continue;
      const { along, side } = rel(c);
      // (In our way: the same room as in drive().)
      const room = v.hitRadius + (c.type?.halfWidth ?? 1) * 0.95;
      if (along < 1.5 || along > 28 || Math.abs(side) >= room) continue;
      const coming = !spare && oncoming(120, 7);
      if (!coming) this.passCar = c;
      return !coming;
    }
    return false;
  }

  _beginTurn(err) {
    this.mode = "turn";
    this.turnSide = err >= 0 ? 1 : -1;
    this.phase = "forward";
    this.modeTime = 0;
    this.phaseFrom = null;
    this.wedges = 0;
  }

  // Three-point turn: forwards on full lock towards where we need to go, then
  // backwards on the opposite lock, and again, until the car points the right way.
  _turn(v, err, dt, traffic) {
    this.modeTime += dt;
    if (!this.phaseFrom) this.phaseFrom = { x: v.x, z: v.z, still: 0 };
    const moved = Math.hypot(v.x - this.phaseFrom.x, v.z - this.phaseFrom.z);
    // Not getting anywhere (rubbing against something at the side): change direction.
    this.phaseFrom.still = Math.abs(v.forwardSpeed) < 0.3 ? this.phaseFrom.still + dt : 0;
    const wedged = this.phaseFrom.still > 1;
    if (Math.abs(err) < 0.45 || this.modeTime > 40) {
      this.mode = "drive";
      this.stuck = 0;
      return HOLD;
    }
    const side = this.turnSide;
    if (this.phase === "forward") {
      if (this.clearance(v, 1, 3, traffic) < 0.8 || moved > 9 || wedged) {
        // Keeps hitting something turning this way: go round the other way.
        if (wedged && moved < 1 && ++this.wedges >= 2) {
          this.turnSide = -this.turnSide;
          this.wedges = 0;
        }
        this.phase = "back";
        this.phaseFrom = { x: v.x, z: v.z, still: 0 };
      }
      return { steer: 0, steerAngle: side * FULL_LOCK, throttle: v.forwardSpeed < 2.5 ? 0.5 : 0, brake: 0, reverse: 0, handbrake: false, steerAnalog: true };
    }
    if (this.clearance(v, -1, 3, traffic) < 0.8 || moved > 7 || Math.abs(err) < 1.1 || wedged) {
      this.phase = "forward";
      this.phaseFrom = { x: v.x, z: v.z, still: 0 };
    }
    return { steer: 0, steerAngle: -side * FULL_LOCK, throttle: 0, brake: 0, reverse: v.forwardSpeed > -2.5 ? 0.6 : 0, handbrake: false, steerAnalog: true };
  }

  // Backs away from whatever we ran into, swinging the nose towards the road.
  _unstick(v, err, dt, traffic) {
    this.modeTime += dt;
    if (!this.phaseFrom) this.phaseFrom = { x: v.x, z: v.z, still: 0 };
    const moved = Math.hypot(v.x - this.phaseFrom.x, v.z - this.phaseFrom.z);
    this.phaseFrom.still = Math.abs(v.forwardSpeed) < 0.3 ? this.phaseFrom.still + dt : 0;
    if (this.modeTime > 2.6 || moved > 4.5 || this.clearance(v, -1, 2, traffic) < 0.5 || this.phaseFrom.still > 1.2) {
      this.stuck = 0;
      if (Math.abs(err) > 1.2) this._beginTurn(err);
      else this.mode = "drive";
      return HOLD;
    }
    return { steer: 0, steerAngle: -Math.sign(err) * FULL_LOCK * 0.8, throttle: 0, brake: 0, reverse: v.forwardSpeed > -2.5 ? 0.6 : 0, handbrake: false, steerAnalog: true };
  }

  // Returns the controls to apply this frame.
  drive(v, traffic, dt = 1 / 60, rerouted = false) {
    if (this.race) return this._raceDrive(v, traffic);
    const pts = this.route.points;
    const n = pts.length;
    // Move the progress marker forward to the closest point.
    let best = this.progress;
    let bestD = Infinity;
    for (let i = this.progress; i < Math.min(n, this.progress + 40); i++) {
      const d = (pts[i].x - v.x) ** 2 + (pts[i].z - v.z) ** 2;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    this.progress = best;
    // Knocked well off the route (a crash, say): work out a new one from here.
    // (Only once per frame: far from any road, a fresh route starts just as far away.)
    if (bestD > 25 * 25 && this.navigator && !rerouted && this.mode === "drive") {
      const end = pts[n - 1];
      const fresh = this.navigator.route(v.x, v.z, end.x, end.z, v.y, end.y);
      if (fresh) {
        const keepMode = this.mode;
        this.start(fresh);
        this.mode = keepMode;
        return this.drive(v, traffic, dt, true);
      }
    }

    const speed = v.speed;
    const look = Math.round((7 + speed * 0.8) / ROAD_SAMPLE_STEP);
    const ti = Math.min(n - 1, best + look);
    const a = pts[Math.max(0, ti - 1)];
    const b = pts[ti];
    let dx = b.x - a.x;
    let dz = b.z - a.z;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    const island = this.world.islandAt(b.x, b.z);
    const offset = b.lane ?? LANE_OFFSET;
    const driveSide = island ? island.def.drive : (b.drive ?? "right");
    let lane = driveSide === "left" ? -offset : offset;
    // Overtaking a car parked in our lane: use the lane nearer the middle (or
    // on a road of one lane each way, the other side of the road).
    const spare = offset > ROAD_LANE;
    if (this._passing(v, traffic, spare)) lane = spare ? Math.sign(lane) * (offset - ROAD_LANE) : -lane;
    const tx = b.x + dz * lane;
    const tz = b.z - dx * lane;
    let err = Math.atan2(tx - v.x, tz - v.z) - v.heading;
    while (err > Math.PI) err -= 2 * Math.PI;
    while (err < -Math.PI) err += 2 * Math.PI;

    // Manoeuvres: turning round, or backing out after a bump.
    if (v.impact > this.lastImpact + 0.2 && speed < 4) {
      this.mode = "unstick";
      this.modeTime = 0;
      this.phaseFrom = null;
    }
    this.lastImpact = v.impact;
    if (this.mode === "unstick") return this._unstick(v, err, dt, traffic);
    if (this.mode === "turn") return this._turn(v, err, dt, traffic);

    // Pointing the wrong way (say, parked facing the other way): turn round
    // in the road rather than trying to swing round in one go.
    if (Math.abs(err) > 1.75 && speed < 4) {
      if (speed > 0.6) return { ...HOLD, handbrake: false, brake: 1 };
      this._beginTurn(err);
      return this._turn(v, err, dt, traffic);
    }

    // Speed: slower in towns, and slow enough for every bend coming up
    // (each bend's safe speed, plus room to brake down to it).
    // (On a motorway, faster: 120 km/h.)
    let target = inTown(v.x, v.z, 15) ? 11 : pts[best].fast ? 33 : 24;
    const heading = (i) => Math.atan2(pts[i + 1].x - pts[i].x, pts[i + 1].z - pts[i].z);
    for (let k = best + 1; k < Math.min(n - 2, best + 40); k++) {
      let turn = Math.abs(heading(k) - heading(k - 1));
      if (turn > Math.PI) turn = 2 * Math.PI - turn;
      if (turn < 0.01) continue;
      const radius = ROAD_SAMPLE_STEP / turn;
      const safe = Math.sqrt(4.5 * radius);
      const dist = (k - best) * ROAD_SAMPLE_STEP;
      target = Math.min(target, Math.sqrt(safe * safe + 2 * 4 * dist));
    }
    const left = (n - 1 - best) * ROAD_SAMPLE_STEP;
    target = Math.min(target, Math.sqrt(2 * 3.2 * Math.max(0, left - 6)));
    // Keep to the speed limit, and wait at red lights. (A lower limit coming
    // up, at road works say, is slowed for in time: down to it by the sign.)
    target = Math.min(target, speedLimitAt(v.x, v.z) / 3.6);
    for (let k = best + 10; k < Math.min(n, best + 100); k += 10) {
      const limit = speedLimitAt(pts[k].x, pts[k].z) / 3.6;
      if (limit < target) target = Math.min(target, Math.sqrt(limit * limit + 2 * 3 * (k - best) * ROAD_SAMPLE_STEP));
    }
    const redStop = this.lights ? this.lights.stopAhead(v.x, v.z, v.heading, speed) : Infinity;
    if (redStop < 75) target = Math.min(target, Math.max(0, (redStop - 1) * 0.55));
    // Don't run into a car going the same way in front (or parked in our way).
    // (Cars crossing or coming the other way are ignored, or two drivers
    // could wait for each other.) It's in the way unless there's room to go
    // by it without the two touching. One we're going
    // round slows us to a crawl until we've moved over far enough (too close
    // to it to get round: back up a little and try again).
    let backUp = false;
    if (traffic) {
      const fx = Math.sin(v.heading);
      const fz = Math.cos(v.heading);
      for (const c of traffic.cars) {
        const rx = c.x - v.x;
        const rz = c.z - v.z;
        const along = rx * fx + rz * fz;
        if (Math.abs(c.y - v.y) > 3 || (!c.moving && !this._inRoad(c))) continue; // (on another level, or parked at the kerb)
        const side = Math.abs(rx * fz - rz * fx);
        // (Nearer than the two bump circles side by side: vehicle.js hitRadius, traffic.js colliders().)
        const room = v.hitRadius + (c.type?.halfWidth ?? 1) * 0.95;
        if (c === this.passCar) {
          if (side < room && along > 0) {
            if (along > 3) target = Math.min(target, 2.5);
            else backUp = true;
          }
          continue;
        }
        const sameWay = !c.moving || Math.sin(c.yaw) * fx + Math.cos(c.yaw) * fz > 0.5;
        // (Further ahead the faster we go, and never faster than we could stop from.)
        const look = Math.max(30, 16 + speed * 3);
        if (sameWay && along > 0 && along < look && side < room) {
          // (Further back from one that's parked: room to pull out round it.)
          const stopAt = c.moving ? 8 : 12;
          target = Math.min(target, Math.sqrt(2 * 5 * Math.max(0, along - stopAt)));
          if (along < 30) target = Math.min(target, Math.max(0, (along - stopAt) * 0.7));
        }
      }
    }
    if (backUp && speed < 1.5) {
      this.mode = "unstick";
      this.modeTime = 0;
      this.phaseFrom = null;
      return HOLD;
    }
    // Anything about to cross our path (at a junction, say): give way.
    if (traffic && speed > 0.5) {
      const vx = v.vx;
      const vz = v.vz;
      for (const c of traffic.cars) {
        if (!c.moving || c === this.passCar || Math.abs(c.y - v.y) > 3) continue;
        const px = c.x - v.x;
        const pz = c.z - v.z;
        if (Math.abs(px) > 60 || Math.abs(pz) > 60) continue;
        const wx = Math.sin(c.yaw) * c.speed - vx;
        const wz = Math.cos(c.yaw) * c.speed - vz;
        const w2 = wx * wx + wz * wz;
        if (w2 < 1) continue;
        const t = -(px * wx + pz * wz) / w2;
        if (t <= 0 || t > 3.5) continue;
        const miss = Math.hypot(px + wx * t, pz + wz * t);
        if (miss < 3.1) target = Math.min(target, speed * (t < 1.5 ? 0.2 : 0.6));
      }
    }
    // Off the road or not lined up with it yet (just setting off, or after a
    // bump): go gently, and stop short of anything in the way. (The route
    // runs down the middle of the road: on a motorway our lane is further
    // out from it, so "off the road" is further out too.)
    const offAt = 2.5 + (pts[best].lane ?? LANE_OFFSET);
    if (Math.sqrt(bestD) > offAt || Math.abs(err) > 0.5) {
      target = Math.min(target, 6);
      const room = this.clearance(v, 1, 8, traffic);
      if (room < 8) target = Math.min(target, Math.max(0, (room - 0.6) * 1.2));
    }

    // (Arrived once stopped: hand over any sooner and the car rolls on, out of
    // a pump's bay or a drag strip's staging box.)
    if (left < 8 && speed < 0.15) {
      this.arrived = true;
      this.route = null;
      return HOLD;
    }
    // Wanting to go but not moving: something is in the way, so back out.
    const blocked = target > 1 && speed < 0.4;
    const offRoad = Math.sqrt(bestD) > offAt || Math.abs(err) > 0.5;
    this.stuck = blocked || (offRoad && target < 0.3) ? this.stuck + dt : 0;
    if (this.stuck > 1.2) {
      this.mode = "unstick";
      this.modeTime = 0;
      this.phaseFrom = null;
      this.stuck = 0;
      return HOLD;
    }
    // Waiting (at a light, behind a car): hold the car still.
    if (target < 0.3 && speed < 1.5) return HOLD;
    const throttle = speed < target - 0.4 ? clamp((target - speed) / 4, 0.25, 1) : 0;
    const brake = speed > target + 1.2 ? clamp((speed - target) / 5, 0.15, 1) : 0;
    // Pure pursuit: the wheel angle that arcs the car onto the target point.
    const lookDist = Math.max(4, Math.hypot(tx - v.x, tz - v.z));
    const steerAngle = Math.atan2(2 * v.L * Math.sin(err), lookDist);
    return { steer: 0, steerAngle, throttle, brake, reverse: 0, handbrake: false, steerAnalog: true };
  }

  // --- Racing ------------------------------------------------------------------
  // (Runs every frame for every rival, so it makes no new objects: the same
  // controls object is filled in each time.)

  _raceDrive(v, traffic) {
    const pts = this.route.points;
    const n = pts.length;
    let best = this.progress;
    let bestD = Infinity;
    for (let i = this.progress; i < Math.min(n, this.progress + 40); i++) {
      const d = (pts[i].x - v.x) ** 2 + (pts[i].z - v.z) ** 2;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    this.progress = best;
    this.offBy = Math.sqrt(bestD);
    const speed = v.speed;
    // At the end of the route (well past the finish line): stopped, done.
    if ((n - 1 - best) * ROAD_SAMPLE_STEP < 8 && speed < 0.15) {
      this.arrived = true;
      this.route = null;
      return HOLD;
    }
    // As fast as the road allows here (the profile already slows for bends
    // and towns coming up).
    const profile = this.race.profile;
    const cruise = Math.min(profile[best], profile[Math.min(n - 1, best + 1)]);
    let target = cruise;
    const look = Math.round((7 + speed * 0.75) / ROAD_SAMPLE_STEP);
    const ti = Math.min(n - 1, best + look);
    const a = pts[Math.max(0, ti - 1)];
    const b = pts[ti];
    let dx = b.x - a.x;
    let dz = b.z - a.z;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    const island = this.world.islandAt(b.x, b.z);
    const laneOff = b.lane ?? LANE_OFFSET;
    let lane = (island ? island.def.drive : (b.drive ?? "right")) === "left" ? -laneOff : laneOff;
    // (Into the lane nearer the middle where there is one, else across to the other side.)
    if (this._racePass(v, traffic, cruise)) lane = laneOff > ROAD_LANE ? Math.sign(lane) * (laneOff - ROAD_LANE) : -lane;
    else target = Math.min(target, this._raceFollow(v, traffic));
    const tx = b.x + dz * lane;
    const tz = b.z - dx * lane;
    let err = Math.atan2(tx - v.x, tz - v.z) - v.heading;
    while (err > Math.PI) err -= 2 * Math.PI;
    while (err < -Math.PI) err += 2 * Math.PI;
    // Anything about to cross our path (at a junction, say): give way.
    if (speed > 0.5) {
      const vx = v.vx;
      const vz = v.vz;
      for (const c of traffic.cars) {
        if (!c.moving || c.racing) continue;
        const px = c.x - v.x;
        const pz = c.z - v.z;
        if (Math.abs(px) > 80 || Math.abs(pz) > 80) continue;
        const wx = Math.sin(c.yaw) * c.speed - vx;
        const wz = Math.cos(c.yaw) * c.speed - vz;
        const w2 = wx * wx + wz * wz;
        if (w2 < 1) continue;
        const t = -(px * wx + pz * wz) / w2;
        if (t <= 0 || t > 2.5) continue;
        if (Math.hypot(px + wx * t, pz + wz * t) < 3.1) target = Math.min(target, speed * (t < 1.2 ? 0.3 : 0.7));
      }
    }
    // Off the road or not lined up with it (just set back on it, say): steady.
    if (this.offBy > 12 || Math.abs(err) > 0.6) target = Math.min(target, 10);
    const out = this._out;
    if (target < 0.3 && speed < 1.5) {
      out.steerAngle = 0;
      out.throttle = 0;
      out.brake = 1;
      out.handbrake = true;
      return out;
    }
    out.throttle = speed < target - 0.4 ? clamp((target - speed) / 3, 0.3, 1) : 0;
    out.brake = speed > target + 0.8 ? clamp((speed - target) / 4, 0.15, 1) : 0;
    out.handbrake = false;
    // Pure pursuit, as in drive().
    out.steerAngle = Math.atan2(2 * v.L * Math.sin(err), Math.max(4, Math.hypot(tx - v.x, tz - v.z)));
    return out;
  }

  // The cars to look out for are the traffic (rivals included) and then
  // `others`: list 0 and list 1. (Plain loops over these, so nothing new is
  // made each frame.)
  _list(k, traffic) {
    return k ? this.race.others : traffic.cars;
  }

  // Overtaking: something slower just ahead in our lane, and nothing coming
  // the other way for a good stretch: use the other side of the road until
  // it's well behind (or something comes the other way after all).
  _racePass(v, traffic, cruise) {
    const fx = Math.sin(v.heading);
    const fz = Math.cos(v.heading);
    const speed = v.speed;
    const self = this.race.self;
    if (this.passCar) {
      const c = this.passCar;
      const along = (c.x - v.x) * fx + (c.z - v.z) * fz;
      const gone = !traffic.cars.includes(c) && !this.race.others.includes(c);
      if (gone || along < -(8 + (c.type?.length ?? 4.6) / 2) || this._oncoming(v, traffic, 60)) this.passCar = null;
      else return true;
    }
    let ahead = null;
    let aheadAlong = Infinity;
    for (let k = 0; k < 2; k++) {
      const list = this._list(k, traffic);
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (c === self) continue;
        const rx = c.x - v.x;
        const rz = c.z - v.z;
        const along = rx * fx + rz * fz;
        if (along < 3 || along > 45 || along > aheadAlong || Math.abs(rx * fz - rz * fx) > 1.8) continue;
        const sameWay = !c.moving || Math.sin(c.yaw) * fx + Math.cos(c.yaw) * fz > 0.5;
        const cs = c.moving ? c.speed : 0;
        if (sameWay && cs < cruise - 2 && cs < speed + 2) {
          ahead = c;
          aheadAlong = along;
        }
      }
    }
    if (!ahead || this._oncoming(v, traffic, 150)) return false;
    // Nobody already alongside on the other side of the road.
    for (let k = 0; k < 2; k++) {
      const list = this._list(k, traffic);
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (c === self) continue;
        const rx = c.x - v.x;
        const rz = c.z - v.z;
        const along = rx * fx + rz * fz;
        const side = Math.abs(rx * fz - rz * fx);
        if (side > 2 && side < 6 && along > -7 && along < 12) return false;
      }
    }
    this.passCar = ahead;
    return true;
  }

  // Something coming the other way on the other side of the road within `reach` metres.
  _oncoming(v, traffic, reach) {
    const fx = Math.sin(v.heading);
    const fz = Math.cos(v.heading);
    for (let k = 0; k < 2; k++) {
      const list = this._list(k, traffic);
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (c === this.race.self || !c.moving || Math.sin(c.yaw) * fx + Math.cos(c.yaw) * fz > -0.5) continue;
        const rx = c.x - v.x;
        const rz = c.z - v.z;
        const along = rx * fx + rz * fz;
        if (along > -5 && along < reach && Math.abs(rx * fz - rz * fx) < 4) return true;
      }
    }
    return false;
  }

  // The speed that keeps a safe gap to whatever is ahead in our lane going our way.
  _raceFollow(v, traffic) {
    const fx = Math.sin(v.heading);
    const fz = Math.cos(v.heading);
    let target = Infinity;
    for (let k = 0; k < 2; k++) {
      const list = this._list(k, traffic);
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (c === this.race.self || c === this.passCar) continue;
        const rx = c.x - v.x;
        const rz = c.z - v.z;
        const along = rx * fx + rz * fz;
        if (along <= 0 || along > 60 || Math.abs(rx * fz - rz * fx) > 1.6) continue;
        if (c.moving && Math.sin(c.yaw) * fx + Math.cos(c.yaw) * fz < 0.5) continue;
        const gap = along - ((c.type?.length ?? 4.6) + (v.length ?? 4.6)) / 2;
        target = Math.min(target, (c.moving ? c.speed : 0) + Math.max(0, gap - 5) * 0.6);
      }
    }
    return target;
  }
}
