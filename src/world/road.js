import { MeshBuilder, Mesh, Vector3, DynamicTexture, Color3 } from "@babylonjs/core";
import { clamp, lerp, smoothstep } from "../noise.js";
import { GeometryBuilder, normalize, cross } from "../geom.js";
import { surfaceMaterial, plainMaterial, rgb, cleanTarmac, cloneMaterial } from "./materials.js";
import { LOOK } from "../look.js";
import { TOWNS, ISLANDS, ROAD_HALF_WIDTH, ROAD_LANE, ROAD_LANES, ROAD_SAMPLE_STEP, MOTORWAY } from "./layout.js";
import { MEDIAN, MOTORWAY_HW, halfWidthAt, laneOffset, widthShare } from "./motorway.js";
import { slipBeside } from "./slips.js";
import { SEA_FLOOR } from "./islands.js";
import { buildRiverBridge, wallMaterial } from "./riverBridges.js";
import { buildTowerBridge } from "./towerBridge.js";
import { isParkingKerb } from "./parking.js";
import { apronHeight } from "./junctions.js";

const LIFT = 0.04; // road surface sits this far above the height grid
const SIGN_FONT = "Segoe UI, Helvetica, Arial, sans-serif";
const ASPHALT_TILE = 7; // metres per asphalt texture repeat

// The town a point is in (with a margin around each), or null.
export function townAt(x, z, margin = 0) {
  for (const t of TOWNS) if (Math.abs(x - t.cx) < t.hx + margin && Math.abs(z - t.cz) < t.hz + margin) return t;
  return null;
}

export function inTown(x, z, margin = 0) {
  return townAt(x, z, margin) !== null;
}

export function onMainStreet(x, z) {
  return TOWNS.some((t) => x > t.street.x0 && x < t.street.x1 && Math.abs(z - t.street.z) < 19);
}

// Per-sample frame: centre point, right vector and surface normal.
function frames(road) {
  const { points, heights, tangents, count, closed } = road;
  const out = [];
  for (let i = 0; i < count; i++) {
    const [x, z] = points[i];
    const [tx, tz] = tangents[i];
    const prev = closed ? (i - 1 + count) % count : Math.max(0, i - 1);
    const next = closed ? (i + 1) % count : Math.min(count - 1, i + 1);
    const run = Math.max(1, next - prev) * ROAD_SAMPLE_STEP;
    const slope = closed ? (heights[next] - heights[prev]) / (2 * ROAD_SAMPLE_STEP) : (heights[next] - heights[prev]) / run;
    const t3 = normalize([tx, slope, tz]);
    const right = [tz, 0, -tx];
    const n = normalize(cross(t3, right));
    out.push({ c: [x, heights[i] + LIFT, z], right, n, along: i * ROAD_SAMPLE_STEP });
  }
  return out;
}

const at = (f, off, dy = 0) => [f.c[0] + f.right[0] * off, f.c[1] + dy, f.c[2] + f.right[2] * off];
const up = (p, y) => [p[0], p[1] + y, p[2]];

// Runs of consecutive sample indices for which `test(i)` is true.
function runs(count, closed, test) {
  const out = [];
  let cur = null;
  for (let i = 0; i < count; i++) {
    if (test(i)) {
      if (!cur) cur = [i, i];
      cur[1] = i;
    } else if (cur) {
      out.push(cur);
      cur = null;
    }
  }
  if (cur) out.push(cur);
  // Join a run that wraps past the end of a loop.
  if (closed && out.length > 1 && out[0][0] === 0 && out[out.length - 1][1] === count - 1) {
    const last = out.pop();
    out[0] = [last[0], out[0][1] + count];
  }
  return out;
}

// A box-section strip running along the road between two side offsets
// (used for bridge parapets and the slab). "inner" faces the road centre,
// "outer" faces away from it.
function addStrip(g, F, i0, i1, n, offA, offB, yBot, yTop, faces) {
  const side = Math.sign(offA + offB);
  const offIn = Math.abs(offA) < Math.abs(offB) ? offA : offB;
  const offOut = offIn === offA ? offB : offA;
  for (let k = i0; k < i1; k++) {
    const f0 = F[k % n];
    const f1 = F[(k + 1) % n];
    const out = [f0.right[0] * side, 0, f0.right[2] * side];
    const inn = [-out[0], 0, -out[2]];
    const v0 = k * 0.25;
    const v1 = v0 + 0.25;
    if (faces.includes("inner")) g.addQuad(up(at(f0, offIn), yBot), up(at(f1, offIn), yBot), up(at(f1, offIn), yTop), up(at(f0, offIn), yTop), inn, [v0, 0], [v1, 0], [v1, 1], [v0, 1]);
    if (faces.includes("outer")) g.addQuad(up(at(f0, offOut), yBot), up(at(f1, offOut), yBot), up(at(f1, offOut), yTop), up(at(f0, offOut), yTop), out, [v0, 0], [v1, 0], [v1, 1], [v0, 1]);
    if (faces.includes("top")) g.addQuad(up(at(f0, offIn), yTop), up(at(f1, offIn), yTop), up(at(f1, offOut), yTop), up(at(f0, offOut), yTop), [0, 1, 0], [v0, 0], [v1, 0], [v1, 0.3], [v0, 0.3]);
    if (faces.includes("bottom")) g.addQuad(up(at(f0, offIn), yBot), up(at(f1, offIn), yBot), up(at(f1, offOut), yBot), up(at(f0, offOut), yBot), [0, -1, 0], [v0, 0], [v1, 0], [v1, 1], [v0, 1]);
  }
}

