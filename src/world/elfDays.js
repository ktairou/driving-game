import { Color3, Matrix, Mesh, MeshBuilder, PBRMaterial, Quaternion, StandardMaterial, Texture, Vector3, VertexBuffer } from "@babylonjs/core";
import { ROAD_HALF_WIDTH } from "./layout.js";
import { Parts, drawElfFace, picture } from "./elfModel.js";

// What the Christmas elf (elf.js) has been up to: one prank a day, from the
// 8th to the 25th of December. Each day's function builds that day's things
// and says where he is, his pose, and the way there (for his footprints).
//
// Outdoors, places are in the plot's frame (home.js): u along the road, w away
// from it. Indoors, in the house's (homeInside.js): u along the road from the
// house's middle, w away from it, on floor f. Nothing here is in your way:
// you walk through it all.

export const FIRST_DAY = 8;
export const LAST_DAY = 25;

// What he leaves written beside him.
export const NOTES = {
  8: "Hello! I've come to stay until Christmas.",
  9: "I gave the ducks a bath!",
  10: "Oops! I only needed one sheet.",
  11: "I couldn't wait for real snow!",
  12: "I blew these up all by myself!",
  13: "I made your pictures prettier!",
  14: "I wrapped your car. No peeking!",
  15: "Stairs are boring. Wheeee!",
  16: "I only wanted a little snack!",
  17: "Shhh! Being naughty makes me sleepy.",
  18: "Look at me! I'm on the telly!",
  19: "I'm the strongest elf in the world!",
  20: "I made some new friends!",
  21: "Your car is a reindeer now!",
  22: "You're just in time for tea!",
  23: "I gift-wrapped your house!",
  24: "The cookies are for Santa. I only ate one!",
  25: "Merry Christmas! The gold car is for you. Goodbye!",
};

// The plot (as home.js lays it out).
const E = ROAD_HALF_WIDTH + 0.3; // the road edge
const FRONT = E + 14; // the house's front wall
const HU = 1; // the house's middle, along the road
const DRIVE = -16.5; // the drive's middle
const POOL_U = 18.4;
const POOL_W = E + 21.5;
const WATER = 0.12;

const RAINBOW = ["#e8372f", "#f7a21b", "#ffe14a", "#2fae53", "#2b87e0", "#8b46c9", "#f26fb5"];

// ---------- The ways there ----------
// From your car to the front door...
const TO_DOOR = [[-14.4, E + 8.2], [-13, E + 10.2], [-9, E + 10.2], [-4, E + 10.8], [0.4, E + 10.9], [HU, E + 12], [HU, FRONT - 0.5]];
// ...in, and to the rooms. ("up": the flight of stairs from that floor.)
const IN = [[0, 0, -6.3], [0, 0, -4]];
const KITCHEN = [...IN, [0, -1.5, -3], [0, -4.2, -3]];
const DINING = [...IN, [0, -1.2, -0.2], [0, -2, 0.5], [0, -4.4, 0.6]];
const LIVING = [...IN, [0, 1.2, -1.4], [0, 2.4, -1], [0, 4.4, -1]];
const UP1 = [...IN, [0, -0.6, -1.4], [0, -2.1, 0.3], "up", [1, -2.1, 6.15], [1, 0, 6.1], [1, 0, 1.5]];
const BATH = [...UP1, [1, 0, -1.6], [1, -1.6, -3], [1, -4.2, -3]];
const BEDROOM = [...UP1, [1, 0.8, -0.4], [1, 2.2, -1], [1, 4.4, -1]];
const UP2 = [...UP1, [1, 1.9, 0.3], "up", [2, 2.1, 6.15], [2, 0, 6.1], [2, 0, 1.5]];
const GYM = [...UP2, [2, 0, -1.6], [2, -1.6, -3], [2, -4.2, -3]];
const CINEMA = [...UP2, [2, 0.8, -0.4], [2, 2.2, -1], [2, 4, -1]];

const random = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

// A place to build in: shapes in (u, y, w), gathered by finish and merged.
// (`y`: the bottom of a box or cylinder, the middle of a ball.)
export class Area {
  constructor(scene, M, node, side) {
    this.scene = scene;
    this.M = M;
    this.node = node;
    this.side = side;
    this.groups = new Map();
  }
  at(u, y, w) {
    return [this.side * w, y, u];
  }
  vec(u, y, w) {
    return new Vector3(...this.at(u, y, w));
  }
  // Which way (du, dw) is, as a turn inside this place.
  yaw(du, dw) {
    return Math.atan2(this.side * dw, du);
  }
  parts(key) {
    if (!this.groups.has(key)) this.groups.set(key, new Parts(this.scene));
    return this.groups.get(key);
  }
  box(key, hex, u, y, w, su, sy, sw) {
    return this.parts(key).box(hex, ...this.at(u, y + sy / 2, w), sw, sy, su);
  }
  ball(key, hex, u, y, w, d, dy = d, seg = 8) {
    return this.parts(key).ball(hex, ...this.at(u, y, w), d, dy, d, seg);
  }
  cyl(key, hex, u, y, w, bottom, top, h, tess = 16) {
    return this.parts(key).cyl(hex, ...this.at(u, y + h / 2, w), bottom, top, h, tess);
  }
  tube(key, hex, points, r, tess = 8) {
    return this.parts(key).tube(
      hex,
      points.map((p) => this.at(...p)),
      r,
      tess,
    );
  }
  strip(key, hex, points, wide, across) {
    return this.parts(key).strip(
      hex,
      points.map((p) => this.at(...p)),
      wide,
      this.at(...across),
    );
  }
  // A flat picture at (u, y, w) facing (du, dw), or lying face up.
  sheet(name, mat, u, y, w, wide, tall, facing) {
    const m = facing ? MeshBuilder.CreatePlane(name, { width: wide, height: tall }, this.scene) : MeshBuilder.CreateGround(name, { width: wide, height: tall }, this.scene);
    m.position = this.vec(u, y, w);
    // (A plane is seen from its -z side.)
    if (facing) m.rotation.y = this.yaw(-facing[0], -facing[1]);
    m.parent = this.node;
    m.material = mat;
    m.isPickable = false;
    return m;
  }
  // One shape drawn many times: list of { u, y, w, yaw, s, sy, hex }.
  many(mesh, list) {
    mesh.parent = this.node;
    const buf = new Float32Array(list.length * 16);
    list.forEach((o, i) => {
      Matrix.Compose(new Vector3(o.s ?? 1, (o.s ?? 1) * (o.sy ?? 1), o.s ?? 1), Quaternion.FromEulerAngles(o.pitch ?? 0, o.yaw ?? 0, o.roll ?? 0), this.vec(o.u, o.y, o.w)).copyToArray(buf, i * 16);
    });
    mesh.thinInstanceSetBuffer("matrix", buf, 16, false);
    if (list[0]?.hex) {
      const cols = new Float32Array(list.length * 4);
      list.forEach((o, i) => cols.set([...rgbOf(o.hex), 1], i * 4));
      mesh.thinInstanceSetBuffer("color", cols, 4, true);
    }
    mesh.thinInstanceRefreshBoundingInfo(true);
    mesh.isPickable = false;
    return { mesh, buf };
  }
  // Everything gathered so far, as meshes.
  done(name) {
    const out = [];
    for (const [key, p] of this.groups) if (p.list.length) out.push(p.merge(`elf_${name}_${key}`, this.M[key], this.node));
    this.groups.clear();
    return out;
  }
}

const rgbOf = (hex) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2);

// A standing note with the elf's writing on it.
export function noteMaterial(scene, day) {
  const t = picture(scene, "elfNote", 512, 384, (g, w, h) => {
    g.fillStyle = "#fff7e2";
    g.fillRect(0, 0, w, h);
    for (let k = -h; k < w + h; k += 48) {
      g.strokeStyle = k % 96 ? "#2fae53" : "#e0332f";
      g.lineWidth = 17;
      for (const [x0, y0, x1, y1] of [[0, 0, w, 24], [0, h - 24, w, h], [0, 0, 24, h], [w - 24, 0, w, h]]) {
        g.save();
        g.beginPath();
        g.rect(x0, y0, x1 - x0, y1 - y0);
        g.clip();
        g.beginPath();
        g.moveTo(k, h);
        g.lineTo(k + h, 0);
        g.stroke();
        g.restore();
      }
    }
    g.fillStyle = "#3a2a22";
    g.textAlign = "center";
    g.font = "bold 46px 'Chalkboard SE', 'Comic Sans MS', sans-serif";
    const lines = [];
    let line = "";
    for (const word of NOTES[day].split(" ")) {
      if (line && g.measureText(`${line} ${word}`).width > w - 110) {
        lines.push(line);
        line = word;
      } else line = line ? `${line} ${word}` : word;
    }
    lines.push(line);
    lines.forEach((l, i) => g.fillText(l, w / 2, 170 + (i - (lines.length - 1) / 2) * 56));
    g.fillStyle = "#c22a27";
    g.font = "bold 38px 'Chalkboard SE', 'Comic Sans MS', sans-serif";
    g.fillText("Love, the Elf", w / 2, 322);
  });
  const m = new StandardMaterial("elfNoteMat", scene);
  m.diffuseTexture = t;
  m.emissiveColor = new Color3(0.82, 0.82, 0.82);
  m.disableLighting = true;
  m.specularColor = Color3.Black();
  m.fogEnabled = false;
  return m;
}

// A suitcase with stickers on, standing up.
function suitcase(A, u, y, w) {
  A.box("satin", "#8a4b23", u, y + 0.03, w, 0.46, 0.32, 0.18);
  for (const du of [-0.15, 0.15]) A.box("satin", "#5a2d12", u + du, y + 0.025, w, 0.05, 0.33, 0.19);
  for (const du of [-0.18, 0.18]) A.box("satin", "#f6b92c", u + du, y, w, 0.06, 0.04, 0.16);
  A.tube("satin", "#5a2d12", [[u - 0.07, y + 0.35, w], [u - 0.06, y + 0.4, w], [u + 0.06, y + 0.4, w], [u + 0.07, y + 0.35, w]], 0.013);
  for (const [du, dy, hex] of [[-0.05, 0.2, "#e0332f"], [0.06, 0.13, "#2fae53"], [0.04, 0.27, "#f6b92c"]]) for (const s of [-1, 1]) A.ball("satin", hex, u + du, y + dy, w + s * 0.09, 0.07, 0.07, 6).scaling.x = 0.15;
}

