import { DynamicTexture, Texture } from "@babylonjs/core";
import { clamp, lerp, mulberry32, smoothstep } from "../noise.js";
import { Painted } from "./farmLife.js";
import { GeometryBuilder } from "../geom.js";
import { ISLANDS, ROAD_HALF_WIDTH } from "./layout.js";
import { plainMaterial, rgb } from "./materials.js";
import { inTown } from "./road.js";

// A zoo in each country, beside a road just outside a town: a car park, an
// entrance arch, paths, and eight pens whose animals you can walk all round
// (zooLife.js has the animals). Planned before the ground is built, so the
// ground under each is levelled (like the car parks).
//
// Each has its own frame: u along the road, w away from it, turned so that
// (u, up, w) is an ordinary (x, y, z) turned round.

const EDGE = ROAD_HALF_WIDTH + 0.3;
const YARD = EDGE + 6; // the car park's near side
const BAYS = YARD + 7; // its row of bays
const GATE = YARD + 20; // the way in on foot
const PENS = GATE + 4; // the first row of pens
const ROW = 15; // a pen, front to back
const CROSS = 4; // the path across the middle
const BACK = PENS + ROW * 4 + CROSS + 4; // the far fence
const IN = 3; // half the middle path
const OUT = 27; // the pens' outer sides
const HALF = 31.5; // the fence down each side
const YARD_U = 25; // half the car park's length
const LIFT = 0.04;

// What lives in each: the first four down one side, the rest down the other.
export const SPECIES = {
  elephant: { name: "Elephants", fact: "The biggest animals on land", n: 2, pace: 0.8, trees: 1, pool: 1 },
  giraffe: { name: "Giraffes", fact: "The tallest animals of all", n: 3, pace: 0.9, trees: 2 },
  lion: { name: "Lions", fact: "You can hear a roar 8 km away", n: 3, pace: 0.7, rocks: 3 },
  tiger: { name: "Tigers", fact: "No two have the same stripes", n: 2, pace: 0.8, rocks: 2, trees: 1, pool: 1 },
  zebra: { name: "Zebras", fact: "No two look just the same", n: 4, pace: 1 },
  rhino: { name: "Rhinos", fact: "Their horns grow like your nails", n: 2, pace: 0.7, rocks: 1 },
  hippo: { name: "Hippos", fact: "They can walk under water", n: 3, pace: 0.6, pool: 2 },
  bear: { name: "Brown bears", fact: "They sleep through the winter", n: 2, pace: 0.7, rocks: 3, trees: 1 },
  panda: { name: "Pandas", fact: "They eat bamboo nearly all day", n: 2, pace: 0.5, bamboo: 1, rocks: 1 },
  camel: { name: "Camels", fact: "Their humps are full of fat", n: 3, pace: 0.8, sand: 1 },
  crocodile: { name: "Crocodiles", fact: "They have more than 60 teeth", n: 3, pace: 0.35, pool: 2 },
  kangaroo: { name: "Kangaroos", fact: "They can jump 8 metres", n: 4, pace: 1.9, hop: true },
  penguin: { name: "Penguins", fact: "Birds that swim but can't fly", n: 9, pace: 0.4, waddle: true, pool: 1, ice: 1 },
  flamingo: { name: "Flamingos", fact: "Pink because of what they eat", n: 9, pace: 0.45, pool: 2, wade: true },
  ostrich: { name: "Ostriches", fact: "The fastest birds on two legs", n: 3, pace: 1.3, sand: 1 },
  tortoise: { name: "Giant tortoises", fact: "They can live over 100 years", n: 4, pace: 0.16, rocks: 2 },
};
const LIVES = {
  britain: ["elephant", "lion", "penguin", "zebra", "giraffe", "tiger", "flamingo", "panda"],
  france: ["giraffe", "hippo", "flamingo", "bear", "panda", "tiger", "tortoise", "zebra"],
  egypt: ["camel", "crocodile", "lion", "ostrich", "elephant", "giraffe", "tortoise", "rhino"],
  usa: ["bear", "crocodile", "kangaroo", "elephant", "lion", "rhino", "penguin", "giraffe"],
};

