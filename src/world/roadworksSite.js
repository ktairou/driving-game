import { GeometryBuilder } from "../geom.js";
import { mulberry32 } from "../noise.js";
import { Solids } from "./solids.js";

// What stands in the closed lane of road works out in the country
// (roadworks.js): a patch of road dug up, a little digger at work on it, the
// heap it has dug out, pipes to lay, barriers with lamps on them, and a
// toilet for the workers. One mesh for each site, coloured point by point.

const PAINT = {
  yellow: [0.95, 0.6, 0.03],
  black: [0.04, 0.04, 0.045],
  grey: [0.32, 0.33, 0.35],
  steel: [0.5, 0.52, 0.55],
  red: [0.8, 0.05, 0.04],
  white: [0.9, 0.9, 0.88],
  glass: [0.08, 0.13, 0.17],
  earth: [0.2, 0.115, 0.06],
  clay: [0.33, 0.2, 0.11],
  stone: [0.42, 0.4, 0.37],
  pipe: [0.85, 0.33, 0.06],
  blue: [0.04, 0.2, 0.55],
  tar: [0.025, 0.025, 0.03],
};

// The site's parts, in metres: u along the road the way the traffic goes
// (0 in the middle of the works), w out from the middle of the closed lane
// (+ towards the verge), y up from the road.
function site(S, rand, solid) {
  // The patch dug up: a dark cut edge, a bed of earth, and a trench.
  S.box("tar", -5.2, 5.2, 0.0, 0.025, -1.25, 1.35);
  S.box("clay", -5.0, 5.0, 0.0, 0.04, -1.05, 1.15);
  S.box("earth", -4.4, 2.4, 0.0, 0.05, -0.35, 0.5);
  for (let i = 0; i < 26; i++) {
    const r = 0.05 + rand() * 0.1;
    S.ball(rand() < 0.5 ? "stone" : "clay", -4.8 + rand() * 9.6, 0.04 + r * 0.4, -1 + rand() * 2.1, r, 3, 5);
  }

  // The heap it has dug out, and a smaller one of gravel.
  const heap = (name, u, w, r, h, n) => {
    const at = (k, f) => {
      const a = (k / n) * Math.PI * 2;
      const q = r * f * (0.85 + 0.3 * Math.abs(Math.sin(k * 2.7 + u)));
      return [u + Math.cos(a) * q, f > 0.8 ? 0 : h * (f > 0.4 ? 0.55 : 0.92), w + Math.sin(a) * q * 0.8];
    };
    for (let k = 0; k < n; k++) {
      const out = [Math.cos(((k + 0.5) / n) * Math.PI * 2), 0.6, Math.sin(((k + 0.5) / n) * Math.PI * 2)];
      for (const [f, g] of [[1, 0.6], [0.6, 0.2]]) {
        S.tri(name, at(k, f), at(k + 1, f), at(k, g), out);
        S.tri(name, at(k + 1, f), at(k + 1, g), at(k, g), out);
      }
      S.tri(name, at(k, 0.2), at(k + 1, 0.2), [u, h, w], [0, 1, 0]);
    }
  };
  heap("earth", 8.4, 0.15, 1.75, 1.15, 11);
  heap("stone", 12.2, 0.35, 1.2, 0.7, 9);
  solid(8.4, 0.15, 1.2);
  solid(12.2, 0.35, 0.8);

  // Pipes, stacked on two battens.
  for (const u of [15.2, 18.2]) S.box("clay", u, u + 0.12, 0, 0.09, -0.6, 1.1);
  for (const [w, y] of [[-0.35, 0], [0.05, 0], [0.45, 0], [0.85, 0], [-0.15, 1], [0.25, 1], [0.65, 1], [0.05, 2], [0.45, 2]]) {
    const r = 0.2;
    const c = 0.09 + r + y * r * 1.73;
    S.lathe("pipe", 16.8, c, w, [[-2.2, r], [2.2, r]], { axis: "x", sides: 10 });
    for (const e of [-2.2, 2.2]) S.lathe("black", 16.8, c, w, [[e, 0.17], [e + 0.004 * Math.sign(e), 0]], { axis: "x", sides: 10, smooth: false });
  }
  for (const u of [15.2, 16.8, 18.4]) solid(u, 0.25, 0.7);

  // The toilet: a blue cabin with a white roof.
  S.box("blue", 22, 23.15, 0.12, 2.15, -0.35, 0.8);
  S.box("grey", 21.95, 23.2, 0, 0.12, -0.4, 0.85);
  S.box("white", 21.93, 23.22, 2.15, 2.24, -0.42, 0.87);
  S.box("white", 22.1, 23.05, 2.24, 2.36, -0.25, 0.7);
  S.box("white", 22.22, 22.93, 0.25, 2.0, -0.375, -0.35); // the door, towards the road
  S.box("blue", 22.27, 22.88, 0.3, 1.95, -0.385, -0.37);
  S.box("white", 22.42, 22.73, 1.5, 1.8, -0.395, -0.38);
  S.box("black", 22.8, 22.85, 1.05, 1.25, -0.41, -0.38);
  solid(22.6, 0.22, 0.75);

  digger(S, -1.4, 0.1);
  solid(-1.4, 0.1, 1.15);
  solid(-3.4, 0.1, 0.5);
}

