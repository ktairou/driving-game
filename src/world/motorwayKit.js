import { DynamicTexture, Texture } from "@babylonjs/core";
import { GeometryBuilder } from "../geom.js";
import { Painted } from "./farmLife.js";
import { ISLANDS, MOTORWAY, ROADWORKS, ROAD_HALF_WIDTH, ROAD_SAMPLE_STEP as STEP } from "./layout.js";
import { plainMaterial, rgb } from "./materials.js";
import { MOTORWAY_HW, laneOffset, widthShare } from "./motorway.js";
import { WORKS_LIMIT } from "./roadworks.js";
import { EXITS } from "./signPlan.js";
import { slipBeside } from "./slips.js";

// What makes a motorway look like one:
//   - gantries over each carriageway, with a lit speed sign over every lane
//     (lower ones, in amber, in the rain, fog and snow; a red cross over a
//     lane closed by road works) and big boards saying what's ahead: the next
//     junction, where the road goes and how far;
//   - bars counting down to each way off, emergency phones, marker posts,
//     cat's eyes, arrow marks for keeping apart, lamps down the middle;
//   - services: a fuel station, a place to eat and a car park, on platforms
//     out over the sea beside the two long bridges.
// planMotorwayKit comes before the roads are built (they leave gaps in the
// walls for the services); buildMotorwayKit after the fuel stations.

const DECK = 0.04; // the road's surface, above its line
const OUT = MOTORWAY_HW; // half the full width
const BEAM = 6.1; // the gantries' beam, above the road
const CHUNK = 400; // samples in one stretch of meshes

// Services: the motorway, the sample it's beside, and the side (+1: its right).
// On the two sea bridges, where they run straight and level, clear of the
// road works: one for each way along.
const SERVICES = [
  { motorway: "motorwayWest", i: 1022, side: 1 },
  { motorway: "motorwayWest", i: 610, side: -1 },
  { motorway: "motorwayEast", i: 690, side: 1 },
  { motorway: "motorwayEast", i: 1642, side: -1 },
];
const WAY = 46; // half the yard's length; the ways in and out run on from it...
const REACH = 92; // ...to here
const NEAR_W = 35; // the yard's near side, out from the motorway's middle
const FAR_W = 82;
const SHOP_W = 24.2; // (the fuel station stands this much further out than beside a road)

const COLOURS = { steel: [0.3, 0.32, 0.34], dark: [0.05, 0.055, 0.06], orange: [0.75, 0.22, 0.02], white: [0.75, 0.75, 0.72], red: [0.6, 0.03, 0.02], concrete: [0.42, 0.42, 0.4] };

const leftOf = (M) => M.drive === "left";
// The side (+1: the right going up the samples) the traffic going `dir` is on.
const sideOf = (M, dir) => (leftOf(M) ? -1 : 1) * dir;

// --- Planning ------------------------------------------------------------------

export function planMotorwayKit(world) {
  const net = world.network;
  const motorways = net.roads.filter((r) => r.motorway);
  const services = [];
  for (const def of SERVICES) {
    const M = motorways.find((r) => r.id === def.motorway);
    if (!M) continue;
    const { i, side } = def;
    const [ox, oz] = M.points[i];
    const [tx, tz] = M.tangents[i];
    const dir = side * (leftOf(M) ? -1 : 1);
    const at = (u, w) => [ox + tx * u + side * tz * w, oz + tz * u - side * tx * w];
    const s = { road: M, index: i, side, dir, ox, oz, tx, tz, nx: side * tz, nz: -side * tx, y: M.heights[i], at, island: world.islandById(M.island).def, name: `Services · ${M.name}` };
    [s.x, s.z] = at(0, 55);
    // Bays: two rows in the half you come to first.
    s.bays = [];
    for (let k = 0; k < 14; k++) {
      for (const [w, turn] of [[46.2, 0], [58.2, Math.PI]]) {
        const [x, z] = at(-dir * (5 + k * 2.75), w);
        s.bays.push({ x, z, yaw: Math.atan2(s.nx, s.nz) + turn, pick: ((k * 5 + (turn ? 3 : 0) + i) % 14) / 14 });
      }
    }
    // Its fuel station, in the other half (stations.js has the rest).
    const [fx, fz] = at(dir * 24, SHOP_W);
    s.fuel = { road: M, index: i, island: s.island, side, ox: fx, oz: fz, tx, tz, nx: s.nx, nz: s.nz, y: s.y, name: s.name, services: s };
    services.push(s);
    (M.openings ??= []).push({ side, from: i - REACH / STEP, to: i - WAY / STEP + 2 }, { side, from: i + WAY / STEP - 2, to: i + REACH / STEP });
    (world.clearAreas ??= []).push({ x: s.x, z: s.z, r: 100 });
  }
  // Where the gantries stand.
  for (const M of motorways) {
    M.gantries = [];
    const n = M.count;
    for (const dir of [1, -1]) {
      const side = sideOf(M, dir);
      const blocked = (i) => {
        if (i < 12 || i > n - 13 || widthShare(M, i) < 1) return true;
        if (M.openings?.some((o) => o.side === side && i > o.from - 8 && i < o.to + 8)) return true;
        for (let k = -8; k <= 8; k += 4) if (M.flyover?.has(i + k) || slipBeside(net, M, i + k, side, -14)) return true;
        return M.gantries.some((g) => Math.abs(g.i - i) < (g.dir === dir ? 55 : 4));
      };
      const put = (want, more) => {
        for (let k = 0; k < 70; k++) for (const s of [1, -1]) if (!blocked(Math.round(want) + s * k)) return void M.gantries.push({ i: Math.round(want) + s * k, dir, side, ...more });
      };
      // Before each way off, and the services.
      const exits = [
        ...net.merges.filter((m) => m.motorway === M && m.dir === dir && !m.on).map((m) => ({ at: m.at, number: m.number, names: EXITS.find(([id]) => id === m.road.id)?.slice(1) ?? [] })),
        ...services.filter((s) => s.road === M && s.side === side).map((s) => ({ at: s.index - dir * (REACH / STEP), services: true, names: [] })),
      ];
      M.exits = [...(M.exits ?? []), ...exits.map((e) => ({ ...e, dir, side }))];
      for (const e of exits) {
        put(e.at - dir * 130, { exit: e });
        if (e.services) put(e.at - dir * 420, { exit: e });
      }
      // Where it goes: a little after you join.
      put(dir > 0 ? 150 : n - 151, { start: true });
      // And just the lit signs, so that there's one every 500 metres or so.
      for (let i = 120; i < n - 110; i += 20) if (!M.gantries.some((g) => g.dir === dir && Math.abs(g.i - i) < 230)) put(i, {});
    }
  }
  return services;
}

