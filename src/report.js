// A record of what goes wrong on this device, for Settings > Problem report:
// errors, warnings, files that didn't load, the graphics chip dropping out
// (a "lost context"), the app going to the background and back, and Auto
// graphics stepping down. On an iPad there's no other way to see them.
// It is kept across restarts, so if Safari reloads the page by itself (it
// does that when it runs short of memory) the last session's record is still
// there. Opening the report also runs a few live checks (can new pictures
// still be drawn, is the map picture blank, what the sky is doing).
//
// Imported first of all, so it's listening before anything else runs.

const KEY = "drivingGameReport";
const MAX = 80; // entries kept per session
const startedAt = Date.now();
const entries = [];
let previous = null; // the last session's record
let provider = null; // () => the game's parts, for the live checks
let saveTimer = null;

const clock = (t) => new Date(t).toTimeString().slice(0, 8);
const since = (t, start = startedAt) => {
  const s = Math.round((t - start) / 1000);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m${String(s % 60).padStart(2, "0")}s`;
};
const short = (v) => {
  const s = v instanceof Error ? `${v.name}: ${v.message}` : typeof v === "string" ? v : (() => { try { return JSON.stringify(v); } catch { return String(v); } })();
  return String(s).replace(/\s+/g, " ").slice(0, 300);
};

function save() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      localStorage.setItem(KEY, JSON.stringify({ startedAt, hidden: document.hidden, savedAt: Date.now(), entries }));
    } catch {}
  }, 800);
}

function add(kind, text) {
  const msg = short(text);
  const now = Date.now();
  // The same message again (they often repeat every frame): count it.
  for (let i = entries.length - 1; i >= Math.max(0, entries.length - 20); i--) {
    if (entries[i].msg === msg && entries[i].kind === kind) {
      entries[i].n++;
      entries[i].last = now;
      save();
      return;
    }
  }
  entries.push({ kind, msg, t: now, last: now, n: 1 });
  if (entries.length > MAX) entries.splice(0, entries.length - MAX);
  save();
}

// --- Listening ------------------------------------------------------------------
try {
  const old = JSON.parse(localStorage.getItem(KEY) ?? "null");
  if (old?.entries) previous = old;
} catch {}

window.addEventListener(
  "error",
  (e) => {
    // A file that didn't load (a picture, a script) comes here too.
    const el = e.target;
    if (el && el !== window && (el.src || el.href)) add("load", `Couldn't load ${el.src || el.href}`);
    else add("error", `${e.message}${e.filename ? ` (${e.filename.split("/").pop()}:${e.lineno})` : ""}`);
  },
  true,
);
window.addEventListener("unhandledrejection", (e) => add("error", e.reason ?? "a promise failed"));
for (const level of ["error", "warn"]) {
  const original = console[level].bind(console);
  console[level] = (...args) => {
    add(level, args.map(short).join(" "));
    original(...args);
  };
}
const saveNow = (closed = false) => {
  try {
    localStorage.setItem(KEY, JSON.stringify({ startedAt, hidden: closed || document.hidden, closed, savedAt: Date.now(), entries }));
  } catch {}
};
document.addEventListener("visibilitychange", () => {
  add("info", document.hidden ? "Went to the background" : "Came back");
  saveNow(); // (at once: the app may be shut before the timer)
});
window.addEventListener("pagehide", () => {
  add("info", "Page closed");
  saveNow(true);
});
const watchCanvas = () => {
  const c = document.getElementById("game");
  if (!c) return;
  c.addEventListener("webglcontextlost", () => add("error", `The graphics chip dropped the game's drawing (${document.hidden ? "in the background" : "WebGL context lost"})`));
  c.addEventListener("webglcontextrestored", () => add("info", "Graphics came back (WebGL context restored)"));
};
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", watchCanvas);
else watchCanvas();

// --- Checks -----------------------------------------------------------------------

