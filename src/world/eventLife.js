import { Color3, Color4, Constants, Effect, Matrix, Mesh, ParticleSystem, Quaternion, RawTexture, ShaderMaterial, Texture, Vector3, VertexData } from "@babylonjs/core";
import { mulberry32 } from "../noise.js";
import { RoadActor, Stretch } from "../roadActor.js";
import { FLOAT, FLOATS } from "./eventFloats.js";
import { BAYS, STAR, STROLLS, buildFair, buildShow } from "./eventGrounds.js";
import { CREAM, Kit, PARTY, WHITE, WOOD, eventMaterials } from "./eventKit.js";
import { ISLANDS, ROAD_SAMPLE_STEP as STEP } from "./layout.js";

// Things going on round the world (eventGrounds.js has the grounds):
//   - a funfair in each country, its rides turning and its organ playing;
//   - a car show in each, with cars lined up and one on a turntable;
//   - hot air balloons drifting over each country on a dry day;
//   - fireworks on some nights, somewhere ahead of you (and at the fair);
//   - a street parade through a town you're in, every so often.

const SEEN = 750; // metres off that a fair or a show is there to see
const CARS_AT = 440; // ...and that its cars are put out (as near as traffic is drawn)
const CARS_OFF = 520;

// --- Fireworks ---------------------------------------------------------------

// One burst: sparks thrown out from a point, slowing and falling, each a
// streak as long as it's going fast. All worked out from its age on the
// graphics chip. Before it bursts (age below 0) it's a rocket going up.
Effect.ShadersStore.nightShellVertexShader = `
precision highp float;
attribute vec3 position; // which way this spark goes, and how fast (its length)
attribute vec3 normal;   // which corner of its streak, and its number (0 to 1)
uniform mat4 viewProjection;
uniform vec4 shell;      // where it bursts, and how far its sparks go
uniform vec4 from;       // where it was let off, and how long the rocket takes
uniform vec4 clock;      // its age, how long the sparks last, how they fall, how wide the screen is
uniform float ring;
varying float vBright;
varying float vPick;
varying vec2 vAt;
vec3 sparkAt(float t) {
  vec3 d = mix(position, normalize(vec3(position.x, position.y * 0.06, position.z) + 0.0001) * vec3(1.0, 0.8, 1.0), ring);
  float far = (1.0 - exp(-2.6 * t));
  return shell.xyz + d * shell.w * far - vec3(0.0, clock.z * t * t, 0.0);
}
void main() {
  float age = clock.x;
  vec3 a; vec3 b; float size;
  if (age < 0.0) {
    float k = 1.0 + age / from.w;
    float q = max(0.0, k - 0.06);
    a = mix(from.xyz, shell.xyz, 1.0 - (1.0 - k) * (1.0 - k));
    b = mix(from.xyz, shell.xyz, 1.0 - (1.0 - q) * (1.0 - q));
    size = normal.z < 0.02 ? 0.9 : 0.0;
    vBright = 1.8;
  } else {
    float last = clock.y * (0.72 + 0.28 * fract(normal.z * 37.0));
    a = sparkAt(age);
    b = sparkAt(max(0.0, age - 0.13 - 0.09 * clock.y));
    float left = clamp(1.0 - age / last, 0.0, 1.0);
    size = left > 0.0 ? 0.8 : 0.0;
    // (Twinkling as they go out.)
    float twinkle = left < 0.4 ? 0.45 + 0.75 * step(0.45, fract(age * 9.0 + normal.z * 91.0)) : 1.0;
    vBright = pow(left, 0.7) * twinkle * (1.0 + 5.0 * exp(-age * 9.0));
  }
  vPick = fract(normal.z * 13.0);
  vAt = normal.xy;
  vec4 pa = viewProjection * vec4(a, 1.0);
  vec4 pb = viewProjection * vec4(b, 1.0);
  if (pa.w < 1.0 || pb.w < 1.0 || size == 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec2 wide = vec2(clock.w, 1.0);
  vec2 along = (pa.xy / pa.w - pb.xy / pb.w) * wide;
  float l = length(along);
  along = l > 0.00001 ? along / l : vec2(0.0, 1.0);
  vec2 across = vec2(-along.y, along.x);
  vec4 p = normal.y > 0.0 ? pa : pb;
  float s = max(size * 1.7, 0.0042 * p.w);
  p.xy += (across * normal.x + along * normal.y * 0.6) * s / wide;
  gl_Position = p;
}`;
Effect.ShadersStore.nightShellFragmentShader = `
precision highp float;
varying float vBright;
varying float vPick;
varying vec2 vAt;
uniform vec3 one;
uniform vec3 two;
void main() {
  float side = 1.0 - abs(vAt.x);
  float head = 0.5 + 0.5 * vAt.y;
  float a = side * side * (0.12 + 0.88 * head * head) * vBright;
  vec3 c = mix(one, two, step(0.5, vPick));
  gl_FragColor = vec4(c * a + vec3(a * a * 0.35 * head), a);
}`;

