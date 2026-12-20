import { BLACK, BLUE, CREAM, GREEN, Kit, ORANGE, PARTY, PINK, PURPLE, RED, SKY, STEEL, WHITE, WOOD, YELLOW } from "./eventKit.js";

// The floats of the street parade (eventLife.js): each a decorated lorry bed
// with something big on it, front along +z, its middle over (0, 0, 0). Drawn
// as a kind of vehicle by the traffic, so each is one mesh.

export const FLOAT = { length: 9.4, halfWidth: 1.45 };
const TOP = 1.15; // the bed
const round = (i, n) => (i / n) * Math.PI * 2;
const stripes = (a, b, every = 1) => (i) => (Math.floor(i / every) % 2 ? a : b);

function bed(skirt, trim) {
  const k = new Kit();
  k.box(0, 0.62, 0, 1.45, 0.5, 4.7, skirt);
  k.box(0, TOP - 0.02, 0, 1.5, 0.05, 4.75, trim);
  // A scalloped edge and a row of lamps all round.
  for (const s of [-1, 1]) {
    for (let i = 0; i < 16; i++) k.ball(s * 1.46, 0.95, -4.4 + i * 0.587, 0.05, 0.2, 0.28, i % 2 ? trim : WHITE, 7, 5);
    for (let i = 0; i < 12; i++) k.ball(s * 1.52, 0.45, -4.3 + i * 0.78, 0.07, 0.1, 0.1, YELLOW, 6, 4);
  }
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) k.ball(-1.16 + i * 0.58, 0.95, s * 4.71, 0.28, 0.2, 0.05, i % 2 ? trim : WHITE, 7, 5);
  for (const s of [-1, 1]) for (const z of [-3, 3]) k.wheel(s * 1.28, 0.4, z, 0.4, 0.12, BLACK, STEEL, 12);
  return k;
}

// Someone waving.
function waver(k, x, y, z, coat, skin, left) {
  k.drum(x, z, y, y + 0.75, 0.15, 0.13, BLUE, 8, false);
  k.ball(x, y + 1.02, z, 0.2, 0.34, 0.16, coat, 8, 6);
  k.ball(x, y + 1.52, z, 0.13, 0.16, 0.14, skin, 8, 6);
  k.ball(x, y + 1.62, z - 0.02, 0.15, 0.1, 0.15, BLACK, 8, 5);
  const s = left ? -1 : 1;
  k.tube([x + s * 0.17, y + 1.22, z], [x + s * 0.42, y + 1.78, z], 0.05, coat, 5);
  k.ball(x + s * 0.43, y + 1.84, z, 0.06, 0.07, 0.06, skin, 5, 4);
  k.tube([x - s * 0.17, y + 1.2, z], [x - s * 0.28, y + 0.82, z + 0.04], 0.05, coat, 5);
}
const SKIN = [[0.62, 0.36, 0.24], [0.42, 0.22, 0.13], [0.2, 0.1, 0.06]];
const crowd = (k, spots) => spots.forEach(([x, z], i) => waver(k, x, TOP, z, PARTY[(i * 3 + 1) % 7], SKIN[i % 3], x < 0));

function banner() {
  const k = bed(PURPLE, YELLOW);
  // Its name up high, facing the front and the back.
  for (const s of [-1, 1]) k.drum(s * 1.35, 2.6, TOP, 4.3, 0.07, 0.07, YELLOW, 8);
  k.box(0, 3.75, 2.6, 1.5, 0.28, 0.04, YELLOW);
  k.sign("CARNIVAL", 0, 3.75, 2.55, 2.94, 0.5);
  k.sign("CARNIVAL", 0, 3.75, 2.65, 2.94, 0.5, true);
  // An arch of balloons, and big drums.
  for (const z of [-3.4, 0]) {
    for (let i = 0; i <= 16; i++) {
      const q = (i / 16) * Math.PI;
      k.ball(Math.cos(q) * 1.25, TOP + 0.1 + Math.sin(q) * 2.3, z, 0.25, 0.29, 0.25, PARTY[(i + (z ? 3 : 0)) % 7], 8, 6);
    }
  }
  for (const [x, z] of [[-0.75, -1.7], [0.75, -1.7], [0, 1.5]]) {
    k.drum(x, z, TOP, TOP + 0.85, 0.48, 0.48, stripes(RED, WHITE, 2), 16, false);
    k.drum(x, z, TOP + 0.83, TOP + 0.87, 0.5, 0.5, CREAM, 16);
  }
  crowd(k, [[-0.75, -2.55], [0.75, -2.55], [0, 0.75], [-0.95, 3.6], [0.95, 3.6]]);
  return k;
}