// Whether a canvas holds nothing at all (every sampled pixel see-through):
// what Safari leaves when it has no memory left to draw into.
function isBlank(canvas) {
  try {
    const ctx = canvas.getContext("2d");
    if (!ctx) return true;
    const { width: w, height: h } = canvas;
    for (let y = 1; y <= 5; y++) {
      for (let x = 1; x <= 5; x++) {
        if (ctx.getImageData(Math.floor((x * w) / 6), Math.floor((y * h) / 6), 1, 1).data[3] > 0) return false;
      }
    }
    return true;
  } catch {
    return true;
  }
}

// Can a new picture still be drawn? (Safari quietly refuses once its memory
// for pictures is used up.)
function canDraw() {
  try {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const ctx = c.getContext("2d");
    if (!ctx) return false;
    ctx.fillStyle = "#ff0000";
    ctx.fillRect(0, 0, 64, 64);
    const d = ctx.getImageData(32, 32, 1, 1).data;
    return d[0] > 200 && d[3] > 200;
  } catch {
    return false;
  }
}

function gpuName(engine) {
  try {
    const gl = engine._gl;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  } catch {
    return "?";
  }
}

function checks() {
  const out = [];
  const iPad = navigator.maxTouchPoints > 1 && /Macintosh|iPad/.test(navigator.userAgent);
  const os = /OS (\d+)_(\d+)/.exec(navigator.userAgent) ?? /Version\/(\d+)\.(\d+)/.exec(navigator.userAgent);
  out.push(`${iPad ? "iPad" : navigator.platform || "device"}${os ? ` · Safari ${os[1]}.${os[2]}` : ""} · screen ${screen.width}x${screen.height} @${window.devicePixelRatio}x · window ${innerWidth}x${innerHeight}`);
  out.push(`New pictures can be drawn: ${canDraw() ? "yes" : "NO (out of picture memory?)"}`);
  const g = provider?.();
  if (!g) {
    out.push("(The game hasn't finished starting.)");
    return out;
  }
  const { engine, scene, level, settings, preset, pipeline, daynight, mapImage } = g;
  try {
    const gl = engine._gl;
    out.push(`Graphics: ${settings.graphics === "auto" ? `Auto, now ${level}` : level} · drawn at ${engine.getRenderWidth()}x${engine.getRenderHeight()} · MSAA ${pipeline.samples} · glow ${pipeline.bloomEnabled ? "on" : "off"} · ${Math.round(engine.getFps())} fps`);
    out.push(`Chip: ${gpuName(engine)} · WebGL ${engine.webGLVersion} · lost now: ${gl?.isContextLost?.() ? "YES" : "no"}`);
  } catch (err) {
    out.push(`Graphics: ? (${short(err)})`);
  }
  try {
    out.push(`Map picture: ${mapImage ? `${mapImage.width}x${mapImage.height}, ${isBlank(mapImage) ? "BLANK" : "drawn"}` : "missing"}`);
  } catch (err) {
    out.push(`Map picture: ? (${short(err)})`);
  }
  try {
    const dyn = scene.textures.filter((t) => t.getClassName?.() === "DynamicTexture");
    let px = 0;
    const blank = [];
    for (const t of dyn) {
      const c = t.getContext?.()?.canvas;
      if (!c) continue;
      px += c.width * c.height;
      if (isBlank(c)) blank.push(t.name);
    }
    out.push(`Pictures drawn in code: ${dyn.length}, about ${Math.round((px * 4) / 1048576)} MB${blank.length ? ` · blank: ${blank.slice(0, 8).join(", ")}${blank.length > 8 ? ` +${blank.length - 8}` : ""}` : ""}`);
    out.push(`Textures: ${scene.textures.length} · not ready: ${scene.textures.filter((t) => t.isReady && !t.isReady()).length}`);
  } catch (err) {
    out.push(`Pictures: ? (${short(err)})`);
  }
  try {
    const env = scene.environmentTexture;
    const skies = Object.entries(daynight.skies).map(([k, s]) => `${k}${s.box.isEnabled() ? `(shown ${s.box.visibility.toFixed(2)})` : ""}${s.tex.isReady() ? "" : "(not ready)"}`);
    const light = scene.getLightByName("sun");
    out.push(`Sky: ${daynight.clock} (${daynight.phase}) · skies ${skies.join(", ")} · lighting from ${env?.name?.split("/").pop() ?? "none"} ${env?.isReady() ? "ready" : "NOT READY"} x${scene.environmentIntensity.toFixed(2)} · sun ${light ? light.intensity.toFixed(2) : "?"} · exposure ${pipeline.imageProcessing.exposure.toFixed(2)}`);
  } catch (err) {
    out.push(`Sky: ? (${short(err)})`);
  }
  try {
    out.push(...carCheck(g));
  } catch (err) {
    out.push(`Your car: ? (${short(err)})`);
  }
  if (preset) out.push(`Settings: ${JSON.stringify({ hour: settings.hour, weather: settings.weather, car: settings.car, scale: preset.scale })}`);
  return out;
}

