import { createNoise2D, fbm, smoothstep, lerp, clamp } from "../noise.js";
import { ISLANDS, EXTRA_ROADS, CONNECTORS, COUNTRY_ROADS, DRAG_STRIPS, DRAG_STRIP, ROAD_HALF_WIDTH } from "./layout.js";
import { halfWidthAt } from "./motorway.js";
import { buildCurve } from "./network.js";
import { apronHeight, apronOutline } from "./junctions.js";
import { ISLAND_R } from "./roundabouts.js";
import { carveRiver } from "./rivers.js";
import { airportLevel, levelForAirport } from "./airportGround.js";
import { levelForVolcano, volcanoLevel } from "./volcanoGround.js";

const CELL = 2; // physics height grid spacing in metres
const GROUND_STEP = 6; // terrain.js: metres between the drawn ground's points
const ROAD_BLEND = 34; // width of the cut / fill slope beside the road
const SEA_FLOOR = -24;
const WOBBLE = 80; // the most the coast wanders in or out from its even line

// Crags and sea cliffs change the land shape, so they are kept away from
// everything placed against it. KEEP is how close they may come (metres) to a
// town, landmark (and the hill it stands on) or drag strip; roads get
// ROAD_PAD more, because fuel stations and their levelled ground reach that far
// back from the road and are planned only after the land exists.
const KEEP = 150;
const ROAD_PAD = 45;
// The country roads have no fuel stations, so the crags may come nearer to
// them (from about 140 m away rather than 240 m): they keep their hills.
const COUNTRY_PAD = -60;
const KEEP_CELL = 10; // the distance grid behind that test
// The grid's distances run slightly long (up to 8.3 % across diagonals, plus
// a cell or so from sampling it), so changes start a safe margin further
// out, and fade in over the next FADE metres.
const KEEP_START = KEEP * 1.083 + 3.5 * KEEP_CELL;
const FADE = 110;

// Points every 4 m along every road in the layout (shared by all the
// islands), and along the country roads.
let roadPoints = null;
let countryPoints = null;
function roadSamples() {
  roadPoints ??= [
    ...ISLANDS.map((isl) => buildCurve(isl.road, 4, true)),
    ...EXTRA_ROADS.map((r) => buildCurve(r.points, 4, false)),
    ...CONNECTORS.map((c) => buildCurve(c.points, 4, false)),
  ].flat();
  return roadPoints;
}
function countrySamples() {
  countryPoints ??= COUNTRY_ROADS.flatMap((r) => buildCurve(r.points, 4, false));
  return countryPoints;
}

// The height of an airport's or volcano's made ground, or null away from one.
function levelGround(x, z) {
  return volcanoLevel(x, z) ?? airportLevel(x, z);
}

// One country: its natural ground shape, plus a height grid with the roads
// carved in, used for both drawing and driving.
export class Island {
  constructor(def) {
    this.def = def;
    this.noiseA = createNoise2D(def.seed);
    this.noiseB = createNoise2D(def.seed + 11);
    this.noiseC = createNoise2D(def.seed + 23);
    this.minX = def.cx - def.half;
    this.minZ = def.cz - def.half;
    this.size = Math.round((2 * def.half) / CELL) + 1;
    this.cell = CELL;
    this.noiseD = createNoise2D(def.seed + 37);
    // (Before anything below asks for the natural height.)
    this._buildKeepOut();
    // Flat ground under landmarks, at whatever height the land is there.
    this.plateaus = def.landmarks.filter((lm) => lm.plateau !== false).map((lm) => ({
      x: lm.x,
      z: lm.z,
      r: (lm.base ?? 40) * 0.75 + 25,
      h: Math.max(4, this._natural(lm.x, lm.z)),
    }));
    // Extra hills some landmarks stand on (the Hollywood sign), centred dz metres south of them.
    this.hills = def.landmarks.filter((lm) => lm.hill).map((lm) => ({ x: lm.x, z: lm.z + (lm.hill.dz ?? 0), r: lm.hill.r, h: lm.hill.h }));
    // Each town sits on flat ground at about the height the land has there.
    for (const t of def.towns) {
      if (t.height !== undefined) continue;
      let sum = 0;
      let n = 0;
      for (let i = 0; i <= 6; i++) {
        for (let j = 0; j <= 4; j++) {
          sum += this._natural(t.cx + (i / 6 - 0.5) * 2 * t.hx, t.cz + (j / 4 - 0.5) * 2 * t.hz);
          n++;
        }
      }
      t.height = Math.max(4, sum / n);
    }
  }

