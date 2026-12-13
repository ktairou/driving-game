import { DynamicTexture, Texture } from "@babylonjs/core";
import { ISLANDS } from "./layout.js";
import { plainMaterial, rgb, surfaceMaterial } from "./materials.js";
import { Solids } from "./solids.js";
import { createNoise2D } from "../noise.js";
import { GeometryBuilder, cross, normalize, sub } from "../geom.js";

// Famous places from all over the world, built in code (layout.js landmarks
// of type "wonder"). Each is drawn in its own space: its middle at 0, 0, the
// ground at y = 0 and its front facing -z, then turned to face the nearest
// road and stood on the level ground there.

const TAU = Math.PI * 2;

// Which way each one faces, and keeping trees off them (before the ground and
// the trees are made).
export function planWonders(world) {
  for (const isl of ISLANDS) {
    for (const lm of isl.landmarks) {
      if (lm.type !== "wonder") continue;
      const { road, index } = world.network.nearest(lm.x, lm.z);
      const [x, z] = road.points[index];
      lm.yaw ??= Math.atan2(lm.x - x, lm.z - z) + (lm.turn ?? 0);
      (world.clearAreas ??= []).push({ x: lm.x, z: lm.z, r: (lm.clear ?? lm.base / 2) + 4 });
    }
  }
}

// ---------- Materials ----------
function picture(scene, name, w, h, draw) {
  const t = new DynamicTexture(name, { width: w, height: h }, scene, true, Texture.TRILINEAR_SAMPLINGMODE);
  t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE;
  t.anisotropicFilteringLevel = 4;
  draw(t.getContext(), w, h);
  t.update();
  return t;
}

function wonderMaterials(scene) {
  // Floodlit after dark: a soft glow of its own colour (nightlights.js turns it up).
  const lit = (m, css) => {
    m.emissiveTexture = picture(scene, `${m.name}Glow`, 8, 8, (g) => {
      g.fillStyle = css;
      g.fillRect(0, 0, 8, 8);
    });
    m.emissiveColor = rgb(0, 0, 0);
    m.metadata = { windows: true };
    return m;
  };
  const plain = (name, c, opts, glow) => {
    const m = plainMaterial(scene, `wonder_${name}`, rgb(...c), opts);
    return glow ? lit(m, glow) : m;
  };
  const patterned = (name, draw, opts, glow) => {
    const m = plain(name, [1, 1, 1], opts);
    m.albedoTexture = picture(scene, `wonder_${name}Tex`, 256, 256, draw);
    if (glow === true) {
      m.emissiveTexture = m.albedoTexture;
      m.emissiveColor = rgb(0, 0, 0);
      m.metadata = { windows: true };
    }
    return typeof glow === "string" ? lit(m, glow) : m;
  };
  const textured = (name, set, tint, glow) => {
    const m = surfaceMaterial(scene, `wonder_${name}`, set, { tint: rgb(...tint) });
    return glow ? lit(m, glow) : m;
  };
  // Slanting stripes and zigzags, as on St Basil's domes.
  const swirl = (a, b, n) => (g, w, h) => {
    g.fillStyle = a;
    g.fillRect(0, 0, w, h);
    g.fillStyle = b;
    for (let k = -n; k < n * 2; k++) {
      g.beginPath();
      g.moveTo((k * w) / n, h);
      g.lineTo(((k + 0.5) * w) / n, h);
      g.lineTo(((k + 0.5) * w) / n + w / 2, 0);
      g.lineTo((k * w) / n + w / 2, 0);
      g.fill();
    }
  };
  const zigzag = (a, b, n) => (g, w, h) => {
    g.fillStyle = a;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = b;
    g.lineWidth = h / n / 2.2;
    for (let r = -1; r <= n; r++) {
      g.beginPath();
      for (let k = 0; k <= 16; k++) g.lineTo((k * w) / 16, (r * h) / n + (k % 2 ? h / n / 1.5 : 0));
      g.stroke();
    }
  };
  const marble = (g, w, h) => {
    g.fillStyle = "#f4f1ea";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "rgba(120,110,100,0.28)";
    g.lineWidth = 1.5;
    // Big blocks, each a shade of its own.
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 4; c++) {
        const x = ((c + (r % 2) / 2) * w) / 4;
        g.fillStyle = `rgba(150,135,115,${((r * 7 + c * 13) % 5) * 0.022})`;
        g.fillRect(x, (r * h) / 8, w / 4, h / 8);
        g.strokeRect(x, (r * h) / 8, w / 4, h / 8);
      }
    }
  };
  const floors = (g, w, h) => {
    // Floors of glass with bright steel fins.
    g.fillStyle = "#5b7c92";
    g.fillRect(0, 0, w, h);
    for (let r = 0; r < 8; r++) {
      g.fillStyle = "#33506a";
      g.fillRect(0, ((r + 1) * h) / 8 - 7, w, 7);
      g.fillStyle = "#7fa0b4";
      g.fillRect(0, (r * h) / 8, w, 3);
    }
    g.fillStyle = "#b9c7d0";
    for (let c = 0; c < 8; c++) g.fillRect((c * w) / 8, 0, 5, h);
  };
  return {
    marble: patterned("marble", marble, { roughness: 0.45 }),
    marbleLit: patterned("marbleLit", marble, { roughness: 0.45 }, "#5a5348"),
    inlay: plain("inlay", [0.2, 0.13, 0.09], { roughness: 0.5 }),
    shade: plain("shade", [0.05, 0.045, 0.05], { roughness: 0.9 }),
    gold: plain("gold", [0.95, 0.66, 0.2], { metallic: 0.9, roughness: 0.25 }, "#5a3a08"),
    water: plain("water", [0.03, 0.16, 0.2], { roughness: 0.06 }),
    cream: textured("cream", "plaster", [1.0, 0.9, 0.72]),
    travertine: textured("travertine", "plaster", [1.5, 1.28, 0.98], "#4a331a"),
    travertineDark: textured("travertineDark", "plaster", [0.7, 0.56, 0.42], "#2a1b0a"),
    stone: textured("stone", "plaster", [1.5, 1.4, 1.2], "#3f3520"),
    sand: textured("sand", "sand", [1.0, 0.92, 0.8]),
    paving: textured("paving", "pavers", [0.95, 0.9, 0.85]),
    grass: textured("grass", "grass", [0.9, 1.1, 0.7]),
    tiles: plain("tiles", [0.93, 0.92, 0.88], { roughness: 0.22 }, "#4c4c52"),
    podium: plain("podium", [0.62, 0.47, 0.4], { roughness: 0.8 }),
    glass: plain("glass", [0.05, 0.08, 0.1], { metallic: 0.4, roughness: 0.1 }, "#c98a3e"),
    tower: patterned("tower", floors, { metallic: 0.35, roughness: 0.25 }, true),
    steel: plain("steel", [0.75, 0.79, 0.83], { metallic: 0.7, roughness: 0.3 }, "#39404a"),
    redBrick: textured("redBrick", "brick", [1.15, 0.5, 0.38], "#4a1c10"),
    white: plain("white", [0.92, 0.9, 0.86], { roughness: 0.6 }, "#4a4640"),
    green: plain("green", [0.03, 0.2, 0.11], { roughness: 0.8 }, "#0c2a1a"),
    onionBlue: patterned("onionBlue", swirl("#f3f0e6", "#2456b8", 8), { roughness: 0.35 }, true),
    onionGreen: patterned("onionGreen", swirl("#f2c230", "#12803f", 8), { roughness: 0.35 }, true),
    onionRed: patterned("onionRed", zigzag("#b8201c", "#f4efe4", 4), { roughness: 0.35 }, true),
    onionTeal: patterned("onionTeal", zigzag("#117a74", "#f3c648", 4), { roughness: 0.35 }, true),
    soapstone: textured("soapstone", "plaster", [1.15, 1.2, 1.15], "#666a64"),
    cypress: plain("cypress", [0.035, 0.11, 0.035], { roughness: 0.95 }),
    lava: textured("lava", "plaster", [0.8, 0.78, 0.74]),
    granite: textured("granite", "plaster", [1.15, 1.1, 1.02]),
  };
}

