// ---------- Inside the big shops ---------------------------------------------
// The supermarket, the toy shop, the pet shop and the fish and chip shop
// (bigShops.js), set out in a room of their own: twice as wide as the town
// shops' (shops.js, which builds them, with the same tools, and walks you
// about in them). You put things in your basket round the shop and pay at
// the till; there are animals to stroke, a train set going round, a big
// teddy to hug, and tables to eat your chips at.
//
// The frame, as in shops.js: a across, d in from the front wall, h up.

export const HALL = { A: 8, D: 14, high: 4.2, x: 40 };

const FRUIT = ["#d8342b", "#6bb04a", "#f2b01e", "#e8742a", "#8a3fa0", "#f5dc4a"];
const PACK = ["#c0392b", "#2e6db4", "#e5b13a", "#3f8f4f", "#8e44ad", "#e67e22", "#ecf0f1", "#16a085", "#f48fb1"];

// The room itself: bright, with a wide glass front and big lamps.
export function hallRoom({ K }) {
  const { box, plane } = K;
  const { A, D, high } = HALL;
  const T = 0.2;
  for (const s of [-1, 1]) box("wall", "#ffffff", s * (A + T / 2), D / 2, 0, T, high, D);
  box("wall", "#ffffff", 0, D + T / 2, 0, A * 2 + 2 * T, high, T);
  box("paint", "#f4f2ee", 0, D / 2, high, A * 2 + 2 * T, 0.1, D + 2 * T);
  box("paint", "#2b3036", 0, -T / 2, 0, A * 2 + 2 * T, 0.35, T);
  box("paint", "#f1efe9", 0, -T / 2, 3.0, A * 2 + 2 * T, high - 3.0, T);
  for (const s of [-1, 1]) {
    plane("window", s * 4.7, 0.01, 1.68, 6.2, 2.65, "+d");
    for (const a of [1.45, 3.2, 4.75, 6.3, 7.9]) box("paint", "#2b3036", s * a, 0, 0.3, 0.1, 2.75, 0.16);
  }
  // The doors.
  plane("window", 0, 0.01, 1.4, 2.8, 2.6, "+d");
  box("paint", "#2b3036", 0, 0.02, 0, 0.1, 2.9, 0.1);
  box("paint", "#2b3036", 0, 0.02, 2.7, 2.9, 0.35, 0.14);
  for (const a of [-0.25, 0.25]) box("metal", "#d0d4d8", a, 0.12, 0.9, 0.05, 0.6, 0.05);
  box("cloth", "#4a4f55", 0, 0.9, 0, 2.6, 0.02, 1.4);
  for (const s of [-1, 1]) box("paint", "#5a5f66", s * (A - 0.01), D / 2, 0, 0.02, 0.14, D);
  box("paint", "#5a5f66", 0, D - 0.01, 0, A * 2, 0.14, 0.02);
  for (const d of [2.4, 5.4, 8.4, 11.4]) for (const a of [-5.2, 0, 5.2]) box("glow", "#fff8ea", a, d, high - 0.03, 2.2, 0.03, 0.3);
}