// A big bow lying flat in the u-y plane at w (two loops, two tails, a knot), `size` across.
function bow(A, key, hex, dark, u, y, w, size, out, tail = 1) {
  const k = size / 2;
  for (const s of [-1, 1]) {
    const loop = [];
    for (let i = 0; i <= 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      // A loop: out along u, coming back in, swelling in the middle.
      const r = (1 - Math.cos(a)) / 2;
      loop.push([u + s * k * r, y + Math.sin(a) * k * 0.5 * r ** 0.6 + k * 0.2 * r, w + out * k * 0.06]);
    }
    A.strip(key, s > 0 ? hex : hex, loop, k * 0.5, [0, 0, 1]);
    // (The loops' dark insides.)
    A.strip(key, dark, loop.map(([a, b, c]) => [u + (a - u) * 0.94, y + (b - y) * 0.94, c]), k * 0.44, [0, 0, 1]);
    A.strip(key, hex, [[u + s * k * 0.06, y - k * 0.05, w + out * k * 0.2], [u + s * k * (0.48 - tail * 0.2), y - k * 0.5 * tail, w + out * k * 0.22], [u + s * k * (0.92 - tail * 0.5), y - k * 0.95 * tail, w + out * k * 0.16], [u + s * k * (1.25 - tail * 0.63), y - k * 1.2 * tail, w + out * k * 0.2]], k * 0.3, [1, 0.25 * s, 0]);
  }
  const knot = A.ball(key, dark, u, y + k * 0.02, w + out * k * 0.2, k * 0.42, k * 0.44, 10);
  knot.scaling.x = 0.8;
}

// The wrapping paper's and other drawn finishes.
function paper(scene) {
  const t = picture(scene, "elfPaper", 256, 256, (g, w, h) => {
    g.fillStyle = "#12843f";
    g.fillRect(0, 0, w, h);
    const star = (x, y, r, col) => {
      g.fillStyle = col;
      g.beginPath();
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2 - Math.PI / 2;
        const q = k % 2 ? r * 0.45 : r;
        g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
      }
      g.fill();
    };
    const bauble = (x, y) => {
      // (A red bauble on a gold loop.)
      g.fillStyle = "#e0332f";
      g.beginPath();
      g.arc(x, y + 6, 32, 0, 7);
      g.fill();
      g.fillStyle = "#ffffff";
      g.fillRect(x - 31, y + 1, 62, 9);
      g.fillStyle = "#ffd23f";
      g.fillRect(x - 8, y - 36, 16, 12);
    };
    star(64, 60, 34, "#ffd23f");
    bauble(192, 56);
    bauble(64, 184);
    star(192, 190, 34, "#ffd23f");
    g.fillStyle = "#ffffff";
    for (const [x, y] of [[128, 128], [128, 12], [12, 128], [128, 244], [244, 128], [12, 12], [244, 12], [12, 244], [244, 244]]) {
      g.beginPath();
      g.arc(x, y, 9, 0, 7);
      g.fill();
    }
  });
  const m = new PBRMaterial("elfPaperMat", scene);
  t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE;
  m.albedoTexture = t;
  m.roughness = 0.35;
  m.metallic = 0;
  m.backFaceCulling = false;
  return m;
}

// One rubber duck, 0.3 m long, facing +z, sitting in the water at y = 0.
function duck(scene, M) {
  const p = new Parts(scene);
  p.ball("#ffe02a", 0, 0.05, 0, 0.24, 0.17, 0.3, 9);
  p.ball("#ffe02a", 0, 0.1, -0.14, 0.1, 0.09, 0.12, 6);
  p.ball("#ffe02a", 0, 0.2, 0.09, 0.16, 0.16, 0.16, 9);
  p.ball("#f2801c", 0, 0.19, 0.18, 0.09, 0.035, 0.09, 6);
  for (const s of [-1, 1]) {
    p.ball("#ffca0a", s * 0.115, 0.07, -0.01, 0.05, 0.1, 0.17, 6);
    p.ball("#ffffff", s * 0.052, 0.225, 0.145, 0.04, 0.045, 0.03, 5);
    p.ball("#111111", s * 0.052, 0.225, 0.158, 0.02, 0.024, 0.014, 4);
  }
  return p.merge("elf_duck", M.satin);
}

// A teddy sitting down, 0.55 m tall, facing +z.
function teddy(A, u, y, w, face, fur, tie) {
  const p = new Parts(A.scene);
  const pale = "#f0d9b5";
  p.ball(fur, 0, 0.17, 0, 0.27, 0.32, 0.24);
  p.ball(pale, 0, 0.16, 0.06, 0.19, 0.23, 0.15);
  p.ball(fur, 0, 0.42, 0.01, 0.24, 0.22, 0.22);
  p.ball(pale, 0, 0.385, 0.1, 0.12, 0.1, 0.09);
  p.ball("#2a1a14", 0, 0.405, 0.145, 0.035, 0.025, 0.02, 5);
  for (const s of [-1, 1]) {
    p.ball(fur, s * 0.095, 0.52, 0, 0.09, 0.09, 0.05);
    p.ball(pale, s * 0.095, 0.52, 0.02, 0.055, 0.055, 0.03, 6);
    p.ball("#15100d", s * 0.048, 0.445, 0.107, 0.025, 0.03, 0.02, 5);
    const arm = p.ball(fur, s * 0.15, 0.22, 0.06, 0.1, 0.22, 0.1);
    arm.rotation.set(-0.7, 0, s * 0.5);
    p.ball(fur, s * 0.1, 0.06, 0.17, 0.11, 0.11, 0.22);
    p.ball(pale, s * 0.1, 0.065, 0.27, 0.08, 0.085, 0.03, 6);
    const b = p.cyl(tie, s * 0.045, 0.31, 0.115, 0.09, 0.02, 0.08, 4);
    b.rotation.z = s * Math.PI * 0.5;
  }
  const m = p.merge("elfPart", null);
  m.rotation.y = A.yaw(...face);
  m.position = A.vec(u, y, w);
  A.parts("matte").list.push(m);
}