// ---------- Shared shapes ----------
// The four sides of a square thing: which way each faces.
const SIDES = [[1, 0], [0, 1], [-1, 0], [0, -1]];

// An onion dome of radius r standing at (x, y, z), `h` tall, with a spike.
const ONION = [[0, 0.8], [0.07, 0.93], [0.17, 1], [0.3, 0.97], [0.43, 0.82], [0.55, 0.58], [0.66, 0.36], [0.78, 0.19], [0.9, 0.08], [1, 0.03]];
function onion(s, mat, x, y, z, r, h, sides = 16) {
  const t = s.tile;
  s.tile = h; // (its picture goes once from bottom to top)
  s.lathe(mat, x, y, z, ONION.map(([a, b]) => [a * h, b * r]), { sides });
  s.tile = t;
  s.post("gold", x, z, y + h * 0.96, y + h * 1.32, r * 0.05, r * 0.02, 5);
  s.ball("gold", x, y + h * 1.06, z, r * 0.1, 4, 6);
}

// The outline of an arched opening, from its left foot over the top to its
// right foot: [u, v] about its middle. `point` 0 is round, more is pointed.
function archLine(w, spring, point = 0, n = 5) {
  const out = [[-w / 2, 0]];
  const rise = (w / 2) * (1 + point * 0.45);
  for (let i = 0; i <= n * 2; i++) {
    const a = Math.PI * (1 - i / (n * 2));
    const u = (Math.cos(a) * w) / 2;
    const v = Math.sin(a);
    // (Pointed: straighter sides, meeting in a peak.)
    out.push([u, spring + rise * (v * (1 - point * 0.35) + point * 0.35 * (1 - Math.abs((2 * u) / w)))]);
  }
  out.push([w / 2, 0]);
  return out;
}

// A flat arched shape (a door, a window): `map(u, v)` gives each point.
function archShape(s, mat, map, line, n = null) {
  for (let i = 1; i < line.length - 2; i++) s.quad(mat, map(line[i][0], 0), map(line[i + 1][0], 0), map(...line[i + 1]), map(...line[i]), n);
}

// A wall with an arched opening right through it. `map(u, v, d)` gives the
// point u along, v up and d deep into the wall, which faces out at d = 0.
function archBay(s, mat, inner, map, u0, u1, v0, v1, w, spring, depth, { point = 0, n = 5, back = null, behind = true } = {}) {
  const mid = (u0 + u1) / 2;
  const line = archLine(w, spring, point, n).map(([u, v]) => [mid + u, v0 + v]);
  // A piece facing towards `to` (a point off its face).
  const piece = (m, a, b, c, e, to) => {
    const w = cross(sub(b, a), sub(c, a));
    const l = Math.hypot(...w) || 1;
    const way = sub(to, a);
    const k = (w[0] * way[0] + w[1] * way[1] + w[2] * way[2] < 0 ? -1 : 1) / l;
    s.quad(m, a, b, c, e, w.map((x) => x * k));
  };
  const face = (d, flip) => {
    const to = map(mid, v0, d + (flip ? 5 : -5));
    const q = (a, b, c, e) => piece(mat, map(...a, d), map(...b, d), map(...c, d), map(...e, d), to);
    q([u0, v0], [line[0][0], v0], [line[0][0], v1], [u0, v1]);
    q([line.at(-1)[0], v0], [u1, v0], [u1, v1], [line.at(-1)[0], v1]);
    for (let i = 1; i < line.length - 2; i++) q(line[i], line[i + 1], [line[i + 1][0], v1], [line[i][0], v1]);
  };
  face(0, false);
  if (behind) face(depth, true);
  // The inside of the arch.
  for (let i = 0; i < line.length - 1; i++) piece(inner, map(...line[i + 1], 0), map(...line[i], 0), map(...line[i], depth), map(...line[i + 1], depth), map(mid, v0 + spring * 0.5 + 0.01, depth / 2));
  if (back) for (let i = 1; i < line.length - 2; i++) piece(back, map(line[i][0], v0, depth), map(line[i + 1][0], v0, depth), map(...line[i + 1], depth), map(...line[i], depth), map(mid, v0, 0));
}