// --- Where they go ---------------------------------------------------------

const inside = (u, w, more = 0) => (Math.abs(u) < HALF + 2 + more && w > YARD - 2 - more && w < BACK + 2 + more) || (Math.abs(u) < 8 + more && w <= YARD);

export function planZoos(world) {
  const zoos = [];
  for (const def of ISLANDS) {
    const site = bestSite(world, def, 10, 420) ?? bestSite(world, def, 24, 900);
    if (!site) {
      console.warn("No room for a zoo in", def.name);
      continue;
    }
    zoos.push({ ...site, id: `zoo-${def.id}`, name: `${site.town.name} Zoo`, lives: LIVES[def.id] });
  }
  world.clearAreas ??= [];
  for (const z of zoos) {
    level(world, z);
    const [x, zz] = z.at(0, (BACK - 2) / 2);
    const hw = (BACK + 8) / 2;
    world.clearAreas.push({ x, z: zz, r: Math.hypot(HALF + 4, hw) + 1, ux: z.tx, uz: z.tz, hu: HALF + 4, hw });
    const pens = [];
    z.lives.forEach((kind, k) => {
      const side = k < 4 ? -1 : 1;
      const row = k % 4;
      const w0 = PENS + row * ROW + (row > 1 ? CROSS : 0);
      pens.push({ kind, side, u0: side < 0 ? -OUT : IN, u1: side < 0 ? -IN : OUT, w0, w1: w0 + ROW });
    });
    z.pens = pens;
    [z.x, z.z] = z.at(0, (GATE + BACK) / 2);
    z.bays = [];
    for (let k = 0; k < 18; k++) {
      const u = (k - 8.5) * 2.7;
      const [bx, bz] = z.at(u, BAYS + 2.75);
      z.bays.push({ x: bx, z: bz, yaw: Math.atan2(z.nx, z.nz), pick: ((k * 7 + def0(z) * 3) % 18) / 18 });
    }
  }
  return zoos;
}
const def0 = (z) => ISLANDS.findIndex((d) => d.id === z.island.id);

function bestSite(world, def, rough, far) {
  const net = world.network;
  const isl = world.islandById(def.id);
  let best = null;
  for (const road of net.roads) {
    if (road.island !== def.id || road.style || road.motorway || road.slip || road.hw || road.lanes) continue;
    const n = road.count;
    const at = (i) => (road.closed ? ((i % n) + n) % n : i);
    for (let i = 14; i < n - 14; i += 4) {
      const [ox, oz] = road.points[i];
      let town = null;
      let out = Infinity;
      for (const t of def.towns) {
        const o = Math.max(Math.abs(ox - t.cx) - t.hx, Math.abs(oz - t.cz) - t.hz);
        if (o < out) [out, town] = [o, t];
      }
      if (out < 20 || out > far || inTown(ox, oz, 15) || net.isNearMeeting(ox, oz, 34)) continue;
      const y = road.heights[i];
      let bad = Math.abs(road.heights[at(i + 4)] - y) > 0.3 || Math.abs(road.heights[at(i - 4)] - y) > 0.3;
      for (let k = -8; k <= 8 && !bad; k++) bad = road.bridge[at(i + k)] || !!road.gone?.[at(i + k)];
      if (bad) continue;
      const [rx, rz] = road.tangents[i];
      for (const side of [1, -1]) {
        const [tx, tz] = [-side * rx, -side * rz];
        const [nx, nz] = [side * rz, -side * rx];
        const p = { road, index: i, side, island: def, town, ox, oz, tx, tz, nx, nz, y };
        p.at = (u, w) => [ox + tx * u + nx * w, oz + tz * u + nz * w];
        let most = 0;
        let ok = true;
        for (const step of [12, 6]) {
          for (let u = -HALF - 4; u <= HALF + 4 && ok; u += step) {
            for (let w = EDGE + 1; w <= BACK + 4; w += step) {
              if (!inside(u, w, 2)) continue;
              const [x, z] = p.at(u, w);
              const base = isl.contains(x, z) ? isl.baseHeight(x, z) : -10;
              most = Math.max(most, Math.abs(base - y));
              if (base < 2.5 || most > rough || inTown(x, z, 6) || world.getRoadDistance(x, z) < Math.min(w - 3, ROAD_HALF_WIDTH + 18) || !world.isClear(x, z) || def.landmarks.some((lm) => Math.hypot(x - lm.x, z - lm.z) < (lm.base ?? 30) / 2 + 30)) {
                ok = false;
                break;
              }
            }
          }
          if (!ok) break;
        }
        if (!ok) continue;
        const score = Math.abs(out - 110) / 90 + most * 0.3 + (side === (def.drive === "left" ? -1 : 1) ? 0 : 0.5);
        if (!best || score < best.score) best = { ...p, score, blend: clamp(most * 4.5, 14, 90) };
      }
    }
  }
  return best;
}

