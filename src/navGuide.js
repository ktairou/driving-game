import { directions, inWords } from "./directions.js";
import { lanesOf } from "./world/motorway.js";
import { ROAD_SAMPLE_STEP as STEP } from "./world/layout.js";
import { speedLimitAt } from "./world/trafficLights.js";
import { farWords, speak } from "./voice.js";

// What the sat nav knows on the way somewhere: the next turn and how far it
// is, which lanes to be in, and how far and how long to the end. One of these
// feeds both the panel on the screen (navPanel.js) and the car's own sat nav
// (car/satnav.js). It speaks the turns too.

const LANES_FROM = 320; // metres before a turn that its lanes show

export class NavGuide {
  constructor({ settings, daynight }) {
    this.settings = settings;
    this.daynight = daynight;
    this.route = null;
    this.state = null;
  }

  // `guide`: { route, progress, name } or null; `speed` in m/s; `aloud`:
  // whether to speak. Gives back (and keeps in `state`) null or { next (a
  // direction: directions.js), metres (to it), then (the one right after it,
  // or null), lanes ([{ way, on }], left to right, or null), left (metres to
  // the end), seconds (to the end), arrive (the game's clock then), name }.
  update(guide, speed, aloud) {
    if (!guide?.route?.points?.length) {
      this.route = this.state = null;
      return null;
    }
    if (guide.route !== this.route) this._learn(guide.route);
    const at = Math.min(guide.progress ?? 0, this.times.length - 1);
    while (this.k < this.list.length - 1 && at >= (this.list[this.k].end ?? this.list[this.k].at)) this.k++;
    while (this.k > 0 && at < (this.list[this.k - 1].end ?? this.list[this.k - 1].at)) this.k--;
    const next = this.list[this.k];
    // (Going round a roundabout, the way out of it is what's next.)
    const going = next.type === "roundabout" && at >= next.at;
    const metres = Math.max(0, ((going ? next.end : next.at) - at) * STEP);
    const after = this.list[this.k + 1];
    const then = after && after.type !== "arrive" && (after.at - (next.end ?? next.at)) * STEP < 130 ? after : null;
    const seconds = this.times[this.times.length - 1] - this.times[at];
    this.state = {
      next,
      going,
      metres,
      then,
      lanes: metres < LANES_FROM ? this._lanes(next) : null,
      left: (this.times.length - 1 - at) * STEP,
      seconds,
      arrive: this.daynight.clockIn(seconds),
      name: guide.name ?? "",
    };
    if (aloud) this._say(this.state, speed);
    return this.state;
  }

  _learn(route) {
    this.route = route;
    this.list = directions(route);
    this.k = 0;
    // How long it takes to each point, at a little under the limit, slower
    // round the turns.
    const pts = route.points;
    const slow = new Uint8Array(pts.length);
    for (const d of this.list) {
      if (d.type === "join" || d.type === "exit") continue;
      for (let i = Math.max(0, d.at - 12); i <= Math.min(pts.length - 1, (d.end ?? d.at) + 6); i++) slow[i] = 1;
    }
    this.times = new Float32Array(pts.length);
    let limit = 70;
    for (let i = 1; i < pts.length; i++) {
      if (i % 10 === 1) limit = Math.min(140, speedLimitAt(pts[i].x, pts[i].z));
      this.times[i] = this.times[i - 1] + STEP / (slow[i] ? 9 : (limit / 3.6) * 0.8);
    }
  }

  // The lanes of the road you're on, and which to take for what's next.
  _lanes(d) {
    if (d.type === "arrive" || d.type === "join") return null;
    const road = this.route.points[Math.max(0, d.at - 2)].road;
    const n = road.slip ? 1 : lanesOf(road);
    if (n < 2) return null;
    return Array.from({ length: n }, (_, i) => {
      const way = i === 0 && d.side !== "right" ? "left" : i === n - 1 && d.side !== "left" ? "right" : "";
      const on = d.side === "left" ? i === 0 : d.side === "right" ? i === n - 1 : true;
      return { way: d.side ? (on ? d.side : "") : d.type === "roundabout" ? "" : way, on };
    });
  }

  _say({ next, going, metres }, speed) {
    if (!this.settings.sound || going || next.type === "arrive") return;
    const words = inWords(next);
    if (!next.saidFar && metres < Math.max(170, speed * 9) && metres > Math.max(90, speed * 4.5)) {
      next.saidFar = true;
      speak(`In ${farWords(metres, this.settings.units)}, ${words}.`);
    } else if (!next.saidNear && metres < Math.max(45, speed * 3.2)) {
      next.saidNear = next.saidFar = true;
      speak(`${words[0].toUpperCase()}${words.slice(1)}.`);
    }
  }
}