// ---------- The wonders ----------
function tajMahal(s, solid) {
  // A reflecting pool between two paths, with clipped trees.
  s.box("paving", -15, 15, -0.6, 0.18, -92, -40);
  s.box("marble", -5.6, 5.6, 0, 0.5, -90, -44);
  s.quad("water", [-4.6, 0.52, -89], [4.6, 0.52, -89], [4.6, 0.52, -45], [-4.6, 0.52, -45], [0, 1, 0]);
  for (let z = -87; z < -42; z += 7) for (const x of [-9, 9]) s.lathe("cypress", x, 0.15, z, [[0, 0.5], [0.5, 1.05], [2.6, 0.85], [5.2, 0.05]], { sides: 7 });
  // The great white terrace, with steps up the front and arches round it.
  s.box("marble", -37, 37, -1, 5, -37, 37);
  s.box("marble", -37.5, 37.5, 4.6, 5.2, -37.5, 37.5, "");
  for (let k = 0; k < 8; k++) s.box("marble", -4, 4, 0, 5 - k * 0.62, -37.5 - (k + 1) * 0.7, -37.5 - k * 0.7);
  for (const [a, b] of SIDES) {
    for (let k = -9; k <= 9; k++) {
      if (b === -1 && Math.abs(k) < 2) continue;
      archShape(s, "cream", (u, v) => (a ? [a * 37.08, 0.8 + v, k * 3.8 + u] : [k * 3.8 + u, 0.8 + v, b * 37.08]), archLine(2.6, 2.2, 0.8, 3), [a, 0, b]);
    }
  }
  // The building: a square with its corners cut off; a deep porch in each
  // side, and two floors of arches either side of it and on the corners.
  const y = 5.2;
  const R = 21.5;
  const C = 13; // where the corners are cut
  for (let k = 0; k < 4; k++) {
    const c = Math.cos((k * Math.PI) / 2);
    const t = Math.sin((k * Math.PI) / 2);
    const turn = (u, v, d) => [u * c - (-R + d) * t, y + v, u * t + (-R + d) * c];
    const porch = (u, v, d) => turn(u, v, d - 1.2); // (standing proud, and taller than the rest)
    archBay(s, "marbleLit", "cream", porch, -8.2, 8.2, 0, 26, 10.6, 13, 5, { point: 1, n: 6, back: "cream", behind: false });
    for (const u of [-8.2, 8.2]) {
      const n = [c * Math.sign(u), 0, t * Math.sign(u)];
      s.quad("marbleLit", porch(u, 0, 0), porch(u, 0, 4), porch(u, 26, 4), porch(u, 26, 0), n);
      s.quad("inlay", porch(u * 0.866 - 0.25, 0.4, -0.04), porch(u * 0.866 + 0.25, 0.4, -0.04), porch(u * 0.866 + 0.25, 24.6, -0.04), porch(u * 0.866 - 0.25, 24.6, -0.04), [t, 0, -c]);
      const p = porch(u, 0, 0);
      s.post("marbleLit", p[0], p[2], y, y + 29, 0.5, 0.4, 6);
      s.ball("marbleLit", p[0], y + 29.6, p[2], 0.75, 4, 6);
    }
    s.quad("marbleLit", porch(-8.2, 26, 0), porch(8.2, 26, 0), porch(8.2, 26, 4), porch(-8.2, 26, 4), [0, 1, 0]);
    s.quad("marbleLit", porch(8.2, 20, 4), porch(-8.2, 20, 4), porch(-8.2, 26, 4), porch(8.2, 26, 4), [-t, 0, c]);
    s.quad("inlay", porch(-7.35, 24.1, -0.04), porch(7.35, 24.1, -0.04), porch(7.35, 24.6, -0.04), porch(-7.35, 24.6, -0.04), [t, 0, -c]);
    archShape(s, "shade", (u, v) => porch(u, v, 4.9), archLine(4.4, 5.5, 1, 4), [t, 0, -c]);
    const L = Math.hypot(R - C, R - C);
    // The cut corner, between this side and the next.
    const corner = (u, v, d) => {
      const m = (R + C) / 2 - d * Math.SQRT1_2;
      const lx = m + u * Math.SQRT1_2;
      const lz = -m + u * Math.SQRT1_2;
      return [lx * c - lz * t, y + v, lx * t + lz * c];
    };
    for (const f of [0, 10.5]) {
      for (const u0 of [-C, 8.2]) archBay(s, "marbleLit", "cream", turn, u0, u0 + C - 8.2, f, f + 10.5, 3.1, 5.2, 2, { point: 1, n: 4, back: "shade", behind: false });
      archBay(s, "marbleLit", "cream", corner, -L / 2, L / 2, f, f + 10.5, 4.4, 5, 2.4, { point: 1, n: 4, back: "shade", behind: false });
    }
  }
  const roof = [[-C, -R], [C, -R], [R, -C], [R, C], [C, R], [-C, R], [-R, C], [-R, -C]];
  roof.forEach((a, k) => {
    const b = roof[(k + 1) % 8];
    s.tri("marble", [0, y + 21, 0], [a[0], y + 21, a[1]], [b[0], y + 21, b[1]], [0, 1, 0]);
    s.bar("marbleLit", [a[0], y + 21.3, a[1]], [b[0], y + 21.3, b[1]], 0.75);
  });
  // The great dome on its drum, four little ones round it.
  s.lathe("marbleLit", 0, 0, 0, [[y + 21, 10.2], [y + 28, 10.2], [y + 28.4, 10.9], [y + 29.4, 10.9]], { sides: 28, smooth: false });
  onion(s, "marbleLit", 0, y + 29.2, 0, 13, 25, 28);
  for (const x of [-13.5, 13.5]) {
    for (const z of [-13.5, 13.5]) {
      for (let k = 0; k < 8; k++) s.post("marbleLit", x + Math.cos((k / 8) * TAU) * 3, z + Math.sin((k / 8) * TAU) * 3, y + 21, y + 26.5, 0.32, 0.32, 5);
      s.lathe("marbleLit", x, y + 26.4, z, [[0, 3.1], [0.01, 4.2], [0.35, 4.2], [0.5, 3.3]], { sides: 12, smooth: false });
      onion(s, "marbleLit", x, y + 26.8, z, 3.5, 6.2, 12);
    }
  }
  // Four tall minarets, each with balconies.
  for (const x of [-34, 34]) {
    for (const z of [-34, 34]) {
      s.lathe("marbleLit", x, 4.5, z, [[0, 2.7], [13, 2.4], [13.2, 3.5], [13.8, 3.5], [13.9, 2.3], [25, 2.05], [25.2, 3.1], [25.8, 3.1], [25.9, 1.95], [35, 1.7], [35.2, 2.7], [35.9, 2.7]], { sides: 12, smooth: false });
      for (let k = 0; k < 6; k++) s.post("marbleLit", x + Math.cos((k / 6) * TAU) * 1.6, z + Math.sin((k / 6) * TAU) * 1.6, 40.3, 43.4, 0.2, 0.2, 4);
      onion(s, "marbleLit", x, 43.3, z, 2.1, 3.6, 12);
    }
  }
  solid.box(0, 0, 37.5, 37.5);
  solid.box(0, -67, 5.6, 23);
}

function colosseum(s, solid) {
  const A = 39;
  const B = 32;
  const BAYS = 40;
  // A wall round the oval: the point u bays round, v up and d further in.
  const oval = (a, b) => (u, v, d) => {
    const t = (u / BAYS) * TAU;
    return [Math.cos(t) * (a - d), v, Math.sin(t) * (b - d)];
  };
  const outer = oval(A, B);
  const inner = oval(A - 7, B - 7);
  const bay = (map, k, v0, v1, wide, spring, depth) => {
    const [p, q] = [map(k, 0, 0), map(k + 1, 0, 0)];
    const len = Math.hypot(p[0] - q[0], p[2] - q[2]);
    archBay(s, "travertine", "travertineDark", (u, v, d) => map(k + 1 - u / len, v, d), 0, len, v0, v1, len * wide, spring, depth, { n: 4 });
  };
  s.disc("paving", 0, 0.16, 0, 46, 39.5, 40, 0.8);
  for (let k = 0; k < BAYS; k++) {
    // The tall outer wall still stands round most of one side; the rest fell long ago.
    const tall = k >= 2 && k <= 25;
    const out = (d) => [Math.cos(((k + 0.5) / BAYS) * TAU) * d, 0, Math.sin(((k + 0.5) / BAYS) * TAU) * d];
    if (tall || k === 1 || k === 26) {
      for (const [f, v0, v1] of [[0, 0, 8], [1, 8, 15], [2, 15, 22]]) {
        if (!tall && f > 0) continue;
        bay(outer, k, v0, v1, 0.58, (v1 - v0) * 0.46, 2.4);
        // Half columns between the arches, and a ledge over them.
        const p = outer(k, 0, -0.15);
        s.lathe("travertine", p[0], 0, p[2], [[v0, 0.62], [v0 + 0.5, 0.62], [v0 + 0.6, 0.42], [v1 - 0.9, 0.38], [v1 - 0.8, 0.6], [v1 - 0.3, 0.6]], { sides: 6, smooth: false });
        s.quad("travertine", outer(k + 1, v1 - 0.35, -0.75), outer(k, v1 - 0.35, -0.75), outer(k, v1 + 0.15, -0.75), outer(k + 1, v1 + 0.15, -0.75), out(1));
        s.quad("travertine", outer(k + 1, v1 + 0.15, -0.75), outer(k, v1 + 0.15, -0.75), outer(k, v1 + 0.15, 0.4), outer(k + 1, v1 + 0.15, 0.4), [0, 1, 0]);
      }
    }
    if (tall) {
      // The top storey: plain, with small windows, crumbling at the end.
      const top = k === 25 ? 25 : k === 24 ? 27 : 29.5;
      s.quad("travertine", outer(k + 1, 22, 0), outer(k, 22, 0), outer(k, top, 0), outer(k + 1, top, 0), out(1));
      s.quad("travertineDark", outer(k, 22, 2.4), outer(k + 1, 22, 2.4), outer(k + 1, top, 2.4), outer(k, top, 2.4), out(-1));
      s.quad("travertine", outer(k + 1, top, 0), outer(k, top, 0), outer(k, top, 2.4), outer(k + 1, top, 2.4), [0, 1, 0]);
      if (k % 2 === 0) s.quad("shade", outer(k + 0.64, 24, -0.05), outer(k + 0.36, 24, -0.05), outer(k + 0.36, 25.8, -0.05), outer(k + 0.64, 25.8, -0.05), out(1));
      // The passage between the walls is roofed over.
      s.quad("travertineDark", outer(k + 1, 15, 2.4), outer(k, 15, 2.4), inner(k, 13.5, 0), inner(k + 1, 13.5, 0), [0, 1, 0]);
    }
    if (k === 2 || k === 25) {
      // The broken ends of the tall wall.
      const e = k === 2 ? 2 : 26;
      const t = (e / BAYS) * TAU;
      const n = k === 2 ? [Math.sin(t), 0, -Math.cos(t)] : [-Math.sin(t), 0, Math.cos(t)];
      s.quad("travertine", outer(e, 0, 0), outer(e, 0, 2.4), outer(e, k === 2 ? 29.5 : 25, 2.4), outer(e, k === 2 ? 29.5 : 25, 0), n);
    }
    // The ring inside it: all round, two storeys, worn down unevenly.
    const top = 14.5 + [0, 1.2, 0.4, 1.8, 0.9][k % 5] + (tall ? 3 : 0);
    bay(inner, k, 0, 7.6, 0.55, 3.7, 2);
    bay(inner, k, 7.6, top, 0.5, 3, 2);
    s.quad("travertine", inner(k + 1, top, 0), inner(k, top, 0), inner(k, top, 2), inner(k + 1, top, 2), [0, 1, 0]);
    for (const [e, way] of [[k, 1], [k + 1, -1]]) {
      const t = (e / BAYS) * TAU;
      s.quad("travertine", inner(e, 12, 0), inner(e, 12, 2), inner(e, top, 2), inner(e, top, 0), [Math.sin(t) * way, 0, -Math.cos(t) * way]);
    }
    // Rows of seats going down to the arena.
    for (let r = 0; r < 6; r++) {
      const v = 12.4 - r * 2;
      const [d0, d1] = [2 + r * 2, 4 + r * 2];
      s.quad(r % 2 ? "travertineDark" : "stone", inner(k + 1, v, d0), inner(k, v, d0), inner(k, v, d1), inner(k + 1, v, d1), [0, 1, 0]);
      s.quad("travertineDark", inner(k, v, d1), inner(k + 1, v, d1), inner(k + 1, v - 2, d1), inner(k, v - 2, d1), out(-1));
    }
    if (k % 2 === 0) {
      const p = outer(k, 0, 1);
      solid.circle(p[0], p[2], 3.8);
    }
  }
  s.disc("sand", 0, 0.5, 0, A - 20.5, B - 20.5);
}

