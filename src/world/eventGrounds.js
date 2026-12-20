import { TransformNode } from "@babylonjs/core";
import { clamp, lerp, smoothstep } from "../noise.js";
import { GeometryBuilder } from "../geom.js";
import { BLACK, BLUE, CREAM, GREEN, Kit, ORANGE, PARTY, PINK, PURPLE, RED, SKY, STEEL, WHITE, WOOD, YELLOW, bulbs } from "./eventKit.js";
import { ISLANDS, ROAD_HALF_WIDTH } from "./layout.js";
import { inTown } from "./road.js";

// Where the events are held (eventLife.js runs them): a funfair and a car
// show in each country, each on its own ground beside a road outside a town,
// with a way in wide enough to drive. Planned before the ground is built, so
// the ground under each is levelled (as the zoos' is).
//
// Each has its own frame: u along the road, w away from the road's edge, so
// that (u, up, w) is an ordinary (x, y, z) turned round. The fair's and the
// show's things are built once, in that frame, and stand at whichever one
// you're near.

const EDGE = ROAD_HALF_WIDTH + 0.3;
const YARD = 6; // the ground's near side, from the road's edge
const WAY = 7.5; // half the width of the way in
const LIFT = 0.05;
export const GROUNDS = {
  fair: { half: 34, back: 64, name: "funfair" },
  show: { half: 25, back: 44, name: "car show" },
};

export function planEvents(world) {
  const grounds = [];
  for (const def of ISLANDS) {
    for (const kind of ["fair", "show"]) {
      const size = GROUNDS[kind];
      const g = bestSite(world, def, size, 9, 420) ?? bestSite(world, def, size, 24, 1100);
      if (!g) {
        console.warn("No room for a", size.name, "in", def.name);
        continue;
      }
      Object.assign(g, { kind, ...size, id: `${kind}-${def.id}`, name: `${g.town.name} ${size.name}` });
      level(world, g);
      const hw = (size.back + EDGE + 8) / 2;
      const [x, z] = g.at(0, size.back + 4 - hw);
      (world.clearAreas ??= []).push({ x, z, r: Math.hypot(size.half + 4, hw) + 1, ux: g.tx, uz: g.tz, hu: size.half + 4, hw });
      [g.x, g.z] = g.at(0, size.back / 2);
      grounds.push(g);
    }
  }
  return grounds;
}

function bestSite(world, def, { half, back }, rough, far) {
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
        const g = { road, index: i, side, island: def, town, ox, oz, tx, tz, nx, nz, y };
        g.at = (u, w) => [ox + tx * u + nx * (w + EDGE), oz + tz * u + nz * (w + EDGE)];
        let most = 0;
        let ok = true;
        for (const step of [12, 6]) {
          for (let u = -half - 4; u <= half + 4 && ok; u += step) {
            for (let w = 1; w <= back + 4; w += step) {
              if (w < YARD - 2 && Math.abs(u) > WAY + 3) continue;
              const [x, z] = g.at(u, w);
              const base = isl.contains(x, z) ? isl.baseHeight(x, z) : -10;
              most = Math.max(most, Math.abs(base - y));
              if (base < 2.5 || most > rough || inTown(x, z, 6) || world.getRoadDistance(x, z) < Math.min(w + EDGE - 3, ROAD_HALF_WIDTH + 18) || !world.isClear(x, z) || def.landmarks.some((lm) => Math.hypot(x - lm.x, z - lm.z) < (lm.base ?? 30) / 2 + 30)) {
                ok = false;
                break;
              }
            }
          }
          if (!ok) break;
        }
        if (!ok) continue;
        const score = Math.abs(out - 130) / 90 + most * 0.3 + (side === (def.drive === "left" ? -1 : 1) ? 0 : 0.5);
        if (!best || score < best.score) best = { ...g, score, blend: clamp(most * 4.5, 14, 90) };
      }
    }
  }
  return best;
}

// Flattens the ground under it and eases that back to the land around.
function level(world, g) {
  const { size, cell, minX, minZ, heights } = world.islandById(g.island.id);
  const reach = Math.hypot(g.half + g.blend + 6, g.back + EDGE + g.blend + 4) + cell;
  const lim = (v) => clamp(v, 0, size - 1);
  for (let gz = lim(Math.floor((g.oz - reach - minZ) / cell)); gz <= lim(Math.ceil((g.oz + reach - minZ) / cell)); gz++) {
    for (let gx = lim(Math.floor((g.ox - reach - minX) / cell)); gx <= lim(Math.ceil((g.ox + reach - minX) / cell)); gx++) {
      const rx = minX + gx * cell - g.ox;
      const rz = minZ + gz * cell - g.oz;
      const u = rx * g.tx + rz * g.tz;
      const w = rx * g.nx + rz * g.nz - EDGE;
      if (w < 0.4) continue;
      const lot = Math.hypot(Math.max(0, Math.abs(u) - g.half - 2), Math.max(0, YARD - 2 - w, w - g.back - 2));
      const out = Math.min(lot, Math.max(0, Math.abs(u) - WAY - 1, w - YARD));
      if (out > g.blend) continue;
      const off = smoothstep(ROAD_HALF_WIDTH + 1.5, ROAD_HALF_WIDTH + 7, world.getRoadDistance(minX + gx * cell, minZ + gz * cell));
      const k = gz * size + gx;
      heights[k] = lerp(heights[k], lerp(g.y - 0.12, heights[k], smoothstep(0, g.blend, out)), off);
    }
  }
}

