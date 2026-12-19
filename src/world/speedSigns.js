import { Color3, DynamicTexture, Texture } from "@babylonjs/core";
import { GeometryBuilder } from "../geom.js";
import { inTown } from "./road.js";
import { dragStripAt } from "./dragstrips.js";
import { halfWidthAt } from "./motorway.js";
import { ROAD_SAMPLE_STEP } from "./layout.js";
import { plainMaterial, rgb } from "./materials.js";

// Speed limit signs beside the roads (the limits: trafficLights.js
// speedLimitAt). Each way along every road: one where the limit changes
// (coming into a town, leaving it), then repeated every so often, and out in
// the country a little after every junction too, so you see one soon after
// turning onto a road. Round with a red ring in Britain, France and Egypt; a
// white "SPEED LIMIT" board in the USA. The numbers follow the km/h or mph
// setting (setUnits).

const REPEAT = { 70: 180, 140: 800 }; // metres between signs, in town and out
const AFTER_JUNCTION = 40; // out in the country, one this far after a junction
const FACE_Y = 2.5; // the middle of the sign, above the road
const CELL = 256; // one sign's square in the texture
// The texture: one square per [style, limit].
const CELLS = [
  ["round", 70],
  ["round", 140],
  ["usa", 70],
  ["usa", 140],
];

// The limit (km/h) by the road at (x, z), as the speed limit rules have it
// (road works have their own signs, roadworks.js).
function zone(x, z) {
  if (dragStripAt(x, z)) return null;
  return inTown(x, z, 20) ? 70 : 140;
}

const shown = (kmh, units) => (units === "mph" ? Math.round((kmh * 0.621371) / 5) * 5 : kmh);

// Where every sign goes: { x, y (road level), ground, fx, fz (the way it
// faces: back towards the traffic it's for), limit, usa }.
// (`others`: the road signs already standing, to keep away from.)
export function planSpeedSigns(world, others = []) {
  const net = world.network;
  const signs = [];
  for (const road of net.roads) {
    if (road.style || !road.count) continue; // not drag strips' link roads, not roundabouts
    const isl = world.islandById(road.island);
    if (!isl) continue;
    const def = isl.def;
    const usa = def.id === "usa";
    const keepLeft = def.drive === "left";
    const n = road.count;
    const zones = road.points.map(([x, z]) => zone(x, z));
    const near = road.points.map(([x, z]) => net.isNearMeeting(x, z, road.back ? 42 : 30)); // (a corner is easily cut)
    for (const dir of [1, -1]) {
      // (A loop starts where it starts; an open road at the end it's driven from.)
      const order = [];
      for (let k = 0; k < n; k++) order.push(dir > 0 ? k : n - 1 - k);
      let since = Infinity; // metres since the last sign this way
      let want = null; // a sign is wanted from here on, for this limit
      let prevZone = road.closed ? zones[order[n - 1]] : null;
      let wasNear = false;
      for (const k of order) {
        const z0 = zones[k];
        since += ROAD_SAMPLE_STEP;
        if (z0 !== prevZone) want = z0;
        prevZone = z0;
        if (z0 === null || road.gone?.[k]) {
          want = null;
          continue;
        }
        if (near[k]) {
          wasNear = true;
          continue;
        }
        if (wasNear && z0 === 140 && since > AFTER_JUNCTION * 2) since = Math.max(since, REPEAT[140] - AFTER_JUNCTION);
        wasNear = false;
        if (want === null && since < REPEAT[z0]) continue;
        if (road.bridge[k]) continue;
        const s = signAt(world, road, k, dir, keepLeft);
        if (!s || others.some((o) => Math.abs(o.x - s.x) < 22 && Math.abs(o.z - s.z) < 22)) continue;
        signs.push({ ...s, limit: z0, usa });
        since = 0;
        want = null;
      }
    }
  }
  // (Never two on top of each other: where two roads' signs would meet,
  // keep the first.)
  const kept = [];
  for (const s of signs) if (!kept.some((o) => Math.abs(o.x - s.x) < 3 && Math.abs(o.z - s.z) < 3)) kept.push(s);
  return kept;
}

// A sign beside sample k, for traffic going `dir`, on the side they keep to.
function signAt(world, road, k, dir, keepLeft) {
  const [px, pz] = road.points[k];
  const [tx, tz] = road.tangents[k];
  const dx = tx * dir;
  const dz = tz * dir;
  const side = keepLeft ? -1 : 1;
  const hw = halfWidthAt(road, k);
  const off = hw + (inTown(px, pz, 0) ? 0.9 : 1.6);
  // right of travel = (dz, -dx)
  const x = px + dz * side * off;
  const z = pz - dx * side * off;
  // Not in the sea, on another road, or where something else is kept clear
  // (a fuel station's forecourt, a car park's way in).
  if (!world.isClear(x, z) || world.getRoadDistance(x, z) < off - 0.5) return null;
  const ground = world.getHeight(x, z);
  if (ground < 1) return null;
  return { x, z, y: road.heights[k], ground, fx: -dx, fz: -dz };
}