// The first four shops (the rest are in moreShopRooms.js). `T`: shops.js's tools. Gives back what moves in them:
// { kind: [{ set, update(mesh, t) }] }.
export function hallKinds(T) {
  const { K, begin, block, seat, shelves, row, plant, chair, spotsOf, peopleOf, keeperOf } = T;
  const { box, cyl, ball, plane } = K;
  const { A, D, x: X } = HALL;
  const movers = {};
  const take = (kind, a, d, what, r = 1.5) => spotsOf[kind].push({ a, d, r, id: "take", what });
  const look = (kind, a, d, label, toast, r = 1.5, extra = {}) => spotsOf[kind].push({ a, d, r, id: "look", label, toast, ...extra });
  // A till by the door: the desk along d, its belt, its screen; pay on the side nearer the middle.
  // ("brand": in the colour of the shop you're in, shops.js.)
  const till = (kind, a, d) => {
    box("brand", "#ffffff", a, d, 0, 0.8, 0.9, 2.4);
    box("gloss", "#1f2226", a, d - 0.35, 0.9, 0.5, 0.04, 1.5);
    box("gloss", "#e9e6df", a, d + 0.8, 0.9, 0.8, 0.05, 0.8);
    box("gloss", "#1d1f22", a - 0.1, d + 0.75, 0.95, 0.35, 0.12, 0.4);
    box("gloss", "#1d1f22", a - 0.15, d + 0.75, 1.07, 0.06, 0.34, 0.42);
    block(kind, a - 0.4, a + 0.4, d - 1.2, d + 1.2);
    spotsOf[kind].push({ a: a + 0.85, d: d + 0.3, r: 1.7, id: "pay" });
    keeperOf[kind] = { a: a - 0.75, d: d + 0.7, h: Math.PI / 2 };
    plane("sign", -A + 0.02, d, 2.9, 3.6, 0.9, "+a");
  };
  // A band of the shop's colour round the walls.
  const band = () => {
    for (const s of [-1, 1]) box("brand", "#ffffff", s * (A - 0.01), D / 2, s < 0 ? 3.45 : 3.1, 0.02, 0.32, D);
    box("brand", "#ffffff", 0, D - 0.01, 3.1, A * 2, 0.32, 0.02);
  };
  // A poster on the right-hand wall or the back: a picture made of a few balls and boxes.
  const poster = (d, h, back, parts) => {
    box("paint", "#ffffff", A - 0.02, d, h - 0.7, 0.03, 1.4, 1.1);
    box("paint", back, A - 0.04, d, h - 0.64, 0.03, 1.28, 0.98);
    for (const [c, z, y, size, sq = 1] of parts) {
      const m = ball("cloth", c, A - 0.05, d + z, h + y, size, sq);
      m.scaling.x = 0.1;
    }
  };
  const packets = (h, a, d, alongA, len, k) => row(0.21, h, a, d, alongA, len, (x, z, y, s) => box("gloss", PACK[(k * 4 + Math.round(s * 3) + 30) % PACK.length], x, z, y, alongA ? 0.17 : 0.24, 0.28 + (k % 2) * 0.05, alongA ? 0.24 : 0.17));
  const tins = (h, a, d, alongA, len, k) => row(0.16, h, a, d, alongA, len, (x, z, y, s) => cyl("gloss", PACK[(k * 2 + Math.round(s * 4) + 30) % PACK.length], x, z, y, 0.12, 0.17, 0.12, 8));
  // Two runs of shelves back to back, along d.
  const aisle = (kind, a, d, len, items1, items2, col = "#e6e8ea") => {
    shelves(a + 0.22, d, len, "+a", 4, 1.75, items1, col);
    shelves(a - 0.22, d, len, "-a", 4, 1.75, items2, col);
    block(kind, a - 0.45, a + 0.45, d - len / 2, d + len / 2);
  };

  // ---- The supermarket.
  begin("supermarket", "floorPale", "#eef3ea", "hall");
  till("supermarket", -5.6, 3.2);
  band();
  poster(3.6, 2.15, "#bfe3f5", [["#d8342b", 0, -0.1, 0.62], ["#4c9440", 0.1, 0.28, 0.24, 0.5], ["#6b4a32", 0, 0.24, 0.07, 3]]);
  poster(6.8, 2.15, "#ffe9b8", [["#f08a24", -0.18, -0.15, 0.44], ["#f08a24", 0.2, -0.2, 0.44], ["#f5a43c", 0, 0.14, 0.44]]);
  poster(11.6, 2.35, "#f7d3e0", [["#d9a55a", 0, -0.32, 0.3, 1.8], ["#f48fb1", 0, 0.06, 0.46], ["#fff3d0", 0, 0.32, 0.4]]);
  box("brand", "#ffffff", -3.2, 3.2, 0, 0.8, 0.9, 2.4);
  box("gloss", "#1f2226", -3.2, 2.9, 0.9, 0.5, 0.04, 1.5);
  block("supermarket", -3.6, -2.8, 2.0, 4.4);
  // Fruit and vegetables down the right, in sloping crates.
  for (const [i, d] of [2.6, 4.4, 6.2, 8.0].entries()) {
    box("wood", "#8a6440", 6.9, d, 0, 1.5, 0.7, 1.6);
    for (let k = 0; k < 2; k++) {
      const a = 6.5 + k * 0.75;
      box("wood", "#b08654", a, d, 0.7 + k * 0.15, 0.7, 0.12, 1.5);
      const c = FRUIT[(i * 2 + k) % FRUIT.length];
      for (let x = 0; x < 3; x++) for (let z = 0; z < 7; z++) ball("cloth", c, a - 0.22 + x * 0.22, d - 0.62 + z * 0.205, 0.9 + k * 0.15 + ((x + z) % 2) * 0.03, 0.2);
    }
  }
  block("supermarket", 6.1, A, 1.7, 8.9);
  take("supermarket", 5.7, 3.5, "some apples");
  take("supermarket", 5.7, 7.0, "some oranges");
  aisle("supermarket", -3.4, 8.4, 4.6, packets, tins);
  aisle("supermarket", -0.4, 8.4, 4.6, tins, packets);
  aisle("supermarket", 2.6, 8.4, 4.6, packets, packets);
  take("supermarket", -1.9, 8.4, "a box of cereal", 1.6);
  take("supermarket", 1.1, 8.4, "some biscuits", 1.6);
  take("supermarket", -4.6, 8.4, "a tin of soup", 1.4);
  // The cold wall at the back: milk, juice and cheese.
  box("gloss", "#f4f6f8", -1.5, D - 0.4, 0, 10, 2.3, 0.8);
  for (let n = 0; n < 5; n++) {
    const a = -5.5 + n * 2;
    box("glow", "#dff1ff", a, D - 0.81, 0.35, 1.85, 1.75, 0.02);
    for (let k = 0; k < 4; k++) {
      box("metal", "#b9c0c6", a, D - 0.9, 0.42 + k * 0.42, 1.8, 0.02, 0.2);
      for (let x = -0.75; x <= 0.76; x += 0.25) {
        if (n < 2) cyl("gloss", k % 2 ? "#ffffff" : "#f3f7ff", a + x, D - 0.9, 0.44 + k * 0.42, 0.16, 0.26, 0.1, 8);
        else box("gloss", PACK[(n * 3 + k + Math.round(x * 4) + 9) % PACK.length], a + x, D - 0.9, 0.44 + k * 0.42, 0.18, n === 4 ? 0.12 : 0.26, 0.14);
      }
    }
    box("metal", "#7b848c", a + 0.95, D - 1.02, 0.3, 0.06, 1.9, 0.05);
  }
  block("supermarket", -6.6, 3.6, D - 1.1, D);
  take("supermarket", -4.5, D - 1.7, "a bottle of milk");
  take("supermarket", 0, D - 1.7, "some cheese");
  // The freezer: ice cream.
  box("gloss", "#ffffff", 6.2, 11.6, 0, 1.5, 0.8, 2.8);
  box("glow", "#e9f7ff", 6.2, 11.6, 0.8, 1.3, 0.02, 2.6);
  for (let x = 0; x < 4; x++) for (let z = 0; z < 8; z++) box("gloss", ["#f48fb1", "#7b4a2d", "#fff3d0", "#8fd3c8"][(x + z) % 4], 5.75 + x * 0.3, 10.5 + z * 0.31, 0.82, 0.22, 0.1, 0.24);
  block("supermarket", 5.45, 6.95, 10.2, 13);
  take("supermarket", 4.8, 11.6, "some ice cream");
  // Signs over the aisles: one, two and three stripes.
  for (const [k, a] of [-3.4, -0.4, 2.6].entries()) {
    box("brand", "#ffffff", a, 6.0, 2.7, 1.3, 0.5, 0.06);
    for (const s of [-0.5, 0.5]) box("metal", "#9aa3a8", a + s, 6.0, 3.2, 0.02, 1.0, 0.02);
    for (let n = 0; n <= k; n++) box("glow", "#ffffff", a - k * 0.1 + n * 0.2, 5.96, 2.8, 0.08, 0.3, 0.01);
  }
  peopleOf.supermarket = [{ a: 5.4, d: 5.2, h: Math.PI / 2 }, { a: -1.9, d: 7.0, h: -Math.PI / 2 }, { a: 1.2, d: 9.8, h: Math.PI / 2 }, { a: -2.6, d: D - 1.7, h: 0 }, { a: -4.4, d: 5.2, h: Math.PI }];

  // ---- The toy shop.
  begin("toys", "floorPlay", "#fbe9a6", "hall");
  till("toys", -5.6, 3.2);
  band();
  // A teddy sitting at (a, d), its seat `h` up, `s` big, facing `turn`.
  const bear = (a, d, h, s, f, turn) => {
    const [ta, td] = turn;
    const l = "#ead0a6";
    const at = (fwd, side) => [a + ta * fwd * s - td * side * s, d + td * fwd * s + ta * side * s];
    ball("cloth", f, a, d, h + 0.5 * s, 0.9 * s, 1.1);
    ball("cloth", l, ...at(0.22, 0), h + 0.48 * s, 0.6 * s, 1.1);
    ball("cloth", f, a, d, h + 1.2 * s, 0.74 * s);
    ball("cloth", l, ...at(0.3, 0), h + 1.1 * s, 0.32 * s, 0.8);
    ball("gloss", "#22160e", ...at(0.46, 0), h + 1.16 * s, 0.1 * s);
    for (const k of [-1, 1]) {
      ball("cloth", f, ...at(0, k * 0.28), h + 1.52 * s, 0.28 * s);
      ball("gloss", "#22160e", ...at(0.34, k * 0.14), h + 1.3 * s, 0.08 * s);
      ball("cloth", f, ...at(0.12, k * 0.48), h + 0.7 * s, 0.34 * s, 1.4);
      ball("cloth", f, ...at(0.5, k * 0.32), h + 0.16 * s, 0.36 * s);
    }
  };
  const FUR = ["#a9713d", "#e9e4da", "#6e4a30", "#d98fb0"];
  // Soft toys down the right wall; boxed toys down the left; balls in a bin.
  shelves(7.7, 5.2, 7.6, "-a", 4, 2.5, (h, a, d, alongA, len, k) => row(0.62, h, a, d, alongA, len, (x, z, y, s) => bear(x - 0.05, z, y, 0.3, FUR[(k + Math.round(s * 2) + 20) % 4], [-1, 0])), "#ffffff", 0.5);
  block("toys", 7.4, A, 1.3, 9.1);
  take("toys", 6.7, 4.0, "a teddy bear");
  const toyBoxes = (h, a, d, alongA, len, k) =>
    row(0.46, h, a, d, alongA, len, (x, z, y, s) => {
      box("gloss", PACK[(k * 5 + Math.round(s * 5) + 45) % PACK.length], x, z, y, alongA ? 0.4 : 0.3, 0.42, alongA ? 0.3 : 0.4);
      box("gloss", "#ffffff", x + (alongA ? 0 : 0.155), z + (alongA ? -0.155 : 0), y + 0.1, alongA ? 0.26 : 0.01, 0.2, alongA ? 0.01 : 0.26);
    });
  shelves(-7.7, 9.6, 6.4, "+a", 4, 2.5, toyBoxes, "#ffffff", 0.45);
  block("toys", -A, -7.4, 6.3, 12.9);
  take("toys", -6.7, 8.0, "a racing car set");
  take("toys", -6.7, 11.2, "a box of building bricks");
  shelves(2.2, D - 0.28, 8, "-d", 4, 2.5, toyBoxes, "#ffffff", 0.45);
  block("toys", -1.9, 6.3, D - 0.6, D);
  take("toys", 2.2, D - 1.3, "a board game", 1.7);
  cyl("metal", "#2e6db4", 4.4, 3.4, 0, 1.5, 0.8, 1.6, 20);
  for (let k = 0; k < 16; k++) {
    const r = k < 10 ? 0.52 : 0.2;
    ball("gloss", PACK[k % PACK.length], 4.4 + Math.cos(k * 2.4) * r, 3.4 + Math.sin(k * 2.4) * r, k < 10 ? 0.88 : 1.06, 0.34);
  }
  block("toys", 3.6, 5.2, 2.6, 4.2);
  take("toys", 3.2, 3.4, "a bouncy ball", 1.3);
  // Robots on a stand.
  box("wood", "#3f9a4f", -2.6, 11.6, 0, 1.6, 0.7, 0.9);
  for (const [k, c] of ["#c8ced3", "#2e6db4", "#e8742a"].entries()) {
    const a = -3.1 + k * 0.5;
    for (const s of [-0.07, 0.07]) box("metal", "#5a6066", a + s, 11.6, 0.7, 0.08, 0.16, 0.1);
    box("metal", c, a, 11.6, 0.86, 0.28, 0.28, 0.2);
    box("metal", c, a, 11.6, 1.16, 0.2, 0.17, 0.17);
    for (const s of [-0.05, 0.05]) ball("glow", "#ffe45c", a + s, 11.51, 1.26, 0.05);
    for (const s of [-0.19, 0.19]) box("metal", "#5a6066", a + s, 11.6, 0.9, 0.07, 0.22, 0.08);
    cyl("metal", "#5a6066", a, 11.6, 1.33, 0.02, 0.12);
  }
  block("toys", -3.4, -1.8, 11.1, 12.1);
  take("toys", -2.6, 10.5, "a robot", 1.3);
  // The big teddy, for hugging.
  bear(6.3, 12.0, 0, 1.7, "#a9713d", [-0.7, -0.7]);
  block("toys", 5.4, A, 11.1, D);
  look("toys", 5.0, 10.7, "Hug the big teddy", "So soft! What a lovely hug", 1.6);
  // The train set: hills, a little village, and the track round them.
  box("wood", "#7a5236", 0.6, 7.4, 0, 4.0, 0.62, 2.6);
  box("cloth", "#5aa548", 0.6, 7.4, 0.62, 3.9, 0.04, 2.5);
  const TR = { a: 0.6, d: 7.4, ra: 1.5, rd: 0.85 };
  for (let k = 0; k < 64; k++) {
    const t = (k / 64) * Math.PI * 2;
    const m = box("wood", "#6b4a32", TR.a + Math.cos(t) * TR.ra, TR.d + Math.sin(t) * TR.rd, 0.661, 0.17, 0.012, 0.035);
    m.rotation.y = -Math.atan2(Math.sin(t) / TR.rd, Math.cos(t) / TR.ra);
  }
  ball("cloth", "#4c9440", 0.6, 7.45, 0.64, 1.3, 0.75);
  ball("cloth", "#62ad50", 0.1, 7.2, 0.64, 0.8, 0.6);
  for (const [a, d, c] of [[1.15, 7.0, "#d8342b"], [0.95, 7.85, "#2e6db4"], [0.2, 7.85, "#f2b01e"]]) {
    box("paint", "#fff6e2", a, d, 0.66, 0.22, 0.16, 0.18);
    const r = cyl("paint", c, a, d, 0.82, 0.3, 0.14, 0, 4);
    r.rotation.y = Math.PI / 4;
  }
  block("toys", -1.4, 2.6, 6.1, 8.7);
  let along = 0;
  movers.toys = [
    {
      set: "toys~train",
      update(m, t, dt) {
        along += dt * (T.st.toot > 0 ? 2 : 0.9);
        m.position.set(X + TR.a + Math.cos(along) * TR.ra, 0, TR.d + Math.sin(along) * TR.rd);
        m.rotation.y = Math.atan2(-Math.sin(along) * TR.ra, Math.cos(along) * TR.rd);
      },
    },
  ];
  look("toys", 0.6, 5.5, "Toot the train", "Toot toot! Off it goes", 1.6, { toot: 6, down: [0.6, 7.4] });
  look("toys", 0.6, 9.3, "Toot the train", "Toot toot! Off it goes", 1.4, { toot: 6, down: [0.6, 7.4] });
  // Bunting across the ceiling.
  for (const d of [4, 9]) {
    for (let k = 0; k < 20; k++) {
      const m = cyl("cloth", PACK[(k * 2 + d) % PACK.length], -7.6 + k * 0.8, d, 3.2 - Math.sin(((k % 5) / 4) * Math.PI) * 0.22, 0, 0.34, 0.36, 3);
      m.scaling.z = 0.1;
    }
  }
  peopleOf.toys = [{ a: 6.6, d: 6.6, h: Math.PI / 2 }, { a: 1.4, d: 9.5, h: Math.PI }, { a: -6.6, d: 9.6, h: -Math.PI / 2 }, { a: 3.6, d: 12.5, h: 0 }, { a: 3.0, d: 4.6, h: 2.2 }];

  // ---- The pet shop.
  begin("pets", "floorPale", "#e3f0ec", "hall");
  till("pets", -5.6, 3.2);
  band();
  poster(10.4, 2.15, "#ffe2a8", [["#1f7fa6", 0, -0.14, 0.5, 0.85], ["#1f7fa6", -0.3, 0.14, 0.2], ["#1f7fa6", -0.11, 0.3, 0.2], ["#1f7fa6", 0.11, 0.3, 0.2], ["#1f7fa6", 0.3, 0.14, 0.2]]);
  poster(12.6, 2.15, "#cfe9d2", [["#f2efe8", 0, -0.2, 0.5], ["#f2efe8", 0, 0.16, 0.36], ["#f2efe8", -0.08, 0.42, 0.11, 3.2], ["#f2efe8", 0.1, 0.42, 0.11, 3.2], ["#e89aa8", 0, 0.12, 0.07]]);
  // Two pens with straw in them: rabbits, then puppies.
  const pen = (a, d, w, l, col) => {
    box("cloth", "#e2c377", a, d, 0, w, 0.05, l);
    for (const s of [-1, 1]) {
      box("wood", col, a + (s * w) / 2, d, 0, 0.07, 0.38, l);
      box("wood", col, a, d + (s * l) / 2, 0, w, 0.38, 0.07);
    }
    for (let k = 0; k < 14; k++) box("cloth", "#f0d890", a + Math.sin(k * 5.1) * w * 0.42, d + Math.cos(k * 3.7) * l * 0.42, 0.05, 0.22, 0.02, 0.05);
    block("pets", a - w / 2, a + w / 2, d - l / 2, d + l / 2);
  };
  pen(2.0, 5.4, 3.0, 2.2, "#f4f1e8");
  pen(2.0, 9.6, 3.4, 2.4, "#f4f1e8");
  // (Little water bowls, a hutch, and a dog bed.)
  cyl("gloss", "#2e6db4", 3.1, 6.1, 0.05, 0.26, 0.09, 0.32);
  box("wood", "#b08654", 0.9, 6.0, 0.05, 0.7, 0.42, 0.7);
  box("paint", "#2a1c12", 1.26, 6.0, 0.05, 0.01, 0.26, 0.3);
  cyl("gloss", "#d8342b", 3.3, 8.8, 0.05, 0.3, 0.1, 0.38);
  cyl("cloth", "#8a3a3a", 0.9, 10.2, 0.05, 1.1, 0.14, 1.2, 18);
  look("pets", 2.0, 3.8, "Stroke the rabbits", "So fluffy! The rabbits like that", 1.7, { hop: 4, down: [2.0, 5.4] });
  look("pets", 3.9, 5.4, "Stroke the rabbits", "So fluffy! The rabbits like that", 1.2, { hop: 4, down: [2.0, 5.4] });
  look("pets", 2.0, 7.6, "Say hello to the puppies", "Woof woof! The puppies are happy to see you", 1.5, { wag: 5, down: [2.0, 9.6] });
  look("pets", 4.2, 9.6, "Say hello to the puppies", "Woof woof! The puppies are happy to see you", 1.2, { wag: 5, down: [2.0, 9.6] });
  // Fish tanks along the right wall.
  for (const [i, d] of [3.2, 5.4, 7.6].entries()) {
    box("wood", "#3a4a52", 7.5, d, 0, 0.9, 0.85, 2.0);
    box("glow", ["#3fa8d8", "#2f86c8", "#46b8c8"][i], 7.88, d, 0.87, 0.02, 0.88, 1.86);
    box("cloth", "#d9c48a", 7.5, d, 0.86, 0.8, 0.07, 1.86);
    for (let k = 0; k < 5; k++) cyl("cloth", k % 2 ? "#2f8a44" : "#57a83e", 7.65, d - 0.75 + k * 0.36, 0.92, 0.07, 0.35 + (k % 3) * 0.14, 0.02, 6);
    ball("cloth", "#8a8f94", 7.5, d + 0.5 - i * 0.4, 0.95, 0.26, 0.8);
    box("glass", "#ffffff", 7.5, d, 0.87, 0.86, 0.9, 1.9);
    box("gloss", "#22303a", 7.5, d, 1.77, 0.9, 0.06, 1.96);
  }
  block("pets", 7.0, A, 2.1, 8.7);
  look("pets", 6.3, 4.4, "Feed the fish", "Splish! The fish come up for their food", 1.5, { feed: 5 });
  look("pets", 6.3, 7.4, "Feed the fish", "Splish! The fish come up for their food", 1.3, { feed: 5 });
  // A parrot on its perch.
  cyl("metal", "#8a9298", 5.9, 11.8, 0, 0.6, 0.05);
  cyl("metal", "#8a9298", 5.9, 11.8, 0.05, 0.05, 1.35);
  box("wood", "#8a6440", 5.9, 11.8, 1.4, 0.8, 0.05, 0.05);
  block("pets", 5.6, 6.2, 11.5, 12.1);
  look("pets", 5.2, 11.0, "Talk to the parrot", "Squawk! Hello! Who's a pretty parrot?", 1.5, { bob: 4 });
  // Food, beds and toys to buy.
  const petFood = (h, a, d, alongA, len, k) =>
    row(k < 2 ? 0.42 : 0.2, h, a, d, alongA, len, (x, z, y, s) => {
      const c = PACK[(k * 3 + Math.round(s * 4) + 30) % PACK.length];
      if (k < 2) box("cloth", c, x, z, y, 0.28, 0.46, 0.34);
      else cyl("gloss", c, x, z, y, 0.15, 0.2, 0.15, 8);
    });
  shelves(-7.7, 9.6, 6.4, "+a", 4, 2.3, petFood, "#c9b48a", 0.45);
  block("pets", -A, -7.4, 6.3, 12.9);
  take("pets", -6.7, 8.0, "some dog food");
  take("pets", -6.7, 11.2, "some cat treats");
  shelves(-1.5, D - 0.28, 7, "-d", 4, 2.3, petFood, "#c9b48a", 0.45);
  block("pets", -5.1, 2.1, D - 0.6, D);
  take("pets", -1.5, D - 1.3, "a squeaky toy", 1.7);
  for (const [a, c] of [[-3.4, "#2e6db4"], [-2.0, "#b65ad0"]]) {
    cyl("cloth", c, a, 8.2, 0, 1.15, 0.16, 1.2, 18);
    cyl("cloth", "#f4ead2", a, 8.2, 0.14, 0.85, 0.06, 0.85, 18);
  }
  block("pets", -4.0, -1.4, 7.6, 8.8);
  take("pets", -2.7, 7.0, "a cosy pet bed", 1.4);
  peopleOf.pets = [{ a: 1.0, d: 3.5, h: 0.4 }, { a: 6.2, d: 6.0, h: Math.PI / 2 }, { a: -6.5, d: 9.6, h: -Math.PI / 2 }, { a: 0.6, d: 7.5, h: 0.3 }];
  // Pottering round a pen (or racing round it, when you've said hello).
  const inPen = (a, d, w, l, k, speed, hopH, busyKey) => {
    let p = k * 2.1;
    return (m, t, dt) => {
      const busy = T.st[busyKey] > 0;
      p += dt * speed * (busy ? 2 : 1);
      const va = Math.cos(p) * w * 0.34;
      const vd = Math.cos(p * 1.37 + k) * l * 0.41;
      m.position.set(X + a + Math.sin(p) * w * 0.34, Math.abs(Math.sin(t * (busy ? 9 : 5) + k)) * hopH * Math.min(1, Math.hypot(va, vd) * 2), d + Math.sin(p * 1.37 + k) * l * 0.3);
      m.rotation.y = Math.atan2(va, vd);
    };
  };
  movers.pets = [
    ...[0, 1, 2].map((k) => ({ set: `pets~rabbit${k}`, update: inPen(2.3, 5.2, 2.2, 1.6, k, 0.42, 0.14, "hop") })),
    ...[0, 1, 2].map((k) => ({ set: `pets~puppy${k}`, update: inPen(2.2, 9.4, 2.6, 1.8, k, 0.6, 0.05, "wag") })),
    ...[0, 1, 2, 3, 4, 5].map((k) => {
      let p = k * 1.7;
      let up = 0;
      return {
        set: `pets~fish${k}`,
        update(m, t, dt) {
          const fed = T.st.feed > 0;
          p += dt * (fed ? 1.5 : 0.7);
          up += ((fed ? 0.28 : 0) - up) * Math.min(1, dt * 2);
          m.position.set(X + 7.35 + (k > 2 ? 0.2 : 0), 1.15 + (k % 2) * 0.2 + Math.sin(p * 2.3) * 0.06 + up, [3.2, 5.4, 7.6][k % 3] + Math.sin(p) * 0.7);
          m.rotation.y = Math.cos(p) > 0 ? 0 : Math.PI;
        },
      };
    }),
    {
      set: "pets~parrot",
      update(m, t) {
        m.position.set(X + 5.9, 1.45 + (T.st.bob > 0 ? Math.abs(Math.sin(t * 8)) * 0.07 : 0), 11.8);
        m.rotation.y = Math.PI + 0.5 + Math.sin(t * 0.8) * 0.25;
      },
    },
  ];

  // ---- The fish and chip shop: the counter with the fryers, tables to eat at.
  begin("chips", "floorTile", "#dfeaf3", "hall");
  box("gloss", "#1c4a8a", -4.6, 7.2, 0, 1.0, 1.0, 9.4);
  box("gloss", "#f4f4f0", -4.6, 7.2, 1.0, 1.1, 0.06, 9.5);
  block("chips", -A, -4.05, 2.4, 12);
  box("metal", "#c9ced2", -7.4, 7.2, 0, 1.0, 1.0, 8.4);
  for (const d of [4.4, 6.2, 8.0, 9.8]) {
    box("gloss", "#e8b04a", -7.4, d, 1.0, 0.7, 0.02, 1.2);
    for (let k = 0; k < 10; k++) {
      const m = box("cloth", k % 2 ? "#f2c45a" : "#e8ac3a", -7.4 + Math.sin(k * 7) * 0.26, d + Math.cos(k * 4) * 0.46, 1.02, 0.05, 0.05, 0.26);
      m.rotation.y = k;
    }
    box("metal", "#dfe3e6", -7.4, d, 1.98, 0.9, 0.26, 1.3);
  }
  // The hot cabinet on the counter: fish keeping warm; vinegar and sauce; the till; drinks.
  box("glass", "#ffffff", -4.6, 5.0, 1.06, 0.7, 0.55, 2.4);
  box("glow", "#ffd890", -4.6, 5.0, 1.58, 0.6, 0.03, 2.3);
  for (let k = 0; k < 5; k++) ball("cloth", "#d9922e", -4.6, 4.1 + k * 0.45, 1.16, 0.42, 0.35);
  for (const [k, c] of ["#7a1d1d", "#f2e2b0", "#5a3a1c"].entries()) cyl("gloss", c, -4.4, 7.4 + k * 0.16, 1.06, 0.07, 0.24, 0.04, 8);
  box("gloss", "#1d1f22", -4.6, 8.4, 1.06, 0.45, 0.14, 0.45);
  box("gloss", "#1d1f22", -4.65, 8.4, 1.2, 0.08, 0.3, 0.42);
  box("gloss", "#d8342b", -4.6, 10.6, 1.06, 0.6, 0.75, 0.7);
  for (const d of [4.6, 9.8]) plane("menu", -A + 0.02, d, 3.3, 2.0, 1.36, "+a");
  plane("sign", -A + 0.02, 7.2, 3.35, 2.8, 0.7, "+a");
  take("chips", -3.4, 4.4, "fish and chips", 1.3);
  take("chips", -3.4, 6.4, "some mushy peas", 1.1);
  spotsOf.chips.push({ a: -3.4, d: 8.2, r: 1.6, id: "pay" });
  take("chips", -3.4, 10.4, "a fizzy drink", 1.2);
  keeperOf.chips = { a: -5.9, d: 7.0, h: Math.PI / 2 };
  const eatAt = (a, d) => {
    box("gloss", "#f4f1e8", a, d, 0.72, 1.5, 0.05, 0.9);
    cyl("metal", "#3a3f45", a, d, 0, 0.5, 0.04);
    cyl("metal", "#3a3f45", a, d, 0.04, 0.09, 0.68);
    for (const [k, c] of ["#d8342b", "#f2e2b0"].entries()) cyl("gloss", c, a - 0.08 + k * 0.16, d + 0.3, 0.77, 0.06, 0.18, 0.04, 8);
    block("chips", a - 0.75, a + 0.75, d - 0.45, d + 0.45);
    for (const s of [-1, 1]) {
      const way = s > 0 ? -Math.PI / 2 : Math.PI / 2;
      chair(a + s * 1.05, d, way, "#1c4a8a");
      seat("chips", a + s * 1.05, d, way, { a: a + s * 0.42, d, h: 0.775 });
    }
    cyl("metal", "#2b2b2e", a, d, 2.3, 0.01, 1.9);
    cyl("gloss", "#1c4a8a", a, d, 2.1, 0.55, 0.24, 0.1);
    ball("glow", "#fff0c8", a, d, 2.12, 0.16);
  };
  for (const d of [3.2, 6.0, 8.8, 11.6]) eatAt(5.6, d);
  for (const d of [5.0, 8.2, 11.2]) eatAt(1.6, d);
  band();
  // Lifebelts and a ship's wheel on the far wall.
  for (const d of [4.6, 10.2]) {
    for (let k = 0; k < 16; k++) {
      const t = (k / 16) * Math.PI * 2;
      ball("gloss", k % 4 < 2 ? "#d8342b" : "#ffffff", A - 0.08, d + Math.cos(t) * 0.5, 2.5 + Math.sin(t) * 0.5, 0.24);
    }
  }
  for (let k = 0; k < 4; k++) {
    const m = box("wood", "#7a4a24", A - 0.06, 7.4, 2.46, 0.05, 0.08, 1.5);
    m.rotation.x = (k / 4) * Math.PI;
  }
  for (let k = 0; k < 20; k++) ball("wood", "#8a5a30", A - 0.07, 7.4 + Math.cos((k / 10) * Math.PI) * 0.55, 2.5 + Math.sin((k / 10) * Math.PI) * 0.55, 0.16);
  plant(7.4, 0.8, 1.2);
  plant(-3.2, 13.2, 1.3);
  peopleOf.chips = [{ a: -3.2, d: 5.3, h: -Math.PI / 2 }, { a: -2.6, d: 3.0, h: -0.6 }, { a: 3.6, d: 7.0, h: 1.2 }];

  T.bear = bear;
  T.helpers = { take, look, till, band, packets };
  return movers;
}