// ---------- The days ----------
// D: { scene, M, out() and room(f): places to build in, add(where, meshes):
// shown there (where: "out" or a floor), hooks, rand }.
const DAYS = {
  // Turns up on your doorstep with a suitcase.
  8(D) {
    const A = D.out();
    suitcase(A, HU + 2.1, 0.22, FRONT - 1.45);
    // (And a pile of hat boxes: he's staying a while.)
    A.cyl("satin", "#2fae53", HU + 2.15, 0.22, FRONT - 0.85, 0.4, 0.4, 0.2, 20);
    A.cyl("satin", "#f6b92c", HU + 2.15, 0.4, FRONT - 0.85, 0.43, 0.43, 0.05, 20);
    A.cyl("satin", "#8b46c9", HU + 2.13, 0.45, FRONT - 0.87, 0.3, 0.3, 0.16, 20);
    A.cyl("satin", "#f6b92c", HU + 2.13, 0.6, FRONT - 0.87, 0.33, 0.33, 0.04, 20);
    D.add("out", A.done("day8"));
    return { where: "out", u: HU + 1.45, w: FRONT - 1.0, y: 0.22, look: [-0.5, -1], note: [HU + 1.0, 0.22, FRONT - 0.75, [-0.3, -1]], out: [...TO_DOOR.slice(0, -1), [HU + 1, FRONT - 1.7]], near: 3.4 };
  },

  // Fills the pool with rubber ducks (and rides the biggest).
  9(D) {
    const A = D.out();
    const rnd = random(91);
    const big = [POOL_U - 0.4, POOL_W - 3.9];
    const list = [];
    for (let tries = 0; tries < 900 && list.length < 85; tries++) {
      const s = 0.85 + rnd() * 0.8;
      const u = POOL_U + (rnd() - 0.5) * 4.4;
      const w = POOL_W + (rnd() - 0.5) * 10.4;
      if (Math.hypot(u - big[0], w - big[1]) < 1.05) continue;
      if (u < POOL_U - 1 && w < POOL_W - 4.1) continue; // (the steps)
      if (list.some((o) => Math.hypot(o.u - u, o.w - w) < 0.15 * (o.s + s) + 0.02)) continue;
      list.push({ u, w, y: WATER, s, yaw: rnd() * 6.3, k: rnd() * 6.3 });
    }
    const flock = A.many(duck(D.scene, D.M), list);
    const giant = duck(D.scene, D.M);
    giant.parent = A.node;
    giant.scaling.setAll(4.2);
    giant.rotation.y = A.yaw(-0.5, -1);
    D.add("out", [flock.mesh, giant]);
    const q = new Quaternion();
    const pos = new Vector3();
    const scale = new Vector3();
    const M4 = new Matrix();
    return {
      where: "out", u: big[0], w: big[1], y: WATER + 1.1, look: [-0.5, -1], pose: "sit", near: 5,
      note: [POOL_U - 1.1, 0.2, POOL_W - 6.1, [-0.5, -1]],
      out: [...TO_DOOR.slice(0, 5), [3, E + 9.4], [8, E + 9.4], [14.8, E + 10], [15.8, E + 13], [16.6, E + 15.2]],
      tick(dt, t, elf) {
        const y = WATER - 0.02 + Math.sin(t * 1.3) * 0.04;
        giant.position = A.vec(big[0], y, big[1]);
        giant.rotation.z = Math.sin(t * 1.1) * 0.06;
        // (Riding on its head.)
        elf.root.position.copyFrom(D.world(A, big[0] - 0.15, y + 1.13, big[1] - 0.3));
        list.forEach((o, i) => {
          Quaternion.FromEulerAnglesToRef(Math.sin(t * 1.5 + o.k) * 0.09, o.yaw + Math.sin(t * 0.3 + o.k) * 0.5, Math.cos(t * 1.2 + o.k * 2) * 0.09, q);
          pos.set(A.side * o.w, o.y + Math.sin(t * 1.6 + o.k) * 0.025, o.u);
          scale.setAll(o.s);
          Matrix.ComposeToRef(scale, q, pos, M4);
          M4.copyToArray(flock.buf, i * 16);
        });
        flock.mesh.thinInstanceBufferUpdated("matrix");
      },
    };
  },

  // Covers the bathroom in toilet roll.
  10(D) {
    const A = D.room(1);
    const rnd = random(1010);
    const white = "#f7f6f2";
    // Paper hung across the room, from corner to corner, sagging.
    let hung = 0;
    const swag = (a, b, sag, twist = 0.3) => {
      const pts = [];
      for (let i = 0; i <= 18; i++) {
        const k = i / 18;
        pts.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k - sag * 4 * k * (1 - k), a[2] + (b[2] - a[2]) * k]);
      }
      A.strip("matte", hung++ % 2 ? white : "#f5b8c9", pts, 0.11, [0, 1, twist]);
    };
    swag([-11.6, 2.6, -6.5], [-3.2, 2.6, -0.4], 0.55);
    swag([-11.6, 2.6, -0.3], [-3.2, 2.6, -6.4], 0.5);
    swag([-11.6, 2.5, -3.4], [-7.2, 2.75, -0.2], 0.5);
    swag([-7.4, 2.7, -6.6], [-3.2, 2.5, -4.6], 0.6);
    swag([-9.8, 2.75, -6.6], [-11.6, 2.2, -2.0], 0.8);
    swag([-8.6, 2.1, -0.2], [-3.15, 2.5, -2.1], 0.7);
    // Over the bath, the basin, the loo and the towel rail.
    for (const u of [-11.4, -10.9, -10.4, -10.1]) A.strip("matte", white, [[u + 0.1, 0.02, -5.55], [u + 0.05, 0.04, -5.82], [u, 0.3, -5.86], [u, 0.6, -5.88], [u, 0.61, -6.1], [u - 0.04, 0.6, -6.4], [u - 0.05, 0.62, -6.68], [u - 0.05, 1.2, -6.7]], 0.11, [1, 0, 0]);
    for (const u of [-8.45, -8.0, -7.6]) A.strip("matte", white, [[u, 0.02, -0.95], [u, 0.05, -0.66], [u, 0.5, -0.62], [u, 0.93, -0.6], [u + 0.03, 0.95, -0.4], [u + 0.03, 1.3, -0.12], [u + 0.04, 2.15, -0.11]], 0.11, [1, 0, 0]);
    for (const w of [-5.72, -5.52]) A.strip("matte", white, [[-4.5, 0.02, w], [-4.0, 0.03, w], [-3.86, 0.25, w], [-3.8, 0.45, w], [-3.45, 0.47, w], [-3.37, 0.84, w], [-3.2, 0.85, w], [-3.13, 1.6, w]], 0.11, [0, 0, 1]);
    A.strip("matte", white, [[-3.3, 0.02, -1.35], [-3.2, 0.4, -1.35], [-3.18, 1.28, -1.35], [-3.12, 1.3, -1.35]], 0.11, [0, 0, 1]);
    // Trailing all over the floor.
    for (let k = 0; k < 7; k++) {
      const u0 = -10.6 + rnd() * 6;
      const w0 = -4.9 + rnd() * 3.6;
      let dir = rnd() * 6.3;
      const pts = [[u0, 0.012 + k * 0.0015, w0]];
      for (let i = 0; i < 26; i++) {
        dir += (rnd() - 0.5) * 0.9;
        const [a, , b] = pts[pts.length - 1];
        const u = Math.max(-11.3, Math.min(-3.5, a + Math.cos(dir) * 0.14));
        const w = Math.max(-5.2, Math.min(-1.2, b + Math.sin(dir) * 0.14));
        pts.push([u, 0.012 + k * 0.0015, w]);
      }
      // (Flat on the floor: wide across the way it runs.)
      const left = pts.map(([u, y, w], i) => {
        const [pu, , pw] = pts[Math.max(0, i - 1)];
        const [nu, , nw] = pts[Math.min(pts.length - 1, i + 1)];
        const L = Math.hypot(nu - pu, nw - pw) || 1;
        return [(-(nw - pw) / L) * 0.055, ((nu - pu) / L) * 0.055, u, y, w];
      });
      const m = MeshBuilder.CreateRibbon("elfPart", { pathArray: [left.map(([a, b, u, y, w]) => A.vec(u + a, y, w + b)), left.map(([a, b, u, y, w]) => A.vec(u - a, y, w - b))], sideOrientation: Mesh.DOUBLESIDE }, D.scene);
      A.parts("matte").add(m, k % 2 ? "#f5b8c9" : white);
    }
    // Rolls, on the floor and in a heap for him to sit on.
    const roll = (u, y, w, flat = false) => {
      const a = A.cyl("matte", white, u, y, w, 0.15, 0.15, 0.13, 16);
      const b = A.cyl("matte", "#b08a5c", u, y - 0.002, w, 0.055, 0.055, 0.134, 10);
      if (flat) {
        const yaw = rnd() * 6.3;
        for (const m of [a, b]) {
          m.rotation.set(Math.PI / 2, yaw, 0);
          m.position.y = y + 0.075;
        }
      }
    };
    const P = [-7.0, -3.3];
    for (let layer = 0; layer < 3; layer++) {
      const n = 4 - layer;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) roll(P[0] + (i - (n - 1) / 2) * 0.155, layer * 0.132, P[1] + (j - (n - 1) / 2) * 0.155);
    }
    for (let k = 0; k < 9; k++) roll(-10.4 + rnd() * 6, 0, -4.8 + rnd() * 3.2, rnd() < 0.6);
    D.add(1, A.done("day10"));
    return {
      where: 1, u: P[0], w: P[1], y: 0.4, look: [1, 0.15], pose: "sit", trail: [...BATH, [1, -6.1, -3.2]], note: [-6.2, 0, -2.75, [1, 0.1]],
      // He's wound himself up in it too.
      dress(elf, scene, M) {
        const p = new Parts(scene);
        const turns = [];
        for (let i = 0; i <= 60; i++) {
          const k = i / 60;
          const a = k * Math.PI * 2 * 3;
          const r = 0.152 - 0.045 * Math.sin(k * Math.PI);
          turns.push([Math.sin(a) * r, 0.29 + k * 0.17, Math.cos(a) * r]);
        }
        p.strip("#fbfaf6", turns, 0.05, [0, 1, 0]);
        return p.merge("elf_sash", M.matte, elf.bob);
      },
    };
  },

  // Makes a snow angel in flour on the kitchen floor.
  11(D) {
    const A = D.room(0);
    const at = [-6.0, -1.3];
    const t = picture(
      D.scene,
      "elfFlour",
      512,
      512,
      (g, W) => {
        const rnd = random(77);
        g.translate(W / 2, W / 2);
        // The flour: a ragged white patch, dusted at the edges...
        for (let k = 0; k < 260; k++) {
          const a = rnd() * 6.3;
          const r = Math.sqrt(rnd()) * 190;
          g.fillStyle = `rgba(255,255,255,${0.25 + rnd() * 0.4})`;
          g.beginPath();
          g.arc(Math.cos(a) * r, Math.sin(a) * r, 18 + rnd() * 34, 0, 7);
          g.fill();
        }
        for (let k = 0; k < 500; k++) {
          const a = rnd() * 6.3;
          const r = 190 + rnd() * rnd() * 62;
          g.fillStyle = `rgba(255,255,255,${0.4 + rnd() * 0.5})`;
          g.beginPath();
          g.arc(Math.cos(a) * r, Math.sin(a) * r, 1 + rnd() * 3, 0, 7);
          g.fill();
        }
        // ...and the angel swept out of it (head at the top), with flour piled round its edges.
        const angel = () => {
          g.beginPath();
          for (const s of [-1, 1]) {
            g.moveTo(s * 22, -62);
            g.arc(s * 22, -62, 128, s > 0 ? -0.95 : Math.PI - 0.75, s > 0 ? 0.75 : Math.PI + 0.95);
            g.closePath();
          }
          g.moveTo(0, -40);
          g.arc(0, -10, 168, Math.PI / 2 - 0.5, Math.PI / 2 + 0.5);
          g.closePath();
          g.moveTo(36, -120);
          g.ellipse(0, -118, 40, 46, 0, 0, 7);
          g.rect(-40, -80, 80, 130);
        };
        g.lineJoin = "round";
        g.strokeStyle = "rgba(255,255,255,1)";
        g.lineWidth = 16;
        angel();
        g.stroke();
        g.globalCompositeOperation = "destination-out";
        angel();
        g.fillStyle = "rgba(0,0,0,0.78)";
        g.fill();
        g.globalCompositeOperation = "source-over";
        for (let k = 0; k < 14; k++) {
          const a = 0.2 + k * 0.1;
          g.strokeStyle = "rgba(255,255,255,0.25)";
          g.lineWidth = 2;
          for (const s of [-1, 1]) {
            g.beginPath();
            g.moveTo(s * 30, -62);
            g.lineTo(s * (22 + Math.cos(a - 1) * 120), -62 + Math.sin(a - 1) * 120);
            g.stroke();
          }
        }
      },
      true,
    );
    const mat = new PBRMaterial("elfFlourMat", D.scene);
    mat.albedoTexture = t;
    mat.useAlphaFromAlbedoTexture = true;
    mat.transparencyMode = 2;
    mat.roughness = 1;
    mat.metallic = 0;
    mat.zOffset = -1;
    const flour = A.sheet("elf_flour", mat, at[0] + 0.1, 0.012, at[1], 2.1, 2.1, null);
    // (The picture's top, his head, away from the door.)
    flour.rotation.y = A.yaw(-1, 0);
    // The bag, tipped over, flour spilling out; a whisk and a bowl by it.
    const bag = A.box("matte", "#e8d9b8", -7.5, 0, -0.75, 0.42, 0.22, 0.24);
    bag.rotation.y = 0.4;
    A.box("matte", "#c23a30", -7.55, 0.04, -0.75, 0.16, 0.19, 0.245).rotation.y = 0.4;
    A.cyl("matte", "#ffffff", -7.2, 0, -0.95, 0.5, 0.02, 0.14, 14);
    A.ball("matte", "#ffffff", -7.0, 0.01, -1.05, 0.36, 0.06);
    A.cyl("shiny", "#7fb6d9", -4.75, 0, -0.75, 0.16, 0.34, 0.16, 18);
    A.cyl("matte", "#ffffff", -4.75, 0.12, -0.75, 0.28, 0.3, 0.02, 18);
    A.ball("matte", "#ffffff", -4.6, 0.0, -1.2, 0.24, 0.04);
    D.add(0, [...A.done("day11"), flour]);
    // (Lying on his back: his feet at the spot, his head the other way from where he'd face.)
    return { where: 0, u: at[0] + 0.5, w: at[1], y: 0.16, look: [1, 0], pose: "angel", trail: [...KITCHEN, [0, -4.7, -1.8]], note: [-4.9, 0, -1.75, [0.8, -0.5]], near: 2.8 };
  },

  // Fills the hall with balloons.
  12(D) {
    const A = D.room(0);
    const rnd = random(1212);
    const p = new Parts(D.scene);
    p.ball("#ffffff", 0, 0, 0, 0.34, 0.4, 0.34, 9);
    p.cyl("#ffffff", 0, -0.21, 0, 0.05, 0.01, 0.04, 8);
    const list = [];
    for (let k = 0; k < 64; k++) {
      const up = k % 3 === 0;
      const w = -5.2 + rnd() * 11.2;
      // (The way in stays clear to begin with, and the stairs.)
      const u = w > 0.4 ? -1.2 + rnd() * 3.7 : (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 1.9);
      list.push({ u, w, y: up ? 2.65 : 0.2 + (rnd() < 0.25 ? 0.32 : 0), up, s: 0.85 + rnd() * 0.4, k: rnd() * 6.3, hex: RAINBOW[k % RAINBOW.length], vu: 0, vw: 0 });
    }
    const all = A.many(p.merge("elf_balloon", D.M.shiny), list);
    D.add(0, [all.mesh]);
    const pos = new Vector3();
    const scale = new Vector3();
    const q = new Quaternion();
    const M4 = new Matrix();
    const float = [1.35, 0.4];
    return {
      where: 0, u: float[0], w: float[1], y: 1.0, look: [-0.5, -1], pose: "hang", near: 3, trail: [...IN, [0, 0, -2.4], [0, 0.6, -1]], note: [0.7, 0, -0.5, [-0.3, -1]],
      // Off he floats, holding the strings of five of them.
      dress(elf, scene, M) {
        const b = new Parts(scene);
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * 6.28;
          const x = Math.sin(a) * 0.24;
          const z = Math.cos(a) * 0.24;
          const y = 1.22 + (k % 2) * 0.14;
          b.ball(RAINBOW[(k * 3) % 7], x, y, z, 0.3, 0.36, 0.3, 9);
          b.tube("#ffffff", [[0, 0.76, 0], [x * 0.6, 0.95, z * 0.6], [x, y - 0.18, z]], 0.004, 4);
        }
        return b.merge("elf_bunch", M.shiny, elf.bob);
      },
      tick(dt, t, elf, you) {
        elf.root.position.copyFrom(D.world(A, float[0] + Math.sin(t * 0.5) * 0.35, 0.95 + Math.sin(t * 0.9) * 0.16, float[1] + Math.cos(t * 0.37) * 0.4));
        list.forEach((o, i) => {
          if (you) {
            // (You nudge them out of your way as you walk through.)
            const du = o.u - you.u;
            const dw = o.w - you.w;
            const d = Math.hypot(du, dw);
            if (d < 0.8 && d > 0.001) {
              o.vu += (du / d) * (0.8 - d) * 22 * dt;
              o.vw += (dw / d) * (0.8 - d) * 22 * dt;
            }
          }
          o.vu += Math.sin(t * 0.4 + o.k) * 0.05 * dt;
          o.vw += Math.cos(t * 0.33 + o.k * 2) * 0.05 * dt;
          const slow = Math.exp(-dt * 1.4);
          o.vu *= slow;
          o.vw *= slow;
          const u0 = o.w > 0.4 ? -1.3 : -2.6;
          o.u += o.vu * dt;
          o.w += o.vw * dt;
          if (o.u < u0 || o.u > 2.65) {
            o.u = Math.max(u0, Math.min(2.65, o.u));
            o.vu *= -0.5;
          }
          if (o.w < -6.3 || o.w > 6.3) {
            o.w = Math.max(-6.3, Math.min(6.3, o.w));
            o.vw *= -0.5;
          }
          pos.set(A.side * o.w, o.y + Math.sin(t * 1.1 + o.k) * 0.03 + Math.min(0.3, Math.hypot(o.vu, o.vw) * 0.12) * (o.up ? -1 : 1), o.u);
          scale.setAll(o.s);
          Quaternion.FromEulerAnglesToRef(Math.sin(t + o.k) * 0.12 + (o.up ? 0 : 0.5), o.k, 0, q);
          Matrix.ComposeToRef(scale, q, pos, M4);
          M4.copyToArray(all.buf, i * 16);
        });
        all.mesh.thinInstanceBufferUpdated("matrix");
      },
    };
  },

  // Draws silly faces on your paintings.
  13(D) {
    const draw = (kind) => (g, W) => {
      g.translate(W / 2, W / 2);
      g.scale(W / 256, W / 256);
      g.lineCap = g.lineJoin = "round";
      const pen = (col, width) => {
        g.strokeStyle = col;
        g.lineWidth = width;
      };
      const line = (...pts) => {
        g.beginPath();
        pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
        g.stroke();
      };
      const dot = (x, y, r, col, stroke = true) => {
        g.beginPath();
        g.arc(x, y, r, 0, 7);
        g.fillStyle = col;
        g.fill();
        if (stroke) {
          pen("#111", 6);
          g.stroke();
        }
      };
      // Googly eyes.
      dot(-46, -34, 36, "#fff");
      dot(46, -34, 36, "#fff");
      dot(-46 + [14, -12, 10, 16][kind], -34 + [10, -10, 14, 0][kind], 15, "#111", false);
      dot(46 + [-14, 12, 10, -16][kind], -34 + [12, 12, -10, 0][kind], 15, "#111", false);
      if (kind === 0) {
        // A curly moustache and a smile.
        pen("#111", 11);
        g.beginPath();
        g.moveTo(0, 34);
        g.bezierCurveTo(-30, 66, -82, 62, -92, 26);
        g.moveTo(0, 34);
        g.bezierCurveTo(30, 66, 82, 62, 92, 26);
        g.stroke();
        pen("#e0332f", 10);
        g.beginPath();
        g.arc(0, 56, 34, 0.3, Math.PI - 0.3);
        g.stroke();
        dot(0, 10, 18, "#e0332f");
      } else if (kind === 1) {
        // A big grin with its tongue out.
        g.fillStyle = "#7a1f24";
        pen("#111", 8);
        g.beginPath();
        g.moveTo(-72, 34);
        g.quadraticCurveTo(0, 130, 72, 34);
        g.closePath();
        g.fill();
        g.stroke();
        g.fillStyle = "#ff6f86";
        g.beginPath();
        g.ellipse(22, 88, 24, 34, 0, 0, 7);
        g.fill();
        g.stroke();
        g.fillStyle = "#fff";
        g.fillRect(-40, 37, 26, 20);
        line([-88, -86], [-30, -104]);
        line([30, -104], [88, -86]);
      } else if (kind === 2) {
        // Whiskers, cat's ears and a little nose.
        pen("#111", 9);
        for (const s of [-1, 1]) {
          line([s * 34, 34], [s * 110, 18]);
          line([s * 34, 44], [s * 112, 46]);
          line([s * 34, 54], [s * 106, 74]);
          pen("#f26fb5", 14);
          line([s * 92, -72], [s * 80, -122], [s * 40, -88]);
          pen("#111", 9);
        }
        dot(0, 24, 13, "#f26fb5");
        line([0, 38], [0, 52]);
        g.beginPath();
        g.arc(-18, 52, 18, 0, Math.PI);
        g.arc(18, 52, 18, 0, Math.PI);
        g.stroke();
      } else {
        // Spectacles, a crown and a zigzag mouth.
        pen("#2b87e0", 12);
        for (const s of [-1, 1]) {
          g.beginPath();
          g.arc(s * 46, -34, 46, 0, 7);
          g.stroke();
        }
        pen("#f6b92c", 12);
        line([-80, -84], [-88, -126], [-44, -100], [0, -128], [44, -100], [88, -126], [80, -84]);
        pen("#e0332f", 11);
        line([-70, 56], [-46, 76], [-22, 54], [2, 76], [26, 54], [50, 76], [70, 56]);
        dot(0, 22, 14, "#2fae53");
      }
    };
    const mats = [0, 1, 2, 3].map((k) => {
      const m = new PBRMaterial(`elfDoodle${k}`, D.scene);
      m.albedoTexture = picture(D.scene, `elfDoodle${k}`, 256, 256, draw(k), true);
      m.useAlphaFromAlbedoTexture = true;
      m.transparencyMode = 2;
      m.roughness = 0.8;
      m.metallic = 0;
      m.zOffset = -2;
      return m;
    });
    // Every painting: floor, u, w, tall, its bottom, which way it faces.
    const list = [
      [0, 2.93, 3.0, 1.3, 1.1, [-1, 0], 0.98],
      [0, -3.07, 3.4, 0.9, 1.35, [-1, 0], 0.85],
      [0, 10.2, 6.22, 0.6, 1.45, [0, -1], 0.56],
      [0, 10.25, -6.72, 0.9, 1.3, [0, 1], 0.85],
      [1, -2.93, -1.2, 1.0, 1.25, [1, 0], 0.78],
      [1, 11.72, 0, 0.8, 1.45, [-1, 0], 0.76],
      [2, -3.07, 3.4, 0.8, 1.45, [-1, 0], 0.76],
    ];
    list.forEach(([f, u, w, tall, y, face, size], k) => {
      const A = D.room(f);
      D.add(f, [A.sheet(`elf_doodle${k}`, mats[k % 4], u + face[0] * 0.042, y + 0.04 + tall / 2, w + face[1] * 0.042, size, size, face)]);
    });
    // A little step ladder for him, and pens all over the floor.
    const A = D.room(0);
    const at = [2.32, 2.72];
    for (const [k, h] of [[0, 0.24], [1, 0.48]]) {
      A.box("satin", "#d8232a", at[0] - 0.22 + k * 0.28, h - 0.04, at[1], 0.3, 0.04, 0.46);
      for (const dw of [-0.2, 0.2]) A.box("satin", "#f3efe6", at[0] - 0.22 + k * 0.28, 0, at[1] + dw, 0.05, h - 0.04, 0.05);
    }
    const rnd = random(5);
    RAINBOW.forEach((hex, k) => {
      const m = A.cyl("satin", hex, 1.0 + rnd() * 1.1, 0, 1.4 + rnd() * 2.6, 0.03, 0.03, 0.17, 8);
      m.rotation.set(Math.PI / 2, rnd() * 6, 0);
      m.position.y = 0.016;
      void k;
    });
    D.add(0, A.done("day13"));
    return {
      where: 0, u: at[0] + 0.02, w: at[1], y: 0.48, look: [1, 0.1], pose: "point", trail: [...IN, [0, 0, -1], [0, 0.6, 1.2], [0, 1.4, 2.2]], note: [1.5, 0, 1.9, [-0.7, -1]],
      dress(elf, scene, M) {
        // (A pen in his hand.)
        const p = new Parts(scene);
        p.cyl("#111111", 0.0, -0.24, 0.05, 0.035, 0.035, 0.2, 8).rotation.x = Math.PI / 2;
        p.cyl("#e0332f", 0.0, -0.24, 0.17, 0.03, 0.01, 0.05, 8).rotation.x = Math.PI / 2;
        return p.merge("elf_pen", M.satin, elf.arms[1]);
      },
    };
  },

  // Wraps your car in wrapping paper.
  14(D) {
    const A = D.out();
    const u = DRIVE + 3.4;
    const w = E + 8.4;
    const mat = paper(D.scene);
    // What's left of the roll, the tape and the scissors.
    const roll = MeshBuilder.CreateCylinder("elf_roll", { diameter: 0.2, height: 1.1 }, D.scene);
    const uv = roll.getVerticesData(VertexBuffer.UVKind).map((v, i) => v * (i % 2 ? 3 : 2));
    roll.setVerticesData(VertexBuffer.UVKind, uv);
    roll.material = mat;
    roll.parent = A.node;
    roll.position = A.vec(u + 0.5, 0.19, w - 0.9);
    roll.rotation.set(0, 0.5, Math.PI / 2);
    const loose = MeshBuilder.CreateGround("elf_paper", { width: 0.9, height: 1.2 }, D.scene);
    loose.material = mat;
    loose.parent = A.node;
    loose.position = A.vec(u + 0.15, 0.115, w - 0.7);
    loose.rotation.y = 0.5;
    const tape = A.parts("satin").ring("#e7c98a", ...A.at(u - 0.4, 0.115, w - 0.35), 0.16, 0.05);
    tape.scaling.y = 0.8;
    for (const s of [-1, 1]) {
      A.box("shiny", "#c9d0d6", u + 0.5, 0.1, w + 0.1, 0.22, 0.012, 0.025).rotation.y = s * 0.28;
      A.parts("satin").ring("#e0332f", ...A.at(u + 0.65, 0.106, w + 0.1 + s * 0.06), 0.08, 0.018);
    }
    D.add("out", [...A.done("day14"), roll, loose]);
    D.car((car) => wrapCar(D, car, mat));
    return { where: "out", u, w, y: 0.09, look: [-1, -0.5], note: [u + 0.5, 0.09, w + 0.5, [-1, -0.4]], out: [[-14.6, E + 6.4], [-13.9, E + 7.4]], near: 3.2 };
  },

  // Zip-lines down the stairs.
  15(D) {
    const A = D.room(0);
    const top = [-2.15, 4.95, 5.4];
    const end = [-2.15, 0.95, -3.3];
    A.tube("satin", "#e8dcc0", [top, [-2.15, 2.82, 0.95], end], 0.016, 6);
    // It's tied to a candy cane at the bottom.
    const cane = [];
    for (let k = 0; k <= 6; k++) cane.push([-2.15, (k / 6) * 1.0, -3.4]);
    for (let k = 1; k <= 10; k++) cane.push([-2.15, 1.0 + Math.sin((k / 10) * Math.PI) * 0.16, -3.4 - 0.14 + Math.cos((k / 10) * Math.PI) * 0.14]);
    A.tube("shiny", "#fbf7ef", cane, 0.045, 10);
    for (let k = 0; k < 7; k++) A.parts("shiny").ring("#d8232a", ...A.at(-2.15, 0.08 + k * 0.14, -3.4), 0.07, 0.045, 12).rotation.x = 0.5;
    A.ball("matte", "#e8dcc0", -2.15, 0.95, -3.35, 0.14);
    // (And a pile of cushions, for the landing.)
    for (const [u, w, y, hex, r] of [[-2.3, -2.6, 0.08, "#8b46c9", 0.3], [-1.85, -2.9, 0.08, "#2fae53", 0.9], [-2.1, -2.75, 0.2, "#f7a21b", 0.1]]) {
      const c = A.ball("matte", hex, u, y, w, 0.6, 0.18);
      c.rotation.y = r;
      c.scaling.x = 0.8;
    }
    // The top's knot round the banister upstairs.
    A.ball("matte", "#e8dcc0", top[0], top[1], top[2], 0.1);
    D.add(0, A.done("day15"));
    const hold = 0.86; // his hands' height over his feet
    let clock = 0;
    return {
      where: 0, u: -2.15, w: -2.8, y: 0.2, look: [0.15, -1], pose: "hang", near: 2.9, anyHeight: true, trail: [...IN, [0, -0.5, -2.6], [0, -1.3, -2.4]], note: [-1.5, 0, -3.1, [0.5, -1]],
      tick(dt, t, elf) {
        clock = (clock + dt) % 8.2;
        const path = (k) => {
          // (Along the rope: steep over the stairs, then out into the hall.)
          const a = k < 0.5 ? [top, [-2.15, 2.82, 0.95], k * 2] : [[-2.15, 2.82, 0.95], end, k * 2 - 1];
          return [0, 1, 2].map((i) => a[0][i] + (a[1][i] - a[0][i]) * a[2]);
        };
        if (clock < 2.6) {
          // Wheeee!
          const k = (clock / 2.6) ** 1.6;
          const [u, y, w] = path(k * 0.94);
          elf.pose = "hang";
          elf.root.position.copyFrom(D.world(A, u, y - hold, w));
          elf.faceYaw = D.heading(A, 0.15, -1);
        } else if (clock < 4.8) {
          // Giggling in the cushions.
          elf.pose = "sit";
          elf.root.position.copyFrom(D.world(A, -2.1, 0.26, -2.75));
        } else {
          // Back up the stairs, two at a time.
          const k = (clock - 4.8) / 3.4;
          const w = -2.2 + k * 7.4;
          const h = Math.max(0, Math.min(1, (w - 1) / 4.6)) * 3.3;
          elf.pose = "stand";
          elf.root.position.copyFrom(D.world(A, -2.15, h + Math.abs(Math.sin(k * 30)) * 0.12, w));
          elf.faceYaw = D.heading(A, 0, 1);
        }
      },
    };
  },

  // Fills the cinema with popcorn.
  16(D) {
    const A = D.room(2);
    const rnd = random(1616);
    const p = new Parts(D.scene);
    for (const [x, y, z, d] of [[0, 0.03, 0, 0.075], [0.034, 0.045, 0.012, 0.06], [-0.026, 0.05, 0.01, 0.06]]) {
      const m = MeshBuilder.CreatePolyhedron("elfPart", { type: 3, size: d / 2 }, D.scene);
      m.position.set(x, y, z);
      p.add(m, "#ffffff");
    }
    const corn = p.merge("elf_popcorn", D.M.matte);
    // Heaps of it (the tops of the heaps covered too).
    const heaps = [[9.9, 2.6, 2.2, 0.75], [10.6, -3.4, 2.4, 0.85], [9.3, -5.2, 1.7, 0.6], [7.3, 5.2, 1.8, 0.65], [4.0, 3.6, 1.8, 0.6], [4.2, -5.3, 1.8, 0.6], [10.9, 5.4, 1.8, 0.7], [7.2, -4.6, 1.3, 0.45], [9.9, -0.9, 1.5, 0.3], [9.9, 0.7, 1.4, 0.35]];
    for (const [u, w, d, h] of heaps) A.ball("matte", "#f5dc98", u, -0.03, w, d * 0.92, h * 1.9, 10);
    const list = [];
    const put = (u, y, w) => list.push({ u, y, w, s: 1.2 + rnd() * 0.9, yaw: rnd() * 6.3, pitch: rnd() * 3, hex: ["#fff6dc", "#ffefc0", "#f9dc8c", "#fffaf0"][Math.floor(rnd() * 4)] });
    for (const [u, w, d, h] of heaps) {
      for (let k = 0; k < 48 * d; k++) {
        const a = rnd() * 6.3;
        const r = Math.sqrt(rnd());
        put(u + Math.cos(a) * r * (d / 2), Math.sqrt(1 - r * r) * h - 0.01, w + Math.sin(a) * r * (d / 2));
      }
    }
    // On the floor and the steps, and in the seats.
    for (let k = 0; k < 360; k++) {
      const u = 3.5 + rnd() * 7.9;
      const w = -6.2 + rnd() * 12.4;
      const row = [8.4, 6.0].find((s) => Math.abs(u - s) < 0.5);
      let y = u > 5 && u < 7 && Math.abs(w) < 4 ? 0.3 : 0;
      if (row && Math.abs(w) < 2.9) {
        const seat = [-2.2, 0, 2.2].some((s) => Math.abs(w - s) < 0.42) && u > row - 0.22;
        if (!seat) continue;
        y = (row === 6.0 ? 0.3 : 0) + 0.45;
      }
      put(u, y, w);
    }
    const all = A.many(corn, list);
    // He's in a giant tub of it.
    const tub = [9.75, -0.1];
    for (let k = 0; k < 16; k++) {
      const a0 = (k / 16) * Math.PI * 2;
      const a1 = ((k + 1) / 16) * Math.PI * 2;
      const ring = (a, r, y) => A.vec(tub[0] + Math.cos(a) * r, y, tub[1] + Math.sin(a) * r);
      const m = MeshBuilder.CreateRibbon("elfPart", { pathArray: [[ring(a0, 0.36, 0), ring(a1, 0.36, 0)], [ring(a0, 0.48, 0.62), ring(a1, 0.48, 0.62)]], sideOrientation: Mesh.DOUBLESIDE }, D.scene);
      A.parts("satin").add(m, k % 2 ? "#e0332f" : "#fbf7ef");
    }
    A.ball("matte", "#f3d88c", tub[0], 0.56, tub[1], 0.92, 0.3, 10);
    const top = [];
    for (let k = 0; k < 110; k++) {
      const a = rnd() * 6.3;
      const r = Math.sqrt(rnd());
      top.push({ u: tub[0] + Math.cos(a) * r * 0.44, y: 0.55 + Math.sqrt(1 - r * r) * 0.14, w: tub[1] + Math.sin(a) * r * 0.44, s: 1 + rnd() * 0.7, yaw: rnd() * 6.3, pitch: rnd() * 3, hex: ["#fff6dc", "#ffefc0", "#f9dc8c", "#fffaf0"][Math.floor(rnd() * 4)] });
    }
    const corn2 = corn.clone("elf_popcorn2", A.node);
    corn2.makeGeometryUnique();
    const tubTop = A.many(corn2, top);
    D.add(2, [...A.done("day16"), all.mesh, tubTop.mesh]);
    return { where: 2, u: tub[0], w: tub[1], y: 0.4, look: [-1, -0.2], trail: [...CINEMA, [2, 4.3, -4.5], [2, 7.5, -4.6], [2, 9.2, -2.4], [2, 9.6, -1]], note: [9.1, 0.02, -0.75, [-1, -0.6]], near: 3 };
  },

  // Falls asleep in your bed.
  17(D) {
    const A = D.room(1);
    const at = [10.63, -0.48];
    // His own patchwork quilt, tucked round him.
    const q = A.ball("matte", "#d8232a", 10.86, 0.68, at[1], 0.62, 0.46, 12);
    q.scaling.z = 1.6;
    for (let i = 0; i < 5; i++) {
      for (let j = 0; j < 3; j++) {
        const hu = (i - 2) * 0.17;
        const hw = (j - 1) * 0.16;
        const r = (hu / 0.525) ** 2 + (hw / 0.3) ** 2;
        if (r > 0.85) continue;
        const patch = A.ball("matte", RAINBOW[(i * 2 + j * 3) % 7], 10.86 + hu, 0.68 + Math.sqrt(1 - r) * 0.23 - 0.012, at[1] + hw, 0.15, 0.04, 6);
        void patch;
      }
    }
    // Cookies on the bedside table and a cup of cocoa.
    A.cyl("shiny", "#e0332f", 11.35, 0.5, -1.52, 0.09, 0.1, 0.11, 14);
    A.cyl("matte", "#5a2d12", 11.35, 0.6, -1.52, 0.09, 0.09, 0.012, 14);
    A.ball("matte", "#fff6ee", 11.35, 0.615, -1.52, 0.05, 0.04, 6);
    D.add(1, A.done("day17"));
    // Z z z
    const zs = [0, 1, 2].map((k) => {
      const m = new StandardMaterial("elfZ", D.scene);
      m.disableLighting = true;
      m.emissiveColor = Color3.White();
      m.diffuseTexture = picture(
        D.scene,
        "elfZ",
        64,
        64,
        (g) => {
          g.fillStyle = "#ffffff";
          g.strokeStyle = "#4a6bd8";
          g.lineWidth = 8;
          g.font = "bold 58px sans-serif";
          g.textAlign = "center";
          g.strokeText("Z", 32, 53);
          g.fillText("Z", 32, 53);
        },
        true,
      );
      m.useAlphaFromDiffuseTexture = true;
      m.fogEnabled = false;
      const z = A.sheet(`elf_z${k}`, m, 11.4, 1, at[1], 0.2, 0.2, [-1, 0]);
      z.billboardMode = Mesh.BILLBOARDMODE_ALL;
      return z;
    });
    D.add(1, zs);
    return {
      where: 1, u: at[0], w: at[1], y: 0.69, look: [-1, 0], pose: "sleep", snore: true, near: 2.7, trail: [...BEDROOM, [1, 5.6, -2.2], [1, 8.4, -2.0], [1, 9.6, -1.6]], note: [11.5, 0.5, -1.22, [-1, 0.1], 0.6],
      tick(dt, t, elf) {
        zs.forEach((z, k) => {
          const f = (t * 0.35 + k / 3) % 1;
          z.position = A.vec(11.25 - f * 0.25, 0.95 + f * 0.75, at[1] - 0.1 + Math.sin(f * 5 + k) * 0.1);
          z.scaling.setAll(0.4 + f * 0.9);
          z.visibility = elf.happy > 0 ? 0 : Math.sin(f * Math.PI);
        });
      },
    };
  },

  // Puts himself on all your TVs.
  18(D) {
    const A = D.room(0);
    const at = [11.35, 1.16];
    // (A heap of remote controls: he's hidden them all.)
    for (const [du, dw, r] of [[0, 0, 0.3], [0.05, 0.1, 1.2], [-0.06, 0.06, 2]]) A.box("satin", "#1c1c20", 8.95 + du, 0.38, -0.02 + dw, 0.16, 0.025, 0.045).rotation.y = r;
    D.add(0, A.done("day18"));
    D.tvs();
    return { where: 0, u: at[0], w: at[1], y: 0.48, look: [-1, -0.25], pose: "stand", trail: [...LIVING, [0, 4.7, 2.6], [0, 8.6, 2.7], [0, 10.6, 1.8]], note: [10.6, 0.02, 1.5, [-1, 0]], near: 3.2 };
  },

  // Lifts marshmallow weights in the gym.
  19(D) {
    const A = D.room(2);
    const at = [-6.7, -4.5];
    const pink = "#f7b6c9";
    const white = "#fdf6f2";
    const mallow = (u, y, w, d, h, hex) => {
      A.cyl("matte", hex, u, y + h * 0.12, w, d, d, h * 0.76, 18);
      A.cyl("matte", hex, u, y, w, d * 0.84, d, h * 0.12, 18);
      A.cyl("matte", hex, u, y + h * 0.88, w, d, d * 0.84, h * 0.12, 18);
    };
    // On the rack instead of the weights, and in heaps on the floor.
    for (let k = 0; k < 6; k++) for (const j of [0, 1]) mallow(-9.1 + k * 0.24, 0.76 + j * 0.19, -0.36, 0.22, 0.19, (k + j) % 2 ? pink : white);
    const rnd = random(19);
    for (let k = 0; k < 16; k++) mallow(-8.6 + rnd() * 1.6, (k > 10 ? 0.2 : 0), -3.5 + rnd() * 1.4, 0.22 + rnd() * 0.1, 0.2, k % 2 ? pink : white);
    for (let k = 0; k < 5; k++) mallow(-5.6 + rnd() * 0.9, 0, -6.4 + rnd() * 0.6, 0.26, 0.22, k % 2 ? pink : white);
    D.add(2, A.done("day19"));
    let bar = null;
    return {
      where: 2, u: at[0], w: at[1], y: 0, look: [1, 0.05], pose: "lift", trail: [...GYM, [2, -4.8, -3.8], [2, -5.6, -4.2]], note: [-6.0, 0, -5.3, [1, 0.4]],
      dress(elf, scene, M) {
        const p = new Parts(scene);
        p.cyl("#c9d0d6", 0, 0, 0, 0.028, 0.028, 1.0, 10).rotation.z = Math.PI / 2;
        for (const s of [-1, 1]) {
          p.cyl(white, s * 0.43, 0, 0, 0.3, 0.3, 0.15, 20).rotation.z = Math.PI / 2;
          p.cyl(pink, s * 0.57, 0, 0, 0.25, 0.25, 0.12, 20).rotation.z = Math.PI / 2;
        }
        // (A sweat band: hard work.)
        bar = p.merge("elf_bar", M.satin, elf.bob);
        return bar;
      },
      tick(dt, t, elf) {
        const up = elf.happy > 0 ? 1 : (elf.lift ?? 0);
        bar.position.set(0, 0.54 + up * 0.22, 0.05);
      },
    };
  },

  // Fills the garden with snowmen.
  20(D) {
    const A = D.out();
    const rnd = random(2020);
    const places = [[-9.6, E + 4.6], [-7.2, E + 7.6], [-6.6, E + 3.2], [-2.6, E + 4.2], [-3.2, E + 7.8], [0.2, E + 6.4], [2.6, E + 3.6], [4.6, E + 7.4], [8.8, E + 8.2], [9.6, E + 4.0], [12.4, E + 6.4], [13.2, E + 9.8], [16.0, E + 4.2], [16.6, E + 8.0], [19.6, E + 9.6], [20, E + 4.8]];
    const hats = ["#2a2a32", "#7a2f9d", "#1f9a4d", "#2b6fc4"];
    places.forEach(([u, w], k) => {
      const s = 0.75 + rnd() * 0.45;
      const turn = rnd() * 0.8 - 0.4;
      // (Looking at the road, more or less.)
      const f = [Math.sin(turn), -Math.cos(turn)];
      const r = [f[1], -f[0]];
      const snow = "#f6fafe";
      const disc = A.ball("matte", "#eef4fa", u, 0.04, w, 2.0 * s + 0.8, 0.12, 10);
      void disc;
      A.ball("matte", snow, u, 0.36 * s, w, 0.95 * s, 0.85 * s, 10);
      A.ball("matte", snow, u, 0.93 * s, w, 0.68 * s, 0.62 * s, 10);
      A.ball("matte", snow, u, 1.36 * s, w, 0.46 * s, 0.44 * s, 10);
      const on = (fwd, side, y) => [u + (f[0] * fwd + r[0] * side) * s, y * s, w + (f[1] * fwd + r[1] * side) * s];
      for (const side of [-0.075, 0.075]) A.ball("satin", "#15151a", ...on(0.2, side, 1.42), 0.05 * s, 0.05 * s, 5);
      for (let i = -2; i <= 2; i++) A.ball("satin", "#15151a", ...on(0.212 - Math.abs(i) * 0.008, i * 0.04, 1.29 + Math.abs(i) * 0.012), 0.026 * s, 0.026 * s, 4);
      for (const y of [0.82, 0.96, 1.08]) A.ball("satin", "#15151a", ...on(0.325, 0, y), 0.05 * s, 0.05 * s, 5);
      A.tube("matte", "#f2801c", [on(0.2, 0, 1.36), on(0.48, 0, 1.33)], (t) => (0.035 * (1 - t) + 0.004) * s, 8);
      const hex = RAINBOW[(k * 2) % 7];
      A.parts("matte").ring(hex, ...A.at(u, 1.17 * s, w), 0.42 * s, 0.1 * s, 16);
      const tail = [on(0.2, 0.1, 1.15), on(0.31, 0.14, 1.0), on(0.35, 0.16, 0.78)];
      A.tube("matte", hex, tail, 0.045 * s, 6);
      if (k % 4 !== 3) {
        const hat = hats[k % 4];
        A.cyl("matte", hat, u, 1.53 * s, w, 0.54 * s, 0.54 * s, 0.03 * s, 18);
        A.cyl("matte", hat, u, 1.55 * s, w, 0.34 * s, 0.36 * s, 0.28 * s, 18);
        A.cyl("matte", hex, u, 1.57 * s, w, 0.352 * s, 0.354 * s, 0.06 * s, 18);
      } else {
        // (A bucket on this one's head.)
        A.cyl("shiny", "#9aa4ad", u, 1.5 * s, w, 0.44 * s, 0.32 * s, 0.32 * s, 18);
      }
      for (const side of [-1, 1]) A.tube("matte", "#5a3a22", [on(0, side * 0.3, 0.98), on(0.06, side * 0.55, 1.12), on(0.08, side * 0.72, 1.3)], 0.018 * s, 5);
    });
    // A heap of snowballs by him.
    const at = [5.5, E + 4.9];
    for (let k = 0; k < 9; k++) A.ball("matte", "#f6fafe", at[0] + 0.55 + (k % 3) * 0.2, 0.13 + Math.floor(k / 6) * 0.15, at[1] - 0.5 + (Math.floor(k / 3) % 2) * 0.2, 0.2, 0.2, 7);
    A.ball("matte", "#eef4fa", at[0] + 0.3, 0.04, at[1] + 0.1, 2.4, 0.11, 10);
    D.add("out", A.done("day20"));
    D.solid(places, 0.42);
    return { where: "out", u: at[0], w: at[1], y: 0.06, look: [-0.8, -0.5], note: [at[0] - 0.6, 0.06, at[1] - 0.35, [-1, -0.5]], out: [[-14.4, E + 8.2], [-13, E + 9.6], [-10, E + 9.2], [-5, E + 9.4], [-1, E + 8.4], [1.8, E + 5.2], [4.4, E + 5.2]], near: 3.4 };
  },

  // Puts antlers and a red nose on your car.
  21(D) {
    const A = D.out();
    const u = DRIVE + 3.4;
    const w = E + 8.4;
    // A bag of carrots and a pot of red paint.
    A.cyl("satin", "#c9d0d6", u + 0.5, 0.09, w - 0.5, 0.22, 0.22, 0.22, 18);
    A.cyl("satin", "#e01212", u + 0.5, 0.3, w - 0.5, 0.2, 0.2, 0.014, 18);
    for (let k = 0; k < 6; k++) {
      const a = k * 0.5;
      A.tube("matte", "#f2801c", [[u + 0.6 + Math.cos(a) * 0.1, 0.12 + k * 0.012, w + 0.45 + Math.sin(a) * 0.1], [u + 0.6 - Math.cos(a) * 0.18, 0.12 + k * 0.012, w + 0.45 - Math.sin(a) * 0.18]], (t) => 0.03 * (1 - t) + 0.005, 7);
      A.ball("matte", "#2fae53", u + 0.6 + Math.cos(a) * 0.14, 0.13 + k * 0.012, w + 0.45 + Math.sin(a) * 0.14, 0.07, 0.05, 5);
    }
    D.add("out", A.done("day21"));
    D.car((car) => reindeerCar(D, car));
    return { where: "out", u, w, y: 0.09, look: [-1, -0.5], note: [u - 0.1, 0.09, w + 0.7, [-1, -0.4]], out: [[-14.6, E + 6.4], [-13.9, E + 7.4]], near: 3.2 };
  },

  // Has a tea party with teddies in the dining room.
  22(D) {
    const A = D.room(0);
    const T = [-7.8, 3.6];
    // (One chair is left for you: the middle one nearest the door's side.)
    teddy(A, -8.6, 0.5, 2.86, [0, 1], "#a5662f", "#e0332f");
    teddy(A, -7.0, 0.5, 2.86, [0, 1], "#c99a5b", "#2b87e0");
    teddy(A, -8.6, 0.5, 4.34, [0, -1], "#e9dcc6", "#2fae53");
    teddy(A, -7.8, 0.5, 4.34, [0, -1], "#6b4426", "#f6b92c");
    teddy(A, -7.0, 0.5, 4.34, [0, -1], "#b77b4a", "#8b46c9");
    // A pink cloth, cups and saucers, a teapot, a cake and biscuits.
    A.box("matte", "#f9c9d6", T[0], 0.762, T[1], 2.5, 0.006, 1.06);
    const cloth = 0.768;
    const cup = (u, w, hex) => {
      A.cyl("shiny", "#ffffff", u, cloth, w, 0.1, 0.17, 0.015, 16);
      A.cyl("shiny", hex, u, cloth + 0.015, w, 0.055, 0.095, 0.07, 14);
      A.cyl("satin", "#8a4b23", u, cloth + 0.075, w, 0.082, 0.085, 0.004, 14);
      A.parts("shiny").ring(hex, ...A.at(u + 0.055, cloth + 0.05, w), 0.05, 0.013, 10).rotation.x = Math.PI / 2;
    };
    [[-8.6, 3.25], [-7.8, 3.25], [-7.0, 3.25], [-8.35, 3.95], [-7.8, 3.95], [-7.0, 3.95]].forEach(([u, w], k) => cup(u, w, RAINBOW[k]));
    // Teapot
    A.ball("shiny", "#2b87e0", -7.35, cloth + 0.1, 3.6, 0.24, 0.2, 12);
    A.ball("shiny", "#2b87e0", -7.35, cloth + 0.2, 3.6, 0.12, 0.05, 8);
    A.ball("shiny", "#ffe14a", -7.35, cloth + 0.235, 3.6, 0.04);
    A.tube("shiny", "#2b87e0", [[-7.25, cloth + 0.08, 3.6], [-7.16, cloth + 0.12, 3.6], [-7.1, cloth + 0.2, 3.6]], (t) => 0.03 - t * 0.012, 8);
    A.parts("shiny").ring("#2b87e0", ...A.at(-7.48, cloth + 0.11, 3.6), 0.13, 0.026, 14).rotation.x = Math.PI / 2;
    // Cake on a stand: two tiers, icing, cherries.
    A.cyl("shiny", "#ffffff", T[0] - 0.05, cloth, T[1], 0.14, 0.05, 0.1, 14);
    A.cyl("shiny", "#ffffff", T[0] - 0.05, cloth + 0.1, T[1], 0.38, 0.4, 0.015, 24);
    A.cyl("matte", "#f7a9c0", T[0] - 0.05, cloth + 0.115, T[1], 0.32, 0.32, 0.12, 24);
    A.cyl("matte", "#fff6ee", T[0] - 0.05, cloth + 0.235, T[1], 0.33, 0.32, 0.02, 24);
    A.cyl("matte", "#f7a9c0", T[0] - 0.05, cloth + 0.255, T[1], 0.2, 0.2, 0.1, 20);
    A.cyl("matte", "#fff6ee", T[0] - 0.05, cloth + 0.355, T[1], 0.21, 0.2, 0.02, 20);
    for (let k = 0; k < 8; k++) A.ball("shiny", "#d8232a", T[0] - 0.05 + Math.cos(k * 0.785) * 0.13, cloth + 0.262, T[1] + Math.sin(k * 0.785) * 0.13, 0.035, 0.035, 6);
    A.ball("shiny", "#d8232a", T[0] - 0.05, cloth + 0.395, T[1], 0.05);
    for (const [u, w] of [[-8.15, 3.62], [-6.85, 3.6]]) {
      A.cyl("shiny", "#ffffff", u, cloth, w, 0.14, 0.2, 0.015, 18);
      for (let k = 0; k < 5; k++) A.cyl("matte", k % 2 ? "#c9863f" : "#8a4b23", u + Math.cos(k * 1.25) * 0.055, cloth + 0.016 + k * 0.006, w + Math.sin(k * 1.25) * 0.055, 0.07, 0.07, 0.016, 12);
    }
    // Bunting over the table.
    const A2 = [-11.4, 2.5, 3.6];
    const B2 = [-3.2, 2.5, 3.6];
    for (let k = 0; k < 22; k++) {
      const f = (k + 0.5) / 22;
      const y = 2.6 - 0.9 * f * (1 - f);
      const flag = A.cyl("matte", RAINBOW[k % 7], A2[0] + (B2[0] - A2[0]) * f, y - 0.22, 5.4, 0, 0.26, 0.22, 3);
      flag.scaling.set(0.06, 1, 1);
    }
    D.add(0, A.done("day22"));
    return {
      where: 0, u: -8.82, w: 3.6, y: 0.768, look: [1, -0.25], pose: "stand", trail: [...DINING, [0, -5.2, 1.6], [0, -5.9, 2.2]], note: [-6.55, 0.768, 3.6, [1, -0.5], 0.75], near: 3.4,
    };
  },

  // Ties a giant red bow on the house.
  23(D) {
    const A = D.out();
    // (In the shade by day: a little light of its own keeps it bright red.)
    D.M.satin.emissiveColor = new Color3(0.1, 0.005, 0.008);
    const red = "#d3141c";
    const dark = "#9c0d14";
    const top = 10.95;
    // Ribbon up the front and over the roof's edge, and right round the house.
    A.box("satin", red, HU, 3.5, FRONT - 0.22, 1.3, top - 3.5, 0.05);
    A.box("satin", red, HU, top - 0.02, FRONT + 0.2, 1.3, 0.05, 0.9);
    const y = 6.05;
    A.box("satin", red, HU, y, FRONT - 0.2, 24.6, 1.1, 0.05);
    A.box("satin", red, HU, y, FRONT + 14.2, 24.6, 1.1, 0.05);
    for (const s of [-1, 1]) A.box("satin", red, HU + s * 12.2, y, FRONT + 7, 0.05, 1.1, 14.4);
    bow(A, "satin", red, dark, HU, y + 0.85, FRONT - 0.75, 7.2, -1, 0.62);
    // One long end of it hangs down to the doorstep, where he's holding it.
    A.strip("satin", red, [[HU - 1.0, 4.2, FRONT - 1.2], [HU - 2.2, 4.42, FRONT - 2.2], [HU - 2.5, 4.3, FRONT - 3.5], [HU - 2.45, 3.2, FRONT - 3.6], [HU - 2.5, 1.9, FRONT - 3.5], [HU - 2.2, 1.05, FRONT - 2.9], [HU - 1.75, 1.3, FRONT - 1.9]], 0.34, [1, 0, 0.3]);
    D.add("out", A.done("day23"));
    return { where: "out", u: HU - 1.15, w: FRONT - 1.7, y: 0.22, look: [0, -1], pose: "point", note: [HU - 1.8, 0.22, FRONT - 1.1, [0, -1]], out: [...TO_DOOR.slice(0, 4), [-1.6, E + 11], [-0.9, E + 12]], near: 3.4 };
  },

  // Leaves out milk and cookies for Santa.
  24(D) {
    const A = D.room(0);
    const t = [10.1, 5.35];
    // A little table by the fire: a plate of cookies (one bitten), milk, a carrot for the reindeer.
    A.cyl("satin", "#7a431c", t[0], 0, t[1], 0.4, 0.1, 0.06, 18);
    A.cyl("satin", "#7a431c", t[0], 0.05, t[1], 0.07, 0.07, 0.4, 12);
    A.cyl("satin", "#8a4b23", t[0], 0.45, t[1], 0.72, 0.72, 0.035, 28);
    const y = 0.485;
    A.cyl("shiny", "#ffffff", t[0] - 0.08, y, t[1] - 0.05, 0.2, 0.32, 0.02, 22);
    for (let k = 0; k < 7; k++) {
      const a = k * 1.05;
      const r = k === 6 ? 0 : 0.085;
      const u = t[0] - 0.08 + Math.cos(a) * r;
      const w = t[1] - 0.05 + Math.sin(a) * r;
      const cy = y + 0.02 + (k === 6 ? 0.026 : 0);
      A.cyl("matte", "#c9863f", u, cy, w, 0.1, 0.094, 0.024, 14);
      for (let j = 0; j < 4; j++) A.ball("matte", "#3a1d0e", u + Math.cos(j * 1.6 + k) * 0.028, cy + 0.024, w + Math.sin(j * 1.6 + k) * 0.028, 0.016, 0.012, 4);
    }
    A.cyl("shiny", "#dfeaf0", t[0] + 0.17, y, t[1] + 0.1, 0.085, 0.1, 0.17, 16);
    A.cyl("matte", "#ffffff", t[0] + 0.17, y + 0.165, t[1] + 0.1, 0.092, 0.095, 0.008, 16);
    A.tube("matte", "#f2801c", [[t[0] + 0.02, y + 0.025, t[1] + 0.22], [t[0] + 0.24, y + 0.018, t[1] - 0.12]], (k) => 0.03 * (1 - k) + 0.006, 8);
    for (const d of [-0.03, 0, 0.03]) A.tube("matte", "#2fae53", [[t[0] + 0.02, y + 0.025, t[1] + 0.22], [t[0] - 0.05 + d, y + 0.05, t[1] + 0.3]], 0.008, 5);
    // Stockings along the mantel.
    [[9.4, "#d8232a"], [9.95, "#1f9a4d"], [10.45, "#7a2f9d"]].forEach(([u, hex]) => {
      A.cyl("matte", "#ffffff", u, 1.02, 5.99, 0.16, 0.16, 0.09, 12);
      A.cyl("matte", hex, u, 0.74, 5.99, 0.12, 0.14, 0.3, 12);
      A.ball("matte", hex, u, 0.74, 5.99, 0.14);
      const foot = A.ball("matte", hex, u + 0.07, 0.7, 5.99, 0.15, 0.13, 8);
      foot.scaling.z = 1.6;
    });
    // Crumbs, all the way to the elf.
    const rnd = random(24);
    for (let k = 0; k < 26; k++) A.ball("matte", "#c9863f", 9.95 + rnd() * 0.9, 0.012, 4.4 + rnd() * 0.7, 0.02 + rnd() * 0.02, 0.02, 4);
    D.add(0, A.done("day24"));
    return {
      where: 0, u: 10.25, w: 4.55, y: 0.0, look: [-0.5, -1], pose: "stand", trail: [...LIVING, [0, 4.7, 2.6], [0, 8.2, 3.2], [0, 9.6, 3.6]], note: [9.6, 0.02, 4.75, [-0.3, -1]], near: 2.8,
      dress(elf, scene, M) {
        // (The cookie with the bite out of it.)
        const p = new Parts(scene);
        p.cyl("#c9863f", 0, -0.25, 0.05, 0.13, 0.13, 0.025, 14).rotation.x = Math.PI / 2;
        for (let j = 0; j < 5; j++) p.ball("#3a1d0e", Math.cos(j * 1.25) * 0.035, -0.25 + Math.sin(j * 1.25) * 0.035, 0.064, 0.02, 0.02, 0.012, 4);
        p.ball("#f2c19c", 0.05, -0.2, 0.05, 0.06, 0.06, 0.04, 6);
        return p.merge("elf_cookie", M.matte, elf.arms[0]);
      },
    };
  },

  // Says goodbye, and leaves you a gold car.
  25(D) {
    const A = D.out();
    const u = DRIVE + 1.9;
    const w = E + 11.3;
    suitcase(A, u - 0.5, 0.09, w + 0.1);
    D.add("out", A.done("day25"));
    D.gold(DRIVE + 3.8, E + 8.2, (car) => {
      const B = D.out();
      bow(B, "satin", "#d3141c", "#9c0d14", car.u, car.y + 0.24, car.w, 1.1, -1, 0.3);
      const m = B.done("goldbow");
      D.add("out", m);
      return m;
    });
    return { where: "out", u, w, y: 0.09, look: [-0.4, -1], note: [u + 0.55, 0.09, w - 0.25, [-0.3, -1]], out: [[-14.6, E + 6.4], [-14.5, E + 8.6], [-14.6, E + 10.4]], near: 3.4 };
  },
};

