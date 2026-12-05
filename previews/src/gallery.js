// The front page: one card per look, and a table of this device's results.
import { loadResults } from "./hud.js";

// Pictures of each look (made by the PC test run; none yet for looks not built).
const SHOTS = {
  a: new URL("../shots/a.jpg", import.meta.url).href,
  b: new URL("../shots/b.jpg", import.meta.url).href,
  c: new URL("../shots/c.jpg", import.meta.url).href,
  d: new URL("../shots/d.jpg", import.meta.url).href,
  e: new URL("../shots/e.jpg", import.meta.url).href,
  f: new URL("../shots/f.jpg", import.meta.url).href,
  g: new URL("../shots/g.jpg", import.meta.url).href,
  h: new URL("../shots/h.jpg", import.meta.url).href,
  pa: new URL("../shots/pa.jpg", import.meta.url).href,
  pg: new URL("../shots/pg.jpg", import.meta.url).href,
  ph: new URL("../shots/ph.jpg", import.meta.url).href,
};
const PREVIEWS = [
  { id: "pa", name: "Play · A Babylon.js", line: "Drive to the house, get out and walk in. Doors, lights, TV and upstairs. The game's engine." },
  { id: "pg", name: "Play · G three.js", line: "The same drive and house, full realistic, in three.js." },
  { id: "ph", name: "Play · H PlayCanvas", line: "The same drive and house, full realistic, in PlayCanvas." },
  { id: "a", name: "A · The game today", line: "The game as it is now (Medium): detailed surfaces, real shadows, glow and smoothing effects." },
  { id: "b", name: "B · Realistic, light", line: "Same cars and pictures. Soft patches instead of real shadows, and no extra effects." },
  { id: "c", name: "C · Realistic, light (three.js)", line: "B's recipe in three.js, to see if another engine is faster." },
  { id: "d", name: "D · Realistic, light (PlayCanvas)", line: "B's recipe in PlayCanvas, an engine made for phones and tablets." },
  { id: "g", name: "G · Full realistic (three.js)", line: "A's full recipe in three.js: detailed surfaces, real shadows, glow and smoothing." },
  { id: "h", name: "H · Full realistic (PlayCanvas)", line: "A's full recipe in PlayCanvas: detailed surfaces, real shadows, glow and smoothing." },
  { id: "e", name: "E · Low-poly", line: "Simple shapes and plain colours. Real sizes, no surface pictures." },
  { id: "f", name: "F · Cartoon", line: "Bright colours, banded light and ink outlines." },
];
const results = loadResults();
const cls = (fps) => (fps >= 55 ? "good" : fps >= 40 ? "ok" : "bad");
const cards = document.getElementById("cards");
for (const p of PREVIEWS) {
  const r = results[p.id] || {};
  const best = r[20] || r[60] || r[120];
  const card = document.createElement(p.soon ? "div" : "a");
  card.className = "card" + (p.soon ? " soon" : "");
  if (!p.soon) card.href = `./${p.id}.html`;
  const score = best
    ? `<div class="score ${cls(best.avg)}">${Math.round(best.avg)} fps on this device</div>`
    : `<div class="score none">${p.soon ? "Not built yet" : "Not tested on this device yet"}</div>`;
  card.innerHTML = `<img src="${SHOTS[p.id] ?? ""}" alt="" onerror="this.style.visibility='hidden'"><div class="body"><h2>${p.name}${p.soon ? '<span class="chip">Coming</span>' : ""}</h2><p>${p.line}</p>${score}</div>`;
  cards.append(card);
}
// The ranking: by the 20-car result, then 60, then 120.
const rows = PREVIEWS.filter((p) => results[p.id]).map((p) => ({ p, r: results[p.id] }));
const key = (x) => x.r[20]?.avg ?? x.r[60]?.avg ?? x.r[120]?.avg ?? 0;
rows.sort((a, b) => key(b) - key(a));
const cell = (v) => (v ? `<td class="${cls(v.avg)}">${Math.round(v.avg)} fps<br><span class="muted">slowest 1%: ${Math.round(v.low1)}</span></td>` : `<td class="muted">–</td>`);
document.getElementById("table").innerHTML = rows.length
  ? `<table><tr><th>Look</th><th>20 cars</th><th>60 cars</th><th>120 cars</th><th>Download</th></tr>${rows
      .map(({ p, r }) => {
        const any = r[20] || r[60] || r[120];
        return `<tr><td>${p.name}</td>${cell(r[20])}${cell(r[60])}${cell(r[120])}<td>${any.mb} MB</td></tr>`;
      })
      .join("")}</table>`
  : `<p class="muted">No results yet. Open a look and tap Run test.</p>`;
document.getElementById("clear").onclick = () => {
  localStorage.removeItem("drivingGame.previews.v1");
  location.reload();
};
