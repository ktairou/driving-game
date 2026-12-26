import { ISLANDS, TOWNS, SEA_LEVEL, WORLD_SCALE } from "./world/layout.js";
import { clamp } from "./noise.js";

// World bounds shown on the map (metres) and map resolution.
const X0 = -2650 * WORLD_SCALE;
const X1 = 2650 * WORLD_SCALE;
const Z0 = -2650 * WORLD_SCALE;
const Z1 = 950 * WORLD_SCALE;
const MPP = 5; // metres per map pixel

// Landmarks come first (they get labels on the big map); then every town.
// More landmarks are added by the game as it sets them up.
export const PLACES = [
  ...ISLANDS.flatMap((isl) => isl.landmarks.filter((lm) => lm.name).map((lm) => ({ name: lm.name, country: isl.name, x: lm.x, z: lm.z, landmark: true, sea: !!lm.sea }))),
  { name: "Red Bridge", country: "USA", x: -1250 * WORLD_SCALE, z: -24 * WORLD_SCALE, landmark: true },
  ...TOWNS.map((t) => ({ name: t.name, country: ISLANDS.find((i) => i.id === t.island).name, x: t.cx, z: t.cz })),
];

const toPx = (x, z) => [(x - X0) / MPP, (Z1 - z) / MPP];

// Fuel stations, shown as small pump badges on both maps.
let FUEL = [];
export function setFuelStations(list) {
  FUEL = list;
}

function drawFuelBadge(c, x, y, r) {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fillStyle = "#0d5f63";
  c.fill();
  c.lineWidth = r * 0.22;
  c.strokeStyle = "#ffffff";
  c.stroke();
  // A tiny pump.
  c.fillStyle = "#ffffff";
  c.fillRect(x - r * 0.38, y - r * 0.45, r * 0.5, r * 0.9);
  c.fillRect(x + r * 0.12, y - r * 0.2, r * 0.3, r * 0.12);
}
// The big shops (bigShops.js), shown as small shopping bags.
let SHOPS = [];
export function setBigShops(list) {
  SHOPS = list;
}

// The zoos (zoos.js): a paw each.
let ZOOS = [];
export function setZoos(list) {
  ZOOS = list;
}

function drawZooBadge(c, x, y, r) {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fillStyle = "#2c7a45";
  c.fill();
  c.lineWidth = r * 0.22;
  c.strokeStyle = "#ffffff";
  c.stroke();
  c.fillStyle = "#ffffff";
  for (const [a, b, q] of [[0, 0.25, 0.34], [-0.48, -0.08, 0.16], [-0.18, -0.4, 0.17], [0.18, -0.4, 0.17], [0.48, -0.08, 0.16]]) {
    c.beginPath();
    c.arc(x + a * r, y + b * r, q * r, 0, Math.PI * 2);
    c.fill();
  }
}

// The funfairs and car shows (eventGrounds.js): a star each.
let EVENTS = [];
export function setEvents(list) {
  EVENTS = list;
}

function drawEventBadge(c, x, y, r) {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fillStyle = "#7a35b8";
  c.fill();
  c.lineWidth = r * 0.22;
  c.strokeStyle = "#ffffff";
  c.stroke();
  c.fillStyle = "#ffd84a";
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const q = r * (i % 2 ? 0.3 : 0.7);
    c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  c.closePath();
  c.fill();
}

function drawShopBadge(c, x, y, r) {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fillStyle = "#c2367f";
  c.fill();
  c.lineWidth = r * 0.22;
  c.strokeStyle = "#ffffff";
  c.stroke();
  // The bag, and its handle.
  c.fillStyle = "#ffffff";
  c.fillRect(x - r * 0.42, y - r * 0.15, r * 0.84, r * 0.68);
  c.beginPath();
  c.arc(x, y - r * 0.15, r * 0.25, Math.PI, 0);
  c.lineWidth = r * 0.14;
  c.stroke();
}
// Drag strips and street race start gates, shown as small chequered badges
// on both maps (each has mapX, mapZ); speed traps as small camera badges
// (the towns' speed cameras smaller still).
let RACES = [];
export function setDragStrips(list) {
  RACES = list;
}
let STREET = [];
export function setStreetRaces(list) {
  STREET = list;
}
let TRAPS = [];
export function setSpeedTraps(list) {
  TRAPS = list;
}

