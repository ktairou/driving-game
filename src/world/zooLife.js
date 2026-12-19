import { MaterialPluginBase, Matrix, Mesh, PBRMaterial, Quaternion, Vector3, VertexData } from "@babylonjs/core";
import { mulberry32 } from "../noise.js";
import { rgb } from "./materials.js";
import { SPECIES } from "./zoos.js";

// The zoos' animals (zoos.js has their pens). Each kind is one smooth mesh,
// made by tools/make-animals.mjs, drawn many times over. Its markings are
// worked out on its skin as it's drawn, and its legs and head are moved by
// the graphics chip: each corner knows its limb, and each animal its stride.
//
// They are fetched the first time you come near a zoo, and only the zoo
// you're at is drawn and moved.

const FETCH = 900; // metres off that they are fetched
const NEAR = 300; // ...and seen
const FILE = "assets/animals.bin";

// Which markings each has (in the shader below).
const MARKS = { zebra: 1, tiger: 2, giraffe: 3, elephant: 4, rhino: 4, hippo: 4, lion: 5, bear: 5, panda: 5, camel: 5, kangaroo: 5, crocodile: 6, tortoise: 7, penguin: 8, flamingo: 8, ostrich: 8 };

const NOISE = `
float zooHash(vec3 p) { p = fract(p * vec3(0.1031, 0.103, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float zooNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(zooHash(i), zooHash(i + vec3(1, 0, 0)), f.x), mix(zooHash(i + vec3(0, 1, 0)), zooHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(zooHash(i + vec3(0, 0, 1)), zooHash(i + vec3(1, 0, 1)), f.x), mix(zooHash(i + vec3(0, 1, 1)), zooHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
// The two nearest of a scatter of points (patches, scales), and the nearest's number.
vec3 zooCells(vec3 p) {
  vec3 i = floor(p);
  vec3 r = vec3(9.0, 9.0, 0.0);
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 c = i + vec3(x, y, z);
    float h = zooHash(c);
    vec3 q = c + 0.5 + 0.38 * (vec3(h, fract(h * 57.3), fract(h * 91.7)) - 0.5) * 2.0;
    float d = distance(q, p);
    if (d < r.x) r = vec3(d, r.x, h); else if (d < r.y) r.y = d;
  }
  return r;
}`;

class AnimalLook extends MaterialPluginBase {
  constructor(material) {
    super(material, "AnimalLook", 220, { ANIMALLOOK: false });
    this._enable(true);
  }

  getClassName() {
    return "AnimalLook";
  }

  prepareDefines(defines) {
    defines.ANIMALLOOK = true;
  }

  getAttributes(attributes) {
    attributes.push("limb", "anim");
  }

