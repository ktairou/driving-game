import { drawNavMap } from "../map.js";
import { drawLane, drawTurn } from "../navGuide.js";

// The sat nav on the dashboard of the downloaded vehicles (cabin.js draws it
// into its centre screen a few times a second). Every vehicle has its own:
// the make sets the kind of screen (a wide one in a German saloon, a round
// one in a Mini, a stuck-on box in a car from the eighties...) and its
// colour, and each model then gets its own touches (which side the map is,
// how far it's zoomed, a slightly different shade), so no two are alike.
// All drawn in code; the map is the minimap's own picture and route.

const FONT = "-apple-system, 'Segoe UI', Helvetica, Arial, sans-serif";
const MONO = "Menlo, Consolas, 'Courier New', monospace";
const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const COMPASS_LONG = ["North", "North-east", "East", "South-east", "South", "South-west", "West", "North-west"];

// Kinds of screen: its size (times the kit's usual screen width), its shape
// (width over height) and its picture's size in pixels. `pixels`: drawn
// blocky, like an old screen.
export const STYLES = {
  classic: { scale: 1, aspect: 1.6, w: 256, h: 160 },
  wide: { scale: 1.3, aspect: 2.4, w: 384, h: 160 },
  luxury: { scale: 1.22, aspect: 2.1, w: 336, h: 160 },
  sport: { scale: 1, aspect: 1.8, w: 288, h: 160 },
  tablet: { scale: 1.25, aspect: 1.6, w: 320, h: 200 },
  rugged: { scale: 1, aspect: 1.5, w: 240, h: 160 },
  round: { scale: 0.78, aspect: 1, w: 192, h: 192 },
  retro: { scale: 0.72, aspect: 4 / 3, w: 128, h: 96, pixels: true },
  portable: { scale: 0.8, aspect: 1.45, w: 232, h: 160 },
  early: { scale: 0.86, aspect: 4 / 3, w: 216, h: 162 },
  fleet: { scale: 1.05, aspect: 1.6, w: 256, h: 160 },
};

// Each make: its kind of screen and its colour.
const MAKES = {
  Ferrari: ["sport", "#ff2d1f"],
  Lamborghini: ["sport", "#f5c400"],
  Pagani: ["luxury", "#c9a66b"],
  McLaren: ["sport", "#ff7b00"],
  Koenigsegg: ["sport", "#d9dde2"],
  Bugatti: ["luxury", "#4f8dff"],
  Porsche: ["wide", "#e0102a"],
  BMW: ["wide", "#3d8cff"],
  "Mercedes-AMG": ["luxury", "#19d3c5"],
  Audi: ["wide", "#ff2a38"],
  Volkswagen: ["classic", "#3fa0ff"],
  "Aston Martin": ["luxury", "#3fc493"],
  Bentley: ["luxury", "#e0b66a"],
  Mini: ["round", "#ff6b3d"],
  Nissan: ["sport", "#e8353a"],
  Toyota: ["classic", "#ff4a36"],
  Subaru: ["classic", "#4d83ff"],
  Ford: ["wide", "#3f8fff"],
  Chevrolet: ["wide", "#f2b600"],
  Dodge: ["wide", "#ff3d2e"],
  Honda: ["classic", "#ff3a3a"],
  Mazda: ["classic", "#d23a4a"],
  Mitsubishi: ["classic", "#ff4040"],
  Fiat: ["classic", "#ff5a5a"],
  Jaguar: ["luxury", "#9fc0ff"],
  "Alfa Romeo": ["classic", "#d9302f"],
  "Land Rover": ["rugged", "#a5c84a"],
  Lexus: ["sport", "#86b6ff"],
  Tesla: ["tablet", "#3e6ae1"],
};