// --- The grounds themselves ------------------------------------------------

const WHEEL = [0, 56];
const HUB = 16.5;
const RIM = 13;
const PODS = 12;
const CAROUSEL = [-20, 20];
const CUPS = [20, 20];
const SHIP = [-20.5, 41];
const HELTER = [20, 41];
const CASTLE = [-26, 57];
// [u, w, which way it faces (0: the road, else the middle), sign, colour]
const STALLS = [
  [-11.2, 37, -1, "TICKETS", RED],
  [11.2, 37, 1, "HOT DOGS", ORANGE],
  [19.5, 58.5, 0, "HOOK A DUCK", SKY],
  [26.5, 58.5, 0, "TEDDIES", PINK],
  [-11.5, 10.5, 0, "CANDYFLOSS", PINK],
  [11.5, 10.5, 0, "ICE CREAM", BLUE],
];
const POLES = [12, 22, 32, 42];
const STAGE = [0, 33];
// Where people stroll round: [u, w, how far out].
export const STROLLS = { fair: [[...CAROUSEL, 7.8], [...CUPS, 7.8], [...HELTER, 5.4]], show: [[...STAGE, 5.6]] };

// The tarmac of every one, what stops you, and their lights. `yard`: the car parks' tarmac.
export function buildEventGrounds(scene, world, colliders, grounds, yard) {
  const b = new GeometryBuilder();
  const lampSpots = [];
  for (const g of grounds) {
    const top = g.y + LIFT;
    const flat = (u0, u1, w0, w1) => {
      const P = (u, w) => {
        const [x, z] = g.at(u, w);
        return [x, top, z];
      };
      b.addQuad(P(u0, w0), P(u1, w0), P(u1, w1), P(u0, w1), [0, 1, 0], [u0 / 6, w0 / 6], [u1 / 6, w0 / 6], [u1 / 6, w1 / 6], [u0 / 6, w1 / 6]);
      world.surface.addPad(...g.at((u0 + u1) / 2, (w0 + w1) / 2), g.tx, g.tz, (u1 - u0) / 2, (w1 - w0) / 2, top);
    };
    flat(-WAY, WAY, 0, YARD);
    flat(-g.half, g.half, YARD, g.back);
    const yaw = Math.atan2(g.nx, g.nz);
    const round = (u, w, r) => colliders.addCircle(...g.at(u, w), r);
    const box = (u, w, hu, hw) => colliders.addBox(...g.at(u, w), hu, hw, yaw);
    const wall = (u0, w0, u1, w1) => colliders.addSegment(...g.at(u0, w0), ...g.at(u1, w1));
    const lamp = (u, w) => {
      const [x, z] = g.at(u, w);
      lampSpots.push({ x, y: top, z, lightHeight: 6 });
    };
    // The fence all round, with the way in left open.
    const [U, F, B] = [g.half - 0.5, YARD + 1, g.back - 0.5];
    wall(-U, F, -WAY, F);
    wall(WAY, F, U, F);
    wall(-U, F, -U, B);
    wall(U, F, U, B);
    wall(-U, B, U, B);
    if (g.kind === "fair") {
      for (const [u, w, r] of [[...CAROUSEL, 6.6], [...CUPS, 6.6], [...HELTER, 4.2]]) round(u, w, r);
      box(...WHEEL, 8, 2.8);
      box(...SHIP, 7, 2.4);
      box(...CASTLE, 4.6, 4.2);
      for (const [u, w, turn] of STALLS) box(u, w, turn ? 1.5 : 2.3, turn ? 2.3 : 1.5);
      for (const s of [-1, 1]) for (const w of POLES) round(s * 9.3, w, 0.15);
      for (const [u, w] of [[-14, 12], [14, 12], [0, 22], [-13, 44], [13, 44], [0, 46]]) lamp(u, w);
    } else {
      round(...STAGE, 4.3);
      for (const s of [-1, 1]) {
        box(s * 19, 38.5, 4, 3);
        for (const w of POLES) round(s * 22.5, w, 0.15);
      }
      for (const [u, w] of [[-13, 13], [13, 13], [-13, 27], [13, 27], [0, 30]]) lamp(u, w);
    }
  }
  const mesh = b.toMesh("eventYards", scene);
  mesh.material = yard;
  mesh.receiveShadows = true;
  mesh.isPickable = false;
  mesh.freezeWorldMatrix();
  return { lampSpots };
}

// --- The funfair -------------------------------------------------------------

const stripes = (a, b, every = 1) => (i) => (Math.floor(i / every) % 2 ? a : b);
const round = (i, n) => (i / n) * Math.PI * 2;
const SKIN = [[0.62, 0.36, 0.24], [0.42, 0.22, 0.13], [0.2, 0.1, 0.06]];

