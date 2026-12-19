// The pictures of what grows in the woods (undergrowth.js), drawn on one
// canvas, 1024 pixels square; farmPictures.js makes a texture of it.

// Where each is: [x0, y0, x1, y1] in pixels, y down.
export const WILD = {
  bushA: [0, 0, 400, 384],
  bushB: [400, 0, 800, 384],
  foxglove: [800, 0, 896, 384],
  bark: [0, 768, 512, 1024],
  rings: [512, 768, 768, 1024],
  sapling: [0, 384, 280, 768],
  bramble: [280, 384, 760, 640],
  fern: [280, 640, 760, 768],
};

const oval = (c, x, y, rx, ry, turn, colour) => {
  c.fillStyle = colour;
  c.beginPath();
  c.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2);
  c.fill();
};
const stem = (c, pts, width, colour) => {
  c.strokeStyle = colour;
  c.lineWidth = width;
  c.lineCap = "round";
  c.beginPath();
  c.moveTo(...pts[0]);
  c.quadraticCurveTo(...pts[1], ...pts[2]);
  c.stroke();
};
// A pointed leaf from (x, y), `len` long.
const leaf = (c, x, y, len, wide, a, colour) => {
  const [dx, dy] = [Math.cos(a), Math.sin(a)];
  c.fillStyle = colour;
  c.beginPath();
  c.moveTo(x, y);
  c.quadraticCurveTo(x + dx * len * 0.4 - dy * wide, y + dy * len * 0.4 + dx * wide, x + dx * len, y + dy * len);
  c.quadraticCurveTo(x + dx * len * 0.4 + dy * wide, y + dy * len * 0.4 - dx * wide, x, y);
  c.fill();
};

// A tall bush: stems fanning up, sprays of leaves all over, dark inside and
// low down. `spots`: what else is on it (berries or blossom).
function bush(c, rand, [x0, y0, x1, y1], hue, spots) {
  const [w, h] = [x1 - x0, y1 - y0];
  const cx = (x0 + x1) / 2;
  const lumps = [];
  for (let k = 0; k < 17; k++) {
    const t = rand();
    const r = h * (0.12 + rand() * 0.07);
    const wide = w * 0.36 * Math.sin(Math.PI * (0.22 + t * 0.64));
    lumps.push([cx + (rand() * 2 - 1) * wide, y1 - h * 0.1 - t * h * 0.68, r * 1.15, r]);
  }
  for (const [lx, ly] of lumps) stem(c, [[cx + (rand() - 0.5) * 40, y1], [cx + (lx - cx) * 0.3, (ly + y1) / 2], [lx, ly]], 4 + rand() * 4, "hsl(34, 26%, 17%)");
  const n = 2600;
  for (let i = 0; i < n; i++) {
    const [lx, ly, rx, ry] = lumps[Math.floor(rand() * lumps.length)];
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * 1.08;
    const [x, y] = [lx + Math.cos(a) * r * rx, Math.min(y1 - 6, ly + Math.sin(a) * r * ry)];
    // (Each lump is lighter at its top, and later leaves lie over earlier ones.)
    const light = 9 + (1 - (y - y0) / h) * 12 + Math.max(0, -Math.sin(a) * r) * 9 + (i / n) * 5 + rand() * 6;
    leaf(c, x, y, 13 + rand() * 12, 5 + rand() * 4, rand() * Math.PI * 2, `hsl(${hue + rand() * 24}, ${34 + rand() * 16}%, ${light}%)`);
  }
  for (let i = 0; i < spots.n; i++) {
    const [lx, ly, rx, ry] = lumps[Math.floor(rand() * lumps.length)];
    const [x, y] = [lx + (rand() * 2 - 1) * rx * 0.8, ly + (rand() * 2 - 1) * ry * 0.8];
    for (let k = 0; k < spots.bunch; k++) oval(c, x + (rand() - 0.5) * spots.wide, y + (rand() - 0.5) * spots.wide * 0.6, spots.r, spots.r, 0, spots.colours[Math.floor(rand() * spots.colours.length)]);
  }
}