// A mini digger at (u, w), its arm reaching back along the trench.
function digger(S, u, w) {
  // Tracks: long and rounded, with their wheels showing.
  for (const s of [-1, 1]) {
    const a = w + s * 0.62;
    const [w0, w1] = [a - 0.17, a + 0.17];
    S.box("black", u - 0.75, u + 0.75, 0.05, 0.5, w0, w1);
    for (const e of [-1, 1]) S.lathe("black", u + e * 0.75, 0.275, a, [[-0.17, 0], [-0.17, 0.225], [0.17, 0.225], [0.17, 0]], { axis: "z", sides: 12, smooth: false });
    for (const k of [-0.75, -0.38, 0, 0.38, 0.75]) S.lathe("grey", u + k, 0.26, a + s * 0.172, [[0, Math.abs(k) > 0.7 ? 0.15 : 0.1], [0.02 * s, 0]], { axis: "z", sides: 9, smooth: false });
    // Its treads, standing a little proud.
    for (let k = -5; k <= 5; k++) S.box("grey", u + k * 0.15 - 0.03, u + k * 0.15 + 0.03, 0.5, 0.52, w0, w1);
  }
  S.box("grey", u - 0.4, u + 0.4, 0.28, 0.55, w - 0.45, w + 0.45);
  S.lathe("black", u, 0, w, [[0.5, 0.4], [0.66, 0.4]], { sides: 14 });
  // The dozer blade, at the far end.
  S.box("yellow", u + 1.1, u + 1.18, 0.06, 0.42, w - 0.8, w + 0.8);
  for (const s of [-0.35, 0.35]) S.bar("black", [u + 0.4, 0.35, w + s], [u + 1.1, 0.22, w + s], 0.05);

  // The body, with a rounded back full of engine.
  S.box("yellow", u - 0.72, u + 0.5, 0.66, 0.92, w - 0.72, w + 0.72);
  S.lathe("yellow", u + 0.5, 0, w, [[0.66, 0.72], [1.32, 0.7], [1.42, 0.6], [1.421, 0]], { sides: 12, from: -0.25, to: 0.25, smooth: false });
  S.box("yellow", u + 0.1, u + 0.5, 0.9, 1.42, w - 0.7, w + 0.7);
  for (let k = 0; k < 4; k++) S.box("black", u + 0.2, u + 0.45, 1.0 + k * 0.09, 1.04 + k * 0.09, w - 0.715, w - 0.7);
  S.box("black", u - 0.72, u + 1.1, 0.74, 0.8, w - 0.728, w - 0.72);
  S.lathe("black", u + 0.75, 0, w + 0.4, [[1.42, 0.04], [1.75, 0.04]], { sides: 7 });

  // The cab: posts, dark glass, a yellow roof with a lamp on it.
  const [c0, c1, d0, d1] = [u - 0.7, u + 0.12, w - 0.08, w + 0.7];
  S.box("glass", c0 + 0.03, c1 - 0.03, 0.92, 2.2, d0 + 0.03, d1 - 0.03);
  for (const a of [c0, c1 - 0.07]) for (const b of [d0, d1 - 0.07]) S.box("black", a, a + 0.07, 0.92, 2.2, b, b + 0.07);
  for (const b of [d0, d1 - 0.07]) S.box("black", c0, c1, 1.38, 1.43, b, b + 0.07);
  S.box("yellow", c0 - 0.08, c1 + 0.06, 2.2, 2.3, d0 - 0.06, d1 + 0.06);

  // The arm: boom up, stick down, and a bucket in the trench. Its silver
  // pistons alongside.
  const b = w - 0.35;
  const foot = [u - 0.7, 0.95, b];
  const knee = [u - 1.7, 2.35, b];
  const elbow = [u - 2.45, 2.2, b];
  const wrist = [u - 3.0, 0.75, b];
  S.box("yellow", u - 0.85, u - 0.6, 0.7, 1.1, b - 0.17, b + 0.17);
  S.bar("yellow", foot, knee, 0.16, 0.15);
  S.bar("yellow", knee, elbow, 0.15, 0.13);
  S.bar("yellow", [u - 2.3, 2.45, b], wrist, 0.13, 0.09);
  for (const p of [foot, knee, elbow, wrist]) S.lathe("black", p[0], p[1], p[2], [[-0.16, 0], [-0.16, 0.07], [0.16, 0.07], [0.16, 0]], { axis: "z", sides: 8, smooth: false });
  S.bar("steel", [u - 0.95, 0.85, b], [u - 1.5, 1.72, b], 0.035, 0.035, 6);
  S.bar("black", [u - 0.85, 0.8, b], [u - 1.2, 1.28, b], 0.055, 0.055, 6);
  S.bar("steel", [u - 1.75, 2.62, b], [u - 2.28, 2.52, b], 0.03, 0.03, 6);
  S.bar("black", [u - 1.45, 2.4, b], [u - 1.85, 2.62, b], 0.05, 0.05, 6);
  // The bucket: a scoop open towards the digger, with teeth.
  const bx = wrist[0];
  const scoop = [[0.05, 0.78], [-0.25, 0.62], [-0.32, 0.34], [-0.12, 0.12], [0.22, 0.1]];
  for (let k = 0; k + 1 < scoop.length; k++) {
    const [p, q] = [scoop[k], scoop[k + 1]];
    for (const s of [0, 0.02]) S.quad("grey", [bx + p[0] + s, p[1], b - 0.26], [bx + q[0] + s, q[1], b - 0.26], [bx + q[0] + s, q[1], b + 0.26], [bx + p[0] + s, p[1], b + 0.26], s ? [0.8, 0.6, 0] : [-0.8, -0.6, 0]);
    for (const s of [-1, 1]) S.tri("grey", [bx + p[0], p[1], b + s * 0.26], [bx + q[0], q[1], b + s * 0.26], [bx + 0.1, 0.45, b + s * 0.26], [0, 0, s]);
  }
  for (let k = 0; k < 4; k++) S.bar("steel", [bx + 0.2, 0.1, b - 0.21 + k * 0.14], [bx + 0.36, 0.08, b - 0.21 + k * 0.14], 0.03, 0.012);
}

