import { isTouchDevice, loadSettings, startingLevel } from "./quality.js";
import { safeLevel, setCurrent } from "./memory.js";

// The graphics level this launch starts on, worked out before anything is
// drawn, and how big the pictures drawn in code and the skies are for it.
const STEP = safeLevel(startingLevel(loadSettings()));
setCurrent(STEP);
export const LITE = STEP === "lite"; // Low, with less of everything (memory.js)
export const START_LEVEL = LITE ? "low" : STEP;
export const TOUCH = isTouchDevice();
export const PICTURES = { lite: 0.25, low: 0.5, medium: 1, high: 1 }[STEP];
export const SKY_SIZE = { lite: 128, low: 256, medium: 512, high: 512 }[STEP];
export const DARK_SKY_SIZE = Math.min(SKY_SIZE, TOUCH ? 256 : 512); // the sunset and night ones
export const SKIN_SIZE = { lite: 256, low: 512, medium: 512, high: 1024 }[STEP];