function castle() {
  const k = bed(BLUE, SKY);
  const wall = [0.62, 0.6, 0.66];
  k.box(0, TOP + 0.9, -0.5, 0.95, 0.9, 2.1, wall);
  for (const s of [-1, 1]) {
    for (const z of [-2.7, 1.7]) {
      k.drum(s * 0.95, z, TOP, TOP + 2.7, 0.46, 0.42, wall, 14, false);
      k.drum(s * 0.95, z, TOP + 2.7, TOP + 4, 0.6, 0.02, z > 0 ? PINK : PURPLE, 14, false);
      k.tube([s * 0.95, TOP + 4, z], [s * 0.95, TOP + 4.6, z], 0.02, YELLOW, 4);
      k.flat([s * 0.95, TOP + 4.3, z], [s * 0.95, TOP + 4.6, z], [s * 0.95, TOP + 4.45, z - 0.45], [s * 0.95, TOP + 4.45, z - 0.45], [s, 0, 0], RED);
      k.box(s * 1.38, TOP + 1.9, z, 0.04, 0.22, 0.1, YELLOW);
    }
    for (let i = 0; i < 7; i++) k.box(s * 0.85, TOP + 1.95, -2.2 + i * 0.6, 0.1, 0.16, 0.16, wall);
    for (let i = 0; i < 4; i++) k.box(s * 0.97, TOP + 1.1, -1.8 + i * 0.85, 0.02, 0.26, 0.12, YELLOW);
  }
  k.drum(0, -0.5, TOP + 1.8, TOP + 3.6, 0.62, 0.56, wall, 16, false);
  k.drum(0, -0.5, TOP + 3.6, TOP + 5, 0.78, 0.02, PINK, 16, false);
  k.box(0, TOP + 0.65, 1.62, 0.42, 0.65, 0.03, WOOD);
  crowd(k, [[-0.6, 3.1], [0.6, 3.1], [0, 4]]);
  return k;
}

