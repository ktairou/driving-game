import { clamp, lerp } from "./noise.js";
import { halfWidthAt } from "./world/motorway.js";
import { PLACES, drawRoadNumber } from "./map.js";

// The sat nav's map seen from behind and above your car, as a real one shows
// it: the land, the roads at their true widths, the towns' buildings as
// blocks, the places near you, and the way to go in blue. Drawn flat (the
// hills are left out) on an ordinary canvas.

const FAR = 520; // metres ahead that's drawn
const PIECE = 20; // points in each piece of a road
const EVERY = 3; // samples between a road's points here (6 m)
const PITCH = 0.5; // radians the view looks down
const SIN = Math.sin(PITCH);
const COS = Math.cos(PITCH);

const DAY = {
  sky: ["#8fc4ee", "#dcecf6"],
  wash: "rgba(244, 243, 236, 0.5)",
  land: "#dfe6d2",
  road: "#ffffff",
  edge: "#8e99a8",
  line: "#c3cad3",
  motorway: "#ffc24d",
  motorwayEdge: "#c77a1a",
  aRoad: "#86d3a0",
  aRoadEdge: "#3a8f5a",
  route: "#2f7dff",
  routeEdge: "#1a4fb0",
  wall: ["#cfd4da", "#b9c0c9"],
  roof: "#e9ecef",
  ink: "#1c2430",
  halo: "rgba(255, 255, 255, 0.9)",
};
const NIGHT = {
  sky: ["#0a1422", "#1d3048"],
  wash: "rgba(14, 24, 38, 0.8)",
  land: "#182533",
  road: "#5d6a7a",
  edge: "#222f3f",
  line: "#7c8998",
  motorway: "#b8832e",
  motorwayEdge: "#5f4014",
  aRoad: "#3f8a5f",
  aRoadEdge: "#15402a",
  route: "#3f90ff",
  routeEdge: "#123a80",
  wall: ["#2c3a4c", "#243142"],
  roof: "#394a5f",
  ink: "#eef3f8",
  halo: "rgba(8, 14, 24, 0.85)",
};

export class NavView {
  // `ground`: { image, x0, z1, mpp } the land's picture (map.js); `buildings`:
  // [{ box: [x0, x1, z0, z1], floors }].
  constructor(world, ground, buildings) {
    this.ground = ground;
    this.buildings = buildings.filter((b) => b.box);
    // Every road, in short pieces.
    this.pieces = [];
    for (const r of world.network.roads) {
      const n = r.count;
      const pts = [];
      for (let i = 0; i < n + (r.closed ? EVERY : 0); i += EVERY) pts.push(i % n);
      if (!r.closed && (n - 1) % EVERY) pts.push(n - 1);
      for (let k = 0; k < pts.length - 1; k += PIECE) {
        const ids = pts.slice(k, k + PIECE + 1).filter((i) => !r.gone?.[i]);
        if (ids.length < 2) continue;
        const p = ids.map((i) => [r.points[i][0], r.points[i][1], r.tangents[i][0], r.tangents[i][1], halfWidthAt(r, i)]);
        const [mx, mz] = p[p.length >> 1];
        this.pieces.push({ p, x: mx, z: mz, r: Math.max(...p.map((q) => Math.hypot(q[0] - mx, q[1] - mz))) + 20, big: !!(r.motorway || r.slip || r.hws), ring: !!r.ring, ref: r.ref });
      }
    }
  }