function drawTrapBadge(c, x, y, r) {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fillStyle = "#f2b01e";
  c.fill();
  c.lineWidth = r * 0.22;
  c.strokeStyle = "#15181c";
  c.stroke();
  // A tiny camera.
  c.fillStyle = "#15181c";
  c.fillRect(x - r * 0.5, y - r * 0.28, r * 0.75, r * 0.56);
  c.beginPath();
  c.moveTo(x + r * 0.25, y);
  c.lineTo(x + r * 0.58, y - r * 0.26);
  c.lineTo(x + r * 0.58, y + r * 0.26);
  c.closePath();
  c.fill();
}

function drawRaceBadge(c, x, y, r) {
  c.save();
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fillStyle = "#ffffff";
  c.fill();
  c.clip();
  // Three by three squares, black on white.
  const q = (r * 2) / 3;
  c.fillStyle = "#15181c";
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if ((i + j) % 2 === 0) c.fillRect(x - r + i * q, y - r + j * q, q, q);
  c.restore();
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.lineWidth = r * 0.22;
  c.strokeStyle = "#15181c";
  c.stroke();
}
const toWorld = (px, py) => [X0 + px * MPP, Z1 - py * MPP];

// Paints the whole world once: sea, beaches, hills (with shading), towns, roads.
export function renderMapImage(world, parks = [], withLand = true) {
  const w = Math.round((X1 - X0) / MPP);
  const h = Math.round((Z1 - Z0) / MPP);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  const img = ctx.createImageData(w, h);
  const heights = new Float32Array(w * h);
  const climate = new Uint8Array(w * h);
  for (let py = 0; py < h; py++) {
    for (let px = 0; px < w; px++) {
      const [x, z] = toWorld(px + 0.5, py + 0.5);
      const isl = world.islandAt(x, z);
      heights[py * w + px] = isl ? isl.getHeight(x, z) : -24;
      climate[py * w + px] = isl && isl.def.climate === "desert" ? 1 : 0;
    }
  }
  const mix = (a, b, t) => a + (b - a) * t;
  for (let py = 0; py < h; py++) {
    for (let px = 0; px < w; px++) {
      const i = py * w + px;
      const hh = heights[i];
      let c;
      if (hh < SEA_LEVEL) {
        const t = clamp(-hh / 18, 0, 1);
        c = [mix(76, 22, t), mix(150, 78, t), mix(170, 112, t)];
      } else if (hh < 2.6) c = [222, 205, 160];
      else if (climate[i]) c = [mix(220, 196, clamp(hh / 30, 0, 1)), mix(196, 168, clamp(hh / 30, 0, 1)), mix(140, 112, clamp(hh / 30, 0, 1))];
      else {
        const t = clamp((hh - 3) / 70, 0, 1);
        c = [mix(108, 140, t), mix(152, 140, t), mix(86, 104, t)];
      }
      // Hill shading from the north-west.
      if (hh >= SEA_LEVEL) {
        const e = heights[Math.max(0, i - 1)] - heights[Math.min(w * h - 1, i + 1)];
        const n = heights[Math.max(0, i - w)] - heights[Math.min(w * h - 1, i + w)];
        const shade = clamp(1 + (e + n) * 0.06, 0.7, 1.25);
        c = c.map((v) => v * shade);
      }
      img.data[i * 4] = c[0];
      img.data[i * 4 + 1] = c[1];
      img.data[i * 4 + 2] = c[2];
      img.data[i * 4 + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Towns
  ctx.fillStyle = "rgba(120, 112, 104, 0.55)";
  for (const t of TOWNS) {
    const [ax, ay] = toPx(t.cx - t.hx, t.cz + t.hz);
    ctx.fillRect(ax, ay, (t.hx * 2) / MPP, (t.hz * 2) / MPP);
  }
  // Parks, in green over their town.
  ctx.fillStyle = "rgba(86, 150, 70, 0.95)";
  for (const p of parks) {
    const [ax, ay] = toPx(p.x0, p.z1);
    ctx.fillRect(ax, ay, (p.x1 - p.x0) / MPP, (p.z1 - p.z0) / MPP);
  }
  // (The land without its roads, half the size: the sat nav draws its own
  // roads on it, navView.js.)
  const land = withLand && document.createElement("canvas");
  if (land) {
    land.width = w >> 1;
    land.height = h >> 1;
    land.getContext("2d").drawImage(canvas, 0, 0, land.width, land.height);
    canvas.land = { image: land, x0: X0, z1: Z1, mpp: MPP * 2 };
  }
  // The forests with a track through them, and the track.
  for (const t of world.forests ?? []) {
    ctx.fillStyle = "rgba(52, 104, 48, 0.5)";
    for (const p of t.line) {
      const [px, py] = toPx(p.x, p.z);
      ctx.beginPath();
      ctx.arc(px, py, 34 / MPP, 0, 7);
      if (p === t.line[0] || t.line.indexOf(p) % 12 === 0) ctx.fill();
    }
    ctx.beginPath();
    t.line.forEach((p, k) => (k ? ctx.lineTo(...toPx(p.x, p.z)) : ctx.moveTo(...toPx(p.x, p.z))));
    ctx.setLineDash([5, 3]);
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = "#e3c088";
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // The thin country lanes, and the towns' alleys.
  const thin = (points, colour, width) => {
    ctx.beginPath();
    points.forEach(([x, z], k) => (k ? ctx.lineTo(...toPx(x, z)) : ctx.moveTo(...toPx(x, z))));
    ctx.lineWidth = width;
    ctx.strokeStyle = colour;
    ctx.stroke();
  };
  for (const [colour, width] of [["rgba(60, 60, 60, 0.8)", 3.6], ["#f1ead8", 2]]) {
    for (const l of world.lanes ?? []) thin(l.line.map((p) => [p.x, p.z]), colour, width);
    for (const a of world.alleys ?? []) thin([[a.x, a.z0], [a.x, a.z1]], colour, width * 0.8);
  }
  // Roads: dark edge, light middle.
  const drawRoad = (road, width, colour) => {
    ctx.beginPath();
    // (Not through a roundabout's island: roundabouts.js.)
    road.points.forEach(([x, z], k) => {
      if (road.gone?.[k]) return;
      const [px, py] = toPx(x, z);
      if (k === 0 || road.gone?.[k - 1]) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    if (road.closed && !road.gone) ctx.closePath();
    else if (road.closed && !road.gone[0] && !road.gone[road.count - 1]) ctx.lineTo(...toPx(...road.points[0]));
    ctx.lineWidth = width;
    ctx.strokeStyle = colour;
    ctx.lineJoin = "round";
    ctx.stroke();
  };
  const ordinary = world.network.roads.filter((r) => !r.slip);
  for (const r of ordinary) drawRoad(r, 7, "#3b3f45");
  for (const r of ordinary) drawRoad(r, 3.5, r.closed ? "#f4f1e8" : "#ffe08a");
  // Britain's A roads: green, their numbers written on by each map.
  const numbered = ordinary.filter((r) => r.ref);
  for (const r of numbered) drawRoad(r, 8, "#12482b");
  for (const r of numbered) drawRoad(r, 4.5, "#3fb06c");
  NUMBERS.length = 0;
  for (const r of numbered) {
    const times = Math.max(1, Math.round(r.length / 1300));
    for (let k = 0; k < times; k++) {
      const [x, z] = r.points[Math.floor(((k + 0.5) / times) * r.count)];
      NUMBERS.push({ x, z, ref: r.ref });
    }
  }
  // Motorways: wide and blue (and their slip roads, narrower).
  for (const r of world.network.roads) if (r.slip) drawRoad(r, 6, "#16326e");
  for (const r of world.network.roads) if (r.slip) drawRoad(r, 3, "#4f8ef7");
  for (const r of world.network.roads) if (r.motorway) drawRoad(r, 11, "#16326e");
  for (const r of world.network.roads) if (r.motorway) drawRoad(r, 6.5, "#4f8ef7");
  // Drag strips: wide and dark.
  for (const r of world.network.roads) if (r.strip) drawRoad(r, 6, "#24282d");
  // (The country names aren't in the picture: each map writes them on
  // itself, the right way up however it's turned. See drawCountryNames.)
  return canvas;
}

// The A roads' numbers, where they go on the maps: worked out by renderMapImage.
const NUMBERS = [];

// One number on its green board, `s` high, its middle at (x, y).
export function drawRoadNumber(c, ref, x, y, s) {
  c.font = `700 ${s * 0.82}px -apple-system, Segoe UI, sans-serif`;
  c.textAlign = "center";
  c.textBaseline = "middle";
  const w = c.measureText(ref).width + s * 0.5;
  c.fillStyle = "#ffffff";
  c.fillRect(x - w / 2 - s * 0.08, y - s * 0.58, w + s * 0.16, s * 1.16);
  c.fillStyle = "#00683a";
  c.fillRect(x - w / 2, y - s / 2, w, s);
  c.fillStyle = "#ffd21e";
  c.fillText(ref, x, y + s * 0.05);
}

// All of them, on a map drawn in map pixels, turned by `turn` as the country
// names are.
function drawRoadNumbers(c, turn = 0, s = 9) {
  for (const { x, z, ref } of NUMBERS) {
    const [px, py] = toPx(x, z);
    c.save();
    c.translate(px, py);
    if (turn) c.rotate(-turn);
    drawRoadNumber(c, ref, 0, 0, s);
    c.restore();
  }
  c.textBaseline = "alphabetic";
}

// The country names, on a map drawn in map pixels (the context already set up
// for that), turned by `turn` (radians: how far the map is turned, so the
// names can be turned back upright).
function drawCountryNames(c, turn = 0) {
  c.textAlign = "center";
  c.textBaseline = "alphabetic";
  c.font = "bold 34px -apple-system, Segoe UI, sans-serif";
  for (const isl of ISLANDS) {
    const [px, py] = toPx(isl.cx, isl.cz + isl.coast * 0.62);
    c.save();
    c.translate(px, py);
    if (turn) c.rotate(-turn);
    c.lineWidth = 6;
    c.strokeStyle = "rgba(0,0,0,0.45)";
    c.strokeText(isl.name.toUpperCase(), 0, 0);
    c.fillStyle = "#ffffff";
    c.fillText(isl.name.toUpperCase(), 0, 0);
    c.restore();
  }
}

function drawPin(ctx, x, y, colour) {
  ctx.beginPath();
  ctx.arc(x, y - 16, 9, 0, Math.PI * 2);
  ctx.moveTo(x - 7, y - 11);
  ctx.lineTo(x, y);
  ctx.lineTo(x + 7, y - 11);
  ctx.fillStyle = colour;
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = "#fff";
  ctx.stroke();
}

function drawArrow(ctx, x, y, angle, size) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.lineTo(size * 0.7, size * 0.75);
  ctx.lineTo(0, size * 0.35);
  ctx.lineTo(-size * 0.7, size * 0.75);
  ctx.closePath();
  ctx.fillStyle = "#ffcf4a";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#1a1d22";
  ctx.stroke();
  ctx.restore();
}

function drawRoute(ctx, route, from, colour = "#2f8cff", width = 6) {
  if (!route) return;
  ctx.beginPath();
  let started = false;
  for (let i = from; i < route.points.length; i += 2) {
    const p = route.points[i];
    const [px, py] = toPx(p.x, p.z);
    if (!started) {
      ctx.moveTo(px, py);
      started = true;
    } else ctx.lineTo(px, py);
  }
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.stroke();
}

// Small round map in the corner, turned so you always face up.
export class MiniMap {
  constructor(canvas, image) {
    this.canvas = canvas;
    this.image = image;
    this.ctx = canvas.getContext("2d");
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.size = canvas.clientWidth || 150;
    canvas.width = this.size * dpr;
    canvas.height = this.size * dpr;
    this.ctx.scale(dpr, dpr);
    this.timer = 0;
    // Hide and seek (hideSeek.js) zooms it out and adds its own marks:
    // { zoom, marks: [{ x, z, colour, r (metres: a shaded circle) or dot: true }] }.
    this.extra = null;
  }

  draw(dt, x, z, heading, route, progress, destination) {
    // (Kept for the sat navs, which draw the same map their own way.)
    this.state = { x, z, heading, route, progress, destination };
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = 1 / 15;
    const c = this.ctx;
    const s = this.size;
    c.clearRect(0, 0, s, s);
    c.save();
    c.beginPath();
    c.arc(s / 2, s / 2, s / 2 - 1, 0, Math.PI * 2);
    c.clip();
    c.fillStyle = "#1d4e6b";
    c.fillRect(0, 0, s, s);
    const [px, py] = toPx(x, z);
    c.translate(s / 2, s / 2);
    c.rotate(-heading);
    const zoom = this.extra?.zoom ?? 1.7;
    c.scale(zoom, zoom);
    c.translate(-px, -py);
    c.drawImage(this.image, 0, 0);
    drawCountryNames(c, -heading);
    drawRoute(c, route, progress);
    drawRoadNumbers(c, -heading);
    for (const s of FUEL) drawFuelBadge(c, ...toPx(s.x, s.z), 4.5);
    for (const s of SHOPS) drawShopBadge(c, ...toPx(s.x, s.z), 5);
    for (const s of ZOOS) drawZooBadge(c, ...toPx(s.x, s.z), 5);
    for (const s of EVENTS) drawEventBadge(c, ...toPx(s.x, s.z), 5);
    for (const s of RACES) drawRaceBadge(c, ...toPx(s.mapX, s.mapZ), 4.5);
    for (const s of STREET) drawRaceBadge(c, ...toPx(s.mapX, s.mapZ), 4.5);
    for (const t of TRAPS) drawTrapBadge(c, ...toPx(t.mapX, t.mapZ), t.town ? 3 : 4);
    if (destination) {
      const [dx, dy] = toPx(destination.x, destination.z);
      c.beginPath();
      c.arc(dx, dy, 5, 0, Math.PI * 2);
      c.fillStyle = "#e2574c";
      c.fill();
    }
    // (Shaded circles: somewhere about there.)
    for (const m of this.extra?.marks ?? []) {
      if (!m.r) continue;
      const [mx, my] = toPx(m.x, m.z);
      c.beginPath();
      c.arc(mx, my, m.r / MPP, 0, Math.PI * 2);
      c.fillStyle = m.colour;
      c.globalAlpha = 0.35;
      c.fill();
      c.globalAlpha = 1;
      c.lineWidth = 1.5 / zoom;
      c.strokeStyle = m.colour;
      c.stroke();
    }
    c.restore();
    // Dots: right where they are, or at the edge on the way to them (and
    // the same at the edge for a circle that's off the map).
    for (const m of this.extra?.marks ?? []) {
      const dx = ((m.x - x) / MPP) * zoom;
      const dy = (-(m.z - z) / MPP) * zoom;
      const cos = Math.cos(-heading);
      const sin = Math.sin(-heading);
      let sx = dx * cos - dy * sin;
      let sy = dx * sin + dy * cos;
      const d = Math.hypot(sx, sy);
      const edge = s / 2 - 9;
      const out = d > edge;
      if (!m.dot && !out) continue;
      if (out) {
        sx *= edge / d;
        sy *= edge / d;
      }
      c.beginPath();
      c.arc(s / 2 + sx, s / 2 + sy, out ? 3.5 : 5, 0, Math.PI * 2);
      c.fillStyle = m.colour;
      c.fill();
      c.lineWidth = 1.5;
      c.strokeStyle = "#fff";
      c.stroke();
    }
    drawArrow(c, s / 2, s / 2, 0, 9);
    c.beginPath();
    c.arc(s / 2, s / 2, s / 2 - 1.5, 0, Math.PI * 2);
    c.lineWidth = 3;
    c.strokeStyle = "rgba(255,255,255,0.85)";
    c.stroke();
    // North marker
    const nAngle = -heading - Math.PI / 2;
    const nx = s / 2 + Math.cos(nAngle) * (s / 2 - 12);
    const ny = s / 2 + Math.sin(nAngle) * (s / 2 - 12);
    c.font = "bold 12px -apple-system, Segoe UI, sans-serif";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillStyle = "#fff";
    c.fillText("N", nx, ny);
  }
}

// The minimap's map for an older car's sat nav (car/satnav.js): the same
// picture, route and badges, centred at (cx, cy) on the canvas, turned so you
// face up (or north up), `zoom` times the map's own scale, the route in
// `route`'s colour. The caller clips it to its screen's shape.
export function drawNavMap(c, map, { cx, cy, zoom, northUp = false, route = "#2f8cff" }) {
  const st = map.state;
  if (!st) return;
  c.save();
  const [px, py] = toPx(st.x, st.z);
  c.translate(cx, cy);
  if (!northUp) c.rotate(-st.heading);
  c.scale(zoom, zoom);
  c.translate(-px, -py);
  c.drawImage(map.image, 0, 0);
  drawCountryNames(c, northUp ? 0 : -st.heading);
  drawRoute(c, st.route, st.progress, route, 5);
  drawRoadNumbers(c, northUp ? 0 : -st.heading);
  for (const s of FUEL) drawFuelBadge(c, ...toPx(s.x, s.z), 4.5);
  for (const s of SHOPS) drawShopBadge(c, ...toPx(s.x, s.z), 5);
  for (const s of ZOOS) drawZooBadge(c, ...toPx(s.x, s.z), 5);
  for (const s of EVENTS) drawEventBadge(c, ...toPx(s.x, s.z), 5);
  for (const s of RACES) drawRaceBadge(c, ...toPx(s.mapX, s.mapZ), 4.5);
  for (const s of STREET) drawRaceBadge(c, ...toPx(s.mapX, s.mapZ), 4.5);
  if (st.destination) {
    const [dx, dy] = toPx(st.destination.x, st.destination.z);
    c.beginPath();
    c.arc(dx, dy, 5, 0, Math.PI * 2);
    c.fillStyle = "#e2574c";
    c.fill();
  }
  c.restore();
}

// Full-screen map you can drag around, zoom, and tap to pick a destination.
export class BigMap {
  constructor(canvas, image, onPick) {
    this.canvas = canvas;
    this.image = image;
    this.onPick = onPick;
    this.ctx = canvas.getContext("2d");
    this.zoom = 0;
    this.cx = 0;
    this.cy = 0;
    this.player = { x: 0, z: 0, heading: 0 };
    this.route = null;
    this.destination = null;
    let down = null;
    canvas.addEventListener("pointerdown", (e) => {
      down = { x: e.clientX, y: e.clientY, cx: this.cx, cy: this.cy, moved: false };
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!down) return;
      const dx = e.clientX - down.x;
      const dy = e.clientY - down.y;
      if (Math.hypot(dx, dy) > 8) down.moved = true;
      this.cx = down.cx - dx / this.zoom;
      this.cy = down.cy - dy / this.zoom;
      this.draw();
    });
    canvas.addEventListener("pointerup", (e) => {
      if (down && !down.moved) {
        const r = canvas.getBoundingClientRect();
        const px = this.cx + (e.clientX - r.left - r.width / 2) / this.zoom;
        const py = this.cy + (e.clientY - r.top - r.height / 2) / this.zoom;
        const [x, z] = toWorld(px, py);
        this.onPick(x, z);
      }
      down = null;
    });
  }

  open(player) {
    this.player = player;
    const r = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = r.width * dpr;
    this.canvas.height = r.height * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.w = r.width;
    this.h = r.height;
    // Start centred on the player, zoomed so a good chunk of the world shows.
    const fit = Math.min(this.w / this.image.width, this.h / this.image.height);
    this.zoom = Math.max(fit, 0.55);
    [this.cx, this.cy] = toPx(player.x, player.z);
    this.draw();
  }

  zoomBy(f) {
    const fit = Math.min(this.w / this.image.width, this.h / this.image.height);
    this.zoom = clamp(this.zoom * f, fit * 0.9, 3);
    this.draw();
  }

  centreOn(x, z) {
    [this.cx, this.cy] = toPx(x, z);
    this.draw();
  }

  draw() {
    const c = this.ctx;
    c.fillStyle = "#1d4e6b";
    c.fillRect(0, 0, this.w, this.h);
    c.save();
    c.translate(this.w / 2, this.h / 2);
    c.scale(this.zoom, this.zoom);
    c.translate(-this.cx, -this.cy);
    c.drawImage(this.image, 0, 0);
    drawCountryNames(c);
    drawRoute(c, this.route, 0);
    drawRoadNumbers(c, 0, Math.min(16, 13 / this.zoom));
    c.restore();
    const screen = (x, z) => {
      const [px, py] = toPx(x, z);
      return [(px - this.cx) * this.zoom + this.w / 2, (py - this.cy) * this.zoom + this.h / 2];
    };
    // Landmark labels
    c.font = "600 13px -apple-system, Segoe UI, sans-serif";
    c.textAlign = "center";
    for (const p of PLACES.filter((q) => q.landmark)) {
      const [sx, sy] = screen(p.x, p.z);
      c.beginPath();
      c.arc(sx, sy, 6, 0, Math.PI * 2);
      c.fillStyle = "#ffffff";
      c.fill();
      c.lineWidth = 2;
      c.strokeStyle = "#1a1d22";
      c.stroke();
      c.lineWidth = 4;
      c.strokeStyle = "rgba(0,0,0,0.55)";
      c.strokeText(p.name, sx, sy - 12);
      c.fillStyle = "#fff";
      c.fillText(p.name, sx, sy - 12);
    }
    for (const s of FUEL) drawFuelBadge(c, ...screen(s.x, s.z), 9);
    for (const s of SHOPS) {
      const [sx, sy] = screen(s.x, s.z);
      drawShopBadge(c, sx, sy, 10);
      c.lineWidth = 4;
      c.strokeStyle = "rgba(0,0,0,0.55)";
      c.strokeText(s.name, sx, sy - 15);
      c.fillStyle = "#fff";
      c.fillText(s.name, sx, sy - 15);
    }
    for (const s of [...ZOOS, ...EVENTS]) {
      const [sx, sy] = screen(s.x, s.z);
      (s.kind ? drawEventBadge : drawZooBadge)(c, sx, sy, 10);
      c.lineWidth = 4;
      c.strokeStyle = "rgba(0,0,0,0.55)";
      c.strokeText(s.name, sx, sy - 15);
      c.fillStyle = "#fff";
      c.fillText(s.name, sx, sy - 15);
    }
    for (const s of RACES) drawRaceBadge(c, ...screen(s.mapX, s.mapZ), 9);
    for (const s of STREET) drawRaceBadge(c, ...screen(s.mapX, s.mapZ), 9);
    for (const t of TRAPS) drawTrapBadge(c, ...screen(t.mapX, t.mapZ), t.town ? 6 : 8);
    if (this.destination) {
      const [dx, dy] = screen(this.destination.x, this.destination.z);
      drawPin(c, dx, dy, "#e2574c");
    }
    const [sx, sy] = screen(this.player.x, this.player.z);
    drawArrow(c, sx, sy, this.player.heading, 11);
  }
}
