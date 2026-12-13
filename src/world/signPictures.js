import { DynamicTexture, Texture } from "@babylonjs/core";
import { PICTURES } from "../pictureSize.js";

// The one picture all the road signs share (roadSigns.js): words and little
// pictures, and patches of plain colour for the boards themselves.
const W = 1024;
const STRIP_W = W / 3; // words: three to a row...
const STRIP_H = 44;
const CELL = 128; // ...then the little pictures, eight to a row
const FONT = "Segoe UI, Helvetica Neue, Helvetica, Arial, sans-serif";

// The boards' colours, each a patch 32 pixels square.
const COLOURS = {
  white: "#f4f4f1",
  black: "#141414",
  red: "#c1121c",
  yellow: "#f5c400",
  green: "#00683a", // Britain's main roads
  usGreen: "#00694e",
  blue: "#0a4aa0",
  navy: "#123e74", // Egypt
  brown: "#68391c", // sights
  metal: "#8d9296",
  dark: "#4c5054",
};

// Little pictures, each drawn in a square 128 across.
const PICTURES_OF = {
  arrow(c) {
    c.fillStyle = "#fff";
    poly(c, [[64, 8], [106, 56], [78, 52], [78, 120], [50, 120], [50, 52], [22, 56]]);
  },
  chevronWhite: (c) => chevron(c, "#fff"),
  chevronBlack: (c) => chevron(c, "#141414"),
  bend(c) {
    c.strokeStyle = c.fillStyle = "#141414";
    c.lineWidth = 17;
    c.lineCap = "butt";
    c.beginPath();
    c.moveTo(44, 118);
    c.lineTo(44, 76);
    c.quadraticCurveTo(44, 50, 70, 50);
    c.stroke();
    poly(c, [[66, 22], [104, 50], [66, 78]]);
  },
  ring(c) {
    // Three arrows chasing each other round.
    c.strokeStyle = c.fillStyle = "#141414";
    chase(c, 33, 12, 15);
  },
  camel(c) {
    c.fillStyle = "#141414";
    poly(c, [
      [10, 34], [13, 25], [24, 21], [32, 25], [34, 34], [33, 50], [38, 60], [48, 60], [56, 44], [66, 28], [78, 34], [88, 52], [100, 56], [110, 64], [112, 84],
      [107, 84], [104, 72], [100, 80], [102, 98], [99, 118], [92, 118], [94, 98], [88, 84], [84, 98], [85, 118], [78, 118], [76, 96], [74, 82], [54, 82],
      [54, 98], [52, 118], [45, 118], [47, 98], [44, 84], [40, 98], [40, 118], [33, 118], [33, 96], [34, 80], [24, 66], [22, 44], [18, 38],
    ]);
  },
  deer(c) {
    // Leaping.
    c.fillStyle = "#141414";
    poly(c, [
      [16, 44], [22, 34], [32, 30], [40, 34], [46, 48], [58, 56], [82, 56], [98, 50], [108, 40], [112, 46], [106, 60], [112, 78], [122, 96], [117, 100], [104, 84],
      [94, 76], [98, 92], [114, 108], [109, 113], [90, 98], [80, 78], [58, 80], [44, 82], [34, 96], [16, 100], [15, 93], [29, 89], [34, 78], [22, 84], [8, 80], [9, 74],
      [22, 75], [32, 64], [31, 48], [20, 50],
    ]);
    c.strokeStyle = "#141414";
    c.lineWidth = 5;
    c.lineCap = c.lineJoin = "round";
    for (const line of [[[36, 32], [44, 18], [42, 6]], [[43, 19], [54, 10]], [[34, 31], [32, 16], [24, 8]], [[32, 17], [38, 6]]]) {
      c.beginPath();
      line.forEach((p) => c.lineTo(...p));
      c.stroke();
    }
  },
  hill(c) {
    // A lorry on a slope.
    c.fillStyle = "#141414";
    poly(c, [[2, 122], [126, 122], [126, 70]]);
    c.save();
    c.translate(58, 74);
    c.rotate(-Math.atan2(52, 124));
    c.fillRect(-46, -40, 54, 40);
    poly(c, [[12, 0], [12, -30], [28, -30], [38, -14], [38, 0]]);
    for (const x of [-32, -8, 26]) {
      c.fillStyle = "#f4f4f1";
      c.beginPath();
      c.arc(x, 3, 11, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = "#141414";
      c.beginPath();
      c.arc(x, 3, 8, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  },
  rocks(c) {
    c.fillStyle = "#141414";
    poly(c, [[10, 118], [10, 14], [34, 20], [42, 44], [56, 60], [58, 84], [74, 98], [78, 118]]);
    for (const [x, y, r] of [[62, 30, 9], [84, 56, 12], [100, 92, 10], [72, 78, 6], [52, 20, 5]]) {
      poly(c, Array.from({ length: 6 }, (_, k) => [x + Math.cos(k * 1.05 + x) * r * (k % 2 ? 1 : 0.8), y + Math.sin(k * 1.05 + x) * r]));
    }
  },
  motorway(c) {
    // Two carriageways under a bridge.
    c.fillStyle = "#fff";
    poly(c, [[28, 118], [50, 10], [60, 10], [56, 118]]);
    poly(c, [[72, 118], [68, 10], [78, 10], [100, 118]]);
    c.fillStyle = "#0a4aa0";
    c.fillRect(8, 36, 112, 26);
    c.fillStyle = "#fff";
    c.fillRect(8, 41, 112, 15);
    c.fillRect(16, 56, 8, 14);
    c.fillRect(104, 56, 8, 14);
  },
  plane(c) {
    c.fillStyle = "#fff";
    poly(c, [[64, 4], [71, 16], [72, 44], [120, 74], [120, 86], [72, 70], [70, 100], [86, 112], [86, 120], [64, 113], [42, 120], [42, 112], [58, 100], [56, 70], [8, 86], [8, 74], [56, 44], [57, 16]]);
  },
};

const WHITE = new Set(["arrow", "chevronWhite", "motorway", "plane"]);

function poly(c, points) {
  c.beginPath();
  points.forEach((p) => c.lineTo(...p));
  c.closePath();
  c.fill();
}

function chevron(c, colour) {
  c.fillStyle = colour;
  poly(c, [[26, 6], [66, 6], [106, 64], [66, 122], [26, 122], [66, 64]]);
}

// (Clockwise, as they go round in Britain.)
function chase(c, r, width, head) {
  c.lineWidth = width;
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2 - Math.PI / 2;
    c.beginPath();
    c.arc(64, 64, r, a, a + 1.25);
    c.stroke();
    c.save();
    c.translate(64 + Math.cos(a + 1.25) * r, 64 + Math.sin(a + 1.25) * r);
    c.rotate(a + 1.25 + Math.PI / 2);
    poly(c, [[-2, -head], [head * 1.25, 0], [-2, head]]);
    c.restore();
  }
}

// `words`: [text, colour] to draw. Gives back:
//   texture; word(text, colour) and picture(name): where each is, as
//   { u0, v0, u1, v1, aspect (its width over its height) }; colour(name): the
//   [u, v] of a board's colour.
export function signPictures(scene, words) {
  const rows = Math.ceil(words.length / 3);
  const top = rows * STRIP_H; // where the little pictures start
  const H = Math.ceil((top + CELL * 2 + 40) / 128) * 128;
  const K = PICTURES >= 1 ? 1 : 0.625;
  const texture = new DynamicTexture("roadSigns", { width: W * K, height: H * K }, scene, true, Texture.TRILINEAR_SAMPLINGMODE);
  texture.hasAlpha = true;
  texture.anisotropicFilteringLevel = 4;
  const c = texture.getContext();
  c.setTransform(K, 0, 0, K, 0, 0);
  const box = (x0, y0, x1, y1) => ({ u0: x0 / W, u1: x1 / W, v0: 1 - y1 / H, v1: 1 - y0 / H, aspect: (x1 - x0) / (y1 - y0) });

  // (The clear parts are white too, just see-through, or the small pictures
  // seen from far off would have dark edges.)
  const whiten = (x, y, w, h) => {
    c.fillStyle = "rgba(255, 255, 255, 0.012)";
    c.fillRect(x, y, w, h);
  };

  const placed = new Map();
  const write = (text, colour, i) => {
    const x = (i % 3) * STRIP_W;
    const y = Math.floor(i / 3) * STRIP_H;
    whiten(x, y, STRIP_W, STRIP_H);
    c.fillStyle = colour;
    c.textAlign = "left";
    c.textBaseline = "middle";
    let size = 36;
    do c.font = `600 ${size}px ${FONT}`;
    while (c.measureText(text).width > STRIP_W - 10 && (size -= 1) > 16);
    c.fillText(text, x + 4, y + STRIP_H / 2 + 1);
    placed.set(`${text} ${colour}`, box(x, y, x + Math.min(STRIP_W, c.measureText(text).width + 8), y + STRIP_H));
  };
  words.forEach(([text, colour], i) => write(text, colour, i));

  const pictures = {};
  Object.entries(PICTURES_OF).forEach(([name, draw], i) => {
    const x = (i % 8) * CELL;
    const y = top + Math.floor(i / 8) * CELL;
    if (WHITE.has(name)) whiten(x, y, CELL, CELL);
    c.save();
    c.translate(x, y);
    draw(c);
    c.restore();
    pictures[name] = box(x + 1, y + 1, x + CELL - 1, y + CELL - 1);
  });
  const patches = {};
  Object.entries(COLOURS).forEach(([name, colour], i) => {
    const y = H - 36;
    c.fillStyle = colour;
    c.fillRect(i * 36, y, 36, 36);
    patches[name] = [(i * 36 + 18) / W, 1 - (y + 18) / H];
  });
  texture.update();

  return {
    texture,
    word: (text, colour) => placed.get(`${text} ${colour}`),
    picture: (name) => pictures[name],
    colour: (name) => patches[name],
  };
}
