import { DynamicTexture, PBRMaterial, RawTexture, Texture, VertexBuffer } from "@babylonjs/core";
import { GeometryBuilder } from "../geom.js";
import { mulberry32 } from "../noise.js";
import { LANES, ROAD_HALF_WIDTH } from "./layout.js";
import { plainMaterial, rgb, surfaceMaterial } from "./materials.js";

// Thin country lanes: one car wide, with grass growing down the middle, high
// hedges (Britain, France), stone walls, mud walls (Egypt) or wooden fences
// (USA) close on both sides, and places to pull in and pass. Each leaves a
// road and comes out on another, with its name on a board at either end.
//
// Like the forest tracks (forestTracks.js), a lane isn't a road: it's a strip
// laid on the ground that the traffic and the self-driver keep off. Where
// each goes is frozen in layout.js (LANES), found by searchForests.

const HW = 2.1; // half its width
const EDGE = 1.15; // from its edge to the middle of the hedge or wall
const STEP = 1.5; // metres between its samples (forestTracks.js)
const PASS = 2.3; // how much wider a passing place is
const PASS_EVERY = 105; // metres between them
const MOUTH = 12; // the hedges start this far in from the road
const SIDES = { britain: ["hedge", "stone"], france: ["hedge", "hedge"], egypt: ["mud", "mud"], usa: ["fence", "fence"] };
const UNDER = { britain: "SINGLE TRACK ROAD", france: "ROUTE ÉTROITE", egypt: "طريق ضيق", usa: "ONE LANE ROAD" };

const ramp = (a, b, v) => Math.max(0, Math.min(1, (v - a) / (b - a)));

// Its passing places: `p.pass` [left, right] on each of its samples, metres
// wider there. (`p.more`: the wider of them, for trackDistance.)
export function planLane(def, line) {
  const length = line.length * STEP;
  const count = Math.max(1, Math.round((length - 90) / PASS_EVERY));
  const places = [];
  for (let k = 0; k < count; k++) places.push({ at: 45 + ((length - 90) * (k + 0.5)) / count, side: k % 2 });
  line.forEach((p, i) => {
    p.pass = [0, 0];
    for (const q of places) {
      const d = Math.abs(i * STEP - q.at);
      p.pass[q.side] = Math.max(p.pass[q.side], PASS * (1 - ramp(6, 13, d)));
    }
    p.more = Math.max(...p.pass);
  });
  return { ...def, lane: true, line, length, places };
}

// The hedges beside the lanes join the fields' own (fields.js), and their
// gates; the walls and fences are kept for buildLanes (`lane.runs`).
export function planLaneSides(world, lanes, farm) {
  const rand = mulberry32(616);
  lanes.forEach((lane, li) => {
    const island = world.islandById(lane.island);
    lane.runs = [];
    for (const [s, side] of [[0, -1], [1, 1]]) {
      // (One lane in two has hedges on both sides.)
      const kind = SIDES[lane.island][li % 2 ? s : 0];
      const gap = kind === "hedge" ? 3 : 2.4;
      let run = [];
      const end = () => {
        if (run.length > 1) (kind === "hedge" ? farm.hedges : lane.runs).push(kind === "hedge" ? run : { kind, run });
        run = [];
      };
      let gate = 50 + rand() * 50;
      for (let d = MOUTH; d < lane.length - MOUTH; d += gap) {
        const p = lane.line[Math.min(lane.line.length - 1, Math.round(d / STEP))];
        const off = side * (HW + EDGE + p.pass[s]);
        const [x, z] = [p.x + p.tz * off, p.z - p.tx * off];
        // (Not out on another road, where the lane runs close by one.)
        if (world.getRoadDistance(x, z) < ROAD_HALF_WIDTH + 3 || world.deckHeight(x, z) !== null) {
          end();
          continue;
        }
        const at = { x, z, tx: p.tx, tz: p.tz, y: world.surface.terrain(island, x, z), tall: kind === "hedge" ? 1.3 : 1 };
        if (d > gate && d < lane.length - 30 && !p.more) {
          // A way into the field, with a gate in it.
          gate = d + 90 + rand() * 60;
          end();
          if (kind === "hedge") {
            farm.gates.push({ ...at, swing: 0.4 + rand() * 0.6, side: -side });
            d += 4 - gap + 2;
          } else d += 3;
          continue;
        }
        run.push(at);
      }
      end();
    }
  });
}