// Flattens the ground under it and eases that back to the land around.
function level(world, t) {
  const isl = world.islandById(t.island.id);
  const { size, cell, minX, minZ, heights } = isl;
  const reach = Math.hypot(HALF + t.blend + 6, BACK + t.blend + 4) + cell;
  const lim = (v) => clamp(v, 0, size - 1);
  for (let gz = lim(Math.floor((t.oz - reach - minZ) / cell)); gz <= lim(Math.ceil((t.oz + reach - minZ) / cell)); gz++) {
    for (let gx = lim(Math.floor((t.ox - reach - minX) / cell)); gx <= lim(Math.ceil((t.ox + reach - minX) / cell)); gx++) {
      const rx = minX + gx * cell - t.ox;
      const rz = minZ + gz * cell - t.oz;
      const u = rx * t.tx + rz * t.tz;
      const w = rx * t.nx + rz * t.nz;
      if (w < EDGE + 0.4) continue;
      const lot = Math.hypot(Math.max(0, Math.abs(u) - HALF - 2), Math.max(0, YARD - 2 - w, w - BACK - 2));
      const out = Math.min(lot, Math.max(0, Math.abs(u) - 8, w - YARD));
      if (out > t.blend) continue;
      const off = smoothstep(ROAD_HALF_WIDTH + 1.5, ROAD_HALF_WIDTH + 7, world.getRoadDistance(minX + gx * cell, minZ + gz * cell));
      const k = gz * size + gx;
      heights[k] = lerp(heights[k], lerp(t.y - 0.1, heights[k], smoothstep(0, t.blend, out)), off);
    }
  }
}

// --- The signs -------------------------------------------------------------

// Four across and four down: the animals; below them the zoos' own names.
const CELL = { w: 256, h: 128 };
const KINDS = Object.keys(SPECIES);
function signPicture(scene, zoos) {
  const t = new DynamicTexture("zooSigns", { width: 1024, height: 1024 }, scene, true, Texture.TRILINEAR_SAMPLINGMODE);
  t.anisotropicFilteringLevel = 8;
  const c = t.getContext();
  c.textAlign = "center";
  c.textBaseline = "middle";
  const FONT = "Segoe UI, Helvetica, Arial, sans-serif";
  KINDS.forEach((id, k) => {
    const [x, y] = [(k % 4) * CELL.w, Math.floor(k / 4) * CELL.h];
    c.fillStyle = "#1f5a36";
    c.fillRect(x, y, CELL.w, CELL.h);
    c.strokeStyle = "#f4ead0";
    c.lineWidth = 4;
    c.strokeRect(x + 7, y + 7, CELL.w - 14, CELL.h - 14);
    c.fillStyle = "#ffe08a";
    c.font = `900 34px ${FONT}`;
    c.fillText(SPECIES[id].name, x + 128, y + 42, 224);
    c.fillStyle = "#ffffff";
    c.font = `600 19px ${FONT}`;
    // (In two lines.)
    const words = SPECIES[id].fact.split(" ");
    let cut = 1;
    while (cut < words.length && words.slice(0, cut + 1).join(" ").length < SPECIES[id].fact.length * 0.6) cut++;
    c.fillText(words.slice(0, cut).join(" "), x + 128, y + 76, 226);
    c.fillText(words.slice(cut).join(" "), x + 128, y + 100, 226);
  });
  zoos.forEach((z, k) => {
    const y = 512 + k * 128;
    const g = c.createLinearGradient(0, y, 0, y + 128);
    g.addColorStop(0, "#f0a52a");
    g.addColorStop(1, "#d9661c");
    c.fillStyle = g;
    c.fillRect(0, y, 1024, 128);
    c.strokeStyle = "#fff4d8";
    c.lineWidth = 8;
    c.strokeRect(10, y + 10, 1004, 108);
    c.font = `900 84px ${FONT}`;
    c.lineWidth = 12;
    c.strokeStyle = "#6b2c10";
    c.strokeText(z.name.toUpperCase(), 512, y + 68, 900);
    c.fillStyle = "#ffffff";
    c.fillText(z.name.toUpperCase(), 512, y + 68, 900);
  });
  t.update(true);
  return t;
}