const SHELLS = 9;
const SPARKS = 230;
const SHADES = [[1, 0.62, 0.14], [1, 0.1, 0.08], [0.15, 1, 0.3], [0.2, 0.42, 1], [0.85, 0.25, 1], [1, 0.95, 0.85], [1, 0.3, 0.6], [0.1, 0.9, 1]];
const LASTS = 70; // seconds a display goes on
const REST = [110, 220]; // and between one and the next, at night

class Fireworks {
  constructor(scene, world, hooks) {
    Object.assign(this, { scene, world, hooks });
    this.left = 0;
    this.next = 12;
    this.gap = 0;
    this.at = { x: 0, y: 0, z: 0 };
    this.shells = [];
  }

  _make() {
    const rand = mulberry32(77);
    const [P, N, I] = [[], [], []];
    for (let i = 0; i < SPARKS; i++) {
      // (Evenly over a ball.)
      const y = 1 - (2 * (i + 0.5)) / SPARKS;
      const r = Math.sqrt(1 - y * y);
      const q = i * 2.39996;
      const v = 0.82 + rand() * 0.2;
      const first = P.length / 3;
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        P.push(Math.cos(q) * r * v, y * v, Math.sin(q) * r * v);
        N.push(a, b, (i + 0.5) / SPARKS);
      }
      I.push(first, first + 1, first + 2, first, first + 2, first + 3);
    }
    const d = new VertexData();
    Object.assign(d, { positions: P, normals: N, indices: I });
    for (let k = 0; k < SHELLS; k++) {
      const mesh = k ? this.shells[0].mesh.clone(`nightShell${k}`) : new Mesh("nightShell0", this.scene);
      if (!k) d.applyToMesh(mesh);
      const m = new ShaderMaterial(`nightShell${k}`, this.scene, "nightShell", { attributes: ["position", "normal"], uniforms: ["viewProjection", "shell", "from", "clock", "ring", "one", "two"], needAlphaBlending: true });
      m.alphaMode = Constants.ALPHA_ADD;
      m.backFaceCulling = false;
      m.disableDepthWrite = true;
      mesh.material = m;
      mesh.alwaysSelectAsActiveMesh = true;
      mesh.isPickable = false;
      mesh.alphaIndex = 12; // (over the cloud dome)
      mesh.setEnabled(false);
      this.shells.push({ mesh, live: false, age: 0, lasts: 2, heard: true, data: { shell: [0, 0, 0, 0], clock: [0, 0, 0, 1] } });
    }
  }

  // Starts a display over (x, z).
  start(x, z, seconds = LASTS) {
    if (!this.shells.length) this._make();
    this.at = { x, y: Math.max(0, this.world.getHeight(x, z)), z };
    this.left = seconds;
    this.gap = 0;
  }

  _launch(s) {
    const finale = this.left < 12;
    const spread = 55;
    const { x, y, z } = this.at;
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * spread;
    const up = 95 + Math.random() * 70;
    const big = 44 + Math.random() * 30;
    const willow = Math.random() < 0.25;
    const one = SHADES[willow ? 0 : Math.floor(Math.random() * SHADES.length)];
    const two = Math.random() < 0.55 ? one : SHADES[Math.floor(Math.random() * SHADES.length)];
    s.live = true;
    s.heard = false;
    s.age = -1.1 - Math.random() * 0.5;
    s.lasts = willow ? 3.4 : 2 + Math.random() * 0.5;
    s.x = x + Math.cos(a) * r;
    s.y = y + up;
    s.z = z + Math.sin(a) * r;
    s.big = big;
    s.loud = willow ? 0.7 : 1;
    const m = s.mesh.material;
    m.setVector4("shell", { x: s.x, y: s.y, z: s.z, w: big });
    m.setVector4("from", { x: x + Math.cos(a) * r * 0.4, y: y + 1, z: z + Math.sin(a) * r * 0.4, w: -s.age });
    m.setFloat("ring", !willow && Math.random() < 0.22 ? 1 : 0);
    m.setColor3("one", new Color3(...one).scale(2.2));
    m.setColor3("two", new Color3(...two).scale(2.2));
    s.fall = willow ? 4.6 : 2.6;
    this.gap = finale ? 0.26 : 0.45 + Math.random() * 0.75;
  }

  // `cam`: where you see it from.
  update(dt, cam, wide) {
    if (this.left > 0) {
      this.left -= dt;
      if ((this.gap -= dt) <= 0) {
        const free = this.shells.find((s) => !s.live);
        if (free) this._launch(free);
      }
    }
    for (const s of this.shells) {
      if (!s.live) continue;
      s.age += dt;
      const off = Math.hypot(s.x - cam.x, s.y - cam.y, s.z - cam.z);
      // (Light first, the bang after.)
      if (!s.heard && s.age > off / 340) {
        s.heard = true;
        this.hooks.bang(s.loud * Math.max(0.05, 1 - off / 900), Math.random() < 0.4);
      }
      if (s.age > Math.max(s.lasts, off / 340 + 0.1)) s.live = false;
      const on = s.live && s.age < s.lasts;
      if (on !== s.mesh.isEnabled()) s.mesh.setEnabled(on);
      if (on) s.mesh.material.setVector4("clock", { x: s.age, y: s.lasts, z: s.fall, w: wide });
    }
  }

  stop() {
    this.left = 0;
  }
}

