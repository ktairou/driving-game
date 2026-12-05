// The playable previews' world (docs/preview-plan.md): the test street plus a
// house on a plot off its west side, with a drive, a garden and two floors
// to walk round. Engine-free, like world-geo.js: shapes as plain arrays,
// plus what the game logic needs (walls to bump into, floors and stairs to
// stand on, doors, lights, the TV). Babylon's left-handed frame: x east,
// y up, z north; a right-handed engine negates z.
import { Geo, buildStreet, TILE } from "./world-geo.js";
import { BUILDINGS, TREES, LAMPS, MAIN, SIDE, ROAD_HALF, PAVE, KERB, LANE } from "./scene-data.js";

export const PLOT = { x0: -50, x1: -6.5, z0: -42, z1: 0 };
export const GAP = [-39, -29]; // the drive's way in across the pavement
export const HOUSE = { x0: -40, x1: -28, z0: -26, z1: -10 };
export const F0 = 0.05; // ground floor
export const C0 = 3.0; // its ceiling
export const F1 = 3.2; // upstairs floor
export const C1 = 6.2; // its ceiling
export const START = { x: -LANE / 2, z: -100, yaw: 0 }; // where you start: northbound, left lane
export const PARK = { x: -30, z: -34, yaw: -Math.PI / 2 }; // on the drive, facing the back of the plot

// Plain surfaces: linear [r, g, b, metal, rough]. "glass" is see-through;
// "shade" (lamp shades) and "screen" (the TV) glow when switched on.
export const PLAIN = {
  roof: [0.16, 0.16, 0.18, 0, 0.8],
  window: [0.05, 0.07, 0.09, 0, 0.08],
  paint: [0.85, 0.85, 0.82, 0, 0.8],
  lamp: [0.12, 0.13, 0.14, 0.6, 0.4],
  wood: [0.3, 0.17, 0.08, 0, 0.45],
  tile: [0.55, 0.55, 0.52, 0, 0.3],
  white: [0.78, 0.78, 0.76, 0, 0.6],
  worktop: [0.04, 0.04, 0.05, 0, 0.25],
  steel: [0.62, 0.62, 0.64, 1, 0.3],
  fabric: [0.1, 0.14, 0.2, 0, 1],
  darkwood: [0.1, 0.06, 0.035, 0, 0.5],
  rug: [0.32, 0.05, 0.04, 0, 1],
  black: [0.01, 0.01, 0.012, 0, 0.2],
  linen: [0.72, 0.71, 0.67, 0, 0.9],
  glass: [0.08, 0.1, 0.12, 0, 0.05],
  shade: [0.85, 0.8, 0.7, 0, 0.7],
  screen: [0.01, 0.01, 0.012, 0, 0.15],
};
export const GLASS_ALPHA = 0.22;
export const LIGHT_COLOUR = [1, 0.8, 0.58]; // warm indoor bulbs
// Surfaces with colour, bump (normal) and ARM pictures (the game's set).
export const TEXTURED = new Set(["asphalt", "pavers", "grass", "brick", "plaster", "sandstone"]);
export { TILE };

// (The house is seen up close: its bricks repeat every 1.6 m, not the
// street buildings' 4 m, so each brick is near real size.)
const tileOf = (kind) => (kind === "brick" ? 1.6 : (TILE[kind] ?? 2));
const keepBuilding = (b) => !(b.x < 0 && b.z + b.d / 2 > PLOT.z0 - 4 && b.z - b.d / 2 < PLOT.z1 + 4);
const inGap = (z) => z > GAP[0] - 1 && z < GAP[1] + 1;