  getCustomCode(shaderType) {
    if (shaderType === "vertex") {
      return {
        CUSTOM_VERTEX_DEFINITIONS: `
          attribute vec4 limb; // how much it swings, about where (y, z), and how much marking it has (+2: the head)
          attribute vec4 anim; // stride, how far, the head's nod, the markings
          varying vec4 vZoo;
          varying float vZooMuch;
          vec2 zooTurn(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(v.x * c - v.y * s, v.x * s + v.y * c); }`,
        CUSTOM_VERTEX_UPDATE_POSITION: `
          vZoo = vec4(position, anim.w);
          vZooMuch = limb.w > 1.5 ? limb.w - 2.0 : limb.w;
          float zooAngle = limb.w > 1.5 ? anim.z * limb.x : sin(anim.x) * anim.y * limb.x;
          positionUpdated.yz = limb.yz + zooTurn(positionUpdated.yz - limb.yz, zooAngle);`,
        CUSTOM_VERTEX_UPDATE_NORMAL: "normalUpdated.yz = zooTurn(normalUpdated.yz, zooAngle);",
      };
    }
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `varying vec4 vZoo;\nvarying float vZooMuch;\n${NOISE}`,
      CUSTOM_FRAGMENT_UPDATE_ALBEDO: `
        #ifdef ANIMALLOOK
        {
          vec3 zp = vZoo.xyz;
          int mark = int(vZoo.w + 0.5);
          float much = vZooMuch;
          float zn = zooNoise(zp * 7.0);
          if (mark == 1) {
            // Zebra: round the body, then across the legs.
            float leg = smoothstep(0.98, 0.72, zp.y) * step(0.0, much);
            float t = mix(zp.z * 46.0 + abs(zp.x) * 16.0 + (zp.y - 1.1) * 18.0 * sign(zp.z), zp.y * 62.0, leg) + zn * 2.6;
            surfaceAlbedo = mix(surfaceAlbedo, vec3(0.016, 0.014, 0.014), smoothstep(-0.12, 0.2, sin(t)) * much);
          } else if (mark == 2) {
            float leg = smoothstep(0.75, 0.5, zp.y);
            float t = mix(zp.z * 34.0 + abs(zp.x) * 9.0, zp.y * 46.0, leg) + zooNoise(zp * 5.0) * 7.0;
            float s = smoothstep(0.42, 0.62, sin(t)) * smoothstep(0.22, 0.4, zooNoise(zp * 4.0 + 9.0));
            surfaceAlbedo = mix(surfaceAlbedo, vec3(0.014, 0.01, 0.008), s * smoothstep(0.15, 0.6, much));
          } else if (mark == 3) {
            vec3 c = zooCells(zp * vec3(3.6, 3.2, 3.6) + zn * 0.25);
            float patch_ = smoothstep(0.07, 0.15, c.y - c.x) * smoothstep(0.25, 0.7, much) * smoothstep(0.75, 1.25, zp.y);
            surfaceAlbedo = mix(surfaceAlbedo, mix(vec3(0.3, 0.115, 0.03), vec3(0.2, 0.07, 0.02), c.z), patch_);
          } else if (mark == 4) {
            // Thick creased skin.
            float crease = abs(sin(zp.y * 30.0 + zooNoise(zp * vec3(6.0, 11.0, 6.0)) * 13.0));
            surfaceAlbedo *= 0.74 + 0.4 * zn * (0.6 + 0.8 * zooNoise(zp * 24.0)) + 0.08 * smoothstep(0.0, 0.35, crease);
          } else if (mark == 5) {
            surfaceAlbedo *= 0.76 + 0.48 * zooNoise(zp * vec3(52.0, 16.0, 30.0)) * (0.6 + 0.8 * zn);
          } else if (mark == 6) {
            vec3 c = zooCells(zp * vec3(17.0, 17.0, 14.0));
            surfaceAlbedo *= (0.55 + 0.6 * smoothstep(0.02, 0.2, c.y - c.x)) * (0.7 + 0.7 * zooNoise(zp * 5.0));
          } else if (mark == 7) {
            vec3 c = zooCells(zp * vec3(4.2, 2.0, 4.2) + 0.3);
            float ring = 0.5 + 0.5 * sin(c.x * 34.0);
            vec3 shell = mix(vec3(0.1, 0.06, 0.025), vec3(0.3, 0.21, 0.08), ring * 0.5 + 0.5 * smoothstep(0.35, 0.0, c.x));
            surfaceAlbedo = mix(surfaceAlbedo * (0.8 + 0.4 * zooNoise(zp * 30.0)), shell * smoothstep(0.01, 0.09, c.y - c.x), much);
          } else {
            surfaceAlbedo *= 0.84 + 0.32 * zooNoise(zp * vec3(40.0, 18.0, 24.0));
          }
        }
        #endif`,
    };
  }
}

// The file: how it's laid out is in tools/make-animals.mjs.
function unpack(scene, buffer, material) {
  const view = new DataView(buffer);
  const n = view.getUint32(0, true);
  const list = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, n)));
  let at = 4 + n;
  const kinds = {};
  for (const h of list) {
    const positions = new Float32Array(h.vertices * 3);
    const normals = new Float32Array(h.vertices * 3);
    const colours = new Float32Array(h.vertices * 4);
    const limbs = new Float32Array(h.vertices * 4);
    for (let i = 0; i < h.vertices; i++) {
      const b = at + i * 16;
      for (let q = 0; q < 3; q++) {
        positions[i * 3 + q] = view.getInt16(b + q * 2, true) / h.scale;
        normals[i * 3 + q] = view.getInt8(b + 6 + q) / 127;
        colours[i * 4 + q] = (view.getUint8(b + 9 + q) / 255) ** 2;
      }
      colours[i * 4 + 3] = 1;
      const l = view.getUint8(b + 13);
      const [py, pz] = l ? h.pivots[l - 1] : [0, 0];
      limbs.set([view.getInt8(b + 14) / 127, py, pz, view.getUint8(b + 12) / 255 + (l === 3 ? 2 : 0)], i * 4);
    }
    at += h.vertices * 16;
    const indices = new Uint16Array(buffer.slice(at, at + h.indices * 2));
    at += h.indices * 2 + ((4 - ((h.indices * 2) % 4)) % 4);
    const mesh = new Mesh(`zoo_${h.id}`, scene);
    const data = new VertexData();
    Object.assign(data, { positions, normals, colors: colours, indices });
    data.applyToMesh(mesh);
    mesh.setVerticesData("limb", limbs, false, 4);
    mesh.hasVertexAlpha = false;
    mesh.material = material;
    mesh.isPickable = false;
    mesh.receiveShadows = true;
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.geometry.fixed = true;
    const most = SPECIES[h.id].n;
    const matrices = new Float32Array(most * 16);
    const anim = new Float32Array(most * 4);
    mesh.thinInstanceSetBuffer("matrix", matrices, 16, false);
    mesh.thinInstanceSetBuffer("anim", anim, 4, false);
    mesh.thinInstanceCount = 0;
    mesh.setEnabled(false);
    kinds[h.id] = { mesh, matrices, anim, long: h.long, high: h.high };
  }
  return kinds;
}

