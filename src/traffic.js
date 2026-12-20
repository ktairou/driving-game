import { TrafficWheels, anyRim, rimFor } from "./car/rims.js";
import { TrafficLoads } from "./car/trims.js";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core";
import { clamp, lerp, mulberry32 } from "./noise.js";
import { inTown } from "./world/road.js";
import { parkingSlots } from "./world/parking.js";
import { laneOffset, lanesOf, widthShare } from "./world/motorway.js";
import { closedLane } from "./world/roadworks.js";
import { speedLimitAt } from "./world/trafficLights.js";
import { ISLANDS, ROAD_HALF_WIDTH, ROAD_SAMPLE_STEP } from "./world/layout.js";
import { fxKind } from "./car/carFx.js";
import { carBox, boxOverlap } from "./car/boxes.js";
import { passed } from "./world/roundabouts.js";

export const CAR_COLOURS = [
  [0.75, 0.05, 0.04], [0.92, 0.92, 0.9], [0.06, 0.06, 0.07], [0.1, 0.22, 0.55], [0.55, 0.57, 0.6],
  [0.85, 0.6, 0.08], [0.08, 0.35, 0.18], [0.45, 0.04, 0.1], [0.2, 0.42, 0.62], [0.95, 0.4, 0.05],
];

const DRAW_RANGE = 480; // cars further than this from the camera aren't drawn
// Motorway cars (below) that have wandered off, or are far from you, come
// back onto a motorway between these distances from the camera: out of sight,
// but on the stretch you're on, so it stays busy.
const MW_NEAR = 560;
const MW_FAR = 1800;
const MW_AWAY = 2200; // further than this from the camera counts as far
const MW_END = 220; // (metres) this near the end it's heading for, out of sight: back near you
const MW_JOIN = 380; // a car can join at the far end of a motorway this far from you (tiny by then)
const MW_ROOM = 60; // metres of motorway per car, at most (so a short one never jams)
// The cars on the other roads are kept near you too (see _backNearby): one
// further than LOCAL_AWAY from the camera comes back onto a road around you,
// out of sight but within LOCAL_FAR.
const LOCAL_AWAY = 1250;
const LOCAL_FAR = 1000;
const LOCAL_CELL = 250; // (metres: road samples are looked up by squares this size)
const LOCAL_ROOM = 120; // metres of road per car, at most (so a lone country road isn't jammed)
const END_SLOW = 55; // the last metres of a road that runs into another: slow to...
const END_SPEED = 8.5; // ...this (m/s), to turn onto it
const RING_SPEED = 9; // m/s round a roundabout
const GIVE_WAY = 18; // metres short of an arm's base (on the ring's middle line) a car waits to go on
// Turning from one road onto another, a car leaves the first this many
// samples before they meet and is on the other this many after, along a
// smooth curve between its two lanes (_turnOnto).
const TURN_K = 11;
const TURN_SPEED = 8; // m/s round it
const TURN_WAIT = 6; // seconds it gives way for at most (so nobody waits for ever)
const RING_LOOK = 34; // metres of ring before an arm that a car coming round may be on
const RING_OFF = 6; // samples round the ring from an arm's middle to where cars come on or go off
const wrapS = (road, s) => (road.closed ? ((s % road.count) + road.count) % road.count : clamp(s, 0, road.count - 1));
const UNPAINTED = [1, 1, 1]; // (a colour multiplies a vehicle's own colours: white leaves them be)

// Which vehicles drive about, and how common each one is. "more" ones only
// on the High graphics setting (each kind costs graphics memory). Parked
// ones are only the everyday kinds. (The garage's real cars come and go as
// well, a few at a time: trafficRotation.js.)
export const TRAFFIC_MIX = [
  { id: "sedan", weight: 3, parked: true },
  { id: "hatchback", weight: 3, parked: true },
  { id: "suv", weight: 2, parked: true },
  { id: "compact", weight: 2, parked: true },
  { id: "taxi", weight: 1.4, parked: true },
  { id: "citybus", weight: 0.7 },
  { id: "wagon", weight: 2, parked: true, more: true },
  { id: "pickup", weight: 1.4, parked: true, more: true },
  { id: "police", weight: 0.6, more: true },
  { id: "postvan", weight: 0.8, parked: true, more: true },
];

// Point and direction at a fractional sample position along a road.
function sampleRoad(road, s) {
  const n = road.count;
  let i0;
  let t;
  if (road.closed) {
    const w = ((s % n) + n) % n;
    i0 = Math.floor(w);
    t = w - i0;
  } else {
    const c = clamp(s, 0, n - 1.0001);
    i0 = Math.floor(c);
    t = c - i0;
  }
  const i1 = road.closed ? (i0 + 1) % n : Math.min(n - 1, i0 + 1);
  const a = road.points[i0];
  const b = road.points[i1];
  const x = lerp(a[0], b[0], t);
  const z = lerp(a[1], b[1], t);
  const y = lerp(road.heights[i0], road.heights[i1], t);
  const ta = road.tangents[i0];
  const tb = road.tangents[i1];
  const tx = lerp(ta[0], tb[0], t);
  const tz = lerp(ta[1], tb[1], t);
  const l = Math.hypot(tx, tz) || 1;
  const slope = (road.heights[i1] - road.heights[i0]) / ROAD_SAMPLE_STEP;
  return { x, y, z, tx: tx / l, tz: tz / l, slope };
}

