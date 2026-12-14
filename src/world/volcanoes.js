import { Color3, Color4, DynamicTexture, Matrix, MeshBuilder, ParticleSystem, Vector3, Vector4, VertexBuffer } from "@babylonjs/core";
import { PBRCustomMaterial } from "@babylonjs/materials/custom/pbrCustomMaterial";
import { GeometryBuilder } from "../geom.js";
import { clamp, createNoise2D, lerp, mulberry32, smoothstep } from "../noise.js";
import { VOLCANOES, VOLCANO } from "./layout.js";
import { plainMaterial, rgb } from "./materials.js";

// The volcanoes (layout.js VOLCANOES; volcanoGround.js shapes the land). Come
// close and one wakes up: the ground shakes, then it erupts. Ash pours up, a
// fountain of sparks and glowing rocks flies out, and lava runs down its sides
// and spreads over the ground and the road round it. Drive away, and it calms
// down; the lava cools to black rock, and it sleeps for a while. If the lava
// or a flying rock catches you, you're stuck till help comes (volcanoRescue.js).
//
// How the lava spreads is worked out once for each volcano: for every spot on
// a grid, how many seconds after the eruption starts it gets there (it runs
// fast down the gullies, slowly on the flat, and not uphill). The lava is one
// mesh lying on the ground, and its shader only shows the parts reached so far.

const WAKE = 330; // it wakes when you're this near its middle
const CALM = 470; // ...and calms down once you're this far off
const RUMBLE = 7; // seconds of shaking before it erupts
const LONGEST = 80; // seconds it erupts for at most
const SPREAD = 46; // the lava spreads for this long
const COOL = 26; // seconds to cool to black rock
const SLEEP = 100; // then it sleeps for at least this long
const CELL = 3.5; // metres between the lava grid's points
const REACH = 205; // how far out the grid goes
const SINK = 0.9; // seconds in hot lava before you're stuck in it
const ROCK_HIT = 2.1; // a rock lands this near the middle of your car: it has hit you
const AIMED = 0.16; // this many of the rocks come down near you

export function planVolcanoes(world) {
  for (const v of VOLCANOES) {
    v.def = world.islandById(v.island).def;
    v.top = v.h + VOLCANO.height;
    (world.clearAreas ??= []).push({ x: v.x, z: v.z, r: VOLCANO.level + 6 });
    v.road_ = world.network.roads.find((r) => r.volcano === v);
    // Where you're driven to see it, and where you're put down if the lava
    // catches you: a little way along its road.
    const r = v.road_;
    const i = 22;
    const [px, pz] = r.points[i];
    const [tx, tz] = r.tangents[i];
    const lane = (v.def.drive === "left" ? -1 : 1) * 2.9;
    v.spot = { x: px + tz * lane, z: pz - tx * lane, heading: Math.atan2(tx, tz), y: r.heights[i], roadX: px, roadZ: pz };
  }
  return VOLCANOES;
}