// --- Building them -----------------------------------------------------------

const PATH = [0.5, 0.4, 0.27];
const WOOD = [0.2, 0.11, 0.05];
const STONE = [0.34, 0.31, 0.27];
const LEAF = [0.06, 0.17, 0.03];

export function buildZoos(scene, world, colliders, zoos, parkMats) {
  const paint = plainMaterial(scene, "zooPaint", rgb(1, 1, 1), { roughness: 0.85 });
  const water = plainMaterial(scene, "zooWater", rgb(0.05, 0.22, 0.27), { roughness: 0.08, metallic: 0.1 });
  const sign = plainMaterial(scene, "zooSign", rgb(1, 1, 1), { roughness: 0.5 });
  sign.albedoTexture = signPicture(scene, zoos);
  sign.emissiveTexture = sign.albedoTexture;
  sign.metadata = { windows: true }; // (lit at night: nightlights.js)
  sign.emissiveColor = rgb(0, 0, 0);
  const meshes = [];
  const casters = [];
  const lampSpots = [];
  const trees = [];
  const grass = scene.getMaterialByName("townVerge") ?? paint;
  zoos.forEach((z, index) => {
    const rand = mulberry32(5100 + index * 77);
    const g = new Painted();
    const own = { grass: new GeometryBuilder(), yard: new GeometryBuilder(), line: new GeometryBuilder(), water: new GeometryBuilder(), sign: new GeometryBuilder() };
    const flat = (b, u0, u1, w0, w1, y, tile = 6) => b.addQuad([u0, y, w0], [u1, y, w0], [u1, y, w1], [u0, y, w1], [0, 1, 0], [u0 / tile, w0 / tile], [u1 / tile, w0 / tile], [u1 / tile, w1 / tile], [u0 / tile, w1 / tile]);
    const floor = (u0, u1, w0, w1, colour, y = LIFT) => {
      const ids = [[u0, w0], [u1, w0], [u1, w1], [u0, w1]].map(([u, w]) => g.vertex([u, y, w], [0, 1, 0], colour));
      g.addTriangle(ids[0], ids[1], ids[2], [0, 1, 0]);
      g.addTriangle(ids[0], ids[2], ids[3], [0, 1, 0]);
    };
    const box = (u0, u1, y0, y1, w0, w1, colour) => g.box((u0 + u1) / 2, (y0 + y1) / 2, (w0 + w1) / 2, (u1 - u0) / 2, (y1 - y0) / 2, (w1 - w0) / 2, colour);
    const wall = (u0, w0, u1, w1, y1 = 1.4) => {
      const [a, b] = [z.at(u0, w0), z.at(u1, w1)];
      colliders.addSegment(a[0], a[1], b[0], b[1], z.y - 1, z.y + y1);
    };
    // A picture from the signs' texture, standing up: its middle, size, and the way it faces (along u or w).
    const picture = (u, y, w, wide, high, [fu, fw], [x0, y0, pw, ph]) => {
      const [ru, rw] = [fw, -fu]; // (to the reader's left)
      const v = (s, t) => [u + (ru * s * wide) / 2, y + (t * high) / 2, w + (rw * s * wide) / 2];
      const uv = (a, b) => [(x0 + a * pw) / 1024, 1 - (y0 + b * ph) / 1024];
      own.sign.addQuad(v(1, -1), v(-1, -1), v(-1, 1), v(1, 1), [fu, 0, fw], uv(0, 1), uv(1, 1), uv(1, 0), uv(0, 0));
    };

    // The car park: the drive in, the yard and its bays.
    flat(own.yard, -6, 6, EDGE - 0.6, YARD, LIFT);
    flat(own.yard, -YARD_U, YARD_U, YARD, YARD + 13, LIFT);
    const pad = (u, w, hu, hw, y = LIFT) => world.surface.addPad(...z.at(u, w), z.tx, z.tz, hu, hw, z.y + y);
    pad(0, (EDGE - 0.6 + YARD) / 2, 6, (YARD - EDGE + 0.6) / 2);
    pad(0, YARD + 6.5, YARD_U, 6.5);
    for (let k = 0; k <= 18; k++) flat(own.line, (k - 9) * 2.7 - 0.06, (k - 9) * 2.7 + 0.06, BAYS, BAYS + 5.5, LIFT + 0.012, 1);
    for (const s of [-1, 1]) {
      const u = s * (YARD_U - 0.4);
      box(u - 0.08, u + 0.08, 0, 5.6, BAYS + 5.8, BAYS + 5.96, [0.06, 0.07, 0.08]);
      box(u - 0.3, u + 0.3, 5.5, 5.66, BAYS + 4.8, BAYS + 6.2, [0.06, 0.07, 0.08]);
      const [x, zz] = z.at(u, BAYS + 5.5);
      lampSpots.push({ x, y: z.y, z: zz, lightHeight: 5.4 });
      colliders.addCircle(...z.at(u, BAYS + 5.88), 0.2);
    }

    // Paths: the square in front, the middle one, the ones round and across.
    const paths = [
      [-YARD_U, YARD_U, YARD + 13, GATE],
      [-HALF, HALF, GATE, PENS],
      [-IN, IN, PENS, BACK - 4],
      [-HALF, -OUT, PENS, BACK - 4],
      [OUT, HALF, PENS, BACK - 4],
      [-HALF, HALF, BACK - 4, BACK],
      [-OUT, -IN, PENS + ROW * 2, PENS + ROW * 2 + CROSS],
      [IN, OUT, PENS + ROW * 2, PENS + ROW * 2 + CROSS],
    ];
    for (const [u0, u1, w0, w1] of paths) {
      floor(u0, u1, w0, w1, PATH);
      pad((u0 + u1) / 2, (w0 + w1) / 2, (u1 - u0) / 2, (w1 - w0) / 2);
    }

    // The way in: an arch with the zoo's name, ticket huts, and bollards.
    for (const s of [-1, 1]) {
      box(s * 4.6 - 0.6, s * 4.6 + 0.6, -0.5, 4.9, GATE - 0.6, GATE + 0.6, STONE);
      box(s * 4.6 - 0.75, s * 4.6 + 0.75, 4.9, 5.2, GATE - 0.75, GATE + 0.75, WOOD);
      colliders.addBox(...z.at(s * 4.6, GATE), 0.65, 0.65, Math.atan2(-z.tz, z.tx));
      g.ball(s * 4.6, 5.7, GATE, 0.6, 0.6, 0.6, LEAF, 10, 7, 0.1);
      // A hut to buy tickets at.
      const u = s * 9;
      box(u - 1.6, u + 1.6, 0, 2.5, GATE - 1.2, GATE + 1.2, [0.62, 0.5, 0.3]);
      box(u - 1.1, u + 1.1, 1.0, 2.0, GATE - 1.24, GATE - 1.2, [0.03, 0.045, 0.055]);
      box(u - 1.3, u + 1.3, 0.9, 1.0, GATE - 1.5, GATE - 1.2, WOOD);
      box(u - 2, u + 2, 2.5, 2.72, GATE - 1.8, GATE + 1.5, [0.5, 0.12, 0.06]);
      colliders.addBox(...z.at(u, GATE), 1.65, 1.25, Math.atan2(-z.tz, z.tx));
    }
    for (const u of [-2.4, -0.8, 0.8, 2.4]) {
      g.wheel(u, 0, GATE - 1, 0.001, 0.001, WOOD, WOOD, 4);
      box(u - 0.11, u + 0.11, 0, 0.95, GATE - 1.11, GATE - 0.89, WOOD);
      colliders.addCircle(...z.at(u, GATE - 1), 0.12);
    }
    box(-4, 4, 3.5, 4.7, GATE - 0.12, GATE + 0.12, WOOD);
    picture(0, 4.1, GATE - 0.17, 7.8, 1.0, [0, -1], [0, 512 + index * 128, 1024, 128]);
    picture(0, 4.1, GATE + 0.17, 7.8, 1.0, [0, 1], [0, 512 + index * 128, 1024, 128]);
    // And one by the road, read from both ways along it.
    for (const s of [-1, 1]) box(9.9, 10.1, 0, 3.2, EDGE + 3 + s * 2 - 0.1, EDGE + 3 + s * 2 + 0.1, WOOD);
    for (const s of [-1, 1]) picture(10 + s * 0.14, 2.6, EDGE + 3, 4.4, 0.9, [s, 0], [0, 512 + index * 128, 1024, 128]);
    box(9.92, 10.08, 2.1, 3.1, EDGE + 0.7, EDGE + 5.3, WOOD);
    colliders.addSegment(...z.at(10, EDGE + 0.9), ...z.at(10, EDGE + 5.1));

    // The fence all round: a hedge on a low wall.
    const hedge = (u0, w0, u1, w1) => {
      const [a, b, c, d] = [Math.min(u0, u1) - 0.35, Math.max(u0, u1) + 0.35, Math.min(w0, w1) - 0.35, Math.max(w0, w1) + 0.35];
      box(a, b, -0.4, 0.45, c, d, STONE);
      box(a + 0.04, b - 0.04, 0.45, 1.75, c + 0.04, d - 0.04, LEAF);
      wall(u0, w0, u1, w1, 1.8);
    };
    for (const s of [-1, 1]) {
      hedge(s * 10.95, GATE, s * HALF, GATE);
      hedge(s * 5.6, GATE, s * 7.1, GATE);
      hedge(s * HALF, GATE, s * HALF, BACK);
    }
    hedge(-HALF, BACK, HALF, BACK);

    // The pens.
    const rail = (u0, w0, u1, w1) => {
      const len = Math.hypot(u1 - u0, w1 - w0);
      const n = Math.max(1, Math.round(len / 2.5));
      const alongU = Math.abs(u1 - u0) > Math.abs(w1 - w0);
      for (let k = 0; k <= n; k++) {
        const [u, w] = [lerp(u0, u1, k / n), lerp(w0, w1, k / n)];
        box(u - 0.09, u + 0.09, -0.3, 1.3, w - 0.09, w + 0.09, WOOD);
      }
      const t = 0.045;
      for (const y of [0.35, 0.75, 1.15]) {
        if (alongU) box(Math.min(u0, u1), Math.max(u0, u1), y - 0.06, y + 0.06, w0 - t, w0 + t, [0.3, 0.18, 0.09]);
        else box(u0 - t, u0 + t, y - 0.06, y + 0.06, Math.min(w0, w1), Math.max(w0, w1), [0.3, 0.18, 0.09]);
      }
      wall(u0, w0, u1, w1);
    };
    // (Real ones: nature.js plants them with the rest.)
    const tree = (u, w) => {
      const [x, zz] = z.at(u, w);
      trees.push({ x, z: zz, y: z.y - 0.1 });
    };
    for (const s of [-1, 1]) for (const w of [YARD + 4, YARD + 11]) tree(s * (YARD_U + 4), w);
    for (const p of z.pens) {
      const s = SPECIES[p.kind];
      const row = (p.w0 - PENS) / ROW;
      rail(p.u0, p.w0, p.u1, p.w0);
      if (!(row === 0 || row > 2)) rail(p.u0, p.w1, p.u1, p.w1);
      else if (row > 3) rail(p.u0, p.w1, p.u1, p.w1);
      rail(p.u0, p.w0, p.u0, p.w1);
      rail(p.u1, p.w0, p.u1, p.w1);
      p.solid = []; // (what the animals keep off: [u, w, r])
      const cu = (p.u0 + p.u1) / 2;
      const cw = (p.w0 + p.w1) / 2;
      const ground = s.sand ? [0.6, 0.45, 0.25] : s.ice ? [0.7, 0.78, 0.84] : null;
      if (ground) floor(p.u0, p.u1, p.w0, p.w1, ground, 0);
      else flat(own.grass, p.u0, p.u1, p.w0, p.w1, 0, 3);
      // A shelter in the far outer corner.
      const su = p.side * (OUT - 3.2);
      const sw = p.w1 - 2.4;
      const wood = [0.27, 0.16, 0.08];
      box(su - 2.4, su + 2.4, 0, 2.6, sw + 1.5, sw + 1.65, wood);
      for (const k of [-1, 1]) box(su + k * 2.4 - 0.08, su + k * 2.4 + 0.08, 0, 2.6, sw - 1.4, sw + 1.6, wood);
      g.box(su, 2.72, sw + 0.05, 2.8, 0.08, 2.0, [0.16, 0.2, 0.12], -0.12);
      p.solid.push([su, sw, 3.1]);
      // A pool, with a stony edge.
      if (s.pool) {
        const [ru, rw] = s.pool > 1 ? [6.4, 4.2] : [3.8, 2.9];
        const pu = cu - p.side * (s.pool > 1 ? 2.2 : 4.4);
        const pw = cw - (s.pool > 1 ? 1.4 : 2);
        const N = 20;
        const rim = (k, m) => {
          const a = (k / N) * Math.PI * 2;
          const r = 1 + 0.08 * Math.sin(a * 3 + p.w0);
          return [pu + Math.cos(a) * ru * r * m, pw + Math.sin(a) * rw * r * m];
        };
        for (let k = 0; k < N; k++) {
          const [a, b] = [rim(k, 1), rim(k + 1, 1)];
          const ids = [[pu, pw], a, b].map(([u, w]) => own.water.addVertex([u, 0.09, w], [0, 1, 0], [u / 4, w / 4]));
          own.water.addTriangle(...ids, [0, 1, 0]);
          const [c] = [rim(k + 0.5, 1.05)];
          const grey = 0.75 + rand() * 0.5;
          g.ball(c[0], 0.05, c[1], 0.45 + rand() * 0.3, 0.16 + rand() * 0.12, 0.45 + rand() * 0.3, (s.ice ? [0.8, 0.86, 0.9] : STONE).map((v) => v * grey), 7, 5, 0.1);
        }
        p.pool = { u: pu, w: pw, ru, rw, wade: !!s.wade };
        if (!s.wade && p.kind !== "hippo" && p.kind !== "crocodile") p.solid.push([pu, pw, Math.max(ru, rw) + 0.4]);
      }
      const room = (r) => {
        for (let k = 0; k < 40; k++) {
          const [u, w] = [lerp(p.u0 + r + 0.8, p.u1 - r - 0.8, rand()), lerp(p.w0 + r + 0.8, p.w1 - r - 0.8, rand())];
          if (p.solid.some(([a, b, q]) => Math.hypot(a - u, b - w) < q + r)) continue;
          if (p.pool && ((u - p.pool.u) / (p.pool.ru + r)) ** 2 + ((w - p.pool.w) / (p.pool.rw + r)) ** 2 < 1) continue;
          return [u, w];
        }
        return null;
      };
      for (let k = 0; k < (s.rocks ?? 0) + (s.ice ? 3 : 0); k++) {
        const at = room(1.3);
        if (!at) continue;
        const r = 0.8 + rand() * 0.6;
        const tint = s.ice ? [0.82, 0.88, 0.93] : STONE;
        g.ball(at[0], 0.25, at[1], r * 1.2, r * 0.7, r, tint, 9, 7, 0.14);
        g.ball(at[0] + r * 0.7, 0.15, at[1] + 0.3, r * 0.7, r * 0.45, r * 0.6, tint.map((v) => v * 0.85), 8, 6, 0.14);
        p.solid.push([at[0], at[1], r * 1.5]);
      }
      for (let k = 0; k < (s.trees ?? 0); k++) {
        const at = room(1.1);
        if (!at) continue;
        tree(at[0], at[1]);
        p.solid.push([at[0], at[1], 0.9]);
      }
      if (s.bamboo) {
        for (let k = 0; k < 3; k++) {
          const at = room(1);
          if (!at) continue;
          for (let q = 0; q < 12; q++) {
            const [u, w] = [at[0] + (rand() - 0.5) * 1.6, at[1] + (rand() - 0.5) * 1.6];
            const high = 2 + rand() * 1.4;
            g.box(u, high / 2, w, 0.035, high / 2, 0.035, [0.2, 0.36, 0.07], (rand() - 0.5) * 0.14);
            g.ball(u, high * 0.8, w, 0.32, high * 0.24, 0.32, [0.1, 0.27, 0.04], 6, 4, 0.2);
          }
          p.solid.push([at[0], at[1], 1.2]);
        }
      }
      // Its board, by the middle path and by the outer one.
      const k = KINDS.indexOf(p.kind);
      for (const [u, f] of [[p.side * (IN - 0.16), -p.side], [p.side * (OUT + 0.16), p.side]]) {
        for (const q of [-0.85, 0.85]) box(u - 0.04, u + 0.04, 0, 1.9, cw + q - 0.04, cw + q + 0.04, WOOD);
        box(Math.min(u, u + f * 0.07) - 0.02, Math.max(u, u + f * 0.07), 1.02, 2.0, cw - 1.0, cw + 1.0, WOOD);
        picture(u + f * 0.1, 1.51, cw, 1.9, 0.95, [f, 0], [(k % 4) * CELL.w, Math.floor(k / 4) * CELL.h, CELL.w, CELL.h]);
      }
    }
    // Benches and lamps down the middle path's ends.
    for (const w of [PENS + ROW * 2 + CROSS / 2]) {
      for (const s of [-1, 1]) {
        box(s * 8 - 0.9, s * 8 + 0.9, 0.42, 0.5, w - 0.22, w + 0.22, WOOD);
        for (const q of [-0.7, 0.7]) box(s * 8 + q - 0.05, s * 8 + q + 0.05, 0, 0.42, w - 0.18, w + 0.18, [0.05, 0.05, 0.055]);
        colliders.addSegment(...z.at(s * 8 - 0.9, w), ...z.at(s * 8 + 0.9, w));
      }
    }
    for (const w of [GATE + 2, PENS + ROW * 2 + CROSS / 2, BACK - 2]) {
      for (const s of [-1, 1]) {
        const u = s * (w === GATE + 2 ? 14 : OUT + 0.6);
        box(u - 0.06, u + 0.06, 0, 3.4, w - 0.06, w + 0.06, [0.05, 0.06, 0.06]);
        g.ball(u, 3.5, w, 0.19, 0.19, 0.19, [0.9, 0.85, 0.7], 8, 6);
        const [x, zz] = z.at(u, w);
        lampSpots.push({ x, y: z.y, z: zz, lightHeight: 3.3 });
        colliders.addCircle(x, zz, 0.12);
      }
    }

    const yaw = Math.atan2(-z.tz, z.tx);
    for (const [b, mat] of [[g, paint], [own.grass, grass], [own.yard, parkMats.yard], [own.line, parkMats.line], [own.water, water], [own.sign, sign]]) {
      if (!b.vertexCount) continue;
      const m = b.toMesh(`zoo_${z.island.id}_${mat.name}`, scene);
      m.material = mat;
      m.position.set(z.ox, z.y, z.oz);
      m.rotation.y = yaw;
      m.receiveShadows = true;
      m.isPickable = false;
      m.freezeWorldMatrix();
      m.geometry.fixed = true;
      meshes.push(m);
      if (mat === paint) casters.push(m);
    }
  });
  return { meshes, casters, lampSpots, trees };
}