  contains(x, z) {
    return x >= this.minX && z >= this.minZ && x <= this.minX + 2 * this.def.half && z <= this.minZ + 2 * this.def.half;
  }

  // How much (0..1) a point belongs to a town's flat ground, and that town's height.
  townBlend(x, z, margin) {
    let w = 0;
    let h = 0;
    for (const t of this.def.towns) {
      const dx = Math.max(Math.abs(x - t.cx) - t.hx, 0);
      const dz = Math.max(Math.abs(z - t.cz) - t.hz, 0);
      if (dx >= margin || dz >= margin) continue;
      const tw = 1 - smoothstep(0, margin, Math.hypot(dx, dz));
      if (tw > w) {
        w = tw;
        h = t.height;
      }
    }
    return { w, h };
  }

  townWeight(x, z, margin) {
    return this.townBlend(x, z, margin).w;
  }

  // A coarse grid of the distance to the nearest thing the land must not move
  // under (see KEEP above), from the layout alone: the roads aren't built yet.
  // Distances are filled in exactly near each thing, then spread outwards
  // (a two-pass chamfer sweep).
  _buildKeepOut() {
    const n = Math.ceil((2 * this.def.half) / KEEP_CELL) + 1;
    const dist = new Float32Array(n * n).fill(1e6);
    const { minX, minZ } = this;
    // Every cell within `reach` of (x, z) gets `f(cellX, cellZ)` if that's nearer.
    const near = (x, z, reach, f) => {
      const i0 = Math.max(0, Math.floor((x - reach - minX) / KEEP_CELL));
      const i1 = Math.min(n - 1, Math.ceil((x + reach - minX) / KEEP_CELL));
      const j0 = Math.max(0, Math.floor((z - reach - minZ) / KEEP_CELL));
      const j1 = Math.min(n - 1, Math.ceil((z + reach - minZ) / KEEP_CELL));
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const k = j * n + i;
          const v = f(minX + i * KEEP_CELL, minZ + j * KEEP_CELL);
          if (v < dist[k]) dist[k] = v;
        }
      }
    };
    const point = (px, pz, pad, reach = 3 * KEEP_CELL) => near(px, pz, reach, (x, z) => Math.hypot(x - px, z - pz) - pad);
    // Roads (every country's: the bridges reach across), padded for fuel stations.
    for (const [x, z] of roadSamples()) if (this._nearGrid(x, z, 3 * KEEP_CELL)) point(x, z, ROAD_PAD);
    for (const [x, z] of countrySamples()) if (this._nearGrid(x, z, 3 * KEEP_CELL)) point(x, z, COUNTRY_PAD);
    // Towns (their parks reach a little beyond, but stay well inside the main street's padding).
    for (const t of this.def.towns) {
      near(t.cx, t.cz, Math.max(t.hx, t.hz) + 3 * KEEP_CELL, (x, z) => Math.hypot(Math.max(Math.abs(x - t.cx) - t.hx, 0), Math.max(Math.abs(z - t.cz) - t.hz, 0)));
    }
    // Landmarks (sea ones included) and the hills some stand on.
    for (const lm of this.def.landmarks) {
      const r = (lm.base ?? 30) / 2;
      point(lm.x, lm.z, r, r + 3 * KEEP_CELL);
      if (lm.hill) point(lm.x, lm.z + (lm.hill.dz ?? 0), lm.hill.r, lm.hill.r + 3 * KEEP_CELL);
    }
    // Drag strips: their whole length and levelled apron (barriers, grandstand,
    // flags), and their link roads, padded like the other roads.
    for (const s of DRAG_STRIPS) {
      const pad = DRAG_STRIP.apron + 8;
      for (let u = -10; u <= (s.length ?? 702) + 10; u += 4) point(s.x + Math.sin(s.heading) * u, s.z + Math.cos(s.heading) * u, pad, pad + 3 * KEEP_CELL);
      if (s.link) for (const [x, z] of buildCurve(s.link, 4, false)) if (this._nearGrid(x, z, 3 * KEEP_CELL)) point(x, z, ROAD_PAD);
    }
    // Spread outwards: forward then backward over the grid.
    const D = KEEP_CELL * Math.SQRT2;
    const relax = (k, k2, w) => {
      if (dist[k2] + w < dist[k]) dist[k] = dist[k2] + w;
    };
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const k = j * n + i;
        if (i > 0) relax(k, k - 1, KEEP_CELL);
        if (j > 0) {
          relax(k, k - n, KEEP_CELL);
          if (i > 0) relax(k, k - n - 1, D);
          if (i < n - 1) relax(k, k - n + 1, D);
        }
      }
    }
    for (let j = n - 1; j >= 0; j--) {
      for (let i = n - 1; i >= 0; i--) {
        const k = j * n + i;
        if (i < n - 1) relax(k, k + 1, KEEP_CELL);
        if (j < n - 1) {
          relax(k, k + n, KEEP_CELL);
          if (i < n - 1) relax(k, k + n + 1, D);
          if (i > 0) relax(k, k + n - 1, D);
        }
      }
    }
    // Turned into how freely (0..1) the land may be reshaped, and how much of
    // a sea cliff each spot gets (a slow noise, so a coarse grid is plenty).
    const free = new Float32Array(n * n);
    const cliff = new Float32Array(n * n);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const k = j * n + i;
        if (dist[k] <= KEEP_START) continue;
        free[k] = smoothstep(KEEP_START, KEEP_START + FADE, dist[k]);
        const x = minX + i * KEEP_CELL;
        const z = minZ + j * KEEP_CELL;
        cliff[k] = free[k] * smoothstep(0.12, 0.36, fbm(this.noiseD, x / 700 + 3.7, z / 700 - 1.9, 2));
      }
    }
    this.keepOut = { n, free, cliff };
  }

  _nearGrid(x, z, margin) {
    return x >= this.minX - margin && z >= this.minZ - margin && x <= this.minX + 2 * this.def.half + margin && z <= this.minZ + 2 * this.def.half + margin;
  }

  // One of the keep-out grids at (x, z), blended between its cells.
  _keepAt(grid, x, z) {
    const n = this.keepOut.n;
    const fx = clamp((x - this.minX) / KEEP_CELL, 0, n - 1.001);
    const fz = clamp((z - this.minZ) / KEEP_CELL, 0, n - 1.001);
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const tx = fx - i;
    const tz = fz - j;
    const k = j * n + i;
    return (grid[k] * (1 - tx) + grid[k + 1] * tx) * (1 - tz) + (grid[k + n] * (1 - tx) + grid[k + n + 1] * tx) * tz;
  }

  // How freely (0..1) the land may be reshaped here: 0 near anything built.
  _freedom(x, z) {
    return this._keepAt(this.keepOut.free, x, z);
  }

  // Desert dunes: 0 in the hollows, 1 on the crests (terrain.js shades by it too).
  dune(x, z) {
    const d = 1 - Math.abs(this.noiseB((x + z * 0.4) / 110, (z - x * 0.2) / 260));
    return d * d;
  }

  // Land shape before towns, landmarks and roads.
  _natural(x, z) {
    const d = this.def;
    const lx = x - d.cx;
    const lz = z - d.cz;
    // How far out towards the sea this is (the coast is at about d.coast).
    // (Worked out from the noise only where it could matter: this runs for
    // millions of points as the game loads.)
    let reach = Math.max(Math.abs(lx), Math.abs(lz)) * 0.55 + Math.sqrt(lx * lx + lz * lz) * 0.45;
    if (reach > d.coast + 40 + WOBBLE) return SEA_FLOOR;
    if (reach > d.coast - 330 - WOBBLE) {
      reach += fbm(this.noiseB, x / 320, z / 320, 3) * 70;
      if (reach >= d.coast + 40) return SEA_FLOOR;
    }
    let land;
    if (d.climate === "desert") {
      // Long sand dunes on a gently rolling plain.
      land = 7 + fbm(this.noiseA, x / 700, z / 700, 4) * 14 * d.relief + this.dune(x, z) * 9;
    } else {
      land = 10 + fbm(this.noiseA, x / 650, z / 650, 5) * 42 * d.relief;
      const r = 1 - Math.abs(this.noiseB(x / 380, z / 380));
      land += r * r * 22 * d.relief;
      land += fbm(this.noiseC, x / 120 + 31.7, z / 120 - 11.3, 3) * 5;
    }
    const coastal = reach > d.coast - 330 && reach < d.coast + 40;
    // (Only high ground and the coast get reshaped, so only they need asking.)
    const free = land > 24 || coastal ? this._freedom(x, z) : 0;
    // Craggy tops: ridged noise (sharp crests where the noise crosses zero)
    // on the high ground, away from anything built.
    if (free > 0 && land > 24) {
      const r1 = 1 - Math.abs(this.noiseD(x / 150, z / 150));
      const r2 = 1 - Math.abs(this.noiseD(x / 55 + 17.3, z / 55 - 8.1));
      land += (r1 * r1 * r1 * 15 + r2 * r2 * 5 - 5) * smoothstep(24, 40, land) * free;
    }
    // No inland lakes: keep land above the water away from the shore.
    land = Math.max(land, 3.5 + fbm(this.noiseC, x / 90, z / 90, 2) * 1.5);
    // Shoreline: land eases down to a beach, then drops to the sea floor.
    let shore = lerp(land, 2.5, smoothstep(d.coast - 320, d.coast - 120, reach));
    // Low sea cliffs on some stretches of coast: the land stays up almost to
    // the water, then drops straight in. The beach stays everywhere else.
    if (free > 0 && coastal) {
      const cliff = this._keepAt(this.keepOut.cliff, x, z);
      if (cliff > 0) {
        const top = Math.max(lerp(land, 9, smoothstep(d.coast - 330, d.coast - 150, reach) * 0.8), 7 + fbm(this.noiseC, x / 60, z / 60, 2) * 3);
        shore = lerp(shore, lerp(top, -4, smoothstep(d.coast - 142, d.coast - 122, reach)), cliff);
      }
    }
    return lerp(shore, SEA_FLOOR, smoothstep(d.coast - 120, d.coast + 40, reach));
  }

  // The land before any road: with the rivers cut into it (rivers.js), or as
  // it would be without them.
  baseHeight(x, z) {
    return carveRiver(this.dryHeight(x, z), x, z);
  }

  dryHeight(x, z) {
    // (Where the ground is level, at a town, airport or volcano, the land's
    // own shape isn't needed.)
    const level = levelGround(x, z);
    if (level !== null) return level;
    const town = this.townBlend(x, z, 90);
    if (town.w === 1) return levelForVolcano(levelForAirport(town.h, x, z), x, z);
    let h = this._natural(x, z);
    for (const k of this.hills) h += k.h * (1 - smoothstep(0, k.r, Math.hypot(x - k.x, z - k.z)));
    for (const p of this.plateaus) {
      if (Math.abs(x - p.x) < p.r + 50 && Math.abs(z - p.z) < p.r + 50) h = lerp(p.h, h, smoothstep(p.r, p.r + 50, Math.hypot(x - p.x, z - p.z)));
    }
    return levelForVolcano(levelForAirport(lerp(h, town.h, town.w), x, z), x, z);
  }

  // Build the height grid, carving in every road (or road piece) on this island.
  // (A wider road, a motorway, carves as if it were an ordinary one whose
  // middle is wider: distances are kept from its edge, plus an ordinary
  // road's half width, so whatever keeps clear of roads keeps clear of it.)
  buildGrid(network) {
    const { size, cell, minX, minZ } = this;
    const count = size * size;
    const heights = new Float32Array(count);
    const roadDist = new Float32Array(count).fill(1e6);
    const roadH = new Float32Array(count);
    // Under a flyover's deck the ground is what the other roads make it, not
    // the motorway: the road beneath keeps its own level (and its cutting or
    // bank), and the motorway's ramps don't spill in under the deck.
    // `lowDist`/`lowH` are the nearest ordinary (not motorway) road's.
    const underFlyover = new Uint8Array(count);
    const lowDist = new Float32Array(count).fill(1e6);
    const lowH = new Float32Array(count);
    const reach = ROAD_HALF_WIDTH + ROAD_BLEND + 4;
    const maxX = minX + (size - 1) * cell;
    const maxZ = minZ + (size - 1) * cell;

    for (const road of network.roads) {
      const { points, heights: rh, count: n, closed, bridge } = road;
      const segs = closed ? n : n - 1;
      // The grid squares each piece of the road reaches: [x0, x1, z0, z1], or null.
      const boxOf = (i) => {
        // (A road's end where it joins another is the junction's apron instead: below.)
        if (i >= segs || road.trims?.some(([a, b]) => i >= a && i < b)) return null;
        const j = (i + 1) % n;
        const a = points[i];
        const b = points[j];
        const wide = reach + Math.max(halfWidthAt(road, i), halfWidthAt(road, j)) - ROAD_HALF_WIDTH;
        const loX = Math.min(a[0], b[0]) - wide;
        const hiX = Math.max(a[0], b[0]) + wide;
        const loZ = Math.min(a[1], b[1]) - wide;
        const hiZ = Math.max(a[1], b[1]) + wide;
        if (hiX < minX || loX > maxX || hiZ < minZ || loZ > maxZ) return null;
        return [
          Math.max(0, Math.floor((loX - minX) / cell)),
          Math.min(size - 1, Math.ceil((hiX - minX) / cell)),
          Math.max(0, Math.floor((loZ - minZ) / cell)),
          Math.min(size - 1, Math.ceil((hiZ - minZ) / cell)),
        ];
      };
      // Whether two pieces are alike: as wide all along, and both or neither a bridge.
      const deckAt = (i) => bridge[i] && bridge[(i + 1) % n];
      const alike = (i, k) => {
        const w = halfWidthAt(road, i);
        return !!deckAt(i) === !!deckAt(k) && halfWidthAt(road, (i + 1) % n) === w && halfWidthAt(road, k) === w && halfWidthAt(road, (k + 1) % n) === w;
      };
      let before = null;
      let box = null;
      let after = boxOf(0);
      for (let i = 0; i < segs; i++) {
        const j = (i + 1) % n;
        before = box;
        box = after;
        after = boxOf(i + 1);
        if (!box) continue;
        // Over water it is a bridge: it counts for distance (so trees keep
        // clear) but doesn't carve the ground.
        const deck = bridge[i] && bridge[j];
        const flyover = deck && !!road.flyover?.has(i) && road.flyover.has(j);
        const a = points[i];
        const b = points[j];
        const [gx0, gx1, gz0, gz1] = box;
        const abx = b[0] - a[0];
        const abz = b[1] - a[1];
        const abLen2 = abx * abx + abz * abz || 1e-6;
        const back = before && alike(i - 1, i) ? before : null;
        const ahead = after && alike(i, j) ? after : null;
        // (Which way the next piece goes.)
        const c = points[(j + 1) % n];
        const bcx = c[0] - b[0];
        const bcz = c[1] - b[1];
        const ha = rh[i];
        const hb = rh[j];
        // (A slip road's flat strip is a little wider: banks rise close beside it.)
        const extra = road.slip ? 3 : 0;
        const wa = halfWidthAt(road, i) + extra - ROAD_HALF_WIDTH;
        const wb = halfWidthAt(road, j) + extra - ROAD_HALF_WIDTH;
        for (let gz = gz0; gz <= gz1; gz++) {
          const z = minZ + gz * cell;
          for (let gx = gx0; gx <= gx1; gx++) {
            const x = minX + gx * cell;
            let t = ((x - a[0]) * abx + (z - a[1]) * abz) / abLen2;
            // (A point behind this piece is at least as near the one before,
            // and one past its end and ahead along the next is nearer that
            // one: if that piece reaches it too, leave it to that one. It is
            // most of them.)
            if (t < 0) {
              if (back && gx >= back[0] && gx <= back[1] && gz >= back[2] && gz <= back[3]) continue;
              t = 0;
            } else if (t > 1) {
              if (ahead && (x - b[0]) * bcx + (z - b[1]) * bcz > 0 && gx >= ahead[0] && gx <= ahead[1] && gz >= ahead[2] && gz <= ahead[3]) continue;
              t = 1;
            }
            const ex = x - (a[0] + abx * t);
            const ez = z - (a[1] + abz * t);
            const d = Math.sqrt(ex * ex + ez * ez) - (wa + (wb - wa) * t);
            const idx = gz * size + gx;
            if (d < roadDist[idx]) {
              roadDist[idx] = d;
              roadH[idx] = deck ? NaN : ha + (hb - ha) * t;
              underFlyover[idx] = flyover ? 1 : 0;
            }
            if (!road.motorway && d < lowDist[idx]) {
              lowDist[idx] = d;
              lowH[idx] = deck ? NaN : ha + (hb - ha) * t;
            }
          }
        }
      }
    }

    // Junctions' aprons (junctions.js) count as road too, at their own
    // heights, so the ground is carved to their rounded corners: a point
    // inside one as if a metre inside a road's edge, one outside as far
    // from a road's edge as it is from the apron.
    const MARGIN = 12;
    for (const jn of network.joins ?? []) {
      const ring = apronOutline(jn);
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (const [px, pz] of ring) {
        x0 = Math.min(x0, px);
        x1 = Math.max(x1, px);
        z0 = Math.min(z0, pz);
        z1 = Math.max(z1, pz);
      }
      if (x1 + MARGIN < minX || x0 - MARGIN > maxX || z1 + MARGIN < minZ || z0 - MARGIN > maxZ) continue;
      const gx0 = Math.max(0, Math.floor((x0 - MARGIN - minX) / cell));
      const gx1 = Math.min(size - 1, Math.ceil((x1 + MARGIN - minX) / cell));
      const gz0 = Math.max(0, Math.floor((z0 - MARGIN - minZ) / cell));
      const gz1 = Math.min(size - 1, Math.ceil((z1 + MARGIN - minZ) / cell));
      for (let gz = gz0; gz <= gz1; gz++) {
        const z = minZ + gz * cell;
        for (let gx = gx0; gx <= gx1; gx++) {
          const x = minX + gx * cell;
          const idx = gz * size + gx;
          let d;
          let h = apronHeight(jn, x, z);
          if (h !== null) d = ROAD_HALF_WIDTH - 1;
          else {
            // (The nearest point of its outline.)
            let best = Infinity;
            for (let i = 0; i < ring.length; i++) {
              const a = ring[i];
              const b = ring[(i + 1) % ring.length];
              const abx = b[0] - a[0];
              const abz = b[1] - a[1];
              const t = clamp(((x - a[0]) * abx + (z - a[1]) * abz) / (abx * abx + abz * abz || 1e-6), 0, 1);
              const ex = x - a[0] - abx * t;
              const ez = z - a[1] - abz * t;
              const e = Math.sqrt(ex * ex + ez * ez);
              if (e < best) {
                best = e;
                h = a[2] + (b[2] - a[2]) * t;
              }
            }
            d = ROAD_HALF_WIDTH + best;
          }
          if (d < roadDist[idx]) {
            roadDist[idx] = d;
            roadH[idx] = h - 0.04;
            underFlyover[idx] = 0;
          }
          if (d < lowDist[idx]) {
            lowDist[idx] = d;
            lowH[idx] = h - 0.04;
          }
        }
      }
    }

    // A roundabout's island (roundabouts.js) counts as road too: the ground
    // under it is carved to the ring's level, just below its grass.
    for (const rb of network.roundabouts ?? []) {
      const gx0 = Math.max(0, Math.floor((rb.x - ISLAND_R - minX) / cell));
      const gx1 = Math.min(size - 1, Math.ceil((rb.x + ISLAND_R - minX) / cell));
      const gz0 = Math.max(0, Math.floor((rb.z - ISLAND_R - minZ) / cell));
      const gz1 = Math.min(size - 1, Math.ceil((rb.z + ISLAND_R - minZ) / cell));
      for (let gz = gz0; gz <= gz1; gz++) {
        const z = minZ + gz * cell;
        for (let gx = gx0; gx <= gx1; gx++) {
          const x = minX + gx * cell;
          if (Math.hypot(x - rb.x, z - rb.z) > ISLAND_R) continue;
          const idx = gz * size + gx;
          roadDist[idx] = lowDist[idx] = ROAD_HALF_WIDTH - 1;
          roadH[idx] = lowH[idx] = rb.level(x, z) - 0.04;
          underFlyover[idx] = 0;
        }
      }
    }

    for (let gz = 0; gz < size; gz++) {
      const z = minZ + gz * cell;
      for (let gx = 0; gx < size; gx++) {
        const x = minX + gx * cell;
        const idx = gz * size + gx;
        const under = underFlyover[idx] === 1;
        const d = under ? lowDist[idx] : roadDist[idx];
        const rh = under ? lowH[idx] : roadH[idx];
        const carved = d < reach && !Number.isNaN(rh);
        // (Right under a road the land's own height doesn't matter.)
        if (carved && d <= ROAD_HALF_WIDTH + 1) {
          heights[idx] = rh;
          continue;
        }
        const base = this.baseHeight(x, z);
        heights[idx] = carved ? lerp(rh, base, smoothstep(ROAD_HALF_WIDTH + 1, ROAD_HALF_WIDTH + 1 + ROAD_BLEND, d)) : base;
      }
    }
    this.heights = heights;
    this.roadDist = roadDist;

    // The drawn ground (terrain.js) has a point only every 6 m, too few to
    // follow a junction's curved edges: between a point under the road and
    // one up a bank it would rise over the edge. So round each junction's
    // edges (and its gravel edges, out to where they meet the ground), the
    // ground's triangles under them are lowered, each just enough, a few
    // times over (terrain.js and surface.js both apply it).
    this.groundCaps = new Map();
    const limits = []; // [x, z, the most the ground may be there]
    for (const jn of network.joins ?? []) {
      const ring = apronOutline(jn);
      if (!ring.some(([x, z]) => this.contains(x, z))) continue;
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i];
        const b = ring[(i + 1) % ring.length];
        const k = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])));
        for (let s = 0; s < k; s++) limits.push([lerp(a[0], b[0], s / k), lerp(a[1], b[1], s / k), lerp(a[2], b[2], s / k) - 0.06]);
      }
      // (And inside it: another road's carving may have left the ground higher.)
      for (let v = 0; v < jn.pos.length; v += 3) limits.push([jn.pos[v], jn.pos[v + 2], jn.pos[v + 1] - 0.06]);
      if (jn.town) continue;
      for (const sd of jn.sides) {
        for (const p of sd.pts) {
          limits.push([p.x + p.n[0] * 0.8, p.z + p.n[1] * 0.8, p.y - 0.1]);
          limits.push([p.x + p.n[0] * 1.6, p.z + p.n[1] * 1.6, p.y - 0.14]);
        }
      }
    }
    const ground = (i, j) => this.groundPoint(i, j);
    for (let pass = 0; pass < 6 && limits.length; pass++) {
      let moved = 0;
      for (const [x, z, top] of limits) {
        const fx = (x - minX) / GROUND_STEP;
        const fz = (z - minZ) / GROUND_STEP;
        const i = Math.floor(fx);
        const j = Math.floor(fz);
        const tx = fx - i;
        const tz = fz - j;
        // (terrain.js: triangles (i,j)(i+1,j)(i+1,j+1) and (i,j)(i+1,j+1)(i,j+1).)
        const corners = tx >= tz ? [[i, j], [i + 1, j], [i + 1, j + 1]] : [[i, j], [i + 1, j + 1], [i, j + 1]];
        const h00 = ground(i, j);
        const h11 = ground(i + 1, j + 1);
        const h = tx >= tz ? h00 + tx * (ground(i + 1, j) - h00) + tz * (h11 - ground(i + 1, j)) : h00 + tz * (ground(i, j + 1) - h00) + tx * (h11 - ground(i, j + 1));
        const over = h - top;
        if (over <= 0) continue;
        moved++;
        for (const [ci, cj] of corners) this.groundCaps.set(ci * 100003 + cj, ground(ci, cj) - over - 0.01);
      }
      if (!moved) break;
    }
  }

  // A drawn ground point's height (terrain.js: lattice point i, j, 6 m
  // apart): the grid's, tucked under a road it is near, and kept below a
  // junction's edges.
  groundPoint(i, j) {
    const x = this.minX + i * GROUND_STEP;
    const z = this.minZ + j * GROUND_STEP;
    let h = this.getHeight(x, z);
    if (this.getRoadDistance(x, z) < ROAD_HALF_WIDTH + 1.5) h -= 0.35;
    const cap = this.groundCaps?.get(i * 100003 + j);
    return cap === undefined ? h : Math.min(h, cap);
  }

  _index(x, z) {
    const fx = clamp((x - this.minX) / this.cell, 0, this.size - 1.001);
    const fz = clamp((z - this.minZ) / this.cell, 0, this.size - 1.001);
    return [fx, fz];
  }

  getHeight(x, z) {
    const [fx, fz] = this._index(x, z);
    const gx = Math.floor(fx);
    const gz = Math.floor(fz);
    const tx = fx - gx;
    const tz = fz - gz;
    const s = this.size;
    const H = this.heights;
    const h00 = H[gz * s + gx];
    const h10 = H[gz * s + gx + 1];
    const h01 = H[(gz + 1) * s + gx];
    const h11 = H[(gz + 1) * s + gx + 1];
    return (h00 * (1 - tx) + h10 * tx) * (1 - tz) + (h01 * (1 - tx) + h11 * tx) * tz;
  }

  getRoadDistance(x, z) {
    const [fx, fz] = this._index(x, z);
    return this.roadDist[Math.round(fz) * this.size + Math.round(fx)];
  }
}

export { SEA_FLOOR };
