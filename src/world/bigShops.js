import { Color3, DynamicTexture, Mesh, MeshBuilder, Texture, VertexBuffer } from "@babylonjs/core";
import { inTown } from "./road.js";
import { EDGE, PAD_U, PAD_W, levelGround } from "./carParks.js";
import { ISLANDS } from "./layout.js";
import { plainMaterial, rgb } from "./materials.js";

// The big shops you drive to, out on Britain's roads: a supermarket, a toy
// shop, a pet shop and a fish and chip shop. Each is a car park open along
// the road with the shop at the back of it. Park, get out, and go in by the
// glass doors (shops.js; what's inside is bigShopRooms.js).
//
// Planned before the ground is built, as the car parks are (carParks.js),
// and in the same frame: u along the road, w away from it.
//
//   w from EDGE:  0 - 7      the way in, along the road
//                 7 - 12.5   a row of bays, with a path through the middle
//                 13 - 17    the pavement in front of the shop
//                 17 - 30    the shop

const BAY = 2.7;
const DEPTH = 5.5;
const LIFT = 0.04; // (the yard's top, above the road's middle: as the road's own surface)
const FRONT = EDGE + 17; // the shop's front wall
const BACK = EDGE + 30;
const PATH = 2.2; // half the width of the path to the doors
const DOOR = 1.5; // half the width of the doors

// `near`: where it would best be. `half`: half the building's width.
const DEFS = [
  { id: "supermarket", name: "Greenfields Supermarket", sign: "GREENFIELDS", small: "supermarket", near: [340, -500], half: 17, high: 6.4, wall: "#f3f1ea", trim: "#2f7d3b", signBack: "#2f7d3b", signInk: "#ffffff" },
  { id: "toys", name: "The Toy Box", sign: "THE TOY BOX", small: "toy shop", near: [-200, 60], half: 14, high: 6, wall: "#ffd75e", trim: "#d8342b", signBack: "#d8342b", signInk: "#ffe45c" },
  { id: "pets", name: "Happy Paws", sign: "HAPPY PAWS", small: "pet shop", near: [-60, 700], half: 13, high: 5.4, wall: "#e9f3f7", trim: "#1f7fa6", signBack: "#1f7fa6", signInk: "#ffffff" },
  { id: "chips", name: "The Jolly Cod", sign: "THE JOLLY COD", small: "fish and chips", near: [150, -650], half: 10, high: 4.6, wall: "#f7f4ec", trim: "#1c4a8a", signBack: "#1c4a8a", signInk: "#ffffff" },
];

// Finds a place for each, by a straight and nearly level stretch of road,
// and levels the ground there.
export function planBigShops(world) {
  const def = ISLANDS.find((d) => d.id === "britain");
  const places = candidates(world, def);
  const shops = [];
  for (const d of DEFS) {
    let best = null;
    let bestScore = Infinity;
    for (const c of places) {
      if (shops.some((s) => Math.hypot(s.x - c.x, s.z - c.z) < 100)) continue;
      const score = Math.hypot(c.x - d.near[0], c.z - d.near[1]) / 60 + Math.abs(c.grade) * 90 + c.dev * 6 + c.rough * 0.35 + (c.side === -1 ? 0 : 0.8);
      if (score < bestScore) {
        bestScore = score;
        best = c;
      }
    }
    if (best) shops.push({ ...best, ...d, island: def });
    else console.warn("No room for", d.name);
  }
  for (const s of shops) {
    levelGround(world, s);
    const w1 = EDGE + PAD_W + 4;
    const [x, z] = s.at(0, (w1 - 2) / 2);
    (world.clearAreas ??= []).push({ x, z, r: Math.hypot(PAD_U + 5, (w1 + 2) / 2) + 1, ux: s.tx, uz: s.tz, hu: PAD_U + 5, hw: (w1 + 2) / 2 });
    // (The bays: either side of the path to the doors.)
    s.bays = [];
    for (const side of [-1, 1]) {
      for (let k = 0; k < 6; k++) {
        const [bx, bz] = s.at(side * (PATH + BAY * (k + 0.5)), EDGE + 7 + DEPTH / 2);
        s.bays.push({ x: bx, z: bz, yaw: Math.atan2(s.nx, s.nz), pick: ((k * 7 + side * 3 + s.name.length * 5 + 20) % 11) / 11 });
      }
    }
    // Its door, for going in on foot (shops.js): where, and which way is out.
    const [dx, dz] = s.at(0, FRONT);
    s.door = { name: s.name, big: s.id, style: "roadside", x: dx, z: dz, nx: -s.nx, nz: -s.nz, y: s.y, reach: 3.2 };
  }
  return shops;
}

