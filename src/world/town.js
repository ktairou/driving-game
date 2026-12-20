import { PBRMaterial, MeshBuilder, Mesh, Matrix, Quaternion, Vector3, Color3 } from "@babylonjs/core";
import { GeometryBuilder } from "../geom.js";
import { mulberry32 } from "../noise.js";
import { surfaceMaterial, plainMaterial, rgb, cleanPavers, cleanTarmac } from "./materials.js";
import { BRIGHT } from "../look.js";
import { buildAlleys, fitAlleys, planAlleys } from "./alleys.js";
import { BACK, ISLANDS, ROAD_HALF_WIDTH } from "./layout.js";
import { buildFacades, roofTileTexture, detailTexture, GROUND } from "./facades.js";
import { buildFront, buildBack } from "./buildings.js";
import { buildStreetFurniture } from "./streetFurniture.js";

const SIDEWALK = 4;
const SIDE = ROAD_HALF_WIDTH + 1.5; // a side street's middle to the nearest building
const BUILD_LINE = ROAD_HALF_WIDTH + SIDEWALK + 0.6;

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// Average colour of a photo (0..1 per channel, as stored).
function photoAverage(img) {
  const c = document.createElement("canvas");
  c.width = c.height = 8;
  const x = c.getContext("2d");
  x.drawImage(img, 0, 0, 8, 8);
  const d = x.getImageData(0, 0, 8, 8).data;
  const avg = [0, 0, 0];
  for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) avg[k] += d[i + k] / 255 / 64;
  return avg;
}

const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

// The second row behind each main street: lot sizes and storeys by style.
const BACK_ROW = {
  british: { width: [7, 10], depth: [7, 9], floors: [2, 2] },
  paris: { width: [13, 19], depth: [10, 13], floors: [3, 4] },
  city: { width: [13, 21], depth: [11, 15], floors: [2, 4] },
  desert: { width: [8, 12], depth: [8, 11], floors: [1, 2] },
};

const STYLES = {
  british: { floors: [2, 7], depth: [14, 26], width: [13, 29] },
  paris: { floors: [5, 6], depth: [16, 22], width: [18, 30], mansard: true },
  city: { floors: [6, 34], depth: [20, 30], width: [20, 34] },
  desert: { floors: [1, 3], depth: [10, 16], width: [9, 18] },
};

