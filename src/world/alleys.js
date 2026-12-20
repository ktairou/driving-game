import { DynamicTexture, PBRMaterial, RawTexture, Texture } from "@babylonjs/core";
import { mulberry32 } from "../noise.js";
import { BACK, ROAD_HALF_WIDTH } from "./layout.js";
import { plainMaterial, rgb } from "./materials.js";

// Alleyways in the towns: cobbled, just wide enough for a car, between the
// buildings from the main street through to a back street (or from one back
// street to the next). The buildings come right up to them, with brick walls
// where there are none; wheelie bins, crates, drainpipes and lamps along
// them, and something strung across overhead. (No traffic uses them.)
// town.js plans them before its buildings and dresses them after.

export const ALLEY_HW = 2.5;
const RAMP = 1.6; // the kerb is dropped over this far at each end
const WALL_H = 2.4;
const UP = 0.16; // its floor above the town's ground: level with the pavements
const PER_TOWN = 5;

const NAMES = {
  british: ["Cobble Alley", "Baker's Alley", "Cat Alley", "Button Alley", "Pudding Alley", "Candle Alley", "Teapot Alley", "Sparrow Alley", "Ship Alley", "Penny Alley"],
  paris: ["Passage des Chats", "Passage du Pain", "Ruelle des Roses", "Passage du Fromage", "Ruelle du Moulin", "Passage des Artistes", "Ruelle des Lanternes", "Passage de l'Horloge", "Ruelle du Puits", "Passage Bleu"],
  desert: ["Spice Alley", "Lantern Alley", "Copper Alley", "Carpet Alley", "Date Alley", "Potter's Alley", "Silk Alley", "Mint Alley", "Pearl Alley", "Amber Alley"],
  city: ["Jazz Alley", "Brick Alley", "Pizza Alley", "Firefly Alley", "Music Alley", "Paint Alley", "Short Alley", "Maple Alley", "Penny Alley", "Skate Alley"],
};

// Where a town's go: { x, hw, side (which way from its first street), z0, z1
// (the road's edge at each end), s0, s1 (the building lines), from, to }.
// `blocked(x0, x1, z0, z1)`: something's there.
export function planAlleys(t, { sz, sx0, sx1, buildLine, crossXs, blocked, world, seed, used }) {
  const rand = mulberry32(seed);
  const out = [];
  const names = NAMES[t.style];
  for (const b of t.back) {
    const main = b.from === undefined;
    const side = Math.sign(b.z - b.z0);
    const half = main ? ROAD_HALF_WIDTH : BACK.hw;
    const z0 = b.z0 + side * half;
    const z1 = b.z - side * BACK.hw;
    const s0 = main ? sz + side * buildLine : b.z0 + side * (BACK.hw + BACK.pave);
    const s1 = b.z - side * (BACK.hw + BACK.pave);
    const a = Math.max(b.x0 + 42, main ? sx0 + 20 : -Infinity);
    const c = Math.min(b.x1 - 42, main ? sx1 - 20 : Infinity);
    const lamp = (x, from, every) => {
      const m = (((x - from) % every) + every) % every;
      return Math.min(m, every - m);
    };
    const spots = [];
    // (Off the main street, only between the places where cars may park.)
    for (let x = main ? sx0 + 25 : Math.ceil(a); x < c; x += main ? 22 : 3) {
      if (x < a || crossXs.some((q) => Math.abs(q - x) < 27)) continue;
      if (main && (lamp(x, sx0 + 10, 32) < 3.6 || lamp(x, sx0 + 26, 64) < 3.6)) continue;
      if (lamp(x, b.x0 + BACK.bend + 9, 30) < 3.4) continue;
      const [zA, zB] = [Math.min(z0 + side, z1 - side * 2.5), Math.max(z0 + side, z1 - side * 2.5)];
      if (blocked(x - ALLEY_HW - 1, x + ALLEY_HW + 1, zA, zB)) continue;
      let clear = true;
      for (let z = zA; z <= zB && clear; z += 3) clear = world.isClear(x, z);
      if (clear) spots.push(x);
    }
    const want = Math.min(2, Math.max(1, Math.round((c - a) / 170)));
    for (let k = 0; k < want && out.length < PER_TOWN; k++) {
      const aim = a + ((c - a) * (k + 0.35 + rand() * 0.3)) / want;
      const x = spots.filter((q) => out.every((o) => Math.abs(o.x - q) > 60 || o.side !== side || o.from !== b.z0)).sort((p, q) => Math.abs(p - aim) - Math.abs(q - aim))[0];
      if (x === undefined) continue;
      used[t.style] = (used[t.style] ?? -1) + 1;
      const name = names[used[t.style] % names.length];
      out.push({ name, x, hw: ALLEY_HW, side, z0, z1, s0, s1, from: b.z0, to: b.z, town: t, island: t.island, style: t.style, y: t.height + UP, ground: t.height });
    }
  }
  return out;
}

