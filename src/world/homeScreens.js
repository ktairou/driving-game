import { Color3, DynamicTexture, StandardMaterial } from "@babylonjs/core";
import { elfShow } from "./elfDays.js";
import { driveLog } from "../drives.js";

// The screens in your house: the TVs (living room, main bedroom, cinema),
// the running machine's display, the study's computer and the bedroom's
// laptop. Each has its own picture, drawn in code, and the TVs each have their
// own channels, one of them "My drives": your last drives played back, your
// car driving them again in 3D (replay.js; a moving map if that's missing). A screen is only redrawn while you're in its room.
//
// Most channels are drawn in a 256 x 144 picture (on the cinema's wide screen
// that sits in the middle, black either side, like a film); "wide" ones fill
// whatever shape the screen is.

const DESIGN_W = 256;
const DESIGN_H = 144;

// "My drives" in 3D (replay.js), set by main.js; without it, the moving map.
let replay = null;
export function setReplay(r) {
  replay = r;
}

// ---- Channels ----

function race(g, W, H, t) {
  // Cars going round an oval, with a lap board.
  g.fillStyle = "#2f7d3a";
  g.fillRect(0, 0, W, H);
  g.strokeStyle = "#3a3d42";
  g.lineWidth = 22;
  g.beginPath();
  g.ellipse(128, 78, 88, 40, 0, 0, Math.PI * 2);
  g.stroke();
  g.strokeStyle = "#f1f1f1";
  g.lineWidth = 1;
  g.setLineDash([6, 6]);
  g.beginPath();
  g.ellipse(128, 78, 88, 40, 0, 0, Math.PI * 2);
  g.stroke();
  g.setLineDash([]);
  [["#e02020", 1.0, 0], ["#2060e0", 0.93, 2], ["#f0c020", 0.97, 4], ["#f4f4f4", 0.9, 5.2]].forEach(([col, sp, ph], k) => {
    const a = t * sp * 1.4 + ph;
    g.fillStyle = col;
    g.fillRect(128 + Math.cos(a) * (84 + (k % 2) * 8) - 5, 78 + Math.sin(a) * (37 + (k % 2) * 6) - 3, 10, 6);
  });
  g.fillStyle = "rgba(0,0,0,0.6)";
  g.fillRect(6, 6, 92, 20);
  g.fillStyle = "#fff";
  g.font = "bold 13px sans-serif";
  g.fillText(`LAP ${1 + (Math.floor((t * 1.4) / (Math.PI * 2)) % 20)} / 20`, 12, 21);
}

