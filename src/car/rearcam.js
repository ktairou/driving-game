import { satnavDesign } from "./satnav.js";

// The rear camera's look in each vehicle (parking.js draws it). Like the sat
// nav, the make and age set the kind: a wide screen with lines that bend as
// you steer and a view of the car from above in a German car, fixed yellow
// lines and a "check surroundings" strip in an everyday one, a big
// edge-to-edge picture in a Tesla, a small wide-angle one framed in the
// maker's colour in a supercar, gold lines in a luxury car, a tall wide view
// in an off-roader, and in a car older than cameras a cheap stuck-on one,
// small, grainy and a little green. Within a kind, each make has its own
// way of doing it (line colours, whether they bend, the words, the sensor
// picture, the frame tinted with its colour), and each model its own
// touches (frame size, line width, which side the sensor picture is), so no
// two vehicles have quite the same one.
//
// For each kind:
//   width: the frame's width (px, at most 40% of the screen); aspect: its
//   shape; radius, border (px) and frameColour: the frame (the corners hide
//   the picture's only while radius <= 3.4 x border);
//   view: the picture in pixels; blocky: drawn with big square pixels;
//   fov: how wide it sees (radians); high: how high on the back (times the
//   vehicle's height); tilt: how far it looks down; tint: the picture's colour;
//   grain: old-camera noise over it;
//   lines: the guide lines' colours to 1 m, 2 m and 3 m; lineWidth (m);
//   bend: whether they bend as you steer; dashed; centre: a line down the
//   middle (for a tow bar); marks: the short marks inwards at each metre;
//   sensor: "bars", "arcs", "above" (a bigger view of the car from above) or
//   "leds" (three lights); label: the word on the picture; font: its kind;
//   strip: a line of words across the bottom of the picture.

const RED = "#ff3b30";
const AMBER = "#ffcc00";
const GREEN = "#34d26a";
const WHITE = "#f2f5f8";

export const KINDS = {
  german: { width: 340, aspect: 16 / 9, radius: 10, border: 3, frameColour: "#0b0e12", view: [384, 216], fov: 1.3, high: 0.55, tilt: 0.42, tint: [1, 1, 1], lines: [RED, WHITE, WHITE], lineWidth: 0.06, bend: true, marks: true, sensor: "above", font: "sans" },
  everyday: { width: 300, aspect: 16 / 9, radius: 12, border: 4, frameColour: "#14171b", view: [384, 216], fov: 1.25, high: 0.55, tilt: 0.42, tint: [1, 1, 1], lines: [RED, AMBER, AMBER], lineWidth: 0.08, bend: false, marks: true, sensor: "bars", font: "sans", strip: "Check surroundings for safety" },
  early: { width: 250, aspect: 4 / 3, radius: 8, border: 5, frameColour: "#1b1d20", view: [256, 192], fov: 1.3, high: 0.5, tilt: 0.45, tint: [0.97, 0.97, 1.02], lines: [RED, AMBER, GREEN], lineWidth: 0.09, bend: false, marks: true, sensor: "bars", label: "REAR", font: "sans" },
  tesla: { width: 430, aspect: 2, radius: 6, border: 2, frameColour: "#000000", view: [400, 200], fov: 1.45, high: 0.6, tilt: 0.38, tint: [1, 1, 1], lines: ["#3e6ae1", "#3e6ae1", "#8fb0ff"], lineWidth: 0.05, bend: true, marks: false, sensor: "arcs", font: "sans" },
  super: { width: 260, aspect: 2.2, radius: 10, border: 3, frameColour: null, view: [396, 180], fov: 1.55, high: 0.6, tilt: 0.36, tint: [1, 1, 1], lines: [null, WHITE, WHITE], lineWidth: 0.05, bend: true, marks: false, sensor: "arcs", label: "R", font: "italic" },
  luxury: { width: 330, aspect: 16 / 9, radius: 13, border: 4, frameColour: "#1a1611", view: [384, 216], fov: 1.25, high: 0.55, tilt: 0.42, tint: [1.02, 1, 0.97], lines: ["#e0b66a", "#c9a66b", "#c9a66b"], lineWidth: 0.045, bend: true, marks: true, sensor: "above", label: "REAR VIEW", font: "serif" },
  rugged: { width: 300, aspect: 4 / 3, radius: 6, border: 5, frameColour: "#202319", view: [288, 216], fov: 1.6, high: 0.62, tilt: 0.5, tint: [1, 1, 1], lines: [RED, "#ff8c1a", GREEN], lineWidth: 0.09, bend: true, centre: true, marks: true, sensor: "bars", label: "REAR · WIDE", font: "sans" },
  aftermarket: { width: 210, aspect: 4 / 3, radius: 3, border: 6, frameColour: "#121212", view: [160, 120], blocky: true, fov: 1.75, high: 0.5, tilt: 0.5, tint: [0.82, 1.05, 0.82], grain: true, lines: [RED, AMBER, GREEN], lineWidth: 0.11, bend: false, dashed: true, marks: true, sensor: "leds", label: "CAM1", font: "mono" },
  fleet: { width: 300, aspect: 16 / 9, radius: 4, border: 4, frameColour: "#16191d", view: [384, 216], fov: 1.4, high: 0.6, tilt: 0.45, tint: [1, 1, 1], lines: [RED, AMBER, GREEN], lineWidth: 0.08, bend: false, marks: true, sensor: "bars", label: "REAR", font: "sans" },
};