// Whether the wall and the verge along one side leave a gap at sample i.
export const openAt = (road, i, side) => !!road.openings?.some((o) => o.side === side && i >= o.from && i < o.to);

// --- The pictures ----------------------------------------------------------------

const FONT = "Segoe UI, Helvetica, Arial, sans-serif";
const PANEL = { w: 512, h: 146 };
const ART = 512;
const CELL = 128;
// (In the small picture: what the lit signs show, redrawn as the weather and
// the units change, then the things that never do.)
const LIT = { open: [0, 0], works: [1, 0], cross: [2, 0], white: [0, 1], red: [1, 1], amber: [2, 1], green: [3, 1] };
const FACES = { one: [0, 2], two: [1, 2], three: [2, 2], sos: [3, 2], food: [0, 3], pump: [1, 3], parking: [2, 3], apart: [3, 3] };

function drawStill(c) {
  const at = ([x, y]) => [x * CELL, y * CELL];
  for (const [k, colour] of [["white", "#f4f7ff"], ["red", "#ff2a1c"], ["amber", "#ffb52e"], ["green", "#38ff6a"]]) {
    c.fillStyle = colour;
    c.fillRect(...at(LIT[k]), CELL, CELL);
  }
  for (const [k, bars] of [["one", 1], ["two", 2], ["three", 3]]) {
    const [x, y] = at(FACES[k]);
    c.fillStyle = "#1c55b0";
    c.fillRect(x, y, CELL, CELL);
    c.fillStyle = "#ffffff";
    for (let b = 0; b < bars; b++) {
      const top = y + CELL * ((b + 0.5) / bars) - 8;
      c.beginPath();
      c.moveTo(x + 10, top + 26);
      c.lineTo(x + CELL - 10, top - 18);
      c.lineTo(x + CELL - 10, top + 2);
      c.lineTo(x + 10, top + 46);
      c.fill();
    }
  }
  c.textAlign = "center";
  c.textBaseline = "middle";
  const tile = (k, colour, draw) => {
    const [x, y] = at(FACES[k]);
    c.fillStyle = colour;
    c.fillRect(x, y, CELL, CELL);
    c.fillStyle = c.strokeStyle = "#ffffff";
    c.save();
    c.translate(x + CELL / 2, y + CELL / 2);
    draw();
    c.restore();
  };
  tile("sos", "#e0560c", () => {
    c.font = `900 50px ${FONT}`;
    c.fillText("SOS", 0, 32);
    c.lineWidth = 11;
    c.lineCap = "round";
    c.beginPath();
    c.arc(0, 6, 34, Math.PI * 1.2, Math.PI * 1.8);
    c.stroke();
    for (const s of [-1, 1]) c.fillRect(s * 30 - 10, -22, 20, 14);
  });
  tile("food", "#1c55b0", () => {
    // A cup.
    c.fillRect(-32, -18, 48, 46);
    c.lineWidth = 8;
    c.beginPath();
    c.arc(18, 2, 14, -Math.PI / 2, Math.PI / 2);
    c.stroke();
    c.fillRect(-38, 34, 62, 7);
    c.lineWidth = 5;
    for (const q of [-20, -4]) {
      c.beginPath();
      c.moveTo(q, -26);
      c.quadraticCurveTo(q + 10, -34, q, -44);
      c.stroke();
    }
  });
  tile("pump", "#1c55b0", () => {
    c.fillRect(-30, -42, 40, 84);
    c.fillStyle = "#1c55b0";
    c.fillRect(-22, -32, 24, 18);
    c.lineWidth = 7;
    c.beginPath();
    c.moveTo(10, 24);
    c.lineTo(26, 24);
    c.lineTo(26, -20);
    c.lineTo(12, -34);
    c.stroke();
  });
  tile("parking", "#1c55b0", () => {
    c.font = `900 110px ${FONT}`;
    c.fillText("P", 0, 6);
  });
  tile("apart", "#1c55b0", () => {
    c.font = `800 25px ${FONT}`;
    c.fillText("Keep apart", 0, -34);
    c.fillText("2 arrows", 0, 36);
    c.lineWidth = 7;
    for (const q of [2, -14]) {
      c.beginPath();
      c.moveTo(-24, q + 10);
      c.lineTo(0, q - 6);
      c.lineTo(24, q + 10);
      c.stroke();
    }
  });
}

// What the lit signs show: in dots, as the real ones are.
function drawLit(c, units, advice) {
  const shown = (kmh) => String(units === "mph" ? Math.round((kmh * 0.621371) / 5) * 5 : kmh);
  c.textAlign = "center";
  c.textBaseline = "middle";
  const board = ([cx, cy], draw) => {
    const [x, y] = [cx * CELL, cy * CELL];
    c.fillStyle = "#050607";
    c.fillRect(x, y, CELL, CELL);
    draw(x + CELL / 2, y + CELL / 2);
    c.fillStyle = "rgba(5,6,7,0.55)";
    for (let q = 4; q < CELL; q += 5) {
      c.fillRect(x + q, y, 1.2, CELL);
      c.fillRect(x, y + q, CELL, 1.2);
    }
  };
  const number = (text, x, y) => {
    c.fillStyle = "#ffffff";
    c.font = `800 ${text.length > 2 ? 50 : 64}px ${FONT}`;
    c.fillText(text, x, y + 4);
  };
  const ring = (kmh) => (x, y) => {
    c.strokeStyle = "#ff2a1c";
    c.lineWidth = 10;
    c.beginPath();
    c.arc(x, y, 52, 0, Math.PI * 2);
    c.stroke();
    number(shown(kmh), x, y);
  };
  // (In bad weather: a lower one to take care by, with no ring.)
  board(LIT.open, advice ? (x, y) => {
    number(shown(advice), x, y);
    c.fillStyle = "#ffb52e";
    for (const [a, b] of [[-48, -48], [48, -48], [-48, 48], [48, 48]]) {
      c.beginPath();
      c.arc(x + a, y + b, 9, 0, Math.PI * 2);
      c.fill();
    }
  } : ring(140));
  board(LIT.works, ring(WORKS_LIMIT));
  board(LIT.cross, (x, y) => {
    c.strokeStyle = "#ff2a1c";
    c.lineWidth = 15;
    c.lineCap = "round";
    for (const s of [-1, 1]) {
      c.beginPath();
      c.moveTo(x - 34, y - 34 * s);
      c.lineTo(x + 34, y + 34 * s);
      c.stroke();
    }
  });
}