export function buildRoad(scene, world, colliders) {
  const asphalt = LOOK.cleanRoads ? cleanTarmac(scene, "asphalt") : surfaceMaterial(scene, "asphalt", "asphalt", { bump: 0.6 });
  // Connectors are drawn just on top of the loop where they join it.
  const asphaltTop = cloneMaterial(asphalt, "asphaltTop");
  asphaltTop.zOffset = -1;
  // (The bright look: a clean pale stone edge instead of loose gravel.)
  const gravel = LOOK.cleanRoads ? cleanTarmac(scene, "gravel", [158, 154, 146]) : surfaceMaterial(scene, "gravel", "rock", { tint: rgb(0.8, 0.76, 0.7), bump: 0.7 });
  const white = plainMaterial(scene, "paintWhite", rgb(0.78, 0.78, 0.74), { roughness: 0.55 });
  const yellow = plainMaterial(scene, "paintYellow", rgb(0.85, 0.62, 0.08), { roughness: 0.55 });
  // British double yellow lines (no parking) are a paler, lemon yellow.
  const yellowUK = plainMaterial(scene, "paintYellowUK", rgb(0.93, 0.74, 0.1), { roughness: 0.55 });
  white.zOffset = yellow.zOffset = yellowUK.zOffset = -2;
  const steel = plainMaterial(scene, "steel", rgb(0.6, 0.62, 0.64), { metallic: 0.85, roughness: 0.38 });
  const concrete = surfaceMaterial(scene, "concrete", "plaster", { tint: rgb(0.78, 0.78, 0.76) });
  const red = plainMaterial(scene, "bridgeRed", rgb(0.62, 0.11, 0.05), { metallic: 0.3, roughness: 0.5 });

  const meshes = [];
  const casters = [];
  const nearCasters = []; // { meshes, box: [x0, z0, x1, z1] }: cast shadows only when you are near
  const keep = (m, material, cast = false) => {
    m.material = material;
    m.receiveShadows = true;
    m.isPickable = false;
    m.freezeWorldMatrix();
    meshes.push(m);
    if (cast) casters.push(m);
    return m;
  };

  // The country roads (layout.js COUNTRY_ROADS) are many and short, so each
  // country's are drawn together, one mesh per material, to save draw calls.
  const merged = new Map();
  // Every double yellow line in Britain's towns, drawn together.
  const ukYellow = new GeometryBuilder();
  // The grass down the middle of the dual carriageways, and its kerbs.
  const turf = new GeometryBuilder();
  const kerbs = new GeometryBuilder();
  const mergedFor = (road) => {
    if (!road.country) return null;
    if (!merged.has(road.island)) merged.set(road.island, { surf: new GeometryBuilder(), sh: new GeometryBuilder(), lines: new GeometryBuilder(), centre: new GeometryBuilder(), rail: new GeometryBuilder() });
    return merged.get(road.island);
  };

  for (const road of world.network.roads) {
    if (road.strip) continue; // a drag strip draws itself (dragstrips.js)
    const F = frames(road);
    if (road.motorway) {
      buildMotorway(scene, world, road, F, { asphaltTop, gravel, white, steel, concrete }, keep, colliders, nearCasters);
      for (const s of road.rivers ?? []) buildRiverBridge(scene, road, F, s, keep, nearCasters);
      continue;
    }
    const hw = road.hw ?? ROAD_HALF_WIDTH;
    const n = road.count;
    const closed = road.closed;
    const segs = closed ? n : n - 1;
    const isUSA = road.island === "usa";
    const shared = mergedFor(road);

    // --- Asphalt -----------------------------------------------------------
    const surf = shared?.surf ?? new GeometryBuilder();
    const base = surf.vertexCount;
    // (A slip road stops at the edge of the motorway it runs beside.)
    const slip = road.slip;
    const reach = (i, side) => (slip && side === slip.toward ? clamp(slip.w[i] - MOTORWAY_HW + 0.6, -hw, hw) : hw);
    for (let i = 0; i <= segs; i++) {
      const f = F[i % n];
      const v = (i * ROAD_SAMPLE_STEP) / ASPHALT_TILE;
      surf.addVertex(at(f, -reach(i % n, -1)), f.n, [0, v]);
      surf.addVertex(at(f, reach(i % n, 1)), f.n, [(2 * hw) / ASPHALT_TILE, v]);
    }
    // Where a road ends on another, its last stretch is the junction's
    // apron instead (junctions.js), and the road it joins has no edge of its
    // own across the mouth.
    const { inTrim, inMouth, nearMouth } = joinGaps(road);
    for (let i = 0; i < segs; i++) {
      if (inTrim(i)) continue;
      const a = base + i * 2;
      surf.addTriangle(a, a + 1, a + 3, F[i].n);
      surf.addTriangle(a, a + 3, a + 2, F[i].n);
    }
    if (!shared) keep(surf.toMesh(`road_${road.id}`, scene), closed ? asphalt : asphaltTop);

    // Leave gaps in paint and gravel round crossroads and other plain
    // meetings, and in barriers wherever another road joins or crosses.
    const nearMeet = (i, r) => world.network.isNearMeeting(road.points[i % n][0], road.points[i % n][1], r);
    const nearPlain = (i, r) => world.network.isNearPlain(road.points[i % n][0], road.points[i % n][1], r);
    const isBridge = (i) => road.bridge[i % n];

    // --- Gravel shoulders with a skirt that hides any gap underneath ---------
    const sh = shared?.sh ?? new GeometryBuilder();
    const bare = (i) => onMainStreet(...road.points[i % n]) || isBridge(i) || nearPlain(i, hw + 1.5);
    // (A roundabout's ring has none on the inside: the island's kerb is there, roundabouts.js.)
    const rb = road.ring;
    const innerSide = rb ? Math.sign((rb.x - F[0].c[0]) * F[0].right[0] + (rb.z - F[0].c[2]) * F[0].right[2]) : 0;
    for (let side = -1; side <= 1; side += 2) {
      if (side === innerSide) continue;
      for (let k = 0; k < segs; k++) {
        if (bare(k) || bare(k + 1) || inTrim(k) || inMouth(k, side)) continue;
        if (slip && side === slip.toward && k >= slip.gore - 2) continue;
        const f0 = F[k % n];
        const f1 = F[(k + 1) % n];
        const v0 = f0.along / 4;
        const v1 = v0 + ROAD_SAMPLE_STEP / 4;
        const out = normalize([f0.right[0] * side, 0.2, f0.right[2] * side]);
        // (Deeper by a junction, where the ground is kept low: islands.js.)
        const deep = nearMouth(k, side) ? -3 : -0.9;
        sh.addQuad(at(f0, side * hw, -0.005), at(f1, side * hw, -0.005), at(f1, side * (hw + 1.6), -0.08), at(f0, side * (hw + 1.6), -0.08), f0.n, [0, v0], [0, v1], [0.4, v1], [0.4, v0]);
        sh.addQuad(at(f0, side * (hw + 1.6), -0.08), at(f1, side * (hw + 1.6), -0.08), at(f1, side * (hw + 1.75), deep), at(f0, side * (hw + 1.75), deep), out, [0.4, v0], [0.4, v1], [0.6, v1], [0.6, v0]);
      }
    }
    if (sh.vertexCount && !shared) keep(sh.toMesh(`shoulders_${road.id}`, scene), gravel);

    // --- Painted lines ------------------------------------------------------------
    const lines = shared?.lines ?? new GeometryBuilder();
    const centre = shared?.centre ?? new GeometryBuilder();
    const strip = (g, off, w, i, j) => {
      const f0 = F[i % n];
      const f1 = F[j % n];
      g.addQuad(at(f0, off - w / 2), at(f1, off - w / 2), at(f1, off + w / 2), at(f0, off + w / 2), f0.n, [0, 0], [0, 1], [1, 1], [1, 0]);
    };
    const isUK = road.island === "britain";
    if (slip) slipLines(road, F, lines, inTrim, inMouth);
    for (let i = 0; i < segs && !slip; i++) {
      if (nearPlain(i, hw + 0.5) || nearPlain(i + 1, hw + 0.5) || inTrim(i)) continue;
      for (const side of [-1, 1]) {
        if (inMouth(i, side)) continue;
        // In Britain's towns: double yellow lines by the kerb, except where
        // cars may park (parking.js), which has no line at all. Elsewhere a
        // white line along the edge.
        const p = at(F[i % n], side * hw);
        const q = at(F[(i + 1) % n], side * hw);
        const mx = (p[0] + q[0]) / 2;
        const mz = (p[2] + q[2]) / 2;
        if (isUK && inTown(mx, mz)) {
          if (isParkingKerb(world.network, mx, mz)) continue;
          strip(ukYellow, side * (hw - 0.22), 0.1, i, i + 1);
          strip(ukYellow, side * (hw - 0.42), 0.1, i, i + 1);
        } else strip(lines, side * (hw - 0.35), 0.15, i, i + 1);
      }
      const dash = i % 5 < 2; // 4 m dash, 6 m gap
      // Between the lanes going the same way.
      if (!road.hw && dash) for (const side of [-1, 1]) for (let k = 1; k < ROAD_LANES; k++) if (k > 1 || !road.dual?.[i]) strip(lines, side * k * ROAD_LANE, 0.14, i, i + 1);
      if (isUSA && !rb) {
        // Double yellow centre line. (Round a roundabout, all one way: white dashes.)
        strip(centre, -0.14, 0.11, i, i + 1);
        strip(centre, 0.14, 0.11, i, i + 1);
      } else if (road.dual?.[i + 1] || road.dual?.[i]) {
        // (A line along each side of the grass, opening out with it.)
        const off = (k) => 0.15 + (MEDIAN + 0.3) * road.dual[k];
        for (const side of [-1, 1]) {
          const [a, b] = [side * off(i), side * off(i + 1)];
          lines.addQuad(at(F[i], a - 0.07), at(F[i + 1], b - 0.07), at(F[i + 1], b + 0.07), at(F[i], a + 0.07), F[i].n, [0, 0], [0, 1], [1, 1], [1, 0]);
        }
      } else if (!road.hw) {
        // (Two solid lines down the middle of a road with lanes to spare: nobody needs the other side.)
        strip(lines, -0.15, 0.12, i, i + 1);
        strip(lines, 0.15, 0.12, i, i + 1);
      } else if (dash) strip(lines, 0, 0.14, i, i + 1);
    }
    if (road.dual) grassStrip(road, F, turf, kerbs);
    if (lines.vertexCount && !shared) keep(lines.toMesh(`lines_${road.id}`, scene), white);
    if (centre.vertexCount && !shared) keep(centre.toMesh(`centre_${road.id}`, scene), yellow);

    // --- Guard rails where the road sits high on a fill (on land) -------------
    const rail = shared?.rail ?? new GeometryBuilder();
    const railOff = hw + 1.2;
    for (let side = -1; side <= 1; side += 2) {
      // (Open where a forest track comes out: forestTracks.js.)
      const gate = F.map((f) => {
        const q = at(f, side * railOff);
        return (world.trackDistance?.(q[0], q[2]) ?? 99) < 5.2;
      });
      const needs = F.map((f, i) => {
        if (gate[i]) return false;
        // (No barrier across the way into a fuel station.)
        if (rb || isBridge(i) || nearMeet(i, hw + 10) || inTown(f.c[0], f.c[2], 30) || !world.isClear(f.c[0], f.c[2])) return false;
        // (Nor across the mouth of a road that joins it at a slant.)
        const q = at(f, side * railOff);
        if (slip && (world.getRoadDistance(q[0], q[2]) < ROAD_HALF_WIDTH + 0.3 || (side === slip.toward && i > slip.gore - 4))) return false;
        if (nearMeet(i, hw + 40) && world.getRoadDistance(q[0], q[2]) < hw + 0.5) return false;
        const p = at(f, side * (hw + 9));
        return f.c[1] - world.baseHeight(p[0], p[2]) > 2.5;
      });
      for (let i = 0; i < n; i++) if (!needs[i] && !gate[i] && needs[(i - 3 + n) % n] && needs[(i + 3) % n] && !isBridge(i)) needs[i] = true;
      for (let i = 0; i < segs; i++) {
        const j = (i + 1) % n;
        if (!needs[i] || !needs[j]) continue;
        const f0 = F[i];
        const f1 = F[j];
        const a = at(f0, side * railOff);
        const b = at(f1, side * railOff);
        const out = [f0.right[0] * side, 0, f0.right[2] * side];
        const inward = [-out[0], 0, -out[2]];
        const y0 = 0.45;
        const y1 = 0.78;
        rail.addQuad(up(a, y0), up(b, y0), up(b, y1), up(a, y1), inward, [0, 0], [1, 0], [1, 1], [0, 1]);
        rail.addQuad(up(a, y0), up(b, y0), up(b, y1), up(a, y1), out, [0, 0], [1, 0], [1, 1], [0, 1]);
        rail.addQuad(up(a, y1), up(b, y1), up(b, y1 + 0.02), up(a, y1 + 0.02), [0, 1, 0], [0, 0], [1, 0], [1, 1], [0, 1]);
        if (i % 2 === 0) {
          const s = 0.07;
          const fx = [f0.right[2], 0, -f0.right[0]];
          const pts = [
            [a[0] - out[0] * s - fx[0] * s, a[2] - out[2] * s - fx[2] * s],
            [a[0] + out[0] * s - fx[0] * s, a[2] + out[2] * s - fx[2] * s],
            [a[0] + out[0] * s + fx[0] * s, a[2] + out[2] * s + fx[2] * s],
            [a[0] - out[0] * s + fx[0] * s, a[2] - out[2] * s + fx[2] * s],
          ];
          for (let k = 0; k < 4; k++) {
            const p = pts[k];
            const q = pts[(k + 1) % 4];
            const mid = [(p[0] + q[0]) / 2 - a[0], 0, (p[1] + q[1]) / 2 - a[2]];
            rail.addQuad([p[0], a[1] - 0.6, p[1]], [q[0], a[1] - 0.6, q[1]], [q[0], a[1] + y1, q[1]], [p[0], a[1] + y1, p[1]], normalize(mid), [0, 0], [1, 0], [1, 1], [0, 1]);
          }
        }
        // (Only at this road's own height: a flyover above doesn't hit it.)
        colliders.addSegment(a[0], a[2], b[0], b[2], Math.min(a[1], b[1]) - 2.5, Math.max(a[1], b[1]) + 2.5);
      }
    }
    if (rail.vertexCount && !shared) keep(rail.toMesh(`rails_${road.id}`, scene), steel, true);

    // --- Bridges ---------------------------------------------------------------------
    // Tower Bridge has its own deck, railings and piers (towerBridge.js), so the
    // plain bridge stops at each end of it (it spans all the water, so only a
    // short stretch ashore is left at each end).
    const tower = road.towerSpan;
    for (const [r0, r1raw] of runs(n, closed, (i) => isBridge(i))) {
      // Start the structure a little before the water and end a little after.
      const b0 = Math.max(0, r0 - 6);
      const b1 = Math.min(closed ? r1raw + 6 : n - 1, r1raw + 6);
      const pieces = (tower && tower.i0 >= b0 && tower.i1 <= b1 ? [[b0, tower.i0], [tower.i1, b1]] : [[b0, b1]]).filter(([p0, p1]) => p1 > p0);
      const river = road.rivers?.find((s) => s.i0 >= r0 && s.i1 <= r1raw);
      const deck = new GeometryBuilder();
      const walls = new GeometryBuilder();
      for (const [p0, p1] of pieces) {
        // Slab under the road, and parapet walls along both edges.
        addStrip(deck, F, p0, p1, n, -hw - 0.6, hw + 0.6, -1.4, -0.05, ["bottom"]);
        addStrip(deck, F, p0, p1, n, hw + 0.6, hw + 0.6, -1.4, 0, ["outer"]);
        addStrip(deck, F, p0, p1, n, -hw - 0.6, -hw - 0.6, -1.4, 0, ["outer"]);
        for (const side of [-1, 1]) {
          const inner = side * (hw + 0.15);
          const outer = side * (hw + 0.6);
          addStrip(walls, F, p0, p1, n, inner, outer, -0.05, 0.95, ["inner", "top", "outer"]);
          for (let k = p0; k < p1; k++) {
            const a = at(F[k % n], inner);
            const b = at(F[(k + 1) % n], inner);
            colliders.addSegment(a[0], a[2], b[0], b[2], Math.min(a[1], b[1]) - 2.5, Math.max(a[1], b[1]) + 2.5);
          }
          // Where a wall stops at Tower Bridge, close its end.
          for (const [k, dir] of [[p0, -1], [p1, 1]]) {
            if (k === b0 || k === b1) continue;
            const f = F[k % n];
            const fwd = [-f.right[2] * dir, 0, f.right[0] * dir];
            walls.addQuad(at(f, inner, -0.05), at(f, outer, -0.05), at(f, outer, 0.95), at(f, inner, 0.95), fwd, [0, 0], [0.1, 0], [0.1, 0.25], [0, 0.25]);
          }
        }
      }
      // Piers down to the sea bed every 40 m where it's over water.
      const piers = [];
      for (let k = b0 + 10; k < b1 - 6; k += 20) {
        const f = F[k % n];
        if (river || !isBridge(k) || (tower && k > tower.i0 - 4 && k < tower.i1 + 4)) continue;
        const ground = Math.max(world.baseHeight(f.c[0], f.c[2]), SEA_FLOOR);
        const hgt = f.c[1] - 1.4 - ground;
        if (hgt < 2) continue;
        const pier = MeshBuilder.CreateBox("pier", { width: 2.6, depth: hw * 1.3, height: hgt }, scene);
        pier.position.set(f.c[0], ground + hgt / 2, f.c[2]);
        pier.rotation.y = Math.atan2(f.right[0], f.right[2]);
        piers.push(pier);
      }
      if (deck.vertexCount) keep(deck.toMesh(`bridgeDeck_${road.id}_${r0}`, scene), concrete, true);
      if (walls.vertexCount) keep(walls.toMesh(`bridgeWalls_${road.id}_${r0}`, scene), road.style === "suspension" ? red : (river && wallMaterial(scene, road, river)) || concrete, true);
      if (piers.length) keep(Mesh.MergeMeshes(piers, true, true), concrete, true);

      if (river) buildRiverBridge(scene, road, F, river, keep, nearCasters);
      else if (road.style === "suspension") buildSuspension(scene, F, n, b0, b1, red, keep);
    }
    // (Tower Bridge is long, so its stretches cast shadows only when you're
    // near them: main.js adds and drops them.)
    if (tower) nearCasters.push(...buildTowerBridge(scene, world, road, F, keep, colliders, { concrete }));
  }
  drawJoins(scene, world, { asphaltTop, gravel, white, yellow }, keep);
  if (turf.vertexCount) {
    keep(turf.toMesh("medianGrass", scene), surfaceMaterial(scene, "medianGrass", "grass", { tile: 1, tint: rgb(0.8, 1.2, 0.6) }));
    keep(kerbs.toMesh("medianKerbs", scene), concrete);
  }
  if (ukYellow.vertexCount) keep(ukYellow.toMesh("ukYellowLines", scene), yellowUK);
  for (const [island, b] of merged) {
    keep(b.surf.toMesh(`countryRoads_${island}`, scene), asphaltTop);
    if (b.sh.vertexCount) keep(b.sh.toMesh(`countryShoulders_${island}`, scene), gravel);
    if (b.lines.vertexCount) keep(b.lines.toMesh(`countryLines_${island}`, scene), white);
    if (b.centre.vertexCount) keep(b.centre.toMesh(`countryCentre_${island}`, scene), yellow);
    if (b.rail.vertexCount) keep(b.rail.toMesh(`countryRails_${island}`, scene), steel, true);
  }

  return { meshes, casters, nearCasters };
}

