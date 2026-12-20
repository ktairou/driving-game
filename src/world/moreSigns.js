import { ISLANDS, ROAD_SAMPLE_STEP as STEP, TOWNS } from "./layout.js";
import { inTown } from "./road.js";
import { fieldAt } from "./farmland.js";
import { halfWidthAt } from "./motorway.js";

// The rest of the road signs (roadSigns.js draws them with its own):
//   - a welcome to each town, on every road into it, and to each country;
//   - how far on the next towns are, as you leave one;
//   - what's coming up and how far: forests, car parks, fuel, shops...
//   - Give way or Stop where a road ends at another, "No entry" the wrong way
//     up a slip road, and a warning before the junction on the road it joins;
//   - warnings: wind on the big bridges, tractors, children by the parks;
//   - the streets' names on their corners.

// What a place is, by its picture: its board's colour.
const KINDS = { tree: "brown", track: "brown", paw: "brown", fair: "brown", parking: "blue", pump: "blue", trolley: "navy" };
const metres = (m) => (m >= 950 ? `${(m / 1000).toFixed(m % 1000 > 49 && m % 1000 < 951 ? 1 : 0)} km` : `${Math.round(m / 50) * 50} m`);

const WELCOME = {
  britain: ["Welcome to", "Please drive carefully"],
  france: ["Bienvenue à", "Roulez doucement"],
  egypt: ["Welcome to", "Drive safely"],
  usa: ["Welcome to", "Drive safely"],
};
const COUNTRY = { britain: ["Welcome to", "Britain", "Drive on the left"], france: ["Bienvenue en", "France", "Drive on the right"], egypt: ["Welcome to", "Egypt", "Drive on the right"], usa: ["Welcome to", "the USA", "Drive on the right"] };

// Each town's streets: the main one, then the back streets (layout.js, in order).
const STREETS = {
  Kingsford: ["High Street", "Bramble Lane", "Mill Road", "Station Road"],
  Ashby: ["Market Street", "Church Lane", "Orchard Road", "Duck Street"],
  Paris: ["Avenue de la Tour", "Rue des Fleurs", "Rue du Pain", "Rue Petite"],
  Belleville: ["Grande Rue", "Rue du Moulin", "Rue du Lac", "Rue des Chats"],
  "Al Nahr": ["Nile Street", "Palm Street", "Date Street"],
  "Al Wadi": ["Desert Road", "Lotus Street", "Falcon Street", "Sand Lane"],
  Downtown: ["Main Street", "2nd Avenue", "3rd Avenue", "Broadway"],
  Springfield: ["Main Street", "Maple Drive", "Oak Drive"],
};

