import { GeometryBuilder } from "../geom.js";
import { inTown } from "./road.js";
import { ROAD_SAMPLE_STEP as STEP } from "./layout.js";
import { halfWidthAt } from "./motorway.js";
import { plainMaterial, rgb } from "./materials.js";
import { DIRECTIONS, EXITS } from "./signPlan.js";
import { ISLAND_R } from "./roundabouts.js";
import { signPictures } from "./signPictures.js";
import { buildMoreSign, moreWords, planMoreSigns } from "./moreSigns.js";

// Road signs (the speed limits are in speedSigns.js, the road works' in
// cones.js, the motorways' gantries in road.js):
//   - direction boards before the junctions out of town, with an arrow for
//     each way and the places down it (signPlan.js), sights on brown;
//   - the numbers of Britain's A roads, on those and on small boards along them;
//   - boards where you leave a motorway, and where you join one;
//   - warnings: a red triangle, or a yellow diamond in the USA, before sharp
//     bends, roundabouts, steep hills, and where animals cross or rocks fall;
//   - and more in moreSigns.js: welcomes, distances, places coming up, Give way...
//   - black and white arrows round the outside of the sharp bends, and on
//     the roundabouts' islands.
// A country's signs are two meshes: the boards with their posts, and the
// words and pictures on them.

const BOARD = { britain: "green", france: "blue", egypt: "navy", usa: "usGreen" };
const LINE = 0.56; // a line of words, metres
const PAD = 0.2;
const ARROW = 0.78;
const FOOT = 1.15; // the boards' bottom edge, above the road
const FACE = 0.03; // the pictures' layer, out from the board
const YELLOW = "#ffd21e"; // road numbers
const WARN_Y = 2.35; // the middle of a warning, above the road
const SHARP = 0.0125; // a bend this tight (1 / its radius) has a warning...
const ARROWED = 0.0165; // ...and this tight, arrows round it

// What a way off a motorway is called on its boards.
const exitWord = (isl, number) => (isl === "britain" ? `Junction ${number}` : `EXIT ${number}`);

// --- Where they go ----------------------------------------------------

// A place beside sample k of a road for the traffic going `dir`, `off` metres
// from its middle on their side, if the ground there is within `drop` metres
// of the road's level and no road is nearer than `room`: { x, z, y (the
// road's level), ground, fx, fz (the way the sign faces), ox, oz (away from
// the road) }.
function beside(world, road, k, dir, off, drop = 2.2, room = off - 0.7) {
  const i = road.closed ? ((k % road.count) + road.count) % road.count : k;
  if (i < 2 || i > road.count - 3 || road.bridge[i] || road.gone?.[i]) return null;
  const [px, pz] = road.points[i];
  const [tx, tz] = road.tangents[i];
  const drive = world.islandAt(px, pz)?.def.drive ?? road.drive ?? "right";
  const s = (drive === "left" ? -1 : 1) * dir;
  const x = px + tz * s * off;
  const z = pz - tx * s * off;
  const ground = world.getHeight(x, z);
  if (ground < 1 || !world.isClear(x, z) || world.getRoadDistance(x, z) < room) return null;
  // (Not down a bank, nor buried in one.)
  if (Math.abs(ground - road.heights[i]) > drop) return null;
  return { x, z, y: Math.max(road.heights[i], ground), ground, fx: -tx * dir, fz: -tz * dir, ox: tz * s, oz: -tx * s };
}

// How sharply a road bends at sample i: 1 / radius, + to the right going up
// the samples, over the 24 m round it.
function bendAt(road, i) {
  const at = (k) => road.tangents[road.closed ? ((k % road.count) + road.count) % road.count : Math.max(0, Math.min(road.count - 1, k))];
  const [ax, az] = at(i - 6);
  const [bx, bz] = at(i + 6);
  return Math.asin(Math.max(-1, Math.min(1, bx * az - bz * ax))) / (12 * STEP);
}

