// ---------- More shops, and more in them --------------------------------------
// What shops.js and bigShopRooms.js put on top of their first shops: the
// burger bar, sports shop, gadget shop and clothes shop out on the roads; the
// little supermarket, clothes shop, phone shop and toy shop in town; the
// words and pictures on the walls; and the extra things in every shop that
// was there before. The same tools, and the same frame: a across, d in from
// the front wall, h up.

// The words on the signs inside: 4 across, 6 down, then four pictures (for
// the televisions, and frames on walls).
const WORDS = [
  "SALE", "2 FOR 1", "NEW IN", "HALF PRICE",
  "PAY HERE", "ORDER HERE", "OPEN", "THANK YOU",
  "FRUIT & VEG", "BAKERY", "MILK & CHEESE", "FROZEN",
  "CEREAL", "SNACKS", "DRINKS", "PET FOOD",
  "SHOES", "SHIRTS", "FITTING ROOMS", "BOOKS",
  "TVs", "PHONES", "GAMES", "TOYS",
];
const RED = new Set(["SALE", "2 FOR 1", "NEW IN", "HALF PRICE"]);
export const LABELS = { w: 1024, h: 512 };
const ROW = 48;
const TOP = ROW * 6; // where the pictures start

export function drawLabels(g, W, H) {
  g.textAlign = "center";
  g.textBaseline = "middle";
  WORDS.forEach((t, i) => {
    const x = (i % 4) * 256;
    const y = Math.floor(i / 4) * ROW;
    g.fillStyle = RED.has(t) ? "#d32323" : t === "PAY HERE" || t === "OPEN" ? "#1f7a3d" : "#23303c";
    g.fillRect(x, y, 256, ROW);
    g.fillStyle = "#ffffff";
    g.font = "900 32px Segoe UI, Helvetica, Arial, sans-serif";
    g.fillText(t, x + 128, y + ROW / 2 + 2, 236);
  });
  const h = H - TOP;
  const sky = (x, a, b) => {
    const s = g.createLinearGradient(0, TOP, 0, H);
    s.addColorStop(0, a);
    s.addColorStop(1, b);
    g.fillStyle = s;
    g.fillRect(x, TOP, 256, h);
  };
  const disc = (c, x, y, r, sq = 1) => {
    g.fillStyle = c;
    g.beginPath();
    g.ellipse(x, y, r, r * sq, 0, 0, Math.PI * 2);
    g.fill();
  };
  const poly = (c, ...p) => {
    g.fillStyle = c;
    g.beginPath();
    p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.fill();
  };
  // A racing car on a track.
  sky(0, "#4aa3e8", "#cfe9fb");
  poly("#4f9a45", [0, TOP + 110], [256, TOP + 96], [256, H], [0, H]);
  poly("#4b4e55", [0, TOP + 190], [256, TOP + 130], [256, H], [0, H]);
  poly("#d8261e", [40, TOP + 168], [90, TOP + 132], [150, TOP + 128], [226, TOP + 160], [228, TOP + 176], [40, TOP + 180]);
  poly("#1c2a36", [94, TOP + 138], [120, TOP + 132], [148, TOP + 134], [170, TOP + 150], [96, TOP + 152]);
  for (const x of [80, 190]) {
    disc("#17191c", x, TOP + 180, 20);
    disc("#c8ccd0", x, TOP + 180, 9);
  }
  // A beach.
  sky(256, "#38a0e6", "#d6f0ff");
  disc("#fff2a8", 450, TOP + 42, 22);
  g.fillStyle = "#1f8fb8";
  g.fillRect(256, TOP + 104, 256, 60);
  poly("#f0dba2", [256, TOP + 150], [512, TOP + 136], [512, H], [256, H]);
  poly("#7a5230", [312, H - 30], [322, TOP + 70], [330, TOP + 70], [326, H - 30]);
  for (const [a, b] of [[-46, 8], [-30, -22], [20, -26], [48, 2], [34, 24]]) poly("#2f8a44", [326, TOP + 66], [326 + a, TOP + 66 + b], [326 + a * 0.5, TOP + 74 + b * 0.4]);
  // A football match.
  sky(512, "#2c3e57", "#50688a");
  for (let k = 0; k < 8; k++) {
    g.fillStyle = k % 2 ? "#3f9a45" : "#4bab50";
    g.fillRect(512 + k * 32, TOP + 80, 32, h - 80);
  }
  for (let k = 0; k < 90; k++) disc(["#e8b04a", "#d8342b", "#f4f4f0", "#2e6db4"][k % 4], 516 + ((k * 47) % 250), TOP + 24 + ((k * 13) % 48), 4);
  for (const [x, y, c] of [[570, 140, "#d8342b"], [640, 120, "#2e6db4"], [700, 160, "#d8342b"]]) {
    g.fillStyle = c;
    g.fillRect(x, TOP + y, 16, 22);
    g.fillStyle = "#f4f4f0";
    g.fillRect(x, TOP + y + 22, 6, 18);
    g.fillRect(x + 10, TOP + y + 22, 6, 18);
    disc("#c98f64", x + 8, TOP + y - 8, 8);
  }
  disc("#ffffff", 612, TOP + 190, 8);
  // A rocket going up to the stars.
  sky(768, "#0b1030", "#3a2a6a");
  for (let k = 0; k < 40; k++) disc("#ffffff", 772 + ((k * 61) % 248), TOP + 6 + ((k * 37) % 180), 1 + (k % 3) * 0.6);
  disc("#e8d9a8", 975, TOP + 50, 26);
  poly("#ffb43c", [872, TOP + 160], [912, TOP + 160], [892, TOP + 216]);
  poly("#f4f4f0", [870, TOP + 160], [870, TOP + 80], [892, TOP + 34], [914, TOP + 80], [914, TOP + 160]);
  poly("#d8342b", [870, TOP + 80], [892, TOP + 34], [914, TOP + 80]);
  poly("#d8342b", [870, TOP + 120], [850, TOP + 166], [870, TOP + 160]);
  poly("#d8342b", [914, TOP + 120], [934, TOP + 166], [914, TOP + 160]);
  disc("#3fa8d8", 892, TOP + 100, 12);
}

// Where each is in the picture: [u0, v0, u1, v1] (v from the bottom).
export function labelUV(name) {
  if (typeof name === "number") return [(name + 0.01) / 4, 0.005, (name + 0.99) / 4, 1 - (TOP + 2) / LABELS.h];
  const i = WORDS.indexOf(name);
  const y = Math.floor(i / 4) * ROW;
  return [((i % 4) + 0.004) / 4, 1 - (y + ROW - 1) / LABELS.h, ((i % 4) + 0.996) / 4, 1 - (y + 1) / LABELS.h];
}

// The price tickets along the edge of a shelf: half a metre of them.
export function drawTags(g, W, H) {
  g.fillStyle = "#e9ecee";
  g.fillRect(0, 0, W, H);
  for (let k = 0; k < 4; k++) {
    const x = k * (W / 4) + 4;
    g.fillStyle = k === 2 ? "#ffd84a" : "#ffffff";
    g.fillRect(x, 2, W / 4 - 12, H - 4);
    g.fillStyle = "#20252a";
    g.fillRect(x + 4, 7, 22, H - 14);
    g.fillRect(x + 30, 9, 12, 5);
    g.fillRect(x + 30, 19, 16, 3);
  }
}

// What you can pick up in each, or look at, sells itself: its name for "Buy".
const COL = ["#c0392b", "#2e6db4", "#e5b13a", "#3f8f4f", "#8e44ad", "#e67e22", "#ecf0f1", "#16a085"];
const CLOTH = ["#d8465a", "#2f5f9e", "#f1efe8", "#3a7d5a", "#e8b04a", "#2b2f36", "#8f6bb0", "#e07b3c"];
const SKIN = ["#e7ddd0", "#cfc4b6"];