// The grass between a dual carriageway's two sides: a low bank inside kerbs,
// coming to a point at each end. (Not solid: you can cross it.)
function grassStrip(road, F, turf, kerbs) {
  const KERB = 0.1;
  const TOP = 0.18;
  const half = (i) => MEDIAN * road.dual[i];
  for (let i = 0; i + 1 < road.count; i++) {
    const [a, b] = [half(i), half(i + 1)];
    if (Math.max(a, b) < 0.05) continue;
    const [f, g] = [F[i], F[i + 1]];
    const [u0, u1] = [i * ROAD_SAMPLE_STEP * 0.25, (i + 1) * ROAD_SAMPLE_STEP * 0.25];
    for (const side of [-1, 1]) {
      const [ka, kb] = [Math.max(0, a - 0.25), Math.max(0, b - 0.25)]; // the kerb's inner edge
      const out = [f.right[0] * side, 0, f.right[2] * side];
      kerbs.addQuad(at(f, side * a, -0.05), at(g, side * b, -0.05), at(g, side * b, KERB), at(f, side * a, KERB), out, [u0, 0], [u1, 0], [u1, 0.1], [u0, 0.1]);
      kerbs.addQuad(at(f, side * a, KERB), at(g, side * b, KERB), at(g, side * kb, KERB), at(f, side * ka, KERB), f.n, [u0, 0], [u1, 0], [u1, 0.1], [u0, 0.1]);
      const p = [at(f, side * ka, KERB - 0.01), at(g, side * kb, KERB - 0.01), at(g, 0, KERB + (TOP - KERB) * road.dual[i + 1]), at(f, 0, KERB + (TOP - KERB) * road.dual[i])];
      turf.addQuad(...p, f.n, ...p.map((q) => [q[0] / 6, q[2] / 6]));
    }
  }
}

