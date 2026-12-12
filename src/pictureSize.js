import { loadSettings, startingLevel } from "./quality.js";
import { safeLevel } from "./memory.js";

// The graphics level this launch starts on, worked out before anything is
// drawn, and how big the pictures drawn in code are for it.
export const START_LEVEL = safeLevel(startingLevel(loadSettings()));
export const PICTURES = { low: 0.5, medium: 1, high: 1 }[START_LEVEL];
export const SKY_SIZE = START_LEVEL === "low" ? 256 : 512;
export const SKIN_SIZE = START_LEVEL === "high" ? 1024 : 512;
