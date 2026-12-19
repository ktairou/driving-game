import { ROAD_SAMPLE_STEP } from "./world/layout.js";

// Turns a route (navigation.js) into directions: what to do, and where, as
// the teacher (lessons.js) and the sat nav say it.
//
// Each: { at (its point on the route), type, turn (radians, + to the right),
//   side ("left", "right" or "" for straight on), road (the one you end up on) }
//   type: "turn"        at a junction or crossroads (only where you turn)
//         "roundabout"  with exit (1, 2...), end (the point you leave it) and drive (the side you drive on)
//         "slip"        onto a slip road leading to a motorway
//         "join"        from a slip road onto the motorway
//         "exit"        off a motorway onto a slip road
//         "arrive"      the end

const BEFORE = 9; // points looked back (and on) for which way the road goes
const TURN = 0.6; // radians: less than this is carrying straight on

export function directions(route) {
  const pts = route.points;
  const n = pts.length;
  const heading = (i, j) => {
    const a = pts[Math.max(0, Math.min(n - 1, i))];
    const b = pts[Math.max(0, Math.min(n - 1, j))];
    return Math.atan2(b.x - a.x, b.z - a.z);
  };
  const turned = (from, to) => {
    const d = to - from;
    return Math.atan2(Math.sin(d), Math.cos(d));
  };
  const sideOf = (t) => (t > TURN ? "right" : t < -TURN ? "left" : "");
  const out = [];
  for (let k = 1; k < n; k++) {
    const a = pts[k - 1].road;
    const b = pts[k].road;
    if (a === b) continue;
    if (b.ring) {
      // Round it to where the route leaves: how many ways off it passes.
      let e = k;
      while (e < n && pts[e].road === b) e++;
      if (e >= n) break;
      const turn = turned(heading(k - 14, k - 5), heading(e + 4, e + 14));
      out.push({ at: k, end: e, type: "roundabout", turn, side: sideOf(turn), exit: exitNumber(b, pts[k].i, pts[e - 1].i), drive: b.drive, road: pts[e].road });
      k = e;
      continue;
    }
    const turn = turned(heading(k - BEFORE - 3, k - 4), heading(k + 4, k + BEFORE + 3));
    const side = sideOf(turn);
    if (b.slip && b.slip.motorway !== a) out.push({ at: k, type: "slip", turn, side: side || (turn > 0 ? "right" : "left"), road: b });
    else if (a.slip && a.slip.motorway === b) out.push({ at: k, type: "join", turn: 0, side: b.drive === "left" ? "right" : "left", road: b });
    else if (b.slip) out.push({ at: k, type: "exit", turn: 0, side: b.drive === "left" ? "left" : "right", road: b, number: b.slip.number });
    else if (side) out.push({ at: k, type: "turn", turn, side, road: b });
  }
  out.push({ at: n - 1, type: "arrive", turn: 0, side: "", road: pts[n - 1].road });
  // (A quick pair of changes at one junction counts once.)
  return out.filter((d, i) => !(d.type === "turn" && out[i - 1]?.type === "turn" && d.at - out[i - 1].at < 6));
}

// Which exit it is, counting the ways off a roundabout as you go round.
function exitNumber(ring, from, to) {
  const n = ring.count;
  const way = ring.oneWay;
  const round = (k) => (((k - from) * way) % n + n) % n;
  const goal = round(to);
  let count = 0;
  for (const arm of ring.ring.arms) {
    const d = round(arm.k);
    if (d > 4 && d <= goal + 4) count++;
  }
  return Math.max(1, count);
}

// Metres along the route from point i to point j.
export const metresBetween = (i, j) => (j - i) * ROAD_SAMPLE_STEP;

const NTH = ["", "first", "second", "third", "fourth", "fifth"];

// In words, for speaking: "turn left", "take the second exit".
export function inWords(d) {
  const onto = d.road?.ref ? ` onto the ${d.road.ref}` : "";
  if (d.type === "turn") return `turn ${d.side}${onto}`;
  if (d.type === "roundabout") return `at the roundabout, take the ${NTH[d.exit] ?? `${d.exit}th`} exit${onto && `,${onto}`}`;
  if (d.type === "slip") return `turn ${d.side} onto the slip road`;
  if (d.type === "join") return "join the motorway";
  if (d.type === "exit") return d.number ? `leave the motorway at junction ${d.number}` : "leave the motorway";
  return "you'll arrive";
}