// Cars driving round the roads by themselves, plus cars parked in towns.
// Each kind of vehicle is drawn as one instanced mesh.
//   types: [{ id, mesh, length, halfWidth, weight, parked, coloured, centreZ, tailLamps }]
export class Traffic {
  constructor(scene, world, types, quality) {
    this.world = world;
    this.rand = mulberry32(1234);
    this.cars = [];
    // (Motorways get many cars of their own, below: with only their share
    // of the rest they'd look empty.)
    this.motorways = world.network.roads.filter((r) => r.motorway);
    this.motorwayCars = this.motorways.length ? (quality.motorway ?? Math.round(quality.traffic * 0.4)) : 0;
    this.maxInstances = quality.traffic + quality.parked + this.motorwayCars + 4;
    this.fx = null; // brake lights and shadows (car/carFx.js), set by main.js
    this._m = new Matrix();
    this._q = new Quaternion();
    this._pos = new Vector3();
    this.types = [];
    this.rims = new TrafficWheels(scene, this.maxInstances);
    this.loads = new TrafficLoads(scene, this.maxInstances);
    this.hold = null; // { x, z, r }: moving cars wait outside this circle (a street race's start grid)
    for (const t of types) this.addType(t);

    // Junction lookup: which samples of a road lead onto a road that ends there.
    // (Never onto the way to a drag strip: traffic keeps off those.)
    this.junctionsByRoad = new Map();
    for (const j of world.network.junctions) {
      if (j.road.style === "drag" || j.road.volcano) continue;
      if (!this.junctionsByRoad.has(j.other)) this.junctionsByRoad.set(j.other, []);
      this.junctionsByRoad.get(j.other).push(j);
    }

    // Where slip roads (slips.js) leave and join each motorway.
    this.slipsByRoad = new Map();
    for (const m of world.network.merges) {
      if (!this.slipsByRoad.has(m.motorway)) this.slipsByRoad.set(m.motorway, []);
      this.slipsByRoad.get(m.motorway).push(m);
    }

    // Spread evenly along all the roads laid end to end, so long roads get
    // more cars than short ones and every road gets its share.
    // (Not round a roundabout: cars only go on one from its arms.)
    const roads = world.network.roads.filter((r) => r.style !== "drag" && !r.volcano && !r.ring && !r.slip);
    // Samples of the roads that aren't motorways, every 20 m, by square, for
    // bringing their cars back near you.
    this.localCells = new Map();
    for (const r of roads) {
      if (r.motorway) continue;
      for (let i = 2; i < r.count - 2; i += 4) {
        if (r.gone?.[i]) continue;
        const [x, z] = r.points[i];
        const key = `${Math.floor(x / LOCAL_CELL)},${Math.floor(z / LOCAL_CELL)}`;
        if (!this.localCells.has(key)) this.localCells.set(key, []);
        this.localCells.get(key).push([r, i]);
      }
    }
    this.localPool = [];
    const total = roads.reduce((sum, r) => sum + r.count - 1, 0);
    const gap = total / Math.max(1, quality.traffic);
    let along = this.rand() * gap;
    for (let k = 0; k < quality.traffic; k++, along += gap) {
      let s = along;
      const road = roads.find((r) => (s -= r.count - 1) < 0) ?? roads[roads.length - 1];
      let at = Math.min(road.count - 1, s + road.count - 1);
      // (Not under a roundabout: on its way out from it instead.)
      const arm = road.gone?.[Math.round(at)] ? road.rbArms.reduce((b, a) => (Math.abs(a.base - at) < Math.abs(b.base - at) ? a : b)) : null;
      if (arm) at = arm.base + arm.out * 2;
      this._addMoving(road, at, arm ? arm.out : this.rand() < 0.5 ? 1 : -1);
    }
    this._addParked(quality.parked);
    const motorways = this.motorways;
    const mwTotal = motorways.reduce((sum, r) => sum + r.count - 1, 0);
    for (let k = 0; k < this.motorwayCars; k++) {
      let s = ((k + 0.5) * mwTotal) / this.motorwayCars;
      const road = motorways.find((r) => (s -= r.count - 1) < 0) ?? motorways[motorways.length - 1];
      const car = this._addMoving(road, Math.min(road.count - 1, s + road.count - 1), this.rand() < 0.5 ? 1 : -1);
      // They turn off at the ends like anyone else, but once out of sight
      // they come back (see _backToMotorway).
      car.motorway = true;
      car.recheck = this.rand();
    }
  }

  // A motorway car that has turned off onto another road, or is far from
  // the camera, goes back onto a motorway: somewhere out of sight but near
  // (MW_NEAR to MW_FAR from the camera) if there's any motorway there, else
  // anywhere out of sight. Every other try is on the motorway nearest you
  // (a short one gets its share). Near either end it heads away from that
  // end, as if it had just joined (and there it may be a little nearer,
  // MW_JOIN: on a short motorway even its ends are in sight). Not within 40 m
  // of another car there, nor onto a motorway that already has its fill.
  _backToMotorway(car, cx, cz, anywhere = false) {
    const roads = this.motorways;
    const total = roads.reduce((sum, r) => sum + r.count, 0);
    let fallback = null;
    for (let tries = 0; tries < 16; tries++) {
      let road;
      if (this.nearMotorway && tries % 2 === 0) road = this.nearMotorway;
      else {
        let s = this.rand() * total;
        road = roads.find((r) => (s -= r.count) < 0) ?? roads[0];
      }
      const i = Math.round(10 + this.rand() * (road.count - 21));
      if (i < 10 || i > road.count - 11) continue;
      const fromStart = i * ROAD_SAMPLE_STEP;
      const fromEnd = (road.count - 1 - i) * ROAD_SAMPLE_STEP;
      const dir = fromStart < MW_END ? 1 : fromEnd < MW_END ? -1 : this.rand() < 0.5 ? 1 : -1;
      const [x, z] = road.points[i];
      const d = Math.hypot(x - cx, z - cz);
      const joining = fromStart < MW_END || fromEnd < MW_END;
      if (d < (joining ? MW_JOIN : MW_NEAR)) continue;
      let on = 0;
      let close = false;
      for (const o of this.cars) {
        if (o === car || !o.moving || o.road !== road) continue;
        on++;
        if (Math.abs(o.s - i) * ROAD_SAMPLE_STEP < 40) close = true;
      }
      if (close || on >= (road.count * ROAD_SAMPLE_STEP) / MW_ROOM) continue;
      if (d <= MW_FAR) return this._putOn(car, road, i, dir);
      fallback ??= [road, i, dir];
    }
    if (fallback && (anywhere || !car.road.motorway)) this._putOn(car, ...fallback);
  }

  // An ordinary car that has wandered far from you comes back onto a road
  // near you: out of sight but within LOCAL_FAR of the camera, either way
  // along it. Not within 40 m of another car, not onto a road that already
  // has its fill (LOCAL_ROOM), nor by a street race's start grid.
  _backNearby(car, cx, cz) {
    const pool = this.localPool;
    if (!pool.length) return;
    for (let tries = 0; tries < 12; tries++) {
      const [road, i] = pool[Math.floor(this.rand() * pool.length)];
      const [x, z] = road.points[i];
      if (Math.hypot(x - cx, z - cz) > LOCAL_FAR || !this.hidden({ x, z }, cx, cz)) continue;
      if (this.hold && Math.hypot(x - this.hold.x, z - this.hold.z) < this.hold.r + 60) continue;
      let on = 0;
      let close = false;
      for (const o of this.cars) {
        if (o === car) continue;
        if (Math.abs(o.x - x) < 40 && Math.abs(o.z - z) < 40) close = true;
        if (o.moving && o.road === road) on++;
      }
      if (close || on >= ((road.count - 1) * ROAD_SAMPLE_STEP) / LOCAL_ROOM) continue;
      this._putOn(car, road, i, this.rand() < 0.5 ? 1 : -1, car.cruise);
      return;
    }
  }