const turnTo = (from, to, most) => {
  const d = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + Math.max(-most, Math.min(most, d));
};

export class ZooLife {
  // `hooks`: { caster(mesh), call(kind, volume) }.
  constructor(scene, world, zoos, hooks) {
    Object.assign(this, { scene, world, zoos, hooks });
    this.rand = mulberry32(9091);
    this.material = new PBRMaterial("zooAnimals", scene);
    this.material.albedoColor = rgb(1, 1, 1);
    this.material.metallic = 0;
    this.material.roughness = 0.82;
    new AnimalLook(this.material);
    this.kinds = null;
    this.here = null; // the zoo you're at
    this.call = 5;
    this._q = new Quaternion();
    this._s = new Vector3();
    this._p = new Vector3();
    this._m = new Matrix();
  }

  async _fetch() {
    this.fetching = true;
    try {
      const got = await fetch(FILE);
      if (!got.ok) throw new Error(got.status);
      this.kinds = unpack(this.scene, await got.arrayBuffer(), this.material);
      for (const k of Object.values(this.kinds)) this.hooks.caster(k.mesh);
    } catch (e) {
      console.warn("The zoo's animals didn't load", e);
      setTimeout(() => (this.fetching = false), 20000); // (and try again)
    }
  }

  // Somewhere free in a pen.
  _spot(p, r) {
    const { rand } = this;
    for (let k = 0; k < 30; k++) {
      const u = p.u0 + r + rand() * (p.u1 - p.u0 - 2 * r);
      const w = p.w0 + r + rand() * (p.w1 - p.w0 - 2 * r);
      if (!p.solid.some(([a, b, q]) => Math.hypot(a - u, b - w) < q + r * 0.6)) return [u, w];
    }
    return [(p.u0 + p.u1) / 2, (p.w0 + p.w1) / 2];
  }

  // Is the straight way there clear of rocks and the like?
  _clear(p, a, to, r) {
    const [du, dw] = [to[0] - a.u, to[1] - a.w];
    const l2 = du * du + dw * dw || 1;
    return !p.solid.some(([u, w, q]) => {
      const t = Math.max(0, Math.min(1, ((u - a.u) * du + (w - a.w) * dw) / l2));
      return Math.hypot(a.u + du * t - u, a.w + dw * t - w) < q + r * 0.5;
    });
  }

  _arrive(zoo) {
    this.here = zoo;
    for (const p of zoo.pens) {
      const s = SPECIES[p.kind];
      const r = Math.min(3.2, this.kinds[p.kind].long * 0.75 + 0.5);
      p.animals ??= Array.from({ length: s.n }, (_, k) => {
        const [u, w] = this._spot(p, r);
        return { u, w, r, yaw: this.rand() * 6.28, speed: 0, step: this.rand() * 6, size: k && s.n > 1 && k === s.n - 1 && s.n < 6 ? 0.62 : 0.92 + this.rand() * 0.14, wait: this.rand() * 8, nod: 0, to: null };
      });
    }
  }

  _leave() {
    for (const k of Object.values(this.kinds)) k.mesh.setEnabled(false);
    this.here = null;
  }