function weather(g, W, H, t) {
  // A weather map: four countries, each with a sun or a cloud.
  g.fillStyle = "#1c4f8a";
  g.fillRect(0, 0, W, H);
  g.fillStyle = "#fff";
  g.font = "bold 14px sans-serif";
  g.fillText("WEATHER", 10, 20);
  [["Britain", 128, 70, 14], ["France", 200, 66, 19], ["USA", 50, 70, 24], ["Egypt", 128, 118, 33]].forEach(([name, x, y, deg], k) => {
    g.fillStyle = "#3c9a52";
    g.beginPath();
    g.ellipse(x, y, 30, 15, 0, 0, Math.PI * 2);
    g.fill();
    const sunny = (Math.floor(t / 6) + k) % 3 !== 0;
    g.fillStyle = sunny ? "#ffd23a" : "#dfe4ea";
    g.beginPath();
    g.arc(x - 14, y - 4 + Math.sin(t * 2 + k) * 1.5, sunny ? 7 : 9, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#fff";
    g.font = "bold 11px sans-serif";
    g.fillText(`${name} ${deg + ((Math.floor(t / 6) + k) % 4)}°`, x - 8, y + 4);
  });
}

function music(g, W, H, t) {
  // Music: bars that jump about.
  g.fillStyle = "#12091f";
  g.fillRect(0, 0, W, H);
  for (let k = 0; k < 24; k++) {
    const h = 16 + 90 * Math.abs(Math.sin(t * (2 + (k % 5) * 0.7) + k * 1.3)) * (0.5 + 0.5 * Math.sin(t * 0.9 + k));
    g.fillStyle = `hsl(${(k * 15 + t * 40) % 360}, 85%, 58%)`;
    g.fillRect(8 + k * 10, H - 12 - Math.abs(h), 7, Math.abs(h));
  }
  g.fillStyle = "#fff";
  g.font = "bold 13px sans-serif";
  g.fillText("♪ Now playing", 10, 20);
}

function news(g, W, H, t) {
  // News: a presenter's desk, a headline and a line of words that runs along the bottom.
  g.fillStyle = "#7a1420";
  g.fillRect(0, 0, W, H);
  g.fillStyle = "#f3d9b0";
  g.beginPath();
  g.arc(70, 62, 16, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#223";
  g.fillRect(44, 80, 52, 40);
  g.fillStyle = "#fff";
  g.font = "bold 14px sans-serif";
  g.fillText("KINGSFORD NEWS", 112, 44);
  g.font = "12px sans-serif";
  g.fillText(["New race track opens", "London Eye: longer queues", "Traffic: lighter today", "Desert Circuit record falls"][Math.floor(t / 5) % 4], 112, 66);
  g.fillStyle = "#111";
  g.fillRect(0, H - 22, W, 22);
  g.fillStyle = "#ffd23a";
  g.font = "bold 12px sans-serif";
  const line = "Motorway road works continue  ·  Sunny spells in Britain  ·  New cars seen on the roads  ·  ";
  g.fillText(line + line, 6 - ((t * 38) % 520), H - 7);
}

function nature(g, W, H, t) {
  // Under the sea: light from above, weed swaying on the sand, fish, bubbles.
  const sea = g.createLinearGradient(0, 0, 0, H);
  sea.addColorStop(0, "#2a9cc4");
  sea.addColorStop(1, "#06324f");
  g.fillStyle = sea;
  g.fillRect(0, 0, W, H);
  g.fillStyle = "rgba(255,255,255,0.06)";
  for (let k = 0; k < 4; k++) {
    const x = 30 + k * 64 + Math.sin(t * 0.3 + k) * 10;
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x + 18, 0);
    g.lineTo(x + 50, H);
    g.lineTo(x + 20, H);
    g.fill();
  }
  g.fillStyle = "#c9b27a";
  g.fillRect(0, H - 14, W, 14);
  g.strokeStyle = "#2f8a3a";
  g.lineWidth = 3;
  for (let k = 0; k < 9; k++) {
    const x = 12 + k * 29;
    g.beginPath();
    g.moveTo(x, H - 12);
    g.quadraticCurveTo(x + Math.sin(t * 1.3 + k) * 8, H - 40, x + Math.sin(t * 1.1 + k) * 12, H - 62 - (k % 3) * 10);
    g.stroke();
  }
  [["#ff8c1a", 1, 40, 0.9], ["#ffd23a", -1, 62, 0.7], ["#e84a8a", 1, 86, 1.1], ["#7fe0ff", -1, 30, 0.6], ["#ff8c1a", -1, 100, 0.8], ["#ffffff", 1, 70, 0.5]].forEach(([col, dir, y0, sp], k) => {
    const span = W + 60;
    let x = ((t * 22 * sp + k * 57) % span) - 30;
    if (dir < 0) x = W - x;
    const y = y0 + Math.sin(t * 1.7 + k) * 5;
    g.fillStyle = col;
    g.beginPath();
    g.ellipse(x, y, 11, 6, 0, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.moveTo(x - dir * 9, y);
    g.lineTo(x - dir * 18, y - 6);
    g.lineTo(x - dir * 18, y + 6);
    g.fill();
    g.fillStyle = "#111";
    g.fillRect(x + dir * 5 - 1, y - 2, 2, 2);
  });
  g.fillStyle = "rgba(255,255,255,0.5)";
  for (let k = 0; k < 10; k++) {
    const y = H - ((t * 18 + k * 37) % H);
    g.beginPath();
    g.arc(20 + ((k * 53) % 220) + Math.sin(t * 2 + k) * 3, y, 1.5 + (k % 3), 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = "#fff";
  g.font = "bold 12px sans-serif";
  g.fillText("OCEAN LIFE", 10, 18);
}

function film(g, W, H, t) {
  // A film: driving a coast road at golden hour, the road running away to the hills.
  const hy = H * 0.46;
  const sky = g.createLinearGradient(0, 0, 0, hy);
  sky.addColorStop(0, "#3d6fb0");
  sky.addColorStop(1, "#f2b46a");
  g.fillStyle = sky;
  g.fillRect(0, 0, W, hy);
  g.fillStyle = "#ffe1a0";
  g.beginPath();
  g.arc(W * 0.78, hy - H * 0.08, H * 0.07, 0, Math.PI * 2);
  g.fill();
  const bend = Math.sin(t * 0.25) * W * 0.12;
  const vx = W / 2 + bend;
  // Sea on the left, hills on the right.
  g.fillStyle = "#1f5c86";
  g.fillRect(0, hy, W, H - hy);
  g.fillStyle = "#4f6e3a";
  g.beginPath();
  g.moveTo(vx - W * 0.02, hy);
  for (let k = 0; k <= 8; k++) g.lineTo(vx + (k / 8) * W, hy - H * (0.05 + 0.06 * Math.abs(Math.sin(k * 1.7 + 0.5))));
  g.lineTo(W, H);
  g.lineTo(vx + W * 0.1, H);
  g.fill();
  g.fillStyle = "#6d8f45";
  g.beginPath();
  g.moveTo(vx, hy);
  g.lineTo(W, hy + H * 0.15);
  g.lineTo(W, H);
  g.lineTo(W * 0.62, H);
  g.fill();
  // The road.
  const at = (s) => ({ y: hy + (H - hy) * s, x: vx + (W / 2 - vx) * s, half: W * 0.36 * s + 1 });
  const a = at(0);
  const b = at(1);
  g.fillStyle = "#3b3d42";
  g.beginPath();
  g.moveTo(a.x - a.half, a.y);
  g.lineTo(a.x + a.half, a.y);
  g.lineTo(b.x + b.half, b.y);
  g.lineTo(b.x - b.half, b.y);
  g.fill();
  g.fillStyle = "#f2f2f2";
  const N = 10;
  for (let k = 0; k < N; k++) {
    const f0 = ((k + t * 1.6) % N) / N;
    const s0 = f0 * f0;
    const s1 = Math.min(1, (f0 + 0.045) * (f0 + 0.045));
    const p = at(s0);
    const q = at(s1);
    const w0 = Math.max(0.6, p.half * 0.025);
    const w1 = Math.max(0.6, q.half * 0.025);
    g.beginPath();
    g.moveTo(p.x - w0, p.y);
    g.lineTo(p.x + w0, p.y);
    g.lineTo(q.x + w1, q.y);
    g.lineTo(q.x - w1, q.y);
    g.fill();
    // Posts along the verge.
    const post = at(s0);
    g.fillStyle = "#e8e8e8";
    g.fillRect(post.x + post.half * 1.15, post.y - post.half * 0.18, Math.max(1, post.half * 0.03), post.half * 0.18);
    g.fillStyle = "#f2f2f2";
  }
  // The film's title, now and then; a frame of black bars.
  const card = t % 40;
  if (card < 5) {
    g.fillStyle = `rgba(255,255,255,${Math.min(1, card, 5 - card)})`;
    g.font = `bold ${Math.round(H * 0.11)}px serif`;
    g.fillText("THE COAST ROAD", W * 0.06, H * 0.2);
  }
}

// The map behind "My drives" and the study's computer: the roads round a
// set of routes, drawn once into its own little picture and kept.
let roadBoxes = null;
function mapFor(scr, key, routes, W, H, top) {
  if (scr.map?.key === key) return scr.map;
  if (!roadBoxes) {
    roadBoxes = scr.roads.map((r) => {
      let x0 = Infinity;
      let x1 = -Infinity;
      let z0 = Infinity;
      let z1 = -Infinity;
      for (const [x, z] of r.points) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        z0 = Math.min(z0, z);
        z1 = Math.max(z1, z);
      }
      return { r, x0, x1, z0, z1 };
    });
  }
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  for (const pts of routes) {
    for (const [x, z] of pts) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      z0 = Math.min(z0, z);
      z1 = Math.max(z1, z);
    }
  }
  // (A little room round the routes, and never closer in than 400 m across.)
  const pad = Math.max(60, (x1 - x0 + z1 - z0) * 0.08);
  const grow = (a, b, min) => {
    const extra = Math.max(0, min - (b - a)) / 2 + pad;
    return [a - extra, b + extra];
  };
  [x0, x1] = grow(x0, x1, 400);
  [z0, z1] = grow(z0, z1, 400 * ((H - top) / W));
  const k = Math.min(W / (x1 - x0), (H - top) / (z1 - z0));
  const ox = (W - (x1 - x0) * k) / 2;
  const oy = top + (H - top - (z1 - z0) * k) / 2;
  const sx = (x) => ox + (x - x0) * k;
  const sy = (z) => oy + (z1 - z) * k; // (north up)
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const m = c.getContext("2d");
  m.fillStyle = "#16212e";
  m.fillRect(0, 0, W, H);
  m.strokeStyle = "#4d5a6a";
  m.lineCap = "round";
  m.lineJoin = "round";
  for (const b of roadBoxes) {
    if (b.x1 < x0 || b.x0 > x1 || b.z1 < z0 || b.z0 > z1) continue;
    m.lineWidth = b.r.motorway ? 2.4 : 1.4;
    m.beginPath();
    const pts = b.r.points;
    for (let i = 0; i < pts.length; i += 2) {
      const X = sx(pts[i][0]);
      const Y = sy(pts[i][1]);
      if (i === 0) m.moveTo(X, Y);
      else m.lineTo(X, Y);
    }
    if (b.r.closed) m.closePath();
    m.stroke();
  }
  scr.map = { key, canvas: c, sx, sy };
  return scr.map;
}

const when = (ms) => {
  const d = new Date(ms);
  const day = new Date().toDateString() === d.toDateString() ? "Today" : d.toLocaleDateString(undefined, { weekday: "long" });
  return `${day} ${d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}`;
};

function drives(g, W, H, t, scr) {
  // My drives: each of your last drives in turn, drawn along the map as it went.
  const list = driveLog.list();
  const u = H / DESIGN_H;
  if (!list.length) {
    g.fillStyle = "#16212e";
    g.fillRect(0, 0, W, H);
    g.fillStyle = "#fff";
    g.font = `bold ${Math.round(16 * u)}px sans-serif`;
    g.fillText("MY DRIVES", 12 * u, 28 * u);
    g.font = `${Math.round(12 * u)}px sans-serif`;
    g.fillText("No drives yet.", 12 * u, 60 * u);
    g.fillText("Go for a drive, and it plays here.", 12 * u, 80 * u);
    return;
  }
  const PLAY = 16;
  const HOLD = 3;
  const n = Math.floor(t / (PLAY + HOLD));
  const d = list[n % list.length];
  const lt = t - n * (PLAY + HOLD);
  const top = 26 * u;
  const map = mapFor(scr, `${d.start}:${d.pts.length}`, [d.pts], W, H, top);
  g.drawImage(map.canvas, 0, 0);
  // How far along (by distance), the route so far in bright yellow, the car at its end.
  if (scr.lenKey !== map.key) {
    scr.lenKey = map.key;
    scr.lens = [0];
    for (let i = 1; i < d.pts.length; i++) scr.lens.push(scr.lens[i - 1] + Math.hypot(d.pts[i][0] - d.pts[i - 1][0], d.pts[i][1] - d.pts[i - 1][1]));
  }
  const lens = scr.lens;
  const goal = lens[lens.length - 1] * Math.min(1, lt / PLAY);
  g.lineCap = "round";
  g.lineJoin = "round";
  g.strokeStyle = "rgba(255,210,58,0.25)";
  g.lineWidth = 3 * u;
  g.beginPath();
  d.pts.forEach(([x, z], i) => (i ? g.lineTo(map.sx(x), map.sy(z)) : g.moveTo(map.sx(x), map.sy(z))));
  g.stroke();
  g.strokeStyle = "#ffd23a";
  g.beginPath();
  let cx = map.sx(d.pts[0][0]);
  let cy = map.sy(d.pts[0][1]);
  g.moveTo(cx, cy);
  for (let i = 1; i < d.pts.length; i++) {
    if (lens[i] <= goal) {
      cx = map.sx(d.pts[i][0]);
      cy = map.sy(d.pts[i][1]);
      g.lineTo(cx, cy);
      continue;
    }
    const f = (goal - lens[i - 1]) / (lens[i] - lens[i - 1] || 1);
    cx = map.sx(d.pts[i - 1][0] + (d.pts[i][0] - d.pts[i - 1][0]) * f);
    cy = map.sy(d.pts[i - 1][1] + (d.pts[i][1] - d.pts[i - 1][1]) * f);
    g.lineTo(cx, cy);
    break;
  }
  g.stroke();
  g.fillStyle = "#3fd16b";
  g.beginPath();
  g.arc(map.sx(d.pts[0][0]), map.sy(d.pts[0][1]), 3.5 * u, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#ff4040";
  g.beginPath();
  g.arc(cx, cy, 4.5 * u, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = "#fff";
  g.lineWidth = 1.5 * u;
  g.stroke();
  // The heading: which drive, when, how far so far.
  g.fillStyle = "rgba(0,0,0,0.55)";
  g.fillRect(0, 0, W, top);
  g.fillStyle = "#fff";
  g.font = `bold ${Math.round(12 * u)}px sans-serif`;
  g.fillText(`MY DRIVES  ${(n % list.length) + 1} of ${list.length}`, 8 * u, 17 * u);
  g.font = `${Math.round(11 * u)}px sans-serif`;
  const km = (d.km * Math.min(1, lt / PLAY)).toFixed(1);
  const right = `${d === driveLog.cur ? "Now" : when(d.start)} · ${km} km`;
  g.fillText(right, W - g.measureText(right).width - 8 * u, 17 * u);
}

function treadmill(g, W, H, t) {
  // The running machine's display: dark, bright figures, a heart that beats.
  g.fillStyle = "#06120c";
  g.fillRect(0, 0, W, H);
  g.fillStyle = "#38f08a";
  g.font = "bold 22px monospace";
  g.fillText("0.0", 14, 46);
  g.font = "bold 11px sans-serif";
  g.fillText("KM/H", 16, 62);
  g.font = "bold 22px monospace";
  g.fillText("00:00", 98, 46);
  g.font = "bold 11px sans-serif";
  g.fillText("TIME", 100, 62);
  const beat = 1 + 0.15 * Math.max(0, Math.sin(t * 7));
  g.fillStyle = "#ff4a5a";
  g.save();
  g.translate(214, 38);
  g.scale(beat, beat);
  g.beginPath();
  g.arc(-6, -4, 7, 0, Math.PI * 2);
  g.arc(6, -4, 7, 0, Math.PI * 2);
  g.moveTo(-13, -1);
  g.lineTo(0, 14);
  g.lineTo(13, -1);
  g.fill();
  g.restore();
  g.fillStyle = "#38f08a";
  g.font = "bold 11px sans-serif";
  g.fillText("72 BPM", 194, 72);
  if (Math.floor(t * 1.5) % 2) {
    g.fillStyle = "#f4f4f4";
    g.font = "bold 18px sans-serif";
    g.fillText("PRESS START", 70, 115);
  }
}

function desktop(g, W, H, t, scr) {
  // The study's computer: a window with every drive you've made lately on one map.
  const list = driveLog.list();
  const sky = g.createLinearGradient(0, 0, W, H);
  sky.addColorStop(0, "#2b5f8f");
  sky.addColorStop(1, "#6a3c8c");
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  const win = { x: 18, y: 12, w: 220, h: 104 };
  g.fillStyle = "#e9edf1";
  g.fillRect(win.x, win.y, win.w, 14);
  g.fillStyle = "#222";
  g.font = "bold 9px sans-serif";
  g.fillText("Maps — My drives", win.x + 6, win.y + 10);
  for (const [k, c] of ["#ff5f57", "#febc2e", "#28c840"].entries()) {
    g.fillStyle = c;
    g.beginPath();
    g.arc(win.x + win.w - 30 + k * 9, win.y + 7, 3, 0, Math.PI * 2);
    g.fill();
  }
  g.save();
  g.translate(win.x, win.y + 14);
  if (list.length) {
    const key = `all:${list.map((d) => `${d.start}:${d.pts.length}`).join("|")}`;
    const map = mapFor(scr, key, list.map((d) => d.pts), win.w, win.h - 14, 0);
    g.drawImage(map.canvas, 0, 0);
    g.lineWidth = 1.6;
    g.lineJoin = "round";
    list.forEach((d, k) => {
      g.strokeStyle = `hsl(${(k * 67 + 45) % 360}, 90%, 60%)`;
      g.beginPath();
      d.pts.forEach(([x, z], i) => (i ? g.lineTo(map.sx(x), map.sy(z)) : g.moveTo(map.sx(x), map.sy(z))));
      g.stroke();
    });
  } else {
    g.fillStyle = "#16212e";
    g.fillRect(0, 0, win.w, win.h - 14);
    g.fillStyle = "#fff";
    g.font = "11px sans-serif";
    g.fillText("Your drives will show here.", 40, 46);
  }
  g.restore();
  g.fillStyle = "rgba(0,0,0,0.45)";
  g.fillRect(0, H - 18, W, 18);
  g.fillStyle = "#fff";
  g.font = "10px sans-serif";
  g.fillText(`${list.length} drive${list.length === 1 ? "" : "s"} · ${driveLog.totalKm().toFixed(1)} km`, 8, H - 6);
  const clock = new Date().toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  g.fillText(clock, W - g.measureText(clock).width - 8, H - 6);
  void t;
}

function laptop(g, W, H, t) {
  // The bedroom laptop's screen saver: soft colours drifting, the time.
  g.fillStyle = "#0b0d18";
  g.fillRect(0, 0, W, H);
  for (let k = 0; k < 4; k++) {
    const x = W / 2 + Math.sin(t * 0.21 + k * 1.9) * W * 0.32;
    const y = H / 2 + Math.cos(t * 0.17 + k * 2.3) * H * 0.3;
    const r = g.createRadialGradient(x, y, 0, x, y, 70);
    r.addColorStop(0, `hsla(${(k * 80 + t * 6) % 360}, 80%, 60%, 0.55)`);
    r.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = r;
    g.fillRect(0, 0, W, H);
  }
  g.fillStyle = "#fff";
  g.font = "bold 30px sans-serif";
  const clock = new Date().toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  g.fillText(clock, (W - g.measureText(clock).width) / 2, H / 2 + 10);
}

// name -> [draw, wide?, seconds between redraws]
const CHANNELS = {
  "Race day": [race, false, 0.1],
  Weather: [weather, false, 0.2],
  Music: [music, false, 0.1],
  "Kingsford News": [news, false, 0.1],
  "Ocean life": [nature, false, 0.1],
  "The Coast Road": [film, true, 0.1],
  "My drives": [drives, true, 0.1],
  Treadmill: [treadmill, false, 0.25],
  Desktop: [desktop, false, 2],
  Laptop: [laptop, false, 0.15],
  // (Only on the 18th of December: elfDays.js.)
  "The Elf Show": [elfShow, true, 0.07],
};

// A screen: W x H pixels, its channels (the first shown first). `always`:
// on whenever you're home (the gym's, the study's, the laptop), with no buttons.
export function makeScreen(scene, name, W, H, channels, roads, always = false) {
  const tex = new DynamicTexture(name, { width: W, height: H }, scene, false);
  // (The picture is drawn top down; on the screen it would come out upside down.)
  tex.vScale = -1;
  tex.vOffset = 1;
  const mat = new StandardMaterial(`${name}Mat`, scene);
  mat.disableLighting = true;
  mat.emissiveTexture = tex;
  mat.diffuseColor = Color3.Black();
  mat.specularColor = Color3.Black();
  mat.fogEnabled = false;
  const scr = {
    name,
    mat,
    width: W,
    height: H,
    planes: [], // the meshes showing it (homeInside.js), for the 3D replay to take over
    rp: null, // where the 3D replay is up to: { i: which drive, t: seconds in }
    channels,
    channel: 0,
    on: always,
    always,
    t: Math.random() * 30, // (so two TVs on the same channel aren't in step)
    due: 0,
    roads,
    map: null,
    draw() {
      const g = tex.getContext();
      if (!scr.on) {
        g.fillStyle = "#050506";
        g.fillRect(0, 0, W, H);
        tex.update(false);
        return;
      }
      const [fn, wide] = CHANNELS[channels[scr.channel]];
      if (wide) fn(g, W, H, scr.t, scr);
      else {
        // In the 256 x 144 picture, as big as fits, in the middle.
        const k = Math.min(W / DESIGN_W, H / DESIGN_H);
        g.fillStyle = "#000";
        g.fillRect(0, 0, W, H);
        g.save();
        g.translate((W - DESIGN_W * k) / 2, (H - DESIGN_H * k) / 2);
        g.scale(k, k);
        g.beginPath();
        g.rect(0, 0, DESIGN_W, DESIGN_H);
        g.clip();
        fn(g, DESIGN_W, DESIGN_H, scr.t, scr);
        g.restore();
      }
      tex.update(false);
    },
    // Each frame while you're in its room.
    tick(dt) {
      if (!scr.on) return;
      scr.t += dt;
      // (My drives: your car driving them again, in 3D, while there are any.)
      if (channels[scr.channel] === "My drives" && replay?.play(scr, dt)) return;
      if ((scr.due -= dt) <= 0) {
        scr.due = CHANNELS[channels[scr.channel]][2];
        scr.draw();
      }
    },
    toggle() {
      scr.on = !scr.on;
      scr.due = 0;
      scr.draw();
    },
    next() {
      scr.channel = (scr.channel + 1) % channels.length;
      scr.due = 0;
      scr.draw();
    },
    get channelName() {
      return channels[scr.channel];
    },
    // On My drives with more than one drive: skip to the next.
    get canSkipDrive() {
      return !!replay && channels[scr.channel] === "My drives" && driveLog.list().length > 1;
    },
    nextDrive() {
      replay?.next(scr);
    },
  };
  scr.draw();
  return scr;
}
