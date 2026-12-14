import { HDRCubeTexture } from "@babylonjs/core";
import { report } from "./report.js";

// Loads a sky: the picture behind everything, which also lights everything.
// The graphics chip blurs it into softer and softer copies as it loads, for
// dull and shiny things to reflect. If that goes wrong (seen as a nearly black
// game on an iPad's first open, we think), every surface it lights turns black
// while the game runs on. So each sky is read back and checked, and loaded
// afresh if it's no good.

const TRIES = 3;
const FAINT = 0.01; // every copy of a good sky has something far brighter than this in it
const UNREAD = -12345;

const had = new Set(); // the skies asked for before

// What's wrong with a sky's picture: null if it's good (or can't be read).
export function skyFault(tex) {
  const it = tex?.getInternalTexture?.();
  if (!it) return "missing";
  const engine = tex.getScene().getEngine();
  const size = it.width;
  const buffer = new Float32Array(size * size * 4);
  try {
    for (let level = 0; size >> level > 0; level++) {
      const w = size >> level;
      const dots = buffer.subarray(0, w * w * 4);
      let most = 0;
      for (let face = 0; face < 6; face++) {
        dots[0] = UNREAD;
        engine._readTexturePixelsSync(it, w, w, face, level, dots, level === 0 && face === 0);
        if (dots[0] === UNREAD) return null; // (this device won't say)
        for (let i = 0; i < dots.length; i++) {
          if (i % 4 === 3) continue; // (see-through-ness: not used)
          const v = dots[i];
          if (!Number.isFinite(v)) return `not a number (copy ${level}, side ${face})`;
          if (v > most) most = v;
        }
      }
      if (most < FAINT) return `empty (copy ${level})`;
    }
  } catch (err) {
    report.add("warn", `Couldn't check the sky: ${err?.message ?? err}`);
  }
  return null;
}

async function load(scene, url, size, soften) {
  // Asked for again: at an address of its own, or Babylon hands back the
  // picture it already has. (The file itself comes from the browser's store.)
  const again = had.has(url);
  had.add(url);
  const address = again ? URL.createObjectURL(await (await fetch(url)).blob()) : url;
  try {
    return await new Promise((resolve, reject) => {
      const t = new HDRCubeTexture(address, scene, size, false, true, false, soften, () => resolve(t), (m, err) => reject(new Error(`${url} ${m ?? ""} ${err?.message ?? ""}`)));
    });
  } finally {
    if (again) URL.revokeObjectURL(address);
  }
}

export async function loadSky(scene, url, size) {
  const name = url.split("/").pop();
  for (let n = 1; n <= TRIES; n++) {
    const tex = await load(scene, url, size, true);
    const fault = skyFault(tex);
    if (!fault) {
      if (n > 1) report.add("info", `Sky ${name} is good on try ${n}`);
      return tex;
    }
    report.add("error", `Sky ${name} came out wrong: ${fault} (try ${n})`);
    tex.dispose();
    await new Promise((r) => setTimeout(r, 150 * n));
  }
  // As it is, without the chip's work on it: shinier than it should be, but there.
  report.add("error", `Sky ${name}: using it unblurred`);
  return load(scene, url, size, false);
}