function pirates() {
  const k = bed([0.02, 0.3, 0.5], WHITE);
  const N = 14;
  const at = (i) => {
    const z = -3.6 + (i / N) * 7.4;
    const t = Math.max(0, z / 3.8);
    const back = Math.max(0, -z / 3.6);
    return { z, wide: 1.15 * (1 - t ** 3 * 0.92), top: TOP + 1.15 + t * t * 0.5 + back * back * 0.8 };
  };
  for (let i = 0; i < N; i++) {
    const [p, q] = [at(i), at(i + 1)];
    for (const s of [-1, 1]) {
      k.flat([s * p.wide * 0.6, TOP, p.z], [s * q.wide * 0.6, TOP, q.z], [s * q.wide, q.top, q.z], [s * p.wide, p.top, p.z], [s, -0.3, 0], i % 2 ? WOOD : [0.42, 0.2, 0.07]);
      k.tube([s * p.wide, p.top, p.z], [s * q.wide, q.top, q.z], 0.07, YELLOW, 5);
      if (i % 3 === 1) k.tube([s * p.wide * 0.8, TOP + 0.65, p.z], [s * (p.wide + 0.22), TOP + 0.68, p.z], 0.1, BLACK, 7);
    }
    k.flat([-p.wide * 0.9, TOP + 0.9, p.z], [-q.wide * 0.9, TOP + 0.9, q.z], [q.wide * 0.9, TOP + 0.9, q.z], [p.wide * 0.9, TOP + 0.9, p.z], [0, 1, 0], WOOD);
  }
  k.box(0, TOP + 1.2, -3.6, 1.1, 0.95, 0.06, WOOD);
  for (const x of [-0.6, 0, 0.6]) k.box(x, TOP + 1.5, -3.68, 0.18, 0.22, 0.03, YELLOW);
  k.tube([0, TOP + 1.5, 3.4], [0, TOP + 2.1, 4.7], 0.07, WOOD, 6);
  // Masts, with their sails full.
  for (const [z, h, w] of [[1.3, 4.6, 1.15], [-1.5, 5, 1.3]]) {
    k.tube([0, TOP + 0.9, z], [0, TOP + h, z], 0.08, WOOD, 7);
    for (const [y0, y1, s] of [[1.75, 3.1, 1], [3.25, h - 0.35, 0.75]]) {
      k.tube([-w * s, TOP + y1, z + 0.08], [w * s, TOP + y1, z + 0.08], 0.05, WOOD, 5);
      for (let i = 0; i < 5; i++) {
        const f = (j) => [TOP + y0 + ((y1 - y0) * j) / 5, z + 0.1 + Math.sin((j / 5) * Math.PI) * 0.42];
        const [[ya, za], [yb, zb]] = [f(i), f(i + 1)];
        for (const g of [1, -1]) k.flat([-w * s, ya, za], [w * s, ya, za], [w * s, yb, zb], [-w * s, yb, zb], [0, 0, g], i % 2 ? WHITE : RED);
      }
    }
  }
  // The flag: a skull and crossbones.
  for (const g of [1, -1]) {
    k.flat([g * 0.005, TOP + 5, -1.5], [g * 0.005, TOP + 5, -2.5], [g * 0.005, TOP + 5.65, -2.5], [g * 0.005, TOP + 5.65, -1.5], [g, 0, 0], BLACK);
    k.ball(g * 0.02, TOP + 5.38, -2, 0.02, 0.13, 0.13, WHITE, 8, 6);
  }
  k.tube([0, TOP + 5, -1.5], [0, TOP + 5.7, -1.5], 0.04, WOOD, 5);
  for (const [x, z, i] of [[-0.45, 2.3, 0], [0.45, 0.2, 1], [-0.4, -2.6, 2], [0.5, -2.7, 0]]) waver(k, x, TOP + 0.9, z, [RED, WHITE, GREEN, ORANGE][i], SKIN[i], x < 0);
  return k;
}