// Its surface: worn tarmac, patched, mud at its edges and a strip of grass
// down the middle (sand in the desert). u across, v along (6 m).
function lanePicture(scene, name, desert) {
  const [w, h] = [128, 256];
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext("2d", { willReadFrequently: true });
  const rand = mulberry32(desert ? 77 : 76);
  c.fillStyle = desert ? "rgb(150, 134, 110)" : "rgb(92, 92, 90)";
  c.fillRect(0, 0, w, h);
  const spots = (n, make) => {
    for (let i = 0; i < n; i++) {
      const [x, y, r, colour, flat = 1] = make();
      c.fillStyle = colour;
      for (const dy of [-h, 0, h]) {
        c.beginPath();
        c.ellipse(x, y + dy, r, r * flat, 0, 0, 7);
        c.fill();
      }
    }
  };
  const grey = (a, b, k) => {
    const v = a + rand() * (b - a);
    return desert ? `rgba(${v + 40}, ${v + 24}, ${v}, ${k})` : `rgba(${v}, ${v}, ${v - 3}, ${k})`;
  };
  spots(900, () => [rand() * w, rand() * h, 0.6 + rand() * 1.5, grey(60, 140, 0.45)]);
  // Patches where it has been mended, and cracks.
  for (const [x, y, pw, ph] of [[18, 40, 34, 26], [80, 150, 30, 44]]) {
    c.fillStyle = desert ? "rgba(120, 106, 86, 0.8)" : "rgba(58, 58, 58, 0.75)";
    c.fillRect(x, y, pw, ph);
  }
  c.strokeStyle = desert ? "rgba(96, 80, 60, 0.6)" : "rgba(40, 40, 40, 0.6)";
  for (let k = 0; k < 7; k++) {
    let [x, y] = [14 + rand() * (w - 28), rand() * (h - 60)];
    c.beginPath();
    c.moveTo(x, y);
    for (let q = 0; q < 7; q++) c.lineTo((x += (rand() - 0.5) * 14), (y += rand() * 9));
    c.stroke();
  }
  const soil = desert ? [196, 168, 120] : [104, 84, 58];
  const green = () => (desert ? `rgba(${soil[0] + rand() * 20}, ${soil[1] + rand() * 18}, ${soil[2] + rand() * 16}, 0.7)` : `rgba(${66 + rand() * 34}, ${100 + rand() * 40}, ${34 + rand() * 20}, 0.8)`);
  // Mud, then grass, at both sides; grass down the middle.
  spots(260, () => [(rand() < 0.5 ? 0 : w) + (rand() + rand() - 1) * 20, rand() * h, 2 + rand() * 4, `rgba(${soil.map((v) => Math.round(v * (0.8 + rand() * 0.3))).join(",")}, 0.6)`, 0.7]);
  spots(320, () => [(rand() < 0.5 ? 0 : w) + (rand() + rand() - 1) * 14, rand() * h, 1.5 + rand() * 3, green(), 0.6]);
  spots(desert ? 150 : 330, () => [w / 2 + (rand() + rand() - 1) * 13, rand() * h, 1 + rand() * 2.6, green(), 0.6]);
  const img = c.getImageData(0, 0, w, h);
  const px = img.data;
  const edge = (y) => 5 + 2.5 * Math.sin((y / h) * 12.566) + 2 * Math.sin((y / h) * 31.416 + 1);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const d = Math.min(x - edge(y), w - 1 - edge((y + 90) % h) - x);
      px[(y * w + x) * 4 + 3] = Math.max(0, Math.min(255, 140 + d * 24 + (rand() - 0.5) * 60));
    }
  }
  canvas.width = canvas.height = 1;
  const t = RawTexture.CreateRGBATexture(new Uint8Array(px.buffer), w, h, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
  t.name = name;
  t.hasAlpha = true;
  t.wrapU = Texture.CLAMP_ADDRESSMODE;
  t.wrapV = Texture.WRAP_ADDRESSMODE;
  t.anisotropicFilteringLevel = 8;
  if (t._texture) t._texture._bufferView = null;
  return t;
}