function candidates(world, def) {
  const net = world.network;
  const isl = world.islandById(def.id);
  const out = [];
  for (const road of net.roads) {
    if (road.island !== def.id || road.style || road.motorway || road.hw) continue;
    const n = road.count;
    const at = (i) => (road.closed ? ((i % n) + n) % n : i);
    const h = (i) => road.heights[at(i)];
    for (let i = 14; i < n - 14; i += 3) {
      const [ox, oz] = road.points[i];
      if (inTown(ox, oz, 15) || net.isNearMeeting(ox, oz, 34)) continue;
      const y = h(i);
      const grade = (h(i + 11) - h(i - 11)) / 44;
      if (Math.abs(grade) > 0.03) continue;
      let dev = 0;
      let bad = false;
      for (let k = -13; k <= 13; k++) {
        dev = Math.max(dev, Math.abs(h(i + k) - (y + grade * 2 * k)));
        bad ||= road.bridge[at(i + k)] || !!road.gone?.[at(i + k)];
      }
      if (bad || dev > 0.16) continue;
      const [tx, tz] = road.tangents[i];
      if ([-12, 12].some((k) => road.tangents[at(i + k)][0] * tx + road.tangents[at(i + k)][1] * tz < 0.98)) continue; // (straight)
      for (const side of [1, -1]) {
        const p = { road, index: i, side, ox, oz, tx, tz, nx: side * tz, nz: -side * tx, y, grade, dev };
        p.at = (u, w) => [ox + tx * u + p.nx * w, oz + tz * u + p.nz * w];
        let rough = 0;
        let ok = true;
        for (let u = -PAD_U - 4; u <= PAD_U + 4 && ok; u += 4) {
          for (let w = EDGE + 1; w <= EDGE + PAD_W + 6; w += 4) {
            const [x, z] = p.at(u, w);
            const base = isl.contains(x, z) ? isl.baseHeight(x, z) : -10;
            if (base < 2.5 || inTown(x, z, 6) || world.getRoadDistance(x, z) < w - 2 || !world.isClear(x, z) || def.landmarks.some((lm) => Math.hypot(x - lm.x, z - lm.z) < (lm.base ?? 30) / 2 + 22)) {
              ok = false;
              break;
            }
            rough = Math.max(rough, Math.abs(base - y));
          }
        }
        if (!ok || rough > 9) continue;
        [p.x, p.z] = p.at(0, EDGE + PAD_W / 2);
        out.push({ ...p, rough });
      }
    }
  }
  return out;
}