function stall(sign, colour) {
  const k = new Kit();
  k.box(0, 0.5, -1.1, 2.1, 0.5, 0.35, WHITE);
  for (let i = 0; i < 7; i++) k.box(-1.8 + i * 0.6, 0.5, -1.46, 0.15, 0.48, 0.02, colour);
  k.box(0, 1.02, -1.15, 2.2, 0.04, 0.5, WOOD);
  k.box(0, 1.2, 1.35, 2.2, 1.2, 0.06, colour);
  for (const x of [-2.15, 2.15]) for (const z of [-1.45, 1.35]) k.box(x, 1.3, z, 0.05, 1.3, 0.05, WHITE);
  // The striped awning, sloping to the front.
  for (let i = 0; i < 8; i++) {
    const [a, b] = [-2.4 + i * 0.6, -1.8 + i * 0.6];
    const c = i % 2 ? WHITE : colour;
    k.flat([a, 2.5, -2], [b, 2.5, -2], [b, 3.1, 1.6], [a, 3.1, 1.6], [0, 0.98, -0.16], c);
    k.flat([a, 2.49, -2], [b, 2.49, -2], [b, 3.09, 1.6], [a, 3.09, 1.6], [0, -0.98, 0.16], c);
    k.flat([a, 2.2, -2], [b, 2.2, -2], [b, 2.5, -2], [a, 2.5, -2], [0, 0, -1], c);
  }
  k.sign(sign, 0, 3.35, -1.2, 3.2, 0.95);
  k.box(0, 3.35, -1.15, 1.65, 0.52, 0.04, WHITE);
  // What it has to give: rows of soft toys and bright things.
  for (let r = 0; r < 2; r++) {
    for (let i = 0; i < 7; i++) {
      const c = PARTY[(i * 3 + r + sign.length) % PARTY.length];
      k.ball(-1.8 + i * 0.6, 1.35 + r * 0.6, 1.1, 0.2, 0.23, 0.17, c, 7, 5);
      k.ball(-1.8 + i * 0.6, 1.66 + r * 0.6, 1.08, 0.14, 0.14, 0.13, c, 6, 4);
    }
  }
  for (let i = 0; i < 4; i++) k.drum(-1.5 + i, -1.15, 1.06, 1.3, 0.11, 0.14, PARTY[(i + sign.length) % 7], 8);
  return k;
}

function horse(colour) {
  const k = new Kit();
  k.ball(0, 0, 0, 0.24, 0.28, 0.62, colour, 10, 7);
  k.tube([0, 0.12, 0.45], [0, 0.72, 0.82], 0.14, colour, 7);
  k.ball(0, 0.8, 0.98, 0.12, 0.15, 0.28, colour, 8, 6);
  for (let i = 0; i < 5; i++) k.ball(0, 0.35 + i * 0.13, 0.46 + i * 0.07, 0.05, 0.1, 0.13, YELLOW, 6, 4);
  for (const [x, z, b] of [[-0.13, 0.42, 0.35], [0.13, 0.42, 0.2], [-0.13, -0.42, -0.35], [0.13, -0.42, -0.2]]) k.tube([x, -0.15, z], [x * 1.1, -0.78, z + b], 0.06, colour, 5);
  k.tube([0, 0.1, -0.58], [0, -0.45, -0.85], 0.08, YELLOW, 5);
  k.box(0, 0.28, -0.02, 0.2, 0.05, 0.24, RED);
  k.box(0, 0.03, -0.02, 0.255, 0.16, 0.16, RED);
  k.tube([0, -1.3, 0], [0, 2.6, 0], 0.035, YELLOW, 6);
  return k;
}

function helterSkelter(k, a, b) {
  const [hu, hw] = HELTER;
  k.drum(hu, hw, 0, 12, 3, 1.75, stripes(RED, WHITE, 2), 24, false);
  k.drum(hu, hw, 12, 12.3, 2.3, 2.3, YELLOW, 24);
  for (let i = 0; i < 10; i++) {
    const [x, z] = [hu + Math.sin(round(i, 10)) * 2.1, hw + Math.cos(round(i, 10)) * 2.1];
    k.tube([x, 12.3, z], [x, 14.2, z], 0.05, WHITE, 5);
  }
  k.drum(hu, hw, 14.2, 17.2, 2.6, 0.02, stripes(YELLOW, RED, 2), 24, false);
  k.ball(hu, 17.35, hw, 0.28, 0.28, 0.28, YELLOW, 8, 6);
  // The slide, winding down round it.
  const TURNS = 3.5;
  const N = 110;
  const at = (j) => {
    const t = j / N;
    const q = -Math.PI * 0.5 + t * TURNS * Math.PI * 2;
    const y = 12 - t * 11.6;
    return { y, r: 1.75 + (12 - y) * 0.104, s: Math.sin(q), c: Math.cos(q) };
  };
  const P = (o, out, up) => [hu + o.s * (o.r + out), o.y + up, hw + o.c * (o.r + out)];
  for (let i = 0; i < N; i++) {
    const [p, q] = [at(i), at(i + 1)];
    const face = [p.s, 0, p.c];
    k.flat(P(p, 0, 0), P(p, 1.05, 0), P(q, 1.05, 0), P(q, 0, 0), [0, 1, 0], SKY);
    k.flat(P(p, 0, -0.06), P(p, 1.05, -0.06), P(q, 1.05, -0.06), P(q, 0, -0.06), [0, -1, 0], BLUE);
    k.flat(P(p, 1.05, -0.08), P(q, 1.05, -0.08), P(q, 1.05, 0.42), P(p, 1.05, 0.42), face, YELLOW);
    k.flat(P(p, 1.02, 0), P(q, 1.02, 0), P(q, 1.02, 0.42), P(p, 1.02, 0.42), face.map((v) => -v), YELLOW);
    if (i % 3 === 0) (i % 2 ? a : b).ball(...P(p, 1.07, 0.5), 0.1, 0.1, 0.1, [1, 0.8, 0.3], 5, 3);
  }
}