function leaningTower(s, solid) {
  s.disc("grass", 0, 0.13, 0, 32, 32, 32, 0.8);
  s.disc("paving", 0, 0.21, 0, 15, 15, 28);
  // It leans: everything from its foot up is tipped over a little.
  const c = Math.cos((5.2 * Math.PI) / 180);
  const t = Math.sin((5.2 * Math.PI) / 180);
  const [P, N] = [s.P, s.N];
  s.P = (x, y, z) => P(x * c + y * t, -x * t + y * c, z);
  s.N = (x, y, z) => N(x * c + y * t, -x * t + y * c, z);
  const R = 8.4;
  const round = (r, a0) => (u, v, d = 0) => [Math.cos(a0 - u / r) * (r - d), v, Math.sin(a0 - u / r) * (r - d)];
  // The ground floor: blind arches round a solid drum.
  s.lathe("marbleLit", 0, 0, 0, [[-1.5, R + 0.8], [0.8, R + 0.8], [0.9, R], [10, R], [10.1, R + 0.7], [10.8, R + 0.7]], { sides: 30, smooth: false });
  for (let k = 0; k < 15; k++) {
    const a = (k / 15) * TAU;
    s.post("marbleLit", Math.cos(a) * (R + 0.25), Math.sin(a) * (R + 0.25), 0.8, 8, 0.42, 0.38, 7);
    const m = a + TAU / 30;
    const on = round(R + 0.1, m);
    archShape(s, k % 5 ? "cream" : "shade", (u, v) => on(u, 1.2 + v), archLine(2.2, 5.4, 0, 4), [Math.cos(m), 0, Math.sin(m)]);
  }
  // Six open galleries: slim columns and arches round the core.
  let y = 10.8;
  for (let f = 0; f < 6; f++) {
    s.lathe("cream", 0, 0, 0, [[y, R - 2.1], [y + 6, R - 2.1]], { sides: 24 });
    const len = (TAU / 24) * R;
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * TAU;
      s.post("marbleLit", Math.cos(a) * (R - 0.25), Math.sin(a) * (R - 0.25), y, y + 3.5, 0.2, 0.18, 5);
      archBay(s, "marbleLit", "cream", round(R, a + TAU / 24), 0, len, y + 3.4, y + 5.2, len * 0.8, 0.12, 0.5, { n: 2 });
    }
    s.lathe("marbleLit", 0, 0, 0, [[y + 5.1, R - 2.1], [y + 5.11, R + 0.25], [y + 5.4, R + 0.55], [y + 6, R + 0.55], [y + 6.01, R - 2.1]], { sides: 30, smooth: false });
    y += 6;
  }
  // The bell chamber on top, narrower, with a bell in each arch.
  const r = R - 1.7;
  s.lathe("marbleLit", 0, 0, 0, [[y, r], [y + 1, r]], { sides: 24, smooth: false });
  for (let k = 0; k < 8; k++) {
    archBay(s, "marbleLit", "cream", round(r, ((k + 1) / 8) * TAU), 0, (TAU / 8) * r, y + 1, y + 6.8, 2.5, 2.6, 1, { n: 3 });
    const m = ((k + 0.5) / 8) * TAU;
    s.lathe("gold", Math.cos(m) * (r - 0.9), y + 2.9, Math.sin(m) * (r - 0.9), [[0, 0.85], [0.3, 0.6], [1.2, 0.45], [1.5, 0.1]], { sides: 8 });
  }
  s.lathe("marbleLit", 0, 0, 0, [[y + 6.8, r - 1.3], [y + 6.81, r + 0.6], [y + 7.5, r + 0.6], [y + 7.51, 0]], { sides: 24, smooth: false });
  s.bar("white", [0, y + 7.4, 0], [0, y + 13, 0], 0.1, 0.06);
  s.P = P;
  s.N = N;
  solid.circle(0, 0, R + 1.5);
}

