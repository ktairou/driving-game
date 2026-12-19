import { ATLAS_BAYS, FLOOR } from "./facades.js";
import { box, boxAt, face, flat, makeWall, norm, parapet, sideWall, storeyHeights, streetFront, strip, tri } from "./buildings.js";

// Modern houses and flats (buildings.js has the older ones): white render,
// pale brick and timber, big dark-framed windows, upper floors standing out
// over the front door inside a deep frame, flat or sloping roofs with solar
// panels, and flats with balconies and a set-back top floor.
//
// Their pictures are the "modern" facades (facades.js). `L` is the lot, as
// in buildings.js: x0..x1 along the street, zN the front, zF the back, s the
// way from front to back (+1 or -1 along z), y the ground.

const HOUSE = 7; // about this wide (two bays)
const between = (a, b) => [Math.min(a, b), Math.max(a, b)];

// Solar panels on a sloping plane: rows of them, up from (xa..xb, y0 at z0)
// to y1 at z1, `n` its normal.
function panels(ctx, xa, xb, y0, z0, y1, z1, n) {
  const run = Math.hypot(y1 - y0, z1 - z0);
  const cols = Math.floor((xb - xa) / 1.12);
  const rows = Math.floor(run / 1.78);
  if (cols < 1 || rows < 1) return;
  const at = (x, up, lift) => [x, y0 + ((y1 - y0) * up) / run + n[1] * lift, z0 + ((z1 - z0) * up) / run + n[2] * lift];
  const x0 = (xa + xb - cols * 1.12) / 2;
  const u0 = (run - rows * 1.78) / 2;
  const rim = ctx.g(ctx.mats.solarRim);
  face(rim, at(x0, u0, 0.07), at(x0 + cols * 1.12, u0, 0.07), at(x0 + cols * 1.12, u0 + rows * 1.78, 0.07), at(x0, u0 + rows * 1.78, 0.07), n);
  const g = ctx.g(ctx.mats.solar);
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const [a, b] = [x0 + i * 1.12 + 0.05, x0 + (i + 1) * 1.12 - 0.05];
      const [c, d] = [u0 + j * 1.78 + 0.05, u0 + (j + 1) * 1.78 - 0.05];
      face(g, at(a, c, 0.1), at(b, c, 0.1), at(b, d, 0.1), at(a, d, 0.1), n);
    }
  }
}

// A rack of them on a flat roof, tilted towards the street.
function rack(ctx, xa, xb, z, s, y) {
  const [up, deep] = [0.95, 1.8];
  const n = norm([0, deep, -s * up]);
  panels(ctx, xa, xb, y + 0.15, z, y + 0.15 + up, z + s * deep, n);
  const g = ctx.g(ctx.mats.metal);
  const zb = z + s * (deep + 0.03);
  face(g, [xa, y, zb], [xb, y, zb], [xb, y + 0.15 + up, zb], [xa, y + 0.15 + up, zb], [0, 0, s]);
  for (const x of [xa, xb]) tri(g, [x, y, z], [x, y, zb], [x, y + 0.15 + up, zb], [x === xa ? -1 : 1, 0, 0]);
}

// A deep frame round part of a front (x0..x1, y0..y1), standing `out` from z.
function surround(g, x0, x1, y0, y1, z, s, out, thick = 0.24) {
  const [za, zb] = between(z - s * out, z);
  box(g, x0, x1, y1 - thick, y1, za, zb, { bottom: true });
  box(g, x0, x1, y0, y0 + thick, za, zb, { bottom: true });
  box(g, x0, x0 + thick, y0 + thick, y1 - thick, za, zb, { top: false });
  box(g, x1 - thick, x1, y0 + thick, y1 - thick, za, zb, { top: false });
}

// The ground-floor picture to start at (0, 1 or 2): one of these types.
function unitOf(set, types, rand) {
  const fits = set.spec.units.map((u, k) => [u.type, k]).filter(([t]) => types.includes(t));
  return fits.length ? fits[Math.floor(rand() * fits.length)][1] : 0;
}

