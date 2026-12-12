import { DynamicTexture, Texture, Color3 } from "@babylonjs/core";
import { AIRPORTS, AIRPORT, BACK } from "./layout.js";
import { airportBox, tarmac } from "./airportGround.js";
import { cleanTarmac, cleanPavers, plainMaterial, rgb } from "./materials.js";
import { Solids } from "./solids.js";
import { PLANE } from "./planes.js";

// The airports (layout.js AIRPORTS): a runway with its markings and lights, a
// taxiway, parked airliners at the gates, a glass terminal with its name over
// the doors, a control tower, a hangar and a road past the front. You can
// drive all over it. flight.js does the flying.
//
// In an airport's own space: x as the world's, v away from the runway's middle
// towards the terminal, y up from the ground.

const UP = 0.05; // the tarmac over the ground
const RUNWAY = 20; // half its width
const TAXI = [38, 54];
const TERMINAL = { hu: 52, v0: 97, v1: 116 };
const KERB = AIRPORT.road - BACK.hw; // the pavement's edge, by the road
export const GATES = [-41, 0, 41]; // where planes park, from the terminal's middle
const GATE_V = 73; // (the middle of a parked plane)

export function planAirports(world) {
  for (const a of AIRPORTS) {
    a.def = world.islandById(a.island).def;
    const [x0, x1, z0, z1] = airportBox(a);
    (world.clearAreas ??= []).push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, r: Math.hypot(x1 - x0, z1 - z0) / 2 + 12, ux: 1, uz: 0, hu: (x1 - x0) / 2 + 8, hw: (z1 - z0) / 2 + 8 });
    a.road_ = world.network.roads.find((r) => r.airport === a);
    // Where you're put down by the front doors, in your own lane.
    const i = world.network._nearestOn(a.road_, [a.tx, a.rz + a.side * AIRPORT.road]);
    const [px, pz] = a.road_.points[i];
    const [tx, tz] = a.road_.tangents[i];
    const lane = (a.def.drive === "left" ? -1 : 1) * 2.9;
    a.spot = { x: px + tz * lane, z: pz - tx * lane, heading: Math.atan2(tx, tz), roadX: px, roadZ: pz };
  }
  return AIRPORTS;
}

// Words on a board: one picture for all the airports' signs.
function signPicture(scene) {
  const t = new DynamicTexture("airportSigns", { width: 1024, height: 1024 }, scene, true, Texture.TRILINEAR_SAMPLINGMODE);
  const c = t.getContext();
  c.fillStyle = "#0d1a2c";
  c.fillRect(0, 0, 1024, 1024);
  c.textBaseline = "middle";
  const plane = (x, y, s) => {
    // A plane seen from above, nose up and to the right.
    c.save();
    c.translate(x, y);
    c.rotate(Math.PI / 4);
    c.scale(s, s);
    c.beginPath();
    c.moveTo(0, -50);
    c.quadraticCurveTo(8, -42, 8, -18);
    c.lineTo(50, 12);
    c.lineTo(50, 22);
    c.lineTo(8, 8);
    c.lineTo(6, 34);
    c.lineTo(20, 46);
    c.lineTo(20, 53);
    c.lineTo(0, 47);
    c.lineTo(-20, 53);
    c.lineTo(-20, 46);
    c.lineTo(-6, 34);
    c.lineTo(-8, 8);
    c.lineTo(-50, 22);
    c.lineTo(-50, 12);
    c.lineTo(-8, -18);
    c.quadraticCurveTo(-8, -42, 0, -50);
    c.fill();
    c.restore();
  };
  // Four names, then Departures and Arrivals, then runway numbers (on grey).
  AIRPORTS.forEach((a, i) => {
    c.fillStyle = "#ffffff";
    plane(75, i * 128 + 64, 0.85);
    c.font = "bold 78px Segoe UI, Helvetica, Arial, sans-serif";
    c.textAlign = "left";
    c.fillText(a.name, 150, i * 128 + 68, 850);
  });
  [["Departures", 0], ["Arrivals", 512]].forEach(([w, x]) => {
    c.fillStyle = "#f2c230";
    c.fillRect(x + 4, 516, 504, 120);
    c.fillStyle = "#15181c";
    plane(x + 64, 576, 0.72);
    c.font = "bold 66px Segoe UI, Helvetica, Arial, sans-serif";
    c.fillText(w, x + 124, 580, 370);
  });
  c.fillStyle = "#4a4d54";
  c.fillRect(0, 640, 1024, 384);
  c.fillStyle = "#eef0ee";
  c.font = "bold 330px Segoe UI, Helvetica, Arial, sans-serif";
  c.textAlign = "center";
  c.fillText("09", 256, 845);
  c.fillText("27", 768, 845);
  t.update();
  t.anisotropicFilteringLevel = 8;
  return t;
}