// When the lava reaches each point of the grid round a volcano.
function spread(world, v) {
  const n = Math.round((2 * REACH) / CELL) + 1;
  const at = (i, j) => [v.x - REACH + i * CELL, v.z - REACH + j * CELL];
  const ground = new Float32Array(n * n);
  const speed = new Float32Array(n * n);
  const wander = createNoise2D(v.x * 7 + v.z);
  const road = v.road_;
  const others = world.network.roads.filter((r) => r !== road && r.points.some(([x, z]) => Math.hypot(x - v.x, z - v.z) < REACH + 40));
  // (Nor over the other roads, nor the start of its own, where you're put back.)
  const keepOff = [...road.points.slice(0, 34).filter((_, i) => i % 4 === 0).map(([x, z]) => [x, z, 24])].concat(others.flatMap((r) => r.points.filter((_, i) => i % 4 === 0).map(([x, z]) => [x, z, (r.hw ?? 13.5) + 14])));
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const [x, z] = at(i, j);
      const k = j * n + i;
      const r = Math.hypot(x - v.x, z - v.z);
      ground[k] = world.surfaceHeight(x, z);
      if (r > REACH || ground[k] < -1.5 || keepOff.some(([a, b, w]) => Math.hypot(a - x, b - z) < w)) continue;
      // Tongues: some ways down it runs fast, others hardly at all.
      const a = Math.atan2(z - v.z, x - v.x);
      const tongue = smoothstep(-0.12, 0.42, wander(Math.cos(a) * 1.7 + r / 420, Math.sin(a) * 1.7 - r / 500) + wander(x / 26, z / 26) * 0.22);
      speed[k] = lerp(r < VOLCANO.cone ? 0.07 : 0.3, 1.25, tongue) * (r < VOLCANO.cone ? 13 : lerp(8, 1.6, smoothstep(VOLCANO.cone, REACH - 8, r)));
    }
  }
  // Outwards from the crater, the soonest first (Dijkstra's way, on a heap).
  const time = new Float32Array(n * n).fill(1e6);
  const heap = [];
  const push = (t, k) => {
    heap.push([t, k]);
    for (let c = heap.length - 1; c > 0; ) {
      const p = (c - 1) >> 1;
      if (heap[p][0] <= heap[c][0]) break;
      [heap[p], heap[c]] = [heap[c], heap[p]];
      c = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      for (let p = 0; ; ) {
        let c = 2 * p + 1;
        if (c >= heap.length) break;
        if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
        if (heap[p][0] <= heap[c][0]) break;
        [heap[p], heap[c]] = [heap[c], heap[p]];
        p = c;
      }
    }
    return top;
  };
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const [x, z] = at(i, j);
      if (Math.hypot(x - v.x, z - v.z) > VOLCANO.rim - 3) continue;
      time[j * n + i] = 0;
      push(0, j * n + i);
    }
  }
  while (heap.length) {
    const [t, k] = pop();
    if (t > time[k] || t > SPREAD) continue;
    const i = k % n;
    const j = (k - i) / n;
    for (let b = -1; b <= 1; b++) {
      for (let a = -1; a <= 1; a++) {
        if ((!a && !b) || i + a < 0 || j + b < 0 || i + a >= n || j + b >= n) continue;
        const q = k + b * n + a;
        if (!speed[q]) continue;
        const d = CELL * Math.hypot(a, b);
        // (Down: faster. Up: hardly. The crater's rim doesn't count.)
        const drop = (ground[k] - ground[q]) / d;
        const inside = time[k] === 0;
        const pace = speed[q] * (inside ? 1 : drop > 0 ? 1 + Math.min(1, drop) : 1 / (1 + Math.max(0, -drop - 0.03) * 26));
        const u = t + d / pace;
        if (u < time[q]) {
          time[q] = u;
          push(u, q);
        }
      }
    }
  }
  return { n, time, ground, x0: v.x - REACH, z0: v.z - REACH };
}