const GERMAN = new Set(["BMW", "Mercedes-AMG", "Audi", "Porsche", "Volkswagen"]);
const LUXURY = new Set(["Bentley", "Aston Martin", "Jaguar"]);
const SUPER = new Set(["Ferrari", "Lamborghini", "McLaren", "Koenigsegg", "Pagani", "Bugatti"]);
// The game's own vehicles, by id.
const OTHERS = { "gt-red": "tesla", coupe: "super", sport: "super", suv: "rugged", offroad: "rugged", pickup: "rugged" };
const SERVICE = new Set(["taxi", "police", "ambulance", "postvan", "worktruck", "towtruck", "citybus", "schoolbus", "firetruck", "bintruck"]);

// A small, steady number from a word (so each model's touches never change).
function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

function kindOf(entry) {
  const id = entry?.id ?? "car";
  if (!entry?.real) return SERVICE.has(id) ? "fleet" : (OTHERS[id] ?? "everyday");
  // Cars from before rear cameras: a stuck-on one; the first built-in kind
  // (small and plain) until about 2007.
  if (entry.year < 1995) return "aftermarket";
  if (entry.brand === "Tesla") return "tesla";
  if (entry.class === "SUV/Truck") return "rugged";
  if (SUPER.has(entry.brand) || entry.class === "Hypercar" || entry.class === "Supercar") return "super";
  if (entry.year < 2007) return "early";
  if (GERMAN.has(entry.brand)) return "german";
  if (LUXURY.has(entry.brand)) return "luxury";
  return "everyday";
}

// A colour part way (t) towards another, both "#rrggbb".
function mix(a, b, t) {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (n, s) => (n >> s) & 255;
  const c = [16, 8, 0].map((s) => Math.round(ch(pa, s) + (ch(pb, s) - ch(pa, s)) * t));
  return `#${((1 << 24) | (c[0] << 16) | (c[1] << 8) | c[2]).toString(16).slice(1)}`;
}