function bigWheel() {
  const r = new Kit();
  const [a, b] = [new Kit(), new Kit()];
  const N = 48;
  for (const z of [-1, 1]) {
    const P = (j, q) => [Math.cos(round(j, N)) * q, Math.sin(round(j, N)) * q, z];
    for (let i = 0; i < N; i++) {
      r.tube(P(i, RIM), P(i + 1, RIM), 0.14, WHITE, 5);
      r.tube(P(i, RIM - 1.6), P(i + 1, RIM - 1.6), 0.09, WHITE, 4);
      const [x, y] = P(i, RIM);
      (i % 2 ? a : b).ball(x, y, z * 1.24, 0.17, 0.17, 0.17, [[1, 0.2, 0.5], [0.2, 0.7, 1], [1, 0.8, 0.2]][(i >> 1) % 3], 5, 3);
    }
    for (let i = 0; i < PODS; i++) {
      const [x, y] = [Math.cos(round(i, PODS)), Math.sin(round(i, PODS))];
      r.tube([0, 0, z * 1.6], [x * RIM, y * RIM, z], 0.09, PARTY[i % 7], 5);
      for (let j = 2; j < 8; j++) (j % 2 ? a : b).ball(x * j * 1.6, y * j * 1.6, z * (1.75 - j * 0.07), 0.12, 0.12, 0.12, PARTY[i % 7], 5, 3);
    }
  }
  for (let i = 0; i < PODS; i++) {
    const [x, y] = [Math.cos(round(i, PODS)) * RIM, Math.sin(round(i, PODS)) * RIM];
    r.tube([x, y, -1], [x, y, 1], 0.1, STEEL, 6);
  }
  return [r, a, b];
}

// A cabin, hanging from (0, 0, 0).
function cabin() {
  const k = new Kit();
  k.drum(0, 0, -2.3, -1.35, 0.6, 0.82, stripes(WHITE, CREAM), 12, false);
  k.drum(0, 0, -1.42, -1.35, 0.88, 0.88, WHITE, 12, false);
  k.drum(0, 0, -1.85, -1.8, 0.65, 0.65, WHITE, 12);
  k.drum(0, 0, -0.3, 0.12, 1.1, 0.04, WHITE, 12);
  for (let i = 0; i < 4; i++) {
    const [x, z] = [Math.sin(round(i + 0.5, 4)) * 0.8, Math.cos(round(i + 0.5, 4)) * 0.8];
    k.tube([x, -1.4, z], [x, -0.2, z], 0.03, STEEL, 4);
  }
  for (const x of [-0.3, 0.3]) {
    k.ball(x, -1.35, 0, 0.17, 0.3, 0.15, x < 0 ? CREAM : WHITE, 7, 5);
    k.ball(x, -0.95, 0, 0.12, 0.14, 0.12, SKIN[x < 0 ? 0 : 1], 7, 5);
  }
  return k;
}

function carouselTop() {
  const r = new Kit();
  const [a, b] = [new Kit(), new Kit()];
  r.drum(0, 0, 0, 0.12, 6, 6, stripes(WOOD, CREAM), 24);
  r.drum(0, 0, 0.1, 4.2, 1.3, 1.3, stripes(RED, CREAM), 16, false);
  r.drum(0, 0, 4.1, 4.9, 6.3, 6.3, stripes(RED, YELLOW), 24, false);
  r.drum(0, 0, 4.9, 7, 6.5, 0.1, stripes(RED, WHITE), 24, false);
  r.ball(0, 7.2, 0, 0.3, 0.35, 0.3, YELLOW, 8, 6);
  for (let i = 0; i < 24; i++) {
    const [s, c] = [Math.sin(round(i, 24)), Math.cos(round(i, 24))];
    // (The canopy's underside.)
    const [s1, c1] = [Math.sin(round(i + 1, 24)), Math.cos(round(i + 1, 24))];
    r.flat([s * 6.3, 4.12, c * 6.3], [s1 * 6.3, 4.12, c1 * 6.3], [s1 * 1.3, 4.6, c1 * 1.3], [s * 1.3, 4.6, c * 1.3], [0, -1, 0], i % 2 ? CREAM : YELLOW);
    (i % 2 ? a : b).ball(s * 6.4, 4.5, c * 6.4, 0.16, 0.16, 0.16, [1, 0.8, 0.3], 6, 4);
    if (i % 2) (i % 4 === 1 ? a : b).ball(s * 1.4, 3.2, c * 1.4, 0.12, 0.12, 0.12, [1, 0.8, 0.3], 5, 3);
  }
  return [r, a, b];
}

