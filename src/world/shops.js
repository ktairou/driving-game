import { Color3, DynamicTexture, HemisphericLight, Mesh, MeshBuilder, PBRMaterial, PointLight, StandardMaterial, Texture, Vector3, VertexBuffer } from "@babylonjs/core";
import { HALL, hallKinds, hallMovers, hallRoom } from "./bigShopRooms.js";
import { LABELS, drawLabels, drawTags, goods, hallExtras, hallNewKinds, labelUV, newMovers, roomExtras, townExtras, townKinds } from "./moreShopRooms.js";

// ---------- Going into the shops ---------------------------------------------
// On foot by a shop's door in town (town.js gives each shop's door, name and
// the town's style), "Go in" takes you inside: a shop room with a counter, a
// shopkeeper behind it and a customer or two, and the things that shop sells
// (a cafe's tables and coffee machine, a bakery's bread, a bookshop's shelves,
// flowers, medicines, magazines, barber's chairs, wine, a market's goods).
// You walk about as in your house (the stick walks and turns), buy something
// at the counter, sit down in a cafe, and "Go outside" by the door.
//
// There is one shop room, far under the ground, set out afresh for each shop
// you go into (every kind is built once; only that kind's things are shown).
// Beside it is a bigger one, for the big shops out on the roads
// (bigShops.js; what's in them is bigShopRooms.js), where you fill a basket
// and pay at the till.
// Its windows show a picture of a street outside. It's lit by its own lamps.
//
// The room's frame: a across it (x), d from the front wall in (z), h up.

const IX = 0; // where the room is
const IZ = 0;
const IY = -80;
const HALF_A = 4; // the room: 8 m across...
const DEPTH = 10; // ...10 m deep...
const HIGH = 3.3; // ...and this high
const EYE = 1.62;
const BODY = 0.28;
const DOOR_REACH = 2.0; // this near a shop's door (outside) you can go in
// The two rooms: half the width, the depth, where the middle is, and its lamps.
const ROOMS = {
  room: { A: HALF_A, D: DEPTH, x: 0, lampH: 1.8, lamp: 9, range: 16, fill: 0.9 },
  hall: { A: HALL.A, D: HALL.D, x: HALL.x, lampH: 2.2, lamp: 9, range: 30, fill: 0.72 },
};

// The shops in town (facades.js paints their names): what kind each is, and
// what you buy there.
const TOWN = {
  "Costa Coffee": ["cafe", "a coffee"],
  Waterstones: ["books", "a book"],
  Greggs: ["bakery", "a sausage roll"],
  "Toni & Guy": ["barber", "some shampoo"],
  Boots: ["chemist", "some plasters"],
  "Tesco Express": ["mini", "a loaf of bread"],
  "The Entertainer": ["toybox", "a toy car"],
  WHSmith: ["news", "a newspaper and some sweets"],
  Starbucks: ["cafe", "a hot chocolate"],
  Subway: ["cafe", "a sandwich"],
  "H&M": ["fashion", "a hoodie"],
  "Cafe de Flore": ["cafe", "a hot chocolate"],
  Paul: ["bakery", "a baguette"],
  "Monceau Fleurs": ["florist", "a bunch of roses"],
  "Gibert Joseph": ["books", "a book"],
  Monoprix: ["mini", "some yoghurts"],
  Nicolas: ["wine", "a bottle of grape juice"],
  Sephora: ["chemist", "some perfume"],
  "Carrefour City": ["mini", "some cheese"],
  "Dunkin'": ["cafe", "a doughnut"],
  "Domino's Pizza": ["cafe", "a slice of pizza"],
  "7-Eleven": ["mini", "a slushy"],
  Walgreens: ["chemist", "some vitamins"],
  "Foot Locker": ["fashion", "some new trainers"],
  Apple: ["phones", "a phone"],
  "Spice Market": ["market", "a bag of spices"],
  "El Ezaby Pharmacy": ["chemist", "some plasters"],
  "Cilantro Cafe": ["cafe", "a glass of mint tea"],
  "Seoudi Market": ["mini", "some mangoes"],
  Vodafone: ["phones", "a phone case"],
  "Diwan Bookstore": ["books", "a book"],
};
const kindOf = (name) => TOWN[name]?.[0] ?? "market";
const buys = (name) => TOWN[name]?.[1] ?? "something";
// Where you eat what you've ordered: what comes to your table, and for what.
const FOOD = { chips: { set: "chips~meal", of: "fish and chips" }, burger: { set: "burger~meal", of: "a burger and chips" } };
// What's going on in the pet and toy shops for a while after you've stroked,
// fed or tooted something (seconds left, in the state).
const BUSY = ["toot", "hop", "wag", "feed", "bob", "shot"];
// Walls, by kind.
const WALLS = { cafe: "#efe2cc", bakery: "#f6ecc8", books: "#2f4a3a", florist: "#e8f0e4", chemist: "#f4f6f7", news: "#e9edf3", barber: "#f2f2ee", wine: "#6e3b2c", market: "#d9a46a" };
// The street outside the windows, by town style.
const STREET = {
  british: { sky: "#9cc4e8", walls: ["#9a4b3a", "#c9a46a", "#efe7d6", "#b45a44"] },
  paris: { sky: "#a9cbe8", walls: ["#efe2c4", "#e8d8b8", "#f2e8d2", "#dcc9a6"] },
  roadside: { sky: "#9cc4e8", fields: true },
  city: { sky: "#a4c2df", walls: ["#7d8288", "#a8642f", "#c9c4ba", "#5b6066"] },
  desert: { sky: "#bcd6ee", walls: ["#e8c99a", "#fbf3e3", "#d9bd90", "#eedcb8"] },
};

const lin = (hex) => Color3.FromHexString(hex).toLinearSpace();

function canvasTexture(scene, name, w, h, draw, sampling = Texture.TRILINEAR_SAMPLINGMODE) {
  const t = new DynamicTexture(name, { width: w, height: h }, scene, true, sampling);
  draw(t.getContext(), w, h);
  t.update(true);
  return t;
}

// Floors: dark boards, black and white tiles, terracotta.
function boards(g, W, H) {
  for (let r = 0; r < 8; r++) {
    for (let k = -1; k < 4; k++) {
      const l = 30 + ((r * 37 + k * 11) % 20);
      g.fillStyle = `rgb(${92 + l}, ${58 + l * 0.6}, ${34 + l * 0.3})`;
      g.fillRect(((k + (r % 2) * 0.5) * W) / 3, (r * H) / 8, W / 3 - 1, H / 8 - 1);
    }
  }
}
function checker(g, W, H) {
  const n = 4;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    g.fillStyle = (i + j) % 2 ? "#1c1c1e" : "#eeeae2";
    g.fillRect((i * W) / n, (j * H) / n, W / n, H / n);
  }
}
function terracotta(g, W, H) {
  g.fillStyle = "#d8cfc0";
  g.fillRect(0, 0, W, H);
  const n = 4;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = ((i * 7 + j * 13) % 9) * 3;
    g.fillStyle = `rgb(${176 + k}, ${92 + k * 0.6}, ${62 + k * 0.4})`;
    g.fillRect((i * W) / n + 2, (j * H) / n + 2, W / n - 4, H / n - 4);
  }
}
// Pale tiles; and a toy shop's squares of every colour.
function pale(g, W, H) {
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
    const k = ((i + j) % 2) * 8;
    g.fillStyle = `rgb(${196 - k}, ${199 - k}, ${198 - k})`;
    g.fillRect((i * W) / 2, (j * H) / 2, W / 2, H / 2);
  }
  g.fillStyle = "#9da1a0";
  for (const p of [0, 0.5]) {
    g.fillRect(p * W, 0, 2, H);
    g.fillRect(0, p * H, W, 2);
  }
}
function playmat(g, W, H) {
  const c = ["#5fb6e8", "#f6c945", "#f08a5a", "#7cc66a"];
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
    g.fillStyle = c[j * 2 + i];
    g.fillRect((i * W) / 2, (j * H) / 2, W / 2, H / 2);
  }
}
// Book spines: rows of colours, a few lighter titles.
function spines(g, W, H) {
  g.fillStyle = "#3a2a1c";
  g.fillRect(0, 0, W, H);
  const rows = 4;
  let seed = 3;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const cols = ["#8a1d1d", "#1d3a6a", "#2c5e3a", "#c9a14a", "#5a2c6a", "#e6dccb", "#1a1a1a", "#b8562a"];
  for (let r = 0; r < rows; r++) {
    const y0 = (r * H) / rows;
    let x = 0;
    while (x < W) {
      const w = 5 + rnd() * 9;
      const h = (H / rows) * (0.72 + rnd() * 0.24);
      g.fillStyle = cols[Math.floor(rnd() * cols.length)];
      g.fillRect(x, y0 + H / rows - h - 3, w - 1, h);
      g.fillStyle = "rgba(255,240,200,0.5)";
      g.fillRect(x + 1, y0 + H / rows - h * 0.7, w - 3, 2);
      x += w;
    }
    g.fillStyle = "#24180f";
    g.fillRect(0, y0 + H / rows - 3, W, 3);
  }
}