// Your car, part by part: anything not being drawn, and why. (After a bump,
// parts of the car have been seen to vanish on an iPad.)
function carCheck({ scene, car, damage, chase, mode, settings }) {
  if (!car) return ["Your car: none"];
  const active = new Set(scene.getActiveMeshes().data);
  const finite = (m) => m.every(Number.isFinite);
  const problems = [];
  let shown = 0;
  for (const m of car.meshes) {
    const why = [];
    if (m.isDisposed()) why.push("gone");
    else {
      if (!m.isEnabled()) why.push("off");
      if (!m.isVisible) why.push("hidden");
      if (m.visibility < 1) why.push(`see-through ${m.visibility.toFixed(2)}`);
      if (!finite(m.computeWorldMatrix().m)) why.push("NOT A NUMBER (place)");
      const pos = m.getVerticesData?.("position");
      if (pos && !Array.prototype.every.call(pos, Number.isFinite)) why.push("NOT A NUMBER (shape)");
      if (!m.isReady(true)) why.push("not ready");
      if (mode === "drive" && m.isEnabled() && m.isVisible && !active.has(m)) why.push("not picked to draw");
    }
    if (why.length) problems.push(`${m.name}: ${why.join(", ")}`);
    else shown++;
  }
  const bent = damage?.parts?.filter((p) => p.bent).length ?? 0;
  const out = [`Your car: ${settings.car} · ${mode} · camera ${chase?.modeName ?? "?"} · ${car.meshes.length} parts, ${shown} drawn · dented ${bent} · damage ${Math.round((damage?.damage ?? 0) * 100)}%`];
  for (const p of problems.slice(0, 12)) out.push(`  ${p}`);
  if (problems.length > 12) out.push(`  +${problems.length - 12} more`);
  return out;
}

const line = (e, start = startedAt) => `${clock(e.t)} +${since(e.t, start)}  ${e.kind === "info" ? "" : `${e.kind.toUpperCase()} `}${e.msg}${e.n > 1 ? `  (x${e.n}, last ${clock(e.last)})` : ""}`;

export const report = {
  add,
  // The game's parts, for the live checks.
  provide(fn) {
    provider = fn;
  },
  // Notes a canvas that came out blank (at start: the map picture).
  checkCanvas(name, canvas) {
    if (isBlank(canvas)) add("error", `${name} came out blank (Safari may be out of picture memory)`);
  },
  text() {
    const out = [`Problem report · ${new Date().toString().slice(0, 21)} · running ${since(Date.now())}`, ...checks(), "", "What happened, newest first:"];
    if (!entries.length) out.push("  nothing yet");
    for (const e of [...entries].reverse()) out.push(`  ${line(e)}`);
    if (previous?.entries) {
      const ended = previous.closed ? "closed normally" : previous.hidden ? "while in the background" : "WHILE ON SCREEN (Safari restarted it?)";
      out.push("", `Last time (started ${new Date(previous.startedAt).toString().slice(0, 21)}, ended ${ended}):`);
      if (!previous.entries.length) out.push("  nothing");
      for (const e of [...previous.entries].reverse().slice(0, 40)) out.push(`  ${line(e, previous.startedAt)}`);
    }
    return out.join("\n");
  },
};
