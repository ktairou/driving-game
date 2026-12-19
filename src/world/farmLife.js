import { Matrix, PBRMaterial, Quaternion, Vector3 } from "@babylonjs/core";
import { GeometryBuilder } from "../geom.js";
import { createNoise2D, mulberry32 } from "../noise.js";
import { fieldAt } from "./farmland.js";
import { rgb } from "./materials.js";

// What moves in the fields (fields.js): cows and sheep in the meadows, which
// graze, stroll about and trot out of your way, and tractors going up and down
// the ploughed fields.
//
// An animal is five parts (body, head, and two pairs of legs that swing
// against each other), each part one mesh drawn many times over. Only the
// nearest ones are drawn and moved.

const NEAR = 260; // metres off that animals are seen
const MOST = 34; // of each kind drawn at once
const SHY = 13; // metres: a car this near makes them trot off
const TRACTORS = 5; // in each country
const PLOUGH_SPEED = 2.4; // m/s
const LANE = 5; // metres between a tractor's passes

// --- Building them --------------------------------------------------------------

// Shapes with a colour at each corner, so that each animal is one material.
export class Painted extends GeometryBuilder {
  constructor() {
    super();
    this.extra = { name: "color", stride: 4, data: [] };
  }

  vertex(p, n, colour) {
    this.extra.data.push(...colour, 1);
    return this.addVertex(p, n, [0, 0]);
  }

  // A ball, squashed to (rx, ry, rz). `colour`: a colour, or (x, y, z) -> one.
  ball(x, y, z, rx, ry, rz, colour, around = 12, up = 8, lump = 0) {
    const first = this.vertexCount;
    for (let j = 0; j <= up; j++) {
      const a = (j / up) * Math.PI;
      for (let i = 0; i <= around; i++) {
        const b = ((i % around) / around) * Math.PI * 2;
        const n = [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)];
        const k = 1 + (lump ? lump * Math.sin(b * 5 + j * 2.1) * Math.sin(a * 6 + i) : 0);
        const p = [x + n[0] * rx * k, y + n[1] * ry * k, z + n[2] * rz * k];
        const m = [n[0] / rx, n[1] / ry, n[2] / rz];
        const l = Math.hypot(...m);
        this.vertex(p, m.map((v) => v / l), typeof colour === "function" ? colour(...p) : colour);
      }
    }
    const row = around + 1;
    for (let j = 0; j < up; j++) {
      for (let i = 0; i < around; i++) {
        const a = first + j * row + i;
        const n = this.normals.slice(a * 3, a * 3 + 3).map((v, q) => v + this.normals[(a + row + 1) * 3 + q]);
        this.addTriangle(a, a + 1, a + row + 1, n);
        this.addTriangle(a, a + row + 1, a + row, n);
      }
    }
  }

  // A box about (x, y, z), half sizes (hx, hy, hz), tipped forward by `tip`.
  box(x, y, z, hx, hy, hz, colour, tip = 0) {
    const [c, s] = [Math.cos(tip), Math.sin(tip)];
    const turn = ([a, b, d]) => [a, b * c - d * s, b * s + d * c];
    for (const [ax, sign] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]]) {
      const [u, v] = [(ax + 1) % 3, (ax + 2) % 3];
      const n = [0, 0, 0];
      n[ax] = sign;
      const ids = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
        const p = [0, 0, 0];
        p[ax] = sign * [hx, hy, hz][ax];
        p[u] = a * [hx, hy, hz][u];
        p[v] = b * [hx, hy, hz][v];
        const q = turn(p);
        return this.vertex([x + q[0], y + q[1], z + q[2]], turn(n), colour);
      });
      const f = turn(n);
      this.addTriangle(ids[0], ids[1], ids[2], f);
      this.addTriangle(ids[0], ids[2], ids[3], f);
    }
  }

  // A wheel across the x axis.
  wheel(x, y, z, r, half, tyre, hub, n = 16) {
    const ring = (q, rad, side, normal, colour) => this.vertex([x + side * half, y + Math.sin(q) * rad, z + Math.cos(q) * rad], normal, colour);
    for (let i = 0; i < n; i++) {
      const [a, b] = [(i / n) * Math.PI * 2, ((i + 1) / n) * Math.PI * 2];
      const mid = (a + b) / 2;
      const out = (q) => [0, Math.sin(q), Math.cos(q)];
      const t = [ring(a, r, -1, out(a), tyre), ring(b, r, -1, out(b), tyre), ring(b, r, 1, out(b), tyre), ring(a, r, 1, out(a), tyre)];
      this.addTriangle(t[0], t[1], t[2], out(mid));
      this.addTriangle(t[0], t[2], t[3], out(mid));
      for (const s of [-1, 1]) {
        const f = [s, 0, 0];
        for (const [r0, r1, colour] of [[r, r * 0.58, tyre], [r * 0.58, 0, hub]]) {
          const q = [ring(a, r0, s, f, colour), ring(b, r0, s, f, colour), ring(b, r1, s, f, colour), ring(a, r1, s, f, colour)];
          this.addTriangle(q[0], q[1], q[2], f);
          this.addTriangle(q[0], q[2], q[3], f);
        }
      }
    }
  }
}