// The lava's material: black crust with glowing cracks, hotter at its moving
// edge. `lava` = (seconds since it began, how hot 0..1, its own clock, how far it has sunk away).
// `cold`: where the fire crew has cooled it (volcanoRescue.js): `way`, 8 points
// of a path (x, z), two to a column, and `size` = (metres to each side of it, or
// 0 for none; metres round its last point).
function lavaMaterial(scene, lava, cold) {
  const m = new PBRCustomMaterial("lava", scene);
  m.albedoColor = new Color3(0.02, 0.017, 0.016);
  m.metallic = 0;
  m.roughness = 0.75;
  m.emissiveColor = new Color3(1, 1, 1);
  m.AddUniform("lava", "vec4", lava);
  m.AddUniform("coldWay", "mat4", cold.way);
  m.AddUniform("coldSize", "vec4", cold.size);
  m.AddAttribute("reached");
  m.Vertex_Definitions("attribute float reached;\nvarying float vReached;");
  // (It swells up behind its front edge, and the edge itself dips into the ground.)
  m.Vertex_MainEnd("vReached = reached;");
  m.Vertex_Before_PositionUpdated("positionUpdated.y += mix(-0.9, 0.0, clamp((lava.x - reached) / 2.2, 0.0, 1.0)) - lava.w;");
  m.Fragment_Definitions(`
    varying float vReached;
    float lavaGlow;
    float coldLeg(vec2 p, vec2 a, vec2 b) {
      vec2 d = b - a;
      return length(p - a - d * clamp(dot(p - a, d) / max(dot(d, d), 0.01), 0.0, 1.0));
    }
    // How cold it is here, 0 to 1.
    float coldAt(vec2 p) {
      if (coldSize.x <= 0.0) return 0.0;
      float d = coldLeg(p, coldWay[0].xy, coldWay[0].zw);
      d = min(d, coldLeg(p, coldWay[0].zw, coldWay[1].xy));
      d = min(d, coldLeg(p, coldWay[1].xy, coldWay[1].zw));
      d = min(d, coldLeg(p, coldWay[1].zw, coldWay[2].xy));
      d = min(d, coldLeg(p, coldWay[2].xy, coldWay[2].zw));
      d = min(d, coldLeg(p, coldWay[2].zw, coldWay[3].xy));
      d = min(d, coldLeg(p, coldWay[3].xy, coldWay[3].zw));
      float cold = 1.0 - smoothstep(coldSize.x * 0.75, coldSize.x * 1.15, d);
      return max(cold, 1.0 - smoothstep(coldSize.y * 0.75, coldSize.y * 1.1, length(p - coldWay[3].zw)));
    }
    vec2 lavaHash(vec2 p) {
      vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
      q += dot(q, q.yzx + 33.33);
      return fract((q.xx + q.yz) * q.zy);
    }
    // How far a point is from the border between two plates of crust.
    float lavaCrack(vec2 p) {
      vec2 b = floor(p);
      vec2 f = p - b;
      float d1 = 8.0;
      float d2 = 8.0;
      for (int j = -1; j <= 1; j++) {
        for (int i = -1; i <= 1; i++) {
          vec2 g = vec2(float(i), float(j));
          vec2 o = g + lavaHash(b + g) - f;
          float d = dot(o, o);
          if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
        }
      }
      return sqrt(d2) - sqrt(d1);
    }
  `);
  m.Fragment_Custom_Albedo(`
    float lavaAge = lava.x - vReached;
    if (lavaAge < 0.0) discard;
    vec2 lp = vPositionW.xz;
    // (Pulled about a little, so the plates aren't all alike, and drifting slowly.)
    vec2 drift = vec2(sin(lp.y * 0.21 + lava.z * 0.21), cos(lp.x * 0.19 - lava.z * 0.17));
    float big = lavaCrack(lp * 0.16 + drift * 0.35);
    float small = lavaCrack(lp * 0.55 - drift * 0.5);
    float fresh = 1.0 - smoothstep(0.0, 9.0, lavaAge);
    float edge = 1.0 - smoothstep(0.0, 1.6, lavaAge);
    float crack = (1.0 - smoothstep(0.0, 0.16 + 0.34 * fresh, big)) + 0.55 * (1.0 - smoothstep(0.0, 0.12 + 0.3 * fresh, small));
    float pulse = 0.85 + 0.15 * sin(lava.z * 1.7 + lp.x * 0.07 + lp.y * 0.05);
    lavaGlow = clamp(crack + fresh * 0.5 + edge, 0.0, 1.35) * lava.y * pulse * (1.0 - coldAt(lp));
    surfaceAlbedo = mix(surfaceAlbedo * (0.8 + 0.9 * small), vec3(0.25, 0.04, 0.01), clamp(lavaGlow, 0.0, 1.0) * 0.5);
  `);
  m.Fragment_Before_FinalColorComposition("finalEmissive = mix(vec3(0.0), mix(vec3(0.6, 0.03, 0.0), vec3(2.1, 0.5, 0.02), smoothstep(0.35, 1.25, lavaGlow)), smoothstep(0.04, 0.45, lavaGlow));");
  return m;
}

