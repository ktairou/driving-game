import { Color3, DynamicTexture, Mesh, MeshBuilder, Texture, VertexBuffer } from "@babylonjs/core";
import { inTown } from "./road.js";
import { EDGE, PAD_U, PAD_W, levelGround } from "./carParks.js";
import { COUNTRY_WORKS, ISLANDS } from "./layout.js";
import { plainMaterial, rgb } from "./materials.js";

// The big shops you drive to, out on the roads of every country: supermarkets,
// toy shops, pet shops, sports shops, places to eat... (the names are ones
// everybody knows, in plain letters). Each is a car park open along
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

// `kind`: what sort it is (its insides, shops.js, and what stands outside).
// `near`: where it would best be. `half`: half the building's width.
const KIND = {
  supermarket: { small: "supermarket", half: 17, high: 6.4, wall: "#f3f1ea" },
  toys: { small: "toy shop", half: 14, high: 6, wall: "#ffd75e" },
  pets: { small: "pet shop", half: 13, high: 5.4, wall: "#e9f3f7" },
  chips: { small: "fish and chips", half: 10, high: 4.6, wall: "#f7f4ec" },
  burger: { small: "burgers", half: 11, high: 4.8, wall: "#efe6d6" },
  sports: { small: "sports shop", half: 15, high: 6.2, wall: "#e4e8ec" },
  tech: { small: "TVs and gadgets", half: 15, high: 6, wall: "#eceef0" },
  clothes: { small: "clothes", half: 14, high: 5.8, wall: "#f4f0ea" },
};
const shop = (id, kind, name, near, back, ink = "#ffffff", more = {}) => ({ id, kind, name, sign: name.toUpperCase(), near, ...KIND[kind], trim: back, signBack: back, signInk: ink, ...more });
// Britain's first four (planned before the zoos, so they stay where they've always been).
const FIRST = {
  britain: [
    shop("supermarket", "supermarket", "Tesco", [340, -500], "#1d4f9a"),
    shop("toys", "toys", "Smyths Toys", [-200, 60], "#d8342b", "#ffe45c"),
    shop("pets", "pets", "Pets at Home", [-60, 700], "#1f7a4a"),
    shop("chips", "chips", "Harry Ramsden's", [150, -650], "#1c4a8a"),
  ],
};
// The rest, in every country.
const REST = {
  britain: [
    shop("burgerBritain", "burger", "McDonald's", [-732, 505], "#b3221c", "#ffd23c"),
    shop("sportsBritain", "sports", "JD Sports", [-740, 363], "#1f2226"),
    shop("techBritain", "tech", "Currys", [367, -722], "#4a2a82"),
  ],
  france: [
    shop("marketFrance", "supermarket", "Carrefour", [2382, -559], "#1f5aa6"),
    shop("burgerFrance", "burger", "Burger King", [2543, -476], "#a8321e", "#ffe9c4"),
    shop("sportsFrance", "sports", "Decathlon", [3250, -396], "#2355b8"),
    shop("toysFrance", "toys", "JouéClub", [2283, 176], "#c8281e", "#ffe45c"),
    shop("techFrance", "tech", "Fnac", [3014, 631], "#c98a14", "#ffffff"),
  ],
  egypt: [
    shop("marketEgypt", "supermarket", "Spinneys", [187, -3216], "#2a7a3f"),
    shop("techEgypt", "tech", "B.TECH", [567, -2276], "#c2461c"),
    shop("burgerEgypt", "burger", "KFC", [-129, -2629], "#a81e2a", "#ffffff", { small: "fried chicken" }),
    shop("clothesEgypt", "clothes", "H&M", [590, -2919], "#b8202c"),
    shop("toysEgypt", "toys", "Toys R Us", [-189, -3070], "#2a58b0", "#ffe45c"),
  ],
  usa: [
    shop("marketUsa", "supermarket", "Walmart", [-2590, 722], "#1f5fae"),
    shop("burgerUsa", "burger", "McDonald's", [-2951, 713], "#b3221c", "#ffd23c"),
    shop("techUsa", "tech", "Best Buy", [-2202, -205], "#1c3f8a", "#ffe45c"),
    shop("clothesUsa", "clothes", "Gap", [-3145, 365], "#1f3358"),
    shop("petsUsa", "pets", "PetSmart", [-3313, 98], "#b83a2a"),
  ],
};