// A fern's frond lying along the strip, stem from left to right.
function fern(c, rand, [x0, y0, x1, y1]) {
  const cy = (y0 + y1) / 2;
  const len = x1 - x0 - 10;
  stem(c, [[x0, cy], [x0 + len / 2, cy - 2], [x1 - 6, cy]], 4, "hsl(72, 36%, 22%)");
  for (let s = 26; s < len; s += 10) {
    const t = s / len;
    const long = 61 * Math.pow(1 - t, 0.75) * Math.min(1, 0.35 + t * 5);
    for (const side of [-1, 1]) {
      const a = side * (1.22 - t * 0.35);
      const [x, light] = [x0 + s, 22 + rand() * 10 + t * 6];
      leaf(c, x, cy, long, 6.5, a, `hsl(${88 + rand() * 12}, 46%, ${light}%)`);
      for (let q = 0.25; q < 0.9; q += 0.16) for (const e of [-1, 1]) leaf(c, x + Math.cos(a) * long * q, cy + Math.sin(a) * long * q, 10 * (1 - q) + 4, 3, a + e * 0.8, `hsl(${88 + rand() * 12}, 46%, ${light + 4}%)`);
    }
  }
}

function foxglove(c, rand, [x0, y0, x1, y1]) {
  const cx = (x0 + x1) / 2;
  stem(c, [[cx, y1], [cx + 4, (y0 + y1) / 2], [cx, y0 + 12]], 5, "hsl(90, 34%, 28%)");
  for (let k = 0; k < 9; k++) leaf(c, cx, y1 - 8 - k * 11, 44 - k * 2, 10, (k % 2 ? Math.PI + 0.5 : -0.5) + (rand() - 0.5) * 0.4, `hsl(${88 + rand() * 12}, 36%, ${22 + rand() * 9}%)`);
  for (let y = y0 + 22; y < y1 - 150; y += 12) {
    const t = (y - y0) / (y1 - y0);
    const side = rand() < 0.5 ? -1 : 1;
    const size = 6 + t * 16;
    const [bx, by] = [cx + side * (7 + size * 0.5), y + size * 0.5];
    oval(c, bx, by, size * 0.62, size * 0.9, side * -0.5, `hsl(${304 + rand() * 16}, 56%, ${46 + rand() * 12}%)`);
    oval(c, bx + side * size * 0.28, by + size * 0.62, size * 0.42, size * 0.26, side * -0.5, "hsl(312, 45%, 76%)");
  }
}

// Long thorny canes arching over, leaves in threes, flowers and blackberries.
function bramble(c, rand, [x0, y0, x1, y1]) {
  const [w, h] = [x1 - x0, y1 - y0];
  for (let k = 0; k < 24; k++) {
    const from = x0 + w * (0.2 + rand() * 0.6);
    const to = Math.max(x0 + 24, Math.min(x1 - 24, from + (rand() - 0.5) * w * 0.8));
    const top = y0 + 8 + rand() * h * 0.5;
    const end = y0 + h * (0.4 + rand() * 0.5);
    const mid = [(from + to) / 2, top - h * 0.12];
    stem(c, [[from, y1], mid, [to, end]], 3.5, `hsl(${350 + rand() * 20}, 28%, 24%)`);
    for (let t = 0.15; t < 1; t += 0.085) {
      const u = 1 - t;
      const x = u * u * from + 2 * u * t * mid[0] + t * t * to;
      const y = u * u * y1 + 2 * u * t * mid[1] + t * t * end;
      const a = rand() * Math.PI * 2;
      const light = 14 + (1 - (y - y0) / h) * 12 + rand() * 8;
      for (const e of [-0.9, 0, 0.9]) leaf(c, x, Math.min(y, y1 - 8), 20 + rand() * 9, 9, a + e, `hsl(${92 + rand() * 22}, 36%, ${light}%)`);
      if (rand() < 0.1) for (let q = 0; q < 6; q++) oval(c, x + (rand() - 0.5) * 10, y + (rand() - 0.5) * 10, 4, 4, 0, rand() < 0.6 ? "#221327" : "#9d1f34");
      else if (rand() < 0.06) for (let q = 0; q < 5; q++) oval(c, x + Math.cos(q * 1.26) * 6, y + Math.sin(q * 1.26) * 6, 4.4, 4.4, 0, "#f2e6ee");
    }
  }
}