// Things used in several shops, big and small.
export function goods({ K, shelves, row, block }) {
  const { box, cyl, ball } = K;
  // A sign hanging from the ceiling on two wires, read from both sides.
  const hang = (word, a, d, h, w, top, face = "-d") => {
    const back = { "-d": "+d", "+a": "-a", "-a": "+a", "+d": "-d" }[face];
    const along = face === "-d" || face === "+d";
    const t = w * (ROW / 256);
    box("gloss", "#20272e", a, d, h - t / 2 - 0.02, along ? w + 0.04 : 0.03, t + 0.04, along ? 0.03 : w + 0.04);
    const o = { "-d": [0, -0.02], "+d": [0, 0.02], "+a": [0.02, 0], "-a": [-0.02, 0] };
    K.pic(word, a + o[face][0], d + o[face][1], h, w, t, face);
    K.pic(word, a + o[back][0], d + o[back][1], h, w, t, back);
    for (const s of [-0.4, 0.4]) box("metal", "#9aa3a8", a + (along ? s * w : 0), d + (along ? 0 : s * w), h + t / 2, 0.012, top - h - t / 2, 0.012);
  };
  // A framed picture on a wall.
  const framed = (n, a, d, h, w, face) => {
    const o = { "-d": [0, 1], "+d": [0, -1], "+a": [-1, 0], "-a": [1, 0] }[face];
    const t = w * 0.8;
    const along = o[1] !== 0;
    box("wood", "#3a2a20", a + o[0] * 0.02, d + o[1] * 0.02, h - t / 2 - 0.05, along ? w + 0.1 : 0.03, t + 0.1, along ? 0.03 : w + 0.1);
    K.pic(n, a, d, h, w, t, face);
  };
  // A T-shirt (or a coat: `long`) on a hanger, seen edge on along the rail.
  const shirt = (c, a, d, h, alongA, long = 0) => {
    const b = 0.62 + long;
    box("cloth", c, a, d, h - b, alongA ? 0.05 : 0.42, b, alongA ? 0.42 : 0.05);
    box("cloth", c, a, d, h - 0.2, alongA ? 0.05 : 0.68, 0.2, alongA ? 0.68 : 0.05);
    box("metal", "#b9c0c6", a, d, h, 0.015, 0.07, 0.015);
  };
  // A rail of them.
  const rail = (a, d, len, alongA, k = 0, long = 0) => {
    const h = 1.5;
    for (const s of [-1, 1]) {
      box("metal", "#8a9298", a + (alongA ? (s * len) / 2 : 0), d + (alongA ? 0 : (s * len) / 2), 0, 0.04, h, 0.04);
      box("metal", "#8a9298", a + (alongA ? (s * len) / 2 : 0), d + (alongA ? 0 : (s * len) / 2), 0, alongA ? 0.05 : 0.6, 0.04, alongA ? 0.6 : 0.05);
    }
    box("metal", "#b9c0c6", a, d, h, alongA ? len : 0.035, 0.035, alongA ? 0.035 : len);
    let i = k;
    for (let s = -len / 2 + 0.15; s < len / 2 - 0.1; s += 0.13, i++) shirt(CLOTH[(Math.floor(i / 4) * 3 + k) % CLOTH.length], alongA ? a + s : a, alongA ? d : d + s, h - 0.04, alongA, long);
  };
  // Folded jumpers along a shelf.
  const folded = (h, a, d, alongA, len, k) =>
    row(0.48, h, a, d, alongA, len, (x, z, y, s) => {
      for (let n = 0; n < 4; n++) box("cloth", CLOTH[(k * 3 + Math.round(s * 4) + n + 40) % CLOTH.length], x, z, y + n * 0.065, alongA ? 0.38 : 0.34, 0.058, alongA ? 0.34 : 0.38);
    });
  // A pair of trainers, toes towards you.
  const shoe = (c, a, d, h, f) => {
    const [fa, fd] = f;
    for (const s of [-0.065, 0.065]) {
      const x = a - fd * s;
      const z = d + fa * s;
      box("gloss", "#f6f6f2", x, z, h, fa ? 0.27 : 0.095, 0.035, fa ? 0.095 : 0.27);
      box("cloth", c, x - fa * 0.06, z - fd * 0.06, h + 0.035, fa ? 0.14 : 0.085, 0.085, fa ? 0.085 : 0.14);
      box("cloth", c, x + fa * 0.06, z + fd * 0.06, h + 0.035, fa ? 0.13 : 0.085, 0.045, fa ? 0.085 : 0.13);
    }
  };
  const shoes = (h, a, d, alongA, len, k) =>
    row(0.4, h, a, d, alongA, len, (x, z, y, s) => shoe(CLOTH[(k * 5 + Math.round(s * 5) + 40) % CLOTH.length], x, z, y, K.faces));
  // A shop dummy, dressed.
  const dummy = (kind, a, d, top, legs, n = 0) => {
    const c = SKIN[n % 2];
    cyl("metal", "#9aa3a8", a, d, 0, 0.5, 0.03);
    for (const s of [-0.09, 0.09]) cyl("cloth", legs, a + s, d, 0.06, 0.13, 0.85, 0.16, 10);
    cyl("cloth", top, a, d, 0.88, 0.32, 0.56, 0.4, 12);
    for (const s of [-1, 1]) {
      const m = cyl("cloth", top, a + s * 0.25, d, 0.94, 0.09, 0.5, 0.12, 8);
      m.rotation.z = s * 0.14;
    }
    cyl("gloss", c, a, d, 1.44, 0.11, 0.1, 0.11, 8);
    ball("gloss", c, a, d, 1.64, 0.22, 1.25);
    if (kind) block(kind, a - 0.28, a + 0.28, d - 0.28, d + 0.28);
  };
  // A phone or a tablet on a little stand, or an open laptop; the screen towards `face` (+1: +d).
  const gadget = (what, a, d, h, face, k) => {
    const c = ["#39a7e8", "#8e5ad8", "#3cc88a", "#f08a3c"][k % 4];
    if (what === "laptop") {
      box("metal", "#c3c8cd", a, d, h, 0.36, 0.018, 0.25);
      box("gloss", "#2a2e33", a, d + face * 0.02, h + 0.019, 0.3, 0.004, 0.13);
      const m = box("metal", "#c3c8cd", a, d - face * 0.15, h + 0.02, 0.36, 0.24, 0.012);
      m.rotation.x = -face * 0.2;
      const s = box("glow", c, a, d - face * 0.139, h + 0.03, 0.33, 0.21, 0.004);
      s.rotation.x = -face * 0.2;
      return;
    }
    const [w, t] = what === "tablet" ? [0.2, 0.27] : [0.08, 0.16];
    box("metal", "#8a9298", a, d - face * 0.04, h, 0.07, 0.07, 0.05);
    const m = box("gloss", "#15181b", a, d, h + 0.04, w, t, 0.012);
    m.rotation.x = -face * 0.35;
    const s = box("glow", c, a, d + face * 0.009, h + 0.047, w - 0.014, t - 0.02, 0.004);
    s.rotation.x = -face * 0.35;
  };
  // A television on a wall: one of the four pictures.
  const tv = (n, a, d, h, w, face) => {
    const t = w * 0.62;
    const o = { "-d": [0, 1], "+d": [0, -1], "+a": [-1, 0], "-a": [1, 0] }[face];
    const along = o[1] !== 0;
    box("gloss", "#101214", a + o[0] * 0.035, d + o[1] * 0.035, h - t / 2 - 0.03, along ? w + 0.06 : 0.06, t + 0.06, along ? 0.06 : w + 0.06);
    K.pic(n, a, d, h, w, t, face);
  };
  // A pile of baskets by the door.
  const baskets = (kind, a, d) => {
    for (let k = 0; k < 6; k++) {
      box("brand", "#ffffff", a, d, 0.04 + k * 0.11, 0.46, 0.09, 0.34);
      box("gloss", "#33383d", a, d, 0.13 + k * 0.11, 0.42, 0.012, 0.3);
    }
    block(kind, a - 0.24, a + 0.24, d - 0.18, d + 0.18);
  };
  const football = (a, d, h, s = 0.24) => {
    ball("gloss", "#f6f6f2", a, d, h + s / 2, s);
    for (const [x, y, z] of [[0, 0.34, -0.36], [0.4, 0.1, -0.28], [-0.4, 0.1, -0.28], [0, 0.49, 0.05], [0, -0.2, -0.45]]) ball("gloss", "#1d2024", a + x * s, d + z * s, h + s / 2 + y * s, s * 0.26);
  };
  return { hang, framed, shirt, rail, folded, shoe, shoes, dummy, gadget, tv, baskets, football };
}

// ---- In town ---------------------------------------------------------------

// The room itself: a clock, a track of spotlights, the sign on the door, a
// fire extinguisher, pictures along the top of the walls.
export function roomExtras({ K, A, D, HIGH }) {
  const { box, cyl, ball } = K;
  cyl("gloss", "#22262a", 2.6, D - 0.06, 2.44, 0.44, 0.02).rotation.x = Math.PI / 2;
  cyl("gloss", "#ffffff", 2.6, D - 0.075, 2.44, 0.38, 0.02).rotation.x = Math.PI / 2;
  box("gloss", "#22262a", 2.6, D - 0.1, 2.45, 0.018, 0.13, 0.01);
  box("gloss", "#22262a", 2.55, D - 0.1, 2.44, 0.1, 0.018, 0.01);
  K.pic("OPEN", 0, 0.03, 1.72, 0.5, 0.1, "+d");
  for (const a of [-0.9, 0.9]) {
    box("metal", "#3a3f45", a, D / 2, HIGH - 0.08, 0.04, 0.05, D - 2.4);
    for (let d = 1.8; d < D - 1; d += 1.6) {
      const m = cyl("metal", "#2b2f33", a, d, HIGH - 0.28, 0.13, 0.17, 0.09, 10);
      m.rotation.z = a > 0 ? 0.4 : -0.4;
      ball("glow", "#fff3d6", a + (a > 0 ? 0.04 : -0.04), d, HIGH - 0.29, 0.09);
    }
  }
  cyl("gloss", "#c8281e", A - 0.12, D - 0.3, 0.5, 0.15, 0.42, 0.15, 12);
  cyl("metal", "#22262a", A - 0.12, D - 0.3, 0.92, 0.05, 0.1, 0.04, 8);
  box("cloth", "#3a3f44", 0, 0.85, 0, 1.5, 0.018, 0.9);
  // A card machine and leaflets by the till, and what's on the counter for anyone.
  box("gloss", "#22262a", -2.4, 6.75, 1.05, 0.1, 0.05, 0.18);
  box("gloss", "#3fa8d8", -2.4, 6.79, 1.1, 0.07, 0.004, 0.06);
  for (let k = 0; k < 3; k++) box("cloth", ["#f2c94c", "#8fd3c8", "#f48fb1"][k], -2.42, 7.55 + k * 0.001, 1.05 + k * 0.03, 0.22, 0.02, 0.15);
}