  _putOn(car, road, i, dir, speed = car.cruise * 1.5) {
    car.road = road;
    car.s = i;
    car.prevS = i;
    car.dir = dir;
    car.speed = speed; // (already going: on a motorway not crawling in a fast lane)
    car.stopTimer = 0;
    car.pullOver = 0;
    car.turn = null;
    car.nextDir = undefined;
    this._pickLane(car);
    this._place(car, 0);
    car.lane = car.laneTarget;
    // (No faster than the limit where it's put: through road works, say.)
    car.speed = Math.min(car.speed, speedLimitAt(car.x, car.z) / 3.6);
  }

  _colour() {
    return CAR_COLOURS[Math.floor(this.rand() * CAR_COLOURS.length)];
  }

  // Another kind of vehicle (e.g. the one you have just got out of).
  addType(t) {
    const type = { weight: 0, parked: false, coloured: false, ...t, count: 0 };
    type.matrices = new Float32Array(this.maxInstances * 16);
    type.mesh.thinInstanceSetBuffer("matrix", type.matrices, 16, false);
    if (type.coloured) {
      type.colours = new Float32Array(this.maxInstances * 4);
      type.mesh.thinInstanceSetBuffer("color", type.colours, 4, false);
    }
    type.mesh.thinInstanceCount = 0;
    type.mesh.alwaysSelectAsActiveMesh = true;
    type.mesh.receiveShadows = true;
    type.fx = fxKind({ lamps: t.tailLamps, length: t.length, halfWidth: t.halfWidth, centreZ: t.centreZ });
    this.types.push(type);
    return type;
  }

  type(id) {
    return this.types.find((t) => t.id === id);
  }

  // Whether a car is too far from the camera (cx, cz) to be drawn, with room
  // to spare: it can change kind there unseen (trafficRotation.js).
  hidden(car, cx, cz) {
    return Math.abs(car.x - cx) > DRAW_RANGE + 20 || Math.abs(car.z - cz) > DRAW_RANGE + 20;
  }

  // A car becomes another kind: `type`, or one picked as at the start.
  retype(car, type = null, rand = this.rand) {
    car.type = type ?? this._pickType(!car.moving, rand);
  }

  // Lets the racing cars of one kind each have their own colour from now on
  // (two of the same in a drag race). The colour multiplies the vehicle's own
  // colours; any others of that kind are drawn as they are.
  colourable(id) {
    const t = this.type(id);
    if (!t || t.colours) return;
    t.colours = new Float32Array(this.maxInstances * 4);
    t.mesh.thinInstanceSetBuffer("color", t.colours, 4, false);
  }

  _pickType(parked, rand = this.rand) {
    const list = this.types.filter((t) => t.weight > 0 && (!parked || t.parked));
    let r = rand() * list.reduce((s, t) => s + t.weight, 0);
    for (const t of list) if ((r -= t.weight) <= 0) return t;
    return list[0];
  }

  _addMoving(road, s, dir) {
    const car = {
      moving: true,
      road,
      s,
      dir,
      speed: 8,
      cruise: 13 + this.rand() * 8,
      lane: 0,
      stopTimer: 0,
      type: this._pickType(false),
      colour: this._colour(),
      laneIx: 0,
      x: 0,
      y: 0,
      z: 0,
      yaw: 0,
      pitch: 0,
    };
    this._pickLane(car);
    this._place(car, 0);
    car.lane = car.laneTarget;
    this.cars.push(car);
    return car;
  }

  // Which of a road's lanes a car keeps to: the faster it likes to go, the
  // nearer the middle (0 by the edge, the last one the fast lane). Round a
  // roundabout, the outer one.
  _pickLane(car) {
    const n = lanesOf(car.road);
    car.laneIx = car.road.ring ? 0 : clamp(Math.floor(((car.cruise - 13) / 8) * n), 0, n - 1);
  }

  // The lane it can really be in at sample s: out of one that's coned off
  // (into the next one: on a country road it's always lane 0), and in towns not in the one by the kerb, where cars park.
  _openLane(car, x, z) {
    const n = lanesOf(car.road);
    let k = Math.min(car.laneIx, n - 1);
    if (car.road.hws) {
      const shut = closedLane(car.road, car.s, car.dir);
      if (shut === k) k = shut === 0 ? 1 : k - 1;
      // (Turning off soon: in the slow lane. Else out of it where others are
      // coming on from a slip road.)
      if (car.exit) k = 0;
      else if (k === 0 && shut !== 1 && this._joiners(car)) k = 1;
    } else if (k === 0 && n > 2 && (inTown(x, z, 10) || closedLane(car.road, car.s, car.dir) === 0)) k = 1;
    return k;
  }

  _addParked(count) {
    // Along the kerb of each town's main street, in its parking slots
    // (parking.js: in Britain, not on the double yellow lines).
    const spots = [];
    for (const { town, x, side } of parkingSlots(this.world.network)) {
      const isl = ISLANDS.find((d) => d.id === town.island);
      const s = town.street;
      const px = x + (this.rand() - 0.5) * 6;
      // Against the kerb of the road as it really runs (near the ends of
      // a street it can curve a little off the straight line).
      const { road, index } = this.world.network.nearest(px, s.z);
      const [rx, rz] = road.points[index];
      if (Math.abs(rz - s.z) > 0.4) continue;
      const pz = rz + side * (ROAD_HALF_WIDTH - 1.05);
      if (!this.world.network.isNearMeeting(px, pz, 24)) spots.push({ isl, x: rx, z: pz, side });
    }
    for (let i = spots.length - 1; i > 0; i--) {
      const j = Math.floor(this.rand() * (i + 1));
      [spots[i], spots[j]] = [spots[j], spots[i]];
    }
    for (const sp of spots.slice(0, count)) {
      // Park facing the way traffic flows on that side of the road.
      const flowEast = (sp.isl.drive === "left") === (sp.side > 0);
      // (`kerb`: in a parking space, out of the lanes: navigation.js never
      // stops for one or goes round it.)
      this.addParked(sp.x, sp.z, flowEast ? Math.PI / 2 : -Math.PI / 2, this._colour(), this._pickType(true).id).kerb = true;
    }
  }

  addParked(x, z, yaw, colour, typeId) {
    const type = this.type(typeId) ?? this._pickType(true);
    const car = { moving: false, x, z, y: this.world.surfaceHeight(x, z), yaw, pitch: 0, colour, type };
    this.cars.push(car);
    return car;
  }