// --- Hot air balloons ----------------------------------------------------------

const BALLOONS = 4; // over each country, one of each kind

function balloonKit(kind) {
  const k = new Kit();
  const GORES = 20;
  const RINGS = 14;
  const [a, b, c] = [[PARTY[0], PARTY[1], WHITE], [PARTY[2], WHITE, PARTY[6]], [PARTY[5], PARTY[4], PARTY[1]], [PARTY[3], PARTY[1], PARTY[0]]][kind];
  const colour = (g, r) => {
    if (kind === 0) return g % 4 < 2 ? a : b;
    if (kind === 1) return r > 5 && r < 8 ? c : (g + r) % 2 ? a : b;
    if (kind === 2) return [a, b, c][Math.floor((r + g * 0.6) / 2) % 3];
    return (r >> 1) % 3 === 0 ? a : (r >> 1) % 3 === 1 ? b : c;
  };
  // (Its outline: a ball above, drawn in to a mouth below.)
  const at = (r) => {
    const t = r / RINGS;
    const q = t * Math.PI * 0.93;
    const ball = Math.sin(q) * 7.6;
    const y = 20 - (1 - Math.cos(Math.min(q, Math.PI / 2))) * 7.6 - (q > Math.PI / 2 ? Math.sin(q - Math.PI / 2) ** 1.15 * 9.4 : 0);
    return [Math.max(t > 0.9 ? 1.25 : 0, ball), y];
  };
  for (let r = 0; r < RINGS; r++) {
    const [[r0, y0], [r1, y1]] = [at(r), at(r + 1)];
    const l = Math.hypot(r1 - r0, y1 - y0) || 1;
    const [out, up] = [(y0 - y1) / l, (r1 - r0) / l];
    for (let g = 0; g < GORES; g++) {
      const [p, q] = [(g / GORES) * Math.PI * 2, ((g + 1) / GORES) * Math.PI * 2];
      const P = (w, rr, y) => [Math.sin(w) * rr, y, Math.cos(w) * rr];
      const n = (w) => [Math.sin(w) * out, up, Math.cos(w) * out];
      const c0 = colour(g, r);
      const v = [k.vertex(P(p, r0, y0), n(p), c0), k.vertex(P(q, r0, y0), n(q), c0), k.vertex(P(q, r1, y1), n(q), c0), k.vertex(P(p, r1, y1), n(p), c0)];
      const f = n((p + q) / 2);
      k.addTriangle(v[0], v[1], v[2], f);
      k.addTriangle(v[0], v[2], v[3], f);
    }
  }
  const mouth = at(RINGS)[1];
  // The basket, its ropes and the burner.
  k.box(0, 0.6, 0, 0.85, 0.55, 0.65, WOOD);
  k.box(0, 1.17, 0, 0.92, 0.07, 0.72, CREAM);
  for (const x of [-0.8, 0.8]) for (const z of [-0.6, 0.6]) k.tube([x, 1.1, z], [x * 1.1, mouth, z * 1.3], 0.03, CREAM, 4);
  k.drum(0, 0, 2.5, 2.9, 0.16, 0.22, [0.5, 0.5, 0.5], 8);
  for (const x of [-0.4, 0.35]) {
    k.ball(x, 1.5, 0, 0.17, 0.35, 0.15, x < 0 ? PARTY[0] : PARTY[2], 7, 5);
    k.ball(x, 1.95, 0, 0.13, 0.15, 0.13, x < 0 ? [0.62, 0.36, 0.24] : [0.3, 0.15, 0.09], 7, 5);
  }
  return k;
}

