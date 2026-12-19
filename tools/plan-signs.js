// Works out what the direction signs say (src/world/signPlan.js), by asking
// the Navigator the way to everywhere from in front of every junction out of
// town. Run in the game's page:
//   node tools/check.mjs --script tools/plan-signs.js
// and put what it prints in signPlan.js.
const N = g.world.network;
const L = await import("/src/world/layout.js");
const R = await import("/src/world/road.js");
const M = await import("/src/world/motorway.js");
const NAV = g.navigator;
const STEP = L.ROAD_SAMPLE_STEP;

// Everywhere worth a name on a sign: [name, x, z, kind].
const places = [];
for (const isl of L.ISLANDS) {
  for (const t of isl.towns) places.push([t.name, t.cx, t.cz, "town", isl.id]);
  for (const lm of isl.landmarks) if (!lm.sea && lm.name) places.push([lm.name, lm.x, lm.z, "sight", isl.id]);
}
for (const a of L.AIRPORTS) places.push(["Airport", a.road.at(5)[0], a.road.at(5)[1], "airport", a.island]);
for (const v of L.VOLCANOES) places.push([v.name, v.road.at(6)[0], v.road.at(6)[1], "sight", v.island]);
for (const t of L.RACE_TRACKS) places.push([t.name, t.points[0][0], t.points[0][1], "sight", t.island]);
for (const s of L.DRAG_STRIPS) places.push(["Drag strip", s.x, s.z, "sight", s.island]);
const country = Object.fromEntries(L.ISLANDS.map((i) => [i.id, i.name]));
for (const isl of L.ISLANDS) places.push([country[isl.id], isl.towns[0].cx, isl.towns[0].cz, "country", isl.id]);

// (The signs already up keep their own places clear: not from this.)
const areas = g.world.clearAreas ?? [];
const own = (c) => g.roadSigns.signs.some((s) => Math.hypot(c.x - (s.x + s.fx * c.r * 0.7), c.z - (s.z + s.fz * c.r * 0.7)) < 0.01);
g.world.clearAreas = areas.filter((c) => !own(c));

const town = (x, z, m = 25) => R.inTown(x, z, m);
const meets = [];
const rbAt = (x, z) => N.roundabouts.find((r) => Math.hypot(r.x - x, r.z - z) < 60);
for (const rb of N.roundabouts) meets.push({ x: rb.x, z: rb.z, ring: true, ways: rb.arms.map((a) => ({ road: a.road, at: a.base, dir: -a.out })) });
for (const j of N.junctions) {
  const [x, z] = j.road.points[j.end];
  if (rbAt(x, z) || town(x, z) || j.road.track || j.other.style === "drag" || j.other.motorway || j.other.lanes || j.road.slip || j.other.slip) continue;
  if (j.road.style === "drag" && !j.other) continue;
  const ways = [{ road: j.other, at: j.at, dir: 1 }, { road: j.other, at: j.at, dir: -1 }];
  if (j.road.style !== "drag" && !j.road.volcano) ways.push({ road: j.road, at: j.end, dir: j.end === 0 ? -1 : 1 });
  meets.push({ x, z, ways });
}
for (const c of N.crossings) if (!town(c.x, c.z) && !rbAt(c.x, c.z)) meets.push({ x: c.x, z: c.z, ways: [1, -1].flatMap((d) => [{ road: c.a, at: c.i, dir: d }, { road: c.b, at: c.j, dir: d }]) });

