import { DynamicTexture, MaterialPluginBase, PBRMaterial, Texture } from "@babylonjs/core";
import { Painted } from "./farmLife.js";
import { rgb } from "./materials.js";

// What the events (eventGrounds.js, eventLife.js) are built with: coloured
// shapes, one picture of all their signs, and a material that glows in its own
// colours after dark.

export const RED = [0.72, 0.03, 0.035];
export const YELLOW = [0.95, 0.6, 0.03];
export const BLUE = [0.03, 0.17, 0.62];
export const SKY = [0.1, 0.5, 0.85];
export const GREEN = [0.04, 0.42, 0.12];
export const PINK = [0.9, 0.16, 0.42];
export const PURPLE = [0.3, 0.06, 0.5];
export const ORANGE = [0.95, 0.25, 0.02];
export const WHITE = [0.88, 0.88, 0.85];
export const CREAM = [0.85, 0.72, 0.48];
export const STEEL = [0.5, 0.53, 0.57];
export const WOOD = [0.3, 0.15, 0.06];
export const BLACK = [0.02, 0.02, 0.025];
export const PARTY = [RED, YELLOW, SKY, GREEN, PINK, PURPLE, ORANGE];

// The signs: the name, then [x, y, w, h] in the picture.
const W = 1024;
const H = 512;
const BIG = [["FUNFAIR", "#c01824", "#ffd84a"], ["CAR SHOW", "#14306e", "#ffffff"], ["CARNIVAL", "#6a1a8c", "#ffd84a"]];
const SMALL = ["TICKETS", "CANDYFLOSS", "HOOK A DUCK", "HOT DOGS", "RING TOSS", "ICE CREAM", "TEDDIES", "DRINKS"];
export const SIGN = {};
BIG.forEach(([name], k) => (SIGN[name] = [0, k * 96, W, 96]));
SMALL.forEach((name, k) => (SIGN[name] = [(k % 4) * 256, 288 + Math.floor(k / 4) * 80, 256, 80]));

function signPicture(scene) {
  const t = new DynamicTexture("eventSigns", { width: W, height: H }, scene, true, Texture.TRILINEAR_SAMPLINGMODE);
  t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE;
  t.anisotropicFilteringLevel = 8;
  const c = t.getContext();
  // (White along the bottom: everything that isn't a sign is coloured from there.)
  c.fillStyle = "#ffffff";
  c.fillRect(0, 0, W, H);
  c.textAlign = "center";
  c.textBaseline = "middle";
  const plate = ([x, y, w, h], name, back, ink, size) => {
    c.fillStyle = back;
    c.fillRect(x, y, w, h);
    c.strokeStyle = ink;
    c.lineWidth = 4;
    c.strokeRect(x + 6, y + 6, w - 12, h - 12);
    c.fillStyle = ink;
    c.font = `900 ${size}px Segoe UI, Helvetica, Arial, sans-serif`;
    c.fillText(name, x + w / 2, y + h / 2 + 3, w - 30);
  };
  for (const [name, back, ink] of BIG) plate(SIGN[name], name, back, ink, 72);
  SMALL.forEach((name, k) => plate(SIGN[name], name, ["#c01824", "#d23c86", "#1769b8", "#b84a10"][(k + (k >> 2)) % 4], "#ffffff", 36));
  t.update();
  return t;
}

// Glows in whatever colour it is, `level` strong.
class Glow extends MaterialPluginBase {
  constructor(material) {
    super(material, "EventGlow", 230, { EVENTGLOW: false });
    this.level = 0;
    this._enable(true);
  }

  getClassName() {
    return "EventGlow";
  }

  prepareDefines(defines) {
    defines.EVENTGLOW = true;
  }

  getUniforms() {
    return { ubo: [{ name: "eventGlow", size: 1, type: "float" }], fragment: "#ifdef EVENTGLOW\nuniform float eventGlow;\n#endif" };
  }

  bindForSubMesh(buffer) {
    buffer.updateFloat("eventGlow", this.level);
  }

  getCustomCode(shaderType) {
    if (shaderType !== "fragment") return null;
    return {
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: `
        #ifdef EVENTGLOW
          finalEmissive += surfaceAlbedo * eventGlow;
        #endif`,
    };
  }
}

// { paint, bulbsA, bulbsB, balloon }, each with `.glow`.
export function eventMaterials(scene) {
  const picture = signPicture(scene);
  const make = (name, roughness, level) => {
    const m = new PBRMaterial(name, scene);
    m.albedoColor = rgb(1, 1, 1);
    m.metallic = 0;
    m.roughness = roughness;
    m.glow = new Glow(m);
    m.glow.level = level;
    return m;
  };
  const paint = make("eventPaint", 0.5, 0);
  paint.albedoTexture = picture;
  return { paint, bulbsA: make("eventBulbsA", 0.4, 1), bulbsB: make("eventBulbsB", 0.4, 1), balloon: make("eventBalloon", 0.7, 0) };
}