// The everyday and service vehicles, by id: kind of screen, colour, and (for
// the service ones) the word on the screen.
const OTHERS = {
  sedan: ["classic", "#4aa3ff"],
  hatchback: ["classic", "#3ddc84"],
  compact: ["round", "#ffa21a"],
  coupe: ["sport", "#ff4d6d"],
  sport: ["sport", "#ffd000"],
  wagon: ["classic", "#b48cff"],
  minivan: ["tablet", "#16b8a6"],
  suv: ["wide", "#5ab0ff"],
  offroad: ["rugged", "#f0a020"],
  pickup: ["rugged", "#e07030"],
  taxi: ["fleet", "#ffd000", "TAXI"],
  police: ["fleet", "#3a74ff", "POLICE"],
  ambulance: ["fleet", "#38d870", "AMBULANCE"],
  postvan: ["fleet", "#ff2a2a", "POST"],
  worktruck: ["fleet", "#ff8a00", "ROAD WORKS"],
  towtruck: ["fleet", "#ffb000", "RECOVERY"],
  citybus: ["fleet", "#19a2ff", "CITY BUS"],
  schoolbus: ["fleet", "#ffc400", "SCHOOL BUS"],
  firetruck: ["fleet", "#ff3b1f", "FIRE"],
  bintruck: ["fleet", "#3cc35a", "WASTE"],
};

const FLAT = new Set(["retro", "early"]);

// A small, steady number from a word (so each model's touches never change).
function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

// A colour made lighter (k > 0, towards white) or darker (k < 0).
function shadeHex(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v) => Math.round(k >= 0 ? v + (255 - v) * k : v * (1 + k));
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(f);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}
const rgba = (hex, a) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

// The sat nav for a garage entry: { style, w, h, scale, aspect, pixels,
// accent, label, flip (map on the right), zoom, northUp, light }.
export function satnavDesign(entry) {
  const id = entry?.id ?? "car";
  const h = hash(id);
  let style;
  let accent;
  let label = null;
  if (entry?.real) {
    [style, accent] = MAKES[entry.brand] ?? ["classic", "#4aa3ff"];
    // Older cars never had one built in: a stuck-on one (the oldest a little
    // green screen), or the first built-in kind around the year 2000.
    if (entry.year < 1975) style = "retro";
    else if (entry.year < 1995) style = "portable";
    else if (entry.year < 2006 && style !== "rugged") style = "early";
    if (entry.class === "SUV/Truck") style = "rugged";
    // Two cars of one make: never quite the same shade.
    accent = shadeHex(accent, ((h >> 8) % 5) * 0.07 - 0.1);
  } else [style, accent, label] = OTHERS[id] ?? ["classic", "#4aa3ff"];
  const S = STYLES[style];
  return {
    style,
    ...S,
    accent,
    label,
    flip: (h & 1) === 1,
    zoom: 1.35 + ((h >> 1) % 4) * 0.2,
    northUp: style === "rugged" || style === "retro" ? (h >> 4) % 2 === 0 : false,
    light: style === "tablet" ? (h >> 5) % 3 !== 0 : false,
  };
}

// ---------- Pieces ----------

function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

// The map in a shape (`path` draws it), with you at (ax, ay) inside it.
function mapIn(c, info, d, path, ax, ay, zoom = d.zoom, route = d.accent) {
  c.save();
  c.beginPath();
  path();
  c.clip();
  c.fillStyle = "#1d4e6b";
  c.fillRect(0, 0, d.w, d.h);
  // (The newer ones show it from behind the car, as it is; the older ones flat.)
  const tilted = info.view && !d.northUp && !FLAT.has(d.style);
  const st = info.map?.state;
  if (tilted && st) {
    const w = 2 * Math.max(ax, d.w - ax);
    info.view.draw(c, { x: ax - w / 2, y: 0, w, h: d.h }, { at: st, route: st.route, progress: st.progress, next: info.nav?.next, metres: info.nav?.metres, destination: st.destination, night: info.night, speed: info.pace, names: d.h >= 160 });
  } else if (info.map) drawNavMap(c, info.map, { cx: ax, cy: ay, zoom, northUp: d.northUp, route });
  if (info.nav && !d.pixels) turnBox(c, d, info, ax);
  c.restore();
  if (!tilted) arrow(c, ax, ay, Math.max(7, d.h * 0.055), d.northUp ? info.heading : 0, d.style === "tablet" ? "#ffffff" : d.accent);
}