class Balloons {
  constructor(scene, world, material) {
    this.material = material;
    const rand = mulberry32(4711);
    this.all = [];
    this.kinds = Array.from({ length: BALLOONS }, (_, i) => {
      const mesh = balloonKit(i).mesh(`balloon${i}`, scene, material);
      mesh.receiveShadows = false;
      mesh.alwaysSelectAsActiveMesh = true;
      const matrices = new Float32Array(16 * ISLANDS.length);
      mesh.thinInstanceSetBuffer("matrix", matrices, 16, false);
      return { mesh, matrices };
    });
    for (const def of ISLANDS) {
      for (let i = 0; i < BALLOONS; i++) {
        // Round and round a wide ring that keeps clear of the tall landmarks.
        let best = null;
        for (let tries = 0; tries < 60; tries++) {
          const t = def.towns[i % def.towns.length];
          const [x, z] = [t.cx + (rand() - 0.5) * 500, t.cz + (rand() - 0.5) * 500];
          const r = 110 + rand() * 190;
          const room = Math.min(...def.landmarks.map((lm) => Math.abs(Math.hypot(lm.x - x, lm.z - z) - r) - (lm.base ?? 30) / 2), 400);
          const apart = Math.min(...this.all.filter((b) => b.def === def).map((b) => Math.hypot(b.x - x, b.z - z)), 400);
          const score = Math.min(room, 90) * 2 + Math.min(apart, 260);
          if (!best || score > best.score) best = { def, x, z, r, score };
        }
        let high = 0;
        for (let q = 0; q < 24; q++) high = Math.max(high, world.getHeight(best.x + Math.cos(q * 0.262) * best.r, best.z + Math.sin(q * 0.262) * best.r));
        this.all.push({ ...best, kind: i, y: high + 52 + i * 17 + rand() * 16, at: rand() * 6.28, turn: (rand() < 0.5 ? -1 : 1) * (2.2 / best.r), spin: rand() * 6.28 });
      }
    }
    this.up = 1; // 1: at its usual height; 0: gone up into the clouds
    this.clock = 0;
    this._m = new Matrix();
    this._q = new Quaternion();
    this._p = new Vector3();
  }

  update(dt, cam, night, dry) {
    this.clock += dt;
    this.up += Math.sign((dry ? 1 : 0) - this.up) * Math.min(Math.abs((dry ? 1 : 0) - this.up), dt / 40);
    // (Each lit from inside by its burner after dark.)
    this.material.glow.level = night * (0.55 + 0.3 * Math.max(0, Math.sin(this.clock * 0.7)) * (0.8 + 0.2 * Math.sin(this.clock * 23)));
    const near = this.up > 0.02 && this.all.some((b) => Math.hypot(b.x - cam.x, b.z - cam.z) < 2000);
    for (const k of this.kinds) if (k.mesh.isEnabled() !== near) k.mesh.setEnabled(near);
    if (!near) return;
    const count = [0, 0, 0, 0];
    for (const b of this.all) {
      b.at += b.turn * dt;
      b.px = b.x + Math.cos(b.at) * b.r;
      b.pz = b.z + Math.sin(b.at) * b.r;
      b.py = b.y + Math.sin(this.clock * 0.09 + b.spin) * 9 + (1 - this.up) ** 2 * 900;
      const k = this.kinds[b.kind];
      Quaternion.RotationYawPitchRollToRef(b.spin + this.clock * 0.02, 0.02 * Math.sin(this.clock * 0.5 + b.spin), 0.02 * Math.cos(this.clock * 0.43 + b.spin), this._q);
      this._p.set(b.px, b.py, b.pz);
      Matrix.ComposeToRef(Vector3.OneReadOnly, this._q, this._p, this._m);
      this._m.copyToArray(k.matrices, count[b.kind]++ * 16);
    }
    this.kinds.forEach((k, i) => {
      k.mesh.thinInstanceCount = count[i];
      k.mesh.thinInstanceBufferUpdated("matrix");
    });
  }
}

// --- The street parade -----------------------------------------------------------

const FIRST = 70; // seconds in a town before the first
const GAP = [260, 420]; // and between one and the next
const PACE = 2.3; // m/s
const SPACE = 15; // metres from one float to the next

class Parade {
  constructor(scene, world, traffic, material, caster) {
    Object.assign(this, { scene, world, traffic });
    this.types = FLOATS.map(([id, make]) => {
      const mesh = make().mesh(`float_${id}`, scene, material);
      caster(mesh);
      return traffic.addType({ id: `float_${id}`, mesh, plain: true, ...FLOAT });
    });
    this.floats = [];
    this.on = null;
    this.next = FIRST;
    // Where it goes in each town: along the main street, from one end to the other.
    this.routes = [];
    for (const def of ISLANDS) {
      for (const town of def.towns) {
        const s = town.street;
        const { road } = world.network.nearest((s.x0 + s.x1) / 2, s.z);
        // (The longest stretch of it in one piece: some of these roads are loops, and start part of the way along it.)
        let best = [0, -1];
        let from = -1;
        for (let i = 6; i <= road.count - 6; i++) {
          const [x, z] = road.points[i];
          const on = i < road.count - 6 && x > s.x0 - 25 && x < s.x1 + 25 && Math.abs(z - s.z) < 14;
          if (on && from < 0) from = i;
          if (!on && from >= 0) {
            if (i - 1 - from > best[1] - best[0]) best = [from, i - 1];
            from = -1;
          }
        }
        if ((best[1] - best[0]) * STEP > 150) this.routes.push({ town, road, a: best[0], b: best[1] });
      }
    }
    this.confetti = null;
  }