// More in each of the shops that were there before.
export function townExtras({ K, take, D, A, HIGH, shelves, plant, block }, G) {
  const { box, cyl, ball } = K;
  const top = HIGH;
  K.use("cafe");
  G.hang("ORDER HERE", -2.6, 3.1, 2.5, 1.1, top, "-d");
  for (const [n, d] of [[1, 3.6], [0, 6.2]]) G.framed(n, A - 0.04, d, 1.75, 0.9, "-a");
  box("cloth", "#8a3f35", 2.6, 5.4, 0, 2.2, 0.012, 7.2);
  for (let k = 0; k < 8; k++) for (const h of [1.55, 1.95]) cyl("gloss", ["#ffffff", "#c8a27a", "#8fb3a8"][k % 3], -A + 0.14, 4.0 + k * 0.4, h + 0.03, 0.11, 0.1, 0.12, 10);
  for (const h of [1.55, 1.95]) box("wood", "#5a3a26", -A + 0.13, 5.4, h, 0.24, 0.03, 3.4);
  cyl("gloss", "#ffffff", -2.55, 3.45, 1.05, 0.1, 0.14, 0.06);
  cyl("gloss", "#ffffff", -2.55, 3.45, 1.19, 0.34, 0.02);
  for (let k = 0; k < 6; k++) ball("cloth", k % 2 ? "#7a4a2a" : "#d9a55a", -2.55 + Math.cos(k * 1.05) * 0.1, 3.45 + Math.sin(k * 1.05) * 0.1, 1.25, 0.1, 0.8);
  take("cafe", -1.7, 4.0, "a muffin", 0.9);
  K.use("bakery");
  G.hang("BAKERY", -2.6, 3.1, 2.5, 1.1, top, "-d");
  cyl("cloth", "#b8925a", 3.45, 8.7, 0, 0.5, 0.6, 0.62);
  for (let k = 0; k < 9; k++) {
    const m = cyl("cloth", k % 2 ? "#d39a4a" : "#c0843a", 3.45 + Math.cos(k * 0.7) * 0.15, 8.7 + Math.sin(k * 0.7) * 0.15, 0.35, 0.08, 0.85, 0.07, 8);
    m.rotation.z = Math.cos(k) * 0.16;
    m.rotation.x = Math.sin(k) * 0.16;
  }
  block("bakery", 3.1, 3.8, 8.35, 9.05);
  for (const [h, s] of [[1.05, 0.5], [1.23, 0.36], [1.39, 0.22]]) cyl("cloth", "#fff6ee", -2.55, 6.35, h, s, 0.17, s, 18);
  for (let k = 0; k < 8; k++) ball("cloth", "#e84a6a", -2.55 + Math.cos(k * 0.78) * 0.2, 6.35 + Math.sin(k * 0.78) * 0.2, 1.24, 0.07);
  shelves(3.75, 4.6, 5.0, "-a", 3, 1.9, (h, a, d, alongA, len, k) => {
    for (let s = -2.2; s < 2.3; s += 0.5) {
      box("cloth", "#c9a36a", a, d + s, h, 0.3, 0.07, 0.4);
      for (const z of [-0.1, 0.1]) {
        const c = ["#e89aa8", "#6b3f2a", "#f3dca6"][(k + Math.round(s * 2) + 9) % 3];
        cyl("cloth", c, a, d + s + z, h + 0.07, 0.16, 0.06, 0.13, 10);
      }
    }
  }, "#b08654");
  block("bakery", 3.4, A, 2.0, 7.2);
  take("bakery", 2.95, 6.9, "a doughnut", 1.2);
  K.use("books");
  G.hang("BOOKS", -0.6, 3.2, 2.5, 1.1, top, "-d");
  for (const [a, d, n] of [[-1.15, 8.0, 3], [2.3, 1.2, 5]]) for (let k = 0; k < n; k++) box("cloth", COL[(k * 3 + n) % 7], a + (k % 2) * 0.02, d, k * 0.045, 0.26, 0.042, 0.34);
  box("cloth", "#6b2f3a", -0.9, 8.2, 0, 1.7, 0.012, 2.2);
  G.framed(3, -A + 0.04, 8.8, 1.8, 0.9, "+a");
  take("books", 0.0, 3.9, "a picture book", 1.0);
  take("books", 2.2, 7.0, "a story about dinosaurs", 1.1);
  K.use("florist");
  for (const [a, d, c] of [[-0.8, 2.2, "#e84a6a"], [1.4, 3.0, "#8e5ad8"], [-0.6, 7.6, "#f2c94c"], [1.6, 7.4, "#f08a3c"]]) {
    cyl("metal", "#3a3a3a", a, d, 2.55, 0.01, top - 2.55);
    cyl("cloth", "#8a6440", a, d, 2.4, 0.24, 0.2, 0.36, 10);
    for (let k = 0; k < 7; k++) ball("cloth", k % 2 ? c : "#4c9440", a + Math.cos(k * 0.9) * 0.16, d + Math.sin(k * 0.9) * 0.16, 2.6 - (k % 3) * 0.06, 0.14);
  }
  for (let k = 0; k < 4; k++) {
    cyl("cloth", "#c0683a", -1.2 + k * 0.45, 9.4, 0, 0.2, 0.22, 0.28, 10);
    ball("cloth", "#4c9440", -1.2 + k * 0.45, 9.4, 0.36, 0.28, 1.3);
  }
  block("florist", -1.5, 0.4, 9.2, D);
  take("florist", -0.4, 8.8, "a plant in a pot", 1.1);
  K.use("chemist");
  G.hang("HALF PRICE", 0.8, 5.0, 2.45, 1.1, top, "-d");
  for (let k = 0; k < 9; k++) cyl("gloss", ["#3fa8d8", "#f48fb1", "#f2c94c"][k % 3], -2.55, 3.6 + k * 0.17, 1.05, 0.07, 0.17, 0.05, 8);
  box("metal", "#b9c0c6", -1.0, 9.6, 0, 0.5, 0.08, 0.5);
  box("metal", "#e9ecee", -1.0, 9.7, 0.08, 0.1, 1.3, 0.1);
  cyl("gloss", "#ffffff", -1.0, 9.68, 1.35, 0.34, 0.06).rotation.x = Math.PI / 2;
  block("chemist", -1.3, -0.7, 9.3, D);
  take("chemist", 2.3, 3.2, "some toothpaste", 1.1);
  take("chemist", 2.3, 7.2, "some bubble bath", 1.1);
  K.use("news");
  G.hang("SNACKS", 0.9, 5.6, 2.4, 1.0, top, "-d");
  G.hang("DRINKS", 0.6, D - 0.95, 2.55, 1.0, top, "-d");
  cyl("metal", "#3a3f45", -0.2, 2.6, 0, 0.5, 0.04);
  cyl("metal", "#3a3f45", -0.2, 2.6, 0.04, 0.05, 1.6);
  for (let k = 0; k < 4; k++) for (let i = 0; i < 6; i++) {
    const t = (i / 6) * Math.PI * 2;
    const m = box("cloth", ["#39a7e8", "#f2c94c", "#e07b3c", "#5aa548"][(i + k) % 4], -0.2 + Math.sin(t) * 0.2, 2.6 + Math.cos(t) * 0.2, 0.45 + k * 0.3, 0.16, 0.22, 0.01);
    m.rotation.y = t;
  }
  block("news", -0.48, 0.08, 2.32, 2.88);
  take("news", 2.6, 3.2, "a comic", 1.1);
  take("news", 2.1, 6.6, "a bar of chocolate", 1.0);
  K.use("barber");
  for (const d of [2.6, 5.0, 7.4]) for (let k = 0; k < 4; k++) cyl("gloss", ["#39a7e8", "#2b2f33", "#e8d9b0", "#d8465a"][k], A - 0.25, d - 0.4 + k * 0.13, 0.85, 0.06, 0.16 + (k % 2) * 0.05, 0.045, 8);
  G.framed(2, -1.2, 0.06 + D - 0.1, 1.9, 1.0, "-d");
  box("wood", "#4a3424", -1.2, 9.6, 0, 1.2, 0.5, 0.5);
  for (let k = 0; k < 5; k++) box("gloss", COL[k], -1.6 + k * 0.2, 9.55, 0.5 + (k % 2) * 0.01, 0.2, 0.012, 0.27);
  block("barber", -1.8, -0.6, 9.3, D);
  take("barber", -1.6, 7.0, "some hair gel", 0.8);
  K.use("wine");
  box("wood", "#8a6440", 0.8, 2.6, 0, 1.2, 0.85, 0.7);
  block("wine", 0.2, 1.4, 2.25, 2.95);
  for (const [a, c] of [[0.45, "#6a2a5a"], [0.85, "#8fb84a"]]) for (let k = 0; k < 14; k++) ball("gloss", c, a + Math.cos(k * 2.4) * 0.09, 2.6 + Math.sin(k * 2.4) * 0.09, 0.9 + (k % 4) * 0.035, 0.06);
  cyl("cloth", "#f2d27a", 1.2, 2.6, 0.85, 0.26, 0.1, 0.26, 16);
  for (let k = 0; k < 3; k++) {
    const m = cyl("wood", "#7a5236", -0.9 + k * 0.62, 8.9, 0.02, 0.56, 0.75, 0.56, 12);
    m.rotation.x = Math.PI / 2;
    m.position.y += -0.1;
  }
  block("wine", -1.3, 0.7, 8.4, 9.4);
  take("wine", 0.8, 3.4, "some grapes and cheese", 1.0);
  K.use("market");
  for (const [a, d, c] of [[-1.5, 8.9, "#b5652f"], [-0.9, 9.3, "#8a4a24"], [-0.4, 8.8, "#c98a4a"]]) {
    cyl("gloss", c, a, d, 0, 0.26, 0.3, 0.5, 14);
    cyl("gloss", c, a, d, 0.3, 0.5, 0.25, 0.2, 14);
    cyl("gloss", c, a, d, 0.55, 0.18, 0.12, 0.26, 14);
  }
  block("market", -1.8, -0.1, 8.5, D);
  for (let k = 0; k < 6; k++) cyl("metal", "#d9a53a", 2.2 + (k % 3) * 0.35, 9.4 + Math.floor(k / 3) * 0.25, 0.5, 0.16, 0.22, 0.06, 10);
  box("wood", "#6e4a2c", 2.5, 9.55, 0, 1.3, 0.5, 0.7);
  block("market", 1.8, 3.2, 9.1, D);
  take("market", 0.2, 3.9, "some dates", 1.1);
  take("market", 2.4, 8.6, "a brass lamp", 1.0);
}

