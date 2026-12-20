// Keeping the game inside what an iPad allows. Safari closes a page that uses
// too much memory, and says nothing about why, so:
//
// - safe start: each launch leaves a mark that is only wiped once the game has
//   been running for a minute. If the last one died (the mark is still there,
//   or its problem report ends with the graphics dropping out, or with nothing
//   at all), this one starts a step lighter, and keeps to that until you pick
//   a graphics level yourself in Settings.
// - releaseShapes / releasePictures: once a shape or a picture is in graphics
//   memory, the copy in the page's own memory is let go. Those copies are only
//   good for putting the picture back if the graphics chip drops it ("context
//   lost"); the game starts again instead (reloadIfLost).

const KEY = "drivingGame.start";
const ORDER = ["lite", "low", "medium", "high"]; // ("lite": Low, with less of everything)
const SETTLE = 60000; // ms of running before a start counts as good

const read = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
};
let mark = null; // { cap: the heaviest step allowed, pending: the step this start is on }
let why = null; // what ended the last start, if it went wrong
let failed = false;
const write = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(mark));
  } catch {}
};

// What went wrong with the last launch: "memory", "stopped" or null.
function lastEnd(last) {
  const report = read("drivingGameReport"); // (report.js: still the last session's here)
  if (report?.entries?.some((e) => /context lost\)/.test(e.msg))) return "memory";
  // (A mark from the version that could only start over and over.)
  if (last?.pending || last?.build) return "stopped";
  return report && !report.closed && !report.hidden ? "stopped" : null;
}

// The step to start on: `wanted`, or lighter if that went wrong before.
export function safeLevel(wanted) {
  const last = read(KEY);
  const lighter = (a, b) => (ORDER.indexOf(a) < ORDER.indexOf(b) ? a : b);
  let level = last?.cap ? lighter(last.cap, wanted) : wanted;
  why = lastEnd(last);
  if (why) {
    const was = last?.pending ?? level;
    level = lighter(level, ORDER[Math.max(0, ORDER.indexOf(was) - 1)]);
  }
  mark = { cap: level === wanted ? null : level, pending: level };
  write();
  return level;
}
export const lastStartFailed = () => why;
const started = () => {
  if (!mark || failed) return;
  mark.pending = null;
  write();
};
export function startedWell() {
  setTimeout(started, SETTLE);
}
// (Closing it yourself while it loads isn't a failure.)
window.addEventListener("pagehide", started);
// This start has gone wrong: the next one is a step lighter.
export function startFailed() {
  failed = true;
  if (!mark) return;
  mark.pending ??= current;
  write();
}
let current = null;
export const setCurrent = (level) => (current = level);
// You picked a graphics level yourself: try it, whatever happened before.
export function forgetFailures() {
  try {
    localStorage.removeItem(KEY);
  } catch {}
  mark = null;
}

// ---------- Letting go of copies ----------
const PLAIN = (d) => Array.isArray(d);

// Shapes made by the game's own builder (geom.js) that never change: their
// copies go. Any others held as ordinary arrays are packed to half the size.
export function releaseShapes(scene) {
  for (const g of scene.geometries) {
    const buffers = Object.values(g._vertexBuffers ?? {});
    if (g.fixed && !buffers.some((b) => b.isUpdatable())) {
      if (g._indices?.length && g.getTotalVertices() > 600) g.clearCachedData();
      continue;
    }
    for (const b of buffers) if (PLAIN(b._buffer?._data)) b._buffer._data = new Float32Array(b._buffer._data);
    if (PLAIN(g._indices) && g._indices.length) g._indices = g.getTotalVertices() > 65535 ? new Uint32Array(g._indices) : new Uint16Array(g._indices);
  }
}

// Pictures drawn in code once and never again: the drawing's copy goes.
const DRAWN_ONCE = /^(facade_|bigShopFronts|glass_|handSkin|welcome_|mwSign_|worksSigns|roadSigns|eventSigns|airportSigns|hollywoodLetters|(asphalt|gravel|ringKerb|pavers|kerb|carParkTarmac|carParkKerb|trackKerb|trackDrive|airportRunway|airportApron|airportTaxi|airportPavers|homeDrive)Tex$)/;
export function letGo(...pictures) {
  for (const t of pictures) {
    const c = t.getContext().canvas;
    if (c.width > 1) c.width = c.height = 1;
  }
}
export function releasePictures(scene) {
  for (const t of scene.textures) if (DRAWN_ONCE.test(t.name ?? "") && t.getContext && t.isReady()) letGo(t);
}

// The graphics chip dropped everything: start again (but never round and round).
export function reloadIfLost(canvas) {
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    // (In the background, the iPad takes the graphics back as a matter of course.)
    if (!document.hidden) startFailed();
    const again = () => {
      const now = Date.now();
      let recent = [];
      try {
        recent = JSON.parse(sessionStorage.getItem("drivingGame.lost") ?? "[]").filter((t) => now - t < 300000);
        if (recent.length >= 3) {
          document.getElementById("loading").hidden = false;
          document.getElementById("loading-text").textContent = "The iPad ran out of memory. Close the game and any other apps, then open it again.";
          return;
        }
        sessionStorage.setItem("drivingGame.lost", JSON.stringify([...recent, now]));
      } catch {}
      location.reload();
    };
    if (!document.hidden) setTimeout(again, 400);
    else document.addEventListener("visibilitychange", again, { once: true });
  });
}