// Finds a place for each, by a straight and nearly level stretch of road,
// and levels the ground there.
export const planBigShops = (world) => plan(world, FIRST, []);
export const planMoreBigShops = (world, have) => plan(world, REST, have);

function plan(world, list, have) {
  const shops = [];
  for (const [id, defs] of Object.entries(list)) {
    const def = ISLANDS.find((d) => d.id === id);
    const usual = candidates(world, def);
    const easy = list === REST ? candidates(world, def, true) : [];
    for (const d of defs) {
      let best = null;
      let bestScore = Infinity;
      for (const c of [...usual, ...easy]) {
        if ([...have, ...shops].some((s) => Math.hypot(s.x - c.x, s.z - c.z) < 100)) continue;
        // (Not behind road works.)
        if (list === REST && COUNTRY_WORKS.some((r) => r.road === c.road.id && Math.abs(r.at - c.index) < 42)) continue;
        const score = Math.hypot(c.x - d.near[0], c.z - d.near[1]) / 60 + Math.abs(c.grade) * 90 + c.dev * (list === REST ? 30 : 6) + c.rough * 0.35 + (c.side === -1 ? 0 : 0.8);
        if (score < bestScore) {
          bestScore = score;
          best = c;
        }
      }
      if (best) {
        const s = { ...best, ...d, island: def };
        if (list === REST) {
          // (The yard is flat where the road bends up or down a little: put it
          // midway, so there's no step to speak of at either end.)
          const { road, index } = s;
          const off = [];
          for (let k = -11; k <= 11; k++) off.push(road.heights[road.closed ? (index + k + road.count) % road.count : index + k] - (s.y + s.grade * 2 * k));
          s.y += (Math.max(...off) + Math.min(...off)) / 2;
        }
        shops.push(s);
      }
      else console.warn("No room for", d.name, id);
    }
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
    s.door = { name: s.name, big: s.kind, trim: s.trim, style: "roadside", x: dx, z: dz, nx: -s.nx, nz: -s.nz, y: s.y, reach: 3.2 };
  }
  return shops;
}

// (`easy`: a little steeper and bendier will do, where there's hardly anywhere else.)
export function candidates(world, def, easy = false) {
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
      if (Math.abs(grade) > (easy ? 0.05 : 0.03)) continue;
      let dev = 0;
      let bad = false;
      for (let k = -13; k <= 13; k++) {
        dev = Math.max(dev, Math.abs(h(i + k) - (y + grade * 2 * k)));
        bad ||= road.bridge[at(i + k)] || !!road.gone?.[at(i + k)];
      }
      if (bad || dev > (easy ? 0.3 : 0.16)) continue;
      const [tx, tz] = road.tangents[i];
      if ([-12, 12].some((k) => road.tangents[at(i + k)][0] * tx + road.tangents[at(i + k)][1] * tz < (easy ? 0.955 : 0.98))) continue; // (straight)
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
        if (!ok || rough > (easy ? 13 : 9)) continue;
        [p.x, p.z] = p.at(0, EDGE + PAD_W / 2);
        out.push({ ...p, rough });
      }
    }
  }
  return out;
}