// The new shops in town.
export function townKinds(T, G) {
  const { K, begin, block, shelves, row, seat, peopleOf, take, counterFront, A, D, HIGH } = T;
  const { box, cyl, ball } = K;
  const packs = (h, a, d, alongA, len, k) => row(0.2, h, a, d, alongA, len, (x, z, y, s) => box("gloss", COL[(k * 3 + Math.round(s * 5) + 25) % COL.length], x, z, y, alongA ? 0.16 : 0.22, 0.2 + ((Math.round(s * 5) + 20) % 3) * 0.04, alongA ? 0.22 : 0.16));

  // A little supermarket: fridges at the back, an aisle, fruit, sweets by the counter.
  begin("mini", "floorPale", "#eef1ea");
  counterFront("mini");
  shelves(3.75, 5.6, 5.6, "-a", 5, 2.1, packs, "#e6e8ea");
  block("mini", 3.4, A, 2.6, 8.6);
  for (const s of [-1, 1]) shelves(0.75 + s * 0.22, 5.2, 3.2, s > 0 ? "+a" : "-a", 4, 1.5, packs, "#e6e8ea");
  block("mini", 0.3, 1.2, 3.5, 6.9);
  box("gloss", "#f4f6f8", 0.2, D - 0.36, 0, 3.6, 2.1, 0.7);
  for (let n = 0; n < 3; n++) {
    box("glow", "#e2f3ff", -1.0 + n * 1.2, D - 0.72, 0.2, 1.1, 1.75, 0.02);
    for (let k = 0; k < 4; k++) for (let x = -0.42; x < 0.45; x += 0.14) {
      if (n === 1) box("gloss", COL[(k * 3 + Math.round(x * 7) + 10) % COL.length], -1.0 + n * 1.2 + x, D - 0.78, 0.26 + k * 0.42, 0.11, 0.16, 0.09);
      else cyl("gloss", n ? COL[(k + 1) % 6] : k % 2 ? "#ffffff" : "#f0f5ff", -1.0 + n * 1.2 + x, D - 0.78, 0.26 + k * 0.42, 0.09, 0.26, 0.06, 8);
    }
  }
  block("mini", -1.7, 2.1, D - 0.85, D);
  G.hang("MILK & CHEESE", 0.2, D - 0.9, 2.5, 1.5, HIGH, "-d");
  G.hang("SNACKS", 0.75, 3.4, 2.4, 1.0, HIGH, "-d");
  G.hang("PAY HERE", -2.6, 3.1, 2.5, 1.1, HIGH, "-d");
  box("wood", "#8a6440", 2.9, 1.25, 0, 1.6, 0.62, 0.8);
  for (let k = 0; k < 3; k++) for (let i = 0; i < 12; i++) ball("cloth", ["#d8342b", "#f2b01e", "#6bb04a"][k], 2.4 + k * 0.5 + ((i % 3) - 1) * 0.14, 1.0 + Math.floor(i / 3) * 0.16, 0.7 + (i % 2) * 0.03, 0.15);
  block("mini", 2.1, 3.7, 0.85, 1.65);
  G.baskets("mini", -1.2, 0.75);
  take("mini", 2.4, 2.1, "some bananas", 1.1);
  take("mini", 2.2, 5.6, "a packet of crisps", 1.2);
  take("mini", 0.2, 8.5, "a bottle of milk", 1.2);
  peopleOf.mini = [{ a: 2.6, d: 4.4, h: Math.PI / 2 }, { a: -1.6, d: 5.4, h: -Math.PI / 2 }, { a: 1.4, d: 8.4, h: 0 }];

  // Clothes and shoes.
  begin("fashion", "floorWood", "#eee9e2");
  counterFront("fashion");
  for (const [k, d] of [2.6, 5.2, 7.8].entries()) G.rail(3.45, d, 2.2, false, k * 5, k === 1 ? 0.3 : 0);
  block("fashion", 3.0, A, 1.4, 9.0);
  G.rail(0.8, 4.4, 2.2, false, 2);
  block("fashion", 0.4, 1.2, 3.2, 5.6);
  K.faces = [0, -1];
  shelves(0.2, D - 0.24, 3.4, "-d", 4, 1.9, G.shoes, "#5a4636");
  block("fashion", -1.6, 2.0, D - 0.5, D);
  box("wood", "#b08654", 0.9, 7.4, 0, 1.2, 0.75, 0.9);
  for (let i = 0; i < 3; i++) for (let k = 0; k < 4; k++) box("cloth", CLOTH[(i * 3 + k) % 8], 0.5 + i * 0.4, 7.4, 0.75 + k * 0.06, 0.34, 0.055, 0.4);
  block("fashion", 0.3, 1.5, 6.95, 7.85);
  G.dummy("fashion", -1.6, 1.0, "#d8465a", "#2f4a78");
  G.dummy("fashion", 1.5, 1.0, "#3a7d5a", "#2b2f36", 1);
  G.hang("SHOES", 0.2, D - 0.8, 2.5, 1.0, HIGH, "-d");
  G.hang("NEW IN", 0.8, 3.0, 2.45, 1.0, HIGH, "-d");
  box("metal", "#dfe6ea", -A + 0.03, 8.9, 0.3, 0.02, 1.7, 0.7);
  take("fashion", 2.4, 3.4, "a T-shirt", 1.1);
  take("fashion", 2.4, 6.6, "a warm coat", 1.1);
  take("fashion", 0.2, 8.9, "some new trainers", 1.1);
  peopleOf.fashion = [{ a: 2.5, d: 5.0, h: Math.PI / 2 }, { a: -0.1, d: 4.2, h: Math.PI / 2 }];

  // Phones and games.
  begin("phones", "floorPale", "#f3f5f7");
  counterFront("phones");
  for (const [i, d] of [3.6, 6.4].entries()) {
    box("wood", "#d9b98a", 1.4, d, 0.82, 2.6, 0.06, 1.1);
    for (const s of [-1.1, 1.1]) box("wood", "#c9a676", 1.4 + s, d, 0, 0.08, 0.82, 0.9);
    for (let k = 0; k < 6; k++) for (const f of [-1, 1]) G.gadget(i ? (k % 3 ? "tablet" : "laptop") : "phone", 0.35 + k * 0.42, d + f * 0.3, 0.88, f, k + i);
    block("phones", 0.05, 2.75, d - 0.58, d + 0.58);
  }
  for (const [n, d] of [[0, 3.2], [2, 5.0], [3, 6.8]]) G.tv(n, A - 0.08, d, 1.75, 1.4, "-a");
  shelves(0.2, D - 0.24, 3.6, "-d", 5, 2.1, packs, "#f2f2f2");
  block("phones", -1.7, 2.1, D - 0.5, D);
  G.hang("PHONES", 1.4, 2.9, 2.5, 1.1, HIGH, "-d");
  G.hang("GAMES", 0.2, D - 0.8, 2.55, 1.0, HIGH, "-d");
  ball("cloth", "#d8465a", 3.0, 8.6, 0.3, 0.9, 0.7);
  box("cloth", "#d8465a", 3.35, 8.6, 0.3, 0.2, 0.5, 0.7);
  seat("phones", 3.0, 8.6, -Math.PI / 2);
  block("phones", 2.6, 3.6, 8.2, 9.0);
  take("phones", 1.4, 2.6, "a new phone", 1.1);
  take("phones", 1.4, 7.4, "a tablet", 1.0);
  take("phones", 0.2, 8.9, "a video game", 1.0);
  peopleOf.phones = [{ a: 1.0, d: 4.9, h: Math.PI }, { a: 2.0, d: 7.4, h: Math.PI }];

  // A toy shop.
  begin("toybox", "floorPlay", "#fdf0c4");
  counterFront("toybox");
  shelves(3.75, 5.0, 7.6, "-a", 4, 2.0, packs, "#ffffff");
  block("toybox", 3.4, A, 1.1, 8.9);
  shelves(0.2, D - 0.24, 3.6, "-d", 4, 1.9, (h, a, d, alongA, len, k) => row(0.4, h, a, d, alongA, len, (x, z, y, s) => T.bear(x, z, y, 0.24, ["#a9713d", "#e9e4da", "#d98fb0"][(k + Math.round(s * 3) + 9) % 3], [0, -1])), "#ffffff");
  block("toybox", -1.7, 2.1, D - 0.5, D);
  // A castle of bricks on a table.
  box("wood", "#3f9a4f", 1.0, 5.0, 0, 1.6, 0.6, 2.2);
  block("toybox", 0.2, 1.8, 3.9, 6.1);
  const BR = ["#d8342b", "#2e6db4", "#f2b01e", "#3f9a4f"];
  for (let h = 0; h < 4; h++) for (let k = 0; k < 8; k++) {
    const t = (k / 8) * Math.PI * 2;
    if (k === 6 && h < 2) continue;
    box("gloss", BR[(k + h) % 4], 1.0 + Math.round(Math.cos(t) * 1.4) * 0.2, 5.0 + Math.round(Math.sin(t) * 1.4) * 0.24, 0.6 + h * 0.11, 0.2, 0.105, 0.24);
  }
  for (const [x, z] of [[-0.2, -0.24], [0.2, -0.24], [-0.2, 0.24], [0.2, 0.24]]) cyl("gloss", "#d8342b", 1.0 + x, 5.0 + z, 1.04, 0.24, 0.2, 0, 8);
  cyl("metal", "#2e6db4", -0.9, 8.3, 0, 0.8, 0.5, 0.86, 16);
  for (let k = 0; k < 10; k++) ball("gloss", BR[k % 4], -0.9 + Math.cos(k * 2.4) * 0.25, 8.3 + Math.sin(k * 2.4) * 0.25, 0.55 + (k > 6 ? 0.14 : 0), 0.24);
  block("toybox", -1.35, -0.45, 7.85, 8.75);
  G.hang("TOYS", 1.0, 3.6, 2.45, 1.0, HIGH, "-d");
  for (let k = 0; k < 14; k++) {
    const m = cyl("cloth", COL[(k * 3) % 6], -3.6 + k * 0.55, 1.6, 2.7 - Math.sin(((k % 7) / 6) * Math.PI) * 0.16, 0, 0.26, 0.28, 3);
    m.scaling.z = 0.1;
  }
  take("toybox", 2.4, 2.8, "a board game", 1.1);
  take("toybox", 0.2, 8.9, "a teddy bear", 1.0);
  take("toybox", 1.0, 6.8, "a box of bricks", 0.9);
  peopleOf.toybox = [{ a: 2.6, d: 5.4, h: Math.PI / 2 }, { a: -0.3, d: 5.0, h: Math.PI / 2 }];
}