const HOOF = [0.05, 0.045, 0.04];
const patches = createNoise2D(2718);

// The parts of an animal: body, head (about its own neck), and legs (about the hips).
function cow(coat, patch) {
  const skin = (x, y, z) => (patches(x * 1.7 + z * 1.3 + 9, y * 1.5 + z * 1.9) > 0.12 ? patch : coat);
  const body = new Painted();
  body.ball(0, 1.05, 0, 0.42, 0.44, 0.92, skin, 18, 12);
  body.ball(0, 1.12, 0.62, 0.36, 0.4, 0.4, skin, 14, 9);
  body.ball(0, 1.14, -0.62, 0.39, 0.38, 0.38, skin, 14, 9);
  body.ball(0, 0.66, -0.42, 0.16, 0.14, 0.2, [0.62, 0.34, 0.32], 8, 6);
  body.box(0, 1.02, -1.02, 0.025, 0.36, 0.025, patch, 0.08);
  body.ball(0, 0.64, -1.05, 0.06, 0.12, 0.06, patch, 6, 5);
  const head = new Painted();
  head.ball(0, 0.02, 0.16, 0.19, 0.24, 0.34, skin, 12, 8);
  head.ball(0, 0.05, 0.56, 0.16, 0.17, 0.3, patch, 12, 8);
  head.ball(0, -0.02, 0.8, 0.13, 0.12, 0.11, [0.66, 0.42, 0.38], 10, 6);
  for (const s of [-1, 1]) {
    head.ball(0.2 * s, 0.13, 0.4, 0.13, 0.05, 0.07, patch, 8, 5);
    head.ball(0.1 * s, 0.25, 0.42, 0.03, 0.09, 0.03, [0.7, 0.64, 0.52], 6, 5);
    head.ball(0.135 * s, 0.11, 0.62, 0.025, 0.028, 0.03, [0.01, 0.01, 0.01], 6, 4);
  }
  const legs = [0, 1].map((pair) => {
    const g = new Painted();
    for (const [s, z] of pair ? [[1, 0.58], [-1, -0.64]] : [[-1, 0.58], [1, -0.64]]) {
      g.box(0.23 * s, -0.3, z, 0.075, 0.36, 0.085, coat);
      g.box(0.23 * s, -0.7, z + 0.01, 0.07, 0.07, 0.085, HOOF);
    }
    return g;
  });
  return { body, head, legs, hip: 0.77, neck: [0, 1.28, 0.86], graze: 1.02, high: -0.18 };
}