// Fits a building from x to xe (between zA and zB) round the alleys: up
// against one it would cross or come near, or past it. Returns { x, xe }, or
// { skip } (where to go on from) when there's no room before the alley.
export function fitAlleys(alleys, x, xe, zA, zB, least) {
  for (const a of alleys) {
    if (Math.max(a.z0, a.z1) < zA || Math.min(a.z0, a.z1) > zB) continue;
    const [l, r] = [a.x - a.hw, a.x + a.hw];
    if (x < r && xe > l - 7) {
      if (l - x < least) return { skip: r };
      return { x, xe: l };
    }
  }
  return { x, xe };
}

// --- The pictures -----------------------------------------------------------

function tiled(scene, name, size, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const c = canvas.getContext("2d", { willReadFrequently: true });
  draw(c, size);
  const px = new Uint8Array(c.getImageData(0, 0, size, size).data.buffer);
  canvas.width = canvas.height = 1;
  const t = RawTexture.CreateRGBATexture(px, size, size, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
  t.name = name;
  t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE;
  t.anisotropicFilteringLevel = 8;
  if (t._texture) t._texture._bufferView = null;
  return t;
}

// Worn cobbles: rows of rounded stones, 2 m across the picture.
function cobbles(c, size) {
  const rand = mulberry32(21);
  c.fillStyle = "rgb(58, 54, 48)";
  c.fillRect(0, 0, size, size);
  const rows = 16;
  const h = size / rows;
  for (let j = 0; j < rows; j++) {
    const n = 12;
    const w = size / n;
    for (let i = 0; i < n; i++) {
      const v = 108 + rand() * 46;
      const x = (i + (j % 2) * 0.5) * w;
      for (const dx of [0, -size]) {
        c.fillStyle = `rgb(${v}, ${v * 0.97}, ${v * 0.92})`;
        c.beginPath();
        c.roundRect(x + dx + 1, j * h + 1, w - 2, h - 2, 4);
        c.fill();
        c.fillStyle = "rgba(255, 255, 255, 0.14)";
        c.beginPath();
        c.roundRect(x + dx + 3, j * h + 2, w - 7, h * 0.4, 3);
        c.fill();
      }
    }
  }
}

// Old brickwork, 2 m across the picture: white-ish here, coloured by each wall.
function bricks(c, size) {
  const rand = mulberry32(22);
  c.fillStyle = "rgb(196, 190, 180)";
  c.fillRect(0, 0, size, size);
  const rows = 24;
  const h = size / rows;
  for (let j = 0; j < rows; j++) {
    const n = 9;
    const w = size / n;
    for (let i = 0; i < n; i++) {
      const v = 150 + rand() * 85;
      const x = (i + (j % 2) * 0.5) * w;
      c.fillStyle = `rgb(${v}, ${v * (0.93 + rand() * 0.07)}, ${v * (0.9 + rand() * 0.08)})`;
      for (const dx of [0, -size]) c.fillRect(x + dx + 0.8, j * h + 0.8, w - 1.6, h - 1.6);
    }
  }
}

const [SIGN_W, SIGN_H] = [256, 48];
function signPicture(scene, alleys) {
  const t = new DynamicTexture("alleySigns", { width: SIGN_W, height: SIGN_H * alleys.length }, scene, true);
  const c = t.getContext();
  c.textAlign = "center";
  c.textBaseline = "middle";
  const look = { british: ["#f4f2e8", "#16191c"], paris: ["#173f80", "#ffffff"], desert: ["#7a4420", "#ffe9b8"], city: ["#0f6b46", "#ffffff"] };
  alleys.forEach((a, k) => {
    const [back, ink] = look[a.style];
    c.fillStyle = back;
    c.fillRect(0, k * SIGN_H, SIGN_W, SIGN_H);
    c.strokeStyle = c.fillStyle = ink;
    c.lineWidth = 2.5;
    c.strokeRect(4, k * SIGN_H + 4, SIGN_W - 8, SIGN_H - 8);
    let s = 27;
    do c.font = `700 ${s}px Georgia, serif`;
    while (c.measureText(a.name).width > SIGN_W - 26 && --s > 12);
    c.fillText(a.name, SIGN_W / 2, (k + 0.5) * SIGN_H + 1);
  });
  t.update();
  return t;
}

// --- Building them ------------------------------------------------------------

const WALL = { british: [0.62, 0.36, 0.27], paris: [0.86, 0.8, 0.68], desert: [0.86, 0.68, 0.47], city: [0.5, 0.25, 0.19] };
const BINS = { british: [[0.06, 0.07, 0.08], [0.08, 0.22, 0.1], [0.07, 0.15, 0.32]], paris: [[0.1, 0.26, 0.14], [0.75, 0.6, 0.1]], desert: [[0.1, 0.25, 0.4]], city: [[0.07, 0.19, 0.12], [0.08, 0.12, 0.2]] };
const CLOTH = [[0.8, 0.16, 0.12], [0.95, 0.72, 0.15], [0.12, 0.42, 0.62], [0.92, 0.9, 0.84], [0.2, 0.55, 0.32], [0.75, 0.35, 0.6]];

// `paint(material, colour)` gives town.js's builder for that material;
// `painted`: its plain painted one. `boxes`: the buildings' [x0, x1, z0, z1].
export function buildAlleys(scene, world, colliders, alleys, { paint, painted, boxes }) {
  if (!alleys.length) return { flat: [], lampSpots: [] };
  const floorMat = new PBRMaterial("alleyCobbles", scene);
  floorMat.albedoTexture = tiled(scene, "alleyCobblesTex", 256, cobbles);
  floorMat.metallic = 0;
  floorMat.roughness = 0.8;
  const brickMat = new PBRMaterial("alleyBricks", scene);
  brickMat.albedoTexture = tiled(scene, "alleyBricksTex", 256, bricks);
  brickMat.metallic = 0;
  brickMat.roughness = 0.95;
  const signMat = plainMaterial(scene, "alleySign", rgb(1, 1, 1), { roughness: 0.6 });
  signMat.albedoTexture = signPicture(scene, alleys);
  const bulbMat = plainMaterial(scene, "alleyBulbs", rgb(1, 0.86, 0.55), { roughness: 0.4 });
  bulbMat.metadata = { windows: true }; // (lit at night: nightlights.js)
  const lampSpots = [];
  const uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const box = (g, x0, x1, y0, y1, z0, z1, under = false) => {
    g.addQuad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], ...uv);
    g.addQuad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1], ...uv);
    g.addQuad([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], [1, 0, 0], ...uv);
    g.addQuad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], ...uv);
    g.addQuad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0], ...uv);
    if (under) g.addQuad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], ...uv);
  };

  // A round bush.
  const ball = (g, x, y, z, r) => {
    const p = (i, j) => {
      const [a, b] = [(i / 7) * Math.PI * 2, (j / 4 - 0.5) * Math.PI];
      return [Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)];
    };
    const ids = [];
    for (let j = 0; j <= 4; j++) for (let i = 0; i < 7; i++) ids.push(g.addVertex([x + p(i, j)[0] * r, y + p(i, j)[1] * r * 1.1, z + p(i, j)[2] * r], p(i, j), [0, 0]));
    for (let j = 0; j < 4; j++) {
      for (let i = 0; i < 7; i++) {
        const [m, n] = [j * 7 + i, j * 7 + ((i + 1) % 7)];
        const out = p(i + 0.5, j + 0.5);
        if (j > 0) g.addTriangle(ids[m], ids[n], ids[n + 7], out);
        if (j < 3) g.addTriangle(ids[m], ids[n + 7], ids[m + 7], out);
      }
    }
  };

  alleys.forEach((a, k) => {
    const rand = mulberry32(3000 + k * 17);
    const { x, hw, side: s, y, ground } = a;
    const [xl, xr] = [x - hw, x + hw];
    const length = Math.abs(a.z1 - a.z0);
    const at = (d) => a.z0 + s * d; // d metres in from its first end

    // The floor, with the kerb dropped at each end.
    const floor = paint(floorMat);
    const low = ground + 0.045;
    const strip = (d0, d1, y0, y1) => floor.addQuad([xl, y0, at(d0)], [xr, y0, at(d0)], [xr, y1, at(d1)], [xl, y1, at(d1)], [0, 1, 0], [0, d0 / 2], [hw, d0 / 2], [hw, d1 / 2], [0, d1 / 2]);
    strip(0, RAMP, low, y);
    strip(RAMP, length - RAMP, y, y);
    strip(length - RAMP, length, y, low);
    const grade = (y - low) / RAMP;
    for (const [d, way] of [[RAMP / 2, s], [length - RAMP / 2, -s]]) world.surface.addPad(x, at(d), 0, way, RAMP / 2, hw, (low + y) / 2, grade);
    world.addSlab(xl, xr, Math.min(at(RAMP), at(length - RAMP)), Math.max(at(RAMP), at(length - RAMP)), y);
    // (The cut ends of the kerbs either side.)
    const stone = paint(painted, [0.55, 0.54, 0.52]);
    for (const [d0, d1] of [[0, RAMP], [length - RAMP, length]]) for (const [px, n] of [[xl, 1], [xr, -1]]) stone.addQuad([px, ground - 0.2, at(d0)], [px, ground - 0.2, at(d1)], [px, y, at(d1)], [px, y, at(d0)], [n, 0, 0], ...uv);

    // Along each side, from one street's buildings to the other's: which parts
    // have a building right beside them, and a brick wall along the rest.
    const [w0, w1] = [Math.abs(a.s0 - a.z0), Math.abs(a.s1 - a.z0)];
    const built = {};
    for (const q of [-1, 1]) {
      const edge = x + q * hw;
      const parts = boxes
        .filter((b) => Math.abs((q > 0 ? b[0] : b[1]) - edge) < 0.35)
        .map((b) => [(b[2] - a.z0) * s, (b[3] - a.z0) * s].sort((m, n) => m - n))
        .filter(([m, n]) => n > w0 + 0.5 && m < w1 - 0.5)
        .sort((m, n) => m[0] - n[0]);
      built[q] = parts;
      let from = w0;
      for (const [m, n] of [...parts, [w1, w1]]) {
        if (m - from > 0.3) {
          const [za, zb] = [at(from), at(m)].sort((p, r) => p - r);
          const [x0, x1] = q > 0 ? [edge, edge + 0.3] : [edge - 0.3, edge];
          const g = paint(brickMat, WALL[a.style]);
          const top = y + WALL_H;
          const l = (zb - za) / 2;
          for (const [px, nx] of [[x0, -1], [x1, 1]]) g.addQuad([px, ground - 0.4, za], [px, ground - 0.4, zb], [px, top, zb], [px, top, za], [nx, 0, 0], [0, 0], [l, 0], [l, 1.48], [0, 1.48]);
          for (const [pz, nz] of [[za, -1], [zb, 1]]) g.addQuad([x0, ground - 0.4, pz], [x1, ground - 0.4, pz], [x1, top, pz], [x0, top, pz], [0, 0, nz], [0, 0], [0.15, 0], [0.15, 1.48], [0, 1.48]);
          box(paint(painted, WALL[a.style].map((v) => v * 0.75)), x0 - 0.05, x1 + 0.05, top, top + 0.08, za - 0.04, zb + 0.04, true);
          colliders.addBox((x0 + x1) / 2, (za + zb) / 2, 0.15, (zb - za) / 2);
        }
        from = Math.max(from, n);
      }
    }
    const onBuilding = (q, d, room = 0.6) => built[q].some(([m, n]) => d > m + room && d < n - room);

    // Things along the walls, on one side then the other.
    let q = rand() < 0.5 ? -1 : 1;
    for (let d = w0 + 3; d < w1 - 3; d += 3.4 + rand() * 2.6) {
      q = -q;
      const z = at(d);
      const wall = x + q * hw;
      const span = (deep, gap = 0.04) => (q > 0 ? [wall - gap - deep, wall - gap] : [wall + gap, wall + gap + deep]);
      const r = rand();
      if (r < 0.4) {
        // Wheelie bins (in America one long steel one).
        if (a.style === "city" && rand() < 0.6) {
          const [x0, x1] = span(0.95);
          box(paint(painted, BINS.city[0]), x0, x1, y + 0.08, y + 1.15, z - 0.95, z + 0.95);
          box(paint(painted, [0.05, 0.05, 0.05]), x0 - 0.03, x1 + 0.03, y + 1.15, y + 1.22, z - 0.98, z + 0.98);
          colliders.addBox((x0 + x1) / 2, z, 0.48, 0.95);
        } else {
          const n = 1 + Math.floor(rand() * 3);
          const [x0, x1] = span(0.62);
          for (let i = 0; i < n; i++) {
            const c = BINS[a.style][Math.floor(rand() * BINS[a.style].length)];
            const zb = z + (i - (n - 1) / 2) * 0.68;
            box(paint(painted, c), x0 + 0.04, x1 - 0.02, y + 0.06, y + 0.98, zb - 0.26, zb + 0.26);
            box(paint(painted, c.map((v) => v * 1.5 + 0.02)), x0, x1, y + 0.98, y + 1.06, zb - 0.3, zb + 0.3);
          }
          colliders.addBox((x0 + x1) / 2, z, 0.31, n * 0.34);
        }
      } else if (r < 0.58) {
        // Crates, stacked.
        const [x0, x1] = span(0.5);
        const n = 2 + Math.floor(rand() * 3);
        for (let i = 0; i < n; i++) {
          const j = (rand() - 0.5) * 0.12;
          const c = [0.42 + rand() * 0.12, 0.29 + rand() * 0.06, 0.15];
          box(paint(painted, c), x0 + 0.02, x1 - 0.02, y + i * 0.34, y + i * 0.34 + 0.31, z - 0.34 + j, z + 0.34 + j);
        }
        colliders.addBox((x0 + x1) / 2, z, 0.25, 0.36);
      } else if (r < 0.74) {
        // Plants in tubs.
        const [x0, x1] = span(0.5);
        box(paint(painted, [0.5, 0.24, 0.14]), x0, x1, y, y + 0.42, z - 0.45, z + 0.45);
        const g = paint(painted, [0.1 + rand() * 0.06, 0.28 + rand() * 0.1, 0.07]);
        for (const [dz, r, h] of [[-0.26, 0.24, 0.6], [0.04, 0.3, 0.82], [0.3, 0.22, 0.56]]) ball(g, (x0 + x1) / 2, y + h, z + dz, r);
        colliders.addBox((x0 + x1) / 2, z, 0.25, 0.45);
      } else if (onBuilding(q, d, 1)) {
        // A back door, with a step and a little roof over it.
        const [x0, x1] = span(0.05, 0);
        const c = [[0.1, 0.2, 0.36], [0.36, 0.08, 0.07], [0.08, 0.24, 0.14], [0.16, 0.16, 0.17]][Math.floor(rand() * 4)];
        box(paint(painted, [0.75, 0.73, 0.68]), x0, x1, y, y + 2.2, z - 0.56, z + 0.56);
        const [d0, d1] = span(0.08, 0);
        box(paint(painted, c), d0, d1, y + 0.04, y + 2.1, z - 0.46, z + 0.46);
        const [r0, r1] = span(0.55, 0);
        box(paint(painted, [0.22, 0.23, 0.25]), r0, r1, y + 2.5, y + 2.58, z - 0.75, z + 0.75, true);
      }
      // A drainpipe now and then.
      if (onBuilding(q, d + 1.4, 0.2) && rand() < 0.6) {
        const [x0, x1] = span(0.1, 0);
        box(paint(painted, [0.13, 0.14, 0.15]), x0, x1, y, y + 7, at(d + 1.4) - 0.05, at(d + 1.4) + 0.05);
      }
    }

    // Lamps on the walls.
    for (let d = w0 + 4, p = 1; d < w1 - 2; d += 11, p = -p) {
      const z = at(d);
      const h = onBuilding(p, d, 0.1) ? 3.1 : WALL_H - 0.35;
      const [x0, x1] = p > 0 ? [x + hw - 0.4, x + hw] : [x - hw, x - hw + 0.4];
      const c = p > 0 ? x0 : x1; // (its far end)
      box(paint(painted, [0.05, 0.05, 0.055]), x0, x1, y + h + 0.22, y + h + 0.27, z - 0.03, z + 0.03, true);
      box(paint(bulbMat), c - 0.11, c + 0.11, y + h - 0.12, y + h + 0.2, z - 0.11, z + 0.11, true);
      lampSpots.push({ x: c, y: y + h, z, lightHeight: h });
    }

    // Strung across overhead: washing (Britain), bulbs (France, USA), cloth for shade (Egypt).
    const line = (z, h, dip, g, w = 0.02) => {
      const n = 8;
      const pt = (i) => [xl + (2 * hw * i) / n, h - dip * Math.sin((i / n) * Math.PI), z];
      for (let i = 0; i < n; i++) {
        const [p, r] = [pt(i), pt(i + 1)];
        for (const f of [1, -1]) g.addQuad([p[0], p[1] - w, z], [r[0], r[1] - w, z], [r[0], r[1] + w, z], [p[0], p[1] + w, z], [0, 0, f], ...uv);
      }
      return (t) => h - dip * Math.sin(t * Math.PI);
    };
    for (let d = w0 + 6 + rand() * 3; d < w1 - 4; d += a.style === "desert" ? 7 + rand() * 2 : 8 + rand() * 4) {
      const z = at(d);
      const high = onBuilding(-1, d, 0.3) && onBuilding(1, d, 0.3);
      if (a.style === "desert") {
        const c = CLOTH[Math.floor(rand() * CLOTH.length)];
        const g = paint(painted, c);
        const [za, zb] = [z - 1.7, z + 1.7];
        const h = y + 4.3 + rand() * 0.5;
        for (let i = 0; i < 6; i++) {
          const p = (j) => [xl + (2 * hw * j) / 6, h - 0.45 * Math.sin((j / 6) * Math.PI)];
          const [m, n] = [p(i), p(i + 1)];
          for (const f of [1, -1]) g.addQuad([m[0], m[1] + f * 0.01, za], [n[0], n[1] + f * 0.01, za], [n[0], n[1] + f * 0.01, zb], [m[0], m[1] + f * 0.01, zb], [0, f, 0], ...uv);
        }
        if (!high) for (const px of [xl + 0.06, xr - 0.06]) for (const pz of [za, zb]) box(paint(painted, [0.34, 0.22, 0.12]), px - 0.05, px + 0.05, y, h, pz - 0.05, pz + 0.05);
        continue;
      }
      if (!high) continue;
      const sag = line(z, y + 5.2, 0.5, paint(painted, [0.07, 0.07, 0.07]));
      if (a.style === "british") {
        for (let t = 0.14; t < 0.86; t += 0.13 + rand() * 0.07) {
          const g = paint(painted, CLOTH[Math.floor(rand() * CLOTH.length)]);
          const [cx, cy, w, h] = [xl + 2 * hw * t, sag(t), 0.17 + rand() * 0.12, 0.5 + rand() * 0.45];
          for (const f of [1, -1]) g.addQuad([cx - w, cy - h, z + f * 0.01], [cx + w, cy - h, z + f * 0.01], [cx + w, cy, z + f * 0.01], [cx - w, cy, z + f * 0.01], [0, 0, f], ...uv);
        }
      } else for (let t = 0.1; t < 0.95; t += 0.1) box(paint(bulbMat), xl + 2 * hw * t - 0.06, xl + 2 * hw * t + 0.06, sag(t) - 0.17, sag(t) - 0.03, z - 0.06, z + 0.06, true);
    }

    // Its name on an iron arch over each end.
    for (const [d, way] of [[w0 + 0.35, -s], [w1 - 0.35, s]]) {
      const z = at(d);
      const iron = paint(painted, [0.05, 0.055, 0.06]);
      for (const px of [xl + 0.07, xr - 0.07]) box(iron, px - 0.07, px + 0.07, y, y + 4.5, z - 0.07, z + 0.07);
      box(iron, xl, xr, y + 4.42, y + 4.52, z - 0.06, z + 0.06, true);
      box(iron, x - 1.95, x + 1.95, y + 4.5, y + 5.26, z - 0.04, z + 0.04, true);
      const g = paint(signMat);
      const [v0, v1] = [1 - (k + 1) / alleys.length, 1 - k / alleys.length];
      const u = way; // (right of somebody looking at it from outside)
      for (const f of [1, -1]) {
        const p = (m, h) => [x - m * u * f, y + h, z + way * 0.05 * f];
        g.addQuad(p(-1.88, 4.55), p(1.88, 4.55), p(1.88, 5.21), p(-1.88, 5.21), [0, 0, way * f], [0, v0], [1, v0], [1, v1], [0, v1]);
      }
    }
  });
  return { flat: [floorMat, signMat, bulbMat], lampSpots };
}
