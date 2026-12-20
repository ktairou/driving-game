import { Color3, Matrix, PBRMaterial, Quaternion, Vector3, VertexBuffer } from "@babylonjs/core";
import { GeometryBuilder } from "../geom.js";
import { mulberry32 } from "../noise.js";
import { lookOf, makeLights } from "./xmasLights.js";

// Christmas trees in your house: a big one by the living room window with
// presents under it, and small ones in pots round the other rooms, hung with
// baubles, tinsel and the same lights as the trees outside (xmasLights.js).
// (The rooms' lamps light them: homeInside.js.)

const H = 5.2; // how high the shape is made; each tree is scaled to its own height
// [floor, u, w, height (m), how many presents, how far off the floor]
const TREES = [
  [0, 9.1, -5.05, 2.45, 8, 0], // the living room
  [0, -3.65, 6.1, 1.35, 1, 0], // the dining room
  [0, -8.75, -3.45, 0.52, 0, 0.94], // on the kitchen island
  [0, 2.4, -3.3, 1.4, 1, 0], // the hall
  [1, 2.45, -6.2, 1.25, 0, 0], // the landing
  [1, -10.95, 0.75, 1.15, 1, 0], // the second bedroom
  [1, 7.1, -6.05, 1.5, 2, 0], // the main bedroom
  [2, -2.45, -6.2, 1.2, 0, 0], // the top landing
  [2, -3.65, 6.1, 1.3, 1, 0], // the study
  [2, 10.6, -5.75, 1.55, 2, 0], // the cinema
];
const TIERS = 12;
const tier = (i) => {
  const t = i / (TIERS - 1);
  return { y: 0.95 + t * 3.75, r: 1.72 * (1 - t) ** 0.85 + 0.16, h: 0.75 - t * 0.2 };
};
// How far out the branches reach, this high up.
const reach = (y) => 1.72 * Math.max(0, 1 - (y - 0.95) / 3.75) ** 0.85 + 0.16;
const BAUBLES = [[0.75, 0.03, 0.03], [0.95, 0.6, 0.12], [0.06, 0.18, 0.62], [0.7, 0.72, 0.76], [0.45, 0.06, 0.5]];
const PAPER = [[0.7, 0.05, 0.05], [0.05, 0.32, 0.14], [0.08, 0.2, 0.55], [0.85, 0.82, 0.74], [0.5, 0.1, 0.42], [0.9, 0.55, 0.1]];
const RIBBON = [[0.95, 0.72, 0.2], [0.9, 0.9, 0.88], [0.75, 0.05, 0.05]];

// A builder whose corners each have a colour.
class Coloured extends GeometryBuilder {
  constructor() {
    super();
    this.colours = [];
    this.colour = [1, 1, 1];
  }
  addVertex(p, n, uv) {
    this.colours.push(...this.colour, 1);
    return super.addVertex(p, n, uv);
  }
  toMesh(name, scene) {
    this.extra = { name: VertexBuffer.ColorKind, stride: 4, data: this.colours };
    return super.toMesh(name, scene);
  }
}

const unit = (v) => {
  const l = Math.hypot(...v) || 1;
  return v.map((q) => q / l);
};

