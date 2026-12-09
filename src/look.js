// The game's look: "bright" (sunny colours, soft shadows, clean surfaces, in
// the style of mobile driving simulators) or "real" (the photographic look it
// had before). Bright unless the page's address ends in ?look=real, to compare.
const real = typeof location !== "undefined" && new URLSearchParams(location.search).get("look") === "real";
export const BRIGHT = !real;

// How each part of the look differs between the two.
export const LOOK = BRIGHT
  ? {
      toneMapping: "neutral", // keeps colours strong where ACES dulls them
      exposure: 1.0,
      contrast: 1.0,
      saturation: 28,
      vignette: false,
      // Light from the sky and its reflections (fills the shadows), times the old amount.
      envGain: 1.55,
      // How dark shadows are: 0 = black, 1 = none.
      shadowLight: 0.38,
      // A bluer sky photo.
      skyTint: [0.84, 0.95, 1.18],
      // Bad weather keeps at least this share of a sunny day's light.
      weatherFloor: { sun: 0.4, env: 0.72 },
      // Its haze and clouds are this much lighter.
      weatherHaze: 1.25,
      // Grass colour, times the old; and how much of the dirt verge by roads shows.
      grassTint: [0.82, 1.22, 0.62],
      verge: 0.2,
      // Smooth tarmac without cracks or patches.
      cleanRoads: true,
    }
  : {
      toneMapping: "aces",
      exposure: 1.05,
      contrast: 1.12,
      saturation: 6,
      vignette: true,
      envGain: 1,
      shadowLight: 0,
      skyTint: [1, 1, 1],
      weatherFloor: { sun: 0, env: 0 },
      weatherHaze: 1,
      grassTint: [1, 1, 1],
      verge: 0.85,
      cleanRoads: false,
    };