function sheep(wool, face) {
  const body = new Painted();
  body.ball(0, 0.66, 0, 0.32, 0.31, 0.56, wool, 18, 12, 0.07);
  body.ball(0, 0.72, 0.34, 0.27, 0.27, 0.27, wool, 12, 8, 0.07);
  body.ball(0, 0.68, -0.56, 0.06, 0.13, 0.07, wool, 6, 5);
  const head = new Painted();
  head.ball(0, 0, 0.08, 0.14, 0.16, 0.2, wool, 10, 7, 0.06);
  head.ball(0, 0.02, 0.3, 0.09, 0.11, 0.18, face, 10, 7);
  for (const s of [-1, 1]) {
    head.ball(0.13 * s, 0.06, 0.2, 0.09, 0.03, 0.045, face, 7, 4);
    head.ball(0.075 * s, 0.06, 0.36, 0.016, 0.02, 0.02, [0.5, 0.4, 0.1], 5, 4);
  }
  const legs = [0, 1].map((pair) => {
    const g = new Painted();
    for (const [s, z] of pair ? [[1, 0.33], [-1, -0.35]] : [[-1, 0.33], [1, -0.35]]) g.box(0.15 * s, -0.2, z, 0.04, 0.24, 0.045, face);
    return g;
  });
  return { body, head, legs, hip: 0.43, neck: [0, 0.84, 0.5], graze: 0.95, high: -0.1 };
}

const KINDS = {
  blackCow: () => cow([0.72, 0.7, 0.66], [0.02, 0.02, 0.022]),
  brownCow: () => cow([0.66, 0.6, 0.5], [0.24, 0.085, 0.03]),
  sheep: () => sheep([0.72, 0.68, 0.58], [0.045, 0.04, 0.04]),
};

// A tractor with a plough behind it; its front is +z, its wheels on y = 0.
function tractorParts() {
  const RED = [0.5, 0.035, 0.02];
  const DARK = [0.03, 0.03, 0.032];
  const CREAM = [0.72, 0.66, 0.5];
  const GLASS = [0.05, 0.08, 0.1];
  const STEEL = [0.2, 0.21, 0.22];
  const body = new Painted();
  body.box(0, 1.12, 1.1, 0.34, 0.32, 0.95, RED);
  body.box(0, 1.1, 2.07, 0.3, 0.27, 0.03, DARK);
  for (const s of [-1, 1]) body.box(0.19 * s, 1.22, 2.1, 0.08, 0.07, 0.02, [0.9, 0.88, 0.75]);
  body.box(0, 0.72, 0.7, 0.2, 0.16, 1.4, DARK);
  body.box(0, 1.0, -0.45, 0.52, 0.22, 0.62, RED);
  for (const s of [-1, 1]) {
    body.box(0.75 * s, 1.5, -0.5, 0.24, 0.04, 0.62, RED);
    body.box(0.75 * s, 1.28, 0.1, 0.24, 0.24, 0.035, RED, 0.35);
    for (const z of [-0.98, 0.1]) body.box(0.5 * s, 1.86, z, 0.035, 0.64, 0.035, DARK);
    body.box(0.5 * s, 1.95, -0.44, 0.012, 0.46, 0.5, GLASS);
  }
  body.box(0, 1.95, 0.1, 0.47, 0.46, 0.012, GLASS);
  body.box(0, 1.95, -0.98, 0.47, 0.46, 0.012, GLASS);
  body.box(0, 2.52, -0.44, 0.62, 0.05, 0.7, CREAM);
  body.box(0.28, 1.72, 1.25, 0.04, 0.42, 0.04, DARK);
  // The plough: a beam with four shares.
  body.box(0, 0.75, -1.5, 0.05, 0.05, 0.6, STEEL);
  body.box(0, 0.75, -2.2, 1.35, 0.06, 0.06, [0.1, 0.22, 0.5]);
  for (const x of [-1.2, -0.4, 0.4, 1.2]) {
    body.box(x, 0.42, -2.3, 0.04, 0.34, 0.05, [0.1, 0.22, 0.5], -0.2);
    body.box(x + 0.06, 0.14, -2.4, 0.15, 0.13, 0.04, STEEL, -0.5);
  }
  const back = new Painted();
  for (const s of [-1, 1]) back.wheel(0.78 * s, 0, 0, 0.82, 0.21, DARK, CREAM, 20);
  const front = new Painted();
  for (const s of [-1, 1]) front.wheel(0.62 * s, 0, 0, 0.5, 0.14, DARK, CREAM, 16);
  return { body, back, front };
}

// --- The farm's day ----------------------------------------------------------------

const turnTo = (from, to, most) => {
  const d = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + Math.max(-most, Math.min(most, d));
};

