import { Color3, DynamicTexture, HemisphericLight, Mesh, MeshBuilder, PBRMaterial, PointLight, StandardMaterial, Texture, Vector3, Vector4, VertexBuffer } from "@babylonjs/core";

// ---------- Inside your house ----------------------------------------------------
// The rooms are built inside the house itself, so its windows look out on the
// real garden, the pool and the road (the house's own glass is one-sided:
// from outside it shines, from indoors you see straight through it).
//
// Three floors, each a hall through the middle with two rooms on one side and
// one big room on the other:
//   ground: kitchen, dining room | hall, front door  | living room
//   first:  bathroom, bedroom    | landing           | main bedroom
//   second: gym, study           | landing           | cinema
// The stairs are real: you walk up them (the ground floor's flight on the
// hall's left, the first floor's on its right, each under a hole in the floor
// above with a glass rail round it). Doors swing open as you come up to them;
// each room has a light switch by its door.
//
// Its own frame: u along the road (the house's middle at u = 0), w away from
// it (the front wall at w = -7), y up from the ground floor. Everything is
// drawn only while you're indoors, and lit only by the house's own lights.

const S = 3.3; // floor to floor (as the house outside: one storey)
const CEIL = 2.9;
const EYE = 1.62;
const BODY = 0.28; // how near a wall or a table you can stand
const UI = 11.72; // inner faces of the outside walls: ±UI along u...
const WI = 6.72; // ...±WI across
const OUT_T = 0.27; // outside walls (the house's skin is at ±12, ±7)
const PART_T = 0.14; // inside walls
const HW = 3 - PART_T / 2; // the hall's inner faces
const TILE = 2.4; // metres per repeat of the plaster
// The stairs: 17 steps up from w0 to w1; the ground floor's flight on the left, the first floor's on the right.
const W0 = 1.0;
const W1 = 5.6;
const FLIGHTS = [[-2.86, -1.66], [1.66, 2.86]];
const STEPS = 17;

const C = {
  wall: [0.93, 0.91, 0.87],
  ceil: [0.98, 0.98, 0.97],
  trim: [0.96, 0.96, 0.95],
  oak: [0.8, 0.6, 0.4],
  walnut: [0.42, 0.27, 0.17],
  ash: [0.92, 0.82, 0.66],
  tileFloor: [0.74, 0.74, 0.76],
  bathTile: [0.94, 0.95, 0.96],
  carpet: [0.62, 0.58, 0.53],
  carpetDark: [0.12, 0.11, 0.14],
  rubber: [0.2, 0.2, 0.22],
  sofa: [0.24, 0.32, 0.42],
  sofaSeat: [0.28, 0.37, 0.48],
  cream: [0.84, 0.79, 0.7],
  orange: [0.85, 0.52, 0.16],
  sage: [0.42, 0.55, 0.42],
  black: [0.04, 0.04, 0.045],
  charcoal: [0.14, 0.14, 0.16],
  steel: [0.72, 0.74, 0.77],
  brass: [0.78, 0.6, 0.3],
  white: [0.95, 0.95, 0.95],
  cupboard: [0.88, 0.89, 0.87],
  greenUnit: [0.26, 0.36, 0.33],
  counter: [0.18, 0.18, 0.2],
  marble: [0.93, 0.93, 0.91],
  leaf: [0.16, 0.38, 0.14],
  leafDark: [0.1, 0.26, 0.1],
  pot: [0.7, 0.4, 0.26],
  potWhite: [0.9, 0.9, 0.88],
  soil: [0.18, 0.12, 0.08],
  linen: [0.96, 0.96, 0.94],
  duvet: [0.22, 0.3, 0.46],
  duvet2: [0.72, 0.5, 0.42],
  throw: [0.76, 0.46, 0.24],
  rugRed: [0.58, 0.22, 0.18],
  rugGrey: [0.52, 0.52, 0.54],
  rugBlue: [0.24, 0.32, 0.46],
  rugBorder: [0.86, 0.8, 0.68],
  seatRed: [0.5, 0.06, 0.08],
  water: [0.4, 0.68, 0.8],
  curtain: [0.84, 0.8, 0.72],
  curtainBlue: [0.3, 0.36, 0.46],
  feature: [0.24, 0.31, 0.37],
  panel: [0.09, 0.09, 0.11],
  coat: [0.3, 0.24, 0.2],
  coat2: [0.16, 0.2, 0.3],
  red: [0.72, 0.12, 0.1],
  yellow: [0.92, 0.75, 0.2],
  books: [[0.6, 0.15, 0.15], [0.15, 0.3, 0.55], [0.82, 0.7, 0.3], [0.2, 0.45, 0.3], [0.86, 0.86, 0.8], [0.32, 0.2, 0.42], [0.12, 0.12, 0.14]],
};
const shade = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

// ---------- Pictures drawn in code (small: a few hundred KB in all) ----------
function wrapTexture(t) {
  t.wrapU = Texture.WRAP_ADDRESSMODE;
  t.wrapV = Texture.WRAP_ADDRESSMODE;
  t.anisotropicFilteringLevel = 4;
  return t;
}

