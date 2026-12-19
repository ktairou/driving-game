import { ISLANDS, ROAD_HALF_WIDTH, SEA_LEVEL } from "./layout.js";
import { Island, SEA_FLOOR } from "./islands.js";
import { RoadNetwork } from "./network.js";
import { halfWidthAt } from "./motorway.js";
import { Surface } from "./surface.js";

const DECK_CELL = 24;
// With roads on top of others (a motorway on a bridge over a road), the
// surface under you is the highest one no more than this above where you
// are: so you drive up onto a bridge, but never jump up onto one overhead.
const STEP_UP = 1.5;
const SEAM = [[0.5, 0], [0, 0.5], [0.36, 0.36], [0.36, -0.36]];
const deckKey = (gx, gz) => (gx + 1000) * 4000 + (gz + 1000);

// The whole world: the islands, the sea between them, the roads and bridges.
// Everything that needs "how high is the ground here?" asks this.
export class World {
  constructor() {
    this.islands = ISLANDS.map((d) => new Island(d));
    this.network = new RoadNetwork(this);
    for (const isl of this.islands) isl.buildGrid(this.network);
    this._indexBridges();
    this.slabs = []; // raised flat areas such as pavements, added by the towns
    this.surface = new Surface(this); // what is drawn, for things resting on it (surface.js)
  }

  // Places kept free of trees and rocks: circles (fuel stations) and turned
  // rectangles (drag strips: half sizes hu along (ux, uz), hw across it).
  // (And the tracks through the forests: forestTracks.js.)
  isClear(x, z) {
    if (this.trackDistance && this.trackDistance(x, z) < this.trackClear) return false;
    return !this.clearAreas?.some((a) => {
      if (Math.abs(x - a.x) >= a.r || Math.abs(z - a.z) >= a.r) return false;
      if (!a.hu) return Math.hypot(x - a.x, z - a.z) < a.r;
      const rx = x - a.x;
      const rz = z - a.z;
      return Math.abs(rx * a.ux + rz * a.uz) < a.hu && Math.abs(rx * a.uz - rz * a.ux) < a.hw;
    });
  }

  // A raised flat area (a pavement): its top counts as the ground.
  addSlab(x0, x1, z0, z1, top) {
    this.slabs.push({ x0, x1, z0, z1, top });
  }

  islandById(id) {
    return this.islands.find((i) => i.def.id === id);
  }

  islandAt(x, z) {
    for (const i of this.islands) if (i.contains(x, z)) return i;
    return null;
  }

  // Natural ground, before roads (used while planning the roads).
  // (As baseHeight, but as if there were no rivers.)
  dryHeight(x, z) {
    const i = this.islandAt(x, z);
    return i ? i.dryHeight(x, z) : SEA_FLOOR;
  }

  baseHeight(x, z) {
    const i = this.islandAt(x, z);
    return i ? i.baseHeight(x, z) : SEA_FLOOR;
  }

  // Bridge decks, in a coarse grid for quick lookups.
  _indexBridges() {
    this.decks = new Map();
    for (const r of this.network.roads) {
      // (A motorway's deck, over the sea or on a flyover, reaches on a few
      // metres past each end, onto the land: just there the height grid
      // still feels the lower ground under the deck, a dip a fast car would
      // hop over, or drop into.)
      const ramp = new Set();
      if (r.motorway) for (let k = 0; k < r.count; k++) if (r.bridge[k]) for (let q = -3; q <= 3; q++) ramp.add(k + q);
      for (let i = 0; i + 1 < r.count; i++) {
        if (!r.bridge[i] && !r.bridge[i + 1] && !ramp.has(i)) continue;
        const a = r.points[i];
        this.addDeck(a, r.points[i + 1], r.heights[i], r.heights[i + 1], Math.max(halfWidthAt(r, i), halfWidthAt(r, i + 1)));
      }
    }
  }

  // A short piece of deck from a to b ([x, z], at heights ha and hb), hw each
  // side of that line. (No longer than a few metres: see deckHeight.)
  addDeck(a, b, ha, hb, hw) {
    const k = deckKey(Math.floor(a[0] / DECK_CELL), Math.floor(a[1] / DECK_CELL));
    if (!this.decks.has(k)) this.decks.set(k, []);
    this.decks.get(k).push({ a, b, ha, hb, hw });
  }