  remove(car) {
    this.cars = this.cars.filter((c) => c !== car);
  }

  // Moves cars driving within `r` of a point on along their road until
  // they're clear of it (so a start grid can be laid out there).
  clearAround(x, z, r) {
    for (const car of this.cars) {
      if (!car.moving || car.racing || car.rescue) continue;
      for (let k = 0; k < 20 && Math.hypot(car.x - x, car.z - z) < r; k++) {
        car.turn = null;
        car.prevS = car.s;
        car.s += (car.dir * 20) / ROAD_SAMPLE_STEP;
        this._handleEnds(car);
        this._place(car, 0);
      }
    }
  }

  // Lane: drive on the left in Britain, on the right everywhere else.
  _place(car, dt) {
    const p = sampleRoad(car.road, car.s);
    const dx = p.tx * car.dir;
    const dz = p.tz * car.dir;
    const island = this.world.islandAt(p.x, p.z);
    const drive = island ? island.def.drive : car.road.drive;
    // (Pulling over: 1.2 m nearer the kerb, short of where cars park.)
    const pulling = car.pullOver > 0;
    // (The middle of its own lane: see motorway.js.)
    const base = laneOffset(car.road, car.s, this._openLane(car, p.x, p.z));
    car.laneTarget = (drive === "left" ? -1 : 1) * (base + (pulling ? 1.2 : 0));
    car.lane = dt ? lerp(car.lane, car.laneTarget, 1 - Math.exp(-dt * (pulling ? 1.6 : 0.6))) : car.laneTarget;
    // right of travel = (dz, -dx)
    car.x = p.x + dz * car.lane;
    car.z = p.z - dx * car.lane;
    if (car.turn) return this._placeTurning(car, dt, p);
    car.y = p.y + 0.04;
    car.yaw = Math.atan2(dx, dz);
    car.pitch = -Math.atan(p.slope * car.dir);
    // (Over a junction's apron, where the road's own heights are not what is
    // drawn there (junctions.js): on the surface itself.)
    if (car.road.trims?.some(([a, b]) => car.s >= a - 1 && car.s <= b + 1)) {
      const w = this.world;
      const h = (d) => w.surfaceHeight(car.x + dx * d, car.z + dz * d, car.y + 1.5);
      car.y = h(0);
      car.pitch = -Math.atan((h(1.5) - h(-1.5)) / 3);
    }
  }

  // Turns from the road it's on onto `road`, going `dir` along it from sample
  // `s`: on that road from now on as far as everything else is concerned,
  // but driving a curve from where it is to its lane there.
  _turnOnto(car, road, s, dir) {
    const from = { x: car.x, z: car.z, yaw: car.yaw };
    car.road = road;
    car.s = s;
    car.prevS = s;
    car.dir = dir;
    car.waited = 0;
    this._pickLane(car);
    car.turn = null;
    this._place(car, 0);
    const gap = Math.hypot(car.x - from.x, car.z - from.z);
    if (gap < 1 || gap > 90) return;
    // A cubic curve, leaving the way it was going and arriving the way it will go.
    const r = gap * 0.42;
    car.turn = {
      p: [
        [from.x, from.z],
        [from.x + Math.sin(from.yaw) * r, from.z + Math.cos(from.yaw) * r],
        [car.x - Math.sin(car.yaw) * r, car.z - Math.cos(car.yaw) * r],
        [car.x, car.z],
      ],
      t: 0,
      len: gap * 1.12,
    };
    this._placeTurning(car, 0);
  }

  // On its curve from one road to the next: a step along it, then done.
  _placeTurning(car, dt) {
    const c = car.turn;
    c.t += (car.speed * dt) / c.len;
    if (c.t >= 1) {
      car.turn = null;
      this._place(car, 0);
      return;
    }
    const t = c.t;
    const u = 1 - t;
    const b = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    const d = [-3 * u * u, 3 * u * u - 6 * u * t, 6 * u * t - 3 * t * t, 3 * t * t];
    let dx = 0;
    let dz = 0;
    car.x = 0;
    car.z = 0;
    for (let k = 0; k < 4; k++) {
      car.x += b[k] * c.p[k][0];
      car.z += b[k] * c.p[k][1];
      dx += d[k] * c.p[k][0];
      dz += d[k] * c.p[k][1];
    }
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    car.yaw = Math.atan2(dx, dz);
    const h = (m) => this.world.surfaceHeight(car.x + dx * m, car.z + dz * m, car.y + 1.5);
    car.y = h(0);
    car.pitch = -Math.atan((h(1.5) - h(-1.5)) / 3);
  }

  // Whether the way onto (road, s) is clear for a car to turn: nobody else
  // moving near where it would cross and come out (or it has waited long enough).
  _turnClear(car, road, s) {
    if ((car.waited ?? 0) > TURN_WAIT) return true;
    const p = sampleRoad(road, s);
    const mx = (p.x + car.x) / 2;
    const mz = (p.z + car.z) / 2;
    // (You too, on the road there or coming up to it.)
    const me = this._player;
    const you = me && { x: me.x, z: me.z, y: me.y ?? car.y, yaw: Math.atan2(me.vx ?? 0, me.vz ?? 0), speed: Math.hypot(me.vx ?? 0, me.vz ?? 0), moving: true };
    if (you && you.speed < 1.5 && Math.abs(you.y - car.y) < 3 && Math.hypot(you.x - mx, you.z - mz) < 8) return false;
    for (const o of you ? [...this.cars, you] : this.cars) {
      if (o === car || !o.moving || o.speed < 1.5 || Math.abs(o.y - car.y) > 3) continue;
      if (o.road === car.road && o.dir === car.dir) continue; // (behind it, or gone on ahead)
      if (Math.hypot(o.x - mx, o.z - mz) > 34) continue;
      // Where it will be over the next moments: near the middle of the turn?
      const vx = Math.sin(o.yaw) * o.speed;
      const vz = Math.cos(o.yaw) * o.speed;
      const t = clamp(((mx - o.x) * vx + (mz - o.z) * vz) / (o.speed * o.speed), 0, 3);
      if (Math.hypot(o.x + vx * t - mx, o.z + vz * t - mz) < 11) return false;
    }
    return true;
  }

  // How sharply the road bends over the next stretch (radians per metre).
  _bend(car) {
    const a = sampleRoad(car.road, car.s);
    const b = sampleRoad(car.road, car.s + car.dir * 15);
    const d = Math.abs(Math.atan2(a.tx * b.tz - a.tz * b.tx, a.tx * b.tx + a.tz * b.tz));
    return d / 30;
  }