// The shop fronts seen through their glass (one row for each kind) and the
// signs (one for each shop).
const KINDS = Object.keys(KIND);
const PICS = { w: 1024, h: 2048, front: 100, sign: 56 };
const SIGNS = KINDS.length * PICS.front; // where they start
function frontPictures(scene, shops) {
  const t = new DynamicTexture("bigShopFronts", { width: PICS.w, height: PICS.h }, scene, true, Texture.TRILINEAR_SAMPLINGMODE);
  t.anisotropicFilteringLevel = 4;
  const g = t.getContext();
  const H = PICS.front;
  const COLS = ["#d8342b", "#2e6db4", "#f2b01e", "#3f9a4f", "#8e44ad", "#e8742a", "#f4f1e8", "#16a085"];
  const disc = (c, x, y, r) => {
    g.fillStyle = c;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  };
  const rect = (c, x, y, w, h) => {
    g.fillStyle = c;
    g.fillRect(x, y, w, h);
  };
  // What's in each stretch of 92 pixels along the window.
  const INSIDE = {
    table(x, y, i) {
      rect(i % 2 ? "#d8342b" : "#1c4a8a", x + 28, y + 19, 26, 9);
      rect("#8a5a34", x + 10, y + 60, 62, 5);
      rect("#8a5a34", x + 36, y + 65, 10, 30);
      rect(i % 2 ? "#1c4a8a" : "#d8342b", x + 4, y + 50, 8, 42);
      rect(i % 2 ? "#1c4a8a" : "#d8342b", x + 70, y + 50, 8, 42);
    },
    clothes(x, y, i) {
      if (i % 3 === 1) {
        const c = COLS[i % 6];
        disc("#e7ddd0", x + 40, y + 24, 6);
        rect(c, x + 29, y + 31, 22, 28);
        rect(c, x + 23, y + 32, 34, 8);
        rect("#2b2f36", x + 31, y + 59, 8, 34);
        rect("#2b2f36", x + 41, y + 59, 8, 34);
        return;
      }
      rect("#7b848c", x + 2, y + 34, 78, 3);
      for (let k = 0; k < 8; k++) rect(COLS[(i + (k >> 1)) % 8], x + 5 + k * 9.2, y + 38, 7.4, 34);
      for (const q of [3, 76]) rect("#7b848c", x + q, y + 34, 3, 60);
    },
    screens(x, y, i) {
      for (let r = 0; r < 2; r++) {
        rect("#15181b", x + 3, y + 18 + r * 38, 76, 34);
        const s = g.createLinearGradient(x, 0, x + 76, 0);
        s.addColorStop(0, ["#1e6fd0", "#2a9a50", "#d85a1c", "#6a3ab0"][(i + r) % 4]);
        s.addColorStop(1, ["#9fe0ff", "#e8f08a", "#ffd86a", "#f08ac0"][(i + r) % 4]);
        g.fillStyle = s;
        g.fillRect(x + 6, y + 21 + r * 38, 70, 28);
      }
    },
    sports(x, y, i) {
      if (i % 2) {
        rect("#3a4046", x, y + 22, 78, 72);
        for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) disc(["#f4f4f0", "#e07b3c", "#d9e04a", "#d8342b"][(r + c + i) % 4], x + 11 + c * 18.5, y + 36 + r * 23, 7.5);
        return;
      }
      for (let k = 0; k < 2; k++) {
        const c = COLS[(i + k * 3) % 7];
        rect(c, x + 8 + k * 38, y + 26, 22, 32);
        rect(c, x + 2 + k * 38, y + 26, 34, 11);
        rect("#ffffff", x + 15 + k * 38, y + 40, 8, 12);
      }
      rect("#3a4046", x, y + 74, 78, 20);
    },
    shelves(x, y, i, n) {
      rect("#6b4f38", x, y + 30, 78, 66);
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 7; c++) {
          const hh = 7.5 + ((i + r * 3 + c * 5) % 3) * 2;
          rect(COLS[(i * 3 + r * 5 + c * 2 + n) % COLS.length], x + 4 + c * 10.3, y + 32.5 + r * 15.6 + (12.5 - hh), 8.4, hh);
        }
      }
    },
  };
  const WHAT = { chips: "table", burger: "table", clothes: "clothes", tech: "screens", sports: "sports" };
  KINDS.forEach((kind, k) => {
    const y = k * H;
    // Inside: a bright room, its lamps, and rows of goods.
    const sky = g.createLinearGradient(0, y, 0, y + H);
    sky.addColorStop(0, "#fff4d8");
    sky.addColorStop(0.55, "#f0dcb4");
    sky.addColorStop(1, "#a08a6a");
    g.fillStyle = sky;
    g.fillRect(0, y, 1024, H);
    for (let x = 30; x < 1024; x += 120) rect("#ffffff", x, y + 8, 70, 4);
    for (let x = 14, i = 0; x < 1000; x += 92, i++) INSIDE[WHAT[kind] ?? "shelves"](x, y, i, k);
    // The frames between the panes.
    for (let x = 0; x <= 1024; x += 128) rect("#30363c", x - 4, y, 8, H);
    rect("#30363c", 0, y, 1024, 4);
    rect("#30363c", 0, y + H - 5, 1024, 5);
    // A shine across the glass.
    g.fillStyle = "rgba(255,255,255,0.14)";
    for (let x = 20; x < 1024; x += 256) {
      g.beginPath();
      g.moveTo(x + 60, y + 4);
      g.lineTo(x + 110, y + 4);
      g.lineTo(x + 50, y + H - 5);
      g.lineTo(x, y + H - 5);
      g.fill();
    }
  });
  // The signs: on the shop (left) and, with what it sells, by the road (right).
  g.textAlign = "center";
  g.textBaseline = "middle";
  shops.forEach((s, k) => {
    const y = SIGNS + k * PICS.sign;
    g.fillStyle = s.signBack;
    g.fillRect(0, y, 1024, PICS.sign);
    g.fillStyle = s.signInk;
    g.font = "900 42px Segoe UI, Helvetica, Arial, sans-serif";
    g.fillText(s.sign, 300, y + 30, 560);
    // (Drawn squashed, as the board by the road is taller than this is.)
    g.save();
    g.translate(812, y);
    g.scale(1, PICS.sign / 96);
    g.font = "900 46px Segoe UI, Helvetica, Arial, sans-serif";
    g.fillText(s.sign, 0, 32, 400);
    g.font = "700 32px Segoe UI, Helvetica, Arial, sans-serif";
    g.fillText(s.small, 0, 74, 400);
    g.restore();
  });
  t.update(true);
  return t;
}