function drawSigns(texture, units) {
  const c = texture.getContext();
  c.clearRect(0, 0, CELL * CELLS.length, CELL);
  c.textAlign = "center";
  c.textBaseline = "middle";
  CELLS.forEach(([style, kmh], i) => {
    const x0 = i * CELL;
    const num = String(shown(kmh, units));
    if (style === "round") {
      const cx = x0 + CELL / 2;
      const cy = CELL / 2;
      c.fillStyle = "#c8161d";
      c.beginPath();
      c.arc(cx, cy, CELL / 2 - 2, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = "#ffffff";
      c.beginPath();
      c.arc(cx, cy, CELL / 2 - 30, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = "#111111";
      c.font = `bold ${num.length > 2 ? 84 : 104}px Segoe UI, Helvetica, Arial, sans-serif`;
      c.fillText(num, cx, cy + 6);
    } else {
      // A tall white board with a black edge: SPEED / LIMIT / the number.
      const w = CELL * 0.78;
      const bx = x0 + (CELL - w) / 2;
      c.fillStyle = "#111111";
      roundRect(c, bx, 4, w, CELL - 8, 14);
      c.fill();
      c.fillStyle = "#ffffff";
      roundRect(c, bx + 8, 12, w - 16, CELL - 24, 9);
      c.fill();
      c.fillStyle = "#111111";
      c.font = "bold 40px Segoe UI, Helvetica, Arial, sans-serif";
      c.fillText("SPEED", x0 + CELL / 2, 52);
      c.fillText("LIMIT", x0 + CELL / 2, 96);
      c.font = `bold ${num.length > 2 ? 86 : 104}px Segoe UI, Helvetica, Arial, sans-serif`;
      c.fillText(num, x0 + CELL / 2, 172);
    }
  });
  texture.update();
}

function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

export class SpeedSigns {
  constructor(scene, world, colliders, signs, units) {
    this.units = units;
    this.texture = new DynamicTexture("speedSigns", { width: CELL * CELLS.length, height: CELL }, scene, true, Texture.TRILINEAR_SAMPLINGMODE);
    this.texture.hasAlpha = true;
    drawSigns(this.texture, units);
    const face = plainMaterial(scene, "speedSignFaces", rgb(1, 1, 1), { roughness: 0.55 });
    face.albedoTexture = this.texture;
    face.useAlphaFromAlbedoTexture = true;
    face.transparencyMode = 1; // alpha test: the round signs' corners are clear
    face.emissiveTexture = this.texture;
    face.emissiveColor = new Color3(0.18, 0.18, 0.18); // (a little reflective, at night)
    const metal = plainMaterial(scene, "speedSignMetal", rgb(0.5, 0.52, 0.53), { metallic: 0.5, roughness: 0.45 });
    const faces = new GeometryBuilder();
    const backs = new GeometryBuilder();
    for (const s of signs) {
      const cell = CELLS.findIndex(([style, kmh]) => style === (s.usa ? "usa" : "round") && kmh === s.limit);
      const u0 = cell / CELLS.length;
      const u1 = (cell + 1) / CELLS.length;
      // Across the sign: to the right, seen from in front.
      const ax = -s.fz;
      const az = s.fx;
      const top = s.y + FACE_Y;
      const half = s.usa ? 0.68 : 0.6; // half the square the picture is drawn in
      const P = (a, y, f) => [s.x + ax * a + s.fx * f, y, s.z + az * a + s.fz * f];
      // The face (and the bare back of it).
      faces.addQuad(P(-half, top - half, 0.02), P(half, top - half, 0.02), P(half, top + half, 0.02), P(-half, top + half, 0.02), [s.fx, 0, s.fz], [u0, 0], [u1, 0], [u1, 1], [u0, 1]);
      const bw = s.usa ? half * 0.78 : half * 0.97;
      backs.addQuad(P(bw, top - half * 0.97, 0), P(-bw, top - half * 0.97, 0), P(-bw, top + half * 0.97, 0), P(bw, top + half * 0.97, 0), [-s.fx, 0, -s.fz], [0, 0], [1, 0], [1, 1], [0, 1]);
      // The post, behind it.
      const y0 = Math.min(s.ground, s.y) - 0.3;
      const y1 = top + half * 0.6;
      const r = 0.045;
      for (const [a0, f0, a1, f1, nx, nz] of [
        [-r, -r, r, -r, s.fx, s.fz],
        [r, -r - 2 * r, -r, -r - 2 * r, -s.fx, -s.fz],
        [-r, -r - 2 * r, -r, -r, -ax, -az],
        [r, -r, r, -r - 2 * r, ax, az],
      ]) {
        backs.addQuad(P(a0, y0, f0), P(a1, y0, f1), P(a1, y1, f1), P(a0, y1, f0), [nx, 0, nz], [0, 0], [1, 0], [1, 1], [0, 1]);
      }
      colliders.addCircle(s.x - s.fx * 2 * r, s.z - s.fz * 2 * r, 0.1);
    }
    this.meshes = [];
    for (const [b, mat, name] of [
      [faces, face, "speedSignFaces"],
      [backs, metal, "speedSignPosts"],
    ]) {
      if (!b.vertexCount) continue;
      const m = b.toMesh(name, scene);
      m.material = mat;
      m.isPickable = false;
      m.receiveShadows = true;
      m.freezeWorldMatrix();
      this.meshes.push(m);
    }
    this.count = signs.length;
  }

  // Redraws the numbers when the km/h or mph setting changes.
  setUnits(units) {
    if (units === this.units) return;
    this.units = units;
    drawSigns(this.texture, units);
  }
}