function teddy() {
  const k = bed(PINK, WHITE);
  const fur = [0.5, 0.24, 0.08];
  const pale = [0.8, 0.5, 0.24];
  const y = TOP;
  k.ball(0, y + 1.35, -0.6, 1.15, 1.35, 1.05, fur, 20, 14);
  k.ball(0, y + 1.3, -0.05, 0.8, 0.95, 0.62, pale, 16, 12);
  k.ball(0, y + 3.15, -0.5, 0.98, 0.92, 0.9, fur, 20, 14);
  k.ball(0, y + 2.95, 0.25, 0.44, 0.36, 0.34, pale, 14, 10);
  k.ball(0, y + 3.12, 0.55, 0.15, 0.11, 0.09, BLACK, 10, 7);
  for (const s of [-1, 1]) {
    k.ball(s * 0.75, y + 3.95, -0.5, 0.36, 0.36, 0.2, fur, 14, 10);
    k.ball(s * 0.75, y + 3.95, -0.36, 0.22, 0.22, 0.12, pale, 12, 8);
    k.ball(s * 0.33, y + 3.4, 0.33, 0.1, 0.12, 0.07, BLACK, 9, 7);
    k.ball(s * 0.3, y + 3.45, 0.39, 0.03, 0.03, 0.02, WHITE, 6, 5);
    k.ball(s * 0.72, y + 0.45, 0.75, 0.42, 0.42, 1.05, fur, 14, 10);
    k.ball(s * 0.72, y + 0.5, 1.75, 0.32, 0.36, 0.1, pale, 12, 8);
  }
  // One arm waving, one holding a heart.
  k.tube([-0.85, y + 2.1, -0.4], [-1.3, y + 3.25, -0.2], 0.3, fur, 12);
  k.ball(-1.32, y + 3.35, -0.2, 0.34, 0.36, 0.32, fur, 12, 9);
  k.tube([0.9, y + 2, -0.35], [0.55, y + 1.5, 0.65], 0.29, fur, 12);
  k.ball(0.5, y + 1.48, 0.7, 0.32, 0.32, 0.32, fur, 12, 9);
  for (const s of [-1, 1]) k.ball(s * 0.2, y + 1.75, 0.85, 0.3, 0.28, 0.14, RED, 12, 9);
  k.ball(0, y + 1.5, 0.85, 0.26, 0.34, 0.13, RED, 12, 9);
  // A bow tie.
  for (const s of [-1, 1]) k.ball(s * 0.32, y + 2.38, 0.25, 0.32, 0.2, 0.12, BLUE, 10, 7);
  k.ball(0, y + 2.38, 0.32, 0.12, 0.13, 0.1, YELLOW, 8, 6);
  // Presents round it.
  for (const [x, z, s, i] of [[-0.8, 2.9, 0.42, 1], [0.75, 3.1, 0.5, 2], [0, 3.95, 0.36, 3], [-0.8, -2.6, 0.5, 4], [0.7, -2.9, 0.42, 0], [0, -3.8, 0.55, 5]]) {
    k.box(x, y + s, z, s, s, s, PARTY[i]);
    k.box(x, y + s, z, s * 1.01, s * 1.01, s * 0.16, WHITE);
    k.box(x, y + s, z, s * 0.16, s * 1.01, s * 1.01, WHITE);
    for (const q of [-1, 1]) k.ball(x + q * s * 0.3, y + s * 2.15, z, s * 0.3, s * 0.18, s * 0.14, WHITE, 8, 5);
  }
  return k;
}

function rocket() {
  const k = bed([0.03, 0.03, 0.12], ORANGE);
  const y = TOP + 0.9;
  // Standing up, ready to go.
  k.drum(0, -0.4, y, y + 2.9, 0.85, 0.85, stripes(WHITE, WHITE), 24, false);
  k.drum(0, -0.4, y + 0.9, y + 1.15, 0.87, 0.87, RED, 24, false);
  k.drum(0, -0.4, y + 2.9, y + 3.55, 0.85, 0.5, RED, 24, false);
  k.drum(0, -0.4, y + 3.55, y + 4.1, 0.5, 0.02, RED, 24, false);
  for (const z of [0.47]) {
    k.ball(0, y + 2.1, z - 0.06, 0.36, 0.36, 0.12, STEEL, 16, 10);
    k.ball(0, y + 2.1, z - 0.01, 0.27, 0.27, 0.12, SKY, 14, 9);
  }
  for (let i = 0; i < 4; i++) {
    const [s, c] = [Math.sin(round(i + 0.5, 4)), Math.cos(round(i + 0.5, 4))];
    const P = (r, h) => [s * r, y + h, -0.4 + c * r];
    for (const g of [1, -1]) k.flat(P(0.82, 1.3), P(1.45, 0.2), P(1.45, -0.75), P(0.82, 0.1), [c * g, 0, -s * g], RED);
  }
  k.drum(0, -0.4, y - 0.4, y, 0.6, 0.5, STEEL, 16, false);
  for (let i = 0; i < 9; i++) k.ball(Math.sin(round(i, 9)) * 0.55, TOP + 0.25, -0.4 + Math.cos(round(i, 9)) * 0.55, 0.42, 0.34, 0.42, i % 2 ? WHITE : [0.75, 0.75, 0.78], 10, 7);
  // Planets on sticks.
  for (const [x, z, h, r, c] of [[-0.85, 2.6, 2.2, 0.42, ORANGE], [0.8, 3.1, 1.5, 0.34, SKY], [0, 4, 2.7, 0.28, PINK], [-0.8, -2.8, 2.6, 0.5, YELLOW], [0.85, -3.5, 1.8, 0.36, GREEN]]) {
    k.tube([x, TOP, z], [x, TOP + h, z], 0.035, STEEL, 5);
    k.ball(x, TOP + h, z, r, r, r, c, 14, 10);
    if (r > 0.45) {
      for (let i = 0; i < 24; i++) {
        const P = (j, q) => [x + Math.cos(round(j, 24)) * q, TOP + h + Math.cos(round(j, 24)) * q * 0.3, z + Math.sin(round(j, 24)) * q];
        for (const g of [1, -1]) k.flat(P(i, 0.65), P(i + 1, 0.65), P(i + 1, 0.95), P(i, 0.95), [-0.28 * g, 0.96 * g, 0], CREAM);
      }
    }
  }
  // Two astronauts.
  for (const [x, z] of [[-0.95, 1.2], [0.95, 1.4]]) {
    waver(k, x, TOP, z, WHITE, SKIN[x < 0 ? 0 : 1], x < 0);
    k.ball(x, TOP + 1.55, z - 0.05, 0.24, 0.24, 0.2, WHITE, 10, 8);
    k.box(x, TOP + 1.05, z - 0.22, 0.17, 0.26, 0.1, STEEL);
  }
  return k;
}