  // `you`: where you are.
  update(dt, you) {
    let best = null;
    let bd = FETCH;
    for (const z of this.zoos) {
      const d = Math.hypot(z.x - you.x, z.z - you.z);
      if (d < bd) [best, bd] = [z, d];
    }
    if (!this.kinds) {
      if (best && !this.fetching) this._fetch();
      return;
    }
    if (!best || bd > NEAR) {
      if (this.here) this._leave();
      return;
    }
    if (this.here !== best) {
      if (this.here) this._leave();
      this._arrive(best);
    }
    const z = best;
    const turn = Math.atan2(-z.tz, z.tx);
    const used = {};
    for (const p of z.pens) {
      const s = SPECIES[p.kind];
      const kind = this.kinds[p.kind];
      p.animals.forEach((a, k) => {
        this._move(a, p, s, dt);
        const n = (used[p.kind] = (used[p.kind] ?? -1) + 1);
        const [x, zz] = z.at(a.u, a.w);
        const pool = p.pool && ((a.u - p.pool.u) / p.pool.ru) ** 2 + ((a.w - p.pool.w) / p.pool.rw) ** 2 < 1;
        // (Deep in the water, or only wading.)
        const want = pool ? (p.kind === "hippo" ? -0.5 : p.kind === "crocodile" ? -0.12 : -0.05) : 0;
        a.sink = (a.sink ?? 0) + (want - (a.sink ?? 0)) * Math.min(1, dt * 1.5);
        const hop = s.hop && a.speed > 0.15 ? Math.abs(Math.sin(a.step)) * 0.45 : 0;
        const sway = s.waddle ? Math.sin(a.step) * Math.min(0.16, a.speed * 0.4) : 0;
        const tip = s.hop && a.speed > 0.15 ? 0.22 * Math.cos(a.step) : 0;
        Quaternion.RotationYawPitchRollToRef(a.yaw + turn, tip, sway, this._q);
        this._s.setAll(a.size);
        Matrix.ComposeToRef(this._s, this._q, this._p.set(x, z.y + a.sink * a.size + hop, zz), this._m);
        this._m.copyToArray(kind.matrices, n * 16);
        kind.anim.set([a.step, Math.min(0.5, a.speed * (a.long ?? 0.42)), a.nod + Math.sin(a.step * 0.5 + k) * 0.03, MARKS[p.kind]], n * 4);
      });
      const { mesh } = kind;
      mesh.thinInstanceCount = used[p.kind] + 1;
      mesh.thinInstanceBufferUpdated("matrix");
      mesh.thinInstanceBufferUpdated("anim");
      mesh.setEnabled(true);
    }
    // Now and then one calls out.
    if ((this.call -= dt) < 0) {
      this.call = 7 + this.rand() * 10;
      const p = z.pens[Math.floor(this.rand() * z.pens.length)];
      const [x, zz] = z.at((p.u0 + p.u1) / 2, (p.w0 + p.w1) / 2);
      const d = Math.hypot(x - you.x, zz - you.z);
      if (d < 70) this.hooks.call(p.kind, 1 - d / 75);
    }
  }

  // Stands about, looks round, eats, and strolls somewhere else in its pen.
  _move(a, p, s, dt) {
    const { rand } = this;
    let want = 0;
    if (a.to) {
      const [du, dw] = [a.to[0] - a.u, a.to[1] - a.w];
      if (Math.hypot(du, dw) < 0.5) {
        a.to = null;
        a.wait = 4 + rand() * 12;
      } else {
        const yaw = Math.atan2(du, dw);
        const off = Math.abs(Math.atan2(Math.sin(yaw - a.yaw), Math.cos(yaw - a.yaw)));
        a.yaw = turnTo(a.yaw, yaw, dt * (s.pace < 0.4 ? 0.6 : 1.3));
        want = off < 0.7 ? s.pace : s.pace * 0.15;
      }
    } else if ((a.wait -= dt) < 0) {
      const to = this._spot(p, a.r);
      if (this._clear(p, a, to, a.r)) a.to = to;
      else a.wait = 0.2;
    }
    // (Not through another one.)
    for (const b of p.animals) {
      if (b === a) continue;
      const [du, dw] = [a.u - b.u, a.w - b.w];
      const d = Math.hypot(du, dw) || 0.01;
      const gap = (a.r + b.r) * 0.55;
      if (d < gap) {
        a.u += (du / d) * (gap - d) * Math.min(1, dt * 2);
        a.w += (dw / d) * (gap - d) * Math.min(1, dt * 2);
      }
    }
    a.speed += Math.max(-2 * dt, Math.min(1.5 * dt, want - a.speed));
    a.u = Math.max(p.u0 + a.r * 0.7, Math.min(p.u1 - a.r * 0.7, a.u + Math.sin(a.yaw) * a.speed * dt));
    a.w = Math.max(p.w0 + a.r * 0.7, Math.min(p.w1 - a.r * 0.7, a.w + Math.cos(a.yaw) * a.speed * dt));
    a.step += dt * (s.hop ? 7 : 1.2 + (a.speed * 4.2) / Math.max(0.5, this.kinds[p.kind].high * 0.45));
    // Its head: down to eat, or up.
    const down = a.speed < 0.1 && a.wait % 7 > 3.5 ? (p.kind === "giraffe" ? -0.15 : 0.32) : 0;
    a.nod += (down - a.nod) * Math.min(1, dt * 1.4);
  }
}