function operaHouse(s, solid) {
  // The long stepped base.
  s.box("podium", -44, 44, -2, 4.5, -26, 36);
  s.box("podium", -46, 46, -2, 1.6, -30, 40);
  for (let k = 0; k < 9; k++) s.box("podium", -34, 34, 0, 4.5 - k * 0.5, -26 - (k + 1) * 1.5, -26 - k * 1.5);
  for (let x = -42; x <= 42; x += 4) s.quad("glass", [x - 1.5, 2.2, 36.06], [x + 1.5, 2.2, 36.06], [x + 1.5, 3.7, 36.06], [x - 1.5, 3.7, 36.06], [0, 0, 1]);
  // A roof shell: two curved sides that rise from a foot either side to a
  // ridge, which runs from low at the back up to a point leaning out over the
  // front. `dir` 1 looks to +z. Glass fills the front under it.
  const [N, M] = [12, 10];
  const shell = (cx, z, w, len, h, dir) => {
    const ridge = (t) => {
      const a = t * 1.28;
      return [0, 4.5 + h * Math.pow(Math.sin(a), 0.85) * 1.04, dir * len * (-0.62 + (1 - Math.cos(a)) + 0.42 * t)];
    };
    const pt = (side, t, k, push = 0) => {
      const r = ridge(t);
      const foot = [side * w, 4.5, dir * len * (-0.3 + 0.34 * t)];
      // (Bulging outwards between the ridge and the foot.)
      const b = Math.sin(k * Math.PI) * 0.2;
      const q = [0, 1, 2].map((i) => r[i] + (foot[i] - r[i]) * k);
      return [cx + q[0] + side * (w * b * 1.5 + push), q[1] + h * b * 0.75 + push, z + q[2] - dir * push];
    };
    for (const side of [-1, 1]) {
      // Which way the roof faces at a point: square to the two ways along it.
      const facing = (i, j) => {
        const e = 0.04;
        const [t, k] = [i / N, Math.min(0.93, Math.max(0.07, j / M))];
        const u = sub(pt(side, Math.min(1, t + e), k), pt(side, Math.max(0, t - e), k));
        const v = sub(pt(side, Math.max(0.04, t), k + e), pt(side, Math.max(0.04, t), k - e));
        const n = cross(u, v);
        const l = (Math.hypot(...n) || 1) * (n[0] * side < 0 ? -1 : 1);
        return n.map((x) => x / l);
      };
      for (let i = 0; i < N; i++) {
        for (let j = 0; j < M; j++) {
          const four = (push) => [pt(side, i / N, j / M, push), pt(side, (i + 1) / N, j / M, push), pt(side, (i + 1) / N, (j + 1) / M, push), pt(side, i / N, (j + 1) / M, push)];
          const [a, b, c, d] = four(0);
          const n = facing(i + 0.5, j + 0.5);
          const uv = [0, 0];
          s.part("tiles").addQuad(s.P(...a), s.P(...b), s.P(...c), s.P(...d), s.N(...n), uv, uv, uv, uv, [facing(i, j), facing(i + 1, j), facing(i + 1, j + 1), facing(i, j + 1)].map((e) => s.N(...e)));
          s.quad("podium", ...four(-0.35), n.map((e) => -e));
        }
      }
      for (let j = 0; j < M; j++) {
        // The rim round the front edge, and the glass hung a little back from it.
        s.quad("white", pt(side, 1, j / M, 0.1), pt(side, 1, (j + 1) / M, 0.1), pt(side, 1, (j + 1) / M, -0.6), pt(side, 1, j / M, -0.6), [0, 0, dir]);
        const [a, b] = [pt(side, 0.9, j / M, -0.3), pt(side, 0.9, (j + 1) / M, -0.3)];
        s.quad("glass", [a[0], 4.5, a[2]], [b[0], 4.5, b[2]], b, a, [0, 0, dir]);
        s.bar("white", [b[0], 4.5, b[2] + dir * 0.1], [b[0], b[1], b[2] + dir * 0.1], 0.12);
      }
    }
  };
  for (const [x, k] of [[-18, 1], [19, 0.86]]) {
    shell(x, 22, 13 * k, 24 * k, 25 * k, 1);
    shell(x, 8, 15 * k, 27 * k, 35 * k, 1);
    shell(x, -6, 13 * k, 24 * k, 24 * k, 1);
    shell(x, -13, 11 * k, 20 * k, 19 * k, -1);
  }
  // The little restaurant beside the steps.
  shell(38, -16, 6, 11, 10, 1);
  shell(38, -20, 5, 9, 7.5, -1);
  solid.box(0, 2, 46, 38);
}

function skyTower(s, solid) {
  // The tallest tower in the world: three wings round a core, each stepping
  // back in turn as it winds its way up.
  s.disc("paving", 0, 0.15, 0, 44, 44, 36, 0.8);
  s.tile = 12;
  for (let w = 0; w < 3; w++) {
    const a = (w / 3) * TAU + Math.PI / 6;
    const [c, t] = [Math.cos(a), Math.sin(a)];
    const at = (u, v, y = 0) => [u * c - v * t, y, u * t + v * c];
    [[27, 34], [24.5, 62], [21.5, 92], [18.5, 122], [15, 152], [11.5, 180], [8, 206]].forEach(([u, top], i) => {
      const h = top + w * 10 - 10;
      const r = 5 - i * 0.28;
      const u1 = Math.max(0, u - 5);
      // A rounded bay at the end of the wing, and the sides back to the core.
      const [x, , z] = at(u, 0);
      s.lathe("tower", x, 0, z, [[0, r], [h, r]], { sides: 10 });
      s.lathe("steel", x, 0, z, [[h, r], [h + 0.8, r + 0.25], [h + 1.5, r + 0.25], [h + 1.51, 0]], { sides: 10, smooth: false });
      for (const side of [-1, 1]) {
        s.quad("tower", at(u, side * r), at(u1, side * (r + 0.3)), at(u1, side * (r + 0.3), h), at(u, side * r, h), [-t * side, 0, c * side]);
        s.bar("steel", at(u, side * r), at(u, side * r, h), 0.28);
      }
      s.quad("steel", at(u, -r, h + 0.7), at(u, r, h + 0.7), at(u1, r + 0.3, h + 0.7), at(u1, -r - 0.3, h + 0.7), [0, 1, 0]);
    });
    // A low wing of shops at the foot.
    const [x, , z] = at(33, 0);
    s.lathe("glass", x, 0, z, [[0, 7], [6, 7]], { sides: 14 });
    s.lathe("white", x, 0, z, [[6, 7], [6.01, 8.4], [6.8, 8.4], [6.9, 0]], { sides: 14, smooth: false });
    solid.circle(x, z, 7.5);
    for (const r of [8, 18, 26]) solid.circle(at(r, 0)[0], at(r, 0)[2], 6.5);
  }
  s.lathe("tower", 0, 0, 0, [[0, 7.5], [226, 6.6]], { sides: 12 });
  s.lathe("steel", 0, 0, 0, [[226, 6.6], [227, 7], [229, 7], [229.1, 4.6], [246, 3.9], [246.1, 2.6], [262, 2.1], [262.1, 1.2], [280, 0.8], [300, 0.1]], { sides: 10, smooth: false });
  s.tile = 4;
  // Pools in front.
  for (const x of [-20, 20]) {
    s.lathe("white", x, 0, -33, [[0, 8.6], [0.7, 8.6], [0.71, 8]], { sides: 20, smooth: false });
    s.disc("water", x, 0.5, -33, 8, 8, 20);
    solid.circle(x, -33, 8.8);
  }
}