export function buildDay(day, D) {
  const S = DAYS[day](D);
  // (Indoors, his prints lead to the front door first.)
  return S.where === "out" ? S : { ...S, out: TO_DOOR };
}

// ---------- Your car ----------
// Every point of the car's outside, as the body sees it (for wrapping it up, and finding its roof and nose).
function bodyPoints(car, fn) {
  const toBody = Matrix.Invert(car.body.computeWorldMatrix(true));
  const v = new Vector3();
  for (const m of car.meshes) {
    if (!/^car_(Paint|Panel|material2)/.test(m.name)) continue;
    const pos = m.getVerticesData(VertexBuffer.PositionKind);
    if (!pos) continue;
    const mat = m.computeWorldMatrix(true).multiply(toBody);
    const out = new Float32Array(pos.length);
    for (let i = 0; i < pos.length; i += 3) {
      Vector3.TransformCoordinatesFromFloatsToRef(pos[i], pos[i + 1], pos[i + 2], mat, v);
      out[i] = v.x;
      out[i + 1] = v.y;
      out[i + 2] = v.z;
    }
    fn(m, pos, out, mat);
  }
}

// Wrapping paper: a second skin over the car's panels, a hair's breadth out
// from them. (The car's own panels and paint aren't touched.)
function wrapCar(D, car, mat) {
  const skins = [];
  bodyPoints(car, (m, pos, body, toBody) => {
    const idx = m.getIndices();
    const nrm = m.getVerticesData(VertexBuffer.NormalKind);
    if (!idx || !nrm) return;
    const size = Math.hypot(toBody.m[0], toBody.m[1], toBody.m[2]) || 1;
    const p = new Float32Array(pos.length);
    const uv = new Float32Array((pos.length / 3) * 2);
    for (let i = 0; i < pos.length / 3; i++) {
      for (let k = 0; k < 3; k++) p[i * 3 + k] = pos[i * 3 + k] + (nrm[i * 3 + k] * 0.004) / size;
      const x = body[i * 3];
      const y = body[i * 3 + 1];
      const z = body[i * 3 + 2];
      // (Runs on over the edges, from the sides to the roof and round the ends, with no seams.)
      uv[i * 2] = (z + x * 0.6) / 0.8;
      uv[i * 2 + 1] = (y - Math.abs(x)) / 0.8;
    }
    const skin = new Mesh("elf_wrap", D.scene);
    skin.setVerticesData(VertexBuffer.PositionKind, p);
    skin.setVerticesData(VertexBuffer.NormalKind, nrm);
    skin.setVerticesData(VertexBuffer.UVKind, uv);
    skin.setIndices(idx);
    skin.parent = m.parent;
    skin.position.copyFrom(m.position);
    if (m.rotationQuaternion) skin.rotationQuaternion = m.rotationQuaternion.clone();
    else skin.rotation.copyFrom(m.rotation);
    skin.scaling.copyFrom(m.scaling);
    skin.material = mat;
    skin.isPickable = false;
    skin.receiveShadows = true;
    skins.push(skin);
  });
  mat.zOffset = -1;
  // A ribbon over the roof and a bow on top.
  const { roof, half } = carShape(car);
  // (In the body's own frame, across the car: u to the right, w forwards.)
  const A = new Area(D.scene, D.M, car.body, 1);
  A.at = (u, y, w) => [u, y, w];
  bow(A, "satin", "#ffd23f", "#d99a0b", 0, roof.y + Math.min(0.28, half * 0.28), roof.z, Math.min(1.3, half * 1.3), -1, 0.4);
  return [...skins, ...A.done("carbow")];
}

