// Keeping the game inside what an iPad allows. Safari closes a page that uses
// too much memory, and says nothing about why, so:
//
// - safe start: each launch leaves a mark that is only wiped once the game has
//   been running for a minute. If the last one died (the mark is still there,
//   or its problem report ends with the graphics dropping out, or with nothing
//   at all), this one starts a step lighter, and keeps to that until you pick
//   a graphics level yourself in Settings.
// - liveSurface: before anything is loaded, makes sure the iPad has really
//   given the game something to draw on, and makes a new one if not.
// - releaseShapes / releasePictures: once a shape or a picture is in graphics
//   memory, the copy in the page's own memory is let go. Those copies are only
//   good for putting the picture back if the graphics chip drops it ("context
//   lost"); the game starts again instead (reloadIfLost).
import { report, EARLY, early, opened } from "./report.js";

const KEY = "drivingGame.start";
// Marks older than this are dropped once. Until December 2026 every black-screen
// start (the drawing taken away at opening, see liveSurface) was counted as
// "out of memory", which walked an iPad down to the lightest graphics for nothing.
const MARK = 2;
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
  const told = read("drivingGameReport"); // (report.js: still the last session's here)
  // (Taken away as the page opened: that wasn't memory. The time is for records from before that had its own words.)
  if (told?.entries?.some((e) => /context lost\)/.test(e.msg) && e.t - told.startedAt > EARLY)) return "memory";
  // (A mark from the version that could only start over and over.)
  if (last?.pending || last?.build) return "stopped";
  return told && !told.closed && !told.hidden ? "stopped" : null;
}

// The step to start on: `wanted`, or lighter if that went wrong before.
export function safeLevel(wanted) {
  const saved = read(KEY);
  const last = saved?.v === MARK ? saved : null;
  const lighter = (a, b) => (ORDER.indexOf(a) < ORDER.indexOf(b) ? a : b);
  let level = last?.cap ? lighter(last.cap, wanted) : wanted;
  why = lastEnd(last);
  if (why) {
    const was = last?.pending ?? level;
    level = lighter(level, ORDER[Math.max(0, ORDER.indexOf(was) - 1)]);
  }
  mark = { v: MARK, cap: level === wanted ? null : level, pending: level };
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

// ---------- When the drawing is taken away ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const recent = (key) => {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? "[]").filter((t) => Date.now() - t < 300000);
  } catch {
    return [];
  }
};
const stamp = (key) => {
  try {
    sessionStorage.setItem(key, JSON.stringify([...recent(key), Date.now()]));
  } catch {}
};
// `stuck`: words that stay (not a moment's wait), with a button under them
// for the problem report, as Settings can't be reached from here.
const tell = (text, stuck = false) => {
  document.getElementById("loading").hidden = false;
  document.getElementById("loading-text").textContent = text;
  let btn = document.getElementById("loading-report");
  if (!btn && stuck) {
    btn = document.createElement("button");
    btn.id = "loading-report";
    btn.className = "secondary loading-report";
    btn.textContent = "Problem report";
    const box = document.createElement("pre");
    box.className = "loading-report-text";
    box.hidden = true;
    btn.addEventListener("click", () => {
      box.hidden = !box.hidden;
      btn.textContent = box.hidden ? "Problem report" : "Hide the report";
      if (!box.hidden) box.textContent = report.text();
    });
    document.getElementById("loading-text").after(btn, box);
  }
  if (btn) btn.hidden = !stuck;
};

// A drawing surface that is alive. An iPad has handed the game one and taken it
// back in the same moment (on coming back to the game, and straight after the
// game started itself again). Everything then loaded into nothing, and the game
// ran with its buttons over a black picture. So, before anything is loaded: make
// the surface (make(canvas) gives the engine), give it half a second, and if it
// has gone, make a new canvas and try again, a little later each time. If none
// will stay, the page starts again (twice at most), and after that it keeps
// trying for as long as the game is open, with words on the loading screen.
// None of this counts against the graphics level: nothing is in memory yet.
const TRIES = [400, 900, 1800, 3000, 4000]; // ms before each new try (and every 4 s after those)
const DEAD = "drivingGame.dead"; // when the page last started again for want of a surface
export async function liveSurface(canvas, make) {
  for (let n = 0; ; n++) {
    let engine = null;
    let lost = false;
    let why = "taken away as it was made";
    const onLost = (e) => {
      e.preventDefault();
      lost = true;
    };
    canvas.addEventListener("webglcontextlost", onLost);
    try {
      engine = make(canvas, n);
    } catch (err) {
      why = `it couldn't be made (${String(err?.message ?? err).slice(0, 80)})`;
    }
    const dead = () => lost || !engine._gl || engine._gl.isContextLost();
    for (let i = 0; engine && i < 5 && !dead(); i++) await sleep(100);
    if (engine && !dead()) {
      canvas.removeEventListener("webglcontextlost", onLost);
      if (n) report.add("info", `The drawing came alive on try ${n + 1} (asked way ${(n % 2) + 1})`);
      opened();
      return { canvas, engine };
    }
    if (n < TRIES.length || n % 10 === 0) report.add("error", `No drawing at opening (try ${n + 1}): ${why}`);
    try {
      engine?.dispose();
    } catch {}
    if (n === TRIES.length - 1 && recent(DEAD).length < 2) {
      // (Starting the page again has cured it before, where waiting didn't.)
      stamp(DEAD);
      report.add("info", "Starting the page again for a drawing");
      location.reload();
      return new Promise(() => {});
    }
    tell(n < TRIES.length - 1 ? "Waking up the graphics…" : "The iPad isn't letting the game draw yet. Still trying… If this stays, close the game and open it again.", n >= TRIES.length - 1);
    await sleep(TRIES[Math.min(n, TRIES.length - 1)]);
    const next = canvas.cloneNode(false);
    canvas.replaceWith(next);
    canvas = next;
  }
}

// The graphics chip dropped everything while the game was loading or running:
// start again, a little later each time (straight away, the new page has been
// given a dead surface), and not for ever.
const LOST = "drivingGame.lost"; // when the game last started again because of this
const WAITS = [400, 2500, 7000, 30000, 30000, 30000]; // ms before each start
let gone = false;
// Whether that has happened (the loading screen is then never taken away).
export const drawingGone = () => gone;
// How often the game has started itself again in the last five minutes, for the problem report.
export const restarts = () => recent(LOST).length + recent(DEAD).length;
export function drawingLost() {
  if (gone) return;
  gone = true;
  // (In the background, the iPad takes the graphics back as a matter of course.
  // And as the page opens, nothing much is in memory yet.)
  const soon = early();
  if (!document.hidden && !soon) startFailed();
  if (!soon) report.pin();
  const again = () => {
    const before = recent(LOST).length;
    const wait = WAITS[before];
    if (wait === undefined) {
      report.add("error", "Stopped starting again: the drawing keeps being taken away");
      tell(soon ? "The iPad keeps taking the picture away. Close the game, wait a moment, then open it again." : "The iPad ran out of memory. Close the game and any other apps, then open it again.", true);
      return;
    }
    stamp(LOST);
    report.add("info", `Starting again in ${wait / 1000}s (time ${before + 1})`);
    if (wait > 1000) tell("The iPad took the picture away. Starting again…");
    setTimeout(() => location.reload(), wait);
  };
  if (!document.hidden) again();
  else document.addEventListener("visibilitychange", again, { once: true });
}
export function reloadIfLost(canvas) {
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    drawingLost();
  });
}