// Every sign. Called before the speed limits and the trees are placed, so
// they keep clear of these.
// (`places`: what to point out along the roads, [{ name, kind, x, z }].)
export function planRoadSigns(world, places = []) {
  const net = world.network;
  const byId = new Map(net.roads.map((r) => [r.id, r]));
  const signs = [];
  const taken = [];
  const free = (p, d) => p && !taken.some((t) => Math.hypot(t.x - p.x, t.z - p.z) < d);
  const put = (sign, p, r = 0) => {
    signs.push({ ...sign, ...p, usa: sign.isl === "usa" });
    taken.push({ x: p.x, z: p.z });
    // (Nothing grows in front of it: the trees keep out of these.)
    if (r) (world.clearAreas ??= []).push({ x: p.x + p.fx * r * 0.7, z: p.z + p.fz * r * 0.7, r });
  };
  const islandOf = (road, i) => world.islandAt(...road.points[Math.max(0, Math.min(road.count - 1, i))])?.def.id;

  for (const [id, k, dir, ring, ...lines] of DIRECTIONS) {
    const road = byId.get(id);
    if (!road || k >= road.count) continue;
    const p = beside(world, road, k, dir, halfWidthAt(road, k) + 3.4);
    if (free(p, 14)) put({ kind: "directions", isl: islandOf(road, k), lines, ring }, p, 10);
  }

  for (const m of net.merges ?? []) {
    const isl = islandOf(m.road, 0);
    if (m.on) {
      // Joining: a blue sign as you turn onto the slip road.
      const p = beside(world, m.road, 14, 1, halfWidthAt(m.road, 14) + 1.6);
      const to = m.motorway.signs?.[m.dir > 0 ? 1 : 0] ?? null;
      if (free(p, 6)) put({ kind: "motorway", isl, to }, p, 7);
      continue;
    }
    // Leaving: well before it, and where the two part.
    const names = EXITS.find(([id]) => id === m.road.id)?.slice(1);
    if (!names) continue;
    for (const back of [130, 140, 120, 150, 110, 160, 180, 200, 220, 240, 260]) {
      const k = m.at - (m.dir * back) / STEP;
      if (m.motorway.gantries?.some((g) => g.dir === m.dir && Math.abs(g.i - k) < 16)) continue; // (not behind a gantry's leg)
      const p = beside(world, m.motorway, k, m.dir, halfWidthAt(m.motorway, k) + 3.2, 9, 14);
      if (!free(p, 14)) continue;
      put({ kind: "exit", isl, lines: names, exit: exitWord(isl, m.number) }, p, 12);
      break;
    }
  }

  for (const rb of net.roundabouts ?? []) {
    const left = rb.drive === "left";
    for (const a of rb.arms) {
      const dir = -a.out;
      // On the island, facing the cars coming in: the way round.
      const [tx, tz] = a.road.tangents[a.base];
      const c = ISLAND_R - 2.2;
      const x = rb.x - tx * dir * c;
      const z = rb.z - tz * dir * c;
      signs.push({ kind: "arrows", n: 3, right: !left, isl: rb.island, usa: rb.island === "usa", x, z, y: rb.level(x, z) + 0.1, ground: rb.level(x, z) + 0.1, fx: -tx * dir, fz: -tz * dir });
      for (const back of [170, 180, 160, 190, 200]) {
        const k = Math.round(a.base - (dir * back) / STEP);
        const p = a.road.closed || (k > 2 && k < a.road.count - 3) ? beside(world, a.road, k, dir, halfWidthAt(a.road, k) + 1.9) : null;
        if (!free(p, 30) || inTown(p.x, p.z, 5) || net.isNearMeeting(p.x, p.z, 40)) continue;
        put({ kind: "warning", what: "ring", mirror: !left, isl: rb.island }, p, 6);
        break;
      }
    }
  }

  for (const road of net.roads) {
    if (road.style || road.lanes || road.track || road.motorway) continue;
    const n = road.count;
    const country = road.points.map(([x, z], i) => !road.gone?.[i] && !road.bridge[i] && !inTown(x, z, 20));
    const bend = road.points.map((_, i) => (country[i] ? bendAt(road, i) : 0));
    // Sharp bends.
    for (let i = 4; i < n - 4; i++) {
      if (Math.abs(bend[i]) < SHARP || net.isNearMeeting(...road.points[i], 45)) continue;
      const s = Math.sign(bend[i]);
      let j = i;
      let most = 0;
      for (; j < n - 4 && bend[j] * s > SHARP * 0.7; j++) most = Math.max(most, Math.abs(bend[j]));
      const isl = islandOf(road, i);
      for (const dir of [1, -1]) {
        const from = dir > 0 ? i : j;
        for (const back of [64, 72, 56, 80]) {
          const k = from - (dir * back) / STEP;
          const p = k > 3 && k < n - 4 ? beside(world, road, k, dir, halfWidthAt(road, k) + 1.9) : null;
          if (!free(p, 40) || inTown(p.x, p.z, 5) || net.isNearMeeting(p.x, p.z, 36)) continue;
          put({ kind: "warning", what: "bend", mirror: s * dir < 0, isl }, p, 6);
          break;
        }
      }
      if (most > ARROWED && j - i > 8) {
        // Arrows round the outside, for each way along.
        const m = Math.max(2, Math.round(((j - i) * STEP) / 17));
        for (let q = 0; q <= m; q++) {
          const k = Math.round(i + ((j - i) * q) / m);
          const [px, pz] = road.points[k];
          const [tx, tz] = road.tangents[k];
          const off = halfWidthAt(road, k) + 1.7;
          const x = px - tz * s * off;
          const z = pz + tx * s * off;
          const ground = world.getHeight(x, z);
          if (ground < 1 || Math.abs(ground - road.heights[k]) > 2.2 || !world.isClear(x, z) || world.getRoadDistance(x, z) < off - 0.7 || net.isNearMeeting(x, z, 30)) continue;
          // (Turned a little towards the cars coming round.)
          for (const dir of [1, -1]) {
            const fx = -tx * dir + tz * s * 0.45;
            const fz = -tz * dir - tx * s * 0.45;
            const l = Math.hypot(fx, fz);
            signs.push({ kind: "arrows", n: 1, right: s * dir > 0, isl, usa: isl === "usa", x: x - (tx * dir * 0.12), z: z - (tz * dir * 0.12), y: Math.max(ground, road.heights[k]), ground, fx: fx / l, fz: fz / l, bare: dir < 0 });
          }
          taken.push({ x, z });
        }
      }
      i = j + 10;
    }
    // Steep hills, falling rocks and animals, not too often.
    for (const dir of [1, -1]) {
      let since = 200 + (dir > 0 ? 0 : 160);
      for (let q = 20; q < n - 20; q++) {
        const i = dir > 0 ? q : n - 1 - q;
        since += STEP;
        if (since < 480 || !country[i] || Math.abs(bend[i]) > 0.006) continue;
        const isl = islandOf(road, i);
        if (!isl) continue;
        const ahead = i + dir * 30;
        const slope = ahead > 0 && ahead < n ? ((road.heights[ahead] - road.heights[i]) / 60) : 0;
        const [px, pz] = road.points[i];
        const [tx, tz] = road.tangents[i];
        const bank = Math.max(...[1, -1].map((s) => world.getHeight(px + tz * s * 32, pz - tx * s * 32))) - road.heights[i];
        const what = bank > 11 ? "rocks" : Math.abs(slope) > 0.055 ? "hill" : since > 900 ? (isl === "egypt" ? "camel" : "deer") : null;
        if (!what) continue;
        const p = beside(world, road, i, dir, halfWidthAt(road, i) + 1.9);
        if (!free(p, 45) || net.isNearMeeting(p.x, p.z, 60)) continue;
        // (The car on the hill's picture climbs, or comes down it.)
        put({ kind: "warning", what, mirror: what === "hill" && slope < 0, isl }, p, 6);
        since = 0;
      }
    }
  }
  // Which A road you're on: past each junction, and every so often after.
  for (const road of net.roads) {
    if (!road.ref) continue;
    for (const dir of [1, -1]) {
      let since = 330;
      for (let q = 30; q < road.count - 30; q++) {
        const i = dir > 0 ? q : road.count - 1 - q;
        since += STEP;
        const [x, z] = road.points[i];
        if (since < 420 || islandOf(road, i) !== "britain" || inTown(x, z, 10) || net.isNearMeeting(x, z, 50)) continue;
        const p = beside(world, road, i, dir, halfWidthAt(road, i) + 1.9);
        if (!free(p, 40)) continue;
        put({ kind: "number", ref: road.ref, isl: "britain" }, p, 5);
        since = 0;
      }
    }
  }
  planMoreSigns(world, places, { put, free, beside, islandOf });
  return signs;
}