// What stands outside (and on top of) the newer kinds.
const OUTSIDE = {
  burger({ s, box, ball, cyl, solidAt }) {
    // A giant burger on the roof, and tables with parasols.
    const w = FRONT + 2.2;
    const y = s.high + 0.5;
    if (s.name === "KFC") {
      // (A bucket of chicken instead.)
      cyl("paint", "#f4f1e8", 0, w, y, 2.7, 2.7, 3.5);
      for (let k = 0; k < 9; k++) {
        const t = (k / 9) * Math.PI * 2;
        box("paint", s.trim, Math.cos(t) * 1.5, w + Math.sin(t) * 1.5, y + 0.1, 0.46, 2.5, 0.46, -t);
      }
      cyl("paint", s.trim, 0, w, y + 2.6, 3.7, 0.2);
      for (let k = 0; k < 9; k++) {
        const r = k ? 1.05 : 0;
        ball("paint", k % 2 ? "#c9822e" : "#b56f24", Math.cos(k * 0.785) * r, w + Math.sin(k * 0.785) * r, y + 3.1 + (k ? 0 : 0.5), 1.25, 0.9);
        if (k % 3 === 1) cyl("paint", "#f4f1e8", Math.cos(k * 0.785) * r, w + Math.sin(k * 0.785) * r, y + 3.5, 0.2, 0.8);
      }
    } else {
    cyl("paint", "#d99a4a", 0, w, y, 3.7, 0.8, 4);
    cyl("paint", "#5a3018", 0, w, y + 0.8, 4.1, 0.7);
    cyl("paint", "#f2c22e", 0, w, y + 1.5, 4.3, 0.14);
    for (let k = 0; k < 12; k++) ball("paint", "#5aa548", Math.cos(k * 0.524) * 1.85, w + Math.sin(k * 0.524) * 1.85, y + 1.72, 1.0, 0.35);
    cyl("paint", "#d8342b", 0, w, y + 1.74, 3.8, 0.2);
    ball("paint", "#e0a552", 0, w, y + 1.95, 4.1, 0.8);
    for (let k = 0; k < 22; k++) {
      const r = 0.35 + (k % 4) * 0.36;
      ball("paint", "#fbf2da", Math.cos(k * 2.4) * r, w + Math.sin(k * 2.4) * r, y + 1.95 + 1.62 * Math.sqrt(1 - (r / 2.05) ** 2), 0.2, 0.5);
    }
    }
    for (const u of [-7.6, 7.6]) {
      const z = EDGE + 15.3;
      const g = s.grade * u;
      cyl("paint", "#e8c38a", u, z, 0.72 + g, 1.3, 0.07);
      cyl("gloss", "#5a5f65", u, z, g, 0.12, 2.5);
      cyl("paint", s.trim, u, z, 2.2 + g, 2.7, 0.55, 0.1);
      for (const a of [-1, 1]) cyl("paint", s.trim, u + a * 0.95, z, g, 0.5, 0.45);
      solidAt(u, z, 1.1);
    }
  },
  sports({ s, box, ball, solidAt }) {
    // A giant football on the roof, and a rack of bikes.
    const w = FRONT + 2.2;
    const y = s.high + 2.2;
    box("paint", "#5a5f65", 0, w, s.high + 0.4, 1.6, 0.5, 1.6);
    ball("paint", "#f4f4f0", 0, w, y, 3.6);
    const G = (1 + Math.sqrt(5)) / 2;
    for (const [a, b, c] of [[0, 1, G], [0, 1, -G], [0, -1, G], [0, -1, -G], [1, G, 0], [1, -G, 0], [-1, G, 0], [-1, -G, 0], [G, 0, 1], [G, 0, -1], [-G, 0, 1], [-G, 0, -1]]) {
      const l = Math.hypot(a, b, c) / 1.5;
      ball("paint", "#1d2024", a / l, w + c / l, y + b / l, 1.0);
    }
    const z = EDGE + 15.5;
    for (let k = 0; k < 4; k++) {
      const u = -7.4 + k * 0.7;
      const g = s.grade * u;
      box("gloss", ["#d8342b", "#2e6db4", "#f2b01e", "#3f9a4f"][k], u, z, 0.55 + g, 0.06, 0.07, 1.0);
      box("gloss", "#22262a", u, z - 0.45, 1.0 + g, 0.5, 0.05, 0.05);
      box("gloss", "#22262a", u, z + 0.3, 0.9 + g, 0.12, 0.06, 0.26);
      for (const d of [-0.52, 0.52]) ball("gloss", "#22262a", u, z + d, 0.34 + g, 0.12, 5.4, 5.4);
    }
    for (const u of [-7.1, -5.8]) solidAt(u, z, 0.85);
  },
  tech({ s, box, cyl, solidAt }) {
    // A giant games pad on the roof... standing up, so you see it from the road.
    const w = FRONT + 1.4;
    const y = s.high + 0.5;
    box("gloss", "#22262a", 0, w, y, 0.5, 0.8, 0.5);
    box("gloss", "#2b3036", 0, w, y + 0.8, 4.4, 2.2, 0.6);
    for (const a of [-1, 1]) box("gloss", "#2b3036", a * 2.2, w, y + 0.3, 1.2, 2.3, 0.6);
    box("gloss", "#e9ecee", -1.4, w - 0.35, y + 1.7, 1.1, 0.34, 0.14);
    box("gloss", "#e9ecee", -1.4, w - 0.35, y + 1.32, 0.34, 1.1, 0.14);
    for (const [a, b, c] of [[1.4, 0.45, "#3cc88a"], [1.4, -0.45, "#39a7e8"], [0.95, 0, "#f2b01e"], [1.85, 0, "#d8465a"]]) box("gloss", c, a, w - 0.35, y + 1.7 + b, 0.36, 0.36, 0.16);
    // Posts for charging, beside the path.
    for (const u of [-6, 6]) {
      box("gloss", "#e9ecee", u, EDGE + 15.4, s.grade * u, 0.6, 1.9, 0.4);
      box("gloss", "#3cc88a", u, EDGE + 15.18, 1.1 + s.grade * u, 0.4, 0.4, 0.04);
      solidAt(u, EDGE + 15.4, 0.45);
    }
  },
  clothes({ s, box, cyl, solidAt }) {
    // A giant shopping bag on the roof, and little trees in tubs.
    const w = FRONT + 1.8;
    const y = s.high + 0.5;
    box("paint", s.trim, 0, w, y, 2.8, 3.0, 1.4);
    box("paint", "#ffffff", 0, w - 0.72, y + 0.9, 2.0, 1.0, 0.04);
    for (const a of [-0.7, 0.7]) box("paint", "#ffffff", a, w - 0.4, y + 3, 0.12, 0.9, 0.12);
    box("paint", "#ffffff", 0, w - 0.4, y + 3.85, 1.52, 0.12, 0.12);
    for (const u of [-6.5, -4.4, 4.4, 6.5]) {
      const g = s.grade * u;
      cyl("paint", "#4a4f55", u, EDGE + 15.8, g, 0.7, 0.6, 0.85);
      cyl("paint", "#2f6b34", u, EDGE + 15.8, 0.6 + g, 0.9, 1.7, 0.1);
      solidAt(u, EDGE + 15.8, 0.45);
    }
  },
};