// The roof over x0..x1: sloping up from the street with solar panels on it,
// or flat with racks of them. Returns its top.
function roof(ctx, pick, plain, x0, x1, zN, zF, s, top, rand) {
  const deep = Math.abs(zF - zN);
  if (rand() < 0.45 && deep > 7) {
    const run = Math.min(deep, 8.5);
    const rise = run * 0.3;
    const zb = zN + s * run;
    const n = norm([0, run, -s * rise]);
    const lip = 0.45; // out over the front
    const yl = top - (lip * rise) / run;
    const zl = zN - s * lip;
    face(ctx.g(ctx.mats.zinc), [x0 - 0.1, yl, zl], [x1 + 0.1, yl, zl], [x1 + 0.1, top + rise, zb], [x0 - 0.1, top + rise, zb], n);
    const dark = ctx.g(ctx.mats.dark);
    face(dark, [x0 - 0.1, yl - 0.22, zl], [x1 + 0.1, yl - 0.22, zl], [x1 + 0.1, yl, zl], [x0 - 0.1, yl, zl], [0, 0, -s]);
    const wall = ctx.g(plain);
    for (const x of [x0, x1]) tri(wall, [x, top, zN], [x, top + rise, zb], [x, top, zb], [x === x0 ? -1 : 1, 0, 0]);
    face(wall, [x1, top, zb], [x0, top, zb], [x0, top + rise, zb], [x1, top + rise, zb], [0, 0, s]);
    if (deep - run > 0.3) flat(ctx.g(ctx.mats.flatRoof), x0, x1, zb, zF, top + 0.02);
    panels(ctx, x0 + 0.5, x1 - 0.5, top + rise * 0.12, zN + s * run * 0.12, top + rise * 0.92, zN + s * run * 0.92, n);
    return { z: zb, y: top + rise };
  }
  const roofY = parapet(ctx, pick, { x0, x1, zF, s }, zN, top, 0.45);
  if (rand() < 0.7) for (const d of deep > 9 ? [1.2, 4.4] : [1.2]) rack(ctx, x0 + 0.8, x1 - 0.8, zN + s * d, s, roofY);
  return { z: zN + (s * deep) / 2, y: roofY };
}

// A row of two and three storey houses, each with its own front.
export function modernTerrace(ctx, L, { shops = false } = {}) {
  const { x0, x1, zN, zF, s, y, floors, rand } = L;
  const n = Math.max(1, Math.round((x1 - x0) / HOUSE));
  const hw = (x1 - x0) / n;
  const gH = ctx.ground.british;
  const nF = [0, 0, -s];
  const open = shops && rand() < 0.45; // shops below
  const back = open || floors < 2 ? 0 : 0.9; // (how far the front door stands back, under the floor above)
  const zG = zN + s * back;
  const row = [];
  for (let i = 0; i < n; i++) row.push({ a: x0 + i * hw, b: x0 + (i + 1) * hw, fl: Math.min(3, floors + (floors > 1 && rand() < 0.35 ? 1 : 0)), pick: ctx.pick("modern", rand, i && rand() < 0.7 ? row[i - 1].pick : null) });
  let best = null;
  row.forEach((h, i) => {
    const { a, b, fl, pick } = h;
    const set = pick.set;
    const g = ctx.g(pick);
    const plain = ctx.plain(pick);
    const top = y + gH + (fl - 1) * FLOOR;
    const heights = storeyHeights(gH, fl);
    const wG = makeWall([a, zG], [b, zG], nF);
    const unit = unitOf(set, open ? ["shop"] : rand() < 0.7 ? ["door"] : ["door", "shutter"], rand);
    ctx.units(streetFront(g, set, wG, y, fl, rand, { gOff: unit / 3, upperWall: makeWall([a, zN], [b, zN], nF) }), L);
    sideWall(g, set, makeWall([a, zF], [b, zF], [0, 0, s]), y, heights, rand);
    // Side walls where they show: at the ends, and above a lower neighbour.
    if (!(row[i - 1]?.fl >= fl)) sideWall(g, set, makeWall([a, zN], [a, zF], [-1, 0, 0]), y, heights, rand);
    if (!(row[i + 1]?.fl >= fl)) sideWall(g, set, makeWall([b, zN], [b, zF], [1, 0, 0]), y, heights, rand);
    const look = rand();
    const trim = look < 0.4 ? plain : look < 0.72 ? ctx.mats.timber : ctx.mats.dark;
    if (back) {
      // The underside of the floor above, and a step up to the door.
      const [za, zb] = between(zN, zG);
      ctx.g(ctx.mats.timber).addQuad([a, y + gH, za], [b, y + gH, za], [b, y + gH, zb], [a, y + gH, zb], [0, -1, 0], [0, 0], [1, 0], [1, 1], [0, 1]);
    } else if (!open) boxAt(ctx.g(ctx.mats.dark), (a + b) / 2, zN - s * 0.5, hw * 0.3, 0.5, y + 2.95, y + 3.1, { bottom: true });
    if (fl > 1) surround(ctx.g(trim), a + 0.12, b - 0.12, y + gH + 0.02, top + 0.1, zN, s, 0.4);
    const r = roof(ctx, pick, plain, a, b, zN, zF, s, top, rand);
    if (!best || r.y > best.y) best = { x: (a + b) / 2, ...r };
  });
  return best;
}