// A distance for the screen: metres, then km (or yards, then miles).
export function distText(m, mph) {
  if (mph) return m < 320 ? `${Math.round(m / 0.9144 / 10) * 10} yd` : `${(m / 1609.34).toFixed(1)} mi`;
  return m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`;
}

const NTH = ["", "1st", "2nd", "3rd", "4th", "5th"];

// What to do, in a few words for the screen.
export function shortWords({ next, going, name }) {
  const ref = next.road?.ref;
  if (next.type === "turn") return `Turn ${next.side}${ref ? ` onto the ${ref}` : ""}`;
  if (next.type === "roundabout") return going ? "Leave here" : `Take the ${NTH[next.exit] ?? `${next.exit}th`} exit${ref ? ` · ${ref}` : ""}`;
  if (next.type === "slip") return "To the motorway";
  if (next.type === "join") return "Join the motorway";
  if (next.type === "exit") return next.number ? `Exit at junction ${next.number}` : "Take the exit";
  return name || "Arrive";
}

// The arrow for a direction, in a square `s` wide about (x, y).
export function drawTurn(c, d, x, y, s, colour = "#ffffff", dim = "rgba(255,255,255,0.4)") {
  c.save();
  c.translate(x, y);
  c.scale(s / 100, s / 100);
  c.lineCap = "butt";
  c.lineJoin = "round";
  c.lineWidth = 15;
  const head = (hx, hy, a) => {
    c.save();
    c.translate(hx, hy);
    c.rotate(a);
    c.beginPath();
    c.moveTo(0, -24);
    c.lineTo(22, 4);
    c.lineTo(-22, 4);
    c.closePath();
    c.fill();
    c.restore();
  };
  c.strokeStyle = c.fillStyle = colour;
  if (d.type === "arrive") {
    // A chequered flag.
    c.fillRect(-30, -42, 8, 86);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
      c.fillStyle = (i + j) % 2 ? dim : colour;
      c.fillRect(-22 + i * 14, -42 + j * 14, 14, 14);
    }
  } else if (d.type === "roundabout") {
    const R = 21;
    const a = d.turn;
    c.strokeStyle = dim;
    c.lineWidth = 11;
    c.beginPath();
    c.arc(0, 2, R, 0, Math.PI * 2);
    c.stroke();
    // In at the bottom, round to the way out (clockwise where you drive on the left).
    const left = d.drive === "left";
    c.strokeStyle = colour;
    c.lineWidth = 14;
    c.beginPath();
    c.moveTo(0, 48);
    c.lineTo(0, 2 + R);
    c.arc(0, 2, R, Math.PI / 2, a - Math.PI / 2, !left);
    c.lineTo(Math.sin(a) * 36, 2 - Math.cos(a) * 36);
    c.stroke();
    head(Math.sin(a) * 34, 2 - Math.cos(a) * 34, a);
  } else if (d.type === "join" || d.type === "exit") {
    // Two roads running together, or one leaving the other.
    const s1 = d.side === "left" ? -1 : 1;
    c.strokeStyle = dim;
    c.beginPath();
    c.moveTo(d.type === "join" ? 16 * s1 : -14 * s1, 46);
    c.lineTo(d.type === "join" ? 16 * s1 : -14 * s1, -44);
    c.stroke();
    c.strokeStyle = colour;
    c.beginPath();
    if (d.type === "join") {
      c.moveTo(-24 * s1, 46);
      c.bezierCurveTo(-24 * s1, 10, 16 * s1, 14, 16 * s1, -22);
      c.stroke();
      head(16 * s1, -22, 0);
    } else {
      c.moveTo(-14 * s1, 46);
      c.bezierCurveTo(-14 * s1, 8, 18 * s1, 10, 24 * s1, -18);
      c.stroke();
      head(24 * s1, -18, 0.3 * s1);
    }
  } else {
    // Up, then off at the angle it turns.
    const a = Math.max(-2.4, Math.min(2.4, d.turn));
    const ex = Math.sin(a) * 36;
    const ey = -4 - Math.cos(a) * 36;
    const ox = -ex * 0.4;
    c.beginPath();
    c.moveTo(ox, 46);
    c.lineTo(ox, 8);
    c.quadraticCurveTo(ox, -4, ox + Math.sin(a) * 14, -4 - Math.cos(a) * 14);
    c.lineTo(ox + ex, ey);
    c.stroke();
    head(ox + ex, ey, a);
  }
  c.restore();
}

// One lane's arrow ("left", "right" or "" for straight on), in a box w by h.
export function drawLane(c, { way, on }, x, y, w, h, colour = "#ffffff", dim = "rgba(255,255,255,0.32)") {
  c.save();
  c.translate(x + w / 2, y + h / 2);
  c.scale(h / 40, h / 40);
  c.strokeStyle = c.fillStyle = on ? colour : dim;
  c.lineWidth = 5;
  c.beginPath();
  const s = way === "left" ? -1 : way === "right" ? 1 : 0;
  if (s) {
    c.moveTo(-4 * s, 17);
    c.lineTo(-4 * s, 0);
    c.quadraticCurveTo(-4 * s, -7, 3 * s, -7);
    c.stroke();
    c.beginPath();
    c.moveTo(12 * s, -7);
    c.lineTo(2 * s, -15);
    c.lineTo(2 * s, 1);
  } else {
    c.moveTo(0, 17);
    c.lineTo(0, -6);
    c.stroke();
    c.beginPath();
    c.moveTo(0, -17);
    c.lineTo(8, -5);
    c.lineTo(-8, -5);
  }
  c.closePath();
  c.fill();
  c.restore();
}