function softDot(scene) {
  const t = new DynamicTexture("volcanoPuff", { width: 128, height: 128 }, scene, true);
  const c = t.getContext();
  const rand = mulberry32(31);
  c.clearRect(0, 0, 128, 128);
  // A lumpy cloud: many faint round blobs.
  for (let i = 0; i < 46; i++) {
    const a = rand() * Math.PI * 2;
    const d = Math.sqrt(rand()) * 34;
    const [x, y, r] = [64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 14 + rand() * 14];
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "rgba(255,255,255,0.2)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  }
  t.hasAlpha = true;
  t.update();
  return t;
}

function spark(scene) {
  const t = new DynamicTexture("volcanoSpark", { width: 32, height: 32 }, scene, true);
  const c = t.getContext();
  const g = c.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.35, "rgba(255,200,120,0.9)");
  g.addColorStop(1, "rgba(255,90,0,0)");
  c.fillStyle = g;
  c.fillRect(0, 0, 32, 32);
  t.hasAlpha = true;
  t.update();
  return t;
}

export class Volcanoes {
  // `hooks`: toast(text), boom(loudness), caught(v, how) when the lava has
  // you ("lava") or a rock has hit you ("rock": `at`, where from).
  constructor(scene, world, hooks, full = true) {
    this.scene = scene;
    this.world = world;
    this.hooks = hooks;
    this.list = VOLCANOES.map((v) => ({ v, state: "asleep", clock: 0, sleep: 0, flow: null, mesh: null }));
    this.near = this.list[0];
    this.shake = 0; // how hard the ground shakes, 0 to 1
    this.noise = 0; // how loud it rumbles
    this.inLava = 0;
    this.lava = new Vector4(0, 0, 0, 0);
    this.time = 0;
    this.cold = { way: Matrix.Zero(), size: new Vector4(0, 0, 0, 0), pts: [] };
    this.material = lavaMaterial(scene, this.lava, this.cold);
    // The lake of lava in each crater: always there, glowing.
    this.lakeFx = new Vector4(1000, 1, 0, 0);
    const lakeMat = lavaMaterial(scene, this.lakeFx, { way: Matrix.Zero(), size: new Vector4(0, 0, 0, 0) });
    lakeMat.name = "lavaLake";
    for (const o of this.list) {
      const lake = MeshBuilder.CreateDisc(`lavaLake_${o.v.id}`, { radius: VOLCANO.rim * 0.86, tessellation: 24 }, scene);
      lake.rotation.x = Math.PI / 2;
      lake.position.set(o.v.x, o.v.top - VOLCANO.crater + 3, o.v.z);
      // (Reached long ago, all of it.)
      lake.setVerticesBuffer(new VertexBuffer(scene.getEngine(), new Float32Array(lake.getTotalVertices()), "reached", false, false, 1));
      lake.material = lakeMat;
      lake.isPickable = false;
      lake.freezeWorldMatrix();
      o.lake = lake;
    }

    const puff = softDot(scene);
    const cloud = (name, cap) => {
      const p = new ParticleSystem(name, cap, scene);
      p.particleTexture = puff;
      p.blendMode = ParticleSystem.BLENDMODE_STANDARD;
      p.emitter = new Vector3();
      p.applyFog = true;
      p.updateSpeed = 1 / 60;
      p.minInitialRotation = 0;
      p.maxInitialRotation = Math.PI * 2;
      p.minAngularSpeed = -0.25;
      p.maxAngularSpeed = 0.25;
      return p;
    };
    // A thin wisp while it sleeps.
    this.wisp = cloud("volcanoWisp", 40);
    this.wisp.minEmitBox = new Vector3(-7, 0, -7);
    this.wisp.maxEmitBox = new Vector3(7, 0, 7);
    this.wisp.direction1 = new Vector3(0.5, 5, -0.8);
    this.wisp.direction2 = new Vector3(2.6, 8, 1);
    this.wisp.minEmitPower = this.wisp.maxEmitPower = 1;
    this.wisp.minLifeTime = 6;
    this.wisp.maxLifeTime = 9;
    this.wisp.emitRate = 4;
    this.wisp.addSizeGradient(0, 9, 12);
    this.wisp.addSizeGradient(1, 34, 46);
    this.wisp.addColorGradient(0, new Color4(0.75, 0.74, 0.74, 0));
    this.wisp.addColorGradient(0.2, new Color4(0.75, 0.74, 0.74, 0.34));
    this.wisp.addColorGradient(1, new Color4(0.85, 0.86, 0.88, 0));
    // The great cloud of ash, lit from under by the fire.
    this.ash = cloud("volcanoAsh", full ? 170 : 90);
    this.ash.minEmitBox = new Vector3(-9, 0, -9);
    this.ash.maxEmitBox = new Vector3(9, 0, 9);
    this.ash.direction1 = new Vector3(-5, 20, -6);
    this.ash.direction2 = new Vector3(9, 34, 6);
    this.ash.minEmitPower = this.ash.maxEmitPower = 1;
    this.ash.minLifeTime = 5;
    this.ash.maxLifeTime = 8;
    this.ash.addVelocityGradient(0, 1.5);
    this.ash.addVelocityGradient(1, 0.35);
    this.ash.addSizeGradient(0, 16, 24);
    this.ash.addSizeGradient(0.4, 52, 70);
    this.ash.addSizeGradient(1, 95, 130);
    this.ash.addColorGradient(0, new Color4(1, 0.42, 0.1, 0.9));
    this.ash.addColorGradient(0.1, new Color4(0.42, 0.18, 0.1, 0.95));
    this.ash.addColorGradient(0.28, new Color4(0.15, 0.13, 0.13, 0.92));
    this.ash.addColorGradient(0.7, new Color4(0.2, 0.19, 0.19, 0.75));
    this.ash.addColorGradient(1, new Color4(0.3, 0.29, 0.29, 0));
    // The fountain of sparks.
    const f = (this.fountain = new ParticleSystem("volcanoFountain", full ? 420 : 220, scene));
    f.particleTexture = spark(scene);
    f.blendMode = ParticleSystem.BLENDMODE_ADD;
    f.emitter = new Vector3();
    f.updateSpeed = 1 / 60;
    f.minEmitBox = new Vector3(-5, 0, -5);
    f.maxEmitBox = new Vector3(5, 0, 5);
    f.direction1 = new Vector3(-11, 30, -11);
    f.direction2 = new Vector3(11, 52, 11);
    f.minEmitPower = 0.7;
    f.maxEmitPower = 1.1;
    f.gravity = new Vector3(0, -17, 0);
    f.minLifeTime = 2.4;
    f.maxLifeTime = 4.6;
    f.minSize = 1.1;
    f.maxSize = 3.4;
    f.addColorGradient(0, new Color4(1, 0.85, 0.45, 1));
    f.addColorGradient(0.5, new Color4(1, 0.4, 0.08, 1));
    f.addColorGradient(1, new Color4(0.5, 0.05, 0, 0));
    for (const p of [this.wisp, this.ash, f]) p.emitRate = p === this.wisp ? 4 : 0;
    // Glowing rocks thrown out of the crater.
    const rock = MeshBuilder.CreateIcoSphere("volcanoRock", { radius: 1, subdivisions: 1, flat: true }, scene);
    const rm = plainMaterial(scene, "volcanoRockMat", rgb(0.06, 0.03, 0.02), { roughness: 0.9 });
    rm.emissiveColor = new Color3(0.95, 0.12, 0.01);
    rock.material = rm;
    rock.isVisible = false;
    this.rocks = Array.from({ length: full ? 16 : 9 }, (_, i) => {
      const m = rock.createInstance(`volcanoRock_${i}`);
      m.setEnabled(false);
      m.isPickable = false;
      return { m, live: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, wait: i * 0.5, rest: 0 };
    });
  }