export class Kit extends Painted {
  // A tapering drum standing up from y0 (radius r0) to y1 (radius r1), closed
  // at the top. `colour`: one, or (which side) -> one, for stripes.
  drum(x, z, y0, y1, r0, r1, colour, n = 16, cap = true) {
    const of = typeof colour === "function" ? colour : () => colour;
    const slope = (r0 - r1) / (Math.hypot(y1 - y0, r0 - r1) || 1);
    const flat = Math.sqrt(1 - slope * slope);
    for (let i = 0; i < n; i++) {
      const [a, b] = [(i / n) * Math.PI * 2, ((i + 1) / n) * Math.PI * 2];
      const c = of(i);
      const at = (q, r, y) => [x + Math.sin(q) * r, y, z + Math.cos(q) * r];
      const no = (q) => [Math.sin(q) * flat, slope, Math.cos(q) * flat];
      const v = [this.vertex(at(a, r0, y0), no(a), c), this.vertex(at(b, r0, y0), no(b), c), this.vertex(at(b, r1, y1), no(b), c), this.vertex(at(a, r1, y1), no(a), c)];
      const f = no((a + b) / 2);
      this.addTriangle(v[0], v[1], v[2], f);
      if (r1 > 0.001) this.addTriangle(v[0], v[2], v[3], f);
      if (cap && r1 > 0.02) {
        const up = [0, 1, 0];
        this.addTriangle(this.vertex(at(a, r1, y1), up, c), this.vertex(at(b, r1, y1), up, c), this.vertex([x, y1, z], up, c), up);
      }
    }
  }

  // A pole from p to q.
  tube(p, q, r, colour, sides = 6) {
    const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
    const l = Math.hypot(...d) || 1;
    const t = d.map((v) => v / l);
    const up = Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const u0 = cr(t, up);
    const k = Math.hypot(...u0);
    const u = u0.map((v) => v / k);
    const w = cr(t, u);
    const out = (a) => [0, 1, 2].map((i) => u[i] * Math.cos(a) + w[i] * Math.sin(a));
    for (let i = 0; i < sides; i++) {
      const [a, b] = [out((i / sides) * Math.PI * 2), out(((i + 1) / sides) * Math.PI * 2)];
      const on = (c, n) => c.map((v, j) => v + n[j] * r);
      const v = [this.vertex(on(p, a), a, colour), this.vertex(on(p, b), b, colour), this.vertex(on(q, b), b, colour), this.vertex(on(q, a), a, colour)];
      const f = [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
      this.addTriangle(v[0], v[1], v[2], f);
      this.addTriangle(v[0], v[2], v[3], f);
    }
  }

  // A flat four-sided piece, facing n.
  flat(p0, p1, p2, p3, n, colour) {
    const v = [p0, p1, p2, p3].map((p) => this.vertex(p, n, colour));
    this.addTriangle(v[0], v[1], v[2], n);
    this.addTriangle(v[0], v[2], v[3], n);
  }

  // A sign standing at (x, y, z) (its middle), w by h, readable by anyone
  // looking along +z (`back`: looking along -z).
  sign(name, x, y, z, w, h, back = false) {
    const [a, b, c, d] = SIGN[name];
    const [u0, u1, v0, v1] = [a / W, (a + c) / W, 1 - (b + d) / H, 1 - b / H];
    const s = back ? -1 : 1;
    const n = [0, 0, -s];
    const put = (i, j, u, v) => {
      this.extra.data.push(1, 1, 1, 1);
      return this.addVertex([x + (s * i * w) / 2, y + (j * h) / 2, z], n, [u, v]);
    };
    const v = [put(-1, -1, u0, v0), put(1, -1, u1, v0), put(1, 1, u1, v1), put(-1, 1, u0, v1)];
    this.addTriangle(v[0], v[1], v[2], n);
    this.addTriangle(v[0], v[2], v[3], n);
  }

  // Another one's shapes put at (x, y, z), turned by `yaw`.
  put(kit, x, y, z, yaw = 0) {
    const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
    const first = this.vertexCount;
    const turn = (a, i) => [a[i] * c + a[i + 2] * s, a[i + 1], a[i + 2] * c - a[i] * s];
    for (let i = 0; i < kit.vertexCount; i++) {
      const p = turn(kit.positions, i * 3);
      this.positions.push(p[0] + x, p[1] + y, p[2] + z);
      this.normals.push(...turn(kit.normals, i * 3));
      this.uvs.push(kit.uvs[i * 2], kit.uvs[i * 2 + 1]);
      this.extra.data.push(...kit.extra.data.slice(i * 4, i * 4 + 4));
    }
    for (const i of kit.indices) this.indices.push(first + i);
  }

  mesh(name, scene, material, parent = null) {
    const m = this.toMesh(name, scene);
    m.material = material;
    m.isPickable = false;
    m.receiveShadows = true;
    m.parent = parent;
    return m;
  }
}

// Strings of little lights from p to q, sagging: every other one in a, the rest in b.
export function bulbs(a, b, p, q, n, sag = 0, r = 0.11) {
  for (let i = 0; i < n; i++) {
    const t = n > 1 ? i / (n - 1) : 0.5;
    (i % 2 ? a : b).ball(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t - sag * 4 * t * (1 - t), p[2] + (q[2] - p[2]) * t, r, r, r, [[1, 0.75, 0.25], [1, 0.12, 0.1], [0.15, 0.6, 1], [0.2, 0.9, 0.25]][(i >> 1) % 4], 5, 3);
  }
}