// What a make may choose within a kind (picked by the make), and the words
// a model may have on its picture (picked by the model).
const PALETTES = [
  [RED, AMBER, AMBER],
  [RED, AMBER, GREEN],
  [RED, WHITE, WHITE],
];
const STRIPS = ["Check surroundings for safety", "Check surroundings directly", "Always check around the vehicle"];
const LABELS = {
  everyday: [null, "R", "REAR CAMERA"],
  early: ["REAR", "REAR VIEW", null],
  german: [null, "R"],
  tesla: [null],
  super: ["R"],
  luxury: ["REAR VIEW", "REVERSE"],
  rugged: ["REAR · WIDE", "WIDE VIEW", "REAR"],
  aftermarket: ["CAM1", "CAM 2", "AV1", "REAR CAM"],
};
// The everyday makes, each its own way (the plain cars are picked as above):
// line colours, whether they bend, the sensor picture, the words along the
// bottom, and its colour (for those the sat nav has none of its own for).
const EVERYDAY = {
  Renault: { lines: [RED, AMBER, AMBER], bend: true, sensor: "arcs", strip: 0, colour: "#ffcc33" },
  Vauxhall: { lines: [RED, AMBER, GREEN], bend: false, sensor: "bars", strip: 1, colour: "#e2231a" },
  Mini: { lines: [RED, WHITE, WHITE], bend: true, sensor: "arcs", strip: 2 },
  Nissan: { lines: [RED, AMBER, AMBER], bend: false, sensor: "bars", strip: 0 },
  Chevrolet: { lines: [RED, AMBER, GREEN], bend: true, sensor: "arcs", strip: 2 },
  Dodge: { lines: [RED, WHITE, WHITE], bend: false, sensor: "bars", strip: 1 },
};
// The stuck-on kind's picture: greenish, bluish or yellowish.
const TINTS = [
  [0.82, 1.05, 0.82],
  [0.86, 0.93, 1.08],
  [1.06, 0.98, 0.82],
];

export function rearcamDesign(entry) {
  const id = entry?.id ?? "car";
  const h = hash(`rear:${id}`); // (this model)
  const mh = hash(`make:${entry?.brand ?? id}`); // (its make)
  const kind = kindOf(entry);
  const K = KINDS[kind];
  // The maker's colour (the same as its sat nav's).
  const nav = satnavDesign(entry);
  const own = kind === "everyday" ? EVERYDAY[entry?.brand] : null;
  const accent = own?.colour ?? nav.accent;
  const d = { kind, ...K, accent };
  // The make's way of doing it.
  if (kind === "everyday" || kind === "early" || kind === "fleet") {
    d.lines = PALETTES[mh % 3];
    d.sensor = ["bars", "arcs"][(mh >>> 6) & 1];
  }
  if (kind === "everyday") {
    d.bend = ((mh >>> 2) & 1) === 1;
    d.strip = STRIPS[(mh >>> 3) % 3];
    if (own) Object.assign(d, { lines: own.lines, bend: own.bend, sensor: own.sensor, strip: STRIPS[own.strip] });
  }
  if (kind === "rugged") d.sensor = ["bars", "arcs"][(mh >>> 6) & 1];
  if (kind === "german") d.lines = [RED, mix(WHITE, accent, 0.35), mix(WHITE, accent, 0.35)];
  if (kind === "tesla") d.lines = [accent, accent, mix(accent, WHITE, 0.45)];
  if (kind === "aftermarket") {
    d.tint = TINTS[(h >>> 7) % 3];
    d.dashed = ((h >>> 11) & 1) === 0;
  }
  // The model's touches.
  const labels = LABELS[kind];
  d.label = kind === "fleet" ? (nav.label ?? "REAR") : labels ? labels[(h >>> 5) % labels.length] : (K.label ?? null);
  d.width = Math.round(K.width * (0.92 + ((h >>> 3) % 5) * 0.04));
  d.lineWidth = +(K.lineWidth * [0.85, 1, 1.15][(h >>> 13) % 3]).toFixed(3);
  d.sensorLeft = (h & 1) === 1;
  d.frameColour = K.frameColour ? mix(K.frameColour, accent, 0.22) : accent;
  d.lines = d.lines.map((c) => c ?? accent);
  return d;
}
