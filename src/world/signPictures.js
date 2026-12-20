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
  wind(c) {
    // A windsock, blown out flat.
    c.fillStyle = "#141414";
    c.fillRect(18, 14, 7, 106);
    for (let k = 0; k < 4; k++) if (k % 2 === 0 || k === 3) poly(c, [[28 + k * 23, 22 + k * 3], [49 + k * 23, 25 + k * 3], [49 + k * 23, 55 - k * 3], [28 + k * 23, 58 - k * 3]]);
    c.strokeStyle = "#141414";
    c.lineWidth = 4;
    c.strokeRect(28, 23, 90, 33);
  },
  side(c) {
    // A road, and another off it to the right.
    c.fillStyle = "#141414";
    c.fillRect(44, 12, 22, 108);
    c.fillRect(60, 58, 48, 13);
  },
  children(c) {
    c.fillStyle = "#141414";
    for (const [x, s] of [[42, 1], [88, 0.82]]) {
      c.save();
      c.translate(x, 120);
      c.scale(s, s);
      c.beginPath();
      c.arc(0, -96, 11, 0, 7);
      c.fill();
      poly(c, [[-11, -82], [11, -82], [13, -44], [-13, -44]]);
      c.strokeStyle = "#141414";
      c.lineWidth = 9;
      c.lineCap = "round";
      for (const l of [[[-6, -44], [-18, -22], [-14, 0]], [[6, -44], [12, -22], [24, -4]], [[-9, -78], [-25, -60]], [[9, -78], [27, -64]]]) {
        c.beginPath();
        l.forEach((p) => c.lineTo(...p));
        c.stroke();
      }
      c.restore();
    }
  },
  tractor(c) {
    c.fillStyle = "#141414";
    poly(c, [[24, 60], [34, 22], [74, 22], [78, 54], [112, 56], [112, 88], [24, 88]]);
    c.fillRect(94, 30, 6, 28);
    for (const [x, y, r] of [[40, 88, 30], [102, 100, 18]]) {
      c.fillStyle = "#f4f4f1";
      c.beginPath();
      c.arc(x, y, r + 4, 0, 7);
      c.fill();
      c.fillStyle = "#141414";
      c.beginPath();
      c.arc(x, y, r, 0, 7);
      c.fill();
      c.fillStyle = "#f4f4f1";
      c.beginPath();
      c.arc(x, y, r * 0.4, 0, 7);
      c.fill();
    }
    poly(c, [[42, 30], [66, 30], [69, 52], [38, 52]]);
  },
  tree(c) {
    c.fillStyle = "#fff";
    c.fillRect(57, 96, 14, 24);
    for (const [y, w] of [[8, 24], [34, 34], [60, 44]]) poly(c, [[64, y], [64 - w, y + 40], [64 + w, y + 40]]);
  },
  paw(c) {
    c.fillStyle = "#fff";
    for (const [x, y, rx, ry] of [[64, 84, 28, 24], [28, 56, 12, 16], [50, 34, 12, 17], [80, 34, 12, 17], [102, 56, 12, 16]]) {
      c.beginPath();
      c.ellipse(x, y, rx, ry, 0, 0, 7);
      c.fill();
    }
  },
  // (A big wheel, for the funfairs and shows.)
  fair(c) {
    c.strokeStyle = c.fillStyle = "#fff";
    c.lineWidth = 8;
    c.beginPath();
    c.arc(64, 54, 38, 0, 7);
    c.stroke();
    c.lineWidth = 5;
    for (let i = 0; i < 8; i++) {
      const [x, y] = [64 + Math.cos((i / 8) * Math.PI * 2) * 38, 54 + Math.sin((i / 8) * Math.PI * 2) * 38];
      c.beginPath();
      c.moveTo(64, 54);
      c.lineTo(x, y);
      c.stroke();
      c.beginPath();
      c.arc(x, y, 9, 0, 7);
      c.fill();
    }
    c.lineWidth = 8;
    c.beginPath();
    c.moveTo(34, 122);
    c.lineTo(64, 54);
    c.lineTo(94, 122);
    c.stroke();
  },
  parking(c) {
    c.fillStyle = "#fff";
    c.font = `800 128px ${FONT}`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText("P", 64, 70);
  },
  pump(c) {
    c.fillStyle = "#fff";
    c.fillRect(26, 14, 52, 100);
    c.fillRect(18, 110, 68, 10);
    c.clearRect(36, 26, 32, 28);
    c.strokeStyle = "#fff";
    c.lineWidth = 8;
    c.beginPath();
    c.moveTo(78, 64);
    c.lineTo(94, 70);
    c.lineTo(94, 100);
    c.quadraticCurveTo(104, 112, 112, 100);
    c.lineTo(112, 46);
    c.lineTo(94, 26);
    c.stroke();
  },
  trolley(c) {
    c.strokeStyle = c.fillStyle = "#fff";
    c.lineWidth = 9;
    c.lineJoin = c.lineCap = "round";
    c.beginPath();
    for (const p of [[8, 20], [26, 20], [44, 84], [104, 84]]) c.lineTo(...p);
    c.stroke();
    poly(c, [[33, 34], [116, 34], [104, 72], [43, 72]]);
    for (const x of [52, 96]) {
      c.beginPath();
      c.arc(x, 106, 10, 0, 7);
      c.fill();
    }
  },
  track(c) {
    c.strokeStyle = "#fff";
    c.lineWidth = 12;
    for (const r of [0, 20]) {
      c.beginPath();
      c.ellipse(64, 64, 54 - r, 38 - r, 0, 0, 7);
      c.stroke();
    }
  },
  plane(c) {
    c.fillStyle = "#fff";
    poly(c, [[64, 4], [71, 16], [72, 44], [120, 74], [120, 86], [72, 70], [70, 100], [86, 112], [86, 120], [64, 113], [42, 120], [42, 112], [58, 100], [56, 70], [8, 86], [8, 74], [56, 44], [57, 16]]);
  },
};

const WHITE = new Set(["arrow", "chevronWhite", "motorway", "plane", "tree", "paw", "fair", "parking", "pump", "trolley", "track"]);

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
  const H = Math.ceil((top + CELL * Math.ceil(Object.keys(PICTURES_OF).length / 8) + 40) / 128) * 128;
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