// A red and white barrier across the lane or along it, on two feet, from
// (u0, w0) to (u1, w1), with a lamp at each end.
function barrier(S, u0, w0, u1, w1, lamp, solid) {
  const len = Math.hypot(u1 - u0, w1 - w0);
  const [du, dw] = [(u1 - u0) / len, (w1 - w0) / len];
  const n = Math.round(len / 0.3);
  const at = (a, y, o) => [u0 + du * a - dw * o, y, w0 + dw * a + du * o];
  const slab = (name, a0, a1, y0, y1, t) => {
    for (const s of [-1, 1]) S.quad(name, at(a0, y0, s * t), at(a1, y0, s * t), at(a1, y1, s * t), at(a0, y1, s * t), [-dw * s, 0, du * s]);
    S.quad(name, at(a0, y1, -t), at(a1, y1, -t), at(a1, y1, t), at(a0, y1, t), [0, 1, 0]);
    for (const [a, s] of [[a0, -1], [a1, 1]]) S.quad(name, at(a, y0, -t), at(a, y0, t), at(a, y1, t), at(a, y1, -t), [du * s, 0, dw * s]);
  };
  for (let k = 0; k < n; k++) {
    slab(k % 2 ? "white" : "red", (len * k) / n, (len * (k + 1)) / n, 0.72, 0.98, 0.03);
    slab(k % 2 ? "red" : "white", (len * k) / n, (len * (k + 1)) / n, 0.3, 0.42, 0.025);
  }
  for (const a of [0.12, len - 0.12]) {
    slab("white", a - 0.04, a + 0.04, 0.06, 0.98, 0.035);
    slab("black", a - 0.07, a + 0.07, 0, 0.07, 0.28);
    const [x, , z] = at(a, 0, 0);
    S.lathe("black", x, 0, z, [[0.98, 0.05], [1.03, 0.07], [1.05, 0.07]], { sides: 8 });
    lamp(x, 1.13, z);
  }
  const m = Math.ceil(len / 0.7);
  for (let k = 0; k <= m; k++) solid(u0 + du * len * (k / m), w0 + dw * len * (k / m), 0.15);
}