  update(dt, player, camera) {
    this._player = player;
    // A car you swapped out of is left where you stopped, maybe in the middle
    // of the road. Once you're well away it gets towed, so it can't hold
    // traffic up for ever.
    if (player) {
      const towed = this.cars.filter((c) => c.abandoned && Math.hypot(c.x - player.x, c.z - player.z) > 200);
      if (towed.length) this.cars = this.cars.filter((c) => !towed.includes(c));
    }
    // (Cars in a race are driven by the race, race.js and streetRace.js, and
    // the road service truck by rescue.js.)
    const moving = this.cars.filter((c) => c.moving && !c.racing && !c.rescue);
    // About once a second each, motorway cars that have wandered off or are
    // far away come back near you (out of sight).
    const camX = camera.globalPosition.x;
    const camZ = camera.globalPosition.z;
    // (Once a second: the samples of the other roads around you, and the
    // motorway nearest you, if any is within MW_FAR.)
    if ((this.nearTimer = (this.nearTimer ?? 0) - dt) <= 0) {
      this.nearTimer = 1;
      const pool = [];
      const gx = Math.floor(camX / LOCAL_CELL);
      const gz = Math.floor(camZ / LOCAL_CELL);
      const reach = Math.ceil(LOCAL_FAR / LOCAL_CELL);
      for (let a = -reach; a <= reach; a++) {
        for (let b = -reach; b <= reach; b++) {
          const list = this.localCells.get(`${gx + a},${gz + b}`);
          if (list) for (const e of list) pool.push(e);
        }
      }
      this.localPool = pool;
      let best = null;
      let bestD = MW_FAR;
      for (const r of this.motorways) {
        for (let i = 0; i < r.count; i += 10) {
          const d = Math.hypot(r.points[i][0] - camX, r.points[i][1] - camZ);
          if (d < bestD) {
            bestD = d;
            best = r;
          }
        }
      }
      this.nearMotorway = best;
    }
    // About once a second each: a car on the other roads that is far away
    // comes back near you (out of sight), and a motorway car onto a motorway.
    for (const car of moving) {
      if ((car.recheck = (car.recheck ?? 0) - dt) > 0) continue;
      car.recheck = 1;
      const d = Math.hypot(car.x - camX, car.z - camZ);
      if (!car.motorway) {
        if (d > LOCAL_AWAY) this._backNearby(car, camX, camZ);
        continue;
      }
      // (Near the end of its motorway, out of sight: it would only queue to
      // merge there, so it comes back too.)
      const toEnd = car.road.motorway ? (car.dir > 0 ? car.road.count - 1 - car.s : car.s) * ROAD_SAMPLE_STEP : Infinity;
      if ((!car.road.motorway && d > DRAW_RANGE) || d > MW_AWAY || (toEnd < MW_END && d > DRAW_RANGE)) this._backToMotorway(car, camX, camZ, true);
    }
    for (const car of moving) {
      // Target speed: cruising, slower in towns and on bends.
      // (On a motorway, much faster: up to the speed limit in the fast lane.)
      let target = inTown(car.x, car.z, 10) ? 9 : car.cruise * (1 + 0.85 * widthShare(car.road, car.s));
      const bend = this._bend(car);
      if (bend > 0.001) target = Math.min(target, Math.sqrt(3.5 / bend));
      if (car.turn) target = Math.min(target, TURN_SPEED);
      if (car.holding) {
        // (Giving way before turning: _handleEnds.)
        car.waited = (car.waited ?? 0) + dt;
        target = 0;
      }
      // Keep a gap to anything ahead in the same lane, including the player.
      const fx = Math.sin(car.yaw);
      const fz = Math.cos(car.yaw);
      // Wait short of a start grid that's in use.
      if (this.hold) {
        const hx = this.hold.x - car.x;
        const hz = this.hold.z - car.z;
        const d = Math.hypot(hx, hz);
        if (d < this.hold.r + 50 && hx * fx + hz * fz > 0) target = Math.min(target, Math.max(0, (d - this.hold.r) * 0.5));
      }
      // Where a motorway narrows, its lanes run together: anyone in the
      // next lane counts as ahead too, so they merge in turn.
      // (Likewise where a lane is closed for road works.)
      const merging = (car.road.hws && widthShare(car.road, car.s) < 0.98) || closedLane(car.road, car.s, car.dir) >= 0;
      // The gap is bumper to bumper, so long buses keep their distance too.
      // (Looking further ahead the faster it goes: at motorway speed it needs
      // room to stop for a queue, or a car stopped in the lane.)
      const look = Math.max(36, 16 + car.speed * 3);
      const ahead = (ox, oz, r, length) => {
        if (merging || Math.abs(car.lane - (car.laneTarget ?? car.lane)) > 1.2) r += 2; // (or changing lanes)
        const rx = ox - car.x;
        const rz = oz - car.z;
        const along = rx * fx + rz * fz;
        const side = Math.abs(rx * fz - rz * fx);
        return along > 0 && along < look && side < r ? along - (car.type.length + length) / 2 : Infinity;
      };
      let gap = Infinity;
      // Only queue behind cars going the same way (or parked in the lane).
      for (const o of this.cars) {
        if (Math.abs(o.x - car.x) > look + 12 || Math.abs(o.z - car.z) > look + 12) continue; // (too far to matter)
        if (o === car || Math.abs(o.y - car.y) > 3) continue; // (not on a bridge above or a road below)
        if (o.moving && Math.sin(o.yaw) * fx + Math.cos(o.yaw) * fz < 0.5) continue;
        gap = Math.min(gap, ahead(o.x, o.z, 1.5, o.type.length));
      }
      if (player && Math.abs((player.y ?? car.y) - car.y) < 3) {
        // You: your middle and both ends (a car at an angle, or half in the
        // lane, is seen by whichever end sticks out into its way).
        const pl = player.length ?? 0.6;
        const hx = Math.sin(player.heading ?? 0) * pl * 0.45;
        const hz = Math.cos(player.heading ?? 0) * pl * 0.45;
        for (const k of [0, 1, -1]) gap = Math.min(gap, ahead(player.x + hx * k, player.z + hz * k, 2.2, k ? 0 : pl));
      }
      if (gap < 24) target = Math.min(target, Math.max(0, (gap - 2.4) * 0.8));
      // (No faster than it could stop from in the gap, braking gently.)
      if (gap < look) target = Math.min(target, Math.sqrt(2 * 5 * Math.max(0, gap - 2.4)));
      // Keep to the speed limit, and wait at red lights.
      target = Math.min(target, speedLimitAt(car.x, car.z) / 3.6);
      // (And a lower one coming up, road works say, slowed for in time:
      // looked for in the lane it's in, as far ahead as a motorway car
      // needs to get down to a works limit.)
      {
        const rd = car.road;
        const n = rd.count;
        const k0 = Math.max(0, Math.min(n - 1, Math.round(car.s)));
        const [px, pz] = rd.points[k0];
        const [qx, qz] = rd.tangents[k0];
        const lat = (car.x - px) * qz - (car.z - pz) * qx; // how far right of the middle line
        for (let d = 20; d <= (car.motorway ? 240 : 120); d += 20) {
          let i = Math.round(car.s + (car.dir * d) / ROAD_SAMPLE_STEP);
          if (rd.closed) i = ((i % n) + n) % n;
          else if (i < 0 || i >= n) break;
          const [tx, tz] = rd.tangents[i];
          const lim = speedLimitAt(rd.points[i][0] + tz * lat, rd.points[i][1] - tx * lat) / 3.6;
          if (lim < target) target = Math.min(target, Math.sqrt(lim * lim + 2 * 2.5 * d));
        }
      }
      // Round a roundabout, steadily; coming up to one, slowing, and giving
      // way to anyone coming round.
      if (car.road.ring) target = Math.min(target, RING_SPEED, this._rbRound(car));
      else if (car.road.rbArms) target = Math.min(target, this._rbEntry(car));
      // (Waiting for room to join a motorway: not past the end of its lane.)
      if (car.joinBy && car.road.slip) target = Math.min(target, Math.max(3, (car.joinBy - car.s) * ROAD_SAMPLE_STEP * 0.35));
      // Speeding up along a slip road onto one.
      else if (car.road.slip?.on && car.s > car.road.slip.gore - 15) target = Math.min(Math.max(target, 22), speedLimitAt(car.x, car.z) / 3.6, gap < look ? Math.sqrt(10 * Math.max(0, gap - 2.4)) : Infinity);
      // Slow for the end of a road that runs into another (to turn onto it).
      if (!car.road.closed) {
        const left = (car.dir > 0 ? car.road.count - 1 - car.s : car.s) * ROAD_SAMPLE_STEP - TURN_K * ROAD_SAMPLE_STEP;
        if (left < END_SLOW && this.endJoins(car.road, car.dir > 0)) target = Math.min(target, END_SPEED + left * 0.1);
      }
      const stop = this.lights ? this.lights.stopDistance(car) : Infinity;
      if (stop < 70) target = Math.min(target, Math.max(0, (stop - 0.5) * 0.6));
      if (car.stopTimer > 0) {
        car.stopTimer -= dt;
        target = 0;
      }
      // Hooted at: pull over towards the kerb and crawl for a few seconds.
      if (car.pullOver > 0) {
        car.pullOver -= dt;
        target = Math.min(target, 4);
      }
      // Brake lights while slowing hard or held at a stop, kept on a moment so
      // they don't flicker as the wanted speed wobbles.
      car.brakeHold = car.speed > target + 0.8 || (target < 0.3 && car.speed < 2) ? 0.5 : Math.max(0, (car.brakeHold ?? 0) - dt);
      const rate = car.speed < target ? 2.6 : 7;
      car.speed = car.speed + clamp(target - car.speed, -rate * dt, rate * dt);

      car.prevS = car.s;
      car.prevRoad = car.road;
      // (On a curve onto it, it isn't moving along the road yet.)
      if (!car.turn) {
        car.s += (car.dir * car.speed * dt) / ROAD_SAMPLE_STEP;
        this._handleEnds(car);
      }
      this._place(car, dt);
    }

    // Draw the nearby ones (each with its shadow and, when slowing, brake lights).
    const cx = camera.globalPosition.x;
    const cz = camera.globalPosition.z;
    const m = this._m;
    const q = this._q;
    const pos = this._pos;
    for (const t of this.types) t.count = 0;
    this.rims.begin();
    this.loads.begin();
    for (const car of this.cars) {
      const t = car.type;
      if (t.count >= this.maxInstances) continue;
      if (Math.abs(car.x - cx) > DRAW_RANGE || Math.abs(car.z - cz) > DRAW_RANGE) continue;
      Quaternion.RotationYawPitchRollToRef(car.yaw, car.pitch, 0, q);
      pos.set(car.x, car.y, car.z);
      Matrix.ComposeToRef(Vector3.OneReadOnly, q, pos, m);
      // (Drawn by something else: the elf's present, main.js.)
      if (car.unseen) {
        this.fx?.add(m, t.fx, false);
        continue;
      }
      m.copyToArray(t.matrices, t.count * 16);
      if (t.wheels) this._wheels(car, t, m, dt);
      if (t.colours) {
        const o = t.count * 4;
        const c = t.coloured || car.racing ? car.colour : UNPAINTED;
        t.colours[o] = c[0];
        t.colours[o + 1] = c[1];
        t.colours[o + 2] = c[2];
        t.colours[o + 3] = 1;
      }
      t.count++;
      this.fx?.add(m, t.fx, car.moving && car.brakeHold > 0);
    }
    for (const t of this.types) {
      t.mesh.thinInstanceCount = t.count;
      // (A kind with none in sight is switched off: drawn with none, it would
      // still cost something every frame, and in every shadow cascade.)
      t.mesh.setEnabled(t.count > 0);
      t.mesh.thinInstanceBufferUpdated("matrix");
      if (t.colours) t.mesh.thinInstanceBufferUpdated("color");
      // (Babylon only looks for each car's colour once, and not while there
      // are none to draw: told to look again at the first one.)
      if (t.colours && t.count && !t.tinted) {
        t.tinted = true;
        t.mesh._markSubMeshesAsAttributesDirty();
      }
    }
    this.rims.end();
    this.loads.end();
  }