function teapot() {
  const r = new Kit();
  r.drum(0, 0, 0, 0.12, 5.9, 5.8, stripes(SKY, WHITE, 2), 24);
  r.ball(0, 1.2, 0, 1.05, 0.95, 1.05, WHITE, 16, 10);
  r.drum(0, 0, 2, 2.25, 0.55, 0.2, PINK, 12);
  r.ball(0, 2.4, 0, 0.16, 0.16, 0.16, YELLOW, 7, 5);
  r.tube([0.85, 1, 0], [1.65, 1.9, 0], 0.16, WHITE, 7);
  const P = (j) => [-0.95 - Math.cos(-1.3 + j * 0.33) * 0.55, 1.2 + Math.sin(-1.3 + j * 0.33) * 0.6, 0];
  for (let i = 0; i < 8; i++) r.tube(P(i), P(i + 1), 0.1, PINK, 6);
  for (let i = 0; i < 10; i++) r.ball(Math.sin(round(i, 10)) * 0.98, 1.25, Math.cos(round(i, 10)) * 0.98, 0.14, 0.14, 0.14, PINK, 6, 4);
  return r;
}

function teacup() {
  const k = new Kit();
  k.drum(0, 0, 0.02, 0.1, 1.3, 1.35, WHITE, 18);
  k.drum(0, 0, 0.1, 1.05, 0.75, 1.15, stripes(WHITE, CREAM), 18, false);
  k.drum(0, 0, 0.45, 0.5, 0.9, 0.9, CREAM, 18);
  for (let i = 0; i < 18; i++) {
    const [p, q] = [round(i, 18), round(i + 1, 18)];
    k.flat([Math.sin(p) * 0.9, 0.5, Math.cos(p) * 0.9], [Math.sin(q) * 0.9, 0.5, Math.cos(q) * 0.9], [Math.sin(q) * 1.13, 1.05, Math.cos(q) * 1.13], [Math.sin(p) * 1.13, 1.05, Math.cos(p) * 1.13], [-Math.sin(p), 0.3, -Math.cos(p)], WHITE);
  }
  const P = (j) => [0, 0.82 - Math.cos(j * 0.52) * 0.28, 1.05 + Math.sin(j * 0.52) * 0.4];
  for (let i = 0; i < 6; i++) k.tube(P(i), P(i + 1), 0.07, WHITE, 6);
  return k;
}

// The ship, hanging from (0, 0, 0), bow and stern along x.
function swingShip() {
  const r = new Kit();
  for (const z of [-1.3, 1.3]) for (const s of [-1, 1]) r.tube([0, 0, z * 1.1], [s * 2.6, -6.3, z], 0.12, STEEL, 6);
  // The hull, turning up at both ends.
  const N = 14;
  const at = (i) => {
    const x = -4.4 + (i / N) * 8.8;
    const t = Math.abs(x) / 4.4;
    return { x, low: -7.9 + t * t * 1.9, top: -6.6 + t ** 3 * 1.7, wide: 1.45 * (1 - t ** 3 * 0.85) };
  };
  for (let i = 0; i < N; i++) {
    const [p, q] = [at(i), at(i + 1)];
    for (const s of [-1, 1]) {
      r.flat([p.x, p.low, s * p.wide * 0.55], [q.x, q.low, s * q.wide * 0.55], [q.x, q.top, s * q.wide], [p.x, p.top, s * p.wide], [0, -0.25, s], i % 2 ? WOOD : [0.42, 0.2, 0.07]);
      r.flat([p.x, p.low + 0.05, s * p.wide * 0.5], [q.x, q.low + 0.05, s * q.wide * 0.5], [q.x, q.top, s * q.wide * 0.94], [p.x, p.top, s * p.wide * 0.94], [0, 0.25, -s], WOOD);
      r.tube([p.x, p.top, s * p.wide], [q.x, q.top, s * q.wide], 0.09, YELLOW, 5);
    }
    r.flat([p.x, p.low, -p.wide * 0.55], [q.x, q.low, -q.wide * 0.55], [q.x, q.low, q.wide * 0.55], [p.x, p.low, p.wide * 0.55], [0, -1, 0], WOOD);
    r.flat([p.x, p.low + 0.1, -p.wide * 0.55], [q.x, q.low + 0.1, -q.wide * 0.55], [q.x, q.low + 0.1, q.wide * 0.55], [p.x, p.low + 0.1, p.wide * 0.55], [0, 1, 0], WOOD);
  }
  // Rows of people aboard, arms in the air.
  for (let i = 0; i < 6; i++) {
    const x = -2.75 + i * 1.1;
    const up = (Math.abs(x) / 4.4) ** 2 * 1.9;
    r.box(x, -7.4 + up, 0, 0.1, 0.35, 0.8, RED);
    [-0.5, 0.05, 0.6].forEach((z, j) => {
      const c = PARTY[(i * 3 + j * 2) % 7];
      r.ball(x + 0.28, -7.1 + up, z, 0.17, 0.32, 0.2, c, 7, 5);
      r.ball(x + 0.28, -6.65 + up, z, 0.13, 0.15, 0.13, SKIN[(i + j) % 3], 7, 5);
      for (const s of [-1, 1]) r.tube([x + 0.28, -7 + up, z + s * 0.14], [x + 0.34, -6.45 + up, z + s * 0.24], 0.04, c, 4);
    });
  }
  return r;
}