// A slip road's paint: a solid line along its outer edge, which runs into
// the motorway's own as it tapers in, and one along its inner edge up to
// where it comes alongside (from there the motorway's dashes: buildMotorway),
// with white stripes over the wedge between the two.
const SLIP_NOSE = 10; // samples past `gore` where the wedge comes to its point
const MW_EDGE = MOTORWAY_HW - MOTORWAY.shoulder; // the motorway's edge line
function slipLines(road, F, lines, inTrim, inMouth) {
  const { gore, toward, w } = road.slip;
  const n = road.count;
  const hw = road.hw;
  const out = (i) => {
    const t = smoothstep(n - 30, n - 1, i);
    return -toward * lerp(hw - 0.35, MW_EDGE - 0.1 - w[i], t);
  };
  const inn = (i) => toward * Math.min(hw - 0.35, lerp(hw - 0.35, w[i] - MW_EDGE, smoothstep(gore - 4, gore + SLIP_NOSE, i)));
  const line = (off, wide, i) => lines.addQuad(at(F[i], off(i) - wide / 2), at(F[i + 1], off(i + 1) - wide / 2), at(F[i + 1], off(i + 1) + wide / 2), at(F[i], off(i) + wide / 2), F[i].n, [0, 0], [0, 1], [1, 1], [1, 0]);
  for (let i = 0; i + 1 < n; i++) {
    if (inTrim(i)) continue;
    if (!inMouth(i, -toward)) line(out, 0.15, i);
    if (i < gore + SLIP_NOSE && !inMouth(i, toward)) line(inn, 0.15, i);
    // The stripes, slanting forwards from the motorway's edge line.
    if (i > gore - 16 && i < gore + SLIP_NOSE - 3 && i % 3 === 0 && w[i] - hw < MOTORWAY_HW + 0.5) {
      const a = (k) => toward * Math.min(w[k] - MW_EDGE, hw + 6.5);
      if (Math.abs(a(i) - inn(i)) < 0.8) continue;
      const on = (p, m) => [p[0] - F[i].right[2] * m, p[1], p[2] + F[i].right[0] * m];
      const p = at(F[i], a(i));
      const q = at(F[i + 2], inn(i + 2));
      lines.addQuad(p, on(p, 0.6), on(q, 0.6), q, F[i].n, [0, 0], [0, 1], [1, 1], [1, 0]);
    }
  }
}