  // Draws it in the rectangle (x, y, w, h) of `c`. `at`: { x, z, heading };
  // `route`, `progress`: the way to go, or null; `next`: the turn coming up
  // and `metres` to it; `night` 0 to 1; `speed` m/s; `names`: write the
  // places' names.
  draw(c, { x, y, w, h }, { at, route = null, progress = 0, next = null, metres = Infinity, destination = null, night = 0, speed = 0, accent = null, names = true }) {
    const T = night > 0.5 ? NIGHT : DAY;
    // Further back when you're going fast, nearer for a turn.
    const want = clamp(0.9 + speed / 45, 0.9, 1.5) * (metres < 110 ? 0.78 : 1);
    this.zoom = lerp(this.zoom ?? want, want, 0.12);
    const B = 34 * this.zoom;
    const H = 38 * this.zoom;
    const F = h * 0.86;
    const cx = x + w / 2;
    const cy = y + h * 0.52;
    const sh = Math.sin(at.heading);
    const ch = Math.cos(at.heading);
    // A place (and height above the ground) on the screen; null behind you.
    const project = (px, pz, up = 0) => {
      const rx = px - at.x;
      const rz = pz - at.z;
      const a = rx * sh + rz * ch + B;
      const depth = a * COS + (H - up) * SIN;
      if (a < -8 * this.zoom || depth < 4) return null;
      return [cx + (F * (rx * ch - rz * sh)) / depth, cy - (F * (a * SIN + (up - H) * COS)) / depth, depth];
    };
    const horizon = cy - F * (SIN / COS);

    c.save();
    c.beginPath();
    c.rect(x, y, w, h);
    c.clip();
    const sky = c.createLinearGradient(0, y, 0, Math.max(y + 1, horizon + 6));
    sky.addColorStop(0, T.sky[0]);
    sky.addColorStop(1, T.sky[1]);
    c.fillStyle = sky;
    c.fillRect(x, y, w, h);
    this._land(c, T, { x, y, w, h, cx, cy, F, B, H, horizon, at, sh, ch });

    // The roads near you: all their edges first, then their middles.
    const near = this.pieces.filter((p) => {
      const rx = p.x - at.x;
      const rz = p.z - at.z;
      const a = rx * sh + rz * ch;
      return a > -60 - p.r && a < FAR + p.r && Math.abs(rx * ch - rz * sh) < 90 + Math.max(0, a) * 0.8 + p.r;
    });
    const ribbon = (pts, grow, colour) => {
      const left = [];
      const right = [];
      const flush = () => {
        if (left.length > 1) {
          c.beginPath();
          left.forEach((q) => c.lineTo(q[0], q[1]));
          right.reverse().forEach((q) => c.lineTo(q[0], q[1]));
          c.closePath();
          c.fill();
        }
        left.length = right.length = 0;
      };
      c.fillStyle = colour;
      for (const [px, pz, tx, tz, hw] of pts) {
        const k = hw + grow;
        const l = project(px - tz * k, pz + tx * k);
        const r = project(px + tz * k, pz - tx * k);
        if (!l || !r) flush();
        else {
          left.push(l);
          right.push(r);
        }
      }
      flush();
    };
    near.sort((p, q) => p.big - q.big);
    for (const big of [false, true]) {
      for (const p of near) if (p.big === big) ribbon(p.p, 3, big ? T.motorwayEdge : p.ref ? T.aRoadEdge : T.edge);
      for (const p of near) if (p.big === big) ribbon(p.p, 0, big ? T.motorway : p.ref ? T.aRoad : T.road);
    }
    // Dashes down the middle of the ones right by you.
    for (const p of near) {
      if (p.ring || Math.hypot(p.x - at.x, p.z - at.z) > 170 + p.r) continue;
      for (let i = 0; i + 1 < p.p.length; i += 2) ribbon([p.p[i], p.p[i + 1]].map((q) => [q[0], q[1], q[2], q[3], 0.35]), 0, T.line);
    }
    if (route) this._route(c, T, ribbon, project, route, progress, next, accent);
    this._blocks(c, T, project, at, sh, ch);
    // Haze at the far edge.
    const haze = c.createLinearGradient(0, horizon - 1, 0, horizon + h * 0.16);
    haze.addColorStop(0, T.sky[1]);
    haze.addColorStop(1, `${T.sky[1]}00`);
    c.fillStyle = haze;
    c.fillRect(x, horizon - 1, w, h * 0.16 + 1);
    if (destination) this._pin(c, project, destination, h);
    if (names) this._numbers(c, project, near, at, sh, ch, h);
    if (names) this._names(c, T, project, at, sh, ch, h);
    this._car(c, project, at, sh, ch, accent);
    c.restore();
  }

