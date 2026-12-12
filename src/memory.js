// Keeping the game inside what an iPad allows. Safari closes a page that uses
// too much memory, and says nothing about why, so:
//
// - safe start: each launch leaves a mark that is only wiped once the game has
//   been running for a moment. If the mark is still there at the next launch,
//   the last one died, and this one starts on lighter graphics (and keeps to
//   them till the game is next updated).
// - releaseShapes / releasePictures: once a shape or a picture is in graphics
//   memory, the copy in the page's own memory is let go. Those copies are only
//   good for putting the picture back if the graphics chip drops it ("context
//   lost"); the game starts again instead (reloadIfLost).

const KEY = "drivingGame.start";
const ORDER = ["low", "medium", "high"];
const SETTLE = 12000; // ms of running before a start counts as good

let mark = null; // { build, cap, died, pending }
const read = () => {
  try {
    const m = JSON.parse(localStorage.getItem(KEY) ?? "null");
    return m?.build === __BUILD__ ? m : null;
  } catch {
    return null;
  }
};
const write = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(mark));
  } catch {}
};

// The graphics level to start on: `wanted`, unless starting on that died before.
export function safeLevel(wanted) {
  const last = read();
  mark = { build: __BUILD__, cap: last?.cap ?? null, died: 0, pending: null };
  if (last?.pending) {
    mark.died = (last.died ?? 0) + 1;
    mark.cap = ORDER[Math.max(0, ORDER.indexOf(last.pending) - 1)];
  }
  const level = mark.cap && ORDER.indexOf(mark.cap) < ORDER.indexOf(wanted) ? mark.cap : wanted;
  mark.pending = level;
  write();
  return level;
}
export const startsThatDied = () => mark?.died ?? 0;
const started = () => {
  if (!mark) return;
  mark.pending = null;
  mark.died = 0;
  write();
};
export function startedWell() {
  setTimeout(started, SETTLE);
}
// (Closing it yourself while it loads isn't a failure.)
window.addEventListener("pagehide", () => mark?.pending && !failed && started());
let failed = false;
export const startFailed = () => (failed = true);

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
const DRAWN_ONCE = /^(facade_|glass_|handSkin|welcome_|mwSign_|worksSigns|airportSigns|hollywoodLetters|(asphalt|gravel|ringKerb|pavers|kerb|carParkTarmac|carParkKerb|trackKerb|trackDrive|airportRunway|airportApron|airportTaxi|airportPavers|homeDrive)Tex$)/;
export function releasePictures(scene) {
  for (const t of scene.textures) {
    if (!DRAWN_ONCE.test(t.name ?? "") || !t.getContext || !t.isReady()) continue;
    const c = t.getContext().canvas;
    if (c.width > 1) c.width = c.height = 1;
  }
}

// The graphics chip dropped everything: start again (but never round and round).
export function reloadIfLost(canvas) {
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    const again = () => {
      const now = Date.now();
      let recent = [];
      try {
        recent = JSON.parse(sessionStorage.getItem("drivingGame.lost") ?? "[]").filter((t) => now - t < 300000);
        if (recent.length >= 3) return;
        sessionStorage.setItem("drivingGame.lost", JSON.stringify([...recent, now]));
      } catch {}
      location.reload();
    };
    if (!document.hidden) setTimeout(again, 400);
    else document.addEventListener("visibilitychange", again, { once: true });
  });
}