// `tools`: roadSigns.js's { put, free, beside, islandOf }. `places`: what to
// point out, [{ name, kind, x, z }] (x, z on or near the road it's on).
export function planMoreSigns(world, places, { put, free, beside, islandOf }) {
  const net = world.network;
  const edge = (road, k) => halfWidthAt(road, k);
  const wrap = (road, k) => (road.closed ? ((k % road.count) + road.count) % road.count : k);
  // Puts `sign` beside the road at the first of `tries` (samples) with room.
  const first = (sign, road, dir, tries, { off = 1.9, gap = 24, clear = 6, test = null, drop = 2.2 } = {}) => {
    for (const t of tries) {
      const k = wrap(road, Math.round(t));
      if (k < 3 || k > road.count - 4) continue;
      const p = onTarmac(beside(world, road, k, dir, edge(road, k) + off, drop));
      if (!free(p, gap) || (test && !test(p, k))) continue;
      put({ isl: islandOf(road, k), ...sign }, p, clear);
      return k;
    }
    return null;
  };
  // (Never on the tarmac where two roads' edges curve into each other.)
  const onTarmac = (p) => (p && world.surface.road(p.x, p.z)?.core ? null : p);
  const steps = (from, dir, list) => list.map((m) => from + (dir * m) / STEP);

  // --- Towns: in, and out ---
  for (const town of TOWNS) {
    const isl = town.island;
    const usa = isl === "usa";
    for (const road of net.roads) {
      if (road.style || road.lanes || road.motorway || road.slip || road.island !== isl) continue;
      const n = road.count;
      const inside = (k) => {
        const [x, z] = road.points[wrap(road, k)];
        return Math.abs(x - town.cx) < town.hx && Math.abs(z - town.cz) < town.hz;
      };
      for (const dir of [1, -1]) {
        for (let q = 0; q < n; q++) {
          const k = dir > 0 ? q : n - 1 - q;
          if (!road.closed && (k + dir < 0 || k + dir >= n)) continue;
          const [a, b] = [inside(k), inside(k + dir)];
          if (!a && b) {
            const [hello, care] = WELCOME[isl];
            first({ kind: "board", back: usa ? "usGreen" : "white", lines: [[hello, 0.62], [town.name, 1.15], [care, 0.5]], ink: usa ? "#ffffff" : "#141414" }, road, dir, steps(k, -dir, [14, 20, 28, 8, 36, 46]), { off: 2.6, clear: 8, gap: 14 });
          } else if (a && !b) {
            // The next towns along it, and how far by this road.
            const next = [];
            for (let s = 60; s < n && next.length < 2; s++) {
              const m = road.closed ? wrap(road, k + dir * s) : k + dir * s;
              if (m < 0 || m >= n) break;
              const [x, z] = road.points[m];
              const t = TOWNS.find((o) => o !== town && Math.abs(x - o.cx) < o.hx && Math.abs(z - o.cz) < o.hz);
              if (t && !next.some((o) => o[0] === t.name)) next.push([t.name, metres(s * STEP)]);
            }
            if (next.length) first({ kind: "distances", lines: next, back: { britain: "green", france: "blue", egypt: "navy", usa: "usGreen" }[isl] }, road, dir, steps(k, dir, [70, 84, 100, 120, 56, 140]), { off: 2.6, clear: 7 });
          }
        }
      }
    }
  }

  // --- Countries: at the end of each bridge ---
  for (const road of net.roads) {
    if (road.motorway || road.slip || !road.country) continue;
    for (const dir of [1, -1]) {
      for (let q = 5; q < road.count - 5; q++) {
        const k = dir > 0 ? q : road.count - 1 - q;
        if (!road.bridge[k] || road.bridge[k + dir] || road.rivers?.[k]) continue;
        const isl = world.islandAt(...road.points[Math.max(0, Math.min(road.count - 1, k + dir * 24))])?.def.id;
        if (!isl) continue;
        const [a, b, c] = COUNTRY[isl];
        first({ kind: "board", isl, back: "blue", lines: [[a, 0.62], [b, 1.25], [c, 0.5]], ink: "#ffffff", flag: isl }, road, dir, steps(k, dir, [30, 40, 50, 64, 80]), { off: 2.8, clear: 8, drop: 4 });
      }
      // (Windy up there.)
      for (let q = 40; q < road.count - 60; q++) {
        const k = dir > 0 ? q : road.count - 1 - q;
        if (road.bridge[k] || !road.bridge[k + dir] || !road.bridge[k + dir * 40]) continue;
        first({ kind: "warning", what: "wind" }, road, dir, steps(k, -dir, [30, 44, 60, 80]), { drop: 4 });
        break;
      }
    }
  }

  // --- What's coming up ---
  for (const p of places) {
    const at = net.nearest(p.x, p.z);
    if (!at || at.road.motorway || at.road.slip) continue;
    const { road, index } = at;
    for (const dir of [1, -1]) {
      for (const m of [300, 340, 260, 220, 380, 180, 420]) {
        const k = index - (dir * m) / STEP;
        const lines = [[p.name, 0.8], [metres(m), 0.7]];
        if (first({ kind: "ahead", back: KINDS[p.kind], picture: p.kind, lines }, road, dir, [k], { clear: 7, gap: 30, test: (q, i) => !net.isNearMeeting(...road.points[i], 30) }) !== null) break;
      }
    }
  }

  // --- Where a road ends at another ---
  for (const j of net.junctions) {
    const { road, other } = j;
    if (!road.slip && (road.style || road.motorway || road.track || road.strip)) continue;
    const isl = islandOf(road, j.end);
    if (!isl) continue;
    const toward = j.end ? 1 : -1;
    const room = (edge(other, j.at) + 5) / STEP;
    if (road.slip) {
      // (Off the motorway: nobody goes up it this way.)
      if (j.oneWay === "out") for (const s of [1, -1]) {
          for (const k of [room + 5, room + 8, room + 12].map(Math.round)) {
            const p = onTarmac(beside(world, road, k, 1, s * (edge(road, k) + 1.5), 4, 4));
            if (!free(p, 4)) continue;
            put({ kind: "noentry", isl }, p, 0);
            break;
          }
        }
      continue;
    }
    const [x, z] = road.points[j.end ? road.count - 1 : 0];
    const town = inTown(x, z, 40);
    // (Traffic lights stand at the others in town: trafficLights.js.)
    if (!town || road.back) first({ kind: isl === "usa" ? "stop" : "giveway", isl }, road, toward, [0, 2, 4, 7, 10].map((q) => (j.end ? road.count - 1 - room - q : room + q)), { off: town ? 0.9 : 1.6, gap: 4, clear: town ? 0 : 5 });
    if (town || other.style || other.motorway || other.slip) continue;
    // A side road ahead, on the road it joins.
    const k = Math.max(4, Math.min(road.count - 5, j.end ? road.count - 20 : 20));
    const [ox, oz] = road.points[k];
    const [px, pz] = other.points[j.at];
    const [tx, tz] = other.tangents[j.at];
    const right = (ox - px) * tz - (oz - pz) * tx > 0 ? 1 : -1; // (+1: it goes off to the right, going up the other's samples)
    for (const dir of [1, -1]) first({ kind: "warning", what: "side", mirror: right * dir < 0 }, other, dir, steps(j.at, -dir, [110, 124, 96, 140, 84, 160]), { gap: 34, test: (p, i) => !net.isNearMeeting(...other.points[i], 30) });
  }

  // --- The streets' names, at the corners of the back streets ---
  for (const town of TOWNS) {
    const [main, ...backs] = STREETS[town.name];
    const isl = town.island;
    const look = isl === "usa" ? { back: "usGreen", ink: "#ffffff" } : isl === "france" ? { back: "blue", ink: "#ffffff" } : { back: "white", ink: "#141414" };
    town.back.forEach((b, n) => {
      const road = net.roads.find((r) => r.id === b.id);
      if (!road || !backs[n]) return;
      for (const end of [0, 1]) {
        const j = net.junctions.find((q) => q.road === road && !!q.end === !!end);
        if (!j) continue;
        const room = Math.round((edge(j.other, j.at) + 2.4) / STEP);
        for (const q of [room, room + 1, room + 2, room + 4, room + 6, room + 8]) {
          const k = end ? road.count - 1 - q : q;
          // (On the far side from the Give way sign, facing the street it comes out on.)
          const p = onTarmac(beside(world, road, k, end ? -1 : 1, edge(road, k) + 1.2));
          if (!free(p, 3)) continue;
          put({ kind: "street", isl, lines: [[backs[n], 0.62]], ...look }, p, 0);
          break;
        }
      }
    });
    // The main street's own, here and there along it.
    const at = net.nearest(town.cx, town.street.z);
    for (const s of [-1, 1]) for (const dir of [1, -1]) first({ kind: "street", isl, lines: [[main, 0.62]], ...look }, at.road, dir, [0, 12, 24, -12].map((q) => at.index + s * 46 + q), { off: 1.1, gap: 8, clear: 0 });
  }

  // --- Tractors by the fields, children by the towns' edges ---
  for (const road of net.roads) {
    if (road.style || road.lanes || road.track || road.motorway || road.slip) continue;
    const island = ISLANDS.find((i) => i.id === road.island);
    for (const dir of [1, -1]) {
      let since = 300;
      for (let q = 20; q < road.count - 20; q += 2) {
        const k = dir > 0 ? q : road.count - 1 - q;
        since += STEP * 2;
        const [x, z] = road.points[k];
        const [tx, tz] = road.tangents[k];
        const near = !inTown(x, z, 0) && inTown(x, z, 26);
        const isl = world.islandAt(x, z);
        if (near && since > 200 && !road.bridge[k]) {
          if (first({ kind: "warning", what: "children" }, road, dir, [k], { gap: 26 }) !== null) since = 0;
        } else if (since > 620 && island?.fields && isl && !inTown(x, z, 40)) {
          const farm = [1, -1].some((s) => (fieldAt(isl, x + tz * s * 45, z - tx * s * 45)?.farm ?? 0) > 0.6);
          if (farm && first({ kind: "warning", what: "tractor" }, road, dir, [k], { gap: 45, test: (p, i) => !net.isNearMeeting(...road.points[i], 50) }) !== null) since = 0;
        }
      }
    }
  }
}