function bouncyCastle() {
  const r = new Kit();
  r.box(0, 0.45, 0, 4.2, 0.45, 3.6, BLUE);
  for (let i = 0; i < 8; i++) r.ball(-3.6 + i * 1.03, 0.85, 0, 0.5, 0.22, 3.3, i % 2 ? YELLOW : RED, 10, 6);
  for (const s of [-1, 1]) {
    for (const z of [-3.2, 3.2]) {
      r.drum(s * 3.8, z, 0, 3.8, 0.62, 0.55, z < 0 ? RED : YELLOW, 12);
      r.drum(s * 3.8, z, 3.8, 5.2, 0.8, 0.03, BLUE, 12, false);
      r.ball(s * 3.8, 5.25, z, 0.16, 0.16, 0.16, YELLOW, 6, 5);
    }
    for (let j = 0; j < 3; j++) r.tube([s * 3.8, 1.2 + j * 0.62, -3], [s * 3.8, 1.2 + j * 0.62, 3], 0.33, j % 2 ? GREEN : ORANGE, 8);
  }
  for (let j = 0; j < 4; j++) r.tube([-3.6, 1.2 + j * 0.62, 3.2], [3.6, 1.2 + j * 0.62, 3.2], 0.33, PARTY[j], 8);
  for (let i = 0; i < 5; i++) r.box(-2.6 + i * 1.3, 3.65, 3.2, 0.36, 0.34, 0.3, i % 2 ? RED : YELLOW);
  r.box(0, 0.25, -4, 2, 0.25, 0.6, GREEN);
  return r;
}

// Everything at the fair, under one node: what turns comes back by name.
export function buildFair(scene, mats) {
  const root = new TransformNode("fair", scene);
  const k = new Kit();
  const a = new Kit();
  const b = new Kit();
  const meshes = [];
  const mesh = (kit, name, material = mats.paint, parent = root) => {
    const m = kit.mesh(`fair_${name}`, scene, material, parent);
    meshes.push(m);
    return m;
  };
  const pivot = (name, x, y, z) => {
    const n = new TransformNode(`fair_${name}`, scene);
    n.parent = root;
    n.position.set(x, y, z);
    return n;
  };
  const lit = (name, [r, ra, rb], node) => {
    mesh(r, name, mats.paint, node);
    mesh(ra, `${name}A`, mats.bulbsA, node);
    mesh(rb, `${name}B`, mats.bulbsB, node);
  };
  fence(k, GROUNDS.fair);
  arch(k, a, b, "FUNFAIR");
  for (const [u, w, turn, sign, colour] of STALLS) k.put(stall(sign, colour), u, 0, w, turn * (Math.PI / 2));
  // Strings of lights over the way through, and flags between the poles.
  POLES.forEach((w, i) => {
    for (const s of [-1, 1]) {
      k.drum(s * 9.3, w, 0, 6, 0.1, 0.07, WHITE, 8);
      k.ball(s * 9.3, 6.1, w, 0.16, 0.16, 0.16, YELLOW, 8, 5);
      if (i) bunting(k, [s * 9.3, 5.9, POLES[i - 1]], [s * 9.3, 5.9, w], 14, 0.5);
    }
    bulbs(a, b, [-9.3, 5.9, w], [9.3, 5.9, w], 25, 0.7);
  });
  // The big wheel's legs and platform.
  const [wu, ww] = WHEEL;
  k.box(wu, 0.25, ww - 0.6, 8, 0.25, 3.2, BLUE);
  for (const z of [-1.9, 1.9]) {
    for (const s of [-1, 1]) {
      k.tube([wu + s * 7, 0.3, ww + z], [wu, HUB, ww + z], 0.26, WHITE, 8);
      for (let i = 1; i < 9; i++) (i % 2 ? a : b).ball(wu + s * (7 - i * 0.78), 0.3 + i * 1.8, ww + z + Math.sign(z) * 0.3, 0.13, 0.13, 0.13, YELLOW, 5, 3);
    }
    k.tube([wu - 3.8, 7.6, ww + z], [wu + 3.8, 7.6, ww + z], 0.16, WHITE, 6);
  }
  k.tube([wu, HUB, ww - 2.1], [wu, HUB, ww + 2.1], 0.5, RED, 12);
  const [cu, cw] = CAROUSEL;
  const [tu, tw] = CUPS;
  k.drum(cu, cw, 0, 0.4, 6.4, 6.2, stripes(RED, CREAM, 2), 32);
  k.drum(tu, tw, 0, 0.3, 6.5, 6.3, stripes(PURPLE, PINK, 2), 32);
  // The swinging ship's frame.
  const [su, sw] = SHIP;
  k.box(su, 0.15, sw, 7, 0.15, 2.4, GREEN);
  for (const z of [-2, 2]) {
    for (const s of [-1, 1]) {
      k.tube([su + s * 4.2, 0.2, sw + z], [su, 9.4, sw + z], 0.2, YELLOW, 8);
      for (let i = 1; i < 8; i++) (i % 2 ? b : a).ball(su + s * (4.2 - i * 0.52), 0.2 + i * 1.15, sw + z + Math.sign(z) * 0.24, 0.11, 0.11, 0.11, RED, 5, 3);
    }
  }
  k.tube([su, 9.4, sw - 2.2], [su, 9.4, sw + 2.2], 0.24, RED, 10);
  helterSkelter(k, a, b);
  // Two sellers' bunches of balloons.
  for (const [u, w] of [[-7.8, 28], [15.2, 31.5]]) {
    for (let i = 0; i < 11; i++) {
      const r = 0.22 * Math.sqrt(i);
      const top = [u + Math.sin(i * 2.4) * r, 2.9 + (i % 3) * 0.32, w + Math.cos(i * 2.4) * r];
      k.ball(...top, 0.21, 0.26, 0.21, PARTY[i % 7], 8, 6);
      k.tube([u, 1.1, w], [top[0], top[1] - 0.25, top[2]], 0.008, WHITE, 3);
    }
    k.drum(u, w, 0, 1.1, 0.3, 0.12, RED, 10);
  }

  // What moves.
  const wheel = pivot("wheel", wu, HUB, ww);
  lit("rim", bigWheel(), wheel);
  const carousel = pivot("carousel", cu, 0.4, cw);
  lit("carousel", carouselTop(), carousel);
  const cups = pivot("cups", tu, 0.3, tw);
  mesh(teapot(), "teapot", mats.paint, cups);
  const ship = pivot("ship", su, 9.4, sw);
  mesh(swingShip(), "ship", mats.paint, ship);
  const castle = pivot("castle", CASTLE[0], 0, CASTLE[1]);
  mesh(bouncyCastle(), "castle", mats.paint, castle);
  const pods = mesh(cabin(), "pods");
  const horses = mesh(horse(WHITE), "horses", mats.paint, carousel);
  const teacups = mesh(teacup(), "teacups", mats.paint, cups);
  mesh(k, "still");
  mesh(a, "bulbsA", mats.bulbsA);
  mesh(b, "bulbsB", mats.bulbsB);
  return { root, meshes, wheel, pods, carousel, horses, cups, teacups, ship, castle, size: { RIM, HUB, PODS, WHEEL } };
}