  // The town you're in, and which end of its street is far enough off to set out from.
  _ready(me) {
    const r = this.routes.find(({ town: t }) => Math.abs(me.x - t.cx) < t.hx + 30 && Math.abs(me.z - t.cz) < t.hz + 30);
    if (!r) return null;
    const off = [r.a, r.b].map((i) => Math.hypot(r.road.points[i][0] - me.x, r.road.points[i][1] - me.z));
    if (Math.max(...off) < 120) return null;
    return { ...r, dir: off[0] > off[1] ? 1 : -1 };
  }

  start(route) {
    const { road, dir, a, b, town } = route;
    this.on = { town, from: dir > 0 ? a : b, to: dir > 0 ? b : a, dir, stretch: () => new Stretch(this.world, road.id, dir), waiting: this.types.slice(), age: 0 };
  }

  stop() {
    for (const f of this.floats) if (!f.gone) f.remove();
    this.floats = [];
    this.on = null;
  }

  // How close the nearest float is.
  near(me) {
    return this.floats.reduce((d, f) => Math.min(d, Math.hypot(f.car.x - me.x, f.car.z - me.z)), Infinity);
  }

  update(dt, me, vehicle, allowed, toast) {
    if (!this.on) {
      if (!allowed) return;
      const route = this._ready(me);
      if (!route) return;
      if ((this.next -= dt) > 0) return;
      this.next = GAP[0] + Math.random() * (GAP[1] - GAP[0]);
      this.start(route);
      toast(`There's a parade in ${route.town.name}!`);
      return;
    }
    const p = this.on;
    p.age += dt;
    const last = this.floats[this.floats.length - 1];
    if (p.waiting.length && (!last || Math.abs(last.s - p.from) * STEP > SPACE)) {
      const type = p.waiting.shift();
      const f = new RoadActor(p.stretch(), this.traffic, type, { s: p.from, lane: 1, speed: PACE, colour: [1, 1, 1] });
      f.speed = PACE;
      this.floats.push(f);
    }
    for (const f of this.floats) {
      if (f.gone) continue;
      f.update(dt, vehicle);
      // (Past the far end it goes once you can't see it, or it's well on.)
      const past = (f.s - p.to) * p.dir * STEP;
      if (past > 0 && (Math.hypot(f.car.x - me.x, f.car.z - me.z) > 170 || past > 90)) f.remove();
    }
    this.floats = this.floats.filter((f) => !f.gone);
    const away = Math.hypot(p.town.cx - me.x, p.town.cz - me.z) > 900;
    if ((!this.floats.length && !p.waiting.length) || away || p.age > 420) this.stop();
  }

  // Paper falling over it.
  throwConfetti(dt, me) {
    const d = this.on ? this.near(me) : Infinity;
    if (d < 110 && !this.confetti) {
      const ps = new ParticleSystem("paradeConfetti", 560, this.scene);
      ps.particleTexture = RawTexture.CreateRGBATexture(new Uint8Array(16).fill(255), 2, 2, this.scene, false, false, Texture.NEAREST_SAMPLINGMODE);
      ps.blendMode = ParticleSystem.BLENDMODE_STANDARD;
      ps.emitter = new Vector3();
      ps.minLifeTime = 4;
      ps.maxLifeTime = 5.5;
      ps.minSize = 0.13;
      ps.maxSize = 0.21;
      ps.minScaleX = 0.5;
      ps.maxScaleX = 1.1;
      ps.minEmitPower = ps.maxEmitPower = 1;
      ps.gravity = new Vector3(0, -0.9, 0);
      ps.maxInitialRotation = Math.PI * 2;
      ps.minAngularSpeed = -6;
      ps.maxAngularSpeed = 6;
      const p = new Vector3();
      ps.startPositionFunction = (_, pos, particle) => {
        const f = this.floats[Math.floor(Math.random() * this.floats.length)];
        const c = f?.car ?? { x: 0, y: -50, z: 0, yaw: 0 };
        const [a, b] = [(Math.random() - 0.5) * 11, (Math.random() - 0.5) * 13];
        p.set(c.x + Math.cos(c.yaw) * a + Math.sin(c.yaw) * b, c.y + 6 + Math.random() * 3.5, c.z - Math.sin(c.yaw) * a + Math.cos(c.yaw) * b);
        pos.copyFrom(p);
        particle.paper = PARTY[Math.floor(Math.random() * 7)];
      };
      ps.startDirectionFunction = (_, dir) => dir.set((Math.random() - 0.5) * 1.4, -0.6 - Math.random() * 0.5, (Math.random() - 0.5) * 1.4);
      ps.color1 = ps.color2 = new Color4(1, 1, 1, 1);
      ps.colorDead = new Color4(1, 1, 1, 0);
      const usual = ps.updateFunction;
      ps.updateFunction = (list) => {
        usual(list);
        for (const q of list) if (q.paper) q.color.set(...q.paper.map((v) => Math.sqrt(v)), q.age > q.lifeTime - 0.6 ? Math.max(0, (q.lifeTime - q.age) / 0.6) : 1);
      };
      ps.emitRate = 110;
      ps.start();
      this.confetti = ps;
    } else if (d > 140 && this.confetti) {
      this.confetti.dispose();
      this.confetti = null;
    }
  }
}