  // Its wheels: a design of its own, turning at its speed and steering the
  // way it's going round. (One you left somewhere keeps yours.)
  _wheels(car, t, m, dt) {
    if (car.rimOf !== t) {
      car.rimOf = t;
      car.rim = car.abandoned || car.gold ? rimFor(t.id) : anyRim(t.id, Math.random);
      car.load = car.abandoned ? t.carry?.own ?? null : car.racing ? null : this.loads.pick(t.carry);
      car.roll = 0;
      car.steer = 0;
      car.lastYaw = car.yaw;
    }
    const v = car.speed || 0;
    if (dt > 0 && v > 0.1) {
      car.roll = (car.roll + (v * dt) / t.wheels[0].r) % (Math.PI * 2);
      const turned = Math.atan2(Math.sin(car.yaw - car.lastYaw), Math.cos(car.yaw - car.lastYaw));
      const want = clamp(Math.atan((2.6 * turned) / (v * dt)), -0.6, 0.6);
      car.steer += (want - car.steer) * Math.min(1, dt * 8);
    }
    car.lastYaw = car.yaw;
    this.rims.add(car.rim, m, t.wheels, car.roll, car.steer);
    if (car.load && !car.racing) this.loads.add(car.load, m, t.carry);
  }

  // Whether a road's end (its last sample if `atEnd`, else its first) joins another road.
  endJoins(road, atEnd) {
    road._joins ??= [0, road.count - 1].map((e) => this.world.network.junctions.some((j) => j.road === road && j.end === e));
    return road._joins[atEnd ? 1 : 0];
  }