  // The volcano nearest (x, z), and how far off.
  _nearest(x, z) {
    let best = null;
    let d = Infinity;
    for (const o of this.list) {
      const e = Math.hypot(o.v.x - x, o.v.z - z);
      if (e < d) {
        d = e;
        best = o;
      }
    }
    return { o: best, d };
  }

  _build(o) {
    const f = (o.flow = spread(this.world, o.v));
    const g = new GeometryBuilder();
    const ids = new Int32Array(f.n * f.n).fill(-1);
    const lake = o.v.top - VOLCANO.crater + 3.2;
    const hAt = (i, j) => {
      const k = clamp(j, 0, f.n - 1) * f.n + clamp(i, 0, f.n - 1);
      return f.time[k] === 0 ? Math.max(f.ground[k], lake) : f.ground[k];
    };
    const wobble = createNoise2D(88);
    const reached = [];
    const vertex = (i, j) => {
      const k = j * f.n + i;
      if (ids[k] >= 0) return ids[k];
      const [x, z] = [f.x0 + i * CELL, f.z0 + j * CELL];
      const nx = hAt(i - 1, j) - hAt(i + 1, j);
      const nz = hAt(i, j - 1) - hAt(i, j + 1);
      const l = Math.hypot(nx, 2 * CELL, nz);
      const y = hAt(i, j) + 0.5 + wobble(x / 9, z / 9) * 0.22;
      reached.push(Math.min(f.time[k], SPREAD + 6));
      return (ids[k] = g.addVertex([x, y, z], [nx / l, (2 * CELL) / l, nz / l], [0, 0]));
    };
    for (let j = 0; j < f.n - 1; j++) {
      for (let i = 0; i < f.n - 1; i++) {
        const k = j * f.n + i;
        const soon = Math.min(f.time[k], f.time[k + 1], f.time[k + f.n], f.time[k + f.n + 1]);
        if (soon > SPREAD) continue;
        const [a, b, c, d] = [vertex(i, j), vertex(i + 1, j), vertex(i + 1, j + 1), vertex(i, j + 1)];
        g.addTriangle(a, b, c, [0, 1, 0]);
        g.addTriangle(a, c, d, [0, 1, 0]);
      }
    }
    o.mesh = g.toMesh(`lava_${o.v.id}`, this.scene);
    o.mesh.setVerticesBuffer(new VertexBuffer(this.scene.getEngine(), new Float32Array(reached), "reached", false, false, 1));
    o.mesh.material = this.material;
    o.mesh.isPickable = false;
    o.mesh.receiveShadows = true;
    o.mesh.freezeWorldMatrix();
    o.mesh.setEnabled(false);
  }