// ---- Out on the roads --------------------------------------------------------

// More in the first four.
export function hallExtras(T, G, H) {
  const { K, block, HALL } = T;
  const { box, cyl, ball } = K;
  const { A, D, high, x } = HALL;
  const { take, look } = H;
  K.use("supermarket", x);
  G.hang("FRUIT & VEG", 6.4, 1.7, 2.9, 1.8, high, "-d");
  G.hang("CEREAL", -1.9, 5.9, 2.95, 1.3, high, "-d");
  G.hang("SNACKS", 1.1, 5.9, 2.95, 1.3, high, "-d");
  G.hang("MILK & CHEESE", -1.5, D - 1.2, 2.95, 2.0, high, "-d");
  G.hang("FROZEN", 6.2, 10.0, 2.95, 1.4, high, "-d");
  G.hang("PAY HERE", -4.4, 3.2, 2.95, 1.4, high, "-d");
  G.baskets("supermarket", 2.4, 0.9);
  G.baskets("supermarket", 3.0, 0.9);
  // A bread stand, flowers by the door, and a pile of tins on offer.
  box("wood", "#8a6440", 4.4, 5.4, 0, 0.9, 0.75, 1.9);
  for (let k = 0; k < 9; k++) ball("cloth", ["#b8732f", "#d39a4a", "#8a5222"][k % 3], 4.2 + (k % 2) * 0.36, 4.7 + Math.floor(k / 2) * 0.34, 0.86, 0.32, 0.55);
  block("supermarket", 3.95, 4.85, 4.4, 6.4);
  G.hang("BAKERY", 4.4, 4.6, 2.9, 1.3, high, "-d");
  take("supermarket", 4.4, 3.9, "a loaf of bread", 1.2);
  for (let r = 0; r < 4; r++) for (let k = 0; k < 4 - r; k++) cyl("gloss", r % 2 ? "#f2b01e" : "#d8342b", -0.4 - (3 - r) * 0.13 + k * 0.26, 4.8, r * 0.24, 0.24, 0.23, 0.24, 12);
  K.pic("2 FOR 1", -0.4, 4.6, 1.2, 0.8, 0.15, "-d");
  block("supermarket", -1.0, 0.2, 4.6, 5.0);
  K.use("toys", x);
  G.hang("TOYS", 0.6, 5.6, 3.0, 1.4, high, "-d");
  G.hang("NEW IN", -6.6, 6.2, 2.95, 1.4, high, "-d");
  G.hang("PAY HERE", -4.4, 3.2, 2.95, 1.4, high, "-d");
  G.baskets("toys", 2.4, 0.9);
  // A dolls' house, and a row of scooters.
  box("paint", "#f3b6c8", -4.4, 9.4, 0.4, 1.3, 1.0, 0.7);
  box("wood", "#8a6440", -4.4, 9.4, 0, 1.4, 0.4, 0.8);
  const roof = cyl("paint", "#8e44ad", -4.4, 9.4, 1.4, 1.5, 0.5, 0, 4);
  roof.rotation.y = Math.PI / 4;
  roof.scaling.z = 0.75;
  for (const a of [-4.8, -4.0]) for (const h of [0.6, 1.0]) box("glow", "#fff0b8", a, 9.04, h, 0.26, 0.24, 0.02);
  box("paint", "#2e6db4", -4.4, 9.04, 0.4, 0.22, 0.42, 0.02);
  block("toys", -5.15, -3.65, 8.95, 9.85);
  look("toys", -4.4, 8.3, "Knock on the dolls' house", "Knock knock! Nobody's home", 1.0);
  for (let k = 0; k < 4; k++) {
    const a = 3.6 + k * 0.5;
    const c = ["#d8342b", "#2e6db4", "#3f9a4f", "#f2b01e"][k];
    box("gloss", c, a, 11.0, 0.1, 0.12, 0.03, 0.6);
    cyl("gloss", c, a, 10.72, 0.1, 0.035, 0.85, 0.035, 8);
    box("gloss", "#22262a", a, 10.72, 0.93, 0.36, 0.035, 0.035);
    for (const z of [-0.3, 0.3]) cyl("gloss", "#22262a", a, 11.0 + z, 0.03, 0.14, 0.03, 0.14, 12).rotation.z = Math.PI / 2;
  }
  block("toys", 3.3, 5.4, 10.6, 11.4);
  take("toys", 4.0, 10.0, "a scooter", 1.1);
  K.use("pets", x);
  G.hang("PET FOOD", -6.4, 6.0, 2.95, 1.5, high, "-d");
  G.hang("PAY HERE", -4.4, 3.2, 2.95, 1.4, high, "-d");
  G.baskets("pets", 4.0, 0.9);
  // Hamster cages on a bench at the back, and a scratching post for cats.
  box("wood", "#b08654", 4.0, D - 0.5, 0, 2.8, 0.8, 0.8);
  for (const [k, c] of ["#e07b3c", "#39a7e8"].entries()) {
    const a = 3.3 + k * 1.4;
    box("gloss", c, a, D - 0.5, 0.8, 1.1, 0.12, 0.6);
    box("glass", "#ffffff", a, D - 0.5, 0.92, 1.06, 0.5, 0.56);
    box("cloth", "#e8cf98", a, D - 0.5, 0.92, 1.0, 0.05, 0.5);
    const w = cyl("gloss", "#f2b01e", a + 0.25, D - 0.45, 1.0, 0.34, 0.08, 0.34, 14);
    w.rotation.x = Math.PI / 2;
    ball("cloth", "#d9a55a", a - 0.2, D - 0.5, 1.03, 0.15, 0.85);
    ball("cloth", "#f4e4c4", a - 0.2, D - 0.58, 1.02, 0.09);
  }
  block("pets", 2.6, 5.4, D - 0.95, D);
  look("pets", 4.0, D - 1.6, "Wave to the hamsters", "Squeak! Round and round the wheel goes", 1.2);
  cyl("cloth", "#8fb3c8", -2.6, 5.2, 0, 0.9, 0.08);
  cyl("cloth", "#d9c19a", -2.6, 5.2, 0.08, 0.16, 1.1);
  cyl("cloth", "#8fb3c8", -2.6, 5.2, 1.18, 0.7, 0.07);
  block("pets", -3.05, -2.15, 4.75, 5.65);
  K.use("chips", x);
  G.hang("ORDER HERE", -3.4, 4.0, 2.95, 1.5, high, "-d");
  G.hang("THANK YOU", 0, 1.8, 3.0, 1.5, high, "-d");
  for (const [n, d] of [[1, 3.0], [1, 12.4]]) G.framed(n, A - 0.06, d, 2.3, 1.1, "-a");
  for (let k = 0; k < 5; k++) {
    box("cloth", "#f4f1e6", -4.75, 9.1 + k * 0.001, 1.06 + k * 0.06, 0.3, 0.05, 0.42);
    ball("gloss", "#b9d8a0", -4.5, 11.3 + k * 0.1, 1.14, 0.09);
  }
  // A ship in a bottle's big sister, up on a shelf.
  box("wood", "#7a5236", 1.6, D - 0.2, 2.0, 2.4, 0.06, 0.4);
  box("wood", "#8a3f2a", 1.6, D - 0.2, 2.06, 1.3, 0.2, 0.24);
  for (const a of [1.2, 1.7, 2.1]) {
    cyl("wood", "#5a3a26", a, D - 0.2, 2.26, 0.025, 0.75, 0.02, 6);
    box("cloth", "#f6f2e6", a, D - 0.22, 2.4, 0.34, 0.42, 0.02);
  }
}