// Builds boxes, cylinders and balls in the room's frame, each in one colour
// (vertex colours), gathered by set (the room itself, or a kind of shop) and
// material, and merged at the end.
function kit(scene) {
  const groups = new Map();
  let set = "room";
  let ox = IX; // (where the middle of the room being furnished is)
  const add = (mat, col, m) => {
    if (col) {
      const c = lin(col);
      const n = m.getTotalVertices();
      const cols = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) cols.set([c.r, c.g, c.b, 1], i * 4);
      m.setVerticesData(VertexBuffer.ColorKind, cols);
    }
    const key = `${set}|${mat}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(m);
    return m;
  };
  return {
    use(s, x = 0) {
      set = s;
      ox = IX + x;
    },
    box(mat, col, a, d, h, sa, sh, sd) {
      const m = MeshBuilder.CreateBox("shopPart", { width: sa, height: sh, depth: sd }, scene);
      m.position.set(ox + a, IY + h + sh / 2, IZ + d);
      return add(mat, col, m);
    },
    cyl(mat, col, a, d, h, diam, sh, top = diam, tess = 14) {
      const m = MeshBuilder.CreateCylinder("shopPart", { diameterTop: top, diameterBottom: diam, height: sh, tessellation: tess }, scene);
      m.position.set(ox + a, IY + h + sh / 2, IZ + d);
      return add(mat, col, m);
    },
    // (There are a great many little ones in the big shops: those are plainer.)
    ball(mat, col, a, d, h, diam, squash = 1) {
      const m = MeshBuilder.CreateSphere("shopPart", { diameterX: diam, diameterZ: diam, diameterY: diam * squash, segments: ox === IX ? (diam < 0.16 ? 2 : diam < 0.3 ? 4 : 6) : diam < 0.12 ? 1 : diam < 0.25 ? 3 : diam < 0.6 ? 4 : 8 }, scene);
      m.position.set(ox + a, IY + h, IZ + d);
      return add(mat, col, m);
    },
    // A picture on a wall, facing `face` (+d, -d, +a, -a); its middle yMid up.
    plane(mat, a, d, yMid, w, h, face) {
      const m = MeshBuilder.CreatePlane("shopPart", { width: w, height: h }, scene);
      const f = { "+d": [0, 1], "-d": [0, -1], "+a": [1, 0], "-a": [-1, 0] }[face];
      m.position.set(ox + a, IY + yMid, IZ + d);
      m.rotation.y = Math.atan2(-f[0], -f[1]);
      return add(mat, null, m);
    },
    // One of the signs or pictures drawn together (moreShopRooms.js), `yMid` up.
    pic(name, a, d, yMid, w, h, face) {
      const m = this.plane("label", a, d, yMid, w, h, face);
      const [u0, v0, u1, v1] = labelUV(name);
      m.setVerticesData(VertexBuffer.UVKind, [u0, v0, u1, v0, u1, v1, u0, v1]);
      return m;
    },
    // The price tickets along a shelf's edge, `len` of them.
    tags(a, d, yMid, len, face) {
      const m = this.plane("tags", a, d, yMid, len, 0.055, face);
      m.setVerticesData(VertexBuffer.UVKind, [0, 0, len * 2, 0, len * 2, 1, 0, 1]);
      return m;
    },
    floor(mat, { A, D }) {
      const m = MeshBuilder.CreateGround("shopPart", { width: A * 2, height: D }, scene);
      // (The pattern the same size in either room.)
      m.setVerticesData(VertexBuffer.UVKind, m.getVerticesData(VertexBuffer.UVKind).map((v, i) => (i % 2 ? (v * D) / DEPTH : (v * A) / HALF_A)));
      m.position.set(ox, IY, IZ + D / 2);
      return add(mat, null, m);
    },
    merge(mats) {
      const sets = {};
      for (const [key, list] of groups) {
        const [s, mat] = key.split("|");
        // (Merging needs the same attributes on every part: give any part
        // without colours plain white ones.)
        const kinds = (x) => x.getVerticesDataKinds().sort().join();
        if (new Set(list.map(kinds)).size > 1) {
          for (const x of list) {
            if (x.isVerticesDataPresent(VertexBuffer.ColorKind)) continue;
            x.setVerticesData(VertexBuffer.ColorKind, new Float32Array(x.getTotalVertices() * 4).fill(1));
          }
          if (new Set(list.map(kinds)).size > 1) console.warn("shops: parts differ in", key, [...new Set(list.map(kinds))]);
        }
        const m = Mesh.MergeMeshes(list, true, true);
        m.name = `shop_${s}_${mat}`;
        m.material = mats[mat];
        m.isPickable = false;
        m.freezeWorldMatrix();
        m.geometry.fixed = true; // (memory.js lets go of its copy)
        m.setEnabled(false);
        (sets[s] ??= []).push(m);
      }
      groups.clear(); // (or all the little pieces would be kept for ever: some 70 MB)
      return sets;
    },
  };
}

export function buildShops(scene, shops) {
  const K = kit(scene);
  const { box, cyl, ball, plane } = K;
  const pbr = (name, rough, metal = 0) => {
    const m = new PBRMaterial(name, scene);
    m.albedoColor = Color3.White();
    m.roughness = rough;
    m.metallic = metal;
    m.fogEnabled = false;
    return m;
  };
  const shown = (name, tex) => {
    const m = new StandardMaterial(name, scene);
    m.disableLighting = true;
    m.emissiveTexture = tex;
    m.diffuseColor = Color3.Black();
    m.specularColor = Color3.Black();
    m.fogEnabled = false;
    return m;
  };
  const tex = (name, w, h, draw, scale) => {
    const t = canvasTexture(scene, name, w, h, draw);
    t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE;
    if (scale) {
      t.uScale = scale[0];
      t.vScale = scale[1];
    }
    return t;
  };
  const floorMat = (name, draw, scale) => {
    const m = pbr(name, 0.55);
    m.albedoTexture = tex(`${name}Tex`, 256, 256, draw, scale);
    return m;
  };
  // The pictures that change with the shop: the street outside, the sign, the menu.
  const windowTex = new DynamicTexture("shopWindow", { width: 512, height: 256 }, scene, true);
  const signTex = new DynamicTexture("shopSign", { width: 512, height: 128 }, scene, true);
  const menuTex = new DynamicTexture("shopMenu", { width: 256, height: 256 }, scene, true);
  const mats = {
    wall: pbr("shopWall", 0.9),
    paint: pbr("shopPaint", 0.9),
    wood: pbr("shopWood", 0.6),
    gloss: pbr("shopGloss", 0.25),
    metal: pbr("shopMetal", 0.3, 0.85),
    cloth: pbr("shopCloth", 1),
    glass: pbr("shopGlass", 0.05),
    glow: pbr("shopGlow", 0.5),
    floorWood: floorMat("shopFloorWood", boards, [3, 3.75]),
    floorTile: floorMat("shopFloorTile", checker, [5, 6.25]),
    floorPale: floorMat("shopFloorPale", pale, [4, 5]),
    floorPlay: floorMat("shopFloorPlay", playmat, [4, 5]),
    floorStone: floorMat("shopFloorStone", terracotta, [4, 5]),
    books: pbr("shopBooks", 0.8),
    window: shown("shopWindowMat", windowTex),
    sign: shown("shopSignMat", signTex),
    menu: shown("shopMenuMat", menuTex),
    label: shown("shopLabelMat", tex("shopLabels", LABELS.w, LABELS.h, drawLabels)),
    tags: pbr("shopTags", 0.7),
    brand: pbr("shopBrand", 0.4), // (the colour of the shop you're in)
  };
  mats.glass.alpha = 0.25;
  mats.glow.unlit = true;
  mats.tags.albedoTexture = tex("shopTagsTex", 256, 32, drawTags);
  mats.books.albedoTexture = tex("shopSpines", 256, 256, spines, [1, 1]);

  // ---- The room: walls, ceiling and lamps, the front with its windows and
  // glass door, a door at the back to the stockroom.
  K.use("room");
  const A = HALF_A;
  const T = 0.2;
  box("wall", "#ffffff", -A - T / 2, DEPTH / 2, 0, T, HIGH, DEPTH);
  box("wall", "#ffffff", A + T / 2, DEPTH / 2, 0, T, HIGH, DEPTH);
  box("wall", "#ffffff", 0, DEPTH + T / 2, 0, A * 2 + 2 * T, HIGH, T);
  box("paint", "#f4f2ee", 0, DEPTH / 2, HIGH, A * 2 + 2 * T, 0.1, DEPTH + 2 * T);
  // Front: solid below the windows and above them, the door between.
  const WIN = [[-3.6, -0.9], [0.9, 3.6]];
  box("paint", "#2b2b2e", 0, -T / 2, 0, A * 2 + 2 * T, 0.55, T);
  box("paint", "#2b2b2e", 0, -T / 2, 2.6, A * 2 + 2 * T, HIGH - 2.6, T);
  for (const a of [-3.8, 3.8]) box("paint", "#2b2b2e", a, -T / 2, 0.55, 0.4, 2.05, T);
  for (const a of [-0.75, 0.75]) box("paint", "#2b2b2e", a, -T / 2, 0.55, 0.3, 2.05, T);
  for (const [a0, a1] of WIN) {
    plane("window", (a0 + a1) / 2, 0.01, 1.575, a1 - a0, 2.05, "+d");
    box("paint", "#efece6", (a0 + a1) / 2, 0.12, 0.5, a1 - a0 + 0.1, 0.06, 0.25);
  }
  plane("window", 0, 0.01, 1.85, 1.2, 1.5, "+d");
  box("paint", "#2b2b2e", 0, 0.03, 0, 1.3, 1.1, 0.06);
  box("metal", "#c8ccd0", 0.45, 0.08, 1.0, 0.04, 0.04, 0.14);
  // Skirting, the back door, lamps in the ceiling.
  for (const s of [-1, 1]) box("paint", "#3a3330", s * (A - 0.01), DEPTH / 2, 0, 0.02, 0.12, DEPTH);
  box("paint", "#3a3330", 0, DEPTH - 0.01, 0, A * 2, 0.12, 0.02);
  box("paint", "#5a4636", 2.6, DEPTH - 0.04, 0, 1.0, 2.15, 0.06);
  box("metal", "#c8ccd0", 2.25, DEPTH - 0.09, 1.0, 0.12, 0.04, 0.04);
  box("paint", "#ffffff", 2.6, DEPTH - 0.075, 1.75, 0.5, 0.14, 0.01);
  for (const d of [2.5, 5, 7.5]) for (const a of [-1.8, 1.8]) box("glow", "#fff6e0", a, d, HIGH - 0.02, 0.6, 0.02, 0.6);
  // The counter, its till and the sign on the wall behind it (the same in every shop, but for what's on it).
  box("wood", "#4a3424", -2.6, 5.5, 0, 0.7, 1.0, 4.4);
  box("gloss", "#e9e6df", -2.62, 5.5, 1.0, 0.82, 0.05, 4.5);
  box("gloss", "#1d1f22", -2.7, 7.2, 1.05, 0.4, 0.12, 0.45);
  box("gloss", "#1d1f22", -2.75, 7.2, 1.17, 0.08, 0.28, 0.4);
  plane("sign", -A + 0.02, 5.5, 2.45, 2.6, 0.65, "+a");

  // ---- Each kind of shop.
  const kinds = {};
  // Shelves along a wall (or freestanding): `face` the way the front looks; items(h, a, d, along) puts things on each shelf.
  const shelves = (a, d, len, face, levels, tall, items, col = "#6b4a32", deep = 0.42) => {
    const alongA = face === "+d" || face === "-d";
    const [sa, sd] = alongA ? [len, deep] : [deep, len];
    box("wood", col, a, d, 0, sa, 0.1, sd);
    const back = { "+a": [-1, 0], "-a": [1, 0], "+d": [0, -1], "-d": [0, 1] }[face];
    box("wood", col, a + (back[0] * deep) / 2, d + (back[1] * deep) / 2, 0, alongA ? len : 0.03, tall, alongA ? 0.03 : len);
    for (const s of [-1, 1]) box("wood", col, a + (alongA ? (s * len) / 2 : 0), d + (alongA ? 0 : (s * len) / 2), 0, alongA ? 0.04 : deep, tall, alongA ? deep : 0.04);
    for (let k = 0; k < levels; k++) {
      const h = 0.3 + (k * (tall - 0.4)) / Math.max(1, levels - 1);
      box("wood", col, a, d, h, sa, 0.03, sd);
      items(h + 0.03, a, d, alongA, len, k);
      const out = deep / 2 + 0.006;
      K.tags(a - back[0] * out, d - back[1] * out, h + 0.012, len, face);
    }
  };
  // A row of things along a shelf.
  const row = (step, h, a, d, alongA, len, put) => {
    for (let s = -len / 2 + step / 2; s < len / 2; s += step) put(alongA ? a + s : a, alongA ? d : d + s, h, s);
  };
  const COL = ["#c0392b", "#2e6db4", "#e5b13a", "#3f8f4f", "#8e44ad", "#e67e22", "#ecf0f1", "#16a085"];
  const blocksOf = {};
  const spotsOf = {};
  const peopleOf = {};
  const keeperOf = {};
  const begin = (kind, floor, walls, room = "room") => {
    K.use(kind, ROOMS[room].x);
    kinds[kind] = { floor, walls, room };
    K.floor(floor, ROOMS[room]);
    blocksOf[kind] = [];
    spotsOf[kind] = [];
  };
  const block = (kind, a0, a1, d0, d1) => blocksOf[kind].push([a0, a1, d0, d1]);
  // (`plate`: where food goes in front of it.)
  const seat = (kind, a, d, look, plate = null) => spotsOf[kind].push({ a, d, r: 1.0, id: "sit", label: "Sit down", pose: { a, d, yaw: look, h: 1.12 }, plate });
  const chair = (a, d, look, col = "#3a2a20") => {
    box("wood", col, a, d, 0.44, 0.42, 0.05, 0.42);
    for (const [x, z] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) box("wood", col, a + x, d + z, 0, 0.04, 0.44, 0.04);
    const bx = -Math.sin(look) * 0.2;
    const bz = -Math.cos(look) * 0.2;
    box("wood", col, a + bx, d + bz, 0.49, Math.abs(bz) > 0.1 ? 0.42 : 0.04, 0.45, Math.abs(bz) > 0.1 ? 0.04 : 0.42);
  };
  const plant = (a, d, s = 1) => {
    cyl("gloss", "#d9d4cc", a, d, 0, 0.42 * s, 0.42 * s, 0.5 * s);
    ball("cloth", "#2f6b34", a, d, 0.85 * s, 0.75 * s, 1.1);
    ball("cloth", "#3d7f41", a + 0.15 * s, d - 0.1, 1.15 * s, 0.45 * s);
  };
  const tableCafe = (kind, a, d) => {
    cyl("metal", "#2b2b2e", a, d, 0, 0.45, 0.04);
    cyl("metal", "#2b2b2e", a, d, 0.04, 0.07, 0.68);
    cyl("gloss", "#efe9de", a, d, 0.72, 0.72, 0.04);
    ball("gloss", "#ffffff", a + 0.12, d, 0.79, 0.09, 0.7);
    block(kind, a - 0.4, a + 0.4, d - 0.4, d + 0.4);
    for (const s of [-1, 1]) {
      chair(a + s * 0.62, d, s > 0 ? -Math.PI / 2 : Math.PI / 2);
      seat(kind, a + s * 0.62, d, s > 0 ? -Math.PI / 2 : Math.PI / 2);
    }
    // A lamp hanging over it.
    cyl("metal", "#2b2b2e", a, d, 2.1, 0.01, HIGH - 2.1);
    cyl("gloss", "#1f4a36", a, d, 1.95, 0.42, 0.18, 0.08);
    ball("glow", "#fff0c8", a, d, 1.95, 0.14);
  };
  const counterFront = (kind) => {
    block(kind, -A, -2.2, 3.2, 7.8);
    spotsOf[kind].push({ a: -1.7, d: 5.5, r: 1.2, id: "buy" });
  };

  // Cafe: coffee machine and cakes on the counter, a menu board, little tables, lamps over them.
  begin("cafe", "floorWood", WALLS.cafe);
  counterFront("cafe");
  box("metal", "#b9bec4", -2.65, 6.5, 1.05, 0.45, 0.45, 0.6);
  box("gloss", "#8a1d1d", -2.65, 6.5, 1.5, 0.47, 0.06, 0.62);
  for (const k of [0, 1, 2]) cyl("gloss", "#ffffff", -2.55, 6.0 - k * 0.1, 1.05 + k * 0.09, 0.08, 0.09, 0.09);
  box("glass", "#ffffff", -2.6, 4.3, 1.05, 0.6, 0.38, 1.3);
  for (const [k, c] of ["#f3d1dc", "#6b3f2a", "#f2e2b8", "#c0392b"].entries()) cyl("cloth", c, -2.6, 3.8 + k * 0.33, 1.07, 0.22, 0.12);
  plane("menu", 0.9, DEPTH - 0.02, 2.0, 1.6, 1.4, "-d");
  for (const [a, d] of [[2.6, 2.8], [2.6, 5.4], [2.6, 8.0], [0.3, 7.6]]) tableCafe("cafe", a, d);
  plant(-3.5, 0.6);
  peopleOf.cafe = [{ a: 1.5, d: 4.1, h: Math.PI / 2 }, { a: -1.5, d: 4.6, h: -Math.PI / 2 }];

  // Bakery: bread in the glass case and on shelves behind the counter, baskets on a table.
  begin("bakery", "floorTile", WALLS.bakery);
  counterFront("bakery");
  box("glass", "#ffffff", -2.55, 4.6, 1.05, 0.62, 0.45, 2.2);
  for (let k = 0; k < 6; k++) ball("cloth", k % 2 ? "#c98a3d" : "#a8642a", -2.55, 3.7 + k * 0.36, 1.15, 0.26, 0.55);
  shelves(-3.75, 5.5, 4.0, "+a", 4, 2.2, (h, a, d, alongA, len, k) => row(0.42, h, a, d, alongA, len, (x, z, y) => ball("cloth", ["#b8732f", "#d39a4a", "#8a5222", "#e0b26a"][k % 4], x, z, y + 0.1, 0.36, 0.5)));
  box("wood", "#8a6440", 2.4, 5.0, 0, 1.2, 0.8, 2.4);
  block("bakery", 1.8, 3.0, 3.8, 6.2);
  for (const dz of [-0.7, 0, 0.7]) {
    cyl("cloth", "#b8925a", 2.4, 5.0 + dz, 0.8, 0.55, 0.16, 0.6);
    for (const s of [-0.12, 0.1]) ball("cloth", "#c98a3d", 2.4 + s, 5.0 + dz, 0.98, 0.22, 0.6);
  }
  box("wood", "#2a2a2a", 0.4, DEPTH - 0.03, 1.4, 1.4, 1.0, 0.02);
  plane("menu", 0.4, DEPTH - 0.05, 1.9, 1.3, 0.9, "-d");
  plant(3.5, 0.7, 0.8);
  peopleOf.bakery = [{ a: -1.6, d: 4.4, h: -Math.PI / 2 }, { a: 1.5, d: 5.4, h: Math.PI / 2 }];

  // Books: tall shelves round the walls, two low ones in the middle, an armchair.
  begin("books", "floorWood", WALLS.books);
  counterFront("books");
  // (In runs of about a metre, so the spines keep their size.)
  const booksOn = (h, a, d, alongA, len) => {
    const n = Math.max(1, Math.round(len / 1.0));
    const seg = (len - 0.06) / n;
    for (let k = 0; k < n; k++) {
      const s = -len / 2 + 0.03 + seg * (k + 0.5);
      box("books", null, alongA ? a + s : a, alongA ? d : d + s, h, alongA ? seg - 0.01 : 0.3, 0.3 + ((k * 7) % 3) * 0.02, alongA ? 0.3 : seg - 0.01);
    }
  };
  shelves(3.75, 5.0, 8.4, "-a", 5, 2.4, booksOn, "#4a3020");
  shelves(0.4, DEPTH - 0.24, 4.2, "-d", 5, 2.4, booksOn, "#4a3020");
  for (const d of [3.2, 6.4]) {
    shelves(0.6, d, 2.2, "+a", 3, 1.3, booksOn, "#5a3a26");
    shelves(1.04, d, 2.2, "-a", 3, 1.3, booksOn, "#5a3a26");
    block("books", 0.3, 1.35, d - 1.15, d + 1.15);
  }
  block("books", 3.4, A, 0.7, 9.3);
  block("books", -1.8, 2.6, 9.4, DEPTH);
  box("cloth", "#7a2a2a", -1.0, 8.9, 0, 0.9, 0.42, 0.85);
  box("cloth", "#7a2a2a", -1.0, 9.25, 0.42, 0.9, 0.55, 0.2);
  seat("books", -1.0, 8.85, Math.PI);
  block("books", -1.5, -0.5, 8.45, 9.4);
  peopleOf.books = [{ a: 2.8, d: 4.5, h: Math.PI / 2 }, { a: 0, d: 6.4, h: -Math.PI / 2 }];

  // Florist: steps of buckets of flowers along the wall, bouquets on a table, plants.
  begin("florist", "floorStone", WALLS.florist);
  counterFront("florist");
  for (let k = 0; k < 3; k++) {
    box("wood", "#e8e2d6", 3.5 - k * 0.42, 5.0, 0, 0.42, 0.35 + k * 0.35, 7.0);
    for (let d = 1.8; d < 8.4; d += 0.55) {
      const a = 3.5 - k * 0.42;
      const h = 0.35 + k * 0.35;
      cyl("metal", "#9aa3a8", a, d, h, 0.3, 0.3, 0.34);
      const c = COL[(k * 5 + Math.round(d * 3)) % COL.length];
      for (const [x, z] of [[0, 0], [0.08, 0.07], [-0.07, 0.06], [0.03, -0.08]]) ball("cloth", c, a + x, d + z, h + 0.42 + Math.abs(x) * 2, 0.13);
      ball("cloth", "#3f8f4f", a, d, h + 0.32, 0.26, 0.6);
    }
  }
  block("florist", 2.4, A, 1.4, 8.6);
  box("wood", "#8a6440", 0.6, 5.0, 0, 1.0, 0.85, 1.8);
  block("florist", 0.1, 1.1, 4.1, 5.9);
  for (const dz of [-0.55, 0, 0.55]) {
    cyl("cloth", "#efe6d2", 0.6, 5.0 + dz, 0.85, 0.24, 0.14);
    for (const [x, z, c] of [[0, 0, "#e84a6a"], [0.07, 0.05, "#ffffff"], [-0.06, 0.04, "#f2c94c"]]) ball("cloth", c, 0.6 + x, 5.0 + dz + z, 1.08, 0.12);
  }
  plant(-3.4, 0.8, 1.2);
  plant(1.0, 9.2, 1.3);
  peopleOf.florist = [{ a: 1.9, d: 3.6, h: Math.PI / 2 }, { a: -1.6, d: 6.2, h: -Math.PI / 2 }];

  // Chemist: white shelves of little boxes, a green cross, a low shelf in the middle.
  begin("chemist", "floorTile", WALLS.chemist);
  counterFront("chemist");
  const boxes = (h, a, d, alongA, len, k) => row(0.16, h, a, d, alongA, len, (x, z, y, s) => box("gloss", COL[(k * 3 + Math.round(s * 7) + 16) % COL.length], x, z, y, alongA ? 0.12 : 0.18, 0.2, alongA ? 0.18 : 0.12));
  shelves(3.75, 5.0, 8.4, "-a", 5, 2.2, boxes, "#f2f2f2");
  shelves(0.6, 5.0, 3.0, "+a", 3, 1.2, boxes, "#f2f2f2");
  shelves(1.04, 5.0, 3.0, "-a", 3, 1.2, boxes, "#f2f2f2");
  block("chemist", 3.4, A, 0.7, 9.3);
  block("chemist", 0.3, 1.35, 3.4, 6.6);
  box("glow", "#38c060", -A + 0.03, 8.6, 2.0, 0.02, 0.6, 0.2);
  box("glow", "#38c060", -A + 0.03, 8.6, 2.2, 0.02, 0.2, 0.6);
  peopleOf.chemist = [{ a: 2.9, d: 3.4, h: Math.PI / 2 }, { a: -1.6, d: 5.0, h: -Math.PI / 2 }];

  // Newsagent: a rack of magazines, sweets on a shelf, a fridge of drinks.
  begin("news", "floorTile", WALLS.news);
  counterFront("news");
  for (let k = 0; k < 5; k++) {
    box("wood", "#c8c8c8", 3.7, 4.8, 0.5 + k * 0.32, 0.3, 0.02, 6.0);
    for (let d = 2.0; d < 7.7; d += 0.26) box("gloss", COL[(k * 3 + Math.round(d * 4)) % COL.length], 3.66 - k * 0.0, d, 0.52 + k * 0.32, 0.03, 0.28, 0.22);
  }
  box("wood", "#9a9a9a", 3.9, 4.8, 0, 0.2, 2.2, 6.2);
  block("news", 3.35, A, 1.6, 8.0);
  const sweets = (h, a, d, alongA, len, k) => row(0.12, h, a, d, alongA, len, (x, z, y, s) => box("cloth", COL[(k + Math.round(s * 9) + 9) % COL.length], x, z, y, alongA ? 0.1 : 0.14, 0.14, alongA ? 0.14 : 0.1));
  shelves(0.7, 5.6, 2.6, "+a", 3, 1.2, sweets, "#d8d8d8");
  shelves(1.14, 5.6, 2.6, "-a", 3, 1.2, sweets, "#d8d8d8");
  block("news", 0.4, 1.45, 4.2, 7.0);
  box("gloss", "#e8eaec", 0.6, DEPTH - 0.4, 0, 1.6, 2.0, 0.7);
  box("glass", "#ffffff", 0.6, DEPTH - 0.76, 0.1, 1.5, 1.8, 0.03);
  box("glow", "#eaf6ff", 0.6, DEPTH - 0.45, 1.85, 1.4, 0.03, 0.5);
  for (let k = 0; k < 4; k++) for (let x = -0.6; x <= 0.61; x += 0.15) cyl("gloss", COL[(k + Math.round(x * 10) + 20) % COL.length], 0.6 + x, DEPTH - 0.5, 0.2 + k * 0.42, 0.07, 0.25);
  block("news", -0.3, 1.5, DEPTH - 0.8, DEPTH);
  for (const dz of [-0.3, 0, 0.3]) box("paint", "#efefea", -2.45, 4.4 + dz, 1.05, 0.3, 0.05, 0.24);
  peopleOf.news = [{ a: 2.9, d: 5.0, h: Math.PI / 2 }, { a: 0.6, d: DEPTH - 1.4, h: 0 }];

  // Barber: three chairs facing mirrors on the wall, a bench to wait on, a striped pole by the door.
  begin("barber", "floorTile", WALLS.barber);
  counterFront("barber");
  for (const d of [2.6, 5.0, 7.4]) {
    box("gloss", "#c8ccd0", A - 0.03, d, 1.0, 0.02, 1.2, 1.0);
    box("wood", "#2b2b2e", A - 0.25, d, 0.8, 0.4, 0.05, 1.1);
    cyl("metal", "#c8ccd0", 2.6, d, 0, 0.5, 0.06);
    cyl("metal", "#c8ccd0", 2.6, d, 0.06, 0.1, 0.4);
    box("cloth", "#7a1e1e", 2.6, d, 0.46, 0.55, 0.14, 0.55);
    box("cloth", "#7a1e1e", 2.36, d, 0.6, 0.1, 0.65, 0.55);
    block("barber", 2.2, A, d - 0.45, d + 0.45);
    spotsOf.barber.push({ a: 2.0, d, r: 0.9, id: "haircut", label: "Get a haircut", pose: { a: 2.62, d, yaw: Math.PI / 2, h: 1.1 } });
  }
  box("wood", "#4a3424", -1.2, 1.1, 0, 2.0, 0.45, 0.45);
  block("barber", -2.2, -0.2, 0.85, 1.35);
  seat("barber", -1.2, 1.1, 0);
  for (let k = 0; k < 8; k++) cyl("cloth", k % 2 ? "#c0392b" : "#ffffff", -0.95, 0.25, 1.0 + k * 0.12, 0.12, 0.12);
  peopleOf.barber = [{ a: 2.0, d: 5.0, h: Math.PI / 2 }, { a: -1.2, d: 1.75, h: 0 }];

  // Wine: racks of bottles along the walls, a barrel to taste at.
  begin("wine", "floorStone", WALLS.wine);
  counterFront("wine");
  const bottles = (h, a, d, alongA, len, k) => row(0.11, h, a, d, alongA, len, (x, z, y, s) => cyl("gloss", (k + Math.round(s * 9)) % 3 ? "#1e3a24" : "#4a1020", x, z, y, 0.08, 0.3, 0.05, 8));
  shelves(3.75, 5.0, 8.4, "-a", 5, 2.3, bottles, "#5a3a24");
  shelves(0.4, DEPTH - 0.24, 4.2, "-d", 5, 2.3, bottles, "#5a3a24");
  block("wine", 3.4, A, 0.7, 9.3);
  block("wine", -1.8, 2.6, 9.4, DEPTH);
  cyl("wood", "#6e4a2c", 0.8, 5.0, 0, 0.8, 1.0, 0.8);
  for (const h of [0.15, 0.85]) cyl("metal", "#3a3a3a", 0.8, 5.0, h, 0.84, 0.05);
  cyl("gloss", "#1e3a24", 0.7, 5.0, 1.0, 0.08, 0.3, 0.05, 8);
  block("wine", 0.35, 1.25, 4.55, 5.45);
  peopleOf.wine = [{ a: 2.9, d: 6.2, h: Math.PI / 2 }, { a: 0.8, d: 4.1, h: 0 }];

  // Market: coloured heaps in baskets on low tables, rugs on the walls, lamps hanging.
  begin("market", "floorStone", WALLS.market);
  counterFront("market");
  for (const [a, d] of [[1.2, 3.2], [1.2, 6.4], [3.1, 4.8]]) {
    box("wood", "#6e4a2c", a, d, 0, 1.1, 0.6, 1.8);
    block("market", a - 0.6, a + 0.6, d - 0.95, d + 0.95);
    for (let k = 0; k < 6; k++) {
      const x = a + (k % 2 ? 0.25 : -0.25);
      const z = d - 0.6 + Math.floor(k / 2) * 0.6;
      cyl("cloth", "#b8925a", x, z, 0.6, 0.42, 0.12, 0.46);
      cyl("cloth", ["#c0392b", "#e5b13a", "#e67e22", "#7a4a2a", "#3f8f4f", "#d35400"][(k + Math.round(a + d)) % 6], x, z, 0.72, 0.38, 0.2, 0.05);
    }
  }
  for (const [d, c, c2] of [[2.5, "#8a1d1d", "#e5b13a"], [5.0, "#1d3a6a", "#c9a14a"], [7.5, "#2c5e3a", "#e6dccb"]]) {
    box("cloth", c, A - 0.03, d, 0.5, 0.02, 2.0, 1.6);
    box("cloth", c2, A - 0.045, d, 0.75, 0.01, 1.5, 1.2);
    box("cloth", c, A - 0.055, d, 0.95, 0.01, 1.1, 0.8);
  }
  for (const [a, d, c] of [[-0.6, 2.4, "#e67e22"], [0.6, 4.8, "#c0392b"], [-0.4, 7.2, "#16a085"], [2.2, 8.4, "#8e44ad"]]) {
    cyl("metal", "#3a3a3a", a, d, 2.4, 0.01, HIGH - 2.4);
    ball("glow", c, a, d, 2.25, 0.36, 1.2);
  }
  peopleOf.market = [{ a: 2.0, d: 3.2, h: Math.PI / 2 }, { a: 2.0, d: 6.4, h: Math.PI / 2 }];

  // More in all of those, and more kinds (moreShopRooms.js).
  const take = (kind, a, d, what, r = 1.5) => spotsOf[kind].push({ a, d, r, id: "take", what });
  const G = goods({ K, shelves, row, block });
  K.use("room");
  roomExtras({ K, A, D: DEPTH, HIGH });
  townExtras({ K, take, A, D: DEPTH, HIGH, shelves, plant, block }, G);

  // The big shops' room, and what's in each.
  const st = { on: false, shop: null, kind: null, a: 0, d: 1, yaw: 0, pitch: 0, pose: null, lookYaw: 0, lookPitch: 0, eyeH: EYE, basket: [], bought: [], t: 0 };
  for (const k of BUSY) st[k] = 0;
  K.use("hall", HALL.x);
  hallRoom({ K });
  const tools = { K, begin, block, seat, shelves, row, plant, chair, spotsOf, peopleOf, keeperOf, st, HALL };
  const movers = hallKinds(tools);
  hallExtras(tools, G, tools.helpers);
  Object.assign(movers, hallNewKinds(tools, G, tools.helpers));
  hallMovers({ K });
  newMovers({ K });
  townKinds({ ...tools, take, counterFront, A, D: DEPTH, HIGH }, G);

  const sets = K.merge(mats);
  const meshes = Object.values(sets).flat();
  // (What moves is moved about every frame while you're in its shop.)
  for (const [s, list] of Object.entries(sets)) if (s.includes("~")) for (const m of list) m.unfreezeWorldMatrix();

  // Lit by its own lamps (main.js keeps the sun off it).
  const fill = new HemisphericLight("shopFill", new Vector3(0, 1, 0), scene);
  fill.diffuse = new Color3(1, 0.96, 0.9);
  fill.groundColor = new Color3(0.45, 0.42, 0.4);
  fill.specular = new Color3(0.2, 0.2, 0.2);
  fill.intensity = 0.9;
  // (Low down, about head height: up by the ceiling it burnt a bright patch on it.)
  const lamp = new PointLight("shopLamp", new Vector3(IX, IY + 1.8, IZ + DEPTH / 2), scene);
  lamp.diffuse = new Color3(1, 0.92, 0.8);
  lamp.intensity = 9;
  lamp.range = 16;
  for (const L of [fill, lamp]) {
    L.includedOnlyMeshes = meshes;
    L.setEnabled(false);
  }

  // ---- The pictures for the shop you're in.
  const drawStreet = (style, night) => {
    const s = STREET[style] ?? STREET.british;
    const g = windowTex.getContext();
    const W = 512;
    const H = 256;
    g.fillStyle = night ? "#0d1424" : s.sky;
    g.fillRect(0, 0, W, H);
    if (s.fields) {
      // Out of town: hills, the road, and the cars parked outside.
      for (const [y, amp, col] of [[92, 26, night ? "#1b2a22" : "#8fb86a"], [118, 14, night ? "#15231a" : "#6fa04c"]]) {
        g.fillStyle = col;
        g.beginPath();
        g.moveTo(0, H);
        for (let x = 0; x <= W; x += 8) g.lineTo(x, y - Math.sin((x / W) * Math.PI * 2 + amp) * amp);
        g.lineTo(W, H);
        g.fill();
      }
      g.fillStyle = night ? "#1e1f22" : "#5a5d63";
      g.fillRect(0, 136, W, 26);
      g.fillRect(0, 172, W, 84);
      g.fillStyle = night ? "#8a8a8a" : "#f0f0f0";
      for (let x = 0; x < W; x += 50) g.fillRect(x, 148, 28, 2);
      ["#c0392b", "#2e6db4", "#d8dce0", "#2b2f33", "#e5b13a"].forEach((c, i) => {
        const x = 14 + i * 102;
        g.fillStyle = "#22262b";
        g.fillRect(x + 8, 222, 12, 12);
        g.fillRect(x + 50, 222, 12, 12);
        g.fillStyle = c;
        g.fillRect(x, 200, 70, 24);
        g.fillRect(x + 10, 184, 50, 18);
        g.fillStyle = night ? "#2a3040" : "#a9c4d8";
        g.fillRect(x + 14, 187, 42, 13);
        g.fillStyle = night ? "#fff2b0" : "#f4f4f0";
        g.fillRect(x + 4, 206, 10, 6);
        g.fillRect(x + 56, 206, 10, 6);
      });
      windowTex.update(true);
      return;
    }
    // The buildings across the road, with their windows (lit at night).
    let x = -20;
    let k = 0;
    while (x < W) {
      const w = 110 + ((k * 37) % 40);
      const top = 18 + ((k * 23) % 30);
      g.fillStyle = s.walls[k % s.walls.length];
      g.fillRect(x, top, w, 150 - top);
      if (night) {
        g.fillStyle = "rgba(0,0,30,0.55)";
        g.fillRect(x, top, w, 150 - top);
      }
      for (let wy = top + 14; wy < 118; wy += 30) {
        for (let wx = x + 12; wx < x + w - 20; wx += 26) {
          g.fillStyle = night ? ((wx + wy + k) % 3 ? "#f2d27a" : "#2a3040") : "#5d7186";
          g.fillRect(wx, wy, 14, 18);
        }
      }
      g.fillStyle = night ? "#3a2a20" : "#4a3a30";
      g.fillRect(x + 10, 124, w - 20, 26);
      x += w + 4;
      k++;
    }
    // The pavement, the road and its line, our own pavement close by; a lamp post.
    g.fillStyle = night ? "#4a4a50" : "#b8b4ac";
    g.fillRect(0, 150, W, 14);
    g.fillStyle = night ? "#1e1f22" : "#4b4d52";
    g.fillRect(0, 164, W, 54);
    g.fillStyle = night ? "#8a7a3a" : "#f0f0f0";
    for (let lx = 0; lx < W; lx += 60) g.fillRect(lx, 190, 32, 3);
    g.fillStyle = night ? "#55555c" : "#c9c5bd";
    g.fillRect(0, 218, W, 38);
    g.fillStyle = "#2b2b2e";
    g.fillRect(300, 60, 6, 170);
    g.fillRect(280, 58, 30, 6);
    g.fillStyle = night ? "#fff2b0" : "#e8e4d0";
    g.fillRect(282, 64, 18, 6);
    windowTex.update(true);
  };
  const drawSign = (name, kind) => {
    const g = signTex.getContext();
    g.fillStyle = kind === "books" || kind === "wine" ? "#e9dcc0" : "#1f2a36";
    g.fillRect(0, 0, 512, 128);
    g.strokeStyle = kind === "books" || kind === "wine" ? "#5a3a24" : "#d9b45a";
    g.lineWidth = 6;
    g.strokeRect(8, 8, 496, 112);
    g.fillStyle = kind === "books" || kind === "wine" ? "#3a2418" : "#f4ead2";
    g.font = "bold 52px serif";
    const w = g.measureText(name).width;
    g.fillText(name, (512 - Math.min(w, 470)) / 2, 82, 470);
    signTex.update(true);
  };
  const MENUS = {
    cafe: [["Coffee", "2.80"], ["Tea", "2.20"], ["Hot chocolate", "3.00"], ["Cake", "3.20"], ["Sandwich", "4.50"]],
    bakery: [["Loaf", "2.20"], ["Baguette", "1.40"], ["Croissant", "1.10"], ["Iced bun", "0.90"], ["Apple pie", "3.50"]],
    chips: [["Fish and chips", "7.50"], ["Sausage, chips", "4.80"], ["Fishcake", "2.20"], ["Mushy peas", "1.50"], ["Fizzy drink", "1.40"]],
    burger: [["Burger and chips", "5.90"], ["Cheeseburger", "2.50"], ["Nuggets", "4.20"], ["Milkshake", "2.80"], ["Ice cream", "1.50"]],
    KFC: [["Chicken and chips", "6.50"], ["Chicken burger", "4.90"], ["Nuggets", "4.20"], ["Corn", "1.80"], ["Ice cream", "1.50"]],
    "Domino's Pizza": [["Cheese pizza", "8.00"], ["Pepperoni pizza", "9.00"], ["Slice", "2.50"], ["Garlic bread", "3.50"], ["Fizzy drink", "1.40"]],
    Subway: [["Ham sandwich", "4.50"], ["Meatball", "5.50"], ["Tuna", "4.90"], ["Cookie", "0.90"], ["Fizzy drink", "1.40"]],
  };
  const drawMenu = (name, kind) => {
    const g = menuTex.getContext();
    g.fillStyle = "#1e2a24";
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = "#8a6440";
    g.lineWidth = 10;
    g.strokeRect(5, 5, 246, 246);
    g.fillStyle = "#f4f0e6";
    g.font = "bold 24px sans-serif";
    g.fillText("MENU", 92, 42);
    g.font = "16px sans-serif";
    const items = MENUS[name] ?? MENUS[kind] ?? MENUS.cafe;
    items.forEach(([n, p], i) => {
      g.fillText(n, 22, 82 + i * 32);
      g.fillText(p, 186, 82 + i * 32);
    });
    menuTex.update(true);
  };

  // (Drawn once now: a picture never drawn isn't "ready", and the game waits for it.)
  drawStreet("british", false);
  drawSign("", "cafe");
  drawMenu("", "cafe");

  // ---- You, walking about inside.
  const room = () => ROOMS[kinds[st.kind].room];
  const free = (a, d) => {
    const R = room();
    if (a < -R.A + BODY || a > R.A - BODY || d < 0.35 || d > R.D - BODY) return false;
    return !blocksOf[st.kind].some(([a0, a1, d0, d1]) => a > a0 - BODY && a < a1 + BODY && d > d0 - BODY && d < d1 + BODY);
  };
  const crowd = []; // the figures inside (people.js), shown in the shop you're in
  let dusk = 0;
  // "some apples, a bottle of milk and some cheese"
  const listed = (things) => (things.length > 1 ? `${things.slice(0, -1).join(", ")} and ${things[things.length - 1]}` : things[0]);
  const labelOf = (p) => {
    const n = st.basket.length;
    if (p.id === "buy") return n ? `Pay for ${n === 1 ? st.basket[0] : `${n} things`}` : `Buy ${buys(st.shop.name)}`;
    if (p.id === "take") return `${FOOD[st.kind] ? "Order" : "Pick up"} ${p.what}`;
    if (p.id === "pay") return `Pay for ${n === 1 ? st.basket[0] : `${n} things`}`;
    return p.plate && st.bought.length ? "Sit down and eat" : p.label;
  };
  const showMeal = (plate) => {
    for (const [kind, { set }] of Object.entries(FOOD)) {
      for (const m of sets[set]) {
        m.setEnabled(!!plate && kind === st.kind);
        if (plate) m.position.set(HALL.x + plate.a, plate.h, plate.d);
      }
    }
  };
  const shopsAPI = {
    meshes,
    list: shops,
    lights: [fill, lamp],
    get on() {
      return st.on;
    },
    get shop() {
      return st.shop;
    },
    // Figures for people.js to stand in the shop: [{ x, y, z, heading }] slots, filled on enter.
    slots: 6,
    // The shop whose door you're at (outside), or null.
    near(x, z) {
      let best = null;
      let bd = 1;
      for (const s of shops) {
        const d = Math.hypot(x - (s.x + s.nx * 0.9), z - (s.z + s.nz * 0.9)) / (s.reach ?? DOOR_REACH);
        if (d < bd) {
          bd = d;
          best = s;
        }
      }
      return best;
    },
    // Called by main.js with people.js's figures for the shop (keeper first).
    setCrowd(list) {
      crowd.length = 0;
      crowd.push(...list);
    },
    enter(shop) {
      const kind = shop.big ?? kindOf(shop.name);
      st.on = true;
      st.shop = shop;
      st.kind = kind;
      st.a = 0;
      st.d = 1.0;
      st.yaw = 0;
      st.pitch = 0;
      for (const k of BUSY) st[k] = 0;
      st.pose = null;
      st.eyeH = EYE;
      st.basket = [];
      st.bought = [];
      const R = room();
      for (const [s, list] of Object.entries(sets)) for (const m of list) m.setEnabled(s === kinds[kind].room || s.split("~")[0] === kind);
      showMeal(null);
      lamp.position.set(IX + R.x, IY + R.lampH, IZ + R.D / 2);
      lamp.intensity = R.lamp;
      lamp.range = R.range;
      fill.intensity = R.fill;
      mats.wall.albedoColor = lin(kinds[kind].walls);
      mats.brand.albedoColor = lin(shop.trim ?? "#2f3a46");
      drawStreet(shop.style, dusk > 0.5);
      drawSign(shop.name, kind);
      drawMenu(shop.name, kind);
      fill.setEnabled(true);
      lamp.setEnabled(true);
      // The shopkeeper behind the counter, and the customers.
      const spots = [keeperOf[kind] ?? { a: -3.25, d: 5.2 + ((shop.name.length % 3) - 1) * 0.8, h: Math.PI / 2 }, ...peopleOf[kind]];
      crowd.forEach((p, i) => {
        const s = spots[i];
        p.hidden = !s;
        if (!s) return;
        p.x = IX + R.x + s.a;
        p.z = IZ + s.d;
        p.y = IY;
        p.heading = s.h;
      });
    },
    leave() {
      st.on = false;
      st.pose = null;
      for (const list of Object.values(sets)) for (const m of list) m.setEnabled(false);
      fill.setEnabled(false);
      lamp.setEnabled(false);
      for (const p of crowd) p.hidden = true;
      const s = st.shop;
      const out = s.big ? 2.2 : 1.3;
      return { x: s.x + s.nx * out, z: s.z + s.nz * out, heading: Math.atan2(s.nx, s.nz) };
    },
    setDusk(d) {
      dusk = d;
    },
    update(dt, stickX, stickY) {
      st.t += dt;
      for (const k of BUSY) st[k] = Math.max(0, st[k] - dt);
      for (const o of movers[st.kind] ?? []) for (const m of sets[o.set]) o.update(m, st.t, dt);
      if (st.pose) {
        st.lookYaw = Math.max(-1.5, Math.min(1.5, st.lookYaw + stickX * 1.6 * dt));
        st.lookPitch = Math.max(-0.7, Math.min(0.9, st.lookPitch - stickY * 1.1 * dt));
      } else {
        st.yaw += stickX * 1.9 * dt;
        const step = -stickY * 2.2 * dt;
        const da = Math.sin(st.yaw) * step;
        const dd = Math.cos(st.yaw) * step;
        for (const [ma, md] of [[da, dd], [da, 0], [0, dd]]) {
          if ((!ma && !md) || !free(st.a + ma, st.d + md)) continue;
          st.a += ma;
          st.d += md;
          break;
        }
      }
      // (By the pens and the train set, you look down into them.)
      const down = spotsOf[st.kind].some((p) => p.down && Math.hypot(p.a - st.a, p.d - st.d) < p.r && Math.cos(st.yaw - Math.atan2(p.down[0] - st.a, p.down[1] - st.d)) > 0.6);
      st.pitch += ((down ? -0.42 : 0) - st.pitch) * Math.min(1, dt * 4);
      const want = st.pose ? st.pose.h : EYE;
      st.eyeH += (want - st.eyeH) * Math.min(1, dt * 8);
    },
    actions() {
      if (st.pose) return [{ id: "shop:stand", label: "Stand up" }];
      const out = [];
      if (st.d < (st.shop.big ? 2 : 1.7) && Math.abs(st.a) < (st.shop.big ? 1.9 : 1.2)) out.push({ id: "shop:out", label: "Go outside" });
      spotsOf[st.kind]
        .map((p, i) => ({ p, i, dist: Math.hypot(p.a - st.a, p.d - st.d) }))
        .filter((o) => o.dist < o.p.r && (o.p.id !== "pay" || st.basket.length))
        .sort((x, y) => x.dist - y.dist)
        .slice(0, 2)
        .forEach(({ p, i }) => out.push({ id: `shop:spot:${i}`, label: labelOf(p) }));
      return out;
    },
    // Returns what main.js must do: "outside", or { toast }.
    act(id) {
      if (id === "shop:out") return "outside";
      if (id === "shop:stand") {
        showMeal(null);
        st.pose = null;
        return null;
      }
      const p = spotsOf[st.kind][Number(id.split(":")[2])];
      if (!p) return null;
      if (p.id === "buy") {
        if (!st.basket.length) return { toast: `You bought ${buys(st.shop.name)}. Thank you!`, sound: "ding" };
        return { toast: `You bought ${listed(st.basket.splice(0))}. Thank you!`, sound: "ding" };
      }
      const food = FOOD[st.kind];
      if (p.id === "take") {
        const where = food ? "Pay at the till" : st.shop.big ? "Pay at the till by the door" : "Pay at the counter";
        // (One of each is plenty.)
        if (st.basket.includes(p.what)) return { toast: `You've already got ${p.what}. ${where}` };
        st.basket.push(p.what);
        return { toast: food ? `You ordered ${p.what}. ${where}` : `You picked up ${p.what}. ${where}` };
      }
      if (p.id === "pay") {
        const got = st.basket.splice(0);
        st.bought.push(...got);
        return { toast: `You bought ${got.length > 3 ? `${got.length} things` : listed(got)}. ${food ? "Now find a table!" : "Thank you!"}`, sound: "ding" };
      }
      if (p.id === "look") {
        for (const k of BUSY) if (p[k]) st[k] = p[k];
        return { toast: p.toast, sound: p.toot ? "toot" : p.wag ? "woof" : null };
      }
      st.pose = p.pose;
      st.lookYaw = 0;
      st.lookPitch = -0.1;
      if (p.plate && st.bought.length) {
        const fish = !!food && (st.bought.includes(food.of) || st.kind === "burger");
        showMeal(fish ? p.plate : null);
        if (fish) st.lookPitch = -0.45;
        return { toast: fish ? "Yum! Hot and crispy" : "Yum! That's tasty" };
      }
      if (p.toast) return { toast: p.toast };
      if (p.id === "haircut") return { toast: "Snip, snip... looking sharp!" };
      return null;
    },
    view() {
      const yaw = st.pose ? st.pose.yaw + st.lookYaw : st.yaw;
      const pitch = st.pose ? st.lookPitch : st.pitch;
      const a = st.pose ? st.pose.a : st.a;
      const d = st.pose ? st.pose.d : st.d;
      const c = Math.cos(pitch);
      const eye = [IX + room().x + a, IY + st.eyeH, IZ + d];
      return { eye, ahead: [eye[0] + Math.sin(yaw) * c, eye[1] + Math.sin(pitch), eye[2] + Math.cos(yaw) * c] };
    },
    // (For tests.)
    _state: st,
    _spots: (kind) => spotsOf[kind],
    _free: free,
    _kindOf: kindOf,
  };
  return shopsAPI;
}