  // Height of a bridge deck under (x, z), or null when not on one. With `y`
  // (how high you are), only a deck you could be on: none more than STEP_UP
  // above you. Without, the highest.
  deckHeight(x, z, y) {
    const gx = Math.floor(x / DECK_CELL);
    const gz = Math.floor(z / DECK_CELL);
    let best = null;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const list = this.decks.get(deckKey(gx + dx, gz + dz));
        if (!list) continue;
        for (const s of list) {
          const abx = s.b[0] - s.a[0];
          const abz = s.b[1] - s.a[1];
          const len2 = abx * abx + abz * abz || 1e-6;
          let t = ((x - s.a[0]) * abx + (z - s.a[1]) * abz) / len2;
          if (t < -0.05 || t > 1.05) continue;
          t = Math.min(1, Math.max(0, t));
          const d = Math.hypot(x - (s.a[0] + abx * t), z - (s.a[1] + abz * t));
          if (d <= s.hw + 0.6) {
            const h = s.ha + (s.hb - s.ha) * t;
            if (y !== undefined && h > y + STEP_UP) continue;
            if (best === null || h > best) best = h;
          }
        }
      }
    }
    return best;
  }

  // Ground height (roads and bridges included) at any point. With `y` (how
  // high you are now), the surface you're on where roads pass over each
  // other: a bridge deck only if you could be on it (see STEP_UP), else the
  // ground or road beneath it. Without, the top surface (fine anywhere
  // nothing passes over anything).
  getHeight(x, z, y) {
    const i = this.islandAt(x, z);
    const h = i ? i.getHeight(x, z) : SEA_FLOOR;
    const deck = this.deckHeight(x, z, y);
    let top = deck !== null && deck > h ? deck : h;
    for (const s of this.slabs) {
      if (x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1 && s.top > top && (y === undefined || s.top <= y + STEP_UP)) top = s.top;
    }
    return top;
  }

  // The road's height in a slit between two pieces of it (asphalt close by on
  // both sides: where a road meets a junction), so wheels don't drop in. Else null.
  _seam(x, z, y) {
    for (const [dx, dz] of SEAM) {
      const a = this.surface.road(x + dx, z + dz, y, STEP_UP);
      if (!a?.core) continue;
      const b = this.surface.road(x - dx, z - dz, y, STEP_UP);
      if (b?.core) return (a.h + b.h) / 2;
    }
    return null;
  }

  // The drawn surface under (x, z), for things that rest on it: your car's
  // wheels, you on foot, parked cars (surface.js). Roads as drawn, the
  // terrain mesh as drawn, pads (drives, forecourts, strips), pavements.
  // With `y`, as getHeight: nothing more than STEP_UP above it.
  surfaceHeight(x, z, y) {
    const r = this.surface.road(x, z, y, STEP_UP);
    let top;
    const seam = r?.core ? null : this._seam(x, z, y);
    if (r?.core) top = r.h;
    else if (seam !== null) top = seam;
    else {
      const i = this.islandAt(x, z);
      const g = i ? this.surface.terrain(i, x, z) : SEA_FLOOR;
      top = r ? Math.max(r.h, g) : g;
    }
    for (const s of this.slabs) {
      if (x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1 && s.top > top && (y === undefined || s.top <= y + STEP_UP)) top = s.top;
    }
    return this.surface.pad(x, z, y, STEP_UP, top);
  }

  getNormal(x, z, e = 1.5, y) {
    const hl = this.getHeight(x - e, z, y);
    const hr = this.getHeight(x + e, z, y);
    const hd = this.getHeight(x, z - e, y);
    const hu = this.getHeight(x, z + e, y);
    const nx = hl - hr;
    const nz = hd - hu;
    const ny = 2 * e;
    const l = Math.hypot(nx, ny, nz);
    return [nx / l, ny / l, nz / l];
  }

  getRoadDistance(x, z) {
    const i = this.islandAt(x, z);
    return i ? i.getRoadDistance(x, z) : 1e6;
  }

  isWater(x, z, y) {
    return y < SEA_LEVEL - 0.4 && this.getHeight(x, z) < SEA_LEVEL;
  }
}