  // Is there hot lava at (x, z)? (Not where the fire crew has cooled it.)
  hotAt(x, z) {
    const o = this.near;
    if (o.state !== "erupting" && !(o.state === "cooling" && this.lava.y > 0.35)) return false;
    return this.reachedAt(x, z) && !this._coldAt(x, z);
  }

  // The fire crew cools it: along a path of 8 points [x, z], `r` metres to
  // each side, and `round` metres round its end.
  cool(pts, r, round) {
    const c = this.cold;
    c.pts = pts;
    Matrix.FromArrayToRef(pts.flat(), 0, c.way);
    c.size.x = r;
    c.size.y = round;
  }

  _coldAt(x, z) {
    const { pts, size } = this.cold;
    if (!size.x) return false;
    const end = pts[pts.length - 1];
    if (Math.hypot(x - end[0], z - end[1]) < size.y) return true;
    for (let k = 0; k + 1 < pts.length; k++) {
      const [ax, az] = pts[k];
      const [bx, bz] = [pts[k + 1][0] - ax, pts[k + 1][1] - az];
      const t = clamp(((x - ax) * bx + (z - az) * bz) / Math.max(0.01, bx * bx + bz * bz), 0, 1);
      if (Math.hypot(x - ax - bx * t, z - az - bz * t) < size.x) return true;
    }
    return false;
  }