// The speed to take care by in this weather (km/h), if it's bad.
const ADVICE = { rain: 100, storm: 80, fog: 80, snow: 60 };

// --- Building it ------------------------------------------------------------------

export function buildMotorwayKit(scene, world, colliders, services, parkMats, units) {
  const net = world.network;
  const motorways = net.roads.filter((r) => r.motorway);
  const usa = (M) => M.island === "usa" && !!M.signs;

  // The big boards: each drawn once, in one picture.
  const boards = [];
  const board = (draw) => {
    boards.push(draw);
    const k = boards.length - 1;
    const [x, y] = [(k % 2) * PANEL.w, Math.floor(k / 2) * PANEL.h];
    return [x, y, PANEL.w, PANEL.h];
  };
  const paint = plainMaterial(scene, "motorwayKit", rgb(1, 1, 1), { roughness: 0.6 });
  const mark = plainMaterial(scene, "motorwayMarks", rgb(0.78, 0.78, 0.74), { roughness: 0.55 });
  mark.zOffset = -2;
  const art = new DynamicTexture("motorwayLit", { width: ART, height: ART }, scene, true, Texture.TRILINEAR_SAMPLINGMODE);
  art.anisotropicFilteringLevel = 4;
  drawStill(art.getContext());
  const lit = plainMaterial(scene, "motorwayLit", rgb(0, 0, 0), { roughness: 0.6 });
  lit.emissiveTexture = art;
  lit.emissiveColor = rgb(1, 1, 1);
  const face = plainMaterial(scene, "motorwayFaces", rgb(0.85, 0.85, 0.85), { roughness: 0.5 });
  face.albedoTexture = art;
  face.emissiveTexture = art;
  face.emissiveColor = rgb(0.16, 0.16, 0.16);
  const glass = plainMaterial(scene, "servicesGlass", rgb(0.07, 0.1, 0.12), { metallic: 0.2, roughness: 0.12 });
  glass.metadata = { windows: true }; // (lit at night: nightlights.js)
  glass.emissiveColor = rgb(0, 0, 0);
  const big = plainMaterial(scene, "motorwayBoards", rgb(0.6, 0.6, 0.6), { roughness: 0.5 });

  const sets = [];
  const lampSpots = [];
  const nearCasters = [];
  const inArt = ([x, y]) => [x * CELL + 1, y * CELL + 1, CELL - 2, CELL - 2, ART, ART];

  for (const M of motorways) {
    const n = M.count;
    const full = (i) => widthShare(M, i) >= 1;
    const chunks = new Map();
    const at = (i) => {
      const k = Math.floor(i / CHUNK);
      if (!chunks.has(k)) chunks.set(k, { paint: new Painted(), mark: new GeometryBuilder(), lit: new GeometryBuilder(), face: new GeometryBuilder(), big: new GeometryBuilder(), glass: new GeometryBuilder(), yard: new GeometryBuilder(), line: new GeometryBuilder() });
      return chunks.get(k);
    };
    const frame = (i) => {
      const a = Math.max(0, Math.min(n - 1, Math.floor(i)));
      const b = Math.min(n - 1, a + 1);
      const t = i - a;
      const [tx, tz] = M.tangents[a];
      const c = [M.points[a][0] + (M.points[b][0] - M.points[a][0]) * t, M.heights[a] + (M.heights[b] - M.heights[a]) * t + DECK, M.points[a][1] + (M.points[b][1] - M.points[a][1]) * t];
      // (off: + to the right going up the samples; ahead: on along them.)
      return { tx, tz, p: (off, y, ahead = 0) => [c[0] + tz * off + tx * ahead, c[1] + y, c[2] - tx * off + tz * ahead] };
    };
    // A box in a frame, in one of the colours.
    const box = (g, f, o0, o1, y0, y1, a0, a1, colour) => {
      const q = [[o0, y0, a0], [o1, y0, a0], [o1, y0, a1], [o0, y0, a1], [o0, y1, a0], [o1, y1, a0], [o1, y1, a1], [o0, y1, a1]].map((v) => f.p(...v));
      const R = [f.tz, 0, -f.tx];
      const T = [f.tx, 0, f.tz];
      for (const [ids, N] of [[[0, 1, 5, 4], T.map((v) => -v)], [[3, 2, 6, 7], T], [[0, 3, 7, 4], R.map((v) => -v)], [[1, 2, 6, 5], R], [[4, 5, 6, 7], [0, 1, 0]], [[0, 1, 2, 3], [0, -1, 0]]]) {
        const v = ids.map((k) => g.vertex(q[k], N, colour));
        g.addTriangle(v[0], v[1], v[2], N);
        g.addTriangle(v[0], v[2], v[3], N);
      }
    };
    // A picture standing across the road, seen by the traffic going `dir`.
    const picture = (g, f, dir, off, y, ahead, w, h, [x, y0, pw, ph, W, H]) => {
      const N = [-f.tx * dir, 0, -f.tz * dir];
      const l = off - (dir * w) / 2;
      const r = off + (dir * w) / 2;
      const uv = (a, b) => [(x + a * pw) / W, 1 - (y0 + b * ph) / H];
      g.addQuad(f.p(l, y - h / 2, ahead), f.p(r, y - h / 2, ahead), f.p(r, y + h / 2, ahead), f.p(l, y + h / 2, ahead), N, uv(0, 1), uv(1, 1), uv(1, 0), uv(0, 0));
    };
    const name = (end) => {
      const other = net.junctions.find((j) => j.road === M && j.end === end)?.other;
      return M.signs?.[end ? 1 : 0] ?? ISLANDS.find((d) => d.id === other?.island)?.name ?? M.name;
    };
    const base = usa(M) ? "#0b6b46" : "#1c55b0";
    const metres = (m) => (units === "mph" ? (m < 1000 ? `${Math.round(m / 91.44) * 100} yd` : `${(m / 1609.34).toFixed(1)} miles`) : m < 1000 ? `${Math.round(m / 50) * 50} m` : `${(m / 1000).toFixed(1)} km`);
    const start = (c, [x, y]) => {
      c.fillStyle = base;
      c.fillRect(x, y, PANEL.w, PANEL.h);
      c.strokeStyle = "#ffffff";
      c.lineWidth = 5;
      c.strokeRect(x + 7, y + 7, PANEL.w - 14, PANEL.h - 14);
      c.fillStyle = "#ffffff";
      c.textBaseline = "middle";
    };
    const arrow = (c, x, y, turn) => {
      c.save();
      c.translate(x, y);
      c.rotate(turn);
      c.beginPath();
      for (const [a, b] of [[0, -42], [30, -8], [11, -8], [11, 40], [-11, 40], [-11, -8], [-30, -8]]) c.lineTo(a, b);
      c.fill();
      c.restore();
    };
    const ahead = (dir, i) => board((c, r) => {
      start(c, r);
      const to = name(dir > 0 ? n - 1 : 0);
      c.textAlign = "left";
      let size = 56;
      c.font = `800 ${size}px ${FONT}`;
      while (c.measureText(to).width > 372 && size > 30) c.font = `800 ${(size -= 2)}px ${FONT}`;
      c.fillText(to, r[0] + 28, r[1] + 54);
      c.font = `600 36px ${FONT}`;
      c.fillText(metres((dir > 0 ? n - 1 - i : i) * STEP), r[0] + 28, r[1] + 106);
      arrow(c, r[0] + 450, r[1] + 73, 0);
    });
    const exitBoard = (e, i) => board((c, r) => {
      start(c, r);
      const slant = leftOf(M) ? -Math.PI / 4 : Math.PI / 4;
      const far = metres(Math.abs(e.at - i) * STEP);
      arrow(c, r[0] + (leftOf(M) ? 52 : 460), r[1] + 80, slant);
      const x = r[0] + (leftOf(M) ? 104 : 28);
      c.textAlign = "left";
      if (e.services) {
        c.font = `800 50px ${FONT}`;
        c.fillText("Services", x, r[1] + 50);
        c.font = `600 34px ${FONT}`;
        c.fillText(`Fuel · Food · ${far}`, x, r[1] + 104);
        return;
      }
      // Its number, in a black box.
      const number = M.island === "britain" ? `J${e.number}` : `EXIT ${e.number}`;
      c.font = `800 32px ${FONT}`;
      const w = c.measureText(number).width + 22;
      c.fillStyle = "#0a0a0a";
      c.fillRect(x, r[1] + 18, w, 40);
      c.fillStyle = "#ffffff";
      c.fillText(number, x + 11, r[1] + 39);
      c.fillText(far, x + w + 16, r[1] + 39);
      e.names.slice(0, 2).forEach(([text], k) => {
        c.font = `800 32px ${FONT}`;
        c.fillText(text, x, r[1] + 78 + k * 36, 330);
      });
    });

    // Road works: the stretch with lower limits, and the lane with a cross.
    const works = ROADWORKS.filter((w) => w.motorway === M.id);
    for (const g of M.gantries) {
      const { i, dir, side } = g;
      const f = frame(i);
      const b = at(i);
      const outer = OUT + (M.bridge[i] ? 0.38 : 1.0);
      for (const o of [0, outer]) {
        const x = side * o;
        box(b.paint, f, x - 0.17, x + 0.17, -0.4, BEAM + 1.0, -0.17, 0.17, COLOURS.steel);
        if (o) colliders.addCircle(...[0, 2].map((q) => f.p(x, 0)[q]), 0.3, f.p(0, 0)[1] - 2.5, f.p(0, 0)[1] + 2.5);
      }
      // The beam: four long bars, with struts between.
      const [o0, o1] = [Math.min(0, side * outer), Math.max(0, side * outer)];
      for (const y of [BEAM, BEAM + 0.9]) for (const a of [-0.3, 0.3]) box(b.paint, f, o0, o1, y, y + 0.11, a - 0.055, a + 0.055, COLOURS.steel);
      for (let o = 0.6; o < outer; o += 1.9) {
        for (const a of [-0.3, 0.3]) box(b.paint, f, side * o - 0.035, side * o + 0.035, BEAM, BEAM + 1, a - 0.035, a + 0.035, COLOURS.steel);
        box(b.paint, f, side * o - 0.035, side * o + 0.035, BEAM + 0.9, BEAM + 0.98, -0.3, 0.3, COLOURS.steel);
      }
      // A lit sign over each lane.
      const w = works.find((q) => q.dir === dir && (i * STEP - q.signs[0] + 60) * dir > 0 && (i * STEP - q.to) * dir < 0);
      const front = -dir * 0.5;
      for (let k = 0; k < MOTORWAY.lanes; k++) {
        const o = side * laneOffset(M, i, k);
        box(b.paint, f, o - 0.85, o + 0.85, BEAM - 0.45, BEAM + 1.25, Math.min(front, front + dir * 0.35), Math.max(front, front + dir * 0.35), COLOURS.dark);
        picture(b.lit, f, dir, o, BEAM + 0.4, front - dir * 0.03, 1.5, 1.5, inArt(w ? (k === w.lane ? LIT.cross : LIT.works) : LIT.open));
      }
      // The boards, on top.
      const panel = (o, cell) => {
        box(b.paint, f, side * o - 4.35, side * o + 4.35, BEAM + 1.35, BEAM + 3.9, -0.12, 0.12, COLOURS.steel);
        for (const s of [-3, 3]) box(b.paint, f, side * o + s - 0.07, side * o + s + 0.07, BEAM + 0.9, BEAM + 1.5, -0.08, 0.08, COLOURS.steel);
        picture(b.big, f, dir, side * o, BEAM + 2.62, -dir * 0.16, 8.6, 2.45, [...cell, 1024, 1]);
      };
      if (g.exit || g.start) panel(7.7, ahead(dir, i));
      if (g.exit) panel(18.0, exitBoard(g.exit, i));
    }

    // The bars counting down to each way off.
    for (const e of M.exits ?? []) {
      for (const [back, what] of [[150, "three"], [100, "two"], [50, "one"]]) {
        const i = Math.round(e.at - e.dir * back);
        if (i < 5 || i > n - 6 || !full(i) || slipBeside(net, M, i, e.side) || openAt(M, i, e.side)) continue;
        const f = frame(i);
        const o = e.side * (OUT + (M.bridge[i] ? 0.4 : 1.1));
        const b = at(i);
        box(b.paint, f, o - 0.06, o + 0.06, M.bridge[i] ? 0.9 : -0.6, 2.5, -0.05, 0.05, COLOURS.steel);
        box(b.paint, f, o - 0.42, o + 0.42, 1.35, 2.75, -0.03 * e.dir, 0.03 * e.dir, COLOURS.steel);
        picture(b.face, f, e.dir, o, 2.05, -e.dir * 0.045, 0.8, 1.36, inArt(FACES[what]));
      }
    }

    for (const side of [1, -1]) {
      const dir = side * (leftOf(M) ? -1 : 1);
      const open = (i) => slipBeside(net, M, i, side, -10) || openAt(M, i, side) || !full(i);
      for (let i = 20; i < n - 20; i++) {
        // Marker posts every 100 metres, and a phone every 500.
        if (i % 50 === 0 && !open(i)) {
          const f = frame(i);
          const g = at(i).paint;
          const phone = i % 250 === 0;
          const o = side * (OUT + (M.bridge[i] ? 0.38 : 0.95));
          const foot = M.bridge[i] ? 0.95 : -0.5;
          if (!phone) {
            box(g, f, o - 0.06, o + 0.06, foot, foot + 1.5, -0.05, 0.05, COLOURS.white);
            box(g, f, o - 0.065, o + 0.065, foot + 1.2, foot + 1.35, -0.06, 0.06, COLOURS.red);
          } else {
            box(g, f, o - 0.09, o + 0.09, foot, 1.1, -0.09, 0.09, COLOURS.dark);
            box(g, f, o - 0.3, o + 0.3, 1.1, 2.0, -0.2, 0.2, COLOURS.orange);
            box(g, f, o - 0.36, o + 0.36, 2.0, 2.08, -0.26, 0.26, COLOURS.orange);
            picture(at(i).face, f, dir, o, 2.45, -dir * 0.045, 0.7, 0.7, inArt(FACES.sos));
            box(g, f, o - 0.37, o + 0.37, 2.08, 2.82, -0.03, 0.03, COLOURS.orange);
          }
        }
        // Cat's eyes every 18 metres: white between the lanes, red by the
        // hard shoulder, amber by the middle, green where a slip road runs.
        if (i % 9 === 0 && full(i)) {
          const f = frame(i);
          const g = at(i).lit;
          const slip = slipBeside(net, M, i, side);
          const eye = (o, colour) => picture(g, f, dir, side * o, 0.045, 0, 0.17, 0.07, inArt(LIT[colour]).map((v, q) => (q === 2 || q === 3 ? 4 : q < 2 ? v + 60 : v)));
          eye(MOTORWAY.median - 0.05, "amber");
          for (let k = 1; k < MOTORWAY.lanes; k++) eye(MOTORWAY.median + k * MOTORWAY.lane, "white");
          eye(MOTORWAY.median + MOTORWAY.lanes * MOTORWAY.lane + 0.35, slip ? "green" : "red");
        }
      }
    }

    // Lamps down the middle, on land and a little way out to sea.
    for (let i = 24; i < n - 24; i += 22) {
      if (widthShare(M, i) < 0.9 || (M.bridge[i] && !M.flyover?.has(i) && i > 260 && i < n - 260 && !M.openings?.some((o) => Math.abs((o.from + o.to) / 2 - i) < 130))) continue;
      if (M.flyover?.has(i) || M.gantries.some((g) => Math.abs(g.i - i) < 5)) continue;
      const f = frame(i);
      const g = at(i).paint;
      box(g, f, -0.11, 0.11, 0.4, 11, -0.11, 0.11, COLOURS.steel);
      box(g, f, -4.2, 4.2, 10.9, 11.04, -0.06, 0.06, COLOURS.steel);
      for (const s of [-1, 1]) {
        box(g, f, s * 4.1 - 0.75, s * 4.1 + 0.75, 10.82, 10.98, -0.2, 0.2, COLOURS.dark);
        const [x, , z] = f.p(s * 8, 0);
        lampSpots.push({ x, y: M.heights[i], z, lightHeight: 10.6 });
      }
    }

    // Arrows on the road, to keep two apart from the car in front: 300 metres
    // of them, this side of the middle of it, with a sign at the start.
    for (const dir of [1, -1]) {
      const side = sideOf(M, dir);
      const from = Math.round(n * (dir > 0 ? 0.36 : 0.64));
      let ok = true;
      for (let k = -10; k <= 160; k += 5) if (!full(from + dir * k)) ok = false;
      if (!ok) continue;
      for (let m = 0; m <= 300; m += 40) {
        const i = from + (dir * m) / STEP;
        const f = frame(i);
        const g = at(i).mark;
        for (let k = 0; k < MOTORWAY.lanes; k++) {
          const o = side * laneOffset(M, i, k);
          for (const s of [-1, 1]) {
            g.addQuad(f.p(o, 0, dir * 0.8), f.p(o + s * 0.95, 0, -dir * 0.5), f.p(o + s * 0.95, 0, -dir * 1.15), f.p(o, 0, dir * 0.15), [0, 1, 0], [0, 0], [1, 0], [1, 1], [0, 1]);
          }
        }
      }
      for (let k = 12; k < 60; k += 6) {
        const i = from - dir * k;
        if (slipBeside(net, M, i, side, -10) || openAt(M, i, side) || M.gantries.some((g) => Math.abs(g.i - i) < 8)) continue;
        const f = frame(i);
        const o = side * (OUT + (M.bridge[i] ? 0.4 : 1.3));
        const b = at(i);
        box(b.paint, f, o - 0.07, o + 0.07, M.bridge[i] ? 0.9 : -0.6, 1.5, -0.05, 0.05, COLOURS.steel);
        box(b.paint, f, o - 0.95, o + 0.95, 1.4, 3.3, -0.03, 0.03, COLOURS.steel);
        picture(b.face, f, dir, o, 2.35, -dir * 0.045, 1.84, 1.84, inArt(FACES.apart));
        break;
      }
    }

    for (const s of services) if (s.road === M) buildServices(s, at(s.index), box, picture);
    sets.push([M, chunks]);
  }

  // A services platform: its deck, walls and legs, the yard, and the building.
  function buildServices(s, b, box, picture) {
    const { side, dir } = s;
    const f = { tx: s.tx, tz: s.tz, p: (off, y, ahead = 0) => { const [x, z] = s.at(ahead, off * side); return [x, s.y + DECK + y, z]; } };
    const g = b.paint;
    // (u: along the motorway the way the traffic goes; w: out from its middle.)
    const B = (u0, u1, y0, y1, w0, w1, colour) => box(g, f, Math.min(side * w0, side * w1), Math.max(side * w0, side * w1), y0, y1, Math.min(dir * u0, dir * u1), Math.max(dir * u0, dir * u1), colour);
    const flat = (to, pts, y, tile = 6) => {
      const q = pts.map(([u, w]) => f.p(side * w, y, dir * u));
      const uv = pts.map(([u, w]) => [u / tile, w / tile]);
      const ids = q.map((p, k) => to.addVertex(p, [0, 1, 0], uv[k]));
      for (let k = 2; k < ids.length; k++) to.addTriangle(ids[0], ids[k - 1], ids[k], [0, 1, 0]);
    };
    // (The motorway bends a little as it goes by: where its edge is at u.)
    const edge = (u) => {
      const [x, z] = s.road.points[Math.round(s.index + (dir * u) / STEP)];
      return (x - s.ox) * s.nx + (z - s.oz) * s.nz + OUT;
    };
    const E = 22; // (the platform's top goes on a little way under the road)
    // The shape of it, going round from the way in.
    const ring = [[-REACH, edge(-REACH) + 0.1], [-60, 36], [-WAY, 46], [-WAY, FAR_W], [WAY, FAR_W], [WAY, 46], [60, 36], [REACH, edge(REACH) + 0.1]];
    flat(b.yard, [[-WAY, NEAR_W], [WAY, NEAR_W], [WAY, FAR_W], [-WAY, FAR_W]], 0);
    for (const q of [-1, 1]) {
      flat(b.yard, [[q * 60, 36], [q * WAY, 46], [q * WAY, NEAR_W], [q * (WAY - 4), NEAR_W], [q * (WAY - 4), edge(q * (WAY - 4))], [q * 60, edge(q * 60)]], 0);
      const out = (u) => 36 + ((ring[0][1] - 36) * (u - 60)) / (REACH - 60);
      for (let u = 60; u < REACH; u += 4) flat(b.yard, [[q * u, edge(q * u) - 0.02], [q * u, Math.max(out(u), edge(q * u))], [q * (u + 4), Math.max(out(u + 4), edge(q * (u + 4)))], [q * (u + 4), edge(q * (u + 4)) - 0.02]], 0);
    }
    const pad = (u0, u1, w0, w1) => world.surface.addPad(...s.at((dir * (u0 + u1)) / 2, (w0 + w1) / 2), s.tx, s.tz, Math.abs(u1 - u0) / 2, (w1 - w0) / 2, s.y + DECK);
    pad(-WAY, WAY, NEAR_W, FAR_W + 1);
    for (const q of [-1, 1]) {
      const P = (u, w) => s.at(dir * q * u, w);
      pad(q * (WAY - 4), q * 60, E, 36);
      world.surface.addTriPad(P(WAY - 0.1, 35.9), P(60, 36), P(WAY - 0.1, 46), s.y + DECK);
      world.surface.addTriPad(P(59.9, E), P(59.9, 36.2), P(REACH + 26, E), s.y + DECK);
    }
    // (And a deck under it all, so that it counts as ground, not as a cliff
    // with the sea below.)
    for (let u = -REACH; u < REACH; u += 4) {
      const a = Math.min(Math.abs(u), Math.abs(u + 4));
      const far = a < WAY ? FAR_W : a < 60 ? 46 - ((a - WAY) * 10) / (60 - WAY) : 36 + ((OUT - 36) * (a - 60)) / (REACH - 60);
      for (let w = OUT; w < far + 2; w += 6) world.addDeck(s.at(u, w), s.at(u + 4, w), s.y, s.y, 3.4);
    }
    // The strip of grass between the two: up to the motorway's own wall.
    B(-WAY + 4, WAY - 4, -0.3, 0.14, OUT + 0.6, NEAR_W, COLOURS.concrete);
    B(-WAY + 4.4, WAY - 4.4, 0.14, 0.17, OUT + 1, NEAR_W - 0.4, [0.1, 0.22, 0.05]);
    const seg = (a, c) => colliders.addSegment(...s.at(dir * a[0], a[1]), ...s.at(dir * c[0], c[1]), s.y - 2, s.y + 2.5);
    seg([-WAY + 4, NEAR_W], [WAY - 4, NEAR_W]);
    for (const q of [-1, 1]) seg([q * (WAY - 4), OUT + 0.3], [q * (WAY - 4), NEAR_W]);
    for (let u = -34; u <= 34; u += 8.5) {
      const [x, , z] = f.p(side * 31.5, 0, dir * u);
      g.ball(x, s.y + 0.7, z, 1.1, 0.75, 1.1, [0.07, 0.2, 0.04], 9, 6, 0.14);
    }
    // The slab underneath, the walls round the edge, and its legs.
    for (let k = 0; k < ring.length; k++) {
      const a = ring[k];
      const c = ring[(k + 1) % ring.length];
      if (k === ring.length - 1) break;
      const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
      const [du, dw] = [(c[0] - a[0]) / len, (c[1] - a[1]) / len];
      const wide = (y0, y1, o0, o1, colour) => {
        // (A box along the edge, on the outside of it.)
        const q = [];
        for (const y of [y0, y1]) for (const [t, o] of [[0, o0], [len, o0], [len, o1], [0, o1]]) q.push(f.p(side * (a[1] + dw * t + du * o), y, dir * (a[0] + du * t - dw * o)));
        const mid = q.reduce((m, p) => m.map((v, j) => v + p[j] / 8), [0, 0, 0]);
        for (const ids of [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [4, 5, 6, 7], [0, 1, 2, 3]]) {
          const m = ids.reduce((v, j) => v.map((x, z) => x + q[j][z] / 4), [0, 0, 0]);
          const N = [m[0] - mid[0], m[1] - mid[1], m[2] - mid[2]];
          const [p, r, t] = ids.map((j) => q[j]);
          const e1 = r.map((v, j) => v - p[j]);
          const e2 = t.map((v, j) => v - r[j]);
          const x = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
          const l = Math.hypot(...x) || 1;
          const sgn = x[0] * N[0] + x[1] * N[1] + x[2] * N[2] < 0 ? -1 : 1;
          const nn = x.map((v) => (v * sgn) / l);
          const v = ids.map((j) => g.vertex(q[j], nn, colour));
          g.addTriangle(v[0], v[1], v[2], nn);
          g.addTriangle(v[0], v[2], v[3], nn);
        }
      };
      wide(-1.6, 1.0, 0, 0.45, COLOURS.concrete);
      wide(1.0, 1.12, -0.04, 0.49, COLOURS.white);
      seg(a, c);
    }
    const under = (pts) => {
      const q = pts.map(([u, w]) => g.vertex(f.p(side * w, -1.5, dir * u), [0, -1, 0], COLOURS.concrete));
      for (let k = 2; k < q.length; k++) g.addTriangle(q[0], q[k - 1], q[k], [0, -1, 0]);
    };
    under([[-WAY, OUT], [WAY, OUT], [WAY, FAR_W], [-WAY, FAR_W]]);
    for (const q of [-1, 1]) under([[q * REACH, OUT], [q * 60, 36], [q * WAY, 46], [q * WAY, OUT]]);
    for (let u = -40; u <= 40; u += 20) for (const w of [34, 56, 78]) B(u - 1.1, u + 1.1, -22, -1.5, w - 1.1, w + 1.1, COLOURS.concrete);

    // The car park: two rows facing across a lane, in the half you reach first.
    const Y = 0.012;
    for (let k = 0; k <= 14; k++) {
      const u = -(5 - 1.375 + k * 2.75);
      for (const w of [43.5, 55.5]) flat(b.line, [[u - 0.06, w], [u + 0.06, w], [u + 0.06, w + 5.4], [u - 0.06, w + 5.4]], Y, 1);
    }
    // Arrows, the way round.
    const way = (u, w, turn) => {
      const [cs, sn] = [Math.cos(turn), Math.sin(turn)];
      const T = (a, o) => [u + a * cs - o * sn, w + a * sn + o * cs];
      flat(b.line, [T(-1.6, -0.14), T(0.3, -0.14), T(0.3, 0.14), T(-1.6, 0.14)], Y, 1);
      flat(b.line, [T(0.3, -0.55), T(1.5, 0), T(0.3, 0.55)], Y, 1);
    };
    way(-72, 28.6, 0.12);
    way(-52, 37, 0.75);
    way(-22, 40.4, 0);
    way(-22, 52.2, 0);
    way(50, 40, -0.6);
    way(70, 29, -0.15);

    // Somewhere to eat: a long low building with a glass front.
    const [u0, u1, w0, w1] = [-41, 1, 66, 80];
    flat(b.line, [[u0 - 1, w0 - 3.4], [u1 + 1, w0 - 3.4], [u1 + 1, w0 - 3.2], [u0 - 1, w0 - 3.2]], Y, 1);
    B(u0 - 1, u1 + 1, 0, 0.12, w0 - 3.1, w1 + 1, [0.5, 0.48, 0.44]);
    B(u0, u1, 0.1, 4.6, w0 + 0.3, w1, [0.62, 0.6, 0.55]);
    B(u0 - 1.4, u1 + 1.4, 4.6, 5.2, w0 - 2.4, w1 + 0.4, [0.1, 0.11, 0.12]);
    B(-26, -14, 5.2, 7.6, w0 + 0.6, w0 + 5, [0.55, 0.16, 0.03]);
    for (let u = u0 + 0.6; u < u1 - 3; u += 4.2) {
      // (Windows, with wooden posts between.)
      const q = [[u, 0.35], [u + 3.7, 0.35], [u + 3.7, 4.2], [u, 4.2]].map(([a, y]) => f.p(side * (w0 + 0.25), y, dir * a));
      b.glass.addQuad(...q, [-s.nx, 0, -s.nz], [0, 0], [1, 0], [1, 1], [0, 1]);
      B(u - 0.35, u - 0.1, 0.1, 4.6, w0 - 0.1, w0 + 0.4, [0.3, 0.17, 0.08]);
    }
    for (const u of [u0 - 0.8, u0 / 2, u1 + 0.8]) B(u - 0.12, u + 0.12, 0, 4.6, w0 - 2.2, w0 - 1.96, COLOURS.dark);
    const wall = (a, c) => seg(a, c);
    wall([u0, w0], [u1, w0]);
    wall([u0, w0], [u0, w1]);
    wall([u1, w0], [u1, w1]);
    // Tables outside.
    for (let u = u0 + 4; u < u1; u += 6.5) {
      B(u - 0.8, u + 0.8, 0.74, 0.8, w0 - 1.9, w0 - 1.1, [0.36, 0.2, 0.09]);
      B(u - 0.07, u + 0.07, 0.1, 0.74, w0 - 1.57, w0 - 1.43, COLOURS.dark);
      for (const q of [-1.25, 1.25]) B(u + q - 0.22, u + q + 0.22, 0.42, 0.48, w0 - 1.75, w0 - 1.25, [0.36, 0.2, 0.09]);
    }
    // Its name over the door, and the pictures of what's here. (They face the motorway.)
    const front = (to, u, y, w, wide, high, [x, y0, pw, ph, W, H]) => {
      const uv = (a, c) => [(x + a * pw) / W, 1 - (y0 + c * ph) / H];
      // (Left to right as you look out from the motorway.)
      const r = side * 1;
      const P = (q, v) => f.p(side * w, y + (v * high) / 2, dir * u - (r * q * wide) / 2);
      to.addQuad(P(-1, -1), P(1, -1), P(1, 1), P(-1, 1), [-s.nx, 0, -s.nz], uv(0, 1), uv(1, 1), uv(1, 0), uv(0, 0));
    };
    const title = board((c, r) => {
      c.fillStyle = "#8c2b08";
      c.fillRect(...r);
      c.fillStyle = "#ffffff";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.font = `800 88px ${FONT}`;
      c.fillText("Services", r[0] + 256, r[1] + 76);
    });
    front(b.big, -20, 6.4, w0 + 0.55, 7.6, 2.16, [...title, 1024, 1]);
    // A tall sign on the grass as you turn in.
    const [TU, TW] = [-WAY + 8, 31.5];
    B(TU - 0.15, TU + 0.15, 0, 8.6, TW - 0.15, TW + 0.15, COLOURS.steel);
    const tall = { ...f, p: (off, y, along) => f.p(off, y, along + dir * (TU)) };
    ["parking", "pump", "food"].forEach((k, j) => {
      const y = 4 + j * 1.75;
      box(g, tall, side * TW - 0.86, side * TW + 0.86, y - 0.86, y + 0.86, -0.1, 0.1, COLOURS.steel);
      for (const d of [dir, -dir]) picture(b.face, tall, d, side * TW, y, -d * 0.14, 1.64, 1.64, inArt(FACES[k]));
    });
    colliders.addCircle(...s.at(dir * (TU), TW), 0.3, s.y - 2, s.y + 9);
    // Lamps.
    // (The last two numbers: the middle of the light on the ground, clear of the edge.)
    for (const [u, w, lu, lw] of [[-43, 52, -37, 52], [-3, 52, -3, 52], [44.5, 62, 37, 62], [-64, 34.6, -62, 26.5], [64, 34.6, 62, 26.5]]) {
      B(u - 0.1, u + 0.1, 0, 7, w - 0.1, w + 0.1, COLOURS.steel);
      B(u - 0.3, u + 0.3, 6.9, 7.1, w - 0.9, w + 0.9, COLOURS.dark);
      const [x, z] = s.at(dir * u, w);
      colliders.addCircle(x, z, 0.2, s.y - 2, s.y + 8);
      const [lx, lz] = s.at(dir * lu, lw);
      lampSpots.push({ x: lx, y: s.y, z: lz, lightHeight: 6.7 });
    }
  }

  // All the big boards' pictures, now that they're known.
  const H = Math.ceil(boards.length / 2) * PANEL.h;
  const tall = 2 ** Math.ceil(Math.log2(H));
  const boardsArt = new DynamicTexture("mwSign_boards", { width: 1024, height: tall }, scene, true, Texture.TRILINEAR_SAMPLINGMODE);
  boardsArt.anisotropicFilteringLevel = 8;
  boards.forEach((draw, k) => {
    const c = boardsArt.getContext();
    c.save();
    draw(c, [(k % 2) * PANEL.w, Math.floor(k / 2) * PANEL.h, PANEL.w, PANEL.h]);
    c.restore();
  });
  boardsArt.update(true);
  big.albedoTexture = boardsArt;
  big.emissiveTexture = boardsArt;
  big.emissiveColor = rgb(0.12, 0.12, 0.12);

  const meshes = [];
  const mats = { paint, mark, lit, face, big, glass, yard: parkMats.yard, line: parkMats.line };
  for (const [M, chunks] of sets) {
    for (const [k, b] of chunks) {
      for (const [what, g] of Object.entries(b)) {
        if (!g.vertexCount) continue;
        // (The boards' pictures were placed before anyone knew how tall it'd be.)
        if (what === "big") for (let v = 1; v < g.uvs.length; v += 2) g.uvs[v] = 1 - (1 - g.uvs[v]) / tall;
        const m = g.toMesh(`mwKit_${what}_${M.id}_${k}`, scene);
        m.material = mats[what];
        m.isPickable = false;
        m.receiveShadows = what === "yard" || what === "mark" || what === "line";
        m.freezeWorldMatrix();
        m.geometry.fixed = true;
        meshes.push(m);
        if (what === "paint") {
          const box3 = m.getBoundingInfo().boundingBox;
          nearCasters.push({ meshes: [m], box: [box3.minimumWorld.x, box3.minimumWorld.z, box3.maximumWorld.x, box3.maximumWorld.z] });
        }
      }
    }
  }

  let drawn = "";
  const kit = {
    meshes,
    nearCasters,
    lampSpots,
    // What the lit signs say: after a change of weather, or between km/h and mph.
    update(unitsNow, weather) {
      const advice = ADVICE[weather] ?? 0;
      const key = `${unitsNow} ${advice}`;
      if (key === drawn) return;
      drawn = key;
      drawLit(art.getContext(), unitsNow, advice);
      art.update(true);
    },
  };
  kit.update(units, null);
  return kit;
}