// Builds every country works site: { sites: a mesh for each, lamps: all the
// barriers' amber lamps, boards: where the blue arrow boards hang }.
// `place(zone, u, y, w)` turns a spot at a site into [x, y, z] and
// `turn(zone, u, y, w)` a direction there.
export function buildSites(scene, zones, place, turn, solid) {
  const sites = [];
  const lamps = new Solids();
  const boards = [];
  zones.forEach((z, i) => {
    const all = new GeometryBuilder();
    const colours = [];
    const S = new Solids((u, y, w) => place(z, u, y, w), (u, y, w) => turn(z, u, y, w));
    const rand = mulberry32(90 + i);
    const hit = (u, w, r) => {
      const p = place(z, u, 0, w);
      solid(p[0], p[2], r, p[1] - 2, p[1] + 2.3);
    };
    site(S, rand, hit);
    const L = new Solids(S.P, S.N);
    const lamp = (u, y, w) => L.lathe("lamp", u, y, w, [[-0.08, 0.02], [-0.06, 0.085], [0.03, 0.085], [0.08, 0.04], [0.081, 0]], { sides: 9 });
    // One across the front of the works, one across the end, and a row along the traffic's side.
    barrier(S, -9.2, -1.35, -9.2, 1.45, lamp, hit);
    barrier(S, 24.8, 1.45, 24.8, -1.35, lamp, hit);
    for (let u = -8.6; u < 5.5; u += 2.9) barrier(S, u, -1.55, u + 2.4, -1.55, lamp, hit);
    boards.push({ zone: z, u: -9.27, y: 1.2, w: 0 });
    for (const [name, g] of Object.entries(S.parts)) {
      const base = all.vertexCount;
      for (const [to, from] of [[all.positions, g.positions], [all.normals, g.normals], [all.uvs, g.uvs]]) for (const v of from) to.push(v);
      for (const k of g.indices) all.indices.push(base + k);
      for (let k = 0; k < g.vertexCount; k++) colours.push(...PAINT[name], 1);
    }
    all.extra = { name: "color", stride: 4, data: new Float32Array(colours) };
    sites.push(all.toMesh(`worksSite${i}`, scene));
    const g = L.part("lamp");
    const into = lamps.part("lamp");
    const base = into.vertexCount;
    for (const key of ["positions", "normals", "uvs"]) for (const v of g[key]) into[key].push(v);
    for (const k of g.indices) into.indices.push(base + k);
  });
  return { sites, lamps: lamps.part("lamp").toMesh("worksLamps", scene), boards };
}