// Which of a road's segments are left to a junction's apron (its end, where
// it joins another), and which lie across the mouth of a road joining it, on
// which side (junctions.js).
function joinGaps(road) {
  const n = road.count;
  const trims = road.trims ?? [];
  const mouths = road.mouths ?? [];
  const within = (i, k0, k1) => (road.closed ? (((i - k0) % n) + n) % n < k1 - k0 : i >= k0 && i < k1);
  return {
    inTrim: (i) => trims.some(([a, b]) => i >= a && i < b),
    inMouth: (i, side) => mouths.some((m) => m.side === side && within(i, m.k0, m.k1)),
    nearMouth: (i, side) => mouths.some((m) => m.side === side && within(i, m.k0 - 10, m.k1 + 10)),
  };
}

// Every junction's apron, with its rounded corners (junctions.js); in the
// country also its gravel edge round the curves, the edge lines following
// them, the joining road's middle line up to a give-way line across its
// way in. (Towns have kerbs and pavements there instead: town.js.) One
// mesh per material for them all.
function drawJoins(scene, world, mats, keep) {
  const joins = world.network.joins ?? [];
  if (!joins.length) return;
  const surf = new GeometryBuilder();
  const sh = new GeometryBuilder();
  const white = new GeometryBuilder();
  const yellow = new GeometryBuilder();
  for (const jn of joins) {
    const base = surf.vertexCount;
    const { pos, nrm, uv } = jn;
    for (let v = 0; v < pos.length / 3; v++) surf.addVertex([pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]], [nrm[v * 3], nrm[v * 3 + 1], nrm[v * 3 + 2]], [uv[v * 2] / ASPHALT_TILE, uv[v * 2 + 1] / ASPHALT_TILE]);
    for (let t = 0; t < jn.tris.length; t += 3) surf.addTriangle(base + jn.tris[t], base + jn.tris[t + 1], base + jn.tris[t + 2], [0, 1, 0]);
    if (jn.town) continue;
    const onTop = (x, z, fallback) => (apronHeight(jn, x, z) ?? fallback) + 0.005;
    for (const sd of jn.sides) {
      const P = sd.pts;
      const off = (p, d, dy) => [p.x + p.n[0] * d, p.y + dy, p.z + p.n[1] * d];
      const lineAt = (p, d) => {
        const q = off(p, d, 0);
        q[1] = onTop(q[0], q[2], p.y);
        return q;
      };
      let run = 0;
      for (let i = 0; i + 1 < P.length; i++) {
        const a = P[i];
        const b = P[i + 1];
        const v0 = run / 4;
        run += Math.hypot(b.x - a.x, b.z - a.z);
        const v1 = run / 4;
        sh.addQuad(off(a, 0, -0.005), off(b, 0, -0.005), off(b, 1.6, -0.08), off(a, 1.6, -0.08), [0, 1, 0], [0, v0], [0, v1], [0.4, v1], [0.4, v0]);
        sh.addQuad(off(a, 1.6, -0.08), off(b, 1.6, -0.08), off(b, 1.75, -3), off(a, 1.75, -3), normalize([a.n[0], 0.2, a.n[1]]), [0.4, v0], [0.4, v1], [0.6, v1], [0.6, v0]);
        white.addQuad(lineAt(a, -0.275), lineAt(b, -0.275), lineAt(b, -0.425), lineAt(a, -0.425), [0, 1, 0], [0, 0], [0, 1], [1, 1], [1, 0]);
      }
    }
    giveWay(jn, white, yellow, onTop);
  }
  keep(surf.toMesh("junctionAprons", scene), mats.asphaltTop);
  if (sh.vertexCount) keep(sh.toMesh("junctionShoulders", scene), mats.gravel);
  if (white.vertexCount) keep(white.toMesh("junctionLines", scene), mats.white);
  if (yellow.vertexCount) keep(yellow.toMesh("junctionYellow", scene), mats.yellow);
}

// Across the way in, at the edge of the road joined: Britain's two broken
// lines, a stop line in the USA, a broken line in France and Egypt. And the
// joining road's middle line, on up to it.
function giveWay(jn, white, yellow, onTop) {
  const A = jn.frame;
  const sig = jn.side;
  const S = jn.road;
  const STEP = ROAD_SAMPLE_STEP;
  // The joining road's middle, in the joined road's frame (o: out from it).
  const mids = [];
  let u = jn.junction.at;
  for (let m = 0; m <= jn.mCut; m++) {
    const c = jn.centre(m);
    const l = A.local(c[0], c[1], u, m ? 12 : 40);
    u = l.u;
    mids.push({ s: l.u * STEP, o: l.o * sig });
  }
  const style = jn.island === "britain" ? "uk" : jn.island === "usa" ? "usa" : "dash";
  const bands = style === "uk" ? [[0.3, 0.5], [0.8, 1.0]] : style === "usa" ? [[0.9, 1.35]] : [[0.3, 0.8]];
  const sAt = (o) => {
    for (let i = 0; i + 1 < mids.length; i++) {
      const a = mids[i];
      const b = mids[i + 1];
      if ((a.o - o) * (b.o - o) <= 0) return a.s + ((b.s - a.s) * (o - a.o)) / (b.o - a.o || 1);
    }
    return null;
  };
  // Which way along the road joined the lane coming in lies from the middle.
  const t = S.tangents[jn.idx(4)];
  const toward = [-t[0] * jn.dir, -t[1] * jn.dir];
  const lane = (S.drive === "left" ? -1 : 1) * halfWidthAt(S, jn.idx(4)) * 0.5;
  const c4 = jn.centre(4);
  const way = Math.sign(A.local(c4[0] + toward[1] * lane, c4[1] - toward[0] * lane, mids[4].s / STEP, 12).u - mids[4].s / STEP);
  const F = jn.fits[way < 0 ? 0 : 1];
  // (A slip road off a motorway is all one way: its line goes right across.
  // One onto a motorway is only driven into: no line, and no middle line on either.)
  if (S.slip?.on) return;
  const quad = (s0, s1, o0, o1) => {
    const P = [[s0, o0], [s1, o0], [s1, o1], [s0, o1]].map(([s, o]) => {
      const [x, z] = A.world(s / STEP, o);
      return [x, onTop(x, z, A.at(s / STEP).h + 0.04) + 0.003, z];
    });
    white.addQuad(P[0], P[1], P[2], P[3], [0, 1, 0], [0, 0], [1, 0], [1, 1], [0, 1]);
  };
  for (const [d0, d1] of bands) {
    const om = sig * (jn.hwM + (d0 + d1) / 2);
    const sc = sAt(jn.hwM + (d0 + d1) / 2);
    if (sc === null || !way) continue;
    const se = F.C[0] + (F.d[0] * (om - F.C[1])) / F.d[1];
    const G = jn.fits[way < 0 ? 1 : 0];
    const from = S.slip ? G.C[0] + (G.d[0] * (om - G.C[1])) / G.d[1] + way * 0.3 : sc + way * 0.15;
    const len = (se - from) * way - 0.3;
    const [on, gap] = style === "uk" ? [0.6, 0.3] : style === "usa" ? [len, 0] : [0.5, 0.4];
    for (let a = 0; a < len - 0.05; a += on + gap) {
      const b = Math.min(len, a + on);
      quad(from + way * a, from + way * b, sig * (jn.hwM + d0), sig * (jn.hwM + d1));
    }
  }
  if (S.slip) return;
  // The middle line, from where the road now stops on to the give-way line.
  const stop = jn.hwM + bands[bands.length - 1][1] + 0.6;
  const strip = (g, p, q, r, off, w) => {
    const pts = [[p, off - w / 2], [q, off - w / 2], [q, off + w / 2], [p, off + w / 2]].map(([c, o]) => {
      const x = c[0] + r[0] * o;
      const z = c[1] + r[1] * o;
      return [x, onTop(x, z, c[2]), z];
    });
    g.addQuad(pts[0], pts[1], pts[2], pts[3], [0, 1, 0], [0, 0], [0, 1], [1, 1], [1, 0]);
  };
  for (let m = jn.mCut; m > 0; m--) {
    const a = mids[m];
    const b = mids[m - 1];
    if (a.o <= stop) break;
    const f = b.o < stop ? (a.o - stop) / (a.o - b.o) : 1;
    const ca = jn.centre(m);
    const cb = jn.centre(m - 1);
    const ha = S.heights[jn.idx(m)] + 0.04;
    const p = [ca[0], ca[1], ha];
    const q = [lerp(ca[0], cb[0], f), lerp(ca[1], cb[1], f), ha];
    const ts = S.tangents[jn.idx(m)];
    const r = [ts[1], -ts[0]];
    const i = Math.min(jn.idx(m), jn.idx(m - 1));
    if (style === "usa") {
      strip(yellow, p, q, r, -0.14, 0.11);
      strip(yellow, p, q, r, 0.14, 0.11);
    } else if (i % 5 < 2) strip(white, p, q, r, 0, 0.14);
  }
}