// The car's roof (a spot in the middle of it), its nose, and half its width.
function carShape(car) {
  let half = 0;
  let top = 0;
  const pts = [];
  bodyPoints(car, (m, pos, body) => {
    for (let i = 0; i < body.length; i += 3) {
      half = Math.max(half, Math.abs(body[i]));
      top = Math.max(top, body[i + 1]);
    }
    pts.push(body);
  });
  // The roof: the middle of everything that's nearly as high as it gets.
  let z0 = Infinity;
  let z1 = -Infinity;
  let front = -Infinity;
  for (const b of pts) {
    for (let i = 0; i < b.length; i += 3) {
      if (b[i + 1] > top - 0.12 && Math.abs(b[i]) < 0.5) {
        z0 = Math.min(z0, b[i + 2]);
        z1 = Math.max(z1, b[i + 2]);
      }
      if (Math.abs(b[i]) < 0.3 && b[i + 1] > Math.min(0.4, top * 0.3) && b[i + 1] < Math.max(0.75, top * 0.45)) front = Math.max(front, b[i + 2]);
    }
  }
  const length = car.geometry.front ?? 2.3;
  if (!Number.isFinite(z0)) z0 = z1 = 0;
  if (!Number.isFinite(front)) front = length;
  return { roof: { y: top, z: z0 * 0.4 + z1 * 0.6 }, nose: { y: Math.max(0.5, Math.min(0.9, top * 0.42)), z: front }, half };
}