function random(seed) {
  let s = (Math.abs(Math.round(seed)) % 2147483646) + 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

// Floorboards: eight rows of planks, staggered joints, a fine grain. Pale
// grey-brown: each floor's own colour comes on top.
function plankTexture(scene) {
  const t = new DynamicTexture("homePlanks", { width: 512, height: 512 }, scene, true);
  const g = t.getContext();
  const rnd = random(11);
  const row = 64;
  for (let r = 0; r < 8; r++) {
    let x = -rnd() * 400;
    while (x < 512) {
      const len = 200 + rnd() * 240;
      const l = 205 + rnd() * 40;
      const grain = [];
      for (let k = 0; k < 12; k++) grain.push([3 + rnd() * (row - 6), 0.04 + rnd() * 0.08, 0.8 + rnd() * 1.4, rnd() * 6]);
      for (const ox of [-512, 0, 512]) {
        const x0 = x + ox;
        if (x0 > 512 || x0 + len < 0) continue;
        g.fillStyle = `rgb(${l | 0},${(l * 0.96) | 0},${(l * 0.92) | 0})`;
        g.fillRect(x0, r * row, len, row);
        for (const [y, a, wdt, ph] of grain) {
          g.strokeStyle = `rgba(70,45,25,${a})`;
          g.lineWidth = wdt;
          g.beginPath();
          for (let s = 0; s <= 8; s++) g.lineTo(x0 + (len * s) / 8, r * row + y + Math.sin(s * 0.9 + ph) * 1.6);
          g.stroke();
        }
        g.fillStyle = "rgba(45,30,18,0.6)";
        g.fillRect(x0, r * row, 2, row);
      }
      x += len;
    }
    g.fillStyle = "rgba(45,30,18,0.55)";
    g.fillRect(0, r * row, 512, 2);
  }
  t.update(true);
  return wrapTexture(t);
}

// Floor tiles: four by four, light grout.
function tileTexture(scene) {
  const t = new DynamicTexture("homeTiles", { width: 512, height: 512 }, scene, true);
  const g = t.getContext();
  const rnd = random(5);
  g.fillStyle = "rgb(160,160,158)";
  g.fillRect(0, 0, 512, 512);
  for (let j = 0; j < 4; j++) {
    for (let i = 0; i < 4; i++) {
      const l = 226 + rnd() * 18;
      g.fillStyle = `rgb(${l | 0},${l | 0},${(l - 2) | 0})`;
      g.fillRect(i * 128 + 2, j * 128 + 2, 124, 124);
      for (let k = 0; k < 40; k++) {
        g.fillStyle = `rgba(120,120,120,${0.04 + rnd() * 0.05})`;
        g.fillRect(i * 128 + 2 + rnd() * 120, j * 128 + 2 + rnd() * 120, 2 + rnd() * 6, 2 + rnd() * 6);
      }
    }
  }
  t.update(true);
  return wrapTexture(t);
}

// Four paintings on one sheet (each picture shows one quarter).
function artTexture(scene) {
  const t = new DynamicTexture("homeArt", { width: 512, height: 512 }, scene, true);
  const g = t.getContext();
  // 0: hills at sunset.
  let grd = g.createLinearGradient(0, 0, 0, 256);
  grd.addColorStop(0, "#f2a65a");
  grd.addColorStop(0.55, "#f6d39a");
  grd.addColorStop(1, "#7a9a6a");
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = "#fff2c0";
  g.beginPath();
  g.arc(170, 110, 26, 0, Math.PI * 2);
  g.fill();
  for (const [y, c] of [[150, "#6f8f5c"], [180, "#4f7446"], [215, "#35552f"]]) {
    g.fillStyle = c;
    g.beginPath();
    g.moveTo(0, 256);
    for (let x = 0; x <= 256; x += 16) g.lineTo(x, y + Math.sin(x / 37 + y) * 14);
    g.lineTo(256, 256);
    g.fill();
  }
  // 1: blocks of colour.
  g.fillStyle = "#efe7da";
  g.fillRect(256, 0, 256, 256);
  for (const [x, y, w, h, c] of [[270, 20, 110, 130, "#1f4e79"], [390, 20, 106, 70, "#d9a441"], [390, 100, 106, 140, "#b5452f"], [270, 160, 110, 80, "#2e2e2e"]]) {
    g.fillStyle = c;
    g.fillRect(x, y, w, h);
  }
  // 2: the sea.
  grd = g.createLinearGradient(0, 256, 0, 512);
  grd.addColorStop(0, "#9cc7e6");
  grd.addColorStop(0.5, "#d8ecf6");
  grd.addColorStop(0.52, "#2f6f96");
  grd.addColorStop(1, "#173f5a");
  g.fillStyle = grd;
  g.fillRect(0, 256, 256, 256);
  g.strokeStyle = "rgba(255,255,255,0.5)";
  for (let k = 0; k < 9; k++) {
    g.beginPath();
    g.moveTo(10 + k * 27, 400 + (k % 3) * 25);
    g.lineTo(34 + k * 27, 398 + (k % 3) * 25);
    g.stroke();
  }
  g.fillStyle = "#fff";
  g.beginPath();
  g.moveTo(120, 380);
  g.lineTo(140, 330);
  g.lineTo(142, 380);
  g.fill();
  // 3: circles.
  g.fillStyle = "#20313d";
  g.fillRect(256, 256, 256, 256);
  for (const [x, y, r, c] of [[340, 350, 60, "#e3b448"], [420, 410, 44, "#c2553c"], [440, 320, 28, "#7fb6a8"], [330, 450, 22, "#e9e4d8"]]) {
    g.fillStyle = c;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  t.update(true);
  return t;
}

// ---------- Building in the house's frame ----------
// Pieces get a colour each (vertex colours) and are merged by finish, so a
// whole floor is a handful of meshes.
function kit(scene, at, y0, yaw, rollSign) {
  const groups = new Map();
  const add = (key, m, col) => {
    const n = m.getTotalVertices();
    const c = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      c[i * 4] = col[0];
      c[i * 4 + 1] = col[1];
      c[i * 4 + 2] = col[2];
      c[i * 4 + 3] = 1;
    }
    m.setVerticesData(VertexBuffer.ColorKind, c);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(m);
    return m;
  };
  const put = (m, u, w, y) => {
    const [x, z] = at(u, w);
    m.position.set(x, y0 + y, z);
    m.rotation.y = yaw;
  };
  return {
    // A box: su along u, sw across (along w), sy up, standing on y. `tile`:
    // metres per repeat of its picture. `quarter`: which painting (art). `slope`: tilted up along w.
    box(key, col, u, w, y, su, sy, sw, tile = 0, opts = {}) {
      const o = { width: sw, height: sy, depth: su };
      if (tile) {
        const f = (a, b) => new Vector4(0, 0, a / tile, b / tile);
        o.faceUV = [f(sw, sy), f(sw, sy), f(su, sy), f(su, sy), f(sw, su), f(sw, su)];
        o.wrap = true;
      }
      if (opts.quarter !== undefined) {
        const q = opts.quarter;
        const v = new Vector4((q % 2) * 0.5, (1 - Math.floor(q / 2)) * 0.5, (q % 2) * 0.5 + 0.5, (1 - Math.floor(q / 2)) * 0.5 + 0.5);
        o.faceUV = [v, v, v, v, v, v];
      }
      const m = MeshBuilder.CreateBox("homeIn", o, scene);
      put(m, u, w, y + sy / 2);
      if (opts.slope) m.rotation.z = rollSign * opts.slope;
      return add(key, m, col);
    },
    cyl(key, col, u, w, y, d, h, dTop = d, tess = 16) {
      const m = MeshBuilder.CreateCylinder("homeIn", { diameterBottom: d, diameterTop: dTop, height: h, tessellation: tess }, scene);
      put(m, u, w, y + h / 2);
      return add(key, m, col);
    },
    ball(key, col, u, w, y, d, squash = 1) {
      const m = MeshBuilder.CreateSphere("homeIn", { diameterX: d, diameterY: d * squash, diameterZ: d, segments: 7 }, scene);
      put(m, u, w, y);
      return add(key, m, col);
    },
    merge(matOf, prefix) {
      const out = [];
      for (const [key, list] of groups) {
        const m = Mesh.MergeMeshes(list, true, true);
        m.name = `${prefix}_${key}`;
        m.material = matOf(key);
        m.isPickable = false;
        m.freezeWorldMatrix();
        out.push(m);
      }
      return out;
    },
  };
}

// A rectangle less a hole in it: up to four rectangles. (Rects: [u0, u1, w0, w1].)
function minus(r, h) {
  if (!h || h[0] >= r[1] || h[1] <= r[0] || h[2] >= r[3] || h[3] <= r[2]) return [r];
  const out = [];
  if (h[0] > r[0]) out.push([r[0], h[0], r[2], r[3]]);
  if (h[1] < r[1]) out.push([h[1], r[1], r[2], r[3]]);
  const u0 = Math.max(r[0], h[0]);
  const u1 = Math.min(r[1], h[1]);
  if (h[2] > r[2]) out.push([u0, u1, r[2], h[2]]);
  if (h[3] < r[3]) out.push([u0, u1, h[3], r[3]]);
  return out;
}

export function buildInside(scene, F) {
  const base = F.y;
  const yaw = F.yaw;
  const at = (u, w) => [F.x + F.tx * u + F.nx * w, F.z + F.tz * u + F.nz * w];
  // (Which way a box's own x points, along w or against it: for tilting rails up the stairs.)
  const rollSign = Math.sign(F.nx * F.tz - F.nz * F.tx) || 1;

  // Finishes. One of each, shared by every floor.
  const planks = plankTexture(scene);
  const tiles = tileTexture(scene);
  const art = artTexture(scene);
  const pbr = (name, rough, metal = 0, tex = null) => {
    const m = new PBRMaterial(name, scene);
    m.albedoColor = Color3.White();
    m.roughness = rough;
    m.metallic = metal;
    if (tex) m.albedoTexture = tex;
    return m;
  };
  const M = {
    wall: pbr("homeInWall", 0.9),
    wood: pbr("homeInWood", 0.42, 0, planks),
    tile: pbr("homeInTile", 0.18, 0, tiles),
    art: pbr("homeInArt", 0.8, 0, art),
    matte: pbr("homeInMatte", 0.95),
    satin: pbr("homeInSatin", 0.5),
    gloss: pbr("homeInGloss", 0.12),
    metal: pbr("homeInMetal", 0.28, 1),
    mirror: pbr("homeInMirror", 0.02, 1),
    glass: pbr("homeInGlass", 0.04),
    fire: pbr("homeInFire", 0.6),
  };
  M.glass.alpha = 0.2;
  M.fire.emissiveColor = new Color3(2.2, 0.9, 0.25);
  for (const m of Object.values(M)) {
    m.maxSimultaneousLights = 6;
    m.fogEnabled = false;
  }
  // Each room's lamps: a glowing finish of their own, dimmed when you switch off.
  const ROOMS = ["hall", "lf", "lb", "right"];
  const glows = [];
  const glowMat = (f, room) => {
    const m = pbr(`homeInGlow${f}${room}`, 0.5);
    m.emissiveColor = new Color3(1.7, 1.5, 1.1);
    m.maxSimultaneousLights = 6;
    m.fogEnabled = false;
    return m;
  };

  // ---------- The TVs ----------
  const tvTex = new DynamicTexture("homeTv", { width: 256, height: 144 }, scene, false);
  const tvMat = new StandardMaterial("homeTvMat", scene);
  tvMat.disableLighting = true;
  // (The picture is drawn top down; on the screen it would come out upside down.)
  tvTex.vScale = -1;
  tvTex.vOffset = 1;
  tvMat.emissiveTexture = tvTex;
  tvMat.diffuseColor = Color3.Black();
  tvMat.specularColor = Color3.Black();
  tvMat.fogEnabled = false;
  const CHANNELS = ["Race day", "Weather", "Music", "Kingsford News"];
  const tv = { on: false, channel: 0, t: 0, due: 0 };
  const drawTv = () => {
    const g = tvTex.getContext();
    const W = 256;
    const H = 144;
    const t = tv.t;
    if (!tv.on) {
      g.fillStyle = "#050506";
      g.fillRect(0, 0, W, H);
      tvTex.update(false);
      return;
    }
    if (tv.channel === 0) {
      // Cars going round an oval, with a lap board.
      g.fillStyle = "#2f7d3a";
      g.fillRect(0, 0, W, H);
      g.strokeStyle = "#3a3d42";
      g.lineWidth = 22;
      g.beginPath();
      g.ellipse(128, 78, 88, 40, 0, 0, Math.PI * 2);
      g.stroke();
      g.strokeStyle = "#f1f1f1";
      g.lineWidth = 1;
      g.setLineDash([6, 6]);
      g.beginPath();
      g.ellipse(128, 78, 88, 40, 0, 0, Math.PI * 2);
      g.stroke();
      g.setLineDash([]);
      [["#e02020", 1.0, 0], ["#2060e0", 0.93, 2], ["#f0c020", 0.97, 4], ["#f4f4f4", 0.9, 5.2]].forEach(([col, sp, ph], k) => {
        const a = t * sp * 1.4 + ph;
        g.fillStyle = col;
        g.fillRect(128 + Math.cos(a) * (84 + (k % 2) * 8) - 5, 78 + Math.sin(a) * (37 + (k % 2) * 6) - 3, 10, 6);
      });
      g.fillStyle = "rgba(0,0,0,0.6)";
      g.fillRect(6, 6, 92, 20);
      g.fillStyle = "#fff";
      g.font = "bold 13px sans-serif";
      g.fillText(`LAP ${1 + (Math.floor((t * 1.4) / (Math.PI * 2)) % 20)} / 20`, 12, 21);
    } else if (tv.channel === 1) {
      // A weather map: four countries, each with a sun or a cloud.
      g.fillStyle = "#1c4f8a";
      g.fillRect(0, 0, W, H);
      g.fillStyle = "#fff";
      g.font = "bold 14px sans-serif";
      g.fillText("WEATHER", 10, 20);
      [["Britain", 128, 70, 14], ["France", 200, 66, 19], ["USA", 50, 70, 24], ["Egypt", 128, 118, 33]].forEach(([name, x, y, deg], k) => {
        g.fillStyle = "#3c9a52";
        g.beginPath();
        g.ellipse(x, y, 30, 15, 0, 0, Math.PI * 2);
        g.fill();
        const sunny = (Math.floor(t / 6) + k) % 3 !== 0;
        g.fillStyle = sunny ? "#ffd23a" : "#dfe4ea";
        g.beginPath();
        g.arc(x - 14, y - 4 + Math.sin(t * 2 + k) * 1.5, sunny ? 7 : 9, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = "#fff";
        g.font = "bold 11px sans-serif";
        g.fillText(`${name} ${deg + ((Math.floor(t / 6) + k) % 4)}°`, x - 8, y + 4);
      });
    } else if (tv.channel === 2) {
      // Music: bars that jump about.
      g.fillStyle = "#12091f";
      g.fillRect(0, 0, W, H);
      for (let k = 0; k < 24; k++) {
        const h = 16 + 90 * Math.abs(Math.sin(t * (2 + (k % 5) * 0.7) + k * 1.3)) * (0.5 + 0.5 * Math.sin(t * 0.9 + k));
        g.fillStyle = `hsl(${(k * 15 + t * 40) % 360}, 85%, 58%)`;
        g.fillRect(8 + k * 10, H - 12 - Math.abs(h), 7, Math.abs(h));
      }
      g.fillStyle = "#fff";
      g.font = "bold 13px sans-serif";
      g.fillText("♪ Now playing", 10, 20);
    } else {
      // News: a presenter's desk, a headline and a line of words that runs along the bottom.
      g.fillStyle = "#7a1420";
      g.fillRect(0, 0, W, H);
      g.fillStyle = "#f3d9b0";
      g.beginPath();
      g.arc(70, 62, 16, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "#223";
      g.fillRect(44, 80, 52, 40);
      g.fillStyle = "#fff";
      g.font = "bold 14px sans-serif";
      g.fillText("KINGSFORD NEWS", 112, 44);
      g.font = "12px sans-serif";
      g.fillText(["New race track opens", "London Eye: longer queues", "Traffic: lighter today", "Desert Circuit record falls"][Math.floor(t / 5) % 4], 112, 66);
      g.fillStyle = "#111";
      g.fillRect(0, H - 22, W, 22);
      g.fillStyle = "#ffd23a";
      g.font = "bold 12px sans-serif";
      const line = "Motorway road works continue  ·  Sunny spells in Britain  ·  New cars seen on the roads  ·  ";
      g.fillText(line + line, 6 - ((t * 38) % 520), H - 7);
    }
    tvTex.update(false);
  };
  drawTv();

  // ---------- The floors ----------
  const floors = [];
  const stairs = [];
  const doors = [];
  const lights = {}; // `${f}:${room}` -> { light, glow, on }
  const R = { lf: [-UI, -3 - PART_T / 2, -WI, -PART_T / 2], lb: [-UI, -3 - PART_T / 2, PART_T / 2, WI], hall: [-HW, HW, -WI, WI], right: [3 + PART_T / 2, UI, -WI, WI] };
  const roomAt = (u, w) => (u > 3 ? "right" : u > -3 ? "hall" : w < 0 ? "lf" : "lb");
  const holeOf = (f) => (f >= 1 && f <= 2 ? [...FLIGHTS[f - 1], W0, W1] : null); // the hole in floor f (over the flight below)

  for (let f = 0; f < 3; f++) {
    const K = kit(scene, at, base + f * S, yaw, rollSign);
    const { box, cyl, ball } = K;
    const P = { f, y: base + f * S, walk: [], holes: [], blocks: [], spots: [], screens: [], tvRooms: [], doorMeshes: [] };
    const block = (u, w, su, sw) => P.blocks.push([u - su / 2 - BODY, u + su / 2 + BODY, w - sw / 2 - BODY, w + sw / 2 + BODY]);
    // A thing that stands on the floor and is in the way.
    const thing = (key, col, u, w, y, su, sy, sw, tile = 0) => {
      box(key, col, u, w, y, su, sy, sw, tile);
      block(u, w, su, sw);
    };
    const spot = (u, w, r, id, label, extra = {}) => P.spots.push({ u, w, r, id, label, ...extra });
    const sit = (u, w, look, h = 1.12, label = "Sit down") => spot(u, w, 1.3, "sit", label, { pose: { u, w, yaw: look, h, kind: "sit" } });
    const LOOK = { "+u": Math.PI / 2, "-u": -Math.PI / 2, "+w": 0, "-w": Math.PI };
    // Boxes in a piece's own frame: `a` along it, `d` towards where it faces.
    const framed = (u, w, facing) => {
      const alongW = facing === "+u" || facing === "-u";
      const sd = facing[0] === "+" ? 1 : -1;
      return (key, col, a, d, y, sa, sy, sd2, tile = 0) =>
        alongW ? box(key, col, u + d * sd, w + a, y, sd2, sy, sa, tile) : box(key, col, u + a, w + d * sd, y, sa, sy, sd2, tile);
    };
    const footprint = (u, w, facing, len, depth) => (facing === "+u" || facing === "-u" ? [depth, len] : [len, depth]);

    // ---- Walking: each room (less a body's width), and the doorways between.
    for (const r of Object.values(R)) P.walk.push([r[0] + BODY, r[1] - BODY, r[2] + BODY, r[3] - BODY]);
    const hole = holeOf(f);
    if (hole) P.holes.push([hole[0] - 0.3, hole[1] + 0.3, hole[2] - 0.3, hole[3] + 0.3]);

    // ---- Floors and ceilings.
    const finish = [
      { hall: ["wood", C.oak], lf: ["tile", C.tileFloor], lb: ["wood", C.oak], right: ["wood", C.oak] },
      { hall: ["wood", C.oak], lf: ["tile", C.bathTile], lb: ["matte", C.carpet], right: ["matte", C.carpet] },
      { hall: ["wood", C.oak], lf: ["matte", C.rubber], lb: ["wood", C.ash], right: ["matte", C.carpetDark] },
    ][f];
    for (const [room, r] of Object.entries(R)) {
      const [key, col] = finish[room];
      const tile = key === "wood" ? 1.6 : key === "tile" ? 2.4 : 0;
      for (const p of room === "hall" ? minus(r, hole) : [r]) box(key, col, (p[0] + p[1]) / 2, (p[2] + p[3]) / 2, -0.05, p[1] - p[0], 0.05, p[3] - p[2], tile);
      const above = room === "hall" ? holeOf(f + 1) : null;
      for (const p of minus(r, above)) box("wall", C.ceil, (p[0] + p[1]) / 2, (p[2] + p[3]) / 2, CEIL, p[1] - p[0], 0.06, p[3] - p[2], TILE);
    }
    // The edges of the hole over the stairs (the floor's thickness).
    const up = holeOf(f + 1);
    if (up) {
      const [u0, u1, w0, w1] = up;
      box("wall", C.ceil, u1 + 0.015, (w0 + w1) / 2, CEIL, 0.03, S - CEIL, w1 - w0);
      box("wall", C.ceil, u0 - 0.015, (w0 + w1) / 2, CEIL, 0.03, S - CEIL, w1 - w0);
      box("wall", C.ceil, (u0 + u1) / 2, w0 - 0.015, CEIL, u1 - u0 + 0.06, S - CEIL, 0.03);
      box("wall", C.ceil, (u0 + u1) / 2, w1 + 0.015, CEIL, u1 - u0 + 0.06, S - CEIL, 0.03);
    }

    // ---- Walls: the outside walls with their windows and doors, the hall's walls, the wall between the two side rooms.
    // An opening: from a0 to a1 along the wall, from y0 to y1 up it.
    const win = (a0, a1, y0 = 0.33, y1 = 2.48, extra = {}) => ({ a0, a1, y0, y1, kind: "win", ...extra });
    const dor = (a0, a1, y1 = 2.1) => ({ a0, a1, y0: 0, y1, kind: "door" });
    const wall = (axis, c, a0, a1, th, open, sides) => {
      const piece = (a, b, y, h, key = "wall", col = C.wall, thick = th, off = 0) => {
        if (b - a < 0.004 || h < 0.004) return;
        const tile = key === "wall" ? TILE : 0;
        if (axis === "u") box(key, col, (a + b) / 2, c + off, y, b - a, h, thick, tile);
        else box(key, col, c + off, (a + b) / 2, y, thick, h, b - a, tile);
      };
      const skirt = (a, b) => {
        for (const sd of sides) piece(a, b, 0, 0.11, "satin", C.trim, 0.018, sd * (th / 2 + 0.009));
      };
      let a = a0;
      for (const o of [...open].sort((p, q) => p.a0 - q.a0)) {
        if (o.a0 > a) {
          piece(a, o.a0, 0, CEIL);
          skirt(a, o.a0);
        }
        if (o.y1 < CEIL) piece(o.a0, o.a1, o.y1, CEIL - o.y1);
        if (o.y0 > 0) {
          piece(o.a0, o.a1, 0, o.y0);
          skirt(o.a0, o.a1);
        }
        for (const sd of sides) {
          const off = sd * (th / 2 + 0.01);
          if (o.kind === "door") {
            piece(o.a0 - 0.07, o.a0, 0, o.y1 + 0.07, "satin", C.trim, 0.02, off);
            piece(o.a1, o.a1 + 0.07, 0, o.y1 + 0.07, "satin", C.trim, 0.02, off);
            piece(o.a0, o.a1, o.y1, 0.07, "satin", C.trim, 0.02, off);
          } else {
            if (o.y0 > 0.1) piece(o.a0 - 0.06, o.a1 + 0.06, o.y0 - 0.035, 0.035, "satin", C.trim, 0.09, sd * (th / 2 + 0.035));
            piece(o.a0 - 0.05, o.a0, o.y0, o.y1 - o.y0, "satin", C.trim, 0.02, off);
            piece(o.a1, o.a1 + 0.05, o.y0, o.y1 - o.y0, "satin", C.trim, 0.02, off);
            piece(o.a0 - 0.05, o.a1 + 0.05, o.y1, 0.05, "satin", C.trim, 0.02, off);
          }
          // Curtains either side, on a rail; or a blind pulled down (`blind`: how far, 1 = shut).
          if (o.curtain) {
            const cw = 0.42;
            for (const [p, q] of [[o.a0 - cw - 0.05, o.a0 + 0.1], [o.a1 - 0.1, o.a1 + cw + 0.05]]) {
              for (let k = 0; k < 4; k++) {
                const s0 = p + ((q - p) * k) / 4;
                piece(s0, s0 + (q - p) / 4 - 0.01, 0.04, CEIL - 0.16, "matte", shade(o.curtain, k % 2 ? 0.92 : 1), 0.06 + (k % 2) * 0.04, sd * (th / 2 + 0.09));
              }
            }
            piece(o.a0 - cw - 0.12, o.a1 + cw + 0.12, CEIL - 0.12, 0.03, "metal", C.steel, 0.03, sd * (th / 2 + 0.09));
          }
          if (o.blind) {
            const h = (o.y1 - o.y0) * o.blind;
            piece(o.a0, o.a1, o.y1 - h, h, "matte", o.blindCol ?? C.cream, 0.015, sd * (th / 2 - 0.02));
            piece(o.a0 - 0.02, o.a1 + 0.02, o.y1 - h - 0.03, 0.03, "metal", C.steel, 0.025, sd * (th / 2 - 0.02));
          }
        }
        a = Math.max(a, o.a1);
      }
      if (a1 > a) {
        piece(a, a1, 0, CEIL);
        skirt(a, a1);
      }
    };
    const kitchenSill = 1.02;
    const cur = f === 2 ? null : C.curtain;
    const front = [win(4.3, 8.7, 0.33, 2.48, f === 2 ? {} : { curtain: f === 1 ? C.curtainBlue : C.curtain })];
    if (f === 0) front.push(win(-11.4, -7.0, kitchenSill), dor(-0.75, 0.75, 2.4), win(-2.05, -0.95, 0.02, 2.4), win(0.95, 2.05, 0.02, 2.4));
    if (f === 1) front.push(win(-11.4, -7.0, 0.95, 2.48, { blind: 0.45 }), win(-1.6, 1.6));
    if (f === 2) front.push(win(-11.4, -7.0), win(-1.6, 1.6));
    const back = [win(4.3, 8.7, 0.33, 2.48, f === 2 ? {} : { curtain: f === 1 ? C.curtainBlue : C.curtain }), win(-2.93, 1.2), win(-10.7, -6.3, 0.33, 2.48, { curtain: cur })];
    const left = f === 0 ? [win(1.8, 5.0, 0.33, 2.48, { curtain: C.curtain }), dor(-1.4, -0.4)] : [win(-5.0, -1.8), win(1.8, 5.0, 0.33, 2.48, { curtain: cur })];
    const right = f === 2 ? [] : [win(-5.0, -1.8, 0.33, 2.48, { curtain: f === 1 ? C.curtainBlue : C.curtain }), win(1.8, 5.0, 0.33, 2.48, { curtain: f === 1 ? C.curtainBlue : C.curtain })];
    wall("u", -(WI + OUT_T / 2), -UI - OUT_T, UI + OUT_T, OUT_T, front, [1]);
    wall("u", WI + OUT_T / 2, -UI - OUT_T, UI + OUT_T, OUT_T, back, [-1]);
    wall("w", -(UI + OUT_T / 2), -WI, WI, OUT_T, left, [1]);
    wall("w", UI + OUT_T / 2, -WI, WI, OUT_T, right, [-1]);
    const rightDoor = f === 0 ? [-1.7, -0.3] : [-1.5, -0.5];
    wall("w", -3, -WI, WI, PART_T, [dor(-3.45, -2.55), dor(0.1, 1.0)], [-1, 1]);
    wall("w", 3, -WI, WI, PART_T, [dor(...rightDoor)], [-1, 1]);
    wall("u", 0, -UI, -3 - PART_T / 2, PART_T, f === 0 ? [{ a0: -9.6, a1: -6.4, y0: 0, y1: 2.3, kind: "door" }] : [], [-1, 1]);
    // Doorways to walk through.
    const through = (u, a0, a1) => P.walk.push([u - 0.6, u + 0.6, a0 + BODY - 0.05, a1 - BODY + 0.05]);
    through(-3, -3.45, -2.55);
    through(-3, 0.1, 1.0);
    through(3, ...rightDoor);
    if (f === 0) P.walk.push([-9.6 + BODY, -6.4 - BODY, -0.6, 0.6]);

    // ---- Doors: swing open as you come near (the front door and the garage's stay shut: buttons use them).
    const door = (axis, c, a0, a1, swing, hingeAtA0, col, auto = true, height = 2.08) => {
      const width = a1 - a0;
      const parts = [];
      const lb = (x, y, z, sx, sy, sz, cc) => {
        const m = MeshBuilder.CreateBox("homeDoor", { width: sx, height: sy, depth: sz }, scene);
        m.position.set(x, y + sy / 2, z);
        const n = m.getTotalVertices();
        const arr = new Float32Array(n * 4);
        for (let i = 0; i < n; i++) arr.set([cc[0], cc[1], cc[2], 1], i * 4);
        m.setVerticesData(VertexBuffer.ColorKind, arr);
        parts.push(m);
      };
      lb(0, 0.005, width / 2, 0.045, height, width - 0.01, col);
      for (const sx of [-1, 1]) {
        lb(sx * 0.025, 0.22, width / 2, 0.006, 0.86, width - 0.26, shade(col, 0.93));
        lb(sx * 0.025, 1.22, width / 2, 0.006, 0.7, width - 0.26, shade(col, 0.93));
        lb(sx * 0.03, 0.98, width - 0.09, 0.016, 0.08, 0.05, C.steel);
        lb(sx * 0.055, 1.0, width - 0.15, 0.03, 0.025, 0.14, C.steel);
      }
      const m = Mesh.MergeMeshes(parts, true, true);
      m.name = `homeDoor${f}`;
      m.material = M.satin;
      m.isPickable = false;
      const hinge = axis === "w" ? (hingeAtA0 ? [c, a0] : [c, a1]) : hingeAtA0 ? [a0, c] : [a1, c];
      const along = hingeAtA0 ? 1 : -1;
      const closed = axis === "w" ? [0, along] : [along, 0];
      const opened = axis === "w" ? [swing, 0] : [0, swing];
      const d = { f, mesh: m, hinge, closed, opened, angle: 0, auto, mid: axis === "w" ? [c, (a0 + a1) / 2] : [(a0 + a1) / 2, c] };
      doors.push(d);
      P.doorMeshes.push(m);
      return d;
    };
    door("w", -3, -3.45, -2.55, -1, true, C.white);
    door("w", -3, 0.1, 1.0, -1, true, C.white);
    if (f === 0) {
      door("w", 3, -1.7, -1.0, 1, true, C.white);
      door("w", 3, -1.0, -0.3, 1, false, C.white);
      P.frontDoor = door("u", -(WI + OUT_T / 2), -0.75, 0.75, 1, true, C.walnut, false, 2.38);
      door("w", -(UI + OUT_T / 2), -1.4, -0.4, 1, true, shade(C.steel, 0.7), false);
    } else door("w", 3, -1.5, -0.5, 1, true, C.white);

    // ---- Light: one lamp per room (and its switch by the door).
    for (const room of ROOMS) {
      const r = R[room];
      const [cu, cw] = [(r[0] + r[1]) / 2, (r[2] + r[3]) / 2];
      const [lx, lz] = at(cu, cw);
      const light = new PointLight(`homeLight${f}${room}`, new Vector3(lx, P.y + CEIL - 0.7, lz), scene);
      light.diffuse = new Color3(1, 0.93, 0.82);
      light.intensity = f === 2 && room === "right" ? 2.5 : room === "right" ? 13 : room === "hall" ? 7 : 9;
      light.range = 14;
      light.setEnabled(false);
      lights[`${f}:${room}`] = { light, glow: glowMat(f, room), on: true, f };
    }
    const glowKey = (room) => `glow:${room}`;
    const downlight = (u, w) => {
      box("metal", C.steel, u, w, CEIL - 0.008, 0.2, 0.008, 0.2);
      box(glowKey(roomAt(u, w)), C.white, u, w, CEIL - 0.012, 0.15, 0.006, 0.15);
    };
    const switchAt = (room, u, w, face, su = 0, sw = 0) => {
      // (`face`: which way the wall faces, into the room; (su, sw) where you stand.)
      const [fu, fw] = { "+u": [1, 0], "-u": [-1, 0], "+w": [0, 1], "-w": [0, -1] }[face];
      box("satin", C.white, u + fu * 0.006, w + fw * 0.006, 1.12, fu ? 0.012 : 0.085, 0.085, fu ? 0.085 : 0.012);
      box("satin", shade(C.white, 0.85), u + fu * 0.014, w + fw * 0.014, 1.15, fu ? 0.01 : 0.02, 0.03, fu ? 0.02 : 0.01);
      spot(su || u + fu * 0.55, sw || w + fw * 0.55, 1.15, "light", "", { room: `${f}:${room}` });
    };

    // ---- Furniture.
    const plant = (u, w, size = 1, potCol = C.pot) => {
      cyl("matte", potCol, u, w, 0, 0.34 * size, 0.4 * size, 0.42 * size);
      cyl("matte", C.soil, u, w, 0.38 * size, 0.38 * size, 0.03);
      ball("matte", C.leaf, u, w, 0.75 * size, 0.6 * size, 1.4);
      ball("matte", C.leafDark, u + 0.12 * size, w - 0.08 * size, 1.0 * size, 0.42 * size, 1.5);
      ball("matte", C.leaf, u - 0.1 * size, w + 0.1 * size, 1.15 * size, 0.36 * size, 1.4);
      block(u, w, 0.4 * size, 0.4 * size);
    };
    const rug = (u, w, su, sw, col, border = C.rugBorder) => {
      box("matte", border, u, w, 0, su, 0.012, sw);
      box("matte", col, u, w, 0.002, su - 0.16, 0.012, sw - 0.16);
    };
    const picture = (u, w, wide, tall, y, face, q, frame = C.black) => {
      const [fu, fw] = { "+u": [1, 0], "-u": [-1, 0], "+w": [0, 1], "-w": [0, -1] }[face];
      const alongU = fw !== 0;
      box("satin", frame, u + fu * 0.015, w + fw * 0.015, y, alongU ? wide + 0.08 : 0.03, tall + 0.08, alongU ? 0.03 : wide + 0.08);
      box("art", C.white, u + fu * 0.032, w + fw * 0.032, y + 0.04, alongU ? wide : 0.004, tall, alongU ? 0.004 : wide, 0, { quarter: q });
    };
    const mirror = (u, w, wide, tall, y, face) => {
      const [fu, fw] = { "+u": [1, 0], "-u": [-1, 0], "+w": [0, 1], "-w": [0, -1] }[face];
      const alongU = fw !== 0;
      box("metal", C.brass, u + fu * 0.01, w + fw * 0.01, y - 0.03, alongU ? wide + 0.06 : 0.02, tall + 0.06, alongU ? 0.02 : wide + 0.06);
      box("mirror", C.white, u + fu * 0.022, w + fw * 0.022, y, alongU ? wide : 0.004, tall, alongU ? 0.004 : wide);
    };
    const sofa = (u, w, len, depth, facing, col, seatCol, seats = true, armL = true, armR = true) => {
      const b = framed(u, w, facing);
      const inner = len - (armL ? 0.22 : 0) - (armR ? 0.22 : 0);
      const mid = ((armR ? 0.22 : 0) - (armL ? 0.22 : 0)) / 2;
      for (const sa of [-1, 1]) for (const sdd of [-1, 1]) b("satin", C.black, sa * (len / 2 - 0.08), sdd * (depth / 2 - 0.08), 0, 0.05, 0.1, 0.05);
      b("matte", col, 0, 0, 0.1, len, 0.28, depth);
      b("matte", col, 0, -depth / 2 + 0.1, 0.38, len, 0.46, 0.2);
      if (armL) b("matte", col, -len / 2 + 0.11, 0, 0.38, 0.22, 0.24, depth);
      if (armR) b("matte", col, len / 2 - 0.11, 0, 0.38, 0.22, 0.24, depth);
      const n = Math.max(1, Math.round(inner / 0.75));
      const cw = inner / n;
      for (let k = 0; k < n; k++) {
        const a = mid - inner / 2 + cw * (k + 0.5);
        b("matte", seatCol, a, 0.08, 0.38, cw - 0.025, 0.13, depth - 0.3);
        b("matte", seatCol, a, -depth / 2 + 0.29, 0.51, cw - 0.04, 0.4, 0.16);
        if (seats) {
          const p = facing === "+u" || facing === "-u" ? [u + (facing[0] === "+" ? 0.1 : -0.1), w + a] : [u + a, w + (facing[0] === "+" ? 0.1 : -0.1)];
          sit(p[0], p[1], LOOK[facing]);
        }
      }
      // A couple of cushions.
      if (len > 1.4) {
        b("matte", C.orange, mid - inner / 2 + 0.3, -depth / 2 + 0.42, 0.51, 0.42, 0.4, 0.12);
        b("matte", C.sage, mid + inner / 2 - 0.3, -depth / 2 + 0.42, 0.51, 0.42, 0.4, 0.12);
      }
      const [su, sw] = footprint(u, w, facing, len, depth);
      block(u, w, su, sw);
    };
    const chair = (u, w, facing, seatCol, frameCol, canSit = true) => {
      const b = framed(u, w, facing);
      for (const sa of [-1, 1]) for (const sdd of [-1, 1]) b("satin", frameCol, sa * 0.19, sdd * 0.19, 0, 0.035, 0.44, 0.035);
      b("matte", seatCol, 0, 0, 0.44, 0.46, 0.06, 0.46);
      b("satin", frameCol, 0, -0.21, 0.5, 0.44, 0.42, 0.04);
      if (canSit) sit(u, w, LOOK[facing], 1.15);
    };
    const table = (u, w, su, sw, h, col, legCol = col) => {
      box("satin", col, u, w, h - 0.04, su, 0.04, sw);
      for (const a of [-1, 1]) for (const b of [-1, 1]) box("satin", legCol, u + a * (su / 2 - 0.08), w + b * (sw / 2 - 0.08), 0, 0.05, h - 0.04, 0.05);
      block(u, w, su, sw);
    };
    const lampOn = (room, u, w, y, d = 0.3) => {
      cyl("satin", C.brass, u, w, y, 0.12, 0.03);
      cyl("metal", C.brass, u, w, y, 0.02, 0.34);
      cyl("matte", C.cream, u, w, y + 0.3, d, 0.24, d * 0.75);
      cyl(glowKey(room), C.white, u, w, y + 0.29, d * 0.9, 0.01);
    };
    const floorLamp = (u, w) => {
      cyl("metal", C.charcoal, u, w, 0, 0.3, 0.03);
      cyl("metal", C.charcoal, u, w, 0, 0.03, 1.5);
      cyl("matte", C.cream, u, w, 1.45, 0.45, 0.32, 0.36);
      cyl(glowKey(roomAt(u, w)), C.white, u, w, 1.44, 0.42, 0.01);
      block(u, w, 0.3, 0.3);
    };
    const pendant = (u, w, drop, d = 0.36, col = C.black) => {
      cyl("satin", C.black, u, w, drop + 0.2, 0.012, CEIL - drop - 0.2);
      cyl("satin", col, u, w, drop, d, 0.22, d * 0.3);
      cyl(glowKey(roomAt(u, w)), C.white, u, w, drop - 0.005, d * 0.85, 0.01);
    };
    const books = (u0, u1, w, y, depth, rows, gap, alongU = true, seed = 1) => {
      const rnd = random(seed * 97 + f * 13);
      for (let r = 0; r < rows; r++) {
        let a = u0 + 0.03;
        while (a < u1 - 0.06) {
          const t = 0.025 + rnd() * 0.035;
          const h = gap * (0.62 + rnd() * 0.3);
          const col = C.books[Math.floor(rnd() * C.books.length)];
          if (rnd() < 0.08) a += 0.12; // a gap, or a little ornament
          else if (alongU) box("matte", col, a + t / 2, w, y + r * gap, t, h, depth * 0.8);
          else box("matte", col, w, a + t / 2, y + r * gap, depth * 0.8, h, t);
          a += t + 0.004;
        }
      }
    };
    const shelves = (u, w, len, depth, h, facing, rows) => {
      const b = framed(u, w, facing);
      b("satin", C.walnut, -len / 2 + 0.015, 0, 0, 0.03, h, depth);
      b("satin", C.walnut, len / 2 - 0.015, 0, 0, 0.03, h, depth);
      b("satin", C.walnut, 0, -depth / 2 + 0.01, 0, len, h, 0.02);
      const gap = (h - 0.1) / rows;
      for (let r = 0; r <= rows; r++) b("satin", C.walnut, 0, 0, 0.06 + r * gap - 0.03, len, 0.03, depth);
      const alongW = facing === "+u" || facing === "-u";
      const sd = facing[0] === "+" ? 1 : -1;
      if (alongW) books(w - len / 2 + 0.03, w + len / 2 - 0.03, u + sd * 0.02, 0.06, depth, rows, gap, false, Math.round(u * 7 + w));
      else books(u - len / 2 + 0.03, u + len / 2 - 0.03, w + sd * 0.02, 0.06, depth, rows, gap, true, Math.round(u * 7 + w));
      const [su, sw] = footprint(u, w, facing, len, depth);
      block(u, w, su, sw);
    };
    const wardrobe = (u, w, len, facing, col = C.cupboard) => {
      const b = framed(u, w, facing);
      const depth = 0.62;
      b("satin", col, 0, 0, 0, len, 2.3, depth);
      const n = Math.round(len / 0.6);
      for (let k = 1; k < n; k++) b("satin", shade(col, 0.6), -len / 2 + (len * k) / n, depth / 2, 0.02, 0.006, 2.26, 0.006);
      for (let k = 0; k < n; k++) b("metal", C.steel, -len / 2 + (len * (k + (k % 2 ? 0.12 : 0.88))) / n, depth / 2 + 0.02, 0.9, 0.02, 0.5, 0.02);
      const [su, sw] = footprint(u, w, facing, len, depth);
      block(u, w, su, sw);
    };
    const bed = (u, w, wide, len, head, duvet, label = "Lie down") => {
      // (`head`: which side the headboard is on.)
      const facing = { "+u": "-u", "-u": "+u", "+w": "-w", "-w": "+w" }[head];
      const b = framed(u, w, facing); // a: across the bed, d: towards its foot
      b("satin", C.walnut, 0, 0, 0.06, wide + 0.1, 0.3, len);
      for (const sa of [-1, 1]) for (const sdd of [-1, 1]) b("satin", C.black, sa * (wide / 2 - 0.05), sdd * (len / 2 - 0.08), 0, 0.06, 0.06, 0.06);
      b("matte", C.linen, 0, 0.02, 0.36, wide, 0.22, len - 0.08);
      b("matte", duvet, 0, len / 2 - (len * 0.68) / 2 - 0.02, 0.56, wide + 0.06, 0.07, len * 0.68);
      b("matte", shade(duvet, 0.8), 0, len / 2 - 0.28, 0.62, wide + 0.08, 0.03, 0.4);
      const pil = wide > 1.6 ? [-wide / 4, wide / 4] : [0];
      for (const pa of pil) b("matte", C.linen, pa, -len / 2 + 0.3, 0.58, Math.min(0.72, wide / pil.length - 0.08), 0.14, 0.42);
      b("matte", shade(duvet, 0.7), 0, -len / 2 - 0.04, 0.06, wide + 0.3, 1.2, 0.1);
      const [su, sw] = footprint(u, w, facing, wide + 0.1, len);
      block(u, w, su, sw);
      const pose = facing === "+u" || facing === "-u" ? { u: u - (facing[0] === "+" ? 1 : -1) * (len / 2 - 0.55), w } : { u, w: w - (facing[0] === "+" ? 1 : -1) * (len / 2 - 0.55) };
      P.spots.push({ u, w, r: len / 2 + 0.9, id: "lie", label, pose: { ...pose, yaw: LOOK[facing], h: 0.92, kind: "lie", sleep: true } });
    };
    const bedside = (room, u, w) => {
      thing("satin", C.walnut, u, w, 0, 0.45, 0.5, 0.42);
      box("satin", shade(C.walnut, 0.7), u, w, 0.3, 0.46, 0.005, 0.43);
      lampOn(room, u, w, 0.5, 0.28);
    };
    const tvSet = (u, w, wide, y, face) => {
      // A slim black TV on the wall or a stand, its screen showing the house's channel.
      const facePlusU = face === "+u";
      const fu = facePlusU ? 1 : -1;
      box("gloss", C.black, u, w, y, 0.05, wide * 0.5625 + 0.04, wide + 0.04);
      const p = MeshBuilder.CreatePlane("homeScreen", { width: wide, height: wide * 0.5625 }, scene);
      const [x, z] = at(u + fu * 0.027, w);
      p.position.set(x, P.y + y + 0.02 + (wide * 0.5625) / 2, z);
      p.rotation.y = facePlusU ? yaw + Math.PI : yaw;
      p.material = tvMat;
      p.isPickable = false;
      P.screens.push(p);
    };
    for (const [u, w] of [[-7.4, -3.4], [-7.4, 3.4], [6, -3.4], [9.5, -3.4], [6, 3.4], [9.5, 3.4], [0, -4.6], [0, -1.4]]) if (!(f === 0 && u < 0 && w < 0)) downlight(u, w);

    // ---- The stairs (a flight from this floor up), and the glass rail round the hole in this floor.
    const flight = FLIGHTS[f];
    if (flight && f < 2) {
      const [u0, u1] = flight;
      const uc = (u0 + u1) / 2;
      const wide = u1 - u0;
      const rise = S / STEPS;
      const tread = (W1 - W0) / (STEPS - 1);
      for (let k = 0; k < STEPS - 1; k++) {
        box("wood", C.oak, uc, W0 + (k + 0.5) * tread, 0, wide, (k + 1) * rise, tread, 1.6);
        box("satin", C.white, uc, W0 + k * tread - 0.006, k * rise, wide, rise, 0.012);
      }
      // (White along the open side, like a stair's side board.)
      const side = f === 0 ? u1 + 0.006 : u0 - 0.006;
      for (let k = 0; k < STEPS - 1; k++) box("satin", C.white, side, W0 + (k + 0.5) * tread, 0, 0.012, (k + 1) * rise - 0.02, tread);
      // A rail up the open side, glass under it; a rail on the wall.
      const open = f === 0 ? u1 : u0;
      const slope = Math.atan2(S - rise, W1 - W0);
      const railLen = Math.hypot(S - rise, W1 - W0);
      const midY = (rise + S) / 2;
      box("metal", C.steel, open + (f === 0 ? -0.03 : 0.03), (W0 + W1) / 2, midY + 0.88, 0.05, 0.05, railLen, 0, { slope });
      box("metal", C.steel, (f === 0 ? u0 : u1) + (f === 0 ? 0.05 : -0.05), (W0 + W1) / 2, midY + 0.86, 0.04, 0.04, railLen, 0, { slope });
      for (let k = 0; k < STEPS - 1; k += 3) {
        const n = Math.min(3, STEPS - 1 - k);
        box("glass", C.white, open + (f === 0 ? -0.03 : 0.03), W0 + (k + n / 2) * tread, (k + 1) * rise, 0.012, 0.84, n * tread - 0.03);
      }
      P.blocks.push([u0 - BODY, u1 + BODY, W0 + 0.55, W1 + BODY]);
      stairs.push({ f, u0: u0 + BODY, u1: u1 - BODY, wa: W0 - 0.5, wb: W1 + 0.45 });
    }
    if (hole) {
      const [u0, u1, w0] = hole;
      const open = f === 1 ? u1 : u0; // the side the landing is on
      for (const [cu, cw, su, sw] of [[open, (w0 + W1) / 2, 0.02, W1 - w0], [(u0 + u1) / 2, w0, u1 - u0, 0.02]]) {
        box("glass", C.white, cu, cw, 0.05, su, 0.95, sw);
        box("metal", C.steel, cu, cw, 1.0, Math.max(su, 0.05), 0.05, Math.max(sw, 0.05));
        box("metal", C.steel, cu, cw, 0, Math.max(su, 0.04), 0.05, Math.max(sw, 0.04));
      }
    }

    // ---- Each floor's rooms.
    if (f === 0) {
      // Hall: the front door, a console and mirror, coat hooks and a bench, a runner, a big pendant.
      spot(0, -5.9, 1.5, "outside", "Go outside");
      table(-2.7, -5.4, 0.36, 1.3, 0.8, C.walnut);
      mirror(-HW, -5.4, 0.9, 1.1, 1.25, "+u");
      lampOn("hall", -2.7, -5.85, 0.8, 0.26);
      cyl("gloss", C.potWhite, -2.7, -5.0, 0.8, 0.26, 0.08, 0.3);
      box("metal", C.steel, HW - 0.02, -5.0, 1.7, 0.03, 0.04, 1.3);
      for (const [dw, col] of [[-0.45, C.coat], [-0.05, C.coat2], [0.35, C.rugRed]]) box("matte", col, HW - 0.12, -5.0 + dw, 0.85, 0.16, 0.85, 0.34);
      thing("satin", C.oak, HW - 0.22, -5.0, 0.0, 0.4, 0.46, 1.2);
      for (const dw of [-0.4, -0.1, 0.25]) box("matte", C.charcoal, HW - 0.3, -5.0 + dw, 0.03, 0.26, 0.1, 0.1);
      sit(HW - 0.4, -4.9, -Math.PI / 2, 1.13);
      rug(0, -3.6, 1.3, 4.2, C.rugBlue);
      pendant(0, -3.3, 2.1, 0.55, C.brass);
      plant(2.4, 6.25, 1.25, C.potWhite);
      picture(HW, 3.0, 1.0, 1.3, 1.1, "-u", 2);
      switchAt("hall", 2.35, -WI, "+w", 2.35, -6.0);
      // Kitchen: units along the front and left walls, a hob and hood, a sink under the window, an oven tower and fridge, an island with stools.
      const unitRun = (a0, a1, along, c, sd) => {
        // Base cupboards along a wall (`along`: "u" or "w"; c: the wall's face; sd: into the room).
        const len = a1 - a0;
        const mid = (a0 + a1) / 2;
        const B = (a, d, y, sa, sy, sdp, key, col) => (along === "u" ? box(key, col, a, c + sd * d, y, sa, sy, sdp) : box(key, col, c + sd * d, a, y, sdp, sy, sa));
        B(mid, 0.3, 0.1, len, 0.78, 0.6, "satin", C.greenUnit);
        B(mid, 0.27, 0, len, 0.1, 0.54, "satin", C.charcoal);
        B(mid, 0.32, 0.88, len + 0.02, 0.04, 0.66, "gloss", C.marble);
        const n = Math.round(len / 0.6);
        for (let k = 0; k <= n; k++) B(a0 + (len * k) / n, 0.6, 0.12, 0.006, 0.74, 0.006, "satin", C.charcoal);
        for (let k = 0; k < n; k++) B(a0 + (len * (k + 0.5)) / n, 0.615, 0.78, 0.32, 0.018, 0.02, "metal", C.brass);
        const [su, sw] = along === "u" ? [len, 0.62] : [0.62, len];
        block(along === "u" ? mid : c + sd * 0.31, along === "u" ? c + sd * 0.31 : mid, su, sw);
      };
      unitRun(-UI, -4.9, "u", -WI, 1);
      unitRun(-6.1, -3.0, "w", -UI, 1);
      // The sink, under the window, with its tap.
      box("metal", C.steel, -9.2, -6.38, 0.875, 0.75, 0.05, 0.46);
      box("metal", shade(C.steel, 0.5), -9.2, -6.38, 0.9, 0.62, 0.025, 0.36);
      cyl("metal", C.steel, -9.2, -6.62, 0.92, 0.04, 0.32);
      box("metal", C.steel, -9.2, -6.52, 1.22, 0.025, 0.025, 0.22);
      // The hob and its hood, the oven below it, tiles behind.
      box("gloss", C.black, -5.6, -6.42, 0.92, 0.6, 0.008, 0.52);
      for (const [du, dw, d] of [[-0.14, -0.12, 0.2], [0.14, -0.12, 0.16], [-0.14, 0.12, 0.16], [0.14, 0.12, 0.2]]) cyl("satin", C.charcoal, -5.6 + du, -6.42 + dw, 0.928, d, 0.003);
      box("gloss", C.black, -5.6, -6.105, 0.2, 0.58, 0.58, 0.01);
      box("metal", C.steel, -5.6, -6.08, 0.72, 0.45, 0.025, 0.03);
      box("metal", C.steel, -5.6, -6.47, 1.6, 0.9, 0.12, 0.5);
      box("metal", C.steel, -5.6, -6.6, 1.72, 0.3, CEIL - 1.72, 0.24);
      box("tile", C.bathTile, -5.95, -WI + 0.006, 0.92, 2.1, 0.68, 0.012, 0.6);
      // Wall cupboards beside the hood.
      for (const cu of [-6.55]) {
        box("satin", C.greenUnit, cu, -6.54, 1.48, 0.86, 0.72, 0.36);
        box("metal", C.brass, cu + 0.3, -6.355, 1.52, 0.02, 0.2, 0.02);
      }
      box("satin", C.greenUnit, -11.54, -4.55, 1.48, 0.36, 0.72, 3.0);
      // Oven tower and fridge.
      thing("satin", C.greenUnit, -4.6, -6.4, 0, 0.6, 2.2, 0.62);
      box("gloss", C.black, -4.6, -6.085, 0.85, 0.56, 0.56, 0.01);
      box("gloss", C.black, -4.6, -6.085, 1.47, 0.56, 0.42, 0.01);
      thing("metal", C.steel, -3.68, -6.38, 0, 0.92, 2.0, 0.68);
      box("metal", shade(C.steel, 0.6), -3.68, -6.035, 0.02, 0.006, 1.96, 0.01);
      for (const du of [-0.08, 0.08]) box("metal", C.steel, -3.68 + du, -6.0, 0.9, 0.025, 0.6, 0.04);
      spot(-3.7, -5.4, 1.3, "snack", "Have a snack");
      // A kettle, a bowl of fruit, a board.
      cyl("metal", C.steel, -7.6, -6.45, 0.92, 0.17, 0.22, 0.14);
      box("satin", C.oak, -10.6, -6.45, 0.92, 0.45, 0.02, 0.3);
      // The island, with a bowl of fruit and three stools.
      thing("satin", C.greenUnit, -7.8, -3.55, 0, 2.6, 0.9, 0.9);
      box("satin", C.charcoal, -7.8, -3.55, 0, 2.5, 0.1, 0.84);
      box("gloss", C.marble, -7.8, -3.35, 0.9, 2.8, 0.04, 1.3);
      cyl("gloss", C.potWhite, -7.4, -3.4, 0.94, 0.3, 0.08, 0.34);
      for (const [du, dw, col] of [[-0.06, 0, C.red], [0.07, 0.04, C.yellow], [0, -0.07, C.sage]]) ball("satin", col, -7.4 + du, -3.4 + dw, 1.04, 0.09);
      for (const su of [-8.7, -7.8, -6.9]) {
        cyl("metal", C.charcoal, su, -2.45, 0, 0.36, 0.02);
        cyl("metal", C.steel, su, -2.45, 0, 0.05, 0.72);
        cyl("matte", C.coat, su, -2.45, 0.72, 0.38, 0.06);
        box("metal", C.steel, su, -2.45, 0.28, 0.3, 0.015, 0.015);
        sit(su, -2.45, Math.PI, 1.45, "Sit at the island");
        pendant(su, -3.4, 1.95, 0.26);
      }
      block(-7.8, -2.45, 2.8, 0.4);
      plant(-3.5, -0.5, 1.0);
      spot(-11.1, -0.9, 1.3, "garage", "Open garage");
      switchAt("lf", -3 - PART_T / 2, -3.78, "-u", -3.55, -3.9);
      // Dining room: a long table with six chairs and a light over it, a sideboard and a picture.
      rug(-7.8, 3.6, 3.6, 2.6, C.rugGrey);
      table(-7.8, 3.6, 2.4, 1.0, 0.76, C.walnut);
      for (const du of [-0.8, 0, 0.8]) {
        chair(-7.8 + du, 2.82, "+w", C.cream, C.walnut);
        chair(-7.8 + du, 4.38, "-w", C.cream, C.walnut);
      }
      block(-7.8, 3.6, 2.6, 2.2);
      box("satin", C.black, -7.8, 3.6, 2.0, 1.6, 0.06, 0.12);
      box(glowKey("lb"), C.white, -7.8, 3.6, 1.995, 1.5, 0.008, 0.08);
      for (const du of [-0.7, 0.7]) box("satin", C.black, -7.8 + du, 3.6, 2.06, 0.01, CEIL - 2.06, 0.01);
      thing("satin", C.walnut, -3.32, 3.4, 0, 0.44, 0.8, 2.0);
      for (const dw of [-0.5, 0, 0.5]) box("satin", shade(C.walnut, 0.8), -3.545, 3.4 + dw, 0.12, 0.006, 0.62, 0.48);
      cyl("gloss", C.sage, -3.3, 2.8, 0.8, 0.16, 0.36, 0.1);
      lampOn("lb", -3.3, 4.1, 0.8, 0.3);
      picture(-3 - PART_T / 2, 3.4, 1.4, 0.9, 1.35, "-u", 1);
      plant(-11.3, 6.3, 1.3);
      switchAt("lb", -3 - PART_T / 2, 1.3, "-u", -3.55, 1.5);
      // Living room: the TV on the wall over a low unit, an L-shaped sofa facing it, a rug and low table, a fireplace and armchairs, books, a lamp, plants.
      thing("satin", C.walnut, UI - 0.24, 0, 0, 0.46, 0.48, 2.6);
      for (const dw of [-0.65, 0.65]) box("satin", shade(C.walnut, 0.8), UI - 0.475, dw, 0.08, 0.006, 0.32, 1.24);
      tvSet(UI - 0.05, 0, 2.0, 0.95, "-u");
      P.tvRooms.push(R.right);
      rug(8.9, 0, 3.8, 3.0, C.rugRed);
      sofa(6.95, 0, 3.2, 0.95, "+u", C.sofa, C.sofaSeat, true, false, true);
      sofa(7.48, -2.08, 2.0, 0.95, "+w", C.sofa, C.sofaSeat, true, false, true);
      table(9.0, 0, 0.7, 1.3, 0.38, C.walnut);
      box("matte", C.books[1], 8.95, -0.3, 0.38, 0.24, 0.04, 0.32);
      box("matte", C.books[2], 8.95, -0.3, 0.42, 0.2, 0.03, 0.27);
      plant(9.0, 0.35, 0.35, C.potWhite);
      // (A little plant on the table: not in the way.)
      P.blocks.pop();
      // The fireplace on the back wall, a mantel with things on it, and two armchairs.
      box("matte", C.feature, 10.2, WI - 0.25, 0, 1.9, CEIL, 0.5);
      box("satin", C.charcoal, 10.2, WI - 0.505, 0.0, 1.2, 0.06, 0.4);
      box("gloss", C.black, 10.2, WI - 0.505, 0.25, 0.9, 0.62, 0.02);
      box("fire", C.white, 10.2, WI - 0.52, 0.3, 0.6, 0.18, 0.03);
      box("satin", C.oak, 10.2, WI - 0.55, 1.15, 2.1, 0.07, 0.3);
      cyl("gloss", C.potWhite, 9.6, WI - 0.6, 1.22, 0.12, 0.26, 0.08);
      picture(10.2, WI - 0.5, 0.9, 0.6, 1.45, "-w", 3, C.brass);
      block(10.2, WI - 0.3, 2.1, 0.6);
      sofa(8.95, 5.1, 0.95, 0.9, "+u", C.cream, C.cream, true);
      sofa(11.2, 4.6, 0.95, 0.9, "-u", C.cream, C.cream, true);
      shelves(3.07 + 0.19, 3.0, 3.0, 0.36, 2.1, "+u", 5);
      floorLamp(6.35, 2.0);
      plant(11.3, -6.3, 1.4);
      plant(3.55, 6.3, 1.2, C.potWhite);
      picture(10.25, -WI, 1.3, 0.9, 1.3, "+w", 0);
      switchAt("right", 3 + PART_T / 2, -2.0, "+u", 3.55, -2.15);
    } else if (f === 1) {
      // Landing: a window seat, a plant, a picture.
      sofa(0, -6.25, 2.2, 0.55, "+w", C.cream, C.sage, true, false, false);
      plant(-2.45, -6.3, 1.1);
      picture(-HW, -1.2, 0.8, 1.0, 1.25, "+u", 3);
      rug(0, -3.4, 1.3, 3.6, C.rugGrey);
      switchAt("hall", HW, -2.4, "-u", 2.45, -2.4);
      // Bathroom: a bath under the window, a walk-in shower, a basin and mirror, a loo, a towel rail.
      const bu = -10.82;
      const bw = -6.32;
      box("gloss", C.white, bu, bw, 0, 1.8, 0.52, 0.8);
      box("gloss", C.white, bu, bw, 0.52, 1.82, 0.06, 0.82);
      box("gloss", shade(C.white, 0.85), bu, bw, 0.5, 1.62, 0.08, 0.62);
      box("gloss", C.water, bu, bw, 0.555, 1.6, 0.01, 0.6);
      cyl("metal", C.steel, bu - 0.75, -WI + 0.06, 0.6, 0.04, 0.18);
      box("metal", C.steel, bu - 0.75, -WI + 0.14, 0.75, 0.03, 0.03, 0.16);
      block(bu, bw, 1.8, 0.8);
      P.spots.push({ u: bu, w: bw + 0.4, r: 1.5, id: "lie", label: "Have a bath", pose: { u: bu - 0.35, w: bw, yaw: Math.PI / 2, h: 0.75, kind: "lie" } });
      box("tile", C.bathTile, bu, -WI + 0.006, 0.58, 1.9, 0.42, 0.012, 0.6);
      // The shower: a tray, a glass screen, tiles, a head on a rail.
      box("gloss", C.white, -11.17, -0.62, 0, 1.1, 0.04, 1.1);
      box("glass", C.white, -11.17, -1.16, 0.04, 1.1, 2.0, 0.012);
      box("metal", C.steel, -11.17, -1.16, 2.04, 1.1, 0.025, 0.025);
      box("tile", C.bathTile, -UI + 0.006, -0.62, 0.04, 0.012, 2.2, 1.1, 0.6);
      box("tile", C.bathTile, -11.17, -PART_T / 2 - 0.006, 0.04, 1.1, 2.2, 0.012, 0.6);
      box("metal", C.steel, -UI + 0.03, -0.62, 1.0, 0.02, 1.1, 0.02);
      cyl("metal", C.steel, -UI + 0.18, -0.62, 1.98, 0.2, 0.02);
      box("metal", C.steel, -UI + 0.09, -0.62, 2.04, 0.18, 0.02, 0.02);
      block(-11.17, -1.16, 1.1, 0.02);
      // The basin on a unit, a mirror over it.
      thing("satin", C.walnut, -8.0, -0.33, 0.2, 1.2, 0.6, 0.48);
      box("gloss", C.white, -8.0, -0.36, 0.8, 0.6, 0.12, 0.42);
      cyl("metal", C.steel, -8.0, -0.14, 0.92, 0.035, 0.22);
      box("metal", C.steel, -8.0, -0.22, 1.12, 0.025, 0.025, 0.16);
      mirror(-8.0, -PART_T / 2, 1.0, 0.8, 1.25, "-w");
      // The loo.
      box("gloss", C.white, -3.24, -5.6, 0.0, 0.2, 0.82, 0.42);
      cyl("gloss", C.white, -3.58, -5.6, 0, 0.36, 0.4, 0.44);
      cyl("gloss", C.white, -3.6, -5.6, 0.4, 0.44, 0.03);
      block(-3.45, -5.6, 0.62, 0.45);
      // A towel rail with towels, a mat, a plant.
      for (let k = 0; k < 4; k++) box("metal", C.steel, -3.11, -1.2, 0.5 + k * 0.25, 0.02, 0.02, 0.6);
      box("matte", C.white, -3.13, -1.2, 0.7, 0.04, 0.55, 0.45);
      box("matte", C.sage, -3.14, -1.0, 1.05, 0.05, 0.4, 0.3);
      rug(-10.82, -5.55, 0.8, 0.5, C.white, C.bathTile);
      plant(-4.0, -6.3, 0.7, C.potWhite);
      switchAt("lf", -3 - PART_T / 2, -3.78, "-u", -3.55, -3.9);
      // Second bedroom: a bed, a bedside table, a desk under the window, a wardrobe, shelves.
      bed(-6.3, 1.2, 1.4, 2.1, "-w", C.duvet2);
      bedside("lb", -7.35, 0.35);
      table(-11.38, 3.4, 0.6, 1.4, 0.75, C.ash, C.charcoal);
      box("satin", C.charcoal, -11.4, 3.4, 0.75, 0.3, 0.02, 0.4);
      box("gloss", C.black, -11.5, 3.4, 0.77, 0.02, 0.24, 0.38);
      chair(-10.7, 3.4, "-u", C.sofaSeat, C.charcoal);
      wardrobe(-3.39, 3.3, 2.4, "-u");
      shelves(-4.8, WI - 0.18, 1.6, 0.34, 1.8, "-w", 4);
      rug(-6.3, 3.0, 2.2, 1.6, C.rugBlue);
      switchAt("lb", -3 - PART_T / 2, 1.3, "-u", -3.55, 1.5);
      // Main bedroom: a big bed under a picture, bedside lamps, a TV at its foot, a wardrobe wall, a dressing table, an armchair.
      bed(10.62, 0, 1.9, 2.1, "+u", C.duvet);
      bedside("right", 11.45, -1.35);
      bedside("right", 11.45, 1.35);
      picture(UI, 0, 1.4, 0.8, 1.45, "-u", 0);
      rug(10.0, 0, 3.4, 3.0, C.rugGrey);
      thing("satin", C.walnut, 6.9, 0, 0, 0.45, 0.55, 1.8);
      box("satin", C.black, 6.95, 0, 0.55, 0.2, 0.04, 0.3);
      box("satin", C.black, 6.95, 0, 0.59, 0.05, 0.12, 0.06);
      tvSet(6.95, 0, 1.6, 0.67, "+u");
      P.tvRooms.push(R.right);
      wardrobe(10.22, WI - 0.31, 2.9, "-w");
      table(10.2, -6.45, 1.2, 0.45, 0.75, C.walnut);
      mirror(10.2, -WI, 0.8, 0.9, 1.15, "+w");
      cyl("matte", C.cream, 10.2, -5.95, 0, 0.42, 0.45);
      sofa(4.3, -5.4, 0.95, 0.9, "+w", C.cream, C.cream, true);
      plant(3.6, 6.3, 1.2);
      switchAt("right", 3 + PART_T / 2, -1.85, "+u", 3.55, -2.15);
    } else {
      // Landing: a reading chair and lamp, a window seat, a plant.
      sofa(-2.43, 3.3, 0.9, 0.9, "+u", C.orange, C.orange, true);
      floorLamp(-2.5, 4.55);
      sofa(0, -6.25, 2.2, 0.55, "+w", C.cream, C.rugBlue, true, false, false);
      plant(2.45, -6.3, 1.1);
      switchAt("hall", HW, -2.4, "-u", 2.45, -2.4);
      // Gym: a mirror wall, a running machine facing the window, a weights bench, a rack of weights, a mat.
      mirror(-3 - PART_T / 2, -5.15, 2.6, 2.1, 0.15, "-u");
      thing("satin", C.black, -9.2, -4.6, 0, 0.8, 0.2, 1.9);
      box("matte", C.charcoal, -9.2, -4.6, 0.2, 0.55, 0.02, 1.6);
      for (const du of [-0.36, 0.36]) box("metal", C.steel, -9.2 + du, -5.45, 0.2, 0.05, 1.05, 0.05);
      box("gloss", C.black, -9.2, -5.48, 1.2, 0.7, 0.32, 0.12);
      box("metal", C.steel, -9.2, -5.38, 1.0, 0.8, 0.04, 0.04);
      thing("satin", C.black, -6.3, -2.3, 0.38, 0.32, 0.1, 1.3);
      for (const dw of [-0.55, 0.55]) box("metal", C.steel, -6.3, -2.3 + dw, 0, 0.3, 0.38, 0.05);
      for (const du of [-0.5, 0.5]) box("metal", C.steel, -6.3 + du, -2.9, 0, 0.05, 1.15, 0.05);
      box("metal", C.steel, -6.3, -2.9, 1.12, 1.6, 0.03, 0.03);
      for (const du of [-0.68, 0.68]) cyl("satin", C.black, -6.3 + du, -2.9, 1.02, 0.34, 0.06);
      P.spots.push({ u: -6.3, w: -2.3, r: 1.4, id: "lie", label: "Lie on the bench", pose: { u: -6.3, w: -2.0, yaw: Math.PI, h: 0.72, kind: "lie" } });
      thing("metal", C.steel, -8.5, -0.36, 0, 1.4, 0.75, 0.5);
      for (let k = 0; k < 6; k++) {
        const du = -0.6 + k * 0.24;
        box("satin", C.black, -8.5 + du, -0.36, 0.75, 0.05, 0.12, 0.3);
        box("metal", C.steel, -8.5 + du, -0.36, 0.8, 0.03, 0.03, 0.14);
      }
      rug(-10.7, -1.6, 0.7, 1.8, C.rugBlue, C.rugBlue);
      switchAt("lf", -3 - PART_T / 2, -3.78, "-u", -3.55, -3.9);
      // Study: a desk under the window with a screen and a chair, a wall of books, a sofa, a picture.
      table(-8.5, 6.2, 1.8, 0.75, 0.75, C.walnut, C.charcoal);
      box("gloss", C.black, -8.5, 6.38, 0.95, 0.9, 0.5, 0.03);
      box("satin", C.charcoal, -8.5, 6.4, 0.75, 0.25, 0.2, 0.06);
      box("satin", C.charcoal, -8.5, 6.0, 0.75, 0.45, 0.02, 0.15);
      chair(-8.5, 5.4, "+w", C.charcoal, C.charcoal);
      shelves(-9.2, 0.07 + 0.18, 4.4, 0.36, 2.2, "+w", 6);
      sofa(-3.55, 3.4, 2.0, 0.9, "-u", C.sofa, C.sofaSeat, true);
      picture(-3 - PART_T / 2, 3.4, 1.3, 0.8, 1.45, "-u", 2);
      rug(-7.5, 3.2, 2.6, 2.0, C.rugRed);
      plant(-11.3, 6.3, 1.2);
      switchAt("lb", -3 - PART_T / 2, 1.3, "-u", -3.55, 1.5);
      // Cinema: dark walls, a screen the width of the end wall, two rows of big seats, little lights along the steps.
      const pan = 0.02;
      box("matte", C.panel, 7.4, -WI + pan / 2, 0, 8.6, CEIL, pan);
      box("matte", C.panel, 7.4, WI - pan / 2, 0, 8.6, CEIL, pan);
      box("matte", C.panel, UI - pan / 2, 0, 0, pan, CEIL, 13.4);
      box("matte", C.panel, 3 + PART_T / 2 + pan / 2, (-WI + rightDoor[0] - 0.08) / 2, 0, pan, CEIL, rightDoor[0] - 0.08 + WI);
      box("matte", C.panel, 3 + PART_T / 2 + pan / 2, (WI + rightDoor[1] + 0.08) / 2, 0, pan, CEIL, WI - rightDoor[1] - 0.08);
      box("satin", C.black, UI - 0.06, 0, 0.45, 0.06, 2.4, 7.4);
      const sp = MeshBuilder.CreatePlane("homeScreen", { width: 7.2, height: 2.25 }, scene);
      const [sx, sz] = at(UI - 0.095, 0);
      sp.position.set(sx, P.y + 0.5 + 1.125, sz);
      sp.rotation.y = yaw;
      sp.material = tvMat;
      sp.isPickable = false;
      P.screens.push(sp);
      P.tvRooms.push(R.right);
      box("satin", C.walnut, 6.0, 0, 0, 2.0, 0.3, 8.0);
      block(6.0, 0, 2.0, 8.0);
      for (let k = 0; k < 8; k++) box(glowKey("right"), C.white, 7.0, -3.5 + k, 0.12, 0.01, 0.03, 0.18);
      for (const [u, raise] of [[8.4, 0], [6.0, 0.3]]) {
        for (const w of [-2.2, 0, 2.2]) {
          box("matte", C.seatRed, u, w, raise, 0.95, 0.45, 0.9);
          box("matte", C.seatRed, u - 0.4, w, raise + 0.45, 0.25, 0.65, 0.9);
          for (const dw of [-0.52, 0.52]) box("matte", C.black, u, w + dw, raise, 0.95, 0.66, 0.16);
          cyl("metal", C.steel, u + 0.25, w + 0.52, raise + 0.66, 0.08, 0.02);
          P.spots.push({ u: u + 0.1, w, r: 1.6, id: "sit", label: "Sit down", pose: { u: u + 0.05, w, yaw: Math.PI / 2, h: 1.12 + raise, kind: "sit" } });
        }
        block(u, 0, 1.0, 6.4);
      }
      switchAt("right", 3 + PART_T / 2 + 0.03, -1.85, "+u", 3.55, -2.15);
    }

    P.meshes = K.merge((key) => (key.startsWith("glow:") ? lights[`${f}:${key.slice(5)}`].glow : M[key]), `homeIn${f}`);
    floors.push(P);
  }
  // Each room's light reaches only its own floor. And a soft light all over
  // each floor, for the light that bounces off the walls (ceilings aren't dark
  // in a lit room): brighter the more of its lamps are on.
  const fills = floors.map((P) => {
    const h = new HemisphericLight(`homeFill${P.f}`, new Vector3(0, -1, 0), scene);
    h.diffuse = new Color3(1, 0.95, 0.88);
    h.groundColor = new Color3(0.55, 0.52, 0.48);
    h.specular = Color3.Black();
    h.includedOnlyMeshes = [...P.meshes, ...P.doorMeshes];
    h.setEnabled(false);
    return h;
  });
  const setFill = (f) => {
    const keys = ROOMS.map((r) => lights[`${f}:${r}`]);
    fills[f].intensity = 0.05 + 0.3 * (keys.filter((L) => L.on).length / keys.length);
  };
  for (let f = 0; f < 3; f++) setFill(f);
  for (const L of Object.values(lights)) {
    const P = floors[L.f];
    L.light.includedOnlyMeshes = [...P.meshes, ...P.doorMeshes];
  }
  const all = [...floors.flatMap((P) => [...P.meshes, ...P.doorMeshes, ...P.screens])];
  for (const m of all) m.setEnabled(false);

  // ---------- You, walking about ----------
  const st = { on: false, u: 0, w: -5.6, h: 0, eyeH: EYE, yaw: 0, pitch: 0, pose: null, lookYaw: 0, lookPitch: 0 };
  const inRect = (r, u, w) => u > r[0] && u < r[1] && w > r[2] && w < r[3];
  const floorNow = () => Math.max(0, Math.min(2, Math.round(st.h / S)));
  // The height of the floor or stair you'd stand on at (u, w), coming from height h; or null (a wall, a table, a drop).
  const ground = (u, w, h) => {
    let best = null;
    for (const s of stairs) {
      if (u <= s.u0 || u >= s.u1 || w <= s.wa || w >= s.wb) continue;
      const t = Math.max(0, Math.min(1, (w - W0) / (W1 - W0)));
      const y = s.f * S + t * S;
      if (Math.abs(y - h) < 0.45 && (best === null || Math.abs(y - h) < Math.abs(best - h))) best = y;
    }
    for (const P of floors) {
      const y = P.f * S;
      if (Math.abs(y - h) >= 0.45) continue;
      if (!P.walk.some((r) => inRect(r, u, w))) continue;
      if (P.holes.some((r) => inRect(r, u, w)) || P.blocks.some((r) => inRect(r, u, w))) continue;
      if (best === null || Math.abs(y - h) < Math.abs(best - h)) best = y;
    }
    return best;
  };
  let shown = false;
  const show = (on) => {
    if (shown === on) return;
    shown = on;
    for (const m of all) m.setEnabled(on);
    for (const L of Object.values(lights)) L.light.setEnabled(on && L.on);
    for (const h of fills) h.setEnabled(on);
  };
  // (Other lights in the world, street lamps and headlights, never shine through the walls.)
  let excluded = false;
  const keepOutsideLightsOut = () => {
    if (excluded) return;
    excluded = true;
    const mine = new Set([...Object.values(lights).map((L) => L.light), ...fills]);
    for (const l of scene.lights) if (!mine.has(l)) l.excludedMeshes.push(...all);
  };
  const setLight = (key, on) => {
    const L = lights[key];
    L.on = on;
    L.light.setEnabled(shown && on);
    L.glow.emissiveColor.set(on ? 1.7 : 0.02, on ? 1.5 : 0.02, on ? 1.1 : 0.02);
    setFill(L.f);
  };
  const tvHere = () => {
    const P = floors[floorNow()];
    return P.tvRooms.some((r) => inRect(r, st.pose ? st.pose.u : st.u, st.pose ? st.pose.w : st.w));
  };
  const goTo = (f, u, w, look) => {
    st.h = f * S;
    st.eyeH = st.h + EYE;
    st.u = u;
    st.w = w;
    st.yaw = look;
    st.pitch = 0;
    st.pose = null;
  };

  return {
    meshes: all,
    get on() {
      return st.on;
    },
    get floor() {
      return floorNow();
    },
    // Come in: just inside the front door, facing down the hall.
    enter() {
      keepOutsideLightsOut();
      st.on = true;
      show(true);
      goTo(0, 0, -5.6, 0);
    },
    leave() {
      st.on = false;
      st.pose = null;
      show(false);
    },
    // (For tests: stand somewhere on a floor, looking a given way.)
    _go: goTo,
    _state: st,
    _lights: lights,
    // (The windows are real now: nothing to do at dusk but what the lamps do.)
    setNight() {},
    // Each frame: the stick walks (up and down) and turns (sideways); sitting or lying, it looks about.
    update(dt, stickX, stickY) {
      if (tv.on && tvHere()) {
        tv.t += dt;
        if ((tv.due -= dt) <= 0) {
          tv.due = 0.1;
          drawTv();
        }
      }
      // Doors open as you come up to them, and swing shut behind you.
      const f = floorNow();
      for (const d of doors) {
        const want = d.auto && d.f === f && !st.pose && Math.hypot(st.u - d.mid[0], st.w - d.mid[1]) < (d.angle > 0.1 ? 2.4 : 1.9) ? 1.65 : 0;
        d.angle += Math.max(-dt * 2.6, Math.min(dt * 2.6, want - d.angle));
        const cu = d.closed[0] * Math.cos(d.angle) + d.opened[0] * Math.sin(d.angle);
        const cw = d.closed[1] * Math.cos(d.angle) + d.opened[1] * Math.sin(d.angle);
        const [hx, hz] = at(d.hinge[0], d.hinge[1]);
        d.mesh.position.set(hx, base + d.f * S, hz);
        d.mesh.rotation.y = Math.atan2(F.tx * cu + F.nx * cw, F.tz * cu + F.nz * cw);
      }
      if (st.pose) {
        st.lookYaw = Math.max(-1.5, Math.min(1.5, st.lookYaw + stickX * 1.6 * dt));
        st.lookPitch = Math.max(-0.7, Math.min(0.9, st.lookPitch - stickY * 1.1 * dt));
      } else {
        st.yaw += stickX * 1.9 * dt;
        const step = -stickY * 2.6 * dt;
        const du = Math.sin(st.yaw) * step;
        const dw = Math.cos(st.yaw) * step;
        for (const [mu, mw] of [[du, dw], [du, 0], [0, dw]]) {
          if (!mu && !mw) continue;
          const y = ground(st.u + mu, st.w + mw, st.h);
          if (y === null) continue;
          st.u += mu;
          st.w += mw;
          st.h = y;
          break;
        }
        // (A look up or down the stairs as you climb them.)
        const onStairs = stairs.some((s) => st.u > s.u0 && st.u < s.u1 && st.w > W0 && st.w < W1 && Math.abs(st.h - s.f * S) > 0.05 && Math.abs(st.h - (s.f + 1) * S) > 0.05);
        const goal = onStairs ? (Math.cos(st.yaw) > 0 ? 0.18 : -0.3) * Math.sign(Math.abs(stickY) > 0.1 ? 1 : 0) : 0;
        st.pitch += (goal - st.pitch) * Math.min(1, dt * 3);
      }
      st.eyeH += (st.h + EYE - st.eyeH) * Math.min(1, dt * 12);
    },
    // What you can do right now: up to three [{ id, label }].
    actions() {
      const out = [];
      if (st.pose) {
        out.push({ id: "stand", label: st.pose.kind === "lie" ? "Get up" : "Stand up" });
        if (st.pose.sleep) out.push({ id: "sleep", label: "Sleep until morning" });
      } else {
        const P = floors[floorNow()];
        const near = P.spots
          .map((p, i) => ({ p, i, d: Math.hypot(p.u - st.u, p.w - st.w) }))
          .filter((o) => o.d < o.p.r && Math.abs(st.h - P.f * S) < 0.3)
          .sort((a, b) => a.d - b.d)
          .slice(0, 2);
        for (const o of near) out.push({ id: `spot:${floorNow()}:${o.i}`, label: o.p.id === "light" ? (lights[o.p.room].on ? "Lights off" : "Lights on") : o.p.label });
      }
      if (tvHere()) {
        if (out.length < 3) out.push({ id: "tv", label: tv.on ? "TV off" : "TV on" });
        if (tv.on && out.length < 3) out.push({ id: "channel", label: `Next channel (${CHANNELS[tv.channel]})` });
      }
      return out;
    },
    // Do one. Returns what main.js must do about it, if anything:
    // "outside", "garage", "sleep", or { toast }.
    act(id) {
      if (id === "stand") {
        st.pose = null;
        return null;
      }
      if (id === "sleep") return "sleep";
      if (id === "tv") {
        tv.on = !tv.on;
        drawTv();
        return null;
      }
      if (id === "channel") {
        tv.channel = (tv.channel + 1) % CHANNELS.length;
        drawTv();
        return null;
      }
      const [, fs, is] = id.split(":");
      const p = floors[Number(fs)]?.spots[Number(is)];
      if (!p) return null;
      if (p.id === "outside" || p.id === "garage") return p.id;
      if (p.id === "snack") return { toast: "You had a snack" };
      if (p.id === "light") setLight(p.room, !lights[p.room].on);
      else if (p.pose) {
        st.pose = p.pose;
        st.lookYaw = 0;
        st.lookPitch = p.pose.kind === "lie" ? 0.25 : 0;
      }
      return null;
    },
    // Your eye, and a point one metre ahead of it.
    view() {
      const P = st.pose;
      const [x, z] = at(P ? P.u : st.u, P ? P.w : st.w);
      const look = P ? P.yaw + st.lookYaw : st.yaw;
      const pitch = P ? st.lookPitch : st.pitch;
      const fu = Math.sin(look) * Math.cos(pitch);
      const fw = Math.cos(look) * Math.cos(pitch);
      const y = base + (P ? floorNow() * S + P.h : st.eyeH);
      return { eye: [x, y, z], ahead: [x + F.tx * fu + F.nx * fw, y + Math.sin(pitch), z + F.tz * fu + F.nz * fw] };
    },
  };
}