// --- Drawing them ------------------------------------------------------

// `t`: roadSigns.js's tools for one sign: { panel, shape, picture, post,
// rounded, pictures, LINE }.
export function buildMoreSign(s, t) {
  const { panel, shape, picture, post, rounded, pictures, LINE } = t;
  const word = (text, size, a, y, ink, align = 0) => {
    const box = pictures.word(text, ink);
    const w = box.aspect * LINE * size;
    picture(box, a - (align * w) / 2, y, w, LINE * size);
    return w;
  };
  const wide = (text, size, ink) => pictures.word(text, ink).aspect * LINE * size;

  if (s.kind === "giveway") {
    const y = 2.2;
    const tri = (r) => rounded([0, 1, 2].map((k) => [Math.sin((k * 2 * Math.PI) / 3) * r, y - Math.cos((k * 2 * Math.PI) / 3) * r]), 0.1);
    shape(tri(0.8), "red", true);
    shape(tri(0.53), "white");
    if (s.isl === "britain") word("GIVE WAY", 0.28, 0, y + 0.1, "#141414");
    post(0, y + 0.2);
    return true;
  }
  if (s.kind === "stop") {
    const y = 2.25;
    const oct = (r) => Array.from({ length: 8 }, (_, k) => [Math.cos((k + 0.5) * (Math.PI / 4)) * r, y + Math.sin((k + 0.5) * (Math.PI / 4)) * r]);
    shape(oct(0.56), "white", true);
    shape(oct(0.51), "red");
    word("STOP", 0.62, 0, y, "#ffffff");
    post(0, y + 0.3);
    return true;
  }
  if (s.kind === "noentry") {
    const y = 2.1;
    shape(Array.from({ length: 20 }, (_, k) => [Math.cos((k * Math.PI) / 10) * 0.5, y + Math.sin((k * Math.PI) / 10) * 0.5]), "red", true);
    panel(-0.36, 0.36, y - 0.09, y + 0.09, 0.02, "white");
    post(0, y + 0.3);
    return true;
  }
  if (s.kind === "street") {
    const [[text, size]] = s.lines;
    const w = wide(text, size, s.ink) + 0.2;
    const high = s.isl === "usa" || s.isl === "egypt";
    const y = high ? 2.5 : 0.95;
    panel(-w / 2, w / 2, y - 0.23, y + 0.23, 0.04, s.back === "white" ? "black" : "white", true);
    panel(-w / 2 + 0.03, w / 2 - 0.03, y - 0.2, y + 0.2, 0.03, s.back);
    word(text, size, 0, y, s.ink);
    if (high) post(0, y + 0.22, 0.04);
    else for (const a of [-w * 0.38, w * 0.38]) post(a, y + 0.1, 0.035);
    return true;
  }
  if (s.kind === "board" || s.kind === "distances" || s.kind === "ahead") {
    const ink = s.ink ?? "#ffffff";
    const foot = 1.2;
    const heights = s.lines.map((l) => (s.kind === "distances" ? 0.6 : l[1] * LINE * 1.12));
    const tall = heights.reduce((a, b) => a + b, 0) + 0.28;
    const pic = s.picture ? 0.86 : 0;
    const inner = s.kind === "distances" ? Math.max(...s.lines.map(([a, b]) => wide(a, 0.95, ink) + wide(b, 0.95, ink) + 0.5)) : Math.max(...s.lines.map(([a, q]) => wide(a, q, ink)));
    const w = inner + pic + (pic ? 0.55 : 0.4);
    const h = Math.max(tall, pic + 0.28);
    const out = s.out * Math.max(0, w / 2 - 1.5);
    const [a0, a1] = [out - w / 2, out + w / 2];
    panel(a0, a1, foot, foot + h, 0.12, s.back === "white" ? "black" : "white", true);
    panel(a0 + 0.05, a1 - 0.05, foot + 0.05, foot + h - 0.05, 0.09, s.back);
    if (pic) picture(pictures.picture(s.picture), a0 + 0.16 + pic / 2, foot + h / 2, pic, pic);
    const mid = a0 + (pic ? pic + 0.32 : 0.2) + inner / 2;
    let y = foot + h / 2 + heights.reduce((a, b) => a + b, 0) / 2;
    s.lines.forEach((l, i) => {
      const ly = y - heights[i] / 2;
      if (s.kind === "distances") {
        word(l[0], 0.95, a0 + 0.2, ly, ink, -1);
        word(l[1], 0.95, a1 - 0.2, ly, ink, 1);
      } else word(l[0], l[1], mid, ly, ink);
      y -= heights[i];
    });
    for (const a of w > 1.8 ? [out - w * 0.32, out + w * 0.32] : [out]) post(a, foot + h - 0.15, 0.065);
    return true;
  }
  return false;
}

// The words one of them needs, [text, colour].
export function moreWords(s) {
  if (s.kind === "giveway") return [["GIVE WAY", "#141414"]];
  if (s.kind === "stop") return [["STOP", "#ffffff"]];
  if (s.kind === "distances") return s.lines.flatMap(([a, b]) => [[a, "#ffffff"], [b, "#ffffff"]]);
  if (s.kind === "board" || s.kind === "ahead" || s.kind === "street") return s.lines.map(([a]) => [a, s.ink ?? "#ffffff"]);
  return null;
}