function cake() {
  const k = bed(GREEN, YELLOW);
  let y = TOP;
  for (const [r, h, c, ice] of [[1.4, 0.95, PINK, WHITE], [1.02, 0.85, WHITE, PINK], [0.64, 0.75, SKY, WHITE]]) {
    k.drum(0, -0.4, y, y + h, r, r, c, 28);
    k.drum(0, -0.4, y + h - 0.14, y + h + 0.03, r * 1.03, r * 1.01, ice, 28);
    const n = Math.round(r * 13);
    for (let i = 0; i < n; i++) {
      const [s, q] = [Math.sin(round(i, n)), Math.cos(round(i, n))];
      k.ball(s * r, y + h - 0.2 - (i % 3) * 0.08, -0.4 + q * r, 0.09, 0.17, 0.09, ice, 7, 5);
      k.ball(s * r * 1.01, y + 0.1, -0.4 + q * r * 1.01, 0.1, 0.1, 0.1, PARTY[i % 7], 6, 5);
    }
    y += h;
  }
  for (let i = 0; i < 6; i++) {
    const [x, z] = [Math.sin(round(i, 6)) * 0.4, -0.4 + Math.cos(round(i, 6)) * 0.4];
    k.drum(x, z, y, y + 0.6, 0.05, 0.05, i % 2 ? RED : YELLOW, 8);
    k.ball(x, y + 0.75, z, 0.06, 0.14, 0.06, [1, 0.55, 0.05], 7, 6);
  }
  // Sweets on sticks at the front and back.
  for (const [x, z, c] of [[-0.9, 2.7, RED], [0.9, 2.7, PURPLE], [-0.9, -3.4, SKY], [0.9, -3.4, ORANGE]]) {
    k.tube([x, TOP, z], [x, TOP + 1.5, z], 0.05, WHITE, 6);
    for (let i = 0; i < 5; i++) k.wheel(x, TOP + 1.9, z, 0.55 - i * 0.1, 0.06 + i * 0.012, i % 2 ? WHITE : c, i % 2 ? WHITE : c, 18);
  }
  crowd(k, [[-0.5, 3.6], [0.5, 3.6], [0, -3.9]]);
  return k;
}

// The parade, front to back.
export const FLOATS = [["banner", banner], ["pirates", pirates], ["teddy", teddy], ["castle", castle], ["rocket", rocket], ["cake", cake]];