export function buildPlayWorld() {
  // ----- The street, as look A draws it (one shape per object) -----
  const geos = buildStreet({ merge: false, keep: keepBuilding, westGap: GAP });
  const colliders = []; // { x0, z0, x1, z1, y0, y1 }
  const floors = []; // { x0, z0, x1, z1, y }
  const ramps = []; // stairs: { xa (bottom), xb (top), z0, z1, ya, yb }
  const block = (x0, y0, z0, x1, y1, z1) => colliders.push({ x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1), y0, y1 });
  for (const b of BUILDINGS) if (keepBuilding(b)) block(b.x - b.w / 2, 0, b.z - b.d / 2, b.x + b.w / 2, b.h, b.z + b.d / 2);
  const lamps = LAMPS.filter((l) => !(l.x < 0 && inGap(l.z)));
  for (const l of lamps) block(l.x - 0.15, 0, l.z - 0.15, l.x + 0.15, 7, l.z + 0.15);
  // Pavements are 15 cm up.
  const ZS0 = SIDE.z - ROAD_HALF;
  const ZS1 = SIDE.z + ROAD_HALF;
  for (const [x0, z0, x1, z1] of [
    [-ROAD_HALF - PAVE, MAIN.z0, -ROAD_HALF, GAP[0]],
    [-ROAD_HALF - PAVE, GAP[1], -ROAD_HALF, MAIN.z1],
    [ROAD_HALF, MAIN.z0, ROAD_HALF + PAVE, ZS0],
    [ROAD_HALF, ZS1, ROAD_HALF + PAVE, MAIN.z1],
    [ROAD_HALF + PAVE, ZS0 - PAVE, SIDE.x1, ZS0],
    [ROAD_HALF + PAVE, ZS1, SIDE.x1, ZS1 + PAVE],
  ])
    floors.push({ x0, z0, x1, z1, y: KERB });

  // ----- The plot and house (one shape per surface for the whole house) -----
  const house = (kind) => {
    const key = `${kind}#house`;
    if (!geos.has(key)) geos.set(key, { kind, geo: new Geo() });
    return geos.get(key).geo;
  };
  // A solid box of one surface; `col`: something to bump into.
  const solid = (kind, x0, y0, z0, x1, y1, z1, { col = true, bottom = false } = {}) => {
    const [a0, a1] = [Math.min(x0, x1), Math.max(x0, x1)];
    const [b0, b1] = [Math.min(z0, z1), Math.max(z0, z1)];
    house(kind).box(a0, y0, b0, a1, y1, b1, tileOf(kind), false, bottom);
    if (col) block(a0, y0, b0, a1, y1, b1);
  };
  const flatOf = (kind, x0, z0, x1, z1, y) => house(kind).flat(x0, z0, x1, z1, y, tileOf(kind));

  // A straight wall with openings. axis "x": runs along x at z in [c0, c1];
  // axis "z": runs along z at x in [c0, c1]. From a0 to a1 along it, y0 to
  // y1 high. holes: { a0, a1, y0, y1, glass } (glass: a window pane that
  // also stops you walking through).
  const wall = (kind, axis, a0, a1, c0, c1, y0, y1, holes = []) => {
    const put = (p0, p1, q0, q1, opts) => (axis === "x" ? solid(kind, p0, q0, c0, p1, q1, c1, opts) : solid(kind, c0, q0, p0, c1, q1, p1, opts));
    const hs = holes.filter((h) => h.a1 > a0 && h.a0 < a1 && h.y1 > y0 && h.y0 < y1);
    // Cut the wall into upright strips at every hole's sides (holes may sit
    // one above another), then fill each strip between its holes.
    const cuts = [...new Set([a0, a1, ...hs.flatMap((h) => [h.a0, h.a1])])].filter((a) => a >= a0 && a <= a1).sort((p, q) => p - q);
    for (let k = 0; k + 1 < cuts.length; k++) {
      const [s0, s1] = [cuts[k], cuts[k + 1]];
      const inStrip = hs.filter((h) => h.a0 <= s0 && h.a1 >= s1).sort((p, q) => p.y0 - q.y0);
      let y = y0;
      for (const h of inStrip) {
        if (h.y0 > y) put(s0, s1, y, Math.min(h.y0, y1));
        y = Math.max(y, h.y1);
      }
      if (y < y1) put(s0, s1, y, y1);
    }
  };
  const panes = []; // windows: glass in the middle of the wall, once per wall line
  const pane = (axis, h, mid) => {
    if (axis === "x") solid("glass", h.a0, h.y0, mid - 0.01, h.a1, h.y1, mid + 0.01);
    else solid("glass", mid - 0.01, h.y0, h.a0, mid + 0.01, h.y1, h.a1);
  };

  const { x0: HX0, x1: HX1, z0: HZ0, z1: HZ1 } = HOUSE;
  const BR = 0.12; // brick skin
  const WT = 0.25; // whole outside wall
  const IX0 = HX0 + WT;
  const IX1 = HX1 - WT;
  const IZ0 = HZ0 + WT;
  const IZ1 = HZ1 - WT;
  const win = (a0, a1, y0, y1) => ({ a0, a1, y0, y1, glass: true });
  const FRONT_DOOR = { a0: -31.5, a1: -30.5, y0: F0, y1: 2.2 };
  // Outside walls: brick outside, plaster inside, windows through both.
  const outside = [
    // south (front, facing the drive)
    { axis: "x", a0: HX0, a1: HX1, c: [HZ0, HZ0 + BR], ci: [HZ0 + BR, IZ0], holes: [FRONT_DOOR, win(-38.5, -34.5, 0.8, 2.3), win(-38, -34, 4.0, 5.5), win(-31, -29, 4.0, 5.5)] },
    // north
    { axis: "x", a0: HX0, a1: HX1, c: [HZ1 - BR, HZ1], ci: [IZ1, HZ1 - BR], holes: [win(-38.5, -35, 1.2, 2.2), win(-38, -34, 4.0, 5.5)] },
    // east (towards the road)
    { axis: "z", a0: HZ0 + BR, a1: HZ1 - BR, c: [HX1 - BR, HX1], ci: [IX1, HX1 - BR], holes: [win(-25, -21.5, 0.8, 2.3), win(-15.5, -12.5, 1.0, 2.3), win(-25, -22, 4.0, 5.5), win(-14.5, -11.5, 4.0, 5.5)] },
    // west
    { axis: "z", a0: HZ0 + BR, a1: HZ1 - BR, c: [HX0, HX0 + BR], ci: [HX0 + BR, IX0], holes: [win(-16.5, -12.5, 1.0, 2.3)] },
  ];
  for (const w of outside) {
    wall("brick", w.axis, w.a0, w.a1, w.c[0], w.c[1], 0, C1 + 0.05, w.holes);
    // (The east and west plaster runs the full length, so the inside corners close.)
    const [ia0, ia1] = w.axis === "x" ? [IX0, IX1] : [w.a0, w.a1];
    wall("plaster", w.axis, ia0, ia1, w.ci[0], w.ci[1], F0, C0, w.holes);
    wall("plaster", w.axis, ia0, ia1, w.ci[0], w.ci[1], F1, C1, w.holes);
    const mid = (Math.min(...w.c, ...w.ci) + Math.max(...w.c, ...w.ci)) / 2;
    for (const h of w.holes) if (h.glass) pane(w.axis, h, mid);
  }
  // Floors and ceilings.
  flatOf("wood", IX0, IZ0, IX1, IZ1, F0);
  flatOf("tile", IX0, -17.975, IX1, IZ1, F0 + 0.004);
  flatOf("pavers", FRONT_DOOR.a0, HZ0, FRONT_DOOR.a1, IZ0, F0); // the doorstep
  floors.push({ x0: IX0, z0: IZ0, x1: IX1, z1: IZ1, y: F0 }, { x0: FRONT_DOOR.a0, z0: HZ0 - 0.3, x1: FRONT_DOOR.a1, z1: IZ0, y: F0 });
  // Upstairs floor (with a hole over the stairs): a slab, ceiling below, boards on top.
  const ST = { xa: -29.0, xb: -35.5, z0: -19.3, z1: -18.125 }; // stairs: bottom (east) to top (west)
  for (const [x0, z0, x1, z1] of [
    [IX0, IZ0, IX1, ST.z0],
    [IX0, ST.z1, IX1, IZ1],
    [IX0, ST.z0, ST.xb, ST.z1],
  ]) {
    solid("white", x0, C0, z0, x1, F1, z1, { col: false, bottom: true });
    flatOf("wood", x0, z0, x1, z1, F1 + 0.002);
    floors.push({ x0, z0, x1, z1, y: F1 });
  }
  solid("white", IX0, C1, IZ0, IX1, C1 + 0.05, IZ1, { col: false, bottom: true }); // top ceiling
  solid("roof", HX0 - 0.4, C1 + 0.05, HZ0 - 0.4, HX1 + 0.4, C1 + 0.4, HZ1 + 0.4, { col: false });

  // Ground floor: living room (south) and kitchen (north), an arch between.
  wall("plaster", "x", IX0, IX1, -18.125, -17.975, F0, C0, [{ a0: -39.2, a1: -36.6, y0: F0, y1: 2.4 }]);
  // Upstairs: bedroom (south) with a door, study (north) through a doorway, a hall between.
  const BED_DOOR = { a0: -33.5, a1: -32.5, y0: F1, y1: F1 + 2.2 };
  wall("plaster", "x", IX0, IX1, -21.075, -20.925, F1, C1, [BED_DOOR]);
  wall("plaster", "x", IX0, IX1, -16.075, -15.925, F1, C1, [{ a0: -35, a1: -34, y0: F1, y1: F1 + 2.2 }]);

  // The stairs: 16 steps up westwards along the arch wall.
  const steps = 16;
  const run = (ST.xa - ST.xb) / steps;
  for (let i = 0; i < steps; i++) solid("darkwood", ST.xa - (i + 1) * run, F0, ST.z0, ST.xa - i * run, F0 + ((i + 1) * (F1 - F0)) / steps, ST.z1, { col: false });
  ramps.push({ xa: ST.xa, xb: ST.xb, z0: ST.z0, z1: ST.z1, ya: F0, yb: F1 });
  // Its side panel (ground floor) and the railings round the hole upstairs.
  solid("white", ST.xb, F0, ST.z0 - 0.15, -29.6, C0, ST.z0);
  solid("white", ST.xb, F1, ST.z0 - 0.06, IX1, F1 + 0.95, ST.z0, { col: false });
  block(ST.xb, F1, ST.z0 - 0.15, IX1, F1 + 0.95, ST.z0);
  solid("white", ST.xb, F1, ST.z1, IX1, F1 + 0.95, ST.z1 + 0.06, { col: false });
  block(ST.xb, F1, ST.z1, IX1, F1 + 0.95, ST.z1 + 0.15);
  block(ST.xb - 0.1, 0, ST.z0, ST.xb, C0, ST.z1); // (no walking under the top of the stairs)

  // ----- Furniture -----
  // Living room: TV on the west wall, sofa facing it, table, rug, a floor lamp.
  solid("darkwood", IX0, F0, -23.4, IX0 + 0.45, 0.5, -21.0);
  solid("black", IX0, 1.0, -23.0, IX0 + 0.1, 1.95, -21.4);
  const tvScreen = new Geo();
  tvScreen.quad([IX0 + 0.105, 1.05, -22.95], [IX0 + 0.105, 1.05, -21.45], [IX0 + 0.105, 1.9, -21.45], [IX0 + 0.105, 1.9, -22.95], [1, 0, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]);
  solid("fabric", -35.4, F0, -23.6, -34.5, 0.45, -20.8, { col: false });
  solid("fabric", -34.5, F0, -23.6, -34.25, 0.9, -20.8, { col: false });
  solid("fabric", -35.4, F0, -23.85, -34.25, 0.62, -23.6, { col: false });
  solid("fabric", -35.4, F0, -20.8, -34.25, 0.62, -20.55, { col: false });
  block(-35.4, 0, -23.85, -34.25, 0.9, -20.55);
  solid("darkwood", -37.5, F0, -22.7, -36.5, 0.43, -21.7);
  solid("rug", -38.2, F0, -24.3, -34.0, F0 + 0.008, -20.1, { col: false });
  solid("steel", -39.45, F0, -25.45, -39.15, F0 + 0.03, -25.15, { col: false });
  solid("steel", -39.33, F0, -25.33, -39.27, 1.5, -25.27, { col: false });
  block(-39.5, 0, -25.5, -39.1, 1.8, -25.1);
  // Kitchen: units and worktop along the north wall, a fridge, an island, a table and chairs.
  solid("white", IX0, F0, IZ1 - 0.6, -33.5, 0.86, IZ1);
  solid("worktop", IX0, 0.86, IZ1 - 0.65, -33.5, 0.9, IZ1, { col: false });
  solid("steel", -33.4, F0, IZ1 - 0.75, -32.6, 1.95, IZ1);
  solid("white", -37.2, F0, -14.6, -34.8, 0.86, -13.6);
  solid("worktop", -37.3, 0.86, -14.7, -34.7, 0.92, -13.5, { col: false });
  solid("darkwood", -31.6, 0.72, -15.4, -29.6, 0.76, -13.4, { col: false });
  for (const [x, z] of [[-31.5, -15.3], [-29.7, -15.3], [-31.5, -13.5], [-29.7, -13.5]]) solid("darkwood", x - 0.03, F0, z - 0.03, x + 0.03, 0.72, z + 0.03, { col: false });
  block(-31.6, 0, -15.4, -29.6, 0.76, -13.4);
  for (const [x, z] of [[-31.0, -16.0], [-30.2, -16.0], [-31.0, -12.8], [-30.2, -12.8]]) {
    solid("darkwood", x - 0.22, F0, z - 0.22, x + 0.22, 0.46, z + 0.22);
    // (the back on the side away from the table)
    solid("darkwood", x - 0.22, 0.46, z < -14 ? z - 0.22 : z + 0.18, x + 0.22, 0.95, z < -14 ? z - 0.18 : z + 0.22, { col: false });
  }
  // Bedroom: bed against the west wall, a wardrobe, a rug.
  solid("darkwood", IX0, F1, -24.6, -37.6, F1 + 0.3, -22.4, { col: false });
  solid("linen", IX0 + 0.1, F1 + 0.3, -24.5, -37.7, F1 + 0.52, -22.5, { col: false });
  solid("linen", IX0 + 0.15, F1 + 0.52, -24.2, IX0 + 0.6, F1 + 0.66, -22.8, { col: false });
  solid("darkwood", IX0, F1, -24.7, IX0 + 0.12, F1 + 1.1, -22.3, { col: false });
  block(IX0, F1, -24.7, -37.6, F1 + 1.1, -22.3);
  solid("darkwood", IX1 - 0.65, F1, -25.5, IX1, F1 + 2.2, -23.2);
  solid("rug", -37.4, F1, -25.2, -35.0, F1 + 0.008, -22.0, { col: false });
  // Study: a desk and chair, a bookshelf.
  solid("darkwood", IX0, F1, -14.2, IX0 + 0.75, F1 + 0.76, -12.4);
  solid("fabric", IX0 + 0.95, F1, -13.55, IX0 + 1.45, F1 + 0.5, -13.05);
  solid("darkwood", -33.0, F1, -15.925, -29.5, F1 + 2.0, -15.6);

  // Light switches (small white plates) and the lights they work.
  const plate = (x, y, z, axis) => (axis === "x" ? solid("white", x - 0.05, y - 0.06, z - 0.012, x + 0.05, y + 0.06, z + 0.012, { col: false }) : solid("white", x - 0.012, y - 0.06, z - 0.05, x + 0.012, y + 0.06, z + 0.05, { col: false }));
  const shadeGeo = (x0, y0, z0, x1, y1, z1) => {
    const g = new Geo();
    g.box(x0, y0, z0, x1, y1, z1, 1, false, true);
    return g;
  };
  const lights = [
    { id: "living", pos: [-39.3, 1.62, -25.3], range: 8, power: 1, fixture: shadeGeo(-39.5, 1.48, -25.5, -39.1, 1.8, -25.1), sw: [-32.2, 1.2, IZ0 + 0.012] },
    { id: "kitchen", pos: [-35.5, 2.7, -14], range: 9, power: 1.2, fixture: shadeGeo(-35.8, 2.9, -14.3, -35.2, 2.98, -13.7), sw: [-36.2, 1.2, -17.963] },
    { id: "bedroom", pos: [-34.5, 5.9, -23.4], range: 8, power: 1, fixture: shadeGeo(-34.8, 6.1, -23.7, -34.2, 6.18, -23.1), sw: [-34.0, F1 + 1.2, -21.087] },
  ];
  for (const l of lights) plate(...l.sw, "x");

  // Doors: a slab hinged at one edge, built in its own frame (along +x from
  // the hinge). Placed at the hinge, turned by yaw = closed + open * opening.
  const doorGeo = (w, h) => {
    const g = new Geo();
    g.box(0.02, 0, -0.03, w - 0.02, h, 0.03, 1);
    g.box(w - 0.16, 0.98, -0.07, w - 0.1, 1.04, 0.07, 1);
    return g;
  };
  const doors = [
    { id: "front", hinge: [FRONT_DOOR.a1, F0, HZ0 + WT / 2], w: 1, h: 2.15, closed: Math.PI, open: Math.PI / 2, geo: doorGeo(1, 2.15) },
    { id: "bedroom", hinge: [BED_DOOR.a1, F1, -21], w: 1, h: 2.15, closed: Math.PI, open: -Math.PI / 2, geo: doorGeo(1, 2.15) },
  ];

  // ----- Outside the house: drive, path, garden walls, garden trees -----
  const plot = (kind, key) => {
    const k = `${kind}#${key}`;
    if (!geos.has(k)) geos.set(k, { kind, geo: new Geo() });
    return geos.get(k).geo;
  };
  plot("pavers", "drive").flat(-36, GAP[0], PLOT.x1, GAP[1], 0.02, TILE.pavers);
  plot("pavers", "path").flat(FRONT_DOOR.a0 - 0.5, GAP[1], FRONT_DOOR.a1 + 0.5, HZ0, 0.02, TILE.pavers);
  const gw = plot("brick", "gardenwall");
  const gwall = (x0, z0, x1, z1) => {
    gw.box(x0, 0, z0, x1, 0.8, z1, tileOf("brick"));
    block(x0, 0, z0, x1, 0.8, z1);
  };
  gwall(PLOT.x1 - 0.4, PLOT.z0, PLOT.x1 - 0.05, GAP[0]);
  gwall(PLOT.x1 - 0.4, GAP[1], PLOT.x1 - 0.05, PLOT.z1);
  gwall(PLOT.x0, PLOT.z0 - 0.35, PLOT.x1 - 0.05, PLOT.z0);
  gwall(PLOT.x0, PLOT.z1, PLOT.x1 - 0.05, PLOT.z1 + 0.35);
  gwall(PLOT.x0 - 0.35, PLOT.z0 - 0.35, PLOT.x0, PLOT.z1 + 0.35);
  const gardenTrees = [
    { x: -46, z: -6, s: 1, kind: "broad" },
    { x: -15, z: -4, s: 0.9, kind: "broad" },
    { x: -46, z: -38, s: 0.9, kind: "fir" },
    { x: -18, z: -21, s: 1, kind: "broad" },
    { x: -45, z: -22, s: 0.85, kind: "fir" },
  ];
  const trees = TREES.concat(gardenTrees);
  for (const t of trees) block(t.x - 0.3, 0, t.z - 0.3, t.x + 0.3, 5, t.z + 0.3);

  for (const [key, g] of geos) if (g.geo.empty) geos.delete(key);
  return {
    geos,
    trees,
    lamps,
    colliders,
    floors,
    ramps,
    doors,
    lights,
    tv: { geo: tvScreen, pos: [IX0 + 0.1, 1.45, -22.2] },
  };
}