// The shop fronts seen through their glass (one row each) and the signs.
function frontPictures(scene, shops) {
  const t = new DynamicTexture("bigShopFronts", { width: 1024, height: 1024 }, scene, true, Texture.TRILINEAR_SAMPLINGMODE);
  t.anisotropicFilteringLevel = 4;
  const g = t.getContext();
  const H = 160;
  const COLS = ["#d8342b", "#2e6db4", "#f2b01e", "#3f9a4f", "#8e44ad", "#e8742a", "#f4f1e8", "#16a085"];
  shops.forEach((s, k) => {
    const y = k * H;
    // Inside: a bright room, its lamps, and rows of goods.
    const sky = g.createLinearGradient(0, y, 0, y + H);
    sky.addColorStop(0, "#fff4d8");
    sky.addColorStop(0.55, "#f0dcb4");
    sky.addColorStop(1, "#a08a6a");
    g.fillStyle = sky;
    g.fillRect(0, y, 1024, H);
    g.fillStyle = "#ffffff";
    for (let x = 30; x < 1024; x += 120) g.fillRect(x, y + 12, 70, 6);
    for (let x = 14, i = 0; x < 1000; x += 92, i++) {
      if (s.id === "chips") {
        // Tables with lamps over them.
        g.fillStyle = "#1c4a8a";
        g.fillRect(x + 28, y + 30, 26, 14);
        g.fillStyle = "#8a5a34";
        g.fillRect(x + 10, y + 96, 62, 8);
        g.fillRect(x + 36, y + 104, 10, 46);
        continue;
      }
      g.fillStyle = "#6b4f38";
      g.fillRect(x, y + 48, 78, 106);
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 7; c++) {
          g.fillStyle = COLS[(i * 3 + r * 5 + c * 2 + k) % COLS.length];
          const hh = 12 + ((i + r * 3 + c * 5) % 3) * 3;
          g.fillRect(x + 4 + c * 10.3, y + 52 + r * 25 + (20 - hh), 8.4, hh);
        }
      }
    }
    // The frames between the panes.
    g.fillStyle = "#30363c";
    for (let x = 0; x <= 1024; x += 128) g.fillRect(x - 4, y, 8, H);
    g.fillRect(0, y, 1024, 5);
    g.fillRect(0, y + H - 7, 1024, 7);
    // A shine across the glass.
    g.fillStyle = "rgba(255,255,255,0.14)";
    for (let x = 20; x < 1024; x += 256) {
      g.beginPath();
      g.moveTo(x + 60, y + 5);
      g.lineTo(x + 110, y + 5);
      g.lineTo(x + 50, y + H - 7);
      g.lineTo(x, y + H - 7);
      g.fill();
    }
  });
  // The signs: on the shop (left) and, with what it sells, by the road (right).
  g.textAlign = "center";
  g.textBaseline = "middle";
  shops.forEach((s, k) => {
    const y = 640 + k * 96;
    g.fillStyle = s.signBack;
    g.fillRect(0, y, 1024, 96);
    g.fillStyle = s.signInk;
    g.font = "900 62px Segoe UI, Helvetica, Arial, sans-serif";
    g.fillText(s.sign, 300, y + 51, 560);
    g.font = "900 46px Segoe UI, Helvetica, Arial, sans-serif";
    g.fillText(s.sign, 812, y + 32, 400);
    g.font = "700 32px Segoe UI, Helvetica, Arial, sans-serif";
    g.fillText(s.small, 812, y + 74, 400);
  });
  t.update(true);
  return t;
}