export function buildAirports(scene, world, colliders, planes) {
  const mats = {
    runway: cleanTarmac(scene, "airportRunway", [74, 77, 84]),
    apron: cleanTarmac(scene, "airportApron", [142, 144, 146]),
    taxi: cleanTarmac(scene, "airportTaxi", [98, 101, 107]),
    pavers: cleanPavers(scene, "airportPavers", [196, 190, 180]),
    paint: plainMaterial(scene, "airportPaint", rgb(0.92, 0.92, 0.9), { roughness: 0.7 }),
    yellow: plainMaterial(scene, "airportYellow", rgb(0.9, 0.66, 0.06), { roughness: 0.7 }),
    white: plainMaterial(scene, "airportWhite", rgb(0.88, 0.89, 0.91), { roughness: 0.45 }),
    steel: plainMaterial(scene, "airportSteel", rgb(0.5, 0.54, 0.6), { metallic: 0.6, roughness: 0.4 }),
    dark: plainMaterial(scene, "airportDark", rgb(0.09, 0.1, 0.12), { roughness: 0.6 }),
    orange: plainMaterial(scene, "airportOrange", rgb(0.9, 0.28, 0.04), { roughness: 0.7 }),
    glass: plainMaterial(scene, "airportGlass", rgb(0.1, 0.22, 0.32), { metallic: 0.75, roughness: 0.12 }),
    inside: plainMaterial(scene, "airportInside", rgb(0.5, 0.42, 0.3), { roughness: 0.5 }),
    signs: plainMaterial(scene, "airportSignBoards", rgb(1, 1, 1), { roughness: 0.5 }),
    numbers: plainMaterial(scene, "airportNumbers", rgb(1, 1, 1), { roughness: 0.85 }),
    lightWhite: plainMaterial(scene, "airportLightWhite", rgb(1, 1, 0.9)),
    lightBlue: plainMaterial(scene, "airportLightBlue", rgb(0.1, 0.25, 1)),
    lightGreen: plainMaterial(scene, "airportLightGreen", rgb(0.1, 0.9, 0.3)),
    lightRed: plainMaterial(scene, "airportLightRed", rgb(1, 0.1, 0.06)),
    glow: plainMaterial(scene, "airportLamps", rgb(0.9, 0.9, 0.86), { roughness: 0.4 }),
  };
  const picture = signPicture(scene);
  mats.signs.albedoTexture = mats.numbers.albedoTexture = picture;
  mats.signs.emissiveTexture = picture;
  mats.signs.emissiveColor = new Color3(0.45, 0.45, 0.45);
  mats.paint.zOffset = mats.yellow.zOffset = mats.numbers.zOffset = -1.5;
  mats.lightWhite.emissiveColor = new Color3(1.3, 1.2, 0.9);
  mats.lightBlue.emissiveColor = new Color3(0.1, 0.3, 1.6);
  mats.lightGreen.emissiveColor = new Color3(0.1, 1.3, 0.35);
  mats.lightRed.emissiveColor = new Color3(1.6, 0.1, 0.06);
  // The terminal's and tower's glass glows warm from inside at night.
  const warm = new DynamicTexture("airportWarm", { width: 8, height: 8 }, scene, false);
  const wc = warm.getContext();
  wc.fillStyle = "#b98a4c";
  wc.fillRect(0, 0, 8, 8);
  warm.update();
  mats.glass.emissiveTexture = warm;
  for (const m of [mats.inside, mats.glow, mats.glass]) {
    m.metadata = { windows: true }; // (lit at night: nightlights.js)
    m.emissiveColor = new Color3(0, 0, 0);
  }

  const lampSpots = [];
  const walkSpots = [];
  const meshes = [];
  const nearCasters = [];
  AIRPORTS.forEach((a, index) => {
    const { side, tx, x0, x1 } = a;
    const ground = a.h;
    const area = tarmac(a);
    const Z = (v) => a.rz + side * v;
    const s = new Solids((x, y, v) => [x, ground + y, Z(v)], (x, y, v) => [x, y, v * side]);
    const flat = (name, u0, u1, v0, v1, y = UP, uvs = null) => s.quad(name, [u0, y, v0], [u1, y, v0], [u1, y, v1], [u0, y, v1], [0, 1, 0], uvs);
    const pad = (name, u0, u1, v0, v1) => {
      flat(name, u0, u1, v0, v1);
      for (const [p, q, n] of [[[u0, v0], [u1, v0], [0, 0, -1]], [[u0, v1], [u1, v1], [0, 0, 1]], [[u0, v0], [u0, v1], [-1, 0, 0]], [[u1, v0], [u1, v1], [1, 0, 0]]]) s.quad(name, [p[0], -0.4, p[1]], [q[0], -0.4, q[1]], [q[0], UP, q[1]], [p[0], UP, p[1]], n);
      world.surface.addPad((u0 + u1) / 2, Z((v0 + v1) / 2), 1, 0, (u1 - u0) / 2, Math.abs(v1 - v0) / 2, ground + UP);
    };
    const lit = (name, x, v, h = 0.3) => s.box(name, x - 0.2, x + 0.2, 0, h, v - 0.2, v + 0.2);

    // --- Tarmac ---
    s.tile = 8;
    const apron = area.apron;
    pad("runway", ...area.runway);
    pad("taxi", ...area.taxi);
    const links = [x0 + 9, x0 + (x1 - x0) * 0.4, x1 - 9].filter((x) => x > x0);
    for (const x of links) pad("taxi", x - 9, x + 9, RUNWAY + 2, TAXI[0]);
    pad("apron", ...apron);
    s.tile = 4;

    // --- Runway markings ---
    const L = UP + 0.012;
    for (const v of [-RUNWAY + 0.5, RUNWAY - 0.5]) flat("paint", x0, x1, v - 0.45, v + 0.45, L);
    for (let x = x0 + 90; x < x1 - 90; x += 30) flat("paint", x, x + 17, -0.45, 0.45, L);
    for (const [end, d] of [[x0, 1], [x1, -1]]) {
      const bar = (from, to, v0, v1) => flat("paint", Math.min(end + d * from, end + d * to), Math.max(end + d * from, end + d * to), v0, v1, L);
      for (let k = 0; k < 6; k++) for (const q of [-1, 1]) bar(5, 32, q * (2 + k * 2.8) - 0.9, q * (2 + k * 2.8) + 0.9);
      for (const q of [-1, 1]) {
        bar(120, 155, q * 7.5 - 2, q * 7.5 + 2);
        for (let k = 0; k < 3; k++) bar(190, 210, q * (5 + k * 2.6) - 0.8, q * (5 + k * 2.6) + 0.8);
      }
      // Its number, the right way up for a plane coming in to land.
      const n = d > 0 ? 0 : 1;
      const [a0, a1] = [end + d * 40, end + d * 58];
      const r = -side * d; // (the pilot's right, in v)
      const [u0, u1, w0, w1] = [n * 0.5 + 0.08, n * 0.5 + 0.42, 0.03, 0.34];
      s.part("numbers");
      s.quad("numbers", [a0, L, -7 * r], [a0, L, 7 * r], [a1, L, 7 * r], [a1, L, -7 * r], [0, 1, 0], [[u0, w0], [u1, w0], [u1, w1], [u0, w1]]);
    }
    // --- Its lights: white along the edges, green and red at the ends, blue by the taxiway ---
    for (let x = x0; x <= x1 + 1; x += 36) for (const v of [-RUNWAY - 1.2, RUNWAY + 1.2]) if (!(v > 0 && links.some((l) => Math.abs(l - x) < 10))) lit("lightWhite", x, v);
    for (let v = -18; v <= 18; v += 4) {
      lit("lightGreen", x0 - 4, v);
      lit("lightRed", x1 + 4, v);
    }
    for (let x = x0 + 18; x < apron[0]; x += 30) for (const v of [TAXI[0] + 0.8, TAXI[1] - 0.8]) if (!(v < 46 && links.some((l) => Math.abs(l - x) < 11))) lit("lightBlue", x, v);
    // --- Taxi lines, and the way in to each gate ---
    flat("yellow", x0 + 6, x1 - 6, 45.8, 46.2, L);
    for (const x of links) flat("yellow", x - 0.2, x + 0.2, 8, 46, L);
    for (const g of GATES) {
      flat("yellow", tx + g - 0.2, tx + g + 0.2, 46, GATE_V + PLANE.length / 2 - 4, L);
      flat("yellow", tx + g - 2.5, tx + g + 2.5, GATE_V + 12, GATE_V + 12.5, L);
      for (const d of [-1, 1]) flat("paint", tx + g + d * 18.6 - 0.12, tx + g + d * 18.6 + 0.12, 57, 94, L);
    }

    // --- The terminal ---
    const T = TERMINAL;
    const [l, r] = [tx - T.hu, tx + T.hu];
    s.box("white", l, r, 0, 0.9, T.v0, T.v1);
    s.box("glass", l + 0.4, r - 0.4, 0.9, 10.4, T.v0 + 0.5, T.v1 - 0.5, "y0 y1");
    s.box("inside", l + 1, r - 1, 4.9, 5.4, T.v0 + 0.4, T.v1 - 0.4, "y0 y1");
    for (let k = 0; k <= 26; k++) {
      const x = l + ((r - l) * k) / 26;
      for (const v of [T.v0 + 0.35, T.v1 - 0.35]) s.box("white", x - 0.16, x + 0.16, 0.9, 10.6, v - 0.3, v + 0.3);
    }
    // The roof: a wave from the gates up over the front doors.
    const roof = [];
    for (let k = 0; k <= 12; k++) {
      const t = k / 12;
      roof.push([T.v0 - 3 + t * (T.v1 - T.v0 + 11), 10.6 + 5.2 * Math.sin(t * 2.5) ** 1.4 * (1 - 0.15 * t)]);
    }
    for (let k = 0; k < 12; k++) {
      const [p, q] = [roof[k], roof[k + 1]];
      const n = [0, q[0] - p[0], -(q[1] - p[1])];
      s.quad("white", [l - 3, p[1], p[0]], [r + 3, p[1], p[0]], [r + 3, q[1], q[0]], [l - 3, q[1], q[0]], n);
      s.quad("white", [l - 3, p[1] - 0.7, p[0]], [r + 3, p[1] - 0.7, p[0]], [r + 3, q[1] - 0.7, q[0]], [l - 3, q[1] - 0.7, q[0]], n.map((v) => -v));
      for (const [x, d] of [[l - 3, -1], [r + 3, 1]]) s.quad("steel", [x, p[1] - 0.7, p[0]], [x, q[1] - 0.7, q[0]], [x, q[1], q[0]], [x, p[1], p[0]], [d, 0, 0]);
      if (p[0] > T.v0 - 0.5 && q[0] < T.v1 + 1) for (const [x, d] of [[l + 0.4, -1], [r - 0.4, 1]]) s.quad("glass", [x, 10.3, p[0]], [x, 10.3, q[0]], [x, q[1] - 0.6, q[0]], [x, p[1] - 0.6, p[0]], [d, 0, 0]);
    }
    for (const [k, d] of [[0, -1], [12, 1]]) s.quad("steel", [l - 3, roof[k][1] - 0.7, roof[k][0]], [r + 3, roof[k][1] - 0.7, roof[k][0]], [r + 3, roof[k][1], roof[k][0]], [l - 3, roof[k][1], roof[k][0]], [0, 0, d]);
    for (const [v, k] of [[T.v0 + 0.5, 2], [T.v1 - 0.5, 9]]) s.quad("glass", [l + 0.4, 10.3, v], [r - 0.4, 10.3, v], [r - 0.4, roof[k][1] - 0.5, v], [l + 0.4, roof[k][1] - 0.5, v], [0, 0, k < 5 ? -1 : 1]);
    // Columns holding up the front of the roof, over the pavement.
    for (let k = 0; k <= 6; k++) s.post("white", l + 2 + ((r - l - 4) * k) / 6, T.v1 + 5.6, 0.1, roof[11][1] - 0.6, 0.34, 0.24, 10);
    // Its name, in front of the glass; Departures and Arrivals over the doors.
    // (Read from the road: left to right is against `side` in x.)
    const board = (cx, w, y0, y1, v, uv) => {
      const [b0, b1] = [cx + side * (w / 2), cx - side * (w / 2)];
      s.quad("signs", [b0, y0, v], [b1, y0, v], [b1, y1, v], [b0, y1, v], [0, 0, 1], [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]]);
      s.box("dark", cx - w / 2 - 0.12, cx + w / 2 + 0.12, y0 - 0.12, y1 + 0.12, v - 0.5, v - 0.03, "");
    };
    board(tx, 34, 6.4, 10.6, T.v1 + 0.5, [0, 1 - (index + 1) * 0.125, 1, 1 - index * 0.125]);
    for (const [k, u] of [[-1, 0], [1, 0.5]]) {
      const cx = tx + k * side * 26; // (Departures on the left as you face it.)
      board(cx - 0, 11, 3.5, 6.1, T.v1 + 0.4, [u + 0.006, 0.38, u + 0.494, 0.494]);
      s.box("dark", cx - 3.2, cx + 3.2, 0.2, 3.2, T.v1 - 0.4, T.v1 + 0.15);
      for (const d of [-1.6, 0, 1.6]) s.box("steel", cx + d - 0.05, cx + d + 0.05, 0.2, 3.2, T.v1 - 0.2, T.v1 + 0.22);
    }
    colliders.addBox(tx, Z((T.v0 + T.v1) / 2), T.hu, (T.v1 - T.v0) / 2, 0);
    // The pavement in front, and its lamps.
    const PAVE = 0.17;
    s.box("pavers", l - 8, r + 8, -0.3, PAVE, T.v1, KERB);
    world.addSlab(l - 8, r + 8, Math.min(Z(T.v1), Z(KERB)), Math.max(Z(T.v1), Z(KERB)), ground + PAVE);
    walkSpots.push({ island: a.island, x0: l, x1: r, z: Z(T.v1 + 8.6), y: ground + PAVE });
    for (let x = l - 5; x <= r + 5.1; x += (r - l + 10) / 4) {
      s.post("steel", x, KERB - 0.7, 0, 6.4, 0.11, 0.07, 6);
      s.box("steel", x - 0.14, x + 0.14, 6.3, 6.45, KERB - 0.8, KERB + 1.3, "");
      s.box("glow", x - 0.18, x + 0.18, 6.22, 6.3, KERB + 0.3, KERB + 1.25, "y1");
      colliders.addCircle(x, Z(KERB - 0.7), 0.18);
      lampSpots.push({ x, y: ground, z: Z(KERB + 0.8), lightHeight: 6.1 });
    }
    for (const x of [l - 1, l + 16, r - 16, r + 1]) {
      s.box("white", x - 1.5, x + 1.5, PAVE, 0.75, T.v1 + 2.2, T.v1 + 3.2);
      s.ball("bush", x - 0.7, 0.95, T.v1 + 2.7, 0.55, 4, 7);
      s.ball("bush", x + 0.6, 1.0, T.v1 + 2.7, 0.62, 4, 7);
    }

    // --- The bridges from the terminal to each plane's front door ---
    for (const g of GATES) {
      const x = tx + g - 5.6;
      const v1 = GATE_V + 11.2;
      s.box("white", x - 1.5, x + 1.5, 2.7, 5.6, v1, T.v0 + 0.5, "z1");
      s.box("glass", x - 1.54, x + 1.54, 3.7, 4.9, v1 + 1.2, T.v0 - 0.5, "y0 y1 z0 z1");
      s.box("white", x - 1.5, tx + g - 1.95, 2.75, 5.55, v1 - 2.6, v1 + 0.6, "");
      s.box("dark", tx + g - 2.5, tx + g - 1.9, 2.8, 5.6, v1 - 2.5, v1 + 0.4, "");
      s.post("steel", x, v1 + 1.2, 0, 2.7, 0.3, 0.3, 8);
      s.box("dark", x - 0.9, x + 0.9, 0, 0.6, v1 + 0.8, v1 + 1.6);
      colliders.addCircle(x, Z(v1 + 1.2), 0.9);
    }
    // --- Parked planes, nose in (not where yours starts from) ---
    GATES.forEach((g, k) => {
      const livery = AIRPORTS[(index + k * (index % 2 ? 1 : 3)) % 4].island;
      planes.make(livery, { x: tx + g, y: ground + UP, z: Z(GATE_V), heading: side > 0 ? 0 : Math.PI, still: true });
      colliders.addBox(tx + g, Z(GATE_V + 10.8), 0.6, 0.6, 0);
      colliders.addBox(tx + g, Z(GATE_V - 2), 3.4, 1.4, 0);
      // Cones by its wings, and bags on their way to it.
      for (const d of [-1, 1]) {
        s.lathe("orange", tx + g + d * 16, 0, GATE_V - 5, [[UP, 0.26], [UP + 0.75, 0.04]], { sides: 8 });
        s.box("orange", tx + g + d * 16 - 0.3, tx + g + d * 16 + 0.3, 0, UP + 0.06, GATE_V - 5.3, GATE_V - 4.7);
      }
      if (k !== 1) {
        const [bx, bv] = [tx + g + 7.5, GATE_V + 6];
        s.box("orange", bx - 0.8, bx + 0.8, 0.45, 1.2, bv - 1.4, bv + 1.2);
        s.box("dark", bx - 0.65, bx + 0.65, 1.2, 1.95, bv - 1.3, bv - 0.2);
        for (const q of [1, 2]) {
          const c = bv + q * 3.1;
          s.box("steel", bx - 0.8, bx + 0.8, 0.45, 0.62, c - 1.2, c + 1.2, "");
          s.box("dark", bx - 0.6, bx + 0.1, 0.62, 1.2, c - 0.9, c - 0.1);
          s.box("lightRed_", bx - 0.1, bx + 0.6, 0.62, 1.05, c, c + 0.8);
          s.box("glass", bx - 0.65, bx + 0.2, 0.62, 1.3, c + 0.1, c + 0.95);
        }
        for (const q of [-0.9, 0.7, 2.4, 3.9, 5.5, 7]) for (const d of [-0.8, 0.8]) s.lathe("dark", bx + d - 0.1, 0.28, bv + q, [[0, 0.02], [0, 0.28], [0.2, 0.28], [0.2, 0.02]], { axis: "x", sides: 8, smooth: false });
        colliders.addBox(bx, Z(bv + 3), 0.9, 4.8, 0);
      }
    });

    // --- The control tower ---
    const cx = tx + T.hu + 20;
    const cv = 106;
    s.box("white", cx - 7, cx + 7, 0, 4.2, cv - 6, cv + 6);
    s.lathe("white", cx, 0, cv, [[0, 3.1], [22, 2.2], [25, 3.4], [27, 5]], { sides: 12 });
    s.lathe("glass", cx, 0, cv, [[27, 4.9], [30.6, 5.7]], { sides: 12, smooth: false });
    s.lathe("white", cx, 0, cv, [[30.6, 6.1], [31.3, 6.3], [31.9, 5.6], [32.3, 0.02]], { sides: 12, smooth: false });
    for (let k = 0; k < 12; k++) {
      const t = (k / 12) * Math.PI * 2;
      s.bar("white", [cx + Math.cos(t) * 4.95, 27, cv + Math.sin(t) * 4.95], [cx + Math.cos(t) * 5.75, 30.7, cv + Math.sin(t) * 5.75], 0.1);
    }
    s.post("steel", cx, cv, 32, 39, 0.12, 0.05, 6);
    s.ball("lightRed", cx, 39.1, cv, 0.32, 4, 8);
    s.box("steel", cx + 1.6, cx + 3.2, 32.2, 33.6, cv - 1.6, cv - 1.3, "");
    for (const y of [8, 14, 20]) s.lathe("steel", cx, 0, cv, [[y, 2.95 - y * 0.036], [y + 0.5, 2.95 - y * 0.036]], { sides: 12 });
    colliders.addBox(cx, Z(cv), 7, 6, 0);

    // --- The hangar ---
    const hx = tx - T.hu - 34;
    const hv = [88, 118];
    const arch = Array.from({ length: 13 }, (_, k) => {
      const t = (k / 12) * Math.PI;
      return [hx - 19 * Math.cos(t), 5 + 9.5 * Math.sin(t)];
    });
    for (let k = 0; k < 12; k++) {
      const [p, q] = [arch[k], arch[k + 1]];
      const n = [-(q[1] - p[1]), q[0] - p[0], 0];
      s.quad("steel", [p[0], p[1], hv[0]], [q[0], q[1], hv[0]], [q[0], q[1], hv[1]], [p[0], p[1], hv[1]], n.map((v) => v / Math.hypot(...n)));
      s.quad("white", [p[0], 5, hv[1]], [q[0], 5, hv[1]], [q[0], q[1], hv[1]], [p[0], p[1], hv[1]], [0, 0, 1]);
      s.quad("white", [p[0], 5, hv[0]], [q[0], 5, hv[0]], [q[0], q[1], hv[0]], [p[0], p[1], hv[0]], [0, 0, -1]);
    }
    s.box("white", hx - 19, hx + 19, 0, 5, hv[0], hv[1], "y0 y1 z0");
    s.box("dark", hx - 15, hx + 15, 0, 8.5, hv[0] - 0.1, hv[0] + 0.3);
    for (const d of [-1, 1]) for (let k = 0; k < 3; k++) s.box("steel", hx + d * (15 - k * 3.2) - (d > 0 ? 3 : 0), hx + d * (15 - k * 3.2) + (d > 0 ? 0 : 3), 0, 8.4, hv[0] - 0.25 - k * 0.14, hv[0] - 0.12 - k * 0.14);
    s.box("white", hx - 19, hx - 15, 0, 5, hv[0] - 0.1, hv[0] + 0.1);
    s.box("white", hx + 15, hx + 19, 0, 5, hv[0] - 0.1, hv[0] + 0.1);
    colliders.addBox(hx, Z((hv[0] + hv[1]) / 2), 19, 15.4, 0);

    // --- A windsock by the runway ---
    const wx = tx + 60;
    const wv = 29.5;
    s.post("white", wx, wv, 0, 6.5, 0.12, 0.07, 6);
    for (let k = 0; k < 5; k++) s.lathe(k % 2 ? "paint_" : "orange", wx + 0.1 + k * 0.8, 6.2 - k * 0.1, wv, [[0, 0.55 - k * 0.07], [0.8, 0.48 - k * 0.07]], { axis: "x", sides: 8 });
    colliders.addCircle(wx, Z(wv), 0.2);

    const built = s.meshes(a.id, scene, { ...mats, bush: once(mats, "bush", () => plainMaterial(scene, "airportBush", rgb(0.1, 0.3, 0.08), { roughness: 0.95 })), paint_: mats.white, lightRed_: once(mats, "bagRed", () => plainMaterial(scene, "airportBagRed", rgb(0.6, 0.06, 0.06), { roughness: 0.6 })) });
    for (const m of Object.values(built)) {
      m.freezeWorldMatrix();
      meshes.push(m);
    }
    nearCasters.push({ meshes: ["white", "steel", "glass"].map((k) => built[k]), box: [tx - 120, Math.min(Z(40), Z(140)), tx + 110, Math.max(Z(40), Z(140))] });
    a.ground = ground + UP;
  });
  return { meshes, nearCasters, lampSpots, walkSpots };
}

function once(o, key, f) {
  return (o[key] ??= f());
}