// A young birch: a thin pale trunk, branches reaching up, small bright leaves.
function sapling(c, rand, [x0, y0, x1, y1]) {
  const [w, h] = [x1 - x0, y1 - y0];
  const cx = (x0 + x1) / 2;
  stem(c, [[cx - 3, y1], [cx + 5, (y0 + y1) / 2], [cx, y0 + 18]], 7, "hsl(40, 14%, 62%)");
  for (let k = 0; k < 16; k++) oval(c, cx + (rand() - 0.5) * 4, y1 - rand() * h * 0.7, 3, 1.2, 0, "hsl(30, 12%, 22%)");
  const tips = [];
  for (let k = 0; k < 26; k++) {
    const t = 0.24 + (k / 26) * 0.72;
    const y = y1 - h * t;
    const side = k % 2 ? 1 : -1;
    const long = w * 0.43 * Math.sin(Math.PI * Math.min(1, 0.22 + t * 0.72)) * (0.75 + rand() * 0.35);
    const end = [cx + side * long, Math.max(y0 + 12, y - long * (0.35 + rand() * 0.35))];
    stem(c, [[cx, y], [cx + side * long * 0.5, y - 6], end], 2.4, "hsl(30, 18%, 26%)");
    for (let q = 0.2; q <= 1.02; q += 0.1) tips.push([cx + (end[0] - cx) * q, y + (end[1] - y) * q]);
  }
  for (const [x, y] of tips) {
    for (let k = 0; k < 8; k++) {
      const light = 22 + (1 - (y - y0) / h) * 12 + rand() * 12;
      leaf(c, x + (rand() - 0.5) * 26, Math.max(y0 + 4, y + (rand() - 0.5) * 24), 10 + rand() * 6, 4.5, rand() * Math.PI * 2, `hsl(${76 + rand() * 22}, ${42 + rand() * 14}%, ${light}%)`);
    }
  }
}

// Bark, its top edge thick with moss (undergrowth.js puts that on top).
function bark(c, rand, [x0, y0, x1, y1]) {
  c.fillStyle = "hsl(28, 22%, 20%)";
  c.fillRect(x0, y0, x1 - x0, y1 - y0);
  for (let i = 0; i < 900; i++) {
    const [x, y] = [x0 + rand() * (x1 - x0), y0 + rand() * (y1 - y0)];
    c.fillStyle = `hsl(${24 + rand() * 14}, ${16 + rand() * 14}%, ${11 + rand() * 24}%)`;
    c.fillRect(x, y, 18 + rand() * 46, 1.5 + rand() * 4);
  }
  for (let i = 0; i < 2600; i++) {
    const t = Math.pow(rand(), 1.8) * 0.5;
    oval(c, x0 + rand() * (x1 - x0), y0 + t * (y1 - y0), 3 + rand() * 4, 2 + rand() * 2, rand() * 3, `hsl(${74 + rand() * 18}, ${44 + rand() * 12}%, ${18 + rand() * 16}%)`);
  }
}

function rings(c, rand, [x0, y0, x1, y1]) {
  c.fillStyle = "hsl(34, 36%, 46%)";
  c.fillRect(x0, y0, x1 - x0, y1 - y0);
  const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
  for (let r = 8; r < 126; r += 6 + rand() * 5) {
    c.strokeStyle = `hsl(30, 34%, ${26 + rand() * 12}%)`;
    c.lineWidth = r > 112 ? 12 : 2;
    c.beginPath();
    c.arc(cx, cy, r, 0, Math.PI * 2);
    c.stroke();
  }
}

export function drawWild(c, rand) {
  const each = (cell, draw) => {
    c.save();
    c.beginPath();
    c.rect(cell[0], cell[1], cell[2] - cell[0], cell[3] - cell[1]);
    c.clip();
    draw(c, rand, cell);
    c.restore();
  };
  each(WILD.bushA, (...a) => bush(...a, 78, { n: 30, bunch: 4, wide: 16, r: 2.7, colours: ["#b3201c", "#c9352a"] })); // hawthorn in berry
  each(WILD.bushB, (...a) => bush(...a, 92, { n: 24, bunch: 26, wide: 40, r: 3, colours: ["#f4f1de", "#fffdf2", "#e9e4c4"] })); // elder in flower
  each(WILD.foxglove, foxglove);
  each(WILD.sapling, sapling);
  each(WILD.bramble, bramble);
  each(WILD.fern, fern);
  each(WILD.bark, bark);
  each(WILD.rings, rings);
}