export class FarmLife {
  // `fields`: what buildFields gave back. `hooks`: { moo(volume), baa(volume) }.
  constructor(scene, world, fields, hooks) {
    Object.assign(this, { world, hooks });
    const rand = (this.rand = mulberry32(4747));
    const mat = new PBRMaterial("farmLife", scene);
    mat.albedoColor = rgb(1, 1, 1);
    mat.metallic = 0;
    mat.roughness = 0.85;
    this.casters = [];
    const mesh = (g, name, many) => {
      const m = g.toMesh(name, scene);
      m.material = mat;
      m.isPickable = false;
      m.receiveShadows = true;
      if (many) {
        const data = new Float32Array(MOST * 16);
        m.thinInstanceSetBuffer("matrix", data, 16, false);
        m.thinInstanceCount = 0;
        m.alwaysSelectAsActiveMesh = true; // (its copies are all about the place)
        m.setEnabled(false);
        this.casters.push(m);
        return { m, data };
      }
      return m;
    };
    this.kinds = {};
    for (const [id, make] of Object.entries(KINDS)) {
      const a = make();
      this.kinds[id] = { ...a, list: [], parts: [mesh(a.body, `${id}Body`, true), mesh(a.head, `${id}Head`, true), ...a.legs.map((l, i) => mesh(l, `${id}Legs${i}`, true))] };
    }

    // A herd in each meadow with room for one.
    const ids = Object.keys(KINDS);
    this.herds = [];
    for (const at of fields.spots.meadow.values()) {
      if (at.spots.length < 8) continue;
      const kind = ids[Math.floor(rand() * 5) % 3];
      const want = Math.min(kind === "sheep" ? 12 : 8, Math.floor(at.spots.length / 3));
      const [hx, hz] = at.spots[Math.floor(rand() * at.spots.length)];
      // (They keep together: the places nearest one of them.)
      const near = [...at.spots].sort((a, b) => Math.hypot(a[0] - hx, a[1] - hz) - Math.hypot(b[0] - hx, b[1] - hz));
      const herd = { kind, at, x: hx, z: hz, r: 0, spots: near.slice(0, want * 3) };
      herd.r = Math.max(...herd.spots.map(([x, z]) => Math.hypot(x - hx, z - hz)));
      for (let k = 0; k < want; k++) {
        const [x, z] = herd.spots[k * 3];
        this.kinds[kind].list.push({ herd, x, z, y: null, yaw: rand() * 6.28, speed: 0, step: rand() * 6, size: (kind === "sheep" ? 0.95 : 1) * (0.88 + rand() * 0.2), head: 1, wait: rand() * 14, to: null });
      }
      this.herds.push(herd);
    }

    // The tractors: in the biggest ploughed fields, up and down.
    const parts = tractorParts();
    const first = { body: mesh(parts.body, "tractorBody"), back: mesh(parts.back, "tractorBack"), front: mesh(parts.front, "tractorFront") };
    this.tractors = [];
    const ploughed = [...fields.spots.plough.values()].sort((a, b) => b.spots.length - a.spots.length);
    const made = {};
    for (const at of ploughed) {
      const here = at.island.def.id;
      if ((made[here] ?? 0) >= TRACTORS) continue;
      const t = this._lanes(at);
      if (!t) continue;
      made[here] = (made[here] ?? 0) + 1;
      const k = this.tractors.length;
      const own = {};
      for (const [name, m] of Object.entries(first)) {
        own[name] = m.createInstance(`${name}_${k}`);
        own[name].isPickable = false;
        own[name].rotationQuaternion = new Quaternion();
        this.casters.push(own[name]);
      }
      this.tractors.push({ ...t, ...own, lane: 0, dir: 1, roll: 0, yaw: null, speed: 0, x: t.lanes[0][0][0], z: t.lanes[0][0][1] });
    }
    for (const m of Object.values(first)) m.isVisible = false;
    this.solids = [];
    this.call = 6;
    this._m = new Matrix();
    this._n = new Matrix();
    this._q = new Quaternion();
    this._s = new Vector3();
    this._p = new Vector3();
  }