// --- Building them ----------------------------------------------------

export class RoadSigns {
  constructor(scene, world, colliders, signs) {
    const words = new Map();
    const want = (text, colour = "#ffffff") => words.set(`${text} ${colour}`, [text, colour]);
    for (const s of signs) {
      const own = moreWords(s);
      if (own) {
        for (const w of own) want(...w);
        continue;
      }
      for (const line of s.lines ?? []) want(s.kind === "exit" ? line[0] : line[1]);
      if (s.to) want(s.to);
      if (s.exit) want(s.exit);
      for (const ref of [s.ref, ...(s.lines ?? []).map((l) => l[3])]) if (ref) want(ref, YELLOW);
    }
    this.pictures = signPictures(scene, [...words.values()]);
    const { texture } = this.pictures;
    const face = plainMaterial(scene, "roadSignBoards", rgb(0.8, 0.8, 0.8), { metallic: 0, roughness: 0.42 });
    face.albedoTexture = texture;
    face.emissiveTexture = texture;
    const marks = plainMaterial(scene, "roadSignMarks", rgb(0.85, 0.85, 0.85), { metallic: 0, roughness: 0.42 });
    marks.albedoTexture = texture;
    marks.useAlphaFromAlbedoTexture = true;
    marks.transparencyMode = 2;
    marks.useRadianceOverAlpha = marks.useSpecularOverAlpha = false; // (nothing shows but the words)
    marks.zOffset = -4;
    marks.zOffsetUnits = -16;
    marks.emissiveTexture = texture;
    this.materials = [face, marks];
    this.update(0);
    this.meshes = [];
    for (const isl of new Set(signs.map((s) => s.isl))) {
      this.boards = new GeometryBuilder();
      this.marks = new GeometryBuilder();
      for (const s of signs) if (s.isl === isl) this._build(s, world, colliders);
      for (const [b, mat, name] of [
        [this.boards, face, "roadSignBoards"],
        [this.marks, marks, "roadSignMarks"],
      ]) {
        if (!b.vertexCount) continue;
        const m = b.toMesh(`${name}_${isl}`, scene);
        m.material = mat;
        m.isPickable = false;
        m.receiveShadows = mat === face;
        m.freezeWorldMatrix();
        this.meshes.push(m);
      }
    }
    this.boards = this.marks = null;
    this.signs = signs;
    this.count = signs.length;
  }