export function buildBigShops(scene, world, colliders, shops, parkMats) {
  if (!shops.length) return { meshes: [], casters: [], lampSpots: [], doors: [] };
  const solid = (name, roughness, metallic = 0) => plainMaterial(scene, name, rgb(1, 1, 1), { roughness, metallic });
  const mats = {
    paint: solid("bigShopPaint", 0.8),
    gloss: solid("bigShopGloss", 0.3),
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
    if (mat === "metal") mat = "gloss"; // (one mesh fewer for each shop)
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
    const kindRow = KINDS.indexOf(s.kind);
    const frontUV = (a, b) => [a, 1 - ((kindRow + 1) * PICS.front - 1) / PICS.h, b, 1 - (kindRow * PICS.front + 1) / PICS.h];
    const signUV = (a, b) => [a / PICS.w, 1 - (SIGNS + (row + 1) * PICS.sign - 1) / PICS.h, b / PICS.w, 1 - (SIGNS + row * PICS.sign + 1) / PICS.h];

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
    picture("sign", 0, FRONT - 0.42, s.high - 0.78, sw, Math.min(1.5, sw * (PICS.sign / 600)), signUV(0, 600));
    // Solid all round. (The doors too: you go in with the button.)
    const [cx, cz] = s.at(0, mid);
    colliders.addBox(cx, cz, H, (BACK - FRONT) / 2, yaw);
    // The sign by the road, at the end you come to first.
    // (Which is the other end where they drive on the right.)
    const su = (s.side === -1 ? -1 : 1) * (s.island.id === "britain" ? 1 : -1) * (PAD_U + 2.2);
    const base = s.grade * su;
    box("metal", "#4a4f55", su, EDGE + 3.4, base - 0.4, 0.3, 4.4, 0.3);
    box("paint", s.trim, su, EDGE + 3.4, base + 3.4, 0.35, 1.9, 4.7);
    const along = Math.atan2(s.tx, s.tz);
    for (const k of [1, -1]) picture("sign", su - k * 0.2, EDGE + 3.4, base + 4.35, 4.4, 1.6, signUV(606, 1018), k > 0 ? along : along + Math.PI);
    colliders.addCircle(...s.at(su, EDGE + 3.4), 0.3);

    // ---- What stands outside each.
    const solidAt = (u, w, r) => colliders.addCircle(...s.at(u, w), r);
    if (s.kind === "supermarket") {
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
    } else if (s.kind === "toys") {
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
    } else if (s.kind === "pets") {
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
    } else if (OUTSIDE[s.kind]) {
      OUTSIDE[s.kind]({ s, box, ball, cyl, solidAt, put, add, yaw, H });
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
  groups.clear();
  return { meshes, casters: meshes.filter((m) => /paint|gloss|metal/.test(m.name)), lampSpots, doors: shops.map((s) => s.door) };
}