// Antlers on the roof and a glowing red nose.
function reindeerCar(D, car) {
  const { roof, nose, half } = carShape(car);
  const A = new Area(D.scene, D.M, car.body, 1);
  const s = Math.max(0.9, Math.min(1.6, half));
  for (const side of [-1, 1]) {
    const x = side * Math.min(half * 0.42, 0.75);
    const at = (dx, dy, dz) => [roof.z + dz * s, roof.y - 0.06 + dy * s, x + side * dx * s];
    const r = (t) => (0.055 * (1 - t) + 0.022) * s;
    A.tube("matte", "#8a5a30", [at(0, 0, 0), at(0.05, 0.22, -0.03), at(0.16, 0.45, -0.07), at(0.2, 0.7, -0.05), at(0.16, 0.92, 0.0)], r, 9);
    A.tube("matte", "#8a5a30", [at(0.07, 0.28, -0.03), at(0.22, 0.36, 0.06), at(0.32, 0.5, 0.12)], (t) => r(0.3 + t * 0.7), 8);
    A.tube("matte", "#8a5a30", [at(0.19, 0.56, -0.06), at(0.34, 0.64, -0.06), at(0.42, 0.8, -0.03)], (t) => r(0.4 + t * 0.6), 8);
    A.tube("matte", "#8a5a30", [at(0.18, 0.66, -0.05), at(0.06, 0.78, -0.02), at(0.02, 0.92, 0.04)], (t) => r(0.5 + t * 0.5), 8);
    A.ball("matte", "#d8232a", ...at(0, 0.06, 0), 0.17 * s, 0.1 * s);
  }
  // (Red, and it glows a bit.)
  D.M.shiny.emissiveColor = new Color3(0.32, 0, 0);
  A.ball("shiny", "#f01414", nose.z + 0.06, nose.y, 0, 0.36 * Math.min(s, 1.3), 0.36 * Math.min(s, 1.3), 14);
  return A.done("antlers");
}