// Flats: balconies up the front, and a top floor set back under a thin roof.
export function modernFlats(ctx, L, { shops = false } = {}) {
  const { x0, x1, zN, zF, s, y, floors, rand } = L;
  const pick = ctx.pick("modern", rand);
  const set = pick.set;
  const g = ctx.g(pick);
  const plain = ctx.plain(pick);
  const gH = ctx.ground.british;
  const nF = [0, 0, -s];
  const top = y + gH + (floors - 1) * FLOOR;
  const heights = storeyHeights(gH, floors);
  // The ground floor, a unit at a time; the floors above in one piece.
  const n = Math.max(1, Math.round((x1 - x0) / HOUSE));
  const w = (x1 - x0) / n;
  const door = Math.floor(rand() * n);
  for (let i = 0; i < n; i++) {
    const unit = unitOf(set, i === door ? ["door"] : shops ? ["shop"] : ["door", "shutter"], rand);
    ctx.units(streetFront(g, set, makeWall([x0 + i * w, zN], [x0 + (i + 1) * w, zN], nF), y, 1, rand, { gOff: unit / 3 }), L);
  }
  const front = makeWall([x0, zN], [x1, zN], nF);
  const off = Math.floor(rand() * ATLAS_BAYS) / ATLAS_BAYS;
  for (let i = 1; i < floors; i++) strip(g, front, 0, front.len, y + gH + (i - 1) * FLOOR, y + gH + i * FLOOR, set.rows.u, 0, FLOOR, off);
  sideWall(g, set, makeWall([x0, zN], [x0, zF], [-1, 0, 0]), y, heights, rand);
  sideWall(g, set, makeWall([x1, zN], [x1, zF], [1, 0, 0]), y, heights, rand);
  sideWall(g, set, makeWall([x0, zF], [x1, zF], [0, 0, s]), y, heights, rand);

  // Balconies, side to side by turns up the front.
  const bays = front.nb;
  const bw = front.len / bays;
  const out = 1.15;
  const [za, zb] = between(zN - s * out, zN);
  const zo = zN - s * out;
  const [zc, zd] = between(zo, zo + s * 0.06);
  for (let k = 1; k < floors; k++) {
    const yb = y + gH + (k - 1) * FLOOR;
    for (let b = k % 2; b + 1 < bays; b += 3) {
      const a = x0 + b * bw + 0.2;
      const c = a + Math.min(2, bays - b) * bw - 0.4;
      box(ctx.g(plain), a, c, yb - 0.08, yb + 0.12, za, zb, { bottom: true });
      const glass = ctx.g(ctx.mats.frosted);
      box(glass, a, c, yb + 0.12, yb + 1.1, zc, zd);
      for (const x of [a, c - 0.06]) box(glass, x, x + 0.06, yb + 0.12, yb + 1.1, za, zb);
    }
  }

  // The top floor, set back, timber and glass, under a thin roof.
  const roofY = parapet(ctx, pick, L, zN, top, 0.5);
  const deep = Math.abs(zF - zN);
  const [a, b] = [x0 + 1.6, x1 - 1.6];
  const [zp, zq] = [zN + s * 2.4, zN + s * Math.min(deep - 1.2, 13)];
  const yp = roofY + 3;
  for (const [p, q, nn] of [[[a, zp], [b, zp], nF], [[a, zp], [a, zq], [-1, 0, 0]], [[b, zp], [b, zq], [1, 0, 0]], [[a, zq], [b, zq], [0, 0, s]]]) {
    const wall = makeWall(p, q, nn);
    strip(g, wall, 0, wall.len, roofY - 0.1, yp, set.rows.u, 0, FLOOR, off);
  }
  const [ya, yb] = [yp, yp + 0.28];
  const [zr, zt] = between(zp - s * 0.9, zq + s * 0.4);
  box(ctx.g(rand() < 0.5 ? plain : ctx.mats.dark), a - 0.7, b + 0.7, ya, yb, zr, zt, { bottom: true });
  for (let z = 1; z + 2.6 < Math.abs(zq - zp); z += 3.2) rack(ctx, a + 0.6, b - 0.6, zp + s * z, s, yb);
  return { x: (x0 + x1) / 2, z: (zp + zq) / 2, y: yb };
}

// One in the second row, behind the main street: no front door to see.
export function modernBack(ctx, L) {
  const { x0, x1, zN, zF, s, y, floors, rand } = L;
  const pick = ctx.pick("modern", rand);
  const set = pick.set;
  const g = ctx.g(pick);
  const plain = ctx.plain(pick);
  const top = y + floors * FLOOR;
  const heights = Array(floors).fill(FLOOR);
  const w = makeWall([x0, zN], [x1, zN], [0, 0, -s]);
  for (let i = 0; i < floors; i++) strip(g, w, 0, w.len, y + i * FLOOR - (i ? 0 : 1), y + (i + 1) * FLOOR, set.rows.u, i ? 0 : -1, FLOOR, Math.floor(rand() * ATLAS_BAYS) / ATLAS_BAYS);
  for (const [p, q, n] of [[[x0, zN], [x0, zF], [-1, 0, 0]], [[x1, zN], [x1, zF], [1, 0, 0]], [[x0, zF], [x1, zF], [0, 0, s]]]) sideWall(g, set, makeWall(p, q, n), y, heights, rand);
  if (floors > 1) surround(ctx.g(rand() < 0.5 ? ctx.mats.timber : plain), x0 + 0.1, x1 - 0.1, top - FLOOR, top + 0.1, zN, s, 0.5);
  return { x: (x0 + x1) / 2, ...roof(ctx, pick, plain, x0, x1, zN, zF, s, top, rand) };
}