// The four new kinds. Gives back what moves in them, as hallKinds does.
export function hallNewKinds(T, G, H) {
  const { K, begin, block, seat, shelves, row, plant, chair, spotsOf, peopleOf, keeperOf, st, HALL } = T;
  const { box, cyl, ball, plane } = K;
  const { A, D, high, x: X } = HALL;
  const { take, look, till, band, packets } = H;
  const movers = {};

  // ---- The burger bar.
  begin("burger", "floorTile", "#f6e8d2", "hall");
  band("brand");
  box("brand", "#ffffff", 0, 10.2, 0, A * 2, 1.0, 0.8);
  box("gloss", "#e9e6df", 0, 10.2, 1.0, A * 2, 0.05, 0.9);
  block("burger", -A, A, 9.7, D);
  // Three tills, and trays with burgers on.
  for (const a of [-3.2, 0, 3.2]) {
    box("gloss", "#1d1f22", a, 10.1, 1.05, 0.4, 0.1, 0.36);
    const m = box("gloss", "#1d1f22", a, 10.2, 1.15, 0.42, 0.3, 0.05);
    m.rotation.x = -0.2;
  }
  // The kitchen behind: grills, fryers, the shelf of wrapped burgers, the drinks machine.
  box("metal", "#c9ced2", -4.6, D - 0.45, 0, 6, 0.95, 0.9);
  box("metal", "#dfe3e6", -4.6, D - 0.5, 2.05, 6, 0.5, 0.9);
  box("gloss", "#2b2622", -5.8, D - 0.45, 0.95, 2, 0.03, 0.7);
  for (let k = 0; k < 8; k++) cyl("cloth", "#6b3a22", -6.5 + (k % 4) * 0.45, D - 0.6 + Math.floor(k / 4) * 0.32, 0.98, 0.26, 0.05, 0.26, 12);
  for (const a of [-3.6, -2.5]) {
    box("gloss", "#e8b04a", a, D - 0.45, 0.95, 0.85, 0.02, 0.6);
    for (let k = 0; k < 14; k++) box("cloth", k % 2 ? "#f2c45a" : "#e8ac3a", a + Math.sin(k * 5) * 0.3, D - 0.45 + Math.cos(k * 3) * 0.2, 0.97, 0.03, 0.03, 0.2).rotation.y = k;
  }
  box("metal", "#b9c0c6", 1.2, 11.9, 0, 3.0, 1.15, 0.5);
  box("glow", "#ffd890", 1.2, 11.9, 1.75, 3.0, 0.04, 0.5);
  for (const a of [-0.3, 2.7]) box("metal", "#b9c0c6", a, 11.9, 1.15, 0.05, 0.6, 0.5);
  for (let k = 0; k < 9; k++) ball("cloth", ["#f2c94c", "#f6f2e6", "#d8465a"][k % 3], 0.0 + k * 0.3, 11.9, 1.23, 0.22, 0.75);
  box("gloss", "#22262a", 5.4, D - 0.4, 0.9, 2.0, 1.1, 0.6);
  box("gloss", "#e9e6df", 5.4, D - 0.45, 0, 2.2, 0.9, 0.9);
  for (let k = 0; k < 5; k++) box("glow", ["#d8342b", "#f08a24", "#39a7e8", "#6bb04a", "#f4f4f0"][k], 4.66 + k * 0.37, D - 0.71, 1.5, 0.26, 0.3, 0.02);
  for (let k = 0; k < 4; k++) cyl("cloth", "#ffffff", 6.8, 10.2 + k * 0.001, 1.05 + k * 0.1, 0.11, 0.12, 0.13, 10);
  // The boards over the counter.
  box("gloss", "#22262a", 0, 10.5, 2.35, 11.2, 1.3, 0.08);
  for (const a of [-4.4, -1.5, 1.5, 4.4]) plane("menu", a, 10.45, 3.0, 2.5, 1.2, "-d");
  plane("sign", 0, D - 0.02, 3.5, 3.4, 0.85, "-d");
  G.hang("ORDER HERE", 0, 9.4, 2.15, 1.5, 2.35, "-d");
  keeperOf.burger = { a: 0, d: 11.1, h: Math.PI };
  take("burger", -3.2, 9.0, "a burger and chips", 1.5);
  take("burger", 0.2, 9.0, "some chicken nuggets", 1.2);
  spotsOf.burger.push({ a: 0.2, d: 8.9, r: 1.8, id: "pay" });
  take("burger", 3.2, 9.0, "a milkshake", 1.3);
  take("burger", 6.2, 9.0, "an ice cream", 1.4);
  const eatAt = (a, d) => {
    box("gloss", "#e8c38a", a, d, 0.72, 1.4, 0.05, 0.85);
    cyl("metal", "#3a3f45", a, d, 0, 0.5, 0.04);
    cyl("metal", "#3a3f45", a, d, 0.04, 0.09, 0.68);
    box("metal", "#b9c0c6", a, d + 0.28, 0.77, 0.14, 0.14, 0.1);
    for (const [k, c] of ["#d8342b", "#f2c94c"].entries()) cyl("gloss", c, a - 0.18 + k * 0.36, d + 0.3, 0.77, 0.06, 0.18, 0.03, 8);
    block("burger", a - 0.7, a + 0.7, d - 0.43, d + 0.43);
    for (const s of [-1, 1]) {
      const way = s > 0 ? -Math.PI / 2 : Math.PI / 2;
      box("brand", "#ffffff", a + s * 1.05, d, 0.4, 0.5, 0.1, 0.8);
      box("wood", "#5a4636", a + s * 1.05, d, 0, 0.4, 0.4, 0.7);
      box("brand", "#ffffff", a + s * 1.32, d, 0.4, 0.1, 0.75, 0.8);
      seat("burger", a + s * 1.0, d, way, { a: a + s * 0.4, d, h: 0.775 });
      block("burger", a + s * 1.35 - 0.1, a + s * 1.35 + 0.1, d - 0.4, d + 0.4);
    }
    cyl("metal", "#2b2b2e", a, d, 2.3, 0.01, high - 2.3);
    cyl("brand", "#ffffff", a, d, 2.1, 0.5, 0.22, 0.12);
    ball("glow", "#fff0c8", a, d, 2.12, 0.15);
  };
  for (const d of [3.0, 5.2, 7.4]) eatAt(-5.9, d);
  for (const d of [5.4, 7.6]) eatAt(-1.9, d);
  eatAt(5.9, 6.4);
  // Two screens you can order at.
  for (const a of [1.2, 2.2]) {
    box("gloss", "#22262a", a, 7.0, 0, 0.6, 0.06, 0.5);
    box("gloss", "#22262a", a, 7.05, 0.06, 0.12, 0.9, 0.1);
    box("gloss", "#22262a", a, 7.05, 0.9, 0.62, 1.05, 0.08);
    box("glow", "#f7f2e2", a, 7.0, 0.95, 0.54, 0.94, 0.02);
    for (let k = 0; k < 6; k++) box("glow", ["#d98a3a", "#d8342b", "#f2c94c"][k % 3], a - 0.12 + (k % 2) * 0.24, 6.985, 1.05 + Math.floor(k / 2) * 0.26, 0.18, 0.18, 0.01);
    block("burger", a - 0.35, a + 0.35, 6.75, 7.25);
  }
  look("burger", 1.7, 6.2, "Look at the menu screen", "Burgers, nuggets, shakes... order at the counter", 1.1);
  // The play corner: a tower with a slide, and a pool of balls.
  box("cloth", "#5fb6e8", 5.6, 2.9, 0, 4.6, 0.03, 4.4);
  const tower = [6.9, 4.2];
  for (const x of [-0.5, 0.5]) for (const z of [-0.5, 0.5]) box("gloss", "#f2b01e", tower[0] + x, tower[1] + z, 0, 0.1, 2.3, 0.1);
  box("gloss", "#d8342b", ...tower, 1.15, 1.1, 0.08, 1.1);
  cyl("gloss", "#2e6db4", ...tower, 2.3, 1.7, 0.6, 0, 4).rotation.y = Math.PI / 4;
  for (let k = 0; k < 4; k++) box("gloss", "#3f9a4f", tower[0] - 0.56, tower[1], 0.22 + k * 0.26, 0.06, 0.06, 0.9);
  const slide = box("gloss", "#39c06a", tower[0], 2.8, 0.58, 0.8, 0.06, 2.2);
  slide.rotation.x = 0.56;
  for (const x of [-0.42, 0.42]) {
    const m = box("gloss", "#2a9a50", tower[0] + x, 2.8, 0.6, 0.05, 0.18, 2.2);
    m.rotation.x = 0.56;
  }
  for (let k = 0; k < 4; k++) {
    const [w, l] = k < 2 ? [2.2, 0.16] : [0.16, 1.7];
    box("brand", "#ffffff", 4.6 + (k < 2 ? 0 : k === 2 ? -1.02 : 1.02), 1.9 + (k > 1 ? 0 : k ? 0.8 : -0.8), 0, w, 0.36, l);
  }
  for (let k = 0; k < 46; k++) ball("gloss", ["#d8342b", "#2e6db4", "#f2b01e", "#3f9a4f"][k % 4], 4.6 + Math.sin(k * 2.4) * 0.9 * Math.sqrt(k / 46), 1.9 + Math.cos(k * 2.4) * 0.68 * Math.sqrt(k / 46), 0.24 + (k % 3) * 0.04, 0.2);
  block("burger", 3.5, A, 1.0, 4.9);
  look("burger", 3.1, 3.0, "Go down the slide", "Wheee! All the way down", 1.6);
  look("burger", 3.1, 1.8, "Jump in the balls", "Splosh! Balls everywhere", 0.9);
  plant(-7.4, 0.8, 1.2);
  peopleOf.burger = [{ a: -3.4, d: 9.0, h: 0 }, { a: 3.3, d: 9.0, h: 0 }, { a: 0.6, d: 6.2, h: 0.6 }];

  // ---- The sports shop.
  begin("sports", "floorWood", "#eef2f5", "hall");
  till("sports", -5.6, 3.2, "brand");
  band("brand");
  K.faces = [1, 0];
  shelves(-7.7, 9.4, 6.8, "+a", 5, 2.4, G.shoes, "#3a4046", 0.45);
  block("sports", -A, -7.4, 5.9, 12.9);
  G.hang("SHOES", -6.6, 7.0, 2.95, 1.4, high, "-d");
  take("sports", -6.7, 7.6, "some running shoes");
  take("sports", -6.7, 11.4, "some football boots");
  // Balls of every sort on the back wall.
  const balls = (h, a, d, alongA, len, k) =>
    row(0.34, h, a, d, alongA, len, (x, z, y, s) => {
      const i = (k + Math.round(s * 3) + 30) % 4;
      if (i === 0) G.football(x, z, y, 0.23);
      else ball("gloss", ["", "#e07b3c", "#f4f4f0", "#d9e04a"][i], x, z, y + [0, 0.13, 0.11, 0.06][i], [0, 0.26, 0.22, 0.12][i]);
    });
  shelves(-1.2, D - 0.28, 6.4, "-d", 4, 2.2, balls, "#3a4046", 0.45);
  block("sports", -4.5, 2.1, D - 0.6, D);
  take("sports", -2.6, D - 1.3, "a football", 1.4);
  take("sports", 0.6, D - 1.3, "a tennis ball", 1.4);
  // Bikes in a row down the right.
  for (const [k, d] of [2.6, 3.9, 5.2, 6.5].entries()) {
    const c = ["#d8342b", "#2e6db4", "#3f9a4f", "#f2b01e"][k];
    const small = k % 2 ? 0.82 : 1;
    for (const s of [-1, 1]) {
      const w = cyl("gloss", "#1c1f22", 6.6 + s * 0.52 * small, d, 0.31 * small, 0.64 * small, 0.045, 0.64 * small, 22);
      w.position.y += 0.02;
      w.rotation.x = Math.PI / 2;
      const r = cyl("metal", "#c8ced3", 6.6 + s * 0.52 * small, d, 0.31 * small, 0.54 * small, 0.05, 0.54 * small, 22);
      r.position.y += 0.02;
      r.rotation.x = Math.PI / 2;
    }
    const tube = (a0, h0, a1, h1, t = 0.045) => {
      const l = Math.hypot(a1 - a0, h1 - h0) * small;
      const m = box("gloss", c, 6.6 + ((a0 + a1) / 2) * small, d, ((h0 + h1) / 2) * small - t / 2, l, t, t);
      m.rotation.z = Math.atan2(h1 - h0, a1 - a0);
    };
    tube(-0.52, 0.33, -0.18, 0.78);
    tube(-0.52, 0.33, -0.05, 0.3);
    tube(-0.05, 0.3, -0.2, 0.86);
    tube(-0.18, 0.78, 0.36, 0.8);
    tube(-0.05, 0.3, 0.38, 0.76);
    tube(0.52, 0.33, 0.34, 0.95);
    box("gloss", "#22262a", 6.6 - 0.21 * small, d, 0.88 * small, 0.26, 0.05, 0.12);
    box("gloss", "#22262a", 6.6 + 0.34 * small, d, 0.96 * small, 0.04, 0.04, 0.5);
    box("metal", "#8a9298", 6.6, d + 0.12, 0, 1.4, 0.04, 0.05);
  }
  block("sports", 5.7, A, 2.1, 7.0);
  take("sports", 5.2, 3.4, "a bike");
  take("sports", 5.2, 6.0, "a bike helmet");
  for (let k = 0; k < 6; k++) {
    ball("gloss", COL[k], A - 0.22, 2.6 + k * 0.72, 1.75, 0.3, 0.7);
    box("wood", "#3a4046", A - 0.16, 2.6 + k * 0.72, 1.6, 0.3, 0.03, 0.34);
  }
  // Shirts on rails, a running machine, a tent.
  G.rail(-2.4, 5.6, 2.6, false, 0);
  G.rail(-2.4, 8.8, 2.6, false, 3);
  block("sports", -2.8, -2.0, 4.2, 10.2);
  G.hang("SHIRTS", -2.4, 4.1, 2.95, 1.4, high, "-d");
  take("sports", -1.3, 7.2, "a football shirt", 1.4);
  box("gloss", "#22262a", 1.8, 5.4, 0, 0.8, 0.16, 1.9);
  box("cloth", "#3a3f45", 1.8, 5.4, 0.16, 0.6, 0.02, 1.8);
  for (const s of [-0.38, 0.38]) box("metal", "#8a9298", 1.8 + s, 6.25, 0.16, 0.06, 1.15, 0.06);
  box("gloss", "#22262a", 1.8, 6.25, 1.25, 0.82, 0.3, 0.08);
  box("glow", "#3cc88a", 1.8, 6.2, 1.32, 0.4, 0.16, 0.02);
  block("sports", 1.35, 2.25, 4.4, 6.4);
  look("sports", 1.8, 3.8, "Try the running machine", "Phew! You ran a hundred metres", 1.1);
  for (const s of [-1, 1]) {
    const m = box("cloth", "#e07b3c", 2.2 + s * 0.5, 10.0, 0.67, 1.72, 0.03, 2.2);
    m.rotation.z = -s * 0.94;
    const f = box("cloth", "#f2b01e", 2.2 + s * 0.52, 8.95, 0.68, 1.6, 0.035, 0.12);
    f.rotation.z = -s * 0.94;
  }
  box("cloth", "#3a4046", 2.2, 10.0, 0.01, 1.9, 0.02, 2.2);
  box("cloth", "#2f5f9e", 2.0, 10.0, 0.03, 0.6, 0.14, 1.8);
  box("cloth", "#f1efe8", 2.0, 10.75, 0.17, 0.44, 0.08, 0.28);
  cyl("metal", "#3a4046", 2.65, 9.3, 0.03, 0.12, 0.05);
  cyl("glow", "#ffe2a0", 2.65, 9.3, 0.08, 0.09, 0.13);
  block("sports", 1.1, 3.3, 8.9, 11.2);
  look("sports", 2.2, 8.3, "Look in the tent", "It's cosy in there. Just right for camping", 1.1);
  // A basket to shoot at, in the corner.
  box("gloss", "#f4f4f0", 6.4, D - 0.1, 2.2, 1.5, 1.0, 0.05);
  box("gloss", "#d8342b", 6.4, D - 0.14, 2.35, 0.5, 0.36, 0.02);
  box("gloss", "#f4f4f0", 6.4, D - 0.155, 2.4, 0.4, 0.26, 0.02);
  for (let k = 0; k < 16; k++) {
    const t = (k / 16) * Math.PI * 2;
    ball("gloss", "#e0501e", 6.4 + Math.cos(t) * 0.24, D - 0.45 + Math.sin(t) * 0.24, 2.28, 0.05);
    if (k % 2) box("cloth", "#ffffff", 6.4 + Math.cos(t) * 0.2, D - 0.45 + Math.sin(t) * 0.2, 1.94, 0.012, 0.34, 0.012);
  }
  look("sports", 6.2, 10.4, "Shoot a basket", "Swish! It's in", 1.8, { shot: 1.6 });
  movers.sports = [
    {
      set: "sports~ball",
      update(m) {
        // (From your hands, up and into the basket, down to the floor, then back on its spot.)
        const t = 1.6 - st.shot;
        const p = st.shot > 0 ? Math.min(1, t / 0.9) : 0;
        const q = st.shot > 0 ? Math.max(0, Math.min(1, (t - 0.9) / 0.5)) : 0;
        if (st.shot <= 0) m.position.set(X + 7.2, 0.13, 11.4);
        else m.position.set(X + 6.2 + 0.2 * p, 1.4 + p * 0.95 + Math.sin(p * Math.PI) * 0.9 - q * q * 2.1, 11.0 + (D - 0.45 - 11.0) * p);
        m.rotation.y = t * 6; // (about upright only: it's made far below, so any other turn would swing it away)
      },
    },
  ];
  G.framed(2, A - 0.05, 9.0, 2.3, 1.3, "-a");
  peopleOf.sports = [{ a: -6.5, d: 9.4, h: -Math.PI / 2 }, { a: 5.0, d: 4.6, h: Math.PI / 2 }, { a: -1.1, d: 5.2, h: -Math.PI / 2 }, { a: -0.8, d: D - 1.5, h: 0 }];

  // ---- Televisions, computers and games.
  begin("tech", "floorPale", "#e9eef2", "hall");
  till("tech", -5.6, 3.2, "brand");
  band("brand");
  // A wall of televisions.
  for (let r = 0; r < 2; r++) for (let k = 0; k < 5; k++) G.tv((r * 2 + k) % 4, -5.4 + k * 2.1, D - 0.1, 1.05 + r * 1.25, 1.85, "-d");
  box("wood", "#3a4046", -1.2, D - 0.3, 0, 10.8, 0.4, 0.6);
  for (let k = 0; k < 10; k++) box("gloss", k % 2 ? "#22262a" : "#e9ecee", -5.8 + k * 1.05, D - 0.35, 0.4, 0.5, 0.06, 0.3);
  block("tech", -6.6, 4.3, D - 0.7, D);
  G.hang("TVs", -1.2, D - 1.6, 3.1, 1.2, high, "-d");
  take("tech", -3.2, D - 1.4, "a television", 1.6);
  // Washing machines and fridges down the left.
  for (const [k, d] of [6.4, 7.2, 8.0, 8.8].entries()) {
    box("gloss", k % 2 ? "#d5dade" : "#ffffff", -7.6, d, 0, 0.75, 0.95, 0.72);
    cyl("gloss", "#22262a", -7.22, d, 0.45, 0.44, 0.03, 0.44, 18).rotation.z = Math.PI / 2;
    cyl("glow", "#9fd0ea", -7.2, d, 0.45, 0.34, 0.03, 0.34, 18).rotation.z = Math.PI / 2;
    box("gloss", "#39a7e8", -7.215, d + 0.16, 0.8, 0.01, 0.07, 0.24);
  }
  for (const [k, d] of [9.9, 10.9, 11.9].entries()) {
    box("metal", k === 1 ? "#2b2f33" : "#cfd5da", -7.55, d, 0, 0.8, 2.0, 0.86);
    box("metal", "#8a9298", -7.13, d - 0.3, 0.9, 0.03, 0.8, 0.03);
    box("gloss", "#22262a", -7.145, d, 0.72, 0.01, 0.02, 0.84);
  }
  block("tech", -A, -7.15, 5.9, 12.4);
  look("tech", -6.4, 7.6, "Watch the washing go round", "Round and round, swish, swish", 1.4);
  // Tables of things to try.
  for (const [i, [a, d]] of [[-2.4, 5.4], [-2.4, 8.8], [1.8, 5.4], [1.8, 8.8]].entries()) {
    box("wood", "#d9b98a", a, d, 0.84, 2.7, 0.06, 1.3);
    for (const s of [-1.2, 1.2]) box("wood", "#c9a676", a + s, d, 0, 0.1, 0.84, 1.1);
    const what = ["phone", "laptop", "tablet", "laptop"][i];
    const n = what === "phone" ? 8 : what === "tablet" ? 6 : 4;
    for (let k = 0; k < n; k++) for (const f of [-1, 1]) G.gadget(what, a - 1.15 + (k + 0.5) * (2.3 / n), d + f * 0.36, 0.9, f, k + i);
    block("tech", a - 1.35, a + 1.35, d - 0.65, d + 0.65);
  }
  G.hang("PHONES", -2.4, 4.6, 2.95, 1.4, high, "-d");
  take("tech", -2.4, 4.2, "a phone", 1.2);
  take("tech", 1.8, 4.2, "a tablet", 1.2);
  take("tech", -0.2, 8.8, "a laptop", 1.2);
  // Headphones and games on the right, and somewhere to play them.
  shelves(7.7, 4.6, 5.2, "-a", 5, 2.2, packets, "#3a4046");
  block("tech", 7.4, A, 1.9, 7.3);
  for (let k = 0; k < 6; k++) {
    const d = 2.4 + k * 0.86;
    cyl("metal", "#8a9298", 7.45, d, 2.0, 0.03, 0.18);
    for (const s of [-0.08, 0.08]) cyl("gloss", COL[k], 7.45, d + s, 2.14, 0.1, 0.04, 0.1, 10).rotation.x = Math.PI / 2;
    box("gloss", COL[k], 7.45, d, 2.28, 0.03, 0.02, 0.18);
  }
  G.hang("GAMES", 6.6, 3.2, 2.95, 1.3, high, "-d");
  take("tech", 6.7, 3.2, "some headphones", 1.3);
  take("tech", 6.7, 5.8, "a video game", 1.3);
  G.tv(0, A - 0.1, 10.4, 1.5, 2.3, "-a");
  box("cloth", "#3a4a6a", 6.2, 10.4, 0, 3.2, 0.015, 2.8);
  for (const [d, c] of [[9.7, "#d8465a"], [11.1, "#3cc88a"]]) {
    ball("cloth", c, 5.7, d, 0.3, 1.0, 0.65);
    ball("cloth", c, 5.4, d, 0.5, 0.7, 0.9);
    spotsOf.tech.push({ a: 5.7, d, r: 1.0, id: "sit", label: "Play the racing game", pose: { a: 5.7, d, yaw: Math.PI / 2 + (d > 10.4 ? 0.28 : -0.28), h: 1.05 }, toast: "Vroom! You're in the lead" });
    block("tech", 5.2, 6.15, d - 0.45, d + 0.45);
  }
  look("tech", -4.6, 5.6, "Say hello to the robot hoover", "Beep beep! Off it goes to clean the floor", 1.6, { hop: 6 });
  let way = 0;
  movers.tech = [
    {
      set: "tech~robot",
      update(m, t, dt) {
        way += dt * (st.hop > 0 ? 0.8 : 0.25);
        m.position.set(X - 4.75 + Math.sin(way) * 0.5, 0, 8.2 + Math.sin(way * 0.5 + 1) * 3.2);
        m.rotation.y = way * 1.3;
      },
    },
  ];
  peopleOf.tech = [{ a: -2.0, d: 6.7, h: Math.PI }, { a: 6.5, d: 4.5, h: Math.PI / 2 }, { a: 0.2, d: D - 1.8, h: 0 }, { a: 1.2, d: 7.4, h: 0 }];

  // ---- Clothes.
  begin("clothes", "floorWood", "#f1ece5", "hall");
  till("clothes", -5.6, 3.2, "brand");
  band("brand");
  shelves(-7.7, 9.0, 5.6, "+a", 5, 2.2, G.folded, "#c9a676", 0.45);
  block("clothes", -A, -7.4, 6.1, 11.9);
  take("clothes", -6.7, 8.8, "a woolly jumper");
  for (const [k, [a, d, l]] of [[-3.6, 7.2, 0], [-3.6, 10.4, 0.3], [-0.6, 5.4, 0.35], [-0.6, 8.6, 0], [2.4, 5.4, 0], [2.4, 8.6, 0.3]].entries()) {
    G.rail(a, d, 2.4, false, k * 3, l);
    block("clothes", a - 0.4, a + 0.4, d - 1.3, d + 1.3);
  }
  G.hang("SHIRTS", -0.6, 4.0, 2.95, 1.4, high, "-d");
  G.hang("SALE", 2.4, 4.0, 2.95, 1.3, high, "-d");
  G.hang("NEW IN", -3.6, 5.8, 2.95, 1.4, high, "-d");
  take("clothes", 0.9, 5.6, "a T-shirt", 1.2);
  take("clothes", 0.9, 8.8, "a pair of jeans", 1.2);
  take("clothes", -2.1, 9.4, "a raincoat", 1.2);
  // Shoes and bags along the right, dummies in the window.
  K.faces = [-1, 0];
  shelves(7.7, 5.6, 5.2, "-a", 5, 2.2, (h, a, d, alongA, len, k) => {
    if (k < 3) return G.shoes(h, a, d, alongA, len, k);
    row(0.5, h, a, d, alongA, len, (x, z, y, s) => {
      const c = CLOTH[(k * 2 + Math.round(s * 4) + 40) % CLOTH.length];
      box("cloth", c, x, z, y, 0.14, 0.2, 0.3);
      for (const q of [-0.08, 0.08]) box("cloth", c, x, z + q, y + 0.2, 0.02, 0.1, 0.02);
      box("cloth", c, x, z, y + 0.29, 0.02, 0.02, 0.18);
    });
  }, "#c9a676", 0.45);
  block("clothes", 7.4, A, 2.9, 8.3);
  G.hang("SHOES", 6.6, 3.2, 2.95, 1.3, high, "-d");
  take("clothes", 6.7, 4.6, "some new shoes", 1.3);
  take("clothes", 6.7, 7.2, "a school bag", 1.3);
  for (const [k, [a, d, t, l]] of [[3.0, 1.2, "#d8465a", "#2f4a78"], [4.2, 1.1, "#e8b04a", "#2b2f36"], [5.4, 1.2, "#3a7d5a", "#c9b48a"], [-3.2, 1.2, "#2f5f9e", "#e9e4da"]].entries()) G.dummy("clothes", a, d, t, l, k);
  // The hat stand, the mirror, and the fitting rooms at the back.
  cyl("wood", "#5a4636", 5.0, 9.6, 0, 0.6, 0.06);
  cyl("wood", "#5a4636", 5.0, 9.6, 0.06, 0.07, 1.7);
  for (let k = 0; k < 8; k++) {
    const t = k * 2.1;
    const x = 5.0 + Math.cos(t) * 0.28;
    const z = 9.6 + Math.sin(t) * 0.28;
    const h = 0.75 + Math.floor(k / 2) * 0.32;
    cyl("cloth", CLOTH[k], x, z, h, 0.36, 0.025, 0.36, 14);
    ball("cloth", CLOTH[k], x, z, h + 0.04, 0.22, 0.9);
  }
  block("clothes", 4.6, 5.4, 9.2, 10.0);
  look("clothes", 5.0, 8.7, "Try on a hat", "That one really suits you!", 1.1);
  take("clothes", 5.0, 10.6, "a hat", 0.9);
  box("wood", "#8a6440", 7.6, 10.6, 0, 0.12, 2.1, 1.1);
  box("metal", "#dfe8ee", 7.53, 10.6, 0.15, 0.02, 1.85, 0.95);
  look("clothes", 6.6, 10.6, "Look in the mirror", "Looking good!", 1.0);
  for (let k = 0; k < 5; k++) {
    const a = -3.2 + k * 1.5;
    if (k < 4) {
      for (let i = 0; i < 10; i++) cyl("cloth", k % 2 ? "#7a4a6a" : "#8a3f4a", a + 0.12 + i * 0.139, D - 1.5 + (i % 2) * 0.03, 0.1, 0.13, 2.1, 0.11, 6);
      box("metal", "#b9c0c6", a + 0.75, D - 1.5, 2.2, 1.5, 0.035, 0.035);
    }
    box("paint", "#e6ddd2", a, D - 0.75, 0, 0.08, 2.4, 1.5);
  }
  block("clothes", -3.3, 2.9, D - 1.6, D);
  G.hang("FITTING ROOMS", -0.2, D - 1.75, 2.85, 2.0, high, "-d");
  look("clothes", 0.2, D - 2.2, "Try your clothes on", "A perfect fit!", 1.4);
  G.baskets("clothes", 2.2, 0.9);
  box("cloth", "#8a3f4a", -0.2, 7.0, 0, 2.2, 0.012, 1.0);
  plant(-7.2, 5.2, 1.1);
  block("clothes", -7.6, -6.8, 4.9, 5.6);
  peopleOf.clothes = [{ a: 1.0, d: 6.6, h: -Math.PI / 2 }, { a: -2.2, d: 7.6, h: -Math.PI / 2 }, { a: 6.4, d: 5.8, h: Math.PI / 2 }, { a: 3.6, d: 9.2, h: 1.2 }];
  return movers;
}