// ---------- The elf's own TV show (the 18th) ----------
export function elfShow(g, W, H, t) {
  const hue = Math.floor(t / 2.5);
  const cols = [["#d8232a", "#f7a21b"], ["#1f7a44", "#8fd14a"], ["#6a2d93", "#f26fb5"], ["#1c5fb0", "#6fd0ee"]];
  const [a, b] = cols[hue % 4];
  g.fillStyle = a;
  g.fillRect(0, 0, W, H);
  g.fillStyle = b;
  // Rays turning behind him.
  for (let k = 0; k < 8; k++) {
    const r = (k / 8) * Math.PI * 2 + t * 0.35;
    g.beginPath();
    g.moveTo(W / 2, H * 0.58);
    g.arc(W / 2, H * 0.58, W, r, r + Math.PI / 8);
    g.fill();
  }
  const hop = Math.abs(Math.sin(t * 3.4)) * H * 0.07;
  drawElfFace(g, W / 2 + Math.sin(t * 0.9) * W * 0.06, H * 0.64 - hop, H * 0.42, hue % 4, t);
  g.fillStyle = "#ffffff";
  g.strokeStyle = "rgba(0,0,0,0.55)";
  g.lineWidth = H * 0.035;
  g.textAlign = "center";
  g.font = `bold ${Math.round(H * 0.13)}px sans-serif`;
  const words = ["The Elf Show!", "Nah nah na nah nah!", "I'm on every channel!", "Hee hee hee!"][hue % 4];
  g.strokeText(words, W / 2, H * 0.155);
  g.fillText(words, W / 2, H * 0.155);
  g.textAlign = "left";
}
