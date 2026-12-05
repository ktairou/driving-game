// The speed panel, the buttons and the 30 s test, the same for every preview
// whatever engine draws it (docs/preview-plan.md). The engine side calls:
//   const hud = createHud({ id, name, getStats, setTraffic, restart })
//   each frame: hud.begin(); ...draw...; hud.end();  and hud.time() for t.
import { LOOP } from "./route.js";
import { TRAFFIC_LEVELS } from "./scene-data.js";

const KEY = "drivingGame.previews.v1";
const params = new URLSearchParams(location.search);

export function loadResults() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "{}");
  } catch {
    return {};
  }
}
function saveResult(id, traffic, r) {
  const all = loadResults();
  all[id] = { ...(all[id] || {}), [traffic]: r };
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {}
}

// Everything this page has fetched so far, in MB (what a first visit downloads).
function downloadedMB() {
  let bytes = 0;
  for (const e of performance.getEntriesByType("resource").concat(performance.getEntriesByType("navigation"))) {
    bytes += e.encodedBodySize || e.transferSize || e.decodedBodySize || 0;
  }
  return bytes / 1048576;
}

const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

// The playable previews (play-ui.js) also pass: loop (test length, s), label
// (what the test is, for the result), trafficButton (false: hidden), barTop
// (buttons top right, clear of the driving controls) and onFinish.
export function createHud({ id, name, getStats, setTraffic, restart, loop = LOOP, label = `${LOOP} second drive`, trafficButton = true, barTop = false, onFinish }) {
  let traffic = Number(params.get("traffic")) || TRAFFIC_LEVELS[0];
  let t0 = performance.now();
  let last = 0;
  let workStart = 0;
  const recent = []; // [time, frame ms, work ms] for the last 2 s
  let test = null; // { frames: [ms], work: [ms], start }
  let loadedAt = 0;

  // ----- The panel -----
  const panel = el("div", "pv-panel");
  const title = el("div", "pv-title", name);
  const lines = el("pre", "pv-lines", "Loading…");
  panel.append(title, lines);

  const bar = el("div", barTop ? "pv-bar pv-bar-top" : "pv-bar");
  const back = el("a", "pv-btn", "All previews");
  back.href = "./index.html";
  const trafficBtn = el("button", "pv-btn", "");
  trafficBtn.hidden = !trafficButton;
  const runBtn = el("button", "pv-btn pv-go", "Run test");
  bar.append(back, trafficBtn, runBtn);

  const card = el("div", "pv-card");
  card.hidden = true;
  document.body.append(panel, bar, card);

  const showTraffic = () => (trafficBtn.textContent = `Traffic: ${traffic} cars`);
  showTraffic();
  trafficBtn.onclick = () => {
    if (test) return;
    traffic = TRAFFIC_LEVELS[(TRAFFIC_LEVELS.indexOf(traffic) + 1) % TRAFFIC_LEVELS.length];
    showTraffic();
    setTraffic(traffic);
  };

  const startTest = () => {
    card.hidden = true;
    restart?.();
    t0 = performance.now();
    test = { frames: [], work: [], start: t0 };
    runBtn.textContent = "Testing…";
    runBtn.disabled = trafficBtn.disabled = true;
  };
  runBtn.onclick = startTest;

  const finishTest = () => {
    const f = test.frames.slice(1).sort((a, b) => b - a); // slowest first
    if (f.length < 30) {
      // (The page was hidden or the screen went off: the browser stopped drawing.)
      test = null;
      runBtn.textContent = "Run test";
      runBtn.disabled = trafficBtn.disabled = false;
      card.replaceChildren(el("h2", null, "Test didn't finish"), el("p", null, `Keep this page on screen for the whole ${loop} seconds, then try again.`));
      const close = el("button", "pv-btn", "Close");
      close.onclick = () => (card.hidden = true);
      card.append(close);
      card.hidden = false;
      onFinish?.();
      return;
    }
    const total = f.reduce((s, v) => s + v, 0);
    const n1 = Math.max(1, Math.floor(f.length / 100));
    const low1 = f.slice(0, n1).reduce((s, v) => s + v, 0) / n1;
    const work = test.work.reduce((s, v) => s + v, 0) / Math.max(1, test.work.length);
    const st = getStats();
    const r = {
      avg: +(1000 / (total / f.length)).toFixed(1),
      worst: +f[0].toFixed(1),
      low1: +(1000 / low1).toFixed(1),
      work: +work.toFixed(2),
      draws: st.draws,
      tris: st.tris,
      mb: +downloadedMB().toFixed(1),
      load: +(loadedAt / 1000).toFixed(1),
      frames: f.length,
      at: new Date().toISOString(),
      device: navigator.userAgent,
    };
    test = null;
    saveResult(id, traffic, r);
    window.__previewResult = { id, traffic, ...r };
    runBtn.textContent = "Run test";
    runBtn.disabled = trafficBtn.disabled = false;
    card.replaceChildren(
      el("h2", null, `${name}: result`),
      el("p", "pv-big", `${Math.round(r.avg)} fps`),
      el("p", null, trafficButton ? `Average over the ${label}, with ${traffic} cars.` : `Average over the ${label}.`),
      el("p", null, `Slowest 1% of frames: ${Math.round(r.low1)} fps. Worst single frame: ${Math.round(r.worst)} ms.`),
      el("p", null, `Work per frame: ${r.work} ms. Download: ${r.mb} MB. Ready in ${r.load} s.`),
      el("p", "pv-note", "Saved on this device. The front page lists every result."),
    );
    const again = el("button", "pv-btn pv-go", "Run again");
    again.onclick = startTest;
    const close = el("button", "pv-btn", "Close");
    close.onclick = () => (card.hidden = true);
    const home = el("a", "pv-btn", "All previews");
    home.href = "./index.html";
    const row = el("div", "pv-row");
    row.append(again, close, home);
    card.append(row);
    card.hidden = false;
    onFinish?.();
  };

  // ----- Every frame -----
  let shownAt = 0;
  const hud = {
    traffic: () => traffic,
    // Seconds into the loop.
    time: () => ((performance.now() - t0) / 1000) % loop,
    ready() {
      loadedAt = performance.now();
      t0 = performance.now();
      if (params.get("autorun")) setTimeout(startTest, 2500);
    },
    begin() {
      workStart = performance.now();
    },
    end() {
      const now = performance.now();
      const work = now - workStart;
      const dt = last ? now - last : 16.7;
      last = now;
      recent.push([now, dt, work]);
      while (recent.length && recent[0][0] < now - 2000) recent.shift();
      if (test) {
        test.frames.push(dt);
        test.work.push(work);
        const left = loop - (now - test.start) / 1000;
        runBtn.textContent = `Testing… ${Math.max(0, Math.ceil(left))}`;
        if (left <= 0) finishTest();
      }
      if (now - shownAt > 500) {
        shownAt = now;
        const avgDt = recent.reduce((s, r) => s + r[1], 0) / recent.length;
        const worst = Math.max(...recent.map((r) => r[1]));
        const avgWork = recent.reduce((s, r) => s + r[2], 0) / recent.length;
        const st = getStats();
        lines.textContent =
          `${Math.round(1000 / avgDt)} fps   (worst ${Math.round(worst)} ms)\n` +
          `frame ${avgDt.toFixed(1)} ms   work ${avgWork.toFixed(1)} ms\n` +
          `draw calls ${st.draws}   triangles ${Math.round(st.tris / 1000)}k\n` +
          `download ${downloadedMB().toFixed(1)} MB` +
          (st.texMB != null ? `   textures ~${Math.round(st.texMB)} MB` : "");
      }
    },
  };
  return hud;
}