// --- All of them ---------------------------------------------------------------------

// The fair's organ (a waltz) and the parade's band (a march): how many beats in
// a bar, how long a beat is, the bass and chord of each bar, and the tune
// (semitones above the A below middle C; null: a rest; two to a beat).
const WALTZ = {
  beats: 3,
  beat: 0.36,
  bars: [[-9, [3, 7, 10]], [-2, [2, 5, 10]], [-2, [2, 5, 8]], [-9, [3, 7, 10]], [-4, [3, 8, 12]], [-9, [3, 7, 10]], [-2, [2, 5, 8]], [-9, [3, 7, 10]]],
  tune: [15, null, 19, 22, 19, 15, 17, null, 14, 17, 22, 20, 20, null, 17, 14, 17, 20, 19, null, 22, 27, 22, 19, 24, null, 20, 24, 27, 24, 22, null, 19, 15, 19, 22, 20, 19, 17, 14, 10, 14, 15, null, 22, null, 15, null],
};
const MARCH = {
  beats: 4,
  beat: 0.3,
  bars: [[-7, [5, 9, 12]], [0, [4, 7, 12]], [-7, [5, 9, 12]], [-2, [2, 5, 10]], [-7, [5, 9, 12]], [0, [4, 7, 10]], [0, [4, 7, 10]], [-7, [5, 9, 12]]],
  tune: [17, 17, 21, null, 24, null, 21, 17, 19, 19, 16, null, 12, null, 16, 19, 21, null, 24, 26, 29, null, 24, null, 22, 24, 26, 22, 17, null, 22, null, 21, 24, 21, 17, 12, null, 17, null, 19, 21, 22, 19, 16, null, 12, null, 24, null, 22, null, 19, 16, 19, null, 17, null, 17, 17, 17, null, null, null],
};
const pitch = (n) => 220 * 2 ** (n / 12);

export class Events {
  // `hooks`: { caster(mesh), note(type, freq, volume, len), drum(volume, high),
  //   bang(volume, crackle), toast(text), busy(), wide() }; `kinds(type)`:
  //   whether a kind of traffic may be at the car show.
  constructor(scene, world, grounds, traffic, people, hooks) {
    Object.assign(this, { scene, world, grounds, traffic, people, hooks });
    this.rand = mulberry32(818);
    this.mats = eventMaterials(scene);
    this.here = null;
    this.sets = {};
    this.cars = null;
    this.clock = 0;
    this.song = { at: 0, step: 0, of: null };
    this.fireworks = new Fireworks(scene, world, hooks);
    this.balloons = new Balloons(scene, world, this.mats.balloon);
    this.parade = new Parade(scene, world, traffic, this.mats.paint, hooks.caster);
    this._m = new Matrix();
    this._q = new Quaternion();
    this._p = new Vector3();
  }

  // Puts the fair (or the show) up at the one you're coming to.
  _arrive(g) {
    if (this.here) this.sets[this.here.kind].root.setEnabled(false);
    this._strollers(null);
    this.here = g;
    if (!g) return;
    if (!this.sets[g.kind]) {
      const set = (g.kind === "fair" ? buildFair : buildShow)(this.scene, this.mats);
      for (const m of set.meshes) if (m.material === this.mats.paint) this.hooks.caster(m);
      if (g.kind === "fair") {
        const many = (mesh, n) => {
          const matrices = new Float32Array(n * 16);
          mesh.thinInstanceSetBuffer("matrix", matrices, 16, false);
          mesh.alwaysSelectAsActiveMesh = true;
          return matrices;
        };
        set.podAt = many(set.pods, set.size.PODS);
        set.horseAt = many(set.horses, 12);
        set.cupAt = many(set.teacups, 6);
      }
      this.sets[g.kind] = set;
    }
    const { root } = this.sets[g.kind];
    const [x, z] = g.at(0, 0);
    root.position.set(x, g.y + 0.05, z);
    root.rotation.y = Math.atan2(g.nx, g.nz);
    root.setEnabled(true);
    this._strollers(g);
  }