// `at(u, w)`: the house's own places to the world's; `floorY(f)`;
// `block(f, u, w, size)`: keep you from walking through it.
export function homeTrees(scene, at, floorY, block) {
  const finish = (name, rough, metal) => {
    const m = new PBRMaterial(name, scene);
    m.albedoColor = Color3.White();
    m.roughness = rough;
    m.metallic = metal;
    m.maxSimultaneousLights = 6;
    m.fogEnabled = false;
    return m;
  };
  const matte = finish("homeXmasMatte", 0.85, 0);
  const shiny = finish("homeXmasShiny", 0.2, 0.35);
  const soft = [0, 1, 2].map(() => new Coloured());
  const bright = [0, 1, 2].map(() => new Coloured());
  const places = [];

  TREES.forEach(([f, u, w, tall, gifts, up], k) => {
    const rand = mulberry32(120 + k * 7);
    const [x, z] = at(u, w);
    const y = floorY(f) + up;
    const s = tall / H;
    const turn = rand() * 6;
    const g = soft[f];
    const b = bright[f];
    // A point of the tree's own: r out from the trunk at angle a, h up.
    const p = (r, a, h) => [x + Math.cos(a + turn) * r * s, y + h * s, z + Math.sin(a + turn) * r * s];
    const tri = (list, cols, n) => {
      const ids = list.map((q, i) => {
        g.colour = cols[i];
        return g.addVertex(q, n, [0, 0]);
      });
      g.addTriangle(...ids, n);
    };

    // The branches: rings of drooping points, dark near the trunk, each ring
    // turned from the one below, its points all a little different.
    for (let i = 0; i < TIERS; i++) {
      const T = tier(i);
      const n = Math.max(7, Math.round(9 + T.r * 8));
      for (let q = 0; q < n; q++) {
        const a = ((q + (i % 2) * 0.5 + (rand() - 0.5) * 0.3) / n) * Math.PI * 2;
        const half = (Math.PI / n) * 1.15;
        const far = T.r * (0.86 + rand() * 0.24);
        const low = T.y - 0.12 - T.r * 0.12 - rand() * 0.08;
        const tint = 0.85 + rand() * 0.4;
        const [dark, mid, tip] = [[0.006, 0.03, 0.012], [0.018 * tint, 0.1 * tint, 0.034 * tint], [0.055 * tint, 0.24 * tint, 0.08 * tint]];
        const top = p(0.06, a, T.y + T.h);
        const end = p(far, a, low);
        const ridge = p(far * 0.6, a, T.y + T.h * 0.32);
        const out = [Math.cos(a + turn), Math.sin(a + turn)];
        for (const e of [-1, 1]) {
          const side = p(far * 0.66, a + e * half, low + 0.06);
          const nrm = unit([out[0] - out[1] * e * 0.5, 0.55, out[1] + out[0] * e * 0.5]);
          tri([top, side, ridge], [dark, mid, mid], nrm);
          tri([ridge, side, end], [mid, mid, tip], nrm);
          // (The underside, dark.)
          tri([p(0.1, a, T.y + 0.1), side, end], [dark, dark, mid], [0, -1, 0]);
        }
      }
    }
    // The trunk, and its pot (the big one: a round red cloth under it too).
    const tube = (r0, r1, h0, h1, col, n = 12, lid = true) => {
      g.colour = col;
      for (let q = 0; q < n; q++) {
        const [a0, a1] = [(q / n) * Math.PI * 2, ((q + 1) / n) * Math.PI * 2];
        const m = (a0 + a1) / 2 + turn;
        g.addQuad(p(r0, a0, h0), p(r0, a1, h0), p(r1, a1, h1), p(r1, a0, h1), [Math.cos(m), 0, Math.sin(m)], [0, 0], [1, 0], [1, 1], [0, 1]);
        if (lid) g.addTriangle(g.addVertex(p(0, 0, h1), [0, 1, 0], [0, 0]), g.addVertex(p(r1, a0, h1), [0, 1, 0], [0, 0]), g.addVertex(p(r1, a1, h1), [0, 1, 0], [0, 0]), [0, 1, 0]);
      }
    };
    tube(0.13, 0.1, 0.4, 1.4, [0.09, 0.05, 0.025], 8, false);
    tube(0.42, 0.56, 0, 0.66, [0.5, 0.03, 0.03]);
    tube(0.58, 0.58, 0.54, 0.7, [0.85, 0.6, 0.18]);
    if (gifts > 5) {
      tube(2.1, 2.1, 0, 0.02, [0.8, 0.76, 0.7], 28);
      tube(1.95, 1.95, 0.02, 0.035, [0.5, 0.03, 0.03], 28);
    }

    // Tinsel, winding round and up.
    b.colour = k % 3 === 1 ? [0.75, 0.76, 0.8] : [0.95, 0.66, 0.16];
    const turns = 5.5;
    const parts = 150;
    const wind = (q) => {
      const t = q / parts;
      const h = 1.0 + t * 3.45;
      return [reach(h) * 0.93 + 0.03, t * turns * Math.PI * 2, h - 0.05 - Math.abs(Math.sin(t * turns * Math.PI * 5)) * 0.12];
    };
    for (let q = 0; q < parts; q++) {
      const [r0, a0, h0] = wind(q);
      const [r1, a1, h1] = wind(q + 1);
      const m = (a0 + a1) / 2 + turn;
      const wide = 0.045;
      b.addQuad(p(r0, a0, h0 - wide), p(r1, a1, h1 - wide), p(r1 * 1.02, a1, h1 + wide), p(r0 * 1.02, a0, h0 + wide), unit([Math.cos(m), 0.4 * (q % 2 ? 1 : -1), Math.sin(m)]), [0, 0], [1, 0], [1, 1], [0, 1]);
    }
    // Baubles.
    const ball = (c, r, col) => {
      b.colour = col;
      const [nu, nv] = tall > 2 ? [10, 7] : [7, 5];
      const ids = [];
      for (let j = 0; j <= nv; j++) {
        for (let i = 0; i <= nu; i++) {
          const [a, e] = [(i / nu) * Math.PI * 2, (j / nv - 0.5) * Math.PI];
          const n = [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)];
          ids.push(b.addVertex([c[0] + n[0] * r, c[1] + n[1] * r, c[2] + n[2] * r], n, [0, 0]));
        }
      }
      for (let j = 0; j < nv; j++) {
        for (let i = 0; i < nu; i++) {
          const q = j * (nu + 1) + i;
          const [a, e] = [((i + 0.5) / nu) * Math.PI * 2, ((j + 0.5) / nv - 0.5) * Math.PI];
          const n = [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)];
          b.addTriangle(ids[q], ids[q + 1], ids[q + nu + 2], n);
          b.addTriangle(ids[q], ids[q + nu + 2], ids[q + nu + 1], n);
        }
      }
    };
    const many = tall > 2 ? 46 : 22;
    for (let q = 0; q < many; q++) {
      const h = 0.85 + (q / many) * 3.3;
      const a = q * 2.39996;
      ball(p(reach(h) * 0.98 + 0.02, a, h - 0.12), (tall > 2 ? 0.115 + (q % 3) * 0.02 : 0.15) * s, BAUBLES[(q * 7 + k) % BAUBLES.length]);
    }

    // Presents on the floor round it, each with its ribbon and bow.
    for (let q = 0; q < gifts; q++) {
      const a = gifts > 5 ? 0.5 + (q / gifts) * Math.PI * 2 : 0.8 + q * 1.4;
      const far = gifts > 5 ? 0.66 + (q % 2) * 0.16 : 0.33 + 0.06 * q;
      const [cx, cz] = [x + Math.cos(a) * far, z + Math.sin(a) * far];
      const size = gifts > 5 ? 1 : 0.62;
      const [hu, hv, high] = [(0.12 + rand() * 0.07) * size, (0.1 + rand() * 0.07) * size, (0.14 + rand() * 0.16) * size];
      const t = rand() * 3;
      const [ux, uz] = [Math.cos(t), Math.sin(t)];
      const box = (a0, a1, b0, b1, h0, h1) => {
        const c = (m, n, h) => [cx + ux * m - uz * n, y + h, cz + uz * m + ux * n];
        const uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
        for (const [m, e] of [[a0, -1], [a1, 1]]) g.addQuad(c(m, b0, h0), c(m, b1, h0), c(m, b1, h1), c(m, b0, h1), [ux * e, 0, uz * e], ...uv);
        for (const [n, e] of [[b0, -1], [b1, 1]]) g.addQuad(c(a0, n, h0), c(a1, n, h0), c(a1, n, h1), c(a0, n, h1), [-uz * e, 0, ux * e], ...uv);
        g.addQuad(c(a0, b0, h1), c(a1, b0, h1), c(a1, b1, h1), c(a0, b1, h1), [0, 1, 0], ...uv);
      };
      g.colour = PAPER[(q + k) % PAPER.length];
      box(-hu, hu, -hv, hv, 0, high);
      g.colour = RIBBON[(q + k) % RIBBON.length];
      const e = 0.004;
      box(-0.016, 0.016, -hv - e, hv + e, 0, high + e);
      box(-hu - e, hu + e, -0.016, 0.016, 0, high + e);
      for (const d of [-1, 1]) box(d > 0 ? 0.008 : -0.065, d > 0 ? 0.065 : -0.008, -0.022, 0.022, high, high + 0.035);
    }
    if (!up) block(f, u, w, gifts > 5 ? 1.5 : Math.max(0.5, 2.6 * s));
    places.push({ f, u, w, x, y, z, s, turn, tall });
  });

  // The lights: one shape, drawn once for each tree.
  const beads = [];
  const top = 5.12;
  const BULBS = 150;
  for (let q = 0; q < BULBS; q++) {
    const h = 0.8 + 3.95 * (1 - Math.sqrt(1 - (q + 0.5) / BULBS));
    const a = q * 2.39996;
    const r = reach(h) * 1.01 + 0.05;
    beads.push({ x: Math.cos(a) * r, y: h, z: Math.sin(a) * r, up: h / top, round: (a / (Math.PI * 2)) % 1 });
  }
  beads.push({ x: 0, y: top + 0.18, z: 0, up: 1, round: 0, star: true });
  const lights = makeLights(scene, beads);
  const mats = new Float32Array(places.length * 16);
  const looks = new Float32Array(places.length * 4);
  places.forEach((t, k) => {
    Matrix.Compose(new Vector3(t.s, t.s, t.s), Quaternion.RotationYawPitchRoll(-t.turn, 0, 0), new Vector3(t.x, t.y, t.z)).copyToArray(mats, k * 16);
    looks.set(lookOf(k, t.tall > 2 ? 2 : 1), k * 4);
  });
  lights.mesh.name = "homeXmasLights";
  lights.mesh.thinInstanceSetBuffer("matrix", mats, 16, true);
  lights.mesh.thinInstanceSetBuffer("look", looks, 4, true);
  lights.mesh.isPickable = false;
  lights.mesh.thinInstanceRefreshBoundingInfo(false);

  const floors = [0, 1, 2].map((f) =>
    [[soft[f], "homeXmasTrees", matte], [bright[f], "homeXmasBright", shiny]].map(([g, name, mat]) => {
      const m = g.toMesh(`${name}${f}`, scene);
      m.material = mat;
      m.isPickable = false;
      m.freezeWorldMatrix();
      m.geometry.fixed = true; // (memory.js lets go of its copy)
      return m;
    })
  );
  soft.length = bright.length = beads.length = 0; // (the pieces aren't kept once they're joined)
  matte.backFaceCulling = shiny.backFaceCulling = false;
  matte.twoSidedLighting = false;
  return { floors, lights: lights.mesh, places, update: () => lights.update(0.6) };
}