export function buildBigShops(scene, world, colliders, shops, parkMats) {
  if (!shops.length) return { meshes: [], casters: [], lampSpots: [], doors: [] };
  const solid = (name, roughness, metallic = 0) => plainMaterial(scene, name, rgb(1, 1, 1), { roughness, metallic });
  const mats = {
    paint: solid("bigShopPaint", 0.8),
    gloss: solid("bigShopGloss", 0.3),
    metal: solid("bigShopMetal", 0.35, 0.7),
    yard: parkMats.yard,
    line: parkMats.line,
    front: solid("bigShopFront", 0.25),
    sign: solid("bigShopSign", 0.5),
  };
  // (Lit from inside at night: nightlights.js.)
  mats.front.albedoTexture = mats.front.emissiveTexture = mats.sign.albedoTexture = mats.sign.emissiveTexture = frontPictures(scene, shops);
  mats.front.metadata = mats.sign.metadata = { windows: true };
  for (const m of [mats.front, mats.sign]) m.emissiveColor = Color3.Black();

  const groups = new Map();
  let at = ""; // (which shop is being built)
  const add = (mat, m, col) => {
    if (col) {
      const c = Color3.FromHexString(col).toLinearSpace();
      const n = m.getTotalVertices();
      const cols = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) cols.set([c.r, c.g, c.b, 1], i * 4);
      m.setVerticesData(VertexBuffer.ColorKind, cols);
    }
    // (Each shop's own, so the ones out of sight aren't drawn.)
    const key = `${at}|${mat}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(m);
    return m;
  };
  const lampSpots = [];
  shops.forEach((s, row) => {
    at = s.id;
    const yaw = Math.atan2(-s.tz, s.tx);
    const out = Math.atan2(s.nx, s.nz); // (for a plane whose face looks at the road)
    const put = (m, u, y, w) => {
      const [x, z] = s.at(u, w);
      m.position.set(x, s.y + y, z);
      return m;
    };
    const box = (mat, col, u, w, y, su, sy, sw, turn = 0) => {
      const m = put(MeshBuilder.CreateBox("bigShop", { width: su, height: sy, depth: sw }, scene), u, y + sy / 2, w);
      m.rotation.y = yaw + turn;
      return add(mat, m, col);
    };
    const ball = (mat, col, u, w, y, d, sy = 1, sw = 1) => {
      const m = put(MeshBuilder.CreateSphere("bigShop", { diameterX: d, diameterY: d * sy, diameterZ: d * sw, segments: 8 }, scene), u, y, w);
      m.rotation.y = yaw;
      return add(mat, m, col);
    };
    const cyl = (mat, col, u, w, y, d, h, top = d) => add(mat, put(MeshBuilder.CreateCylinder("bigShop", { diameterBottom: d, diameterTop: top, height: h, tessellation: 16 }, scene), u, y + h / 2, w), col);
    // A picture facing the road (or back from it, or along it): part of the fronts' texture.
    const picture = (mat, u, w, y, wide, high, [u0, v0, u1, v1], face = out) => {
      const m = put(MeshBuilder.CreatePlane("bigShop", { width: wide, height: high }, scene), u, y, w);
      m.rotation.y = face;
      m.setVerticesData(VertexBuffer.UVKind, [u0, v0, u1, v0, u1, v1, u0, v1]);
      return add(mat, m, "#ffffff");
    };
    const FACE = 1024;
    const frontUV = (a, b) => [a, 1 - ((row + 1) * 160 - 1) / FACE, b, 1 - (row * 160 + 1) / FACE];
    const signUV = (a, b) => [a / FACE, 1 - (640 + (row + 1) * 96 - 1) / FACE, b / FACE, 1 - (640 + row * 96 + 1) / FACE];

    // ---- The yard: tarmac sloping as the road does, bays, the path, the pavement.
    const sloped = (mat, u0, u1, w0, w1, y, col, tile = 6) => {
      const m = new Mesh("bigShop", scene);
      const P = (u, w) => {
        const [x, z] = s.at(u, w);
        return [x, s.y + s.grade * u + y, z];
      };
      const p = [P(u0, w0), P(u1, w0), P(u1, w1), P(u0, w1)];
      m.setVerticesData(VertexBuffer.PositionKind, p.flat());
      m.setVerticesData(VertexBuffer.NormalKind, [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]);
      m.setVerticesData(VertexBuffer.UVKind, [u0, w0, u1, w0, u1, w1, u0, w1].map((v) => v / tile));
      // (Wound to face up, whichever side of the road it's on.)
      const a = [p[1][0] - p[0][0], p[1][2] - p[0][2]];
      const b = [p[2][0] - p[0][0], p[2][2] - p[0][2]];
      m.setIndices(a[1] * b[0] - a[0] * b[1] > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]);
      return add(mat, m, col);
    };
    sloped("yard", -PAD_U, PAD_U, EDGE, EDGE + PAD_W, LIFT);
    world.surface.addPad(...s.at(0, EDGE + PAD_W / 2), s.tx, s.tz, PAD_U, PAD_W / 2, s.y + LIFT, s.grade);
    for (const side of [-1, 1]) {
      for (let k = 0; k <= 6; k++) {
        const u = side * (PATH + k * BAY);
        sloped("line", u - 0.06, u + 0.06, EDGE + 7, EDGE + 7 + DEPTH, LIFT + 0.012, null, 1);
      }
      for (const d of [5, 11]) {
        // (A lamp at the back of the bays.)
        const u = side * (d + 3);
        box("metal", "#33373b", u, EDGE + 12.9, 0, 0.2, 5.6, 0.2);
        box("metal", "#33373b", u, EDGE + 12.6, 5.5, 0.6, 0.16, 1.1);
        const [x, z] = s.at(u, EDGE + 12.9);
        colliders.addCircle(x, z, 0.2);
        if (d === 5) lampSpots.push({ x, y: s.y + s.grade * u, z, lightHeight: 5.4 });
      }
    }
    for (let w = EDGE + 1; w < EDGE + 12.4; w += 1.4) sloped("line", -PATH + 0.35, PATH - 0.35, w, w + 0.7, LIFT + 0.012, null, 1);
    sloped("paint", -s.half - 3, s.half + 3, EDGE + 13, FRONT + 0.2, LIFT + 0.015, "#c9bfae");
    // Posts along the pavement, so no car drives in at the door.
    for (let u = -s.half - 2; u <= s.half + 2.01; u += (2 * s.half + 4) / 14) {
      box("gloss", s.trim, u, EDGE + 13.2, s.grade * u, 0.14, 0.95, 0.14);
      colliders.addCircle(...s.at(u, EDGE + 13.2), 0.12);
    }

    // ---- The shop: walls, a glass front with its doors, the roof's edge, the sign.
    const mid = (FRONT + BACK) / 2;
    const T = 0.3;
    const H = s.half;
    box("paint", s.wall, 0, mid, -1.2, H * 2, s.high + 1.2, BACK - FRONT);
    box("paint", s.trim, 0, mid, s.high, H * 2 + 0.5, 0.5, BACK - FRONT + 0.5);
    box("paint", "#6d7076", 0, mid, s.high + 0.45, H * 2 - 0.4, 0.1, BACK - FRONT - 0.4);
    box("paint", "#54585e", 0, FRONT - 0.04, -0.4, H * 2, 0.75, T);
    const glassH = s.high - 2.2;
    const GLASS = 0.35;
    picture("front", 0, FRONT - 0.21, GLASS + glassH / 2, H * 2 - 1, glassH, frontUV(0, 1));
    for (const u of [-H + 0.25, H - 0.25]) box("paint", s.trim, u, FRONT - 0.12, -0.4, 0.5, s.high + 0.4, 0.4);
    // The doors: a frame standing forward of the glass, and two panes.
    box("gloss", "#22272c", 0, FRONT - 0.35, 2.55, DOOR * 2 + 0.5, 0.35, 0.8);
    for (const u of [-DOOR - 0.12, DOOR + 0.12]) box("gloss", "#22272c", u, FRONT - 0.35, -0.2, 0.24, 2.8, 0.8);
    picture("front", 0, FRONT - 0.42, 1.28, DOOR * 2, 2.5, frontUV(0.02, 0.2));
    box("gloss", "#22272c", 0, FRONT - 0.44, 0, 0.08, 2.5, 0.06);
    for (const u of [-0.22, 0.22]) box("metal", "#d8dce0", u, FRONT - 0.5, 0.85, 0.05, 0.6, 0.05);
    // The name over it.
    const sw = Math.min(H * 1.5, 18);
    box("paint", s.signBack, 0, FRONT - 0.2, s.high - 1.55, sw + 0.4, 1.9, 0.3);
    picture("sign", 0, FRONT - 0.37, s.high - 0.6, sw, sw * (96 / 600) * 0.98, signUV(0, 600));
    // Solid all round. (The doors too: you go in with the button.)
    const [cx, cz] = s.at(0, mid);
    colliders.addBox(cx, cz, H, (BACK - FRONT) / 2, yaw);
    // The sign by the road, at the end you come to first.
    const su = (s.side === -1 ? -1 : 1) * (PAD_U + 2.2);
    const base = s.grade * su;
    box("metal", "#4a4f55", su, EDGE + 3.4, base - 0.4, 0.3, 4.4, 0.3);
    box("paint", s.trim, su, EDGE + 3.4, base + 3.4, 0.35, 1.9, 4.7);
    const along = Math.atan2(s.tx, s.tz);
    for (const k of [1, -1]) picture("sign", su - k * 0.2, EDGE + 3.4, base + 4.35, 4.4, 1.6, signUV(606, 1018), k > 0 ? along : along + Math.PI);
    colliders.addCircle(...s.at(su, EDGE + 3.4), 0.3);

    // ---- What stands outside each.
    const solidAt = (u, w, r) => colliders.addCircle(...s.at(u, w), r);
    if (s.id === "supermarket") {
      // Trolleys in their shelter, and tubs of flowers by the doors.
      const u0 = 10.5;
      box("metal", "#9aa3a8", u0, EDGE + 15.4, 2.3, 5, 0.08, 1.8);
      for (const du of [-2.4, 2.4]) for (const dw of [-0.8, 0.8]) box("metal", "#9aa3a8", u0 + du, EDGE + 15.4 + dw, 0, 0.08, 2.3, 0.08);
      for (let k = 0; k < 8; k++) {
        const u = u0 - 2 + k * 0.5;
        box("metal", "#c8ced3", u, EDGE + 15.4, 0.55, 0.06, 0.5, 0.6);
        box("metal", "#c8ced3", u, EDGE + 15.4, 0.5, 0.5, 0.04, 0.6);
        box("gloss", s.trim, u - 0.2, EDGE + 15.4, 1.05, 0.06, 0.06, 0.64);
        for (const dw of [-0.25, 0.25]) box("metal", "#8a9298", u, EDGE + 15.4 + dw, 0.02, 0.4, 0.5, 0.04);
      }
      for (const du of [-2.2, 0, 2.2]) solidAt(u0 + du, EDGE + 15.4, 0.8);
      for (const u of [-3.2, 3.2, -4.6, 4.6]) {
        cyl("paint", "#7a5236", u, EDGE + 16.1, 0, 0.9, 0.5, 1);
        for (let k = 0; k < 7; k++) ball("paint", ["#e84a6a", "#f2c94c", "#ffffff", "#b65ad0"][(k + Math.round(u)) & 3], u + Math.cos(k) * 0.3, EDGE + 16.1 + Math.sin(k) * 0.3, 0.64 + (k % 2) * 0.1, 0.24);
        solidAt(u, EDGE + 16.1, 0.5);
      }
    } else if (s.id === "toys") {
      // Big building blocks by the doors, a rainbow along the roof, and a teddy sitting on it.
      const B = ["#d8342b", "#2e6db4", "#3f9a4f", "#f2b01e", "#8e44ad", "#e8742a"];
      const blocks = [[-7.4, 0, 0], [-5.9, 0, 1], [-6.6, 1.4, 2], [7.4, 0, 3], [5.9, 0, 4], [6.6, 1.4, 5]];
      for (const [u, y, c] of blocks) {
        box("gloss", B[c], u, EDGE + 15.6, y, 1.4, 1.4, 1.4, (c % 3) * 0.08 - 0.08);
        if (y) for (const a of [-0.35, 0.35]) for (const b of [-0.35, 0.35]) cyl("gloss", B[c], u + a, EDGE + 15.6 + b, y + 1.4, 0.4, 0.16);
        if (!y) solidAt(u, EDGE + 15.6, 0.95);
      }
      const n = 12;
      for (let k = 0; k < n; k++) box("gloss", B[k % 6], -H + ((k + 0.5) * 2 * H) / n, FRONT - 0.1, s.high + 0.02, (2 * H) / n, 0.52, 0.5);
      const f = "#a9713d";
      const l = "#e0b582";
      const ty = s.high + 0.5;
      const tw = FRONT + 1.6;
      ball("paint", f, 0, tw, ty + 1.5, 3.1, 1.05);
      ball("paint", l, 0, tw - 0.75, ty + 1.45, 2.1, 1.05, 0.85);
      ball("paint", f, 0, tw - 0.1, ty + 3.75, 2.3);
      ball("paint", l, 0, tw - 1, ty + 3.45, 0.95, 0.8);
      ball("gloss", "#2a1c12", 0, tw - 1.48, ty + 3.6, 0.3, 0.8);
      for (const k of [-1, 1]) {
        ball("gloss", "#1c1410", k * 0.42, tw - 1.1, ty + 4.1, 0.22);
        ball("paint", f, k * 0.9, tw, ty + 4.7, 0.85);
        ball("paint", l, k * 0.9, tw - 0.25, ty + 4.7, 0.5);
        ball("paint", f, k * 1.65, tw - 0.5, ty + 2.2, 1, 1.5);
        ball("paint", f, k * 1.1, tw - 1.7, ty + 0.5, 1.05, 1, 1.7);
        ball("paint", l, k * 1.1, tw - 2.5, ty + 0.55, 0.75, 1, 0.4);
        ball("gloss", "#d8342b", k * 0.4, tw - 1.05, ty + 2.75, 0.75, 0.7, 0.5);
      }
    } else if (s.id === "pets") {
      // A big dog sitting by the doors, its bone, and paw prints along the wall.
      const u = -6.2;
      const w = EDGE + 15.4;
      const f = "#c98f4e";
      const d = "#6b4326";
      ball("paint", f, u, w + 0.2, 1.0, 1.6, 1.15);
      ball("paint", "#f1e2c8", u, w - 0.3, 1.05, 1.1, 1.2, 0.8);
      ball("paint", f, u, w - 0.15, 2.35, 1.25);
      ball("paint", "#f1e2c8", u, w - 0.7, 2.15, 0.7, 0.75, 0.9);
      ball("gloss", "#1c1410", u, w - 1.02, 2.32, 0.2);
      for (const k of [-1, 1]) {
        ball("gloss", "#1c1410", u + k * 0.25, w - 0.7, 2.58, 0.14);
        ball("paint", d, u + k * 0.62, w - 0.1, 2.3, 0.45, 1.9, 0.9);
        cyl("paint", f, u + k * 0.36, w - 0.55, 0, 0.42, 1.0, 0.36);
        ball("paint", "#f1e2c8", u + k * 0.36, w - 0.7, 0.16, 0.5, 0.65, 1.2);
      }
      ball("paint", d, u, w + 1.0, 0.5, 0.35, 1, 2.2);
      solidAt(u, w, 1.0);
      const bu = 6;
      box("paint", "#f7f3e8", bu, w, 0.3, 1.6, 0.4, 0.4);
      for (const a of [-0.9, 0.9]) for (const b of [-0.22, 0.22]) ball("paint", "#f7f3e8", bu + a, w + b, 0.5, 0.58);
      solidAt(bu - 0.6, w, 0.4);
      solidAt(bu + 0.6, w, 0.4);
      for (let k = 0; k < 9; k++) {
        const pu = -H + 1.6 + (k * (2 * H - 3.2)) / 8;
        if (Math.abs(pu) < sw / 2 + 0.6) continue;
        const py = s.high - 0.9 + (k % 2) * 0.3;
        ball("paint", s.trim, pu, FRONT - 0.05, py, 0.5, 0.8, 0.3);
        for (const [a, b] of [[-0.27, 0.28], [-0.1, 0.42], [0.1, 0.42], [0.27, 0.28]]) ball("paint", s.trim, pu + a, FRONT - 0.05, py + b, 0.18, 1, 0.5);
      }
    } else {
      // A striped awning, a big golden fish on the roof, and tables outside.
      const n = 18;
      for (let k = 0; k < n; k++) {
        const m = box("paint", k % 2 ? "#ffffff" : "#2d64b8", -H + 0.6 + ((k + 0.5) * (2 * H - 1.2)) / n, FRONT - 0.95, 2.62, (2 * H - 1.2) / n, 0.08, 1.7);
        m.rotation.x = -s.side * -0.28;
        m.position.y = s.y + 2.75;
      }
      const ty = s.high + 2;
      const tw = FRONT + 2;
      const gold = "#f0a73a";
      box("metal", "#5a5f65", 0, tw, s.high + 0.4, 0.3, 1, 0.3);
      ball("gloss", gold, 0, tw, ty, 4.6, 0.46, 0.34);
      ball("gloss", "#ffe1a0", 0.1, tw, ty - 0.25, 4, 0.36, 0.345);
      const fin = (u, y, w2, h2, turn) => {
        const m = put(MeshBuilder.CreateCylinder("bigShop", { diameterTop: 0, diameterBottom: w2, height: h2, tessellation: 3 }, scene), u, y, tw);
        m.scaling.z = 0.18;
        m.rotation.y = yaw;
        m.rotation.z = turn;
        add("gloss", m, "#e08a22");
      };
      fin(2.7, ty + 0.45, 1.3, 1.5, 0.75);
      fin(2.7, ty - 0.45, 1.3, 1.5, Math.PI - 0.75);
      fin(0, ty + 1.2, 1.8, 0.9, 0.2);
      for (const k of [-1, 1]) {
        ball("gloss", "#ffffff", -1.5, tw + k * 0.5, ty + 0.3, 0.5);
        ball("gloss", "#15181b", -1.6, tw + k * 0.68, ty + 0.32, 0.26);
      }
      for (const u of [-7.2, -12, 7.2, 12]) {
        const w = EDGE + 15.2;
        box("paint", "#9a6a3e", u, w, 0.72 + s.grade * u, 1.6, 0.07, 0.8);
        for (const dw of [-0.75, 0.75]) box("paint", "#9a6a3e", u, w + dw, 0.42 + s.grade * u, 1.6, 0.06, 0.3);
        for (const du of [-0.6, 0.6]) box("paint", "#7a5230", u + du, w, s.grade * u, 0.08, 0.74, 1.7);
        cyl("metal", "#d8dce0", u, w, s.grade * u, 0.06, 2.4);
        cyl("paint", u % 2 ? "#2d64b8" : "#d8342b", u, w, 2.2 + s.grade * u, 2.5, 0.5, 0.1);
        solidAt(u - 0.5, w, 0.75);
        solidAt(u + 0.5, w, 0.75);
      }
    }
  });

  const meshes = [];
  for (const [key, list] of groups) {
    const name = key.split("|")[1];
    const mat = mats[name];
    const tinted = name !== "yard" && name !== "line";
    if (tinted) for (const m of list) if (!m.isVerticesDataPresent(VertexBuffer.ColorKind)) m.setVerticesData(VertexBuffer.ColorKind, new Float32Array(m.getTotalVertices() * 4).fill(1));
    const m = Mesh.MergeMeshes(list, true, true);
    m.name = `bigShops_${key}`;
    m.material = mat;
    m.receiveShadows = true;
    m.isPickable = false;
    m.freezeWorldMatrix();
    m.geometry.fixed = true; // (memory.js lets go of its copy)
    meshes.push(m);
  }
  return { meshes, casters: meshes.filter((m) => /paint|gloss|metal/.test(m.name)), lampSpots, doors: shops.map((s) => s.door) };
}