// A motorway (motorway.js): its own width at every sample, five lanes each
// way with a hard shoulder, a steel barrier down the middle and along both
// edges, and long bridges over the sea. Drawn in stretches of 400 m, so far
// stretches are skipped, and each stretch's barriers and bridge cast shadows
// only when you're near (main.js castNear).
function buildMotorway(scene, world, road, F, mats, keep, colliders, nearCasters) {
  const n = road.count;
  const { median, lane, lanes, shoulder } = MOTORWAY;
  const hw = (i) => road.hws[Math.min(n - 1, i)];
  const share = (i) => widthShare(road, i);
  const isBridge = (i) => road.bridge[Math.min(n - 1, i)];
  const nearPlain = (i, r) => world.network.isNearPlain(road.points[Math.min(n - 1, i)][0], road.points[Math.min(n - 1, i)][1], r);
  const { inTrim } = joinGaps(road);
  // A flat strip on the road between offsets a(i) and b(i) (from the middle, + is right).
  const paint = (g, a, b, i) => {
    const f0 = F[i];
    const f1 = F[i + 1];
    g.addQuad(at(f0, a(i)), at(f1, a(i + 1)), at(f1, b(i + 1)), at(f0, b(i)), f0.n, [0, 0], [0, 1], [1, 1], [1, 0]);
  };
  const line = (g, off, w, i) => paint(g, (k) => off(k) - w / 2, (k) => off(k) + w / 2, i);
  // A box along the road between offsets a(i) and b(i), from yBot to yTop
  // above it (barriers, parapets, the bridge slab).
  const box = (g, a, b, yBot, yTop, i) => {
    const f0 = F[i];
    const f1 = F[i + 1];
    const P = (f, off, y) => up(at(f, off), y);
    const r = f0.right;
    const fa = a(i) < b(i) ? a : b;
    const fb = fa === a ? b : a;
    g.addQuad(P(f0, fa(i), yTop), P(f1, fa(i + 1), yTop), P(f1, fb(i + 1), yTop), P(f0, fb(i), yTop), [0, 1, 0], [0, 0], [1, 0], [1, 1], [0, 1]);
    g.addQuad(P(f0, fa(i), yBot), P(f1, fa(i + 1), yBot), P(f1, fa(i + 1), yTop), P(f0, fa(i), yTop), [-r[0], 0, -r[2]], [0, 0], [1, 0], [1, 1], [0, 1]);
    g.addQuad(P(f0, fb(i), yBot), P(f1, fb(i + 1), yBot), P(f1, fb(i + 1), yTop), P(f0, fb(i), yTop), [r[0], 0, r[2]], [0, 0], [1, 0], [1, 1], [0, 1]);
    if (yBot < -0.5) g.addQuad(P(f0, fa(i), yBot), P(f1, fa(i + 1), yBot), P(f1, fb(i + 1), yBot), P(f0, fb(i), yBot), [0, -1, 0], [0, 0], [1, 0], [1, 1], [0, 1]);
  };
  // (Only at the motorway's own height: on a flyover, they don't stop the
  // traffic on the road underneath.)
  const wall = (off, i) => {
    const a = at(F[i], off);
    const b = at(F[i + 1], off);
    const y = Math.min(a[1], b[1]);
    colliders.addSegment(a[0], a[2], b[0], b[2], y - 2.5, Math.max(a[1], b[1]) + 2.5);
  };
  // How near (x, z) is to any other road's middle (piers keep off them).
  const others = world.network.roads.filter((r) => !r.motorway);
  const nearOther = (x, z, within) => others.some((r) => r.points.some(([px, pz]) => Math.abs(px - x) < within && Math.abs(pz - z) < within && Math.hypot(px - x, pz - z) < within));
  const CHUNK = 200;
  for (let c0 = 0; c0 < n - 1; c0 += CHUNK) {
    const c1 = Math.min(n - 1, c0 + CHUNK);
    const surf = new GeometryBuilder();
    const verge = new GeometryBuilder();
    const lines = new GeometryBuilder();
    const steel = new GeometryBuilder();
    const concrete = new GeometryBuilder();
    const piers = [];
    // The surface, edge to edge.
    const base = surf.vertexCount;
    for (let i = c0; i <= c1; i++) {
      const f = F[i];
      const v = (i * ROAD_SAMPLE_STEP) / ASPHALT_TILE;
      surf.addVertex(at(f, -hw(i)), f.n, [0, v]);
      surf.addVertex(at(f, hw(i)), f.n, [(2 * hw(i)) / ASPHALT_TILE, v]);
    }
    for (let k = 0; k < c1 - c0; k++) {
      if (inTrim(c0 + k)) continue;
      const a = base + k * 2;
      surf.addTriangle(a, a + 1, a + 3, F[c0 + k].n);
      surf.addTriangle(a, a + 3, a + 2, F[c0 + k].n);
    }
    for (let i = c0; i < c1; i++) {
      const s = share(i);
      const bridge = isBridge(i) || isBridge(i + 1);
      // Gravel verges on land, sloping off into a skirt that hides any gap.
      if (!bridge && !nearPlain(i, ROAD_HALF_WIDTH + 1.5) && !inTrim(i)) {
        for (const side of [-1, 1]) {
          if (slipBeside(world.network, road, i, side)) continue;
          const f0 = F[i];
          const f1 = F[i + 1];
          const v0 = f0.along / 4;
          const v1 = v0 + ROAD_SAMPLE_STEP / 4;
          const out = normalize([f0.right[0] * side, 0.2, f0.right[2] * side]);
          verge.addQuad(at(f0, side * hw(i), -0.005), at(f1, side * hw(i + 1), -0.005), at(f1, side * (hw(i + 1) + 1.6), -0.08), at(f0, side * (hw(i) + 1.6), -0.08), f0.n, [0, v0], [0, v1], [0.4, v1], [0.4, v0]);
          verge.addQuad(at(f0, side * (hw(i) + 1.6), -0.08), at(f1, side * (hw(i + 1) + 1.6), -0.08), at(f1, side * (hw(i + 1) + 1.75), -0.9), at(f0, side * (hw(i) + 1.75), -0.9), out, [0.4, v0], [0.4, v1], [0.6, v1], [0.6, v0]);
        }
      }
      // Paint: a wide solid line along each edge (inside the hard shoulder),
      // lines either side of the central reserve, dashes between the lanes;
      // where it narrows, just the edges and a solid line down the middle,
      // and an ordinary dashed middle line where it's as narrow as an ordinary road.
      if (!nearPlain(i, ROAD_HALF_WIDTH + 0.5) && !nearPlain(i + 1, ROAD_HALF_WIDTH + 0.5) && !inTrim(i)) {
        for (const side of [-1, 1]) {
          const m = slipBeside(world.network, road, i, side, SLIP_NOSE);
          // (Beside a slip road: short dashes, to cross either way.)
          if (!m || i % 2 === 0) line(lines, (k) => side * (hw(k) - shoulder * share(k) - 0.35 * (1 - share(k))), 0.2, i);
        }
        if (s > 0.98) {
          for (const side of [-1, 1]) {
            line(lines, () => side * (median - 0.25), 0.15, i);
            if (i % 6 < 2) for (let k = 1; k < lanes; k++) line(lines, () => side * (median + k * lane), 0.15, i);
          }
        } else if (s > 0.05) {
          for (const side of [-1, 1]) line(lines, (k) => side * Math.max(0.15, (median - 0.25) * share(k)), 0.13, i);
          // (The lanes running together: the dashes between them follow.)
          if (i % 5 < 2) for (const side of [-1, 1]) for (let k = 1; k < lanes; k++) if (k !== 1 && k !== 3) line(lines, (q) => (side * (laneOffset(road, q, lanes - k) + laneOffset(road, q, lanes - k - 1))) / 2, 0.14, i);
        } else {
          for (const side of [-1, 1]) line(lines, () => side * 0.15, 0.12, i);
          if (i % 5 < 2) for (const side of [-1, 1]) for (let k = 1; k < ROAD_LANES; k++) line(lines, () => side * k * ROAD_LANE, 0.14, i);
        }
      }
      // The barrier down the middle, while there's a central reserve.
      if (s > 0.5) {
        box(steel, () => -0.18, () => 0.18, 0, 0.82, i);
        wall(0, i);
      }
      // Barriers along both edges on land (bridges have their own walls).
      if (s > 0.5 && !bridge) {
        for (const side of [-1, 1]) {
          if (slipBeside(world.network, road, i, side)) continue;
          box(steel, (k) => side * (hw(k) + 0.25), (k) => side * (hw(k) + 0.45), 0, 0.78, i);
          wall(side * (hw(i) + 0.25), i);
        }
      }
      // Over the sea: the slab, a wall along each edge, and piers.
      if (bridge) {
        box(concrete, (k) => -hw(k) - 0.6, (k) => hw(k) + 0.6, -1.6, -0.05, i);
        for (const side of [-1, 1]) {
          box(concrete, (k) => side * (hw(k) + 0.15), (k) => side * (hw(k) + 0.6), -0.05, 1.0, i);
          wall(side * (hw(i) + 0.15), i);
        }
        // Piers every 40 m over the sea; on a flyover, one each side of the road
        // beneath (never on it), at the ends of the deck.
        const fly = road.flyover?.has(i);
        const flyEnd = fly && (!road.flyover.has(i - 1) || !road.flyover.has(i + 1));
        if ((i % 20 === 0 && isBridge(i) && !fly) || flyEnd) {
          const f = F[i];
          const ground = fly ? world.getHeight(f.c[0], f.c[2], f.c[1] - 3) : Math.max(world.baseHeight(f.c[0], f.c[2]), SEA_FLOOR);
          const height = f.c[1] - 1.6 - ground;
          if (height > 2 && (!fly || !nearOther(f.c[0], f.c[2], ROAD_HALF_WIDTH + 4))) {
            const pier = MeshBuilder.CreateBox("mwPier", { width: 3, depth: 2 * hw(i) * 0.72, height: height + 1 }, scene);
            pier.position.set(f.c[0], ground - 1 + (height + 1) / 2, f.c[2]);
            pier.rotation.y = Math.atan2(f.right[0], f.right[2]);
            piers.push(pier);
            // (Solid from the ground up to the deck.)
            const a = at(f, -hw(i) * 0.72);
            const b = at(f, hw(i) * 0.72);
            colliders.addSegment(a[0], a[2], b[0], b[2], ground - 1, f.c[1] - 1.6);
          }
        }
      }
    }
    const id = `${road.id}_${c0}`;
    keep(surf.toMesh(`mwRoad_${id}`, scene), mats.asphaltTop);
    if (verge.vertexCount) keep(verge.toMesh(`mwVerge_${id}`, scene), mats.gravel);
    if (lines.vertexCount) keep(lines.toMesh(`mwLines_${id}`, scene), mats.white);
    const cast = [];
    if (steel.vertexCount) cast.push(keep(steel.toMesh(`mwSteel_${id}`, scene), mats.steel));
    if (concrete.vertexCount) cast.push(keep(concrete.toMesh(`mwDeck_${id}`, scene), mats.concrete));
    if (piers.length) cast.push(keep(Mesh.MergeMeshes(piers, true, true), mats.concrete));
    if (cast.length) {
      const box2 = [Infinity, Infinity, -Infinity, -Infinity];
      for (let i = c0; i <= c1; i++) {
        const [x, z] = road.points[i];
        box2[0] = Math.min(box2[0], x - 20);
        box2[1] = Math.min(box2[1], z - 20);
        box2[2] = Math.max(box2[2], x + 20);
        box2[3] = Math.max(box2[3], z + 20);
      }
      nearCasters.push({ meshes: cast, box: box2 });
    }
  }

  // A blue sign on a gantry over each side, 300 m after you join: where
  // the motorway goes and how far. (Both carriageways' signs share one picture.)
  const ends = world.network.junctions.filter((j) => j.road === road);
  const goesTo = (end) => {
    const other = ends.find((j) => j.end === end)?.other;
    return ISLANDS.find((d) => d.id === other?.island)?.name ?? road.name ?? "";
  };
  const W = 512;
  const H = 192;
  const tex = new DynamicTexture(`mwSign_${road.id}`, { width: W, height: 2 * H }, scene, true);
  const c = tex.getContext();
  const AT = 150; // samples (300 m) in from each end
  // (Not on or near a flyover: moved along to the nearest place at least
  // 60 m from one, so it never stands over the road beneath.)
  const clear = (i) => i >= 1 && i <= n - 2 && ![...(road.flyover ?? [])].some((k) => Math.abs(k - i) < 30);
  const signAt = (i0) => {
    for (let k = 0; k < 120; k++) {
      if (clear(i0 + k)) return i0 + k;
      if (clear(i0 - k)) return i0 - k;
    }
    return i0;
  };
  const iUp = signAt(Math.min(n - 2, AT));
  const iDown = signAt(Math.max(1, n - 1 - AT));
  const dirs = [
    { dir: 1, i: iUp, to: road.signs?.[1] ?? goesTo(n - 1), left: (n - 1 - iUp) * ROAD_SAMPLE_STEP },
    { dir: -1, i: iDown, to: road.signs?.[0] ?? goesTo(0), left: iDown * ROAD_SAMPLE_STEP },
  ];
  dirs.forEach((d, k) => {
    const y0 = k * H;
    c.fillStyle = "#1d4fa3";
    c.fillRect(0, y0, W, H);
    c.strokeStyle = "#ffffff";
    c.lineWidth = 8;
    c.strokeRect(10, y0 + 10, W - 20, H - 20);
    c.fillStyle = "#ffffff";
    c.textAlign = "center";
    c.textBaseline = "middle";
    // (Smaller for a long name, to fit inside the border.)
    let size = 82;
    c.font = `bold ${size}px ${SIGN_FONT}`;
    while (c.measureText(d.to.toUpperCase()).width > W - 64 && size > 40) c.font = `bold ${(size -= 2)}px ${SIGN_FONT}`;
    c.fillText(d.to.toUpperCase(), W / 2, y0 + 78);
    c.font = `bold 46px ${SIGN_FONT}`;
    c.fillText(`${(d.left / 1000).toFixed(1)} km`, W / 2, y0 + 146);
  });
  tex.update();
  const signMat = plainMaterial(scene, `mwSignMat_${road.id}`, rgb(1, 1, 1), { roughness: 0.5 });
  signMat.albedoTexture = tex;
  signMat.emissiveTexture = tex;
  signMat.emissiveColor = new Color3(0.3, 0.3, 0.3);
  const board = new GeometryBuilder();
  const frame = new GeometryBuilder();
  const side = road.drive === "left" ? -1 : 1; // which side of the middle you drive on, going up the samples
  dirs.forEach((d, k) => {
    const f = F[d.i];
    const fwd = [-f.right[2] * d.dir, 0, f.right[0] * d.dir]; // the way the traffic goes
    const s = side * d.dir; // this carriageway's side of the middle
    const inner = 0; // (on the barrier down the middle, clear of the fast lane)
    const outer = s * (hw(d.i) + (isBridge(d.i) ? 0.38 : 0.9)); // (on a bridge, on top of its wall)
    const mid = (inner + outer) / 2;
    const half = 3.6;
    const yb = 5.4;
    const yt = 8.0;
    const P = (off, y, ahead = 0) => [f.c[0] + f.right[0] * off + fwd[0] * ahead, f.c[1] + y, f.c[2] + f.right[2] * off + fwd[2] * ahead];
    // Its face, towards the traffic coming up to it.
    const v0 = k / 2;
    const v1 = (k + 1) / 2;
    // (Left and right as the drivers see it: it depends only on which way they go.)
    const l = mid - d.dir * half;
    const r = mid + d.dir * half;
    // (The picture's top row is v = 1 - ...: DynamicTextures are drawn top down.)
    board.addQuad(P(l, yb, -0.12), P(r, yb, -0.12), P(r, yt, -0.12), P(l, yt, -0.12), [-fwd[0], 0, -fwd[2]], [0, 1 - v1], [1, 1 - v1], [1, 1 - v0], [0, 1 - v0]);
    // Its back, the beam across and the two legs.
    const bx = (a0, a1, y0, y1, d0, d1) => {
      const q = [P(a0, y0, d0), P(a1, y0, d0), P(a1, y0, d1), P(a0, y0, d1), P(a0, y1, d0), P(a1, y1, d0), P(a1, y1, d1), P(a0, y1, d1)];
      const faces = [[0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [3, 0, 4, 7], [4, 5, 6, 7]];
      for (const [a, b, cc, dd] of faces) {
        const e1 = [q[b][0] - q[a][0], q[b][1] - q[a][1], q[b][2] - q[a][2]];
        const e2 = [q[dd][0] - q[a][0], q[dd][1] - q[a][1], q[dd][2] - q[a][2]];
        const nrm = normalize(cross(e1, e2));
        frame.addQuad(q[a], q[b], q[cc], q[dd], nrm, [0, 0], [1, 0], [1, 1], [0, 1]);
        frame.addQuad(q[a], q[dd], q[cc], q[b], [-nrm[0], -nrm[1], -nrm[2]], [0, 0], [1, 0], [1, 1], [0, 1]);
      }
    };
    bx(Math.min(l, r), Math.max(l, r), yb, yt, -0.1, 0.05);
    bx(Math.min(inner, outer), Math.max(inner, outer), yt - 0.9, yt - 0.6, 0.1, 0.35);
    for (const off of [inner, outer]) {
      bx(off - 0.18, off + 0.18, -0.3, yt - 0.6, 0.05, 0.4);
      const p = P(off, 0, 0.22);
      colliders.addCircle(p[0], p[2], 0.3, f.c[1] - 2.5, f.c[1] + 2.5);
    }
  });
  keep(board.toMesh(`mwSigns_${road.id}`, scene), signMat);
  keep(frame.toMesh(`mwSignFrames_${road.id}`, scene), mats.steel, true);
}

// Two tall towers, two main cables and hanging suspenders, all bridge red.
function buildSuspension(scene, F, n, b0, b1, red, keep) {
  const len = b1 - b0;
  const towersAt = [b0 + Math.round(len * 0.28), b0 + Math.round(len * 0.72)];
  const towerTop = 68; // above the deck
  const parts = [];
  const hw = ROAD_HALF_WIDTH + 1.6;
  for (const k of towersAt) {
    const f = F[k % n];
    const yaw = Math.atan2(f.right[0], f.right[2]);
    const base = f.c[1] - 30; // legs reach down into the water
    for (const side of [-1, 1]) {
      const leg = MeshBuilder.CreateBox("leg", { width: 3.2, depth: 4.2, height: towerTop + 30 }, scene);
      const p = at(f, side * hw);
      leg.position.set(p[0], base + (towerTop + 30) / 2, p[2]);
      leg.rotation.y = yaw;
      parts.push(leg);
    }
    // Cross beams (portals) between the legs.
    for (const y of [towerTop - 2, towerTop - 24, towerTop - 46, 6]) {
      const beam = MeshBuilder.CreateBox("beam", { width: hw * 2, depth: 3.2, height: 3.5 }, scene);
      beam.position.set(f.c[0], f.c[1] + y, f.c[2]);
      beam.rotation.y = yaw;
      parts.push(beam);
    }
  }
  // Main cables: anchored at the deck ends, over the tower tops, sagging between.
  const cableY = (k) => {
    const [t1, t2] = towersAt;
    const top = F[t1 % n].c[1] + towerTop;
    if (k <= t1) return F[b0 % n].c[1] + 1 + ((top - F[b0 % n].c[1] - 1) * (k - b0)) / (t1 - b0);
    if (k >= t2) return F[b1 % n].c[1] + 1 + ((top - F[b1 % n].c[1] - 1) * (b1 - k)) / (b1 - t2);
    const u = (k - t1) / (t2 - t1);
    return top - 4 * (towerTop - 6) * u * (1 - u);
  };
  for (const side of [-1, 1]) {
    const path = [];
    for (let k = b0; k <= b1; k += 2) {
      const p = at(F[k % n], side * hw);
      path.push(new Vector3(p[0], cableY(k), p[2]));
    }
    parts.push(MeshBuilder.CreateTube("cable", { path, radius: 0.55, tessellation: 8 }, scene));
    // Suspenders every 12 m.
    for (let k = b0 + 6; k < b1 - 3; k += 6) {
      const p = at(F[k % n], side * hw);
      const top = cableY(k);
      const h = top - F[k % n].c[1];
      if (h < 2) continue;
      const s = MeshBuilder.CreateBox("hanger", { width: 0.18, depth: 0.18, height: h }, scene);
      s.position.set(p[0], F[k % n].c[1] + h / 2, p[2]);
      parts.push(s);
    }
  }
  keep(Mesh.MergeMeshes(parts, true, true), red, true);
}