function stBasils(s, solid) {
  s.disc("paving", 0, 0.15, 0, 31, 31, 32, 0.8);
  // The raised gallery round the bottom: white arches in red brick.
  const G = 19;
  for (let k = 0; k < 8; k++) {
    const [a, b] = [((k + 0.5) / 8) * TAU, ((k + 1.5) / 8) * TAU];
    const [p, q] = [[Math.cos(a) * G, Math.sin(a) * G], [Math.cos(b) * G, Math.sin(b) * G]];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const n = [Math.cos((a + b) / 2), Math.sin((a + b) / 2)];
    const at = (f, v, d = 0) => [p[0] + (q[0] - p[0]) * f + n[0] * d, v, p[1] + (q[1] - p[1]) * f + n[1] * d];
    for (let i = 0; i < 4; i++) {
      archBay(s, "redBrick", "white", (u, v, d) => at(1 - u / len, v, -d), (i * len) / 4, ((i + 1) * len) / 4, 0, 6, 2.4, 2.6, 1.4, { n: 4, back: "shade", behind: false });
      s.bar("white", at(i / 4, 0, 0.1), at(i / 4, 6, 0.1), 0.32);
    }
    for (const [v, r] of [[5.9, 0.4], [7.6, 0.28]]) s.bar("white", at(0, v), at(1, v), r);
    for (let i = 0; i <= 6; i++) s.bar("white", at(i / 6, 5.9), at(i / 6, 7.6), 0.16);
    s.tri("green", [0, 6.1, 0], [p[0], 6.1, p[1]], [q[0], 6.1, q[1]], [0, 1, 0]);
  }
  // A tower: brick, with white bands and arched windows, two rows of round
  // gables, a drum and an onion dome on top.
  const tower = (x, z, r, h, dome) => {
    const flat = { sides: 8, smooth: false };
    s.lathe("redBrick", x, 0, z, [[0, r], [h, r]], flat);
    for (const f of [0.45, 0.72, 0.98]) s.lathe("white", x, 0, z, [[h * f - 0.35, r + 0.02], [h * f - 0.34, r + 0.35], [h * f + 0.35, r + 0.35], [h * f + 0.36, r + 0.02]], flat);
    const face = r * Math.cos(Math.PI / 8);
    for (let k = 0; k < 8; k++) {
      const a = ((k + 0.5) / 8) * TAU;
      const [c, t] = [Math.cos(a), Math.sin(a)];
      const on = (v0, d, size = 1) => (u, v) => [x + c * (face + d) - t * u * size, v0 + v * size, z + t * (face + d) + c * u * size];
      for (const v0 of [h * 0.5, h * 0.76]) {
        archShape(s, "white", on(v0, 0.06), archLine(r * 0.62, h * 0.1, 0, 3), [c, 0, t]);
        archShape(s, "shade", on(v0 + 0.2, 0.12), archLine(r * 0.4, h * 0.1 - 0.1, 0, 3), [c, 0, t]);
      }
      for (const [row, push] of [[0, 0.1], [1, -r * 0.16]]) {
        const v0 = h + 0.2 + row * r * 0.34;
        archShape(s, "white", on(v0, push), archLine(r * 0.72, 0.1, 0.4, 3), [c, 0, t]);
        archShape(s, "redBrick", on(v0, push + 0.06, 0.7), archLine(r * 0.72, 0.1, 0.4, 3), [c, 0, t]);
      }
    }
    const y = h + r * 0.9;
    const thin = { sides: 12, smooth: false };
    s.lathe("green", x, 0, z, [[h, r * 0.95], [y, r * 0.62]], flat);
    s.lathe("redBrick", x, 0, z, [[y - 0.6, r * 0.6], [y + r * 0.9, r * 0.6]], thin);
    s.lathe("white", x, 0, z, [[y + r * 0.75, r * 0.6], [y + r * 0.76, r * 0.74], [y + r, r * 0.74], [y + r + 0.01, r * 0.5]], thin);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU;
      const [bx, bz] = [x + Math.cos(a) * r * 0.61, z + Math.sin(a) * r * 0.61];
      s.bar("white", [bx, y, bz], [bx, y + r * 0.8, bz], r * 0.06);
    }
    onion(s, dome, x, y + r * 0.95, z, r * 1.05, r * 2.5, 18);
  };
  // The middle one is tallest, under a pointed roof.
  const eight = { sides: 8, smooth: false };
  s.lathe("redBrick", 0, 0, 0, [[0, 6.2], [30, 5.6]], eight);
  for (const v of [16, 22, 29.4]) s.lathe("white", 0, 0, 0, [[v, 5.8], [v + 0.01, 6.5], [v + 0.7, 6.5], [v + 0.71, 5.6]], eight);
  s.lathe("redBrick", 0, 0, 0, [[30, 5.9], [44, 1.7]], eight);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * TAU;
    s.bar("white", [Math.cos(a) * 5.95, 30, Math.sin(a) * 5.95], [Math.cos(a) * 1.75, 44, Math.sin(a) * 1.75], 0.26);
    const [c, t] = [Math.cos(a + TAU / 16), Math.sin(a + TAU / 16)];
    for (const v0 of [17.4, 23.6]) archShape(s, "shade", (u, v) => [c * 5.75 - t * u, v0 + v, t * 5.75 + c * u], archLine(2, 2.2, 0.4, 3), [c, 0, t]);
  }
  s.lathe("redBrick", 0, 0, 0, [[44, 1.6], [47, 1.6]], { sides: 10, smooth: false });
  onion(s, "gold", 0, 46.8, 0, 2.5, 5.4);
  const domes = ["onionBlue", "onionGreen", "onionRed", "onionTeal", "onionGreen", "onionBlue", "onionTeal", "onionRed"];
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * TAU;
    const big = k % 2 === 0;
    tower(Math.cos(a) * 12.5, Math.sin(a) * 12.5, big ? 4.1 : 3, big ? 19 : 13, domes[k]);
  }
  solid.circle(0, 0, G + 0.6);
}