// A route that ends beside some services: in by its way in, to the first pump.
// Null if it comes the other way along.
export function servicesApproach(points, s) {
  const n = points.length;
  const a = points[Math.max(0, n - 6)];
  const b = points[n - 1];
  if (((b.x - a.x) * s.tx + (b.z - a.z) * s.tz) * s.dir < 0) return null;
  const along = (p) => ((p.x - s.ox) * s.tx + (p.z - s.oz) * s.tz) * s.dir;
  let keep = n;
  while (keep > 2 && along(points[keep - 1]) > -REACH - 60) keep--;
  if (keep < 3) return null;
  const out = points.slice(0, keep);
  const slow = laneOffset(s.road, s.index, 0);
  const add = (u, w, lane) => {
    const [x, z] = s.at(u * s.dir, w);
    const prev = out[out.length - 1];
    const from = prev.lane ?? slow;
    const steps = Math.max(1, Math.round(Math.hypot(x - prev.x, z - prev.z) / 2));
    for (let k = 1; k <= steps; k++) out.push({ ...prev, x: prev.x + ((x - prev.x) * k) / steps, z: prev.z + ((z - prev.z) * k) / steps, y: s.y, lane: from + ((lane - from) * k) / steps });
  };
  add(-REACH - 4, 0, slow);
  add(-58, 32, 0);
  add(-47, 39, 0);
  add(-41, 40, 0);
  add(-4, 40.2, 0);
  const pump = SHOP_W + ROAD_HALF_WIDTH + 5;
  add(10, pump, 0);
  add(24 - 3.8 + 6, pump, 0);
  return out;
}