// A low striped fence round the ground, with the way in left open.
function fence(k, { half, back }) {
  const U = half - 0.5;
  const F = YARD + 1;
  const B = back - 0.5;
  const run = (u0, w0, u1, w1) => {
    const l = Math.hypot(u1 - u0, w1 - w0);
    const n = Math.round(l / 2);
    const along = Math.abs(u1 - u0) > Math.abs(w1 - w0);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const h = l / n / 2 - 0.02;
      k.box(lerp(u0, u1, t), 0.55, lerp(w0, w1, t), along ? h : 0.04, 0.35, along ? 0.04 : h, i % 2 ? WHITE : PARTY[(i >> 1) % 7]);
    }
    for (let i = 0; i <= n; i++) k.box(lerp(u0, u1, i / n), 0.5, lerp(w0, w1, i / n), 0.06, 0.5, 0.06, WHITE);
  };
  run(-U, F, -WAY, F);
  run(WAY, F, U, F);
  run(-U, F, -U, B);
  run(U, F, U, B);
  run(-U, B, U, B);
}

// The arch over the way in.
function arch(k, a, b, name) {
  const w = YARD + 1;
  for (const s of [-1, 1]) {
    k.drum(s * WAY, w, 0, 7.4, 0.4, 0.34, stripes(name === "FUNFAIR" ? RED : BLUE, WHITE, 2), 12);
    k.ball(s * WAY, 7.7, w, 0.5, 0.5, 0.5, YELLOW, 10, 8);
    bulbs(a, b, [s * WAY, 0.8, w - 0.45], [s * WAY, 5, w - 0.45], 9, 0, 0.13);
  }
  k.box(0, 6.3, w, WAY - 0.35, 0.85, 0.1, YELLOW);
  k.sign(name, 0, 6.3, w - 0.12, 13.8, 1.5);
  k.sign(name, 0, 6.3, w + 0.12, 13.8, 1.5, true);
  for (const y of [5.4, 7.2]) bulbs(a, b, [-WAY + 0.6, y, w - 0.14], [WAY - 0.6, y, w - 0.14], 27, 0, 0.13);
}

// Little flags on a string.
function bunting(k, p, q, n, sag) {
  const at = (t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t - sag * 4 * t * (1 - t), p[2] + (q[2] - p[2]) * t];
  const l = Math.hypot(q[0] - p[0], q[2] - p[2]) || 1;
  const face = [(q[2] - p[2]) / l, 0, -(q[0] - p[0]) / l];
  for (let i = 0; i < n; i++) {
    const [a, b] = [at((i + 0.12) / n), at((i + 0.88) / n)];
    const tip = [(a[0] + b[0]) / 2, a[1] - 0.55, (a[2] + b[2]) / 2];
    for (const s of [1, -1]) {
      const f = face.map((v) => v * s);
      const v = [a, b, tip].map((x) => k.vertex(x, f, PARTY[i % 7]));
      k.addTriangle(v[0], v[1], v[2], f);
    }
    k.tube(at(i / n), at((i + 1) / n), 0.015, WHITE, 3);
  }
}

// --- The car show --------------------------------------------------------------