const out = [];
const at = (road, i) => (road.closed ? ((i % road.count) + road.count) % road.count : i);
for (const m of meets) {
  for (const w of m.ways) {
    const { road, dir } = w;
    if (road.slip || road.ring) continue;
    // Where it stands: as near as it can to 100 m before.
    let k = -1;
    for (const d of [100, 110, 90, 120, 80, 130, 70, 140, 60, 155]) {
      const i = at(road, Math.round(w.at - (dir * (d + (m.ring ? 10 : 0))) / STEP));
      if (i < 3 || i > road.count - 4 || road.bridge[i] || road.gone?.[i]) continue;
      const [px, pz] = road.points[i];
      const [tx, tz] = road.tangents[i];
      const left = (g.world.islandAt(px, pz)?.def.drive ?? "right") === "left";
      const off = M.halfWidthAt(road, i) + 3;
      const sx = px + tz * dir * (left ? -1 : 1) * off;
      const sz = pz - tx * dir * (left ? -1 : 1) * off;
      if (town(px, pz, 5) || N.isNearMeeting(px, pz, 45) || !g.world.isClear(sx, sz) || g.world.getRoadDistance(sx, sz) < off - 0.6) continue;
      k = i;
      break;
    }
    if (k < 0) continue;
    const [px, pz] = road.points[k];
    const [tx, tz] = road.tangents[k];
    const here = g.world.islandAt(px, pz)?.def.id;
    if (!here) continue;
    // The way the traffic faces as it reaches the junction.
    const e = at(road, Math.round(w.at - (dir * (m.ring ? 8 : 14)) / STEP));
    const [hx, hz] = road.tangents[Math.max(0, Math.min(road.count - 1, e))].map((v) => v * dir);
    const exits = new Map();
    for (const [name, x, z, kind, isl] of places) {
      if (kind === "country" ? isl === here : isl !== here) continue;
      const r = NAV.route(px + tx * dir * 8, pz + tz * dir * 8, x, z, road.heights[k]);
      if (!r) continue;
      const pts = r.points ?? r;
      let len = 0;
      let passed = -1;
      let exit = null;
      let ref = null;
      const reach = m.ring ? 62 : 34;
      for (let i = 0; i < pts.length; i++) {
        if (i) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
        const d = Math.hypot(pts[i].x - m.x, pts[i].z - m.z);
        if (passed < 0 && len > 190) break; // (it turns back, or goes another way)
        if (d < (m.ring ? 48 : 16)) passed = i;
        else if (passed >= 0 && !exit && d > reach) {
          exit = [pts[i].x - m.x, pts[i].z - m.z];
          ref = here === "britain" ? (pts[i].road?.ref ?? null) : null;
        }
      }
      for (let i = 1, total = 0; i < pts.length; i++) len = total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
      if (!exit) continue;
      const rel = Math.atan2(exit[0] * hz - exit[1] * hx, exit[0] * hx + exit[1] * hz); // + to the right
      const turn = Math.round(rel / (Math.PI / 4)); // eighths of a turn
      if (Math.abs(turn) >= 4) continue;
      const key = Math.abs(turn) <= 0 ? 0 : turn;
      if (!exits.has(key)) exits.set(key, []);
      exits.get(key).push({ name, kind, len, ref });
    }
    if (exits.size < 2) continue;
    const rows = [];
    for (const [turn, list] of exits) {
      list.sort((a, b) => a.len - b.len);
      const near = (kind, most) => list.find((p) => p.kind === kind && p.len < most);
      const pick = [near("town", 1e9), near("airport", 1200), near("sight", 900) ?? near("sight", 1600), near("country", 1e9)].filter(Boolean);
      for (const p of pick.slice(0, exits.size > 2 ? 2 : 3)) rows.push([turn, p.name, p.kind, ...(p.ref ? [p.ref] : [])]);
    }
    rows.sort((a, b) => Math.abs(a[0]) - Math.abs(b[0]) || a[0] - b[0]);
    // (A road's number once for each way: on its first line.)
    const said = new Set();
    for (const r of rows) {
      if (said.has(r[0])) r.length = 3;
      said.add(r[0]);
    }
    out.push(JSON.stringify([road.id, k, dir, m.ring ? 1 : 0, ...rows.slice(0, 5)]));
  }
}
// Where each way off a motorway leads: [slip road's id, ...names].
for (const m of N.merges) {
  if (m.on) continue;
  const [x, z] = m.road.points[0];
  const here = g.world.islandAt(x, z)?.def.id;
  const list = [];
  for (const [name, px, pz, kind, isl] of places) {
    if (kind === "country" || isl !== here) continue;
    const r = NAV.route(x, z, px, pz, m.road.heights[0]);
    const pts = r?.points ?? r;
    if (!pts) continue;
    let len = 0;
    for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    list.push({ name, kind, len });
  }
  list.sort((a, b) => a.len - b.len);
  const rows = [list.find((p) => p.kind === "town"), list.find((p) => p.kind === "airport" && p.len < 900) ?? list.find((p) => p.kind === "sight")].filter(Boolean);
  out.push(JSON.stringify(["exit", m.road.id, ...rows.map((p) => [p.name, p.kind])]));
}
g.world.clearAreas = areas;
return { out, imgs: [] };