  // Has the lava got to (x, z), hot or cold?
  reachedAt(x, z) {
    const f = this.near.flow;
    if (!f || this.near.state === "waking" || this.lava.w > 0.6) return false;
    const i = Math.round((x - f.x0) / CELL);
    const j = Math.round((z - f.z0) / CELL);
    if (i < 0 || j < 0 || i >= f.n || j >= f.n) return false;
    return f.time[j * f.n + i] < this.lava.x - 0.6;
  }

  _quiet(o) {
    o.state = "asleep";
    o.sleep = SLEEP;
    o.clock = 0;
  }

  // (x, z): where you are; `y` your height. `away`: you can't be caught (in a plane, indoors).
  update(dt, x, z, y, away = false) {
    this.time += dt;
    this.lakeFx.z = this.lava.z = this.time;
    const { o, d } = this._nearest(x, z);
    if (o !== this.near) {
      // (Another volcano is nearer now: the last one is far behind.)
      if (this.near.state !== "asleep") this._quiet(this.near);
      this.near.mesh?.setEnabled(false);
      this.near = o;
      for (const p of [this.wisp, this.ash, this.fountain]) p.reset();
    }
    const v = o.v;
    const here = d < 2300;
    const show = (p, on, rate) => {
      p.emitter.set(v.x, v.top - (p === this.wisp ? 8 : 4), v.z);
      p.emitRate = rate;
      if (on && !p.isStarted()) p.start();
      else if (!on && p.isStarted() && rate === 0) p.stop();
    };
    o.sleep = Math.max(0, o.sleep - dt);
    o.clock += dt;
    let power = 0;
    if (o.state === "asleep") {
      // (The black rock crumbles away, so the road is clear again.)
      this.lava.w = Math.min(1.6, this.lava.w + dt * 0.08);
      if (this.lava.w >= 1.6) o.mesh?.setEnabled(false);
      if (d < WAKE && o.sleep === 0 && !away) {
        o.state = "waking";
        o.clock = 0;
        if (!o.flow) this._build(o);
        o.mesh.setEnabled(false);
        this.lava.set(0, 1, this.time, 0);
        this.cold.size.x = this.cold.size.y = 0;
        this.hooks.toast(`${v.name} is waking up! The ground is shaking`);
      }
    } else if (o.state === "waking") {
      power = 0.25 + 0.45 * (o.clock / RUMBLE);
      if (o.clock > RUMBLE) {
        o.state = "erupting";
        o.clock = 0;
        o.mesh.setEnabled(true);
        this.hooks.boom(1);
        this.hooks.toast(`${v.name} is erupting! Drive away from the lava!`);
      }
    } else if (o.state === "erupting") {
      power = lerp(1, 0.6, smoothstep(0, 12, o.clock));
      this.lava.x = o.clock;
      this.lava.y = 1;
      if (o.clock > 16 && (d > CALM || o.clock > LONGEST)) {
        o.state = "cooling";
        o.from = o.clock;
        o.clock = 0;
        this.hooks.toast("Phew! The volcano is calming down");
      }
    } else if (o.state === "cooling") {
      power = 0.3 * (1 - smoothstep(0, 6, o.clock));
      // (It stops where it has got to.)
      this.lava.y = 1 - smoothstep(0, COOL, o.clock);
      if (o.clock > COOL) this._quiet(o);
    }
    this.lakeFx.y = 0.75 + power * 0.6;
    show(this.wisp, here, o.state === "asleep" || o.state === "waking" ? 4 + power * 8 : 0);
    show(this.ash, here && (o.state === "erupting" || o.state === "cooling"), o.state === "erupting" ? (this.ash.getCapacity() / 7) * 1.05 : 0);
    show(this.fountain, here && o.state === "erupting", o.state === "erupting" ? (this.fountain.getCapacity() / 3.6) * lerp(1, 0.6, smoothstep(5, 25, o.clock)) : 0);
    const felt = power * (1 - smoothstep(180, 620, d));
    this.shake = felt;
    this.noise = power * (1 - smoothstep(200, 1300, d));
    this._throw(dt, o, away ? null : { x, y, z });

    // Caught by the lava?
    const hot = !away && this.hotAt(x, z) && y < this.world.getHeight(x, z) + 3;
    this.hot = hot;
    this.inLava = hot ? this.inLava + dt : Math.max(0, this.inLava - dt * 2);
    if (this.inLava > SINK) {
      this.inLava = 0;
      this.hooks.caught(v, "lava");
    }
  }