// Where its cars stand, either side of the carpet, and which way each faces
// (to the middle, turned a little to the way in).
export const BAYS = [11, 16.5, 22, 27.5, 33].flatMap((w) => [-1, 1].map((s) => [s * 12.5, w, -s * (Math.PI / 2 + 0.35)]));
export const STAR = [...STAGE, 0.42]; // the one on the turntable, this far off the ground

// A big white tent, its counter at the front.
function tent(sign, edge, roof) {
  const t = new Kit();
  for (const x of [-3.9, 3.9]) for (const z of [-2.9, 2.9]) t.drum(x, z, 0, 2.7, 0.07, 0.07, WHITE, 6);
  const corners = [[-4.2, -3.2], [4.2, -3.2], [4.2, 3.2], [-4.2, 3.2]];
  for (let i = 0; i < 4; i++) {
    const [p, q] = [corners[i], corners[(i + 1) % 4]];
    const n = [(p[0] + q[0]) / 2, 5, (p[1] + q[1]) / 2];
    const up = n.map((v) => v / Math.hypot(...n));
    for (const g of [1, -1]) {
      const f = up.map((v) => v * g);
      const v = [[p[0], 2.6, p[1]], [q[0], 2.6, q[1]], [0, 4.9, 0]].map((c) => t.vertex([c[0], c[1] - (g < 0 ? 0.03 : 0), c[2]], f, roof));
      t.addTriangle(v[0], v[1], v[2], f);
    }
    t.flat([p[0], 2.2, p[1]], [q[0], 2.2, q[1]], [q[0], 2.6, q[1]], [p[0], 2.6, p[1]], [Math.sign(p[0] + q[0]), 0, Math.sign(p[1] + q[1])], edge);
  }
  t.box(0, 0.5, -2.2, 3.5, 0.5, 0.4, WHITE);
  for (let i = 0; i < 6; i++) t.drum(-2.8 + i * 1.1, -2.2, 1, 1.3, 0.12, 0.12, PARTY[i], 8);
  t.box(0, 3, -3.25, 1.65, 0.48, 0.04, WHITE);
  t.sign(sign, 0, 3, -3.3, 3.2, 0.9);
  return t;
}

export function buildShow(scene, mats) {
  const root = new TransformNode("carShow", scene);
  const k = new Kit();
  const a = new Kit();
  const b = new Kit();
  fence(k, GROUNDS.show);
  arch(k, a, b, "CAR SHOW");
  // The red carpet up to the turntable.
  const strip = (u0, u1, y, colour) => k.flat([u0, y, YARD + 1], [u1, y, YARD + 1], [u1, y, STAGE[1]], [u0, y, STAGE[1]], [0, 1, 0], colour);
  strip(-2.2, 2.2, 0.03, RED);
  for (const s of [-1, 1]) strip(Math.min(s * 2.2, s * 2.4), Math.max(s * 2.2, s * 2.4), 0.032, YELLOW);
  k.drum(STAGE[0], STAGE[1], 0, 0.4, 4.2, 4, BLACK, 36);
  k.drum(STAGE[0], STAGE[1], 0.4, 0.42, 3.5, 3.5, STEEL, 36);
  for (let i = 0; i < 28; i++) (i % 2 ? a : b).ball(STAGE[0] + Math.sin(round(i, 28)) * 4.15, 0.22, STAGE[1] + Math.cos(round(i, 28)) * 4.15, 0.1, 0.1, 0.1, SKY, 5, 3);
  // A mat under each car, and a little card on a stand telling you about it.
  BAYS.forEach(([u, w, yaw], i) => {
    const m = new Kit();
    m.box(0, 0.015, 0, 1.45, 0.012, 2.6, i % 4 < 2 ? [0.12, 0.12, 0.14] : [0.05, 0.1, 0.24]);
    m.box(1.7, 0.5, 2.2, 0.03, 0.5, 0.03, STEEL);
    m.box(1.7, 1.05, 2.2, 0.3, 0.2, 0.02, WHITE, -0.4);
    k.put(m, u, 0, w, yaw);
  });
  k.put(tent("DRINKS", BLUE, WHITE), -19, 0, 38.5);
  k.put(tent("HOT DOGS", RED, CREAM), 19, 0, 38.5);
  // Tall flags down both sides, with lights strung between them.
  POLES.forEach((w, i) => {
    for (const s of [-1, 1]) {
      k.drum(s * 22.5, w, 0, 7, 0.08, 0.05, WHITE, 8);
      const c = PARTY[(i * 2 + (s > 0 ? 1 : 0)) % 7];
      for (const g of [1, -1]) k.flat([s * 22.5, 3.2, w + g * 0.01], [s * 21.5, 3.4, w + g * 0.01], [s * 21.5, 6.6, w + g * 0.01], [s * 22.5, 6.9, w + g * 0.01], [0, 0, g], c);
      if (i) bulbs(a, b, [s * 22.5, 6.6, POLES[i - 1]], [s * 22.5, 6.6, w], 11, 0.6);
    }
  });
  bulbs(a, b, [-22.5, 6.6, 42], [22.5, 6.6, 42], 41, 1.2);
  const meshes = [k.mesh("show_still", scene, mats.paint, root), a.mesh("show_bulbsA", scene, mats.bulbsA, root), b.mesh("show_bulbsB", scene, mats.bulbsB, root)];
  return { root, meshes };
}