// What moves in them, each made at the middle of the world (see hallMovers).
export function newMovers({ K }) {
  const { box, cyl, ball } = K;
  // A burger, chips and a drink on a tray.
  K.use("burger~meal", 0);
  box("gloss", "#7a5236", 0, 0, 0, 0.3, 0.015, 0.42);
  ball("cloth", "#d99a4a", 0, -0.08, 0.05, 0.15, 0.5);
  cyl("cloth", "#5aa548", 0, -0.08, 0.055, 0.155, 0.012, 0.155, 12);
  cyl("cloth", "#f2c94c", 0, -0.08, 0.067, 0.15, 0.008, 0.15, 4);
  cyl("cloth", "#5a3018", 0, -0.08, 0.075, 0.145, 0.022, 0.145, 12);
  ball("cloth", "#e0a552", 0, -0.08, 0.105, 0.15, 0.75);
  for (let k = 0; k < 7; k++) ball("cloth", "#f6ecd0", Math.cos(k * 2.2) * 0.04, -0.08 + Math.sin(k * 2.2) * 0.04, 0.155, 0.012);
  box("cloth", "#d8342b", 0.02, 0.08, 0.015, 0.06, 0.09, 0.1);
  for (let k = 0; k < 10; k++) box("cloth", k % 2 ? "#f2c45a" : "#e8b04a", 0.005 + (k % 2) * 0.03, 0.045 + k * 0.008, 0.08, 0.012, 0.06 + (k % 3) * 0.012, 0.012);
  cyl("cloth", "#f4f4f0", 0.06, 0.17, 0.015, 0.06, 0.14, 0.08, 12);
  cyl("gloss", "#d8342b", 0.07, 0.17, 0.15, 0.01, 0.09, 0.01, 6);
  K.use("sports~ball", 0);
  ball("gloss", "#e07b3c", 0, 0, 0, 0.26);
  box("gloss", "#2a1a10", 0, 0, -0.131, 0.012, 0.262, 0.012);
  K.use("tech~robot", 0);
  cyl("gloss", "#2b2f33", 0, 0, 0.02, 0.36, 0.08, 0.36, 22);
  cyl("gloss", "#e9ecee", 0, 0, 0.1, 0.3, 0.012, 0.3, 22);
  cyl("glow", "#3cc88a", 0, 0.1, 0.112, 0.04, 0.01, 0.04, 10);
}