// The boards: one for each lane, and one for every passing place.
const [BOARD_W, BOARD_H] = [384, 112];
function boardPicture(scene, lanes) {
  const rows = lanes.length + 1;
  const t = new DynamicTexture("laneBoards", { width: BOARD_W, height: BOARD_H * rows }, scene, true);
  const c = t.getContext();
  c.textAlign = "center";
  c.textBaseline = "middle";
  const fit = (text, y, size, weight = 800) => {
    let s = size;
    do c.font = `${weight} ${s}px -apple-system, "Segoe UI", Helvetica, Arial, sans-serif`;
    while (c.measureText(text).width > BOARD_W - 44 && --s > 14);
    c.fillText(text, BOARD_W / 2, y);
  };
  const board = (k, back, ink) => {
    c.fillStyle = back;
    c.fillRect(0, k * BOARD_H, BOARD_W, BOARD_H);
    c.strokeStyle = c.fillStyle = ink;
    c.lineWidth = 5;
    c.strokeRect(7, k * BOARD_H + 7, BOARD_W - 14, BOARD_H - 14);
  };
  lanes.forEach((l, k) => {
    const [back, ink] = { britain: ["#f7f7f2", "#15181b"], france: ["#fbf8ee", "#14386f"], egypt: ["#1d5fa8", "#ffffff"], usa: ["#f5c518", "#15181b"] }[l.island];
    board(k, back, ink);
    fit(l.name, k * BOARD_H + 43, 46);
    fit(UNDER[l.island], k * BOARD_H + 83, 25, 600);
  });
  board(lanes.length, "#f7f7f2", "#15181b");
  fit("PASSING PLACE", (lanes.length + 0.5) * BOARD_H + 2, 44);
  t.update();
  return t;
}