  // Straight passes along a field's furrows that stay in it: [[from, to], ...].
  _lanes(at) {
    const [c, s] = [-Math.sin(at.turn), Math.cos(at.turn)]; // (the furrows run across the painted wave)
    const uv = at.spots.map(([x, z]) => [x * c + z * s, -x * s + z * c]);
    const vs = uv.map((p) => p[1]);
    const inside = (x, z) => {
      const f = fieldAt(at.island, x, z);
      return f && f.ix === at.ix && f.iz === at.iz && f.edge > 7;
    };
    const lanes = [];
    for (let v = Math.min(...vs); v <= Math.max(...vs); v += LANE) {
      const us = uv.filter((p) => Math.abs(p[1] - v) < 6).map((p) => p[0]);
      if (us.length < 3) continue;
      const [a, b] = [Math.min(...us), Math.max(...us)];
      if (b - a < 34 || us.length * 10 < (b - a) * 0.7) continue;
      const ends = [a, b].map((u) => [u * c - v * s, u * s + v * c]);
      if (!ends.every(([x, z]) => inside(x, z))) continue;
      lanes.push(ends);
    }
    return lanes.length >= 4 ? { lanes } : null;
  }

  // Shapes your car can't drive through, this frame.
  colliders() {
    return this.solids;
  }

  // `car`: yours, where it is and how fast; `you`: where you are.
  update(dt, you, car) {
    this._animals(dt, you, car);
    this._plough(dt, you, car);
    // Now and then one of them says something.
    this.call -= dt;
    if (this.call < 0) {
      this.call = 5 + this.rand() * 9;
      let best = null;
      for (const h of this.herds) {
        const d = Math.hypot(h.x - you.x, h.z - you.z);
        if (d < 95 && (!best || d < best.d)) best = { h, d };
      }
      if (best) this.hooks[best.h.kind === "sheep" ? "baa" : "moo"]((1 - best.d / 100) * 0.8);
    }
  }

  _animals(dt, you, car) {
    const { rand, world } = this;
    for (const kind of Object.values(this.kinds)) {
      let n = 0;
      for (const a of kind.list) {
        const { herd } = a;
        if (Math.hypot(herd.x - you.x, herd.z - you.z) > NEAR + herd.r || n >= MOST) continue;
        // --- What it does ---
        const dx = a.x - car.x;
        const dz = a.z - car.z;
        const d = Math.hypot(dx, dz);
        let want = 0;
        if (d < SHY && (car.speed > 1.5 || d < 4)) {
          a.to = null;
          a.flee = 1.4;
          a.away = Math.atan2(dx, dz);
        }
        if (a.flee > 0) {
          a.flee -= dt;
          want = 5.2;
          a.yaw = turnTo(a.yaw, a.away, 5 * dt);
        } else if (a.to) {
          const gone = Math.hypot(a.to[0] - a.x, a.to[1] - a.z);
          if (gone < 0.8) {
            a.to = null;
            a.wait = 6 + rand() * 18;
          } else {
            want = 0.7;
            a.yaw = turnTo(a.yaw, Math.atan2(a.to[0] - a.x, a.to[1] - a.z), 1.2 * dt);
          }
        } else if ((a.wait -= dt) < 0) a.to = herd.spots[Math.floor(rand() * herd.spots.length)];
        a.speed += Math.max(-6 * dt, Math.min(4 * dt, want - a.speed));
        if (a.speed > 0.02) {
          const nx = a.x + Math.sin(a.yaw) * a.speed * dt;
          const nz = a.z + Math.cos(a.yaw) * a.speed * dt;
          const f = fieldAt(herd.at.island, nx, nz);
          // (Kept in by the hedges, and off the road.)
          if (f && f.ix === herd.at.ix && f.iz === herd.at.iz && f.edge > 2 && world.getRoadDistance(nx, nz) > 17) {
            a.x = nx;
            a.z = nz;
            a.y = null;
          } else {
            a.speed = 0;
            a.away = (a.away ?? a.yaw) + 2.2;
            a.to = null;
          }
          a.step += dt * (3 + a.speed * 2.6);
        }
        a.y ??= world.getHeight(a.x, a.z);
        const down = a.speed < 0.2 && !(a.flee > 0) && a.wait % 9 > 1.6 ? 1 : 0;
        a.head += Math.max(-dt * 1.3, Math.min(dt * 1.3, down - a.head));
        // --- Where its parts go ---
        const swing = Math.sin(a.step) * Math.min(0.55, a.speed * 0.32);
        const nod = down ? Math.sin(a.wait * 2.3) * 0.06 : 0;
        Quaternion.RotationYawPitchRollToRef(a.yaw, 0, 0, this._q);
        this._s.setAll(a.size);
        Matrix.ComposeToRef(this._s, this._q, this._p.set(a.x, a.y, a.z), this._m);
        this._m.copyToArray(kind.parts[0].data, n * 16);
        const part = (p, pitch, x, y, z) => {
          Quaternion.RotationYawPitchRollToRef(0, pitch, 0, this._q);
          this._s.setAll(1);
          Matrix.ComposeToRef(this._s, this._q, this._p.set(x, y, z), this._n);
          this._n.multiplyToRef(this._m, this._n);
          this._n.copyToArray(p.data, n * 16);
        };
        part(kind.parts[1], kind.high + (kind.graze - kind.high) * a.head + nod, ...kind.neck);
        part(kind.parts[2], swing, 0, kind.hip, 0);
        part(kind.parts[3], -swing, 0, kind.hip, 0);
        n++;
      }
      for (const { m } of kind.parts) {
        m.setEnabled(n > 0);
        m.thinInstanceCount = n;
        if (n) m.thinInstanceBufferUpdated("matrix");
      }
    }
  }