  // The fastest a car on a roundabout's arm may go: slowing as it comes up
  // to the ring, and waiting short of it while anyone coming round is near.
  _rbEntry(car) {
    let target = Infinity;
    for (const a of car.road.rbArms) {
      if (car.dir !== -a.out) continue;
      const n = car.road.count;
      const left = this._toBase(car, a);
      if (left < 0 || left > 60) continue;
      target = Math.min(target, END_SPEED + left * 0.1);
      // (Past the line it carries on: those coming round wait for it, _rbRound.)
      if (left > GIVE_WAY + 25 || left < GIVE_WAY - 2) continue;
      const ring = a.rb.ring;
      const m = ring.count;
      const busy = this.cars.some((o) => {
        if (!o.moving || o.road !== ring) return false;
        const before = ((((a.k - o.s) * ring.oneWay) % m) + m) % m;
        return before * ROAD_SAMPLE_STEP < RING_LOOK || Math.hypot(o.x - a.x, o.z - a.z) < 9;
      });
      if (busy) target = Math.min(target, Math.max(0, (left - GIVE_WAY) * 0.6));
    }
    return target;
  }

  // Metres a car on an arm has still to go to the arm's base (negative past it).
  _toBase(car, a) {
    const n = car.road.count;
    let left = (a.base - car.s) * car.dir;
    if (car.road.closed) left = ((((left + n / 2) % n) + n) % n) - n / 2;
    return left * ROAD_SAMPLE_STEP;
  }

  // The fastest a car going round may go: stopping short of an arm where a
  // car has already crossed the give-way line to come on.
  _rbRound(car) {
    const ring = car.road;
    const m = ring.count;
    let target = Infinity;
    for (const a of ring.ring.arms) {
      const ahead = (((((a.k - car.s) * car.dir) % m) + m) % m) * ROAD_SAMPLE_STEP;
      if (ahead > 24) continue;
      const coming = this.cars.some((o) => o.moving && o.road === a.road && o.dir === -a.out && this._toBase(o, a) < GIVE_WAY - 2 && this._toBase(o, a) > -1);
      if (coming) target = Math.min(target, Math.max(0, (ahead - 14) * 0.6));
    }
    return target;
  }

  // Onto a roundabout's ring at the end of an arm (off again at the arm it
  // picked), or off it.
  _roundabout(car) {
    const road = car.road;
    const prev = car.prevS ?? car.s;
    let to = null;
    if (road.ring) {
      const ex = car.rbExit ?? (car.rbExit = road.ring.arms[Math.floor(this.rand() * road.ring.arms.length)]);
      const m = road.count;
      const off = (((ex.k - car.dir * RING_OFF) % m) + m) % m;
      if (passed(road, prev, car.s, off, car.dir)) to = [ex.road, ex.base + ex.out * TURN_K, ex.out, null];
    } else {
      for (const a of road.rbArms ?? []) {
        if (car.dir !== -a.out || !passed(road, prev, car.s, wrapS(road, a.base + a.out * (TURN_K - 2)), car.dir)) continue;
        const others = a.rb.arms.filter((b) => b !== a);
        const ring = a.rb.ring;
        to = [ring, wrapS(ring, a.k + ring.oneWay * RING_OFF), ring.oneWay, others[Math.floor(this.rand() * others.length)]];
        break;
      }
    }
    if (!to) return false;
    car.rbExit = to[3];
    this._turnOnto(car, to[0], wrapS(to[0], to[1]), to[2]);
    return true;
  }

  // Whether a slip road joins a little way ahead with anyone on it.
  _joiners(car) {
    for (const m of this.slipsByRoad.get(car.road) ?? []) {
      if (!m.on || m.dir !== car.dir) continue;
      const left = (m.at - car.s) * car.dir * ROAD_SAMPLE_STEP;
      if (left < 0 || left > 330) continue;
      if (this.cars.some((o) => o.moving && o.road === m.road)) return true;
    }
    return false;
  }

  // Onto a motorway from a slip road's extra lane, once there's room in the
  // slow lane, or off a motorway's slow lane onto a slip road. Both run side
  // by side there, so it just carries on, easing across into its new lane.
  _slipRoads(car) {
    const road = car.road;
    if (road.slip?.on) {
      const { gore, w, beside, motorway, dir } = road.slip;
      const last = w.length - 1;
      const i = Math.min(last, Math.round(car.s));
      if (i < gore + 8) return false;
      // (Room: nobody in the slow lane just ahead, beside or catching up.)
      const s = beside[i] + (car.s - i) * dir;
      const tight = i > last - 16;
      const blocked = this.cars.some((o) => {
        if (!o.moving || o.road !== motorway || o.dir !== dir || Math.abs(o.lane) < laneOffset(motorway, s, 0) - 2.6) return false;
        const ahead = (o.s - s) * dir * ROAD_SAMPLE_STEP;
        return ahead > -(tight ? 7 : 10) - Math.max(0, o.speed - car.speed) * (tight ? 1 : 2.5) && ahead < 9;
      });
      if (blocked && i < last - 2) {
        car.joinBy = last - 6;
        return false;
      }
      const sign = road.drive === "left" ? -1 : 1;
      car.lane = sign * (w[i] + car.lane * sign);
      car.road = motorway;
      car.s = s;
      car.prevS = s;
      car.dir = dir;
      car.joinBy = undefined;
      this._pickLane(car);
      return true;
    }
    const list = this.slipsByRoad.get(road);
    if (!list) return false;
    for (const m of list) {
      if (m.on || m.dir !== car.dir) continue;
      const { w, beside } = m.road.slip;
      // (Where the extra lane is fully there, and where a car should have
      // made up its mind, 300 m before.)
      const full = w.length - 1 - 24;
      const to = (beside[full] - car.s) * car.dir * ROAD_SAMPLE_STEP;
      if (to > 300 || to < -30) continue;
      if (car.exitFor !== m) {
        car.exitFor = m;
        car.exit = to > 120 && this.rand() < 0.3 ? m : null;
      }
      if (car.exit !== m || to > 0) return false;
      car.exit = null;
      const sign = road.drive === "left" ? -1 : 1;
      const now = car.lane * sign; // (metres out from the motorway's middle)
      if (now < laneOffset(road, car.s, 0) - 1) return false; // (it never got across: carries on)
      let i = full;
      while (i > m.road.slip.gore && (beside[i] - car.s) * car.dir < 0) i--;
      car.lane = sign * (now - w[i]);
      car.road = m.road;
      car.s = i;
      car.prevS = i;
      car.dir = -1;
      this._pickLane(car);
      return true;
    }
    return false;
  }