  // Some of the world's sightseers (the ones furthest off) come for the day.
  _strollers(g) {
    for (const s of this.visitors ?? []) Object.assign(s.p, s.was);
    this.visitors = null;
    if (!g) return;
    const rings = STROLLS[g.kind];
    const far = (p) => Math.hypot(p.x - g.x, p.z - g.z);
    const some = this.people.people.filter((p) => p.kind === "tourist" && far(p) > 400).sort((a, b) => far(b) - far(a)).slice(0, g.kind === "fair" ? 9 : 5);
    this.visitors = some.map((p, i) => {
      const { lm, radius, minRadius, angle, x, z, y } = p;
      const [u, w, r] = rings[i % rings.length];
      const [cx, cz] = g.at(u, w);
      const q = i * 2.2;
      Object.assign(p, { lm: { ...lm, x: cx, z: cz }, radius: r, minRadius: r - 0.5, angle: q, x: cx + Math.sin(q) * r, z: cz + Math.cos(q) * r, y: g.y + 0.05 });
      return { p, was: { lm, radius, minRadius, angle, x, z, y } };
    });
  }

  _putCars(g) {
    const yaw = Math.atan2(g.nx, g.nz);
    const t = this.traffic;
    const nice = t.types.filter((k) => k.parked && this.hooks.showable(k.id));
    const start = Math.floor(this.rand() * nice.length);
    this.cars = BAYS.map(([u, w, turn], i) => {
      const [x, z] = g.at(u, w);
      return t.addParked(x, z, yaw + turn, t._colour(), nice[(start + i) % nice.length].id);
    });
    const [x, z] = g.at(STAR[0], STAR[1]);
    this.star = t.addParked(x, z, yaw, [0.85, 0.03, 0.05], "gt");
    this.star.y = g.y + 0.05 + STAR[2];
    this.cars.push(this.star);
    for (const c of this.cars) c.kerb = true;
  }

  _takeCars() {
    for (const c of this.cars ?? []) this.traffic.remove(c);
    this.cars = this.star = null;
  }