  // The land's own picture, laid flat: a strip at a time, each at its
  // distance's size.
  _land(c, T, { x, y, w, h, cx, cy, F, B, H, horizon, at, sh, ch }) {
    c.fillStyle = T.land;
    c.fillRect(x, horizon, w, y + h - horizon);
    const g = this.ground;
    if (!g) return;
    const rows = Math.min(40, Math.ceil((y + h - horizon) / 5));
    const step = (y + h - horizon) / rows;
    const ahead = (sy) => {
      const r = (cy - sy) / F;
      return (H * (COS + r * SIN)) / Math.max(1e-3, SIN - r * COS) - B;
    };
    for (let k = 0; k < rows; k++) {
      const y0 = horizon + k * step;
      const a0 = ahead(y0 + step * 0.04);
      const a1 = ahead(y0 + step);
      if (a1 > FAR * 2.4) continue;
      const mid = (Math.min(a0, FAR * 4) + a1) / 2;
      const depth = (mid + B) * COS + H * SIN;
      const across = F / depth; // pixels a metre
      const along = step / Math.max(0.01, Math.min(a0, FAR * 4) - a1);
      const reach = Math.hypot(w / 2 / across, step / 2 / along) + 12;
      const mx = (at.x + sh * mid - g.x0) / g.mpp;
      const my = (g.z1 - (at.z + ch * mid)) / g.mpp;
      const m = reach / g.mpp;
      const sx = clamp(mx - m, 0, g.image.width - 2);
      const sy = clamp(my - m, 0, g.image.height - 2);
      const sw = Math.min(g.image.width, mx + m) - sx;
      const sh2 = Math.min(g.image.height, my + m) - sy;
      if (sw < 1 || sh2 < 1) continue;
      c.save();
      c.beginPath();
      c.rect(x, y0, w, step + 0.8);
      c.clip();
      c.translate(cx, y0 + step / 2);
      c.scale(across * g.mpp, along * g.mpp);
      c.rotate(-at.heading);
      c.translate(-mx, -my);
      c.drawImage(g.image, sx, sy, sw, sh2, sx, sy, sw, sh2);
      c.restore();
    }
    c.fillStyle = T.wash;
    c.fillRect(x, horizon, w, y + h - horizon);
  }

  _route(c, T, ribbon, project, route, progress, next, accent) {
    const pts = route.points;
    const strip = (from, to, hw) => {
      const out = [];
      for (let i = from; i <= to; i += 2) {
        const p = pts[i];
        const a = pts[Math.max(0, i - 2)];
        const b = pts[Math.min(pts.length - 1, i + 2)];
        const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        out.push([p.x, p.z, (b.x - a.x) / l, (b.z - a.z) / l, hw]);
      }
      return out;
    };
    const way = strip(Math.max(0, progress - 14), Math.min(pts.length - 1, progress + 260), 6);
    ribbon(way, 1.8, T.routeEdge);
    ribbon(way, 0, accent ?? T.route);
    // A white arrow through the next turn.
    if (!next || next.type === "arrive") return;
    const end = Math.min(pts.length - 4, (next.end ?? next.at) + 13);
    const from = Math.max(progress, next.at - 12);
    if (end <= from || end - progress > 170) return;
    const arrow = strip(from, end, 2.3);
    ribbon(arrow, 0, "#ffffff");
    const [px, pz, tx, tz] = arrow[arrow.length - 1];
    const tip = [
      [px + tx * 13, pz + tz * 13],
      [px + tz * 7, pz - tx * 7],
      [px - tz * 7, pz + tx * 7],
    ].map(([u, v]) => project(u, v));
    if (tip.includes(null)) return;
    c.fillStyle = "#ffffff";
    c.beginPath();
    tip.forEach((q) => c.lineTo(q[0], q[1]));
    c.closePath();
    c.fill();
  }

  // The towns' buildings, furthest first.
  _blocks(c, T, project, at, sh, ch) {
    const list = [];
    for (const b of this.buildings) {
      const [x0, x1, z0, z1] = b.box;
      const rx = (x0 + x1) / 2 - at.x;
      const rz = (z0 + z1) / 2 - at.z;
      const a = rx * sh + rz * ch;
      if (a < -10 || a > 330 || Math.abs(rx * ch - rz * sh) > 60 + a * 0.75) continue;
      list.push([a, b]);
    }
    list.sort((p, q) => q[0] - p[0]);
    for (const [, b] of list.slice(-70)) {
      const [x0, x1, z0, z1] = b.box;
      const up = Math.min(30, b.floors * 2.6); // (none so tall it hides the road)
      const low = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map((q) => project(...q));
      const high = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map((q) => project(...q, up));
      if (low.includes(null) || high.includes(null)) continue;
      const fill = (q, colour) => {
        c.fillStyle = colour;
        c.beginPath();
        q.forEach((p) => c.lineTo(p[0], p[1]));
        c.closePath();
        c.fill();
      };
      c.globalAlpha = 0.88;
      // The walls that face you, then the roof.
      const sides = [
        [0, 1, at.z < z0],
        [1, 2, at.x > x1],
        [2, 3, at.z > z1],
        [3, 0, at.x < x0],
      ];
      for (const [i, j, seen] of sides) if (seen) fill([low[i], low[j], high[j], high[i]], T.wall[i % 2]);
      fill(high, T.roof);
      c.globalAlpha = 1;
    }
  }