  _plough(dt, you, car) {
    this.solids.length = 0;
    for (const t of this.tractors) {
      const far = Math.hypot(t.x - you.x, t.z - you.z);
      const on = far < 520;
      for (const m of [t.body, t.back, t.front]) if (m.isEnabled() !== on) m.setEnabled(on);
      if (!on) continue;
      const to = t.lanes[t.lane][t.dir > 0 ? 1 : 0];
      const gone = Math.hypot(to[0] - t.x, to[1] - t.z);
      const aim = Math.atan2(to[0] - t.x, to[1] - t.z);
      t.yaw ??= aim;
      // (It waits for you if you're in its way.)
      const [cx, cz] = [car.x - t.x, car.z - t.z];
      const ahead = cx * Math.sin(t.yaw) + cz * Math.cos(t.yaw);
      const blocked = ahead > -1 && ahead < 9 && Math.abs(cx * Math.cos(t.yaw) - cz * Math.sin(t.yaw)) < 2.6;
      if (gone < 1.6) {
        // Round to the next pass, and back over them all at the end.
        t.dir = -t.dir;
        t.lane = (t.lane + 1) % t.lanes.length;
      }
      const off = Math.abs(Math.atan2(Math.sin(aim - t.yaw), Math.cos(aim - t.yaw)));
      const want = blocked ? 0 : PLOUGH_SPEED * (off > 0.6 ? 0.55 : 1);
      t.speed += Math.max(-4 * dt, Math.min(1.5 * dt, want - t.speed));
      t.yaw = turnTo(t.yaw, aim, t.speed * 0.42 * dt);
      const [s, c] = [Math.sin(t.yaw), Math.cos(t.yaw)];
      t.x += s * t.speed * dt;
      t.z += c * t.speed * dt;
      t.roll += t.speed * dt;
      const at = (f) => this.world.getHeight(t.x + s * f, t.z + c * f);
      const [yb, yf] = [at(-0.5), at(1.5)];
      const pitch = -Math.atan2(yf - yb, 2);
      const y = yb + (yf - yb) * 0.25;
      Quaternion.RotationYawPitchRollToRef(t.yaw, pitch, 0, t.body.rotationQuaternion);
      t.body.position.set(t.x, y, t.z);
      t.back.position.set(t.x - s * 0.5, yb + 0.8, t.z - c * 0.5);
      Quaternion.RotationYawPitchRollToRef(t.yaw, t.roll / 0.82, 0, t.back.rotationQuaternion);
      t.front.position.set(t.x + s * 1.5, yf + 0.48, t.z + c * 1.5);
      Quaternion.RotationYawPitchRollToRef(t.yaw, t.roll / 0.5, 0, t.front.rotationQuaternion);
      if (far < 30) for (const f of [-1.9, -0.3, 1.2]) this.solids.push({ x: t.x + s * f, z: t.z + c * f, r: 1.05 });
    }
  }
}