function redeemer(s, solid) {
  // A viewing terrace on the hilltop, with a rail round it.
  s.disc("paving", 0, 0.6, 0, 19, 19, 28, 7);
  for (let k = 0; k < 28; k++) {
    const [a, b] = [(k / 28) * TAU, ((k + 1) / 28) * TAU];
    const at = (e, v) => [Math.cos(e) * 18.6, v, Math.sin(e) * 18.6];
    s.bar("white", at(a, 0.6), at(a, 1.7), 0.16);
    s.bar("white", at(a, 1.65), at(b, 1.65), 0.14);
  }
  s.box("stone", -6.4, 6.4, 0.6, 2, -6.4, 6.4);
  s.box("stone", -4.6, 4.6, 2, 10, -4.6, 4.6);
  s.box("stone", -5.2, 5.2, 9.2, 10.4, -5.2, 5.2, "");
  archShape(s, "shade", (u, v) => [u, 2 + v, -4.64], archLine(2.6, 3.2, 0, 4), [0, 0, -1]);
  // The statue: a long robe in folds, sleeves hanging from wide open arms.
  const y = 10.4;
  const m = "soapstone";
  s.lathe(m, 0, y, 0, [[0, 3.5], [2, 3.2], [9, 2.75], [15, 2.8], [20, 3.1], [23, 2.9], [24.6, 1.7], [25.4, 0.9]], { sides: 18, squash: 0.74 });
  for (let k = 0; k < 14; k++) {
    const [c, t] = [Math.cos((k / 14) * TAU), Math.sin((k / 14) * TAU) * 0.74];
    s.bar(m, [c * 3.5, y, t * 3.5], [c * 2.75, y + 13 + (k % 3) * 2, t * 2.75], 0.34, 0.16);
  }
  // (A sash across the front.)
  s.bar(m, [-2.6, y + 21, -1.6], [2.3, y + 12, -2], 0.55, 0.45);
  for (const d of [-1, 1]) {
    const arm = [[2, 23.2, 1.5], [6, 23, 1.35], [10, 22.8, 1.15], [13.2, 22.7, 0.95]];
    for (let i = 0; i < 3; i++) s.bar(m, [d * arm[i][0], y + arm[i][1], 0], [d * arm[i + 1][0], y + arm[i + 1][1], 0], arm[i][2], arm[i + 1][2], 8);
    // The sleeve hanging under the arm.
    for (const z of [-0.8, 0.8]) s.quad(m, [d * 2.4, y + 17.5, z], [d * 12.4, y + 19.9, z * 0.7], [d * 13, y + 22.6, z * 0.7], [d * 2, y + 23, z], [0, 0, Math.sign(z)]);
    s.quad(m, [d * 2.4, y + 17.5, -0.8], [d * 12.4, y + 19.9, -0.56], [d * 12.4, y + 19.9, 0.56], [d * 2.4, y + 17.5, 0.8], [0, -1, 0]);
    s.quad(m, [d * 12.4, y + 19.9, -0.56], [d * 13, y + 22.6, -0.56], [d * 13, y + 22.6, 0.56], [d * 12.4, y + 19.9, 0.56], [d, 0, 0]);
    for (let k = 1; k < 5; k++) s.bar(m, [d * (2.6 + k * 2), y + 22.6, -0.95], [d * (2.2 + k * 2), y + 18 + k * 0.46, -0.75], 0.2, 0.28);
    s.bar(m, [d * 13, y + 22.7, 0], [d * 14.6, y + 22.7, 0], 0.5, 0.42, 6);
    for (let f = 0; f < 4; f++) s.bar(m, [d * 14.5, y + 22.95 - f * 0.17, -0.28 + f * 0.05], [d * 15.9, y + 23 - f * 0.22, -0.3 + f * 0.06], 0.13, 0.08);
  }
  // The head, bowed a little, with long hair and a beard.
  s.post(m, 0, 0, y + 24.8, y + 26.6, 0.8, 0.75, 8);
  s.lathe(m, 0, y + 26, -0.2, [[0, 0.55], [0.5, 0.95], [1.4, 1.22], [2.3, 1.15], [3, 0.75], [3.3, 0]], { sides: 12 });
  s.lathe(m, 0, y + 24.9, 0.35, [[0, 1.2], [1.6, 1.35], [3.2, 1.4], [4.2, 0.95], [4.6, 0]], { sides: 12, squash: 0.9 });
  s.bar(m, [0, y + 27.6, -1.38], [0, y + 26.95, -1.62], 0.13, 0.2);
  s.lathe(m, 0, y + 25.5, -0.75, [[0, 0.1], [0.5, 0.5], [1, 0.62]], { sides: 8 });
  solid.circle(0, 0, 6.6);
}

function steppedPyramid(s, solid) {
  // Chichen Itza: nine steps up to a temple, with a wide stair in each side.
  const B = 29;
  const T = 11;
  const H = 25;
  const STAIRS = 34;
  const out = (k) => B + 3.6 + ((T + 0.6 - B - 3.6) * k) / STAIRS;
  for (const [a, b] of SIDES) {
    const p = (r, u, y) => [a * r - b * u, y, b * r + a * u];
    for (let k = 0; k < 9; k++) {
      const [w, v] = [B + ((T - B) * k) / 9, B + ((T - B) * (k + 1)) / 9 + 0.85];
      const [y0, y1] = [(k * H) / 9, ((k + 1) * H) / 9];
      const n = [a * 0.97, 0.24, b * 0.97];
      s.quad("stone", p(w, -w, y0), p(w, w, y0), p(v, v, y1), p(v, -v, y1), n);
      s.quad("stone", p(v, -v, y1), p(v, v, y1), p(v - 2.2, v - 2.2, y1), p(v - 2.2, -v + 2.2, y1), [0, 1, 0]);
      // A band of sunken panels along each step.
      const m = (w + v) / 2;
      const count = Math.max(2, 7 - k);
      const room = (m - 6.6) / count;
      for (let i = 0; i < count && room > 0.7; i++) {
        for (const side of [-1, 1]) {
          const [u0, u1] = [side * (5.8 + room * i), side * (5.8 + room * (i + 0.7))];
          s.quad("travertineDark", p(m + 0.32, u0, y0 + 0.9), p(m + 0.32, u1, y0 + 0.9), p(m - 0.02, u1, y1 - 0.7), p(m - 0.02, u0, y1 - 0.7), n);
        }
      }
    }
    for (let k = 0; k < STAIRS; k++) {
      const [y0, y1] = [(k * H) / STAIRS, ((k + 1) * H) / STAIRS];
      s.quad("stone", p(out(k), -4, y0), p(out(k), 4, y0), p(out(k), 4, y1), p(out(k), -4, y1), [a, 0, b]);
      s.quad("stone", p(out(k), -4, y1), p(out(k), 4, y1), p(out(k + 1), 4, y1), p(out(k + 1), -4, y1), [0, 1, 0]);
    }
    for (const side of [-1, 1]) {
      // The wall either side of the stair, with a stone serpent's head at its foot.
      const [r0, r1] = [out(0) + 0.5, out(STAIRS) + 0.3];
      const [u0, u1] = [side * 4, side * 5.1];
      s.quad("stone", p(r0, u0, 1), p(r0, u1, 1), p(r1, u1, H + 1), p(r1, u0, H + 1), [a * 0.7, 0.7, b * 0.7]);
      for (const [u, way] of [[u0, -side], [u1, side]]) s.quad("stone", p(r0, u, 0), p(r1 - 2, u, 0), p(r1, u, H + 1), p(r0, u, 1), [-b * way, 0, a * way]);
      s.quad("stone", p(r0, u0, 0), p(r0, u1, 0), p(r0, u1, 1), p(r0, u0, 1), [a, 0, b]);
      const m = (u0 + u1) / 2;
      s.bar("stone", p(r0 - 0.6, m, 0.9), p(r0 + 2.6, m, 1.2), 0.95, 0.75);
      s.bar("travertineDark", p(r0 + 1.4, m, 0.35), p(r0 + 2.9, m, 0.25), 0.6, 0.45);
      for (const e of [-0.62, 0.62]) s.ball("shade", ...p(r0 + 1.5, m + e, 1.75), 0.2, 4, 6);
    }
  }
  // The temple on top.
  s.box("stone", -T - 0.2, T + 0.2, H - 0.5, H + 0.5, -T - 0.2, T + 0.2);
  const W = 7;
  for (let k = 0; k < 4; k++) {
    const [c, t] = [Math.cos((k * Math.PI) / 2), Math.sin((k * Math.PI) / 2)];
    const p = (u, v, d) => [u * c - (-W + d) * t, H + 0.5 + v, u * t + (-W + d) * c];
    const n = [t, 0, -c];
    const wall = (mat, a, b, v0, v1, d) => s.quad(mat, p(a, v0, d), p(b, v0, d), p(b, v1, d), p(a, v1, d), n);
    let from = -W;
    for (const b of k === 0 ? [-4.2, 0, 4.2] : [0]) {
      wall("stone", from, b - 1.1, 0, 4, 0);
      wall("shade", b - 1.1, b + 1.1, 0, 4, 0.9);
      for (const e of [-1, 1]) s.quad("travertineDark", p(b + e * 1.1, 0, 0), p(b + e * 1.1, 0, 0.9), p(b + e * 1.1, 4, 0.9), p(b + e * 1.1, 4, 0), [-e * c, 0, -e * t]);
      from = b + 1.1;
    }
    wall("stone", from, W, 0, 4, 0);
    wall("stone", -W, W, 4, 6.4, -0.25);
    wall("travertineDark", -W + 0.6, W - 0.6, 4.7, 5.6, -0.3);
  }
  s.box("stone", -W - 0.5, W + 0.5, H + 6.9, H + 7.5, -W - 0.5, W + 0.5, "");
  solid.box(0, 0, B + 1, B + 1);
}