  _pin(c, project, d, h) {
    const q = project(d.x, d.z);
    if (!q || q[2] > FAR * 1.6) return;
    const s = clamp((h * 4.2) / q[2], h * 0.05, h * 0.12);
    c.beginPath();
    c.arc(q[0], q[1] - s * 1.7, s, Math.PI * 0.85, Math.PI * 2.15);
    c.lineTo(q[0], q[1]);
    c.closePath();
    c.fillStyle = "#e2382c";
    c.fill();
    c.lineWidth = Math.max(1, s * 0.16);
    c.strokeStyle = "#ffffff";
    c.stroke();
    c.beginPath();
    c.arc(q[0], q[1] - s * 1.75, s * 0.4, 0, Math.PI * 2);
    c.fillStyle = "#ffffff";
    c.fill();
  }

  // The numbers of the A roads ahead of you, each once.
  _numbers(c, project, near, at, sh, ch, h) {
    const list = [];
    for (const p of near) {
      if (!p.ref) continue;
      for (const [x, z] of p.p) {
        const a = (x - at.x) * sh + (z - at.z) * ch;
        if (a > 45 && a < 260) list.push([Math.abs(a - 90), p.ref, x, z]);
      }
    }
    list.sort((p, q) => p[0] - q[0]);
    const said = new Set();
    for (const [, ref, x, z] of list) {
      if (said.has(ref) || said.size > 2) continue;
      const q = project(x, z);
      if (!q) continue;
      said.add(ref);
      drawRoadNumber(c, ref, q[0], q[1], Math.max(9, h * 0.08));
    }
  }

  // The towns and sights ahead of you, the nearest few.
  _names(c, T, project, at, sh, ch, h) {
    const list = [];
    for (const p of PLACES) {
      if (p.sea || p.strip || p.street || p.trap || p.station || p.carPark || p.track) continue;
      const rx = p.x - at.x;
      const rz = p.z - at.z;
      const a = rx * sh + rz * ch;
      if (a < 10 || a > FAR || Math.abs(rx * ch - rz * sh) > 40 + a * 0.6) continue;
      list.push([a, p]);
    }
    list.sort((p, q) => p[0] - q[0]);
    const size = Math.max(9, h * 0.062);
    c.font = `700 ${size}px -apple-system, Segoe UI, sans-serif`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.lineJoin = "round";
    const written = [];
    for (const [, p] of list) {
      const q = project(p.x, p.z, p.landmark ? 26 : 14);
      const half = c.measureText(p.name).width / 2;
      // (Never over one another.)
      if (!q || written.some((o) => Math.abs(o[1] - q[1]) < size * 1.2 && Math.abs(o[0] - q[0]) < half + o[2] + 4)) continue;
      written.push([q[0], q[1], half]);
      if (written.length > 3) break;
      c.lineWidth = size * 0.3;
      c.strokeStyle = T.halo;
      c.strokeText(p.name, q[0], q[1]);
      c.fillStyle = p.landmark ? (T === DAY ? "#7a3d16" : "#ffc08a") : T.ink;
      c.fillText(p.name, q[0], q[1]);
    }
  }

  // You: an arrow lying on the road, with a little thickness and a shadow.
  _car(c, project, at, sh, ch, accent) {
    const s = 5.4 * this.zoom;
    const at2 = (f, r, up) => project(at.x + sh * f * s + ch * r * s, at.z + ch * f * s - sh * r * s, up);
    const shape = (up, grow) => [[1.5, 0], [-1, 1], [-0.45, 0], [-1, -1]].map(([f, r]) => at2(f * grow, r * grow, up));
    const fill = (q, colour) => {
      if (q.includes(null)) return;
      c.fillStyle = colour;
      c.beginPath();
      q.forEach((p) => c.lineTo(p[0], p[1]));
      c.closePath();
      c.fill();
    };
    fill(shape(0, 1.3), "rgba(0, 0, 0, 0.3)");
    fill(shape(1.6, 1.24), "#ffffff");
    const top = shape(2.4, 1);
    fill(top, accent ?? "#1f6dff");
    // (Its right half in shade.)
    fill([top[0], top[1], top[2]], "rgba(0, 0, 0, 0.22)");
  }
}