export async function buildTown(scene, world, colliders) {
  const [plaster, brick, stone] = await Promise.all(["plaster", "brick", "sandstone"].map((n) => loadImage(`assets/textures/${n}_color.webp`)));
  const facades = buildFacades(scene, { plaster, brick, stone });
  const roofMat = surfaceMaterial(scene, "roof", "pavers", { tint: rgb(0.55, 0.55, 0.56) });
  const paversMat = BRIGHT ? cleanPavers(scene, "pavers", [178, 112, 98]) : surfaceMaterial(scene, "pavers", "pavers", { tint: rgb(0.78, 0.84, 0.92) });
  // The bright look (look.js): a pale stone kerb, a strip of grass between it
  // and the paving (not in Paris or the desert), and at each side street
  // joining the main street, a red surface and white give-way triangles.
  const kerbMat = BRIGHT ? cleanTarmac(scene, "kerb", [182, 180, 174]) : null;
  const vergeMat = BRIGHT ? surfaceMaterial(scene, "townVerge", "grass", { tint: rgb(0.8, 1.05, 0.6), bump: 0.5 }) : null;
  const redMat = BRIGHT ? plainMaterial(scene, "junctionRed", rgb(0.5, 0.075, 0.05), { roughness: 0.85 }) : null;
  const teethMat = BRIGHT ? plainMaterial(scene, "giveWay", rgb(0.82, 0.82, 0.8), { roughness: 0.6 }) : null;
  if (BRIGHT) {
    redMat.zOffset = -2;
    teethMat.zOffset = -3;
  }
  const flatMats = new Set([paversMat, kerbMat, vergeMat, redMat, teethMat]);

  // Roof tiles, plain parts and small details shared by all the buildings.
  // Colours that differ from part to part (clay or slate tiles, a white dome,
  // a wooden tank) are vertex colours, so each material is one draw for all.
  const tiles = new PBRMaterial("roofTiles", scene);
  tiles.albedoTexture = roofTileTexture(scene);
  tiles.metallic = 0;
  tiles.roughness = 0.72;
  const painted = plainMaterial(scene, "roofThings", rgb(1, 1, 1), { metallic: 0.25, roughness: 0.6 });
  const details = detailTexture(scene);
  const detailMat = (name, seeThrough) => {
    const m = new PBRMaterial(name, scene);
    m.albedoTexture = details;
    m.metallic = 0;
    m.roughness = 0.75;
    // Awnings and signs are seen from below, railings from both sides.
    m.backFaceCulling = false;
    m.twoSidedLighting = true;
    if (seeThrough) {
      m.useAlphaFromAlbedoTexture = true;
      m.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
      m.alphaCutOff = 0.5;
    } else m.transparencyMode = PBRMaterial.PBRMATERIAL_OPAQUE;
    return m;
  };
  const redLight = plainMaterial(scene, "mastLight", rgb(0.5, 0.04, 0.03), { roughness: 0.4 });
  redLight.emissiveColor = new Color3(1, 0.06, 0.03); // aircraft warning light, on day and night
  // Each entry is a material, or { mat, tint } for a vertex-coloured one.
  const mats = {
    flatRoof: roofMat,
    clay: { mat: tiles, tint: [0.66, 0.33, 0.22] },
    slate: { mat: tiles, tint: [0.3, 0.32, 0.36] },
    zinc: { mat: tiles, tint: [0.44, 0.48, 0.53] },
    lead: { mat: painted, tint: [0.22, 0.23, 0.25] },
    metal: { mat: painted, tint: [0.45, 0.46, 0.47] },
    door: { mat: painted, tint: [0.42, 0.42, 0.4] },
    backDoor: { mat: painted, tint: [0.2, 0.15, 0.11] },
    tank: { mat: painted, tint: [0.86, 0.86, 0.83] },
    tankWood: { mat: painted, tint: [0.34, 0.24, 0.16] },
    dome: { mat: painted, tint: [0.9, 0.88, 0.84] },
    wood: { mat: painted, tint: [0.36, 0.24, 0.14] },
    // Modern houses (modernHouses.js).
    timber: { mat: painted, tint: [0.27, 0.15, 0.07] },
    dark: { mat: painted, tint: [0.05, 0.055, 0.06] },
    frosted: { mat: painted, tint: [0.5, 0.68, 0.72] },
    solar: { mat: painted, tint: [0.012, 0.03, 0.085] },
    solarRim: { mat: painted, tint: [0.5, 0.53, 0.56] },
    redLight,
    details: detailMat("streetDetail", false),
    railing: detailMat("railings", true),
  };
  // Plain wall to match each facade (gables, chimneys, parapets, ledges): the
  // same photo the facade was painted from, coloured like the facade's wall.
  const photoAvg = { plaster: photoAverage(plaster), stone: photoAverage(stone) };
  const plainMats = {
    plaster: surfaceMaterial(scene, "plainWall", "plaster"),
    stone: surfaceMaterial(scene, "plainStone", "sandstone"),
  };
  mats.footing = { mat: plainMats.plaster, tint: [0.42, 0.4, 0.37] }; // stone base where the ground falls away
  const plainFor = ({ set, ti }) => {
    const kind = set.spec.wall === "stone" ? "stone" : "plaster";
    const tint = set.tints[ti];
    return { mat: plainMats[kind], tint: set.wallColour.map((v, k) => Math.min(1.4, (toLinear(v) / Math.max(0.05, toLinear(photoAvg[kind][k]))) * tint[k])) };
  };

  // One builder per material. Vertex colours run in stretches: each call to
  // paint() colours everything added to that builder until the next call.
  const builders = new Map();
  const builder = (mat) => {
    if (!builders.has(mat)) builders.set(mat, new GeometryBuilder());
    return builders.get(mat);
  };
  const fillColours = (g) => {
    if (!g.extra) return;
    const c = g.colour ?? [1, 1, 1];
    while (g.extra.data.length < g.vertexCount * 4) g.extra.data.push(c[0], c[1], c[2], 1);
  };
  const paint = (what, tint = null) => {
    if (what.mat) return paint(what.mat, what.tint);
    const g = builder(what);
    if (tint || g.extra) {
      g.extra ??= { name: "color", stride: 4, data: [] };
      fillColours(g);
      g.colour = tint ?? [1, 1, 1];
    }
    return g;
  };
  // What the building shapes (buildings.js) need.
  let shopUnits = [];
  const ctx = {
    g: paint,
    mats,
    ground: GROUND,
    plain: plainFor,
    glass: (rand) => ({ mat: facades.glass.mat, tint: facades.glass.tints[rand() < 0.55 ? 0 : 1] }),
    // A facade for one building: a random picture of the style (or the given
    // one), not the same as `avoid`, in a random colour variant.
    pick(style, rand, avoid = null, index) {
      const list = facades.sets[style];
      // (City walk-ups: brick, or in the bright look sometimes blockwork.)
      if (style === "city" && index === 1 && list.length > 2 && rand() < 0.45) index = 2;
      let set = index !== undefined ? list[index] : list[Math.floor(rand() * list.length)];
      if (index === undefined && avoid && set === avoid.set && list.length > 1) set = list[(list.indexOf(set) + 1) % list.length];
      const ti = Math.floor(rand() * set.tints.length);
      return { set, ti, mat: set.mat, tint: set.tints[ti] };
    },
    units(found, L) {
      for (const u of found) {
        const xa = u.wall.p[0] + u.wall.dx * u.a;
        const xb = u.wall.p[0] + u.wall.dx * u.b;
        shopUnits.push({ ...u, side: L.s, x0: Math.min(xa, xb), x1: Math.max(xa, xb) });
      }
    },
  };
  // Lowest ground under a lot (where a footing may be needed).
  const lowest = (x0, x1, z0, z1) => {
    let low = Infinity;
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) low = Math.min(low, world.getHeight(x0 + ((x1 - x0) * i) / 4, z0 + ((z1 - z0) * j) / 4));
    return low;
  };
  const lampMatrices = [];
  const pavementSpots = [];
  const yardTrees = [];
  const backSpots = []; // (the back streets': after the main streets', for people)
  const parks = [];
  const roofs = []; // tops of tall buildings, for flags
  const streets = []; // main streets, for the things on their pavements
  const alleys = (world.alleys = []); // (alleys.js)
  const alleyNames = {};

  for (const isl of ISLANDS) for (const [ti, t] of isl.towns.entries()) {
    const st = STYLES[t.style];
    const rand = mulberry32(isl.seed * 97 + ti * 13);
    shopUnits = [];
    let lot = 0;
    const ground = t.height;
    const { x0: sx0, x1: sx1, z: sz } = t.street;
    const reserved = isl.landmarks.map((lm) => {
      const r = (lm.base ?? 30) / 2 + 8;
      return [lm.x - r, lm.x + r, lm.z - r, lm.z + r];
    });
    // Side streets through town: keep buildings, pavement and lamps off them.
    const sideSamples = [];
    // (The road the main street is part of doesn't count.)
    const onStreet = (r) => r.points.filter(([x, z]) => x > sx0 && x < sx1 && Math.abs(z - sz) < 3).length;
    const mainRoad = world.network.roads.reduce((best, r) => (onStreet(r) > onStreet(best) ? r : best));
    const joins = []; // where side streets leave the main street: { x, z, dx, dz } (d: away from it)
    for (const r of world.network.roads) {
      if (r === mainRoad) continue;
      for (const [x, z] of r.points) if (Math.abs(x - t.cx) < t.hx + 40 && Math.abs(z - t.cz) < t.hz + 40) sideSamples.push([x, z, (r.hw ?? ROAD_HALF_WIDTH) + 1.5]);
      if (r.back || r.airport) continue; // (narrow: no red surface across it)
      const edge = ROAD_HALF_WIDTH + 0.6;
      for (let i = 0; i + 1 < r.points.length; i++) {
        const [ax, az] = r.points[i];
        const [bx, bz] = r.points[i + 1];
        if (ax < sx0 || ax > sx1) continue;
        const ina = Math.abs(az - sz) < edge;
        if (ina === Math.abs(bz - sz) < edge || Math.sign(az - sz) * Math.sign(bz - sz) < 0) continue;
        const [ix, iz, ox, oz] = ina ? [ax, az, bx, bz] : [bx, bz, ax, az];
        const l = Math.hypot(ox - ix, oz - iz) || 1;
        joins.push({ x: ix, z: iz, dx: (ox - ix) / l, dz: (oz - iz) / l });
      }
    }
    const crossXs = sideSamples.filter(([, z]) => Math.abs(z - sz) < ROAD_HALF_WIDTH + 4).map(([x]) => x);
    const onSideStreet = (x, pad) => crossXs.some((cx) => Math.abs(cx - x) < pad);
    const blocked = (a0, a1, b0, b1) =>
      reserved.some(([x0, x1, z0, z1]) => a1 > x0 && a0 < x1 && b1 > z0 && b0 < z1) ||
      sideSamples.some(([x, z, w]) => x > a0 - w && x < a1 + w && z > b0 - w && z < b1 + w);

    // A big park beside the main street, in place of a row of buildings
    // (on the other side of the street from town to town).
    {
      const side = ti % 2 === 0 ? 1 : -1;
      const near = sz + side * (BUILD_LINE - 0.5);
      // (As far back as the pavement of the first back street on that side, if there is one.)
      const behind = Math.min(...t.back.filter((b) => b.d * side > 0).map((b) => Math.abs(b.d) - BACK.hw - BACK.pave), Infinity);
      const far = sz + side * Math.min(BUILD_LINE + 95, behind);
      const z0 = Math.min(near, far);
      const z1 = Math.max(near, far);
      const mid0 = (sx0 + sx1) / 2 + (rand() - 0.5) * (sx1 - sx0) * 0.2;
      // As big as fits: slide it along (and if need be shrink it) to keep it
      // clear of side streets and landmarks.
      let park = null;
      for (const width of [Math.min(170, (sx1 - sx0) * 0.38), 120, 90]) {
        for (let k = 0; k < 13 && !park; k++) {
          const mid = mid0 + (k % 2 ? -1 : 1) * Math.ceil(k / 2) * 22;
          if (mid - width / 2 < sx0 || mid + width / 2 > sx1) continue;
          if (onSideStreet(mid, width / 2 + SIDE + 4) || blocked(mid - width / 2, mid + width / 2, z0, z1)) continue;
          park = { x0: mid - width / 2, x1: mid + width / 2, z0, z1, y: ground, side, street: sz, town: t, seed: isl.seed * 31 + ti };
        }
        if (park) break;
      }
      if (park) {
        reserved.push([park.x0, park.x1, park.z0, park.z1]);
        parks.push(park);
      }
    }

    // The alleys through to the back streets: the buildings come up to them.
    const through = planAlleys(t, { sz, sx0, sx1, buildLine: BUILD_LINE, crossXs, blocked, world, seed: isl.seed * 37 + ti, used: alleyNames });
    alleys.push(...through);
    for (const a of through) reserved.push([a.x - a.hw, a.x + a.hw, Math.min(a.z0, a.z1), Math.max(a.z0, a.z1)]);
    const alleyCuts = (z, side) => through.filter((a) => (a.from === z && a.side === side) || (a.to === z && a.side === -side)).map((a) => [a.x - a.hw, a.x + a.hw]);

    for (const side of [-1, 1]) {
      let x = sx0 - 5 + rand() * 6;
      while (x < sx1 + 10) {
        const width = st.width[0] + rand() * (st.width[1] - st.width[0]);
        const fit = fitAlleys(through, x, Math.min(x + width, sx1 + 15), Math.min(sz + side * BUILD_LINE, sz + side * (BUILD_LINE + 5)), Math.max(sz + side * BUILD_LINE, sz + side * (BUILD_LINE + 5)), st.width[0] * 0.7);
        if (fit.skip !== undefined) {
          x = fit.skip;
          continue;
        }
        const xe = fit.xe;
        const depth = st.depth[0] + rand() * (st.depth[1] - st.depth[0]);
        const zNear = sz + side * BUILD_LINE;
        const zFar = sz + side * (BUILD_LINE + depth);
        const zA = Math.min(zNear, zFar);
        const zB = Math.max(zNear, zFar);
        if (rand() < 0.1 || blocked(x, xe, zA, zB)) {
          x = xe + 6;
          continue;
        }
        const centre = 1 - Math.min(1, Math.abs((x + xe) / 2 - (sx0 + sx1) / 2) / ((sx1 - sx0) / 2));
        const span = st.floors[1] - st.floors[0];
        const floors = Math.max(st.floors[0], Math.round(st.floors[0] + span * (t.style === "city" ? centre * centre * (0.6 + rand() * 0.4) : rand() * 0.5 + centre * 0.5)));
        // (This draw once picked the facade. It stays, so every lot after it
        // keeps its place; the building's looks come from its own generator.)
        rand();
        const L = { style: t.style, x0: x, x1: xe, zN: zNear, zF: zFar, s: side, y: ground, floors, low: lowest(x, xe, zA, zB), rand: mulberry32(isl.seed * 7919 + ti * 1013 + lot++ * 37) };
        const top = buildFront(ctx, L);
        roofs.push({ x: top.x, z: top.z, y: top.y, floors, island: isl.id, box: [x, xe, zA, zB] });
        colliders.addBox((x + xe) / 2, (zA + zB) / 2, (xe - x) / 2, (zB - zA) / 2);
        x = xe + 3 + rand() * 7;
        // (Right up to the far side of an alley, if one comes next.)
        x = alleyCuts(sz, side).find(([l]) => l === xe)?.[1] ?? x;
      }
    }

    // The back streets (layout.js): a row of buildings along each side, lower
    // and narrower than on the main street, with pavements.
    const backs = t.back.map((b, k) => backStreet(b, k));
    function backStreet(b, k) {
      const rb = mulberry32(isl.seed * 613 + ti * 101 + k * 29);
      const own = world.network.roads.find((r) => r.back === b);
      const line = BACK.hw + BACK.pave;
      // Where it runs straight, and where other roads come into or across it.
      const x0 = b.x0 + (b.to0 ? ROAD_HALF_WIDTH + 8 : BACK.bend + 1);
      const x1 = b.x1 - (b.to1 ? ROAD_HALF_WIDTH + 8 : BACK.bend + 1);
      const cuts = { [-1]: [], [1]: [] };
      for (const r of world.network.roads) {
        if (r === own) continue;
        const w = r.hw ?? ROAD_HALF_WIDTH;
        for (const [x, z] of r.points) {
          if (x < x0 - w - 12 || x > x1 + w + 12) continue;
          for (const side of [-1, 1]) if (Math.abs(z - b.z - side * (BACK.hw + 2)) < 3) cuts[side].push([x - w - 10, x + w + 10]);
        }
      }
      const marks = shopUnits;
      shopUnits = [];
      // How deep the buildings on each side may be: up to the ones behind
      // the main street's, or the next back street's, or the town's edge.
      const roomTo = (side) => {
        const next = t.back.filter((o) => o !== b && (o.z - b.z) * side > 0 && !(o.x1 < x0 || o.x0 > x1)).map((o) => Math.abs(o.z - b.z) / 2 - 2);
        const main = (sz - b.z) * side > 0 ? [Math.abs(b.z - sz) - BUILD_LINE - st.depth[1] - 3] : [];
        const edge = side > 0 ? t.cz + t.hz - b.z : b.z - (t.cz - t.hz);
        return Math.min(...next, ...main, edge) - line;
      };
      for (const side of [-1, 1]) {
        const room = roomTo(side);
        if (room < 7) continue;
        let x = x0 + rb() * 5;
        while (x < x1 - 6) {
          const wide = Math.min(st.width[0] * 0.8 + rb() * (st.width[1] - st.width[0]) * 0.7, x1 - x);
          const fit = fitAlleys(through, x, x + wide, Math.min(b.z + side * line, b.z + side * (line + 3)), Math.max(b.z + side * line, b.z + side * (line + 3)), 7);
          if (fit.skip !== undefined) {
            x = fit.skip;
            continue;
          }
          const width = fit.xe - x;
          const depth = Math.min(room, st.depth[0] * 0.75 + rb() * (st.depth[1] - st.depth[0]) * 0.8);
          const xe = x + width;
          const zN = b.z + side * line;
          const zF = zN + side * depth;
          const [zA, zB] = [Math.min(zN, zF), Math.max(zN, zF)];
          const nearCut = cuts[side].some(([a, c]) => xe > a + 5 && x < c - 5);
          if (width < 7 || nearCut || blocked(x, xe, zA, zB) || (rb() < 0.07 && width < 16) || !world.isClear((x + xe) / 2, (zA + zB) / 2) || world.getRoadDistance((x + xe) / 2, zF) < ROAD_HALF_WIDTH + 1) {
            x += nearCut ? 3 : 5;
            continue;
          }
          const span = st.floors[1] - st.floors[0];
          const mid = 1 - Math.min(1, Math.abs((x + xe) / 2 - (sx0 + sx1) / 2) / ((sx1 - sx0) / 2));
          const floors = Math.max(t.style === "paris" ? 4 : t.style === "city" ? 3 : st.floors[0], Math.round(st.floors[0] * 0.7 + span * (t.style === "city" ? 0.05 + mid * mid * rb() * 0.6 : rb() * 0.35 + mid * 0.3)));
          const L = { style: t.style, back: true, x0: x, x1: xe, zN, zF, s: side, y: ground, floors, low: lowest(x, xe, zA, zB), rand: mulberry32(isl.seed * 4409 + ti * 677 + k * 151 + lot++ * 43) };
          const top = buildFront(ctx, L);
          roofs.push({ x: top.x, z: top.z, y: top.y, floors, island: isl.id, box: [x, xe, zA, zB] });
          colliders.addBox((x + xe) / 2, (zA + zB) / 2, (xe - x) / 2, (zB - zA) / 2);
          reserved.push([x - 1, xe + 1, zA - 1, zB + 1]);
          x = xe + (rb() < 0.6 ? 1 + rb() * 2 : 4 + rb() * 5);
          const next = alleyCuts(b.z, side).find(([l]) => l === xe);
          if (next) x = next[1];
        }
      }
      // Pavements: a kerb and paving on each side, left out where roads come in.
      const y = ground + 0.16;
      const pieces = { [-1]: [], [1]: [] };
      for (const side of [-1, 1]) {
        let from = x0;
        for (const [a, c] of [...cuts[side], ...alleyCuts(b.z, side)].sort((p, q) => p[0] - q[0])) {
          if (a > from + 1) pieces[side].push([from, a]);
          from = Math.max(from, c);
        }
        if (from < x1 - 1) pieces[side].push([from, x1]);
        const zi = b.z + side * BACK.hw;
        for (const [px0, px1] of pieces[side]) {
          const bands = BRIGHT ? [[kerbMat, 0, 0.3], [paversMat, 0.3, BACK.pave + 0.4]] : [[paversMat, 0, BACK.pave + 0.4]];
          for (const [mat, d0, d1] of bands) {
            const [za, zb] = [Math.min(zi + side * d0, zi + side * d1), Math.max(zi + side * d0, zi + side * d1)];
            builder(mat).addQuad([px0, y, za], [px1, y, za], [px1, y, zb], [px0, y, zb], [0, 1, 0], [px0 / 2, za / 2], [px1 / 2, za / 2], [px1 / 2, zb / 2], [px0 / 2, zb / 2]);
          }
          const kerb = builder(BRIGHT ? kerbMat : paversMat);
          kerb.addQuad([px0, ground - 0.3, zi], [px1, ground - 0.3, zi], [px1, y, zi], [px0, y, zi], [0, 0, -side], [px0 / 2, 0], [px1 / 2, 0], [px1 / 2, 0.15], [px0 / 2, 0.15]);
          for (const [px, n] of [[px0, -1], [px1, 1]]) {
            const zo = zi + side * (BACK.pave + 0.4);
            kerb.addQuad([px, ground - 0.3, zi], [px, ground - 0.3, zo], [px, y, zo], [px, y, zi], [n, 0, 0], [0, 0], [2, 0], [2, 0.15], [0, 0.15]);
          }
          const zo = zi + side * (BACK.pave + 0.4);
          world.addSlab(px0, px1, Math.min(zi, zo), Math.max(zi, zo), y);
          if (px1 - px0 > 20) backSpots.push({ island: isl.id, x0: px0 + 2, x1: px1 - 2, z: zi + side * 2.2, y });
        }
      }
      // Street lamps, on one side then the other.
      for (let x = x0 + 8, n = 0; x < x1 - 4; x += 30, n++) {
        const side = n % 2 ? 1 : -1;
        if (!pieces[side].some(([a, c]) => x > a + 1 && x < c - 1)) continue;
        const z = b.z + side * (BACK.hw + 0.7);
        lampMatrices.push(Matrix.Compose(Vector3.One(), Quaternion.RotationYawPitchRoll(side > 0 ? Math.PI : 0, 0, 0), new Vector3(x, ground + 0.16, z)));
        colliders.addCircle(x, z, 0.2);
      }
      const crossed = [...cuts[-1], ...cuts[1]].map(([a, c]) => (a + c) / 2);
      const out = { style: t.style, back: true, hw: BACK.hw, sx0: x0, sx1: x1, sz: b.z, ground, units: shopUnits, crossXs: crossed, pieces, alleyXs: through.filter((a) => a.from === b.z || a.to === b.z).map((a) => a.x), parkSide: 1, seed: isl.seed * 977 + ti * 31 + k * 7 };
      shopUnits = marks;
      return out;
    }

    // A sparser second row behind the first, so the town has depth from the
    // hills: smaller, lower buildings on the flat town ground, clear of parks,
    // landmarks (and the people strolling round them), side roads and stations.
    {
      const back = BACK_ROW[t.style];
      const r2 = mulberry32(isl.seed * 53 + ti * 17 + 999);
      const keepOut = isl.landmarks.map((lm) => {
        const r = (lm.base ?? 30) / 2 + 30;
        return [lm.x - r, lm.x + r, lm.z - r, lm.z + r];
      });
      const clear = (a0, a1, b0, b1) => {
        if (a0 < t.cx - t.hx + 4 || a1 > t.cx + t.hx - 4 || b0 < t.cz - t.hz + 4 || b1 > t.cz + t.hz - 4) return false;
        if (blocked(a0, a1, b0, b1) || keepOut.some(([x0, x1, z0, z1]) => a1 > x0 && a0 < x1 && b1 > z0 && b0 < z1)) return false;
        for (const [px, pz] of [[a0, b0], [a1, b0], [a0, b1], [a1, b1], [(a0 + a1) / 2, (b0 + b1) / 2]]) {
          if (world.getRoadDistance(px, pz) < ROAD_HALF_WIDTH + 5 || !world.isClear(px, pz)) return false;
        }
        return true;
      };
      for (const side of [-1, 1]) {
        let x = sx0 + r2() * 12;
        while (x < sx1) {
          const width = back.width[0] + r2() * (back.width[1] - back.width[0]);
          const depth = back.depth[0] + r2() * (back.depth[1] - back.depth[0]);
          const garage = t.style === "british" && r2() < 0.3;
          const w = garage ? 6 : width;
          const d = garage ? 6.5 : depth;
          const zNear = sz + side * (BUILD_LINE + st.depth[1] + 7);
          const zFar = zNear + side * d;
          const zA = Math.min(zNear, zFar);
          const zB = Math.max(zNear, zFar);
          if (r2() < 0.5 || !clear(x, x + w, zA, zB)) {
            x += w + 4;
            continue;
          }
          const floors = garage ? 1 : back.floors[0] + Math.floor(r2() * (back.floors[1] - back.floors[0] + 1));
          const L = { style: t.style, x0: x, x1: x + w, zN: zNear, zF: zFar, s: side, y: ground, floors, garage, low: lowest(x, x + w, zA, zB), rand: mulberry32(isl.seed * 3571 + ti * 211 + lot++ * 41) };
          const top = buildBack(ctx, L);
          roofs.push({ x: top.x, z: top.z, y: top.y, floors, island: isl.id, box: [x, x + w, zA, zB] });
          colliders.addBox(x + w / 2, (zA + zB) / 2, w / 2, (zB - zA) / 2);
          x += w + 3 + r2() * 9;
        }
      }
    }
    streets.push(...backs);
    // Trees on the grass behind the buildings and round the edge of town.
    {
      const rt = mulberry32(isl.seed * 271 + ti * 13);
      const built = reserved;
      for (let n = 0, tries = 0; n < (t.style === "desert" ? 14 : 30) && tries < 1500; tries++) {
        const x = t.cx + (rt() * 2 - 1) * (t.hx - 6);
        const z = t.cz + (rt() * 2 - 1) * (t.hz - 4);
        if (built.some(([a, b, c, d]) => x > a - 2 && x < b + 2 && z > c - 2 && z < d + 2)) continue;
        if (world.getRoadDistance(x, z) < ROAD_HALF_WIDTH + 3.5 || !world.isClear(x, z) || colliders.resolveCircle(x, z, 2.5)) continue;
        if (yardTrees.some((q) => Math.hypot(q.x - x, q.z - z) < 12)) continue;
        yardTrees.push({ x, z, y: world.getHeight(x, z) });
        n++;
      }
    }
    streets.push({ style: t.style, sx0, sx1, sz, ground, units: shopUnits, crossXs, alleyXs: through.filter((a) => a.from === sz).map((a) => a.x), parkSide: ti % 2 === 0 ? 1 : -1, seed: isl.seed * 131 + ti * 7 });

    // Pavements both sides of the main street.
    const walk = builder(paversMat);
    const curbH = 0.12;
    const grassy = BRIGHT && (t.style === "british" || t.style === "city");
    // Where side streets leave it, on the side they leave from: a junction
    // with an apron (junctions.js) from one end of its curves to the other;
    // any other side street (a crossroads) its own width either side of it.
    const ownJoins = (world.network.joins ?? []).filter((jn) => {
      const [x, z] = jn.pt;
      return jn.town && jn.main === mainRoad && x > sx0 - 20 && x < sx1 + 20 && Math.abs(z - sz) < 18;
    });
    const cutsOn = { [-1]: [], [1]: [] };
    for (const jn of ownJoins) {
      const c = jn.centre(jn.mCut);
      const xs = jn.sides.map((s) => s.pts[1].x);
      cutsOn[Math.sign(c[1] - sz)].push([Math.min(...xs), Math.max(...xs)]);
    }
    const apronRoads = new Set(ownJoins.map((jn) => jn.road));
    for (const r of world.network.roads) {
      if (r === mainRoad || apronRoads.has(r)) continue;
      for (const [x, z] of r.points) {
        if (x < sx0 - 10 || x > sx1 + 10 || Math.abs(z - sz) > ROAD_HALF_WIDTH + 5) continue;
        for (const side of [-1, 1]) if (side * (z - sz) > ROAD_HALF_WIDTH - 2) cutsOn[side].push([x - SIDE, x + SIDE]);
      }
    }
    for (const side of [-1, 1]) cutsOn[side].push(...alleyCuts(sz, side));
    const inCut = (side, x, pad) => cutsOn[side].some(([a, b]) => x > a - pad && x < b + pad);
    for (const side of [-1, 1]) {
      const zi = sz + side * ROAD_HALF_WIDTH;
      const zo = sz + side * (ROAD_HALF_WIDTH + SIDEWALK + 2);
      const y = ground + 0.04 + curbH;
      const za = Math.min(zi, zo);
      const zb = Math.max(zi, zo);
      // Pavement pieces between them.
      const pieces = [];
      let from = sx0;
      for (const [a, b] of [...cutsOn[side]].sort((p, q) => p[0] - q[0])) {
        if (a > from) pieces.push([from, a]);
        from = Math.max(from, b);
      }
      if (from < sx1) pieces.push([from, sx1]);
      for (const [px0, px1] of pieces) {
        world.addSlab(px0, px1, za, zb, y);
        if (BRIGHT) {
          // Kerb, grass strip, paving, outwards from the road.
          const bands = [
            [kerbMat, 0, 0.3],
            ...(grassy ? [[vergeMat, 0.3, 1.4]] : []),
            [paversMat, grassy ? 1.4 : 0.3, SIDEWALK + 2],
          ];
          for (const [mat, d0, d1] of bands) {
            const z0 = zi + side * d0;
            const z1 = zi + side * d1;
            const [a, b] = [Math.min(z0, z1), Math.max(z0, z1)];
            builder(mat).addQuad([px0, y, a], [px1, y, a], [px1, y, b], [px0, y, b], [0, 1, 0], [px0 / 2, a / 2], [px1 / 2, a / 2], [px1 / 2, b / 2], [px0 / 2, b / 2]);
          }
          builder(kerbMat).addQuad([px0, ground - 0.2, zi], [px1, ground - 0.2, zi], [px1, y, zi], [px0, y, zi], [0, 0, -side], [px0 / 2, 0], [px1 / 2, 0], [px1 / 2, 0.15], [px0 / 2, 0.15]);
        } else {
          walk.addQuad([px0, y, za], [px1, y, za], [px1, y, zb], [px0, y, zb], [0, 1, 0], [px0 / 2, za / 2], [px1 / 2, za / 2], [px1 / 2, zb / 2], [px0 / 2, zb / 2]);
          walk.addQuad([px0, ground - 0.2, zi], [px1, ground - 0.2, zi], [px1, y, zi], [px0, y, zi], [0, 0, -side], [px0 / 2, 0], [px1 / 2, 0], [px1 / 2, 0.15], [px0 / 2, 0.15]);
        }
        if (px1 - px0 > 20) pavementSpots.push({ island: isl.id, x0: px0 + 3, x1: px1 - 3, z: sz + side * (ROAD_HALF_WIDTH + 2.4), y });
      }
    }
    // Round each junction's curves: the kerb following the apron's edges,
    // the pavement filling the corner out to where the main street's
    // pavement and one as wide up the side street would meet.
    const PAVE = SIDEWALK + 2;
    for (const jn of ownJoins) {
      for (const sd of jn.sides) {
        const K = sd.pts.slice(1); // (from where the curve leaves the main street)
        const first = K[0];
        const last = K[K.length - 1];
        const top = (p) => p.y + curbH;
        // The far corner: the main street's pavement's outer line, crossed
        // with the side street's, as offset from its last stretch.
        const o0 = [first.x + first.n[0] * PAVE, first.z + first.n[1] * PAVE];
        const o1 = [last.x + last.n[0] * PAVE, last.z + last.n[1] * PAVE];
        const pr = K[Math.max(0, K.length - 4)];
        const d1 = [last.x - pr.x, last.z - pr.z];
        let Q = null;
        if (Math.abs(d1[1]) > 1e-3) {
          // (The main street runs along x, so its pavement's outer line is z = o0's.)
          const s = (o0[1] - o1[1]) / d1[1];
          Q = [o1[0] + d1[0] * s, o0[1]];
          // (Not where the side street leaves at a slant and they meet far off.)
          if (Math.hypot(Q[0] - o0[0], Q[1] - o0[1]) > PAVE * 2.5 || Math.sign(Q[1] - sz) !== Math.sign(o0[1] - sz) || Math.abs(Q[1] - sz) < Math.abs(o0[1] - sz) - 0.5) Q = null;
        }
        const yQ = top(first);
        // Bands out from the kerb line, as on the straight: kerb, grass, then
        // the paving out to the far corner.
        const at = (p, d) => [p.x + p.n[0] * d, top(p), p.z + p.n[1] * d];
        const flat = (g, a, b, c) => {
          const n0 = g.addVertex(a, [0, 1, 0], [a[0] / 2, a[2] / 2]);
          const n1 = g.addVertex(b, [0, 1, 0], [b[0] / 2, b[2] / 2]);
          const n2 = g.addVertex(c, [0, 1, 0], [c[0] / 2, c[2] / 2]);
          g.addTriangle(n0, n1, n2, [0, 1, 0]);
          // (The car's wheels and you on foot rest on it: surface.js.)
          world.surface.addTriPad([a[0], a[2]], [b[0], b[2]], [c[0], c[2]], Math.min(a[1], b[1], c[1]));
        };
        const band = (g, d0, d1) => {
          for (let i = 0; i + 1 < K.length; i++) {
            flat(g, at(K[i], d0), at(K[i + 1], d0), at(K[i + 1], d1));
            flat(g, at(K[i], d0), at(K[i + 1], d1), at(K[i], d1));
          }
        };
        const kerbG = BRIGHT ? builder(kerbMat) : walk;
        const paveG = walk;
        let inner = 0;
        if (BRIGHT) {
          band(kerbG, 0, 0.3);
          inner = 0.3;
          if (grassy) {
            band(builder(vergeMat), 0.3, 1.4);
            inner = 1.4;
          }
        }
        if (Q) {
          const q = [Q[0], yQ, Q[1]];
          flat(paveG, at(first, inner), at(first, PAVE), q);
          for (let i = 0; i + 1 < K.length; i++) flat(paveG, at(K[i], inner), q, at(K[i + 1], inner));
          flat(paveG, at(last, inner), q, at(last, PAVE));
        } else band(paveG, inner, Math.min(PAVE, 3));
        // The kerb's face, down to the road.
        for (let i = 0; i + 1 < K.length; i++) {
          const a = K[i];
          const b = K[i + 1];
          kerbG.addQuad([a.x, a.y - 0.25, a.z], [b.x, b.y - 0.25, b.z], [b.x, top(b), b.z], [a.x, top(a), a.z], [-a.n[0], 0, -a.n[1]], [0, 0], [1, 0], [1, 0.15], [0, 0.15]);
        }
      }
    }
    // Red surface and give-way triangles where each side street meets the main street.
    if (BRIGHT) {
      const hw = ROAD_HALF_WIDTH - 0.5;
      const at = (j, along, across, lift) => {
        const x = j.x + j.dx * along - j.dz * across;
        const z = j.z + j.dz * along + j.dx * across;
        return [x, world.surfaceHeight(x, z, ground + 1) + lift, z];
      };
      for (const j of joins) {
        const red = builder(redMat);
        for (let s = 1.4; s < 9; s += 1.9) {
          const e = Math.min(9, s + 1.9);
          red.addQuad(at(j, s, -hw, 0.02), at(j, s, hw, 0.02), at(j, e, hw, 0.02), at(j, e, -hw, 0.02), [0, 1, 0], [0, 0], [1, 0], [1, 1], [0, 1]);
        }
        const teeth = builder(teethMat);
        for (let c = -hw + 0.35; c < hw - 0.2; c += 0.8) {
          const a = at(j, 0.35, c - 0.25, 0.03);
          const b = at(j, 0.35, c + 0.25, 0.03);
          const p = at(j, 1.05, c, 0.03);
          const n0 = teeth.addVertex(a, [0, 1, 0], [0, 0]);
          const n1 = teeth.addVertex(b, [0, 1, 0], [1, 0]);
          const n2 = teeth.addVertex(p, [0, 1, 0], [0.5, 1]);
          teeth.addTriangle(n0, n2, n1, [0, 1, 0]);
        }
      }
    }
    for (let x = sx0 + 10, k = 0; x < sx1 - 5; x += 32, k++) {
      const side = k % 2 === 0 ? 1 : -1;
      if (onSideStreet(x, SIDE + 2) || inCut(side, x, 2)) continue;
      const z = sz + side * (ROAD_HALF_WIDTH + 0.8);
      const yaw = side > 0 ? Math.PI : 0;
      lampMatrices.push(Matrix.Compose(Vector3.One(), Quaternion.RotationYawPitchRoll(yaw, 0, 0), new Vector3(x, ground + 0.16, z)));
      colliders.addCircle(x, z, 0.2);
    }
  }

  // (Two main streets' pavements, then one back street's, and so on.)
  backSpots.forEach((s, i) => pavementSpots.splice(Math.min(pavementSpots.length, i * 3 + 2), 0, s));

  // The alleys, between the buildings as they turned out; kept clear from here on.
  const alleyParts = buildAlleys(scene, world, colliders, alleys, { paint, painted, boxes: roofs.map((r) => r.box).filter(Boolean) });
  for (const m of alleyParts.flat) flatMats.add(m);
  world.clearAreas ??= [];
  for (const a of alleys) world.clearAreas.push({ x: a.x, z: (a.z0 + a.z1) / 2, r: Math.abs(a.z1 - a.z0) / 2 + 2, ux: 0, uz: 1, hu: Math.abs(a.z1 - a.z0) / 2 + 1.5, hw: a.hw + 0.8 });

  // Things on the pavements (added to the builders, like the buildings).
  buildStreetFurniture(scene, colliders, streets, mats, paint);

  const meshes = [];
  const casters = [];
  for (const [mat, g] of builders) {
    fillColours(g);
    const m = g.toMesh(`town_${mat.name}`, scene);
    m.material = mat;
    meshes.push(m);
    // (Not the pavement, nor see-through railings and glass.)
    if (!flatMats.has(mat) && mat !== mats.railing && mat.alpha === 1) casters.push(m);
  }

  // --- Street lamps -------------------------------------------------------------
  // (No caps on the pole: one end is in the pavement, the other far overhead.
  // The triangles saved pay for the new buildings.)
  const pole = MeshBuilder.CreateCylinder("lampPole", { height: 7.6, diameterTop: 0.12, diameterBottom: 0.2, tessellation: 8, cap: Mesh.NO_CAP }, scene);
  pole.position.y = 3.8;
  const arm = MeshBuilder.CreateBox("lampArm", { width: 0.1, height: 0.1, depth: 2.0 }, scene);
  arm.position.set(0, 7.5, 0.95);
  const lamp = Mesh.MergeMeshes([pole, arm], true, true);
  lamp.name = "lamps";
  lamp.material = plainMaterial(scene, "lampMetal", rgb(0.16, 0.17, 0.18), { metallic: 0.6, roughness: 0.45 });
  // The lamp head is separate so it can glow at night.
  const head = MeshBuilder.CreateBox("lampHeads", { width: 0.34, height: 0.14, depth: 0.7 }, scene);
  head.bakeTransformIntoVertices(Matrix.Translation(0, 7.42, 1.85));
  const glow = plainMaterial(scene, "lampGlow", rgb(0.85, 0.85, 0.8), { roughness: 0.3 });
  glow.emissiveColor = new Color3(0, 0, 0);
  head.material = glow;
  const buf = new Float32Array(lampMatrices.length * 16);
  lampMatrices.forEach((m, i) => m.copyToArray(buf, i * 16));
  lamp.thinInstanceSetBuffer("matrix", buf, 16, true);
  head.thinInstanceSetBuffer("matrix", buf.slice(), 16, true);
  casters.push(lamp);
  meshes.push(lamp, head);
  // Where each lamp's light falls on the street.
  const lampSpots = lampMatrices.map((m) => {
    const p = Vector3.TransformCoordinates(new Vector3(0, 0, 1.85), m);
    return { x: p.x, y: p.y - 0.1, z: p.z };
  });
  lampSpots.push(...alleyParts.lampSpots);

  for (const m of meshes) {
    m.receiveShadows = true;
    m.isPickable = false;
    if (m !== lamp && m !== head) m.freezeWorldMatrix();
  }
  // The shops you can walk into (shops.js): each one's door on the street,
  // the way out from it (n, towards the road), its name and the town's style.
  const shops = [];
  for (const st of streets) {
    for (const u of st.units) {
      if (u.type !== "shop" && u.type !== "archShop") continue;
      const w = u.wall;
      // (A shop's door is at the right of its 7 m front, facades.js; an arched shop opens in the middle.)
      let s = u.type === "shop" ? u.start + (u.unitLen * 5.875) / 7 : (u.a + u.b) / 2;
      if (s < u.a + 0.4 || s > u.b - 0.4) s = (u.a + u.b) / 2;
      const x = w.p[0] + w.dx * s;
      const z = w.p[1] + w.dz * s;
      shops.push({ name: u.text, style: st.style, x, z, nx: w.n[0], nz: w.n[2], y: u.y, sz: st.sz });
    }
  }
  return { meshes, casters, pavementSpots, lampSpots, lampGlow: glow, parks, roofs, shops, yardTrees };
}