  // They shine back a little at night.
  update(night) {
    const k = 0.04 + night * 0.2;
    for (const m of this.materials) m.emissiveColor.set(k, k, k);
  }

  _build(s, world, colliders) {
    // (a: across, to the right as you look at it; y: above the road; d: out
    // from its face.)
    const ax = -s.fz;
    const az = s.fx;
    const P = (a, y, d) => [s.x + ax * a + s.fx * d, s.y + y, s.z + az * a + s.fz * d];
    const N = [s.fx, 0, s.fz];
    const back = [-s.fx, 0, -s.fz];
    const { boards, marks, pictures } = this;

    // A flat shape of one colour; a solid one has a back and an edge. Faces
    // and all that's on them are in the mesh of pictures, drawn in order in one
    // layer, so the layers never flicker through each other from far off.
    const shape = (points, colour, solid = false) => {
      const uv = pictures.colour(colour);
      const flat = (to, d) => {
        const front = points.map(([a, y]) => to.addVertex(P(a, y, d), N, uv));
        for (let i = 2; i < front.length; i++) to.addTriangle(front[0], front[i - 1], front[i], N);
      };
      flat(marks, FACE);
      if (!solid) return;
      // (Set well back: it only hides what's behind the sign.)
      const d = FACE;
      flat(boards, -0.06);
      const grey = pictures.colour("metal");
      const rear = points.map(([a, y]) => boards.addVertex(P(a, y, d - 0.08), back, grey));
      for (let i = 2; i < rear.length; i++) boards.addTriangle(rear[0], rear[i - 1], rear[i], back);
      points.forEach(([a0, y0], i) => {
        const [a1, y1] = points[(i + 1) % points.length];
        const l = Math.hypot(a1 - a0, y1 - y0) || 1;
        const na = (y1 - y0) / l;
        const ny = -(a1 - a0) / l;
        boards.addQuad(P(a0, y0, d), P(a1, y1, d), P(a1, y1, d - 0.08), P(a0, y0, d - 0.08), [ax * na, ny, az * na], grey, grey, grey, grey);
      });
    };
    const panel = (a0, a1, y0, y1, r, colour, solid) => shape(rounded([[a0, y0], [a1, y0], [a1, y1], [a0, y1]], r), colour, solid);
    // A picture, w by h, turned `turn` eighths to the right.
    const picture = (box, a, y, w, h, { turn = 0, mirror = false } = {}) => {
      const t = (turn * Math.PI) / 4;
      const c = Math.cos(t);
      const sn = Math.sin(t);
      const at = (x, v) => P(a + x * c + v * sn, y - x * sn + v * c, FACE);
      const [l, r] = mirror ? [box.u1, box.u0] : [box.u0, box.u1];
      marks.addQuad(at(-w / 2, -h / 2), at(w / 2, -h / 2), at(w / 2, h / 2), at(-w / 2, h / 2), N, [l, box.v0], [r, box.v0], [r, box.v1], [l, box.v1]);
    };
    const post = (a, top, r = 0.05, colour = "metal") => {
      const uv = pictures.colour(colour);
      const x = s.x + ax * a - s.fx * 0.11;
      const z = s.z + az * a - s.fz * 0.11;
      const y0 = Math.min(world.getHeight(x, z), s.ground, s.y) - 0.4;
      const ring = Array.from({ length: 6 }, (_, k) => [Math.cos((k * Math.PI) / 3), Math.sin((k * Math.PI) / 3)]);
      const low = ring.map(([c, q]) => boards.addVertex([x + c * r, y0, z + q * r], [c, 0, q], uv));
      const high = ring.map(([c, q]) => boards.addVertex([x + c * r, s.y + top, z + q * r], [c, 0, q], uv));
      ring.forEach(([c, q], k) => {
        const m = (k + 1) % 6;
        const out = [c + ring[m][0], 0, q + ring[m][1]];
        boards.addTriangle(low[k], low[m], high[m], out);
        boards.addTriangle(low[k], high[m], high[k], out);
      });
      const cap = boards.addVertex([x, s.y + top + r * 0.5, z], [0, 1, 0], uv);
      high.forEach((h, k) => boards.addTriangle(cap, h, high[(k + 1) % 6], [0, 1, 0]));
      colliders.addCircle(x, z, r * 2, y0, s.y + top);
    };
    const white = (text) => pictures.word(text, "#ffffff");

    if (s.kind === "warning") {
      const box = pictures.picture(s.what);
      const opt = { mirror: !!s.mirror };
      if (s.usa) {
        const q = 0.92;
        const diamond = (r) => rounded([[0, WARN_Y - r], [r, WARN_Y], [0, WARN_Y + r], [-r, WARN_Y]], 0.12);
        shape(diamond(q), "black", true);
        shape(diamond(q - 0.05), "yellow");
        picture(box, 0, WARN_Y, 0.84, 0.84, opt);
        post(0, WARN_Y + 0.5);
      } else {
        const tri = (r) => rounded([0, 1, 2].map((k) => [Math.sin((k * 2 * Math.PI) / 3) * -r, WARN_Y + Math.cos((k * 2 * Math.PI) / 3) * r]), 0.1);
        shape(tri(0.98), "red", true);
        shape(tri(0.68), "white");
        picture(box, 0, WARN_Y - 0.05, 0.56, 0.56, opt);
        post(0, WARN_Y + 0.3);
      }
      return;
    }

    if (s.kind !== "arrows" && buildMoreSign({ ...s, out: Math.sign(ax * (s.ox ?? 0) + az * (s.oz ?? 0)) }, { panel, shape, picture, post, rounded, pictures, LINE })) return;

    if (s.kind === "arrows") {
      // (Britain, France: white on black; Egypt and the USA: black on white or yellow.)
      const [ground, mark] = s.usa ? ["yellow", "chevronBlack"] : s.isl === "egypt" ? ["white", "chevronBlack"] : ["black", "chevronWhite"];
      const h = s.n > 1 ? 0.8 : 0.78;
      const w = s.n > 1 ? s.n * 0.8 : 0.66;
      const y0 = s.n > 1 ? 0.55 : 0.95;
      panel(-w / 2, w / 2, y0, y0 + h, 0.05, ground === "black" ? "white" : "black", true);
      panel(-w / 2 + 0.04, w / 2 - 0.04, y0 + 0.04, y0 + h - 0.04, 0.04, ground);
      for (let k = 0; k < s.n; k++) picture(pictures.picture(mark), (k - (s.n - 1) / 2) * 0.76, y0 + h / 2, s.n > 1 ? 0.6 : 0.52, 0.62, { mirror: !s.right });
      if (s.n > 1) [-w * 0.36, w * 0.36].forEach((a) => post(a, y0 + h * 0.8));
      else if (!s.bare) post(0, y0 + h * 0.8);
      return;
    }

    if (s.kind === "number") {
      const box = pictures.word(s.ref, YELLOW);
      const w = box.aspect * LINE + 0.34;
      panel(-w / 2, w / 2, 1.5, 2.3, 0.1, "white", true);
      panel(-w / 2 + 0.05, w / 2 - 0.05, 1.55, 2.25, 0.07, "green");
      picture(box, 0, 1.9, box.aspect * LINE, LINE);
      post(0, 2.1);
      return;
    }

    // The boards with words. Their lines, in blocks: one for each way.
    const rows = [];
    if (s.kind === "directions") {
      for (const turn of [0, -1, -2, -3, 1, 2, 3]) {
        const lines = s.lines.filter((l) => l[0] === turn).map(([, name, kind, ref]) => ({ name, kind, ref }));
        if (lines.length) rows.push({ turn, lines });
      }
    } else if (s.kind === "exit") rows.push({ turn: 0, exit: true, lines: s.lines.map(([name, kind]) => ({ name, kind })) });
    else rows.push({ turn: 0, sign: "motorway", lines: s.to ? [{ name: s.to }] : [] });
    const colour = s.kind === "directions" ? BOARD[s.isl] : s.usa ? "usGreen" : "blue";

    const number = (l) => (l.ref ? pictures.word(l.ref, YELLOW) : null);
    const size = (l) => white(l.name).aspect * LINE + (l.kind === "a" ? LINE : 0) + (l.ref ? number(l).aspect * LINE + 0.12 : 0);
    const wide = Math.max(1.1, ...rows.flatMap((r) => r.lines.map(size)));
    const side = s.kind === "motorway" ? 1.15 : ARROW;
    const w = wide + side + PAD * 3;
    const heights = rows.map((r) => Math.max(r.lines.length * LINE + (r.exit ? LINE : 0), side) + PAD * 1.3);
    const h = heights.reduce((a, b) => a + b, 0) + PAD * 0.4;
    // (Out from the road by its own width, so it never hangs over it.)
    const out = Math.sign(ax * s.ox + az * s.oz) * Math.max(0, w / 2 - (s.kind === "motorway" ? 1 : 2.4));
    const a0 = out - w / 2;
    const a1 = out + w / 2;
    panel(a0, a1, FOOT, FOOT + h, 0.16, "white", true);
    panel(a0 + 0.06, a1 - 0.06, FOOT + 0.06, FOOT + h - 0.06, 0.12, colour);
    let y = FOOT + h - PAD * 0.2;
    rows.forEach((r, i) => {
      const mid = y - heights[i] / 2;
      if (i) panel(a0 + 0.16, a1 - 0.16, y - 0.02, y + 0.02, 0.01, "white");
      // Its arrow: on the side it points to.
      const onRight = r.turn > 0 || r.exit;
      const ac = onRight ? a1 - PAD - side / 2 : a0 + PAD + side / 2;
      const exitTurn = world.islandById(s.isl)?.def.drive === "left" ? -1 : 1;
      if (r.sign) picture(pictures.picture("motorway"), ac, mid, side, side);
      else picture(pictures.picture("arrow"), ac, mid, ARROW, ARROW, { turn: r.exit ? exitTurn : r.turn });
      const from = onRight ? a0 + PAD : a0 + PAD * 2 + side;
      const lines = r.exit ? [{ name: s.exit }, ...r.lines] : r.lines;
      lines.forEach((l, k) => {
        const ly = mid + (lines.length / 2 - k - 0.5) * LINE;
        const box = white(l.name);
        const lw = box.aspect * LINE;
        if (l.kind === "s") panel(from - 0.05, from + lw + 0.05, ly - LINE * 0.44, ly + LINE * 0.44, 0.07, "brown");
        picture(box, from + lw / 2, ly, lw, LINE);
        if (l.ref) {
          const nw = number(l).aspect * LINE;
          picture(number(l), from + size(l) - nw / 2, ly, nw, LINE);
        }
        if (l.kind === "a") picture(pictures.picture("plane"), from + lw + LINE * 0.5, ly, LINE * 0.8, LINE * 0.8, { turn: r.turn || 0 });
      });
      y -= heights[i];
    });
    for (const a of w > 2.4 ? [out - w * 0.32, out + w * 0.32] : [out]) post(a, FOOT + h - 0.2, 0.075);
  }
}

// A shape's corners rounded off: each becomes a little curve of 4 points.
function rounded(points, r) {
  const out = [];
  const n = points.length;
  points.forEach((p, i) => {
    const toward = (q) => {
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const m = Math.min(r, l / 2) / l;
      return [p[0] + (q[0] - p[0]) * m, p[1] + (q[1] - p[1]) * m];
    };
    const a = toward(points[(i + n - 1) % n]);
    const b = toward(points[(i + 1) % n]);
    for (const t of [0, 0.33, 0.67, 1]) {
      const u = 1 - t;
      out.push([u * u * a[0] + 2 * u * t * p[0] + t * t * b[0], u * u * a[1] + 2 * u * t * p[1] + t * t * b[1]]);
    }
  });
  return out;
}