// The next turn, over the top of the map: its arrow and how far, and the
// lanes to be in.
function turnBox(c, d, info, ax) {
  const { next, lanes } = info.nav;
  const y = d.style === "round" ? 42 : d.style === "early" ? 26 : d.style === "luxury" || d.style === "rugged" ? 22 : 13;
  c.font = `700 17px ${FONT}`;
  const w = c.measureText(info.turnText).width + 46;
  roundRect(c, ax - w / 2, y, w, lanes ? 48 : 30, 8);
  c.fillStyle = "rgba(9, 92, 58, 0.95)";
  c.fill();
  drawTurn(c, next, ax - w / 2 + 18, y + 15, 25);
  c.textBaseline = "middle";
  text(c, info.turnText, ax - w / 2 + 35, y + 16, 17, "#ffffff", { weight: 700 });
  c.textBaseline = "alphabetic";
  lanes?.forEach((l, i) => drawLane(c, l, ax + (i - lanes.length / 2) * 18, y + 29, 18, 16));
}

// You: a pointed arrow, outlined so it shows on any map.
function arrow(c, x, y, s, turn, colour) {
  c.save();
  c.translate(x, y);
  c.rotate(turn);
  c.beginPath();
  c.moveTo(0, -s * 1.2);
  c.lineTo(s * 0.85, s);
  c.lineTo(0, s * 0.45);
  c.lineTo(-s * 0.85, s);
  c.closePath();
  c.fillStyle = colour;
  c.fill();
  c.lineWidth = 2;
  c.strokeStyle = "#ffffff";
  c.stroke();
  c.restore();
}

// A round speed limit sign (red ring), or nothing where there's no limit.
function limitSign(c, x, y, r, limit) {
  if (!Number.isFinite(limit)) return;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fillStyle = "#ffffff";
  c.fill();
  c.lineWidth = r * 0.22;
  c.strokeStyle = "#d8231c";
  c.stroke();
  c.fillStyle = "#111111";
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.font = `700 ${Math.round(r * (limit >= 100 ? 0.78 : 0.95))}px ${FONT}`;
  c.fillText(String(limit), x, y + 1);
  c.textBaseline = "alphabetic";
}

function text(c, s, x, y, size, colour, { weight = 600, align = "left", font = FONT, spacing = 0, italic = false } = {}) {
  c.font = `${italic ? "italic " : ""}${weight} ${size}px ${font}`;
  c.fillStyle = colour;
  c.textAlign = align;
  if (spacing && "letterSpacing" in c) c.letterSpacing = `${spacing}px`;
  c.fillText(s, x, y);
  if (spacing && "letterSpacing" in c) c.letterSpacing = "0px";
}

// Where you're going, in a line: "Paris · 3.2 km", or the way you face.
function goingText(info) {
  return info.dest ? `${info.dest.dist} · ${info.dest.name}` : `Heading ${COMPASS_LONG[info.dir].toLowerCase()}`;
}

// Cuts a line of text to fit `w` pixels.
function fit(c, s, w) {
  if (c.measureText(s).width <= w) return s;
  while (s.length > 1 && c.measureText(`${s}…`).width > w) s = s.slice(0, -1);
  return `${s}…`;
}

// ---------- The kinds of screen ----------