  _rides(dt) {
    const s = this.sets.fair;
    const t = this.clock;
    const { RIM, HUB, PODS, WHEEL } = s.size;
    const turn = t * 0.16;
    s.wheel.rotation.z = turn;
    const put = (list, i, x, y, z, yaw, roll = 0) => {
      Quaternion.RotationYawPitchRollToRef(yaw, 0, roll, this._q);
      Matrix.ComposeToRef(Vector3.OneReadOnly, this._q, this._p.set(x, y, z), this._m);
      this._m.copyToArray(list, i * 16);
    };
    for (let i = 0; i < PODS; i++) {
      const a = turn + (i / PODS) * Math.PI * 2;
      put(s.podAt, i, WHEEL[0] + Math.cos(a) * RIM, HUB + Math.sin(a) * RIM, WHEEL[1], 0, 0.05 * Math.sin(t * 1.1 + i));
    }
    s.pods.thinInstanceBufferUpdated("matrix");
    s.carousel.rotation.y = -t * 0.55;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const r = i % 2 ? 4.9 : 3.3;
      put(s.horseAt, i, Math.sin(a) * r, 1.7 + Math.sin(t * 1.9 + i * 1.7) * 0.28, Math.cos(a) * r, a - Math.PI / 2);
    }
    s.horses.thinInstanceBufferUpdated("matrix");
    s.cups.rotation.y = t * 0.35;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      put(s.cupAt, i, Math.sin(a) * 4, 0.12, Math.cos(a) * 4, (i % 2 ? -1 : 1) * t * 1.5 + i);
    }
    s.teacups.thinInstanceBufferUpdated("matrix");
    s.ship.rotation.z = Math.sin(t * 1.15) * 0.95 * (0.75 + 0.25 * Math.sin(t * 0.13));
    s.castle.scaling.set(1 + 0.012 * Math.sin(t * 5.3), 1 + 0.03 * Math.sin(t * 6.1), 1 + 0.012 * Math.cos(t * 4.7));
  }

  // Plays the next half beat of a tune, `loud` from 0 to 1.
  _music(dt, song, loud, organ) {
    const s = this.song;
    if (!song || loud < 0.02) {
      s.of = null;
      return;
    }
    if (s.of !== song) Object.assign(s, { of: song, at: 0, step: 0 });
    if ((s.at -= dt) > 0) return;
    const half = song.beat / 2;
    s.at = Math.max(0, s.at + half);
    const total = song.bars.length * song.beats * 2;
    const i = s.step++ % total;
    const [bass, chord] = song.bars[Math.floor(i / (song.beats * 2))];
    const inBar = i % (song.beats * 2);
    const { note, drum } = this.hooks;
    const n = song.tune[i];
    if (n !== null && n !== undefined) {
      const long = song.tune[(i + 1) % total] === null ? half * 2.1 : half * 1.15;
      if (organ) {
        note("square", pitch(n), 0.028 * loud, long);
        note("triangle", pitch(n + 12), 0.05 * loud, long);
      } else note("sawtooth", pitch(n), 0.045 * loud, long);
    }
    if (inBar % 2 === 0) {
      const strong = organ ? inBar === 0 : inBar % 4 === 0;
      if (strong) note("triangle", pitch(bass), 0.11 * loud, song.beat);
      else for (const c of chord) note("triangle", pitch(c), 0.026 * loud, song.beat * 0.6);
      if (!organ) drum(loud * (strong ? 0.5 : 0.24), !strong);
    }
  }

  // `me`: where you are; `out`: you're outdoors, in the open world.
  update(dt, { me, vehicle, cam, night, dry, out, flying }) {
    this.clock += dt;
    let best = null;
    let bd = SEEN;
    for (const g of this.grounds) {
      const d = Math.hypot(g.x - me.x, g.z - me.z) - (g === this.here ? 60 : 0);
      if (d < bd) [bd, best] = [d, g];
    }
    if (best !== this.here) {
      this._takeCars();
      this._arrive(best);
    }
    const g = this.here;
    const d = g ? Math.hypot(g.x - me.x, g.z - me.z) : Infinity;
    if (g?.kind === "show") {
      if (!this.cars && d < CARS_AT) this._putCars(g);
      else if (this.cars && d > CARS_OFF) this._takeCars();
      if (this.star) this.star.yaw += dt * 0.35;
    }
    if (g?.kind === "fair") this._rides(dt);
    if (g && d < 45 && this.welcomed !== g && !this.hooks.busy()) {
      this.welcomed = g;
      this.hooks.toast(`Welcome to the ${g.name}!`);
    } else if (d > 300) this.welcomed = null;
    // The lights, taking turns; everything painted is lit up after dark.
    const blink = Math.sin(this.clock * 5);
    this.mats.bulbsA.glow.level = (blink > 0 ? 1.5 : 0.35) * (0.35 + 1.1 * night);
    this.mats.bulbsB.glow.level = (blink > 0 ? 0.35 : 1.5) * (0.35 + 1.1 * night);
    this.mats.paint.glow.level = 0.42 * night;

    this.balloons.update(dt, cam, night, dry);
    const free = out && !this.hooks.busy();
    this.parade.update(dt, me, vehicle, free && dry && !flying, this.hooks.toast);
    this.parade.throwConfetti(dt, me);

    // Fireworks: somewhere ahead of you, or over the fair you're at.
    const f = this.fireworks;
    if (night < 0.6 || !dry) {
      f.stop();
      f.next = Math.min(f.next, 25);
    } else if (f.left <= 0 && free && (f.next -= dt) <= 0) {
      f.next = REST[0] + this.rand() * (REST[1] - REST[0]);
      const spot = this._overhead(me, vehicle, g && g.kind === "fair" && d < 260 ? g : null);
      if (spot) {
        f.start(spot.x, spot.z);
        this.hooks.toast(`Look up! Fireworks over ${spot.name}`);
      } else f.next = 5;
    }
    f.update(dt, cam, this.hooks.wide());

    const pd = this.parade.on ? this.parade.near(me) : Infinity;
    const fair = out && g?.kind === "fair" ? Math.max(0, 1 - d / 150) ** 1.6 : 0;
    const band = out ? Math.max(0, 1 - pd / 110) ** 1.6 : 0;
    this._music(dt, band > fair ? MARCH : fair ? WALTZ : null, Math.max(band, fair), band <= fair);
  }

  // Where to let them off: over land ahead of you, far enough to see them whole.
  _overhead(me, vehicle, fair) {
    const isl = this.world.islandAt(me.x, me.z);
    if (!isl) return null;
    if (fair) {
      const [x, z] = fair.at(0, 190);
      return { x, z, name: `the ${fair.name}` };
    }
    const yaw = vehicle?.heading ?? 0;
    for (const [turn, off] of [[0, 270], [0.4, 270], [-0.4, 270], [0.8, 260], [-0.8, 260], [0.3, 220], [-0.3, 220]]) {
      const [x, z] = [me.x + Math.sin(yaw + turn) * off, me.z + Math.cos(yaw + turn) * off];
      if (this.world.getHeight(x, z) < 1.5) continue;
      const town = isl.def.towns.map((t) => [Math.hypot(t.cx - x, t.cz - z), t.name]).sort((a, b) => a[0] - b[0])[0];
      return { x, z, name: town[0] < 420 ? town[1] : isl.def.name };
    }
    return null;
  }
}