// Easter Island's stone heads, in a row on their platform.
function stoneHeads(s, solid) {
  s.box("lava", -24, 24, -1, 1.6, -3.4, 3.4);
  s.box("lava", -27, 27, -1, 0.7, -6, 3.8);
  [0.9, 1.1, 1, 1.25, 1.05, 0.85, 1.15].forEach((k, i) => {
    const x = -20 + i * 6.7;
    // A block that narrows towards its top, and leans back by `back`.
    const block = (mat, x0, x1, y0, y1, z0, z1, top = 1, back = 0) => {
      const at = (u, hi, w) => [x + u * k * (hi ? top : 1), 1.6 + (hi ? y1 : y0) * k, (w + (hi ? back : 0)) * k];
      s.quad(mat, at(x0, 0, z0), at(x1, 0, z0), at(x1, 1, z0), at(x0, 1, z0), [0, 0, -1]);
      s.quad(mat, at(x0, 0, z1), at(x1, 0, z1), at(x1, 1, z1), at(x0, 1, z1), [0, 0, 1]);
      s.quad(mat, at(x1, 0, z0), at(x1, 0, z1), at(x1, 1, z1), at(x1, 1, z0), [1, 0, 0]);
      s.quad(mat, at(x0, 0, z0), at(x0, 0, z1), at(x0, 1, z1), at(x0, 1, z0), [-1, 0, 0]);
      s.quad(mat, at(x0, 1, z0), at(x1, 1, z0), at(x1, 1, z1), at(x0, 1, z1), [0, 1, 0]);
      s.quad(mat, at(x0, 0, z0), at(x1, 0, z0), at(x1, 0, z1), at(x0, 0, z1), [0, -1, 0]);
    };
    const rings = (list) => list.map(([a, r]) => [a * k, r * k]);
    s.lathe("lava", x, 1.6, 0.1 * k, rings([[0, 2.1], [1.5, 2.3], [3.4, 2.1], [4.6, 1.45], [5, 1.2]]), { sides: 10, squash: 0.72 }); // body
    s.lathe("lava", x, 1.6, -0.15 * k, rings([[4.7, 1.35], [5.6, 1.62], [7.4, 1.6], [9.2, 1.5], [10.1, 1.25], [10.35, 0]]), { sides: 10, squash: 0.92 }); // head
    block("lava", -1.35, 1.35, 8.55, 9.3, -1.95, -0.8, 0.9, 0.2); // brow
    block("lava", -0.42, 0.42, 6.5, 8.8, -2.3, -1.3, 0.6, 0.35); // nose
    block("lava", -0.85, 0.85, 5.75, 6.15, -1.85, -1.2); // lips
    block("lava", -1.15, 1.15, 4.75, 5.5, -1.85, -1.2, 0.95); // chin
    for (const d of [-1, 1]) {
      block("shade", d * 0.8 - 0.35, d * 0.8 + 0.35, 7.85, 8.55, -1.62, -1.1); // eyes
      block("lava", d * 1.55 - 0.2, d * 1.55 + 0.2, 6.2, 9, -0.6, 0.4); // ears
    }
    if (i % 3 === 1) s.lathe("podium", x, 1.6 + 10.2 * k, 0.2, [[0, 1.6 * k], [1.5 * k, 1.6 * k], [1.6 * k, 0.9 * k], [2.1 * k, 0.8 * k], [2.15 * k, 0]], { sides: 12, smooth: false }); // a red stone hat
  });
  solid.box(0, 0, 27, 6);
}

// The mountain behind Mount Rushmore's faces: the model is only its front, so
// from the side or behind you would see right through it.
function rushmoreBack(world, colliders, lm) {
  const g = new GeometryBuilder();
  const noise = createNoise2D(611);
  const foot = world.getHeight(lm.x, lm.z);
  const [half, deep, front] = [71, 62, lm.z + 2];
  const [NU, NT] = [44, 20];
  const at = (u, t) => {
    const x = lm.x + u * half;
    const z = front - t * deep * (1 - 0.35 * u * u);
    const crag = noise(x / 24, z / 30) * 13 + noise(x / 9, z / 12) * 5 + noise(x / 4, z / 4) * 1.5;
    const top = 57 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 3.2)), 0.6);
    const h = top * (1 - Math.pow(t, 2.2)) + crag * Math.min(1, top / 25) * (1 - t * t) * Math.min(1, t * 4 + 0.3);
    return [x, Math.max(world.getHeight(x, z) - 1.5, foot - 2 + h), z];
  };
  const face = (a, b, c, d, toward) => {
    const n = normalize(cross(sub(c, a), sub(d, b)));
    const m = n[0] * toward[0] + n[1] * toward[1] + n[2] * toward[2] < 0 ? n.map((v) => -v) : n;
    const uv = (p) => [(p[0] + p[2] * 0.6) / 11, (p[1] + p[2] * 0.5) / 11];
    g.addQuad(a, b, c, d, m, uv(a), uv(b), uv(c), uv(d));
  };
  for (let i = 0; i < NU; i++) {
    const [u0, u1] = [(i / NU) * 2 - 1, ((i + 1) / NU) * 2 - 1];
    for (let j = 0; j < NT; j++) face(at(u0, j / NT), at(u1, j / NT), at(u1, (j + 1) / NT), at(u0, (j + 1) / NT), [0, 1, -0.5]);
    const [a, b] = [at(u0, 0), at(u1, 0)];
    face([a[0], foot - 2, a[2]], [b[0], foot - 2, b[2]], b, a, [0, 0, 1]);
  }
  colliders.addBox(lm.x, front - deep * 0.45, half * 0.9, deep * 0.45);
  return g;
}

const BUILDERS = { tajMahal, colosseum, leaningTower, operaHouse, skyTower, stBasils, redeemer, steppedPyramid, stoneHeads };

export function buildWonders(scene, world, colliders) {
  const casters = [];
  const mats = wonderMaterials(scene);
  for (const isl of ISLANDS) {
    for (const lm of isl.landmarks) {
      if (lm.model === "rushmore") {
        const m = rushmoreBack(world, colliders, lm).toMesh("rushmoreBack", scene);
        m.material = mats.granite;
        m.receiveShadows = true;
        m.isPickable = false;
        m.freezeWorldMatrix();
        casters.push(m);
      }
      if (lm.type !== "wonder") continue;
      const ground = world.getHeight(lm.x, lm.z);
      const c = Math.cos(lm.yaw);
      const t = Math.sin(lm.yaw);
      const turn = (x, z) => [x * c + z * t, -x * t + z * c];
      const put = (x, z) => {
        const [a, b] = turn(x, z);
        return [lm.x + a, lm.z + b];
      };
      const s = new Solids(
        (x, y, z) => {
          const [a, b] = put(x, z);
          return [a, ground + y, b];
        },
        (x, y, z) => {
          const [a, b] = turn(x, z);
          return [a, y, b];
        },
      );
      const solid = {
        circle: (x, z, r) => colliders.addCircle(...put(x, z), r),
        box: (x, z, hx, hz) => colliders.addBox(...put(x, z), hx, hz, lm.yaw),
      };
      BUILDERS[lm.kind](s, solid);
      for (const m of Object.values(s.meshes(`wonder_${lm.kind}`, scene, mats))) {
        m.freezeWorldMatrix();
        casters.push(m);
      }
    }
  }
  return { casters };
}