  // (`you`: where you are, if you could be hit.)
  _throw(dt, o, you) {
    const on = o.state === "erupting";
    for (const r of this.rocks) {
      if (!r.live) {
        if (!on || (r.wait -= dt) > 0) continue;
        const a = Math.random() * Math.PI * 2;
        const out = 9 + Math.random() * 17;
        Object.assign(r, { live: true, rest: 0, x: o.v.x, y: o.v.top, z: o.v.z, vx: Math.cos(a) * out, vz: Math.sin(a) * out, vy: 22 + Math.random() * 20 });
        // Now and then one comes down close by you.
        const far = you ? Math.hypot(you.x - r.x, you.z - r.z) : 0;
        if (far > 40 && far < 260 && Math.random() < AIMED) {
          const T = (r.vy + Math.sqrt(r.vy * r.vy + 28 * Math.max(0, r.y - you.y))) / 14;
          r.vx = (you.x + (Math.random() - 0.5) * 22 - r.x) / T;
          r.vz = (you.z + (Math.random() - 0.5) * 22 - r.z) / T;
        }
        const s = 0.7 + Math.random() * 1.5;
        r.m.scaling.set(s * 1.2, s * 0.9, s);
        r.m.setEnabled(true);
        if (Math.random() < 0.25) this.hooks.boom(0.35);
      }
      if (r.rest > 0) {
        r.rest -= dt;
        if (r.rest <= 0) {
          r.live = false;
          r.wait = Math.random() * 1.2;
          r.m.setEnabled(false);
        }
        continue;
      }
      r.vy -= 14 * dt;
      r.x += r.vx * dt;
      r.y += r.vy * dt;
      r.z += r.vz * dt;
      // Hit you?
      if (you && Math.abs(r.x - you.x) < ROCK_HIT && Math.abs(r.z - you.z) < ROCK_HIT && r.y < you.y + 2.2 && r.y > you.y - 1.5) {
        this.hooks.caught(o.v, "rock", { x: r.x, z: r.z });
        you = null;
        r.vx *= -0.3;
        r.vz *= -0.3;
        r.vy = 5;
      }
      const g = this.world.getHeight(r.x, r.z);
      if (r.vy < 0 && r.y < g + 0.4) {
        if (r.vy < -9 && g > 0) {
          // Bounces on down the side.
          r.y = g + 0.4;
          r.vy *= -0.35;
          r.vx *= 0.75;
          r.vz *= 0.75;
        } else r.rest = g > 0 ? 3 : 0.01;
      }
      r.m.position.set(r.x, r.y, r.z);
      r.m.rotation.x += dt * 5;
      r.m.rotation.z += dt * 3.2;
    }
  }
}