  _handleEnds(car) {
    car.holding = false;
    if (this._slipRoads(car)) return;
    if (car.road.slip?.on && car.dir > 0) return;
    if (this._roundabout(car)) return;
    const road = car.road;
    const n = road.count;
    const prev = car.prevS ?? car.s;
    // Maybe turn off onto a road that starts or ends at a junction coming up.
    const list = this.junctionsByRoad.get(road);
    if (list) {
      const w = road.closed ? ((car.s % n) + n) % n : car.s;
      const pw = road.closed ? ((prev % n) + n) % n : prev;
      for (const j of list) {
        if (j.oneWay === "out") continue; // (a slip road that only comes in here)
        const at = wrapS(road, j.at - car.dir * TURN_K);
        const crossed = car.dir > 0 ? pw < at && w >= at : pw > at && w <= at;
        if (!crossed || this.rand() >= 0.35) continue;
        const dir = j.end === 0 ? 1 : -1;
        const s = wrapS(j.road, j.end + dir * Math.min(TURN_K + 1, j.road.count - 2));
        // (Somebody coming the other way: carry on instead.)
        if (!this._turnClear(car, j.road, s)) continue;
        this._turnOnto(car, j.road, s, dir);
        return;
      }
    }
    if (road.closed) return;
    // Coming to the end of an open road: onto the road it joins there.
    const atStart = car.dir < 0;
    const stop = atStart ? Math.min(TURN_K, n - 1) : Math.max(0, n - 1 - TURN_K);
    if (atStart ? car.s > stop : car.s < stop) return;
    const j = this.world.network.junctions.find((jj) => jj.road === road && jj.end === (atStart ? 0 : n - 1));
    if (!j) {
      if (car.s >= 0 && car.s <= n - 1) return;
      car.dir = -car.dir;
      car.s = clamp(car.s, 0, n - 1);
      return;
    }
    // (Which way: picked once, as it gets there; then it waits for a gap.)
    car.nextDir ??= this.rand() < 0.5 ? 1 : -1;
    const o = j.other;
    let s = j.at + car.nextDir * (TURN_K + 1);
    if (!o.closed && (s < 1 || s > o.count - 2)) {
      car.nextDir = -car.nextDir;
      s = j.at + car.nextDir * (TURN_K + 1);
    }
    s = wrapS(o, s);
    if (!this._turnClear(car, o, s)) {
      car.s = stop;
      car.holding = true;
      return;
    }
    const dir = car.nextDir;
    car.nextDir = undefined;
    this._turnOnto(car, o, s, dir);
  }

  // A horn from (x, z), facing `heading`: the nearest car ahead going the same
  // way pulls over for a few seconds. Returns that car, if any.
  honk(x, z, heading) {
    const fx = Math.sin(heading);
    const fz = Math.cos(heading);
    let best = null;
    let bestAlong = 45;
    for (const c of this.cars) {
      if (!c.moving) continue;
      const rx = c.x - x;
      const rz = c.z - z;
      const along = rx * fx + rz * fz;
      if (along < 2 || along > bestAlong || Math.abs(rx * fz - rz * fx) > 3) continue;
      if (Math.sin(c.yaw) * fx + Math.cos(c.yaw) * fz < 0.7) continue;
      best = c;
      bestAlong = along;
    }
    if (best) best.pullOver = 4;
    return best;
  }

  // Any moving car that drove into you this frame goes back to where it was
  // and stops (cars are moved after you, so otherwise it would end the frame
  // inside you and shove you along next frame).
  keepOff(you) {
    const me = carBox(you.x, you.z, you.heading, you.box.hl, you.box.hw, you.box.off);
    for (const car of this.cars) {
      if (!car.moving || car.racing || car.prevS === undefined) continue;
      if (Math.abs(car.x - you.x) > 14 || Math.abs(car.z - you.z) > 14 || Math.abs(car.y - you.y) > 3) continue;
      if (!boxOverlap(me, carBox(car.x, car.z, car.yaw, car.type.length / 2, car.type.halfWidth))) continue;
      if (car.road === car.prevRoad && !car.turn) {
        car.s = car.prevS;
        this._place(car, 0);
      }
      car.speed = 0;
      car.stopTimer = Math.max(car.stopTimer ?? 0, 2.5);
    }
  }

  // Circles other things should bump into: a row of them along each vehicle.
  colliders() {
    const out = [];
    for (const c of this.cars) {
      const fx = Math.sin(c.yaw);
      const fz = Math.cos(c.yaw);
      const { length, halfWidth } = c.type;
      const r = halfWidth * 0.95;
      const reach = Math.max(0, length / 2 - r);
      const n = Math.max(2, Math.ceil((2 * reach) / (r * 1.4)) + 1);
      for (let i = 0; i < n; i++) {
        const off = -reach + (2 * reach * i) / (n - 1);
        out.push({ x: c.x + fx * off, z: c.z + fz * off, r, car: c });
      }
    }
    return out;
  }

  // The vehicle nearest (x, z), measured to its side, so you can get into
  // a bus from its door rather than only from its middle.
  nearest(x, z, within) {
    let best = null;
    let bestD = within;
    for (const c of this.cars) {
      if (c.rescue) continue; // (the road service truck isn't yours to take)
      const fx = Math.sin(c.yaw);
      const fz = Math.cos(c.yaw);
      const reach = Math.max(0, c.type.length / 2 - 1.5);
      const along = Math.max(-reach, Math.min(reach, (x - c.x) * fx + (z - c.z) * fz));
      const d = Math.hypot(c.x + fx * along - x, c.z + fz * along - z) - (c.type.halfWidth - 1);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    return best;
  }
}