// The things that move, each made standing at the middle of the world, so it
// can be turned about (facing +d).
export function hallMovers({ K }) {
  const { box, cyl, ball } = K;
  // The train: an engine and two trucks.
  K.use("toys~train", 0);
  box("gloss", "#2f7d3b", 0, 0.05, 0.69, 0.09, 0.05, 0.26);
  cyl("gloss", "#2f7d3b", 0, 0.1, 0.74, 0.085, 0.06, 0.085, 10);
  box("gloss", "#d8342b", 0, -0.04, 0.74, 0.1, 0.1, 0.1);
  cyl("gloss", "#22272c", 0, 0.13, 0.79, 0.025, 0.06, 0.035, 8);
  box("gloss", "#f2b01e", 0, -0.24, 0.69, 0.09, 0.08, 0.2);
  box("gloss", "#2e6db4", 0, -0.48, 0.69, 0.09, 0.08, 0.2);
  for (const d of [0.14, 0, -0.18, -0.3, -0.42, -0.54]) for (const a of [-0.05, 0.05]) ball("gloss", "#22272c", a, d, 0.69, 0.05);
  // Three rabbits and three puppies.
  for (const [k, c] of ["#f2efe8", "#9a8672", "#4a4340"].entries()) {
    K.use(`pets~rabbit${k}`, 0);
    ball("cloth", c, 0, 0, 0.17, 0.26, 0.95);
    ball("cloth", c, 0, -0.08, 0.17, 0.28, 0.95);
    ball("cloth", c, 0, 0.16, 0.28, 0.17);
    ball("cloth", "#ffffff", 0, -0.22, 0.2, 0.1);
    for (const s of [-1, 1]) {
      ball("cloth", c, s * 0.045, 0.12, 0.43, 0.065, 3);
      ball("cloth", "#1c1410", s * 0.065, 0.21, 0.3, 0.03);
      ball("cloth", c, s * 0.08, 0.1, 0.07, 0.09);
    }
    ball("cloth", "#e89aa8", 0, 0.245, 0.275, 0.028);
  }
  for (const [k, [c, c2]] of [["#d9a55a", "#f4e4c4"], ["#3a2e28", "#c08a50"], ["#f4f0e8", "#7a5236"]].entries()) {
    K.use(`pets~puppy${k}`, 0);
    for (const d of [-0.12, 0, 0.12]) ball("cloth", c, 0, d, 0.27, 0.25);
    ball("cloth", c, 0, 0.26, 0.42, 0.24);
    ball("cloth", c2, 0, 0.37, 0.38, 0.13, 0.8);
    ball("cloth", "#17120e", 0, 0.435, 0.4, 0.045);
    for (const s of [-1, 1]) {
      ball("cloth", "#17120e", s * 0.055, 0.365, 0.46, 0.035);
      ball("cloth", c2, s * 0.125, 0.23, 0.41, 0.09, 1.9);
      for (const d of [-0.14, 0.15]) cyl("cloth", d > 0 ? c2 : c, s * 0.075, d, 0.05, 0.07, 0.18);
    }
    cyl("cloth", c, 0, -0.26, 0.32, 0.05, 0.16, 0.03);
    box("cloth", ["#d8342b", "#2e6db4", "#3f9a4f"][k], 0, 0.19, 0.31, 0.2, 0.035, 0.1);
  }
  for (const [k, c] of ["#ff8a1e", "#ffd23c", "#e8468a", "#3cc8ff", "#ff5a3c", "#f4f4ff"].entries()) {
    K.use(`pets~fish${k}`, 0);
    for (const d of [-0.035, 0, 0.035]) ball("gloss", c, 0, d, 0, 0.075, 0.85);
    box("gloss", c, 0, -0.1, -0.035, 0.008, 0.07, 0.05);
    for (const s of [-1, 1]) ball("gloss", "#101418", s * 0.03, 0.05, 0.012, 0.016);
  }
  K.use("pets~parrot", 0);
  ball("cloth", "#d8261e", 0, 0, 0.17, 0.2, 1.6);
  ball("cloth", "#d8261e", 0, 0.03, 0.38, 0.17);
  ball("cloth", "#f7f3ea", 0, 0.09, 0.38, 0.09);
  ball("cloth", "#2a2622", 0, 0.135, 0.36, 0.06, 1.3);
  for (const s of [-1, 1]) {
    ball("cloth", "#101010", s * 0.06, 0.08, 0.41, 0.025);
    ball("cloth", "#2463c8", s * 0.1, -0.03, 0.17, 0.11, 2.5);
    ball("cloth", "#f2c22e", s * 0.105, -0.01, 0.26, 0.08);
  }
  box("cloth", "#2463c8", 0, -0.1, -0.2, 0.07, 0.34, 0.03);
  // A box of fish and chips.
  K.use("chips~meal", 0);
  box("cloth", "#f4f1e6", 0, 0, 0, 0.22, 0.04, 0.34);
  ball("cloth", "#d9922e", 0.02, 0, 0.07, 0.24, 0.35);
  for (let k = 0; k < 14; k++) {
    const m = box("cloth", k % 2 ? "#f2c45a" : "#e8b04a", Math.sin(k * 5) * 0.07, Math.cos(k * 3) * 0.13, 0.035 + (k % 3) * 0.012, 0.022, 0.022, 0.11);
    m.rotation.y = k * 1.3;
  }
  box("cloth", "#5aa548", 0.07, -0.12, 0.04, 0.06, 0.03, 0.06);
}
