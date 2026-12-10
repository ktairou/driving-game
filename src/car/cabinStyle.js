// How the inside of each vehicle looks from the driver's seat (cabin.js builds
// it): the colours of the dashboard, the strip of trim across it, the dials,
// the steering wheel, the heater controls under the screen, the dashcam on the
// windscreen and the soft lights at night. Five kinds, picked from what the
// vehicle is (a supercar, a family car, a limousine, a van or truck, an old
// classic), plus a plain modern one for electric cars.
//
// Colours are linear (as the kit's vertex colours are); `#hex` ones are for
// pictures drawn on a canvas.

const STYLES = {
  // A family car: grey plastics, a silver strip, two round dials.
  everyday: {
    dash: [0.042, 0.043, 0.047],
    lower: [0.075, 0.076, 0.08],
    trim: [0.06, 0.06, 0.065],
    strip: { kind: "metal", colour: [0.2, 0.21, 0.23] },
    stitch: null,
    dials: "round",
    wheel: { rim: [0.022, 0.022, 0.025], spoke: [0.2, 0.2, 0.22], mark: [0.5, 0.48, 0.44], thick: 0.032, size: 1, spokes: 3 },
    knob: [0.03, 0.03, 0.034],
    knobRing: [0.25, 0.26, 0.28],
    controls: "keys",
    dashcam: "wedge",
    ambient: null,
  },
  // Supercars, hypercars, sports and hot hatches: black everywhere, a carbon
  // strip, stitching and lights in the car's own colour, one big rev dial.
  sport: {
    dash: [0.018, 0.018, 0.02],
    lower: [0.028, 0.028, 0.031],
    trim: [0.035, 0.035, 0.038],
    strip: { kind: "carbon", colour: [0.035, 0.036, 0.04] },
    stitch: "accent",
    dials: "sport",
    wheel: { rim: [0.016, 0.016, 0.018], spoke: [0.06, 0.06, 0.065], mark: "accent", thick: 0.038, size: 0.95, spokes: 3 },
    knob: [0.02, 0.02, 0.022],
    knobRing: "accent",
    controls: "toggles",
    dashcam: "round",
    ambient: "accent",
  },
  // Luxury cars: a tan leather lower dash, a wood strip, a wide digital
  // display, chrome knobs and a warm glow at night.
  luxury: {
    dash: [0.03, 0.024, 0.02],
    lower: [0.3, 0.17, 0.08],
    trim: [0.24, 0.135, 0.065],
    strip: { kind: "wood", colour: [0.17, 0.065, 0.022] },
    stitch: [0.55, 0.48, 0.36],
    dials: "digital",
    wheel: { rim: [0.035, 0.022, 0.015], spoke: [0.32, 0.32, 0.34], mark: [0.55, 0.48, 0.36], thick: 0.034, size: 1, spokes: 4 },
    knob: [0.45, 0.46, 0.48],
    knobRing: [0.7, 0.71, 0.74],
    controls: "keys",
    dashcam: "box",
    ambient: "#ffb066",
  },
  // Vans, trucks, buses and off-roaders: tough grey plastics, chunky knobs
  // and buttons, big clear dials.
  utility: {
    dash: [0.055, 0.057, 0.06],
    lower: [0.085, 0.086, 0.09],
    trim: [0.075, 0.075, 0.08],
    strip: { kind: "plain", colour: [0.11, 0.11, 0.12] },
    stitch: null,
    dials: "big",
    wheel: { rim: [0.025, 0.025, 0.028], spoke: [0.12, 0.12, 0.13], mark: [0.3, 0.3, 0.3], thick: 0.04, size: 1.05, spokes: 2 },
    knob: [0.03, 0.03, 0.033],
    knobRing: [0.6, 0.32, 0.05],
    controls: "chunky",
    dashcam: "box",
    ambient: null,
  },
  // Old cars: a wooden dash strip, cream dials with chrome rims, a thin wooden
  // wheel rim, toggle switches and a stuck-on dashcam.
  classic: {
    dash: [0.035, 0.025, 0.02],
    lower: [0.05, 0.04, 0.032],
    trim: [0.05, 0.04, 0.032],
    strip: { kind: "wood", colour: [0.2, 0.08, 0.028] },
    stitch: null,
    dials: "classic",
    wheel: { rim: [0.2, 0.085, 0.03], spoke: [0.5, 0.5, 0.52], mark: [0.2, 0.085, 0.03], thick: 0.022, size: 1.12, spokes: 3 },
    knob: [0.02, 0.02, 0.02],
    knobRing: [0.6, 0.6, 0.62],
    controls: "classic",
    dashcam: "wedge",
    ambient: null,
  },
  // Electric cars: pale and plain, a light wood strip, a glass touch panel and
  // a digital display.
  minimal: {
    dash: [0.05, 0.05, 0.053],
    lower: [0.42, 0.41, 0.39],
    trim: [0.34, 0.33, 0.31],
    strip: { kind: "wood", colour: [0.33, 0.2, 0.1] },
    stitch: null,
    dials: "digital",
    wheel: { rim: [0.02, 0.02, 0.022], spoke: [0.3, 0.3, 0.32], mark: [0.3, 0.3, 0.32], thick: 0.034, size: 0.98, spokes: 2 },
    knob: [0.3, 0.3, 0.32],
    knobRing: [0.55, 0.55, 0.57],
    controls: "touch",
    dashcam: "round",
    ambient: "#9fd4ff",
  },
};