export function buildLanes(scene, world, colliders, lanes) {
  const meshes = [];
  const casters = [];
  const keep = (g, name, mat, cast) => {
    if (!g.vertexCount) return;
    const m = g.toMesh(name, scene);
    m.material = mat;
    m.receiveShadows = true;
    m.isPickable = false;
    m.freezeWorldMatrix();
    meshes.push(m);
    if (cast) casters.push(m);
  };
  const surface = (name, desert) => {
    const m = new PBRMaterial(name, scene);
    m.albedoTexture = lanePicture(scene, `${name}Tex`, desert);
    m.useAlphaFromAlbedoTexture = true;
    m.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    m.metallic = 0;
    m.roughness = 0.95;
    m.zOffset = -2;
    return m;
  };
  const tarmac = surface("laneTarmac", false);
  const sandy = surface("laneSandy", true);
  const stone = surfaceMaterial(scene, "laneStone", "sandstone");
  const wood = plainMaterial(scene, "laneWood", rgb(0.36, 0.27, 0.18), { roughness: 0.9 });
  const board = plainMaterial(scene, "laneBoard", rgb(1, 1, 1), { roughness: 0.6 });
  board.albedoTexture = boardPicture(scene, lanes);
  const boards = new GeometryBuilder();
  const frames = new GeometryBuilder();
  const rows = lanes.length + 1;

  // A box on the ground at o: along u, up, and across n.
  const box = (g, u, n, o, [u0, u1], [y0, y1], [n0, n1], bottom = false) => {
    const at = (a, y, b) => [o[0] + u[0] * a + n[0] * b, o[1] + y, o[2] + u[1] * a + n[1] * b];
    const side = (p, q, r, s, d) => g.addQuad(p, q, r, s, d, [0, 0], [1, 0], [1, 1], [0, 1]);
    side(at(u0, y0, n1), at(u1, y0, n1), at(u1, y1, n1), at(u0, y1, n1), [n[0], 0, n[1]]);
    side(at(u0, y0, n0), at(u1, y0, n0), at(u1, y1, n0), at(u0, y1, n0), [-n[0], 0, -n[1]]);
    side(at(u1, y0, n0), at(u1, y0, n1), at(u1, y1, n1), at(u1, y1, n0), [u[0], 0, u[1]]);
    side(at(u0, y0, n0), at(u0, y0, n1), at(u0, y1, n1), at(u0, y1, n0), [-u[0], 0, -u[1]]);
    side(at(u0, y1, n0), at(u1, y1, n0), at(u1, y1, n1), at(u0, y1, n1), [0, 1, 0]);
    if (bottom) side(at(u0, y0, n0), at(u1, y0, n0), at(u1, y0, n1), at(u0, y0, n1), [0, -1, 0]);
  };
  // A board on two posts (or one), facing n; row k of the picture.
  const sign = (x, z, n, k, wide, low) => {
    const u = [n[1], -n[0]]; // (to the right of somebody looking at it)
    const high = (wide * BOARD_H) / BOARD_W;
    const y = world.getHeight(x, z);
    const o = [x, y, z];
    for (const s of wide > 1.2 ? [-0.8, 0.8] : [0]) {
      box(frames, u, n, o, [s * (wide / 2) - 0.045, s * (wide / 2) + 0.045], [-0.3, low + high * 0.95], [-0.1, -0.02]);
      colliders.addCircle(x + (u[0] * s * wide) / 2, z + (u[1] * s * wide) / 2, 0.08);
    }
    box(frames, u, n, o, [-wide / 2, wide / 2], [low, low + high], [-0.02, 0.01], true);
    const at = (a, h) => [x + u[0] * a + n[0] * 0.02, y + h, z + u[1] * a + n[1] * 0.02];
    const [v0, v1] = [1 - (k + 1) / rows, 1 - k / rows];
    boards.addQuad(at(-wide / 2, low), at(wide / 2, low), at(wide / 2, low + high), at(-wide / 2, low + high), [n[0], 0, n[1]], [1, v0], [0, v0], [0, v1], [1, v1]);
  };

  lanes.forEach((lane, k) => {
    // The strip, wider at its passing places.
    const g = new GeometryBuilder();
    const across = [-1, -0.5, 0, 0.5, 1];
    const spots = lane.line.map((p) =>
      across.map((a) => {
        const w = a * (HW + (Math.abs(a) === 1 ? p.pass[a < 0 ? 0 : 1] : p.pass[a < 0 ? 0 : 1] * 0.3));
        const [x, z] = [p.x + p.tz * w, p.z - p.tx * w];
        return { x, z, y: world.surfaceHeight(x, z), up: 0 };
      })
    );
    // (Lifted wherever the ground would come through between its corners.)
    const rise = (...list) => {
      const n = list.length;
      const mean = (f) => list.reduce((t, q) => t + q[f], 0) / n;
      const over = world.surfaceHeight(mean("x"), mean("z")) - mean("y");
      if (over > 0) for (const q of list) q.up = Math.max(q.up, over);
    };
    spots.forEach((row, i) => {
      const next = spots[i + 1];
      row.forEach((q, j) => {
        if (next) rise(q, next[j]);
        if (j < 4) rise(q, row[j + 1]);
        if (next && j < 4) rise(q, next[j], row[j + 1], next[j + 1]);
      });
    });
    lane.line.forEach((p, i) => {
      across.forEach((a, j) => {
        const { x, z, y, up } = spots[i][j];
        g.addVertex([x, y + up + 0.035, z], world.getNormal(x, z, 3), [(a + 1) / 2, (i * STEP) / 6]);
      });
      if (!i) return;
      const b = i * 5;
      for (let q = 0; q < 4; q++) {
        g.addTriangle(b - 5 + q, b - 4 + q, b + 1 + q, [0, 1, 0]);
        g.addTriangle(b - 5 + q, b + 1 + q, b + q, [0, 1, 0]);
      }
    });
    keep(g, `lane_${k}`, lane.island === "egypt" ? sandy : tarmac, false);

    // Its walls, with rough stones along the top; or its fences.
    const rand = mulberry32(900 + k);
    const walls = new GeometryBuilder();
    const tints = [];
    const colour = (c) => {
      while (tints.length < walls.vertexCount * 4) tints.push(...c, 1);
    };
    for (const { kind, run } of lane.runs) {
      if (kind === "fence") {
        run.forEach((r, i) => {
          box(frames, [r.tx, r.tz], [r.tz, -r.tx], [r.x, r.y, r.z], [-0.07, 0.07], [-0.3, 1.25], [-0.07, 0.07]);
          const q = run[i + 1];
          if (!q) return;
          const l = Math.hypot(q.x - r.x, q.z - r.z) || 1;
          const n = [(q.z - r.z) / l, 0, -(q.x - r.x) / l];
          for (const h of [0.4, 0.75, 1.1]) {
            const at = (e, y, o) => [e.x + n[0] * o, e.y + y, e.z + n[2] * o];
            for (const o of [-0.03, 0.03]) frames.addQuad(at(r, h - 0.07, o), at(q, h - 0.07, o), at(q, h + 0.07, o), at(r, h + 0.07, o), [n[0] * Math.sign(o), 0, n[2] * Math.sign(o)], [0, 0], [1, 0], [1, 1], [0, 1]);
            frames.addQuad(at(r, h + 0.07, -0.03), at(q, h + 0.07, -0.03), at(q, h + 0.07, 0.03), at(r, h + 0.07, 0.03), [0, 1, 0], [0, 0], [1, 0], [1, 1], [0, 1]);
          }
        });
      } else {
        const mud = kind === "mud";
        const [tall, base, top] = mud ? [1.55, 0.3, 0.24] : [1.12, 0.32, 0.2];
        let along = 0;
        let last = null;
        run.forEach((r, i) => {
          const h = tall * (0.95 + rand() * 0.1);
          const at = (o, y) => [r.x + r.tz * o, r.y + y, r.z - r.tx * o];
          const now = { r, p: [at(base, -0.3), at(top, h), at(-top, h), at(-base, -0.3)], n: [r.tz, -r.tx] };
          const shut = (q, s) => walls.addQuad(q.p[0], q.p[3], q.p[2], q.p[1], [q.r.tx * s, 0, q.r.tz * s], [0, 0], [0.4, 0], [0.4, 0.7], [0, 0.7]);
          if (last) {
            const d = Math.hypot(r.x - last.r.x, r.z - last.r.z);
            const [u0, u1] = [along / 1.8, (along + d) / 1.8];
            along += d;
            walls.addQuad(last.p[0], now.p[0], now.p[1], last.p[1], [now.n[0], 0.1, now.n[1]], [u0, 0], [u1, 0], [u1, 0.75], [u0, 0.75]);
            walls.addQuad(last.p[3], now.p[3], now.p[2], last.p[2], [-now.n[0], 0.1, -now.n[1]], [u0, 0], [u1, 0], [u1, 0.75], [u0, 0.75]);
            walls.addQuad(last.p[1], now.p[1], now.p[2], last.p[2], [0, 1, 0], [u0, 0.75], [u1, 0.75], [u1, 1], [u0, 1]);
            if (!mud) {
              // Stones stood on edge along the top.
              colour([0.56, 0.68, 0.95]);
              for (let s = 0.2; s < d; s += 0.44) {
                const e = s / d;
                const hi = last.h + (h - last.h) * e;
                const o = [last.r.x + (r.x - last.r.x) * e, last.r.y + (r.y - last.r.y) * e, last.r.z + (r.z - last.r.z) * e];
                box(walls, [r.tx, r.tz], [r.tz, -r.tx], o, [-0.1 - rand() * 0.08, 0.1 + rand() * 0.08], [hi - 0.05, hi + 0.14 + rand() * 0.12], [-0.17, 0.17]);
              }
              colour([0.48, 0.58, 0.82]);
            }
          }
          if (i === 0) shut(now, -1);
          if (i === run.length - 1) shut(now, 1);
          colour(mud ? [0.86, 0.68, 0.46] : [0.56, 0.68, 0.95]);
          last = { ...now, h };
        });
      }
      for (let i = 0; i + 1 < run.length; i += 2) {
        const [a, b] = [run[i], run[Math.min(run.length - 1, i + 2)]];
        colliders.addSegment(a.x, a.z, b.x, b.z);
      }
    }
    if (walls.vertexCount) {
      walls.extra = { name: VertexBuffer.ColorKind, stride: 4, data: tints };
      keep(walls, `laneWall_${k}`, stone, true);
    }

    // Its name at both ends, facing the road; a board at each passing place.
    for (const i of [Math.round(6 / STEP), lane.line.length - 1 - Math.round(6 / STEP)]) {
      const p = lane.line[i];
      const out = i < lane.line.length / 2 ? -1 : 1;
      const n = [p.tx * out, p.tz * out];
      const off = HW + 1.5;
      sign(p.x + n[1] * off, p.z - n[0] * off, n, k, 2, 0.95);
    }
    for (const q of lane.places) {
      const p = lane.line[Math.round(q.at / STEP)];
      const off = (q.side ? 1 : -1) * (HW + PASS + 0.35);
      for (const s of [1, -1]) sign(p.x + p.tz * off + p.tx * s * 0.05, p.z - p.tx * off + p.tz * s * 0.05, [p.tx * s, p.tz * s], lanes.length, 0.95, 1.5);
    }
  });
  keep(frames, "laneWood", wood, true);
  keep(boards, "laneBoards", board, false);
  return { meshes, casters };
}