const DRAW = {
  // A dark screen: the map in a rounded box, the time and the way you face beside it.
  classic(c, d, info) {
    const W = d.w;
    const H = d.h;
    c.fillStyle = "#06090d";
    c.fillRect(0, 0, W, H);
    const mw = W * 0.6;
    const mx = d.flip ? W - mw - 8 : 8;
    mapIn(c, info, d, () => roundRect(c, mx, 8, mw, H - 16, 12), mx + mw / 2, H * 0.62);
    const tx = d.flip ? (W - mw - 8) / 2 : mx + mw + (W - mw - 8) / 2;
    text(c, info.clock, tx, 50, 30, "#eef3f7", { align: "center" });
    text(c, COMPASS[info.dir], tx, 80, 18, d.accent, { align: "center", weight: 700 });
    limitSign(c, tx, 112, 16, info.limit);
    c.font = `600 12px ${FONT}`;
    text(c, fit(c, info.dest ? info.dest.dist : `${info.speed} ${info.unit}`, W - mw - 20), tx, 148, 12, "#9fb0bf", { align: "center" });
  },

  // Wide and low: a big map, then your speed, the time and where you're going.
  wide(c, d, info) {
    const W = d.w;
    const H = d.h;
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#15181d");
    g.addColorStop(1, "#08090b");
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    const mw = W * 0.6;
    const mx = d.flip ? W - mw - 6 : 6;
    mapIn(c, info, d, () => roundRect(c, mx, 6, mw, H - 12, 10), mx + mw / 2, H * 0.64);
    const px = d.flip ? 14 : mx + mw + 14;
    const pw = W - mw - 34;
    text(c, info.clock, px, 34, 22, "#c9d3dc");
    text(c, String(info.speed), px, 94, 50, "#ffffff", { weight: 700 });
    c.font = `700 50px ${FONT}`;
    text(c, info.unit, px + c.measureText(String(info.speed)).width + 6, 94, 15, d.accent, { weight: 700 });
    limitSign(c, px + pw - 18, 28, 17, info.limit);
    // Where you're going, in a chip.
    c.font = `600 14px ${FONT}`;
    const s = fit(c, goingText(info), pw - 16);
    roundRect(c, px - 4, H - 44, pw + 4, 30, 15);
    c.fillStyle = rgba(d.accent, 0.2);
    c.fill();
    text(c, s, px + 8, H - 24, 14, shadeHex(d.accent, 0.35));
  },

  // Black glass: a round map ringed in the car's colour, a thin clock, words spaced out.
  luxury(c, d, info) {
    const W = d.w;
    const H = d.h;
    c.fillStyle = "#030304";
    c.fillRect(0, 0, W, H);
    const r = H / 2 - 12;
    const cx = d.flip ? W - r - 22 : r + 22;
    const cy = H / 2;
    mapIn(c, info, d, () => {
      c.beginPath();
      c.arc(cx, cy, r, 0, Math.PI * 2);
    }, cx, cy + r * 0.25);
    c.beginPath();
    c.arc(cx, cy, r + 4, 0, Math.PI * 2);
    c.lineWidth = 2;
    c.strokeStyle = d.accent;
    c.stroke();
    const tx = d.flip ? (W - 2 * r - 44) / 2 + 4 : 2 * r + 44 + (W - 2 * r - 44) / 2 - 4;
    text(c, info.clock, tx, 66, 40, "#f4f1ea", { weight: 300, align: "center" });
    // A short divider between the lines, in the car's colour.
    c.fillStyle = d.accent;
    c.fillRect(tx - 22, 82, 44, 1.5);
    text(c, COMPASS_LONG[info.dir].toUpperCase(), tx, 106, 12, "#bdb7aa", { weight: 500, align: "center", spacing: 3 });
    c.font = `500 13px ${FONT}`;
    text(c, fit(c, info.dest ? `${info.dest.name}  ${info.dest.dist}` : `${info.speed} ${info.unit}`, W - 2 * r - 60), tx, 136, 13, d.accent, { weight: 500, align: "center" });
  },

  // Carbon black and sharp corners: a cut-cornered map, a big slanted speed.
  sport(c, d, info) {
    const W = d.w;
    const H = d.h;
    c.fillStyle = "#0b0b0c";
    c.fillRect(0, 0, W, H);
    // Carbon weave.
    for (let y = 0; y < H; y += 6) {
      for (let x = (y / 6) % 2 ? 0 : 6; x < W; x += 12) {
        c.fillStyle = "#111113";
        c.fillRect(x, y, 6, 6);
      }
    }
    const mw = W * 0.56;
    const mx = d.flip ? W - mw - 8 : 8;
    const k = 18;
    const cut = () => {
      c.beginPath();
      c.moveTo(mx + k, 8);
      c.lineTo(mx + mw, 8);
      c.lineTo(mx + mw, H - 8 - k);
      c.lineTo(mx + mw - k, H - 8);
      c.lineTo(mx, H - 8);
      c.lineTo(mx, 8 + k);
      c.closePath();
    };
    mapIn(c, info, d, cut, mx + mw / 2, H * 0.62);
    cut();
    c.lineWidth = 2;
    c.strokeStyle = d.accent;
    c.stroke();
    const px = d.flip ? 16 : mx + mw + 16;
    const pw = W - mw - 40;
    text(c, info.clock, px + pw, 28, 16, "#9a9ea4", { align: "right" });
    text(c, String(info.speed), px + pw, 98, 58, d.accent, { weight: 800, align: "right", italic: true });
    text(c, info.unit.toUpperCase(), px + pw, 118, 13, "#c7cbd0", { weight: 700, align: "right", spacing: 2 });
    c.font = `600 12px ${FONT}`;
    text(c, fit(c, info.dest ? info.dest.dist : COMPASS[info.dir], pw), px, 148, 12, "#e6e8ea");
    limitSign(c, px + 15, 30, 14, info.limit);
  },

  // A big tablet: the map fills it, with floating cards on top.
  tablet(c, d, info) {
    const W = d.w;
    const H = d.h;
    const light = d.light && info.night < 0.5;
    const card = light ? "rgba(255,255,255,0.94)" : "rgba(22,26,31,0.92)";
    const ink = light ? "#16191d" : "#eef1f4";
    const soft = light ? "#5d6670" : "#a3adb8";
    mapIn(c, info, d, () => c.rect(0, 0, W, H), d.flip ? W * 0.38 : W * 0.62, H * 0.6, d.zoom + 0.3);
    // Top: speed and limit.
    const cx = d.flip ? W - 92 : 10;
    roundRect(c, cx, 10, 82, 62, 12);
    c.fillStyle = card;
    c.fill();
    text(c, String(info.speed), cx + 41, 46, 30, ink, { weight: 700, align: "center" });
    text(c, info.unit, cx + 41, 64, 11, soft, { align: "center" });
    limitSign(c, cx + 41, 98, 16, info.limit);
    // Bottom: the time, the charge or fuel, and where you're going.
    roundRect(c, 10, H - 48, W - 20, 38, 12);
    c.fillStyle = card;
    c.fill();
    text(c, info.clock, 24, H - 23, 17, ink, { weight: 700 });
    text(c, `${Math.round(info.fuel * 100)}%`, 84, H - 23, 15, info.fuel < 0.15 ? "#ff8a1a" : d.accent, { weight: 700 });
    c.font = `600 14px ${FONT}`;
    text(c, fit(c, info.dest ? `${info.dest.name} · ${info.dest.dist}` : "Where to?", W - 160), W - 24, H - 23, 14, info.dest ? ink : soft, { align: "right" });
  },

  // For going off road: a round map inside a compass ring, the heading in degrees.
  rugged(c, d, info) {
    const W = d.w;
    const H = d.h;
    c.fillStyle = "#0f120b";
    c.fillRect(0, 0, W, H);
    const r = H / 2 - 18;
    const cx = d.flip ? W - r - 22 : r + 22;
    const cy = H / 2;
    mapIn(c, info, d, () => {
      c.beginPath();
      c.arc(cx, cy, r, 0, Math.PI * 2);
    }, cx, cy, d.zoom - 0.2);
    // The compass ring: ticks every 30°, N in the car's colour.
    const north = d.northUp ? 0 : -info.heading;
    c.strokeStyle = "#5b6448";
    c.lineWidth = 2;
    c.beginPath();
    c.arc(cx, cy, r + 2, 0, Math.PI * 2);
    c.stroke();
    for (let k = 0; k < 12; k++) {
      const a = north + (k * Math.PI) / 6 - Math.PI / 2;
      const r0 = r + (k % 3 ? 5 : 3);
      c.beginPath();
      c.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      c.lineTo(cx + Math.cos(a) * (r + 12), cy + Math.sin(a) * (r + 12));
      c.strokeStyle = k === 0 ? d.accent : "#8d9874";
      c.lineWidth = k % 3 ? 1.5 : 2.5;
      c.stroke();
    }
    const px = d.flip ? 12 : 2 * r + 50;
    const deg = Math.round(((info.heading * 180) / Math.PI + 360) % 360);
    text(c, `${String(deg).padStart(3, "0")}°`, px, 46, 30, d.accent, { weight: 700, font: MONO });
    text(c, COMPASS[info.dir], px, 70, 16, "#d6dcc4", { weight: 700 });
    text(c, `Alt ${Math.round(info.alt)} m`, px, 96, 13, "#a6ae92");
    text(c, info.clock, px, 120, 13, "#a6ae92");
    c.font = `600 12px ${FONT}`;
    if (info.dest) text(c, fit(c, info.dest.dist, W - 2 * r - 60), px, 146, 12, "#e7ecd6");
  },

  // A round screen: the map fills a circle, the time across its foot.
  round(c, d, info) {
    const W = d.w;
    const H = d.h;
    c.fillStyle = "#020203";
    c.fillRect(0, 0, W, H);
    const r = W / 2 - 6;
    mapIn(c, info, d, () => {
      c.beginPath();
      c.arc(W / 2, H / 2, r, 0, Math.PI * 2);
    }, W / 2, H * 0.55);
    c.beginPath();
    c.arc(W / 2, H / 2, r, 0, Math.PI * 2);
    c.lineWidth = 5;
    c.strokeStyle = d.accent;
    c.stroke();
    // The time on a dark band across the bottom of the circle.
    c.save();
    c.beginPath();
    c.arc(W / 2, H / 2, r - 3, 0, Math.PI * 2);
    c.clip();
    c.fillStyle = "rgba(5,6,8,0.82)";
    c.fillRect(0, H - 52, W, 52);
    c.restore();
    text(c, info.clock, W / 2, H - 22, 22, "#ffffff", { weight: 700, align: "center" });
    if (!info.nav) text(c, info.dest ? info.dest.dist : COMPASS[info.dir], W / 2, 34, 14, "#ffffff", { weight: 700, align: "center" });
  },

  // An old green screen with big square pixels.
  retro(c, d, info) {
    const W = d.w;
    const H = d.h;
    c.fillStyle = "#081208";
    c.fillRect(0, 0, W, H);
    mapIn(c, info, d, () => c.rect(2, 2, W - 4, H - 22), W / 2, (H - 20) * 0.6, d.zoom - 0.3, "#ffffff");
    // Everything in green: the map's colours, then the screen's own glow.
    c.save();
    c.fillStyle = "#808080";
    c.globalCompositeOperation = "saturation";
    c.fillRect(0, 0, W, H);
    c.globalCompositeOperation = "multiply";
    c.fillStyle = "#6cff6c";
    c.fillRect(0, 0, W, H);
    c.restore();
    // Scan lines.
    c.fillStyle = "rgba(0,0,0,0.25)";
    for (let y = 0; y < H; y += 2) c.fillRect(0, y, W, 1);
    c.fillStyle = "#0a160a";
    c.fillRect(0, H - 19, W, 19);
    text(c, info.clock, 6, H - 5, 13, "#7dff7d", { weight: 700, font: MONO });
    text(c, info.dest ? info.dest.dist : COMPASS[info.dir], W - 6, H - 5, 13, "#7dff7d", { weight: 700, font: MONO, align: "right" });
  },

  // A box stuck on the dash: a grey plastic case round a small colour map.
  portable(c, d, info) {
    const W = d.w;
    const H = d.h;
    c.fillStyle = "#020203";
    c.fillRect(0, 0, W, H);
    roundRect(c, 2, 2, W - 4, H - 4, 16);
    c.fillStyle = "#2b2d31";
    c.fill();
    roundRect(c, 4, 4, W - 8, H - 8, 14);
    c.lineWidth = 1.5;
    c.strokeStyle = "#45484e";
    c.stroke();
    const sx = 14;
    const sy = 12;
    const sw = W - 28;
    const sh = H - 38;
    mapIn(c, info, d, () => c.rect(sx, sy, sw, sh), sx + sw / 2, sy + sh * 0.64);
    // The bar along the bottom of its screen.
    c.fillStyle = "rgba(8,10,14,0.78)";
    c.fillRect(sx, sy + sh - 24, sw, 24);
    text(c, info.dest ? info.dest.dist : COMPASS[info.dir], sx + 8, sy + sh - 7, 15, "#ffffff", { weight: 700 });
    text(c, info.clock, sx + sw - 8, sy + sh - 7, 15, "#ffffff", { weight: 700, align: "right" });
    // Its maker's word on the case, and a power light.
    text(c, "NAVI", W / 2, H - 9, 11, "#a3a7ae", { weight: 800, align: "center", spacing: 3 });
    c.beginPath();
    c.arc(W - 18, H - 13, 3, 0, Math.PI * 2);
    c.fillStyle = d.accent;
    c.fill();
  },

  // The first built-in ones: deep blue, amber writing and buttons along the bottom.
  early(c, d, info) {
    const W = d.w;
    const H = d.h;
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#0c2148");
    g.addColorStop(1, "#173c7a");
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    const mw = W - 16;
    const mh = H - 54;
    mapIn(c, info, d, () => c.rect(8, 22, mw, mh), 8 + mw / 2, 22 + mh * 0.62);
    // A bevelled frame round the map.
    c.lineWidth = 2;
    c.strokeStyle = "#7fa2d8";
    c.strokeRect(7, 21, mw + 2, mh + 2);
    text(c, info.clock, 8, 16, 13, "#ffb63d", { weight: 700 });
    text(c, info.dest ? info.dest.dist : `${COMPASS[info.dir]}  ${info.speed} ${info.unit}`, W - 8, 16, 13, "#ffb63d", { weight: 700, align: "right" });
    // Three buttons.
    const names = ["MENU", "DEST", "ZOOM"];
    const bw = (W - 16 - 8) / 3;
    names.forEach((n, i) => {
      const x = 8 + i * (bw + 4);
      roundRect(c, x, H - 28, bw, 22, 4);
      const bg = c.createLinearGradient(0, H - 28, 0, H - 6);
      bg.addColorStop(0, "#5a7fc0");
      bg.addColorStop(1, "#24447e");
      c.fillStyle = bg;
      c.fill();
      text(c, n, x + bw / 2, H - 12, 11, "#ffffff", { weight: 700, align: "center" });
    });
  },

  // Service vehicles: the map, a chip with what you drive, and (a taxi) the fare.
  fleet(c, d, info) {
    const W = d.w;
    const H = d.h;
    c.fillStyle = "#0a0c0f";
    c.fillRect(0, 0, W, H);
    const mw = W * 0.58;
    const mx = d.flip ? W - mw - 8 : 8;
    mapIn(c, info, d, () => roundRect(c, mx, 8, mw, H - 16, 8), mx + mw / 2, H * 0.62);
    const px = d.flip ? 10 : mx + mw + 10;
    const pw = W - mw - 28;
    // The chip: a police car's flashes blue and red.
    const chip = d.label === "POLICE" && info.flash ? "#ff3030" : d.accent;
    roundRect(c, px, 10, pw, 26, 6);
    c.fillStyle = chip;
    c.fill();
    c.font = `800 13px ${FONT}`;
    text(c, fit(c, d.label ?? "", pw - 8), px + pw / 2, 28, 13, "#101214", { weight: 800, align: "center" });
    text(c, info.clock, px + pw / 2, 66, 24, "#f1f4f7", { weight: 700, align: "center" });
    if (d.label === "TAXI") {
      text(c, "FARE", px + pw / 2, 92, 10, "#9aa5b1", { weight: 700, align: "center", spacing: 2 });
      text(c, info.fare, px + pw / 2, 118, 24, d.accent, { weight: 800, align: "center", font: MONO });
    } else {
      limitSign(c, px + pw / 2, 100, 17, info.limit);
    }
    c.font = `600 12px ${FONT}`;
    text(c, fit(c, info.dest ? info.dest.dist : COMPASS_LONG[info.dir], pw), px + pw / 2, H - 14, 12, "#b9c3cc", { align: "center" });
  },
};

// Draws a sat nav. `info`: { map (the MiniMap), clock, heading, dir (0-7),
// speed, unit, limit, dest: { name, dist } or null, view (navView.js), nav (the
// next turn: navGuide.js), turnText (how far it is), pace (m/s), fuel (0-1), night (0-1),
// alt (m), fare (text), flash (a police light's beat) }.
export function drawSatnav(c, d, info) {
  c.save();
  c.imageSmoothingEnabled = !d.pixels;
  c.textBaseline = "alphabetic";
  DRAW[d.style](c, d, info);
  c.restore();
}