// The bright look (look.js): light, warm cabins like a driving-school
// simulator's, so the cockpit reads clearly on a small screen. The dash top
// stays a little darker than the rest (it sits under the windscreen).
import { BRIGHT } from "../look.js";
const BRIGHT_TRIM = {
  everyday: { dash: [0.11, 0.1, 0.09], lower: [0.52, 0.46, 0.36], trim: [0.36, 0.3, 0.22] },
  sport: { dash: [0.05, 0.05, 0.055], lower: [0.36, 0.17, 0.07], trim: [0.12, 0.12, 0.13] },
  luxury: { dash: [0.14, 0.08, 0.045], lower: [0.58, 0.46, 0.3], trim: [0.36, 0.18, 0.075] },
  utility: { dash: [0.12, 0.12, 0.12], lower: [0.36, 0.34, 0.31], trim: [0.26, 0.25, 0.23] },
  classic: { dash: [0.17, 0.08, 0.035], lower: [0.52, 0.42, 0.28], trim: [0.32, 0.15, 0.055] },
  minimal: { dash: [0.36, 0.35, 0.33], lower: [0.62, 0.6, 0.56], trim: [0.44, 0.43, 0.41] },
};
if (BRIGHT) for (const [k, v] of Object.entries(BRIGHT_TRIM)) Object.assign(STYLES[k], v);
// The roof lining (cabin.js).
export const LINING = BRIGHT ? [0.46, 0.43, 0.38] : [0.13, 0.125, 0.118];

const SPORT = new Set(["Supercar", "Hypercar", "Sports", "JDM", "Muscle", "Hot hatch"]);
const LUXURY_MAKES = new Set(["Bentley", "Lexus", "Rolls-Royce"]);

const OTHERS = {
  sedan: "everyday",
  hatchback: "minimal",
  compact: "everyday",
  coupe: "sport",
  sport: "sport",
  wagon: "everyday",
  minivan: "minimal",
  suv: "luxury",
  offroad: "utility",
  pickup: "utility",
  taxi: "everyday",
  police: "sport",
};

// A colour from "#rrggbb", made linear for the kit.
export function linear(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => (v / 255) ** 2.2);
}

// The inside for a garage entry. `accent`: the car's own colour (its sat
// nav's), for the sporty touches. Returns the style with every colour filled
// in, plus `accentHex` for the pictures.
export function cabinStyle(entry, accent = "#4aa3ff") {
  let kind;
  if (entry?.real) {
    if (entry.class === "Classic" || entry.year < 1985) kind = "classic";
    else if (entry.class === "SUV/Truck") kind = "utility";
    else if (entry.class === "Luxury") kind = "luxury";
    else if (entry.class === "EV" || entry.electric) kind = "minimal";
    else if (SPORT.has(entry.class)) kind = "sport";
    else if (LUXURY_MAKES.has(entry.brand)) kind = "luxury";
    else kind = "everyday";
  } else kind = OTHERS[entry?.id] ?? (entry?.kind === "car" ? "everyday" : "utility");
  const S = STYLES[kind];
  const acc = linear(accent);
  const fill = (v) => (v === "accent" ? acc : v);
  const style = {
    ...S,
    kind,
    stitch: fill(S.stitch),
    knobRing: fill(S.knobRing),
    wheel: { ...S.wheel, mark: fill(S.wheel.mark) },
    ambient: S.ambient === "accent" ? linear(accent) : S.ambient ? linear(S.ambient) : null,
    accentHex: accent,
  };
  // Older family and sporty cars keep plain round dials; the newest everyday
  // ones have a screen instead.
  if (entry?.real && kind === "sport" && entry.year < 2000) style.dials = "round";
  if (entry?.real && kind === "everyday" && entry.year >= 2018) style.dials = "digital";
  if (entry?.real && kind === "luxury" && entry.year < 2012) style.dials = "round";
  return style;
}
